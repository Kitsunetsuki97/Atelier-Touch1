import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion, type Transition } from 'motion/react';
import { Check, ChevronUp, Droplet, Eye, Fingerprint, Layers as LayersIcon, Pause, Pipette, Play, Plus } from 'lucide-react';
import {
  BlendToolMode,
  BrushLibraryCollection,
  BrushToolType,
  CustomBrushPreset,
  ERASER_STYLE_PRESETS,
  EraserStyle,
  FloatingDockAnchor,
  FloatingLayoutConfig,
  FloatingWidgetId,
  FloatingWidgetLayout,
  TOOL_DESCRIPTIONS,
  ToolType,
} from '../types/studio';
import { clamp, hexToHsv, hsvToHex } from '../utils/color';
import {
  computeDockCollisionLayout,
  DOCK_ANCHOR_LABELS,
  detectNearestDockAnchor,
  getFloatingWidgetStyle,
  isEdgeSlideAnchor,
} from '../utils/floatingLayout';
import { ToolSilhouetteIcon, UtilitySilhouetteIcon } from './brushLibrary/ToolSilhouettes';
import { FamilyToolGlyph, resolveFamilyForTool } from './AccordionToolGlyphs';
import { QuickBrushStrip } from './QuickBrushStrip';

interface QuickPopColor {
  hex: string;
  label: string;
}

// Single scrollable vertical column matching the studio reference palette:
// Deep Red -> Browns/Warm Golds -> Yellows/Greens -> Teals/Blues/Indigos -> Purples/Pinks -> Crimson -> Neutrals
const QUICK_POP_COLORS: QuickPopColor[] = [
  { hex: '#D8120A', label: 'Red' },
  { hex: '#EB4A0C', label: 'Orange Red' },
  { hex: '#59311A', label: 'Dark Brown' },
  { hex: '#C87A40', label: 'Warm Brown' },
  { hex: '#F3C9A8', label: 'Peach' },
  { hex: '#F4A018', label: 'Amber Orange' },
  { hex: '#F6C31A', label: 'Golden Yellow' },
  { hex: '#F0E658', label: 'Lemon Yellow' },
  { hex: '#C8D91B', label: 'Chartreuse' },
  { hex: '#A5CE39', label: 'Lime Green' },
  { hex: '#4F9A32', label: 'Leaf Green' },
  { hex: '#0E5B13', label: 'Forest Green' },
  { hex: '#8EC8C7', label: 'Seafoam Teal' },
  { hex: '#78B2DC', label: 'Sky Blue' },
  { hex: '#3784C8', label: 'Cerulean Blue' },
  { hex: '#2B56B8', label: 'Cobalt Blue' },
  { hex: '#142D88', label: 'Deep Indigo' },
  { hex: '#5E12B8', label: 'Royal Violet' },
  { hex: '#A538E6', label: 'Bright Purple' },
  { hex: '#BF6BE0', label: 'Orchid' },
  { hex: '#B53992', label: 'Plum Magenta' },
  { hex: '#DA4E78', label: 'Rose Pink' },
  { hex: '#EB7994', label: 'Coral Pink' },
  { hex: '#F6BDC8', label: 'Light Pink' },
  { hex: '#C20014', label: 'Crimson' },
  { hex: '#FFFFFF', label: 'White' },
  { hex: '#EFECE3', label: 'Warm White' },
  { hex: '#C4C4C4', label: 'Light Grey' },
  { hex: '#7D7D7D', label: 'Grey' },
  { hex: '#000000', label: 'Black' },
];

function isLightHexColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 165;
}

interface ValueRampStep {
  id: string;
  label: string;
  hex: string;
  isCurrent?: boolean;
}

function shiftHueToward(h: number, target: number, amount: number): number {
  let diff = ((target - h + 540) % 360) - 180;
  return (h + diff * amount + 360) % 360;
}

// Painter-tuned 5-step value & temperature ramp (cooler deeper shadows, warmer airy highlights)
function buildPainterValueRamp(baseHex: string): ValueRampStep[] {
  const hsv = hexToHsv(baseHex);
  const isNeutral = hsv.s < 0.08;
  const coolTarget = 228;
  const warmTarget = 42;

  const deepV = clamp(hsv.v - 0.34, 0.06, 0.92);
  const shadeV = clamp(hsv.v - 0.17, 0.1, 0.96);
  const lightV = clamp(hsv.v + 0.16, 0.22, 0.99);
  const peakV = clamp(hsv.v + 0.32, 0.38, 1);

  const deepHex = hsvToHex({
    h: isNeutral ? hsv.h : shiftHueToward(hsv.h, coolTarget, 0.16),
    s: isNeutral ? hsv.s : clamp(hsv.s + 0.14, 0, 1),
    v: deepV,
  });
  const shadeHex = hsvToHex({
    h: isNeutral ? hsv.h : shiftHueToward(hsv.h, coolTarget, 0.08),
    s: isNeutral ? hsv.s : clamp(hsv.s + 0.07, 0, 1),
    v: shadeV,
  });
  const lightHex = hsvToHex({
    h: isNeutral ? hsv.h : shiftHueToward(hsv.h, warmTarget, 0.08),
    s: isNeutral ? hsv.s : clamp(hsv.s * 0.78, 0, 1),
    v: lightV,
  });
  const peakHex = hsvToHex({
    h: isNeutral ? hsv.h : shiftHueToward(hsv.h, warmTarget, 0.15),
    s: isNeutral ? hsv.s : clamp(hsv.s * 0.52, 0, 1),
    v: peakV,
  });

  return [
    { id: 'deep', label: 'Deep', hex: deepHex },
    { id: 'shade', label: 'Shade', hex: shadeHex },
    { id: 'base', label: 'Base', hex: baseHex.toUpperCase(), isCurrent: true },
    { id: 'light', label: 'Light', hex: lightHex },
    { id: 'peak', label: 'Peak', hex: peakHex },
  ];
}

interface FloatingToolbarProps {
  dockSlots: ToolType[];
  activeSlotIndex: number;
  blendModeType?: BlendToolMode;
  eraserStyle?: EraserStyle;
  color: string;
  previousColor: string;
  recentColors?: string[];
  panelsHidden: boolean;
  floatingControlsHidden: boolean;
  floatingLayout: FloatingLayoutConfig;
  layoutEditMode: boolean;
  selectedLayoutWidget: FloatingWidgetId;
  snapDockEnabled: boolean;
  brushLibraryOpen: boolean;
  colorOpen: boolean;
  layersOpen: boolean;
  layersCount: number;
  eyedropperActive: boolean;
  insetLeft?: number;
  insetRight?: number;
  viewportWidth?: number;
  edgeGapPx?: number;
  displayScale?: number;
  hideLayersOrb?: boolean;
  compactPhone?: boolean;
  phoneColorBottomCorner?: 'bottom-left' | 'bottom-right';
  onTapDockSlot: (slotIndex: number) => void;
  onDoubleTapDockSlot?: (slotIndex: number) => void;
  showDryButton?: boolean;
  showFlowPause?: boolean;
  hasWetPaint?: boolean;
  wcFlowPaused?: boolean;
  sPenFingerBlend?: boolean;
  onToggleSPenFingerBlend?: () => void;
  onDryPaint?: () => void;
  onToggleWcFlowPaused?: () => void;
  onToggleEyedropper: () => void;
  onStartEyedropperDrag: (pointerId: number, clientX: number, clientY: number) => void;
  onToggleLayers: () => void;
  onToggleFloatingControlsHidden: () => void;
  onToggleColor: () => void;
  onSelectColor?: (hex: string) => void;
  onTogglePanelsHidden: () => void;
  onSelectLayoutWidget: (id: FloatingWidgetId) => void;
  onUpdateWidgetLayout: (id: FloatingWidgetId, partial: Partial<FloatingWidgetLayout>) => void;
  activeTool?: ToolType;
  activeCustomBrushId?: string | null;
  brushLibraries?: BrushLibraryCollection[];
  onQuickSelectBrush?: (brush: BrushToolType) => void;
  onQuickSelectCustomBrush?: (preset: CustomBrushPreset) => void;
  onOpenBrushLibrary?: () => void;
}

const isUtilityTool = (tool: ToolType): tool is 'blend' | 'eraser' | 'fill' =>
  tool === 'blend' || tool === 'eraser' || tool === 'fill';

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  dockSlots,
  activeSlotIndex,
  blendModeType = 'smudge',
  eraserStyle = 'hard',
  color,
  previousColor,
  recentColors = [],
  panelsHidden,
  floatingControlsHidden,
  floatingLayout,
  layoutEditMode,
  selectedLayoutWidget,
  snapDockEnabled,
  brushLibraryOpen,
  colorOpen,
  layersOpen,
  layersCount,
  eyedropperActive,
  insetLeft = 0,
  insetRight = 0,
  viewportWidth,
  edgeGapPx = 6,
  displayScale = 1,
  hideLayersOrb = false,
  compactPhone = false,
  phoneColorBottomCorner,
  onTapDockSlot,
  onDoubleTapDockSlot,
  showDryButton = false,
  showFlowPause = false,
  hasWetPaint = false,
  wcFlowPaused = false,
  sPenFingerBlend = true,
  onToggleSPenFingerBlend,
  onDryPaint,
  onToggleWcFlowPaused,
  onToggleEyedropper,
  onStartEyedropperDrag,
  onToggleLayers,
  onToggleFloatingControlsHidden,
  onToggleColor,
  onSelectColor,
  onTogglePanelsHidden,
  onSelectLayoutWidget,
  onUpdateWidgetLayout,
  activeTool,
  activeCustomBrushId = null,
  brushLibraries = [],
  onQuickSelectBrush,
  onQuickSelectCustomBrush,
  onOpenBrushLibrary,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [quickColorsOpen, setQuickColorsOpen] = useState(false);
  const [quickBrushesOpen, setQuickBrushesOpen] = useState(false);
  const [valueRampOpen, setValueRampOpen] = useState(false);
  const [hoveredRampId, setHoveredRampId] = useState<string | null>(null);
  const colorsWidgetRef = useRef<HTMLDivElement | null>(null);
  const dockWidgetRef = useRef<HTMLElement | null>(null);
  const dockSwipeRef = useRef<{ pointerId: number; startX: number; startY: number; triggered: boolean } | null>(null);
  const quickColorsScrollRef = useRef<HTMLDivElement | null>(null);
  const valueRampStripRef = useRef<HTMLDivElement | null>(null);
  const lastSlotTapRef = useRef<{ idx: number; time: number } | null>(null);
  const pendingSlotTapTimerRef = useRef<number | null>(null);
  const swatchGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    openedRamp: boolean;
    dragging: boolean;
    holdTimer: number | null;
  } | null>(null);

  const valueRampSteps = useMemo(() => buildPainterValueRamp(color), [color]);

  const dropperDownRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    dragged: boolean;
  } | null>(null);

  const editDragRef = useRef<{
    id: FloatingWidgetId;
    pointerId: number;
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
    widgetW: number;
    widgetH: number;
    startDock: FloatingDockAnchor;
    moved: boolean;
  } | null>(null);

  const [dragSnapPreview, setDragSnapPreview] = useState<{
    id: FloatingWidgetId;
    anchor: FloatingDockAnchor;
  } | null>(null);

  useEffect(() => {
    if (colorOpen || layoutEditMode || panelsHidden) {
      setQuickColorsOpen(false);
      setValueRampOpen(false);
      setHoveredRampId(null);
    }
    if (layoutEditMode || panelsHidden) {
      if (pendingSlotTapTimerRef.current !== null) {
        window.clearTimeout(pendingSlotTapTimerRef.current);
        pendingSlotTapTimerRef.current = null;
      }
      lastSlotTapRef.current = null;
    }
  }, [colorOpen, layoutEditMode, panelsHidden]);

  useEffect(() => {
    return () => {
      if (pendingSlotTapTimerRef.current !== null) {
        window.clearTimeout(pendingSlotTapTimerRef.current);
        pendingSlotTapTimerRef.current = null;
      }
      if (swatchGestureRef.current?.holdTimer != null) {
        window.clearTimeout(swatchGestureRef.current.holdTimer);
      }
    };
  }, []);

  useEffect(() => {
    if (brushLibraryOpen || colorOpen || layersOpen || layoutEditMode || panelsHidden) {
      setQuickBrushesOpen(false);
    }
  }, [brushLibraryOpen, colorOpen, layersOpen, layoutEditMode, panelsHidden]);

  useEffect(() => {
    if (!quickColorsOpen && !valueRampOpen && !quickBrushesOpen) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (colorsWidgetRef.current && !colorsWidgetRef.current.contains(target)) {
        setQuickColorsOpen(false);
        setValueRampOpen(false);
        setHoveredRampId(null);
      }
      if (dockWidgetRef.current && !dockWidgetRef.current.contains(target)) {
        setQuickBrushesOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickColorsOpen(false);
        setValueRampOpen(false);
        setHoveredRampId(null);
        setQuickBrushesOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutsidePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handleOutsidePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [quickColorsOpen, valueRampOpen, quickBrushesOpen]);

  const hitTestValueRampTarget = (clientX: number, clientY: number): string | null => {
    const strip = valueRampStripRef.current;
    if (!strip) return null;
    const items = strip.querySelectorAll<HTMLElement>('[data-value-ramp-id]');
    let bestId: string | null = null;
    let bestDist = 36;
    items.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (
        clientX >= rect.left - 8 &&
        clientX <= rect.right + 8 &&
        clientY >= rect.top - 10 &&
        clientY <= rect.bottom + 10
      ) {
        const cx = (rect.left + rect.right) * 0.5;
        const cy = (rect.top + rect.bottom) * 0.5;
        const dist = Math.hypot(clientX - cx, clientY - cy);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = el.dataset.valueRampId ?? null;
        }
      }
    });
    return bestId;
  };

  const commitValueRampTarget = (targetId: string) => {
    if (targetId === 'finger-blend-toggle') {
      onToggleSPenFingerBlend?.();
      return;
    }
    const step = valueRampSteps.find((s) => s.id === targetId);
    if (step) {
      onSelectColor?.(step.hex);
    }
  };

  const computeEdgeSlideNorm = (
    anchor: 'top-center' | 'bottom-center' | 'left-center' | 'right-center',
    clientX: number,
    clientY: number,
    offsetX: number,
    offsetY: number,
    widgetW: number,
    widgetH: number,
    vw: number,
    vh: number
  ): { x?: number; y?: number } => {
    if (anchor === 'top-center' || anchor === 'bottom-center') {
      const padLeft = Math.max(8, insetLeft + 8);
      const padRight = Math.max(8, insetRight + 8);
      const usableW = Math.max(1, vw - padLeft - padRight - widgetW);
      const rawLeft = clientX - offsetX;
      return { x: Math.min(1, Math.max(0, (rawLeft - padLeft) / usableW)) };
    }
    const padTop = 10;
    const padBottom = 12;
    const usableH = Math.max(1, vh - padTop - padBottom - widgetH);
    const rawTop = clientY - offsetY;
    return { y: Math.min(1, Math.max(0, (rawTop - padTop) / usableH)) };
  };

  const makeEditDragHandlers = (id: FloatingWidgetId) => ({
    onPointerDownCapture: (e: React.PointerEvent<HTMLElement>) => {
      if (!layoutEditMode) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-tray-resize="true"]')) return;
      e.stopPropagation();
      e.preventDefault();
      onSelectLayoutWidget(id);
      const rect = e.currentTarget.getBoundingClientRect();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
      editDragRef.current = {
        id,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startOffsetX: e.clientX - rect.left,
        startOffsetY: e.clientY - rect.top,
        widgetW: rect.width,
        widgetH: rect.height,
        startDock: floatingLayout[id].dock,
        moved: false,
      };
    },
    onPointerMoveCapture: (e: React.PointerEvent<HTMLElement>) => {
      const drag = editDragRef.current;
      if (!layoutEditMode || !drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      e.preventDefault();
      if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5) {
        drag.moved = true;
      }
      if (!drag.moved) return;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);

      // Keep edge-locked widgets gliding smoothly along their edge unless pulled far away
      if (isEdgeSlideAnchor(drag.startDock)) {
        const pulledOff =
          (drag.startDock === 'bottom-center' && vh - e.clientY > 112 && drag.startY - e.clientY > 44) ||
          (drag.startDock === 'top-center' && e.clientY > 112 && e.clientY - drag.startY > 44) ||
          (drag.startDock === 'left-center' && e.clientX > 112 && e.clientX - drag.startX > 44) ||
          (drag.startDock === 'right-center' && vw - e.clientX > 112 && drag.startX - e.clientX > 44);

        if (!pulledOff) {
          const slide = computeEdgeSlideNorm(
            drag.startDock,
            e.clientX,
            e.clientY,
            drag.startOffsetX,
            drag.startOffsetY,
            drag.widgetW,
            drag.widgetH,
            vw,
            vh
          );
          onUpdateWidgetLayout(id, { dock: drag.startDock, ...slide });
          setDragSnapPreview({ id, anchor: drag.startDock });
          return;
        }
      }

      const x = Math.min(0.94, Math.max(0.06, e.clientX / vw));
      const y = Math.min(0.93, Math.max(0.07, e.clientY / vh));
      onUpdateWidgetLayout(id, { dock: 'free', x, y });
      if (snapDockEnabled) {
        const snapAnchor = detectNearestDockAnchor(e.clientX, e.clientY, vw, vh, true);
        setDragSnapPreview({ id, anchor: snapAnchor });
      } else {
        setDragSnapPreview(null);
      }
    },
    onPointerUpCapture: (e: React.PointerEvent<HTMLElement>) => {
      const drag = editDragRef.current;
      if (!layoutEditMode || !drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      e.preventDefault();
      editDragRef.current = null;
      setDragSnapPreview(null);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      if (drag.moved) {
        const vw = Math.max(1, window.innerWidth);
        const vh = Math.max(1, window.innerHeight);

        if (isEdgeSlideAnchor(drag.startDock)) {
          const pulledOff =
            (drag.startDock === 'bottom-center' && vh - e.clientY > 112 && drag.startY - e.clientY > 44) ||
            (drag.startDock === 'top-center' && e.clientY > 112 && e.clientY - drag.startY > 44) ||
            (drag.startDock === 'left-center' && e.clientX > 112 && e.clientX - drag.startX > 44) ||
            (drag.startDock === 'right-center' && vw - e.clientX > 112 && drag.startX - e.clientX > 44);
          if (!pulledOff) {
            const slide = computeEdgeSlideNorm(
              drag.startDock,
              e.clientX,
              e.clientY,
              drag.startOffsetX,
              drag.startOffsetY,
              drag.widgetW,
              drag.widgetH,
              vw,
              vh
            );
            onUpdateWidgetLayout(id, { dock: drag.startDock, ...slide });
            return;
          }
        }

        const dock = snapDockEnabled
          ? detectNearestDockAnchor(e.clientX, e.clientY, vw, vh, true)
          : 'free';
        if (isEdgeSlideAnchor(dock)) {
          const slide = computeEdgeSlideNorm(
            dock,
            e.clientX,
            e.clientY,
            drag.startOffsetX,
            drag.startOffsetY,
            drag.widgetW,
            drag.widgetH,
            vw,
            vh
          );
          onUpdateWidgetLayout(id, { dock, ...slide });
        } else {
          const x = Math.min(0.94, Math.max(0.06, e.clientX / vw));
          const y = Math.min(0.93, Math.max(0.07, e.clientY / vh));
          onUpdateWidgetLayout(id, { dock, x, y });
        }
      }
    },
    onPointerCancelCapture: (e: React.PointerEvent<HTMLElement>) => {
      if (editDragRef.current?.pointerId === e.pointerId) {
        editDragRef.current = null;
        setDragSnapPreview(null);
      }
    },
    onClickCapture: (e: React.MouseEvent<HTMLElement>) => {
      if (layoutEditMode) {
        e.stopPropagation();
        e.preventDefault();
        onSelectLayoutWidget(id);
      }
    },
  });

  if (panelsHidden) {
    return (
      <div
        data-studio-toolbar=""
        className="fixed bottom-3 left-3 z-30 pb-[env(safe-area-inset-bottom)]"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onTogglePanelsHidden}
          aria-label="Show studio panels"
          className="h-11 px-2 flex items-center gap-1.5 text-[#141418] active:scale-95 transition drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(20,20,24,0.2)]"
        >
          <Eye className="w-5 h-5" />
          <span className="text-xs font-semibold">Show</span>
        </button>
      </div>
    );
  }

  const effectiveColorsLayout: FloatingWidgetLayout =
    phoneColorBottomCorner && !layoutEditMode
      ? {
          ...floatingLayout.colors,
          dock: phoneColorBottomCorner,
          x: phoneColorBottomCorner === 'bottom-left' ? 0.1 : 0.9,
          y: 0.92,
        }
      : floatingLayout.colors;

  const resolvedViewportW =
    viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 412);
  const layersOrbVisible = !hideLayersOrb || layoutEditMode || floatingControlsHidden;
  const dryClusterWidthPx =
    showDryButton && onDryPaint && !layoutEditMode
      ? showFlowPause
        ? 112
        : hasWetPaint
        ? 78
        : 44
      : 0;

  const collisionPlan = computeDockCollisionLayout({
    viewportWidth: resolvedViewportW,
    insetLeft,
    insetRight,
    displayScale,
    compactPhone,
    edgeGapPx,
    dockLayout: floatingLayout.dock,
    colorsLayout: effectiveColorsLayout,
    layersLayout: floatingLayout.layers,
    layersVisible: layersOrbVisible,
    dryClusterWidthPx,
  });

  const baseLayersStyle = getFloatingWidgetStyle(
    floatingLayout.layers,
    insetLeft,
    insetRight,
    displayScale
  );
  const layersStyle: React.CSSProperties =
    collisionPlan.liftLayersBottomPx !== null
      ? {
          ...baseLayersStyle,
          bottom: `calc(${collisionPlan.liftLayersBottomPx}px + env(safe-area-inset-bottom, 0px))`,
        }
      : baseLayersStyle;

  const baseColorsStyle = getFloatingWidgetStyle(
    effectiveColorsLayout,
    insetLeft,
    insetRight,
    displayScale
  );
  const colorsStyle: React.CSSProperties =
    collisionPlan.liftColorsBottomPx !== null
      ? {
          ...baseColorsStyle,
          bottom: `calc(${collisionPlan.liftColorsBottomPx}px + env(safe-area-inset-bottom, 0px))`,
        }
      : baseColorsStyle;

  const baseDockStyle = getFloatingWidgetStyle(
    floatingLayout.dock,
    insetLeft,
    insetRight,
    displayScale
  );
  const dockStyle: React.CSSProperties =
    floatingLayout.dock.dock === 'bottom-center' && collisionPlan.dockLeftOffsetPx !== null
      ? {
          ...baseDockStyle,
          left: `calc(env(safe-area-inset-left, 0px) + ${insetLeft + collisionPlan.dockLeftOffsetPx}px)`,
          transform: `scale(${collisionPlan.effectiveDockScale})`,
          transformOrigin: 'left bottom',
        }
      : baseDockStyle;
  const isDockVertical =
    floatingLayout.dock.dock === 'left-center' || floatingLayout.dock.dock === 'right-center';
  const isDockRightEdge = floatingLayout.dock.dock === 'right-center';
  const floatDryAboveDock = !isDockVertical && collisionPlan.floatDryAboveDock;

  const dockPillSpring: Transition = prefersReducedMotion
    ? { duration: 0.08 }
    : { type: 'spring', stiffness: 520, damping: 34, mass: 0.72 };

  const dockToolSpring: Transition = prefersReducedMotion
    ? { duration: 0.08 }
    : { type: 'spring', stiffness: 460, damping: 24, mass: 0.68 };

  const dockSwapSpring: Transition = prefersReducedMotion
    ? { duration: 0.08 }
    : { type: 'spring', stiffness: 500, damping: 26, mass: 0.62 };

  const editHighlightClass = (id: FloatingWidgetId) => {
    if (!layoutEditMode) return '';
    return selectedLayoutWidget === id
      ? 'ring-2 ring-[#141418] ring-offset-2 ring-offset-transparent rounded-2xl cursor-grab active:cursor-grabbing z-50'
      : 'ring-1 ring-dashed ring-[#141418]/45 rounded-2xl cursor-grab active:cursor-grabbing z-50';
  };

  const renderEditBadge = (id: FloatingWidgetId, label: string) => {
    if (!layoutEditMode) return null;
    let badgeText = label;
    if (dragSnapPreview && dragSnapPreview.id === id && dragSnapPreview.anchor !== 'free') {
      const prefix =
        isEdgeSlideAnchor(dragSnapPreview.anchor) &&
        floatingLayout[id].dock === dragSnapPreview.anchor
          ? 'Slide'
          : 'Snap';
      badgeText = `${prefix} · ${DOCK_ANCHOR_LABELS[dragSnapPreview.anchor]}`;
    } else if (isEdgeSlideAnchor(floatingLayout[id].dock)) {
      badgeText = `${label} · Drag edge`;
    }
    return (
      <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-white/95 border border-black/20 text-[9.5px] font-semibold text-[#141418] whitespace-nowrap shadow-lg">
        {badgeText}
      </span>
    );
  };

  return (
    <>
      {/* Borderless Floating Layers + Hide/Show Eye (Pure Black & White) */}
      {(!hideLayersOrb || layoutEditMode || floatingControlsHidden) && (
        <div
          data-studio-toolbar=""
          style={layersStyle}
          className={`z-30 flex flex-col items-center gap-1.5 sm:gap-2 touch-none transition-[bottom] duration-150 ease-out ${editHighlightClass('layers')}`}
          onPointerDown={(e) => e.stopPropagation()}
          {...makeEditDragHandlers('layers')}
        >
          {renderEditBadge('layers', 'Layers')}

          {(!hideLayersOrb || layoutEditMode) && (
            <button
              type="button"
              onClick={onToggleLayers}
              aria-label={`Layers panel (${layersCount} layers)`}
              aria-expanded={layersOpen}
              title={`Layers (${layersCount})`}
              className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/98 border border-black/12 shadow-[0_4px_14px_rgba(20,20,24,0.16)] flex items-center justify-center transition-transform active:scale-90 touch-manipulation ${
                layersOpen
                  ? 'scale-105 ring-2 ring-[#E85D3F]/60 text-[#141418]'
                  : 'text-[#141418] hover:scale-105'
              }`}
            >
              <LayersIcon className="w-[20px] h-[20px] sm:w-[22px] sm:h-[22px]" />
              <span
                className={`absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold tabular-nums flex items-center justify-center shadow ${
                  layersOpen
                    ? 'bg-[#E85D3F] text-white ring-1 ring-white'
                    : 'bg-[#141418] text-white ring-1 ring-white/90'
                }`}
              >
                {layersCount}
              </span>
            </button>
          )}

          {/* Restore button shown only while floating controls are hidden so users can never get locked out */}
          {floatingControlsHidden && (
            <button
              type="button"
              onClick={onToggleFloatingControlsHidden}
              aria-label="Show floating toolbars and controls"
              aria-pressed={true}
              title="Show floating controls"
              className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center transition-transform active:scale-90 scale-110 text-[#141418]"
            >
              <Eye className="w-[22px] h-[22px] sm:w-[24px] sm:h-[24px] drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_2px_4px_rgba(20,20,24,0.18)]" />
            </button>
          )}
        </div>
      )}

      {/* Borderless Floating Color Swatches Button (No Outer Box) */}
      {(() => {
        const colorsDock = effectiveColorsLayout.dock;
        const quickColorsOpenDownward =
          colorsDock.startsWith('top-') ||
          (colorsDock === 'free' && effectiveColorsLayout.y < 0.36);
        const rampAlignRight =
          colorsDock.endsWith('-right') ||
          (colorsDock === 'free' && effectiveColorsLayout.x > 0.62);

        return (
          <div
            ref={colorsWidgetRef}
            data-studio-toolbar=""
            style={colorsStyle}
            className={`${quickColorsOpen || valueRampOpen ? 'z-40' : 'z-30'} flex flex-col items-center gap-0.5 touch-none transition-[bottom] duration-150 ease-out ${editHighlightClass('colors')}`}
            onPointerDown={(e) => e.stopPropagation()}
            {...makeEditDragHandlers('colors')}
          >
            {renderEditBadge('colors', 'Colors')}

            {/* Press & Drag Quick Value Ramp + Finger Blend Strip */}
            <AnimatePresence>
              {valueRampOpen && !layoutEditMode && (
                <motion.div
                  ref={valueRampStripRef}
                  role="toolbar"
                  aria-label="Quick shading values and tools"
                  initial={{ opacity: 0, y: quickColorsOpenDownward ? -8 : 10, scale: 0.94 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    scale: 1,
                    transition: prefersReducedMotion
                      ? { duration: 0.08 }
                      : { duration: 0.14, ease: [0.22, 1, 0.36, 1] },
                  }}
                  exit={{
                    opacity: 0,
                    y: quickColorsOpenDownward ? -6 : 8,
                    scale: 0.94,
                    transition: { duration: 0.1 },
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute ${
                    quickColorsOpenDownward ? 'top-full mt-2' : 'bottom-full mb-2'
                  } ${
                    rampAlignRight ? 'right-0' : 'left-0'
                  } flex items-center gap-1 px-1.5 py-1.5 rounded-2xl bg-white/[0.97] border border-black/12 shadow-[0_10px_28px_rgba(20,20,24,0.22)] pointer-events-auto`}
                >
                  {valueRampSteps.map((step) => {
                    const isHovered = hoveredRampId === step.id;
                    const light = isLightHexColor(step.hex);
                    return (
                      <button
                        key={step.id}
                        type="button"
                        data-value-ramp-id={step.id}
                        aria-label={`${step.label} tone (${step.hex})`}
                        title={`${step.label} (${step.hex})`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectColor?.(step.hex);
                          setValueRampOpen(false);
                          setHoveredRampId(null);
                        }}
                        style={{ backgroundColor: step.hex }}
                        className={`relative w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-full border-2 border-white flex items-center justify-center transition-transform touch-manipulation ${
                          isHovered
                            ? 'scale-125 -translate-y-1 ring-2 ring-[#E85D3F] shadow-lg z-10'
                            : step.isCurrent
                            ? 'ring-2 ring-[#141418]/75 shadow'
                            : 'ring-1 ring-black/18 shadow-sm hover:scale-110'
                        }`}
                      >
                        {step.isCurrent && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              light ? 'bg-[#141418]' : 'bg-white'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}

                  {onToggleSPenFingerBlend && (
                    <>
                      <div className="w-px h-5 bg-black/12 mx-0.5 shrink-0" />
                      <button
                        type="button"
                        data-value-ramp-id="finger-blend-toggle"
                        aria-pressed={sPenFingerBlend}
                        aria-label={
                          sPenFingerBlend
                            ? 'Disable finger blend while S Pen paints'
                            : 'Enable finger blend while S Pen paints'
                        }
                        title="Finger Blends (S Pen)"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSPenFingerBlend();
                          setValueRampOpen(false);
                          setHoveredRampId(null);
                        }}
                        className={`w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-xl border flex items-center justify-center transition-transform touch-manipulation ${
                          hoveredRampId === 'finger-blend-toggle'
                            ? 'scale-110 -translate-y-0.5 ring-2 ring-[#E85D3F]'
                            : ''
                        } ${
                          sPenFingerBlend
                            ? 'bg-[#E85D3F]/15 text-[#C84023] border-[#E85D3F]/50'
                            : 'bg-[#F3F4F6] text-[#52525E] border-black/10 hover:text-[#141418]'
                        }`}
                      >
                        <Fingerprint className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      </button>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {quickColorsOpen && !valueRampOpen && !layoutEditMode && (
                <motion.div
                  ref={(el) => {
                    quickColorsScrollRef.current = el;
                    if (el && !quickColorsOpenDownward && el.dataset.scrolledInit !== '1') {
                      el.dataset.scrolledInit = '1';
                      el.scrollTop = el.scrollHeight;
                    }
                  }}
                  role="listbox"
                  aria-label="Quick color circles"
                  initial={{ opacity: 0, y: quickColorsOpenDownward ? -10 : 12 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: prefersReducedMotion
                      ? { duration: 0.08 }
                      : { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
                  }}
                  exit={{
                    opacity: 0,
                    y: quickColorsOpenDownward ? -8 : 10,
                    transition: { duration: 0.1 },
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  className={`absolute left-1/2 -translate-x-1/2 ${
                    quickColorsOpenDownward ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
                  } ${
                    collisionPlan.liftColorsBottomPx !== null
                      ? 'max-h-[calc(100dvh-224px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] sm:max-h-[calc(100dvh-168px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))]'
                      : 'max-h-[calc(100dvh-140px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))]'
                  } flex flex-col items-center gap-1.5 p-1.5 overflow-y-auto overscroll-contain touch-pan-y pointer-events-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden`}
                >
                  {QUICK_POP_COLORS.map((item) => {
                    const upperColor = color.toUpperCase();
                    const isSelected =
                      upperColor === item.hex.toUpperCase() ||
                      (item.hex === '#000000' && upperColor === '#141418');
                    const lightSwatch = isLightHexColor(item.hex);

                    return (
                      <button
                        key={item.hex}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        aria-label={item.label}
                        title={item.label}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectColor?.(item.hex);
                        }}
                        style={{ backgroundColor: item.hex }}
                        className={`relative w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full border-2 border-white flex items-center justify-center transition-transform active:scale-90 touch-manipulation focus:outline-none ${
                          isSelected
                            ? 'scale-[1.06] ring-2 ring-[#141418]/75 shadow-[0_3px_10px_rgba(20,20,24,0.28)]'
                            : 'ring-1 ring-black/15 shadow-[0_2px_7px_rgba(20,20,24,0.18)] hover:scale-105'
                        }`}
                      >
                        {isSelected && (
                          <Check
                            className={`w-4 h-4 stroke-[2.5] ${
                              lightSwatch ? 'text-[#141418]' : 'text-white'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuickColorsOpen(false);
                      onToggleColor();
                    }}
                    aria-label="Open full color picker"
                    title="More colors & color wheel"
                    className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full bg-white/95 border border-black/15 shadow-[0_2px_8px_rgba(20,20,24,0.18)] flex items-center justify-center text-[#141418] hover:scale-105 active:scale-90 transition"
                  >
                    <Plus className="w-4 h-4 stroke-[2]" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (layoutEditMode) return;
                setValueRampOpen(false);
                setHoveredRampId(null);
                setQuickColorsOpen((prev) => !prev);
              }}
              aria-label={
                quickColorsOpen ? 'Close quick color circles' : 'Pop out quick color circles'
              }
              aria-expanded={quickColorsOpen}
              title="Quick Colors"
              className="w-11 h-7 -mb-1 flex items-center justify-center rounded-full text-[#141418]/85 hover:text-[#141418] hover:bg-black/5 active:scale-90 transition"
            >
              <ChevronUp
                className={`w-3.5 h-3.5 pointer-events-none transition-transform duration-150 drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] ${
                  quickColorsOpen || colorOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div className="relative w-12 h-12 sm:w-[52px] sm:h-[52px] flex items-center justify-center">
              <button
                type="button"
                onClick={(e) => {
                  // Keyboard Enter/Space activation; pointer taps are handled cleanly in onPointerUp
                  if (layoutEditMode || e.detail !== 0) return;
                  setQuickColorsOpen(false);
                  setValueRampOpen(false);
                  onToggleColor();
                }}
                onPointerDown={(e) => {
                  if (layoutEditMode) return;
                  e.stopPropagation();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore capture errors
                  }
                  const holdTimer = window.setTimeout(() => {
                    const g = swatchGestureRef.current;
                    if (!g || g.pointerId !== e.pointerId) return;
                    g.openedRamp = true;
                    setQuickColorsOpen(false);
                    setValueRampOpen(true);
                  }, 210);
                  swatchGestureRef.current = {
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startY: e.clientY,
                    openedRamp: false,
                    dragging: false,
                    holdTimer,
                  };
                }}
                onPointerMove={(e) => {
                  if (layoutEditMode) return;
                  const g = swatchGestureRef.current;
                  if (!g || g.pointerId !== e.pointerId) return;
                  e.stopPropagation();
                  const dist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);
                  if (!g.openedRamp && dist > 10) {
                    if (g.holdTimer !== null) {
                      window.clearTimeout(g.holdTimer);
                      g.holdTimer = null;
                    }
                    g.openedRamp = true;
                    g.dragging = true;
                    setQuickColorsOpen(false);
                    setValueRampOpen(true);
                  }
                  if (g.openedRamp) {
                    if (dist > 10) g.dragging = true;
                    const hit = hitTestValueRampTarget(e.clientX, e.clientY);
                    setHoveredRampId((prev) => (prev === hit ? prev : hit));
                  }
                }}
                onPointerUp={(e) => {
                  if (layoutEditMode) return;
                  const g = swatchGestureRef.current;
                  if (!g || g.pointerId !== e.pointerId) return;
                  swatchGestureRef.current = null;
                  if (g.holdTimer !== null) {
                    window.clearTimeout(g.holdTimer);
                  }
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // Ignore
                  }
                  e.stopPropagation();
                  if (!g.openedRamp) {
                    setQuickColorsOpen(false);
                    setValueRampOpen(false);
                    setHoveredRampId(null);
                    onToggleColor();
                    return;
                  }
                  const hit = hitTestValueRampTarget(e.clientX, e.clientY);
                  if (hit) {
                    commitValueRampTarget(hit);
                    setValueRampOpen(false);
                    setHoveredRampId(null);
                  } else if (g.dragging) {
                    setValueRampOpen(false);
                    setHoveredRampId(null);
                  }
                }}
                onPointerCancel={(e) => {
                  const g = swatchGestureRef.current;
                  if (g && g.pointerId === e.pointerId) {
                    if (g.holdTimer !== null) window.clearTimeout(g.holdTimer);
                    swatchGestureRef.current = null;
                    setHoveredRampId(null);
                  }
                }}
                aria-label="Open Color Picker (hold or drag for quick shading values)"
                aria-expanded={colorOpen || valueRampOpen}
                title="Tap for Colors · Hold or drag for Quick Shading Values"
                className={`relative w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center touch-none transition-transform active:scale-90 ${
                  colorOpen || valueRampOpen ? 'scale-108' : 'hover:scale-105'
                }`}
              >
                <span
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-full border-2 border-white ring-1 ring-black/22 shadow-[0_4px_14px_rgba(20,20,24,0.22)] pointer-events-none"
                  style={{ backgroundColor: color }}
                />
              </button>

              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!previousColor || previousColor.toUpperCase() === color.toUpperCase()) return;
                  setQuickColorsOpen(false);
                  setValueRampOpen(false);
                  onSelectColor?.(previousColor);
                }}
                aria-label={`Swap to previous color ${previousColor}`}
                title={`Swap to previous color (${previousColor})`}
                className="absolute right-0 bottom-0 w-6 h-6 flex items-center justify-center rounded-full transition-transform hover:scale-115 active:scale-90 focus:outline-none z-10"
              >
                <span
                  className="w-4 h-4 rounded-full border-[1.5px] border-white ring-1 ring-black/25 shadow pointer-events-none"
                  style={{ backgroundColor: previousColor }}
                />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Compact Tall Tool Box (5 pinned tools + dropper, resized from Settings) */}
      {(!floatingControlsHidden || layoutEditMode) && (
        <nav
          ref={dockWidgetRef}
          data-studio-toolbar=""
          aria-label="5-slot tool memory dock and dropper"
          style={dockStyle}
          className={`${quickBrushesOpen ? 'z-40' : 'z-30'} flex items-center justify-center gap-2 touch-none overflow-visible ${
            isDockVertical ? 'flex-col max-h-[82dvh]' : 'flex-row'
          } ${editHighlightClass('dock')}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (!layoutEditMode && onQuickSelectBrush && onQuickSelectCustomBrush) {
              dockSwipeRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                triggered: false,
              };
            }
          }}
          onPointerMove={(e) => {
            const swipe = dockSwipeRef.current;
            if (!swipe || swipe.pointerId !== e.pointerId || swipe.triggered || layoutEditMode) return;
            const dx = e.clientX - swipe.startX;
            const dy = e.clientY - swipe.startY;
            const dockOpensDownward =
              floatingLayout.dock.dock.startsWith('top-') ||
              (floatingLayout.dock.dock === 'free' && floatingLayout.dock.y < 0.34);
            const openSwipe = isDockVertical
              ? isDockRightEdge
                ? dx < -18 && Math.abs(dx) > Math.abs(dy) * 1.2
                : dx > 18 && Math.abs(dx) > Math.abs(dy) * 1.2
              : dockOpensDownward
              ? dy > 18 && Math.abs(dy) > Math.abs(dx) * 1.2
              : dy < -18 && Math.abs(dy) > Math.abs(dx) * 1.2;
            const closeSwipe = isDockVertical
              ? isDockRightEdge
                ? dx > 18 && Math.abs(dx) > Math.abs(dy) * 1.2
                : dx < -18 && Math.abs(dx) > Math.abs(dy) * 1.2
              : dockOpensDownward
              ? dy < -18 && Math.abs(dy) > Math.abs(dx) * 1.2
              : dy > 18 && Math.abs(dy) > Math.abs(dx) * 1.2;
            if (openSwipe && !quickBrushesOpen) {
              swipe.triggered = true;
              setQuickColorsOpen(false);
              setValueRampOpen(false);
              setQuickBrushesOpen(true);
            } else if (closeSwipe && quickBrushesOpen) {
              swipe.triggered = true;
              setQuickBrushesOpen(false);
            }
          }}
          onPointerUp={(e) => {
            if (dockSwipeRef.current?.pointerId === e.pointerId) {
              dockSwipeRef.current = null;
            }
          }}
          onPointerCancel={(e) => {
            if (dockSwipeRef.current?.pointerId === e.pointerId) {
              dockSwipeRef.current = null;
            }
          }}
          {...makeEditDragHandlers('dock')}
        >
          {renderEditBadge('dock', 'Tool Bar')}

          {onQuickSelectBrush && onQuickSelectCustomBrush && onOpenBrushLibrary && (
            <QuickBrushStrip
              open={quickBrushesOpen && !layoutEditMode}
              isDockVertical={isDockVertical}
              isDockRightEdge={isDockRightEdge}
              openDownward={
                floatingLayout.dock.dock.startsWith('top-') ||
                (floatingLayout.dock.dock === 'free' && floatingLayout.dock.y < 0.34)
              }
              activeTool={activeTool ?? dockSlots[activeSlotIndex] ?? 'pencil'}
              activeCustomBrushId={activeCustomBrushId}
              color={color}
              libraries={brushLibraries}
              onSelectBrush={onQuickSelectBrush}
              onSelectCustomBrush={onQuickSelectCustomBrush}
              onOpenFullLibrary={onOpenBrushLibrary}
              onClose={() => setQuickBrushesOpen(false)}
            />
          )}

          <div className={`relative flex ${isDockVertical ? 'flex-row items-center' : 'flex-col items-center'}`}>
            {/* Interactive Quick-Brushes Grip Handle (tap or drag up/down to toggle Favorites & Recents) */}
            {!layoutEditMode && onQuickSelectBrush && onQuickSelectCustomBrush && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  dockSwipeRef.current = {
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startY: e.clientY,
                    triggered: false,
                  };
                }}
                onPointerMove={(e) => {
                  const sw = dockSwipeRef.current;
                  if (!sw || sw.pointerId !== e.pointerId || sw.triggered) return;
                  e.stopPropagation();
                  const dx = e.clientX - sw.startX;
                  const dy = e.clientY - sw.startY;
                  const pullOpen = isDockVertical
                    ? isDockRightEdge
                      ? dx < -14
                      : dx > 14
                    : dy < -14;
                  const pushClose = isDockVertical
                    ? isDockRightEdge
                      ? dx > 14
                      : dx < -14
                    : dy > 14;
                  if (pullOpen && !quickBrushesOpen) {
                    sw.triggered = true;
                    setQuickColorsOpen(false);
                    setValueRampOpen(false);
                    setQuickBrushesOpen(true);
                  } else if (pushClose && quickBrushesOpen) {
                    sw.triggered = true;
                    setQuickBrushesOpen(false);
                  }
                }}
                onPointerUp={(e) => {
                  const sw = dockSwipeRef.current;
                  if (!sw || sw.pointerId !== e.pointerId) return;
                  e.stopPropagation();
                  dockSwipeRef.current = null;
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // ignore
                  }
                  if (!sw.triggered) {
                    setQuickColorsOpen(false);
                    setValueRampOpen(false);
                    setQuickBrushesOpen((prev) => !prev);
                  }
                }}
                onPointerCancel={() => {
                  dockSwipeRef.current = null;
                }}
                onClick={(e) => {
                  if (e.detail !== 0) return;
                  e.stopPropagation();
                  setQuickColorsOpen(false);
                  setValueRampOpen(false);
                  setQuickBrushesOpen((prev) => !prev);
                }}
                aria-label={
                  quickBrushesOpen
                    ? 'Close favorite and recent brushes'
                    : 'Open favorite and recent brushes'
                }
                aria-expanded={quickBrushesOpen}
                title="Drag or tap for favorite & recent brushes"
                className={`${
                  isDockVertical
                    ? isDockRightEdge
                      ? 'order-first mr-0.5 w-7 h-14'
                      : 'order-last ml-0.5 w-7 h-14'
                    : 'w-16 h-6 mb-0.5'
                } flex items-center justify-center gap-1 rounded-full bg-white/85 border border-black/10 shadow-[0_2px_8px_rgba(20,20,24,0.12)] text-[#141418]/80 hover:text-[#141418] hover:bg-white active:scale-95 transition touch-none cursor-grab active:cursor-grabbing`}
              >
                <ChevronUp
                  className={`w-3.5 h-3.5 pointer-events-none transition-transform duration-150 ${
                    isDockVertical
                      ? isDockRightEdge
                        ? quickBrushesOpen
                          ? 'rotate-90'
                          : '-rotate-90'
                        : quickBrushesOpen
                        ? '-rotate-90'
                        : 'rotate-90'
                      : quickBrushesOpen
                      ? 'rotate-180'
                      : ''
                  }`}
                />
              </button>
            )}

          <LayoutGroup id="floating-dock-slots">
            <div
              className={`relative flex overflow-visible bg-white/[0.97] border border-black/10 shadow-[0_4px_18px_rgba(20,20,24,0.14)] ${
                isDockVertical
                  ? 'flex-col items-center gap-0.5 px-1.5 py-2 rounded-full'
                  : compactPhone
                  ? 'flex-row items-end gap-0.5 px-2 pt-1.5 pb-1 rounded-full'
                  : 'flex-row items-end gap-0.5 sm:gap-1.5 px-1.5 min-[400px]:px-2 sm:px-3 pt-1.5 pb-1 rounded-full'
              }`}
            >
              {/* 5 Remembered Pens & Tools Filling the Compact Tool Box */}
              {dockSlots.map((toolId, idx) => {
                const safeActiveIdx =
                  dockSlots.length > 0
                    ? Math.max(0, Math.min(dockSlots.length - 1, activeSlotIndex))
                    : -1;
                const isSlotActive = !eyedropperActive && idx === safeActiveIdx;
                const info = TOOL_DESCRIPTIONS[toolId];
                const eraserPreset =
                  ERASER_STYLE_PRESETS.find((p) => p.id === eraserStyle) ?? ERASER_STYLE_PRESETS[0];
                const displayLabel =
                  toolId === 'blend'
                    ? blendModeType === 'watercolor'
                      ? 'Water Blend'
                      : blendModeType === 'grain'
                      ? 'Grain Rub'
                      : blendModeType === 'stipple'
                      ? 'Stipple'
                      : blendModeType === 'soften'
                      ? 'Blur'
                      : 'Smudge'
                    : toolId === 'eraser'
                    ? `Eraser (${eraserPreset.label})`
                    : info.label;

                const toolFamily = resolveFamilyForTool(toolId, displayLabel, false);
                const activeShiftX = isDockVertical ? (isDockRightEdge ? -3 : 3) : 0;
                const activeShiftY = isDockVertical ? 0 : -7;

                return (
                  <motion.button
                    key={`slot-${idx}`}
                    type="button"
                    whileHover={
                      prefersReducedMotion || isSlotActive
                        ? undefined
                        : isDockVertical
                        ? { scale: 1.04, x: isDockRightEdge ? -1.5 : 1.5, opacity: 1 }
                        : { y: -2.5, scale: 1.03, opacity: 1 }
                    }
                    whileTap={
                      prefersReducedMotion
                        ? undefined
                        : isDockVertical
                        ? { scale: 0.91 }
                        : { scale: 0.92, y: isSlotActive ? -3 : 1 }
                    }
                    transition={dockToolSpring}
                    onClick={() => {
                      if (pendingSlotTapTimerRef.current !== null) {
                        window.clearTimeout(pendingSlotTapTimerRef.current);
                        pendingSlotTapTimerRef.current = null;
                      }
                      const now = performance.now();
                      const prev = lastSlotTapRef.current;
                      if (
                        onDoubleTapDockSlot &&
                        prev &&
                        prev.idx === idx &&
                        now - prev.time < 320
                      ) {
                        lastSlotTapRef.current = null;
                        onDoubleTapDockSlot(idx);
                        return;
                      }
                      lastSlotTapRef.current = { idx, time: now };
                      // Wait briefly before toggling the popover on an already-active slot
                      // so a double-tap (e.g. eraser clear-layer prompt) never flashes the library open.
                      if (onDoubleTapDockSlot && isSlotActive && !brushLibraryOpen) {
                        pendingSlotTapTimerRef.current = window.setTimeout(() => {
                          pendingSlotTapTimerRef.current = null;
                          onTapDockSlot(idx);
                        }, 240);
                        return;
                      }
                      onTapDockSlot(idx);
                    }}
                    aria-label={`Slot ${idx + 1}: ${displayLabel}`}
                    aria-pressed={isSlotActive}
                    aria-expanded={isSlotActive && brushLibraryOpen}
                    title={displayLabel}
                    className={`relative flex ${
                      isDockVertical
                        ? 'w-[40px] sm:w-[46px] h-[44px] sm:h-[52px] items-center origin-center'
                        : compactPhone
                        ? 'w-[36px] min-[400px]:w-[42px] h-[46px] min-[400px]:h-[52px] items-end origin-bottom'
                        : 'w-[32px] min-[400px]:w-[36px] sm:w-[44px] h-[50px] sm:h-[60px] items-end origin-bottom'
                    } justify-center rounded-2xl shrink-0 focus:outline-none touch-manipulation will-change-transform`}
                  >
                    {isSlotActive && (
                      <motion.span
                        layoutId="floating-dock-active-pill"
                        layout="position"
                        transition={dockPillSpring}
                        aria-hidden="true"
                        className={`pointer-events-none absolute rounded-2xl bg-black/[0.065] border border-black/10 studio-dock-active-pill ${
                          isDockVertical ? 'inset-0.5' : 'inset-x-0.5 bottom-0 top-1.5'
                        }`}
                      >
                        <span
                          className={`absolute rounded-full ${
                            isDockVertical
                              ? isDockRightEdge
                                ? 'right-1 top-1/2 -translate-y-1/2 w-[3px] h-3'
                                : 'left-1 top-1/2 -translate-y-1/2 w-[3px] h-3'
                              : 'bottom-0.5 left-1/2 -translate-x-1/2 h-[2.5px] w-3.5'
                          }`}
                          style={{
                            backgroundColor: isUtilityTool(toolId)
                              ? 'var(--ink)'
                              : isLightHexColor(color)
                              ? 'var(--ink)'
                              : color,
                            opacity: 0.78,
                          }}
                        />
                      </motion.span>
                    )}
                    <motion.div
                      animate={{
                        x: isSlotActive ? activeShiftX : 0,
                        y: isSlotActive ? activeShiftY : 0,
                        scale: isSlotActive ? (isDockVertical ? 1.07 : 1.09) : 1,
                        opacity: isSlotActive ? 1 : 0.88,
                      }}
                      transition={dockToolSpring}
                      className={`relative flex ${
                        isDockVertical ? 'items-center origin-center' : 'items-end origin-bottom'
                      } justify-center pointer-events-none will-change-transform`}
                    >
                      <motion.div
                        key={`${toolId}-${toolFamily}`}
                        initial={
                          prefersReducedMotion
                            ? false
                            : {
                                opacity: 0.4,
                                y: isDockVertical ? 0 : 8,
                                scale: 0.84,
                              }
                        }
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={dockSwapSpring}
                        className="flex items-end justify-center"
                      >
                        <FamilyToolGlyph
                          family={toolFamily}
                          active={isSlotActive}
                          accentColor={isSlotActive ? color : undefined}
                          className={
                            isDockVertical
                              ? 'w-[26px] h-[38px] sm:w-[30px] sm:h-[44px] shrink-0'
                              : compactPhone
                              ? 'w-[23px] h-[38px] min-[400px]:w-[28px] min-[400px]:h-[44px] shrink-0'
                              : 'w-[25px] h-[42px] min-[400px]:w-[27px] min-[400px]:h-[45px] sm:w-[34px] sm:h-[54px] shrink-0'
                          }
                        />
                      </motion.div>
                    </motion.div>
                  </motion.button>
                );
              })}

              {/* Slim Eyedropper Integrated Along the Right/Bottom Edge of the Tool Box */}
              <motion.button
                type="button"
                aria-label={eyedropperActive ? 'Turn dropper off' : 'Pick color from canvas'}
                aria-pressed={eyedropperActive}
                title="Dropper — tap or drag to sample color"
                whileHover={
                  prefersReducedMotion || eyedropperActive
                    ? undefined
                    : isDockVertical
                    ? { scale: 1.06 }
                    : { y: -2, scale: 1.05 }
                }
                whileTap={prefersReducedMotion ? undefined : { scale: 0.88 }}
                transition={dockToolSpring}
                className={`relative ${
                  isDockVertical
                    ? 'w-[40px] sm:w-[46px] h-[38px] sm:h-[42px]'
                    : compactPhone
                    ? 'w-[32px] min-[400px]:w-[36px] h-[46px] min-[400px]:h-[52px]'
                    : 'w-[28px] min-[400px]:w-[32px] sm:w-[36px] h-[50px] sm:h-[60px]'
                } flex items-center justify-center rounded-2xl shrink-0 touch-none focus:outline-none will-change-transform transition-colors duration-150 ${
                  eyedropperActive
                    ? 'text-[#E85D3F]'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
                onClick={(e) => {
                  // Support keyboard activation (Enter/Space); pointer taps are handled in onPointerUp
                  if (layoutEditMode || e.detail !== 0) return;
                  e.stopPropagation();
                  onToggleEyedropper();
                }}
                onPointerDown={(e) => {
                  if (layoutEditMode) return;
                  e.stopPropagation();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore capture failures
                  }
                  dropperDownRef.current = {
                    pointerId: e.pointerId,
                    x: e.clientX,
                    y: e.clientY,
                    dragged: false,
                  };
                }}
                onPointerMove={(e) => {
                  if (layoutEditMode) return;
                  const down = dropperDownRef.current;
                  if (!down || down.pointerId !== e.pointerId || down.dragged) return;
                  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) {
                    down.dragged = true;
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {
                      // Ignore
                    }
                    onStartEyedropperDrag(e.pointerId, e.clientX, e.clientY);
                  }
                }}
                onPointerUp={(e) => {
                  if (layoutEditMode) return;
                  const down = dropperDownRef.current;
                  if (!down || down.pointerId !== e.pointerId) return;
                  dropperDownRef.current = null;
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // Ignore
                  }
                  if (!down.dragged) {
                    e.stopPropagation();
                    onToggleEyedropper();
                  }
                }}
                onPointerCancel={(e) => {
                  if (dropperDownRef.current?.pointerId === e.pointerId) {
                    dropperDownRef.current = null;
                  }
                }}
              >
                {eyedropperActive && (
                  <motion.span
                    layoutId="floating-dock-active-pill"
                    layout="position"
                    transition={dockPillSpring}
                    aria-hidden="true"
                    className={`pointer-events-none absolute rounded-2xl bg-[#E85D3F]/10 border border-[#E85D3F]/25 ${
                      isDockVertical ? 'inset-0.5' : 'inset-x-0.5 bottom-0 top-1.5'
                    }`}
                  />
                )}
                <motion.span
                  animate={{
                    y: eyedropperActive && !isDockVertical ? -4 : 0,
                    scale: eyedropperActive ? 1.12 : 1,
                    rotate: eyedropperActive && !prefersReducedMotion ? -10 : 0,
                  }}
                  transition={dockToolSpring}
                  className="relative flex items-center justify-center pointer-events-none"
                >
                  <Pipette className="w-[19px] h-[19px] min-[400px]:w-[20px] min-[400px]:h-[20px] sm:w-[22px] sm:h-[22px] shrink-0 pointer-events-none" />
                </motion.span>
              </motion.button>
            </div>
          </LayoutGroup>
          </div>

          <AnimatePresence>
            {showDryButton && onDryPaint && !layoutEditMode && (
              <motion.div
                key="wet-paper-controls"
                initial={{ opacity: 0, scale: 0.86, y: isDockVertical ? 0 : 6 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  transition: prefersReducedMotion
                    ? { duration: 0.08 }
                    : { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
                }}
                exit={{
                  opacity: 0,
                  scale: 0.86,
                  y: isDockVertical ? 0 : 4,
                  transition: { duration: 0.11 },
                }}
                className={`shrink-0 flex ${
                  isDockVertical ? 'flex-col' : 'flex-row'
                } items-center gap-1.5 will-change-transform ${
                  floatDryAboveDock ? 'absolute -top-12 right-0' : ''
                }`}
              >
                {showFlowPause && onToggleWcFlowPaused && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWcFlowPaused();
                    }}
                    aria-label={wcFlowPaused ? 'Resume watercolor flow' : 'Pause watercolor flow'}
                    aria-pressed={wcFlowPaused}
                    title={
                      wcFlowPaused
                        ? 'Flow Paused — tap to resume pigment diffusion'
                        : 'Pause live watercolor diffusion while painting'
                    }
                    className={`w-10 h-10 shrink-0 flex items-center justify-center rounded-full border shadow-[0_6px_20px_rgba(20,20,24,0.16)] active:scale-90 transition-transform duration-150 touch-manipulation focus:outline-none ${
                      wcFlowPaused
                        ? 'bg-[#FEF3C7] border-[#D97706]/40 text-[#B45309] hover:bg-[#FDE68A]'
                        : 'bg-white/98 border-black/12 text-[#52525E] hover:text-[#141418] hover:bg-[#F4F5F7]'
                    }`}
                  >
                    {wcFlowPaused ? (
                      <Play className="w-[16px] h-[16px] fill-current ml-0.5 pointer-events-none" />
                    ) : (
                      <Pause className="w-[16px] h-[16px] pointer-events-none" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDryPaint();
                  }}
                  aria-label={hasWetPaint ? 'Dry wet water on paper' : 'Dry paper'}
                  title={
                    hasWetPaint
                      ? 'Dry Paper — locks wet watercolor wash in place'
                      : 'Paper is dry'
                  }
                  className={`h-10 ${
                    !isDockVertical ? 'px-3 gap-1.5' : 'w-10'
                  } shrink-0 flex items-center justify-center rounded-full border shadow-[0_6px_20px_rgba(20,20,24,0.16)] active:scale-90 transition-transform duration-150 touch-manipulation focus:outline-none ${
                    hasWetPaint
                      ? 'bg-[#EFF6FF] border-[#2563EB]/55 text-[#1D4ED8] hover:bg-[#DBEAFE] ring-1 ring-[#2563EB]/20'
                      : 'bg-white/98 border-black/12 text-[#52525E] hover:text-[#141418] hover:bg-[#F4F5F7]'
                  }`}
                >
                  <Droplet
                    className={`w-[16px] h-[16px] shrink-0 pointer-events-none ${
                      hasWetPaint ? 'fill-[#2563EB]/35 text-[#2563EB]' : 'fill-transparent'
                    }`}
                  />
                  {!isDockVertical && (
                    <span className="text-[11px] font-semibold tracking-tight leading-none pointer-events-none whitespace-nowrap">
                      {hasWetPaint ? 'Dry Paper' : 'Dry'}
                    </span>
                  )}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </nav>
      )}
    </>
  );
};
