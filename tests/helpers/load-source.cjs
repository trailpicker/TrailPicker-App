// Load the real TypeScript source with explicit boundary mocks. Local pure
// modules follow their own import paths, not the test file's require() path.
// External services must be mocked: a unit test must never contact a DB/Next.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');

function loadSource(file, mocks = {}) {
  const cache = new Map();
  function load(relative, overrides = {}) {
    const absolute = path.resolve(root, relative);
    if (!absolute.startsWith(root + path.sep)) throw Error(`Source outside project: ${relative}`);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const mod = { exports: {} };
    cache.set(absolute, mod);
    const source = fs.readFileSync(absolute, 'utf8');
    const js = ts.transpileModule(source, {
      fileName: absolute,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    function mockedRequire(spec) {
      if (Object.prototype.hasOwnProperty.call(overrides, spec)) return overrides[spec];
      if (spec.startsWith('node:') || spec === 'tz-lookup') return require(spec);
      if (spec === 'server-only') return {};
      if (spec.startsWith('.') || spec.startsWith('@/')) {
        const target = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(absolute), spec);
        const candidate = [target, `${target}.ts`, `${target}.tsx`, `${target}.js`, `${target}.cjs`].find(fs.existsSync);
        if (!candidate) throw Error(`Missing local dependency ${spec} imported by ${relative}`);
        return load(path.relative(root, candidate));
      }
      throw Error(`Unmocked external dependency ${spec} imported by ${relative}`);
    }
    try {
      new Function('require', 'module', 'exports', js)(mockedRequire, mod, mod.exports);
    } catch (error) {
      cache.delete(absolute);
      throw error;
    }
    return mod.exports;
  }
  return load(file, mocks);
}
module.exports = { loadSource };
