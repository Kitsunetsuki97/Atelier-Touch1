import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { getPanelMotionProps } from './PanelMotion';
import {
  ChevronDown,
  ChevronUp,
  Clipboard,
  Eye,
  EyeOff,
  GripHorizontal,
  Hand,
  Maximize2,
  Pipette,
  Redo2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface SingleTouchCompanionProps {
  open: boolean;
  panModeActive: boolean;
  eyedropperActive: boolean;
  panelsHidden: boolean;
  zoomPercent: number;
  rotationDeg: number;
  canUndo: boolean;
  canRedo: boolean;
  onTogglePanMode: () => void;
  onZoomStep: (factor: number) => void;
  onRotateStep: (deltaDeg: number) => void;
  onResetRotation: () => void;
  onFitScreen: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleEyedropper: () => void;
  onOpenCopyPaste: () => void;
  onOpenQuickMenu: () => void;
  onToggleFullscreen: () => void;
  onClose: () => void;
}

export const SingleTouchCompanion: React.FC<SingleTouchCompanionProps> = ({
  open,
  panModeActive,
  eyedropperActive,
  panelsHidden,
  zoomPercent,
  rotationDeg,
  canUndo,
  canRedo,
  onTogglePanMode,
  onZoomStep,
  onRotateStep,
  onResetRotation,
  onFitScreen,
  onUndo,
  onRedo,
  onToggleEyedropper,
  onOpenCopyPaste,
  onOpenQuickMenu,
  onToggleFullscreen,
  onClose,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 84, y: 84 };
    return {
      x: Math.max(16, Math.min(window.innerWidth - 236, 76)),
      y: 76,
    };
  });

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const repeatTimerRef = useRef<number | null>(null);
  const repeatIntervalRef = useRef<number | null>(null);

  const stopRepeat = () => {
    if (repeatTimerRef.current !== null) {
      window.clearTimeout(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }
    if (repeatIntervalRef.current !== null) {
      window.clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopRepeat();
  }, []);

  const startHoldRepeat = (action: () => void) => {
    stopRepeat();
    action();
    repeatTimerRef.current = window.setTimeout(() => {
      repeatIntervalRef.current = window.setInterval(action, 110);
    }, 360);
  };

  const clampPosition = (nx: number, ny: number) => {
    const w = collapsed ? 132 : 220;
    const h = collapsed ? 46 : 254;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    return {
      x: Math.max(8, Math.min(maxX, nx)),
      y: Math.max(8, Math.min(maxY, ny)),
    };
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          {...getPanelMotionProps('center')}
          data-studio-toolbar=""
          className="fixed z-40 select-none touch-none"
          style={{ left: pos.x, top: pos.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
      <div
        className={`rounded-2xl bg-white/95 backdrop-blur-xl border border-black/12 shadow-2xl overflow-hidden transition-[width] duration-150 ${
          collapsed ? 'w-[132px]' : 'w-[218px]'
        }`}
      >
        {/* Draggable Top Bar */}
        <div
          className="flex items-center justify-between gap-1 px-2 py-1.5 bg-[#F3F4F6] border-b border-black/10 cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            dragRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              origX: pos.x,
              origY: pos.y,
            };
          }}
          onPointerMove={(e) => {
            const d = dragRef.current;
            if (!d || d.pointerId !== e.pointerId) return;
            setPos(clampPosition(d.origX + (e.clientX - d.startX), d.origY + (e.clientY - d.startY)));
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <GripHorizontal className="w-3.5 h-3.5 text-[#646472] shrink-0" />
            <span className="text-[11px] font-semibold text-[#141418] truncate">
              {collapsed ? 'Touch' : 'Single Touch'}
            </span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'Expand Single Touch Companion' : 'Collapse Single Touch Companion'}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] transition"
            >
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Hide Single Touch Companion"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="p-2 space-y-1.5">
            {/* Row 1: Undo / Redo + Move Canvas Mode */}
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                disabled={!canUndo}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (canUndo) startHoldRepeat(onUndo);
                }}
                onPointerUp={stopRepeat}
                onPointerCancel={stopRepeat}
                onPointerLeave={stopRepeat}
                aria-label="Undo (hold for rapid undo)"
                title="Undo (hold for rapid undo)"
                className="min-h-[40px] rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] disabled:opacity-30 text-[#141418] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="text-[9.5px] font-medium">Undo</span>
              </button>

              <button
                type="button"
                disabled={!canRedo}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (canRedo) startHoldRepeat(onRedo);
                }}
                onPointerUp={stopRepeat}
                onPointerCancel={stopRepeat}
                onPointerLeave={stopRepeat}
                aria-label="Redo (hold for rapid redo)"
                title="Redo (hold for rapid redo)"
                className="min-h-[40px] rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] disabled:opacity-30 text-[#141418] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
              >
                <Redo2 className="w-3.5 h-3.5" />
                <span className="text-[9.5px] font-medium">Redo</span>
              </button>

              <button
                type="button"
                onClick={onTogglePanMode}
                aria-pressed={panModeActive}
                title="Single-finger pan canvas mode"
                className={`min-h-[40px] rounded-xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
                  panModeActive
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418]'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
                <span className="text-[9.5px] font-medium">Move</span>
              </button>
            </div>

            {/* Row 2: Zoom Out / Fit Screen / Zoom In */}
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => onZoomStep(0.8)}
                aria-label="Zoom out"
                title="Zoom out"
                className="min-h-[38px] rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex items-center justify-center active:scale-95 transition"
              >
                <ZoomOut className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onFitScreen}
                aria-label={`Zoom ${zoomPercent}%. Tap to fit canvas.`}
                title="Fit canvas to screen"
                className="min-h-[38px] rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex flex-col items-center justify-center active:scale-95 transition"
              >
                <Maximize2 className="w-3 h-3 text-[#E85D3F]" />
                <span className="text-[9.5px] font-mono tabular-nums text-[#52525E]">
                  {zoomPercent}%
                </span>
              </button>

              <button
                type="button"
                onClick={() => onZoomStep(1.25)}
                aria-label="Zoom in"
                title="Zoom in"
                className="min-h-[38px] rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex items-center justify-center active:scale-95 transition"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            {/* Row 3: Rotate CCW / Reset Angle / Rotate CW */}
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => onRotateStep(-15)}
                aria-label="Rotate canvas 15 degrees counter-clockwise"
                title="Rotate -15°"
                className="min-h-[38px] rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex items-center justify-center active:scale-95 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onResetRotation}
                title="Reset canvas rotation to 0°"
                className={`min-h-[38px] rounded-xl font-mono tabular-nums text-[11px] flex items-center justify-center active:scale-95 transition ${
                  rotationDeg !== 0
                    ? 'bg-[#E85D3F]/14 text-[#C84023] border border-[#E85D3F]/50 font-semibold'
                    : 'bg-[#F3F4F6] hover:bg-black/[0.08] text-[#52525E]'
                }`}
              >
                {rotationDeg}°
              </button>

              <button
                type="button"
                onClick={() => onRotateStep(15)}
                aria-label="Rotate canvas 15 degrees clockwise"
                title="Rotate +15°"
                className="min-h-[38px] rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex items-center justify-center active:scale-95 transition"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Row 4: Eyedropper / Copy-Paste / QuickMenu / Fullscreen */}
            <div className="grid grid-cols-4 gap-1 pt-1 border-t border-black/10">
              <button
                type="button"
                onClick={onToggleEyedropper}
                aria-pressed={eyedropperActive}
                title="Toggle Eyedropper"
                className={`min-h-[38px] rounded-xl flex items-center justify-center active:scale-95 transition ${
                  eyedropperActive
                    ? 'bg-[#E85D3F] text-white'
                    : 'bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418]'
                }`}
              >
                <Pipette className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onOpenCopyPaste}
                title="Copy & Paste Menu"
                className="min-h-[38px] rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex items-center justify-center active:scale-95 transition"
              >
                <Clipboard className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onOpenQuickMenu}
                title="Open QuickMenu"
                className="min-h-[38px] rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#E85D3F] flex items-center justify-center active:scale-95 transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onToggleFullscreen}
                title={panelsHidden ? 'Show UI' : 'Fullscreen (Hide UI)'}
                className={`min-h-[38px] rounded-xl flex items-center justify-center active:scale-95 transition ${
                  panelsHidden
                    ? 'bg-[#E85D3F] text-white'
                    : 'bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418]'
                }`}
              >
                {panelsHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
