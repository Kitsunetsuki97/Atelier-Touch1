import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  ChevronDown,
  ChevronUp,
  Contrast,
  Droplets,
  Eye,
  EyeOff,
  Moon,
  Paintbrush,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
  Undo2,
  Wand2,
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
}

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
  { id: 'sunset', label: 'Sunset Gold', stops: ['#1C1033', '#9D2B5C', '#F27D3B', '#FFE8A3'] },
  { id: 'neon', label: 'Cyber Neon', stops: ['#0B0F2E', '#5B21B6', '#EC4899', '#38BDF8'] },
  { id: 'noir', label: 'Noir Ink', stops: ['#0A0B10', '#2E3446', '#94A3B8', '#F8FAFC'] },
  { id: 'thermal', label: 'Thermal', stops: ['#110B3B', '#7C1D6F', '#E34F6F', '#FCDE9C'] },
  { id: 'nordic', label: 'Nordic Frost', stops: ['#0D1B2A', '#2B5876', '#72B5C8', '#EEF7FA'] },
  { id: 'sepia', label: 'Sepia Film', stops: ['#1A120B', '#5C3A21', '#B88454', '#F5E6CC'] },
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
}) => {
  const [scope, setScope] = useState<'active' | 'all'>('active');
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [saturation, setSaturation] = useState(0);
  const [hue, setHue] = useState(0);
  const [blurRadius, setBlurRadius] = useState(6);
  const [blurPreviewing, setBlurPreviewing] = useState(false);
  const [artFilter, setArtFilter] = useState<'none' | 'relief-hq' | 'oil-paint'>('none');
  const [reliefDepth, setReliefDepth] = useState(12);
  const [reliefAngle, setReliefAngle] = useState(315);
  const [reliefGloss, setReliefGloss] = useState(0.75);
  const [oilRadius, setOilRadius] = useState(5);
  const [oilIntensity, setOilIntensity] = useState(0.8);
  const [gradientMapId, setGradientMapId] = useState<string | null>(null);
  const [gradientIntensity, setGradientIntensity] = useState(0.85);
  const [expanded, setExpanded] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isWarn?: boolean } | null>(null);

  const hasPendingAdjust =
    brightness !== 0 || contrast !== 0 || saturation !== 0 || hue !== 0;

  // Clear live preview when closing popover
  useEffect(() => {
    if (!open) {
      setBrightness(0);
      setContrast(0);
      setSaturation(0);
      setHue(0);
      setBlurPreviewing(false);
      setArtFilter('none');
      setGradientMapId(null);
      setStatusMsg(null);
      onPreviewEffect(null, scope);
    }
  }, [open, onPreviewEffect, scope]);

  // Live non-destructive canvas preview when adjusting Gradient Map, Color Grading, Blur, Relief HQ, or Oil Paint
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
    // Clear any pending slider preview before applying an instant pixel effect
    if (hasPendingAdjust || blurPreviewing || artFilter !== 'none' || gradientMapId !== null) {
      setBrightness(0);
      setContrast(0);
      setSaturation(0);
      setHue(0);
      setBlurPreviewing(false);
      setArtFilter('none');
      setGradientMapId(null);
      onPreviewEffect(null, scope);
    }
    const applied = onApplyEffect(effect, scope);
    if (applied) {
      const targetName = scope === 'active' ? activeLayer?.name ?? 'Active Layer' : 'All Visible';
      setStatusMsg({ text: `Applied ${label} · ${targetName}` });
    } else {
      setStatusMsg({
        text:
          scope === 'active'
            ? `${activeLayer?.name ?? 'Active layer'} has no paint — switch to All Visible`
            : 'Canvas is empty — paint something first',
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
            ? `${activeLayer?.name ?? 'Active layer'} is empty — try All Visible`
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
            ? `${activeLayer?.name ?? 'Active layer'} is empty — try All Visible`
            : 'Canvas is empty',
        isWarn: true,
      });
    }
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2.5 sm:items-start sm:justify-end sm:p-4 sm:pt-16 pointer-events-none"
    >
      {/* Tap-outside dismiss area (leaves artwork crystal clear above the sheet) */}
      <div
        className="fixed inset-0 pointer-events-auto"
        onPointerDown={() => {
          onPreviewEffect(null, scope);
          onClose();
        }}
      />

      <motion.div
        {...getPanelMotionProps('sheet-right')}
        className={`relative z-10 pointer-events-auto w-full max-w-[356px] sm:w-[320px] rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl flex flex-col transition-[max-height] duration-200 overflow-hidden ${
          expanded ? 'max-h-[68dvh]' : 'max-h-[44dvh] sm:max-h-[60dvh]'
        }`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Mobile sheet drag handle / expand tap bar */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? 'Compact effects panel' : 'Expand effects panel'}
          className="sm:hidden pt-2 pb-1 flex flex-col items-center justify-center gap-0.5 text-[#9898A6]"
        >
          <div className="w-10 h-1 rounded-full bg-white/25" />
        </button>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-white/8 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Wand2 className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <h2 className="text-sm font-semibold tracking-tight text-[#F4F4F6] truncate">
              Canvas &amp; Layer Effects
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (hasPendingAdjust || blurPreviewing || artFilter !== 'none') {
                  resetAdjustments();
                } else {
                  onUndo();
                  setStatusMsg({ text: 'Undid last change' });
                }
              }}
              disabled={!canUndo && !hasPendingAdjust && !blurPreviewing && artFilter === 'none'}
              aria-label="Undo effect"
              title="Undo"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/10 disabled:opacity-30 transition"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Shrink panel to see canvas' : 'Expand panel'}
              className="sm:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/10 transition"
            >
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                onPreviewEffect(null, scope);
                onClose();
              }}
              aria-label="Close effects panel"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/10 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Status / Hidden-Layer Alert Bar */}
        {(activeLayerHidden || statusMsg) && (
          <div
            className={`px-4 py-2 border-b border-white/8 flex items-center justify-between gap-2 text-[11px] shrink-0 ${
              activeLayerHidden || statusMsg?.isWarn
                ? 'bg-amber-500/12 text-amber-200'
                : 'bg-[#E85D3F]/12 text-[#F4F4F6]'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {activeLayerHidden && <EyeOff className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">
                {activeLayerHidden
                  ? `${activeLayer?.name} is currently hidden`
                  : statusMsg?.text}
              </span>
            </div>
            {activeLayerHidden && activeLayer ? (
              <button
                type="button"
                onClick={() => onShowLayer(activeLayer.id)}
                className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-semibold whitespace-nowrap shrink-0"
              >
                Show Layer
              </button>
            ) : statusMsg?.isWarn && scope === 'active' ? (
              <button
                type="button"
                onClick={() => {
                  setScope('all');
                  setStatusMsg(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-white/12 hover:bg-white/20 text-white font-semibold whitespace-nowrap shrink-0"
              >
                All Visible
              </button>
            ) : null}
          </div>
        )}

        <div className="p-4 space-y-4 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          {/* Target Scope Toggle */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/8">
            <button
              type="button"
              onClick={() => {
                setScope('active');
                setStatusMsg(null);
              }}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-medium transition truncate ${
                scope === 'active'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#9898A6] hover:text-[#F4F4F6]'
              }`}
            >
              {activeLayer ? activeLayer.name : 'Active Layer'}
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('all');
                setStatusMsg(null);
              }}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                scope === 'all'
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#9898A6] hover:text-[#F4F4F6]'
              }`}
            >
              All Visible Layers
            </button>
          </div>

          {/* 1-Tap Canvas & Layer Pixel Effects */}
          <div>
            <div className="text-xs font-semibold text-[#F4F4F6] mb-2">
              Instant Color &amp; Tone Effects
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => triggerInstantEffect({ kind: 'invert' }, 'Invert')}
                className="min-h-[54px] px-2 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 flex flex-col items-center justify-center gap-1 text-[#F4F4F6] transition active:scale-95"
              >
                <Contrast className="w-4 h-4 text-[#E85D3F]" />
                <span className="text-[11px] font-medium">Invert</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  triggerInstantEffect({ kind: 'darken', amount: 0.24 }, 'Darken')
                }
                className="min-h-[54px] px-2 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 flex flex-col items-center justify-center gap-1 text-[#F4F4F6] transition active:scale-95"
              >
                <Moon className="w-4 h-4 text-[#8FB8F8]" />
                <span className="text-[11px] font-medium">Darken</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  triggerInstantEffect({ kind: 'lighten', amount: 0.24 }, 'Lighten')
                }
                className="min-h-[54px] px-2 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 flex flex-col items-center justify-center gap-1 text-[#F4F4F6] transition active:scale-95"
              >
                <Sun className="w-4 h-4 text-[#F8C858]" />
                <span className="text-[11px] font-medium">Lighten</span>
              </button>

              <button
                type="button"
                onClick={() => triggerInstantEffect({ kind: 'grayscale' }, 'B&W')}
                className="min-h-[50px] px-2 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 flex flex-col items-center justify-center gap-1 text-[#F4F4F6] transition active:scale-95"
              >
                <span className="w-4 h-4 rounded-full bg-gradient-to-r from-zinc-700 to-zinc-200 border border-white/25" />
                <span className="text-[11px] font-medium">B&amp;W</span>
              </button>

              <button
                type="button"
                onClick={() => triggerInstantEffect({ kind: 'sepia' }, 'Warm Sepia')}
                className="min-h-[50px] px-2 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 flex flex-col items-center justify-center gap-1 text-[#F4F4F6] transition active:scale-95"
              >
                <Palette className="w-4 h-4 text-[#D9A16B]" />
                <span className="text-[11px] font-medium">Warm Sepia</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  triggerInstantEffect({ kind: 'blur', radius: blurRadius }, `Blur ${blurRadius}px`)
                }
                className="min-h-[50px] px-2 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/8 flex flex-col items-center justify-center gap-1 text-[#F4F4F6] transition active:scale-95"
              >
                <Droplets className="w-4 h-4 text-[#6AD4F5]" />
                <span className="text-[11px] font-medium">Blur {blurRadius}px</span>
              </button>
            </div>

            {/* Live Gaussian Blur Strength Slider */}
            <div className="mt-2.5 space-y-2">
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] text-[#9898A6] whitespace-nowrap">Blur Strength</span>
                <input
                  type="range"
                  min={2}
                  max={28}
                  value={blurRadius}
                  onChange={(e) => {
                    setArtFilter('none');
                    setBlurRadius(Number(e.target.value));
                    setBlurPreviewing(true);
                  }}
                  aria-label="Blur strength"
                  className="flex-1 studio-slider h-6"
                />
                <span className="text-[11px] font-mono tabular-nums text-[#F4F4F6] w-8 text-right">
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
                    className="flex-1 min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/12 text-[#F4F4F6] text-xs font-medium transition"
                  >
                    Cancel Preview
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyBlurPreview}
                    className="flex-1 min-h-[38px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                  >
                    Apply {blurRadius}px Blur
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Gradient Map: Single-Touch Luminance Color Mapping */}
          <div className="pt-3 border-t border-white/8 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F4F4F6]">Gradient Map</span>
              <span className="text-[10.5px] text-[#9898A6]">1-touch live color grade</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {GRADIENT_MAP_PRESETS.map((preset) => {
                const active = gradientMapId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setBlurPreviewing(false);
                      setArtFilter('none');
                      setGradientMapId((prev) => (prev === preset.id ? null : preset.id));
                    }}
                    className={`p-2 rounded-xl border text-left transition active:scale-[0.97] space-y-1.5 ${
                      active
                        ? 'bg-[#E85D3F]/18 border-[#E85D3F]/75'
                        : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8'
                    }`}
                  >
                    <div
                      className="h-3 w-full rounded-md border border-white/15"
                      style={{
                        background: `linear-gradient(90deg, ${preset.stops.join(', ')})`,
                      }}
                    />
                    <div
                      className={`text-[10.5px] font-semibold truncate ${
                        active ? 'text-[#E85D3F]' : 'text-[#ECECF2]'
                      }`}
                    >
                      {preset.label}
                    </div>
                  </button>
                );
              })}
            </div>

            {gradientMapId && (
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9898A6]">Blend Intensity</span>
                    <span className="font-mono tabular-nums text-[#F4F4F6]">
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
                    className="w-full studio-slider h-6"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setGradientMapId(null);
                      onPreviewEffect(null, scope);
                    }}
                    className="flex-1 min-h-[36px] rounded-xl bg-white/[0.06] hover:bg-white/12 text-[#F4F4F6] text-xs font-medium transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const preset = GRADIENT_MAP_PRESETS.find((p) => p.id === gradientMapId);
                      if (!preset) return;
                      onPreviewEffect(null, scope);
                      const applied = onApplyEffect(
                        {
                          kind: 'gradient-map',
                          stops: preset.stops,
                          intensity: gradientIntensity,
                        },
                        scope
                      );
                      setGradientMapId(null);
                      setStatusMsg(
                        applied
                          ? { text: `Applied ${preset.label} Gradient Map` }
                          : { text: 'Layer has no paint — paint first', isWarn: true }
                      );
                    }}
                    className="flex-1 min-h-[36px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                  >
                    Apply Gradient
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Artistic Style Filters: Relief HQ & Oil Paint */}
          <div className="pt-3 border-t border-white/8 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F4F4F6]">Artistic Filters</span>
              <span className="text-[10.5px] text-[#9898A6]">Live preview</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setBlurPreviewing(false);
                  setArtFilter((prev) => (prev === 'relief-hq' ? 'none' : 'relief-hq'));
                }}
                className={`min-h-[50px] px-2.5 py-2 rounded-xl border flex items-center gap-2 text-left transition active:scale-[0.98] ${
                  artFilter === 'relief-hq'
                    ? 'bg-[#E85D3F]/20 border-[#E85D3F]/75 text-[#F4F4F6]'
                    : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/8 text-[#F4F4F6]'
                }`}
              >
                <Sparkles className="w-4 h-4 text-[#F5C06A] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold leading-tight">Relief HQ</div>
                  <div className="text-[9.5px] text-[#9898A6] leading-tight">3D puffy emboss</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setBlurPreviewing(false);
                  setArtFilter((prev) => (prev === 'oil-paint' ? 'none' : 'oil-paint'));
                }}
                className={`min-h-[50px] px-2.5 py-2 rounded-xl border flex items-center gap-2 text-left transition active:scale-[0.98] ${
                  artFilter === 'oil-paint'
                    ? 'bg-[#E85D3F]/20 border-[#E85D3F]/75 text-[#F4F4F6]'
                    : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/8 text-[#F4F4F6]'
                }`}
              >
                <Paintbrush className="w-4 h-4 text-[#7CC4F8] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold leading-tight">Oil Paint</div>
                  <div className="text-[9.5px] text-[#9898A6] leading-tight">Painterly impasto</div>
                </div>
              </button>
            </div>

            {artFilter === 'relief-hq' && (
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9898A6]">3D Depth</span>
                    <span className="font-mono tabular-nums text-[#F4F4F6]">{reliefDepth}px</span>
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
                    <span className="text-[#9898A6]">Light Angle</span>
                    <span className="font-mono tabular-nums text-[#F4F4F6]">{reliefAngle}°</span>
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
                    <span className="text-[#9898A6]">Gloss Shine</span>
                    <span className="font-mono tabular-nums text-[#F4F4F6]">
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
                    className="flex-1 min-h-[36px] rounded-xl bg-white/[0.06] hover:bg-white/12 text-[#F4F4F6] text-xs font-medium transition"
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
                          : { text: 'Layer has no paint — paint first', isWarn: true }
                      );
                    }}
                    className="flex-1 min-h-[36px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                  >
                    Apply Relief HQ
                  </button>
                </div>
              </div>
            )}

            {artFilter === 'oil-paint' && (
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#9898A6]">Brush Stroke Size</span>
                    <span className="font-mono tabular-nums text-[#F4F4F6]">{oilRadius}px</span>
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
                    <span className="text-[#9898A6]">Impasto Richness</span>
                    <span className="font-mono tabular-nums text-[#F4F4F6]">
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
                    className="flex-1 min-h-[36px] rounded-xl bg-white/[0.06] hover:bg-white/12 text-[#F4F4F6] text-xs font-medium transition"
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
                          ? { text: 'Applied Oil Paint Filter' }
                          : { text: 'Layer has no paint — paint first', isWarn: true }
                      );
                    }}
                    className="flex-1 min-h-[36px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition active:scale-[0.98]"
                  >
                    Apply Oil Paint
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* See-Through Layer & Blend Mode Controls */}
          {activeLayer && (
            <div className="pt-3 border-t border-white/8 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                    See-Through Layer ({activeLayer.name})
                  </div>
                  <div className="text-[11px] text-[#9898A6]">
                    Make this layer translucent for tracing, ghosts, or glass overlays
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextOp = isSeeThrough ? 1 : 0.35;
                    onChangeLayerOpacity(activeLayer.id, nextOp, true);
                    setStatusMsg({
                      text: `${activeLayer.name} opacity set to ${Math.round(nextOp * 100)}%`,
                    });
                  }}
                  className={`min-h-[38px] px-3 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 shrink-0 transition ${
                    isSeeThrough
                      ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                      : 'bg-white/[0.05] border-white/10 text-[#F4F4F6] hover:bg-white/10'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isSeeThrough ? 'Solid' : '35%'}</span>
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-[#9898A6]">Layer Visibility / Opacity</span>
                  <span className="font-mono tabular-nums text-[#F4F4F6]">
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

              <div>
                <div className="text-[11px] text-[#9898A6] mb-1.5">Layer Blend Effect</div>
                <div className="grid grid-cols-4 gap-1">
                  {QUICK_BLEND_MODES.map((mode) => {
                    const active = activeLayer.blendMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          onChangeBlendMode(activeLayer.id, mode);
                          setStatusMsg({
                            text: `${activeLayer.name} blend · ${BLEND_MODE_LABELS[mode]}`,
                          });
                        }}
                        className={`min-h-[36px] px-1.5 rounded-lg border text-[10px] font-medium truncate transition ${
                          active
                            ? 'bg-[#E85D3F]/20 border-[#E85D3F]/65 text-[#F4F4F6]'
                            : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {BLEND_MODE_LABELS[mode]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Live Color & Tone Sliders (Brightness, Contrast, Saturation, Hue) */}
          <div className="pt-3 border-t border-white/8 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F4F4F6]">
                Fine Color Grading (Live Preview)
              </span>
              {hasPendingAdjust && (
                <button
                  type="button"
                  onClick={resetAdjustments}
                  className="text-[11px] text-[#9898A6] hover:text-[#F4F4F6] flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9898A6]">Darken / Lighten</span>
                  <span className="font-mono tabular-nums text-[#F4F4F6]">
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
                    setBrightness(Number(e.target.value));
                  }}
                  aria-label="Brightness"
                  className="w-full studio-slider h-6"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9898A6]">Contrast</span>
                  <span className="font-mono tabular-nums text-[#F4F4F6]">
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
                    setContrast(Number(e.target.value));
                  }}
                  aria-label="Contrast"
                  className="w-full studio-slider h-6"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9898A6]">Saturation</span>
                  <span className="font-mono tabular-nums text-[#F4F4F6]">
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
                    setSaturation(Number(e.target.value));
                  }}
                  aria-label="Saturation"
                  className="w-full studio-slider h-6"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9898A6]">Hue Shift</span>
                  <span className="font-mono tabular-nums text-[#F4F4F6]">{hue}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={hue}
                  onChange={(e) => {
                    setBlurPreviewing(false);
                    setHue(Number(e.target.value));
                  }}
                  aria-label="Hue shift"
                  className="w-full studio-slider h-6"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleApplyAdjust}
              disabled={!hasPendingAdjust}
              className="w-full min-h-[44px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-35 text-white text-xs font-semibold transition active:scale-[0.98]"
            >
              Apply Color Grading ({scope === 'active' ? 'Active Layer' : 'All Visible'})
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
