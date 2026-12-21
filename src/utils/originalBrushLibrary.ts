import {
  BrushShaderParams,
  BrushToolType,
  CustomBrushPreset,
  DEFAULT_BRUSH_SHADER_PARAMS,
  DualBrushCombineMode,
  GrainMode,
  GrainZoomMode,
  NibAngleMode,
  ToolSettings,
} from '../types/studio';
import { DecodedBrushPack } from './brushFileCodec';
import {
  ProceduralTipId,
  SeamlessGrainId,
  createSeededRng,
  getProceduralTipCanvas,
  getSeamlessGrainCanvas,
  hashStringSeed,
} from './proceduralTextures';
import { DEFAULT_TOOL_SETTINGS } from './storage';

/**
 * 100% Original Flagship Procedural Brush Library (50 Presets, 8 Categories).
 *
 * Every brush uses strictly descriptive art-medium names and binds to our
 * deterministic 512×512 procedural tip & seamless periodic paper grain engine.
 * Zero external bitmaps, zero third-party textures, zero trademarked preset names.
 */

export type OriginalBrushCategoryId =
  | 'sketching'
  | 'inking'
  | 'painting'
  | 'watercolor'
  | 'markers'
  | 'charcoal'
  | 'textures'
  | 'organic';

export interface OriginalBrushSpec {
  id: string;
  name: string;
  subtitle: string;
  category: OriginalBrushCategoryId;
  baseTool: BrushToolType;
  tipId: ProceduralTipId;
  grainId?: SeamlessGrainId;
  size: number;
  opacity: number;
  spacing: number;
  hardness: number;
  roundness?: number;
  angle?: number;
  followStrokeAngle?: boolean;
  grainDepth?: number;
  grainDepthMin?: number;
  grainScale?: number;
  grainMode?: GrainMode;
  grainMovement?: number;
  grainZoomMode?: GrainZoomMode;
  grainFollowStrokeAngle?: boolean;
  grainOffsetJitter?: number;
  toothSoftness?: number;
  grainContrast?: number;
  grainBrightness?: number;
  useCanvasPaperGrain?: boolean;
  dualTipId?: ProceduralTipId;
  dualCombineMode?: DualBrushCombineMode;
  dualScale?: number;
  dualSpacing?: number;
  dualScatter?: number;
  sizeJitter?: number;
  opacityJitter?: number;
  angleJitter?: number;
  scatter?: number;
  streamline?: number;
  taper?: number;
  pressureSize?: number;
  pressureOpacity?: number;
  minSize?: number;
  pressureCurveGamma?: number;
  pressureToOpacityCurve?: [number, number];
  tiltSize?: number;
  tiltAngle?: number;
  velocitySize?: number;
  velocityToSize?: number;
  velocityToDryBreak?: number;
  dwellBleed?: number;
  nibAngleMode?: NibAngleMode;
  strokeGlazeMode?: boolean;
  fadeRate?: number;
  wetness?: number;
  mixSpeed?: number;
  mixDryPaint?: boolean;
  pigmentMixing?: boolean;
}

export interface OriginalBrushCategoryMeta {
  id: OriginalBrushCategoryId;
  name: string;
  description: string;
  accent: string;
}

export const ORIGINAL_BRUSH_CATEGORIES: OriginalBrushCategoryMeta[] = [
  {
    id: 'sketching',
    name: 'Sketching',
    description: 'Graphite cores, drafting leads, and tilt-reactive side shading pencils.',
    accent: '#475569',
  },
  {
    id: 'inking',
    name: 'Inking',
    description: 'Technical fineliners, tapered nibs, chisel pens, and expressive dry ink.',
    accent: '#18181B',
  },
  {
    id: 'painting',
    name: 'Painting & Wet Oil',
    description: 'Hog bristles, filberts, fan tips, and spectral wet-paint blending.',
    accent: '#C2410C',
  },
  {
    id: 'watercolor',
    name: 'Watercolor & Gouache',
    description: 'Edge-blooming washes, granular pigment pools, and dry gouache rakes.',
    accent: '#2563EB',
  },
  {
    id: 'markers',
    name: 'Markers & Airbrush',
    description: 'Chisel markers, smooth radial airbrushes, and controlled mist sprays.',
    accent: '#0891B2',
  },
  {
    id: 'charcoal',
    name: 'Charcoal & Pastel',
    description: 'Polygonal charcoal sticks, laid pastel blocks, and dusty chalk edges.',
    accent: '#6D28D9',
  },
  {
    id: 'textures',
    name: 'Textures & Halftones',
    description: 'Seamless halftone screens, cross-hatch fibers, grit stamps, and splatters.',
    accent: '#BE185D',
  },
  {
    id: 'organic',
    name: 'Organic Stamps & FX',
    description: 'Procedural cloud puffs, leaf clusters, curved grass tufts, and fur rakes.',
    accent: '#047857',
  },
];

export const ORIGINAL_BRUSH_PRESETS: OriginalBrushSpec[] = [
  /* ─── 1. Sketching (6) ─── */
  {
    id: 'graphite2b',
    name: 'Graphite 2B',
    subtitle: 'Soft toothy everyday lead',
    category: 'sketching',
    baseTool: 'pencil',
    tipId: 'graphitePencilCore',
    grainId: 'fineToothSketchbook',
    size: 22,
    opacity: 0.86,
    spacing: 0.08,
    hardness: 0.72,
    roundness: 0.68,
    grainDepth: 0.72,
    grainScale: 1.0,
    grainMode: 'texturized',
    toothSoftness: 0.28,
    grainContrast: 1.45,
    useCanvasPaperGrain: true,
    dualTipId: 'stippleGrainCluster',
    dualCombineMode: 'multiply',
    dualScale: 1.15,
    dualSpacing: 0.14,
    dualScatter: 0.15,
    angleJitter: 0.14,
    sizeJitter: 0.05,
    streamline: 0.15,
    taper: 0.34,
    pressureSize: 0.58,
    pressureOpacity: 0.68,
    tiltSize: 0.62,
    tiltAngle: 0.5,
  },
  {
    id: 'graphiteHb',
    name: 'Graphite HB',
    subtitle: 'Balanced clean sketch lead',
    category: 'sketching',
    baseTool: 'pencil',
    tipId: 'graphitePencilCore',
    grainId: 'fineToothSketchbook',
    size: 14,
    opacity: 0.8,
    spacing: 0.06,
    hardness: 0.85,
    roundness: 0.78,
    grainDepth: 0.42,
    grainScale: 0.85,
    angleJitter: 0.08,
    streamline: 0.16,
    taper: 0.28,
    pressureSize: 0.42,
    pressureOpacity: 0.6,
    tiltSize: 0.48,
  },
  {
    id: 'hardDraftingLead',
    name: 'Hard Drafting Lead',
    subtitle: 'Fine light construction lines',
    category: 'sketching',
    baseTool: 'pencil',
    tipId: 'crispInkNib',
    grainId: 'fineToothSketchbook',
    size: 8,
    opacity: 0.66,
    spacing: 0.05,
    hardness: 0.94,
    grainDepth: 0.28,
    grainScale: 0.7,
    streamline: 0.24,
    taper: 0.18,
    pressureSize: 0.25,
    pressureOpacity: 0.55,
  },
  {
    id: 'softSketchingCore',
    name: 'Soft Sketching Core',
    subtitle: 'Loose broad gesture shading',
    category: 'sketching',
    baseTool: 'pencil',
    tipId: 'graphitePencilCore',
    grainId: 'laidCharcoalPaper',
    size: 32,
    opacity: 0.78,
    spacing: 0.09,
    hardness: 0.58,
    roundness: 0.58,
    grainDepth: 0.64,
    grainScale: 1.15,
    angleJitter: 0.2,
    opacityJitter: 0.08,
    streamline: 0.12,
    taper: 0.36,
    pressureSize: 0.68,
    pressureOpacity: 0.72,
    tiltSize: 0.75,
  },
  {
    id: 'broadSideShading',
    name: 'Broad Side Shading',
    subtitle: 'Flat tilted graphite sweep',
    category: 'sketching',
    baseTool: 'pencil',
    tipId: 'charcoalChunk',
    grainId: 'roughCottonRag',
    size: 46,
    opacity: 0.62,
    spacing: 0.08,
    hardness: 0.48,
    roundness: 0.42,
    angle: -28,
    grainDepth: 0.7,
    grainScale: 1.25,
    angleJitter: 0.12,
    streamline: 0.1,
    taper: 0.2,
    pressureSize: 0.45,
    pressureOpacity: 0.78,
    tiltSize: 0.85,
  },
  {
    id: 'taperedConstruction',
    name: 'Tapered Underdrawing',
    subtitle: 'Quick fluid proportion lines',
    category: 'sketching',
    baseTool: 'pencil',
    tipId: 'graphitePencilCore',
    grainId: 'fineToothSketchbook',
    size: 16,
    opacity: 0.74,
    spacing: 0.06,
    hardness: 0.78,
    grainDepth: 0.36,
    grainScale: 0.9,
    streamline: 0.28,
    taper: 0.72,
    pressureSize: 0.7,
    pressureOpacity: 0.52,
    velocitySize: 0.32,
  },

  {
    id: 'technicalFineliner03',
    name: 'Technical Fineliner 0.3',
    subtitle: 'Locked-width crisp drafting ink',
    category: 'inking',
    baseTool: 'ink',
    tipId: 'crispInkNib',
    grainId: 'fineToothSketchbook',
    size: 7,
    opacity: 0.98,
    spacing: 0.04,
    hardness: 0.98,
    minSize: 0.94,
    pressureCurveGamma: 1,
    pressureSize: 0.06,
    pressureOpacity: 0,
    dwellBleed: 0.35,
    grainDepth: 0.14,
    grainScale: 0.95,
    grainMode: 'texturized',
    nibAngleMode: 'followStroke',
    streamline: 0.56,
    taper: 0.02,
  },
  {
    id: 'mangaGNib',
    name: 'Manga G-Nib',
    subtitle: 'Snappy high-flex dip nib ink',
    category: 'inking',
    baseTool: 'ink',
    tipId: 'crispInkNib',
    size: 20,
    opacity: 1,
    spacing: 0.04,
    hardness: 1,
    minSize: 0.12,
    pressureCurveGamma: 1.75,
    pressureSize: 0.88,
    pressureOpacity: 0,
    velocityToSize: -0.32,
    nibAngleMode: 'followStroke',
    streamline: 0.42,
    taper: 0.84,
  },
  {
    id: 'ballpointSketcher',
    name: 'Ballpoint Sketcher',
    subtitle: 'Pressure-to-flow hatching pen',
    category: 'inking',
    baseTool: 'ink',
    tipId: 'crispInkNib',
    grainId: 'fineToothSketchbook',
    size: 8,
    opacity: 0.94,
    spacing: 0.05,
    hardness: 0.92,
    minSize: 0.85,
    pressureCurveGamma: 1.1,
    pressureToOpacityCurve: [0.18, 0.92],
    pressureSize: 0.15,
    pressureOpacity: 0.74,
    grainMode: 'moving',
    grainMovement: 0.92,
    grainDepth: 0.2,
    toothSoftness: 0.32,
    grainContrast: 1.35,
    velocityToDryBreak: 0.22,
    nibAngleMode: 'followStroke',
    streamline: 0.28,
    taper: 0.22,
  },
  {
    id: 'fountainItalicNib',
    name: 'Fountain Italic Nib',
    subtitle: 'Locked 35° translucent glaze nib',
    category: 'inking',
    baseTool: 'ink',
    tipId: 'chiselCalligraphy',
    size: 26,
    opacity: 0.82,
    spacing: 0.04,
    hardness: 0.96,
    roundness: 0.28,
    angle: 35,
    nibAngleMode: 'fixedAngle',
    minSize: 0.82,
    pressureSize: 0.18,
    pressureOpacity: 0,
    dwellBleed: 0.42,
    strokeGlazeMode: true,
    streamline: 0.44,
    taper: 0.14,
  },
  {
    id: 'pocketBrushPen',
    name: 'Pocket Brush Pen',
    subtitle: 'Tilt sweep with dry-flick split',
    category: 'inking',
    baseTool: 'ink',
    tipId: 'dryGouacheDrag',
    grainId: 'noiseSpeckleGrit',
    size: 30,
    opacity: 0.98,
    spacing: 0.06,
    hardness: 0.9,
    minSize: 0.16,
    pressureCurveGamma: 1.35,
    pressureSize: 0.84,
    pressureOpacity: 0.08,
    tiltSize: 0.72,
    velocityToSize: -0.28,
    velocityToDryBreak: 0.58,
    grainDepth: 0.36,
    grainMode: 'moving',
    grainMovement: 0.7,
    toothSoftness: 0.24,
    grainContrast: 1.5,
    followStrokeAngle: true,
    nibAngleMode: 'followStroke',
    streamline: 0.34,
    taper: 0.76,
  },
  {
    id: 'chiselAlcoholMarker',
    name: 'Chisel Alcohol Marker',
    subtitle: 'Fixed 45° glazing layout chisel',
    category: 'inking',
    baseTool: 'marker',
    tipId: 'chiselMarker',
    size: 34,
    opacity: 0.62,
    spacing: 0.04,
    hardness: 0.98,
    roundness: 0.25,
    angle: 45,
    nibAngleMode: 'fixedAngle',
    minSize: 0.96,
    pressureSize: 0.04,
    pressureOpacity: 0,
    strokeGlazeMode: true,
    streamline: 0.34,
    taper: 0.04,
  },

  /* ─── 3. Painting & Wet Oil (6) ─── */
  {
    id: 'flatHogBristle',
    name: 'Flat Hog Bristle',
    subtitle: 'Directional ridged oil stroke',
    category: 'painting',
    baseTool: 'oil',
    tipId: 'flatBristle',
    grainId: 'stretchedCanvasWeave',
    size: 56,
    opacity: 0.92,
    spacing: 0.07,
    hardness: 0.86,
    roundness: 0.48,
    followStrokeAngle: true,
    grainDepth: 0.5,
    grainScale: 1.2,
    grainMode: 'texturized',
    toothSoftness: 0.36,
    grainContrast: 1.35,
    dualTipId: 'dryGouacheDrag',
    dualCombineMode: 'multiply',
    dualScale: 1.05,
    dualSpacing: 0.12,
    dualScatter: 0.08,
    streamline: 0.18,
    taper: 0.35,
    pressureSize: 0.52,
    pressureOpacity: 0.38,
    wetness: 0.65,
    mixSpeed: 0.48,
    mixDryPaint: false,
    pigmentMixing: true,
  },
  {
    id: 'roundFilbertBristle',
    name: 'Round Filbert Bristle',
    subtitle: 'Tapered painterly blend bundle',
    category: 'painting',
    baseTool: 'oil',
    tipId: 'filbertBristle',
    grainId: 'stretchedCanvasWeave',
    size: 52,
    opacity: 0.9,
    spacing: 0.08,
    hardness: 0.82,
    roundness: 0.74,
    followStrokeAngle: true,
    grainDepth: 0.44,
    grainScale: 1.1,
    grainMode: 'moving',
    grainMovement: 0.4,
    dualTipId: 'flatBristle',
    dualCombineMode: 'multiply',
    dualScale: 1.15,
    dualSpacing: 0.14,
    dualScatter: 0.1,
    streamline: 0.2,
    taper: 0.4,
    pressureSize: 0.62,
    pressureOpacity: 0.42,
    wetness: 0.7,
    mixSpeed: 0.55,
    mixDryPaint: false,
    pigmentMixing: true,
  },
  {
    id: 'impastoFanBrush',
    name: 'Impasto Fan Brush',
    subtitle: 'Splayed streaks for foliage & hair',
    category: 'painting',
    baseTool: 'oil',
    tipId: 'fanBrush',
    grainId: 'stretchedCanvasWeave',
    size: 68,
    opacity: 0.88,
    spacing: 0.1,
    hardness: 0.85,
    followStrokeAngle: true,
    grainDepth: 0.24,
    angleJitter: 0.08,
    opacityJitter: 0.1,
    streamline: 0.16,
    taper: 0.3,
    pressureSize: 0.56,
    pressureOpacity: 0.44,
    wetness: 0.5,
    mixSpeed: 0.35,
    pigmentMixing: true,
  },
  {
    id: 'loadedOilRound',
    name: 'Loaded Oil Round',
    subtitle: 'Full-body spectral pigment mixing',
    category: 'painting',
    baseTool: 'oil',
    tipId: 'filbertBristle',
    grainId: 'roughCottonRag',
    size: 46,
    opacity: 0.96,
    spacing: 0.07,
    hardness: 0.84,
    roundness: 0.9,
    grainDepth: 0.22,
    streamline: 0.22,
    taper: 0.38,
    pressureSize: 0.7,
    pressureOpacity: 0.3,
    wetness: 0.82,
    mixSpeed: 0.62,
    mixDryPaint: true,
    pigmentMixing: true,
  },
  {
    id: 'softBlendingFilbert',
    name: 'Soft Blending Filbert',
    subtitle: 'Seamless wet-on-wet transition',
    category: 'painting',
    baseTool: 'brush',
    tipId: 'softAirbrush',
    grainId: 'stretchedCanvasWeave',
    size: 64,
    opacity: 0.48,
    spacing: 0.08,
    hardness: 0.22,
    grainDepth: 0.16,
    streamline: 0.24,
    taper: 0.25,
    pressureSize: 0.48,
    pressureOpacity: 0.65,
    wetness: 0.9,
    mixSpeed: 0.85,
    mixDryPaint: true,
    pigmentMixing: true,
  },
  {
    id: 'paletteDragBristle',
    name: 'Palette Drag Bristle',
    subtitle: 'Thick scraped dry texture edge',
    category: 'painting',
    baseTool: 'paletteKnife',
    tipId: 'flatBristle',
    grainId: 'roughCottonRag',
    size: 62,
    opacity: 0.94,
    spacing: 0.08,
    hardness: 0.92,
    roundness: 0.35,
    followStrokeAngle: true,
    grainDepth: 0.46,
    grainScale: 1.35,
    streamline: 0.2,
    taper: 0.22,
    pressureSize: 0.38,
    pressureOpacity: 0.32,
    wetness: 0.4,
    mixSpeed: 0.42,
    pigmentMixing: true,
  },

  /* ─── 4. Watercolor & Gouache (6) ─── */
  {
    id: 'coldPressWash',
    name: 'Cold-Press Wash',
    subtitle: 'Translucent paper-hugging glaze',
    category: 'watercolor',
    baseTool: 'water',
    tipId: 'watercolorBloom',
    grainId: 'coldPressWatercolor',
    size: 76,
    opacity: 0.42,
    spacing: 0.14,
    hardness: 0.42,
    grainDepth: 0.62,
    grainScale: 1.25,
    grainMode: 'texturized',
    toothSoftness: 0.46,
    grainContrast: 1.35,
    useCanvasPaperGrain: true,
    dualTipId: 'softCloudPuff',
    dualCombineMode: 'multiply',
    dualScale: 1.2,
    dualSpacing: 0.18,
    dualScatter: 0.16,
    angleJitter: 0.38,
    sizeJitter: 0.14,
    opacityJitter: 0.1,
    streamline: 0.22,
    taper: 0.25,
    pressureSize: 0.55,
    pressureOpacity: 0.72,
    wetness: 0.92,
    mixSpeed: 0.52,
    pigmentMixing: true,
  },
  {
    id: 'edgeBloomGlaze',
    name: 'Edge-Bloom Glaze',
    subtitle: 'Darkened pigment-ring perimeter',
    category: 'watercolor',
    baseTool: 'water',
    tipId: 'watercolorBloom',
    grainId: 'roughCottonRag',
    size: 64,
    opacity: 0.54,
    spacing: 0.16,
    hardness: 0.55,
    grainDepth: 0.48,
    grainScale: 1.15,
    angleJitter: 0.45,
    sizeJitter: 0.16,
    scatter: 0.06,
    streamline: 0.2,
    taper: 0.3,
    pressureSize: 0.6,
    pressureOpacity: 0.65,
    wetness: 0.95,
    mixSpeed: 0.58,
    pigmentMixing: true,
  },
  {
    id: 'wetPigmentPool',
    name: 'Wet Pigment Pool',
    subtitle: 'High-water spectral wash blend',
    category: 'watercolor',
    baseTool: 'water',
    tipId: 'softCloudPuff',
    grainId: 'coldPressWatercolor',
    size: 84,
    opacity: 0.34,
    spacing: 0.12,
    hardness: 0.28,
    grainDepth: 0.42,
    grainScale: 1.4,
    angleJitter: 0.5,
    streamline: 0.26,
    taper: 0.2,
    pressureSize: 0.45,
    pressureOpacity: 0.76,
    wetness: 1.0,
    mixSpeed: 0.72,
    pigmentMixing: true,
  },
  {
    id: 'dryGouacheRake',
    name: 'Dry Gouache Rake',
    subtitle: 'Streaky matte bristle breaks',
    category: 'watercolor',
    baseTool: 'gouache',
    tipId: 'dryGouacheDrag',
    grainId: 'coldPressWatercolor',
    size: 52,
    opacity: 0.9,
    spacing: 0.08,
    hardness: 0.84,
    followStrokeAngle: true,
    grainDepth: 0.66,
    grainScale: 1.1,
    grainMode: 'texturized',
    toothSoftness: 0.26,
    grainContrast: 1.48,
    useCanvasPaperGrain: true,
    dualTipId: 'charcoalChunk',
    dualCombineMode: 'subtract',
    dualScale: 0.92,
    dualSpacing: 0.15,
    dualScatter: 0.24,
    opacityJitter: 0.12,
    streamline: 0.18,
    taper: 0.32,
    pressureSize: 0.58,
    pressureOpacity: 0.44,
    wetness: 0.22,
    mixSpeed: 0.24,
    pigmentMixing: true,
  },
  {
    id: 'matteGouacheFlat',
    name: 'Matte Gouache Flat',
    subtitle: 'Opaque velvety poster fill',
    category: 'watercolor',
    baseTool: 'gouache',
    tipId: 'flatBristle',
    grainId: 'fineToothSketchbook',
    size: 48,
    opacity: 0.96,
    spacing: 0.07,
    hardness: 0.88,
    roundness: 0.62,
    followStrokeAngle: true,
    grainDepth: 0.42,
    toothSoftness: 0.34,
    grainContrast: 1.3,
    dualTipId: 'stippleGrainCluster',
    dualCombineMode: 'multiply',
    dualScale: 1.12,
    dualSpacing: 0.14,
    dualScatter: 0.12,
    streamline: 0.24,
    taper: 0.28,
    pressureSize: 0.5,
    pressureOpacity: 0.28,
    wetness: 0.3,
    mixSpeed: 0.28,
    pigmentMixing: true,
  },
  {
    id: 'granularWashBrush',
    name: 'Granular Wash Brush',
    subtitle: 'Mineral pigment tooth settling',
    category: 'watercolor',
    baseTool: 'water',
    tipId: 'watercolorBloom',
    grainId: 'noiseSpeckleGrit',
    size: 68,
    opacity: 0.48,
    spacing: 0.14,
    hardness: 0.48,
    grainDepth: 0.62,
    grainScale: 1.0,
    angleJitter: 0.4,
    sizeJitter: 0.14,
    streamline: 0.2,
    taper: 0.26,
    pressureSize: 0.58,
    pressureOpacity: 0.68,
    wetness: 0.88,
    mixSpeed: 0.45,
    pigmentMixing: true,
  },

  /* ─── 5. Markers & Airbrush (6) ─── */
  {
    id: 'softAirbrush',
    name: 'Soft Airbrush',
    subtitle: 'Feathered smooth radial mist',
    category: 'markers',
    baseTool: 'airbrush',
    tipId: 'softAirbrush',
    size: 96,
    opacity: 0.32,
    spacing: 0.06,
    hardness: 0.08,
    streamline: 0.26,
    taper: 0.18,
    pressureSize: 0.36,
    pressureOpacity: 0.78,
  },
  {
    id: 'wideChiselMarker',
    name: 'Wide Chisel Marker',
    subtitle: 'Translucent alcohol-style block',
    category: 'markers',
    baseTool: 'marker',
    tipId: 'chiselCalligraphy',
    size: 46,
    opacity: 0.72,
    spacing: 0.05,
    hardness: 0.94,
    roundness: 0.38,
    angle: -35,
    streamline: 0.38,
    taper: 0.12,
    pressureSize: 0.24,
    pressureOpacity: 0.28,
  },
  {
    id: 'fineBulletMarker',
    name: 'Fine Bullet Marker',
    subtitle: 'Crisp uniform layout pen',
    category: 'markers',
    baseTool: 'marker',
    tipId: 'crispInkNib',
    size: 18,
    opacity: 0.85,
    spacing: 0.04,
    hardness: 0.95,
    streamline: 0.48,
    taper: 0.08,
    pressureSize: 0.18,
    pressureOpacity: 0.15,
  },
  {
    id: 'taperedSprayMist',
    name: 'Tapered Spray Mist',
    subtitle: 'Fine speckled tonal air gradient',
    category: 'markers',
    baseTool: 'airbrush',
    tipId: 'stippleGrainCluster',
    size: 84,
    opacity: 0.44,
    spacing: 0.14,
    hardness: 0.2,
    angleJitter: 1,
    sizeJitter: 0.24,
    opacityJitter: 0.2,
    scatter: 0.16,
    streamline: 0.18,
    taper: 0.2,
    pressureSize: 0.48,
    pressureOpacity: 0.72,
  },
  {
    id: 'hardEdgeGradientJet',
    name: 'Focused Air Jet',
    subtitle: 'Tight core glow & rim shader',
    category: 'markers',
    baseTool: 'airbrush',
    tipId: 'softAirbrush',
    size: 44,
    opacity: 0.56,
    spacing: 0.05,
    hardness: 0.45,
    streamline: 0.32,
    taper: 0.28,
    pressureSize: 0.55,
    pressureOpacity: 0.65,
  },
  {
    id: 'stippleAirbrush',
    name: 'Stipple Airbrush',
    subtitle: 'Retro illustrative atomized grain',
    category: 'markers',
    baseTool: 'airbrush',
    tipId: 'stippleGrainCluster',
    grainId: 'noiseSpeckleGrit',
    size: 72,
    opacity: 0.62,
    spacing: 0.22,
    hardness: 0.65,
    grainDepth: 0.36,
    angleJitter: 1,
    sizeJitter: 0.3,
    scatter: 0.22,
    streamline: 0.14,
    taper: 0.15,
    pressureSize: 0.42,
    pressureOpacity: 0.68,
  },

  /* ─── 6. Charcoal & Pastel (6) ─── */
  {
    id: 'softCharcoalStick',
    name: 'Soft Charcoal Stick',
    subtitle: 'Velvety compressed smoky block',
    category: 'charcoal',
    baseTool: 'charcoal',
    tipId: 'charcoalChunk',
    grainId: 'laidCharcoalPaper',
    size: 44,
    opacity: 0.84,
    spacing: 0.08,
    hardness: 0.56,
    roundness: 0.62,
    angle: -22,
    grainDepth: 0.82,
    grainDepthMin: 0.18,
    grainScale: 1.15,
    grainMode: 'texturized',
    toothSoftness: 0.24,
    grainContrast: 1.62,
    useCanvasPaperGrain: true,
    dualTipId: 'stippleGrainCluster',
    dualCombineMode: 'colorBurn',
    dualScale: 1.08,
    dualSpacing: 0.12,
    dualScatter: 0.2,
    angleJitter: 0.16,
    streamline: 0.12,
    taper: 0.26,
    pressureSize: 0.58,
    pressureOpacity: 0.72,
    tiltSize: 0.78,
    wetness: 0.16,
    mixSpeed: 0.35,
    pigmentMixing: true,
  },
  {
    id: 'compressedVineCharcoal',
    name: 'Vine Charcoal',
    subtitle: 'Light dusty gesture stick',
    category: 'charcoal',
    baseTool: 'charcoal',
    tipId: 'charcoalChunk',
    grainId: 'roughCottonRag',
    size: 26,
    opacity: 0.68,
    spacing: 0.08,
    hardness: 0.52,
    grainDepth: 0.78,
    grainDepthMin: 0.14,
    grainScale: 1.0,
    grainMode: 'texturized',
    toothSoftness: 0.22,
    grainContrast: 1.65,
    useCanvasPaperGrain: true,
    dualTipId: 'graphitePencilCore',
    dualCombineMode: 'multiply',
    dualScale: 1.15,
    dualSpacing: 0.14,
    dualScatter: 0.18,
    angleJitter: 0.24,
    opacityJitter: 0.14,
    streamline: 0.12,
    taper: 0.32,
    pressureSize: 0.52,
    pressureOpacity: 0.76,
    tiltSize: 0.68,
  },
  {
    id: 'roughCottonChalk',
    name: 'Rough Cotton Chalk',
    subtitle: 'High-tooth powdery highlight',
    category: 'charcoal',
    baseTool: 'pastel',
    tipId: 'charcoalChunk',
    grainId: 'roughCottonRag',
    size: 48,
    opacity: 0.8,
    spacing: 0.09,
    hardness: 0.58,
    grainDepth: 0.72,
    grainScale: 1.25,
    angleJitter: 0.32,
    opacityJitter: 0.12,
    streamline: 0.14,
    taper: 0.2,
    pressureSize: 0.48,
    pressureOpacity: 0.7,
    pigmentMixing: true,
  },
  {
    id: 'laidPastelBlock',
    name: 'Laid Pastel Block',
    subtitle: 'Ribbed paper-line dry pastel',
    category: 'charcoal',
    baseTool: 'pastel',
    tipId: 'dryGouacheDrag',
    grainId: 'laidCharcoalPaper',
    size: 54,
    opacity: 0.82,
    spacing: 0.09,
    hardness: 0.64,
    roundness: 0.54,
    angle: -18,
    grainDepth: 0.64,
    grainScale: 1.1,
    angleJitter: 0.08,
    streamline: 0.14,
    taper: 0.22,
    pressureSize: 0.52,
    pressureOpacity: 0.66,
    pigmentMixing: true,
  },
  {
    id: 'velvetDryPastel',
    name: 'Velvet Dry Pastel',
    subtitle: 'Soft blended chalk cloud edge',
    category: 'charcoal',
    baseTool: 'pastel',
    tipId: 'softCloudPuff',
    grainId: 'laidCharcoalPaper',
    size: 58,
    opacity: 0.68,
    spacing: 0.12,
    hardness: 0.4,
    grainDepth: 0.74,
    grainScale: 1.2,
    grainMode: 'moving',
    grainMovement: 0.55,
    toothSoftness: 0.28,
    grainContrast: 1.48,
    useCanvasPaperGrain: true,
    dualTipId: 'charcoalChunk',
    dualCombineMode: 'multiply',
    dualScale: 0.9,
    dualSpacing: 0.16,
    dualScatter: 0.25,
    angleJitter: 0.45,
    streamline: 0.16,
    taper: 0.2,
    pressureSize: 0.46,
    pressureOpacity: 0.68,
    wetness: 0.2,
    mixSpeed: 0.45,
    pigmentMixing: true,
  },
  {
    id: 'crumblyConteBar',
    name: 'Crumbly Conté Bar',
    subtitle: 'Rich earthy sanguine texture',
    category: 'charcoal',
    baseTool: 'crayon',
    tipId: 'charcoalChunk',
    grainId: 'coldPressWatercolor',
    size: 38,
    opacity: 0.88,
    spacing: 0.08,
    hardness: 0.68,
    roundness: 0.46,
    angle: -30,
    grainDepth: 0.82,
    grainDepthMin: 0.16,
    grainScale: 1.05,
    toothSoftness: 0.22,
    grainContrast: 1.6,
    useCanvasPaperGrain: true,
    dualTipId: 'inkSplatterSpray',
    dualCombineMode: 'subtract',
    dualScale: 0.95,
    dualSpacing: 0.22,
    dualScatter: 0.3,
    streamline: 0.14,
    taper: 0.24,
    pressureSize: 0.46,
    pressureOpacity: 0.62,
    tiltSize: 0.72,
  },

  /* ─── 7. Textures & Halftones (6) ─── */
  {
    id: 'comicDotHalftone',
    name: 'Comic Dot Halftone',
    subtitle: 'Clean geometric dot shading',
    category: 'textures',
    baseTool: 'halftone',
    tipId: 'halftoneScreenDot',
    grainId: 'comicHalftoneScreen',
    size: 86,
    opacity: 0.9,
    spacing: 0.24,
    hardness: 0.96,
    grainDepth: 0.24,
    streamline: 0.16,
    taper: 0.08,
    pressureSize: 0.2,
    pressureOpacity: 0.52,
  },
  {
    id: 'diagonalScreenTone',
    name: 'Cross-Hatch Stamp',
    subtitle: 'Engraved layered shading lines',
    category: 'textures',
    baseTool: 'hatch',
    tipId: 'hatchingStamp',
    size: 72,
    opacity: 0.88,
    spacing: 0.28,
    hardness: 0.94,
    angleJitter: 0.2,
    sizeJitter: 0.12,
    streamline: 0.14,
    taper: 0.1,
    pressureSize: 0.34,
    pressureOpacity: 0.48,
  },
  {
    id: 'crossHatchFiber',
    name: 'Cross-Hatch Fiber',
    subtitle: 'Seamless woven print texture',
    category: 'textures',
    baseTool: 'brush',
    tipId: 'softAirbrush',
    grainId: 'crossHatchFiber',
    size: 82,
    opacity: 0.78,
    spacing: 0.12,
    hardness: 0.65,
    grainDepth: 0.82,
    grainScale: 1.0,
    streamline: 0.18,
    taper: 0.12,
    pressureSize: 0.32,
    pressureOpacity: 0.6,
  },
  {
    id: 'canvasWeaveRoller',
    name: 'Canvas Weave Roller',
    subtitle: 'Subtle linen warp/weft wash',
    category: 'textures',
    baseTool: 'brush',
    tipId: 'flatBristle',
    grainId: 'stretchedCanvasWeave',
    size: 88,
    opacity: 0.62,
    spacing: 0.12,
    hardness: 0.72,
    grainDepth: 0.78,
    grainScale: 1.1,
    streamline: 0.22,
    taper: 0.1,
    pressureSize: 0.25,
    pressureOpacity: 0.55,
  },
  {
    id: 'speckleGritStamp',
    name: 'Speckle Grit Stamp',
    subtitle: 'Distressed ink tooth scatter',
    category: 'textures',
    baseTool: 'brush',
    tipId: 'stippleGrainCluster',
    grainId: 'noiseSpeckleGrit',
    size: 76,
    opacity: 0.82,
    spacing: 0.3,
    hardness: 0.9,
    grainDepth: 0.55,
    angleJitter: 1,
    sizeJitter: 0.36,
    opacityJitter: 0.2,
    scatter: 0.35,
    streamline: 0.1,
    taper: 0.08,
    pressureSize: 0.45,
    pressureOpacity: 0.45,
  },
  {
    id: 'inkSplatterSpray',
    name: 'Ink Splatter Spray',
    subtitle: 'Dynamic stochastic flick drops',
    category: 'textures',
    baseTool: 'splatter',
    tipId: 'inkSplatterSpray',
    size: 84,
    opacity: 0.9,
    spacing: 0.36,
    hardness: 0.96,
    angleJitter: 1,
    sizeJitter: 0.48,
    opacityJitter: 0.24,
    scatter: 0.52,
    streamline: 0.08,
    taper: 0.05,
    pressureSize: 0.42,
    pressureOpacity: 0.36,
  },

  /* ─── 8. Organic Stamps & FX (7) ─── */
  {
    id: 'softCloudPuff',
    name: 'Soft Cloud Puff',
    subtitle: 'Volumetric cumulus sky builder',
    category: 'organic',
    baseTool: 'clouds',
    tipId: 'softCloudPuff',
    grainId: 'fineToothSketchbook',
    size: 104,
    opacity: 0.52,
    spacing: 0.22,
    hardness: 0.3,
    grainDepth: 0.16,
    angleJitter: 1,
    sizeJitter: 0.28,
    opacityJitter: 0.16,
    scatter: 0.24,
    streamline: 0.16,
    taper: 0.2,
    pressureSize: 0.54,
    pressureOpacity: 0.65,
    pigmentMixing: true,
  },
  {
    id: 'layeredSmokePlume',
    name: 'Layered Smoke Plume',
    subtitle: 'Wispy swirling atmospheric mist',
    category: 'organic',
    baseTool: 'smoke',
    tipId: 'softCloudPuff',
    size: 92,
    opacity: 0.38,
    spacing: 0.18,
    hardness: 0.18,
    angleJitter: 1,
    sizeJitter: 0.34,
    opacityJitter: 0.18,
    scatter: 0.2,
    streamline: 0.24,
    taper: 0.28,
    pressureSize: 0.6,
    pressureOpacity: 0.7,
    fadeRate: 0.18,
  },
  {
    id: 'foliageLeafCluster',
    name: 'Foliage Leaf Cluster',
    subtitle: 'Radial botanical canopy brush',
    category: 'organic',
    baseTool: 'leaves',
    tipId: 'foliageLeafCluster',
    size: 74,
    opacity: 0.94,
    spacing: 0.42,
    hardness: 0.94,
    angleJitter: 1,
    sizeJitter: 0.34,
    opacityJitter: 0.18,
    scatter: 0.38,
    streamline: 0.1,
    taper: 0.12,
    pressureSize: 0.55,
    pressureOpacity: 0.28,
  },
  {
    id: 'canopyDabStamp',
    name: 'Canopy Dab Stamp',
    subtitle: 'Dense textured tree foliage mass',
    category: 'organic',
    baseTool: 'foliage',
    tipId: 'foliageLeafCluster',
    grainId: 'noiseSpeckleGrit',
    size: 86,
    opacity: 0.88,
    spacing: 0.32,
    hardness: 0.88,
    grainDepth: 0.28,
    angleJitter: 1,
    sizeJitter: 0.38,
    opacityJitter: 0.22,
    scatter: 0.28,
    streamline: 0.12,
    taper: 0.15,
    pressureSize: 0.48,
    pressureOpacity: 0.36,
    pigmentMixing: true,
  },
  {
    id: 'curvedGrassTufts',
    name: 'Curved Grass Tufts',
    subtitle: 'Tapered meadow blade clusters',
    category: 'organic',
    baseTool: 'grass',
    tipId: 'grassFurTufts',
    size: 64,
    opacity: 0.94,
    spacing: 0.34,
    hardness: 0.94,
    angleJitter: 0.18,
    sizeJitter: 0.32,
    opacityJitter: 0.16,
    scatter: 0.22,
    streamline: 0.14,
    taper: 0.1,
    pressureSize: 0.52,
    pressureOpacity: 0.24,
  },
  {
    id: 'fineFurRake',
    name: 'Fine Fur Rake',
    subtitle: 'Directional coat & hair strands',
    category: 'organic',
    baseTool: 'fur',
    tipId: 'grassFurTufts',
    size: 52,
    opacity: 0.9,
    spacing: 0.09,
    hardness: 0.9,
    followStrokeAngle: true,
    angleJitter: 0.06,
    sizeJitter: 0.14,
    streamline: 0.26,
    taper: 0.68,
    pressureSize: 0.66,
    pressureOpacity: 0.38,
    pigmentMixing: true,
  },
  {
    id: 'stochasticDustSpeck',
    name: 'Stochastic Dust Speck',
    subtitle: 'Airy drifting motes & grain FX',
    category: 'organic',
    baseTool: 'sparkles',
    tipId: 'stippleGrainCluster',
    size: 66,
    opacity: 0.86,
    spacing: 0.48,
    hardness: 0.92,
    angleJitter: 1,
    sizeJitter: 0.52,
    opacityJitter: 0.34,
    scatter: 0.68,
    streamline: 0.08,
    taper: 0.06,
    pressureSize: 0.48,
    pressureOpacity: 0.42,
  },
];

/* ─── Builders & Cached Stroke Previews ─── */

export function buildOriginalBrushPreset(
  spec: OriginalBrushSpec,
  index = 0
): CustomBrushPreset {
  const shaderParams: BrushShaderParams = {
    ...DEFAULT_BRUSH_SHADER_PARAMS,
    enabled: true,
    spacing: spec.spacing,
    roundness: spec.roundness ?? 1,
    angle: spec.angle ?? 0,
    followStrokeAngle: spec.followStrokeAngle ?? false,
    nibAngleMode: spec.nibAngleMode ?? 'followStroke',
    hardness: spec.hardness,
    grainDepth: spec.grainDepth ?? (spec.grainId ? 0.36 : 0.04),
    grainDepthMin: spec.grainDepthMin ?? 0,
    grainScale: spec.grainScale ?? 1,
    grainMode: spec.grainMode ?? 'texturized',
    grainMovement: spec.grainMovement ?? 0.5,
    grainZoomMode: spec.grainZoomMode ?? 'cropped',
    grainFollowStrokeAngle: spec.grainFollowStrokeAngle ?? false,
    grainOffsetJitter: spec.grainOffsetJitter ?? 0.45,
    toothSoftness:
      spec.toothSoftness ??
      (spec.category === 'sketching' || spec.category === 'charcoal' ? 0.26 : 0.38),
    grainContrast:
      spec.grainContrast ??
      (spec.category === 'sketching' || spec.category === 'charcoal' ? 1.48 : 1.25),
    grainBrightness: spec.grainBrightness ?? 0,
    useCanvasPaperGrain:
      spec.useCanvasPaperGrain ??
      (spec.category === 'sketching' ||
        spec.category === 'charcoal' ||
        spec.category === 'watercolor'),
    dualBrushEnabled: Boolean(spec.dualTipId),
    dualTipId: spec.dualTipId,
    dualCombineMode: spec.dualCombineMode ?? 'multiply',
    dualScale: spec.dualScale ?? 1.0,
    dualSpacing: spec.dualSpacing ?? 0.18,
    dualScatter: spec.dualScatter ?? 0.12,
    sizeJitter: spec.sizeJitter ?? 0,
    opacityJitter: spec.opacityJitter ?? 0,
    angleJitter: spec.angleJitter ?? 0,
    scatter: spec.scatter ?? 0,
    pressureSize: spec.pressureSize ?? 0.65,
    pressureOpacity: spec.pressureOpacity ?? 0.3,
    minSize: spec.minSize,
    pressureCurveGamma: spec.pressureCurveGamma ?? 1,
    pressureToOpacityCurve: spec.pressureToOpacityCurve,
    tiltSize: spec.tiltSize ?? 0,
    tiltAngle: spec.tiltAngle ?? 0,
    velocitySize: spec.velocitySize ?? 0,
    velocityToSize: spec.velocityToSize ?? spec.velocitySize ?? 0,
    velocityToDryBreak: spec.velocityToDryBreak ?? 0,
    dwellBleed: spec.dwellBleed ?? 0,
    strokeGlazeMode: spec.strokeGlazeMode ?? false,
    fadeRate: spec.fadeRate ?? 0,
    tipShape: 'custom',
    proceduralTipId: spec.tipId,
    grainTextureId: spec.grainId,
    tipSourceName: spec.name,
  };

  const settings: ToolSettings = {
    ...DEFAULT_TOOL_SETTINGS[spec.baseTool],
    size: spec.size,
    opacity: spec.opacity,
    streamline: spec.streamline ?? 0.22,
    taper: spec.taper ?? 0.35,
    wetness: spec.wetness ?? DEFAULT_TOOL_SETTINGS[spec.baseTool].wetness,
    mixSpeed: spec.mixSpeed ?? DEFAULT_TOOL_SETTINGS[spec.baseTool].mixSpeed,
    mixDryPaint: spec.mixDryPaint ?? DEFAULT_TOOL_SETTINGS[spec.baseTool].mixDryPaint,
    pigmentMixing: spec.pigmentMixing ?? false,
    shaderParams,
  };

  return {
    id: `cb-orig-${spec.id}-${Date.now().toString(36)}-${index}`,
    name: spec.name,
    baseTool: spec.baseTool,
    sourceKind: 'procedural',
    settings,
    createdAt: Date.now() + index,
  };
}

export function buildOriginalCategoryPack(
  categoryId: OriginalBrushCategoryId
): DecodedBrushPack {
  const meta = ORIGINAL_BRUSH_CATEGORIES.find((c) => c.id === categoryId);
  const specs = ORIGINAL_BRUSH_PRESETS.filter((p) => p.category === categoryId);
  return {
    packName: meta?.name ?? 'Procedural Pack',
    formatLabel: 'PROCEDURAL',
    sourceSubtitle: `${specs.length} original procedural brushes`,
    brushes: specs.map((s, i) => buildOriginalBrushPreset(s, i)),
  };
}

export function buildSingleOriginalBrushPack(spec: OriginalBrushSpec): DecodedBrushPack {
  const meta = ORIGINAL_BRUSH_CATEGORIES.find((c) => c.id === spec.category);
  return {
    packName: meta?.name ?? 'Procedural Pack',
    formatLabel: 'PROCEDURAL',
    sourceSubtitle: spec.subtitle,
    brushes: [buildOriginalBrushPreset(spec, 0)],
  };
}

const previewUrlCache = new Map<string, string>();
const tintedPreviewTipCache = new Map<string, HTMLCanvasElement>();

function getTintedPreviewTip(tipId: ProceduralTipId, color: string): HTMLCanvasElement {
  const key = `${tipId}:${color}`;
  const hit = tintedPreviewTipCache.get(key);
  if (hit) return hit;

  const src = getProceduralTipCanvas(tipId, 128);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.drawImage(src, 0, 0, 128, 128);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 128, 128);
  }
  tintedPreviewTipCache.set(key, c);
  return c;
}

interface PreviewSamplePoint {
  x: number;
  y: number;
  pressure: number;
  velocity: number;
}

function buildArtistStrokePass(w: number, h: number): PreviewSamplePoint[] {
  const pts: PreviewSamplePoint[] = [];
  const mainSteps = 84;
  for (let i = 0; i <= mainSteps; i++) {
    const t = i / mainSteps;
    let x = 0;
    let y = 0;
    let pressure = 0.5;
    let velocity = 0.25;
    if (t < 0.28) {
      const u = t / 0.28;
      x = w * (0.06 + u * 0.22);
      y = h * (0.66 - Math.sin(u * Math.PI * 0.6) * 0.32);
      pressure = 0.14 + u * 0.72;
      velocity = 0.12 + u * 0.18;
    } else if (t < 0.58) {
      const u = (t - 0.28) / 0.3;
      x = w * (0.28 + u * 0.34);
      y = h * (0.34 + Math.sin(u * Math.PI) * 0.28 - u * 0.04);
      pressure = 0.86 + Math.sin(u * Math.PI) * 0.14;
      velocity = 0.2 + u * 0.12;
    } else if (t < 0.74) {
      const u = (t - 0.58) / 0.16;
      x = w * (0.62 + u * 0.015);
      y = h * (0.3 + u * 0.42);
      pressure = 0.88 - u * 0.26;
      velocity = 0.24 + u * 0.34;
    } else {
      const u = (t - 0.74) / 0.26;
      x = w * (0.635 + u * 0.305);
      y = h * (0.72 - Math.pow(u, 0.85) * 0.42);
      pressure = Math.max(0.05, 0.62 * (1 - Math.pow(u, 0.72)));
      velocity = 0.58 + u * 0.42;
    }
    pts.push({ x, y, pressure, velocity });
  }
  return pts;
}

function buildCrossingStrokePass(w: number, h: number): PreviewSamplePoint[] {
  const pts: PreviewSamplePoint[] = [];
  const crossSteps = 28;
  for (let i = 0; i <= crossSteps; i++) {
    const t = i / crossSteps;
    pts.push({
      x: w * (0.34 + t * 0.24),
      y: h * (0.14 + t * 0.72),
      pressure: 0.48 + Math.sin(t * Math.PI) * 0.32,
      velocity: 0.22 + t * 0.18,
    });
  }
  return pts;
}

function drawPreviewPass(
  targetCtx: CanvasRenderingContext2D,
  pts: PreviewSamplePoint[],
  spec: OriginalBrushSpec,
  tip: HTMLCanvasElement,
  w: number,
  h: number,
  rng: () => number,
  baseRadius: number,
  roundness: number,
  staticRad: number,
  isFixedNib: boolean
): void {
  const gamma = Math.max(0.25, Math.min(4, spec.pressureCurveGamma ?? 1));
  const velSizeAmt = spec.velocityToSize ?? spec.velocitySize ?? 0;
  const velDryBreak = spec.velocityToDryBreak ?? 0;
  const dwellBleed = spec.dwellBleed ?? 0;
  const glazeMode = Boolean(spec.strokeGlazeMode);

  const passCanvas = glazeMode ? document.createElement('canvas') : null;
  if (passCanvas) {
    passCanvas.width = w;
    passCanvas.height = h;
  }
  const drawCtx = passCanvas ? passCanvas.getContext('2d') ?? targetCtx : targetCtx;

  let prevX = pts[0].x;
  let prevY = pts[0].y;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const segLen = i === 0 ? 0 : Math.hypot(p.x - prevX, p.y - prevY);
    const subSteps = Math.max(1, Math.min(18, Math.ceil(segLen / Math.max(0.85, baseRadius * Math.max(0.05, spec.spacing * 2.2)))));
    const segDx = i === 0 ? next.x - p.x : p.x - prevX;
    const segDy = i === 0 ? next.y - p.y : p.y - prevY;
    const tangent = Math.atan2(segDy, segDx);

    for (let s = 1; s <= subSteps; s++) {
      const f = i === 0 ? 1 : s / subSteps;
      const sx = prevX + (p.x - prevX) * f;
      const sy = prevY + (p.y - prevY) * f;
      const curvedP = Math.pow(Math.max(0.04, Math.min(1, p.pressure)), gamma);
      const pSize = spec.pressureSize ?? 0.6;
      const sizeScale =
        typeof spec.minSize === 'number'
          ? spec.minSize + (1 - spec.minSize) * curvedP
          : 1 - pSize + pSize * curvedP;
      const velScale = Math.max(0.16, Math.min(1.5, 1 + velSizeAmt * p.velocity * 0.65));
      const dwellScale = dwellBleed > 0.01 && p.velocity < 0.25 ? 1 + dwellBleed * (1 - p.velocity / 0.25) * 0.12 : 1;
      const sJitter = spec.sizeJitter ? 1 - spec.sizeJitter * 0.45 * rng() : 1;
      const r = Math.max(0.95, baseRadius * sizeScale * velScale * dwellScale * sJitter);

      const dryBreak =
        velDryBreak > 0.15 && p.velocity > 0.56 && rng() < velDryBreak * (p.velocity - 0.56) * 0.95
          ? 0.18
          : 1;
      const pOp = spec.pressureOpacity ?? 0.25;
      const alphaCurve = spec.pressureToOpacityCurve
        ? spec.pressureToOpacityCurve[0] +
          (spec.pressureToOpacityCurve[1] - spec.pressureToOpacityCurve[0]) * curvedP
        : 1 - pOp + pOp * p.pressure;
      const oJitter = spec.opacityJitter ? 1 - spec.opacityJitter * 0.5 * rng() : 1;
      const alpha = glazeMode
        ? 1
        : Math.max(0.06, Math.min(1, spec.opacity * alphaCurve * oJitter * dryBreak));

      const scatter = spec.scatter ? (rng() * 2 - 1) * r * 1.2 * spec.scatter : 0;
      const ang = isFixedNib
        ? staticRad
        : (spec.followStrokeAngle ? tangent : 0) +
          staticRad +
          (spec.angleJitter ? (rng() * 2 - 1) * Math.PI * spec.angleJitter : 0);

      drawCtx.save();
      drawCtx.globalAlpha = alpha;
      drawCtx.translate(sx, sy + scatter);
      drawCtx.rotate(ang);
      drawCtx.scale(1, roundness);
      drawCtx.drawImage(tip, -r, -r, r * 2, r * 2);
      drawCtx.restore();
    }
    prevX = p.x;
    prevY = p.y;
  }

  if (glazeMode && dwellBleed > 0.2) {
    const start = pts[0];
    const end = pts[pts.length - 1];
    drawCtx.save();
    drawCtx.globalAlpha = 0.22;
    for (const pt of [start, end]) {
      drawCtx.translate(pt.x, pt.y);
      drawCtx.rotate(isFixedNib ? staticRad : 0);
      drawCtx.scale(1, roundness);
      drawCtx.drawImage(tip, -baseRadius * 0.92, -baseRadius * 0.92, baseRadius * 1.84, baseRadius * 1.84);
      drawCtx.setTransform(1, 0, 0, 1, 0, 0);
    }
    drawCtx.restore();
  }

  if (passCanvas) {
    targetCtx.save();
    targetCtx.globalAlpha = spec.opacity;
    targetCtx.drawImage(passCanvas, 0, 0);
    targetCtx.restore();
  }
}

export function renderOriginalBrushPreview(
  spec: OriginalBrushSpec,
  color = '#18181F'
): string {
  const cacheKey = `${spec.id}|v2|${color}`;
  const hit = previewUrlCache.get(cacheKey);
  if (hit) return hit;

  const w = 180;
  const h = 48;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  const tip = getTintedPreviewTip(spec.tipId, color);
  const rng = createSeededRng(hashStringSeed(`prev2:${spec.id}`));
  const baseRadius = Math.max(2.6, Math.min(13, spec.size * 0.28));
  const roundness = spec.roundness ?? 1;
  const staticRad = ((spec.angle ?? 0) * Math.PI) / 180;
  const isFixedNib = spec.nibAngleMode === 'fixedAngle';

  ctx.clearRect(0, 0, w, h);

  drawPreviewPass(
    ctx,
    buildArtistStrokePass(w, h),
    spec,
    tip,
    w,
    h,
    rng,
    baseRadius,
    roundness,
    staticRad,
    isFixedNib
  );
  drawPreviewPass(
    ctx,
    buildCrossingStrokePass(w, h),
    spec,
    tip,
    w,
    h,
    rng,
    baseRadius,
    roundness,
    staticRad,
    isFixedNib
  );

  if (spec.dualTipId) {
    const dualTip = getTintedPreviewTip(spec.dualTipId, color);
    const pat = ctx.createPattern(dualTip, 'repeat');
    if (pat) {
      ctx.save();
      ctx.globalCompositeOperation =
        spec.dualCombineMode === 'subtract' ? 'destination-out' : 'source-atop';
      ctx.globalAlpha = spec.dualCombineMode === 'subtract' ? 0.24 : 0.32;
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  if (spec.grainId && (spec.grainDepth ?? 0.35) > 0.1) {
    const grain = getSeamlessGrainCanvas(spec.grainId, 128);
    const pattern = ctx.createPattern(grain, 'repeat');
    if (pattern) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = Math.min(0.46, (spec.grainDepth ?? 0.35) * 0.54);
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  const out = c.toDataURL('image/png');
  previewUrlCache.set(cacheKey, out);
  return out;
}
