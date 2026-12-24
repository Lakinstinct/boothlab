// The caption band on the bundled overlay must keep its text clear of the band
// edges at every export scale. The band is drawn at 1x into a 600x1800 asset, so
// measuring the asset is measuring every scale: 2x and 4x multiply the same
// margins rather than shrinking them.
//
// The PNG is decoded here so the check needs no image library.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const overlayPath = path.join(root, 'app', 'assets', 'overlay-demo.png');
const BAND_TOP = 1650;
const BAND_LEFT_MARGIN = 20;
const BAND_RIGHT_MARGIN = 40;
const BAND_BOTTOM_MARGIN = 10;

function decodePng(buffer) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < signature.length; i += 1) {
    if (buffer[i] !== signature[i]) throw new Error('Not a PNG');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG: depth ${bitDepth}, colour type ${colorType}`);
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);
  let position = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[position];
    position += 1;
    const row = raw.subarray(position, position + stride);
    position += stride;
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    const prior = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? out[x - channels] : 0;
      const b = prior ? prior[x] : 0;
      const c = prior && x >= channels ? prior[x - channels] : 0;
      let value = row[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) {
        throw new Error(`Unknown PNG filter ${filter}`);
      }
      out[x] = value & 0xff;
    }
  }
  return { width, height, channels, pixels };
}

function inkBounds(image, top) {
  const { width, height, channels, pixels } = image;
  let left = Infinity;
  let right = -1;
  let bottom = -1;
  for (let y = top; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * channels;
      const alpha = channels === 4 ? pixels[i + 3] : 255;
      if (alpha < 40) continue;
      const luminance = pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
      if (luminance >= 150) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y > bottom) bottom = y;
    }
  }
  return { left, right, bottom, width, height };
}

const image = decodePng(await readFile(overlayPath));
const bounds = inkBounds(image, BAND_TOP);

test('the overlay is the size the demo template expects', () => {
  assert.equal(image.width, 600);
  assert.equal(image.height, 1800);
});

test('caption band text keeps clear of the left edge', () => {
  assert.ok(bounds.left >= BAND_LEFT_MARGIN, `ink starts at x=${bounds.left}, needs >= ${BAND_LEFT_MARGIN}`);
});

test('caption band text keeps clear of the right edge at every export scale', () => {
  const margin = image.width - 1 - bounds.right;
  assert.ok(margin >= BAND_RIGHT_MARGIN, `ink ends at x=${bounds.right}, only ${margin}px of right margin`);
});

test('caption band text keeps clear of the bottom edge', () => {
  const margin = image.height - 1 - bounds.bottom;
  assert.ok(margin >= BAND_BOTTOM_MARGIN, `ink ends at y=${bounds.bottom}, only ${margin}px of bottom margin`);
});
