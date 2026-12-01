const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8');
const css = read('app/globals.css');
const layout = read('app/layout.tsx');
test('root uses bundled Geist class and variable; body inherits', () => {
  assert.match(layout, /geistSans\.className.*geistSans\.variable/);
  assert.match(css, /html\s*\{[^}]*font-family:\s*var\(--font-geist-sans, system-ui\), sans-serif/);
  assert.match(css, /body\s*\{[^}]*font-family:\s*inherit/);
  assert.match(css, /--font-sans:\s*var\(--font-geist-sans\)/);
  assert.doesNotMatch(layout, /FontPreviewSwitcher/);
});
test('controls and Leaflet use app font without changing size or weight', () => {
  assert.match(css, /button, input, select, textarea, optgroup, option\s*\{\s*font-family: inherit;\s*\}/);
  assert.match(css, /html \.leaflet-container,[^{}]*\{\s*font-family:\s*var\(--font-geist-sans, system-ui\), sans-serif;\s*\}/);
  assert.match(css, /\.trailpicker-water-popup \.leaflet-popup-content\s*\{[^}]*font-family: inherit/);
});
test('both map number markers use Geist instead of system-ui', () => {
  assert.match(read('lib/waypoint-map.ts'), /font:700 10px var\(--font-geist-sans, system-ui\), sans-serif/);
  assert.match(read('components/builder/TripPlanner/RouteMapInner.tsx'), /font:700 13px var\(--font-geist-sans, system-ui\), sans-serif/);
});
