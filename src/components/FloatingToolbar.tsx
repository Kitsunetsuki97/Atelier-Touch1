import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronUp, Eye, EyeOff, Layers as LayersIcon, Pipette, Plus } from 'lucide-react';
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
  onToggleEyedropper: () => void;
  onStartEyedropperDrag: (pointerId: number, clientX: number, clientY: number) => void;
  onToggleLayers: () => void;
  onToggleFloatingControlsHidden: () => void;
  onToggleColor: () => void;
  onSelectColor?: (hex: string) => void;
  onTogglePanelsHidden: () => void;
  onSelectLayoutWidget: (id: FloatingWidgetId) => void;
  onUpdateWidgetLayout: (id: FloatingWidgetId, partial: Partial<FloatingWidgetLayout>) => void;
  onEnterLayoutEditMode: (id: FloatingWidgetId) => void;
}

const isUtilityTool = (tool: ToolType): tool is 'blend' | 'eraser' | 'fill' =>
  tool === 'blend' || tool === 'eraser' || tool === 'fill';

const LONG_PRESS_EDIT_MS = 440;

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  dockSlots,
  activeSlotIndex,
  blendModeType = 'smudge',
  eraserStyle = 'hard',
  color,
  previousColor,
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
  onToggleEyedropper,
  onStartEyedropperDrag,
  onToggleLayers,
  onToggleFloatingControlsHidden,
  onToggleColor,
  onSelectColor,
  onTogglePanelsHidden,
  onSelectLayoutWidget,
  onUpdateWidgetLayout,
  onEnterLayoutEditMode,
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

  const editDragRef = useRef<{
    id: FloatingWidgetId;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  const longPressRef = useRef<{
    id: FloatingWidgetId;
    pointerId: number;
    startX: number;
    startY: number;
    timer: number;
    triggered: boolean;
  } | null>(null);

  const suppressNextClickRef = useRef<boolean>(false);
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

  useEffect(() => {
    return () => {
      if (longPressRef.current) {
        window.clearTimeout(longPressRef.current.timer);
        longPressRef.current = null;
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressRef.current) {
      window.clearTimeout(longPressRef.current.timer);
      longPressRef.current = null;
    }
  };

  const makeLongPressHandlers = (id: FloatingWidgetId) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (layoutEditMode) return;
      clearLongPress();
      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      const timer = window.setTimeout(() => {
        if (longPressRef.current && longPressRef.current.pointerId === pointerId) {
          longPressRef.current.triggered = true;
          suppressNextClickRef.current = true;
          onEnterLayoutEditMode(id);
        }
      }, LONG_PRESS_EDIT_MS);
      longPressRef.current = { id, pointerId, startX, startY, timer, triggered: false };
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const lp = longPressRef.current;
      if (!lp || lp.pointerId !== e.pointerId || lp.triggered) return;
      if (Math.hypot(e.clientX - lp.startX, e.clientY - lp.startY) > 10) {
        clearLongPress();
      }
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const lp = longPressRef.current;
      if (lp && lp.pointerId === e.pointerId) {
        clearLongPress();
      }
    },
    onPointerCancel: () => clearLongPress(),
  });

  const makeEditDragHandlers = (id: FloatingWidgetId) => ({
    onPointerDownCapture: (e: React.PointerEvent<HTMLElement>) => {
      if (!layoutEditMode) return;
      e.stopPropagation();
      e.preventDefault();
      onSelectLayoutWidget(id);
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
      const x = Math.min(0.94, Math.max(0.06, e.clientX / vw));
      const y = Math.min(0.93, Math.max(0.07, e.clientY / vh));
      onUpdateWidgetLayout(id, { dock: 'free', x, y });
      const snapAnchor = detectNearestDockAnchor(e.clientX, e.clientY, vw, vh, snapDockEnabled);
      setDragSnapPreview({ id, anchor: snapAnchor });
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
        const x = Math.min(0.94, Math.max(0.06, e.clientX / vw));
        const y = Math.min(0.93, Math.max(0.07, e.clientY / vh));
        const dock = detectNearestDockAnchor(e.clientX, e.clientY, vw, vh, snapDockEnabled);
        onUpdateWidgetLayout(id, { dock, x, y });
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
      } else if (suppressNextClickRef.current) {
        suppressNextClickRef.current = false;
        e.stopPropagation();
        e.preventDefault();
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
    const snapText =
      dragSnapPreview && dragSnapPreview.id === id && dragSnapPreview.anchor !== 'free'
        ? `Snap · ${DOCK_ANCHOR_LABELS[dragSnapPreview.anchor]}`
        : label;
    return (
      <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-white/95 border border-black/20 text-[9.5px] font-semibold text-[#141418] whitespace-nowrap shadow-lg">
        {snapText}
      </span>
    );
  };

  const layersLongPress = makeLongPressHandlers('layers');
  const colorsLongPress = makeLongPressHandlers('colors');

  return (
    <>
      {/* Borderless Floating Layers + Hide/Show Eye (Pure Black & White) */}
      <div
        data-studio-toolbar=""
        style={layersStyle}
        className={`z-30 flex flex-col items-center gap-1.5 sm:gap-2 touch-none ${
          liftLayersOnNarrow
            ? 'max-[479px]:!bottom-[calc(var(--studio-dock-slot-h,58px)+16px+env(safe-area-inset-bottom,0px))]'
            : ''
        } ${editHighlightClass('layers')}`}
        onPointerDown={(e) => {
          e.stopPropagation();
          layersLongPress.onPointerDown(e);
        }}
        onPointerMove={layersLongPress.onPointerMove}
        onPointerUp={layersLongPress.onPointerUp}
        onPointerCancel={layersLongPress.onPointerCancel}
        {...makeEditDragHandlers('layers')}
      >
        {renderEditBadge('layers', 'Layers')}

        <button
          type="button"
          onClick={onToggleLayers}
          aria-label={`Layers panel (${layersCount} layers)`}
          aria-expanded={layersOpen}
          title={`Layers (${layersCount}) — hold to arrange`}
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

        {/* Toggle underneath Layers: hides all floating buttons except Layers & Colors */}
        <button
          type="button"
          onClick={onToggleFloatingControlsHidden}
          aria-label={
            floatingControlsHidden
              ? 'Show floating toolbars and controls'
              : 'Hide floating buttons except Layers and Colors'
          }
          aria-pressed={floatingControlsHidden}
          title={
            floatingControlsHidden
              ? 'Show floating controls'
              : 'Hide other floating buttons (keep Layers & Colors)'
          }
          className={`w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center transition-transform active:scale-90 ${
            floatingControlsHidden
              ? 'scale-110 text-[#141418]'
              : 'text-[#141418]/85 hover:text-[#141418] hover:scale-105'
          }`}
        >
          {floatingControlsHidden ? (
            <Eye className="w-[22px] h-[22px] sm:w-[24px] sm:h-[24px] drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_2px_4px_rgba(20,20,24,0.18)]" />
          ) : (
            <EyeOff className="w-[22px] h-[22px] sm:w-[24px] sm:h-[24px] drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_2px_4px_rgba(20,20,24,0.18)]" />
          )}
        </button>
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
                ? 'max-[479px]:!bottom-[calc(var(--studio-dock-slot-h,58px)+16px+env(safe-area-inset-bottom,0px))]'
                : ''
            } ${editHighlightClass('colors')}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              colorsLongPress.onPointerDown(e);
            }}
            onPointerMove={colorsLongPress.onPointerMove}
            onPointerUp={colorsLongPress.onPointerUp}
            onPointerCancel={colorsLongPress.onPointerCancel}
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

            <button
              type="button"
              onClick={() => {
                setQuickColorsOpen(false);
                onToggleColor();
              }}
              aria-label="Open Color Picker"
              aria-expanded={colorOpen}
              title="Colors — Quick Tones, Color Wheel & Swatches (hold to arrange)"
              className={`relative w-12 h-12 sm:w-[52px] sm:h-[52px] flex items-center justify-center transition-transform active:scale-90 ${
                colorOpen ? 'scale-110' : 'hover:scale-105'
              }`}
            >
              <span className="relative flex items-center justify-center w-10 h-10 pointer-events-none">
                <span
                  className="absolute right-0 bottom-0 w-4 h-4 rounded-full border-[1.5px] border-white ring-1 ring-black/25 shadow"
                  style={{ backgroundColor: previousColor }}
                />
                <span
                  className="relative -translate-x-0.5 -translate-y-0.5 w-8 h-8 rounded-full border-2 border-white ring-1 ring-black/30 shadow-[0_3px_10px_rgba(20,20,24,0.28)]"
                  style={{ backgroundColor: color }}
                />
              </span>
            </button>
          </div>
        );
      })()}

      {/* Borderless Bottom-Emerging Pens & Tools (No Bounding Box; Current Color on Brush/Pen Tips Only) */}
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
            className={`flex items-end overflow-visible ${
              isDockVertical
                ? 'flex-col items-center gap-1.5 sm:gap-2 py-1'
                : 'flex-row gap-1 min-[380px]:gap-1.5 min-[410px]:gap-2 sm:gap-3 px-0.5 sm:px-1'
            }`}
          >
            {/* 5 Remembered Pens & Tools Emerging from the Bottom Edge */}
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

              const verticalShiftClass = dockAtBottom
                ? isSlotActive
                  ? '-translate-y-[2px] scale-[1.06]'
                  : 'translate-y-[8px] sm:translate-y-[10px] hover:translate-y-[3px]'
                : isSlotActive
                ? '-translate-y-2 scale-[1.06]'
                : 'hover:-translate-y-1';

              return (
                <button
                  key={`slot-${idx}`}
                  type="button"
                  onClick={() => onTapDockSlot(idx)}
                  aria-label={`Slot ${idx + 1}: ${displayLabel}. ${
                    isSlotActive ? 'Tap to adjust or replace tool.' : 'Tap to equip tool.'
                  }`}
                  aria-pressed={isSlotActive}
                  aria-expanded={isSlotActive && brushLibraryOpen}
                  title={
                    isSlotActive
                      ? `${displayLabel} — tap to adjust or swap`
                      : `${displayLabel} — tap to switch`
                  }
                  className={`relative w-[var(--studio-dock-slot-w,42px)] h-[var(--studio-dock-slot-h,58px)] flex items-end justify-center transition-transform duration-200 ease-out active:scale-95 shrink-0 focus:outline-none ${verticalShiftClass}`}
                >
                  <div
                    className={`flex items-end justify-center pointer-events-none transition-[filter] duration-200 ${
                      isSlotActive
                        ? 'drop-shadow-[0_6px_12px_rgba(20,20,24,0.28)]'
                        : 'opacity-90 drop-shadow-[0_3px_6px_rgba(20,20,24,0.18)]'
                    }`}
                  >
                    {isUtilityTool(toolId) ? (
                      <UtilitySilhouetteIcon
                        tool={toolId}
                        active={isSlotActive}
                        className="w-[calc(var(--studio-dock-slot-w,42px)*0.82)] h-[calc(var(--studio-dock-slot-h,58px)*0.94)] shrink-0"
                      />
                    ) : (
                      <ToolSilhouetteIcon
                        brush={toolId as BrushToolType}
                        active={isSlotActive}
                        tipColor={color}
                        className="w-[calc(var(--studio-dock-slot-w,42px)*0.82)] h-[calc(var(--studio-dock-slot-h,58px)*0.94)] shrink-0"
                      />
                    )}
                  </div>
                </button>
              );
            })}

            {/* Borderless Eyedropper (Pure Black & White, Pops Up Slightly When Active) */}
            <button
              type="button"
              aria-label={eyedropperActive ? 'Turn dropper off' : 'Pick color from canvas'}
              aria-pressed={eyedropperActive}
              title="Dropper — tap or drag to sample color"
              className={`w-[calc(var(--studio-dock-slot-w,42px)*0.88)] h-[calc(var(--studio-dock-slot-h,58px)*0.82)] flex items-center justify-center transition-transform duration-200 ease-out active:scale-90 shrink-0 touch-none focus:outline-none ${
                eyedropperActive
                  ? '-translate-y-2.5 scale-110 text-[#141418]'
                  : 'translate-y-0.5 text-[#141418]/85 hover:text-[#141418] hover:-translate-y-1'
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
              <Pipette className="w-[24px] h-[24px] sm:w-[26px] sm:h-[26px] shrink-0 pointer-events-none drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_2px_4px_rgba(20,20,24,0.18)]" />
            </button>
          </div>
        </nav>
      )}
    </>
  );
};
