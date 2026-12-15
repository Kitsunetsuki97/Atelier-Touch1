import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AnimatedPopoverBackdrop,
  BACKDROP_ENTER_TRANSITION,
  BACKDROP_EXIT_TRANSITION,
  getPanelMotionProps,
} from './PanelMotion';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  Compass,
  Contrast,
  Copy,
  CornerDownRight,
  Eraser,
  Folder,
  FolderOpen,
  FolderPlus,
  Grid3X3,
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
  CANVAS_BG_PRESETS,
  CanvasBgMode,
  LayerGroupMeta,
  LayerMeta,
  PAPER_TEXTURE_PRESETS,
  PaperTextureMode,
} from '../types/studio';
import { drawPaperTextureOverlay } from '../utils/paperTexture';

interface LayersPanelProps {
  open: boolean;
  onClose: () => void;
  layers: LayerMeta[]; // bottom-to-top order (index 0 = bottom)
  activeLayerId: string;
  soloLayerId?: string | null;
  background: CanvasBgMode;
  paperTexture: PaperTextureMode;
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
  onDeleteLayer: (id: string) => void;
  onClearLayer: (id: string) => void;
  onRenameLayer: (id: string, name: string) => void;
  onChangeLayerOpacity: (id: string, opacity: number, commit: boolean) => void;
  showGrid: boolean;
  guidesActive: boolean;
  onChangeBackground: (bg: CanvasBgMode) => void;
  onChangePaperTexture: (texture: PaperTextureMode) => void;
  onOpenEffects: (layerId?: string) => void;
  onToggleGrid: () => void;
  onOpenGuides: () => void;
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
}

const EXTRA_BLEND_MODES: BlendMode[] = [
  'multiply',
  'screen',
  'overlay',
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
    <circle cx="11.2" cy="11.8" r="6.2" fill={active ? '#E85D3F' : '#F4F4F6'} />
    <circle
      cx="16.8"
      cy="16.2"
      r="6.2"
      fill={active ? '#F29A86' : modified ? '#E85D3F' : '#8E8E9E'}
      fillOpacity={active ? 0.88 : modified ? 0.82 : 0.78}
    />
  </svg>
);

const BlendModeCirclesIcon: React.FC<{ variant: 'opaque' | 'darken' | 'lighten' }> = ({
  variant,
}) => {
  if (variant === 'opaque') {
    return (
      <svg viewBox="0 0 28 28" className="w-[26px] h-[26px] shrink-0" fill="none" aria-hidden="true">
        <circle cx="11.5" cy="11.8" r="6.2" fill="#F4F4F6" />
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
          fill="#262630"
          fillOpacity="0.9"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" className="w-[26px] h-[26px] shrink-0" fill="none" aria-hidden="true">
      <circle cx="11.5" cy="11.8" r="6.2" fill="#F4F4F6" />
      <circle cx="16.6" cy="16.2" r="6.2" fill="#D2D2DC" fillOpacity="0.6" />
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
    <g fill={locked ? '#E85D3F' : '#9898A6'} fillOpacity={locked ? 0.34 : 0.28}>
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
        stroke="#F4F4F6"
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
      fill={locked ? '#E85D3F' : '#F4F4F6'}
    />
  </svg>
);

const SpokedGearIcon: React.FC<{ active?: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 26 26"
    className={`w-[24px] h-[24px] transition-colors ${
      active ? 'text-[#E85D3F]' : 'text-[#F4F4F6]'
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
      active ? 'text-[#E85D3F]' : 'text-[#D6D6E0]'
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
        } rounded-[12px] shrink-0 overflow-hidden shadow-[0_3px_12px_rgba(0,0,0,0.34)] border transition-all ${
          clipped ? 'border-[#E85D3F]/65' : 'border-white/15'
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

/* ─── Textured Paper Swatch Thumbnail ─── */

const PaperThumb: React.FC<{
  background: CanvasBgMode;
  paperTexture: PaperTextureMode;
}> = ({ background, paperTexture }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isTransparent = background === 'transparent';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (isTransparent) return;

    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);

    if (paperTexture !== 'smooth') {
      drawPaperTextureOverlay(ctx, paperTexture, background, w, h, 0.95, 0.85);
    }
  }, [background, paperTexture, isTransparent]);

  return (
    <div
      className={`relative w-[76px] h-[76px] rounded-[12px] shrink-0 overflow-hidden shadow-[0_3px_12px_rgba(0,0,0,0.34)] border border-white/15 ${
        isTransparent ? 'studio-checkerboard-sm' : ''
      }`}
    >
      {!isTransparent && (
        <canvas ref={canvasRef} width={152} height={152} className="w-full h-full block" />
      )}
    </div>
  );
};

export const LayersPanel: React.FC<LayersPanelProps> = ({
  open,
  onClose,
  layers,
  activeLayerId,
  soloLayerId,
  background,
  paperTexture,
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
  onDeleteLayer,
  onClearLayer,
  onRenameLayer,
  onChangeLayerOpacity,
  showGrid,
  guidesActive,
  onChangeBackground,
  onChangePaperTexture,
  onOpenEffects,
  onToggleGrid,
  onOpenGuides,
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
}) => {
  const [settingsLayerId, setSettingsLayerId] = useState<string | null>(null);
  const [flipExpanded, setFlipExpanded] = useState(false);
  const [showMoreSettings, setShowMoreSettings] = useState(false);
  const [isPaperExpanded, setIsPaperExpanded] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pinchHighlightIds, setPinchHighlightIds] = useState<string[]>([]);
  const [gestureHint, setGestureHint] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
  const [dropDisplayIndex, setDropDisplayIndex] = useState<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);

  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const longPressTimerRef = useRef<number | null>(null);
  const eyeSoloTimerRef = useRef<number | null>(null);
  const eyeSoloTriggeredRef = useRef<boolean>(false);
  const dragReorderRef = useRef<{
    active: boolean;
    pointerId: number;
    layerId: string;
    startDisplayIndex: number;
    targetDisplayIndex: number;
    justFinished: boolean;
  }>({
    active: false,
    pointerId: -1,
    layerId: '',
    startDisplayIndex: -1,
    targetDisplayIndex: -1,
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

  const flashHint = (msg: string) => {
    setGestureHint(msg);
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setGestureHint(null), 1800);
  };

  useEffect(() => {
    if (!open) {
      clearLongPress();
      setSettingsLayerId(null);
      setFlipExpanded(false);
      setShowMoreSettings(false);
      setIsPaperExpanded(false);
      setEditingName(false);
      setHelpOpen(false);
      setSelectMode(false);
      setSelectedIds([]);
      setPinchHighlightIds([]);
      setDraggingLayerId(null);
      setDropDisplayIndex(null);
      dragReorderRef.current.active = false;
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
      if (settingsLayerId) {
        setSettingsLayerId(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, editingName, settingsLayerId, onClose]);

  const visibleLayersCount = layers.filter((l) => l.visible).length;
  const displayLayers = [...layers].reverse();
  const settingsLayer = settingsLayerId ? layers.find((l) => l.id === settingsLayerId) ?? null : null;
  const settingsActualIndex = settingsLayer ? layers.findIndex((l) => l.id === settingsLayer.id) : -1;

  const currentPaperLabel = (() => {
    if (background === 'transparent') return 'Transparent';
    const match = CANVAS_BG_PRESETS.find(
      (p) => p.value !== 'transparent' && p.value.toUpperCase() === background.toUpperCase()
    );
    return match ? match.label : background.toUpperCase();
  })();

  const currentTextureLabel =
    PAPER_TEXTURE_PRESETS.find((t) => t.id === paperTexture)?.label ?? 'Smooth';

  const toggleSelectLayerId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const enterSelectMode = (seedLayerId: string) => {
    setSettingsLayerId(null);
    setIsPaperExpanded(false);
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
    flashHint(`Merged ${selectedIds.length} layers`);
  };

  const computeDropDisplayIndex = (clientY: number): number => {
    let bestIdx = 0;
    for (let i = 0; i < displayLayers.length; i++) {
      const el = rowRefs.current.get(displayLayers[i].id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height * 0.5;
      if (clientY >= midY) {
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const handleRowPointerDown = (
    layerId: string,
    displayIdx: number,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (selectMode) return;
    if ((e.target as HTMLElement).closest('button, input')) return;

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
        setSettingsLayerId(null);
        setIsPaperExpanded(false);
        dragReorderRef.current = {
          active: true,
          pointerId,
          layerId,
          startDisplayIndex: displayIdx,
          targetDisplayIndex: displayIdx,
          justFinished: false,
        };
        setDraggingLayerId(layerId);
        setDropDisplayIndex(displayIdx);
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(12);
        }
      }, 220);
    } else if (rowPointersRef.current.size === 2) {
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
      const targetIdx = computeDropDisplayIndex(e.clientY);
      if (targetIdx !== dragReorderRef.current.targetDisplayIndex) {
        dragReorderRef.current.targetDisplayIndex = targetIdx;
        setDropDisplayIndex(targetIdx);
      }
      return;
    }

    const tracked = rowPointersRef.current.get(e.pointerId);
    if (!tracked) return;
    tracked.x = e.clientX;
    tracked.y = e.clientY;

    if (Math.hypot(e.clientX - tracked.startX, e.clientY - tracked.startY) > 12) {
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
        flashHint(`Pinch-merged ${count} layers`);
      }
    }
  };

  const finishDragReorder = () => {
    if (!dragReorderRef.current.active) return;
    const { startDisplayIndex, targetDisplayIndex } = dragReorderRef.current;
    dragReorderRef.current.active = false;
    dragReorderRef.current.justFinished = true;
    setDraggingLayerId(null);
    setDropDisplayIndex(null);

    if (
      startDisplayIndex >= 0 &&
      targetDisplayIndex >= 0 &&
      startDisplayIndex !== targetDisplayIndex
    ) {
      const fromActual = layers.length - 1 - startDisplayIndex;
      const toActual = layers.length - 1 - targetDisplayIndex;
      onReorderLayer(fromActual, toActual);
      flashHint('Reordered layer');
    }
    window.setTimeout(() => {
      dragReorderRef.current.justFinished = false;
    }, 80);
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

    if (dx > 52 && Math.abs(dx) > Math.abs(dy) * 1.4) {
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

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-center justify-end p-2.5 sm:p-4 bg-black/10"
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
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/25 backdrop-blur-[1px]"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setSettingsLayerId(null);
            }}
          >
            <motion.div
              {...getPanelMotionProps('center')}
              role="dialog"
              aria-label={`${settingsLayer.name} settings`}
              onPointerDown={(e) => e.stopPropagation()}
              className="w-full max-w-[280px] max-h-[68dvh] rounded-[22px] bg-[#22222A]/96 backdrop-blur-xl border border-white/14 shadow-[0_24px_60px_rgba(0,0,0,0.6)] flex flex-col overflow-hidden"
            >
            {/* Card Header: Layer Name (tap to rename) + Close X */}
            <div className="flex items-center justify-between gap-2 px-5 py-3.5 bg-[#1C1C22] border-b border-white/[0.08] shrink-0">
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
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#2A2A34] border border-[#E85D3F] text-[15px] font-bold text-[#F4F4F6] focus:outline-none"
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
                  className="flex-1 min-w-0 min-h-[44px] flex items-center gap-2 text-left text-[17px] font-bold tracking-tight text-[#F4F4F6] hover:text-[#E85D3F] transition"
                >
                  <span className="truncate">{settingsLayer.name}</span>
                  <Pencil className="w-3.5 h-3.5 text-[#A8A8B6] shrink-0" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setSettingsLayerId(null)}
                aria-label="Close layer settings"
                className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-[#D6D6E0] hover:text-[#F4F4F6] hover:bg-white/[0.08] active:scale-95 transition shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Clean Divider-Separated Rows (Exact Sketches Layer Settings Layout) */}
            <div className="overflow-y-auto divide-y divide-white/[0.08]" style={{ touchAction: 'pan-y' }}>
              {/* 1. Opaque (source-over) */}
              <button
                type="button"
                onClick={() => onChangeBlendMode(settingsLayer.id, 'source-over')}
                aria-pressed={settingsLayer.blendMode === 'source-over'}
                className={`relative w-full min-h-[54px] px-5 flex items-center justify-between transition ${
                  settingsLayer.blendMode === 'source-over'
                    ? 'bg-[#2C2C36] text-[#F4F4F6]'
                    : 'bg-[#24242C] text-[#D8D8E2] hover:bg-[#2A2A34]'
                }`}
              >
                {settingsLayer.blendMode === 'source-over' && (
                  <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[6px] bg-[#E85D3F]" />
                )}
                <span className="text-[15px] font-medium">Opaque</span>
                <BlendModeCirclesIcon variant="opaque" />
              </button>

              {/* 2. Darken */}
              <button
                type="button"
                onClick={() => onChangeBlendMode(settingsLayer.id, 'darken')}
                aria-pressed={settingsLayer.blendMode === 'darken'}
                className={`relative w-full min-h-[54px] px-5 flex items-center justify-between transition ${
                  settingsLayer.blendMode === 'darken'
                    ? 'bg-[#2C2C36] text-[#F4F4F6]'
                    : 'bg-[#24242C] text-[#D8D8E2] hover:bg-[#2A2A34]'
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
                    ? 'bg-[#2C2C36] text-[#F4F4F6]'
                    : 'bg-[#24242C] text-[#D8D8E2] hover:bg-[#2A2A34]'
                }`}
              >
                {settingsLayer.blendMode === 'lighten' && (
                  <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-[6px] bg-[#E85D3F]" />
                )}
                <span className="text-[15px] font-medium">Lighten</span>
                <BlendModeCirclesIcon variant="lighten" />
              </button>

              {/* 4. Opacity Slider Row */}
              <div className="min-h-[56px] px-5 py-2.5 bg-[#24242C] flex items-center justify-between gap-4">
                <div className="flex flex-col shrink-0">
                  <span className="text-[15px] font-medium text-[#F4F4F6] leading-tight">
                    Opacity
                  </span>
                  <span className="text-[10.5px] font-mono tabular-nums text-[#9898A6]">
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
                className="w-full min-h-[54px] px-5 bg-[#24242C] hover:bg-[#E85D3F]/16 disabled:opacity-35 text-[#F4F4F6] flex items-center justify-between transition active:bg-[#E85D3F]/22"
              >
                <span className="text-[15px] font-medium">Delete</span>
                <Trash2 className="w-[20px] h-[20px] text-[#E6E6EE]" strokeWidth={1.65} />
              </button>

              {/* 6. Transform */}
              <button
                type="button"
                onClick={() => {
                  const id = settingsLayer.id;
                  setSettingsLayerId(null);
                  onTransformLayer(id);
                }}
                className="w-full min-h-[54px] px-5 bg-[#24242C] hover:bg-[#2C2C36] text-[#F4F4F6] flex items-center justify-between transition active:bg-[#32323E]"
              >
                <span className="text-[15px] font-medium">Transform</span>
                <Move className="w-[20px] h-[20px] text-[#E6E6EE]" strokeWidth={1.65} />
              </button>

              {/* 7. Duplicate */}
              <button
                type="button"
                disabled={layers.length >= 12}
                onClick={() => {
                  onDuplicateLayer(settingsLayer.id);
                  setSettingsLayerId(null);
                }}
                className="w-full min-h-[54px] px-5 bg-[#24242C] hover:bg-[#2C2C36] disabled:opacity-35 text-[#F4F4F6] flex items-center justify-between transition active:bg-[#32323E]"
              >
                <span className="text-[15px] font-medium">Duplicate</span>
                <Copy className="w-[20px] h-[20px] text-[#E6E6EE]" strokeWidth={1.65} />
              </button>

              {/* 8. Unified Flip Button (expands inline Left/Right & Up/Down) */}
              <div className="bg-[#24242C]">
                <button
                  type="button"
                  onClick={() => setFlipExpanded((prev) => !prev)}
                  aria-expanded={flipExpanded}
                  className={`w-full min-h-[54px] px-5 flex items-center justify-between transition ${
                    flipExpanded
                      ? 'bg-[#2C2C36] text-[#F4F4F6]'
                      : 'bg-[#24242C] hover:bg-[#2C2C36] text-[#F4F4F6]'
                  }`}
                >
                  <span className="text-[15px] font-medium">Flip</span>
                  <div className="flex items-center gap-1.5 text-[#E6E6EE]">
                    <FlipHorizontalIcon />
                    <ChevronDown
                      className={`w-4 h-4 text-[#9898A6] transition-transform ${
                        flipExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {flipExpanded && (
                  <div className="px-4 pb-3 pt-1.5 bg-[#1C1C22] grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onFlipLayer(settingsLayer.id, 'horizontal');
                        setFlipExpanded(false);
                        setSettingsLayerId(null);
                      }}
                      className="min-h-[42px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 active:scale-95 transition whitespace-nowrap"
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
                      className="min-h-[42px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 active:scale-95 transition whitespace-nowrap"
                    >
                      <FlipVerticalIcon />
                      <span>Up / Down</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 9. Edit GPU Shader (Adjustment), Vector Ink Tools (Vector), OR Layer Effects (Raster) */}
              {settingsLayer.kind === 'adjustment' ? (
                <button
                  type="button"
                  onClick={() => {
                    const id = settingsLayer.id;
                    setSettingsLayerId(null);
                    onEditAdjustmentLayer(id);
                  }}
                  className="w-full min-h-[54px] px-5 bg-[#24242C] hover:bg-[#2C2C36] text-[#F4F4F6] flex items-center justify-between transition active:bg-[#32323E]"
                >
                  <span className="text-[15px] font-medium">Edit Live Adjustment</span>
                  <SlidersHorizontal className="w-[20px] h-[20px] text-[#E85D3F]" strokeWidth={1.7} />
                </button>
              ) : settingsLayer.kind === 'vector' ? (
                <div className="px-4 py-3 bg-[#1E1E26] space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#A8A8B6]">
                    <span className="font-semibold text-[#F4F4F6]">Vector Ink Tools</span>
                    <span className="font-mono tabular-nums">
                      {(settingsLayer.vectorStrokes ?? []).length} strokes
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={(settingsLayer.vectorStrokes ?? []).length === 0}
                      onClick={() => onScaleVectorStrokeWidth(settingsLayer.id, 0.85)}
                      className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-xs font-medium text-[#F4F4F6] transition whitespace-nowrap"
                    >
                      Thinner -15%
                    </button>
                    <button
                      type="button"
                      disabled={(settingsLayer.vectorStrokes ?? []).length === 0}
                      onClick={() => onScaleVectorStrokeWidth(settingsLayer.id, 1.15)}
                      className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-xs font-medium text-[#F4F4F6] transition whitespace-nowrap"
                    >
                      Thicker +15%
                    </button>
                    <button
                      type="button"
                      disabled={(settingsLayer.vectorStrokes ?? []).length === 0}
                      onClick={() => onRecolorVectorLayer(settingsLayer.id, activeColor)}
                      className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/30 shrink-0"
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
                      className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-xs font-medium text-[#F4F4F6] transition whitespace-nowrap"
                    >
                      Export SVG
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const id = settingsLayer.id;
                      setSettingsLayerId(null);
                      onRasterizeVectorLayer(id);
                    }}
                    className="w-full min-h-[38px] px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-[#D6D6E0] transition"
                  >
                    Rasterize to Paint Layer
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const id = settingsLayer.id;
                    setSettingsLayerId(null);
                    onOpenEffects(id);
                  }}
                  className="w-full min-h-[54px] px-5 bg-[#24242C] hover:bg-[#2C2C36] text-[#F4F4F6] flex items-center justify-between transition active:bg-[#32323E]"
                >
                  <span className="text-[15px] font-medium">Layer Effects</span>
                  <Wand2 className="w-[20px] h-[20px] text-[#E85D3F]" strokeWidth={1.7} />
                </button>
              )}

              {/* Collapsible Extra Controls (Clipping Mask, Merge, Clear, Extra Blend Modes, Reorder) */}
              <div className="bg-[#1C1C22]">
                <button
                  type="button"
                  onClick={() => setShowMoreSettings((prev) => !prev)}
                  aria-expanded={showMoreSettings}
                  className="w-full min-h-[46px] px-5 flex items-center justify-between text-xs font-medium text-[#9898A6] hover:text-[#F4F4F6] transition"
                >
                  <span>More Layer Options</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${showMoreSettings ? 'rotate-180' : ''}`}
                  />
                </button>

                {showMoreSettings && (
                  <div className="px-4 pb-4 pt-1 space-y-2.5">
                    {/* Clipping Mask */}
                    <button
                      type="button"
                      disabled={settingsActualIndex <= 0}
                      onClick={() => onToggleClippingMask(settingsLayer.id)}
                      className={`w-full min-h-[38px] px-3 rounded-lg border text-xs font-medium flex items-center justify-between transition disabled:opacity-35 ${
                        settingsLayer.clipped && settingsActualIndex > 0
                          ? 'bg-[#E85D3F]/18 border-[#E85D3F]/60 text-[#F4F4F6]'
                          : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8 text-[#F4F4F6]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <CornerDownRight
                          className={`w-3.5 h-3.5 rotate-90 ${
                            settingsLayer.clipped && settingsActualIndex > 0
                              ? 'text-[#E85D3F]'
                              : 'text-[#9898A6]'
                          }`}
                        />
                        <span>Clipping Mask</span>
                      </span>
                      <span className="text-[11px] font-mono text-[#9898A6]">
                        {settingsActualIndex <= 0
                          ? 'Base'
                          : settingsLayer.clipped
                          ? 'On'
                          : 'Off'}
                      </span>
                    </button>

                    {/* Layer Group Assignment */}
                    <div className="flex items-center gap-1.5">
                      {settingsLayer.groupId ? (
                        <button
                          type="button"
                          onClick={() => onAssignLayerGroup(settingsLayer.id, null)}
                          className="w-full min-h-[36px] px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center justify-between transition"
                        >
                          <span className="flex items-center gap-2">
                            <Ungroup className="w-3.5 h-3.5 text-[#E85D3F]" />
                            <span>Remove from Group</span>
                          </span>
                          <span className="text-[11px] text-[#9898A6] truncate max-w-[90px]">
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
                            className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 transition"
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
                              className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/8 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 transition truncate"
                            >
                              <Folder className="w-3.5 h-3.5 text-[#9898A6]" />
                              <span className="truncate">
                                Add to {layerGroups[layerGroups.length - 1].name}
                              </span>
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    {/* Extra Blend Modes */}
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
                                : 'bg-white/[0.05] text-[#C6C6D2] hover:bg-white/[0.1]'
                            }`}
                          >
                            {BLEND_MODE_LABELS[mode]}
                          </button>
                        );
                      })}
                    </div>

                    {/* Merge, Clear & Reorder */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={settingsActualIndex <= 0}
                        onClick={() => {
                          onMergeDownLayer(settingsLayer.id);
                          setSettingsLayerId(null);
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-35 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Merge className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Merge Down</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClearLayer(settingsLayer.id);
                          setSettingsLayerId(null);
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Eraser className="w-3.5 h-3.5 text-[#9898A6]" />
                        <span>Clear</span>
                      </button>

                      {layers.length >= 2 && (
                        <>
                          <button
                            type="button"
                            onClick={() => enterSelectMode(settingsLayer.id)}
                            className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <CheckSquare className="w-3.5 h-3.5 text-[#9898A6]" />
                            <span>Merge Multi</span>
                          </button>

                          <button
                            type="button"
                            disabled={visibleLayersCount < 2}
                            onClick={() => {
                              onMergeVisibleLayers();
                              setSettingsLayerId(null);
                            }}
                            className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-35 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <Layers className="w-3.5 h-3.5 text-[#9898A6]" />
                            <span>Merge Vis</span>
                          </button>

                          <button
                            type="button"
                            disabled={settingsActualIndex >= layers.length - 1}
                            onClick={() =>
                              onReorderLayer(settingsActualIndex, settingsActualIndex + 1)
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-30 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 whitespace-nowrap"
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
                            className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-30 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 whitespace-nowrap"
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
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.aside
        {...getPanelMotionProps('right')}
        role="dialog"
        aria-label="Layers"
        className="max-h-[66dvh] w-[min(78vw,310px)] rounded-[22px] bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl flex flex-col overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Minimal Header: ? + Layers on left, X on right */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3.5 bg-[#1C1C21] shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHelpOpen((prev) => !prev)}
              aria-label="Layer help and gestures"
              aria-expanded={helpOpen}
              className={`min-w-[44px] min-h-[44px] -ml-2 rounded-xl flex items-center justify-center transition hover:bg-white/[0.08] active:scale-95 ${
                helpOpen ? 'bg-white/[0.08]' : ''
              }`}
            >
              <HelpQuestionIcon active={helpOpen} />
            </button>
            <h2 className="text-[21px] font-bold tracking-tight text-[#F4F4F6]">Layers</h2>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onOpenEffects(activeLayerId)}
              aria-label="Open Canvas and Layer Effects"
              title="Canvas & Layer Effects (Invert, Darken, Lighten, Blur, Color Grading)"
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#E85D3F] hover:bg-white/[0.08] active:scale-95 transition"
            >
              <Wand2 className="w-[19px] h-[19px]" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close layers"
              className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-[#D6D6E0] hover:text-[#F4F4F6] hover:bg-white/[0.08] active:scale-95 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Optional Collapsible Help Guide */}
        {helpOpen && (
          <div className="px-5 py-3.5 bg-[#16161B] border-t border-white/[0.08] text-xs text-[#C6C6D2] space-y-2 shrink-0">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#F4F4F6]">Quick Guide</span>
              <span className="font-mono tabular-nums text-[11px] text-[#9898A6]">
                {layers.length}/12 layers
              </span>
            </div>
            <p className="leading-relaxed text-[11.5px] text-[#9898A6]">
              Tap the eye for Visibility, overlapping circles or gear for Layer Settings (Opaque,
              Darken, Lighten, Opacity, Delete, Transform, Duplicate, Flip, Effects, Drawing Guide &amp;
              Ruler/Perspective), and checkerboard lock for Alpha Lock.
            </p>
            <p className="leading-relaxed text-[11.5px] text-[#9898A6]">
              Gestures: Hold &amp; drag any layer up or down to reorder · Swipe right for Alpha Lock
              · Pinch two layers together to merge.
            </p>
          </div>
        )}

        {/* Multi-Select Merge Bar */}
        {selectMode && (
          <div className="px-5 py-3 bg-[#E85D3F]/14 border-t border-b border-[#E85D3F]/30 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F4F4F6]">
                Select layers to merge ({selectedIds.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.length === layers.length ? [] : layers.map((l) => l.id)
                  )
                }
                className="text-xs font-medium text-[#E85D3F] hover:underline whitespace-nowrap"
              >
                {selectedIds.length === layers.length ? 'Clear' : 'Select All'}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleMergeSelected}
                disabled={selectedIds.length < 2}
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-35 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.98] whitespace-nowrap"
              >
                <Merge className="w-4 h-4" />
                <span>Merge Selected ({selectedIds.length})</span>
              </button>
              <button
                type="button"
                onClick={exitSelectMode}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/14 text-xs font-medium text-[#F4F4F6] whitespace-nowrap transition"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Drawer Body */}
        <div
          className="flex-1 overflow-y-auto"
          style={{ touchAction: draggingLayerId ? 'none' : 'pan-y' }}
          onPointerMove={handleRowPointerMove}
          onPointerUp={() => {
            if (dragReorderRef.current.active) finishDragReorder();
          }}
          onPointerCancel={() => {
            clearLongPress();
            if (dragReorderRef.current.active) {
              dragReorderRef.current.active = false;
              setDraggingLayerId(null);
              setDropDisplayIndex(null);
            }
          }}
        >
          {/* Phase 2 & 3 Creation Strip: + Paint · + Vector · + Adjust · + Group */}
          {!selectMode && (
            <div className="grid grid-cols-4 divide-x divide-[#121215] bg-[#26262E] border-t border-white/[0.06] border-b border-[#121215]">
              <button
                type="button"
                onClick={onAddLayer}
                disabled={layers.length >= 12}
                className="min-h-[52px] px-1 hover:bg-[#2E2E38] active:bg-[#343440] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#F4F4F6] transition disabled:opacity-40 whitespace-nowrap"
                title="Add new raster paint layer"
              >
                <Plus className="w-4 h-4 text-[#E85D3F]" strokeWidth={2.1} />
                <span>Paint</span>
              </button>
              <button
                type="button"
                onClick={onAddVectorLayer}
                disabled={layers.length >= 12}
                className="min-h-[52px] px-1 hover:bg-[#2E2E38] active:bg-[#343440] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#F4F4F6] transition disabled:opacity-40 whitespace-nowrap"
                title="Add pressure-sensitive Vector Ink layer"
              >
                <PenTool className="w-4 h-4 text-[#E85D3F]" strokeWidth={2} />
                <span>Vector</span>
              </button>
              <button
                type="button"
                onClick={() => onAddAdjustmentLayer('curves')}
                disabled={layers.length >= 12}
                className="min-h-[52px] px-1 hover:bg-[#2E2E38] active:bg-[#343440] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#F4F4F6] transition disabled:opacity-40 whitespace-nowrap"
                title="Add non-destructive GPU Adjustment Layer"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#E85D3F]" strokeWidth={2} />
                <span>Adjust</span>
              </button>
              <button
                type="button"
                onClick={() => onCreateGroupFromLayer(activeLayerId)}
                className="min-h-[52px] px-1 hover:bg-[#2E2E38] active:bg-[#343440] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#F4F4F6] transition whitespace-nowrap"
                title="Group active layer with True Group Masking"
              >
                <FolderPlus className="w-4 h-4 text-[#E85D3F]" strokeWidth={2} />
                <span>Group</span>
              </button>
            </div>
          )}

          {/* Layer Stack Rows (top-to-bottom) with Isolated Group Headers */}
          {displayLayers.map((layer, displayIdx) => {
            const actualIndex = layers.length - 1 - displayIdx;
            const isActive = layer.id === activeLayerId;
            const isSelected = selectedIds.includes(layer.id);
            const isPinchTarget = pinchHighlightIds.includes(layer.id);
            const isDragging = draggingLayerId === layer.id;
            const isDropTarget =
              draggingLayerId !== null &&
              draggingLayerId !== layer.id &&
              dropDisplayIndex === displayIdx;
            const isClipped = Boolean(layer.clipped && actualIndex > 0);
            const isSettingsOpen = settingsLayerId === layer.id;
            const isAdjustment = layer.kind === 'adjustment';
            const hasCustomOpacityOrBlend =
              Math.round(layer.opacity * 100) < 100 || layer.blendMode !== 'source-over';

            const groupMeta = layer.groupId
              ? layerGroups.find((g) => g.id === layer.groupId) ?? null
              : null;
            const prevGroupId = displayIdx > 0 ? displayLayers[displayIdx - 1].groupId ?? null : null;
            const showGroupHeader = Boolean(groupMeta && groupMeta.id !== prevGroupId);
            const groupLayerCount = groupMeta
              ? layers.filter((l) => l.groupId === groupMeta.id).length
              : 0;
            const isEditingThisGroupMask = Boolean(groupMeta && editingGroupMaskId === groupMeta.id);

            const groupHeaderEl =
              showGroupHeader && groupMeta ? (
                <div
                  key={`group-hdr-${groupMeta.id}-${displayIdx}`}
                  className={`px-3.5 py-2.5 border-b border-[#121215] transition-colors ${
                    isEditingThisGroupMask
                      ? 'bg-[#2E2220] border-l-2 border-l-[#E85D3F]'
                      : 'bg-[#1F1F27]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleGroupCollapsed(groupMeta.id)}
                      aria-label={groupMeta.collapsed ? `Expand ${groupMeta.name}` : `Collapse ${groupMeta.name}`}
                      className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/[0.06] transition"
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
                      className={`min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center transition hover:bg-white/[0.06] ${
                        groupMeta.visible ? 'text-[#F4F4F6]' : 'text-[#666674]'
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
                      <span className="text-[13px] font-semibold text-[#F4F4F6] truncate">
                        {groupMeta.name}
                      </span>
                      <span className="text-[10.5px] font-mono tabular-nums text-[#8E8E9E] shrink-0">
                        ({groupLayerCount})
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onUngroup(groupMeta.id)}
                      title="Ungroup layers"
                      aria-label={`Ungroup ${groupMeta.name}`}
                      className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/[0.08] transition"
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
                          ? 'bg-[#E85D3F]/18 border-[#E85D3F]/50 text-[#F4F4F6]'
                          : 'bg-white/[0.04] border-white/10 text-[#A8A8B6] hover:bg-white/[0.08]'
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
                              : 'bg-white/[0.06] hover:bg-white/[0.12] text-[#F4F4F6]'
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
                              ? 'bg-[#E85D3F]/22 border-[#E85D3F]/55 text-[#E85D3F]'
                              : 'bg-white/[0.04] border-white/10 text-[#A8A8B6] hover:text-[#F4F4F6]'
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
                  className={`relative border-b border-[#121215] ${
                    groupMeta ? 'border-l-[3px] border-l-[#E85D3F]/55' : ''
                  } ${isDropTarget ? 'ring-2 ring-inset ring-[#E85D3F]' : ''}`}
                >
                  <div
                    onPointerDown={(e) => handleRowPointerDown(layer.id, displayIdx, e)}
                    onPointerUp={(e) => handleRowPointerUp(layer.id, e)}
                    onPointerCancel={(e) => {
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
                    } py-3 flex items-center gap-3.5 cursor-pointer select-none transition-all ${
                      isDragging
                        ? 'bg-[#32323E] scale-[0.985] shadow-xl ring-2 ring-[#E85D3F]/80 z-10'
                        : isPinchTarget
                        ? 'bg-[#E85D3F]/22'
                        : selectMode && isSelected
                        ? 'bg-[#E85D3F]/16'
                        : isActive
                        ? 'bg-[#2A2A34]'
                        : 'bg-[#24242C] hover:bg-[#282832]'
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
                              : 'border-white/30 bg-white/[0.04]'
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
                          className={`relative min-w-[44px] min-h-[44px] rounded-xl flex flex-col items-center justify-center transition hover:bg-white/[0.08] active:scale-95 ${
                            soloLayerId === layer.id
                              ? 'text-[#E85D3F] bg-[#E85D3F]/16 ring-1 ring-[#E85D3F]/55'
                              : layer.visible
                              ? 'text-[#F4F4F6]'
                              : 'text-[#70707E]'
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
                        className={`relative w-[70px] h-[70px] rounded-[11px] shrink-0 overflow-hidden border border-[#E85D3F]/45 bg-gradient-to-br from-[#2B2538] via-[#1E1E28] to-[#2C1E1B] flex flex-col items-center justify-center gap-1 px-1 transition hover:border-[#E85D3F] active:scale-95 ${
                          layer.visible ? '' : 'opacity-45'
                        }`}
                        title="Edit Live GPU Adjustment"
                      >
                        <SlidersHorizontal className="w-5 h-5 text-[#E85D3F]" />
                        <span className="text-[10px] font-semibold text-[#F4F4F6] leading-tight text-center truncate w-full">
                          {ADJUSTMENT_TYPE_LABELS[layer.adjustment?.type ?? 'curves']}
                        </span>
                        <span className="text-[8.5px] font-mono uppercase tracking-wider text-[#E85D3F]/85 leading-none">
                          GPU FX
                        </span>
                        {isClipped && (
                          <span className="absolute top-1 left-1 w-4 h-4 rounded bg-[#141418]/90 text-[#E85D3F] flex items-center justify-center">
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
                            className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-[#141418]/92 border border-[#E85D3F]/55 text-[#E85D3F] flex items-center gap-0.5 text-[8.5px] font-mono font-semibold leading-none"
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
                        <div className="text-[15px] font-medium text-[#F4F4F6] truncate">
                          {layer.name}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-[#9898A6] mt-0.5">
                          {BLEND_MODE_LABELS[layer.blendMode]} · {Math.round(layer.opacity * 100)}%
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 flex items-center justify-around pl-1">
                        {/* Blend & Opacity quick button */}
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
                          className={`min-w-[44px] min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition hover:bg-white/[0.08] active:scale-95 ${
                            isSettingsOpen ? 'bg-white/[0.08]' : ''
                          }`}
                        >
                          <OpacityBlendIcon
                            active={isSettingsOpen}
                            modified={hasCustomOpacityOrBlend}
                          />
                          {hasCustomOpacityOrBlend && (
                            <span className="text-[10px] font-mono tabular-nums text-[#9898A6] leading-none">
                              {Math.round(layer.opacity * 100)}%
                            </span>
                          )}
                        </button>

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
                        ) : (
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
                            className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition hover:bg-white/[0.08] active:scale-95 ${
                              layer.alphaLock ? 'bg-[#E85D3F]/14' : ''
                            }`}
                          >
                            <AlphaLockGridIcon locked={layer.alphaLock} />
                          </button>
                        )}

                        {/* Layer Settings Gear */}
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
                          className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition hover:bg-white/[0.08] active:scale-95 ${
                            isSettingsOpen ? 'bg-white/[0.08]' : ''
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

          {/* Paper Row (directly beneath bottom layer) */}
          <div className="border-b border-[#121215]">
            <button
              type="button"
              onClick={() => setIsPaperExpanded((prev) => !prev)}
              aria-expanded={isPaperExpanded}
              className={`w-full min-h-[106px] px-5 py-3 flex items-center gap-3.5 text-left transition-colors ${
                isPaperExpanded ? 'bg-[#30303B]' : 'bg-[#2B2B34] hover:bg-[#30303B]'
              }`}
            >
              <span className="w-11 flex items-center justify-center shrink-0">
                <SpokedGearIcon active={isPaperExpanded} />
              </span>

              <PaperThumb background={background} paperTexture={paperTexture} />

              <div className="min-w-0 flex-1 pl-1">
                <div className="text-[16px] font-medium text-[#F4F4F6]">Paper</div>
                <div className="text-xs text-[#9898A6] mt-0.5 truncate">
                  {currentPaperLabel} · {currentTextureLabel}
                </div>
              </div>
            </button>

            {/* Inline Expandable Paper Settings Tray (Texture + Color) */}
            {isPaperExpanded && (
              <div className="px-5 py-4 bg-[#18181D] border-t border-white/[0.06] space-y-4">
                {/* Real Canvas Paper Texture Picker */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#C6C6D2]">Paper Texture</span>
                    <span className="text-[11px] text-[#9898A6]">{currentTextureLabel}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PAPER_TEXTURE_PRESETS.map((preset) => {
                      const active = paperTexture === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onChangePaperTexture(preset.id)}
                          className={`min-h-[46px] px-3 py-2 rounded-xl border text-left transition ${
                            active
                              ? 'bg-[#E85D3F]/18 border-[#E85D3F]/70 text-[#F4F4F6]'
                              : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8 text-[#C6C6D2]'
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">{preset.label}</div>
                          <div className="text-[10.5px] text-[#9898A6] truncate">{preset.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paper Color Picker */}
                <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between gap-2 pt-2">
                    <span className="text-xs font-medium text-[#C6C6D2]">Paper Color</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeBackground(activeColor)}
                        title={`Set paper color to active brush color (${activeColor})`}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-[#F4F4F6] flex items-center gap-1.5 transition whitespace-nowrap"
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-white/30"
                          style={{ backgroundColor: activeColor }}
                        />
                        <span>Use Brush</span>
                      </button>

                      <label
                        className="relative min-h-[34px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[11px] font-mono text-[#F4F4F6] flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                        title="Pick any custom paper color"
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded-full border border-white/35 shrink-0 ${
                            background === 'transparent' ? 'studio-checkerboard-sm' : ''
                          }`}
                          style={
                            background === 'transparent'
                              ? undefined
                              : { backgroundColor: background }
                          }
                        />
                        <span>
                          {background === 'transparent' ? 'Clear' : background.toUpperCase()}
                        </span>
                        <input
                          type="color"
                          value={background === 'transparent' ? '#FFFFFF' : background}
                          onChange={(e) => onChangeBackground(e.target.value.toUpperCase())}
                          aria-label="Pick custom paper color"
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-6 gap-2">
                    {CANVAS_BG_PRESETS.map((opt) => {
                      const selected =
                        background === 'transparent'
                          ? opt.value === 'transparent'
                          : background.toUpperCase() === opt.value.toUpperCase();
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onChangeBackground(opt.value)}
                          aria-label={`Paper color ${opt.label}`}
                          title={opt.label}
                          className={`h-9 rounded-lg border-2 transition flex items-center justify-center ${
                            opt.value === 'transparent' ? 'studio-checkerboard-sm' : ''
                          } ${
                            selected
                              ? 'border-[#E85D3F] scale-105 shadow'
                              : 'border-white/20 hover:border-white/50'
                          }`}
                          style={
                            opt.value === 'transparent' ? undefined : { backgroundColor: opt.value }
                          }
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Canvas & Layer Effects + Drawing Guides inside Paper/Canvas Tray */}
                <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
                  <button
                    type="button"
                    onClick={() => onOpenEffects(activeLayerId)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#E85D3F]/14 hover:bg-[#E85D3F]/22 border border-[#E85D3F]/40 text-xs font-semibold text-[#F4F4F6] flex items-center justify-between transition active:scale-[0.99]"
                  >
                    <span className="flex items-center gap-2">
                      <Wand2 className="w-4 h-4 text-[#E85D3F]" />
                      <span>Canvas &amp; Layer Effects</span>
                    </span>
                    <span className="text-[11px] text-[#D8D8E4]">Open</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleGrid}
                    aria-pressed={showGrid}
                    className={`w-full min-h-[44px] px-3.5 rounded-xl border text-xs font-medium flex items-center justify-between transition active:scale-[0.99] ${
                      showGrid
                        ? 'bg-[#E85D3F]/18 border-[#E85D3F]/60 text-[#F4F4F6]'
                        : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8 text-[#F4F4F6]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Grid3X3
                        className={`w-4 h-4 ${showGrid ? 'text-[#E85D3F]' : 'text-[#9898A6]'}`}
                      />
                      <span>Drawing Guide</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold ${
                        showGrid ? 'bg-[#E85D3F] text-white' : 'bg-white/10 text-[#9898A6]'
                      }`}
                    >
                      {showGrid ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenGuides}
                    className={`w-full min-h-[44px] px-3.5 rounded-xl border text-xs font-medium flex items-center justify-between transition active:scale-[0.99] ${
                      guidesActive
                        ? 'bg-[#E85D3F]/14 border-[#E85D3F]/45 text-[#F4F4F6]'
                        : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8 text-[#F4F4F6]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Compass
                        className={`w-4 h-4 ${guidesActive ? 'text-[#E85D3F]' : 'text-[#9898A6]'}`}
                      />
                      <span>Edit Guides, Ruler &amp; Perspective</span>
                    </span>
                    <span className="text-[11px] text-[#9898A6]">Open</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Subtle Transient Gesture / Reorder Toast */}
          {(gestureHint || draggingLayerId) && (
            <div className="px-5 py-3 text-center text-xs font-medium text-[#E85D3F]">
              {draggingLayerId ? 'Drag up or down to reorder layer' : gestureHint}
            </div>
          )}
        </div>
      </motion.aside>
    </AnimatedPopoverBackdrop>
  );
};
