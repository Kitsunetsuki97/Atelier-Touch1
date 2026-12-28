import type { BrushToolType, ToolSettings, ToolType } from './brushTypes';

export type SymmetryMode = 'off' | 'vertical' | 'horizontal' | 'quadrant' | 'radial';

export const SYMMETRY_LABELS: Record<SymmetryMode, string> = {
  off: 'Off',
  vertical: 'Vertical Mirror',
  horizontal: 'Horizontal Mirror',
  quadrant: 'Quadrant (4×)',
  radial: 'Radial Mandala (8×)',
};

export type PerspectiveMode = 'off' | '1pt' | '2pt' | '3pt' | 'isometric';

export const PERSPECTIVE_LABELS: Record<PerspectiveMode, string> = {
  off: 'Off',
  '1pt': '1-Point Perspective',
  '2pt': '2-Point Perspective',
  '3pt': '3-Point Perspective',
  isometric: 'Isometric 30°',
};

export interface PerspectivePoint {
  x: number; // normalized 0..1 (can extend slightly outside -0.4..1.4)
  y: number; // normalized 0..1
}

export interface PerspectiveGuideState {
  mode: PerspectiveMode;
  snapAssist: boolean;
  editingPoints: boolean;
  horizonY: number; // normalized 0..1
  vp1: PerspectivePoint;
  vp2: PerspectivePoint;
  vp3: PerspectivePoint;
}

export interface FingerPointerConfig {
  enabled: boolean;
  offsetX: number; // screen CSS px relative to finger (-160 .. 160)
  offsetY: number; // screen CSS px relative to finger (-180 .. 120)
}

export type ReferenceMode = 'compare' | 'trace';
export type ReferenceTracePlacement = 'under' | 'over';

export interface ReferenceImageState {
  id: string;
  name: string;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  visible: boolean;
  mode: ReferenceMode;
  placement: ReferenceTracePlacement;
  opacity: number; // 0.05 .. 1 (used in trace mode)
  x: number; // canvas px center X (trace mode)
  y: number; // canvas px center Y (trace mode)
  scale: number; // canvas scale relative to natural image size (trace mode)
  rotation: number; // degrees -180..180 (trace mode)
  flipX: boolean;
  grayscale: boolean;
  locked: boolean;
  editingOnCanvas: boolean;
}

export interface SavedReferenceRecord {
  id: string;
  name: string;
  blob: Blob;
  naturalWidth: number;
  naturalHeight: number;
  visible: boolean;
  mode: ReferenceMode;
  placement: ReferenceTracePlacement;
  opacity: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  flipX: boolean;
  grayscale: boolean;
  locked: boolean;
}

export type PoseSourceId = 'all' | 'posemaniacs' | 'openverse' | 'commons' | 'museum';
export type PoseModelGender = 'all' | 'female' | 'male' | 'unisex';
export type PoseModelAttire = 'all' | 'athletic' | 'clothed' | 'costumed' | 'anatomy' | 'sculpture';
export type PoseSubjectFocus =
  | 'full_body'
  | 'action'
  | 'seated'
  | 'portrait'
  | 'hands_feet'
  | 'animals';
export type PoseTimerSeconds = 0 | 30 | 60 | 120 | 300;

export interface PoseModelSettings {
  source: PoseSourceId;
  gender: PoseModelGender;
  attire: PoseModelAttire;
  subject: PoseSubjectFocus;
  query: string;
  timerSeconds: PoseTimerSeconds;
  grayscale: boolean;
  flipX: boolean;
  tracePlacement: ReferenceTracePlacement;
}

export interface OnlinePoseItem {
  id: string;
  title: string;
  sourceId: Exclude<PoseSourceId, 'all'>;
  sourceLabel: string;
  thumbUrl: string;
  imageUrl: string;
  credit: string;
  license: string;
  pageUrl: string;
  width: number;
  height: number;
}

export type RulerUnit = 'px' | '%' | 'heads' | 'in' | 'cm';

export interface RulerConfig {
  showEdgeRulers: boolean;
  showProportionBar: boolean;
  unit: RulerUnit;
  divisions: number; // 2, 3, 4, 5, 6, 8, 10
  showGoldenRatio: boolean;
  snapToRuler: boolean;
  headsPerCanvas: number; // default 8 (classic 8-head figure proportion)
  x1: number; // canvas coordinates
  y1: number;
  x2: number;
  y2: number;
}


export interface VectorPoint {
  x: number;
  y: number;
  p: number;
  t?: number;
  color?: string;
  tiltMag?: number;
  azimuth?: number;
  twist?: number;
}

export type VectorOpGeometry =
  | { kind: 'freehand'; points: VectorPoint[] }
  | { kind: 'line'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'arc'; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number }
  | { kind: 'circle'; cx: number; cy: number; radius: number }
  | { kind: 'oval'; cx: number; cy: number; rx: number; ry: number; angle: number }
  | { kind: 'polygon'; vertices: { x: number; y: number }[]; closed: boolean };

export interface VectorStrokeOp {
  id: string;
  tool: Exclude<ToolType, 'fill' | 'blend'>;
  color: string;
  settings: ToolSettings;
  symmetry: SymmetryMode;
  alphaLock: boolean;
  rngSeed: number;
  geometry: VectorOpGeometry;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}


export interface ViewportTransform {
  x: number; // pan X in CSS px
  y: number; // pan Y in CSS px
  scale: number; // zoom factor (0.08 - 16)
  rotation: number; // canvas rotation in radians
}

export type CanvasBgMode = 'transparent' | (string & {});

export type PaperTextureMode =
  | 'smooth'
  | 'hot-press'
  | 'cold-press'
  | 'rough-watercolor'
  | 'sketch'
  | 'canvas-weave'
  | 'laid-charcoal';

export const PAPER_TEXTURE_PRESETS: {
  id: PaperTextureMode;
  label: string;
  desc: string;
}[] = [
  { id: 'smooth', label: 'Plain Smooth', desc: 'Clean plate board for crisp ink' },
  { id: 'sketch', label: 'Fine Grain', desc: 'Subtle drafting tooth for graphite & pencil' },
  { id: 'hot-press', label: 'Hot-Press Cotton', desc: 'Silky pressed cotton with fine tooth' },
  { id: 'cold-press', label: 'Cold-Press Block', desc: 'Balanced cotton rag watercolor tooth' },
  { id: 'rough-watercolor', label: 'Rough Torchon', desc: 'Deep valleys & dry-brush gaps' },
  { id: 'canvas-weave', label: 'Linen Canvas', desc: 'Woven warp & weft linen threads' },
  { id: 'laid-charcoal', label: 'Laid Charcoal', desc: 'Parallel laid ribs & fine chain lines' },
];

export const CANVAS_BG_PRESETS: { value: CanvasBgMode; label: string }[] = [
  { value: '#FFFFFF', label: 'White' },
  { value: '#F7F3EA', label: 'Warm Paper' },
  { value: '#E6DEC8', label: 'Linen Ground' },
  { value: '#E4D7C5', label: 'Kraft Tan' },
  { value: '#9C8268', label: 'Raw Umber' },
  { value: '#A36246', label: 'Burnt Sienna' },
  { value: '#E4ECF5', label: 'Cool Mist' },
  { value: '#DCE7DC', label: 'Sage' },
  { value: '#383C47', label: 'Slate' },
  { value: '#18181C', label: 'Charcoal' },
  { value: '#09090B', label: 'Midnight' },
  { value: 'transparent', label: 'Clear' },
];

export interface CanvasPreset {
  id: string;
  label: string;
  ratio?: string;
  width: number;
  height: number;
}

// High-resolution pixel canvases for razor-sharp brush painting, blending, and fine detail zoom
export const CANVAS_PRESETS: CanvasPreset[] = [
  { id: 'portrait-hd', label: 'Portrait', ratio: '3:4', width: 2400, height: 3200 },
  { id: 'square-hd', label: 'Square', ratio: '1:1', width: 2400, height: 2400 },
  { id: 'landscape-wide', label: 'Landscape', ratio: '16:9', width: 3200, height: 1800 },
  { id: 'phone-wallpaper', label: 'Phone Wallpaper', ratio: '9:16', width: 1440, height: 3200 },
  { id: 'landscape-hd', label: 'Classic Print', ratio: '4:3', width: 3200, height: 2400 },
  { id: 'ultra-hd', label: 'Ultra HD Poster', ratio: '3:4', width: 3000, height: 4000 },
];


export type SelectionToolMode = 'freehand' | 'rectangle' | 'ellipse';

export type SelectionRegion =
  | { kind: 'freehand'; points: { x: number; y: number }[]; inverted: boolean }
  | { kind: 'rectangle'; x: number; y: number; w: number; h: number; inverted: boolean }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; inverted: boolean };

