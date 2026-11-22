// Fails the build when a translation key referenced in the source has no entry
// in the shipped locales, or when the locales have drifted apart.
//
// i18next renders the key itself when a lookup misses, so a missing entry does
// not throw, does not warn, and in English often reads like a real label. That
// is how `common.overview` shipped as a visible section heading on the data
// product detail page (SPEED-1068).
//
// Scope, deliberately narrow so the rule stays honest:
//   * Only dotted keys -- `t('common.overview')`. Bare keys such as
//     `t('Latest')` follow the other convention in this codebase, where the key
//     is its own English copy, and are not a missing entry.
//   * Only string literals. A key built at runtime cannot be checked here; the
//     development-only marker in `src/i18n.ts` covers those.
//   * A call passing i18next's own `defaultValue` option is opting out on
//     purpose and is left alone.
//   * A key a theme supplies through `i18nOverrides` counts as present, since
//     `src/i18n.ts` merges those over the base bundle.
//   * A call with `returnObjects: true` reads a whole group, not one entry:
//     it is present when the bundle holds at least one key under it.

const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const frontendRoot = path.resolve(__dirname, '..');
const sourceRoot = path.join(frontendRoot, 'src');
const localesRoot = path.join(sourceRoot, 'common', 'locales');
const themesRoot = path.join(frontendRoot, 'themes');
const sourceExtensions = new Set(['.js', '.jsx', '.ts', '.tsx']);

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return sourceFiles(entryPath);
    }

    return sourceExtensions.has(path.extname(entry.name)) ? [entryPath] : [];
  });
}

function lineAndColumn(sourceFile, position) {
  const location = sourceFile.getLineAndCharacterOfPosition(position);
  return `${location.line + 1}:${location.character + 1}`;
}

/** Every leaf key of a nested bundle, as dotted paths. */
function flatten(bundle, prefix = '') {
  const keys = new Set();

  for (const [key, value] of Object.entries(bundle ?? {})) {
    const dotted = `${prefix}${key}`;

    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const nested of flatten(value, `${dotted}.`)) {
        keys.add(nested);
      }
    } else {
      keys.add(dotted);
    }
  }

  return keys;
}

function readLocale(locale) {
  return JSON.parse(
    fs.readFileSync(path.join(localesRoot, `${locale}.json`), 'utf8')
  );
}

function localeNames() {
  return fs
    .readdirSync(localesRoot)
    .filter((entry) => entry.endsWith('.json'))
    .map((entry) => path.basename(entry, '.json'))
    .sort();
}

/** Keys any theme contributes through `i18nOverrides`, across all locales. */
function themeOverrideKeys() {
  const keys = new Set();

  if (!fs.existsSync(themesRoot)) {
    return keys;
  }

  for (const entry of fs.readdirSync(themesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }

    const configPath = path.join(themesRoot, entry.name, 'config.json');
    if (!fs.existsSync(configPath)) {
      continue;
    }

    const overrides =
      JSON.parse(fs.readFileSync(configPath, 'utf8')).i18nOverrides ?? {};

    for (const bundle of Object.values(overrides)) {
      for (const key of flatten(bundle)) {
        keys.add(key);
      }
    }
  }

  return keys;
}

function isTranslateCallee(expression) {
  if (ts.isIdentifier(expression)) {
    return expression.text === 't';
  }

  return (
    ts.isPropertyAccessExpression(expression) && expression.name.text === 't'
  );
}

function optionProperty(argument, optionName) {
  if (!argument || !ts.isObjectLiteralExpression(argument)) {
    return undefined;
  }

  return argument.properties.find((property) => {
    const name = property.name;
    if (!name) {
      return false;
    }

    const text =
      ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null;
    return text === optionName;
  });
}

function hasDefaultValue(argument) {
  return optionProperty(argument, 'defaultValue') !== undefined;
}

// `t('a.b', { returnObjects: true })` asks for the whole `a.b` group.
function readsGroup(argument) {
  const property = optionProperty(argument, 'returnObjects');
  return (
    property !== undefined &&
    ts.isPropertyAssignment(property) &&
    property.initializer.kind === ts.SyntaxKind.TrueKeyword
  );
}

/** Dotted, statically known keys a source file asks i18next to resolve. */
function referencedKeys(filePath, source) {
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const references = [];

  const visit = (node) => {
    if (ts.isCallExpression(node) && isTranslateCallee(node.expression)) {
      const [first, second] = node.arguments;

      if (
        first &&
        ts.isStringLiteral(first) &&
        first.text.includes('.') &&
        !hasDefaultValue(second)
      ) {
        references.push({
          key: first.text,
          location: lineAndColumn(sourceFile, first.getStart(sourceFile)),
          ...(readsGroup(second) ? { group: true } : {}),
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  return references;
}

// i18next resolves a `count` call to one of these CLDR plural forms rather
// than the bare key -- `t('a.b', { count })` never looks up `a.b` itself, so
// a bundle that only defines `a.b_one`/`a.b_other` is not missing anything.
const PLURAL_SUFFIXES = ['_zero', '_one', '_two', '_few', '_many', '_other'];

function isKnown(key, knownKeys) {
  return (
    knownKeys.has(key) ||
    PLURAL_SUFFIXES.some((suffix) => knownKeys.has(`${key}${suffix}`))
  );
}

function isKnownGroup(key, knownKeys) {
  const prefix = `${key}.`;
  return [...knownKeys].some((known) => known.startsWith(prefix));
}

/** Keys referenced by this file that no locale and no theme provides. */
function checkSource(filePath, source, knownKeys) {
  return referencedKeys(filePath, source)
    .filter(({ key, group }) =>
      group ? !isKnownGroup(key, knownKeys) : !isKnown(key, knownKeys)
    )
    .map(({ key, location }) => ({
      file: path.relative(frontendRoot, filePath),
      key,
      location,
    }));
}

/** Keys present in one locale but absent from another. */
function localeDrift(bundles) {
  const names = Object.keys(bundles);
  const flattened = Object.fromEntries(
    names.map((name) => [name, flatten(bundles[name])])
  );
  const drift = [];

  for (const name of names) {
    for (const other of names) {
      if (name === other) {
        continue;
      }

      for (const key of flattened[name]) {
        if (!flattened[other].has(key)) {
          drift.push({ key, present: name, missing: other });
        }
      }
    }
  }

  return drift;
}

function main() {
  const names = localeNames();
  const bundles = Object.fromEntries(
    names.map((name) => [name, readLocale(name)])
  );
  const drift = localeDrift(bundles);

  // A key only has to exist in the base bundle of one locale to render, thanks
  // to `fallbackLng`. Drift is reported separately, above.
  const knownKeys = new Set([
    ...names.flatMap((name) => [...flatten(bundles[name])]),
    ...themeOverrideKeys(),
  ]);

  const missing = sourceFiles(sourceRoot).flatMap((filePath) =>
    checkSource(filePath, fs.readFileSync(filePath, 'utf8'), knownKeys)
  );

  for (const { key, present, missing: absentFrom } of drift) {
    console.error(
      `locale drift: "${key}" is in ${present}.json but not ${absentFrom}.json`
    );
  }

  for (const { file, key, location } of missing) {
    console.error(`${file}:${location} references missing key "${key}"`);
  }

  if (drift.length || missing.length) {
    console.error(
      `\ncheck-i18n: ${missing.length} missing key(s), ${drift.length} drifted key(s).`
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    `check-i18n: ${knownKeys.size} keys across ${names.join(', ')} — no missing references, no drift.`
  );
}

module.exports = { checkSource, flatten, localeDrift, referencedKeys };

if (require.main === module) {
  main();
}
