// Load the real TypeScript source with explicit boundary mocks. Local pure
// modules follow their own import paths, not the test file's require() path.
// External services must be mocked: a unit test must never contact a DB/Next.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
// Compilation is cached, not module exports: every loadSource call still gets
// independent module instances and mocks. This avoids recompiling the same
// business modules for every authorization case.
const compiledSources = new Map();
function compile(absolute) {
  const source = fs.readFileSync(absolute, 'utf8');
  const previous = compiledSources.get(absolute);
  if (previous?.source === source) return previous.js;
  const result = ts.transpileModule(source, {
    fileName: absolute, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const errors = (result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error);
  if (errors.length) throw Error(`${absolute}: ${errors.map(d => ts.flattenDiagnosticMessageText(d.messageText, ' ')).join('; ')}`);
  compiledSources.set(absolute, { source, js: result.outputText });
  return result.outputText;
}

function loadSource(file, mocks = {}, observe = undefined) {
  const cache = new Map();
  function load(relative, overrides = {}) {
    const absolute = path.resolve(root, relative);
    if (!absolute.startsWith(root + path.sep)) throw Error(`Source outside project: ${relative}`);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const mod = { exports: {} };
    cache.set(absolute, mod);
    const js = compile(absolute);
    function mockedRequire(spec) {
      if (Object.prototype.hasOwnProperty.call(overrides, spec)) return overrides[spec];
      if (spec.startsWith('node:')) return require(spec);
      // A real dependency, loaded only when timezone calculation is exercised.
      // The source is transpiled without esModuleInterop to preserve explicit mocks.
      if (spec === 'tz-lookup') return { default: (...args) => {
        const lookup = require('tz-lookup');
        return (lookup.default ?? lookup)(...args);
      } };
      if (spec === 'server-only') return {};
      if (spec.startsWith('.') || spec.startsWith('@/')) {
        const target = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(absolute), spec);
        const candidate = [target, `${target}.ts`, `${target}.tsx`, `${target}.js`, `${target}.cjs`, `${target}.json`].find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
        if (!candidate) throw Error(`Missing local dependency ${spec} imported by ${relative}`);
        if (candidate.endsWith('.json')) return { default: JSON.parse(fs.readFileSync(candidate, 'utf8')) };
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
    observe?.(relative, mod.exports);
    return mod.exports;
  }
  return load(file, mocks);
}
module.exports = { loadSource };

