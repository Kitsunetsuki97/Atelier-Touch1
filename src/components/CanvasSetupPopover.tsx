import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import {
  ArrowLeftRight,
  Compass,
  Download,
  ExternalLink,
  Frame,
  Lock,
  RotateCw,
  Sparkles,
  Unlock,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  CANVAS_BG_PRESETS,
  CanvasBgMode,
  PAPER_TEXTURE_PRESETS,
  PaperTextureMode,
  getMaxRasterLayers,
} from '../types/studio';
import { drawPaperTextureOverlay, drawSurfaceReliefOverlay } from '../utils/paperTexture';
import {
  PAPER_ASSET_MANIFEST,
  isCustomPaperHeightmapLoaded,
  registerLocalPaperFile,
  subscribePaperHeightmapLoaded,
} from '../assets/textures/paperManifest';
import { CC0_TEXTURE_AND_BRUSH_SOURCES } from '../data/cc0Resources';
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
  paperReliefEnabled?: boolean;
  paperReliefIntensity?: number;
  paperReliefOnExport?: boolean;
  useCanvasPaperAsBrushGrain?: boolean;
  activeColor: string;
  mirrorView: boolean;
  lockRotation?: boolean;
  lockZoom?: boolean;
  pageAssistEnabled?: boolean;
  hasClipboard: boolean;
  hasSelection: boolean;
  guidesActive: boolean;
  onChangeBackground: (bg: CanvasBgMode) => void;
  onChangePaperTexture: (texture: PaperTextureMode) => void;
  onChangePaperTextureStrength: (strength: number) => void;
  onTogglePaperRelief?: (enabled: boolean) => void;
  onChangePaperReliefIntensity?: (intensity: number) => void;
  onTogglePaperReliefOnExport?: (enabled: boolean) => void;
  onToggleUseCanvasPaperAsBrushGrain?: (enabled: boolean) => void;
  onSetupWatercolorPaper?: () => void;
  onOpenGuides: () => void;
  onFlipHorizontal: () => void;
  onFlipVertical: () => void;
  onToggleMirrorView: () => void;
  onToggleLockRotation?: () => void;
  onToggleLockZoom?: () => void;
  onTogglePageAssist?: () => void;
  onCut: () => void;
  onCopy: () => void;
  onCopyCanvas: () => void;
  onPaste: () => void;
  onQuickExportPng: () => void;
  onOpenExportModal: () => void;
  onUpscaleCanvas2x: () => void;
  onResizeCanvas?: (width: number, height: number) => void;
}

interface DimensionAspectPreset {
  id: string;
  label: string;
  ratio: string;
  width: number;
  height: number;
}

const CANVAS_DIMENSION_PRESETS: DimensionAspectPreset[] = [
  { id: 'square', label: 'Square', ratio: '1:1', width: 2048, height: 2048 },
  { id: 'portrait', label: 'Portrait', ratio: '3:4', width: 1536, height: 2048 },
  { id: 'landscape', label: 'Landscape', ratio: '4:3', width: 2048, height: 1536 },
  { id: '4k', label: '4K UHD', ratio: '16:9', width: 3840, height: 2160 },
];

const MIN_CANVAS_DIM = 256;
const MAX_CANVAS_DIM = 4096;

const PaperPreviewThumb: React.FC<{
  background: CanvasBgMode;
  paperTexture: PaperTextureMode;
  paperTextureStrength: number;
  version?: number;
}> = ({ background, paperTexture, paperTextureStrength, version = 0 }) => {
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
      drawSurfaceReliefOverlay(ctx, paperTexture, background, w, h, 0.35, 0.75);
    }
  }, [background, paperTexture, paperTextureStrength, isTransparent, version]);

  return (
    <div
      data-keep-light=""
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

const PaperTextureRow: React.FC<{
  mode: PaperTextureMode;
  label: string;
  desc: string;
  active: boolean;
  isCustom: boolean;
  version: number;
  onClick: () => void;
}> = ({ mode, label, desc, active, isCustom, version, onClick }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDark =
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#F7F3EA';
    ctx.fillRect(0, 0, w, h);
    if (mode !== 'smooth') {
      drawPaperTextureOverlay(ctx, mode, '#F7F3EA', w, h, 0.96, 0.55);
      drawSurfaceReliefOverlay(ctx, mode, '#F7F3EA', w, h, 0.48, 0.55);
    }
  }, [mode, version]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      data-keep-light=""
      className={`relative w-full h-[52px] rounded-xl overflow-hidden border text-left flex items-center transition active:scale-[0.99] ${
        active ? 'border-black/30 shadow-sm' : 'border-black/12 hover:border-black/25'
      }`}
    >
      <canvas
        ref={canvasRef}
        width={480}
        height={104}
        className="absolute inset-0 w-full h-full object-cover block"
      />
      <span
        aria-hidden="true"
        className={`relative z-10 w-[5px] h-full shrink-0 transition-opacity ${
          active ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ backgroundColor: isDark ? '#E85D3F' : '#141418' }}
      />
      <div className="relative z-10 flex-1 min-w-0 px-3.5 flex items-center justify-between gap-2 bg-gradient-to-r from-[#F7F3EA]/78 via-[#F7F3EA]/35 to-transparent h-full">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[#141418] truncate leading-tight">
            {label}
          </div>
          <div className="text-[10.5px] text-[#3F3F48] truncate leading-tight">
            {isCustom ? 'Custom CC0 map' : desc}
          </div>
        </div>
      </div>
    </button>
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
  paperReliefEnabled = true,
  paperReliefIntensity = 0.36,
  paperReliefOnExport = true,
  useCanvasPaperAsBrushGrain = true,
  activeColor,
  mirrorView,
  lockRotation = false,
  lockZoom = false,
  pageAssistEnabled = false,
  hasClipboard,
  hasSelection,
  guidesActive,
  onChangeBackground,
  onChangePaperTexture,
  onChangePaperTextureStrength,
  onTogglePaperRelief,
  onChangePaperReliefIntensity,
  onTogglePaperReliefOnExport,
  onToggleUseCanvasPaperAsBrushGrain,
  onSetupWatercolorPaper,
  onOpenGuides,
  onFlipHorizontal,
  onFlipVertical,
  onToggleMirrorView,
  onToggleLockRotation,
  onToggleLockZoom,
  onTogglePageAssist,
  onCut,
  onCopy,
  onCopyCanvas,
  onPaste,
  onQuickExportPng,
  onOpenExportModal,
  onUpscaleCanvas2x,
  onResizeCanvas,
}) => {
  const [tab, setTab] = useState<CanvasSetupTab>(initialTab);
  const [paperAssetVersion, setPaperAssetVersion] = useState(0);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [widthInput, setWidthInput] = useState<string>(String(canvasSize.width));
  const [heightInput, setHeightInput] = useState<string>(String(canvasSize.height));
  const [lockAspect, setLockAspect] = useState<boolean>(false);
  const customPaperInputRef = useRef<HTMLInputElement | null>(null);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-35' });

  useEffect(() => {
    return subscribePaperHeightmapLoaded(() => {
      setPaperAssetVersion((v) => v + 1);
    });
  }, []);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setUploadNotice(null);
      setWidthInput(String(canvasSize.width));
      setHeightInput(String(canvasSize.height));
    }
  }, [open, initialTab, canvasSize.width, canvasSize.height]);

  const handleCustomPaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const targetMode: PaperTextureMode = paperTexture === 'smooth' ? 'cold-press' : paperTexture;
    const ok = await registerLocalPaperFile(targetMode, file);
    if (ok) {
      onChangePaperTexture(targetMode);
      setUploadNotice(`Loaded ${file.name} into ${PAPER_ASSET_MANIFEST[targetMode].label}`);
    } else {
      setUploadNotice('Could not read image file');
    }
  };

  const cc0PaperSources = CC0_TEXTURE_AND_BRUSH_SOURCES.filter((s) => s.category === 'paper');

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
        className={`w-full max-w-[min(var(--studio-panel-max-w,356px),calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] sm:w-[336px] max-h-[min(var(--studio-panel-max-h,76dvh),540px)] [@media(max-height:500px)]:max-h-[calc(100dvh-18px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] rounded-3xl bg-white/98 border border-black/12 shadow-2xl flex flex-col overflow-hidden ${fadeClassName}`}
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
                    version={paperAssetVersion}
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

                  <div className="flex flex-col gap-1.5">
                    <label
                      className={`relative w-full h-[46px] rounded-xl overflow-hidden border text-left flex items-center cursor-pointer transition ${
                        background === 'transparent' ? 'studio-checkerboard-sm' : ''
                      } border-black/15 hover:border-black/30`}
                      style={
                        background === 'transparent'
                          ? undefined
                          : { backgroundColor: background }
                      }
                    >
                      <span
                        className="relative z-10 w-[5px] h-full shrink-0"
                        style={{ backgroundColor: '#E85D3F' }}
                      />
                      <span className="relative z-10 px-3.5 flex-1 flex items-center justify-between text-[13px] font-semibold bg-white/60 backdrop-blur-[2px] h-full text-[#141418]">
                        <span>Color</span>
                        <span className="font-mono text-[11px] font-medium text-[#3F3F48]">
                          {background === 'transparent' ? 'Clear' : background.toUpperCase()}
                        </span>
                      </span>
                      <input
                        type="color"
                        value={background === 'transparent' ? '#FFFFFF' : background}
                        onChange={(e) => onChangeBackground(e.target.value.toUpperCase())}
                        aria-label="Pick paper color"
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-20"
                      />
                    </label>
                    {PAPER_TEXTURE_PRESETS.map((preset) => (
                      <PaperTextureRow
                        key={preset.id}
                        mode={preset.id}
                        label={preset.label}
                        desc={preset.desc}
                        active={paperTexture === preset.id}
                        isCustom={isCustomPaperHeightmapLoaded(preset.id)}
                        version={paperAssetVersion}
                        onClick={() => onChangePaperTexture(preset.id)}
                      />
                    ))}
                  </div>

                  {/* Custom Local CC0 Heightmap Upload + Public Domain Links */}
                  <div className="pt-1 flex flex-col gap-1.5">
                    <input
                      ref={customPaperInputRef}
                      type="file"
                      accept="image/png,image/webp,image/jpeg"
                      onChange={handleCustomPaperUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => customPaperInputRef.current?.click()}
                      className="w-full min-h-[36px] px-3 rounded-xl bg-[#F6F7F9] hover:bg-[#ECEEF2] border border-dashed border-black/20 text-[11px] font-medium text-[#141418] flex items-center justify-center gap-1.5 transition"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Import Local CC0 Paper (.png / .webp)</span>
                    </button>
                    {uploadNotice && (
                      <div className="text-[10.5px] text-[#52525E] px-1 truncate">{uploadNotice}</div>
                    )}
                    <div className="flex items-center justify-between gap-2 px-1 text-[10.5px] text-[#646472]">
                      <span>Free CC0 scans:</span>
                      <div className="flex items-center gap-2.5">
                        {cc0PaperSources.map((src) => (
                          <a
                            key={src.id}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 font-semibold text-[#C84023] hover:underline"
                          >
                            <span>{src.name}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>

                  {paperTexture !== 'smooth' && (
                    <div className="pt-1 space-y-2.5">
                      <div>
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

                      {onToggleUseCanvasPaperAsBrushGrain && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={useCanvasPaperAsBrushGrain}
                          onClick={() =>
                            onToggleUseCanvasPaperAsBrushGrain(!useCanvasPaperAsBrushGrain)
                          }
                          className={`w-full min-h-[38px] px-3 rounded-xl border text-[11.5px] font-medium flex items-center justify-between transition ${
                            useCanvasPaperAsBrushGrain
                              ? 'bg-[#E85D3F]/10 border-[#E85D3F]/50 text-[#141418]'
                              : 'bg-[#F6F7F9] border-black/10 text-[#52525E]'
                          }`}
                        >
                          <span>Use Canvas Paper as Brush Grain</span>
                          <span
                            className={`text-[10.5px] font-semibold ${
                              useCanvasPaperAsBrushGrain ? 'text-[#C84023]' : 'text-[#646472]'
                            }`}
                          >
                            {useCanvasPaperAsBrushGrain ? 'On' : 'Off'}
                          </span>
                        </button>
                      )}

                      {onTogglePaperRelief && (
                        <div className="p-2.5 rounded-xl bg-[#F6F7F9] border border-black/10 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11.5px] font-semibold text-[#141418]">
                              Surface Relief Overlay
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={paperReliefEnabled}
                              onClick={() => onTogglePaperRelief(!paperReliefEnabled)}
                              className={`h-6 px-2.5 rounded-lg text-[10.5px] font-semibold border transition ${
                                paperReliefEnabled
                                  ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                                  : 'bg-white border-black/12 text-[#52525E]'
                              }`}
                            >
                              {paperReliefEnabled ? 'On' : 'Off'}
                            </button>
                          </div>

                          {paperReliefEnabled && onChangePaperReliefIntensity && (
                            <div>
                              <div className="flex items-center justify-between mb-0.5">
                                <span className="text-[10.5px] font-medium text-[#52525E]">
                                  Relief Intensity
                                </span>
                                <span className="text-[10.5px] font-mono tabular-nums text-[#C84023]">
                                  {Math.round((paperReliefIntensity / 0.72) * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={72}
                                step={2}
                                value={Math.round(paperReliefIntensity * 100)}
                                onChange={(e) =>
                                  onChangePaperReliefIntensity(Number(e.target.value) / 100)
                                }
                                aria-label="Surface relief intensity"
                                className="w-full studio-slider h-5"
                              />
                            </div>
                          )}

                          {paperReliefEnabled && onTogglePaperReliefOnExport && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={paperReliefOnExport}
                              onClick={() => onTogglePaperReliefOnExport(!paperReliefOnExport)}
                              className="w-full pt-1 flex items-center justify-between text-[10.5px] text-[#52525E] hover:text-[#141418] transition"
                            >
                              <span>Include relief on export</span>
                              <span
                                className={`font-semibold ${
                                  paperReliefOnExport ? 'text-[#C84023]' : 'text-[#646472]'
                                }`}
                              >
                                {paperReliefOnExport ? 'Included' : 'Screen Only'}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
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

                {(onToggleLockRotation || onToggleLockZoom) && (
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    {onToggleLockRotation && (
                      <button
                        type="button"
                        aria-pressed={lockRotation}
                        onClick={onToggleLockRotation}
                        className={`min-h-[40px] px-2.5 rounded-xl border flex items-center justify-between gap-2 text-[11px] font-semibold transition active:scale-[0.98] ${
                          lockRotation
                            ? 'bg-[#141418] border-[#141418] text-white'
                            : 'bg-[#F6F7F9] hover:bg-black/[0.05] border-black/10 text-[#141418]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          {lockRotation ? (
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <RotateCw className="w-3.5 h-3.5 shrink-0 text-[#52525E]" />
                          )}
                          <span className="truncate">Lock Rotation</span>
                        </span>
                        <span
                          className={`text-[10px] font-medium shrink-0 ${
                            lockRotation ? 'text-white/80' : 'text-[#646472]'
                          }`}
                        >
                          {lockRotation ? 'On' : 'Off'}
                        </span>
                      </button>
                    )}
                    {onToggleLockZoom && (
                      <button
                        type="button"
                        aria-pressed={lockZoom}
                        onClick={onToggleLockZoom}
                        className={`min-h-[40px] px-2.5 rounded-xl border flex items-center justify-between gap-2 text-[11px] font-semibold transition active:scale-[0.98] ${
                          lockZoom
                            ? 'bg-[#141418] border-[#141418] text-white'
                            : 'bg-[#F6F7F9] hover:bg-black/[0.05] border-black/10 text-[#141418]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          {lockZoom ? (
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ZoomIn className="w-3.5 h-3.5 shrink-0 text-[#52525E]" />
                          )}
                          <span className="truncate">Lock Zoom</span>
                        </span>
                        <span
                          className={`text-[10px] font-medium shrink-0 ${
                            lockZoom ? 'text-white/80' : 'text-[#646472]'
                          }`}
                        >
                          {lockZoom ? 'On' : 'Off'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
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

              {/* Custom Canvas Dimensions & Preset Aspect Ratios */}
              {onResizeCanvas && (() => {
                const parsedW = parseInt(widthInput, 10);
                const parsedH = parseInt(heightInput, 10);
                const clampedW = Number.isFinite(parsedW)
                  ? Math.max(MIN_CANVAS_DIM, Math.min(MAX_CANVAS_DIM, parsedW))
                  : canvasSize.width;
                const clampedH = Number.isFinite(parsedH)
                  ? Math.max(MIN_CANVAS_DIM, Math.min(MAX_CANVAS_DIM, parsedH))
                  : canvasSize.height;
                const isValidDims =
                  Number.isFinite(parsedW) &&
                  Number.isFinite(parsedH) &&
                  parsedW >= MIN_CANVAS_DIM &&
                  parsedW <= MAX_CANVAS_DIM &&
                  parsedH >= MIN_CANVAS_DIM &&
                  parsedH <= MAX_CANVAS_DIM;
                const isChanged =
                  clampedW !== canvasSize.width || clampedH !== canvasSize.height;
                const aspectRatio = canvasSize.width / Math.max(1, canvasSize.height);

                return (
                  <div className="p-2.5 rounded-2xl bg-[#F6F7F9] border border-black/10 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-[#141418] leading-tight">
                          Canvas Dimensions
                        </div>
                        <div className="text-[9.5px] font-mono tabular-nums text-[#646472] leading-tight">
                          Current: {canvasSize.width} × {canvasSize.height} px ·{' '}
                          {getMaxRasterLayers(clampedW, clampedH)} layers max
                        </div>
                      </div>
                      {canUpscale && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpscaleCanvas2x();
                            onClose();
                          }}
                          className="h-7 px-2 rounded-xl bg-[#E85D3F]/14 hover:bg-[#E85D3F]/24 border border-[#E85D3F]/45 text-[10.5px] font-semibold text-[#C84023] flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>2× HD</span>
                        </button>
                      )}
                    </div>

                    {/* Preset Aspect Ratios: Square, Portrait, Landscape, 4K */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {CANVAS_DIMENSION_PRESETS.map((preset) => {
                        const isActive =
                          clampedW === preset.width && clampedH === preset.height;
                        const maxFrame = 18;
                        const boxW =
                          preset.width >= preset.height
                            ? maxFrame
                            : Math.max(10, Math.round((preset.width / preset.height) * maxFrame));
                        const boxH =
                          preset.height >= preset.width
                            ? maxFrame
                            : Math.max(10, Math.round((preset.height / preset.width) * maxFrame));
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => {
                              setWidthInput(String(preset.width));
                              setHeightInput(String(preset.height));
                            }}
                            className={`px-2 py-2 rounded-xl border text-left flex items-center gap-2 transition active:scale-[0.98] ${
                              isActive
                                ? 'bg-[#E85D3F]/12 border-[#E85D3F]/60 text-[#141418]'
                                : 'bg-white hover:bg-black/[0.03] border-black/10 text-[#141418]'
                            }`}
                          >
                            <span className="w-6 h-6 shrink-0 flex items-center justify-center">
                              <span
                                className={`block rounded-[3px] border-[1.5px] ${
                                  isActive
                                    ? 'border-[#E85D3F] bg-[#E85D3F]/15'
                                    : 'border-[#52525E]/60 bg-black/[0.04]'
                                }`}
                                style={{ width: `${boxW}px`, height: `${boxH}px` }}
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[11px] font-semibold truncate">
                                  {preset.label}
                                </span>
                                <span className="text-[9px] font-mono text-[#646472] shrink-0">
                                  {preset.ratio}
                                </span>
                              </div>
                              <div className="text-[9.5px] font-mono tabular-nums text-[#646472]">
                                {preset.width}×{preset.height}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Custom Width & Height Inputs + Swap + Aspect Lock */}
                    <div className="flex items-center gap-1.5">
                      <label className="flex-1 min-w-0">
                        <span className="block text-[9.5px] font-medium text-[#646472] mb-0.5">
                          Width (px)
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={MIN_CANVAS_DIM}
                          max={MAX_CANVAS_DIM}
                          step={1}
                          value={widthInput}
                          onChange={(e) => {
                            const val = e.target.value;
                            setWidthInput(val);
                            const n = parseInt(val, 10);
                            if (lockAspect && Number.isFinite(n) && n > 0) {
                              const syncedH = Math.max(
                                MIN_CANVAS_DIM,
                                Math.min(MAX_CANVAS_DIM, Math.round(n / aspectRatio))
                              );
                              setHeightInput(String(syncedH));
                            }
                          }}
                          aria-label="Custom canvas width in pixels"
                          className="w-full h-8 px-2 rounded-lg bg-white border border-black/12 text-[11.5px] font-mono tabular-nums text-[#141418] focus:outline-none focus:border-[#E85D3F]"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => {
                          setWidthInput(heightInput);
                          setHeightInput(widthInput);
                        }}
                        title="Swap width and height"
                        aria-label="Swap canvas width and height"
                        className="mt-3.5 w-8 h-8 rounded-lg bg-white hover:bg-black/[0.05] border border-black/10 text-[#52525E] hover:text-[#141418] flex items-center justify-center shrink-0 transition active:scale-95"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      </button>

                      <label className="flex-1 min-w-0">
                        <span className="block text-[9.5px] font-medium text-[#646472] mb-0.5">
                          Height (px)
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={MIN_CANVAS_DIM}
                          max={MAX_CANVAS_DIM}
                          step={1}
                          value={heightInput}
                          onChange={(e) => {
                            const val = e.target.value;
                            setHeightInput(val);
                            const n = parseInt(val, 10);
                            if (lockAspect && Number.isFinite(n) && n > 0) {
                              const syncedW = Math.max(
                                MIN_CANVAS_DIM,
                                Math.min(MAX_CANVAS_DIM, Math.round(n * aspectRatio))
                              );
                              setWidthInput(String(syncedW));
                            }
                          }}
                          aria-label="Custom canvas height in pixels"
                          className="w-full h-8 px-2 rounded-lg bg-white border border-black/12 text-[11.5px] font-mono tabular-nums text-[#141418] focus:outline-none focus:border-[#E85D3F]"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => setLockAspect((v) => !v)}
                        aria-pressed={lockAspect}
                        title={lockAspect ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                        aria-label={lockAspect ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                        className={`mt-3.5 w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition active:scale-95 ${
                          lockAspect
                            ? 'bg-[#141418] border-[#141418] text-white'
                            : 'bg-white hover:bg-black/[0.05] border-black/10 text-[#52525E]'
                        }`}
                      >
                        {lockAspect ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {!isValidDims && (
                      <div className="text-[10px] text-rose-600 font-medium">
                        Enter dimensions between {MIN_CANVAS_DIM} and {MAX_CANVAS_DIM} px.
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!isValidDims || !isChanged}
                      onClick={() => {
                        if (!isValidDims || !isChanged) return;
                        onResizeCanvas(clampedW, clampedH);
                        onClose();
                      }}
                      className="w-full min-h-[34px] px-3 rounded-xl bg-[#141418] hover:bg-black/85 disabled:opacity-40 text-white text-[11px] font-semibold transition active:scale-[0.98]"
                    >
                      {isChanged
                        ? `Apply ${clampedW} × ${clampedH} px`
                        : `Current Size (${canvasSize.width} × ${canvasSize.height})`}
                    </button>
                  </div>
                );
              })()}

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
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
