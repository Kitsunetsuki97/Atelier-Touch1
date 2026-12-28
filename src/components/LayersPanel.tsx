import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AnimatedPopoverBackdrop,
  BACKDROP_ENTER_TRANSITION,
  BACKDROP_EXIT_TRANSITION,
  getPanelMotionProps,
} from './PanelMotion';
import { PhoneSheetHandle, usePhoneSheet } from './PhoneSheetHandle';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  Contrast,
  Copy,
  CornerDownRight,
  Eraser,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  Merge,
  Move,
  PenTool,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  Ungroup,
  Wand2,
  X,
} from 'lucide-react';
import {
  ADJUSTMENT_TYPE_LABELS,
  AdjustmentType,
  BLEND_MODE_LABELS,
  BlendMode,
  CanvasBgMode,
  LayerGroupMeta,
  LayerMeta,
  MAX_TOTAL_LAYERS,
  countRasterLayers,
} from '../types/studio';
import { ARTIST_MODE_PROFILES, ArtistModeProfile } from '../utils/artistModes';

interface LayersPanelProps {
  open: boolean;
  onClose: () => void;
  layers: LayerMeta[]; // bottom-to-top order (index 0 = bottom)
  maxRasterLayers?: number;
  activeLayerId: string;
  soloLayerId?: string | null;
  background: CanvasBgMode;
  activeColor: string;
  layerCanvases: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  thumbnailVersion: number;
  onSelectLayer: (id: string) => void;
  onAddLayer: () => void;
  onDuplicateLayer: (id: string) => void;
  onTransformLayer: (id: string) => void;
  onFlipLayer: (id: string, axis: 'horizontal' | 'vertical') => void;
  onMergeDownLayer: (id: string) => void;
  onMergeLayers: (layerIds: string[], label?: string) => void;
  onMergeVisibleLayers: () => void;
  onToggleVisibility: (id: string) => void;
  onToggleSoloLayer: (id: string) => void;
  onToggleAlphaLock: (id: string) => void;
  onToggleClippingMask: (id: string) => void;
  onChangeBlendMode: (id: string, blendMode: BlendMode) => void;
  onReorderLayer: (fromIndex: number, toIndex: number) => void;
  onUndo?: () => void;
  onDeleteLayer: (id: string) => void;
  onClearLayer: (id: string) => void;
  onRenameLayer: (id: string, name: string) => void;
  onChangeLayerOpacity: (id: string, opacity: number, commit: boolean) => void;
  onOpenEffects: (layerId?: string) => void;
  // Phase 2: GPU Adjustment Layers & True Group Masking
  layerGroups: LayerGroupMeta[];
  editingGroupMaskId: string | null;
  onAddAdjustmentLayer: (type?: AdjustmentType) => void;
  onEditAdjustmentLayer: (layerId: string) => void;
  onCreateGroupFromLayer: (layerId: string) => void;
  onToggleGroupCollapsed: (groupId: string) => void;
  onToggleGroupVisibility: (groupId: string) => void;
  onToggleGroupMask: (groupId: string) => void;
  onInvertGroupMask: (groupId: string) => void;
  onEditGroupMask: (groupId: string | null) => void;
  onUngroup: (groupId: string) => void;
  onAssignLayerGroup: (layerId: string, groupId: string | null) => void;
  // Phase 3: Pressure-Sensitive Vector Ink Layers
  onAddVectorLayer: () => void;
  onScaleVectorStrokeWidth: (layerId: string, factor: number) => void;
  onRecolorVectorLayer: (layerId: string, color: string) => void;
  onRasterizeVectorLayer: (layerId: string) => void;
  onExportVectorSvg: (layerId?: string) => void;
  modeProfile?: ArtistModeProfile;
  cleanMode?: boolean;
}

const ALL_BLEND_MODES: BlendMode[] = [
  'source-over',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'difference',
];

/* ─── Minimalist Sketches-inspired Custom Icons ─── */

const EyeIcon: React.FC<{ visible: boolean }> = ({ visible }) =>
  visible ? (
    <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" fill="none" aria-hidden="true">
      <path
        d="M2.5 12C4.7 7.9 8.1 6 12 6s7.3 1.9 9.5 6c-2.2 4.1-5.6 6-9.5 6s-7.3-1.9-9.5-6Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.6" fill="currentColor" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" fill="none" aria-hidden="true">
      <path
        d="M3 3l18 18M10.4 6.2A10.7 10.7 0 0 1 12 6c3.9 0 7.3 1.9 9.5 6a12.5 12.5 0 0 1-3.3 4.1M6.6 7.5A12.4 12.4 0 0 0 2.5 12c2.2 4.1 5.6 6 9.5 6 1.2 0 2.4-.2 3.5-.6"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

const OpacityBlendIcon: React.FC<{ active: boolean; modified: boolean }> = ({
  active,
  modified,
}) => (
  <svg viewBox="0 0 28 28" className="w-[22px] h-[22px]" fill="none" aria-hidden="true">
    <circle cx="11.2" cy="11.8" r="6.2" fill={active ? '#E85D3F' : 'var(--ink)'} />
    <circle
      cx="16.8"
      cy="16.2"
      r="6.2"
      fill={active ? '#F29A86' : modified ? '#E85D3F' : 'var(--studio-glyph-stroke-muted)'}
      fillOpacity={active ? 0.9 : modified ? 0.85 : 0.72}
    />
  </svg>
);

const FlipHorizontalIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0" fill="none" aria-hidden="true">
    <line x1="12" y1="3.5" x2="12" y2="20.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    <path d="M9 7.2L4.2 12 9 16.8V7.2Z" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    <path d="M15 7.2l4.8 4.8-4.8 4.8V7.2Z" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
  </svg>
);

const FlipVerticalIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0" fill="none" aria-hidden="true">
    <line x1="3.5" y1="12" x2="20.5" y2="12" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    <path d="M7.2 9L12 4.2 16.8 9H7.2Z" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    <path d="M7.2 15l4.8 4.8 4.8-4.8H7.2Z" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
  </svg>
);

const AlphaLockGridIcon: React.FC<{ locked: boolean }> = ({ locked }) => (
  <svg viewBox="0 0 28 28" className="w-[22px] h-[22px]" fill="none" aria-hidden="true">
    <g fill={locked ? '#E85D3F' : 'var(--ink)'} fillOpacity={locked ? 0.34 : 0.22}>
      <rect x="3" y="3" width="5.5" height="5.5" rx="0.6" />
      <rect x="14" y="3" width="5.5" height="5.5" rx="0.6" />
      <rect x="8.5" y="8.5" width="5.5" height="5.5" rx="0.6" />
      <rect x="19.5" y="8.5" width="5.5" height="5.5" rx="0.6" />
      <rect x="3" y="14" width="5.5" height="5.5" rx="0.6" />
      <rect x="14" y="14" width="5.5" height="5.5" rx="0.6" />
      <rect x="8.5" y="19.5" width="5.5" height="5.5" rx="0.6" />
      <rect x="19.5" y="19.5" width="5.5" height="5.5" rx="0.6" />
    </g>
    {locked ? (
      <path
        d="M10.5 12.8V9.8a3.5 3.5 0 0 1 7 0v3"
        stroke="#E85D3F"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    ) : (
      <path
        d="M15.8 12.8V9.2a3.3 3.3 0 0 1 6.4-0.8"
        stroke="var(--ink)"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    )}
    <rect
      x="8.2"
      y="12.6"
      width="11.6"
      height="8.4"
      rx="2.1"
      fill={locked ? '#E85D3F' : 'var(--ink)'}
    />
  </svg>
);

const SpokedGearIcon: React.FC<{ active?: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 26 26"
    className={`w-[20px] h-[20px] transition-colors ${
      active ? 'text-[#E85D3F]' : 'text-[#52525E]'
    }`}
    fill="none"
    aria-hidden="true"
  >
    <circle cx="13" cy="13" r="6.8" stroke="currentColor" strokeWidth="1.85" />
    <circle cx="13" cy="13" r="2.2" stroke="currentColor" strokeWidth="1.65" />
    <path
      d="M13 6.4v4.2M7.3 16.3l3.6-2.1M18.7 16.3l-3.6-2.1"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((deg) => (
      <line
        key={deg}
        x1="13"
        y1="3.4"
        x2="13"
        y2="5.6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        transform={`rotate(${deg} 13 13)`}
      />
    ))}
  </svg>
);

const HelpQuestionIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 24 24"
    className={`w-[22px] h-[22px] transition-colors ${
      active ? 'text-[#E85D3F]' : 'text-[#52525E]'
    }`}
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M9.4 8.6a2.9 2.9 0 0 1 5.6 1c0 1.9-2.2 2.5-2.8 3.6-.2.4-.2.9-.2 1.5"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="18.2" r="1" fill="currentColor" />
  </svg>
);

/* ─── High-Clarity Paper-Backed Layer Thumbnail ─── */

const LayerThumb: React.FC<{
  layerId: string;
  background: CanvasBgMode;
  visible: boolean;
  clipped?: boolean;
  layerCanvases: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  version: number;
}> = ({ layerId, background, visible, clipped, layerCanvases, version }) => {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const thumb = thumbRef.current;
    const src = layerCanvases.current.get(layerId);
    if (!thumb || !src) return;
    const ctx = thumb.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, thumb.width, thumb.height);
    const scale = Math.min(thumb.width / src.width, thumb.height / src.height);
    const drawW = src.width * scale;
    const drawH = src.height * scale;
    const dx = (thumb.width - drawW) / 2;
    const dy = (thumb.height - drawH) / 2;
    ctx.drawImage(src, dx, dy, drawW, drawH);
  }, [layerId, layerCanvases, version]);

  const isTransparent = background === 'transparent';

  return (
    <div className="relative flex items-center shrink-0">
      {clipped && (
        <span
          title="Clipped to layer below"
          className="mr-1 text-[#E85D3F] flex items-center justify-center shrink-0"
        >
          <CornerDownRight className="w-3.5 h-3.5 rotate-90" strokeWidth={2.2} />
        </span>
      )}
      <div
        className={`relative ${
          clipped ? 'w-[42px] h-[42px]' : 'w-[48px] h-[48px]'
        } rounded-[10px] shrink-0 overflow-hidden shadow-[0_2px_7px_rgba(20,20,24,0.14)] border transition-[border-color,transform] ${
          clipped ? 'border-[#E85D3F]/65' : 'border-black/15'
        } ${isTransparent ? 'studio-checkerboard-sm' : ''} ${
          visible ? 'opacity-100' : 'opacity-40'
        }`}
        style={isTransparent ? undefined : { backgroundColor: background }}
      >
        <canvas
          ref={thumbRef}
          width={120}
          height={120}
          className="w-full h-full object-contain block"
        />
      </div>
    </div>
  );
};

export const LayersPanel: React.FC<LayersPanelProps> = ({
  open,
  onClose,
  layers,
  maxRasterLayers = 24,
  activeLayerId,
  soloLayerId,
  background,
  activeColor,
  layerCanvases,
  thumbnailVersion,
  onSelectLayer,
  onAddLayer,
  onDuplicateLayer,
  onTransformLayer,
  onFlipLayer,
  onMergeDownLayer,
  onMergeLayers,
  onMergeVisibleLayers,
  onToggleVisibility,
  onToggleSoloLayer,
  onToggleAlphaLock,
  onToggleClippingMask,
  onChangeBlendMode,
  onReorderLayer,
  onUndo,
  onDeleteLayer,
  onClearLayer,
  onRenameLayer,
  onChangeLayerOpacity,
  onOpenEffects,
  layerGroups,
  editingGroupMaskId,
  onAddAdjustmentLayer,
  onEditAdjustmentLayer,
  onCreateGroupFromLayer,
  onToggleGroupCollapsed,
  onToggleGroupVisibility,
  onToggleGroupMask,
  onInvertGroupMask,
  onEditGroupMask,
  onUngroup,
  onAssignLayerGroup,
  onAddVectorLayer,
  onScaleVectorStrokeWidth,
  onRecolorVectorLayer,
  onRasterizeVectorLayer,
  onExportVectorSvg,
  modeProfile = ARTIST_MODE_PROFILES.pro,
  cleanMode = false,
}) => {
  const [settingsLayerId, setSettingsLayerId] = useState<string | null>(null);
  const [swipedRowId, setSwipedRowId] = useState<string | null>(null);
  const [inlineRenameId, setInlineRenameId] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pinchHighlightIds, setPinchHighlightIds] = useState<string[]>([]);
  const [gestureHint, setGestureHint] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-40' });
  const phoneSheet = usePhoneSheet(open, onClose);
  const [dropDisplayIndex, setDropDisplayIndex] = useState<number | null>(null);
  const [dropMode, setDropMode] = useState<'before' | 'after' | 'merge'>('before');
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [dragInsertSlot, setDragInsertSlot] = useState<number | null>(null);
  const [dragRowHeight, setDragRowHeight] = useState<number>(68);
  const [dragGhostRect, setDragGhostRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [pendingMergeConfirm, setPendingMergeConfirm] = useState<{
    sourceId: string;
    targetId: string;
    sourceName: string;
    targetName: string;
  } | null>(null);
  const [canUndoMerge, setCanUndoMerge] = useState(false);
  const hintTimerRef = useRef<number | null>(null);

  const [listScrollEl, setListScrollEl] = useState<HTMLDivElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const activeTouchRef = useRef<{
    id: number;
    startX: number;
    startY: number;
  } | null>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const longPressTimerRef = useRef<number | null>(null);
  const eyeSoloTimerRef = useRef<number | null>(null);
  const eyeSoloTriggeredRef = useRef<boolean>(false);
  const layersRef = useRef<LayerMeta[]>(layers);
  layersRef.current = layers;
  const onReorderLayerRef = useRef(onReorderLayer);
  onReorderLayerRef.current = onReorderLayer;

  const dragReorderRef = useRef<{
    active: boolean;
    pointerId: number;
    layerId: string;
    startDisplayIndex: number;
    insertSlot: number;
    mode: 'before' | 'after' | 'merge';
    mergeTargetId: string | null;
    rowHeight: number;
    grabOffsetY: number;
    ghostLeft: number;
    ghostWidth: number;
    startScrollTop: number;
    rowSnapshots: { idx: number; layer: LayerMeta; top: number; bottom: number; height: number }[];
    justFinished: boolean;
  }>({
    active: false,
    pointerId: -1,
    layerId: '',
    startDisplayIndex: -1,
    insertSlot: -1,
    mode: 'before',
    mergeTargetId: null,
    rowHeight: 68,
    grabOffsetY: 34,
    ghostLeft: 0,
    ghostWidth: 280,
    startScrollTop: 0,
    rowSnapshots: [],
    justFinished: false,
  });

  const rowPointersRef = useRef<
    Map<number, { layerId: string; startX: number; startY: number; x: number; y: number }>
  >(new Map());
  const pinchMergeRef = useRef<{
    active: boolean;
    startDist: number;
    rangeIds: string[];
    triggered: boolean;
  }>({
    active: false,
    startDist: 0,
    rangeIds: [],
    triggered: false,
  });

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const resetDragState = () => {
    dragReorderRef.current.active = false;
    dragReorderRef.current.mergeTargetId = null;
    if (listScrollRef.current) {
      listScrollRef.current.style.overflowY = 'auto';
      listScrollRef.current.style.touchAction = 'pan-y';
    }
    setDraggingLayerId(null);
    setDropDisplayIndex(null);
    setDropMode('before');
    setMergeTargetId(null);
    setDragInsertSlot(null);
    setDragGhostRect(null);
  };

  const flashHint = (msg: string, showUndo = false) => {
    setGestureHint(msg);
    setCanUndoMerge(showUndo);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(
      () => {
        setGestureHint(null);
        setCanUndoMerge(false);
      },
      showUndo ? 4500 : 1800
    );
  };

  useEffect(() => {
    if (!open) {
      clearLongPress();
      setSettingsLayerId(null);
      setSwipedRowId(null);
      setInlineRenameId(null);
      setEditingName(false);
      setHelpOpen(false);
      setSelectMode(false);
      setSelectedIds([]);
      setPinchHighlightIds([]);
      setPendingMergeConfirm(null);
      setCanUndoMerge(false);
      resetDragState();
      rowPointersRef.current.clear();
    }
    return () => {
      clearLongPress();
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    };
  }, [open]);

  useEffect(() => {
    const valid = new Set(layers.map((l) => l.id));
    if (settingsLayerId && !valid.has(settingsLayerId)) {
      setSettingsLayerId(null);
      setEditingName(false);
    }
    if (swipedRowId && !valid.has(swipedRowId)) {
      setSwipedRowId(null);
    }
    if (inlineRenameId && !valid.has(inlineRenameId)) {
      setInlineRenameId(null);
    }
    if (selectMode) {
      setSelectedIds((prev) => prev.filter((id) => valid.has(id)));
      if (layers.length < 2) {
        setSelectMode(false);
        setSelectedIds([]);
      }
    }
  }, [layers, selectMode, settingsLayerId, swipedRowId, inlineRenameId]);

  useEffect(() => {
    if (settingsLayerId) {
      const target = layers.find((l) => l.id === settingsLayerId);
      if (target) setNameDraft(target.name);
      setEditingName(false);
      setSwipedRowId(null);
    }
  }, [settingsLayerId, layers]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || editingName) return;
      if (pendingMergeConfirm) {
        setPendingMergeConfirm(null);
      } else if (settingsLayerId) {
        setSettingsLayerId(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, editingName, pendingMergeConfirm, settingsLayerId, onClose]);

  const visibleLayersCount = layers.filter((l) => l.visible).length;
  const displayLayers = [...layers].reverse();
  const settingsLayer = settingsLayerId ? layers.find((l) => l.id === settingsLayerId) ?? null : null;
  const settingsActualIndex = settingsLayer ? layers.findIndex((l) => l.id === settingsLayer.id) : -1;

  const toggleSelectLayerId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const enterSelectMode = (seedLayerId: string) => {
    setSettingsLayerId(null);
    setHelpOpen(false);
    setSelectMode(true);
    const seedIdx = layers.findIndex((l) => l.id === seedLayerId);
    const initial: string[] = [seedLayerId];
    if (seedIdx > 0) initial.push(layers[seedIdx - 1].id);
    else if (layers.length > 1) initial.push(layers[1].id);
    setSelectedIds(initial);
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds([]);
  };

  const handleMergeSelected = () => {
    if (selectedIds.length < 2) return;
    onMergeLayers(selectedIds, `Merged ${selectedIds.length} layers`);
    setSelectMode(false);
    setSelectedIds([]);
    flashHint(`Merged ${selectedIds.length} layers`, Boolean(onUndo));
  };

  const evaluateDragTarget = (clientY: number) => {
    const {
      startDisplayIndex,
      layerId,
      startScrollTop,
      rowSnapshots,
    } = dragReorderRef.current;
    const sourceLayer = layersRef.current.find((l) => l.id === layerId);

    if (rowSnapshots.length === 0) {
      return {
        displayIndex: startDisplayIndex,
        insertSlot: startDisplayIndex,
        mode: 'before' as const,
        mergeTargetId: null as string | null,
      };
    }

    const scrollDelta = (listScrollRef.current?.scrollTop ?? 0) - startScrollTop;
    const rowBoxes = rowSnapshots.map((s) => ({
      idx: s.idx,
      layer: s.layer,
      top: s.top - scrollDelta,
      bottom: s.bottom - scrollDelta,
      height: s.height,
    }));

    const firstBox = rowBoxes[0];
    if (clientY <= firstBox.top) {
      return {
        displayIndex: firstBox.idx,
        insertSlot: 0,
        mode: 'before' as const,
        mergeTargetId: null as string | null,
      };
    }

    const lastBox = rowBoxes[rowBoxes.length - 1];
    if (clientY >= lastBox.bottom) {
      return {
        displayIndex: lastBox.idx,
        insertSlot: rowBoxes.length - 1,
        mode: 'after' as const,
        mergeTargetId: null as string | null,
      };
    }

    // Find which unshifted row slot the pointer is over
    let hovered = rowBoxes[0];
    let bestDist = Infinity;
    for (const box of rowBoxes) {
      if (clientY >= box.top && clientY <= box.bottom) {
        hovered = box;
        bestDist = 0;
        break;
      }
      const center = box.top + box.height * 0.5;
      const dist = Math.abs(clientY - center);
      if (dist < bestDist) {
        bestDist = dist;
        hovered = box;
      }
    }

    // If still hovering the dragged layer's original vertical slot, keep at start
    if (hovered.idx === startDisplayIndex) {
      return {
        displayIndex: startDisplayIndex,
        insertSlot: startDisplayIndex,
        mode: 'before' as const,
        mergeTargetId: null as string | null,
      };
    }

    const relY = (clientY - hovered.top) / Math.max(1, hovered.height);
    const canMerge =
      modeProfile.showLayerTransformAndMerge &&
      Boolean(sourceLayer) &&
      sourceLayer?.kind !== 'adjustment' &&
      hovered.layer.kind !== 'adjustment' &&
      hovered.layer.id !== layerId;

    // Generous middle zone for direct drop-to-merge, top/bottom edges for reorder above/below
    if (canMerge && relY >= 0.27 && relY <= 0.73) {
      return {
        displayIndex: hovered.idx,
        insertSlot: startDisplayIndex,
        mode: 'merge' as const,
        mergeTargetId: hovered.layer.id,
      };
    }

    const mode: 'before' | 'after' = relY < 0.5 ? 'before' : 'after';
    let insertSlot = hovered.idx;
    if (mode === 'before') {
      insertSlot = hovered.idx > startDisplayIndex ? hovered.idx - 1 : hovered.idx;
    } else {
      insertSlot = hovered.idx > startDisplayIndex ? hovered.idx : hovered.idx + 1;
    }
    insertSlot = Math.max(0, Math.min(rowBoxes.length - 1, insertSlot));

    return {
      displayIndex: hovered.idx,
      insertSlot,
      mode,
      mergeTargetId: null as string | null,
    };
  };

  const applyDragPointerMove = (clientY: number) => {
    const drag = dragReorderRef.current;
    if (!drag.active) return;

    // Move floating ghost copy smoothly with pointer
    setDragGhostRect({
      top: clientY - drag.grabOffsetY,
      left: drag.ghostLeft,
      width: drag.ghostWidth,
      height: drag.rowHeight,
    });

    // Gentle edge auto-scroll inside the layers drawer
    const scroller = listScrollRef.current;
    if (scroller) {
      const sRect = scroller.getBoundingClientRect();
      if (clientY < sRect.top + 48) {
        scroller.scrollTop -= Math.min(14, (sRect.top + 48 - clientY) * 0.28);
      } else if (clientY > sRect.bottom - 48) {
        scroller.scrollTop += Math.min(14, (clientY - (sRect.bottom - 48)) * 0.28);
      }
    }

    const evaluated = evaluateDragTarget(clientY);
    if (
      evaluated.insertSlot !== drag.insertSlot ||
      evaluated.mode !== drag.mode ||
      evaluated.mergeTargetId !== drag.mergeTargetId
    ) {
      drag.insertSlot = evaluated.insertSlot;
      drag.mode = evaluated.mode;
      drag.mergeTargetId = evaluated.mergeTargetId;
      setDropDisplayIndex(evaluated.displayIndex);
      setDropMode(evaluated.mode);
      setMergeTargetId(evaluated.mergeTargetId);
      setDragInsertSlot(evaluated.insertSlot);
    }
  };

  const finishDragReorder = () => {
    if (!dragReorderRef.current.active) return;
    const {
      startDisplayIndex,
      insertSlot,
      mode,
      mergeTargetId: targetId,
      layerId: sourceId,
    } = dragReorderRef.current;
    const currentLayers = layersRef.current;
    dragReorderRef.current.justFinished = true;
    resetDragState();

    if (mode === 'merge' && targetId && targetId !== sourceId) {
      const sourceLayer = currentLayers.find((l) => l.id === sourceId);
      const targetLayer = currentLayers.find((l) => l.id === targetId);
      if (sourceLayer && targetLayer) {
        setPendingMergeConfirm({
          sourceId: sourceLayer.id,
          targetId: targetLayer.id,
          sourceName: sourceLayer.name,
          targetName: targetLayer.name,
        });
      }
    } else if (
      startDisplayIndex >= 0 &&
      insertSlot >= 0 &&
      startDisplayIndex !== insertSlot
    ) {
      const fromActual = currentLayers.length - 1 - startDisplayIndex;
      const toActual = currentLayers.length - 1 - insertSlot;
      if (fromActual >= 0 && toActual >= 0 && fromActual !== toActual) {
        onReorderLayerRef.current(fromActual, toActual);
        flashHint('Reordered layer');
      }
    }

    window.setTimeout(() => {
      dragReorderRef.current.justFinished = false;
    }, 100);
  };

  // Attach non-passive touch listeners immediately when the scrollable list mounts
  // so Android WebView / iOS Safari allow e.preventDefault() to lock scrolling once a hold begins.
  useEffect(() => {
    if (!listScrollEl) return;

    const findTouch = (list: TouchList, id: number): Touch | null => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
    };

    const onTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length === 1) {
        const t = ev.touches[0];
        activeTouchRef.current = {
          id: t.identifier,
          startX: t.clientX,
          startY: t.clientY,
        };
      } else {
        // Multi-touch (pinch-to-merge): do not track as single-finger hold
        activeTouchRef.current = null;
      }
    };

    const onTouchMove = (ev: TouchEvent) => {
      if (dragReorderRef.current.active) {
        ev.preventDefault();
        ev.stopPropagation();
        const activeId = activeTouchRef.current?.id;
        const touch =
          (activeId !== undefined ? findTouch(ev.touches, activeId) : null) ??
          ev.touches[0];
        if (touch) {
          applyDragPointerMove(touch.clientY);
        }
        return;
      }

      const tracked = activeTouchRef.current;
      if (!tracked) return;
      const touch = findTouch(ev.touches, tracked.id);
      if (!touch) return;

      const moved = Math.hypot(
        touch.clientX - tracked.startX,
        touch.clientY - tracked.startY
      );
      // Cancel pending hold only if user intentionally swipes to scroll
      if (moved > 14 && longPressTimerRef.current !== null) {
        clearLongPress();
      }
    };

    const onTouchEnd = (ev: TouchEvent) => {
      clearLongPress();
      const activeId = activeTouchRef.current?.id;
      const endedActive =
        activeId === undefined ||
        findTouch(ev.changedTouches, activeId) !== null ||
        ev.touches.length === 0;

      if (dragReorderRef.current.active && endedActive) {
        ev.preventDefault();
        activeTouchRef.current = null;
        rowPointersRef.current.clear();
        finishDragReorder();
      } else if (ev.touches.length === 0) {
        activeTouchRef.current = null;
      }
    };

    const onTouchCancel = () => {
      clearLongPress();
      activeTouchRef.current = null;
      if (dragReorderRef.current.active) {
        rowPointersRef.current.clear();
        resetDragState();
      }
    };

    listScrollEl.addEventListener('touchstart', onTouchStart, { passive: true });
    listScrollEl.addEventListener('touchmove', onTouchMove, { passive: false });
    listScrollEl.addEventListener('touchend', onTouchEnd, { passive: false });
    listScrollEl.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      listScrollEl.removeEventListener('touchstart', onTouchStart);
      listScrollEl.removeEventListener('touchmove', onTouchMove);
      listScrollEl.removeEventListener('touchend', onTouchEnd);
      listScrollEl.removeEventListener('touchcancel', onTouchCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listScrollEl]);

  useEffect(() => {
    if (!draggingLayerId) return;
    const onWinMove = (ev: PointerEvent) => {
      if (!dragReorderRef.current.active || ev.pointerId !== dragReorderRef.current.pointerId) {
        return;
      }
      if (ev.pointerType !== 'touch') {
        ev.preventDefault();
        applyDragPointerMove(ev.clientY);
      }
    };
    const onWinUp = (ev: PointerEvent) => {
      if (!dragReorderRef.current.active || ev.pointerId !== dragReorderRef.current.pointerId) {
        return;
      }
      rowPointersRef.current.delete(ev.pointerId);
      activeTouchRef.current = null;
      finishDragReorder();
    };
    const onWinCancel = (ev: PointerEvent) => {
      if (!dragReorderRef.current.active || ev.pointerId !== dragReorderRef.current.pointerId) {
        return;
      }
      // On Android WebView/Chrome, spurious pointercancel fires during scroll handoff
      // even though the finger is still pressed down. Let touchend/touchcancel finish it.
      if (ev.pointerType === 'touch' && activeTouchRef.current !== null) {
        return;
      }
      rowPointersRef.current.delete(ev.pointerId);
      resetDragState();
    };
    window.addEventListener('pointermove', onWinMove, { passive: false });
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinCancel);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draggingLayerId]);

  const handleRowPointerDown = (
    layerId: string,
    displayIdx: number,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (selectMode) return;
    if ((e.target as HTMLElement).closest('button, input')) return;

    const startClientY = e.clientY;
    rowPointersRef.current.set(e.pointerId, {
      layerId,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
    });

    if (rowPointersRef.current.size === 1 && layers.length >= 2) {
      clearLongPress();
      const pointerId = e.pointerId;
      longPressTimerRef.current = window.setTimeout(() => {
        if (rowPointersRef.current.size !== 1) return;
        const rowEl = rowRefs.current.get(layerId);
        const rect = rowEl?.getBoundingClientRect();
        const rowHeight = rect?.height || 106;
        const grabOffsetY = rect ? Math.max(12, Math.min(rowHeight - 12, startClientY - rect.top)) : rowHeight * 0.5;
        const ghostLeft = rect?.left ?? 0;
        const ghostWidth = rect?.width ?? 280;
        const startScrollTop = listScrollRef.current?.scrollTop ?? 0;
        const revSnapshotLayers = [...layersRef.current].reverse();
        const rowSnapshots: {
          idx: number;
          layer: LayerMeta;
          top: number;
          bottom: number;
          height: number;
        }[] = [];
        for (let i = 0; i < revSnapshotLayers.length; i++) {
          const el = rowRefs.current.get(revSnapshotLayers[i].id);
          if (!el) continue;
          const r = el.getBoundingClientRect();
          rowSnapshots.push({
            idx: i,
            layer: revSnapshotLayers[i],
            top: r.top,
            bottom: r.bottom,
            height: r.height,
          });
        }

        // Lock scrolling synchronously on the DOM node before React re-renders
        // so Android WebView cannot turn the active hold into a scroll gesture.
        if (listScrollRef.current) {
          listScrollRef.current.style.overflowY = 'hidden';
          listScrollRef.current.style.touchAction = 'none';
        }
        setSettingsLayerId(null);
        dragReorderRef.current = {
          active: true,
          pointerId,
          layerId,
          startDisplayIndex: displayIdx,
          insertSlot: displayIdx,
          mode: 'before',
          mergeTargetId: null,
          rowHeight,
          grabOffsetY,
          ghostLeft,
          ghostWidth,
          startScrollTop,
          rowSnapshots,
          justFinished: false,
        };
        setDragRowHeight(rowHeight);
        setDraggingLayerId(layerId);
        setDropDisplayIndex(displayIdx);
        setDropMode('before');
        setMergeTargetId(null);
        setDragInsertSlot(displayIdx);
        setDragGhostRect({
          top: startClientY - grabOffsetY,
          left: ghostLeft,
          width: ghostWidth,
          height: rowHeight,
        });
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(14);
        }
      }, 200);
    } else if (rowPointersRef.current.size === 2 && modeProfile.showLayerTransformAndMerge) {
      clearLongPress();
      const pts = Array.from(rowPointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const idx0 = layers.findIndex((l) => l.id === pts[0].layerId);
      const idx1 = layers.findIndex((l) => l.id === pts[1].layerId);
      if (idx0 >= 0 && idx1 >= 0 && idx0 !== idx1) {
        const minIdx = Math.min(idx0, idx1);
        const maxIdx = Math.max(idx0, idx1);
        const rangeIds = layers.slice(minIdx, maxIdx + 1).map((l) => l.id);
        pinchMergeRef.current = {
          active: rangeIds.length >= 2,
          startDist: dist,
          rangeIds,
          triggered: false,
        };
        setPinchHighlightIds(rangeIds);
      }
    }
  };

  const handleRowPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (selectMode) return;

    if (dragReorderRef.current.active && dragReorderRef.current.pointerId === e.pointerId) {
      e.preventDefault();
      applyDragPointerMove(e.clientY);
      return;
    }

    const tracked = rowPointersRef.current.get(e.pointerId);
    if (!tracked) return;
    tracked.x = e.clientX;
    tracked.y = e.clientY;

    if (Math.hypot(e.clientX - tracked.startX, e.clientY - tracked.startY) > 14) {
      clearLongPress();
    }

    if (
      rowPointersRef.current.size === 2 &&
      pinchMergeRef.current.active &&
      !pinchMergeRef.current.triggered
    ) {
      const pts = Array.from(rowPointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (
        pinchMergeRef.current.startDist - dist > 28 &&
        pinchMergeRef.current.rangeIds.length >= 2
      ) {
        pinchMergeRef.current.triggered = true;
        const count = pinchMergeRef.current.rangeIds.length;
        onMergeLayers(pinchMergeRef.current.rangeIds, `Merged ${count} layers`);
        setPinchHighlightIds([]);
        setSettingsLayerId(null);
        flashHint(`Pinch-merged ${count} layers`, Boolean(onUndo));
      }
    }
  };

  const handleRowPointerUp = (layerId: string, e: React.PointerEvent<HTMLDivElement>) => {
    clearLongPress();
    if (dragReorderRef.current.active && dragReorderRef.current.pointerId === e.pointerId) {
      rowPointersRef.current.delete(e.pointerId);
      finishDragReorder();
      return;
    }

    if (selectMode) return;
    const tracked = rowPointersRef.current.get(e.pointerId);
    rowPointersRef.current.delete(e.pointerId);

    if (rowPointersRef.current.size < 2) {
      pinchMergeRef.current.active = false;
      setPinchHighlightIds([]);
    }
    if (!tracked || pinchMergeRef.current.triggered) return;

    const dx = e.clientX - tracked.startX;
    const dy = e.clientY - tracked.startY;

    if (dx < -44 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      setSwipedRowId(layerId);
      return;
    }

    if (dx > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (swipedRowId === layerId) {
        setSwipedRowId(null);
      } else if (modeProfile.showAlphaLockAndClip) {
        onToggleAlphaLock(layerId);
        flashHint('Toggled Alpha Lock');
      }
    }
  };

  const commitLayerRename = (layer: LayerMeta) => {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== layer.name) {
      onRenameLayer(layer.id, trimmed);
    } else {
      setNameDraft(layer.name);
    }
    setEditingName(false);
    setInlineRenameId(null);
  };

  const activeLayerObj = layers.find((l) => l.id === activeLayerId) ?? null;
  const activeLayerActualIndex = activeLayerObj
    ? layers.findIndex((l) => l.id === activeLayerObj.id)
    : -1;
  const activeLayerGroup =
    modeProfile.showLayerGroups && activeLayerObj?.groupId
      ? layerGroups.find((g) => g.id === activeLayerObj.groupId) ?? null
      : null;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-0 pt-[max(10px,env(safe-area-inset-top,0px))] sm:items-start sm:justify-end sm:pt-[58px] sm:pr-3 sm:pb-3 bg-transparent"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          if (settingsLayer) {
            setSettingsLayerId(null);
          } else {
            onClose();
          }
        }
      }}
    >
      <motion.aside
        {...getPanelMotionProps('right')}
        {...fadeProps}
        role="dialog"
        aria-label={settingsLayer ? `${settingsLayer.name} inspector` : 'Layers'}
        style={phoneSheet.sheetDragStyle}
        className={`${
          phoneSheet.hasCustomHeight
            ? ''
            : phoneSheet.isExpanded
            ? 'h-[min(84dvh,720px)] max-h-[min(84dvh,720px)]'
            : 'max-h-[min(56dvh,460px)]'
        } sm:h-auto sm:max-h-[min(calc(100dvh-74px),640px)] [@media(max-height:500px)]:max-h-[calc(100dvh-18px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] w-full sm:w-[min(calc(100vw-24px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)),322px)] rounded-t-[24px] rounded-b-none sm:rounded-[22px] pb-[env(safe-area-inset-bottom,0px)] sm:pb-0 bg-white/96 backdrop-blur-md border border-b-0 sm:border-b border-black/12 shadow-[0_-10px_36px_rgba(20,20,24,0.16)] sm:shadow-[0_14px_38px_rgba(20,20,24,0.2)] flex flex-col overflow-hidden ${
          phoneSheet.dragging ? '' : 'transition-[height,max-height] duration-200'
        } ${phoneSheet.peekOpacityClass || fadeClassName}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Tactile mobile drag/resize/peek handle */}
        <PhoneSheetHandle sheet={phoneSheet} bgClassName="bg-white" />

        <AnimatePresence mode="wait" initial={false}>
          {settingsLayer ? (
            /* ─── Inline Slide-In Layer Inspector (Edge-Hugging, Never Blocks Canvas Center) ─── */
            <motion.div
              key={`inspector-${settingsLayer.id}`}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 18 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col flex-1 min-h-0 overflow-hidden"
            >
              {/* Inspector Header: Back to Layers + Tap-to-Rename + Close */}
              <div className="flex items-center justify-between gap-1.5 px-3 py-2.5 bg-white border-b border-black/[0.08] shrink-0">
                <button
                  type="button"
                  onClick={() => setSettingsLayerId(null)}
                  aria-label="Back to layers"
                  className="min-h-[38px] px-2 -ml-1 rounded-xl flex items-center gap-1 text-[12.5px] font-semibold text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-95 transition shrink-0 whitespace-nowrap"
                >
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span>Layers</span>
                </button>

                {editingName ? (
                  <input
                    type="text"
                    autoFocus
                    value={nameDraft}
                    maxLength={32}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={() => commitLayerRename(settingsLayer)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitLayerRename(settingsLayer);
                      else if (e.key === 'Escape') {
                        setNameDraft(settingsLayer.name);
                        setEditingName(false);
                      }
                    }}
                    aria-label="Rename layer"
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#F6F6F8] border border-[#E85D3F] text-[13.5px] font-semibold text-[#141418] focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(settingsLayer.name);
                      setEditingName(true);
                    }}
                    title="Tap to rename layer"
                    aria-label={`Rename ${settingsLayer.name}`}
                    className="flex-1 min-w-0 min-h-[38px] px-1.5 rounded-lg flex items-center justify-center gap-1.5 text-[14px] font-bold tracking-tight text-[#141418] hover:bg-black/[0.05] transition"
                  >
                    <span className="truncate">{settingsLayer.name}</span>
                    <Pencil className="w-3 h-3 text-[#646472] shrink-0" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close layers"
                  className="min-w-[38px] min-h-[38px] -mr-1 rounded-xl flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-95 transition shrink-0"
                >
                  <X className="w-[18px] h-[18px]" />
                </button>
              </div>

              {/* Inspector Scrollable Body */}
              <div
                className="flex-1 overflow-y-auto px-3 py-3 space-y-3"
                style={{ touchAction: 'pan-y' }}
              >
                {/* Live Opacity Slider */}
                <div className="rounded-xl bg-[#F6F6F8] border border-black/[0.08] px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#141418]">Opacity</span>
                    <span className="text-[11.5px] font-mono tabular-nums font-semibold text-[#52525E]">
                      {Math.round(settingsLayer.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settingsLayer.opacity * 100)}
                    onChange={(e) =>
                      onChangeLayerOpacity(settingsLayer.id, Number(e.target.value) / 100, false)
                    }
                    onPointerUp={(e) =>
                      onChangeLayerOpacity(
                        settingsLayer.id,
                        Number((e.target as HTMLInputElement).value) / 100,
                        true
                      )
                    }
                    onTouchEnd={(e) =>
                      onChangeLayerOpacity(
                        settingsLayer.id,
                        Number((e.target as HTMLInputElement).value) / 100,
                        true
                      )
                    }
                    aria-label={`${settingsLayer.name} opacity`}
                    className="w-full studio-slider h-5"
                  />
                </div>

                {/* Blend Modes Grid (all modes immediately accessible, zero nested accordion) */}
                {!cleanMode && modeProfile.showBlendModes && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[11.5px] font-semibold text-[#52525E]">Blend Mode</span>
                      <span className="text-[11px] font-medium text-[#646472]">
                        {BLEND_MODE_LABELS[settingsLayer.blendMode]}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {ALL_BLEND_MODES.map((mode) => {
                        const isModeActive = settingsLayer.blendMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => onChangeBlendMode(settingsLayer.id, mode)}
                            aria-pressed={isModeActive}
                            className={`min-h-[36px] px-2.5 rounded-xl text-[12px] font-medium text-left flex items-center justify-between transition active:scale-[0.98] whitespace-nowrap ${
                              isModeActive
                                ? mode === 'source-over'
                                  ? 'bg-[#141418] text-white'
                                  : 'bg-[#E85D3F] text-white'
                                : 'bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[#141418]'
                            }`}
                          >
                            <span className="truncate">{BLEND_MODE_LABELS[mode]}</span>
                            {isModeActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Masks & Group Controls */}
                {!cleanMode && (modeProfile.showAlphaLockAndClip || modeProfile.showLayerGroups) && (
                  <div className="space-y-1.5">
                    <span className="block px-0.5 text-[11.5px] font-semibold text-[#52525E]">
                      Masks &amp; Groups
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {modeProfile.showAlphaLockAndClip && settingsLayer.kind !== 'adjustment' && (
                        <button
                          type="button"
                          onClick={() => onToggleAlphaLock(settingsLayer.id)}
                          aria-pressed={settingsLayer.alphaLock}
                          className={`min-h-[40px] px-2.5 rounded-xl border text-[12px] font-semibold flex items-center justify-between gap-1.5 transition active:scale-[0.98] ${
                            settingsLayer.alphaLock
                              ? 'bg-[#E85D3F]/14 border-[#E85D3F]/55 text-[#141418]'
                              : 'bg-[#F6F6F8] hover:bg-[#ECECF2] border-black/[0.08] text-[#141418]'
                          }`}
                        >
                          <span className="truncate">Alpha Lock</span>
                          <AlphaLockGridIcon locked={settingsLayer.alphaLock} />
                        </button>
                      )}

                      {modeProfile.showAlphaLockAndClip && settingsLayer.kind !== 'vector' && (
                        <button
                          type="button"
                          disabled={settingsActualIndex <= 0}
                          onClick={() => onToggleClippingMask(settingsLayer.id)}
                          aria-pressed={Boolean(settingsLayer.clipped && settingsActualIndex > 0)}
                          className={`min-h-[40px] px-2.5 rounded-xl border text-[12px] font-semibold flex items-center justify-between gap-1.5 transition active:scale-[0.98] disabled:opacity-35 ${
                            settingsLayer.clipped && settingsActualIndex > 0
                              ? 'bg-[#E85D3F]/14 border-[#E85D3F]/55 text-[#141418]'
                              : 'bg-[#F6F6F8] hover:bg-[#ECECF2] border-black/[0.08] text-[#141418]'
                          }`}
                        >
                          <span className="truncate">Clip Mask</span>
                          <CornerDownRight
                            className={`w-4 h-4 rotate-90 shrink-0 ${
                              settingsLayer.clipped && settingsActualIndex > 0
                                ? 'text-[#E85D3F]'
                                : 'text-[#52525E]'
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    {modeProfile.showLayerGroups && (
                      <div className="flex items-center gap-1.5">
                        {settingsLayer.groupId ? (
                          <button
                            type="button"
                            onClick={() => onAssignLayerGroup(settingsLayer.id, null)}
                            className="w-full min-h-[38px] px-3 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[12px] font-medium text-[#141418] flex items-center justify-between transition"
                          >
                            <span className="flex items-center gap-2">
                              <Ungroup className="w-3.5 h-3.5 text-[#E85D3F]" />
                              <span>Remove from Group</span>
                            </span>
                            <span className="text-[11px] text-[#646472] truncate max-w-[96px]">
                              {layerGroups.find((g) => g.id === settingsLayer.groupId)?.name ?? 'Group'}
                            </span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onCreateGroupFromLayer(settingsLayer.id);
                                setSettingsLayerId(null);
                              }}
                              className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                            >
                              <FolderPlus className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                              <span>New Group</span>
                            </button>
                            {layerGroups.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onAssignLayerGroup(
                                    settingsLayer.id,
                                    layerGroups[layerGroups.length - 1].id
                                  );
                                  setSettingsLayerId(null);
                                }}
                                className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition truncate"
                              >
                                <Folder className="w-3.5 h-3.5 text-[#52525E] shrink-0" />
                                <span className="truncate">
                                  Join {layerGroups[layerGroups.length - 1].name}
                                </span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Specialized Layer Tools (GPU Adjustment / Vector Ink / Layer Effects) */}
                {settingsLayer.kind === 'adjustment' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const id = settingsLayer.id;
                      setSettingsLayerId(null);
                      onEditAdjustmentLayer(id);
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-[12.5px] font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98]"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    <span>Edit Live GPU Adjustment</span>
                  </button>
                ) : settingsLayer.kind === 'vector' ? (
                  <div className="rounded-xl bg-[#F6F6F8] border border-black/[0.08] p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11.5px] text-[#646472]">
                      <span className="font-semibold text-[#141418]">Vector Ink Tools</span>
                      <span className="font-mono tabular-nums">
                        {(settingsLayer.vectorStrokes ?? []).length} strokes
                      </span>
                    </div>
                    {modeProfile.showAdvancedVectorActions && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={(settingsLayer.vectorStrokes ?? []).length === 0}
                          onClick={() => onScaleVectorStrokeWidth(settingsLayer.id, 0.85)}
                          className="min-h-[36px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-[11.5px] font-medium text-[#141418] transition whitespace-nowrap"
                        >
                          Thinner -15%
                        </button>
                        <button
                          type="button"
                          disabled={(settingsLayer.vectorStrokes ?? []).length === 0}
                          onClick={() => onScaleVectorStrokeWidth(settingsLayer.id, 1.15)}
                          className="min-h-[36px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-[11.5px] font-medium text-[#141418] transition whitespace-nowrap"
                        >
                          Thicker +15%
                        </button>
                        <button
                          type="button"
                          disabled={(settingsLayer.vectorStrokes ?? []).length === 0}
                          onClick={() => onRecolorVectorLayer(settingsLayer.id, activeColor)}
                          className="min-h-[36px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-[11.5px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-black/25 shrink-0"
                            style={{ backgroundColor: activeColor }}
                          />
                          <span>Recolor Ink</span>
                        </button>
                        <button
                          type="button"
                          disabled={(settingsLayer.vectorStrokes ?? []).length === 0}
                          onClick={() => {
                            const id = settingsLayer.id;
                            setSettingsLayerId(null);
                            onExportVectorSvg(id);
                          }}
                          className="min-h-[36px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-[11.5px] font-medium text-[#141418] transition whitespace-nowrap"
                        >
                          Export SVG
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const id = settingsLayer.id;
                        setSettingsLayerId(null);
                        onRasterizeVectorLayer(id);
                      }}
                      className="w-full min-h-[36px] px-3 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[11.5px] font-medium text-[#141418] transition"
                    >
                      Rasterize to Paint Layer
                    </button>
                  </div>
                ) : modeProfile.showLayerEffects ? (
                  <button
                    type="button"
                    onClick={() => {
                      const id = settingsLayer.id;
                      setSettingsLayerId(null);
                      onOpenEffects(id);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[12.5px] font-semibold text-[#141418] flex items-center justify-between transition active:scale-[0.98]"
                  >
                    <span>Layer Effects</span>
                    <Wand2 className="w-4 h-4 text-[#E85D3F]" />
                  </button>
                ) : null}

                {/* Layer Actions Grid */}
                <div className="space-y-1.5">
                  <span className="block px-0.5 text-[11.5px] font-semibold text-[#52525E]">
                    Actions
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {!cleanMode && modeProfile.showLayerTransformAndMerge && (
                      <button
                        type="button"
                        onClick={() => {
                          const id = settingsLayer.id;
                          setSettingsLayerId(null);
                          onTransformLayer(id);
                        }}
                        className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                      >
                        <Move className="w-3.5 h-3.5 text-[#52525E]" />
                        <span>Transform</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={
                        settingsLayer.kind === 'adjustment'
                          ? layers.length >= MAX_TOTAL_LAYERS
                          : countRasterLayers(layers) >= maxRasterLayers ||
                            layers.length >= MAX_TOTAL_LAYERS
                      }
                      onClick={() => {
                        onDuplicateLayer(settingsLayer.id);
                        setSettingsLayerId(null);
                      }}
                      className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] disabled:opacity-35 text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5 text-[#52525E]" />
                      <span>Duplicate</span>
                    </button>

                    {!cleanMode && modeProfile.showLayerTransformAndMerge && (
                      <>
                        <button
                          type="button"
                          onClick={() => onFlipLayer(settingsLayer.id, 'horizontal')}
                          className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                        >
                          <FlipHorizontalIcon />
                          <span>Flip H</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onFlipLayer(settingsLayer.id, 'vertical')}
                          className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                        >
                          <FlipVerticalIcon />
                          <span>Flip V</span>
                        </button>
                      </>
                    )}

                    {!cleanMode && modeProfile.showLayerTransformAndMerge && (
                      <button
                        type="button"
                        disabled={settingsActualIndex <= 0}
                        onClick={() => {
                          onMergeDownLayer(settingsLayer.id);
                          setSettingsLayerId(null);
                        }}
                        className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] disabled:opacity-35 text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                      >
                        <Merge className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Merge Down</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onClearLayer(settingsLayer.id);
                        setSettingsLayerId(null);
                        flashHint('Layer cleared', Boolean(onUndo));
                      }}
                      className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                    >
                      <Eraser className="w-3.5 h-3.5 text-[#52525E]" />
                      <span>Clear</span>
                    </button>

                    {layers.length >= 2 && (
                      <>
                        {!cleanMode && modeProfile.showLayerTransformAndMerge && (
                          <>
                            <button
                              type="button"
                              onClick={() => enterSelectMode(settingsLayer.id)}
                              className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                            >
                              <CheckSquare className="w-3.5 h-3.5 text-[#52525E]" />
                              <span>Merge Multi</span>
                            </button>
                            <button
                              type="button"
                              disabled={visibleLayersCount < 2}
                              onClick={() => {
                                onMergeVisibleLayers();
                                setSettingsLayerId(null);
                              }}
                              className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] disabled:opacity-35 text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                            >
                              <Layers className="w-3.5 h-3.5 text-[#52525E]" />
                              <span>Merge Vis</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          disabled={settingsActualIndex >= layers.length - 1}
                          onClick={() =>
                            onReorderLayer(settingsActualIndex, settingsActualIndex + 1)
                          }
                          className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] disabled:opacity-30 text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                          <span>Move Up</span>
                        </button>
                        <button
                          type="button"
                          disabled={settingsActualIndex <= 0}
                          onClick={() =>
                            onReorderLayer(settingsActualIndex, settingsActualIndex - 1)
                          }
                          className="min-h-[38px] px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/[0.08] disabled:opacity-30 text-[12px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                          <span>Move Down</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Delete Layer */}
                <button
                  type="button"
                  disabled={layers.length <= 1}
                  onClick={() => {
                    onDeleteLayer(settingsLayer.id);
                    setSettingsLayerId(null);
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#FEE2E2]/80 hover:bg-[#E85D3F]/20 disabled:opacity-35 text-[#B91C1C] text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Layer</span>
                </button>
              </div>
            </motion.div>
          ) : (
            /* ─── Primary Edge-Hugging Layer Stack View ─── */
            <motion.div
              key="layers-stack-view"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col flex-1 min-h-0 overflow-hidden"
            >
              {/* Compact Header: ? + Layers count on left, Multi-Select + Effects + Close on right */}
              <div className="flex items-center justify-between px-3.5 pt-1 sm:pt-3 pb-2 bg-white shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  {!cleanMode && (
                    <button
                      type="button"
                      onClick={() => setHelpOpen((prev) => !prev)}
                      aria-label="Layer help and gestures"
                      aria-expanded={helpOpen}
                      className={`min-w-[36px] min-h-[36px] -ml-1 rounded-xl flex items-center justify-center transition hover:bg-black/[0.06] active:scale-95 ${
                        helpOpen ? 'bg-black/[0.06]' : ''
                      }`}
                    >
                      <HelpQuestionIcon active={helpOpen} />
                    </button>
                  )}
                  <h2 className="text-[16px] sm:text-[17px] font-bold tracking-tight text-[#141418]">
                    Layers
                  </h2>
                  <span className="text-[11px] font-mono tabular-nums text-[#7C7C8C]">
                    {countRasterLayers(layers)}/{maxRasterLayers}
                  </span>
                </div>

                <div className="flex items-center gap-0.5">
                  {!cleanMode &&
                    modeProfile.showLayerTransformAndMerge &&
                    layers.length >= 2 &&
                    !selectMode && (
                      <button
                        type="button"
                        onClick={() => enterSelectMode(activeLayerId)}
                        aria-label="Select multiple layers to merge"
                        title="Select multiple layers to merge"
                        className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-95 transition"
                      >
                        <CheckSquare className="w-[17px] h-[17px]" />
                      </button>
                    )}
                  {modeProfile.showLayerEffects && (
                    <button
                      type="button"
                      onClick={() => onOpenEffects(activeLayerId)}
                      aria-label="Open Layer Effects"
                      title="Layer Effects"
                      className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[#E85D3F] hover:bg-black/[0.06] active:scale-95 transition"
                    >
                      <Wand2 className="w-[17px] h-[17px]" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close layers"
                    className="min-w-[36px] min-h-[36px] -mr-1 rounded-xl flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-95 transition"
                  >
                    <X className="w-[18px] h-[18px]" />
                  </button>
                </div>
              </div>

              {/* Inline Active-Layer Opacity, Blending & Masks Control Dock (Zero Modal Bounce!) */}
              {!selectMode && activeLayerObj && (
                <div className="px-3 py-2 bg-[#F8F8FA] border-t border-black/[0.08] space-y-2 shrink-0">
                  {/* Live Opacity Scrubber Row */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSettingsLayerId(activeLayerObj.id)}
                      title="Open full layer inspector"
                      aria-label={`Open inspector for ${activeLayerObj.name}`}
                      className="shrink-0 flex items-center gap-1.5 rounded-lg px-1 py-0.5 hover:bg-black/[0.05] transition"
                    >
                      <OpacityBlendIcon
                        active={false}
                        modified={
                          Math.round(activeLayerObj.opacity * 100) < 100 ||
                          activeLayerObj.blendMode !== 'source-over'
                        }
                      />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(activeLayerObj.opacity * 100)}
                      onChange={(e) =>
                        onChangeLayerOpacity(activeLayerObj.id, Number(e.target.value) / 100, false)
                      }
                      onPointerUp={(e) =>
                        onChangeLayerOpacity(
                          activeLayerObj.id,
                          Number((e.target as HTMLInputElement).value) / 100,
                          true
                        )
                      }
                      onTouchEnd={(e) =>
                        onChangeLayerOpacity(
                          activeLayerObj.id,
                          Number((e.target as HTMLInputElement).value) / 100,
                          true
                        )
                      }
                      aria-label={`${activeLayerObj.name} opacity`}
                      className="flex-1 min-w-0 studio-slider h-5"
                    />
                    <span className="w-[34px] text-right text-[11px] font-mono tabular-nums font-semibold text-[#52525E] shrink-0">
                      {Math.round(activeLayerObj.opacity * 100)}%
                    </span>
                  </div>

                  {/* 1-Tap Scrollable Blend Mode Bar */}
                  {!cleanMode && modeProfile.showBlendModes && (
                    <div
                      role="group"
                      aria-label="Active layer blend mode"
                      className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5"
                    >
                      {ALL_BLEND_MODES.map((mode) => {
                        const isCurrent = activeLayerObj.blendMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => onChangeBlendMode(activeLayerObj.id, mode)}
                            aria-pressed={isCurrent}
                            className={`h-[26px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition active:scale-95 ${
                              isCurrent
                                ? mode === 'source-over'
                                  ? 'bg-[#141418] text-white'
                                  : 'bg-[#E85D3F] text-white'
                                : 'bg-white border border-black/10 text-[#52525E] hover:text-[#141418] hover:bg-black/[0.04]'
                            }`}
                          >
                            {BLEND_MODE_LABELS[mode]}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 1-Tap Masks & Quick Actions Strip */}
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    {activeLayerObj.kind === 'adjustment' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditAdjustmentLayer(activeLayerObj.id)}
                          className="h-[28px] px-2.5 rounded-lg bg-[#E85D3F] text-white text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95"
                        >
                          <SlidersHorizontal className="w-3 h-3 shrink-0" />
                          <span>Edit Shader</span>
                        </button>
                        {activeLayerActualIndex > 0 && modeProfile.showAlphaLockAndClip && (
                          <button
                            type="button"
                            onClick={() => onToggleClippingMask(activeLayerObj.id)}
                            aria-pressed={Boolean(activeLayerObj.clipped)}
                            className={`h-[28px] px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 ${
                              activeLayerObj.clipped
                                ? 'bg-[#E85D3F] text-white'
                                : 'bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04]'
                            }`}
                          >
                            <CornerDownRight className="w-3 h-3 shrink-0" />
                            <span>Clip</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {modeProfile.showAlphaLockAndClip && (
                          <button
                            type="button"
                            onClick={() => onToggleAlphaLock(activeLayerObj.id)}
                            aria-pressed={activeLayerObj.alphaLock}
                            className={`h-[28px] px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 ${
                              activeLayerObj.alphaLock
                                ? 'bg-[#E85D3F] text-white'
                                : 'bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04]'
                            }`}
                          >
                            <span>Alpha Lock</span>
                          </button>
                        )}
                        {modeProfile.showAlphaLockAndClip &&
                          activeLayerObj.kind !== 'vector' &&
                          activeLayerActualIndex > 0 && (
                            <button
                              type="button"
                              onClick={() => onToggleClippingMask(activeLayerObj.id)}
                              aria-pressed={Boolean(activeLayerObj.clipped)}
                              className={`h-[28px] px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 ${
                                activeLayerObj.clipped
                                  ? 'bg-[#E85D3F] text-white'
                                  : 'bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04]'
                              }`}
                            >
                              <CornerDownRight className="w-3 h-3 shrink-0" />
                              <span>Clip</span>
                            </button>
                          )}
                        {activeLayerGroup && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!activeLayerGroup.maskEnabled) {
                                onToggleGroupMask(activeLayerGroup.id);
                              } else {
                                onEditGroupMask(
                                  editingGroupMaskId === activeLayerGroup.id
                                    ? null
                                    : activeLayerGroup.id
                                );
                              }
                            }}
                            className={`h-[28px] px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 ${
                              editingGroupMaskId === activeLayerGroup.id
                                ? 'bg-[#E85D3F] text-white'
                                : activeLayerGroup.maskEnabled
                                ? 'bg-[#E85D3F]/14 border border-[#E85D3F]/50 text-[#141418]'
                                : 'bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04]'
                            }`}
                          >
                            <Pencil className="w-3 h-3 shrink-0" />
                            <span>
                              {!activeLayerGroup.maskEnabled
                                ? '+ Mask'
                                : editingGroupMaskId === activeLayerGroup.id
                                ? 'Editing Mask'
                                : 'Paint Mask'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDuplicateLayer(activeLayerObj.id)}
                          disabled={
                            countRasterLayers(layers) >= maxRasterLayers ||
                            layers.length >= MAX_TOTAL_LAYERS
                          }
                          className="h-[28px] px-2.5 rounded-lg bg-white border border-black/10 hover:bg-black/[0.04] disabled:opacity-35 text-[11px] font-medium text-[#141418] flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95"
                        >
                          <Copy className="w-3 h-3 shrink-0 text-[#52525E]" />
                          <span>Duplicate</span>
                        </button>
                        {activeLayerActualIndex > 0 && modeProfile.showLayerTransformAndMerge && (
                          <button
                            type="button"
                            onClick={() => onMergeDownLayer(activeLayerObj.id)}
                            className="h-[28px] px-2.5 rounded-lg bg-white border border-black/10 hover:bg-black/[0.04] text-[11px] font-medium text-[#141418] flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95"
                          >
                            <Merge className="w-3 h-3 shrink-0 text-[#52525E]" />
                            <span>Merge</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onClearLayer(activeLayerObj.id);
                            flashHint('Layer cleared', Boolean(onUndo));
                          }}
                          className="h-[28px] px-2.5 rounded-lg bg-white border border-black/10 hover:bg-black/[0.04] text-[11px] font-medium text-[#141418] flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95"
                        >
                          <Eraser className="w-3 h-3 shrink-0 text-[#E85D3F]" />
                          <span>Clear</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Optional Collapsible Help Guide */}
              {!cleanMode && helpOpen && (
                <div className="px-3.5 py-2.5 bg-[#F6F7F9] border-t border-black/[0.08] text-xs text-[#52525E] space-y-1.5 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#141418]">Tablet Layer Gestures</span>
                    <span className="font-mono tabular-nums text-[11px] text-[#646472]">
                      {countRasterLayers(layers)}/{maxRasterLayers} paint · {layers.length} total
                    </span>
                  </div>
                  <p className="leading-relaxed text-[11px] text-[#646472]">
                    Scrub opacity &amp; tap blend modes right at the top. Hold the eye for Solo
                    mode, double-tap a name to rename, swipe right for Alpha Lock, swipe left for
                    Duplicate/Delete, hold &amp; drag to reorder or merge, or pinch two layers to
                    merge.
                  </p>
                </div>
              )}

              {/* Multi-Select Merge Bar */}
              {selectMode && (
                <div className="px-3.5 py-2.5 bg-[#E85D3F]/10 border-t border-b border-[#E85D3F]/30 space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#141418]">
                      Select layers to merge ({selectedIds.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIds(
                          selectedIds.length === layers.length ? [] : layers.map((l) => l.id)
                        )
                      }
                      className="text-xs font-medium text-[#C84023] hover:underline whitespace-nowrap"
                    >
                      {selectedIds.length === layers.length ? 'Clear' : 'Select All'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleMergeSelected}
                      disabled={selectedIds.length < 2}
                      className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-35 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
                    >
                      <Merge className="w-4 h-4" />
                      <span>Merge Selected ({selectedIds.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={exitSelectMode}
                      className="min-h-[36px] px-3.5 rounded-xl bg-black/[0.06] hover:bg-black/10 text-xs font-medium text-[#141418] whitespace-nowrap transition"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Compact Creation Strip: + Paint (+ Vector · + Adjust · + Group in higher modes) */}
              {!selectMode && (() => {
                const creationCols =
                  1 +
                  (modeProfile.showVectorLayers ? 1 : 0) +
                  (modeProfile.showAdjustmentLayers ? 1 : 0) +
                  (modeProfile.showLayerGroups ? 1 : 0);
                const gridColsClass =
                  creationCols === 4
                    ? 'grid-cols-4'
                    : creationCols === 3
                    ? 'grid-cols-3'
                    : creationCols === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-1';
                return (
                  <div
                    className={`grid ${gridColsClass} divide-x divide-black/[0.08] bg-[#F3F4F6] border-t border-b border-black/10 shrink-0`}
                  >
                    <button
                      type="button"
                      onClick={onAddLayer}
                      disabled={
                        countRasterLayers(layers) >= maxRasterLayers ||
                        layers.length >= MAX_TOTAL_LAYERS
                      }
                      className="min-h-[38px] px-1.5 hover:bg-black/[0.05] active:bg-black/[0.08] flex items-center justify-center gap-1 text-[11px] font-semibold text-[#141418] transition disabled:opacity-40 whitespace-nowrap"
                      title="Add new raster paint layer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#E85D3F]" strokeWidth={2.2} />
                      <span>{creationCols === 1 ? 'New Layer' : 'Paint'}</span>
                    </button>
                    {modeProfile.showVectorLayers && (
                      <button
                        type="button"
                        onClick={onAddVectorLayer}
                        disabled={
                          countRasterLayers(layers) >= maxRasterLayers ||
                          layers.length >= MAX_TOTAL_LAYERS
                        }
                        className="min-h-[38px] px-1 hover:bg-black/[0.05] active:bg-black/[0.08] flex items-center justify-center gap-1 text-[11px] font-semibold text-[#141418] transition disabled:opacity-40 whitespace-nowrap"
                        title="Add pressure-sensitive Vector Ink layer"
                      >
                        <PenTool className="w-3.5 h-3.5 text-[#E85D3F]" strokeWidth={2} />
                        <span>Vector</span>
                      </button>
                    )}
                    {modeProfile.showAdjustmentLayers && (
                      <button
                        type="button"
                        onClick={() => onAddAdjustmentLayer('curves')}
                        disabled={layers.length >= MAX_TOTAL_LAYERS}
                        className="min-h-[38px] px-1 hover:bg-black/[0.05] active:bg-black/[0.08] flex items-center justify-center gap-1 text-[11px] font-semibold text-[#141418] transition disabled:opacity-40 whitespace-nowrap"
                        title="Add non-destructive GPU Adjustment Layer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[#E85D3F]" strokeWidth={2} />
                        <span>Adjust</span>
                      </button>
                    )}
                    {modeProfile.showLayerGroups && (
                      <button
                        type="button"
                        onClick={() => onCreateGroupFromLayer(activeLayerId)}
                        className="min-h-[38px] px-1 hover:bg-black/[0.05] active:bg-black/[0.08] flex items-center justify-center gap-1 text-[11px] font-semibold text-[#141418] transition whitespace-nowrap"
                        title="Group active layer with True Group Masking"
                      >
                        <FolderPlus className="w-3.5 h-3.5 text-[#E85D3F]" strokeWidth={2} />
                        <span>Group</span>
                      </button>
                    )}
                  </div>
                );
              })()}

              {/* Scrollable Layer Stack */}
              <div
                ref={(el) => {
                  listScrollRef.current = el;
                  if (el !== listScrollEl) setListScrollEl(el);
                }}
                className="flex-1 overflow-y-auto overflow-x-hidden py-1"
                style={{
                  touchAction: draggingLayerId ? 'none' : 'pan-y',
                  overflowY: draggingLayerId ? 'hidden' : 'auto',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                }}
                onPointerMove={handleRowPointerMove}
                onPointerUp={(e) => {
                  if (dragReorderRef.current.active && e.pointerType !== 'touch') {
                    finishDragReorder();
                  }
                }}
                onPointerCancel={(e) => {
                  if (e.pointerType === 'touch' && activeTouchRef.current !== null) {
                    return;
                  }
                  clearLongPress();
                  if (dragReorderRef.current.active) {
                    resetDragState();
                  }
                }}
              >
                {displayLayers.map((layer, displayIdx) => {
                  const actualIndex = layers.length - 1 - displayIdx;
                  const isActive = layer.id === activeLayerId;
                  const isSelected = selectedIds.includes(layer.id);
                  const isPinchTarget = pinchHighlightIds.includes(layer.id);
                  const isDragging = draggingLayerId === layer.id;
                  const isSwipedOpen = swipedRowId === layer.id && !selectMode && !draggingLayerId;
                  const dragStartIdx = dragReorderRef.current.startDisplayIndex;
                  const isMergeTarget =
                    draggingLayerId !== null &&
                    draggingLayerId !== layer.id &&
                    dropMode === 'merge' &&
                    mergeTargetId === layer.id;

                  let rowShiftY = 0;
                  if (
                    draggingLayerId !== null &&
                    dropMode !== 'merge' &&
                    dragInsertSlot !== null &&
                    dragStartIdx >= 0
                  ) {
                    if (isDragging) {
                      rowShiftY = (dragInsertSlot - dragStartIdx) * dragRowHeight;
                    } else if (
                      dragInsertSlot > dragStartIdx &&
                      displayIdx > dragStartIdx &&
                      displayIdx <= dragInsertSlot
                    ) {
                      rowShiftY = -dragRowHeight;
                    } else if (
                      dragInsertSlot < dragStartIdx &&
                      displayIdx >= dragInsertSlot &&
                      displayIdx < dragStartIdx
                    ) {
                      rowShiftY = dragRowHeight;
                    }
                  }

                  const isDropTarget =
                    draggingLayerId !== null &&
                    draggingLayerId !== layer.id &&
                    dropDisplayIndex === displayIdx;
                  const isClipped = Boolean(
                    modeProfile.showAlphaLockAndClip && layer.clipped && actualIndex > 0
                  );
                  const isAdjustment = layer.kind === 'adjustment';
                  const opacityPct = Math.round(layer.opacity * 100);

                  const metaParts: string[] = [];
                  if (isAdjustment) {
                    metaParts.push(ADJUSTMENT_TYPE_LABELS[layer.adjustment?.type ?? 'curves']);
                  } else if (layer.kind === 'vector') {
                    metaParts.push('Vector');
                  }
                  if (layer.blendMode !== 'source-over') {
                    metaParts.push(BLEND_MODE_LABELS[layer.blendMode]);
                  } else if (metaParts.length === 0) {
                    metaParts.push('Normal');
                  }
                  metaParts.push(`${opacityPct}%`);
                  if (layer.alphaLock) metaParts.push('Alpha');
                  if (isClipped) metaParts.push('Clipped');
                  if (soloLayerId === layer.id) metaParts.push('Solo');

                  const groupMeta =
                    modeProfile.showLayerGroups && layer.groupId
                      ? layerGroups.find((g) => g.id === layer.groupId) ?? null
                      : null;
                  const prevGroupId =
                    modeProfile.showLayerGroups && displayIdx > 0
                      ? displayLayers[displayIdx - 1].groupId ?? null
                      : null;
                  const showGroupHeader = Boolean(groupMeta && groupMeta.id !== prevGroupId);
                  const groupLayerCount = groupMeta
                    ? layers.filter((l) => l.groupId === groupMeta.id).length
                    : 0;
                  const isEditingThisGroupMask = Boolean(
                    groupMeta && editingGroupMaskId === groupMeta.id
                  );

                  const groupHeaderEl =
                    showGroupHeader && groupMeta ? (
                      <div
                        key={`group-hdr-${groupMeta.id}-${displayIdx}`}
                        className={`mx-2 mt-1.5 mb-0.5 px-2.5 py-2 rounded-xl border transition-colors ${
                          isEditingThisGroupMask
                            ? 'bg-[#E85D3F]/10 border-[#E85D3F]/45'
                            : 'bg-[#EEF0F4] border-black/[0.08]'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onToggleGroupCollapsed(groupMeta.id)}
                            aria-label={
                              groupMeta.collapsed
                                ? `Expand ${groupMeta.name}`
                                : `Collapse ${groupMeta.name}`
                            }
                            className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform ${
                                groupMeta.collapsed ? '-rotate-90' : ''
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleGroupVisibility(groupMeta.id)}
                            aria-label={
                              groupMeta.visible
                                ? `Hide ${groupMeta.name}`
                                : `Show ${groupMeta.name}`
                            }
                            className={`min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center transition hover:bg-black/[0.06] ${
                              groupMeta.visible ? 'text-[#141418]' : 'text-[#9898A6]'
                            }`}
                          >
                            <EyeIcon visible={groupMeta.visible} />
                          </button>

                          <div
                            className="flex-1 min-w-0 flex items-center gap-1.5 cursor-pointer"
                            onClick={() => onToggleGroupCollapsed(groupMeta.id)}
                          >
                            {groupMeta.collapsed ? (
                              <Folder className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                            ) : (
                              <FolderOpen className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                            )}
                            <span className="text-[12.5px] font-semibold text-[#141418] truncate">
                              {groupMeta.name}
                            </span>
                            <span className="text-[10.5px] font-mono tabular-nums text-[#646472] shrink-0">
                              ({groupLayerCount})
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onUngroup(groupMeta.id)}
                            title="Ungroup layers"
                            aria-label={`Ungroup ${groupMeta.name}`}
                            className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
                          >
                            <Ungroup className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* True Group Mask Action Bar */}
                        <div className="mt-1.5 pl-1 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onToggleGroupMask(groupMeta.id)}
                            className={`min-h-[28px] px-2 rounded-lg text-[11px] font-medium border transition ${
                              groupMeta.maskEnabled
                                ? 'bg-[#E85D3F]/14 border-[#E85D3F]/50 text-[#141418]'
                                : 'bg-white border-black/10 text-[#52525E] hover:bg-[#F3F4F6]'
                            }`}
                          >
                            {groupMeta.maskEnabled ? 'Group Mask On' : '+ Group Mask'}
                          </button>

                          {groupMeta.maskEnabled && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  onEditGroupMask(isEditingThisGroupMask ? null : groupMeta.id)
                                }
                                className={`min-h-[28px] px-2 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 ${
                                  isEditingThisGroupMask
                                    ? 'bg-[#E85D3F] text-white'
                                    : 'bg-white hover:bg-[#F3F4F6] border border-black/10 text-[#141418]'
                                }`}
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{isEditingThisGroupMask ? 'Editing' : 'Paint Mask'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => onInvertGroupMask(groupMeta.id)}
                                title={
                                  groupMeta.maskInverted
                                    ? 'Mask inverted (click to restore)'
                                    : 'Invert group mask'
                                }
                                aria-label={`Invert mask on ${groupMeta.name}`}
                                className={`min-w-[28px] min-h-[28px] rounded-lg flex items-center justify-center border transition ${
                                  groupMeta.maskInverted
                                    ? 'bg-[#E85D3F]/18 border-[#E85D3F]/55 text-[#C84023]'
                                    : 'bg-white border-black/10 text-[#646472] hover:text-[#141418]'
                                }`}
                              >
                                <Contrast className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : null;

                  if (groupMeta?.collapsed) {
                    return groupHeaderEl;
                  }

                  return (
                    <React.Fragment key={layer.id}>
                      {groupHeaderEl}
                      <div
                        ref={(el) => {
                          if (el) rowRefs.current.set(layer.id, el);
                          else rowRefs.current.delete(layer.id);
                        }}
                        style={
                          draggingLayerId !== null
                            ? {
                                transform: `translate3d(0, ${rowShiftY}px, 0)`,
                                transition: 'transform 170ms cubic-bezier(0.22, 1, 0.36, 1)',
                                zIndex: isMergeTarget ? 20 : isDragging ? 0 : 10,
                              }
                            : undefined
                        }
                        className={`relative mx-2 my-0.5 rounded-xl overflow-hidden ${
                          groupMeta ? 'ml-4' : ''
                        } ${
                          isMergeTarget
                            ? 'ring-2 ring-inset ring-[#E85D3F] bg-[#E85D3F]/14'
                            : isDragging
                            ? 'bg-[#E85D3F]/[0.06] ring-1 ring-inset ring-dashed ring-[#E85D3F]/55'
                            : ''
                        }`}
                      >
                        {isMergeTarget && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1 right-2 z-30 px-2 py-0.5 rounded-full bg-[#E85D3F] text-white text-[10px] font-semibold shadow-sm flex items-center gap-1"
                          >
                            <Merge className="w-2.5 h-2.5" />
                            <span>Release to Merge</span>
                          </span>
                        )}

                        {isDropTarget && dropMode === 'before' && dragInsertSlot !== dragStartIdx && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute left-2 right-2 top-0 h-[3px] rounded-full bg-[#E85D3F] z-30"
                          />
                        )}
                        {isDropTarget && dropMode === 'after' && dragInsertSlot !== dragStartIdx && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute left-2 right-2 bottom-0 h-[3px] rounded-full bg-[#E85D3F] z-30"
                          />
                        )}

                        {/* Left-Swipe Quick Action Tray (Duplicate + Delete) */}
                        {isSwipedOpen && (
                          <div
                            className="absolute inset-y-0 right-0 z-10 flex items-center gap-1 pr-1.5"
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={
                                isAdjustment
                                  ? layers.length >= MAX_TOTAL_LAYERS
                                  : countRasterLayers(layers) >= maxRasterLayers ||
                                    layers.length >= MAX_TOTAL_LAYERS
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                setSwipedRowId(null);
                                onDuplicateLayer(layer.id);
                              }}
                              aria-label={`Duplicate ${layer.name}`}
                              className="h-[46px] w-[46px] rounded-xl bg-[#141418] text-white disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold active:scale-95 transition"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </button>
                            <button
                              type="button"
                              disabled={layers.length <= 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSwipedRowId(null);
                                onDeleteLayer(layer.id);
                              }}
                              aria-label={`Delete ${layer.name}`}
                              className="h-[46px] w-[46px] rounded-xl bg-[#E85D3F] text-white disabled:opacity-35 flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold active:scale-95 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}

                        <div
                          onPointerDown={(e) => handleRowPointerDown(layer.id, displayIdx, e)}
                          onPointerUp={(e) => handleRowPointerUp(layer.id, e)}
                          onPointerCancel={(e) => {
                            if (e.pointerType === 'touch' && activeTouchRef.current !== null) {
                              return;
                            }
                            clearLongPress();
                            rowPointersRef.current.delete(e.pointerId);
                            if (rowPointersRef.current.size < 2) setPinchHighlightIds([]);
                          }}
                          onClick={() => {
                            if (dragReorderRef.current.justFinished) return;
                            if (swipedRowId) {
                              setSwipedRowId(null);
                              return;
                            }
                            if (selectMode) {
                              toggleSelectLayerId(layer.id);
                            } else {
                              onSelectLayer(layer.id);
                            }
                          }}
                          style={{
                            transform: isSwipedOpen ? 'translate3d(-102px, 0, 0)' : 'translate3d(0, 0, 0)',
                            transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                          className={`relative z-20 min-h-[68px] px-2 py-2 flex items-center gap-2.5 cursor-pointer select-none rounded-xl border transition-colors ${
                            isDragging
                              ? 'opacity-25 border-transparent bg-white'
                              : isMergeTarget
                              ? 'bg-[#E85D3F]/10 border-transparent'
                              : isPinchTarget
                              ? 'bg-[#E85D3F]/16 border-[#E85D3F]/40'
                              : selectMode && isSelected
                              ? 'bg-[#E85D3F]/12 border-[#E85D3F]/35'
                              : isActive
                              ? 'bg-[#E85D3F]/[0.11] border-[#E85D3F]/35'
                              : 'bg-white border-transparent hover:bg-[#F6F7F9]'
                          }`}
                        >
                          {/* Left Slot: Multi-Select Checkbox OR Visibility Eye (Hold for Solo) */}
                          <div className="w-9 flex items-center justify-center shrink-0">
                            {selectMode ? (
                              <div
                                className={`w-5 h-5 rounded-md border flex items-center justify-center transition ${
                                  isSelected
                                    ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                                    : 'border-black/25 bg-[#F3F4F6]'
                                }`}
                              >
                                {isSelected && <Check className="w-3.5 h-3.5" />}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  eyeSoloTriggeredRef.current = false;
                                  if (eyeSoloTimerRef.current !== null) {
                                    window.clearTimeout(eyeSoloTimerRef.current);
                                  }
                                  eyeSoloTimerRef.current = window.setTimeout(() => {
                                    eyeSoloTimerRef.current = null;
                                    eyeSoloTriggeredRef.current = true;
                                    onToggleSoloLayer(layer.id);
                                  }, 380);
                                }}
                                onPointerUp={() => {
                                  if (eyeSoloTimerRef.current !== null) {
                                    window.clearTimeout(eyeSoloTimerRef.current);
                                    eyeSoloTimerRef.current = null;
                                  }
                                }}
                                onPointerLeave={() => {
                                  if (eyeSoloTimerRef.current !== null) {
                                    window.clearTimeout(eyeSoloTimerRef.current);
                                    eyeSoloTimerRef.current = null;
                                  }
                                }}
                                onPointerCancel={() => {
                                  if (eyeSoloTimerRef.current !== null) {
                                    window.clearTimeout(eyeSoloTimerRef.current);
                                    eyeSoloTimerRef.current = null;
                                  }
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (eyeSoloTriggeredRef.current) {
                                    eyeSoloTriggeredRef.current = false;
                                    return;
                                  }
                                  if (e.altKey) {
                                    onToggleSoloLayer(layer.id);
                                    return;
                                  }
                                  onToggleVisibility(layer.id);
                                }}
                                aria-label={
                                  soloLayerId === layer.id
                                    ? `Solo active on ${layer.name} — hold to exit solo`
                                    : layer.visible
                                    ? `Hide ${layer.name} (hold for Solo Mode)`
                                    : `Show ${layer.name} (hold for Solo Mode)`
                                }
                                title={
                                  soloLayerId === layer.id
                                    ? 'Solo active · hold to restore'
                                    : 'Tap to toggle · hold for Solo'
                                }
                                className={`min-w-[38px] min-h-[40px] rounded-xl flex flex-col items-center justify-center transition hover:bg-black/[0.06] active:scale-95 ${
                                  soloLayerId === layer.id
                                    ? 'text-[#E85D3F] bg-[#E85D3F]/14 ring-1 ring-[#E85D3F]/50'
                                    : layer.visible
                                    ? 'text-[#141418]'
                                    : 'text-[#9898A6]'
                                }`}
                              >
                                <EyeIcon visible={layer.visible} />
                              </button>
                            )}
                          </div>

                          {/* Compact Paper-Backed Thumbnail OR Dark-Safe GPU Shader Badge */}
                          {isAdjustment ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectLayer(layer.id);
                                onEditAdjustmentLayer(layer.id);
                              }}
                              className={`relative w-[48px] h-[48px] rounded-[10px] shrink-0 overflow-hidden border border-[#E85D3F]/45 studio-gpu-thumb flex flex-col items-center justify-center gap-0.5 px-1 transition hover:border-[#E85D3F] active:scale-95 ${
                                layer.visible ? '' : 'opacity-45'
                              }`}
                              title="Edit Live GPU Adjustment"
                            >
                              <SlidersHorizontal className="w-4 h-4 text-[#E85D3F]" />
                              <span className="text-[8.5px] font-mono font-semibold text-[#C84023] leading-none">
                                GPU
                              </span>
                            </button>
                          ) : (
                            <LayerThumb
                              layerId={layer.id}
                              background={background}
                              visible={layer.visible}
                              clipped={isClipped}
                              layerCanvases={layerCanvases}
                              version={thumbnailVersion}
                            />
                          )}

                          {/* Center: Layer Name (double-tap to rename) + Clean Unboxed Metadata */}
                          <div
                            className="flex-1 min-w-0"
                            onDoubleClick={(e) => {
                              if (selectMode) return;
                              e.stopPropagation();
                              setNameDraft(layer.name);
                              setInlineRenameId(layer.id);
                            }}
                          >
                            {inlineRenameId === layer.id ? (
                              <input
                                type="text"
                                autoFocus
                                value={nameDraft}
                                maxLength={32}
                                onClick={(e) => e.stopPropagation()}
                                onPointerDown={(e) => e.stopPropagation()}
                                onChange={(e) => setNameDraft(e.target.value)}
                                onBlur={() => commitLayerRename(layer)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitLayerRename(layer);
                                  else if (e.key === 'Escape') setInlineRenameId(null);
                                }}
                                aria-label="Rename layer"
                                className="w-full h-7 px-2 rounded-lg bg-white border border-[#E85D3F] text-[13px] font-semibold text-[#141418] focus:outline-none"
                              />
                            ) : (
                              <>
                                <div className="text-[13.5px] font-semibold text-[#141418] truncate leading-snug">
                                  {layer.name}
                                </div>
                                <div className="text-[11px] font-mono tabular-nums text-[#646472] truncate mt-0.5">
                                  {metaParts.join(' · ')}
                                </div>
                              </>
                            )}
                          </div>

                          {/* Right Controls: Alpha Lock (or Edit Shader) + Slide-In Inspector Gear */}
                          {!selectMode && (
                            <div className="flex items-center gap-0.5 shrink-0">
                              {isAdjustment ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectLayer(layer.id);
                                    onEditAdjustmentLayer(layer.id);
                                  }}
                                  aria-label={`Edit adjustment shader for ${layer.name}`}
                                  title="Edit live GPU shader"
                                  className="min-w-[36px] min-h-[40px] rounded-xl flex items-center justify-center text-[#E85D3F] bg-[#E85D3F]/14 hover:bg-[#E85D3F]/24 active:scale-95 transition"
                                >
                                  <SlidersHorizontal className="w-[17px] h-[17px]" />
                                </button>
                              ) : modeProfile.showAlphaLockAndClip ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleAlphaLock(layer.id);
                                  }}
                                  aria-label={
                                    layer.alphaLock
                                      ? `Disable Alpha Lock on ${layer.name}`
                                      : `Enable Alpha Lock on ${layer.name}`
                                  }
                                  aria-pressed={layer.alphaLock}
                                  title={layer.alphaLock ? 'Alpha Lock on' : 'Alpha Lock off'}
                                  className={`min-w-[36px] min-h-[40px] rounded-xl flex items-center justify-center transition hover:bg-black/[0.06] active:scale-95 ${
                                    layer.alphaLock ? 'bg-[#E85D3F]/14' : ''
                                  }`}
                                >
                                  <AlphaLockGridIcon locked={layer.alphaLock} />
                                </button>
                              ) : null}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectLayer(layer.id);
                                  setSettingsLayerId(layer.id);
                                }}
                                aria-label={`Layer inspector for ${layer.name}`}
                                title="Layer inspector"
                                className="min-w-[36px] min-h-[40px] rounded-xl flex items-center justify-center transition hover:bg-black/[0.06] active:scale-95"
                              >
                                <SpokedGearIcon active={false} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}

                {/* Subtle Transient Gesture / Reorder / Undo Merge Bar */}
                {(gestureHint || draggingLayerId) && (
                  <div className="px-3.5 py-2 flex items-center justify-center gap-2 text-xs font-medium text-[#C84023]">
                    <span>
                      {draggingLayerId
                        ? dropMode === 'merge'
                          ? 'Release to merge these layers'
                          : 'Slide above or below to move · Hold over a layer to merge'
                        : gestureHint}
                    </span>
                    {!draggingLayerId && canUndoMerge && onUndo && (
                      <button
                        type="button"
                        onClick={() => {
                          onUndo();
                          setGestureHint(null);
                          setCanUndoMerge(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#141418] hover:bg-[#2a2a34] text-white text-[11px] font-semibold transition active:scale-95"
                      >
                        Undo
                      </button>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.aside>

      {/* Floating Ghost Layer Card Following Pointer During Hold-to-Drag */}
      {draggingLayerId && dragGhostRect && (() => {
        const ghostLayer = layers.find((l) => l.id === draggingLayerId);
        if (!ghostLayer) return null;
        return (
          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              top: dragGhostRect.top,
              left: dragGhostRect.left,
              width: dragGhostRect.width,
              height: dragGhostRect.height,
            }}
            className={`pointer-events-none z-[85] px-3 py-2 flex items-center gap-2.5 rounded-[16px] bg-white/95 border-2 ${
              dropMode === 'merge' ? 'border-[#E85D3F]' : 'border-[#E85D3F]/65'
            } shadow-[0_18px_40px_rgba(20,20,24,0.28)] scale-[1.03] opacity-90`}
          >
            <div className="w-8 flex items-center justify-center shrink-0 text-[#E85D3F]">
              {dropMode === 'merge' ? (
                <Merge className="w-4 h-4" />
              ) : (
                <Move className="w-4 h-4" />
              )}
            </div>
            {ghostLayer.kind === 'adjustment' ? (
              <div className="w-[46px] h-[46px] rounded-[10px] shrink-0 border border-[#E85D3F]/45 studio-gpu-thumb flex flex-col items-center justify-center gap-0.5 px-1">
                <SlidersHorizontal className="w-4 h-4 text-[#E85D3F]" />
                <span className="text-[8.5px] font-mono font-semibold text-[#C84023] leading-none">
                  GPU
                </span>
              </div>
            ) : (
              <LayerThumb
                layerId={ghostLayer.id}
                background={background}
                visible={ghostLayer.visible}
                clipped={false}
                layerCanvases={layerCanvases}
                version={thumbnailVersion}
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold text-[#141418] truncate">
                {ghostLayer.name}
              </div>
              <div className="text-[11px] font-medium text-[#C84023]">
                {dropMode === 'merge' ? 'Drop to merge' : 'Moving layer…'}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Merge Layers Confirmation Modal */}
      <AnimatePresence>
        {pendingMergeConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: BACKDROP_ENTER_TRANSITION }}
            exit={{ opacity: 0, pointerEvents: 'none', transition: BACKDROP_EXIT_TRANSITION }}
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/30"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setPendingMergeConfirm(null);
            }}
          >
            <motion.div
              {...getPanelMotionProps('center')}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="merge-confirm-title"
              aria-describedby="merge-confirm-desc"
              onPointerDown={(e) => e.stopPropagation()}
              className="w-full max-w-[300px] rounded-[22px] bg-white/98 border border-black/12 shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E85D3F]/14 text-[#E85D3F] flex items-center justify-center shrink-0">
                  <Merge className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="merge-confirm-title"
                    className="text-[16px] font-bold text-[#141418] leading-snug"
                  >
                    Merge Layers?
                  </h3>
                  <p
                    id="merge-confirm-desc"
                    className="mt-1 text-[12.5px] leading-relaxed text-[#52525E]"
                  >
                    Merge <span className="font-semibold text-[#141418]">{pendingMergeConfirm.sourceName}</span>{' '}
                    with <span className="font-semibold text-[#141418]">{pendingMergeConfirm.targetName}</span>?
                    You can undo this anytime.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPendingMergeConfirm(null)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[13px] font-semibold text-[#282832] transition active:scale-[0.98]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pending = pendingMergeConfirm;
                    setPendingMergeConfirm(null);
                    onMergeLayers(
                      [pending.targetId, pending.sourceId],
                      `Merged ${pending.sourceName} & ${pending.targetName}`
                    );
                    flashHint('Layers merged', Boolean(onUndo));
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#D84E30] text-white text-[13px] font-semibold shadow-sm transition active:scale-[0.98]"
                >
                  Merge
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AnimatedPopoverBackdrop>
  );
};
