import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGphoto2AutoDetect, parseWindowsCameras } from '../electron/capture/devices.js';

test('reads the gphoto2 auto-detect table', () => {
  const text = [
    'Model                          Port',
    '----------------------------------------------------------',
    'Nikon DSC Z 6_2                usb:001,007',
    'Canon EOS R5                   usb:001,009'
  ].join('\n');
  const devices = parseGphoto2AutoDetect(text);
  assert.equal(devices.length, 2);
  assert.equal(devices[0].model, 'Nikon DSC Z 6_2');
  assert.equal(devices[0].port, 'usb:001,007');
  assert.equal(devices[1].name, 'Canon EOS R5');
});

test('an empty or header-only table yields no devices', () => {
  assert.deepEqual(parseGphoto2AutoDetect(''), []);
  assert.deepEqual(parseGphoto2AutoDetect('Model  Port\n'), []);
  assert.deepEqual(parseGphoto2AutoDetect(undefined), []);
});

test('reads Windows camera rows and keeps the vendor ids', () => {
  const rows = [
    { Name: 'Nikon Z 6_2', DeviceID: 'USB\\VID_04B0&PID_0434\\6&1A2B', PNPClass: 'Camera' },
    { Name: 'USB Video Device', DeviceID: 'USB\\VID_1BCF&PID_2C99\\x', PNPClass: 'Image' }
  ];
  const devices = parseWindowsCameras(rows);
  assert.equal(devices.length, 2);
  assert.equal(devices[0].name, 'Nikon Z 6_2');
  assert.equal(devices[0].vendorId, '04b0');
  assert.equal(devices[0].productId, '0434');
  assert.equal(devices[1].vendorId, '1bcf');
});

test('Windows rows without a device id still list, with null ids', () => {
  const devices = parseWindowsCameras([{ Name: 'Some Camera' }]);
  assert.equal(devices.length, 1);
  assert.equal(devices[0].vendorId, null);
});

test('non-array input is ignored rather than thrown on', () => {
  assert.deepEqual(parseWindowsCameras(null), []);
  assert.deepEqual(parseWindowsCameras({ Name: 'x' }), []);
});
