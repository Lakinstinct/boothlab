// Every bundled template must load and validate. This is the check that keeps
// a malformed or badly scaled layout file from reaching a booth.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTemplate, validateTemplate } from '../app/src/template-engine.js';

const templatesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'templates');

const files = (await readdir(templatesDir)).filter((name) => name.endsWith('.json')).sort();

test('there are bundled templates to test', () => {
  assert.ok(files.length >= 9, `expected at least 9 templates, found ${files.length}`);
});

for (const file of files) {
  test(`template ${file} loads and validates`, async () => {
    const json = JSON.parse(await readFile(path.join(templatesDir, file), 'utf8'));
    const template = parseTemplate(json, { fileName: file });
    const check = validateTemplate(template);
    assert.equal(check.ok, true, check.errors.join('; '));
    assert.ok(template.width > 0 && template.height > 0);
    assert.ok(template.slots.length > 0);
    for (const slot of template.slots) {
      assert.ok(slot.width > 0 && slot.height > 0, `${slot.id} has no size`);
      assert.ok(slot.x >= 0 && slot.y >= 0, `${slot.id} starts outside the canvas`);
    }
  });
}
