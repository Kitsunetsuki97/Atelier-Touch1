import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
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
} from 'lucide-react';
import { BRUSH_FILE_ACCEPT } from '../utils/brushFormatUtils';
import {
  createStrokeSession,
  finishStrokeTaper,
  preloadCustomBrushTip,
  renderBrushFootprint,
  renderStrokeSegment,
  stampInitialPoint,
} from '../utils/brushEngine';
import { isGeometricTileTool, isPathGeometricTool } from '../utils/geometricPatterns';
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
  getBrushFamilyOverride,
  loadAutoAssignNewBrushes,
  loadBrushFamilyOverrides,
  saveAutoAssignNewBrushes,
  saveBrushFamilyOverride,
  saveBrushFamilyOverrides,
} from '../utils/brushFamilyAssignments';

type UtilityToolType = 'blend' | 'eraser' | 'fill';
const UTILITY_TOOLS: UtilityToolType[] = ['blend', 'eraser', 'fill'];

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
  onSelectBrush: (brush: BrushToolType, stampStyle?: BrushStampStyle) => void;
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
  const tip = tipColor ?? (active ? '#E85D3F' : '#262630');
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

const MAX_PREVIEW_CACHE = 220;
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

// Budgeted requestAnimationFrame queue so rendering 15–61 brush previews never blocks the UI thread
interface PreviewTaskEntry {
  cancelled: boolean;
  run: () => void;
}
const previewTaskQueue: PreviewTaskEntry[] = [];
let previewRafId: number | null = null;

function flushPreviewQueue() {
  previewRafId = null;
  const start = performance.now();
  // Keep each frame's preview work under ~4.5ms (always run at least 1 task so progress never stalls)
  let ranAny = false;
  while (previewTaskQueue.length > 0) {
    if (ranAny && performance.now() - start > 4.5) {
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

    const cacheKey = `${eraserStyle}|${compact ? 1 : 0}`;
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

function renderRealisticPreviewPass(
  targetCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  brush: BrushToolType,
  previewHex: string,
  previewSettings: ToolSettings,
  seed: number,
  points: { x: number; y: number; pressure: number; dt: number }[]
): void {
  const isGlaze = Boolean(previewSettings.shaderParams?.enabled && previewSettings.shaderParams?.strokeGlazeMode);
  const passCanvas = isGlaze ? document.createElement('canvas') : null;
  if (passCanvas) {
    passCanvas.width = w;
    passCanvas.height = h;
  }
  const drawCtx = passCanvas ? passCanvas.getContext('2d') ?? targetCtx : targetCtx;

  let tMs = 100;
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
    seed
  );
  stampInitialPoint(drawCtx, session);
  for (let i = 1; i < points.length; i++) {
    tMs += points[i].dt;
    renderStrokeSegment(drawCtx, session, points[i].x, points[i].y, points[i].pressure, tMs);
  }
  finishStrokeTaper(drawCtx, session);

  if (passCanvas) {
    targetCtx.save();
    targetCtx.globalAlpha = previewSettings.opacity;
    targetCtx.drawImage(passCanvas, 0, 0);
    targetCtx.restore();
  }
}

const HorizontalStrokeSample: React.FC<{
  brush: BrushToolType;
  stampStyle: BrushStampStyle;
  settings: ToolSettings;
  color: string;
  compact?: boolean;
  monochrome?: boolean;
}> = ({ brush, stampStyle, settings, color, compact = false, monochrome = false }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
  );

  useEffect(() => {
    if (!monochrome || typeof document === 'undefined') return;
    const sync = () => setIsDarkTheme(document.documentElement.dataset.theme === 'dark');
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, [monochrome]);

  const previewHex = monochrome
    ? isDarkTheme
      ? '#F2F3F7'
      : '#141418'
    : getStrokePreviewColor(brush, color);
  const multiSig =
    !monochrome && settings.multiColorEnabled
      ? `${settings.multiColorMode ?? 'gradient'}:${settings.multiColorOrientation ?? 'horizontal'}:${(settings.multiColors ?? []).join(',')}`
      : '0';
  const shaderSig = settings.shaderParams?.enabled
    ? `${settings.shaderParams.proceduralTipId ?? ''}:${settings.shaderParams.spacing}:${settings.shaderParams.minSize ?? ''}:${settings.shaderParams.pressureCurveGamma ?? 1}:${settings.shaderParams.nibAngleMode ?? ''}:${settings.shaderParams.angle}:${settings.shaderParams.strokeGlazeMode ? 1 : 0}:${settings.shaderParams.velocityToDryBreak ?? 0}:${settings.opacity}`
    : '0';

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cacheKey = `${brush}|${stampStyle}|${previewHex}|${compact ? 1 : 0}|${monochrome ? 1 : 0}|${multiSig}|${shaderSig}`;
    const cached = strokePreviewCache.get(cacheKey);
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
      const isCustomPen = Boolean(curSettings.shaderParams?.enabled && (brush === 'ink' || brush === 'pen' || brush === 'marker'));

      const baseSize = isCustomPen
        ? Math.min(20, Math.max(4.5, curSettings.size * 0.58))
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
        nozzleMode:
          brush === 'airbrush'
            ? stampStyle === 'flat'
              ? 'mist'
              : stampStyle === 'textured'
              ? 'spatter'
              : 'cone'
            : curSettings.nozzleMode,
        size: compact ? baseSize * 0.9 : baseSize,
        opacity: isCustomPen ? curSettings.opacity : Math.max(0.84, curSettings.opacity),
        taper: isCustomPen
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
        thinness: isCustomPen ? 0.18 : isGeoTile || isGeoPath || brush === 'speechBubble' ? 0.08 : 0.32,
      };

      const seed = 700 + (stampStyle === 'flat' ? 23 : stampStyle === 'textured' ? 53 : 0);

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
      } else if (isCustomPen) {
        const mainPts: { x: number; y: number; pressure: number; dt: number }[] = [];
        for (let i = 0; i <= 36; i++) {
          const t = i / 36;
          if (t < 0.28) {
            const u = t / 0.28;
            mainPts.push({
              x: w * (0.05 + u * 0.22),
              y: h * (0.7 - Math.sin(u * Math.PI * 0.6) * 0.36),
              pressure: 0.12 + u * 0.74,
              dt: 18,
            });
          } else if (t < 0.58) {
            const u = (t - 0.28) / 0.3;
            mainPts.push({
              x: w * (0.27 + u * 0.35),
              y: h * (0.34 + Math.sin(u * Math.PI) * 0.3),
              pressure: 0.88 + Math.sin(u * Math.PI) * 0.12,
              dt: 20,
            });
          } else if (t < 0.74) {
            const u = (t - 0.58) / 0.16;
            mainPts.push({
              x: w * (0.62 + u * 0.01),
              y: h * (0.32 + u * 0.44),
              pressure: 0.84 - u * 0.24,
              dt: 12,
            });
          } else {
            const u = (t - 0.74) / 0.26;
            mainPts.push({
              x: w * (0.63 + u * 0.32),
              y: h * (0.76 - Math.pow(u, 0.85) * 0.48),
              pressure: Math.max(0.05, 0.6 * (1 - Math.pow(u, 0.72))),
              dt: 5,
            });
          }
        }
        const crossPts: { x: number; y: number; pressure: number; dt: number }[] = [];
        for (let i = 0; i <= 14; i++) {
          const t = i / 14;
          crossPts.push({
            x: w * (0.33 + t * 0.22),
            y: h * (0.14 + t * 0.72),
            pressure: 0.5 + Math.sin(t * Math.PI) * 0.32,
            dt: 16,
          });
        }
        renderRealisticPreviewPass(octx, w, h, brush, previewHex, previewSettings, seed, mainPts);
        renderRealisticPreviewPass(octx, w, h, brush, previewHex, previewSettings, seed + 17, crossPts);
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
  }, [brush, stampStyle, previewHex, compact, monochrome, multiSig, shaderSig]);

  return (
    <canvas
      ref={ref}
      width={340}
      height={38}
      className={`w-full ${compact ? 'h-[26px]' : 'h-[30px]'} block ${
        monochrome ? 'accordion-stroke-canvas' : ''
      }`}
    />
  );
};

const UtilityStrokeSample: React.FC<{
  kind: 'smudge' | 'eraser';
  variant: string;
}> = ({ kind, variant }) => {
  if (kind === 'smudge') {
    const soft = variant === 'soften';
    const water = variant === 'watercolor';
    return (
      <svg
        viewBox="0 0 240 30"
        fill="none"
        className="w-full h-[26px] block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`sm-${variant}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--ink)" stopOpacity={water ? '0.68' : '0.82'} />
            <stop offset="48%" stopColor="var(--ink)" stopOpacity={soft ? '0.32' : '0.42'} />
            <stop offset="100%" stopColor="var(--ink)" stopOpacity="0.04" />
          </linearGradient>
        </defs>
        <path
          d={
            water
              ? 'M10 17C54 7 98 24 148 13C184 6 208 16 230 15'
              : soft
              ? 'M10 15C70 11 150 19 230 15'
              : 'M10 18C62 9 116 21 174 12C200 9 216 14 230 13'
          }
          stroke={`url(#sm-${variant})`}
          strokeWidth={soft ? '14' : water ? '12' : '9'}
          strokeLinecap="round"
        />
      </svg>
    );
  }
  const softEdge = variant === 'soft' || variant === 'kneaded' || variant === 'blend';
  const hatch = variant === 'textured' || variant === 'grain' || variant === 'stipple';
  const maskId = `er-mask-${variant}`;
  return (
    <svg
      viewBox="0 0 240 30"
      fill="none"
      className="w-full h-[26px] block"
      aria-hidden="true"
    >
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="240" height="30" fill="#FFFFFF" />
          <path
            d="M18 16C74 11 162 20 222 14"
            stroke="#000000"
            strokeWidth={softEdge ? '12' : '9'}
            strokeLinecap="round"
            strokeDasharray={hatch ? '6 5' : undefined}
            strokeOpacity={hatch ? '0.82' : softEdge ? '0.88' : '1'}
          />
        </mask>
      </defs>
      <path
        d="M12 22L28 8M26 22L42 8M40 22L56 8M54 22L70 8M68 22L84 8M82 22L98 8M96 22L112 8M110 22L126 8M124 22L140 8M138 22L154 8M152 22L168 8M166 22L182 8M180 22L196 8M194 22L210 8M208 22L224 8"
        stroke="var(--ink)"
        strokeWidth="1.5"
        strokeOpacity="0.28"
        strokeLinecap="round"
        mask={`url(#${maskId})`}
      />
      <path
        d="M18 16C74 11 162 20 222 14"
        stroke="var(--ink)"
        strokeWidth={softEdge ? '12' : '9'}
        strokeLinecap="round"
        strokeOpacity="0.06"
      />
    </svg>
  );
};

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

  const previewHex = getStrokePreviewColor(brush, color);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cacheKey = `${brush}|${stampStyle}|${previewHex}`;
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
  }, [brush, stampStyle, previewHex]);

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
  const profile = modeProfile ?? ARTIST_MODE_PROFILES[artistMode];
  const activeLibrary: BrushLibraryCollection =
    libraries.find((l) => l.id === activeLibraryId) ?? libraries[0] ?? createDefaultBrushLibrary();

  const [activePane, setActivePane] = useState<ToolboxPaneId>(
    () => activeLibrary.sets[0]?.id ?? 'recent'
  );
  const [compactTab, setCompactTab] = useState<CompactCategoryId>('sketch');
  const [expandedFamily, setExpandedFamily] = useState<ToolFamilyId | null>('pencil');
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
  const [uploadChoicesOpen, setUploadChoicesOpen] = useState(false);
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

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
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
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((item) => item !== id)].slice(0, 8);
      saveRecentBrushes(next);
      return next;
    });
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
    stampStyle?: BrushStampStyle
  ) => {
    recordRecent(entry.id);
    if (entry.isCustom && entry.customBrush) {
      onSelectCustomBrush(entry.customBrush);
    } else {
      onSelectBrush(entry.baseTool, stampStyle);
    }
    onClose();
  };

  useEffect(() => {
    if (open) {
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

      if (swappingSlotKind === 'blend' || activeTool === 'blend') {
        setExpandedFamily('smudge');
      } else if (swappingSlotKind === 'eraser' || activeTool === 'eraser') {
        setExpandedFamily('eraser');
      } else if (activeCustomBrushId && activeLibrary.customBrushes[activeCustomBrushId]) {
        const custom = activeLibrary.customBrushes[activeCustomBrushId];
        setExpandedFamily(
          getBrushFamilyOverride(freshOverrides, custom.id) ??
            resolveFamilyForTool(custom.baseTool, custom.name, false)
        );
      } else {
        setExpandedFamily(
          getBrushFamilyOverride(freshOverrides, activeBrush) ?? resolveFamilyForTool(activeBrush)
        );
      }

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
      setUploadChoicesOpen(false);
      setFavoritesOnly(false);
      setAssignTarget(null);
      clearLongPressTimer();
      clearAccordionPressTimer();
    }
  }, [open]);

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
    setPinnedIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((item) => item !== id) : [id, ...prev];
      saveFavoriteBrushes(next);
      notify(exists ? 'Removed from Favorites' : 'Added to Favorites');
      return next;
    });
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
    setPinnedIds((prev) => {
      const next = prev.filter((id) => id !== brushId);
      saveFavoriteBrushes(next);
      return next;
    });
    setRecentIds((prev) => {
      const next = prev.filter((id) => id !== brushId);
      saveRecentBrushes(next);
      return next;
    });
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
    notify('Restored Studio & Classic libraries');
  };

  // --- Universal Multi-Format File Import (.abr / .brush / .brushset / .gbr / .gih / .vbr / .myb / .kpp / .sut / .json / .zip / images) ---

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;

    let totalAdded = 0;
    let lastSelected: CustomBrushPreset | null = null;
    let lastSetId = '';
    const newSetsToPrepend: BrushSetCollection[] = [];
    const newCustomMap: Record<string, CustomBrushPreset> = {};
    const formatLabels = new Set<string>();

    for (const file of fileList) {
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
                libCustom[b.id] = b;
                ids.push(b.id);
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
            notify(`Imported library "${newLib.name}"`);
            return;
          }
        }

        const { decodeAnyBrushFile } = await import('../utils/brushFileCodec');
        const decoded = await decodeAnyBrushFile(file);
        if (decoded.brushes.length === 0) continue;

        const ids: string[] = [];
        for (const preset of decoded.brushes) {
          if (preset.settings.shaderParams?.tipImageDataUrl) {
            preloadCustomBrushTip(preset.settings.shaderParams.tipImageDataUrl);
          }
          if (preset.settings.shaderParams?.grainImageDataUrl) {
            preloadCustomBrushTip(preset.settings.shaderParams.grainImageDataUrl);
          }
          newCustomMap[preset.id] = preset;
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
      } catch {
        // Keep trying remaining files if multiple were selected
        if (fileList.length === 1) {
          // Legacy .abr fallback in case binary parser wants direct error messaging
          try {
            if (file.name.toLowerCase().endsWith('.abr')) {
              const { decodeAbrFile } = await import('../utils/abrCodec');
              const buffer = await file.arrayBuffer();
              decodeAbrFile(buffer, file.name);
            }
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Unsupported brush file format');
            return;
          }
          notify(`Could not read "${file.name}"`);
          return;
        }
      }
    }

    if (totalAdded === 0) {
      notify('No supported brushes found in selected file(s)');
      return;
    }

    updateActiveLibrary((lib) => ({
      ...lib,
      customBrushes: { ...lib.customBrushes, ...newCustomMap },
      sets: [...newSetsToPrepend, ...lib.sets],
    }));
    if (lastSetId) setActivePane(lastSetId);
    if (lastSelected) {
      onSelectCustomBrush(lastSelected);
      recordRecent(lastSelected.id);
    }
    const fmtText = Array.from(formatLabels).join(', ');
    notify(
      totalAdded === 1 && lastSelected
        ? `Added "${lastSelected.name}" (${fmtText})`
        : `Added ${totalAdded} brushes (${fmtText})`
    );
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
    isDownloaded?: boolean;
    entry?: ResolvedBrushEntry;
    stampStyle?: BrushStampStyle;
    utilityKind?: 'smudge' | 'eraser';
    blendModeType?: BlendToolMode;
    eraserStyle?: EraserStyle;
  };

  type AccordionFamilyGroup = {
    id: ToolFamilyId;
    signatureItem: AccordionItem;
    items: AccordionItem[];
  };

  const isDownloadedBrush = (libId: string, preset: CustomBrushPreset): boolean => {
    const isCuratedDefault =
      libId === 'lib-studio-default' || libId === 'lib-classic-default';
    return (
      preset.id.startsWith('cb-imp') ||
      preset.id.startsWith('cb-orig') ||
      preset.id.startsWith('cb-dl') ||
      Boolean(preset.settings.shaderParams?.tipImageDataUrl) ||
      !isCuratedDefault
    );
  };

  const resolveEffectiveFamily = (id: string, baseTool: ToolType, label?: string): ToolFamilyId =>
    getBrushFamilyOverride(familyOverrides, id) ?? resolveFamilyForTool(baseTool, label, false);

  const finalizeFamilies = (map: Map<ToolFamilyId, AccordionItem[]>): AccordionFamilyGroup[] => {
    const out: AccordionFamilyGroup[] = [];
    for (const famId of ASSIGNABLE_TOOL_FAMILIES) {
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
    ASSIGNABLE_TOOL_FAMILIES.forEach((f) => map.set(f, []));

    for (const tool of BRUSH_TOOLS) {
      if (!profile.allowedBrushes.includes(tool)) continue;
      const settings = toolSettings[tool] ?? DEFAULT_TOOL_SETTINGS[tool];
      const stamps = BRUSH_STAMP_PRESETS[tool] ?? [];
      const currentStamp = settings.stampStyle ?? 'classic';
      const label = TOOL_DESCRIPTIONS[tool]?.label ?? tool;
      const fam = resolveEffectiveFamily(tool, tool, label);
      const bucket = map.get(fam) ?? map.get('fx')!;

      const resolved: ResolvedBrushEntry = {
        id: tool,
        isCustom: false,
        baseTool: tool,
        label,
        settings,
        isModified: isBuiltInBrushModified(tool, settings),
      };

      if (
        stamps.length > 0 &&
        (fam === 'pencil' ||
          fam === 'ink' ||
          fam === 'marker' ||
          fam === 'paint' ||
          fam === 'pastel' ||
          fam === 'water')
      ) {
        for (const stamp of stamps) {
          const isActive =
            isBrushActive &&
            !activeCustomBrushId &&
            activeBrush === tool &&
            currentStamp === stamp.id;
          bucket.push({
            key: `${tool}:${stamp.id}`,
            pinId: tool,
            searchText: `${resolved.label} ${stamp.label} ${stamp.desc} ${tool} ${fam}`.toLowerCase(),
            family: fam,
            glyph: inferTipGlyph(tool, stamp.id, `${resolved.label} ${stamp.label}`, settings),
            active: isActive,
            entry: resolved,
            stampStyle: stamp.id,
          });
        }
      } else {
        const isActive = isBrushActive && !activeCustomBrushId && activeBrush === tool;
        bucket.push({
          key: tool,
          pinId: tool,
          searchText: `${resolved.label} ${tool} ${fam}`.toLowerCase(),
          family: fam,
          glyph: inferTipGlyph(tool, currentStamp, resolved.label, settings),
          active: isActive,
          entry: resolved,
          stampStyle: currentStamp,
        });
      }
    }

    const smudgeBucket = map.get('smudge')!;
    const activeBlendMode = toolSettings.blend?.blendModeType ?? 'smudge';
    for (const preset of BLEND_TOOL_PRESETS) {
      smudgeBucket.push({
        key: `blend:${preset.id}`,
        pinId: `blend:${preset.id}`,
        searchText: `smudge blend blur ${preset.id} ${preset.label}`.toLowerCase(),
        family: 'smudge',
        glyph:
          preset.id === 'watercolor'
            ? 'droplet'
            : preset.id === 'soften'
            ? 'mediumCircle'
            : 'taperedDrop',
        active: activeTool === 'blend' && activeBlendMode === preset.id,
        utilityKind: 'smudge',
        blendModeType: preset.id,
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

    const seenCustomIds = new Set<string>();
    const customList = Object.values(activeLibrary.customBrushes);
    for (const preset of customList) {
      if (!profile.allowedBrushes.includes(preset.baseTool)) continue;
      const downloaded = isDownloadedBrush(activeLibrary.id, preset);
      const assignedFamily = getBrushFamilyOverride(familyOverrides, preset.id);
      if (downloaded && !assignedFamily) continue;
      seenCustomIds.add(preset.id);
      const fam = assignedFamily ?? resolveFamilyForTool(preset.baseTool, preset.name, false);
      const bucket = map.get(fam) ?? map.get('fx')!;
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
        key: `custom:${preset.id}`,
        pinId: preset.id,
        searchText: `${preset.name} ${preset.baseTool} ${fam} custom ${downloaded ? 'downloaded imported' : ''}`.toLowerCase(),
        family: fam,
        glyph: inferTipGlyph(preset.baseTool, preset.settings.stampStyle, preset.name, preset.settings),
        active: isBrushActive && activeCustomBrushId === preset.id,
        isDownloaded: downloaded,
        entry: resolved,
        stampStyle: preset.settings.stampStyle ?? 'classic',
      });
    }

    for (const lib of libraries) {
      if (lib.id === activeLibrary.id) continue;
      for (const preset of Object.values(lib.customBrushes)) {
        if (seenCustomIds.has(preset.id)) continue;
        if (!profile.allowedBrushes.includes(preset.baseTool)) continue;
        const downloaded = isDownloadedBrush(lib.id, preset);
        const assignedFamily = getBrushFamilyOverride(familyOverrides, preset.id);
        if (!downloaded || !assignedFamily) continue;
        seenCustomIds.add(preset.id);
        const bucket = map.get(assignedFamily) ?? map.get('fx')!;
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
          key: `custom:${preset.id}`,
          pinId: preset.id,
          searchText: `${preset.name} ${preset.baseTool} ${lib.name} ${assignedFamily} downloaded imported`.toLowerCase(),
          family: assignedFamily,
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

    return finalizeFamilies(map);
  };

  const buildUnassignedDownloadedItems = (): AccordionItem[] => {
    const items: AccordionItem[] = [];
    const seen = new Set<string>();
    for (const lib of libraries) {
      for (const preset of Object.values(lib.customBrushes)) {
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
    const map = new Map<ToolFamilyId, AccordionItem[]>();
    ASSIGNABLE_TOOL_FAMILIES.forEach((f) => map.set(f, []));
    const seen = new Set<string>();
    for (const lib of libraries) {
      if (lib.id === activeLibrary.id) continue;
      for (const preset of Object.values(lib.customBrushes)) {
        if (seen.has(preset.id)) continue;
        if (!profile.allowedBrushes.includes(preset.baseTool)) continue;
        seen.add(preset.id);
        const downloaded = isDownloadedBrush(lib.id, preset);
        const fam = resolveEffectiveFamily(preset.id, preset.baseTool, preset.name);
        const bucket = map.get(fam) ?? map.get('fx')!;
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
          searchText: `${preset.name} ${preset.baseTool} ${lib.name} ${fam} custom ${downloaded ? 'downloaded imported' : ''}`.toLowerCase(),
          family: fam,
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
    return finalizeFamilies(map);
  };

  const normalFamilies = buildAccordionFamilies();
  const unassignedDownloadedItems = buildUnassignedDownloadedItems();
  const otherCollectionFamilies = buildOtherCollectionFamilies();
  const activeAccordionFamilies = otherCollectionFamilies ?? normalFamilies;
  const allFlatItems = [...normalFamilies.flatMap((f) => f.items), ...unassignedDownloadedItems];
  const trimmedQuery = query.trim().toLowerCase();

  const visibleFlatItems = trimmedQuery
    ? allFlatItems.filter((it) => it.searchText.includes(trimmedQuery))
    : favoritesOnly
    ? allFlatItems.filter((it) => pinnedIds.includes(it.pinId))
    : collectionTab === 'downloaded'
    ? unassignedDownloadedItems
    : null;

  const handleEquipAccordionItem = (item: AccordionItem) => {
    setLastPickedByFamily((prev) => {
      const next = {
        ...prev,
        [`${collectionTab}:${item.family}`]: item.key,
        ...(collectionTab === 'normal' ? { [item.family]: item.key } : {}),
      };
      try {
        localStorage.setItem('atelier_last_picked_family_v1', JSON.stringify(next));
      } catch {
        return next;
      }
      return next;
    });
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
      handleEquipResolvedBrush(item.entry, item.stampStyle);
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
    setAutoAssign((prev) => {
      const next = !prev;
      saveAutoAssignNewBrushes(next);
      notify(next ? 'Auto-assign enabled for new brushes' : 'Auto-assign turned off');
      return next;
    });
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
    if (!autoAssign || unassignedDownloadedItems.length === 0) return;
    const entries: Record<string, ToolFamilyId> = {};
    for (const item of unassignedDownloadedItems) {
      if (!item.entry) continue;
      entries[item.entry.id] = resolveFamilyForTool(item.entry.baseTool, item.entry.label, false);
    }
    if (Object.keys(entries).length === 0) return;
    const next = saveBrushFamilyOverrides(entries);
    setFamilyOverrides(next);
  }, [autoAssign, libraries, familyOverrides]);

  const renderStrokePreview = (item: AccordionItem, compact = true) => {
    if (item.utilityKind === 'smudge') {
      return <UtilityStrokeSample kind="smudge" variant={item.blendModeType ?? 'smudge'} />;
    }
    if (item.utilityKind === 'eraser') {
      return <UtilityStrokeSample kind="eraser" variant={item.eraserStyle ?? 'hard'} />;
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
        className={`h-[48px] px-3 flex items-center gap-2.5 transition-colors select-none ${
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
          <span
            className={`w-7 h-7 flex items-center justify-center shrink-0 ${
              item.active ? 'text-[#E85D3F]' : 'text-[#52525E]'
            }`}
          >
            <TipShapeGlyph kind={item.glyph} active={item.active} className="w-[22px] h-[22px]" />
          </span>
          <span className="flex-1 min-w-0 block overflow-hidden">
            {renderStrokePreview(item, true)}
          </span>
          {item.isDownloaded && (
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

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center px-3 pb-[calc(94px+env(safe-area-inset-bottom,0px))] pt-[max(12px,env(safe-area-inset-top,0px))] bg-black/15"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={BRUSH_FILE_ACCEPT}
        className="hidden"
        onChange={handleImportFile}
      />

      <motion.div
        {...getPanelMotionProps('sheet-bottom-left')}
        role="dialog"
        aria-modal="true"
        aria-label="Brush Library"
        onPointerDown={(e) => e.stopPropagation()}
        className="relative w-full max-w-[380px] max-h-[min(68dvh,540px)] rounded-[28px] bg-white/95 backdrop-blur-xl border border-black/10 shadow-[0_18px_48px_rgba(20,20,24,0.22)] flex flex-col overflow-hidden"
      >
        <div className="h-[44px] px-2 flex items-center justify-between border-b border-black/[0.08] shrink-0">
          {searchOpen ? (
            <div className="flex-1 flex items-center gap-1.5 px-1">
              <Search className="w-4 h-4 text-[#646472] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search brushes"
                className="flex-1 min-w-0 h-8 bg-transparent text-[13px] text-[#141418] focus:outline-none"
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
                    setUploadChoicesOpen(false);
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
                    setUploadChoicesOpen(false);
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
                    setUploadChoicesOpen(false);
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
                    setUploadChoicesOpen(false);
                    setCollectionTab('other');
                  }}
                  aria-label="Other brush set"
                  title="Other brush set"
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
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setUploadChoicesOpen(false);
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
                  onClick={() => {
                    setPlusMenuOpen((v) => {
                      const next = !v;
                      if (!next) setUploadChoicesOpen(false);
                      return next;
                    });
                  }}
                  aria-label="Add or import brush"
                  title="Add or import"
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
              {uploadChoicesOpen ? (
                <div className="h-[46px] px-3 flex items-center justify-around bg-[#F6F7F9]">
                  <button
                    type="button"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      setUploadChoicesOpen(false);
                      fileInputRef.current?.click();
                    }}
                    aria-label="Import local brush file"
                    title="Import local file (.abr / .brush / .brushset)"
                    className="w-11 h-10 rounded-full flex items-center justify-center text-[#141418] hover:bg-black/[0.07] active:scale-90 transition"
                  >
                    <Upload className="w-[19px] h-[19px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      setUploadChoicesOpen(false);
                      if (onOpenCc0Brushes) {
                        onOpenCc0Brushes();
                      } else {
                        onOpenOnlineBrushes?.();
                      }
                    }}
                    aria-label="Download free CC0 open-source brushes"
                    title="Free CC0 Open-Source Brushes"
                    className="w-11 h-10 rounded-full flex items-center justify-center text-[#E85D3F] hover:bg-black/[0.07] active:scale-90 transition"
                  >
                    <Globe className="w-[19px] h-[19px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadChoicesOpen(false)}
                    aria-label="Back"
                    title="Back"
                    className="w-11 h-10 rounded-full flex items-center justify-center text-[#646472] hover:bg-black/[0.07] active:scale-90 transition"
                  >
                    <X className="w-[17px] h-[17px]" />
                  </button>
                </div>
              ) : (
                <div className="h-[46px] px-3 flex items-center justify-around bg-[#F6F7F9]">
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
                    className="relative w-11 h-10 rounded-full flex items-center justify-center text-[#141418] hover:bg-black/[0.07] active:scale-90 transition"
                  >
                    <Brush className="w-[19px] h-[19px]" />
                    <Plus className="w-3 h-3 text-[#E85D3F] absolute top-1.5 right-1.5 stroke-[2.8]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadChoicesOpen(true)}
                    aria-label="Import file or download CC0 open-source brushes"
                    title="Import / Free CC0 Brushes"
                    className="w-11 h-10 rounded-full flex items-center justify-center text-[#141418] hover:bg-black/[0.07] active:scale-90 transition"
                  >
                    <Upload className="w-[19px] h-[19px]" />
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
                    title="Tip / Grain from Photo"
                    className="w-11 h-10 rounded-full flex items-center justify-center text-[#141418] hover:bg-black/[0.07] active:scale-90 transition"
                  >
                    <Camera className="w-[19px] h-[19px]" />
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {!favoritesOnly && !trimmedQuery && collectionTab === 'downloaded' && (
          <div className="h-[42px] px-2.5 flex items-center justify-between gap-2 border-b border-black/[0.08] bg-[#F8F8FA] shrink-0">
            <button
              type="button"
              onClick={handleToggleAutoAssign}
              aria-pressed={autoAssign}
              className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 transition active:scale-95 ${
                autoAssign
                  ? 'bg-[#E85D3F] text-white'
                  : 'bg-black/[0.06] text-[#3F3F48] hover:bg-black/[0.1]'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Auto-assign</span>
            </button>
            {unassignedDownloadedItems.length > 0 && (
              <button
                type="button"
                onClick={handleAddAllDownloaded}
                className="min-h-[30px] px-2.5 rounded-full bg-[#141418] hover:bg-[#272730] text-white text-[11px] font-semibold flex items-center gap-1 transition active:scale-95"
              >
                <Plus className="w-3 h-3" />
                <span>Add All ({unassignedDownloadedItems.length})</span>
              </button>
            )}
          </div>
        )}

        <div
          ref={rightPaneRef}
          className="flex-1 min-h-0 overflow-y-auto divide-y divide-black/[0.06]"
          style={{ touchAction: 'pan-y' }}
        >
          {visibleFlatItems ? (
            visibleFlatItems.length > 0 ? (
              visibleFlatItems.map(renderSubBrushRow)
            ) : (
              <div className="h-[120px] flex items-center justify-center gap-3 text-[#9494A3]">
                {favoritesOnly ? (
                  <Star className="w-7 h-7 stroke-[1.5]" />
                ) : trimmedQuery ? (
                  <Search className="w-7 h-7 stroke-[1.5]" />
                ) : collectionTab === 'downloaded' ? (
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
                    className="w-12 h-12 rounded-full bg-[#E85D3F]/12 text-[#E85D3F] flex items-center justify-center hover:bg-[#E85D3F]/20 active:scale-95 transition"
                  >
                    <Globe className="w-6 h-6" />
                  </button>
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
                  aria-label={TOOL_FAMILY_LABELS[family.id]}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedFamily((prev) => (prev === family.id ? null : family.id))
                    }
                    aria-label={TOOL_FAMILY_LABELS[family.id]}
                    aria-expanded={isExpanded}
                    className="w-full h-[56px] px-3 flex items-center gap-2.5 text-left transition-colors hover:bg-black/[0.03] active:bg-black/[0.06]"
                  >
                    <span
                      className={`w-8 h-11 flex items-center justify-center shrink-0 ${
                        hasActiveChild || isExpanded ? 'text-[#141418]' : 'text-[#3F3F48]'
                      }`}
                    >
                      <FamilyToolGlyph
                        family={family.id}
                        active={hasActiveChild || isExpanded}
                        className="w-7 h-10"
                      />
                    </span>
                    <span className="flex-1 min-w-0 block overflow-hidden">
                      {isExpanded ? (
                        renderStrokePreview(lastPickedItem, false)
                      ) : (
                        <span
                          className={`block text-[15px] font-semibold tracking-tight truncate ${
                            hasActiveChild ? 'text-[#141418]' : 'text-[#3F3F48]'
                          }`}
                        >
                          {TOOL_FAMILY_LABELS[family.id]}
                        </span>
                      )}
                    </span>
                    <span className="w-6 h-6 flex items-center justify-center text-[#8E8E9E] shrink-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={
                          prefersReducedMotion
                            ? { duration: 0.05 }
                            : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
                        }
                        className="overflow-hidden border-t border-black/[0.05] divide-y divide-black/[0.04]"
                      >
                        {family.items.map(renderSubBrushRow)}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
              );
            })
          )}
        </div>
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
