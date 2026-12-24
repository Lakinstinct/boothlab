// digiCamControl on Windows. It drives Nikon and Canon bodies through the system
// USB driver, so no driver has to be replaced to talk to the camera. Capture
// uses its command line; live view uses the small web server it runs on 5513.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, mkdir } from 'node:fs/promises';
import { get } from 'node:http';
import path from 'node:path';

const run = promisify(execFile);

export class DigicamControlDriver {
  constructor({ executable, outputDir, liveViewUrl = 'http://127.0.0.1:5513/liveview.jpg' } = {}) {
    this.executable = executable;
    this.outputDir = outputDir;
    this.liveViewUrl = liveViewUrl;
  }

  describe() {
    return { id: 'digicamcontrol', label: 'digiCamControl', dir: this.outputDir };
  }

  async start() {
    if (!this.executable) {
      return { ok: false, error: 'digiCamControl is not configured. Set the path to CameraControl.exe in capture settings.' };
    }
    try {
      await access(this.executable);
    } catch {
      return { ok: false, error: `digiCamControl was not found at ${this.executable}.` };
    }
    await mkdir(this.outputDir, { recursive: true });
    return { ok: true, status: `Using ${this.executable}` };
  }

  async stop() {
    return { ok: true };
  }

  async capture() {
    await mkdir(this.outputDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = path.join(this.outputDir, `capture-${stamp}.jpg`);
    try {
      await run(this.executable, ['/capture', '/filename', target], { timeout: 60000, windowsHide: true });
      return { ok: true, filePath: target, name: path.basename(target) };
    } catch (error) {
      return { ok: false, error: `Capture failed: ${error.message}` };
    }
  }

  // digiCamControl serves the live view frame as JPEG while it is running.
  async preview() {
    return new Promise((resolve) => {
      const request = get(this.liveViewUrl, { timeout: 3000 }, (response) => {
        if (response.statusCode !== 200) {
          response.resume();
          resolve(null);
          return;
        }
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => resolve({ buffer: Buffer.concat(chunks), contentType: 'image/jpeg' }));
      });
      request.on('error', () => resolve(null));
      request.on('timeout', () => {
        request.destroy();
        resolve(null);
      });
    });
  }
}
