const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// These classes are shared by the classic, public and experimental route views.
// Workspace-only CSS must never match them without an experimental ancestor.
test('experimental route CSS cannot override shared classic route layout', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../components/builder/workspace/workspace.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const shared = /\.tp-(?:route-heading|map-column|map-surface|route-right)(?![\w-])/;
  const rules = Array.from(css.matchAll(/([^{}]+)\{/g), match => match[1].trim());
  const selectors = rules.filter(rule => !rule.startsWith('@'))
    .flatMap(rule => rule.split(',').map(selector => selector.trim()))
    .filter(selector => shared.test(selector));
  assert.ok(selectors.length > 0, 'expected shared route selectors');
  for (const selector of selectors) {
    assert.match(selector, /^(?:\.tp-route-workspace\s|:where\(\.tp-route-workspace\)\s)/,
      `experimental route rule leaks into classic: ${selector}`);
  }
});
