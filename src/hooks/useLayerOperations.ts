import React, { useCallback, useRef } from 'react';
import {
  ADJUSTMENT_TYPE_LABELS,
  AdjustmentConfig,
  AdjustmentType,
  BlendMode,
  DirtyRect,
  HistoryEntry,
  LayerGroupMeta,
  LayerMeta,
  MAX_TOTAL_LAYERS,
  countRasterLayers,
  createDefaultAdjustment,
  getMaxRasterLayers,
} from '../types/studio';
import type { IncrementalSaveCache } from '../utils/storage';
import { captureSparseTilePatch } from '../utils/tiledHistory';
import {
  recolorVectorStrokes,
  renderVectorLayerToCanvas,
  scaleVectorStrokeWidths,
} from '../utils/vectorInkEngine';
import { clamp } from '../utils/color';
import { createId, createOffscreenCanvas, releaseCanvas } from '../utils/studioHistoryHelpers';

export interface SoloLayerState {
  layerId: string;
  prevVisibility: Record<string, boolean>;
}

export interface UseLayerOperationsOptions {
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  layersRef: React.MutableRefObject<LayerMeta[]>;
  activeLayerIdRef: React.MutableRefObject<string>;
  layerCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  layerGroupsRef: React.MutableRefObject<LayerGroupMeta[]>;
  groupMaskCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  editingGroupMaskIdRef: React.MutableRefObject<string | null>;
  soloLayerStateRef: React.MutableRefObject<SoloLayerState | null>;
  saveCacheRef: React.MutableRefObject<IncrementalSaveCache>;
  setLayers: React.Dispatch<React.SetStateAction<LayerMeta[]>>;
  setActiveLayerId: React.Dispatch<React.SetStateAction<string>>;
  setLayerGroups: React.Dispatch<React.SetStateAction<LayerGroupMeta[]>>;
  setEditingGroupMaskId: React.Dispatch<React.SetStateAction<string | null>>;
  setGroupMaskPaintMode: React.Dispatch<React.SetStateAction<'hide' | 'reveal'>>;
  setEditingAdjustmentLayerId: React.Dispatch<React.SetStateAction<string | null>>;
  setLayersOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSoloLayerState: React.Dispatch<React.SetStateAction<SoloLayerState | null>>;
  setThumbnailVersion: React.Dispatch<React.SetStateAction<number>>;
  pushHistory: (entry: HistoryEntry) => void;
  markLayersDirty: (layerIds: string[], dirtyRect?: DirtyRect | DirtyRect[]) => void;
  scheduleComposite: () => void;
  scheduleAutosave: () => void;
  showToast: (message: string) => void;
}

export function useLayerOperations({
  canvasSizeRef,
  layersRef,
  activeLayerIdRef,
  layerCanvasesRef,
  layerGroupsRef,
  groupMaskCanvasesRef,
  editingGroupMaskIdRef,
  soloLayerStateRef,
  saveCacheRef,
  setLayers,
  setActiveLayerId,
  setLayerGroups,
  setEditingGroupMaskId,
  setGroupMaskPaintMode,
  setEditingAdjustmentLayerId,
  setLayersOpen,
  setSoloLayerState,
  setThumbnailVersion,
  pushHistory,
  markLayersDirty,
  scheduleComposite,
  scheduleAutosave,
  showToast,
}: UseLayerOperationsOptions) {
  const adjustmentHistorySnapshotRef = useRef<{
    layerId: string;
    before: AdjustmentConfig;
  } | null>(null);

  const handleAddLayer = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    const maxRaster = getMaxRasterLayers(width, height);
    if (
      countRasterLayers(layersRef.current) >= maxRaster ||
      layersRef.current.length >= MAX_TOTAL_LAYERS
    ) {
      showToast(`Max ${maxRaster} paint layers for ${width}×${height}`);
      return;
    }
    const newId = createId('layer');
    const newLayer: LayerMeta = {
      id: newId,
      name: `Layer ${layersRef.current.length + 1}`,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
    };
    const prevActive = activeLayerIdRef.current;
    const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
    const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;

    layerCanvasesRef.current.set(newId, createOffscreenCanvas(width, height));
    setLayers((prev) => {
      const next = [...prev];
      next.splice(insertIndex, 0, newLayer);
      return next;
    });
    setActiveLayerId(newId);

    pushHistory({
      type: 'layer-add',
      layer: newLayer,
      index: insertIndex,
      prevActiveId: prevActive,
    });
    setThumbnailVersion((v) => v + 1);
    scheduleAutosave();
  }, [
    activeLayerIdRef,
    canvasSizeRef,
    layerCanvasesRef,
    layersRef,
    pushHistory,
    scheduleAutosave,
    setActiveLayerId,
    setLayers,
    setThumbnailVersion,
    showToast,
  ]);

  // Pressure-Sensitive Vector Ink Layer Operations
  const handleAddVectorLayer = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    const maxRaster = getMaxRasterLayers(width, height);
    if (
      countRasterLayers(layersRef.current) >= maxRaster ||
      layersRef.current.length >= MAX_TOTAL_LAYERS
    ) {
      showToast(`Max ${maxRaster} paint layers for ${width}×${height}`);
      return;
    }
    const newId = createId('vec');
    const prevActive = activeLayerIdRef.current;
    const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
    const activeLayer = activeIdx >= 0 ? layersRef.current[activeIdx] : null;
    const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;
    const vectorCount = layersRef.current.filter((l) => l.kind === 'vector').length + 1;

    const newLayer: LayerMeta = {
      id: newId,
      name: `Vector Ink ${vectorCount}`,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
      kind: 'vector',
      vectorStrokes: [],
      groupId: activeLayer?.groupId ?? null,
    };

    layerCanvasesRef.current.set(newId, createOffscreenCanvas(width, height));
    setLayers((prev) => {
      const next = [...prev];
      next.splice(insertIndex, 0, newLayer);
      return next;
    });
    setActiveLayerId(newId);
    setEditingGroupMaskId(null);

    pushHistory({
      type: 'layer-add',
      layer: newLayer,
      index: insertIndex,
      prevActiveId: prevActive,
    });
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    showToast(`Added ${newLayer.name}`);
  }, [
    activeLayerIdRef,
    canvasSizeRef,
    layerCanvasesRef,
    layersRef,
    pushHistory,
    scheduleAutosave,
    scheduleComposite,
    setActiveLayerId,
    setEditingGroupMaskId,
    setLayers,
    setThumbnailVersion,
    showToast,
  ]);

  const handleScaleVectorStrokeWidth = useCallback(
    (layerId: string, factor: number) => {
      const target = layersRef.current.find((l) => l.id === layerId);
      if (!target || target.kind !== 'vector') return;
      const before = target.vectorStrokes ?? [];
      if (before.length === 0) return;
      const after = scaleVectorStrokeWidths(before, factor);
      const nextLayers = layersRef.current.map((l) =>
        l.id === layerId ? { ...l, vectorStrokes: after } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      const vc = layerCanvasesRef.current.get(layerId);
      if (vc) renderVectorLayerToCanvas(after, vc);
      pushHistory({ type: 'vector-strokes', layerId, before, after });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast(factor > 1 ? 'Thickened vector ink (+15%)' : 'Refined vector ink (-15%)');
    },
    [
      layerCanvasesRef,
      layersRef,
      pushHistory,
      scheduleAutosave,
      scheduleComposite,
      setLayers,
      setThumbnailVersion,
      showToast,
    ]
  );

  const handleRecolorVectorLayer = useCallback(
    (layerId: string, nextColor: string) => {
      const target = layersRef.current.find((l) => l.id === layerId);
      if (!target || target.kind !== 'vector') return;
      const before = target.vectorStrokes ?? [];
      if (before.length === 0) return;
      const after = recolorVectorStrokes(before, nextColor);
      const nextLayers = layersRef.current.map((l) =>
        l.id === layerId ? { ...l, vectorStrokes: after } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      const vc = layerCanvasesRef.current.get(layerId);
      if (vc) renderVectorLayerToCanvas(after, vc);
      pushHistory({ type: 'vector-strokes', layerId, before, after });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast('Recolored vector ink');
    },
    [
      layerCanvasesRef,
      layersRef,
      pushHistory,
      scheduleAutosave,
      scheduleComposite,
      setLayers,
      setThumbnailVersion,
      showToast,
    ]
  );

  const handleRasterizeVectorLayer = useCallback(
    (layerId: string) => {
      const target = layersRef.current.find((l) => l.id === layerId);
      if (!target || target.kind !== 'vector') return;
      const vc = layerCanvasesRef.current.get(layerId);
      if (vc && target.vectorStrokes) {
        renderVectorLayerToCanvas(target.vectorStrokes, vc);
      }
      const nextLayers = layersRef.current.map((l) =>
        l.id === layerId ? { ...l, kind: 'raster' as const, vectorStrokes: undefined } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      markLayersDirty([layerId]);
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast('Rasterized to Paint Layer');
    },
    [
      layerCanvasesRef,
      layersRef,
      markLayersDirty,
      scheduleAutosave,
      scheduleComposite,
      setLayers,
      setThumbnailVersion,
      showToast,
    ]
  );

  // Live GPU-Shader Adjustment Layers & Layer Groups with True Group Masking
  const ensureGroupMaskCanvas = useCallback(
    (groupId: string): HTMLCanvasElement => {
      const { width, height } = canvasSizeRef.current;
      let mask = groupMaskCanvasesRef.current.get(groupId);
      if (!mask || mask.width !== width || mask.height !== height) {
        mask = createOffscreenCanvas(width, height);
        const mctx = mask.getContext('2d');
        if (mctx) {
          mctx.fillStyle = '#FFFFFF';
          mctx.fillRect(0, 0, width, height);
        }
        groupMaskCanvasesRef.current.set(groupId, mask);
      }
      return mask;
    },
    [canvasSizeRef, groupMaskCanvasesRef]
  );

  const handleAddAdjustmentLayer = useCallback(
    (type: AdjustmentType = 'curves') => {
      if (layersRef.current.length >= MAX_TOTAL_LAYERS) {
        showToast(`Maximum ${MAX_TOTAL_LAYERS} total layers reached`);
        return;
      }
      const newId = createId('adj');
      const prevActive = activeLayerIdRef.current;
      const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
      const activeLayer = activeIdx >= 0 ? layersRef.current[activeIdx] : null;
      const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;

      const newLayer: LayerMeta = {
        id: newId,
        name: ADJUSTMENT_TYPE_LABELS[type],
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        alphaLock: false,
        kind: 'adjustment',
        adjustment: createDefaultAdjustment(type),
        groupId: activeLayer?.groupId ?? null,
      };

      layerCanvasesRef.current.set(newId, createOffscreenCanvas(1, 1));
      setLayers((prev) => {
        const next = [...prev];
        next.splice(insertIndex, 0, newLayer);
        return next;
      });
      setActiveLayerId(newId);
      setLayersOpen(false);
      setEditingAdjustmentLayerId(newId);

      pushHistory({
        type: 'layer-add',
        layer: newLayer,
        index: insertIndex,
        prevActiveId: prevActive,
      });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast(`Added ${ADJUSTMENT_TYPE_LABELS[type]} Adjustment`);
    },
    [
      activeLayerIdRef,
      layerCanvasesRef,
      layersRef,
      pushHistory,
      scheduleAutosave,
      scheduleComposite,
      setActiveLayerId,
      setEditingAdjustmentLayerId,
      setLayers,
      setLayersOpen,
      setThumbnailVersion,
      showToast,
    ]
  );

  const handleUpdateAdjustmentLayer = useCallback(
    (layerId: string, nextConfig: AdjustmentConfig, commit: boolean) => {
      const target = layersRef.current.find((l) => l.id === layerId);
      if (!target || target.kind !== 'adjustment') return;

      if (
        !adjustmentHistorySnapshotRef.current ||
        adjustmentHistorySnapshotRef.current.layerId !== layerId
      ) {
        adjustmentHistorySnapshotRef.current = {
          layerId,
          before: target.adjustment ?? createDefaultAdjustment(nextConfig.type),
        };
      }

      const nextName =
        target.name === ADJUSTMENT_TYPE_LABELS[target.adjustment?.type ?? 'curves']
          ? ADJUSTMENT_TYPE_LABELS[nextConfig.type]
          : target.name;

      const updatedLayers = layersRef.current.map((l) =>
        l.id === layerId ? { ...l, name: nextName, adjustment: nextConfig } : l
      );
      layersRef.current = updatedLayers;
      setLayers(updatedLayers);
      scheduleComposite();

      if (commit && adjustmentHistorySnapshotRef.current) {
        const before = adjustmentHistorySnapshotRef.current.before;
        adjustmentHistorySnapshotRef.current = null;
        if (JSON.stringify(before) !== JSON.stringify(nextConfig)) {
          pushHistory({
            type: 'layer-adjustment',
            layerId,
            before,
            after: nextConfig,
          });
        }
        scheduleAutosave();
      }
    },
    [layersRef, pushHistory, scheduleAutosave, scheduleComposite, setLayers]
  );

  const handleCreateGroupFromLayer = useCallback(
    (layerId: string) => {
      const idx = layersRef.current.findIndex((l) => l.id === layerId);
      if (idx < 0) return;
      const target = layersRef.current[idx];
      if (target.groupId) {
        showToast('Layer is already in a group');
        return;
      }

      const groupId = createId('group');
      const groupName = `Group ${layerGroupsRef.current.length + 1}`;
      const newGroup: LayerGroupMeta = {
        id: groupId,
        name: groupName,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        collapsed: false,
        maskEnabled: false,
        maskInverted: false,
      };

      const memberIds = new Set<string>([target.id]);
      let ci = idx + 1;
      while (ci < layersRef.current.length && layersRef.current[ci].clipped) {
        memberIds.add(layersRef.current[ci].id);
        ci += 1;
      }

      const nextGroups = [...layerGroupsRef.current, newGroup];
      const nextLayers = layersRef.current.map((l) =>
        memberIds.has(l.id) ? { ...l, groupId } : l
      );
      layerGroupsRef.current = nextGroups;
      layersRef.current = nextLayers;
      setLayerGroups(nextGroups);
      setLayers(nextLayers);
      scheduleComposite();
      scheduleAutosave();
      showToast(`Created ${groupName}`);
    },
    [
      layerGroupsRef,
      layersRef,
      scheduleAutosave,
      scheduleComposite,
      setLayerGroups,
      setLayers,
      showToast,
    ]
  );

  const handleToggleGroupCollapsed = useCallback(
    (groupId: string) => {
      setLayerGroups((prev) =>
        prev.map((g) => (g.id === groupId ? { ...g, collapsed: !g.collapsed } : g))
      );
    },
    [setLayerGroups]
  );

  const handleToggleGroupVisibility = useCallback(
    (groupId: string) => {
      const nextGroups = layerGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, visible: !g.visible } : g
      );
      layerGroupsRef.current = nextGroups;
      setLayerGroups(nextGroups);
      scheduleComposite();
      scheduleAutosave();
    },
    [layerGroupsRef, scheduleAutosave, scheduleComposite, setLayerGroups]
  );

  const handleToggleGroupMask = useCallback(
    (groupId: string) => {
      const current = layerGroupsRef.current.find((g) => g.id === groupId);
      if (!current) return;
      const nextEnabled = !current.maskEnabled;
      if (nextEnabled) {
        ensureGroupMaskCanvas(groupId);
      } else if (editingGroupMaskIdRef.current === groupId) {
        setEditingGroupMaskId(null);
      }
      const nextGroups = layerGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, maskEnabled: nextEnabled } : g
      );
      layerGroupsRef.current = nextGroups;
      setLayerGroups(nextGroups);
      scheduleComposite();
      scheduleAutosave();
      showToast(nextEnabled ? 'Group Mask enabled — tap Paint Mask' : 'Group Mask disabled');
    },
    [
      editingGroupMaskIdRef,
      ensureGroupMaskCanvas,
      layerGroupsRef,
      scheduleAutosave,
      scheduleComposite,
      setEditingGroupMaskId,
      setLayerGroups,
      showToast,
    ]
  );

  const handleInvertGroupMask = useCallback(
    (groupId: string) => {
      const nextGroups = layerGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, maskInverted: !g.maskInverted } : g
      );
      layerGroupsRef.current = nextGroups;
      setLayerGroups(nextGroups);
      saveCacheRef.current.dirtyGroupMaskIds?.add(groupId);
      scheduleComposite();
      scheduleAutosave();
    },
    [layerGroupsRef, saveCacheRef, scheduleAutosave, scheduleComposite, setLayerGroups]
  );

  const handleEditGroupMask = useCallback(
    (groupId: string | null) => {
      if (!groupId) {
        setEditingGroupMaskId(null);
        scheduleComposite();
        showToast('Finished editing Group Mask');
        return;
      }
      ensureGroupMaskCanvas(groupId);
      const nextGroups = layerGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, maskEnabled: true, visible: true } : g
      );
      layerGroupsRef.current = nextGroups;
      setLayerGroups(nextGroups);
      setGroupMaskPaintMode('hide');
      setEditingGroupMaskId(groupId);
      setLayersOpen(false);
      scheduleComposite();
      showToast('Painting Group Mask — stroke hides group');
    },
    [
      ensureGroupMaskCanvas,
      layerGroupsRef,
      scheduleComposite,
      setEditingGroupMaskId,
      setGroupMaskPaintMode,
      setLayerGroups,
      setLayersOpen,
      showToast,
    ]
  );

  const handleResetGroupMask = useCallback(
    (groupId: string) => {
      const maskCanvas = ensureGroupMaskCanvas(groupId);
      const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
      if (!mctx) return;
      const { width, height } = canvasSizeRef.current;
      const before = mctx.getImageData(0, 0, width, height);
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.fillStyle = '#FFFFFF';
      mctx.fillRect(0, 0, width, height);
      const tilePatch = captureSparseTilePatch(
        groupId,
        { x: 0, y: 0, w: width, h: height },
        before,
        mctx,
        width,
        height
      );
      saveCacheRef.current.dirtyGroupMaskIds?.add(groupId);
      if (tilePatch) {
        pushHistory({ type: 'group-mask-patch', groupId, patch: tilePatch });
      }
      scheduleComposite();
      scheduleAutosave();
      showToast('Group Mask Reset');
    },
    [
      canvasSizeRef,
      ensureGroupMaskCanvas,
      pushHistory,
      saveCacheRef,
      scheduleAutosave,
      scheduleComposite,
      showToast,
    ]
  );

  const handleUngroup = useCallback(
    (groupId: string) => {
      if (editingGroupMaskIdRef.current === groupId) {
        setEditingGroupMaskId(null);
      }
      releaseCanvas(groupMaskCanvasesRef.current.get(groupId));
      groupMaskCanvasesRef.current.delete(groupId);
      saveCacheRef.current.groupMaskBlobs?.delete(groupId);
      saveCacheRef.current.dirtyGroupMaskIds?.delete(groupId);
      const nextGroups = layerGroupsRef.current.filter((g) => g.id !== groupId);
      const nextLayers = layersRef.current.map((l) =>
        l.groupId === groupId ? { ...l, groupId: null } : l
      );
      layerGroupsRef.current = nextGroups;
      layersRef.current = nextLayers;
      setLayerGroups(nextGroups);
      setLayers(nextLayers);
      scheduleComposite();
      scheduleAutosave();
      showToast('Ungrouped');
    },
    [
      editingGroupMaskIdRef,
      groupMaskCanvasesRef,
      layerGroupsRef,
      layersRef,
      saveCacheRef,
      scheduleAutosave,
      scheduleComposite,
      setEditingGroupMaskId,
      setLayerGroups,
      setLayers,
      showToast,
    ]
  );

  const handleAssignLayerGroup = useCallback(
    (layerId: string, groupId: string | null) => {
      const current = [...layersRef.current];
      const idx = current.findIndex((l) => l.id === layerId);
      if (idx < 0) return;

      const [layer] = current.splice(idx, 1);
      const updatedLayer: LayerMeta = { ...layer, groupId };

      if (groupId) {
        let lastMemberIdx = -1;
        for (let i = 0; i < current.length; i++) {
          if (current[i].groupId === groupId) lastMemberIdx = i;
        }
        if (lastMemberIdx >= 0) {
          current.splice(lastMemberIdx + 1, 0, updatedLayer);
        } else {
          current.splice(idx, 0, updatedLayer);
        }
      } else {
        current.splice(idx, 0, updatedLayer);
      }

      const activeGroupIds = new Set(current.map((l) => l.groupId).filter(Boolean));
      const nextGroups = layerGroupsRef.current.filter((g) => activeGroupIds.has(g.id));
      for (const oldG of layerGroupsRef.current) {
        if (!activeGroupIds.has(oldG.id)) {
          releaseCanvas(groupMaskCanvasesRef.current.get(oldG.id));
          groupMaskCanvasesRef.current.delete(oldG.id);
          if (editingGroupMaskIdRef.current === oldG.id) {
            setEditingGroupMaskId(null);
          }
        }
      }

      layerGroupsRef.current = nextGroups;
      layersRef.current = current;
      setLayerGroups(nextGroups);
      setLayers(current);
      scheduleComposite();
      scheduleAutosave();
    },
    [
      editingGroupMaskIdRef,
      groupMaskCanvasesRef,
      layerGroupsRef,
      layersRef,
      scheduleAutosave,
      scheduleComposite,
      setEditingGroupMaskId,
      setLayerGroups,
      setLayers,
    ]
  );

  const handleRenameLayer = useCallback(
    (id: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, name: clean } : l)));
      scheduleAutosave();
    },
    [scheduleAutosave, setLayers]
  );

  const handleDuplicateLayer = useCallback(
    (id: string) => {
      const srcIdx = layersRef.current.findIndex((l) => l.id === id);
      const srcLayer = layersRef.current[srcIdx];
      if (srcIdx < 0 || !srcLayer) return;

      const { width, height } = canvasSizeRef.current;
      const maxRaster = getMaxRasterLayers(width, height);
      if (
        layersRef.current.length >= MAX_TOTAL_LAYERS ||
        (srcLayer.kind !== 'adjustment' && countRasterLayers(layersRef.current) >= maxRaster)
      ) {
        showToast(`Max ${maxRaster} paint layers for ${width}×${height}`);
        return;
      }

      const srcCanvas = layerCanvasesRef.current.get(id);
      if (!srcCanvas) return;
      const newId = createId('layer');
      const dupCanvas = createOffscreenCanvas(width, height);
      const dctx = dupCanvas.getContext('2d', { willReadFrequently: true });
      dctx?.drawImage(srcCanvas, 0, 0);
      const imgData = dctx?.getImageData(0, 0, width, height);

      const newLayer: LayerMeta = {
        ...srcLayer,
        id: newId,
        name: `${srcLayer.name} Copy`,
      };
      const insertIndex = srcIdx + 1;
      const prevActive = activeLayerIdRef.current;

      layerCanvasesRef.current.set(newId, dupCanvas);
      setLayers((prev) => {
        const next = [...prev];
        next.splice(insertIndex, 0, newLayer);
        return next;
      });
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
      showToast('Layer duplicated');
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

  const handleMergeLayers = useCallback(
    (layerIds: string[], toastLabel?: string) => {
      const idSet = new Set(layerIds);
      const currentLayers = layersRef.current;
      const orderedTargets = currentLayers.filter((l) => idSet.has(l.id));
      if (orderedTargets.length < 2) return;

      const { width, height } = canvasSizeRef.current;
      const bottomTarget = orderedTargets[0];
      const targetCanvas = layerCanvasesRef.current.get(bottomTarget.id);
      const targetCtx = targetCanvas?.getContext('2d', { willReadFrequently: true });
      if (!targetCanvas || !targetCtx) return;

      const targetBefore = targetCtx.getImageData(0, 0, width, height);
      const removedLayers: { layer: LayerMeta; data: ImageData }[] = [];

      const mergedCanvas = createOffscreenCanvas(width, height);
      const mctx = mergedCanvas.getContext('2d', { willReadFrequently: true });
      if (!mctx) return;

      let hasDrawnFirst = false;
      const clipMaskTemp = createOffscreenCanvas(width, height);
      const cmCtx = clipMaskTemp.getContext('2d');
      let lastNonClippedSrc: HTMLCanvasElement | null = null;
      for (const layer of orderedTargets) {
        const srcCanvas = layerCanvasesRef.current.get(layer.id);
        if (!srcCanvas) continue;
        if (layer.id !== bottomTarget.id) {
          const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
          const data = sctx
            ? sctx.getImageData(0, 0, width, height)
            : new ImageData(width, height);
          removedLayers.push({ layer: { ...layer }, data });
        }
        if (!layer.visible || layer.opacity <= 0.001) continue;

        let drawSource: HTMLCanvasElement = srcCanvas;
        if (layer.clipped && hasDrawnFirst && lastNonClippedSrc && cmCtx) {
          cmCtx.setTransform(1, 0, 0, 1, 0, 0);
          cmCtx.clearRect(0, 0, width, height);
          cmCtx.globalCompositeOperation = 'source-over';
          cmCtx.drawImage(srcCanvas, 0, 0);
          cmCtx.globalCompositeOperation = 'destination-in';
          cmCtx.drawImage(lastNonClippedSrc, 0, 0);
          drawSource = clipMaskTemp;
        } else if (!layer.clipped) {
          lastNonClippedSrc = srcCanvas;
        }

        mctx.save();
        mctx.globalCompositeOperation = hasDrawnFirst ? layer.blendMode : 'source-over';
        mctx.globalAlpha = clamp(layer.opacity, 0, 1);
        mctx.drawImage(drawSource, 0, 0);
        mctx.restore();
        hasDrawnFirst = true;
      }

      targetCtx.save();
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.clearRect(0, 0, width, height);
      targetCtx.globalCompositeOperation = 'source-over';
      targetCtx.globalAlpha = 1;
      targetCtx.drawImage(mergedCanvas, 0, 0);
      targetCtx.restore();

      const targetAfter = targetCtx.getImageData(0, 0, width, height);
      const prevActive = activeLayerIdRef.current;
      const removedIdSet = new Set(removedLayers.map((r) => r.layer.id));
      const anyVisible = orderedTargets.some((l) => l.visible);

      const beforeLayers = currentLayers.map((l) => ({ ...l }));
      const afterLayers = currentLayers
        .filter((l) => !removedIdSet.has(l.id))
        .map((l, idx) =>
          l.id === bottomTarget.id
            ? {
                ...l,
                visible: anyVisible,
                opacity: 1,
                blendMode: 'source-over' as BlendMode,
                alphaLock: false,
                clipped: idx === 0 ? false : l.clipped,
              }
            : idx === 0 && l.clipped
            ? { ...l, clipped: false }
            : { ...l }
        );

      for (const removed of removedLayers) {
        releaseCanvas(layerCanvasesRef.current.get(removed.layer.id));
        layerCanvasesRef.current.delete(removed.layer.id);
      }
      releaseCanvas(mergedCanvas);
      releaseCanvas(clipMaskTemp);

      layersRef.current = afterLayers;
      activeLayerIdRef.current = bottomTarget.id;
      setLayers(afterLayers);
      setActiveLayerId(bottomTarget.id);

      pushHistory({
        type: 'layers-merge',
        beforeLayers,
        afterLayers,
        removedLayers,
        targetLayerId: bottomTarget.id,
        targetBefore,
        targetAfter,
        prevActiveId: prevActive,
        nextActiveId: bottomTarget.id,
      });

      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast(toastLabel ?? `Merged ${orderedTargets.length} layers`);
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

  const handleMergeDownLayer = useCallback(
    (id: string) => {
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx <= 0) return;
      const upperLayer = layersRef.current[idx];
      const lowerLayer = layersRef.current[idx - 1];
      handleMergeLayers(
        [lowerLayer.id, upperLayer.id],
        `Merged ${upperLayer.name} into ${lowerLayer.name}`
      );
    },
    [handleMergeLayers, layersRef]
  );

  const handleMergeVisibleLayers = useCallback(() => {
    const visibleIds = layersRef.current.filter((l) => l.visible).map((l) => l.id);
    if (visibleIds.length < 2) {
      showToast('Need at least 2 visible layers to merge');
      return;
    }
    handleMergeLayers(visibleIds, `Merged ${visibleIds.length} visible layers`);
  }, [handleMergeLayers, layersRef, showToast]);

  const handleToggleLayerVisibility = useCallback(
    (id: string) => {
      const target = layersRef.current.find((l) => l.id === id);
      if (!target) return;
      if (soloLayerStateRef.current) {
        setSoloLayerState(null);
      }
      const nextVis = !target.visible;
      setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: nextVis } : l)));
      pushHistory({ type: 'layer-visibility', layerId: id, before: target.visible, after: nextVis });
      scheduleAutosave();
    },
    [layersRef, pushHistory, scheduleAutosave, setLayers, setSoloLayerState, soloLayerStateRef]
  );

  const handleToggleSoloLayer = useCallback(
    (id: string) => {
      const currentSolo = soloLayerStateRef.current;
      if (currentSolo && currentSolo.layerId === id) {
        const prevMap = currentSolo.prevVisibility;
        setLayers((prev) =>
          prev.map((l) => ({
            ...l,
            visible: prevMap[l.id] !== undefined ? prevMap[l.id] : l.visible,
          }))
        );
        setSoloLayerState(null);
        scheduleAutosave();
        showToast('Solo Mode off');
        return;
      }

      const target = layersRef.current.find((l) => l.id === id);
      if (!target) return;

      const prevVisibility: Record<string, boolean> = currentSolo
        ? currentSolo.prevVisibility
        : Object.fromEntries(layersRef.current.map((l) => [l.id, l.visible]));

      setLayers((prev) => prev.map((l) => ({ ...l, visible: l.id === id })));
      setActiveLayerId(id);
      setSoloLayerState({ layerId: id, prevVisibility });
      scheduleAutosave();
      showToast(`Solo · ${target.name}`);
    },
    [
      layersRef,
      scheduleAutosave,
      setActiveLayerId,
      setLayers,
      setSoloLayerState,
      showToast,
      soloLayerStateRef,
    ]
  );

  const handleToggleAlphaLock = useCallback(
    (id: string) => {
      const target = layersRef.current.find((l) => l.id === id);
      if (!target) return;
      const nextLock = !target.alphaLock;
      setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, alphaLock: nextLock } : l)));
      pushHistory({
        type: 'layer-alphalock',
        layerId: id,
        before: target.alphaLock,
        after: nextLock,
      });
      showToast(nextLock ? 'Alpha Lock on' : 'Alpha Lock off');
      scheduleAutosave();
    },
    [layersRef, pushHistory, scheduleAutosave, setLayers, showToast]
  );

  const handleToggleClippingMask = useCallback(
    (id: string) => {
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx <= 0) {
        showToast('Bottom layer cannot be clipped');
        return;
      }
      const target = layersRef.current[idx];
      const nextClip = !target.clipped;
      const nextLayers = layersRef.current.map((l) =>
        l.id === id ? { ...l, clipped: nextClip } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      pushHistory({
        type: 'layer-clip',
        layerId: id,
        before: Boolean(target.clipped),
        after: nextClip,
      });
      scheduleComposite();
      scheduleAutosave();
      showToast(nextClip ? 'Clipping Mask on' : 'Clipping Mask off');
    },
    [layersRef, pushHistory, scheduleAutosave, scheduleComposite, setLayers, showToast]
  );

  const handleChangeBlendMode = useCallback(
    (id: string, blendMode: BlendMode) => {
      const target = layersRef.current.find((l) => l.id === id);
      if (!target || target.blendMode === blendMode) return;
      const nextLayers = layersRef.current.map((l) => (l.id === id ? { ...l, blendMode } : l));
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      scheduleComposite();
      pushHistory({ type: 'layer-blend', layerId: id, before: target.blendMode, after: blendMode });
      scheduleAutosave();
    },
    [layersRef, pushHistory, scheduleAutosave, scheduleComposite, setLayers]
  );

  const handleReorderLayer = useCallback(
    (fromIndex: number, toIndex: number) => {
      const next = [...layersRef.current];
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= next.length ||
        toIndex >= next.length ||
        fromIndex === toIndex
      ) {
        return;
      }
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      if (next[0]?.clipped) {
        next[0] = { ...next[0], clipped: false };
      }
      layersRef.current = next;
      setLayers(next);
      pushHistory({ type: 'layer-reorder', fromIndex, toIndex });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
    },
    [
      layersRef,
      pushHistory,
      scheduleAutosave,
      scheduleComposite,
      setLayers,
      setThumbnailVersion,
    ]
  );

  const handleDeleteLayer = useCallback(
    (id: string) => {
      if (layersRef.current.length <= 1) return;
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const target = layersRef.current[idx];
      const canvas = layerCanvasesRef.current.get(id);
      const { width, height } = canvasSizeRef.current;
      const imgData =
        target.kind === 'adjustment'
          ? new ImageData(1, 1)
          : canvas
              ?.getContext('2d', { willReadFrequently: true })
              ?.getImageData(0, 0, width, height) ?? new ImageData(width, height);

      const remaining = layersRef.current
        .filter((l) => l.id !== id)
        .map((l, i) => (i === 0 && l.clipped ? { ...l, clipped: false } : l));
      const nextActive =
        activeLayerIdRef.current === id
          ? remaining[Math.max(0, idx - 1)].id
          : activeLayerIdRef.current;
      const prevActive = activeLayerIdRef.current;

      releaseCanvas(layerCanvasesRef.current.get(id));
      layerCanvasesRef.current.delete(id);
      layersRef.current = remaining;
      setLayers(remaining);
      setActiveLayerId(nextActive);
      setEditingAdjustmentLayerId((curr) => (curr === id ? null : curr));

      if (target.groupId) {
        const stillHasMembers = remaining.some((l) => l.groupId === target.groupId);
        if (!stillHasMembers) {
          if (editingGroupMaskIdRef.current === target.groupId) {
            setEditingGroupMaskId(null);
          }
          const nextGroups = layerGroupsRef.current.filter((g) => g.id !== target.groupId);
          layerGroupsRef.current = nextGroups;
          setLayerGroups(nextGroups);
        }
      }

      pushHistory({
        type: 'layer-delete',
        layer: target,
        index: idx,
        imageData: imgData,
        prevActiveId: prevActive,
        nextActiveId: nextActive,
      });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
    },
    [
      activeLayerIdRef,
      canvasSizeRef,
      editingGroupMaskIdRef,
      layerCanvasesRef,
      layerGroupsRef,
      layersRef,
      pushHistory,
      scheduleAutosave,
      scheduleComposite,
      setActiveLayerId,
      setEditingAdjustmentLayerId,
      setEditingGroupMaskId,
      setLayerGroups,
      setLayers,
      setThumbnailVersion,
    ]
  );

  return {
    adjustmentHistorySnapshotRef,
    ensureGroupMaskCanvas,
    handleAddLayer,
    handleAddVectorLayer,
    handleScaleVectorStrokeWidth,
    handleRecolorVectorLayer,
    handleRasterizeVectorLayer,
    handleAddAdjustmentLayer,
    handleUpdateAdjustmentLayer,
    handleCreateGroupFromLayer,
    handleToggleGroupCollapsed,
    handleToggleGroupVisibility,
    handleToggleGroupMask,
    handleInvertGroupMask,
    handleEditGroupMask,
    handleResetGroupMask,
    handleUngroup,
    handleAssignLayerGroup,
    handleRenameLayer,
    handleDuplicateLayer,
    handleMergeLayers,
    handleMergeDownLayer,
    handleMergeVisibleLayers,
    handleToggleLayerVisibility,
    handleToggleSoloLayer,
    handleToggleAlphaLock,
    handleToggleClippingMask,
    handleChangeBlendMode,
    handleReorderLayer,
    handleDeleteLayer,
  };
}
