/**
 * Atelier Touch — Clean Dab-Based Brush Engine (v2, Rebuilt from Scratch)
 *
 * A single, predictable, fast rendering pipeline with zero legacy overrides:
 *  - Pull-string rope stabilizer + low-pass tremor filter + cubic Catmull-Rom smoothing
 *  - Unified stamp/dab renderer honoring every BrushShaderParams field honestly
 *  - Exact color preservation (zero hue drift when colorRandomness === 0)
 *  - Sub-pixel high-quality anti-aliasing & world-locked seamless paper tooth
 *  - Full symmetry (vertical, horizontal, quadrant, 8-way mandala)
 *  - Clean Smudge/Bloom/Grain blend engine, scanline flood fill, shapes & predicted tip
 */


import {
  BrushShaderParams,
  BrushStampStyle,
  BrushTipShapeId,
  DEFAULT_BRUSH_SHADER_PARAMS,
  DirtyRect,
  SPenInputSample,
  SPenPressureCurve,
  SymmetryMode,
  ToolSettings,
  VectorPoint,
  VectorStrokeOp,
} from '../types/studio';
import type { SeamlessGrainId } from './brushes';
import { clamp, hexToRgb, rgbToHex } from './color';
import {
  mixKubelkaMunkHex,
  mixKubelkaMunkRgb,
  sampleKubelkaMunkPalette,
} from './kubelkaMunk';
import {
  computeSPenTiltMetrics,
  evaluateSPenPressureCurve,
  normalizeSPenHardwarePressure,
} from './sPenUtils';
import { HISTORY_TILE_SIZE } from './tiledHistory';
import { getGlobalCanvasPaperState } from './paperTexture';
import {
  ActiveStrokeSession,
  BristleReservoir,
  CanvasPigmentSample,
  CatmullRomNode,
  PredictedCanvasPoint,
  StrokeAssistOptions,
  StrokePoint,
  VectorToolType,
  computeRopeScreenPx,
  get2dCtx,
  getSymmetryAngles,
  getSymmetryPoints,
  mapCanvasPaperToGrain,
  mixHexColors,
  smoothstep01,
  smoothstepRange,
} from './brushEngineTypes';
import {
  SCRATCH_CAP,
  drawRadialTip,
  ensureTieredDabScratch,
  getCachedRadialTip,
  getCustomGrainField,
  getGrainField,
  getGrainMaskPattern,
  getMultiColorCustomTip,
  getMultiColorProceduralTip,
  getMultiColorRadialTip,
  getTintedCustomTip,
  getTintedProceduralTip,
  preloadCustomBrushTip,
} from './brushTipCache';

// Re-export submodules for full backwards compatibility
export {
  computeRopeScreenPx,
  getSymmetryPoints,
  mixHexColors,
} from './brushEngineTypes';
export type {
  ActiveStrokeSession,
  BlendSession,
  BristleReservoir,
  CanvasPigmentSample,
  CanvasPigmentSampler,
  CatmullRomNode,
  PredictedCanvasPoint,
  StrokeAssistOptions,
  StrokePoint,
  VectorToolType,
} from './brushEngineTypes';
export { isCustomBrushAssetsReady, preloadCustomBrushTip } from './brushTipCache';
export {
  applyClearWaterReactivation,
  applyWatercolorDiffusion,
} from './watercolorPostProcess';
export {
  applyBlendSegment,
  createBlendSession,
  floodFillLayer,
  getBlendDirtyRect,
  renderBrushFootprint,
  reseedBlendCarry,
} from './blendAndFillEngine';

const tempPigmentSample: CanvasPigmentSample = { r: 0, g: 0, b: 0, wetness: 0 };

/* ─── Custom Stamp Brush Shape Presets (Cached High-Res Procedural Masks) ─── */

export type StampBrushShapePresetId = Exclude<BrushTipShapeId, 'default' | 'custom'>;
export type StampShapeCategory = 'classic' | 'calligraphy' | 'organic' | 'decorative';

export interface StampBrushShapePreset {
  id: StampBrushShapePresetId;
  label: string;
  category: StampShapeCategory;
  desc: string;
  recommendedShader: Partial<BrushShaderParams>;
  recommendedSettings?: Partial<ToolSettings>;
}

export const CUSTOM_STAMP_SHAPE_PRESETS: StampBrushShapePreset[] = [
  {
    id: 'round',
    label: 'Round',
    category: 'classic',
    desc: 'Balanced studio round tip with smooth anti-aliased edge',
    recommendedShader: { tipShape: 'round', roundness: 1, spacing: 0.08, hardness: 0.88, scatter: 0 },
  },
  {
    id: 'chisel',
    label: 'Chisel',
    category: 'calligraphy',
    desc: 'Beveled oblique chisel nib for bold architectural strokes',
    recommendedShader: {
      tipShape: 'chisel',
      roundness: 0.34,
      angle: -34,
      followStrokeAngle: false,
      nibAngleMode: 'fixedAngle',
      spacing: 0.055,
      hardness: 0.94,
    },
    recommendedSettings: { smoothing: 0.65, streamline: 0.58, taper: 0.52, thinness: 0.55 },
  },
  {
    id: 'calligraphyNib',
    label: 'Calligraphy Nib',
    category: 'calligraphy',
    desc: 'Pointed flexible sumi-e & copperplate nib with organic swells',
    recommendedShader: {
      tipShape: 'calligraphyNib',
      roundness: 0.52,
      angle: -28,
      followStrokeAngle: false,
      nibAngleMode: 'fixedAngle',
      spacing: 0.05,
      hardness: 0.95,
      pressureSize: 0.86,
      pressureOpacity: 0.1,
    },
    recommendedSettings: { smoothing: 0.72, streamline: 0.68, taper: 0.86, thinness: 0.74 },
  },
  {
    id: 'flatBrush',
    label: 'Flat Wash',
    category: 'calligraphy',
    desc: 'Wide painterly flat brush head with subtle fibrous tip edges',
    recommendedShader: {
      tipShape: 'flatBrush',
      roundness: 0.42,
      angle: 0,
      followStrokeAngle: true,
      nibAngleMode: 'followStroke',
      spacing: 0.075,
      hardness: 0.82,
    },
    recommendedSettings: { smoothing: 0.45, streamline: 0.3, taper: 0.45 },
  },
  {
    id: 'charcoal',
    label: 'Charcoal',
    category: 'classic',
    desc: 'Fractured willow charcoal chunk with dusty granular perimeter',
    recommendedShader: {
      tipShape: 'charcoal',
      roundness: 0.78,
      spacing: 0.11,
      hardness: 0.74,
      grainDepth: 0.52,
      angleJitter: 0.25,
    },
  },
  {
    id: 'bristle',
    label: 'Bristle',
    category: 'classic',
    desc: 'Split hog & sable bristle tufts for directional painterly texture',
    recommendedShader: {
      tipShape: 'bristle',
      roundness: 0.74,
      followStrokeAngle: true,
      spacing: 0.09,
      hardness: 0.76,
    },
  },
  {
    id: 'cloud',
    label: 'Soft Cloud',
    category: 'organic',
    desc: 'Billowy multi-lobe cumulus puff for soft atmospheric shading',
    recommendedShader: {
      tipShape: 'cloud',
      roundness: 0.92,
      spacing: 0.22,
      hardness: 0.18,
      scatter: 0.14,
      angleJitter: 0.75,
      pressureOpacity: 0.68,
    },
  },
  {
    id: 'spatter',
    label: 'Spatter',
    category: 'organic',
    desc: 'Expressive ink & gouache droplet spray with fine satellite mist',
    recommendedShader: {
      tipShape: 'spatter',
      roundness: 0.92,
      spacing: 0.32,
      hardness: 0.82,
      scatter: 0.38,
      angleJitter: 0.9,
      sizeJitter: 0.34,
    },
  },
  {
    id: 'leaf',
    label: 'Botanical Leaf',
    category: 'organic',
    desc: 'Tapered organic leaf silhouette with subtle central vein cleft',
    recommendedShader: {
      tipShape: 'leaf',
      roundness: 0.95,
      followStrokeAngle: true,
      spacing: 0.44,
      hardness: 0.9,
      scatter: 0.26,
      angleJitter: 0.32,
      sizeJitter: 0.28,
    },
  },
  {
    id: 'sakuraPetal',
    label: 'Blossom Petal',
    category: 'organic',
    desc: 'Delicate notched floral petal with translucent soft gradient',
    recommendedShader: {
      tipShape: 'sakuraPetal',
      roundness: 0.95,
      followStrokeAngle: true,
      spacing: 0.52,
      hardness: 0.86,
      scatter: 0.38,
      angleJitter: 0.72,
      sizeJitter: 0.3,
      opacityJitter: 0.2,
    },
  },
  {
    id: 'foliageCluster',
    label: 'Foliage Canopy',
    category: 'organic',
    desc: '5-leaf clustered canopy stamp for instant lush trees & bushes',
    recommendedShader: {
      tipShape: 'foliageCluster',
      roundness: 0.96,
      spacing: 0.34,
      hardness: 0.88,
      scatter: 0.28,
      angleJitter: 0.85,
      sizeJitter: 0.32,
    },
  },
  {
    id: 'diamond',
    label: 'Diamond Lozenge',
    category: 'decorative',
    desc: 'Crisp geometric diamond nib for ornamental lettering & accents',
    recommendedShader: {
      tipShape: 'diamond',
      roundness: 0.85,
      angle: 0,
      followStrokeAngle: true,
      spacing: 0.28,
      hardness: 0.96,
    },
  },
  {
    id: 'starburst',
    label: 'Starburst Spark',
    category: 'decorative',
    desc: 'Luminous 4-point celestial sparkle with fine diagonal flare rays',
    recommendedShader: {
      tipShape: 'starburst',
      roundness: 1,
      spacing: 0.62,
      hardness: 0.85,
      scatter: 0.45,
      angleJitter: 0.4,
      sizeJitter: 0.48,
      opacityJitter: 0.22,
    },
  },
  {
    id: 'crosshatch',
    label: 'Etch Hatch',
    category: 'decorative',
    desc: 'Parallel copperplate engraving lines for instant vintage shading',
    recommendedShader: {
      tipShape: 'crosshatch',
      roundness: 0.95,
      angle: -35,
      followStrokeAngle: false,
      nibAngleMode: 'fixedAngle',
      spacing: 0.24,
      hardness: 0.92,
      angleJitter: 0.04,
    },
  },
  {
    id: 'halftoneDot',
    label: 'Halftone Rosette',
    category: 'decorative',
    desc: 'Staggered manga & printmaking halftone dot cluster stamp',
    recommendedShader: {
      tipShape: 'halftoneDot',
      roundness: 1,
      spacing: 0.38,
      hardness: 0.96,
      angleJitter: 0.12,
    },
  },
];

const STAMP_SHAPE_ID_SET = new Set<string>(CUSTOM_STAMP_SHAPE_PRESETS.map((p) => p.id));

export function isCustomStampShapeId(shapeId?: BrushTipShapeId): shapeId is StampBrushShapePresetId {
  return Boolean(shapeId && STAMP_SHAPE_ID_SET.has(shapeId));
}

const stampMaskCache = new Map<string, HTMLCanvasElement>();
const stampTintedCache = new Map<string, HTMLCanvasElement>();
const stampPreviewUrlCache = new Map<StampBrushShapePresetId, string>();

function stampDetRand(seed: { v: number }): number {
  let x = seed.v | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  seed.v = x;
  return (x >>> 0) / 4294967296;
}

function buildStampShapeMask(
  shapeId: StampBrushShapePresetId,
  hardness: number,
  size = 256
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const hBucket = Math.round(clamp(hardness, 0, 1) * 10);
  const key = `mask:${shapeId}:${size}:${hBucket}`;
  const existing = stampMaskCache.get(key);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = get2dCtx(c, false);
  if (!ctx) return null;

  const half = size * 0.5;
  const r = size * 0.44;
  const h = hBucket / 10;
  const rng = { v: 1337 + shapeId.charCodeAt(0) * 97 + shapeId.length * 409 };

  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.translate(half, half);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#FFFFFF';

  switch (shapeId) {
    case 'round': {
      drawRadialTip(ctx, r, h, { r: 255, g: 255, b: 255 });
      break;
    }

    case 'chisel': {
      const rw = r * 0.96;
      const rh = r * 0.68;
      const skew = r * 0.22;
      const corner = Math.max(2, r * (0.08 + (1 - h) * 0.16));
      ctx.beginPath();
      ctx.moveTo(-rw + skew, -rh);
      ctx.lineTo(rw + skew, -rh);
      ctx.quadraticCurveTo(rw + skew + corner * 0.4, 0, rw - skew, rh);
      ctx.lineTo(-rw - skew, rh);
      ctx.quadraticCurveTo(-rw - skew - corner * 0.4, 0, -rw + skew, -rh);
      ctx.closePath();
      if (h < 0.85) {
        ctx.shadowColor = 'rgba(255,255,255,0.92)';
        ctx.shadowBlur = Math.max(1, (1 - h) * size * 0.08);
      }
      ctx.fill();
      break;
    }

    case 'calligraphyNib': {
      // Pointed flexible calligraphic diamond-ellipse nib with graceful tapered tips
      const rx = r * 0.98;
      const ry = r * 0.62;
      ctx.beginPath();
      ctx.moveTo(-rx, 0);
      ctx.bezierCurveTo(-rx * 0.58, -ry * 1.06, rx * 0.52, -ry * 0.98, rx, 0);
      ctx.bezierCurveTo(rx * 0.52, ry * 0.98, -rx * 0.58, ry * 1.06, -rx, 0);
      ctx.closePath();
      const grad = ctx.createRadialGradient(0, 0, r * (0.28 + h * 0.42), 0, 0, rx);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.84, `rgba(255,255,255,${(0.82 + h * 0.18).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0.08)');
      ctx.fillStyle = grad;
      ctx.fill();
      break;
    }

    case 'flatBrush': {
      const rw = r * 0.94;
      const rh = r * 0.56;
      const bands = 22;
      for (let i = 0; i < bands; i++) {
        const u = (i / (bands - 1)) * 2 - 1;
        const bx = u * rw * 0.94 + (stampDetRand(rng) - 0.5) * (rw * 0.035);
        const bw = (rw * 1.46) / bands;
        const bh = rh * (0.76 + stampDetRand(rng) * 0.30);
        const alpha = 0.34 + stampDetRand(rng) * 0.64;
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.roundRect(bx - bw * 0.5, -bh, bw, bh * 2, bw * 0.38);
        ctx.fill();
      }
      break;
    }

    case 'charcoal': {
      // Crushed organic charcoal core + carved raw pores + fractured granules around perimeter
      const lobes = 24;
      for (let i = 0; i < lobes; i++) {
        const ang = (i / lobes) * Math.PI * 2 + (stampDetRand(rng) - 0.5) * 0.38;
        const dist = Math.pow(stampDetRand(rng), 0.72) * r * 0.66;
        const lr = r * (0.11 + stampDetRand(rng) * 0.21);
        const lx = Math.cos(ang) * dist;
        const ly = Math.sin(ang) * dist * 0.82;
        const a = 0.22 + (1 - dist / (r * 0.76)) * 0.74;
        ctx.fillStyle = `rgba(255,255,255,${clamp(a, 0.12, 0.96).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(lx, ly, lr, lr * (0.48 + stampDetRand(rng) * 0.52), stampDetRand(rng) * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Carve raw paper-tooth pores right into the charcoal core
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 20; i++) {
        const ang = stampDetRand(rng) * Math.PI * 2;
        const dist = Math.sqrt(stampDetRand(rng)) * r * 0.64;
        const pr = r * (0.04 + stampDetRand(rng) * 0.08);
        ctx.fillStyle = `rgba(0,0,0,${(0.42 + stampDetRand(rng) * 0.45).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist * 0.84, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      // Dusty charcoal micro-flecks
      for (let i = 0; i < 48; i++) {
        const ang = stampDetRand(rng) * Math.PI * 2;
        const dist = (0.34 + stampDetRand(rng) * 0.66) * r;
        const dr = r * (0.02 + stampDetRand(rng) * 0.048);
        ctx.fillStyle = `rgba(255,255,255,${(0.24 + stampDetRand(rng) * 0.64).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist * 0.86, dr, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'bristle': {
      // Multi-tuft natural hog-bristle cluster with distinct individual hairs & clean gaps
      const hairs = 42;
      for (let i = 0; i < hairs; i++) {
        const ang = stampDetRand(rng) * Math.PI * 2;
        const rad = Math.sqrt(stampDetRand(rng)) * r * 0.86;
        const hx = Math.cos(ang) * rad;
        const hy = Math.sin(ang) * rad * 0.76;
        const hr = r * (0.042 + (1 - rad / r) * 0.068 + stampDetRand(rng) * 0.036);
        const alpha = clamp(0.38 + (1 - rad / r) * 0.58, 0.24, 0.98);
        const g = ctx.createRadialGradient(hx, hy, hr * 0.22, hx, hy, hr);
        g.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(3)})`);
        g.addColorStop(0.68, `rgba(255,255,255,${(alpha * 0.72).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(hx, hy, hr, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'cloud': {
      // Billowy soft overlapping cumulus puffs
      const puffs = [
        { x: 0, y: 0.04, rad: 0.52, a: 0.82 },
        { x: -0.34, y: 0.1, rad: 0.42, a: 0.72 },
        { x: 0.34, y: 0.12, rad: 0.4, a: 0.7 },
        { x: -0.16, y: -0.24, rad: 0.42, a: 0.76 },
        { x: 0.2, y: -0.2, rad: 0.38, a: 0.72 },
        { x: 0.02, y: 0.28, rad: 0.36, a: 0.6 },
      ];
      for (const p of puffs) {
        const px = p.x * r;
        const py = p.y * r;
        const pr = p.rad * r;
        const g = ctx.createRadialGradient(px, py, pr * 0.08, px, py, pr);
        g.addColorStop(0, `rgba(255,255,255,${p.a})`);
        g.addColorStop(0.55, `rgba(255,255,255,${(p.a * 0.48).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'spatter': {
      // Primary irregular ink blot + radiating satellite droplets
      for (let i = 0; i < 18; i++) {
        const ang = stampDetRand(rng) * Math.PI * 2;
        const dist = Math.pow(stampDetRand(rng), 1.3) * r * 0.96;
        const isCore = i < 4;
        const dr = isCore
          ? r * (0.18 + stampDetRand(rng) * 0.16)
          : r * (0.03 + stampDetRand(rng) * 0.11 * (1 - dist / (r * 1.15)));
        const dx = Math.cos(ang) * (isCore ? dist * 0.28 : dist);
        const dy = Math.sin(ang) * (isCore ? dist * 0.28 : dist);
        const stretch = isCore ? 1.15 : 1 + stampDetRand(rng) * 0.55;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(ang);
        ctx.fillStyle = `rgba(255,255,255,${(isCore ? 0.95 : 0.65 + stampDetRand(rng) * 0.35).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, dr * stretch, dr, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case 'diamond': {
      const rx = r * 0.95;
      const ry = r * 0.68;
      ctx.beginPath();
      ctx.moveTo(0, -ry);
      ctx.lineTo(rx, 0);
      ctx.lineTo(0, ry);
      ctx.lineTo(-rx, 0);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'starburst': {
      // 4-point luminous star flare + subtle 45-deg cross-rays + soft center halo
      const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.52);
      halo.addColorStop(0, 'rgba(255,255,255,0.95)');
      halo.addColorStop(0.42, 'rgba(255,255,255,0.45)');
      halo.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.fill();

      const drawSpike = (outer: number, inner: number, rot: number, alpha: number) => {
        ctx.save();
        ctx.rotate(rot);
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          const rad = i % 2 === 0 ? outer : inner;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawSpike(r * 0.98, r * 0.14, 0, 1);
      drawSpike(r * 0.56, r * 0.1, Math.PI / 4, 0.72);
      break;
    }

    case 'leaf': {
      // Pointed botanical leaf with subtle central vein groove
      ctx.beginPath();
      ctx.moveTo(-r * 0.95, 0);
      ctx.bezierCurveTo(-r * 0.42, -r * 0.74, r * 0.36, -r * 0.62, r * 0.96, 0);
      ctx.bezierCurveTo(r * 0.36, r * 0.62, -r * 0.42, r * 0.74, -r * 0.95, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.fill();

      // Delicate translucent midrib cutout for botanical relief
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(255,255,255,0.34)';
      ctx.lineWidth = Math.max(1.8, size * 0.015);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.82, 0);
      ctx.quadraticCurveTo(0, -r * 0.04, r * 0.76, 0);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'sakuraPetal': {
      // Soft heart-notched cherry blossom petal with translucent inner gradient
      const g = ctx.createLinearGradient(0, r * 0.85, 0, -r * 0.9);
      g.addColorStop(0, 'rgba(255,255,255,0.58)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.95)');
      g.addColorStop(1, 'rgba(255,255,255,0.88)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.86);
      ctx.bezierCurveTo(-r * 0.78, r * 0.35, -r * 0.82, -r * 0.56, -r * 0.24, -r * 0.88);
      ctx.quadraticCurveTo(-r * 0.07, -r * 0.9, 0, -r * 0.66);
      ctx.quadraticCurveTo(r * 0.07, -r * 0.9, r * 0.24, -r * 0.88);
      ctx.bezierCurveTo(r * 0.82, -r * 0.56, r * 0.78, r * 0.35, 0, r * 0.86);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'foliageCluster': {
      // 5 overlapping organic leaves forming a lush botanical canopy cluster
      const leaves = [
        { x: -0.34, y: -0.22, a: -0.65, sx: 0.46, sy: 0.26, op: 0.86 },
        { x: 0.32, y: -0.26, a: 0.55, sx: 0.44, sy: 0.25, op: 0.82 },
        { x: -0.36, y: 0.26, a: -2.4, sx: 0.42, sy: 0.24, op: 0.78 },
        { x: 0.34, y: 0.24, a: 2.3, sx: 0.45, sy: 0.25, op: 0.84 },
        { x: 0.0, y: 0.0, a: -0.15, sx: 0.5, sy: 0.28, op: 0.96 },
      ];
      for (const lf of leaves) {
        ctx.save();
        ctx.translate(lf.x * r, lf.y * r);
        ctx.rotate(lf.a);
        ctx.fillStyle = `rgba(255,255,255,${lf.op})`;
        ctx.beginPath();
        const lx = lf.sx * r;
        const ly = lf.sy * r;
        ctx.moveTo(-lx, 0);
        ctx.bezierCurveTo(-lx * 0.4, -ly * 1.15, lx * 0.4, -ly * 1.15, lx, 0);
        ctx.bezierCurveTo(lx * 0.4, ly * 1.15, -lx * 0.4, ly * 1.15, -lx, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case 'crosshatch': {
      // 6 parallel tapered copperplate engraving strokes
      const lines = 6;
      const span = r * 1.48;
      for (let i = 0; i < lines; i++) {
        const u = lines > 1 ? (i / (lines - 1)) * 2 - 1 : 0;
        const yOff = u * span * 0.5;
        const len = r * (0.94 - Math.abs(u) * 0.24);
        const thick = r * (0.048 + (1 - Math.abs(u)) * 0.022);
        ctx.fillStyle = `rgba(255,255,255,${(0.78 + (1 - Math.abs(u)) * 0.22).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(-len, yOff);
        ctx.quadraticCurveTo(0, yOff - thick, len, yOff);
        ctx.quadraticCurveTo(0, yOff + thick, -len, yOff);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'halftoneDot': {
      // Staggered 7-dot screenprint rosette
      const dotR = r * 0.23;
      const ringDist = r * 0.58;
      ctx.fillStyle = 'rgba(255,255,255,0.98)';
      ctx.beginPath();
      ctx.arc(0, 0, dotR * 1.08, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * ringDist, Math.sin(a) * ringDist, dotR * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  ctx.restore();

  if (stampMaskCache.size >= 96) {
    const oldest = stampMaskCache.keys().next().value;
    if (oldest !== undefined) stampMaskCache.delete(oldest);
  }
  stampMaskCache.set(key, c);
  return c;
}

export function getStampBrushShapeCanvas(
  shapeId: StampBrushShapePresetId,
  hex: string,
  hardness = 0.85
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const hBucket = Math.round(clamp(hardness, 0, 1) * 10);
  const key = `st:${shapeId}:${hBucket}:${hex}`;
  const cached = stampTintedCache.get(key);
  if (cached) {
    stampTintedCache.delete(key);
    stampTintedCache.set(key, cached);
    return cached;
  }
  const mask = buildStampShapeMask(shapeId, hardness, 256);
  if (!mask) return null;
  const c = document.createElement('canvas');
  c.width = mask.width;
  c.height = mask.height;
  const ctx = get2dCtx(c, false);
  if (!ctx) return null;
  ctx.drawImage(mask, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-over';
  if (stampTintedCache.size >= 128) {
    const oldest = stampTintedCache.keys().next().value;
    if (oldest !== undefined) stampTintedCache.delete(oldest);
  }
  stampTintedCache.set(key, c);
  return c;
}

export function getMultiColorStampShapeCanvas(
  shapeId: StampBrushShapePresetId,
  colors: string[],
  banded: boolean,
  hardness = 0.85
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || colors.length < 2) return null;
  const hBucket = Math.round(clamp(hardness, 0, 1) * 10);
  const key = `st-mc:${shapeId}:${hBucket}:${banded ? 'b' : 'g'}:${colors.join(',')}`;
  const cached = stampTintedCache.get(key);
  if (cached) {
    stampTintedCache.delete(key);
    stampTintedCache.set(key, cached);
    return cached;
  }
  const mask = buildStampShapeMask(shapeId, hardness, 256);
  if (!mask) return null;
  const c = document.createElement('canvas');
  c.width = mask.width;
  c.height = mask.height;
  const ctx = get2dCtx(c, false);
  if (!ctx) return null;
  ctx.drawImage(mask, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  const grad = ctx.createLinearGradient(0, 0, 0, c.height);
  const n = colors.length;
  if (banded) {
    for (let i = 0; i < n; i++) {
      const s = i / n;
      const e = (i + 1) / n;
      const pad = Math.min(0.015, 0.25 / n);
      grad.addColorStop(clamp(s + (i === 0 ? 0 : pad), 0, 1), colors[i]);
      grad.addColorStop(clamp(e - (i === n - 1 ? 0 : pad), 0, 1), colors[i]);
    }
  } else {
    for (let i = 0; i < n; i++) {
      grad.addColorStop(n === 1 ? 0 : i / (n - 1), colors[i]);
    }
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-over';
  if (stampTintedCache.size >= 128) {
    const oldest = stampTintedCache.keys().next().value;
    if (oldest !== undefined) stampTintedCache.delete(oldest);
  }
  stampTintedCache.set(key, c);
  return c;
}

export function getStampBrushShapePreviewDataUrl(shapeId: StampBrushShapePresetId): string {
  const cached = stampPreviewUrlCache.get(shapeId);
  if (cached) return cached;
  const mask = buildStampShapeMask(shapeId, 0.85, 96);
  if (!mask) return '';
  const url = mask.toDataURL('image/png');
  stampPreviewUrlCache.set(shapeId, url);
  return url;
}

/* ─── Calligraphic Tapering Physics & Centripetal Catmull-Rom Smoothing Helpers ─── */

/**
 * Organic calligraphic pressure transfer curve:
 * honors brush pressureCurveGamma and session.thinness so light upstrokes stay hair-thin
 * while moderate-to-firm downstrokes bloom smoothly without harsh steps.
 */
function applyCalligraphicPressureCurve(
  pressure: number,
  gamma: number,
  thinness: number
): number {
  const baseP = clamp(Math.pow(clamp(pressure, 0.01, 1), clamp(gamma, 0.3, 3)), 0.01, 1);
  if (thinness <= 0.02) return baseP;
  // Blend toward an expressive concave-up calligraphic nib curve + smooth S-curve swell
  const nibExp = 1 + clamp(thinness, 0, 1) * 0.82;
  const shaped = Math.pow(baseP, nibExp);
  const sSwell = shaped * shaped * (3 - 2 * shaped);
  const blend = clamp(thinness * 0.65, 0, 0.65);
  return clamp(baseP * (1 - blend) + (shaped * 0.65 + sSwell * 0.35) * blend, 0.01, 1);
}

/**
 * Entry taper physics: ramps stroke width & seating opacity smoothly from a fine nib tip
 * over a size-and-taper calibrated lead-in distance when entryDwell is inactive.
 */
function computeEntryTaperEnvelope(
  session: ActiveStrokeSession,
  distance: number
): { radiusScale: number; alphaScale: number } {
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  if (session.taper <= 0.02 || (sp.entryDwell ?? 0) > 0.05) {
    return { radiusScale: 1, alphaScale: 1 };
  }
  const entrySpan = clamp(session.size * (1.2 + session.taper * 2.65), 6, 96);
  if (distance >= entrySpan) {
    return { radiusScale: 1, alphaScale: 1 };
  }
  const u = clamp(distance / entrySpan, 0, 1);
  // Organic cubic ease-out swell: brisk opening from hairline into rich stroke body
  const ease = Math.pow(smoothstep01(u), 0.78);
  const minTip = clamp(1 - session.taper * (0.76 + session.thinness * 0.16), 0.08, 1);
  const radiusScale = minTip + (1 - minTip) * ease;
  const alphaScale = 0.74 + 0.26 * smoothstep01(u * 2.1);
  return { radiusScale, alphaScale };
}

/**
 * Monotone cubic Hermite pressure interpolation between two stroke samples,
 * preventing angular width kinks and avoiding pressure overshoot on sharp transitions.
 */
function interpolateCalligraphicPressure(
  pPrev: number,
  pStart: number,
  pEnd: number,
  t: number
): number {
  const d0 = pStart - pPrev;
  const d1 = pEnd - pStart;
  // Fritsch-Carlson monotonicity guard: zero slope at local extrema to prevent overshoot
  const m0 = d0 * d1 > 0 ? (2 * d0 * d1) / (d0 + d1) : 0;
  const m1 = d1;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  const lo = Math.min(pStart, pEnd);
  const hi = Math.max(pStart, pEnd);
  return clamp(h00 * pStart + h10 * m0 + h01 * pEnd + h11 * m1, lo, hi);
}

/**
 * Centripetal Catmull-Rom cubic spline evaluator (alpha = 0.5) with analytical tangent.
 * Mathematically guaranteed to never form loops or cusps on tight calligraphic flourishes.
 */
function evaluateCentripetalCatmullRom(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  p3x: number,
  p3y: number,
  u: number
): { x: number; y: number; tx: number; ty: number } {
  const d01 = Math.max(1e-3, Math.sqrt(Math.hypot(p1x - p0x, p1y - p0y)));
  const d12 = Math.max(1e-3, Math.sqrt(Math.hypot(p2x - p1x, p2y - p1y)));
  const d23 = Math.max(1e-3, Math.sqrt(Math.hypot(p3x - p2x, p3y - p2y)));

  const t0 = 0;
  const t1 = t0 + d01;
  const t2 = t1 + d12;
  const t3 = t2 + d23;
  const t = t1 + clamp(u, 0, 1) * d12;

  const inv10 = 1 / Math.max(1e-4, t1 - t0);
  const inv21 = 1 / Math.max(1e-4, t2 - t1);
  const inv32 = 1 / Math.max(1e-4, t3 - t2);
  const inv20 = 1 / Math.max(1e-4, t2 - t0);
  const inv31 = 1 / Math.max(1e-4, t3 - t1);

  const a1x = ((t1 - t) * p0x + (t - t0) * p1x) * inv10;
  const a1y = ((t1 - t) * p0y + (t - t0) * p1y) * inv10;
  const a2x = ((t2 - t) * p1x + (t - t1) * p2x) * inv21;
  const a2y = ((t2 - t) * p1y + (t - t1) * p2y) * inv21;
  const a3x = ((t3 - t) * p2x + (t - t2) * p3x) * inv32;
  const a3y = ((t3 - t) * p2y + (t - t2) * p3y) * inv32;

  const b1x = ((t2 - t) * a1x + (t - t0) * a2x) * inv20;
  const b1y = ((t2 - t) * a1y + (t - t0) * a2y) * inv20;
  const b2x = ((t3 - t) * a2x + (t - t1) * a3x) * inv31;
  const b2y = ((t3 - t) * a2y + (t - t1) * a3y) * inv31;

  const cx = ((t2 - t) * b1x + (t - t1) * b2x) * inv21;
  const cy = ((t2 - t) * b1y + (t - t1) * b2y) * inv21;

  // Analytical derivative dC/dt for silky tangent alignment
  const da1x = (p1x - p0x) * inv10;
  const da1y = (p1y - p0y) * inv10;
  const da2x = (p2x - p1x) * inv21;
  const da2y = (p2y - p1y) * inv21;
  const da3x = (p3x - p2x) * inv32;
  const da3y = (p3y - p2y) * inv32;

  const db1x = ((a2x - a1x) + (t2 - t) * da1x + (t - t0) * da2x) * inv20;
  const db1y = ((a2y - a1y) + (t2 - t) * da1y + (t - t0) * da2y) * inv20;
  const db2x = ((a3x - a2x) + (t3 - t) * da2x + (t - t1) * da3x) * inv31;
  const db2y = ((a3y - a2y) + (t3 - t) * da2y + (t - t1) * da3y) * inv31;

  const tx = ((b2x - b1x) + (t2 - t) * db1x + (t - t1) * db2x) * inv21;
  const ty = ((b2y - b1y) + (t2 - t) * db1y + (t - t1) * db2y) * inv21;

  return { x: cx, y: cy, tx, ty };
}

function nextRand(session: ActiveStrokeSession): number {
  let x = session.rngState | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  session.rngState = x;
  return (x >>> 0) / 4294967296;
}

function expandBoundsForPoint(
  session: ActiveStrokeSession,
  x: number,
  y: number,
  radius: number
): void {
  const pad = Math.ceil(radius + 6);
  const cx0 = Math.max(0, Math.floor(x - pad));
  const cy0 = Math.max(0, Math.floor(y - pad));
  const cx1 = Math.min(session.canvasWidth, Math.ceil(x + pad));
  const cy1 = Math.min(session.canvasHeight, Math.ceil(y + pad));
  if (cx1 <= cx0 || cy1 <= cy0) return;

  if (cx0 < session.minX) session.minX = cx0;
  if (cy0 < session.minY) session.minY = cy0;
  if (cx1 > session.maxX) session.maxX = cx1;
  if (cy1 > session.maxY) session.maxY = cy1;
  if (cx0 < session.frameMinX) session.frameMinX = cx0;
  if (cy0 < session.frameMinY) session.frameMinY = cy0;
  if (cx1 > session.frameMaxX) session.frameMaxX = cx1;
  if (cy1 > session.frameMaxY) session.frameMaxY = cy1;

  const cols = session.tileCols;
  const rows = session.tileRows;
  const tx0 = Math.max(0, Math.floor(cx0 / HISTORY_TILE_SIZE));
  const tx1 = Math.min(cols - 1, Math.floor((cx1 - 1) / HISTORY_TILE_SIZE));
  const ty0 = Math.max(0, Math.floor(cy0 / HISTORY_TILE_SIZE));
  const ty1 = Math.min(rows - 1, Math.floor((cy1 - 1) / HISTORY_TILE_SIZE));
  for (let ty = ty0; ty <= ty1; ty++) {
    const rowOff = ty * cols;
    for (let tx = tx0; tx <= tx1; tx++) {
      session.dirtyTileMask[rowOff + tx] = 1;
    }
  }
}

export function getStrokeDirtyRect(
  session: ActiveStrokeSession,
  canvasWidth: number,
  canvasHeight: number
): DirtyRect | null {
  const x = clamp(Math.floor(session.minX), 0, canvasWidth);
  const y = clamp(Math.floor(session.minY), 0, canvasHeight);
  const maxX = clamp(Math.ceil(session.maxX), 0, canvasWidth);
  const maxY = clamp(Math.ceil(session.maxY), 0, canvasHeight);
  const w = maxX - x;
  const h = maxY - y;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

export function consumeStrokeFrameDirtyRect(
  session: ActiveStrokeSession,
  canvasWidth: number,
  canvasHeight: number
): DirtyRect | null {
  if (
    !Number.isFinite(session.frameMinX) ||
    !Number.isFinite(session.frameMinY) ||
    !Number.isFinite(session.frameMaxX) ||
    !Number.isFinite(session.frameMaxY)
  ) {
    return null;
  }
  const x = clamp(Math.floor(session.frameMinX), 0, canvasWidth);
  const y = clamp(Math.floor(session.frameMinY), 0, canvasHeight);
  const maxX = clamp(Math.ceil(session.frameMaxX), 0, canvasWidth);
  const maxY = clamp(Math.ceil(session.frameMaxY), 0, canvasHeight);
  session.frameMinX = Infinity;
  session.frameMinY = Infinity;
  session.frameMaxX = -Infinity;
  session.frameMaxY = -Infinity;
  const w = maxX - x;
  const h = maxY - y;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

/* ─── Stroke Session Creation ─── */

function mapInputPressure(
  rawPressure: number,
  pointerType: string,
  sPenEnabled: boolean,
  curve: SPenPressureCurve
): number {
  if (pointerType === 'pen') {
    if (!sPenEnabled) return 0.9;
    const hw = normalizeSPenHardwarePressure(rawPressure);
    return clamp(evaluateSPenPressureCurve(hw, curve), 0.02, 1);
  }
  if (Number.isFinite(rawPressure) && rawPressure > 0.001 && Math.abs(rawPressure - 0.5) > 0.02) {
    return clamp(rawPressure, 0.05, 1);
  }
  return 0.85;
}

export function createStrokeSession(
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  x: number,
  y: number,
  rawPressure: number,
  pointerType: string,
  timestamp: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed?: number,
  accessibilityAssist?: StrokeAssistOptions
): ActiveStrokeSession {
  const sPen = accessibilityAssist?.sPen;
  const sPenPressureEnabled = sPen?.pressureEnabled ?? true;
  const sPenPressureOpacity = clamp(sPen?.pressureOpacity ?? 0.5, 0, 1);
  const sPenPressureCurve: SPenPressureCurve = sPen?.pressureCurve ?? {
    x1: 0.25,
    y1: 0.25,
    x2: 0.75,
    y2: 0.75,
  };
  const sPenTiltEnabled = sPen?.tiltEnabled ?? true;
  const sPenTiltStrength = clamp(sPen?.tiltStrength ?? 0.6, 0, 1);
  const sPenAzimuthEnabled = sPen?.azimuthEnabled ?? true;

  const globalStab = clamp(accessibilityAssist?.globalStabilization ?? 0, 0, 1);
  const motionFiltering = clamp(accessibilityAssist?.globalMotionFiltering ?? 0, 0, 1);
  const baseStreamline = clamp(settings.streamline ?? 0.15, 0, 1);
  const streamline = clamp(Math.max(baseStreamline, globalStab * 0.92 + baseStreamline * 0.2), 0, 1);
  const ropeStabilization = clamp(settings.ropeStabilization ?? 0, 0, 1);
  const ropeScreenPx = computeRopeScreenPx(ropeStabilization);
  const vpScale = Math.max(0.08, accessibilityAssist?.viewportScale ?? 1);
  const ropeRadius = ropeScreenPx > 0 ? ropeScreenPx / vpScale : 0;
  const smoothing = clamp(Math.max(settings.smoothing ?? 0.25, motionFiltering * 0.85), 0, 1);

  const initTilt =
    pointerType === 'pen' && sPen?.initialSample
      ? computeSPenTiltMetrics(sPen.initialSample.tiltX, sPen.initialSample.tiltY)
      : { tiltDeg: 0, tiltMag: 0, azimuthRad: 0 };

  const initialPressure =
    pointerType === 'pen' && sPenPressureEnabled && (!Number.isFinite(rawPressure) || rawPressure <= 0)
      ? 0.24
      : mapInputPressure(rawPressure, pointerType, sPenPressureEnabled, sPenPressureCurve);

  const seed =
    typeof fixedSeed === 'number' && Number.isFinite(fixedSeed)
      ? fixedSeed >>> 0 || 1
      : (((Math.floor(x * 73) ^ Math.floor(y * 197) ^ Math.floor(timestamp)) >>> 0) || 1);

  const shaderParams: BrushShaderParams = settings.shaderParams
    ? { ...DEFAULT_BRUSH_SHADER_PARAMS, ...settings.shaderParams }
    : { ...DEFAULT_BRUSH_SHADER_PARAMS, enabled: false };

  const tileCols = Math.max(1, Math.ceil(canvasWidth / HISTORY_TILE_SIZE));
  const tileRows = Math.max(1, Math.ceil(canvasHeight / HISTORY_TILE_SIZE));
  const rngSeed = seed;

  const session: ActiveStrokeSession = {
    tool,
    stampStyle: settings.stampStyle ?? 'classic',
    brushFlavor: settings.brushFlavor,
    eraserStyle: settings.eraserStyle ?? 'hard',
    color,
    activeColor: color,
    size: clamp(settings.size ?? 8, 0.5, 1024),
    opacity: clamp(settings.opacity ?? 1, 0.01, 1),
    taper: clamp(settings.taper ?? 0, 0, 1),
    thinness: clamp(settings.thinness ?? 0, 0, 1),
    streamline,
    ropeStabilization,
    stabilizerMode: settings.stabilizerMode ?? 'constant',
    ropeScreenPx,
    ropeRadius,
    ropeX: x,
    ropeY: y,
    ropeRawX: x,
    ropeRawY: y,
    ropePulled: false,
    smoothing,
    motionFiltering,
    motionWindow: [{ x, y }],
    nozzleSpread: clamp(settings.nozzleSpread ?? 0.55, 0.1, 1),
    nozzleMode: settings.nozzleMode ?? 'cone',
    scatterRandomness: clamp(settings.scatterRandomness ?? 0, 0, 1),
    colorRandomness: clamp(settings.colorRandomness ?? 0, 0, 1),
    bristleSpread: clamp(settings.bristleSpread ?? 0, 0, 1),
    wetness: clamp(settings.wetness ?? 0, 0, 1),
    granulationDensity: clamp(settings.granulationDensity ?? 0.45, 0, 1),
    wetEdgeBleedRadius: clamp(settings.wetEdgeBleedRadius ?? 0.42, 0, 1),
    mixSpeed: clamp(settings.mixSpeed ?? 0, 0, 1),
    mixDryPaint: Boolean(settings.mixDryPaint),
    pigmentMixing: Boolean(settings.pigmentMixing),
    multiColorEnabled: Boolean(settings.multiColorEnabled),
    multiColorMode: settings.multiColorMode ?? 'gradient',
    multiColorOrientation: settings.multiColorOrientation ?? 'horizontal',
    multiColors: Array.isArray(settings.multiColors) && settings.multiColors.length >= 2
      ? [...settings.multiColors]
      : [color, color],
    stampIndex: 0,
    symmetry,
    canvasWidth,
    canvasHeight,
    viewportScale: vpScale,
    pointerType,
    lastPoint: { x, y, pressure: initialPressure, timestamp },
    lastMid: { x, y },
    lastRaw: { x, y },
    lastVelocity: { vx: 0, vy: 0 },
    lastAngle: 0,
    smoothedVelocity: 0,
    smoothedPressure: initialPressure,
    totalDistance: 0,
    catmullRing: [
      { x, y, pressure: initialPressure, tiltMag: initTilt.tiltMag, velocity: 0 },
    ],
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    frameMinX: Infinity,
    frameMinY: Infinity,
    frameMaxX: -Infinity,
    frameMaxY: -Infinity,
    tileCols,
    tileRows,
    dirtyTileMask: new Uint8Array(tileCols * tileRows),
    initialSeed: rngSeed,
    rngState: rngSeed,
    recordedPoints: [
      {
        x,
        y,
        p: initialPressure,
        t: timestamp,
        tiltMag: initTilt.tiltMag,
      },
    ],
    sPenPressureEnabled,
    sPenPressureOpacity,
    sPenPressureCurve,
    sPenTiltEnabled,
    sPenTiltStrength,
    sPenAzimuthEnabled,
    rightHanded: accessibilityAssist?.rightHanded ?? true,
    smoothedTiltMag: initTilt.tiltMag,
    tiltAzimuthRad: initTilt.azimuthRad,
    barrelTwistRad:
      pointerType === 'pen' && sPen?.initialSample?.twist
        ? (sPen.initialSample.twist * Math.PI) / 180
        : 0,
    nextGeoDist: 0,
    geoNodeCount: 0,
    lastGeoAnchors: null,
    nextStampDist: 0,
    strokeStampCount: 0,
    patternPlacement: settings.patternPlacement ?? 'follow',
    patternScale: clamp(settings.patternScale ?? 1, 0.2, 4),
    patternAngleRad: ((settings.patternAngle ?? 0) * Math.PI) / 180,
    shaderParams,
    grainOffsetX: ((rngSeed % 1000) / 1000),
    grainOffsetY: (((rngSeed >>> 10) % 1000) / 1000),
    nextDualDist: 0,
    patternOrigin: { x, y },
    patternAngleLocked: false,
    patternLockedAngleRad: 0,
    geoPatternHasPainted: false,
    flowSmoothedAngle: null,
    lastFlowEdges: null,
    clearWaterMode: Boolean(shaderParams.clearWaterMode),
    waterLiftMode: Boolean(shaderParams.waterLiftMode),
  };

  session.smoothInkActive = isSmoothInkStroke(session);

  if (shaderParams.tipImageDataUrl) {
    preloadCustomBrushTip(shaderParams.tipImageDataUrl);
  }
  return session;
}

/* ─── Analytical Sub-Pixel Anti-Aliased Smooth Ink Renderer (Fineliners & Clean Ink Pens) ─── */

function isSmoothInkStroke(session: ActiveStrokeSession): boolean {
  if (
    session.tool === 'eraser' ||
    session.tool === 'water' ||
    session.tool === 'oil' ||
    session.clearWaterMode ||
    session.waterLiftMode ||
    session.multiColorEnabled
  ) {
    return false;
  }
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  if (sp.dualBrushEnabled && (sp.dualTipId || sp.dualTipImageDataUrl)) return false;
  if (sp.tipImageDataUrl) return false;
  if (sp.proceduralTipId && sp.proceduralTipId !== 'crispInkNib') return false;
  if (sp.tipShape && sp.tipShape !== 'default' && sp.tipShape !== 'round') return false;
  if ((sp.grainDepth ?? 0) > 0.04) return false;
  if ((sp.impastoDepth ?? 0) > 0.04) return false;
  if (Math.max(sp.scatter ?? 0, session.scatterRandomness) > 0.005) return false;
  if (session.colorRandomness > 0.005) return false;
  if (session.mixSpeed > 0.04) return false;
  if ((sp.sizeJitter ?? 0) > 0.01 || (sp.opacityJitter ?? 0) > 0.01) return false;
  if ((sp.pressureOpacity ?? 0) > 0.04) return false;
  if ((sp.dilutionFade ?? 0) > 0.01 || (sp.fadeRate ?? 0) > 0.01 || (sp.velocityToDryBreak ?? 0) > 0.01) return false;
  if ((sp.roundness ?? 1) < 0.92) return false;
  if ((sp.hardness ?? 0.85) < 0.84) return false;
  return true;
}

function computeSmoothInkMetrics(
  session: ActiveStrokeSession,
  pressure: number,
  velocity: number,
  dwellBoost = 1,
  distance = session.totalDistance
): { r: number; a: number } {
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  const baseRadius = Math.max(0.35, session.size * 0.5);
  const gamma = clamp(sp.pressureCurveGamma ?? 1, 0.3, 3);
  const safeP = applyCalligraphicPressureCurve(pressure, gamma, session.thinness);
  const tiltMag = session.sPenTiltEnabled
    ? clamp(session.smoothedTiltMag * session.sPenTiltStrength, 0, 1)
    : 0;
  const tiltSizeAmt = clamp(sp.tiltSize ?? 0, 0, 1);
  const minSizeFrac = clamp(sp.minSize ?? 0.25, 0.02, 1);
  const pSizeAmt = clamp(sp.pressureSize ?? 0.5, 0, 1);
  const sizeFromP = 1 - pSizeAmt + pSizeAmt * (minSizeFrac + (1 - minSizeFrac) * safeP);
  const velNorm = clamp(velocity / 2.2, 0, 1);
  const velSizeAmt = clamp(sp.velocityToSize ?? sp.velocitySize ?? 0, -1, 1);
  const velSizeScale = clamp(1 - velSizeAmt * velNorm * 0.48, 0.18, 1.85);
  const tiltSizeScale = 1 + tiltMag * tiltSizeAmt * 0.9;
  const entryEnv = computeEntryTaperEnvelope(session, distance);
  const r = Math.max(
    0.28,
    baseRadius * sizeFromP * velSizeScale * tiltSizeScale * dwellBoost * entryEnv.radiusScale
  );
  const pAlphaAmt = clamp(sp.pressureOpacity ?? 0, 0, 1);
  const a = clamp((1 - pAlphaAmt + pAlphaAmt * safeP) * entryEnv.alphaScale, 0.02, 1);
  return { r, a };
}

function drawSmoothInkDot(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x: number,
  y: number,
  r: number,
  alpha: number
): void {
  const pts =
    session.symmetry === 'off'
      ? [{ x, y }]
      : getSymmetryPoints(x, y, session.canvasWidth, session.canvasHeight, session.symmetry);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0.01, 1);
  ctx.fillStyle = session.activeColor || session.color;
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i];
    expandBoundsForPoint(session, pt.x, pt.y, r + 4);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSmoothInkSegment(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  p0: { x: number; y: number; r: number; a: number },
  ctrl: { x: number; y: number; r: number; a: number } | null,
  p1: { x: number; y: number; r: number; a: number }
): void {
  const segLen = ctrl
    ? Math.hypot(ctrl.x - p0.x, ctrl.y - p0.y) + Math.hypot(p1.x - ctrl.x, p1.y - ctrl.y)
    : Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const maxR = Math.max(p0.r, ctrl ? ctrl.r : p0.r, p1.r);
  const avgAlpha = clamp((p0.a + p1.a) * 0.5, 0.01, 1);
  const hex = session.activeColor || session.color;

  if (segLen < 0.08) {
    drawSmoothInkDot(ctx, session, p1.x, p1.y, p1.r, p1.a);
    return;
  }

  const isUniformWidth =
    Math.abs(p1.r - p0.r) <= 0.14 && (!ctrl || Math.abs(ctrl.r - (p0.r + p1.r) * 0.5) <= 0.14);

  // Uniform width (Fineliners & Technical Pens): single analytical sub-pixel AA stroked curve!
  if (isUniformWidth) {
    const sym0 =
      session.symmetry === 'off'
        ? [{ x: p0.x, y: p0.y }]
        : getSymmetryPoints(p0.x, p0.y, session.canvasWidth, session.canvasHeight, session.symmetry);
    const symC = ctrl
      ? session.symmetry === 'off'
        ? [{ x: ctrl.x, y: ctrl.y }]
        : getSymmetryPoints(ctrl.x, ctrl.y, session.canvasWidth, session.canvasHeight, session.symmetry)
      : null;
    const sym1 =
      session.symmetry === 'off'
        ? [{ x: p1.x, y: p1.y }]
        : getSymmetryPoints(p1.x, p1.y, session.canvasWidth, session.canvasHeight, session.symmetry);

    ctx.save();
    ctx.globalAlpha = avgAlpha;
    ctx.strokeStyle = hex;
    ctx.lineWidth = Math.max(0.7, p0.r + p1.r);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < sym0.length; i++) {
      const a = sym0[i];
      const b = sym1[i];
      expandBoundsForPoint(session, a.x, a.y, maxR + 4);
      expandBoundsForPoint(session, b.x, b.y, maxR + 4);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      if (symC) {
        const c = symC[i];
        expandBoundsForPoint(session, c.x, c.y, maxR + 4);
        ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
      } else {
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Variable width (Dip Pen / Pressure-Tapered Fineliner): single analytical smooth ribbon hull!
  const samples = clamp(Math.ceil(segLen / Math.max(2.6, maxR * 0.65)), 2, 14);
  const spine: { x: number; y: number; r: number }[] = new Array(samples + 1);
  for (let k = 0; k <= samples; k++) {
    const t = k / samples;
    const omt = 1 - t;
    if (ctrl) {
      spine[k] = {
        x: omt * omt * p0.x + 2 * omt * t * ctrl.x + t * t * p1.x,
        y: omt * omt * p0.y + 2 * omt * t * ctrl.y + t * t * p1.y,
        r: omt * omt * p0.r + 2 * omt * t * ctrl.r + t * t * p1.r,
      };
    } else {
      spine[k] = {
        x: p0.x + (p1.x - p0.x) * t,
        y: p0.y + (p1.y - p0.y) * t,
        r: p0.r + (p1.r - p0.r) * t,
      };
    }
  }

  const symCount =
    session.symmetry === 'off'
      ? 1
      : getSymmetryPoints(p0.x, p0.y, session.canvasWidth, session.canvasHeight, session.symmetry).length;

  // Tight-bend bowtie guard: if the turning radius is tighter than the brush radius,
  // stamp smooth analytical circles along the spine so the ribbon hull never self-crosses.
  let isTightBend = segLen < maxR * 0.55;
  if (!isTightBend && ctrl && maxR > 2.2) {
    const v1x = ctrl.x - p0.x;
    const v1y = ctrl.y - p0.y;
    const v2x = p1.x - ctrl.x;
    const v2y = p1.y - ctrl.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 > 1e-3 && l2 > 1e-3) {
      const bendDot = (v1x * v2x + v1y * v2y) / (l1 * l2);
      if (bendDot < 0.15) isTightBend = true;
    }
  }

  ctx.save();
  ctx.globalAlpha = avgAlpha;
  ctx.fillStyle = hex;

  if (isTightBend) {
    const discSteps = clamp(Math.ceil(segLen / Math.max(0.65, maxR * 0.25)), 2, 18);
    for (let sIdx = 0; sIdx < symCount; sIdx++) {
      for (let k = 0; k <= discSteps; k++) {
        const t = k / discSteps;
        const omt = 1 - t;
        const sx = ctrl
          ? omt * omt * p0.x + 2 * omt * t * ctrl.x + t * t * p1.x
          : p0.x + (p1.x - p0.x) * t;
        const sy = ctrl
          ? omt * omt * p0.y + 2 * omt * t * ctrl.y + t * t * p1.y
          : p0.y + (p1.y - p0.y) * t;
        const sr = ctrl
          ? omt * omt * p0.r + 2 * omt * t * ctrl.r + t * t * p1.r
          : p0.r + (p1.r - p0.r) * t;
        const pt =
          session.symmetry === 'off'
            ? { x: sx, y: sy }
            : getSymmetryPoints(sx, sy, session.canvasWidth, session.canvasHeight, session.symmetry)[sIdx];
        expandBoundsForPoint(session, pt.x, pt.y, sr + 4);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  for (let sIdx = 0; sIdx < symCount; sIdx++) {
    const pts: { x: number; y: number; r: number }[] = new Array(samples + 1);
    for (let k = 0; k <= samples; k++) {
      const sp = spine[k];
      const transformed =
        session.symmetry === 'off'
          ? { x: sp.x, y: sp.y }
          : getSymmetryPoints(sp.x, sp.y, session.canvasWidth, session.canvasHeight, session.symmetry)[sIdx];
      pts[k] = { x: transformed.x, y: transformed.y, r: sp.r };
      expandBoundsForPoint(session, transformed.x, transformed.y, sp.r + 4);
    }

    const leftX: number[] = new Array(samples + 1);
    const leftY: number[] = new Array(samples + 1);
    const rightX: number[] = new Array(samples + 1);
    const rightY: number[] = new Array(samples + 1);
    let startTan = 0;
    let endTan = 0;

    for (let k = 0; k <= samples; k++) {
      const prev = pts[Math.max(0, k - 1)];
      const next = pts[Math.min(samples, k + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const tLen = Math.hypot(tx, ty);
      if (tLen < 1e-4) {
        tx = 1;
        ty = 0;
      } else {
        tx /= tLen;
        ty /= tLen;
      }
      if (k === 0) startTan = Math.atan2(ty, tx);
      if (k === samples) endTan = Math.atan2(ty, tx);
      // Left normal (-ty, tx)
      const nx = -ty;
      const ny = tx;
      leftX[k] = pts[k].x + nx * pts[k].r;
      leftY[k] = pts[k].y + ny * pts[k].r;
      rightX[k] = pts[k].x - nx * pts[k].r;
      rightY[k] = pts[k].y - ny * pts[k].r;
    }

    ctx.beginPath();
    ctx.moveTo(leftX[0], leftY[0]);
    for (let k = 1; k <= samples; k++) {
      ctx.lineTo(leftX[k], leftY[k]);
    }
    // Smooth semicircular end cap from left normal (endTan + PI/2) to right normal (endTan - PI/2)
    ctx.arc(pts[samples].x, pts[samples].y, pts[samples].r, endTan + Math.PI * 0.5, endTan - Math.PI * 0.5, true);
    for (let k = samples - 1; k >= 0; k--) {
      ctx.lineTo(rightX[k], rightY[k]);
    }
    // Smooth semicircular start cap from right normal (startTan - PI/2) back to left normal (startTan + PI/2)
    ctx.arc(pts[0].x, pts[0].y, pts[0].r, startTan - Math.PI * 0.5, startTan + Math.PI * 0.5, true);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ─── Core Dab Renderer ─── */

function resolveActiveHex(session: ActiveStrokeSession, t: number): string {
  if (session.multiColorEnabled && session.multiColors.length >= 2) {
    const wrappedT = ((t % 1) + 1) % 1;
    const count = session.multiColors.length;
    if (session.multiColorMode === 'cycle') {
      const idx = Math.floor(wrappedT * count) % count;
      return session.multiColors[idx];
    }
    const scaled = wrappedT * count;
    const idxA = Math.floor(scaled) % count;
    const idxB = (idxA + 1) % count;
    const frac = scaled - Math.floor(scaled);
    return session.pigmentMixing
      ? sampleKubelkaMunkPalette(session.multiColors, wrappedT)
      : mixHexColors(session.multiColors[idxA], session.multiColors[idxB], frac);
  }
  let base = session.activeColor || session.color;
  if (session.colorRandomness > 0.005) {
    const rgb = hexToRgb(base);
    const amt = session.colorRandomness * 40;
    base = rgbToHex({
      r: clamp(Math.round(rgb.r + (nextRand(session) * 2 - 1) * amt), 0, 255),
      g: clamp(Math.round(rgb.g + (nextRand(session) * 2 - 1) * amt), 0, 255),
      b: clamp(Math.round(rgb.b + (nextRand(session) * 2 - 1) * amt), 0, 255),
    });
  }
  return base;
}

/* ─── Real-Time Multi-Bristle Oil Reservoir & 3D Impasto Ridge Engine ─── */

const tempTuftSample: CanvasPigmentSample = { r: 0, g: 0, b: 0, wetness: 0 };

function ensureBristleReservoir(session: ActiveStrokeSession, baseHex: string): BristleReservoir {
  const existing = session.bristleReservoir;
  if (existing && existing.initializedFromHex === baseHex) {
    return existing;
  }
  const slots = 11;
  const offsets = new Float32Array(slots);
  const widthMul = new Float32Array(slots);
  const staggers = new Float32Array(slots);
  const loads = new Float32Array(slots);
  const ridgeBias = new Float32Array(slots);
  const r = new Float32Array(slots);
  const g = new Float32Array(slots);
  const b = new Float32Array(slots);
  const dirty = new Uint8Array(slots);

  const baseRgb = hexToRgb(baseHex);
  for (let k = 0; k < slots; k++) {
    const u = slots > 1 ? (k / (slots - 1)) * 2 - 1 : 0; // -1 .. +1 across brush head
    const jitter = (nextRand(session) * 2 - 1) * 0.08;
    offsets[k] = clamp(u * 0.86 + jitter, -0.94, 0.94);
    const edgeFactor = Math.abs(u);
    widthMul[k] = clamp(0.14 + (1 - edgeFactor * 0.35) * 0.12 + nextRand(session) * 0.06, 0.1, 0.32);
    staggers[k] = (nextRand(session) * 2 - 1) * 0.24;
    // Loaded core carries fuller charge; outer edges thin slightly faster for painterly scumble
    loads[k] = clamp(0.92 - edgeFactor * 0.16 + nextRand(session) * 0.12, 0.68, 1.0);
    // Alternating bristle channels + outer bead form natural raised impasto ridges
    ridgeBias[k] = edgeFactor > 0.72 ? 1.0 : k % 2 === 0 ? 0.72 : -0.45;
    // Subtle hand-mixed palette temperature variation (±5 RGB) so oil paint feels alive, not flat plastic
    const warmShift = (nextRand(session) * 2 - 1) * 5.5;
    r[k] = clamp(baseRgb.r + warmShift, 0, 255);
    g[k] = clamp(baseRgb.g + warmShift * 0.45, 0, 255);
    b[k] = clamp(baseRgb.b - warmShift * 0.65, 0, 255);
    dirty[k] = 0;
  }

  const res: BristleReservoir = {
    slots,
    offsets,
    widthMul,
    staggers,
    loads,
    ridgeBias,
    r,
    g,
    b,
    dirty,
    lastMixDist: -999,
    initializedFromHex: baseHex,
  };
  session.bristleReservoir = res;
  return res;
}

function updateBristleReservoir(
  session: ActiveStrokeSession,
  res: BristleReservoir,
  x: number,
  y: number,
  segAngle: number,
  radius: number,
  distance: number,
  pressure: number
): void {
  const stepDist = Math.max(0, distance - res.lastMixDist);
  const mixInterval = Math.max(2.4, radius * 0.2);

  // Per-tuft independent canvas pigment pickup (true streaky wet-on-wet oil brushwork!)
  if (session.sampleCanvasPigment && session.mixSpeed > 0.04 && stepDist >= mixInterval) {
    res.lastMixDist = distance;
    const perpX = -Math.sin(segAngle);
    const perpY = Math.cos(segAngle);
    const spreadScale = radius * (0.76 + session.bristleSpread * 0.34);
    const baseMix = clamp(session.mixSpeed * (0.16 + session.wetness * 0.34), 0.03, 0.52);

    for (let k = 0; k < res.slots; k++) {
      const sx = x + perpX * res.offsets[k] * spreadScale;
      const sy = y + perpY * res.offsets[k] * spreadScale;
      if (session.sampleCanvasPigment(sx, sy, tempTuftSample)) {
        if (session.mixDryPaint || tempTuftSample.wetness > 0.05) {
          // Bristles with thinner load pick up more underlying paint; thick core holds more fresh pigment
          const tuftMix = clamp(baseMix * (1.28 - res.loads[k] * 0.45), 0.02, 0.58);
          if (session.pigmentMixing) {
            const mixed = mixKubelkaMunkRgb(
              { r: Math.round(res.r[k]), g: Math.round(res.g[k]), b: Math.round(res.b[k]) },
              tempTuftSample,
              tuftMix
            );
            res.r[k] = mixed.r;
            res.g[k] = mixed.g;
            res.b[k] = mixed.b;
          } else {
            res.r[k] += (tempTuftSample.r - res.r[k]) * tuftMix;
            res.g[k] += (tempTuftSample.g - res.g[k]) * tuftMix;
            res.b[k] += (tempTuftSample.b - res.b[k]) * tuftMix;
          }
          res.dirty[k] = 1;
        }
      }
    }
  }

  // Gentle paint load depletion over long strokes for organic painterly dry-tail scumbling
  const depletionBase = (0.00055 + (1 - session.wetness) * 0.00075) * (0.7 + (1 - pressure) * 0.55);
  for (let k = 0; k < res.slots; k++) {
    const edgeMul = 1 + Math.abs(res.offsets[k]) * 0.65;
    res.loads[k] = Math.max(0.28, res.loads[k] - depletionBase * edgeMul);
  }
}

function drawOilBristleImpastoOverlay(
  sctx: CanvasRenderingContext2D,
  res: BristleReservoir,
  half: number,
  localR: number,
  ang: number,
  roundness: number,
  impastoDepth: number,
  pressure: number,
  isKnife: boolean
): void {
  if (localR < 2.2) return;

  // Project consistent top-left gallery studio light (-0.707, -0.707) into local rotated brush space
  const cosA = Math.cos(ang);
  const sinA = Math.sin(ang);
  const localLightY = 0.7071 * sinA - 0.7071 * cosA; // perpendicular light component across bristles
  const localLightX = -0.7071 * cosA - 0.7071 * sinA;
  const lightDirY = localLightY >= 0 ? 1 : -1;
  const lightMag = clamp(0.45 + Math.abs(localLightY) * 0.55, 0.45, 1);

  sctx.save();
  sctx.globalCompositeOperation = 'source-atop';
  sctx.translate(half, half);
  sctx.rotate(ang);
  if (roundness < 0.995) sctx.scale(1, roundness);

  const slots = res.slots;
  const spanY = localR * 0.94;
  const ridgeStrength = clamp(impastoDepth * (0.55 + pressure * 0.65) * lightMag, 0, 1);

  // 1. Per-bristle multi-tone pigment ribbons (delivers authentic streaky multi-color oil brushwork)
  for (let k = 0; k < slots; k++) {
    const yOff = res.offsets[k] * spanY;
    const xOff = res.staggers[k] * localR * (isKnife ? 0.14 : 0.32);
    const rx = localR * (isKnife ? 0.52 : 0.74);
    const ry = Math.max(0.85, localR * res.widthMul[k]);
    const cr = res.r[k] | 0;
    const cg = res.g[k] | 0;
    const cb = res.b[k] | 0;
    const streakAlpha = res.dirty[k]
      ? clamp(0.38 + res.loads[k] * 0.42, 0.28, 0.84)
      : clamp(0.16 + res.loads[k] * 0.22, 0.12, 0.42);

    sctx.fillStyle = `rgba(${cr},${cg},${cb},${streakAlpha.toFixed(3)})`;
    sctx.beginPath();
    sctx.ellipse(xOff, yOff, rx, ry, 0, 0, Math.PI * 2);
    sctx.fill();
  }

  // 2. Sculpted 3D Impasto ridge highlights & shadow grooves oriented to top-left gallery light
  // Luminance-adaptive so black paint never turns milky-grey and white paint never gets muddy soot stripes.
  if (ridgeStrength > 0.04) {
    const offsetShift = Math.max(0.65, localR * 0.065) * lightDirY;
    const xShift = localLightX * Math.max(0.4, localR * 0.04);
    let lumSum = 0;

    for (let k = 0; k < slots; k++) {
      const bias = res.ridgeBias[k];
      const lum = (0.299 * res.r[k] + 0.587 * res.g[k] + 0.114 * res.b[k]) / 255;
      lumSum += lum;
      if (Math.abs(bias) < 0.25) continue;
      const yOff = res.offsets[k] * spanY;
      const xOff = res.staggers[k] * localR * (isKnife ? 0.12 : 0.26);
      const rx = localR * (isKnife ? 0.44 : 0.66);
      const ry = Math.max(0.55, localR * (isKnife ? 0.055 : 0.068));

      // Keep highlights restrained on very dark pigments and shadows soft on very bright pigments
      const hiLumScale = 0.26 + lum * 0.74;
      const shLumScale = 0.22 + (1 - lum) * 0.78;

      if (bias > 0) {
        // Warm gallery specular catch on the lit lip of the raised paint ridge
        const hiAlpha = clamp(ridgeStrength * bias * (isKnife ? 0.22 : 0.15) * res.loads[k] * hiLumScale, 0.01, 0.22);
        sctx.fillStyle = `rgba(255,251,242,${hiAlpha.toFixed(3)})`;
        sctx.beginPath();
        sctx.ellipse(xOff + xShift, yOff + offsetShift, rx, ry, 0, 0, Math.PI * 2);
        sctx.fill();

        // Subtle cool crevice shadow right behind the paint ridge
        const shAlpha = clamp(ridgeStrength * bias * (isKnife ? 0.19 : 0.14) * res.loads[k] * shLumScale, 0.01, 0.20);
        sctx.fillStyle = `rgba(18,16,28,${shAlpha.toFixed(3)})`;
        sctx.beginPath();
        sctx.ellipse(xOff - xShift, yOff - offsetShift * 1.15, rx, ry * 0.92, 0, 0, Math.PI * 2);
        sctx.fill();
      } else {
        // Recessed bristle furrow between ridges
        const grooveAlpha = clamp(ridgeStrength * 0.095 * res.loads[k] * shLumScale, 0.008, 0.12);
        sctx.fillStyle = `rgba(18,16,28,${grooveAlpha.toFixed(3)})`;
        sctx.beginPath();
        sctx.ellipse(xOff, yOff, rx * 0.9, ry * 0.85, 0, 0, Math.PI * 2);
        sctx.fill();
      }
    }

    // Soft rounded impasto rim for palette knives only (replaces hard straight staircase stroke bar)
    if (isKnife) {
      const avgLum = slots > 0 ? lumSum / slots : 0.5;
      const beadAlpha = clamp(ridgeStrength * 0.15 * (0.3 + avgLum * 0.7), 0.015, 0.16);
      sctx.fillStyle = `rgba(255,250,240,${beadAlpha.toFixed(3)})`;
      sctx.beginPath();
      sctx.ellipse(0, spanY * 0.76 * lightDirY, localR * 0.48, Math.max(0.7, localR * 0.06), 0, 0, Math.PI * 2);
      sctx.fill();
    }
  }

  sctx.restore();
}


function renderDab(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x: number,
  y: number,
  pressure: number,
  segAngle: number,
  velocity: number,
  distance: number,
  dwellBoost = 1,
  alphaComp = 1
): void {
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  const isEraser = session.tool === 'eraser';
  const baseRadius = Math.max(0.35, session.size * 0.5);

  // Calligraphic pressure curve (honors pressureCurveGamma + session.thinness)
  const gamma = clamp(sp.pressureCurveGamma ?? 1, 0.3, 3);
  const safeP = applyCalligraphicPressureCurve(pressure, gamma, session.thinness);

  // Tilt dynamics (graphite & charcoal naturally flatten and deepen tooth when tilted)
  const tiltMag = session.sPenTiltEnabled ? clamp(session.smoothedTiltMag * session.sPenTiltStrength, 0, 1) : 0;
  const tiltSizeAmt = clamp(sp.tiltSize ?? 0, 0, 1);
  const isGraphiteMedium =
    session.tool === 'pencil' || session.tool === 'pastel' || session.tool === 'charcoal';
  const tiltLeadBoost = isGraphiteMedium ? tiltMag * Math.max(0.45, tiltSizeAmt) : 0;

  // Size calculation (strictly honors BrushShaderParams pressure/velocity/tilt/jitter + entry taper)
  const minSizeFrac = clamp(sp.minSize ?? 0.25, 0.02, 1);
  const pSizeAmt = clamp(sp.pressureSize ?? 0.5, 0, 1);
  const sizeFromP = 1 - pSizeAmt + pSizeAmt * (minSizeFrac + (1 - minSizeFrac) * safeP);
  const velNorm = clamp(velocity / 2.2, 0, 1);
  const velSizeAmt = clamp(sp.velocityToSize ?? sp.velocitySize ?? 0, -1, 1);
  const velSizeScale = clamp(1 - velSizeAmt * velNorm * 0.48, 0.18, 1.85);
  const tiltSizeScale = 1 + tiltMag * tiltSizeAmt * 0.9 + tiltLeadBoost * 0.45;
  const sizeJitterScale =
    sp.sizeJitter > 0.005 ? 1 + (nextRand(session) * 2 - 1) * sp.sizeJitter * 0.5 : 1;
  const entryEnv = computeEntryTaperEnvelope(session, distance);
  const rawRadius = Math.max(
    0.3,
    baseRadius * sizeFromP * velSizeScale * tiltSizeScale * sizeJitterScale * dwellBoost * entryEnv.radiusScale
  );
  // Live Wet-on-Wet response: over pre-wetted paper, watercolor pigment naturally expands and softens;
  // over dry paper (Wet-on-Dry), the brushstroke keeps its exact crisp, controlled size.
  let paperWet = 0;
  if (session.tool === 'water' && !session.clearWaterMode && !session.waterLiftMode && session.samplePaperMoisture) {
    paperWet = clamp(session.samplePaperMoisture(x, y), 0, 1);
  }
  const wcBleedBoost =
    session.tool === 'water' && !session.clearWaterMode && !session.waterLiftMode
      ? clamp((session.wetEdgeBleedRadius - 0.42) * 0.24, -0.06, 0.16)
      : 0;
  const radius =
    paperWet > 0.08
      ? Math.max(0.3, rawRadius * (1 + paperWet * (0.24 + session.wetEdgeBleedRadius * 0.18) + wcBleedBoost))
      : Math.max(0.3, rawRadius * (1 + wcBleedBoost));

  const isKneadedEraser = isEraser && session.eraserStyle === 'kneaded';
  const isTexturedEraser = isEraser && session.eraserStyle === 'textured';
  const isPaperToothEraser = isKneadedEraser || isTexturedEraser;

  // Opacity / flow calculation:
  // Composite layer applies session.opacity ONCE to the entire live stroke buffer so overlapping
  // dabs never double-darken or pop on lift. Soft/glaze/dry mediums attenuate per-dab flow so
  // dense overlapping stamps build silky gradients, transparent washes, and visible paper tooth.
  const pAlphaAmt = isEraser
    ? isKneadedEraser
      ? 0.72
      : isTexturedEraser
      ? 0.56
      : session.eraserStyle === 'soft'
      ? 0.45
      : 0.12
    : clamp(sp.pressureOpacity ?? 0, 0, 1);
  const alphaFromP = (1 - pAlphaAmt + pAlphaAmt * safeP) * entryEnv.alphaScale;
  const tiltAlphaScale = isGraphiteMedium ? 1 - tiltMag * 0.24 : 1;
  const opacityJitterScale =
    sp.opacityJitter > 0.005 ? clamp(1 + (nextRand(session) * 2 - 1) * sp.opacityJitter * 0.5, 0.14, 1) : 1;
  const dilutionFade = clamp(Math.max(sp.dilutionFade ?? 0, sp.fadeRate ?? 0), 0, 1);
  const dilutionScale =
    dilutionFade > 0.01
      ? clamp(Math.pow(Math.max(0, 1 - (distance / Math.max(120, session.size * 18)) * dilutionFade), 1.3), 0.06, 1)
      : 1;
  const velDryBreak = clamp(sp.velocityToDryBreak ?? 0, 0, 1);
  // Smooth organic velocity starvation (instead of harsh binary dab dropping) paired with tooth-peak skimming below
  const drySkipAtten =
    velDryBreak > 0.01 && velNorm > 0.16
      ? clamp(1 - velDryBreak * (velNorm - 0.16) * (0.36 + nextRand(session) * 0.22), 0.34, 1)
      : 1;

  // Calibrated per-dab buildup flow (compensates when getStepSpacing clamps to 0.5px at tiny sizes
  // so 2px Detail Liner / HB Pencil strokes remain rich and consistent with larger brushes)
  const spSpacing = isPaperToothEraser
    ? isKneadedEraser
      ? 0.095
      : 0.082
    : clamp(sp.spacing ?? 0.06, 0.015, 2);
  const effSpacing = clamp(Math.max(0.5 / Math.max(0.5, session.size), spSpacing), 0.015, 2);
  let flowScale = 1;
  if (isEraser) {
    if (isKneadedEraser) {
      flowScale = clamp(0.24 + effSpacing * 0.9, 0.22, 0.46);
    } else if (isTexturedEraser) {
      flowScale = clamp(0.42 + effSpacing * 1.4, 0.38, 0.68);
    } else if (session.eraserStyle === 'soft') {
      flowScale = clamp(Math.sqrt(effSpacing) * 0.82, 0.28, 0.65);
    }
  } else {
    if (session.clearWaterMode || session.waterLiftMode) {
      flowScale = clamp(Math.sqrt(effSpacing) * 0.68, 0.2, 0.58);
    } else if (session.tool === 'airbrush' && (sp.hardness ?? 0.5) < 0.35) {
      const grainBoost = (sp.grainDepth ?? 0) > 0.3 ? 1.24 : 1;
      flowScale = clamp(Math.sqrt(effSpacing) * 0.56 * grainBoost, 0.14, 0.52);
    } else if (session.tool === 'water' && (sp.strokeGlazeMode || session.wetness > 0.35)) {
      flowScale = clamp(Math.sqrt(effSpacing) * 0.78, 0.22, 0.68);
      if (paperWet > 0.08) {
        flowScale *= 1 - paperWet * 0.16;
      }
    } else if (sp.strokeGlazeMode) {
      flowScale = clamp(Math.sqrt(effSpacing) * 0.94, 0.28, 0.82);
    } else if (isGraphiteMedium && (sp.grainDepth ?? 0) > 0.24) {
      flowScale = clamp(0.32 + effSpacing * 1.9, 0.26, 0.72);
    }
  }

  const finalAlpha = clamp(
    alphaFromP * tiltAlphaScale * opacityJitterScale * dilutionScale * drySkipAtten * flowScale,
    0.018,
    1
  );

  // Angle & roundness (side-shading tilt flattens roundness along tilt azimuth).
  // Keep the initial contact dot round for direction-following brushes before motion establishes angle.
  const isFixedNib = sp.nibAngleMode === 'fixedAngle';
  const hasStrokeDirection = session.strokeStampCount >= 1 || isFixedNib;
  const baseRoundness = isPaperToothEraser
    ? isKneadedEraser
      ? 0.86
      : 0.8
    : clamp(sp.roundness ?? 1, 0.15, 1);
  const effectiveBaseRoundness = !hasStrokeDirection && sp.followStrokeAngle ? 1 : baseRoundness;
  const roundness = isGraphiteMedium && hasStrokeDirection && tiltMag > 0.08
    ? clamp(effectiveBaseRoundness * (1 - tiltMag * 0.28), 0.58, 1)
    : effectiveBaseRoundness;
  const staticAngleRad = ((sp.angle ?? 0) * Math.PI) / 180;
  const effectiveAngleJitter = isPaperToothEraser ? 0.85 : sp.angleJitter;
  const jitterAngle =
    !isFixedNib && effectiveAngleJitter > 0.005
      ? (nextRand(session) * 2 - 1) * Math.PI * effectiveAngleJitter
      : 0;
  const tiltAngleRad =
    !isFixedNib && hasStrokeDirection && ((sp.tiltAngle ?? 0) > 0.01 || isGraphiteMedium) && tiltMag > 0.06
      ? session.tiltAzimuthRad * (isGraphiteMedium ? Math.max(0.55, sp.tiltAngle ?? 0) : clamp(sp.tiltAngle ?? 0, 0, 1))
      : 0;
  const baseAngle = isFixedNib
    ? staticAngleRad + session.barrelTwistRad
    : (sp.followStrokeAngle ? segAngle : 0) +
      staticAngleRad +
      jitterAngle +
      tiltAngleRad +
      session.barrelTwistRad;

  // Scatter offset perpendicular to stroke direction
  let ox = 0;
  let oy = 0;
  const scatter = isPaperToothEraser
    ? isKneadedEraser
      ? 0.055
      : 0.07
    : Math.max(sp.scatter ?? 0, session.scatterRandomness);
  if (scatter > 0.005) {
    const spread = radius * (session.tool === 'airbrush' ? 2.2 : 1.8) * scatter;
    const off = (nextRand(session) * 2 - 1) * spread;
    ox = -Math.sin(segAngle) * off;
    oy = Math.cos(segAngle) * off;
  }

  // Wet pigment pickup & color resolution
  if (
    !isEraser &&
    !session.clearWaterMode &&
    !session.waterLiftMode &&
    session.sampleCanvasPigment &&
    session.mixSpeed > 0.04
  ) {
    if (session.sampleCanvasPigment(x, y, tempPigmentSample)) {
      if (session.mixDryPaint || tempPigmentSample.wetness > 0.05) {
        const mixAmt = clamp(session.mixSpeed * (0.18 + session.wetness * 0.3), 0.02, 0.55);
        const cur = hexToRgb(session.activeColor);
        const mixed = session.pigmentMixing
          ? mixKubelkaMunkRgb(cur, tempPigmentSample, mixAmt)
          : {
              r: Math.round(cur.r + (tempPigmentSample.r - cur.r) * mixAmt),
              g: Math.round(cur.g + (tempPigmentSample.g - cur.g) * mixAmt),
              b: Math.round(cur.b + (tempPigmentSample.b - cur.b) * mixAmt),
            };
        session.activeColor = rgbToHex(mixed);
      }
    }
  }

  // Distance-based multi-color cycle so gradients & stepped bands stay consistent across all brush sizes
  const cycleSpan = Math.max(96, session.size * 7);
  const colorT = (((distance % cycleSpan) + cycleSpan) % cycleSpan) / cycleSpan;
  const activeHex = isEraser ? '#000000' : resolveActiveHex(session, colorT);
  const rgb = hexToRgb(activeHex);

  const rawHardness = isEraser
    ? session.eraserStyle === 'hard'
      ? 0.94
      : session.eraserStyle === 'soft'
      ? 0.25
      : session.eraserStyle === 'kneaded'
      ? 0.5
      : 0.78
    : clamp(sp.hardness ?? 0.85, 0, 1);
  const wetAdjustedHardness =
    session.tool === 'water' && !session.clearWaterMode && paperWet > 0.08
      ? clamp(rawHardness * (1 - paperWet * 0.55), 0.08, 1)
      : rawHardness;
  const hardness = isGraphiteMedium && tiltMag > 0.1
    ? clamp(wetAdjustedHardness * (1 - tiltMag * 0.36), 0.18, 1)
    : wetAdjustedHardness;

  const useParallelMultiColor =
    !isEraser &&
    session.multiColorEnabled &&
    session.multiColors.length >= 2 &&
    (session.multiColorMode === 'ribbon' || session.multiColorOrientation === 'vertical');
  const multiColorBanded = session.multiColorMode === 'ribbon' || session.multiColorMode === 'cycle';

  const customStampShape =
    !sp.tipImageDataUrl &&
    !sp.proceduralTipId &&
    isCustomStampShapeId(sp.tipShape) &&
    sp.tipShape !== 'round'
      ? sp.tipShape
      : null;

  const tipMipTier = radius <= 5 ? 32 : radius <= 24 ? 96 : 0;
  const tipCanvas = isEraser
    ? isKneadedEraser
      ? getTintedProceduralTip('fluffyGraphiteTip', '#000000', tipMipTier)
      : isTexturedEraser
      ? getTintedProceduralTip('toothShadingStump', '#000000', tipMipTier)
      : null
    : useParallelMultiColor
    ? sp.tipImageDataUrl
      ? getMultiColorCustomTip(sp.tipImageDataUrl, session.multiColors, multiColorBanded)
      : sp.proceduralTipId
      ? getMultiColorProceduralTip(sp.proceduralTipId, session.multiColors, multiColorBanded)
      : customStampShape
      ? getMultiColorStampShapeCanvas(customStampShape, session.multiColors, multiColorBanded, hardness)
      : getMultiColorRadialTip(hardness, session.multiColors, multiColorBanded)
    : sp.tipImageDataUrl
    ? getTintedCustomTip(sp.tipImageDataUrl, activeHex)
    : sp.proceduralTipId
    ? getTintedProceduralTip(sp.proceduralTipId, activeHex, tipMipTier)
    : customStampShape
    ? getStampBrushShapeCanvas(customStampShape, activeHex, hardness)
    : null;

  const globalPaper = getGlobalCanvasPaperState();
  const canvasPaperGrain =
    globalPaper.useAsBrushGrain || sp.useCanvasPaperGrain
      ? mapCanvasPaperToGrain(globalPaper.mode)
      : null;

  const customGrainUrl = !isPaperToothEraser && !canvasPaperGrain ? sp.grainImageDataUrl : undefined;
  const grainId: SeamlessGrainId | undefined = isPaperToothEraser
    ? canvasPaperGrain ?? (isKneadedEraser ? 'fluffySketchTooth' : 'roughCottonRag')
    : canvasPaperGrain ?? sp.grainTextureId;
  const isWatercolorPigment =
    session.tool === 'water' && !session.clearWaterMode && !session.waterLiftMode;
  const grainDepth = isPaperToothEraser
    ? isKneadedEraser
      ? 0.58
      : 0.78
    : clamp(
        (sp.grainDepth ?? 0) +
          (isGraphiteMedium ? tiltMag * 0.26 : 0) +
          (isWatercolorPigment ? (session.granulationDensity - 0.34) * 0.56 : 0),
        0,
        1
      );
  const useGrain = Boolean(grainId || customGrainUrl) && grainDepth > 0.04;
  const useDual = !isEraser && Boolean(sp.dualBrushEnabled) && Boolean(sp.dualTipId || sp.dualTipImageDataUrl);

  const dabX = x + ox;
  const dabY = y + oy;
  const isNoSym = session.symmetry === 'off';
  const symPoints = isNoSym
    ? null
    : getSymmetryPoints(dabX, dabY, session.canvasWidth, session.canvasHeight, session.symmetry);
  const symAngles = isNoSym ? null : getSymmetryAngles(baseAngle, session.symmetry);
  const symCount = symPoints ? symPoints.length : 1;

  // Real-time watercolor fluid hooks: live Clear Water wetting & live Wet-on-Wet cellular automata injection
  let dabDrawAlpha = finalAlpha;
  if (session.clearWaterMode && session.onLiveClearWater) {
    const waterDepositAlpha = clamp(finalAlpha * session.opacity * 0.9, 0.04, 0.85);
    for (let i = 0; i < symCount; i++) {
      const ptx = symPoints ? symPoints[i].x : dabX;
      const pty = symPoints ? symPoints[i].y : dabY;
      session.onLiveClearWater(ptx, pty, radius, waterDepositAlpha);
    }
  } else if (
    session.tool === 'water' &&
    !session.clearWaterMode &&
    !session.waterLiftMode &&
    session.onLiveWetPigment &&
    paperWet > 0.05
  ) {
    const fluidAlpha = clamp(finalAlpha * session.opacity, 0.02, 1);
    let injectedCount = 0;
    for (let i = 0; i < symCount; i++) {
      const ptx = symPoints ? symPoints[i].x : dabX;
      const pty = symPoints ? symPoints[i].y : dabY;
      if (session.onLiveWetPigment(ptx, pty, radius, activeHex, fluidAlpha, session.wetness)) {
        injectedCount++;
      }
    }
    if (injectedCount > 0) {
      session.hasLiveWetInjected = true;
      const dryHandoff = 1 - clamp((paperWet - 0.06) * 1.45, 0, 1);
      if (dryHandoff <= 0.02) {
        // 100% inside active wet paper: fluid sim renders the live bloom directly
        for (let i = 0; i < symCount; i++) {
          const ptx = symPoints ? symPoints[i].x : dabX;
          const pty = symPoints ? symPoints[i].y : dabY;
          expandBoundsForPoint(session, ptx, pty, radius + 6);
        }
        session.stampIndex++;
        return;
      }
      dabDrawAlpha = finalAlpha * dryHandoff;
    }
  }

  // Real-time oil bristle reservoir & 3D impasto activation
  const impastoDepth = clamp(
    sp.impastoDepth ?? (session.tool === 'oil' ? 0.42 : 0),
    0,
    1
  );
  const useOilImpasto =
    !isEraser &&
    !session.clearWaterMode &&
    !session.waterLiftMode &&
    !session.multiColorEnabled &&
    radius >= 3.2 &&
    (session.tool === 'oil' || impastoDepth > 0.06);
  let activeBristleRes: BristleReservoir | null = null;
  if (useOilImpasto) {
    activeBristleRes = ensureBristleReservoir(session, session.color);
    updateBristleReservoir(session, activeBristleRes, dabX, dabY, segAngle, radius, distance, safeP);
  }

  // Fast direct path when no grain tooth, dual brush mask, or oil impasto reservoir is active.
  // Note: Eraser strokes always accumulate their alpha mask onto a blank live/mask buffer via
  // source-over; the layer compositor applies `destination-out` when subtracting the stroke mask.
  if (!useGrain && !useDual && !useOilImpasto) {
    const useSolidTinyDot = !tipCanvas && radius <= 4 && hardness >= 0.9 && roundness >= 0.995;
    const fastTip = useSolidTinyDot
      ? null
      : tipCanvas ?? getCachedRadialTip(radius, hardness, activeHex, rgb);
    const drawAlpha =
      alphaComp > 1.02 && dabDrawAlpha < 0.999
        ? clamp(1 - Math.pow(1 - dabDrawAlpha, Math.min(6, alphaComp)), 0.01, 1)
        : dabDrawAlpha;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.globalAlpha = drawAlpha;
    const tipAspect = fastTip ? fastTip.height / Math.max(1, fastTip.width) : 1;
    const directHalfExtent = fastTip ? Math.max(radius, radius * tipAspect) : radius;
    const tipW = radius * 2;
    const tipH = tipW * tipAspect;
    const dotR = Math.max(0.45, radius);
    if (useSolidTinyDot) {
      ctx.fillStyle = activeHex;
    }
    const needsTransform = roundness < 0.995;
    for (let i = 0; i < symCount; i++) {
      const ptx = symPoints ? symPoints[i].x : dabX;
      const pty = symPoints ? symPoints[i].y : dabY;
      const ang = symAngles ? symAngles[i] : baseAngle;
      expandBoundsForPoint(session, ptx, pty, directHalfExtent + 4);
      if (useSolidTinyDot) {
        ctx.beginPath();
        ctx.arc(ptx, pty, dotR, 0, Math.PI * 2);
        ctx.fill();
      } else if (ang === 0 && !needsTransform) {
        if (fastTip) {
          ctx.drawImage(fastTip, ptx - radius, pty - tipH * 0.5, tipW, tipH);
        } else {
          ctx.translate(ptx, pty);
          drawRadialTip(ctx, radius, hardness, rgb);
          ctx.translate(-ptx, -pty);
        }
      } else {
        ctx.save();
        ctx.translate(ptx, pty);
        if (ang !== 0) ctx.rotate(ang);
        if (needsTransform) ctx.scale(1, roundness);
        if (fastTip) {
          ctx.drawImage(fastTip, -radius, -tipH * 0.5, tipW, tipH);
        } else {
          drawRadialTip(ctx, radius, hardness, rgb);
        }
        ctx.restore();
      }
    }
    ctx.restore();
    session.stampIndex++;
    return;
  }

  // 100% GPU-accelerated tiered scratch path for world-locked seamless paper grain and/or dual brush masking
  const tipAspectPad = tipCanvas
    ? Math.max(1, tipCanvas.height / Math.max(1, tipCanvas.width), tipCanvas.width / Math.max(1, tipCanvas.height))
    : 1;
  const fullDim = Math.max(10, Math.ceil(radius * 2.35 * Math.min(1.8, tipAspectPad)) + 6);
  const dim = Math.min(SCRATCH_CAP, fullDim);
  const scratchBundle = ensureTieredDabScratch(dim);
  if (!scratchBundle) return;
  const { canvas: scratch, ctx: sctx, tierSize, tierIdx } = scratchBundle;
  const blitScale = fullDim / dim;
  const localR = radius / blitScale;
  const half = dim * 0.5;

  const grainField = useGrain
    ? customGrainUrl
      ? getCustomGrainField(customGrainUrl) ?? (grainId ? getGrainField(grainId) : null)
      : grainId
      ? getGrainField(grainId)
      : null
    : null;
  const grainPatternKey =
    customGrainUrl && grainField
      ? `cg:${customGrainUrl.length}:${customGrainUrl.slice(-28)}`
      : grainId ?? '';
  const rawGrainScale = isPaperToothEraser
    ? isKneadedEraser
      ? 0.96
      : 1.0
    : Math.max(0.2, sp.grainScale ?? 1);
  // Keep spray speckle visually balanced from 12px up to 380px
  const sizeAwareGrainScale =
    grainId === 'noiseSpeckleGrit'
      ? clamp(rawGrainScale * (0.85 + Math.max(0, session.size - 24) / 220), 0.75, 2.2)
      : rawGrainScale;
  const invGrainScale = 1.1 / sizeAwareGrainScale;
  const grainStep = blitScale * invGrainScale;
  const isTactileDryTool =
    isGraphiteMedium || session.tool === 'charcoal' || session.tool === 'pastel' || session.tool === 'crayon';
  const grainContrast = isPaperToothEraser
    ? isKneadedEraser
      ? 1.44
      : 1.54
    : clamp((sp.grainContrast ?? 1.2) * (isTactileDryTool ? 1.16 : isWatercolorPigment ? 1.14 : 1.0), 0.4, 3);
  const grainBrightness = isPaperToothEraser ? 0 : clamp(sp.grainBrightness ?? 0, -0.5, 0.5);
  const toothSoftness = isPaperToothEraser
    ? isKneadedEraser
      ? 0.42
      : 0.34
    : clamp((sp.toothSoftness ?? 0.3) * (isTactileDryTool ? 0.84 : 1.0), 0.02, 1);
  const grainDepthMin = isPaperToothEraser ? 0.14 : clamp(sp.grainDepthMin ?? 0, 0, grainDepth);
  const effDepth = clamp(grainDepth + velDryBreak * velNorm * 0.34, 0, 1);

  // Pre-resolve the cached GPU grain CanvasPattern once per dab (shared across all symmetry points)
  let grainPattern: CanvasPattern | null = null;
  if (grainField && grainPatternKey) {
    const useGraphiteToothCurve = isTactileDryTool || isPaperToothEraser;
    const tinyGrainAtten = useGraphiteToothCurve
      ? 0.74 + 0.26 * smoothstepRange(0.7, 3.2, radius)
      : 0.48 + 0.52 * smoothstepRange(1.0, 5.0, radius);
    const pressureDepthDrop = useGraphiteToothCurve ? 0.18 : 0.34;
    const activeDepth = clamp(
      (grainDepthMin +
        (effDepth - grainDepthMin) * (1 - safeP * pressureDepthDrop + velDryBreak * velNorm * 0.38)) *
        tinyGrainAtten,
      0,
      1
    );
    if (activeDepth > 0.001) {
      const dryThreshold = useGraphiteToothCurve
        ? clamp(0.66 - safeP * 0.45 + velDryBreak * velNorm * 0.24, 0.18, 0.70)
        : clamp(0.56 - safeP * 0.66 + velDryBreak * velNorm * 0.26, -0.15, 0.58);
      const wetBlend = smoothstepRange(0.32, 0.82, session.wetness);
      grainPattern = getGrainMaskPattern(
        grainPatternKey,
        grainField,
        grainContrast,
        grainBrightness,
        toothSoftness,
        wetBlend,
        activeDepth,
        dryThreshold,
        sctx,
        tierIdx
      );
    }
  }

  const drawHalf = dim * blitScale * 0.5;
  const scratchBoundHalf = Math.max(radius, drawHalf);
  const maxSafeTipSpan = Math.max(2, dim - 4);
  const fSize = grainField ? grainField.size : 256;
  const jU = session.grainOffsetX * fSize;
  const jV = session.grainOffsetY * fSize;
  const patScale = 1 / grainStep;

  const scratchAlpha =
    alphaComp > 1.02 && dabDrawAlpha < 0.999
      ? clamp(1 - Math.pow(1 - dabDrawAlpha, Math.min(6, alphaComp)), 0.01, 1)
      : dabDrawAlpha;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.globalAlpha = scratchAlpha;

  for (let i = 0; i < symCount; i++) {
    const ptx = symPoints ? symPoints[i].x : dabX;
    const pty = symPoints ? symPoints[i].y : dabY;
    const ang = symAngles ? symAngles[i] : baseAngle;
    expandBoundsForPoint(session, ptx, pty, scratchBoundHalf + 4);

    // Wipe the full extent ever touched by prior larger dabs (plus resampling margin) so
    // drawImage filtering can never bleed stale pixels from x>=dim / y>=dim.
    const clearDim = Math.min(tierSize, Math.max(dim + 4, scratchBundle.dirtyDim));
    sctx.clearRect(0, 0, clearDim, clearDim);
    scratchBundle.dirtyDim = Math.min(tierSize, dim + 2);

    let drawnMaxRadius = Math.min(localR, Math.max(1, half - 2));
    sctx.save();
    if (localR > half - 2) {
      sctx.beginPath();
      sctx.rect(0, 0, dim, dim);
      sctx.clip();
    }
    sctx.translate(half, half);
    sctx.rotate(ang);
    if (roundness < 0.995) sctx.scale(1, roundness);
    if (tipCanvas) {
      const aspect = tipCanvas.height / Math.max(1, tipCanvas.width);
      const rawW = localR * 2;
      const rawH = rawW * aspect;
      const fit = Math.min(1, maxSafeTipSpan / Math.max(1, rawW, rawH));
      const w = rawW * fit;
      const h = rawH * fit;
      drawnMaxRadius = Math.min(half, Math.hypot(w, h * roundness) * 0.5);
      sctx.drawImage(tipCanvas, -w * 0.5, -h * 0.5, w, h);
    } else {
      drawRadialTip(sctx, drawnMaxRadius, hardness, rgb);
    }
    sctx.restore();

    if (useOilImpasto && activeBristleRes) {
      drawOilBristleImpastoOverlay(
        sctx,
        activeBristleRes,
        half,
        drawnMaxRadius,
        ang,
        roundness,
        impastoDepth,
        safeP,
        sp.proceduralTipId === 'paletteKnifeBlade'
      );
    }

    if (useDual) {
      const dualCanvas = sp.dualTipImageDataUrl
        ? getTintedCustomTip(sp.dualTipImageDataUrl, activeHex)
        : sp.dualTipId
        ? getTintedProceduralTip(sp.dualTipId, activeHex, tipMipTier)
        : null;
      if (dualCanvas) {
        const dScale = clamp(sp.dualScale ?? 1, 0.2, 3);
        const dAspect = dualCanvas.height / Math.max(1, dualCanvas.width);
        const rawDW = localR * 2 * dScale;
        const rawDH = rawDW * dAspect;
        const dFit = Math.min(1, maxSafeTipSpan / Math.max(1, rawDW, rawDH));
        const dW = rawDW * dFit;
        const dH = rawDH * dFit;
        sctx.save();
        if (dFit < 1 || rawDW > dim - 2 || rawDH > dim - 2) {
          sctx.beginPath();
          sctx.rect(0, 0, dim, dim);
          sctx.clip();
        }
        sctx.globalCompositeOperation = sp.dualCombineMode === 'subtract' ? 'destination-out' : 'destination-in';
        sctx.translate(half, half);
        sctx.rotate(ang);
        sctx.drawImage(dualCanvas, -dW * 0.5, -dH * 0.5, dW, dH);
        sctx.restore();
      }
    }

    let blitX = 0;
    let blitY = 0;
    let blitW = dim;
    let blitH = dim;

    if (grainPattern) {
      const boxHalf = Math.min(half, Math.ceil(Math.max(localR * 1.24, drawnMaxRadius)) + 3);
      const bx0 = Math.max(0, Math.floor(half - boxHalf));
      const by0 = Math.max(0, Math.floor(half - boxHalf));
      const bw = Math.min(dim - bx0, Math.ceil(boxHalf * 2));
      const bh = Math.min(dim - by0, Math.ceil(boxHalf * 2));

      if (bw > 0 && bh > 0) {
        blitX = bx0;
        blitY = by0;
        blitW = bw;
        blitH = bh;

        const rawGx = ptx * invGrainScale + jU;
        const rawGy = pty * invGrainScale + jV;
        const modGx = ((rawGx % fSize) + fSize) % fSize;
        const modGy = ((rawGy % fSize) + fSize) % fSize;
        const patOffX = half - modGx * patScale;
        const patOffY = half - modGy * patScale;

        sctx.save();
        sctx.beginPath();
        sctx.rect(bx0, by0, bw, bh);
        sctx.clip();
        sctx.globalCompositeOperation = 'destination-in';
        sctx.translate(patOffX, patOffY);
        sctx.scale(patScale, patScale);
        sctx.fillStyle = grainPattern;
        sctx.fillRect(
          (bx0 - patOffX) * grainStep - 1,
          (by0 - patOffY) * grainStep - 1,
          bw * grainStep + 2,
          bh * grainStep + 2
        );
        sctx.restore();
      }
    }

    ctx.drawImage(
      scratch,
      blitX,
      blitY,
      blitW,
      blitH,
      ptx - drawHalf + blitX * blitScale,
      pty - drawHalf + blitY * blitScale,
      blitW * blitScale,
      blitH * blitScale
    );
  }
  ctx.restore();
  session.stampIndex++;
}

function getStepSpacing(session: ActiveStrokeSession): number {
  const sp = session.shaderParams;
  const frac = sp?.enabled && sp.spacing > 0 ? sp.spacing : 0.06;
  const vpScale = session.viewportScale && session.viewportScale > 0 ? session.viewportScale : 1;
  const screenMinCanvasStep =
    vpScale < 1 ? Math.min(session.size * 0.28, 0.5 / vpScale) : 0.5;
  return Math.max(screenMinCanvasStep, session.size * clamp(frac, 0.02, 2.0));
}

/* ─── Stroke Lifecycle API ─── */

export function stampInitialPoint(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession
): void {
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  const dwellBoost = 1 + clamp(sp.entryDwell ?? 0, 0, 1) * 0.28;
  if (session.smoothInkActive) {
    const { r, a } = computeSmoothInkMetrics(session, session.lastPoint.pressure, 0, dwellBoost, 0);
    drawSmoothInkDot(ctx, session, session.lastPoint.x, session.lastPoint.y, r, a);
    session.smoothInkLast = { x: session.lastPoint.x, y: session.lastPoint.y, r, a };
    session.smoothInkMid = undefined;
    session.stampIndex++;
    session.strokeStampCount = 1;
    return;
  }
  renderDab(
    ctx,
    session,
    session.lastPoint.x,
    session.lastPoint.y,
    session.lastPoint.pressure,
    session.lastAngle,
    0,
    0,
    dwellBoost
  );
  session.strokeStampCount = 1;
}

export function renderStrokeSegment(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  rawX: number,
  rawY: number,
  rawPressure: number,
  timestamp: number,
  wetSampleHex?: string | null,
  stylusSample?: SPenInputSample
): void {
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return;
  session.lastRaw = { x: rawX, y: rawY };

  const rawDt = timestamp - session.lastPoint.timestamp;
  const dt = clamp(Number.isFinite(rawDt) && rawDt > 0 ? rawDt : 8, 1, 64);

  if (session.pointerType === 'pen' && stylusSample) {
    const tilt = computeSPenTiltMetrics(stylusSample.tiltX, stylusSample.tiltY);
    const tiltAlpha = 1 - Math.exp(-dt / 22);
    session.smoothedTiltMag = session.smoothedTiltMag + (tilt.tiltMag - session.smoothedTiltMag) * tiltAlpha;
    if (tilt.tiltDeg > 10) {
      const delta = Math.atan2(
        Math.sin(tilt.azimuthRad - session.tiltAzimuthRad),
        Math.cos(tilt.azimuthRad - session.tiltAzimuthRad)
      );
      const azAlpha = 1 - Math.exp(-dt / 26);
      session.tiltAzimuthRad += delta * azAlpha;
    }
    if (typeof stylusSample.twist === 'number') {
      session.barrelTwistRad = (stylusSample.twist * Math.PI) / 180;
    }
  }

  // Pull-string rope stabilizer
  let x = rawX;
  let y = rawY;
  if (session.ropeRadius > 0.5) {
    session.ropeRawX = rawX;
    session.ropeRawY = rawY;
    const rdx = rawX - session.ropeX;
    const rdy = rawY - session.ropeY;
    const rdist = Math.hypot(rdx, rdy);
    if (rdist > session.ropeRadius) {
      const pull = rdist - session.ropeRadius;
      session.ropeX += (rdx / rdist) * pull;
      session.ropeY += (rdy / rdist) * pull;
      session.ropePulled = true;
    } else if (!session.ropePulled) {
      return;
    }
    x = session.ropeX;
    y = session.ropeY;
  }

  // Time-normalized low-pass smoothing so 60Hz, 120Hz, and 240Hz S-Pen tablets track identically:
  // raw drawing brushes (<=0.04) track 1:1 with zero lag, while fluid painting/inking brushes glide smoothly.
  const effectiveSmooth = clamp(Math.max(session.smoothing, session.streamline * 0.82), 0, 0.92);
  const baseLerp = effectiveSmooth <= 0.04 ? 1 : clamp(1 - effectiveSmooth * 0.74, 0.16, 1);
  const lerp =
    baseLerp >= 0.999 ? 1 : clamp(1 - Math.pow(1 - baseLerp, dt / 8.33), 0.12, 1);
  const sx = session.lastPoint.x + (x - session.lastPoint.x) * lerp;
  const sy = session.lastPoint.y + (y - session.lastPoint.y) * lerp;

  const dx = sx - session.lastPoint.x;
  const dy = sy - session.lastPoint.y;
  const dist = Math.hypot(dx, dy);
  const vpScale = session.viewportScale && session.viewportScale > 0 ? session.viewportScale : 1;
  const minDist = vpScale > 1.5 ? Math.max(0.08, 0.25 / vpScale) : 0.25;
  if (dist < minDist) return;

  const instVel = Math.min(8, dist / dt);
  const velAlpha = 1 - Math.exp(-dt / 28);
  session.smoothedVelocity = session.smoothedVelocity + (instVel - session.smoothedVelocity) * velAlpha;

  const isZeroPenLiftSample =
    session.pointerType === 'pen' &&
    session.sPenPressureEnabled &&
    (!Number.isFinite(rawPressure) || rawPressure <= 0);
  const targetP = isZeroPenLiftSample
    ? session.smoothedPressure
    : mapInputPressure(
        rawPressure,
        session.pointerType,
        session.sPenPressureEnabled,
        session.sPenPressureCurve
      );
  const prevP = session.smoothedPressure;
  // Time-normalized pressure filter: damps initial EMR contact spike on first 2 stamps,
  // responds briskly on liftoff so S-Pen tapers stay crisp and expressive at 120Hz/240Hz.
  const isInitialContactSpike =
    session.pointerType === 'pen' && session.strokeStampCount <= 2 && targetP > prevP + 0.18;
  const pressureTau =
    session.pointerType === 'pen'
      ? isInitialContactSpike
        ? 22
        : targetP < prevP
        ? 8.5
        : 12.5
      : 18;
  const pLerp = clamp(1 - Math.exp(-dt / pressureTau), 0.14, 0.92);
  const nextP = prevP * (1 - pLerp) + targetP * pLerp;
  session.smoothedPressure = nextP;

  if (wetSampleHex && session.mixSpeed > 0.04) {
    session.activeColor = session.pigmentMixing
      ? mixKubelkaMunkHex(session.activeColor, wetSampleHex, session.mixSpeed * 0.2)
      : mixHexColors(session.activeColor, wetSampleHex, session.mixSpeed * 0.2);
  }

  const segAngle = Math.atan2(dy, dx);
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  const isScatter = Math.max(sp.scatter ?? 0, session.scatterRandomness) > 0.02;
  const spacing = getStepSpacing(session);
  const rawSteps = Math.max(1, Math.ceil(dist / spacing));
  let steps: number;
  if (session.smoothInkActive) {
    steps = Math.max(1, Math.min(16, rawSteps));
  } else if (isScatter) {
    steps = Math.max(1, Math.min(96, rawSteps));
  } else {
    // Preserve >=72% dab overlap on fast flicks so strokes never break into dotted beads.
    const maxContinuousGap = Math.max(0.55, session.size * 0.28);
    const minSolidSteps = Math.ceil(dist / maxContinuousGap);
    const preferredSteps = Math.min(rawSteps, 96);
    steps = Math.max(1, Math.min(360, Math.max(minSolidSteps, preferredSteps)));
  }
  const alphaComp =
    !session.smoothInkActive && !isScatter && steps < rawSteps
      ? (dist / steps) / spacing
      : 1;

  const startX = session.lastPoint.x;
  const startY = session.lastPoint.y;
  const startDist = session.totalDistance;
  const prevRingNode: CatmullRomNode | null =
    session.catmullRing.length >= 2
      ? session.catmullRing[session.catmullRing.length - 2]
      : null;
  const prevPrevP = prevRingNode ? prevRingNode.pressure : prevP;

  if (session.smoothInkActive) {
    const { r: nextR, a: nextA } = computeSmoothInkMetrics(
      session,
      nextP,
      session.smoothedVelocity,
      1,
      startDist + dist
    );
    const prev = session.smoothInkLast ?? {
      x: startX,
      y: startY,
      r: nextR,
      a: nextA,
    };
    const midP = interpolateCalligraphicPressure(prevPrevP, prevP, nextP, 0.5);
    const { r: midCurveR, a: midCurveA } = computeSmoothInkMetrics(
      session,
      midP,
      session.smoothedVelocity,
      1,
      startDist + dist * 0.5
    );
    const mid = {
      x: (prev.x + sx) * 0.5,
      y: (prev.y + sy) * 0.5,
      r: (prev.r + nextR) * 0.35 + midCurveR * 0.65,
      a: (prev.a + nextA) * 0.35 + midCurveA * 0.65,
    };
    if (!session.smoothInkMid) {
      drawSmoothInkSegment(ctx, session, prev, null, mid);
    } else {
      drawSmoothInkSegment(ctx, session, session.smoothInkMid, prev, mid);
    }
    session.smoothInkMid = mid;
    session.smoothInkLast = { x: sx, y: sy, r: nextR, a: nextA };
    session.stampIndex++;
    session.lastAngle = segAngle;
    session.totalDistance += dist;
    session.lastPoint = { x: sx, y: sy, pressure: nextP, timestamp };
    session.lastVelocity = { vx: dx / dt, vy: dy / dt };
    session.strokeStampCount += steps;
    session.catmullRing.push({
      x: sx,
      y: sy,
      pressure: nextP,
      tiltMag: session.smoothedTiltMag,
      velocity: session.smoothedVelocity,
    });
    if (session.catmullRing.length > 4) session.catmullRing.shift();
    session.recordedPoints.push({
      x: sx,
      y: sy,
      p: nextP,
      t: timestamp,
      tiltMag: session.smoothedTiltMag,
    });
    return;
  }

  // Centripetal Catmull-Rom cubic spline smoothing for calligraphic/streamlined brushes:
  // keeps raw sketching (smoothing/streamline < 0.08) 1:1 linear while giving curved sweeps
  // mathematically loop-free cubic geometry, analytical tangent rotation, and monotone Hermite pressure.
  const splineDrive = Math.max(session.streamline, session.smoothing * 0.8);
  let useCatmull = false;
  let curveBlend = 0;
  let p0x = startX;
  let p0y = startY;
  let p3x = sx + dx;
  let p3y = sy + dy;

  if (splineDrive >= 0.08 && prevRingNode && dist >= 1.0) {
    const curUx = dx / dist;
    const curUy = dy / dist;
    const prevDx = startX - prevRingNode.x;
    const prevDy = startY - prevRingNode.y;
    const prevLen = Math.hypot(prevDx, prevDy);
    if (prevLen >= 0.5) {
      const prevUx = prevDx / prevLen;
      const prevUy = prevDy / prevLen;
      const align = prevUx * curUx + prevUy * curUy;
      if (align > 0.08) {
        p0x = prevRingNode.x;
        p0y = prevRingNode.y;
        // Velocity-damped virtual lookahead endpoint for zero-lag C1 continuity
        const lookScale = 0.72 + clamp(splineDrive, 0, 1) * 0.25;
        p3x = sx + (dx * 0.82 + prevUx * dist * 0.18) * lookScale;
        p3y = sy + (dy * 0.82 + prevUy * dist * 0.18) * lookScale;
        curveBlend = clamp((splineDrive - 0.06) / 0.52, 0, 1) * smoothstepRange(0.08, 0.55, align);
        useCatmull = curveBlend > 0.02;
      }
    }
  }

  let endAngle = segAngle;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const linX = startX + dx * t;
    const linY = startY + dy * t;
    let px = linX;
    let py = linY;
    let dabAngle = segAngle;
    if (useCatmull) {
      const cr = evaluateCentripetalCatmullRom(p0x, p0y, startX, startY, sx, sy, p3x, p3y, t);
      px = linX + (cr.x - linX) * curveBlend;
      py = linY + (cr.y - linY) * curveBlend;
      const btx = dx * (1 - curveBlend) + cr.tx * curveBlend;
      const bty = dy * (1 - curveBlend) + cr.ty * curveBlend;
      if (btx * btx + bty * bty > 0.0001) {
        dabAngle = Math.atan2(bty, btx);
      }
    }
    if (i === steps) endAngle = dabAngle;
    const pp = interpolateCalligraphicPressure(prevPrevP, prevP, nextP, t);
    renderDab(
      ctx,
      session,
      px,
      py,
      pp,
      dabAngle,
      session.smoothedVelocity,
      startDist + dist * t,
      1,
      alphaComp
    );
  }

  session.lastAngle = endAngle;
  session.totalDistance += dist;
  session.lastPoint = { x: sx, y: sy, pressure: nextP, timestamp };
  session.lastVelocity = { vx: dx / dt, vy: dy / dt };
  session.strokeStampCount += steps;
  session.catmullRing.push({
    x: sx,
    y: sy,
    pressure: nextP,
    tiltMag: session.smoothedTiltMag,
    velocity: session.smoothedVelocity,
  });
  if (session.catmullRing.length > 4) session.catmullRing.shift();
  session.recordedPoints.push({
    x: sx,
    y: sy,
    p: nextP,
    t: timestamp,
    tiltMag: session.smoothedTiltMag,
  });
}

export function finishStrokeTaper(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession
): void {
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;

  if (session.smoothInkActive) {
    if (session.smoothInkMid && session.smoothInkLast) {
      drawSmoothInkSegment(ctx, session, session.smoothInkMid, null, session.smoothInkLast);
      session.smoothInkMid = session.smoothInkLast;
    }
    if ((sp.exitDwell ?? 0) > 0.05) {
      const dwellBoost = 1 + clamp(sp.exitDwell ?? 0, 0, 1) * 0.28;
      const { r, a } = computeSmoothInkMetrics(
        session,
        session.lastPoint.pressure,
        0,
        dwellBoost,
        session.totalDistance
      );
      drawSmoothInkDot(ctx, session, session.lastPoint.x, session.lastPoint.y, r, a);
      return;
    }
    if (session.ropeRadius <= 0.5 && session.strokeStampCount >= 1) {
      const gapDx = session.lastRaw.x - session.lastPoint.x;
      const gapDy = session.lastRaw.y - session.lastPoint.y;
      const gapDist = Math.hypot(gapDx, gapDy);
      const maxClose = Math.min(28, Math.max(8, session.size * 1.25));
      if (gapDist >= 0.35 && gapDist <= maxClose) {
        const liftFactor =
          session.taper > 0.04 ? clamp(1 - session.taper * 0.45, 0.35, 1) : 1;
        const endP = Math.max(0.05, session.lastPoint.pressure * liftFactor);
        const { r: endR, a: endA } = computeSmoothInkMetrics(
          session,
          endP,
          session.smoothedVelocity,
          1,
          session.totalDistance + gapDist
        );
        const fromPt = session.smoothInkLast ?? {
          x: session.lastPoint.x,
          y: session.lastPoint.y,
          r: endR,
          a: endA,
        };
        const toPt = { x: session.lastRaw.x, y: session.lastRaw.y, r: endR, a: endA };
        drawSmoothInkSegment(ctx, session, fromPt, null, toPt);
        session.smoothInkLast = toPt;
        session.smoothInkMid = toPt;
        session.lastPoint.x = session.lastRaw.x;
        session.lastPoint.y = session.lastRaw.y;
        session.lastPoint.pressure = endP;
        session.lastAngle = Math.atan2(gapDy, gapDx);
        session.totalDistance += gapDist;
      }
    }

    // Velocity-gated calligraphic momentum exit taper (only triggers on an intentional flick, never on a deliberate stop)
    const velNorm = clamp(session.smoothedVelocity / 2.2, 0, 1);
    if (
      session.taper > 0.04 &&
      velNorm > 0.24 &&
      session.strokeStampCount >= 2 &&
      session.totalDistance > Math.max(4, session.size * 0.45)
    ) {
      const flickFactor = smoothstep01((velNorm - 0.24) / 0.56);
      const rawTail =
        session.size *
        (0.24 + session.taper * 0.85 + session.thinness * 0.22) *
        flickFactor;
      const tailLen = clamp(rawTail, 1.5, Math.min(28, session.totalDistance * 0.3));
      const fromPt = session.smoothInkLast ?? {
        x: session.lastPoint.x,
        y: session.lastPoint.y,
        ...computeSmoothInkMetrics(session, session.lastPoint.pressure, session.smoothedVelocity, 1, session.totalDistance),
      };
      const cosA = Math.cos(session.lastAngle);
      const sinA = Math.sin(session.lastAngle);
      const minTipFrac = clamp(1 - session.taper * (0.86 + session.thinness * 0.1), 0.06, 0.7);
      const tipR = Math.max(0.24, fromPt.r * minTipFrac);
      const midR = Math.max(tipR, fromPt.r * (minTipFrac + (1 - minTipFrac) * 0.42));
      const midPt = {
        x: fromPt.x + cosA * tailLen * 0.52,
        y: fromPt.y + sinA * tailLen * 0.52,
        r: midR,
        a: fromPt.a * 0.94,
      };
      const tipPt = {
        x: fromPt.x + cosA * tailLen,
        y: fromPt.y + sinA * tailLen,
        r: tipR,
        a: clamp(fromPt.a * 0.78, 0.05, 1),
      };
      drawSmoothInkSegment(ctx, session, fromPt, midPt, tipPt);
      session.smoothInkLast = tipPt;
      session.smoothInkMid = tipPt;
      session.lastPoint.x = tipPt.x;
      session.lastPoint.y = tipPt.y;
      session.totalDistance += tailLen;
    }
    return;
  }

  if ((sp.exitDwell ?? 0) > 0.05) {
    const dwellBoost = 1 + clamp(sp.exitDwell ?? 0, 0, 1) * 0.28;
    renderDab(
      ctx,
      session,
      session.lastPoint.x,
      session.lastPoint.y,
      session.lastPoint.pressure,
      session.lastAngle,
      0,
      session.totalDistance,
      dwellBoost
    );
    return;
  }

  // 1. Close any small smoothing-lag gap cleanly to the lift point
  if (session.ropeRadius <= 0.5 && session.strokeStampCount >= 1) {
    const gapDx = session.lastRaw.x - session.lastPoint.x;
    const gapDy = session.lastRaw.y - session.lastPoint.y;
    const gapDist = Math.hypot(gapDx, gapDy);
    const maxClose = Math.min(28, Math.max(8, session.size * 1.25));
    if (gapDist >= 0.4 && gapDist <= maxClose) {
      const gapAngle = Math.atan2(gapDy, gapDx);
      const spacing = getStepSpacing(session);
      const steps = Math.max(1, Math.min(24, Math.ceil(gapDist / spacing)));
      const startP = Math.max(session.lastPoint.pressure, 0.08);
      const liftTaperFactor =
        session.taper > 0.04
          ? clamp(1 - session.taper * 0.48, 0.32, 1)
          : session.pointerType === 'pen' && session.smoothedVelocity > 0.65
          ? 0.62
          : 1;
      const endP = Math.max(0.05, startP * liftTaperFactor);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const ease = smoothstep01(t);
        const stepP = startP + (endP - startP) * ease;
        renderDab(
          ctx,
          session,
          session.lastPoint.x + gapDx * t,
          session.lastPoint.y + gapDy * t,
          stepP,
          gapAngle,
          session.smoothedVelocity,
          session.totalDistance + gapDist * t,
          1
        );
      }
      session.lastPoint.x = session.lastRaw.x;
      session.lastPoint.y = session.lastRaw.y;
      session.lastPoint.pressure = endP;
      session.lastAngle = gapAngle;
      session.totalDistance += gapDist;
    }
  }

  // 2. Velocity-gated calligraphic momentum exit taper tail for dab-rendered brushes
  // Deliberate stops (velNorm <= 0.24) end cleanly under the pen with zero unwanted spike overshoot.
  const dabVelNorm = clamp(session.smoothedVelocity / 2.2, 0, 1);
  if (
    session.taper > 0.04 &&
    dabVelNorm > 0.24 &&
    session.strokeStampCount >= 2 &&
    session.totalDistance > Math.max(4, session.size * 0.45)
  ) {
    const flickFactor = smoothstep01((dabVelNorm - 0.24) / 0.56);
    const rawTail =
      session.size *
      (0.24 + session.taper * 0.82 + session.thinness * 0.22) *
      flickFactor;
    const tailLen = clamp(rawTail, 1.5, Math.min(28, session.totalDistance * 0.3));
    const spacing = Math.min(getStepSpacing(session), Math.max(0.55, session.size * 0.16));
    const steps = clamp(Math.ceil(tailLen / spacing), 2, 20);
    const startX = session.lastPoint.x;
    const startY = session.lastPoint.y;
    const startP = Math.max(session.lastPoint.pressure, 0.06);
    const cosA = Math.cos(session.lastAngle);
    const sinA = Math.sin(session.lastAngle);
    const minTipFrac = clamp(1 - session.taper * (0.86 + session.thinness * 0.1), 0.06, 0.72);
    const endP = Math.max(0.02, startP * minTipFrac);

    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      // Cubic calligraphic decay: glides gently then sharpens cleanly to a fine nib point
      const decay = Math.pow(1 - u, 1.85);
      const stepP = endP + (startP - endP) * decay;
      const tipScale = minTipFrac + (1 - minTipFrac) * decay;
      renderDab(
        ctx,
        session,
        startX + cosA * tailLen * u,
        startY + sinA * tailLen * u,
        stepP,
        session.lastAngle,
        session.smoothedVelocity * (1 + u * 0.35),
        session.totalDistance + tailLen * u,
        tipScale
      );
    }
    session.lastPoint.x = startX + cosA * tailLen;
    session.lastPoint.y = startY + sinA * tailLen;
    session.lastPoint.pressure = endP;
    session.totalDistance += tailLen;
  }
}

export function renderPredictedStrokeTip(
  _dctx: CanvasRenderingContext2D,
  _session: ActiveStrokeSession,
  _predictedPoints: PredictedCanvasPoint[],
  _viewportScale: number
): void {
  // Intentionally disabled: drawing a flat solid vector stroke for predicted events creates
  // a stark untextured sliver ahead of textured, soft, grain, and translucent brushes.
  // Coalesced high-frequency events already render authentic dabs directly onto liveStrokeCanvas.
}

/* ─── Vector & Shape Renderers ─── */

function renderPointsLinear(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  pts: VectorPoint[]
): void {
  if (pts.length === 0) return;
  stampInitialPoint(ctx, session);
  for (let i = 1; i < pts.length; i++) {
    renderStrokeSegment(ctx, session, pts[i].x, pts[i].y, pts[i].p, session.lastPoint.timestamp + 10);
  }
  finishStrokeTaper(ctx, session);
}

function buildShapeStrokeSettings(settings: ToolSettings): ToolSettings {
  // Geometric QuickShapes are already mathematically clean; disabling freehand smoothing,
  // streamline, and pull-string rope avoids endpoint lag and cuts per-frame segment work 4x-15x.
  if (
    (settings.smoothing ?? 0) === 0 &&
    (settings.streamline ?? 0) === 0 &&
    (settings.ropeStabilization ?? 0) === 0
  ) {
    return settings;
  }
  return {
    ...settings,
    smoothing: 0,
    streamline: 0,
    ropeStabilization: 0,
  };
}

export function renderLineShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 1001,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const shapeSettings = buildShapeStrokeSettings(settings);
  const session = createStrokeSession(tool, color, shapeSettings, x0, y0, safeP, 'pen', 1000, canvasWidth, canvasHeight, symmetry, fixedSeed);
  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (dist < 1) {
    stampInitialPoint(ctx, session);
    return session;
  }
  const chordLen = Math.max(24, shapeSettings.size * 1.5);
  const steps = Math.max(2, Math.min(24, Math.ceil(dist / chordLen)));
  stampInitialPoint(ctx, session);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    renderStrokeSegment(ctx, session, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, safeP, session.lastPoint.timestamp + 10);
  }
  finishStrokeTaper(ctx, session);
  return session;
}

export function renderArcShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 1501,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const shapeSettings = buildShapeStrokeSettings(settings);
  const session = createStrokeSession(tool, color, shapeSettings, x0, y0, safeP, 'pen', 1500, canvasWidth, canvasHeight, symmetry, fixedSeed);
  const approxLen =
    Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy);
  if (approxLen < 1) {
    stampInitialPoint(ctx, session);
    return session;
  }
  const chordLen = Math.max(12, shapeSettings.size * 0.65);
  const steps = Math.max(14, Math.min(72, Math.ceil(approxLen / chordLen)));
  stampInitialPoint(ctx, session);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const omt = 1 - t;
    renderStrokeSegment(
      ctx,
      session,
      omt * omt * x0 + 2 * omt * t * cx + t * t * x1,
      omt * omt * y0 + 2 * omt * t * cy + t * t * y1,
      safeP,
      session.lastPoint.timestamp + 10
    );
  }
  finishStrokeTaper(ctx, session);
  return session;
}

export function renderCircleShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  cx: number,
  cy: number,
  radius: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 2001,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const safeR = Math.max(2, radius);
  const shapeSettings = buildShapeStrokeSettings(settings);
  const session = createStrokeSession(tool, color, shapeSettings, cx + safeR, cy, safeP, 'pen', 2000, canvasWidth, canvasHeight, symmetry, fixedSeed);
  const chordLen = Math.max(12, shapeSettings.size * 0.6);
  const steps = Math.max(32, Math.min(108, Math.ceil((2 * Math.PI * safeR) / chordLen)));
  stampInitialPoint(ctx, session);
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    renderStrokeSegment(ctx, session, cx + Math.cos(a) * safeR, cy + Math.sin(a) * safeR, safeP, session.lastPoint.timestamp + 10);
  }
  finishStrokeTaper(ctx, session);
  return session;
}

export function renderOvalShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 2501,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const safeRx = Math.max(2, rx);
  const safeRy = Math.max(2, ry);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const shapeSettings = buildShapeStrokeSettings(settings);
  const session = createStrokeSession(tool, color, shapeSettings, cx + safeRx * cosA, cy + safeRx * sinA, safeP, 'pen', 2500, canvasWidth, canvasHeight, symmetry, fixedSeed);
  const approx = Math.PI * (3 * (safeRx + safeRy) - Math.sqrt((3 * safeRx + safeRy) * (safeRx + 3 * safeRy)));
  const chordLen = Math.max(12, shapeSettings.size * 0.6);
  const steps = Math.max(36, Math.min(116, Math.ceil(approx / chordLen)));
  stampInitialPoint(ctx, session);
  for (let i = 1; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const lx = Math.cos(t) * safeRx;
    const ly = Math.sin(t) * safeRy;
    renderStrokeSegment(ctx, session, cx + lx * cosA - ly * sinA, cy + lx * sinA + ly * cosA, safeP, session.lastPoint.timestamp + 10);
  }
  finishStrokeTaper(ctx, session);
  return session;
}

export function renderPolygonShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  vertices: { x: number; y: number }[],
  closed = true,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 3001,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const first = vertices[0] ?? { x: 0, y: 0 };
  const shapeSettings = buildShapeStrokeSettings(settings);
  const session = createStrokeSession(tool, color, shapeSettings, first.x, first.y, safeP, 'pen', 3000, canvasWidth, canvasHeight, symmetry, fixedSeed);
  if (vertices.length < 2) {
    stampInitialPoint(ctx, session);
    return session;
  }
  const edgeCount = closed ? vertices.length : vertices.length - 1;
  const chordLen = Math.max(24, shapeSettings.size * 1.5);
  stampInitialPoint(ctx, session);
  for (let e = 0; e < edgeCount; e++) {
    const a = vertices[e];
    const b = vertices[(e + 1) % vertices.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.5) continue;
    const steps = Math.max(1, Math.min(20, Math.ceil(len / chordLen)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      renderStrokeSegment(ctx, session, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, safeP, session.lastPoint.timestamp + 8);
    }
  }
  finishStrokeTaper(ctx, session);
  return session;
}

export function renderSmoothedFreehandPoints(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  points: VectorPoint[],
  canvasWidth: number,
  canvasHeight: number,
  symmetry: SymmetryMode,
  fixedSeed: number,
  pointerType = 'pen',
  accessibilityAssist?: StrokeAssistOptions
): ActiveStrokeSession {
  const first = points[0] ?? { x: 0, y: 0, p: 0.8 };
  const session = createStrokeSession(tool, color, settings, first.x, first.y, first.p, pointerType, fixedSeed, canvasWidth, canvasHeight, symmetry, fixedSeed, accessibilityAssist);
  renderPointsLinear(ctx, session, points);
  return session;
}

export function renderVectorStrokeOp(
  ctx: CanvasRenderingContext2D,
  op: VectorStrokeOp,
  canvasWidth: number,
  canvasHeight: number
): ActiveStrokeSession {
  const g = op.geometry;
  if (g.kind === 'line') {
    return renderLineShape(ctx, op.tool, op.color, op.settings, g.x0, g.y0, g.x1, g.y1, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  if (g.kind === 'arc') {
    return renderArcShape(ctx, op.tool, op.color, op.settings, g.x0, g.y0, g.cx, g.cy, g.x1, g.y1, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  if (g.kind === 'circle') {
    return renderCircleShape(ctx, op.tool, op.color, op.settings, g.cx, g.cy, g.radius, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  if (g.kind === 'oval') {
    return renderOvalShape(ctx, op.tool, op.color, op.settings, g.cx, g.cy, g.rx, g.ry, g.angle, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  if (g.kind === 'polygon') {
    return renderPolygonShape(ctx, op.tool, op.color, op.settings, g.vertices, g.closed, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  return renderSmoothedFreehandPoints(ctx, op.tool, op.color, op.settings, g.points, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
}

export function repositionStrokeSession(
  session: ActiveStrokeSession,
  x: number,
  y: number,
  timestamp: number,
  resetDirty = false
): void {
  const dx = x - session.lastPoint.x;
  const dy = y - session.lastPoint.y;
  if (dx * dx + dy * dy > 0.25) {
    session.lastAngle = Math.atan2(dy, dx);
  }
  session.lastPoint = {
    ...session.lastPoint,
    x,
    y,
    timestamp,
  };
  session.lastMid = { x, y };
  session.lastRaw = { x, y };
  session.ropeX = x;
  session.ropeY = y;
  session.ropeRawX = x;
  session.ropeRawY = y;
  session.motionWindow = [{ x, y }];
  session.catmullRing = [
    {
      x,
      y,
      pressure: session.lastPoint.pressure,
      tiltMag: session.smoothedTiltMag,
      velocity: session.smoothedVelocity,
    },
  ];
  if (resetDirty) {
    session.minX = Infinity;
    session.minY = Infinity;
    session.maxX = -Infinity;
    session.maxY = -Infinity;
    session.frameMinX = Infinity;
    session.frameMinY = Infinity;
    session.frameMaxX = -Infinity;
    session.frameMaxY = -Infinity;
    session.recordedPoints = [];
  }
}
