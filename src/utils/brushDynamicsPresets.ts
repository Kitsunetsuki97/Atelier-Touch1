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
  badge?: string;
  settingsPatch: Partial<ToolSettings>;
  shaderPatch: Partial<BrushShaderParams>;
}

export interface QuickBrushFavorite {
  id: string;
  label: string;
  createdAt: number;
  settingsPatch: Partial<ToolSettings>;
  shaderPatch: Partial<BrushShaderParams>;
}

const QUICK_FAVORITES_STORAGE_KEY = 'atelier_brush_studio_quick_favorites_v1';
export const MAX_QUICK_BRUSH_FAVORITES = 6;

export function loadQuickBrushFavorites(): QuickBrushFavorite[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUICK_FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is QuickBrushFavorite =>
          item &&
          typeof item.id === 'string' &&
          typeof item.label === 'string' &&
          typeof item.settingsPatch === 'object' &&
          typeof item.shaderPatch === 'object'
      )
      .slice(0, MAX_QUICK_BRUSH_FAVORITES);
  } catch {
    return [];
  }
}

export function saveQuickBrushFavorites(favorites: QuickBrushFavorite[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      QUICK_FAVORITES_STORAGE_KEY,
      JSON.stringify(favorites.slice(0, MAX_QUICK_BRUSH_FAVORITES))
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const STUDIO_BRUSH_RECIPES: BrushStudioRecipe[] = [
  {
    id: 'inker',
    label: 'Crisp Inker',
    desc: 'High-contrast tapered ink nib with smooth calligraphic tips',
    badge: 'Ink',
    settingsPatch: {
      smoothing: 0.64,
      streamline: 0.58,
      taper: 0.86,
      thinness: 0.58,
      mixSpeed: 0,
      wetness: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'round',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.075,
      hardness: 0.96,
      roundness: 1,
      scatter: 0,
      grainDepth: 0,
      pressureSize: 0.86,
      pressureOpacity: 0.06,
      tiltSize: 0,
    },
  },
  {
    id: 'calligraphy',
    label: 'Calligraphy Nib',
    desc: 'Flexible pointed calligraphic nib with organic pressure swells',
    badge: 'Nib',
    settingsPatch: {
      smoothing: 0.74,
      streamline: 0.7,
      taper: 0.88,
      thinness: 0.76,
      mixSpeed: 0,
      wetness: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'calligraphyNib',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.05,
      hardness: 0.95,
      roundness: 0.48,
      angle: -28,
      followStrokeAngle: false,
      nibAngleMode: 'fixedAngle',
      grainDepth: 0,
      pressureSize: 0.88,
      pressureOpacity: 0.08,
      tiltAngle: 0.42,
    },
  },
  {
    id: 'pencil',
    label: 'Dry Pencil',
    desc: 'Textured graphite charcoal with tilt shading',
    badge: 'Sketch',
    settingsPatch: {
      smoothing: 0.22,
      streamline: 0.12,
      taper: 0.54,
      thinness: 0.34,
      mixSpeed: 0,
      wetness: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'charcoal',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.11,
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
    desc: 'Rich bristle stroke with Kubelka-Munk pigment mix',
    badge: 'Paint',
    settingsPatch: {
      smoothing: 0.46,
      streamline: 0.28,
      taper: 0.66,
      thinness: 0.36,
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
      spacing: 0.095,
      hardness: 0.64,
      roundness: 0.72,
      followStrokeAngle: true,
      nibAngleMode: 'followStroke',
      grainDepth: 0.28,
      pressureSize: 0.58,
      pressureOpacity: 0.42,
      tiltSize: 0.35,
    },
  },
  {
    id: 'airbrush',
    label: 'Soft Glow',
    desc: 'Feathered cumulus cloud airbrush for smooth shading',
    badge: 'Soft',
    settingsPatch: {
      smoothing: 0.48,
      streamline: 0.3,
      taper: 0.88,
      thinness: 0.25,
      mixSpeed: 0,
      wetness: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'cloud',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.16,
      hardness: 0.1,
      roundness: 0.94,
      scatter: 0.08,
      angleJitter: 0.65,
      grainDepth: 0,
      pressureSize: 0.36,
      pressureOpacity: 0.82,
      tiltSize: 0,
    },
  },
  {
    id: 'botanical',
    label: 'Botanical Leaf',
    desc: 'Scattered organic foliage stamp with directional flow',
    badge: 'Stamp',
    settingsPatch: {
      smoothing: 0.36,
      streamline: 0.22,
      taper: 0.5,
      thinness: 0.3,
      mixSpeed: 0,
      wetness: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'leaf',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.44,
      hardness: 0.9,
      roundness: 0.96,
      followStrokeAngle: true,
      nibAngleMode: 'followStroke',
      scatter: 0.28,
      angleJitter: 0.35,
      sizeJitter: 0.3,
      grainDepth: 0,
      pressureSize: 0.62,
      pressureOpacity: 0.25,
    },
  },
  {
    id: 'starburst',
    label: 'Starburst FX',
    desc: 'Luminous 4-point sparkle stamp with radiant scatter',
    badge: 'FX',
    settingsPatch: {
      smoothing: 0.32,
      streamline: 0.18,
      taper: 0.42,
      thinness: 0.25,
      mixSpeed: 0,
      wetness: 0,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'starburst',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.62,
      hardness: 0.88,
      roundness: 1,
      scatter: 0.46,
      angleJitter: 0.45,
      sizeJitter: 0.48,
      opacityJitter: 0.24,
      grainDepth: 0,
      pressureSize: 0.58,
      pressureOpacity: 0.36,
    },
  },
  {
    id: 'grain',
    label: 'Organic Grain',
    desc: 'Expressive spatter droplets & dry paper tooth',
    badge: 'Grain',
    settingsPatch: {
      smoothing: 0.3,
      streamline: 0.18,
      taper: 0.6,
      thinness: 0.32,
      mixSpeed: 0.18,
      wetness: 0.12,
    },
    shaderPatch: {
      enabled: true,
      tipShape: 'spatter',
      proceduralTipId: undefined,
      tipImageDataUrl: undefined,
      spacing: 0.26,
      hardness: 0.78,
      roundness: 0.88,
      scatter: 0.3,
      angleJitter: 0.7,
      sizeJitter: 0.26,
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
