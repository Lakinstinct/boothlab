// libgphoto2 through the gphoto2 command line. This is the route on Linux and
// macOS: capture downloads the frame straight to disk, and preview pulls the
// camera's own preview frame.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, access } from 'node:fs/promises';
import path from 'node:path';

const run = promisify(execFile);

export class Gphoto2Driver {
  constructor({ outputDir, binary = 'gphoto2' } = {}) {
    this.outputDir = outputDir;
    this.binary = binary;
  }

  describe() {
    return { id: 'gphoto2', label: 'libgphoto2', dir: this.outputDir };
  }

  async start() {
    try {
      const { stdout } = await run(this.binary, ['--summary'], { timeout: 15000 });
      await mkdir(this.outputDir, { recursive: true });
      const model = stdout.match(/Model:\s*(.+)/)?.[1]?.trim() ?? 'camera';
      return { ok: true, status: `Connected to ${model}` };
    } catch (error) {
      return { ok: false, error: `gphoto2 could not reach a camera: ${error.stderr || error.message}` };
    }
  }

  async stop() {
    return { ok: true };
  }

  async capture() {
    await mkdir(this.outputDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = path.join(this.outputDir, `capture-${stamp}.jpg`);
    try {
      await run(this.binary, ['--capture-image-and-download', '--force-overwrite', '--filename', target], { timeout: 60000 });
      // The command can exit clean while the body refused the shot, so the file
      // is what proves the capture.
      await access(target);
      return { ok: true, filePath: target, name: path.basename(target) };
    } catch (error) {
      return { ok: false, error: `Capture failed: ${error.stderr || error.message}` };
    }
  }

  async preview() {
    const target = path.join(this.outputDir, 'preview.jpg');
    try {
      await mkdir(this.outputDir, { recursive: true });
      await run(this.binary, ['--capture-preview', '--force-overwrite', '--filename', target], { timeout: 15000 });
      return { filePath: target };
    } catch {
      return null;
    }
  }
}
