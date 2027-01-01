import React, { useCallback } from 'react';
import type { User } from 'firebase/auth';
import {
  BrushToolType,
  CanvasBgMode,
  CanvasPreset,
  GalleryArtworkSummary,
  LayerGroupMeta,
  LayerMeta,
  PaperTextureMode,
  ReferenceImageState,
  RulerConfig,
  SelectionRegion,
} from '../types/studio';
import type { CloudArtworkSummary, CloudSyncedLayerData } from '../utils/cloudSync';
import { exportNativePng, isCapacitorNative } from '../utils/nativeAndroid';
import type {
  DirectoryHandleLike,
  FolderSyncStatus,
  ProjectPackageExportInput,
} from '../utils/projectPackage';
import type { LayerTransformRecord } from '../utils/nonDestructiveTransform';
import type { PsdExportLayerInput } from '../utils/psdCodec';
import {
  IncrementalSaveCache,
  deleteProjectFromIndexedDB,
  drawBlobToCanvas,
  duplicateProjectInIndexedDB,
  emptyTrashInIndexedDB,
  listGalleryArtworks,
  loadProjectFromIndexedDB,
  renameProjectInIndexedDB,
  restoreProjectFromTrashInIndexedDB,
  setActiveArtworkId,
  trashProjectInIndexedDB,
} from '../utils/storage';
import { TimelapseFrame, TimelapseRecorder, loadImageElement } from '../utils/timelapseRecorder';
import {
  exportVectorLayersToSvg,
  renderVectorLayerToCanvas,
  rescaleVectorStrokeCoordinates,
} from '../utils/vectorInkEngine';
import {
  createId,
  createOffscreenCanvas,
  downloadBlobFile,
  releaseCanvas,
} from '../utils/studioHistoryHelpers';

export interface UseGalleryAndProjectIOOptions {
  cloudUser: User | null;
  activeBrush: BrushToolType;
  swatches: string[];
  galleryArtworks: GalleryArtworkSummary[];
  artworkIdRef: React.MutableRefObject<string>;
  artworkTitleRef: React.MutableRefObject<string>;
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  backgroundRef: React.MutableRefObject<CanvasBgMode>;
  paperTextureRef: React.MutableRefObject<PaperTextureMode>;
  paperTextureStrengthRef: React.MutableRefObject<number>;
  mirrorViewRef: React.MutableRefObject<boolean>;
  layersRef: React.MutableRefObject<LayerMeta[]>;
  activeLayerIdRef: React.MutableRefObject<string>;
  layerCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  layerGroupsRef: React.MutableRefObject<LayerGroupMeta[]>;
  groupMaskCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  nonDestructiveTransformsRef: React.MutableRefObject<Map<string, LayerTransformRecord>>;
  saveCacheRef: React.MutableRefObject<IncrementalSaveCache>;
  awaitingFirstCanvasSelectionRef: React.MutableRefObject<boolean>;
  animationAssistEnabledRef: React.MutableRefObject<boolean>;
  timelapseTimerRef: React.MutableRefObject<number | null>;
  timelapseRecorderRef: React.MutableRefObject<TimelapseRecorder>;
  captureTimelapseRef: React.MutableRefObject<((force?: boolean) => void) | null>;
  syncDirHandleRef: React.MutableRefObject<DirectoryHandleLike | null>;
  setArtworkId: React.Dispatch<React.SetStateAction<string>>;
  setArtworkTitle: React.Dispatch<React.SetStateAction<string>>;
  setCanvasSize: React.Dispatch<React.SetStateAction<{ width: number; height: number }>>;
  setBackground: React.Dispatch<React.SetStateAction<CanvasBgMode>>;
  setPaperTexture: React.Dispatch<React.SetStateAction<PaperTextureMode>>;
  setPaperTextureStrength: React.Dispatch<React.SetStateAction<number>>;
  setMirrorView: React.Dispatch<React.SetStateAction<boolean>>;
  setLayers: React.Dispatch<React.SetStateAction<LayerMeta[]>>;
  setLayerGroups: React.Dispatch<React.SetStateAction<LayerGroupMeta[]>>;
  setActiveLayerId: React.Dispatch<React.SetStateAction<string>>;
  setEditingGroupMaskId: React.Dispatch<React.SetStateAction<string | null>>;
  setEditingAdjustmentLayerId: React.Dispatch<React.SetStateAction<string | null>>;
  setSoloLayerState: React.Dispatch<
    React.SetStateAction<{ layerId: string; prevVisibility: Record<string, boolean> } | null>
  >;
  setSelectionRegion: React.Dispatch<React.SetStateAction<SelectionRegion | null>>;
  setSelectionToolActive: React.Dispatch<React.SetStateAction<boolean>>;
  setTransformState: React.Dispatch<React.SetStateAction<any>>;
  setReference: React.Dispatch<React.SetStateAction<ReferenceImageState | null>>;
  setRuler: React.Dispatch<React.SetStateAction<RulerConfig>>;
  setSwatches: React.Dispatch<React.SetStateAction<string[]>>;
  setTimelapseFrames: React.Dispatch<React.SetStateAction<TimelapseFrame[]>>;
  setThumbnailVersion: React.Dispatch<React.SetStateAction<number>>;
  setTopMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setExportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setGalleryOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setGalleryInitialNewPresets: React.Dispatch<React.SetStateAction<boolean>>;
  setGalleryArtworks: React.Dispatch<React.SetStateAction<GalleryArtworkSummary[]>>;
  setFolderSync: React.Dispatch<React.SetStateAction<FolderSyncStatus>>;
  resetAssistModes: () => void;
  closeAllPopovers: () => void;
  renderFlattenedCanvas: (includeBg: boolean) => HTMLCanvasElement;
  buildArtworkThumbnail: () => string | undefined;
  flushAutosave: (force?: boolean) => Promise<void>;
  ensureDocumentBuffers: (width: number, height: number) => void;
  clearHistoryStacks: () => void;
  syncHistoryMeta: () => void;
  resetSaveCache: () => void;
  fitCanvasToViewport: (width: number, height: number) => void;
  scheduleComposite: () => void;
  scheduleAutosave: () => void;
  showToast: (message: string) => void;
}

export function useGalleryAndProjectIO({
  cloudUser,
  activeBrush,
  swatches,
  galleryArtworks,
  artworkIdRef,
  artworkTitleRef,
  canvasSizeRef,
  backgroundRef,
  paperTextureRef,
  paperTextureStrengthRef,
  mirrorViewRef,
  layersRef,
  activeLayerIdRef,
  layerCanvasesRef,
  layerGroupsRef,
  groupMaskCanvasesRef,
  nonDestructiveTransformsRef,
  saveCacheRef,
  awaitingFirstCanvasSelectionRef,
  animationAssistEnabledRef,
  timelapseTimerRef,
  timelapseRecorderRef,
  captureTimelapseRef,
  syncDirHandleRef,
  setArtworkId,
  setArtworkTitle,
  setCanvasSize,
  setBackground,
  setPaperTexture,
  setPaperTextureStrength,
  setMirrorView,
  setLayers,
  setLayerGroups,
  setActiveLayerId,
  setEditingGroupMaskId,
  setEditingAdjustmentLayerId,
  setSoloLayerState,
  setSelectionRegion,
  setSelectionToolActive,
  setTransformState,
  setReference,
  setRuler,
  setSwatches,
  setTimelapseFrames,
  setThumbnailVersion,
  setTopMenuOpen,
  setExportOpen,
  setGalleryOpen,
  setGalleryInitialNewPresets,
  setGalleryArtworks,
  setFolderSync,
  resetAssistModes,
  closeAllPopovers,
  renderFlattenedCanvas,
  buildArtworkThumbnail,
  flushAutosave,
  ensureDocumentBuffers,
  clearHistoryStacks,
  syncHistoryMeta,
  resetSaveCache,
  fitCanvasToViewport,
  scheduleComposite,
  scheduleAutosave,
  showToast,
}: UseGalleryAndProjectIOOptions) {
  // Cloud Sync: Upload current artwork + layers + swatches to Firestore
  const handleSyncCurrentArtwork = useCallback(async () => {
    if (!cloudUser) return;
    const flat = renderFlattenedCanvas(true);
    try {
      const { syncArtworkToCloud } = await import('../utils/cloudSync');
      await syncArtworkToCloud({
        user: cloudUser,
        artworkId: artworkIdRef.current,
        title: artworkTitleRef.current,
        width: canvasSizeRef.current.width,
        height: canvasSizeRef.current.height,
        bgMode: backgroundRef.current,
        layers: layersRef.current,
        layerCanvases: layerCanvasesRef.current,
        previewCanvas: flat,
        frameCount: animationAssistEnabledRef.current ? layersRef.current.length : 1,
        preferredBrush: activeBrush,
        swatches,
      });
    } finally {
      releaseCanvas(flat);
    }
  }, [
    activeBrush,
    animationAssistEnabledRef,
    artworkIdRef,
    artworkTitleRef,
    backgroundRef,
    canvasSizeRef,
    cloudUser,
    layerCanvasesRef,
    layersRef,
    renderFlattenedCanvas,
    swatches,
  ]);

  // Cloud Sync: Open a cloud-synced artwork onto the studio stage
  const handleImportCloudArtwork = useCallback(
    async (art: CloudArtworkSummary, cloudLayers: CloudSyncedLayerData[]) => {
      const width = Math.min(4096, Math.max(64, Math.round(art.width || 1920)));
      const height = Math.min(4096, Math.max(64, Math.round(art.height || 1080)));
      const map = new Map<string, HTMLCanvasElement>();
      const metas: LayerMeta[] = [];
      resetSaveCache();

      const sorted = [...cloudLayers].sort((a, b) => a.orderIndex - b.orderIndex);
      if (sorted.length === 0) {
        const fallbackId = createId('layer');
        map.set(fallbackId, createOffscreenCanvas(width, height));
        metas.push({
          id: fallbackId,
          name: 'Layer 1',
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          alphaLock: false,
        });
      } else {
        for (const cl of sorted) {
          const c = createOffscreenCanvas(width, height);
          if (cl.imageDataUrl) {
            try {
              const img = await loadImageElement(cl.imageDataUrl);
              const lctx = c.getContext('2d');
              lctx?.drawImage(img, 0, 0, width, height);
            } catch {
              // Keep blank layer if decode fails
            }
          }
          map.set(cl.id, c);
          metas.push({
            id: cl.id,
            name: cl.name || 'Layer',
            visible: cl.visible,
            opacity: cl.opacity,
            blendMode: cl.blendMode || 'source-over',
            alphaLock: false,
            clipped: false,
          });
        }
      }

      for (const oldC of layerCanvasesRef.current.values()) releaseCanvas(oldC);
      for (const oldMask of groupMaskCanvasesRef.current.values()) releaseCanvas(oldMask);
      for (const rec of nonDestructiveTransformsRef.current.values()) {
        releaseCanvas(rec.pristineCanvas);
      }
      nonDestructiveTransformsRef.current.clear();

      setActiveArtworkId(art.id);
      artworkIdRef.current = art.id;
      setArtworkId(art.id);
      setArtworkTitle(art.title || 'Cloud Artwork');
      layerCanvasesRef.current = map;
      groupMaskCanvasesRef.current = new Map();
      layerGroupsRef.current = [];
      ensureDocumentBuffers(width, height);
      clearHistoryStacks();
      canvasSizeRef.current = { width, height };
      layersRef.current = metas;
      const validActive = metas[metas.length - 1].id;
      activeLayerIdRef.current = validActive;
      backgroundRef.current = art.bgMode;
      mirrorViewRef.current = false;
      resetAssistModes();

      setCanvasSize({ width, height });
      setBackground(art.bgMode);
      setMirrorView(false);
      setLayers(metas);
      setLayerGroups([]);
      setEditingGroupMaskId(null);
      setEditingAdjustmentLayerId(null);
      setActiveLayerId(validActive);
      setSoloLayerState(null);
      setSelectionRegion(null);
      setSelectionToolActive(false);
      setTransformState(null);
      setReference(null);
      syncHistoryMeta();
      if (timelapseTimerRef.current !== null) {
        window.clearTimeout(timelapseTimerRef.current);
        timelapseTimerRef.current = null;
      }
      timelapseRecorderRef.current.clear();
      setTimelapseFrames([]);
      setThumbnailVersion((v) => v + 1);
      fitCanvasToViewport(width, height);
      scheduleComposite();
      scheduleAutosave();
      window.requestAnimationFrame(() => captureTimelapseRef.current?.(true));
    },
    [
      activeLayerIdRef,
      artworkIdRef,
      backgroundRef,
      canvasSizeRef,
      captureTimelapseRef,
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      groupMaskCanvasesRef,
      layerCanvasesRef,
      layerGroupsRef,
      layersRef,
      mirrorViewRef,
      nonDestructiveTransformsRef,
      resetAssistModes,
      resetSaveCache,
      scheduleAutosave,
      scheduleComposite,
      setActiveLayerId,
      setArtworkId,
      setArtworkTitle,
      setBackground,
      setCanvasSize,
      setEditingAdjustmentLayerId,
      setEditingGroupMaskId,
      setLayerGroups,
      setLayers,
      setMirrorView,
      setReference,
      setSelectionRegion,
      setSelectionToolActive,
      setSoloLayerState,
      setThumbnailVersion,
      setTimelapseFrames,
      setTransformState,
      syncHistoryMeta,
      timelapseRecorderRef,
      timelapseTimerRef,
    ]
  );

  const handleApplySyncedSwatches = useCallback(
    (nextSwatches: string[]) => {
      if (nextSwatches.length > 0) {
        setSwatches(nextSwatches);
      }
    },
    [setSwatches]
  );

  // Layered PSD Export, Resolution-Independent SVG Export & Open Project Package Export
  const handleExportPsd = useCallback(
    async (filename: string, includeBg: boolean) => {
      try {
        const { width, height } = canvasSizeRef.current;
        const flattened = renderFlattenedCanvas(includeBg);
        const psdLayers: PsdExportLayerInput[] = [];
        for (const layer of layersRef.current) {
          if (layer.kind === 'adjustment') continue;
          const c = layerCanvasesRef.current.get(layer.id);
          if (!c) continue;
          psdLayers.push({ meta: layer, canvas: c });
        }
        const { encodePsdDocument } = await import('../utils/psdCodec');
        const blob = encodePsdDocument({
          width,
          height,
          layers: psdLayers,
          flattenedCanvas: flattened,
          includeBackgroundAlpha: !includeBg || backgroundRef.current === 'transparent',
        });
        releaseCanvas(flattened);
        const clean = (filename.trim() || artworkTitleRef.current || 'atelier-artwork').replace(
          /\.psd$/i,
          ''
        );
        downloadBlobFile(blob, `${clean}.psd`);
        showToast(`Exported Layered PSD (${psdLayers.length} layers)`);
      } catch {
        showToast('Failed to export PSD');
      }
    },
    [
      artworkTitleRef,
      backgroundRef,
      canvasSizeRef,
      layerCanvasesRef,
      layersRef,
      renderFlattenedCanvas,
      showToast,
    ]
  );

  const handleExportSvg = useCallback(
    (filename?: string, includeBg = false, singleLayerId?: string) => {
      const { width, height } = canvasSizeRef.current;
      const targetLayers = singleLayerId
        ? layersRef.current.filter((l) => l.id === singleLayerId)
        : layersRef.current;
      const hasStrokes = targetLayers.some(
        (l) => l.kind === 'vector' && (l.vectorStrokes?.length ?? 0) > 0
      );
      if (!hasStrokes) {
        showToast('Draw on a Vector Ink layer first to export SVG');
        return;
      }
      const svgText = exportVectorLayersToSvg(
        targetLayers,
        width,
        height,
        includeBg ? backgroundRef.current : undefined
      );
      const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const baseName =
        filename?.trim() ||
        (singleLayerId
          ? targetLayers[0]?.name || 'vector-ink'
          : artworkTitleRef.current || 'atelier-vector');
      const clean = baseName.replace(/\.svg$/i, '');
      downloadBlobFile(blob, `${clean}.svg`);
      showToast('Exported Vector SVG');
    },
    [artworkTitleRef, backgroundRef, canvasSizeRef, layersRef, showToast]
  );

  const handleExportOpenPackage = useCallback(
    async (filename: string) => {
      try {
        const thumb = buildArtworkThumbnail();
        const pkgInput: ProjectPackageExportInput = {
          id: artworkIdRef.current,
          title: artworkTitleRef.current,
          width: canvasSizeRef.current.width,
          height: canvasSizeRef.current.height,
          background: backgroundRef.current,
          paperTexture: paperTextureRef.current,
          paperTextureStrength: paperTextureStrengthRef.current,
          activeLayerId: activeLayerIdRef.current,
          layers: layersRef.current,
          layerCanvases: layerCanvasesRef.current,
          layerGroups: layerGroupsRef.current,
          groupMaskCanvases: groupMaskCanvasesRef.current,
          thumbnailDataUrl: thumb,
        };
        const { exportOpenProjectPackageZip } = await import('../utils/projectPackage');
        const blob = await exportOpenProjectPackageZip(pkgInput);
        const clean = (filename.trim() || artworkTitleRef.current || 'atelier-project').replace(
          /(\.atelier)?\.zip$/i,
          ''
        );
        downloadBlobFile(blob, `${clean}.atelier.zip`);
        showToast('Saved Open Project Package (.atelier.zip)');
      } catch {
        showToast('Failed to export Open Project Package');
      }
    },
    [
      activeLayerIdRef,
      artworkIdRef,
      artworkTitleRef,
      backgroundRef,
      buildArtworkThumbnail,
      canvasSizeRef,
      groupMaskCanvasesRef,
      layerCanvasesRef,
      layerGroupsRef,
      layersRef,
      paperTextureRef,
      paperTextureStrengthRef,
      showToast,
    ]
  );

  const handleUpscaleCanvas2x = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    if (Math.max(width, height) > 2200) {
      showToast('Canvas is already ultra high-res');
      return;
    }
    const nextW = width * 2;
    const nextH = height * 2;
    const upgradedMap = new Map<string, HTMLCanvasElement>();
    const upgradedLayers: LayerMeta[] = [];

    for (const layer of layersRef.current) {
      if (layer.kind === 'adjustment') {
        upgradedMap.set(layer.id, createOffscreenCanvas(1, 1));
        upgradedLayers.push(layer);
        continue;
      }
      const newC = createOffscreenCanvas(nextW, nextH);
      if (layer.kind === 'vector') {
        const scaledStrokes = rescaleVectorStrokeCoordinates(layer.vectorStrokes ?? [], 2, 2);
        renderVectorLayerToCanvas(scaledStrokes, newC);
        upgradedMap.set(layer.id, newC);
        upgradedLayers.push({ ...layer, vectorStrokes: scaledStrokes });
      } else {
        const oldC = layerCanvasesRef.current.get(layer.id);
        const nctx = newC.getContext('2d');
        if (nctx && oldC) {
          nctx.imageSmoothingEnabled = true;
          nctx.imageSmoothingQuality = 'high';
          nctx.drawImage(oldC, 0, 0, nextW, nextH);
        }
        upgradedMap.set(layer.id, newC);
        upgradedLayers.push(layer);
      }
    }

    for (const oldC of layerCanvasesRef.current.values()) {
      releaseCanvas(oldC);
    }
    layerCanvasesRef.current = upgradedMap;
    layersRef.current = upgradedLayers;
    ensureDocumentBuffers(nextW, nextH);
    clearHistoryStacks();
    resetSaveCache();
    canvasSizeRef.current = { width: nextW, height: nextH };

    setLayers(upgradedLayers);
    setCanvasSize({ width: nextW, height: nextH });
    syncHistoryMeta();
    setThumbnailVersion((v) => v + 1);
    fitCanvasToViewport(nextW, nextH);
    scheduleComposite();
    scheduleAutosave();
    showToast(`Upgraded to HD (${nextW}×${nextH})`);
  }, [
    canvasSizeRef,
    clearHistoryStacks,
    ensureDocumentBuffers,
    fitCanvasToViewport,
    layerCanvasesRef,
    layersRef,
    resetSaveCache,
    scheduleAutosave,
    scheduleComposite,
    setCanvasSize,
    setLayers,
    setThumbnailVersion,
    showToast,
    syncHistoryMeta,
  ]);

  const handleResizeCanvas = useCallback(
    (rawWidth: number, rawHeight: number) => {
      const nextW = Math.max(256, Math.min(4096, Math.round(rawWidth)));
      const nextH = Math.max(256, Math.min(4096, Math.round(rawHeight)));
      const { width: prevW, height: prevH } = canvasSizeRef.current;
      if (nextW === prevW && nextH === prevH) return;

      const offsetX = Math.round((nextW - prevW) / 2);
      const offsetY = Math.round((nextH - prevH) / 2);
      const resizedMap = new Map<string, HTMLCanvasElement>();
      const resizedLayers: LayerMeta[] = [];

      for (const layer of layersRef.current) {
        if (layer.kind === 'adjustment') {
          resizedMap.set(layer.id, createOffscreenCanvas(1, 1));
          resizedLayers.push(layer);
          continue;
        }
        const newC = createOffscreenCanvas(nextW, nextH);
        if (layer.kind === 'vector') {
          const shiftedStrokes = (layer.vectorStrokes ?? []).map((s) => ({
            ...s,
            points: s.points.map((pt) => ({
              ...pt,
              x: pt.x + offsetX,
              y: pt.y + offsetY,
            })),
          }));
          renderVectorLayerToCanvas(shiftedStrokes, newC);
          resizedMap.set(layer.id, newC);
          resizedLayers.push({ ...layer, vectorStrokes: shiftedStrokes });
        } else {
          const oldC = layerCanvasesRef.current.get(layer.id);
          const nctx = newC.getContext('2d');
          if (nctx && oldC) {
            nctx.imageSmoothingEnabled = true;
            nctx.imageSmoothingQuality = 'high';
            nctx.drawImage(oldC, offsetX, offsetY);
          }
          resizedMap.set(layer.id, newC);
          resizedLayers.push(layer);
        }
      }

      for (const oldC of layerCanvasesRef.current.values()) {
        releaseCanvas(oldC);
      }
      layerCanvasesRef.current = resizedMap;
      layersRef.current = resizedLayers;
      ensureDocumentBuffers(nextW, nextH);
      clearHistoryStacks();
      resetSaveCache();
      canvasSizeRef.current = { width: nextW, height: nextH };

      setLayers(resizedLayers);
      setCanvasSize({ width: nextW, height: nextH });
      setRuler((prev) => ({
        ...prev,
        x1: Math.round(nextW * 0.2),
        y1: Math.round(nextH * 0.5),
        x2: Math.round(nextW * 0.8),
        y2: Math.round(nextH * 0.5),
      }));
      syncHistoryMeta();
      setThumbnailVersion((v) => v + 1);
      fitCanvasToViewport(nextW, nextH);
      scheduleComposite();
      scheduleAutosave();
      showToast(`Canvas resized to ${nextW}×${nextH}`);
    },
    [
      canvasSizeRef,
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      layerCanvasesRef,
      layersRef,
      resetSaveCache,
      scheduleAutosave,
      scheduleComposite,
      setCanvasSize,
      setLayers,
      setRuler,
      setThumbnailVersion,
      showToast,
      syncHistoryMeta,
    ]
  );

  const handleCreateNewCanvas = useCallback(
    (preset: CanvasPreset) => {
      const { width, height } = preset;
      const newId = createId('layer');
      const freshMap = new Map<string, HTMLCanvasElement>();
      freshMap.set(newId, createOffscreenCanvas(width, height));

      for (const oldC of layerCanvasesRef.current.values()) releaseCanvas(oldC);
      for (const oldMask of groupMaskCanvasesRef.current.values()) releaseCanvas(oldMask);
      groupMaskCanvasesRef.current.clear();
      for (const rec of nonDestructiveTransformsRef.current.values()) {
        releaseCanvas(rec.pristineCanvas);
      }
      nonDestructiveTransformsRef.current.clear();
      layerCanvasesRef.current = freshMap;
      layerGroupsRef.current = [];
      ensureDocumentBuffers(width, height);
      clearHistoryStacks();
      resetSaveCache();

      const freshLayer: LayerMeta = {
        id: newId,
        name: 'Layer 1',
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        alphaLock: false,
      };

      canvasSizeRef.current = { width, height };
      layersRef.current = [freshLayer];
      activeLayerIdRef.current = newId;
      mirrorViewRef.current = false;
      resetAssistModes();

      setCanvasSize({ width, height });
      setLayers([freshLayer]);
      setLayerGroups([]);
      setEditingGroupMaskId(null);
      setEditingAdjustmentLayerId(null);
      setActiveLayerId(newId);
      setSoloLayerState(null);
      setMirrorView(false);
      setTransformState(null);
      setRuler((prev) => ({
        ...prev,
        x1: Math.round(width * 0.2),
        y1: Math.round(height * 0.5),
        x2: Math.round(width * 0.8),
        y2: Math.round(height * 0.5),
      }));
      syncHistoryMeta();
      setThumbnailVersion((v) => v + 1);
      fitCanvasToViewport(width, height);
      scheduleComposite();
      scheduleAutosave();
      showToast(`New ${preset.label}`);
    },
    [
      activeLayerIdRef,
      canvasSizeRef,
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      groupMaskCanvasesRef,
      layerCanvasesRef,
      layerGroupsRef,
      layersRef,
      mirrorViewRef,
      nonDestructiveTransformsRef,
      resetAssistModes,
      resetSaveCache,
      scheduleAutosave,
      scheduleComposite,
      setActiveLayerId,
      setCanvasSize,
      setEditingAdjustmentLayerId,
      setEditingGroupMaskId,
      setLayerGroups,
      setLayers,
      setMirrorView,
      setRuler,
      setSoloLayerState,
      setThumbnailVersion,
      setTransformState,
      showToast,
      syncHistoryMeta,
    ]
  );

  // Quick PNG/JPG export & native Share Sheet
  const handleQuickExportPng = useCallback(async () => {
    const flat = renderFlattenedCanvas(true);
    const fileName = `${(artworkTitleRef.current || 'artwork').toLowerCase().replace(/\s+/g, '-')}.png`;
    const dataUrl = flat.toDataURL('image/png');
    if (isCapacitorNative()) {
      const res = await exportNativePng(dataUrl, fileName, false);
      if (res?.ok) {
        showToast(res.shared ? 'Ready to save/share PNG' : 'Saved PNG to Documents/AtelierTouch');
      }
      return;
    }
    const link = document.createElement('a');
    link.download = fileName;
    link.href = dataUrl;
    link.click();
    showToast('Exported PNG');
  }, [artworkTitleRef, renderFlattenedCanvas, showToast]);

  const handleQuickExportTransparentPng = useCallback(async () => {
    const flat = renderFlattenedCanvas(false);
    const fileName = `${(artworkTitleRef.current || 'artwork').toLowerCase().replace(/\s+/g, '-')}-transparent.png`;
    const dataUrl = flat.toDataURL('image/png');
    if (isCapacitorNative()) {
      const res = await exportNativePng(dataUrl, fileName, false);
      if (res?.ok) {
        showToast(
          res.shared
            ? 'Ready to save/share Transparent PNG'
            : 'Saved Transparent PNG to Documents/AtelierTouch'
        );
      }
      return;
    }
    const link = document.createElement('a');
    link.download = fileName;
    link.href = dataUrl;
    link.click();
    showToast('Exported Transparent PNG');
  }, [artworkTitleRef, renderFlattenedCanvas, showToast]);

  const handleQuickExportJpg = useCallback(async () => {
    const flat = renderFlattenedCanvas(true);
    const out = document.createElement('canvas');
    out.width = flat.width;
    out.height = flat.height;
    const octx = out.getContext('2d');
    if (octx) {
      octx.fillStyle = '#FFFFFF';
      octx.fillRect(0, 0, out.width, out.height);
      octx.drawImage(flat, 0, 0);
    }
    const fileName = `${(artworkTitleRef.current || 'artwork').toLowerCase().replace(/\s+/g, '-')}.jpg`;
    const dataUrl = out.toDataURL('image/jpeg', 0.92);
    if (isCapacitorNative()) {
      const res = await exportNativePng(dataUrl, fileName, false);
      if (res?.ok) {
        showToast(res.shared ? 'Ready to save/share JPG' : 'Saved JPG to Documents/AtelierTouch');
      }
      return;
    }
    const link = document.createElement('a');
    link.download = fileName;
    link.href = dataUrl;
    link.click();
    showToast('Exported JPG');
  }, [artworkTitleRef, renderFlattenedCanvas, showToast]);

  const handleShareArtworkImmediately = useCallback(async () => {
    setTopMenuOpen(false);
    const flat = renderFlattenedCanvas(true);
    const title = artworkTitleRef.current || 'Atelier Touch Artwork';
    const fileName = `${title.toLowerCase().replace(/\s+/g, '-')}.png`;

    if (isCapacitorNative()) {
      const dataUrl = flat.toDataURL('image/png');
      const res = await exportNativePng(dataUrl, fileName, true);
      if (res && !res.ok) {
        showToast('Share cancelled');
      }
      return;
    }

    try {
      const blob = await new Promise<Blob | null>((resolve) => flat.toBlob(resolve, 'image/png'));
      if (blob) {
        const file = new File([blob], fileName, { type: 'image/png' });
        const nav = navigator as Navigator & {
          canShare?: (data?: ShareData) => boolean;
        };
        if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
          await nav.share({
            title,
            files: [file],
          });
          return;
        }
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return;
      }
    }

    closeAllPopovers();
    setExportOpen(true);
  }, [
    artworkTitleRef,
    closeAllPopovers,
    renderFlattenedCanvas,
    setExportOpen,
    setTopMenuOpen,
    showToast,
  ]);

  // Multi-Artwork Gallery Handlers
  const refreshGalleryList = useCallback(async () => {
    await flushAutosave(true);
    const list = await listGalleryArtworks();
    setGalleryArtworks(list);
  }, [flushAutosave, setGalleryArtworks]);

  const handleOpenGallery = useCallback(async () => {
    closeAllPopovers();
    setSelectionToolActive(false);
    await refreshGalleryList();
    setGalleryInitialNewPresets(false);
    setGalleryOpen(true);
  }, [
    closeAllPopovers,
    refreshGalleryList,
    setGalleryInitialNewPresets,
    setGalleryOpen,
    setSelectionToolActive,
  ]);

  const handleOpenArtworkFromGallery = useCallback(
    async (targetId: string) => {
      if (targetId === artworkIdRef.current && !awaitingFirstCanvasSelectionRef.current) return;
      if (!awaitingFirstCanvasSelectionRef.current) {
        await flushAutosave(true);
      }
      awaitingFirstCanvasSelectionRef.current = false;
      const saved = await loadProjectFromIndexedDB(targetId);
      if (!saved || saved.layers.length === 0) return;

      const { width, height } = saved;
      const map = new Map<string, HTMLCanvasElement>();
      const metas: LayerMeta[] = [];
      resetSaveCache();

      for (const rec of saved.layers) {
        const c = createOffscreenCanvas(width, height);
        try {
          await drawBlobToCanvas(rec.blob, c);
        } catch {
          // Keep blank layer if decode fails
        }
        if (rec.blob) {
          saveCacheRef.current.layerBlobs.set(rec.id, rec.blob);
        }
        if (
          rec.kind === 'vector' &&
          Array.isArray(rec.vectorStrokes) &&
          rec.vectorStrokes.length > 0
        ) {
          renderVectorLayerToCanvas(rec.vectorStrokes, c);
        }
        map.set(rec.id, c);
        metas.push({
          id: rec.id,
          name: rec.name,
          visible: rec.visible,
          opacity: rec.opacity,
          blendMode: rec.blendMode ?? 'source-over',
          alphaLock: rec.alphaLock ?? false,
          clipped: rec.clipped ?? false,
          kind: rec.kind,
          adjustment: rec.adjustment,
          vectorStrokes: rec.vectorStrokes,
          groupId: rec.groupId ?? null,
        });
      }

      const hydratedGroups: LayerGroupMeta[] = [];
      const hydratedMasks = new Map<string, HTMLCanvasElement>();
      if (Array.isArray(saved.layerGroups)) {
        for (const g of saved.layerGroups) {
          hydratedGroups.push({
            id: g.id,
            name: g.name,
            visible: g.visible,
            opacity: g.opacity,
            blendMode: g.blendMode ?? 'source-over',
            collapsed: g.collapsed ?? false,
            maskEnabled: g.maskEnabled ?? false,
            maskInverted: g.maskInverted ?? false,
          });
          if (g.maskEnabled) {
            const mc = createOffscreenCanvas(width, height);
            const mctx = mc.getContext('2d');
            if (g.maskBlob) {
              try {
                await drawBlobToCanvas(g.maskBlob, mc);
              } catch {
                if (mctx) {
                  mctx.fillStyle = '#FFFFFF';
                  mctx.fillRect(0, 0, width, height);
                }
              }
            } else if (mctx) {
              mctx.fillStyle = '#FFFFFF';
              mctx.fillRect(0, 0, width, height);
            }
            hydratedMasks.set(g.id, mc);
          }
        }
      }

      for (const oldC of layerCanvasesRef.current.values()) releaseCanvas(oldC);
      for (const oldMask of groupMaskCanvasesRef.current.values()) releaseCanvas(oldMask);
      for (const rec of nonDestructiveTransformsRef.current.values()) {
        releaseCanvas(rec.pristineCanvas);
      }
      nonDestructiveTransformsRef.current.clear();

      setActiveArtworkId(targetId);
      artworkIdRef.current = targetId;
      setArtworkId(targetId);
      setArtworkTitle(saved.title || 'Untitled Artwork');
      layerCanvasesRef.current = map;
      groupMaskCanvasesRef.current = hydratedMasks;
      layerGroupsRef.current = hydratedGroups;
      ensureDocumentBuffers(width, height);
      clearHistoryStacks();
      canvasSizeRef.current = { width, height };
      layersRef.current = metas;
      const validActive = metas.some((m) => m.id === saved.activeLayerId)
        ? saved.activeLayerId
        : metas[metas.length - 1].id;
      activeLayerIdRef.current = validActive;
      backgroundRef.current = saved.background;
      const nextTexture: PaperTextureMode = saved.paperTexture ?? 'smooth';
      const nextStrength = saved.paperTextureStrength ?? 0.75;
      paperTextureRef.current = nextTexture;
      paperTextureStrengthRef.current = nextStrength;
      mirrorViewRef.current = false;
      resetAssistModes();

      setCanvasSize({ width, height });
      setBackground(saved.background);
      setPaperTexture(nextTexture);
      setPaperTextureStrength(nextStrength);
      setMirrorView(false);
      if (timelapseTimerRef.current !== null) {
        window.clearTimeout(timelapseTimerRef.current);
        timelapseTimerRef.current = null;
      }
      timelapseRecorderRef.current.clear();
      setTimelapseFrames([]);
      setLayers(metas);
      setLayerGroups(hydratedGroups);
      setEditingGroupMaskId(null);
      setEditingAdjustmentLayerId(null);
      setActiveLayerId(validActive);
      setSoloLayerState(null);
      setSelectionRegion(null);
      setSelectionToolActive(false);
      setTransformState(null);
      setReference(null);
      syncHistoryMeta();
      setThumbnailVersion((v) => v + 1);
      fitCanvasToViewport(width, height);
      scheduleComposite();
      showToast(`Opened ${saved.title || 'Artwork'}`);
    },
    [
      activeLayerIdRef,
      artworkIdRef,
      awaitingFirstCanvasSelectionRef,
      backgroundRef,
      canvasSizeRef,
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      flushAutosave,
      groupMaskCanvasesRef,
      layerCanvasesRef,
      layerGroupsRef,
      layersRef,
      mirrorViewRef,
      nonDestructiveTransformsRef,
      paperTextureRef,
      paperTextureStrengthRef,
      resetAssistModes,
      resetSaveCache,
      saveCacheRef,
      scheduleComposite,
      setActiveLayerId,
      setArtworkId,
      setArtworkTitle,
      setBackground,
      setCanvasSize,
      setEditingAdjustmentLayerId,
      setEditingGroupMaskId,
      setLayerGroups,
      setLayers,
      setMirrorView,
      setPaperTexture,
      setPaperTextureStrength,
      setReference,
      setSelectionRegion,
      setSelectionToolActive,
      setSoloLayerState,
      setThumbnailVersion,
      setTimelapseFrames,
      setTransformState,
      showToast,
      syncHistoryMeta,
      timelapseRecorderRef,
      timelapseTimerRef,
    ]
  );

  // Import Layered Photoshop (.PSD) & Open Project Packages (.atelier.zip) + Folder Auto-Sync
  const handleImportPsdFile = useCallback(
    async (file: File) => {
      try {
        if (!awaitingFirstCanvasSelectionRef.current) {
          await flushAutosave(true);
        }
        awaitingFirstCanvasSelectionRef.current = false;
        const buf = await file.arrayBuffer();
        const { decodePsdDocument } = await import('../utils/psdCodec');
        const doc = decodePsdDocument(buf, file.name);
        const newArtId = createId('art');
        const map = new Map<string, HTMLCanvasElement>();
        const metas: LayerMeta[] = [];

        for (const l of doc.layers) {
          const id = createId('layer');
          map.set(id, l.canvas);
          metas.push({
            id,
            name: l.name,
            visible: l.visible,
            opacity: l.opacity,
            blendMode: l.blendMode,
            alphaLock: false,
            clipped: l.clipped,
          });
        }
        if (metas.length === 0) {
          const fallbackId = createId('layer');
          map.set(fallbackId, createOffscreenCanvas(doc.width, doc.height));
          metas.push({
            id: fallbackId,
            name: 'Layer 1',
            visible: true,
            opacity: 1,
            blendMode: 'source-over',
            alphaLock: false,
          });
        }

        for (const oldC of layerCanvasesRef.current.values()) releaseCanvas(oldC);
        for (const oldMask of groupMaskCanvasesRef.current.values()) releaseCanvas(oldMask);
        for (const rec of nonDestructiveTransformsRef.current.values()) {
          releaseCanvas(rec.pristineCanvas);
        }
        nonDestructiveTransformsRef.current.clear();

        const nextActiveId = metas[metas.length - 1].id;
        setActiveArtworkId(newArtId);
        artworkIdRef.current = newArtId;
        artworkTitleRef.current = doc.title;
        setArtworkId(newArtId);
        setArtworkTitle(doc.title);

        layerCanvasesRef.current = map;
        groupMaskCanvasesRef.current = new Map();
        layerGroupsRef.current = [];
        ensureDocumentBuffers(doc.width, doc.height);
        clearHistoryStacks();
        resetSaveCache();
        canvasSizeRef.current = { width: doc.width, height: doc.height };
        layersRef.current = metas;
        activeLayerIdRef.current = nextActiveId;
        backgroundRef.current = '#FFFFFF';
        paperTextureRef.current = 'smooth';
        paperTextureStrengthRef.current = 0.75;

        setCanvasSize({ width: doc.width, height: doc.height });
        setBackground('#FFFFFF');
        setPaperTexture('smooth');
        setPaperTextureStrength(0.75);
        setLayers(metas);
        setLayerGroups([]);
        setEditingGroupMaskId(null);
        setEditingAdjustmentLayerId(null);
        setActiveLayerId(nextActiveId);
        setSoloLayerState(null);
        setSelectionRegion(null);
        setSelectionToolActive(false);
        setTransformState(null);
        setReference(null);
        setGalleryOpen(false);
        syncHistoryMeta();
        setThumbnailVersion((v) => v + 1);
        fitCanvasToViewport(doc.width, doc.height);
        scheduleComposite();
        await flushAutosave(true);
        const list = await listGalleryArtworks();
        setGalleryArtworks(list);
        showToast(
          doc.trimmedCount && doc.trimmedCount > 0
            ? `Imported PSD · ${metas.length} layers (${doc.trimmedCount} trimmed to fit memory limit)`
            : `Imported PSD · ${metas.length} layers`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to parse PSD file';
        showToast(msg);
      }
    },
    [
      activeLayerIdRef,
      artworkIdRef,
      artworkTitleRef,
      awaitingFirstCanvasSelectionRef,
      backgroundRef,
      canvasSizeRef,
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      flushAutosave,
      groupMaskCanvasesRef,
      layerCanvasesRef,
      layerGroupsRef,
      layersRef,
      nonDestructiveTransformsRef,
      paperTextureRef,
      paperTextureStrengthRef,
      resetSaveCache,
      scheduleComposite,
      setActiveLayerId,
      setArtworkId,
      setArtworkTitle,
      setBackground,
      setCanvasSize,
      setEditingAdjustmentLayerId,
      setEditingGroupMaskId,
      setGalleryArtworks,
      setGalleryOpen,
      setLayerGroups,
      setLayers,
      setPaperTexture,
      setPaperTextureStrength,
      setReference,
      setSelectionRegion,
      setSelectionToolActive,
      setSoloLayerState,
      setThumbnailVersion,
      setTransformState,
      showToast,
      syncHistoryMeta,
    ]
  );

  const handleImportOpenPackageFile = useCallback(
    async (file: File) => {
      try {
        if (!awaitingFirstCanvasSelectionRef.current) {
          await flushAutosave(true);
        }
        awaitingFirstCanvasSelectionRef.current = false;
        const buf = await file.arrayBuffer();
        const { importOpenProjectPackageZip } = await import('../utils/projectPackage');
        const { manifest, layerBlobs, maskBlobs } = await importOpenProjectPackageZip(buf);
        const { width, height } = manifest;
        const newArtId = createId('art');
        const map = new Map<string, HTMLCanvasElement>();
        const metas: LayerMeta[] = [];

        for (const rec of manifest.layers.slice(0, 12)) {
          const c =
            rec.kind === 'adjustment'
              ? createOffscreenCanvas(1, 1)
              : createOffscreenCanvas(width, height);
          if (
            rec.kind === 'vector' &&
            Array.isArray(rec.vectorStrokes) &&
            rec.vectorStrokes.length > 0
          ) {
            renderVectorLayerToCanvas(rec.vectorStrokes, c);
          } else {
            const blob = layerBlobs.get(rec.id);
            if (blob && rec.kind !== 'adjustment') {
              try {
                await drawBlobToCanvas(blob, c);
              } catch {
                // Keep blank layer if PNG fails
              }
            }
          }
          map.set(rec.id, c);
          metas.push({
            id: rec.id,
            name: rec.name,
            visible: rec.visible,
            opacity: rec.opacity,
            blendMode: rec.blendMode ?? 'source-over',
            alphaLock: rec.alphaLock ?? false,
            clipped: rec.clipped ?? false,
            kind: rec.kind,
            adjustment: rec.adjustment,
            vectorStrokes: rec.vectorStrokes,
            groupId: rec.groupId ?? null,
          });
        }

        const hydratedGroups: LayerGroupMeta[] = [];
        const hydratedMasks = new Map<string, HTMLCanvasElement>();
        for (const g of manifest.layerGroups ?? []) {
          hydratedGroups.push({
            id: g.id,
            name: g.name,
            visible: g.visible,
            opacity: g.opacity,
            blendMode: g.blendMode ?? 'source-over',
            collapsed: g.collapsed ?? false,
            maskEnabled: g.maskEnabled ?? false,
            maskInverted: g.maskInverted ?? false,
          });
          if (g.maskEnabled) {
            const mc = createOffscreenCanvas(width, height);
            const mctx = mc.getContext('2d');
            const mBlob = maskBlobs.get(g.id);
            if (mBlob) {
              try {
                await drawBlobToCanvas(mBlob, mc);
              } catch {
                if (mctx) {
                  mctx.fillStyle = '#FFFFFF';
                  mctx.fillRect(0, 0, width, height);
                }
              }
            } else if (mctx) {
              mctx.fillStyle = '#FFFFFF';
              mctx.fillRect(0, 0, width, height);
            }
            hydratedMasks.set(g.id, mc);
          }
        }

        for (const oldC of layerCanvasesRef.current.values()) releaseCanvas(oldC);
        for (const oldMask of groupMaskCanvasesRef.current.values()) releaseCanvas(oldMask);
        for (const rec of nonDestructiveTransformsRef.current.values()) {
          releaseCanvas(rec.pristineCanvas);
        }
        nonDestructiveTransformsRef.current.clear();

        const validActive = metas.some((m) => m.id === manifest.activeLayerId)
          ? manifest.activeLayerId
          : metas[metas.length - 1]?.id ?? 'layer-base';

        setActiveArtworkId(newArtId);
        artworkIdRef.current = newArtId;
        artworkTitleRef.current = manifest.title || 'Imported Project';
        setArtworkId(newArtId);
        setArtworkTitle(manifest.title || 'Imported Project');

        layerCanvasesRef.current = map;
        groupMaskCanvasesRef.current = hydratedMasks;
        layerGroupsRef.current = hydratedGroups;
        ensureDocumentBuffers(width, height);
        clearHistoryStacks();
        resetSaveCache();
        canvasSizeRef.current = { width, height };
        layersRef.current = metas;
        activeLayerIdRef.current = validActive;
        backgroundRef.current = manifest.background ?? '#FFFFFF';
        paperTextureRef.current = manifest.paperTexture ?? 'smooth';
        paperTextureStrengthRef.current = manifest.paperTextureStrength ?? 0.75;

        setCanvasSize({ width, height });
        setBackground(manifest.background ?? '#FFFFFF');
        setPaperTexture(manifest.paperTexture ?? 'smooth');
        setPaperTextureStrength(manifest.paperTextureStrength ?? 0.75);
        setLayers(metas);
        setLayerGroups(hydratedGroups);
        setEditingGroupMaskId(null);
        setEditingAdjustmentLayerId(null);
        setActiveLayerId(validActive);
        setSoloLayerState(null);
        setSelectionRegion(null);
        setSelectionToolActive(false);
        setTransformState(null);
        setReference(null);
        setGalleryOpen(false);
        syncHistoryMeta();
        setThumbnailVersion((v) => v + 1);
        fitCanvasToViewport(width, height);
        scheduleComposite();
        await flushAutosave(true);
        const list = await listGalleryArtworks();
        setGalleryArtworks(list);
        showToast(`Imported ${manifest.title || 'Open Package'}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to open project package';
        showToast(msg);
      }
    },
    [
      activeLayerIdRef,
      artworkIdRef,
      artworkTitleRef,
      awaitingFirstCanvasSelectionRef,
      backgroundRef,
      canvasSizeRef,
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      flushAutosave,
      groupMaskCanvasesRef,
      layerCanvasesRef,
      layerGroupsRef,
      layersRef,
      nonDestructiveTransformsRef,
      paperTextureRef,
      paperTextureStrengthRef,
      resetSaveCache,
      scheduleComposite,
      setActiveLayerId,
      setArtworkId,
      setArtworkTitle,
      setBackground,
      setCanvasSize,
      setEditingAdjustmentLayerId,
      setEditingGroupMaskId,
      setGalleryArtworks,
      setGalleryOpen,
      setLayerGroups,
      setLayers,
      setPaperTexture,
      setPaperTextureStrength,
      setReference,
      setSelectionRegion,
      setSelectionToolActive,
      setSoloLayerState,
      setThumbnailVersion,
      setTransformState,
      showToast,
      syncHistoryMeta,
    ]
  );

  const handleSyncNowToFolder = useCallback(async () => {
    const handle = syncDirHandleRef.current;
    if (!handle) return;
    const thumb = buildArtworkThumbnail();
    const { syncOpenProjectToDirectory } = await import('../utils/projectPackage');
    const ok = await syncOpenProjectToDirectory(
      handle,
      {
        id: artworkIdRef.current,
        title: artworkTitleRef.current,
        width: canvasSizeRef.current.width,
        height: canvasSizeRef.current.height,
        background: backgroundRef.current,
        paperTexture: paperTextureRef.current,
        paperTextureStrength: paperTextureStrengthRef.current,
        activeLayerId: activeLayerIdRef.current,
        layers: layersRef.current,
        layerCanvases: layerCanvasesRef.current,
        layerGroups: layerGroupsRef.current,
        groupMaskCanvases: groupMaskCanvasesRef.current,
        thumbnailDataUrl: thumb,
      },
      true
    );
    if (ok) {
      setFolderSync((prev) => ({ ...prev, lastSyncedAt: Date.now() }));
      showToast(`Synced to ${handle.name}`);
    } else {
      showToast('Folder write permission required — reconnect folder');
    }
  }, [
    activeLayerIdRef,
    artworkIdRef,
    artworkTitleRef,
    backgroundRef,
    buildArtworkThumbnail,
    canvasSizeRef,
    groupMaskCanvasesRef,
    layerCanvasesRef,
    layerGroupsRef,
    layersRef,
    paperTextureRef,
    paperTextureStrengthRef,
    setFolderSync,
    showToast,
    syncDirHandleRef,
  ]);

  const handleConnectSyncFolder = useCallback(async () => {
    const { pickLocalSyncDirectory, syncOpenProjectToDirectory } = await import(
      '../utils/projectPackage'
    );
    const handle = await pickLocalSyncDirectory();
    if (!handle) return;
    syncDirHandleRef.current = handle;
    setFolderSync({
      supported: true,
      connected: true,
      folderName: handle.name,
      lastSyncedAt: null,
    });
    const thumb = buildArtworkThumbnail();
    const ok = await syncOpenProjectToDirectory(
      handle,
      {
        id: artworkIdRef.current,
        title: artworkTitleRef.current,
        width: canvasSizeRef.current.width,
        height: canvasSizeRef.current.height,
        background: backgroundRef.current,
        paperTexture: paperTextureRef.current,
        paperTextureStrength: paperTextureStrengthRef.current,
        activeLayerId: activeLayerIdRef.current,
        layers: layersRef.current,
        layerCanvases: layerCanvasesRef.current,
        layerGroups: layerGroupsRef.current,
        groupMaskCanvases: groupMaskCanvasesRef.current,
        thumbnailDataUrl: thumb,
      },
      true
    );
    if (ok) {
      setFolderSync((prev) => ({ ...prev, lastSyncedAt: Date.now() }));
      showToast(`Auto-syncing to ${handle.name}`);
    }
  }, [
    activeLayerIdRef,
    artworkIdRef,
    artworkTitleRef,
    backgroundRef,
    buildArtworkThumbnail,
    canvasSizeRef,
    groupMaskCanvasesRef,
    layerCanvasesRef,
    layerGroupsRef,
    layersRef,
    paperTextureRef,
    paperTextureStrengthRef,
    setFolderSync,
    showToast,
    syncDirHandleRef,
  ]);

  const handleDisconnectSyncFolder = useCallback(async () => {
    syncDirHandleRef.current = null;
    const { saveSyncDirectoryHandle } = await import('../utils/projectPackage');
    await saveSyncDirectoryHandle(null);
    setFolderSync((prev) => ({
      ...prev,
      connected: false,
      folderName: null,
      lastSyncedAt: null,
    }));
    showToast('Folder sync disconnected');
  }, [setFolderSync, showToast, syncDirHandleRef]);

  const handleCreateGalleryArtwork = useCallback(
    async (preset: CanvasPreset) => {
      if (!awaitingFirstCanvasSelectionRef.current) {
        await flushAutosave(true);
      }
      awaitingFirstCanvasSelectionRef.current = false;
      const activeCount = galleryArtworks.filter((a) => !a.deletedAt).length;
      const nextArtId = createId('art');
      const nextTitle = `Artwork ${activeCount + 1}`;
      setActiveArtworkId(nextArtId);
      artworkIdRef.current = nextArtId;
      artworkTitleRef.current = nextTitle;
      setArtworkId(nextArtId);
      setArtworkTitle(nextTitle);
      setSelectionRegion(null);
      setSelectionToolActive(false);
      setReference(null);
      handleCreateNewCanvas(preset);
      window.setTimeout(() => {
        void flushAutosave(true).then(async () => {
          const list = await listGalleryArtworks();
          setGalleryArtworks(list);
        });
      }, 0);
    },
    [
      artworkIdRef,
      artworkTitleRef,
      awaitingFirstCanvasSelectionRef,
      flushAutosave,
      galleryArtworks,
      handleCreateNewCanvas,
      setArtworkId,
      setArtworkTitle,
      setGalleryArtworks,
      setReference,
      setSelectionRegion,
      setSelectionToolActive,
    ]
  );

  const handleDuplicateGalleryArtwork = useCallback(
    async (sourceId: string) => {
      if (sourceId === artworkIdRef.current) await flushAutosave(true);
      const copyId = createId('art');
      await duplicateProjectInIndexedDB(sourceId, copyId);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
      showToast('Artwork duplicated');
    },
    [artworkIdRef, flushAutosave, setGalleryArtworks, showToast]
  );

  const handleRenameGalleryArtwork = useCallback(
    async (targetId: string, nextTitle: string) => {
      const clean = nextTitle.trim() || 'Untitled Artwork';
      if (targetId === artworkIdRef.current) {
        setArtworkTitle(clean);
        artworkTitleRef.current = clean;
      }
      await renameProjectInIndexedDB(targetId, clean);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
    },
    [artworkIdRef, artworkTitleRef, setArtworkTitle, setGalleryArtworks]
  );

  const handleDeleteGalleryArtwork = useCallback(
    async (targetId: string) => {
      if (targetId === artworkIdRef.current) {
        await flushAutosave(true);
      }
      await trashProjectInIndexedDB(targetId);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
      if (targetId === artworkIdRef.current) {
        const nextActive = list.find((a) => !a.deletedAt);
        if (nextActive) {
          await handleOpenArtworkFromGallery(nextActive.id);
        }
      }
      showToast('Moved to Recently Deleted (30 days)');
    },
    [
      artworkIdRef,
      flushAutosave,
      handleOpenArtworkFromGallery,
      setGalleryArtworks,
      showToast,
    ]
  );

  const handleRestoreGalleryArtwork = useCallback(
    async (targetId: string) => {
      const wasAwaitingFirst = awaitingFirstCanvasSelectionRef.current;
      await restoreProjectFromTrashInIndexedDB(targetId);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
      if (wasAwaitingFirst) {
        await handleOpenArtworkFromGallery(targetId);
      }
      showToast('Artwork restored');
    },
    [
      awaitingFirstCanvasSelectionRef,
      handleOpenArtworkFromGallery,
      setGalleryArtworks,
      showToast,
    ]
  );

  const handlePermanentlyDeleteGalleryArtwork = useCallback(
    async (targetId: string) => {
      await deleteProjectFromIndexedDB(targetId);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
      showToast('Artwork permanently deleted');
    },
    [setGalleryArtworks, showToast]
  );

  const handleEmptyGalleryTrash = useCallback(async () => {
    await emptyTrashInIndexedDB();
    const list = await listGalleryArtworks();
    setGalleryArtworks(list);
    showToast('Trash emptied');
  }, [setGalleryArtworks, showToast]);

  return {
    handleSyncCurrentArtwork,
    handleImportCloudArtwork,
    handleApplySyncedSwatches,
    handleExportPsd,
    handleExportSvg,
    handleExportOpenPackage,
    handleUpscaleCanvas2x,
    handleResizeCanvas,
    handleCreateNewCanvas,
    handleQuickExportPng,
    handleQuickExportTransparentPng,
    handleQuickExportJpg,
    handleShareArtworkImmediately,
    refreshGalleryList,
    handleOpenGallery,
    handleOpenArtworkFromGallery,
    handleImportPsdFile,
    handleImportOpenPackageFile,
    handleSyncNowToFolder,
    handleConnectSyncFolder,
    handleDisconnectSyncFolder,
    handleCreateGalleryArtwork,
    handleDuplicateGalleryArtwork,
    handleRenameGalleryArtwork,
    handleDeleteGalleryArtwork,
    handleRestoreGalleryArtwork,
    handlePermanentlyDeleteGalleryArtwork,
    handleEmptyGalleryTrash,
  };
}
