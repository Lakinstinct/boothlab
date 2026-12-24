// Watched-folder driver: the camera side is whatever writes into the folder
// (a tethering app, a capture card's software, or the camera's own auto-save).
// This driver only has to notice the newest image and hand it over.

import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const IMAGE = /\.(jpe?g|png|webp|tiff?)$/i;

export class FolderDriver {
  constructor({ dir, pollMs = 700, timeoutMs = 20000 } = {}) {
    this.dir = dir;
    this.pollMs = pollMs;
    this.timeoutMs = timeoutMs;
    this.seen = new Set();
    this.startedAt = 0;
  }

  describe() {
    return { id: 'folder', label: 'Watched folder', dir: this.dir };
  }

  async listImages() {
    const entries = await readdir(this.dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile() || !IMAGE.test(entry.name)) continue;
      const full = path.join(this.dir, entry.name);
      const info = await stat(full);
      files.push({ path: full, name: entry.name, mtimeMs: info.mtimeMs });
    }
    return files.sort((a, b) => a.mtimeMs - b.mtimeMs);
  }

  async start() {
    const files = await this.listImages();
    this.seen = new Set(files.map((f) => f.path));
    this.startedAt = Date.now();
    return { ok: true, status: `Watching ${this.dir}` };
  }

  async stop() {
    return { ok: true };
  }

  // Returns the first image that appears in the folder after the session began.
  async capture() {
    const deadline = Date.now() + this.timeoutMs;
    while (Date.now() < deadline) {
      const files = await this.listImages();
      const fresh = files.find((file) => !this.seen.has(file.path));
      if (fresh) {
        this.seen.add(fresh.path);
        return { ok: true, filePath: fresh.path, name: fresh.name };
      }
      await new Promise((resolve) => setTimeout(resolve, this.pollMs));
    }
    return { ok: false, error: `No new image appeared in ${this.dir} within ${Math.round(this.timeoutMs / 1000)} seconds.` };
  }

  async preview() {
    const files = await this.listImages();
    const newest = files[files.length - 1];
    return newest ? { filePath: newest.path } : null;
  }
}
