import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Camera,
  Check,
  Dices,
  Grid2X2,
  ImagePlus,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  DEFAULT_BRUSH_SHADER_PARAMS,
  type BrushToolType,
  type ToolSettings,
} from '../types/studio';
import {
  ActiveStrokeSession,
  createStrokeSession,
  finishStrokeTaper,
  preloadCustomBrushTip,
  renderStrokeSegment,
  stampInitialPoint,
} from '../utils/brushEngine';
import {
  DEFAULT_DIGITAL_VARIATION_PARAMS,
  DigitalVariationParams,
  PROCEDURAL_TIP_CATALOG,
  ProceduralTipId,
  SEAMLESS_GRAIN_CATALOG,
  SeamlessGrainId,
  makeSeamlessTileCanvas,
  synthesizeGrainVariationCanvas,
  synthesizeTipVariationCanvas,
} from '../utils/brushes';
import { saveUserTexture } from '../utils/userBrushStore';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';

interface TipGrainCreatorModalProps {
  open: boolean;
  initialMode: 'tip' | 'grain';
  initialSource?: 'digital' | 'photo';
  brushTool?: BrushToolType;
  currentSettings?: ToolSettings;
  activeColor?: string;
  onClose: () => void;
  onSaveTip: (name: string, dataUrl: string) => void;
  onSaveGrain: (name: string, dataUrl: string) => void;
  onShowToast?: (message: string) => void;
}

const PROCESS_SIZE = 256;

const CreatorSlider: React.FC<{
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}> = ({ label, valueLabel, min, max, step, value, onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11.5px]">
      <span className="text-[#141418] font-medium">{label}</span>
      <span className="text-[#52525E] font-mono tabular-nums text-[10.5px]">{valueLabel}</span>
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

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function processPhotoCanvas(
  sourceImg: HTMLImageElement,
  opts: {
    mode: 'tip' | 'grain';
    autoInvert: boolean;
    blackPoint: number;
    whitePoint: number;
    contrast: number;
    edgeFeather: number;
    makeSeamless: boolean;
  }
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = PROCESS_SIZE;
  out.height = PROCESS_SIZE;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;

  const sw = sourceImg.naturalWidth;
  const sh = sourceImg.naturalHeight;
  const side = Math.min(sw, sh);
  const sx = Math.floor((sw - side) * 0.5);
  const sy = Math.floor((sh - side) * 0.5);
  ctx.clearRect(0, 0, PROCESS_SIZE, PROCESS_SIZE);
  ctx.drawImage(sourceImg, sx, sy, side, side, 0, 0, PROCESS_SIZE, PROCESS_SIZE);

  const imgData = ctx.getImageData(0, 0, PROCESS_SIZE, PROCESS_SIZE);
  const d = imgData.data;
  const bp = Math.min(opts.blackPoint, opts.whitePoint - 1);
  const wp = Math.max(opts.whitePoint, bp + 1);
  const span = wp - bp;
  const half = PROCESS_SIZE * 0.5;
  const featherPx = Math.max(0, opts.edgeFeather);

  for (let y = 0; y < PROCESS_SIZE; y++) {
    for (let x = 0; x < PROCESS_SIZE; x++) {
      const idx = (y * PROCESS_SIZE + x) * 4;
      const lum = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
      let t = (lum - bp) / span;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (opts.autoInvert) t = 1 - t;
      t = (t - 0.5) * opts.contrast + 0.5;
      t = t < 0 ? 0 : t > 1 ? 1 : t;

      if (featherPx > 0.5 && opts.mode === 'tip') {
        const dist = Math.hypot(x - half, y - half);
        const outerR = half - 2;
        const innerR = Math.max(4, outerR - featherPx * 2.2);
        if (dist > innerR) {
          const ef = 1 - Math.min(1, (dist - innerR) / Math.max(1, outerR - innerR));
          t *= ef * ef;
        }
      } else if (featherPx > 0.5 && opts.mode === 'grain') {
        const edgeDist = Math.min(x, y, PROCESS_SIZE - 1 - x, PROCESS_SIZE - 1 - y);
        if (edgeDist < featherPx) {
          t *= edgeDist / Math.max(1, featherPx);
        }
      }

      const v = clampByte(t * 255);
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = v;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  if (opts.mode === 'grain' && opts.makeSeamless) {
    return makeSeamlessTileCanvas(out, 0.3);
  }
  return out;
}

function defaultTipForTool(tool?: BrushToolType): ProceduralTipId {
  switch (tool) {
    case 'pencil':
      return 'graphitePencilCore';
    case 'charcoal':
    case 'pastel':
      return 'charcoalChunk';
    case 'water':
      return 'watercolorBloom';
    case 'acrylic':
    case 'oil':
      return 'flatBristle';
    case 'marker':
      return 'chiselMarker';
    case 'airbrush':
      return 'softAirbrush';
    case 'ink':
      return 'chiselCalligraphy';
    default:
      return 'crispInkNib';
  }
}

function defaultGrainForTool(tool?: BrushToolType): SeamlessGrainId {
  switch (tool) {
    case 'pencil':
      return 'fineToothSketchbook';
    case 'charcoal':
    case 'pastel':
      return 'laidCharcoalPaper';
    case 'water':
      return 'coldPressWatercolor';
    case 'acrylic':
    case 'oil':
      return 'stretchedCanvasWeave';
    default:
      return 'roughCottonRag';
  }
}

export const TipGrainCreatorModal: React.FC<TipGrainCreatorModalProps> = ({
  open,
  initialMode,
  initialSource = 'digital',
  brushTool = 'pencil',
  currentSettings,
  activeColor = '#18181F',
  onClose,
  onSaveTip,
  onSaveGrain,
  onShowToast,
}) => {
  const [source, setSource] = useState<'digital' | 'photo'>(initialSource);
  const [mode, setMode] = useState<'tip' | 'grain'>(initialMode);
  const [name, setName] = useState('');

  // Photo controls
  const [autoInvert, setAutoInvert] = useState(true);
  const [blackPoint, setBlackPoint] = useState(24);
  const [whitePoint, setWhitePoint] = useState(228);
  const [contrast, setContrast] = useState(1.25);
  const [edgeFeather, setEdgeFeather] = useState(14);
  const [makeSeamless, setMakeSeamless] = useState(true);
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);

  // Digital organic generator controls
  const [baseTipId, setBaseTipId] = useState<ProceduralTipId>(() => defaultTipForTool(brushTool));
  const [baseGrainId, setBaseGrainId] = useState<SeamlessGrainId>(() =>
    defaultGrainForTool(brushTool)
  );
  const [variation, setVariation] = useState<DigitalVariationParams>({
    ...DEFAULT_DIGITAL_VARIATION_PARAMS,
  });

  const [saving, setSaving] = useState(false);
  const [hasDrawnPad, setHasDrawnPad] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const processedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveDataUrlRef = useRef<string | null>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchSessionRef = useRef<ActiveStrokeSession | null>(null);
  const scratchActivePointersRef = useRef<Set<number>>(new Set());
  const scratchPointerIdRef = useRef<number | null>(null);
  const scratchMultiTouchBlockedRef = useRef(false);
  const prevOpenRef = useRef(false);
  const hasDrawnPadRef = useRef(false);
  hasDrawnPadRef.current = hasDrawnPad;

  const resolvedInkColor =
    activeColor.toUpperCase() === '#FFFFFF' || activeColor.toUpperCase() === '#F4F4F6'
      ? '#18181F'
      : activeColor;

  const suggestDigitalName = useCallback(
    (nextMode: 'tip' | 'grain', tipId: ProceduralTipId, grainId: SeamlessGrainId, seed: number) => {
      const label =
        nextMode === 'grain'
          ? SEAMLESS_GRAIN_CATALOG.find((g) => g.id === grainId)?.label ?? 'Paper Grain'
          : PROCEDURAL_TIP_CATALOG.find((t) => t.id === tipId)?.label ?? 'Brush Tip';
      return `${label} #${seed % 1000}`;
    },
    []
  );

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    const tipId = currentSettings?.shaderParams?.proceduralTipId ?? defaultTipForTool(brushTool);
    const grainId =
      currentSettings?.shaderParams?.grainTextureId ?? defaultGrainForTool(brushTool);
    const seed = 1000 + Math.floor(Math.random() * 8999);
    setSource(initialSource);
    setMode(initialMode);
    setBaseTipId(tipId);
    setBaseGrainId(grainId);
    setVariation({
      ...DEFAULT_DIGITAL_VARIATION_PARAMS,
      seed,
      feather: initialMode === 'grain' ? 0 : 8,
    });
    setName(
      initialSource === 'digital'
        ? suggestDigitalName(initialMode, tipId, grainId, seed)
        : initialMode === 'grain'
        ? 'My Paper Grain'
        : 'My Photo Tip'
    );
    setAutoInvert(true);
    setBlackPoint(24);
    setWhitePoint(228);
    setContrast(1.25);
    setEdgeFeather(initialMode === 'grain' ? 0 : 14);
    setMakeSeamless(true);
    setHasDrawnPad(false);
    hasDrawnPadRef.current = false;
    scratchSessionRef.current = null;
  }, [open, initialMode, initialSource, brushTool, currentSettings, suggestDigitalName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const buildPreviewSettings = useCallback(
    (dataUrl: string | null): ToolSettings => {
      const base: ToolSettings = currentSettings ?? {
        size: 18,
        opacity: 0.92,
        taper: 0.65,
        thinness: 0.35,
        streamline: 0.2,
        smoothing: 0.25,
        wetness: 0.2,
        mixSpeed: 0.3,
        bristleSpread: 0.4,
        pigmentMixing: false,
        scatterRandomness: 0,
        nozzleMode: 'cone',
        nozzleSpread: 0.5,
        colorRandomness: 0,
        multiColorEnabled: false,
        multiColorMode: 'gradient',
        multiColors: [],
        stampStyle: 'classic',
        shaderParams: { ...DEFAULT_BRUSH_SHADER_PARAMS },
      };
      const prevShader = {
        ...DEFAULT_BRUSH_SHADER_PARAMS,
        ...(base.shaderParams ?? {}),
        enabled: true,
      };
      return {
        ...base,
        size: Math.min(34, Math.max(mode === 'grain' ? 20 : 16, base.size)),
        shaderParams:
          mode === 'tip' && dataUrl
            ? {
                ...prevShader,
                tipShape: 'custom',
                proceduralTipId: undefined,
                tipImageDataUrl: dataUrl,
                grainDepth: Math.max(prevShader.grainDepth, 0.22),
              }
            : mode === 'grain' && dataUrl
            ? {
                ...prevShader,
                grainTextureId: undefined,
                grainImageDataUrl: dataUrl,
                grainDepth: Math.max(prevShader.grainDepth, 0.68),
                grainScale: prevShader.grainScale || 1.0,
              }
            : prevShader,
      };
    },
    [currentSettings, mode]
  );

  const drawDemoStroke = useCallback(
    (dataUrl: string | null) => {
      const canvas = scratchCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#FAF8F4';
      ctx.fillRect(0, 0, w, h);

      const previewSettings = buildPreviewSettings(dataUrl);
      const isGlaze = Boolean(previewSettings.shaderParams?.strokeGlazeMode);
      const passCanvas = isGlaze ? document.createElement('canvas') : canvas;
      if (isGlaze) {
        passCanvas.width = w;
        passCanvas.height = h;
      }
      const pctx = isGlaze ? passCanvas.getContext('2d') : ctx;
      if (pctx) {
        const session = createStrokeSession(
          brushTool,
          resolvedInkColor,
          previewSettings,
          20,
          h * 0.56,
          0.16,
          'pen',
          100,
          w,
          h,
          'off',
          7331
        );
        stampInitialPoint(pctx, session);
        const steps = 42;
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const x = 20 + (w - 40) * t;
          const y = h * 0.52 + Math.sin(t * Math.PI * 2) * (h * 0.26);
          const p =
            t < 0.2
              ? 0.12 + (t / 0.2) * 0.84
              : t > 0.78
              ? Math.max(0.08, 0.96 * (1 - (t - 0.78) / 0.22))
              : 0.94 - Math.abs(t - 0.5) * 0.26;
          renderStrokeSegment(pctx, session, x, y, p, 100 + i * 16);
        }
        finishStrokeTaper(pctx, session);
        if (isGlaze) {
          ctx.save();
          ctx.globalAlpha = previewSettings.opacity;
          ctx.drawImage(passCanvas, 0, 0);
          ctx.restore();
          passCanvas.width = 0;
          passCanvas.height = 0;
        }
      }
    },
    [brushTool, buildPreviewSettings, resolvedInkColor]
  );

  const redrawPreview = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#111115';
    ctx.fillRect(0, 0, w, h);

    let processed: HTMLCanvasElement | null = null;
    if (source === 'digital') {
      processed =
        mode === 'grain'
          ? synthesizeGrainVariationCanvas(baseGrainId, variation, PROCESS_SIZE)
          : synthesizeTipVariationCanvas(baseTipId, variation, PROCESS_SIZE);
    } else if (loadedImage) {
      processed = processPhotoCanvas(loadedImage, {
        mode,
        autoInvert,
        blackPoint,
        whitePoint,
        contrast,
        edgeFeather,
        makeSeamless,
      });
    }

    processedCanvasRef.current = processed;
    if (!processed) {
      liveDataUrlRef.current = null;
      return;
    }

    if (mode === 'grain') {
      const halfW = w * 0.5;
      const halfH = h * 0.5;
      ctx.drawImage(processed, 0, 0, halfW, halfH);
      ctx.drawImage(processed, halfW, 0, halfW, halfH);
      ctx.drawImage(processed, 0, halfH, halfW, halfH);
      ctx.drawImage(processed, halfW, halfH, halfW, halfH);
      ctx.strokeStyle = 'rgba(232,93,63,0.35)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(halfW, 0);
      ctx.lineTo(halfW, h);
      ctx.moveTo(0, halfH);
      ctx.lineTo(w, halfH);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.drawImage(processed, 14, 14, w - 28, h - 28);
    }

    const url = processed.toDataURL('image/png');
    liveDataUrlRef.current = url;
    const img = preloadCustomBrushTip(url, () => {
      if (!hasDrawnPadRef.current && liveDataUrlRef.current === url) {
        drawDemoStroke(url);
      }
    });
    if ((!img || !img.complete || img.naturalWidth === 0) && !hasDrawnPadRef.current) {
      drawDemoStroke(url);
    }
  }, [
    source,
    mode,
    baseTipId,
    baseGrainId,
    variation,
    loadedImage,
    autoInvert,
    blackPoint,
    whitePoint,
    contrast,
    edgeFeather,
    makeSeamless,
    drawDemoStroke,
  ]);

  useEffect(() => {
    if (!open) return;
    let rafId: number | null = null;
    const timer = window.setTimeout(() => {
      rafId = requestAnimationFrame(redrawPreview);
    }, 32);
    return () => {
      window.clearTimeout(timer);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [open, redrawPreview]);

  const finalizeScratchStroke = () => {
    const session = scratchSessionRef.current;
    const canvas = scratchCanvasRef.current;
    if (session && canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) finishStrokeTaper(ctx, session);
    }
    scratchSessionRef.current = null;
    scratchPointerIdRef.current = null;
  };

  const handleScratchPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    // Reject wide palm contacts
    if (e.pointerType === 'touch' && ((e.width || 0) > 42 || (e.height || 0) > 42)) {
      return;
    }

    scratchActivePointersRef.current.add(e.pointerId);

    // Strictly register ONLY one finger/pen for drawing on the brush test pad
    if (scratchActivePointersRef.current.size > 1 || scratchMultiTouchBlockedRef.current) {
      scratchMultiTouchBlockedRef.current = true;
      finalizeScratchStroke();
      return;
    }

    const canvas = scratchCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    scratchPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture errors
    }
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    if (!hasDrawnPad) {
      ctx.fillStyle = '#FAF8F4';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      setHasDrawnPad(true);
    }
    const previewSettings = buildPreviewSettings(liveDataUrlRef.current);
    const session = createStrokeSession(
      brushTool,
      resolvedInkColor,
      previewSettings,
      x,
      y,
      e.pointerType === 'pen' ? Math.max(0.05, e.pressure) : 0.72,
      e.pointerType === 'pen' ? 'pen' : 'touch',
      e.timeStamp,
      canvas.width,
      canvas.height,
      'off',
      Date.now() & 0xffff
    );
    scratchSessionRef.current = session;
    stampInitialPoint(ctx, session);
  };

  const handleScratchPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (
      scratchMultiTouchBlockedRef.current ||
      scratchActivePointersRef.current.size !== 1 ||
      scratchPointerIdRef.current !== e.pointerId
    ) {
      return;
    }
    const session = scratchSessionRef.current;
    const canvas = scratchCanvasRef.current;
    if (!session || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const p = e.pointerType === 'pen' ? Math.max(0.05, e.pressure) : 0.72;
    renderStrokeSegment(ctx, session, x, y, p, e.timeStamp);
  };

  const handleScratchPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    scratchActivePointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture errors
    }
    if (scratchPointerIdRef.current === e.pointerId) {
      finalizeScratchStroke();
    }
    if (scratchActivePointersRef.current.size === 0) {
      scratchMultiTouchBlockedRef.current = false;
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = dataUrl;
      });
      setLoadedImage(img);
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
      if (base) setName(base.slice(0, 32));
      setHasDrawnPad(false);
    } catch {
      onShowToast?.('Could not read that image');
    }
  };

  const handleRandomize = () => {
    const nextSeed = 1000 + Math.floor(Math.random() * 8999);
    setVariation((prev) => ({ ...prev, seed: nextSeed }));
    setName(suggestDigitalName(mode, baseTipId, baseGrainId, nextSeed));
    setHasDrawnPad(false);
  };

  const handleReset = () => {
    if (source === 'digital') {
      const nextSeed = 1042;
      setVariation({
        ...DEFAULT_DIGITAL_VARIATION_PARAMS,
        seed: nextSeed,
        feather: mode === 'grain' ? 0 : 8,
      });
      setName(suggestDigitalName(mode, baseTipId, baseGrainId, nextSeed));
    } else {
      setAutoInvert(true);
      setBlackPoint(24);
      setWhitePoint(228);
      setContrast(1.25);
      setEdgeFeather(mode === 'grain' ? 0 : 14);
      setMakeSeamless(true);
    }
    setHasDrawnPad(false);
  };

  const handleSave = async () => {
    const processed = processedCanvasRef.current;
    if (!processed || saving) return;
    setSaving(true);
    try {
      const cleanName =
        name.trim().slice(0, 36) ||
        (mode === 'grain' ? 'Custom Paper Grain' : 'Custom Brush Tip');
      const dataUrl = processed.toDataURL('image/png');
      preloadCustomBrushTip(dataUrl);
      await saveUserTexture({
        id: `tex-${mode}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        kind: mode,
        dataUrl,
        seamless: mode === 'grain' ? (source === 'digital' ? variation.seamless : makeSeamless) : false,
        createdAt: Date.now(),
      });
      if (mode === 'grain') {
        onSaveGrain(cleanName, dataUrl);
      } else {
        onSaveTip(cleanName, dataUrl);
      }
      onClose();
    } catch {
      onShowToast?.('Failed to save texture');
    } finally {
      setSaving(false);
    }
  };

  const canApply = source === 'digital' || Boolean(loadedImage);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-2.5 sm:p-5"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Digital Tip and Grain Studio"
        onPointerDown={(e) => e.stopPropagation()}
        className="w-full max-w-[780px] max-h-[90dvh] rounded-2xl bg-white border border-black/12 shadow-2xl text-[#141418] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#E85D3F]/10 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#E85D3F]" />
            </div>
            <div className="min-w-0">
              <div className="text-[14.5px] font-semibold tracking-tight truncate">
                Tip &amp; Grain Studio
              </div>
              <div className="hidden sm:block text-[11px] text-[#646472] truncate">
                Create organic digital textures or convert a photo into a brush mask
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close creator"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition active:scale-95"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Clean Source & Target Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-black/8 bg-[#F8F8FA] shrink-0">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/[0.06]">
            <button
              type="button"
              onClick={() => {
                setSource('digital');
                setName(suggestDigitalName(mode, baseTipId, baseGrainId, variation.seed));
                setHasDrawnPad(false);
              }}
              className={`h-8 px-3 rounded-lg text-[11.5px] font-semibold flex items-center gap-1.5 transition ${
                source === 'digital'
                  ? 'bg-white text-[#141418] shadow-sm'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5 text-[#E85D3F]" />
              <span>Digital</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSource('photo');
                setHasDrawnPad(false);
              }}
              className={`h-8 px-3 rounded-lg text-[11.5px] font-semibold flex items-center gap-1.5 transition ${
                source === 'photo'
                  ? 'bg-white text-[#141418] shadow-sm'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Photo / Scan</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/[0.06]">
            <button
              type="button"
              onClick={() => {
                setMode('tip');
                setEdgeFeather(14);
                setVariation((p) => ({ ...p, feather: 8 }));
                if (source === 'digital') {
                  setName(suggestDigitalName('tip', baseTipId, baseGrainId, variation.seed));
                }
                setHasDrawnPad(false);
              }}
              className={`h-8 px-3 rounded-lg text-[11.5px] font-semibold transition ${
                mode === 'tip' ? 'bg-white text-[#141418] shadow-sm' : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              Brush Tip
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('grain');
                setEdgeFeather(0);
                setVariation((p) => ({ ...p, feather: 0 }));
                if (source === 'digital') {
                  setName(suggestDigitalName('grain', baseTipId, baseGrainId, variation.seed));
                }
                setHasDrawnPad(false);
              }}
              className={`h-8 px-3 rounded-lg text-[11.5px] font-semibold transition ${
                mode === 'grain' ? 'bg-white text-[#141418] shadow-sm' : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              Paper Grain
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_300px] overflow-y-auto">
          {/* Preview + Live Scratchpad Column */}
          <div className="p-4 flex flex-col gap-3.5 border-b md:border-b-0 md:border-r border-black/10">
            <div className="relative aspect-square max-h-[240px] w-full mx-auto rounded-2xl overflow-hidden border border-black/14 bg-[#111115] shadow-inner flex items-center justify-center">
              <canvas
                ref={previewCanvasRef}
                width={320}
                height={320}
                className="w-full h-full object-contain block"
              />
              {source === 'photo' && !loadedImage && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-6 text-center text-[#C5C5D2]">
                  <Camera className="w-8 h-8 opacity-75" />
                  <div className="text-[12.5px] font-medium text-white">
                    Upload or photograph a mark on white paper
                  </div>
                  <div className="text-[11px] text-[#9A9AA8]">
                    Dark marks auto-invert into crisp alpha masks
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-1 h-9 px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-[12px] font-semibold flex items-center gap-1.5 transition active:scale-95"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Choose Image</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-[#52525E]">
              <span className="truncate">
                {mode === 'grain'
                  ? '2×2 seamless tile preview'
                  : 'Alpha mask preview'}
              </span>
              {source === 'digital' ? (
                <button
                  type="button"
                  onClick={handleRandomize}
                  className="h-8 px-3 rounded-lg bg-[#141418] hover:bg-[#E85D3F] text-white text-[11px] font-semibold flex items-center gap-1.5 transition active:scale-95 shrink-0"
                >
                  <Dices className="w-3.5 h-3.5" />
                  <span>New Variation</span>
                </button>
              ) : (
                loadedImage && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-3 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] text-[11px] font-semibold text-[#141418] flex items-center gap-1.5 transition active:scale-95 shrink-0"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Replace</span>
                  </button>
                )
              )}
            </div>

            {/* Live Stroke Test Pad */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="font-semibold text-[#141418]">
                  Test Pad
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setHasDrawnPad(false);
                    drawDemoStroke(liveDataUrlRef.current);
                  }}
                  className="text-[11px] font-semibold text-[#E85D3F] hover:underline"
                >
                  Replay Demo
                </button>
              </div>
              <div
                data-keep-light=""
                className="rounded-2xl overflow-hidden border border-black/14 bg-[#FAF8F4] shadow-[inset_0_1px_4px_rgba(20,20,24,0.06)]"
              >
                <canvas
                  ref={scratchCanvasRef}
                  width={420}
                  height={96}
                  onPointerDown={handleScratchPointerDown}
                  onPointerMove={handleScratchPointerMove}
                  onPointerUp={handleScratchPointerUp}
                  onPointerCancel={handleScratchPointerUp}
                  aria-label="Live brush test pad — draw with one finger or stylus"
                  className="w-full h-[88px] block touch-none cursor-crosshair select-none"
                />
              </div>
            </div>
          </div>

          {/* Controls Column */}
          <div className="p-4 space-y-3.5 flex flex-col">
            <div className="space-y-1">
              <label className="text-[11.5px] font-medium text-[#141418] block">Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={mode === 'grain' ? 'Cold-Press Var' : 'Dry Bristle Var'}
                className="w-full h-9 px-3 rounded-xl bg-[#F3F4F6] border border-black/12 text-[12px] text-[#141418] focus:outline-none focus:border-[#E85D3F]"
              />
            </div>

            {source === 'digital' ? (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-medium text-[#141418]">
                      {mode === 'grain' ? 'Base Grain Family' : 'Base Tip Family'}
                    </span>
                    <span className="font-mono text-[10.5px] text-[#646472]">
                      #{variation.seed}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 max-h-[124px] overflow-y-auto pr-0.5">
                    {(mode === 'grain' ? SEAMLESS_GRAIN_CATALOG : PROCEDURAL_TIP_CATALOG).map(
                      (item) => {
                        const active =
                          mode === 'grain' ? baseGrainId === item.id : baseTipId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              if (mode === 'grain') {
                                const id = item.id as SeamlessGrainId;
                                setBaseGrainId(id);
                                setName(suggestDigitalName('grain', baseTipId, id, variation.seed));
                              } else {
                                const id = item.id as ProceduralTipId;
                                setBaseTipId(id);
                                setName(suggestDigitalName('tip', id, baseGrainId, variation.seed));
                              }
                              setHasDrawnPad(false);
                            }}
                            className={`px-2 py-1.5 rounded-lg text-left text-[10.5px] font-medium truncate border transition ${
                              active
                                ? 'bg-[#E85D3F]/12 border-[#E85D3F] text-[#141418]'
                                : 'bg-[#F3F4F6] border-black/6 text-[#52525E] hover:bg-[#EAEBEF]'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                <CreatorSlider
                  label="Roughness / Organic Grit"
                  valueLabel={`${Math.round(variation.roughness * 100)}%`}
                  min={0}
                  max={1}
                  step={0.02}
                  value={variation.roughness}
                  onChange={(v) => setVariation((p) => ({ ...p, roughness: v }))}
                />
                <CreatorSlider
                  label="Density / Frequency"
                  valueLabel={`${Math.round(variation.density * 100)}%`}
                  min={0}
                  max={1}
                  step={0.02}
                  value={variation.density}
                  onChange={(v) => setVariation((p) => ({ ...p, density: v }))}
                />
                <CreatorSlider
                  label="Contrast / Bite"
                  valueLabel={`${variation.contrast.toFixed(2)}×`}
                  min={0.4}
                  max={2.8}
                  step={0.05}
                  value={variation.contrast}
                  onChange={(v) => setVariation((p) => ({ ...p, contrast: v }))}
                />
                <CreatorSlider
                  label="Spread / Elongation"
                  valueLabel={`${Math.round(variation.spread * 100)}%`}
                  min={0}
                  max={1}
                  step={0.02}
                  value={variation.spread}
                  onChange={(v) => setVariation((p) => ({ ...p, spread: v }))}
                />
                {mode === 'tip' && (
                  <CreatorSlider
                    label="Edge Feather"
                    valueLabel={`${variation.feather} px`}
                    min={0}
                    max={36}
                    step={1}
                    value={variation.feather}
                    onChange={(v) => setVariation((p) => ({ ...p, feather: v }))}
                  />
                )}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={variation.invert}
                    onClick={() => setVariation((p) => ({ ...p, invert: !p.invert }))}
                    className={`flex-1 min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold transition ${
                      variation.invert
                        ? 'bg-[#E85D3F]/10 border-[#E85D3F]/60 text-[#141418]'
                        : 'bg-[#F3F4F6] border-black/10 text-[#52525E]'
                    }`}
                  >
                    Invert: {variation.invert ? 'On' : 'Off'}
                  </button>
                  {mode === 'grain' && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={variation.seamless}
                      onClick={() => setVariation((p) => ({ ...p, seamless: !p.seamless }))}
                      className={`flex-1 min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
                        variation.seamless
                          ? 'bg-[#E85D3F]/10 border-[#E85D3F]/60 text-[#141418]'
                          : 'bg-[#F3F4F6] border-black/10 text-[#52525E]'
                      }`}
                    >
                      <Grid2X2 className="w-3 h-3 text-[#E85D3F]" />
                      <span>Seamless</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoInvert}
                  onClick={() => setAutoInvert((v) => !v)}
                  className="w-full min-h-[36px] px-3 rounded-xl bg-[#F3F4F6] hover:bg-[#ECEEF2] border border-black/10 flex items-center justify-between text-[11.5px] transition"
                >
                  <span className="font-medium text-[#141418]">Auto-Invert Dark-on-White</span>
                  <span
                    className={`text-[11px] font-semibold ${
                      autoInvert ? 'text-[#E85D3F]' : 'text-[#646472]'
                    }`}
                  >
                    {autoInvert ? 'On' : 'Off'}
                  </span>
                </button>
                <CreatorSlider
                  label="Black Point"
                  valueLabel={`${blackPoint}`}
                  min={0}
                  max={240}
                  step={1}
                  value={blackPoint}
                  onChange={(v) => setBlackPoint(Math.min(v, whitePoint - 10))}
                />
                <CreatorSlider
                  label="White Point"
                  valueLabel={`${whitePoint}`}
                  min={15}
                  max={255}
                  step={1}
                  value={whitePoint}
                  onChange={(v) => setWhitePoint(Math.max(v, blackPoint + 10))}
                />
                <CreatorSlider
                  label="Contrast"
                  valueLabel={`${contrast.toFixed(2)}×`}
                  min={0.3}
                  max={3}
                  step={0.05}
                  value={contrast}
                  onChange={setContrast}
                />
                <CreatorSlider
                  label="Edge Feather"
                  valueLabel={`${edgeFeather} px`}
                  min={0}
                  max={40}
                  step={1}
                  value={edgeFeather}
                  onChange={setEdgeFeather}
                />
                {mode === 'grain' && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={makeSeamless}
                    onClick={() => setMakeSeamless((v) => !v)}
                    className={`w-full min-h-[38px] px-3 rounded-xl border flex items-center justify-between text-[11.5px] transition ${
                      makeSeamless
                        ? 'bg-[#E85D3F]/10 border-[#E85D3F]/60 text-[#141418]'
                        : 'bg-[#F3F4F6] border-black/10 text-[#52525E]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-semibold">
                      <Grid2X2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                      Make Seamless Tile
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        makeSeamless ? 'text-[#E85D3F]' : 'text-[#646472]'
                      }`}
                    >
                      {makeSeamless ? 'On' : 'Off'}
                    </span>
                  </button>
                )}
              </>
            )}

            <div className="mt-auto pt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[38px] px-3 rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[12px] font-medium text-[#52525E] flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                disabled={!canApply || saving}
                onClick={handleSave}
                className="min-h-[38px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-45 text-white text-[12px] font-semibold flex items-center gap-1.5 transition"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{mode === 'grain' ? 'Apply Grain' : 'Apply Tip'}</span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
