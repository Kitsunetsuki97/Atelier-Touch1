import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Download,
  Droplets,
  Eraser,
  ImagePlus,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  BrushShaderParams,
  BrushTipShapeId,
  BrushToolType,
  CustomBrushPreset,
  DEFAULT_BRUSH_SHADER_PARAMS,
  TOOL_DESCRIPTIONS,
  ToolSettings,
  getEffectiveMixSpeed,
  getMixSpeedLabel,
} from '../types/studio';
import {
  ActiveStrokeSession,
  createStrokeSession,
  finishStrokeTaper,
  preloadCustomBrushTip,
  renderStrokeSegment,
  stampInitialPoint,
} from '../utils/brushEngine';
import { decodeAbrFile, encodeAbrBrushPack } from '../utils/abrCodec';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';

interface BrushStudioModalProps {
  open: boolean;
  brushTool: BrushToolType;
  customBrush: CustomBrushPreset | null;
  settings: ToolSettings;
  activeColor: string;
  onClose: () => void;
  onUpdateSettings: (partial: Partial<ToolSettings>) => void;
  onSaveAsPreset: (name: string, nextSettings: ToolSettings) => void;
  onImportAbrPresets: (packName: string, presets: CustomBrushPreset[]) => void;
  onShowToast?: (message: string) => void;
}

type StudioTab = 'stroke' | 'shape' | 'grain' | 'dynamics';

const TIP_SHAPE_OPTIONS: { id: BrushTipShapeId; label: string }[] = [
  { id: 'round', label: 'Round' },
  { id: 'chisel', label: 'Chisel' },
  { id: 'charcoal', label: 'Charcoal' },
  { id: 'bristle', label: 'Bristle' },
  { id: 'cloud', label: 'Soft Cloud' },
  { id: 'spatter', label: 'Spatter' },
];

const PAD_SWATCHES = ['#F4F4F6', '#E85D3F', '#38BDF8', '#FACC15', '#22C55E', '#141418'];

const ShaderSliderRow: React.FC<{
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}> = ({ label, valueLabel, min, max, step, value, onChange }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-[12px]">
      <span className="text-[#141418] font-medium">{label}</span>
      <span className="text-[#52525E] font-mono tabular-nums text-[11px]">{valueLabel}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 rounded-full bg-black/15 accent-[#E85D3F] cursor-pointer"
    />
  </div>
);

export const BrushStudioModal: React.FC<BrushStudioModalProps> = ({
  open,
  brushTool,
  customBrush,
  settings,
  activeColor,
  onClose,
  onUpdateSettings,
  onSaveAsPreset,
  onImportAbrPresets,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('stroke');
  const [presetName, setPresetName] = useState<string>('');
  const [padColor, setPadColor] = useState<string>(
    activeColor.toUpperCase() === '#F4F4F6' || activeColor.toUpperCase() === '#FFFFFF'
      ? '#141418'
      : activeColor
  );
  const [padLightBg, setPadLightBg] = useState<boolean>(true);
  const [hasUserDrawn, setHasUserDrawn] = useState<boolean>(false);
  const [exportingAbr, setExportingAbr] = useState<boolean>(false);

  const padCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const padSessionRef = useRef<ActiveStrokeSession | null>(null);
  const tipUploadRef = useRef<HTMLInputElement | null>(null);
  const abrImportRef = useRef<HTMLInputElement | null>(null);

  const shader: BrushShaderParams = {
    ...DEFAULT_BRUSH_SHADER_PARAMS,
    ...(settings.shaderParams ?? {}),
  };

  useEffect(() => {
    if (!open) return;
    setPresetName(customBrush?.name ?? `${TOOL_DESCRIPTIONS[brushTool]?.label ?? 'Brush'} Studio`);
    setPadColor(
      activeColor.toUpperCase() === '#F4F4F6' || activeColor.toUpperCase() === '#FFFFFF'
        ? '#141418'
        : activeColor
    );
    setHasUserDrawn(false);
  }, [open, customBrush?.id, customBrush?.name, brushTool, activeColor]);

  const updateShader = useCallback(
    (partial: Partial<BrushShaderParams>) => {
      const nextShader: BrushShaderParams = {
        ...DEFAULT_BRUSH_SHADER_PARAMS,
        ...(settings.shaderParams ?? {}),
        ...partial,
        enabled: true,
      };
      onUpdateSettings({ shaderParams: nextShader });
    },
    [onUpdateSettings, settings.shaderParams]
  );

  // Render an automatic expressive S-curve preview whenever settings change & user hasn't sketched on the pad
  const renderSamplePreview = useCallback(() => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const previewSettings: ToolSettings = {
      ...settings,
      size: Math.min(72, Math.max(8, settings.size)),
    };
    const strokeHex =
      padLightBg && (padColor.toUpperCase() === '#F4F4F6' || padColor.toUpperCase() === '#FFFFFF')
        ? '#141418'
        : !padLightBg && padColor.toUpperCase() === '#141418'
        ? '#F4F4F6'
        : padColor;

    const startX = w * 0.12;
    const startY = h * 0.56;
    const session = createStrokeSession(
      brushTool,
      strokeHex,
      previewSettings,
      startX,
      startY,
      0.22,
      'pen',
      100,
      w,
      h,
      'off',
      777
    );
    stampInitialPoint(ctx, session);

    const steps = 48;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = w * (0.12 + t * 0.76);
      const y = h * (0.52 - Math.sin(t * Math.PI * 2) * 0.24);
      const pressure = Math.sin(t * Math.PI) * 0.85 + 0.15;
      renderStrokeSegment(ctx, session, x, y, pressure, 100 + i * 12);
    }
    finishStrokeTaper(ctx, session);
  }, [brushTool, padColor, padLightBg, settings]);

  useEffect(() => {
    if (!open || hasUserDrawn) return;
    const id = requestAnimationFrame(renderSamplePreview);
    if (shader.tipImageDataUrl) {
      preloadCustomBrushTip(shader.tipImageDataUrl, () => {
        requestAnimationFrame(renderSamplePreview);
      });
    }
    return () => cancelAnimationFrame(id);
  }, [open, hasUserDrawn, renderSamplePreview, shader.tipImageDataUrl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const getPadPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  const handlePadPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const canvas = padCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    if (!hasUserDrawn) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setHasUserDrawn(true);
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getPadPoint(e);
    const strokeHex =
      padLightBg && (padColor.toUpperCase() === '#F4F4F6' || padColor.toUpperCase() === '#FFFFFF')
        ? '#141418'
        : !padLightBg && padColor.toUpperCase() === '#141418'
        ? '#F4F4F6'
        : padColor;

    const session = createStrokeSession(
      brushTool,
      strokeHex,
      { ...settings, size: Math.min(96, Math.max(2, settings.size)) },
      pt.x,
      pt.y,
      e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.72,
      e.pointerType,
      performance.now(),
      canvas.width,
      canvas.height,
      'off'
    );
    padSessionRef.current = session;
    stampInitialPoint(ctx, session);
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const session = padSessionRef.current;
    const canvas = padCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!session || !canvas || !ctx) return;
    e.stopPropagation();
    const pt = getPadPoint(e);
    renderStrokeSegment(
      ctx,
      session,
      pt.x,
      pt.y,
      e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.72,
      performance.now()
    );
  };

  const handlePadPointerUp = () => {
    const session = padSessionRef.current;
    const canvas = padCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (session && ctx) {
      finishStrokeTaper(ctx, session);
    }
    padSessionRef.current = null;
  };

  const handleClearPad = () => {
    const canvas = padCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasUserDrawn(false);
  };

  const handleTipImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      const maxDim = 200;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(16, Math.round(img.naturalWidth * scale));
      c.height = Math.max(16, Math.round(img.naturalHeight * scale));
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const id = ctx.getImageData(0, 0, c.width, c.height);
      const d = id.data;
      // Convert opaque grayscale tip images into clean alpha mask automatically
      let hasTransparency = false;
      for (let i = 3; i < d.length; i += 4) {
        if (d[i] < 240) {
          hasTransparency = true;
          break;
        }
      }
      for (let i = 0; i < d.length; i += 4) {
        const alpha = hasTransparency
          ? d[i + 3]
          : Math.round(255 - (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
        d[i + 3] = alpha;
      }
      ctx.putImageData(id, 0, 0);
      const tipDataUrl = c.toDataURL('image/png');
      preloadCustomBrushTip(tipDataUrl);
      updateShader({
        tipShape: 'custom',
        tipImageDataUrl: tipDataUrl,
        tipSourceName: file.name.replace(/\.[^.]+$/, ''),
      });
      onShowToast?.('Loaded custom brush tip');
    } catch {
      onShowToast?.('Unable to load tip image');
    }
  };

  const handleImportAbrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const decoded = decodeAbrFile(buf, file.name);
      onImportAbrPresets(decoded.packName, decoded.brushes);
      if (decoded.brushes[0]?.settings.shaderParams?.tipImageDataUrl) {
        preloadCustomBrushTip(decoded.brushes[0].settings.shaderParams.tipImageDataUrl);
      }
    } catch (err) {
      onShowToast?.(err instanceof Error ? err.message : 'Unable to parse .ABR brush pack');
    }
  };

  const handleExportAbr = async () => {
    if (exportingAbr) return;
    setExportingAbr(true);
    try {
      const cleanName = presetName.trim() || TOOL_DESCRIPTIONS[brushTool]?.label || 'Brush';
      const blob = await encodeAbrBrushPack([
        { name: cleanName, baseTool: brushTool, settings },
      ]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cleanName.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase()}.abr`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      onShowToast?.(`Exported "${cleanName}.abr"`);
    } catch {
      onShowToast?.('Failed to export .ABR');
    } finally {
      setExportingAbr(false);
    }
  };

  const handleResetShader = () => {
    onUpdateSettings({
      shaderParams: { ...DEFAULT_BRUSH_SHADER_PARAMS, enabled: false },
    });
    setHasUserDrawn(false);
    onShowToast?.('Reset Brush Studio shader');
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 bg-black/35 backdrop-blur-md flex items-center justify-center p-2 pl-[max(8px,env(safe-area-inset-left,0px))] pr-[max(8px,env(safe-area-inset-right,0px))] pt-[max(8px,env(safe-area-inset-top,0px))] pb-[max(8px,env(safe-area-inset-bottom,0px))] sm:p-5"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Brush Shader Studio"
        onPointerDown={(e) => e.stopPropagation()}
        className="w-full max-w-[min(800px,calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] max-h-[min(84dvh,calc(100dvh-16px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)))] [@media(max-height:500px)]:max-h-[calc(100dvh-12px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] rounded-2xl bg-white border border-black/12 shadow-2xl text-[#141418] flex flex-col overflow-hidden"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sliders className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold leading-tight truncate">
                Brush Shader Studio
              </div>
              <div className="text-[11px] text-[#52525E] truncate">
                {customBrush?.name ?? TOOL_DESCRIPTIONS[brushTool]?.label ?? 'Brush'} ·{' '}
                {shader.enabled ? 'Custom Shader Active' : 'Native Engine'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => abrImportRef.current?.click()}
              className="min-h-[38px] px-2.5 rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#141418] text-[11.5px] font-medium flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import .ABR</span>
            </button>
            <button
              type="button"
              onClick={handleExportAbr}
              disabled={exportingAbr}
              className="min-h-[38px] px-2.5 rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#141418] text-[11.5px] font-medium flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .ABR</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Brush Studio"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Hidden Inputs */}
        <input
          ref={tipUploadRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleTipImageUpload}
        />
        <input
          ref={abrImportRef}
          type="file"
          accept=".abr,application/octet-stream"
          className="hidden"
          onChange={handleImportAbrFile}
        />

        {/* Body: Live Drawing Pad + Parameter Inspector */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_320px] overflow-hidden">
          {/* Left: Interactive Live Stroke Test Pad */}
          <div className="flex flex-col p-3.5 sm:p-4 border-b md:border-b-0 md:border-r border-black/10 min-h-[210px] md:min-h-0">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5">
                {PAD_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setPadColor(hex)}
                    aria-label={`Test ink ${hex}`}
                    className={`w-6 h-6 rounded-full border transition ${
                      padColor.toUpperCase() === hex.toUpperCase()
                        ? 'border-[#E85D3F] ring-2 ring-[#E85D3F]/30 scale-110'
                        : 'border-black/20'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPadLightBg((v) => !v)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] text-[11px] font-medium text-[#141418] transition"
                >
                  {padLightBg ? 'Dark Pad' : 'Light Pad'}
                </button>
                <button
                  type="button"
                  onClick={handleClearPad}
                  className="min-h-[32px] px-2.5 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] text-[11px] font-medium text-[#141418] flex items-center gap-1 transition"
                >
                  <Eraser className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            <div
              className={`relative flex-1 min-h-[155px] md:min-h-[320px] rounded-xl border border-black/12 overflow-hidden touch-none select-none ${
                padLightBg ? 'bg-[#F5F6F8]' : 'bg-[#121216]'
              }`}
            >
              <canvas
                ref={padCanvasRef}
                width={720}
                height={480}
                onPointerDown={handlePadPointerDown}
                onPointerMove={handlePadPointerMove}
                onPointerUp={handlePadPointerUp}
                onPointerCancel={handlePadPointerUp}
                className="w-full h-full block cursor-crosshair touch-none"
              />
              {!hasUserDrawn && (
                <div
                  className={`pointer-events-none absolute bottom-2.5 left-3 text-[11px] ${
                    padLightBg ? 'text-[#646472]' : 'text-[#8E8E9E]'
                  }`}
                >
                  Draw here with stylus, touch, or mouse to test live brush physics
                </div>
              )}
            </div>

            {/* Preset Save Strip */}
            <div className="mt-3 flex items-center gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Brush preset name"
                aria-label="Brush preset name"
                className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#F3F4F6] border border-black/12 text-[12.5px] text-[#141418] placeholder:text-[#646472] focus:outline-none focus:border-[#E85D3F]"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = presetName.trim() || 'Custom Shader Brush';
                  onSaveAsPreset(clean, {
                    ...settings,
                    shaderParams: { ...shader, enabled: true },
                  });
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1.5 transition shrink-0 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Preset</span>
              </button>
            </div>
          </div>

          {/* Right: Categorized Shader Parameter Controls */}
          <div className="flex flex-col min-h-0 overflow-hidden">
            {/* 4-Tab Selector */}
            <div className="grid grid-cols-4 gap-1 p-2 border-b border-black/10 shrink-0">
              {(
                [
                  { id: 'stroke', label: 'Stroke' },
                  { id: 'shape', label: 'Shape' },
                  { id: 'grain', label: 'Pigment' },
                  { id: 'dynamics', label: 'Dynamics' },
                ] as { id: StudioTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[38px] rounded-lg text-[11.5px] font-semibold transition whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-[#E85D3F] text-white'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.05]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Scrollable Parameter Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {activeTab === 'stroke' && (
                <>
                  <ShaderSliderRow
                    label="Brush Size"
                    valueLabel={`${Math.round(settings.size)} px`}
                    min={1}
                    max={220}
                    step={1}
                    value={settings.size}
                    onChange={(v) => onUpdateSettings({ size: v })}
                  />
                  <ShaderSliderRow
                    label="Opacity"
                    valueLabel={`${Math.round(settings.opacity * 100)}%`}
                    min={0.05}
                    max={1}
                    step={0.01}
                    value={settings.opacity}
                    onChange={(v) => onUpdateSettings({ opacity: v })}
                  />
                  <ShaderSliderRow
                    label="Stamp Spacing"
                    valueLabel={`${Math.round(shader.spacing * 100)}%`}
                    min={0.05}
                    max={1.2}
                    step={0.01}
                    value={shader.spacing}
                    onChange={(v) => updateShader({ spacing: v })}
                  />
                  <ShaderSliderRow
                    label="StreamLine Stabilization"
                    valueLabel={`${Math.round(settings.streamline * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.streamline}
                    onChange={(v) => onUpdateSettings({ streamline: v })}
                  />
                  <ShaderSliderRow
                    label="Tip Taper"
                    valueLabel={`${Math.round(settings.taper * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.taper}
                    onChange={(v) => onUpdateSettings({ taper: v })}
                  />
                  <ShaderSliderRow
                    label="Scatter Dispersal"
                    valueLabel={`${Math.round(shader.scatter * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.scatter}
                    onChange={(v) => updateShader({ scatter: v })}
                  />
                </>
              )}

              {activeTab === 'shape' && (
                <>
                  <div className="space-y-2">
                    <div className="text-[12px] font-medium text-[#141418]">Tip Geometry</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {TIP_SHAPE_OPTIONS.map((opt) => {
                        const active = shader.enabled && shader.tipShape === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateShader({
                                tipShape: opt.id,
                                tipImageDataUrl: undefined,
                                tipSourceName: undefined,
                              })
                            }
                            className={`min-h-[38px] rounded-xl text-[11.5px] font-medium border transition ${
                              active
                                ? 'bg-[#E85D3F]/14 border-[#E85D3F] text-[#141418]'
                                : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:bg-[#ECEEF2]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom .ABR / PNG Tip Bitmap Slot */}
                  <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#F3F4F6] border border-black/10">
                    <div className="w-12 h-12 rounded-lg bg-[#1C1C22] border border-black/15 flex items-center justify-center overflow-hidden shrink-0">
                      {shader.tipImageDataUrl ? (
                        <img
                          src={shader.tipImageDataUrl}
                          alt="Custom brush tip"
                          className="w-10 h-10 object-contain"
                        />
                      ) : (
                        <Sparkles className="w-4 h-4 text-[#9898A6]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[12px] font-medium text-[#141418] truncate">
                        {shader.tipSourceName ?? 'Custom Tip Image'}
                      </div>
                      <div className="text-[10.5px] text-[#52525E]">
                        {shader.tipImageDataUrl ? 'Sampled bitmap active' : 'Load PNG or .ABR tip'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => tipUploadRef.current?.click()}
                      className="min-h-[36px] px-2.5 rounded-lg bg-black/[0.06] hover:bg-black/[0.11] text-[11px] font-semibold text-[#141418] flex items-center gap-1 shrink-0 transition"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Load</span>
                    </button>
                  </div>

                  <ShaderSliderRow
                    label="Roundness"
                    valueLabel={`${Math.round(shader.roundness * 100)}%`}
                    min={0.15}
                    max={1}
                    step={0.01}
                    value={shader.roundness}
                    onChange={(v) => updateShader({ roundness: v })}
                  />
                  <ShaderSliderRow
                    label="Tip Rotation Angle"
                    valueLabel={`${Math.round(shader.angle)}°`}
                    min={-180}
                    max={180}
                    step={1}
                    value={shader.angle}
                    onChange={(v) => updateShader({ angle: v })}
                  />
                  <ShaderSliderRow
                    label="Edge Hardness"
                    valueLabel={`${Math.round(shader.hardness * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.hardness}
                    onChange={(v) => updateShader({ hardness: v })}
                  />

                  <button
                    type="button"
                    onClick={() => updateShader({ followStrokeAngle: !shader.followStrokeAngle })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#F3F4F6] hover:bg-[#ECEEF2] border border-black/10 flex items-center justify-between text-[12px] transition"
                  >
                    <span className="text-[#141418] font-medium">Follow Stroke Direction</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        shader.followStrokeAngle ? 'text-[#E85D3F]' : 'text-[#646472]'
                      }`}
                    >
                      {shader.followStrokeAngle ? 'On' : 'Off'}
                    </span>
                  </button>
                </>
              )}

              {activeTab === 'grain' && (
                <>
                  {/* Canvas Color Mixing Controls */}
                  {(() => {
                    const effectiveMix = getEffectiveMixSpeed(settings);
                    const mixOn = effectiveMix > 0.05;
                    return (
                      <div className="p-3 rounded-xl bg-[#F3F4F6] border border-black/10 space-y-2.5">
                        <ShaderSliderRow
                          label="Canvas Color Mix Speed"
                          valueLabel={
                            mixOn
                              ? `${getMixSpeedLabel(effectiveMix)} · ${Math.round(effectiveMix * 100)}%`
                              : 'Off'
                          }
                          min={0}
                          max={1}
                          step={0.02}
                          value={effectiveMix}
                          onChange={(v) => onUpdateSettings({ mixSpeed: v })}
                        />

                        <div className="grid grid-cols-4 gap-1.5">
                          {[
                            { label: 'Off', val: 0 },
                            { label: 'Slow', val: 0.25 },
                            { label: 'Fast', val: 0.75 },
                            { label: 'Instant', val: 1 },
                          ].map((preset) => {
                            const active =
                              preset.val === 0
                                ? effectiveMix <= 0.05
                                : Math.abs(effectiveMix - preset.val) <= 0.12;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => onUpdateSettings({ mixSpeed: preset.val })}
                                className={`h-8 rounded-lg text-[11px] font-semibold border transition ${
                                  active
                                    ? preset.val === 0
                                      ? 'bg-black/10 border-black/25 text-[#141418]'
                                      : 'bg-sky-500/15 border-sky-600/50 text-sky-800'
                                    : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(settings.mixDryPaint)}
                          disabled={!mixOn}
                          onClick={() =>
                            onUpdateSettings({ mixDryPaint: !settings.mixDryPaint })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl bg-white hover:bg-[#FAFAFC] disabled:opacity-40 border border-black/10 flex items-center justify-between text-left transition"
                        >
                          <div>
                            <div className="text-[12px] font-semibold text-[#141418]">
                              Mix Over Dry Paint
                            </div>
                            <div className="text-[10.5px] text-[#52525E]">
                              {settings.mixDryPaint
                                ? 'Blends both wet & already-dry strokes'
                                : 'Only blends with freshly painted wet strokes'}
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              settings.mixDryPaint ? 'text-sky-700' : 'text-[#646472]'
                            }`}
                          >
                            {settings.mixDryPaint ? 'Wet & Dry' : 'Wet Only'}
                          </span>
                        </button>
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ pigmentMixing: !(settings.pigmentMixing ?? true) })
                    }
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[#F3F4F6] hover:bg-[#ECEEF2] border border-black/10 flex items-center justify-between text-left transition"
                  >
                    <div className="flex items-center gap-2">
                      <Droplets className="w-4 h-4 text-[#E85D3F] shrink-0" />
                      <div>
                        <div className="text-[12px] font-semibold text-[#141418]">
                          Kubelka-Munk Pigment Mix
                        </div>
                        <div className="text-[10.5px] text-[#52525E]">
                          Spectral color physics (blue + yellow → green)
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${
                        (settings.pigmentMixing ?? true) ? 'text-[#E85D3F]' : 'text-[#646472]'
                      }`}
                    >
                      {(settings.pigmentMixing ?? true) ? 'On' : 'Off'}
                    </span>
                  </button>

                  <ShaderSliderRow
                    label="Paint Wetness"
                    valueLabel={`${Math.round((settings.wetness ?? 0) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.wetness ?? 0}
                    onChange={(v) => onUpdateSettings({ wetness: v })}
                  />
                  <ShaderSliderRow
                    label="Paper Grain Depth"
                    valueLabel={`${Math.round(shader.grainDepth * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.grainDepth}
                    onChange={(v) => updateShader({ grainDepth: v })}
                  />
                  <ShaderSliderRow
                    label="Grain Scale"
                    valueLabel={`${shader.grainScale.toFixed(1)}×`}
                    min={0.4}
                    max={2.8}
                    step={0.1}
                    value={shader.grainScale}
                    onChange={(v) => updateShader({ grainScale: v })}
                  />
                  <ShaderSliderRow
                    label="Bristle Spread"
                    valueLabel={`${Math.round((settings.bristleSpread ?? 0) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.bristleSpread ?? 0}
                    onChange={(v) => onUpdateSettings({ bristleSpread: v })}
                  />
                </>
              )}

              {activeTab === 'dynamics' && (
                <>
                  <ShaderSliderRow
                    label="Pressure → Size"
                    valueLabel={`${Math.round(shader.pressureSize * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.pressureSize}
                    onChange={(v) => updateShader({ pressureSize: v })}
                  />
                  <ShaderSliderRow
                    label="Pressure → Opacity"
                    valueLabel={`${Math.round(shader.pressureOpacity * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.pressureOpacity}
                    onChange={(v) => updateShader({ pressureOpacity: v })}
                  />
                  <ShaderSliderRow
                    label="Size Jitter"
                    valueLabel={`${Math.round(shader.sizeJitter * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.sizeJitter}
                    onChange={(v) => updateShader({ sizeJitter: v })}
                  />
                  <ShaderSliderRow
                    label="Opacity Jitter"
                    valueLabel={`${Math.round(shader.opacityJitter * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.opacityJitter}
                    onChange={(v) => updateShader({ opacityJitter: v })}
                  />
                  <ShaderSliderRow
                    label="Angle Jitter"
                    valueLabel={`${Math.round(shader.angleJitter * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.angleJitter}
                    onChange={(v) => updateShader({ angleJitter: v })}
                  />
                  <ShaderSliderRow
                    label="Color Jitter"
                    valueLabel={`${Math.round((settings.colorRandomness ?? 0) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.colorRandomness ?? 0}
                    onChange={(v) => onUpdateSettings({ colorRandomness: v })}
                  />
                </>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-4 py-3 border-t border-black/10 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResetShader}
                className="min-h-[40px] px-3 rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#52525E] hover:text-[#141418] text-xs font-medium flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-xl bg-[#141418] hover:bg-[#282832] text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Done</span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
