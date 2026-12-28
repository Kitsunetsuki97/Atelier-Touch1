import React from "react";
import {
  Aperture,
  ArrowRight,
  BrickWall,
  Brush,
  Circle,
  CircleDot,
  Cloud,
  CloudFog,
  CloudRain,
  Compass,
  Droplets,
  Feather,
  Flame,
  Flower2,
  Grid2x2,
  Grid3x3,
  Grip,
  Hash,
  Heart,
  Hexagon,
  Highlighter,
  Layers,
  LayoutGrid,
  Leaf,
  Link2,
  MessageCircle,
  Mountain,
  Palette,
  PawPrint,
  PenTool,
  Pencil,
  Shapes,
  Shield,
  Snowflake,
  Sparkles,
  SprayCan,
  Sprout,
  Star,
  Sun,
  Trees,
  Waves,
  Wind,
} from "lucide-react";
import { BrushCategory, BrushToolType } from "../../types/studio";
import type { UtilityToolType } from "./brushLibraryHelpers";

export const BRUSH_CATEGORY_SECTIONS: {
  id: BrushCategory;
  label: string;
  subtitle: string;
}[] = [
  { id: 'sketch', label: 'Draw', subtitle: 'Pencil, charcoal, pastel, crayon, pen, ink & marker' },
  { id: 'paint', label: 'Paint', subtitle: 'Watercolor, round brush, oil, acrylic, gouache & knife' },
  { id: 'nature', label: 'Organic', subtitle: 'Hair, fur, foliage brush, cloud wash, mist, light & splatter' },
];

export const CATEGORY_RAIL_ICONS: Record<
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

export const SET_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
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
