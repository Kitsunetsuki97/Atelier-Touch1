import React from 'react';
import {
  Brush,
  FlipHorizontal2,
  Layers,
  Maximize2,
  Move,
  PenTool,
  Redo2,
  SlidersHorizontal,
  Type,
  Undo2,
  Users,
} from 'lucide-react';
import { ARTIST_MODE_PROFILES, ArtistModeProfile } from '../utils/artistModes';

interface DesktopStudioRailProps {
  visible: boolean;
  modeProfile?: ArtistModeProfile;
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
  animationAssistOpen?: boolean;
  cloudSignedIn?: boolean;
  onOpenBrushStudio: () => void;
  onOpenBrushLibrary: () => void;
  onToggleLayers: () => void;
  onToggleColor: () => void;
  onStartTransform: () => void;
  onToggleSymmetry: () => void;
  onOpenPrecisionTools?: () => void;
  onOpenTextTool?: () => void;
  onToggleAnimationAssist?: () => void;
  onOpenTimelapse?: () => void;
  onOpenCloudSync?: () => void;
  onToggleVideos?: () => void;
  onOpenExport: () => void;
  collabConnected?: boolean;
  collabUnreadCount?: number;
  onOpenCollab?: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFitCanvas: () => void;
}

/**
 * Streamlined Adaptive Desktop Quick-Access Studio Rail
 * Keeps only core canvas-adjacent drawing & transform tools so the rail always fits
 * comfortably inside laptop and desktop viewports with zero vertical clipping.
 * Secondary studio modes (Animation, Time-Lapse, Cloud Sync, Videos, Export) live
 * cleanly inside the organized top Studio Menu.
 */
export const DesktopStudioRail: React.FC<DesktopStudioRailProps> = ({
  visible,
  modeProfile = ARTIST_MODE_PROFILES.pro,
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
  onOpenBrushStudio,
  onOpenBrushLibrary,
  onToggleLayers,
  onToggleColor,
  onStartTransform,
  onToggleSymmetry,
  onOpenPrecisionTools,
  onOpenTextTool,
  collabConnected = false,
  collabUnreadCount = 0,
  onOpenCollab,
  onUndo,
  onRedo,
  onFitCanvas,
}) => {
  if (!visible) return null;

  const sideClass = side === 'left' ? 'left-3' : 'right-3';

  const monoDrop =
    'drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(20,20,24,0.18)]';
  const btnBase = `relative w-10 h-10 flex items-center justify-center text-[#141418] hover:scale-115 active:scale-90 transition shrink-0 ${monoDrop}`;

  return (
    <aside
      data-studio-toolbar
      aria-label="Desktop studio quick-access rail"
      className={`fixed ${sideClass} top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1 select-none max-h-[calc(100dvh-116px)] overflow-y-auto no-scrollbar`}
      style={dockOffsetPx > 0 ? { [side]: `${12 + dockOffsetPx}px` } : undefined}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Core Painting Controls */}
      {modeProfile.showBrushStudio && (
        <button
          type="button"
          onClick={onOpenBrushStudio}
          title="Brush Shader Studio"
          aria-label="Open Brush Shader Studio"
          className={`${btnBase} ${brushStudioOpen ? 'scale-115' : ''}`}
        >
          <SlidersHorizontal className="w-[19px] h-[19px]" />
          {brushStudioOpen && (
            <span className="absolute right-0.5 w-1.5 h-1.5 rounded-full bg-[#141418] border border-white/90" />
          )}
        </button>
      )}

      <button
        type="button"
        onClick={onOpenBrushLibrary}
        title="Brush Library & .ABR Packs"
        aria-label="Open Brush Library"
        className={`${btnBase} ${brushLibraryOpen ? 'scale-115' : ''}`}
      >
        <Brush className="w-[19px] h-[19px]" />
        {brushLibraryOpen && (
          <span className="absolute right-0.5 w-1.5 h-1.5 rounded-full bg-[#141418] border border-white/90" />
        )}
      </button>

      <button
        type="button"
        onClick={onToggleLayers}
        title={`Layers (${layerCount})`}
        aria-label="Toggle Layers panel"
        className={`${btnBase} ${layersOpen ? 'scale-115' : ''}`}
      >
        <Layers className="w-[19px] h-[19px]" />
        <span className="absolute bottom-0.5 right-0.5 text-[9.5px] font-mono tabular-nums font-bold text-[#141418] leading-none">
          {layerCount}
        </span>
      </button>

      <button
        type="button"
        onClick={onToggleColor}
        title="Color Picker"
        aria-label="Toggle Color Picker"
        className={`relative w-10 h-10 flex items-center justify-center hover:scale-110 active:scale-90 transition shrink-0 ${
          colorOpen ? 'scale-110' : ''
        }`}
      >
        <span
          className="w-6 h-6 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(20,20,24,0.38),0_2px_6px_rgba(20,20,24,0.2)]"
          style={{ backgroundColor: activeColor }}
        />
      </button>

      <div className="h-1.5 shrink-0" />

      {/* Precision Geometry, Text & Transform */}
      {onOpenPrecisionTools && modeProfile.showPrecisionShapes && (
        <button
          type="button"
          onClick={onOpenPrecisionTools}
          title="Line, Curve, Shapes & Gradient (U / P / G)"
          aria-label="Open Line, Curve, Shapes & Gradient Tools"
          className={btnBase}
        >
          <PenTool className="w-[19px] h-[19px]" />
        </button>
      )}

      {onOpenTextTool && (
        <button
          type="button"
          onClick={onOpenTextTool}
          title="Add Text Layer"
          aria-label="Add Text Layer"
          className={btnBase}
        >
          <Type className="w-[19px] h-[19px]" />
        </button>
      )}

      <button
        type="button"
        onClick={onStartTransform}
        title="Transform Layer (V)"
        aria-label="Transform active layer"
        className={btnBase}
      >
        <Move className="w-[19px] h-[19px]" />
      </button>

      <button
        type="button"
        onClick={onToggleSymmetry}
        title="Toggle Symmetry Guide"
        aria-label="Toggle Symmetry Guide"
        className={`${btnBase} ${symmetryActive ? 'scale-115' : ''}`}
      >
        <FlipHorizontal2 className="w-[19px] h-[19px]" />
        {symmetryActive && (
          <span className="absolute right-0.5 w-1.5 h-1.5 rounded-full bg-[#141418] border border-white/90" />
        )}
      </button>

      {onOpenCollab && (
        <button
          type="button"
          onClick={onOpenCollab}
          title="2-Person Shared Canvas & Chat"
          aria-label="Open 2-Person Shared Canvas and Chat"
          className={`${btnBase} ${collabConnected ? 'text-[#E85D3F]' : ''}`}
        >
          <Users className="w-[19px] h-[19px]" />
          {collabUnreadCount > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#E85D3F] text-white text-[9.5px] font-bold flex items-center justify-center border border-white">
              {collabUnreadCount > 9 ? '9+' : collabUnreadCount}
            </span>
          ) : collabConnected ? (
            <span className="absolute right-0.5 top-1 w-2 h-2 rounded-full bg-emerald-500 border border-white" />
          ) : null}
        </button>
      )}

      <div className="h-1.5 shrink-0" />

      {/* History & Viewport */}
      <button
        type="button"
        disabled={!canUndo}
        onClick={onUndo}
        title="Undo (Ctrl+Z)"
        aria-label="Undo"
        className={`${btnBase} disabled:opacity-30 disabled:pointer-events-none`}
      >
        <Undo2 className="w-[19px] h-[19px]" />
      </button>

      <button
        type="button"
        disabled={!canRedo}
        onClick={onRedo}
        title="Redo (Ctrl+Shift+Z)"
        aria-label="Redo"
        className={`${btnBase} disabled:opacity-30 disabled:pointer-events-none`}
      >
        <Redo2 className="w-[19px] h-[19px]" />
      </button>

      <button
        type="button"
        onClick={onFitCanvas}
        title="Fit Canvas to Viewport (0)"
        aria-label={`Zoom ${zoomPercent}%. Click to fit canvas.`}
        className={`w-10 min-h-[34px] text-[10px] font-mono tabular-nums font-bold text-[#141418] hover:scale-110 active:scale-90 flex flex-col items-center justify-center gap-0.5 transition shrink-0 ${monoDrop}`}
      >
        <Maximize2 className="w-3.5 h-3.5 text-[#141418]" />
        <span>{zoomPercent}%</span>
      </button>
    </aside>
  );
};
