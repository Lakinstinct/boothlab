// The capture service owns one session at a time: which source is connected,
// what a shot returns, and the frames for live view. Drivers do the talking to
// the camera side; this file only routes and reports.

import { mkdir } from 'node:fs/promises';
import { discoverDevices } from './devices.js';
import { buildSources } from './routes.js';
import { FolderDriver } from './drivers/folder.js';
import { TestPatternDriver } from './drivers/testpattern.js';
import { Gphoto2Driver } from './drivers/gphoto2.js';
import { WpdDriver } from './drivers/wpd.js';

export class CaptureService {
  constructor({ platform, capturesDir, assetsDir, resourcesDir, settings = {} } = {}) {
    this.platform = platform;
    this.capturesDir = capturesDir;
    this.assetsDir = assetsDir;
    this.resourcesDir = resourcesDir;
    this.settings = settings;
    this.driver = null;
    this.source = null;
    this.shots = [];
    this.lastError = null;
    this.discovery = null;
  }

  async sources() {
    const discovered = await discoverDevices({
      platform: this.platform,
      resourcesDir: this.resourcesDir
    });
    this.discovery = discovered;
    const sources = buildSources({
      platform: this.platform,
      devices: discovered.devices,
      tools: { ...discovered.tools, webcam: this.settings.webcamAvailable === true },
      webcams: this.settings.webcams ?? []
    });
    return {
      sources,
      tools: discovered.tools,
      gphoto2: discovered.gphoto2,
      platform: this.platform,
      error: discovered.error
    };
  }

  status() {
    return {
      connected: Boolean(this.driver),
      source: this.source,
      shots: this.shots.length,
      lastError: this.lastError
    };
  }

  async start(sourceId, options = {}) {
    await this.stop();
    const outputDir = options.outputDir || this.capturesDir;
    await mkdir(outputDir, { recursive: true });
    this.lastError = null;

    if (sourceId === 'folder') {
      const dir = options.folderDir || this.settings.folderDir;
      if (!dir) {
        this.lastError = 'Choose a folder to watch first.';
        return { ok: false, error: this.lastError };
      }
      this.driver = new FolderDriver({ dir });
      this.source = { id: 'folder', label: 'Watched folder', route: 'folder' };
    } else if (sourceId === 'testpattern') {
      this.driver = new TestPatternDriver({ assetsDir: this.assetsDir, outputDir });
      this.source = { id: 'testpattern', label: 'Generated frame', route: 'testpattern' };
    } else if (sourceId === 'webcam') {
      // The renderer owns the video stream; this session only records the choice.
      this.driver = { describe: () => ({ id: 'webcam', label: 'Video input', dir: outputDir }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), capture: async () => ({ ok: false, error: 'The video input is captured by the interface.' }), preview: async () => null };
      this.source = { id: 'webcam', label: 'Video input', route: 'webcam', rendererDriven: true };
      return { ok: true, status: 'Video input selected', driver: this.driver.describe(), source: this.source, rendererDriven: true };
    } else if (sourceId.startsWith('device-')) {
      const list = await this.sources();
      const index = Number(sourceId.replace('device-', ''));
      const source = list.sources[index];
      if (!source) {
        this.lastError = 'That camera is no longer listed.';
        return { ok: false, error: this.lastError };
      }
      if (source.route === 'libgphoto2') {
        this.driver = new Gphoto2Driver({ outputDir, binary: list.gphoto2?.path || 'gphoto2' });
      } else if (source.route === 'wpd') {
        this.driver = new WpdDriver({ outputDir, deviceName: source.device?.name });
      } else if (source.route === 'webcam') {
        this.source = { id: sourceId, label: source.label, route: 'webcam', rendererDriven: true };
        return { ok: true, status: 'Video input selected', source: this.source, rendererDriven: true };
      } else {
        const dir = options.folderDir || this.settings.folderDir;
        if (!dir) {
          this.lastError = source.detail;
          return { ok: false, error: source.detail };
        }
        this.driver = new FolderDriver({ dir });
      }
      this.source = source;
    } else {
      this.lastError = `Unknown source "${sourceId}".`;
      return { ok: false, error: this.lastError };
    }

    const started = await this.driver.start();
    if (!started.ok) {
      this.lastError = started.error;
      this.driver = null;
      return started;
    }
    return { ok: true, status: started.status, driver: this.driver.describe(), source: this.source };
  }

  async shoot() {
    if (!this.driver) return { ok: false, error: 'No capture source is connected.' };
    const result = await this.driver.capture();
    if (!result.ok) {
      this.lastError = result.error;
      return result;
    }
    const shot = { name: result.name, filePath: result.filePath, at: new Date().toISOString() };
    this.shots.push(shot);
    return { ...result, shot, count: this.shots.length };
  }

  // A frame handed over by the renderer, used by the video-input route.
  recordFrame(shot) {
    this.shots.push(shot);
    return { ok: true, count: this.shots.length };
  }

  async preview() {
    if (!this.driver) return null;
    return this.driver.preview();
  }

  async stop() {
    if (this.driver) {
      try {
        await this.driver.stop();
      } catch {
        // Stopping a driver is best effort; a missing camera must not throw.
      }
    }
    this.driver = null;
    this.source = null;
    return { ok: true };
  }
}
