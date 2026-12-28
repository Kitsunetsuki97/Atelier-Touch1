import React, { useCallback } from 'react';
import type { TransformSubMode } from '../components/TransformOverlay';
import {
  HistoryEntry,
  LayerMeta,
  MAX_TOTAL_LAYERS,
  SelectionRegion,
  countRasterLayers,
  getMaxRasterLayers,
} from '../types/studio';
import { applySelectionClip } from '../utils/selectionMask';
import { findLayerContentBounds } from '../utils/perspectiveTransform';
import { createId, createOffscreenCanvas, releaseCanvas } from '../utils/studioHistoryHelpers';

export interface UseSelectionAndClipboardOptions {
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  layersRef: React.MutableRefObject<LayerMeta[]>;
  activeLayerIdRef: React.MutableRefObject<string>;
  layerCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  colorRef: React.MutableRefObject<string>;
  selectionRegionRef: React.MutableRefObject<SelectionRegion | null>;
  clipboardCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  transformStateRef: React.MutableRefObject<unknown>;
  artistModeProfileRef: React.MutableRefObject<{ canUseSelection: boolean }>;
  setSelectionToolActive: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectionRegion: React.Dispatch<React.SetStateAction<SelectionRegion | null>>;
  setHasClipboard: React.Dispatch<React.SetStateAction<boolean>>;
  setLayers: React.Dispatch<React.SetStateAction<LayerMeta[]>>;
  setActiveLayerId: React.Dispatch<React.SetStateAction<string>>;
  setThumbnailVersion: React.Dispatch<React.SetStateAction<number>>;
  closeAllPopovers: () => void;
  handleCancelTransform: () => void;
  startTransformForLayer: (
    layerId: string,
    returnToLayerId?: string,
    initialMode?: TransformSubMode
  ) => void;
  renderFlattenedCanvas: (includeBg: boolean) => HTMLCanvasElement;
  handleClearLayer: (id: string) => void;
  handleDuplicateLayer: (id: string) => void;
  pushHistory: (entry: HistoryEntry) => void;
  scheduleComposite: () => void;
  scheduleAutosave: () => void;
  showToast: (message: string) => void;
}

export function useSelectionAndClipboard({
  canvasSizeRef,
  layersRef,
  activeLayerIdRef,
  layerCanvasesRef,
  colorRef,
  selectionRegionRef,
  clipboardCanvasRef,
  transformStateRef,
  artistModeProfileRef,
  setSelectionToolActive,
  setSelectionRegion,
  setHasClipboard,
  setLayers,
  setActiveLayerId,
  setThumbnailVersion,
  closeAllPopovers,
  handleCancelTransform,
  startTransformForLayer,
  renderFlattenedCanvas,
  handleClearLayer,
  handleDuplicateLayer,
  pushHistory,
  scheduleComposite,
  scheduleAutosave,
  showToast,
}: UseSelectionAndClipboardOptions) {
  const handleToggleSelectionTool = useCallback(() => {
    if (!artistModeProfileRef.current.canUseSelection) return;
    if (transformStateRef.current) {
      handleCancelTransform();
    }
    setSelectionToolActive((prev) => {
      const next = !prev;
      if (next) closeAllPopovers();
      return next;
    });
  }, [
    artistModeProfileRef,
    closeAllPopovers,
    handleCancelTransform,
    setSelectionToolActive,
    transformStateRef,
  ]);

  const handleInvertSelection = useCallback(() => {
    setSelectionRegion((prev) => (prev ? { ...prev, inverted: !prev.inverted } : null));
    showToast('Selection inverted');
  }, [setSelectionRegion, showToast]);

  const handleDeselect = useCallback(() => {
    setSelectionRegion(null);
    setSelectionToolActive(false);
    showToast('Selection cleared');
  }, [setSelectionRegion, setSelectionToolActive, showToast]);

  const handleFillSelection = useCallback(() => {
    const sel = selectionRegionRef.current;
    const activeLayer = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
    if (!sel || !activeLayer || !activeLayer.visible) return;
    const canvas = layerCanvasesRef.current.get(activeLayer.id);
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    const { width, height } = canvasSizeRef.current;
    const before = ctx.getImageData(0, 0, width, height);
    ctx.save();
    applySelectionClip(ctx, sel, width, height);
    ctx.globalCompositeOperation = activeLayer.alphaLock ? 'source-atop' : 'source-over';
    ctx.fillStyle = colorRef.current;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    const after = ctx.getImageData(0, 0, width, height);
    pushHistory({
      type: 'patch',
      layerId: activeLayer.id,
      rect: { x: 0, y: 0, w: width, h: height },
      before,
      after,
    });
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    showToast('Filled selection');
  }, [
    activeLayerIdRef,
    canvasSizeRef,
    colorRef,
    layerCanvasesRef,
    layersRef,
    pushHistory,
    scheduleAutosave,
    scheduleComposite,
    selectionRegionRef,
    setThumbnailVersion,
    showToast,
  ]);

  const handleClearSelectionPixels = useCallback(() => {
    const sel = selectionRegionRef.current;
    const activeLayer = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
    if (!sel || !activeLayer) return;
    const canvas = layerCanvasesRef.current.get(activeLayer.id);
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    const { width, height } = canvasSizeRef.current;
    const before = ctx.getImageData(0, 0, width, height);
    ctx.save();
    applySelectionClip(ctx, sel, width, height);
    ctx.clearRect(0, 0, width, height);
    ctx.restore();

    const after = ctx.getImageData(0, 0, width, height);
    pushHistory({
      type: 'patch',
      layerId: activeLayer.id,
      rect: { x: 0, y: 0, w: width, h: height },
      before,
      after,
    });
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    showToast('Erased inside selection');
  }, [
    activeLayerIdRef,
    canvasSizeRef,
    layerCanvasesRef,
    layersRef,
    pushHistory,
    scheduleAutosave,
    scheduleComposite,
    selectionRegionRef,
    setThumbnailVersion,
    showToast,
  ]);

  const captureToClipboard = useCallback(
    (source: 'layer' | 'canvas'): HTMLCanvasElement | null => {
      const { width, height } = canvasSizeRef.current;
      const clip = createOffscreenCanvas(width, height);
      const cctx = clip.getContext('2d');
      if (!cctx) {
        releaseCanvas(clip);
        return null;
      }

      const sel = selectionRegionRef.current;
      cctx.save();
      if (sel) {
        applySelectionClip(cctx, sel, width, height);
      }

      if (source === 'canvas') {
        const flat = renderFlattenedCanvas(true);
        cctx.drawImage(flat, 0, 0);
        releaseCanvas(flat);
      } else {
        const activeCanvas = layerCanvasesRef.current.get(activeLayerIdRef.current);
        if (activeCanvas) {
          cctx.drawImage(activeCanvas, 0, 0);
        }
      }
      cctx.restore();

      if (clipboardCanvasRef.current && clipboardCanvasRef.current !== clip) {
        releaseCanvas(clipboardCanvasRef.current);
      }
      clipboardCanvasRef.current = clip;
      setHasClipboard(true);
      return clip;
    },
    [
      activeLayerIdRef,
      canvasSizeRef,
      clipboardCanvasRef,
      layerCanvasesRef,
      renderFlattenedCanvas,
      selectionRegionRef,
      setHasClipboard,
    ]
  );

  const pasteCanvasAsNewLayer = useCallback(
    (sourceCanvas: HTMLCanvasElement, layerLabel: string): string | null => {
      const { width, height } = canvasSizeRef.current;
      const maxRaster = getMaxRasterLayers(width, height);
      if (
        countRasterLayers(layersRef.current) >= maxRaster ||
        layersRef.current.length >= MAX_TOTAL_LAYERS
      ) {
        showToast(`Max ${maxRaster} paint layers reached`);
        return null;
      }
      const newId = createId('layer');
      const fresh = createOffscreenCanvas(width, height);
      const fctx = fresh.getContext('2d', { willReadFrequently: true });
      if (!fctx) return null;
      fctx.drawImage(sourceCanvas, 0, 0, width, height);
      const imgData = fctx.getImageData(0, 0, width, height);

      const prevActive = activeLayerIdRef.current;
      const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
      const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;
      const newLayer: LayerMeta = {
        id: newId,
        name: layerLabel,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        alphaLock: false,
      };

      layerCanvasesRef.current.set(newId, fresh);
      const nextLayers = [...layersRef.current];
      nextLayers.splice(insertIndex, 0, newLayer);
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      activeLayerIdRef.current = newId;
      setActiveLayerId(newId);

      pushHistory({
        type: 'layer-add',
        layer: newLayer,
        index: insertIndex,
        prevActiveId: prevActive,
        imageData: imgData,
      });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      return newId;
    },
    [
      activeLayerIdRef,
      canvasSizeRef,
      layerCanvasesRef,
      layersRef,
      pushHistory,
      scheduleAutosave,
      scheduleComposite,
      setActiveLayerId,
      setLayers,
      setThumbnailVersion,
      showToast,
    ]
  );

  const handleCopy = useCallback(() => {
    if (captureToClipboard('layer')) {
      showToast(selectionRegionRef.current ? 'Copied selection' : 'Copied layer');
    }
  }, [captureToClipboard, selectionRegionRef, showToast]);

  const handleCopyCanvas = useCallback(() => {
    if (captureToClipboard('canvas')) {
      showToast('Copied flattened canvas');
    }
  }, [captureToClipboard, showToast]);

  const handleCut = useCallback(() => {
    if (!captureToClipboard('layer')) return;
    if (selectionRegionRef.current) {
      handleClearSelectionPixels();
      showToast('Cut selection');
    } else {
      handleClearLayer(activeLayerIdRef.current);
      showToast('Cut layer');
    }
  }, [
    activeLayerIdRef,
    captureToClipboard,
    handleClearLayer,
    handleClearSelectionPixels,
    selectionRegionRef,
    showToast,
  ]);

  const handlePaste = useCallback(() => {
    const clip = clipboardCanvasRef.current;
    if (!clip) {
      showToast('Clipboard is empty');
      return;
    }
    pasteCanvasAsNewLayer(clip, 'Pasted Layer');
    showToast('Pasted to new layer');
  }, [clipboardCanvasRef, pasteCanvasAsNewLayer, showToast]);

  const handleCutAndPaste = useCallback(() => {
    const clip = captureToClipboard('layer');
    if (!clip) return;
    if (selectionRegionRef.current) {
      handleClearSelectionPixels();
      setSelectionRegion(null);
      setSelectionToolActive(false);
    } else {
      handleClearLayer(activeLayerIdRef.current);
    }
    pasteCanvasAsNewLayer(clip, 'Cut & Pasted');
    showToast('Cut & Pasted to new layer');
  }, [
    activeLayerIdRef,
    captureToClipboard,
    handleClearLayer,
    handleClearSelectionPixels,
    pasteCanvasAsNewLayer,
    selectionRegionRef,
    setSelectionRegion,
    setSelectionToolActive,
    showToast,
  ]);

  const handleCopyPasteSelection = useCallback(() => {
    const clip = captureToClipboard('layer');
    if (!clip) return;
    pasteCanvasAsNewLayer(clip, 'Selection Copy');
    setSelectionToolActive(false);
    setSelectionRegion(null);
    showToast('Copied selection to new layer');
  }, [
    captureToClipboard,
    pasteCanvasAsNewLayer,
    setSelectionRegion,
    setSelectionToolActive,
    showToast,
  ]);

  const handleDuplicateSelectionOrLayer = useCallback(() => {
    if (selectionRegionRef.current) {
      handleCopyPasteSelection();
    } else {
      handleDuplicateLayer(activeLayerIdRef.current);
    }
  }, [activeLayerIdRef, handleCopyPasteSelection, handleDuplicateLayer, selectionRegionRef]);

  const handleTransformSelection = useCallback(
    (initialMode: TransformSubMode) => {
      const sel = selectionRegionRef.current;
      const sourceLayerId = activeLayerIdRef.current;
      const sourceLayer = layersRef.current.find((l) => l.id === sourceLayerId);
      if (!sel || !sourceLayer) return;
      if (!sourceLayer.visible) {
        showToast('Active layer is hidden');
        return;
      }

      const { width, height } = canvasSizeRef.current;
      const maxRaster = getMaxRasterLayers(width, height);
      if (
        countRasterLayers(layersRef.current) >= maxRaster ||
        layersRef.current.length >= MAX_TOTAL_LAYERS
      ) {
        showToast(`Max ${maxRaster} paint layers reached`);
        return;
      }

      const srcCanvas = layerCanvasesRef.current.get(sourceLayerId);
      if (!srcCanvas) return;

      const extracted = createOffscreenCanvas(width, height);
      const ectx = extracted.getContext('2d');
      if (!ectx) {
        releaseCanvas(extracted);
        return;
      }
      ectx.save();
      applySelectionClip(ectx, sel, width, height);
      ectx.drawImage(srcCanvas, 0, 0);
      ectx.restore();

      if (findLayerContentBounds(extracted).isEmpty) {
        releaseCanvas(extracted);
        showToast('Nothing painted inside selection');
        return;
      }

      handleClearSelectionPixels();
      setSelectionRegion(null);
      setSelectionToolActive(false);

      const newLayerId = pasteCanvasAsNewLayer(extracted, 'Selection Transform');
      releaseCanvas(extracted);
      if (newLayerId) {
        startTransformForLayer(newLayerId, sourceLayerId, initialMode);
      }
    },
    [
      activeLayerIdRef,
      canvasSizeRef,
      handleClearSelectionPixels,
      layerCanvasesRef,
      layersRef,
      pasteCanvasAsNewLayer,
      selectionRegionRef,
      setSelectionRegion,
      setSelectionToolActive,
      showToast,
      startTransformForLayer,
    ]
  );

  const handleInsertPhotoLayer = useCallback(
    (file: File) => {
      const { width, height } = canvasSizeRef.current;
      const maxRaster = getMaxRasterLayers(width, height);
      if (
        countRasterLayers(layersRef.current) >= maxRaster ||
        layersRef.current.length >= MAX_TOTAL_LAYERS
      ) {
        showToast(`Max ${maxRaster} paint layers reached`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const img = new Image();
        img.onload = () => {
          const { width: w, height: h } = canvasSizeRef.current;
          const photoCanvas = createOffscreenCanvas(w, h);
          const pctx = photoCanvas.getContext('2d');
          if (!pctx) return;
          const fitScale = Math.min(
            (w * 0.9) / Math.max(1, img.naturalWidth),
            (h * 0.9) / Math.max(1, img.naturalHeight)
          );
          const dw = img.naturalWidth * fitScale;
          const dh = img.naturalHeight * fitScale;
          pctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
          pasteCanvasAsNewLayer(
            photoCanvas,
            file.name.replace(/\.[^.]+$/, '').slice(0, 18) || 'Inserted Photo'
          );
          releaseCanvas(photoCanvas);
          showToast('Photo inserted as new layer');
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    },
    [canvasSizeRef, layersRef, pasteCanvasAsNewLayer, showToast]
  );

  return {
    handleToggleSelectionTool,
    handleInvertSelection,
    handleDeselect,
    handleFillSelection,
    handleClearSelectionPixels,
    captureToClipboard,
    pasteCanvasAsNewLayer,
    handleCopy,
    handleCopyCanvas,
    handleCut,
    handlePaste,
    handleCutAndPaste,
    handleCopyPasteSelection,
    handleDuplicateSelectionOrLayer,
    handleTransformSelection,
    handleInsertPhotoLayer,
  };
}
