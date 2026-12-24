import test from 'node:test';
import assert from 'node:assert/strict';
import { coverScale, containScale, panLimits, photoPlacement, zoomToFit, clamp } from '../app/src/geometry.js';

const slot = { x: 100, y: 200, width: 400, height: 300, rotation: 0 };

test('cover scale fills the slot and crops the overflow', () => {
  assert.equal(coverScale(4000, 3000, 400, 300), 0.1);
  assert.equal(coverScale(1000, 1000, 400, 300), 0.4);
});

test('contain scale keeps the whole photo inside the slot', () => {
  assert.equal(containScale(4000, 3000, 400, 300), 0.1);
  assert.equal(containScale(1000, 1000, 400, 300), 0.3);
});

test('a cover placement centres the photo on the slot', () => {
  const placement = photoPlacement(slot, 4000, 3000, { zoom: 1 });
  assert.equal(placement.left, 300);
  assert.equal(placement.top, 350);
  assert.equal(placement.scale, 0.1);
  assert.equal(placement.panX, 0);
  assert.equal(placement.panY, 0);
});

test('panning is clamped so no edge enters the slot', () => {
  // A wide photo (1600x1000) in a 400x300 slot covers at 0.3, so it is 480x300:
  // 40px of horizontal slack and none vertically.
  const wide = panLimits(slot, 1600, 1000, 1);
  assert.equal(wide.maxX, 40);
  assert.equal(wide.maxY, 0);
  // A tall photo (1000x1600) covers at 0.4, so it is 400x640: slack is vertical only.
  const tall = panLimits(slot, 1000, 1600, 1);
  assert.equal(tall.maxX, 0);
  assert.equal(tall.maxY, 170);

  const pushed = photoPlacement(slot, 1600, 1000, { zoom: 1, panX: 400, panY: -400 });
  assert.equal(pushed.panX, 40);
  assert.equal(Math.abs(pushed.panY), 0);
});

test('zooming in widens the pan range', () => {
  const limits = panLimits(slot, 1600, 1000, 2);
  assert.equal(limits.maxX, 280);
});

test('a rotated slot rotates the placement about its centre', () => {
  const rotated = { ...slot, rotation: 90 };
  const placement = photoPlacement(rotated, 4000, 2000, { zoom: 1, panX: 10, panY: 0 });
  assert.equal(placement.angle, 90);
  assert.equal(Math.round(placement.left), 300);
  assert.equal(Math.round(placement.top), 360);
});

test('zoom to fit never upscales past 100%', () => {
  assert.equal(zoomToFit(600, 1800, 1200, 900), 0.5);
  assert.equal(zoomToFit(600, 600, 2000, 2000), 1);
});

test('clamp keeps values inside the range', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-5, 0, 3), 0);
});
