// Guards the CI failure of 2026-12-25: `node --test test/*.test.mjs` relies on
// the shell expanding the glob. cmd.exe on Windows does not expand globs, and
// the pinned Node 20 does not expand them either, so the run died before a
// single test executed. The test command must not contain a wildcard.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the test command does not depend on shell glob expansion', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.equal(typeof pkg.scripts?.test, 'string');
  assert.ok(!pkg.scripts.test.includes('*'), `npm test must not use a wildcard: "${pkg.scripts.test}"`);
  assert.ok(pkg.scripts.test.includes('run-tests'), 'npm test must go through scripts/run-tests.mjs');
});

test('the CI workflow does not pass a wildcard to node --test', async () => {
  const workflow = await readFile(path.join(root, '.github', 'workflows', 'build.yml'), 'utf8');
  assert.ok(!/node\s+--test\s+[^\n]*\*/.test(workflow), 'the workflow must not call node --test with a glob');
});
