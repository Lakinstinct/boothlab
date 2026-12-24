// BoothLab desktop shell. One window, one renderer, no remote content.
// `npm start` opens the app; `npm run smoke` drives the editor without a person
// at the keyboard and writes proof images.

import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTemplate } from '../app/src/template-engine.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const templatesDir = path.join(root, 'templates');
const assetsDir = path.join(root, 'app', 'assets');

const SMOKE = process.argv.includes('--smoke');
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
