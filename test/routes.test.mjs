import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseRoute, buildSources, parseUsbId, VENDORS } from '../electron/capture/routes.js';

test('reads a USB vendor and product id out of a Windows device id', () => {
  assert.deepEqual(parseUsbId('USB\\VID_04B0&PID_0434\\6&1A2B3C4D&0&0000'), { vendorId: '04b0', productId: '0434' });
  assert.deepEqual(parseUsbId('USB\\VID_04CB&PID_02D2\\x'), { vendorId: '04cb', productId: '02d2' });
  assert.equal(parseUsbId('not a device id'), null);
  assert.equal(parseUsbId(undefined), null);
});

test('Linux uses libgphoto2 when it is installed', () => {
  const decision = chooseRoute({ platform: 'linux', device: { vendorId: '04b0', name: 'Nikon Z6_2' }, tools: { gphoto2: true } });
  assert.equal(decision.route, 'gphoto2');
  assert.equal(decision.ready, true);
  assert.match(decision.reason, /Nikon/);
});

test('Linux without gphoto2 says what to install instead of guessing', () => {
  const decision = chooseRoute({ platform: 'linux', device: { vendorId: '04b0' }, tools: { gphoto2: false } });
  assert.equal(decision.route, 'gphoto2');
  assert.equal(decision.ready, false);
  assert.equal(decision.install, 'gphoto2');
  assert.match(decision.installHint, /apt install gphoto2/);
});

test('Windows sends a Nikon or Canon body to digiCamControl', () => {
  for (const vendorId of ['04b0', '04a9']) {
    const decision = chooseRoute({ platform: 'win32', device: { vendorId }, tools: { digicamcontrol: true } });
    assert.equal(decision.route, 'digicamcontrol');
    assert.equal(decision.ready, true);
  }
});

test('Windows without digiCamControl asks for it rather than falling back silently', () => {
  const decision = chooseRoute({ platform: 'win32', device: { vendorId: '04b0' }, tools: {} });
  assert.equal(decision.route, 'digicamcontrol');
  assert.equal(decision.ready, false);
  assert.equal(decision.install, 'digicamcontrol');
});

test('a Fujifilm body on Windows goes to the folder route, never a driver swap', () => {
  const decision = chooseRoute({ platform: 'win32', device: { vendorId: '04cb', name: 'X-H1' }, tools: { digicamcontrol: true } });
  assert.equal(decision.route, 'folder');
  assert.equal(decision.ready, true);
  assert.match(decision.reason, /no free tethering driver/);
});

test('an unknown body gets the folder route and is called unknown', () => {
  const decision = chooseRoute({ platform: 'win32', device: { vendorId: 'ffff', name: 'Mystery Cam' }, tools: { digicamcontrol: true } });
  assert.equal(decision.route, 'folder');
  assert.match(decision.reason, /not in the known list/);
});

test('the source list always offers the folder and the generated frame', () => {
  const sources = buildSources({ platform: 'win32', devices: [], tools: {} });
  const ids = sources.map((s) => s.id);
  assert.ok(ids.includes('folder'));
  assert.ok(ids.includes('testpattern'));
  assert.equal(sources.find((s) => s.id === 'testpattern').ready, true);
});

test('every known vendor has a name and a tethering verdict', () => {
  for (const [id, vendor] of Object.entries(VENDORS)) {
    assert.match(id, /^[0-9a-f]{4}$/);
    assert.equal(typeof vendor.name, 'string');
    assert.equal(typeof vendor.tetherable, 'boolean');
  }
});
