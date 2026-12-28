import {
  BlendToolMode,
  BrushStampStyle,
  BrushToolType,
  DEFAULT_BLEND_SMOOTHING_CURVE,
  DEFAULT_BRUSH_SHADER_PARAMS,
  DirtyRect,
  PaperTextureMode,
  SPenPressureCurve,
  SymmetryMode,
  ToolSettings,
} from '../types/studio';
import { clamp, hexToRgb } from './color';
import { SeamlessGrainId, getSeamlessGrainCanvas } from './brushes';
import { getGlobalCanvasPaperState } from './paperTexture';
import {
  evaluateSPenPressureCurve,
  normalizeSPenHardwarePressure,
} from './sPenUtils';
import {
  BlendSession,
  drawMultiStageBlur,
  get2dCtx,
  getSymmetryPoints,
  mapCanvasPaperToGrain,
  smoothstepRange,
} from './brushEngineTypes';
import {
  drawRadialTip,
  getGrainField,
  getTintedCustomTip,
  getTintedProceduralTip,
} from './brushTipCache';

/* ─── Smudge / Blend Engine ─── */

let blendCarry: HTMLCanvasElement | null = null;
let blendSample: HTMLCanvasElement | null = null;
let blendMask: HTMLCanvasElement | null = null;
let blendDepositMask: HTMLCanvasElement | null = null;
let blendBlur: HTMLCanvasElement | null = null;
let blendBlurMid: HTMLCanvasElement | null = null;
let blendLocal: HTMLCanvasElement | null = null;
const blendGrainPatternCache = new Map<string, HTMLCanvasElement>();

function hashInt2D(x: number, y: number, seed: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function getBlendGrainTile(
  grainId: SeamlessGrainId,
  contrast: number,
  threshold: number,
  softness: number,
  depth: number,
  invertValleys: boolean
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const qC = Math.round(contrast * 10);
  const qT = Math.round(threshold * 16);
  const qS = Math.round(softness * 16);
  const qD = Math.round(depth * 16);
  const key = `${grainId}|${qC}|${qT}|${qS}|${qD}|${invertValleys ? 1 : 0}`;
  const cached = blendGrainPatternCache.get(key);
  if (cached) return cached;

  const field = getGrainField(grainId);
  if (!field) return null;
  const size = field.size;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = get2dCtx(c, false);
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  const out = img.data;
  const data = field.data;
  const cVal = qC / 10;
  const tVal = qT / 16;
  const halfSoft = Math.max(0.03, (qS / 16) * 0.45);
  const lowEdge = tVal - halfSoft;
  const invSpan = 1 / Math.max(0.001, 2 * halfSoft);
  const dVal = qD / 16;
  const floorAlpha = 1 - dVal;

  for (let i = 0; i < data.length; i++) {
    let g = (data[i] - 0.5) * cVal + 0.5;
    g = g < 0 ? 0 : g > 1 ? 1 : g;
    if (invertValleys) g = 1 - g;
    let u = (g - lowEdge) * invSpan;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const smooth = u * u * (3 - 2 * u);
    const alpha = floorAlpha + dVal * smooth;
    const off = i * 4;
    out[off] = 255;
    out[off + 1] = 255;
    out[off + 2] = 255;
    out[off + 3] = (clamp(alpha, 0, 1) * 255 + 0.5) | 0;
  }
  ctx.putImageData(img, 0, 0);
  if (blendGrainPatternCache.size >= 48) {
    const first = blendGrainPatternCache.keys().next().value;
    if (first !== undefined) blendGrainPatternCache.delete(first);
  }
  blendGrainPatternCache.set(key, c);
  return c;
}

export function reseedBlendCarry(
  session: BlendSession,
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number
): void {
  const cctx = session.carryCtx ?? get2dCtx(session.carryCanvas);
  if (!cctx) return;
  const d = session.size;
  const r = d * 0.5;
  const sourceCanvas = session.sampleSourceCanvas ?? ctx.canvas;
  cctx.globalCompositeOperation = 'source-over';
  cctx.globalAlpha = 1;
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = 'low';
  cctx.clearRect(0, 0, d, d);
  const sx = clamp(Math.floor(x - r), 0, session.canvasWidth);
  const sy = clamp(Math.floor(y - r), 0, session.canvasHeight);
  const sx1 = clamp(Math.ceil(x + r), 0, session.canvasWidth);
  const sy1 = clamp(Math.ceil(y + r), 0, session.canvasHeight);
  const sw = sx1 - sx;
  const sh = sy1 - sy;
  if (sw > 0 && sh > 0) {
    cctx.drawImage(sourceCanvas, sx, sy, sw, sh, sx - (x - r), sy - (y - r), sw, sh);
  }
  session.lastX = x;
  session.lastY = y;
  session.hasCarried = true;
}

function ensureCanvasSize(
  canvas: HTMLCanvasElement | null,
  w: number,
  h: number
): HTMLCanvasElement {
  const c = canvas ?? document.createElement('canvas');
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

export function createBlendSession(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  settings: ToolSettings,
  canvasWidth: number,
  canvasHeight: number,
  symmetry: SymmetryMode,
  pointerType = 'touch',
  rawPressure = 0.5,
  sPen?: {
    pressureEnabled?: boolean;
    pressureCurve?: SPenPressureCurve;
    tiltEnabled?: boolean;
    tiltStrength?: number;
  },
  timestamp = performance.now(),
  sampleSourceCanvas?: HTMLCanvasElement | null
): BlendSession {
  const diameter = Math.max(8, Math.ceil(settings.size));
  const r = diameter * 0.5;
  const mode = settings.blendModeType ?? 'smudge';
  const pad = mode === 'soften' || mode === 'watercolor' ? clamp(Math.round(r * 0.45), 6, 48) : 0;
  const localDim = diameter + pad * 2;
  // Stronger Gaussian downscale for optical Blur, gentler wet diffusion for Water Blend
  const blurDim =
    mode === 'soften'
      ? Math.max(3, Math.min(localDim - 2, clamp(Math.round(localDim * 0.14), 3, 28)))
      : Math.max(3, Math.min(localDim - 2, clamp(Math.round(localDim * 0.24), 4, 44)));
  const midDim = Math.max(
    blurDim + 1,
    Math.min(localDim, clamp(Math.round(localDim * 0.46), 6, 88))
  );

  blendCarry = ensureCanvasSize(blendCarry, diameter, diameter);
  blendSample = ensureCanvasSize(blendSample, diameter, diameter);
  blendMask = ensureCanvasSize(blendMask, diameter, diameter);
  blendDepositMask = ensureCanvasSize(blendDepositMask, diameter, diameter);
  blendLocal = ensureCanvasSize(blendLocal, localDim, localDim);
  blendBlur = ensureCanvasSize(blendBlur, blurDim, blurDim);
  blendBlurMid = ensureCanvasSize(blendBlurMid, midDim, midDim);

  const activeSourceCanvas = sampleSourceCanvas ?? ctx.canvas;
  const activeSourceCtx =
    sampleSourceCanvas && sampleSourceCanvas !== ctx.canvas
      ? sampleSourceCanvas.getContext('2d')
      : null;

  const cctx = get2dCtx(blendCarry);
  const sctx = get2dCtx(blendSample);
  const bctx = get2dCtx(blendBlur);
  if (cctx) {
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = 'low';
    cctx.clearRect(0, 0, diameter, diameter);
    const sx = clamp(Math.floor(x - r), 0, canvasWidth);
    const sy = clamp(Math.floor(y - r), 0, canvasHeight);
    const sx1 = clamp(Math.ceil(x + r), 0, canvasWidth);
    const sy1 = clamp(Math.ceil(y + r), 0, canvasHeight);
    const sw = sx1 - sx;
    const sh = sy1 - sy;
    if (sw > 0 && sh > 0) {
      cctx.drawImage(activeSourceCanvas, sx, sy, sw, sh, sx - (x - r), sy - (y - r), sw, sh);
    }
  }
  if (sctx) {
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'low';
    sctx.clearRect(0, 0, diameter, diameter);
  }
  if (bctx) {
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'medium';
    bctx.clearRect(0, 0, blurDim, blurDim);
  }

  return {
    size: diameter,
    strength: clamp(settings.opacity ?? 0.65, 0.12, 0.96),
    mode,
    symmetry,
    canvasWidth,
    canvasHeight,
    lastX: x,
    lastY: y,
    lastTimestamp: timestamp,
    pointerType,
    pressureEnabled: settings.blendPressureEnabled ?? true,
    pressureSensitivity: clamp(settings.blendPressure ?? 0.65, 0, 1),
    smoothing: clamp(settings.smoothing ?? 0.35, 0, 1),
    smoothingCurve: settings.blendSmoothingCurve ?? { ...DEFAULT_BLEND_SMOOTHING_CURVE },
    smoothedPressure: clamp(rawPressure || 0.75, 0.08, 1),
    smoothedVelocity: 0,
    sPenPressureEnabled: sPen?.pressureEnabled ?? true,
    sPenPressureCurve: sPen?.pressureCurve ?? { ...DEFAULT_BLEND_SMOOTHING_CURVE },
    tiltEnabled: sPen?.tiltEnabled ?? false,
    tiltStrength: clamp(sPen?.tiltStrength ?? 0.65, 0, 1),
    carryCanvas: blendCarry,
    sampleCanvas: blendSample,
    blurCanvas: blendBlur,
    carryCtx: cctx,
    sampleCtx: sctx,
    blurCtx: bctx,
    sampleSourceCanvas: sampleSourceCanvas && sampleSourceCanvas !== ctx.canvas ? sampleSourceCanvas : null,
    sampleSourceCtx: activeSourceCtx,
    cachedMaskKey: '',
    hasCarried: true,
    minX: x - r,
    minY: y - r,
    maxX: x + r,
    maxY: y + r,
  };
}

export function applyBlendSegment(
  ctx: CanvasRenderingContext2D,
  session: BlendSession,
  x: number,
  y: number,
  alphaLock: boolean,
  rawPressure?: number,
  timestamp?: number,
  wetFactor = 0,
  tiltMag = 0
): void {
  const lerp = clamp(1 - session.smoothing * 0.68, 0.22, 1);
  const tx = session.lastX + (x - session.lastX) * lerp;
  const ty = session.lastY + (y - session.lastY) * lerp;
  const dx = tx - session.lastX;
  const dy = ty - session.lastY;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.5) return;

  const now = timestamp ?? session.lastTimestamp + 12;
  session.lastTimestamp = now;

  let p = 0.85;
  if (session.pressureEnabled) {
    const baseP =
      session.pointerType === 'pen' && session.sPenPressureEnabled && rawPressure
        ? evaluateSPenPressureCurve(normalizeSPenHardwarePressure(rawPressure), session.sPenPressureCurve)
        : rawPressure ?? 0.8;
    p = clamp(evaluateSPenPressureCurve(clamp(baseP, 0.05, 1), session.smoothingCurve), 0.06, 1);
  }
  session.smoothedPressure = session.smoothedPressure * 0.52 + p * 0.48;

  const d = session.size;
  const r = d * 0.5;
  const mode = session.mode;

  // Distinct spacing per mode — balanced for silky smoothness and 60-120fps mobile responsiveness
  const spacing =
    mode === 'stipple'
      ? Math.max(2.6, Math.min(r * 0.44, 24))
      : mode === 'grain'
      ? Math.max(2.0, Math.min(r * 0.3, 18))
      : mode === 'watercolor'
      ? Math.max(2.0, Math.min(r * 0.28, 18))
      : mode === 'soften'
      ? Math.max(2.2, Math.min(r * 0.3, 20))
      : Math.max(2.0, Math.min(r * 0.26, 18));

  const steps = Math.max(1, Math.min(20, Math.ceil(dist / spacing)));
  const cctx = session.carryCtx ?? get2dCtx(session.carryCanvas);
  const sctx = session.sampleCtx ?? get2dCtx(session.sampleCanvas);
  const mctx = blendMask ? get2dCtx(blendMask) : null;
  const dmctx = blendDepositMask ? get2dCtx(blendDepositMask) : null;
  const lctx = blendLocal ? get2dCtx(blendLocal) : null;
  if (!cctx || !sctx || !mctx) return;

  const pMix = session.pressureEnabled
    ? (1 - session.pressureSensitivity) + session.smoothedPressure * session.pressureSensitivity
    : 1;
  const wetBoost = mode === 'watercolor' ? wetFactor * 0.16 : wetFactor * 0.06;
  const tiltBoost =
    session.tiltEnabled && session.pointerType === 'pen' && tiltMag > 0.14
      ? clamp((tiltMag - 0.14) * (session.tiltStrength ?? 0.65) * 0.2, 0, 0.16)
      : 0;
  const baseStrength = clamp(session.strength * (0.34 + pMix * 0.66) + wetBoost + tiltBoost, 0.08, 0.96);
  const sourceCanvas = session.sampleSourceCanvas ?? ctx.canvas;
  const sourceCtx = session.sampleSourceCtx ?? null;
  const isMultiLayerSample = Boolean(sourceCtx && session.sampleSourceCanvas && session.sampleSourceCanvas !== ctx.canvas);

  // Normalize carry pickup rate so Smudge pulls long silky comet tails while Grain & Stipple refresh crisply
  const stepFrac = clamp(spacing / Math.max(4, r), 0.08, 0.5);
  const smudgePullKeep = clamp(0.65 + baseStrength * 0.3, 0.65, 0.94);
  const carryRefresh =
    mode === 'smudge'
      ? clamp((1 - smudgePullKeep) * (0.55 + stepFrac * 1.1), 0.045, 0.24)
      : mode === 'watercolor'
      ? clamp(0.18 + stepFrac * 0.55, 0.16, 0.42)
      : mode === 'grain'
      ? clamp(0.14 + stepFrac * 0.48, 0.14, 0.34)
      : clamp(0.24 + stepFrac * 0.55, 0.22, 0.46); // stipple

  const isNoSym = session.symmetry === 'off';
  const dirLen = Math.max(0.001, dist);
  const dirUx = dx / dirLen;
  const dirUy = dy / dirLen;
  const pad = mode === 'soften' || mode === 'watercolor' ? clamp(Math.round(r * 0.45), 6, 48) : 0;
  const localDim = d + pad * 2;
  if ((mode === 'soften' || mode === 'watercolor') && blendLocal && (blendLocal.width !== localDim || blendLocal.height !== localDim)) {
    blendLocal.width = localDim;
    blendLocal.height = localDim;
  }

  // Prepare GPU world-locked grain tile once per segment (zero per-pixel CPU loops!)
  let grainPat: CanvasPattern | null = null;
  let grainScale = 1;
  if (mode === 'grain') {
    // High-contrast dry paper tooth: deep valleys stay 0% alpha so paper grain never washes into smooth smudge
    const dryThreshold = clamp(0.58 - pMix * 0.22, 0.34, 0.62);
    const tile = getBlendGrainTile('coldPressWatercolor', 1.75, dryThreshold, 0.24, 1.0, false);
    if (tile) {
      grainPat = mctx.createPattern(tile, 'repeat');
      grainScale = clamp(0.75 + d / 165, 0.75, 2.0);
    }
  } else if (mode === 'watercolor' && dmctx) {
    // High-floor cold-press paper tooth (0.76..1.0) so watercolor grain feels organic without ever punching holes
    const tile = getBlendGrainTile('coldPressWatercolor', 1.15, 0.38, 0.78, 0.24, true);
    if (tile) {
      grainPat = dmctx.createPattern(tile, 'repeat');
      grainScale = clamp(0.9 + d / 160, 0.9, 2.0);
    }
  }

  // Helper to sample padded local region around (px, py) into blendLocal
  const sampleLocalPadded = (px: number, py: number): boolean => {
    if (!lctx || !blendLocal) return false;
    const pr = r + pad;
    const sx = clamp(Math.floor(px - pr), 0, session.canvasWidth);
    const sy = clamp(Math.floor(py - pr), 0, session.canvasHeight);
    const sx1 = clamp(Math.ceil(px + pr), 0, session.canvasWidth);
    const sy1 = clamp(Math.ceil(py + pr), 0, session.canvasHeight);
    const sw = sx1 - sx;
    const sh = sy1 - sy;
    lctx.clearRect(0, 0, localDim, localDim);
    if (sw > 0 && sh > 0) {
      lctx.imageSmoothingEnabled = true;
      lctx.imageSmoothingQuality = 'low';
      lctx.drawImage(sourceCanvas, sx, sy, sw, sh, sx - (px - pr), sy - (py - pr), sw, sh);
      return true;
    }
    return false;
  };

  // Pre-build & cache constant radial masks once per segment instead of rebuilding inside every stamp step
  const smudgeK = clamp(0.32 + baseStrength * 0.54, 0.22, 0.88);
  const blurK = clamp(0.28 + baseStrength * 0.56, 0.22, 0.84);
  const waterK = clamp(0.30 + baseStrength * 0.52, 0.24, 0.84);
  if (mode === 'smudge') {
    const kKey = `smudge:${d}:${Math.round(smudgeK * 40)}`;
    if (session.cachedMaskKey !== kKey) {
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.clearRect(0, 0, d, d);
      const grad = mctx.createRadialGradient(r, r, r * 0.08, r, r, r);
      grad.addColorStop(0, `rgba(255,255,255,${smudgeK.toFixed(3)})`);
      grad.addColorStop(0.58, `rgba(255,255,255,${(smudgeK * 0.62).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = grad;
      mctx.fillRect(0, 0, d, d);
      session.cachedMaskKey = kKey;
    }
  } else if (mode === 'soften') {
    const kKey = `soften:${d}:${Math.round(blurK * 40)}`;
    if (session.cachedMaskKey !== kKey) {
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.clearRect(0, 0, d, d);
      const grad = mctx.createRadialGradient(r, r, r * 0.04, r, r, r);
      grad.addColorStop(0, `rgba(255,255,255,${blurK.toFixed(3)})`);
      grad.addColorStop(0.52, `rgba(255,255,255,${(blurK * 0.54).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = grad;
      mctx.fillRect(0, 0, d, d);
      session.cachedMaskKey = kKey;
    }
  } else if (mode === 'watercolor' && dmctx) {
    const kKey = `watercolor:${d}:${Math.round(waterK * 40)}`;
    if (session.cachedMaskKey !== kKey) {
      // Soft, full-bodied watercolor wet brush profile (never hollow, never erases holes!)
      dmctx.globalCompositeOperation = 'source-over';
      dmctx.globalAlpha = 1;
      dmctx.clearRect(0, 0, d, d);
      const grad = dmctx.createRadialGradient(r, r, r * 0.05, r, r, r);
      grad.addColorStop(0, `rgba(255,255,255,${waterK.toFixed(3)})`);
      grad.addColorStop(0.56, `rgba(255,255,255,${(waterK * 0.82).toFixed(3)})`);
      grad.addColorStop(0.84, `rgba(255,255,255,${(waterK * 0.44).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      dmctx.fillStyle = grad;
      dmctx.fillRect(0, 0, d, d);
      session.cachedMaskKey = kKey;
    }
  } else {
    session.cachedMaskKey = '';
  }

  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'low';
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = 'low';
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'low';
  if (isMultiLayerSample && sourceCtx) {
    sourceCtx.save();
    sourceCtx.imageSmoothingEnabled = true;
    sourceCtx.imageSmoothingQuality = 'low';
  }

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const cx = session.lastX + dx * t;
    const cy = session.lastY + dy * t;
    const sampleSX = clamp(Math.floor(cx - r), 0, session.canvasWidth);
    const sampleSY = clamp(Math.floor(cy - r), 0, session.canvasHeight);
    const sampleSX1 = clamp(Math.ceil(cx + r), 0, session.canvasWidth);
    const sampleSY1 = clamp(Math.ceil(cy + r), 0, session.canvasHeight);
    const sampleSW = sampleSX1 - sampleSX;
    const sampleSH = sampleSY1 - sampleSY;

    sctx.globalCompositeOperation = 'source-over';
    sctx.globalAlpha = 1;
    sctx.clearRect(0, 0, d, d);

    if (mode !== 'smudge' && mode !== 'soften') {
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.clearRect(0, 0, d, d);
    }

    let useWaterComposite = false;

    if (mode === 'soften') {
      // ─── BLUR: True in-place optical Gaussian blur (zero sideways pigment dragging) ───
      // Uses cached radial mask + exact premultiplied lerp so hard opaque edges dissolve smoothly on both sides!
      const blurAtPoint = (px: number, py: number) => {
        sctx.globalCompositeOperation = 'source-over';
        sctx.clearRect(0, 0, d, d);
        if (sampleLocalPadded(px, py) && blendLocal && blendBlurMid) {
          drawMultiStageBlur(blendLocal, localDim, localDim, blendBlurMid, session.blurCanvas, sctx, 0, 0, d, d, pad);
        }
        sctx.globalCompositeOperation = 'destination-in';
        sctx.drawImage(blendMask!, 0, 0);
        sctx.globalCompositeOperation = 'source-over';

        if (alphaLock) {
          ctx.globalCompositeOperation = 'source-atop';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        } else if (isMultiLayerSample) {
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        } else {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.drawImage(blendMask!, px - r, py - r);
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        }

        if (isMultiLayerSample && sourceCtx) {
          sourceCtx.globalCompositeOperation = 'destination-out';
          sourceCtx.drawImage(blendMask!, px - r, py - r);
          sourceCtx.globalCompositeOperation = 'lighter';
          sourceCtx.drawImage(session.sampleCanvas, px - r, py - r);
        }

        if (px - r < session.minX) session.minX = px - r;
        if (py - r < session.minY) session.minY = py - r;
        if (px + r > session.maxX) session.maxX = px + r;
        if (py + r > session.maxY) session.maxY = py + r;
      };

      if (isNoSym) {
        blurAtPoint(cx, cy);
      } else {
        const pts = getSymmetryPoints(cx, cy, session.canvasWidth, session.canvasHeight, session.symmetry);
        for (const pt of pts) blurAtPoint(pt.x, pt.y);
      }
      continue;
    } else if (mode === 'watercolor' && dmctx && blendDepositMask) {
      // ─── WATER BLEND: Soft wet diffusion + smooth carried pigment flow (zero transparent holes!) ───
      useWaterComposite = true;

      // 1. Single fast optical diffusion pass on local paint around (cx, cy)
      if (sampleLocalPadded(cx, cy) && blendLocal && blendBlurMid) {
        drawMultiStageBlur(blendLocal, localDim, localDim, blendBlurMid, session.blurCanvas, sctx, 0, 0, d, d, pad);
      } else if (sampleSW > 0 && sampleSH > 0) {
        sctx.drawImage(
          sourceCanvas,
          sampleSX,
          sampleSY,
          sampleSW,
          sampleSH,
          sampleSX - (cx - r),
          sampleSY - (cy - r),
          sampleSW,
          sampleSH
        );
      }

      // 2. Exact premultiplied mix with carried wet pigment (62% diffused local wash + 38% wet carry)
      // Preserves full alpha on painted strokes and blooms softly across edges into transparent paper!
      const carryMix = clamp(0.32 + baseStrength * 0.16, 0.26, 0.48);
      sctx.save();
      sctx.globalCompositeOperation = 'destination-out';
      sctx.globalAlpha = carryMix;
      sctx.fillStyle = '#000000';
      sctx.fillRect(0, 0, d, d);
      sctx.globalCompositeOperation = 'lighter';
      sctx.globalAlpha = carryMix;
      sctx.drawImage(session.carryCanvas, 0, 0);
      sctx.restore();

      // 3. Build active wet mask in blendMask from cached smooth radial profile + subtle world-locked paper tooth
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.drawImage(blendDepositMask, 0, 0);
      if (grainPat) {
        mctx.save();
        mctx.globalCompositeOperation = 'destination-in';
        mctx.translate(-(cx - r), -(cy - r));
        mctx.scale(grainScale, grainScale);
        mctx.fillStyle = grainPat;
        mctx.fillRect((cx - r) / grainScale, (cy - r) / grainScale, d / grainScale, d / grainScale);
        mctx.restore();
      }

      // 4. Mask diffused wet wash by the EXACT SAME mask used for destination-out -> exact alpha-preserving lerp!
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(blendMask!, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
    } else if (mode === 'grain') {
      // ─── GRAIN RUB: Dry paper-tooth tortillon (world-locked high-contrast cold-press ridges) ───
      const grainK = clamp(0.36 + baseStrength * 0.56, 0.28, 0.92);
      const grad = mctx.createRadialGradient(r, r, r * 0.06, r, r, r);
      grad.addColorStop(0, `rgba(255,255,255,${grainK.toFixed(3)})`);
      grad.addColorStop(0.68, `rgba(255,255,255,${(grainK * 0.68).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = grad;
      mctx.fillRect(0, 0, d, d);

      // Clip mask through world-locked high-contrast paper tooth (deep valleys = 0% alpha!)
      if (grainPat) {
        mctx.save();
        mctx.globalCompositeOperation = 'destination-in';
        mctx.translate(-(cx - r), -(cy - r));
        mctx.scale(grainScale, grainScale);
        mctx.fillStyle = grainPat;
        mctx.fillRect((cx - r) / grainScale, (cy - r) / grainScale, d / grainScale, d / grainScale);
        mctx.restore();
      }

      sctx.drawImage(session.carryCanvas, 0, 0);
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(blendMask!, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
    } else if (mode === 'stipple') {
      // ─── STIPPLE: Tactile dry-sponge / pointillist scatter blender ───
      // Samples a slightly offset local patch + carry and breaks it into crisp, separated multi-scale dots!
      const seed = (Math.round(now) + i * 131) | 0;
      const offAng = hashInt2D(Math.round(cx), Math.round(cy), seed + 17) * Math.PI * 2;
      const offMag = r * (0.22 + hashInt2D(Math.round(cy), Math.round(cx), seed + 37) * 0.28);
      const offX = cx - dirUx * r * 0.25 + Math.cos(offAng) * offMag;
      const offY = cy - dirUy * r * 0.25 + Math.sin(offAng) * offMag;

      // Build source sample: 55% carried pigment + 45% offset nearby pigment so colors visibly scatter/dither across seams
      sctx.drawImage(session.carryCanvas, 0, 0);
      const osx = clamp(Math.floor(offX - r), 0, session.canvasWidth);
      const osy = clamp(Math.floor(offY - r), 0, session.canvasHeight);
      const osx1 = clamp(Math.ceil(offX + r), 0, session.canvasWidth);
      const osy1 = clamp(Math.ceil(offY + r), 0, session.canvasHeight);
      const osw = osx1 - osx;
      const osh = osy1 - osy;
      if (osw > 0 && osh > 0) {
        sctx.save();
        sctx.globalCompositeOperation = 'destination-out';
        sctx.globalAlpha = 0.45;
        sctx.fillStyle = '#000000';
        sctx.fillRect(0, 0, d, d);
        sctx.globalCompositeOperation = 'lighter';
        sctx.globalAlpha = 0.45;
        sctx.drawImage(sourceCanvas, osx, osy, osw, osh, osx - (offX - r), osy - (offY - r), osw, osh);
        sctx.restore();
      }

      // Stamp crisp, well-separated stipple speckles onto blendMask across full brush radius
      const dotCount = d <= 16 ? 7 : d <= 48 ? 14 : d <= 110 ? 20 : 26;
      const dotAlpha = clamp(0.55 + baseStrength * 0.42, 0.35, 0.96);
      for (let k = 0; k < dotCount; k++) {
        const ra = hashInt2D(k * 19 + i, Math.round(cx), seed + 59);
        const rb = hashInt2D(k * 37 + i, Math.round(cy), seed + 101);
        const rc = hashInt2D(k * 11 + i, Math.round(cx + cy), seed + 157);
        const rd = hashInt2D(k * 23 + i, Math.round(cx - cy), seed + 211);
        const ang = ra * Math.PI * 2;
        const distR = Math.pow(rb, 0.58) * r * 0.92;
        const dxDot = r + Math.cos(ang) * distR;
        const dyDot = r + Math.sin(ang) * distR;
        // Crisp small-to-medium pointillist dots (never giant overlapping mush!)
        const dotR = Math.max(0.95, Math.min(9.5, r * (0.045 + rc * 0.085)));
        const falloff = 1 - (distR / Math.max(1, r)) * 0.35;
        const a = clamp(dotAlpha * falloff * (0.62 + rd * 0.38), 0.18, 0.96);
        const grad = mctx.createRadialGradient(dxDot, dyDot, dotR * 0.55, dxDot, dyDot, dotR);
        grad.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
        grad.addColorStop(0.78, `rgba(255,255,255,${(a * 0.85).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        mctx.fillStyle = grad;
        mctx.beginPath();
        mctx.arc(dxDot, dyDot, dotR, 0, Math.PI * 2);
        mctx.fill();
      }

      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(blendMask!, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
    } else {
      // ─── SMUDGE: Silky directional finger/paint push-pull using cached radial falloff mask ───
      sctx.drawImage(session.carryCanvas, 0, 0);
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(blendMask!, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
    }

    // Composite onto target layer canvas
    const stampAt = (px: number, py: number) => {
      if (alphaLock) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.drawImage(session.sampleCanvas, px - r, py - r);
      } else if (useWaterComposite) {
        if (isMultiLayerSample) {
          // Multi-layer wet wash: softly replaces active pixels where already painted and deposits wet bloom cleanly
          ctx.globalCompositeOperation = 'destination-out';
          ctx.drawImage(blendMask!, px - r, py - r);
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        } else {
          // Exact GPU premultiplied lerp: dst' = (1 - mask) * dst + mask * wetWash (zero holes, silky diffusion!)
          ctx.globalCompositeOperation = 'destination-out';
          ctx.drawImage(blendMask!, px - r, py - r);
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        }
        if (session.onWaterDeposit && (i === 1 || i % 3 === 0)) {
          session.onWaterDeposit(px, py, r, clamp(0.24 + baseStrength * 0.36, 0.18, 0.62));
        }
      } else if (isMultiLayerSample) {
        // Multi-layer sample deposit: blends cleanly onto empty or painted active layers without erasing
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(session.sampleCanvas, px - r, py - r);
      } else {
        // Exact GPU premultiplied lerp: dst' = (1 - mask) * dst + mask * src
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(blendMask!, px - r, py - r);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(session.sampleCanvas, px - r, py - r);
      }

      if (isMultiLayerSample && sourceCtx) {
        sourceCtx.globalCompositeOperation = 'destination-out';
        sourceCtx.drawImage(blendMask!, px - r, py - r);
        sourceCtx.globalCompositeOperation = 'lighter';
        sourceCtx.drawImage(session.sampleCanvas, px - r, py - r);
      }

      if (px - r < session.minX) session.minX = px - r;
      if (py - r < session.minY) session.minY = py - r;
      if (px + r > session.maxX) session.maxX = px + r;
      if (py + r > session.maxY) session.maxY = py + r;
    };

    if (isNoSym) {
      stampAt(cx, cy);
    } else {
      const pts = getSymmetryPoints(cx, cy, session.canvasWidth, session.canvasHeight, session.symmetry);
      for (const pt of pts) stampAt(pt.x, pt.y);
    }

    // Exact premultiplied lerp carry update: carry = (1 - refresh) * carry + refresh * sourceUnderBrush
    if (sampleSW > 0 && sampleSH > 0) {
      const dstX = sampleSX - (cx - r);
      const dstY = sampleSY - (cy - r);
      cctx.globalCompositeOperation = 'source-over';
      cctx.globalAlpha = 1;
      if (dstX > 0.01) cctx.clearRect(0, 0, Math.ceil(dstX), d);
      if (dstY > 0.01) cctx.clearRect(0, 0, d, Math.ceil(dstY));
      if (dstX + sampleSW < d - 0.01) cctx.clearRect(Math.floor(dstX + sampleSW), 0, d, d);
      if (dstY + sampleSH < d - 0.01) cctx.clearRect(0, Math.floor(dstY + sampleSH), d, d);

      cctx.globalCompositeOperation = 'destination-out';
      cctx.globalAlpha = carryRefresh;
      cctx.fillStyle = '#000000';
      cctx.fillRect(0, 0, d, d);
      cctx.globalCompositeOperation = 'lighter';
      cctx.globalAlpha = carryRefresh;
      cctx.drawImage(sourceCanvas, sampleSX, sampleSY, sampleSW, sampleSH, dstX, dstY, sampleSW, sampleSH);
    }
  }

  cctx.globalCompositeOperation = 'source-over';
  cctx.globalAlpha = 1;
  ctx.restore();
  if (isMultiLayerSample && sourceCtx) {
    sourceCtx.restore();
  }

  session.lastX = tx;
  session.lastY = ty;
}

export function getBlendDirtyRect(
  session: BlendSession,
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

/* ─── Scanline Flood Fill ─── */

export function floodFillLayer(
  targetCtx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string,
  opacity: number,
  tolerance = 38,
  alphaLock = false
): { rect: DirtyRect; before: ImageData; after: ImageData } | null {
  const width = targetCtx.canvas.width;
  const height = targetCtx.canvas.height;
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;

  const before = targetCtx.getImageData(0, 0, width, height);
  const after = new ImageData(new Uint8ClampedArray(before.data), width, height);
  const data = after.data;
  const startIdx = (sy * width + sx) * 4;
  const sr = data[startIdx];
  const sg = data[startIdx + 1];
  const sb = data[startIdx + 2];
  const sa = data[startIdx + 3];

  const fill = hexToRgb(fillHex);
  const alphaMul = clamp(opacity, 0.01, 1);
  // Early exit if starting pixel is already identical to target fill (avoids full scan & phantom undo step)
  if (alphaLock && sa === 0) return null;
  if (
    alphaMul >= 0.995 &&
    sa === 255 &&
    sr === fill.r &&
    sg === fill.g &&
    sb === fill.b
  ) {
    return null;
  }
  const tolSq = tolerance * tolerance * 3;

  const matches = (idx: number): boolean => {
    const da = data[idx + 3] - sa;
    if (Math.abs(da) > tolerance * 2) return false;
    const dr = data[idx] - sr;
    const dg = data[idx + 1] - sg;
    const db = data[idx + 2] - sb;
    return dr * dr + dg * dg + db * db <= tolSq;
  };

  const visited = new Uint8Array(width * height);
  const stack: number[] = [sx, sy];
  let minX = sx;
  let maxX = sx;
  let minY = sy;
  let maxY = sy;

  while (stack.length > 0) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    while (x >= 0 && !visited[y * width + x] && matches((y * width + x) * 4)) x--;
    x++;
    let spanUp = false;
    let spanDown = false;
    while (x < width && !visited[y * width + x] && matches((y * width + x) * 4)) {
      const p = y * width + x;
      visited[p] = 1;
      const idx = p * 4;
      if (alphaLock && data[idx + 3] === 0) {
        // leave transparent pixels untouched when alphaLock is active
      } else {
        const destA = data[idx + 3] / 255;
        const outA = alphaLock ? destA : alphaMul + destA * (1 - alphaMul);
        if (outA > 0) {
          data[idx] = Math.round((fill.r * alphaMul + data[idx] * destA * (1 - alphaMul)) / outA);
          data[idx + 1] = Math.round((fill.g * alphaMul + data[idx + 1] * destA * (1 - alphaMul)) / outA);
          data[idx + 2] = Math.round((fill.b * alphaMul + data[idx + 2] * destA * (1 - alphaMul)) / outA);
          data[idx + 3] = Math.round(outA * 255);
        }
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (y > 0) {
        const up = (y - 1) * width + x;
        if (!spanUp && !visited[up] && matches(up * 4)) {
          stack.push(x, y - 1);
          spanUp = true;
        } else if (spanUp && (visited[up] || !matches(up * 4))) {
          spanUp = false;
        }
      }
      if (y < height - 1) {
        const dn = (y + 1) * width + x;
        if (!spanDown && !visited[dn] && matches(dn * 4)) {
          stack.push(x, y + 1);
          spanDown = true;
        } else if (spanDown && (visited[dn] || !matches(dn * 4))) {
          spanDown = false;
        }
      }
      x++;
    }
  }

  targetCtx.putImageData(after, 0, 0);
  return {
    rect: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
    before,
    after,
  };
}

/* ─── Footprint Preview Renderer ─── */

export function renderBrushFootprint(
  ctx: CanvasRenderingContext2D,
  _brush: BrushToolType,
  _stampStyle: BrushStampStyle,
  settings: ToolSettings,
  color: string,
  w: number,
  h: number
): void {
  ctx.clearRect(0, 0, w, h);

  const previewHex = color.toUpperCase() === '#141418' ? '#ECECF4' : color;
  const sp = settings.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  const r = Math.min(w, h) * 0.38;
  const tip = sp.tipImageDataUrl
    ? getTintedCustomTip(sp.tipImageDataUrl, previewHex)
    : sp.proceduralTipId
    ? getTintedProceduralTip(sp.proceduralTipId, previewHex)
    : null;

  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(((sp.angle ?? 0) * Math.PI) / 180);
  const roundness = clamp(sp.roundness ?? 1, 0.15, 1);
  if (roundness < 0.995) ctx.scale(1, roundness);
  ctx.globalAlpha = clamp(settings.opacity ?? 1, 0.15, 1);
  if (tip) {
    const aspect = tip.height / Math.max(1, tip.width);
    const drawW = r * 2;
    ctx.drawImage(tip, -drawW * 0.5, -drawW * aspect * 0.5, drawW, drawW * aspect);
  } else {
    drawRadialTip(ctx, r, clamp(sp.hardness ?? 0.85, 0, 1), hexToRgb(previewHex));
  }
  ctx.restore();
}
