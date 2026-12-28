import type { SparseTilePatch } from '../utils/tiledHistory';
import type { VectorStrokeOp } from './canvasTypes';

export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'color-burn'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'difference';

export const BLEND_MODE_LABELS: Record<BlendMode, string> = {
  'source-over': 'Normal',
  multiply: 'Multiply',
  'color-burn': 'Color Burn',
  screen: 'Screen',
  overlay: 'Overlay',
  'soft-light': 'Soft Light',
  darken: 'Darken',
  lighten: 'Lighten',
  'color-dodge': 'Add / Glow',
  difference: 'Invert / Diff',
};


export type AdjustmentType = 'curves' | 'hsl' | 'levels' | 'gradient-map';

export interface CurvePoint {
  x: number; // 0..1 input luminance
  y: number; // 0..1 output luminance
}

export interface AdjustmentConfig {
  type: AdjustmentType;
  curves: {
    channel: 'rgb' | 'r' | 'g' | 'b';
    points: CurvePoint[];
  };
  hsl: {
    hue: number; // -180..180
    saturation: number; // -100..100
    lightness: number; // -100..100
  };
  levels: {
    blackPoint: number; // 0..0.95
    midtones: number; // 0.2..3.0 gamma
    whitePoint: number; // 0.05..1
    outBlack: number; // 0..1
    outWhite: number; // 0..1
  };
  gradientMap: {
    presetId: string;
    stops: string[];
    intensity: number; // 0..1
    reverse: boolean;
  };
}

export const ADJUSTMENT_TYPE_LABELS: Record<AdjustmentType, string> = {
  curves: 'Curves',
  hsl: 'Hue / Sat',
  levels: 'Levels',
  'gradient-map': 'Gradient Map',
};

export const ADJUSTMENT_GRADIENT_PRESETS: { id: string; label: string; stops: string[] }[] = [
  { id: 'sunset', label: 'Sunset Gold', stops: ['#1C1033', '#9D2B5C', '#F27D3B', '#FFE8A3'] },
  { id: 'cinema', label: 'Teal & Amber', stops: ['#0A1926', '#16536E', '#D97B48', '#FCE4B6'] },
  { id: 'neon', label: 'Cyber Neon', stops: ['#0B0F2E', '#5B21B6', '#EC4899', '#38BDF8'] },
  { id: 'noir', label: 'Noir Ink', stops: ['#090A0F', '#2E3446', '#94A3B8', '#F8FAFC'] },
  { id: 'forest', label: 'Emerald Mist', stops: ['#0C1C16', '#1B4D3E', '#679B74', '#E8F3DC'] },
  { id: 'sepia', label: 'Warm Sepia', stops: ['#1A120B', '#5C3A21', '#B88454', '#F5E6CC'] },
];

export const CURVES_PRESETS: { id: string; label: string; points: CurvePoint[] }[] = [
  {
    id: 'linear',
    label: 'Reset',
    points: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.25 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.75 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 's-curve',
    label: 'S-Curve',
    points: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.18 },
      { x: 0.5, y: 0.52 },
      { x: 0.75, y: 0.83 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 'matte',
    label: 'Matte Film',
    points: [
      { x: 0, y: 0.09 },
      { x: 0.25, y: 0.24 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.77 },
      { x: 1, y: 0.94 },
    ],
  },
  {
    id: 'lift',
    label: 'Brighten',
    points: [
      { x: 0, y: 0.04 },
      { x: 0.25, y: 0.36 },
      { x: 0.5, y: 0.64 },
      { x: 0.75, y: 0.85 },
      { x: 1, y: 1 },
    ],
  },
];

export function createDefaultAdjustment(type: AdjustmentType = 'curves'): AdjustmentConfig {
  return {
    type,
    curves: {
      channel: 'rgb',
      points:
        type === 'curves'
          ? [
              { x: 0, y: 0 },
              { x: 0.25, y: 0.2 },
              { x: 0.5, y: 0.52 },
              { x: 0.75, y: 0.82 },
              { x: 1, y: 1 },
            ]
          : [
              { x: 0, y: 0 },
              { x: 0.25, y: 0.25 },
              { x: 0.5, y: 0.5 },
              { x: 0.75, y: 0.75 },
              { x: 1, y: 1 },
            ],
    },
    hsl: {
      hue: 0,
      saturation: type === 'hsl' ? 18 : 0,
      lightness: 0,
    },
    levels: {
      blackPoint: type === 'levels' ? 0.04 : 0,
      midtones: 1.0,
      whitePoint: type === 'levels' ? 0.96 : 1,
      outBlack: 0,
      outWhite: 1,
    },
    gradientMap: {
      presetId: ADJUSTMENT_GRADIENT_PRESETS[0].id,
      stops: [...ADJUSTMENT_GRADIENT_PRESETS[0].stops],
      intensity: 0.72,
      reverse: false,
    },
  };
}

export interface LayerGroupMeta {
  id: string;
  name: string;
  visible: boolean;
  opacity: number; // 0 - 1
  blendMode: BlendMode;
  collapsed: boolean;
  maskEnabled: boolean;
  maskInverted?: boolean;
}

export interface VectorInkPoint {
  x: number;
  y: number;
  pressure: number; // 0.05 .. 1.0
}

export interface VectorInkStroke {
  id: string;
  color: string;
  opacity: number; // 0 .. 1
  baseSize: number; // px diameter at full pressure
  taper: number; // 0 .. 1 tip taper
  streamline: number; // 0 .. 1 smoothing factor
  points: VectorInkPoint[];
}

export interface LayerMeta {
  id: string;
  name: string;
  visible: boolean;
  opacity: number; // 0 - 1
  blendMode: BlendMode;
  alphaLock: boolean;
  clipped?: boolean;
  kind?: 'raster' | 'adjustment' | 'vector';
  adjustment?: AdjustmentConfig;
  vectorStrokes?: VectorInkStroke[];
  groupId?: string | null;
}


export interface DirtyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type HistoryEntry =
  | {
      type: 'tile-patch';
      patch: SparseTilePatch;
    }
  | {
      type: 'patch';
      layerId: string;
      rect: DirtyRect;
      before: ImageData;
      after: ImageData;
    }
  | {
      type: 'multi-patch';
      patches: {
        layerId: string;
        rect: DirtyRect;
        before: ImageData;
        after: ImageData;
      }[];
    }
  | {
      type: 'layer-add';
      layer: LayerMeta;
      index: number;
      prevActiveId: string;
      keepPrevActive?: boolean;
      imageData?: ImageData;
    }
  | {
      type: 'layer-delete';
      layer: LayerMeta;
      index: number;
      imageData: ImageData;
      prevActiveId: string;
      nextActiveId: string;
    }
  | {
      type: 'layer-merge';
      upperLayer: LayerMeta;
      upperIndex: number;
      upperData: ImageData;
      lowerLayerId: string;
      lowerBefore: ImageData;
      lowerAfter: ImageData;
      prevActiveId: string;
    }
  | {
      type: 'layers-merge';
      beforeLayers: LayerMeta[];
      afterLayers: LayerMeta[];
      removedLayers: { layer: LayerMeta; data: ImageData }[];
      targetLayerId: string;
      targetBefore: ImageData;
      targetAfter: ImageData;
      prevActiveId: string;
      nextActiveId: string;
    }
  | {
      type: 'layer-reorder';
      fromIndex: number;
      toIndex: number;
    }
  | {
      type: 'layer-visibility';
      layerId: string;
      before: boolean;
      after: boolean;
    }
  | {
      type: 'layer-opacity';
      layerId: string;
      before: number;
      after: number;
    }
  | {
      type: 'layer-blend';
      layerId: string;
      before: BlendMode;
      after: BlendMode;
    }
  | {
      type: 'layer-alphalock';
      layerId: string;
      before: boolean;
      after: boolean;
    }
  | {
      type: 'layer-clip';
      layerId: string;
      before: boolean;
      after: boolean;
    }
  | {
      type: 'layer-adjustment';
      layerId: string;
      before: AdjustmentConfig;
      after: AdjustmentConfig;
    }
  | {
      type: 'group-mask-patch';
      groupId: string;
      patch: SparseTilePatch;
    }
  | {
      type: 'vector-strokes';
      layerId: string;
      before: VectorInkStroke[];
      after: VectorInkStroke[];
    };

export interface SavedLayerRecord {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode?: BlendMode;
  alphaLock?: boolean;
  clipped?: boolean;
  kind?: 'raster' | 'adjustment' | 'vector';
  adjustment?: AdjustmentConfig;
  vectorStrokes?: VectorInkStroke[];
  groupId?: string | null;
  blob: Blob;
  vectorOps?: VectorStrokeOp[]; // legacy migration support
}

export interface SavedLayerGroupRecord {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  collapsed: boolean;
  maskEnabled: boolean;
  maskInverted?: boolean;
  maskBlob?: Blob | null;
}


/** Hard ceiling across all layer kinds (matches Firestore per-artwork layer rules) */
export const MAX_TOTAL_LAYERS = 64;

/**
 * Resolution-aware pixel layer limit so illustrators aren't bottlenecked at 12 layers
 * while keeping Android WebView GPU/RAM usage predictable.
 * Live Adjustment Layers and Layer Groups do NOT count against this pixel budget.
 */
export function getMaxRasterLayers(width: number, height: number): number {
  const megapixels = (Math.max(1, width) * Math.max(1, height)) / 1_000_000;
  if (megapixels <= 1.6) return 36;
  if (megapixels <= 3.6) return 24;
  return 16;
}

/** Counts pixel-backed layers (raster & vector), excluding live adjustment layers. */
export function countRasterLayers(layers: readonly LayerMeta[]): number {
  let count = 0;
  for (let i = 0; i < layers.length; i++) {
    if (layers[i].kind !== 'adjustment') {
      count += 1;
    }
  }
  return count;
}
