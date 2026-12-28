import React, { useCallback, useRef, useState } from 'react';
import {
  DirtyRect,
  HistoryEntry,
  InterfacePrefs,
  LayerMeta,
} from '../types/studio';
import type { CollabOp, CollabSocketClient } from '../utils/collabClient';
import type { IncrementalSaveCache } from '../utils/storage';
import { applySparseTilePatch } from '../utils/tiledHistory';
import { renderVectorLayerToCanvas } from '../utils/vectorInkEngine';
import { speakAccessibilityText } from '../utils/feedbackAudio';
import {
  MAX_HISTORY,
  MAX_HISTORY_BYTES,
  MIN_HISTORY_STEPS,
  createOffscreenCanvas,
  estimateHistoryEntryBytes,
  getHistoryActionLabel,
  getHistoryAffectedLayerIds,
  getHistoryDirtyRect,
  releaseCanvas,
} from '../utils/studioHistoryHelpers';

export interface HistoryCollabBridge {
  collabHistoryOpsRef: React.MutableRefObject<WeakMap<object, CollabOp>>;
  collabRoomCodeRef: React.MutableRefObject<string | null>;
  collabAppliedOpIdsRef: React.MutableRefObject<Set<string>>;
  collabOpsRef: React.MutableRefObject<CollabOp[]>;
  collabClientRef: React.MutableRefObject<CollabSocketClient | null>;
  rebuildCollabLayerFromBaseAndOps: () => void;
}

export interface UseHistoryManagerOptions {
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  layersRef: React.MutableRefObject<LayerMeta[]>;
  activeLayerIdRef: React.MutableRefObject<string>;
  layerCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  groupMaskCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  saveCacheRef: React.MutableRefObject<IncrementalSaveCache>;
  wcSimRef: React.MutableRefObject<{
    hasVisualPigment: () => boolean;
    clearPigmentOnly: () => void;
  } | null>;
  wcSimRafRef: React.MutableRefObject<number | null>;
  dryLayerSnapshotRef: React.MutableRefObject<unknown>;
  gestureMetaRef: React.MutableRefObject<{ rapidTriggered: boolean; [key: string]: unknown }>;
  interfacePrefsRef: React.MutableRefObject<InterfacePrefs>;
  timelapseRecordingRef: React.MutableRefObject<boolean>;
  timelapseTimerRef: React.MutableRefObject<number | null>;
  drawingPointerIdRef: React.MutableRefObject<number | null>;
  activePointersRef: React.MutableRefObject<Map<number, unknown>>;
  captureTimelapseRef: React.MutableRefObject<((force?: boolean) => void) | null>;
  clearWetPaintCanvasRef: React.MutableRefObject<() => void>;
  collabBridgeRef: React.MutableRefObject<HistoryCollabBridge | null>;
  setLayers: React.Dispatch<React.SetStateAction<LayerMeta[]>>;
  setActiveLayerId: React.Dispatch<React.SetStateAction<string>>;
  setThumbnailVersion: React.Dispatch<React.SetStateAction<number>>;
  markLayersDirty: (layerIds: string[], dirtyRect?: DirtyRect | DirtyRect[]) => void;
  syncTilePatchToGpu?: (
    layerId: string,
    tiles: ReadonlyArray<{ tx: number; ty: number; x: number; y: number; w: number; h: number; before: ImageData; after: ImageData }>,
    direction: 'before' | 'after'
  ) => void;
  invalidateLayerStackCache: () => void;
  scheduleComposite: () => void;
  scheduleAutosave: () => void;
  showToast: (message: string) => void;
  triggerFeedbackCue: (cue: 'undo' | 'redo') => void;
}

export function useHistoryManager({
  canvasSizeRef,
  layersRef,
  activeLayerIdRef,
  layerCanvasesRef,
  groupMaskCanvasesRef,
  saveCacheRef,
  wcSimRef,
  wcSimRafRef,
  dryLayerSnapshotRef,
  gestureMetaRef,
  interfacePrefsRef,
  timelapseRecordingRef,
  timelapseTimerRef,
  drawingPointerIdRef,
  activePointersRef,
  captureTimelapseRef,
  clearWetPaintCanvasRef,
  collabBridgeRef,
  setLayers,
  setActiveLayerId,
  setThumbnailVersion,
  markLayersDirty,
  syncTilePatchToGpu,
  invalidateLayerStackCache,
  scheduleComposite,
  scheduleAutosave,
  showToast,
  triggerFeedbackCue,
}: UseHistoryManagerOptions) {
  const [historyMeta, setHistoryMeta] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  // Byte-budgeted Undo / Redo stacks to prevent OOM & GC thrashing on HD canvases
  const undoStackRef = useRef<HistoryEntry[]>([]);
  const redoStackRef = useRef<HistoryEntry[]>([]);
  const undoBytesRef = useRef<number>(0);
  const redoBytesRef = useRef<number>(0);

  const clearHistoryStacks = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    undoBytesRef.current = 0;
    redoBytesRef.current = 0;
  }, []);

  const syncHistoryMeta = useCallback(() => {
    const nextCanUndo = undoStackRef.current.length > 0;
    const nextCanRedo = redoStackRef.current.length > 0;
    setHistoryMeta((prev) =>
      prev.canUndo === nextCanUndo && prev.canRedo === nextCanRedo
        ? prev
        : { canUndo: nextCanUndo, canRedo: nextCanRedo }
    );
  }, []);

  const pushHistory = useCallback(
    (entry: HistoryEntry) => {
      const entryBytes = estimateHistoryEntryBytes(entry);
      undoStackRef.current.push(entry);
      undoBytesRef.current += entryBytes;
      redoStackRef.current = [];
      redoBytesRef.current = 0;

      while (
        undoStackRef.current.length > MAX_HISTORY ||
        (undoStackRef.current.length > MIN_HISTORY_STEPS &&
          undoBytesRef.current > MAX_HISTORY_BYTES)
      ) {
        const dropped = undoStackRef.current.shift();
        if (!dropped) break;
        undoBytesRef.current = Math.max(0, undoBytesRef.current - estimateHistoryEntryBytes(dropped));
      }

      if (entry.type === 'group-mask-patch') {
        saveCacheRef.current.dirtyGroupMaskIds?.add(entry.groupId);
      }
      const affected = getHistoryAffectedLayerIds(entry);
      if (affected.length > 0) {
        const isSparseGpuPatch =
          entry.type === 'tile-patch' && Boolean(syncTilePatchToGpu) && entry.patch.tiles.length > 0;
        const dirtyTarget = isSparseGpuPatch
          ? entry.patch.tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }))
          : getHistoryDirtyRect(entry);
        markLayersDirty(affected, dirtyTarget);
        if (isSparseGpuPatch) {
          syncTilePatchToGpu!(entry.patch.layerId, entry.patch.tiles, 'after');
        }
      } else {
        invalidateLayerStackCache();
      }
      syncHistoryMeta();
      if (timelapseRecordingRef.current) {
        if (timelapseTimerRef.current !== null) {
          window.clearTimeout(timelapseTimerRef.current);
        }
        const scheduleTimelapseCapture = () => {
          timelapseTimerRef.current = window.setTimeout(() => {
            timelapseTimerRef.current = null;
            if (drawingPointerIdRef.current !== null || activePointersRef.current.size > 0) {
              scheduleTimelapseCapture();
              return;
            }
            captureTimelapseRef.current?.(false);
          }, 1200);
        };
        scheduleTimelapseCapture();
      }
    },
    [
      activePointersRef,
      captureTimelapseRef,
      drawingPointerIdRef,
      invalidateLayerStackCache,
      markLayersDirty,
      saveCacheRef,
      syncHistoryMeta,
      syncTilePatchToGpu,
      timelapseRecordingRef,
      timelapseTimerRef,
    ]
  );

  const handleUndo = useCallback(() => {
    if (wcSimRef.current?.hasVisualPigment()) {
      if (wcSimRafRef.current !== null) {
        cancelAnimationFrame(wcSimRafRef.current);
        wcSimRafRef.current = null;
      }
      wcSimRef.current.clearPigmentOnly();
      scheduleComposite();
      return;
    }
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    const entryBytes = estimateHistoryEntryBytes(entry);
    undoBytesRef.current = Math.max(0, undoBytesRef.current - entryBytes);
    redoStackRef.current.push(entry);
    redoBytesRef.current += entryBytes;

    if (entry.type === 'tile-patch') {
      const c = layerCanvasesRef.current.get(entry.patch.layerId);
      const ctx = c?.getContext('2d');
      if (ctx) {
        applySparseTilePatch(ctx, entry.patch, 'before');
      }
    } else if (entry.type === 'patch') {
      const c = layerCanvasesRef.current.get(entry.layerId);
      c?.getContext('2d')?.putImageData(entry.before, entry.rect.x, entry.rect.y);
    } else if (entry.type === 'multi-patch') {
      for (const p of entry.patches) {
        const c = layerCanvasesRef.current.get(p.layerId);
        c?.getContext('2d')?.putImageData(p.before, p.rect.x, p.rect.y);
      }
    } else if (entry.type === 'layer-add') {
      releaseCanvas(layerCanvasesRef.current.get(entry.layer.id));
      layerCanvasesRef.current.delete(entry.layer.id);
      setLayers((prev) => prev.filter((l) => l.id !== entry.layer.id));
      setActiveLayerId(entry.prevActiveId);
    } else if (entry.type === 'layer-delete') {
      const { width, height } = canvasSizeRef.current;
      const restored = createOffscreenCanvas(width, height);
      restored.getContext('2d')?.putImageData(entry.imageData, 0, 0);
      layerCanvasesRef.current.set(entry.layer.id, restored);
      setLayers((prev) => {
        const next = [...prev];
        next.splice(entry.index, 0, entry.layer);
        return next;
      });
      setActiveLayerId(entry.prevActiveId);
    } else if (entry.type === 'layer-merge') {
      const { width, height } = canvasSizeRef.current;
      const restoredUpper = createOffscreenCanvas(width, height);
      restoredUpper.getContext('2d')?.putImageData(entry.upperData, 0, 0);
      layerCanvasesRef.current.set(entry.upperLayer.id, restoredUpper);

      const lowerCanvas = layerCanvasesRef.current.get(entry.lowerLayerId);
      lowerCanvas?.getContext('2d')?.putImageData(entry.lowerBefore, 0, 0);

      setLayers((prev) => {
        const next = [...prev];
        next.splice(entry.upperIndex, 0, entry.upperLayer);
        return next;
      });
      setActiveLayerId(entry.prevActiveId);
    } else if (entry.type === 'layers-merge') {
      const { width, height } = canvasSizeRef.current;
      for (const removed of entry.removedLayers) {
        const restored = createOffscreenCanvas(width, height);
        restored.getContext('2d')?.putImageData(removed.data, 0, 0);
        layerCanvasesRef.current.set(removed.layer.id, restored);
      }
      const targetCanvas = layerCanvasesRef.current.get(entry.targetLayerId);
      targetCanvas?.getContext('2d')?.putImageData(entry.targetBefore, 0, 0);
      layersRef.current = entry.beforeLayers;
      activeLayerIdRef.current = entry.prevActiveId;
      setLayers(entry.beforeLayers);
      setActiveLayerId(entry.prevActiveId);
    } else if (entry.type === 'layer-reorder') {
      setLayers((prev) => {
        const next = [...prev];
        const [moved] = next.splice(entry.toIndex, 1);
        next.splice(entry.fromIndex, 0, moved);
        return next;
      });
    } else if (entry.type === 'layer-visibility') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, visible: entry.before } : l))
      );
    } else if (entry.type === 'layer-opacity') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, opacity: entry.before } : l))
      );
    } else if (entry.type === 'layer-blend') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, blendMode: entry.before } : l))
      );
    } else if (entry.type === 'layer-alphalock') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, alphaLock: entry.before } : l))
      );
    } else if (entry.type === 'layer-clip') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, clipped: entry.before } : l))
      );
    } else if (entry.type === 'layer-adjustment') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, adjustment: entry.before } : l))
      );
    } else if (entry.type === 'group-mask-patch') {
      const mc = groupMaskCanvasesRef.current.get(entry.groupId);
      const mctx = mc?.getContext('2d');
      if (mctx) {
        applySparseTilePatch(mctx, entry.patch, 'before');
        saveCacheRef.current.dirtyGroupMaskIds?.add(entry.groupId);
      }
    } else if (entry.type === 'vector-strokes') {
      const nextLayers = layersRef.current.map((l) =>
        l.id === entry.layerId ? { ...l, vectorStrokes: entry.before } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      const vc = layerCanvasesRef.current.get(entry.layerId);
      if (vc) {
        renderVectorLayerToCanvas(entry.before, vc);
      }
    }

    const affected = getHistoryAffectedLayerIds(entry);
    if (affected.length > 0) {
      const isSparseGpuPatch =
        entry.type === 'tile-patch' && Boolean(syncTilePatchToGpu) && entry.patch.tiles.length > 0;
      const dirtyTarget = isSparseGpuPatch
        ? entry.patch.tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }))
        : getHistoryDirtyRect(entry);
      markLayersDirty(affected, dirtyTarget);
      if (isSparseGpuPatch) {
        syncTilePatchToGpu!(entry.patch.layerId, entry.patch.tiles, 'before');
      }
    } else invalidateLayerStackCache();

    const collab = collabBridgeRef.current;
    const collabOp = collab?.collabHistoryOpsRef.current.get(entry);
    if (
      collab &&
      collabOp &&
      collab.collabRoomCodeRef.current &&
      collab.collabAppliedOpIdsRef.current.has(collabOp.id)
    ) {
      collab.collabAppliedOpIdsRef.current.delete(collabOp.id);
      collab.collabOpsRef.current = collab.collabOpsRef.current.filter((o) => o.id !== collabOp.id);
      collab.rebuildCollabLayerFromBaseAndOps();
      collab.collabClientRef.current?.send({ type: 'op:undo', targetOpId: collabOp.id }, true);
    }

    clearWetPaintCanvasRef.current();
    syncHistoryMeta();
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    triggerFeedbackCue('undo');
    const undoActionLabel = getHistoryActionLabel(entry);
    if (!gestureMetaRef.current.rapidTriggered) {
      showToast(undoActionLabel ? `Undid · ${undoActionLabel}` : 'Undid');
    }
    if (interfacePrefsRef.current.spokenFeedback && !gestureMetaRef.current.rapidTriggered) {
      speakAccessibilityText(undoActionLabel ? `Undo ${undoActionLabel}` : 'Undo');
    }
  }, [
    activeLayerIdRef,
    canvasSizeRef,
    clearWetPaintCanvasRef,
    collabBridgeRef,
    gestureMetaRef,
    groupMaskCanvasesRef,
    interfacePrefsRef,
    invalidateLayerStackCache,
    layerCanvasesRef,
    layersRef,
    markLayersDirty,
    saveCacheRef,
    scheduleAutosave,
    scheduleComposite,
    setActiveLayerId,
    setLayers,
    setThumbnailVersion,
    syncTilePatchToGpu,
    showToast,
    syncHistoryMeta,
    triggerFeedbackCue,
    wcSimRafRef,
    wcSimRef,
  ]);

  const handleRedo = useCallback(() => {
    const entry = redoStackRef.current.pop();
    if (!entry) return;
    const entryBytes = estimateHistoryEntryBytes(entry);
    redoBytesRef.current = Math.max(0, redoBytesRef.current - entryBytes);
    undoStackRef.current.push(entry);
    undoBytesRef.current += entryBytes;

    if (entry.type === 'tile-patch') {
      const c = layerCanvasesRef.current.get(entry.patch.layerId);
      const ctx = c?.getContext('2d');
      if (ctx) {
        applySparseTilePatch(ctx, entry.patch, 'after');
      }
    } else if (entry.type === 'patch') {
      const c = layerCanvasesRef.current.get(entry.layerId);
      c?.getContext('2d')?.putImageData(entry.after, entry.rect.x, entry.rect.y);
    } else if (entry.type === 'multi-patch') {
      for (const p of entry.patches) {
        const c = layerCanvasesRef.current.get(p.layerId);
        c?.getContext('2d')?.putImageData(p.after, p.rect.x, p.rect.y);
      }
    } else if (entry.type === 'layer-add') {
      const { width, height } = canvasSizeRef.current;
      const fresh = createOffscreenCanvas(width, height);
      if (entry.layer.kind === 'vector' && entry.layer.vectorStrokes?.length) {
        renderVectorLayerToCanvas(entry.layer.vectorStrokes, fresh);
      } else if (entry.imageData) {
        fresh.getContext('2d')?.putImageData(entry.imageData, 0, 0);
      }
      layerCanvasesRef.current.set(entry.layer.id, fresh);
      setLayers((prev) => {
        const next = [...prev];
        next.splice(entry.index, 0, entry.layer);
        return next;
      });
      setActiveLayerId(entry.keepPrevActive ? entry.prevActiveId : entry.layer.id);
    } else if (entry.type === 'layer-delete') {
      releaseCanvas(layerCanvasesRef.current.get(entry.layer.id));
      layerCanvasesRef.current.delete(entry.layer.id);
      setLayers((prev) => prev.filter((l) => l.id !== entry.layer.id));
      setActiveLayerId(entry.nextActiveId);
    } else if (entry.type === 'layer-merge') {
      releaseCanvas(layerCanvasesRef.current.get(entry.upperLayer.id));
      layerCanvasesRef.current.delete(entry.upperLayer.id);
      const lowerCanvas = layerCanvasesRef.current.get(entry.lowerLayerId);
      lowerCanvas?.getContext('2d')?.putImageData(entry.lowerAfter, 0, 0);
      setLayers((prev) => prev.filter((l) => l.id !== entry.upperLayer.id));
      setActiveLayerId(entry.lowerLayerId);
    } else if (entry.type === 'layers-merge') {
      for (const removed of entry.removedLayers) {
        releaseCanvas(layerCanvasesRef.current.get(removed.layer.id));
        layerCanvasesRef.current.delete(removed.layer.id);
      }
      const targetCanvas = layerCanvasesRef.current.get(entry.targetLayerId);
      targetCanvas?.getContext('2d')?.putImageData(entry.targetAfter, 0, 0);
      layersRef.current = entry.afterLayers;
      activeLayerIdRef.current = entry.nextActiveId;
      setLayers(entry.afterLayers);
      setActiveLayerId(entry.nextActiveId);
    } else if (entry.type === 'layer-reorder') {
      setLayers((prev) => {
        const next = [...prev];
        const [moved] = next.splice(entry.fromIndex, 1);
        next.splice(entry.toIndex, 0, moved);
        return next;
      });
    } else if (entry.type === 'layer-visibility') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, visible: entry.after } : l))
      );
    } else if (entry.type === 'layer-opacity') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, opacity: entry.after } : l))
      );
    } else if (entry.type === 'layer-blend') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, blendMode: entry.after } : l))
      );
    } else if (entry.type === 'layer-alphalock') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, alphaLock: entry.after } : l))
      );
    } else if (entry.type === 'layer-clip') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, clipped: entry.after } : l))
      );
    } else if (entry.type === 'layer-adjustment') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, adjustment: entry.after } : l))
      );
    } else if (entry.type === 'group-mask-patch') {
      const mc = groupMaskCanvasesRef.current.get(entry.groupId);
      const mctx = mc?.getContext('2d');
      if (mctx) {
        applySparseTilePatch(mctx, entry.patch, 'after');
        saveCacheRef.current.dirtyGroupMaskIds?.add(entry.groupId);
      }
    } else if (entry.type === 'vector-strokes') {
      const nextLayers = layersRef.current.map((l) =>
        l.id === entry.layerId ? { ...l, vectorStrokes: entry.after } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      const vc = layerCanvasesRef.current.get(entry.layerId);
      if (vc) {
        renderVectorLayerToCanvas(entry.after, vc);
      }
    }

    const affected = getHistoryAffectedLayerIds(entry);
    if (affected.length > 0) {
      const isSparseGpuPatch =
        entry.type === 'tile-patch' && Boolean(syncTilePatchToGpu) && entry.patch.tiles.length > 0;
      const dirtyTarget = isSparseGpuPatch
        ? entry.patch.tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }))
        : getHistoryDirtyRect(entry);
      markLayersDirty(affected, dirtyTarget);
      if (isSparseGpuPatch) {
        syncTilePatchToGpu!(entry.patch.layerId, entry.patch.tiles, 'after');
      }
    } else invalidateLayerStackCache();

    const collab = collabBridgeRef.current;
    const collabOp = collab?.collabHistoryOpsRef.current.get(entry);
    if (
      collab &&
      collabOp &&
      collab.collabRoomCodeRef.current &&
      !collab.collabAppliedOpIdsRef.current.has(collabOp.id)
    ) {
      collab.collabAppliedOpIdsRef.current.add(collabOp.id);
      collab.collabOpsRef.current.push(collabOp);
      collab.rebuildCollabLayerFromBaseAndOps();
      collab.collabClientRef.current?.send({ type: 'op:commit', op: collabOp }, true);
    }

    clearWetPaintCanvasRef.current();
    dryLayerSnapshotRef.current = null;
    syncHistoryMeta();
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    triggerFeedbackCue('redo');
    const redoActionLabel = getHistoryActionLabel(entry);
    if (!gestureMetaRef.current.rapidTriggered) {
      showToast(redoActionLabel ? `Redid · ${redoActionLabel}` : 'Redid');
    }
    if (interfacePrefsRef.current.spokenFeedback && !gestureMetaRef.current.rapidTriggered) {
      speakAccessibilityText(redoActionLabel ? `Redo ${redoActionLabel}` : 'Redo');
    }
  }, [
    activeLayerIdRef,
    canvasSizeRef,
    clearWetPaintCanvasRef,
    collabBridgeRef,
    dryLayerSnapshotRef,
    gestureMetaRef,
    groupMaskCanvasesRef,
    interfacePrefsRef,
    invalidateLayerStackCache,
    layerCanvasesRef,
    layersRef,
    markLayersDirty,
    saveCacheRef,
    scheduleAutosave,
    scheduleComposite,
    setActiveLayerId,
    setLayers,
    setThumbnailVersion,
    showToast,
    syncHistoryMeta,
    syncTilePatchToGpu,
    triggerFeedbackCue,
  ]);

  return {
    historyMeta,
    undoStackRef,
    redoStackRef,
    undoBytesRef,
    redoBytesRef,
    clearHistoryStacks,
    syncHistoryMeta,
    pushHistory,
    handleUndo,
    handleRedo,
  };
}
