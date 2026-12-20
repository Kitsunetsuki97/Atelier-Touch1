import {
  BrushShaderParams,
  BrushToolType,
  CustomBrushPreset,
  DEFAULT_BRUSH_SHADER_PARAMS,
  ToolSettings,
} from '../types/studio';
import { renderBrushFootprint } from './brushEngine';
import { DecodedBrushPack } from './brushFileCodec';
import { DEFAULT_TOOL_SETTINGS } from './storage';

/**
 * Curated instant studio pen & brush packs that install directly inside
 * Atelier Touch with zero external downloads or leaving the app.
 *
 * Each preset synthesizes a real alpha tip (and optional paper/surface grain)
 * on an offscreen canvas so strokes behave genuinely like its named medium.
 */

export type TipRecipeId =
  | 'sharp-round'
  | 'soft-round'
  | 'taper-nib'
  | 'split-nib'
  | 'flat-chisel'
  | 'grain-pencil'
  | 'hard-pencil'
  | 'dry-ink'
  | 'watercolor-bloom'
  | 'gouache-dab'
  | 'bristle-flat'
  | 'bristle-rake'
  | 'splatter'
  | 'halftone-dots'
  | 'crosshatch'
  | 'speedline'
  | 'charcoal-block'
  | 'pastel-crumb'
  | 'screen-tone'
  | 'leaf-cluster'
  | 'cloud-puff'
  | 'fur-rake'
  | 'sparkle-star';

export interface StudioBrushSpec {
  id: string;
  name: string;
  subtitle: string;
  baseTool: BrushToolType;
  tip: TipRecipeId;
  grain?: 'paper' | 'canvas' | 'noise' | 'none';
  size: number;
  opacity: number;
  spacing: number;
  hardness: number;
  roundness?: number;
  angle?: number;
  followStrokeAngle?: boolean;
  grainDepth?: number;
  grainScale?: number;
  sizeJitter?: number;
  opacityJitter?: number;
  angleJitter?: number;
  scatter?: number;
  streamline?: number;
  taper?: number;
  pressureSize?: number;
  pressureOpacity?: number;
  pigmentMixing?: boolean;
}

export interface StudioBrushPackSpec {
  id: string;
  name: string;
  badge: string;
  description: string;
  accent: string;
  brushes: StudioBrushSpec[];
}

export const STUDIO_BRUSH_PACKS: StudioBrushPackSpec[] = [
  {
    id: 'ibis-lineart-pens',
    name: 'Lineart & Inking Pens',
    badge: 'ibis-style',
    description: 'Crisp tapered dip pens, G-pen, mapping nib, and technical liners for clean ink work.',
    accent: '#1F2937',
    brushes: [
      {
        id: 'ibis-dip-hard',
        name: 'Dip Pen (Hard)',
        subtitle: 'Sharp tapered ink line',
        baseTool: 'ink',
        tip: 'sharp-round',
        grain: 'none',
        size: 16,
        opacity: 1,
        spacing: 0.05,
        hardness: 0.99,
        streamline: 0.48,
        taper: 0.72,
        pressureSize: 0.88,
        pressureOpacity: 0.05,
        pigmentMixing: false,
      },
      {
        id: 'ibis-dip-soft',
        name: 'Dip Pen (Soft)',
        subtitle: 'Subtle feathered edge',
        baseTool: 'ink',
        tip: 'soft-round',
        grain: 'none',
        size: 18,
        opacity: 0.98,
        spacing: 0.05,
        hardness: 0.82,
        streamline: 0.45,
        taper: 0.68,
        pressureSize: 0.84,
        pressureOpacity: 0.14,
        pigmentMixing: false,
      },
      {
        id: 'ibis-g-pen',
        name: 'G-Pen Taper',
        subtitle: 'Expressive manga contour',
        baseTool: 'ink',
        tip: 'taper-nib',
        grain: 'none',
        size: 22,
        opacity: 1,
        spacing: 0.04,
        hardness: 0.97,
        roundness: 0.78,
        followStrokeAngle: true,
        streamline: 0.52,
        taper: 0.82,
        pressureSize: 0.94,
        pressureOpacity: 0.04,
        pigmentMixing: false,
      },
      {
        id: 'ibis-mapping-pen',
        name: 'Mapping Pen',
        subtitle: 'Ultra-fine detail nib',
        baseTool: 'ink',
        tip: 'split-nib',
        grain: 'none',
        size: 11,
        opacity: 0.96,
        spacing: 0.05,
        hardness: 0.98,
        streamline: 0.4,
        taper: 0.78,
        pressureSize: 0.8,
        pressureOpacity: 0.12,
        pigmentMixing: false,
      },
      {
        id: 'ibis-tech-liner',
        name: 'Technical Liner',
        subtitle: 'Uniform drafting width',
        baseTool: 'ink',
        tip: 'sharp-round',
        grain: 'none',
        size: 8,
        opacity: 1,
        spacing: 0.04,
        hardness: 1,
        streamline: 0.62,
        taper: 0.05,
        pressureSize: 0.12,
        pressureOpacity: 0.02,
        pigmentMixing: false,
      },
      {
        id: 'ibis-glass-pen',
        name: 'Glass Pen',
        subtitle: 'Crisp variable wet ink',
        baseTool: 'ink',
        tip: 'taper-nib',
        grain: 'noise',
        grainDepth: 0.08,
        size: 14,
        opacity: 0.94,
        spacing: 0.05,
        hardness: 0.95,
        roundness: 0.85,
        streamline: 0.36,
        taper: 0.66,
        pressureSize: 0.76,
        pressureOpacity: 0.25,
        pigmentMixing: true,
      },
    ],
  },
  {
    id: 'procreate-sketch-ink',
    name: 'Sketch & Studio Ink',
    badge: 'Procreate-style',
    description: 'Textured 6B & HB pencils, Dry Ink, Studio Pen, and smooth Monoline.',
    accent: '#E85D3F',
    brushes: [
      {
        id: 'proc-6b-pencil',
        name: '6B Grain Pencil',
        subtitle: 'Rich toothy graphite',
        baseTool: 'pencil',
        tip: 'grain-pencil',
        grain: 'paper',
        grainDepth: 0.56,
        grainScale: 1.0,
        size: 28,
        opacity: 0.88,
        spacing: 0.08,
        hardness: 0.65,
        angleJitter: 0.18,
        sizeJitter: 0.06,
        streamline: 0.16,
        taper: 0.3,
        pressureSize: 0.62,
        pressureOpacity: 0.65,
        pigmentMixing: false,
      },
      {
        id: 'proc-hb-sketch',
        name: 'HB Sketch',
        subtitle: 'Tight construction lines',
        baseTool: 'pencil',
        tip: 'hard-pencil',
        grain: 'paper',
        grainDepth: 0.38,
        grainScale: 0.8,
        size: 14,
        opacity: 0.82,
        spacing: 0.06,
        hardness: 0.84,
        angleJitter: 0.1,
        streamline: 0.14,
        taper: 0.26,
        pressureSize: 0.48,
        pressureOpacity: 0.58,
        pigmentMixing: false,
      },
      {
        id: 'proc-dry-ink',
        name: 'Dry Ink',
        subtitle: 'Organic rough-edged ink',
        baseTool: 'ink',
        tip: 'dry-ink',
        grain: 'noise',
        grainDepth: 0.24,
        size: 26,
        opacity: 0.96,
        spacing: 0.07,
        hardness: 0.88,
        angleJitter: 0.14,
        sizeJitter: 0.08,
        streamline: 0.3,
        taper: 0.56,
        pressureSize: 0.78,
        pressureOpacity: 0.2,
        pigmentMixing: false,
      },
      {
        id: 'proc-studio-pen',
        name: 'Studio Pen',
        subtitle: 'Silky weighted contour',
        baseTool: 'ink',
        tip: 'sharp-round',
        grain: 'none',
        size: 20,
        opacity: 1,
        spacing: 0.04,
        hardness: 0.98,
        streamline: 0.65,
        taper: 0.6,
        pressureSize: 0.82,
        pressureOpacity: 0.05,
        pigmentMixing: false,
      },
      {
        id: 'proc-tech-pencil',
        name: 'Technical Pencil',
        subtitle: 'Light subtle drafting tooth',
        baseTool: 'pencil',
        tip: 'hard-pencil',
        grain: 'noise',
        grainDepth: 0.3,
        size: 10,
        opacity: 0.76,
        spacing: 0.06,
        hardness: 0.9,
        streamline: 0.2,
        taper: 0.2,
        pressureSize: 0.38,
        pressureOpacity: 0.62,
        pigmentMixing: false,
      },
      {
        id: 'proc-monoline',
        name: 'Monoline',
        subtitle: 'Clean steady lettering pen',
        baseTool: 'ink',
        tip: 'sharp-round',
        grain: 'none',
        size: 18,
        opacity: 1,
        spacing: 0.04,
        hardness: 0.99,
        streamline: 0.72,
        taper: 0.04,
        pressureSize: 0.08,
        pressureOpacity: 0.02,
        pigmentMixing: false,
      },
    ],
  },
  {
    id: 'watercolor-gouache-studio',
    name: 'Watercolor & Gouache',
    badge: 'Painterly',
    description: 'Soft blooms, opaque gouache dabs, flat bristles, and ink splatters.',
    accent: '#2563EB',
    brushes: [
      {
        id: 'wc-wet-wash',
        name: 'Wet Wash',
        subtitle: 'Translucent blooming glaze',
        baseTool: 'water',
        tip: 'watercolor-bloom',
        grain: 'paper',
        grainDepth: 0.42,
        grainScale: 1.3,
        size: 72,
        opacity: 0.45,
        spacing: 0.14,
        hardness: 0.4,
        angleJitter: 0.35,
        sizeJitter: 0.12,
        opacityJitter: 0.1,
        streamline: 0.22,
        taper: 0.25,
        pressureSize: 0.52,
        pressureOpacity: 0.68,
        pigmentMixing: true,
      },
      {
        id: 'wc-soft-gouache',
        name: 'Soft Gouache',
        subtitle: 'Opaque matte impasto dab',
        baseTool: 'brush',
        tip: 'gouache-dab',
        grain: 'canvas',
        grainDepth: 0.26,
        size: 56,
        opacity: 0.92,
        spacing: 0.1,
        hardness: 0.76,
        roundness: 0.82,
        followStrokeAngle: true,
        angleJitter: 0.08,
        streamline: 0.18,
        taper: 0.35,
        pressureSize: 0.65,
        pressureOpacity: 0.38,
        pigmentMixing: true,
      },
      {
        id: 'wc-pigment-bleed',
        name: 'Pigment Bleed',
        subtitle: 'Pooled organic edge',
        baseTool: 'water',
        tip: 'watercolor-bloom',
        grain: 'noise',
        grainDepth: 0.35,
        size: 64,
        opacity: 0.55,
        spacing: 0.16,
        hardness: 0.52,
        angleJitter: 0.45,
        sizeJitter: 0.18,
        scatter: 0.06,
        streamline: 0.2,
        taper: 0.3,
        pressureSize: 0.6,
        pressureOpacity: 0.6,
        pigmentMixing: true,
      },
      {
        id: 'wc-flat-bristle',
        name: 'Flat Bristle',
        subtitle: 'Directional oil/acrylic hair',
        baseTool: 'brush',
        tip: 'bristle-flat',
        grain: 'canvas',
        grainDepth: 0.22,
        size: 54,
        opacity: 0.9,
        spacing: 0.08,
        hardness: 0.85,
        roundness: 0.42,
        followStrokeAngle: true,
        streamline: 0.18,
        taper: 0.4,
        pressureSize: 0.46,
        pressureOpacity: 0.42,
        pigmentMixing: true,
      },
      {
        id: 'wc-dry-brush',
        name: 'Dry Brush',
        subtitle: 'Broken streaky rake',
        baseTool: 'brush',
        tip: 'bristle-rake',
        grain: 'paper',
        grainDepth: 0.48,
        size: 48,
        opacity: 0.84,
        spacing: 0.09,
        hardness: 0.82,
        followStrokeAngle: true,
        opacityJitter: 0.14,
        streamline: 0.16,
        taper: 0.35,
        pressureSize: 0.55,
        pressureOpacity: 0.52,
        pigmentMixing: true,
      },
      {
        id: 'wc-splatter',
        name: 'Splatter Tip',
        subtitle: 'Fine spray & flick drops',
        baseTool: 'airbrush',
        tip: 'splatter',
        grain: 'none',
        size: 76,
        opacity: 0.82,
        spacing: 0.32,
        hardness: 0.92,
        angleJitter: 1,
        sizeJitter: 0.42,
        opacityJitter: 0.24,
        scatter: 0.48,
        streamline: 0.08,
        taper: 0.1,
        pressureSize: 0.4,
        pressureOpacity: 0.5,
        pigmentMixing: false,
      },
    ],
  },
  {
    id: 'manga-comic-shading',
    name: 'Manga, Comic & Shading',
    badge: 'Screen & Dry',
    description: 'Halftones, crosshatch nibs, speedlines, charcoal, and pastel grain.',
    accent: '#7C3AED',
    brushes: [
      {
        id: 'mc-dot-halftone',
        name: 'Dot Halftone',
        subtitle: 'Classic comic shade pattern',
        baseTool: 'brush',
        tip: 'halftone-dots',
        grain: 'none',
        size: 86,
        opacity: 0.9,
        spacing: 0.24,
        hardness: 0.96,
        streamline: 0.15,
        taper: 0.1,
        pressureSize: 0.2,
        pressureOpacity: 0.55,
        pigmentMixing: false,
      },
      {
        id: 'mc-crosshatch',
        name: 'Crosshatch Nib',
        subtitle: 'Layered comic ink lines',
        baseTool: 'ink',
        tip: 'crosshatch',
        grain: 'none',
        size: 62,
        opacity: 0.88,
        spacing: 0.22,
        hardness: 0.94,
        angleJitter: 0.25,
        sizeJitter: 0.12,
        streamline: 0.16,
        taper: 0.15,
        pressureSize: 0.35,
        pressureOpacity: 0.45,
        pigmentMixing: false,
      },
      {
        id: 'mc-speedline',
        name: 'Speedline Rake',
        subtitle: 'Parallel motion ink strokes',
        baseTool: 'ink',
        tip: 'speedline',
        grain: 'none',
        size: 68,
        opacity: 0.94,
        spacing: 0.08,
        hardness: 0.95,
        followStrokeAngle: true,
        streamline: 0.45,
        taper: 0.65,
        pressureSize: 0.6,
        pressureOpacity: 0.25,
        pigmentMixing: false,
      },
      {
        id: 'mc-charcoal',
        name: 'Charcoal Stick',
        subtitle: 'Broad smoky compressed dust',
        baseTool: 'charcoal',
        tip: 'charcoal-block',
        grain: 'paper',
        grainDepth: 0.62,
        grainScale: 1.15,
        size: 46,
        opacity: 0.84,
        spacing: 0.08,
        hardness: 0.58,
        roundness: 0.56,
        angle: -25,
        angleJitter: 0.1,
        streamline: 0.12,
        taper: 0.28,
        pressureSize: 0.58,
        pressureOpacity: 0.72,
        pigmentMixing: true,
      },
      {
        id: 'mc-soft-pastel',
        name: 'Soft Pastel',
        subtitle: 'Velvety chalk blend',
        baseTool: 'charcoal',
        tip: 'pastel-crumb',
        grain: 'canvas',
        grainDepth: 0.52,
        size: 52,
        opacity: 0.78,
        spacing: 0.1,
        hardness: 0.5,
        angleJitter: 0.4,
        opacityJitter: 0.12,
        streamline: 0.14,
        taper: 0.25,
        pressureSize: 0.48,
        pressureOpacity: 0.66,
        pigmentMixing: true,
      },
      {
        id: 'mc-screen-tone',
        name: 'Screen Tone',
        subtitle: 'Diagonal line shading',
        baseTool: 'brush',
        tip: 'screen-tone',
        grain: 'none',
        size: 88,
        opacity: 0.82,
        spacing: 0.26,
        hardness: 0.96,
        streamline: 0.12,
        taper: 0.05,
        pressureSize: 0.15,
        pressureOpacity: 0.5,
        pigmentMixing: false,
      },
    ],
  },
  {
    id: 'calligraphy-foliage-fx',
    name: 'Calligraphy, Foliage & FX',
    badge: 'Stamps & Nibs',
    description: 'Flat chisel & copperplate nibs, leaf clusters, clouds, fur rake, and sparkles.',
    accent: '#059669',
    brushes: [
      {
        id: 'fx-flat-chisel',
        name: 'Flat Chisel',
        subtitle: 'Broad italic marker edge',
        baseTool: 'marker',
        tip: 'flat-chisel',
        grain: 'none',
        size: 40,
        opacity: 0.92,
        spacing: 0.05,
        hardness: 0.96,
        roundness: 0.34,
        angle: -38,
        streamline: 0.44,
        taper: 0.18,
        pressureSize: 0.35,
        pressureOpacity: 0.15,
        pigmentMixing: false,
      },
      {
        id: 'fx-copperplate',
        name: 'Copperplate Nib',
        subtitle: 'Thick-thin flourish script',
        baseTool: 'ink',
        tip: 'taper-nib',
        grain: 'none',
        size: 24,
        opacity: 1,
        spacing: 0.04,
        hardness: 0.98,
        roundness: 0.52,
        angle: -52,
        streamline: 0.62,
        taper: 0.8,
        pressureSize: 0.95,
        pressureOpacity: 0.04,
        pigmentMixing: false,
      },
      {
        id: 'fx-leaf-cluster',
        name: 'Leaf Cluster',
        subtitle: 'Organic canopy foliage dab',
        baseTool: 'brush',
        tip: 'leaf-cluster',
        grain: 'none',
        size: 68,
        opacity: 0.94,
        spacing: 0.38,
        hardness: 0.92,
        angleJitter: 1,
        sizeJitter: 0.34,
        opacityJitter: 0.18,
        scatter: 0.36,
        streamline: 0.1,
        taper: 0.15,
        pressureSize: 0.55,
        pressureOpacity: 0.3,
        pigmentMixing: false,
      },
      {
        id: 'fx-cloud-puff',
        name: 'Cloud Puff',
        subtitle: 'Airy layered sky brush',
        baseTool: 'airbrush',
        tip: 'cloud-puff',
        grain: 'noise',
        grainDepth: 0.22,
        size: 92,
        opacity: 0.58,
        spacing: 0.22,
        hardness: 0.34,
        angleJitter: 0.8,
        sizeJitter: 0.28,
        scatter: 0.26,
        streamline: 0.16,
        taper: 0.2,
        pressureSize: 0.52,
        pressureOpacity: 0.62,
        pigmentMixing: true,
      },
      {
        id: 'fx-fur-rake',
        name: 'Fur & Hair Rake',
        subtitle: 'Fine directional strands',
        baseTool: 'brush',
        tip: 'fur-rake',
        grain: 'none',
        size: 46,
        opacity: 0.9,
        spacing: 0.07,
        hardness: 0.92,
        followStrokeAngle: true,
        streamline: 0.3,
        taper: 0.72,
        pressureSize: 0.7,
        pressureOpacity: 0.35,
        pigmentMixing: true,
      },
      {
        id: 'fx-sparkle-scatter',
        name: 'Sparkle Scatter',
        subtitle: 'Crisp anime stars & glints',
        baseTool: 'brush',
        tip: 'sparkle-star',
        grain: 'none',
        size: 56,
        opacity: 0.96,
        spacing: 0.58,
        hardness: 0.98,
        angleJitter: 0.55,
        sizeJitter: 0.48,
        opacityJitter: 0.28,
        scatter: 0.78,
        streamline: 0.08,
        taper: 0.05,
        pressureSize: 0.5,
        pressureOpacity: 0.3,
        pigmentMixing: false,
      },
    ],
  },
];

// Cached generated tip and grain data URLs so previews & installs are instant
const tipCache = new Map<TipRecipeId, string>();
const grainCache = new Map<string, string>();
const previewCache = new Map<string, string>();

function pseudoRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateTipDataUrl(recipe: TipRecipeId): string {
  const cached = tipCache.get(recipe);
  if (cached) return cached;

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  const cx = size / 2;
  const cy = size / 2;
  const rnd = pseudoRand(recipe.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7));

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#000000';

  switch (recipe) {
    case 'sharp-round': {
      ctx.beginPath();
      ctx.arc(cx, cy, 56, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'soft-round': {
      const g = ctx.createRadialGradient(cx, cy, 24, cx, cy, 58);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.75, 'rgba(0,0,0,0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      break;
    }
    case 'taper-nib': {
      ctx.beginPath();
      ctx.ellipse(cx, cy, 54, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'split-nib': {
      ctx.beginPath();
      ctx.ellipse(cx, cy, 48, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillRect(cx - 2, cy - 32, 4, 24);
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'flat-chisel': {
      ctx.beginPath();
      ctx.roundRect(cx - 56, cy - 18, 112, 36, 7);
      ctx.fill();
      break;
    }
    case 'grain-pencil': {
      const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 56);
      g.addColorStop(0, 'rgba(0,0,0,0.95)');
      g.addColorStop(0.68, 'rgba(0,0,0,0.65)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 650; i++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * 58;
        ctx.fillStyle = `rgba(0,0,0,${0.25 + rnd() * 0.6})`;
        ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2 + rnd() * 2.5, 2 + rnd() * 2.5);
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'hard-pencil': {
      ctx.beginPath();
      ctx.arc(cx, cy, 50, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 320; i++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * 52;
        ctx.fillStyle = `rgba(0,0,0,${0.18 + rnd() * 0.45})`;
        ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2, 2);
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'dry-ink': {
      ctx.beginPath();
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const r = 46 + (rnd() - 0.5) * 14;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 140; i++) {
        const a = rnd() * Math.PI * 2;
        const r = 20 + rnd() * 34;
        ctx.fillStyle = `rgba(0,0,0,${0.25 + rnd() * 0.6})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1 + rnd() * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'watercolor-bloom': {
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 58);
      g.addColorStop(0, 'rgba(0,0,0,0.45)');
      g.addColorStop(0.62, 'rgba(0,0,0,0.72)');
      g.addColorStop(0.84, 'rgba(0,0,0,0.92)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const r = 50 + Math.sin(a * 5) * 4 + (rnd() - 0.5) * 9;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'gouache-dab': {
      ctx.beginPath();
      ctx.roundRect(cx - 52, cy - 30, 104, 60, 18);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      for (let y = cy - 26; y <= cy + 26; y += 6) {
        if (rnd() > 0.35) {
          ctx.fillStyle = `rgba(0,0,0,${0.12 + rnd() * 0.25})`;
          ctx.fillRect(cx - 54, y, 108, 2);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'bristle-flat': {
      for (let i = 0; i < 24; i++) {
        const y = cy - 30 + (i / 23) * 60 + (rnd() - 0.5) * 2;
        const w = 88 + rnd() * 22;
        ctx.fillStyle = `rgba(0,0,0,${0.65 + rnd() * 0.35})`;
        ctx.beginPath();
        ctx.roundRect(cx - w / 2, y - 2, w, 3.2 + rnd() * 1.4, 2);
        ctx.fill();
      }
      break;
    }
    case 'bristle-rake': {
      for (let i = 0; i < 16; i++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * 46;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        ctx.fillStyle = `rgba(0,0,0,${0.72 + rnd() * 0.28})`;
        ctx.beginPath();
        ctx.ellipse(px, py, 10 + rnd() * 8, 2.5 + rnd() * 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'splatter': {
      for (let i = 0; i < 28; i++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.pow(rnd(), 0.72) * 54;
        const rad = i < 4 ? 5 + rnd() * 7 : 1.5 + rnd() * 4.5;
        ctx.fillStyle = `rgba(0,0,0,${0.55 + rnd() * 0.45})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'halftone-dots': {
      const step = 16;
      for (let y = 16; y < size - 8; y += step) {
        const rowShift = Math.floor(y / step) % 2 === 0 ? 0 : step / 2;
        for (let x = 16; x < size - 8; x += step) {
          const dx = x + rowShift - cx;
          const dy = y - cy;
          const dist = Math.hypot(dx, dy);
          if (dist < 54) {
            const rad = 4.6 * (1 - Math.max(0, dist - 28) / 38);
            ctx.beginPath();
            ctx.arc(x + rowShift, y, Math.max(1.5, rad), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      break;
    }
    case 'crosshatch': {
      ctx.strokeStyle = '#000000';
      ctx.lineCap = 'round';
      for (let i = -48; i <= 48; i += 10) {
        ctx.lineWidth = 2.1 + rnd() * 1.1;
        ctx.beginPath();
        ctx.moveTo(cx + i - 34, cy - 34);
        ctx.lineTo(cx + i + 34, cy + 34);
        ctx.stroke();
        if (i % 20 === 0) {
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(cx + i - 30, cy + 30);
          ctx.lineTo(cx + i + 30, cy - 30);
          ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'destination-in';
      ctx.beginPath();
      ctx.arc(cx, cy, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'speedline': {
      for (let i = 0; i < 9; i++) {
        const y = cy - 42 + i * 10.5 + (rnd() - 0.5) * 2.5;
        const h = 1.8 + rnd() * 2.8;
        ctx.beginPath();
        ctx.ellipse(cx, y, 52 - Math.abs(i - 4) * 3, h, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'charcoal-block': {
      ctx.beginPath();
      ctx.roundRect(cx - 54, cy - 28, 108, 56, 8);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 700; i++) {
        const x = cx - 54 + rnd() * 108;
        const y = cy - 28 + rnd() * 56;
        ctx.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.65})`;
        ctx.fillRect(x, y, 2 + rnd() * 4, 1.5 + rnd() * 2.5);
      }
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'pastel-crumb': {
      for (let i = 0; i < 85; i++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * 52;
        ctx.fillStyle = `rgba(0,0,0,${0.18 + rnd() * 0.45})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3 + rnd() * 7, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'screen-tone': {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 3.2;
      for (let i = -80; i <= 80; i += 10) {
        ctx.beginPath();
        ctx.moveTo(cx + i - 50, cy + 50);
        ctx.lineTo(cx + i + 50, cy - 50);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'destination-in';
      ctx.beginPath();
      ctx.arc(cx, cy, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'leaf-cluster': {
      const leaves = [
        { x: -24, y: -12, r: 0.4 },
        { x: 18, y: -18, r: -0.5 },
        { x: -8, y: 18, r: -0.2 },
        { x: 24, y: 14, r: 0.6 },
        { x: 0, y: -4, r: 0.1 },
      ];
      for (const l of leaves) {
        ctx.save();
        ctx.translate(cx + l.x, cy + l.y);
        ctx.rotate(l.r);
        ctx.beginPath();
        ctx.moveTo(-22, 0);
        ctx.quadraticCurveTo(0, -14, 22, 0);
        ctx.quadraticCurveTo(0, 14, -22, 0);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 'cloud-puff': {
      const puffs = [
        { x: 0, y: 0, r: 34 },
        { x: -24, y: 8, r: 24 },
        { x: 26, y: 6, r: 25 },
        { x: -10, y: -18, r: 24 },
        { x: 16, y: -16, r: 21 },
      ];
      for (const p of puffs) {
        const g = ctx.createRadialGradient(cx + p.x, cy + p.y, 2, cx + p.x, cy + p.y, p.r);
        g.addColorStop(0, 'rgba(0,0,0,0.65)');
        g.addColorStop(0.7, 'rgba(0,0,0,0.35)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx + p.x, cy + p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'fur-rake': {
      for (let i = 0; i < 14; i++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * 42;
        ctx.beginPath();
        ctx.ellipse(
          cx + Math.cos(a) * r,
          cy + Math.sin(a) * r,
          14 + rnd() * 6,
          2.2 + rnd() * 1.4,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      break;
    }
    case 'sparkle-star': {
      ctx.beginPath();
      const spikes = 4;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? 54 : 11;
        const a = (i * Math.PI) / spikes - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 34, cy - 30, 5, 0, Math.PI * 2);
      ctx.arc(cx - 32, cy + 28, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  const dataUrl = c.toDataURL('image/png');
  tipCache.set(recipe, dataUrl);
  return dataUrl;
}

function generateGrainDataUrl(kind: 'paper' | 'canvas' | 'noise'): string {
  const cached = grainCache.get(kind);
  if (cached) return cached;

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const rnd = pseudoRand(kind === 'paper' ? 101 : kind === 'canvas' ? 202 : 303);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 128;
      if (kind === 'paper') {
        const wave = Math.sin(x * 0.25) * 14 + Math.cos(y * 0.21) * 14;
        v = 165 + wave + (rnd() - 0.5) * 110;
      } else if (kind === 'canvas') {
        const warp = Math.sin((x / size) * Math.PI * 20) * 40;
        const weft = Math.sin((y / size) * Math.PI * 20) * 40;
        v = 155 + warp + weft + (rnd() - 0.5) * 45;
      } else {
        v = 100 + rnd() * 155;
      }
      const clamped = Math.max(0, Math.min(255, Math.round(v)));
      const idx = (y * size + x) * 4;
      d[idx] = clamped;
      d[idx + 1] = clamped;
      d[idx + 2] = clamped;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const dataUrl = c.toDataURL('image/png');
  grainCache.set(kind, dataUrl);
  return dataUrl;
}

export function buildStudioBrushPreset(spec: StudioBrushSpec, index = 0): CustomBrushPreset {
  const tipDataUrl = generateTipDataUrl(spec.tip);
  const grainImageDataUrl =
    spec.grain && spec.grain !== 'none' ? generateGrainDataUrl(spec.grain) : undefined;

  const shaderParams: BrushShaderParams = {
    ...DEFAULT_BRUSH_SHADER_PARAMS,
    enabled: true,
    spacing: spec.spacing,
    roundness: spec.roundness ?? 1,
    angle: spec.angle ?? 0,
    followStrokeAngle: spec.followStrokeAngle ?? false,
    hardness: spec.hardness,
    grainDepth: spec.grainDepth ?? (grainImageDataUrl ? 0.3 : 0.04),
    grainScale: spec.grainScale ?? 1,
    sizeJitter: spec.sizeJitter ?? 0,
    opacityJitter: spec.opacityJitter ?? 0,
    angleJitter: spec.angleJitter ?? 0,
    scatter: spec.scatter ?? 0,
    pressureSize: spec.pressureSize ?? 0.65,
    pressureOpacity: spec.pressureOpacity ?? 0.3,
    tipShape: 'custom',
    tipImageDataUrl: tipDataUrl,
    tipSourceName: spec.name,
    ...(grainImageDataUrl ? { grainImageDataUrl } : {}),
  };

  const settings: ToolSettings = {
    ...DEFAULT_TOOL_SETTINGS[spec.baseTool],
    size: spec.size,
    opacity: spec.opacity,
    streamline: spec.streamline ?? 0.25,
    taper: spec.taper ?? 0.4,
    pigmentMixing: spec.pigmentMixing ?? false,
    shaderParams,
  };

  return {
    id: `cb-studio-${spec.id}-${Date.now().toString(36)}-${index}`,
    name: spec.name,
    baseTool: spec.baseTool,
    settings,
    createdAt: Date.now() + index,
  };
}

export function buildStudioBrushPack(pack: StudioBrushPackSpec): DecodedBrushPack {
  return {
    packName: pack.name,
    formatLabel: pack.badge.toUpperCase(),
    sourceSubtitle: `${pack.brushes.length} ready-to-draw brushes`,
    brushes: pack.brushes.map((b, i) => buildStudioBrushPreset(b, i)),
  };
}

export function buildSingleStudioBrushPack(
  pack: StudioBrushPackSpec,
  spec: StudioBrushSpec
): DecodedBrushPack {
  return {
    packName: pack.name,
    formatLabel: pack.badge.toUpperCase(),
    sourceSubtitle: spec.subtitle,
    brushes: [buildStudioBrushPreset(spec, 0)],
  };
}

/**
 * Renders a crisp S-curve stroke preview thumbnail using the real tip alpha so
 * the user can inspect each brush's feel directly inside the modal.
 */
export function renderStudioBrushStrokePreview(spec: StudioBrushSpec, color = '#1A1A22'): string {
  const key = `${spec.id}|${color}`;
  const cached = previewCache.get(key);
  if (cached) return cached;

  const w = 180;
  const h = 48;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  const tipUrl = generateTipDataUrl(spec.tip);
  const img = new Image();
  img.src = tipUrl;

  // Fallback synchronous procedural preview using footprint renderer
  const preset = buildStudioBrushPreset(spec, 0);
  renderBrushFootprint(
    ctx,
    preset.baseTool,
    preset.settings.stampStyle ?? 'classic',
    preset.settings,
    color,
    w,
    h
  );

  // Also stamp quick dots along the wave for stamp/scatter tips so they read unmistakably
  if (
    spec.tip === 'halftone-dots' ||
    spec.tip === 'sparkle-star' ||
    spec.tip === 'leaf-cluster' ||
    spec.tip === 'splatter' ||
    spec.tip === 'crosshatch' ||
    spec.tip === 'screen-tone'
  ) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    const rnd = pseudoRand(spec.id.length * 73 + 17);
    if (spec.tip === 'halftone-dots') {
      for (let y = 10; y <= h - 10; y += 9) {
        for (let x = 14; x <= w - 14; x += 9) {
          const r = 1.6 + (x / w) * 2.1;
          ctx.beginPath();
          ctx.arc(x + ((y / 9) % 2) * 4.5, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (spec.tip === 'screen-tone') {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      for (let x = -20; x < w + 40; x += 8) {
        ctx.beginPath();
        ctx.moveTo(x, h - 8);
        ctx.lineTo(x + 28, 8);
        ctx.stroke();
      }
    } else if (spec.tip === 'crosshatch') {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.3;
      for (let x = 12; x < w - 10; x += 7) {
        ctx.beginPath();
        ctx.moveTo(x, h - 10);
        ctx.lineTo(x + 14, 10);
        ctx.stroke();
        if (x % 14 === 0) {
          ctx.beginPath();
          ctx.moveTo(x, 12);
          ctx.lineTo(x + 12, h - 12);
          ctx.stroke();
        }
      }
    } else if (spec.tip === 'sparkle-star') {
      for (let i = 0; i < 8; i++) {
        const sx = 18 + i * 20 + (rnd() - 0.5) * 8;
        const sy = h / 2 + Math.sin(i * 1.3) * 12;
        const rad = 5 + rnd() * 6;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rr = k % 2 === 0 ? rad : rad * 0.24;
          const a = (k * Math.PI) / 4 - Math.PI / 2;
          const px = sx + Math.cos(a) * rr;
          const py = sy + Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
    } else if (spec.tip === 'leaf-cluster') {
      for (let i = 0; i < 12; i++) {
        const lx = 18 + i * 13 + (rnd() - 0.5) * 6;
        const ly = h / 2 + (rnd() - 0.5) * 18;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate((rnd() - 0.5) * 2.2);
        ctx.globalAlpha = 0.72 + rnd() * 0.28;
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.quadraticCurveTo(0, -6, 9, 0);
        ctx.quadraticCurveTo(0, 6, -9, 0);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    } else if (spec.tip === 'splatter') {
      for (let i = 0; i < 36; i++) {
        const sx = 16 + rnd() * (w - 32);
        const sy = h / 2 + (rnd() - 0.5) * 30;
        ctx.globalAlpha = 0.45 + rnd() * 0.55;
        ctx.beginPath();
        ctx.arc(sx, sy, 1 + rnd() * 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  const out = c.toDataURL('image/png');
  previewCache.set(key, out);
  return out;
}
