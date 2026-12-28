import { BrushShaderParams, DEFAULT_BRUSH_SHADER_PARAMS, ToolSettings } from '../types/studio';

export interface StrokeFeelPreset {
  id: 'raw' | 'ink' | 'silky' | 'soft';
  label: string;
  desc: string;
  patch: Partial<ToolSettings>;
  shaderPatch: Partial<BrushShaderParams>;
}

export const QUICK_BRUSH_SIZES = [4, 12, 28, 64] as const;

export const STROKE_FEEL_PRESETS: StrokeFeelPreset[] = [
  {
    id: 'raw',
    label: 'Raw',
    desc: 'Zero-lag sketching feel',
    patch: {
      smoothing: 0.14,
      streamline: 0,
      ropeStabilization: 0,
      taper: 0.35,
      thinness: 0.3,
    },
    shaderPatch: {
      pressureSize: 0.65,
      pressureOpacity: 0.28,
    },
  },
  {
    id: 'ink',
    label: 'Clean Ink',
    desc: 'Crisp lineart with tapered ends',
    patch: {
      smoothing: 0.6,
      streamline: 0.55,
      ropeStabilization: 0,
      taper: 0.78,
      thinness: 0.45,
    },
    shaderPatch: {
      pressureSize: 0.82,
      pressureOpacity: 0.08,
    },
  },
  {
    id: 'silky',
    label: 'Silky',
    desc: 'Smooth sweeping curves with light rope',
    patch: {
      smoothing: 0.78,
      streamline: 0.78,
      ropeStabilization: 0.22,
      taper: 0.72,
      thinness: 0.52,
    },
    shaderPatch: {
      pressureSize: 0.88,
      pressureOpacity: 0.1,
    },
  },
  {
    id: 'soft',
    label: 'Soft Shade',
    desc: 'Pressure-sensitive painterly blending',
    patch: {
      smoothing: 0.42,
      streamline: 0.24,
      ropeStabilization: 0,
      taper: 0.85,
      thinness: 0.2,
    },
    shaderPatch: {
      pressureSize: 0.46,
      pressureOpacity: 0.78,
    },
  },
];

export function isStrokeFeelPresetActive(
  settings: ToolSettings,
  preset: StrokeFeelPreset
): boolean {
  const s = settings.smoothing ?? 0.35;
  const st = settings.streamline ?? 0;
  const r = settings.ropeStabilization ?? 0;
  const t = settings.taper ?? 0.5;
  return (
    Math.abs(s - (preset.patch.smoothing ?? s)) <= 0.08 &&
    Math.abs(st - (preset.patch.streamline ?? st)) <= 0.08 &&
    Math.abs(r - (preset.patch.ropeStabilization ?? r)) <= 0.08 &&
    Math.abs(t - (preset.patch.taper ?? t)) <= 0.1
  );
}

export interface BrushStudioRecipe {
  id: string;
  label: string;
  desc: string;
  settingsPatch: Partial<ToolSettings>;
  shaderPatch: Partial<BrushShaderParams>;
}

export const STUDIO_BRUSH_RECIPES: BrushStudioRecipe[] = [
  {
    id: 'inker',
    label: 'Crisp Inker',
    desc: 'High-contrast tapered ink nib',
    settingsPatch: {
      smoothing: 0.62,
      streamline: 0.56,
      taper: 0.82,
      thinness: 0.46,
      mixSpeed: 0,
      wetness: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'round',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.08,
      hardness: 0.96,
      roundness: 1,
      scatter: 0,
      grainDepth: 0,
      pressureSize: 0.85,
      pressureOpacity: 0.06,
      tiltSize: 0,
    },
  },
  {
    id: 'pencil',
    label: 'Dry Pencil',
    desc: 'Textured graphite with tilt shading',
    settingsPatch: {
      smoothing: 0.22,
      streamline: 0.12,
      taper: 0.5,
      thinness: 0.3,
      mixSpeed: 0,
      wetness: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'charcoal',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.12,
      hardness: 0.72,
      roundness: 0.78,
      scatter: 0.06,
      grainDepth: 0.58,
      grainScale: 1.1,
      pressureSize: 0.48,
      pressureOpacity: 0.62,
      tiltSize: 0.75,
    },
  },
  {
    id: 'painterly',
    label: 'Wet Painter',
    desc: 'Rich bristle stroke with pigment mix',
    settingsPatch: {
      smoothing: 0.44,
      streamline: 0.25,
      taper: 0.65,
      mixSpeed: 0.68,
      mixDryPaint: true,
      pigmentMixing: true,
      wetness: 0.65,
      bristleSpread: 0.48,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'bristle',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.1,
      hardness: 0.64,
      roundness: 0.72,
      followStrokeAngle: true,
      grainDepth: 0.28,
      pressureSize: 0.58,
      pressureOpacity: 0.42,
      tiltSize: 0.35,
    },
  },
  {
    id: 'airbrush',
    label: 'Soft Glow',
    desc: 'Feathered low-hardness airbrush',
    settingsPatch: {
      smoothing: 0.48,
      streamline: 0.3,
      taper: 0.88,
      mixSpeed: 0,
      wetness: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'cloud',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.14,
      hardness: 0.06,
      roundness: 1,
      scatter: 0.04,
      grainDepth: 0,
      pressureSize: 0.32,
      pressureOpacity: 0.85,
      tiltSize: 0,
    },
  },
  {
    id: 'calligraphy',
    label: 'Flat Nib',
    desc: 'Angled chisel calligraphy ribbon',
    settingsPatch: {
      smoothing: 0.72,
      streamline: 0.68,
      taper: 0.45,
      thinness: 0.55,
      mixSpeed: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'chisel',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.06,
      hardness: 0.95,
      roundness: 0.26,
      angle: -34,
      followStrokeAngle: false,
      grainDepth: 0,
      pressureSize: 0.55,
      pressureOpacity: 0.08,
      tiltAngle: 0.4,
    },
  },
  {
    id: 'grain',
    label: 'Organic Grain',
    desc: 'Expressive dry tooth & subtle scatter',
    settingsPatch: {
      smoothing: 0.3,
      streamline: 0.18,
      taper: 0.6,
      mixSpeed: 0.18,
      wetness: 0.12,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'spatter',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.18,
      hardness: 0.76,
      roundness: 0.84,
      scatter: 0.24,
      angleJitter: 0.55,
      sizeJitter: 0.22,
      grainDepth: 0.64,
      grainScale: 1.3,
      pressureSize: 0.6,
      pressureOpacity: 0.52,
    },
  },
];

export function mergeShaderParams(
  current: BrushShaderParams | undefined,
  patch: Partial<BrushShaderParams>
): BrushShaderParams {
  return {
    ...DEFAULT_BRUSH_SHADER_PARAMS,
    ...(current ?? {}),
    ...patch,
    enabled: true,
  };
}
