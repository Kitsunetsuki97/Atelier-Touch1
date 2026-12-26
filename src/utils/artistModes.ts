import { BrushToolType, ToolType } from '../types/studio';

export type ArtistMode = 'beginner' | 'casual' | 'pro' | 'advanced';

export const ARTIST_MODE_ORDER: ArtistMode[] = ['beginner', 'casual', 'pro', 'advanced'];

export const ARTIST_MODE_STORAGE_KEY = 'atelier_artist_mode_v1';

export interface ArtistModeProfile {
  id: ArtistMode;
  label: string;
  tagline: string;
  summary: string;
  allowedBrushes: BrushToolType[];
  allowedUtilities: ('blend' | 'eraser' | 'fill')[];
  canUseSelection: boolean;
  // Tool dynamics / stabilizer gating
  showStrokeSmoothing: boolean;
  showRopeStabilizer: boolean;
  showTaperControls: boolean;
  showMixTab: boolean;
  showAdvancedMixPhysics: boolean; // mixDryPaint, Kubelka-Munk spectral toggle, wetness/bristle sliders
  showMultiColorTab: boolean;
  showBlendCurveTab: boolean;
  showBrushStudio: boolean;
  showPatternControls: boolean;
  showScatterRandomness: boolean;
  // Brush library gating
  showTipVariations: boolean;
  showCustomBrushCreation: boolean;
  showAbrImportExport: boolean;
  // Layers gating
  showBlendModes: boolean;
  showAlphaLockAndClip: boolean;
  showLayerTransformAndMerge: boolean;
  showPaperTextures: boolean;
  showVectorLayers: boolean;
  showAdjustmentLayers: boolean;
  showLayerGroups: boolean;
  showLayerEffects: boolean;
  showAdvancedVectorActions: boolean;
  // Color picker gating
  showPaintMixer: boolean;
  showColorHarmonies: boolean;
  showHexInput: boolean;
  // Top menu & workspace gating
  showPrecisionShapes: boolean;
  showLiquify: boolean;
  showTimelapse: boolean;
  showPageAssist: boolean;
  showAnimationAssist: boolean;
  showCloudSync: boolean;
  showQuickMenu: boolean;
  showCanvasUpscale: boolean;
  showSPenTab: boolean;
  showAdvancedSPenCurves: boolean;
  showAccessTab: boolean;
}

const BEGINNER_BRUSHES: BrushToolType[] = [
  'pencil',
  'pen',
  'marker',
  'ink',
  'pastel',
  'charcoal',
  'brush',
  'water',
  'acrylic',
  'oil',
  'airbrush',
];

const CASUAL_BRUSHES: BrushToolType[] = [
  ...BEGINNER_BRUSHES,
  'charcoal',
  'pastel',
  'ink',
  'acrylic',
  'oil',
  'gouache',
  'airbrush',
  'hair',
  'fur',
  'foliage',
  'clouds',
  'light',
];

const PRO_BRUSHES: BrushToolType[] = [
  ...CASUAL_BRUSHES,
  'paletteKnife',
  'waterSurface',
  'grass',
  'leaves',
  'flowers',
  'bark',
  'sand',
  'snow',
  'rain',
  'scales',
  'feathers',
  'spots',
  'skin',
  'smoke',
  'bubbles',
  'sparkles',
  'stars',
  'fire',
  'bokeh',
  'splatter',
  'geoShapes',
  'outlineShapes',
  'hearts',
  'arrows',
  'ribbons',
  'speechBubble',
];

const ADVANCED_BRUSHES: BrushToolType[] = [
  ...PRO_BRUSHES,
  'wood',
  'stone',
  'fabric',
  'brick',
  'metal',
  'leather',
  'tileWork',
  'metalPlate',
  'quilt',
  'halftone',
  'stripes',
  'gridPattern',
  'hatch',
  'chains',
  'fencing',
  'rope',
  'lace',
];

export const ARTIST_MODE_PROFILES: Record<ArtistMode, ArtistModeProfile> = {
  beginner: {
    id: 'beginner',
    label: 'Beginner',
    tagline: 'Simple Sketchbook',
    summary: '9 classic sketch pens (7 strokes each), size & opacity, and clean clutter-free menus.',
    allowedBrushes: BEGINNER_BRUSHES,
    allowedUtilities: ['eraser', 'fill'],
    canUseSelection: false,
    showStrokeSmoothing: false,
    showRopeStabilizer: false,
    showTaperControls: false,
    showMixTab: false,
    showAdvancedMixPhysics: false,
    showMultiColorTab: false,
    showBlendCurveTab: false,
    showBrushStudio: false,
    showPatternControls: false,
    showScatterRandomness: false,
    showTipVariations: false,
    showCustomBrushCreation: false,
    showAbrImportExport: false,
    showBlendModes: false,
    showAlphaLockAndClip: false,
    showLayerTransformAndMerge: false,
    showPaperTextures: false,
    showVectorLayers: false,
    showAdjustmentLayers: false,
    showLayerGroups: false,
    showLayerEffects: false,
    showAdvancedVectorActions: false,
    showPaintMixer: false,
    showColorHarmonies: false,
    showHexInput: false,
    showPrecisionShapes: false,
    showLiquify: false,
    showTimelapse: false,
    showPageAssist: false,
    showAnimationAssist: false,
    showCloudSync: false,
    showQuickMenu: false,
    showCanvasUpscale: false,
    showSPenTab: false,
    showAdvancedSPenCurves: false,
    showAccessTab: false,
  },
  casual: {
    id: 'casual',
    label: 'Casual',
    tagline: 'Everyday Studio',
    summary: '18 sketch & paint brushes, smoothing, wet mixing, paint dish, blend modes & replay.',
    allowedBrushes: CASUAL_BRUSHES,
    allowedUtilities: ['blend', 'eraser', 'fill'],
    canUseSelection: true,
    showStrokeSmoothing: true,
    showRopeStabilizer: false,
    showTaperControls: true,
    showMixTab: true,
    showAdvancedMixPhysics: false,
    showMultiColorTab: false,
    showBlendCurveTab: false,
    showBrushStudio: false,
    showPatternControls: false,
    showScatterRandomness: false,
    showTipVariations: true,
    showCustomBrushCreation: true,
    showAbrImportExport: false,
    showBlendModes: true,
    showAlphaLockAndClip: true,
    showLayerTransformAndMerge: true,
    showPaperTextures: true,
    showVectorLayers: false,
    showAdjustmentLayers: false,
    showLayerGroups: false,
    showLayerEffects: true,
    showAdvancedVectorActions: false,
    showPaintMixer: true,
    showColorHarmonies: true,
    showHexInput: false,
    showPrecisionShapes: true,
    showLiquify: false,
    showTimelapse: true,
    showPageAssist: true,
    showAnimationAssist: false,
    showCloudSync: true,
    showQuickMenu: false,
    showCanvasUpscale: false,
    showSPenTab: true,
    showAdvancedSPenCurves: false,
    showAccessTab: false,
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    tagline: 'Full Illustration',
    summary: '44 illustration & FX brushes, vector & adjustment layers, groups, rope stabilizer & animation.',
    allowedBrushes: PRO_BRUSHES,
    allowedUtilities: ['blend', 'eraser', 'fill'],
    canUseSelection: true,
    showStrokeSmoothing: true,
    showRopeStabilizer: true,
    showTaperControls: true,
    showMixTab: true,
    showAdvancedMixPhysics: true,
    showMultiColorTab: true,
    showBlendCurveTab: true,
    showBrushStudio: true,
    showPatternControls: false,
    showScatterRandomness: true,
    showTipVariations: true,
    showCustomBrushCreation: true,
    showAbrImportExport: false,
    showBlendModes: true,
    showAlphaLockAndClip: true,
    showLayerTransformAndMerge: true,
    showPaperTextures: true,
    showVectorLayers: true,
    showAdjustmentLayers: true,
    showLayerGroups: true,
    showLayerEffects: true,
    showAdvancedVectorActions: true,
    showPaintMixer: true,
    showColorHarmonies: true,
    showHexInput: true,
    showPrecisionShapes: true,
    showLiquify: true,
    showTimelapse: true,
    showPageAssist: true,
    showAnimationAssist: true,
    showCloudSync: true,
    showQuickMenu: true,
    showCanvasUpscale: false,
    showSPenTab: true,
    showAdvancedSPenCurves: true,
    showAccessTab: true,
  },
  advanced: {
    id: 'advanced',
    label: 'Advanced',
    tagline: 'Master Engine',
    summary: 'All 61 texture & pattern brushes, .ABR packs, Brush Shader Studio, pattern physics & 2× HD.',
    allowedBrushes: ADVANCED_BRUSHES,
    allowedUtilities: ['blend', 'eraser', 'fill'],
    canUseSelection: true,
    showStrokeSmoothing: true,
    showRopeStabilizer: true,
    showTaperControls: true,
    showMixTab: true,
    showAdvancedMixPhysics: true,
    showMultiColorTab: true,
    showBlendCurveTab: true,
    showBrushStudio: true,
    showPatternControls: true,
    showScatterRandomness: true,
    showTipVariations: true,
    showCustomBrushCreation: true,
    showAbrImportExport: true,
    showBlendModes: true,
    showAlphaLockAndClip: true,
    showLayerTransformAndMerge: true,
    showPaperTextures: true,
    showVectorLayers: true,
    showAdjustmentLayers: true,
    showLayerGroups: true,
    showLayerEffects: true,
    showAdvancedVectorActions: true,
    showPaintMixer: true,
    showColorHarmonies: true,
    showHexInput: true,
    showPrecisionShapes: true,
    showLiquify: true,
    showTimelapse: true,
    showPageAssist: true,
    showAnimationAssist: true,
    showCloudSync: true,
    showQuickMenu: true,
    showCanvasUpscale: true,
    showSPenTab: true,
    showAdvancedSPenCurves: true,
    showAccessTab: true,
  },
};

export function loadArtistMode(): ArtistMode {
  try {
    const raw = localStorage.getItem(ARTIST_MODE_STORAGE_KEY);
    if (raw === 'beginner' || raw === 'casual' || raw === 'pro' || raw === 'advanced') {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'pro';
}

export function saveArtistMode(mode: ArtistMode): void {
  try {
    localStorage.setItem(ARTIST_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors
  }
}

export const CLEAN_MODE_STORAGE_KEY = 'atelier_clean_mode_v1';

const CLEAN_MODE_BRUSHES: BrushToolType[] = [
  'pencil',
  'pen',
  'marker',
  'ink',
  'pastel',
  'charcoal',
  'brush',
  'water',
  'acrylic',
  'oil',
  'airbrush',
];

export function loadCleanMode(): boolean {
  try {
    const raw = localStorage.getItem(CLEAN_MODE_STORAGE_KEY);
    return raw === '1';
  } catch {
    return false;
  }
}

export function saveCleanMode(enabled: boolean): void {
  try {
    localStorage.setItem(CLEAN_MODE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage write errors
  }
}

export function buildCleanModeProfile(base: ArtistModeProfile): ArtistModeProfile {
  const allowedBrushes = CLEAN_MODE_BRUSHES.filter((b) => base.allowedBrushes.includes(b));
  return {
    ...base,
    allowedBrushes: allowedBrushes.length >= 4 ? allowedBrushes : BEGINNER_BRUSHES,
    allowedUtilities: base.allowedUtilities.includes('blend')
      ? ['eraser', 'blend', 'fill']
      : ['eraser', 'fill'],
    showStrokeSmoothing: false,
    showRopeStabilizer: false,
    showTaperControls: false,
    showMixTab: false,
    showAdvancedMixPhysics: false,
    showMultiColorTab: false,
    showBlendCurveTab: false,
    showBrushStudio: false,
    showPatternControls: false,
    showScatterRandomness: false,
    showTipVariations: false,
    showCustomBrushCreation: false,
    showAbrImportExport: false,
    showAlphaLockAndClip: false,
    showVectorLayers: false,
    showAdjustmentLayers: false,
    showLayerGroups: false,
    showLayerEffects: false,
    showAdvancedVectorActions: false,
    showPaintMixer: false,
    showColorHarmonies: false,
    showHexInput: false,
    showPrecisionShapes: false,
    showLiquify: false,
    showTimelapse: false,
    showPageAssist: false,
    showAnimationAssist: false,
    showCloudSync: false,
    showCanvasUpscale: false,
    showAdvancedSPenCurves: false,
    showAccessTab: false,
  };
}

export function isToolAllowedInMode(tool: ToolType, mode: ArtistMode): boolean {
  const profile = ARTIST_MODE_PROFILES[mode];
  if (tool === 'blend' || tool === 'eraser' || tool === 'fill') {
    return profile.allowedUtilities.includes(tool);
  }
  return profile.allowedBrushes.includes(tool);
}

export function normalizeToolForMode(tool: ToolType, mode: ArtistMode): ToolType {
  if (isToolAllowedInMode(tool, mode)) return tool;
  if (tool === 'blend') return 'eraser';
  return 'pencil';
}

export function normalizeDockSlotsForMode(slots: ToolType[], mode: ArtistMode): ToolType[] {
  const fallbackPool: ToolType[] =
    mode === 'beginner'
      ? ['pencil', 'pen', 'marker', 'eraser', 'fill']
      : ['pencil', 'pen', 'marker', 'eraser', 'blend'];

  const next = slots.map((slot, idx) => {
    if (isToolAllowedInMode(slot, mode)) return slot;
    const candidate = fallbackPool.find(
      (f, fi) => fi >= idx && isToolAllowedInMode(f, mode)
    );
    return candidate ?? fallbackPool[idx % fallbackPool.length] ?? 'brush';
  });

  // Deduplicate accidental collisions (e.g. if blend became eraser while slot 3 is already eraser)
  const seen = new Set<ToolType>();
  for (let i = 0; i < next.length; i++) {
    if (seen.has(next[i])) {
      const replacement = fallbackPool.find((f) => isToolAllowedInMode(f, mode) && !seen.has(f));
      if (replacement) next[i] = replacement;
    }
    seen.add(next[i]);
  }
  return next;
}
