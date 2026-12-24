// Canvas editor built on Fabric.js (MIT). It renders one template: background,
// one clipping rectangle per slot, the photos placed inside those rectangles
// and an optional frame overlay on top.

import { Canvas, Rect, FabricImage } from '../vendor/fabric.mjs';
import { photoPlacement, panLimits, clamp, MIN_ZOOM, MAX_ZOOM } from './geometry.js';

const ACCENT = '#2f6df6';

function slotLocalPoint(slot, x, y) {
  const theta = (-(slot.rotation ?? 0) * Math.PI) / 180;
  const cx = slot.x + slot.width / 2;
  const cy = slot.y + slot.height / 2;
  const dx = x - cx;
  const dy = y - cy;
  return {
    x: cx + dx * Math.cos(theta) - dy * Math.sin(theta),
    y: cy + dx * Math.sin(theta) + dy * Math.cos(theta)
  };
}

export function pointInSlot(slot, x, y) {
  const p = slotLocalPoint(slot, x, y);
  return p.x >= slot.x && p.x <= slot.x + slot.width && p.y >= slot.y && p.y <= slot.y + slot.height;
}

export class BoothEditor {
  constructor(canvasEl, handlers = {}) {
    this.handlers = handlers;
    this.state = null;
    this.viewZoom = 1;
    this.layoutMode = false;
    this.slotObjects = new Map();
    this.photoObjects = new Map();
    this.overlayObject = null;
    this.selectedSlotId = null;
    this.loadAsset = handlers.loadAsset || (async () => null);

    this.canvas = new Canvas(canvasEl, {
      preserveObjectStacking: true,
      selection: false,
      backgroundColor: '#ffffff',
      stopContextMenu: true,
      fireRightClick: false
    });

    this.canvas.on('mouse:wheel', (event) => this.handleWheel(event));
    this.canvas.on('mouse:down', (event) => this.handleMouseDown(event));
    this.canvas.on('object:moving', (event) => this.handleObjectMoving(event));
    this.canvas.on('object:modified', () => this.handlers.onLayoutChanged?.());
    this.canvas.on('object:scaling', (event) => this.handleObjectScaling(event));
    window.addEventListener('resize', () => this.applyViewZoom());
  }

  setLayoutMode(enabled) {
    this.layoutMode = enabled;
    for (const rect of this.slotObjects.values()) {
      rect.selectable = enabled;
      rect.evented = enabled;
      rect.hoverCursor = 'move';
      rect.set({ strokeDashArray: enabled ? [6, 4] : undefined, stroke: enabled ? ACCENT : 'rgba(47,109,246,0.45)' });
    }
    for (const photo of this.photoObjects.values()) {
      photo.selectable = !enabled;
      photo.evented = !enabled;
      photo.hoverCursor = 'grab';
    }
    this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
  }

  async loadTemplate(state) {
    this.state = state;
    this.canvas.clear();
    this.slotObjects.clear();
    this.photoObjects.clear();
    this.overlayObject = null;
    const { template } = state;
    this.canvas.backgroundColor = template.background?.color || '#ffffff';

    for (const slot of template.slots) {
      const rect = new Rect({
        left: slot.x,
        top: slot.y,
        width: slot.width,
        height: slot.height,
        originX: 'left',
        originY: 'top',
        angle: slot.rotation,
        fill: 'transparent',
        stroke: ACCENT,
        strokeWidth: 2 / Math.max(this.viewZoom, 0.1),
        strokeUniform: true,
        strokeDashArray: [6, 4],
        selectable: false,
        evented: false,
        data: { slotId: slot.id, kind: 'slot' }
      });
      rect.rotate(slot.rotation, false);
      this.slotObjects.set(slot.id, rect);
      this.canvas.add(rect);
    }

    for (const slot of template.slots) {
      const assignment = state.photos[slot.id];
      if (assignment) await this.placePhoto(slot, assignment);
    }

    if (template.overlay?.image) {
      const url = await this.loadAsset(template.overlay.image);
      if (url) {
        const overlay = await FabricImage.fromURL(url);
        overlay.set({
          left: 0,
          top: 0,
          originX: 'left',
          originY: 'top',
          selectable: false,
          evented: false,
          data: { kind: 'overlay' }
        });
        overlay.scaleToWidth(template.width);
        overlay.scaleToHeight(template.height);
        this.overlayObject = overlay;
        this.canvas.add(overlay);
      }
    }

    this.raiseChrome();
    this.setLayoutMode(this.layoutMode);
    this.applyViewZoom();
  }

  async placePhoto(slot, assignment) {
    const asset = this.state.assets.get(assignment.assetName);
    if (!asset) return;
    const image = await FabricImage.fromURL(asset.dataUrl);
    image.set({
      originX: 'center',
      originY: 'center',
      selectable: !this.layoutMode,
      evented: !this.layoutMode,
      hoverCursor: 'grab',
      hasControls: false,
      lockScalingX: true,
      lockScalingY: true,
      lockRotation: true,
      data: { slotId: slot.id, kind: 'photo' }
    });
    image.clipPath = new Rect({
      left: slot.x + slot.width / 2,
      top: slot.y + slot.height / 2,
      width: slot.width,
      height: slot.height,
      originX: 'center',
      originY: 'center',
      angle: slot.rotation,
      absolutePositioned: true
    });
    this.photoObjects.set(slot.id, image);
    this.canvas.add(image);
    this.raiseChrome();
    this.applyPhotoPlacement(slot, image, assignment);
    this.canvas.requestRenderAll();
  }

  // The frame overlay and the slot outlines always sit above the photos.
  raiseChrome() {
    if (this.overlayObject) this.canvas.bringObjectToFront(this.overlayObject);
    for (const rect of this.slotObjects.values()) this.canvas.bringObjectToFront(rect);
  }

  applyPhotoPlacement(slot, image, assignment) {
    const asset = this.state.assets.get(assignment.assetName);
    const placement = photoPlacement(slot, asset.width, asset.height, assignment);
    image.set({ left: placement.left, top: placement.top, scaleX: placement.scale, scaleY: placement.scale, angle: placement.angle });
    image.__prevLeft = placement.left;
    image.__prevTop = placement.top;
    assignment.panX = placement.panX;
    assignment.panY = placement.panY;
    image.setCoords();
  }

  slotAt(x, y) {
    const slots = this.state?.template.slots ?? [];
    for (const slot of slots) {
      if (pointInSlot(slot, x, y)) return slot;
    }
    return null;
  }

  handleWheel(event) {
    if (!this.state) return;
    const e = event.e;
    const pointer = this.canvas.getPointer(e);
    const slot = this.slotAt(pointer.x, pointer.y);
    const assignment = slot ? this.state.photos[slot.id] : null;
    if (assignment && !this.layoutMode) {
      const direction = e.deltaY < 0 ? 1 : -1;
      const next = clamp((assignment.zoom ?? 1) * (direction > 0 ? 1.08 : 1 / 1.08), MIN_ZOOM, MAX_ZOOM);
      if (next !== assignment.zoom) {
        assignment.zoom = next;
        const image = this.photoObjects.get(slot.id);
        if (image) this.applyPhotoPlacement(slot, image, assignment);
        this.canvas.requestRenderAll();
        this.handlers.onPhotoChanged?.(slot.id, assignment);
      }
      return;
    }
    const direction = e.deltaY < 0 ? 1 : -1;
    this.setViewZoom(this.viewZoom * (direction > 0 ? 1.08 : 1 / 1.08));
  }

  handleMouseDown(event) {
    const target = event.target;
    if (!this.state) return;
    if (target?.data?.kind === 'slot') {
      this.selectSlot(target.data.slotId);
      return;
    }
    if (target?.data?.kind === 'photo') {
      this.selectSlot(target.data.slotId);
      return;
    }
    if (!target) {
      const pointer = this.canvas.getPointer(event.e);
      const slot = this.slotAt(pointer.x, pointer.y);
      if (slot) this.selectSlot(slot.id);
    }
  }

  handleObjectMoving(event) {
    const target = event.target;
    if (!target) return;

    // Dragging a photo pans it inside its slot; the placement clamp keeps the
    // slot covered, so the photo can never slide off and leave a gap.
    if (target.data?.kind === 'photo') {
      const slot = this.state.template.slots.find((s) => s.id === target.data.slotId);
      const assignment = this.state.photos[slot?.id];
      if (!slot || !assignment) return;
      const theta = (-(slot.rotation ?? 0) * Math.PI) / 180;
      const dx = target.left - (target.__prevLeft ?? target.left);
      const dy = target.top - (target.__prevTop ?? target.top);
      const localX = dx * Math.cos(theta) - dy * Math.sin(theta);
      const localY = dx * Math.sin(theta) + dy * Math.cos(theta);
      assignment.panX = (assignment.panX ?? 0) + localX;
      assignment.panY = (assignment.panY ?? 0) + localY;
      this.applyPhotoPlacement(slot, target, assignment);
      this.canvas.requestRenderAll();
      this.handlers.onPhotoChanged?.(slot.id, assignment);
      return;
    }

    if (target.data?.kind !== 'slot') return;
    const slot = this.state.template.slots.find((s) => s.id === target.data.slotId);
    if (!slot) return;
    slot.x = Math.round(target.left);
    slot.y = Math.round(target.top);
    const image = this.photoObjects.get(slot.id);
    const assignment = this.state.photos[slot.id];
    if (image && assignment) this.applyPhotoPlacement(slot, image, assignment);
    this.handlers.onSlotGeometry?.(slot);
  }

  handleObjectScaling(event) {
    const target = event.target;
    if (!target || target.data?.kind !== 'slot') return;
    const slot = this.state.template.slots.find((s) => s.id === target.data.slotId);
    if (!slot) return;
    slot.x = Math.round(target.left);
    slot.y = Math.round(target.top);
    slot.width = Math.round(target.width * target.scaleX);
    slot.height = Math.round(target.height * target.scaleY);
    target.set({ width: slot.width, height: slot.height, scaleX: 1, scaleY: 1 });
    const image = this.photoObjects.get(slot.id);
    const assignment = this.state.photos[slot.id];
    if (image && assignment) {
      image.clipPath.set({
        left: slot.x + slot.width / 2,
        top: slot.y + slot.height / 2,
        width: slot.width,
        height: slot.height
      });
      this.applyPhotoPlacement(slot, image, assignment);
    }
    this.handlers.onSlotGeometry?.(slot);
  }

  selectSlot(slotId) {
    this.selectedSlotId = slotId;
    for (const [id, rect] of this.slotObjects) {
      rect.set({ stroke: id === slotId ? ACCENT : 'rgba(47,109,246,0.45)', strokeWidth: id === slotId ? 3 : 2 });
    }
    this.canvas.requestRenderAll();
    this.handlers.onSelect?.(slotId);
  }

  setViewZoom(zoom) {
    this.viewZoom = clamp(zoom, 0.05, 4);
    this.applyViewZoom();
  }

  applyViewZoom() {
    if (!this.state) return;
    const { width, height } = this.state.template;
    const stage = this.canvas.getElement().closest('.stage') || this.canvas.getElement().parentElement;
    const availableWidth = Math.max(stage.clientWidth - 48, 200);
    const availableHeight = Math.max(stage.clientHeight - 48, 200);
    let zoom = this.viewZoom;
    if (this.fitPending) {
      zoom = Math.min(availableWidth / width, availableHeight / height, 1);
      this.viewZoom = zoom;
      this.fitPending = false;
    }
    // Keep the canvas backstore and the viewport zoom in step: a backstore of
    // template size with a CSS-only shrink double-scales objects.
    this.canvas.setDimensions({ width: Math.round(width * zoom), height: Math.round(height * zoom) });
    this.canvas.setZoom(zoom);
    for (const rect of this.slotObjects.values()) rect.set({ strokeWidth: 2 / zoom });
    this.canvas.requestRenderAll();
    this.handlers.onZoom?.(zoom);
  }

  fit() {
    this.fitPending = true;
    this.applyViewZoom();
  }

  async exportPNG(multiplier = 1) {
    const previousZoom = this.viewZoom;
    const { width, height } = this.state.template;
    this.canvas.setDimensions({ width, height });
    this.canvas.setZoom(1);
    for (const rect of this.slotObjects.values()) rect.set({ visible: false });
    this.canvas.requestRenderAll();
    this.canvas.renderAll();
    const dataUrl = this.canvas.toDataURL({ format: 'png', multiplier, enableRetinaScaling: false });
    for (const rect of this.slotObjects.values()) rect.set({ visible: true });
    this.viewZoom = previousZoom;
    this.applyViewZoom();
    return { dataUrl, width: Math.round(width * multiplier), height: Math.round(height * multiplier) };
  }
}
