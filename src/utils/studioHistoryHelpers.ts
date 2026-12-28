import {
  BrushToolType,
  DirtyRect,
  HistoryEntry,
  PerspectiveGuideState,
  ToolType,
} from '../types/studio';
import { estimateSparseTilePatchBytes } from './tiledHistory';

export const MAX_HISTORY = 40;
export const MIN_HISTORY_STEPS = 4;
export const MAX_HISTORY_BYTES = 160 * 1024 * 1024; // 160 MB RAM ceiling across undo/redo stacks
export const AUTOSAVE_DEBOUNCE_MS = 2200;
export const MAX_QUICKSHAPE_POINTS = 450;
export const MIN_SCALE = 0.08;
export const MAX_SCALE = 4;

// Hold-to-shape timers: 1.2s -> Line, 2.2s -> Circle
export const HOLD_RING_DELAY_MS = 260;
export const HOLD_LINE_MS = 1200;
export const HOLD_CIRCLE_MS = 2200;
export const HOLD_MOVE_TOLERANCE_PX = 14;
export const QUICKSHAPE_PAUSE_MS = 380;
export const QUICKSHAPE_STILL_RADIUS_PX = 4.5;
export const QUICKSHAPE_STORAGE_KEY = 'atelier-touch-quickshape';
export const EMPTY_WET_SAMPLE: { hex: string | null; wetness: number } = {
  hex: null,
  wetness: 0,
};

export const DEFAULT_PERSPECTIVE: PerspectiveGuideState = {
  mode: 'off',
  snapAssist: false,
  editingPoints: false,
  horizonY: 0.48,
  vp1: { x: 0.5, y: 0.48 },
  vp2: { x: 0.88, y: 0.48 },
  vp3: { x: 0.5, y: 0.96 },
};

export function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function estimateHistoryEntryBytes(entry: HistoryEntry): number {
  switch (entry.type) {
    case 'tile-patch':
      return estimateSparseTilePatchBytes(entry.patch);
    case 'group-mask-patch':
      return estimateSparseTilePatchBytes(entry.patch);
    case 'patch':
      return entry.before.data.byteLength + entry.after.data.byteLength;
    case 'multi-patch':
      return entry.patches.reduce(
        (sum, p) => sum + p.before.data.byteLength + p.after.data.byteLength,
        0
      );
    case 'layer-add':
      return entry.imageData ? entry.imageData.data.byteLength : 1024;
    case 'layer-delete':
      return entry.imageData.data.byteLength;
    case 'layer-merge':
      return (
        entry.upperData.data.byteLength +
        entry.lowerBefore.data.byteLength +
        entry.lowerAfter.data.byteLength
      );
    case 'layers-merge':
      return (
        entry.targetBefore.data.byteLength +
        entry.targetAfter.data.byteLength +
        entry.removedLayers.reduce((sum, r) => sum + r.data.data.byteLength, 0)
      );
    case 'vector-strokes': {
      const beforePts = entry.before.reduce((acc, s) => acc + s.points.length, 0);
      const afterPts = entry.after.reduce((acc, s) => acc + s.points.length, 0);
      return (entry.before.length + entry.after.length) * 256 + (beforePts + afterPts) * 48;
    }
    default:
      return 256;
  }
}

export function getHistoryAffectedLayerIds(entry: HistoryEntry): string[] {
  switch (entry.type) {
    case 'tile-patch':
      return [entry.patch.layerId];
    case 'patch':
      return [entry.layerId];
    case 'multi-patch':
      return entry.patches.map((p) => p.layerId);
    case 'layer-add':
      return [entry.layer.id];
    case 'layer-delete':
      return [entry.layer.id];
    case 'layer-merge':
      return [entry.lowerLayerId, entry.upperLayer.id];
    case 'layers-merge':
      return [entry.targetLayerId, ...entry.removedLayers.map((r) => r.layer.id)];
    case 'layer-adjustment':
      return [entry.layerId];
    case 'vector-strokes':
      return [entry.layerId];
    default:
      return [];
  }
}

export function getHistoryDirtyRect(entry: HistoryEntry): DirtyRect | DirtyRect[] | undefined {
  if (entry.type === 'tile-patch') {
    return entry.patch.tiles.length > 0
      ? entry.patch.tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }))
      : entry.patch.bounds;
  }
  if (entry.type === 'patch') return entry.rect;
  return undefined;
}

export function getHistoryActionLabel(entry: HistoryEntry): string | null {
  switch (entry.type) {
    case 'tile-patch':
    case 'patch':
    case 'multi-patch':
      return 'Stroke';
    case 'layer-add':
      return 'New Layer';
    case 'layer-delete':
      return 'Delete Layer';
    case 'layer-merge':
    case 'layers-merge':
      return 'Merge';
    case 'layer-reorder':
      return 'Reorder';
    case 'layer-visibility':
      return 'Visibility';
    case 'layer-opacity':
      return 'Opacity';
    case 'layer-blend':
      return 'Blend Mode';
    case 'layer-alphalock':
      return 'Alpha Lock';
    case 'layer-clip':
      return 'Clipping Mask';
    case 'layer-adjustment':
      return 'Adjustment';
    case 'group-mask-patch':
      return 'Mask';
    case 'vector-strokes':
      return 'Vector Stroke';
    default:
      return null;
  }
}

export function isBrushTool(tool: ToolType): tool is BrushToolType {
  return tool !== 'blend' && tool !== 'eraser' && tool !== 'fill';
}

export function isPointInsideCanvas(x: number, y: number, width: number, height: number): boolean {
  return x >= 0 && x <= width && y >= 0 && y <= height;
}

export function clipSegmentToCanvas(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  height: number
): { ax: number; ay: number; bx: number; by: number; t0: number; t1: number } | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;

  const edges: [number, number][] = [
    [-dx, x0],
    [dx, width - x0],
    [-dy, y0],
    [dy, height - y0],
  ];

  for (let i = 0; i < 4; i++) {
    const p = edges[i][0];
    const q = edges[i][1];
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }

  return {
    ax: x0 + t0 * dx,
    ay: y0 + t0 * dy,
    bx: x0 + t1 * dx,
    by: y0 + t1 * dy,
    t0,
    t1,
  };
}
