// Generated-frame source. It produces a real file through the same pipeline as
// a camera shot, from the bundled test images, so the capture path can be used
// and tested on a machine with no camera attached. The interface labels it as
// generated and never presents it as a camera.

import { copyFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';

export class TestPatternDriver {
  constructor({ assetsDir, outputDir, label = 'Generated frame' } = {}) {
    this.assetsDir = assetsDir;
    this.outputDir = outputDir;
    this.label = label;
    this.index = 0;
    this.frames = [];
  }

  describe() {
    return { id: 'testpattern', label: this.label, dir: this.outputDir };
  }

  async start() {
    const entries = await readdir(this.assetsDir);
    this.frames = entries.filter((name) => /^test-.*\.(jpe?g|png)$/i.test(name)).sort();
    if (this.frames.length === 0) {
      return { ok: false, error: 'No test frames are bundled with the app.' };
    }
    await mkdir(this.outputDir, { recursive: true });
    return { ok: true, status: `Generated frames from ${this.frames.length} bundled images` };
  }

  async stop() {
    return { ok: true };
  }

  async capture() {
    if (this.frames.length === 0) return { ok: false, error: 'The generated-frame source is not started.' };
    const source = path.join(this.assetsDir, this.frames[this.index % this.frames.length]);
    this.index += 1;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const name = `generated-${stamp}.jpg`;
    const target = path.join(this.outputDir, name);
    await copyFile(source, target);
    return { ok: true, filePath: target, name };
  }

  async preview() {
    return null;
  }
}
