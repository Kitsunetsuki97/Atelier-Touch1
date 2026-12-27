import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { PhoneSheetHandle, usePhoneSheet } from './PhoneSheetHandle';
import {
  Aperture,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BrickWall,
  Brush,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDot,
  Clock,
  Cloud,
  CloudFog,
  CloudRain,
  Compass,
  Copy,
  Download,
  Droplets,
  Edit3,
  Feather,
  Flame,
  Flower2,
  FolderInput,
  FolderPlus,
  Grid2x2,
  Grid3x3,
  Grip,
  Hash,
  Heart,
  Hexagon,
  Highlighter,
  Lasso,
  Layers,
  LayoutGrid,
  Leaf,
  Library,
  Link2,
  MessageCircle,
  MoreHorizontal,
  Mountain,
  Palette,
  PawPrint,
  PenTool,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Shapes,
  Share2,
  Shield,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  SprayCan,
  Sprout,
  Star,
  Sun,
  Trash2,
  Trees,
  Upload,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  DEFAULT_BRUSH_LIBRARY_ID,
  DEFAULT_TOOL_SETTINGS,
  createDefaultBrushLibraries,
  createDefaultBrushLibrary,
  isBuiltInBrushModified,
  loadFavoriteBrushes,
  loadRecentBrushes,
  parseImportedBrushPayload,
  saveFavoriteBrushes,
  saveRecentBrushes,
} from '../utils/storage';
import {
  BLEND_TOOL_PRESETS,
  BRUSH_STAMP_PRESETS,
  BRUSH_TOOLS,
  BlendToolMode,
  BrushCategory,
  BrushLibraryCollection,
  BrushLibraryExportPayload,
  BrushSetCollection,
  BrushStampStyle,
  BrushToolType,
  CustomBrushPreset,
  ERASER_STYLE_PRESETS,
  EraserStyle,
  TOOL_DESCRIPTIONS,
  ToolSettings,
  ToolType,
  getEffectiveMixSpeed,
  getMixSpeedLabel,
  isColorMixingBrush,
} from '../types/studio';
import {
  FolderSearch,
  Globe,
  Loader2,
} from 'lucide-react';
import { deleteUserBrush, saveUserBrushes } from '../utils/userBrushStore';
import {
  applyBlendSegment,
  createBlendSession,
  createStrokeSession,
  finishStrokeTaper,
  isCustomBrushAssetsReady,
  preloadCustomBrushTip,
  renderBrushFootprint,
  renderStrokeSegment,
  stampInitialPoint,
} from '../utils/brushEngine';
import {
  SketchesPatternId,
  isGeometricTileTool,
  isPathGeometricTool,
  renderSketchesPatternTile,
} from '../utils/geometricPatterns';
import {
  ARTIST_MODE_PROFILES,
  ArtistMode,
  ArtistModeProfile,
} from '../utils/artistModes';
import {
  FamilyToolGlyph,
  TOOL_FAMILY_LABELS,
  TOOL_FAMILY_ORDER,
  TipGlyphKind,
  TipShapeGlyph,
  ToolFamilyId,
  getSignatureBrushForFamily,
  inferTipGlyph,
  resolveFamilyForTool,
} from './AccordionToolGlyphs';
import { BrushFamilyAssignPopup } from './BrushFamilyAssignPopup';
import {
  ASSIGNABLE_TOOL_FAMILIES,
  TAYASUI_TOOL_FAMILIES,
  getBrushFamilyOverride,
  loadAutoAssignNewBrushes,
  loadBrushFamilyOverrides,
  saveAutoAssignNewBrushes,
  saveBrushFamilyOverride,
  saveBrushFamilyOverrides,
} from '../utils/brushFamilyAssignments';
import {
  SKETCHES_STROKE_FAMILIES,
  TAYASUI_STROKE_PRESETS,
  TayasuiStrokePreset,
  getSeamlessGrainCanvas,
  materializeTayasuiStrokeSettings,
} from '../utils/brushes';

type UtilityToolType = 'blend' | 'eraser' | 'fill';
const UTILITY_TOOLS: UtilityToolType[] = ['blend', 'eraser', 'fill'];

let previewCurveScratchCanvas: HTMLCanvasElement | null = null;
function getPreviewCurveScratch(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  if (!previewCurveScratchCanvas) {
    previewCurveScratchCanvas = document.createElement('canvas');
  }
  if (previewCurveScratchCanvas.width < w) previewCurveScratchCanvas.width = w;
  if (previewCurveScratchCanvas.height < h) previewCurveScratchCanvas.height = h;
  const ctx = previewCurveScratchCanvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, previewCurveScratchCanvas.width, previewCurveScratchCanvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { canvas: previewCurveScratchCanvas, ctx };
}

interface BrushLibraryPopoverProps {
  open: boolean;
  onClose: () => void;
  activeTool: ToolType;
  activeBrush: BrushToolType;
  activeCustomBrushId: string | null;
  activeSlotIndex: number;
  isBrushActive: boolean;
  selectionActive: boolean;
  hasSelection: boolean;
  toolSettings: Record<ToolType, ToolSettings>;
  color: string;
  libraries: BrushLibraryCollection[];
  activeLibraryId: string;
  onChangeLibraries: (next: BrushLibraryCollection[]) => void;
  onChangeActiveLibraryId: (id: string) => void;
  onSelectBrush: (
    brush: BrushToolType,
    stampStyle?: BrushStampStyle,
    presetSettings?: ToolSettings,
    variantKey?: string
  ) => void;
  onSelectCustomBrush: (preset: CustomBrushPreset) => void;
  onResetBuiltInBrush: (brush: BrushToolType) => void;
  onSelectUtilityTool: (
    tool: UtilityToolType,
    options?: { blendModeType?: BlendToolMode; eraserStyle?: EraserStyle }
  ) => void;
  onSelectSelectionTool: () => void;
  onOpenAdvanced: (tool: ToolType, customBrush?: CustomBrushPreset | null) => void;
  onOpenBrushStudio?: (brush: BrushToolType, customBrush?: CustomBrushPreset | null) => void;
  onCreateNewBrushInStudio?: () => void;
  onOpenPhotoTipCreator?: () => void;
  onOpenOnlineBrushes?: () => void;
  onOpenCc0Brushes?: () => void;
  detectedBrushCount?: number;
  onShowToast?: (message: string) => void;
  artistMode?: ArtistMode;
  modeProfile?: ArtistModeProfile;
  swappingSlotKind?: 'brush' | 'custom' | 'blend' | 'eraser';
  swappingSlotLabel?: string;
}

export const BRUSH_CATEGORY_SECTIONS: {
  id: BrushCategory;
  label: string;
  subtitle: string;
}[] = [
  { id: 'sketch', label: 'Draw', subtitle: 'Pencil, charcoal, pastel, crayon, pen, ink & marker' },
  { id: 'paint', label: 'Paint', subtitle: 'Watercolor, round brush, oil, acrylic, gouache & knife' },
  { id: 'nature', label: 'Organic', subtitle: 'Hair, fur, foliage brush, cloud wash, mist, light & splatter' },
];

const CATEGORY_RAIL_ICONS: Record<
  BrushCategory,
  React.ComponentType<{ className?: string }>
> = {
  sketch: PenTool,
  paint: Palette,
  nature: Trees,
  animal: PawPrint,
  material: BrickWall,
  shapes: Shapes,
  patterns: Grid3x3,
  fx: Sparkles,
};

const SET_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  pencil: Pencil,
  rotring: PenTool,
  pen: PenTool,
  ink: Feather,
  marker: Highlighter,
  pastel: Sparkles,
  oil: Palette,
  paint: Brush,
  gouache: Layers,
  water: Droplets,
  charcoal: Flame,
  basics: Circle,
  lettering: Feather,
  comics: MessageCircle,
  design: Compass,
  grunge: Mountain,
  street: SprayCan,
  digital: Grid3x3,
  creative: Aperture,
  airbrush: Wind,
  textures: Grid2x2,
  elements: Cloud,
  materials: Shield,
  vintage: Hash,
  luminance: Sun,
  industrial: BrickWall,
  organic: Trees,
};

export const BRUSH_ICONS: Record<
  BrushToolType,
  React.ComponentType<{ className?: string }>
> = {
  pen: PenTool,
  ink: Feather,
  marker: Highlighter,
  pastel: Sparkles,
  brush: Brush,
  pencil: Pencil,
  crayon: Flame,
  charcoal: Feather,
  oil: Palette,
  acrylic: Brush,
  gouache: Palette,
  paletteKnife: Layers,
  airbrush: SprayCan,
  water: Droplets,
  waterSurface: Waves,
  grass: Sprout,
  leaves: Leaf,
  flowers: Flower2,
  foliage: Trees,
  bark: Layers,
  clouds: Cloud,
  rain: CloudRain,
  sand: Mountain,
  snow: Snowflake,
  hair: Waves,
  fur: Wind,
  skin: CircleDot,
  scales: Shield,
  feathers: Feather,
  spots: PawPrint,
  wood: Trees,
  stone: Hexagon,
  fabric: Grid2x2,
  brick: BrickWall,
  tileWork: LayoutGrid,
  metal: Sparkles,
  metalPlate: Grip,
  leather: Shield,
  quilt: Grid2x2,
  light: Sun,
  fire: Flame,
  bokeh: Aperture,
  splatter: SprayCan,
  bubbles: CircleDot,
  sparkles: Sparkles,
  stars: Star,
  smoke: CloudFog,
  geoShapes: Shapes,
  outlineShapes: Circle,
  hearts: Heart,
  arrows: ArrowRight,
  ribbons: Waves,
  speechBubble: MessageCircle,
  halftone: Grip,
  stripes: Waves,
  gridPattern: Grid3x3,
  hatch: Hash,
  chains: Link2,
  fencing: Grid3x3,
  rope: Waves,
  lace: Hexagon,
};

/**
 * Custom vertical artist-tool silhouette icons (inspired by Tayasui Sketches):
 * sleek black-and-white barrel & ferrule with the current paint color on the
 * pen/brush tip (when tipColor is provided).
 */
export const ToolSilhouetteIcon: React.FC<{
  brush: BrushToolType;
  active: boolean;
  tipColor?: string;
  className?: string;
}> = ({ brush, active, tipColor, className }) => {
  const tip = tipColor ?? (active ? '#E85D3F' : 'var(--studio-tool-tip-default, #262630)');
  const tipStroke = 'var(--studio-tool-tip-stroke, rgba(20,20,24,0.55))';
  const body = 'var(--studio-tool-body, #FFFFFF)';
  const accent = active
    ? 'var(--studio-tool-accent-active, #141418)'
    : 'var(--studio-tool-accent, #24242B)';
  const barrelRim = 'var(--studio-tool-rim, rgba(20,20,24,0.55))';
  const cutout = 'var(--studio-tool-cutout, #141418)';

  return (
    <svg
      width="26"
      height="38"
      viewBox="0 0 26 38"
      preserveAspectRatio="xMidYMax meet"
      fill="none"
      className={className ?? 'shrink-0'}
      aria-hidden="true"
    >
      {brush === 'pencil' && (
        <>
          <rect x="11.8" y="1.8" width="2.4" height="6.2" rx="1" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M10 8h6l1.2 5.2H8.8L10 8z" fill={body} stroke={cutout} strokeWidth="0.8" strokeLinejoin="round" />
          <rect x="7" y="13.5" width="12" height="23.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
          <path
            d="M8.2 17.5l9.6 9.6M8.2 23.5l9.6 9.6M17.8 17.5L8.2 27.1M17.8 23.5L8.2 33.1"
            stroke={barrelRim}
            strokeOpacity="0.35"
            strokeWidth="1"
          />
        </>
      )}
      {brush === 'pen' && (
        <>
          <rect x="12" y="1.8" width="2" height="5.4" rx="0.9" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M10.4 7h5.2l1.2 4.6H9.2L10.4 7z" fill={body} stroke={cutout} strokeWidth="0.8" />
          <path d="M8 12h10l1.5 14.5H6.5L8 12z" fill={body} stroke={cutout} strokeWidth="0.8" />
          <path d="M10 14v11M13 14v11M16 14v11" stroke={cutout} strokeWidth="1.1" />
          <rect x="6" y="27" width="14" height="10" rx="1.2" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'brush' && (
        <>
          <path d="M13 1.8C11.3 8 9.8 15 9.3 22h7.4C16.2 15 14.7 8 13 1.8z" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <rect x="9" y="21.5" width="8" height="3.2" rx="0.8" fill={body} stroke={cutout} strokeWidth="0.7" />
          <path d="M9 24.8h8l1.2 12.2H7.8L9 24.8z" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'crayon' && (
        <>
          <path d="M11 3.5h4L18 13H8l3-9.5z" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <path d="M8 13.5h10V37H8V13.5z" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
          <rect x="8.5" y="17.5" width="9" height="2.4" fill={body} />
          <rect x="8.5" y="28" width="9" height="2.4" fill={body} />
        </>
      )}
      {brush === 'charcoal' && (
        <>
          <path d="M8.5 4.5h9l1 6.5h-11l1-6.5z" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <path d="M7.5 12h11l-1.2 25H8.7L7.5 12z" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'water' && (
        <>
          <path
            d="M13 2C10 6.8 8.4 11 9.2 15.2c.6 2.8 1.6 3.8 1.8 4.8h4c.2-1 1.2-2 1.8-4.8.8-4.2-.8-8.4-3.8-13.2z"
            fill={tip}
            stroke={tipStroke}
            strokeWidth="0.7"
          />
          <rect x="9.6" y="20" width="6.8" height="3" rx="0.8" fill={body} stroke={cutout} strokeWidth="0.7" />
          <path d="M9.6 23h6.8l.9 14H8.7l.9-14z" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'acrylic' && (
        <>
          <rect x="6.5" y="3.5" width="13" height="12.5" rx="1.5" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <path d="M9.5 4.8v10M13 4.8v10M16.5 4.8v10" stroke={tipStroke} strokeWidth="1" />
          <rect x="8" y="16.8" width="10" height="4.2" rx="1" fill={body} stroke={cutout} strokeWidth="0.8" />
          <path d="M9.2 21.5h7.6l-.8 15.5H10l-.8-15.5z" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'oil' && (
        <>
          <path d="M7.5 9.8c0-4 2.5-7.2 5.5-7.2s5.5 3.2 5.5 7.2v6.2h-11V9.8z" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <path d="M10.5 5.8v9.2M13 4.2v10.8M15.5 5.8v9.2" stroke={tipStroke} strokeWidth="1" />
          <rect x="8.5" y="16.8" width="9" height="4.4" rx="1" fill={body} stroke={cutout} strokeWidth="0.8" />
          <path d="M9.5 21.8h7l-.7 15.2h-5.6l-.7-15.2z" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'airbrush' && (
        <>
          <circle cx="13" cy="4.2" r="1.4" fill={tip} stroke={tipStroke} strokeWidth="0.5" />
          <circle cx="9.6" cy="6.2" r="1.1" fill={tip} opacity="0.85" />
          <circle cx="16.4" cy="6.2" r="1.1" fill={tip} opacity="0.85" />
          <path d="M11.4 8.5h3.2l2.4 8.2H9l2.4-8.2z" fill={body} stroke={cutout} strokeWidth="0.8" />
          <rect x="8.5" y="17.5" width="9" height="19.5" rx="2" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
          <circle cx="13" cy="24" r="2.2" fill={body} />
        </>
      )}
      {brush === 'hair' && (
        <>
          <path
            d="M8 16c0-5 2-10 5-13M11.5 16c0-4.5 1.2-9 2.5-12M15 16c.5-4.5 1.5-8 3-11"
            stroke={tip}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <rect x="7" y="17" width="12" height="4" rx="1" fill={body} stroke={cutout} strokeWidth="0.8" />
          <path d="M8.5 21.8h9l-.9 15.2H9.4l-.9-15.2z" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'fur' && (
        <>
          <path d="M7 16l2-10 2.2 6.5L13 4l1.8 8.5L17 6l2 10H7z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <rect x="7.5" y="17" width="11" height="4" rx="1" fill={body} stroke={cutout} strokeWidth="0.8" />
          <path d="M9 21.8h8l-.8 15.2H9.8L9 21.8z" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'grass' && (
        <>
          <path
            d="M9.5 20C8.5 13 6.8 9 5.8 6c2.6 2.5 4.2 7 5 14H9.5zM12.2 20c.2-7.5 1-13 2-17 .8 5 1 10.5.6 17h-2.6zM15.8 20c.8-5.5 2.4-9.5 4.6-12.2-1.2 4.2-2.2 8.2-2.6 12.2h-2z"
            fill={tip}
            stroke={tipStroke}
            strokeWidth="0.5"
          />
          <rect x="8" y="21" width="10" height="16" rx="1.8" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'leaves' && (
        <>
          <path d="M13 3c4.6 3.5 6 8.5 4 13.5-1.4 2-2.6 3-4 3.5-1.4-.5-2.6-1.5-4-3.5-2-5-.6-10 4-13.5z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M13 6v13" stroke={cutout} strokeWidth="1.2" strokeLinecap="round" />
          <rect x="9.5" y="20.5" width="7" height="16.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'clouds' && (
        <>
          <path
            d="M7.5 18a3.8 3.8 0 01.6-7.5A4.8 4.8 0 0117 9.8a3.5 3.5 0 011.2 6.8c-.4 1-.9 1.4-1.7 1.4h-9z"
            fill={tip}
            stroke={tipStroke}
            strokeWidth="0.7"
          />
          <rect x="9" y="19.5" width="8" height="17.5" rx="1.8" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'light' && (
        <>
          <circle cx="13" cy="10" r="5" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path
            d="M13 2v2M13 16v2M5 10h2M19 10h2M7.3 4.3l1.4 1.4M17.3 14.3l1.4 1.4M18.7 4.3l-1.4 1.4M8.7 14.3l-1.4 1.4"
            stroke={tip}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.6" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'bubbles' && (
        <>
          <circle cx="13" cy="10.5" r="6.5" stroke={tip} strokeWidth="2.2" />
          <path d="M10.2 8.2a3.4 3.4 0 013.2-1.4" stroke={tip} strokeWidth="1.4" strokeLinecap="round" />
          <rect x="10.5" y="18.5" width="5" height="18.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'sparkles' && (
        <>
          <path d="M13 2.5l2 6.5 6.5 2-6.5 2-2 6.5-2-6.5-6.5-2 6.5-2 2-6.5z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <rect x="10.2" y="20.5" width="5.6" height="16.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'stars' && (
        <>
          <path d="M13 2.8l2.2 5.2 5.6.5-4.3 3.7 1.3 5.5L13 14.8l-4.8 2.9 1.3-5.5-4.3-3.7 5.6-.5L13 2.8z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <rect x="10" y="20" width="6" height="17" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'foliage' && (
        <>
          <circle cx="13" cy="8.5" r="4.8" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <circle cx="8.8" cy="13" r="3.8" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <circle cx="17.2" cy="13" r="3.8" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <rect x="10.2" y="18.5" width="5.6" height="18.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'bark' && (
        <>
          <rect x="7.5" y="4" width="11" height="15" rx="2" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M10.5 6v11M13 5v12M15.5 7v10" stroke={cutout} strokeWidth="1.2" strokeLinecap="round" />
          <rect x="9" y="20" width="8" height="17" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'sand' && (
        <>
          <path d="M5.5 17.5c2.2-5.5 5.2-8.5 7.5-8.5s5.3 3 7.5 8.5H5.5z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <circle cx="10.5" cy="14" r="1" fill={cutout} />
          <circle cx="14.5" cy="12.5" r="1.1" fill={cutout} />
          <circle cx="15.8" cy="15.4" r="0.9" fill={cutout} />
          <rect x="9" y="19" width="8" height="18" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'snow' && (
        <>
          <path d="M13 3v14M7 6.5l12 7M19 6.5l-12 7" stroke={tip} strokeWidth="2" strokeLinecap="round" />
          <circle cx="13" cy="10" r="2.2" fill={tip} />
          <rect x="10" y="19" width="6" height="18" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'scales' && (
        <>
          <path d="M7.5 7c0 3.2 2.5 5 5.5 5s5.5-1.8 5.5-5H7.5z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M6.5 12.5c0 3.2 2.8 5.2 6.5 5.2s6.5-2 6.5-5.2h-13z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M8 12.5h10" stroke={cutout} strokeWidth="1.2" />
          <rect x="9.5" y="19" width="7" height="18" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'feathers' && (
        <>
          <path d="M13 2.5c4.5 3.5 5.5 9.5 3 15.5H10C7.5 12 8.5 6 13 2.5z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M13 5v15M13 9l3-1.8M13 12l-3-1.8M13 14.5l2.8-1.5" stroke={cutout} strokeWidth="1.2" strokeLinecap="round" />
          <rect x="10.2" y="19" width="5.6" height="18" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'spots' && (
        <>
          <circle cx="10" cy="8.5" r="3.4" stroke={tip} strokeWidth="2.1" />
          <circle cx="16.5" cy="13.5" r="3.1" stroke={tip} strokeWidth="2" />
          <circle cx="9.2" cy="15.8" r="1.9" fill={tip} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'wood' && (
        <>
          <rect x="7" y="4.5" width="12" height="14.5" rx="1.8" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M9.5 6.5c1.5 3.5 1.5 7 0 10.5M13 6c1.8 4 1.8 7.5 0 11.5M16.2 6.5c1 3.5 1 7 0 10.5" stroke={cutout} strokeWidth="1.2" strokeLinecap="round" />
          <rect x="9" y="20" width="8" height="17" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'stone' && (
        <>
          <path d="M12.5 3.5L19 7.8l-1.5 9.2-8.2 1.5L6.5 11l6-7.5z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M12.5 4v7.5L18.5 8M12.5 11.5L7.5 11" stroke={cutout} strokeWidth="1.2" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'fabric' && (
        <>
          <rect x="7" y="4.5" width="12" height="14" rx="1.8" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M7.5 8.5h11M7.5 13h11M11 5v13M15 5v13" stroke={cutout} strokeWidth="1.2" />
          <rect x="9" y="19.5" width="8" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'brick' && (
        <>
          <rect x="6.5" y="5" width="13" height="13.5" rx="1.5" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M6.5 9.5h13M6.5 14h13M13 5v4.5M10 9.5V14M16 9.5V14M13 14v4.5" stroke={cutout} strokeWidth="1.2" />
          <rect x="9" y="19.5" width="8" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'metal' && (
        <>
          <rect x="7" y="4.5" width="12" height="14" rx="2" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M8.5 15.5l8.5-8.5M11.5 16.5l5.5-5.5" stroke={cutout} strokeWidth="1.5" strokeLinecap="round" />
          <rect x="9" y="19.5" width="8" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'leather' && (
        <>
          <rect x="7" y="4.5" width="12" height="14" rx="2.5" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <circle cx="10.2" cy="8.5" r="1.4" fill={cutout} />
          <circle cx="15.2" cy="9.2" r="1.3" fill={cutout} />
          <circle cx="12.6" cy="12.5" r="1.5" fill={cutout} />
          <circle cx="10" cy="15.2" r="1.2" fill={cutout} />
          <circle cx="15.8" cy="14.8" r="1.3" fill={cutout} />
          <rect x="9" y="19.5" width="8" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'smoke' && (
        <>
          <path d="M11 17.5c-2.5-1.5-2.5-4.5.5-6s3.2-4.5 1-7.5c2.8 1.8 4.2 5 2.4 8s-.8 4 1.6 5.5H11z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <rect x="9.5" y="19" width="7" height="18" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'geoShapes' && (
        <>
          <circle cx="9.8" cy="8.5" r="4.2" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M15.8 6l4.4 7.6h-8.8L15.8 6z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <rect x="6.8" y="13" width="6.2" height="5.5" rx="1" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'outlineShapes' && (
        <>
          <circle cx="10.2" cy="9" r="4.2" stroke={tip} strokeWidth="2" />
          <rect x="13" y="10.5" width="7" height="7" rx="1" stroke={tip} strokeWidth="2" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'hearts' && (
        <>
          <path d="M13 18.2c-.4-.3-6.5-4.4-6.5-8.7a3.8 3.8 0 016.5-2.6 3.8 3.8 0 016.5 2.6c0 4.3-6.1 8.4-6.5 8.7z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <rect x="9.8" y="19.5" width="6.4" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'arrows' && (
        <>
          <path d="M13 3.5l6.5 6.5-6.5 6.5v-4H6.5v-5H13v-4z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'halftone' && (
        <>
          <circle cx="8.5" cy="7" r="2.3" fill={tip} />
          <circle cx="16.5" cy="7" r="1.8" fill={tip} />
          <circle cx="12.5" cy="11.5" r="2.6" fill={tip} />
          <circle cx="8.2" cy="15.8" r="1.6" fill={tip} />
          <circle cx="16.8" cy="15.8" r="2.2" fill={tip} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'stripes' && (
        <>
          <path
            d="M6.5 7.5l3.2-2.8 3.3 2.8 3.3-2.8 3.2 2.8M6.5 12.2l3.2-2.8 3.3 2.8 3.3-2.8 3.2 2.8M6.5 16.8l3.2-2.8 3.3 2.8 3.3-2.8 3.2 2.8"
            stroke={tip}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'gridPattern' && (
        <>
          <rect x="7" y="4.5" width="5.5" height="5.5" rx="0.8" fill={tip} />
          <rect x="13.5" y="10.5" width="5.5" height="5.5" rx="0.8" fill={tip} />
          <rect x="13.5" y="4.5" width="5.5" height="5.5" rx="0.8" stroke={tip} strokeWidth="1.5" />
          <rect x="7" y="10.5" width="5.5" height="5.5" rx="0.8" stroke={tip} strokeWidth="1.5" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'hatch' && (
        <>
          <path d="M7 15.5L15.5 7M10.5 17L19 8.5M7 8.5L15.5 17M10.5 7L19 15.5" stroke={tip} strokeWidth="1.9" strokeLinecap="round" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'chains' && (
        <>
          <rect x="9" y="3.5" width="8" height="5.8" rx="2.9" stroke={tip} strokeWidth="2.1" />
          <line x1="13" y1="8.2" x2="13" y2="12.8" stroke={tip} strokeWidth="2.2" strokeLinecap="round" />
          <rect x="9" y="11.8" width="8" height="5.8" rx="2.9" stroke={tip} strokeWidth="2.1" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'fencing' && (
        <>
          <path
            d="M7 5.5l6 6 6-6M7 11.5l6 6 6-6M13 5.5l-6 6M13 5.5l6 6M13 11.5l-6 6M13 11.5l6 6"
            stroke={tip}
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'rope' && (
        <>
          <path d="M10.2 4.5l5.6 2.8M10.2 8.2l5.6 2.8M10.2 11.9l5.6 2.8M10.2 15.6l5.6 2.5" stroke={tip} strokeWidth="2.4" strokeLinecap="round" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'lace' && (
        <>
          <path d="M13 4l6 6.5-6 6.5-6-6.5L13 4z" stroke={tip} strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="13" cy="10.5" r="2.2" stroke={tip} strokeWidth="1.5" />
          <circle cx="13" cy="4" r="1.4" fill={tip} />
          <circle cx="19" cy="10.5" r="1.4" fill={tip} />
          <circle cx="7" cy="10.5" r="1.4" fill={tip} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'tileWork' && (
        <>
          <path d="M13 3.5l6 3.5v7l-6 3.5-6-3.5V7l6-3.5z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M13 10.5V17.5M13 10.5L7 7M13 10.5L19 7" stroke={cutout} strokeWidth="1.35" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'metalPlate' && (
        <>
          <rect x="6.5" y="4.5" width="13" height="14" rx="2" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M8.8 7.5l2.5 2.5M14.7 13l2.5 2.5M17.2 7.5l-2.5 2.5M11.3 13l-2.5 2.5" stroke={cutout} strokeWidth="1.7" strokeLinecap="round" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'quilt' && (
        <>
          <rect x="6.5" y="4.5" width="13" height="14" rx="2" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M13 4.5l6.5 7-6.5 7-6.5-7 6.5-7z" stroke={cutout} strokeWidth="1.3" />
          <circle cx="13" cy="11.5" r="1.5" fill={cutout} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'ink' && (
        <>
          <path d="M13 2L7.5 13.5 10 19h6l2.5-5.5L13 2z" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <line x1="13" y1="2.5" x2="13" y2="11.5" stroke={cutout} strokeWidth="1.2" />
          <circle cx="13" cy="12" r="1.6" fill={cutout} />
          <rect x="9.2" y="19.5" width="7.6" height="17.5" rx="1.6" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'marker' && (
        <>
          <path d="M9 5.5L17 2.2v8H9V5.5z" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <rect x="7" y="10.8" width="12" height="26.2" rx="2" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
          <rect x="7.5" y="14.8" width="11" height="3.2" fill={body} />
        </>
      )}
      {brush === 'pastel' && (
        <>
          <path d="M7.5 4.2h11v9.8h-11V4.2z" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <path d="M9.5 6.5h2M14.5 8.5h2M10.5 11h3" stroke={tipStroke} strokeWidth="1" strokeLinecap="round" />
          <rect x="7.5" y="14.5" width="11" height="22.5" rx="1.2" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
          <rect x="8" y="21" width="10" height="3.2" fill={body} />
        </>
      )}
      {brush === 'gouache' && (
        <>
          <rect x="6.5" y="3.2" width="13" height="10.5" rx="1.5" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <path d="M9.5 4v6M13 4v6M16.5 4v6" stroke={tipStroke} strokeWidth="1" />
          <rect x="7.5" y="14.2" width="11" height="4.8" fill={body} stroke={cutout} strokeWidth="0.8" />
          <rect x="9" y="19.5" width="8" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'paletteKnife' && (
        <>
          <path d="M13 2l5.5 9.5L15 17.5h-4l-3.5-6L13 2z" fill={tip} stroke={tipStroke} strokeWidth="0.7" />
          <line x1="13" y1="3.5" x2="13" y2="16" stroke={tipStroke} strokeWidth="1" />
          <rect x="11.5" y="17.5" width="3" height="4" fill={body} stroke={cutout} strokeWidth="0.6" />
          <rect x="9.2" y="21.5" width="7.6" height="15.5" rx="2" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'waterSurface' && (
        <>
          <path d="M5.5 8.5c2-2 4-2 6 0s4 2 6 0 2.5-1.5 3 0M5.5 13.5c2-2 4-2 6 0s4 2 6 0 2.5-1.5 3 0" stroke={tip} strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="16.5" cy="5.5" r="1.6" fill={tip} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'flowers' && (
        <>
          <circle cx="13" cy="6.2" r="2.8" fill={tip} />
          <circle cx="17.5" cy="9.6" r="2.8" fill={tip} />
          <circle cx="15.8" cy="14.8" r="2.8" fill={tip} />
          <circle cx="10.2" cy="14.8" r="2.8" fill={tip} />
          <circle cx="8.5" cy="9.6" r="2.8" fill={tip} />
          <circle cx="13" cy="11" r="2.4" fill={body} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'rain' && (
        <>
          <path d="M9.5 4.5l-2 6M14.5 3.5l-2.2 7.5M19 6l-2 6.5M12.5 13l-1.5 4.5" stroke={tip} strokeWidth="2.1" strokeLinecap="round" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'skin' && (
        <>
          <circle cx="10" cy="7" r="1.5" fill={tip} />
          <circle cx="15.5" cy="6.2" r="1.2" fill={tip} />
          <circle cx="13" cy="11" r="1.7" fill={tip} />
          <circle cx="8.5" cy="13" r="1.2" fill={tip} />
          <circle cx="17.2" cy="12.5" r="1.5" fill={tip} />
          <circle cx="12.5" cy="16" r="1.2" fill={tip} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'ribbons' && (
        <>
          <path d="M7 16C7 9.5 19 12.5 19 6.5" stroke={tip} strokeWidth="4.2" strokeLinecap="round" />
          <path d="M7 16C7 9.5 19 12.5 19 6.5" stroke={cutout} strokeWidth="1.2" strokeLinecap="round" />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'speechBubble' && (
        <>
          <path d="M13 4C8.6 4 5.5 6.8 5.5 10.2c0 2 1.2 3.8 3 4.9L7.6 18.2l3.4-1.6c.6.1 1.3.2 2 .2 4.4 0 7.5-2.8 7.5-6.6S17.4 4 13 4z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <circle cx="10.2" cy="10.2" r="1" fill={cutout} />
          <circle cx="13" cy="10.2" r="1" fill={cutout} />
          <circle cx="15.8" cy="10.2" r="1" fill={cutout} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'fire' && (
        <>
          <path d="M13 2.5c2.2 3.4 6 5.8 6 10.2 0 3.3-2.6 5.8-6 5.8s-6-2.5-6-5.8c0-2.6 1.5-4.7 2.8-6.4.1 1.8.8 2.8 1.6 3.2-.4-2.5.4-5 1.6-7z" fill={tip} stroke={tipStroke} strokeWidth="0.6" />
          <path d="M13 10.5c1.2 1.6 2.5 2.8 2.5 4.4a2.5 2.5 0 0 1-5 0c0-1.6 1.3-2.8 2.5-4.4z" fill={body} />
          <rect x="9.5" y="20" width="7" height="17" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'bokeh' && (
        <>
          <circle cx="10.5" cy="9" r="4.2" stroke={tip} strokeWidth="1.8" fill={tip} fillOpacity="0.28" />
          <circle cx="16.2" cy="13.5" r="3.4" stroke={tip} strokeWidth="1.6" fill={tip} fillOpacity="0.22" />
          <circle cx="15.5" cy="5.8" r="1.6" fill={tip} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {brush === 'splatter' && (
        <>
          <circle cx="13" cy="11" r="3.4" fill={tip} />
          <circle cx="8" cy="6.5" r="1.5" fill={tip} />
          <circle cx="18.2" cy="7.5" r="1.3" fill={tip} />
          <circle cx="18" cy="15.2" r="1.6" fill={tip} />
          <circle cx="7.8" cy="15" r="1.2" fill={tip} />
          <circle cx="13" cy="4.5" r="1.2" fill={tip} />
          <rect x="9.5" y="19.5" width="7" height="17.5" rx="1.5" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
    </svg>
  );
};

export const UtilitySilhouetteIcon: React.FC<{
  tool: UtilityToolType;
  active: boolean;
  className?: string;
}> = ({ tool, active, className }) => {
  const body = 'var(--studio-tool-body, #FFFFFF)';
  const accent = active
    ? 'var(--studio-tool-accent-active, #141418)'
    : 'var(--studio-tool-accent, #24242B)';
  const barrelRim = 'var(--studio-tool-rim, rgba(20,20,24,0.55))';
  const cutout = 'var(--studio-tool-cutout, #141418)';

  return (
    <svg
      width="26"
      height="38"
      viewBox="0 0 26 38"
      preserveAspectRatio="xMidYMax meet"
      fill="none"
      className={className ?? 'shrink-0'}
      aria-hidden="true"
    >
      {tool === 'blend' && (
        <>
          <path
            d="M13 3C10.2 7.8 7.5 11.8 7.5 15.6a5.5 5.5 0 0 0 11 0C18.5 11.8 15.8 7.8 13 3Z"
            fill={body}
            stroke={cutout}
            strokeWidth="0.9"
          />
          <path d="M10.5 15.8a2.5 2.5 0 0 0 2.5 2.4" stroke={cutout} strokeWidth="1.4" strokeLinecap="round" />
          <rect x="9.2" y="22" width="7.6" height="15" rx="1.6" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
      {tool === 'eraser' && (
        <>
          <rect x="6" y="7" width="14" height="9" rx="2" fill={body} stroke={cutout} strokeWidth="0.9" />
          <rect x="6" y="17" width="14" height="20" rx="1.8" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
          <line x1="6.5" y1="22" x2="19.5" y2="22" stroke={barrelRim} strokeWidth="1.3" />
        </>
      )}
      {tool === 'fill' && (
        <>
          <path
            d="M7.5 12.5l6.8-6.8a1.5 1.5 0 0 1 2.1 0l4.6 4.6a1.5 1.5 0 0 1 0 2.1l-6.8 6.8a2 2 0 0 1-2.8 0l-3.9-3.9a2 2 0 0 1 0-2.8Z"
            fill={body}
            stroke={cutout}
            strokeWidth="0.9"
          />
          <path
            d="M19.5 17.2c-1.1 1.6-2 3-2 4.1a2 2 0 0 0 4 0c0-1.1-.9-2.5-2-4.1Z"
            fill={body}
            stroke={cutout}
            strokeWidth="0.8"
          />
          <rect x="8.5" y="23" width="7.5" height="14" rx="1.6" fill={accent} stroke={barrelRim} strokeWidth="0.9" />
        </>
      )}
    </svg>
  );
};

const MAX_PREVIEW_CACHE = 360;
const eraserPreviewCache = new Map<string, HTMLCanvasElement>();
const strokePreviewCache = new Map<string, HTMLCanvasElement>();
const footprintPreviewCache = new Map<string, HTMLCanvasElement>();

function putPreviewCache(
  cache: Map<string, HTMLCanvasElement>,
  key: string,
  canvas: HTMLCanvasElement
): void {
  if (cache.size >= MAX_PREVIEW_CACHE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, canvas);
}

// Budgeted requestAnimationFrame queue so visible brush previews paint in 1–2 frames without stalling touch input
interface PreviewTaskEntry {
  cancelled: boolean;
  run: () => void;
}
let previewTaskQueue: PreviewTaskEntry[] = [];
let previewRafId: number | null = null;

function flushPreviewQueue() {
  previewRafId = null;
  const start = performance.now();
  let ranAny = false;
  while (previewTaskQueue.length > 0) {
    if (ranAny && performance.now() - start > 8) {
      previewRafId = requestAnimationFrame(flushPreviewQueue);
      return;
    }
    const entry = previewTaskQueue.shift();
    if (!entry || entry.cancelled) continue;
    entry.run();
    ranAny = true;
  }
}

function enqueuePreviewTask(run: () => void): () => void {
  const entry: PreviewTaskEntry = { cancelled: false, run };
  previewTaskQueue.push(entry);
  if (previewRafId === null) {
    previewRafId = requestAnimationFrame(flushPreviewQueue);
  }
  return () => {
    entry.cancelled = true;
    if (previewTaskQueue.length > 32) {
      previewTaskQueue = previewTaskQueue.filter((item) => !item.cancelled);
    }
  };
}

/**
 * Live canvas eraser preview (cached offscreen for instant 0ms category switching):
 * paints a shaded strip over a subtle transparency grid and carves through it
 * using the real brush engine's eraser style (Hard, Soft, Kneaded, Textured).
 */
const EraserStrokeSample: React.FC<{
  eraserStyle: EraserStyle;
  settings: ToolSettings;
  compact?: boolean;
}> = ({ eraserStyle, settings, compact = false }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cacheKey = `v2|${eraserStyle}|${compact ? 1 : 0}`;
    const cached = eraserPreviewCache.get(cacheKey);
    if (cached) {
      ctx.drawImage(cached, 0, 0);
      return;
    }

    let cancelled = false;
    const cancelTask = enqueuePreviewTask(() => {
      if (cancelled) return;
      const liveCanvas = ref.current;
      if (!liveCanvas) return;
      const liveCtx = liveCanvas.getContext('2d');
      if (!liveCtx) return;

      const hit = eraserPreviewCache.get(cacheKey);
      if (hit) {
        liveCtx.clearRect(0, 0, w, h);
        liveCtx.drawImage(hit, 0, 0);
        return;
      }

      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const octx = offscreen.getContext('2d');
      if (!octx) return;

      // Paint subtle transparency checkerboard backdrop inside a rounded pill area
      const padX = 6;
      const barH = compact ? 18 : 20;
      const barY = Math.round((h - barH) / 2);
      const barW = w - padX * 2;
      const radius = barH / 2;

      octx.save();
      octx.beginPath();
      octx.roundRect(padX, barY, barW, barH, radius);
      octx.clip();

      const cell = 5;
      for (let cy = barY; cy < barY + barH; cy += cell) {
        for (let cx = padX; cx < padX + barW; cx += cell) {
          const even = (Math.floor((cx - padX) / cell) + Math.floor((cy - barY) / cell)) % 2 === 0;
          octx.fillStyle = even ? '#E5E7EB' : '#D4D6DE';
          octx.fillRect(cx, cy, cell, cell);
        }
      }

      // Create offscreen paint strip so destination-out reveals the checkerboard cleanly
      const paintCanvas = document.createElement('canvas');
      paintCanvas.width = w;
      paintCanvas.height = h;
      const pctx = paintCanvas.getContext('2d');
      if (pctx) {
        const grad = pctx.createLinearGradient(padX, 0, padX + barW, 0);
        grad.addColorStop(0, '#D46246');
        grad.addColorStop(0.5, '#E2B49A');
        grad.addColorStop(1, '#7D8FA8');
        pctx.fillStyle = grad;
        pctx.fillRect(padX, barY, barW, barH);

        // Render real eraser stroke mask on a temp mask canvas
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = w;
        maskCanvas.height = h;
        const mctx = maskCanvas.getContext('2d');
        if (mctx) {
          const previewSettings: ToolSettings = {
            ...settingsRef.current,
            eraserStyle,
            size: eraserStyle === 'soft' ? 16 : eraserStyle === 'kneaded' ? 17 : 13,
            opacity: 1,
            taper: 0.14,
            thinness: 0.1,
            smoothing: 0.25,
            streamline: 0,
          };
          const startX = padX + 24;
          const endX = padX + barW - 24;
          const midY = h * 0.5;
          const seed =
            eraserStyle === 'textured' ? 911 : eraserStyle === 'kneaded' ? 733 : 511;
          const session = createStrokeSession(
            'eraser',
            '#000000',
            previewSettings,
            startX,
            midY,
            0.62,
            'pen',
            100,
            w,
            h,
            'off',
            seed
          );
          stampInitialPoint(mctx, session);
          const steps = 18;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const x = startX + (endX - startX) * t;
            const y = midY + Math.sin(t * Math.PI * 2) * 2.4;
            const pressure =
              eraserStyle === 'kneaded' ? 0.35 + t * 0.45 : 0.72 + Math.sin(t * Math.PI) * 0.22;
            renderStrokeSegment(mctx, session, x, y, pressure, 100 + i * 16);
          }
          finishStrokeTaper(mctx, session);

          pctx.globalCompositeOperation = 'destination-out';
          pctx.drawImage(maskCanvas, 0, 0);
        }

        octx.drawImage(paintCanvas, 0, 0);
      }

      octx.restore();

      // Subtle crisp pill border
      octx.strokeStyle = 'rgba(20,20,24,0.16)';
      octx.lineWidth = 1;
      octx.beginPath();
      octx.roundRect(padX + 0.5, barY + 0.5, barW - 1, barH - 1, radius);
      octx.stroke();

      putPreviewCache(eraserPreviewCache, cacheKey, offscreen);
      liveCtx.clearRect(0, 0, w, h);
      liveCtx.drawImage(offscreen, 0, 0);
    });

    return () => {
      cancelled = true;
      cancelTask();
    };
  }, [eraserStyle, compact]);

  return (
    <canvas
      ref={ref}
      width={240}
      height={32}
      className={`w-full ${compact ? 'h-[22px]' : 'h-[26px]'} block`}
    />
  );
};

const BlendModeBadge: React.FC<{ mode: BlendToolMode; active: boolean }> = ({ mode, active }) => (
  <div
    className={`w-[42px] h-[34px] rounded-lg bg-[#F3F4F6] border shrink-0 flex items-center justify-center overflow-hidden ${
      active ? 'border-[#E85D3F]/80' : 'border-black/10'
    }`}
  >
    {mode === 'smudge' ? (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <linearGradient id="smudgeBadgeGrad" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#E85D3F" stopOpacity="0.95" />
            <stop offset="52%" stopColor="#D97757" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#6366F1" stopOpacity="0.24" />
          </linearGradient>
        </defs>
        <path
          d="M7 22 C13 12, 22 10, 35 16 C28 21, 18 25, 7 22 Z"
          fill="url(#smudgeBadgeGrad)"
        />
        <circle cx="11" cy="19" r="3.4" fill="var(--ink)" opacity="0.82" />
      </svg>
    ) : mode === 'watercolor' ? (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <radialGradient id="wcBlendRose" cx="38%" cy="52%" r="48%">
            <stop offset="0%" stopColor="#E11D48" stopOpacity="0.9" />
            <stop offset="60%" stopColor="#F43F5E" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#F43F5E" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="wcBlendAqua" cx="65%" cy="48%" r="50%">
            <stop offset="0%" stopColor="#0284C7" stopOpacity="0.9" />
            <stop offset="58%" stopColor="#38BDF8" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="15" cy="18" r="12" fill="url(#wcBlendRose)" />
        <circle cx="27" cy="16" r="12" fill="url(#wcBlendAqua)" />
        <circle cx="21" cy="17" r="4.5" fill="#0369A1" opacity="0.25" />
      </svg>
    ) : mode === 'stipple' ? (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <circle cx="9.5" cy="18" r="2.3" fill="var(--ink)" opacity="0.94" />
        <circle cx="14" cy="12.5" r="1.9" fill="var(--ink)" opacity="0.84" />
        <circle cx="15" cy="22.5" r="2.0" fill="var(--ink)" opacity="0.86" />
        <circle cx="19.5" cy="16.5" r="1.6" fill="var(--ink)" opacity="0.74" />
        <circle cx="21" cy="21.5" r="1.35" fill="var(--ink)" opacity="0.66" />
        <circle cx="24.5" cy="11.5" r="1.25" fill="var(--ink)" opacity="0.58" />
        <circle cx="26.5" cy="18" r="1.4" fill="var(--ink)" opacity="0.5" />
        <circle cx="29" cy="23" r="1.1" fill="var(--ink)" opacity="0.42" />
        <circle cx="32" cy="14.5" r="1.05" fill="var(--ink)" opacity="0.34" />
        <circle cx="34.5" cy="19.5" r="0.9" fill="var(--ink)" opacity="0.26" />
      </svg>
    ) : mode === 'grain' ? (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <linearGradient id="grainBadgeGrad" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.88" />
            <stop offset="55%" stopColor="var(--ink)" stopOpacity="0.46" />
            <stop offset="100%" stopColor="var(--ink)" stopOpacity="0.08" />
          </linearGradient>
        </defs>
        <rect x="6" y="12" width="29" height="10" rx="5" fill="url(#grainBadgeGrad)" />
        <g fill="#F3F4F6" opacity="0.85">
          <rect x="13" y="13" width="2" height="2" rx="0.5" />
          <rect x="17" y="17" width="2.2" height="2" rx="0.5" />
          <rect x="20" y="13.5" width="2" height="2.2" rx="0.5" />
          <rect x="23" y="18.5" width="2.5" height="2" rx="0.5" />
          <rect x="26" y="14" width="2.4" height="2.4" rx="0.5" />
          <rect x="29" y="17" width="2.6" height="2.6" rx="0.5" />
          <rect x="15.5" y="19.5" width="1.8" height="1.8" rx="0.4" />
          <rect x="21.5" y="16" width="1.8" height="1.8" rx="0.4" />
        </g>
      </svg>
    ) : (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <radialGradient id="blurBadgeGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.9" />
            <stop offset="48%" stopColor="#60A5FA" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="21" cy="17" r="13" fill="url(#blurBadgeGrad)" />
        <circle cx="21" cy="17" r="5" fill="#1D4ED8" opacity="0.45" />
      </svg>
    )}
  </div>
);

const EraserStyleBadge: React.FC<{ styleId: EraserStyle; active: boolean }> = ({
  styleId,
  active,
}) => (
  <div
    className={`w-[42px] h-[34px] rounded-lg bg-[#F3F4F6] border shrink-0 flex items-center justify-center overflow-hidden ${
      active ? 'border-[#E85D3F]/80' : 'border-black/10'
    }`}
  >
    {styleId === 'hard' && (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <circle cx="21" cy="17" r="9.5" fill="var(--ink)" />
      </svg>
    )}
    {styleId === 'soft' && (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <radialGradient id="softEraserBadge" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.92" />
            <stop offset="50%" stopColor="var(--ink)" stopOpacity="0.4" />
            <stop offset="100%" stopColor="var(--ink)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="21" cy="17" r="12.5" fill="url(#softEraserBadge)" />
      </svg>
    )}
    {styleId === 'kneaded' && (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <radialGradient id="kneadedEraserBadge" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.52" />
            <stop offset="72%" stopColor="var(--ink)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--ink)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse
          cx="21"
          cy="17"
          rx="12"
          ry="8"
          transform="rotate(-18 21 17)"
          fill="url(#kneadedEraserBadge)"
          stroke="var(--ink)"
          strokeOpacity="0.38"
          strokeWidth="0.9"
          strokeDasharray="2.5 2"
        />
      </svg>
    )}
    {styleId === 'textured' && (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <g fill="var(--ink)">
          <circle cx="21" cy="17" r="3.4" opacity="0.9" />
          <circle cx="16" cy="14" r="2.1" opacity="0.76" />
          <circle cx="26" cy="15" r="2.2" opacity="0.8" />
          <circle cx="17" cy="21" r="2.3" opacity="0.72" />
          <circle cx="25" cy="21" r="1.9" opacity="0.7" />
          <circle cx="12.5" cy="18" r="1.3" opacity="0.48" />
          <circle cx="29.5" cy="18.5" r="1.4" opacity="0.5" />
          <circle cx="21" cy="10.5" r="1.5" opacity="0.55" />
          <circle cx="20.5" cy="23.5" r="1.4" opacity="0.52" />
          <circle cx="14.5" cy="11.5" r="1.0" opacity="0.38" />
          <circle cx="27.5" cy="11.5" r="1.1" opacity="0.4" />
        </g>
      </svg>
    )}
  </div>
);


function getStrokePreviewColor(brush: BrushToolType, userColor: string): string {
  if (brush === 'grass') return '#2E8B45';
  if (brush === 'water') return '#0284C7';
  if (brush === 'light') return '#D97706';
  if (brush === 'bubbles') return '#0284C7';
  if (brush === 'sparkles') return '#D97706';
  if (brush === 'stars') return '#D97706';
  if (brush === 'clouds') return '#64748B';
  if (brush === 'leaves') return '#16A34A';
  if (brush === 'foliage') return '#059669';
  if (brush === 'bark') return '#7C5438';
  if (brush === 'sand') return '#B4833E';
  if (brush === 'snow') return '#0284C7';
  if (brush === 'scales') return '#0F766E';
  if (brush === 'feathers') return '#475569';
  if (brush === 'spots') return '#B4691E';
  if (brush === 'wood') return '#8D562E';
  if (brush === 'stone') return '#4B5563';
  if (brush === 'fabric') return '#2563EB';
  if (brush === 'brick') return '#B94730';
  if (brush === 'metal') return '#475569';
  if (brush === 'leather') return '#854D2E';
  if (brush === 'smoke') return '#475569';
  if (brush === 'geoShapes') return '#DB2777';
  if (brush === 'outlineShapes') return '#2563EB';
  if (brush === 'hearts') return '#E11D48';
  if (brush === 'arrows') return '#D97706';
  if (brush === 'halftone') return '#9333EA';
  if (brush === 'stripes') return '#059669';
  if (brush === 'gridPattern') return '#0284C7';
  if (brush === 'hatch') return '#EA580C';
  if (brush === 'chains') return '#475569';
  if (brush === 'fencing') return '#475569';
  if (brush === 'rope') return '#A16227';
  if (brush === 'lace') return '#DB2777';
  if (brush === 'tileWork') return '#0D9488';
  if (brush === 'metalPlate') return '#475569';
  if (brush === 'quilt') return '#DB2777';
  if (brush === 'ink') return '#141418';
  if (brush === 'marker') return '#0284C7';
  if (brush === 'pastel') return '#DB2777';
  if (brush === 'gouache') return '#EA580C';
  if (brush === 'paletteKnife') return '#DC2626';
  if (brush === 'waterSurface') return '#0284C7';
  if (brush === 'flowers') return '#E11D48';
  if (brush === 'rain') return '#2563EB';
  if (brush === 'skin') return '#B86E4E';
  if (brush === 'ribbons') return '#9333EA';
  if (brush === 'speechBubble') return '#334155';
  if (brush === 'fire') return '#EA580C';
  if (brush === 'bokeh') return '#D97706';
  if (brush === 'splatter') return '#7C3AED';
  const upper = userColor.toUpperCase();
  if (
    upper === '#FFFFFF' ||
    upper === '#F4F4F6' ||
    upper === '#ECEEF2' ||
    upper === '#F8F9FB' ||
    upper === '#FAFAFA'
  ) {
    return '#141418';
  }
  return userColor;
}

let glazePreviewScratchCanvas: HTMLCanvasElement | null = null;
let glazePreviewScratchCtx: CanvasRenderingContext2D | null = null;

function renderRealisticPreviewPass(
  targetCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  brush: BrushToolType,
  previewHex: string,
  previewSettings: ToolSettings,
  seed: number,
  points: { x: number; y: number; pressure: number; dt: number; tiltX?: number; tiltY?: number }[],
  skipFinishTaper = false
): void {
  const isGlaze = Boolean(previewSettings.shaderParams?.enabled && previewSettings.shaderParams?.strokeGlazeMode);
  let passCanvas: HTMLCanvasElement | null = null;
  let drawCtx: CanvasRenderingContext2D = targetCtx;
  if (isGlaze) {
    if (!glazePreviewScratchCanvas) {
      glazePreviewScratchCanvas = document.createElement('canvas');
      glazePreviewScratchCanvas.width = w;
      glazePreviewScratchCanvas.height = h;
      glazePreviewScratchCtx = glazePreviewScratchCanvas.getContext('2d');
    } else if (glazePreviewScratchCanvas.width !== w || glazePreviewScratchCanvas.height !== h) {
      glazePreviewScratchCanvas.width = w;
      glazePreviewScratchCanvas.height = h;
    }
    if (glazePreviewScratchCtx) {
      passCanvas = glazePreviewScratchCanvas;
      drawCtx = glazePreviewScratchCtx;
      drawCtx.clearRect(0, 0, w, h);
    }
  }

  let tMs = 100;
  const firstTilt =
    points[0].tiltX !== undefined || points[0].tiltY !== undefined
      ? { tiltX: points[0].tiltX ?? 0, tiltY: points[0].tiltY ?? 0, twist: 0 }
      : undefined;
  const session = createStrokeSession(
    brush,
    previewHex,
    previewSettings,
    points[0].x,
    points[0].y,
    points[0].pressure,
    'pen',
    tMs,
    w,
    h,
    'off',
    seed,
    firstTilt
      ? { sPen: { tiltEnabled: true, tiltStrength: 0.78, initialSample: firstTilt } }
      : undefined
  );
  stampInitialPoint(drawCtx, session);
  for (let i = 1; i < points.length; i++) {
    tMs += points[i].dt;
    const pt = points[i];
    const ptTilt =
      pt.tiltX !== undefined || pt.tiltY !== undefined
        ? { tiltX: pt.tiltX ?? 0, tiltY: pt.tiltY ?? 0, twist: 0 }
        : undefined;
    renderStrokeSegment(drawCtx, session, pt.x, pt.y, pt.pressure, tMs, undefined, ptTilt);
  }
  if (!skipFinishTaper) {
    finishStrokeTaper(drawCtx, session);
  }

  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  if (passCanvas) {
    targetCtx.globalAlpha = previewSettings.opacity;
    targetCtx.drawImage(passCanvas, 0, 0);
  }
  targetCtx.restore();
}

const HorizontalStrokeSample: React.FC<{
  brush: BrushToolType;
  stampStyle: BrushStampStyle;
  settings: ToolSettings;
  color: string;
  compact?: boolean;
  monochrome?: boolean;
  darkTheme?: boolean;
  previewShape?: TayasuiStrokePreset['previewShape'];
}> = React.memo(({ brush, stampStyle, settings, color, compact = false, monochrome = false, darkTheme, previewShape }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [assetTick, setAssetTick] = useState(0);
  const isDarkTheme =
    darkTheme !== undefined
      ? darkTheme
      : typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

  const sp = settings.shaderParams;
  const tipImageUrl = sp?.tipImageDataUrl;
  const grainImageUrl = sp?.grainImageDataUrl;
  const dualTipImageUrl = sp?.dualTipImageDataUrl;

  useEffect(() => {
    if (!tipImageUrl && !grainImageUrl && !dualTipImageUrl) return;
    let alive = true;
    const bump = () => {
      if (alive) setAssetTick((n) => n + 1);
    };
    if (tipImageUrl) preloadCustomBrushTip(tipImageUrl, bump);
    if (grainImageUrl) preloadCustomBrushTip(grainImageUrl, bump);
    if (dualTipImageUrl) preloadCustomBrushTip(dualTipImageUrl, bump);
    return () => {
      alive = false;
    };
  }, [tipImageUrl, grainImageUrl, dualTipImageUrl]);

  const isClearWater = Boolean(sp?.clearWaterMode);
  const isWaterLift = Boolean(sp?.waterLiftMode);
  const kritaRole = sp?.kritaPresetRole;
  const previewHex = isClearWater
    ? isDarkTheme
      ? '#7DD3FC'
      : '#38BDF8'
    : isWaterLift
    ? '#141418'
    : kritaRole === 'smudge'
    ? '#F3BE68'
    : monochrome
    ? isDarkTheme
      ? '#F2F3F7'
      : '#141418'
    : getStrokePreviewColor(brush, color);
  const multiSig =
    !monochrome && settings.multiColorEnabled
      ? `${settings.multiColorMode ?? 'gradient'}:${settings.multiColorOrientation ?? 'horizontal'}:${(settings.multiColors ?? []).join(',')}`
      : '0';
  const tipUrlSig = tipImageUrl ? `${tipImageUrl.length}:${tipImageUrl.slice(-24)}` : '';
  const grainUrlSig = grainImageUrl ? `${grainImageUrl.length}:${grainImageUrl.slice(-24)}` : '';
  const dualTipUrlSig = dualTipImageUrl ? `${dualTipImageUrl.length}:${dualTipImageUrl.slice(-24)}` : '';
  const shaderSig = sp?.enabled
    ? `v18:${previewShape ?? ''}:${kritaRole ?? ''}:${sp.clearWaterMode ? 1 : 0}:${sp.waterLiftMode ? 1 : 0}:${sp.sketchesPatternId ?? ''}:${sp.tipShape ?? ''}:${sp.proceduralTipId ?? ''}:${tipUrlSig}:${grainUrlSig}:${sp.dualBrushEnabled ? 1 : 0}:${sp.dualTipId ?? ''}:${dualTipUrlSig}:${sp.grainTextureId ?? ''}:${sp.spacing}:${sp.stippleDotRatio ?? 0}:${sp.roundness}:${sp.hardness}:${sp.minSize ?? ''}:${sp.pressureSize ?? ''}:${sp.pressureCurveGamma ?? 1}:${sp.nibAngleMode ?? ''}:${sp.angle}:${sp.grainDepth}:${sp.grainContrast ?? 1}:${sp.grainBrightness ?? 0}:${sp.toothSoftness ?? 0.35}:${sp.grainScale ?? 1}:${sp.scatter}:${sp.sizeJitter}:${sp.opacityJitter}:${sp.angleJitter}:${sp.strokeGlazeMode ? 1 : 0}:${sp.velocityToDryBreak ?? 0}:${sp.dwellBleed ?? 0}:${sp.entryDwell ?? 0}:${sp.exitDwell ?? 0}:${sp.dilutionFade ?? 0}:${sp.wedgeTaper ?? 0}:${sp.impastoDepth ?? 0}:${settings.size}:${settings.opacity}:${settings.taper ?? 0}:${settings.thinness ?? 0}:${settings.nozzleMode ?? ''}:${settings.wetness ?? 0}:${settings.bristleSpread ?? 0}`
    : `v18:${previewShape ?? ''}:${settings.size}:${settings.opacity}:${settings.taper ?? 0}:${settings.thinness ?? 0}:${settings.nozzleMode ?? ''}:${settings.wetness ?? 0}:${settings.bristleSpread ?? 0}`;

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Wait for async custom tip / grain PNGs to finish decoding so we never render or cache a fallback circle
    if (!isCustomBrushAssetsReady(sp)) {
      return;
    }

    const cacheKey = `${brush}|${stampStyle}|${previewHex}|${compact ? 1 : 0}|${monochrome ? 1 : 0}|${isDarkTheme ? 1 : 0}|${multiSig}|${shaderSig}|${assetTick}`;
    const cached = strokePreviewCache.get(cacheKey);
    if (cached) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(cached, 0, 0);
      return;
    }

    let cancelled = false;
    const cancelTask = enqueuePreviewTask(() => {
      if (cancelled) return;
      const liveCanvas = ref.current;
      if (!liveCanvas) return;
      const liveCtx = liveCanvas.getContext('2d');
      if (!liveCtx) return;

      const hit = strokePreviewCache.get(cacheKey);
      if (hit) {
        liveCtx.clearRect(0, 0, w, h);
        liveCtx.drawImage(hit, 0, 0);
        return;
      }

      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const octx = offscreen.getContext('2d');
      if (!octx) return;

      const isGeoTile = isGeometricTileTool(brush, stampStyle);
      const isGeoPath = isPathGeometricTool(brush, stampStyle);
      const curSettings = settingsRef.current;
      const sp = curSettings.shaderParams;
      const hasShaderPreset = Boolean(sp?.enabled && !isGeoTile && !isGeoPath && brush !== 'speechBubble');

      const isPencilPreview = hasShaderPreset && brush === 'pencil';
      const isSketchCharcoalPreview =
        hasShaderPreset && brush === 'charcoal' && curSettings.size <= 22;
      const isFineLeadPreview = isPencilPreview && curSettings.size <= 3.1;
      const isFlatShaderPencilPreview =
        isPencilPreview &&
        (sp?.proceduralTipId === 'flatGraphiteBlade' || sp?.nibAngleMode === 'fixedAngle');
      const isShadingPencilPreview =
        isPencilPreview && !isFlatShaderPencilPreview && curSettings.size >= 10;
      const isWideFeathered =
        hasShaderPreset &&
        (brush === 'airbrush' || sp?.proceduralTipId === 'softAirbrush' || sp?.grainTextureId === 'noiseSpeckleGrit');

      const rawPreviewSize = isFineLeadPreview
        ? Math.max(3.6, curSettings.size * 1.48)
        : isFlatShaderPencilPreview
        ? Math.min(20, Math.max(15, curSettings.size * 0.78))
        : isShadingPencilPreview
        ? Math.min(19.5, curSettings.size * 0.76)
        : isPencilPreview
        ? Math.max(4.8, curSettings.size * 1.24)
        : isSketchCharcoalPreview
        ? Math.max(13.5, curSettings.size * 0.9)
        : curSettings.size * 0.64;
      const rolledPreviewSize =
        rawPreviewSize > 17
          ? 17 + Math.log2(1 + (rawPreviewSize - 17) / 14) * 4.4
          : rawPreviewSize;
      const previewMaxSize = isPencilPreview ? 22 : isWideFeathered ? 22 : 25;
      const scaledShaderSize = hasShaderPreset
        ? Math.min(previewMaxSize, Math.max(3.2, rolledPreviewSize))
        : 0;

      const baseSize = hasShaderPreset
        ? scaledShaderSize
        : isGeoTile
        ? 22
        : isGeoPath
        ? brush === 'fencing'
          ? 18
          : 17
        : brush === 'airbrush'
        ? 24
        : brush === 'clouds' || brush === 'smoke' || brush === 'waterSurface'
        ? 18
        : brush === 'pen' || brush === 'pencil' || brush === 'ink'
        ? 8.5
        : brush === 'water' || brush === 'light' || brush === 'marker'
        ? 20
        : brush === 'bubbles' ||
          brush === 'stars' ||
          brush === 'sparkles' ||
          brush === 'bokeh' ||
          brush === 'splatter' ||
          brush === 'flowers' ||
          brush === 'rain' ||
          brush === 'speechBubble' ||
          brush === 'fire' ||
          brush === 'leaves' ||
          brush === 'foliage' ||
          brush === 'snow' ||
          brush === 'feathers' ||
          brush === 'spots' ||
          brush === 'scales' ||
          brush === 'brick' ||
          brush === 'geoShapes' ||
          brush === 'outlineShapes' ||
          brush === 'hearts' ||
          brush === 'arrows' ||
          brush === 'halftone' ||
          brush === 'stripes' ||
          brush === 'gridPattern' ||
          brush === 'hatch'
        ? 13
        : brush === 'grass'
        ? 12
        : brush === 'bark' ||
          brush === 'wood' ||
          brush === 'stone' ||
          brush === 'fabric' ||
          brush === 'metal' ||
          brush === 'leather' ||
          brush === 'sand' ||
          brush === 'skin' ||
          brush === 'ribbons' ||
          brush === 'fur'
        ? 15
        : brush === 'charcoal' ||
          brush === 'pastel' ||
          brush === 'oil' ||
          brush === 'acrylic' ||
          brush === 'gouache' ||
          brush === 'paletteKnife'
        ? 20
        : 15;

      const previewSettings: ToolSettings = {
        ...curSettings,
        multiColorEnabled: monochrome ? false : curSettings.multiColorEnabled,
        stampStyle,
        nozzleMode: hasShaderPreset
          ? curSettings.nozzleMode
          : brush === 'airbrush'
          ? stampStyle === 'flat'
            ? 'mist'
            : stampStyle === 'textured'
            ? 'spatter'
            : 'cone'
          : curSettings.nozzleMode,
        shaderParams: curSettings.shaderParams,
        size: hasShaderPreset
          ? Math.max(2.4, baseSize * (compact ? 0.94 : 1))
          : compact
          ? baseSize * 0.9
          : baseSize,
        opacity: hasShaderPreset
          ? Math.max(0.28, curSettings.opacity)
          : Math.max(0.84, curSettings.opacity),
        taper: hasShaderPreset
          ? curSettings.taper
          : isGeoTile || isGeoPath || brush === 'speechBubble'
          ? 0.06
          : brush === 'grass' ||
            brush === 'bubbles' ||
            brush === 'stars' ||
            brush === 'bokeh' ||
            brush === 'flowers' ||
            brush === 'brick' ||
            brush === 'fabric' ||
            brush === 'scales' ||
            brush === 'geoShapes' ||
            brush === 'outlineShapes' ||
            brush === 'hearts' ||
            brush === 'arrows' ||
            brush === 'halftone' ||
            brush === 'stripes' ||
            brush === 'gridPattern' ||
            brush === 'hatch'
          ? 0.16
          : 0.72,
        thinness: hasShaderPreset
          ? curSettings.thinness
          : isGeoTile || isGeoPath || brush === 'speechBubble'
          ? 0.08
          : 0.32,
      };

      const seed =
        700 +
        (stampStyle === 'flat' ? 23 : stampStyle === 'textured' ? 53 : stampStyle === 'fine' ? 7 : stampStyle === 'block' ? 37 : 0) +
        Math.round((sp?.scatter ?? 0) * 19 + (sp?.angle ?? 0) * 3);

      if (brush === 'speechBubble') {
        const singleSession = createStrokeSession(
          brush,
          previewHex,
          { ...previewSettings, size: compact ? 14.5 : 16 },
          w * 0.5,
          h * 0.52,
          0.92,
          'pen',
          100,
          w,
          h,
          'off',
          seed
        );
        stampInitialPoint(octx, singleSession);
      } else if (hasShaderPreset && sp) {
        // Enable single-pass opacity compositing for EVERY brush preview (not only strokeGlazeMode)
        // since brushEngine applies session.opacity once at the layer/pass composite level.
        const passPreviewSettings: ToolSettings = {
          ...previewSettings,
          shaderParams: {
            ...sp,
            strokeGlazeMode: sp.strokeGlazeMode,
          },
        };
        const renderCurve = (
          curvePts: { x: number; y: number; pressure: number; dt: number; tiltX?: number; tiltY?: number }[],
          curveSeed: number
        ) => {
          const scratch = getPreviewCurveScratch(w, h);
          if (!scratch) return;
          const { canvas: buf, ctx: bctx } = scratch;
          renderRealisticPreviewPass(
            bctx,
            w,
            h,
            brush,
            previewHex,
            {
              ...passPreviewSettings,
              shaderParams: { ...sp, strokeGlazeMode: false },
            },
            curveSeed,
            curvePts,
            true
          );
          const isWetWatercolor =
            brush === 'water' && !isClearWater && !isWaterLift && (curSettings.wetness ?? 0) > 0.35;
          octx.save();
          octx.imageSmoothingEnabled = true;
          octx.imageSmoothingQuality = 'high';
          if (kritaRole === 'eraser') {
            // Authentic eraser preview: checkerboard strip revealed through an ink band by the actual brush tip
            const band = document.createElement('canvas');
            band.width = w;
            band.height = h;
            const bctx2 = band.getContext('2d');
            if (bctx2) {
              const bx = Math.round(w * 0.04);
              const by = Math.round(h * 0.14);
              const bw = Math.round(w * 0.92);
              const bh = Math.round(h * 0.72);
              const cell = 6;
              bctx2.save();
              bctx2.beginPath();
              bctx2.roundRect(bx, by, bw, bh, 6);
              bctx2.clip();
              for (let yy = by; yy < by + bh; yy += cell) {
                for (let xx = bx; xx < bx + bw; xx += cell) {
                  const even = ((Math.floor((xx - bx) / cell) + Math.floor((yy - by) / cell)) & 1) === 0;
                  bctx2.fillStyle = isDarkTheme
                    ? even
                      ? '#3A3A44'
                      : '#26262E'
                    : even
                    ? '#EAEAF0'
                    : '#D2D2DC';
                  bctx2.fillRect(xx, yy, cell, cell);
                }
              }
              bctx2.restore();
              octx.drawImage(band, 0, 0);

              bctx2.clearRect(0, 0, w, h);
              bctx2.fillStyle = isDarkTheme ? 'rgba(235,237,245,0.78)' : 'rgba(28,28,34,0.82)';
              bctx2.beginPath();
              bctx2.roundRect(bx, by, bw, bh, 6);
              bctx2.fill();
              bctx2.globalCompositeOperation = 'destination-out';
              bctx2.globalAlpha = Math.max(0.75, passPreviewSettings.opacity);
              bctx2.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
              octx.drawImage(band, 0, 0);
            }
            band.width = 0;
            band.height = 0;
          } else if (kritaRole === 'blender' || kritaRole === 'smudge') {
            // Painterly color-band backdrop showing blend/smudge drag across soft studio swatches
            const bx = Math.round(w * 0.04);
            const by = Math.round(h * 0.14);
            const bw = Math.round(w * 0.92);
            const bh = Math.round(h * 0.72);
            octx.save();
            octx.beginPath();
            octx.roundRect(bx, by, bw, bh, 6);
            octx.clip();
            const bgGrad = octx.createLinearGradient(bx, 0, bx + bw, 0);
            bgGrad.addColorStop(0, '#8E97B8');
            bgGrad.addColorStop(0.28, '#B696C8');
            bgGrad.addColorStop(0.55, '#99B29E');
            bgGrad.addColorStop(0.8, '#959FC2');
            bgGrad.addColorStop(1, '#B58EB8');
            octx.globalAlpha = isDarkTheme ? 0.62 : 0.76;
            octx.fillStyle = bgGrad;
            octx.fillRect(bx, by, bw, bh);

            if (kritaRole === 'blender') {
              if (typeof octx.filter === 'string') octx.filter = 'blur(2.4px)';
              octx.globalAlpha = 0.55;
              octx.globalCompositeOperation = 'soft-light';
              octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
              octx.filter = 'none';
              octx.globalCompositeOperation = 'source-over';
              octx.globalAlpha = 0.28;
              octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
            } else {
              octx.globalAlpha = Math.max(0.75, passPreviewSettings.opacity);
              octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
            }
            octx.restore();
          } else if (isWaterLift) {
            // Soft blue watercolor wash band with lifted path through the middle
            const band = document.createElement('canvas');
            band.width = w;
            band.height = h;
            const bandCtx = band.getContext('2d');
            if (bandCtx) {
              const grad = bandCtx.createLinearGradient(w * 0.06, 0, w * 0.94, 0);
              grad.addColorStop(0, isDarkTheme ? 'rgba(96, 165, 250, 0.18)' : 'rgba(56, 130, 210, 0.16)');
              grad.addColorStop(0.5, isDarkTheme ? 'rgba(96, 165, 250, 0.52)' : 'rgba(37, 99, 235, 0.44)');
              grad.addColorStop(1, isDarkTheme ? 'rgba(96, 165, 250, 0.18)' : 'rgba(56, 130, 210, 0.16)');
              bandCtx.fillStyle = grad;
              bandCtx.beginPath();
              bandCtx.roundRect(w * 0.06, h * 0.22, w * 0.88, h * 0.56, h * 0.28);
              bandCtx.fill();

              bandCtx.globalCompositeOperation = 'destination-out';
              bandCtx.globalAlpha = 0.78;
              bandCtx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
              octx.drawImage(band, 0, 0, w, h, 0, 0, w, h);
            }
          } else if (isClearWater) {
            if (typeof octx.filter === 'string') {
              octx.filter = 'blur(2px)';
            }
            octx.globalAlpha = 0.2;
            octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
            octx.filter = 'none';
            octx.globalAlpha = 0.34;
            octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
          } else {
            if (isWetWatercolor && typeof octx.filter === 'string') {
              octx.filter = 'blur(2.8px)';
              octx.globalAlpha = Math.min(0.32, passPreviewSettings.opacity * 0.38);
              octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
              octx.filter = 'none';
            }
            octx.globalAlpha = passPreviewSettings.opacity;
            octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
          }
          octx.restore();
        };

        if (previewShape === 'stipple') {
          // Scattered crisp paint droplets along a gentle S-curve instead of an overlapping line
          let rngState = (seed * 1664525 + 1013904223) >>> 0;
          const nextRand = () => {
            rngState = (rngState * 1664525 + 1013904223) >>> 0;
            return rngState / 4294967296;
          };
          octx.save();
          octx.fillStyle = previewHex;
          const clusters = 28;
          const padY = 6;
          for (let i = 0; i < clusters; i++) {
            const t = i / (clusters - 1);
            const arch = Math.sin(t * Math.PI);
            const cxBase = w * (0.07 + t * 0.86);
            const cyBase = h * (0.5 + Math.sin(t * Math.PI * 2) * 0.13);
            const count = 1 + Math.floor(nextRand() * 2 + arch * 1.1);
            for (let j = 0; j < count; j++) {
              const spreadX = (nextRand() - 0.5) * (9 + arch * 9);
              const spreadY = (nextRand() - 0.5) * (8 + arch * 17);
              const px = Math.max(4, Math.min(w - 4, cxBase + spreadX));
              const py = Math.max(padY, Math.min(h - padY, cyBase + spreadY));
              const sizeRoll = nextRand();
              const r =
                sizeRoll > 0.88
                  ? 2.8 + nextRand() * 2.1
                  : sizeRoll > 0.45
                  ? 1.3 + nextRand() * 1.45
                  : 0.7 + nextRand() * 0.8;
              const rx = r * (0.85 + nextRand() * 0.28);
              const ry = r * (0.82 + nextRand() * 0.26);
              const rot = nextRand() * Math.PI;
              const alpha = (0.55 + nextRand() * 0.45) * passPreviewSettings.opacity;
              octx.globalAlpha = alpha;
              octx.beginPath();
              octx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
              octx.fill();
            }
          }
          octx.restore();
        } else {
          // Expressive single-stroke S-curve preview honoring pressure, fade, and side-lead tilt
          const pts: { x: number; y: number; pressure: number; dt: number; tiltX?: number; tiltY?: number }[] = [];
          const steps = 46;
          const tiltProfile = isFlatShaderPencilPreview
            ? 'none'
            : isShadingPencilPreview
            ? 'shading'
            : isSketchCharcoalPreview
            ? 'charcoal'
            : isPencilPreview && !isFineLeadPreview
            ? 'hb'
            : 'none';
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const arch = Math.sin(t * Math.PI);
            const x = w * (0.06 + t * 0.88);
            const y = h * (0.5 + Math.sin(t * Math.PI * 2) * (isFineLeadPreview ? 0.14 : 0.12));
            const pressure =
              previewShape === 'doubleTaper'
                ? Math.max(0.18, Math.pow(arch, 0.72))
                : previewShape === 'pointed'
                ? 0.16 + Math.pow(t, 0.82) * 0.82
                : previewShape === 'reversePointed'
                ? Math.max(0.16, 0.94 * (1 - Math.pow(t, 1.15) * 0.84))
                : previewShape === 'fade'
                ? t < 0.12
                  ? 0.46 + (t / 0.12) * 0.5
                  : Math.max(0.14, 0.96 * Math.pow(1 - Math.max(0, (t - 0.12) / 0.88), 0.78))
                : previewShape === 'flatChisel'
                ? t < 0.1
                  ? 0.58 + (t / 0.1) * 0.34
                  : t > 0.9
                  ? 0.92 - ((t - 0.9) / 0.1) * 0.34
                  : 0.92
                : isFineLeadPreview
                ? t < 0.08
                  ? 0.65 + (t / 0.08) * 0.32
                  : t > 0.92
                  ? 0.97 - ((t - 0.92) / 0.08) * 0.32
                  : 0.97
                : t < 0.15
                ? 0.32 + (t / 0.15) * 0.64
                : t > 0.84
                ? Math.max(0.22, 0.96 * (1 - (t - 0.84) / 0.16))
                : 0.96;

            let tiltX: number | undefined;
            let tiltY: number | undefined;
            if (tiltProfile === 'shading') {
              // 6B Shading: ramps smoothly into broad tilted side-of-lead velvet shading
              const ramp = Math.min(1, t * 1.45);
              tiltX = 28 + ramp * 34;
              tiltY = 14 + ramp * 20;
            } else if (tiltProfile === 'charcoal') {
              // Sketch Charcoal: expressive slight side-stick grip with bold textured edge
              tiltX = 24 + arch * 16;
              tiltY = 14 + arch * 10;
            } else if (tiltProfile === 'hb') {
              // HB Pencil: subtle natural drafting grip tilt
              tiltX = 18;
              tiltY = 10;
            }
            pts.push({ x, y, pressure, dt: 14, tiltX, tiltY });
          }
          renderCurve(pts, seed);
        }
      } else {
        const startX = 10;
        const endX = w - 10;
        const midY = brush === 'grass' ? h * 0.82 : h * 0.5;
        const steps = 18;
        const session = createStrokeSession(
          brush,
          previewHex,
          previewSettings,
          startX,
          midY,
          0.22,
          'pen',
          100,
          w,
          h,
          'off',
          seed
        );
        stampInitialPoint(octx, session);

        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const x = startX + (endX - startX) * t;
          const pressure =
            t < 0.25
              ? 0.2 + (t / 0.25) * 0.72
              : t > 0.92
              ? 0.92 - ((t - 0.92) / 0.08) * 0.22
              : 0.92;
          renderStrokeSegment(octx, session, x, midY, pressure, i * 16);
        }
        finishStrokeTaper(octx, session);
      }

      putPreviewCache(strokePreviewCache, cacheKey, offscreen);
      liveCtx.clearRect(0, 0, w, h);
      liveCtx.drawImage(offscreen, 0, 0);
    });

    return () => {
      cancelled = true;
      cancelTask();
    };
  }, [brush, stampStyle, previewHex, compact, monochrome, isDarkTheme, multiSig, shaderSig, assetTick]);

  return (
    <canvas
      ref={ref}
      width={260}
      height={52}
      className={`w-full ${compact ? 'h-[32px]' : 'h-[34px]'} block ${
        monochrome ? 'accordion-stroke-canvas' : ''
      }`}
    />
  );
});

const smudgeSplitCache = new Map<string, HTMLCanvasElement>();
const patternSwatchUrlCache = new Map<string, string>();

const SmudgeSplitPreview: React.FC<{
  mode: BlendToolMode;
  darkTheme: boolean;
}> = React.memo(({ mode, darkTheme }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const inkHex = darkTheme ? '#F2F3F7' : '#141418';

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const key = `v6|${mode}|${inkHex}`;
    const hit = smudgeSplitCache.get(key);
    if (hit) {
      ctx.drawImage(hit, 0, 0);
      return;
    }

    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (!octx) return;

    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    const cy = h * 0.5;
    const startX = 14;
    const endX = w - 14;

    // Helper: draw a clean organic tapered source ink stroke across a given x-span
    const drawSourceWave = (
      target: CanvasRenderingContext2D,
      x0: number,
      x1: number,
      thickStart: number,
      thickEnd: number,
      alphaStart: number,
      alphaEnd: number,
      waveAmp = 3.2
    ) => {
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const y = cy + Math.sin(t * Math.PI * 1.65) * waveAmp;
        const r = (thickStart + (thickEnd - thickStart) * t) * 0.5;
        const a = alphaStart + (alphaEnd - alphaStart) * t;
        if (a <= 0.005 || r <= 0.4) continue;
        target.fillStyle = inkHex;
        target.globalAlpha = a;
        target.beginPath();
        target.arc(x, y, r, 0, Math.PI * 2);
        target.fill();
      }
      target.globalAlpha = 1;
    };

    if (mode === 'soften') {
      // Blur: razor-crisp stroke on the left smoothly defocusing into a wide dreamy Gaussian halo on the right
      const crispLayer = document.createElement('canvas');
      crispLayer.width = w;
      crispLayer.height = h;
      const cctx = crispLayer.getContext('2d');
      if (cctx) {
        cctx.strokeStyle = inkHex;
        cctx.lineCap = 'round';
        cctx.lineWidth = 11;
        cctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          const x = startX + (endX - startX) * t;
          const y = cy + Math.sin(t * Math.PI * 2) * 5.2;
          if (i === 0) cctx.moveTo(x, y);
          else cctx.lineTo(x, y);
        }
        cctx.stroke();

        const blurBand = (radiusPx: number, fadeInStart: number, fadeInEnd: number, fadeOutStart: number, fadeOutEnd: number) => {
          const layer = document.createElement('canvas');
          layer.width = w;
          layer.height = h;
          const lctx = layer.getContext('2d');
          if (!lctx) return;
          if (radiusPx > 0) {
            if (typeof lctx.filter === 'string') {
              lctx.filter = `blur(${radiusPx}px)`;
              lctx.drawImage(crispLayer, 0, 0);
              lctx.filter = 'none';
            } else {
              const down = document.createElement('canvas');
              const scale = Math.max(0.14, 1 / (1 + radiusPx * 0.65));
              down.width = Math.max(8, Math.round(w * scale));
              down.height = Math.max(4, Math.round(h * scale));
              const dctx = down.getContext('2d');
              if (dctx) {
                dctx.imageSmoothingEnabled = true;
                dctx.drawImage(crispLayer, 0, 0, down.width, down.height);
                (lctx as CanvasRenderingContext2D).imageSmoothingEnabled = true;
                (lctx as CanvasRenderingContext2D).drawImage(down, 0, 0, w, h);
              }
            }
          } else {
            lctx.drawImage(crispLayer, 0, 0);
          }
          // Smooth horizontal window mask so blur ramps organically without any hard seam
          const maskGrad = lctx.createLinearGradient(0, 0, w, 0);
          maskGrad.addColorStop(0, fadeInStart <= 0 ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0)');
          if (fadeInStart > 0) maskGrad.addColorStop(fadeInStart, 'rgba(255,255,255,0)');
          if (fadeInEnd > fadeInStart && fadeInEnd < 1) maskGrad.addColorStop(fadeInEnd, 'rgba(255,255,255,1)');
          if (fadeOutStart < 1 && fadeOutStart > fadeInEnd) maskGrad.addColorStop(fadeOutStart, 'rgba(255,255,255,1)');
          if (fadeOutEnd < 1) maskGrad.addColorStop(fadeOutEnd, 'rgba(255,255,255,0)');
          maskGrad.addColorStop(1, fadeOutEnd >= 1 ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0)');
          lctx.globalCompositeOperation = 'destination-in';
          lctx.fillStyle = maskGrad;
          lctx.fillRect(0, 0, w, h);
          lctx.globalCompositeOperation = 'source-over';
          octx.drawImage(layer, 0, 0);
        };

        blurBand(0, 0, 0, 0.24, 0.46);
        blurBand(2.6, 0.22, 0.44, 0.56, 0.76);
        blurBand(6.2, 0.48, 0.72, 1, 1);
      }
    } else if (mode === 'watercolor') {
      // Water Blend: rich wet pigment pool on left blooming into soft translucent diluted clouds & water rings
      const washCanvas = document.createElement('canvas');
      washCanvas.width = w;
      washCanvas.height = h;
      const wctx = washCanvas.getContext('2d');
      if (wctx) {
        // Organic wet pigment blooms expanding & diluting left -> right
        const lobes = [
          { x: 36, y: cy + 1, rx: 22, ry: 12.5, a: 0.88, ring: 0.14 },
          { x: 64, y: cy - 2, rx: 25, ry: 14.5, a: 0.72, ring: 0.16 },
          { x: 98, y: cy + 2.5, rx: 28, ry: 16.5, a: 0.52, ring: 0.18 },
          { x: 136, y: cy - 2.5, rx: 32, ry: 18, a: 0.36, ring: 0.16 },
          { x: 176, y: cy + 1.5, rx: 34, ry: 19, a: 0.23, ring: 0.14 },
          { x: 214, y: cy - 0.5, rx: 30, ry: 17.5, a: 0.13, ring: 0.1 },
        ];
        for (const lobe of lobes) {
          wctx.save();
          wctx.translate(lobe.x, lobe.y);
          wctx.scale(1, lobe.ry / lobe.rx);
          const g = wctx.createRadialGradient(0, 0, lobe.rx * 0.08, 0, 0, lobe.rx);
          g.addColorStop(0, inkHex);
          g.addColorStop(0.68, inkHex);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          wctx.globalAlpha = lobe.a;
          wctx.fillStyle = g;
          wctx.beginPath();
          wctx.arc(0, 0, lobe.rx, 0, Math.PI * 2);
          wctx.fill();

          // Delicate capillary watercolor backrun rim
          wctx.globalAlpha = lobe.ring;
          wctx.strokeStyle = inkHex;
          wctx.lineWidth = 1.6;
          wctx.beginPath();
          wctx.arc(0, 0, lobe.rx * 0.82, 0, Math.PI * 2);
          wctx.stroke();
          wctx.restore();
        }
        // Softly diffuse through the real watercolor blend engine across the wet transition
        const wcSession = createBlendSession(
          wctx,
          72,
          cy,
          {
            ...DEFAULT_TOOL_SETTINGS.blend,
            size: 28,
            opacity: 0.72,
            blendModeType: 'watercolor',
            blendPressureEnabled: false,
            smoothing: 0.1,
          },
          w,
          h,
          'off',
          'pen',
          0.9,
          undefined,
          100
        );
        for (let i = 1; i <= 22; i++) {
          const t = i / 22;
          applyBlendSegment(
            wctx,
            wcSession,
            72 + t * 150,
            cy + Math.sin(t * Math.PI * 2) * 3.5,
            false,
            0.85,
            100 + i * 16,
            0.8
          );
        }
        octx.drawImage(washCanvas, 0, 0);
      }
    } else if (mode === 'stipple') {
      // Stipple: crisp tapered ink source on the left breaking into an airy fan of varied pigment dots
      drawSourceWave(octx, startX, 82, 13, 10, 0.94, 0.84, 3);
      let rngState = 48271;
      const rand = () => {
        rngState = (rngState * 1664525 + 1013904223) >>> 0;
        return rngState / 4294967296;
      };
      octx.fillStyle = inkHex;
      const cols = 34;
      for (let i = 0; i < cols; i++) {
        const t = i / (cols - 1);
        const cxBase = 74 + t * (endX - 74);
        const cyBase = cy + Math.sin((0.28 + t * 0.72) * Math.PI * 2) * 5.2;
        const spreadY = 5.5 + t * 12.5;
        const dotCount = Math.max(1, Math.round(5.4 * (1 - t * 0.68)));
        for (let d = 0; d < dotCount; d++) {
          const dx = (rand() - 0.5) * 9.5;
          const dy = (rand() - 0.5) * 2 * spreadY * (0.4 + rand() * 0.6);
          const px = Math.max(startX, Math.min(endX, cxBase + dx));
          const py = Math.max(5, Math.min(h - 5, cyBase + dy));
          const r = Math.max(0.75, (2.6 - t * 1.45) * (0.55 + rand() * 0.85));
          const alpha = Math.max(0.14, (0.92 - t * 0.72) * (0.65 + rand() * 0.35));
          octx.globalAlpha = alpha;
          octx.beginPath();
          octx.arc(px, py, r, 0, Math.PI * 2);
          octx.fill();
        }
      }
      octx.globalAlpha = 1;
    } else if (mode === 'grain') {
      // Grain Rub: solid ink anchor on left dry-rubbed rightward across real cold-press paper tooth
      const body = document.createElement('canvas');
      body.width = w;
      body.height = h;
      const bctx = body.getContext('2d', { willReadFrequently: true });
      if (bctx) {
        // Solid anchor on left + broad fading dry-rubbed swath to right
        const grad = bctx.createLinearGradient(startX, 0, endX, 0);
        grad.addColorStop(0, inkHex);
        grad.addColorStop(0.28, inkHex);
        grad.addColorStop(0.68, inkHex);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        bctx.fillStyle = grad;
        for (let i = 0; i <= 54; i++) {
          const t = i / 54;
          const x = startX + (endX - startX) * t;
          const y = cy + Math.sin(t * Math.PI * 1.8) * 4.2;
          const r = 7.2 + Math.sin(t * Math.PI * 0.85) * 5.2 * (1 - t * 0.22);
          bctx.globalAlpha = t < 0.26 ? 0.96 : Math.max(0.05, 0.94 * Math.pow(1 - (t - 0.26) / 0.74, 0.85));
          bctx.beginPath();
          bctx.arc(x, y, r, 0, Math.PI * 2);
          bctx.fill();
        }
        bctx.globalAlpha = 1;

        // Modulate rubbed portion through real seamless cold-press paper grain
        const grainCanvas = getSeamlessGrainCanvas('coldPressWatercolor', 128);
        const gctx = grainCanvas.getContext('2d', { willReadFrequently: true });
        if (gctx) {
          const gData = gctx.getImageData(0, 0, 128, 128).data;
          const img = bctx.getImageData(0, 0, w, h);
          const data = img.data;
          for (let row = 0; row < h; row++) {
            const gy = ((row * 1.35) | 0) & 127;
            for (let col = 0; col < w; col++) {
              const aIdx = (row * w + col) * 4 + 3;
              const a = data[aIdx];
              if (a === 0) continue;
              const rubT = Math.max(0, Math.min(1, (col - 58) / (w - 86)));
              if (rubT <= 0) continue;
              const gx = ((col * 1.35) | 0) & 127;
              const tooth = gData[(gy * 128 + gx) * 4] / 255;
              // Progressive dry-rub tooth breakthrough so valleys open cleanly into textured paper speckles
              const threshold = rubT * 0.56;
              const grainMask = Math.max(0, Math.min(1, (tooth - threshold) / 0.36));
              const blend = 1 - rubT * 0.92 + rubT * 0.92 * grainMask;
              data[aIdx] = Math.round(a * blend);
            }
          }
          bctx.putImageData(img, 0, 0);
        }
        octx.drawImage(body, 0, 0);
      }
    } else {
      // Smudge: rich smooth ink stroke on left dragged seamlessly rightward into a silky tapering comet tail
      const smudgeCanvas = document.createElement('canvas');
      smudgeCanvas.width = w;
      smudgeCanvas.height = h;
      const sctx = smudgeCanvas.getContext('2d', { willReadFrequently: true });
      if (sctx) {
        // Draw crisp left ink body that softens gradually through mid-stroke
        const steps = 64;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = startX + (endX - startX) * t;
          const y = cy + Math.sin(t * Math.PI * 1.8) * 4.5;
          const r = t < 0.32 ? 7.2 : Math.max(2.2, 7.2 * (1 - ((t - 0.32) / 0.68) * 0.62));
          const a =
            t < 0.3
              ? 0.96
              : Math.max(0, 0.96 * Math.pow(1 - (t - 0.3) / 0.7, 1.55));
          if (a <= 0.008) continue;
          const g = sctx.createRadialGradient(x, y, r * (t < 0.3 ? 0.62 : 0.12), x, y, r * (1 + t * 0.65));
          g.addColorStop(0, inkHex);
          g.addColorStop(t < 0.3 ? 0.85 : 0.48, inkHex);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          sctx.globalAlpha = a;
          sctx.fillStyle = g;
          sctx.beginPath();
          sctx.arc(x, y, r * (1 + t * 0.65), 0, Math.PI * 2);
          sctx.fill();
        }
        sctx.globalAlpha = 1;

        // Pull the real live smudge engine over the transition zone so the streak feels authentically smeared
        const session = createBlendSession(
          sctx,
          76,
          cy + Math.sin(0.28 * Math.PI * 1.8) * 4.5,
          {
            ...DEFAULT_TOOL_SETTINGS.blend,
            size: 24,
            opacity: 0.88,
            blendModeType: 'smudge',
            blendPressureEnabled: false,
            smoothing: 0.1,
          },
          w,
          h,
          'off',
          'pen',
          0.92,
          undefined,
          100
        );
        for (let i = 1; i <= 26; i++) {
          const t = i / 26;
          const sx = 76 + t * (endX - 76);
          const sy = cy + Math.sin((0.28 + t * 0.72) * Math.PI * 1.8) * 4.5;
          applyBlendSegment(sctx, session, sx, sy, false, 0.92 * (1 - t * 0.35), 100 + i * 16, 0.12);
        }
        octx.drawImage(smudgeCanvas, 0, 0);
      }
    }

    smudgeSplitCache.set(key, off);
    ctx.drawImage(off, 0, 0);
  }, [mode, inkHex]);

  return (
    <canvas
      ref={ref}
      width={260}
      height={52}
      className="w-full h-[32px] block"
    />
  );
});

const UtilityStrokeSample: React.FC<{
  kind: 'smudge' | 'eraser';
  variant: string;
  darkTheme?: boolean;
}> = React.memo(({ kind, variant, darkTheme }) => {
  if (kind === 'smudge') {
    const isDark =
      darkTheme !== undefined
        ? darkTheme
        : typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
    return <SmudgeSplitPreview mode={variant as BlendToolMode} darkTheme={isDark} />;
  }
  const isSoft = variant === 'soft';
  const isKneaded = variant === 'kneaded';
  const isTextured = variant === 'textured' || variant === 'grain' || variant === 'stipple';
  const maskId = `er-mask-${variant}`;
  const blurId = `er-blur-${variant}`;
  const gradId = `er-grad-${variant}`;
  return (
    <svg
      viewBox="0 0 240 30"
      fill="none"
      className="w-full h-[26px] block"
      aria-hidden="true"
    >
      <defs>
        {(isSoft || isKneaded) && (
          <filter id={blurId} x="-10%" y="-40%" width="120%" height="180%">
            <feGaussianBlur stdDeviation={isSoft ? '2.4' : '1.4'} />
          </filter>
        )}
        {isKneaded && (
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#000000" stopOpacity="0.22" />
            <stop offset="45%" stopColor="#000000" stopOpacity="0.68" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.38" />
          </linearGradient>
        )}
        <mask id={maskId}>
          <rect x="0" y="0" width="240" height="30" fill="#FFFFFF" />
          <path
            d="M18 16C74 11 162 20 222 14"
            stroke={isKneaded ? `url(#${gradId})` : '#000000'}
            strokeWidth={isSoft ? '13' : isKneaded ? '14' : isTextured ? '10' : '9.5'}
            strokeLinecap="round"
            strokeDasharray={isTextured ? '4 3 1.5 2.5 7 3' : undefined}
            strokeOpacity={isTextured ? '0.88' : isSoft ? '0.94' : '1'}
            filter={isSoft || isKneaded ? `url(#${blurId})` : undefined}
          />
        </mask>
      </defs>
      <path
        d="M12 22L28 8M26 22L42 8M40 22L56 8M54 22L70 8M68 22L84 8M82 22L98 8M96 22L112 8M110 22L126 8M124 22L140 8M138 22L154 8M152 22L168 8M166 22L182 8M180 22L196 8M194 22L210 8M208 22L224 8"
        stroke="var(--ink)"
        strokeWidth="1.6"
        strokeOpacity="0.34"
        strokeLinecap="round"
        mask={`url(#${maskId})`}
      />
      <path
        d="M18 16C74 11 162 20 222 14"
        stroke="var(--ink)"
        strokeWidth={isSoft ? '13' : isKneaded ? '14' : '9.5'}
        strokeLinecap="round"
        strokeOpacity={isKneaded ? '0.09' : '0.06'}
      />
    </svg>
  );
});

/**
 * Single-dab brush footprint preview badge (cached offscreen + budgeted rAF queue).
 */
const FootprintStampBadge: React.FC<{
  brush: BrushToolType;
  stampStyle: BrushStampStyle;
  settings: ToolSettings;
  color: string;
  active: boolean;
}> = ({ brush, stampStyle, settings, color, active }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [tipTick, setTipTick] = useState(0);

  const sp = settings.shaderParams;
  const tipImageUrl = sp?.tipImageDataUrl;
  useEffect(() => {
    if (!tipImageUrl) return;
    let alive = true;
    preloadCustomBrushTip(tipImageUrl, () => {
      if (alive) setTipTick((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [tipImageUrl]);

  const previewHex = sp?.clearWaterMode ? '#38BDF8' : getStrokePreviewColor(brush, color);
  const fpSig = sp?.enabled
    ? `${sp.clearWaterMode ? 1 : 0}:${sp.tipShape ?? ''}:${sp.proceduralTipId ?? ''}:${tipImageUrl ? tipImageUrl.slice(-20) : ''}:${sp.roundness}:${sp.hardness}:${sp.angle}`
    : 'std';

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cacheKey = `${brush}|${stampStyle}|${previewHex}|${fpSig}|${tipTick}`;
    const cached = footprintPreviewCache.get(cacheKey);
    if (cached) {
      ctx.drawImage(cached, 0, 0);
      return;
    }

    let cancelled = false;
    const cancelTask = enqueuePreviewTask(() => {
      if (cancelled) return;
      const liveCanvas = ref.current;
      if (!liveCanvas) return;
      const liveCtx = liveCanvas.getContext('2d');
      if (!liveCtx) return;

      const hit = footprintPreviewCache.get(cacheKey);
      if (hit) {
        liveCtx.clearRect(0, 0, w, h);
        liveCtx.drawImage(hit, 0, 0);
        return;
      }

      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const octx = offscreen.getContext('2d');
      if (!octx) return;
      renderBrushFootprint(octx, brush, stampStyle, settingsRef.current, previewHex, w, h);
      putPreviewCache(footprintPreviewCache, cacheKey, offscreen);
      liveCtx.clearRect(0, 0, w, h);
      liveCtx.drawImage(offscreen, 0, 0);
    });

    return () => {
      cancelled = true;
      cancelTask();
    };
  }, [brush, stampStyle, previewHex, fpSig, tipTick]);

  return (
    <canvas
      ref={ref}
      width={56}
      height={44}
      className={`w-[42px] h-[34px] rounded-lg bg-[#F3F4F6] border shrink-0 block ${
        active ? 'border-[#E85D3F]/80' : 'border-black/10'
      }`}
    />
  );
};

type ToolboxPaneId = 'recent' | 'pinned' | 'tools' | string;
type CompactCategoryId = 'pinned' | 'recent' | 'sketch' | 'ink' | 'paint' | 'wash' | 'fx';

const COMPACT_CATEGORY_TABS: { id: CompactCategoryId; label: string }[] = [
  { id: 'pinned', label: '★' },
  { id: 'recent', label: 'Recents' },
  { id: 'sketch', label: 'Sketch' },
  { id: 'ink', label: 'Ink' },
  { id: 'paint', label: 'Paint' },
  { id: 'wash', label: 'Wash' },
  { id: 'fx', label: 'FX' },
];

const classifyBrushCategory = (
  baseTool: BrushToolType,
  label: string,
  setName = ''
): Exclude<CompactCategoryId, 'pinned' | 'recent'> => {
  const hay = `${baseTool} ${label} ${setName}`.toLowerCase();
  if (
    baseTool === 'ink' ||
    baseTool === 'pen' ||
    baseTool === 'marker' ||
    /ink|nib|liner|ballpoint|calligraph|marker|lettering|comic/.test(hay)
  ) {
    return 'ink';
  }
  if (
    baseTool === 'pencil' ||
    baseTool === 'charcoal' ||
    baseTool === 'pastel' ||
    baseTool === 'crayon' ||
    /pencil|graphite|charcoal|pastel|crayon|sketch|chalk|cont/.test(hay)
  ) {
    return 'sketch';
  }
  if (
    baseTool === 'water' ||
    baseTool === 'waterSurface' ||
    baseTool === 'airbrush' ||
    /water|wash|wet bloom|bleed|airbrush|mist|cloud|smoke/.test(hay)
  ) {
    return 'wash';
  }
  if (
    baseTool === 'oil' ||
    baseTool === 'acrylic' ||
    baseTool === 'gouache' ||
    baseTool === 'brush' ||
    baseTool === 'paletteKnife' ||
    /oil|acrylic|gouache|bristle|filbert|impasto|knife|paint/.test(hay)
  ) {
    return 'paint';
  }
  return 'fx';
};

const isBuiltInBrushId = (id: string): id is BrushToolType =>
  (BRUSH_TOOLS as string[]).includes(id);

const slugifyFilename = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'atelier-brush';

const triggerJsonDownload = (payload: BrushLibraryExportPayload, filename: string) => {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

interface ResolvedBrushEntry {
  id: string;
  isCustom: boolean;
  baseTool: BrushToolType;
  label: string;
  settings: ToolSettings;
  customBrush?: CustomBrushPreset;
  isModified: boolean;
}

const NEW_BRUSH_BASE_OPTIONS: BrushToolType[] = [
  'brush',
  'water',
  'pencil',
  'pen',
  'ink',
  'charcoal',
  'oil',
  'acrylic',
  'gouache',
  'pastel',
  'crayon',
  'marker',
  'paletteKnife',
  'airbrush',
  'hair',
  'fur',
  'foliage',
  'clouds',
  'smoke',
  'light',
  'splatter',
];

export const BrushLibraryPopover: React.FC<BrushLibraryPopoverProps> = ({
  open,
  onClose,
  activeTool,
  activeBrush,
  activeCustomBrushId,
  activeSlotIndex,
  isBrushActive,
  selectionActive,
  hasSelection,
  toolSettings,
  color,
  libraries,
  activeLibraryId,
  onChangeLibraries,
  onChangeActiveLibraryId,
  onSelectBrush,
  onSelectCustomBrush,
  onResetBuiltInBrush,
  onSelectUtilityTool,
  onSelectSelectionTool,
  onOpenAdvanced,
  onOpenBrushStudio,
  onCreateNewBrushInStudio,
  onOpenPhotoTipCreator,
  onOpenOnlineBrushes,
  onOpenCc0Brushes,
  detectedBrushCount = 0,
  onShowToast,
  artistMode = 'pro',
  modeProfile,
  swappingSlotKind,
  swappingSlotLabel,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const phoneSheet = usePhoneSheet(open, onClose);
  const profile = modeProfile ?? ARTIST_MODE_PROFILES[artistMode];
  const activeLibrary: BrushLibraryCollection =
    libraries.find((l) => l.id === activeLibraryId) ?? libraries[0] ?? createDefaultBrushLibrary();

  const [activePane, setActivePane] = useState<ToolboxPaneId>(
    () => activeLibrary.sets[0]?.id ?? 'recent'
  );
  const [compactTab, setCompactTab] = useState<CompactCategoryId>('sketch');
  const [expandedFamily, setExpandedFamily] = useState<ToolFamilyId | null>(null);
  const [lastPickedByFamily, setLastPickedByFamily] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem('atelier_last_picked_family_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [familyOverrides, setFamilyOverrides] = useState<Record<string, ToolFamilyId>>(() =>
    loadBrushFamilyOverrides()
  );
  const [autoAssign, setAutoAssign] = useState<boolean>(() => loadAutoAssignNewBrushes());
  const [assignTarget, setAssignTarget] = useState<{
    id: string;
    name: string;
    baseTool: ToolType;
    currentFamily: ToolFamilyId;
  } | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [collectionTab, setCollectionTab] = useState<'downloaded' | 'normal' | 'other'>('normal');
  const [importingFileLabel, setImportingFileLabel] = useState<string | null>(null);
  const [manageSetsOpen, setManageSetsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [blendOnlyFilter, setBlendOnlyFilter] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => loadFavoriteBrushes());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentBrushes().slice(0, 8));
  const [expandedBrush, setExpandedBrush] = useState<string | null>(null);

  const [libraryMenuOpen, setLibraryMenuOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [activeSetMenuId, setActiveSetMenuId] = useState<string | null>(null);
  const [activeBrushMenuId, setActiveBrushMenuId] = useState<string | null>(null);
  const [moveBrushTargetId, setMoveBrushTargetId] = useState<string | null>(null);
  const [swipedBrushId, setSwipedBrushId] = useState<string | null>(null);
  const [highlightedBrushId, setHighlightedBrushId] = useState<string | null>(null);
  const [sheetCompact, setSheetCompact] = useState(false);

  const [inlinePrompt, setInlinePrompt] = useState<
    | null
    | { mode: 'new-library'; value: string }
    | { mode: 'rename-library'; libraryId: string; value: string }
    | { mode: 'new-set'; value: string }
    | { mode: 'rename-set'; setId: string; value: string }
    | { mode: 'rename-brush'; brushId: string; value: string }
    | { mode: 'new-brush'; name: string; baseTool: BrushToolType }
  >(null);

  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
  );
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollFamilyRef = useRef<ToolFamilyId | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; id: string } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const accordionPressTimerRef = useRef<number | null>(null);
  const accordionPressTriggeredRef = useRef(false);
  const accordionPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const handleDragStartYRef = useRef<number | null>(null);
  const handleDidDragRef = useRef(false);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchTriggeredRef = useRef(false);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const sync = () => setIsDarkTheme(document.documentElement.dataset.theme === 'dark');
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, [open]);

  const scrollFamilyHeadingToTop = (familyId: ToolFamilyId) => {
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const pane = rightPaneRef.current;
      if (!pane) return;
      const section = pane.querySelector<HTMLElement>(`[data-family-section="${familyId}"]`);
      if (!section) return;
      pane.scrollTop = Math.max(0, section.offsetTop);
    });
  };

  const clearAccordionPressTimer = () => {
    if (accordionPressTimerRef.current !== null) {
      window.clearTimeout(accordionPressTimerRef.current);
      accordionPressTimerRef.current = null;
    }
    accordionPressStartRef.current = null;
  };

  const notify = (msg: string) => {
    if (onShowToast) onShowToast(msg);
  };

  // Resolve a brush ID (built-in or custom in active library), filtered by active profile (respects Clean Mode)
  const resolveBrush = (id: string): ResolvedBrushEntry | null => {
    if (isBuiltInBrushId(id)) {
      if (!profile.allowedBrushes.includes(id)) return null;
      const settings = toolSettings[id] ?? DEFAULT_TOOL_SETTINGS[id];
      return {
        id,
        isCustom: false,
        baseTool: id,
        label: TOOL_DESCRIPTIONS[id].label,
        settings,
        isModified: isBuiltInBrushModified(id, settings),
      };
    }
    const custom = activeLibrary.customBrushes[id];
    if (custom) {
      if (!profile.allowedBrushes.includes(custom.baseTool)) return null;
      return {
        id: custom.id,
        isCustom: true,
        baseTool: custom.baseTool,
        label: custom.name,
        settings: custom.settings,
        customBrush: custom,
        isModified: false,
      };
    }
    return null;
  };

  const visibleSets = activeLibrary.sets.filter((set) => {
    if (!set.isDefault && profile.showCustomBrushCreation) return true;
    return set.brushIds.some((id) => resolveBrush(id) !== null);
  });

  const updateActiveLibrary = (
    updater: (lib: BrushLibraryCollection) => BrushLibraryCollection
  ) => {
    const next = libraries.map((l) => (l.id === activeLibrary.id ? updater(l) : l));
    onChangeLibraries(next);
  };

  const recordRecent = (id: string) => {
    const next = [id, ...recentIds.filter((item) => item !== id)].slice(0, 8);
    setRecentIds(next);
    saveRecentBrushes(next);
  };

  const openBrushStudioForEntry = (entry: ResolvedBrushEntry) => {
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    if (entry.isCustom && entry.customBrush) {
      onSelectCustomBrush(entry.customBrush);
      if (onOpenBrushStudio && profile.showBrushStudio) {
        onOpenBrushStudio(entry.baseTool, entry.customBrush);
      } else {
        onOpenAdvanced(entry.baseTool, entry.customBrush);
      }
    } else {
      onSelectBrush(entry.baseTool);
      if (onOpenBrushStudio && profile.showBrushStudio) {
        onOpenBrushStudio(entry.baseTool, null);
      } else {
        onOpenAdvanced(entry.baseTool, null);
      }
    }
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleEquipResolvedBrush = (
    entry: ResolvedBrushEntry,
    stampStyle?: BrushStampStyle,
    presetSettings?: ToolSettings,
    variantKey?: string
  ) => {
    recordRecent(entry.id);
    if (entry.isCustom && entry.customBrush) {
      onSelectCustomBrush(entry.customBrush);
    } else {
      onSelectBrush(entry.baseTool, stampStyle, presetSettings, variantKey);
    }
    onClose();
  };

  const resolveTargetTabAndFamily = (
    overrides: Record<string, ToolFamilyId>
  ): { tab: 'downloaded' | 'normal' | 'other'; family: ToolFamilyId } => {
    if (swappingSlotKind === 'blend' || activeTool === 'blend') {
      return { tab: 'normal', family: 'smudge' };
    }
    if (swappingSlotKind === 'eraser' || activeTool === 'eraser') {
      return { tab: 'normal', family: 'eraser' };
    }
    if (activeTool === 'fill') {
      return { tab: 'normal', family: 'water' };
    }
    if (activeCustomBrushId) {
      const inActive = activeLibrary.customBrushes[activeCustomBrushId];
      if (inActive) {
        const assigned = getBrushFamilyOverride(overrides, inActive.id);
        const downloaded = isDownloadedBrush(activeLibrary.id, inActive);
        return {
          tab: downloaded && !assigned ? 'downloaded' : 'normal',
          family: assigned ?? resolveFamilyForTool(inActive.baseTool, inActive.name, false),
        };
      }
      for (const lib of libraries) {
        if (lib.id === activeLibrary.id) continue;
        const inOther = lib.customBrushes[activeCustomBrushId];
        if (!inOther) continue;
        const assigned = getBrushFamilyOverride(overrides, inOther.id);
        const downloaded = isDownloadedBrush(lib.id, inOther);
        if (downloaded && !assigned) {
          return {
            tab: 'downloaded',
            family: resolveFamilyForTool(inOther.baseTool, inOther.name, false),
          };
        }
        return {
          tab: downloaded && assigned ? 'normal' : 'other',
          family: assigned ?? resolveFamilyForTool(inOther.baseTool, inOther.name, false),
        };
      }
    }
    return {
      tab: 'normal',
      family:
        getBrushFamilyOverride(overrides, activeBrush) ??
        resolveFamilyForTool(activeBrush, TOOL_DESCRIPTIONS[activeBrush]?.label, false),
    };
  };

  useLayoutEffect(() => {
    if (!open) return;
    setLibraryMenuOpen(false);
    setPlusMenuOpen(false);
    setManageSetsOpen(false);
    setActiveSetMenuId(null);
    setActiveBrushMenuId(null);
    setMoveBrushTargetId(null);
    setSwipedBrushId(null);
    setInlinePrompt(null);
    setSearchOpen(false);
    setFavoritesOnly(false);

    const freshOverrides = loadBrushFamilyOverrides();
    setFamilyOverrides(freshOverrides);
    setAutoAssign(loadAutoAssignNewBrushes());
    setAssignTarget(null);

    const target = resolveTargetTabAndFamily(freshOverrides);
    setCollectionTab(target.tab);
    setExpandedFamily(target.family);
    pendingScrollFamilyRef.current = target.family;

    if (isBrushActive) {
      const currentId = activeCustomBrushId ?? activeBrush;
      const homeSet = visibleSets.find((s) => s.brushIds.includes(currentId));
      if (homeSet) setActivePane(homeSet.id);
      const resolved = resolveBrush(currentId);
      if (resolved) {
        setCompactTab(classifyBrushCategory(resolved.baseTool, resolved.label, homeSet?.name));
      }
    } else {
      setCompactTab('sketch');
    }
    setExpandedBrush(null);
  }, [open, activeTool, activeBrush, activeCustomBrushId, swappingSlotKind]);

  useEffect(() => {
    if (open) {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (plusMenuOpen) {
            setPlusMenuOpen(false);
          } else if (searchOpen || query) {
            setQuery('');
            setSearchOpen(false);
          } else {
            onClose();
          }
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    } else {
      setQuery('');
      setSearchOpen(false);
      setPlusMenuOpen(false);
      setFavoritesOnly(false);
      setAssignTarget(null);
      pendingScrollFamilyRef.current = null;
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      clearLongPressTimer();
      clearAccordionPressTimer();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !expandedFamily) return;
    if (pendingScrollFamilyRef.current !== expandedFamily) return;
    pendingScrollFamilyRef.current = null;
    scrollFamilyHeadingToTop(expandedFamily);
  }, [open, expandedFamily, collectionTab]);

  // Ensure activePane & filters stay valid if libraries/sets/mode change
  useEffect(() => {
    if (!profile.showMixTab && blendOnlyFilter) {
      setBlendOnlyFilter(false);
    }
    if (activePane === 'recent' || activePane === 'pinned' || activePane === 'tools') return;
    if (!visibleSets.some((s) => s.id === activePane)) {
      setActivePane(visibleSets[0]?.id ?? 'recent');
    }
  }, [activeLibrary, activePane, artistMode, blendOnlyFilter, profile.showMixTab]);

  useEffect(() => {
    if (rightPaneRef.current) {
      rightPaneRef.current.scrollTop = 0;
    }
    setSwipedBrushId(null);
    setActiveBrushMenuId(null);
    setMoveBrushTargetId(null);
  }, [activePane, activeLibrary.id]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
      if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
      clearLongPressTimer();
      clearAccordionPressTimer();
    };
  }, []);

  const validPinnedEntries = pinnedIds
    .map(resolveBrush)
    .filter((b): b is ResolvedBrushEntry => Boolean(b));
  const validRecentEntries = recentIds
    .map(resolveBrush)
    .filter((b): b is ResolvedBrushEntry => Boolean(b));

  const togglePin = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const exists = pinnedIds.includes(id);
    const next = exists ? pinnedIds.filter((item) => item !== id) : [id, ...pinnedIds];
    setPinnedIds(next);
    saveFavoriteBrushes(next);
    notify(exists ? 'Removed from Favorites' : 'Added to Favorites');
  };

  const handleClearRecent = () => {
    setRecentIds([]);
    saveRecentBrushes([]);
    notify('Cleared Recent brushes');
  };

  const handleFindBrush = (brushId: string) => {
    const homeSet = activeLibrary.sets.find((s) => s.brushIds.includes(brushId));
    if (!homeSet) {
      notify('Brush is not in a set in this library');
      return;
    }
    setQuery('');
    setBlendOnlyFilter(false);
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    setActivePane(homeSet.id);
    setHighlightedBrushId(brushId);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedBrushId(null), 1800);
    notify(`Found in ${homeSet.name}`);
  };

  // --- Brush CRUD & Organization ---

  const getTargetSetIdForCreate = (): string => {
    const currentSet = activeLibrary.sets.find((s) => s.id === activePane);
    if (currentSet) return currentSet.id;
    return activeLibrary.sets[0]?.id ?? '';
  };

  const handleCreateNewBrush = (name: string, baseTool: BrushToolType) => {
    const trimmed = name.trim() || `${TOOL_DESCRIPTIONS[baseTool].label} Custom`;
    const newPreset: CustomBrushPreset = {
      id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed.slice(0, 48),
      baseTool,
      settings: { ...(DEFAULT_TOOL_SETTINGS[baseTool] ?? DEFAULT_TOOL_SETTINGS.brush) },
      createdAt: Date.now(),
    };

    const targetSetId = getTargetSetIdForCreate();
    let destSetId = targetSetId;

    updateActiveLibrary((lib) => {
      const nextCustom = { ...lib.customBrushes, [newPreset.id]: newPreset };
      if (!destSetId || !lib.sets.some((s) => s.id === destSetId)) {
        const createdSet: BrushSetCollection = {
          id: `set-${Date.now()}`,
          name: 'Custom Brushes',
          brushIds: [newPreset.id],
        };
        destSetId = createdSet.id;
        return { ...lib, customBrushes: nextCustom, sets: [createdSet, ...lib.sets] };
      }
      return {
        ...lib,
        customBrushes: nextCustom,
        sets: lib.sets.map((s) =>
          s.id === destSetId ? { ...s, brushIds: [newPreset.id, ...s.brushIds] } : s
        ),
      };
    });

    setInlinePrompt(null);
    setActivePane(destSetId);
    recordRecent(newPreset.id);
    onSelectCustomBrush(newPreset);
    notify(`Created "${newPreset.name}"`);
    onOpenAdvanced(newPreset.baseTool, newPreset);
  };

  const handleDuplicateBrush = (entry: ResolvedBrushEntry, inSetId?: string) => {
    const copyName = `${entry.label} Copy`.slice(0, 48);
    const newPreset: CustomBrushPreset = {
      id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: copyName,
      baseTool: entry.baseTool,
      settings: {
        ...entry.settings,
        multiColors: [...(entry.settings.multiColors ?? [])],
      },
      createdAt: Date.now(),
    };

    const targetSetId =
      inSetId ??
      activeLibrary.sets.find((s) => s.brushIds.includes(entry.id))?.id ??
      getTargetSetIdForCreate();

    updateActiveLibrary((lib) => {
      const nextCustom = { ...lib.customBrushes, [newPreset.id]: newPreset };
      const nextSets = lib.sets.map((s) => {
        if (s.id !== targetSetId) return s;
        const idx = s.brushIds.indexOf(entry.id);
        const nextIds = [...s.brushIds];
        if (idx >= 0) {
          nextIds.splice(idx + 1, 0, newPreset.id);
        } else {
          nextIds.unshift(newPreset.id);
        }
        return { ...s, brushIds: nextIds };
      });
      return { ...lib, customBrushes: nextCustom, sets: nextSets };
    });

    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    notify(`Duplicated "${entry.label}"`);
  };

  const handleRenameCustomBrush = (brushId: string, nextName: string) => {
    const trimmed = nextName.trim().slice(0, 48);
    if (!trimmed) return;
    updateActiveLibrary((lib) => {
      const existing = lib.customBrushes[brushId];
      if (!existing) return lib;
      return {
        ...lib,
        customBrushes: {
          ...lib.customBrushes,
          [brushId]: { ...existing, name: trimmed },
        },
      };
    });
    setInlinePrompt(null);
    setActiveBrushMenuId(null);
    notify(`Renamed to "${trimmed}"`);
  };

  const handleDeleteCustomBrush = (brushId: string, label: string) => {
    updateActiveLibrary((lib) => {
      const nextCustom = { ...lib.customBrushes };
      delete nextCustom[brushId];
      return {
        ...lib,
        customBrushes: nextCustom,
        sets: lib.sets.map((s) => ({
          ...s,
          brushIds: s.brushIds.filter((id) => id !== brushId),
        })),
      };
    });
    const nextPinned = pinnedIds.filter((id) => id !== brushId);
    setPinnedIds(nextPinned);
    saveFavoriteBrushes(nextPinned);
    const nextRecent = recentIds.filter((id) => id !== brushId);
    setRecentIds(nextRecent);
    saveRecentBrushes(nextRecent);
    if (activeCustomBrushId === brushId) {
      onSelectBrush(activeBrush);
    }
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    notify(`Deleted "${label}"`);
  };

  const handleRemoveBrushFromSet = (brushId: string, setId: string, label: string) => {
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.map((s) =>
        s.id === setId ? { ...s, brushIds: s.brushIds.filter((id) => id !== brushId) } : s
      ),
    }));
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    notify(`Removed "${label}" from set`);
  };

  const handleReorderBrushInSet = (setId: string, brushId: string, direction: -1 | 1) => {
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.map((s) => {
        if (s.id !== setId) return s;
        const idx = s.brushIds.indexOf(brushId);
        const targetIdx = idx + direction;
        if (idx < 0 || targetIdx < 0 || targetIdx >= s.brushIds.length) return s;
        const nextIds = [...s.brushIds];
        const [moved] = nextIds.splice(idx, 1);
        nextIds.splice(targetIdx, 0, moved);
        return { ...s, brushIds: nextIds };
      }),
    }));
  };

  const handleMoveOrCopyBrushToSet = (
    brushId: string,
    fromSetId: string | null,
    toSetId: string,
    mode: 'move' | 'copy'
  ) => {
    const destSet = activeLibrary.sets.find((s) => s.id === toSetId);
    if (!destSet) return;
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.map((s) => {
        let ids = s.brushIds;
        if (mode === 'move' && fromSetId && s.id === fromSetId && fromSetId !== toSetId) {
          ids = ids.filter((id) => id !== brushId);
        }
        if (s.id === toSetId && !ids.includes(brushId)) {
          ids = [...ids, brushId];
        }
        return ids === s.brushIds ? s : { ...s, brushIds: ids };
      }),
    }));
    setMoveBrushTargetId(null);
    setActiveBrushMenuId(null);
    notify(mode === 'move' ? `Moved to ${destSet.name}` : `Copied to ${destSet.name}`);
  };

  const handleShareBrush = (entry: ResolvedBrushEntry) => {
    const preset: CustomBrushPreset = entry.customBrush ?? {
      id: `export-${entry.baseTool}`,
      name: entry.label,
      baseTool: entry.baseTool,
      settings: entry.settings,
      createdAt: Date.now(),
    };
    triggerJsonDownload(
      { format: 'atelier-brush-v1', kind: 'brush', brush: preset },
      `${slugifyFilename(entry.label)}.brush.json`
    );
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    notify(`Exported "${entry.label}"`);
  };

  const triggerAbrDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportBrushAbr = async (entry: ResolvedBrushEntry) => {
    try {
      const { encodeAbrBrushPack } = await import('../utils/abrCodec');
      const blob = await encodeAbrBrushPack([
        { name: entry.label, baseTool: entry.baseTool, settings: entry.settings },
      ]);
      triggerAbrDownload(blob, `${slugifyFilename(entry.label)}.abr`);
      setActiveBrushMenuId(null);
      setSwipedBrushId(null);
      notify(`Exported "${entry.label}" as .ABR`);
    } catch {
      notify('Could not encode .ABR brush');
    }
  };

  const handleExportBrushGbr = async (entry: ResolvedBrushEntry) => {
    try {
      const { encodeGbrBrush } = await import('../utils/brushFileCodec');
      const blob = await encodeGbrBrush({
        name: entry.label,
        baseTool: entry.baseTool,
        settings: entry.settings,
      });
      triggerAbrDownload(blob, `${slugifyFilename(entry.label)}.gbr`);
      setActiveBrushMenuId(null);
      setSwipedBrushId(null);
      notify(`Exported "${entry.label}" as .GBR`);
    } catch {
      notify('Could not encode .GBR brush');
    }
  };

  const handleExportBrushPng = async (entry: ResolvedBrushEntry) => {
    try {
      const { encodeBrushTipPng } = await import('../utils/brushFileCodec');
      const blob = await encodeBrushTipPng({
        name: entry.label,
        baseTool: entry.baseTool,
        settings: entry.settings,
      });
      triggerAbrDownload(blob, `${slugifyFilename(entry.label)}-tip.png`);
      setActiveBrushMenuId(null);
      setSwipedBrushId(null);
      notify(`Exported "${entry.label}" tip as .PNG`);
    } catch {
      notify('Could not export .PNG tip');
    }
  };

  // --- Brush Set CRUD ---

  const handleCreateSet = (name: string) => {
    const trimmed = name.trim().slice(0, 40) || 'New Set';
    const newSet: BrushSetCollection = {
      id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: trimmed,
      brushIds: [],
    };
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: [newSet, ...lib.sets],
    }));
    setInlinePrompt(null);
    setActivePane(newSet.id);
    notify(`Created set "${trimmed}"`);
  };

  const handleRenameSet = (setId: string, nextName: string) => {
    const trimmed = nextName.trim().slice(0, 40);
    if (!trimmed) return;
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.map((s) => (s.id === setId ? { ...s, name: trimmed } : s)),
    }));
    setInlinePrompt(null);
    setActiveSetMenuId(null);
    notify(`Renamed set to "${trimmed}"`);
  };

  const handleDuplicateSet = (set: BrushSetCollection) => {
    const clonedCustom: Record<string, CustomBrushPreset> = {};
    const clonedBrushIds = set.brushIds.map((id) => {
      const existingCustom = activeLibrary.customBrushes[id];
      if (!existingCustom) return id;
      const newId = `cb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      clonedCustom[newId] = {
        ...existingCustom,
        id: newId,
        settings: { ...existingCustom.settings },
        createdAt: Date.now(),
      };
      return newId;
    });
    const duplicated: BrushSetCollection = {
      id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${set.name} Copy`.slice(0, 40),
      subtitle: set.subtitle,
      brushIds: clonedBrushIds,
    };
    updateActiveLibrary((lib) => {
      const idx = lib.sets.findIndex((s) => s.id === set.id);
      const nextSets = [...lib.sets];
      nextSets.splice(idx >= 0 ? idx + 1 : 0, 0, duplicated);
      return {
        ...lib,
        customBrushes: { ...lib.customBrushes, ...clonedCustom },
        sets: nextSets,
      };
    });
    setActiveSetMenuId(null);
    setActivePane(duplicated.id);
    notify(`Duplicated "${set.name}"`);
  };

  const handleMoveSet = (setId: string, direction: -1 | 1) => {
    updateActiveLibrary((lib) => {
      const idx = lib.sets.findIndex((s) => s.id === setId);
      const target = idx + direction;
      if (idx < 0 || target < 0 || target >= lib.sets.length) return lib;
      const nextSets = [...lib.sets];
      const [moved] = nextSets.splice(idx, 1);
      nextSets.splice(target, 0, moved);
      return { ...lib, sets: nextSets };
    });
  };

  const handleDeleteSet = (set: BrushSetCollection) => {
    if (activeLibrary.sets.length <= 1) {
      notify('A library must keep at least one set');
      return;
    }
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.filter((s) => s.id !== set.id),
    }));
    setActiveSetMenuId(null);
    if (activePane === set.id) {
      const remaining = activeLibrary.sets.find((s) => s.id !== set.id);
      setActivePane(remaining?.id ?? 'recent');
    }
    notify(`Deleted set "${set.name}"`);
  };

  const serializeSetBrushes = (set: BrushSetCollection): CustomBrushPreset[] =>
    set.brushIds
      .map(resolveBrush)
      .filter((entry): entry is ResolvedBrushEntry => Boolean(entry))
      .map((entry) =>
        entry.customBrush ?? {
          id: `export-${entry.baseTool}`,
          name: entry.label,
          baseTool: entry.baseTool,
          settings: entry.settings,
          createdAt: Date.now(),
        }
      );

  const handleShareSet = (set: BrushSetCollection) => {
    const brushes = serializeSetBrushes(set);
    triggerJsonDownload(
      {
        format: 'atelier-brush-v1',
        kind: 'set',
        set: {
          name: set.name,
          subtitle: set.subtitle,
          brushes,
        },
      },
      `${slugifyFilename(set.name)}.brushset.json`
    );
    setActiveSetMenuId(null);
    notify(`Exported "${set.name}" (${brushes.length} brushes)`);
  };

  const handleExportSetAbr = async (set: BrushSetCollection) => {
    const brushes = serializeSetBrushes(set);
    if (brushes.length === 0) {
      notify('This set has no brushes to export');
      return;
    }
    try {
      const { encodeAbrBrushPack } = await import('../utils/abrCodec');
      const blob = await encodeAbrBrushPack(
        brushes.map((b) => ({ name: b.name, baseTool: b.baseTool, settings: b.settings }))
      );
      triggerAbrDownload(blob, `${slugifyFilename(set.name)}.abr`);
      setActiveSetMenuId(null);
      notify(`Exported "${set.name}.abr" (${brushes.length} tips)`);
    } catch {
      notify('Could not export .ABR pack');
    }
  };

  const handleExportSetBrushset = async (set: BrushSetCollection) => {
    const brushes = serializeSetBrushes(set);
    if (brushes.length === 0) {
      notify('This set has no brushes to export');
      return;
    }
    try {
      const { encodeBrushsetZip } = await import('../utils/brushFileCodec');
      const blob = await encodeBrushsetZip(
        set.name,
        brushes.map((b) => ({ name: b.name, baseTool: b.baseTool, settings: b.settings }))
      );
      triggerAbrDownload(blob, `${slugifyFilename(set.name)}.brushset`);
      setActiveSetMenuId(null);
      notify(`Exported "${set.name}.brushset" (${brushes.length} brushes, Atelier Brush.json format)`);
    } catch {
      notify('Could not export .brushset pack');
    }
  };

  // --- Brush Library CRUD ---

  const handleCreateLibrary = (name: string) => {
    const trimmed = name.trim().slice(0, 40) || 'Custom Library';
    const starterSet: BrushSetCollection = {
      id: `set-${Date.now()}`,
      name: 'Essentials',
      subtitle: 'Custom brush collection',
      brushIds: ['water', 'brush', 'pencil', 'pen'],
    };
    const newLib: BrushLibraryCollection = {
      id: `lib-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: trimmed,
      sets: [starterSet],
      customBrushes: {},
      createdAt: Date.now(),
    };
    onChangeLibraries([...libraries, newLib]);
    onChangeActiveLibraryId(newLib.id);
    setActivePane(starterSet.id);
    setInlinePrompt(null);
    setLibraryMenuOpen(false);
    notify(`Created library "${trimmed}"`);
  };

  const handleRenameLibrary = (libraryId: string, nextName: string) => {
    const trimmed = nextName.trim().slice(0, 40);
    if (!trimmed) return;
    onChangeLibraries(libraries.map((l) => (l.id === libraryId ? { ...l, name: trimmed } : l)));
    setInlinePrompt(null);
    notify(`Renamed library to "${trimmed}"`);
  };

  const handleDuplicateLibrary = (lib: BrushLibraryCollection) => {
    const copy: BrushLibraryCollection = {
      ...lib,
      id: `lib-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${lib.name} Copy`.slice(0, 40),
      isDefault: false,
      sets: lib.sets.map((s, idx) => ({
        ...s,
        id: `set-${Date.now()}-${idx}`,
        isDefault: false,
        brushIds: [...s.brushIds],
      })),
      customBrushes: Object.fromEntries(
        Object.entries(lib.customBrushes).map(([k, v]) => [k, { ...v, settings: { ...v.settings } }])
      ),
      createdAt: Date.now(),
    };
    onChangeLibraries([...libraries, copy]);
    onChangeActiveLibraryId(copy.id);
    setActivePane(copy.sets[0]?.id ?? 'recent');
    setLibraryMenuOpen(false);
    notify(`Duplicated library "${lib.name}"`);
  };

  const handleDeleteLibrary = (lib: BrushLibraryCollection) => {
    if (lib.isDefault || libraries.length <= 1) {
      notify('Default library cannot be deleted');
      return;
    }
    const next = libraries.filter((l) => l.id !== lib.id);
    onChangeLibraries(next);
    if (activeLibrary.id === lib.id && next[0]) {
      onChangeActiveLibraryId(next[0].id);
      setActivePane(next[0].sets[0]?.id ?? 'recent');
    }
    notify(`Deleted library "${lib.name}"`);
  };

  const handleShareLibrary = (lib: BrushLibraryCollection) => {
    const sets = lib.sets.map((s) => ({
      name: s.name,
      subtitle: s.subtitle,
      brushes: s.brushIds
        .map((id) => {
          if (isBuiltInBrushId(id)) {
            const settings = toolSettings[id] ?? DEFAULT_TOOL_SETTINGS[id];
            return {
              id: `export-${id}`,
              name: TOOL_DESCRIPTIONS[id].label,
              baseTool: id,
              settings,
              createdAt: Date.now(),
            };
          }
          return lib.customBrushes[id] ?? null;
        })
        .filter((b): b is CustomBrushPreset => Boolean(b)),
    }));
    triggerJsonDownload(
      {
        format: 'atelier-brush-v1',
        kind: 'library',
        library: { name: lib.name, sets },
      },
      `${slugifyFilename(lib.name)}.brushlibrary.json`
    );
    setLibraryMenuOpen(false);
    notify(`Exported library "${lib.name}"`);
  };

  const handleRestoreDefaultLibrary = () => {
    const freshDefaults = createDefaultBrushLibraries();
    const defaultIds = new Set(freshDefaults.map((l) => l.id));
    const userCustomLibs = libraries.filter(
      (l) => !l.isDefault && !defaultIds.has(l.id) && l.id !== DEFAULT_BRUSH_LIBRARY_ID
    );
    const next = [...freshDefaults, ...userCustomLibs];
    onChangeLibraries(next);
    const targetDefault = freshDefaults[0];
    onChangeActiveLibraryId(targetDefault.id);
    setActivePane(targetDefault.sets[0]?.id ?? 'recent');
    setLibraryMenuOpen(false);
    notify('Restored core brushes');
  };

  // --- Universal Multi-Format File Import (.abr / .brush / .brushset / .gbr / .gih / .vbr / .myb / .kpp / .sut / .json / .zip / images) ---

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;

    setImportingFileLabel(
      fileList.length === 1 ? fileList[0].name : `${fileList.length} brush files`
    );

    let totalAdded = 0;
    let lastSelected: CustomBrushPreset | null = null;
    let lastSetId = '';
    const newSetsToPrepend: BrushSetCollection[] = [];
    const newCustomMap: Record<string, CustomBrushPreset> = {};
    const presetsToPersist: CustomBrushPreset[] = [];
    const formatLabels = new Set<string>();
    let lastErrorMessage = '';

    try {
      for (const file of fileList) {
        setImportingFileLabel(file.name);
        try {
          const lower = file.name.toLowerCase();
          // Preserve full library structure for Atelier .brushlibrary / JSON library files
          if (lower.endsWith('.json') || lower.endsWith('.brushlibrary')) {
            const text = await file.text();
            const payload = parseImportedBrushPayload(text);
            if (payload?.kind === 'library') {
              const libCustom: Record<string, CustomBrushPreset> = {};
              const sets: BrushSetCollection[] = payload.library.sets.map((s, sIdx) => {
                const ids: string[] = [];
                for (const b of s.brushes) {
                  const tagged: CustomBrushPreset = {
                    ...b,
                    sourceKind: b.sourceKind ?? 'userImported',
                  };
                  libCustom[tagged.id] = tagged;
                  ids.push(tagged.id);
                }
                return {
                  id: `set-imp-${Date.now()}-${sIdx}`,
                  name: s.name,
                  subtitle: s.subtitle,
                  brushIds: ids,
                };
              });
              const newLib: BrushLibraryCollection = {
                id: `lib-imp-${Date.now()}`,
                name: payload.library.name,
                sets,
                customBrushes: libCustom,
                createdAt: Date.now(),
              };
              onChangeLibraries([...libraries, newLib]);
              onChangeActiveLibraryId(newLib.id);
              setActivePane(sets[0]?.id ?? 'recent');
              setFavoritesOnly(false);
              setCollectionTab('downloaded');
              notify(`Imported library "${newLib.name}"`);
              return;
            }
          }

          const { decodeAnyBrushFile } = await import('../utils/brushFileCodec');
          const decoded = await decodeAnyBrushFile(file);
          if (decoded.brushes.length === 0) continue;

          const ids: string[] = [];
          for (const rawPreset of decoded.brushes) {
            const preset: CustomBrushPreset = {
              ...rawPreset,
              sourceKind: rawPreset.sourceKind ?? 'userImported',
            };
            if (preset.settings.shaderParams?.tipImageDataUrl) {
              preloadCustomBrushTip(preset.settings.shaderParams.tipImageDataUrl);
            }
            if (preset.settings.shaderParams?.grainImageDataUrl) {
              preloadCustomBrushTip(preset.settings.shaderParams.grainImageDataUrl);
            }
            newCustomMap[preset.id] = preset;
            presetsToPersist.push(preset);
            ids.push(preset.id);
            if (!lastSelected) lastSelected = preset;
          }
          const newSet: BrushSetCollection = {
            id: `set-imp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: decoded.packName.slice(0, 40),
            subtitle: decoded.sourceSubtitle,
            brushIds: ids,
          };
          newSetsToPrepend.push(newSet);
          lastSetId = newSet.id;
          totalAdded += ids.length;
          formatLabels.add(decoded.formatLabel);
        } catch (err) {
          lastErrorMessage = err instanceof Error ? err.message : '';
          // Keep trying remaining files if multiple were selected
          if (fileList.length === 1) {
            notify(lastErrorMessage || `Could not read "${file.name}"`);
            return;
          }
        }
      }

      if (totalAdded === 0) {
        notify(lastErrorMessage || 'No supported brushes found in selected file(s)');
        return;
      }

      const importedPackNames = new Set(
        newSetsToPrepend.map((s) => s.name.trim().toLowerCase())
      );
      const replacedBrushIds: string[] = [];
      updateActiveLibrary((lib) => {
        const nextCustom = { ...lib.customBrushes };
        const keptSets = lib.sets.filter((s) => {
          if (!s.isDefault && importedPackNames.has(s.name.trim().toLowerCase())) {
            for (const bid of s.brushIds) {
              delete nextCustom[bid];
              replacedBrushIds.push(bid);
            }
            return false;
          }
          return true;
        });
        return {
          ...lib,
          customBrushes: { ...nextCustom, ...newCustomMap },
          sets: [...newSetsToPrepend, ...keptSets],
        };
      });
      for (const oldId of replacedBrushIds) {
        void deleteUserBrush(oldId);
      }
      if (presetsToPersist.length > 0) {
        void saveUserBrushes(presetsToPersist);
      }
      if (lastSetId) setActivePane(lastSetId);
      setFavoritesOnly(false);
      setCollectionTab('downloaded');
      if (lastSelected) {
        const fam = resolveFamilyForTool(lastSelected.baseTool, lastSelected.name, false);
        setExpandedFamily(fam);
        onSelectCustomBrush(lastSelected);
        recordRecent(lastSelected.id);
      }
      const fmtText = Array.from(formatLabels).join(', ');
      notify(
        totalAdded === 1 && lastSelected
          ? `Added "${lastSelected.name}" (${fmtText})`
          : `Added ${totalAdded} brushes (${fmtText})`
      );
    } finally {
      setImportingFileLabel(null);
    }
  };

  // --- Search matching ---

  const normalizedQuery = query.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;
  const showFilteredResults = isSearching || blendOnlyFilter;

  const allLibraryBrushEntries: ResolvedBrushEntry[] = (() => {
    const seen = new Set<string>();
    const out: ResolvedBrushEntry[] = [];
    for (const s of activeLibrary.sets) {
      for (const id of s.brushIds) {
        if (seen.has(id)) continue;
        seen.add(id);
        const resolved = resolveBrush(id);
        if (resolved) out.push(resolved);
      }
    }
    for (const b of Object.values(activeLibrary.customBrushes)) {
      if (seen.has(b.id)) continue;
      seen.add(b.id);
      const resolved = resolveBrush(b.id);
      if (resolved) out.push(resolved);
    }
    for (const id of BRUSH_TOOLS) {
      if (seen.has(id)) continue;
      seen.add(id);
      const resolved = resolveBrush(id);
      if (resolved) out.push(resolved);
    }
    return out;
  })();

  const matchesBrushQuery = (entry: ResolvedBrushEntry) => {
    const blends = isColorMixingBrush(entry.settings);
    if (blendOnlyFilter && !blends) return false;
    if (!normalizedQuery) return true;
    if (
      blends &&
      (normalizedQuery === 'blend' ||
        normalizedQuery === 'blends' ||
        normalizedQuery === 'mix' ||
        normalizedQuery === 'wet')
    ) {
      return true;
    }
    const baseInfo = TOOL_DESCRIPTIONS[entry.baseTool];
    const stamps = BRUSH_STAMP_PRESETS[entry.baseTool] ?? [];
    const setNames = activeLibrary.sets
      .filter((s) => s.brushIds.includes(entry.id))
      .map((s) => s.name.toLowerCase())
      .join(' ');
    return (
      entry.label.toLowerCase().includes(normalizedQuery) ||
      baseInfo.label.toLowerCase().includes(normalizedQuery) ||
      baseInfo.shortDesc.toLowerCase().includes(normalizedQuery) ||
      setNames.includes(normalizedQuery) ||
      stamps.some(
        (s) =>
          s.label.toLowerCase().includes(normalizedQuery) ||
          s.desc.toLowerCase().includes(normalizedQuery)
      )
    );
  };

  const matchesUtilityQuery = (toolId: UtilityToolType) => {
    if (!normalizedQuery) return true;
    const info = TOOL_DESCRIPTIONS[toolId];
    const extra =
      toolId === 'blend'
        ? 'smudge soften blur mix smear gaussian smooth water watercolor diffuse wash bleed'
        : toolId === 'eraser'
        ? 'erase rubber remove clear hard clean soft airbrush kneaded putty textured grain charcoal'
        : 'bucket flood paint fill';
    return (
      info.label.toLowerCase().includes(normalizedQuery) ||
      info.shortDesc.toLowerCase().includes(normalizedQuery) ||
      extra.includes(normalizedQuery)
    );
  };

  const matchesSelectionQuery = () => {
    if (!normalizedQuery) return true;
    return 'select selection lasso marquee mask isolate freehand rectangle ellipse'.includes(
      normalizedQuery
    );
  };

  const activeBlendMode: BlendToolMode = toolSettings.blend.blendModeType ?? 'smudge';
  const activeEraserStyle: EraserStyle = toolSettings.eraser.eraserStyle ?? 'hard';
  const activeEraserPreset =
    ERASER_STYLE_PRESETS.find((e) => e.id === activeEraserStyle) ?? ERASER_STYLE_PRESETS[0];

  const activeCustomPreset = activeCustomBrushId
    ? activeLibrary.customBrushes[activeCustomBrushId] ?? null
    : null;

  const activeToolDisplayTitle = activeCustomPreset
    ? activeCustomPreset.name
    : activeTool === 'blend'
    ? activeBlendMode === 'soften'
      ? 'Blur'
      : activeBlendMode === 'watercolor'
      ? 'Water Blend'
      : 'Smudge'
    : activeTool === 'eraser'
    ? `Eraser · ${activeEraserPreset.label}`
    : TOOL_DESCRIPTIONS[activeTool].label;

  // --- Brush Row Renderer (Built-in & Custom, Swipe-Left & Action Menu) ---

  const renderBrushRow = (
    entry: ResolvedBrushEntry,
    context: { setId?: string; indexInSet?: number; totalInSet?: number; showFind?: boolean } = {}
  ) => {
    const selected =
      isBrushActive &&
      (entry.isCustom
        ? activeCustomBrushId === entry.id
        : !activeCustomBrushId && activeBrush === entry.baseTool);
    const stamps = BRUSH_STAMP_PRESETS[entry.baseTool] ?? [];
    const hasMultipleStamps =
      !entry.isCustom && stamps.length > 1 && profile.showTipVariations;
    const expanded = hasMultipleStamps && expandedBrush === entry.id;
    const currentStamp: BrushStampStyle = stamps.some((s) => s.id === entry.settings.stampStyle)
      ? (entry.settings.stampStyle as BrushStampStyle)
      : stamps[0]?.id ?? 'classic';
    const isPinned = pinnedIds.includes(entry.id);
    const isMenuOpen = profile.showCustomBrushCreation && activeBrushMenuId === entry.id;
    const isSwiped = profile.showCustomBrushCreation && swipedBrushId === entry.id;
    const isHighlighted = highlightedBrushId === entry.id;
    const isMoveOpen = moveBrushTargetId === entry.id;

    const canReorder =
      Boolean(context.setId) &&
      typeof context.indexInSet === 'number' &&
      typeof context.totalInSet === 'number' &&
      context.totalInSet > 1;

    return (
      <div
        key={`${context.setId ?? compactTab}-${entry.id}`}
        onPointerDown={(e) => {
          longPressTriggeredRef.current = false;
          swipeStartRef.current = { x: e.clientX, y: e.clientY, id: entry.id };
          if (profile.showCustomBrushCreation) {
            clearLongPressTimer();
            longPressTimerRef.current = window.setTimeout(() => {
              longPressTriggeredRef.current = true;
              setMoveBrushTargetId(null);
              setActiveBrushMenuId(entry.id);
              if (typeof navigator !== 'undefined' && navigator.vibrate) {
                try {
                  navigator.vibrate(12);
                } catch {
                  return;
                }
              }
            }, 460);
          }
        }}
        onPointerMove={(e) => {
          const start = swipeStartRef.current;
          if (!start || start.id !== entry.id) return;
          if (Math.abs(e.clientX - start.x) > 10 || Math.abs(e.clientY - start.y) > 10) {
            clearLongPressTimer();
          }
        }}
        onPointerUp={() => {
          clearLongPressTimer();
          swipeStartRef.current = null;
        }}
        onPointerCancel={() => {
          clearLongPressTimer();
          swipeStartRef.current = null;
        }}
        onContextMenu={(e) => {
          if (!profile.showCustomBrushCreation) return;
          e.preventDefault();
          clearLongPressTimer();
          setMoveBrushTargetId(null);
          setActiveBrushMenuId(entry.id);
        }}
        className={`relative rounded-xl border p-2 flex flex-col gap-1 transition active:scale-[0.98] ${
          isHighlighted
            ? 'bg-[#E85D3F]/14 border-[#E85D3F]/80'
            : selected
            ? 'bg-[#E85D3F]/[0.11] border-[#E85D3F]/75'
            : isMenuOpen
            ? 'bg-[#F8F9FB] border-black/25'
            : 'bg-[#F6F7F9] border-black/[0.08] hover:border-black/20'
        }`}
      >
        <div className="flex items-center justify-between gap-1 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (longPressTriggeredRef.current) {
                longPressTriggeredRef.current = false;
                return;
              }
              handleEquipResolvedBrush(entry);
            }}
            aria-label={`Select ${entry.label}`}
            className="flex-1 min-w-0 text-left flex items-center gap-1"
          >
            <span
              className={`text-[11px] font-semibold leading-tight truncate ${
                selected ? 'text-[#C84023]' : 'text-[#141418]'
              }`}
            >
              {entry.label}
            </span>
            {entry.isModified && (
              <span
                title="Modified from default"
                className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
              />
            )}
          </button>

          <button
            type="button"
            onClick={(e) => togglePin(entry.id, e)}
            aria-label={isPinned ? `Unstar ${entry.label}` : `Star ${entry.label}`}
            aria-pressed={isPinned}
            className={`w-6 h-6 -my-0.5 -mr-0.5 rounded-lg flex items-center justify-center shrink-0 transition active:scale-90 ${
              isPinned
                ? 'text-amber-500 hover:bg-amber-500/12'
                : 'text-[#8E8E9E] hover:text-[#141418] hover:bg-black/[0.06]'
            }`}
          >
            <Star className={`w-3 h-3 ${isPinned ? 'fill-current' : ''}`} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (longPressTriggeredRef.current) {
              longPressTriggeredRef.current = false;
              return;
            }
            handleEquipResolvedBrush(entry);
          }}
          aria-label={`Equip ${entry.label}`}
          className="w-full block text-left"
        >
          <HorizontalStrokeSample
            brush={entry.baseTool}
            stampStyle={currentStamp}
            settings={entry.settings}
            color={color}
            compact
          />
        </button>

        {isMenuOpen && (
          <div className="mt-0.5 pt-1.5 border-t border-black/[0.08] space-y-1.5 col-span-full">
            <div className="flex flex-wrap gap-1">
              {profile.showBrushStudio && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveBrushMenuId(null);
                    if (entry.isCustom && entry.customBrush) {
                      onSelectCustomBrush(entry.customBrush);
                      if (onOpenBrushStudio) {
                        onOpenBrushStudio(entry.baseTool, entry.customBrush);
                      } else {
                        onOpenAdvanced(entry.baseTool, entry.customBrush);
                      }
                    } else {
                      onSelectBrush(entry.baseTool);
                      if (onOpenBrushStudio) {
                        onOpenBrushStudio(entry.baseTool, null);
                      } else {
                        onOpenAdvanced(entry.baseTool, null);
                      }
                    }
                  }}
                  className="min-h-[28px] px-2 rounded-lg bg-[#E85D3F] hover:bg-[#d85033] text-white text-[10.5px] font-semibold flex items-center gap-1 transition"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Studio</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleDuplicateBrush(entry, context.setId)}
                className="min-h-[32px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[11px] font-medium flex items-center gap-1 transition"
              >
                <Copy className="w-3 h-3" />
                <span>Duplicate</span>
              </button>

              <button
                type="button"
                onClick={() => setMoveBrushTargetId((prev) => (prev === entry.id ? null : entry.id))}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 transition ${
                  isMoveOpen
                    ? 'bg-[#141418] text-white'
                    : 'bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418]'
                }`}
              >
                <FolderInput className="w-3 h-3" />
                <span>Move / Copy</span>
              </button>

              {context.showFind && (
                <button
                  type="button"
                  onClick={() => handleFindBrush(entry.id)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <ArrowRight className="w-3 h-3" />
                  <span>Find in Set</span>
                </button>
              )}

              {hasMultipleStamps && (
                <button
                  type="button"
                  onClick={() => {
                    setExpandedBrush((prev) => (prev === entry.id ? null : entry.id));
                    setActiveBrushMenuId(null);
                  }}
                  className="min-h-[32px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <Layers className="w-3 h-3" />
                  <span>{expanded ? 'Hide Tips' : `Tips (${stamps.length})`}</span>
                </button>
              )}

              {entry.isCustom && (
                <button
                  type="button"
                  onClick={() =>
                    setInlinePrompt({ mode: 'rename-brush', brushId: entry.id, value: entry.label })
                  }
                  className="min-h-[32px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Rename</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveBrushMenuId(null)}
                aria-label="Close brush actions"
                className="ml-auto min-h-[32px] px-2 rounded-lg text-[#646472] hover:text-[#141418] text-[11px] font-medium"
              >
                Done
              </button>

              {canReorder && context.setId && (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={context.indexInSet === 0}
                    onClick={() => handleReorderBrushInSet(context.setId!, entry.id, -1)}
                    aria-label="Move brush up"
                    title="Move up"
                    className="w-8 h-[32px] rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-[#141418] flex items-center justify-center transition"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={context.indexInSet === (context.totalInSet ?? 1) - 1}
                    onClick={() => handleReorderBrushInSet(context.setId!, entry.id, 1)}
                    aria-label="Move brush down"
                    title="Move down"
                    className="w-8 h-[32px] rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-[#141418] flex items-center justify-center transition"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              )}

              {!entry.isCustom && (
                <button
                  type="button"
                  onClick={() => {
                    onResetBuiltInBrush(entry.baseTool);
                    setActiveBrushMenuId(null);
                    notify(`Reset "${entry.label}" to defaults`);
                  }}
                  className="min-h-[32px] px-2.5 rounded-lg bg-amber-500/14 hover:bg-amber-500/24 text-amber-700 text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}

              {!entry.isCustom &&
                context.setId &&
                activeLibrary.sets.filter((s) => s.brushIds.includes(entry.id)).length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveBrushFromSet(entry.id, context.setId!, entry.label)}
                    className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/14 hover:bg-rose-500/24 text-rose-700 text-[11px] font-medium flex items-center gap-1 transition"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                )}

              {entry.isCustom && (
                <button
                  type="button"
                  onClick={() => handleDeleteCustomBrush(entry.id, entry.label)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/14 hover:bg-rose-500/24 text-rose-700 text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <div className="pt-1.5 border-t border-black/[0.06] flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#646472] mr-0.5">
                Export
              </span>
              <button
                type="button"
                onClick={() => handleShareBrush(entry)}
                className="min-h-[28px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[10.5px] font-medium flex items-center gap-1 transition"
              >
                <Share2 className="w-3 h-3" />
                <span>JSON</span>
              </button>
              {profile.showAbrImportExport && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void handleExportBrushAbr(entry);
                    }}
                    className="min-h-[28px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[10.5px] font-medium flex items-center gap-1 transition"
                  >
                    <Download className="w-3 h-3 text-sky-600" />
                    <span>.ABR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleExportBrushGbr(entry);
                    }}
                    className="min-h-[28px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[10.5px] font-medium flex items-center gap-1 transition"
                  >
                    <Download className="w-3 h-3 text-emerald-600" />
                    <span>.GBR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleExportBrushPng(entry);
                    }}
                    className="min-h-[28px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[10.5px] font-medium flex items-center gap-1 transition"
                  >
                    <Download className="w-3 h-3 text-amber-600" />
                    <span>.PNG</span>
                  </button>
                </>
              )}
            </div>

            {/* Inline Move / Copy to Set Picker */}
            {isMoveOpen && (
              <div className="pt-1.5 border-t border-black/[0.08] space-y-1">
                <div className="text-[10px] font-medium text-[#646472]">
                  Choose destination set:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeLibrary.sets.map((s) => {
                    const isCurrent = s.id === context.setId;
                    return (
                      <div
                        key={s.id}
                        className="inline-flex items-center rounded-lg bg-white border border-black/10 overflow-hidden"
                      >
                        <span className="px-2 py-1 text-[10.5px] text-[#282832]">{s.name}</span>
                        {!isCurrent && (
                          <>
                            {context.setId && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleMoveOrCopyBrushToSet(entry.id, context.setId!, s.id, 'move')
                                }
                                className="px-1.5 py-1 text-[10px] font-semibold text-[#C84023] hover:bg-black/[0.06] border-l border-black/10"
                              >
                                Move
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleMoveOrCopyBrushToSet(
                                  entry.id,
                                  context.setId ?? null,
                                  s.id,
                                  'copy'
                                )
                              }
                              className="px-1.5 py-1 text-[10px] font-semibold text-sky-700 hover:bg-black/[0.06] border-l border-black/10"
                            >
                              Copy
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Expanded Built-in Tip Picker */}
        {expanded && hasMultipleStamps && (
          <div className="pb-2 pt-0.5 space-y-0.5 border-t border-black/[0.06]">
            {stamps.map((stamp) => {
              const isEquippedStamp = selected && currentStamp === stamp.id;
              return (
                <button
                  key={stamp.id}
                  type="button"
                  onClick={() => handleEquipResolvedBrush(entry, stamp.id)}
                  className={`w-full min-h-[48px] px-3 py-1 flex items-center gap-2.5 text-left transition active:scale-[0.99] ${
                    isEquippedStamp ? 'bg-[#E85D3F]/14' : 'hover:bg-black/[0.04]'
                  }`}
                >
                  <FootprintStampBadge
                    brush={entry.baseTool}
                    stampStyle={stamp.id}
                    settings={entry.settings}
                    color={color}
                    active={isEquippedStamp}
                  />

                  <div className="flex-1 min-w-0">
                    <HorizontalStrokeSample
                      brush={entry.baseTool}
                      stampStyle={stamp.id}
                      settings={entry.settings}
                      color={color}
                      compact
                    />
                    <span
                      className={`block text-[10.5px] font-medium truncate px-0.5 ${
                        isEquippedStamp ? 'text-[#C84023]' : 'text-[#646472]'
                      }`}
                    >
                      {stamp.label}
                    </span>
                  </div>

                  <div className="w-4 flex items-center justify-center shrink-0">
                    {isEquippedStamp && <Check className="w-3.5 h-3.5 text-[#E85D3F]" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // --- Right Panes ---

  const renderSmudgePane = () => (
    <div className="p-2 grid grid-cols-3 gap-1.5">
      {BLEND_TOOL_PRESETS.map((preset) => {
        const isEquipped = activeTool === 'blend' && activeBlendMode === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              onSelectUtilityTool('blend', { blendModeType: preset.id });
              onClose();
            }}
            className={`p-2 rounded-xl border text-center transition active:scale-[0.98] flex flex-col items-center gap-1 ${
              isEquipped
                ? 'bg-[#E85D3F]/14 border-[#E85D3F]/70'
                : 'bg-[#F6F7F9] border-black/10 hover:bg-black/[0.05]'
            }`}
          >
            <BlendModeBadge mode={preset.id} active={isEquipped} />
            <span
              className={`text-[11px] font-semibold leading-tight truncate max-w-full ${
                isEquipped ? 'text-[#C84023]' : 'text-[#141418]'
              }`}
            >
              {preset.label}
            </span>
          </button>
        );
      })}
    </div>
  );

  const renderErasePane = () => (
    <div className="p-2 grid grid-cols-2 gap-1.5">
      {ERASER_STYLE_PRESETS.map((preset) => {
        const isEquipped = activeTool === 'eraser' && activeEraserStyle === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              onSelectUtilityTool('eraser', { eraserStyle: preset.id });
              onClose();
            }}
            className={`p-2 rounded-xl border text-left transition active:scale-[0.98] flex flex-col gap-1 ${
              isEquipped
                ? 'bg-[#E85D3F]/14 border-[#E85D3F]/70'
                : 'bg-[#F6F7F9] border-black/10 hover:bg-black/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span
                className={`text-[11px] font-semibold truncate ${
                  isEquipped ? 'text-[#C84023]' : 'text-[#141418]'
                }`}
              >
                {preset.label}
              </span>
              {isEquipped && <Check className="w-3 h-3 text-[#E85D3F] shrink-0" />}
            </div>
            <EraserStrokeSample
              eraserStyle={preset.id}
              settings={toolSettings.eraser}
              compact
            />
          </button>
        );
      })}
    </div>
  );

  const renderCompactCategoryGrid = (cat: CompactCategoryId) => {
    const entries =
      cat === 'recent'
        ? validRecentEntries
        : cat === 'pinned'
        ? validPinnedEntries
        : (() => {
            const setLookup = new Map<string, string>();
            for (const s of activeLibrary.sets) {
              for (const id of s.brushIds) {
                if (!setLookup.has(id)) setLookup.set(id, s.name);
              }
            }
            return allLibraryBrushEntries.filter(
              (entry) => classifyBrushCategory(entry.baseTool, entry.label, setLookup.get(entry.id)) === cat
            );
          })();

    if (entries.length === 0) {
      return (
        <div className="px-5 py-10 text-center space-y-1">
          <p className="text-xs font-medium text-[#646472]">
            {cat === 'recent'
              ? 'No recent brushes yet'
              : cat === 'pinned'
              ? 'No starred brushes yet'
              : 'No brushes in this category yet'}
          </p>
          <p className="text-[10.5px] text-[#787886]">
            {cat === 'pinned'
              ? 'Tap the star icon on any brush tile'
              : 'Pick a different tab or tap + to add brushes'}
          </p>
        </div>
      );
    }

    return (
      <div className="p-2 space-y-1.5">
        {cat === 'recent' && validRecentEntries.length > 0 && (
          <div className="flex justify-end px-0.5">
            <button
              type="button"
              onClick={handleClearRecent}
              className="text-[10.5px] font-medium text-[#646472] hover:text-rose-600 transition"
            >
              Clear Recents
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          {entries.map((entry) => renderBrushRow(entry, { showFind: true }))}
        </div>
      </div>
    );
  };

  const renderRecentPane = () => renderCompactCategoryGrid('recent');
  const renderPinnedPane = () => renderCompactCategoryGrid('pinned');

  const renderSetPane = (set: BrushSetCollection) => {
    const entries = set.brushIds
      .map(resolveBrush)
      .filter((b): b is ResolvedBrushEntry => Boolean(b));
    const setIndex = activeLibrary.sets.findIndex((s) => s.id === set.id);
    const setActionsOpen = profile.showCustomBrushCreation && activeSetMenuId === set.id;

    return (
      <div>
        {setActionsOpen && (
          <div className="px-2.5 py-2 bg-[#F3F4F6] border-b border-black/10 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setInlinePrompt({ mode: 'new-brush', name: '', baseTool: 'brush' })
              }
              className="min-h-[28px] px-2 rounded-lg bg-[#E85D3F]/15 hover:bg-[#E85D3F]/25 text-[#C84023] text-[10.5px] font-semibold flex items-center gap-1"
            >
              <Plus className="w-3 h-3 text-[#E85D3F]" />
              <span>Brush</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setInlinePrompt({ mode: 'rename-set', setId: set.id, value: set.name })
              }
              className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
            >
              <Edit3 className="w-3 h-3" />
              <span>Rename</span>
            </button>
            <button
              type="button"
              onClick={() => handleDuplicateSet(set)}
              className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              onClick={() => handleShareSet(set)}
              className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
            >
              <Share2 className="w-3 h-3" />
              <span>JSON</span>
            </button>
            {profile.showAbrImportExport && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    void handleExportSetAbr(set);
                  }}
                  className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
                >
                  <Download className="w-3 h-3 text-sky-600" />
                  <span>.ABR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleExportSetBrushset(set);
                  }}
                  className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
                >
                  <Download className="w-3 h-3 text-[#E85D3F]" />
                  <span>.BRUSHSET</span>
                </button>
              </>
            )}
            <button
              type="button"
              disabled={setIndex <= 0}
              onClick={() => handleMoveSet(set.id, -1)}
              title="Move set up"
              className="w-7 h-[28px] rounded-lg bg-black/[0.05] hover:bg-black/[0.1] disabled:opacity-35 text-[#282832] flex items-center justify-center"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={setIndex >= activeLibrary.sets.length - 1}
              onClick={() => handleMoveSet(set.id, 1)}
              title="Move set down"
              className="w-7 h-[28px] rounded-lg bg-black/[0.05] hover:bg-black/[0.1] disabled:opacity-35 text-[#282832] flex items-center justify-center"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            {activeLibrary.sets.length > 1 && (
              <button
                type="button"
                onClick={() => handleDeleteSet(set)}
                className="min-h-[28px] px-2 rounded-lg bg-rose-500/14 hover:bg-rose-500/22 text-rose-700 text-[10.5px] font-medium flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            )}
          </div>
        )}

        {entries.length === 0 ? (
          <div className="px-5 py-10 text-center space-y-2.5">
            <p className="text-xs font-medium text-[#646472]">Empty set</p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setInlinePrompt({ mode: 'new-brush', name: '', baseTool: 'brush' })
                }
                className="min-h-[34px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#D94F32] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Brush</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[34px] px-3 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-2 grid grid-cols-2 gap-1.5">
            {entries.map((entry, idx) =>
              renderBrushRow(entry, {
                setId: set.id,
                indexInSet: idx,
                totalInSet: entries.length,
              })
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSearchResults = () => {
    const allowedUtilities = UTILITY_TOOLS.filter((u) => profile.allowedUtilities.includes(u));
    const matchingUtilities = blendOnlyFilter
      ? allowedUtilities.includes('blend') && (!isSearching || matchesUtilityQuery('blend'))
        ? (['blend'] as UtilityToolType[])
        : []
      : allowedUtilities.filter(matchesUtilityQuery);
    const showSelect = profile.canUseSelection && !blendOnlyFilter && matchesSelectionQuery();
    const matchingBrushes = allLibraryBrushEntries.filter(matchesBrushQuery);

    if (matchingUtilities.length === 0 && !showSelect && matchingBrushes.length === 0) {
      return (
        <div className="px-6 py-10 text-center text-xs text-[#646472]">
          {blendOnlyFilter && !isSearching
            ? 'No blending brushes found.'
            : `No brushes or tools match “${query.trim()}”.`}
        </div>
      );
    }

    return (
      <div>
        {(matchingUtilities.length > 0 || showSelect) && (
          <div className="p-3 border-b border-black/10 space-y-2">
            {matchingUtilities.includes('blend') && (
              <div className="grid grid-cols-3 gap-1.5">
                {BLEND_TOOL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelectUtilityTool('blend', { blendModeType: preset.id });
                      onClose();
                    }}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center gap-2 text-left transition"
                  >
                    <BlendModeBadge
                      mode={preset.id}
                      active={activeTool === 'blend' && activeBlendMode === preset.id}
                    />
                    <span className="text-xs font-semibold text-[#141418] truncate">
                      {preset.label}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {matchingUtilities.includes('eraser') && (
              <div className="grid grid-cols-2 gap-1.5">
                {ERASER_STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelectUtilityTool('eraser', { eraserStyle: preset.id });
                      onClose();
                    }}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center gap-2 text-left transition"
                  >
                    <EraserStyleBadge
                      styleId={preset.id}
                      active={activeTool === 'eraser' && activeEraserStyle === preset.id}
                    />
                    <span className="text-xs font-semibold text-[#141418] truncate">
                      {preset.label}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {(matchingUtilities.includes('fill') || showSelect) && (
              <div className="grid grid-cols-2 gap-1.5">
                {matchingUtilities.includes('fill') && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectUtilityTool('fill');
                      onClose();
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center gap-2 text-left transition"
                  >
                    <UtilitySilhouetteIcon
                      tool="fill"
                      active={activeTool === 'fill'}
                      className="w-5 h-6"
                    />
                    <span className="text-xs font-semibold text-[#141418]">Fill Bucket</span>
                  </button>
                )}
                {showSelect && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectSelectionTool();
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center gap-2 text-left transition"
                  >
                    <Lasso className="w-4 h-4 text-[#282832]" />
                    <span className="text-xs font-semibold text-[#141418]">Select</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="p-2 grid grid-cols-2 gap-1.5">
          {matchingBrushes.map((entry) => renderBrushRow(entry, { showFind: true }))}
        </div>
      </div>
    );
  };

  type AccordionItem = {
    key: string;
    pinId: string;
    searchText: string;
    family: ToolFamilyId;
    glyph: TipGlyphKind;
    active: boolean;
    label?: string;
    isDownloaded?: boolean;
    entry?: ResolvedBrushEntry;
    stampStyle?: BrushStampStyle;
    presetSettings?: ToolSettings;
    previewShape?: TayasuiStrokePreset['previewShape'];
    patternId?: SketchesPatternId;
    utilityKind?: 'smudge' | 'eraser';
    blendModeType?: BlendToolMode;
    eraserStyle?: EraserStyle;
  };

  type AccordionFamilyGroup = {
    id: ToolFamilyId;
    signatureItem: AccordionItem;
    items: AccordionItem[];
  };

  const isUserCreatedBrush = (preset: CustomBrushPreset): boolean =>
    /^cb-\d{10,}/.test(preset.id) ||
    preset.sourceKind === 'userImported' ||
    preset.sourceKind === 'userPhoto';

  const isDownloadedBrush = (libId: string, preset: CustomBrushPreset): boolean => {
    const isCuratedDefault = libId === DEFAULT_BRUSH_LIBRARY_ID;
    return (
      preset.sourceKind === 'userImported' ||
      preset.id.startsWith('cb-imp') ||
      preset.id.startsWith('cb-orig') ||
      preset.id.startsWith('cb-dl') ||
      Boolean(preset.settings.shaderParams?.tipImageDataUrl) ||
      !isCuratedDefault
    );
  };

  const resolveEffectiveFamily = (id: string, baseTool: ToolType, label?: string): ToolFamilyId =>
    getBrushFamilyOverride(familyOverrides, id) ?? resolveFamilyForTool(baseTool, label, false);

  const finalizeFamilies = (
    map: Map<ToolFamilyId, AccordionItem[]>,
    order: ToolFamilyId[] = ASSIGNABLE_TOOL_FAMILIES
  ): AccordionFamilyGroup[] => {
    const out: AccordionFamilyGroup[] = [];
    for (const famId of order) {
      const items = map.get(famId) ?? [];
      if (items.length === 0) continue;
      const sigBrush = getSignatureBrushForFamily(famId);
      const sigItem = items.find((it) => it.entry?.baseTool === sigBrush) ?? items[0];
      out.push({ id: famId, signatureItem: sigItem, items });
    }
    return out;
  };

  const buildAccordionFamilies = (): AccordionFamilyGroup[] => {
    const map = new Map<ToolFamilyId, AccordionItem[]>();
    [...ASSIGNABLE_TOOL_FAMILIES, 'fx', 'custom'].forEach((f) => map.set(f as ToolFamilyId, []));

    for (const famDef of SKETCHES_STROKE_FAMILIES) {
      const bucket = map.get(famDef.id);
      if (!bucket) continue;
      const activeFamilyKey =
        lastPickedByFamily[`normal:${famDef.id}`] ?? lastPickedByFamily[famDef.id];
      const activeFamilyMatchesCurrentTool = Boolean(
        activeFamilyKey &&
          famDef.presets.some((p) => p.id === activeFamilyKey && p.tool === activeBrush)
      );
      let matchedToolFallback = false;
      for (let idx = 0; idx < famDef.presets.length; idx++) {
        const preset = famDef.presets[idx];
        if (!profile.allowedBrushes.includes(preset.tool)) continue;
        const baseSettings = DEFAULT_TOOL_SETTINGS[preset.tool];
        const currentSettings = toolSettings[preset.tool] ?? baseSettings;
        const presetSettings = materializeTayasuiStrokeSettings(preset, baseSettings);
        const itemKey = preset.id;
        const activePatternOnMarker = Boolean(toolSettings.marker?.shaderParams?.sketchesPatternId);
        const toolMatches =
          isBrushActive &&
          !activeCustomBrushId &&
          activeBrush === preset.tool &&
          !(preset.tool === 'marker' && activePatternOnMarker);
        let isActive = false;
        if (toolMatches) {
          if (activeFamilyMatchesCurrentTool) {
            isActive = activeFamilyKey === itemKey;
          } else if (!matchedToolFallback) {
            isActive = true;
            matchedToolFallback = true;
          }
        }
        const resolved: ResolvedBrushEntry = {
          id: preset.tool,
          isCustom: false,
          baseTool: preset.tool,
          label: preset.label,
          settings: presetSettings,
          isModified: isBuiltInBrushModified(preset.tool, currentSettings),
        };
        bucket.push({
          key: itemKey,
          pinId: preset.tool,
          label: preset.label,
          searchText: `${TOOL_FAMILY_LABELS[famDef.id]} ${preset.label} ${preset.desc} ${preset.tool} ${famDef.id}`.toLowerCase(),
          family: famDef.id,
          glyph: preset.glyph,
          active: isActive,
          entry: resolved,
          stampStyle: preset.stampStyle,
          presetSettings,
          previewShape: preset.previewShape,
        });
      }
    }

    const smudgeBucket = map.get('smudge')!;
    const activeBlendMode = toolSettings.blend?.blendModeType ?? 'smudge';
    const primarySmudgeModes: { id: BlendToolMode; label: string; glyph: TipGlyphKind }[] = [
      { id: 'smudge', label: 'Smudge', glyph: 'droplet' },
      { id: 'soften', label: 'Blur', glyph: 'largeCircle' },
      { id: 'watercolor', label: 'Water Blend', glyph: 'doubleSquares' },
      { id: 'stipple', label: 'Stipple', glyph: 'stippleDots' },
      { id: 'grain', label: 'Grain', glyph: 'dottedCluster' },
    ];
    for (const sm of primarySmudgeModes) {
      smudgeBucket.push({
        key: `blend:${sm.id}`,
        pinId: `blend:${sm.id}`,
        label: sm.label,
        searchText: `smudge blend blur water stipple grain ${sm.id} ${sm.label}`.toLowerCase(),
        family: 'smudge',
        glyph: sm.glyph,
        active: activeTool === 'blend' && activeBlendMode === sm.id,
        utilityKind: 'smudge',
        blendModeType: sm.id,
      });
    }

    const eraserBucket = map.get('eraser')!;
    const activeEraserStyle = toolSettings.eraser?.eraserStyle ?? 'hard';
    for (const preset of ERASER_STYLE_PRESETS) {
      eraserBucket.push({
        key: `eraser:${preset.id}`,
        pinId: `eraser:${preset.id}`,
        searchText: `eraser erase ${preset.id} ${preset.label}`.toLowerCase(),
        family: 'eraser',
        glyph:
          preset.id === 'hard'
            ? 'squareBox'
            : preset.id === 'soft'
            ? 'mediumCircle'
            : preset.id === 'kneaded'
            ? 'scallopedCircle'
            : 'diagonalHatch',
        active: activeTool === 'eraser' && activeEraserStyle === preset.id,
        utilityKind: 'eraser',
        eraserStyle: preset.id,
      });
    }

    const normalOrder: ToolFamilyId[] =
      swappingSlotKind === 'blend'
        ? ['smudge']
        : swappingSlotKind === 'eraser'
        ? ['eraser']
        : TAYASUI_TOOL_FAMILIES;
    return finalizeFamilies(map, normalOrder);
  };

  const buildUnassignedDownloadedItems = (): AccordionItem[] => {
    const items: AccordionItem[] = [];
    const seen = new Set<string>();
    for (const lib of libraries) {
      const sortedPresets = Object.values(lib.customBrushes).sort((a, b) => {
        const nameCmp = a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        if (nameCmp !== 0) return nameCmp;
        return a.createdAt - b.createdAt;
      });
      for (const preset of sortedPresets) {
        if (seen.has(preset.id)) continue;
        if (!profile.allowedBrushes.includes(preset.baseTool)) continue;
        if (!isDownloadedBrush(lib.id, preset)) continue;
        if (getBrushFamilyOverride(familyOverrides, preset.id)) continue;
        seen.add(preset.id);
        const fam = resolveFamilyForTool(preset.baseTool, preset.name, false);
        const resolved: ResolvedBrushEntry = {
          id: preset.id,
          isCustom: true,
          baseTool: preset.baseTool,
          label: preset.name,
          settings: preset.settings,
          customBrush: preset,
          isModified: false,
        };
        items.push({
          key: `downloaded:${preset.id}`,
          pinId: preset.id,
          label: preset.name,
          searchText: `${preset.name} ${preset.baseTool} ${lib.name} ${fam} downloaded imported`.toLowerCase(),
          family: fam,
          glyph: inferTipGlyph(
            preset.baseTool,
            preset.settings.stampStyle,
            preset.name,
            preset.settings
          ),
          active: isBrushActive && activeCustomBrushId === preset.id,
          isDownloaded: true,
          entry: resolved,
          stampStyle: preset.settings.stampStyle ?? 'classic',
        });
      }
    }
    return items;
  };

  const buildOtherCollectionFamilies = (): AccordionFamilyGroup[] | null => {
    if (collectionTab !== 'other') return null;
    const allOrder: ToolFamilyId[] = [...ASSIGNABLE_TOOL_FAMILIES, 'fx', 'custom'];
    const map = new Map<ToolFamilyId, AccordionItem[]>();
    allOrder.forEach((f) => map.set(f, []));
    const seen = new Set<string>();

    for (const lib of libraries) {
      for (const preset of Object.values(lib.customBrushes)) {
        if (seen.has(preset.id)) continue;
        if (!profile.allowedBrushes.includes(preset.baseTool)) continue;
        seen.add(preset.id);
        const downloaded = isDownloadedBrush(lib.id, preset);
        const fam = resolveEffectiveFamily(preset.id, preset.baseTool, preset.name);
        const safeFam: ToolFamilyId = map.has(fam) ? fam : 'fx';
        const bucket = map.get(safeFam);
        if (!bucket) continue;
        const resolved: ResolvedBrushEntry = {
          id: preset.id,
          isCustom: true,
          baseTool: preset.baseTool,
          label: preset.name,
          settings: preset.settings,
          customBrush: preset,
          isModified: false,
        };
        bucket.push({
          key: `other:${preset.id}`,
          pinId: preset.id,
          label: preset.name,
          searchText: `${preset.name} ${preset.baseTool} ${lib.name} ${safeFam} custom ${downloaded ? 'downloaded imported' : ''}`.toLowerCase(),
          family: safeFam,
          glyph: inferTipGlyph(
            preset.baseTool,
            preset.settings.stampStyle,
            preset.name,
            preset.settings
          ),
          active: isBrushActive && activeCustomBrushId === preset.id,
          isDownloaded: downloaded,
          entry: resolved,
          stampStyle: preset.settings.stampStyle ?? 'classic',
        });
      }
    }
    return finalizeFamilies(map, allOrder);
  };

  const normalFamilies = useMemo(
    () => (open ? buildAccordionFamilies() : []),
    [
      open,
      profile,
      toolSettings,
      isBrushActive,
      activeCustomBrushId,
      activeBrush,
      activeTool,
      activeLibrary,
      libraries,
      familyOverrides,
      swappingSlotKind,
      lastPickedByFamily,
    ]
  );
  const unassignedDownloadedItems = useMemo(
    () => (open ? buildUnassignedDownloadedItems() : []),
    [open, profile, libraries, familyOverrides, isBrushActive, activeCustomBrushId]
  );
  const otherCollectionFamilies = useMemo(
    () => (open ? buildOtherCollectionFamilies() : null),
    [
      open,
      collectionTab,
      libraries,
      activeLibrary.id,
      profile,
      familyOverrides,
      isBrushActive,
      activeCustomBrushId,
    ]
  );
  const activeAccordionFamilies = otherCollectionFamilies ?? normalFamilies;
  const allFlatItems = useMemo(
    () => (open ? [...normalFamilies.flatMap((f) => f.items), ...unassignedDownloadedItems] : []),
    [open, normalFamilies, unassignedDownloadedItems]
  );
  const trimmedQuery = query.trim().toLowerCase();

  const visibleFlatItems = trimmedQuery
    ? allFlatItems.filter((it) => it.searchText.includes(trimmedQuery))
    : favoritesOnly
    ? allFlatItems.filter((it) => pinnedIds.includes(it.pinId))
    : collectionTab === 'downloaded'
    ? unassignedDownloadedItems
    : null;

  const handleEquipAccordionItem = (item: AccordionItem) => {
    const nextPicked = {
      ...lastPickedByFamily,
      [`${collectionTab}:${item.family}`]: item.key,
      ...(collectionTab === 'normal' ? { [item.family]: item.key } : {}),
    };
    setLastPickedByFamily(nextPicked);
    try {
      localStorage.setItem('atelier_last_picked_family_v1', JSON.stringify(nextPicked));
    } catch {
      // Ignore storage quota errors
    }
    if (item.utilityKind === 'smudge' && item.blendModeType) {
      onSelectUtilityTool('blend', { blendModeType: item.blendModeType });
      onClose();
      return;
    }
    if (item.utilityKind === 'eraser' && item.eraserStyle) {
      onSelectUtilityTool('eraser', { eraserStyle: item.eraserStyle });
      onClose();
      return;
    }
    if (item.entry) {
      handleEquipResolvedBrush(item.entry, item.stampStyle, item.presetSettings, item.key);
    }
  };

  const handleAssignFamily = (family: ToolFamilyId) => {
    if (!assignTarget) return;
    const next = saveBrushFamilyOverride(assignTarget.id, family);
    setFamilyOverrides(next);
    if (collectionTab === 'normal') {
      setExpandedFamily(family);
    }
    notify(`Assigned "${assignTarget.name}" to ${TOOL_FAMILY_LABELS[family]}`);
    setAssignTarget(null);
  };

  const handleToggleAutoAssign = () => {
    const next = !autoAssign;
    setAutoAssign(next);
    saveAutoAssignNewBrushes(next);
    notify(next ? 'Auto-assign enabled for new brushes' : 'Auto-assign turned off');
  };

  const handleAddAllDownloaded = () => {
    if (unassignedDownloadedItems.length === 0) return;
    const entries: Record<string, ToolFamilyId> = {};
    for (const item of unassignedDownloadedItems) {
      if (!item.entry) continue;
      entries[item.entry.id] = resolveFamilyForTool(item.entry.baseTool, item.entry.label, false);
    }
    const count = Object.keys(entries).length;
    if (count === 0) return;
    const next = saveBrushFamilyOverrides(entries);
    setFamilyOverrides(next);
    notify(`Added ${count} ${count === 1 ? 'brush' : 'brushes'} to main tool families`);
  };

  useEffect(() => {
    if (!open || !autoAssign || unassignedDownloadedItems.length === 0) return;
    const entries: Record<string, ToolFamilyId> = {};
    for (const item of unassignedDownloadedItems) {
      if (!item.entry) continue;
      entries[item.entry.id] = resolveFamilyForTool(item.entry.baseTool, item.entry.label, false);
    }
    if (Object.keys(entries).length === 0) return;
    const next = saveBrushFamilyOverrides(entries);
    setFamilyOverrides(next);
  }, [open, autoAssign, libraries, familyOverrides, unassignedDownloadedItems]);

  const renderStrokePreview = (item: AccordionItem, compact = true) => {
    if (item.utilityKind === 'smudge') {
      return <UtilityStrokeSample kind="smudge" variant={item.blendModeType ?? 'smudge'} darkTheme={isDarkTheme} />;
    }
    if (item.utilityKind === 'eraser') {
      return <UtilityStrokeSample kind="eraser" variant={item.eraserStyle ?? 'hard'} darkTheme={isDarkTheme} />;
    }
    if (item.patternId) {
      const inkHex = isDarkTheme ? '#F2F3F7' : '#141418';
      const cacheKey = `${item.patternId}|${inkHex}`;
      let bgUrl = patternSwatchUrlCache.get(cacheKey);
      if (!bgUrl) {
        bgUrl = renderSketchesPatternTile(item.patternId, inkHex, 96).toDataURL();
        patternSwatchUrlCache.set(cacheKey, bgUrl);
      }
      return (
        <span
          className="block w-full h-[20px] rounded-full ring-1 ring-black/10 overflow-hidden"
          style={{
            backgroundColor: isDarkTheme ? 'rgba(255,255,255,0.06)' : '#F5F5F7',
            backgroundImage: `url(${bgUrl})`,
            backgroundSize: '36px 36px',
            backgroundRepeat: 'repeat',
          }}
        />
      );
    }
    if (item.entry) {
      return (
        <HorizontalStrokeSample
          brush={item.entry.baseTool}
          stampStyle={item.stampStyle ?? item.entry.settings.stampStyle ?? 'classic'}
          settings={item.entry.settings}
          color={color}
          compact={compact}
          monochrome
          darkTheme={isDarkTheme}
          previewShape={item.previewShape}
        />
      );
    }
    return null;
  };

  const renderSubBrushRow = (item: AccordionItem) => {
    const isPinned = pinnedIds.includes(item.pinId);
    const canAssign = Boolean(item.entry);

    const openAssignForItem = () => {
      if (!item.entry) return;
      navigator.vibrate?.(12);
      setAssignTarget({
        id: item.entry.id,
        name: item.entry.label,
        baseTool: item.entry.baseTool,
        currentFamily: item.family,
      });
    };

    return (
      <div
        key={item.key}
        className={`h-[54px] px-3 flex items-center gap-2 transition-colors select-none ${
          item.active
            ? 'bg-[#E85D3F]/[0.11] text-[#141418]'
            : 'hover:bg-black/[0.04] active:bg-black/[0.07] text-[#141418]'
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            if (!canAssign) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            clearAccordionPressTimer();
            accordionPressTriggeredRef.current = false;
            accordionPressStartRef.current = { x: e.clientX, y: e.clientY };
            accordionPressTimerRef.current = window.setTimeout(() => {
              accordionPressTimerRef.current = null;
              accordionPressTriggeredRef.current = true;
              openAssignForItem();
            }, 420);
          }}
          onPointerMove={(e) => {
            const start = accordionPressStartRef.current;
            if (!start) return;
            if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
              clearAccordionPressTimer();
            }
          }}
          onPointerUp={clearAccordionPressTimer}
          onPointerCancel={clearAccordionPressTimer}
          onPointerLeave={clearAccordionPressTimer}
          onContextMenu={(e) => {
            if (!canAssign) return;
            e.preventDefault();
            clearAccordionPressTimer();
            openAssignForItem();
          }}
          onClick={() => {
            if (accordionPressTriggeredRef.current) {
              accordionPressTriggeredRef.current = false;
              return;
            }
            handleEquipAccordionItem(item);
          }}
          aria-label={item.entry?.label ?? item.utilityKind ?? item.family}
          aria-pressed={item.active}
          className="flex-1 min-w-0 h-full flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D3F]/60 rounded-lg"
        >
          {item.entry?.customBrush?.iconDataUrl ? (
            <span className="w-9 h-9 rounded-lg overflow-hidden shrink-0 ring-1 ring-black/10 bg-black/[0.04] flex items-center justify-center shadow-[0_1px_2px_rgba(0,0,0,0.08)]">
              <img
                src={item.entry.customBrush.iconDataUrl}
                alt={item.entry.label}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </span>
          ) : (
            <span
              className={`w-6 h-6 flex items-center justify-center shrink-0 ${
                item.active ? 'text-[#E85D3F]' : 'text-[#52525E]'
              }`}
            >
              <TipShapeGlyph kind={item.glyph} active={item.active} className="w-[20px] h-[20px]" />
            </span>
          )}
          {(item.label || item.entry?.label) && (
            <span
              className={`${
                item.entry?.customBrush?.iconDataUrl ? 'w-[104px] text-[11.5px] leading-tight line-clamp-2' : 'w-[92px] text-[12px] truncate'
              } shrink-0 font-medium ${
                item.active ? 'text-[#E85D3F] font-semibold' : 'text-[#3F3F48]'
              }`}
            >
              {item.label ?? item.entry?.label}
            </span>
          )}
          <span className="flex-1 min-w-0 block overflow-hidden">
            {renderStrokePreview(item, true)}
          </span>
          {item.isDownloaded && !item.entry?.customBrush?.iconDataUrl && (
            <span
              title="Downloaded brush"
              aria-label="Downloaded brush"
              className={`w-5 h-5 flex items-center justify-center shrink-0 ${
                item.active ? 'text-[#E85D3F]' : 'text-[#7A7A88]'
              }`}
            >
              <Download className="w-3.5 h-3.5 stroke-[2.2]" />
            </span>
          )}
        </button>

        {item.active && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={(e) => togglePin(item.pinId, e)}
              aria-label={isPinned ? 'Unstar brush' : 'Star brush'}
              aria-pressed={isPinned}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                isPinned
                  ? 'text-[#E85D3F]'
                  : 'text-[#646472] hover:text-[#141418] hover:bg-black/[0.06]'
              }`}
            >
              <Star className={`w-4 h-4 ${isPinned ? 'fill-current' : ''}`} />
            </button>
            {item.entry && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openBrushStudioForEntry(item.entry!);
                }}
                aria-label="Open Brush Studio"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const activeCustomBrushPreset = useMemo(() => {
    if (!activeCustomBrushId) return null;
    for (const lib of libraries) {
      const found = lib.customBrushes[activeCustomBrushId];
      if (found) return found;
    }
    return null;
  }, [activeCustomBrushId, libraries]);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-0 pt-[max(12px,env(safe-area-inset-top,0px))] sm:px-3 sm:pb-[calc(94px+env(safe-area-inset-bottom,0px))] bg-transparent sm:bg-black/10"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleImportFile}
      />

      <motion.div
        {...getPanelMotionProps('sheet-bottom-left')}
        role="dialog"
        aria-modal="true"
        aria-label="Brush Library"
        style={phoneSheet.sheetDragStyle}
        onPointerDown={(e) => e.stopPropagation()}
        className={`relative w-full sm:max-w-[404px] ${
          phoneSheet.hasCustomHeight
            ? ''
            : phoneSheet.isExpanded
            ? 'h-[min(84dvh,720px)] max-h-[min(84dvh,720px)]'
            : 'max-h-[min(52dvh,440px)]'
        } sm:h-auto sm:max-h-[min(72dvh,580px)] rounded-t-[26px] rounded-b-none sm:rounded-[28px] pb-[env(safe-area-inset-bottom,0px)] sm:pb-0 bg-white/98 border border-b-0 sm:border-b border-black/12 shadow-[0_-10px_36px_rgba(20,20,24,0.16)] sm:shadow-[0_14px_38px_rgba(20,20,24,0.2)] flex flex-col overflow-hidden ${
          phoneSheet.dragging ? '' : 'transition-[height,max-height] duration-200'
        } ${phoneSheet.peekOpacityClass}`}
      >
        {/* Tactile mobile drag/resize/peek handle */}
        <PhoneSheetHandle sheet={phoneSheet} bgClassName="bg-white/98" />

        <div className="h-[40px] sm:h-[44px] px-2 flex items-center justify-between border-b border-black/[0.08] shrink-0">
          {searchOpen ? (
            <div className="flex-1 flex items-center gap-1.5 px-1">
              <Search className="w-4 h-4 text-[#646472] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search brushes..."
                aria-label="Search brushes"
                className="flex-1 min-w-0 h-8 bg-transparent text-[13px] text-[#141418] placeholder:text-[#8E8E9E] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Close search"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setFavoritesOnly((v) => !v);
                  }}
                  aria-label="Favorites"
                  title="Favorites"
                  aria-pressed={favoritesOnly}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    favoritesOnly
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <Star className={`w-[17px] h-[17px] ${favoritesOnly ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFavoritesOnly(false);
                    setPlusMenuOpen(false);
                    setCollectionTab('downloaded');
                  }}
                  aria-label="Downloaded brushes"
                  title="Downloaded brushes"
                  aria-pressed={!favoritesOnly && collectionTab === 'downloaded'}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    !favoritesOnly && collectionTab === 'downloaded'
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <Download className="w-[17px] h-[17px]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFavoritesOnly(false);
                    setPlusMenuOpen(false);
                    setCollectionTab('normal');
                  }}
                  aria-label="Normal brushes"
                  title="Normal brushes"
                  aria-pressed={!favoritesOnly && collectionTab === 'normal'}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    !favoritesOnly && collectionTab === 'normal'
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <PenTool className="w-[17px] h-[17px]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFavoritesOnly(false);
                    setPlusMenuOpen(false);
                    setCollectionTab('other');
                  }}
                  aria-label="Extra brush library"
                  title="Brush library"
                  aria-pressed={!favoritesOnly && collectionTab === 'other'}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    !favoritesOnly && collectionTab === 'other'
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <Library className="w-[17px] h-[17px]" />
                </button>
              </div>
              <div className="flex items-center gap-0.5">
                {onOpenBrushStudio && profile.showBrushStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBrushStudio(
                        activeCustomBrushPreset?.baseTool ?? activeBrush,
                        activeCustomBrushPreset
                      );
                    }}
                    aria-label="Edit active brush in Brush Studio"
                    title="Edit in Brush Studio"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#E85D3F] hover:bg-[#E85D3F]/10 active:scale-90 transition"
                  >
                    <SlidersHorizontal className="w-[16px] h-[16px]" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setSearchOpen(true);
                  }}
                  aria-label="Search brushes"
                  title="Search"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition"
                >
                  <Search className="w-[17px] h-[17px]" />
                </button>
                <button
                  type="button"
                  onClick={() => setPlusMenuOpen((v) => !v)}
                  aria-label="Add or import brush"
                  title="Add or import brush"
                  aria-expanded={plusMenuOpen}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    plusMenuOpen
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12 rotate-45'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <Plus className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  title="Close"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition"
                >
                  <X className="w-[17px] h-[17px]" />
                </button>
              </div>
            </>
          )}
        </div>

        <AnimatePresence initial={false}>
          {plusMenuOpen && !searchOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.05 }
                  : { duration: 0.16, ease: [0.16, 1, 0.3, 1] }
              }
              className="overflow-hidden border-b border-black/[0.08] shrink-0"
            >
              <div className="px-2.5 py-2 grid grid-cols-4 gap-1.5 bg-[#F6F7F9]">
                <button
                  type="button"
                  disabled={Boolean(importingFileLabel)}
                  onClick={() => {
                    setPlusMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  aria-label="Import brush file (.bundle, .abr, .brush, .brushset, .kpp, .gbr, .zip)"
                  title="Import brush file (.bundle, .abr, .brush, .brushset, .kpp, .gbr, .zip)"
                  className="min-h-[42px] px-1.5 py-1.5 rounded-xl bg-[#E85D3F] text-white hover:bg-[#d85033] disabled:opacity-50 flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
                >
                  <Upload className="w-[15px] h-[15px]" />
                  <span className="text-[10.5px] font-semibold leading-tight">Import</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    if (onCreateNewBrushInStudio) {
                      onCreateNewBrushInStudio();
                    } else {
                      handleCreateNewBrush('', activeBrush);
                    }
                  }}
                  aria-label="Create new brush in Brush Studio"
                  title="New Brush"
                  className="min-h-[42px] px-1.5 py-1.5 rounded-xl bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
                >
                  <Brush className="w-[15px] h-[15px]" />
                  <span className="text-[10.5px] font-semibold leading-tight">New</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    if (onOpenPhotoTipCreator) {
                      onOpenPhotoTipCreator();
                    } else {
                      onOpenBrushStudio?.(activeBrush, null);
                    }
                  }}
                  aria-label="Create tip or grain from photo"
                  title="Tip or Grain from Photo"
                  className="min-h-[42px] px-1.5 py-1.5 rounded-xl bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
                >
                  <Camera className="w-[15px] h-[15px]" />
                  <span className="text-[10.5px] font-semibold leading-tight">Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    if (onOpenCc0Brushes) {
                      onOpenCc0Brushes();
                    } else {
                      onOpenOnlineBrushes?.();
                    }
                  }}
                  aria-label="Browse free CC0 open-source brush packs"
                  title="Free Brush Packs"
                  className="min-h-[42px] px-1.5 py-1.5 rounded-xl bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
                >
                  <Globe className="w-[15px] h-[15px] text-[#E85D3F]" />
                  <span className="text-[10.5px] font-semibold leading-tight">Packs</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {importingFileLabel && (
          <div className="px-3 py-2 flex items-center gap-2 bg-[#FFF5F2] border-b border-[#E85D3F]/20 text-[11.5px] font-medium text-[#141418] shrink-0">
            <Loader2 className="w-3.5 h-3.5 text-[#E85D3F] animate-spin shrink-0" />
            <span className="truncate">Importing {importingFileLabel}…</span>
          </div>
        )}

        {!favoritesOnly && !trimmedQuery && collectionTab === 'downloaded' && (
          <div className="h-[42px] px-2.5 flex items-center justify-between gap-1.5 border-b border-black/[0.08] bg-[#F8F8FA] shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                disabled={Boolean(importingFileLabel)}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[30px] px-2.5 rounded-full bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1 transition active:scale-95 shrink-0"
              >
                <Upload className="w-3 h-3" />
                <span>Import</span>
              </button>
              <button
                type="button"
                onClick={handleToggleAutoAssign}
                aria-pressed={autoAssign}
                className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1 transition active:scale-95 shrink-0 ${
                  autoAssign
                    ? 'bg-[#141418] text-white'
                    : 'bg-black/[0.06] text-[#3F3F48] hover:bg-black/[0.1]'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Auto</span>
              </button>
            </div>
            {unassignedDownloadedItems.length > 0 && (
              <button
                type="button"
                onClick={handleAddAllDownloaded}
                className="min-h-[30px] px-2.5 rounded-full bg-[#141418] hover:bg-[#272730] text-white text-[11px] font-semibold flex items-center gap-1 transition active:scale-95 shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Add All ({unassignedDownloadedItems.length})</span>
              </button>
            )}
          </div>
        )}

        <div
          ref={rightPaneRef}
          className="relative flex-1 min-h-0 overflow-y-auto divide-y divide-black/[0.06]"
          style={{ touchAction: 'pan-y' }}
        >
          {visibleFlatItems ? (
            visibleFlatItems.length > 0 ? (
              visibleFlatItems.map(renderSubBrushRow)
            ) : (
              <div className="min-h-[140px] px-4 py-5 flex flex-col items-center justify-center gap-2.5 text-center text-[#71717A]">
                {favoritesOnly ? (
                  <Star className="w-7 h-7 stroke-[1.5]" />
                ) : trimmedQuery ? (
                  <Search className="w-7 h-7 stroke-[1.5]" />
                ) : collectionTab === 'downloaded' ? (
                  <>
                    <div className="text-[12px] font-medium text-[#52525E]">
                      Import .bundle, .abr, .brushset, .kpp, .gbr, or .zip packs
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(importingFileLabel)}
                        onClick={() => fileInputRef.current?.click()}
                        className="h-9 px-3.5 rounded-xl bg-[#E85D3F] text-white text-[12px] font-semibold flex items-center gap-1.5 hover:bg-[#d85033] active:scale-95 transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Import Brush File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenCc0Brushes) {
                            onOpenCc0Brushes();
                          } else {
                            onOpenOnlineBrushes?.();
                          }
                        }}
                        aria-label="Browse free CC0 open-source brushes"
                        title="Free CC0 Open-Source Brushes"
                        className="h-9 px-3 rounded-xl bg-black/[0.06] text-[#141418] text-[12px] font-semibold flex items-center gap-1.5 hover:bg-black/[0.1] active:scale-95 transition"
                      >
                        <Globe className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Free Packs</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <Search className="w-7 h-7 stroke-[1.5]" />
                )}
              </div>
            )
          ) : activeAccordionFamilies.length === 0 ? (
            <div className="h-[120px] flex items-center justify-center gap-3 text-[#9494A3]">
              <Library className="w-7 h-7 stroke-[1.5]" />
            </div>
          ) : (
            activeAccordionFamilies.map((family) => {
              const isExpanded = expandedFamily === family.id;
              const hasActiveChild = family.items.some((it) => it.active);
              const lastKey =
                lastPickedByFamily[`${collectionTab}:${family.id}`] ??
                lastPickedByFamily[family.id];
              const lastPickedItem =
                family.items.find((it) => it.key === lastKey) ??
                family.items.find((it) => it.active) ??
                family.signatureItem;
              return (
                <section
                  key={`${collectionTab}:${family.id}`}
                  data-family-section={family.id}
                  aria-label={TOOL_FAMILY_LABELS[family.id]}
                >
                  <div
                    className={`w-full h-[56px] px-2.5 flex items-center gap-1.5 transition-colors ${
                      hasActiveChild
                        ? 'bg-[#E85D3F]/[0.11]'
                        : isExpanded
                        ? 'bg-black/[0.04]'
                        : 'hover:bg-black/[0.03]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (family.items.length === 1 && lastPickedItem) {
                          handleEquipAccordionItem(lastPickedItem);
                        } else if (isExpanded) {
                          setExpandedFamily(null);
                        } else {
                          pendingScrollFamilyRef.current = family.id;
                          setExpandedFamily(family.id);
                        }
                      }}
                      aria-label={TOOL_FAMILY_LABELS[family.id]}
                      aria-expanded={family.items.length > 1 ? isExpanded : undefined}
                      aria-pressed={hasActiveChild}
                      className="flex-1 min-w-0 h-full flex items-center gap-2.5 text-left touch-manipulation rounded-xl px-1 active:bg-black/[0.05] transition-colors"
                    >
                      <span
                        className={`w-8 h-10 flex items-center justify-center shrink-0 ${
                          hasActiveChild ? 'text-[#E85D3F]' : isExpanded ? 'text-[#141418]' : 'text-[#3F3F48]'
                        }`}
                      >
                        <FamilyToolGlyph
                          family={family.id}
                          active={hasActiveChild || isExpanded}
                          accentColor={hasActiveChild ? color : undefined}
                          className="w-7 h-10"
                        />
                      </span>
                      <span className="w-[100px] shrink-0 flex flex-col justify-center min-w-0">
                        <span
                          className={`text-[13.5px] font-semibold tracking-tight truncate ${
                            hasActiveChild || isExpanded ? 'text-[#141418]' : 'text-[#3F3F48]'
                          }`}
                        >
                          {TOOL_FAMILY_LABELS[family.id]}
                        </span>
                        {family.items.length > 0 && (
                          <span className="text-[10px] font-medium text-[#8E8E9E] truncate">
                            {family.items.length} · {lastPickedItem?.label ?? 'Presets'}
                          </span>
                        )}
                      </span>
                      {lastPickedItem && (
                        <span className="flex-1 min-w-0 opacity-85 pointer-events-none">
                          {renderStrokePreview(lastPickedItem, true)}
                        </span>
                      )}
                    </button>
                    {family.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isExpanded) {
                            setExpandedFamily(null);
                          } else {
                            pendingScrollFamilyRef.current = family.id;
                            setExpandedFamily(family.id);
                          }
                        }}
                        aria-label={`${isExpanded ? 'Hide' : 'Show'} ${TOOL_FAMILY_LABELS[family.id]} tips`}
                        aria-expanded={isExpanded}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[#8E8E9E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition shrink-0 touch-manipulation"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="border-t border-black/[0.05] divide-y divide-black/[0.04]">
                      {family.items.map(renderSubBrushRow)}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
        {!visibleFlatItems && collectionTab === 'normal' && swappingSlotKind !== 'blend' && swappingSlotKind !== 'eraser' && (
          <div className="h-[46px] px-3 border-t border-black/[0.08] flex items-center justify-between gap-2 shrink-0 bg-black/[0.02]">
            <button
              type="button"
              onClick={() => {
                onSelectUtilityTool('blend', { blendModeType: toolSettings.blend?.blendModeType ?? 'smudge' });
                onClose();
              }}
              aria-pressed={activeTool === 'blend'}
              className={`flex-1 h-[34px] rounded-xl text-[12px] font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.97] touch-manipulation ${
                activeTool === 'blend'
                  ? 'bg-[#E85D3F]/15 text-[#E85D3F]'
                  : 'text-[#3F3F48] hover:bg-black/[0.06]'
              }`}
            >
              <FamilyToolGlyph family="smudge" active={activeTool === 'blend'} className="w-4 h-6" />
              <span>Smudge</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectUtilityTool('eraser', { eraserStyle: toolSettings.eraser?.eraserStyle ?? 'hard' });
                onClose();
              }}
              aria-pressed={activeTool === 'eraser'}
              className={`flex-1 h-[34px] rounded-xl text-[12px] font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.97] touch-manipulation ${
                activeTool === 'eraser'
                  ? 'bg-[#E85D3F]/15 text-[#E85D3F]'
                  : 'text-[#3F3F48] hover:bg-black/[0.06]'
              }`}
            >
              <FamilyToolGlyph family="eraser" active={activeTool === 'eraser'} className="w-4 h-6" />
              <span>Eraser</span>
            </button>
          </div>
        )}
      </motion.div>

      <BrushFamilyAssignPopup
        open={Boolean(assignTarget)}
        brushName={assignTarget?.name ?? ''}
        currentFamily={assignTarget?.currentFamily ?? 'paint'}
        suggestedFamily={
          assignTarget
            ? resolveFamilyForTool(assignTarget.baseTool, assignTarget.name, false)
            : undefined
        }
        onAutoAssign={
          assignTarget
            ? () =>
                handleAssignFamily(
                  resolveFamilyForTool(assignTarget.baseTool, assignTarget.name, false)
                )
            : undefined
        }
        onSelect={handleAssignFamily}
        onClose={() => setAssignTarget(null)}
      />
    </AnimatedPopoverBackdrop>
  );
};
