import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Droplets,
  Eraser,
  History,
  ImagePlus,
  Pin,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Star,
  Undo2,
  Upload,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import {
  BrushShaderParams,
  BrushToolType,
  CustomBrushPreset,
  DEFAULT_BRUSH_SHADER_PARAMS,
  DualBrushCombineMode,
  TOOL_DESCRIPTIONS,
  ToolSettings,
  getEffectiveMixSpeed,
} from '../types/studio';
import {
  ActiveStrokeSession,
  CUSTOM_STAMP_SHAPE_PRESETS,
  StampBrushShapePreset,
  StampShapeCategory,
  createStrokeSession,
  finishStrokeTaper,
  getStampBrushShapePreviewDataUrl,
  isCustomStampShapeId,
  preloadCustomBrushTip,
  renderStrokeSegment,
  stampInitialPoint,
} from '../utils/brushEngine';
import { encodeAbrBrushPack } from '../utils/abrCodec';
import {
  PROCEDURAL_TIP_CATALOG,
  SEAMLESS_GRAIN_CATALOG,
  getProceduralTipDataUrl,
  getSeamlessGrainDataUrl,
} from '../utils/brushes';
import { TipGrainCreatorModal } from './TipGrainCreatorModal';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { PhoneSheetHandle, usePhoneSheet } from './PhoneSheetHandle';
import {
  BrushStudioRecipe,
  MAX_QUICK_BRUSH_FAVORITES,
  QuickBrushFavorite,
  STUDIO_BRUSH_RECIPES,
  loadQuickBrushFavorites,
  mergeShaderParams,
  saveQuickBrushFavorites,
} from '../utils/brushDynamicsPresets';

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

type StudioTab = 'stroke' | 'shape' | 'dual' | 'grain' | 'dynamics';

const STAMP_CATEGORY_TABS: { id: 'all' | StampShapeCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'classic', label: 'Classic' },
  { id: 'calligraphy', label: 'Calligraphy' },
  { id: 'organic', label: 'Organic' },
  { id: 'decorative', label: 'FX' },
];

const PAD_SWATCHES = ['#F4F4F6', '#E85D3F', '#38BDF8', '#FACC15', '#22C55E', '#141418'];

let studioPreviewPassCanvas: HTMLCanvasElement | null = null;
function getStudioPreviewPassCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!studioPreviewPassCanvas) {
    studioPreviewPassCanvas = document.createElement('canvas');
  }
  if (studioPreviewPassCanvas.width < w) studioPreviewPassCanvas.width = w;
  if (studioPreviewPassCanvas.height < h) studioPreviewPassCanvas.height = h;
  return studioPreviewPassCanvas;
}

const ShaderSliderRow: React.FC<{
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  defaultValue?: number;
  onChange: (v: number) => void;
}> = ({ label, valueLabel, min, max, step, value, defaultValue, onChange }) => (
  <div className="space-y-0.5">
    <div className="flex items-center justify-between text-[12px]">
      <span
        onDoubleClick={() => {
          if (defaultValue !== undefined) onChange(defaultValue);
        }}
        title={defaultValue !== undefined ? 'Double-tap to reset' : undefined}
        className={`text-[#141418] font-medium select-none ${
          defaultValue !== undefined ? 'cursor-pointer' : ''
        }`}
      >
        {label}
      </span>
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
      className="w-full studio-slider h-6"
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
  const [creatorOpen, setCreatorOpen] = useState<boolean>(false);
  const [creatorMode, setCreatorMode] = useState<'tip' | 'grain'>('tip');
  const [creatorSource, setCreatorSource] = useState<'digital' | 'photo'>('digital');
  const [openGrainTooth, setOpenGrainTooth] = useState<boolean>(false);
  const [openGrainMixing, setOpenGrainMixing] = useState<boolean>(false);
  const [padPaperGrain, setPadPaperGrain] = useState<boolean>(true);
  const [padHover, setPadHover] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });
  const [padUndoCount, setPadUndoCount] = useState<number>(0);
  const [mobilePadCollapsed, setMobilePadCollapsed] = useState<boolean>(false);
  const [mobileSaveOpen, setMobileSaveOpen] = useState<boolean>(false);
  const [compareOriginal, setCompareOriginal] = useState<boolean>(false);
  const [activeRecipeId, setActiveRecipeId] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState<boolean>(false);
  const [quickFavorites, setQuickFavorites] = useState<QuickBrushFavorite[]>(() =>
    loadQuickBrushFavorites()
  );
  const [stampCategory, setStampCategory] = useState<'all' | StampShapeCategory>('all');
  const phoneSheet = usePhoneSheet(open, onClose);

  const initialSnapshotRef = useRef<ToolSettings | null>(null);
  const wasOpenRef = useRef<boolean>(false);
  const padBoxRef = useRef<HTMLDivElement | null>(null);
  const padCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [padDims, setPadDims] = useState<{ cssW: number; cssH: number; dpr: number }>({
    cssW: 360,
    cssH: 132,
    dpr: 2,
  });
  const padSessionRef = useRef<ActiveStrokeSession | null>(null);
  const padActivePointersRef = useRef<Set<number>>(new Set());
  const padDrawingPointerIdRef = useRef<number | null>(null);
  const padMultiTouchBlockedRef = useRef(false);
  const padGlazeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const padBaseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const padUndoStackRef = useRef<ImageData[]>([]);
  const tipUploadRef = useRef<HTMLInputElement | null>(null);
  const abrImportRef = useRef<HTMLInputElement | null>(null);

  const shader: BrushShaderParams = {
    ...DEFAULT_BRUSH_SHADER_PARAMS,
    ...(settings.shaderParams ?? {}),
  };

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      initialSnapshotRef.current = {
        ...settings,
        shaderParams: settings.shaderParams ? { ...settings.shaderParams } : undefined,
        ...(settings.multiColors ? { multiColors: [...settings.multiColors] } : {}),
      };
      setCompareOriginal(false);
      setActiveRecipeId(null);
      setSavedFlash(false);
    }
    wasOpenRef.current = open;
  }, [open, settings]);

  useEffect(() => {
    if (!savedFlash) return;
    const t = window.setTimeout(() => setSavedFlash(false), 1800);
    return () => window.clearTimeout(t);
  }, [savedFlash]);

  useEffect(() => {
    if (!open) return;
    setPresetName(customBrush?.name ?? `${TOOL_DESCRIPTIONS[brushTool]?.label ?? 'Brush'} Studio`);
    setPadColor(
      activeColor.toUpperCase() === '#F4F4F6' || activeColor.toUpperCase() === '#FFFFFF'
        ? '#141418'
        : activeColor
    );
    setHasUserDrawn(false);
    setMobilePadCollapsed(false);
    setMobileSaveOpen(false);
  }, [open, customBrush?.id, customBrush?.name, brushTool, activeColor]);

  const activePadSettings: ToolSettings =
    compareOriginal && initialSnapshotRef.current ? initialSnapshotRef.current : settings;

  const updateSettingsLive = useCallback(
    (partial: Partial<ToolSettings>) => {
      setCompareOriginal(false);
      setActiveRecipeId(null);
      onUpdateSettings(partial);
    },
    [onUpdateSettings]
  );

  const updateShader = useCallback(
    (partial: Partial<BrushShaderParams>) => {
      const nextShader: BrushShaderParams = {
        ...DEFAULT_BRUSH_SHADER_PARAMS,
        ...(settings.shaderParams ?? {}),
        ...partial,
        enabled: true,
      };
      setCompareOriginal(false);
      setActiveRecipeId(null);
      onUpdateSettings({ shaderParams: nextShader });
    },
    [onUpdateSettings, settings.shaderParams]
  );

  const handleApplyRecipe = (recipe: BrushStudioRecipe) => {
    setCompareOriginal(false);
    setActiveRecipeId(recipe.id);
    setHasUserDrawn(false);
    onUpdateSettings({
      ...recipe.settingsPatch,
      shaderParams: mergeShaderParams(settings.shaderParams, recipe.shaderPatch),
    });
  };

  const handlePinQuickFavorite = () => {
    const cleanLabel = (
      presetName.trim() ||
      customBrush?.name ||
      TOOL_DESCRIPTIONS[brushTool]?.label ||
      'Favorite'
    ).slice(0, 22);
    const fav: QuickBrushFavorite = {
      id: `qfav-${Date.now()}`,
      label: cleanLabel,
      createdAt: Date.now(),
      settingsPatch: {
        size: settings.size,
        opacity: settings.opacity,
        smoothing: settings.smoothing,
        streamline: settings.streamline,
        taper: settings.taper,
        thinness: settings.thinness,
        wetness: settings.wetness,
        mixSpeed: settings.mixSpeed,
        mixDryPaint: settings.mixDryPaint,
        pigmentMixing: settings.pigmentMixing,
        bristleSpread: settings.bristleSpread,
        colorRandomness: settings.colorRandomness,
      },
      shaderPatch: {
        ...shader,
        enabled: true,
      },
    };
    const next = [fav, ...quickFavorites.filter((f) => f.label !== cleanLabel)].slice(
      0,
      MAX_QUICK_BRUSH_FAVORITES
    );
    setQuickFavorites(next);
    saveQuickBrushFavorites(next);
    setActiveRecipeId(fav.id);
    onShowToast?.(`Pinned "${cleanLabel}" to Quick Presets`);
  };

  const handleApplyQuickFavorite = (fav: QuickBrushFavorite) => {
    setCompareOriginal(false);
    setActiveRecipeId(fav.id);
    setHasUserDrawn(false);
    onUpdateSettings({
      ...fav.settingsPatch,
      shaderParams: mergeShaderParams(settings.shaderParams, fav.shaderPatch),
    });
  };

  const handleRemoveQuickFavorite = (favId: string) => {
    const next = quickFavorites.filter((f) => f.id !== favId);
    setQuickFavorites(next);
    saveQuickBrushFavorites(next);
    if (activeRecipeId === favId) setActiveRecipeId(null);
  };

  const handleApplyStampPreset = (preset: StampBrushShapePreset) => {
    setCompareOriginal(false);
    setActiveRecipeId(null);
    setHasUserDrawn(false);
    onUpdateSettings({
      ...(preset.recommendedSettings ?? {}),
      shaderParams: mergeShaderParams(settings.shaderParams, {
        ...preset.recommendedShader,
        tipShape: preset.id,
        proceduralTipId: undefined,
        tipImageDataUrl: undefined,
        tipSourceName: preset.label,
      }),
    });
  };

  const handleRevertToOpened = () => {
    const snap = initialSnapshotRef.current;
    if (!snap) return;
    setCompareOriginal(false);
    setActiveRecipeId(null);
    onUpdateSettings({
      ...snap,
      shaderParams: snap.shaderParams ? { ...snap.shaderParams } : undefined,
      ...(snap.multiColors ? { multiColors: [...snap.multiColors] } : {}),
    });
    onShowToast?.('Reverted to brush state when opened');
  };

  const handleSavePresetAction = (closeMobileDrawer = false) => {
    const clean = presetName.trim() || 'Custom Shader Brush';
    onSaveAsPreset(clean, {
      ...settings,
      shaderParams: { ...shader, enabled: true },
    });
    setSavedFlash(true);
    if (closeMobileDrawer) {
      setMobileSaveOpen(false);
    }
  };

  // Keep the Brush Studio test pad matched 1:1 to its CSS box with native retina DPR (no squashing or blur)
  useLayoutEffect(() => {
    if (!open) return;
    const box = padBoxRef.current;
    if (!box) return;
    const syncDims = () => {
      if (hasUserDrawn) return;
      const rect = box.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) return;
      const dpr = typeof window !== 'undefined' ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1.5;
      const cssW = Math.max(160, Math.round(rect.width));
      const cssH = Math.max(84, Math.round(rect.height));
      setPadDims((prev) =>
        prev.cssW === cssW && prev.cssH === cssH && prev.dpr === dpr
          ? prev
          : { cssW, cssH, dpr }
      );
    };
    syncDims();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncDims);
    ro.observe(box);
    return () => ro.disconnect();
  }, [open, hasUserDrawn, mobilePadCollapsed, phoneSheet.isExpanded]);

  const renderSamplePreview = useCallback(() => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { cssW: w, cssH: h, dpr } = padDims;
    const bw = Math.max(1, Math.round(w * dpr));
    const bh = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, bw, bh);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const sp = activePadSettings.shaderParams;
    const isClearWater = Boolean(sp?.clearWaterMode);
    const isWaterLift = Boolean(sp?.waterLiftMode);
    const isWetWatercolor =
      brushTool === 'water' && !isClearWater && !isWaterLift && (activePadSettings.wetness ?? 0) > 0.35;
    const isFineLead =
      brushTool === 'pencil' &&
      (sp?.proceduralTipId === 'sharpGraphitePoint' || activePadSettings.size <= 3.6);
    const isFlatBlade =
      sp?.proceduralTipId === 'flatGraphiteBlade' || sp?.nibAngleMode === 'fixedAngle';
    const isShadingPencil =
      (brushTool === 'pencil' && !isFineLead && !isFlatBlade && activePadSettings.size >= 10) ||
      brushTool === 'charcoal';

    const maxPreviewSize = Math.min(54, Math.max(22, h * 0.44));
    const previewSettings: ToolSettings = {
      ...activePadSettings,
      size: isFineLead
        ? Math.max(1.5, Math.min(5.5, activePadSettings.size * 1.1))
        : Math.min(maxPreviewSize, Math.max(2.5, activePadSettings.size)),
      opacity: Math.max(0.02, activePadSettings.opacity),
    };
    const strokeHex = isClearWater
      ? padLightBg
        ? '#38BDF8'
        : '#7DD3FC'
      : isWaterLift
      ? '#141418'
      : padLightBg && (padColor.toUpperCase() === '#F4F4F6' || padColor.toUpperCase() === '#FFFFFF')
      ? '#141418'
      : !padLightBg && padColor.toUpperCase() === '#141418'
      ? '#F4F4F6'
      : padColor;

    const passCanvas = getStudioPreviewPassCanvas(bw, bh);
    if (!passCanvas) {
      ctx.restore();
      return;
    }
    const passCtx = passCanvas.getContext('2d');
    if (!passCtx) {
      ctx.restore();
      return;
    }
    passCtx.save();
    passCtx.setTransform(1, 0, 0, 1, 0, 0);
    passCtx.clearRect(0, 0, bw, bh);
    passCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    passCtx.imageSmoothingEnabled = true;
    passCtx.imageSmoothingQuality = 'high';

    // Single fluid, graceful calligraphic S-curve (clean Procreate-style pressure swell & taper)
    const steps = 64;
    const padX = Math.max(22, w * 0.085);
    const spanW = Math.max(40, w - padX * 2);
    const centerY = h * 0.48;
    const ampY = Math.min(h * 0.27, 46);
    const pts: { x: number; y: number; pressure: number; dt: number; tiltX?: number; tiltY?: number }[] = [];

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = padX + t * spanW;
      const y = centerY - Math.sin(t * Math.PI * 2) * ampY;
      // Smooth entry taper -> rich mid-pressure belly -> graceful exit taper
      const env = Math.sin(t * Math.PI);
      const pressure = Math.max(0.08, Math.min(1, 0.1 + Math.pow(env, 0.72) * 0.88));
      const tiltX = isShadingPencil ? 26 + env * 22 : undefined;
      const tiltY = isShadingPencil ? 14 + env * 12 : undefined;
      pts.push({ x, y, pressure, dt: 14, tiltX, tiltY });
    }

    let tMs = 100;
    const firstTilt =
      pts[0].tiltX !== undefined || pts[0].tiltY !== undefined
        ? { tiltX: pts[0].tiltX ?? 0, tiltY: pts[0].tiltY ?? 0, twist: 0 }
        : undefined;
    const session = createStrokeSession(
      brushTool,
      strokeHex,
      previewSettings,
      pts[0].x,
      pts[0].y,
      pts[0].pressure,
      'pen',
      tMs,
      w,
      h,
      'off',
      777,
      firstTilt
        ? { sPen: { tiltEnabled: true, tiltStrength: 0.72, initialSample: firstTilt } }
        : undefined
    );
    stampInitialPoint(passCtx, session);
    for (let i = 1; i < pts.length; i++) {
      tMs += pts[i].dt;
      const pt = pts[i];
      const ptTilt =
        pt.tiltX !== undefined || pt.tiltY !== undefined
          ? { tiltX: pt.tiltX ?? 0, tiltY: pt.tiltY ?? 0, twist: 0 }
          : undefined;
      renderStrokeSegment(passCtx, session, pt.x, pt.y, pt.pressure, tMs, undefined, ptTilt);
    }
    finishStrokeTaper(passCtx, session);
    passCtx.restore();

    if (isWaterLift) {
      const band = document.createElement('canvas');
      band.width = bw;
      band.height = bh;
      const bctx = band.getContext('2d');
      if (bctx) {
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const bgGrad = bctx.createLinearGradient(padX, 0, w - padX, 0);
        bgGrad.addColorStop(0, 'rgba(56, 130, 210, 0.14)');
        bgGrad.addColorStop(0.5, 'rgba(37, 99, 235, 0.44)');
        bgGrad.addColorStop(1, 'rgba(56, 130, 210, 0.14)');
        bctx.fillStyle = bgGrad;
        bctx.beginPath();
        bctx.roundRect(padX, h * 0.18, spanW, h * 0.62, h * 0.31);
        bctx.fill();

        bctx.globalCompositeOperation = 'destination-out';
        bctx.globalAlpha = Math.min(0.84, Math.max(0.24, previewSettings.opacity * 0.78));
        bctx.drawImage(passCanvas, 0, 0, bw, bh, 0, 0, w, h);
        ctx.drawImage(band, 0, 0, bw, bh, 0, 0, w, h);
      }
    } else if (isClearWater) {
      ctx.save();
      if (typeof ctx.filter === 'string') {
        ctx.filter = 'blur(2.4px)';
      }
      ctx.globalAlpha = Math.min(0.24, Math.max(0.1, previewSettings.opacity * 0.25));
      ctx.drawImage(passCanvas, 0, 0, bw, bh, 0, 0, w, h);
      ctx.filter = 'none';
      ctx.globalAlpha = Math.min(0.38, Math.max(0.16, previewSettings.opacity * 0.42));
      ctx.drawImage(passCanvas, 0, 0, bw, bh, 0, 0, w, h);
      ctx.restore();
    } else {
      if (isWetWatercolor && typeof ctx.filter === 'string') {
        ctx.save();
        ctx.filter = 'blur(3.6px)';
        ctx.globalAlpha = Math.min(0.32, previewSettings.opacity * 0.36);
        ctx.drawImage(passCanvas, 0, 0, bw, bh, 0, 0, w, h);
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = previewSettings.opacity;
      ctx.drawImage(passCanvas, 0, 0, bw, bh, 0, 0, w, h);
      ctx.restore();
    }

    ctx.restore();
  }, [brushTool, padColor, padDims, padLightBg, activePadSettings]);

  useEffect(() => {
    if (!open || hasUserDrawn) return;
    const id = requestAnimationFrame(renderSamplePreview);
    if (shader.tipImageDataUrl) {
      preloadCustomBrushTip(shader.tipImageDataUrl, () => {
        requestAnimationFrame(renderSamplePreview);
      });
    }
    if (shader.dualTipImageDataUrl) {
      preloadCustomBrushTip(shader.dualTipImageDataUrl, () => {
        requestAnimationFrame(renderSamplePreview);
      });
    }
    return () => cancelAnimationFrame(id);
  }, [
    open,
    hasUserDrawn,
    padDims,
    renderSamplePreview,
    shader.tipImageDataUrl,
    shader.dualTipImageDataUrl,
  ]);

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
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const finalizePadStroke = () => {
    const session = padSessionRef.current;
    const canvas = padCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    const glazeCanvas = padGlazeCanvasRef.current;
    const baseCanvas = padBaseCanvasRef.current;
    if (session && canvas && ctx) {
      if (baseCanvas && glazeCanvas) {
        const gctx = glazeCanvas.getContext('2d');
        if (gctx) {
          gctx.setTransform(padDims.dpr, 0, 0, padDims.dpr, 0, 0);
          finishStrokeTaper(gctx, session);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(baseCanvas, 0, 0);
          ctx.save();
          ctx.globalCompositeOperation = session.waterLiftMode ? 'destination-out' : 'source-over';
          ctx.globalAlpha = session.clearWaterMode
            ? Math.min(0.38, Math.max(0.16, session.opacity * 0.42))
            : session.waterLiftMode
            ? Math.min(0.75, Math.max(0.15, session.opacity * 0.6))
            : session.opacity;
          ctx.drawImage(glazeCanvas, 0, 0);
          ctx.restore();
        }
      } else {
        ctx.setTransform(padDims.dpr, 0, 0, padDims.dpr, 0, 0);
        finishStrokeTaper(ctx, session);
      }
    }
    padSessionRef.current = null;
    padDrawingPointerIdRef.current = null;
  };

  const handlePadPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    // Ignore wide palm contacts
    if (e.pointerType === 'touch' && ((e.width || 0) > 42 || (e.height || 0) > 42)) {
      return;
    }

    padActivePointersRef.current.add(e.pointerId);

    // Strictly register ONLY one finger/pen for drawing on the brush test pad
    if (padActivePointersRef.current.size > 1 || padMultiTouchBlockedRef.current) {
      padMultiTouchBlockedRef.current = true;
      finalizePadStroke();
      return;
    }

    const canvas = padCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const { cssW, cssH, dpr } = padDims;
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    if (!hasUserDrawn) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      padUndoStackRef.current = [];
      setPadUndoCount(0);
      setHasUserDrawn(true);
    } else {
      try {
        const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
        padUndoStackRef.current.push(snap);
        if (padUndoStackRef.current.length > 10) padUndoStackRef.current.shift();
        setPadUndoCount(padUndoStackRef.current.length);
      } catch {
        // Ignore snapshot errors on constrained devices
      }
    }

    padDrawingPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture errors
    }
    const pt = getPadPoint(e);
    const strokeHex = activePadSettings.shaderParams?.clearWaterMode
      ? padLightBg
        ? '#38BDF8'
        : '#7DD3FC'
      : padLightBg && (padColor.toUpperCase() === '#F4F4F6' || padColor.toUpperCase() === '#FFFFFF')
      ? '#141418'
      : !padLightBg && padColor.toUpperCase() === '#141418'
      ? '#F4F4F6'
      : padColor;
    const nativeEv = e.nativeEvent as PointerEvent;

    const session = createStrokeSession(
      brushTool,
      strokeHex,
      { ...activePadSettings, size: Math.min(96, Math.max(1.5, activePadSettings.size)) },
      pt.x,
      pt.y,
      e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.72,
      e.pointerType,
      performance.now(),
      cssW,
      cssH,
      'off',
      undefined,
      {
        sPen: {
          tiltEnabled: true,
          tiltStrength: 1,
          azimuthEnabled: true,
          initialSample: {
            tiltX: nativeEv.tiltX,
            tiltY: nativeEv.tiltY,
            twist: nativeEv.twist,
          },
        },
      }
    );
    padSessionRef.current = session;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (!padGlazeCanvasRef.current) {
      padGlazeCanvasRef.current = document.createElement('canvas');
    }
    if (!padBaseCanvasRef.current) {
      padBaseCanvasRef.current = document.createElement('canvas');
    }
    const glazeCanvas = padGlazeCanvasRef.current;
    const baseCanvas = padBaseCanvasRef.current;
    if (glazeCanvas.width !== canvas.width || glazeCanvas.height !== canvas.height) {
      glazeCanvas.width = canvas.width;
      glazeCanvas.height = canvas.height;
    }
    if (baseCanvas.width !== canvas.width || baseCanvas.height !== canvas.height) {
      baseCanvas.width = canvas.width;
      baseCanvas.height = canvas.height;
    }
    const bctx = baseCanvas.getContext('2d');
    const gctx = glazeCanvas.getContext('2d');
    if (bctx) {
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
      bctx.drawImage(canvas, 0, 0);
    }
    if (gctx) {
      gctx.setTransform(1, 0, 0, 1, 0, 0);
      gctx.clearRect(0, 0, glazeCanvas.width, glazeCanvas.height);
      gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stampInitialPoint(gctx, session);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = session.waterLiftMode ? 'destination-out' : 'source-over';
      ctx.globalAlpha = session.clearWaterMode
        ? Math.min(0.38, Math.max(0.16, session.opacity * 0.42))
        : session.waterLiftMode
        ? Math.min(0.75, Math.max(0.15, session.opacity * 0.6))
        : session.opacity;
      ctx.drawImage(glazeCanvas, 0, 0);
      ctx.restore();
    }
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = padCanvasRef.current;
    if (canvas && (padDrawingPointerIdRef.current === null || padDrawingPointerIdRef.current === e.pointerId)) {
      const rect = canvas.getBoundingClientRect();
      setPadHover({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        visible: true,
      });
    }
    if (
      padMultiTouchBlockedRef.current ||
      padActivePointersRef.current.size !== 1 ||
      padDrawingPointerIdRef.current !== e.pointerId
    ) {
      return;
    }
    const session = padSessionRef.current;
    const ctx = canvas?.getContext('2d');
    if (!session || !canvas || !ctx) return;
    e.stopPropagation();
    const nativeEv = e.nativeEvent as PointerEvent;
    const coalesced =
      typeof nativeEv.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : [];
    const list = coalesced.length > 0 ? coalesced : [nativeEv];
    const rect = canvas.getBoundingClientRect();
    const glazeCanvas = padGlazeCanvasRef.current;
    const baseCanvas = padBaseCanvasRef.current;
    const targetCtx = glazeCanvas ? glazeCanvas.getContext('2d') : ctx;
    if (!targetCtx) return;

    targetCtx.setTransform(padDims.dpr, 0, 0, padDims.dpr, 0, 0);
    for (let i = 0; i < list.length; i++) {
      const ev = list[i];
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;
      const pressure = ev.pointerType === 'pen' && ev.pressure > 0 ? ev.pressure : 0.72;
      renderStrokeSegment(targetCtx, session, px, py, pressure, ev.timeStamp || performance.now(), null, {
        tiltX: ev.tiltX,
        tiltY: ev.tiltY,
        twist: ev.twist,
      });
    }

    if (baseCanvas && glazeCanvas) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(baseCanvas, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = session.waterLiftMode ? 'destination-out' : 'source-over';
      ctx.globalAlpha = session.clearWaterMode
        ? Math.min(0.38, Math.max(0.16, session.opacity * 0.42))
        : session.waterLiftMode
        ? Math.min(0.75, Math.max(0.15, session.opacity * 0.6))
        : session.opacity;
      ctx.drawImage(glazeCanvas, 0, 0);
      ctx.restore();
    }
  };

  const handlePadPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    padActivePointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture errors
    }
    if (padDrawingPointerIdRef.current === e.pointerId) {
      finalizePadStroke();
    }
    if (padActivePointersRef.current.size === 0) {
      padMultiTouchBlockedRef.current = false;
    }
  };

  const handleUndoPad = () => {
    const canvas = padCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    const snap = padUndoStackRef.current.pop();
    if (canvas && ctx && snap) {
      ctx.putImageData(snap, 0, 0);
      setPadUndoCount(padUndoStackRef.current.length);
    }
  };

  const handleClearPad = () => {
    const canvas = padCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    padUndoStackRef.current = [];
    setPadUndoCount(0);
    setHasUserDrawn(false);
  };

  const handleReplayTestStroke = () => {
    setHasUserDrawn(false);
    padUndoStackRef.current = [];
    setPadUndoCount(0);
    window.requestAnimationFrame(() => renderSamplePreview());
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
      const { decodeAnyBrushFile } = await import('../utils/brushFileCodec');
      const decoded = await decodeAnyBrushFile(file);
      onImportAbrPresets(decoded.packName, decoded.brushes);
      if (decoded.brushes[0]?.settings.shaderParams?.tipImageDataUrl) {
        preloadCustomBrushTip(decoded.brushes[0].settings.shaderParams.tipImageDataUrl);
      }
    } catch (err) {
      onShowToast?.(err instanceof Error ? err.message : 'Unable to read brush file');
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
      className="fixed inset-0 z-50 bg-transparent sm:bg-black/35 flex items-end justify-center p-0 pt-[max(8px,env(safe-area-inset-top,0px))] sm:items-center sm:p-5"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-label="Brush Shader Studio"
        style={phoneSheet.sheetDragStyle}
        onPointerDown={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-[min(820px,calc(100vw-24px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] ${
          phoneSheet.hasCustomHeight
            ? ''
            : phoneSheet.isExpanded
            ? 'h-[min(86dvh,calc(100dvh-16px-env(safe-area-inset-top,0px)))]'
            : 'h-[min(58dvh,490px)]'
        } sm:h-[min(86dvh,720px)] md:h-auto md:max-h-[min(84dvh,calc(100dvh-24px))] [@media(max-height:500px)]:h-[calc(100dvh-12px-env(safe-area-inset-top,0px))] rounded-t-[26px] rounded-b-none sm:rounded-2xl bg-white/96 backdrop-blur-md border border-b-0 sm:border-b border-black/12 shadow-[0_-10px_36px_rgba(20,20,24,0.18)] sm:shadow-2xl text-[#141418] flex flex-col overflow-hidden ${
          phoneSheet.dragging ? '' : 'transition-[height,max-height] duration-200'
        } ${phoneSheet.peekOpacityClass}`}
      >
        {/* Tactile mobile drag/resize/peek handle */}
        <PhoneSheetHandle sheet={phoneSheet} bgClassName="bg-white/96" />

        {/* Compact Top Bar */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 sm:py-2.5 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sliders className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0 flex items-baseline gap-1.5 sm:block">
              <div className="text-[13.5px] sm:text-[14px] font-semibold leading-tight">
                Brush Studio
              </div>
              <div className="text-[11px] text-[#52525E] leading-tight line-clamp-2 break-words">
                <span className="sm:hidden">· </span>
                {customBrush?.name ?? TOOL_DESCRIPTIONS[brushTool]?.label ?? 'Brush'}
                <span className="hidden sm:inline">
                  {' '}· {shader.enabled ? 'Custom Shader' : 'Native Engine'}
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobilePadCollapsed((v) => !v)}
              aria-pressed={!mobilePadCollapsed}
              title={mobilePadCollapsed ? 'Show stroke test pad' : 'Hide stroke test pad for more sliders'}
              className={`md:hidden h-[30px] px-2 rounded-lg text-[11px] font-medium flex items-center gap-1 transition whitespace-nowrap ${
                mobilePadCollapsed
                  ? 'bg-[#E85D3F]/14 text-[#E85D3F]'
                  : 'bg-black/[0.05] text-[#52525E] hover:text-[#141418]'
              }`}
            >
              <span>Pad</span>
              {mobilePadCollapsed ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronUp className="w-3 h-3" />
              )}
            </button>
            <button
              type="button"
              onClick={() => abrImportRef.current?.click()}
              title="Import local .ABR brush file"
              className="hidden sm:flex min-h-[34px] px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] border border-black/10 text-[#141418] text-[11px] font-semibold items-center gap-1 transition whitespace-nowrap"
            >
              <Upload className="w-3 h-3" />
              <span>Import .ABR</span>
            </button>
            <button
              type="button"
              onClick={handleExportAbr}
              disabled={exportingAbr}
              title="Export current brush as .ABR"
              className="hidden sm:flex min-h-[34px] px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] border border-black/10 text-[#141418] text-[11px] font-semibold items-center gap-1 transition whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-3 h-3" />
              <span>Export .ABR</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Brush Studio"
              className="min-w-[32px] min-h-[32px] sm:min-w-[36px] sm:min-h-[36px] rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition shrink-0"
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
          className="hidden"
          onChange={handleImportAbrFile}
        />

        {/* Body: Live Drawing Pad + Parameter Inspector */}
        <div className="flex-1 min-h-0 flex flex-col md:grid md:grid-cols-[1fr_340px] overflow-hidden">
          {/* Top (mobile, collapsible) / Left (desktop): Interactive Live Stroke Test Pad */}
          <div
            className={`${
              mobilePadCollapsed ? 'hidden md:flex' : 'flex'
            } flex-col px-3 py-1.5 sm:p-4 border-b md:border-b-0 md:border-r border-black/10 shrink-0 md:min-h-0`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-2.5 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1.5 shrink-0">
                {PAD_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setPadColor(hex)}
                    aria-label={`Test ink ${hex}`}
                    className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full border shrink-0 transition active:scale-90 ${
                      padColor.toUpperCase() === hex.toUpperCase()
                        ? 'border-[#E85D3F] ring-2 ring-[#E85D3F]/30 scale-110'
                        : 'border-black/20'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <label
                  title="Custom test ink color"
                  className="relative w-5 h-5 sm:w-6 sm:h-6 rounded-full border border-black/20 overflow-hidden cursor-pointer shrink-0 flex items-center justify-center bg-[conic-gradient(#ef4444,#f59e0b,#10b981,#3b82f6,#a855f7,#ef4444)]"
                >
                  <input
                    type="color"
                    value={padColor}
                    onChange={(e) => setPadColor(e.target.value)}
                    aria-label="Pick custom test ink color"
                    className="opacity-0 w-full h-full cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setCompareOriginal((v) => !v)}
                  aria-pressed={compareOriginal}
                  title="Compare original brush vs your current edits on the test pad"
                  className={`h-7 sm:h-8 px-2 rounded-lg text-[10.5px] sm:text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap transition active:scale-95 border ${
                    compareOriginal
                      ? 'bg-[#0284C7] border-[#0284C7] text-white'
                      : 'bg-black/[0.05] hover:bg-black/[0.09] border-transparent text-[#141418]'
                  }`}
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>{compareOriginal ? 'Original' : 'Compare'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReplayTestStroke}
                  title="Sweep dynamic sample stroke"
                  className="h-7 sm:h-8 px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] text-[10.5px] sm:text-[11px] font-medium text-[#141418] flex items-center gap-1 whitespace-nowrap transition active:scale-95"
                >
                  <Waves className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sample</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPadPaperGrain((v) => !v)}
                  title="Toggle paper tooth backdrop"
                  className={`h-7 sm:h-8 px-2 rounded-lg text-[10.5px] sm:text-[11px] font-medium whitespace-nowrap transition active:scale-95 ${
                    padPaperGrain
                      ? 'bg-[#E85D3F]/14 text-[#E85D3F] border border-[#E85D3F]/35'
                      : 'bg-black/[0.05] hover:bg-black/[0.09] text-[#141418]'
                  }`}
                >
                  Tooth
                </button>
                <button
                  type="button"
                  onClick={() => setPadLightBg((v) => !v)}
                  className="h-7 sm:h-8 px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] text-[10.5px] sm:text-[11px] font-medium text-[#141418] whitespace-nowrap transition active:scale-95"
                >
                  {padLightBg ? 'Dark' : 'Light'}
                </button>
                <button
                  type="button"
                  onClick={handleUndoPad}
                  disabled={padUndoCount === 0}
                  title="Undo last test stroke"
                  className="h-7 sm:h-8 px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] disabled:opacity-35 text-[11px] font-medium text-[#141418] flex items-center justify-center transition active:scale-95"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleClearPad}
                  title="Clear test pad"
                  className="h-7 sm:h-8 px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] text-[10.5px] sm:text-[11px] font-medium text-[#141418] flex items-center gap-1 whitespace-nowrap transition active:scale-95"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              </div>
            </div>

            <div
              ref={padBoxRef}
              data-keep-light={padLightBg ? '' : undefined}
              className={`relative ${
                phoneSheet.isExpanded ? 'h-[116px]' : 'h-[84px]'
              } sm:h-[144px] md:h-auto md:flex-1 md:min-h-[320px] rounded-2xl border border-black/12 shadow-[inset_0_1px_4px_rgba(20,20,24,0.06)] overflow-hidden touch-none select-none transition-[height] duration-150 ${
                padLightBg ? 'bg-[#F5F4F0]' : 'bg-[#121216]'
              }`}
              style={
                padPaperGrain
                  ? {
                      backgroundImage: padLightBg
                        ? 'radial-gradient(rgba(0,0,0,0.035) 1px, transparent 0), radial-gradient(rgba(0,0,0,0.025) 1px, transparent 0)'
                        : 'radial-gradient(rgba(255,255,255,0.045) 1px, transparent 0), radial-gradient(rgba(255,255,255,0.025) 1px, transparent 0)',
                      backgroundSize: '12px 12px, 7px 7px',
                      backgroundPosition: '0 0, 3px 4px',
                    }
                  : undefined
              }
            >
              <canvas
                ref={padCanvasRef}
                width={Math.round(padDims.cssW * padDims.dpr)}
                height={Math.round(padDims.cssH * padDims.dpr)}
                onPointerDown={handlePadPointerDown}
                onPointerMove={handlePadPointerMove}
                onPointerUp={handlePadPointerUp}
                onPointerCancel={handlePadPointerUp}
                onPointerLeave={() => {
                  setPadHover((prev) => ({ ...prev, visible: false }));
                }}
                className="w-full h-full block cursor-none touch-none"
              />
              {padHover.visible && (
                <div
                  className="pointer-events-none absolute rounded-full border border-[#E85D3F]/80 -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: padHover.x,
                    top: padHover.y,
                    width: Math.max(8, Math.min(96, activePadSettings.size)),
                    height: Math.max(8, Math.min(96, activePadSettings.size)),
                    boxShadow: padLightBg
                      ? '0 0 0 1px rgba(255,255,255,0.65)'
                      : '0 0 0 1px rgba(0,0,0,0.65)',
                  }}
                />
              )}
              {compareOriginal && (
                <div
                  data-keep-light=""
                  className="pointer-events-none absolute top-2 left-2.5 px-2 py-0.5 rounded-md bg-[#0284C7] text-white text-[10px] font-semibold shadow-sm"
                >
                  Original Brush
                </div>
              )}
              {!hasUserDrawn && (
                <div
                  className={`pointer-events-none absolute bottom-1 left-2.5 right-2.5 text-[10px] truncate ${
                    padLightBg ? 'text-neutral-500' : 'text-neutral-400'
                  }`}
                >
                  Draw here to test pressure, tilt &amp; grain live
                </div>
              )}
            </div>

            {/* Desktop Preset Save Strip (stays open on save) */}
            <div className="hidden md:flex mt-3 items-center gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSavePresetAction(false);
                }}
                placeholder="Brush preset name"
                aria-label="Brush preset name"
                className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#F3F4F6] border border-black/12 text-[12.5px] text-[#141418] placeholder:text-[#646472] focus:outline-none focus:border-[#E85D3F]"
              />
              <button
                type="button"
                onClick={() => handleSavePresetAction(false)}
                className={`min-h-[40px] px-3.5 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 transition shrink-0 whitespace-nowrap ${
                  savedFlash
                    ? 'bg-[#16A34A] hover:bg-[#15803D]'
                    : 'bg-[#E85D3F] hover:bg-[#d85033]'
                }`}
              >
                {savedFlash ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                <span>{savedFlash ? 'Saved' : 'Save Preset'}</span>
              </button>
            </div>

            {/* Desktop Compliance Note */}
            <div className="hidden md:block mt-2 text-[10.5px] text-[#646472] leading-snug">
              Imported brushes stay on your device; please ensure you have rights to any third-party brush packs you use.
            </div>
          </div>

          {/* Bottom (mobile) / Right (desktop): Categorized Shader Parameter Controls */}
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            {/* Quick-Action Preset Buttons (Pinned Favorites + Studio Configurations) */}
            <div className="px-2.5 pt-2 pb-2 border-b border-black/8 shrink-0 space-y-1.5 bg-[#FAFAFC]/80">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wide text-[#52525E]">
                  <Zap className="w-3 h-3 text-[#E85D3F]" />
                  <span>Quick Presets</span>
                </div>
                <button
                  type="button"
                  onClick={handlePinQuickFavorite}
                  title="Pin current brush configuration as a 1-tap quick-action button"
                  className="h-[24px] px-2 rounded-md bg-[#E85D3F]/10 hover:bg-[#E85D3F]/18 border border-[#E85D3F]/35 text-[#E85D3F] text-[10.5px] font-semibold flex items-center gap-1 transition whitespace-nowrap"
                >
                  <Pin className="w-2.5 h-2.5" />
                  <span>Pin Favorite</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {quickFavorites.map((fav) => {
                  const active = activeRecipeId === fav.id;
                  return (
                    <div
                      key={fav.id}
                      className={`inline-flex items-center rounded-lg border shrink-0 transition ${
                        active
                          ? 'bg-[#FEF3C7] border-[#D97706] text-[#141418]'
                          : 'bg-[#FFFBEB] border-[#F59E0B]/40 text-[#92400E] hover:border-[#D97706]'
                      }`}
                    >
                      <button
                        type="button"
                        title={`Apply pinned favorite "${fav.label}"`}
                        onClick={() => handleApplyQuickFavorite(fav)}
                        className="min-h-[28px] pl-2 pr-1.5 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <Star className="w-3 h-3 fill-[#F59E0B] text-[#D97706] shrink-0" />
                        <span>{fav.label}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove pinned favorite ${fav.label}`}
                        title="Remove pinned favorite"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveQuickFavorite(fav.id);
                        }}
                        className="min-h-[28px] px-1.5 text-[#92400E]/70 hover:text-[#141418] flex items-center justify-center"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                })}
                {STUDIO_BRUSH_RECIPES.map((recipe) => {
                  const active = activeRecipeId === recipe.id;
                  return (
                    <button
                      key={recipe.id}
                      type="button"
                      title={recipe.desc}
                      onClick={() => handleApplyRecipe(recipe)}
                      className={`min-h-[28px] px-2.5 rounded-lg border text-[11px] font-semibold shrink-0 whitespace-nowrap flex items-center gap-1.5 transition ${
                        active
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/75 text-[#141418]'
                          : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418] hover:border-black/20'
                      }`}
                    >
                      <span>{recipe.label}</span>
                      {recipe.badge && (
                        <span
                          className={`text-[9px] font-bold uppercase px-1 py-0.25 rounded ${
                            active
                              ? 'bg-[#E85D3F] text-white'
                              : 'bg-black/[0.06] text-[#646472]'
                          }`}
                        >
                          {recipe.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5-Tab Selector */}
            <div className="flex items-center gap-1 px-2 py-1.5 border-b border-black/10 overflow-x-auto no-scrollbar shrink-0">
              {(
                [
                  { id: 'stroke', label: 'Stroke' },
                  { id: 'shape', label: 'Shape' },
                  { id: 'dual', label: 'Dual' },
                  { id: 'grain', label: 'Grain' },
                  { id: 'dynamics', label: 'Dynamics' },
                ] as { id: StudioTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 min-w-fit min-h-[32px] sm:min-h-[36px] px-2.5 rounded-lg text-[11.5px] font-semibold transition whitespace-nowrap ${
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
            <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 sm:p-4 space-y-3 sm:space-y-3.5">
              {activeTab === 'stroke' && (
                <>
                  <ShaderSliderRow
                    label="Brush Size"
                    valueLabel={`${Math.round(settings.size)} px`}
                    min={1}
                    max={220}
                    step={1}
                    value={settings.size}
                    defaultValue={initialSnapshotRef.current?.size ?? 14}
                    onChange={(v) => updateSettingsLive({ size: v })}
                  />
                  <ShaderSliderRow
                    label="Opacity"
                    valueLabel={`${Math.round(settings.opacity * 100)}%`}
                    min={0.05}
                    max={1}
                    step={0.01}
                    value={settings.opacity}
                    defaultValue={initialSnapshotRef.current?.opacity ?? 1}
                    onChange={(v) => updateSettingsLive({ opacity: v })}
                  />
                  <ShaderSliderRow
                    label="Stamp Spacing"
                    valueLabel={`${Math.round(shader.spacing * 100)}%`}
                    min={0.05}
                    max={1.2}
                    step={0.01}
                    value={shader.spacing}
                    defaultValue={DEFAULT_BRUSH_SHADER_PARAMS.spacing}
                    onChange={(v) => updateShader({ spacing: v })}
                  />
                  <ShaderSliderRow
                    label="StreamLine Smoothing"
                    valueLabel={`${Math.round(Math.max(settings.streamline ?? 0, (settings.smoothing ?? 0) * 0.9) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={Math.max(settings.streamline ?? 0, (settings.smoothing ?? 0) * 0.9)}
                    defaultValue={0.25}
                    onChange={(v) =>
                      updateSettingsLive({
                        streamline: v,
                        smoothing: Math.round(v * 85) / 100,
                      })
                    }
                  />
                  <ShaderSliderRow
                    label="Calligraphic Tip Taper"
                    valueLabel={`${Math.round(settings.taper * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.taper}
                    defaultValue={0.5}
                    onChange={(v) => updateSettingsLive({ taper: v })}
                  />
                  <ShaderSliderRow
                    label="Nib Pressure Contrast"
                    valueLabel={`${Math.round((settings.thinness ?? 0.35) * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={settings.thinness ?? 0.35}
                    defaultValue={0.35}
                    onChange={(v) => updateSettingsLive({ thinness: v })}
                  />
                  <ShaderSliderRow
                    label="Scatter Dispersal"
                    valueLabel={`${Math.round(shader.scatter * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.scatter}
                    defaultValue={DEFAULT_BRUSH_SHADER_PARAMS.scatter}
                    onChange={(v) => updateShader({ scatter: v })}
                  />
                </>
              )}

              {activeTab === 'shape' && (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[12px] font-semibold text-[#141418]">
                        Stamp Shape Presets
                      </div>
                      <span className="text-[10px] text-[#646472] font-medium">
                        {CUSTOM_STAMP_SHAPE_PRESETS.length} shapes
                      </span>
                    </div>
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                      {STAMP_CATEGORY_TABS.map((cat) => {
                        const active = stampCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setStampCategory(cat.id)}
                            className={`h-[26px] px-2 rounded-md text-[10.5px] font-semibold border transition whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-[#141418] border-[#141418] text-white'
                                : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 max-h-[196px] overflow-y-auto pr-0.5">
                      {CUSTOM_STAMP_SHAPE_PRESETS.filter(
                        (p) => stampCategory === 'all' || p.category === stampCategory
                      ).map((preset) => {
                        const active =
                          shader.enabled &&
                          !shader.tipImageDataUrl &&
                          !shader.proceduralTipId &&
                          shader.tipShape === preset.id;
                        const previewUrl = getStampBrushShapePreviewDataUrl(preset.id);
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            title={preset.desc}
                            onClick={() => handleApplyStampPreset(preset)}
                            className={`p-1.5 rounded-xl border flex flex-col items-center gap-1 transition ${
                              active
                                ? 'bg-[#E85D3F]/14 border-[#E85D3F] text-[#141418]'
                                : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:bg-[#ECEEF2]'
                            }`}
                          >
                            <div className="w-9 h-9 rounded-lg bg-[#1A1A20] flex items-center justify-center overflow-hidden">
                              {previewUrl ? (
                                <img
                                  src={previewUrl}
                                  alt={preset.label}
                                  className="w-7 h-7 object-contain"
                                  loading="lazy"
                                />
                              ) : (
                                <Sparkles className="w-4 h-4 text-white/70" />
                              )}
                            </div>
                            <span className="text-[10px] font-medium leading-[1.15] text-center line-clamp-2 break-words w-full">
                              {preset.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 17 Deterministic 512px Procedural Tips */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-medium text-[#141418]">
                        Procedural Tips (512px)
                      </span>
                      {shader.proceduralTipId && (
                        <button
                          type="button"
                          onClick={() =>
                            updateShader({ proceduralTipId: undefined, tipShape: 'round' })
                          }
                          className="text-[10.5px] font-medium text-[#E85D3F] hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 max-h-[168px] overflow-y-auto pr-0.5">
                      {PROCEDURAL_TIP_CATALOG.map((tip) => {
                        const active =
                          shader.enabled &&
                          !shader.tipImageDataUrl &&
                          shader.proceduralTipId === tip.id;
                        return (
                          <button
                            key={tip.id}
                            type="button"
                            onClick={() =>
                              updateShader({
                                proceduralTipId: tip.id,
                                tipShape: 'custom',
                                tipImageDataUrl: undefined,
                                tipSourceName: tip.label,
                              })
                            }
                            title={tip.label}
                            className={`p-1.5 rounded-xl border flex flex-col items-center gap-1 transition ${
                              active
                                ? 'bg-[#E85D3F]/12 border-[#E85D3F] text-[#141418]'
                                : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:bg-[#ECEEF2]'
                            }`}
                          >
                            <div className="w-9 h-9 rounded-lg bg-[#1A1A20] flex items-center justify-center overflow-hidden">
                              <img
                                src={getProceduralTipDataUrl(tip.id, 96)}
                                alt={tip.label}
                                className="w-8 h-8 object-contain"
                                loading="lazy"
                              />
                            </div>
                            <span className="text-[10px] font-medium leading-[1.15] text-center line-clamp-2 break-words w-full">
                              {tip.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Tip Bitmap Slot + Make Tip from Image */}
                  <div className="space-y-2 p-2.5 rounded-xl bg-[#F3F4F6] border border-black/10">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-lg bg-[#1C1C22] border border-black/15 flex items-center justify-center overflow-hidden shrink-0">
                        {shader.tipImageDataUrl ? (
                          <img
                            src={shader.tipImageDataUrl}
                            alt="Custom brush tip"
                            className="w-10 h-10 object-contain"
                          />
                        ) : shader.proceduralTipId ? (
                          <img
                            src={getProceduralTipDataUrl(shader.proceduralTipId, 96)}
                            alt="Active procedural tip"
                            className="w-10 h-10 object-contain"
                          />
                        ) : isCustomStampShapeId(shader.tipShape) ? (
                          <img
                            src={getStampBrushShapePreviewDataUrl(shader.tipShape)}
                            alt="Active stamp shape"
                            className="w-9 h-9 object-contain"
                          />
                        ) : (
                          <Sparkles className="w-4 h-4 text-[#9898A6]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[12px] font-medium text-[#141418] truncate">
                          {shader.tipSourceName ??
                            (isCustomStampShapeId(shader.tipShape)
                              ? CUSTOM_STAMP_SHAPE_PRESETS.find((p) => p.id === shader.tipShape)?.label ?? 'Stamp Shape'
                              : 'Custom Tip Image')}
                        </div>
                        <div className="text-[10.5px] text-[#52525E]">
                          {shader.tipImageDataUrl
                            ? 'Sampled bitmap active'
                            : shader.proceduralTipId
                            ? 'Procedural 512px tip active'
                            : isCustomStampShapeId(shader.tipShape)
                            ? 'Custom stamp shape preset active'
                            : 'Load PNG or photo mask'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => tipUploadRef.current?.click()}
                        className="min-h-[34px] px-2.5 rounded-lg bg-black/[0.06] hover:bg-black/[0.11] text-[11px] font-semibold text-[#141418] flex items-center gap-1 shrink-0 transition"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>Load</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCreatorMode('tip');
                          setCreatorSource('digital');
                          setCreatorOpen(true);
                        }}
                        className="w-full min-h-[34px] rounded-lg bg-[#E85D3F] hover:bg-[#d85033] text-white text-[11px] font-semibold flex items-center justify-center gap-1 transition"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Generate Variation</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreatorMode('tip');
                          setCreatorSource('photo');
                          setCreatorOpen(true);
                        }}
                        className="w-full min-h-[34px] rounded-lg bg-white hover:bg-[#FAFAFC] border border-black/12 text-[11px] font-semibold text-[#141418] flex items-center justify-center gap-1 transition"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>From Image</span>
                      </button>
                    </div>
                  </div>

                  <ShaderSliderRow
                    label="Roundness"
                    valueLabel={`${Math.round(shader.roundness * 100)}%`}
                    min={0.15}
                    max={1}
                    step={0.01}
                    value={shader.roundness}
                    defaultValue={DEFAULT_BRUSH_SHADER_PARAMS.roundness}
                    onChange={(v) => updateShader({ roundness: v })}
                  />
                  <ShaderSliderRow
                    label="Tip Rotation Angle"
                    valueLabel={`${Math.round(shader.angle)}°`}
                    min={-180}
                    max={180}
                    step={1}
                    value={shader.angle}
                    defaultValue={DEFAULT_BRUSH_SHADER_PARAMS.angle}
                    onChange={(v) => updateShader({ angle: v })}
                  />
                  <ShaderSliderRow
                    label="Edge Hardness"
                    valueLabel={`${Math.round(shader.hardness * 100)}%`}
                    min={0}
                    max={1}
                    step={0.02}
                    value={shader.hardness}
                    defaultValue={DEFAULT_BRUSH_SHADER_PARAMS.hardness}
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

              {activeTab === 'dual' && (
                <>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(shader.dualBrushEnabled)}
                    onClick={() =>
                      updateShader({
                        dualBrushEnabled: !shader.dualBrushEnabled,
                        dualTipId: shader.dualTipId ?? 'charcoalChunk',
                      })
                    }
                    className={`w-full min-h-[44px] px-3 rounded-xl border flex items-center justify-between text-left transition ${
                      shader.dualBrushEnabled
                        ? 'bg-[#E85D3F]/10 border-[#E85D3F]/60 text-[#141418]'
                        : 'bg-[#F3F4F6] border-black/10 text-[#52525E]'
                    }`}
                  >
                    <div>
                      <div className="text-[12px] font-semibold text-[#141418]">
                        Dual-Brush Combining
                      </div>
                      <div className="text-[10.5px] text-[#52525E]">
                        Mask Primary Tip with a Secondary Tip texture
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${
                        shader.dualBrushEnabled ? 'text-[#E85D3F]' : 'text-[#646472]'
                      }`}
                    >
                      {shader.dualBrushEnabled ? 'On' : 'Off'}
                    </span>
                  </button>

                  {shader.dualBrushEnabled && (
                    <>
                      <div className="space-y-1.5">
                        <div className="text-[11.5px] font-semibold text-[#141418]">
                          Combine Mode
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'multiply', label: 'Multiply' },
                              { id: 'subtract', label: 'Subtract' },
                              { id: 'colorBurn', label: 'Color Burn' },
                            ] as { id: DualBrushCombineMode; label: string }[]
                          ).map((mode) => {
                            const active = (shader.dualCombineMode ?? 'multiply') === mode.id;
                            return (
                              <button
                                key={mode.id}
                                type="button"
                                onClick={() => updateShader({ dualCombineMode: mode.id })}
                                className={`min-h-[34px] rounded-xl text-[11px] font-semibold border transition ${
                                  active
                                    ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                                    : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:bg-[#ECEEF2]'
                                }`}
                              >
                                {mode.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11.5px] font-semibold text-[#141418]">
                          Secondary Tip
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 max-h-[168px] overflow-y-auto pr-0.5">
                          {PROCEDURAL_TIP_CATALOG.map((tip) => {
                            const active = shader.dualTipId === tip.id;
                            return (
                              <button
                                key={tip.id}
                                type="button"
                                onClick={() =>
                                  updateShader({
                                    dualTipId: tip.id,
                                    dualTipImageDataUrl: undefined,
                                    dualTipSourceName: tip.label,
                                  })
                                }
                                title={tip.label}
                                className={`p-1.5 rounded-xl border flex flex-col items-center gap-1 transition ${
                                  active
                                    ? 'bg-[#E85D3F]/12 border-[#E85D3F] text-[#141418]'
                                    : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:bg-[#ECEEF2]'
                                }`}
                              >
                                <div className="w-8 h-8 rounded-lg bg-[#1A1A20] flex items-center justify-center overflow-hidden">
                                  <img
                                    src={getProceduralTipDataUrl(tip.id, 96)}
                                    alt={tip.label}
                                    className="w-7 h-7 object-contain"
                                    loading="lazy"
                                  />
                                </div>
                                <span className="text-[9.5px] font-medium leading-[1.15] text-center line-clamp-2 break-words w-full">
                                  {tip.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <ShaderSliderRow
                        label="Secondary Scale"
                        valueLabel={`${Math.round((shader.dualScale ?? 1) * 100)}%`}
                        min={0.35}
                        max={2.2}
                        step={0.05}
                        value={shader.dualScale ?? 1}
                        onChange={(v) => updateShader({ dualScale: v })}
                      />
                      <ShaderSliderRow
                        label="Secondary Spacing"
                        valueLabel={`${Math.round((shader.dualSpacing ?? 0.2) * 100)}%`}
                        min={0.05}
                        max={1.2}
                        step={0.01}
                        value={shader.dualSpacing ?? 0.2}
                        onChange={(v) => updateShader({ dualSpacing: v })}
                      />
                      <ShaderSliderRow
                        label="Secondary Scatter"
                        valueLabel={`${Math.round((shader.dualScatter ?? 0.12) * 100)}%`}
                        min={0}
                        max={1}
                        step={0.02}
                        value={shader.dualScatter ?? 0.12}
                        onChange={(v) => updateShader({ dualScatter: v })}
                      />
                    </>
                  )}
                </>
              )}

              {activeTab === 'grain' && (
                <>
                  {/* 1. Seamless Periodic Paper Grain Selector */}
                  <div className="space-y-2.5 p-3 rounded-xl bg-[#F3F4F6] border border-black/10">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-[#141418]">
                        Seamless Paper Grain
                      </span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCreatorMode('grain');
                            setCreatorSource('digital');
                            setCreatorOpen(true);
                          }}
                          className="text-[10.5px] font-semibold text-[#E85D3F] hover:underline"
                        >
                          Generate Variation
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCreatorMode('grain');
                            setCreatorSource('photo');
                            setCreatorOpen(true);
                          }}
                          className="text-[10.5px] font-medium text-[#52525E] hover:text-[#141418] hover:underline"
                        >
                          From Image
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 max-h-[144px] overflow-y-auto pr-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateShader({
                            grainTextureId: undefined,
                            grainImageDataUrl: undefined,
                          })
                        }
                        className={`min-h-[54px] rounded-xl border text-[10.5px] font-medium transition ${
                          !shader.grainTextureId && !shader.grainImageDataUrl
                            ? 'bg-[#E85D3F]/12 border-[#E85D3F] text-[#141418]'
                            : 'bg-white border-black/10 text-[#52525E] hover:bg-[#FAFAFC]'
                        }`}
                      >
                        None
                      </button>
                      {SEAMLESS_GRAIN_CATALOG.map((grain) => {
                        const active =
                          !shader.grainImageDataUrl && shader.grainTextureId === grain.id;
                        return (
                          <button
                            key={grain.id}
                            type="button"
                            onClick={() =>
                              updateShader({
                                grainTextureId: grain.id,
                                grainImageDataUrl: undefined,
                                grainDepth: Math.max(shader.grainDepth, 0.25),
                              })
                            }
                            title={grain.label}
                            className={`p-1 rounded-xl border flex flex-col items-center gap-1 transition ${
                              active
                                ? 'bg-[#E85D3F]/12 border-[#E85D3F] text-[#141418]'
                                : 'bg-white border-black/10 text-[#52525E] hover:bg-[#FAFAFC]'
                            }`}
                          >
                            <div className="w-8 h-8 rounded-md bg-[#1A1A20] overflow-hidden">
                              <img
                                src={getSeamlessGrainDataUrl(grain.id, 96)}
                                alt={grain.label}
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>
                            <span className="text-[9.5px] font-medium leading-[1.15] text-center line-clamp-2 break-words w-full">
                              {grain.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {shader.grainImageDataUrl && (
                      <div className="flex items-center justify-between text-[10.5px] text-[#52525E] pt-0.5">
                        <span>Custom seamless photo grain active</span>
                        <button
                          type="button"
                          onClick={() => updateShader({ grainImageDataUrl: undefined })}
                          className="text-[#E85D3F] font-semibold hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                    <div className="pt-1 border-t border-black/8">
                      <ShaderSliderRow
                        label="Grain Scale"
                        valueLabel={`${shader.grainScale.toFixed(1)}×`}
                        min={0.4}
                        max={2.8}
                        step={0.1}
                        value={shader.grainScale}
                        onChange={(v) => updateShader({ grainScale: v })}
                      />
                    </div>
                  </div>

                  {/* 2. Grain Mode & Behavior */}
                  <div className="p-3 rounded-xl bg-[#F3F4F6] border border-black/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-[#141418]">
                        Grain Behavior
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(shader.useCanvasPaperGrain)}
                        onClick={() =>
                          updateShader({ useCanvasPaperGrain: !shader.useCanvasPaperGrain })
                        }
                        className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-lg border transition ${
                          shader.useCanvasPaperGrain
                            ? 'bg-[#E85D3F]/14 border-[#E85D3F]/50 text-[#E85D3F]'
                            : 'bg-white border-black/10 text-[#646472]'
                        }`}
                      >
                        {shader.useCanvasPaperGrain ? 'Canvas Paper On' : 'Use Canvas Paper'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'texturized', label: 'Texturized (Fixed)' },
                          { id: 'moving', label: 'Moving (Stamp)' },
                        ] as const
                      ).map((m) => {
                        const active = (shader.grainMode ?? 'texturized') === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => updateShader({ grainMode: m.id })}
                            className={`min-h-[34px] rounded-lg text-[11px] font-semibold border transition ${
                              active
                                ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                                : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>

                    {(shader.grainMode ?? 'texturized') === 'moving' && (
                      <div className="space-y-2.5 pt-1 border-t border-black/8">
                        <ShaderSliderRow
                          label="Movement / Drag"
                          valueLabel={
                            (shader.grainMovement ?? 0.5) < 0.15
                              ? 'Smeared'
                              : (shader.grainMovement ?? 0.5) > 0.85
                              ? 'Rolling'
                              : `${Math.round((shader.grainMovement ?? 0.5) * 100)}%`
                          }
                          min={0}
                          max={1}
                          step={0.02}
                          value={shader.grainMovement ?? 0.5}
                          onChange={(v) => updateShader({ grainMovement: v })}
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              { id: 'cropped', label: 'Zoom: Cropped' },
                              { id: 'followSize', label: 'Follow Size' },
                            ] as const
                          ).map((z) => {
                            const active = (shader.grainZoomMode ?? 'cropped') === z.id;
                            return (
                              <button
                                key={z.id}
                                type="button"
                                onClick={() => updateShader({ grainZoomMode: z.id })}
                                className={`min-h-[30px] rounded-lg text-[10.5px] font-semibold border transition ${
                                  active
                                    ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                                    : 'bg-white border-black/10 text-[#52525E]'
                                }`}
                              >
                                {z.label}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(shader.grainFollowStrokeAngle)}
                          onClick={() =>
                            updateShader({
                              grainFollowStrokeAngle: !shader.grainFollowStrokeAngle,
                            })
                          }
                          className="w-full min-h-[32px] px-2.5 rounded-lg bg-white border border-black/10 flex items-center justify-between text-[11px] font-medium"
                        >
                          <span>Rotation Follow Stroke</span>
                          <span
                            className={`font-semibold ${
                              shader.grainFollowStrokeAngle ? 'text-[#E85D3F]' : 'text-[#646472]'
                            }`}
                          >
                            {shader.grainFollowStrokeAngle ? 'On' : 'Off'}
                          </span>
                        </button>
                      </div>
                    )}

                    <ShaderSliderRow
                      label="Offset Jitter (per stroke)"
                      valueLabel={`${Math.round((shader.grainOffsetJitter ?? 0.45) * 100)}%`}
                      min={0}
                      max={1}
                      step={0.02}
                      value={shader.grainOffsetJitter ?? 0.45}
                      onChange={(v) => updateShader({ grainOffsetJitter: v })}
                    />
                  </div>

                  {/* 3. Collapsible Paper Tooth Physics */}
                  <div className="rounded-xl bg-[#F3F4F6] border border-black/10 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenGrainTooth((v) => !v)}
                      aria-expanded={openGrainTooth}
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-black/[0.03] transition"
                    >
                      <span className="text-[12px] font-semibold text-[#141418]">
                        Paper Tooth Physics
                      </span>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#52525E]">
                        <span className="font-mono tabular-nums">
                          {Math.round(shader.grainDepth * 100)}% depth
                        </span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${
                            openGrainTooth ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>
                    {openGrainTooth && (
                      <div className="px-3 pb-3 pt-1 space-y-3 border-t border-black/8">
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
                          label="Depth Minimum"
                          valueLabel={`${Math.round((shader.grainDepthMin ?? 0) * 100)}%`}
                          min={0}
                          max={1}
                          step={0.02}
                          value={shader.grainDepthMin ?? 0}
                          onChange={(v) => updateShader({ grainDepthMin: v })}
                        />
                        <ShaderSliderRow
                          label="Tooth Softness"
                          valueLabel={`${Math.round((shader.toothSoftness ?? 0.36) * 100)}%`}
                          min={0.04}
                          max={1}
                          step={0.02}
                          value={shader.toothSoftness ?? 0.36}
                          onChange={(v) => updateShader({ toothSoftness: v })}
                        />
                        <ShaderSliderRow
                          label="Grain Contrast"
                          valueLabel={`${(shader.grainContrast ?? 1.2).toFixed(2)}×`}
                          min={0.4}
                          max={3}
                          step={0.05}
                          value={shader.grainContrast ?? 1.2}
                          onChange={(v) => updateShader({ grainContrast: v })}
                        />
                        <ShaderSliderRow
                          label="Grain Brightness"
                          valueLabel={`${Math.round((shader.grainBrightness ?? 0) * 100)}%`}
                          min={-0.5}
                          max={0.5}
                          step={0.02}
                          value={shader.grainBrightness ?? 0}
                          onChange={(v) => updateShader({ grainBrightness: v })}
                        />
                      </div>
                    )}
                  </div>

                  {/* 4. Collapsible Paint State & Bristles (Unified Dry · Damp · Wet · Flood) */}
                  {(() => {
                    const effectiveMix = getEffectiveMixSpeed(settings);
                    const unifiedWet = Math.max(settings.wetness ?? 0, effectiveMix);
                    const wetActive = unifiedWet >= 0.14;
                    const paintStateLabel =
                      unifiedWet < 0.14
                        ? 'Dry'
                        : unifiedWet <= 0.56
                        ? 'Damp'
                        : unifiedWet < 0.89
                        ? 'Wet'
                        : 'Flood';
                    const paintStateDesc =
                      unifiedWet < 0.14
                        ? 'Crisp strokes on top — no smearing or wet blending.'
                        : unifiedWet <= 0.56
                        ? 'Soft painterly blend — gently pulls nearby colors together.'
                        : unifiedWet < 0.89
                        ? 'Fluid wet-on-wet wash — rich pigment flow with soft edges.'
                        : 'Saturated watercolor pool — heavy bleed, blooms & settling.';
                    return (
                      <div className="rounded-xl bg-[#F3F4F6] border border-black/10 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setOpenGrainMixing((v) => !v)}
                          aria-expanded={openGrainMixing}
                          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-black/[0.03] transition"
                        >
                          <span className="text-[12px] font-semibold text-[#141418] flex items-center gap-1.5">
                            <Droplets className="w-3.5 h-3.5 text-[#E85D3F]" />
                            <span>Paint State &amp; Bristles</span>
                          </span>
                          <div className="flex items-center gap-1.5 text-[11px] text-[#52525E]">
                            <span className="font-mono tabular-nums">
                              {paintStateLabel} · {Math.round(unifiedWet * 100)}%
                            </span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform ${
                                openGrainMixing ? 'rotate-180' : ''
                              }`}
                            />
                          </div>
                        </button>
                        {openGrainMixing && (
                          <div className="px-3 pb-3 pt-2 space-y-3 border-t border-black/8">
                            <div className="space-y-1.5">
                              <div className="grid grid-cols-4 gap-1.5">
                                {[
                                  { id: 'dry', label: 'Dry', wet: 0, mix: 0, bleed: 0.12, gran: 0.2 },
                                  { id: 'damp', label: 'Damp', wet: 0.36, mix: 0.36, bleed: 0.32, gran: 0.38 },
                                  { id: 'wet', label: 'Wet', wet: 0.72, mix: 0.72, bleed: 0.56, gran: 0.56 },
                                  { id: 'flood', label: 'Flood', wet: 0.96, mix: 0.96, bleed: 0.85, gran: 0.74 },
                                ].map((preset) => {
                                  const active =
                                    (preset.id === 'dry' && unifiedWet < 0.14) ||
                                    (preset.id === 'damp' && unifiedWet >= 0.14 && unifiedWet <= 0.56) ||
                                    (preset.id === 'wet' && unifiedWet > 0.56 && unifiedWet < 0.89) ||
                                    (preset.id === 'flood' && unifiedWet >= 0.89);
                                  return (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      onClick={() =>
                                        updateSettingsLive({
                                          wetness: preset.wet,
                                          mixSpeed: preset.mix,
                                          wetEdgeBleedRadius: preset.bleed,
                                          granulationDensity: preset.gran,
                                        })
                                      }
                                      className={`h-8 rounded-lg text-[11px] font-semibold border transition ${
                                        active
                                          ? preset.id === 'dry'
                                            ? 'bg-black/10 border-black/25 text-[#141418]'
                                            : 'bg-[#0284C7]/14 border-[#0284C7]/55 text-[#0284C7]'
                                          : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                                      }`}
                                    >
                                      {preset.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <p className="text-[10.5px] text-[#52525E] leading-snug">
                                {paintStateDesc}
                              </p>
                            </div>

                            <ShaderSliderRow
                              label="Fine Wetness & Blend"
                              valueLabel={`${Math.round(unifiedWet * 100)}%`}
                              min={0}
                              max={1}
                              step={0.02}
                              value={unifiedWet}
                              onChange={(v) => updateSettingsLive({ wetness: v, mixSpeed: v })}
                            />

                            {wetActive && (
                              <>
                                <ShaderSliderRow
                                  label="Wet-Edge Bleeding Radius"
                                  valueLabel={`${Math.round((settings.wetEdgeBleedRadius ?? 0.42) * 100)}%`}
                                  min={0}
                                  max={1}
                                  step={0.02}
                                  defaultValue={0.42}
                                  value={settings.wetEdgeBleedRadius ?? 0.42}
                                  onChange={(v) => updateSettingsLive({ wetEdgeBleedRadius: v })}
                                />
                                <ShaderSliderRow
                                  label="Pigment Granulation Density"
                                  valueLabel={`${Math.round((settings.granulationDensity ?? 0.45) * 100)}%`}
                                  min={0}
                                  max={1}
                                  step={0.02}
                                  defaultValue={0.45}
                                  value={settings.granulationDensity ?? 0.45}
                                  onChange={(v) => updateSettingsLive({ granulationDensity: v })}
                                />
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={Boolean(settings.mixDryPaint)}
                                  onClick={() =>
                                    updateSettingsLive({ mixDryPaint: !settings.mixDryPaint })
                                  }
                                  className="w-full min-h-[42px] px-3 rounded-xl bg-white hover:bg-[#FAFAFC] border border-black/10 flex items-center justify-between text-left transition"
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
                                      settings.mixDryPaint ? 'text-[#0284C7]' : 'text-[#646472]'
                                    }`}
                                  >
                                    {settings.mixDryPaint ? 'Wet & Dry' : 'Wet Only'}
                                  </span>
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                updateSettingsLive({
                                  pigmentMixing: !(settings.pigmentMixing ?? true),
                                })
                              }
                              className="w-full min-h-[42px] px-3 rounded-xl bg-white hover:bg-[#FAFAFC] border border-black/10 flex items-center justify-between text-left transition"
                            >
                              <div>
                                <div className="text-[12px] font-semibold text-[#141418]">
                                  Kubelka-Munk Pigment Mix
                                </div>
                                <div className="text-[10.5px] text-[#52525E]">
                                  Spectral color physics (blue + yellow → green)
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-semibold ${
                                  (settings.pigmentMixing ?? true)
                                    ? 'text-[#E85D3F]'
                                    : 'text-[#646472]'
                                }`}
                              >
                                {(settings.pigmentMixing ?? true) ? 'On' : 'Off'}
                              </span>
                            </button>

                            <ShaderSliderRow
                              label="Bristle Spread"
                              valueLabel={`${Math.round((settings.bristleSpread ?? 0) * 100)}%`}
                              min={0}
                              max={1}
                              step={0.02}
                              value={settings.bristleSpread ?? 0}
                              onChange={(v) => updateSettingsLive({ bristleSpread: v })}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </>
              )}

              {activeTab === 'dynamics' && (
                <>
                  <div className="p-3 rounded-xl bg-[#F3F4F6] border border-black/10 space-y-3">
                    <div className="text-[11.5px] font-semibold text-[#141418]">Pressure</div>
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
                  </div>

                  <div className="p-3 rounded-xl bg-[#F3F4F6] border border-black/10 space-y-3">
                    <div className="text-[11.5px] font-semibold text-[#141418]">Jitter</div>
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
                  </div>

                  <div className="p-3 rounded-xl bg-[#F3F4F6] border border-black/10 space-y-3">
                    <div className="text-[11.5px] font-semibold text-[#141418]">
                      Tilt, Velocity &amp; Fade
                    </div>
                    <ShaderSliderRow
                      label="Tilt → Size"
                      valueLabel={`${Math.round((shader.tiltSize ?? 0) * 100)}%`}
                      min={0}
                      max={1}
                      step={0.02}
                      value={shader.tiltSize ?? 0}
                      onChange={(v) => updateShader({ tiltSize: v })}
                    />
                    <ShaderSliderRow
                      label="Tilt → Angle"
                      valueLabel={`${Math.round((shader.tiltAngle ?? 0) * 100)}%`}
                      min={0}
                      max={1}
                      step={0.02}
                      value={shader.tiltAngle ?? 0}
                      onChange={(v) => updateShader({ tiltAngle: v })}
                    />
                    <ShaderSliderRow
                      label="Velocity → Size"
                      valueLabel={`${Math.round((shader.velocitySize ?? 0) * 100)}%`}
                      min={-1}
                      max={1}
                      step={0.02}
                      value={shader.velocitySize ?? 0}
                      onChange={(v) => updateShader({ velocitySize: v })}
                    />
                    <ShaderSliderRow
                      label="Stroke Fade Rate"
                      valueLabel={`${Math.round((shader.fadeRate ?? 0) * 100)}%`}
                      min={0}
                      max={1}
                      step={0.02}
                      value={shader.fadeRate ?? 0}
                      onChange={(v) => updateShader({ fadeRate: v })}
                    />
                  </div>
                </>
              )}
            </div>

            {/* Compact Single-Row Footer (Save Preset input opens inline on tap on mobile) */}
            <div className="px-3 sm:px-4 py-1.5 sm:py-2 pb-[max(8px,env(safe-area-inset-bottom,0px))] sm:pb-2 border-t border-black/10 bg-[#F6F7F9] space-y-1.5 shrink-0">
              {mobileSaveOpen && (
                <div className="flex md:hidden items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSavePresetAction(true);
                    }}
                    placeholder="Preset name"
                    aria-label="Brush preset name"
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-white border border-black/12 text-[12px] text-[#141418] placeholder:text-[#646472] focus:outline-none focus:border-[#E85D3F]"
                  />
                  <button
                    type="button"
                    onClick={() => handleSavePresetAction(true)}
                    className="h-8 px-2.5 rounded-lg bg-[#E85D3F] hover:bg-[#d85033] text-white text-[11.5px] font-semibold flex items-center gap-1 transition shrink-0 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileSaveOpen(false)}
                    aria-label="Cancel save"
                    className="h-8 w-8 rounded-lg bg-black/[0.06] text-[#52525E] flex items-center justify-center shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleRevertToOpened}
                    title="Revert changes back to how this brush opened"
                    className="min-h-[30px] sm:min-h-[36px] px-2 sm:px-2.5 rounded-lg sm:rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#141418] text-[11px] sm:text-[11.5px] font-medium flex items-center gap-1 transition"
                  >
                    <History className="w-3.5 h-3.5 text-[#0284C7]" />
                    <span>Revert</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetShader}
                    title="Reset shader to neutral defaults"
                    className="min-h-[30px] sm:min-h-[36px] px-2 sm:px-2.5 rounded-lg sm:rounded-xl bg-black/[0.05] hover:bg-black/[0.09] text-[#52525E] hover:text-[#141418] text-[11px] sm:text-[11.5px] font-medium flex items-center gap-1 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => abrImportRef.current?.click()}
                    title="Import local .ABR file (stays on your device)"
                    className="sm:hidden min-h-[30px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] text-[#141418] text-[11px] font-medium flex items-center gap-1 transition"
                  >
                    <Upload className="w-3 h-3" />
                    <span>.ABR</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAbr}
                    disabled={exportingAbr}
                    title="Export .ABR file"
                    className="sm:hidden min-h-[30px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] text-[#141418] text-[11px] font-medium flex items-center gap-1 transition disabled:opacity-50"
                  >
                    <Download className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  {!mobileSaveOpen && (
                    <button
                      type="button"
                      onClick={() => setMobileSaveOpen(true)}
                      className={`md:hidden min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition whitespace-nowrap ${
                        savedFlash
                          ? 'bg-[#16A34A] text-white'
                          : 'bg-[#E85D3F]/14 hover:bg-[#E85D3F]/22 text-[#E85D3F]'
                      }`}
                    >
                      {savedFlash ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
                      <span>{savedFlash ? 'Saved' : 'Save'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[30px] sm:min-h-[36px] px-3 sm:px-4 rounded-lg sm:rounded-xl bg-[#E85D3F] hover:bg-[#D64D30] text-white text-[11.5px] sm:text-[12px] font-semibold flex items-center gap-1 transition"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Done</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>

      <TipGrainCreatorModal
        open={creatorOpen}
        initialMode={creatorMode}
        initialSource={creatorSource}
        brushTool={brushTool}
        currentSettings={settings}
        activeColor={activeColor}
        onClose={() => setCreatorOpen(false)}
        onSaveTip={(tipName, dataUrl) => {
          preloadCustomBrushTip(dataUrl);
          updateShader({
            tipShape: 'custom',
            proceduralTipId: undefined,
            tipImageDataUrl: dataUrl,
            tipSourceName: tipName,
          });
          onShowToast?.(`Applied photo tip "${tipName}"`);
        }}
        onSaveGrain={(grainName, dataUrl) => {
          preloadCustomBrushTip(dataUrl);
          updateShader({
            grainTextureId: undefined,
            grainImageDataUrl: dataUrl,
            grainDepth: Math.max(shader.grainDepth, 0.3),
          });
          onShowToast?.(`Applied seamless grain "${grainName}"`);
        }}
        onShowToast={onShowToast}
      />
    </AnimatedPopoverBackdrop>
  );
};
