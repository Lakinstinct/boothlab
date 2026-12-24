// Refreshes app/vendor/fabric.mjs from the pinned Fabric.js package.
// The renderer imports the vendored browser build, so Fabric is a development
// dependency: nothing in node_modules ships with the app.

import { copyFile, readFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const source = path.join('node_modules', 'fabric', 'dist', 'index.min.mjs');
const target = path.join('app', 'vendor', 'fabric.mjs');

const pkg = JSON.parse(await readFile(path.join('node_modules', 'fabric', 'package.json'), 'utf8'));
await mkdir(path.dirname(target), { recursive: true });
await copyFile(source, target);

const bytes = await readFile(target);
const hash = createHash('sha256').update(bytes).digest('hex');
console.log(`Fabric.js ${pkg.version} copied to ${target}`);
console.log(`sha256 ${hash}`);
console.log('Update the version and hash in THIRD_PARTY.md if they changed.');
