/**
 * Build-time helper for organisation titles (see src/lib/termsTextCore.ts).
 *
 * It wraps FIXED wording written in the app's own code in a call to `__wamT("...")`, so "Only HR/Admin and the CEO can
 * approve" can read "Only Church Administrator and the Senior Pastor can approve" in a church. It only ever touches:
 *   - text written directly inside JSX            <Text>Ask your CEO</Text>
 *   - a few display props with a fixed string      <Chip label="HOD" />   (label, title, placeholder, hint, ...)
 *   - the first arguments of Alert.alert(...)
 *   - display-named object fields                  { error: '...', hint: '...', subtitle: '...' }
 * ... and only when the string contains one of the words that can change. Anything people type (names, chat messages,
 * notes) reaches the screen as a variable, not as a fixed string in the code, so it is never touched.
 * At run time __wamT returns the text unchanged for a company that kept the default words (zero cost).
 */
const WORDS = /(CEO|HR|HOD|Branch|branch|Department|department|Worker|worker|manager|Manager|Head of department)/;

const JSX_PROPS = new Set(['label', 'title', 'placeholder', 'hint', 'subtitle', 'body', 'sub', 'description', 'helper', 'footer', 'caption', 'visibilityHint', 'emptyTitle', 'emptyBody', 'message', 'text']);
const OBJECT_KEYS = new Set(['error', 'hint', 'subtitle', 'sub', 'body', 'placeholder', 'description', 'visibilityHint', 'emptyTitle', 'emptyBody', 'title', 'message']);

/** Same whitespace rules as React's JSX text (Babel's cleanJSXElementLiteralChild). */
function cleanJsxText(value) {
  const lines = value.split(/\r\n|\n|\r/);
  let lastNonEmptyLine = 0;
  for (let i = 0; i < lines.length; i += 1) if (/[^ \t]/.test(lines[i])) lastNonEmptyLine = i;
  let str = '';
  for (let i = 0; i < lines.length; i += 1) {
    const isFirst = i === 0;
    const isLast = i === lines.length - 1;
    const isLastNonEmpty = i === lastNonEmptyLine;
    let line = lines[i].replace(/\t/g, ' ');
    if (!isFirst) line = line.replace(/^[ ]+/, '');
    if (!isLast) line = line.replace(/[ ]+$/, '');
    if (line) {
      if (!isLastNonEmpty) line += ' ';
      str += line;
    }
  }
  return str;
}

module.exports = function babelTerms({ types: t }) {
  const call = (text) => t.callExpression(t.identifier('__wamT'), [t.stringLiteral(text)]);
  const isWrapped = (node) => t.isCallExpression(node) && t.isIdentifier(node.callee, { name: '__wamT' });

  /** A string / template / conditional / logical expression -> the same expression with its fixed strings wrapped. */
  function wrapValue(node) {
    if (!node) return node;
    if (isWrapped(node)) return node;
    if (t.isStringLiteral(node)) return WORDS.test(node.value) ? call(node.value) : node;
    if (t.isTemplateLiteral(node)) {
      if (!node.quasis.some((q) => q.value.cooked != null && WORDS.test(q.value.cooked))) return node;
      const parts = [];
      node.quasis.forEach((q, i) => {
        const cooked = q.value.cooked ?? '';
        if (cooked) parts.push(WORDS.test(cooked) ? call(cooked) : t.stringLiteral(cooked));
        if (i < node.expressions.length) parts.push(node.expressions[i]);
      });
      if (parts.length === 0) return node;
      // make sure the result is a string even when it starts with an expression
      let acc = t.isStringLiteral(parts[0]) || isWrapped(parts[0]) ? parts[0] : t.binaryExpression('+', t.stringLiteral(''), parts[0]);
      for (let i = 1; i < parts.length; i += 1) acc = t.binaryExpression('+', acc, parts[i]);
      return acc;
    }
    if (t.isConditionalExpression(node)) {
      node.consequent = wrapValue(node.consequent);
      node.alternate = wrapValue(node.alternate);
      return node;
    }
    if (t.isLogicalExpression(node)) {
      if (node.operator === '&&') node.right = wrapValue(node.right);
      else {
        node.left = wrapValue(node.left);
        node.right = wrapValue(node.right);
      }
      return node;
    }
    if (t.isParenthesizedExpression(node)) {
      node.expression = wrapValue(node.expression);
      return node;
    }
    return node;
  }

  const insideFunction = (path) => !!path.findParent((p) => p.isFunction());

  return {
    name: 'wamapp-terms',
    visitor: {
      JSXText(path) {
        if (!WORDS.test(path.node.value)) return;
        const text = cleanJsxText(path.node.value);
        if (!text || !WORDS.test(text)) return;
        path.replaceWith(t.jsxExpressionContainer(call(text)));
        path.skip();
      },
      JSXExpressionContainer(path) {
        const parent = path.parent;
        // children of an element: {cond ? 'a' : 'b'}
        if (t.isJSXElement(parent) || t.isJSXFragment(parent)) {
          path.node.expression = wrapValue(path.node.expression);
        }
      },
      JSXAttribute(path) {
        const name = t.isJSXIdentifier(path.node.name) ? path.node.name.name : '';
        if (!JSX_PROPS.has(name)) return;
        const v = path.node.value;
        if (t.isStringLiteral(v) && WORDS.test(v.value)) {
          path.node.value = t.jsxExpressionContainer(call(v.value));
        } else if (t.isJSXExpressionContainer(v)) {
          v.expression = wrapValue(v.expression);
        }
      },
      CallExpression(path) {
        const c = path.node.callee;
        const isAlert =
          t.isMemberExpression(c) && t.isIdentifier(c.object, { name: 'Alert' }) && t.isIdentifier(c.property, { name: 'alert' });
        if (!isAlert) return;
        path.node.arguments = path.node.arguments.map((a, i) => (i < 2 ? wrapValue(a) : a));
      },
      ObjectProperty(path) {
        const k = path.node.key;
        const keyName = t.isIdentifier(k) && !path.node.computed ? k.name : t.isStringLiteral(k) ? k.value : '';
        if (!OBJECT_KEYS.has(keyName)) return;
        const original = path.node.value;
        const wrapped = wrapValue(t.cloneNode(original, true));
        let changed = false;
        t.traverseFast(wrapped, (n) => {
          if (isWrapped(n)) changed = true;
        });
        if (!changed) return;
        if (insideFunction(path)) {
          path.node.value = wrapped;
        } else {
          // module-level data (lists of tiles, options): evaluate the words when the field is READ (at render), not at load
          path.replaceWith(
            t.objectMethod('get', path.node.key, [], t.blockStatement([t.returnStatement(wrapped)]), path.node.computed),
          );
          path.skip();
        }
      },
    },
  };
};
