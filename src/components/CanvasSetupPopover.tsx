import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import { Compass, Download, Frame, Sparkles, X } from 'lucide-react';
import {
  CANVAS_BG_PRESETS,
  CanvasBgMode,
  PAPER_TEXTURE_PRESETS,
  PaperTextureMode,
  getMaxRasterLayers,
} from '../types/studio';
import { drawPaperTextureOverlay } from '../utils/paperTexture';
import { ARTIST_MODE_PROFILES, ArtistModeProfile } from '../utils/artistModes';
import {
  CopyAllStackArt,
  CopySheetArt,
  CutShearsArt,
  FlipHorizontalArt,
  FlipVerticalArt,
  MirrorViewArt,
  PasteBoardArt,
  SketchPagesArt,
} from './StudioArtIcons';

export type CanvasSetupTab = 'paper' | 'canvas';

interface CanvasSetupPopoverProps {
  open: boolean;
  initialTab?: CanvasSetupTab;
  onClose: () => void;
  modeProfile?: ArtistModeProfile;
  canvasSize: { width: number; height: number };
  layersCount: number;
  rasterLayersCount?: number;
  maxRasterLayers?: number;
  background: CanvasBgMode;
  paperTexture: PaperTextureMode;
  paperTextureStrength: number;
  activeColor: string;
  mirrorView: boolean;
  pageAssistEnabled?: boolean;
  hasClipboard: boolean;
  hasSelection: boolean;
  guidesActive: boolean;
  onChangeBackground: (bg: CanvasBgMode) => void;
  onChangePaperTexture: (texture: PaperTextureMode) => void;
  onChangePaperTextureStrength: (strength: number) => void;
  onSetupWatercolorPaper?: () => void;
  onOpenGuides: () => void;
  onFlipHorizontal: () => void;
  onFlipVertical: () => void;
  onToggleMirrorView: () => void;
  onTogglePageAssist?: () => void;
  onCut: () => void;
  onCopy: () => void;
  onCopyCanvas: () => void;
  onPaste: () => void;
  onQuickExportPng: () => void;
  onOpenExportModal: () => void;
  onUpscaleCanvas2x: () => void;
}

const PaperPreviewThumb: React.FC<{
  background: CanvasBgMode;
  paperTexture: PaperTextureMode;
  paperTextureStrength: number;
}> = ({ background, paperTexture, paperTextureStrength }) => {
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
      drawPaperTextureOverlay(
        ctx,
        paperTexture,
        background,
        w,
        h,
        Math.min(1, Math.max(0.2, paperTextureStrength * 1.1)),
        0.75
      );
    }
  }, [background, paperTexture, paperTextureStrength, isTransparent]);

  return (
    <div
      className={`w-12 h-12 rounded-xl shrink-0 overflow-hidden shadow-sm border border-black/15 ${
        isTransparent ? 'studio-checkerboard-sm' : ''
      }`}
    >
      {!isTransparent && (
        <canvas ref={canvasRef} width={96} height={96} className="w-full h-full block" />
      )}
    </div>
  );
};

export const CanvasSetupPopover: React.FC<CanvasSetupPopoverProps> = ({
  open,
  initialTab = 'paper',
  onClose,
  modeProfile = ARTIST_MODE_PROFILES.pro,
  canvasSize,
  layersCount,
  rasterLayersCount,
  maxRasterLayers,
  background,
  paperTexture,
  paperTextureStrength,
  activeColor,
  mirrorView,
  pageAssistEnabled = false,
  hasClipboard,
  hasSelection,
  guidesActive,
  onChangeBackground,
  onChangePaperTexture,
  onChangePaperTextureStrength,
  onSetupWatercolorPaper,
  onOpenGuides,
  onFlipHorizontal,
  onFlipVertical,
  onToggleMirrorView,
  onTogglePageAssist,
  onCut,
  onCopy,
  onCopyCanvas,
  onPaste,
  onQuickExportPng,
  onOpenExportModal,
  onUpscaleCanvas2x,
}) => {
  const [tab, setTab] = useState<CanvasSetupTab>(initialTab);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-35' });

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const currentPaperLabel = (() => {
    if (background === 'transparent') return 'Transparent';
    const match = CANVAS_BG_PRESETS.find(
      (p) => p.value !== 'transparent' && p.value.toUpperCase() === background.toUpperCase()
    );
    return match ? match.label : background.toUpperCase();
  })();

  const currentTextureLabel =
    PAPER_TEXTURE_PRESETS.find((t) => t.id === paperTexture)?.label ?? 'Smooth';

  const canUpscale =
    canvasSize.width < 3200 && canvasSize.height < 3200 && modeProfile.showCanvasUpscale;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2 pl-[max(8px,env(safe-area-inset-left,0px))] pr-[max(8px,env(safe-area-inset-right,0px))] pt-[max(8px,env(safe-area-inset-top,0px))] pb-[max(8px,env(safe-area-inset-bottom,0px))] sm:items-start sm:justify-center sm:p-4 sm:pt-16 bg-transparent"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('top')}
        {...fadeProps}
        role="dialog"
        aria-label="Canvas and paper settings"
        className={`w-full max-w-[min(var(--studio-panel-max-w,356px),calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] sm:w-[336px] max-h-[min(var(--studio-panel-max-h,76dvh),540px)] [@media(max-height:500px)]:max-h-[calc(100dvh-18px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] rounded-3xl bg-white/95 backdrop-blur-2xl border border-black/12 shadow-2xl flex flex-col overflow-hidden ${fadeClassName}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center shrink-0">
          <div className="w-9 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Frame className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <h2 className="text-sm font-semibold tracking-tight text-[#141418] whitespace-nowrap">
              Canvas
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-[#646472] whitespace-nowrap">
              {canvasSize.width}×{canvasSize.height}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close canvas settings"
            className="min-h-[40px] min-w-[40px] -mr-1 flex items-center justify-center rounded-xl text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean 2-Tab Switcher: Paper | Size & Flip */}
        <div className="px-3.5 pt-2.5 pb-1 shrink-0">
          <div
            role="tablist"
            aria-label="Canvas sections"
            className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#EEF0F4] border border-black/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'paper'}
              onClick={() => setTab('paper')}
              className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                tab === 'paper'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              Paper &amp; Surface
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'canvas'}
              onClick={() => setTab('canvas')}
              className={`min-h-[38px] px-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                tab === 'canvas'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              Flip, Size &amp; Save
            </button>
          </div>
        </div>

        {/* Tab Body */}
        <div className="p-3.5 space-y-3.5 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          {tab === 'paper' ? (
            <>
              {/* Live Paper Summary + Watercolor Preset */}
              <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl bg-[#F6F7F9] border border-black/10">
                <div className="flex items-center gap-3 min-w-0">
                  <PaperPreviewThumb
                    background={background}
                    paperTexture={paperTexture}
                    paperTextureStrength={paperTextureStrength}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#141418] truncate">
                      {currentPaperLabel}
                    </div>
                    <div className="text-[11px] text-[#646472] truncate">
                      {currentTextureLabel} surface
                    </div>
                  </div>
                </div>

                {onSetupWatercolorPaper && modeProfile.showPaperTextures && (
                  <button
                    type="button"
                    onClick={onSetupWatercolorPaper}
                    title="Apply warm cotton rag paper with watercolor tooth"
                    className="min-h-[36px] px-3 rounded-xl bg-[#141418] hover:bg-[#2A2A34] text-white text-[11px] font-semibold shrink-0 transition active:scale-95 whitespace-nowrap"
                  >
                    Watercolor
                  </button>
                )}
              </div>

              {/* Paper Color */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#52525E]">Paper Color</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeBackground(activeColor)}
                      title={`Set paper color to active brush color (${activeColor})`}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[#F6F7F9] hover:bg-[#ECEEF2] border border-black/10 text-[11px] font-medium text-[#141418] flex items-center gap-1.5 transition whitespace-nowrap"
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/25"
                        style={{ backgroundColor: activeColor }}
                      />
                      <span>Use Brush</span>
                    </button>

                    <label
                      className="relative min-h-[34px] px-2.5 rounded-lg bg-[#F6F7F9] hover:bg-[#ECEEF2] border border-black/12 text-[11px] font-mono text-[#141418] flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                      title="Pick any custom paper color"
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full border border-black/25 shrink-0 ${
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
                            : 'border-black/15 hover:border-black/40'
                        }`}
                        style={
                          opt.value === 'transparent' ? undefined : { backgroundColor: opt.value }
                        }
                      />
                    );
                  })}
                </div>
              </div>

              {/* Paper Texture & Tooth Depth */}
              {modeProfile.showPaperTextures && (
                <div className="space-y-2 pt-2 border-t border-black/[0.08]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#52525E]">Paper Texture</span>
                    <span className="text-[11px] text-[#646472]">{currentTextureLabel}</span>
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
                              ? 'bg-[#E85D3F]/14 border-[#E85D3F]/70 text-[#141418]'
                              : 'bg-[#F6F7F9] hover:bg-[#ECEEF2] border-black/10 text-[#52525E]'
                          }`}
                        >
                          <div className="text-xs font-semibold truncate text-[#141418]">
                            {preset.label}
                          </div>
                          <div className="text-[10.5px] text-[#646472] truncate">{preset.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  {paperTexture !== 'smooth' && (
                    <div className="pt-1">
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-[11px] font-medium text-[#52525E]">
                          Paper Tooth Depth
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-[#C84023]">
                          {Math.round((paperTextureStrength / 1.35) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={135}
                        step={5}
                        value={Math.round(paperTextureStrength * 100)}
                        onChange={(e) =>
                          onChangePaperTextureStrength(Number(e.target.value) / 100)
                        }
                        aria-label="Paper tooth strength"
                        className="w-full studio-slider h-6"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Quick Link to Drawing Guides */}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGuides();
                }}
                className={`w-full min-h-[44px] px-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between transition active:scale-[0.99] ${
                  guidesActive
                    ? 'bg-[#E85D3F]/12 border-[#E85D3F]/45 text-[#141418]'
                    : 'bg-[#F6F7F9] hover:bg-[#ECEEF2] border-black/10 text-[#141418]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Compass
                    className={`w-4 h-4 ${guidesActive ? 'text-[#E85D3F]' : 'text-[#646472]'}`}
                  />
                  <span>Grid, Symmetry, Perspective &amp; Ruler</span>
                </span>
                <span className="text-[11px] font-semibold text-[#C84023]">
                  {guidesActive ? 'Active' : 'Open'}
                </span>
              </button>
            </>
          ) : (
            <div className="space-y-3">
              {/* Orientation & View */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#52525E]">Orientation &amp; View</span>
                  <span className="text-[#646472]">Whole Canvas</span>
                </div>
                <div
                  className={`grid gap-1.5 ${
                    onTogglePageAssist && modeProfile.showPageAssist
                      ? 'grid-cols-4'
                      : 'grid-cols-3'
                  }`}
                >
                  <button
                    type="button"
                    onClick={onFlipHorizontal}
                    className="min-h-[64px] px-1.5 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.05] border border-black/10 flex flex-col items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <span className="w-9 h-9 rounded-full bg-[#E85D3F]/12 border border-[#E85D3F]/25 flex items-center justify-center">
                      <FlipHorizontalArt className="w-6 h-6" />
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#141418] whitespace-nowrap">
                      Flip H
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onFlipVertical}
                    className="min-h-[64px] px-1.5 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.05] border border-black/10 flex flex-col items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <span className="w-9 h-9 rounded-full bg-[#E85D3F]/12 border border-[#E85D3F]/25 flex items-center justify-center">
                      <FlipVerticalArt className="w-6 h-6" />
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#141418] whitespace-nowrap">
                      Flip V
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={mirrorView}
                    onClick={onToggleMirrorView}
                    className={`min-h-[64px] px-1.5 py-2 rounded-2xl border flex flex-col items-center justify-center gap-1.5 transition active:scale-95 ${
                      mirrorView
                        ? 'bg-[#E85D3F]/15 border-[#E85D3F]/70'
                        : 'bg-[#F6F7F9] hover:bg-black/[0.05] border-black/10'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-full flex items-center justify-center border ${
                        mirrorView
                          ? 'bg-[#E85D3F] border-[#E85D3F]'
                          : 'bg-sky-500/12 border-sky-600/25'
                      }`}
                    >
                      <MirrorViewArt className="w-6 h-6" active={mirrorView} />
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#141418] whitespace-nowrap">
                      {mirrorView ? 'Mirror On' : 'Mirror'}
                    </span>
                  </button>

                  {onTogglePageAssist && modeProfile.showPageAssist && (
                    <button
                      type="button"
                      aria-pressed={pageAssistEnabled}
                      onClick={() => {
                        onTogglePageAssist();
                        if (!pageAssistEnabled) onClose();
                      }}
                      className={`min-h-[64px] px-1.5 py-2 rounded-2xl border flex flex-col items-center justify-center gap-1.5 transition active:scale-95 ${
                        pageAssistEnabled
                          ? 'bg-[#E85D3F]/15 border-[#E85D3F]/70'
                          : 'bg-[#F6F7F9] hover:bg-black/[0.05] border-black/10'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-full flex items-center justify-center border ${
                          pageAssistEnabled
                            ? 'bg-[#E85D3F] border-[#E85D3F]'
                            : 'bg-amber-500/12 border-amber-600/25'
                        }`}
                      >
                        <SketchPagesArt className="w-6 h-6" active={pageAssistEnabled} />
                      </span>
                      <span className="text-[10.5px] font-semibold text-[#141418] whitespace-nowrap">
                        {pageAssistEnabled ? 'Pages On' : 'Pages'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Clipboard */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#52525E]">Clipboard</span>
                  <span className="text-[#646472]">
                    {hasSelection ? 'Selection' : 'Active Layer'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onCut();
                      onClose();
                    }}
                    className="min-h-[62px] px-1 py-1.5 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.05] border border-black/10 flex flex-col items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <span className="w-9 h-9 rounded-full bg-rose-500/12 border border-rose-500/25 flex items-center justify-center">
                      <CutShearsArt className="w-6 h-6" />
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#141418]">Cut</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onCopy();
                      onClose();
                    }}
                    className="min-h-[62px] px-1 py-1.5 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.05] border border-black/10 flex flex-col items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <span className="w-9 h-9 rounded-full bg-violet-500/12 border border-violet-500/25 flex items-center justify-center">
                      <CopySheetArt className="w-6 h-6" />
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#141418]">Copy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onCopyCanvas();
                      onClose();
                    }}
                    className="min-h-[62px] px-1 py-1.5 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.05] border border-black/10 flex flex-col items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <span className="w-9 h-9 rounded-full bg-sky-500/12 border border-sky-500/25 flex items-center justify-center">
                      <CopyAllStackArt className="w-6 h-6" />
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#141418]">Copy All</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onPaste();
                      onClose();
                    }}
                    disabled={!hasClipboard}
                    className="min-h-[62px] px-1 py-1.5 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.05] disabled:opacity-35 border border-black/10 flex flex-col items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <span className="w-9 h-9 rounded-full bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center">
                      <PasteBoardArt className="w-6 h-6" />
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#141418]">Paste</span>
                  </button>
                </div>
              </div>

              {/* Export & Resolution */}
              <div className="space-y-2 pt-0.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onQuickExportPng();
                      onClose();
                    }}
                    className="min-h-[44px] px-3 rounded-2xl bg-gradient-to-b from-[#F0684A] to-[#DC5234] hover:brightness-105 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-lg shadow-[#E85D3F]/20 transition active:scale-[0.98]"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>Save PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenExportModal();
                    }}
                    className="min-h-[44px] px-3 rounded-2xl bg-[#F3F4F6] hover:bg-black/[0.08] border border-black/10 text-xs font-semibold text-[#141418] flex items-center justify-center transition active:scale-[0.98]"
                  >
                    <span>Export &amp; Size</span>
                  </button>
                </div>

                <div className="px-3 py-2 rounded-2xl bg-[#F3F4F6] border border-black/10 flex items-center justify-between gap-2">
                  <div className="text-[11px] font-mono tabular-nums text-[#52525E]">
                    <span className="text-[#141418] font-semibold">
                      {canvasSize.width} × {canvasSize.height}
                    </span>{' '}
                    · {rasterLayersCount ?? layersCount}/
                    {maxRasterLayers ?? getMaxRasterLayers(canvasSize.width, canvasSize.height)} layers
                  </div>
                  {canUpscale && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpscaleCanvas2x();
                        onClose();
                      }}
                      className="min-h-[30px] px-2.5 rounded-xl bg-[#E85D3F]/14 hover:bg-[#E85D3F]/24 border border-[#E85D3F]/45 text-[11px] font-semibold text-[#C84023] flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>2× HD</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
