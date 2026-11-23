// TrailPicker v105: targeted dependency security configuration regression checks.
// Run: node --test tests/dependency-security-v105.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8"));

test("v105 keeps TrailPicker on Next.js 16.4 and aligns eslint-config-next", () => {
  assert.match(config.dependencies.next, /^\^?16\.4(?:\.\d+)?$/);
  assert.equal(config.devDependencies["eslint-config-next"], "16.4.6");
});

test("v105 selects typescript-eslint 8.73.0 (minimatch 11-compatible)", () => {
  assert.equal(config.overrides?.["typescript-eslint"], "8.73.0");
});

test("v105 makes no unexpected modifications to runtime dependencies", () => {
  assert.equal(config.dependencies["@prisma/client"], "^7.8.0");
  assert.equal(config.dependencies["react"], "19.2.4");
});
