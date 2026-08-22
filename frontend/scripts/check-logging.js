const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const frontendRoot = path.resolve(__dirname, '..');
const sourceRoot = path.join(frontendRoot, 'src');
const loggerPath = path.join(sourceRoot, 'common', 'utils', 'logger.ts');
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

function unwrapExpression(node) {
  let expression = node;

  while (
    ts.isParenthesizedExpression(expression) ||
    ts.isNonNullExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isTypeAssertionExpression(expression) ||
    ts.isSatisfiesExpression(expression)
  ) {
    expression = expression.expression;
  }

  return expression;
}

function isGlobalConsoleOwner(node) {
  const expression = unwrapExpression(node);
  return (
    ts.isIdentifier(expression) &&
    ['globalThis', 'self', 'window'].includes(expression.text)
  );
}

function isGlobalObjectBinding(bindingElement) {
  const bindingPattern = bindingElement.parent;
  const declaration = bindingPattern.parent;

  return (
    ts.isObjectBindingPattern(bindingPattern) &&
    ts.isVariableDeclaration(declaration) &&
    declaration.initializer !== undefined &&
    isGlobalConsoleOwner(declaration.initializer)
  );
}

function isConsoleIdentifierReference(node) {
  if (!ts.isIdentifier(node) || node.text !== 'console') {
    return false;
  }

  if (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) {
    // `anything.console` is treated as a console reference regardless of the
    // owner expression: `const root = globalThis; root.console.log(...)` must
    // not slip past an owner allowlist, and the codebase has no legitimate
    // `.console` member on any other object.
    return true;
  }

  if (ts.isShorthandPropertyAssignment(node.parent)) {
    // `{ console }` reads the global console binding into an object literal
    // and hands it on under the same name.
    return true;
  }

  if (ts.isBindingElement(node.parent)) {
    // `const { console: c } = anything` extracts a console member no matter
    // what the initializer is; alias tracking cannot prove it safe.
    return true;
  }

  return !ts.isDeclarationName(node);
}

function isComputedConsoleReference(node) {
  if (!ts.isStringLiteralLike(node) || node.text !== 'console') {
    return false;
  }

  if (
    ts.isElementAccessExpression(node.parent) &&
    node.parent.argumentExpression === node
  ) {
    // `anything['console']` counts, same reasoning as `.console` above.
    return true;
  }

  return (
    ts.isComputedPropertyName(node.parent) &&
    ts.isBindingElement(node.parent.parent)
  );
}

function isDynamicGlobalAccess(node) {
  // Fail closed: application code never needs a computed, non-literal key on
  // a global object. `globalThis['con' + 'sole']`, `globalThis[key]` and
  // every other dynamic form is rejected outright instead of trying to
  // evaluate what the key computes to.
  return (
    ts.isElementAccessExpression(node) &&
    isGlobalConsoleOwner(node.expression) &&
    !ts.isStringLiteralLike(node.argumentExpression)
  );
}

function isReflectConsoleAccess(node) {
  // `Reflect.get(anything, 'console')` reaches the console under any owner,
  // and `Reflect.get(globalThis, key)` is the dynamic form of the same
  // bypass; both are rejected, again without evaluating the key.
  if (!ts.isCallExpression(node)) {
    return false;
  }
  const callee = node.expression;
  if (
    !ts.isPropertyAccessExpression(callee) ||
    !ts.isIdentifier(callee.expression) ||
    callee.expression.text !== 'Reflect' ||
    callee.name.text !== 'get' ||
    node.arguments.length < 2
  ) {
    return false;
  }
  const [target, key] = node.arguments;
  if (ts.isStringLiteralLike(key) && key.text === 'console') {
    return true;
  }
  return isGlobalConsoleOwner(target) && !ts.isStringLiteralLike(key);
}

function checkConsoleReferences(filePath, sourceFile) {
  const violations = [];
  // The shared logger is the one sanctioned console user, but only in the
  // direct `console.<method>(...)` form; every smuggling form (shorthand,
  // destructuring, aliasing, computed keys, Reflect) stays banned even
  // inside the logger file.
  const isLoggerFile = filePath === loggerPath;

  function isDirectConsoleMethodAccess(node) {
    return (
      ts.isIdentifier(node) &&
      node.text === 'console' &&
      ts.isPropertyAccessExpression(node.parent) &&
      node.parent.expression === node
    );
  }

  function visit(node) {
    const sanctionedInLogger =
      isLoggerFile && isDirectConsoleMethodAccess(node);
    if (
      (!sanctionedInLogger &&
        (isConsoleIdentifierReference(node) ||
          isComputedConsoleReference(node))) ||
      isDynamicGlobalAccess(node) ||
      isReflectConsoleAccess(node)
    ) {
      violations.push(
        `${path.relative(frontendRoot, filePath)}:${lineAndColumn(
          sourceFile,
          node.getStart(sourceFile)
        )}: use the shared logger instead of referencing console`
      );
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return violations;
}

function checkNoConsoleBypasses(filePath, source, sourceFile) {
  const violations = [];
  const bypassPattern =
    /\beslint-(?:disable|disable-line|disable-next-line)[\s\S]*?\bno-console\b/i;
  const inlineConfigPattern =
    /\beslint\b[\s\S]*?\bno-console\s*:\s*(?:\[\s*)?(?:["']?(?:off|warn)["']?|[01])(?=\s|,|\]|\*\/|$)/i;
  const languageVariant = /\.[jt]sx$/.test(filePath)
    ? ts.LanguageVariant.JSX
    : ts.LanguageVariant.Standard;
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    languageVariant,
    source
  );

  for (
    let token = scanner.scan();
    token !== ts.SyntaxKind.EndOfFileToken;
    token = scanner.scan()
  ) {
    if (
      token !== ts.SyntaxKind.SingleLineCommentTrivia &&
      token !== ts.SyntaxKind.MultiLineCommentTrivia
    ) {
      continue;
    }

    const comment = scanner.getTokenText();
    if (bypassPattern.test(comment) || inlineConfigPattern.test(comment)) {
      violations.push(
        `${path.relative(frontendRoot, filePath)}:${lineAndColumn(
          sourceFile,
          scanner.getTokenPos()
        )}: do not bypass or weaken the no-console rule`
      );
    }
  }

  return violations;
}

function checkSource(filePath, source) {
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true
  );

  return [
    ...checkConsoleReferences(filePath, sourceFile),
    ...checkNoConsoleBypasses(filePath, source, sourceFile),
  ];
}

function checkSourceTree() {
  return sourceFiles(sourceRoot).flatMap((filePath) =>
    checkSource(filePath, fs.readFileSync(filePath, 'utf8'))
  );
}

if (require.main === module) {
  const violations = checkSourceTree();

  if (violations.length > 0) {
    process.stderr.write(
      `Frontend logging guard failed:\n${violations.join('\n')}\n`
    );
    process.exitCode = 1;
  }
}

module.exports = { checkSource };
