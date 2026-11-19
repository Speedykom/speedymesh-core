// Fails the build when a screen writes English straight into a text a person
// reads, sees on hover or hears from a screen reader.
//
// check-i18n.js already makes sure every `t('a.b')` has an entry in both
// languages, but it cannot see text that never goes through `t()`. That is how
// `aria-label="Close"` and `placeholder="Select domain"` stayed English for
// people using French (SPEED-1706).
//
// Scope, deliberately narrow so the rule stays honest:
//   * Attributes: aria-label, placeholder, title and alt.
//   * Text written between tags, when it is more than one word
//     (`<p>Give your product a name</p>`). One word can be the same in both
//     languages, so a single word is left alone.
//   * Properties that hold a text for a person: label, title, subtitle,
//     description, helperText, hint and message
//     (`{ label: 'Basic Info', subtitle: 'Give it a name.' }`).
//   * Only a plain string (`title="Overview"` or `title={'Overview'}`). A value
//     built from `t()`, a variable or a template with parts is fine.
//   * Brand and technical names that read the same in every language are
//     allowed on purpose (see ALLOWED_TEXT).
//   * Component stories are not screens.

const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const frontendRoot = path.resolve(__dirname, '..');
const sourceRoot = path.join(frontendRoot, 'src');
const sourceExtensions = new Set(['.tsx', '.jsx']);

const CHECKED_ATTRIBUTES = new Set([
  'aria-label',
  'placeholder',
  'title',
  'alt',
]);

// Properties of an object (a step, a tab, a menu item) that hold a text.
const CHECKED_PROPERTIES = new Set([
  'label',
  'title',
  'subtitle',
  'description',
  'helperText',
  'hint',
  'message',
]);

// Names, codes and example values that are the same in English and French.
const ALLOWED_TEXT = new Set([
  'SpeedyMesh',
  'Airflow',
  'Superset',
  'Apache Hop',
  'Keycloak',
  'USD',
  // Example API field names shown as a hint in the connection forms.
  'next',
  'limit',
  'page',
  'offset',
  // A language is named in its own language, whatever language is chosen.
  'English',
  'Français',
  // Words and format names that read the same in French.
  'Description',
  'Excel',
  'Parquet',
  'Transformer',
  'Pipelines',
  'Page',
  // Code shown as an example in the SQL editor's help.
  'mustBe: 0',
  'mustBeGreaterThan: 0',
]);

// Files that still write English because another open change is already
// fixing them (SPEED-1669 for the popups, SPEED-1696 for the cards). Remove an
// entry when its file is fixed. Keep this list short.
const KNOWN_UNTRANSLATED = new Set([
  // Screens with no translation at all, handled in their own tickets.
  'src/pages/shared/[id].tsx',
  'src/pages/index.tsx',
  'src/common/components/BusinessAgreement.tsx',
  'src/common/components/Privacy.tsx',
  'src/common/components/TermsOfServices.tsx',
  'src/common/components/LearnMore.tsx',
  // Fixed by the open popup and card changes (SPEED-1669, SPEED-1696).
  'src/common/components/ui/EntityModal.tsx',
  // The default "Cancel" is translated there once the popup changes land.
  'src/common/components/ui/ConfirmationModal.tsx',
  'src/common/components/ui/Modal.tsx',
  'src/common/components/SuperAdmin/AgreementDialog.tsx',
  'src/modules/access-request/views/list.tsx',
  'src/modules/backup/components/TaskLogModal.tsx',
  'src/modules/process/components/TaskLogModal.tsx',
  'src/modules/data-contract/components/ContractCard.tsx',
  'src/modules/data-product/components/ProductCard.tsx',
  'src/modules/pipeline/components/PipelineCard.tsx',
]);

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return sourceFiles(entryPath);
    }

    const isScreen =
      sourceExtensions.has(path.extname(entry.name)) &&
      !/\.(test|stories)\./.test(entry.name);

    return isScreen ? [entryPath] : [];
  });
}

/**
 * The plain strings an expression can show: the string itself, or either
 * branch of a ternary. A string that only follows a translated text as a
 * fallback (`t('a.b') || 'Text'`) is not reported: the translation check
 * already makes sure the key exists.
 */
function literalTexts(expression) {
  if (!expression) {
    return [];
  }

  if (
    ts.isStringLiteral(expression) ||
    ts.isNoSubstitutionTemplateLiteral(expression)
  ) {
    return [expression.text];
  }

  if (ts.isParenthesizedExpression(expression)) {
    return literalTexts(expression.expression);
  }

  if (ts.isConditionalExpression(expression)) {
    return [
      ...literalTexts(expression.whenTrue),
      ...literalTexts(expression.whenFalse),
    ];
  }

  if (ts.isBinaryExpression(expression)) {
    const kind = expression.operatorToken.kind;
    const fallback =
      kind === ts.SyntaxKind.BarBarToken ||
      kind === ts.SyntaxKind.QuestionQuestionToken;

    if (fallback && /\bt\(/.test(expression.left.getText())) {
      return [];
    }

    if (fallback) {
      return [
        ...literalTexts(expression.left),
        ...literalTexts(expression.right),
      ];
    }

    if (kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      return literalTexts(expression.right);
    }
  }

  return [];
}

/** The plain strings an attribute or property value can show. */
function plainTexts(initializer) {
  if (!initializer) {
    return [];
  }

  if (ts.isJsxExpression(initializer)) {
    return literalTexts(initializer.expression);
  }

  return literalTexts(initializer);
}

/** A short text shown as a child, such as "Creating..." or "Unknown". */
function readsAsChildText(text) {
  return (
    readsAsText(text) &&
    (/\s/.test(text.trim()) ||
      /(\.\.\.|…)$/.test(text.trim()) ||
      /^[A-Z][a-z]{4,}$/.test(text.trim()))
  );
}

/**
 * Something that is not a sentence for a person: a path, a query or a field
 * name (`v1/indicators`), a CSS class (`text-green-700`) or a short acronym
 * (`FHIR`, `DHIS2`).
 */
function looksLikeCode(text) {
  const value = text.trim();

  // SQL and template snippets: `{table}`, `COUNT(*)`, `SELECT ... FROM ...`.
  if (/[{}]/.test(value) || /^(SELECT|WITH)\s/.test(value)) {
    return true;
  }

  if (/\s/.test(value)) {
    return false;
  }

  return (
    /[/=&(*]/.test(value) ||
    /\w\.\w/.test(value) ||
    /^[a-z0-9]+(-[a-z0-9]+)+$/.test(value) ||
    /^[A-Z0-9]{2,5}$/.test(value) ||
    /^[A-Z]+[0-9]+$/.test(value)
  );
}

function readsAsText(text) {
  return (
    /[A-Za-z]{2,}/.test(text) &&
    !ALLOWED_TEXT.has(text.trim()) &&
    !looksLikeCode(text)
  );
}

/** Plain-English texts a screen writes into the checked attributes. */
function findHardcodedText(filePath, source) {
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const found = [];

  const at = (node) => {
    const location = sourceFile.getLineAndCharacterOfPosition(
      node.getStart(sourceFile)
    );
    return `${location.line + 1}:${location.character + 1}`;
  };

  const visit = (node) => {
    if (ts.isJsxText(node)) {
      const text = node.getText(sourceFile).replace(/\s+/g, ' ').trim();

      if (/\s/.test(text) && readsAsText(text)) {
        found.push({ attribute: 'text', text, location: at(node) });
      }
    }

    if (ts.isJsxExpression(node) && ts.isJsxElement(node.parent)) {
      for (const text of literalTexts(node.expression)) {
        if (readsAsChildText(text)) {
          found.push({ attribute: 'text', text, location: at(node) });
        }
      }
    }

    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
      CHECKED_PROPERTIES.has(node.name.text)
    ) {
      for (const text of plainTexts(node.initializer)) {
        if (readsAsText(text)) {
          found.push({ attribute: node.name.text, text, location: at(node) });
        }
      }
    }

    if (
      ts.isJsxAttribute(node) &&
      ts.isIdentifier(node.name) &&
      CHECKED_ATTRIBUTES.has(node.name.text)
    ) {
      for (const text of plainTexts(node.initializer)) {
        if (readsAsText(text)) {
          found.push({ attribute: node.name.text, text, location: at(node) });
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  return found;
}

function main() {
  const problems = sourceFiles(sourceRoot)
    .filter(
      (filePath) =>
        !KNOWN_UNTRANSLATED.has(
          path.relative(frontendRoot, filePath).split(path.sep).join('/')
        )
    )
    .flatMap((filePath) =>
      findHardcodedText(filePath, fs.readFileSync(filePath, 'utf8')).map(
        (entry) => ({ ...entry, file: path.relative(frontendRoot, filePath) })
      )
    );

  for (const { file, location, attribute, text } of problems) {
    console.error(
      `${file}:${location} ${attribute}="${text}" is written in English; use t() so it follows the language`
    );
  }

  if (problems.length) {
    console.error(
      `\ncheck-hardcoded-text: ${problems.length} text(s) written directly in a screen.`
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    'check-hardcoded-text: no English written directly in a screen (labels, placeholders, titles, text between tags and step texts).'
  );
}

if (require.main === module) {
  main();
}

module.exports = { findHardcodedText, readsAsText };
