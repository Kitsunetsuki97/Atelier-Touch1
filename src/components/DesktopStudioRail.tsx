import React from 'react';
import {
  Brush,
  Download,
  FlipHorizontal2,
  Layers,
  Maximize2,
  Move,
  Play,
  Redo2,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';

interface DesktopStudioRailProps {
  visible: boolean;
  side: 'left' | 'right';
  dockOffsetPx?: number;
  activeColor: string;
  layerCount: number;
  zoomPercent: number;
  canUndo: boolean;
  canRedo: boolean;
  brushStudioOpen: boolean;
  brushLibraryOpen: boolean;
  layersOpen: boolean;
  colorOpen: boolean;
  symmetryActive: boolean;
  videosOpen?: boolean;
  onOpenBrushStudio: () => void;
  onOpenBrushLibrary: () => void;
  onToggleLayers: () => void;
  onToggleColor: () => void;
  onStartTransform: () => void;
  onToggleSymmetry: () => void;
  onToggleVideos?: () => void;
  onOpenExport: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFitCanvas: () => void;
}

/**
 * Phase 4: Adaptive Desktop / Web PWA Docked Studio Rail
 * Appears automatically on widescreen desktop viewports (>= 1040px) opposite the
 * brush size/opacity rail, giving instant 1-click access to Brush Shader Studio,
 * Brush Library, Layers, Color, Transform, Symmetry, Export, Undo/Redo, and Fit.
 */
export const DesktopStudioRail: React.FC<DesktopStudioRailProps> = ({
  visible,
  side,
  dockOffsetPx = 0,
  activeColor,
  layerCount,
  zoomPercent,
  canUndo,
  canRedo,
  brushStudioOpen,
  brushLibraryOpen,
  layersOpen,
  colorOpen,
  symmetryActive,
  videosOpen = false,
  onOpenBrushStudio,
  onOpenBrushLibrary,
  onToggleLayers,
  onToggleColor,
  onStartTransform,
  onToggleSymmetry,
  onToggleVideos,
  onOpenExport,
  onUndo,
  onRedo,
  onFitCanvas,
}) => {
  if (!visible) return null;

  const sideClass = side === 'left' ? 'left-3' : 'right-3';

  const btnBase =
    'relative w-10 h-10 rounded-xl flex items-center justify-center transition active:scale-95';

  return (
    <aside
      data-studio-toolbar
      aria-label="Desktop studio quick-access rail"
      className={`fixed ${sideClass} top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1 p-1.5 rounded-2xl bg-[#1C1C21]/92 backdrop-blur-xl border border-white/10 shadow-2xl select-none`}
      style={dockOffsetPx > 0 ? { [side]: `${12 + dockOffsetPx}px` } : undefined}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onOpenBrushStudio}
        title="Brush Shader Studio"
        aria-label="Open Brush Shader Studio"
        className={`${btnBase} ${
          brushStudioOpen
            ? 'bg-[#E85D3F] text-white shadow-sm'
            : 'text-[#D4D4DC] hover:text-white hover:bg-white/10'
        }`}
      >
        <SlidersHorizontal className="w-[18px] h-[18px]" />
      </button>

      <button
        type="button"
        onClick={onOpenBrushLibrary}
        title="Brush Library & .ABR Packs"
        aria-label="Open Brush Library"
        className={`${btnBase} ${
          brushLibraryOpen
            ? 'bg-[#E85D3F] text-white shadow-sm'
            : 'text-[#D4D4DC] hover:text-white hover:bg-white/10'
        }`}
      >
        <Brush className="w-[18px] h-[18px]" />
      </button>

      <button
        type="button"
        onClick={onToggleLayers}
        title={`Layers (${layerCount})`}
        aria-label="Toggle Layers panel"
        className={`${btnBase} ${
          layersOpen
            ? 'bg-[#E85D3F] text-white shadow-sm'
            : 'text-[#D4D4DC] hover:text-white hover:bg-white/10'
        }`}
      >
        <Layers className="w-[18px] h-[18px]" />
        <span className="absolute -bottom-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-md bg-[#121216] border border-white/15 text-[9.5px] font-mono tabular-nums font-semibold text-[#E4E4EE] flex items-center justify-center">
          {layerCount}
        </span>
      </button>

      <button
        type="button"
        onClick={onToggleColor}
        title="Color Picker"
        aria-label="Toggle Color Picker"
        className={`${btnBase} ${
          colorOpen
            ? 'ring-2 ring-[#E85D3F] bg-white/10'
            : 'hover:bg-white/10'
        }`}
      >
        <span
          className="w-5 h-5 rounded-full border-2 border-white/80 shadow-inner"
          style={{ backgroundColor: activeColor }}
        />
      </button>

      <div className="w-6 h-px bg-white/10 my-0.5" />

      <button
        type="button"
        onClick={onStartTransform}
        title="Transform Layer (V)"
        aria-label="Transform active layer"
        className={`${btnBase} text-[#D4D4DC] hover:text-white hover:bg-white/10`}
      >
        <Move className="w-[18px] h-[18px]" />
      </button>

      <button
        type="button"
        onClick={onToggleSymmetry}
        title="Toggle Symmetry Guide"
        aria-label="Toggle Symmetry Guide"
        className={`${btnBase} ${
          symmetryActive
            ? 'bg-[#E85D3F]/22 text-[#E85D3F] border border-[#E85D3F]/45'
            : 'text-[#D4D4DC] hover:text-white hover:bg-white/10'
        }`}
      >
        <FlipHorizontal2 className="w-[18px] h-[18px]" />
      </button>

      {onToggleVideos && (
        <button
          type="button"
          onClick={onToggleVideos}
          title="Art Inspiration Videos"
          aria-label="Toggle Art Inspiration Videos"
          className={`${btnBase} ${
            videosOpen
              ? 'bg-[#E85D3F] text-white shadow-sm'
              : 'text-[#D4D4DC] hover:text-white hover:bg-white/10'
          }`}
        >
          <Play className="w-[18px] h-[18px]" />
        </button>
      )}

      <button
        type="button"
        onClick={onOpenExport}
        title="Export Artwork (PNG / JPEG / PSD / WebM)"
        aria-label="Open Export Dialog"
        className={`${btnBase} text-[#D4D4DC] hover:text-white hover:bg-white/10`}
      >
        <Download className="w-[18px] h-[18px]" />
      </button>

      <div className="w-6 h-px bg-white/10 my-0.5" />

      <button
        type="button"
        disabled={!canUndo}
        onClick={onUndo}
        title="Undo (Ctrl+Z)"
        aria-label="Undo"
        className={`${btnBase} text-[#D4D4DC] hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none`}
      >
        <Undo2 className="w-[18px] h-[18px]" />
      </button>

      <button
        type="button"
        disabled={!canRedo}
        onClick={onRedo}
        title="Redo (Ctrl+Shift+Z)"
        aria-label="Redo"
        className={`${btnBase} text-[#D4D4DC] hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none`}
      >
        <Redo2 className="w-[18px] h-[18px]" />
      </button>

      <button
        type="button"
        onClick={onFitCanvas}
        title="Fit Canvas to Viewport (0)"
        aria-label={`Zoom ${zoomPercent}%. Click to fit canvas.`}
        className="w-10 min-h-[34px] rounded-xl bg-white/[0.04] hover:bg-white/10 text-[10px] font-mono tabular-nums font-semibold text-[#B4B4C2] hover:text-white flex flex-col items-center justify-center gap-0.5 transition"
      >
        <Maximize2 className="w-3 h-3 text-[#E85D3F]" />
        <span>{zoomPercent}%</span>
      </button>
    </aside>
  );
};
