// The libgphoto2 driver, driven against a stand-in binary. This proves the
// process handling, the arguments, the file it leaves behind and the preview
// path. It does not prove anything about a real camera: no camera is involved.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, chmod, readFile, rm, mkdir } from 'node:fs/promises';
import { access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Gphoto2Driver } from '../electron/capture/drivers/gphoto2.js';
import { resolveGphoto2, discoverDevices } from '../electron/capture/devices.js';

const STUB = `#!/bin/sh
cmd="$1"
shift
case "$cmd" in
  --version) echo "gphoto2 2.5.31"; exit 0 ;;
  --summary) printf 'Model: Mock Camera\\n'; exit 0 ;;
  --auto-detect) printf 'Model                          Port\\n----------------------------------------------------------\\nMock Camera                    usb:001,002\\n'; exit 0 ;;
  --capture-image-and-download)
    while [ $# -gt 0 ]; do
      if [ "$1" = "--filename" ]; then out="$2"; shift 2; else shift; fi
    done
    printf 'jpegdata' > "$out"; echo "Saving file as $out"; exit 0 ;;
  --capture-preview)
    while [ $# -gt 0 ]; do
      if [ "$1" = "--filename" ]; then out="$2"; shift 2; else shift; fi
    done
    printf 'previewdata' > "$out"; exit 0 ;;
  *) exit 0 ;;
esac
`;

const skipOnWindows = process.platform === 'win32' ? 'a POSIX shell stub cannot run here' : false;

async function withStub(run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'boothlab-gphoto-'));
  const binary = path.join(dir, 'gphoto2');
  await writeFile(binary, STUB, 'utf8');
  await chmod(binary, 0o755);
  try {
    return await run({ dir, binary });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('the environment override is used when it points at a working binary', { skip: skipOnWindows }, async () => {
  await withStub(async ({ dir, binary }) => {
    const resolved = await resolveGphoto2({ platform: 'linux', resourcesDir: dir, env: { BOOTHLAB_GPHOTO2: binary } });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.source, 'environment');
    assert.equal(resolved.path, binary);
  });
});

test('a missing bundled binary is reported, not assumed', { skip: skipOnWindows }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'boothlab-empty-'));
  const resolved = await resolveGphoto2({ platform: 'linux', resourcesDir: dir, env: {} });
  assert.equal(resolved.ok, false);
  assert.equal(resolved.source, null);
  await rm(dir, { recursive: true, force: true });
});

test('discovery lists the bodies the binary reports', { skip: skipOnWindows }, async () => {
  await withStub(async ({ dir, binary }) => {
    const found = await discoverDevices({ platform: 'linux', resourcesDir: dir, env: { BOOTHLAB_GPHOTO2: binary } });
    assert.equal(found.tools.libgphoto2, true);
    assert.equal(found.devices.length, 1);
    assert.equal(found.devices[0].model, 'Mock Camera');
  });
});

test('the driver connects, captures a file and returns a preview', { skip: skipOnWindows }, async () => {
  await withStub(async ({ dir, binary }) => {
    const output = path.join(dir, 'shots');
    await mkdir(output, { recursive: true });
    const driver = new Gphoto2Driver({ outputDir: output, binary });

    const started = await driver.start();
    assert.equal(started.ok, true);
    assert.match(started.status, /Mock Camera/);

    const shot = await driver.capture();
    assert.equal(shot.ok, true);
    assert.match(shot.name, /^capture-.*\.jpg$/);
    assert.equal(await readFile(shot.filePath, 'utf8'), 'jpegdata');

    const preview = await driver.preview();
    assert.ok(preview?.filePath);
    await access(preview.filePath);
  });
});

test('a capture that produces no file fails instead of reporting success', { skip: skipOnWindows }, async () => {
  await withStub(async ({ dir, binary }) => {
    const broken = path.join(dir, 'broken-gphoto2');
    await writeFile(broken, '#!/bin/sh\nexit 0\n', 'utf8');
    await chmod(broken, 0o755);
    const driver = new Gphoto2Driver({ outputDir: path.join(dir, 'shots'), binary: broken });
    const shot = await driver.capture();
    assert.equal(shot.ok, false);
    assert.match(shot.error, /Capture failed/);
  });
});
