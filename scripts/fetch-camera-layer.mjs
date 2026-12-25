// Fills resources/camera/<platform>/ with the libgphoto2 build recorded in
// resources/camera/manifest.json. The archive is verified against its sha256
// before anything is unpacked, and nothing is written when the hash does not
// match.

import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'resources', 'camera', 'manifest.json');
const platform = process.env.BOOTHLAB_CAMERA_PLATFORM || process.platform;

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const entry = manifest.platforms?.[platform];

if (!entry || !entry.url || !entry.sha256) {
  console.error(`No camera layer recorded for ${platform}.`);
  console.error(`Add url, sha256 and archive for "${platform}" to resources/camera/manifest.json,`);
  console.error('or put a gphoto2 build in resources/camera/<platform>/ yourself.');
  process.exit(1);
}

const work = await mkdtemp(path.join(tmpdir(), 'boothlab-camera-'));
const archive = path.join(work, path.basename(new URL(entry.url).pathname));

console.log(`Downloading ${entry.url}`);
const response = await fetch(entry.url);
if (!response.ok) {
  console.error(`Download failed: HTTP ${response.status}`);
  process.exit(1);
}
await writeFile(archive, Buffer.from(await response.arrayBuffer()));

const hash = createHash('sha256').update(await readFile(archive)).digest('hex');
if (hash !== entry.sha256) {
  console.error(`Checksum mismatch: expected ${entry.sha256}, got ${hash}`);
  await rm(work, { recursive: true, force: true });
  process.exit(1);
}
console.log(`Checksum verified: ${hash}`);

const target = path.join(root, 'resources', 'camera', platform);
await mkdir(target, { recursive: true });
const extract = entry.archive === 'zip'
  ? ['-xf', archive, '-C', target]
  : ['-xzf', archive, '-C', target];
const child = spawn(platform === 'win32' ? 'tar.exe' : 'tar', extract, { stdio: 'inherit' });
child.on('exit', async (code) => {
  await rm(work, { recursive: true, force: true });
  if (code !== 0) {
    console.error(`Unpacking failed with exit code ${code}`);
    process.exit(1);
  }
  console.log(`Camera layer unpacked into ${path.relative(root, target)}`);
});
