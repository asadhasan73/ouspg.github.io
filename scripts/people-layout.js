import { definePlugin, defineRule } from 'vite-plus/lint/plugins';

const oneFieldPerLine = defineRule({
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    messages: { newline: 'Start each roster entry, field, and closing bracket or brace on its own line.' },
  },
  create(context) {
    const source = context.sourceCode;
    /** @param {import('vite-plus/lint/plugins').Token | null} node @param {string} indent */
    function newlineBefore(node, indent) {
      if (!node) return;
      const previous = source.getTokenBefore(node, { includeComments: true });
      if (!previous || previous.loc.end.line !== node.loc.start.line) return;
      context.report({
        node,
        messageId: 'newline',
        fix: fixer => fixer.replaceTextRange([previous.range[1], node.range[0]], `\n${indent}`),
      });
    }
    /** @param {import('vite-plus/lint/plugins').ESTree.ArrayExpression | import('vite-plus/lint/plugins').ESTree.ObjectExpression} node @param {string} indent */
    function checkLayout(node, indent) {
      const items = node.type === 'ArrayExpression' ? node.elements : node.properties;
      const inner = `${indent}  `;
      for (const item of items) {
        if (!item) continue;
        newlineBefore(source.getFirstToken(item), inner);
        const value = item.type === 'Property' ? item.value : item;
        if (value.type === 'ObjectExpression' || value.type === 'ArrayExpression') checkLayout(value, inner);
      }
      if (items.length) newlineBefore(source.getLastToken(node), indent);
    }
    return {
      VariableDeclarator({ id, init }) {
        if (id.type !== 'Identifier' || !['people', 'authors', 'reviewedChanges'].includes(id.name) || init?.type !== 'ArrayExpression') return;
        checkLayout(init, source.lines[init.loc.start.line - 1]?.match(/^\s*/)?.[0] ?? '');
      },
    };
  },
});

export default definePlugin({ meta: { name: 'roster' }, rules: { 'one-field-per-line': oneFieldPerLine } });
