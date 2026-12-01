'use strict';
const fs = require('node:fs');
const path = require('node:path');
const SUITE = /\.test\.(?:cjs|mjs|ts|tsx)$/;
const LANES = new Set(['unit', 'integration', 'components', 'contracts', 'architecture']);
function discoverTests(root, selection = 'all') {
  if (!['all', 'behavior', 'weather', 'dom', ...LANES].includes(selection)) throw Error(`Unknown test selection: ${selection}`);
  function walk(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(entry => {
      if (entry.isSymbolicLink()) throw Error(`Unexpected symlink in tests: ${path.join(dir, entry.name)}`);
      if (entry.isDirectory()) return walk(path.join(dir, entry.name));
      return entry.isFile() && SUITE.test(entry.name) ? [path.join(dir, entry.name)] : [];
    });
  }
  const suites = walk(root).map(file => path.relative(root, file).split(path.sep).join('/')).sort();
  for (const file of suites) {
    const lane = file.split('/')[0];
    if (!LANES.has(lane) || file.split('/').length < 2) throw Error(`Test belongs in a maintained suite category: ${file}`);
  }
  return suites.filter(file => selection === 'all' || (selection === 'dom' && /^(components|integration)\/.*\.dom\.test\./.test(file)) || (selection === 'behavior' && /^(unit|integration|components)\//.test(file)) || (selection === 'weather' && /(?:^|\/)weather[^/]*\.test\./.test(file)) || file.startsWith(`${selection}/`));
}
module.exports = { discoverTests, LANES };
