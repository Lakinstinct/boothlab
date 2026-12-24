// Test entry point that behaves the same on every platform.
//
// `node --test test/*.test.mjs` depends on the shell expanding the glob. cmd.exe
// on Windows does not expand globs, and Node 20 does not either, so the run dies
// before a single test executes. This script resolves the files itself, prints
// them, runs the suite, and writes the same report to test-output.txt so CI can
// keep it.

import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const testDir = path.join(root, 'test');
const reportPath = path.join(root, 'test-output.txt');

const entries = await readdir(testDir, { withFileTypes: true });
const files = entries
  .filter((entry) => entry.isFile() && entry.name.endsWith('.test.mjs'))
  .map((entry) => path.join(testDir, entry.name))
  .sort();

if (files.length === 0) {
  console.error(`No test files found in ${testDir}`);
  process.exit(1);
}

console.log(`Running ${files.length} test files:`);
for (const file of files) console.log(`  ${path.basename(file)}`);

const child = spawn(
  process.execPath,
  [
    '--test',
    '--test-reporter=spec',
    '--test-reporter-destination=stdout',
    '--test-reporter=spec',
    `--test-reporter-destination=${reportPath}`,
    ...files
  ],
  { stdio: 'inherit', env: process.env }
);

child.on('exit', (code, signal) => {
  if (signal) {
    console.error(`Test runner stopped by signal ${signal}`);
    process.exit(1);
  }
  process.exit(code ?? 1);
});
