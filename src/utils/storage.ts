import {
  BRUSH_STAMP_PRESETS,
  BrushLibraryCollection,
  BrushLibraryExportPayload,
  BrushSetCollection,
  BrushToolType,
  CanvasBgMode,
  CustomBrushPreset,
  DEFAULT_BLEND_SMOOTHING_CURVE,
  DEFAULT_BRUSH_SHADER_PARAMS,
  FingerPointerConfig,
  FloatingDockAnchor,
  FloatingLayoutConfig,
  FloatingWidgetId,
  GalleryArtworkSummary,
  InterfacePrefs,
  LayerGroupMeta,
  LayerMeta,
  ReferenceImageState,
  SavedLayerGroupRecord,
  SavedLayerRecord,
  SavedProjectRecord,
  SavedReferenceRecord,
  TOOL_DESCRIPTIONS,
  ToolSettings,
  ToolType,
} from '../types/studio';
import { DEFAULT_SWATCHES } from './color';
import {
  DEFAULT_CLASSIC_LIBRARY_ID,
  DEFAULT_STUDIO_LIBRARY_ID,
  buildClassicBrushLibrary,
  buildDefaultBrushLibraries,
  buildStudioBrushLibrary,
} from './brushLibraryPresets';
import { saveUserTexture } from './userBrushStore';

const VALID_SOURCE_KINDS = new Set<NonNullable<CustomBrushPreset['sourceKind']>>([
  'builtin',
  'procedural',
  'userImported',
  'userPhoto',
]);

const ALL_BRUSH_TOOLS: BrushToolType[] = (Object.keys(TOOL_DESCRIPTIONS) as ToolType[]).filter(
  (k): k is BrushToolType => k !== 'blend' && k !== 'eraser' && k !== 'fill'
);

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  );
}

function notifyStorageQuotaExceeded(message: string): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('atelier:storage-quota', { detail: { message } }));
  }
}

function stripInlineTextureBlobsForLocalStorage(
  settings: ToolSettings,
  ownerKey: string
): ToolSettings {
  const sp = settings.shaderParams;
  if (!sp) return settings;
  const hasTipData = typeof sp.tipImageDataUrl === 'string' && sp.tipImageDataUrl.startsWith('data:');
  const hasGrainData =
    typeof sp.grainImageDataUrl === 'string' && sp.grainImageDataUrl.startsWith('data:');
  if (!hasTipData && !hasGrainData) return settings;

  const clonedShader = { ...sp };
  const safeOwner = ownerKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (hasTipData && sp.tipImageDataUrl) {
    void saveUserTexture({
      id: `tip-${safeOwner}`,
      name: sp.tipSourceName || ownerKey,
      kind: 'tip',
      dataUrl: sp.tipImageDataUrl,
      createdAt: Date.now(),
    });
    delete clonedShader.tipImageDataUrl;
  }
  if (hasGrainData && sp.grainImageDataUrl) {
    void saveUserTexture({
      id: `grain-${safeOwner}`,
      name: sp.tipSourceName || ownerKey,
      kind: 'grain',
      dataUrl: sp.grainImageDataUrl,
      createdAt: Date.now(),
    });
    delete clonedShader.grainImageDataUrl;
  }
  return {
    ...settings,
    shaderParams: clonedShader,
  };
}

const DB_NAME = 'atelier-touch-studio-db';
const DB_VERSION = 2;
const STORE_NAME = 'projects';
const BRUSH_ASSETS_STORE = 'brushAssets';
const CURRENT_PROJECT_ID = 'active-artwork';
const ACTIVE_PROJECT_KEY = 'atelier_active_project_id_v1';

const SWATCHES_KEY = 'atelier_custom_swatches_v1';
const RECENT_COLORS_KEY = 'atelier_recent_colors_v1';
const FAVORITE_BRUSHES_KEY = 'atelier_favorite_brushes_v1';
const RECENT_BRUSHES_KEY = 'atelier_recent_brushes_v1';
const TOOL_SETTINGS_KEY = 'atelier_tool_settings_v5';
const FINGER_POINTER_KEY = 'atelier_finger_pointer_v1';
const INTERFACE_PREFS_KEY = 'atelier_interface_prefs_v1';
const SAVED_SIZE_NOTCHES_KEY = 'atelier_size_notches_v1';
const DOCK_TOOL_SLOTS_KEY = 'atelier_dock_tool_slots_v1';
const FLOATING_LAYOUT_KEY = 'atelier_floating_layout_v1';
const BRUSH_LIBRARIES_KEY_LEGACY = 'atelier_brush_libraries_v1';
const BRUSH_LIBRARIES_KEY = 'atelier_brush_libraries_v2';
const ACTIVE_BRUSH_LIBRARY_KEY = 'atelier_active_brush_library_v1';

export const DEFAULT_DOCK_SLOTS: ToolType[] = ['pencil', 'brush', 'pastel', 'eraser', 'blend'];

export const DEFAULT_FLOATING_LAYOUT: FloatingLayoutConfig = {
  layers: { dock: 'bottom-right', x: 0.92, y: 0.91, scale: 1 },
  colors: { dock: 'bottom-left', x: 0.08, y: 0.91, scale: 1 },
  dock: { dock: 'bottom-center', x: 0.5, y: 0.92, scale: 1 },
  assist: { dock: 'right-center', x: 0.93, y: 0.5, scale: 1 },
};

export const RAINBOW_COLORS = [
  '#FF4D4D',
  '#FF9436',
  '#FFD93D',
  '#4CD964',
  '#38BDF8',
  '#6366F1',
  '#D946EF',
];

export const MULTI_COLOR_PRESETS: { id: string; label: string; colors: string[] }[] = [
  { id: 'rainbow', label: 'Rainbow', colors: RAINBOW_COLORS },
  {
    id: 'sunset',
    label: 'Sunset',
    colors: ['#FF4D6D', '#FF8E53', '#FFD166', '#9B5DE5'],
  },
  {
    id: 'ocean',
    label: 'Ocean',
    colors: ['#0EA5E9', '#22D3EE', '#2DD4BF', '#6366F1'],
  },
  {
    id: 'aurora',
    label: 'Aurora',
    colors: ['#34D399', '#22D3EE', '#818CF8', '#F472B6'],
  },
  {
    id: 'pastel',
    label: 'Pastel',
    colors: ['#FDA4AF', '#FDE68A', '#A7F3D0', '#BFDBFE', '#DDD6FE'],
  },
];

const BASE_DEFAULTS = {
  stampStyle: 'classic' as const,
  nozzleSpread: 0.5,
  nozzleMode: 'cone' as const,
  scatterRandomness: 0.25,
  colorRandomness: 0.1,
  multiColorEnabled: false,
  multiColorMode: 'gradient' as const,
  multiColorOrientation: 'horizontal' as const,
  multiColors: RAINBOW_COLORS,
  bristleSpread: 0,
  wetness: 0,
  pigmentMixing: true,
  blendPressureEnabled: true,
  blendPressure: 0.85,
  blendSmoothingCurve: { ...DEFAULT_BLEND_SMOOTHING_CURVE },
  patternPlacement: 'follow' as const,
  patternScale: 1,
  patternAngle: 0,
  ropeStabilization: 0,
  stabilizerMode: 'constant' as const,
};

export const DEFAULT_TOOL_SETTINGS: Record<ToolType, ToolSettings> = {
  pen: {
    ...BASE_DEFAULTS,
    size: 9,
    opacity: 1,
    taper: 0.68,
    thinness: 0.65,
    streamline: 0.35,
    smoothing: 0.55,
    scatterRandomness: 0,
    colorRandomness: 0,
  },
  brush: {
    ...BASE_DEFAULTS,
    size: 26,
    opacity: 1,
    taper: 0.45,
    thinness: 0.35,
    streamline: 0.25,
    smoothing: 0.4,
    scatterRandomness: 0,
    colorRandomness: 0,
    bristleSpread: 0,
    wetness: 0.25,
  },
  pencil: {
    ...BASE_DEFAULTS,
    size: 10,
    opacity: 0.9,
    taper: 0.6,
    thinness: 0.55,
    streamline: 0.15,
    smoothing: 0.25,
    scatterRandomness: 0.35,
    colorRandomness: 0.05,
    bristleSpread: 0,
  },
  crayon: {
    ...BASE_DEFAULTS,
    size: 32,
    opacity: 0.92,
    taper: 0.22,
    thinness: 0.25,
    streamline: 0.15,
    smoothing: 0.2,
    scatterRandomness: 0.45,
    colorRandomness: 0.08,
    bristleSpread: 0,
  },
  charcoal: {
    ...BASE_DEFAULTS,
    size: 36,
    opacity: 0.88,
    taper: 0.35,
    thinness: 0.3,
    streamline: 0.15,
    smoothing: 0.22,
    scatterRandomness: 0.5,
    colorRandomness: 0.06,
    bristleSpread: 0,
  },
  oil: {
    ...BASE_DEFAULTS,
    size: 48,
    opacity: 0.94,
    taper: 0.26,
    thinness: 0.22,
    streamline: 0.25,
    smoothing: 0.35,
    scatterRandomness: 0.18,
    colorRandomness: 0.08,
    bristleSpread: 0.24,
    wetness: 0.72,
  },
  acrylic: {
    ...BASE_DEFAULTS,
    size: 44,
    opacity: 0.98,
    taper: 0.22,
    thinness: 0.2,
    streamline: 0.22,
    smoothing: 0.3,
    scatterRandomness: 0.15,
    colorRandomness: 0.06,
    bristleSpread: 0.28,
    wetness: 0.48,
  },
  airbrush: {
    ...BASE_DEFAULTS,
    size: 140,
    opacity: 0.65,
    taper: 0.2,
    thinness: 0.2,
    streamline: 0.2,
    smoothing: 0.3,
    nozzleSpread: 0.55,
    scatterRandomness: 0.45,
    colorRandomness: 0.05,
    wetness: 0.14,
  },
  hair: {
    ...BASE_DEFAULTS,
    size: 48,
    opacity: 0.92,
    taper: 0.72,
    thinness: 0.55,
    streamline: 0.4,
    smoothing: 0.55,
    scatterRandomness: 0.22,
    colorRandomness: 0.12,
    bristleSpread: 0.46,
  },
  fur: {
    ...BASE_DEFAULTS,
    size: 96,
    opacity: 0.92,
    taper: 0.45,
    thinness: 0.4,
    streamline: 0.18,
    smoothing: 0.22,
    scatterRandomness: 0.55,
    colorRandomness: 0.16,
    bristleSpread: 0.42,
  },
  grass: {
    ...BASE_DEFAULTS,
    size: 112,
    opacity: 0.96,
    taper: 0.6,
    thinness: 0.4,
    streamline: 0.15,
    smoothing: 0.18,
    scatterRandomness: 0.55,
    colorRandomness: 0.22,
  },
  water: {
    ...BASE_DEFAULTS,
    size: 112,
    opacity: 0.72,
    taper: 0.14,
    thinness: 0.12,
    streamline: 0.24,
    smoothing: 0.35,
    scatterRandomness: 0.16,
    colorRandomness: 0.04,
    bristleSpread: 0.12,
    wetness: 0.86,
  },
  light: {
    ...BASE_DEFAULTS,
    size: 76,
    opacity: 0.85,
    taper: 0.45,
    thinness: 0.35,
    streamline: 0.32,
    smoothing: 0.45,
    scatterRandomness: 0.15,
    colorRandomness: 0.08,
  },
  bubbles: {
    ...BASE_DEFAULTS,
    size: 128,
    opacity: 0.88,
    taper: 0.18,
    thinness: 0.2,
    streamline: 0.15,
    smoothing: 0.15,
    scatterRandomness: 0.62,
    colorRandomness: 0.24,
    multiColorMode: 'cycle',
  },
  sparkles: {
    ...BASE_DEFAULTS,
    size: 120,
    opacity: 0.96,
    taper: 0.3,
    thinness: 0.25,
    streamline: 0.15,
    smoothing: 0.15,
    scatterRandomness: 0.68,
    colorRandomness: 0.18,
    multiColorMode: 'cycle',
  },
  stars: {
    ...BASE_DEFAULTS,
    size: 128,
    opacity: 0.95,
    taper: 0.2,
    thinness: 0.2,
    streamline: 0.15,
    smoothing: 0.15,
    scatterRandomness: 0.72,
    colorRandomness: 0.22,
    multiColorMode: 'cycle',
  },
  clouds: {
    ...BASE_DEFAULTS,
    size: 196,
    opacity: 0.74,
    taper: 0.22,
    thinness: 0.15,
    streamline: 0.22,
    smoothing: 0.3,
    scatterRandomness: 0.56,
    colorRandomness: 0.12,
  },
  leaves: {
    ...BASE_DEFAULTS,
    size: 124,
    opacity: 0.95,
    taper: 0.3,
    thinness: 0.25,
    streamline: 0.2,
    smoothing: 0.2,
    scatterRandomness: 0.58,
    colorRandomness: 0.24,
    multiColorMode: 'cycle',
  },
  foliage: {
    ...BASE_DEFAULTS,
    size: 138,
    opacity: 0.95,
    taper: 0.28,
    thinness: 0.22,
    streamline: 0.18,
    smoothing: 0.2,
    scatterRandomness: 0.62,
    colorRandomness: 0.26,
  },
  bark: {
    ...BASE_DEFAULTS,
    size: 126,
    opacity: 0.94,
    taper: 0.18,
    thinness: 0.16,
    streamline: 0.26,
    smoothing: 0.3,
    scatterRandomness: 0.42,
    colorRandomness: 0.16,
  },
  sand: {
    ...BASE_DEFAULTS,
    size: 140,
    opacity: 0.88,
    taper: 0.18,
    thinness: 0.18,
    streamline: 0.15,
    smoothing: 0.2,
    scatterRandomness: 0.72,
    colorRandomness: 0.22,
  },
  snow: {
    ...BASE_DEFAULTS,
    size: 132,
    opacity: 0.92,
    taper: 0.2,
    thinness: 0.2,
    streamline: 0.15,
    smoothing: 0.18,
    scatterRandomness: 0.7,
    colorRandomness: 0.1,
  },
  scales: {
    ...BASE_DEFAULTS,
    size: 118,
    opacity: 0.96,
    taper: 0.26,
    thinness: 0.22,
    streamline: 0.28,
    smoothing: 0.32,
    scatterRandomness: 0.18,
    colorRandomness: 0.16,
  },
  feathers: {
    ...BASE_DEFAULTS,
    size: 130,
    opacity: 0.94,
    taper: 0.45,
    thinness: 0.3,
    streamline: 0.26,
    smoothing: 0.3,
    scatterRandomness: 0.34,
    colorRandomness: 0.14,
  },
  spots: {
    ...BASE_DEFAULTS,
    size: 124,
    opacity: 0.92,
    taper: 0.24,
    thinness: 0.22,
    streamline: 0.18,
    smoothing: 0.2,
    scatterRandomness: 0.54,
    colorRandomness: 0.16,
  },
  wood: {
    ...BASE_DEFAULTS,
    size: 126,
    opacity: 0.92,
    taper: 0.18,
    thinness: 0.18,
    streamline: 0.32,
    smoothing: 0.38,
    scatterRandomness: 0.24,
    colorRandomness: 0.16,
  },
  stone: {
    ...BASE_DEFAULTS,
    size: 128,
    opacity: 0.92,
    taper: 0.16,
    thinness: 0.18,
    streamline: 0.18,
    smoothing: 0.22,
    scatterRandomness: 0.56,
    colorRandomness: 0.2,
  },
  fabric: {
    ...BASE_DEFAULTS,
    size: 120,
    opacity: 0.88,
    taper: 0.14,
    thinness: 0.15,
    streamline: 0.28,
    smoothing: 0.32,
    scatterRandomness: 0.16,
    colorRandomness: 0.1,
  },
  brick: {
    ...BASE_DEFAULTS,
    size: 128,
    opacity: 0.94,
    taper: 0.12,
    thinness: 0.15,
    streamline: 0.34,
    smoothing: 0.38,
    scatterRandomness: 0.18,
    colorRandomness: 0.18,
  },
  metal: {
    ...BASE_DEFAULTS,
    size: 112,
    opacity: 0.94,
    taper: 0.28,
    thinness: 0.24,
    streamline: 0.36,
    smoothing: 0.42,
    scatterRandomness: 0.16,
    colorRandomness: 0.08,
  },
  leather: {
    ...BASE_DEFAULTS,
    size: 126,
    opacity: 0.92,
    taper: 0.18,
    thinness: 0.18,
    streamline: 0.22,
    smoothing: 0.26,
    scatterRandomness: 0.42,
    colorRandomness: 0.16,
  },
  smoke: {
    ...BASE_DEFAULTS,
    size: 184,
    opacity: 0.62,
    taper: 0.26,
    thinness: 0.18,
    streamline: 0.26,
    smoothing: 0.34,
    scatterRandomness: 0.58,
    colorRandomness: 0.1,
  },
  geoShapes: {
    ...BASE_DEFAULTS,
    size: 148,
    opacity: 0.96,
    taper: 0.14,
    thinness: 0.14,
    streamline: 0.24,
    smoothing: 0.28,
    scatterRandomness: 0.1,
    colorRandomness: 0.08,
  },
  outlineShapes: {
    ...BASE_DEFAULTS,
    size: 152,
    opacity: 0.96,
    taper: 0.14,
    thinness: 0.14,
    streamline: 0.24,
    smoothing: 0.28,
    scatterRandomness: 0.1,
    colorRandomness: 0.08,
  },
  hearts: {
    ...BASE_DEFAULTS,
    size: 152,
    opacity: 0.96,
    taper: 0.14,
    thinness: 0.14,
    streamline: 0.22,
    smoothing: 0.26,
    scatterRandomness: 0.12,
    colorRandomness: 0.1,
  },
  arrows: {
    ...BASE_DEFAULTS,
    size: 144,
    opacity: 0.96,
    taper: 0,
    thinness: 0,
    streamline: 0.24,
    smoothing: 0.28,
    scatterRandomness: 0,
    colorRandomness: 0,
  },
  halftone: {
    ...BASE_DEFAULTS,
    size: 148,
    opacity: 0.92,
    taper: 0.16,
    thinness: 0.16,
    streamline: 0.22,
    smoothing: 0.26,
    scatterRandomness: 0.24,
    colorRandomness: 0.12,
    patternPlacement: 'fixed',
  },
  stripes: {
    ...BASE_DEFAULTS,
    size: 138,
    opacity: 0.94,
    taper: 0.14,
    thinness: 0.14,
    streamline: 0.34,
    smoothing: 0.38,
    scatterRandomness: 0.06,
    colorRandomness: 0.06,
  },
  gridPattern: {
    ...BASE_DEFAULTS,
    size: 144,
    opacity: 0.94,
    taper: 0.14,
    thinness: 0.14,
    streamline: 0.3,
    smoothing: 0.34,
    scatterRandomness: 0.06,
    colorRandomness: 0.06,
  },
  hatch: {
    ...BASE_DEFAULTS,
    size: 144,
    opacity: 0.92,
    taper: 0.16,
    thinness: 0.16,
    streamline: 0.28,
    smoothing: 0.32,
    scatterRandomness: 0.08,
    colorRandomness: 0.08,
  },
  tileWork: {
    ...BASE_DEFAULTS,
    size: 160,
    opacity: 0.96,
    taper: 0.08,
    thinness: 0.08,
    streamline: 0.26,
    smoothing: 0.3,
    scatterRandomness: 0.06,
    colorRandomness: 0.06,
  },
  metalPlate: {
    ...BASE_DEFAULTS,
    size: 160,
    opacity: 0.96,
    taper: 0.08,
    thinness: 0.08,
    streamline: 0.26,
    smoothing: 0.3,
    scatterRandomness: 0.06,
    colorRandomness: 0.06,
  },
  quilt: {
    ...BASE_DEFAULTS,
    size: 160,
    opacity: 0.96,
    taper: 0.08,
    thinness: 0.08,
    streamline: 0.26,
    smoothing: 0.3,
    scatterRandomness: 0.06,
    colorRandomness: 0.06,
  },
  chains: {
    ...BASE_DEFAULTS,
    size: 64,
    opacity: 0.98,
    taper: 0.04,
    thinness: 0.04,
    streamline: 0.42,
    smoothing: 0.46,
    scatterRandomness: 0.02,
    colorRandomness: 0.04,
  },
  fencing: {
    ...BASE_DEFAULTS,
    size: 148,
    opacity: 0.96,
    taper: 0.06,
    thinness: 0.06,
    streamline: 0.38,
    smoothing: 0.42,
    scatterRandomness: 0.04,
    colorRandomness: 0.04,
  },
  rope: {
    ...BASE_DEFAULTS,
    size: 56,
    opacity: 0.98,
    taper: 0.05,
    thinness: 0.05,
    streamline: 0.42,
    smoothing: 0.46,
    scatterRandomness: 0.04,
    colorRandomness: 0.05,
  },
  lace: {
    ...BASE_DEFAULTS,
    size: 148,
    opacity: 0.94,
    taper: 0.08,
    thinness: 0.08,
    streamline: 0.28,
    smoothing: 0.32,
    scatterRandomness: 0.04,
    colorRandomness: 0.05,
    patternPlacement: 'flow',
  },
  ink: {
    ...BASE_DEFAULTS,
    size: 18,
    opacity: 1,
    taper: 0.72,
    thinness: 0.72,
    streamline: 0.44,
    smoothing: 0.56,
    scatterRandomness: 0.04,
    colorRandomness: 0,
    wetness: 0.38,
  },
  marker: {
    ...BASE_DEFAULTS,
    size: 42,
    opacity: 0.62,
    taper: 0.14,
    thinness: 0.12,
    streamline: 0.32,
    smoothing: 0.38,
    scatterRandomness: 0.05,
    colorRandomness: 0.04,
    wetness: 0.24,
  },
  pastel: {
    ...BASE_DEFAULTS,
    size: 46,
    opacity: 0.88,
    taper: 0.26,
    thinness: 0.24,
    streamline: 0.18,
    smoothing: 0.24,
    scatterRandomness: 0.48,
    colorRandomness: 0.08,
    bristleSpread: 0.32,
  },
  gouache: {
    ...BASE_DEFAULTS,
    size: 50,
    opacity: 0.98,
    taper: 0.24,
    thinness: 0.22,
    streamline: 0.24,
    smoothing: 0.32,
    scatterRandomness: 0.14,
    colorRandomness: 0.06,
    bristleSpread: 0.44,
    wetness: 0.52,
  },
  paletteKnife: {
    ...BASE_DEFAULTS,
    size: 64,
    opacity: 0.98,
    taper: 0.18,
    thinness: 0.16,
    streamline: 0.28,
    smoothing: 0.34,
    scatterRandomness: 0.22,
    colorRandomness: 0.1,
    bristleSpread: 0.35,
    wetness: 0.72,
  },
  waterSurface: {
    ...BASE_DEFAULTS,
    size: 126,
    opacity: 0.84,
    taper: 0.22,
    thinness: 0.18,
    streamline: 0.26,
    smoothing: 0.32,
    scatterRandomness: 0.46,
    colorRandomness: 0.14,
    wetness: 0.85,
  },
  flowers: {
    ...BASE_DEFAULTS,
    size: 122,
    opacity: 0.96,
    taper: 0.22,
    thinness: 0.2,
    streamline: 0.18,
    smoothing: 0.22,
    scatterRandomness: 0.56,
    colorRandomness: 0.22,
    multiColorMode: 'cycle',
  },
  rain: {
    ...BASE_DEFAULTS,
    size: 136,
    opacity: 0.82,
    taper: 0.2,
    thinness: 0.2,
    streamline: 0.16,
    smoothing: 0.2,
    scatterRandomness: 0.65,
    colorRandomness: 0.08,
  },
  skin: {
    ...BASE_DEFAULTS,
    size: 112,
    opacity: 0.54,
    taper: 0.2,
    thinness: 0.18,
    streamline: 0.18,
    smoothing: 0.24,
    scatterRandomness: 0.68,
    colorRandomness: 0.18,
  },
  ribbons: {
    ...BASE_DEFAULTS,
    size: 52,
    opacity: 0.95,
    taper: 0.22,
    thinness: 0.2,
    streamline: 0.46,
    smoothing: 0.52,
    scatterRandomness: 0.04,
    colorRandomness: 0.06,
  },
  speechBubble: {
    ...BASE_DEFAULTS,
    size: 144,
    opacity: 0.98,
    taper: 0,
    thinness: 0,
    streamline: 0.2,
    smoothing: 0.2,
    scatterRandomness: 0,
    colorRandomness: 0,
  },
  fire: {
    ...BASE_DEFAULTS,
    size: 120,
    opacity: 0.92,
    taper: 0.34,
    thinness: 0.28,
    streamline: 0.22,
    smoothing: 0.26,
    scatterRandomness: 0.54,
    colorRandomness: 0.16,
  },
  bokeh: {
    ...BASE_DEFAULTS,
    size: 132,
    opacity: 0.78,
    taper: 0.18,
    thinness: 0.16,
    streamline: 0.16,
    smoothing: 0.18,
    scatterRandomness: 0.7,
    colorRandomness: 0.22,
    multiColorMode: 'cycle',
  },
  splatter: {
    ...BASE_DEFAULTS,
    size: 128,
    opacity: 0.92,
    taper: 0.24,
    thinness: 0.2,
    streamline: 0.14,
    smoothing: 0.16,
    scatterRandomness: 0.74,
    colorRandomness: 0.16,
  },
  blend: {
    ...BASE_DEFAULTS,
    size: 64,
    opacity: 0.74,
    taper: 0.2,
    thinness: 0.15,
    streamline: 0.2,
    smoothing: 0.2,
    scatterRandomness: 0,
    colorRandomness: 0,
    blendModeType: 'smudge',
    blendPressureEnabled: true,
    blendPressure: 0.85,
    blendSmoothingCurve: { ...DEFAULT_BLEND_SMOOTHING_CURVE },
  },
  eraser: {
    ...BASE_DEFAULTS,
    size: 46,
    opacity: 1,
    taper: 0.2,
    thinness: 0.2,
    streamline: 0.15,
    smoothing: 0.25,
    scatterRandomness: 0,
    colorRandomness: 0,
    eraserStyle: 'hard',
  },
  fill: {
    ...BASE_DEFAULTS,
    size: 24,
    opacity: 1,
    taper: 0,
    thinness: 0,
    streamline: 0,
    smoothing: 0,
    scatterRandomness: 0,
    colorRandomness: 0,
    fillTolerance: 38,
  },
};

export const DEFAULT_FINGER_POINTER: FingerPointerConfig = {
  enabled: false,
  offsetX: 0,
  offsetY: -64,
};

export const DEFAULT_INTERFACE_PREFS: InterfacePrefs = {
  rightHandInterface: false,
  showBrushCursor: true,
  autoHideWhileDrawing: true,
  sidebarYOffset: 0,
  modifyAction: 'quickmenu',
  rotateWithPinch: true,
  twoFingerUndo: true,
  threeFingerRedo: true,
  rapidUndoRedoHold: true,
  threeFingerScrubClear: true,
  threeFingerSwipeCopyPaste: true,
  fourFingerFullscreen: true,
  quickPinchFit: true,
  touchHoldAction: 'eyedropper',
  touchHoldDelayMs: 420,
  singleTouchCompanion: false,
  colorNotifications: false,
  colorCardsView: false,
  feedbackSounds: false,
  spokenFeedback: false,
  globalStabilization: 0,
  globalMotionFiltering: 0,
  hoverBrushPreview: true,
  highContrastCursor: false,
  textScale: 'default',
  highContrastUI: false,
  reduceMotion: false,
  // Samsung S Pen defaults (calibrated for natural paper feel on Galaxy S Ultra / Note / Fold / Tab S)
  sPenOnlyMode: 'off',
  sPenPressureEnabled: true,
  sPenPressureOpacity: 0.14,
  sPenPressureCurve: { x1: 0.14, y1: 0.44, x2: 0.44, y2: 0.9 },
  sPenTiltEnabled: true,
  sPenTiltStrength: 0.72,
  sPenAzimuthEnabled: true,
  sPenHoverPreview: true,
  sPenHoverColorPreview: true,
  sPenButtonAction: 'hold-eraser',
  sPenDoublePressAction: 'quickmenu',
  sPenHaptics: true,
  workspaceLayoutMode: 'auto',
  desktopStudioRail: true,
  uiScales: { topbar: 1, sliders: 1, steady: 1 },
};

export function getActiveArtworkId(): string {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY) || CURRENT_PROJECT_ID;
  } catch {
    return CURRENT_PROJECT_ID;
  }
}

export function setActiveArtworkId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
  } catch {
    // Ignore storage errors
  }
}

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (cachedDbPromise) {
    return cachedDbPromise;
  }
  cachedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      cachedDbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BRUSH_ASSETS_STORE)) {
        db.createObjectStore(BRUSH_ASSETS_STORE, { keyPath: 'brushId' });
      }
    };
    request.onblocked = () => {
      cachedDbPromise = null;
      reject(new Error('IndexedDB upgrade blocked'));
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        cachedDbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        cachedDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      cachedDbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });
  return cachedDbPromise;
}

export interface BrushAssetRecord {
  brushId: string;
  tipImageDataUrl?: string;
  grainImageDataUrl?: string;
  dualTipImageDataUrl?: string;
  updatedAt: number;
}

export async function saveBrushAssetsToIDB(
  entries: Array<Omit<BrushAssetRecord, 'updatedAt'> & { updatedAt?: number }>
): Promise<void> {
  const validEntries = entries.filter(
    (entry) =>
      Boolean(entry.brushId) &&
      (entry.tipImageDataUrl !== undefined ||
        entry.grainImageDataUrl !== undefined ||
        entry.dualTipImageDataUrl !== undefined)
  );
  if (validEntries.length === 0) return;

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BRUSH_ASSETS_STORE, 'readwrite');
      const store = tx.objectStore(BRUSH_ASSETS_STORE);
      const now = Date.now();

      for (const entry of validEntries) {
        const getReq = store.get(entry.brushId);
        getReq.onsuccess = () => {
          const existing = getReq.result as BrushAssetRecord | undefined;
          const merged: BrushAssetRecord = {
            brushId: entry.brushId,
            tipImageDataUrl:
              entry.tipImageDataUrl !== undefined
                ? entry.tipImageDataUrl
                : existing?.tipImageDataUrl,
            grainImageDataUrl:
              entry.grainImageDataUrl !== undefined
                ? entry.grainImageDataUrl
                : existing?.grainImageDataUrl,
            dualTipImageDataUrl:
              entry.dualTipImageDataUrl !== undefined
                ? entry.dualTipImageDataUrl
                : existing?.dualTipImageDataUrl,
            updatedAt: entry.updatedAt ?? now,
          };
          store.put(merged);
        };
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save brush assets'));
      tx.onabort = () => reject(tx.error ?? new Error('Brush assets transaction aborted'));
    });
  } catch (err) {
    console.warn('[storage] Failed to persist brush assets to IndexedDB:', err);
  }
}

export async function hydrateBrushLibrariesFromIDB(
  libraries: BrushLibraryCollection[]
): Promise<BrushLibraryCollection[]> {
  if (libraries.length === 0) return libraries;

  try {
    const db = await openDB();
    const records = await new Promise<BrushAssetRecord[]>((resolve, reject) => {
      const tx = db.transaction(BRUSH_ASSETS_STORE, 'readonly');
      const store = tx.objectStore(BRUSH_ASSETS_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as BrushAssetRecord[] | undefined) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to load brush assets'));
    });
    if (records.length === 0) return libraries;

    const assetMap = new Map<string, BrushAssetRecord>();
    for (const rec of records) {
      if (rec?.brushId) assetMap.set(rec.brushId, rec);
    }

    let anyChanged = false;
    const nextLibraries = libraries.map((lib) => {
      let libChanged = false;
      const nextCustom: Record<string, CustomBrushPreset> = {};
      for (const [cid, preset] of Object.entries(lib.customBrushes)) {
        const asset = assetMap.get(cid);
        const sp = preset.settings.shaderParams;
        if (asset && sp) {
          const fillTip =
            !sp.tipImageDataUrl && typeof asset.tipImageDataUrl === 'string' && asset.tipImageDataUrl.length > 0;
          const fillGrain =
            !sp.grainImageDataUrl &&
            typeof asset.grainImageDataUrl === 'string' &&
            asset.grainImageDataUrl.length > 0;
          const fillDualTip =
            !sp.dualTipImageDataUrl &&
            typeof asset.dualTipImageDataUrl === 'string' &&
            asset.dualTipImageDataUrl.length > 0;
          if (fillTip || fillGrain || fillDualTip) {
            libChanged = true;
            anyChanged = true;
            nextCustom[cid] = {
              ...preset,
              settings: {
                ...preset.settings,
                shaderParams: {
                  ...sp,
                  ...(fillTip ? { tipImageDataUrl: asset.tipImageDataUrl } : {}),
                  ...(fillGrain ? { grainImageDataUrl: asset.grainImageDataUrl } : {}),
                  ...(fillDualTip ? { dualTipImageDataUrl: asset.dualTipImageDataUrl } : {}),
                },
              },
            };
            continue;
          }
        }
        nextCustom[cid] = preset;
      }
      return libChanged ? { ...lib, customBrushes: nextCustom } : lib;
    });

    return anyChanged ? nextLibraries : libraries;
  } catch (err) {
    console.warn('[storage] Failed to hydrate brush assets from IndexedDB:', err);
    return libraries;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas serialization failed'));
    }, 'image/png');
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read blob'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Blob read error'));
    reader.readAsDataURL(blob);
  });
}

export interface IncrementalSaveCache {
  layerBlobs: Map<string, Blob>;
  dirtyLayerIds: Set<string>;
  groupMaskBlobs?: Map<string, Blob>;
  dirtyGroupMaskIds?: Set<string>;
  refDataUrl?: string;
  refBlob?: Blob;
}

export async function saveProjectToIndexedDB(
  width: number,
  height: number,
  background: CanvasBgMode,
  activeLayerId: string,
  layers: LayerMeta[],
  layerCanvases: Map<string, HTMLCanvasElement>,
  reference?: ReferenceImageState | null,
  projectId?: string,
  title?: string,
  thumbnailDataUrl?: string,
  paperTexture?: import('../types/studio').PaperTextureMode,
  saveCache?: IncrementalSaveCache,
  layerGroups?: LayerGroupMeta[],
  groupMaskCanvases?: Map<string, HTMLCanvasElement>,
  paperTextureStrength?: number
): Promise<number> {
  const targetId = projectId || getActiveArtworkId();
  const layerRecords: SavedLayerRecord[] = [];
  let encodedCount = 0;

  // Encode only dirty/uncached layers sequentially with event-loop yields so high-res
  // PNG compression never locks the main thread or starves painting frames.
  for (const meta of layers) {
    const cachedBlob = saveCache?.layerBlobs.get(meta.id);
    const isDirty = !saveCache || !cachedBlob || saveCache.dirtyLayerIds.has(meta.id);

    let blob: Blob;
    if (meta.kind === 'adjustment') {
      // Adjustment layers are purely parametric shaders — no full-res raster PNG needed
      blob = cachedBlob ?? new Blob([], { type: 'image/png' });
    } else if (!isDirty && cachedBlob) {
      blob = cachedBlob;
    } else {
      if (encodedCount > 0) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
      const canvas = layerCanvases.get(meta.id);
      if (canvas) {
        blob = await canvasToBlob(canvas);
      } else {
        const empty = document.createElement('canvas');
        empty.width = width;
        empty.height = height;
        blob = await canvasToBlob(empty);
        empty.width = 0;
        empty.height = 0;
      }
      if (saveCache) {
        saveCache.layerBlobs.set(meta.id, blob);
        saveCache.dirtyLayerIds.delete(meta.id);
      }
      encodedCount++;
    }

    layerRecords.push({
      id: meta.id,
      name: meta.name,
      visible: meta.visible,
      opacity: meta.opacity,
      blendMode: meta.blendMode,
      alphaLock: meta.alphaLock,
      clipped: meta.clipped ?? false,
      kind: meta.kind ?? 'raster',
      adjustment: meta.adjustment,
      vectorStrokes: meta.kind === 'vector' ? meta.vectorStrokes ?? [] : undefined,
      groupId: meta.groupId ?? null,
      blob,
    });
  }

  const savedGroups: SavedLayerGroupRecord[] = [];
  if (layerGroups && layerGroups.length > 0) {
    if (saveCache && !saveCache.groupMaskBlobs) {
      saveCache.groupMaskBlobs = new Map();
    }
    for (const grp of layerGroups) {
      let maskBlob: Blob | null = null;
      const maskCanvas = groupMaskCanvases?.get(grp.id);
      if (grp.maskEnabled && maskCanvas) {
        const cachedMask = saveCache?.groupMaskBlobs?.get(grp.id);
        const maskDirty =
          !saveCache || !cachedMask || Boolean(saveCache.dirtyGroupMaskIds?.has(grp.id));
        if (!maskDirty && cachedMask) {
          maskBlob = cachedMask;
        } else {
          maskBlob = await canvasToBlob(maskCanvas);
          if (saveCache) {
            saveCache.groupMaskBlobs?.set(grp.id, maskBlob);
            saveCache.dirtyGroupMaskIds?.delete(grp.id);
          }
        }
      } else if (saveCache) {
        saveCache.groupMaskBlobs?.delete(grp.id);
        saveCache.dirtyGroupMaskIds?.delete(grp.id);
      }
      savedGroups.push({
        id: grp.id,
        name: grp.name,
        visible: grp.visible,
        opacity: grp.opacity,
        blendMode: grp.blendMode,
        collapsed: grp.collapsed,
        maskEnabled: grp.maskEnabled,
        maskInverted: grp.maskInverted ?? false,
        maskBlob,
      });
    }
  }

  // Prune cached blobs for layers and groups that no longer exist
  if (saveCache) {
    const activeIds = new Set(layers.map((l) => l.id));
    for (const cachedId of Array.from(saveCache.layerBlobs.keys())) {
      if (!activeIds.has(cachedId)) {
        saveCache.layerBlobs.delete(cachedId);
        saveCache.dirtyLayerIds.delete(cachedId);
      }
    }
    if (saveCache.groupMaskBlobs) {
      const activeGroupIds = new Set((layerGroups ?? []).map((g) => g.id));
      for (const cachedGid of Array.from(saveCache.groupMaskBlobs.keys())) {
        if (!activeGroupIds.has(cachedGid)) {
          saveCache.groupMaskBlobs.delete(cachedGid);
          saveCache.dirtyGroupMaskIds?.delete(cachedGid);
        }
      }
    }
  }

  let savedReference: SavedReferenceRecord | null = null;
  if (reference && reference.dataUrl) {
    try {
      let refBlob: Blob;
      if (saveCache && saveCache.refDataUrl === reference.dataUrl && saveCache.refBlob) {
        refBlob = saveCache.refBlob;
      } else {
        refBlob = await dataUrlToBlob(reference.dataUrl);
        if (saveCache) {
          saveCache.refDataUrl = reference.dataUrl;
          saveCache.refBlob = refBlob;
        }
      }
      savedReference = {
        id: reference.id,
        name: reference.name,
        blob: refBlob,
        naturalWidth: reference.naturalWidth,
        naturalHeight: reference.naturalHeight,
        visible: reference.visible,
        mode: reference.mode,
        placement: reference.placement,
        opacity: reference.opacity,
        x: reference.x,
        y: reference.y,
        scale: reference.scale,
        rotation: reference.rotation,
        flipX: reference.flipX,
        grayscale: reference.grayscale,
        locked: reference.locked,
      };
    } catch {
      savedReference = null;
    }
  } else if (saveCache) {
    saveCache.refDataUrl = undefined;
    saveCache.refBlob = undefined;
  }

  const updatedAt = Date.now();
  const record: SavedProjectRecord = {
    id: targetId,
    title: title || 'Untitled Artwork',
    width,
    height,
    background,
    paperTexture: paperTexture ?? 'smooth',
    paperTextureStrength: paperTextureStrength ?? 0.75,
    activeLayerId,
    layers: layerRecords,
    layerGroups: savedGroups.length > 0 ? savedGroups : undefined,
    reference: savedReference,
    thumbnailDataUrl,
    updatedAt,
  };

  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(updatedAt);
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
  });
}

export async function loadProjectFromIndexedDB(
  projectId?: string
): Promise<SavedProjectRecord | null> {
  const targetId = projectId || getActiveArtworkId();
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(targetId);
      req.onsuccess = () => resolve((req.result as SavedProjectRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export async function listGalleryArtworks(): Promise<GalleryArtworkSummary[]> {
  try {
    const db = await openDB();
    const records = await new Promise<SavedProjectRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as SavedProjectRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    const now = Date.now();
    const expiredIds: string[] = [];
    const active: GalleryArtworkSummary[] = [];

    for (const r of records) {
      if (r.deletedAt && now - r.deletedAt > TRASH_RETENTION_MS) {
        expiredIds.push(r.id);
        continue;
      }
      active.push({
        id: r.id,
        title: r.title || (r.id === CURRENT_PROJECT_ID ? 'Untitled Artwork' : 'Artwork'),
        width: r.width,
        height: r.height,
        layerCount: r.layers?.length ?? 1,
        hasVectorLayers: Boolean(r.layers?.some((l) => l.kind === 'vector')),
        hasAdjustmentLayers: Boolean(r.layers?.some((l) => l.kind === 'adjustment')),
        updatedAt: r.updatedAt || now,
        deletedAt: r.deletedAt ?? null,
        thumbnailDataUrl: r.thumbnailDataUrl,
      });
    }

    if (expiredIds.length > 0) {
      void Promise.all(expiredIds.map((id) => deleteProjectFromIndexedDB(id).catch(() => undefined)));
    }

    return active.sort((a, b) => (b.deletedAt ?? b.updatedAt) - (a.deletedAt ?? a.updatedAt));
  } catch {
    return [];
  }
}

export async function trashProjectInIndexedDB(projectId: string): Promise<void> {
  const existing = await loadProjectFromIndexedDB(projectId);
  if (!existing) return;
  const updated: SavedProjectRecord = {
    ...existing,
    deletedAt: Date.now(),
  };
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to move artwork to Recently Deleted'));
  });
}

export async function restoreProjectFromTrashInIndexedDB(projectId: string): Promise<void> {
  const existing = await loadProjectFromIndexedDB(projectId);
  if (!existing) return;
  const updated: SavedProjectRecord = {
    ...existing,
    deletedAt: null,
    updatedAt: Date.now(),
  };
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to restore artwork'));
  });
}

export async function emptyTrashInIndexedDB(): Promise<void> {
  const all = await listGalleryArtworks();
  const trashed = all.filter((a) => Boolean(a.deletedAt));
  if (trashed.length === 0) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const item of trashed) {
      store.delete(item.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to empty Recently Deleted'));
  });
}

export async function deleteProjectFromIndexedDB(projectId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(projectId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete artwork'));
  });
}

export async function duplicateProjectInIndexedDB(
  sourceId: string,
  newId: string
): Promise<SavedProjectRecord | null> {
  const source = await loadProjectFromIndexedDB(sourceId);
  if (!source) return null;
  const copy: SavedProjectRecord = {
    ...source,
    id: newId,
    title: `${source.title || 'Untitled Artwork'} Copy`,
    updatedAt: Date.now(),
  };
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(copy);
    tx.oncomplete = () => resolve(copy);
    tx.onerror = () => reject(tx.error ?? new Error('Failed to duplicate artwork'));
  });
}

export async function renameProjectInIndexedDB(
  projectId: string,
  newTitle: string
): Promise<void> {
  const existing = await loadProjectFromIndexedDB(projectId);
  if (!existing) return;
  const updated: SavedProjectRecord = {
    ...existing,
    title: newTitle.trim() || 'Untitled Artwork',
  };
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to rename artwork'));
  });
}

export async function drawBlobToCanvas(blob: Blob, canvas: HTMLCanvasElement): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return;
  }

  const url = URL.createObjectURL(blob);
  try {
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve();
      };
      img.onerror = () => reject(new Error('Image load error'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function loadSavedSwatches(): string[] {
  try {
    const raw = localStorage.getItem(SWATCHES_KEY);
    if (!raw) return DEFAULT_SWATCHES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((c) => typeof c === 'string')) {
      return parsed;
    }
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_SWATCHES;
}

export function saveCustomSwatches(swatches: string[]): void {
  try {
    localStorage.setItem(SWATCHES_KEY, JSON.stringify(swatches));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRecentColors(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_COLORS_KEY);
    if (!raw) return ['#141418', '#E85D3F', '#3898E8', '#22A86B', '#F4C430'];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string').slice(0, 8);
    }
  } catch {
    // Ignore
  }
  return ['#141418', '#E85D3F', '#3898E8', '#22A86B', '#F4C430'];
}

export function saveRecentColors(colors: string[]): void {
  try {
    localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(colors.slice(0, 8)));
  } catch {
    // Ignore
  }
}

export function loadFavoriteBrushes(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_BRUSHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    // Ignore
  }
  return [];
}

export function saveFavoriteBrushes(brushes: string[]): void {
  try {
    localStorage.setItem(FAVORITE_BRUSHES_KEY, JSON.stringify(brushes));
  } catch {
    // Ignore
  }
}

export function loadRecentBrushes(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_BRUSHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string').slice(0, 8);
    }
  } catch {
    // Ignore
  }
  return [];
}

export function saveRecentBrushes(brushes: string[]): void {
  try {
    localStorage.setItem(RECENT_BRUSHES_KEY, JSON.stringify(brushes.slice(0, 8)));
  } catch {
    // Ignore
  }
}


export function createDefaultToolSettings(): Record<ToolType, ToolSettings> {
  const out = {} as Record<ToolType, ToolSettings>;
  const allKeys = Object.keys(DEFAULT_TOOL_SETTINGS) as ToolType[];
  for (const key of allKeys) {
    const def = DEFAULT_TOOL_SETTINGS[key];
    out[key] = {
      ...def,
      multiColors: [...def.multiColors],
      blendSmoothingCurve: {
        ...DEFAULT_BLEND_SMOOTHING_CURVE,
        ...(def.blendSmoothingCurve ?? {}),
      },
    };
  }
  return out;
}

export function loadToolSettings(): Record<ToolType, ToolSettings> {
  const allKeys = Object.keys(DEFAULT_TOOL_SETTINGS) as ToolType[];
  try {
    const raw = localStorage.getItem(TOOL_SETTINGS_KEY);
    if (!raw) {
      const fresh = createDefaultToolSettings();
      saveToolSettings(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw);
    const out = {} as Record<ToolType, ToolSettings>;
    for (const key of allKeys) {
      const def = DEFAULT_TOOL_SETTINGS[key];
      const rawEntry = parsed?.[key] && typeof parsed[key] === 'object' ? parsed[key] : {};
      const merged: ToolSettings = {
        ...def,
        ...rawEntry,
        blendSmoothingCurve: {
          ...DEFAULT_BLEND_SMOOTHING_CURVE,
          ...(def.blendSmoothingCurve ?? {}),
          ...(rawEntry.blendSmoothingCurve && typeof rawEntry.blendSmoothingCurve === 'object'
            ? rawEntry.blendSmoothingCurve
            : {}),
        },
        ...(def.shaderParams || rawEntry.shaderParams
          ? {
              shaderParams: {
                ...DEFAULT_BRUSH_SHADER_PARAMS,
                ...(def.shaderParams ?? {}),
                ...(rawEntry.shaderParams && typeof rawEntry.shaderParams === 'object'
                  ? rawEntry.shaderParams
                  : {}),
              },
            }
          : {}),
      };
      if (!Array.isArray(merged.multiColors) || merged.multiColors.length < 2) {
        merged.multiColors = [...RAINBOW_COLORS];
      }
      if (key in BRUSH_STAMP_PRESETS) {
        const validStamps = BRUSH_STAMP_PRESETS[key as BrushToolType];
        if (!validStamps.some((s) => s.id === merged.stampStyle)) {
          merged.stampStyle = validStamps[0]?.id ?? 'classic';
        }
      }
      out[key] = merged;
    }
    return out;
  } catch {
    return createDefaultToolSettings();
  }
}

export function saveToolSettings(settings: Record<ToolType, ToolSettings>): void {
  try {
    const compact = {} as Record<ToolType, ToolSettings>;
    for (const key of Object.keys(settings) as ToolType[]) {
      compact[key] = stripInlineTextureBlobsForLocalStorage(settings[key], `tool-${key}`);
    }
    localStorage.setItem(TOOL_SETTINGS_KEY, JSON.stringify(compact));
  } catch (err) {
    if (isQuotaError(err)) {
      notifyStorageQuotaExceeded('Browser storage is full — some brush settings could not be saved.');
    }
  }
}

export function loadFingerPointer(): FingerPointerConfig {
  try {
    const raw = localStorage.getItem(FINGER_POINTER_KEY);
    if (!raw) return { ...DEFAULT_FINGER_POINTER };
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed?.enabled),
      offsetX: typeof parsed?.offsetX === 'number' ? parsed.offsetX : 0,
      offsetY: typeof parsed?.offsetY === 'number' ? parsed.offsetY : -64,
    };
  } catch {
    return { ...DEFAULT_FINGER_POINTER };
  }
}

export function saveFingerPointer(config: FingerPointerConfig): void {
  try {
    localStorage.setItem(FINGER_POINTER_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

export function loadInterfacePrefs(): InterfacePrefs {
  try {
    const raw = localStorage.getItem(INTERFACE_PREFS_KEY);
    if (!raw) return { ...DEFAULT_INTERFACE_PREFS };
    const parsed = JSON.parse(raw);
    const merged: InterfacePrefs = {
      ...DEFAULT_INTERFACE_PREFS,
      ...(parsed && typeof parsed === 'object' ? parsed : {}),
    };
    const rawScales = parsed && typeof parsed === 'object' ? parsed.uiScales : null;
    merged.uiScales = {
      topbar: Number.isFinite(rawScales?.topbar) ? Math.min(1.65, Math.max(0.75, Number(rawScales.topbar))) : 1,
      sliders: Number.isFinite(rawScales?.sliders) ? Math.min(1.65, Math.max(0.75, Number(rawScales.sliders))) : 1,
      steady: Number.isFinite(rawScales?.steady) ? Math.min(1.65, Math.max(0.75, Number(rawScales.steady))) : 1,
    };
    // Upgrade untouched legacy stiff 1:1 linear default to Natural Paper calibration
    const c = merged.sPenPressureCurve;
    if (
      c &&
      Math.abs(c.x1 - 0.28) < 0.005 &&
      Math.abs(c.y1 - 0.28) < 0.005 &&
      Math.abs(c.x2 - 0.72) < 0.005 &&
      Math.abs(c.y2 - 0.72) < 0.005
    ) {
      merged.sPenPressureCurve = { ...DEFAULT_INTERFACE_PREFS.sPenPressureCurve };
      if (Math.abs((merged.sPenPressureOpacity ?? 0) - 0.28) < 0.01) {
        merged.sPenPressureOpacity = DEFAULT_INTERFACE_PREFS.sPenPressureOpacity;
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_INTERFACE_PREFS };
  }
}

export function saveInterfacePrefs(prefs: InterfacePrefs): void {
  try {
    localStorage.setItem(INTERFACE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedSizeNotches(): number[] {
  try {
    const raw = localStorage.getItem(SAVED_SIZE_NOTCHES_KEY);
    if (!raw) return [6, 24, 80];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0.5 && n <= 500)
        .sort((a, b) => a - b)
        .slice(0, 4);
    }
  } catch {
    // Ignore storage errors
  }
  return [6, 24, 80];
}

export function saveSavedSizeNotches(notches: number[]): void {
  try {
    const clean = Array.from(new Set(notches))
      .filter((n) => Number.isFinite(n) && n >= 0.5 && n <= 500)
      .sort((a, b) => a - b)
      .slice(0, 4);
    localStorage.setItem(SAVED_SIZE_NOTCHES_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage errors
  }
}

export function loadDockToolSlots(): ToolType[] {
  const activeValidTools: ToolType[] = [...ALL_BRUSH_TOOLS, 'blend', 'eraser', 'fill'];
  const fallbackPool: ToolType[] = [...DEFAULT_DOCK_SLOTS, ...activeValidTools];
  try {
    const raw = localStorage.getItem(DOCK_TOOL_SLOTS_KEY);
    if (!raw) return [...DEFAULT_DOCK_SLOTS];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 5) {
      const validKeys = new Set<string>(activeValidTools);
      const seen = new Set<ToolType>();
      const clean: ToolType[] = [];
      for (let idx = 0; idx < 5; idx++) {
        const rawItem = parsed[idx];
        let candidate: ToolType =
          typeof rawItem === 'string' && validKeys.has(rawItem)
            ? (rawItem as ToolType)
            : DEFAULT_DOCK_SLOTS[idx];
        if (seen.has(candidate)) {
          const replacement = fallbackPool.find((t) => !seen.has(t));
          if (replacement) candidate = replacement;
        }
        seen.add(candidate);
        clean.push(candidate);
      }
      return clean;
    }
  } catch {
    // Ignore storage errors
  }
  return [...DEFAULT_DOCK_SLOTS];
}

export function saveDockToolSlots(slots: ToolType[]): void {
  try {
    localStorage.setItem(DOCK_TOOL_SLOTS_KEY, JSON.stringify(slots.slice(0, 5)));
  } catch {
    // Ignore storage errors
  }
}

const VALID_DOCK_ANCHORS = new Set<FloatingDockAnchor>([
  'top-left',
  'top-center',
  'top-right',
  'left-center',
  'right-center',
  'bottom-left',
  'bottom-center',
  'bottom-right',
  'free',
]);

export function loadFloatingLayout(): FloatingLayoutConfig {
  try {
    const raw = localStorage.getItem(FLOATING_LAYOUT_KEY);
    if (!raw) {
      return {
        layers: { ...DEFAULT_FLOATING_LAYOUT.layers },
        colors: { ...DEFAULT_FLOATING_LAYOUT.colors },
        dock: { ...DEFAULT_FLOATING_LAYOUT.dock },
        assist: { ...DEFAULT_FLOATING_LAYOUT.assist },
      };
    }
    const parsed = JSON.parse(raw);
    const out: FloatingLayoutConfig = {
      layers: { ...DEFAULT_FLOATING_LAYOUT.layers },
      colors: { ...DEFAULT_FLOATING_LAYOUT.colors },
      dock: { ...DEFAULT_FLOATING_LAYOUT.dock },
      assist: { ...DEFAULT_FLOATING_LAYOUT.assist },
    };
    const ids: FloatingWidgetId[] = ['layers', 'colors', 'dock', 'assist'];
    for (const id of ids) {
      const entry = parsed?.[id];
      if (!entry || typeof entry !== 'object') continue;
      const dock: FloatingDockAnchor = VALID_DOCK_ANCHORS.has(entry.dock)
        ? entry.dock
        : DEFAULT_FLOATING_LAYOUT[id].dock;
      const x =
        typeof entry.x === 'number' && Number.isFinite(entry.x)
          ? Math.min(0.96, Math.max(0.04, entry.x))
          : DEFAULT_FLOATING_LAYOUT[id].x;
      const y =
        typeof entry.y === 'number' && Number.isFinite(entry.y)
          ? Math.min(0.95, Math.max(0.05, entry.y))
          : DEFAULT_FLOATING_LAYOUT[id].y;
      const scale =
        typeof entry.scale === 'number' && Number.isFinite(entry.scale)
          ? Math.min(1.65, Math.max(0.75, entry.scale))
          : 1;
      out[id] = { dock, x, y, scale };
    }
    return out;
  } catch {
    return {
      layers: { ...DEFAULT_FLOATING_LAYOUT.layers },
      colors: { ...DEFAULT_FLOATING_LAYOUT.colors },
      dock: { ...DEFAULT_FLOATING_LAYOUT.dock },
      assist: { ...DEFAULT_FLOATING_LAYOUT.assist },
    };
  }
}

export function saveFloatingLayout(layout: FloatingLayoutConfig): void {
  try {
    localStorage.setItem(FLOATING_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage errors
  }
}

export const DEFAULT_BRUSH_LIBRARY_ID = DEFAULT_STUDIO_LIBRARY_ID;
export { DEFAULT_CLASSIC_LIBRARY_ID };

export function createDefaultBrushSets(): BrushSetCollection[] {
  return buildStudioBrushLibrary(DEFAULT_TOOL_SETTINGS).sets;
}

export function createDefaultBrushLibrary(): BrushLibraryCollection {
  return buildStudioBrushLibrary(DEFAULT_TOOL_SETTINGS);
}

export function createDefaultClassicLibrary(): BrushLibraryCollection {
  return buildClassicBrushLibrary(DEFAULT_TOOL_SETTINGS);
}

export function createDefaultBrushLibraries(): BrushLibraryCollection[] {
  return buildDefaultBrushLibraries(DEFAULT_TOOL_SETTINGS);
}

export function sanitizeToolSettingsForBrush(
  baseTool: BrushToolType,
  raw: Partial<ToolSettings> | undefined
): ToolSettings {
  const base = DEFAULT_TOOL_SETTINGS[baseTool] ?? DEFAULT_TOOL_SETTINGS.brush;
  const rawObj = raw && typeof raw === 'object' ? raw : {};
  const merged: ToolSettings = {
    ...base,
    ...rawObj,
    blendSmoothingCurve: {
      ...DEFAULT_BLEND_SMOOTHING_CURVE,
      ...(base.blendSmoothingCurve ?? {}),
      ...(rawObj.blendSmoothingCurve && typeof rawObj.blendSmoothingCurve === 'object'
        ? rawObj.blendSmoothingCurve
        : {}),
    },
    ...(base.shaderParams || rawObj.shaderParams
      ? {
          shaderParams: {
            ...DEFAULT_BRUSH_SHADER_PARAMS,
            ...(base.shaderParams ?? {}),
            ...(rawObj.shaderParams && typeof rawObj.shaderParams === 'object'
              ? rawObj.shaderParams
              : {}),
          },
        }
      : {}),
  };
  if (!Array.isArray(merged.multiColors) || merged.multiColors.length < 2) {
    merged.multiColors = [...RAINBOW_COLORS];
  }
  const validStamps = BRUSH_STAMP_PRESETS[baseTool] ?? [];
  if (validStamps.length > 0 && !validStamps.some((s) => s.id === merged.stampStyle)) {
    merged.stampStyle = validStamps[0].id;
  }
  return merged;
}

export function isBuiltInBrushModified(brushId: BrushToolType, current: ToolSettings): boolean {
  const def = DEFAULT_TOOL_SETTINGS[brushId];
  if (!def || !current) return false;
  const keys: (keyof ToolSettings)[] = [
    'size',
    'opacity',
    'stampStyle',
    'taper',
    'thinness',
    'streamline',
    'smoothing',
    'ropeStabilization',
    'stabilizerMode',
    'nozzleSpread',
    'nozzleMode',
    'scatterRandomness',
    'colorRandomness',
    'multiColorEnabled',
    'multiColorMode',
    'multiColorOrientation',
    'bristleSpread',
    'wetness',
    'mixSpeed',
    'mixDryPaint',
    'pigmentMixing',
    'patternPlacement',
    'patternScale',
    'patternAngle',
    'eraserStyle',
    'blendModeType',
    'blendPressureEnabled',
    'blendPressure',
    'fillTolerance',
  ];
  for (const k of keys) {
    const a = current[k];
    const b = def[k];
    if (typeof a === 'number' && typeof b === 'number') {
      if (Math.abs(a - b) > 0.005) return true;
    } else if (a !== b) {
      return true;
    }
  }
  const curColors = Array.isArray(current.multiColors) ? current.multiColors : [];
  const defColors = Array.isArray(def.multiColors) ? def.multiColors : [];
  if (
    curColors.length !== defColors.length ||
    curColors.some((c, idx) => c !== defColors[idx])
  ) {
    return true;
  }
  const curCurve = current.blendSmoothingCurve ?? DEFAULT_BLEND_SMOOTHING_CURVE;
  const defCurve = def.blendSmoothingCurve ?? DEFAULT_BLEND_SMOOTHING_CURVE;
  if (
    Math.abs(curCurve.x1 - defCurve.x1) > 0.005 ||
    Math.abs(curCurve.y1 - defCurve.y1) > 0.005 ||
    Math.abs(curCurve.x2 - defCurve.x2) > 0.005 ||
    Math.abs(curCurve.y2 - defCurve.y2) > 0.005
  ) {
    return true;
  }
  if (
    current.shaderParams &&
    (current.shaderParams.enabled ||
      Boolean(current.shaderParams.tipImageDataUrl) ||
      current.shaderParams.tipShape !== 'default')
  ) {
    return true;
  }
  return false;
}

export function loadBrushLibraries(): BrushLibraryCollection[] {
  const validBuiltIn = new Set<string>(ALL_BRUSH_TOOLS);
  const sanitizeLibraryList = (parsed: unknown): BrushLibraryCollection[] => {
    if (!Array.isArray(parsed)) return [];
    const cleaned: BrushLibraryCollection[] = [];
    for (const lib of parsed) {
      if (!lib || typeof lib !== 'object' || typeof lib.id !== 'string') continue;
      const customBrushes: Record<string, CustomBrushPreset> = {};
      if (lib.customBrushes && typeof lib.customBrushes === 'object') {
        for (const [cid, cb] of Object.entries(lib.customBrushes)) {
          if (!cb || typeof cb !== 'object') continue;
          const entry = cb as Partial<CustomBrushPreset>;
          const baseTool: BrushToolType =
            typeof entry.baseTool === 'string' && validBuiltIn.has(entry.baseTool)
              ? (entry.baseTool as BrushToolType)
              : 'brush';
          customBrushes[cid] = {
            id: typeof entry.id === 'string' ? entry.id : cid,
            name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : 'Custom Brush',
            baseTool,
            settings: sanitizeToolSettingsForBrush(baseTool, entry.settings),
            createdAt: typeof entry.createdAt === 'number' ? entry.createdAt : Date.now(),
            ...(entry.sourceKind && VALID_SOURCE_KINDS.has(entry.sourceKind)
              ? { sourceKind: entry.sourceKind }
              : {}),
          };
        }
      }
      const sets: BrushSetCollection[] = [];
      if (Array.isArray(lib.sets)) {
        for (const s of lib.sets) {
          if (!s || typeof s !== 'object' || typeof s.id !== 'string') continue;
          const rawIds = Array.isArray(s.brushIds) ? s.brushIds : [];
          const brushIds = rawIds.filter(
            (id: unknown): id is string =>
              typeof id === 'string' && (validBuiltIn.has(id) || Boolean(customBrushes[id]))
          );
          sets.push({
            id: s.id,
            name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : 'Untitled Set',
            subtitle: typeof s.subtitle === 'string' ? s.subtitle : undefined,
            icon: typeof s.icon === 'string' ? s.icon : undefined,
            isDefault: Boolean(s.isDefault),
            defaultCategory: s.defaultCategory,
            brushIds,
          });
        }
      }
      if (sets.length === 0 && lib.isDefault) {
        sets.push(...createDefaultBrushSets());
      }
      cleaned.push({
        id: lib.id,
        name: typeof lib.name === 'string' && lib.name.trim() ? lib.name.trim() : 'Brush Library',
        isDefault: Boolean(lib.isDefault),
        sets,
        customBrushes,
        createdAt: typeof lib.createdAt === 'number' ? lib.createdAt : Date.now(),
      });
    }
    return cleaned;
  };

  try {
    const raw = localStorage.getItem(BRUSH_LIBRARIES_KEY);
    if (!raw) {
      const defaults = createDefaultBrushLibraries();
      // Migrate any user-created custom libraries from v1 so nothing is lost
      let migratedUserLibs: BrushLibraryCollection[] = [];
      try {
        const legacyRaw = localStorage.getItem(BRUSH_LIBRARIES_KEY_LEGACY);
        if (legacyRaw) {
          migratedUserLibs = sanitizeLibraryList(JSON.parse(legacyRaw)).filter(
            (l) => !l.isDefault && l.id !== 'lib-atelier-default'
          );
        }
      } catch {
        // Ignore legacy parse errors
      }
      const combined = [...defaults, ...migratedUserLibs];
      saveBrushLibraries(combined);
      return combined;
    }
    const cleaned = sanitizeLibraryList(JSON.parse(raw));
    if (cleaned.length === 0) return createDefaultBrushLibraries();
    // Non-destructively merge any newly added default brush sets/presets into existing saved default libraries
    const defaults = createDefaultBrushLibraries();
    let mutated = false;
    for (const defLib of defaults) {
      const savedLib = cleaned.find((l) => l.id === defLib.id);
      if (!savedLib) continue;
      for (const [cid, cb] of Object.entries(defLib.customBrushes)) {
        if (!savedLib.customBrushes[cid]) {
          savedLib.customBrushes[cid] = cb;
          mutated = true;
        }
      }
      for (let i = 0; i < defLib.sets.length; i++) {
        const defSet = defLib.sets[i];
        const existingSet = savedLib.sets.find((s) => s.id === defSet.id);
        if (!existingSet) {
          savedLib.sets.splice(Math.min(i, savedLib.sets.length), 0, defSet);
          mutated = true;
        } else {
          for (const bid of defSet.brushIds) {
            if (!existingSet.brushIds.includes(bid)) {
              existingSet.brushIds.push(bid);
              mutated = true;
            }
          }
        }
      }
    }
    if (mutated) {
      saveBrushLibraries(cleaned);
    }
    return cleaned;
  } catch {
    return createDefaultBrushLibraries();
  }
}

export function saveBrushLibraries(libraries: BrushLibraryCollection[]): boolean {
  const assetEntries: Array<Omit<BrushAssetRecord, 'updatedAt'>> = [];
  const compactLibs = libraries.map((lib) => {
    const compactCustom: Record<string, CustomBrushPreset> = {};
    for (const [cid, preset] of Object.entries(lib.customBrushes)) {
      const sp = preset.settings.shaderParams;
      if (!sp) {
        compactCustom[cid] = preset;
        continue;
      }
      const hasTipData =
        typeof sp.tipImageDataUrl === 'string' && sp.tipImageDataUrl.startsWith('data:');
      const hasGrainData =
        typeof sp.grainImageDataUrl === 'string' && sp.grainImageDataUrl.startsWith('data:');
      const hasDualTipData =
        typeof sp.dualTipImageDataUrl === 'string' && sp.dualTipImageDataUrl.startsWith('data:');

      if (!hasTipData && !hasGrainData && !hasDualTipData) {
        compactCustom[cid] = preset;
        continue;
      }

      const clonedShader = { ...sp };
      const assetEntry: Omit<BrushAssetRecord, 'updatedAt'> = { brushId: cid };
      if (hasTipData && sp.tipImageDataUrl) {
        assetEntry.tipImageDataUrl = sp.tipImageDataUrl;
        delete clonedShader.tipImageDataUrl;
      }
      if (hasGrainData && sp.grainImageDataUrl) {
        assetEntry.grainImageDataUrl = sp.grainImageDataUrl;
        delete clonedShader.grainImageDataUrl;
      }
      if (hasDualTipData && sp.dualTipImageDataUrl) {
        assetEntry.dualTipImageDataUrl = sp.dualTipImageDataUrl;
        delete clonedShader.dualTipImageDataUrl;
      }
      assetEntries.push(assetEntry);
      compactCustom[cid] = {
        ...preset,
        settings: {
          ...preset.settings,
          shaderParams: clonedShader,
        },
      };
    }
    return {
      ...lib,
      customBrushes: compactCustom,
    };
  });

  if (assetEntries.length > 0) {
    void saveBrushAssetsToIDB(assetEntries);
  }

  try {
    localStorage.setItem(BRUSH_LIBRARIES_KEY, JSON.stringify(compactLibs));
    return true;
  } catch (err) {
    console.error('[storage] Failed to save brush libraries to localStorage:', err);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('atelier:storage-quota', { detail: { area: 'brushes' } }));
    }
    return false;
  }
}

export function loadActiveBrushLibraryId(libraries: BrushLibraryCollection[]): string {
  try {
    const raw = localStorage.getItem(ACTIVE_BRUSH_LIBRARY_KEY);
    if (raw && libraries.some((l) => l.id === raw)) return raw;
  } catch {
    // Ignore
  }
  return libraries[0]?.id ?? DEFAULT_BRUSH_LIBRARY_ID;
}

export function saveActiveBrushLibraryId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_BRUSH_LIBRARY_KEY, id);
  } catch {
    // Ignore
  }
}

export function parseImportedBrushPayload(rawText: string): BrushLibraryExportPayload | null {
  const validBuiltIn = new Set<string>(ALL_BRUSH_TOOLS);
  const sanitizePreset = (raw: unknown, fallbackName: string): CustomBrushPreset | null => {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Partial<CustomBrushPreset>;
    const baseTool: BrushToolType =
      typeof obj.baseTool === 'string' && validBuiltIn.has(obj.baseTool)
        ? (obj.baseTool as BrushToolType)
        : 'brush';
    return {
      id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name:
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim().slice(0, 48)
          : fallbackName,
      baseTool,
      settings: sanitizeToolSettingsForBrush(baseTool, obj.settings),
      createdAt: Date.now(),
      ...(obj.sourceKind && VALID_SOURCE_KINDS.has(obj.sourceKind)
        ? { sourceKind: obj.sourceKind }
        : {}),
    };
  };

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') return null;

    if (parsed.kind === 'brush' && parsed.brush) {
      const brush = sanitizePreset(parsed.brush, 'Imported Brush');
      if (!brush) return null;
      return { format: 'atelier-brush-v1', kind: 'brush', brush };
    }

    if (parsed.kind === 'set' && parsed.set && Array.isArray(parsed.set.brushes)) {
      const brushes = parsed.set.brushes
        .map((b: unknown, idx: number) => sanitizePreset(b, `Imported Brush ${idx + 1}`))
        .filter((b: CustomBrushPreset | null): b is CustomBrushPreset => Boolean(b));
      if (brushes.length === 0) return null;
      return {
        format: 'atelier-brush-v1',
        kind: 'set',
        set: {
          name:
            typeof parsed.set.name === 'string' && parsed.set.name.trim()
              ? parsed.set.name.trim().slice(0, 40)
              : 'Imported Set',
          subtitle: typeof parsed.set.subtitle === 'string' ? parsed.set.subtitle.slice(0, 80) : undefined,
          brushes,
        },
      };
    }

    if (parsed.kind === 'library' && parsed.library && Array.isArray(parsed.library.sets)) {
      const sets = parsed.library.sets
        .map((s: { name?: unknown; subtitle?: unknown; brushes?: unknown[] }, sIdx: number) => {
          const brushes = Array.isArray(s?.brushes)
            ? s.brushes
                .map((b: unknown, bIdx: number) => sanitizePreset(b, `Brush ${bIdx + 1}`))
                .filter((b: CustomBrushPreset | null): b is CustomBrushPreset => Boolean(b))
            : [];
          return {
            name:
              typeof s?.name === 'string' && s.name.trim()
                ? s.name.trim().slice(0, 40)
                : `Set ${sIdx + 1}`,
            subtitle: typeof s?.subtitle === 'string' ? s.subtitle.slice(0, 80) : undefined,
            brushes,
          };
        })
        .filter((s: { brushes: CustomBrushPreset[] }) => s.brushes.length > 0);
      if (sets.length === 0) return null;
      return {
        format: 'atelier-brush-v1',
        kind: 'library',
        library: {
          name:
            typeof parsed.library.name === 'string' && parsed.library.name.trim()
              ? parsed.library.name.trim().slice(0, 40)
              : 'Imported Library',
          sets,
        },
      };
    }

    // Fallback: raw single brush JSON object with baseTool
    if (typeof parsed.baseTool === 'string') {
      const brush = sanitizePreset(parsed, 'Imported Brush');
      if (brush) return { format: 'atelier-brush-v1', kind: 'brush', brush };
    }
  } catch {
    return null;
  }
  return null;
}


