// The watched-folder route, exercised against a real temporary folder. It is the
// one capture route that needs no camera, so the suite can drive it end to end.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FolderDriver } from '../electron/capture/drivers/folder.js';
import { CaptureService } from '../electron/capture/service.js';

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);

async function withTempDir(run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'boothlab-'));
  try {
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('the folder driver hands over the first image that appears after it started', async () => {
  await withTempDir(async (dir) => {
    await writeFile(path.join(dir, 'already-there.jpg'), jpeg);
    const driver = new FolderDriver({ dir, pollMs: 25, timeoutMs: 3000 });
    assert.equal((await driver.start()).ok, true);
    const waiting = driver.capture();
    await new Promise((resolve) => setTimeout(resolve, 60));
    await writeFile(path.join(dir, 'incoming.jpg'), jpeg);
    const result = await waiting;
    assert.equal(result.ok, true);
    assert.equal(result.name, 'incoming.jpg');
  });
});

test('an image that was already in the folder is not treated as a new shot', async () => {
  await withTempDir(async (dir) => {
    await writeFile(path.join(dir, 'old.jpg'), jpeg);
    const driver = new FolderDriver({ dir, pollMs: 25, timeoutMs: 400 });
    await driver.start();
    const result = await driver.capture();
    assert.equal(result.ok, false);
    assert.match(result.error, /No new image/);
  });
});

test('non-image files are ignored', async () => {
  await withTempDir(async (dir) => {
    const driver = new FolderDriver({ dir, pollMs: 25, timeoutMs: 400 });
    await driver.start();
    const waiting = driver.capture();
    await new Promise((resolve) => setTimeout(resolve, 60));
    await writeFile(path.join(dir, 'notes.txt'), 'not a photo');
    assert.equal((await waiting).ok, false);
  });
});

test('the capture service runs a folder session end to end', async () => {
  await withTempDir(async (dir) => {
    const watch = path.join(dir, 'watch');
    const output = path.join(dir, 'shots');
    await mkdir(watch, { recursive: true });
    const service = new CaptureService({ platform: 'linux', capturesDir: output, assetsDir: dir, settings: {} });
    assert.equal((await service.start('folder', { folderDir: watch, outputDir: output })).ok, true);
    const waiting = service.shoot();
    await new Promise((resolve) => setTimeout(resolve, 60));
    await writeFile(path.join(watch, 'shot-1.jpg'), jpeg);
    const result = await waiting;
    assert.equal(result.ok, true);
    assert.equal(result.count, 1);
    assert.equal(service.status().shots, 1);
    await service.stop();
    assert.equal(service.status().connected, false);
  });
});

test('shooting without a session fails with a clear message', async () => {
  const service = new CaptureService({ platform: 'linux', capturesDir: os.tmpdir(), assetsDir: os.tmpdir(), settings: {} });
  const result = await service.shoot();
  assert.equal(result.ok, false);
  assert.match(result.error, /No capture source/);
});
