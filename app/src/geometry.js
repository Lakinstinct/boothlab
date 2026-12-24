// Slot and photo geometry. Pure functions, no canvas dependency, so the maths
// can be tested in Node and reused by the exporter.

export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export function coverScale(imageWidth, imageHeight, boxWidth, boxHeight) {
  if (imageWidth <= 0 || imageHeight <= 0) throw new Error('Image has no size');
  return Math.max(boxWidth / imageWidth, boxHeight / imageHeight);
}

export function containScale(imageWidth, imageHeight, boxWidth, boxHeight) {
  if (imageWidth <= 0 || imageHeight <= 0) throw new Error('Image has no size');
  return Math.min(boxWidth / imageWidth, boxHeight / imageHeight);
}

// How far the photo may be panned before an edge enters the slot.
export function panLimits(slot, imageWidth, imageHeight, zoom = 1) {
  const scale = coverScale(imageWidth, imageHeight, slot.width, slot.height) * zoom;
  return {
    maxX: Math.max(0, (imageWidth * scale - slot.width) / 2),
    maxY: Math.max(0, (imageHeight * scale - slot.height) / 2),
    scale
  };
}

export function slotCentre(slot) {
  return { x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 };
}

// Placement of a photo inside a slot, in canvas coordinates.
// panX/panY are slot-local offsets (0,0 centres the photo) and the whole
// placement is rotated about the slot centre by the slot's rotation.
export function photoPlacement(slot, imageWidth, imageHeight, view = {}) {
  const zoom = view.zoom && view.zoom > 0 ? view.zoom : 1;
  const limits = panLimits(slot, imageWidth, imageHeight, zoom);
  const panX = clamp(view.panX ?? 0, -limits.maxX, limits.maxX);
  const panY = clamp(view.panY ?? 0, -limits.maxY, limits.maxY);
  const rotation = slot.rotation ?? 0;
  const theta = (rotation * Math.PI) / 180;
  const centre = slotCentre(slot);
  return {
    left: centre.x + panX * Math.cos(theta) - panY * Math.sin(theta),
    top: centre.y + panX * Math.sin(theta) + panY * Math.cos(theta),
    scale: limits.scale,
    angle: rotation,
    panX,
    panY,
    zoom,
    maxX: limits.maxX,
    maxY: limits.maxY
  };
}

// Zoom limits that keep the photo covering the slot.
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 6;

export function zoomToFit(canvasWidth, canvasHeight, viewWidth, viewHeight) {
  return Math.min(viewWidth / canvasWidth, viewHeight / canvasHeight, 1);
}
