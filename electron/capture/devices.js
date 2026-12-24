// Device discovery. Every parser is separate from the command that produces the
// text, so the parsing can be tested without a camera or a Windows machine.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseUsbId } from './routes.js';

const run = promisify(execFile);

// `gphoto2 --auto-detect` prints a fixed-width table after a dashed rule.
export function parseGphoto2AutoDetect(text) {
  if (typeof text !== 'string') return [];
  const lines = text.split(/\r?\n/);
  const rule = lines.findIndex((line) => /^-{3,}/.test(line.trim()));
  const body = rule >= 0 ? lines.slice(rule + 1) : lines;
  const devices = [];
  for (const line of body) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^Model\s+Port$/i.test(trimmed)) continue;
    const match = trimmed.match(/^(.+?)\s{2,}(\S.*)$/);
    if (!match) continue;
    devices.push({ model: match[1].trim(), port: match[2].trim(), name: match[1].trim() });
  }
  return devices;
}

// Windows: Win32_PnPEntity rows for cameras and imaging devices.
export function parseWindowsCameras(rows) {
  if (!Array.isArray(rows)) return [];
  const devices = [];
  for (const row of rows) {
    const deviceId = row.DeviceID || row.deviceId || '';
    const name = row.Name || row.name || '';
    if (!name && !deviceId) continue;
    const ids = parseUsbId(deviceId);
    devices.push({
      name,
      model: name,
      deviceId,
      vendorId: ids?.vendorId ?? null,
      productId: ids?.productId ?? null,
      pnpClass: row.PNPClass || row.pnpClass || ''
    });
  }
  return devices;
}

const WINDOWS_QUERY = [
  '-NoProfile',
  '-NonInteractive',
  '-Command',
  "Get-CimInstance Win32_PnPEntity | Where-Object { $_.PNPClass -eq 'Camera' -or $_.PNPClass -eq 'Image' } | Select-Object Name,DeviceID,PNPClass | ConvertTo-Json -Compress"
].join(' ');

export async function discoverTools(platform) {
  const tools = { gphoto2: false, digicamcontrol: false, digicamcontrolPath: null };
  if (platform !== 'win32') {
    try {
      await run('gphoto2', ['--version'], { timeout: 4000 });
      tools.gphoto2 = true;
    } catch {
      tools.gphoto2 = false;
    }
    return tools;
  }
  // Windows: digiCamControl is a desktop app; look for its usual install folder
  // and for a configured path. The service passes the configured path in.
  return tools;
}

export async function discoverDevices({ platform, digicamcontrolPath = null, tools = {} } = {}) {
  const found = { devices: [], tools: { ...tools }, platform };
  if (platform === 'win32') {
    try {
      const { stdout } = await run('powershell.exe', WINDOWS_QUERY.split(' '), { timeout: 8000, windowsHide: true });
      const parsed = stdout.trim() ? JSON.parse(stdout) : [];
      const rows = Array.isArray(parsed) ? parsed : [parsed];
      found.devices = parseWindowsCameras(rows);
    } catch (error) {
      found.error = `Could not list cameras: ${error.message}`;
    }
    found.tools.digicamcontrol = Boolean(digicamcontrolPath);
    found.tools.digicamcontrolPath = digicamcontrolPath;
    return found;
  }

  if (found.tools.gphoto2) {
    try {
      const { stdout } = await run('gphoto2', ['--auto-detect'], { timeout: 8000 });
      found.devices = parseGphoto2AutoDetect(stdout);
    } catch (error) {
      found.error = `Could not list cameras: ${error.message}`;
    }
  }
  return found;
}
