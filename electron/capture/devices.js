// Device discovery and tool resolution. The parsers are separate from the
// commands that produce their text, so they can be tested without a camera, a
// Windows machine, or libgphoto2 installed.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { parseUsbId } from './routes.js';

const run = promisify(execFile);

const BINARY = process.platform === 'win32' ? 'gphoto2.exe' : 'gphoto2';

// The bundled build lives beside the app, never on the system path by default:
//   resources/camera/<platform>/gphoto2[.exe]
// A build-time script fills that folder; BOOTHLAB_GPHOTO2 overrides it for
// development and for the tests.
export function bundledBinaryPath({ platform, resourcesDir }) {
  return path.join(resourcesDir, 'camera', platform, BINARY);
}

export async function resolveGphoto2({ platform, resourcesDir, env = process.env } = {}) {
  const candidates = [];
  if (env.BOOTHLAB_GPHOTO2) candidates.push({ path: env.BOOTHLAB_GPHOTO2, source: 'environment' });
  if (resourcesDir) candidates.push({ path: bundledBinaryPath({ platform, resourcesDir }), source: 'bundled' });
  candidates.push({ path: BINARY, source: 'system' });

  for (const candidate of candidates) {
    if (candidate.source === 'system') {
      try {
        await run(candidate.path, ['--version'], { timeout: 4000 });
        return { ...candidate, ok: true };
      } catch {
        continue;
      }
    }
    try {
      await access(candidate.path);
      await run(candidate.path, ['--version'], { timeout: 4000 });
      return { ...candidate, ok: true };
    } catch {
      continue;
    }
  }
  return { path: null, source: null, ok: false };
}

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

// Windows Portable Devices: a WIA device manager query tells us whether the
// platform can see any imaging device at all.
export function parseWiaDevices(text) {
  if (typeof text !== 'string') return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^Type\s*[:=]/i.test(line));
}

const WINDOWS_CAMERA_QUERY = [
  '-NoProfile',
  '-NonInteractive',
  '-Command',
  "Get-CimInstance Win32_PnPEntity | Where-Object { $_.PNPClass -eq 'Camera' -or $_.PNPClass -eq 'Image' } | Select-Object Name,DeviceID,PNPClass | ConvertTo-Json -Compress"
].join(' ');

const WINDOWS_WIA_QUERY = [
  '-NoProfile',
  '-NonInteractive',
  '-Command',
  "$dm = New-Object -ComObject WIA.DeviceManager; $dm.DeviceInfos | ForEach-Object { $_.Properties | Where-Object { $_.Name -eq 'Name' } | ForEach-Object { $_.Value } }"
].join(' ');

export async function discoverDevices({ platform, resourcesDir, env = process.env, gphoto2 } = {}) {
  const result = { devices: [], tools: { libgphoto2: false, wpd: false, webcam: false }, platform, error: null, gphoto2: null };

  const resolved = gphoto2 ?? (await resolveGphoto2({ platform, resourcesDir, env }));
  result.gphoto2 = resolved;
  result.tools.libgphoto2 = Boolean(resolved.ok);

  if (platform === 'win32') {
    try {
      const { stdout } = await run('powershell.exe', WINDOWS_CAMERA_QUERY.split(' '), { timeout: 8000, windowsHide: true });
      const parsed = stdout.trim() ? JSON.parse(stdout) : [];
      result.devices = parseWindowsCameras(Array.isArray(parsed) ? parsed : [parsed]);
    } catch (error) {
      result.error = `Could not list cameras: ${error.message}`;
    }
    try {
      const { stdout } = await run('powershell.exe', WINDOWS_WIA_QUERY.split(' '), { timeout: 8000, windowsHide: true });
      result.tools.wpd = parseWiaDevices(stdout).length > 0;
    } catch {
      result.tools.wpd = false;
    }
    return result;
  }

  if (result.tools.libgphoto2) {
    try {
      const { stdout } = await run(resolved.path, ['--auto-detect'], { timeout: 8000 });
      result.devices = parseGphoto2AutoDetect(stdout);
    } catch (error) {
      result.error = `Could not list cameras: ${error.message}`;
    }
  }
  return result;
}
