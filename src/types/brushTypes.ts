import type { ProceduralTipId, SeamlessGrainId } from '../utils/brushes';

export type BrushToolType =
  | 'pen'
  | 'ink'
  | 'marker'
  | 'pastel'
  | 'brush'
  | 'pencil'
  | 'crayon'
  | 'charcoal'
  | 'oil'
  | 'acrylic'
  | 'gouache'
  | 'paletteKnife'
  | 'airbrush'
  | 'water'
  | 'waterSurface'
  | 'grass'
  | 'leaves'
  | 'flowers'
  | 'clouds'
  | 'bark'
  | 'foliage'
  | 'sand'
  | 'snow'
  | 'rain'
  | 'hair'
  | 'fur'
  | 'scales'
  | 'feathers'
  | 'spots'
  | 'skin'
  | 'wood'
  | 'stone'
  | 'fabric'
  | 'brick'
  | 'metal'
  | 'leather'
  | 'tileWork'
  | 'metalPlate'
  | 'quilt'
  | 'light'
  | 'bubbles'
  | 'sparkles'
  | 'stars'
  | 'smoke'
  | 'fire'
  | 'bokeh'
  | 'splatter'
  | 'geoShapes'
  | 'outlineShapes'
  | 'hearts'
  | 'arrows'
  | 'ribbons'
  | 'speechBubble'
  | 'halftone'
  | 'stripes'
  | 'gridPattern'
  | 'hatch'
  | 'chains'
  | 'fencing'
  | 'rope'
  | 'lace';

export type ToolType = BrushToolType | 'blend' | 'eraser' | 'fill';

export type ArtistMode = 'beginner' | 'casual' | 'pro' | 'advanced';

export type BrushCategory =
  | 'sketch'
  | 'paint'
  | 'nature'
  | 'animal'
  | 'material'
  | 'shapes'
  | 'patterns'
  | 'fx';

export type BrushStampStyle = 'classic' | 'fine' | 'block' | 'flat' | 'textured';

export type BrushFlavor =
  | 'primary-pencil'
  | 'vintage-marker'
  | 'flow-airbrush'
  | 'technical-pen'
  | 'fountain-pen'
  | 'coarse-watercolor'
  | 'tattoo-inker'
  | 'charcoal-blend'
  | 'chalk-pastel'
  | 'synthetic-acrylic'
  | 'synthetic-oil'
  | 'color-builder';

export interface BrushStampPreset {
  id: BrushStampStyle;
  label: string;
  desc: string;
}

export type AirbrushNozzleMode = 'cone' | 'mist' | 'spatter';

export type BlendToolMode = 'smudge' | 'soften' | 'stipple' | 'grain' | 'watercolor';

export type EraserStyle = 'hard' | 'soft' | 'kneaded' | 'textured';

export interface BlendModePreset {
  id: BlendToolMode;
  label: string;
  desc: string;
}

export interface BlendSmoothingCurve {
  x1: number; // 0.04..0.96
  y1: number; // 0..1
  x2: number; // 0.04..0.96
  y2: number; // 0..1
}

export const DEFAULT_BLEND_SMOOTHING_CURVE: BlendSmoothingCurve = {
  x1: 0.35,
  y1: 0.25,
  x2: 0.65,
  y2: 0.85,
};

export const BLEND_SMOOTHING_CURVE_PRESETS: {
  id: string;
  label: string;
  desc: string;
  curve: BlendSmoothingCurve;
}[] = [
  {
    id: 'linear',
    label: 'Linear',
    desc: 'Balanced even transition across the stroke and edge falloff',
    curve: { x1: 0.33, y1: 0.33, x2: 0.67, y2: 0.67 },
  },
  {
    id: 'soft',
    label: 'Soft',
    desc: 'Feathered early blend for airy, gentle shading',
    curve: { x1: 0.18, y1: 0.66, x2: 0.44, y2: 0.94 },
  },
  {
    id: 'scurve',
    label: 'S-Curve',
    desc: 'Velvety smooth roll-off with responsive mid-range control',
    curve: { x1: 0.42, y1: 0.08, x2: 0.58, y2: 0.92 },
  },
  {
    id: 'firm',
    label: 'Firm',
    desc: 'Subtle light blending that ramps strongly under firm pressure',
    curve: { x1: 0.64, y1: 0.12, x2: 0.84, y2: 0.5 },
  },
];

export interface EraserStylePreset {
  id: EraserStyle;
  label: string;
  desc: string;
}

export const BLEND_TOOL_PRESETS: BlendModePreset[] = [
  {
    id: 'smudge',
    label: 'Smudge',
    desc: 'Silky finger-smear that pushes and pulls pigment into smooth tails',
  },
  {
    id: 'soften',
    label: 'Blur',
    desc: 'Softens sharp edges in place with smooth optical Gaussian blur',
  },
  {
    id: 'watercolor',
    label: 'Water Blend',
    desc: 'Dilutes pigment into translucent washes with soft capillary rims',
  },
  {
    id: 'grain',
    label: 'Grain Rub',
    desc: 'Dry tortillon rub that drags pigment across rough paper tooth',
  },
  {
    id: 'stipple',
    label: 'Stipple',
    desc: 'Breaks and scatters pigment into crisp pointillist sponge dots',
  },
];

export const ERASER_STYLE_PRESETS: EraserStylePreset[] = [
  {
    id: 'hard',
    label: 'Hard Clean',
    desc: 'Crisp sharp edge for clean line art & cutouts',
  },
  {
    id: 'soft',
    label: 'Soft Airbrush',
    desc: 'Feathered radial fade for smooth glows & highlights',
  },
  {
    id: 'kneaded',
    label: 'Kneaded Rubber',
    desc: 'Fluffy paper-tooth lift that softens pencil shading without harsh edges',
  },
  {
    id: 'textured',
    label: 'Textured Grain',
    desc: 'Coarse paper-grain lift for natural graphite, pastel & charcoal erasing',
  },
];

export type MultiColorMode = 'gradient' | 'ribbon' | 'cycle';

export type MultiColorOrientation = 'horizontal' | 'vertical';

export type PatternPlacementMode = 'follow' | 'flow' | 'fixed';


export interface ToolInfo {
  id: ToolType;
  label: string;
  shortDesc: string;
  category?: BrushCategory;
}

export const BRUSH_TOOLS: BrushToolType[] = [
  'pencil',
  'pen',
  'marker',
  'ink',
  'pastel',
  'charcoal',
  'water',
  'acrylic',
  'airbrush',
];


export type StabilizerMode = 'constant' | 'fast-strokes';

export interface ToolSettings {
  size: number;
  minSizePx?: number;
  maxSizePx?: number;
  opacity: number;
  stampStyle?: BrushStampStyle;
  brushFlavor?: BrushFlavor; // specialized artist brush recipe profile
  taper: number; // 0 - 1
  thinness: number; // 0 - 1
  streamline: number; // 0 - 1
  ropeStabilization?: number; // 0 - 1 pull-string / lazy-mouse stabilization
  stabilizerMode?: StabilizerMode; // 'constant' | 'fast-strokes' real-time stabilizer response
  smoothing: number; // 0 - 1
  nozzleSpread: number; // 0.1 - 1
  nozzleMode: AirbrushNozzleMode;
  scatterRandomness: number; // 0 - 1 (randomizes texture/stamp scatter, size, and angle)
  colorRandomness: number; // 0 - 1 (randomizes hue/tone/gradient shift per stamp)
  multiColorEnabled: boolean;
  multiColorMode: MultiColorMode;
  multiColorOrientation?: MultiColorOrientation; // 'horizontal' (back-to-back) | 'vertical' (side-to-side)
  multiColors: string[]; // ordered palette for rainbow / multi-color painting
  blendModeType?: BlendToolMode; // 'smudge' | 'soften' (Blur) | 'watercolor' (Water Blend)
  blendSampleAllLayers?: boolean; // sample across all visible layers while depositing on active layer
  blendPressureEnabled?: boolean; // toggle pressure sensitivity modulation on/off for Smudge/Blend
  blendPressure?: number; // 0 - 1 pressure sensitivity response for Blend/Smudge tool
  blendSmoothingCurve?: BlendSmoothingCurve; // cubic Bezier falloff & transition curve for Smudge/Blend
  eraserStyle?: EraserStyle; // 'hard' | 'soft' | 'kneaded' | 'textured' for Eraser tool
  bristleSpread?: number; // 0 - 1 bristle fanning / spreading under pressure
  wetness?: number; // 0 - 1 dry brush (0) to wet paint mixing & pooling (1)
  granulationDensity?: number; // 0 - 1 mineral particle settling density in paper tooth
  wetEdgeBleedRadius?: number; // 0 - 1 feathered wet-edge capillary halo radius
  mixSpeed?: number; // 0 - 1 how quickly colors start mixing on canvas (defaults to wetness when unset)
  mixDryPaint?: boolean; // when true, picks up & blends dried paint on the active layer as well as wet paint
  pigmentMixing?: boolean; // Kubelka-Munk physically-based spectral pigment mixing (Blue + Yellow = Green)
  fillTolerance?: number; // 0 - 120 flood fill edge match tolerance
  patternPlacement?: PatternPlacementMode; // 'follow' (stroke-aligned) | 'flow' (curve-wrap) | 'fixed' (canvas-locked)
  patternScale?: number; // 0.5 - 2.0 geometric pattern cell scale multiplier
  patternAngle?: number; // -90 - 90 degrees geometric pattern angle offset
  shaderParams?: BrushShaderParams; // Phase 4: Exposed Brush Studio shader & custom .abr tip parameters
}

export function getEffectiveMixSpeed(settings?: Partial<ToolSettings> | null): number {
  if (!settings) return 0;
  const raw =
    typeof settings.mixSpeed === 'number' ? settings.mixSpeed : (settings.wetness ?? 0);
  return Math.max(0, Math.min(1, raw));
}

export function isColorMixingBrush(settings?: Partial<ToolSettings> | null): boolean {
  return getEffectiveMixSpeed(settings) > 0.05;
}

export function getMixSpeedLabel(mixSpeed: number): string {
  if (mixSpeed <= 0.05) return 'Off';
  if (mixSpeed < 0.35) return 'Slow';
  if (mixSpeed < 0.68) return 'Medium';
  if (mixSpeed < 0.9) return 'Fast';
  return 'Instant';
}

export type BrushTipShapeId =
  | 'default'
  | 'round'
  | 'chisel'
  | 'charcoal'
  | 'bristle'
  | 'cloud'
  | 'spatter'
  | 'calligraphyNib'
  | 'flatBrush'
  | 'diamond'
  | 'starburst'
  | 'leaf'
  | 'sakuraPetal'
  | 'foliageCluster'
  | 'crosshatch'
  | 'halftoneDot'
  | 'custom';

export type GrainMode = 'texturized' | 'moving';
export type GrainZoomMode = 'followSize' | 'cropped';
export type DualBrushCombineMode = 'multiply' | 'subtract' | 'colorBurn';
export type NibAngleMode = 'followStroke' | 'fixedAngle';

export interface BrushShaderParams {
  enabled: boolean;
  spacing: number;
  roundness: number;
  angle: number;
  followStrokeAngle: boolean;
  nibAngleMode?: NibAngleMode;
  hardness: number;
  minSize?: number;
  grainDepth: number;
  grainDepthMin?: number;
  grainScale: number;
  grainMode?: GrainMode;
  grainMovement?: number;
  grainZoomMode?: GrainZoomMode;
  grainFollowStrokeAngle?: boolean;
  grainOffsetJitter?: number;
  toothSoftness?: number;
  grainContrast?: number;
  grainBrightness?: number;
  useCanvasPaperGrain?: boolean;
  dualBrushEnabled?: boolean;
  dualTipId?: ProceduralTipId;
  dualTipImageDataUrl?: string;
  dualTipSourceName?: string;
  dualCombineMode?: DualBrushCombineMode;
  dualScale?: number;
  dualSpacing?: number;
  dualScatter?: number;
  sizeJitter: number;
  opacityJitter: number;
  angleJitter: number;
  scatter: number;
  pressureSize: number;
  pressureOpacity: number;
  pressureCurveGamma?: number;
  pressureToOpacityCurve?: [number, number];
  tipShape: BrushTipShapeId;
  tipImageDataUrl?: string;
  grainImageDataUrl?: string;
  tipSourceName?: string;
  proceduralTipId?: ProceduralTipId;
  grainTextureId?: SeamlessGrainId;
  tiltSize?: number;
  tiltAngle?: number;
  velocitySize?: number;
  velocityToSize?: number;
  velocityToDryBreak?: number;
  dwellBleed?: number;
  entryDwell?: number;
  exitDwell?: number;
  dilutionFade?: number;
  wedgeTaper?: number;
  strokeGlazeMode?: boolean;
  clearWaterMode?: boolean;
  waterLiftMode?: boolean;
  impastoDepth?: number;
  fadeRate?: number;
  stippleDotRatio?: number;
  sketchesPatternId?: string;
  /** Optional semantic hint for imported Krita presets (e.g. erasers or pure smudge blenders) */
  kritaPresetRole?: 'paint' | 'eraser' | 'blender' | 'smudge';
}

export const DEFAULT_BRUSH_SHADER_PARAMS: BrushShaderParams = {
  enabled: false,
  spacing: 0.14,
  roundness: 1,
  angle: 0,
  followStrokeAngle: true,
  nibAngleMode: 'followStroke',
  hardness: 0.82,
  grainDepth: 0.12,
  grainDepthMin: 0,
  grainScale: 1,
  grainMode: 'texturized',
  grainMovement: 0.5,
  grainZoomMode: 'cropped',
  grainFollowStrokeAngle: false,
  grainOffsetJitter: 0.45,
  toothSoftness: 0.36,
  grainContrast: 1.2,
  grainBrightness: 0,
  useCanvasPaperGrain: false,
  dualBrushEnabled: false,
  dualCombineMode: 'multiply',
  dualScale: 1.0,
  dualSpacing: 0.2,
  dualScatter: 0.12,
  sizeJitter: 0,
  opacityJitter: 0,
  angleJitter: 0,
  scatter: 0,
  pressureSize: 0.72,
  pressureOpacity: 0.25,
  pressureCurveGamma: 1,
  velocityToSize: 0,
  velocityToDryBreak: 0,
  dwellBleed: 0,
  entryDwell: 0,
  exitDwell: 0,
  dilutionFade: 0,
  wedgeTaper: 0,
  strokeGlazeMode: false,
  clearWaterMode: false,
  waterLiftMode: false,
  impastoDepth: 0,
  tipShape: 'default',
};


export interface CustomBrushPreset {
  id: string;
  name: string;
  baseTool: BrushToolType;
  settings: ToolSettings;
  createdAt: number;
  sourceKind?: 'builtin' | 'procedural' | 'userImported' | 'userPhoto';
  /** Compact embedded icon thumbnail (e.g. Krita .kpp preset icon) */
  iconDataUrl?: string;
}

export interface BrushSetCollection {
  id: string;
  name: string;
  subtitle?: string;
  icon?: string;
  isDefault?: boolean;
  defaultCategory?: BrushCategory;
  /** Ordered brush identifiers: built-in BrushToolType or custom brush id ('cb-...') */
  brushIds: string[];
}

export interface BrushLibraryCollection {
  id: string;
  name: string;
  isDefault?: boolean;
  sets: BrushSetCollection[];
  customBrushes: Record<string, CustomBrushPreset>;
  createdAt: number;
}

export type BrushLibraryExportPayload =
  | {
      format: 'atelier-brush-v1';
      kind: 'brush';
      brush: CustomBrushPreset;
    }
  | {
      format: 'atelier-brush-v1';
      kind: 'set';
      set: {
        name: string;
        subtitle?: string;
        brushes: CustomBrushPreset[];
      };
    }
  | {
      format: 'atelier-brush-v1';
      kind: 'library';
      library: {
        name: string;
        sets: {
          name: string;
          subtitle?: string;
          brushes: CustomBrushPreset[];
        }[];
      };
    };

