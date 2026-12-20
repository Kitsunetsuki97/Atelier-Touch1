import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronUp, Eye, Layers as LayersIcon, Pipette, Plus } from 'lucide-react';
import {
  BlendToolMode,
  BrushToolType,
  ERASER_STYLE_PRESETS,
  EraserStyle,
  FloatingDockAnchor,
  FloatingLayoutConfig,
  FloatingWidgetId,
  FloatingWidgetLayout,
  TOOL_DESCRIPTIONS,
  ToolType,
} from '../types/studio';
import {
  DOCK_ANCHOR_LABELS,
  detectNearestDockAnchor,
  getFloatingWidgetStyle,
  isEdgeSlideAnchor,
} from '../utils/floatingLayout';
import { ToolSilhouetteIcon, UtilitySilhouetteIcon } from './BrushLibraryPopover';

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

const QUICK_POP_COUNT = QUICK_POP_COLORS.length;

function isLightHexColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 165;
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
  displayScale?: number;
  onTapDockSlot: (slotIndex: number) => void;
  onDoubleTapDockSlot?: (slotIndex: number) => void;
  onToggleEyedropper: () => void;
  onStartEyedropperDrag: (pointerId: number, clientX: number, clientY: number) => void;
  onToggleLayers: () => void;
  onToggleFloatingControlsHidden: () => void;
  onToggleColor: () => void;
  onSelectColor?: (hex: string) => void;
  onTogglePanelsHidden: () => void;
  onSelectLayoutWidget: (id: FloatingWidgetId) => void;
  onUpdateWidgetLayout: (id: FloatingWidgetId, partial: Partial<FloatingWidgetLayout>) => void;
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
  displayScale = 1,
  onTapDockSlot,
  onDoubleTapDockSlot,
  onToggleEyedropper,
  onStartEyedropperDrag,
  onToggleLayers,
  onToggleFloatingControlsHidden,
  onToggleColor,
  onSelectColor,
  onTogglePanelsHidden,
  onSelectLayoutWidget,
  onUpdateWidgetLayout,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [quickColorsOpen, setQuickColorsOpen] = useState(false);
  const colorsWidgetRef = useRef<HTMLDivElement | null>(null);
  const quickColorsScrollRef = useRef<HTMLDivElement | null>(null);

  const dropperDownRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    dragged: boolean;
  } | null>(null);
  const lastSlotTapRef = useRef<{ slotIdx: number; time: number } | null>(null);
  const pendingSingleTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pendingSingleTapTimerRef.current !== null) {
        window.clearTimeout(pendingSingleTapTimerRef.current);
      }
    };
  }, []);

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
    }
  }, [colorOpen, layoutEditMode, panelsHidden]);

  useEffect(() => {
    if (!quickColorsOpen) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (colorsWidgetRef.current && !colorsWidgetRef.current.contains(e.target as Node)) {
        setQuickColorsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickColorsOpen(false);
      }
    };
    window.addEventListener('pointerdown', handleOutsidePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handleOutsidePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [quickColorsOpen]);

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

  const layersStyle = getFloatingWidgetStyle(
    floatingLayout.layers,
    insetLeft,
    insetRight,
    displayScale
  );
  const colorsStyle = getFloatingWidgetStyle(
    floatingLayout.colors,
    insetLeft,
    insetRight,
    displayScale
  );
  const dockStyle = getFloatingWidgetStyle(
    floatingLayout.dock,
    insetLeft,
    insetRight,
    displayScale
  );
  const isDockVertical =
    floatingLayout.dock.dock === 'left-center' || floatingLayout.dock.dock === 'right-center';
  const dockAtBottom = floatingLayout.dock.dock === 'bottom-center';
  const liftColorsOnNarrow =
    dockAtBottom &&
    (floatingLayout.colors.dock === 'bottom-left' || floatingLayout.colors.dock === 'bottom-right');
  const liftLayersOnNarrow =
    dockAtBottom &&
    (floatingLayout.layers.dock === 'bottom-left' || floatingLayout.layers.dock === 'bottom-right');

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
      <div
        data-studio-toolbar=""
        style={layersStyle}
        className={`z-30 flex flex-col items-center gap-1.5 sm:gap-2 touch-none ${
          liftLayersOnNarrow
            ? 'max-[349px]:!bottom-[calc(var(--studio-dock-slot-h,82px)+14px+env(safe-area-inset-bottom,0px))]'
            : ''
        } ${editHighlightClass('layers')}`}
        onPointerDown={(e) => e.stopPropagation()}
        {...makeEditDragHandlers('layers')}
      >
        {renderEditBadge('layers', 'Layers')}

        <button
          type="button"
          onClick={onToggleLayers}
          aria-label={`Layers panel (${layersCount} layers)`}
          aria-expanded={layersOpen}
          title={`Layers (${layersCount})`}
          className={`relative w-12 h-12 sm:w-[52px] sm:h-[52px] flex items-center justify-center transition-transform active:scale-90 ${
            layersOpen ? 'scale-110 text-[#141418]' : 'text-[#141418]/90 hover:text-[#141418] hover:scale-105'
          }`}
        >
          <LayersIcon className="w-[26px] h-[26px] sm:w-[28px] sm:h-[28px] drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_2px_4px_rgba(20,20,24,0.18)]" />
          <span
            className={`absolute bottom-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold tabular-nums flex items-center justify-center shadow ${
              layersOpen
                ? 'bg-white text-[#141418] ring-1 ring-[#141418]'
                : 'bg-[#141418] text-white ring-1 ring-white/90'
            }`}
          >
            {layersCount}
          </span>
        </button>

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

      {/* Borderless Floating Color Swatches Button (No Outer Box) */}
      {(() => {
        const colorsDock = floatingLayout.colors.dock;
        const quickColorsOpenDownward =
          colorsDock.startsWith('top-') ||
          (colorsDock === 'free' && floatingLayout.colors.y < 0.36);

        return (
          <div
            ref={colorsWidgetRef}
            data-studio-toolbar=""
            style={colorsStyle}
            className={`${quickColorsOpen ? 'z-40' : 'z-30'} flex flex-col items-center gap-0.5 touch-none ${
              liftColorsOnNarrow
                ? 'max-[349px]:!bottom-[calc(var(--studio-dock-slot-h,82px)+14px+env(safe-area-inset-bottom,0px))]'
                : ''
            } ${editHighlightClass('colors')}`}
            onPointerDown={(e) => e.stopPropagation()}
            {...makeEditDragHandlers('colors')}
          >
            {renderEditBadge('colors', 'Colors')}

            <AnimatePresence>
              {quickColorsOpen && !layoutEditMode && (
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
                    liftColorsOnNarrow
                      ? 'max-h-[calc(100dvh-204px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] sm:max-h-[calc(100dvh-156px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))]'
                      : 'max-h-[calc(100dvh-140px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))]'
                  } flex flex-col items-center gap-1.5 p-1.5 overflow-y-auto overscroll-contain touch-pan-y pointer-events-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden`}
                >
                  {QUICK_POP_COLORS.map((item, idx) => {
                    const cascadeOrder = quickColorsOpenDownward
                      ? Math.min(idx, 12)
                      : Math.min(QUICK_POP_COUNT - 1 - idx, 12);
                    const upperColor = color.toUpperCase();
                    const isSelected =
                      upperColor === item.hex.toUpperCase() ||
                      (item.hex === '#000000' && upperColor === '#141418');
                    const lightSwatch = isLightHexColor(item.hex);

                    return (
                      <motion.button
                        key={item.hex}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        aria-label={item.label}
                        title={item.label}
                        initial={
                          prefersReducedMotion
                            ? { opacity: 0 }
                            : {
                                opacity: 0,
                                scale: 0.72,
                              }
                        }
                        animate={{
                          opacity: 1,
                          scale: isSelected ? 1.06 : 1,
                          transition: prefersReducedMotion
                            ? { duration: 0.06 }
                            : {
                                duration: 0.14,
                                delay: cascadeOrder * 0.008,
                                ease: [0.22, 1, 0.36, 1],
                              },
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectColor?.(item.hex);
                        }}
                        style={{ backgroundColor: item.hex }}
                        className={`relative w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full border-2 border-white flex items-center justify-center transition-transform active:scale-90 focus:outline-none ${
                          isSelected
                            ? 'ring-2 ring-[#141418]/75 shadow-[0_3px_10px_rgba(20,20,24,0.28)]'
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
                      </motion.button>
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
                onClick={() => {
                  setQuickColorsOpen(false);
                  onToggleColor();
                }}
                aria-label="Open Color Picker"
                aria-expanded={colorOpen}
                title="Colors — Quick Tones, Color Wheel & Swatches"
                className={`relative w-11 h-11 flex items-center justify-center transition-transform active:scale-90 ${
                  colorOpen ? 'scale-110' : 'hover:scale-105'
                }`}
              >
                <span
                  className="w-8 h-8 -translate-x-1 -translate-y-1 rounded-full border-2 border-white ring-1 ring-black/30 shadow-[0_3px_10px_rgba(20,20,24,0.28)] pointer-events-none"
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
          data-studio-toolbar=""
          aria-label="5-slot tool memory dock and dropper"
          style={dockStyle}
          className={`z-30 flex justify-center touch-none overflow-visible ${
            isDockVertical ? 'max-h-[82dvh]' : 'max-w-[calc(100vw-16px)]'
          } ${editHighlightClass('dock')}`}
          onPointerDown={(e) => e.stopPropagation()}
          {...makeEditDragHandlers('dock')}
        >
          {renderEditBadge('dock', 'Tool Bar')}

          <div
            className={`flex overflow-hidden bg-white/95 backdrop-blur-md border border-black/[0.08] shadow-[0_6px_28px_rgba(20,20,24,0.12)] ${
              isDockVertical
                ? 'flex-col items-center gap-1 px-1.5 py-2 rounded-[22px]'
                : dockAtBottom
                ? 'flex-row items-end gap-0.5 sm:gap-1 px-2 sm:px-2.5 pt-1 rounded-t-[22px] border-b-0'
                : 'flex-row items-end gap-0.5 sm:gap-1 px-2 sm:px-2.5 pt-1 rounded-[22px]'
            }`}
          >
            {/* 5 Remembered Pens & Tools Filling the Compact Tool Box */}
            {dockSlots.map((toolId, idx) => {
              const isSlotActive = !eyedropperActive && idx === activeSlotIndex;
              const info = TOOL_DESCRIPTIONS[toolId];
              const eraserPreset =
                ERASER_STYLE_PRESETS.find((p) => p.id === eraserStyle) ?? ERASER_STYLE_PRESETS[0];
              const displayLabel =
                toolId === 'blend'
                  ? blendModeType === 'watercolor'
                    ? 'Water Blend'
                    : blendModeType === 'soften'
                    ? 'Blur'
                    : 'Smudge'
                  : toolId === 'eraser'
                  ? `Eraser (${eraserPreset.label})`
                  : info.label;

              const verticalShiftClass = isDockVertical
                ? isSlotActive
                  ? 'scale-[1.08] origin-center'
                  : 'opacity-90 hover:opacity-100 origin-center'
                : isSlotActive
                ? 'translate-y-[1px] scale-[1.14] origin-bottom'
                : 'translate-y-[9px] scale-[1.04] hover:translate-y-[4px] origin-bottom';

              return (
                <button
                  key={`slot-${idx}`}
                  type="button"
                  onClick={() => {
                    const now = Date.now();
                    const prev = lastSlotTapRef.current;
                    if (pendingSingleTapTimerRef.current !== null) {
                      window.clearTimeout(pendingSingleTapTimerRef.current);
                      pendingSingleTapTimerRef.current = null;
                    }
                    if (
                      onDoubleTapDockSlot &&
                      prev &&
                      prev.slotIdx === idx &&
                      now - prev.time < 320
                    ) {
                      lastSlotTapRef.current = null;
                      onDoubleTapDockSlot(idx);
                      return;
                    }
                    lastSlotTapRef.current = { slotIdx: idx, time: now };
                    if (onDoubleTapDockSlot && isSlotActive && !brushLibraryOpen) {
                      pendingSingleTapTimerRef.current = window.setTimeout(() => {
                        pendingSingleTapTimerRef.current = null;
                        onTapDockSlot(idx);
                      }, 240);
                      return;
                    }
                    onTapDockSlot(idx);
                  }}
                  aria-label={`Slot ${idx + 1}: ${displayLabel}. ${
                    isSlotActive
                      ? 'Tap to adjust or replace tool. Double-tap to toggle size.'
                      : 'Tap to equip tool. Double-tap to toggle size.'
                  }`}
                  aria-pressed={isSlotActive}
                  aria-expanded={isSlotActive && brushLibraryOpen}
                  title={
                    isSlotActive
                      ? `${displayLabel} — tap for settings, double-tap for size`
                      : `${displayLabel} — tap to switch, double-tap for size`
                  }
                  className={`relative w-[var(--studio-dock-slot-w,38px)] h-[var(--studio-dock-slot-h,82px)] flex items-end justify-center transition-transform duration-200 ease-out active:scale-95 shrink-0 focus:outline-none ${verticalShiftClass}`}
                >
                  <div
                    className={`flex items-end justify-center pointer-events-none transition-[filter] duration-200 ${
                      isSlotActive
                        ? 'drop-shadow-[0_4px_8px_rgba(20,20,24,0.2)]'
                        : 'opacity-90 drop-shadow-[0_2px_4px_rgba(20,20,24,0.12)]'
                    }`}
                  >
                    {isUtilityTool(toolId) ? (
                      <UtilitySilhouetteIcon
                        tool={toolId}
                        active={isSlotActive}
                        className="w-[calc(var(--studio-dock-slot-w,38px)*0.96)] h-[calc(var(--studio-dock-slot-h,82px)*0.98)] shrink-0"
                      />
                    ) : (
                      <ToolSilhouetteIcon
                        brush={toolId as BrushToolType}
                        active={isSlotActive}
                        tipColor={color}
                        className="w-[calc(var(--studio-dock-slot-w,38px)*0.96)] h-[calc(var(--studio-dock-slot-h,82px)*0.98)] shrink-0"
                      />
                    )}
                  </div>
                </button>
              );
            })}

            {/* Slim Eyedropper Integrated Along the Right Edge of the Tool Box */}
            <button
              type="button"
              aria-label={eyedropperActive ? 'Turn dropper off' : 'Pick color from canvas'}
              aria-pressed={eyedropperActive}
              title="Dropper — tap or drag to sample color"
              className={`w-[calc(var(--studio-dock-slot-w,38px)*0.76)] h-[var(--studio-dock-slot-h,82px)] flex items-center justify-center transition-transform duration-200 ease-out active:scale-90 shrink-0 touch-none focus:outline-none ${
                eyedropperActive
                  ? '-translate-y-1.5 scale-110 text-[#141418]'
                  : 'translate-y-1 text-[#141418]/80 hover:text-[#141418] hover:-translate-y-0.5'
              }`}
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
              <Pipette className="w-[21px] h-[21px] sm:w-[23px] sm:h-[23px] shrink-0 pointer-events-none" />
            </button>
          </div>
        </nav>
      )}
    </>
  );
};
