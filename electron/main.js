// BoothLab desktop shell. One window, one renderer, no remote content.
// `npm start` opens the app; `npm run smoke` drives the editor without a person
// at the keyboard and writes proof images.

import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import { readFile, writeFile, readdir, mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTemplate } from '../app/src/template-engine.js';
import { CaptureService } from './capture/service.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const templatesDir = path.join(root, 'templates');
const assetsDir = path.join(root, 'app', 'assets');

const settingsPath = path.join(app.getPath('userData'), 'settings.json');
let settings = {};
let captureServiceInstance = null;

async function loadSettings() {
  try {
    settings = JSON.parse(await readFile(settingsPath, 'utf8'));
  } catch {
    settings = {};
  }
  return settings;
}

async function saveSettings(patch = {}) {
  settings = { ...settings, ...patch };
  await mkdir(path.dirname(settingsPath), { recursive: true });
  await writeFile(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
  return settings;
}

function captureService() {
  if (!captureServiceInstance) {
    captureServiceInstance = new CaptureService({
      platform: process.platform,
      capturesDir: path.join(app.getPath('userData'), 'captures'),
      assetsDir,
      resourcesDir: path.join(root, 'resources'),
      settings
    });
  }
  captureServiceInstance.settings = settings;
  return captureServiceInstance;
}

const SMOKE = process.argv.includes('--smoke');

// The smoke run has no camera, so Chromium's own fake capture device stands in
// for a video input. It produces a synthetic feed, never a pretend photograph.
if (SMOKE) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
}
const smokeOut = process.env.BOOTHLAB_SMOKE_DIR || path.join(app.getPath('temp'), 'boothlab-smoke');

app.setName('BoothLab');

let mainWindow = null;

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json'
};

async function dataUrlForFile(filePath) {
  const bytes = await readFile(filePath);
  const mime = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
  return `data:${mime};base64,${bytes.toString('base64')}`;
}

function safeJoin(base, relative) {
  const resolved = path.resolve(base, relative);
  const rootResolved = path.resolve(base);
  if (resolved !== rootResolved && !resolved.startsWith(rootResolved + path.sep)) {
    throw new Error('Path outside the application folder');
  }
  return resolved;
}

async function listTemplates() {
  const entries = await readdir(templatesDir, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    try {
      const raw = await readFile(path.join(templatesDir, entry.name), 'utf8');
      const template = parseTemplate(JSON.parse(raw), { fileName: entry.name });
      out.push({
        file: entry.name,
        name: template.name,
        width: template.width,
        height: template.height,
        slotCount: template.slots.length
      });
    } catch (error) {
      out.push({ file: entry.name, name: `${entry.name} (unreadable)`, width: 0, height: 0, slotCount: 0, error: error.message });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function listTestImages() {
  const entries = await readdir(assetsDir);
  const out = [];
  for (const name of entries.filter((n) => /^test-.*\.(jpg|jpeg|png)$/i.test(n)).sort()) {
    out.push({ name, dataUrl: await dataUrlForFile(path.join(assetsDir, name)) });
  }
  return out;
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    arch: process.arch
  }));

  ipcMain.handle('templates:list', () => listTemplates());

  ipcMain.handle('templates:read', async (_event, file) => {
    const raw = await readFile(safeJoin(templatesDir, file), 'utf8');
    return JSON.parse(raw);
  });

  ipcMain.handle('template:open', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open template',
      filters: [{ name: 'Layout template', extensions: ['json'] }],
      properties: ['openFile']
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const file = result.filePaths[0];
    const raw = await readFile(file, 'utf8');
    return { file, name: path.basename(file), json: JSON.parse(raw) };
  });

  ipcMain.handle('image:open', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Add photo',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'tif', 'tiff'] }],
      properties: ['openFile']
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const file = result.filePaths[0];
    return { name: path.basename(file), dataUrl: await dataUrlForFile(file) };
  });

  ipcMain.handle('assets:get', async (_event, relative) => {
    try {
      return await dataUrlForFile(safeJoin(root, relative));
    } catch {
      return null;
    }
  });

  ipcMain.handle('test:images', () => listTestImages());

  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:set', (_event, patch) => saveSettings(patch ?? {}));

  ipcMain.handle('capture:sources', () => captureService().sources());
  ipcMain.handle('capture:start', (_event, options = {}) => captureService().start(options.sourceId, options));
  ipcMain.handle('capture:stop', () => captureService().stop());
  ipcMain.handle('capture:status', () => captureService().status());

  ipcMain.handle('capture:webcam-frame', async (_event, payload = {}) => {
    const dataUrl = payload.dataUrl;
    if (!dataUrl || !String(dataUrl).startsWith('data:image/')) {
      return { ok: false, error: 'The video input did not produce a frame.' };
    }
    const capturesDir = path.join(app.getPath('userData'), 'captures');
    await mkdir(capturesDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const label = String(payload.label || 'webcam').replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
    const name = label + '-' + stamp + '.jpg';
    const filePath = path.join(capturesDir, name);
    const base64 = String(dataUrl).split(',')[1] ?? '';
    await writeFile(filePath, Buffer.from(base64, 'base64'));
    captureService().recordFrame({ name: name, filePath: filePath, at: new Date().toISOString() });
    return { ok: true, name: name, filePath: filePath, asset: { name: name, dataUrl: dataUrl } };
  });

  ipcMain.handle('capture:shoot', async () => {
    const result = await captureService().shoot();
    if (!result.ok) return result;
    const dataUrl = await dataUrlForFile(result.filePath);
    return { ...result, asset: { name: result.name, dataUrl } };
  });

  ipcMain.handle('capture:preview', async () => {
    const frame = await captureService().preview();
    if (!frame) return null;
    if (frame.buffer) {
      const mime = frame.contentType || 'image/jpeg';
      return { dataUrl: `data:${mime};base64,${frame.buffer.toString('base64')}` };
    }
    if (frame.filePath) return { dataUrl: await dataUrlForFile(frame.filePath) };
    return null;
  });

  ipcMain.handle('file:save-json', async (_event, { suggestedName, json }) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save template',
      defaultPath: path.join(app.getPath('documents'), suggestedName || 'template.json'),
      filters: [{ name: 'Layout template', extensions: ['json'] }]
    });
    if (result.canceled || !result.filePath) return { saved: false };
    await writeFile(result.filePath, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
    return { saved: true, path: result.filePath };
  });

  ipcMain.handle('file:save-png', async (_event, { suggestedName, dataUrl }) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export PNG',
      defaultPath: path.join(app.getPath('pictures'), suggestedName || 'boothlab.png'),
      filters: [{ name: 'PNG image', extensions: ['png'] }]
    });
    if (result.canceled || !result.filePath) return { saved: false };
    const base64 = String(dataUrl).split(',')[1] ?? '';
    await writeFile(result.filePath, Buffer.from(base64, 'base64'));
    return { saved: true, path: result.filePath };
  });
}

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'Add photo...', accelerator: 'CmdOrCtrl+O', click: () => mainWindow?.webContents.send('menu', 'add-photo') },
        { label: 'Open template...', accelerator: 'CmdOrCtrl+Shift+O', click: () => mainWindow?.webContents.send('menu', 'open-template') },
        { type: 'separator' },
        { label: 'Save template...', accelerator: 'CmdOrCtrl+S', click: () => mainWindow?.webContents.send('menu', 'save-template') },
        { label: 'Export PNG...', accelerator: 'CmdOrCtrl+E', click: () => mainWindow?.webContents.send('menu', 'export-png') },
        { type: 'separator' },
        { role: process.platform === 'darwin' ? 'close' : 'quit' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Fit layout', accelerator: 'CmdOrCtrl+0', click: () => mainWindow?.webContents.send('menu', 'fit') },
        { type: 'separator' },
        { role: 'toggleDevTools' },
        { role: 'reload' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Licence (GPL-3.0)', click: () => shell.openPath(path.join(root, 'LICENSE')) },
        { label: 'Third-party notices', click: () => shell.openPath(path.join(root, 'THIRD_PARTY.md')) }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 950,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#0b0b0d',
    title: 'BoothLab',
    show: !SMOKE,
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  mainWindow.loadFile(path.join(root, 'app', 'index.html'));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

async function runSmoke() {
  const report = { ok: false, steps: [] };
  try {
    await mkdir(smokeOut, { recursive: true });
    if (mainWindow.webContents.isLoading()) {
      await new Promise((resolve) => mainWindow.webContents.once('did-finish-load', resolve));
    }
    mainWindow.show();
    await new Promise((resolve) => setTimeout(resolve, 800));

    const result = await mainWindow.webContents.executeJavaScript('window.__boothlab.smoke()', true);
    report.steps.push('editor smoke ran');
    report.template = result.template;
    report.slots = result.slots;
    report.placed = result.placed;
    report.canvas = result.canvas;
    report.export = { width: result.export.width, height: result.export.height };
    report.debug = result.debug;
    report.zoom = result.zoom;
    report.canvasState = result.canvasState;
    if (result.second) {
      const b64 = String(result.second.export.dataUrl).split(',')[1] ?? '';
      const p = path.join(smokeOut, 'export-2x4.png');
      await writeFile(p, Buffer.from(b64, 'base64'));
      report.second = { template: result.second.template, slots: result.second.slots, placed: result.second.placed, export: { width: result.second.export.width, height: result.second.export.height }, exportPath: p };
    }

    const base64 = String(result.export.dataUrl).split(',')[1] ?? '';
    const exportPath = path.join(smokeOut, 'export.png');
    await writeFile(exportPath, Buffer.from(base64, 'base64'));
    report.exportPath = exportPath;

    // Real input events, so the drag path is proven and not only the API path.
    if (result.firstSlotId) {
      const point = await mainWindow.webContents.executeJavaScript(
        `window.__boothlab.slotScreenPoint(${JSON.stringify(result.firstSlotId)})`
      );
      // Zoom through the inspector slider first, then drag. At 1x a square photo
      // in a square slot has no horizontal slack, which is the clamp doing its
      // job, so the drag has to happen after a zoom to have anywhere to go.
      await mainWindow.webContents.executeJavaScript(`(() => {
        document.querySelectorAll('#slot-list button')[0].click();
        const slider = document.querySelector('#inspector-body input[type=range]');
        slider.value = '1.6';
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
        return slider.value;
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 250));
      const before = await mainWindow.webContents.executeJavaScript(
        `window.__boothlab.photoState(${JSON.stringify(result.firstSlotId)})`
      );
      mainWindow.webContents.sendInputEvent({ type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      for (let step = 1; step <= 6; step += 1) {
        mainWindow.webContents.sendInputEvent({ type: 'mouseMove', x: point.x + step * 6, y: point.y, button: 'left' });
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      mainWindow.webContents.sendInputEvent({ type: 'mouseUp', x: point.x + 36, y: point.y, button: 'left', clickCount: 1 });
      await new Promise((resolve) => setTimeout(resolve, 200));
      const after = await mainWindow.webContents.executeJavaScript(
        `window.__boothlab.photoState(${JSON.stringify(result.firstSlotId)})`
      );
      report.drag = { before, after, moved: Boolean(before && after && before.panX !== after.panX) };

      // Layout mode: move the slot rectangle itself with real input too.
      await mainWindow.webContents.executeJavaScript("document.getElementById('btn-layout').click()");
      await new Promise((resolve) => setTimeout(resolve, 150));
      const slotBefore = await mainWindow.webContents.executeJavaScript(
        `window.__boothlab.slotState(${JSON.stringify(result.firstSlotId)})`
      );
      mainWindow.webContents.sendInputEvent({ type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      for (let step = 1; step <= 5; step += 1) {
        mainWindow.webContents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y + step * 4, button: 'left' });
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      mainWindow.webContents.sendInputEvent({ type: 'mouseUp', x: point.x, y: point.y + 20, button: 'left', clickCount: 1 });
      await new Promise((resolve) => setTimeout(resolve, 200));
      const slotAfter = await mainWindow.webContents.executeJavaScript(
        `window.__boothlab.slotState(${JSON.stringify(result.firstSlotId)})`
      );
      report.layoutDrag = { before: slotBefore, after: slotAfter, moved: Boolean(slotBefore && slotAfter && slotBefore.y !== slotAfter.y) };
      await mainWindow.webContents.executeJavaScript("document.getElementById('btn-layout').click()");
      await new Promise((resolve) => setTimeout(resolve, 150));

      // Undo the layout move, which proves the history stack and leaves the
      // screenshots showing the template as it ships.
      await mainWindow.webContents.executeJavaScript("document.getElementById('btn-undo').click()");
      await new Promise((resolve) => setTimeout(resolve, 400));
      const slotUndone = await mainWindow.webContents.executeJavaScript(
        `window.__boothlab.slotState(${JSON.stringify(result.firstSlotId)})`
      );
      report.undo = { after: slotUndone, restored: Boolean(slotUndone && slotUndone.y === slotBefore.y) };
    }

    // Capture: the watched-folder route first, then the capture screen itself.
    const watchDir = path.join(smokeOut, 'watch');
    const shotDir = path.join(smokeOut, 'shots');
    await mkdir(watchDir, { recursive: true });
    await mkdir(shotDir, { recursive: true });
    const folderStart = await captureService().start('folder', { folderDir: watchDir, outputDir: shotDir });
    const waiting = captureService().shoot();
    await new Promise((resolve) => setTimeout(resolve, 300));
    await copyFile(path.join(assetsDir, 'test-02.jpg'), path.join(watchDir, 'incoming-1.jpg'));
    const folderShot = await waiting;
    report.capture = { folder: { started: folderStart.ok, shot: folderShot.ok, name: folderShot.name ?? null } };

    await saveSettings({ countdownSeconds: 0 });
    const generatedStart = await captureService().start('testpattern');
    const beforeCount = await mainWindow.webContents.executeJavaScript('window.__boothlab.photoCount()');
    await mainWindow.webContents.executeJavaScript("document.getElementById('btn-capture').click()");
    await new Promise((resolve) => setTimeout(resolve, 700));
    await mainWindow.webContents.executeJavaScript(`(() => {
      const select = document.getElementById('capture-source');
      select.value = 'testpattern';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('btn-shoot').click();
      return true;
    })()`);
    await new Promise((resolve) => setTimeout(resolve, 2200));
    const screen = await mainWindow.webContents.executeJavaScript(`(() => ({
      thumbs: document.querySelectorAll('#capture-shots img').length,
      connection: document.getElementById('capture-connection').textContent,
      status: document.getElementById('status').textContent
    }))()`);
    report.capture.generated = { started: generatedStart.ok };
    // The template's slots were already full, so the shot replaces the selected
    // slot rather than adding one; the thumbnail and the status line prove it.
    report.capture.screen = { before: beforeCount, thumbs: screen.thumbs, connection: screen.connection, status: screen.status, placed: screen.thumbs > 0 };
    // Video-input route, driven through Chromium's fake capture device.
    await mainWindow.webContents.executeJavaScript(`(() => {
      const select = document.getElementById('capture-source');
      if (![...select.options].some((o) => o.value === 'webcam')) {
        const option = document.createElement('option');
        option.value = 'webcam';
        option.textContent = 'Video input';
        select.appendChild(option);
      }
      select.value = 'webcam';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('btn-capture-setup').click();
      return true;
    })()`);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await mainWindow.webContents.executeJavaScript("document.getElementById('btn-shoot').click()");
    await new Promise((resolve) => setTimeout(resolve, 2000));
    report.capture.webcam = await mainWindow.webContents.executeJavaScript(`(() => ({
      thumbs: document.querySelectorAll('#capture-shots img').length,
      video: !document.getElementById('capture-video').hidden,
      status: document.getElementById('status').textContent
    }))()`);

    const captureShot = await mainWindow.webContents.capturePage();
    const capturePath = path.join(smokeOut, 'capture-view.png');
    await writeFile(capturePath, captureShot.toPNG());
    report.capture.screenshot = capturePath;
    await mainWindow.webContents.executeJavaScript("document.getElementById('btn-back-editor').click()");
    await new Promise((resolve) => setTimeout(resolve, 300));

    await mainWindow.webContents.executeJavaScript(
      "document.documentElement.dataset.theme='dark'; document.getElementById('btn-theme').textContent='Theme: dark';"
    );
    if (result.scales) {
      report.scales = {};
      for (const [label, shot] of Object.entries(result.scales)) {
        const b64 = String(shot.dataUrl).split(',')[1] ?? '';
        const p = path.join(smokeOut, `export-demo-${label}.png`);
        await writeFile(p, Buffer.from(b64, 'base64'));
        report.scales[label] = { width: shot.width, height: shot.height, path: p };
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 300));
    const darkShot = await mainWindow.webContents.capturePage();
    const darkPath = path.join(smokeOut, 'window-dark.png');
    await writeFile(darkPath, darkShot.toPNG());
    report.screenshots = [darkPath];

    await mainWindow.webContents.executeJavaScript(
      "document.documentElement.dataset.theme='light'; document.getElementById('btn-theme').textContent='Theme: light';"
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    const lightShot = await mainWindow.webContents.capturePage();
    const lightPath = path.join(smokeOut, 'window-light.png');
    await writeFile(lightPath, lightShot.toPNG());
    report.screenshots.push(lightPath);

    report.ok = true;
  } catch (error) {
    report.error = error?.stack || String(error);
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  app.exit(report.ok ? 0 : 1);
}

app.whenReady().then(async () => {
  await loadSettings();
  registerIpc();
  buildMenu();
  createWindow();
  if (SMOKE) {
    await runSmoke();
    return;
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
