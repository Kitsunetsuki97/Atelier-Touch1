import React, { useEffect, useRef, useState } from 'react';
import { ChevronUp, Eye, EyeOff, Layers as LayersIcon, Pipette } from 'lucide-react';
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
  onTapDockSlot: (slotIndex: number) => void;
  onToggleEyedropper: () => void;
  onStartEyedropperDrag: (pointerId: number, clientX: number, clientY: number) => void;
  onToggleLayers: () => void;
  onToggleFloatingControlsHidden: () => void;
  onToggleColor: () => void;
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
  onTapDockSlot,
  onToggleEyedropper,
  onStartEyedropperDrag,
  onToggleLayers,
  onToggleFloatingControlsHidden,
  onToggleColor,
  onTogglePanelsHidden,
  onSelectLayoutWidget,
  onUpdateWidgetLayout,
  onEnterLayoutEditMode,
}) => {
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
          className="h-12 px-3.5 rounded-2xl bg-[#1C1C21]/88 backdrop-blur-xl border border-white/14 shadow-2xl flex items-center gap-2 text-[#F4F4F6] hover:bg-[#26262D] active:scale-95 transition"
        >
          <span
            className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
            style={{ backgroundColor: color }}
          />
          <Eye className="w-4 h-4 text-[#E85D3F]" />
          <span className="text-xs font-semibold">Show Panels</span>
        </button>
      </div>
    );
  }

  const layersStyle = getFloatingWidgetStyle(floatingLayout.layers, insetLeft, insetRight);
  const colorsStyle = getFloatingWidgetStyle(floatingLayout.colors, insetLeft, insetRight);
  const dockStyle = getFloatingWidgetStyle(floatingLayout.dock, insetLeft, insetRight);
  const isDockVertical =
    floatingLayout.dock.dock === 'left-center' || floatingLayout.dock.dock === 'right-center';

  const editHighlightClass = (id: FloatingWidgetId) => {
    if (!layoutEditMode) return '';
    return selectedLayoutWidget === id
      ? 'ring-2 ring-[#E85D3F] ring-offset-2 ring-offset-transparent rounded-2xl cursor-grab active:cursor-grabbing z-50'
      : 'ring-1 ring-dashed ring-white/40 rounded-2xl cursor-grab active:cursor-grabbing z-50';
  };

  const renderEditBadge = (id: FloatingWidgetId, label: string) => {
    if (!layoutEditMode) return null;
    const snapText =
      dragSnapPreview && dragSnapPreview.id === id && dragSnapPreview.anchor !== 'free'
        ? `Snap · ${DOCK_ANCHOR_LABELS[dragSnapPreview.anchor]}`
        : label;
    return (
      <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#18181D]/95 border border-[#E85D3F]/70 text-[9.5px] font-semibold text-[#F4F4F6] whitespace-nowrap shadow-lg">
        {snapText}
      </span>
    );
  };

  const layersLongPress = makeLongPressHandlers('layers');
  const colorsLongPress = makeLongPressHandlers('colors');

  return (
    <>
      {/* Floating Layers Button + Hide/Show Other Controls Toggle Directly Underneath */}
      <div
        data-studio-toolbar=""
        style={layersStyle}
        className={`z-30 flex flex-col items-center gap-2 touch-none ${editHighlightClass('layers')}`}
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
          className={`relative w-12 h-12 rounded-full backdrop-blur-xl border shadow-2xl flex items-center justify-center transition active:scale-95 ${
            layersOpen
              ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
              : 'bg-[#1C1C21]/92 border-white/14 text-[#F4F4F6] hover:bg-[#282830]'
          }`}
        >
          <LayersIcon className="w-[21px] h-[21px]" />
          <span
            className={`absolute -bottom-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-semibold tabular-nums flex items-center justify-center border border-[#121215] shadow ${
              layersOpen ? 'bg-white text-[#E85D3F]' : 'bg-[#E85D3F] text-white'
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
          className={`w-11 h-11 rounded-full backdrop-blur-xl border shadow-xl flex items-center justify-center transition active:scale-95 ${
            floatingControlsHidden
              ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
              : 'bg-[#1C1C21]/90 border-white/14 text-[#D0D0DC] hover:text-[#F4F4F6] hover:bg-[#282830]'
          }`}
        >
          {floatingControlsHidden ? (
            <Eye className="w-[18px] h-[18px]" />
          ) : (
            <EyeOff className="w-[18px] h-[18px]" />
          )}
        </button>
      </div>

      {/* Floating Colors Button (opposite corner by default; draggable, dockable & resizable) */}
      <div
        data-studio-toolbar=""
        style={colorsStyle}
        className={`z-30 flex flex-col items-center gap-0.5 touch-none ${editHighlightClass('colors')}`}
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

        <ChevronUp
          className={`w-3.5 h-3.5 text-[#D6D6E0]/80 pointer-events-none transition-transform ${
            colorOpen ? 'rotate-180 text-[#E85D3F]' : ''
          }`}
        />
        <button
          type="button"
          onClick={onToggleColor}
          aria-label="Open Color Picker"
          aria-expanded={colorOpen}
          title="Colors — Quick Tones, Color Wheel & Swatches (hold to arrange)"
          className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-full backdrop-blur-xl border shadow-2xl flex items-center justify-center transition active:scale-95 ${
            colorOpen
              ? 'bg-[#2C2C36] border-[#E85D3F] ring-2 ring-[#E85D3F]/45'
              : 'bg-[#1C1C21]/92 border-white/14 hover:bg-[#282830]'
          }`}
        >
          <span className="relative flex items-center justify-center w-8 h-8 pointer-events-none">
            <span
              className="absolute right-0.5 bottom-0.5 w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full border border-white/70 shadow"
              style={{ backgroundColor: previousColor }}
            />
            <span
              className="relative -translate-x-0.5 -translate-y-0.5 w-6 h-6 sm:w-6.5 sm:h-6.5 rounded-full border-2 border-white/95 shadow-md"
              style={{ backgroundColor: color }}
            />
          </span>
        </button>
      </div>

      {/* 5-Slot Tool Memory Dock + Dropper (hidden when floatingControlsHidden is active, except in Layout Edit Mode) */}
      {(!floatingControlsHidden || layoutEditMode) && (
        <nav
          data-studio-toolbar=""
          aria-label="5-slot tool memory dock and dropper"
          style={dockStyle}
          className={`z-30 flex justify-center touch-none ${
            isDockVertical ? 'max-h-[82dvh]' : 'max-w-[calc(100vw-20px)]'
          } ${editHighlightClass('dock')}`}
          onPointerDown={(e) => e.stopPropagation()}
          {...makeEditDragHandlers('dock')}
        >
          {renderEditBadge('dock', 'Tool Bar')}

          <div
            className={`flex items-center gap-0.5 sm:gap-1 p-1 sm:px-1.5 rounded-2xl bg-[#1C1C21]/94 backdrop-blur-xl border border-white/12 shadow-2xl ${
              isDockVertical
                ? 'flex-col max-h-[82dvh] overflow-y-auto no-scrollbar'
                : 'flex-row max-w-full overflow-x-auto no-scrollbar'
            }`}
          >
            {/* 5 Remembered Tool Slots */}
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
              const shortLabel =
                toolId === 'blend'
                  ? blendModeType === 'watercolor'
                    ? 'Water'
                    : blendModeType === 'soften'
                    ? 'Blur'
                    : 'Smudge'
                  : info.label.split(' ')[0];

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
                      ? `${displayLabel} — tap to adjust or swap this slot`
                      : `${displayLabel} — tap to switch (tap again to adjust or swap)`
                  }
                  className={`relative min-w-[38px] sm:min-w-[48px] h-[50px] px-1 rounded-xl flex flex-col items-center justify-end pb-1 transition active:scale-95 shrink-0 ${
                    isSlotActive
                      ? 'bg-[#E85D3F]/18 ring-1 ring-[#E85D3F]/75 -translate-y-0.5'
                      : 'hover:bg-white/[0.07]'
                  }`}
                >
                  {isSlotActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 left-1/2 -translate-x-1/2 w-3.5 h-[2.5px] rounded-full bg-[#E85D3F]"
                    />
                  )}
                  <div className="h-[30px] flex items-center justify-center pointer-events-none">
                    {isUtilityTool(toolId) ? (
                      <UtilitySilhouetteIcon
                        tool={toolId}
                        active={isSlotActive}
                        className="w-[20px] sm:w-[21px] h-[30px] shrink-0"
                      />
                    ) : (
                      <ToolSilhouetteIcon
                        brush={toolId as BrushToolType}
                        active={isSlotActive}
                        className="w-[20px] sm:w-[21px] h-[30px] shrink-0"
                      />
                    )}
                  </div>
                  <span
                    className={`text-[9px] leading-none font-medium truncate max-w-[38px] sm:max-w-[44px] pointer-events-none ${
                      isSlotActive ? 'text-[#F4F4F6]' : 'text-[#A8A8B6]'
                    }`}
                  >
                    {shortLabel}
                  </span>
                </button>
              );
            })}

            <div
              className={
                isDockVertical
                  ? 'h-px w-8 bg-white/10 my-0.5 shrink-0'
                  : 'w-px h-8 bg-white/10 mx-0.5 shrink-0'
              }
            />

            {/* Eyedropper / Color Sampler */}
            <button
              type="button"
              aria-label={eyedropperActive ? 'Turn dropper off' : 'Pick color from canvas'}
              aria-pressed={eyedropperActive}
              title="Dropper — drag to sample color and release to pick"
              className={`min-w-[40px] sm:min-w-[46px] h-[50px] px-1 sm:px-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition active:scale-95 shrink-0 touch-none ${
                eyedropperActive
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#A8A8B6] hover:text-[#F4F4F6] hover:bg-white/8'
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
              <Pipette className="w-[18px] h-[18px] shrink-0 pointer-events-none" />
              <span className="text-[9px] font-medium leading-none pointer-events-none">Pick</span>
            </button>
          </div>
        </nav>
      )}
    </>
  );
};
