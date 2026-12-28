import React, { useCallback, useRef, useState } from 'react';
import type {
  AnimationOnionConfig,
  AnimationPlaybackEffect,
} from '../components/AnimationAssistBar';
import {
  HistoryEntry,
  LayerMeta,
  MAX_TOTAL_LAYERS,
  countRasterLayers,
  getMaxRasterLayers,
} from '../types/studio';
import { createId, createOffscreenCanvas, releaseCanvas } from '../utils/studioHistoryHelpers';

export interface UseAnimationAndPageAssistOptions {
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  layersRef: React.MutableRefObject<LayerMeta[]>;
  activeLayerIdRef: React.MutableRefObject<string>;
  layerCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  stackCacheVersionRef: React.MutableRefObject<number>;
  setLayers: React.Dispatch<React.SetStateAction<LayerMeta[]>>;
  setActiveLayerId: React.Dispatch<React.SetStateAction<string>>;
  setThumbnailVersion: React.Dispatch<React.SetStateAction<number>>;
  pushHistory: (entry: HistoryEntry) => void;
  scheduleComposite: () => void;
  scheduleAutosave: () => void;
  showToast: (message: string) => void;
}

export function useAnimationAndPageAssist({
  canvasSizeRef,
  layersRef,
  activeLayerIdRef,
  layerCanvasesRef,
  stackCacheVersionRef,
  setLayers,
  setActiveLayerId,
  setThumbnailVersion,
  pushHistory,
  scheduleComposite,
  scheduleAutosave,
  showToast,
}: UseAnimationAndPageAssistOptions) {
  // Procreate Pocket Page Assist (multi-page sketchbook / comic / storyboard mode)
  const [pageAssistEnabled, setPageAssistEnabled] = useState<boolean>(false);
  const pageAssistEnabledRef = useRef<boolean>(false);
  pageAssistEnabledRef.current = pageAssistEnabled;
  const [pageAssistBgPinned, setPageAssistBgPinned] = useState<boolean>(false);
  const pageAssistBgPinnedRef = useRef<boolean>(false);
  pageAssistBgPinnedRef.current = pageAssistBgPinned;
  const [pageAssistFgPinned, setPageAssistFgPinned] = useState<boolean>(false);
  const pageAssistFgPinnedRef = useRef<boolean>(false);
  pageAssistFgPinnedRef.current = pageAssistFgPinned;
  const [pageAssistOnionSkin, setPageAssistOnionSkin] = useState<boolean>(false);
  const pageAssistOnionSkinRef = useRef<boolean>(false);
  pageAssistOnionSkinRef.current = pageAssistOnionSkin;
  const pageAssistSavedVisRef = useRef<Map<string, boolean>>(new Map());

  // Animation Assist Timeline & Multi-Frame Onion Skinning
  const [animationAssistEnabled, setAnimationAssistEnabled] = useState<boolean>(false);
  const animationAssistEnabledRef = useRef<boolean>(false);
  animationAssistEnabledRef.current = animationAssistEnabled;
  const [animationBgPinned, setAnimationBgPinned] = useState<boolean>(false);
  const animationBgPinnedRef = useRef<boolean>(false);
  animationBgPinnedRef.current = animationBgPinned;
  const [animationPlaybackEffect, setAnimationPlaybackEffect] =
    useState<AnimationPlaybackEffect | null>(null);
  const [animationOnion, setAnimationOnion] = useState<AnimationOnionConfig>({
    enabled: true,
    frameCount: 2,
    opacity: 0.34,
    colorTint: true,
  });
  const animationOnionRef = useRef<AnimationOnionConfig>(animationOnion);
  animationOnionRef.current = animationOnion;
  const animationSavedVisRef = useRef<Map<string, boolean>>(new Map());
  const onionScratchRef = useRef<HTMLCanvasElement | null>(null);

  const resetAssistModes = useCallback(() => {
    pageAssistEnabledRef.current = false;
    pageAssistBgPinnedRef.current = false;
    pageAssistFgPinnedRef.current = false;
    pageAssistOnionSkinRef.current = false;
    pageAssistSavedVisRef.current.clear();
    animationAssistEnabledRef.current = false;
    animationBgPinnedRef.current = false;
    animationSavedVisRef.current.clear();

    setPageAssistEnabled(false);
    setPageAssistBgPinned(false);
    setPageAssistFgPinned(false);
    setPageAssistOnionSkin(false);
    setAnimationAssistEnabled(false);
    setAnimationBgPinned(false);
  }, []);

  // Page Assist helpers & handlers
  const applyPageAssistVisibility = useCallback(
    (
      targetLayers: LayerMeta[],
      targetActiveId: string,
      bgPin: boolean,
      fgPin: boolean
    ): LayerMeta[] => {
      const lastIdx = targetLayers.length - 1;
      return targetLayers.map((l, idx) => ({
        ...l,
        visible:
          l.id === targetActiveId ||
          (bgPin && idx === 0) ||
          (fgPin && idx === lastIdx && targetLayers.length > 1),
      }));
    },
    []
  );

  const handleTogglePageAssist = useCallback(() => {
    if (!pageAssistEnabledRef.current) {
      if (animationAssistEnabledRef.current) {
        animationAssistEnabledRef.current = false;
        setAnimationAssistEnabled(false);
      }
      const saved = new Map<string, boolean>();
      layersRef.current.forEach((l) => saved.set(l.id, l.visible));
      pageAssistSavedVisRef.current = saved;
      const nextLayers = applyPageAssistVisibility(
        layersRef.current,
        activeLayerIdRef.current,
        pageAssistBgPinnedRef.current,
        pageAssistFgPinnedRef.current
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      setPageAssistEnabled(true);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast('Page Assist enabled');
    } else {
      const saved = pageAssistSavedVisRef.current;
      const restored = layersRef.current.map((l) => ({
        ...l,
        visible: saved.has(l.id) ? Boolean(saved.get(l.id)) : true,
      }));
      layersRef.current = restored;
      setLayers(restored);
      setPageAssistEnabled(false);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast('Page Assist off');
    }
  }, [
    activeLayerIdRef,
    applyPageAssistVisibility,
    layersRef,
    scheduleComposite,
    setLayers,
    showToast,
    stackCacheVersionRef,
  ]);

  const handleSelectPageAssistPage = useCallback(
    (layerId: string) => {
      const nextLayers = applyPageAssistVisibility(
        layersRef.current,
        layerId,
        pageAssistBgPinnedRef.current,
        pageAssistFgPinnedRef.current
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      setActiveLayerId(layerId);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
    },
    [
      applyPageAssistVisibility,
      layersRef,
      scheduleComposite,
      setActiveLayerId,
      setLayers,
      stackCacheVersionRef,
    ]
  );

  const handleAddPageAssistPage = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    const maxPages = getMaxRasterLayers(width, height);
    if (
      countRasterLayers(layersRef.current) >= maxPages ||
      layersRef.current.length >= MAX_TOTAL_LAYERS
    ) {
      showToast(`Maximum ${maxPages} pages reached for this resolution`);
      return;
    }
    const newId = createId('layer');
    const newLayer: LayerMeta = {
      id: newId,
      name: `Page ${layersRef.current.length + 1}`,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
    };
    const prevActive = activeLayerIdRef.current;
    const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
    let insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;
    if (
      pageAssistFgPinnedRef.current &&
      layersRef.current.length > 1 &&
      insertIndex === layersRef.current.length
    ) {
      insertIndex = layersRef.current.length - 1;
    }

    layerCanvasesRef.current.set(newId, createOffscreenCanvas(width, height));
    const inserted = [...layersRef.current];
    inserted.splice(insertIndex, 0, newLayer);
    const synced = applyPageAssistVisibility(
      inserted,
      newId,
      pageAssistBgPinnedRef.current,
      pageAssistFgPinnedRef.current
    );
    layersRef.current = synced;
    setLayers(synced);
    setActiveLayerId(newId);

    pushHistory({
      type: 'layer-add',
      layer: newLayer,
      index: insertIndex,
      prevActiveId: prevActive,
    });
    setThumbnailVersion((v) => v + 1);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    scheduleAutosave();
    showToast(`Added Page ${insertIndex + 1}`);
  }, [
    activeLayerIdRef,
    applyPageAssistVisibility,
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
    stackCacheVersionRef,
  ]);

  const handleDuplicatePageAssistPage = useCallback(
    (id: string) => {
      const { width, height } = canvasSizeRef.current;
      const maxPages = getMaxRasterLayers(width, height);
      if (
        countRasterLayers(layersRef.current) >= maxPages ||
        layersRef.current.length >= MAX_TOTAL_LAYERS
      ) {
        showToast(`Maximum ${maxPages} pages reached for this resolution`);
        return;
      }
      const srcIdx = layersRef.current.findIndex((l) => l.id === id);
      const srcLayer = layersRef.current[srcIdx];
      const srcCanvas = layerCanvasesRef.current.get(id);
      if (srcIdx < 0 || !srcLayer || !srcCanvas) return;

      const newId = createId('layer');
      const dupCanvas = createOffscreenCanvas(width, height);
      const dctx = dupCanvas.getContext('2d', { willReadFrequently: true });
      dctx?.drawImage(srcCanvas, 0, 0);
      const imgData = dctx?.getImageData(0, 0, width, height);

      const newLayer: LayerMeta = {
        ...srcLayer,
        id: newId,
        name: `${srcLayer.name} Copy`,
        visible: true,
      };
      const insertIndex = srcIdx + 1;
      const prevActive = activeLayerIdRef.current;

      layerCanvasesRef.current.set(newId, dupCanvas);
      const inserted = [...layersRef.current];
      inserted.splice(insertIndex, 0, newLayer);
      const synced = applyPageAssistVisibility(
        inserted,
        newId,
        pageAssistBgPinnedRef.current,
        pageAssistFgPinnedRef.current
      );
      layersRef.current = synced;
      setLayers(synced);
      setActiveLayerId(newId);

      pushHistory({
        type: 'layer-add',
        layer: newLayer,
        index: insertIndex,
        prevActiveId: prevActive,
        imageData: imgData,
      });
      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast('Page duplicated');
    },
    [
      activeLayerIdRef,
      applyPageAssistVisibility,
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
      stackCacheVersionRef,
    ]
  );

  const handleDeletePageAssistPage = useCallback(
    (id: string) => {
      if (layersRef.current.length <= 1) return;
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const target = layersRef.current[idx];
      const canvas = layerCanvasesRef.current.get(id);
      const { width, height } = canvasSizeRef.current;
      const imgData =
        canvas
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
      const synced = applyPageAssistVisibility(
        remaining,
        nextActive,
        pageAssistBgPinnedRef.current,
        pageAssistFgPinnedRef.current
      );
      layersRef.current = synced;
      setLayers(synced);
      setActiveLayerId(nextActive);

      pushHistory({
        type: 'layer-delete',
        layer: target,
        index: idx,
        imageData: imgData,
        prevActiveId: prevActive,
        nextActiveId: nextActive,
      });
      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast('Page deleted');
    },
    [
      activeLayerIdRef,
      applyPageAssistVisibility,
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
      stackCacheVersionRef,
    ]
  );

  const handleTogglePageAssistBgPin = useCallback(() => {
    const nextBg = !pageAssistBgPinnedRef.current;
    setPageAssistBgPinned(nextBg);
    const synced = applyPageAssistVisibility(
      layersRef.current,
      activeLayerIdRef.current,
      nextBg,
      pageAssistFgPinnedRef.current
    );
    layersRef.current = synced;
    setLayers(synced);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    showToast(nextBg ? 'Page 1 pinned as Background' : 'Background page unpinned');
  }, [
    activeLayerIdRef,
    applyPageAssistVisibility,
    layersRef,
    scheduleComposite,
    setLayers,
    showToast,
    stackCacheVersionRef,
  ]);

  const handleTogglePageAssistFgPin = useCallback(() => {
    const nextFg = !pageAssistFgPinnedRef.current;
    setPageAssistFgPinned(nextFg);
    const synced = applyPageAssistVisibility(
      layersRef.current,
      activeLayerIdRef.current,
      pageAssistBgPinnedRef.current,
      nextFg
    );
    layersRef.current = synced;
    setLayers(synced);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    showToast(nextFg ? 'Last page pinned as Foreground' : 'Foreground page unpinned');
  }, [
    activeLayerIdRef,
    applyPageAssistVisibility,
    layersRef,
    scheduleComposite,
    setLayers,
    showToast,
    stackCacheVersionRef,
  ]);

  const handleTogglePageAssistOnionSkin = useCallback(() => {
    setPageAssistOnionSkin((prev) => {
      const next = !prev;
      pageAssistOnionSkinRef.current = next;
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast(next ? 'Previous page ghost enabled' : 'Previous page ghost off');
      return next;
    });
  }, [scheduleComposite, showToast, stackCacheVersionRef]);

  // Animation Assist Timeline & Multi-Frame Onion Skinning handlers
  const applyAnimationAssistVisibility = useCallback(
    (list: LayerMeta[], activeId: string, bgPin: boolean): LayerMeta[] =>
      list.map((layer, idx) => ({
        ...layer,
        visible: layer.id === activeId || (bgPin && idx === 0 && list.length > 1),
      })),
    []
  );

  const handleToggleAnimationAssist = useCallback(() => {
    if (!animationAssistEnabledRef.current) {
      if (pageAssistEnabledRef.current) {
        pageAssistEnabledRef.current = false;
        setPageAssistEnabled(false);
      }
      const saved = new Map<string, boolean>();
      layersRef.current.forEach((l) => saved.set(l.id, l.visible));
      animationSavedVisRef.current = saved;
      const nextLayers = applyAnimationAssistVisibility(
        layersRef.current,
        activeLayerIdRef.current,
        animationBgPinnedRef.current
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      animationAssistEnabledRef.current = true;
      setAnimationAssistEnabled(true);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast('Animation Assist enabled');
    } else {
      const saved = animationSavedVisRef.current;
      const restored = layersRef.current.map((l) => ({
        ...l,
        visible: saved.has(l.id) ? Boolean(saved.get(l.id)) : true,
      }));
      layersRef.current = restored;
      setLayers(restored);
      animationAssistEnabledRef.current = false;
      setAnimationAssistEnabled(false);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast('Animation Assist off');
    }
  }, [
    activeLayerIdRef,
    applyAnimationAssistVisibility,
    layersRef,
    scheduleComposite,
    setLayers,
    showToast,
    stackCacheVersionRef,
  ]);

  const handleSelectAnimationFrame = useCallback(
    (layerId: string) => {
      const nextLayers = applyAnimationAssistVisibility(
        layersRef.current,
        layerId,
        animationBgPinnedRef.current
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      activeLayerIdRef.current = layerId;
      setActiveLayerId(layerId);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
    },
    [
      activeLayerIdRef,
      applyAnimationAssistVisibility,
      layersRef,
      scheduleComposite,
      setActiveLayerId,
      setLayers,
      stackCacheVersionRef,
    ]
  );

  const handleAddAnimationFrame = useCallback(() => {
    if (layersRef.current.length >= 60) {
      showToast('Maximum 60 animation frames reached');
      return;
    }
    const { width, height } = canvasSizeRef.current;
    const newId = createId('layer');
    const newLayer: LayerMeta = {
      id: newId,
      name: `Frame ${layersRef.current.length + 1}`,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
    };
    const prevActive = activeLayerIdRef.current;
    const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
    const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;

    layerCanvasesRef.current.set(newId, createOffscreenCanvas(width, height));
    const inserted = [...layersRef.current];
    inserted.splice(insertIndex, 0, newLayer);
    const synced = applyAnimationAssistVisibility(inserted, newId, animationBgPinnedRef.current);
    layersRef.current = synced;
    setLayers(synced);
    activeLayerIdRef.current = newId;
    setActiveLayerId(newId);

    pushHistory({
      type: 'layer-add',
      layer: newLayer,
      index: insertIndex,
      prevActiveId: prevActive,
    });
    setThumbnailVersion((v) => v + 1);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    scheduleAutosave();
    showToast(`Added Frame ${insertIndex + 1}`);
  }, [
    activeLayerIdRef,
    applyAnimationAssistVisibility,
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
    stackCacheVersionRef,
  ]);

  const handleDuplicateAnimationFrame = useCallback(
    (id: string) => {
      if (layersRef.current.length >= 60) {
        showToast('Maximum 60 animation frames reached');
        return;
      }
      const srcIdx = layersRef.current.findIndex((l) => l.id === id);
      const srcLayer = layersRef.current[srcIdx];
      const srcCanvas = layerCanvasesRef.current.get(id);
      if (srcIdx < 0 || !srcLayer || !srcCanvas) return;

      const { width, height } = canvasSizeRef.current;
      const newId = createId('layer');
      const dupCanvas = createOffscreenCanvas(width, height);
      const dctx = dupCanvas.getContext('2d', { willReadFrequently: true });
      dctx?.drawImage(srcCanvas, 0, 0);
      const imgData = dctx?.getImageData(0, 0, width, height);

      const newLayer: LayerMeta = {
        ...srcLayer,
        id: newId,
        name: `${srcLayer.name} Copy`,
        visible: true,
      };
      const insertIndex = srcIdx + 1;
      const prevActive = activeLayerIdRef.current;

      layerCanvasesRef.current.set(newId, dupCanvas);
      const inserted = [...layersRef.current];
      inserted.splice(insertIndex, 0, newLayer);
      const synced = applyAnimationAssistVisibility(inserted, newId, animationBgPinnedRef.current);
      layersRef.current = synced;
      setLayers(synced);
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
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast('Frame duplicated');
    },
    [
      activeLayerIdRef,
      applyAnimationAssistVisibility,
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
      stackCacheVersionRef,
    ]
  );

  const handleDeleteAnimationFrame = useCallback(
    (id: string) => {
      if (layersRef.current.length <= 1) return;
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const target = layersRef.current[idx];
      const canvas = layerCanvasesRef.current.get(id);
      const { width, height } = canvasSizeRef.current;
      const imgData =
        canvas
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
      const synced = applyAnimationAssistVisibility(
        remaining,
        nextActive,
        animationBgPinnedRef.current
      );
      layersRef.current = synced;
      setLayers(synced);
      activeLayerIdRef.current = nextActive;
      setActiveLayerId(nextActive);

      pushHistory({
        type: 'layer-delete',
        layer: target,
        index: idx,
        imageData: imgData,
        prevActiveId: prevActive,
        nextActiveId: nextActive,
      });
      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast('Frame deleted');
    },
    [
      activeLayerIdRef,
      applyAnimationAssistVisibility,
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
      stackCacheVersionRef,
    ]
  );

  const handleToggleAnimationBgPin = useCallback(() => {
    const nextBg = !animationBgPinnedRef.current;
    animationBgPinnedRef.current = nextBg;
    setAnimationBgPinned(nextBg);
    const synced = applyAnimationAssistVisibility(
      layersRef.current,
      activeLayerIdRef.current,
      nextBg
    );
    layersRef.current = synced;
    setLayers(synced);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    showToast(nextBg ? 'Layer 1 pinned as Background' : 'Background layer unpinned');
  }, [
    activeLayerIdRef,
    applyAnimationAssistVisibility,
    layersRef,
    scheduleComposite,
    setLayers,
    showToast,
    stackCacheVersionRef,
  ]);

  const handleChangeAnimationOnion = useCallback(
    (next: AnimationOnionConfig) => {
      animationOnionRef.current = next;
      setAnimationOnion(next);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
    },
    [scheduleComposite, stackCacheVersionRef]
  );

  const handleReverseAnimationFrames = useCallback(() => {
    const cur = layersRef.current;
    if (cur.length <= 1) return;
    const next =
      animationBgPinnedRef.current && cur.length > 1
        ? [cur[0], ...cur.slice(1).reverse()]
        : [...cur].reverse();
    layersRef.current = next;
    setLayers(next);
    setThumbnailVersion((v) => v + 1);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    scheduleAutosave();
    showToast('Reversed animation frame order');
  }, [
    layersRef,
    scheduleAutosave,
    scheduleComposite,
    setLayers,
    setThumbnailVersion,
    showToast,
    stackCacheVersionRef,
  ]);

  return {
    pageAssistEnabled,
    setPageAssistEnabled,
    pageAssistEnabledRef,
    pageAssistBgPinned,
    setPageAssistBgPinned,
    pageAssistBgPinnedRef,
    pageAssistFgPinned,
    setPageAssistFgPinned,
    pageAssistFgPinnedRef,
    pageAssistOnionSkin,
    setPageAssistOnionSkin,
    pageAssistOnionSkinRef,
    pageAssistSavedVisRef,
    animationAssistEnabled,
    setAnimationAssistEnabled,
    animationAssistEnabledRef,
    animationBgPinned,
    setAnimationBgPinned,
    animationBgPinnedRef,
    animationPlaybackEffect,
    setAnimationPlaybackEffect,
    animationOnion,
    setAnimationOnion,
    animationOnionRef,
    animationSavedVisRef,
    onionScratchRef,
    resetAssistModes,
    applyPageAssistVisibility,
    handleTogglePageAssist,
    handleSelectPageAssistPage,
    handleAddPageAssistPage,
    handleDuplicatePageAssistPage,
    handleDeletePageAssistPage,
    handleTogglePageAssistBgPin,
    handleTogglePageAssistFgPin,
    handleTogglePageAssistOnionSkin,
    applyAnimationAssistVisibility,
    handleToggleAnimationAssist,
    handleSelectAnimationFrame,
    handleAddAnimationFrame,
    handleDuplicateAnimationFrame,
    handleDeleteAnimationFrame,
    handleToggleAnimationBgPin,
    handleChangeAnimationOnion,
    handleReverseAnimationFrames,
  };
}
