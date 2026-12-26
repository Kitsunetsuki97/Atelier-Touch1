import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import {
  Contrast,
  Droplets,
  Eye,
  EyeOff,
  Feather,
  Moon,
  Paintbrush,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
  Undo2,
  Wand2,
  Waves,
  X,
} from 'lucide-react';
import { BLEND_MODE_LABELS, BlendMode, LayerMeta } from '../types/studio';
import { CanvasPixelEffect } from '../utils/canvasEffects';

interface EffectsPopoverProps {
  open: boolean;
  onClose: () => void;
  activeLayer: LayerMeta | undefined;
  canUndo: boolean;
  onUndo: () => void;
  onApplyEffect: (effect: CanvasPixelEffect, scope: 'active' | 'all') => boolean;
  onPreviewEffect: (effect: CanvasPixelEffect | null, scope: 'active' | 'all') => void;
  onShowLayer: (layerId: string) => void;
  onChangeLayerOpacity: (layerId: string, opacity: number, commit: boolean) => void;
  onChangeBlendMode: (layerId: string, mode: BlendMode) => void;
  onOpenLiquify?: () => void;
}

type EffectsTab = 'quick' | 'color' | 'style' | 'layer';

const QUICK_BLEND_MODES: BlendMode[] = [
  'source-over',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'difference',
];

const GRADIENT_MAP_PRESETS: { id: string; label: string; stops: string[] }[] = [
  { id: 'sunset', label: 'Sunset', stops: ['#1C1033', '#9D2B5C', '#F27D3B', '#FFE8A3'] },
  { id: 'neon', label: 'Neon', stops: ['#0B0F2E', '#5B21B6', '#EC4899', '#38BDF8'] },
  { id: 'noir', label: 'Noir', stops: ['#0A0B10', '#2E3446', '#94A3B8', '#F8FAFC'] },
  { id: 'thermal', label: 'Thermal', stops: ['#110B3B', '#7C1D6F', '#E34F6F', '#FCDE9C'] },
  { id: 'nordic', label: 'Frost', stops: ['#0D1B2A', '#2B5876', '#72B5C8', '#EEF7FA'] },
  { id: 'sepia', label: 'Sepia', stops: ['#1A120B', '#5C3A21', '#B88454', '#F5E6CC'] },
];

export const EffectsPopover: React.FC<EffectsPopoverProps> = ({
  open,
  onClose,
  activeLayer,
  canUndo,
  onUndo,
  onApplyEffect,
  onPreviewEffect,
  onShowLayer,
  onChangeLayerOpacity,
  onChangeBlendMode,
  onOpenLiquify,
}) => {
  const [tab, setTab] = useState<EffectsTab>('quick');
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-35' });
  const [scope, setScope] = useState<'active' | 'all'>('active');
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [saturation, setSaturation] = useState(0);
  const [hue, setHue] = useState(0);
  const [blurRadius, setBlurRadius] = useState(6);
  const [blurPreviewing, setBlurPreviewing] = useState(false);
  const [artFilter, setArtFilter] = useState<
    'none' | 'relief-hq' | 'oil-paint' | 'oil-varnish' | 'sketchbook-paper'
  >('none');
  const [reliefDepth, setReliefDepth] = useState(12);
  const [reliefAngle, setReliefAngle] = useState(315);
  const [reliefGloss, setReliefGloss] = useState(0.75);
  const [oilRadius, setOilRadius] = useState(5);
  const [oilIntensity, setOilIntensity] = useState(0.8);
  const [varnishWarmth, setVarnishWarmth] = useState(0.45);
  const [varnishGrain, setVarnishGrain] = useState(0.42);
  const [varnishImpasto, setVarnishImpasto] = useState(0.48);
  const [paperTooth, setPaperTooth] = useState(0.58);
  const [paperFluff, setPaperFluff] = useState(0.42);
  const [paperWarmth, setPaperWarmth] = useState(0.35);
  const [gradientMapId, setGradientMapId] = useState<string | null>(null);
  const [gradientIntensity, setGradientIntensity] = useState(0.85);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isWarn?: boolean } | null>(null);

  const hasPendingAdjust =
    brightness !== 0 || contrast !== 0 || saturation !== 0 || hue !== 0;

  const wasOpenRef = useRef(open);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  useEffect(() => {
    if (wasOpenRef.current && !open) {
      setBrightness(0);
      setContrast(0);
      setSaturation(0);
      setHue(0);
      setBlurPreviewing(false);
      setArtFilter('none');
      setGradientMapId(null);
      setStatusMsg(null);
      onPreviewEffect(null, scopeRef.current);
    }
    wasOpenRef.current = open;
  }, [open, onPreviewEffect]);

  useEffect(() => {
    if (!open) return;
    if (gradientMapId) {
      const preset = GRADIENT_MAP_PRESETS.find((p) => p.id === gradientMapId);
      if (preset) {
        onPreviewEffect(
          { kind: 'gradient-map', stops: preset.stops, intensity: gradientIntensity },
          scope
        );
        return;
      }
    }
    if (artFilter === 'relief-hq') {
      onPreviewEffect(
        { kind: 'relief-hq', depth: reliefDepth, lightAngle: reliefAngle, gloss: reliefGloss },
        scope
      );
      return;
    }
    if (artFilter === 'oil-paint') {
      onPreviewEffect({ kind: 'oil-paint', radius: oilRadius, intensity: oilIntensity }, scope);
      return;
    }
    if (artFilter === 'oil-varnish') {
      onPreviewEffect(
        {
          kind: 'oil-varnish',
          warmth: varnishWarmth,
          canvasGrain: varnishGrain,
          impasto: varnishImpasto,
        },
        scope
      );
      return;
    }
    if (artFilter === 'sketchbook-paper') {
      onPreviewEffect(
        {
          kind: 'sketchbook-paper',
          paperTooth,
          fluffyEdge: paperFluff,
          warmth: paperWarmth,
        },
        scope
      );
      return;
    }
    if (blurPreviewing) {
      onPreviewEffect({ kind: 'blur', radius: blurRadius }, scope);
      return;
    }
    if (hasPendingAdjust) {
      onPreviewEffect({ kind: 'adjust', brightness, contrast, saturation, hue }, scope);
      return;
    }
    onPreviewEffect(null, scope);
  }, [
    open,
    gradientMapId,
    gradientIntensity,
    artFilter,
    reliefDepth,
    reliefAngle,
    reliefGloss,
    oilRadius,
    oilIntensity,
    varnishWarmth,
    varnishGrain,
    varnishImpasto,
    paperTooth,
    paperFluff,
    paperWarmth,
    blurPreviewing,
    blurRadius,
    hasPendingAdjust,
    brightness,
    contrast,
    saturation,
    hue,
    scope,
    onPreviewEffect,
  ]);

  const isSeeThrough = activeLayer ? activeLayer.opacity <= 0.45 : false;
  const activeLayerHidden = scope === 'active' && Boolean(activeLayer && !activeLayer.visible);

  const resetAdjustments = () => {
    setBrightness(0);
    setContrast(0);
    setSaturation(0);
    setHue(0);
    setBlurPreviewing(false);
    setArtFilter('none');
    setGradientMapId(null);
    onPreviewEffect(null, scope);
  };

  const triggerInstantEffect = (effect: CanvasPixelEffect, label: string) => {
    if (hasPendingAdjust || blurPreviewing || artFilter !== 'none' || gradientMapId !== null) {
      resetAdjustments();
    }
    const applied = onApplyEffect(effect, scope);
    if (applied) {
      const targetName = scope === 'active' ? activeLayer?.name ?? 'Active Layer' : 'All Visible';
      setStatusMsg({ text: `Applied ${label} · ${targetName}` });
    } else {
      setStatusMsg({
        text:
          scope === 'active'
            ? `${activeLayer?.name ?? 'Active layer'} is empty — try All`
            : 'Canvas is empty — paint first',
        isWarn: true,
      });
    }
  };

  const handleApplyAdjust = () => {
    if (!hasPendingAdjust) return;
    onPreviewEffect(null, scope);
    const applied = onApplyEffect(
      { kind: 'adjust', brightness, contrast, saturation, hue },
      scope
    );
    resetAdjustments();
    if (applied) {
      setStatusMsg({ text: 'Applied Color Grading' });
    } else {
      setStatusMsg({
        text:
          scope === 'active'
            ? `${activeLayer?.name ?? 'Active layer'} is empty — try All`
            : 'Canvas is empty',
        isWarn: true,
      });
    }
  };

  const handleApplyBlurPreview = () => {
    onPreviewEffect(null, scope);
    const applied = onApplyEffect({ kind: 'blur', radius: blurRadius }, scope);
    setBlurPreviewing(false);
    if (applied) {
      setStatusMsg({ text: `Applied ${blurRadius}px Blur` });
    } else {
      setStatusMsg({
        text:
          scope === 'active'
            ? `${activeLayer?.name ?? 'Active layer'} is empty — try All`
            : 'Canvas is empty',
        isWarn: true,
      });
    }
  };

  const activeGradient = GRADIENT_MAP_PRESETS.find((p) => p.id === gradientMapId);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2 pl-[max(8px,env(safe-area-inset-left,0px))] pr-[max(8px,env(safe-area-inset-right,0px))] pt-[max(8px,env(safe-area-inset-top,0px))] pb-[max(8px,env(safe-area-inset-bottom,0px))] sm:items-start sm:justify-end sm:p-4 sm:pt-16 pointer-events-none"
    >
      {/* Tap-outside dismiss area (keeps artwork visible above sheet) */}
      <div
        className="fixed inset-0 pointer-events-auto"
        onPointerDown={() => {
          onPreviewEffect(null, scope);
          onClose();
        }}
      />

      <motion.div
        {...getPanelMotionProps('sheet-right')}
        {...fadeProps}
        className={`relative z-10 pointer-events-auto w-full max-w-[min(var(--studio-panel-max-w,356px),calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] sm:w-[324px] max-h-[min(var(--studio-panel-max-h,78dvh),560px)] [@media(max-height:500px)]:max-h-[calc(100dvh-18px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] rounded-3xl bg-white/98 border border-black/12 shadow-2xl flex flex-col overflow-hidden ${fadeClassName}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Mobile sheet drag handle */}
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center">
          <div className="w-9 h-1 rounded-full bg-black/20" />
        </div>

        {/* Compact Header with Inline Target Scope Switch */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Wand2 className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <h2 className="text-sm font-semibold tracking-tight text-[#141418] truncate">
              Effects
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {tab !== 'layer' && (
              <div
                className="flex items-center p-0.5 rounded-xl bg-[#EEF0F4] border border-black/10"
                role="group"
                aria-label="Effect target scope"
              >
                <button
                  type="button"
                  onClick={() => {
                    setScope('active');
                    setStatusMsg(null);
                  }}
                  className={`min-h-[30px] px-2 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                    scope === 'active'
                      ? 'bg-[#E85D3F] text-white'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  Layer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('all');
                    setStatusMsg(null);
                  }}
                  className={`min-h-[30px] px-2 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                    scope === 'all'
                      ? 'bg-[#E85D3F] text-white'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  All
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (
                  hasPendingAdjust ||
                  blurPreviewing ||
                  artFilter !== 'none' ||
                  gradientMapId !== null
                ) {
                  resetAdjustments();
                } else {
                  onUndo();
                  setStatusMsg({ text: 'Undid last change' });
                }
              }}
              disabled={
                !canUndo &&
                !hasPendingAdjust &&
                !blurPreviewing &&
                artFilter === 'none' &&
                gradientMapId === null
              }
              aria-label="Undo effect"
              title="Undo"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] disabled:opacity-30 transition"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onPreviewEffect(null, scope);
                onClose();
              }}
              aria-label="Close effects panel"
              className="min-h-[40px] min-w-[40px] -mr-1 flex items-center justify-center rounded-xl text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 4-Tab Zero-Scroll Switcher */}
        <div className="px-3.5 pt-2.5 pb-1 shrink-0">
          <div
            role="tablist"
            aria-label="Effects categories"
            className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[#EEF0F4] border border-black/10"
          >
            {(
              [
                { id: 'quick' as const, label: 'Quick' },
                { id: 'color' as const, label: 'Color' },
                { id: 'style' as const, label: 'Style' },
                { id: 'layer' as const, label: 'Layer' },
              ]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`min-h-[38px] px-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Compact Status / Hidden-Layer Banner */}
        {(activeLayerHidden || statusMsg) && (
          <div
            className={`mx-3.5 mt-1.5 px-3 py-1.5 rounded-xl flex items-center justify-between gap-2 text-[11px] shrink-0 ${
              activeLayerHidden || statusMsg?.isWarn
                ? 'bg-amber-500/14 text-amber-800 border border-amber-500/25'
                : 'bg-[#E85D3F]/12 text-[#141418]'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {activeLayerHidden && <EyeOff className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">
                {activeLayerHidden
                  ? `${activeLayer?.name} is hidden`
                  : statusMsg?.text}
              </span>
            </div>
            {activeLayerHidden && activeLayer ? (
              <button
                type="button"
                onClick={() => onShowLayer(activeLayer.id)}
                className="px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-900 font-semibold whitespace-nowrap shrink-0"
              >
                Show
              </button>
            ) : statusMsg?.isWarn && scope === 'active' ? (
              <button
                type="button"
                onClick={() => {
                  setScope('all');
                  setStatusMsg(null);
                }}
                className="px-2 py-0.5 rounded-lg bg-[#141418]/10 text-[#141418] font-semibold whitespace-nowrap shrink-0"
              >
                Use All
              </button>
            ) : null}
          </div>
        )}

        {/* Active Tab Content — Scrollable when screen is short */}
        <div className="p-3.5 space-y-3 flex-1 min-h-0 overflow-y-auto">
          {/* TAB 1: QUICK 1-TAP EFFECTS + BLUR + LIQUIFY */}
          {tab === 'quick' && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => triggerInstantEffect({ kind: 'invert' }, 'Invert')}
                  className="min-h-[54px] px-2 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex flex-col items-center justify-center gap-1 text-[#141418] transition active:scale-95"
                >
                  <Contrast className="w-4 h-4 text-[#E85D3F]" />
                  <span className="text-[11px] font-medium whitespace-nowrap">Invert</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerInstantEffect({ kind: 'darken', amount: 0.24 }, 'Darken')
                  }
                  className="min-h-[54px] px-2 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex flex-col items-center justify-center gap-1 text-[#141418] transition active:scale-95"
                >
                  <Moon className="w-4 h-4 text-indigo-600" />
                  <span className="text-[11px] font-medium whitespace-nowrap">Darken</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerInstantEffect({ kind: 'lighten', amount: 0.24 }, 'Lighten')
                  }
                  className="min-h-[54px] px-2 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex flex-col items-center justify-center gap-1 text-[#141418] transition active:scale-95"
                >
                  <Sun className="w-4 h-4 text-amber-500" />
                  <span className="text-[11px] font-medium whitespace-nowrap">Lighten</span>
                </button>

                <button
                  type="button"
                  onClick={() => triggerInstantEffect({ kind: 'grayscale' }, 'B&W')}
                  className="min-h-[54px] px-2 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex flex-col items-center justify-center gap-1 text-[#141418] transition active:scale-95"
                >
                  <span className="w-4 h-4 rounded-full bg-gradient-to-r from-zinc-900 to-zinc-200 border border-black/25" />
                  <span className="text-[11px] font-medium whitespace-nowrap">B&amp;W</span>
                </button>

                <button
                  type="button"
                  onClick={() => triggerInstantEffect({ kind: 'sepia' }, 'Sepia')}
                  className="min-h-[54px] px-2 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex flex-col items-center justify-center gap-1 text-[#141418] transition active:scale-95"
                >
                  <Palette className="w-4 h-4 text-amber-700" />
                  <span className="text-[11px] font-medium whitespace-nowrap">Sepia</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerInstantEffect(
                      { kind: 'blur', radius: blurRadius },
                      `Blur ${blurRadius}px`
                    )
                  }
                  className="min-h-[54px] px-2 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex flex-col items-center justify-center gap-1 text-[#141418] transition active:scale-95"
                >
                  <Droplets className="w-4 h-4 text-sky-600" />
                  <span className="text-[11px] font-medium whitespace-nowrap">
                    Blur {blurRadius}px
                  </span>
                </button>
              </div>

              {/* Compact Live Blur Slider */}
              <div className="p-2.5 rounded-2xl bg-[#F6F7F9] border border-black/10 space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] font-medium text-[#52525E] whitespace-nowrap">
                    Blur
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={28}
                    value={blurRadius}
                    onChange={(e) => {
                      setGradientMapId(null);
                      setArtFilter('none');
                      setBlurRadius(Number(e.target.value));
                      setBlurPreviewing(true);
                    }}
                    aria-label="Blur strength"
                    className="flex-1 studio-slider h-6"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-[#141418] w-8 text-right">
                    {blurRadius}px
                  </span>
                </div>

                {blurPreviewing && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBlurPreviewing(false);
                        onPreviewEffect(null, scope);
                      }}
                      className="flex-1 min-h-[38px] rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyBlurPreview}
                      className="flex-1 min-h-[38px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                    >
                      Apply Blur
                    </button>
                  </div>
                )}
              </div>

              {onOpenLiquify && (
                <button
                  type="button"
                  onClick={() => {
                    onPreviewEffect(null, scope);
                    onOpenLiquify();
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#E85D3F]/12 hover:bg-[#E85D3F]/20 border border-[#E85D3F]/40 flex items-center justify-between gap-2 text-left transition active:scale-[0.98]"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold text-[#141418]">
                    <Waves className="w-4 h-4 text-[#E85D3F] shrink-0" />
                    <span>Liquify Warp Studio</span>
                  </span>
                  <span className="text-[11px] font-semibold text-[#C84023] whitespace-nowrap">
                    Open →
                  </span>
                </button>
              )}
            </>
          )}

          {/* TAB 2: LIVE COLOR GRADING */}
          {tab === 'color' && (
            <div className="space-y-2.5">
              <div className="space-y-2">
                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E]">Brightness</span>
                    <span className="font-mono tabular-nums text-[#141418]">
                      {brightness > 0 ? `+${brightness}` : brightness}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-60}
                    max={60}
                    value={brightness}
                    onChange={(e) => {
                      setBlurPreviewing(false);
                      setGradientMapId(null);
                      setArtFilter('none');
                      setBrightness(Number(e.target.value));
                    }}
                    aria-label="Brightness"
                    className="w-full studio-slider h-6"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E]">Contrast</span>
                    <span className="font-mono tabular-nums text-[#141418]">
                      {contrast > 0 ? `+${contrast}` : contrast}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-60}
                    max={60}
                    value={contrast}
                    onChange={(e) => {
                      setBlurPreviewing(false);
                      setGradientMapId(null);
                      setArtFilter('none');
                      setContrast(Number(e.target.value));
                    }}
                    aria-label="Contrast"
                    className="w-full studio-slider h-6"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E]">Saturation</span>
                    <span className="font-mono tabular-nums text-[#141418]">
                      {saturation > 0 ? `+${saturation}%` : `${saturation}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={saturation}
                    onChange={(e) => {
                      setBlurPreviewing(false);
                      setGradientMapId(null);
                      setArtFilter('none');
                      setSaturation(Number(e.target.value));
                    }}
                    aria-label="Saturation"
                    className="w-full studio-slider h-6"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E]">Hue Shift</span>
                    <span className="font-mono tabular-nums text-[#141418]">{hue}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={hue}
                    onChange={(e) => {
                      setBlurPreviewing(false);
                      setGradientMapId(null);
                      setArtFilter('none');
                      setHue(Number(e.target.value));
                    }}
                    aria-label="Hue shift"
                    className="w-full studio-slider h-6"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetAdjustments}
                  disabled={!hasPendingAdjust}
                  className="min-h-[44px] px-3.5 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] disabled:opacity-35 text-[#141418] text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyAdjust}
                  disabled={!hasPendingAdjust}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-35 text-white text-xs font-semibold transition active:scale-[0.98]"
                >
                  Apply Color
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: STYLE FILTERS (GRADIENT MAPS + RELIEF HQ + OIL PAINT) */}
          {tab === 'style' && (
            <div className="space-y-3">
              {/* If user selected a filter to tune, show its focused live tuner so nothing scrolls */}
              {activeGradient ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-8 h-3.5 rounded border border-black/15"
                        style={{
                          background: `linear-gradient(90deg, ${activeGradient.stops.join(', ')})`,
                        }}
                      />
                      <span className="text-xs font-semibold text-[#141418]">
                        {activeGradient.label} Gradient Map
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setGradientMapId(null);
                        onPreviewEffect(null, scope);
                      }}
                      className="text-[11px] font-medium text-[#52525E] hover:text-[#141418]"
                    >
                      ← Back
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-0.5">
                      <span className="text-[#52525E]">Intensity</span>
                      <span className="font-mono tabular-nums text-[#141418]">
                        {Math.round(gradientIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round(gradientIntensity * 100)}
                      onChange={(e) => setGradientIntensity(Number(e.target.value) / 100)}
                      aria-label="Gradient Map intensity"
                      className="w-full studio-slider h-7"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setGradientMapId(null);
                        onPreviewEffect(null, scope);
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPreviewEffect(null, scope);
                        const applied = onApplyEffect(
                          {
                            kind: 'gradient-map',
                            stops: activeGradient.stops,
                            intensity: gradientIntensity,
                          },
                          scope
                        );
                        setGradientMapId(null);
                        setStatusMsg(
                          applied
                            ? { text: `Applied ${activeGradient.label}` }
                            : { text: 'Layer is empty — paint first', isWarn: true }
                        );
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                    >
                      Apply Map
                    </button>
                  </div>
                </div>
              ) : artFilter === 'relief-hq' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#141418]">Relief HQ · 3D Emboss</span>
                    <button
                      type="button"
                      onClick={() => {
                        setArtFilter('none');
                        onPreviewEffect(null, scope);
                      }}
                      className="text-[11px] font-medium text-[#52525E] hover:text-[#141418]"
                    >
                      ← Back
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">3D Depth</span>
                      <span className="font-mono tabular-nums text-[#141418]">{reliefDepth}px</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={24}
                      value={reliefDepth}
                      onChange={(e) => setReliefDepth(Number(e.target.value))}
                      aria-label="Relief HQ 3D depth"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Light Angle</span>
                      <span className="font-mono tabular-nums text-[#141418]">{reliefAngle}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={reliefAngle}
                      onChange={(e) => setReliefAngle(Number(e.target.value))}
                      aria-label="Relief HQ light angle"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Gloss Shine</span>
                      <span className="font-mono tabular-nums text-[#141418]">
                        {Math.round(reliefGloss * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(reliefGloss * 100)}
                      onChange={(e) => setReliefGloss(Number(e.target.value) / 100)}
                      aria-label="Relief HQ gloss shine"
                      className="w-full studio-slider h-6"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setArtFilter('none');
                        onPreviewEffect(null, scope);
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPreviewEffect(null, scope);
                        const applied = onApplyEffect(
                          {
                            kind: 'relief-hq',
                            depth: reliefDepth,
                            lightAngle: reliefAngle,
                            gloss: reliefGloss,
                          },
                          scope
                        );
                        setArtFilter('none');
                        setStatusMsg(
                          applied
                            ? { text: 'Applied Relief HQ' }
                            : { text: 'Layer is empty — paint first', isWarn: true }
                        );
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                    >
                      Apply Relief
                    </button>
                  </div>
                </div>
              ) : artFilter === 'oil-paint' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#141418]">Oil Paint · Impasto</span>
                    <button
                      type="button"
                      onClick={() => {
                        setArtFilter('none');
                        onPreviewEffect(null, scope);
                      }}
                      className="text-[11px] font-medium text-[#52525E] hover:text-[#141418]"
                    >
                      ← Back
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Stroke Size</span>
                      <span className="font-mono tabular-nums text-[#141418]">{oilRadius}px</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={10}
                      value={oilRadius}
                      onChange={(e) => setOilRadius(Number(e.target.value))}
                      aria-label="Oil paint brush stroke size"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Richness</span>
                      <span className="font-mono tabular-nums text-[#141418]">
                        {Math.round(oilIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      value={Math.round(oilIntensity * 100)}
                      onChange={(e) => setOilIntensity(Number(e.target.value) / 100)}
                      aria-label="Oil paint impasto richness"
                      className="w-full studio-slider h-6"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setArtFilter('none');
                        onPreviewEffect(null, scope);
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPreviewEffect(null, scope);
                        const applied = onApplyEffect(
                          { kind: 'oil-paint', radius: oilRadius, intensity: oilIntensity },
                          scope
                        );
                        setArtFilter('none');
                        setStatusMsg(
                          applied
                            ? { text: 'Applied Oil Paint' }
                            : { text: 'Layer is empty — paint first', isWarn: true }
                        );
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                    >
                      Apply Oil Paint
                    </button>
                  </div>
                </div>
              ) : artFilter === 'oil-varnish' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#141418]">
                      Oil Varnish · Gallery Finish
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setArtFilter('none');
                        onPreviewEffect(null, scope);
                      }}
                      className="text-[11px] font-medium text-[#52525E] hover:text-[#141418]"
                    >
                      ← Back
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Warm Varnish</span>
                      <span className="font-mono tabular-nums text-[#141418]">
                        {Math.round(varnishWarmth * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(varnishWarmth * 100)}
                      onChange={(e) => setVarnishWarmth(Number(e.target.value) / 100)}
                      aria-label="Warm dammar oil varnish glaze"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Linen Weave</span>
                      <span className="font-mono tabular-nums text-[#141418]">
                        {Math.round(varnishGrain * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(varnishGrain * 100)}
                      onChange={(e) => setVarnishGrain(Number(e.target.value) / 100)}
                      aria-label="Woven linen canvas grain"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Impasto Light</span>
                      <span className="font-mono tabular-nums text-[#141418]">
                        {Math.round(varnishImpasto * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(varnishImpasto * 100)}
                      onChange={(e) => setVarnishImpasto(Number(e.target.value) / 100)}
                      aria-label="Raking studio impasto light relief"
                      className="w-full studio-slider h-6"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setArtFilter('none');
                        onPreviewEffect(null, scope);
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPreviewEffect(null, scope);
                        const applied = onApplyEffect(
                          {
                            kind: 'oil-varnish',
                            warmth: varnishWarmth,
                            canvasGrain: varnishGrain,
                            impasto: varnishImpasto,
                          },
                          scope
                        );
                        setArtFilter('none');
                        setStatusMsg(
                          applied
                            ? { text: 'Applied Oil Varnish' }
                            : { text: 'Layer is empty — paint first', isWarn: true }
                        );
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                    >
                      Apply Varnish
                    </button>
                  </div>
                </div>
              ) : artFilter === 'sketchbook-paper' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#141418]">
                      Pencil Paper · Fluffy Finish
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setArtFilter('none');
                        onPreviewEffect(null, scope);
                      }}
                      className="text-[11px] font-medium text-[#52525E] hover:text-[#141418]"
                    >
                      ← Back
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Paper Tooth</span>
                      <span className="font-mono tabular-nums text-[#141418]">
                        {Math.round(paperTooth * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(paperTooth * 100)}
                      onChange={(e) => setPaperTooth(Number(e.target.value) / 100)}
                      aria-label="Sketchbook cotton paper tooth"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Fluffy Softness</span>
                      <span className="font-mono tabular-nums text-[#141418]">
                        {Math.round(paperFluff * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(paperFluff * 100)}
                      onChange={(e) => setPaperFluff(Number(e.target.value) / 100)}
                      aria-label="Fluffy graphite dust edge softness"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#52525E]">Paper Warmth</span>
                      <span className="font-mono tabular-nums text-[#141418]">
                        {Math.round(paperWarmth * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(paperWarmth * 100)}
                      onChange={(e) => setPaperWarmth(Number(e.target.value) / 100)}
                      aria-label="Warm sketchbook paper tone"
                      className="w-full studio-slider h-6"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setArtFilter('none');
                        onPreviewEffect(null, scope);
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPreviewEffect(null, scope);
                        const applied = onApplyEffect(
                          {
                            kind: 'sketchbook-paper',
                            paperTooth,
                            fluffyEdge: paperFluff,
                            warmth: paperWarmth,
                          },
                          scope
                        );
                        setArtFilter('none');
                        setStatusMsg(
                          applied
                            ? { text: 'Applied Pencil Paper' }
                            : { text: 'Layer is empty — paint first', isWarn: true }
                        );
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                    >
                      Apply Finish
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-1.5">
                    {GRADIENT_MAP_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setBlurPreviewing(false);
                          setArtFilter('none');
                          setGradientMapId(preset.id);
                        }}
                        className="p-2 rounded-xl border border-black/10 bg-[#F6F7F9] hover:bg-black/[0.05] text-left transition active:scale-[0.97] space-y-1.5"
                      >
                        <div
                          className="h-3 w-full rounded-md border border-black/15"
                          style={{
                            background: `linear-gradient(90deg, ${preset.stops.join(', ')})`,
                          }}
                        />
                        <div className="text-[11px] font-semibold text-[#141418] truncate">
                          {preset.label}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBlurPreviewing(false);
                        setGradientMapId(null);
                        setArtFilter('relief-hq');
                      }}
                      className="min-h-[48px] px-3 rounded-2xl border border-black/10 bg-[#F6F7F9] hover:bg-black/[0.05] flex items-center gap-2 text-left transition active:scale-[0.98]"
                    >
                      <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#141418] leading-tight">
                          Relief HQ
                        </div>
                        <div className="text-[10px] text-[#646472] leading-tight">3D emboss</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBlurPreviewing(false);
                        setGradientMapId(null);
                        setArtFilter('oil-paint');
                      }}
                      className="min-h-[48px] px-3 rounded-2xl border border-black/10 bg-[#F6F7F9] hover:bg-black/[0.05] flex items-center gap-2 text-left transition active:scale-[0.98]"
                    >
                      <Paintbrush className="w-4 h-4 text-sky-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#141418] leading-tight">
                          Oil Paint
                        </div>
                        <div className="text-[10px] text-[#646472] leading-tight">Impasto</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBlurPreviewing(false);
                        setGradientMapId(null);
                        setArtFilter('oil-varnish');
                      }}
                      className="min-h-[48px] px-3 rounded-2xl border border-black/10 bg-[#F6F7F9] hover:bg-black/[0.05] flex items-center gap-2 text-left transition active:scale-[0.98]"
                    >
                      <Sun className="w-4 h-4 text-amber-700 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#141418] leading-tight">
                          Oil Varnish
                        </div>
                        <div className="text-[10px] text-[#646472] leading-tight">Linen glaze</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBlurPreviewing(false);
                        setGradientMapId(null);
                        setArtFilter('sketchbook-paper');
                      }}
                      className="min-h-[48px] px-3 rounded-2xl border border-black/10 bg-[#F6F7F9] hover:bg-black/[0.05] flex items-center gap-2 text-left transition active:scale-[0.98]"
                    >
                      <Feather className="w-4 h-4 text-emerald-700 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#141418] leading-tight">
                          Pencil Paper
                        </div>
                        <div className="text-[10px] text-[#646472] leading-tight">Fluffy tooth</div>
                      </div>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 4: LAYER OPACITY & BLEND MODES */}
          {tab === 'layer' && activeLayer && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#141418] truncate">
                    {activeLayer.name}
                  </div>
                  <div className="text-[11px] text-[#646472]">Opacity &amp; Blend Mode</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextOp = isSeeThrough ? 1 : 0.35;
                    onChangeLayerOpacity(activeLayer.id, nextOp, true);
                    setStatusMsg({
                      text: `${activeLayer.name} opacity ${Math.round(nextOp * 100)}%`,
                    });
                  }}
                  className={`min-h-[38px] px-3 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 shrink-0 transition ${
                    isSeeThrough
                      ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                      : 'bg-[#F3F4F6] border-black/10 text-[#141418] hover:bg-black/[0.08]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isSeeThrough ? '100%' : 'Ghost 35%'}</span>
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-[#52525E]">Opacity</span>
                  <span className="font-mono tabular-nums text-[#141418]">
                    {Math.round(activeLayer.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={Math.round(activeLayer.opacity * 100)}
                  onChange={(e) =>
                    onChangeLayerOpacity(activeLayer.id, Number(e.target.value) / 100, false)
                  }
                  onPointerUp={(e) =>
                    onChangeLayerOpacity(
                      activeLayer.id,
                      Number((e.target as HTMLInputElement).value) / 100,
                      true
                    )
                  }
                  onTouchEnd={(e) =>
                    onChangeLayerOpacity(
                      activeLayer.id,
                      Number((e.target as HTMLInputElement).value) / 100,
                      true
                    )
                  }
                  aria-label="Layer see-through opacity"
                  className="w-full studio-slider h-6"
                />
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {QUICK_BLEND_MODES.map((mode) => {
                  const active = activeLayer.blendMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        onChangeBlendMode(activeLayer.id, mode);
                        setStatusMsg({
                          text: `${activeLayer.name} · ${BLEND_MODE_LABELS[mode]}`,
                        });
                      }}
                      className={`min-h-[40px] px-1.5 rounded-xl border text-[10.5px] font-medium truncate transition ${
                        active
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/70 text-[#141418]'
                          : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      {BLEND_MODE_LABELS[mode]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
