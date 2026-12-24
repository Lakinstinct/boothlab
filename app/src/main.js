// BoothLab renderer entry point: template list, canvas editor, inspector and
// file actions. All disk access goes through the preload bridge.

import { parseTemplate, validateTemplate, toBoothlabJson } from './template-engine.js';
import { BoothEditor } from './editor.js';
import { History } from './history.js';
import { createThemeController } from './theme.js';
import { createCaptureView } from './capture.js';

const bridge = window.boothlab;

const state = {
  template: null,
  templateFile: null,
  templateIndex: [],
  photos: {},
  assets: new Map(),
  selectedSlotId: null,
  layoutMode: false
};

const history = new History();
const el = (id) => document.getElementById(id);

const theme = createThemeController(({ choice }) => {
  el('btn-theme').textContent = `Theme: ${choice}`;
});

const editor = new BoothEditor(el('canvas'), {
  loadAsset: (path) => bridge.getAsset(path),
  onSelect: (slotId) => {
    state.selectedSlotId = slotId;
    renderSlotList();
    renderInspector();
  },
  onSlotGeometry: () => renderInspector(),
  onLayoutChanged: () => commit('Layout updated'),
  onPhotoChanged: () => renderInspector(),
  onZoom: (zoom) => {
    el('zoom-readout').textContent = `${Math.round(zoom * 100)}%`;
  }
});

function setStatus(message) {
  el('status').textContent = message;
}

function toast(message) {
  let node = document.querySelector('.toast');
  if (!node) {
    node = document.createElement('div');
    node.className = 'toast';
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 2200);
}

function snapshot() {
  return {
    template: JSON.parse(JSON.stringify(state.template)),
    photos: JSON.parse(JSON.stringify(state.photos)),
    selectedSlotId: state.selectedSlotId
  };
}

function commit(message) {
  history.record(snapshot());
  updateHistoryButtons();
  if (message) setStatus(message);
}

function updateHistoryButtons() {
  el('btn-undo').disabled = !history.canUndo;
  el('btn-redo').disabled = !history.canRedo;
}

async function restore(snap) {
  state.template = snap.template;
  state.photos = snap.photos;
  state.selectedSlotId = snap.selectedSlotId ?? null;
  await editor.loadTemplate(state);
  editor.selectSlot(state.selectedSlotId);
  renderSlotList();
  renderInspector();
  renderTemplateFacts();
  updateHistoryButtons();
}

async function loadTemplate(entry) {
  try {
    const json = entry.json ?? (await bridge.readTemplate(entry.file));
    const template = parseTemplate(json, { fileName: entry.file || entry.name });
    const check = validateTemplate(template);
    if (!check.ok) {
      setStatus(`Template problem: ${check.errors[0]}`);
      toast(check.errors[0]);
      return;
    }
    state.template = template;
    state.templateFile = entry.file || null;
    state.photos = {};
    state.selectedSlotId = template.slots[0]?.id ?? null;
    history.clear();
    await editor.loadTemplate(state);
    history.reset(snapshot());
    editor.fit();
    editor.selectSlot(state.selectedSlotId);
    renderTemplateList();
    renderSlotList();
    renderInspector();
    renderTemplateFacts();
    updateHistoryButtons();
    setStatus(`Loaded "${template.name}": ${template.slots.length} slots, ${template.width}x${template.height}`);
  } catch (error) {
    setStatus(`Could not load template: ${error.message}`);
    toast(error.message);
  }
}

async function addPhotoToSelectedSlot() {
  if (!state.template) return;
  const slotId = state.selectedSlotId || state.template.slots[0]?.id;
  if (!slotId) return;
  const asset = await bridge.openImage();
  if (asset) await assignPhoto(slotId, asset);
}

async function measureAsset(asset) {
  if (asset.width > 0 && asset.height > 0) return asset;
  const image = new Image();
  image.src = asset.dataUrl;
  await image.decode();
  asset.width = image.naturalWidth;
  asset.height = image.naturalHeight;
  return asset;
}

async function assignPhoto(slotId, asset) {
  await measureAsset(asset);
  state.assets.set(asset.name, asset);
  state.photos[slotId] = { assetName: asset.name, zoom: 1, panX: 0, panY: 0 };
  const slot = state.template.slots.find((s) => s.id === slotId);
  const existing = editor.photoObjects.get(slotId);
  if (existing) {
    editor.canvas.remove(existing);
    editor.photoObjects.delete(slotId);
  }
  await editor.placePhoto(slot, state.photos[slotId]);
  editor.selectSlot(slotId);
  commit(`Placed "${asset.name}" in slot ${slot.index + 1}`);
  renderSlotList();
  renderInspector();
}

function clearSelectedSlot() {
  const slotId = state.selectedSlotId;
  if (!slotId || !state.photos[slotId]) return;
  const image = editor.photoObjects.get(slotId);
  if (image) {
    editor.canvas.remove(image);
    editor.photoObjects.delete(slotId);
  }
  delete state.photos[slotId];
  editor.canvas.requestRenderAll();
  const slot = state.template.slots.find((s) => s.id === slotId);
  commit(`Cleared slot ${slot.index + 1}`);
  renderSlotList();
  renderInspector();
}

function renderTemplateList() {
  const list = el('template-list');
  list.innerHTML = '';
  for (const entry of state.templateIndex) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.setAttribute('aria-current', String(state.templateFile === entry.file));
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = entry.name;
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = String(entry.slotCount);
    button.append(name, meta);
    button.addEventListener('click', () => loadTemplate(entry));
    li.appendChild(button);
    list.appendChild(li);
  }
}

function renderSlotList() {
  const list = el('slot-list');
  const template = state.template;
  el('slot-count').textContent = template ? String(template.slots.length) : '';
  list.innerHTML = '';
  if (!template) return;
  for (const slot of template.slots) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.setAttribute('aria-current', String(slot.id === state.selectedSlotId));
    const assignment = state.photos[slot.id];
    const asset = assignment ? state.assets.get(assignment.assetName) : null;
    const thumb = document.createElement(asset ? 'img' : 'span');
    thumb.className = asset ? 'slot-thumb' : 'slot-thumb slot-empty';
    if (asset) {
      thumb.src = asset.dataUrl;
      thumb.alt = '';
    } else {
      thumb.textContent = String(slot.index + 1);
    }
    const label = document.createElement('span');
    label.textContent = asset ? asset.name : `Slot ${slot.index + 1}`;
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = `${Math.round(slot.width)}x${Math.round(slot.height)}`;
    button.append(thumb, label, meta);
    button.addEventListener('click', () => {
      editor.selectSlot(slot.id);
      state.selectedSlotId = slot.id;
      renderSlotList();
      renderInspector();
    });
    li.appendChild(button);
    list.appendChild(li);
  }
}

function renderInspector() {
  const body = el('inspector-body');
  const template = state.template;
  const slot = template?.slots.find((s) => s.id === state.selectedSlotId);
  body.innerHTML = '';
  if (!slot) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'Select a slot on the canvas.';
    body.appendChild(empty);
    return;
  }

  const numberField = (label, value, onChange, min = -10000, max = 10000) => {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const l = document.createElement('label');
    l.textContent = label;
    const input = document.createElement('input');
    input.type = 'number';
    input.value = String(Math.round(value));
    input.min = String(min);
    input.max = String(max);
    input.addEventListener('change', () => {
      const next = Number(input.value);
      if (Number.isFinite(next)) onChange(next);
    });
    wrap.append(l, input);
    return wrap;
  };

  const geometryChanged = (message) => {
    const live = template.slots.find((s) => s.id === slot.id);
    const rect = editor.slotObjects.get(slot.id);
    const image = editor.photoObjects.get(slot.id);
    const assignment = state.photos[slot.id];
    if (rect) rect.set({ left: live.x, top: live.y, width: live.width, height: live.height, angle: live.rotation });
    if (image && assignment) {
      image.clipPath.set({
        left: live.x + live.width / 2,
        top: live.y + live.height / 2,
        width: live.width,
        height: live.height,
        angle: live.rotation
      });
      editor.applyPhotoPlacement(live, image, assignment);
    }
    editor.canvas.requestRenderAll();
    commit(message);
    renderSlotList();
  };

  body.append(
    numberField('X', slot.x, (v) => {
      slot.x = v;
      geometryChanged('Slot moved');
    }),
    numberField('Y', slot.y, (v) => {
      slot.y = v;
      geometryChanged('Slot moved');
    }),
    numberField('Width', slot.width, (v) => {
      slot.width = Math.max(8, v);
      geometryChanged('Slot resized');
    }, 8),
    numberField('Height', slot.height, (v) => {
      slot.height = Math.max(8, v);
      geometryChanged('Slot resized');
    }, 8),
    numberField('Rotation', slot.rotation, (v) => {
      slot.rotation = v;
      geometryChanged('Slot rotated');
    }, -180, 180)
  );

  const assignment = state.photos[slot.id];
  if (assignment) {
    const zoomField = document.createElement('div');
    zoomField.className = 'field';
    const l = document.createElement('label');
    l.textContent = 'Zoom';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '1';
    input.max = '4';
    input.step = '0.05';
    input.value = String(assignment.zoom ?? 1);
    input.addEventListener('input', () => {
      assignment.zoom = Number(input.value);
      const image = editor.photoObjects.get(slot.id);
      if (image) editor.applyPhotoPlacement(slot, image, assignment);
      editor.canvas.requestRenderAll();
    });
    input.addEventListener('change', () => commit('Photo zoomed'));
    zoomField.append(l, input);

    const info = document.createElement('p');
    info.className = 'muted';
    info.textContent = `Photo: ${assignment.assetName}`;

    const recentre = document.createElement('button');
    recentre.textContent = 'Recentre photo';
    recentre.addEventListener('click', () => {
      assignment.panX = 0;
      assignment.panY = 0;
      assignment.zoom = 1;
      const image = editor.photoObjects.get(slot.id);
      if (image) editor.applyPhotoPlacement(slot, image, assignment);
      editor.canvas.requestRenderAll();
      commit('Photo recentred');
      renderInspector();
    });

    body.append(zoomField, info, recentre);
  } else {
    const add = document.createElement('button');
    add.className = 'primary';
    add.textContent = 'Add photo to this slot';
    add.addEventListener('click', async () => {
      const asset = await bridge.openImage();
      if (asset) await assignPhoto(slot.id, asset);
    });
    body.appendChild(add);
  }
}

function renderTemplateFacts() {
  const facts = el('template-facts');
  const template = state.template;
  facts.innerHTML = '';
  if (!template) return;
  const rows = [
    ['Name', template.name],
    ['Source', template.source],
    ['Size', `${template.width} x ${template.height} px`],
    ['DPI', String(template.dpi)],
    ['Slots', String(template.slots.length)],
    ['Overlay', template.overlay?.image ? 'yes' : 'none']
  ];
  for (const [term, value] of rows) {
    const dt = document.createElement('dt');
    dt.textContent = term;
    const dd = document.createElement('dd');
    dd.textContent = value;
    facts.append(dt, dd);
  }
  el('layout-info').textContent = `${template.width} x ${template.height} px at ${template.dpi} dpi`;
}

async function exportPng() {
  if (!state.template) return;
  const multiplier = Number(el('export-scale')?.value || 2);
  setStatus('Rendering export...');
  const result = await editor.exportPNG(multiplier);
  const saved = await bridge.savePng({
    suggestedName: `${state.template.name.replace(/[^\w-]+/g, '-').toLowerCase()}-${result.width}x${result.height}.png`,
    dataUrl: result.dataUrl
  });
  if (saved?.saved) {
    setStatus(`Exported ${result.width} x ${result.height} px to ${saved.path}`);
    toast('PNG exported');
  } else {
    setStatus('Export cancelled');
  }
}

async function saveTemplate() {
  if (!state.template) return;
  const photos = {};
  for (const [slotId, assignment] of Object.entries(state.photos)) {
    photos[slotId] = { name: assignment.assetName };
  }
  const saved = await bridge.saveJson({
    suggestedName: `${state.template.name.replace(/[^\w-]+/g, '-').toLowerCase()}.boothlab.json`,
    json: toBoothlabJson(state.template, photos)
  });
  if (saved?.saved) {
    setStatus(`Template saved to ${saved.path}`);
    toast('Template saved');
  }
}

async function openTemplateFile() {
  const result = await bridge.openTemplateFile();
  if (!result) return;
  await loadTemplate({ file: result.file, name: result.name, json: result.json });
}

const captureView = createCaptureView({
  bridge,
  assignPhoto,
  getTemplate: () => state.template,
  getPhotos: () => state.photos,
  setStatus
});

function wireToolbar() {
  el('btn-capture').addEventListener('click', () => captureView.open());
  el('btn-back-editor').addEventListener('click', () => captureView.close());
  el('btn-add-photo').addEventListener('click', addPhotoToSelectedSlot);
  el('btn-clear-slot').addEventListener('click', clearSelectedSlot);
  el('btn-fit').addEventListener('click', () => editor.fit());
  el('btn-zoom-in').addEventListener('click', () => editor.setViewZoom(editor.viewZoom * 1.15));
  el('btn-zoom-out').addEventListener('click', () => editor.setViewZoom(editor.viewZoom / 1.15));
  el('btn-undo').addEventListener('click', async () => {
    const snap = history.undo();
    if (snap) {
      await restore(snap);
      setStatus('Undo');
    }
  });
  el('btn-redo').addEventListener('click', async () => {
    const snap = history.redo();
    if (snap) {
      await restore(snap);
      setStatus('Redo');
    }
  });
  el('btn-layout').addEventListener('click', () => {
    state.layoutMode = !state.layoutMode;
    el('btn-layout').setAttribute('aria-pressed', String(state.layoutMode));
    editor.setLayoutMode(state.layoutMode);
    setStatus(state.layoutMode ? 'Layout mode: drag or resize slot rectangles' : 'Photo mode: drag to pan, scroll to zoom');
  });
  el('btn-export').addEventListener('click', exportPng);
  el('btn-save').addEventListener('click', saveTemplate);
  el('btn-open-template').addEventListener('click', openTemplateFile);
  el('btn-theme').addEventListener('click', () => theme.cycle());
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (document.activeElement?.tagName === 'INPUT') return;
      clearSelectedSlot();
    }
  });
}

async function boot() {
  theme.apply();
  wireToolbar();
  const info = await bridge.appInfo();
  el('app-version').textContent = info.version;
  state.templateIndex = await bridge.listTemplates();
  if (state.templateIndex.length > 0) await loadTemplate(state.templateIndex[0]);
  setStatus('Ready');
}

// The smoke test drives the same code paths the buttons drive, so it proves the
// editor works without a person at the keyboard.
window.__boothlab = {
  // Used by the smoke runner to aim real input events at a slot.
  slotScreenPoint(slotId) {
    const slot = state.template.slots.find((s) => s.id === slotId);
    const rect = editor.canvas.getElement().getBoundingClientRect();
    const zoom = editor.viewZoom;
    return {
      x: Math.round(rect.left + (slot.x + slot.width / 2) * zoom),
      y: Math.round(rect.top + (slot.y + slot.height / 2) * zoom)
    };
  },

  slotState(slotId) {
    const slot = state.template.slots.find((s) => s.id === slotId);
    return slot ? { x: slot.x, y: slot.y, width: slot.width, height: slot.height } : null;
  },

  photoCount() {
    return Object.keys(state.photos).length;
  },

  photoState(slotId) {
    const assignment = state.photos[slotId];
    return assignment ? { panX: assignment.panX, panY: assignment.panY, zoom: assignment.zoom } : null;
  },

  // Drives the same code paths the buttons drive, so the editor is proven
  // without a person at the keyboard. Two passes: a third-party collage file
  // first, then the bundled demo strip that the screenshots show.
  async smoke() {
    const templates = await bridge.listTemplates();
    const images = await bridge.testImages();

    const upstream = templates.find((t) => t.file.includes('2x4'));
    let second = null;
    if (upstream) {
      await loadTemplate(upstream);
      const wanted = Math.min(images.length, state.template.slots.length);
      for (let i = 0; i < wanted; i += 1) {
        await assignPhoto(state.template.slots[i].id, images[i]);
      }
      const shot = await editor.exportPNG(1);
      second = {
        template: state.template.name,
        slots: state.template.slots.length,
        placed: Object.keys(state.photos).length,
        export: { width: shot.width, height: shot.height, dataUrl: shot.dataUrl }
      };
    }

    const demo = templates.find((t) => t.file.includes('demo')) || templates[0];
    await loadTemplate(demo);
    const slots = state.template.slots.slice(0, Math.min(images.length, state.template.slots.length));
    for (let i = 0; i < slots.length; i += 1) {
      await assignPhoto(slots[i].id, images[i]);
    }
    const first = slots[0];
    // Exports are taken with the photo centred at 1x so the shipped PNG shows
    // the layout as designed; the drag and zoom are exercised after this.
    const scales = {};
    for (const multiplier of [1, 2, 4]) {
      const shot = await editor.exportPNG(multiplier);
      scales[`${multiplier}x`] = { width: shot.width, height: shot.height, dataUrl: shot.dataUrl };
    }
    const exported = scales['1x'];

    return {
      second,
      scales,
      firstSlotId: first ? first.id : null,
      template: state.template.name,
      slots: state.template.slots.length,
      placed: Object.keys(state.photos).length,
      canvas: { width: state.template.width, height: state.template.height },
      export: { width: exported.width, height: exported.height, dataUrl: exported.dataUrl }
    };
  }
};

boot();
