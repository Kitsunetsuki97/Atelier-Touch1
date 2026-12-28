import { LayerGroupMeta, LayerMeta } from '../types/studio';
import { runGpuAdjustmentShader } from './gpuAdjustmentShader';

/**
 * Unified Phase 2 Non-Destructive Layer Stack Compositor
 *
 * Handles:
 *  - Raster layers with blend modes & opacity
 *  - Multi-layer Clipping Masks (including clipped Adjustment Layers)
 *  - Live GPU-shader Adjustment Layers (Curves, HSL, Levels, Gradient Map)
 *  - Isolated Layer Groups with True Group Masking (reveal/conceal + invert)
 *
 * Used by both live viewport compositing and full-resolution PNG export so
 * on-screen display and exported files are 100% pixel-identical.
 */

export interface CompositeStackContext {
  width: number;
  height: number;
  layers: LayerMeta[];
  groups: LayerGroupMeta[];
  layerCanvases: Map<string, HTMLCanvasElement>;
  groupMaskCanvases: Map<string, HTMLCanvasElement>;
  resolveLayerSource?: (layer: LayerMeta, index: number) => HTMLCanvasElement | null;
  onBeforeLayerDraw?: (
    targetCtx: CanvasRenderingContext2D,
    layer: LayerMeta,
    index: number
  ) => void;
}

// Reusable scratch buffers (resized lazily, never reallocated per frame)
let docScratchCanvas: HTMLCanvasElement | null = null;
let groupScratchCanvas: HTMLCanvasElement | null = null;
let clipScratchCanvas: HTMLCanvasElement | null = null;
let clipBaseScratchCanvas: HTMLCanvasElement | null = null;

function ensureScratch(
  existing: HTMLCanvasElement | null,
  width: number,
  height: number
): HTMLCanvasElement {
  const c = existing ?? document.createElement('canvas');
  if (c.width !== width || c.height !== height) {
    c.width = width;
    c.height = height;
  }
  return c;
}

/**
 * Returns true if the layer stack uses any Phase 2 non-destructive features
 * (adjustment layers or layer groups) that require the full non-destructive compositor.
 */
export function hasPhase2StackFeatures(
  layers: LayerMeta[],
  groups: LayerGroupMeta[]
): boolean {
  if (groups.length > 0) return true;
  for (let i = 0; i < layers.length; i++) {
    if (layers[i].kind === 'adjustment') return true;
  }
  return false;
}

/**
 * Composites a contiguous slice of layers `[startIdx .. endIdx)` onto `destCanvas` (`destCtx`),
 * supporting raster layers, chained clipping masks, and live GPU-shader adjustment layers.
 */
function compositeLayerSlice(
  destCanvas: HTMLCanvasElement,
  destCtx: CanvasRenderingContext2D,
  startIdx: number,
  endIdx: number,
  ctx: CompositeStackContext
): void {
  const { width, height, layers, layerCanvases, resolveLayerSource, onBeforeLayerDraw } = ctx;
  let cctx: CanvasRenderingContext2D | null = null;
  let bctx: CanvasRenderingContext2D | null = null;

  let i = startIdx;
  while (i < endIdx) {
    const layer = layers[i];
    const isAdj = layer.kind === 'adjustment' && Boolean(layer.adjustment);
    const isClipped = Boolean(layer.clipped && i > startIdx);

    // Non-clipped Adjustment Layer: applies live GPU shader to everything already composited in destCanvas
    if (isAdj && !isClipped) {
      if (layer.visible && layer.adjustment && layer.opacity > 0.002) {
        const adjOpacity = layer.blendMode === 'source-over' ? layer.opacity : 1;
        const adjusted = runGpuAdjustmentShader(destCanvas, layer.adjustment, adjOpacity);
        destCtx.save();
        destCtx.setTransform(1, 0, 0, 1, 0, 0);
        if (layer.blendMode === 'source-over') {
          destCtx.globalCompositeOperation = 'copy';
          destCtx.globalAlpha = 1;
          destCtx.drawImage(adjusted, 0, 0, width, height);
        } else {
          destCtx.globalCompositeOperation = layer.blendMode;
          destCtx.globalAlpha = layer.opacity;
          destCtx.drawImage(adjusted, 0, 0, width, height);
        }
        destCtx.restore();
      }
      i += 1;
      continue;
    }

    // Look ahead for any clipped children (raster OR adjustment!) attached to this base layer
    let clipEnd = i + 1;
    while (clipEnd < endIdx && Boolean(layers[clipEnd].clipped)) {
      clipEnd += 1;
    }
    const hasClippedChildren = clipEnd > i + 1;

    if (onBeforeLayerDraw) {
      onBeforeLayerDraw(destCtx, layer, i);
    }

    const baseSource = resolveLayerSource
      ? resolveLayerSource(layer, i)
      : layerCanvases.get(layer.id) ?? null;

    if (!layer.visible || !baseSource) {
      // Base layer hidden/empty: skip it and all layers clipped directly to it
      i = clipEnd;
      continue;
    }

    if (!hasClippedChildren) {
      destCtx.save();
      destCtx.globalCompositeOperation = layer.blendMode;
      destCtx.globalAlpha = layer.opacity;
      destCtx.drawImage(baseSource, 0, 0, width, height);
      destCtx.restore();
      i = clipEnd;
      continue;
    }

    if (!cctx || !bctx) {
      clipScratchCanvas = ensureScratch(clipScratchCanvas, width, height);
      clipBaseScratchCanvas = ensureScratch(clipBaseScratchCanvas, width, height);
      cctx = clipScratchCanvas.getContext('2d');
      bctx = clipBaseScratchCanvas.getContext('2d');
    }
    if (!cctx || !bctx || !clipScratchCanvas || !clipBaseScratchCanvas) {
      destCtx.save();
      destCtx.globalCompositeOperation = layer.blendMode;
      destCtx.globalAlpha = layer.opacity;
      destCtx.drawImage(baseSource, 0, 0, width, height);
      destCtx.restore();
      i = clipEnd;
      continue;
    }

    // Composite base layer + all chained clipped raster/adjustment layers cleanly inside clipBaseScratchCanvas
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, width, height);
    bctx.globalCompositeOperation = 'source-over';
    bctx.globalAlpha = 1;
    bctx.drawImage(baseSource, 0, 0, width, height);

    for (let ci = i + 1; ci < clipEnd; ci++) {
      const child = layers[ci];
      if (!child.visible || child.opacity <= 0.002) continue;

      if (child.kind === 'adjustment' && child.adjustment) {
        // Clipped Adjustment Layer: GPU-shade ONLY the base layer's pixels (preserving base alpha & blend mode)!
        const adjOpacity = child.blendMode === 'source-over' ? child.opacity : 1;
        const adjusted = runGpuAdjustmentShader(clipBaseScratchCanvas, child.adjustment, adjOpacity);
        if (child.blendMode === 'source-over') {
          bctx.save();
          bctx.setTransform(1, 0, 0, 1, 0, 0);
          bctx.globalCompositeOperation = 'source-atop';
          bctx.globalAlpha = 1;
          bctx.drawImage(adjusted, 0, 0, width, height);
          bctx.restore();
        } else {
          cctx.setTransform(1, 0, 0, 1, 0, 0);
          cctx.clearRect(0, 0, width, height);
          cctx.globalCompositeOperation = 'source-over';
          cctx.globalAlpha = 1;
          cctx.drawImage(adjusted, 0, 0, width, height);
          cctx.globalCompositeOperation = 'destination-in';
          cctx.drawImage(baseSource, 0, 0, width, height);

          bctx.save();
          bctx.setTransform(1, 0, 0, 1, 0, 0);
          bctx.globalCompositeOperation = child.blendMode;
          bctx.globalAlpha = child.opacity;
          bctx.drawImage(clipScratchCanvas, 0, 0, width, height);
          bctx.restore();
        }
      } else {
        const childSrc = resolveLayerSource
          ? resolveLayerSource(child, ci)
          : layerCanvases.get(child.id) ?? null;
        if (!childSrc) continue;

        cctx.setTransform(1, 0, 0, 1, 0, 0);
        cctx.clearRect(0, 0, width, height);
        cctx.globalCompositeOperation = 'source-over';
        cctx.globalAlpha = 1;
        cctx.drawImage(childSrc, 0, 0, width, height);
        cctx.globalCompositeOperation = 'destination-in';
        cctx.drawImage(baseSource, 0, 0, width, height);

        bctx.save();
        bctx.globalCompositeOperation = child.blendMode;
        bctx.globalAlpha = child.opacity;
        bctx.drawImage(clipScratchCanvas, 0, 0, width, height);
        bctx.restore();
      }
    }

    destCtx.save();
    destCtx.globalCompositeOperation = layer.blendMode;
    destCtx.globalAlpha = layer.opacity;
    destCtx.drawImage(clipBaseScratchCanvas, 0, 0, width, height);
    destCtx.restore();

    i = clipEnd;
  }
}

/**
 * Renders the full Phase 2 layer stack (including isolated Layer Groups with True Group Masking,
 * Clipping Masks, and Live GPU Adjustment Layers) into an offscreen document-sized canvas and
 * returns it ready to draw onto the display or export canvas.
 */
export function compositePhase2LayerStack(ctx: CompositeStackContext): HTMLCanvasElement {
  const { width, height, layers, groups, groupMaskCanvases } = ctx;
  docScratchCanvas = ensureScratch(docScratchCanvas, width, height);
  const dctx = docScratchCanvas.getContext('2d');
  if (!dctx) return docScratchCanvas;

  dctx.setTransform(1, 0, 0, 1, 0, 0);
  dctx.clearRect(0, 0, width, height);

  const groupMap = new Map<string, LayerGroupMeta>();
  for (let g = 0; g < groups.length; g++) {
    groupMap.set(groups[g].id, groups[g]);
  }

  let i = 0;
  while (i < layers.length) {
    const gid = layers[i].groupId ?? null;
    const groupMeta = gid ? groupMap.get(gid) ?? null : null;

    if (!groupMeta) {
      // Find contiguous ungrouped run
      let runEnd = i + 1;
      while (runEnd < layers.length && !(layers[runEnd].groupId && groupMap.has(layers[runEnd].groupId!))) {
        runEnd += 1;
      }
      compositeLayerSlice(docScratchCanvas, dctx, i, runEnd, ctx);
      i = runEnd;
      continue;
    }

    // Find contiguous run belonging to this group
    let runEnd = i + 1;
    while (runEnd < layers.length && layers[runEnd].groupId === gid) {
      runEnd += 1;
    }

    if (groupMeta.visible && groupMeta.opacity > 0.002) {
      groupScratchCanvas = ensureScratch(groupScratchCanvas, width, height);
      const gctx = groupScratchCanvas.getContext('2d');
      if (gctx) {
        gctx.setTransform(1, 0, 0, 1, 0, 0);
        gctx.clearRect(0, 0, width, height);
        compositeLayerSlice(groupScratchCanvas, gctx, i, runEnd, ctx);

        // True Group Masking: apply shared group mask alpha to the entire isolated group composite!
        if (groupMeta.maskEnabled) {
          const maskCanvas = groupMaskCanvases.get(groupMeta.id);
          if (maskCanvas) {
            gctx.save();
            gctx.setTransform(1, 0, 0, 1, 0, 0);
            gctx.globalCompositeOperation = groupMeta.maskInverted
              ? 'destination-out'
              : 'destination-in';
            gctx.globalAlpha = 1;
            gctx.drawImage(maskCanvas, 0, 0, width, height);
            gctx.restore();
          }
        }

        dctx.save();
        dctx.globalCompositeOperation = groupMeta.blendMode;
        dctx.globalAlpha = groupMeta.opacity;
        dctx.drawImage(groupScratchCanvas, 0, 0, width, height);
        dctx.restore();
      }
    }

    i = runEnd;
  }

  return docScratchCanvas;
}

/**
 * Releases all module-level full-resolution compositor scratch canvases to free memory.
 */
export function disposeCompositorScratch(): void {
  const canvases = [docScratchCanvas, groupScratchCanvas, clipScratchCanvas, clipBaseScratchCanvas];
  for (let i = 0; i < canvases.length; i++) {
    const c = canvases[i];
    if (c) {
      c.width = 0;
      c.height = 0;
    }
  }
  docScratchCanvas = null;
  groupScratchCanvas = null;
  clipScratchCanvas = null;
  clipBaseScratchCanvas = null;
}
