#!/usr/bin/env node
'use strict';
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { discoverTests } = require('../tests/helpers/discovery.cjs');
const project = path.resolve(__dirname, '..');
try {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter(arg => arg.startsWith('--')));
  for (const flag of flags) if (!['--list', '--coverage'].includes(flag)) throw Error(`Unknown test flag: ${flag}`);
  const selections = args.filter(arg => !arg.startsWith('--'));
  if (selections.length > 1) throw Error('Specify at most one test category.');
  const selection = selections[0] ?? 'all';
  const files = discoverTests(path.join(project, 'tests'), selection).map(name => `tests/${name}`);
  if (!files.length) throw Error(`No test suites found for ${selection}.`);
  if (flags.has('--list')) { console.log(files.join('\n')); console.log(`${files.length} suites (${selection})`); }
  else {
    console.log(`TrailPicker: ${files.length} suites (${selection})`);
    const options = ['--import', 'tsx', '--test', ...(flags.has('--coverage') ? ['--experimental-test-coverage'] : []), ...files];
    const result = spawnSync(process.execPath, options, { cwd: project, stdio: 'inherit', env: process.env });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
