import type { DirtyRect, PaperTextureMode } from '../types/studio';
import { clamp } from './color';
import { drawMultiStageBlur } from './brushEngineTypes';

type WcScratchSlot = 'mask' | 'wetStroke' | 'dryStroke' | 'bloom' | 'rim' | 'blurMid' | 'blurSmall';
const wcScratchPool: Partial<
  Record<WcScratchSlot, { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }>
> = {};

function ensureWcScratch(
  slot: WcScratchSlot,
  w: number,
  h: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const reqW = Math.max(2, Math.ceil(w));
  const reqH = Math.max(2, Math.ceil(h));
  let entry = wcScratchPool[slot];
  if (!entry) {
    const canvas = document.createElement('canvas');
    canvas.width = reqW;
    canvas.height = reqH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    entry = { canvas, ctx };
    wcScratchPool[slot] = entry;
  } else if (entry.canvas.width < reqW || entry.canvas.height < reqH) {
    entry.canvas.width = Math.max(entry.canvas.width, reqW);
    entry.canvas.height = Math.max(entry.canvas.height, reqH);
  }
  return entry;
}

function drawBlurredSlice(
  src: HTMLCanvasElement,
  srcW: number,
  srcH: number,
  dstCtx: CanvasRenderingContext2D,
  dstW: number,
  dstH: number,
  blurPx: number,
  alpha: number
): boolean {
  if ('filter' in dstCtx) {
    dstCtx.save();
    dstCtx.imageSmoothingEnabled = true;
    dstCtx.imageSmoothingQuality = 'high';
    dstCtx.globalAlpha = alpha;
    dstCtx.filter = `blur(${blurPx.toFixed(1)}px)`;
    const supported = dstCtx.filter !== 'none';
    if (supported) {
      dstCtx.drawImage(src, 0, 0, srcW, srcH, 0, 0, dstW, dstH);
    }
    dstCtx.filter = 'none';
    dstCtx.restore();
    if (supported) return true;
  }
  // Fallback multi-stage mip blur when CanvasRenderingContext2D.filter is unavailable
  const downFactor = clamp(1 / (1 + blurPx * 0.24), 0.12, 0.55);
  const smW = Math.max(2, Math.round(srcW * downFactor));
  const smH = Math.max(2, Math.round(srcH * downFactor));
  const midW = Math.max(smW + 1, Math.round(srcW * Math.min(0.7, downFactor * 2)));
  const midH = Math.max(smH + 1, Math.round(srcH * Math.min(0.7, downFactor * 2)));
  const midEntry = ensureWcScratch('blurMid', midW, midH);
  const smEntry = ensureWcScratch('blurSmall', smW, smH);
  if (!midEntry || !smEntry) return false;
  if (midEntry.canvas.width !== midW || midEntry.canvas.height !== midH) {
    midEntry.canvas.width = midW;
    midEntry.canvas.height = midH;
  }
  if (smEntry.canvas.width !== smW || smEntry.canvas.height !== smH) {
    smEntry.canvas.width = smW;
    smEntry.canvas.height = smH;
  }
  dstCtx.save();
  dstCtx.globalAlpha = alpha;
  drawMultiStageBlur(src, srcW, srcH, midEntry.canvas, smEntry.canvas, dstCtx, 0, 0, dstW, dstH, 0);
  dstCtx.restore();
  return true;
}

/* ─── Watercolor Physics: True Wet-on-Wet vs. Wet-on-Dry ─── */

export function applyWatercolorDiffusion(
  targetCtx: CanvasRenderingContext2D,
  liveStrokeCanvas: HTMLCanvasElement | null,
  dirty: DirtyRect,
  wetness: number,
  _paperTexture: PaperTextureMode,
  alphaLock: boolean,
  paperWaterCanvas?: HTMLCanvasElement | null,
  paperWaterScale = 0.25,
  strokeOpacity = 1,
  skipWetBloom = false
): void {
  if (!liveStrokeCanvas || dirty.w < 2 || dirty.h < 2) return;
  const cw = liveStrokeCanvas.width;
  const ch = liveStrokeCanvas.height;
  const effOpacity = clamp(strokeOpacity, 0.02, 1);
  const hasWetPaper = Boolean(
    paperWaterCanvas && paperWaterCanvas.width > 0 && paperWaterCanvas.height > 0 && wetness > 0.12
  );

  // ─── CASE 1: WET-ON-DRY (bone-dry paper or after tapping Dry) ───
  // Zero outward bleed or blur — sharp, crisp, controlled edges with only a subtle inner waterline rim.
  if (!hasWetPaper) {
    const pad = 4;
    const px0 = clamp(Math.floor(dirty.x - pad), 0, cw);
    const py0 = clamp(Math.floor(dirty.y - pad), 0, ch);
    const px1 = clamp(Math.ceil(dirty.x + dirty.w + pad), 0, cw);
    const py1 = clamp(Math.ceil(dirty.y + dirty.h + pad), 0, ch);
    const dw = px1 - px0;
    const dh = py1 - py0;
    if (dw < 2 || dh < 2) return;

    // 1. Crisp, unblurred Wet-on-Dry wash commit with optical transparent watercolor glazing (multiply)
    targetCtx.save();
    targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'multiply';
    targetCtx.globalAlpha = effOpacity;
    targetCtx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, px0, py0, dw, dh);
    targetCtx.restore();

    // 2. Authentic inner capillary drying fringe strictly clipped INSIDE the crisp stroke silhouette
    if (wetness >= 0.24 && dw <= 1400 && dh <= 1400) {
      const rimBundle = ensureWcScratch('rim', dw, dh);
      const sliceBundle = ensureWcScratch('dryStroke', dw, dh);
      if (rimBundle && sliceBundle) {
        const { canvas: rimCanvas, ctx: rctx } = rimBundle;
        const { canvas: sliceCanvas, ctx: sctx } = sliceBundle;
        const rimBlurPx = clamp(1.4 + wetness * 1.35, 1.3, 2.8);

        sctx.clearRect(0, 0, dw, dh);
        sctx.globalCompositeOperation = 'source-over';
        sctx.globalAlpha = effOpacity;
        sctx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, 0, 0, dw, dh);

        rctx.clearRect(0, 0, dw, dh);
        rctx.save();
        rctx.globalCompositeOperation = 'source-over';
        rctx.globalAlpha = 1;
        rctx.drawImage(sliceCanvas, 0, 0, dw, dh, 0, 0, dw, dh);

        rctx.globalCompositeOperation = 'destination-out';
        const blurred = drawBlurredSlice(sliceCanvas, dw, dh, rctx, dw, dh, rimBlurPx, 0.9);
        if (blurred) {
          // Clip strictly inside the original stroke so the rim NEVER spills 1px outside dry bounds
          rctx.globalCompositeOperation = 'destination-in';
          rctx.globalAlpha = 1;
          rctx.drawImage(sliceCanvas, 0, 0, dw, dh, 0, 0, dw, dh);
          rctx.restore();

          targetCtx.save();
          targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'multiply';
          targetCtx.globalAlpha = clamp((wetness - 0.2) * 0.26, 0.045, 0.2);
          targetCtx.drawImage(rimCanvas, 0, 0, dw, dh, px0, py0, dw, dh);
          targetCtx.restore();
        } else {
          rctx.restore();
        }
      }
    }
    return;
  }

  // ─── CASE 2: WET-ON-WET (paperWaterCanvas has damp zones!) ───
  // Pigment landing on wet paper blooms organically (6–20px two-pass capillary spread) with zero hard core edges,
  // STRICTLY confined inside the wet puddle (stopping cleanly at dry paper edges).
  // Any part of the same stroke crossing onto dry paper stays crisp Wet-on-Dry!
  const blur1 = clamp(4 + wetness * 6.5, 4, 11);
  const blur2 = clamp(9 + wetness * 11, 8, 20);
  const pad = Math.ceil(blur2 * 2.1) + 4;
  const px0 = clamp(Math.floor(dirty.x - pad), 0, cw);
  const py0 = clamp(Math.floor(dirty.y - pad), 0, ch);
  const px1 = clamp(Math.ceil(dirty.x + dirty.w + pad), 0, cw);
  const py1 = clamp(Math.ceil(dirty.y + dirty.h + pad), 0, ch);
  const dw = px1 - px0;
  const dh = py1 - py0;
  if (dw < 2 || dh < 2) return;

  // Keep working buffers responsive even on huge canvas sweeps
  const workScale = Math.min(1, 1400 / Math.max(dw, dh));
  const ww = Math.max(2, Math.round(dw * workScale));
  const wh = Math.max(2, Math.round(dh * workScale));

  const maskBundle = ensureWcScratch('mask', ww, wh);
  const wetBundle = ensureWcScratch('wetStroke', ww, wh);
  const dryBundle = ensureWcScratch('dryStroke', ww, wh);
  const bloomBundle = ensureWcScratch('bloom', ww, wh);
  if (!maskBundle || !wetBundle || !dryBundle || !bloomBundle || !paperWaterCanvas) {
    targetCtx.save();
    targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
    targetCtx.globalAlpha = effOpacity;
    targetCtx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, px0, py0, dw, dh);
    targetCtx.restore();
    return;
  }

  const { canvas: maskCanvas, ctx: mctx } = maskBundle;
  const { canvas: wetCanvas, ctx: wctx } = wetBundle;
  const { canvas: dryCanvas, ctx: dctx } = dryBundle;
  const { canvas: bloomCanvas, ctx: bctx } = bloomBundle;

  // 1. Upscale the paper moisture mask for this padded region
  const msx = px0 * paperWaterScale;
  const msy = py0 * paperWaterScale;
  const msw = Math.max(1, dw * paperWaterScale);
  const msh = Math.max(1, dh * paperWaterScale);
  mctx.clearRect(0, 0, ww, wh);
  mctx.save();
  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = 'high';
  mctx.globalCompositeOperation = 'source-over';
  mctx.globalAlpha = 1;
  mctx.drawImage(paperWaterCanvas, msx, msy, msw, msh, 0, 0, ww, wh);
  mctx.restore();

  // 2. Partition stroke into DRY half (crisp, unblurred) and WET half (blooming)
  // Dry half = liveStroke * (1 - paperMoisture)
  dctx.clearRect(0, 0, ww, wh);
  dctx.save();
  dctx.imageSmoothingEnabled = true;
  dctx.imageSmoothingQuality = 'high';
  dctx.globalCompositeOperation = 'source-over';
  dctx.globalAlpha = effOpacity;
  dctx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, 0, 0, ww, wh);
  dctx.globalCompositeOperation = 'destination-out';
  dctx.globalAlpha = 1;
  dctx.drawImage(maskCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
  dctx.restore();

  if (!skipWetBloom) {
    // Wet half = liveStroke * paperMoisture
    wctx.clearRect(0, 0, ww, wh);
    wctx.save();
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'high';
    wctx.globalCompositeOperation = 'source-over';
    wctx.globalAlpha = effOpacity;
    wctx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, 0, 0, ww, wh);
    wctx.globalCompositeOperation = 'destination-in';
    wctx.globalAlpha = 1;
    wctx.drawImage(maskCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
    wctx.restore();

    // 3. Build organic two-pass capillary bloom from the wet half, STRICTLY confined to wet paper
    bctx.clearRect(0, 0, ww, wh);
    bctx.save();
    bctx.globalCompositeOperation = 'source-over';
    drawBlurredSlice(wetCanvas, ww, wh, bctx, ww, wh, blur1 * workScale, 0.84);
    drawBlurredSlice(
      wetCanvas,
      ww,
      wh,
      bctx,
      ww,
      wh,
      blur2 * workScale,
      clamp(0.46 + wetness * 0.34, 0.4, 0.8)
    );
    drawBlurredSlice(wetCanvas, ww, wh, bctx, ww, wh, Math.max(1.8, blur1 * 0.45 * workScale), 0.38);

    // CRITICAL: Clip bloom cleanly to the wet paper zone so pigment NEVER bleeds onto dry paper!
    bctx.globalCompositeOperation = 'destination-in';
    bctx.globalAlpha = 1;
    bctx.drawImage(maskCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
    bctx.restore();
  }

  // 4. Composite crisp DRY portion (+ bloom if not handled live by WatercolorFluidSim) with optical transparent glazing
  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'multiply';
  targetCtx.globalAlpha = 1;
  targetCtx.drawImage(dryCanvas, 0, 0, ww, wh, px0, py0, dw, dh);
  if (!skipWetBloom) {
    targetCtx.drawImage(bloomCanvas, 0, 0, ww, wh, px0, py0, dw, dh);
  }
  targetCtx.restore();

  // 5. Delicate inner capillary fringe ONLY on the dry portion (dry edges get authentic waterlines, wet edges stay melting soft)
  if (wetness >= 0.26 && ww <= 1400 && wh <= 1400) {
    const rimBundle = ensureWcScratch('rim', ww, wh);
    if (rimBundle) {
      const { canvas: rimCanvas, ctx: rctx } = rimBundle;
      rctx.clearRect(0, 0, ww, wh);
      rctx.save();
      rctx.globalCompositeOperation = 'source-over';
      rctx.globalAlpha = 1;
      rctx.drawImage(dryCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
      rctx.globalCompositeOperation = 'destination-out';
      const blurred = drawBlurredSlice(
        dryCanvas,
        ww,
        wh,
        rctx,
        ww,
        wh,
        clamp((1.4 + wetness * 1.2) * workScale, 1.2, 2.6),
        0.9
      );
      if (blurred) {
        rctx.globalCompositeOperation = 'destination-in';
        rctx.globalAlpha = 1;
        rctx.drawImage(dryCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
        rctx.restore();

        targetCtx.save();
        targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'multiply';
        targetCtx.globalAlpha = clamp((wetness - 0.24) * 0.22, 0.04, 0.16);
        targetCtx.drawImage(rimCanvas, 0, 0, ww, wh, px0, py0, dw, dh);
        targetCtx.restore();
      } else {
        rctx.restore();
      }
    }
  }
}

export function applyClearWaterReactivation(
  targetCtx: CanvasRenderingContext2D,
  liveWaterCanvas: HTMLCanvasElement,
  dirty: DirtyRect,
  wetPaintCanvas: HTMLCanvasElement | null,
  paperWaterCanvas: HTMLCanvasElement | null,
  wetScale: number,
  alphaLock: boolean
): boolean {
  if (!wetPaintCanvas || dirty.w < 2 || dirty.h < 2) return false;
  const cw = liveWaterCanvas.width;
  const ch = liveWaterCanvas.height;
  const pad = 24;
  const px0 = clamp(Math.floor(dirty.x - pad), 0, cw);
  const py0 = clamp(Math.floor(dirty.y - pad), 0, ch);
  const px1 = clamp(Math.ceil(dirty.x + dirty.w + pad), 0, cw);
  const py1 = clamp(Math.ceil(dirty.y + dirty.h + pad), 0, ch);
  const dw = px1 - px0;
  const dh = py1 - py0;
  if (dw < 2 || dh < 2) return false;

  const workScale = Math.min(1, 1200 / Math.max(dw, dh));
  const ww = Math.max(2, Math.round(dw * workScale));
  const wh = Math.max(2, Math.round(dh * workScale));

  const maskBundle = ensureWcScratch('mask', ww, wh);
  const wetBundle = ensureWcScratch('wetStroke', ww, wh);
  const bloomBundle = ensureWcScratch('bloom', ww, wh);
  if (!maskBundle || !wetBundle || !bloomBundle) return false;

  const { canvas: maskCanvas, ctx: mctx } = maskBundle;
  const { canvas: wetCanvas, ctx: wctx } = wetBundle;
  const { canvas: bloomCanvas, ctx: bctx } = bloomBundle;

  const msx = px0 * wetScale;
  const msy = py0 * wetScale;
  const msw = Math.max(1, dw * wetScale);
  const msh = Math.max(1, dh * wetScale);

  // 1. Build combined wet zone mask (newly brushed Clear Water + existing paper moisture)
  mctx.clearRect(0, 0, ww, wh);
  mctx.save();
  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = 'high';
  mctx.globalCompositeOperation = 'source-over';
  mctx.globalAlpha = 1;
  mctx.drawImage(liveWaterCanvas, px0, py0, dw, dh, 0, 0, ww, wh);
  if (paperWaterCanvas && paperWaterCanvas.width > 0 && paperWaterCanvas.height > 0) {
    mctx.drawImage(paperWaterCanvas, msx, msy, msw, msh, 0, 0, ww, wh);
  }
  mctx.restore();

  // 2. Extract ONLY still-wet pigment touched by the Clear Water brushstroke (dried paint stays untouched!)
  wctx.clearRect(0, 0, ww, wh);
  wctx.save();
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  wctx.globalCompositeOperation = 'source-over';
  wctx.globalAlpha = 1;
  wctx.drawImage(wetPaintCanvas, msx, msy, msw, msh, 0, 0, ww, wh);
  wctx.globalCompositeOperation = 'destination-in';
  wctx.drawImage(liveWaterCanvas, px0, py0, dw, dh, 0, 0, ww, wh);
  wctx.restore();

  // 3. Soften/bloom that reactivated still-wet pigment into the damp water puddle
  bctx.clearRect(0, 0, ww, wh);
  bctx.save();
  bctx.globalCompositeOperation = 'source-over';
  drawBlurredSlice(wetCanvas, ww, wh, bctx, ww, wh, 7.5 * workScale, 0.72);
  drawBlurredSlice(wetCanvas, ww, wh, bctx, ww, wh, 15 * workScale, 0.45);
  // Confine strictly to the wet paper zone
  bctx.globalCompositeOperation = 'destination-in';
  bctx.globalAlpha = 1;
  bctx.drawImage(maskCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
  bctx.restore();

  // 4. Gently glaze reactivated pigment outward on targetCtx (never punches holes in dried layers!)
  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
  targetCtx.globalAlpha = 0.42;
  targetCtx.drawImage(bloomCanvas, 0, 0, ww, wh, px0, py0, dw, dh);
  targetCtx.restore();
  return true;
}
