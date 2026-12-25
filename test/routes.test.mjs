import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseRoute, buildSources, parseUsbId, VENDORS, ROUTE_CHAIN } from '../electron/capture/routes.js';

test('the chain is libgphoto2, then Windows Portable Devices, then video input', () => {
  assert.deepEqual(ROUTE_CHAIN, ['libgphoto2', 'wpd', 'webcam']);
});

test('reads a USB vendor and product id out of a Windows device id', () => {
  assert.deepEqual(parseUsbId('USB\\VID_04B0&PID_0434\\6&1A2B'), { vendorId: '04b0', productId: '0434' });
  assert.equal(parseUsbId('not a device id'), null);
  assert.equal(parseUsbId(undefined), null);
});

test('a body goes through libgphoto2 when the bundled build is there', () => {
  const decision = chooseRoute({ platform: 'linux', device: { vendorId: '04b0' }, tools: { libgphoto2: true } });
  assert.equal(decision.route, 'libgphoto2');
  assert.equal(decision.step, 1);
  assert.equal(decision.ready, true);
  assert.match(decision.reason, /Nikon/);
});

test('Windows falls to Portable Devices when libgphoto2 is absent', () => {
  const decision = chooseRoute({ platform: 'win32', device: { vendorId: '04a9' }, tools: { libgphoto2: false, wpd: true } });
  assert.equal(decision.route, 'wpd');
  assert.equal(decision.step, 2);
  assert.equal(decision.ready, true);
  assert.match(decision.reason, /Windows Portable Devices/);
});

test('a video input is the last resort and is labelled lower quality', () => {
  const decision = chooseRoute({ platform: 'win32', device: { vendorId: '04a9' }, tools: { webcam: true } });
  assert.equal(decision.route, 'webcam');
  assert.equal(decision.step, 3);
  assert.match(decision.reason, /Lower quality/);
});

test('with no route and no video input the folder source is named', () => {
  const decision = chooseRoute({ platform: 'linux', device: { vendorId: 'ffff' }, tools: {} });
  assert.equal(decision.route, 'folder');
  assert.equal(decision.ready, false);
  assert.match(decision.reason, /watched folder/);
});

test('a Fujifilm body on Windows needs the WinUSB driver before libgphoto2 can reach it', () => {
  const decision = chooseRoute({ platform: 'win32', device: { vendorId: '04cb' }, tools: { libgphoto2: true } });
  assert.equal(decision.route, 'libgphoto2');
  assert.equal(decision.ready, false);
  assert.match(decision.reason, /WinUSB/);
});

test('libgphoto2 is preferred over Portable Devices on Windows too', () => {
  const decision = chooseRoute({ platform: 'win32', device: { vendorId: '04b0' }, tools: { libgphoto2: true, wpd: true, webcam: true } });
  assert.equal(decision.route, 'libgphoto2');
});

test('the source list carries the utility sources alongside the chain', () => {
  const sources = buildSources({ platform: 'linux', devices: [], tools: { webcam: true } });
  const ids = sources.map((s) => s.id);
  assert.ok(ids.includes('webcam'));
  assert.ok(ids.includes('folder'));
  assert.ok(ids.includes('testpattern'));
});

test('every known vendor has a name and a PTP verdict', () => {
  for (const [id, vendor] of Object.entries(VENDORS)) {
    assert.match(id, /^[0-9a-f]{4}$/);
    assert.equal(typeof vendor.name, 'string');
    assert.equal(typeof vendor.ptp, 'boolean');
  }
});
