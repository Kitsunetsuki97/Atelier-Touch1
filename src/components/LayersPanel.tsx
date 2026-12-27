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

const EXTRA_BLEND_MODES: BlendMode[] = [
  'multiply',
  'color-burn',
  'screen',
  'overlay',
  'soft-light',
  'color-dodge',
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
  <svg viewBox="0 0 28 28" className="w-[26px] h-[26px]" fill="none" aria-hidden="true">
    <circle cx="11.2" cy="11.8" r="6.2" fill={active ? '#E85D3F' : '#141418'} />
    <circle
      cx="16.8"
      cy="16.2"
      r="6.2"
      fill={active ? '#F29A86' : modified ? '#E85D3F' : '#7C7C8C'}
      fillOpacity={active ? 0.88 : modified ? 0.82 : 0.72}
    />
  </svg>
);

const BlendModeCirclesIcon: React.FC<{ variant: 'opaque' | 'darken' | 'lighten' }> = ({
  variant,
}) => {
  if (variant === 'opaque') {
    return (
      <svg viewBox="0 0 28 28" className="w-[26px] h-[26px] shrink-0" fill="none" aria-hidden="true">
        <circle cx="11.5" cy="11.8" r="6.2" fill="var(--ink)" />
        <circle cx="16.6" cy="16.2" r="6.2" fill="#8C8C9A" />
      </svg>
    );
  }
  if (variant === 'darken') {
    return (
      <svg viewBox="0 0 28 28" className="w-[26px] h-[26px] shrink-0" fill="none" aria-hidden="true">
        <circle cx="11.5" cy="11.8" r="6.2" fill="#9E9EAE" fillOpacity="0.82" />
        <circle cx="16.6" cy="16.2" r="6.2" fill="#727280" fillOpacity="0.82" />
        <path
          d="M15.8 10.6a6.2 6.2 0 0 1-5.6 7.4 6.2 6.2 0 0 1 5.6-7.4Z"
          fill="var(--ink)"
          fillOpacity="0.92"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" className="w-[26px] h-[26px] shrink-0" fill="none" aria-hidden="true">
      <circle cx="11.5" cy="11.8" r="6.2" fill="var(--ink)" />
      <circle cx="16.6" cy="16.2" r="6.2" fill="#B8B8C6" fillOpacity="0.55" />
    </svg>
  );
};

const FlipHorizontalIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-[22px] h-[22px] shrink-0" fill="none" aria-hidden="true">
    <line x1="12" y1="3.5" x2="12" y2="20.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M9 7.2L4.2 12 9 16.8V7.2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M15 7.2l4.8 4.8-4.8 4.8V7.2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

const FlipVerticalIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-[22px] h-[22px] shrink-0" fill="none" aria-hidden="true">
    <line x1="3.5" y1="12" x2="20.5" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M7.2 9L12 4.2 16.8 9H7.2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M7.2 15l4.8 4.8 4.8-4.8H7.2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

const AlphaLockGridIcon: React.FC<{ locked: boolean }> = ({ locked }) => (
  <svg viewBox="0 0 28 28" className="w-[28px] h-[28px]" fill="none" aria-hidden="true">
    <g fill={locked ? '#E85D3F' : '#646472'} fillOpacity={locked ? 0.34 : 0.25}>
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
        stroke="#262630"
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
      fill={locked ? '#E85D3F' : '#262630'}
    />
  </svg>
);

const SpokedGearIcon: React.FC<{ active?: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 26 26"
    className={`w-[24px] h-[24px] transition-colors ${
      active ? 'text-[#E85D3F]' : 'text-[#262630]'
    }`}
    fill="none"
    aria-hidden="true"
  >
    <circle cx="13" cy="13" r="6.8" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="13" cy="13" r="2.2" stroke="currentColor" strokeWidth="1.6" />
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
          <CornerDownRight className="w-4 h-4 rotate-90" strokeWidth={2.2} />
        </span>
      )}
      <div
        className={`relative ${
          clipped ? 'w-[66px] h-[66px]' : 'w-[76px] h-[76px]'
        } rounded-[12px] shrink-0 overflow-hidden shadow-[0_3px_10px_rgba(20,20,24,0.14)] border transition-[border-color,transform] ${
          clipped ? 'border-[#E85D3F]/65' : 'border-black/15'
        } ${isTransparent ? 'studio-checkerboard-sm' : ''} ${
          visible ? 'opacity-100' : 'opacity-40'
        }`}
        style={isTransparent ? undefined : { backgroundColor: background }}
      >
        <canvas
          ref={thumbRef}
          width={152}
          height={152}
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
  const [flipExpanded, setFlipExpanded] = useState(false);
  const [showMoreSettings, setShowMoreSettings] = useState(false);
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
  const [dragRowHeight, setDragRowHeight] = useState<number>(106);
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
    rowHeight: 106,
    grabOffsetY: 53,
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
      setFlipExpanded(false);
      setShowMoreSettings(false);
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
    if (selectMode) {
      setSelectedIds((prev) => prev.filter((id) => valid.has(id)));
      if (layers.length < 2) {
        setSelectMode(false);
        setSelectedIds([]);
      }
    }
  }, [layers, selectMode, settingsLayerId]);

  useEffect(() => {
    if (settingsLayerId) {
      const target = layers.find((l) => l.id === settingsLayerId);
      if (target) setNameDraft(target.name);
      setEditingName(false);
      setFlipExpanded(false);
      setShowMoreSettings(false);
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

    if (dx > 52 && Math.abs(dx) > Math.abs(dy) * 1.4 && modeProfile.showAlphaLockAndClip) {
      onToggleAlphaLock(layerId);
      flashHint('Toggled Alpha Lock');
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
  };

  const activeLayerObj = layers.find((l) => l.id === activeLayerId) ?? null;
  const activeLayerActualIndex = activeLayerObj
    ? layers.findIndex((l) => l.id === activeLayerObj.id)
    : -1;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-0 pt-[max(10px,env(safe-area-inset-top,0px))] sm:items-center sm:justify-end sm:p-4 bg-transparent sm:bg-black/10"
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
      {/* Sketches-Style Floating Layer Settings Card (Opaque, Darken, Lighten, Opacity, Delete, Transform, Duplicate, Flip L/R, Flip U/D) */}
      <AnimatePresence>
        {settingsLayer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: BACKDROP_ENTER_TRANSITION }}
            exit={{ opacity: 0, pointerEvents: 'none', transition: BACKDROP_EXIT_TRANSITION }}
            className="fixed inset-0 z-50 flex items-end justify-center p-3 pb-[max(12px,env(safe-area-inset-bottom,0px))] sm:items-center sm:p-4 bg-transparent sm:bg-black/20"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setSettingsLayerId(null);
            }}
          >
            <motion.div
              {...getPanelMotionProps('center')}
              {...fadeProps}
              role="dialog"
              aria-label={`${settingsLayer.name} settings`}
              onPointerDown={(e) => e.stopPropagation()}
              className={`w-full max-w-[300px] sm:max-w-[280px] max-h-[52dvh] sm:max-h-[68dvh] rounded-[22px] bg-white/98 border border-black/12 shadow-[0_16px_48px_rgba(20,20,24,0.2)] flex flex-col overflow-hidden ${fadeClassName}`}
            >
            {/* Card Header: Layer Name (tap to rename) + Close X */}
            <div className="flex items-center justify-between gap-2 px-5 py-3.5 bg-[#F6F7F9] border-b border-black/[0.08] shrink-0">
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
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-white border border-[#E85D3F] text-[15px] font-bold text-[#141418] focus:outline-none"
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
                  className="flex-1 min-w-0 min-h-[44px] flex items-center gap-2 text-left text-[17px] font-bold tracking-tight text-[#141418] hover:text-[#E85D3F] transition"
                >
                  <span className="truncate">{settingsLayer.name}</span>
                  <Pencil className="w-3.5 h-3.5 text-[#646472] shrink-0" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setSettingsLayerId(null)}
                aria-label="Close layer settings"
                className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-95 transition shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Clean Divider-Separated Rows (Exact Sketches Layer Settings Layout) */}
            <div className="overflow-y-auto divide-y divide-black/[0.08]" style={{ touchAction: 'pan-y' }}>
              {/* 1. Opaque (source-over) — hidden in Clean Mode where blend modes are simplified */}
              {!cleanMode && (
                <button
                  type="button"
                  onClick={() => onChangeBlendMode(settingsLayer.id, 'source-over')}
                  aria-pressed={settingsLayer.blendMode === 'source-over'}
                  className={`relative w-full min-h-[54px] px-5 flex items-center justify-between transition ${
                    settingsLayer.blendMode === 'source-over'
                      ? 'bg-[#E85D3F]/10 text-[#141418]'
                      : 'bg-white text-[#282832] hover:bg-[#F3F4F6]'
                  }`}
                >
                  {settingsLayer.blendMode === 'source-over' && (
                    <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[6px] bg-[#E85D3F]" />
                  )}
                  <span className="text-[15px] font-medium">Opaque</span>
                  <BlendModeCirclesIcon variant="opaque" />
                </button>
              )}

              {!cleanMode && modeProfile.showBlendModes && (
                <>
                  {/* 2. Darken */}
                  <button
                    type="button"
                    onClick={() => onChangeBlendMode(settingsLayer.id, 'darken')}
                    aria-pressed={settingsLayer.blendMode === 'darken'}
                    className={`relative w-full min-h-[54px] px-5 flex items-center justify-between transition ${
                      settingsLayer.blendMode === 'darken'
                        ? 'bg-[#E85D3F]/10 text-[#141418]'
                        : 'bg-white text-[#282832] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    {settingsLayer.blendMode === 'darken' && (
                      <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[6px] bg-[#E85D3F]" />
                    )}
                    <span className="text-[15px] font-medium">Darken</span>
                    <BlendModeCirclesIcon variant="darken" />
                  </button>

                  {/* 3. Lighten */}
                  <button
                    type="button"
                    onClick={() => onChangeBlendMode(settingsLayer.id, 'lighten')}
                    aria-pressed={settingsLayer.blendMode === 'lighten'}
                    className={`relative w-full min-h-[54px] px-5 flex items-center justify-between transition ${
                      settingsLayer.blendMode === 'lighten'
                        ? 'bg-[#E85D3F]/10 text-[#141418]'
                        : 'bg-white text-[#282832] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    {settingsLayer.blendMode === 'lighten' && (
                      <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[6px] bg-[#E85D3F]" />
                    )}
                    <span className="text-[15px] font-medium">Lighten</span>
                    <BlendModeCirclesIcon variant="lighten" />
                  </button>
                </>
              )}

              {/* 4. Opacity Slider Row */}
              <div className="min-h-[56px] px-5 py-2.5 bg-white flex items-center justify-between gap-4">
                <div className="flex flex-col shrink-0">
                  <span className="text-[15px] font-medium text-[#141418] leading-tight">
                    Opacity
                  </span>
                  <span className="text-[10.5px] font-mono tabular-nums text-[#646472]">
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
                  className="flex-1 min-w-0 studio-slider h-6"
                />
              </div>

              {/* 5. Delete */}
              <button
                type="button"
                disabled={layers.length <= 1}
                onClick={() => {
                  onDeleteLayer(settingsLayer.id);
                  setSettingsLayerId(null);
                }}
                className="w-full min-h-[54px] px-5 bg-white hover:bg-[#E85D3F]/10 disabled:opacity-35 text-[#141418] flex items-center justify-between transition active:bg-[#E85D3F]/16"
              >
                <span className="text-[15px] font-medium">Delete</span>
                <Trash2 className="w-[20px] h-[20px] text-[#282832]" strokeWidth={1.65} />
              </button>

              {/* 6. Transform */}
              {!cleanMode && modeProfile.showLayerTransformAndMerge && (
                <button
                  type="button"
                  onClick={() => {
                    const id = settingsLayer.id;
                    setSettingsLayerId(null);
                    onTransformLayer(id);
                  }}
                  className="w-full min-h-[54px] px-5 bg-white hover:bg-[#F3F4F6] text-[#141418] flex items-center justify-between transition active:bg-[#ECEEF2]"
                >
                  <span className="text-[15px] font-medium">Transform</span>
                  <Move className="w-[20px] h-[20px] text-[#282832]" strokeWidth={1.65} />
                </button>
              )}

              {/* 7. Duplicate */}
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
                className="w-full min-h-[54px] px-5 bg-white hover:bg-[#F3F4F6] disabled:opacity-35 text-[#141418] flex items-center justify-between transition active:bg-[#ECEEF2]"
              >
                <span className="text-[15px] font-medium">Duplicate</span>
                <Copy className="w-[20px] h-[20px] text-[#282832]" strokeWidth={1.65} />
              </button>

              {/* 8. Unified Flip Button (expands inline Left/Right & Up/Down) */}
              {!cleanMode && modeProfile.showLayerTransformAndMerge && (
                <div className="bg-white">
                  <button
                    type="button"
                    onClick={() => setFlipExpanded((prev) => !prev)}
                    aria-expanded={flipExpanded}
                    className={`w-full min-h-[54px] px-5 flex items-center justify-between transition ${
                      flipExpanded
                        ? 'bg-[#F3F4F6] text-[#141418]'
                        : 'bg-white hover:bg-[#F3F4F6] text-[#141418]'
                    }`}
                  >
                    <span className="text-[15px] font-medium">Flip</span>
                    <div className="flex items-center gap-1.5 text-[#282832]">
                      <FlipHorizontalIcon />
                      <ChevronDown
                        className={`w-4 h-4 text-[#646472] transition-transform ${
                          flipExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {flipExpanded && (
                    <div className="px-4 pb-3 pt-1.5 bg-[#F6F7F9] grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onFlipLayer(settingsLayer.id, 'horizontal');
                          setFlipExpanded(false);
                          setSettingsLayerId(null);
                        }}
                        className="min-h-[42px] px-2.5 rounded-xl bg-white hover:bg-[#ECEEF2] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 active:scale-95 transition whitespace-nowrap"
                      >
                        <FlipHorizontalIcon />
                        <span>Left / Right</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onFlipLayer(settingsLayer.id, 'vertical');
                          setFlipExpanded(false);
                          setSettingsLayerId(null);
                        }}
                        className="min-h-[42px] px-2.5 rounded-xl bg-white hover:bg-[#ECEEF2] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 active:scale-95 transition whitespace-nowrap"
                      >
                        <FlipVerticalIcon />
                        <span>Up / Down</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 9. Edit GPU Shader (Adjustment), Vector Ink Tools (Vector), OR Layer Effects (Raster) */}
              {settingsLayer.kind === 'adjustment' ? (
                <button
                  type="button"
                  onClick={() => {
                    const id = settingsLayer.id;
                    setSettingsLayerId(null);
                    onEditAdjustmentLayer(id);
                  }}
                  className="w-full min-h-[54px] px-5 bg-white hover:bg-[#F3F4F6] text-[#141418] flex items-center justify-between transition active:bg-[#ECEEF2]"
                >
                  <span className="text-[15px] font-medium">Edit Live Adjustment</span>
                  <SlidersHorizontal className="w-[20px] h-[20px] text-[#E85D3F]" strokeWidth={1.7} />
                </button>
              ) : settingsLayer.kind === 'vector' ? (
                <div className="px-4 py-3 bg-[#F6F7F9] space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#646472]">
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
                        className="min-h-[38px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-xs font-medium text-[#141418] transition whitespace-nowrap"
                      >
                        Thinner -15%
                      </button>
                      <button
                        type="button"
                        disabled={(settingsLayer.vectorStrokes ?? []).length === 0}
                        onClick={() => onScaleVectorStrokeWidth(settingsLayer.id, 1.15)}
                        className="min-h-[38px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-xs font-medium text-[#141418] transition whitespace-nowrap"
                      >
                        Thicker +15%
                      </button>
                      <button
                        type="button"
                        disabled={(settingsLayer.vectorStrokes ?? []).length === 0}
                        onClick={() => onRecolorVectorLayer(settingsLayer.id, activeColor)}
                        className="min-h-[38px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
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
                        className="min-h-[38px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-xs font-medium text-[#141418] transition whitespace-nowrap"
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
                    className="w-full min-h-[38px] px-3 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-xs font-medium text-[#282832] transition"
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
                  className="w-full min-h-[54px] px-5 bg-white hover:bg-[#F3F4F6] text-[#141418] flex items-center justify-between transition active:bg-[#ECEEF2]"
                >
                  <span className="text-[15px] font-medium">Layer Effects</span>
                  <Wand2 className="w-[20px] h-[20px] text-[#E85D3F]" strokeWidth={1.7} />
                </button>
              ) : null}

              {/* In Clean Mode, skip the collapsible extra drawer and only surface Move Up/Down when multiple layers exist */}
              {cleanMode ? (
                layers.length >= 2 && (
                  <div className="px-4 py-3 bg-[#F6F7F9] grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={settingsActualIndex >= layers.length - 1}
                      onClick={() =>
                        onReorderLayer(settingsActualIndex, settingsActualIndex + 1)
                      }
                      className="min-h-[38px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-30 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 whitespace-nowrap"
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
                      className="min-h-[38px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-30 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                      <span>Move Down</span>
                    </button>
                  </div>
                )
              ) : (
              /* Collapsible Extra Controls (Clipping Mask, Merge, Clear, Extra Blend Modes, Reorder) */
              <div className="bg-[#F6F7F9]">
                <button
                  type="button"
                  onClick={() => setShowMoreSettings((prev) => !prev)}
                  aria-expanded={showMoreSettings}
                  className="w-full min-h-[46px] px-5 flex items-center justify-between text-xs font-medium text-[#646472] hover:text-[#141418] transition"
                >
                  <span>More Layer Options</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${showMoreSettings ? 'rotate-180' : ''}`}
                  />
                </button>

                {showMoreSettings && (
                  <div className="px-4 pb-4 pt-1 space-y-2.5">
                    {/* Clipping Mask */}
                    {modeProfile.showAlphaLockAndClip && (
                      <button
                        type="button"
                        disabled={settingsActualIndex <= 0}
                        onClick={() => onToggleClippingMask(settingsLayer.id)}
                        className={`w-full min-h-[38px] px-3 rounded-lg border text-xs font-medium flex items-center justify-between transition disabled:opacity-35 ${
                          settingsLayer.clipped && settingsActualIndex > 0
                            ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                            : 'bg-white hover:bg-[#ECEEF2] border-black/10 text-[#141418]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <CornerDownRight
                            className={`w-3.5 h-3.5 rotate-90 ${
                              settingsLayer.clipped && settingsActualIndex > 0
                                ? 'text-[#E85D3F]'
                                : 'text-[#646472]'
                            }`}
                          />
                          <span>Clipping Mask</span>
                        </span>
                        <span className="text-[11px] font-mono text-[#646472]">
                          {settingsActualIndex <= 0
                            ? 'Base'
                            : settingsLayer.clipped
                            ? 'On'
                            : 'Off'}
                        </span>
                      </button>
                    )}

                    {/* Layer Group Assignment */}
                    {modeProfile.showLayerGroups && (
                      <div className="flex items-center gap-1.5">
                        {settingsLayer.groupId ? (
                          <button
                            type="button"
                            onClick={() => onAssignLayerGroup(settingsLayer.id, null)}
                            className="w-full min-h-[36px] px-3 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-between transition"
                          >
                            <span className="flex items-center gap-2">
                              <Ungroup className="w-3.5 h-3.5 text-[#E85D3F]" />
                              <span>Remove from Group</span>
                            </span>
                            <span className="text-[11px] text-[#646472] truncate max-w-[90px]">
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
                              className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 transition"
                            >
                              <FolderPlus className="w-3.5 h-3.5 text-[#E85D3F]" />
                              <span>New Group</span>
                            </button>
                            {layerGroups.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onAssignLayerGroup(settingsLayer.id, layerGroups[layerGroups.length - 1].id);
                                  setSettingsLayerId(null);
                                }}
                                className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 transition truncate"
                              >
                                <Folder className="w-3.5 h-3.5 text-[#646472]" />
                                <span className="truncate">
                                  Add to {layerGroups[layerGroups.length - 1].name}
                                </span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {/* Extra Blend Modes */}
                    {modeProfile.showBlendModes && (
                      <div className="grid grid-cols-3 gap-1">
                        {EXTRA_BLEND_MODES.map((mode) => {
                          const active = settingsLayer.blendMode === mode;
                          return (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => onChangeBlendMode(settingsLayer.id, mode)}
                              className={`min-h-[32px] px-1.5 rounded-lg text-[11px] font-medium truncate transition ${
                                active
                                  ? 'bg-[#E85D3F] text-white'
                                  : 'bg-white border border-black/10 text-[#52525E] hover:bg-[#ECEEF2]'
                              }`}
                            >
                              {BLEND_MODE_LABELS[mode]}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Merge, Clear & Reorder */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {modeProfile.showLayerTransformAndMerge && (
                        <button
                          type="button"
                          disabled={settingsActualIndex <= 0}
                          onClick={() => {
                            onMergeDownLayer(settingsLayer.id);
                            setSettingsLayerId(null);
                          }}
                          className="min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 whitespace-nowrap"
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
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Eraser className="w-3.5 h-3.5 text-[#646472]" />
                        <span>Clear</span>
                      </button>

                      {layers.length >= 2 && (
                        <>
                          {modeProfile.showLayerTransformAndMerge && (
                            <>
                              <button
                                type="button"
                                onClick={() => enterSelectMode(settingsLayer.id)}
                                className="min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 whitespace-nowrap"
                              >
                                <CheckSquare className="w-3.5 h-3.5 text-[#646472]" />
                                <span>Merge Multi</span>
                              </button>

                              <button
                                type="button"
                                disabled={visibleLayersCount < 2}
                                onClick={() => {
                                  onMergeVisibleLayers();
                                  setSettingsLayerId(null);
                                }}
                                className="min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 whitespace-nowrap"
                              >
                                <Layers className="w-3.5 h-3.5 text-[#646472]" />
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
                            className="min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-30 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 whitespace-nowrap"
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
                            className="min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-30 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                            <span>Move Down</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
              )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.aside
        {...getPanelMotionProps('right')}
        {...fadeProps}
        role="dialog"
        aria-label="Layers"
        style={phoneSheet.sheetDragStyle}
        className={`${
          phoneSheet.hasCustomHeight
            ? ''
            : phoneSheet.isExpanded
            ? 'h-[min(84dvh,720px)] max-h-[min(84dvh,720px)]'
            : 'max-h-[min(50dvh,420px)]'
        } sm:h-auto sm:max-h-[min(var(--studio-panel-max-h,68dvh),540px)] [@media(max-height:500px)]:max-h-[calc(100dvh-18px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] w-full sm:w-[min(calc(100vw-24px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)),var(--studio-panel-max-w,300px))] rounded-t-[26px] rounded-b-none sm:rounded-[22px] pb-[env(safe-area-inset-bottom,0px)] sm:pb-0 bg-white/98 border border-b-0 sm:border-b border-black/12 shadow-[0_-10px_36px_rgba(20,20,24,0.16)] sm:shadow-2xl flex flex-col overflow-hidden ${
          phoneSheet.dragging ? '' : 'transition-[height,max-height] duration-200'
        } ${phoneSheet.peekOpacityClass || fadeClassName}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Tactile mobile drag/resize/peek handle */}
        <PhoneSheetHandle sheet={phoneSheet} bgClassName="bg-white" />

        {/* Compact Header: ? + Layers count on left, Effects + Close on right */}
        <div className="flex items-center justify-between px-3.5 sm:px-5 pt-0.5 sm:pt-4 pb-2 sm:pb-3 bg-white shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            {!cleanMode && (
              <button
                type="button"
                onClick={() => setHelpOpen((prev) => !prev)}
                aria-label="Layer help and gestures"
                aria-expanded={helpOpen}
                className={`min-w-[34px] min-h-[34px] sm:min-w-[44px] sm:min-h-[44px] -ml-1 sm:-ml-2 rounded-xl flex items-center justify-center transition hover:bg-black/[0.06] active:scale-95 ${
                  helpOpen ? 'bg-black/[0.06]' : ''
                }`}
              >
                <HelpQuestionIcon active={helpOpen} />
              </button>
            )}
            <h2 className="text-[16px] sm:text-[21px] font-bold tracking-tight text-[#141418]">
              Layers
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-[#7C7C8C]">
              {countRasterLayers(layers)}/{maxRasterLayers}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {modeProfile.showLayerEffects && (
              <button
                type="button"
                onClick={() => onOpenEffects(activeLayerId)}
                aria-label="Open Layer Effects"
                title="Layer Effects (Invert, Darken, Lighten, Blur, Color Grading)"
                className="min-w-[34px] min-h-[34px] sm:min-w-[44px] sm:min-h-[44px] rounded-xl flex items-center justify-center text-[#E85D3F] hover:bg-black/[0.06] active:scale-95 transition"
              >
                <Wand2 className="w-[18px] h-[18px]" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close layers"
              className="min-w-[34px] min-h-[34px] sm:min-w-[44px] sm:min-h-[44px] -mr-1 sm:-mr-2 rounded-xl flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-95 transition"
            >
              <X className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* 1-Tap Quick-Action Chips for Active Layer (no need to open settings modal) */}
        {!selectMode && activeLayerObj && activeLayerObj.kind !== 'adjustment' && (
          <div className="px-3 py-1.5 bg-[#F8F8FA] border-t border-black/[0.08] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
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
            {activeLayerObj.kind !== 'vector' && activeLayerActualIndex > 0 && (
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
            <button
              type="button"
              onClick={() => onFlipLayer(activeLayerObj.id, 'horizontal')}
              className="h-[28px] px-2.5 rounded-lg bg-white border border-black/10 hover:bg-black/[0.04] text-[11px] font-medium text-[#141418] flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95"
            >
              <span>Flip H</span>
            </button>
            {activeLayerActualIndex > 0 && (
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
          </div>
        )}

        {/* Optional Collapsible Help Guide */}
        {!cleanMode && helpOpen && (
          <div className="px-4 sm:px-5 py-3 bg-[#F6F7F9] border-t border-black/[0.08] text-xs text-[#52525E] space-y-2 shrink-0">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#141418]">Quick Guide</span>
              <span className="font-mono tabular-nums text-[11px] text-[#646472]">
                {countRasterLayers(layers)}/{maxRasterLayers} paint · {layers.length} total
              </span>
            </div>
            <p className="leading-relaxed text-[11.5px] text-[#646472]">
              Tap the eye for Visibility (hold for Solo), overlapping circles or gear for Layer
              Settings (Blend Mode, Opacity, Transform, Duplicate, Flip, Effects, Merge), and lock
              for Alpha Lock. Paper color, texture &amp; guides live in Canvas at the top bar.
            </p>
            <p className="leading-relaxed text-[11.5px] text-[#646472]">
              Gestures: Hold &amp; drag a layer above or below another to reorder · Drop directly onto a
              layer to merge (with confirmation &amp; Undo) · Swipe right for Alpha Lock · Pinch two
              layers to merge.
            </p>
          </div>
        )}

        {/* Multi-Select Merge Bar */}
        {selectMode && (
          <div className="px-4 sm:px-5 py-2.5 bg-[#E85D3F]/10 border-t border-b border-[#E85D3F]/30 space-y-2 shrink-0">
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

        {/* Scrollable Drawer Body */}
        <div
          ref={(el) => {
            listScrollRef.current = el;
            if (el !== listScrollEl) setListScrollEl(el);
          }}
          className="flex-1 overflow-y-auto overflow-x-hidden"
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
                className={`grid ${gridColsClass} divide-x divide-black/[0.08] bg-[#F3F4F6] border-t border-black/10 border-b border-black/10`}
              >
                <button
                  type="button"
                  onClick={onAddLayer}
                  disabled={
                    countRasterLayers(layers) >= maxRasterLayers ||
                    layers.length >= MAX_TOTAL_LAYERS
                  }
                  className={`min-h-[38px] sm:min-h-[48px] px-1.5 hover:bg-black/[0.05] active:bg-black/[0.08] flex ${
                    creationCols === 1 ? 'flex-row gap-2' : 'flex-row sm:flex-col gap-1 sm:gap-0.5'
                  } items-center justify-center text-[11px] font-medium text-[#141418] transition disabled:opacity-40 whitespace-nowrap`}
                  title="Add new raster paint layer"
                >
                  <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#E85D3F]" strokeWidth={2.2} />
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
                    className="min-h-[38px] sm:min-h-[48px] px-1 hover:bg-black/[0.05] active:bg-black/[0.08] flex flex-row sm:flex-col items-center justify-center gap-1 sm:gap-0.5 text-[11px] font-medium text-[#141418] transition disabled:opacity-40 whitespace-nowrap"
                    title="Add pressure-sensitive Vector Ink layer"
                  >
                    <PenTool className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#E85D3F]" strokeWidth={2} />
                    <span>Vector</span>
                  </button>
                )}
                {modeProfile.showAdjustmentLayers && (
                  <button
                    type="button"
                    onClick={() => onAddAdjustmentLayer('curves')}
                    disabled={layers.length >= MAX_TOTAL_LAYERS}
                    className="min-h-[38px] sm:min-h-[48px] px-1 hover:bg-black/[0.05] active:bg-black/[0.08] flex flex-row sm:flex-col items-center justify-center gap-1 sm:gap-0.5 text-[11px] font-medium text-[#141418] transition disabled:opacity-40 whitespace-nowrap"
                    title="Add non-destructive GPU Adjustment Layer (does not count toward paint layer limit)"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#E85D3F]" strokeWidth={2} />
                    <span>Adjust</span>
                  </button>
                )}
                {modeProfile.showLayerGroups && (
                  <button
                    type="button"
                    onClick={() => onCreateGroupFromLayer(activeLayerId)}
                    className="min-h-[38px] sm:min-h-[48px] px-1 hover:bg-black/[0.05] active:bg-black/[0.08] flex flex-row sm:flex-col items-center justify-center gap-1 sm:gap-0.5 text-[11px] font-medium text-[#141418] transition whitespace-nowrap"
                    title="Group active layer with True Group Masking"
                  >
                    <FolderPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#E85D3F]" strokeWidth={2} />
                    <span>Group</span>
                  </button>
                )}
              </div>
            );
          })()}

          {/* Layer Stack Rows (top-to-bottom) with Isolated Group Headers */}
          {displayLayers.map((layer, displayIdx) => {
            const actualIndex = layers.length - 1 - displayIdx;
            const isActive = layer.id === activeLayerId;
            const isSelected = selectedIds.includes(layer.id);
            const isPinchTarget = pinchHighlightIds.includes(layer.id);
            const isDragging = draggingLayerId === layer.id;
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
            const isSettingsOpen = settingsLayerId === layer.id;
            const isAdjustment = layer.kind === 'adjustment';
            const hasCustomOpacityOrBlend =
              Math.round(layer.opacity * 100) < 100 || layer.blendMode !== 'source-over';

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
            const isEditingThisGroupMask = Boolean(groupMeta && editingGroupMaskId === groupMeta.id);

            const groupHeaderEl =
              showGroupHeader && groupMeta ? (
                <div
                  key={`group-hdr-${groupMeta.id}-${displayIdx}`}
                  className={`px-3.5 py-2.5 border-b border-black/10 transition-colors ${
                    isEditingThisGroupMask
                      ? 'bg-[#E85D3F]/10 border-l-2 border-l-[#E85D3F]'
                      : 'bg-[#EEF0F4]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleGroupCollapsed(groupMeta.id)}
                      aria-label={groupMeta.collapsed ? `Expand ${groupMeta.name}` : `Collapse ${groupMeta.name}`}
                      className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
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
                      aria-label={groupMeta.visible ? `Hide ${groupMeta.name}` : `Show ${groupMeta.name}`}
                      className={`min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center transition hover:bg-black/[0.06] ${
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
                        <Folder className="w-4 h-4 text-[#E85D3F] shrink-0" />
                      ) : (
                        <FolderOpen className="w-4 h-4 text-[#E85D3F] shrink-0" />
                      )}
                      <span className="text-[13px] font-semibold text-[#141418] truncate">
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
                      className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
                    >
                      <Ungroup className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* True Group Mask Action Bar */}
                  <div className="mt-2 pl-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleGroupMask(groupMeta.id)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium border transition ${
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
                          className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 ${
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
                          title={groupMeta.maskInverted ? 'Mask inverted (click to restore)' : 'Invert group mask'}
                          aria-label={`Invert mask on ${groupMeta.name}`}
                          className={`min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center border transition ${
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
                  className={`relative border-b border-black/10 ${
                    groupMeta ? 'border-l-[3px] border-l-[#E85D3F]/55' : ''
                  } ${
                    isMergeTarget
                      ? 'ring-2 ring-inset ring-[#E85D3F] bg-[#E85D3F]/14 rounded-xl'
                      : isDragging
                      ? 'bg-[#E85D3F]/[0.06] ring-1 ring-inset ring-dashed ring-[#E85D3F]/55'
                      : ''
                  }`}
                >
                  {isMergeTarget && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1.5 right-2.5 z-30 px-2 py-0.5 rounded-full bg-[#E85D3F] text-white text-[10px] font-semibold shadow-sm flex items-center gap-1"
                    >
                      <Merge className="w-2.5 h-2.5" />
                      <span>Release to Merge</span>
                    </span>
                  )}

                  {isDropTarget && dropMode === 'before' && dragInsertSlot !== dragStartIdx && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 right-3 -top-[2px] h-[3px] rounded-full bg-[#E85D3F] z-30"
                    />
                  )}
                  {isDropTarget && dropMode === 'after' && dragInsertSlot !== dragStartIdx && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 right-3 -bottom-[2px] h-[3px] rounded-full bg-[#E85D3F] z-30"
                    />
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
                      if (selectMode) {
                        toggleSelectLayerId(layer.id);
                      } else {
                        onSelectLayer(layer.id);
                      }
                    }}
                    className={`relative min-h-[106px] ${
                      groupMeta ? 'pl-4 pr-4' : 'px-5'
                    } py-3 flex items-center gap-3.5 cursor-pointer select-none transition-opacity duration-150 ${
                      isDragging
                        ? 'opacity-25'
                        : isMergeTarget
                        ? 'bg-[#E85D3F]/10'
                        : isPinchTarget
                        ? 'bg-[#E85D3F]/16'
                        : selectMode && isSelected
                        ? 'bg-[#E85D3F]/12'
                        : isActive
                        ? 'bg-[#E85D3F]/[0.10]'
                        : 'bg-white hover:bg-[#F6F7F9]'
                    }`}
                  >
                    {/* Active Layer Left Indicator Bar */}
                    {isActive && !selectMode && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-0 bottom-0 w-[6px] bg-[#E85D3F]"
                      />
                    )}

                    {/* Left Slot: Multi-Select Checkbox OR Visibility Eye */}
                    <div className="w-11 flex items-center justify-center shrink-0">
                      {selectMode ? (
                        <div
                          className={`w-6 h-6 rounded-lg border flex items-center justify-center transition ${
                            isSelected
                              ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                              : 'border-black/25 bg-[#F3F4F6]'
                          }`}
                        >
                          {isSelected && <Check className="w-4 h-4" />}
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
                              ? `Solo active on ${layer.name} — hold or Alt+click to exit solo`
                              : layer.visible
                              ? `Hide ${layer.name} (hold for Solo Mode)`
                              : `Show ${layer.name} (hold for Solo Mode)`
                          }
                          title={
                            soloLayerId === layer.id
                              ? 'Solo Mode active — hold or Alt+click to restore all layers'
                              : layer.visible
                              ? 'Tap to hide · Hold (or Alt+click) for Solo Mode'
                              : 'Tap to show · Hold (or Alt+click) for Solo Mode'
                          }
                          className={`relative min-w-[44px] min-h-[44px] rounded-xl flex flex-col items-center justify-center transition hover:bg-black/[0.06] active:scale-95 ${
                            soloLayerId === layer.id
                              ? 'text-[#E85D3F] bg-[#E85D3F]/14 ring-1 ring-[#E85D3F]/55'
                              : layer.visible
                              ? 'text-[#141418]'
                              : 'text-[#9898A6]'
                          }`}
                        >
                          <EyeIcon visible={layer.visible} />
                          {soloLayerId === layer.id && (
                            <span className="text-[7.5px] font-bold tracking-wider uppercase leading-none mt-0.5 text-[#E85D3F]">
                              SOLO
                            </span>
                          )}
                        </button>
                      )}
                    </div>

                    {/* Center-Left: GPU Shader Preview Badge (Adjustment) OR Paper-Backed Thumbnail (Raster) */}
                    {isAdjustment ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectLayer(layer.id);
                          onEditAdjustmentLayer(layer.id);
                        }}
                        className={`relative w-[70px] h-[70px] rounded-[11px] shrink-0 overflow-hidden border border-[#E85D3F]/45 bg-gradient-to-br from-[#F4F0FA] via-[#F7F7FA] to-[#FDF2EE] flex flex-col items-center justify-center gap-1 px-1 transition hover:border-[#E85D3F] active:scale-95 ${
                          layer.visible ? '' : 'opacity-45'
                        }`}
                        title="Edit Live GPU Adjustment"
                      >
                        <SlidersHorizontal className="w-5 h-5 text-[#E85D3F]" />
                        <span className="text-[10px] font-semibold text-[#141418] leading-tight text-center truncate w-full">
                          {ADJUSTMENT_TYPE_LABELS[layer.adjustment?.type ?? 'curves']}
                        </span>
                        <span className="text-[8.5px] font-mono uppercase tracking-wider text-[#C84023] leading-none">
                          GPU FX
                        </span>
                        {isClipped && (
                          <span className="absolute top-1 left-1 w-4 h-4 rounded bg-white/90 text-[#E85D3F] flex items-center justify-center">
                            <CornerDownRight className="w-2.5 h-2.5 rotate-90" />
                          </span>
                        )}
                      </button>
                    ) : (
                      <div className="relative shrink-0">
                        <LayerThumb
                          layerId={layer.id}
                          background={background}
                          visible={layer.visible}
                          clipped={isClipped}
                          layerCanvases={layerCanvases}
                          version={thumbnailVersion}
                        />
                        {layer.kind === 'vector' && (
                          <span
                            title="Pressure-Sensitive Vector Ink Layer"
                            className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-white/95 border border-[#E85D3F]/55 text-[#C84023] flex items-center gap-0.5 text-[8.5px] font-mono font-semibold leading-none"
                          >
                            <PenTool className="w-2.5 h-2.5" />
                            <span>VEC</span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Right Action Icons */}
                    {selectMode ? (
                      <div className="flex-1 min-w-0 pl-1">
                        <div className="text-[15px] font-medium text-[#141418] truncate">
                          {layer.name}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-[#646472] mt-0.5">
                          {BLEND_MODE_LABELS[layer.blendMode]} · {Math.round(layer.opacity * 100)}%
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`flex-1 flex items-center ${
                          modeProfile.showAlphaLockAndClip
                            ? 'justify-around pl-1'
                            : 'justify-end pr-1 gap-1.5'
                        }`}
                      >
                        {/* Blend & Opacity quick button (full mode only; Clean Mode consolidates into single Settings button) */}
                        {modeProfile.showAlphaLockAndClip && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectLayer(layer.id);
                              setSettingsLayerId(layer.id);
                            }}
                            aria-label={`Blend and opacity settings for ${layer.name}`}
                            title={`Opacity ${Math.round(layer.opacity * 100)}% · ${
                              BLEND_MODE_LABELS[layer.blendMode]
                            }`}
                            className={`min-w-[44px] min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition hover:bg-black/[0.06] active:scale-95 ${
                              isSettingsOpen ? 'bg-black/[0.06]' : ''
                            }`}
                          >
                            <OpacityBlendIcon
                              active={isSettingsOpen}
                              modified={hasCustomOpacityOrBlend}
                            />
                            {hasCustomOpacityOrBlend && (
                              <span className="text-[10px] font-mono tabular-nums text-[#646472] leading-none">
                                {Math.round(layer.opacity * 100)}%
                              </span>
                            )}
                          </button>
                        )}

                        {/* Adjustment Edit Shader Button OR Raster Alpha Lock Toggle */}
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
                            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#E85D3F] bg-[#E85D3F]/14 hover:bg-[#E85D3F]/24 active:scale-95 transition"
                          >
                            <SlidersHorizontal className="w-[19px] h-[19px]" />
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
                            className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition hover:bg-black/[0.06] active:scale-95 ${
                              layer.alphaLock ? 'bg-[#E85D3F]/14' : ''
                            }`}
                          >
                            <AlphaLockGridIcon locked={layer.alphaLock} />
                          </button>
                        ) : null}

                        {/* Layer Settings Gear */}
                        {!modeProfile.showAlphaLockAndClip && hasCustomOpacityOrBlend && (
                          <span className="text-[10.5px] font-mono tabular-nums text-[#646472]">
                            {Math.round(layer.opacity * 100)}%
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectLayer(layer.id);
                            setSettingsLayerId(layer.id);
                          }}
                          aria-label={`Layer settings for ${layer.name}`}
                          aria-expanded={isSettingsOpen}
                          title="Layer settings"
                          className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition hover:bg-black/[0.06] active:scale-95 ${
                            isSettingsOpen ? 'bg-black/[0.06]' : ''
                          }`}
                        >
                          <SpokedGearIcon active={isSettingsOpen} />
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
            <div className="px-4 py-2.5 flex items-center justify-center gap-2 text-xs font-medium text-[#C84023]">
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
            className={`pointer-events-none z-[85] px-5 py-3 flex items-center gap-3.5 rounded-[18px] bg-white/95 border-2 ${
              dropMode === 'merge' ? 'border-[#E85D3F]' : 'border-[#E85D3F]/65'
            } shadow-[0_18px_40px_rgba(20,20,24,0.28)] scale-[1.03] opacity-85`}
          >
            <div className="w-11 flex items-center justify-center shrink-0 text-[#E85D3F]">
              {dropMode === 'merge' ? (
                <Merge className="w-5 h-5" />
              ) : (
                <Move className="w-5 h-5" />
              )}
            </div>
            {ghostLayer.kind === 'adjustment' ? (
              <div className="w-[70px] h-[70px] rounded-[11px] shrink-0 border border-[#E85D3F]/45 bg-[#F4F0FA] flex flex-col items-center justify-center gap-0.5 px-1">
                <SlidersHorizontal className="w-5 h-5 text-[#E85D3F]" />
                <span className="text-[9.5px] font-semibold text-[#141418] truncate w-full text-center">
                  {ADJUSTMENT_TYPE_LABELS[ghostLayer.adjustment?.type ?? 'curves']}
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
              <div className="text-[14px] font-semibold text-[#141418] truncate">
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
