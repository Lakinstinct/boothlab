// Windows Portable Devices route. When a body exposes itself only as an imaging
// device, Windows Image Acquisition can still pull a picture out of it through
// COM, with no vendor SDK. This is the second step of the chain, used only when
// the bundled libgphoto2 cannot see the body.
//
// The WIA command set is narrow: it can list devices and transfer an item. It
// cannot set exposure or shutter, so a capture here is whatever the body hands
// over.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { parseWiaDevices } from '../devices.js';

const run = promisify(execFile);

const WIA_JPEG = '{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}';

const LIST_SCRIPT = [
  '-NoProfile',
  '-NonInteractive',
  '-Command',
  "$dm = New-Object -ComObject WIA.DeviceManager; $dm.DeviceInfos | ForEach-Object { $_.Properties | Where-Object { $_.Name -eq 'Name' } | ForEach-Object { $_.Value } }"
].join(' ');

function captureScript(target) {
  const escaped = target.replace(/'/g, "''");
  return [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `$dm = New-Object -ComObject WIA.DeviceManager;` +
      `$device = $dm.DeviceInfos | Select-Object -First 1;` +
      `if (-not $device) { Write-Error 'No WIA device'; exit 2 };` +
      `$item = $device.Items | Select-Object -First 1;` +
      `$image = $item.Transfer('${WIA_JPEG}');` +
      `$image.SaveFile('${escaped}')`
  ].join(' ');
}

export class WpdDriver {
  constructor({ outputDir, deviceName = null } = {}) {
    this.outputDir = outputDir;
    this.deviceName = deviceName;
  }

  describe() {
    return { id: 'wpd', label: 'Windows Portable Devices', dir: this.outputDir };
  }

  async start() {
    if (process.platform !== 'win32') {
      return { ok: false, error: 'Windows Portable Devices is only available on Windows.' };
    }
    try {
      const { stdout } = await run('powershell.exe', LIST_SCRIPT.split(' '), { timeout: 8000, windowsHide: true });
      const devices = parseWiaDevices(stdout);
      if (devices.length === 0) {
        return { ok: false, error: 'No imaging device was found through Windows Portable Devices.' };
      }
      await mkdir(this.outputDir, { recursive: true });
      return { ok: true, status: `Using ${devices[0]}` };
    } catch (error) {
      return { ok: false, error: `Windows Portable Devices could not be opened: ${error.message}` };
    }
  }

  async stop() {
    return { ok: true };
  }

  async capture() {
    await mkdir(this.outputDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = path.join(this.outputDir, `wpd-${stamp}.jpg`);
    try {
      await run('powershell.exe', captureScript(target).split(' '), { timeout: 60000, windowsHide: true });
      await access(target);
      return { ok: true, filePath: target, name: path.basename(target) };
    } catch (error) {
      return { ok: false, error: `Windows Portable Devices capture failed: ${error.message}` };
    }
  }

  async preview() {
    return null;
  }
}
