// Template engine.
//
// One internal template shape is read from several file formats so that a
// booth operator can drop in a layout from another open-source booth:
//
//   * Photobooth Project collage JSON (MIT) - the format this engine writes
//     back out, because it carries a rectangle per slot.
//   * BoothLab template JSON - the same data with an explicit version, dpi,
//     background colour and overlay image.
//
// Both are normalised to:
//   { name, source, width, height, dpi, background, overlay, slots: [...] }

import { evaluateExpression } from './expression.js';

export const BOOTHLAB_FORMAT = 'boothlab.template/1';
export const DEFAULT_DPI = 300;

const toNumber = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

function resolveEntry(entry, dims) {
  if (!Array.isArray(entry)) throw new Error('Each layout slot must be an array');
  const [x, y, width, height, rotation = 0, applyFrame = false] = entry;
  if (x === undefined || y === undefined || width === undefined || height === undefined) {
    throw new Error('Each layout slot needs x, y, width and height');
  }
  return {
    x: evaluateExpression(x, dims),
    y: evaluateExpression(y, dims),
    width: evaluateExpression(width, dims),
    height: evaluateExpression(height, dims),
    rotation: evaluateExpression(rotation, dims),
    applyFrame: applyFrame === true || applyFrame === 'true' || applyFrame === 1
  };
}

// Read a Photobooth Project collage file (array root or extended object root).
export function parseCollage(json, meta = {}) {
  if (!json || typeof json !== 'object') throw new Error('Collage file is not an object');
  const root = Array.isArray(json) ? { layout: json } : json;
  const layout = Array.isArray(root.layout) ? root.layout : [];
  if (layout.length === 0) throw new Error('Collage file has no layout slots');

  const width = toNumber(root.width, 0);
  const height = toNumber(root.height, 0);
  const aspect = typeof root.aspect_ratio === 'string' ? root.aspect_ratio.split(':') : null;
  let canvasWidth = width;
  let canvasHeight = height;
  if ((!canvasWidth || !canvasHeight) && aspect && aspect.length === 2) {
    const w = toNumber(aspect[0], 0);
    const h = toNumber(aspect[1], 0);
    if (w > 0 && h > 0) {
      canvasHeight = 1800;
      canvasWidth = Math.round((canvasHeight * w) / h);
    }
  }
  if (!canvasWidth || !canvasHeight) throw new Error('Collage file has no width and height');

  const dims = { x: canvasWidth, y: canvasHeight };
  return normalise({
    format: BOOTHLAB_FORMAT,
    name: meta.name || root.name || meta.fileName || 'Untitled layout',
    author: root.author ?? meta.author ?? '',
    source: meta.source || 'photoboothproject-collage',
    sourceFile: meta.fileName || '',
    width: canvasWidth,
    height: canvasHeight,
    dpi: toNumber(root.dpi, DEFAULT_DPI),
    background: {
      color: root.background_color || '#FFFFFF',
      image: root.background || ''
    },
    overlay: {
      image: root.frame || '',
      mode: root.apply_frame === 'always' ? 'always' : root.apply_frame === 'once' ? 'once' : 'none'
    },
    text: {
      enabled: root.text_custom_style === true || root.text_custom_style === 'true',
      line1: root.text_line1 ?? '',
      line2: root.text_line2 ?? '',
      line3: root.text_line3 ?? '',
      fontSize: toNumber(root.text_font_size, 0),
      rotation: toNumber(root.text_rotation, 0),
      color: root.text_font_color || '',
      x: toNumber(root.text_locationx, 0),
      y: toNumber(root.text_locationy, 0),
      lineSpace: toNumber(root.text_linespace, 0)
    },
    slots: layout.map((entry) => resolveEntry(entry, dims))
  });
}

// Read a BoothLab template file.
export function parseBoothlab(json, meta = {}) {
  if (!json || typeof json !== 'object') throw new Error('Template file is not an object');
  if (json.format && json.format !== BOOTHLAB_FORMAT) {
    throw new Error(`Unknown template format "${json.format}"`);
  }
  const width = toNumber(json.width, 0);
  const height = toNumber(json.height, 0);
  if (!width || !height) throw new Error('Template needs width and height');
  const dims = { x: width, y: height };
  const slots = Array.isArray(json.slots) ? json.slots : [];
  if (slots.length === 0) throw new Error('Template has no slots');
  return normalise({
    format: BOOTHLAB_FORMAT,
    name: json.name || meta.name || meta.fileName || 'Untitled layout',
    author: json.author ?? '',
    source: json.source || 'boothlab',
    sourceFile: meta.fileName || '',
    width,
    height,
    dpi: toNumber(json.dpi, DEFAULT_DPI),
    background: { color: json.background?.color || '#FFFFFF', image: json.background?.image || '' },
    overlay: { image: json.overlay?.image || '', mode: json.overlay?.mode || 'none' },
    text: { enabled: false, line1: '', line2: '', line3: '', fontSize: 0, rotation: 0, color: '', x: 0, y: 0, lineSpace: 0 },
    slots: slots.map((slot) => ({
      x: evaluateExpression(slot.x, dims),
      y: evaluateExpression(slot.y, dims),
      width: evaluateExpression(slot.width, dims),
      height: evaluateExpression(slot.height, dims),
      rotation: evaluateExpression(slot.rotation ?? 0, dims),
      applyFrame: slot.applyFrame === true
    }))
  });
}

export function parseTemplate(json, meta = {}) {
  if (json && typeof json === 'object' && !Array.isArray(json) && json.format === BOOTHLAB_FORMAT) {
    return parseBoothlab(json, meta);
  }
  if (json && typeof json === 'object' && !Array.isArray(json) && Array.isArray(json.slots)) {
    return parseBoothlab(json, meta);
  }
  return parseCollage(json, meta);
}

function normalise(template) {
  const slots = template.slots.map((slot, index) => ({
    id: `slot-${index + 1}`,
    index,
    x: round(slot.x),
    y: round(slot.y),
    width: round(slot.width),
    height: round(slot.height),
    rotation: round(slot.rotation),
    applyFrame: Boolean(slot.applyFrame)
  }));
  return { ...template, slots };
}

const round = (n) => Math.round(n * 1000) / 1000;

export function validateTemplate(template) {
  const errors = [];
  if (!(template.width > 0) || !(template.height > 0)) errors.push('Canvas has no size');
  template.slots.forEach((slot, index) => {
    const label = `Slot ${index + 1}`;
    if (!(slot.width > 0) || !(slot.height > 0)) errors.push(`${label} has no size`);
    if (slot.x < -0.5 || slot.y < -0.5) errors.push(`${label} starts outside the canvas`);
    if (slot.x + slot.width > template.width + 0.5) errors.push(`${label} runs past the right edge`);
    if (slot.y + slot.height > template.height + 0.5) errors.push(`${label} runs past the bottom edge`);
  });
  return { ok: errors.length === 0, errors };
}

// Write the layout back out as a Photobooth Project collage file.
export function toCollageJson(template) {
  const json = {
    name: template.name,
    author: template.author || '',
    width: String(Math.round(template.width)),
    height: String(Math.round(template.height)),
    background_color: template.background?.color || '#FFFFFF',
    layout: template.slots.map((slot) => [
      String(round(slot.x)),
      String(round(slot.y)),
      String(round(slot.width)),
      String(round(slot.height)),
      String(round(slot.rotation)),
      Boolean(slot.applyFrame)
    ])
  };
  if (template.overlay?.image) {
    json.frame = template.overlay.image;
    json.apply_frame = template.overlay.mode === 'always' ? 'always' : 'once';
  }
  return json;
}

export function toBoothlabJson(template, photos = {}) {
  return {
    format: BOOTHLAB_FORMAT,
    name: template.name,
    width: template.width,
    height: template.height,
    dpi: template.dpi || DEFAULT_DPI,
    background: template.background,
    overlay: template.overlay,
    slots: template.slots.map((slot) => ({
      x: slot.x,
      y: slot.y,
      width: slot.width,
      height: slot.height,
      rotation: slot.rotation,
      applyFrame: slot.applyFrame,
      photo: photos[slot.id] ? photos[slot.id].name : null
    }))
  };
}
