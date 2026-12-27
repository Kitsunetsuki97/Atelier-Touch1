import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Check, Contrast, Eraser, Eye, FlipHorizontal2, Lasso, MessageCircle, RotateCcw, Users } from 'lucide-react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import type { InAppCaptureSource } from './components/FeedbackModal';
import { AppCaptureSpotlight, captureAtelierInAppCanvas } from './utils/appScreenCapture';
import { ActionsPopover, ActionsTab } from './components/ActionsPopover';
import { AdjustmentLayerEditor } from './components/AdjustmentLayerEditor';
import type {
  AnimationOnionConfig,
  AnimationPlaybackEffect,
} from './components/AnimationAssistBar';
import { BrushLibraryPopover } from './components/BrushLibraryPopover';
import { BrushWatchPrompt } from './components/BrushWatchPrompt';
import { CanvasActionsPopover } from './components/CanvasActionsPopover';
import type { DecodedBrushPack } from './utils/brushFileCodec';
import { loadUserBrushes, saveUserBrushes } from './utils/userBrushStore';
import {
  BrushWatchStatus,
  DetectedBrushFile,
  connectDownloadedBrushesFolder,
  disconnectDownloadedBrushesFolder,
  filterNewBrushFilesFromFileList,
  getBrushWatchStatus,
  isDirectoryWatcherSupported,
  markBrushFilesHandled,
  scanDownloadedBrushesFolder,
} from './utils/brushWatchFolder';
import { CanvasSetupPopover, CanvasSetupTab } from './components/CanvasSetupPopover';
import { ColorPickerPopover } from './components/ColorPickerPopover';
import { DesktopStudioRail } from './components/DesktopStudioRail';
import { EffectsPopover } from './components/EffectsPopover';
import { EyedropperLoupe } from './components/EyedropperLoupe';
import { FingerOffsetPopover } from './components/FingerOffsetPopover';
import { getPanelMotionProps } from './components/PanelMotion';
import { FloatingLayoutEditor } from './components/FloatingLayoutEditor';
import { FloatingToolbar } from './components/FloatingToolbar';
import { LayersPanel } from './components/LayersPanel';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OpeningSplash } from './components/OpeningSplash';
import {
  ActivePointerCursor,
  PointerCursorOverlay,
  PointerCursorOverlayHandle,
} from './components/PointerCursorOverlay';
import { ProportionRulerOverlay } from './components/ProportionRulerOverlay';
import { CopyPasteMenuOverlay, QuickMenuOverlay } from './components/QuickMenuOverlay';
import { PoseSessionTimerBar } from './components/PoseSessionTimerBar';
import { ReferenceCompareWindow } from './components/ReferenceCompareWindow';
import { ReferencePopover } from './components/ReferencePopover';
import { SelectionOverlay } from './components/SelectionOverlay';
import { SingleTouchCompanion } from './components/SingleTouchCompanion';
import { StabilizerPopover } from './components/StabilizerPopover';
import { StudioRailSliders } from './components/StudioRailSliders';
import {
  PencilCaseDock,
  PencilCaseSlot,
  loadPencilCaseCollapsed,
  loadPencilCaseSlots,
  savePencilCaseCollapsed,
  savePencilCaseSlots,
} from './components/PencilCaseDock';
import { PrecisionToolsOverlay } from './components/PrecisionToolsOverlay';
import { TextStampConfig, TextToolOverlay } from './components/TextToolOverlay';
import { ToolDynamicsPopover } from './components/ToolDynamicsPopover';
import { TopFloatingMenu } from './components/TopFloatingMenu';
import type { ActiveSketchSession } from './components/SketchSparkModal';
import { SketchPromptCard } from './utils/sketchPrompts';
import { TransformOverlay, TransformSubMode } from './components/TransformOverlay';
import type {
  VideoDockLayout,
  VideoInspirationHandle,
  VideoRemoteStatus,
} from './components/VideoInspirationWindow';
import {
  PrecisionCommitPayload,
  PrecisionToolMode,
  getPrecisionToolLabel,
  renderPrecisionGeometry,
} from './utils/precisionTools';
import {
  CloudArtworkSummary,
  CloudSyncedLayerData,
  syncArtworkToCloud,
} from './utils/cloudSync';
import {
  DEFAULT_POSE_MODEL_SETTINGS,
  loadPoseImageAsDataUrl,
} from './utils/poseLibrary';
import {
  CollabChatMessage,
  CollabLiveStrokeChunk,
  CollabOp,
  CollabParticipantInfo,
  CollabRoomJoinedPayload,
  CollabSocketClient,
  CollabStrokePoint,
  generateRoomCode,
  parseRoomCodeInput,
  renderCollabOpToLayerCanvas,
} from './utils/collabClient';
import {
  TimelapseFrame,
  TimelapseRecorder,
  loadImageElement,
} from './utils/timelapseRecorder';
import { computeDockCollisionLayout } from './utils/floatingLayout';
import {
  ADJUSTMENT_TYPE_LABELS,
  AdjustmentConfig,
  AdjustmentType,
  BlendMode,
  BrushLibraryCollection,
  BrushSetCollection,
  BrushToolType,
  CanvasBgMode,
  CanvasPreset,
  CustomBrushPreset,
  DirtyRect,
  ERASER_STYLE_PRESETS,
  FingerPointerConfig,
  FloatingLayoutConfig,
  FloatingWidgetId,
  FloatingWidgetLayout,
  ResizableControlId,
  DEFAULT_BRUSH_SHADER_PARAMS,
  GalleryArtworkSummary,
  HistoryEntry,
  InterfacePrefs,
  LayerGroupMeta,
  LayerMeta,
  MAX_TOTAL_LAYERS,
  OnlinePoseItem,
  PaperTextureMode,
  PerspectiveGuideState,
  PoseModelSettings,
  ReferenceImageState,
  ReferenceMode,
  ReferenceTracePlacement,
  RulerConfig,
  SPenButtonAction,
  SelectionRegion,
  SelectionToolMode,
  SymmetryMode,
  TOOL_DESCRIPTIONS,
  ToolSettings,
  ToolType,
  VectorInkStroke,
  ViewportTransform,
  WorkspaceLayoutMode,
  countRasterLayers,
  createDefaultAdjustment,
  getMaxRasterLayers,
} from './types/studio';
import {
  ActiveStrokeSession,
  BlendSession,
  PredictedCanvasPoint,
  CanvasPigmentSample,
  VectorToolType,
  applyBlendSegment,
  applyWatercolorDiffusion,
  consumeStrokeFrameDirtyRect,
  createBlendSession,
  createStrokeSession,
  finishStrokeTaper,
  floodFillLayer,
  getBlendDirtyRect,
  getStrokeDirtyRect,
  getSymmetryPoints,
  preloadCustomBrushTip,
  renderArcShape,
  renderCircleShape,
  renderLineShape,
  renderOvalShape,
  renderPolygonShape,
  renderPredictedStrokeTip,
  renderStrokeSegment,
  renderVectorStrokeOp,
  repositionStrokeSession,
  reseedBlendCarry,
  stampInitialPoint,
} from './utils/brushEngine';
import { WatercolorFluidSim } from './utils/watercolorSim';
import {
  applyDisplayMetricsCssVars,
  buildAdaptiveFloatingLayout,
  resolveAdaptiveWorkspaceProfile,
} from './utils/adaptiveLayout';
import {
  applySparseTilePatch,
  captureSparseTilePatch,
  captureSparseTilePatchFromMask,
  captureSparseTilePatchFromSnapshots,
  captureTouchedTilesBefore,
  estimateSparseTilePatchBytes,
} from './utils/tiledHistory';
import {
  ArtistMode,
  ARTIST_MODE_PROFILES,
  buildCleanModeProfile,
  isToolAllowedInMode,
  loadArtistMode,
  loadCleanMode,
  normalizeDockSlotsForMode,
  normalizeToolForMode,
  saveArtistMode,
  saveCleanMode,
} from './utils/artistModes';
import { WebGLTiledRenderer, canUseWebGLFastCompositor } from './utils/webglTiledRenderer';
import {
  CanvasPixelEffect,
  applyPixelEffectToCanvas,
  renderPixelEffectPreview,
} from './utils/canvasEffects';
import { clamp, hexToRgb, rgbToHex } from './utils/color';
import { ColorDescription, describeColor } from './utils/colorNames';
import {
  StudioAudioCue,
  getLastExplicitSpeakTimestamp,
  playStudioCue,
  speakAccessibilityText,
  stopAccessibilitySpeech,
} from './utils/feedbackAudio';
import {
  exportNativePng,
  initNativeAndroidChrome,
  isCapacitorNative,
  registerAndroidBackButton,
  registerAppResumeListener,
} from './utils/nativeAndroid';
import {
  AppUpdateInfo,
  checkForAppUpdate,
  dismissUpdateKey,
  getDismissedUpdateKey,
} from './utils/appUpdater';
import {
  drawPaperTextureOverlay,
  drawWatercolorPaperTopPass,
  setGlobalCanvasPaperState,
} from './utils/paperTexture';
import { preloadConfiguredPaperHeightmaps } from './assets/textures/paperManifest';
import { preloadConfiguredBrushTips } from './assets/textures/brushTipManifest';
import { compositePhase2LayerStack, hasPhase2StackFeatures } from './utils/layerCompositor';
import { runGpuAdjustmentShader } from './utils/gpuAdjustmentShader';
import {
  LayerTransformRecord,
  renderMatrixTransformedSource,
} from './utils/nonDestructiveTransform';
import {
  LayerBounds,
  TransformQuad,
  findLayerContentBounds,
  lockPerspectiveStrokeAxis,
} from './utils/perspectiveTransform';
import { applySelectionClip } from './utils/selectionMask';
import {
  evaluateSPenPressureCurve,
  isSPenBarrelButtonDown,
  normalizeSPenHardwarePressure,
  triggerSPenHaptic,
} from './utils/sPenUtils';
import {
  Point2D,
  RecognizedShape,
  recognizeDrawnShape,
  transformSnappedShape,
} from './utils/shapeRecognizer';
import {
  DEFAULT_TOOL_SETTINGS,
  IncrementalSaveCache,
  blobToDataUrl,
  createDefaultToolSettings,
  deleteProjectFromIndexedDB,
  drawBlobToCanvas,
  duplicateProjectInIndexedDB,
  emptyTrashInIndexedDB,
  getActiveArtworkId,
  hydrateBrushLibrariesFromIDB,
  listGalleryArtworks,
  loadActiveBrushLibraryId,
  loadBrushLibraries,
  loadDockToolSlots,
  loadFingerPointer,
  loadFloatingLayout,
  loadInterfacePrefs,
  loadProjectFromIndexedDB,
  loadRecentColors,
  loadSavedSwatches,
  loadToolSettings,
  loadVariantSizes,
  renameProjectInIndexedDB,
  restoreProjectFromTrashInIndexedDB,
  saveActiveBrushLibraryId,
  saveBrushLibraries,
  saveCustomSwatches,
  saveDockToolSlots,
  saveFingerPointer,
  saveFloatingLayout,
  saveInterfacePrefs,
  saveProjectToIndexedDB,
  saveRecentColors,
  saveToolSettings,
  saveVariantSizes,
  setActiveArtworkId,
  trashProjectInIndexedDB,
} from './utils/storage';
import { geometricDefaultSize, getVariantSizeRange } from './utils/brushes';
import {
  canvasToClientPoint,
  clampViewportToStage,
  clientToCanvasPoint,
  normalizeAngleRad,
  screenDeltaToCanvasDelta,
  transformViewportAroundFocal,
  viewportToCssTransform,
} from './utils/viewport';
import {
  eraseIntersectingVectorStrokes,
  expandSymmetryVectorStrokes,
  exportVectorLayersToSvg,
  recolorVectorStrokes,
  renderVectorInkStroke,
  renderVectorLayerToCanvas,
  rescaleVectorStrokeCoordinates,
  scaleVectorStrokeWidths,
  simplifyVectorPoints,
} from './utils/vectorInkEngine';
import type { PsdExportLayerInput } from './utils/psdCodec';
import {
  FolderSyncStatus,
  ProjectPackageExportInput,
  exportOpenProjectPackageZip,
  importOpenProjectPackageZip,
  isFolderSyncSupported,
  loadSavedSyncDirectoryHandle,
  pickLocalSyncDirectory,
  saveSyncDirectoryHandle,
  syncOpenProjectToDirectory,
} from './utils/projectPackage';

const VideoInspirationWindow = React.lazy(() =>
  import('./components/VideoInspirationWindow').then((m) => ({
    default: m.VideoInspirationWindow,
  }))
);
const AnimationAssistBar = React.lazy(() =>
  import('./components/AnimationAssistBar').then((m) => ({
    default: m.AnimationAssistBar,
  }))
);
const PageAssistBar = React.lazy(() =>
  import('./components/PageAssistBar').then((m) => ({ default: m.PageAssistBar }))
);
const GalleryModal = React.lazy(() =>
  import('./components/GalleryModal').then((m) => ({ default: m.GalleryModal }))
);
const HelpGuideModal = React.lazy(() =>
  import('./components/HelpGuideModal').then((m) => ({ default: m.HelpGuideModal }))
);
const BrushStudioModal = React.lazy(() =>
  import('./components/BrushStudioModal').then((m) => ({ default: m.BrushStudioModal }))
);
const OnlineBrushBrowserModal = React.lazy(() =>
  import('./components/OnlineBrushBrowserModal').then((m) => ({
    default: m.OnlineBrushBrowserModal,
  }))
);
const OnlinePoseBrowserModal = React.lazy(() =>
  import('./components/OnlinePoseBrowserModal').then((m) => ({
    default: m.OnlinePoseBrowserModal,
  }))
);
const LiquifyOverlay = React.lazy(() =>
  import('./components/LiquifyOverlay').then((m) => ({ default: m.LiquifyOverlay }))
);
const ExportModal = React.lazy(() =>
  import('./components/ExportModal').then((m) => ({ default: m.ExportModal }))
);
const TimelapseModal = React.lazy(() =>
  import('./components/TimelapseModal').then((m) => ({ default: m.TimelapseModal }))
);
const SketchSparkModal = React.lazy(() =>
  import('./components/SketchSparkModal').then((m) => ({ default: m.SketchSparkModal }))
);
const SketchTimerPill = React.lazy(() =>
  import('./components/SketchSparkModal').then((m) => ({ default: m.SketchTimerPill }))
);
const CloudSyncModal = React.lazy(() =>
  import('./components/CloudSyncModal').then((m) => ({ default: m.CloudSyncModal }))
);
const CollabPopover = React.lazy(() =>
  import('./components/CollabPopover').then((m) => ({ default: m.CollabPopover }))
);
const TipGrainCreatorModal = React.lazy(() =>
  import('./components/TipGrainCreatorModal').then((m) => ({
    default: m.TipGrainCreatorModal,
  }))
);
const FeedbackModal = React.lazy(() =>
  import('./components/FeedbackModal').then((m) => ({
    default: m.FeedbackModal,
  }))
);

const MAX_HISTORY = 40;
const MIN_HISTORY_STEPS = 4;
const MAX_HISTORY_BYTES = 160 * 1024 * 1024; // 160 MB RAM ceiling across undo/redo stacks
const AUTOSAVE_DEBOUNCE_MS = 2200;
const MAX_QUICKSHAPE_POINTS = 450;
const MIN_SCALE = 0.08;
const MAX_SCALE = 4;

// Hold-to-shape timers: 1.2s -> Line, 2.2s -> Circle
const HOLD_RING_DELAY_MS = 260;
const HOLD_LINE_MS = 1200;
const HOLD_CIRCLE_MS = 2200;
const HOLD_MOVE_TOLERANCE_PX = 14;
const QUICKSHAPE_PAUSE_MS = 380;
const QUICKSHAPE_STILL_RADIUS_PX = 4.5;
const QUICKSHAPE_STORAGE_KEY = 'atelier-touch-quickshape';
const EMPTY_WET_SAMPLE: { hex: string | null; wetness: number } = { hex: null, wetness: 0 };

const DEFAULT_PERSPECTIVE: PerspectiveGuideState = {
  mode: 'off',
  snapAssist: false,
  editingPoints: false,
  horizonY: 0.48,
  vp1: { x: 0.5, y: 0.48 },
  vp2: { x: 0.88, y: 0.48 },
  vp3: { x: 0.5, y: 0.96 },
};

interface HoldHudState {
  screenX: number;
  screenY: number;
  phase: 'charging-line' | 'line-ready' | 'circle-ready' | 'drawing-line' | 'drawing-circle';
  progress: number;
  elapsedSec: number;
  metricLabel?: string;
}

interface EyedropperLoupeState {
  screenX: number;
  screenY: number;
  sampledHex: string;
}

interface PointerTrack {
  x: number;
  y: number;
  startX: number;
  startY: number;
  pointerType: string;
  downTime: number;
}

interface TransformState {
  layerId: string;
  bounds: LayerBounds;
  initialQuad: TransformQuad;
  quad: TransformQuad;
  mode: TransformSubMode;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function estimateHistoryEntryBytes(entry: HistoryEntry): number {
  switch (entry.type) {
    case 'tile-patch':
      return estimateSparseTilePatchBytes(entry.patch);
    case 'group-mask-patch':
      return estimateSparseTilePatchBytes(entry.patch);
    case 'patch':
      return entry.before.data.byteLength + entry.after.data.byteLength;
    case 'multi-patch':
      return entry.patches.reduce(
        (sum, p) => sum + p.before.data.byteLength + p.after.data.byteLength,
        0
      );
    case 'layer-add':
      return entry.imageData ? entry.imageData.data.byteLength : 1024;
    case 'layer-delete':
      return entry.imageData.data.byteLength;
    case 'layer-merge':
      return (
        entry.upperData.data.byteLength +
        entry.lowerBefore.data.byteLength +
        entry.lowerAfter.data.byteLength
      );
    case 'layers-merge':
      return (
        entry.targetBefore.data.byteLength +
        entry.targetAfter.data.byteLength +
        entry.removedLayers.reduce((sum, r) => sum + r.data.data.byteLength, 0)
      );
    case 'vector-strokes': {
      const beforePts = entry.before.reduce((acc, s) => acc + s.points.length, 0);
      const afterPts = entry.after.reduce((acc, s) => acc + s.points.length, 0);
      return (entry.before.length + entry.after.length) * 256 + (beforePts + afterPts) * 48;
    }
    default:
      return 256;
  }
}

function getHistoryAffectedLayerIds(entry: HistoryEntry): string[] {
  switch (entry.type) {
    case 'tile-patch':
      return [entry.patch.layerId];
    case 'patch':
      return [entry.layerId];
    case 'multi-patch':
      return entry.patches.map((p) => p.layerId);
    case 'layer-add':
      return [entry.layer.id];
    case 'layer-delete':
      return [entry.layer.id];
    case 'layer-merge':
      return [entry.lowerLayerId, entry.upperLayer.id];
    case 'layers-merge':
      return [entry.targetLayerId, ...entry.removedLayers.map((r) => r.layer.id)];
    case 'layer-adjustment':
      return [entry.layerId];
    case 'vector-strokes':
      return [entry.layerId];
    default:
      return [];
  }
}

function getHistoryDirtyRect(entry: HistoryEntry): DirtyRect | DirtyRect[] | undefined {
  if (entry.type === 'tile-patch') {
    return entry.patch.tiles.length > 0
      ? entry.patch.tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }))
      : entry.patch.bounds;
  }
  if (entry.type === 'patch') return entry.rect;
  return undefined;
}

function isBrushTool(tool: ToolType): tool is BrushToolType {
  return tool !== 'blend' && tool !== 'eraser' && tool !== 'fill';
}

function isPointInsideCanvas(x: number, y: number, width: number, height: number): boolean {
  return x >= 0 && x <= width && y >= 0 && y <= height;
}

function clipSegmentToCanvas(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  height: number
): { ax: number; ay: number; bx: number; by: number; t0: number; t1: number } | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;

  const edges: [number, number][] = [
    [-dx, x0],
    [dx, width - x0],
    [-dy, y0],
    [dy, height - y0],
  ];

  for (let i = 0; i < 4; i++) {
    const p = edges[i][0];
    const q = edges[i][1];
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }

  return {
    ax: x0 + t0 * dx,
    ay: y0 + t0 * dy,
    bx: x0 + t1 * dx,
    by: y0 + t1 * dy,
    t0,
    t1,
  };
}

export default function App({ skipOpeningSplash = false }: { skipOpeningSplash?: boolean } = {}) {
  // High-resolution pixel canvas (2400×3200 portrait HD or 3200×2400 landscape HD)
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>(() => {
    if (typeof window !== 'undefined' && window.innerWidth > window.innerHeight * 1.15) {
      return { width: 3200, height: 2400 };
    }
    return { width: 2400, height: 3200 };
  });
  const [background, setBackground] = useState<CanvasBgMode>('#FFFFFF');
  const [paperTexture, setPaperTexture] = useState<PaperTextureMode>('smooth');
  const [paperTextureStrength, setPaperTextureStrength] = useState<number>(0.75);
  const [paperReliefEnabled, setPaperReliefEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('atelierPaperReliefEnabled');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [paperReliefIntensity, setPaperReliefIntensity] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('atelierPaperReliefIntensity'));
      return Number.isFinite(saved) && saved >= 0 && saved <= 0.75 ? saved : 0.36;
    } catch {
      return 0.36;
    }
  });
  const [paperReliefOnExport, setPaperReliefOnExport] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('atelierPaperReliefOnExport');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [useCanvasPaperAsBrushGrain, setUseCanvasPaperAsBrushGrain] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('atelierUseCanvasPaperGrain');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [mirrorView, setMirrorView] = useState<boolean>(false);

  // Layers metadata (bottom-to-top)
  const [layers, setLayers] = useState<LayerMeta[]>(() => [
    {
      id: 'layer-base',
      name: 'Layer 1',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
    },
  ]);
  const [activeLayerId, setActiveLayerId] = useState<string>('layer-base');
  const [soloLayerState, setSoloLayerState] = useState<{
    layerId: string;
    prevVisibility: Record<string, boolean>;
  } | null>(null);
  const soloLayerStateRef = useRef<{
    layerId: string;
    prevVisibility: Record<string, boolean>;
  } | null>(null);
  soloLayerStateRef.current = soloLayerState;
  const [thumbnailVersion, setRawThumbnailVersion] = useState<number>(0);
  const layersOpenRef = useRef<boolean>(false);
  const layersThumbDirtyRef = useRef<boolean>(false);
  const setThumbnailVersion = useCallback((updater: React.SetStateAction<number>) => {
    if (
      layersOpenRef.current ||
      pageAssistEnabledRef.current ||
      animationAssistEnabledRef.current
    ) {
      layersThumbDirtyRef.current = false;
      setRawThumbnailVersion(updater);
    } else {
      layersThumbDirtyRef.current = true;
    }
  }, []);

  // Artist complexity mode (Beginner, Casual, Pro, Advanced) + simple Clean Mode overlay
  const [artistMode, setArtistMode] = useState<ArtistMode>(() => loadArtistMode());
  const [cleanMode, setCleanMode] = useState<boolean>(() => loadCleanMode());
  const artistModeProfile = cleanMode
    ? buildCleanModeProfile(ARTIST_MODE_PROFILES[artistMode])
    : ARTIST_MODE_PROFILES[artistMode];
  const artistModeProfileRef = useRef(artistModeProfile);
  artistModeProfileRef.current = artistModeProfile;

  // Tools, 5-slot bottom dock memory, colors, swatches, guides & Finger Offset Pointer
  const [dockSlots, setDockSlots] = useState<ToolType[]>(() =>
    normalizeDockSlotsForMode(loadDockToolSlots(), artistMode)
  );
  const dockSlotsRef = useRef<ToolType[]>(dockSlots);
  dockSlotsRef.current = dockSlots;
  const [activeSlotIndex, setActiveSlotIndex] = useState<number>(0);
  const activeSlotIndexRef = useRef<number>(activeSlotIndex);
  activeSlotIndexRef.current = activeSlotIndex;
  const prevAltBrushSizeRef = useRef<Record<string, number>>({});

  const [activeTool, setActiveTool] = useState<ToolType>(() =>
    normalizeToolForMode(dockSlots[0] ?? 'brush', artistMode)
  );
  const [activeBrush, setActiveBrush] = useState<BrushToolType>(() => {
    const initial = dockSlots.find((t) => t !== 'blend' && t !== 'eraser' && t !== 'fill');
    return initial && isToolAllowedInMode(initial, artistMode)
      ? (initial as BrushToolType)
      : 'brush';
  });
  const [toolSettings, setToolSettings] = useState<Record<ToolType, ToolSettings>>(() =>
    loadToolSettings()
  );
  const [brushLibraries, setBrushLibraries] = useState<BrushLibraryCollection[]>(() =>
    loadBrushLibraries()
  );
  const brushLibrariesRef = useRef<BrushLibraryCollection[]>(brushLibraries);
  brushLibrariesRef.current = brushLibraries;
  const [activeLibraryId, setActiveLibraryId] = useState<string>(() =>
    loadActiveBrushLibraryId(loadBrushLibraries())
  );
  const [activeCustomBrushId, setActiveCustomBrushId] = useState<string | null>(null);
  const activeCustomBrushIdRef = useRef<string | null>(activeCustomBrushId);
  activeCustomBrushIdRef.current = activeCustomBrushId;
  const [activeVariantKey, setActiveVariantKey] = useState<string | null>(null);
  const activeVariantKeyRef = useRef<string | null>(activeVariantKey);
  activeVariantKeyRef.current = activeVariantKey;
  const variantSizesRef = useRef<Record<string, number>>(loadVariantSizes());

  const activeBrushLibrary =
    brushLibraries.find((l) => l.id === activeLibraryId) ?? brushLibraries[0];
  const activeCustomBrush: CustomBrushPreset | null =
    activeCustomBrushId &&
    activeBrushLibrary?.customBrushes[activeCustomBrushId]?.baseTool === activeTool
      ? activeBrushLibrary.customBrushes[activeCustomBrushId]
      : null;
  const effectiveToolSettings: Record<ToolType, ToolSettings> = activeCustomBrush
    ? { ...toolSettings, [activeCustomBrush.baseTool]: activeCustomBrush.settings }
    : toolSettings;
  const [color, setColor] = useState<string>('#141418');
  const [previousColor, setPreviousColor] = useState<string>('#E85D3F');
  const previousColorRef = useRef<string>(previousColor);
  previousColorRef.current = previousColor;
  const [recentColors, setRecentColors] = useState<string[]>(() => loadRecentColors());
  const [swatches, setSwatches] = useState<string[]>(() => loadSavedSwatches());
  const [symmetry, setSymmetry] = useState<SymmetryMode>('off');
  const [perspective, setPerspective] = useState<PerspectiveGuideState>(DEFAULT_PERSPECTIVE);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [fingerPointer, setFingerPointer] = useState<FingerPointerConfig>(() =>
    loadFingerPointer()
  );
  const [quickShapeEnabled, setQuickShapeEnabled] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(QUICKSHAPE_STORAGE_KEY);
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });

  // Reference Picture & Proportion Ruler state
  const [reference, setReference] = useState<ReferenceImageState | null>(null);
  const referenceRef = useRef<ReferenceImageState | null>(null);
  referenceRef.current = reference;
  const referenceImgElRef = useRef<HTMLImageElement | null>(null);

  const [ruler, setRuler] = useState<RulerConfig>(() => ({
    showEdgeRulers: false,
    showProportionBar: false,
    unit: 'heads',
    divisions: 4,
    showGoldenRatio: true,
    snapToRuler: false,
    headsPerCanvas: 8,
    x1: 480,
    y1: 1600,
    x2: 1920,
    y2: 1600,
  }));
  const rulerRef = useRef<RulerConfig>(ruler);
  rulerRef.current = ruler;
  const rulerStrokeAxisRef = useRef<{ ox: number; oy: number; ux: number; uy: number } | null>(null);

  // Reference Trace Canvas drag/pinch ref
  const refEditPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const refEditStartRef = useRef<{
    x: number;
    y: number;
    scale: number;
    rotation: number;
    midX: number;
    midY: number;
    dist: number;
    angle: number;
  } | null>(null);

  // Active Scale / Perspective Transform state
  const [transformState, setTransformState] = useState<TransformState | null>(null);
  const transformStateRef = useRef<TransformState | null>(null);
  transformStateRef.current = transformState;
  const transformReturnLayerIdRef = useRef<string | null>(null);

  // Procreate Interface: Gallery, Actions, Selection, QuickMenu, Copy/Paste & Prefs
  const [artworkId, setArtworkId] = useState<string>(() => getActiveArtworkId());
  const artworkIdRef = useRef<string>(artworkId);
  artworkIdRef.current = artworkId;
  const [artworkTitle, setArtworkTitle] = useState<string>('Untitled Artwork');
  const artworkTitleRef = useRef<string>(artworkTitle);
  artworkTitleRef.current = artworkTitle;
  const [galleryOpen, setGalleryOpen] = useState<boolean>(false);
  const [galleryInitialNewPresets, setGalleryInitialNewPresets] = useState<boolean>(false);
  const [galleryArtworks, setGalleryArtworks] = useState<GalleryArtworkSummary[]>([]);
  const [showOpeningSplash, setShowOpeningSplash] = useState<boolean>(() => !skipOpeningSplash);
  const awaitingFirstCanvasSelectionRef = useRef<boolean>(false);

  const [interfacePrefs, setInterfacePrefs] = useState<InterfacePrefs>(() => loadInterfacePrefs());
  const interfacePrefsRef = useRef<InterfacePrefs>(interfacePrefs);
  interfacePrefsRef.current = interfacePrefs;

  const [actionsOpen, setActionsOpen] = useState<boolean>(false);
  const [actionsInitialTab, setActionsInitialTab] = useState<ActionsTab>('layout');
  const [canvasSetupOpen, setCanvasSetupOpen] = useState<boolean>(false);
  const [canvasSetupInitialTab, setCanvasSetupInitialTab] = useState<CanvasSetupTab>('paper');
  const [topBarCollapsed, setTopBarCollapsed] = useState<boolean>(false);
  const [helpGuideOpen, setHelpGuideOpen] = useState<boolean>(false);
  const [feedbackOpen, setFeedbackOpen] = useState<boolean>(false);
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState<boolean>(false);
  const [updateChecking, setUpdateChecking] = useState<boolean>(false);
  const [updateStatusMessage, setUpdateStatusMessage] = useState<string>('');
  const [topMenuOpen, setTopMenuOpen] = useState<boolean>(false);
  const [quickMenu, setQuickMenu] = useState<{ open: boolean; anchor: { x: number; y: number } | null }>({
    open: false,
    anchor: null,
  });
  const [copyPasteOpen, setCopyPasteOpen] = useState<boolean>(false);

  // Procreate Pocket Page Assist (multi-page sketchbook / comic / storyboard mode)
  const [pageAssistEnabled, setPageAssistEnabled] = useState<boolean>(false);
  const pageAssistEnabledRef = useRef<boolean>(false);
  pageAssistEnabledRef.current = pageAssistEnabled;
  const [pageAssistBgPinned, setPageAssistBgPinned] = useState<boolean>(false);
  const pageAssistBgPinnedRef = useRef<boolean>(false);
  pageAssistBgPinnedRef.current = pageAssistBgPinned;
  const [pageAssistFgPinned, setPageAssistFgPinned] = useState<boolean>(false);
  const pageAssistFgPinnedRef = useRef<boolean>(false);
  pageAssistFgPinnedRef.current = pageAssistFgPinned;
  const [pageAssistOnionSkin, setPageAssistOnionSkin] = useState<boolean>(false);
  const pageAssistOnionSkinRef = useRef<boolean>(false);
  pageAssistOnionSkinRef.current = pageAssistOnionSkin;
  const pageAssistSavedVisRef = useRef<Map<string, boolean>>(new Map());

  const [selectionToolActive, setSelectionToolActive] = useState<boolean>(false);
  const [selectionMode, setSelectionMode] = useState<SelectionToolMode>('freehand');
  const [selectionRegion, setSelectionRegion] = useState<SelectionRegion | null>(null);
  const selectionRegionRef = useRef<SelectionRegion | null>(selectionRegion);
  selectionRegionRef.current = selectionRegion;

  const clipboardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hasClipboard, setHasClipboard] = useState<boolean>(false);

  // Eyedropper & Live Finger Offset Cursor HUD (isolated ref avoids 120Hz App re-renders)
  const [eyedropperMode, setEyedropperMode] = useState<boolean>(false);
  const [eyedropperLoupe, setEyedropperLoupe] = useState<EyedropperLoupeState | null>(null);
  const eyedropperCleanupRef = useRef<(() => void) | null>(null);
  const cursorOverlayRef = useRef<PointerCursorOverlayHandle | null>(null);
  const [rulerLiveTip, setRulerLiveTip] = useState<{ x: number; y: number } | null>(null);
  const rulerTipPendingRef = useRef<{ x: number; y: number } | null | undefined>(undefined);
  const rulerTipRafRef = useRef<number | null>(null);

  // UI chrome state
  const [panelsHidden, setPanelsHidden] = useState<boolean>(false);
  const [floatingControlsHidden, setFloatingControlsHidden] = useState<boolean>(false);
  const [floatingLayout, setFloatingLayout] = useState<FloatingLayoutConfig>(() =>
    loadFloatingLayout()
  );
  const [layoutEditMode, setLayoutEditMode] = useState<boolean>(false);
  const [selectedLayoutWidget, setSelectedLayoutWidget] = useState<FloatingWidgetId>('layers');
  const [snapDockEnabled, setSnapDockEnabled] = useState<boolean>(false);
  const [brushLibraryOpen, setBrushLibraryOpen] = useState<boolean>(false);
  const [pencilCaseSlots, setPencilCaseSlots] = useState<PencilCaseSlot[]>(() =>
    loadPencilCaseSlots()
  );
  const pencilCaseSlotsRef = useRef<PencilCaseSlot[]>(pencilCaseSlots);
  pencilCaseSlotsRef.current = pencilCaseSlots;
  const [activePencilSlotIndex, setActivePencilSlotIndex] = useState<number>(0);
  const activePencilSlotIndexRef = useRef<number>(activePencilSlotIndex);
  activePencilSlotIndexRef.current = activePencilSlotIndex;
  const [previousPencilSlotIndex, setPreviousPencilSlotIndex] = useState<number>(1);
  const [pencilCaseCollapsed, setPencilCaseCollapsed] = useState<boolean>(() =>
    loadPencilCaseCollapsed()
  );
  const [pencilCaseSwapSlotIndex, setPencilCaseSwapSlotIndex] = useState<number | null>(null);
  const pencilCaseSwapSlotIndexRef = useRef<number | null>(pencilCaseSwapSlotIndex);
  pencilCaseSwapSlotIndexRef.current = pencilCaseSwapSlotIndex;
  const [onlineBrushesOpen, setOnlineBrushesOpen] = useState<boolean>(false);
  const [onlineBrushesInitialTab, setOnlineBrushesInitialTab] = useState<
    'library' | 'cc0' | 'import' | 'folder'
  >('library');
  const [brushWatchStatus, setBrushWatchStatus] = useState<BrushWatchStatus>(() => ({
    supported: isDirectoryWatcherSupported(),
    connected: false,
    folderName: null,
    needsPermission: false,
    nativeAuto: false,
    lastScannedAt: null,
  }));
  const [detectedBrushFiles, setDetectedBrushFiles] = useState<DetectedBrushFile[]>([]);
  const [importingDetectedBrushes, setImportingDetectedBrushes] = useState<boolean>(false);
  const [brushStudioOpen, setBrushStudioOpen] = useState<boolean>(false);
  const [photoTipCreatorOpen, setPhotoTipCreatorOpen] = useState<boolean>(false);
  const [layersOpen, setLayersOpen] = useState<boolean>(false);
  layersOpenRef.current = layersOpen;
  const [pendingEraseLayerConfirm, setPendingEraseLayerConfirm] = useState<{
    layerId: string;
    layerName: string;
  } | null>(null);
  const [colorOpen, setColorOpen] = useState<boolean>(false);
  const [dynamicsOpen, setDynamicsOpen] = useState<boolean>(false);
  const [stabilizerOpen, setStabilizerOpen] = useState<boolean>(false);
  const [effectsOpen, setEffectsOpen] = useState<boolean>(false);
  const [referenceOpen, setReferenceOpen] = useState<boolean>(false);
  const [poseBrowserOpen, setPoseBrowserOpen] = useState<boolean>(false);
  const [poseModelSettings, setPoseModelSettings] = useState<PoseModelSettings>(
    DEFAULT_POSE_MODEL_SETTINGS
  );
  const [poseSession, setPoseSession] = useState<{
    queue: OnlinePoseItem[];
    index: number;
    mode: ReferenceMode;
    placement: ReferenceTracePlacement;
    grayscale: boolean;
    flipX: boolean;
    totalSeconds: number;
    remainingSeconds: number;
    paused: boolean;
    loadingNext: boolean;
  } | null>(null);
  const [offsetOpen, setOffsetOpen] = useState<boolean>(false);
  const [assistOpen, setAssistOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [videosOpen, setVideosOpen] = useState<boolean>(false);
  const videosOpenRef = useRef<boolean>(false);
  videosOpenRef.current = videosOpen;

  // Cloud Sync (Firebase Auth & Firestore)
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudAuthReady, setCloudAuthReady] = useState<boolean>(false);
  const [cloudSyncOpen, setCloudSyncOpen] = useState<boolean>(false);

  // Real-time 2-Person Collaborative Canvas & Messaging
  const [collabOpen, setCollabOpen] = useState<boolean>(false);
  const collabOpenRef = useRef<boolean>(false);
  collabOpenRef.current = collabOpen;
  const [collabStatus, setCollabStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [collabRoomCode, setCollabRoomCode] = useState<string | null>(null);
  const collabRoomCodeRef = useRef<string | null>(null);
  collabRoomCodeRef.current = collabRoomCode;
  const [collabSelfId] = useState<string>(() => createId('artist'));
  const collabSelfIdRef = useRef<string>(collabSelfId);
  const [collabDisplayName, setCollabDisplayName] = useState<string>(() => {
    try {
      return localStorage.getItem('atelier_collab_name') || 'Artist';
    } catch {
      return 'Artist';
    }
  });
  const collabDisplayNameRef = useRef<string>(collabDisplayName);
  collabDisplayNameRef.current = collabDisplayName;
  const [collabParticipants, setCollabParticipants] = useState<CollabParticipantInfo[]>([]);
  const [collabPartnerCursor, setCollabPartnerCursor] = useState<{
    name: string;
    color: string;
    x: number;
    y: number;
    drawing: boolean;
  } | null>(null);
  const [collabMessages, setCollabMessages] = useState<CollabChatMessage[]>([]);
  const [collabUnreadCount, setCollabUnreadCount] = useState<number>(0);
  const [collabError, setCollabError] = useState<string | null>(null);
  const collabClientRef = useRef<CollabSocketClient | null>(null);
  const collabLayerIdRef = useRef<string | null>(null);
  const collabBaseSnapshotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const collabOpsRef = useRef<CollabOp[]>([]);
  const collabAppliedOpIdsRef = useRef<Set<string>>(new Set());
  const collabSeenMsgIdsRef = useRef<Set<string>>(new Set());
  const collabHistoryOpsRef = useRef<WeakMap<object, CollabOp>>(new WeakMap());
  const collabStrokeIdRef = useRef<string | null>(null);
  const collabLastLiveIdxRef = useRef<number>(0);
  const collabLastLiveSentMsRef = useRef<number>(0);
  const collabLastCursorSentMsRef = useRef<number>(0);
  const collabAutoJoinedRef = useRef<boolean>(false);
  const collabPartnerLiveRef = useRef<boolean>(false);
  const collabPartnerLiveLastPtRef = useRef<{ strokeId: string; x: number; y: number } | null>(null);

  // Time-Lapse Replay Recording & Export
  const [timelapseOpen, setTimelapseOpen] = useState<boolean>(false);
  const timelapseOpenRef = useRef<boolean>(false);
  timelapseOpenRef.current = timelapseOpen;
  const timelapseTimerRef = useRef<number | null>(null);
  const [timelapseRecording, setTimelapseRecording] = useState<boolean>(true);
  const timelapseRecordingRef = useRef<boolean>(true);
  timelapseRecordingRef.current = timelapseRecording;
  const timelapseRecorderRef = useRef<TimelapseRecorder>(new TimelapseRecorder());
  const [timelapseFrames, setTimelapseFrames] = useState<TimelapseFrame[]>([]);
  const captureTimelapseRef = useRef<((force?: boolean) => void) | null>(null);

  // Interactive Text Tool
  const [textToolOpen, setTextToolOpen] = useState<boolean>(false);

  // Photoshop-Style Precision Vector / Shape / Curve / Gradient Tools
  const [precisionToolsOpen, setPrecisionToolsOpen] = useState<boolean>(false);
  const [precisionInitialMode, setPrecisionInitialMode] = useState<PrecisionToolMode>('line');

  // Sketch Spark Art Prompts, Mood Palettes & Optional Warm-Up Timer
  const [sketchSparkOpen, setSketchSparkOpen] = useState<boolean>(false);
  const [activeSketchSession, setActiveSketchSession] = useState<ActiveSketchSession | null>(null);

  // Interactive Liquify Warp Studio (Push, Twirl, Pinch, Expand, Restore)
  const [liquifyOpen, setLiquifyOpen] = useState<boolean>(false);

  // Animation Assist Timeline & Multi-Frame Onion Skinning
  const [animationAssistEnabled, setAnimationAssistEnabled] = useState<boolean>(false);
  const animationAssistEnabledRef = useRef<boolean>(false);
  animationAssistEnabledRef.current = animationAssistEnabled;

  useEffect(() => {
    if (
      (layersOpen || pageAssistEnabled || animationAssistEnabled) &&
      layersThumbDirtyRef.current
    ) {
      layersThumbDirtyRef.current = false;
      setRawThumbnailVersion((v) => v + 1);
    }
  }, [layersOpen, pageAssistEnabled, animationAssistEnabled]);
  const [animationBgPinned, setAnimationBgPinned] = useState<boolean>(false);
  const animationBgPinnedRef = useRef<boolean>(false);
  animationBgPinnedRef.current = animationBgPinned;
  const [animationPlaybackEffect, setAnimationPlaybackEffect] =
    useState<AnimationPlaybackEffect | null>(null);
  const [animationOnion, setAnimationOnion] = useState<AnimationOnionConfig>({
    enabled: true,
    frameCount: 2,
    opacity: 0.34,
    colorTint: true,
  });
  const animationOnionRef = useRef<AnimationOnionConfig>(animationOnion);
  animationOnionRef.current = animationOnion;
  const animationSavedVisRef = useRef<Map<string, boolean>>(new Map());
  const onionScratchRef = useRef<HTMLCanvasElement | null>(null);
  const videoPlayerRef = useRef<VideoInspirationHandle | null>(null);
  const [videoStatus, setVideoStatus] = useState<VideoRemoteStatus>({
    isPlaying: false,
    currentTimeSec: 0,
    title: '',
    bookmarkCount: 0,
  });
  const [videoDockLayout, setVideoDockLayout] = useState<VideoDockLayout>({
    mode: 'float',
    width: 292,
    active: false,
  });
  const lastStageSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const adaptiveProfile = useMemo(
    () =>
      resolveAdaptiveWorkspaceProfile(
        viewportDims.w,
        viewportDims.h,
        interfacePrefs.workspaceLayoutMode ?? 'auto',
        interfacePrefs.desktopStudioRail ?? true,
        {
          autoDeviceScale: interfacePrefs.autoDeviceScale ?? true,
          overlayScaleOverride: interfacePrefs.overlayScaleOverride ?? 1,
        }
      ),
    [
      viewportDims.w,
      viewportDims.h,
      interfacePrefs.workspaceLayoutMode,
      interfacePrefs.desktopStudioRail,
      interfacePrefs.autoDeviceScale,
      interfacePrefs.overlayScaleOverride,
    ]
  );
  const adaptiveProfileRef = useRef(adaptiveProfile);
  adaptiveProfileRef.current = adaptiveProfile;

  const uiScales = interfacePrefs.uiScales ?? { topbar: 1, sliders: 1, steady: 1 };

  useEffect(() => {
    applyDisplayMetricsCssVars(adaptiveProfile.metrics);
  }, [adaptiveProfile.metrics]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.style.setProperty('--studio-topbar-scale', String(uiScales.topbar ?? 1));
    root.style.setProperty('--studio-rail-scale', String(uiScales.sliders ?? 1));
    root.style.setProperty('--studio-steady-scale', String(uiScales.steady ?? 1));
  }, [uiScales.topbar, uiScales.sliders, uiScales.steady]);

  useEffect(() => {
    let settleTimer: number | null = null;
    const onResize = () => {
      setViewportDims({ w: window.innerWidth, h: window.innerHeight });
    };
    const onOrientationChange = () => {
      onResize();
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(onResize, 160);
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onOrientationChange, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrientationChange);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
    };
  }, []);

  useEffect(() => {
    for (const lib of brushLibraries) {
      for (const preset of Object.values(lib.customBrushes)) {
        const url = preset.settings.shaderParams?.tipImageDataUrl;
        if (url) preloadCustomBrushTip(url);
      }
    }
  }, [brushLibraries]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [ariaAnnouncement, setAriaAnnouncement] = useState<string>('');
  const [colorNotification, setColorNotification] = useState<{
    hex: string;
    desc: ColorDescription;
  } | null>(null);
  const [holdHud, setHoldHud] = useState<HoldHudState | null>(null);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  // Single Touch Companion Pan Mode
  const [singleTouchPanMode, setSingleTouchPanMode] = useState<boolean>(false);
  const singleTouchPanModeRef = useRef<boolean>(false);
  singleTouchPanModeRef.current = singleTouchPanMode;

  // Viewport transform (pan, scale, and Pinch-Twist rotation)
  const [viewport, setViewport] = useState<ViewportTransform>({
    x: 0,
    y: 0,
    scale: 0.25,
    rotation: 0,
  });
  const viewportRef = useRef<ViewportTransform>(viewport);
  const guidesOverlayRef = useRef<HTMLDivElement | null>(null);
  const viewportSyncTimerRef = useRef<number | null>(null);
  const viewportSyncLastMsRef = useRef<number>(0);
  const preQuickPinchViewportRef = useRef<ViewportTransform | null>(null);

  const [historyMeta, setHistoryMeta] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  // High-resolution Pixel Canvas Buffers + WebGL2 Tiled GPU Compositor
  const stageRef = useRef<HTMLElement | null>(null);
  const webglDisplayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglRendererRef = useRef<WebGLTiledRenderer | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const displayCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const predictedPointsRef = useRef<PredictedCanvasPoint[]>([]);
  const layerCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const liveStrokeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveStrokeCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const liveCanvasDirtyRef = useRef<boolean>(false);
  const collabLiveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const layerScratchRef = useRef<HTMLCanvasElement | null>(null);
  const clipScratchRef = useRef<HTMLCanvasElement | null>(null);
  const backupCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const eyedropperSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const eyedropperClipScratchRef = useRef<HTMLCanvasElement | null>(null);
  const dryLayerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dryLayerSnapshotRef = useRef<{
    layerId: string;
    pixels: Uint8ClampedArray;
    w: number;
    h: number;
    scale: number;
    srcW: number;
    srcH: number;
  } | null>(null);
  const wetPaintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wetPaintPixelsRef = useRef<Uint8ClampedArray | null>(null);
  const wetPaintScaleRef = useRef<number>(0.25);
  const wetPaintDimsRef = useRef<{ w: number; h: number; srcW: number; srcH: number }>({
    w: 0,
    h: 0,
    srcW: 0,
    srcH: 0,
  });
  const wetPaintLayerIdRef = useRef<string | null>(null);
  const wcSimRef = useRef<WatercolorFluidSim | null>(null);
  const wcSimRafRef = useRef<number | null>(null);
  const wcSimBakeFnRef = useRef<(dryAfterBake?: boolean) => void>(() => {});
  const hasPaperWaterRef = useRef<boolean>(false);
  const hasWetPigmentRef = useRef<boolean>(false);
  const [hasWetPaint, setHasWetPaint] = useState<boolean>(false);
  const hasWetPaintRef = useRef<boolean>(false);
  hasWetPaintRef.current = hasWetPaint;
  const [wcFlowPaused, setWcFlowPaused] = useState<boolean>(false);
  const wcFlowPausedRef = useRef<boolean>(false);
  wcFlowPausedRef.current = wcFlowPaused;
  const transformSourceRef = useRef<HTMLCanvasElement | null>(null);
  const transformPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const nonDestructiveTransformsRef = useRef<Map<string, LayerTransformRecord>>(new Map());
  const effectsPreviewMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const effectsPreviewRafRef = useRef<number | null>(null);
  const clearEffectsPreviewMap = useCallback(() => {
    if (effectsPreviewMapRef.current.size === 0) return;
    for (const c of effectsPreviewMapRef.current.values()) {
      releaseCanvas(c);
    }
    effectsPreviewMapRef.current.clear();
  }, []);
  const stageMetricsRef = useRef<{ cssW: number; cssH: number; dpr: number }>({
    cssW: 0,
    cssH: 0,
    dpr: 1,
  });
  const [stageRect, setStageRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  }>(() => ({
    left: 0,
    top: 0,
    width: typeof window !== 'undefined' ? window.innerWidth : 0,
    height: typeof window !== 'undefined' ? window.innerHeight : 0,
  }));
  const stageRectRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  }>(stageRect);
  const syncStageRect = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const r = stage.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const prev = stageRectRef.current;
    if (
      Math.abs(prev.left - r.left) < 0.5 &&
      Math.abs(prev.top - r.top) < 0.5 &&
      Math.abs(prev.width - r.width) < 0.5 &&
      Math.abs(prev.height - r.height) < 0.5
    ) {
      return;
    }
    const next = { left: r.left, top: r.top, width: r.width, height: r.height };
    stageRectRef.current = next;
    setStageRect(next);
  }, []);

  // Phase 2: GPU Adjustment Layers & True Group Masking State
  const [layerGroups, setLayerGroups] = useState<LayerGroupMeta[]>([]);
  const layerGroupsRef = useRef<LayerGroupMeta[]>(layerGroups);
  layerGroupsRef.current = layerGroups;
  const groupMaskCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const [editingGroupMaskId, setEditingGroupMaskId] = useState<string | null>(null);
  const editingGroupMaskIdRef = useRef<string | null>(editingGroupMaskId);
  editingGroupMaskIdRef.current = editingGroupMaskId;
  const [groupMaskPaintMode, setGroupMaskPaintMode] = useState<'hide' | 'reveal'>('hide');
  const groupMaskPaintModeRef = useRef<'hide' | 'reveal'>(groupMaskPaintMode);
  groupMaskPaintModeRef.current = groupMaskPaintMode;
  const [editingAdjustmentLayerId, setEditingAdjustmentLayerId] = useState<string | null>(null);
  const adjustmentHistorySnapshotRef = useRef<{
    layerId: string;
    before: AdjustmentConfig;
  } | null>(null);

  // Phase 3: Pressure-Sensitive Vector Ink Session & Local/Cloud Folder Auto-Sync State
  const activeVectorStrokeRef = useRef<{
    layerId: string;
    stroke: VectorInkStroke;
    isErasing: boolean;
    beforeStrokes: VectorInkStroke[];
    eraserPts: { x: number; y: number }[];
    eraserRadius: number;
    erasedAny: boolean;
  } | null>(null);
  const syncDirHandleRef = useRef<Awaited<ReturnType<typeof loadSavedSyncDirectoryHandle>>>(null);
  const [folderSync, setFolderSync] = useState<FolderSyncStatus>(() => ({
    supported: isFolderSyncSupported(),
    connected: false,
    folderName: null,
    lastSyncedAt: null,
  }));

  useEffect(() => {
    let cancelled = false;
    loadSavedSyncDirectoryHandle().then((handle) => {
      if (cancelled || !handle) return;
      syncDirHandleRef.current = handle;
      setFolderSync((prev) => ({
        ...prev,
        connected: true,
        folderName: handle.name,
      }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Synced refs for fast pointer callbacks
  const layersRef = useRef<LayerMeta[]>(layers);
  layersRef.current = layers;
  const activeLayerIdRef = useRef<string>(activeLayerId);
  activeLayerIdRef.current = activeLayerId;
  const canvasSizeRef = useRef(canvasSize);
  canvasSizeRef.current = canvasSize;
  const backgroundRef = useRef<CanvasBgMode>(background);
  backgroundRef.current = background;
  const paperTextureRef = useRef<PaperTextureMode>(paperTexture);
  paperTextureRef.current = paperTexture;
  const paperTextureStrengthRef = useRef<number>(paperTextureStrength);
  paperTextureStrengthRef.current = paperTextureStrength;
  const paperReliefEnabledRef = useRef<boolean>(paperReliefEnabled);
  paperReliefEnabledRef.current = paperReliefEnabled;
  const paperReliefIntensityRef = useRef<number>(paperReliefIntensity);
  paperReliefIntensityRef.current = paperReliefIntensity;
  const paperReliefOnExportRef = useRef<boolean>(paperReliefOnExport);
  paperReliefOnExportRef.current = paperReliefOnExport;

  // Keep global brush engine synced with active Canvas Paper heightmap
  useEffect(() => {
    setGlobalCanvasPaperState(paperTexture, useCanvasPaperAsBrushGrain);
  }, [paperTexture, useCanvasPaperAsBrushGrain]);

  // Preload any optional local CC0 texture manifests dropped into public/textures/
  useEffect(() => {
    preloadConfiguredPaperHeightmaps();
    preloadConfiguredBrushTips();
  }, []);
  const mirrorViewRef = useRef<boolean>(mirrorView);
  mirrorViewRef.current = mirrorView;
  const [valueCheckMode, setValueCheckMode] = useState<boolean>(false);
  const valueCheckModeRef = useRef<boolean>(false);
  valueCheckModeRef.current = valueCheckMode;
  const activeToolRef = useRef<ToolType>(activeTool);
  activeToolRef.current = activeTool;
  const activeBrushRef = useRef<BrushToolType>(activeBrush);
  activeBrushRef.current = activeBrush;
  const toolSettingsRef = useRef(effectiveToolSettings);
  toolSettingsRef.current = effectiveToolSettings;
  const colorRef = useRef<string>(color);
  colorRef.current = color;
  const symmetryRef = useRef<SymmetryMode>(symmetry);
  symmetryRef.current = symmetry;
  const perspectiveRef = useRef<PerspectiveGuideState>(perspective);
  perspectiveRef.current = perspective;
  const fingerPointerRef = useRef<FingerPointerConfig>(fingerPointer);
  fingerPointerRef.current = fingerPointer;
  const eyedropperModeRef = useRef<boolean>(eyedropperMode);
  eyedropperModeRef.current = eyedropperMode;
  const quickShapeEnabledRef = useRef<boolean>(quickShapeEnabled);
  quickShapeEnabledRef.current = quickShapeEnabled;

  // Undo / Redo stacks (byte-budgeted to prevent OOM & GC thrashing on HD canvases)
  const undoStackRef = useRef<HistoryEntry[]>([]);
  const redoStackRef = useRef<HistoryEntry[]>([]);
  const undoBytesRef = useRef<number>(0);
  const redoBytesRef = useRef<number>(0);

  // Incremental autosave cache & non-overlapping save lock
  const saveCacheRef = useRef<IncrementalSaveCache>({
    layerBlobs: new Map(),
    dirtyLayerIds: new Set(),
    groupMaskBlobs: new Map(),
    dirtyGroupMaskIds: new Set(),
  });
  const autosaveInFlightRef = useRef<boolean>(false);
  const autosavePendingRef = useRef<boolean>(false);
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const thumbClipCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Static below/above layer stack cache for fast multi-layer live stroke compositing
  const belowStackCacheRef = useRef<HTMLCanvasElement | null>(null);
  const aboveStackCacheRef = useRef<HTMLCanvasElement | null>(null);
  const stackCacheKeyRef = useRef<string>('');
  const stackCacheVersionRef = useRef<number>(0);

  // Active stroke, blend & gesture refs
  const strokeSessionRef = useRef<ActiveStrokeSession | null>(null);
  const blendSessionRef = useRef<BlendSession | null>(null);
  const perspectiveAxisRef = useRef<{ startX: number; startY: number; ux: number; uy: number } | null>(
    null
  );
  const drawingPointerIdRef = useRef<number | null>(null);
  const strokeStartTimeRef = useRef<number>(0);
  const strokeEnteredCanvasRef = useRef<boolean>(false);
  const strokeLastRawPosRef = useRef<{ x: number; y: number; inside: boolean } | null>(null);
  const activePointersRef = useRef<Map<number, PointerTrack>>(new Map());
  const pinchStateRef = useRef<{
    active: boolean;
    prevMidX: number;
    prevMidY: number;
    prevDist: number;
    startDist: number;
    prevAngle: number;
    startAngle: number;
    rawScale: number;
    rawRotation: number;
    snappedRotationZero: boolean;
    snappedZoomTarget: '100' | 'fit' | null;
    rotationUnlocked: boolean;
    startTime: number;
    snappedFit: boolean;
  }>({
    active: false,
    prevMidX: 0,
    prevMidY: 0,
    prevDist: 0,
    startDist: 0,
    prevAngle: 0,
    startAngle: 0,
    rawScale: 1,
    rawRotation: 0,
    snappedRotationZero: false,
    snappedZoomTarget: null,
    rotationUnlocked: false,
    startTime: 0,
    snappedFit: false,
  });
  const gestureMetaRef = useRef<{
    maxPointers: number;
    startTime: number;
    maxMove: number;
    wasPinchOrMulti: boolean;
    threeStartMidX: number;
    threeStartMidY: number;
    threeLastX: number;
    threeDir: number;
    threeReversals: number;
    threeTravelX: number;
    threeTriggered: boolean;
    rapidTriggered: boolean;
  }>({
    maxPointers: 0,
    startTime: 0,
    maxMove: 0,
    wasPinchOrMulti: false,
    threeStartMidX: 0,
    threeStartMidY: 0,
    threeLastX: 0,
    threeDir: 0,
    threeReversals: 0,
    threeTravelX: 0,
    threeTriggered: false,
    rapidTriggered: false,
  });
  const rapidHistoryRef = useRef<{
    timerId: number | null;
    intervalId: number | null;
    count: number;
  }>({
    timerId: null,
    intervalId: null,
    count: 0,
  });
  const touchHoldEyedropperRef = useRef<{
    timerId: number | null;
    pointerId: number | null;
    startX: number;
    startY: number;
  }>({
    timerId: null,
    pointerId: null,
    startX: 0,
    startY: 0,
  });
  const spacePanRef = useRef<{ held: boolean; dragging: boolean; lastX: number; lastY: number }>({
    held: false,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });
  const checkerPatternRef = useRef<CanvasPattern | null>(null);

  // Vanishing Point dragging ref
  const vpDragRef = useRef<'vp1' | 'vp2' | 'vp3' | 'horizon' | null>(null);

  // Hold-to-shape tracker
  const shapeHoldRef = useRef<{
    monitoring: boolean;
    pointerId: number | null;
    startClientX: number;
    startClientY: number;
    anchorCanvasX: number;
    anchorCanvasY: number;
    startTime: number;
    mode: 'none' | 'line' | 'circle';
    draggingShape: boolean;
    rafId: number | null;
  }>({
    monitoring: false,
    pointerId: null,
    startClientX: 0,
    startClientY: 0,
    anchorCanvasX: 0,
    anchorCanvasY: 0,
    startTime: 0,
    mode: 'none',
    draggingShape: false,
    rafId: null,
  });

  const quickShapeRef = useRef<{
    points: Point2D[];
    timerId: number | null;
    snapped: boolean;
    lastMoveAt: number;
    stillScreenX: number;
    stillScreenY: number;
    pressureSum: number;
    pressureCount: number;
    baseShape: RecognizedShape | null;
    dragStartCanvas: Point2D | null;
    lastCanvasPos: Point2D | null;
    constraintPointerId: number | null;
    lastConstraintKey: string | null;
    snapPressure: number;
    lastRenderAt: number;
    lastToastLabel: string;
  }>({
    points: [],
    timerId: null,
    snapped: false,
    lastMoveAt: 0,
    stillScreenX: 0,
    stillScreenY: 0,
    pressureSum: 0,
    pressureCount: 0,
    baseShape: null,
    dragStartCanvas: null,
    lastCanvasPos: null,
    constraintPointerId: null,
    lastConstraintKey: null,
    snapPressure: 0.78,
    lastRenderAt: 0,
    lastToastLabel: '',
  });

  const opacityBaselineRef = useRef<{ layerId: string; startOpacity: number } | null>(null);
  const rafPendingRef = useRef<boolean>(false);
  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const colorNotifTimerRef = useRef<number | null>(null);
  const colorSpeechTimerRef = useRef<number | null>(null);
  const prevToolSpokenRef = useRef<ToolType>(activeTool);
  const prevLayerSpokenRef = useRef<string>(activeLayerId);
  const toolbarProximityRef = useRef<
    { el: HTMLElement; rect: DOMRect; lastOpacity: number }[]
  >([]);
  const toolbarRestoreTimerRef = useRef<number | null>(null);
  const sPenBarrelHeldRef = useRef<boolean>(false);
  const sPenBarrelConsumedOnHoverRef = useRef<boolean>(false);
  const sPenLastBarrelTapRef = useRef<number>(0);
  const sPenDetectedRef = useRef<boolean>(false);
  const lastSPenStrokeEndRef = useRef<number>(0);
  const fingerBlendHintShownRef = useRef<boolean>(false);
  const blendSampleSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sPenHoverEyedropperRef = useRef<{ active: boolean; latestHex: string }>({
    active: false,
    latestHex: '#000000',
  });

  // Sync Procreate Visual Accessibility attributes (Dynamic Type, High Contrast, Reduce Motion)
  useEffect(() => {
    const root = document.documentElement;
    if (interfacePrefs.textScale && interfacePrefs.textScale !== 'default') {
      root.dataset.a11yText = interfacePrefs.textScale;
    } else {
      delete root.dataset.a11yText;
    }
    if (interfacePrefs.highContrastUI) {
      root.dataset.a11yContrast = 'high';
    } else {
      delete root.dataset.a11yContrast;
    }
    if (interfacePrefs.reduceMotion) {
      root.dataset.a11yMotion = 'reduce';
    } else {
      delete root.dataset.a11yMotion;
    }
  }, [interfacePrefs.textScale, interfacePrefs.highContrastUI, interfacePrefs.reduceMotion]);

  // Sync studio theme mode ('system' | 'light' | 'dark') — UI chrome only; canvas artwork stays untouched
  useEffect(() => {
    const mode = interfacePrefs.themeMode ?? 'system';
    const root = document.documentElement;
    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      const resolved = mode === 'system' ? (mq?.matches ? 'dark' : 'light') : mode;
      root.dataset.theme = resolved;
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', resolved === 'dark' ? '#111217' : '#ECEEF2');
      }
      void initNativeAndroidChrome(resolved);
    };

    applyTheme();
    if (mode === 'system' && mq) {
      mq.addEventListener?.('change', applyTheme);
      return () => mq.removeEventListener?.('change', applyTheme);
    }
  }, [interfacePrefs.themeMode]);

  // Display-only soft warm dim & paper tint filters (never modify canvas artwork or exports)
  useEffect(() => {
    const root = document.documentElement;
    if (interfacePrefs.nightPaper) {
      root.dataset.nightPaper = 'on';
    } else {
      delete root.dataset.nightPaper;
    }
    const tint = interfacePrefs.paperTint ?? 'white';
    if (tint !== 'white') {
      root.dataset.paperTint = tint;
    } else {
      delete root.dataset.paperTint;
    }
  }, [interfacePrefs.nightPaper, interfacePrefs.paperTint]);

  // Announce active tool / brush switches when Spoken Voice Feedback is enabled
  useEffect(() => {
    if (prevToolSpokenRef.current === activeTool) return;
    prevToolSpokenRef.current = activeTool;
    if (!interfacePrefsRef.current.spokenFeedback) return;
    const label = TOOL_DESCRIPTIONS[activeTool]?.label ?? activeTool;
    setAriaAnnouncement(`${label} tool`);
    speakAccessibilityText(`${label} tool`);
  }, [activeTool]);

  // Announce active layer changes when Spoken Voice Feedback is enabled
  useEffect(() => {
    if (prevLayerSpokenRef.current === activeLayerId) return;
    prevLayerSpokenRef.current = activeLayerId;
    if (!interfacePrefsRef.current.spokenFeedback) return;
    const found = layersRef.current.find((l) => l.id === activeLayerId);
    if (found) {
      setAriaAnnouncement(found.name);
      speakAccessibilityText(found.name);
    }
  }, [activeLayerId]);

  // Global VoiceOver-style narrator for buttons, toggles, tabs, and sliders when Spoken Voice Feedback is active
  useEffect(() => {
    if (!interfacePrefs.spokenFeedback) {
      stopAccessibilitySpeech();
      return;
    }

    let pendingTimer: number | null = null;

    const extractControlLabel = (el: HTMLElement): string => {
      const aria = el.getAttribute('aria-label')?.trim();
      if (aria) {
        const pressed = el.getAttribute('aria-pressed');
        if (pressed === 'true') return `${aria}, on`;
        if (pressed === 'false') return `${aria}, off`;
        return aria;
      }
      const rawLines = (el.innerText || el.textContent || '')
        .split(/\r?\n/)
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (rawLines.length > 0) {
        const first = rawLines[0];
        const last = rawLines[rawLines.length - 1];
        if (rawLines.length > 1 && /^(on|off|active|enabled|disabled|\d+%?)$/i.test(last)) {
          return `${first}, ${last}`;
        }
        if (rawLines.length === 2 && first.length + last.length < 44) {
          return `${first}, ${last}`;
        }
        return first.length > 64 ? first.slice(0, 64) : first;
      }
      const title = el.getAttribute('title')?.trim();
      if (title) return title;
      return '';
    };

    const onDocumentClickCapture = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      const control = target?.closest('button, [role="button"]') as HTMLElement | null;
      if (!control || (control as HTMLButtonElement).disabled) return;

      const clickAt = performance.now();
      const initialLabel = extractControlLabel(control);

      if (pendingTimer !== null) {
        window.clearTimeout(pendingTimer);
        pendingTimer = null;
      }

      // Yield briefly so React updates toggled state and any domain-specific announcement runs first
      pendingTimer = window.setTimeout(() => {
        pendingTimer = null;
        if (!interfacePrefsRef.current.spokenFeedback) return;
        // Skip if a richer explicit announcement (Undo, Redo, Color, Tool, Toast) already fired for this click
        if (getLastExplicitSpeakTimestamp() >= clickAt - 5) return;
        const freshLabel = control.isConnected ? extractControlLabel(control) : initialLabel;
        const spoken = freshLabel || initialLabel;
        if (spoken) {
          setAriaAnnouncement(spoken);
          speakAccessibilityText(spoken);
        }
      }, 65);
    };

    const onDocumentRangeChange = (ev: Event) => {
      const input = ev.target as HTMLInputElement | null;
      if (!input || input.tagName !== 'INPUT' || input.type !== 'range') return;
      const label = input.getAttribute('aria-label') || 'Slider';
      const msg = `${label}, ${input.value}`;
      setAriaAnnouncement(msg);
      speakAccessibilityText(msg);
    };

    document.addEventListener('click', onDocumentClickCapture, true);
    document.addEventListener('change', onDocumentRangeChange, true);
    return () => {
      if (pendingTimer !== null) window.clearTimeout(pendingTimer);
      document.removeEventListener('click', onDocumentClickCapture, true);
      document.removeEventListener('change', onDocumentRangeChange, true);
    };
  }, [interfacePrefs.spokenFeedback]);

  const triggerFeedbackCue = useCallback((cue: StudioAudioCue) => {
    if (interfacePrefsRef.current.feedbackSounds) {
      playStudioCue(cue);
    }
  }, []);

  const showToast = useCallback((msg: string, explicitCue?: StudioAudioCue) => {
    setToastMessage(msg);
    setAriaAnnouncement(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 1500);

    if (interfacePrefsRef.current.feedbackSounds) {
      if (explicitCue) {
        playStudioCue(explicitCue);
      } else if (/quickshape|snapped|line|arc|circle|oval|triangle|square|rectangle|pentagon|hexagon|equilateral/i.test(msg)) {
        playStudioCue('snap');
      } else if (/picked/i.test(msg)) {
        playStudioCue('eyedropper');
      } else if (/layer|merged|cleared|alpha lock/i.test(msg)) {
        playStudioCue('layer');
      } else if (/undo/i.test(msg)) {
        playStudioCue('undo');
      } else if (/redo/i.test(msg)) {
        playStudioCue('redo');
      } else {
        playStudioCue('action');
      }
    }

    if (interfacePrefsRef.current.spokenFeedback && !/^rapid (undo|redo)/i.test(msg)) {
      speakAccessibilityText(msg);
    }
  }, []);

  const updatePointerCursor = useCallback((next: ActivePointerCursor | null) => {
    cursorOverlayRef.current?.update(next);
    if (!rulerRef.current.showEdgeRulers) {
      if (rulerTipRafRef.current !== null) {
        cancelAnimationFrame(rulerTipRafRef.current);
        rulerTipRafRef.current = null;
      }
      rulerTipPendingRef.current = undefined;
      setRulerLiveTip((prev) => (prev === null ? prev : null));
      return;
    }
    const nextTip = next && next.visible ? { x: next.tipX, y: next.tipY } : null;
    if (nextTip === null) {
      if (rulerTipRafRef.current !== null) {
        cancelAnimationFrame(rulerTipRafRef.current);
        rulerTipRafRef.current = null;
      }
      rulerTipPendingRef.current = undefined;
      setRulerLiveTip((prev) => (prev === null ? prev : null));
      return;
    }
    rulerTipPendingRef.current = nextTip;
    if (rulerTipRafRef.current === null) {
      rulerTipRafRef.current = requestAnimationFrame(() => {
        rulerTipRafRef.current = null;
        if (rulerTipPendingRef.current !== undefined) {
          const latest = rulerTipPendingRef.current;
          rulerTipPendingRef.current = undefined;
          setRulerLiveTip(latest);
        }
      });
    }
  }, []);

  const invalidateLayerStackCache = useCallback(() => {
    stackCacheVersionRef.current += 1;
    stackCacheKeyRef.current = '';
  }, []);

  const markLayersDirty = useCallback(
    (layerIds: Iterable<string>, dirtyRect?: DirtyRect | DirtyRect[]) => {
      const glRenderer = webglRendererRef.current;
      for (const id of layerIds) {
        saveCacheRef.current.dirtyLayerIds.add(id);
        // Any direct pixel mutation bakes/invalidates any cached non-destructive transform matrix
        if (nonDestructiveTransformsRef.current.has(id)) {
          const rec = nonDestructiveTransformsRef.current.get(id);
          if (rec && rec.pristineCanvas !== transformSourceRef.current) {
            releaseCanvas(rec.pristineCanvas);
          }
          nonDestructiveTransformsRef.current.delete(id);
        }
        if (glRenderer) {
          if (dirtyRect) {
            if (Array.isArray(dirtyRect)) {
              glRenderer.markLayerDirtyRects(id, dirtyRect);
            } else {
              glRenderer.markLayerDirtyRect(id, dirtyRect);
            }
          } else {
            glRenderer.markLayerAllDirty(id);
          }
        }
      }
      invalidateLayerStackCache();
    },
    [invalidateLayerStackCache]
  );

  const resetSaveCache = useCallback(() => {
    saveCacheRef.current.layerBlobs.clear();
    saveCacheRef.current.dirtyLayerIds.clear();
    saveCacheRef.current.groupMaskBlobs?.clear();
    saveCacheRef.current.dirtyGroupMaskIds?.clear();
    saveCacheRef.current.refDataUrl = undefined;
    saveCacheRef.current.refBlob = undefined;
    webglRendererRef.current?.markAllDirty();
    invalidateLayerStackCache();
  }, [invalidateLayerStackCache]);

  const clearHistoryStacks = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    undoBytesRef.current = 0;
    redoBytesRef.current = 0;
  }, []);

  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: undoStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
    });
  }, []);

  const pushHistory = useCallback(
    (entry: HistoryEntry) => {
      const entryBytes = estimateHistoryEntryBytes(entry);
      undoStackRef.current.push(entry);
      undoBytesRef.current += entryBytes;
      redoStackRef.current = [];
      redoBytesRef.current = 0;

      // Enforce both step count and strict byte budget so uncompressed ImageData
      // patches can never balloon past ~160 MB and cause GC pauses / mobile lag.
      while (
        undoStackRef.current.length > MAX_HISTORY ||
        (undoStackRef.current.length > MIN_HISTORY_STEPS &&
          undoBytesRef.current > MAX_HISTORY_BYTES)
      ) {
        const dropped = undoStackRef.current.shift();
        if (!dropped) break;
        undoBytesRef.current = Math.max(0, undoBytesRef.current - estimateHistoryEntryBytes(dropped));
      }

      if (entry.type === 'group-mask-patch') {
        saveCacheRef.current.dirtyGroupMaskIds?.add(entry.groupId);
      }
      const affected = getHistoryAffectedLayerIds(entry);
      if (affected.length > 0) {
        markLayersDirty(affected, getHistoryDirtyRect(entry));
      } else {
        invalidateLayerStackCache();
      }
      syncHistoryMeta();
      if (timelapseRecordingRef.current) {
        if (timelapseTimerRef.current !== null) {
          window.clearTimeout(timelapseTimerRef.current);
        }
        const scheduleTimelapseCapture = () => {
          timelapseTimerRef.current = window.setTimeout(() => {
            timelapseTimerRef.current = null;
            if (drawingPointerIdRef.current !== null || activePointersRef.current.size > 0) {
              scheduleTimelapseCapture();
              return;
            }
            captureTimelapseRef.current?.(false);
          }, 450);
        };
        scheduleTimelapseCapture();
      }
    },
    [invalidateLayerStackCache, markLayersDirty, syncHistoryMeta]
  );

  // Ensure document-sized pixel buffers match canvasSize
  const ensureDocumentBuffers = useCallback((width: number, height: number) => {
    const ensure = (ref: React.MutableRefObject<HTMLCanvasElement | null>) => {
      if (!ref.current) {
        ref.current = createOffscreenCanvas(width, height);
      } else if (ref.current.width !== width || ref.current.height !== height) {
        ref.current.width = width;
        ref.current.height = height;
      }
    };
    ensure(liveStrokeCanvasRef);
    ensure(collabLiveCanvasRef);
    ensure(layerScratchRef);
    ensure(clipScratchRef);
    ensure(backupCanvasRef);
    ensure(transformPreviewRef);
    if (
      (wetPaintCanvasRef.current || wcSimRef.current) &&
      (wetPaintDimsRef.current.srcW !== width || wetPaintDimsRef.current.srcH !== height)
    ) {
      const s = Math.min(0.25, 640 / Math.max(1, width, height));
      const ww = Math.max(1, Math.round(width * s));
      const wh = Math.max(1, Math.round(height * s));
      wetPaintScaleRef.current = s;
      wetPaintDimsRef.current = { w: ww, h: wh, srcW: width, srcH: height };
      if (wetPaintCanvasRef.current) {
        wetPaintCanvasRef.current.width = ww;
        wetPaintCanvasRef.current.height = wh;
      }
      if (wcSimRafRef.current !== null) {
        cancelAnimationFrame(wcSimRafRef.current);
        wcSimRafRef.current = null;
      }
      wcSimRef.current?.clearAll();
      wetPaintPixelsRef.current = new Uint8ClampedArray(ww * wh * 4);
      wetPaintLayerIdRef.current = null;
      hasPaperWaterRef.current = false;
      hasWetPigmentRef.current = false;
      hasWetPaintRef.current = false;
      setHasWetPaint(false);
    }
  }, []);

  const getWcSim = useCallback(() => {
    if (!wcSimRef.current) {
      wcSimRef.current = new WatercolorFluidSim();
      wcSimRef.current.setPaused(wcFlowPausedRef.current);
    }
    return wcSimRef.current;
  }, []);

  const clearWetPaintCanvas = useCallback(() => {
    if (wcSimRafRef.current !== null) {
      cancelAnimationFrame(wcSimRafRef.current);
      wcSimRafRef.current = null;
    }
    const wet = wetPaintCanvasRef.current;
    if (wet) {
      const wctx = wet.getContext('2d', { willReadFrequently: true });
      wctx?.clearRect(0, 0, wet.width, wet.height);
    }
    wcSimRef.current?.clearAll();
    if (wetPaintPixelsRef.current) {
      wetPaintPixelsRef.current.fill(0);
    }
    wetPaintLayerIdRef.current = null;
    hasPaperWaterRef.current = false;
    hasWetPigmentRef.current = false;
    if (hasWetPaintRef.current) {
      hasWetPaintRef.current = false;
      setHasWetPaint(false);
    }
  }, []);

  const ensureWetPaintCanvas = useCallback(
    (width: number, height: number, layerId: string) => {
      const s = Math.min(0.25, 640 / Math.max(1, width, height));
      const ww = Math.max(1, Math.round(width * s));
      const wh = Math.max(1, Math.round(height * s));
      let wet = wetPaintCanvasRef.current;
      const dimsChanged =
        !wet ||
        wet.width !== ww ||
        wet.height !== wh ||
        wetPaintDimsRef.current.srcW !== width ||
        wetPaintDimsRef.current.srcH !== height;
      if (!wet) {
        wet = createOffscreenCanvas(ww, wh);
        wetPaintCanvasRef.current = wet;
      }
      if (dimsChanged) {
        wet.width = ww;
        wet.height = wh;
        wetPaintScaleRef.current = s;
        wetPaintDimsRef.current = { w: ww, h: wh, srcW: width, srcH: height };
        wetPaintPixelsRef.current = new Uint8ClampedArray(ww * wh * 4);
        wetPaintLayerIdRef.current = null;
        hasPaperWaterRef.current = false;
        hasWetPigmentRef.current = false;
      }
      if (wetPaintLayerIdRef.current && wetPaintLayerIdRef.current !== layerId) {
        const wctx = wet.getContext('2d', { willReadFrequently: true });
        wctx?.clearRect(0, 0, wet.width, wet.height);
        wetPaintPixelsRef.current?.fill(0);
        hasPaperWaterRef.current = false;
        hasWetPigmentRef.current = false;
      }
      const sim = getWcSim();
      sim.ensureGrid(width, height, layerId, paperTextureRef.current);
      wetPaintLayerIdRef.current = layerId;
      return wet;
    },
    [getWcSim]
  );

  const syncWetPixelsPatch = useCallback(
    (wctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number) => {
      const buf = wetPaintPixelsRef.current;
      const { w: ww, h: wh } = wetPaintDimsRef.current;
      if (!buf || ww <= 0 || wh <= 0) return;
      const rx = clamp(Math.floor(sx), 0, ww - 1);
      const ry = clamp(Math.floor(sy), 0, wh - 1);
      const rx2 = clamp(Math.ceil(sx + sw), rx + 1, ww);
      const ry2 = clamp(Math.ceil(sy + sh), ry + 1, wh);
      const rw = rx2 - rx;
      const rh = ry2 - ry;
      if (rw <= 0 || rh <= 0) return;
      const patch = wctx.getImageData(rx, ry, rw, rh).data;
      const rowBytes = rw * 4;
      for (let row = 0; row < rh; row++) {
        const srcOff = row * rowBytes;
        const dstOff = ((ry + row) * ww + rx) * 4;
        buf.set(patch.subarray(srcOff, srcOff + rowBytes), dstOff);
      }
    },
    []
  );

  const depositPaperWater = useCallback(
    (
      sourceCanvas: HTMLCanvasElement,
      dirty: { x: number; y: number; w: number; h: number },
      alpha: number,
      width: number,
      height: number,
      layerId: string
    ) => {
      ensureWetPaintCanvas(width, height, layerId);
      const sim = getWcSim();
      const sel = selectionRegionRef.current;
      sim.depositWaterFromCanvas(
        sourceCanvas,
        dirty,
        alpha,
        sel ? (ctx) => applySelectionClip(ctx, sel, width, height) : null
      );
      if (sim.hasWater()) {
        hasPaperWaterRef.current = true;
        if (!hasWetPaintRef.current) {
          hasWetPaintRef.current = true;
          setHasWetPaint(true);
        }
      }
    },
    [ensureWetPaintCanvas, getWcSim]
  );

  const depositPaperWaterDab = useCallback(
    (
      cx: number,
      cy: number,
      radius: number,
      alpha: number,
      width: number,
      height: number,
      layerId: string
    ) => {
      ensureWetPaintCanvas(width, height, layerId);
      const sim = getWcSim();
      const sel = selectionRegionRef.current;
      sim.depositWaterDab(
        cx,
        cy,
        radius,
        alpha,
        sel ? (ctx) => applySelectionClip(ctx, sel, width, height) : null
      );
      hasPaperWaterRef.current = true;
      if (!hasWetPaintRef.current) {
        hasWetPaintRef.current = true;
        setHasWetPaint(true);
      }
    },
    [ensureWetPaintCanvas, getWcSim]
  );

  // Zero-getImageData O(1) paper moisture lookup directly from WatercolorFluidSim Float32Array
  const samplePaperMoistureAtCanvas = useCallback((cx: number, cy: number): number => {
    const sim = wcSimRef.current;
    if (!sim || !sim.hasWater() || sim.layerId !== activeLayerIdRef.current) return 0;
    return sim.sampleMoisture(cx, cy);
  }, []);

  // Zero-getImageData O(1) wet paint lookup directly from cached downscaled Uint8ClampedArray
  const sampleWetPaintAtCanvas = useCallback(
    (cx: number, cy: number): { hex: string | null; wetness: number } => {
      if (!hasWetPaintRef.current) return EMPTY_WET_SAMPLE;
      if (wetPaintLayerIdRef.current !== activeLayerIdRef.current) {
        return EMPTY_WET_SAMPLE;
      }
      const buf = wetPaintPixelsRef.current;
      const { w: ww, h: wh } = wetPaintDimsRef.current;
      if (!buf || ww <= 0 || wh <= 0) return EMPTY_WET_SAMPLE;
      const s = wetPaintScaleRef.current;
      const px = Math.floor(cx * s);
      const py = Math.floor(cy * s);
      if (px < 0 || py < 0 || px >= ww || py >= wh) {
        return EMPTY_WET_SAMPLE;
      }
      const idx = (py * ww + px) * 4;
      const a = buf[idx + 3];
      if (a < 12) return EMPTY_WET_SAMPLE;
      return {
        hex: rgbToHex({ r: buf[idx], g: buf[idx + 1], b: buf[idx + 2] }),
        wetness: a / 255,
      };
    },
    []
  );

  // Zero-GPU-stall O(1) dry-paint snapshot captured at most once per stroke
  const ensureDryLayerSnapshot = useCallback(() => {
    const activeId = activeLayerIdRef.current;
    const activeCanvas = layerCanvasesRef.current.get(activeId);
    if (!activeCanvas) return null;

    let snap = dryLayerSnapshotRef.current;
    if (
      !snap ||
      snap.layerId !== activeId ||
      snap.srcW !== activeCanvas.width ||
      snap.srcH !== activeCanvas.height
    ) {
      const s = Math.min(0.25, 640 / Math.max(1, activeCanvas.width, activeCanvas.height));
      const dw = Math.max(1, Math.round(activeCanvas.width * s));
      const dh = Math.max(1, Math.round(activeCanvas.height * s));
      let scratch = dryLayerCanvasRef.current;
      if (!scratch) {
        scratch = createOffscreenCanvas(dw, dh);
        dryLayerCanvasRef.current = scratch;
      } else if (scratch.width !== dw || scratch.height !== dh) {
        scratch.width = dw;
        scratch.height = dh;
      }
      const dctx = scratch.getContext('2d', { willReadFrequently: true });
      if (!dctx) return null;
      dctx.setTransform(1, 0, 0, 1, 0, 0);
      dctx.clearRect(0, 0, dw, dh);
      dctx.drawImage(activeCanvas, 0, 0, dw, dh);
      const pixels = dctx.getImageData(0, 0, dw, dh).data;
      snap = {
        layerId: activeId,
        pixels,
        w: dw,
        h: dh,
        scale: s,
        srcW: activeCanvas.width,
        srcH: activeCanvas.height,
      };
      dryLayerSnapshotRef.current = snap;
    }
    return snap;
  }, []);

  const sampleActiveLayerColorAtCanvas = useCallback(
    (cx: number, cy: number): string | null => {
      const snap = ensureDryLayerSnapshot();
      if (!snap) return null;
      const px = Math.floor(cx * snap.scale);
      const py = Math.floor(cy * snap.scale);
      if (px < 0 || py < 0 || px >= snap.w || py >= snap.h) {
        return null;
      }
      const idx = (py * snap.w + px) * 4;
      if (snap.pixels[idx + 3] < 16) return null;
      return rgbToHex({
        r: snap.pixels[idx],
        g: snap.pixels[idx + 1],
        b: snap.pixels[idx + 2],
      });
    },
    [ensureDryLayerSnapshot]
  );

  // Zero-alloc O(1) RGB pigment sampler used per bristle by Oil & Acrylic streaked carry
  const sampleCanvasPigmentRgb = useCallback(
    (cx: number, cy: number, out: CanvasPigmentSample, allowDry: boolean): boolean => {
      if (hasWetPaintRef.current && wetPaintLayerIdRef.current === activeLayerIdRef.current) {
        const buf = wetPaintPixelsRef.current;
        const { w: ww, h: wh } = wetPaintDimsRef.current;
        if (buf && ww > 0 && wh > 0) {
          const s = wetPaintScaleRef.current;
          const px = Math.floor(cx * s);
          const py = Math.floor(cy * s);
          if (px >= 0 && py >= 0 && px < ww && py < wh) {
            const idx = (py * ww + px) * 4;
            const a = buf[idx + 3];
            if (a >= 12) {
              out.r = buf[idx];
              out.g = buf[idx + 1];
              out.b = buf[idx + 2];
              out.wetness = a / 255;
              return true;
            }
          }
        }
      }
      if (!allowDry) return false;
      const snap = dryLayerSnapshotRef.current;
      if (!snap || snap.layerId !== activeLayerIdRef.current) return false;
      const px = Math.floor(cx * snap.scale);
      const py = Math.floor(cy * snap.scale);
      if (px < 0 || py < 0 || px >= snap.w || py >= snap.h) return false;
      const idx = (py * snap.w + px) * 4;
      if (snap.pixels[idx + 3] < 16) return false;
      out.r = snap.pixels[idx];
      out.g = snap.pixels[idx + 1];
      out.b = snap.pixels[idx + 2];
      out.wetness = 0;
      return true;
    },
    []
  );

  const handleDryPaint = useCallback(() => {
    const sim = wcSimRef.current;
    const wasWet = Boolean(
      hasWetPaintRef.current ||
        hasPaperWaterRef.current ||
        sim?.hasWater() ||
        sim?.hasVisualPigment()
    );
    // Bake any actively flowing watercolor bloom into the layer before drying the paper
    wcSimBakeFnRef.current(true);
    triggerSPenHaptic(interfacePrefsRef.current.sPenHaptics, 12);
    showToast(wasWet ? 'Paper dried — ready for crisp wet-on-dry layers' : 'Paper is already dry');
  }, [showToast]);

  const ensureDisplayBuffer = useCallback(() => {
    const stage = stageRef.current;
    const display = displayCanvasRef.current;
    if (!stage || !display) return;
    const cached = stageRectRef.current;
    const cssW = Math.max(1, Math.round(cached.width > 0 ? cached.width : stage.clientWidth));
    const cssH = Math.max(1, Math.round(cached.height > 0 ? cached.height : stage.clientHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);
    if (
      display.width !== pxW ||
      display.height !== pxH ||
      stageMetricsRef.current.dpr !== dpr
    ) {
      stageMetricsRef.current = { cssW, cssH, dpr };
      display.width = pxW;
      display.height = pxH;
    }
  }, []);

  // WebGL2 compositor is mounted right after `scheduleComposite` so context-lost/restored
  // events immediately trigger a seamless Canvas2D fallback / GPU re-upload frame.

  // Fast GPU-Accelerated High-Res Pixel Compositor onto Native-DPR Viewport
  // Uses WebGL2 256×256 sparse tiled shaders when eligible, with zero-seam Canvas2D fallback.
  const compositeNow = useCallback(() => {
    rafPendingRef.current = false;
    ensureDisplayBuffer();
    const display = displayCanvasRef.current;
    if (!display) return;
    // Keep display context GPU hardware-accelerated (never pass willReadFrequently: true here)
    let dctx = displayCtxRef.current;
    if (!dctx || dctx.canvas !== display) {
      dctx = display.getContext('2d');
      displayCtxRef.current = dctx;
    }
    if (!dctx) return;

    const { cssW, cssH, dpr } = stageMetricsRef.current;
    const vp = viewportRef.current;
    const { width, height } = canvasSizeRef.current;
    ensureDocumentBuffers(width, height);

    if (guidesOverlayRef.current) {
      guidesOverlayRef.current.style.transform = mirrorViewRef.current
        ? `${viewportToCssTransform(vp)} translate(${width}px, 0px) scaleX(-1)`
        : viewportToCssTransform(vp);
    }

    const docW = width * vp.scale;
    const docH = height * vp.scale;
    const rot = vp.rotation || 0;

    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.clearRect(0, 0, display.width, display.height);

    const currentLayers = layersRef.current;
    const activeId = activeLayerIdRef.current;
    const activeLayerIdx = currentLayers.findIndex((l) => l.id === activeId);
    const activeLayerMeta = activeLayerIdx >= 0 ? currentLayers[activeLayerIdx] : null;
    const sessionNow = strokeSessionRef.current;
    const liveVectorNow = activeVectorStrokeRef.current;
    const hasLiveVectorStroke = Boolean(liveVectorNow && !liveVectorNow.isErasing);
    const liveCanvasNow = liveStrokeCanvasRef.current;
    const glCanvas = webglDisplayCanvasRef.current;
    const glRenderer = webglRendererRef.current;
    const wcSimNow = wcSimRef.current;
    const hasLiveWcFluid = Boolean(
      wcSimNow && wcSimNow.hasVisualPigment() && wcSimNow.layerId === activeId
    );
    const hasLiveWcWater = Boolean(
      wcSimNow && wcSimNow.hasWater() && wcSimNow.layerId === activeId
    );
    // If layers exist above the active watercolor layer (e.g. top ink lineart) or alphaLock/blendMode is active,
    // use Canvas2D during the brief live bloom so fluid renders accurately underneath upper layers.
    const wcFluidNeeds2D =
      hasLiveWcFluid &&
      (activeLayerIdx < currentLayers.length - 1 ||
        Boolean(activeLayerMeta?.alphaLock) ||
        activeLayerMeta?.blendMode !== 'source-over');

    const currentGroups = layerGroupsRef.current;
    const usePhase2Compositor =
      hasPhase2StackFeatures(currentLayers, currentGroups) ||
      editingGroupMaskIdRef.current !== null;

    const canUseWebGL =
      !usePhase2Compositor &&
      !hasLiveVectorStroke &&
      !hasLiveWcFluid &&
      !wcFluidNeeds2D &&
      glCanvas !== null &&
      glRenderer !== null &&
      glRenderer.isAvailable() &&
      canUseWebGLFastCompositor(currentLayers) &&
      !transformStateRef.current &&
      effectsPreviewMapRef.current.size === 0 &&
      !(pageAssistEnabledRef.current && pageAssistOnionSkinRef.current) &&
      !(animationAssistEnabledRef.current && animationOnionRef.current.enabled) &&
      !(referenceRef.current && referenceRef.current.visible && referenceRef.current.mode === 'trace') &&
      !selectionRegionRef.current &&
      !(
        sessionNow &&
        (sessionNow.tool === 'eraser' ||
          sessionNow.tool === 'water' ||
          Boolean(activeLayerMeta?.alphaLock))
      );

    if (canUseWebGL && glRenderer && glCanvas) {
      const liveDirty = sessionNow ? consumeStrokeFrameDirtyRect(sessionNow, width, height) : null;
      const renderedOnGpu = glRenderer.render({
        layers: currentLayers,
        layerCanvases: layerCanvasesRef.current,
        activeLayerId: activeId,
        liveStrokeCanvas: sessionNow ? liveCanvasNow : null,
        liveStrokeOpacity: sessionNow
          ? sessionNow.clearWaterMode
            ? Math.min(0.14, sessionNow.opacity * 0.18)
            : sessionNow.opacity
          : 1,
        liveStrokeDirtyRect: liveDirty,
        liveStrokeIsEraser: sessionNow ? sessionNow.tool === 'eraser' : false,
        liveStrokePigmentGlaze: false,
        canvasWidth: width,
        canvasHeight: height,
        viewport: vp,
        dpr,
        cssWidth: cssW,
        cssHeight: cssH,
        background: backgroundRef.current,
        paperTexture: paperTextureRef.current,
        paperTextureStrength: paperTextureStrengthRef.current,
        paperReliefEnabled: paperReliefEnabledRef.current,
        paperReliefIntensity: paperReliefIntensityRef.current,
        mirrorView: mirrorViewRef.current,
      });

      if (renderedOnGpu) {
        if (glCanvas.style.visibility !== 'visible') {
          glCanvas.style.visibility = 'visible';
        }
        // Draw live cellular automata watercolor bloom, subtle damp paper sheen, predicted tip & border on 2D overlay
        dctx.save();
        dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        dctx.translate(vp.x, vp.y);
        if (rot !== 0) {
          dctx.rotate(rot);
        }
        if (mirrorViewRef.current) {
          dctx.translate(docW, 0);
          dctx.scale(-1, 1);
        }

        // Live 60fps real-time wet-on-wet watercolor diffusion overlay (top active normal layer fast path)
        if (hasLiveWcFluid && wcSimNow && activeLayerMeta?.visible) {
          dctx.save();
          dctx.beginPath();
          dctx.rect(0, 0, docW, docH);
          dctx.clip();
          dctx.imageSmoothingEnabled = true;
          dctx.imageSmoothingQuality = 'high';
          dctx.globalAlpha = activeLayerMeta.opacity;
          dctx.drawImage(wcSimNow.pigmentCanvas, 0, 0, docW, docH);
          dctx.restore();
        }

        // Stage-only damp paper sheen (shows wet zones for Wet-on-Wet painting; never baked into layers/exports)
        if (hasLiveWcWater && wcSimNow) {
          dctx.save();
          dctx.beginPath();
          dctx.rect(0, 0, docW, docH);
          dctx.clip();
          dctx.imageSmoothingEnabled = true;
          dctx.imageSmoothingQuality = 'high';
          dctx.globalAlpha = document.documentElement.dataset.theme === 'dark' ? 0.16 : 0.13;
          dctx.drawImage(wcSimNow.waterCanvas, 0, 0, docW, docH);
          dctx.restore();
        }

        if (sessionNow && predictedPointsRef.current.length > 0) {
          dctx.save();
          dctx.beginPath();
          dctx.rect(0, 0, docW, docH);
          dctx.clip();
          renderPredictedStrokeTip(dctx, sessionNow, predictedPointsRef.current, vp.scale);
          dctx.restore();
        }

        if (collabPartnerLiveRef.current && collabLiveCanvasRef.current) {
          dctx.save();
          dctx.beginPath();
          dctx.rect(0, 0, docW, docH);
          dctx.clip();
          dctx.drawImage(collabLiveCanvasRef.current, 0, 0, docW, docH);
          dctx.restore();
        }

        const docBorderColor =
          document.documentElement.dataset.theme === 'dark'
            ? 'rgba(255, 255, 255, 0.14)'
            : 'rgba(20, 20, 24, 0.14)';
        dctx.strokeStyle = docBorderColor;
        dctx.lineWidth = 1;
        dctx.strokeRect(-0.5, -0.5, docW + 1, docH + 1);
        dctx.restore();
        return;
      }
    }

    if (glCanvas && glCanvas.style.visibility !== 'hidden') {
      glCanvas.style.visibility = 'hidden';
    }

    // 1. Document paper backdrop + fast zero-blur elevation shadow (supports pan, zoom, rotation & Mirror View)
    dctx.save();
    dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dctx.translate(vp.x, vp.y);
    if (rot !== 0) {
      dctx.rotate(rot);
    }
    if (mirrorViewRef.current) {
      dctx.translate(docW, 0);
      dctx.scale(-1, 1);
    }

    // Match WebGL2 compositor elevation shadow in CSS pixels (dctx is translated in CSS space, not doc space)
    const isDarkTheme = document.documentElement.dataset.theme === 'dark';
    dctx.fillStyle = isDarkTheme ? 'rgba(0, 0, 0, 0.36)' : 'rgba(0, 0, 0, 0.1)';
    dctx.fillRect(-3, 4, docW + 6, docH + 4);

    dctx.fillStyle = backgroundRef.current === 'transparent' ? '#F3F4F6' : backgroundRef.current;
    dctx.fillRect(0, 0, docW, docH);

    if (backgroundRef.current === 'transparent') {
      if (!checkerPatternRef.current) {
        const tile = document.createElement('canvas');
        tile.width = 24;
        tile.height = 24;
        const tctx = tile.getContext('2d');
        if (tctx) {
          tctx.fillStyle = '#F3F4F6';
          tctx.fillRect(0, 0, 24, 24);
          tctx.fillStyle = '#E5E7EB';
          tctx.fillRect(0, 0, 12, 12);
          tctx.fillRect(12, 12, 12, 12);
          checkerPatternRef.current = dctx.createPattern(tile, 'repeat');
        }
      }
      if (checkerPatternRef.current) {
        dctx.fillStyle = checkerPatternRef.current;
        dctx.fillRect(0, 0, docW, docH);
      }
    } else if (paperTextureRef.current !== 'smooth') {
      drawPaperTextureOverlay(
        dctx,
        paperTextureRef.current,
        backgroundRef.current,
        docW,
        docH,
        Math.min(0.92, paperTextureStrengthRef.current * 0.72),
        Math.max(0.25, vp.scale * 0.85)
      );
    }

    // Clip all pixel layers strictly inside document bounds
    dctx.save();
    dctx.beginPath();
    dctx.rect(0, 0, docW, docH);
    dctx.clip();

    const isInteracting =
      strokeSessionRef.current !== null ||
      blendSessionRef.current !== null ||
      pinchStateRef.current.active ||
      spacePanRef.current.dragging;
    const activeDrawTool = strokeSessionRef.current?.tool ?? activeToolRef.current;
    const isFineLineTool =
      activeDrawTool === 'pen' || activeDrawTool === 'ink' || activeDrawTool === 'pencil';
    dctx.imageSmoothingEnabled = true;
    dctx.imageSmoothingQuality = isInteracting && !isFineLineTool ? 'low' : 'high';

    const session = sessionNow;
    const liveCanvas = liveCanvasNow;
    const scratch = layerScratchRef.current;
    const clipScratch = clipScratchRef.current;
    const activeTransform = transformStateRef.current;
    const tfPreview = transformPreviewRef.current;

    const drawTraceReference = () => {
      const refState = referenceRef.current;
      const refImg = referenceImgElRef.current;
      if (!refState || !refState.visible || refState.mode !== 'trace' || !refImg) return;
      dctx.save();
      dctx.globalCompositeOperation = 'source-over';
      dctx.globalAlpha = clamp(refState.opacity, 0.05, 1);
      if (refState.grayscale) {
        dctx.filter = 'grayscale(100%)';
      }
      const cx = refState.x * vp.scale;
      const cy = refState.y * vp.scale;
      dctx.translate(cx, cy);
      dctx.rotate((refState.rotation * Math.PI) / 180);
      dctx.scale(refState.flipX ? -1 : 1, 1);
      const rw = refState.naturalWidth * refState.scale * vp.scale;
      const rh = refState.naturalHeight * refState.scale * vp.scale;
      dctx.drawImage(refImg, -rw / 2, -rh / 2, rw, rh);
      dctx.restore();
    };

    // Draw reference trace overlay UNDER paint layers if selected
    if (referenceRef.current?.placement === 'under') {
      drawTraceReference();
    }

    // Fast path for multi-layer live drawing: cache static below/above normal-blend stacks
    // once at stroke start so every stroke frame only composites 1-3 GPU textures instead of 12.
    const activeIdx = currentLayers.findIndex((l) => l.id === activeId);
    const activeLayer = activeIdx >= 0 ? currentLayers[activeIdx] : null;
    const activeHasClippedChildren =
      activeIdx >= 0 &&
      activeIdx + 1 < currentLayers.length &&
      Boolean(currentLayers[activeIdx + 1]?.clipped);
    const canUseStaticStackCache =
      !usePhase2Compositor &&
      (session !== null || blendSessionRef.current !== null || hasLiveVectorStroke) &&
      currentLayers.length > 1 &&
      activeLayer !== null &&
      !activeLayer.clipped &&
      !activeHasClippedChildren &&
      !activeTransform &&
      !(pageAssistEnabledRef.current && pageAssistOnionSkinRef.current) &&
      !(animationAssistEnabledRef.current && animationOnionRef.current.enabled) &&
      effectsPreviewMapRef.current.size === 0 &&
      currentLayers.every(
        (l, idx) => idx === activeIdx || !l.visible || l.blendMode === 'source-over'
      );

    if (usePhase2Compositor) {
      // Phase 2 Non-Destructive Compositor: GPU-shader Adjustment Layers + Chained Clipping Masks + True Group Masking
      let effectiveGroupMasks = groupMaskCanvasesRef.current;
      const editingMaskGroupId = editingGroupMaskIdRef.current;
      if (editingMaskGroupId && session && liveCanvas && scratch) {
        const baseMask = groupMaskCanvasesRef.current.get(editingMaskGroupId);
        const sctx = scratch.getContext('2d');
        if (baseMask && sctx) {
          sctx.setTransform(1, 0, 0, 1, 0, 0);
          sctx.clearRect(0, 0, width, height);
          sctx.globalCompositeOperation = 'source-over';
          sctx.globalAlpha = 1;
          sctx.drawImage(baseMask, 0, 0);
          sctx.save();
          if (selectionRegionRef.current) {
            applySelectionClip(sctx, selectionRegionRef.current, width, height);
          }
          const isHiding =
            session.tool === 'eraser' || groupMaskPaintModeRef.current === 'hide';
          sctx.globalCompositeOperation = isHiding ? 'destination-out' : 'source-over';
          sctx.globalAlpha = session.opacity;
          sctx.drawImage(liveCanvas, 0, 0);
          sctx.restore();
          effectiveGroupMasks = new Map(groupMaskCanvasesRef.current);
          effectiveGroupMasks.set(editingMaskGroupId, scratch);
        }
      }

      const composited = compositePhase2LayerStack({
        width,
        height,
        layers: currentLayers,
        groups: currentGroups,
        layerCanvases: layerCanvasesRef.current,
        groupMaskCanvases: effectiveGroupMasks,
        resolveLayerSource: (layer) => {
          const fxPreview = effectsPreviewMapRef.current.get(layer.id);
          if (fxPreview) return fxPreview;
          if (activeTransform && activeTransform.layerId === layer.id && tfPreview) {
            return tfPreview;
          }
          const baseCanvas = layerCanvasesRef.current.get(layer.id) ?? null;
          if (!baseCanvas) return null;
          if (
            !editingMaskGroupId &&
            layer.id === activeId &&
            ((session || hasLiveVectorStroke) && liveCanvas || hasLiveWcFluid) &&
            scratch
          ) {
            const sctx = scratch.getContext('2d');
            if (sctx) {
              sctx.setTransform(1, 0, 0, 1, 0, 0);
              sctx.clearRect(0, 0, width, height);
              sctx.globalCompositeOperation = 'source-over';
              sctx.globalAlpha = 1;
              sctx.drawImage(baseCanvas, 0, 0);
              if (hasLiveWcFluid && wcSimNow) {
                sctx.save();
                if (selectionRegionRef.current) {
                  applySelectionClip(sctx, selectionRegionRef.current, width, height);
                }
                sctx.imageSmoothingEnabled = true;
                sctx.imageSmoothingQuality = 'high';
                sctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'multiply';
                sctx.globalAlpha = 1;
                sctx.drawImage(wcSimNow.pigmentCanvas, 0, 0, width, height);
                sctx.restore();
              }
              if ((session || hasLiveVectorStroke) && liveCanvas) {
                sctx.save();
                if (selectionRegionRef.current) {
                  applySelectionClip(sctx, selectionRegionRef.current, width, height);
                }
                if (session?.tool === 'eraser') {
                  sctx.globalCompositeOperation = 'destination-out';
                  sctx.globalAlpha = session.opacity;
                } else if (session?.waterLiftMode) {
                  sctx.globalCompositeOperation = 'destination-out';
                  sctx.globalAlpha = clamp(session.opacity * 0.56, 0.08, 0.82);
                } else if (session?.clearWaterMode) {
                  sctx.globalCompositeOperation = 'source-over';
                  sctx.globalAlpha = Math.min(0.14, session.opacity * 0.18);
                } else if (session?.tool === 'water') {
                  sctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'multiply';
                  sctx.globalAlpha = session.opacity;
                } else {
                  sctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'source-over';
                  sctx.globalAlpha = session ? session.opacity : 1;
                }
                sctx.drawImage(liveCanvas, 0, 0);
                sctx.restore();
              }
              return scratch;
            }
          }
          return baseCanvas;
        },
      });

      dctx.drawImage(composited, 0, 0, docW, docH);
    } else if (canUseStaticStackCache && activeLayer) {
      let cacheKey = `${stackCacheVersionRef.current}|${width}x${height}|${activeId}|`;
      let hasBelow = false;
      let hasAbove = false;
      for (let li = 0; li < currentLayers.length; li++) {
        const l = currentLayers[li];
        if (l.visible) {
          if (li < activeIdx) hasBelow = true;
          else if (li > activeIdx) hasAbove = true;
        }
        cacheKey += `${l.id}:${l.visible ? 1 : 0}:${l.opacity}:${l.blendMode}:${l.clipped ? 1 : 0},`;
      }

      if (stackCacheKeyRef.current !== cacheKey) {
        const ensureCache = (ref: React.MutableRefObject<HTMLCanvasElement | null>) => {
          if (!ref.current) {
            ref.current = createOffscreenCanvas(width, height);
          } else if (ref.current.width !== width || ref.current.height !== height) {
            ref.current.width = width;
            ref.current.height = height;
          }
          return ref.current;
        };

        const renderRange = (target: HTMLCanvasElement, startIdx: number, endIdx: number) => {
          const rctx = target.getContext('2d');
          if (!rctx) return;
          rctx.setTransform(1, 0, 0, 1, 0, 0);
          rctx.clearRect(0, 0, width, height);
          let cBase: HTMLCanvasElement | null = null;
          let cBaseVis = false;
          for (let li = startIdx; li < endIdx; li++) {
            const l = currentLayers[li];
            const lc = layerCanvasesRef.current.get(l.id);
            if (!lc) continue;
            const clipped = Boolean(l.clipped && li > 0);
            if (!clipped) {
              cBase = lc;
              cBaseVis = l.visible;
              if (!l.visible) continue;
              rctx.save();
              rctx.globalCompositeOperation = l.blendMode;
              rctx.globalAlpha = l.opacity;
              rctx.drawImage(lc, 0, 0);
              rctx.restore();
            } else if (l.visible && cBaseVis && cBase && clipScratch) {
              const cctx = clipScratch.getContext('2d');
              if (!cctx) continue;
              cctx.setTransform(1, 0, 0, 1, 0, 0);
              cctx.clearRect(0, 0, width, height);
              cctx.globalCompositeOperation = 'source-over';
              cctx.globalAlpha = 1;
              cctx.drawImage(lc, 0, 0);
              cctx.globalCompositeOperation = 'destination-in';
              cctx.drawImage(cBase, 0, 0);
              rctx.save();
              rctx.globalCompositeOperation = l.blendMode;
              rctx.globalAlpha = l.opacity;
              rctx.drawImage(clipScratch, 0, 0);
              rctx.restore();
            }
          }
        };

        if (hasBelow) renderRange(ensureCache(belowStackCacheRef), 0, activeIdx);
        if (hasAbove) renderRange(ensureCache(aboveStackCacheRef), activeIdx + 1, currentLayers.length);
        stackCacheKeyRef.current = cacheKey;
      }

      if (hasBelow && belowStackCacheRef.current) {
        dctx.drawImage(belowStackCacheRef.current, 0, 0, docW, docH);
      }

      const activeCanvas = layerCanvasesRef.current.get(activeLayer.id);
      if (activeCanvas && activeLayer.visible) {
        let sourceToDraw: HTMLCanvasElement = activeCanvas;
        let drawLiveDirectly = false;
        let drawFluidDirectly = false;
        const hasLiveStroke = Boolean((session || hasLiveVectorStroke) && liveCanvas);
        if (hasLiveStroke || hasLiveWcFluid) {
          const canDirectComposite =
            activeLayer.opacity >= 0.999 &&
            activeLayer.blendMode === 'source-over' &&
            !activeLayer.alphaLock &&
            !selectionRegionRef.current &&
            !hasLiveWcFluid &&
            session?.tool !== 'eraser' &&
            session?.tool !== 'water';
          if (canDirectComposite) {
            drawLiveDirectly = hasLiveStroke;
            drawFluidDirectly = hasLiveWcFluid;
          } else if (scratch) {
            const sctx = scratch.getContext('2d');
            if (sctx) {
              sctx.setTransform(1, 0, 0, 1, 0, 0);
              sctx.clearRect(0, 0, width, height);
              sctx.globalCompositeOperation = 'source-over';
              sctx.globalAlpha = 1;
              sctx.drawImage(activeCanvas, 0, 0);
              if (hasLiveWcFluid && wcSimNow) {
                sctx.save();
                if (selectionRegionRef.current) {
                  applySelectionClip(sctx, selectionRegionRef.current, width, height);
                }
                sctx.imageSmoothingEnabled = true;
                sctx.imageSmoothingQuality = 'high';
                sctx.globalCompositeOperation = activeLayer.alphaLock ? 'source-atop' : 'multiply';
                sctx.globalAlpha = 1;
                sctx.drawImage(wcSimNow.pigmentCanvas, 0, 0, width, height);
                sctx.restore();
              }
              if (hasLiveStroke && liveCanvas) {
                sctx.save();
                if (selectionRegionRef.current) {
                  applySelectionClip(sctx, selectionRegionRef.current, width, height);
                }
                if (session?.tool === 'eraser') {
                  sctx.globalCompositeOperation = 'destination-out';
                  sctx.globalAlpha = session.opacity;
                } else if (session?.waterLiftMode) {
                  sctx.globalCompositeOperation = 'destination-out';
                  sctx.globalAlpha = clamp(session.opacity * 0.56, 0.08, 0.82);
                } else if (session?.clearWaterMode) {
                  sctx.globalCompositeOperation = 'source-over';
                  sctx.globalAlpha = Math.min(0.14, session.opacity * 0.18);
                } else if (session?.tool === 'water') {
                  sctx.globalCompositeOperation = activeLayer.alphaLock ? 'source-atop' : 'multiply';
                  sctx.globalAlpha = session.opacity;
                } else {
                  sctx.globalCompositeOperation = activeLayer.alphaLock ? 'source-atop' : 'source-over';
                  sctx.globalAlpha = session ? session.opacity : 1;
                }
                sctx.drawImage(liveCanvas, 0, 0);
                sctx.restore();
              }
              sourceToDraw = scratch;
            }
          }
        }
        dctx.save();
        dctx.globalCompositeOperation = activeLayer.blendMode;
        dctx.globalAlpha = activeLayer.opacity;
        dctx.drawImage(sourceToDraw, 0, 0, docW, docH);
        if (drawFluidDirectly && wcSimNow) {
          dctx.imageSmoothingEnabled = true;
          dctx.imageSmoothingQuality = 'high';
          dctx.globalAlpha = 1;
          dctx.drawImage(wcSimNow.pigmentCanvas, 0, 0, docW, docH);
        }
        if (drawLiveDirectly && liveCanvas) {
          dctx.globalAlpha = session
            ? session.clearWaterMode
              ? Math.min(0.14, session.opacity * 0.18)
              : session.opacity
            : 1;
          dctx.drawImage(liveCanvas, 0, 0, docW, docH);
        }
        dctx.restore();
      }

      if (hasAbove && aboveStackCacheRef.current) {
        dctx.drawImage(aboveStackCacheRef.current, 0, 0, docW, docH);
      }
    } else {
      let clipBaseCanvas: HTMLCanvasElement | null = null;
      let clipBaseVisible = false;

      for (let li = 0; li < currentLayers.length; li++) {
        const layer = currentLayers[li];
        const layerCanvas = layerCanvasesRef.current.get(layer.id);
        if (!layerCanvas) continue;

        const isClippedLayer = Boolean(layer.clipped && li > 0);
        let sourceToDraw: HTMLCanvasElement = layerCanvas;
        let drawLiveDirectly = false;
        let drawFluidDirectly = false;
        const fxPreview = effectsPreviewMapRef.current.get(layer.id);
        const hasLiveStrokeOnLayer = Boolean((session || hasLiveVectorStroke) && liveCanvas);
        const hasFluidOnLayer = layer.id === activeId && hasLiveWcFluid;

        if (fxPreview) {
          sourceToDraw = fxPreview;
        } else if (activeTransform && activeTransform.layerId === layer.id && tfPreview) {
          sourceToDraw = tfPreview;
        } else if (layer.id === activeId && (hasLiveStrokeOnLayer || hasFluidOnLayer)) {
          const hasClippedChildrenAbove =
            !isClippedLayer &&
            li + 1 < currentLayers.length &&
            Boolean(currentLayers[li + 1]?.clipped);
          const canDirectComposite =
            !isClippedLayer &&
            !hasClippedChildrenAbove &&
            layer.opacity >= 0.999 &&
            layer.blendMode === 'source-over' &&
            !layer.alphaLock &&
            !selectionRegionRef.current &&
            !hasFluidOnLayer &&
            session?.tool !== 'eraser' &&
            session?.tool !== 'water';

          if (canDirectComposite) {
            drawLiveDirectly = hasLiveStrokeOnLayer;
            drawFluidDirectly = hasFluidOnLayer;
          } else if (scratch) {
            const sctx = scratch.getContext('2d');
            if (sctx) {
              sctx.setTransform(1, 0, 0, 1, 0, 0);
              sctx.clearRect(0, 0, width, height);
              sctx.globalCompositeOperation = 'source-over';
              sctx.globalAlpha = 1;
              sctx.drawImage(layerCanvas, 0, 0);

              if (hasFluidOnLayer && wcSimNow) {
                sctx.save();
                if (selectionRegionRef.current) {
                  applySelectionClip(sctx, selectionRegionRef.current, width, height);
                }
                sctx.imageSmoothingEnabled = true;
                sctx.imageSmoothingQuality = 'high';
                sctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'multiply';
                sctx.globalAlpha = 1;
                sctx.drawImage(wcSimNow.pigmentCanvas, 0, 0, width, height);
                sctx.restore();
              }
              if (hasLiveStrokeOnLayer && liveCanvas) {
                sctx.save();
                if (selectionRegionRef.current) {
                  applySelectionClip(sctx, selectionRegionRef.current, width, height);
                }
                if (session?.tool === 'eraser') {
                  sctx.globalCompositeOperation = 'destination-out';
                  sctx.globalAlpha = session.opacity;
                } else if (session?.waterLiftMode) {
                  sctx.globalCompositeOperation = 'destination-out';
                  sctx.globalAlpha = clamp(session.opacity * 0.56, 0.08, 0.82);
                } else if (session?.clearWaterMode) {
                  sctx.globalCompositeOperation = 'source-over';
                  sctx.globalAlpha = Math.min(0.14, session.opacity * 0.18);
                } else if (session?.tool === 'water') {
                  sctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'multiply';
                  sctx.globalAlpha = session.opacity;
                } else {
                  sctx.globalCompositeOperation = layer.alphaLock ? 'source-atop' : 'source-over';
                  sctx.globalAlpha = session ? session.opacity : 1;
                }
                sctx.drawImage(liveCanvas, 0, 0);
                sctx.restore();
              }
              sourceToDraw = scratch;
            }
          }
        }

        if (!isClippedLayer) {
          clipBaseCanvas = sourceToDraw;
          clipBaseVisible = layer.visible;
          if (!layer.visible) continue;

          // Page Assist Onion Skin: faintly ghost the previous page right under the active page
          if (
            li === activeIdx &&
            pageAssistEnabledRef.current &&
            pageAssistOnionSkinRef.current &&
            activeIdx > 0
          ) {
            const prevPageIdx = activeIdx - 1;
            const prevLayer = currentLayers[prevPageIdx];
            const prevIsPinnedBg = pageAssistBgPinnedRef.current && prevPageIdx === 0;
            if (prevLayer && !prevLayer.visible && !prevIsPinnedBg) {
              const prevCanvas = layerCanvasesRef.current.get(prevLayer.id);
              if (prevCanvas) {
                dctx.save();
                dctx.globalCompositeOperation = 'source-over';
                dctx.globalAlpha = 0.22;
                dctx.drawImage(prevCanvas, 0, 0, docW, docH);
                dctx.restore();
              }
            }
          }

          // Animation Assist Multi-Frame Onion Skinning (red previous frames, green next frames)
          if (
            li === activeIdx &&
            animationAssistEnabledRef.current &&
            animationOnionRef.current.enabled
          ) {
            const onion = animationOnionRef.current;
            const drawOnionGhost = (targetIdx: number, tintHex: string, step: number) => {
              if (targetIdx < 0 || targetIdx >= currentLayers.length) return;
              if (animationBgPinnedRef.current && targetIdx === 0) return;
              const targetLayer = currentLayers[targetIdx];
              if (!targetLayer || targetLayer.visible) return;
              const frameCanvas = layerCanvasesRef.current.get(targetLayer.id);
              if (!frameCanvas) return;

              const ghostAlpha = clamp(onion.opacity / step, 0.06, 0.72);
              if (onion.colorTint) {
                let scratchOnion = onionScratchRef.current;
                if (!scratchOnion || scratchOnion.width !== width || scratchOnion.height !== height) {
                  scratchOnion = createOffscreenCanvas(width, height);
                  onionScratchRef.current = scratchOnion;
                }
                const octx = scratchOnion.getContext('2d');
                if (octx) {
                  octx.setTransform(1, 0, 0, 1, 0, 0);
                  octx.clearRect(0, 0, width, height);
                  octx.globalCompositeOperation = 'source-over';
                  octx.globalAlpha = 1;
                  octx.drawImage(frameCanvas, 0, 0);
                  octx.globalCompositeOperation = 'source-in';
                  octx.fillStyle = tintHex;
                  octx.fillRect(0, 0, width, height);
                  octx.globalCompositeOperation = 'source-over';

                  dctx.save();
                  dctx.globalCompositeOperation = 'source-over';
                  dctx.globalAlpha = ghostAlpha;
                  dctx.drawImage(scratchOnion, 0, 0, docW, docH);
                  dctx.restore();
                }
              } else {
                dctx.save();
                dctx.globalCompositeOperation = 'source-over';
                dctx.globalAlpha = ghostAlpha;
                dctx.drawImage(frameCanvas, 0, 0, docW, docH);
                dctx.restore();
              }
            };

            for (let step = onion.frameCount; step >= 1; step -= 1) {
              drawOnionGhost(activeIdx - step, '#F87171', step);
            }
            for (let step = onion.frameCount; step >= 1; step -= 1) {
              drawOnionGhost(activeIdx + step, '#34D399', step);
            }
          }

          dctx.save();
          dctx.globalCompositeOperation = layer.blendMode;
          dctx.globalAlpha = layer.opacity;
          dctx.drawImage(sourceToDraw, 0, 0, docW, docH);
          if (drawFluidDirectly && wcSimNow) {
            dctx.imageSmoothingEnabled = true;
            dctx.imageSmoothingQuality = 'high';
            dctx.globalAlpha = 1;
            dctx.drawImage(wcSimNow.pigmentCanvas, 0, 0, docW, docH);
          }
          if (drawLiveDirectly && liveCanvas) {
            dctx.globalAlpha = session
              ? session.clearWaterMode
                ? Math.min(0.14, session.opacity * 0.18)
                : session.opacity
              : 1;
            dctx.drawImage(liveCanvas, 0, 0, docW, docH);
          }
          dctx.restore();
        } else {
          if (!layer.visible || !clipBaseVisible || !clipBaseCanvas || !clipScratch) continue;
          const cctx = clipScratch.getContext('2d');
          if (!cctx) continue;
          cctx.setTransform(1, 0, 0, 1, 0, 0);
          cctx.clearRect(0, 0, width, height);
          cctx.globalCompositeOperation = 'source-over';
          cctx.globalAlpha = 1;
          cctx.drawImage(sourceToDraw, 0, 0, width, height);
          cctx.globalCompositeOperation = 'destination-in';
          cctx.drawImage(clipBaseCanvas, 0, 0, width, height);

          dctx.save();
          dctx.globalCompositeOperation = layer.blendMode;
          dctx.globalAlpha = layer.opacity;
          dctx.drawImage(clipScratch, 0, 0, docW, docH);
          dctx.restore();
        }
      }
    }

    // Procreate / DrifterStudio-style dual-pass paper tooth over artwork layers (Multiply + Color Burn + Soft Light relief)
    if (backgroundRef.current !== 'transparent' && paperTextureRef.current !== 'smooth') {
      drawWatercolorPaperTopPass(
        dctx,
        paperTextureRef.current,
        backgroundRef.current,
        docW,
        docH,
        paperTextureStrengthRef.current,
        Math.max(0.25, vp.scale * 0.85),
        isInteracting,
        paperReliefEnabledRef.current ? paperReliefIntensityRef.current : 0
      );
    }

    // Stage-only damp paper sheen (shows wet zones for Wet-on-Wet painting; never baked into layers/exports)
    if (hasLiveWcWater && wcSimNow) {
      dctx.save();
      dctx.imageSmoothingEnabled = true;
      dctx.imageSmoothingQuality = 'high';
      dctx.globalAlpha = isDarkTheme ? 0.16 : 0.13;
      dctx.drawImage(wcSimNow.waterCanvas, 0, 0, docW, docH);
      dctx.restore();
    }

    // Zero-commit predicted ink extension (getPredictedEvents) for sub-10ms perceived latency
    if (session && predictedPointsRef.current.length > 0) {
      renderPredictedStrokeTip(dctx, session, predictedPointsRef.current, vp.scale);
    }

    // Partner's real-time in-progress stroke preview
    if (collabPartnerLiveRef.current && collabLiveCanvasRef.current) {
      dctx.drawImage(collabLiveCanvasRef.current, 0, 0, docW, docH);
    }

    // Draw reference trace overlay OVER paint layers (ghosted) if selected
    if (referenceRef.current?.placement === 'over') {
      drawTraceReference();
    }

    dctx.restore();

    // Crisp hairline document border matching WebGL2 overlay
    const docBorderColor =
      document.documentElement.dataset.theme === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(20, 20, 24, 0.14)';
    dctx.strokeStyle = docBorderColor;
    dctx.lineWidth = 1;
    dctx.strokeRect(-0.5, -0.5, docW + 1, docH + 1);
    dctx.restore();
  }, [ensureDisplayBuffer, ensureDocumentBuffers]);

  const scheduleComposite = useCallback(() => {
    if (!rafPendingRef.current) {
      rafPendingRef.current = true;
      requestAnimationFrame(compositeNow);
    }
  }, [compositeNow]);

  useEffect(() => {
    scheduleComposite();
  }, [hasWetPaint, scheduleComposite]);

  const commitViewport = useCallback(
    (next: ViewportTransform, immediate = false) => {
      const stageRect = stageRectRef.current;
      const stageW = stageRect.width > 0 ? stageRect.width : stageRef.current?.clientWidth ?? 0;
      const stageH = stageRect.height > 0 ? stageRect.height : stageRef.current?.clientHeight ?? 0;
      const { width: docW, height: docH } = canvasSizeRef.current;
      const clamped = clampViewportToStage(next, docW, docH, stageW, stageH);

      viewportRef.current = clamped;
      scheduleComposite();
      if (immediate) {
        if (viewportSyncTimerRef.current !== null) {
          window.clearTimeout(viewportSyncTimerRef.current);
          viewportSyncTimerRef.current = null;
        }
        viewportSyncLastMsRef.current = performance.now();
        setViewport(clamped);
        return;
      }
      // Never force full-App React re-renders mid-pinch or mid-drag; pointerup commits immediately
      if (pinchStateRef.current.active || spacePanRef.current.dragging) {
        return;
      }
      if (viewportSyncTimerRef.current !== null) {
        window.clearTimeout(viewportSyncTimerRef.current);
      }
      viewportSyncTimerRef.current = window.setTimeout(() => {
        viewportSyncTimerRef.current = null;
        viewportSyncLastMsRef.current = performance.now();
        setViewport(viewportRef.current);
      }, 240);
    },
    [scheduleComposite]
  );

  // Mount WebGL2 sparse 256×256 tiled compositor with instant Canvas2D fallback on context loss
  // and automatic tile re-upload when Android WebView restores the GPU context.
  useEffect(() => {
    const glCanvas = webglDisplayCanvasRef.current;
    if (!glCanvas) return;
    const renderer = new WebGLTiledRenderer(glCanvas, {
      onContextLost: () => {
        if (glCanvas.style.visibility !== 'hidden') {
          glCanvas.style.visibility = 'hidden';
        }
        scheduleComposite();
      },
      onContextRestored: () => {
        scheduleComposite();
      },
    });
    webglRendererRef.current = renderer.isAvailable() ? renderer : null;
    return () => {
      renderer.dispose();
      if (webglRendererRef.current === renderer) {
        webglRendererRef.current = null;
      }
    };
  }, [scheduleComposite]);

  // Reset docked layout & playback status immediately when the Follow-Along Video player unmounts
  useEffect(() => {
    if (!videosOpen) {
      setVideoDockLayout({ mode: 'float', width: 0, active: false });
      setVideoStatus((prev) => (prev.isPlaying ? { ...prev, isPlaying: false } : prev));
    }
  }, [videosOpen]);

  const computeFitViewport = useCallback((w: number, h: number): ViewportTransform => {
    const stage = stageRef.current;
    const vw = stage ? stage.clientWidth : window.innerWidth;
    const vh = stage ? stage.clientHeight : window.innerHeight;
    const profile = adaptiveProfileRef.current;
    const padX = profile.canvasPadX;
    const padY = profile.canvasPadY;
    const availW = Math.max(140, vw - padX);
    const availH = Math.max(140, vh - padY);
    const scale = clamp(Math.min(availW / w, availH / h), 0.08, 1.5);
    const x = Math.round((vw - w * scale) / 2);
    const y = Math.round((vh - h * scale) / 2);
    return { x, y, scale, rotation: 0 };
  }, []);

  const fitCanvasToViewport = useCallback(
    (w: number, h: number) => {
      const next = computeFitViewport(w, h);
      commitViewport(next, true);
    },
    [commitViewport, computeFitViewport]
  );

  const handleZoomStep = useCallback(
    (factor: number) => {
      const stage = stageRef.current;
      const cx = stage ? stage.clientWidth * 0.5 : window.innerWidth * 0.5;
      const cy = stage ? stage.clientHeight * 0.5 : window.innerHeight * 0.5;
      const vp = viewportRef.current;
      const nextScale = clamp(vp.scale * factor, MIN_SCALE, MAX_SCALE);
      const next = transformViewportAroundFocal(vp, cx, cy, cx, cy, nextScale, vp.rotation || 0);
      preQuickPinchViewportRef.current = null;
      commitViewport(next, true);
    },
    [commitViewport]
  );

  const handleRotateStep = useCallback(
    (deltaDeg: number) => {
      const stage = stageRef.current;
      const cx = stage ? stage.clientWidth * 0.5 : window.innerWidth * 0.5;
      const cy = stage ? stage.clientHeight * 0.5 : window.innerHeight * 0.5;
      const vp = viewportRef.current;
      const nextRot = normalizeAngleRad((vp.rotation || 0) + (deltaDeg * Math.PI) / 180);
      const snappedRot = Math.abs(nextRot) < 0.02 ? 0 : nextRot;
      const next = transformViewportAroundFocal(vp, cx, cy, cx, cy, vp.scale, snappedRot);
      preQuickPinchViewportRef.current = null;
      commitViewport(next, true);
      showToast(`Canvas ${Math.round((snappedRot * 180) / Math.PI)}°`);
    },
    [commitViewport, showToast]
  );

  const handleResetRotation = useCallback(() => {
    const stage = stageRef.current;
    const cx = stage ? stage.clientWidth * 0.5 : window.innerWidth * 0.5;
    const cy = stage ? stage.clientHeight * 0.5 : window.innerHeight * 0.5;
    const vp = viewportRef.current;
    if ((vp.rotation || 0) === 0) return;
    const next = transformViewportAroundFocal(vp, cx, cy, cx, cy, vp.scale, 0);
    commitViewport(next, true);
    showToast('Rotation Reset 0°');
  }, [commitViewport, showToast]);

  const buildArtworkThumbnail = useCallback((): string | undefined => {
    try {
      const { width, height } = canvasSizeRef.current;
      const maxDim = 340;
      const ratio = Math.min(maxDim / Math.max(1, width), maxDim / Math.max(1, height));
      const tw = Math.max(40, Math.round(width * ratio));
      const th = Math.max(40, Math.round(height * ratio));
      if (!thumbCanvasRef.current) {
        thumbCanvasRef.current = createOffscreenCanvas(tw, th);
      } else if (thumbCanvasRef.current.width !== tw || thumbCanvasRef.current.height !== th) {
        thumbCanvasRef.current.width = tw;
        thumbCanvasRef.current.height = th;
      }
      if (!thumbClipCanvasRef.current) {
        thumbClipCanvasRef.current = createOffscreenCanvas(tw, th);
      } else if (
        thumbClipCanvasRef.current.width !== tw ||
        thumbClipCanvasRef.current.height !== th
      ) {
        thumbClipCanvasRef.current.width = tw;
        thumbClipCanvasRef.current.height = th;
      }
      const thumb = thumbCanvasRef.current;
      const tctx = thumb.getContext('2d');
      if (!tctx) return undefined;
      tctx.setTransform(1, 0, 0, 1, 0, 0);
      tctx.fillStyle = backgroundRef.current === 'transparent' ? '#24242A' : backgroundRef.current;
      tctx.fillRect(0, 0, tw, th);
      if (backgroundRef.current !== 'transparent' && paperTextureRef.current !== 'smooth') {
        drawPaperTextureOverlay(
          tctx,
          paperTextureRef.current,
          backgroundRef.current,
          tw,
          th,
          Math.min(0.9, paperTextureStrengthRef.current * 0.72),
          0.45
        );
      }
      if (hasPhase2StackFeatures(layersRef.current, layerGroupsRef.current)) {
        const layersList = layersRef.current;
        const groupsList = layerGroupsRef.current;
        const groupMap = new Map(groupsList.map((g) => [g.id, g]));
        const docThumb = createOffscreenCanvas(tw, th);
        const groupThumb = createOffscreenCanvas(tw, th);
        const clipBaseThumb = createOffscreenCanvas(tw, th);
        const clipChildThumb = createOffscreenCanvas(tw, th);
        try {
          const dtCtx = docThumb.getContext('2d');
          const gtCtx = groupThumb.getContext('2d');
          const cbCtx = clipBaseThumb.getContext('2d');
          const ccCtx = clipChildThumb.getContext('2d');
          const drawSliceThumb = (
            destCanvas: HTMLCanvasElement,
            destCtx: CanvasRenderingContext2D,
            startIdx: number,
            endIdx: number
          ) => {
            let li = startIdx;
            while (li < endIdx) {
              const layer = layersList[li];
              const isAdj = layer.kind === 'adjustment' && Boolean(layer.adjustment);
              const isClipped = Boolean(layer.clipped && li > startIdx);
              if (isAdj && !isClipped) {
                if (layer.visible && layer.adjustment && layer.opacity > 0.002) {
                  const adjOpacity = layer.blendMode === 'source-over' ? layer.opacity : 1;
                  const adjusted = runGpuAdjustmentShader(destCanvas, layer.adjustment, adjOpacity);
                  destCtx.save();
                  destCtx.setTransform(1, 0, 0, 1, 0, 0);
                  if (layer.blendMode === 'source-over') {
                    destCtx.globalCompositeOperation = 'copy';
                    destCtx.globalAlpha = 1;
                  } else {
                    destCtx.globalCompositeOperation = layer.blendMode;
                    destCtx.globalAlpha = layer.opacity;
                  }
                  destCtx.drawImage(adjusted, 0, 0, tw, th);
                  destCtx.restore();
                }
                li += 1;
                continue;
              }
              let clipEnd = li + 1;
              while (clipEnd < endIdx && Boolean(layersList[clipEnd].clipped)) {
                clipEnd += 1;
              }
              const baseCanvas = layerCanvasesRef.current.get(layer.id) ?? null;
              if (!layer.visible || !baseCanvas) {
                li = clipEnd;
                continue;
              }
              const hasClips = clipEnd > li + 1;
              if (!hasClips || !cbCtx || !ccCtx) {
                destCtx.save();
                destCtx.globalCompositeOperation = layer.blendMode;
                destCtx.globalAlpha = layer.opacity;
                destCtx.drawImage(baseCanvas, 0, 0, tw, th);
                destCtx.restore();
                li = clipEnd;
                continue;
              }
              cbCtx.setTransform(1, 0, 0, 1, 0, 0);
              cbCtx.clearRect(0, 0, tw, th);
              cbCtx.globalCompositeOperation = 'source-over';
              cbCtx.globalAlpha = 1;
              cbCtx.drawImage(baseCanvas, 0, 0, tw, th);
              for (let ci = li + 1; ci < clipEnd; ci++) {
                const child = layersList[ci];
                if (!child.visible || child.opacity <= 0.002) continue;
                if (child.kind === 'adjustment' && child.adjustment) {
                  const adjusted = runGpuAdjustmentShader(clipBaseThumb, child.adjustment, child.opacity);
                  cbCtx.save();
                  cbCtx.setTransform(1, 0, 0, 1, 0, 0);
                  cbCtx.globalCompositeOperation = 'source-atop';
                  cbCtx.globalAlpha = 1;
                  cbCtx.drawImage(adjusted, 0, 0, tw, th);
                  cbCtx.restore();
                } else {
                  const childCanvas = layerCanvasesRef.current.get(child.id);
                  if (!childCanvas) continue;
                  ccCtx.setTransform(1, 0, 0, 1, 0, 0);
                  ccCtx.clearRect(0, 0, tw, th);
                  ccCtx.globalCompositeOperation = 'source-over';
                  ccCtx.globalAlpha = 1;
                  ccCtx.drawImage(childCanvas, 0, 0, tw, th);
                  ccCtx.globalCompositeOperation = 'destination-in';
                  ccCtx.drawImage(baseCanvas, 0, 0, tw, th);
                  cbCtx.save();
                  cbCtx.globalCompositeOperation = child.blendMode;
                  cbCtx.globalAlpha = child.opacity;
                  cbCtx.drawImage(clipChildThumb, 0, 0, tw, th);
                  cbCtx.restore();
                }
              }
              destCtx.save();
              destCtx.globalCompositeOperation = layer.blendMode;
              destCtx.globalAlpha = layer.opacity;
              destCtx.drawImage(clipBaseThumb, 0, 0, tw, th);
              destCtx.restore();
              li = clipEnd;
            }
          };

          if (dtCtx) {
            let li = 0;
            while (li < layersList.length) {
              const gid = layersList[li].groupId ?? null;
              const groupMeta = gid ? groupMap.get(gid) ?? null : null;
              if (!groupMeta) {
                let runEnd = li + 1;
                while (
                  runEnd < layersList.length &&
                  !(layersList[runEnd].groupId && groupMap.has(layersList[runEnd].groupId!))
                ) {
                  runEnd += 1;
                }
                drawSliceThumb(docThumb, dtCtx, li, runEnd);
                li = runEnd;
                continue;
              }
              let runEnd = li + 1;
              while (runEnd < layersList.length && layersList[runEnd].groupId === gid) {
                runEnd += 1;
              }
              if (groupMeta.visible && groupMeta.opacity > 0.002 && gtCtx) {
                gtCtx.setTransform(1, 0, 0, 1, 0, 0);
                gtCtx.clearRect(0, 0, tw, th);
                drawSliceThumb(groupThumb, gtCtx, li, runEnd);
                if (groupMeta.maskEnabled) {
                  const maskCanvas = groupMaskCanvasesRef.current.get(groupMeta.id);
                  if (maskCanvas) {
                    gtCtx.save();
                    gtCtx.setTransform(1, 0, 0, 1, 0, 0);
                    gtCtx.globalCompositeOperation = groupMeta.maskInverted
                      ? 'destination-out'
                      : 'destination-in';
                    gtCtx.globalAlpha = 1;
                    gtCtx.drawImage(maskCanvas, 0, 0, tw, th);
                    gtCtx.restore();
                  }
                }
                dtCtx.save();
                dtCtx.globalCompositeOperation = groupMeta.blendMode;
                dtCtx.globalAlpha = groupMeta.opacity;
                dtCtx.drawImage(groupThumb, 0, 0, tw, th);
                dtCtx.restore();
              }
              li = runEnd;
            }
            tctx.drawImage(docThumb, 0, 0, tw, th);
          }
        } finally {
          docThumb.width = 0;
          docThumb.height = 0;
          groupThumb.width = 0;
          groupThumb.height = 0;
          clipBaseThumb.width = 0;
          clipBaseThumb.height = 0;
          clipChildThumb.width = 0;
          clipChildThumb.height = 0;
        }
      } else {
        let baseThumbCanvas: HTMLCanvasElement | null = null;
        let baseThumbVisible = false;
        const thumbClipBuf = thumbClipCanvasRef.current;
        const tcCtx = thumbClipBuf.getContext('2d');
        for (let li = 0; li < layersRef.current.length; li++) {
          const layer = layersRef.current[li];
          const c = layerCanvasesRef.current.get(layer.id);
          if (!c) continue;
          const isClipped = Boolean(layer.clipped && li > 0);
          if (!isClipped) {
            baseThumbCanvas = c;
            baseThumbVisible = layer.visible;
            if (!layer.visible) continue;
            tctx.save();
            tctx.globalCompositeOperation = layer.blendMode;
            tctx.globalAlpha = layer.opacity;
            tctx.drawImage(c, 0, 0, tw, th);
            tctx.restore();
          } else if (layer.visible && baseThumbVisible && baseThumbCanvas && tcCtx) {
            tcCtx.setTransform(1, 0, 0, 1, 0, 0);
            tcCtx.clearRect(0, 0, tw, th);
            tcCtx.globalCompositeOperation = 'source-over';
            tcCtx.drawImage(c, 0, 0, tw, th);
            tcCtx.globalCompositeOperation = 'destination-in';
            tcCtx.drawImage(baseThumbCanvas, 0, 0, tw, th);
            tctx.save();
            tctx.globalCompositeOperation = layer.blendMode;
            tctx.globalAlpha = layer.opacity;
            tctx.drawImage(thumbClipBuf, 0, 0);
            tctx.restore();
          }
        }
      }
      return thumb.toDataURL('image/jpeg', 0.78);
    } catch {
      return undefined;
    }
  }, []);

  const flushAutosave = useCallback(
    async (force = false) => {
      if (awaitingFirstCanvasSelectionRef.current) return;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      // Never start heavy PNG encoding mid-stroke unless forced (page hide / gallery switch)
      if (!force && (drawingPointerIdRef.current !== null || activePointersRef.current.size > 0)) {
        saveTimerRef.current = window.setTimeout(() => {
          void flushAutosave(false);
        }, AUTOSAVE_DEBOUNCE_MS);
        return;
      }
      if (autosaveInFlightRef.current) {
        autosavePendingRef.current = true;
        return;
      }
      autosaveInFlightRef.current = true;
      autosavePendingRef.current = false;
      try {
        const thumb = buildArtworkThumbnail();
        await saveProjectToIndexedDB(
          canvasSizeRef.current.width,
          canvasSizeRef.current.height,
          backgroundRef.current,
          activeLayerIdRef.current,
          layersRef.current,
          layerCanvasesRef.current,
          referenceRef.current,
          artworkIdRef.current,
          artworkTitleRef.current,
          thumb,
          paperTextureRef.current,
          saveCacheRef.current,
          layerGroupsRef.current,
          groupMaskCanvasesRef.current,
          paperTextureStrengthRef.current
        );
        // Phase 3: Silently mirror human-readable Open Project Package to connected local/cloud folder
        const syncHandle = syncDirHandleRef.current;
        if (syncHandle) {
          const mirrored = await syncOpenProjectToDirectory(
            syncHandle,
            {
              id: artworkIdRef.current,
              title: artworkTitleRef.current,
              width: canvasSizeRef.current.width,
              height: canvasSizeRef.current.height,
              background: backgroundRef.current,
              paperTexture: paperTextureRef.current,
              paperTextureStrength: paperTextureStrengthRef.current,
              activeLayerId: activeLayerIdRef.current,
              layers: layersRef.current,
              layerCanvases: layerCanvasesRef.current,
              layerGroups: layerGroupsRef.current,
              groupMaskCanvases: groupMaskCanvasesRef.current,
              thumbnailDataUrl: thumb,
            },
            false
          );
          if (mirrored) {
            setFolderSync((prev) => ({ ...prev, lastSyncedAt: Date.now() }));
          }
        }
      } catch {
        // Ignore private browsing quota errors
      } finally {
        autosaveInFlightRef.current = false;
        if (autosavePendingRef.current) {
          autosavePendingRef.current = false;
          if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = window.setTimeout(() => {
            void flushAutosave(false);
          }, AUTOSAVE_DEBOUNCE_MS);
        }
      }
    },
    [buildArtworkThumbnail]
  );

  const scheduleAutosave = useCallback(() => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void flushAutosave(false);
    }, AUTOSAVE_DEBOUNCE_MS);
  }, [flushAutosave]);

  const bakeWatercolorSimToLayer = useCallback(
    (dryAfterBake = false) => {
      if (wcSimRafRef.current !== null) {
        cancelAnimationFrame(wcSimRafRef.current);
        wcSimRafRef.current = null;
      }
      const sim = wcSimRef.current;
      if (!sim || !sim.hasVisualPigment()) {
        if (dryAfterBake) {
          clearWetPaintCanvas();
          scheduleComposite();
        }
        return;
      }

      const targetLayerId = sim.layerId ?? activeLayerIdRef.current;
      const targetCanvas = layerCanvasesRef.current.get(targetLayerId);
      const targetLayer = layersRef.current.find((l) => l.id === targetLayerId);
      const dirty = sim.getVisualDirtyRectDoc();
      const { width, height } = canvasSizeRef.current;

      if (targetCanvas && targetLayer && dirty) {
        const tctx = targetCanvas.getContext('2d', { willReadFrequently: true });
        if (tctx) {
          const before = tctx.getImageData(dirty.x, dirty.y, dirty.w, dirty.h);
          tctx.save();
          if (selectionRegionRef.current) {
            applySelectionClip(tctx, selectionRegionRef.current, width, height);
          }
          tctx.imageSmoothingEnabled = true;
          tctx.imageSmoothingQuality = 'high';
          tctx.globalCompositeOperation = targetLayer.alphaLock ? 'source-atop' : 'multiply';
          tctx.globalAlpha = 1;
          tctx.drawImage(sim.pigmentCanvas, 0, 0, sim.width, sim.height, 0, 0, width, height);
          tctx.restore();

          if (!dryAfterBake) {
            // Preserve the baked bloom in wetPaintCanvasRef so Clear Water can still reactivate it before tapping Dry
            const wetCanvas = ensureWetPaintCanvas(width, height, targetLayerId);
            const wctx = wetCanvas.getContext('2d', { willReadFrequently: true });
            if (wctx) {
              const s = wetPaintScaleRef.current;
              const dx = dirty.x * s;
              const dy = dirty.y * s;
              const dw = Math.max(1, dirty.w * s);
              const dh = Math.max(1, dirty.h * s);
              wctx.save();
              wctx.imageSmoothingEnabled = true;
              wctx.imageSmoothingQuality = 'high';
              wctx.globalCompositeOperation = targetLayer.alphaLock ? 'source-atop' : 'source-over';
              wctx.globalAlpha = 0.85;
              wctx.drawImage(
                sim.pigmentCanvas,
                0,
                0,
                sim.width,
                sim.height,
                0,
                0,
                wetCanvas.width,
                wetCanvas.height
              );
              wctx.restore();
              syncWetPixelsPatch(wctx, dx - 1, dy - 1, dw + 2, dh + 2);
              hasWetPigmentRef.current = true;
            }
          }

          const tilePatch = captureSparseTilePatch(
            targetLayerId,
            dirty,
            before,
            tctx,
            width,
            height
          );
          if (tilePatch) {
            pushHistory({ type: 'tile-patch', patch: tilePatch });
          } else {
            markLayersDirty([targetLayerId], dirty);
          }
          setThumbnailVersion((v) => v + 1);
          scheduleAutosave();
        }
      }

      sim.clearPigmentOnly();
      if (dryAfterBake) {
        clearWetPaintCanvas();
      }
      scheduleComposite();
    },
    [
      clearWetPaintCanvas,
      ensureWetPaintCanvas,
      markLayersDirty,
      pushHistory,
      scheduleAutosave,
      scheduleComposite,
      syncWetPixelsPatch,
    ]
  );

  wcSimBakeFnRef.current = bakeWatercolorSimToLayer;

  const startWatercolorSimLoop = useCallback(() => {
    if (wcSimRafRef.current !== null) return;
    const simCheck = wcSimRef.current;
    if (simCheck?.isPaused()) return;
    const tick = () => {
      const sim = wcSimRef.current;
      if (!sim || !sim.isActive()) {
        wcSimRafRef.current = null;
        if (sim && !sim.isPaused() && sim.hasVisualPigment() && !strokeSessionRef.current) {
          wcSimBakeFnRef.current(false);
        }
        return;
      }
      const changed = sim.step(2);
      if (changed) {
        scheduleComposite();
      }
      if (sim.isActive()) {
        wcSimRafRef.current = requestAnimationFrame(tick);
      } else {
        wcSimRafRef.current = null;
        if (!sim.isPaused() && sim.hasVisualPigment() && !strokeSessionRef.current) {
          wcSimBakeFnRef.current(false);
        }
      }
    };
    wcSimRafRef.current = requestAnimationFrame(tick);
  }, [scheduleComposite]);

  const handleToggleWcFlowPaused = useCallback(() => {
    const nextPaused = !wcFlowPausedRef.current;
    wcFlowPausedRef.current = nextPaused;
    setWcFlowPaused(nextPaused);
    const sim = wcSimRef.current;
    if (sim) {
      sim.setPaused(nextPaused);
      if (nextPaused && wcSimRafRef.current !== null) {
        cancelAnimationFrame(wcSimRafRef.current);
        wcSimRafRef.current = null;
      } else if (!nextPaused && sim.hasPendingFlow()) {
        startWatercolorSimLoop();
      }
    }
    triggerSPenHaptic(interfacePrefsRef.current.sPenHaptics, 8);
    showToast(
      nextPaused
        ? 'Watercolor flow paused — paint freely, then resume or dry'
        : 'Watercolor flow resumed'
    );
  }, [showToast, startWatercolorSimLoop]);

  useEffect(() => {
    wcSimRef.current?.setPaperTexture(paperTexture);
  }, [paperTexture]);

  useEffect(() => {
    const sim = wcSimRef.current;
    if (sim && sim.layerId && sim.layerId !== activeLayerId && sim.hasVisualPigment()) {
      wcSimBakeFnRef.current(false);
    }
  }, [activeLayerId]);

  useEffect(() => {
    return () => {
      if (wcSimRafRef.current !== null) {
        cancelAnimationFrame(wcSimRafRef.current);
        wcSimRafRef.current = null;
      }
    };
  }, []);

  // Initialize high-res pixel layers & migrate any legacy saved vectorOps cleanly
  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      const galleryList = await listGalleryArtworks();
      if (cancelled) return;
      setGalleryArtworks(galleryList);

      const activeSaved = galleryList
        .filter((a) => !a.deletedAt)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      const mostRecent = activeSaved[0] ?? null;

      let saved = null;
      if (mostRecent) {
        setActiveArtworkId(mostRecent.id);
        artworkIdRef.current = mostRecent.id;
        setArtworkId(mostRecent.id);
        saved = await loadProjectFromIndexedDB(mostRecent.id);
        if (cancelled) return;
      }

      if (saved && saved.layers.length > 0) {
        awaitingFirstCanvasSelectionRef.current = false;
        const { width, height } = saved;
        const map = new Map<string, HTMLCanvasElement>();
        const metas: LayerMeta[] = [];
        resetSaveCache();

        for (const rec of saved.layers) {
          const c = createOffscreenCanvas(width, height);
          try {
            await drawBlobToCanvas(rec.blob, c);
          } catch {
            // Keep blank if decode fails
          }

          let migrated = false;
          // Seamlessly bake any legacy vectorOps into the high-res pixel layer so no art is ever lost
          if (Array.isArray(rec.vectorOps) && rec.vectorOps.length > 0) {
            migrated = true;
            const ctx = c.getContext('2d');
            const scratch = createOffscreenCanvas(width, height);
            const sctx = scratch.getContext('2d');
            if (ctx && sctx) {
              for (const op of rec.vectorOps) {
                sctx.clearRect(0, 0, width, height);
                renderVectorStrokeOp(sctx, op, width, height);
                ctx.save();
                ctx.globalCompositeOperation =
                  op.tool === 'eraser'
                    ? 'destination-out'
                    : op.alphaLock
                    ? 'source-atop'
                    : 'source-over';
                ctx.globalAlpha = op.settings.opacity;
                ctx.drawImage(scratch, 0, 0);
                ctx.restore();
              }
            }
            releaseCanvas(scratch);
          }

          if (!migrated && rec.blob) {
            saveCacheRef.current.layerBlobs.set(rec.id, rec.blob);
          } else {
            saveCacheRef.current.dirtyLayerIds.add(rec.id);
          }

          if (rec.kind === 'vector' && Array.isArray(rec.vectorStrokes) && rec.vectorStrokes.length > 0) {
            renderVectorLayerToCanvas(rec.vectorStrokes, c);
          }
          map.set(rec.id, c);
          metas.push({
            id: rec.id,
            name: rec.name,
            visible: rec.visible,
            opacity: rec.opacity,
            blendMode: rec.blendMode ?? 'source-over',
            alphaLock: rec.alphaLock ?? false,
            clipped: rec.clipped ?? false,
            kind: rec.kind,
            adjustment: rec.adjustment,
            vectorStrokes: rec.vectorStrokes,
            groupId: rec.groupId ?? null,
          });
        }

        // Hydrate Phase 2 Layer Groups & True Group Mask Canvases
        const hydratedGroups: LayerGroupMeta[] = [];
        const hydratedMasks = new Map<string, HTMLCanvasElement>();
        if (Array.isArray(saved.layerGroups)) {
          for (const g of saved.layerGroups) {
            hydratedGroups.push({
              id: g.id,
              name: g.name,
              visible: g.visible,
              opacity: g.opacity,
              blendMode: g.blendMode ?? 'source-over',
              collapsed: g.collapsed ?? false,
              maskEnabled: g.maskEnabled ?? false,
              maskInverted: g.maskInverted ?? false,
            });
            if (g.maskEnabled) {
              const mc = createOffscreenCanvas(width, height);
              const mctx = mc.getContext('2d');
              if (g.maskBlob) {
                try {
                  await drawBlobToCanvas(g.maskBlob, mc);
                } catch {
                  if (mctx) {
                    mctx.fillStyle = '#FFFFFF';
                    mctx.fillRect(0, 0, width, height);
                  }
                }
              } else if (mctx) {
                mctx.fillStyle = '#FFFFFF';
                mctx.fillRect(0, 0, width, height);
              }
              hydratedMasks.set(g.id, mc);
            }
          }
        }

        if (cancelled) return;

        layerCanvasesRef.current = map;
        groupMaskCanvasesRef.current = hydratedMasks;
        layerGroupsRef.current = hydratedGroups;
        ensureDocumentBuffers(width, height);
        canvasSizeRef.current = { width, height };
        layersRef.current = metas;
        const validActive = metas.some((m) => m.id === saved.activeLayerId)
          ? saved.activeLayerId
          : metas[metas.length - 1].id;
        activeLayerIdRef.current = validActive;
        backgroundRef.current = saved.background;
        const loadedTexture: PaperTextureMode = saved.paperTexture ?? 'smooth';
        const loadedStrength = saved.paperTextureStrength ?? 0.75;
        paperTextureRef.current = loadedTexture;
        paperTextureStrengthRef.current = loadedStrength;

        setArtworkTitle(saved.title || 'Untitled Artwork');
        setCanvasSize({ width, height });
        setBackground(saved.background);
        setPaperTexture(loadedTexture);
        setPaperTextureStrength(loadedStrength);
        setLayers(metas);
        setLayerGroups(hydratedGroups);
        setActiveLayerId(validActive);
        setRuler((prev) => ({
          ...prev,
          x1: Math.round(width * 0.2),
          y1: Math.round(height * 0.5),
          x2: Math.round(width * 0.8),
          y2: Math.round(height * 0.5),
        }));

        if (saved.reference && saved.reference.blob) {
          try {
            const refDataUrl = await blobToDataUrl(saved.reference.blob);
            if (!cancelled) {
              setReference({
                id: saved.reference.id,
                name: saved.reference.name,
                dataUrl: refDataUrl,
                naturalWidth: saved.reference.naturalWidth,
                naturalHeight: saved.reference.naturalHeight,
                visible: saved.reference.visible,
                mode: saved.reference.mode,
                placement: saved.reference.placement,
                opacity: saved.reference.opacity,
                x: saved.reference.x,
                y: saved.reference.y,
                scale: saved.reference.scale,
                rotation: saved.reference.rotation,
                flipX: saved.reference.flipX,
                grayscale: saved.reference.grayscale,
                locked: saved.reference.locked,
                editingOnCanvas: false,
              });
            }
          } catch {
            // Ignore malformed saved reference
          }
        }

        setThumbnailVersion((v) => v + 1);
        fitCanvasToViewport(width, height);
        scheduleComposite();
      } else {
        const { width, height } = canvasSizeRef.current;
        const baseCanvas = createOffscreenCanvas(width, height);
        layerCanvasesRef.current.set('layer-base', baseCanvas);
        ensureDocumentBuffers(width, height);
        setRuler((prev) => ({
          ...prev,
          x1: Math.round(width * 0.2),
          y1: Math.round(height * 0.5),
          x2: Math.round(width * 0.8),
          y2: Math.round(height * 0.5),
        }));
        fitCanvasToViewport(width, height);
        scheduleComposite();
        if (activeSaved.length === 0) {
          awaitingFirstCanvasSelectionRef.current = true;
          setGalleryInitialNewPresets(true);
          setGalleryOpen(true);
        }
      }
      setIsLoaded(true);
    };

    init();

    const handleResize = () => {
      syncStageRect();
      scheduleComposite();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') void flushAutosave(true);
    };
    const handlePageHide = () => {
      void flushAutosave(true);
    };

    window.addEventListener('resize', handleResize);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      cancelled = true;
      if (shapeHoldRef.current.rafId !== null) cancelAnimationFrame(shapeHoldRef.current.rafId);
      if (quickShapeRef.current.timerId !== null) window.clearTimeout(quickShapeRef.current.timerId);
      if (rulerTipRafRef.current !== null) cancelAnimationFrame(rulerTipRafRef.current);
      if (viewportSyncTimerRef.current !== null) window.clearTimeout(viewportSyncTimerRef.current);
      if (effectsPreviewRafRef.current !== null) {
        cancelAnimationFrame(effectsPreviewRafRef.current);
        effectsPreviewRafRef.current = null;
      }
      clearEffectsPreviewMap();
      for (const item of toolbarProximityRef.current) {
        item.el.style.opacity = '';
        item.el.style.pointerEvents = '';
      }
      toolbarProximityRef.current = [];
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [
    clearEffectsPreviewMap,
    ensureDocumentBuffers,
    fitCanvasToViewport,
    flushAutosave,
    resetSaveCache,
    scheduleComposite,
    syncStageRect,
  ]);

  // Keep canvas smoothly centered & re-composited whenever the drawing stage resizes (e.g. docking/resizing side video panel)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    lastStageSizeRef.current = { w: stage.clientWidth, h: stage.clientHeight };
    syncStageRect();

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      if (w <= 0 || h <= 0) return;
      const prev = lastStageSizeRef.current;
      if (prev.w > 0 && prev.h > 0 && (prev.w !== w || prev.h !== h)) {
        const dx = (w - prev.w) * 0.5;
        const dy = (h - prev.h) * 0.5;
        const vp = viewportRef.current;
        const nextVp = { ...vp, x: vp.x + dx, y: vp.y + dy };
        commitViewport(nextVp, true);
      }
      lastStageSizeRef.current = { w, h };
      syncStageRect();
      scheduleComposite();
    });

    ro.observe(stage);
    return () => ro.disconnect();
  }, [commitViewport, scheduleComposite, syncStageRect]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => syncStageRect());
    return () => cancelAnimationFrame(raf);
  }, [isLoaded, videoDockLayout.active, videoDockLayout.mode, videoDockLayout.width, syncStageRect]);

  const pendingSavesRef = useRef<{
    toolSettings?: number;
    interfacePrefs?: number;
    floatingLayout?: number;
  }>({});
  const latestPersistRef = useRef({ toolSettings, interfacePrefs, floatingLayout });
  latestPersistRef.current = { toolSettings, interfacePrefs, floatingLayout };

  useEffect(() => {
    if (pendingSavesRef.current.toolSettings) {
      window.clearTimeout(pendingSavesRef.current.toolSettings);
    }
    pendingSavesRef.current.toolSettings = window.setTimeout(() => {
      pendingSavesRef.current.toolSettings = undefined;
      saveToolSettings(latestPersistRef.current.toolSettings);
    }, 300);
  }, [toolSettings]);

  useEffect(() => {
    saveCustomSwatches(swatches);
  }, [swatches]);

  useEffect(() => {
    saveFingerPointer(fingerPointer);
  }, [fingerPointer]);

  useEffect(() => {
    if (pendingSavesRef.current.interfacePrefs) {
      window.clearTimeout(pendingSavesRef.current.interfacePrefs);
    }
    pendingSavesRef.current.interfacePrefs = window.setTimeout(() => {
      pendingSavesRef.current.interfacePrefs = undefined;
      saveInterfacePrefs(latestPersistRef.current.interfacePrefs);
    }, 150);
  }, [interfacePrefs]);

  useEffect(() => {
    if (pendingSavesRef.current.floatingLayout) {
      window.clearTimeout(pendingSavesRef.current.floatingLayout);
    }
    pendingSavesRef.current.floatingLayout = window.setTimeout(() => {
      pendingSavesRef.current.floatingLayout = undefined;
      saveFloatingLayout(latestPersistRef.current.floatingLayout);
    }, 250);
  }, [floatingLayout]);

  useEffect(() => {
    const flushPendingSaves = () => {
      const pending = pendingSavesRef.current;
      if (pending.toolSettings) {
        window.clearTimeout(pending.toolSettings);
        pending.toolSettings = undefined;
        saveToolSettings(latestPersistRef.current.toolSettings);
      }
      if (pending.interfacePrefs) {
        window.clearTimeout(pending.interfacePrefs);
        pending.interfacePrefs = undefined;
        saveInterfacePrefs(latestPersistRef.current.interfacePrefs);
      }
      if (pending.floatingLayout) {
        window.clearTimeout(pending.floatingLayout);
        pending.floatingLayout = undefined;
        saveFloatingLayout(latestPersistRef.current.floatingLayout);
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushPendingSaves();
    };
    window.addEventListener('pagehide', flushPendingSaves);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('pagehide', flushPendingSaves);
      document.removeEventListener('visibilitychange', onVisChange);
      flushPendingSaves();
    };
  }, []);

  // Reset per-layer wet & dry snapshot maps whenever switching active layers
  useEffect(() => {
    dryLayerSnapshotRef.current = null;
    if (wetPaintLayerIdRef.current && wetPaintLayerIdRef.current !== activeLayerId) {
      clearWetPaintCanvas();
    }
  }, [activeLayerId, clearWetPaintCanvas]);

  useEffect(() => {
    try {
      localStorage.setItem(QUICKSHAPE_STORAGE_KEY, String(quickShapeEnabled));
    } catch {
      // Ignore storage errors
    }
  }, [quickShapeEnabled]);

  // Decode reference dataUrl into HTMLImageElement for instant canvas compositing
  useEffect(() => {
    if (!reference?.dataUrl) {
      referenceImgElRef.current = null;
      scheduleComposite();
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      referenceImgElRef.current = img;
      scheduleComposite();
    };
    img.src = reference.dataUrl;
    return () => {
      cancelled = true;
    };
  }, [reference?.dataUrl, scheduleComposite]);

  useEffect(() => {
    scheduleComposite();
  }, [
    layers,
    activeLayerId,
    background,
    paperTexture,
    paperTextureStrength,
    mirrorView,
    viewport,
    transformState,
    reference,
    scheduleComposite,
  ]);

  // Apply Finger Offset Pointer translation when enabled (automatically bypassed for pinpoint S Pen nib)
  const getEffectiveClientPoint = useCallback(
    (clientX: number, clientY: number, pointerType?: string) => {
      if (pointerType === 'pen') return { x: clientX, y: clientY };
      const fp = fingerPointerRef.current;
      if (!fp.enabled) return { x: clientX, y: clientY };
      return { x: clientX + fp.offsetX, y: clientY + fp.offsetY };
    },
    []
  );

  // Auto-hide or proximity-dim floating toolbars while actively drawing
  const updateToolbarProximity = useCallback(
    (tipX: number, tipY: number, fingerX: number, fingerY: number) => {
      if (interfacePrefsRef.current.autoHideWhileDrawing) return;
      const items = toolbarProximityRef.current;
      if (items.length === 0) return;

      const brushSize = toolSettingsRef.current[activeToolRef.current]?.size ?? 12;
      const brushRadiusPx = Math.min(54, brushSize * viewportRef.current.scale * 0.5);
      const INNER_PX = 20;
      const OUTER_PX = 132;
      const MIN_OPACITY = 0.12;

      for (const item of items) {
        const r = item.rect;
        const tipDx = Math.max(r.left - tipX, 0, tipX - r.right);
        const tipDy = Math.max(r.top - tipY, 0, tipY - r.bottom);
        const fingerDx = Math.max(r.left - fingerX, 0, fingerX - r.right);
        const fingerDy = Math.max(r.top - fingerY, 0, fingerY - r.bottom);
        const rawDist = Math.min(Math.hypot(tipDx, tipDy), Math.hypot(fingerDx, fingerDy));
        const dist = Math.max(0, rawDist - brushRadiusPx);

        let nextOpacity = 1;
        if (dist <= INNER_PX) {
          nextOpacity = MIN_OPACITY;
        } else if (dist < OUTER_PX) {
          const t = (dist - INNER_PX) / (OUTER_PX - INNER_PX);
          const smooth = t * t * (3 - 2 * t);
          nextOpacity = MIN_OPACITY + (1 - MIN_OPACITY) * smooth;
        }

        if (Math.abs(item.lastOpacity - nextOpacity) > 0.015) {
          item.lastOpacity = nextOpacity;
          item.el.style.opacity = nextOpacity >= 0.995 ? '' : nextOpacity.toFixed(3);
        }
      }
    },
    []
  );

  const beginToolbarProximity = useCallback(
    (tipX: number, tipY: number, fingerX: number, fingerY: number) => {
      if (toolbarRestoreTimerRef.current !== null) {
        window.clearTimeout(toolbarRestoreTimerRef.current);
        toolbarRestoreTimerRef.current = null;
      }
      const autoHide = interfacePrefsRef.current.autoHideWhileDrawing;
      // If we are still within the rapid-sketch grace window, keep bars invisibly faded with zero DOM churn
      if (autoHide && toolbarProximityRef.current.length > 0) {
        for (const item of toolbarProximityRef.current) {
          item.el.dataset.strokeFaded = '1';
        }
        return;
      }

      const nodes = document.querySelectorAll<HTMLElement>('[data-studio-toolbar]');
      const cached: { el: HTMLElement; rect: DOMRect; lastOpacity: number }[] = [];
      if (autoHide) {
        // Fast path: when Auto-Fade is enabled we never need layout geometry, avoiding
        // any forced synchronous getBoundingClientRect reflow on pen/finger down.
        const emptyRect = new DOMRect(0, 0, 0, 0);
        for (let i = 0; i < nodes.length; i++) {
          const el = nodes[i];
          el.dataset.strokeFaded = '1';
          cached.push({ el, rect: emptyRect, lastOpacity: 0 });
        }
        toolbarProximityRef.current = cached;
        return;
      }

      // Separate read pass (getBoundingClientRect) from write pass (style mutations)
      // when proximity dimming is active.
      const rects: { el: HTMLElement; rect: DOMRect }[] = [];
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          rects.push({ el, rect });
        }
      }
      for (let i = 0; i < rects.length; i++) {
        const { el, rect } = rects[i];
        el.style.pointerEvents = 'none';
        cached.push({ el, rect, lastOpacity: 1 });
      }
      toolbarProximityRef.current = cached;
      updateToolbarProximity(tipX, tipY, fingerX, fingerY);
    },
    [updateToolbarProximity]
  );

  const restoreToolbarProximityNow = useCallback(() => {
    if (toolbarRestoreTimerRef.current !== null) {
      window.clearTimeout(toolbarRestoreTimerRef.current);
      toolbarRestoreTimerRef.current = null;
    }
    const items = toolbarProximityRef.current;
    if (items.length === 0) return;
    for (const item of items) {
      delete item.el.dataset.strokeFaded;
      item.el.style.opacity = '';
      item.el.style.pointerEvents = '';
    }
    toolbarProximityRef.current = [];
  }, []);

  const clearToolbarProximity = useCallback(
    (immediate = false) => {
      if (toolbarProximityRef.current.length === 0) return;
      if (interfacePrefsRef.current.autoHideWhileDrawing && !immediate) {
        if (toolbarRestoreTimerRef.current !== null) {
          window.clearTimeout(toolbarRestoreTimerRef.current);
        }
        // Keep toolbars smoothly faded for a brief grace period between rapid sketching strokes
        toolbarRestoreTimerRef.current = window.setTimeout(() => {
          toolbarRestoreTimerRef.current = null;
          if (drawingPointerIdRef.current === null && activePointersRef.current.size === 0) {
            restoreToolbarProximityNow();
          }
        }, 260);
        return;
      }
      restoreToolbarProximityNow();
    },
    [restoreToolbarProximityNow]
  );

  const clientToCanvas = useCallback((clientX: number, clientY: number) => {
    const cachedRect = stageRectRef.current;
    const rect =
      cachedRect.width > 0
        ? cachedRect
        : stageRef.current
        ? stageRef.current.getBoundingClientRect()
        : { left: 0, top: 0 };
    const pt = clientToCanvasPoint(clientX, clientY, rect, viewportRef.current);
    if (mirrorViewRef.current) {
      return { x: canvasSizeRef.current.width - pt.x, y: pt.y };
    }
    return pt;
  }, []);

  const canvasToClient = useCallback((canvasX: number, canvasY: number) => {
    const cachedRect = stageRectRef.current;
    const rect =
      cachedRect.width > 0
        ? cachedRect
        : stageRef.current
        ? stageRef.current.getBoundingClientRect()
        : { left: 0, top: 0 };
    const x = mirrorViewRef.current ? canvasSizeRef.current.width - canvasX : canvasX;
    return canvasToClientPoint(x, canvasY, rect, viewportRef.current);
  }, []);

  const sampleColorAtClientPoint = useCallback(
    (clientX: number, clientY: number): string | null => {
      const stage = stageRef.current;
      if (!stage) return null;

      const glCanvas = webglDisplayCanvasRef.current;
      const isWebGLActive = Boolean(glCanvas && glCanvas.style.visibility === 'visible');

      // When Canvas2D fallback/Phase-2 is visible on displayCanvas, sample via 1x1 scratch canvas
      // so displayCanvasRef is never demoted with { willReadFrequently: true }.
      if (!isWebGLActive) {
        const display = displayCanvasRef.current;
        if (display) {
          const cachedRect = stageRectRef.current;
          const rect = cachedRect.width > 0 ? cachedRect : stage.getBoundingClientRect();
          const { dpr } = stageMetricsRef.current;
          const px = Math.floor((clientX - rect.left) * dpr);
          const py = Math.floor((clientY - rect.top) * dpr);
          if (px >= 0 && py >= 0 && px < display.width && py < display.height) {
            if (!eyedropperSampleCanvasRef.current) {
              const c = document.createElement('canvas');
              c.width = 1;
              c.height = 1;
              eyedropperSampleCanvasRef.current = c;
            }
            const sampleCanvas = eyedropperSampleCanvasRef.current;
            const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
            if (sctx) {
              sctx.setTransform(1, 0, 0, 1, 0, 0);
              sctx.clearRect(0, 0, 1, 1);
              sctx.globalCompositeOperation = 'source-over';
              sctx.globalAlpha = 1;
              sctx.drawImage(display, px, py, 1, 1, 0, 0, 1, 1);
              const pixel = sctx.getImageData(0, 0, 1, 1).data;
              if (pixel[3] > 0) {
                return rgbToHex({ r: pixel[0], g: pixel[1], b: pixel[2] });
              }
            }
          }
        }
      }

      // Direct 1x1 document-space composite (always accurate under WebGL2 where preserveDrawingBuffer is false)
      const pt = clientToCanvas(clientX, clientY);
      const { width: docW, height: docH } = canvasSizeRef.current;
      const ix = Math.floor(pt.x);
      const iy = Math.floor(pt.y);
      if (ix < 0 || iy < 0 || ix >= docW || iy >= docH) {
        return null;
      }

      if (!eyedropperSampleCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        eyedropperSampleCanvasRef.current = c;
      }
      const sampleCanvas = eyedropperSampleCanvasRef.current;
      const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
      if (!sctx) return null;

      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
      sctx.globalAlpha = 1;
      sctx.fillStyle = backgroundRef.current === 'transparent' ? '#FFFFFF' : backgroundRef.current;
      sctx.fillRect(0, 0, 1, 1);

      const currentLayers = layersRef.current;
      const layerCanvases = layerCanvasesRef.current;
      const activeId = activeLayerIdRef.current;
      const session = strokeSessionRef.current;
      const liveCanvas = liveStrokeCanvasRef.current;

      const currentGroups = layerGroupsRef.current;
      const groupMasks = groupMaskCanvasesRef.current;
      const groupMap = new Map(currentGroups.map((g) => [g.id, g]));

      const ensureClipScratch = () => {
        if (!eyedropperClipScratchRef.current) {
          const cc = document.createElement('canvas');
          cc.width = 1;
          cc.height = 1;
          eyedropperClipScratchRef.current = cc;
        }
        return eyedropperClipScratchRef.current;
      };

      const compositeSlice1x1 = (
        destCanvas: HTMLCanvasElement,
        destCtx: CanvasRenderingContext2D,
        startIdx: number,
        endIdx: number
      ) => {
        let i = startIdx;
        while (i < endIdx) {
          const base = currentLayers[i];
          const isAdj = base.kind === 'adjustment' && Boolean(base.adjustment);
          const isClipped = Boolean(base.clipped && i > startIdx);

          if (isAdj && !isClipped) {
            if (base.visible && base.adjustment && base.opacity > 0.002) {
              const adjOpacity = base.blendMode === 'source-over' ? base.opacity : 1;
              const adjusted = runGpuAdjustmentShader(destCanvas, base.adjustment, adjOpacity);
              destCtx.save();
              destCtx.setTransform(1, 0, 0, 1, 0, 0);
              if (base.blendMode === 'source-over') {
                destCtx.globalCompositeOperation = 'copy';
                destCtx.globalAlpha = 1;
              } else {
                destCtx.globalCompositeOperation = base.blendMode;
                destCtx.globalAlpha = base.opacity;
              }
              destCtx.drawImage(adjusted, 0, 0, 1, 1);
              destCtx.restore();
            }
            i += 1;
            continue;
          }

          let nextIdx = i + 1;
          while (nextIdx < endIdx && currentLayers[nextIdx].clipped) {
            nextIdx++;
          }

          const hasClippedChildren = nextIdx > i + 1;
          if (!base.visible || base.kind === 'adjustment') {
            i = nextIdx;
            continue;
          }

          const baseCanvas = layerCanvases.get(base.id);
          if (!hasClippedChildren) {
            if (baseCanvas && base.opacity > 0.002) {
              destCtx.globalCompositeOperation = base.blendMode;
              destCtx.globalAlpha = clamp(base.opacity, 0, 1);
              destCtx.drawImage(baseCanvas, ix, iy, 1, 1, 0, 0, 1, 1);
            }
            if (base.id === activeId && session && liveCanvas && session.tool !== 'eraser') {
              destCtx.globalCompositeOperation = base.blendMode;
              destCtx.globalAlpha = clamp(session.opacity * base.opacity, 0, 1);
              destCtx.drawImage(liveCanvas, ix, iy, 1, 1, 0, 0, 1, 1);
            }
          } else if (baseCanvas && base.opacity > 0.002) {
            const clipBase = ensureClipScratch();
            const cctx = clipBase.getContext('2d', { willReadFrequently: true });
            const childScratch = document.createElement('canvas');
            childScratch.width = 1;
            childScratch.height = 1;
            try {
              const chCtx = childScratch.getContext('2d', { willReadFrequently: true });
              if (cctx) {
                cctx.setTransform(1, 0, 0, 1, 0, 0);
                cctx.clearRect(0, 0, 1, 1);
                cctx.globalCompositeOperation = 'source-over';
                cctx.globalAlpha = 1;
                cctx.drawImage(baseCanvas, ix, iy, 1, 1, 0, 0, 1, 1);
                for (let k = i + 1; k < nextIdx; k++) {
                  const child = currentLayers[k];
                  if (!child.visible || child.opacity <= 0.002) continue;
                  if (child.kind === 'adjustment' && child.adjustment) {
                    const adjusted = runGpuAdjustmentShader(clipBase, child.adjustment, child.opacity);
                    cctx.save();
                    cctx.setTransform(1, 0, 0, 1, 0, 0);
                    cctx.globalCompositeOperation = 'source-atop';
                    cctx.globalAlpha = 1;
                    cctx.drawImage(adjusted, 0, 0, 1, 1);
                    cctx.restore();
                  } else {
                    const childCanvas = layerCanvases.get(child.id);
                    if (!childCanvas) continue;
                    if (chCtx) {
                      chCtx.setTransform(1, 0, 0, 1, 0, 0);
                      chCtx.clearRect(0, 0, 1, 1);
                      chCtx.globalCompositeOperation = 'source-over';
                      chCtx.globalAlpha = 1;
                      chCtx.drawImage(childCanvas, ix, iy, 1, 1, 0, 0, 1, 1);
                      chCtx.globalCompositeOperation = 'destination-in';
                      chCtx.drawImage(baseCanvas, ix, iy, 1, 1, 0, 0, 1, 1);
                      cctx.globalCompositeOperation = child.blendMode;
                      cctx.globalAlpha = clamp(child.opacity, 0, 1);
                      cctx.drawImage(childScratch, 0, 0);
                    } else {
                      cctx.globalCompositeOperation = 'source-atop';
                      cctx.globalAlpha = clamp(child.opacity, 0, 1);
                      cctx.drawImage(childCanvas, ix, iy, 1, 1, 0, 0, 1, 1);
                    }
                  }
                }
                destCtx.globalCompositeOperation = base.blendMode;
                destCtx.globalAlpha = clamp(base.opacity, 0, 1);
                destCtx.drawImage(clipBase, 0, 0);
              }
            } finally {
              childScratch.width = 0;
              childScratch.height = 0;
            }
          }

          i = nextIdx;
        }
      };

      let i = 0;
      while (i < currentLayers.length) {
        const gid = currentLayers[i].groupId ?? null;
        const groupMeta = gid ? groupMap.get(gid) ?? null : null;
        if (!groupMeta) {
          let runEnd = i + 1;
          while (
            runEnd < currentLayers.length &&
            !(currentLayers[runEnd].groupId && groupMap.has(currentLayers[runEnd].groupId!))
          ) {
            runEnd++;
          }
          compositeSlice1x1(sampleCanvas, sctx, i, runEnd);
          i = runEnd;
          continue;
        }
        let runEnd = i + 1;
        while (runEnd < currentLayers.length && currentLayers[runEnd].groupId === gid) {
          runEnd++;
        }
        if (groupMeta.visible && groupMeta.opacity > 0.002) {
          const groupScratch = document.createElement('canvas');
          groupScratch.width = 1;
          groupScratch.height = 1;
          try {
            const gctx = groupScratch.getContext('2d', { willReadFrequently: true });
            if (gctx) {
              gctx.setTransform(1, 0, 0, 1, 0, 0);
              gctx.clearRect(0, 0, 1, 1);
              compositeSlice1x1(groupScratch, gctx, i, runEnd);
              if (groupMeta.maskEnabled) {
                const maskCanvas = groupMasks.get(groupMeta.id);
                if (maskCanvas) {
                  gctx.globalCompositeOperation = groupMeta.maskInverted
                    ? 'destination-out'
                    : 'destination-in';
                  gctx.globalAlpha = 1;
                  gctx.drawImage(maskCanvas, ix, iy, 1, 1, 0, 0, 1, 1);
                }
              }
              sctx.globalCompositeOperation = groupMeta.blendMode;
              sctx.globalAlpha = clamp(groupMeta.opacity, 0, 1);
              sctx.drawImage(groupScratch, 0, 0);
            }
          } finally {
            groupScratch.width = 0;
            groupScratch.height = 0;
          }
        }
        i = runEnd;
      }

      const data = sctx.getImageData(0, 0, 1, 1).data;
      return rgbToHex({ r: data[0], g: data[1], b: data[2] });
    },
    [clientToCanvas]
  );

  const handleSelectColor = useCallback((hex: string) => {
    const upper = hex.toUpperCase();
    const prevHex = colorRef.current.toUpperCase();
    const changed = prevHex !== upper;

    if (changed) {
      setPreviousColor(prevHex);
      previousColorRef.current = prevHex;
      colorRef.current = upper;
      setColor(upper);
      setRecentColors((prev) => {
        const next = [upper, ...prev.filter((c) => c.toUpperCase() !== upper)].slice(0, 8);
        saveRecentColors(next);
        return next;
      });
    }

    if (changed || interfacePrefsRef.current.colorNotifications) {
      const desc = describeColor(upper);
      if (interfacePrefsRef.current.colorNotifications) {
        setColorNotification({ hex: upper, desc });
        setAriaAnnouncement(`Color selected: ${desc.name}, ${desc.toneSummary}`);
        if (colorNotifTimerRef.current) window.clearTimeout(colorNotifTimerRef.current);
        colorNotifTimerRef.current = window.setTimeout(() => {
          setColorNotification(null);
        }, 2300);
      }
      if (changed && interfacePrefsRef.current.spokenFeedback) {
        if (colorSpeechTimerRef.current) window.clearTimeout(colorSpeechTimerRef.current);
        colorSpeechTimerRef.current = window.setTimeout(() => {
          colorSpeechTimerRef.current = null;
          speakAccessibilityText(desc.name);
        }, 120);
      }
    }
  }, []);

  const handleSwapColors = useCallback(() => {
    handleSelectColor(previousColorRef.current);
  }, [handleSelectColor]);

  const clearCollabLiveCanvas = useCallback(() => {
    const c = collabLiveCanvasRef.current;
    if (c) {
      c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    }
    collabPartnerLiveRef.current = false;
    collabPartnerLiveLastPtRef.current = null;
  }, []);

  const rebuildCollabLayerFromBaseAndOps = useCallback(() => {
    const sharedId = collabLayerIdRef.current;
    if (!sharedId) return;
    const targetCanvas = layerCanvasesRef.current.get(sharedId);
    const tctx = targetCanvas?.getContext('2d', { willReadFrequently: true });
    if (!targetCanvas || !tctx) return;

    const { width, height } = canvasSizeRef.current;
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, width, height);
    if (collabBaseSnapshotCanvasRef.current) {
      tctx.drawImage(collabBaseSnapshotCanvasRef.current, 0, 0, width, height);
    }

    for (const op of collabOpsRef.current) {
      renderCollabOpToLayerCanvas(targetCanvas, op, width, height);
    }

    markLayersDirty([sharedId]);
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
  }, [markLayersDirty, scheduleAutosave, scheduleComposite]);

  const handleCollabJoined = useCallback(
    (payload: CollabRoomJoinedPayload) => {
      clearCollabLiveCanvas();
      setCollabError(null);
      setCollabRoomCode(payload.roomCode);
      setCollabParticipants(payload.participants);

      // Deduplicate & seed room messages
      const seenMsgs = new Set<string>();
      const dedupedMsgs: CollabChatMessage[] = [];
      for (const m of payload.messages || []) {
        if (!seenMsgs.has(m.id)) {
          seenMsgs.add(m.id);
          dedupedMsgs.push(m);
        }
      }
      collabSeenMsgIdsRef.current = seenMsgs;
      setCollabMessages(dedupedMsgs);

      // Sync canvas dimensions if joining a room with a different canvas resolution
      const curSize = canvasSizeRef.current;
      let nextLayers = [...layersRef.current];
      if (curSize.width !== payload.canvasWidth || curSize.height !== payload.canvasHeight) {
        const { canvasWidth: w, canvasHeight: h } = payload;
        for (const oldC of layerCanvasesRef.current.values()) {
          releaseCanvas(oldC);
        }
        for (const oldMask of groupMaskCanvasesRef.current.values()) {
          releaseCanvas(oldMask);
        }
        groupMaskCanvasesRef.current.clear();
        for (const rec of nonDestructiveTransformsRef.current.values()) {
          releaseCanvas(rec.pristineCanvas);
        }
        nonDestructiveTransformsRef.current.clear();
        layerCanvasesRef.current = new Map();
        layerGroupsRef.current = [];
        ensureDocumentBuffers(w, h);
        clearHistoryStacks();
        resetSaveCache();

        const sharedId = createId('layer');
        const sharedCanvas = createOffscreenCanvas(w, h);
        layerCanvasesRef.current.set(sharedId, sharedCanvas);
        const sharedLayer: LayerMeta = {
          id: sharedId,
          name: 'Shared Canvas',
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          alphaLock: false,
        };
        nextLayers = [sharedLayer];
        collabLayerIdRef.current = sharedId;

        canvasSizeRef.current = { width: w, height: h };
        layersRef.current = nextLayers;
        activeLayerIdRef.current = sharedId;
        setCanvasSize({ width: w, height: h });
        setLayers(nextLayers);
        setLayerGroups([]);
        setActiveLayerId(sharedId);
        if (
          payload.bgMode === 'transparent' ||
          payload.bgMode === '#FFFFFF' ||
          payload.bgMode === '#121215' ||
          payload.bgMode === '#F4EFE6'
        ) {
          backgroundRef.current = payload.bgMode as CanvasBgMode;
          setBackground(payload.bgMode as CanvasBgMode);
        }
        fitCanvasToViewport(w, h);
      } else {
        // Dimensions match: ensure a raster Shared Canvas layer is active
        let targetId = collabLayerIdRef.current;
        const existingTarget = targetId
          ? nextLayers.find((l) => l.id === targetId && l.kind !== 'vector' && l.kind !== 'adjustment')
          : null;
        if (!existingTarget) {
          const newId = createId('layer');
          const c = createOffscreenCanvas(payload.canvasWidth, payload.canvasHeight);
          layerCanvasesRef.current.set(newId, c);
          const sharedLayer: LayerMeta = {
            id: newId,
            name: 'Shared Canvas',
            visible: true,
            opacity: 1,
            blendMode: 'source-over',
            alphaLock: false,
          };
          nextLayers = [...nextLayers, sharedLayer];
          layersRef.current = nextLayers;
          setLayers(nextLayers);
          targetId = newId;
        }
        collabLayerIdRef.current = targetId;
        activeLayerIdRef.current = targetId!;
        setActiveLayerId(targetId!);
      }

      const appliedIds = new Set<string>();
      const opsCopy: CollabOp[] = [];
      for (const op of payload.operations || []) {
        if (!appliedIds.has(op.id)) {
          appliedIds.add(op.id);
          opsCopy.push(op);
        }
      }
      collabAppliedOpIdsRef.current = appliedIds;
      collabOpsRef.current = opsCopy;

      if (payload.snapshotDataUrl) {
        const img = new Image();
        const targetRoom = payload.roomCode;
        img.onload = () => {
          if (collabRoomCodeRef.current !== targetRoom) return;
          const snapCanvas = createOffscreenCanvas(payload.canvasWidth, payload.canvasHeight);
          snapCanvas.getContext('2d')?.drawImage(img, 0, 0, payload.canvasWidth, payload.canvasHeight);
          releaseCanvas(collabBaseSnapshotCanvasRef.current);
          collabBaseSnapshotCanvasRef.current = snapCanvas;
          rebuildCollabLayerFromBaseAndOps();
        };
        img.src = payload.snapshotDataUrl;
      } else {
        rebuildCollabLayerFromBaseAndOps();
      }
    },
    [
      clearCollabLiveCanvas,
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      rebuildCollabLayerFromBaseAndOps,
      resetSaveCache,
    ]
  );

  // Maintain single WebSocket collaboration client with latest reactive callbacks
  useEffect(() => {
    if (!collabClientRef.current) {
      collabClientRef.current = new CollabSocketClient({});
    }
    collabClientRef.current.updateEvents({
      onStatusChange: (status) => {
        setCollabStatus(status);
      },
      onJoined: (payload) => {
        handleCollabJoined(payload);
      },
      onPresence: (participants, info) => {
        setCollabParticipants(participants);
        const hasPartner = participants.some((p) => p.clientId !== collabSelfIdRef.current);
        if (!hasPartner) {
          setCollabPartnerCursor(null);
          clearCollabLiveCanvas();
          scheduleComposite();
        }
        if (info?.joinedName) {
          showToast(`${info.joinedName} joined the canvas`);
        } else if (info?.leftName) {
          showToast(`${info.leftName} left the room`);
        }
      },
      onCursor: (update) => {
        if (update.clientId === collabSelfIdRef.current) return;
        setCollabPartnerCursor({
          name: update.name,
          color: update.color,
          x: update.x,
          y: update.y,
          drawing: update.drawing,
        });
      },
      onLiveStroke: (chunk: CollabLiveStrokeChunk) => {
        if (chunk.clientId === collabSelfIdRef.current) return;
        const c = collabLiveCanvasRef.current;
        const ctx = c?.getContext('2d');
        if (!c || !ctx || !chunk.points || chunk.points.length === 0) return;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const isEraser = chunk.tool === 'eraser';
        ctx.strokeStyle = isEraser ? 'rgba(255, 255, 255, 0.75)' : chunk.color;
        ctx.globalAlpha = clamp(chunk.opacity * 0.78, 0.25, 0.9);
        ctx.lineWidth = Math.max(1.5, chunk.size);

        let prev =
          collabPartnerLiveLastPtRef.current &&
          collabPartnerLiveLastPtRef.current.strokeId === chunk.strokeId
            ? {
                x: collabPartnerLiveLastPtRef.current.x,
                y: collabPartnerLiveLastPtRef.current.y,
              }
            : null;

        if (!prev && chunk.points.length === 1) {
          const p0 = chunk.points[0];
          ctx.beginPath();
          ctx.arc(p0.x, p0.y, Math.max(1, chunk.size * 0.5), 0, Math.PI * 2);
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fill();
          prev = { x: p0.x, y: p0.y };
        } else {
          ctx.beginPath();
          if (prev) {
            ctx.moveTo(prev.x, prev.y);
          } else {
            ctx.moveTo(chunk.points[0].x, chunk.points[0].y);
          }
          for (let i = prev ? 0 : 1; i < chunk.points.length; i++) {
            ctx.lineTo(chunk.points[i].x, chunk.points[i].y);
          }
          ctx.stroke();
          const last = chunk.points[chunk.points.length - 1];
          prev = { x: last.x, y: last.y };
        }

        if (prev) {
          collabPartnerLiveLastPtRef.current = {
            strokeId: chunk.strokeId,
            x: prev.x,
            y: prev.y,
          };
        }
        ctx.restore();
        collabPartnerLiveRef.current = true;
        scheduleComposite();
      },
      onOpApplied: (op) => {
        clearCollabLiveCanvas();
        if (collabAppliedOpIdsRef.current.has(op.id)) {
          scheduleComposite();
          return;
        }
        collabAppliedOpIdsRef.current.add(op.id);
        collabOpsRef.current.push(op);

        const sharedId = collabLayerIdRef.current;
        const targetCanvas = sharedId ? layerCanvasesRef.current.get(sharedId) : null;
        if (sharedId && targetCanvas) {
          const { width, height } = canvasSizeRef.current;
          renderCollabOpToLayerCanvas(targetCanvas, op, width, height);
          markLayersDirty([sharedId]);
          setThumbnailVersion((v) => v + 1);
          scheduleComposite();
          scheduleAutosave();
        }
      },
      onOpUndone: (targetOpId, authorId) => {
        if (!collabAppliedOpIdsRef.current.has(targetOpId)) return;
        collabAppliedOpIdsRef.current.delete(targetOpId);
        collabOpsRef.current = collabOpsRef.current.filter((o) => o.id !== targetOpId);
        rebuildCollabLayerFromBaseAndOps();
        if (authorId !== collabSelfIdRef.current) {
          showToast('Partner undid their stroke');
        }
      },
      onChatMessage: (msg) => {
        if (collabSeenMsgIdsRef.current.has(msg.id)) return;
        collabSeenMsgIdsRef.current.add(msg.id);
        setCollabMessages((prev) => [...prev.slice(-149), msg]);
        if (!collabOpenRef.current && msg.senderId !== collabSelfIdRef.current) {
          setCollabUnreadCount((c) => c + 1);
          showToast(`${msg.senderName}: ${msg.text.slice(0, 44)}`);
        }
      },
      onError: (code, message) => {
        setCollabError(message);
        showToast(message);
        if (code === 'ROOM_FULL') {
          setCollabRoomCode(null);
          collabClientRef.current?.leave();
        }
      },
    });
  }, [
    clearCollabLiveCanvas,
    handleCollabJoined,
    markLayersDirty,
    rebuildCollabLayerFromBaseAndOps,
    scheduleAutosave,
    scheduleComposite,
    showToast,
  ]);

  // Clean up WebSocket on unmount
  useEffect(() => {
    return () => {
      collabClientRef.current?.leave();
    };
  }, []);

  // Reset unread counter when chat drawer opens
  useEffect(() => {
    if (collabOpen) {
      setCollabUnreadCount(0);
    }
  }, [collabOpen]);

  const handleCreateCollabRoom = useCallback(() => {
    const client = collabClientRef.current;
    if (!client) return;
    setCollabError(null);
    const code = generateRoomCode();
    const { width, height } = canvasSizeRef.current;

    // Use the active raster layer (or create a fresh one) and seed room with its snapshot
    const curActive = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
    const usableLayer =
      curActive && curActive.kind !== 'vector' && curActive.kind !== 'adjustment'
        ? curActive
        : null;

    let initialSnapshotDataUrl: string | null = null;
    if (usableLayer) {
      collabLayerIdRef.current = usableLayer.id;
      const srcCanvas = layerCanvasesRef.current.get(usableLayer.id);
      if (srcCanvas) {
        const snap = createOffscreenCanvas(width, height);
        snap.getContext('2d')?.drawImage(srcCanvas, 0, 0, width, height);
        releaseCanvas(collabBaseSnapshotCanvasRef.current);
        collabBaseSnapshotCanvasRef.current = snap;
        try {
          const png = srcCanvas.toDataURL('image/png');
          if (png.length <= 2_400_000) {
            initialSnapshotDataUrl = png;
          } else {
            const webp = srcCanvas.toDataURL('image/webp', 0.86);
            if (webp.length <= 2_400_000) {
              initialSnapshotDataUrl = webp;
            }
          }
        } catch {
          initialSnapshotDataUrl = null;
        }
      }
    } else {
      collabLayerIdRef.current = null;
      releaseCanvas(collabBaseSnapshotCanvasRef.current);
      collabBaseSnapshotCanvasRef.current = null;
    }

    client.connectAndJoin({
      roomCode: code,
      name: collabDisplayNameRef.current.trim() || 'Artist',
      clientId: collabSelfIdRef.current,
      canvasWidth: width,
      canvasHeight: height,
      bgMode: backgroundRef.current,
      initialSnapshotDataUrl,
    });
  }, []);

  const handleJoinCollabRoom = useCallback(
    (codeOrUrl: string) => {
      const client = collabClientRef.current;
      if (!client) return;
      const parsed = parseRoomCodeInput(codeOrUrl);
      if (parsed.length < 4) {
        setCollabError('Enter a valid 4-12 character room code');
        return;
      }
      setCollabError(null);
      collabLayerIdRef.current = null;
      releaseCanvas(collabBaseSnapshotCanvasRef.current);
      collabBaseSnapshotCanvasRef.current = null;
      const { width, height } = canvasSizeRef.current;
      client.connectAndJoin({
        roomCode: parsed,
        name: collabDisplayNameRef.current.trim() || 'Artist',
        clientId: collabSelfIdRef.current,
        canvasWidth: width,
        canvasHeight: height,
        bgMode: backgroundRef.current,
      });
    },
    []
  );

  // Auto-open & join if user opened an invite URL with ?room=CODE
  useEffect(() => {
    if (!isLoaded || collabAutoJoinedRef.current) return;
    collabAutoJoinedRef.current = true;
    try {
      const url = new URL(window.location.href);
      const roomParam = url.searchParams.get('room');
      if (roomParam) {
        const parsed = parseRoomCodeInput(roomParam);
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
        if (parsed.length >= 4) {
          setCollabOpen(true);
          handleJoinCollabRoom(parsed);
        }
      }
    } catch {
      // ignore URL parsing errors
    }
  }, [handleJoinCollabRoom, isLoaded]);

  const handleLeaveCollabRoom = useCallback(() => {
    collabClientRef.current?.leave();
    clearCollabLiveCanvas();
    collabLayerIdRef.current = null;
    releaseCanvas(collabBaseSnapshotCanvasRef.current);
    collabBaseSnapshotCanvasRef.current = null;
    collabOpsRef.current = [];
    collabAppliedOpIdsRef.current.clear();
    collabSeenMsgIdsRef.current.clear();
    setCollabRoomCode(null);
    setCollabParticipants([]);
    setCollabPartnerCursor(null);
    setCollabMessages([]);
    setCollabUnreadCount(0);
    setCollabError(null);
    scheduleComposite();
    showToast('Left shared canvas');
  }, [clearCollabLiveCanvas, scheduleComposite, showToast]);

  const handleSendCollabMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !collabClientRef.current || !collabRoomCodeRef.current) return;
    collabClientRef.current.send(
      {
        type: 'chat:send',
        msgId: createId('msg'),
        text: trimmed,
      },
      true
    );
  }, []);

  const handleCopyCollabInvite = useCallback(() => {
    const code = collabRoomCodeRef.current;
    if (!code) return;
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    const inviteUrl = url.toString();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(inviteUrl).then(
        () => showToast(`Invite link copied · Room ${code}`),
        () => showToast(`Room code: ${code}`)
      );
    } else {
      showToast(`Room code: ${code}`);
    }
  }, [showToast]);

  const handleChangeCollabName = useCallback((name: string) => {
    setCollabDisplayName(name);
    try {
      localStorage.setItem('atelier_collab_name', name);
    } catch {
      // ignore storage failure
    }
  }, []);

  const anyPopoverOpenRef = useRef<boolean>(false);
  anyPopoverOpenRef.current =
    brushLibraryOpen ||
    brushStudioOpen ||
    photoTipCreatorOpen ||
    layersOpen ||
    colorOpen ||
    dynamicsOpen ||
    stabilizerOpen ||
    effectsOpen ||
    referenceOpen ||
    poseBrowserOpen ||
    offsetOpen ||
    assistOpen ||
    canvasSetupOpen ||
    actionsOpen ||
    topMenuOpen ||
    copyPasteOpen ||
    layoutEditMode ||
    sketchSparkOpen ||
    helpGuideOpen ||
    cloudSyncOpen ||
    collabOpen ||
    editingAdjustmentLayerId !== null ||
    pendingEraseLayerConfirm !== null ||
    quickMenu.open;

  const closeAllPopovers = useCallback(() => {
    if (!anyPopoverOpenRef.current) return;
    anyPopoverOpenRef.current = false;
    setBrushLibraryOpen(false);
    setBrushStudioOpen(false);
    setPhotoTipCreatorOpen(false);
    setLayersOpen(false);
    setColorOpen(false);
    setDynamicsOpen(false);
    setStabilizerOpen(false);
    setEffectsOpen(false);
    setReferenceOpen(false);
    setPoseBrowserOpen(false);
    setOffsetOpen(false);
    setAssistOpen(false);
    setCanvasSetupOpen(false);
    setActionsOpen(false);
    setTopMenuOpen(false);
    setCopyPasteOpen(false);
    setLayoutEditMode(false);
    setSketchSparkOpen(false);
    setHelpGuideOpen(false);
    setFeedbackOpen(false);
    setCloudSyncOpen(false);
    setCollabOpen(false);
    setEditingAdjustmentLayerId(null);
    setPendingEraseLayerConfirm(null);
    setQuickMenu((prev) => (prev.open ? { open: false, anchor: null } : prev));
  }, []);

  const handleUpdateWidgetLayout = useCallback(
    (id: FloatingWidgetId, partial: Partial<FloatingWidgetLayout>) => {
      setFloatingLayout((prev) => ({
        ...prev,
        [id]: {
          ...prev[id],
          ...partial,
        },
      }));
    },
    []
  );

  const handleApplyScaleToTargets = useCallback(
    (targets: ResizableControlId[], scale: number) => {
      const clamped = Math.min(1.8, Math.max(0.75, Math.round(scale * 100) / 100));
      const floatingTargets = targets.filter(
        (id): id is 'layers' | 'colors' | 'dock' =>
          id === 'layers' || id === 'colors' || id === 'dock'
      );
      if (floatingTargets.length > 0) {
        setFloatingLayout((prev) => {
          const next = { ...prev };
          for (const id of floatingTargets) {
            next[id] = { ...prev[id], scale: clamped };
          }
          if (floatingTargets.length === 3) {
            next.assist = { ...prev.assist, scale: clamped };
          }
          return next;
        });
      }
      const prefTargets = targets.filter(
        (id): id is 'topbar' | 'sliders' | 'steady' =>
          id === 'topbar' || id === 'sliders' || id === 'steady'
      );
      if (prefTargets.length > 0) {
        setInterfacePrefs((prev) => {
          const current = prev.uiScales ?? { topbar: 1, sliders: 1, steady: 1 };
          const nextScales = { ...current };
          for (const id of prefTargets) {
            nextScales[id] = clamped;
          }
          return { ...prev, uiScales: nextScales };
        });
      }
    },
    []
  );

  const handleResetFloatingLayout = useCallback(() => {
    const profile = adaptiveProfileRef.current;
    const adaptiveLayout = buildAdaptiveFloatingLayout(
      profile.effectiveMode,
      interfacePrefsRef.current.rightHandInterface
    );
    setFloatingLayout(adaptiveLayout);
    setInterfacePrefs((prev) => ({
      ...prev,
      uiScales: { topbar: 1, sliders: 1, steady: 1 },
    }));
    showToast(`Reset layout & sizes for ${profile.label}`);
  }, [showToast]);

  const handleApplyStandardLayoutPreset = useCallback(
    (preset: 'classic' | 'thumb' | 'left' | 'top') => {
      setFloatingLayout((prev) => {
        const sLayers = prev.layers.scale || 1;
        const sColors = prev.colors.scale || 1;
        const sDock = prev.dock.scale || 1;
        const sAssist = prev.assist.scale || 1;
        if (preset === 'classic') {
          return {
            layers: { dock: 'top-right', x: 0.92, y: 0.08, scale: sLayers },
            colors: { dock: 'bottom-right', x: 0.92, y: 0.9, scale: sColors },
            assist: { dock: 'top-center', x: 0.5, y: 0.08, scale: sAssist },
            dock: { dock: 'bottom-center', x: 0.5, y: 0.92, scale: sDock },
          };
        }
        if (preset === 'left') {
          return {
            layers: { dock: 'bottom-left', x: 0.1, y: 0.86, scale: sLayers },
            colors: { dock: 'top-left', x: 0.12, y: 0.08, scale: sColors },
            assist: { dock: 'top-center', x: 0.5, y: 0.08, scale: sAssist },
            dock: { dock: 'bottom-center', x: 0.5, y: 0.92, scale: sDock },
          };
        }
        if (preset === 'top') {
          return {
            layers: { dock: 'top-left', x: 0.1, y: 0.08, scale: sLayers },
            colors: { dock: 'top-right', x: 0.9, y: 0.08, scale: sColors },
            assist: { dock: 'top-center', x: 0.5, y: 0.08, scale: sAssist },
            dock: { dock: 'bottom-center', x: 0.5, y: 0.92, scale: sDock },
          };
        }
        // 'thumb' — default right-hand one-handed phone reach
        return {
          layers: { dock: 'bottom-right', x: 0.9, y: 0.86, scale: sLayers },
          colors: { dock: 'top-right', x: 0.88, y: 0.08, scale: sColors },
          assist: { dock: 'top-center', x: 0.5, y: 0.08, scale: sAssist },
          dock: { dock: 'bottom-center', x: 0.5, y: 0.92, scale: sDock },
        };
      });
      const labels: Record<typeof preset, string> = {
        classic: 'Classic',
        thumb: 'Thumb Zone',
        left: 'Left-Handed',
        top: 'Top Corners',
      };
      showToast(`Layout · ${labels[preset]}`);
    },
    [showToast]
  );

  const handleChangeWorkspaceMode = useCallback(
    (mode: WorkspaceLayoutMode) => {
      setInterfacePrefs((prev) => ({ ...prev, workspaceLayoutMode: mode }));
      const nextProfile = resolveAdaptiveWorkspaceProfile(
        window.innerWidth,
        window.innerHeight,
        mode,
        interfacePrefsRef.current.desktopStudioRail ?? true
      );
      setFloatingLayout(
        buildAdaptiveFloatingLayout(
          nextProfile.effectiveMode,
          interfacePrefsRef.current.rightHandInterface
        )
      );
      showToast(`Workspace · ${nextProfile.label}`);
    },
    [showToast]
  );

  const handleToggleDesktopStudioRail = useCallback(() => {
    setInterfacePrefs((prev) => {
      const nextVal = !(prev.desktopStudioRail ?? true);
      showToast(nextVal ? 'Desktop Quick-Access Rail On' : 'Desktop Quick-Access Rail Off');
      return { ...prev, desktopStudioRail: nextVal };
    });
  }, [showToast]);

  const handleEnterLayoutEditMode = useCallback(
    (id: FloatingWidgetId) => {
      closeAllPopovers();
      setSelectedLayoutWidget(id);
      setLayoutEditMode(true);
    },
    [closeAllPopovers]
  );

  // Native Android (Capacitor): configure dark status bar & intercept hardware/gesture back button
  const androidBackHandlerRef = useRef<() => boolean>(() => false);
  androidBackHandlerRef.current = () => {
    if (helpGuideOpen) {
      setHelpGuideOpen(false);
      return true;
    }
    if (exportOpen) {
      setExportOpen(false);
      return true;
    }
    if (brushStudioOpen) {
      setBrushStudioOpen(false);
      return true;
    }
    if (galleryOpen) {
      setGalleryOpen(false);
      return true;
    }
    if (layoutEditMode) {
      setLayoutEditMode(false);
      return true;
    }
    if (
      brushLibraryOpen ||
      layersOpen ||
      colorOpen ||
      dynamicsOpen ||
      stabilizerOpen ||
      effectsOpen ||
      referenceOpen ||
      poseBrowserOpen ||
      offsetOpen ||
      assistOpen ||
      actionsOpen ||
      topMenuOpen ||
      copyPasteOpen ||
      cloudSyncOpen ||
      collabOpen ||
      quickMenu.open
    ) {
      closeAllPopovers();
      return true;
    }
    if (eyedropperMode) {
      setEyedropperMode(false);
      setEyedropperLoupe(null);
      return true;
    }
    if (selectionToolActive) {
      setSelectionToolActive(false);
      return true;
    }
    if (panelsHidden) {
      setPanelsHidden(false);
      return true;
    }
    return false;
  };

  const runUpdateCheck = useCallback(async (force: boolean, repoOverride?: string) => {
    setUpdateChecking(true);
    try {
      const result = await checkForAppUpdate({ force, repoOverride });
      if (result.status === 'update-available' && result.update) {
        setAvailableUpdate(result.update);
        setUpdateStatusMessage(result.message);
        const alreadyDismissed =
          !force && getDismissedUpdateKey() === result.update.updateKey;
        setUpdateBannerDismissed(alreadyDismissed);
      } else if (result.status === 'up-to-date') {
        setAvailableUpdate(null);
        setUpdateBannerDismissed(false);
        if (force) setUpdateStatusMessage(result.message);
      } else if (result.status === 'unconfigured' || result.status === 'error') {
        if (force) setUpdateStatusMessage(result.message);
      }
    } finally {
      setUpdateChecking(false);
    }
  }, []);

  useEffect(() => {
    const onQuota = (event: Event) => {
      const detail = (event as CustomEvent<{ area?: string; message?: string }>).detail;
      if (detail?.message) {
        showToast(detail.message);
      } else if (detail?.area === 'brushes') {
        showToast('Storage is full — some brush changes could not be saved.');
      }
    };
    window.addEventListener('atelier:storage-quota', onQuota);
    const removeBack = registerAndroidBackButton(() => androidBackHandlerRef.current());
    const removeResume = registerAppResumeListener(() => {
      void runUpdateCheck(false);
    });
    const timer = window.setTimeout(() => {
      void runUpdateCheck(false);
    }, 2500);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('atelier:storage-quota', onQuota);
      removeResume();
      removeBack();
    };
  }, [runUpdateCheck, showToast]);

  const replaceActiveSlotTool = useCallback((nextTool: ToolType) => {
    const currentSlots = dockSlotsRef.current;
    const existingIdx = currentSlots.indexOf(nextTool);

    if (existingIdx !== -1) {
      // Tool is already in the tool bar: switch to its existing slot and update it in-place
      // instead of overwriting a different tool slot
      activeSlotIndexRef.current = existingIdx;
      setActiveSlotIndex(existingIdx);
    } else {
      let slotIdx = activeSlotIndexRef.current;
      const currentSlotTool = currentSlots[slotIdx];
      // Never overwrite Eraser or Blend slots when choosing a drawing/fill tool from the library
      if (
        nextTool !== 'eraser' &&
        nextTool !== 'blend' &&
        (currentSlotTool === 'eraser' || currentSlotTool === 'blend')
      ) {
        const activeBrushSlot = currentSlots.indexOf(activeBrushRef.current);
        if (activeBrushSlot !== -1) {
          slotIdx = activeBrushSlot;
        } else {
          const firstBrushSlot = currentSlots.findIndex((t) => isBrushTool(t));
          slotIdx = firstBrushSlot !== -1 ? firstBrushSlot : 0;
        }
      } else if (nextTool === 'eraser') {
        slotIdx = currentSlots[3] !== 'blend' ? 3 : 2;
      } else if (nextTool === 'blend') {
        slotIdx = currentSlots[4] !== 'eraser' ? 4 : 3;
      }
      const next = [...currentSlots];
      next[slotIdx] = nextTool;
      dockSlotsRef.current = next;
      activeSlotIndexRef.current = slotIdx;
      setActiveSlotIndex(slotIdx);
      setDockSlots(next);
      saveDockToolSlots(next);
    }

    if (isBrushTool(nextTool)) setActiveBrush(nextTool);
    setActiveTool(nextTool);
  }, []);

  const assignBrushToActivePencilSlot = useCallback(
    (update: Omit<PencilCaseSlot, 'id'>) => {
      const targetIdx = pencilCaseSwapSlotIndexRef.current ?? activePencilSlotIndexRef.current;
      const currentSlots = pencilCaseSlotsRef.current;
      const existing = currentSlots[targetIdx];
      if (!existing) return;
      const next = currentSlots.map((slot, idx) =>
        idx === targetIdx ? { ...update, id: existing.id } : slot
      );
      pencilCaseSlotsRef.current = next;
      setPencilCaseSlots(next);
      savePencilCaseSlots(next);
      if (targetIdx !== activePencilSlotIndexRef.current) {
        setPreviousPencilSlotIndex(activePencilSlotIndexRef.current);
        activePencilSlotIndexRef.current = targetIdx;
        setActivePencilSlotIndex(targetIdx);
      }
      pencilCaseSwapSlotIndexRef.current = null;
      setPencilCaseSwapSlotIndex(null);
    },
    []
  );

  const equipPencilSlot = useCallback(
    (idx: number) => {
      const slot = pencilCaseSlotsRef.current[idx];
      if (!slot) return;
      setEyedropperMode(false);
      closeAllPopovers();
      if (idx !== activePencilSlotIndexRef.current) {
        setPreviousPencilSlotIndex(activePencilSlotIndexRef.current);
      }
      activePencilSlotIndexRef.current = idx;
      setActivePencilSlotIndex(idx);

      if (slot.kind === 'custom' && slot.customBrushId) {
        let found: CustomBrushPreset | null = null;
        for (const lib of brushLibrariesRef.current) {
          if (lib.customBrushes[slot.customBrushId]) {
            found = lib.customBrushes[slot.customBrushId];
            break;
          }
        }
        if (found) {
          if (found.settings.shaderParams?.tipImageDataUrl) {
            preloadCustomBrushTip(found.settings.shaderParams.tipImageDataUrl);
          }
          setActiveCustomBrushId(found.id);
          replaceActiveSlotTool(found.baseTool);
          return;
        }
      }

      setActiveCustomBrushId(null);
      if (slot.kind === 'blend') {
        replaceActiveSlotTool('blend');
        if (slot.blendModeType) {
          const nextMode = slot.blendModeType;
          setActiveVariantKey(`blend:${nextMode}`);
          const modeSmoothing =
            nextMode === 'grain' ? 0.06 : nextMode === 'stipple' ? 0.08 : nextMode === 'watercolor' ? 0.36 : nextMode === 'soften' ? 0.28 : 0.34;
          setToolSettings((prev) => ({
            ...prev,
            blend: { ...prev.blend, blendModeType: nextMode, smoothing: modeSmoothing },
          }));
        }
        return;
      }

      if (slot.kind === 'eraser') {
        replaceActiveSlotTool('eraser');
        if (slot.eraserStyle) {
          const nextStyle = slot.eraserStyle;
          setToolSettings((prev) => ({
            ...prev,
            eraser: { ...prev.eraser, eraserStyle: nextStyle },
          }));
        }
        return;
      }

      const brush = slot.brushTool ?? 'pencil';
      replaceActiveSlotTool(brush);
      if (slot.stampStyle) {
        const nextStamp = slot.stampStyle;
        setToolSettings((prev) => ({
          ...prev,
          [brush]: { ...prev[brush], stampStyle: nextStamp },
        }));
      }
    },
    [closeAllPopovers, replaceActiveSlotTool]
  );

  const beginEyedropperSession = useCallback(
    (
      pointerId: number,
      startX: number,
      startY: number,
      stayActiveAfterPick = false,
      dragOffset?: { dx: number; dy: number },
      pointerType?: string
    ) => {
      eyedropperCleanupRef.current?.();
      eyedropperCleanupRef.current = null;
      closeAllPopovers();
      const resolveSamplePoint = (cx: number, cy: number, pType?: string) => {
        if (dragOffset) {
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          return {
            x: clamp(cx + dragOffset.dx, 24, Math.max(24, vw - 24)),
            y: clamp(cy + dragOffset.dy, 24, Math.max(24, vh - 24)),
          };
        }
        return getEffectiveClientPoint(cx, cy, pType);
      };

      const eff = resolveSamplePoint(startX, startY, pointerType);
      const initialHex = sampleColorAtClientPoint(eff.x, eff.y) ?? colorRef.current;
      let latestHex = initialHex;
      let latestX = eff.x;
      let latestY = eff.y;
      let finished = false;
      setEyedropperLoupe({ screenX: eff.x, screenY: eff.y, sampledHex: initialHex });

      const cleanupListeners = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onEnd, true);
        window.removeEventListener('pointercancel', onEnd, true);
        window.removeEventListener('blur', onBlur);
        if (eyedropperCleanupRef.current === cleanupListeners) {
          eyedropperCleanupRef.current = null;
        }
      };

      const dismissLoupe = () => {
        eyedropperModeRef.current = false;
        setEyedropperMode(false);
        setEyedropperLoupe(null);
      };

      const onMove = (ev: PointerEvent) => {
        if (finished || ev.pointerId !== pointerId) return;
        const p = resolveSamplePoint(ev.clientX, ev.clientY, ev.pointerType);
        latestX = p.x;
        latestY = p.y;
        const sampled = sampleColorAtClientPoint(p.x, p.y);
        if (sampled) latestHex = sampled;
        setEyedropperLoupe({ screenX: p.x, screenY: p.y, sampledHex: latestHex });
      };

      const onEnd = (ev: PointerEvent) => {
        if (finished || ev.pointerId !== pointerId) return;
        finished = true;
        cleanupListeners();
        if (ev.type === 'pointerup') {
          const finalPt = resolveSamplePoint(ev.clientX, ev.clientY, ev.pointerType);
          latestX = finalPt.x;
          latestY = finalPt.y;
          const finalSample = sampleColorAtClientPoint(finalPt.x, finalPt.y);
          if (finalSample) latestHex = finalSample;
        }
        if (stayActiveAfterPick && eyedropperModeRef.current) {
          setEyedropperLoupe({ screenX: latestX, screenY: latestY, sampledHex: latestHex });
        } else {
          dismissLoupe();
        }
        if (ev.type === 'pointerup') {
          const pickedDesc = describeColor(latestHex);
          handleSelectColor(latestHex);
          showToast(
            interfacePrefsRef.current.colorNotifications
              ? `Picked ${pickedDesc.name}`
              : `Picked ${latestHex}`,
            'eyedropper'
          );
        }
      };

      const onBlur = () => {
        if (finished) return;
        finished = true;
        cleanupListeners();
        dismissLoupe();
      };

      eyedropperCleanupRef.current = cleanupListeners;
      window.addEventListener('pointermove', onMove, { capture: true });
      window.addEventListener('pointerup', onEnd, { capture: true });
      window.addEventListener('pointercancel', onEnd, { capture: true });
      window.addEventListener('blur', onBlur);
    },
    [closeAllPopovers, getEffectiveClientPoint, handleSelectColor, sampleColorAtClientPoint, showToast]
  );

  // Immediately show the draggable Sketches teardrop + crosshair when Eyedropper mode is toggled ON
  useEffect(() => {
    if (eyedropperMode) {
      setEyedropperLoupe((prev) => {
        if (prev) return prev;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        // Center the teardrop visually while placing the crosshair slightly right of center
        const targetX = Math.round(clamp(vw * 0.5 + 56, 176, vw - 44));
        const targetY = Math.round(vh * 0.44);
        const sampled = sampleColorAtClientPoint(targetX, targetY) ?? colorRef.current;
        return { screenX: targetX, screenY: targetY, sampledHex: sampled };
      });
    } else {
      setEyedropperLoupe(null);
    }
  }, [eyedropperMode, sampleColorAtClientPoint]);

  // Fill Bucket with configurable edge tolerance
  const executeFillAt = useCallback(
    (canvasX: number, canvasY: number) => {
      const { width, height } = canvasSizeRef.current;
      if (canvasX < 0 || canvasX >= width || canvasY < 0 || canvasY >= height) {
        return;
      }
      const activeLayer = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
      if (!activeLayer || !activeLayer.visible) {
        showToast('Active layer is hidden');
        return;
      }
      if (activeLayer.kind === 'vector' || activeLayer.kind === 'adjustment') {
        showToast(
          activeLayer.kind === 'vector'
            ? 'Select a raster layer to use Fill'
            : 'Fill is not available on adjustment layers'
        );
        return;
      }
      const activeCanvas = layerCanvasesRef.current.get(activeLayer.id);
      const actx = activeCanvas?.getContext('2d', { willReadFrequently: true });
      if (!activeCanvas || !actx) return;

      const fillSettings = toolSettingsRef.current.fill;
      const fillOpacity = fillSettings.opacity;
      const tolerance = clamp(Math.round(fillSettings.fillTolerance ?? 38), 0, 120);
      const result = floodFillLayer(
        actx,
        canvasX,
        canvasY,
        colorRef.current,
        fillOpacity,
        tolerance,
        activeLayer.alphaLock
      );
      if (result) {
        const fillEntry: HistoryEntry = {
          type: 'patch',
          layerId: activeLayer.id,
          rect: result.rect,
          before: result.before,
          after: result.after,
        };
        pushHistory(fillEntry);
        if (
          collabRoomCodeRef.current &&
          activeLayer.id === collabLayerIdRef.current &&
          collabClientRef.current
        ) {
          const fillOp: CollabOp = {
            id: createId('op'),
            kind: 'fill',
            authorId: collabSelfIdRef.current,
            authorName: collabDisplayNameRef.current.trim() || 'Artist',
            x: canvasX,
            y: canvasY,
            color: colorRef.current,
            tolerance,
            opacity: fillOpacity,
            ts: Date.now(),
          };
          collabAppliedOpIdsRef.current.add(fillOp.id);
          collabOpsRef.current.push(fillOp);
          collabHistoryOpsRef.current.set(fillEntry, fillOp);
          collabClientRef.current.send({ type: 'op:commit', op: fillOp }, true);
        }
        setThumbnailVersion((v) => v + 1);
        scheduleComposite();
        scheduleAutosave();
      }
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  // Live non-destructive Canvas & Layer Effects preview (for Blur & Color Grading sliders)
  const handlePreviewPixelEffect = useCallback(
    (effect: CanvasPixelEffect | null, scope: 'active' | 'all') => {
      if (effectsPreviewRafRef.current !== null) {
        cancelAnimationFrame(effectsPreviewRafRef.current);
        effectsPreviewRafRef.current = null;
      }

      if (!effect) {
        if (effectsPreviewMapRef.current.size > 0) {
          clearEffectsPreviewMap();
          scheduleComposite();
        }
        return;
      }

      effectsPreviewRafRef.current = requestAnimationFrame(() => {
        effectsPreviewRafRef.current = null;
        const targetLayers =
          scope === 'active'
            ? layersRef.current.filter((l) => l.id === activeLayerIdRef.current && l.visible)
            : layersRef.current.filter((l) => l.visible);

        const nextMap = new Map<string, HTMLCanvasElement>();
        for (const layer of targetLayers) {
          const src = layerCanvasesRef.current.get(layer.id);
          if (!src) continue;
          const existing = effectsPreviewMapRef.current.get(layer.id);
          const previewCanvas = existing ?? document.createElement('canvas');
          if (renderPixelEffectPreview(src, previewCanvas, effect)) {
            nextMap.set(layer.id, previewCanvas);
          } else if (!existing) {
            releaseCanvas(previewCanvas);
          }
        }
        for (const [layerId, oldCanvas] of effectsPreviewMapRef.current) {
          if (nextMap.get(layerId) !== oldCanvas) {
            releaseCanvas(oldCanvas);
          }
        }
        effectsPreviewMapRef.current = nextMap;
        scheduleComposite();
      });
    },
    [clearEffectsPreviewMap, scheduleComposite]
  );

  // Canvas & Layer Pixel Effects handler (Invert, Darken, Lighten, Blur, Grading)
  const handleApplyPixelEffect = useCallback(
    (effect: CanvasPixelEffect, scope: 'active' | 'all'): boolean => {
      if (effectsPreviewRafRef.current !== null) {
        cancelAnimationFrame(effectsPreviewRafRef.current);
        effectsPreviewRafRef.current = null;
      }
      clearEffectsPreviewMap();

      const rawTargetLayers =
        scope === 'active'
          ? layersRef.current.filter((l) => l.id === activeLayerIdRef.current)
          : layersRef.current.filter((l) => l.visible);

      const targetLayers = rawTargetLayers.filter(
        (l) => l.kind !== 'vector' && l.kind !== 'adjustment'
      );

      if (scope === 'active' && rawTargetLayers.length > 0 && targetLayers.length === 0) {
        const skippedKind = rawTargetLayers[0].kind;
        showToast(
          skippedKind === 'vector'
            ? 'Effects require a raster layer'
            : 'Effects are not available on adjustment layers'
        );
        return false;
      }

      const patches: {
        layerId: string;
        rect: { x: number; y: number; w: number; h: number };
        before: ImageData;
        after: ImageData;
      }[] = [];

      for (const layer of targetLayers) {
        const c = layerCanvasesRef.current.get(layer.id);
        if (!c) continue;
        const res = applyPixelEffectToCanvas(c, effect);
        if (res) {
          patches.push({
            layerId: layer.id,
            rect: res.rect,
            before: res.before,
            after: res.after,
          });
        }
      }

      if (patches.length === 0) {
        scheduleComposite();
        showToast('Layer is empty — paint something first');
        return false;
      }

      if (patches.length === 1) {
        pushHistory({
          type: 'patch',
          layerId: patches[0].layerId,
          rect: patches[0].rect,
          before: patches[0].before,
          after: patches[0].after,
        });
      } else {
        pushHistory({ type: 'multi-patch', patches });
      }

      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();

      const labelMap: Record<CanvasPixelEffect['kind'], string> = {
        invert: 'Inverted Colors',
        darken: 'Darkened',
        lighten: 'Lightened',
        adjust: 'Applied Color Grading',
        grayscale: 'Converted to B&W',
        sepia: 'Applied Warm Sepia',
        blur: 'Applied Soft Blur',
        'relief-hq': 'Applied Relief HQ',
        'oil-paint': 'Applied Oil Paint',
        'oil-varnish': 'Applied Oil Varnish',
        'sketchbook-paper': 'Applied Pencil Paper Finish',
        'gradient-map': 'Applied Gradient Map',
      };
      showToast(labelMap[effect.kind]);
      return true;
    },
    [clearEffectsPreviewMap, pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  // Phase 2: Matrix-Based Non-Destructive Transform Tool handlers
  // Preserves pristine un-resampled layer pixels + 3×3 transform matrix across repeated edits
  const renderTransformPreviewCanvas = useCallback(
    (bounds: LayerBounds, quad: TransformQuad) => {
      const src = transformSourceRef.current;
      const preview = transformPreviewRef.current;
      if (!src || !preview) return;
      const pctx = preview.getContext('2d');
      if (!pctx) return;
      pctx.setTransform(1, 0, 0, 1, 0, 0);
      pctx.clearRect(0, 0, preview.width, preview.height);
      renderMatrixTransformedSource(src, bounds, quad, pctx, { highQuality: false });
      scheduleComposite();
    },
    [scheduleComposite]
  );

  const startTransformForLayer = useCallback(
    (layerId: string, returnToLayerId?: string | null, initialMode: TransformSubMode = 'uniform') => {
      transformReturnLayerIdRef.current =
        returnToLayerId && returnToLayerId !== layerId ? returnToLayerId : null;
      const targetLayer = layersRef.current.find((l) => l.id === layerId);
      if (!targetLayer || !targetLayer.visible) {
        showToast('Layer is hidden');
        return;
      }
      if (targetLayer.kind === 'adjustment') {
        closeAllPopovers();
        setEditingAdjustmentLayerId(targetLayer.id);
        showToast('Adjustment layers are live GPU shaders — edit parameters');
        return;
      }
      const layerCanvas = layerCanvasesRef.current.get(targetLayer.id);
      if (!layerCanvas) return;

      const { width, height } = canvasSizeRef.current;
      ensureDocumentBuffers(width, height);

      // Reuse pristine un-resampled source & quad if this layer was already matrix-transformed
      const existingRec = nonDestructiveTransformsRef.current.get(targetLayer.id);
      let srcCopy: HTMLCanvasElement;
      let bounds: LayerBounds;
      let initialQuad: TransformQuad;
      let startQuad: TransformQuad;

      if (
        existingRec &&
        existingRec.pristineCanvas.width === width &&
        existingRec.pristineCanvas.height === height
      ) {
        srcCopy = existingRec.pristineCanvas;
        bounds = existingRec.bounds;
        initialQuad = existingRec.initialQuad;
        startQuad = existingRec.quad.map((p) => ({ ...p })) as TransformQuad;
      } else {
        bounds = findLayerContentBounds(layerCanvas);
        if (bounds.isEmpty) {
          showToast('Nothing on layer to transform');
          return;
        }
        srcCopy = createOffscreenCanvas(width, height);
        srcCopy.getContext('2d')?.drawImage(layerCanvas, 0, 0);
        initialQuad = [
          { x: bounds.x, y: bounds.y },
          { x: bounds.x + bounds.w, y: bounds.y },
          { x: bounds.x + bounds.w, y: bounds.y + bounds.h },
          { x: bounds.x, y: bounds.y + bounds.h },
        ];
        startQuad = initialQuad.map((p) => ({ ...p })) as TransformQuad;
      }

      activeLayerIdRef.current = targetLayer.id;
      setActiveLayerId(targetLayer.id);
      closeAllPopovers();
      transformSourceRef.current = srcCopy;

      setTransformState({
        layerId: targetLayer.id,
        bounds,
        initialQuad,
        quad: startQuad,
        mode: initialMode,
      });
      renderTransformPreviewCanvas(bounds, startQuad);
    },
    [closeAllPopovers, ensureDocumentBuffers, renderTransformPreviewCanvas, showToast]
  );

  const handleToggleTransform = useCallback(() => {
    if (transformStateRef.current) {
      const tf = transformStateRef.current;
      const src = transformSourceRef.current;
      if (src && nonDestructiveTransformsRef.current.get(tf.layerId)?.pristineCanvas !== src) {
        releaseCanvas(src);
      }
      setTransformState(null);
      transformSourceRef.current = null;
      const returnId = transformReturnLayerIdRef.current;
      transformReturnLayerIdRef.current = null;
      if (returnId && layersRef.current.some((l) => l.id === returnId)) {
        activeLayerIdRef.current = returnId;
        setActiveLayerId(returnId);
      }
      scheduleComposite();
      return;
    }
    startTransformForLayer(activeLayerIdRef.current);
  }, [scheduleComposite, startTransformForLayer]);

  const handleChangeTransformQuad = useCallback(
    (nextQuad: TransformQuad) => {
      setTransformState((prev) => {
        if (!prev) return null;
        renderTransformPreviewCanvas(prev.bounds, nextQuad);
        return { ...prev, quad: nextQuad };
      });
    },
    [renderTransformPreviewCanvas]
  );

  const handleResetTransform = useCallback(() => {
    setTransformState((prev) => {
      if (!prev) return null;
      const fresh = prev.initialQuad.map((p) => ({ ...p })) as TransformQuad;
      renderTransformPreviewCanvas(prev.bounds, fresh);
      return { ...prev, quad: fresh };
    });
  }, [renderTransformPreviewCanvas]);

  const handleApplyTransform = useCallback(() => {
    const tf = transformStateRef.current;
    const src = transformSourceRef.current;
    if (!tf || !src) return;
    const targetCanvas = layerCanvasesRef.current.get(tf.layerId);
    const tctx = targetCanvas?.getContext('2d', { willReadFrequently: true });
    if (!targetCanvas || !tctx) return;

    const { width, height } = canvasSizeRef.current;
    let minX = tf.bounds.x;
    let minY = tf.bounds.y;
    let maxX = tf.bounds.x + tf.bounds.w;
    let maxY = tf.bounds.y + tf.bounds.h;
    for (const pt of tf.quad) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    const pad = 2;
    const bx = clamp(Math.floor(minX - pad), 0, width);
    const by = clamp(Math.floor(minY - pad), 0, height);
    const bx2 = clamp(Math.ceil(maxX + pad), 0, width);
    const by2 = clamp(Math.ceil(maxY + pad), 0, height);
    const bw = Math.max(0, bx2 - bx);
    const bh = Math.max(0, by2 - by);
    const beforeRect = { x: bx, y: by, w: bw, h: bh };
    const before = bw > 0 && bh > 0 ? tctx.getImageData(bx, by, bw, bh) : null;

    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, width, height);
    const { matrix, isAffine } = renderMatrixTransformedSource(src, tf.bounds, tf.quad, tctx, {
      highQuality: true,
    });

    if (before) {
      const tilePatch = captureSparseTilePatch(
        tf.layerId,
        beforeRect,
        before,
        tctx,
        width,
        height
      );
      if (tilePatch) {
        pushHistory({ type: 'tile-patch', patch: tilePatch });
      }
    }

    // Store pristine un-resampled pixels + 3×3 matrix AFTER pushHistory so subsequent
    // re-transforms stay 100% lossless until direct pixel painting bakes the layer.
    nonDestructiveTransformsRef.current.set(tf.layerId, {
      layerId: tf.layerId,
      pristineCanvas: src,
      bounds: tf.bounds,
      initialQuad: tf.initialQuad,
      quad: tf.quad.map((p) => ({ ...p })) as TransformQuad,
      matrix,
      isAffine,
    });

    setTransformState(null);
    transformSourceRef.current = null;
    const returnId = transformReturnLayerIdRef.current;
    transformReturnLayerIdRef.current = null;
    if (returnId && layersRef.current.some((l) => l.id === returnId)) {
      activeLayerIdRef.current = returnId;
      setActiveLayerId(returnId);
    }
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    showToast(isAffine ? 'Pose & Layer Transform Applied' : 'Perspective Homography Applied');
  }, [pushHistory, scheduleAutosave, scheduleComposite, showToast]);

  const handleCancelTransform = useCallback(() => {
    const tf = transformStateRef.current;
    const src = transformSourceRef.current;
    if (tf && src && nonDestructiveTransformsRef.current.get(tf.layerId)?.pristineCanvas !== src) {
      releaseCanvas(src);
    }
    setTransformState(null);
    transformSourceRef.current = null;
    const returnId = transformReturnLayerIdRef.current;
    transformReturnLayerIdRef.current = null;
    if (returnId && layersRef.current.some((l) => l.id === returnId)) {
      activeLayerIdRef.current = returnId;
      setActiveLayerId(returnId);
    }
    scheduleComposite();
  }, [scheduleComposite]);

  // Reset hold-to-shape & QuickShape timers
  const resetShapeHold = useCallback(() => {
    const hold = shapeHoldRef.current;
    if (hold.rafId !== null) {
      cancelAnimationFrame(hold.rafId);
      hold.rafId = null;
    }
    hold.monitoring = false;
    hold.pointerId = null;
    hold.mode = 'none';
    hold.draggingShape = false;
    setHoldHud(null);
  }, []);

  const resetQuickShape = useCallback(() => {
    const qs = quickShapeRef.current;
    if (qs.timerId !== null) {
      window.clearTimeout(qs.timerId);
      qs.timerId = null;
    }
    qs.points = [];
    qs.snapped = false;
    qs.pressureSum = 0;
    qs.pressureCount = 0;
    qs.baseShape = null;
    qs.dragStartCanvas = null;
    qs.lastCanvasPos = null;
    qs.constraintPointerId = null;
    qs.lastConstraintKey = null;
    qs.snapPressure = 0.78;
    qs.lastRenderAt = 0;
    qs.lastToastLabel = '';
  }, []);

  const clearLiveStrokeCanvas = useCallback((dirty?: DirtyRect | null) => {
    predictedPointsRef.current = [];
    webglRendererRef.current?.clearLiveStrokeTiles();
    if (!dirty && !liveCanvasDirtyRef.current) return;
    const live = liveStrokeCanvasRef.current;
    if (!live) return;
    let ctx = liveStrokeCtxRef.current;
    if (!ctx || ctx.canvas !== live) {
      ctx = live.getContext('2d');
      liveStrokeCtxRef.current = ctx;
    }
    if (!ctx) return;
    const fullArea = live.width * live.height;
    if (dirty && dirty.w > 0 && dirty.h > 0 && dirty.w * dirty.h < fullArea * 0.5) {
      const pad = 24;
      const x = Math.max(0, Math.floor(dirty.x - pad));
      const y = Math.max(0, Math.floor(dirty.y - pad));
      const w = Math.min(live.width - x, Math.ceil(dirty.w + pad * 2));
      const h = Math.min(live.height - y, Math.ceil(dirty.h + pad * 2));
      ctx.clearRect(x, y, w, h);
    } else {
      ctx.clearRect(0, 0, live.width, live.height);
    }
    liveCanvasDirtyRef.current = false;
  }, []);

  const renderQuickShapeToLiveCanvas = useCallback(
    (shape: RecognizedShape, pressure: number): boolean => {
      const session = strokeSessionRef.current;
      if (!session) return false;
      const live = liveStrokeCanvasRef.current;
      let liveCtx = liveStrokeCtxRef.current;
      if (live && (!liveCtx || liveCtx.canvas !== live)) {
        liveCtx = live.getContext('2d');
        liveStrokeCtxRef.current = liveCtx;
      }
      if (!live || !liveCtx) return false;

      const { width, height } = canvasSizeRef.current;
      const settings = toolSettingsRef.current[session.tool];
      webglRendererRef.current?.clearLiveStrokeTiles();
      if (liveCanvasDirtyRef.current) {
        liveCtx.clearRect(0, 0, width, height);
      }
      liveCanvasDirtyRef.current = true;
      predictedPointsRef.current = [];

      let nextSession: ActiveStrokeSession;
      if (shape.kind === 'line') {
        nextSession = renderLineShape(
          liveCtx,
          session.tool,
          session.color,
          settings,
          shape.x0,
          shape.y0,
          shape.x1,
          shape.y1,
          width,
          height,
          symmetryRef.current,
          session.initialSeed,
          pressure
        );
      } else if (shape.kind === 'arc') {
        nextSession = renderArcShape(
          liveCtx,
          session.tool,
          session.color,
          settings,
          shape.x0,
          shape.y0,
          shape.cx,
          shape.cy,
          shape.x1,
          shape.y1,
          width,
          height,
          symmetryRef.current,
          session.initialSeed,
          pressure
        );
      } else if (shape.kind === 'circle') {
        nextSession = renderCircleShape(
          liveCtx,
          session.tool,
          session.color,
          settings,
          shape.cx,
          shape.cy,
          shape.radius,
          width,
          height,
          symmetryRef.current,
          session.initialSeed,
          pressure
        );
      } else if (shape.kind === 'oval') {
        nextSession = renderOvalShape(
          liveCtx,
          session.tool,
          session.color,
          settings,
          shape.cx,
          shape.cy,
          shape.rx,
          shape.ry,
          shape.angle,
          width,
          height,
          symmetryRef.current,
          session.initialSeed,
          pressure
        );
      } else {
        nextSession = renderPolygonShape(
          liveCtx,
          session.tool,
          session.color,
          settings,
          shape.vertices,
          true,
          width,
          height,
          symmetryRef.current,
          session.initialSeed,
          pressure
        );
      }

      strokeSessionRef.current = nextSession;
      scheduleComposite();
      return true;
    },
    [scheduleComposite]
  );

  const updateSnappedQuickShape = useCallback(
    (currentCanvas: Point2D | null, constrained: boolean, forceRender = false) => {
      const qs = quickShapeRef.current;
      if (!qs.snapped || !qs.baseShape || !qs.dragStartCanvas || !currentCanvas) return;
      qs.lastCanvasPos = currentCanvas;
      const now = performance.now();
      if (!forceRender && now - qs.lastRenderAt < 14) return;
      qs.lastRenderAt = now;

      const { shape, constraintStepKey } = transformSnappedShape(
        qs.baseShape,
        qs.dragStartCanvas,
        currentCanvas,
        constrained
      );
      if (!renderQuickShapeToLiveCanvas(shape, qs.snapPressure)) return;

      if (constraintStepKey !== qs.lastConstraintKey) {
        qs.lastConstraintKey = constraintStepKey;
        if (constraintStepKey !== null) {
          triggerSPenHaptic(interfacePrefsRef.current.sPenHaptics, 8);
          if (shape.label !== qs.lastToastLabel) {
            qs.lastToastLabel = shape.label;
            showToast(shape.label);
          }
        }
      }
    },
    [renderQuickShapeToLiveCanvas, showToast]
  );

  const attemptQuickShapeSnap = useCallback(() => {
    const qs = quickShapeRef.current;
    qs.timerId = null;
    if (qs.snapped || !quickShapeEnabledRef.current) return;
    if (shapeHoldRef.current.mode !== 'none' || shapeHoldRef.current.draggingShape) return;

    const session = strokeSessionRef.current;
    if (!session) return;

    const recognized = recognizeDrawnShape(qs.points);
    if (!recognized) return;

    const avgP =
      qs.pressureCount > 0
        ? Math.min(0.95, Math.max(0.24, qs.pressureSum / qs.pressureCount))
        : Math.min(0.95, Math.max(0.28, session.smoothedPressure || 0.78));
    qs.snapPressure = avgP;

    const lastPt = qs.points[qs.points.length - 1];
    qs.baseShape = recognized;
    qs.dragStartCanvas = lastPt ? { x: lastPt.x, y: lastPt.y } : null;
    qs.lastCanvasPos = qs.dragStartCanvas;

    const constrainedNow = qs.constraintPointerId !== null;
    const initialShape =
      constrainedNow && qs.dragStartCanvas
        ? transformSnappedShape(recognized, qs.dragStartCanvas, qs.dragStartCanvas, true).shape
        : recognized;

    if (!renderQuickShapeToLiveCanvas(initialShape, avgP)) return;

    qs.snapped = true;
    qs.lastRenderAt = performance.now();
    qs.lastToastLabel = initialShape.label;
    triggerSPenHaptic(interfacePrefsRef.current.sPenHaptics, 18);
    showToast(`Snapped · ${initialShape.label}`);
  }, [renderQuickShapeToLiveCanvas, showToast]);

  const scheduleQuickShapeCheck = useCallback(
    (screenX: number, screenY: number) => {
      const qs = quickShapeRef.current;
      if (!quickShapeEnabledRef.current || qs.snapped) return;
      if (shapeHoldRef.current.mode !== 'none' || shapeHoldRef.current.draggingShape) return;
      if (qs.points.length < 5) return;

      const now = performance.now();
      const movedFromStill = Math.hypot(screenX - qs.stillScreenX, screenY - qs.stillScreenY);
      // Ignore tiny S-Pen micro-jitter within a 4.5px deadzone so hold-to-snap fires reliably
      if (qs.timerId === null || movedFromStill > QUICKSHAPE_STILL_RADIUS_PX) {
        qs.stillScreenX = screenX;
        qs.stillScreenY = screenY;
        qs.lastMoveAt = now;
      }

      if (qs.timerId !== null) return;
      const poll = () => {
        const state = quickShapeRef.current;
        const remaining = QUICKSHAPE_PAUSE_MS - (performance.now() - state.lastMoveAt);
        if (remaining > 16) {
          state.timerId = window.setTimeout(poll, remaining);
          return;
        }
        state.timerId = null;
        attemptQuickShapeSnap();
      };
      qs.timerId = window.setTimeout(poll, QUICKSHAPE_PAUSE_MS);
    },
    [attemptQuickShapeSnap]
  );

  const startHoldMonitor = useCallback(
    (
      pointerId: number,
      screenX: number,
      screenY: number,
      canvasX: number,
      canvasY: number
    ) => {
      resetShapeHold();
      const hold = shapeHoldRef.current;
      hold.monitoring = true;
      hold.pointerId = pointerId;
      hold.startClientX = screenX;
      hold.startClientY = screenY;
      hold.anchorCanvasX = canvasX;
      hold.anchorCanvasY = canvasY;
      hold.startTime = performance.now();
      hold.mode = 'none';
      hold.draggingShape = false;

      const tick = (now: number) => {
        if (!hold.monitoring || hold.pointerId !== pointerId) return;
        const elapsed = now - hold.startTime;

        if (elapsed >= HOLD_CIRCLE_MS) {
          if (hold.mode !== 'circle') {
            hold.mode = 'circle';
            clearLiveStrokeCanvas();
            scheduleComposite();
          }
          setHoldHud({
            screenX: hold.startClientX,
            screenY: hold.startClientY,
            phase: 'circle-ready',
            progress: 1,
            elapsedSec: elapsed / 1000,
          });
          hold.rafId = null;
          return;
        }

        if (elapsed >= HOLD_LINE_MS) {
          if (hold.mode !== 'line') {
            hold.mode = 'line';
            clearLiveStrokeCanvas();
            scheduleComposite();
          }
          const circleProgress = clamp(
            (elapsed - HOLD_LINE_MS) / (HOLD_CIRCLE_MS - HOLD_LINE_MS),
            0,
            1
          );
          setHoldHud({
            screenX: hold.startClientX,
            screenY: hold.startClientY,
            phase: 'line-ready',
            progress: circleProgress,
            elapsedSec: elapsed / 1000,
          });
        } else if (elapsed >= HOLD_RING_DELAY_MS) {
          const lineProgress = clamp(elapsed / HOLD_LINE_MS, 0, 1);
          setHoldHud({
            screenX: hold.startClientX,
            screenY: hold.startClientY,
            phase: 'charging-line',
            progress: lineProgress,
            elapsedSec: elapsed / 1000,
          });
        }

        hold.rafId = requestAnimationFrame(tick);
      };

      hold.rafId = requestAnimationFrame(tick);
    },
    [clearLiveStrokeCanvas, resetShapeHold, scheduleComposite]
  );

  // Cancel active stroke or blend without modifying canvas
  const cancelActiveStroke = useCallback(() => {
    const activeId = activeLayerIdRef.current;
    if (blendSessionRef.current && backupCanvasRef.current) {
      const target = layerCanvasesRef.current.get(activeId);
      const tctx = target?.getContext('2d');
      if (target && tctx) {
        tctx.clearRect(0, 0, target.width, target.height);
        tctx.drawImage(backupCanvasRef.current, 0, 0);
      }
      blendSessionRef.current = null;
    }

    if (activeVectorStrokeRef.current) {
      const vecActive = activeVectorStrokeRef.current;
      if (vecActive.isErasing && vecActive.erasedAny) {
        const nextLayers = layersRef.current.map((l) =>
          l.id === vecActive.layerId ? { ...l, vectorStrokes: vecActive.beforeStrokes } : l
        );
        layersRef.current = nextLayers;
        setLayers(nextLayers);
        const vecCanvas = layerCanvasesRef.current.get(vecActive.layerId);
        if (vecCanvas) {
          renderVectorLayerToCanvas(vecActive.beforeStrokes, vecCanvas);
        }
        markLayersDirty([vecActive.layerId]);
      }
      activeVectorStrokeRef.current = null;
    }

    clearLiveStrokeCanvas();
    dryLayerSnapshotRef.current = null;
    strokeSessionRef.current = null;
    perspectiveAxisRef.current = null;
    rulerStrokeAxisRef.current = null;
    drawingPointerIdRef.current = null;
    strokeEnteredCanvasRef.current = false;
    strokeLastRawPosRef.current = null;
    clearToolbarProximity();
    updatePointerCursor(null);
    scheduleComposite();
  }, [clearLiveStrokeCanvas, clearToolbarProximity, markLayersDirty, scheduleComposite, updatePointerCursor]);

  // Commit active high-res pixel stroke or blend with tight dirty-rect Undo patch
  const commitActiveStroke = useCallback(
    (applyTaper = true) => {
      const activeId = activeLayerIdRef.current;
      const activeLayer = layersRef.current.find((l) => l.id === activeId);
      const targetCanvas = layerCanvasesRef.current.get(activeId);
      const { width, height } = canvasSizeRef.current;

      // If the stroke started outside the canvas and never entered canvas bounds,
      // cancel cleanly without pushing a phantom undo step or modifying layer pixels.
      if (!strokeEnteredCanvasRef.current) {
        cancelActiveStroke();
        return;
      }

      // 0. Commit Phase 3 Pressure-Sensitive Vector Ink Stroke / Vector Stroke Eraser
      const vecActive = activeVectorStrokeRef.current;
      if (vecActive) {
        const vecLayer = layersRef.current.find((l) => l.id === vecActive.layerId);
        const vecCanvas = layerCanvasesRef.current.get(vecActive.layerId);
        if (vecLayer && vecCanvas) {
          if (vecActive.isErasing) {
            if (vecActive.erasedAny) {
              pushHistory({
                type: 'vector-strokes',
                layerId: vecActive.layerId,
                before: vecActive.beforeStrokes,
                after: vecLayer.vectorStrokes ?? [],
              });
            }
          } else {
            const simplifiedPoints = simplifyVectorPoints(vecActive.stroke.points, 0.85);
            const finalStroke: VectorInkStroke = {
              ...vecActive.stroke,
              points: simplifiedPoints,
            };
            const expanded = expandSymmetryVectorStrokes(
              finalStroke,
              symmetryRef.current,
              width,
              height
            );
            const nextStrokes = [...vecActive.beforeStrokes, ...expanded];
            const nextLayers = layersRef.current.map((l) =>
              l.id === vecActive.layerId ? { ...l, vectorStrokes: nextStrokes } : l
            );
            layersRef.current = nextLayers;
            setLayers(nextLayers);
            renderVectorLayerToCanvas(nextStrokes, vecCanvas);
            pushHistory({
              type: 'vector-strokes',
              layerId: vecActive.layerId,
              before: vecActive.beforeStrokes,
              after: nextStrokes,
            });
          }
        }
        clearLiveStrokeCanvas();
        activeVectorStrokeRef.current = null;
        rulerStrokeAxisRef.current = null;
        drawingPointerIdRef.current = null;
        strokeEnteredCanvasRef.current = false;
        strokeLastRawPosRef.current = null;
        clearToolbarProximity();
        updatePointerCursor(null);
        setThumbnailVersion((v) => v + 1);
        scheduleComposite();
        scheduleAutosave();
        return;
      }

      // 1. Commit Blend/Smudge session
      const blend = blendSessionRef.current;
      if (blend && targetCanvas && backupCanvasRef.current) {
        const dirty = getBlendDirtyRect(blend, width, height);
        const tctx = targetCanvas.getContext('2d', { willReadFrequently: true });
        const bctx = backupCanvasRef.current.getContext('2d', { willReadFrequently: true });
        if (dirty && tctx && bctx) {
          // Respect active Selection Mask on Blend/Smudge commit
          if (selectionRegionRef.current && layerScratchRef.current) {
            const sc = layerScratchRef.current;
            const sctx = sc.getContext('2d');
            if (sctx) {
              sctx.setTransform(1, 0, 0, 1, 0, 0);
              sctx.clearRect(0, 0, width, height);
              sctx.drawImage(backupCanvasRef.current, 0, 0);
              sctx.save();
              applySelectionClip(sctx, selectionRegionRef.current, width, height);
              sctx.clearRect(0, 0, width, height);
              sctx.drawImage(targetCanvas, 0, 0);
              sctx.restore();
              tctx.clearRect(0, 0, width, height);
              tctx.drawImage(sc, 0, 0);
            }
          }
          const tilePatch = captureSparseTilePatchFromSnapshots(
            activeId,
            dirty,
            bctx,
            tctx,
            width,
            height
          );
          if (tilePatch) {
            pushHistory({ type: 'tile-patch', patch: tilePatch });
          } else {
            markLayersDirty([activeId], dirty);
          }

          // Re-wet the Water Blend region so subsequent Watercolor strokes bleed into it
          if (blend.mode === 'watercolor') {
            const wetCanvas = ensureWetPaintCanvas(width, height, activeId);
            const wctx = wetCanvas.getContext('2d', { willReadFrequently: true });
            if (wctx) {
              const s = wetPaintScaleRef.current;
              const dx = dirty.x * s;
              const dy = dirty.y * s;
              const dw = dirty.w * s;
              const dh = dirty.h * s;
              wctx.save();
              if (selectionRegionRef.current) {
                wctx.scale(s, s);
                applySelectionClip(wctx, selectionRegionRef.current, width, height);
                wctx.setTransform(1, 0, 0, 1, 0, 0);
              }
              wctx.globalCompositeOperation = activeLayer?.alphaLock ? 'source-atop' : 'source-over';
              wctx.globalAlpha = 0.72;
              wctx.drawImage(targetCanvas, dirty.x, dirty.y, dirty.w, dirty.h, dx, dy, dw, dh);
              wctx.restore();
              syncWetPixelsPatch(wctx, dx - 1, dy - 1, dw + 2, dh + 2);
              hasWetPigmentRef.current = true;
              if (!hasWetPaintRef.current) {
                hasWetPaintRef.current = true;
                setHasWetPaint(true);
              }
            }
          }
        }
        blendSessionRef.current = null;
        drawingPointerIdRef.current = null;
        strokeEnteredCanvasRef.current = false;
        strokeLastRawPosRef.current = null;
        clearToolbarProximity();
        updatePointerCursor(null);
        setThumbnailVersion((v) => v + 1);
        scheduleComposite();
        scheduleAutosave();
        return;
      }

      // 1b. Commit True Group Mask Paint Stroke (sparse tile diff on group mask canvas)
      const editingMaskGroupId = editingGroupMaskIdRef.current;
      if (editingMaskGroupId) {
        const session = strokeSessionRef.current;
        const liveCanvas = liveStrokeCanvasRef.current;
        const maskCanvas = groupMaskCanvasesRef.current.get(editingMaskGroupId);
        if (session && liveCanvas && maskCanvas) {
          const liveCtx = liveCanvas.getContext('2d');
          const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
          if (liveCtx && mctx) {
            if (applyTaper) {
              finishStrokeTaper(liveCtx, session);
            }
            const dirty = getStrokeDirtyRect(session, width, height);
            if (dirty) {
              const before = mctx.getImageData(dirty.x, dirty.y, dirty.w, dirty.h);
              mctx.save();
              if (selectionRegionRef.current) {
                applySelectionClip(mctx, selectionRegionRef.current, width, height);
              }
              const isHiding =
                session.tool === 'eraser' || groupMaskPaintModeRef.current === 'hide';
              mctx.globalCompositeOperation = isHiding ? 'destination-out' : 'source-over';
              mctx.globalAlpha = session.opacity;
              mctx.drawImage(
                liveCanvas,
                dirty.x,
                dirty.y,
                dirty.w,
                dirty.h,
                dirty.x,
                dirty.y,
                dirty.w,
                dirty.h
              );
              mctx.restore();

              const tilePatch = captureSparseTilePatch(
                editingMaskGroupId,
                dirty,
                before,
                mctx,
                width,
                height
              );
              if (tilePatch) {
                pushHistory({
                  type: 'group-mask-patch',
                  groupId: editingMaskGroupId,
                  patch: tilePatch,
                });
              }
            }
          }
        }
        clearLiveStrokeCanvas();
        predictedPointsRef.current = [];
        strokeSessionRef.current = null;
        drawingPointerIdRef.current = null;
        strokeEnteredCanvasRef.current = false;
        strokeLastRawPosRef.current = null;
        clearToolbarProximity();
        updatePointerCursor(null);
        scheduleComposite();
        scheduleAutosave();
        return;
      }

      // 2. Commit High-Res Brush / Shape / Eraser stroke
      const session = strokeSessionRef.current;
      const liveCanvas = liveStrokeCanvasRef.current;
      if (!session || !liveCanvas || !targetCanvas || !activeLayer) {
        clearLiveStrokeCanvas();
        strokeSessionRef.current = null;
        drawingPointerIdRef.current = null;
        strokeEnteredCanvasRef.current = false;
        strokeLastRawPosRef.current = null;
        clearToolbarProximity();
        updatePointerCursor(null);
        return;
      }

      const liveCtx = liveCanvas.getContext('2d');
      const tctx = targetCanvas.getContext('2d', { willReadFrequently: true });
      if (!liveCtx || !tctx) return;

      const isShape =
        quickShapeRef.current.snapped ||
        shapeHoldRef.current.draggingShape ||
        shapeHoldRef.current.mode !== 'none';

      const finalSession = session;
      if (applyTaper && !isShape) {
        // Keep freehand strokes 100% WYSIWYG on stylus/finger lift (smoothing already runs live
        // in renderStrokeSegment) so lines never shrink, jump, or lose tilt width when lifted
        finishStrokeTaper(liveCtx, session);
      }

      const dirty = getStrokeDirtyRect(finalSession, width, height);
      if (dirty) {
        // 2a. Clear Water brush (and White-as-Plain-Water in Watercolor mode):
        // Pre-wets paper moisture without painting opaque white, reactivates still-wet pigment
        // into live blooms, and when using White-as-Plain-Water gently lifts/dilutes pigment back toward paper white!
        if (finalSession.clearWaterMode) {
          depositPaperWater(
            liveCanvas,
            dirty,
            clamp(finalSession.opacity * 0.95, 0.35, 0.95),
            width,
            height,
            activeId
          );

          const sim = wcSimRef.current;
          const sel = selectionRegionRef.current;
          const selClip = sel ? (ctx: CanvasRenderingContext2D) => applySelectionClip(ctx, sel, width, height) : null;
          const hadWetPigment =
            hasWetPigmentRef.current &&
            wetPaintLayerIdRef.current === activeId &&
            Boolean(wetPaintCanvasRef.current);

          if (sim && hadWetPigment && wetPaintCanvasRef.current) {
            const reactivated = sim.reactivateWetPigment(
              wetPaintCanvasRef.current,
              liveCanvas,
              dirty,
              finalSession.whiteAsWaterMode ? 0.58 : 0.52,
              selClip
            );
            if (reactivated) {
              startWatercolorSimLoop();
            }
          }

          if (finalSession.whiteAsWaterMode) {
            // Pure white in Watercolor acts as plain water that softens, dilutes & gently lifts pigment toward white paper
            const liftAlpha = clamp(finalSession.opacity * 0.3, 0.06, 0.45);
            const before = tctx.getImageData(dirty.x, dirty.y, dirty.w, dirty.h);
            tctx.save();
            if (sel) applySelectionClip(tctx, sel, width, height);
            tctx.globalCompositeOperation = 'destination-out';
            tctx.globalAlpha = liftAlpha;
            tctx.drawImage(liveCanvas, dirty.x, dirty.y, dirty.w, dirty.h, dirty.x, dirty.y, dirty.w, dirty.h);
            tctx.restore();

            sim?.liftPigmentFromCanvas(liveCanvas, dirty, clamp(liftAlpha * 1.15, 0.1, 0.55), selClip);
            const tilePatch = captureSparseTilePatch(activeId, dirty, before, tctx, width, height);
            if (tilePatch) {
              pushHistory({ type: 'tile-patch', patch: tilePatch });
            } else {
              markLayersDirty([activeId], dirty);
            }
            setThumbnailVersion((v) => v + 1);
            scheduleAutosave();
          }

          clearLiveStrokeCanvas();
          predictedPointsRef.current = [];
          strokeSessionRef.current = null;
          drawingPointerIdRef.current = null;
          clearToolbarProximity();
          updatePointerCursor(null);
          scheduleComposite();
          return;
        }

        // 2b. Dedicated Water Lift (Blot) brush: lifts watercolor pigment organically back toward white paper
        // with paper-tooth release and gentle damp softening instead of a harsh digital eraser edge!
        if (finalSession.waterLiftMode) {
          const sel = selectionRegionRef.current;
          const selClip = sel ? (ctx: CanvasRenderingContext2D) => applySelectionClip(ctx, sel, width, height) : null;
          const liftAlpha = clamp(finalSession.opacity * 0.56, 0.08, 0.82);
          const before = tctx.getImageData(dirty.x, dirty.y, dirty.w, dirty.h);

          tctx.save();
          if (sel) applySelectionClip(tctx, sel, width, height);
          tctx.globalCompositeOperation = 'destination-out';
          tctx.globalAlpha = liftAlpha;
          tctx.drawImage(liveCanvas, dirty.x, dirty.y, dirty.w, dirty.h, dirty.x, dirty.y, dirty.w, dirty.h);
          tctx.restore();

          // Softly lift from wetPaintCanvas & real-time fluid simulation too
          if (hasWetPigmentRef.current && wetPaintLayerIdRef.current === activeId && wetPaintCanvasRef.current) {
            const wctx = wetPaintCanvasRef.current.getContext('2d', { willReadFrequently: true });
            if (wctx) {
              const s = wetPaintScaleRef.current;
              const dx = dirty.x * s;
              const dy = dirty.y * s;
              const dw = Math.max(1, dirty.w * s);
              const dh = Math.max(1, dirty.h * s);
              wctx.save();
              wctx.globalCompositeOperation = 'destination-out';
              wctx.globalAlpha = liftAlpha;
              wctx.drawImage(liveCanvas, dirty.x, dirty.y, dirty.w, dirty.h, dx, dy, dw, dh);
              wctx.restore();
              syncWetPixelsPatch(wctx, dx - 1, dy - 1, dw + 2, dh + 2);
            }
          }

          ensureWetPaintCanvas(width, height, activeId);
          const sim = getWcSim();
          sim.liftPigmentFromCanvas(liveCanvas, dirty, clamp(liftAlpha * 1.12, 0.12, 0.88), selClip);
          if (sim.hasWater()) {
            hasPaperWaterRef.current = true;
            if (!hasWetPaintRef.current) {
              hasWetPaintRef.current = true;
              setHasWetPaint(true);
            }
          }

          const tilePatch = captureSparseTilePatch(activeId, dirty, before, tctx, width, height);
          if (tilePatch) {
            pushHistory({ type: 'tile-patch', patch: tilePatch });
          } else {
            markLayersDirty([activeId], dirty);
          }
          setThumbnailVersion((v) => v + 1);
          scheduleAutosave();

          clearLiveStrokeCanvas();
          predictedPointsRef.current = [];
          strokeSessionRef.current = null;
          drawingPointerIdRef.current = null;
          strokeEnteredCanvasRef.current = false;
          strokeLastRawPosRef.current = null;
          clearToolbarProximity();
          updatePointerCursor(null);
          scheduleComposite();
          return;
        }

        const isWatercolorStroke = finalSession.tool === 'water';
        const simNow = wcSimRef.current;
        // Snapshot existing damp paper state BEFORE depositing this stroke's own moisture!
        const hasUnderPaperWater = Boolean(
          isWatercolorStroke &&
            simNow &&
            simNow.layerId === activeId &&
            simNow.hasWater() &&
            finalSession.wetness > 0.12
        );
        // If this watercolor stroke touched damp paper via shape/tap without live per-dab injection,
        // inject its wet portion into the real-time cellular automata fluid sim now!
        if (hasUnderPaperWater && simNow) {
          if (!finalSession.hasLiveWetInjected) {
            const sel = selectionRegionRef.current;
            simNow.injectPigmentFromCanvas(
              liveCanvas,
              dirty,
              finalSession.opacity,
              finalSession.wetness,
              sel ? (ctx) => applySelectionClip(ctx, sel, width, height) : null
            );
          }
          if (simNow.isActive() || simNow.hasVisualPigment()) {
            startWatercolorSimLoop();
          }
        }

        // Expand commit bounds slightly for subtle dry-paper capillary waterline rim
        let commitDirty = dirty;
        if (isWatercolorStroke) {
          const wcPad = 6;
          const cx0 = clamp(Math.floor(dirty.x - wcPad), 0, width);
          const cy0 = clamp(Math.floor(dirty.y - wcPad), 0, height);
          const cx1 = clamp(Math.ceil(dirty.x + dirty.w + wcPad), 0, width);
          const cy1 = clamp(Math.ceil(dirty.y + dirty.h + wcPad), 0, height);
          if (cx1 > cx0 && cy1 > cy0) {
            commitDirty = { x: cx0, y: cy0, w: cx1 - cx0, h: cy1 - cy0 };
          }
        }

        const canUseTileMask = Boolean(
          finalSession.dirtyTileMask &&
            finalSession.tileCols &&
            finalSession.tileRows &&
            !isWatercolorStroke
        );
        const beforeTiles = canUseTileMask
          ? captureTouchedTilesBefore(
              tctx,
              commitDirty,
              width,
              height,
              finalSession.dirtyTileMask,
              finalSession.tileCols,
              finalSession.tileRows
            )
          : null;
        const before = beforeTiles
          ? null
          : tctx.getImageData(commitDirty.x, commitDirty.y, commitDirty.w, commitDirty.h);

        if (isWatercolorStroke) {
          // Commit crisp Wet-on-Dry portion immediately (wet portion blooms live via WatercolorFluidSim!)
          tctx.save();
          if (selectionRegionRef.current) {
            applySelectionClip(tctx, selectionRegionRef.current, width, height);
          }
          applyWatercolorDiffusion(
            tctx,
            liveCanvas,
            dirty,
            finalSession.wetness,
            paperTextureRef.current,
            activeLayer.alphaLock,
            hasUnderPaperWater && simNow ? simNow.waterCanvas : null,
            hasUnderPaperWater && simNow ? simNow.scale : 0.25,
            finalSession.opacity,
            hasUnderPaperWater
          );
          tctx.restore();
        } else {
          tctx.save();
          if (selectionRegionRef.current) {
            applySelectionClip(tctx, selectionRegionRef.current, width, height);
          }
          if (finalSession.tool === 'eraser') {
            tctx.globalCompositeOperation = 'destination-out';
            tctx.globalAlpha = finalSession.opacity;
          } else {
            tctx.globalCompositeOperation = activeLayer.alphaLock ? 'source-atop' : 'source-over';
            tctx.globalAlpha = finalSession.opacity;
          }
          // Copy ONLY the stroke's dirty rect instead of all 2400x3200 pixels
          tctx.drawImage(
            liveCanvas,
            dirty.x,
            dirty.y,
            dirty.w,
            dirty.h,
            dirty.x,
            dirty.y,
            dirty.w,
            dirty.h
          );
          tctx.restore();
        }

        const tilePatch = beforeTiles
          ? captureSparseTilePatchFromMask(activeId, beforeTiles, tctx, width, height)
          : before
          ? captureSparseTilePatch(activeId, commitDirty, before, tctx, width, height)
          : null;
        if (tilePatch) {
          const strokeEntry: HistoryEntry = { type: 'tile-patch', patch: tilePatch };
          pushHistory(strokeEntry);
          if (
            collabRoomCodeRef.current &&
            activeId === collabLayerIdRef.current &&
            finalSession.recordedPoints.length > 0 &&
            collabClientRef.current
          ) {
            const rawPts = finalSession.recordedPoints;
            const maxSyncPts = 900;
            const step = rawPts.length > maxSyncPts ? (rawPts.length - 1) / (maxSyncPts - 1) : 1;
            const points: CollabStrokePoint[] = [];
            const baseTs = rawPts[0]?.t ?? finalSession.lastPoint.timestamp;
            if (step === 1) {
              for (let i = 0; i < rawPts.length; i++) {
                points.push({
                  x: rawPts[i].x,
                  y: rawPts[i].y,
                  pressure: rawPts[i].p,
                  t: Math.max(0, Math.round((rawPts[i].t ?? baseTs) - baseTs)),
                });
              }
            } else {
              for (let i = 0; i < maxSyncPts; i++) {
                const idx = Math.min(rawPts.length - 1, Math.round(i * step));
                points.push({
                  x: rawPts[idx].x,
                  y: rawPts[idx].y,
                  pressure: rawPts[idx].p,
                  t: Math.max(0, Math.round((rawPts[idx].t ?? baseTs) - baseTs)),
                });
              }
            }

            const opId = collabStrokeIdRef.current || createId('op');
            const strokeOp: CollabOp = {
              id: opId,
              kind: 'stroke',
              authorId: collabSelfIdRef.current,
              authorName: collabDisplayNameRef.current.trim() || 'Artist',
              tool: finalSession.tool,
              color: finalSession.color,
              settings: { ...toolSettingsRef.current[finalSession.tool] },
              points,
              symmetry: finalSession.symmetry,
              seed: finalSession.initialSeed,
              ts: Date.now(),
            };
            collabAppliedOpIdsRef.current.add(opId);
            collabOpsRef.current.push(strokeOp);
            collabHistoryOpsRef.current.set(strokeEntry, strokeOp);
            collabClientRef.current.send({ type: 'op:commit', op: strokeOp }, true);
          }
        } else {
          markLayersDirty([activeId], commitDirty);
        }
        collabStrokeIdRef.current = null;

        // Record wet paint & paper moisture into downscaled offscreen buffers
        if (finalSession.tool === 'eraser') {
          if (wetPaintLayerIdRef.current === activeId) {
            const s = wetPaintScaleRef.current;
            const dx = dirty.x * s;
            const dy = dirty.y * s;
            const dw = dirty.w * s;
            const dh = dirty.h * s;
            if (hasWetPigmentRef.current && wetPaintCanvasRef.current) {
              const wctx = wetPaintCanvasRef.current.getContext('2d', { willReadFrequently: true });
              if (wctx) {
                wctx.save();
                if (selectionRegionRef.current) {
                  wctx.scale(s, s);
                  applySelectionClip(wctx, selectionRegionRef.current, width, height);
                  wctx.setTransform(1, 0, 0, 1, 0, 0);
                }
                wctx.globalCompositeOperation = 'destination-out';
                wctx.globalAlpha = finalSession.opacity;
                wctx.drawImage(liveCanvas, dirty.x, dirty.y, dirty.w, dirty.h, dx, dy, dw, dh);
                wctx.restore();
                syncWetPixelsPatch(wctx, dx - 1, dy - 1, dw + 2, dh + 2);
              }
            }
            if (wcSimRef.current && wcSimRef.current.layerId === activeId) {
              wcSimRef.current.eraseFromCanvas(liveCanvas, dirty, finalSession.opacity);
            }
          }
        } else if (finalSession.wetness > 0.05 || finalSession.mixSpeed > 0.05) {
          const wetCanvas = ensureWetPaintCanvas(width, height, activeId);
          const wctx = wetCanvas.getContext('2d', { willReadFrequently: true });
          if (wctx) {
            const s = wetPaintScaleRef.current;
            const dx = dirty.x * s;
            const dy = dirty.y * s;
            const dw = dirty.w * s;
            const dh = dirty.h * s;
            wctx.save();
            if (selectionRegionRef.current) {
              wctx.scale(s, s);
              applySelectionClip(wctx, selectionRegionRef.current, width, height);
              wctx.setTransform(1, 0, 0, 1, 0, 0);
            }
            wctx.globalCompositeOperation = activeLayer.alphaLock ? 'source-atop' : 'source-over';
            const effectiveWet = Math.max(finalSession.wetness, finalSession.mixSpeed);
            wctx.globalAlpha = clamp(
              finalSession.opacity * (0.45 + effectiveWet * 0.55),
              0.15,
              1
            );
            wctx.drawImage(liveCanvas, dirty.x, dirty.y, dirty.w, dirty.h, dx, dy, dw, dh);
            wctx.restore();
            syncWetPixelsPatch(wctx, dx - 1, dy - 1, dw + 2, dh + 2);
            hasWetPigmentRef.current = true;
            if (!hasWetPaintRef.current) {
              hasWetPaintRef.current = true;
              setHasWetPaint(true);
            }
          }
          // Fresh watercolor washes also leave damp moisture on the paper so follow-up strokes bloom Wet-on-Wet
          if (isWatercolorStroke && finalSession.wetness > 0.16) {
            depositPaperWater(
              liveCanvas,
              dirty,
              clamp(finalSession.opacity * (0.48 + finalSession.wetness * 0.48), 0.25, 0.88),
              width,
              height,
              activeId
            );
          }
        }
      }

      clearLiveStrokeCanvas(dirty);
      dryLayerSnapshotRef.current = null;
      strokeSessionRef.current = null;
      perspectiveAxisRef.current = null;
      rulerStrokeAxisRef.current = null;
      drawingPointerIdRef.current = null;
      strokeEnteredCanvasRef.current = false;
      strokeLastRawPosRef.current = null;
      clearToolbarProximity();
      updatePointerCursor(null);
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
    },
    [
      cancelActiveStroke,
      clearLiveStrokeCanvas,
      clearToolbarProximity,
      ensureWetPaintCanvas,
      markLayersDirty,
      pushHistory,
      scheduleAutosave,
      scheduleComposite,
      syncWetPixelsPatch,
      updatePointerCursor,
    ]
  );

  // Undo (byte-budgeted)
  const handleUndo = useCallback(() => {
    // If an unbaked live watercolor bloom is currently flowing, undo cancels it cleanly right away
    if (wcSimRef.current?.hasVisualPigment()) {
      if (wcSimRafRef.current !== null) {
        cancelAnimationFrame(wcSimRafRef.current);
        wcSimRafRef.current = null;
      }
      wcSimRef.current.clearPigmentOnly();
      scheduleComposite();
      return;
    }
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    const entryBytes = estimateHistoryEntryBytes(entry);
    undoBytesRef.current = Math.max(0, undoBytesRef.current - entryBytes);
    redoStackRef.current.push(entry);
    redoBytesRef.current += entryBytes;

    if (entry.type === 'tile-patch') {
      const c = layerCanvasesRef.current.get(entry.patch.layerId);
      const ctx = c?.getContext('2d');
      if (ctx) {
        applySparseTilePatch(ctx, entry.patch, 'before');
      }
    } else if (entry.type === 'patch') {
      const c = layerCanvasesRef.current.get(entry.layerId);
      c?.getContext('2d')?.putImageData(entry.before, entry.rect.x, entry.rect.y);
    } else if (entry.type === 'multi-patch') {
      for (const p of entry.patches) {
        const c = layerCanvasesRef.current.get(p.layerId);
        c?.getContext('2d')?.putImageData(p.before, p.rect.x, p.rect.y);
      }
    } else if (entry.type === 'layer-add') {
      releaseCanvas(layerCanvasesRef.current.get(entry.layer.id));
      layerCanvasesRef.current.delete(entry.layer.id);
      setLayers((prev) => prev.filter((l) => l.id !== entry.layer.id));
      setActiveLayerId(entry.prevActiveId);
    } else if (entry.type === 'layer-delete') {
      const { width, height } = canvasSizeRef.current;
      const restored = createOffscreenCanvas(width, height);
      restored.getContext('2d')?.putImageData(entry.imageData, 0, 0);
      layerCanvasesRef.current.set(entry.layer.id, restored);
      setLayers((prev) => {
        const next = [...prev];
        next.splice(entry.index, 0, entry.layer);
        return next;
      });
      setActiveLayerId(entry.prevActiveId);
    } else if (entry.type === 'layer-merge') {
      const { width, height } = canvasSizeRef.current;
      const restoredUpper = createOffscreenCanvas(width, height);
      restoredUpper.getContext('2d')?.putImageData(entry.upperData, 0, 0);
      layerCanvasesRef.current.set(entry.upperLayer.id, restoredUpper);

      const lowerCanvas = layerCanvasesRef.current.get(entry.lowerLayerId);
      lowerCanvas?.getContext('2d')?.putImageData(entry.lowerBefore, 0, 0);

      setLayers((prev) => {
        const next = [...prev];
        next.splice(entry.upperIndex, 0, entry.upperLayer);
        return next;
      });
      setActiveLayerId(entry.prevActiveId);
    } else if (entry.type === 'layers-merge') {
      const { width, height } = canvasSizeRef.current;
      for (const removed of entry.removedLayers) {
        const restored = createOffscreenCanvas(width, height);
        restored.getContext('2d')?.putImageData(removed.data, 0, 0);
        layerCanvasesRef.current.set(removed.layer.id, restored);
      }
      const targetCanvas = layerCanvasesRef.current.get(entry.targetLayerId);
      targetCanvas?.getContext('2d')?.putImageData(entry.targetBefore, 0, 0);
      layersRef.current = entry.beforeLayers;
      activeLayerIdRef.current = entry.prevActiveId;
      setLayers(entry.beforeLayers);
      setActiveLayerId(entry.prevActiveId);
    } else if (entry.type === 'layer-reorder') {
      setLayers((prev) => {
        const next = [...prev];
        const [moved] = next.splice(entry.toIndex, 1);
        next.splice(entry.fromIndex, 0, moved);
        return next;
      });
    } else if (entry.type === 'layer-visibility') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, visible: entry.before } : l))
      );
    } else if (entry.type === 'layer-opacity') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, opacity: entry.before } : l))
      );
    } else if (entry.type === 'layer-blend') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, blendMode: entry.before } : l))
      );
    } else if (entry.type === 'layer-alphalock') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, alphaLock: entry.before } : l))
      );
    } else if (entry.type === 'layer-clip') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, clipped: entry.before } : l))
      );
    } else if (entry.type === 'layer-adjustment') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, adjustment: entry.before } : l))
      );
    } else if (entry.type === 'group-mask-patch') {
      const mc = groupMaskCanvasesRef.current.get(entry.groupId);
      const mctx = mc?.getContext('2d');
      if (mctx) {
        applySparseTilePatch(mctx, entry.patch, 'before');
        saveCacheRef.current.dirtyGroupMaskIds?.add(entry.groupId);
      }
    } else if (entry.type === 'vector-strokes') {
      const nextLayers = layersRef.current.map((l) =>
        l.id === entry.layerId ? { ...l, vectorStrokes: entry.before } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      const vc = layerCanvasesRef.current.get(entry.layerId);
      if (vc) {
        renderVectorLayerToCanvas(entry.before, vc);
      }
    }

    const affected = getHistoryAffectedLayerIds(entry);
    if (affected.length > 0) markLayersDirty(affected, getHistoryDirtyRect(entry));
    else invalidateLayerStackCache();

    const collabOp = collabHistoryOpsRef.current.get(entry);
    if (
      collabOp &&
      collabRoomCodeRef.current &&
      collabAppliedOpIdsRef.current.has(collabOp.id)
    ) {
      collabAppliedOpIdsRef.current.delete(collabOp.id);
      collabOpsRef.current = collabOpsRef.current.filter((o) => o.id !== collabOp.id);
      rebuildCollabLayerFromBaseAndOps();
      collabClientRef.current?.send({ type: 'op:undo', targetOpId: collabOp.id }, true);
    }

    clearWetPaintCanvas();
    syncHistoryMeta();
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    triggerFeedbackCue('undo');
    const undoActionLabel =
      entry.type === 'tile-patch' || entry.type === 'patch' || entry.type === 'multi-patch'
        ? 'Stroke'
        : entry.type === 'layer-add'
        ? 'New Layer'
        : entry.type === 'layer-delete'
        ? 'Delete Layer'
        : entry.type === 'layer-merge' || entry.type === 'layers-merge'
        ? 'Merge'
        : entry.type === 'layer-reorder'
        ? 'Reorder'
        : entry.type === 'layer-visibility'
        ? 'Visibility'
        : entry.type === 'layer-opacity'
        ? 'Opacity'
        : entry.type === 'layer-blend'
        ? 'Blend Mode'
        : entry.type === 'layer-alphalock'
        ? 'Alpha Lock'
        : entry.type === 'layer-clip'
        ? 'Clipping Mask'
        : entry.type === 'layer-adjustment'
        ? 'Adjustment'
        : entry.type === 'group-mask-patch'
        ? 'Mask'
        : entry.type === 'vector-strokes'
        ? 'Vector Stroke'
        : null;
    if (!gestureMetaRef.current.rapidTriggered) {
      showToast(undoActionLabel ? `Undid · ${undoActionLabel}` : 'Undid');
    }
    if (interfacePrefsRef.current.spokenFeedback && !gestureMetaRef.current.rapidTriggered) {
      speakAccessibilityText(undoActionLabel ? `Undo ${undoActionLabel}` : 'Undo');
    }
  }, [
    clearWetPaintCanvas,
    invalidateLayerStackCache,
    markLayersDirty,
    rebuildCollabLayerFromBaseAndOps,
    scheduleAutosave,
    scheduleComposite,
    showToast,
    syncHistoryMeta,
    triggerFeedbackCue,
  ]);

  // Redo
  const handleRedo = useCallback(() => {
    const entry = redoStackRef.current.pop();
    if (!entry) return;
    const entryBytes = estimateHistoryEntryBytes(entry);
    redoBytesRef.current = Math.max(0, redoBytesRef.current - entryBytes);
    undoStackRef.current.push(entry);
    undoBytesRef.current += entryBytes;

    if (entry.type === 'tile-patch') {
      const c = layerCanvasesRef.current.get(entry.patch.layerId);
      const ctx = c?.getContext('2d');
      if (ctx) {
        applySparseTilePatch(ctx, entry.patch, 'after');
      }
    } else if (entry.type === 'patch') {
      const c = layerCanvasesRef.current.get(entry.layerId);
      c?.getContext('2d')?.putImageData(entry.after, entry.rect.x, entry.rect.y);
    } else if (entry.type === 'multi-patch') {
      for (const p of entry.patches) {
        const c = layerCanvasesRef.current.get(p.layerId);
        c?.getContext('2d')?.putImageData(p.after, p.rect.x, p.rect.y);
      }
    } else if (entry.type === 'layer-add') {
      const { width, height } = canvasSizeRef.current;
      const fresh = createOffscreenCanvas(width, height);
      if (entry.layer.kind === 'vector' && entry.layer.vectorStrokes?.length) {
        renderVectorLayerToCanvas(entry.layer.vectorStrokes, fresh);
      } else if (entry.imageData) {
        fresh.getContext('2d')?.putImageData(entry.imageData, 0, 0);
      }
      layerCanvasesRef.current.set(entry.layer.id, fresh);
      setLayers((prev) => {
        const next = [...prev];
        next.splice(entry.index, 0, entry.layer);
        return next;
      });
      setActiveLayerId(entry.keepPrevActive ? entry.prevActiveId : entry.layer.id);
    } else if (entry.type === 'layer-delete') {
      releaseCanvas(layerCanvasesRef.current.get(entry.layer.id));
      layerCanvasesRef.current.delete(entry.layer.id);
      setLayers((prev) => prev.filter((l) => l.id !== entry.layer.id));
      setActiveLayerId(entry.nextActiveId);
    } else if (entry.type === 'layer-merge') {
      releaseCanvas(layerCanvasesRef.current.get(entry.upperLayer.id));
      layerCanvasesRef.current.delete(entry.upperLayer.id);
      const lowerCanvas = layerCanvasesRef.current.get(entry.lowerLayerId);
      lowerCanvas?.getContext('2d')?.putImageData(entry.lowerAfter, 0, 0);
      setLayers((prev) => prev.filter((l) => l.id !== entry.upperLayer.id));
      setActiveLayerId(entry.lowerLayerId);
    } else if (entry.type === 'layers-merge') {
      for (const removed of entry.removedLayers) {
        releaseCanvas(layerCanvasesRef.current.get(removed.layer.id));
        layerCanvasesRef.current.delete(removed.layer.id);
      }
      const targetCanvas = layerCanvasesRef.current.get(entry.targetLayerId);
      targetCanvas?.getContext('2d')?.putImageData(entry.targetAfter, 0, 0);
      layersRef.current = entry.afterLayers;
      activeLayerIdRef.current = entry.nextActiveId;
      setLayers(entry.afterLayers);
      setActiveLayerId(entry.nextActiveId);
    } else if (entry.type === 'layer-reorder') {
      setLayers((prev) => {
        const next = [...prev];
        const [moved] = next.splice(entry.fromIndex, 1);
        next.splice(entry.toIndex, 0, moved);
        return next;
      });
    } else if (entry.type === 'layer-visibility') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, visible: entry.after } : l))
      );
    } else if (entry.type === 'layer-opacity') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, opacity: entry.after } : l))
      );
    } else if (entry.type === 'layer-blend') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, blendMode: entry.after } : l))
      );
    } else if (entry.type === 'layer-alphalock') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, alphaLock: entry.after } : l))
      );
    } else if (entry.type === 'layer-clip') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, clipped: entry.after } : l))
      );
    } else if (entry.type === 'layer-adjustment') {
      setLayers((prev) =>
        prev.map((l) => (l.id === entry.layerId ? { ...l, adjustment: entry.after } : l))
      );
    } else if (entry.type === 'group-mask-patch') {
      const mc = groupMaskCanvasesRef.current.get(entry.groupId);
      const mctx = mc?.getContext('2d');
      if (mctx) {
        applySparseTilePatch(mctx, entry.patch, 'after');
        saveCacheRef.current.dirtyGroupMaskIds?.add(entry.groupId);
      }
    } else if (entry.type === 'vector-strokes') {
      const nextLayers = layersRef.current.map((l) =>
        l.id === entry.layerId ? { ...l, vectorStrokes: entry.after } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      const vc = layerCanvasesRef.current.get(entry.layerId);
      if (vc) {
        renderVectorLayerToCanvas(entry.after, vc);
      }
    }

    const affected = getHistoryAffectedLayerIds(entry);
    if (affected.length > 0) markLayersDirty(affected, getHistoryDirtyRect(entry));
    else invalidateLayerStackCache();

    const collabOp = collabHistoryOpsRef.current.get(entry);
    if (
      collabOp &&
      collabRoomCodeRef.current &&
      !collabAppliedOpIdsRef.current.has(collabOp.id)
    ) {
      collabAppliedOpIdsRef.current.add(collabOp.id);
      collabOpsRef.current.push(collabOp);
      rebuildCollabLayerFromBaseAndOps();
      collabClientRef.current?.send({ type: 'op:commit', op: collabOp }, true);
    }

    clearWetPaintCanvas();
    dryLayerSnapshotRef.current = null;
    syncHistoryMeta();
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    triggerFeedbackCue('redo');
    const redoActionLabel =
      entry.type === 'tile-patch' || entry.type === 'patch' || entry.type === 'multi-patch'
        ? 'Stroke'
        : entry.type === 'layer-add'
        ? 'New Layer'
        : entry.type === 'layer-delete'
        ? 'Delete Layer'
        : entry.type === 'layer-merge' || entry.type === 'layers-merge'
        ? 'Merge'
        : entry.type === 'layer-reorder'
        ? 'Reorder'
        : entry.type === 'layer-visibility'
        ? 'Visibility'
        : entry.type === 'layer-opacity'
        ? 'Opacity'
        : entry.type === 'layer-blend'
        ? 'Blend Mode'
        : entry.type === 'layer-alphalock'
        ? 'Alpha Lock'
        : entry.type === 'layer-clip'
        ? 'Clipping Mask'
        : entry.type === 'layer-adjustment'
        ? 'Adjustment'
        : entry.type === 'group-mask-patch'
        ? 'Mask'
        : entry.type === 'vector-strokes'
        ? 'Vector Stroke'
        : null;
    if (!gestureMetaRef.current.rapidTriggered) {
      showToast(redoActionLabel ? `Redid · ${redoActionLabel}` : 'Redid');
    }
    if (interfacePrefsRef.current.spokenFeedback && !gestureMetaRef.current.rapidTriggered) {
      speakAccessibilityText(redoActionLabel ? `Redo ${redoActionLabel}` : 'Redo');
    }
  }, [
    clearWetPaintCanvas,
    invalidateLayerStackCache,
    markLayersDirty,
    rebuildCollabLayerFromBaseAndOps,
    scheduleAutosave,
    scheduleComposite,
    showToast,
    syncHistoryMeta,
    triggerFeedbackCue,
  ]);

  // Late-bound gesture & shortcut callback ref (keeps pointer handlers stable)
  const gestureCallbacksRef = useRef<{
    clearActiveLayer: () => void;
    toggleFullscreen: () => void;
    copy: () => void;
    cut: () => void;
    paste: () => void;
    toggleSelection: () => void;
    toggleTransform: () => void;
    adjustBrushSize: (delta: number) => void;
  }>({
    clearActiveLayer: () => {},
    toggleFullscreen: () => {},
    copy: () => {},
    cut: () => {},
    paste: () => {},
    toggleSelection: () => {},
    toggleTransform: () => {},
    adjustBrushSize: () => {},
  });

  const cancelRapidHistory = useCallback(() => {
    const rh = rapidHistoryRef.current;
    if (rh.timerId !== null) {
      window.clearTimeout(rh.timerId);
      rh.timerId = null;
    }
    if (rh.intervalId !== null) {
      window.clearInterval(rh.intervalId);
      rh.intervalId = null;
    }
    rh.count = 0;
  }, []);

  const cancelTouchHoldEyedropper = useCallback(() => {
    const th = touchHoldEyedropperRef.current;
    if (th.timerId !== null) {
      window.clearTimeout(th.timerId);
      th.timerId = null;
    }
    th.pointerId = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelRapidHistory();
      cancelTouchHoldEyedropper();
      if (timelapseTimerRef.current !== null) {
        window.clearTimeout(timelapseTimerRef.current);
        timelapseTimerRef.current = null;
      }
    };
  }, [cancelRapidHistory, cancelTouchHoldEyedropper]);

  // Unified Pointer Events handler (Full Procreate Multi-Touch & Single-Touch Gestures)
  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (transformStateRef.current) return;
      closeAllPopovers();

      if (e.pointerType === 'mouse' && e.button === 2) return;

      if (eyedropperModeRef.current) {
        beginEyedropperSession(e.pointerId, e.clientX, e.clientY, false, undefined, e.pointerType);
        return;
      }

      if (e.pointerType === 'mouse' && (e.button === 1 || spacePanRef.current.held)) {
        e.currentTarget.setPointerCapture(e.pointerId);
        spacePanRef.current.dragging = true;
        spacePanRef.current.lastX = e.clientX;
        spacePanRef.current.lastY = e.clientY;
        return;
      }

      const activeDrawingId = drawingPointerIdRef.current;
      const activeDrawingPtr =
        activeDrawingId !== null ? activePointersRef.current.get(activeDrawingId) : undefined;
      if (e.pointerType === 'touch' && activeDrawingPtr?.pointerType === 'pen') {
        const qs = quickShapeRef.current;
        const contactW = e.width || 0;
        const contactH = e.height || 0;
        const isDeliberateFinger = contactW <= 42 && contactH <= 42;
        if (qs.snapped && qs.constraintPointerId === null && isDeliberateFinger) {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture failures
          }
          qs.constraintPointerId = e.pointerId;
          gestureMetaRef.current.wasPinchOrMulti = true;
          gestureMetaRef.current.threeTriggered = true;
          updateSnappedQuickShape(qs.lastCanvasPos ?? qs.dragStartCanvas, true, true);
        }
        return;
      }

      if (e.pointerType === 'pen' && interfacePrefsRef.current.sPenOnlyMode === 'palm-reject') {
        for (const [pid, info] of activePointersRef.current) {
          if (info.pointerType === 'touch') {
            activePointersRef.current.delete(pid);
          }
        }
        pinchStateRef.current.active = false;
      }

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic or already-released pointers
      }

      const now = performance.now();
      activePointersRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        pointerType: e.pointerType,
        downTime: now,
      });

      const count = activePointersRef.current.size;

      if (count === 1) {
        cancelRapidHistory();
        cancelTouchHoldEyedropper();
        gestureMetaRef.current = {
          maxPointers: 1,
          startTime: now,
          maxMove: 0,
          wasPinchOrMulti: false,
          threeStartMidX: 0,
          threeStartMidY: 0,
          threeLastX: 0,
          threeDir: 0,
          threeReversals: 0,
          threeTravelX: 0,
          threeTriggered: false,
          rapidTriggered: false,
        };

        if (singleTouchPanModeRef.current && e.pointerType !== 'pen') {
          spacePanRef.current.dragging = true;
          spacePanRef.current.lastX = e.clientX;
          spacePanRef.current.lastY = e.clientY;
          return;
        }

        let fingerAutoBlendStroke = false;
        if (e.pointerType === 'touch') {
          const prefsNow = interfacePrefsRef.current;
          const palmMode = prefsNow.sPenOnlyMode;
          if (palmMode === 'finger-pan') {
            spacePanRef.current.dragging = true;
            spacePanRef.current.lastX = e.clientX;
            spacePanRef.current.lastY = e.clientY;
            return;
          }
          const allowFingerBlend =
            prefsNow.sPenFingerBlend &&
            (sPenDetectedRef.current || palmMode === 'palm-reject');
          if (allowFingerBlend) {
            const contactW = e.width || 0;
            const contactH = e.height || 0;
            const isLikelyPalm =
              contactW > 42 ||
              contactH > 42 ||
              (e.pressure > 0.85 && (contactW > 30 || contactH > 30));
            const inPostPenGrace = now - lastSPenStrokeEndRef.current < 240;
            if (isLikelyPalm || inPostPenGrace) {
              return;
            }
            fingerAutoBlendStroke = true;
          } else if (palmMode === 'palm-reject') {
            return;
          }
        }

        // Samsung S Pen Side Barrel Button & Double-Press Shortcuts
        let sPenHoldEraseStroke = false;
        let sPenHoldBlendStroke = false;
        if (e.pointerType === 'pen') {
          sPenDetectedRef.current = true;
          const barrelDown = isSPenBarrelButtonDown(e);
          if (barrelDown) {
            const prefsNow = interfacePrefsRef.current;
            const wasAlreadyHeld = sPenBarrelHeldRef.current;
            const wasConsumedOnHover = sPenBarrelConsumedOnHoverRef.current;
            let isDoublePress = false;
            if (!wasAlreadyHeld) {
              isDoublePress = now - sPenLastBarrelTapRef.current < 380;
              sPenLastBarrelTapRef.current = now;
              sPenBarrelHeldRef.current = true;
              sPenBarrelConsumedOnHoverRef.current = false;
            }

            // If live hover-eyedropper was active when nib touched down, hand off cleanly to drag loupe
            if (sPenHoverEyedropperRef.current.active) {
              sPenHoverEyedropperRef.current.active = false;
              activePointersRef.current.delete(e.pointerId);
              beginEyedropperSession(e.pointerId, e.clientX, e.clientY, false, undefined, 'pen');
              return;
            }

            const chosenAction: SPenButtonAction =
              isDoublePress && prefsNow.sPenDoublePressAction !== 'off'
                ? prefsNow.sPenDoublePressAction
                : prefsNow.sPenButtonAction;

            if (chosenAction === 'hold-eraser') {
              sPenHoldEraseStroke = true;
              if (!wasAlreadyHeld) {
                triggerSPenHaptic(prefsNow.sPenHaptics, 10);
              }
            } else if (chosenAction === 'hold-blend') {
              sPenHoldBlendStroke = true;
              if (!wasAlreadyHeld) {
                triggerSPenHaptic(prefsNow.sPenHaptics, 10);
              }
            } else if (chosenAction === 'eyedropper') {
              if (!wasAlreadyHeld) {
                triggerSPenHaptic(prefsNow.sPenHaptics, 12);
              }
              activePointersRef.current.delete(e.pointerId);
              beginEyedropperSession(e.pointerId, e.clientX, e.clientY, false, undefined, 'pen');
              return;
            } else if (wasAlreadyHeld && wasConsumedOnHover) {
              // Discrete action already executed on hover rising edge; let nib draw normally
            } else if (chosenAction === 'toggle-eraser') {
              triggerSPenHaptic(prefsNow.sPenHaptics, 14);
              activePointersRef.current.delete(e.pointerId);
              if (activeToolRef.current === 'eraser') {
                const nextBrush = activeBrushRef.current;
                const slotIdx = dockSlotsRef.current.indexOf(nextBrush);
                if (slotIdx !== -1) {
                  activeSlotIndexRef.current = slotIdx;
                  setActiveSlotIndex(slotIdx);
                }
                activeToolRef.current = nextBrush;
                setActiveTool(nextBrush);
                showToast(`S Pen · ${TOOL_DESCRIPTIONS[nextBrush].label}`);
              } else {
                const slotIdx = dockSlotsRef.current.indexOf('eraser');
                if (slotIdx !== -1) {
                  activeSlotIndexRef.current = slotIdx;
                  setActiveSlotIndex(slotIdx);
                }
                activeToolRef.current = 'eraser';
                setActiveTool('eraser');
                showToast('S Pen · Eraser');
              }
              return;
            } else if (chosenAction === 'toggle-blend') {
              triggerSPenHaptic(prefsNow.sPenHaptics, 14);
              activePointersRef.current.delete(e.pointerId);
              if (activeToolRef.current === 'blend') {
                const nextBrush = activeBrushRef.current;
                const slotIdx = dockSlotsRef.current.indexOf(nextBrush);
                if (slotIdx !== -1) {
                  activeSlotIndexRef.current = slotIdx;
                  setActiveSlotIndex(slotIdx);
                }
                activeToolRef.current = nextBrush;
                setActiveTool(nextBrush);
                showToast(`S Pen · ${TOOL_DESCRIPTIONS[nextBrush].label}`);
              } else {
                const slotIdx = dockSlotsRef.current.indexOf('blend');
                if (slotIdx !== -1) {
                  activeSlotIndexRef.current = slotIdx;
                  setActiveSlotIndex(slotIdx);
                }
                activeToolRef.current = 'blend';
                setActiveTool('blend');
                showToast('S Pen · Blend');
              }
              return;
            } else if (chosenAction === 'value-check') {
              triggerSPenHaptic(prefsNow.sPenHaptics, 12);
              activePointersRef.current.delete(e.pointerId);
              const nextVal = !valueCheckModeRef.current;
              valueCheckModeRef.current = nextVal;
              setValueCheckMode(nextVal);
              showToast(nextVal ? 'Value Check · B&W' : 'Value Check · Color');
              return;
            } else if (chosenAction === 'quickmenu') {
              triggerSPenHaptic(prefsNow.sPenHaptics, 14);
              activePointersRef.current.delete(e.pointerId);
              closeAllPopovers();
              setQuickMenu({ open: true, anchor: { x: e.clientX, y: e.clientY } });
              return;
            } else if (chosenAction === 'undo') {
              triggerSPenHaptic(prefsNow.sPenHaptics, 12);
              activePointersRef.current.delete(e.pointerId);
              handleUndo();
              showToast('S Pen · Undo');
              return;
            } else if (chosenAction === 'color-picker') {
              triggerSPenHaptic(prefsNow.sPenHaptics, 12);
              activePointersRef.current.delete(e.pointerId);
              closeAllPopovers();
              setColorOpen(true);
              return;
            }
          } else {
            sPenBarrelHeldRef.current = false;
            sPenBarrelConsumedOnHoverRef.current = false;
          }
        }

        const eff = getEffectiveClientPoint(e.clientX, e.clientY, e.pointerType);
        const initialCanvasPos = clientToCanvas(eff.x, eff.y);
        const { width: docWidth, height: docHeight } = canvasSizeRef.current;
        if (
          initialCanvasPos.x < 0 ||
          initialCanvasPos.x > docWidth ||
          initialCanvasPos.y < 0 ||
          initialCanvasPos.y > docHeight
        ) {
          return;
        }
        const tool: ToolType = sPenHoldEraseStroke
          ? 'eraser'
          : sPenHoldBlendStroke || fingerAutoBlendStroke
          ? 'blend'
          : activeToolRef.current;

        // Procreate Touch & Hold Eyedropper timer (cancels initial dot if held stationary)
        if (
          interfacePrefsRef.current.touchHoldAction === 'eyedropper' &&
          !sPenHoldEraseStroke &&
          !sPenHoldBlendStroke
        ) {
          const holdPointerId = e.pointerId;
          const holdClientX = e.clientX;
          const holdClientY = e.clientY;
          touchHoldEyedropperRef.current = {
            pointerId: holdPointerId,
            startX: holdClientX,
            startY: holdClientY,
            timerId: window.setTimeout(() => {
              if (
                activePointersRef.current.size !== 1 ||
                !activePointersRef.current.has(holdPointerId)
              ) {
                return;
              }
              const trackedPtr = activePointersRef.current.get(holdPointerId);
              if (!trackedPtr) return;
              if (Math.hypot(trackedPtr.x - holdClientX, trackedPtr.y - holdClientY) > 12) {
                return;
              }
              cancelTouchHoldEyedropper();
              resetShapeHold();
              resetQuickShape();
              cancelActiveStroke();
              activePointersRef.current.delete(holdPointerId);
              beginEyedropperSession(holdPointerId, trackedPtr.x, trackedPtr.y, false);
            }, clamp(interfacePrefsRef.current.touchHoldDelayMs || 420, 220, 1000)),
          };
        }

        if (tool !== 'fill' || fingerPointerRef.current.enabled || rulerRef.current.showEdgeRulers) {
          updatePointerCursor({
            fingerX: e.clientX,
            fingerY: e.clientY,
            tipX: eff.x,
            tipY: eff.y,
            visible: true,
            pointerType: e.pointerType,
            isHovering: false,
            pressure:
              e.pointerType === 'pen' && e.pressure > 0
                ? normalizeSPenHardwarePressure(e.pressure)
                : e.pressure > 0
                ? clamp(e.pressure, 0.15, 1)
                : 0.62,
            tiltX: e.tiltX || 0,
            tiltY: e.tiltY || 0,
            twist: e.twist || 0,
          });
        }

        if (tool === 'fill') {
          if (editingGroupMaskIdRef.current) {
            showToast('Use a brush or eraser to paint the Group Mask');
            return;
          }
          const fillLayer = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
          if (fillLayer?.kind === 'adjustment') {
            setEditingAdjustmentLayerId(fillLayer.id);
            showToast('Adjustment layer — edit GPU shader or switch to a paint layer');
            return;
          }
          if (fillLayer?.kind === 'vector') {
            showToast('Vector Ink layer — use any pen/brush or eraser (or Rasterize)');
            return;
          }
          drawingPointerIdRef.current = e.pointerId;
          return;
        }

        const editingMaskGroupId = editingGroupMaskIdRef.current;
        const activeLayer = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
        if (editingMaskGroupId) {
          const targetGroup = layerGroupsRef.current.find((g) => g.id === editingMaskGroupId);
          if (!targetGroup || !targetGroup.visible) {
            showToast('Group is hidden');
            return;
          }
          if (tool === 'blend') {
            showToast('Use any brush or eraser to paint the Group Mask');
            return;
          }
        } else {
          if (!activeLayer || !activeLayer.visible) {
            showToast('Active layer is hidden');
            return;
          }
          if (activeLayer.kind === 'adjustment') {
            setEditingAdjustmentLayerId(activeLayer.id);
            showToast('Adjustment layer — edit GPU shader or select a paint layer');
            return;
          }
        }

        let pos = clientToCanvas(eff.x, eff.y);
        const { width, height } = canvasSizeRef.current;
        ensureDocumentBuffers(width, height);

        // Straightedge Proportion Ruler Snap initialization
        rulerStrokeAxisRef.current = null;
        const activeRuler = rulerRef.current;
        if (activeRuler.showProportionBar && activeRuler.snapToRuler && tool !== 'blend') {
          const rdx = activeRuler.x2 - activeRuler.x1;
          const rdy = activeRuler.y2 - activeRuler.y1;
          const rlen = Math.hypot(rdx, rdy);
          if (rlen > 1) {
            const ux = rdx / rlen;
            const uy = rdy / rlen;
            const nx = -uy;
            const ny = ux;
            const topEdgeOffsetCanvas = -22 / Math.max(0.05, viewportRef.current.scale);
            const ex = activeRuler.x1 + nx * topEdgeOffsetCanvas;
            const ey = activeRuler.y1 + ny * topEdgeOffsetCanvas;
            const distToEdge = Math.abs((pos.x - ex) * nx + (pos.y - ey) * ny);
            const snapBandCanvas = 40 / Math.max(0.05, viewportRef.current.scale);
            if (distToEdge <= snapBandCanvas) {
              const proj = (pos.x - ex) * ux + (pos.y - ey) * uy;
              pos = { x: ex + ux * proj, y: ey + uy * proj };
              rulerStrokeAxisRef.current = { ox: ex, oy: ey, ux, uy };
            } else {
              rulerStrokeAxisRef.current = { ox: pos.x, oy: pos.y, ux, uy };
            }
          }
        }

        const startsInsideCanvas = isPointInsideCanvas(pos.x, pos.y, width, height);
        strokeEnteredCanvasRef.current = startsInsideCanvas;
        strokeLastRawPosRef.current = { x: pos.x, y: pos.y, inside: startsInsideCanvas };

        // Phase 3: Pressure-Sensitive Vector Ink Layer live drawing & Vector Stroke Eraser
        if (!editingMaskGroupId && activeLayer?.kind === 'vector') {
          if (tool === 'blend') {
            showToast('Vector Ink layer — use any pen/brush or eraser (or Rasterize)');
            strokeEnteredCanvasRef.current = false;
            strokeLastRawPosRef.current = null;
            return;
          }
          const beforeStrokes = activeLayer.vectorStrokes ?? [];
          if (tool === 'eraser') {
            const eraserRadius = Math.max(8, (toolSettingsRef.current.eraser?.size ?? 24) * 0.5);
            let erasedCount = 0;
            if (startsInsideCanvas) {
              const res = eraseIntersectingVectorStrokes(
                beforeStrokes,
                [{ x: pos.x, y: pos.y }],
                eraserRadius
              );
              erasedCount = res.erasedCount;
              if (erasedCount > 0) {
                const nextLayers = layersRef.current.map((l) =>
                  l.id === activeLayer.id ? { ...l, vectorStrokes: res.remaining } : l
                );
                layersRef.current = nextLayers;
                setLayers(nextLayers);
                const vc = layerCanvasesRef.current.get(activeLayer.id);
                if (vc) renderVectorLayerToCanvas(res.remaining, vc);
                markLayersDirty([activeLayer.id]);
              }
            }
            activeVectorStrokeRef.current = {
              layerId: activeLayer.id,
              stroke: {
                id: createId('ve'),
                color: '#000000',
                opacity: 1,
                baseSize: eraserRadius * 2,
                taper: 0,
                streamline: 0,
                points: [],
              },
              isErasing: true,
              beforeStrokes,
              eraserPts: startsInsideCanvas ? [{ x: pos.x, y: pos.y }] : [],
              eraserRadius,
              erasedAny: erasedCount > 0,
            };
          } else {
            const vSettings = toolSettingsRef.current[tool];
            const prefsNow = interfacePrefsRef.current;
            const rawPressure =
              e.pointerType === 'pen' && e.pressure > 0
                ? normalizeSPenHardwarePressure(e.pressure)
                : 0.65;
            const initPressure = prefsNow.sPenPressureEnabled
              ? clamp(evaluateSPenPressureCurve(rawPressure, prefsNow.sPenPressureCurve), 0.08, 1)
              : 0.65;
            const newStroke: VectorInkStroke = {
              id: createId('vs'),
              color: colorRef.current,
              opacity: clamp(vSettings?.opacity ?? 1, 0.05, 1),
              baseSize: clamp(vSettings?.size ?? 12, 1, 220),
              taper: clamp(vSettings?.taper ?? 0.55, 0, 1),
              streamline: clamp(
                Math.max(vSettings?.streamline ?? 0.35, prefsNow.globalStabilization * 0.65),
                0,
                1
              ),
              points: startsInsideCanvas ? [{ x: pos.x, y: pos.y, pressure: initPressure }] : [],
            };
            activeVectorStrokeRef.current = {
              layerId: activeLayer.id,
              stroke: newStroke,
              isErasing: false,
              beforeStrokes,
              eraserPts: [],
              eraserRadius: 0,
              erasedAny: false,
            };
            if (startsInsideCanvas) {
              const live = liveStrokeCanvasRef.current;
              let liveCtx = liveStrokeCtxRef.current;
              if (live && (!liveCtx || liveCtx.canvas !== live)) {
                liveCtx = live.getContext('2d');
                liveStrokeCtxRef.current = liveCtx;
              }
              if (live && liveCtx) {
                liveCtx.imageSmoothingEnabled = true;
                liveCtx.imageSmoothingQuality = 'high';
                if (liveCanvasDirtyRef.current) {
                  liveCtx.clearRect(0, 0, width, height);
                }
                liveCanvasDirtyRef.current = true;
                const expanded = expandSymmetryVectorStrokes(
                  newStroke,
                  symmetryRef.current,
                  width,
                  height
                );
                for (const s of expanded) {
                  renderVectorInkStroke(liveCtx, s);
                }
              }
            }
          }
          drawingPointerIdRef.current = e.pointerId;
          strokeStartTimeRef.current = now;
          beginToolbarProximity(eff.x, eff.y, e.clientX, e.clientY);
          if (startsInsideCanvas) {
            scheduleComposite();
          }
          return;
        }

        // Intuitive Blend / Smudge tool
        if (tool === 'blend' && activeLayer) {
          // Bake any actively flowing watercolor bloom first so the user can immediately blend it
          if (wcSimRef.current?.hasVisualPigment()) {
            wcSimBakeFnRef.current(false);
          }
          const activeCanvas = layerCanvasesRef.current.get(activeLayer.id);
          const actx = activeCanvas?.getContext('2d');
          const backup = backupCanvasRef.current;
          if (!activeCanvas || !actx || !backup) return;

          const bctx = backup.getContext('2d');
          if (bctx) {
            bctx.clearRect(0, 0, width, height);
            bctx.drawImage(activeCanvas, 0, 0);
          }

          const prefsNow = interfacePrefsRef.current;
          const baseBlendSettings = toolSettingsRef.current.blend;
          const effectiveBlendSettings = fingerAutoBlendStroke
            ? { ...baseBlendSettings, size: Math.max(20, baseBlendSettings.size) }
            : baseBlendSettings;

          // Build a GPU-accelerated live composite of visible layers at or below the active layer
          // when Sample All Layers is enabled (fast direct GPU blit path for standard layers!)
          let sampleSourceCanvas: HTMLCanvasElement | null = null;
          if (effectiveBlendSettings.blendSampleAllLayers ?? true) {
            const currentLayers = layersRef.current;
            const activeIdx = currentLayers.findIndex((l) => l.id === activeLayer.id);
            const slice = activeIdx >= 0 ? currentLayers.slice(0, activeIdx + 1) : currentLayers;
            const hasOtherVisible = slice.some((l) => l.id !== activeLayer.id && l.visible);
            if (hasOtherVisible) {
              let pooled = blendSampleSourceCanvasRef.current;
              if (!pooled || pooled.width !== width || pooled.height !== height) {
                pooled = document.createElement('canvas');
                pooled.width = width;
                pooled.height = height;
                blendSampleSourceCanvasRef.current = pooled;
              }
              const pctx = pooled.getContext('2d');
              if (pctx) {
                pctx.setTransform(1, 0, 0, 1, 0, 0);
                pctx.globalCompositeOperation = 'source-over';
                pctx.globalAlpha = 1;
                pctx.clearRect(0, 0, width, height);
                const needsPhase2 = slice.some(
                  (l) =>
                    l.visible &&
                    (l.kind === 'adjustment' ||
                      l.clipped ||
                      (l.groupId && groupMaskCanvasesRef.current.has(l.groupId)))
                );
                if (!needsPhase2) {
                  for (const l of slice) {
                    if (!l.visible || l.opacity <= 0.002) continue;
                    const lc = layerCanvasesRef.current.get(l.id);
                    if (!lc) continue;
                    pctx.globalCompositeOperation = l.blendMode;
                    pctx.globalAlpha = l.opacity;
                    pctx.drawImage(lc, 0, 0, width, height);
                  }
                  pctx.globalCompositeOperation = 'source-over';
                  pctx.globalAlpha = 1;
                } else {
                  const composited = compositePhase2LayerStack({
                    width,
                    height,
                    layers: slice,
                    groups: layerGroupsRef.current,
                    layerCanvases: layerCanvasesRef.current,
                    groupMaskCanvases: groupMaskCanvasesRef.current,
                  });
                  pctx.drawImage(composited, 0, 0, width, height);
                }
                sampleSourceCanvas = pooled;
              }
            }
          }

          if (fingerAutoBlendStroke && !fingerBlendHintShownRef.current) {
            fingerBlendHintShownRef.current = true;
            showToast('Finger blends · S Pen paints');
          }

          const blendSession = createBlendSession(
            actx,
            pos.x,
            pos.y,
            effectiveBlendSettings,
            width,
            height,
            symmetryRef.current,
            e.pointerType,
            e.pressure,
            {
              pressureEnabled: prefsNow.sPenPressureEnabled,
              pressureCurve: prefsNow.sPenPressureCurve,
              tiltEnabled: prefsNow.sPenTiltEnabled,
              tiltStrength: prefsNow.sPenTiltStrength,
            },
            now,
            sampleSourceCanvas
          );
          if (blendSession.mode === 'watercolor') {
            blendSession.onWaterDeposit = (cx, cy, r, a) => {
              depositPaperWaterDab(cx, cy, r, a, width, height, activeLayer.id);
            };
          }
          if (!startsInsideCanvas) {
            blendSession.hasCarried = false;
            blendSession.minX = Infinity;
            blendSession.minY = Infinity;
            blendSession.maxX = -Infinity;
            blendSession.maxY = -Infinity;
          }
          blendSessionRef.current = blendSession;
          drawingPointerIdRef.current = e.pointerId;
          strokeStartTimeRef.current = now;
          beginToolbarProximity(eff.x, eff.y, e.clientX, e.clientY);
          return;
        }

        // High-res Pixel Brush / Eraser stroke (also drives live Group Mask painting in white alpha)
        const vecTool: VectorToolType = tool === 'blend' ? 'pen' : tool;
        if (
          !editingMaskGroupId &&
          vecTool !== 'water' &&
          wcSimRef.current?.hasVisualPigment()
        ) {
          // Bake any flowing watercolor bloom before erasing or painting with another medium
          wcSimBakeFnRef.current(false);
        }
        const settings = toolSettingsRef.current[vecTool];
        const prefsNow = interfacePrefsRef.current;
        const isExplicitClearWater = !editingMaskGroupId && Boolean(settings.shaderParams?.clearWaterMode);
        const isWaterLift = !editingMaskGroupId && Boolean(settings.shaderParams?.waterLiftMode);
        // Authentic Watercolor rule: painting with pure/near-white acts as plain water that dilutes & gently lifts pigment!
        const activeRgb = vecTool === 'water' ? hexToRgb(colorRef.current) : null;
        const isWhiteAsWater = Boolean(
          !editingMaskGroupId &&
            vecTool === 'water' &&
            !isExplicitClearWater &&
            !isWaterLift &&
            activeRgb &&
            activeRgb.r >= 244 &&
            activeRgb.g >= 244 &&
            activeRgb.b >= 244
        );
        const isClearWater = isExplicitClearWater || isWhiteAsWater;
        const session = createStrokeSession(
          vecTool,
          editingMaskGroupId
            ? '#FFFFFF'
            : isClearWater
            ? '#60B8F5'
            : isWaterLift
            ? '#FFFFFF'
            : colorRef.current,
          settings,
          pos.x,
          pos.y,
          e.pressure,
          e.pointerType,
          now,
          width,
          height,
          symmetryRef.current,
          undefined,
          {
            globalStabilization: prefsNow.globalStabilization,
            globalMotionFiltering: prefsNow.globalMotionFiltering,
            viewportScale: viewportRef.current.scale,
            rightHanded: prefsNow.rightHandInterface,
            sPen: {
              pressureEnabled: prefsNow.sPenPressureEnabled,
              pressureOpacity: prefsNow.sPenPressureOpacity,
              pressureCurve: prefsNow.sPenPressureCurve,
              tiltEnabled: prefsNow.sPenTiltEnabled,
              tiltStrength: prefsNow.sPenTiltStrength,
              azimuthEnabled: prefsNow.sPenAzimuthEnabled,
              initialSample: {
                tiltX: e.tiltX || 0,
                tiltY: e.tiltY || 0,
                twist: e.twist || 0,
              },
            },
          }
        );

        if (isWhiteAsWater) {
          session.clearWaterMode = true;
          session.whiteAsWaterMode = true;
        }
        if (isWaterLift) {
          session.waterLiftMode = true;
        }

        if (!editingMaskGroupId && activeLayer) {
          if (isClearWater) {
            session.onLiveClearWater = (cx, cy, r, a) => {
              depositPaperWaterDab(cx, cy, r, a, width, height, activeLayer.id);
            };
          } else if (vecTool === 'water' && !isWaterLift) {
            session.samplePaperMoisture = samplePaperMoistureAtCanvas;
            session.onLiveWetPigment = (cx, cy, r, hex, a, wetness) => {
              const sim = wcSimRef.current;
              if (!sim || sim.layerId !== activeLayer.id || !sim.hasWater()) return;
              if (sim.injectPigmentDab(cx, cy, r, hex, a, wetness)) {
                startWatercolorSimLoop();
              }
            };
          }
        }

        if (
          !editingMaskGroupId &&
          (vecTool === 'oil' || vecTool === 'acrylic') &&
          !session.multiColorEnabled &&
          session.mixSpeed > 0.04
        ) {
          // Reuse cached dry layer snapshot (already invalidated on stroke commit/cancel/layer change)
          // so finger-down avoids a full-layer drawImage + getImageData stall.
          ensureDryLayerSnapshot();
          const allowDryPickup = true;
          session.sampleCanvasPigment = (cx, cy, out) =>
            sampleCanvasPigmentRgb(cx, cy, out, allowDryPickup);
        }
        strokeSessionRef.current = session;
        collabStrokeIdRef.current = createId('op');
        collabLastLiveIdxRef.current = 0;
        collabLastLiveSentMsRef.current = 0;
        if (collabRoomCodeRef.current && collabClientRef.current) {
          collabClientRef.current.send({
            type: 'cursor:move',
            x: pos.x,
            y: pos.y,
            drawing: true,
          });
        }
        perspectiveAxisRef.current = null;
        drawingPointerIdRef.current = e.pointerId;
        strokeStartTimeRef.current = now;
        beginToolbarProximity(eff.x, eff.y, e.clientX, e.clientY);
        resetQuickShape();
        quickShapeRef.current.points = startsInsideCanvas ? [{ x: pos.x, y: pos.y }] : [];
        quickShapeRef.current.stillScreenX = eff.x;
        quickShapeRef.current.stillScreenY = eff.y;
        quickShapeRef.current.lastMoveAt = now;

        const live = liveStrokeCanvasRef.current;
        let liveCtx = liveStrokeCtxRef.current;
        if (live && (!liveCtx || liveCtx.canvas !== live)) {
          liveCtx = live.getContext('2d');
          liveStrokeCtxRef.current = liveCtx;
        }
        if (startsInsideCanvas) {
          if (live && liveCtx) {
            if (liveCanvasDirtyRef.current) {
              liveCtx.clearRect(0, 0, width, height);
            }
            liveCanvasDirtyRef.current = true;
            stampInitialPoint(liveCtx, session);
          }
        } else {
          if (live && liveCtx && liveCanvasDirtyRef.current) {
            liveCtx.clearRect(0, 0, width, height);
            liveCanvasDirtyRef.current = false;
          }
          repositionStrokeSession(session, pos.x, pos.y, now, true);
        }

        if (session.ropeScreenPx > 1) {
          updatePointerCursor({
            fingerX: e.clientX,
            fingerY: e.clientY,
            tipX: eff.x,
            tipY: eff.y,
            ropeAnchorX: eff.x,
            ropeAnchorY: eff.y,
            ropeRadiusPx: session.ropeScreenPx,
            visible: true,
            pointerType: e.pointerType,
            isHovering: false,
            pressure:
              e.pointerType === 'pen' && e.pressure > 0
                ? normalizeSPenHardwarePressure(e.pressure)
                : session.smoothedPressure || 0.62,
            tiltX: e.tiltX || 0,
            tiltY: e.tiltY || 0,
            twist: e.twist || 0,
          });
        }

        if (
          startsInsideCanvas &&
          !rulerStrokeAxisRef.current &&
          interfacePrefsRef.current.touchHoldAction === 'shape-hold'
        ) {
          startHoldMonitor(e.pointerId, eff.x, eff.y, pos.x, pos.y);
        }
        if (startsInsideCanvas) {
          scheduleComposite();
        }
      } else if (
        count === 2 &&
        quickShapeRef.current.snapped &&
        drawingPointerIdRef.current !== null &&
        e.pointerId !== drawingPointerIdRef.current &&
        quickShapeRef.current.constraintPointerId === null
      ) {
        // Second-finger QuickShape constraint for touch-drawn shapes (locks 15° / perfect circle / square)
        quickShapeRef.current.constraintPointerId = e.pointerId;
        gestureMetaRef.current.wasPinchOrMulti = true;
        gestureMetaRef.current.threeTriggered = true;
        updateSnappedQuickShape(
          quickShapeRef.current.lastCanvasPos ?? quickShapeRef.current.dragStartCanvas,
          true,
          true
        );
        return;
      } else if (count >= 2) {
        spacePanRef.current.dragging = false;
        cancelTouchHoldEyedropper();
        cancelRapidHistory();
        resetShapeHold();
        resetQuickShape();
        updatePointerCursor(null);
        gestureMetaRef.current.maxPointers = Math.max(gestureMetaRef.current.maxPointers, count);
        gestureMetaRef.current.wasPinchOrMulti = true;

        if (strokeSessionRef.current || blendSessionRef.current || activeVectorStrokeRef.current) {
          if (now - strokeStartTimeRef.current < 260) {
            cancelActiveStroke();
          } else {
            commitActiveStroke(false);
          }
        }
        drawingPointerIdRef.current = null;

        if (count === 2) {
          const pts = Array.from(activePointersRef.current.values());
          const midX = (pts[0].x + pts[1].x) * 0.5;
          const midY = (pts[0].y + pts[1].y) * 0.5;
          const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
          const initVp = viewportRef.current;
          pinchStateRef.current = {
            active: true,
            prevMidX: midX,
            prevMidY: midY,
            prevDist: dist,
            startDist: dist,
            prevAngle: angle,
            startAngle: angle,
            rawScale: initVp.scale,
            rawRotation: initVp.rotation || 0,
            snappedRotationZero: Math.abs(initVp.rotation || 0) < 0.005,
            snappedZoomTarget: null,
            rotationUnlocked: false,
            startTime: now,
            snappedFit: false,
          };

          // Procreate Two-Finger Tap & Hold -> Continuous Rapid Undo
          if (
            interfacePrefsRef.current.rapidUndoRedoHold &&
            interfacePrefsRef.current.twoFingerUndo
          ) {
            rapidHistoryRef.current.timerId = window.setTimeout(() => {
              if (
                activePointersRef.current.size === 2 &&
                gestureMetaRef.current.maxMove < 22 &&
                !pinchStateRef.current.snappedFit
              ) {
                gestureMetaRef.current.rapidTriggered = true;
                pinchStateRef.current.active = false;
                const step = () => {
                  if (undoStackRef.current.length === 0) {
                    cancelRapidHistory();
                    return;
                  }
                  handleUndo();
                  rapidHistoryRef.current.count += 1;
                  showToast(`Rapid Undo · ${rapidHistoryRef.current.count}`);
                };
                step();
                rapidHistoryRef.current.intervalId = window.setInterval(step, 115);
              }
            }, 600);
          }
        } else {
          pinchStateRef.current.active = false;
          if (count === 3) {
            const pts = Array.from(activePointersRef.current.values());
            const avgX = (pts[0].x + pts[1].x + pts[2].x) / 3;
            const avgY = (pts[0].y + pts[1].y + pts[2].y) / 3;
            gestureMetaRef.current.threeStartMidX = avgX;
            gestureMetaRef.current.threeStartMidY = avgY;
            gestureMetaRef.current.threeLastX = avgX;
            gestureMetaRef.current.threeDir = 0;
            gestureMetaRef.current.threeReversals = 0;
            gestureMetaRef.current.threeTravelX = 0;
            gestureMetaRef.current.threeTriggered = false;

            // Procreate Three-Finger Tap & Hold -> Continuous Rapid Redo
            if (
              interfacePrefsRef.current.rapidUndoRedoHold &&
              interfacePrefsRef.current.threeFingerRedo
            ) {
              rapidHistoryRef.current.timerId = window.setTimeout(() => {
                if (
                  activePointersRef.current.size === 3 &&
                  gestureMetaRef.current.maxMove < 22 &&
                  !gestureMetaRef.current.threeTriggered
                ) {
                  gestureMetaRef.current.rapidTriggered = true;
                  gestureMetaRef.current.threeTriggered = true;
                  const step = () => {
                    if (redoStackRef.current.length === 0) {
                      cancelRapidHistory();
                      return;
                    }
                    handleRedo();
                    rapidHistoryRef.current.count += 1;
                    showToast(`Rapid Redo · ${rapidHistoryRef.current.count}`);
                  };
                  step();
                  rapidHistoryRef.current.intervalId = window.setInterval(step, 115);
                }
              }, 600);
            }
          }
        }
      }
    },
    [
      beginEyedropperSession,
      beginToolbarProximity,
      cancelActiveStroke,
      cancelRapidHistory,
      cancelTouchHoldEyedropper,
      clientToCanvas,
      closeAllPopovers,
      commitActiveStroke,
      ensureDocumentBuffers,
      getEffectiveClientPoint,
      handleRedo,
      handleUndo,
      resetQuickShape,
      resetShapeHold,
      scheduleComposite,
      showToast,
      startHoldMonitor,
      updatePointerCursor,
      updateSnappedQuickShape,
    ]
  );

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (transformStateRef.current) return;

      if (spacePanRef.current.dragging && activePointersRef.current.size <= 1) {
        const dx = e.clientX - spacePanRef.current.lastX;
        const dy = e.clientY - spacePanRef.current.lastY;
        spacePanRef.current.lastX = e.clientX;
        spacePanRef.current.lastY = e.clientY;
        const next = {
          ...viewportRef.current,
          x: viewportRef.current.x + dx,
          y: viewportRef.current.y + dy,
        };
        preQuickPinchViewportRef.current = null;
        commitViewport(next, false);
        return;
      }

      const tracked = activePointersRef.current.get(e.pointerId);
      if (!tracked) {
        // Samsung S Pen Air View hover: detect barrel button press/double-press & live hover eyedropper
        if (e.pointerType === 'pen') {
          sPenDetectedRef.current = true;
          const barrelNow = isSPenBarrelButtonDown(e);
          if (barrelNow && !sPenBarrelHeldRef.current) {
            sPenBarrelHeldRef.current = true;
            sPenBarrelConsumedOnHoverRef.current = false;
            const nowHover = performance.now();
            const isDoublePress = nowHover - sPenLastBarrelTapRef.current < 380;
            sPenLastBarrelTapRef.current = nowHover;
            const prefsNow = interfacePrefsRef.current;
            const action: SPenButtonAction =
              isDoublePress && prefsNow.sPenDoublePressAction !== 'off'
                ? prefsNow.sPenDoublePressAction
                : prefsNow.sPenButtonAction;

            if (action === 'hold-eraser' || action === 'hold-blend') {
              // Arm instant hold-eraser / hold-blend cleanly without consuming the subsequent pointerdown
              triggerSPenHaptic(prefsNow.sPenHaptics, 8);
            } else if (action === 'toggle-eraser') {
              sPenBarrelConsumedOnHoverRef.current = true;
              triggerSPenHaptic(prefsNow.sPenHaptics, 14);
              if (activeToolRef.current === 'eraser') {
                const nextBrush = activeBrushRef.current;
                const slotIdx = dockSlotsRef.current.indexOf(nextBrush);
                if (slotIdx !== -1) {
                  activeSlotIndexRef.current = slotIdx;
                  setActiveSlotIndex(slotIdx);
                }
                activeToolRef.current = nextBrush;
                setActiveTool(nextBrush);
                showToast(`S Pen · ${TOOL_DESCRIPTIONS[nextBrush].label}`);
              } else {
                const slotIdx = dockSlotsRef.current.indexOf('eraser');
                if (slotIdx !== -1) {
                  activeSlotIndexRef.current = slotIdx;
                  setActiveSlotIndex(slotIdx);
                }
                activeToolRef.current = 'eraser';
                setActiveTool('eraser');
                showToast('S Pen · Eraser');
              }
            } else if (action === 'toggle-blend') {
              sPenBarrelConsumedOnHoverRef.current = true;
              triggerSPenHaptic(prefsNow.sPenHaptics, 14);
              if (activeToolRef.current === 'blend') {
                const nextBrush = activeBrushRef.current;
                const slotIdx = dockSlotsRef.current.indexOf(nextBrush);
                if (slotIdx !== -1) {
                  activeSlotIndexRef.current = slotIdx;
                  setActiveSlotIndex(slotIdx);
                }
                activeToolRef.current = nextBrush;
                setActiveTool(nextBrush);
                showToast(`S Pen · ${TOOL_DESCRIPTIONS[nextBrush].label}`);
              } else {
                const slotIdx = dockSlotsRef.current.indexOf('blend');
                if (slotIdx !== -1) {
                  activeSlotIndexRef.current = slotIdx;
                  setActiveSlotIndex(slotIdx);
                }
                activeToolRef.current = 'blend';
                setActiveTool('blend');
                showToast('S Pen · Blend');
              }
            } else if (action === 'value-check') {
              sPenBarrelConsumedOnHoverRef.current = true;
              triggerSPenHaptic(prefsNow.sPenHaptics, 12);
              const nextVal = !valueCheckModeRef.current;
              valueCheckModeRef.current = nextVal;
              setValueCheckMode(nextVal);
              showToast(nextVal ? 'Value Check · B&W' : 'Value Check · Color');
            } else if (action === 'quickmenu') {
              sPenBarrelConsumedOnHoverRef.current = true;
              triggerSPenHaptic(prefsNow.sPenHaptics, 14);
              closeAllPopovers();
              setQuickMenu({ open: true, anchor: { x: e.clientX, y: e.clientY } });
            } else if (action === 'undo') {
              sPenBarrelConsumedOnHoverRef.current = true;
              triggerSPenHaptic(prefsNow.sPenHaptics, 12);
              handleUndo();
              showToast('S Pen · Undo');
            } else if (action === 'color-picker') {
              sPenBarrelConsumedOnHoverRef.current = true;
              triggerSPenHaptic(prefsNow.sPenHaptics, 12);
              closeAllPopovers();
              setColorOpen(true);
            } else if (action === 'eyedropper') {
              sPenBarrelConsumedOnHoverRef.current = true;
              triggerSPenHaptic(prefsNow.sPenHaptics, 10);
              const sampled = sampleColorAtClientPoint(e.clientX, e.clientY) ?? colorRef.current;
              sPenHoverEyedropperRef.current = { active: true, latestHex: sampled };
              setEyedropperLoupe({
                screenX: e.clientX,
                screenY: e.clientY,
                sampledHex: sampled,
              });
            }
          } else if (barrelNow && sPenBarrelHeldRef.current && sPenHoverEyedropperRef.current.active) {
            // Track live hover eyedropper loupe smoothly under the hovering S Pen nib
            const sampled =
              sampleColorAtClientPoint(e.clientX, e.clientY) ??
              sPenHoverEyedropperRef.current.latestHex;
            sPenHoverEyedropperRef.current.latestHex = sampled;
            setEyedropperLoupe({
              screenX: e.clientX,
              screenY: e.clientY,
              sampledHex: sampled,
            });
          } else if (!barrelNow && sPenBarrelHeldRef.current) {
            sPenBarrelHeldRef.current = false;
            sPenBarrelConsumedOnHoverRef.current = false;
            if (sPenHoverEyedropperRef.current.active) {
              const pickedHex = sPenHoverEyedropperRef.current.latestHex;
              sPenHoverEyedropperRef.current.active = false;
              setEyedropperLoupe(null);
              handleSelectColor(pickedHex);
              triggerSPenHaptic(interfacePrefsRef.current.sPenHaptics, 12);
              showToast(`S Pen Picked ${pickedHex}`, 'eyedropper');
            }
          }
        }

        const allowHover =
          e.pointerType === 'pen'
            ? interfacePrefsRef.current.sPenHoverPreview ||
              interfacePrefsRef.current.hoverBrushPreview ||
              rulerRef.current.showEdgeRulers
            : e.pointerType !== 'touch' &&
              (interfacePrefsRef.current.hoverBrushPreview ||
                fingerPointerRef.current.enabled ||
                rulerRef.current.showEdgeRulers);

        if (
          e.pointerType !== 'touch' &&
          !singleTouchPanModeRef.current &&
          allowHover &&
          (activeToolRef.current !== 'fill' ||
            fingerPointerRef.current.enabled ||
            rulerRef.current.showEdgeRulers)
        ) {
          const effHover = getEffectiveClientPoint(e.clientX, e.clientY, e.pointerType);
          updatePointerCursor({
            fingerX: e.clientX,
            fingerY: e.clientY,
            tipX: effHover.x,
            tipY: effHover.y,
            visible: true,
            pointerType: e.pointerType,
            isHovering: true,
            pressure: 0,
            tiltX: e.tiltX || 0,
            tiltY: e.tiltY || 0,
            twist: e.twist || 0,
          });
        } else if (
          !interfacePrefsRef.current.hoverBrushPreview &&
          !interfacePrefsRef.current.sPenHoverPreview &&
          !fingerPointerRef.current.enabled
        ) {
          updatePointerCursor(null);
        }
        if (e.pointerType !== 'touch' && collabRoomCodeRef.current && collabClientRef.current) {
          const hoverCollabNow = performance.now();
          if (hoverCollabNow - collabLastCursorSentMsRef.current >= 55) {
            collabLastCursorSentMsRef.current = hoverCollabNow;
            const effHover = getEffectiveClientPoint(e.clientX, e.clientY, e.pointerType);
            const posHover = clientToCanvas(effHover.x, effHover.y);
            collabClientRef.current.send({
              type: 'cursor:move',
              x: posHover.x,
              y: posHover.y,
              drawing: false,
            });
          }
        }
        return;
      }
      tracked.x = e.clientX;
      tracked.y = e.clientY;

      const moveFromDown = Math.hypot(e.clientX - tracked.startX, e.clientY - tracked.startY);
      if (moveFromDown > gestureMetaRef.current.maxMove) {
        gestureMetaRef.current.maxMove = moveFromDown;
      }

      if (moveFromDown > 12 && touchHoldEyedropperRef.current.pointerId === e.pointerId) {
        cancelTouchHoldEyedropper();
      }
      if (moveFromDown > 22 && !gestureMetaRef.current.rapidTriggered) {
        cancelRapidHistory();
      }

      // Three-finger Swipe Down -> Copy/Paste Menu | Three-finger Scrub -> Clear Layer
      if (activePointersRef.current.size === 3 && !gestureMetaRef.current.threeTriggered) {
        const pts = Array.from(activePointersRef.current.values());
        const avgX = (pts[0].x + pts[1].x + pts[2].x) / 3;
        const avgY = (pts[0].y + pts[1].y + pts[2].y) / 3;
        const meta = gestureMetaRef.current;
        const dxTotal = avgX - meta.threeStartMidX;
        const dyTotal = avgY - meta.threeStartMidY;

        if (
          interfacePrefsRef.current.threeFingerSwipeCopyPaste &&
          dyTotal > 68 &&
          Math.abs(dyTotal) > Math.abs(dxTotal) * 1.35
        ) {
          cancelRapidHistory();
          meta.threeTriggered = true;
          closeAllPopovers();
          setCopyPasteOpen(true);
          return;
        }

        const stepX = avgX - meta.threeLastX;
        if (Math.abs(stepX) > 10) {
          const dir = stepX > 0 ? 1 : -1;
          if (meta.threeDir !== 0 && dir !== meta.threeDir) {
            meta.threeReversals += 1;
          }
          meta.threeDir = dir;
          meta.threeTravelX += Math.abs(stepX);
          meta.threeLastX = avgX;

          if (
            interfacePrefsRef.current.threeFingerScrubClear &&
            meta.threeReversals >= 2 &&
            meta.threeTravelX > 100
          ) {
            cancelRapidHistory();
            meta.threeTriggered = true;
            gestureCallbacksRef.current.clearActiveLayer();
            return;
          }
        }
        return;
      }

      // Two-finger Pinch-Zoom, Pinch-Twist Rotate, Quick-Pinch Fit & Reverse Quick-Pinch Restore
      if (activePointersRef.current.size === 2 && pinchStateRef.current.active) {
        const pts = Array.from(activePointersRef.current.values());
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);

        const prev = pinchStateRef.current;
        const elapsedPinch = performance.now() - prev.startTime;

        const zoomLocked = Boolean(interfacePrefsRef.current.lockZoom);

        // Procreate Quick-Pinch In -> Snap to Fit Screen (and remember previous view for Reverse Quick-Pinch!)
        if (
          !zoomLocked &&
          interfacePrefsRef.current.quickPinchFit &&
          !prev.snappedFit &&
          elapsedPinch < 270 &&
          prev.startDist > 90 &&
          dist < prev.startDist * 0.62
        ) {
          cancelRapidHistory();
          pinchStateRef.current.snappedFit = true;
          const fitVp = computeFitViewport(canvasSizeRef.current.width, canvasSizeRef.current.height);
          const curVp = viewportRef.current;
          const alreadyAtFit =
            Math.abs(curVp.scale - fitVp.scale) < 0.03 &&
            Math.abs(curVp.x - fitVp.x) < 24 &&
            Math.abs(curVp.y - fitVp.y) < 24 &&
            Math.abs(curVp.rotation || 0) < 0.05;
          if (!alreadyAtFit) {
            preQuickPinchViewportRef.current = { ...curVp };
          }
          commitViewport(fitVp, true);
          showToast('Fit to Screen');
          return;
        }

        // Procreate Reverse Quick-Pinch Out -> Return to Exact Previous Zoom/Pan/Rotation View!
        if (
          !zoomLocked &&
          interfacePrefsRef.current.quickPinchFit &&
          !prev.snappedFit &&
          preQuickPinchViewportRef.current &&
          elapsedPinch < 280 &&
          prev.startDist < 220 &&
          dist > prev.startDist * 1.48
        ) {
          cancelRapidHistory();
          pinchStateRef.current.snappedFit = true;
          const restored = preQuickPinchViewportRef.current;
          preQuickPinchViewportRef.current = null;
          commitViewport(restored, true);
          showToast('Restored Previous View');
          return;
        }

        if (prev.snappedFit) return;

        const vp = viewportRef.current;
        const cachedRect = stageRectRef.current;
        const rect =
          cachedRect.width > 0
            ? cachedRect
            : stageRef.current
            ? stageRef.current.getBoundingClientRect()
            : { left: 0, top: 0 };

        const scaleRatio = dist / prev.prevDist;
        let rawScale = vp.scale;
        let nextScale = vp.scale;
        let snappedZoomTarget: '100' | 'fit' | null = null;

        if (!zoomLocked) {
          rawScale = clamp((prev.rawScale || vp.scale) * scaleRatio, MIN_SCALE, MAX_SCALE);
          nextScale = rawScale;

          // Gentle magnetic snap for Zoom near 100% or Fit Screen
          const fitScale = computeFitViewport(
            canvasSizeRef.current.width,
            canvasSizeRef.current.height
          ).scale;
          const zoomSpeed = Math.abs(scaleRatio - 1);
          const near100 = Math.abs(rawScale - 1) < 0.038;
          const nearFit = fitScale > 0 && Math.abs(rawScale - fitScale) / fitScale < 0.038;
          if (zoomSpeed < 0.045) {
            if (near100) {
              nextScale = 1;
              snappedZoomTarget = '100';
            } else if (nearFit) {
              nextScale = fitScale;
              snappedZoomTarget = 'fit';
            }
          }
          if (snappedZoomTarget && snappedZoomTarget !== prev.snappedZoomTarget) {
            try {
              navigator.vibrate?.(8);
            } catch {
              // Ignore unsupported haptic APIs
            }
            showToast(snappedZoomTarget === '100' ? 'Zoom 100%' : 'Fit View');
          }
        }

        // Pinch-Twist Rotation with small deadzone & gentle magnetic upright 0° snap
        let rawRotation = prev.rawRotation;
        let nextRotation = vp.rotation || 0;
        let snappedRotationZero = prev.snappedRotationZero;
        let rotationUnlocked = prev.rotationUnlocked;
        if (interfacePrefsRef.current.rotateWithPinch) {
          const totalTwist = Math.abs(normalizeAngleRad(angle - prev.startAngle));
          if (!rotationUnlocked && totalTwist > 0.12) {
            rotationUnlocked = true;
          }
          if (rotationUnlocked) {
            const deltaAngle = normalizeAngleRad(angle - prev.prevAngle);
            rawRotation = normalizeAngleRad(rawRotation + deltaAngle);
            // Magnetic gentle snap to 0° when within ±5° (0.087 rad); pull past ±5° breaks free cleanly
            if (Math.abs(rawRotation) < 0.087 && Math.abs(deltaAngle) < 0.08) {
              nextRotation = 0;
              snappedRotationZero = true;
              if (!prev.snappedRotationZero) {
                try {
                  navigator.vibrate?.(10);
                } catch {
                  // Ignore unsupported haptic APIs
                }
                showToast('Straight 0°');
              }
            } else {
              nextRotation = rawRotation;
              snappedRotationZero = false;
            }
          }
        }

        const prevLocalX = prev.prevMidX - rect.left;
        const prevLocalY = prev.prevMidY - rect.top;
        const nextLocalX = midX - rect.left;
        const nextLocalY = midY - rect.top;

        const nextViewport = transformViewportAroundFocal(
          vp,
          prevLocalX,
          prevLocalY,
          nextLocalX,
          nextLocalY,
          nextScale,
          nextRotation
        );

        commitViewport(nextViewport, false);

        pinchStateRef.current = {
          ...prev,
          active: true,
          prevMidX: midX,
          prevMidY: midY,
          prevDist: dist,
          prevAngle: angle,
          rawScale,
          rawRotation,
          snappedRotationZero,
          snappedZoomTarget,
          rotationUnlocked,
        };
        return;
      }

      const isQuickShapeConstrainedDrag =
        quickShapeRef.current.snapped &&
        quickShapeRef.current.constraintPointerId !== null &&
        activePointersRef.current.size === 2;
      if (
        (!isQuickShapeConstrainedDrag && activePointersRef.current.size !== 1) ||
        drawingPointerIdRef.current !== e.pointerId
      ) {
        return;
      }

      const eff = getEffectiveClientPoint(e.clientX, e.clientY, e.pointerType);
      if (
        activeToolRef.current !== 'fill' ||
        fingerPointerRef.current.enabled ||
        rulerRef.current.showEdgeRulers
      ) {
        updatePointerCursor({
          fingerX: e.clientX,
          fingerY: e.clientY,
          tipX: eff.x,
          tipY: eff.y,
          visible: true,
          pointerType: e.pointerType,
          isHovering: false,
          pressure:
            e.pointerType === 'pen' && e.pressure > 0
              ? normalizeSPenHardwarePressure(e.pressure)
              : strokeSessionRef.current?.smoothedPressure ??
                (e.pressure > 0 ? clamp(e.pressure, 0.15, 1) : 0.62),
          tiltX: e.tiltX || 0,
          tiltY: e.tiltY || 0,
          twist: e.twist || 0,
        });
      }

      updateToolbarProximity(eff.x, eff.y, e.clientX, e.clientY);

      // Phase 3: Live Pressure-Sensitive Vector Ink Drawing & Vector Stroke Eraser
      const vecActive = activeVectorStrokeRef.current;
      if (vecActive) {
        const { width, height } = canvasSizeRef.current;
        const nativeEv = e.nativeEvent as PointerEvent;
        const coalesced =
          typeof nativeEv.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : [];
        const eventsToProcess = coalesced.length > 0 ? coalesced : [nativeEv];
        const prefsNow = interfacePrefsRef.current;
        const rAxis = rulerStrokeAxisRef.current;

        let lastEvX = Number.NaN;
        let lastEvY = Number.NaN;
        const newErasePts: { x: number; y: number }[] = [];
        let addedVectorPts = false;

        for (let i = 0; i < eventsToProcess.length; i++) {
          const isLast = i === eventsToProcess.length - 1;
          const ev = eventsToProcess[i];
          if (!isLast && !Number.isNaN(lastEvX)) {
            const edx = ev.clientX - lastEvX;
            const edy = ev.clientY - lastEvY;
            if (edx * edx + edy * edy < 2.25) continue;
          }
          lastEvX = ev.clientX;
          lastEvY = ev.clientY;
          const se = getEffectiveClientPoint(ev.clientX, ev.clientY, ev.pointerType || e.pointerType);
          let pos = clientToCanvas(se.x, se.y);
          if (rAxis) {
            const proj = (pos.x - rAxis.ox) * rAxis.ux + (pos.y - rAxis.oy) * rAxis.uy;
            pos = { x: rAxis.ox + rAxis.ux * proj, y: rAxis.oy + rAxis.uy * proj };
          }

          const insideNow = isPointInsideCanvas(pos.x, pos.y, width, height);
          const prevRaw = strokeLastRawPosRef.current ?? { x: pos.x, y: pos.y, inside: insideNow };
          const clip = clipSegmentToCanvas(prevRaw.x, prevRaw.y, pos.x, pos.y, width, height);
          strokeLastRawPosRef.current = { x: pos.x, y: pos.y, inside: insideNow };
          if (!clip) continue;

          strokeEnteredCanvasRef.current = true;

          if (vecActive.isErasing) {
            if (!prevRaw.inside) {
              newErasePts.push({ x: clip.ax, y: clip.ay });
            }
            newErasePts.push({ x: clip.bx, y: clip.by });
          } else {
            const pts = vecActive.stroke.points;
            const rawP =
              ev.pointerType === 'pen' && ev.pressure > 0
                ? normalizeSPenHardwarePressure(ev.pressure)
                : 0.65;
            const calibratedP = prefsNow.sPenPressureEnabled
              ? clamp(evaluateSPenPressureCurve(rawP, prefsNow.sPenPressureCurve), 0.08, 1)
              : 0.65;

            if (!prevRaw.inside) {
              const prevPt = pts[pts.length - 1];
              if (
                !prevPt ||
                (clip.ax - prevPt.x) * (clip.ax - prevPt.x) +
                  (clip.ay - prevPt.y) * (clip.ay - prevPt.y) >=
                  2.25
              ) {
                pts.push({ x: clip.ax, y: clip.ay, pressure: calibratedP });
                addedVectorPts = true;
              }
            }
            const prevPt = pts[pts.length - 1];
            if (
              !prevPt ||
              (clip.bx - prevPt.x) * (clip.bx - prevPt.x) +
                (clip.by - prevPt.y) * (clip.by - prevPt.y) >=
                2.25
            ) {
              pts.push({ x: clip.bx, y: clip.by, pressure: calibratedP });
              addedVectorPts = true;
            }
          }
        }

        if (vecActive.isErasing) {
          if (newErasePts.length > 0) {
            vecActive.eraserPts.push(...newErasePts);
            const curLayer = layersRef.current.find((l) => l.id === vecActive.layerId);
            const curStrokes = curLayer?.vectorStrokes ?? [];
            const { remaining, erasedCount } = eraseIntersectingVectorStrokes(
              curStrokes,
              newErasePts,
              vecActive.eraserRadius
            );
            if (erasedCount > 0) {
              vecActive.erasedAny = true;
              const nextLayers = layersRef.current.map((l) =>
                l.id === vecActive.layerId ? { ...l, vectorStrokes: remaining } : l
              );
              layersRef.current = nextLayers;
              setLayers(nextLayers);
              const vc = layerCanvasesRef.current.get(vecActive.layerId);
              if (vc) renderVectorLayerToCanvas(remaining, vc);
              markLayersDirty([vecActive.layerId]);
              scheduleComposite();
            }
          }
        } else if (addedVectorPts && vecActive.stroke.points.length > 0) {
          const live = liveStrokeCanvasRef.current;
          let liveCtx = liveStrokeCtxRef.current;
          if (live && (!liveCtx || liveCtx.canvas !== live)) {
            liveCtx = live.getContext('2d');
            liveStrokeCtxRef.current = liveCtx;
          }
          if (live && liveCtx) {
            if (liveCanvasDirtyRef.current) {
              liveCtx.clearRect(0, 0, width, height);
            }
            liveCanvasDirtyRef.current = true;
            const expanded = expandSymmetryVectorStrokes(
              vecActive.stroke,
              symmetryRef.current,
              width,
              height
            );
            for (const s of expanded) {
              renderVectorInkStroke(liveCtx, s);
            }
          }
          scheduleComposite();
        }
        return;
      }

      // Intuitive Blend / Smudge live movement
      const blend = blendSessionRef.current;
      if (blend) {
        const activeLayer = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
        const activeCanvas = activeLayer ? layerCanvasesRef.current.get(activeLayer.id) : null;
        const actx = activeCanvas?.getContext('2d');
        if (activeLayer && actx) {
          const nativeEv = e.nativeEvent as PointerEvent;
          const samples =
            typeof nativeEv.getCoalescedEvents === 'function'
              ? nativeEv.getCoalescedEvents()
              : [];
          const list = samples.length > 0 ? samples : [nativeEv];
          const moveBudgetStart = performance.now();
          let lastEvX = Number.NaN;
          let lastEvY = Number.NaN;
          let dirtyMinX = Infinity;
          let dirtyMinY = Infinity;
          let dirtyMaxX = -Infinity;
          let dirtyMaxY = -Infinity;
          let didBlendAny = false;
          const br = Math.ceil(blend.size * 0.85 + 16);
          const glRef = webglRendererRef.current;
          for (let i = 0; i < list.length; i++) {
            const isLast = i === list.length - 1;
            const ev = list[i];
            if (!isLast && !Number.isNaN(lastEvX)) {
              const edx = ev.clientX - lastEvX;
              const edy = ev.clientY - lastEvY;
              if (edx * edx + edy * edy < 9) continue;
            }
            if (!isLast && performance.now() - moveBudgetStart > 5.5) {
              // Budget exceeded — jump straight to final pointer sample so stroke stays locked with zero freeze
              i = list.length - 2;
              continue;
            }
            lastEvX = ev.clientX;
            lastEvY = ev.clientY;
            const se = getEffectiveClientPoint(ev.clientX, ev.clientY, ev.pointerType);
            const pos = clientToCanvas(se.x, se.y);
            const { width: cw, height: ch } = canvasSizeRef.current;
            const insideNow = isPointInsideCanvas(pos.x, pos.y, cw, ch);
            const prevRaw = strokeLastRawPosRef.current ?? { x: pos.x, y: pos.y, inside: insideNow };
            const clip = clipSegmentToCanvas(prevRaw.x, prevRaw.y, pos.x, pos.y, cw, ch);
            strokeLastRawPosRef.current = { x: pos.x, y: pos.y, inside: insideNow };

            if (!clip) {
              blend.lastX = pos.x;
              blend.lastY = pos.y;
              blend.lastTimestamp = ev.timeStamp || performance.now();
              continue;
            }

            if (!blend.hasCarried || !prevRaw.inside) {
              reseedBlendCarry(blend, actx, clip.ax, clip.ay);
            }
            strokeEnteredCanvasRef.current = true;

            const wetInfo = hasWetPaintRef.current
              ? sampleWetPaintAtCanvas(clip.bx, clip.by)
              : EMPTY_WET_SAMPLE;
            const prevBlendX = blend.lastX;
            const prevBlendY = blend.lastY;
            const tiltMag =
              ev.pointerType === 'pen'
                ? Math.min(1, Math.hypot(ev.tiltX || 0, ev.tiltY || 0) / 60)
                : 0;
            applyBlendSegment(
              actx,
              blend,
              clip.bx,
              clip.by,
              activeLayer.alphaLock,
              ev.pressure,
              ev.timeStamp || performance.now(),
              wetInfo.wetness,
              tiltMag
            );
            didBlendAny = true;
            if (!insideNow) {
              blend.lastX = pos.x;
              blend.lastY = pos.y;
            }
            if (glRef) {
              if (blend.symmetry === 'off') {
                const x0 = Math.min(prevBlendX, clip.bx) - br;
                const y0 = Math.min(prevBlendY, clip.by) - br;
                const x1 = Math.max(prevBlendX, clip.bx) + br;
                const y1 = Math.max(prevBlendY, clip.by) + br;
                if (x0 < dirtyMinX) dirtyMinX = x0;
                if (y0 < dirtyMinY) dirtyMinY = y0;
                if (x1 > dirtyMaxX) dirtyMaxX = x1;
                if (y1 > dirtyMaxY) dirtyMaxY = y1;
              } else {
                const ptsA = getSymmetryPoints(prevBlendX, prevBlendY, blend.canvasWidth, blend.canvasHeight, blend.symmetry);
                const ptsB = getSymmetryPoints(clip.bx, clip.by, blend.canvasWidth, blend.canvasHeight, blend.symmetry);
                const rects = ptsA.map((pa, idx) => {
                  const pb = ptsB[idx] ?? pa;
                  const x0 = Math.min(pa.x, pb.x) - br;
                  const y0 = Math.min(pa.y, pb.y) - br;
                  const x1 = Math.max(pa.x, pb.x) + br;
                  const y1 = Math.max(pa.y, pb.y) + br;
                  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
                });
                glRef.markLayerDirtyRects(activeLayer.id, rects);
              }
            }
          }
          if (didBlendAny) {
            if (glRef && blend.symmetry === 'off' && dirtyMaxX > dirtyMinX && dirtyMaxY > dirtyMinY) {
              glRef.markLayerDirtyRect(activeLayer.id, {
                x: dirtyMinX,
                y: dirtyMinY,
                w: dirtyMaxX - dirtyMinX,
                h: dirtyMaxY - dirtyMinY,
              });
            }
            scheduleComposite();
          }
        }
        return;
      }

      const session = strokeSessionRef.current;
      const live = liveStrokeCanvasRef.current;
      if (!session || !live) return;

      const hold = shapeHoldRef.current;
      const { width, height } = canvasSizeRef.current;

      // Hold-to-Shape Live Line / Circle Dragging
      if (hold.pointerId === e.pointerId && (hold.monitoring || hold.draggingShape)) {
        const distFromHold = Math.hypot(eff.x - hold.startClientX, eff.y - hold.startClientY);

        if (hold.mode === 'none' && distFromHold > HOLD_MOVE_TOLERANCE_PX) {
          resetShapeHold();
        } else if (hold.mode === 'line' || hold.mode === 'circle') {
          if (!hold.draggingShape && distFromHold > 6) {
            hold.draggingShape = true;
            hold.monitoring = false;
            if (hold.rafId !== null) {
              cancelAnimationFrame(hold.rafId);
              hold.rafId = null;
            }
          }

          if (hold.draggingShape) {
            const pos = clientToCanvas(eff.x, eff.y);
            let liveCtx = liveStrokeCtxRef.current;
            if (!liveCtx || liveCtx.canvas !== live) {
              liveCtx = live.getContext('2d');
              liveStrokeCtxRef.current = liveCtx;
            }
            if (!liveCtx) return;
            webglRendererRef.current?.clearLiveStrokeTiles();
            if (liveCanvasDirtyRef.current) {
              liveCtx.clearRect(0, 0, width, height);
            }
            liveCanvasDirtyRef.current = true;

            const settings = toolSettingsRef.current[session.tool];
            if (hold.mode === 'line') {
              const nextSession = renderLineShape(
                liveCtx,
                session.tool,
                session.color,
                settings,
                hold.anchorCanvasX,
                hold.anchorCanvasY,
                pos.x,
                pos.y,
                width,
                height,
                symmetryRef.current,
                session.initialSeed
              );
              strokeSessionRef.current = nextSession;
              const lenPx = Math.round(
                Math.hypot(pos.x - hold.anchorCanvasX, pos.y - hold.anchorCanvasY)
              );
              const deg = Math.round(
                (Math.atan2(pos.y - hold.anchorCanvasY, pos.x - hold.anchorCanvasX) * 180) /
                  Math.PI
              );
              setHoldHud({
                screenX: eff.x,
                screenY: eff.y,
                phase: 'drawing-line',
                progress: 1,
                elapsedSec: 0,
                metricLabel: `Line · ${lenPx}px · ${deg}°`,
              });
            } else {
              const radius = Math.max(
                4,
                Math.hypot(pos.x - hold.anchorCanvasX, pos.y - hold.anchorCanvasY)
              );
              const nextSession = renderCircleShape(
                liveCtx,
                session.tool,
                session.color,
                settings,
                hold.anchorCanvasX,
                hold.anchorCanvasY,
                radius,
                width,
                height,
                symmetryRef.current,
                session.initialSeed
              );
              strokeSessionRef.current = nextSession;
              setHoldHud({
                screenX: eff.x,
                screenY: eff.y,
                phase: 'drawing-circle',
                progress: 1,
                elapsedSec: 0,
                metricLabel: `Circle · R ${Math.round(radius)}px`,
              });
            }
            scheduleComposite();
          }
          return;
        }
      }

      if (quickShapeRef.current.snapped) {
        const snapPos = clientToCanvas(eff.x, eff.y);
        const constrained =
          quickShapeRef.current.constraintPointerId !== null || Boolean(e.shiftKey);
        updateSnappedQuickShape(snapPos, constrained);
        return;
      }

      // Coalesced high-frequency freehand pixel stroke (with optional Perspective Snap Assist!)
      let liveCtx = liveStrokeCtxRef.current;
      if (!liveCtx || liveCtx.canvas !== live) {
        liveCtx = live.getContext('2d');
        liveStrokeCtxRef.current = liveCtx;
      }
      if (!liveCtx) return;

      const nativeEv = e.nativeEvent as PointerEvent;
      const coalesced =
        typeof nativeEv.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : [];
      const eventsToProcess = coalesced.length > 0 ? coalesced : [nativeEv];

      const canMixOnCanvas =
        session.mixSpeed > 0.05 && !session.multiColorEnabled && !session.sampleCanvasPigment;
      const mixCanvasPt = canMixOnCanvas ? clientToCanvas(eff.x, eff.y) : null;
      let wetSample: string | null = null;
      if (mixCanvasPt) {
        if (hasWetPaintRef.current) {
          wetSample = sampleWetPaintAtCanvas(mixCanvasPt.x, mixCanvasPt.y).hex;
        }
        if (!wetSample && (session.mixDryPaint || session.tool === 'acrylic')) {
          wetSample = sampleActiveLayerColorAtCanvas(mixCanvasPt.x, mixCanvasPt.y);
        }
      }

      const persp = perspectiveRef.current;
      const moveBudgetStart = performance.now();
      const moveBudgetMs = e.pointerType === 'pen' ? 6 : 5;
      let lastEvX = Number.NaN;
      let lastEvY = Number.NaN;
      let didPaintAny = false;

      for (let i = 0; i < eventsToProcess.length; i++) {
        const isLast = i === eventsToProcess.length - 1;
        const sampleEv = eventsToProcess[i];
        if (!isLast && !Number.isNaN(lastEvX)) {
          const edx = sampleEv.clientX - lastEvX;
          const edy = sampleEv.clientY - lastEvY;
          if (edx * edx + edy * edy < 2.25) continue;
        }
        if (!isLast && performance.now() - moveBudgetStart > moveBudgetMs) {
          i = eventsToProcess.length - 2;
          continue;
        }
        lastEvX = sampleEv.clientX;
        lastEvY = sampleEv.clientY;

        const se = getEffectiveClientPoint(
          sampleEv.clientX,
          sampleEv.clientY,
          sampleEv.pointerType || e.pointerType
        );
        let pos = clientToCanvas(se.x, se.y);

        // Straightedge Proportion Ruler Snap projection
        const rAxis = rulerStrokeAxisRef.current;
        if (rAxis) {
          const proj = (pos.x - rAxis.ox) * rAxis.ux + (pos.y - rAxis.oy) * rAxis.uy;
          pos = {
            x: rAxis.ox + rAxis.ux * proj,
            y: rAxis.oy + rAxis.uy * proj,
          };
        } else if (persp.mode !== 'off' && persp.snapAssist) {
          // Perspective Guide Snap Assist!
          const startPt = session.recordedPoints[0];
          if (startPt) {
            if (!perspectiveAxisRef.current) {
              const locked = lockPerspectiveStrokeAxis(
                startPt.x,
                startPt.y,
                pos.x,
                pos.y,
                persp,
                width,
                height
              );
              if (locked) {
                perspectiveAxisRef.current = {
                  startX: startPt.x,
                  startY: startPt.y,
                  ux: locked.ux,
                  uy: locked.uy,
                };
              }
            }
            const axis = perspectiveAxisRef.current;
            if (axis) {
              const proj = (pos.x - axis.startX) * axis.ux + (pos.y - axis.startY) * axis.uy;
              pos = {
                x: axis.startX + axis.ux * proj,
                y: axis.startY + axis.uy * proj,
              };
            }
          }
        }

        const sampleTs = sampleEv.timeStamp || performance.now();
        const insideNow = isPointInsideCanvas(pos.x, pos.y, width, height);
        const prevRaw = strokeLastRawPosRef.current ?? { x: pos.x, y: pos.y, inside: insideNow };
        const clip = clipSegmentToCanvas(prevRaw.x, prevRaw.y, pos.x, pos.y, width, height);
        strokeLastRawPosRef.current = { x: pos.x, y: pos.y, inside: insideNow };

        if (!clip) {
          // Pointer is outside the canvas — silently track motion without depositing paint
          repositionStrokeSession(session, pos.x, pos.y, sampleTs, !strokeEnteredCanvasRef.current);
          continue;
        }

        if (!prevRaw.inside) {
          // Entering the canvas from outside: anchor cleanly at the canvas edge
          repositionStrokeSession(session, clip.ax, clip.ay, sampleTs, !strokeEnteredCanvasRef.current);
          if (!strokeEnteredCanvasRef.current) {
            strokeEnteredCanvasRef.current = true;
            stampInitialPoint(liveCtx, session);
            didPaintAny = true;
          }
        }

        strokeEnteredCanvasRef.current = true;
        renderStrokeSegment(
          liveCtx,
          session,
          clip.bx,
          clip.by,
          sampleEv.pressure,
          sampleTs,
          wetSample,
          e.pointerType === 'pen'
            ? {
                tiltX: sampleEv.tiltX || 0,
                tiltY: sampleEv.tiltY || 0,
                twist: sampleEv.twist || 0,
              }
            : undefined
        );
        didPaintAny = true;

        if (!insideNow) {
          // Pointer exited the canvas — keep tracking silently outside without drawing beyond the edge
          repositionStrokeSession(session, pos.x, pos.y, sampleTs, false);
        }

        const qs = quickShapeRef.current;
        const qsPts = qs.points;
        if (qsPts.length < MAX_QUICKSHAPE_POINTS) {
          const prevPt = qsPts[qsPts.length - 1];
          const sx = clip.bx;
          const sy = clip.by;
          if (
            !prevPt ||
            (sx - prevPt.x) * (sx - prevPt.x) + (sy - prevPt.y) * (sy - prevPt.y) >= 9
          ) {
            qsPts.push({ x: sx, y: sy });
          }
        }
        qs.pressureSum += session.smoothedPressure || 0.72;
        qs.pressureCount += 1;
      }
      if (didPaintAny) {
        liveCanvasDirtyRef.current = true;
      }

      // Capture PointerEvent.getPredictedEvents() for zero-commit sub-10ms predicted ink tip
      const predNative = nativeEv as PointerEvent & { getPredictedEvents?: () => PointerEvent[] };
      if (
        strokeLastRawPosRef.current?.inside &&
        typeof predNative.getPredictedEvents === 'function' &&
        !rulerStrokeAxisRef.current &&
        !(persp.mode !== 'off' && persp.snapAssist) &&
        session.ropeScreenPx <= 1
      ) {
        const predicted = predNative.getPredictedEvents();
        if (predicted && predicted.length > 0) {
          const mapped: PredictedCanvasPoint[] = [];
          for (let pIdx = 0; pIdx < Math.min(3, predicted.length); pIdx++) {
            const pe = predicted[pIdx];
            const pse = getEffectiveClientPoint(
              pe.clientX,
              pe.clientY,
              pe.pointerType || e.pointerType
            );
            const pCanvas = clientToCanvas(pse.x, pse.y);
            if (!isPointInsideCanvas(pCanvas.x, pCanvas.y, width, height)) break;
            mapped.push({
              x: pCanvas.x,
              y: pCanvas.y,
              pressure: pe.pressure || session.smoothedPressure,
            });
          }
          predictedPointsRef.current = mapped;
        } else {
          predictedPointsRef.current = [];
        }
      } else {
        predictedPointsRef.current = [];
      }

      // Live visual rope pull-string tether & stabilized nib cursor tracking
      if (session.ropeScreenPx > 1 || session.streamline > 0.3) {
        const nibClient = canvasToClient(session.lastPoint.x, session.lastPoint.y);
        updatePointerCursor({
          fingerX: e.clientX,
          fingerY: e.clientY,
          tipX: nibClient.x,
          tipY: nibClient.y,
          ropeAnchorX: session.ropeScreenPx > 1 ? eff.x : undefined,
          ropeAnchorY: session.ropeScreenPx > 1 ? eff.y : undefined,
          ropeRadiusPx: session.ropeScreenPx > 1 ? session.ropeScreenPx : undefined,
          visible: true,
          pointerType: e.pointerType,
          isHovering: false,
          pressure:
            e.pointerType === 'pen' && e.pressure > 0
              ? normalizeSPenHardwarePressure(e.pressure)
              : session.smoothedPressure || 0.62,
          tiltX: e.tiltX || 0,
          tiltY: e.tiltY || 0,
          twist: e.twist || 0,
        });
      }

      if (
        didPaintAny &&
        !perspectiveAxisRef.current &&
        !rulerStrokeAxisRef.current &&
        quickShapeRef.current.points.length >= 2 &&
        quickShapeRef.current.points.length < MAX_QUICKSHAPE_POINTS
      ) {
        scheduleQuickShapeCheck(eff.x, eff.y);
      }

      if (collabRoomCodeRef.current && collabClientRef.current) {
        const nowCollab = performance.now();
        if (nowCollab - collabLastCursorSentMsRef.current >= 45) {
          collabLastCursorSentMsRef.current = nowCollab;
          const cp = clientToCanvas(eff.x, eff.y);
          collabClientRef.current.send({
            type: 'cursor:move',
            x: cp.x,
            y: cp.y,
            drawing: true,
          });
        }
        if (
          activeLayerIdRef.current === collabLayerIdRef.current &&
          collabStrokeIdRef.current &&
          nowCollab - collabLastLiveSentMsRef.current >= 45 &&
          session.recordedPoints.length > collabLastLiveIdxRef.current
        ) {
          collabLastLiveSentMsRef.current = nowCollab;
          const startIdx = Math.max(0, collabLastLiveIdxRef.current);
          const slice = session.recordedPoints.slice(startIdx);
          collabLastLiveIdxRef.current = session.recordedPoints.length;
          if (slice.length > 0) {
            collabClientRef.current.send({
              type: 'stroke:live',
              strokeId: collabStrokeIdRef.current,
              tool: session.tool,
              color: session.color,
              size: session.size,
              opacity: session.opacity,
              points: slice.map((pt) => ({ x: pt.x, y: pt.y, pressure: pt.p })),
            });
          }
        }
      }

      scheduleComposite();
    },
    [
      cancelRapidHistory,
      cancelTouchHoldEyedropper,
      canvasToClient,
      clientToCanvas,
      closeAllPopovers,
      commitViewport,
      computeFitViewport,
      getEffectiveClientPoint,
      handleSelectColor,
      handleUndo,
      markLayersDirty,
      resetShapeHold,
      sampleWetPaintAtCanvas,
      scheduleComposite,
      scheduleQuickShapeCheck,
      showToast,
      updatePointerCursor,
      updateSnappedQuickShape,
      updateToolbarProximity,
    ]
  );

  const handleStagePointerUpOrCancel = useCallback(
    (e: React.PointerEvent<HTMLElement>, canceled: boolean) => {
      if (e.pointerType === 'pen') {
        lastSPenStrokeEndRef.current = performance.now();
        sPenBarrelHeldRef.current = false;
        sPenBarrelConsumedOnHoverRef.current = false;
        if (sPenHoverEyedropperRef.current.active) {
          sPenHoverEyedropperRef.current.active = false;
          setEyedropperLoupe(null);
        }
      }
      if (touchHoldEyedropperRef.current.pointerId === e.pointerId) {
        cancelTouchHoldEyedropper();
      }

      if (spacePanRef.current.dragging) {
        spacePanRef.current.dragging = false;
        activePointersRef.current.delete(e.pointerId);
        commitViewport(viewportRef.current, true);
        return;
      }

      if (quickShapeRef.current.constraintPointerId === e.pointerId) {
        quickShapeRef.current.constraintPointerId = null;
        activePointersRef.current.delete(e.pointerId);
        if (quickShapeRef.current.snapped && drawingPointerIdRef.current !== null) {
          updateSnappedQuickShape(
            quickShapeRef.current.lastCanvasPos ?? quickShapeRef.current.dragStartCanvas,
            false,
            true
          );
        }
        return;
      }

      activePointersRef.current.delete(e.pointerId);

      if (activePointersRef.current.size < 2) {
        const wasPinching = pinchStateRef.current.active;
        pinchStateRef.current.active = false;
        if (wasPinching) {
          commitViewport(viewportRef.current, true);
        }
        cancelRapidHistory();
      }

      if (drawingPointerIdRef.current === e.pointerId) {
        const wasHoldMode = shapeHoldRef.current.mode !== 'none';
        const wasDraggingShape = shapeHoldRef.current.draggingShape;
        const wasQuickSnapped = quickShapeRef.current.snapped;

        if (!canceled && activeToolRef.current === 'fill' && !gestureMetaRef.current.wasPinchOrMulti) {
          const eff = getEffectiveClientPoint(e.clientX, e.clientY);
          const pos = clientToCanvas(eff.x, eff.y);
          executeFillAt(pos.x, pos.y);
          drawingPointerIdRef.current = null;
          updatePointerCursor(null);
        } else if (canceled) {
          cancelActiveStroke();
        } else if (wasHoldMode && !wasDraggingShape) {
          cancelActiveStroke();
        } else {
          commitActiveStroke(!wasDraggingShape && !wasQuickSnapped);
        }

        resetShapeHold();
        resetQuickShape();
      }

      if (activePointersRef.current.size === 0) {
        clearToolbarProximity();
        if (collabRoomCodeRef.current && collabClientRef.current) {
          const effUp = getEffectiveClientPoint(e.clientX, e.clientY, e.pointerType);
          const posUp = clientToCanvas(effUp.x, effUp.y);
          collabClientRef.current.send({
            type: 'cursor:move',
            x: posUp.x,
            y: posUp.y,
            drawing: false,
          });
        }
      }

      // Procreate Multi-Finger Taps: 2-finger Undo | 3-finger Redo | 4-finger Fullscreen
      if (activePointersRef.current.size === 0 && !canceled) {
        const meta = gestureMetaRef.current;
        const duration = performance.now() - meta.startTime;
        if (!meta.threeTriggered && !meta.rapidTriggered && duration < 350 && meta.maxMove < 26) {
          if (meta.maxPointers === 2 && interfacePrefsRef.current.twoFingerUndo) {
            handleUndo();
            showToast('Undo');
          } else if (meta.maxPointers === 3 && interfacePrefsRef.current.threeFingerRedo) {
            handleRedo();
            showToast('Redo');
          } else if (meta.maxPointers === 4 && interfacePrefsRef.current.fourFingerFullscreen) {
            gestureCallbacksRef.current.toggleFullscreen();
          }
        }
      }
    },
    [
      cancelActiveStroke,
      cancelRapidHistory,
      cancelTouchHoldEyedropper,
      clearToolbarProximity,
      clientToCanvas,
      commitActiveStroke,
      commitViewport,
      executeFillAt,
      getEffectiveClientPoint,
      handleRedo,
      handleUndo,
      resetQuickShape,
      resetShapeHold,
      showToast,
      updateSnappedQuickShape,
    ]
  );

  // Desktop mouse wheel zoom (preserves rotation) + keyboard shortcuts
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (interfacePrefsRef.current.lockZoom) return;
      const vp = viewportRef.current;
      const cachedRect = stageRectRef.current;
      const rect = cachedRect.width > 0 ? cachedRect : stage.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;

      const zoomIntensity = e.ctrlKey ? 0.01 : 0.0018;
      const factor = Math.exp(-e.deltaY * zoomIntensity);
      const nextScale = clamp(vp.scale * factor, MIN_SCALE, MAX_SCALE);

      const next = transformViewportAroundFocal(
        vp,
        localX,
        localY,
        localX,
        localY,
        nextScale,
        vp.rotation || 0
      );
      preQuickPinchViewportRef.current = null;
      commitViewport(next, false);
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [commitViewport]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement ||
        document.activeElement instanceof HTMLSelectElement
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        spacePanRef.current.held = true;
      } else if ((e.metaKey || e.ctrlKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && key === 'c') {
        e.preventDefault();
        gestureCallbacksRef.current.copy();
      } else if ((e.metaKey || e.ctrlKey) && key === 'x') {
        e.preventDefault();
        gestureCallbacksRef.current.cut();
      } else if ((e.metaKey || e.ctrlKey) && key === 'v') {
        e.preventDefault();
        gestureCallbacksRef.current.paste();
      } else if ((e.metaKey || e.ctrlKey) && key === '0') {
        e.preventDefault();
        fitCanvasToViewport(canvasSizeRef.current.width, canvasSizeRef.current.height);
      } else if (e.key === 'Escape') {
        if (transformStateRef.current) handleCancelTransform();
        else {
          setSelectionToolActive(false);
          closeAllPopovers();
        }
      } else if (e.key === 'Enter' && transformStateRef.current) {
        handleApplyTransform();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (key === 'b') {
          setEyedropperMode(false);
          const idx = dockSlotsRef.current.indexOf(activeBrush);
          if (idx !== -1) {
            activeSlotIndexRef.current = idx;
            setActiveSlotIndex(idx);
          }
          setActiveTool(activeBrush);
        } else if (key === 's') {
          setEyedropperMode(false);
          const idx = dockSlotsRef.current.indexOf('blend');
          if (idx !== -1) {
            activeSlotIndexRef.current = idx;
            setActiveSlotIndex(idx);
          }
          setActiveTool('blend');
        } else if (key === 'e') {
          setEyedropperMode(false);
          const idx = dockSlotsRef.current.indexOf('eraser');
          if (idx !== -1) {
            activeSlotIndexRef.current = idx;
            setActiveSlotIndex(idx);
          }
          setActiveTool('eraser');
        } else if (key === 'l') {
          closeAllPopovers();
          setLayersOpen((v) => !v);
        } else if (key === 'c') {
          closeAllPopovers();
          setColorOpen((v) => !v);
        } else if (key === 'm') {
          gestureCallbacksRef.current.toggleSelection();
        } else if (key === 'v') {
          gestureCallbacksRef.current.toggleTransform();
        } else if (key === 'x') {
          handleSwapColors();
        } else if (key === 'q') {
          closeAllPopovers();
          setQuickMenu({ open: true, anchor: null });
        } else if (e.key === '[') {
          gestureCallbacksRef.current.adjustBrushSize(-4);
        } else if (e.key === ']') {
          gestureCallbacksRef.current.adjustBrushSize(4);
        } else if (key === 'k' && videosOpenRef.current) {
          e.preventDefault();
          videoPlayerRef.current?.togglePlayPause();
        } else if (key === 'j' && videosOpenRef.current) {
          e.preventDefault();
          videoPlayerRef.current?.rewindSeconds(5);
        } else if (key === 't' && videosOpenRef.current) {
          e.preventDefault();
          videoPlayerRef.current?.placeTimestamp();
        } else if (key === 'u') {
          closeAllPopovers();
          setPrecisionInitialMode('line');
          setPrecisionToolsOpen(true);
        } else if (key === 'p') {
          closeAllPopovers();
          setPrecisionInitialMode('curve');
          setPrecisionToolsOpen(true);
        } else if (key === 'g') {
          closeAllPopovers();
          setPrecisionInitialMode('gradient');
          setPrecisionToolsOpen(true);
        } else if (e.key === '?') {
          e.preventDefault();
          setHelpGuideOpen((prev) => {
            if (!prev) closeAllPopovers();
            return !prev;
          });
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePanRef.current.held = false;
        spacePanRef.current.dragging = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    activeBrush,
    closeAllPopovers,
    fitCanvasToViewport,
    handleApplyTransform,
    handleCancelTransform,
    handleRedo,
    handleSwapColors,
    handleUndo,
  ]);

  // Tool settings & Custom Brush Library handlers
  const currentToolSetting = effectiveToolSettings[activeTool];

  const handleChangeBrushLibraries = useCallback((next: BrushLibraryCollection[]) => {
    setBrushLibraries(next);
    saveBrushLibraries(next);
  }, []);

  const handleChangeActiveLibraryId = useCallback((id: string) => {
    setActiveLibraryId(id);
    saveActiveBrushLibraryId(id);
    setActiveCustomBrushId(null);
  }, []);

  // Hydrate persisted brush tip/grain/dual-tip data URLs from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    void hydrateBrushLibrariesFromIDB(brushLibrariesRef.current).then((hydrated) => {
      if (cancelled || hydrated === brushLibrariesRef.current) return;
      const hydratedAssets = new Map<
        string,
        {
          tipImageDataUrl?: string;
          grainImageDataUrl?: string;
          dualTipImageDataUrl?: string;
          iconDataUrl?: string;
        }
      >();
      for (const lib of hydrated) {
        for (const [cid, preset] of Object.entries(lib.customBrushes)) {
          const sp = preset.settings.shaderParams;
          if (
            sp?.tipImageDataUrl ||
            sp?.grainImageDataUrl ||
            sp?.dualTipImageDataUrl ||
            preset.iconDataUrl
          ) {
            if (sp?.tipImageDataUrl) preloadCustomBrushTip(sp.tipImageDataUrl);
            if (sp?.grainImageDataUrl) preloadCustomBrushTip(sp.grainImageDataUrl);
            if (sp?.dualTipImageDataUrl) preloadCustomBrushTip(sp.dualTipImageDataUrl);
            hydratedAssets.set(`${lib.id}:${cid}`, {
              tipImageDataUrl: sp?.tipImageDataUrl,
              grainImageDataUrl: sp?.grainImageDataUrl,
              dualTipImageDataUrl: sp?.dualTipImageDataUrl,
              iconDataUrl: preset.iconDataUrl,
            });
          }
        }
      }
      if (hydratedAssets.size === 0) return;
      setBrushLibraries((prev) => {
        let changed = false;
        const next = prev.map((lib) => {
          let libChanged = false;
          const mergedCustom: Record<string, CustomBrushPreset> = {};
          for (const [cid, preset] of Object.entries(lib.customBrushes)) {
            const asset = hydratedAssets.get(`${lib.id}:${cid}`);
            const sp = preset.settings.shaderParams;
            if (asset) {
              const fillTip = Boolean(sp && !sp.tipImageDataUrl && asset.tipImageDataUrl);
              const fillGrain = Boolean(sp && !sp.grainImageDataUrl && asset.grainImageDataUrl);
              const fillDualTip = Boolean(
                sp && !sp.dualTipImageDataUrl && asset.dualTipImageDataUrl
              );
              const fillIcon = !preset.iconDataUrl && Boolean(asset.iconDataUrl);
              if (fillTip || fillGrain || fillDualTip || fillIcon) {
                libChanged = true;
                changed = true;
                mergedCustom[cid] = {
                  ...preset,
                  ...(fillIcon ? { iconDataUrl: asset.iconDataUrl } : {}),
                  ...(sp && (fillTip || fillGrain || fillDualTip)
                    ? {
                        settings: {
                          ...preset.settings,
                          shaderParams: {
                            ...sp,
                            ...(fillTip ? { tipImageDataUrl: asset.tipImageDataUrl } : {}),
                            ...(fillGrain ? { grainImageDataUrl: asset.grainImageDataUrl } : {}),
                            ...(fillDualTip
                              ? { dualTipImageDataUrl: asset.dualTipImageDataUrl }
                              : {}),
                          },
                        },
                      }
                    : {}),
                };
                continue;
              }
            }
            mergedCustom[cid] = preset;
          }
          return libChanged ? { ...lib, customBrushes: mergedCustom } : lib;
        });
        return changed ? next : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate locally stored IndexedDB user brushes on startup (separate from built-ins)
  useEffect(() => {
    let cancelled = false;
    void loadUserBrushes().then((stored) => {
      if (cancelled || stored.length === 0) return;
      for (const preset of stored) {
        if (preset.settings.shaderParams?.tipImageDataUrl) {
          preloadCustomBrushTip(preset.settings.shaderParams.tipImageDataUrl);
        }
        if (preset.settings.shaderParams?.grainImageDataUrl) {
          preloadCustomBrushTip(preset.settings.shaderParams.grainImageDataUrl);
        }
      }
      setBrushLibraries((prev) => {
        let changed = false;
        const next = prev.map((lib) => {
          if (!lib.isDefault && lib.id !== activeLibraryId) return lib;
          const missing = stored.filter((b) => !lib.customBrushes[b.id]);
          if (missing.length === 0) return lib;
          changed = true;
          const mergedCustom = { ...lib.customBrushes };
          const missingIds: string[] = [];
          for (const b of missing) {
            mergedCustom[b.id] = b;
            missingIds.push(b.id);
          }
          const existingSet = lib.sets.find((s) => s.id === 'set-user-imported-idb');
          const nextSets: BrushSetCollection[] = existingSet
            ? lib.sets.map((s) =>
                s.id === existingSet.id
                  ? { ...s, brushIds: [...missingIds, ...s.brushIds] }
                  : s
              )
            : [
                {
                  id: 'set-user-imported-idb',
                  name: 'Saved Local Brushes',
                  subtitle: 'Stored on this device',
                  brushIds: missingIds,
                },
                ...lib.sets,
              ];
          return { ...lib, customBrushes: mergedCustom, sets: nextSets };
        });
        return changed ? next : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activeLibraryId]);

  const handleImportDecodedBrushPack = useCallback(
    (pack: DecodedBrushPack) => {
      if (!pack.brushes.length) {
        showToast('No brushes found in that file');
        return;
      }
      const newCustom: Record<string, CustomBrushPreset> = {};
      const ids: string[] = [];
      for (const rawPreset of pack.brushes) {
        const preset: CustomBrushPreset = {
          ...rawPreset,
          sourceKind: rawPreset.sourceKind ?? 'userImported',
        };
        if (preset.settings.shaderParams?.tipImageDataUrl) {
          preloadCustomBrushTip(preset.settings.shaderParams.tipImageDataUrl);
        }
        if (preset.settings.shaderParams?.grainImageDataUrl) {
          preloadCustomBrushTip(preset.settings.shaderParams.grainImageDataUrl);
        }
        newCustom[preset.id] = preset;
        ids.push(preset.id);
      }
      const normalizedPackName = (pack.packName.slice(0, 40) || 'Imported').trim().toLowerCase();
      const newSet: BrushSetCollection = {
        id: `set-ext-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: pack.packName.slice(0, 40) || 'Imported',
        subtitle: pack.sourceSubtitle,
        brushIds: ids,
      };
      setBrushLibraries((prev) => {
        const next = prev.map((lib) => {
          if (lib.id !== activeLibraryId) return lib;
          // If re-importing an existing pack with the same name, replace its older entries cleanly
          const replacedBrushIds = new Set<string>();
          const remainingSets = lib.sets.filter((s) => {
            if (!s.isDefault && s.name.trim().toLowerCase() === normalizedPackName) {
              for (const bid of s.brushIds) replacedBrushIds.add(bid);
              return false;
            }
            return true;
          });
          const nextCustom = { ...lib.customBrushes };
          for (const oldId of replacedBrushIds) {
            delete nextCustom[oldId];
          }
          return {
            ...lib,
            customBrushes: { ...nextCustom, ...newCustom },
            sets: [newSet, ...remainingSets],
          };
        });
        saveBrushLibraries(next);
        return next;
      });
      void saveUserBrushes(
        pack.brushes.map((b) => ({
          ...b,
          sourceKind: b.sourceKind ?? 'userImported',
        }))
      );
      const first = pack.brushes[0];
      setEyedropperMode(false);
      setActiveCustomBrushId(first.id);
      replaceActiveSlotTool(first.baseTool);
      showToast(
        ids.length === 1
          ? `Added "${first.name}" (${pack.formatLabel})`
          : `Added ${ids.length} brushes from "${pack.packName}"`
      );
    },
    [activeLibraryId, replaceActiveSlotTool, showToast]
  );

  const handleImportMultipleBrushFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      let added = 0;
      let lastPack: DecodedBrushPack | null = null;
      for (const file of files) {
        try {
          const { decodeAnyBrushFile } = await import('./utils/brushFileCodec');
          const decoded = await decodeAnyBrushFile(file);
          if (decoded.brushes.length > 0) {
            handleImportDecodedBrushPack(decoded);
            added += decoded.brushes.length;
            lastPack = decoded;
          }
        } catch (err) {
          if (files.length === 1) {
            showToast(
              err instanceof Error && err.message
                ? err.message
                : `Unsupported or unreadable brush file: ${file.name}`
            );
            return;
          }
        }
      }
      if (added === 0) {
        showToast('No readable brushes found in selected files');
      } else if (files.length > 1 && lastPack) {
        showToast(`Added ${added} brushes across ${files.length} files`);
      }
    },
    [handleImportDecodedBrushPack, showToast]
  );

  const runBrushWatchScan = useCallback(
    async (requestPermissionIfNeeded = false, notifyIfEmpty = false) => {
      try {
        const { status, newFiles } = await scanDownloadedBrushesFolder({
          requestPermissionIfNeeded,
        });
        setBrushWatchStatus(status);
        if (newFiles.length > 0) {
          setDetectedBrushFiles(newFiles);
        } else if (notifyIfEmpty) {
          if (status.needsPermission) {
            showToast('Grant folder permission to scan downloaded brushes');
          } else {
            showToast('No new brushes found in folder');
          }
        }
      } catch {
        if (notifyIfEmpty) showToast('Could not scan Downloaded Brushes folder');
      }
    },
    [showToast]
  );

  useEffect(() => {
    let cancelled = false;
    getBrushWatchStatus().then((st) => {
      if (cancelled) return;
      setBrushWatchStatus(st);
      if (st.connected && !st.needsPermission) {
        void runBrushWatchScan(false, false);
      }
    });
    const onFocusOrVis = () => {
      if (document.visibilityState === 'visible') {
        void runBrushWatchScan(false, false);
      }
    };
    window.addEventListener('focus', onFocusOrVis);
    document.addEventListener('visibilitychange', onFocusOrVis);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runBrushWatchScan(false, false);
      }
    }, 15000);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocusOrVis);
      document.removeEventListener('visibilitychange', onFocusOrVis);
      window.clearInterval(interval);
    };
  }, [runBrushWatchScan]);

  const handleConnectWatchFolder = useCallback(async () => {
    try {
      const status = await connectDownloadedBrushesFolder();
      setBrushWatchStatus(status);
      showToast(`Watching "${status.folderName || 'Downloaded Brushes'}"`);
      await runBrushWatchScan(true, true);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      showToast(err instanceof Error ? err.message : 'Could not connect brush folder');
    }
  }, [runBrushWatchScan, showToast]);

  const handleDisconnectWatchFolder = useCallback(async () => {
    await disconnectDownloadedBrushesFolder();
    setBrushWatchStatus({
      supported: isDirectoryWatcherSupported(),
      connected: false,
      folderName: null,
      needsPermission: false,
      nativeAuto: false,
      lastScannedAt: null,
    });
    setDetectedBrushFiles([]);
    showToast('Disconnected Downloaded Brushes folder');
  }, [showToast]);

  const handleAddDetectedBrushes = useCallback(
    async (chosen: DetectedBrushFile[]) => {
      if (chosen.length === 0) return;
      setImportingDetectedBrushes(true);
      let importedCount = 0;
      const handledFps: string[] = [];
      try {
        for (const item of chosen) {
          handledFps.push(item.fingerprint);
          try {
            const buf = await item.loadBuffer();
            const { decodeAnyBrushBuffer } = await import('./utils/brushFileCodec');
            const pack = await decodeAnyBrushBuffer(buf, item.name);
            if (pack.brushes.length > 0) {
              handleImportDecodedBrushPack(pack);
              importedCount += pack.brushes.length;
            }
          } catch {
            // Skip unreadable file cleanly
          }
        }
        markBrushFilesHandled(handledFps);
        setDetectedBrushFiles((prev) =>
          prev.filter((f) => !handledFps.includes(f.fingerprint))
        );
        if (importedCount > 0) {
          showToast(
            importedCount === 1
              ? 'Added 1 downloaded brush to toolbox'
              : `Added ${importedCount} downloaded brushes to toolbox`
          );
        } else {
          showToast('No supported brushes could be read from those files');
        }
      } finally {
        setImportingDetectedBrushes(false);
      }
    },
    [handleImportDecodedBrushPack, showToast]
  );

  const handleDismissDetectedBrushes = useCallback((files: DetectedBrushFile[]) => {
    const fps = files.map((f) => f.fingerprint);
    markBrushFilesHandled(fps);
    setDetectedBrushFiles((prev) => prev.filter((f) => !fps.includes(f.fingerprint)));
  }, []);

  const handleScanFallbackFolderFiles = useCallback(
    (files: FileList | File[]) => {
      const found = filterNewBrushFilesFromFileList(files);
      if (found.length > 0) {
        setDetectedBrushFiles(found);
        showToast(`Found ${found.length} new brush file${found.length === 1 ? '' : 's'}`);
      } else {
        showToast('No new brush files found in that folder');
      }
    },
    [showToast]
  );

  const handleSaveBrushStudioPreset = useCallback(
    (name: string, nextSettings: ToolSettings) => {
      const cleanName = name.trim().slice(0, 40) || 'Custom Studio Brush';
      const baseTool: BrushToolType = isBrushTool(activeTool) ? activeTool : activeBrush;
      const newPreset: CustomBrushPreset = {
        id: `cb-studio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        baseTool,
        settings: {
          ...nextSettings,
          shaderParams: nextSettings.shaderParams ? { ...nextSettings.shaderParams } : undefined,
        },
        createdAt: Date.now(),
      };
      if (newPreset.settings.shaderParams?.tipImageDataUrl) {
        preloadCustomBrushTip(newPreset.settings.shaderParams.tipImageDataUrl);
      }
      setBrushLibraries((prev) => {
        const next = prev.map((lib) => {
          if (lib.id !== activeLibraryId) return lib;
          const studioSet = lib.sets.find((s) => s.name === 'Brush Studio');
          const nextSets: BrushSetCollection[] = studioSet
            ? lib.sets.map((s) =>
                s.id === studioSet.id
                  ? { ...s, brushIds: [newPreset.id, ...s.brushIds] }
                  : s
              )
            : [
                {
                  id: `set-studio-${Date.now()}`,
                  name: 'Brush Studio',
                  subtitle: 'Custom shader presets',
                  brushIds: [newPreset.id],
                },
                ...lib.sets,
              ];
          return {
            ...lib,
            customBrushes: { ...lib.customBrushes, [newPreset.id]: newPreset },
            sets: nextSets,
          };
        });
        saveBrushLibraries(next);
        return next;
      });
      void saveUserBrushes([
        {
          ...newPreset,
          sourceKind: newPreset.settings.shaderParams?.tipImageDataUrl
            ? 'userPhoto'
            : 'procedural',
        },
      ]);
      setActiveCustomBrushId(newPreset.id);
      replaceActiveSlotTool(baseTool);
      showToast(`Saved "${cleanName}" to Brush Studio`);
    },
    [activeBrush, activeLibraryId, activeTool, replaceActiveSlotTool, showToast]
  );

  const handleImportAbrPresets = useCallback(
    (packName: string, presets: CustomBrushPreset[]) => {
      if (presets.length === 0) return;
      const newCustom: Record<string, CustomBrushPreset> = {};
      const ids: string[] = [];
      for (const preset of presets) {
        if (preset.settings.shaderParams?.tipImageDataUrl) {
          preloadCustomBrushTip(preset.settings.shaderParams.tipImageDataUrl);
        }
        newCustom[preset.id] = preset;
        ids.push(preset.id);
      }
      const newSet: BrushSetCollection = {
        id: `set-abr-${Date.now()}`,
        name: packName.slice(0, 40),
        subtitle: `Imported .ABR (${ids.length} tips)`,
        brushIds: ids,
      };
      setBrushLibraries((prev) => {
        const next = prev.map((lib) =>
          lib.id === activeLibraryId
            ? {
                ...lib,
                customBrushes: { ...lib.customBrushes, ...newCustom },
                sets: [newSet, ...lib.sets],
              }
            : lib
        );
        saveBrushLibraries(next);
        return next;
      });
      void saveUserBrushes(
        presets.map((b) => ({ ...b, sourceKind: 'userImported' as const }))
      );
      setActiveCustomBrushId(presets[0].id);
      replaceActiveSlotTool(presets[0].baseTool);
      showToast(
        `Imported ${ids.length} brush${ids.length === 1 ? '' : 'es'} locally on this device`
      );
    },
    [activeLibraryId, replaceActiveSlotTool, showToast]
  );

  const updateCurrentBrushOrToolSettings = useCallback(
    (partial: Partial<ToolSettings>) => {
      const cid = activeCustomBrushIdRef.current;
      if (cid) {
        let updatedCustom = false;
        setBrushLibraries((prev) => {
          const next = prev.map((lib) => {
            if (lib.id !== activeLibraryId) return lib;
            const existing = lib.customBrushes[cid];
            if (!existing || existing.baseTool !== activeTool) return lib;
            updatedCustom = true;
            return {
              ...lib,
              customBrushes: {
                ...lib.customBrushes,
                [cid]: {
                  ...existing,
                  settings: { ...existing.settings, ...partial },
                },
              },
            };
          });
          if (updatedCustom) saveBrushLibraries(next);
          return next;
        });
        if (updatedCustom) return;
      }
      setToolSettings((prev) => ({
        ...prev,
        [activeTool]: { ...prev[activeTool], ...partial },
      }));
    },
    [activeLibraryId, activeTool]
  );

  const handleSizeChange = useCallback(
    (size: number) => {
      const vKey = activeVariantKeyRef.current;
      if (vKey && !activeCustomBrushIdRef.current) {
        variantSizesRef.current = { ...variantSizesRef.current, [vKey]: size };
        saveVariantSizes(variantSizesRef.current);
      }
      updateCurrentBrushOrToolSettings({ size });
    },
    [updateCurrentBrushOrToolSettings]
  );

  const handleOpacityChange = useCallback(
    (opacity: number) => {
      updateCurrentBrushOrToolSettings({ opacity });
    },
    [updateCurrentBrushOrToolSettings]
  );

  const handleUpdateToolDynamics = useCallback(
    (partial: Partial<ToolSettings>) => {
      updateCurrentBrushOrToolSettings(partial);
    },
    [updateCurrentBrushOrToolSettings]
  );

  const handleResetBuiltInBrush = useCallback(
    (toolId: BrushToolType) => {
      setToolSettings((prev) => ({
        ...prev,
        [toolId]: {
          ...DEFAULT_TOOL_SETTINGS[toolId],
          multiColors: [...DEFAULT_TOOL_SETTINGS[toolId].multiColors],
        },
      }));
      showToast(`${TOOL_DESCRIPTIONS[toolId].label} reset to default`);
    },
    [showToast]
  );

  const handleResetActiveTool = useCallback(() => {
    const cid = activeCustomBrushIdRef.current;
    if (cid && activeCustomBrush) {
      const def = DEFAULT_TOOL_SETTINGS[activeCustomBrush.baseTool];
      updateCurrentBrushOrToolSettings({
        ...def,
        multiColors: [...def.multiColors],
      });
      showToast(`${activeCustomBrush.name} reset to base defaults`);
      return;
    }
    setToolSettings((prev) => ({
      ...prev,
      [activeTool]: {
        ...DEFAULT_TOOL_SETTINGS[activeTool],
        multiColors: [...DEFAULT_TOOL_SETTINGS[activeTool].multiColors],
      },
    }));
    showToast(`${TOOL_DESCRIPTIONS[activeTool].label} reset to default`);
  }, [activeCustomBrush, activeTool, showToast, updateCurrentBrushOrToolSettings]);

  const handleResetAllTools = useCallback(() => {
    setToolSettings(createDefaultToolSettings());
    showToast('All brushes reset to defaults');
  }, [showToast]);

  const handleAddSwatch = useCallback((hex: string) => {
    setSwatches((prev) => {
      const upper = hex.toUpperCase();
      if (prev.includes(upper)) return prev;
      return [...prev, upper];
    });
  }, []);

  const handleRemoveSwatch = useCallback((hex: string) => {
    setSwatches((prev) => prev.filter((c) => c !== hex));
  }, []);

  const handleLoadPromptPalette = useCallback(
    (colors: string[], paletteName: string) => {
      setSwatches((prev) => {
        const next = [...prev];
        for (const raw of colors) {
          const upper = raw.toUpperCase();
          if (!next.some((c) => c.toUpperCase() === upper)) {
            next.push(upper);
          }
        }
        return next;
      });
      showToast(`Added ${paletteName} palette to swatches`);
    },
    [showToast]
  );

  // Tick active Sketch Spark warm-up countdown once per second when running
  useEffect(() => {
    if (
      !activeSketchSession ||
      !activeSketchSession.running ||
      activeSketchSession.completed ||
      activeSketchSession.durationSec <= 0
    ) {
      return;
    }
    const id = window.setInterval(() => {
      setActiveSketchSession((prev) => {
        if (!prev || !prev.running || prev.completed || prev.durationSec <= 0) return prev;
        if (prev.remainingSec <= 1) {
          return { ...prev, remainingSec: 0, running: false, completed: true };
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [
    activeSketchSession?.running,
    activeSketchSession?.completed,
    activeSketchSession?.durationSec,
  ]);

  // Layer operations
  const handleAddLayer = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    const maxRaster = getMaxRasterLayers(width, height);
    if (
      countRasterLayers(layersRef.current) >= maxRaster ||
      layersRef.current.length >= MAX_TOTAL_LAYERS
    ) {
      showToast(`Max ${maxRaster} paint layers for ${width}×${height}`);
      return;
    }
    const newId = createId('layer');
    const newLayer: LayerMeta = {
      id: newId,
      name: `Layer ${layersRef.current.length + 1}`,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
    };
    const prevActive = activeLayerIdRef.current;
    const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
    const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;

    layerCanvasesRef.current.set(newId, createOffscreenCanvas(width, height));
    setLayers((prev) => {
      const next = [...prev];
      next.splice(insertIndex, 0, newLayer);
      return next;
    });
    setActiveLayerId(newId);

    pushHistory({
      type: 'layer-add',
      layer: newLayer,
      index: insertIndex,
      prevActiveId: prevActive,
    });
    setThumbnailVersion((v) => v + 1);
    scheduleAutosave();
  }, [pushHistory, scheduleAutosave, showToast]);

  // Phase 3: Pressure-Sensitive Vector Ink Layer Operations
  const handleAddVectorLayer = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    const maxRaster = getMaxRasterLayers(width, height);
    if (
      countRasterLayers(layersRef.current) >= maxRaster ||
      layersRef.current.length >= MAX_TOTAL_LAYERS
    ) {
      showToast(`Max ${maxRaster} paint layers for ${width}×${height}`);
      return;
    }
    const newId = createId('vec');
    const prevActive = activeLayerIdRef.current;
    const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
    const activeLayer = activeIdx >= 0 ? layersRef.current[activeIdx] : null;
    const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;
    const vectorCount = layersRef.current.filter((l) => l.kind === 'vector').length + 1;

    const newLayer: LayerMeta = {
      id: newId,
      name: `Vector Ink ${vectorCount}`,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
      kind: 'vector',
      vectorStrokes: [],
      groupId: activeLayer?.groupId ?? null,
    };

    layerCanvasesRef.current.set(newId, createOffscreenCanvas(width, height));
    setLayers((prev) => {
      const next = [...prev];
      next.splice(insertIndex, 0, newLayer);
      return next;
    });
    setActiveLayerId(newId);
    setEditingGroupMaskId(null);

    pushHistory({
      type: 'layer-add',
      layer: newLayer,
      index: insertIndex,
      prevActiveId: prevActive,
    });
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    showToast(`Added ${newLayer.name}`);
  }, [pushHistory, scheduleAutosave, scheduleComposite, showToast]);

  const handleScaleVectorStrokeWidth = useCallback(
    (layerId: string, factor: number) => {
      const target = layersRef.current.find((l) => l.id === layerId);
      if (!target || target.kind !== 'vector') return;
      const before = target.vectorStrokes ?? [];
      if (before.length === 0) return;
      const after = scaleVectorStrokeWidths(before, factor);
      const nextLayers = layersRef.current.map((l) =>
        l.id === layerId ? { ...l, vectorStrokes: after } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      const vc = layerCanvasesRef.current.get(layerId);
      if (vc) renderVectorLayerToCanvas(after, vc);
      pushHistory({ type: 'vector-strokes', layerId, before, after });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast(factor > 1 ? 'Thickened vector ink (+15%)' : 'Refined vector ink (-15%)');
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleRecolorVectorLayer = useCallback(
    (layerId: string, nextColor: string) => {
      const target = layersRef.current.find((l) => l.id === layerId);
      if (!target || target.kind !== 'vector') return;
      const before = target.vectorStrokes ?? [];
      if (before.length === 0) return;
      const after = recolorVectorStrokes(before, nextColor);
      const nextLayers = layersRef.current.map((l) =>
        l.id === layerId ? { ...l, vectorStrokes: after } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      const vc = layerCanvasesRef.current.get(layerId);
      if (vc) renderVectorLayerToCanvas(after, vc);
      pushHistory({ type: 'vector-strokes', layerId, before, after });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast('Recolored vector ink');
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleRasterizeVectorLayer = useCallback(
    (layerId: string) => {
      const target = layersRef.current.find((l) => l.id === layerId);
      if (!target || target.kind !== 'vector') return;
      const vc = layerCanvasesRef.current.get(layerId);
      if (vc && target.vectorStrokes) {
        renderVectorLayerToCanvas(target.vectorStrokes, vc);
      }
      const nextLayers = layersRef.current.map((l) =>
        l.id === layerId ? { ...l, kind: 'raster' as const, vectorStrokes: undefined } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      markLayersDirty([layerId]);
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast('Rasterized to Paint Layer');
    },
    [markLayersDirty, scheduleAutosave, scheduleComposite, showToast]
  );

  // Phase 2: Live GPU-Shader Adjustment Layers & Layer Groups with True Group Masking
  const ensureGroupMaskCanvas = useCallback((groupId: string): HTMLCanvasElement => {
    const { width, height } = canvasSizeRef.current;
    let mask = groupMaskCanvasesRef.current.get(groupId);
    if (!mask || mask.width !== width || mask.height !== height) {
      mask = createOffscreenCanvas(width, height);
      const mctx = mask.getContext('2d');
      if (mctx) {
        mctx.fillStyle = '#FFFFFF';
        mctx.fillRect(0, 0, width, height);
      }
      groupMaskCanvasesRef.current.set(groupId, mask);
    }
    return mask;
  }, []);

  const handleAddAdjustmentLayer = useCallback(
    (type: AdjustmentType = 'curves') => {
      if (layersRef.current.length >= MAX_TOTAL_LAYERS) {
        showToast(`Maximum ${MAX_TOTAL_LAYERS} total layers reached`);
        return;
      }
      const newId = createId('adj');
      const prevActive = activeLayerIdRef.current;
      const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
      const activeLayer = activeIdx >= 0 ? layersRef.current[activeIdx] : null;
      const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;

      const newLayer: LayerMeta = {
        id: newId,
        name: ADJUSTMENT_TYPE_LABELS[type],
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        alphaLock: false,
        kind: 'adjustment',
        adjustment: createDefaultAdjustment(type),
        groupId: activeLayer?.groupId ?? null,
      };

      // Tiny 1×1 placeholder keeps layerCanvasesRef lookups safe at 4 bytes RAM
      layerCanvasesRef.current.set(newId, createOffscreenCanvas(1, 1));
      setLayers((prev) => {
        const next = [...prev];
        next.splice(insertIndex, 0, newLayer);
        return next;
      });
      setActiveLayerId(newId);
      setLayersOpen(false);
      setEditingAdjustmentLayerId(newId);

      pushHistory({
        type: 'layer-add',
        layer: newLayer,
        index: insertIndex,
        prevActiveId: prevActive,
      });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast(`Added ${ADJUSTMENT_TYPE_LABELS[type]} Adjustment`);
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleUpdateAdjustmentLayer = useCallback(
    (layerId: string, nextConfig: AdjustmentConfig, commit: boolean) => {
      const target = layersRef.current.find((l) => l.id === layerId);
      if (!target || target.kind !== 'adjustment') return;

      if (
        !adjustmentHistorySnapshotRef.current ||
        adjustmentHistorySnapshotRef.current.layerId !== layerId
      ) {
        adjustmentHistorySnapshotRef.current = {
          layerId,
          before: target.adjustment ?? createDefaultAdjustment(nextConfig.type),
        };
      }

      const nextName =
        target.name === ADJUSTMENT_TYPE_LABELS[target.adjustment?.type ?? 'curves']
          ? ADJUSTMENT_TYPE_LABELS[nextConfig.type]
          : target.name;

      const updatedLayers = layersRef.current.map((l) =>
        l.id === layerId ? { ...l, name: nextName, adjustment: nextConfig } : l
      );
      layersRef.current = updatedLayers;
      setLayers(updatedLayers);
      scheduleComposite();

      if (commit && adjustmentHistorySnapshotRef.current) {
        const before = adjustmentHistorySnapshotRef.current.before;
        adjustmentHistorySnapshotRef.current = null;
        if (JSON.stringify(before) !== JSON.stringify(nextConfig)) {
          pushHistory({
            type: 'layer-adjustment',
            layerId,
            before,
            after: nextConfig,
          });
        }
        scheduleAutosave();
      }
    },
    [pushHistory, scheduleAutosave, scheduleComposite]
  );

  const handleCreateGroupFromLayer = useCallback(
    (layerId: string) => {
      const idx = layersRef.current.findIndex((l) => l.id === layerId);
      if (idx < 0) return;
      const target = layersRef.current[idx];
      if (target.groupId) {
        showToast('Layer is already in a group');
        return;
      }

      const groupId = createId('group');
      const groupName = `Group ${layerGroupsRef.current.length + 1}`;
      const newGroup: LayerGroupMeta = {
        id: groupId,
        name: groupName,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        collapsed: false,
        maskEnabled: false,
        maskInverted: false,
      };

      // Include any clipped layers immediately above the target base layer
      const memberIds = new Set<string>([target.id]);
      let ci = idx + 1;
      while (ci < layersRef.current.length && layersRef.current[ci].clipped) {
        memberIds.add(layersRef.current[ci].id);
        ci += 1;
      }

      const nextGroups = [...layerGroupsRef.current, newGroup];
      const nextLayers = layersRef.current.map((l) =>
        memberIds.has(l.id) ? { ...l, groupId } : l
      );
      layerGroupsRef.current = nextGroups;
      layersRef.current = nextLayers;
      setLayerGroups(nextGroups);
      setLayers(nextLayers);
      scheduleComposite();
      scheduleAutosave();
      showToast(`Created ${groupName}`);
    },
    [scheduleAutosave, scheduleComposite, showToast]
  );

  const handleToggleGroupCollapsed = useCallback((groupId: string) => {
    setLayerGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, collapsed: !g.collapsed } : g))
    );
  }, []);

  const handleToggleGroupVisibility = useCallback(
    (groupId: string) => {
      const nextGroups = layerGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, visible: !g.visible } : g
      );
      layerGroupsRef.current = nextGroups;
      setLayerGroups(nextGroups);
      scheduleComposite();
      scheduleAutosave();
    },
    [scheduleAutosave, scheduleComposite]
  );

  const handleToggleGroupMask = useCallback(
    (groupId: string) => {
      const current = layerGroupsRef.current.find((g) => g.id === groupId);
      if (!current) return;
      const nextEnabled = !current.maskEnabled;
      if (nextEnabled) {
        ensureGroupMaskCanvas(groupId);
      } else if (editingGroupMaskIdRef.current === groupId) {
        setEditingGroupMaskId(null);
      }
      const nextGroups = layerGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, maskEnabled: nextEnabled } : g
      );
      layerGroupsRef.current = nextGroups;
      setLayerGroups(nextGroups);
      scheduleComposite();
      scheduleAutosave();
      showToast(nextEnabled ? 'Group Mask enabled — tap Paint Mask' : 'Group Mask disabled');
    },
    [ensureGroupMaskCanvas, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleInvertGroupMask = useCallback(
    (groupId: string) => {
      const nextGroups = layerGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, maskInverted: !g.maskInverted } : g
      );
      layerGroupsRef.current = nextGroups;
      setLayerGroups(nextGroups);
      saveCacheRef.current.dirtyGroupMaskIds?.add(groupId);
      scheduleComposite();
      scheduleAutosave();
    },
    [scheduleAutosave, scheduleComposite]
  );

  const handleEditGroupMask = useCallback(
    (groupId: string | null) => {
      if (!groupId) {
        setEditingGroupMaskId(null);
        scheduleComposite();
        showToast('Finished editing Group Mask');
        return;
      }
      ensureGroupMaskCanvas(groupId);
      const nextGroups = layerGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, maskEnabled: true, visible: true } : g
      );
      layerGroupsRef.current = nextGroups;
      setLayerGroups(nextGroups);
      setGroupMaskPaintMode('hide');
      setEditingGroupMaskId(groupId);
      setLayersOpen(false);
      scheduleComposite();
      showToast('Painting Group Mask — stroke hides group');
    },
    [ensureGroupMaskCanvas, scheduleComposite, showToast]
  );

  const handleResetGroupMask = useCallback(
    (groupId: string) => {
      const maskCanvas = ensureGroupMaskCanvas(groupId);
      const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
      if (!mctx) return;
      const { width, height } = canvasSizeRef.current;
      const before = mctx.getImageData(0, 0, width, height);
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.fillStyle = '#FFFFFF';
      mctx.fillRect(0, 0, width, height);
      const tilePatch = captureSparseTilePatch(
        groupId,
        { x: 0, y: 0, w: width, h: height },
        before,
        mctx,
        width,
        height
      );
      saveCacheRef.current.dirtyGroupMaskIds?.add(groupId);
      if (tilePatch) {
        pushHistory({ type: 'group-mask-patch', groupId, patch: tilePatch });
      }
      scheduleComposite();
      scheduleAutosave();
      showToast('Group Mask Reset');
    },
    [ensureGroupMaskCanvas, pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleUngroup = useCallback(
    (groupId: string) => {
      if (editingGroupMaskIdRef.current === groupId) {
        setEditingGroupMaskId(null);
      }
      releaseCanvas(groupMaskCanvasesRef.current.get(groupId));
      groupMaskCanvasesRef.current.delete(groupId);
      saveCacheRef.current.groupMaskBlobs?.delete(groupId);
      saveCacheRef.current.dirtyGroupMaskIds?.delete(groupId);
      const nextGroups = layerGroupsRef.current.filter((g) => g.id !== groupId);
      const nextLayers = layersRef.current.map((l) =>
        l.groupId === groupId ? { ...l, groupId: null } : l
      );
      layerGroupsRef.current = nextGroups;
      layersRef.current = nextLayers;
      setLayerGroups(nextGroups);
      setLayers(nextLayers);
      scheduleComposite();
      scheduleAutosave();
      showToast('Ungrouped');
    },
    [scheduleAutosave, scheduleComposite, showToast]
  );

  const handleAssignLayerGroup = useCallback(
    (layerId: string, groupId: string | null) => {
      const current = [...layersRef.current];
      const idx = current.findIndex((l) => l.id === layerId);
      if (idx < 0) return;

      const [layer] = current.splice(idx, 1);
      const updatedLayer: LayerMeta = { ...layer, groupId };

      if (groupId) {
        // Place layer adjacent to the top of its target group so the group stays contiguous
        let lastMemberIdx = -1;
        for (let i = 0; i < current.length; i++) {
          if (current[i].groupId === groupId) lastMemberIdx = i;
        }
        if (lastMemberIdx >= 0) {
          current.splice(lastMemberIdx + 1, 0, updatedLayer);
        } else {
          current.splice(idx, 0, updatedLayer);
        }
      } else {
        current.splice(idx, 0, updatedLayer);
      }

      // Prune any groups that now have zero member layers
      const activeGroupIds = new Set(current.map((l) => l.groupId).filter(Boolean));
      const nextGroups = layerGroupsRef.current.filter((g) => activeGroupIds.has(g.id));
      for (const oldG of layerGroupsRef.current) {
        if (!activeGroupIds.has(oldG.id)) {
          releaseCanvas(groupMaskCanvasesRef.current.get(oldG.id));
          groupMaskCanvasesRef.current.delete(oldG.id);
          if (editingGroupMaskIdRef.current === oldG.id) {
            setEditingGroupMaskId(null);
          }
        }
      }

      layerGroupsRef.current = nextGroups;
      layersRef.current = current;
      setLayerGroups(nextGroups);
      setLayers(current);
      scheduleComposite();
      scheduleAutosave();
    },
    [scheduleAutosave, scheduleComposite]
  );

  const handleRenameLayer = useCallback(
    (id: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, name: clean } : l)));
      scheduleAutosave();
    },
    [scheduleAutosave]
  );

  const handleDuplicateLayer = useCallback(
    (id: string) => {
      const srcIdx = layersRef.current.findIndex((l) => l.id === id);
      const srcLayer = layersRef.current[srcIdx];
      if (srcIdx < 0 || !srcLayer) return;

      const { width, height } = canvasSizeRef.current;
      const maxRaster = getMaxRasterLayers(width, height);
      if (
        layersRef.current.length >= MAX_TOTAL_LAYERS ||
        (srcLayer.kind !== 'adjustment' && countRasterLayers(layersRef.current) >= maxRaster)
      ) {
        showToast(`Max ${maxRaster} paint layers for ${width}×${height}`);
        return;
      }

      const srcCanvas = layerCanvasesRef.current.get(id);
      if (!srcCanvas) return;
      const newId = createId('layer');
      const dupCanvas = createOffscreenCanvas(width, height);
      const dctx = dupCanvas.getContext('2d', { willReadFrequently: true });
      dctx?.drawImage(srcCanvas, 0, 0);
      const imgData = dctx?.getImageData(0, 0, width, height);

      const newLayer: LayerMeta = {
        ...srcLayer,
        id: newId,
        name: `${srcLayer.name} Copy`,
      };
      const insertIndex = srcIdx + 1;
      const prevActive = activeLayerIdRef.current;

      layerCanvasesRef.current.set(newId, dupCanvas);
      setLayers((prev) => {
        const next = [...prev];
        next.splice(insertIndex, 0, newLayer);
        return next;
      });
      setActiveLayerId(newId);

      pushHistory({
        type: 'layer-add',
        layer: newLayer,
        index: insertIndex,
        prevActiveId: prevActive,
        imageData: imgData,
      });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast('Layer duplicated');
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleMergeLayers = useCallback(
    (layerIds: string[], toastLabel?: string) => {
      const idSet = new Set(layerIds);
      const currentLayers = layersRef.current;
      const orderedTargets = currentLayers.filter((l) => idSet.has(l.id));
      if (orderedTargets.length < 2) return;

      const { width, height } = canvasSizeRef.current;
      const bottomTarget = orderedTargets[0];
      const targetCanvas = layerCanvasesRef.current.get(bottomTarget.id);
      const targetCtx = targetCanvas?.getContext('2d', { willReadFrequently: true });
      if (!targetCanvas || !targetCtx) return;

      const targetBefore = targetCtx.getImageData(0, 0, width, height);
      const removedLayers: { layer: LayerMeta; data: ImageData }[] = [];

      // Composite all visible selected layers in true bottom-to-top order, baking opacity & blend modes
      // accurately so upper layers never inherit lower-layer transparency or lose their visual appearance
      const mergedCanvas = createOffscreenCanvas(width, height);
      const mctx = mergedCanvas.getContext('2d', { willReadFrequently: true });
      if (!mctx) return;

      let hasDrawnFirst = false;
      const clipMaskTemp = createOffscreenCanvas(width, height);
      const cmCtx = clipMaskTemp.getContext('2d');
      let lastNonClippedSrc: HTMLCanvasElement | null = null;
      for (const layer of orderedTargets) {
        const srcCanvas = layerCanvasesRef.current.get(layer.id);
        if (!srcCanvas) continue;
        if (layer.id !== bottomTarget.id) {
          const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
          const data = sctx ? sctx.getImageData(0, 0, width, height) : new ImageData(width, height);
          removedLayers.push({ layer: { ...layer }, data });
        }
        if (!layer.visible || layer.opacity <= 0.001) continue;

        let drawSource: HTMLCanvasElement = srcCanvas;
        if (layer.clipped && hasDrawnFirst && lastNonClippedSrc && cmCtx) {
          cmCtx.setTransform(1, 0, 0, 1, 0, 0);
          cmCtx.clearRect(0, 0, width, height);
          cmCtx.globalCompositeOperation = 'source-over';
          cmCtx.drawImage(srcCanvas, 0, 0);
          cmCtx.globalCompositeOperation = 'destination-in';
          cmCtx.drawImage(lastNonClippedSrc, 0, 0);
          drawSource = clipMaskTemp;
        } else if (!layer.clipped) {
          lastNonClippedSrc = srcCanvas;
        }

        mctx.save();
        mctx.globalCompositeOperation = hasDrawnFirst ? layer.blendMode : 'source-over';
        mctx.globalAlpha = clamp(layer.opacity, 0, 1);
        mctx.drawImage(drawSource, 0, 0);
        mctx.restore();
        hasDrawnFirst = true;
      }

      targetCtx.save();
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.clearRect(0, 0, width, height);
      targetCtx.globalCompositeOperation = 'source-over';
      targetCtx.globalAlpha = 1;
      targetCtx.drawImage(mergedCanvas, 0, 0);
      targetCtx.restore();

      const targetAfter = targetCtx.getImageData(0, 0, width, height);
      const prevActive = activeLayerIdRef.current;
      const removedIdSet = new Set(removedLayers.map((r) => r.layer.id));
      const anyVisible = orderedTargets.some((l) => l.visible);

      const beforeLayers = currentLayers.map((l) => ({ ...l }));
      const afterLayers = currentLayers
        .filter((l) => !removedIdSet.has(l.id))
        .map((l, idx) =>
          l.id === bottomTarget.id
            ? {
                ...l,
                visible: anyVisible,
                opacity: 1,
                blendMode: 'source-over' as BlendMode,
                alphaLock: false,
                clipped: idx === 0 ? false : l.clipped,
              }
            : idx === 0 && l.clipped
            ? { ...l, clipped: false }
            : { ...l }
        );

      for (const removed of removedLayers) {
        releaseCanvas(layerCanvasesRef.current.get(removed.layer.id));
        layerCanvasesRef.current.delete(removed.layer.id);
      }
      releaseCanvas(mergedCanvas);
      releaseCanvas(clipMaskTemp);

      layersRef.current = afterLayers;
      activeLayerIdRef.current = bottomTarget.id;
      setLayers(afterLayers);
      setActiveLayerId(bottomTarget.id);

      pushHistory({
        type: 'layers-merge',
        beforeLayers,
        afterLayers,
        removedLayers,
        targetLayerId: bottomTarget.id,
        targetBefore,
        targetAfter,
        prevActiveId: prevActive,
        nextActiveId: bottomTarget.id,
      });

      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast(toastLabel ?? `Merged ${orderedTargets.length} layers`);
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleMergeDownLayer = useCallback(
    (id: string) => {
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx <= 0) return;
      const upperLayer = layersRef.current[idx];
      const lowerLayer = layersRef.current[idx - 1];
      handleMergeLayers(
        [lowerLayer.id, upperLayer.id],
        `Merged ${upperLayer.name} into ${lowerLayer.name}`
      );
    },
    [handleMergeLayers]
  );

  const handleMergeVisibleLayers = useCallback(() => {
    const visibleIds = layersRef.current.filter((l) => l.visible).map((l) => l.id);
    if (visibleIds.length < 2) {
      showToast('Need at least 2 visible layers to merge');
      return;
    }
    handleMergeLayers(visibleIds, `Merged ${visibleIds.length} visible layers`);
  }, [handleMergeLayers, showToast]);

  const handleToggleLayerVisibility = useCallback(
    (id: string) => {
      const target = layersRef.current.find((l) => l.id === id);
      if (!target) return;
      if (soloLayerStateRef.current) {
        setSoloLayerState(null);
      }
      const nextVis = !target.visible;
      setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: nextVis } : l)));
      pushHistory({ type: 'layer-visibility', layerId: id, before: target.visible, after: nextVis });
      scheduleAutosave();
    },
    [pushHistory, scheduleAutosave]
  );

  const handleToggleSoloLayer = useCallback(
    (id: string) => {
      const currentSolo = soloLayerStateRef.current;
      if (currentSolo && currentSolo.layerId === id) {
        const prevMap = currentSolo.prevVisibility;
        setLayers((prev) =>
          prev.map((l) => ({
            ...l,
            visible: prevMap[l.id] !== undefined ? prevMap[l.id] : l.visible,
          }))
        );
        setSoloLayerState(null);
        scheduleAutosave();
        showToast('Solo Mode off');
        return;
      }

      const target = layersRef.current.find((l) => l.id === id);
      if (!target) return;

      const prevVisibility: Record<string, boolean> = currentSolo
        ? currentSolo.prevVisibility
        : Object.fromEntries(layersRef.current.map((l) => [l.id, l.visible]));

      setLayers((prev) => prev.map((l) => ({ ...l, visible: l.id === id })));
      setActiveLayerId(id);
      setSoloLayerState({ layerId: id, prevVisibility });
      scheduleAutosave();
      showToast(`Solo · ${target.name}`);
    },
    [scheduleAutosave, showToast]
  );

  const handleToggleAlphaLock = useCallback(
    (id: string) => {
      const target = layersRef.current.find((l) => l.id === id);
      if (!target) return;
      const nextLock = !target.alphaLock;
      setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, alphaLock: nextLock } : l)));
      pushHistory({ type: 'layer-alphalock', layerId: id, before: target.alphaLock, after: nextLock });
      showToast(nextLock ? 'Alpha Lock on' : 'Alpha Lock off');
      scheduleAutosave();
    },
    [pushHistory, scheduleAutosave, showToast]
  );

  const handleToggleClippingMask = useCallback(
    (id: string) => {
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx <= 0) {
        showToast('Bottom layer cannot be clipped');
        return;
      }
      const target = layersRef.current[idx];
      const nextClip = !target.clipped;
      const nextLayers = layersRef.current.map((l) =>
        l.id === id ? { ...l, clipped: nextClip } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      pushHistory({
        type: 'layer-clip',
        layerId: id,
        before: Boolean(target.clipped),
        after: nextClip,
      });
      scheduleComposite();
      scheduleAutosave();
      showToast(nextClip ? 'Clipping Mask on' : 'Clipping Mask off');
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleChangeBlendMode = useCallback(
    (id: string, blendMode: BlendMode) => {
      const target = layersRef.current.find((l) => l.id === id);
      if (!target || target.blendMode === blendMode) return;
      const nextLayers = layersRef.current.map((l) => (l.id === id ? { ...l, blendMode } : l));
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      scheduleComposite();
      pushHistory({ type: 'layer-blend', layerId: id, before: target.blendMode, after: blendMode });
      scheduleAutosave();
    },
    [pushHistory, scheduleAutosave, scheduleComposite]
  );

  const handleReorderLayer = useCallback(
    (fromIndex: number, toIndex: number) => {
      const next = [...layersRef.current];
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= next.length ||
        toIndex >= next.length ||
        fromIndex === toIndex
      ) {
        return;
      }
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      if (next[0]?.clipped) {
        next[0] = { ...next[0], clipped: false };
      }
      layersRef.current = next;
      setLayers(next);
      pushHistory({ type: 'layer-reorder', fromIndex, toIndex });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
    },
    [pushHistory, scheduleAutosave, scheduleComposite]
  );

  const handleDeleteLayer = useCallback(
    (id: string) => {
      if (layersRef.current.length <= 1) return;
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const target = layersRef.current[idx];
      const canvas = layerCanvasesRef.current.get(id);
      const { width, height } = canvasSizeRef.current;
      const imgData =
        target.kind === 'adjustment'
          ? new ImageData(1, 1)
          : canvas?.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, width, height) ??
            new ImageData(width, height);

      const remaining = layersRef.current
        .filter((l) => l.id !== id)
        .map((l, i) => (i === 0 && l.clipped ? { ...l, clipped: false } : l));
      const nextActive =
        activeLayerIdRef.current === id
          ? remaining[Math.max(0, idx - 1)].id
          : activeLayerIdRef.current;
      const prevActive = activeLayerIdRef.current;

      releaseCanvas(layerCanvasesRef.current.get(id));
      layerCanvasesRef.current.delete(id);
      layersRef.current = remaining;
      setLayers(remaining);
      setActiveLayerId(nextActive);
      setEditingAdjustmentLayerId((curr) => (curr === id ? null : curr));

      // Prune any group that lost its last member layer
      if (target.groupId) {
        const stillHasMembers = remaining.some((l) => l.groupId === target.groupId);
        if (!stillHasMembers) {
          if (editingGroupMaskIdRef.current === target.groupId) {
            setEditingGroupMaskId(null);
          }
          const nextGroups = layerGroupsRef.current.filter((g) => g.id !== target.groupId);
          layerGroupsRef.current = nextGroups;
          setLayerGroups(nextGroups);
        }
      }

      pushHistory({
        type: 'layer-delete',
        layer: target,
        index: idx,
        imageData: imgData,
        prevActiveId: prevActive,
        nextActiveId: nextActive,
      });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
    },
    [pushHistory, scheduleAutosave, scheduleComposite]
  );

  // Page Assist helpers & handlers (turns layers into a multi-page sketchbook / storyboard)
  const applyPageAssistVisibility = useCallback(
    (
      targetLayers: LayerMeta[],
      targetActiveId: string,
      bgPin: boolean,
      fgPin: boolean
    ): LayerMeta[] => {
      const lastIdx = targetLayers.length - 1;
      return targetLayers.map((l, idx) => ({
        ...l,
        visible:
          l.id === targetActiveId ||
          (bgPin && idx === 0) ||
          (fgPin && idx === lastIdx && targetLayers.length > 1),
      }));
    },
    []
  );

  const handleTogglePageAssist = useCallback(() => {
    if (!pageAssistEnabledRef.current) {
      if (animationAssistEnabledRef.current) {
        animationAssistEnabledRef.current = false;
        setAnimationAssistEnabled(false);
      }
      const saved = new Map<string, boolean>();
      layersRef.current.forEach((l) => saved.set(l.id, l.visible));
      pageAssistSavedVisRef.current = saved;
      const nextLayers = applyPageAssistVisibility(
        layersRef.current,
        activeLayerIdRef.current,
        pageAssistBgPinnedRef.current,
        pageAssistFgPinnedRef.current
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      setPageAssistEnabled(true);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast('Page Assist enabled');
    } else {
      const saved = pageAssistSavedVisRef.current;
      const restored = layersRef.current.map((l) => ({
        ...l,
        visible: saved.has(l.id) ? Boolean(saved.get(l.id)) : true,
      }));
      layersRef.current = restored;
      setLayers(restored);
      setPageAssistEnabled(false);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast('Page Assist off');
    }
  }, [applyPageAssistVisibility, scheduleComposite, showToast]);

  const handleSelectPageAssistPage = useCallback(
    (layerId: string) => {
      const nextLayers = applyPageAssistVisibility(
        layersRef.current,
        layerId,
        pageAssistBgPinnedRef.current,
        pageAssistFgPinnedRef.current
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      setActiveLayerId(layerId);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
    },
    [applyPageAssistVisibility, scheduleComposite]
  );

  const handleAddPageAssistPage = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    const maxPages = getMaxRasterLayers(width, height);
    if (
      countRasterLayers(layersRef.current) >= maxPages ||
      layersRef.current.length >= MAX_TOTAL_LAYERS
    ) {
      showToast(`Maximum ${maxPages} pages reached for this resolution`);
      return;
    }
    const newId = createId('layer');
    const newLayer: LayerMeta = {
      id: newId,
      name: `Page ${layersRef.current.length + 1}`,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
    };
    const prevActive = activeLayerIdRef.current;
    const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
    let insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;
    if (
      pageAssistFgPinnedRef.current &&
      layersRef.current.length > 1 &&
      insertIndex === layersRef.current.length
    ) {
      insertIndex = layersRef.current.length - 1;
    }

    layerCanvasesRef.current.set(newId, createOffscreenCanvas(width, height));
    const inserted = [...layersRef.current];
    inserted.splice(insertIndex, 0, newLayer);
    const synced = applyPageAssistVisibility(
      inserted,
      newId,
      pageAssistBgPinnedRef.current,
      pageAssistFgPinnedRef.current
    );
    layersRef.current = synced;
    setLayers(synced);
    setActiveLayerId(newId);

    pushHistory({
      type: 'layer-add',
      layer: newLayer,
      index: insertIndex,
      prevActiveId: prevActive,
    });
    setThumbnailVersion((v) => v + 1);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    scheduleAutosave();
    showToast(`Added Page ${insertIndex + 1}`);
  }, [applyPageAssistVisibility, pushHistory, scheduleAutosave, scheduleComposite, showToast]);

  const handleDuplicatePageAssistPage = useCallback(
    (id: string) => {
      const { width, height } = canvasSizeRef.current;
      const maxPages = getMaxRasterLayers(width, height);
      if (
        countRasterLayers(layersRef.current) >= maxPages ||
        layersRef.current.length >= MAX_TOTAL_LAYERS
      ) {
        showToast(`Maximum ${maxPages} pages reached for this resolution`);
        return;
      }
      const srcIdx = layersRef.current.findIndex((l) => l.id === id);
      const srcLayer = layersRef.current[srcIdx];
      const srcCanvas = layerCanvasesRef.current.get(id);
      if (srcIdx < 0 || !srcLayer || !srcCanvas) return;

      const newId = createId('layer');
      const dupCanvas = createOffscreenCanvas(width, height);
      const dctx = dupCanvas.getContext('2d', { willReadFrequently: true });
      dctx?.drawImage(srcCanvas, 0, 0);
      const imgData = dctx?.getImageData(0, 0, width, height);

      const newLayer: LayerMeta = {
        ...srcLayer,
        id: newId,
        name: `${srcLayer.name} Copy`,
        visible: true,
      };
      const insertIndex = srcIdx + 1;
      const prevActive = activeLayerIdRef.current;

      layerCanvasesRef.current.set(newId, dupCanvas);
      const inserted = [...layersRef.current];
      inserted.splice(insertIndex, 0, newLayer);
      const synced = applyPageAssistVisibility(
        inserted,
        newId,
        pageAssistBgPinnedRef.current,
        pageAssistFgPinnedRef.current
      );
      layersRef.current = synced;
      setLayers(synced);
      setActiveLayerId(newId);

      pushHistory({
        type: 'layer-add',
        layer: newLayer,
        index: insertIndex,
        prevActiveId: prevActive,
        imageData: imgData,
      });
      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast('Page duplicated');
    },
    [applyPageAssistVisibility, pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleDeletePageAssistPage = useCallback(
    (id: string) => {
      if (layersRef.current.length <= 1) return;
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const target = layersRef.current[idx];
      const canvas = layerCanvasesRef.current.get(id);
      const { width, height } = canvasSizeRef.current;
      const imgData =
        canvas?.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, width, height) ??
        new ImageData(width, height);

      const remaining = layersRef.current
        .filter((l) => l.id !== id)
        .map((l, i) => (i === 0 && l.clipped ? { ...l, clipped: false } : l));
      const nextActive =
        activeLayerIdRef.current === id
          ? remaining[Math.max(0, idx - 1)].id
          : activeLayerIdRef.current;
      const prevActive = activeLayerIdRef.current;

      releaseCanvas(layerCanvasesRef.current.get(id));
      layerCanvasesRef.current.delete(id);
      const synced = applyPageAssistVisibility(
        remaining,
        nextActive,
        pageAssistBgPinnedRef.current,
        pageAssistFgPinnedRef.current
      );
      layersRef.current = synced;
      setLayers(synced);
      setActiveLayerId(nextActive);

      pushHistory({
        type: 'layer-delete',
        layer: target,
        index: idx,
        imageData: imgData,
        prevActiveId: prevActive,
        nextActiveId: nextActive,
      });
      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast('Page deleted');
    },
    [applyPageAssistVisibility, pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleTogglePageAssistBgPin = useCallback(() => {
    const nextBg = !pageAssistBgPinnedRef.current;
    setPageAssistBgPinned(nextBg);
    const synced = applyPageAssistVisibility(
      layersRef.current,
      activeLayerIdRef.current,
      nextBg,
      pageAssistFgPinnedRef.current
    );
    layersRef.current = synced;
    setLayers(synced);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    showToast(nextBg ? 'Page 1 pinned as Background' : 'Background page unpinned');
  }, [applyPageAssistVisibility, scheduleComposite, showToast]);

  const handleTogglePageAssistFgPin = useCallback(() => {
    const nextFg = !pageAssistFgPinnedRef.current;
    setPageAssistFgPinned(nextFg);
    const synced = applyPageAssistVisibility(
      layersRef.current,
      activeLayerIdRef.current,
      pageAssistBgPinnedRef.current,
      nextFg
    );
    layersRef.current = synced;
    setLayers(synced);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    showToast(nextFg ? 'Last page pinned as Foreground' : 'Foreground page unpinned');
  }, [applyPageAssistVisibility, scheduleComposite, showToast]);

  const handleTogglePageAssistOnionSkin = useCallback(() => {
    setPageAssistOnionSkin((prev) => {
      const next = !prev;
      pageAssistOnionSkinRef.current = next;
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast(next ? 'Previous page ghost enabled' : 'Previous page ghost off');
      return next;
    });
  }, [scheduleComposite, showToast]);

  // Animation Assist Timeline & Multi-Frame Onion Skinning handlers
  const applyAnimationAssistVisibility = useCallback(
    (list: LayerMeta[], activeId: string, bgPin: boolean): LayerMeta[] =>
      list.map((layer, idx) => ({
        ...layer,
        visible: layer.id === activeId || (bgPin && idx === 0 && list.length > 1),
      })),
    []
  );

  const handleToggleAnimationAssist = useCallback(() => {
    if (!animationAssistEnabledRef.current) {
      if (pageAssistEnabledRef.current) {
        pageAssistEnabledRef.current = false;
        setPageAssistEnabled(false);
      }
      const saved = new Map<string, boolean>();
      layersRef.current.forEach((l) => saved.set(l.id, l.visible));
      animationSavedVisRef.current = saved;
      const nextLayers = applyAnimationAssistVisibility(
        layersRef.current,
        activeLayerIdRef.current,
        animationBgPinnedRef.current
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      animationAssistEnabledRef.current = true;
      setAnimationAssistEnabled(true);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast('Animation Assist enabled');
    } else {
      const saved = animationSavedVisRef.current;
      const restored = layersRef.current.map((l) => ({
        ...l,
        visible: saved.has(l.id) ? Boolean(saved.get(l.id)) : true,
      }));
      layersRef.current = restored;
      setLayers(restored);
      animationAssistEnabledRef.current = false;
      setAnimationAssistEnabled(false);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      showToast('Animation Assist off');
    }
  }, [applyAnimationAssistVisibility, scheduleComposite, showToast]);

  const handleChangeArtistMode = useCallback(
    (nextMode: ArtistMode) => {
      const nextProfile = ARTIST_MODE_PROFILES[nextMode];
      saveArtistMode(nextMode);
      setArtistMode(nextMode);

      const normalizedSlots = normalizeDockSlotsForMode(dockSlotsRef.current, nextMode);
      dockSlotsRef.current = normalizedSlots;
      setDockSlots(normalizedSlots);
      saveDockToolSlots(normalizedSlots);

      const nextTool = normalizeToolForMode(activeToolRef.current, nextMode);
      const slotIdx = normalizedSlots.indexOf(nextTool);
      if (slotIdx !== -1) {
        activeSlotIndexRef.current = slotIdx;
        setActiveSlotIndex(slotIdx);
      }
      if (isBrushTool(nextTool)) {
        setActiveBrush(nextTool);
      } else if (!isToolAllowedInMode(activeBrushRef.current, nextMode)) {
        setActiveBrush('brush');
      }
      setActiveTool(nextTool);

      if (activeCustomBrushIdRef.current) {
        const activeCustomId = activeCustomBrushIdRef.current;
        const matchedCustom = brushLibrariesRef.current
          .map((lib) => lib.customBrushes[activeCustomId])
          .find(Boolean);
        if (!matchedCustom || !isToolAllowedInMode(matchedCustom.baseTool, nextMode)) {
          setActiveCustomBrushId(null);
        }
      }

      if (!nextProfile.canUseSelection) {
        setSelectionToolActive(false);
        setSelectionRegion(null);
      }
      if (!nextProfile.showLiquify) setLiquifyOpen(false);
      if (!nextProfile.showPrecisionShapes) setPrecisionToolsOpen(false);
      if (!nextProfile.showBrushStudio) setBrushStudioOpen(false);
      if (!nextProfile.showTimelapse) setTimelapseOpen(false);
      if (!nextProfile.showCloudSync) setCloudSyncOpen(false);
      if (!nextProfile.showQuickMenu) {
        setQuickMenu({ open: false, anchor: null });
        setCopyPasteOpen(false);
      }
      if (!nextProfile.showStrokeSmoothing) setStabilizerOpen(false);
      if (!nextProfile.showPageAssist && pageAssistEnabledRef.current) {
        handleTogglePageAssist();
      }
      if (!nextProfile.showAnimationAssist && animationAssistEnabledRef.current) {
        handleToggleAnimationAssist();
      }

      showToast(`${nextProfile.label} Mode · ${nextProfile.tagline}`);
    },
    [handleToggleAnimationAssist, handleTogglePageAssist, showToast]
  );

  const handleSelectAnimationFrame = useCallback(
    (layerId: string) => {
      const nextLayers = applyAnimationAssistVisibility(
        layersRef.current,
        layerId,
        animationBgPinnedRef.current
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      activeLayerIdRef.current = layerId;
      setActiveLayerId(layerId);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
    },
    [applyAnimationAssistVisibility, scheduleComposite]
  );

  const handleAddAnimationFrame = useCallback(() => {
    if (layersRef.current.length >= 60) {
      showToast('Maximum 60 animation frames reached');
      return;
    }
    const { width, height } = canvasSizeRef.current;
    const newId = createId('layer');
    const newLayer: LayerMeta = {
      id: newId,
      name: `Frame ${layersRef.current.length + 1}`,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
    };
    const prevActive = activeLayerIdRef.current;
    const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
    const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;

    layerCanvasesRef.current.set(newId, createOffscreenCanvas(width, height));
    const inserted = [...layersRef.current];
    inserted.splice(insertIndex, 0, newLayer);
    const synced = applyAnimationAssistVisibility(inserted, newId, animationBgPinnedRef.current);
    layersRef.current = synced;
    setLayers(synced);
    activeLayerIdRef.current = newId;
    setActiveLayerId(newId);

    pushHistory({
      type: 'layer-add',
      layer: newLayer,
      index: insertIndex,
      prevActiveId: prevActive,
    });
    setThumbnailVersion((v) => v + 1);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    scheduleAutosave();
    showToast(`Added Frame ${insertIndex + 1}`);
  }, [applyAnimationAssistVisibility, pushHistory, scheduleAutosave, scheduleComposite, showToast]);

  const handleDuplicateAnimationFrame = useCallback(
    (id: string) => {
      if (layersRef.current.length >= 60) {
        showToast('Maximum 60 animation frames reached');
        return;
      }
      const srcIdx = layersRef.current.findIndex((l) => l.id === id);
      const srcLayer = layersRef.current[srcIdx];
      const srcCanvas = layerCanvasesRef.current.get(id);
      if (srcIdx < 0 || !srcLayer || !srcCanvas) return;

      const { width, height } = canvasSizeRef.current;
      const newId = createId('layer');
      const dupCanvas = createOffscreenCanvas(width, height);
      const dctx = dupCanvas.getContext('2d', { willReadFrequently: true });
      dctx?.drawImage(srcCanvas, 0, 0);
      const imgData = dctx?.getImageData(0, 0, width, height);

      const newLayer: LayerMeta = {
        ...srcLayer,
        id: newId,
        name: `${srcLayer.name} Copy`,
        visible: true,
      };
      const insertIndex = srcIdx + 1;
      const prevActive = activeLayerIdRef.current;

      layerCanvasesRef.current.set(newId, dupCanvas);
      const inserted = [...layersRef.current];
      inserted.splice(insertIndex, 0, newLayer);
      const synced = applyAnimationAssistVisibility(inserted, newId, animationBgPinnedRef.current);
      layersRef.current = synced;
      setLayers(synced);
      activeLayerIdRef.current = newId;
      setActiveLayerId(newId);

      pushHistory({
        type: 'layer-add',
        layer: newLayer,
        index: insertIndex,
        prevActiveId: prevActive,
        imageData: imgData,
      });
      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast('Frame duplicated');
    },
    [applyAnimationAssistVisibility, pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleDeleteAnimationFrame = useCallback(
    (id: string) => {
      if (layersRef.current.length <= 1) return;
      const idx = layersRef.current.findIndex((l) => l.id === id);
      if (idx < 0) return;
      const target = layersRef.current[idx];
      const canvas = layerCanvasesRef.current.get(id);
      const { width, height } = canvasSizeRef.current;
      const imgData =
        canvas?.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, width, height) ??
        new ImageData(width, height);

      const remaining = layersRef.current
        .filter((l) => l.id !== id)
        .map((l, i) => (i === 0 && l.clipped ? { ...l, clipped: false } : l));
      const nextActive =
        activeLayerIdRef.current === id
          ? remaining[Math.max(0, idx - 1)].id
          : activeLayerIdRef.current;
      const prevActive = activeLayerIdRef.current;

      releaseCanvas(layerCanvasesRef.current.get(id));
      layerCanvasesRef.current.delete(id);
      const synced = applyAnimationAssistVisibility(
        remaining,
        nextActive,
        animationBgPinnedRef.current
      );
      layersRef.current = synced;
      setLayers(synced);
      activeLayerIdRef.current = nextActive;
      setActiveLayerId(nextActive);

      pushHistory({
        type: 'layer-delete',
        layer: target,
        index: idx,
        imageData: imgData,
        prevActiveId: prevActive,
        nextActiveId: nextActive,
      });
      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast('Frame deleted');
    },
    [applyAnimationAssistVisibility, pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleToggleAnimationBgPin = useCallback(() => {
    const nextBg = !animationBgPinnedRef.current;
    animationBgPinnedRef.current = nextBg;
    setAnimationBgPinned(nextBg);
    const synced = applyAnimationAssistVisibility(
      layersRef.current,
      activeLayerIdRef.current,
      nextBg
    );
    layersRef.current = synced;
    setLayers(synced);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    showToast(nextBg ? 'Layer 1 pinned as Background' : 'Background layer unpinned');
  }, [applyAnimationAssistVisibility, scheduleComposite, showToast]);

  const handleChangeAnimationOnion = useCallback(
    (next: AnimationOnionConfig) => {
      animationOnionRef.current = next;
      setAnimationOnion(next);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
    },
    [scheduleComposite]
  );

  const handleReverseAnimationFrames = useCallback(() => {
    const cur = layersRef.current;
    if (cur.length <= 1) return;
    const next =
      animationBgPinnedRef.current && cur.length > 1
        ? [cur[0], ...cur.slice(1).reverse()]
        : [...cur].reverse();
    layersRef.current = next;
    setLayers(next);
    setThumbnailVersion((v) => v + 1);
    stackCacheVersionRef.current += 1;
    scheduleComposite();
    scheduleAutosave();
    showToast('Reversed animation frame order');
  }, [scheduleAutosave, scheduleComposite, showToast]);

  const handleClearLayer = useCallback(
    (id: string) => {
      const targetLayer = layersRef.current.find((l) => l.id === id);
      const canvas = layerCanvasesRef.current.get(id);
      const ctx = canvas?.getContext('2d', { willReadFrequently: true });
      if (!canvas || !ctx) return;

      if (targetLayer?.kind === 'vector') {
        const before = targetLayer.vectorStrokes ?? [];
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const nextLayers = layersRef.current.map((l) =>
          l.id === id ? { ...l, vectorStrokes: [] } : l
        );
        layersRef.current = nextLayers;
        setLayers(nextLayers);
        if (before.length > 0) {
          pushHistory({ type: 'vector-strokes', layerId: id, before, after: [] });
        }
        setThumbnailVersion((v) => v + 1);
        scheduleComposite();
        scheduleAutosave();
        showToast('Vector layer cleared');
        return;
      }

      const { width, height } = canvasSizeRef.current;
      const before = ctx.getImageData(0, 0, width, height);
      ctx.clearRect(0, 0, width, height);
      if (wetPaintLayerIdRef.current === id) {
        clearWetPaintCanvas();
      }
      dryLayerSnapshotRef.current = null;
      const after = ctx.getImageData(0, 0, width, height);
      const clearEntry: HistoryEntry = {
        type: 'patch',
        layerId: id,
        rect: { x: 0, y: 0, w: width, h: height },
        before,
        after,
      };
      pushHistory(clearEntry);
      if (
        collabRoomCodeRef.current &&
        id === collabLayerIdRef.current &&
        collabClientRef.current
      ) {
        const clearOp: CollabOp = {
          id: createId('op'),
          kind: 'clear',
          authorId: collabSelfIdRef.current,
          authorName: collabDisplayNameRef.current.trim() || 'Artist',
          ts: Date.now(),
        };
        collabAppliedOpIdsRef.current.add(clearOp.id);
        collabOpsRef.current.push(clearOp);
        collabHistoryOpsRef.current.set(clearEntry, clearOp);
        collabClientRef.current.send({ type: 'op:commit', op: clearOp }, true);
      }
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast('Layer cleared');
    },
    [clearWetPaintCanvas, pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleChangeLayerOpacity = useCallback(
    (id: string, opacity: number, commit: boolean) => {
      const current = layersRef.current.find((l) => l.id === id);
      if (!current) return;
      if (!opacityBaselineRef.current || opacityBaselineRef.current.layerId !== id) {
        opacityBaselineRef.current = { layerId: id, startOpacity: current.opacity };
      }

      const nextLayers = layersRef.current.map((l) => (l.id === id ? { ...l, opacity } : l));
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      scheduleComposite();

      if (commit) {
        const start = opacityBaselineRef.current.startOpacity;
        opacityBaselineRef.current = null;
        if (Math.abs(start - opacity) > 0.005) {
          pushHistory({ type: 'layer-opacity', layerId: id, before: start, after: opacity });
        }
        scheduleAutosave();
      }
    },
    [pushHistory, scheduleAutosave, scheduleComposite]
  );

  const handleChangeBackground = useCallback(
    (bg: CanvasBgMode) => {
      setBackground(bg);
      scheduleAutosave();
    },
    [scheduleAutosave]
  );

  const handleChangePaperTexture = useCallback(
    (texture: PaperTextureMode) => {
      paperTextureRef.current = texture;
      setPaperTexture(texture);
      scheduleComposite();
      scheduleAutosave();
    },
    [scheduleAutosave, scheduleComposite]
  );

  const handleChangePaperTextureStrength = useCallback(
    (strength: number) => {
      const clamped = Math.min(1.35, Math.max(0.15, strength));
      paperTextureStrengthRef.current = clamped;
      setPaperTextureStrength(clamped);
      scheduleComposite();
      scheduleAutosave();
    },
    [scheduleAutosave, scheduleComposite]
  );

  const handleSetupWatercolorPaper = useCallback(() => {
    const nextBg: CanvasBgMode =
      backgroundRef.current === '#FFFFFF' || backgroundRef.current === 'transparent'
        ? '#F7F3EA'
        : backgroundRef.current;
    const nextTex: PaperTextureMode =
      paperTextureRef.current === 'smooth' ? 'cold-press' : paperTextureRef.current;
    const nextStrength = Math.max(0.85, paperTextureStrengthRef.current);

    backgroundRef.current = nextBg;
    paperTextureRef.current = nextTex;
    paperTextureStrengthRef.current = nextStrength;

    setBackground(nextBg);
    setPaperTexture(nextTex);
    setPaperTextureStrength(nextStrength);
    scheduleComposite();
    scheduleAutosave();
    showToast('Watercolor paper active — washes absorb paper tooth');
  }, [scheduleAutosave, scheduleComposite, showToast]);

  const flipAllLayers = useCallback(
    (axis: 'horizontal' | 'vertical') => {
      const { width, height } = canvasSizeRef.current;
      const temp = createOffscreenCanvas(width, height);
      const tctx = temp.getContext('2d');
      if (!tctx) {
        releaseCanvas(temp);
        return;
      }

      const patches: {
        layerId: string;
        rect: { x: number; y: number; w: number; h: number };
        before: ImageData;
        after: ImageData;
      }[] = [];

      for (const layer of layersRef.current) {
        const c = layerCanvasesRef.current.get(layer.id);
        const ctx = c?.getContext('2d', { willReadFrequently: true });
        if (!c || !ctx) continue;

        const before = ctx.getImageData(0, 0, width, height);
        tctx.clearRect(0, 0, width, height);
        tctx.drawImage(c, 0, 0);

        ctx.save();
        ctx.clearRect(0, 0, width, height);
        if (axis === 'horizontal') {
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
        } else {
          ctx.translate(0, height);
          ctx.scale(1, -1);
        }
        ctx.drawImage(temp, 0, 0);
        ctx.restore();

        const after = ctx.getImageData(0, 0, width, height);
        patches.push({
          layerId: layer.id,
          rect: { x: 0, y: 0, w: width, h: height },
          before,
          after,
        });
      }
      releaseCanvas(temp);

      if (patches.length > 0) {
        pushHistory({ type: 'multi-patch', patches });
      }
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast(axis === 'horizontal' ? 'Flipped horizontally' : 'Flipped vertically');
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleFlipLayer = useCallback(
    (layerId: string, axis: 'horizontal' | 'vertical') => {
      const { width, height } = canvasSizeRef.current;
      const c = layerCanvasesRef.current.get(layerId);
      const ctx = c?.getContext('2d', { willReadFrequently: true });
      if (!c || !ctx) return;

      const temp = createOffscreenCanvas(width, height);
      const tctx = temp.getContext('2d');
      if (!tctx) {
        releaseCanvas(temp);
        return;
      }

      const before = ctx.getImageData(0, 0, width, height);
      tctx.drawImage(c, 0, 0);

      ctx.save();
      ctx.clearRect(0, 0, width, height);
      if (axis === 'horizontal') {
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
      } else {
        ctx.translate(0, height);
        ctx.scale(1, -1);
      }
      ctx.drawImage(temp, 0, 0);
      ctx.restore();
      releaseCanvas(temp);

      const after = ctx.getImageData(0, 0, width, height);
      pushHistory({
        type: 'patch',
        layerId,
        rect: { x: 0, y: 0, w: width, h: height },
        before,
        after,
      });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      showToast(axis === 'horizontal' ? 'Layer flipped left/right' : 'Layer flipped up/down');
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  // Render full high-res flattened PNG canvas for ExportModal (with Phase 2 GPU Adjustments, Clipping Masks & True Group Masks)
  const renderFlattenedCanvas = useCallback((includeBg: boolean): HTMLCanvasElement => {
    const { width, height } = canvasSizeRef.current;
    const out = createOffscreenCanvas(width, height);
    const ctx = out.getContext('2d');
    if (!ctx) return out;

    if (includeBg && backgroundRef.current !== 'transparent') {
      ctx.fillStyle = backgroundRef.current;
      ctx.fillRect(0, 0, width, height);
      if (paperTextureRef.current !== 'smooth') {
        drawPaperTextureOverlay(
          ctx,
          paperTextureRef.current,
          backgroundRef.current,
          width,
          height,
          Math.min(0.92, paperTextureStrengthRef.current * 0.72),
          1
        );
      }
    }

    const composited = compositePhase2LayerStack({
      width,
      height,
      layers: layersRef.current,
      groups: layerGroupsRef.current,
      layerCanvases: layerCanvasesRef.current,
      groupMaskCanvases: groupMaskCanvasesRef.current,
    });
    ctx.drawImage(composited, 0, 0, width, height);

    if (includeBg && backgroundRef.current !== 'transparent' && paperTextureRef.current !== 'smooth') {
      drawWatercolorPaperTopPass(
        ctx,
        paperTextureRef.current,
        backgroundRef.current,
        width,
        height,
        paperTextureStrengthRef.current,
        1,
        false,
        paperReliefEnabledRef.current && paperReliefOnExportRef.current
          ? paperReliefIntensityRef.current
          : 0
      );
    }

    return out;
  }, []);

  // Firebase Auth listener for Cloud Sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      setCloudAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Time-Lapse Replay capture hook (auto-runs after each stroke/history commit)
  const captureTimelapseSnapshot = useCallback(
    (force = false) => {
      if (!force && !timelapseRecordingRef.current) return;
      if (!isLoaded) return;
      if (!timelapseRecorderRef.current.canCapture(force)) return;
      try {
        const flat = renderFlattenedCanvas(true);
        const prevCount = timelapseRecorderRef.current.getCount();
        const nextCount = timelapseRecorderRef.current.captureFromCanvas(flat, force);
        releaseCanvas(flat);
        if ((nextCount !== prevCount || force) && (timelapseOpenRef.current || force)) {
          setTimelapseFrames([...timelapseRecorderRef.current.getFrames()]);
        }
      } catch {
        // Ignore transient canvas capture errors
      }
    },
    [isLoaded, renderFlattenedCanvas]
  );

  useEffect(() => {
    captureTimelapseRef.current = captureTimelapseSnapshot;
  }, [captureTimelapseSnapshot]);

  // Seed initial time-lapse frame once canvas loads
  useEffect(() => {
    if (
      isLoaded &&
      timelapseRecordingRef.current &&
      timelapseRecorderRef.current.getCount() === 0
    ) {
      captureTimelapseSnapshot(true);
    }
  }, [isLoaded, captureTimelapseSnapshot]);

  const handleClearTimelapse = useCallback(() => {
    if (timelapseTimerRef.current !== null) {
      window.clearTimeout(timelapseTimerRef.current);
      timelapseTimerRef.current = null;
    }
    timelapseRecorderRef.current.clear();
    setTimelapseFrames([]);
    showToast('Time-lapse recording cleared');
  }, [showToast]);

  // Interactive Text Tool stamp handler (stamps crisp typography onto a new or active layer)
  const handleStampText = useCallback(
    (cfg: TextStampConfig) => {
      const trimmed = cfg.text.replace(/\r\n/g, '\n');
      if (!trimmed.trim()) {
        setTextToolOpen(false);
        return;
      }

      const { width, height } = canvasSizeRef.current;
      let targetLayerId = activeLayerIdRef.current;
      let createdLayerMeta: LayerMeta | null = null;
      let createdInsertIndex = layersRef.current.length;
      const prevActiveId = activeLayerIdRef.current;
      let beforeImageData: ImageData | null = null;

      if (cfg.createNewLayer) {
        const newId = createId('layer');
        const label = trimmed.trim().split('\n')[0].slice(0, 18);
        createdLayerMeta = {
          id: newId,
          name: `Text · ${label}`,
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          alphaLock: false,
        };
        const activeIdx = layersRef.current.findIndex((l) => l.id === prevActiveId);
        createdInsertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;
        const freshCanvas = createOffscreenCanvas(width, height);
        layerCanvasesRef.current.set(newId, freshCanvas);
        const nextList = [...layersRef.current];
        nextList.splice(createdInsertIndex, 0, createdLayerMeta);
        layersRef.current = nextList;
        setLayers(nextList);
        activeLayerIdRef.current = newId;
        setActiveLayerId(newId);
        targetLayerId = newId;
      } else {
        const existingCanvas = layerCanvasesRef.current.get(targetLayerId);
        if (!existingCanvas) return;
        beforeImageData =
          existingCanvas.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, width, height) ??
          null;
      }

      const targetCanvas = layerCanvasesRef.current.get(targetLayerId);
      const ctx = targetCanvas?.getContext('2d', { willReadFrequently: true });
      if (!targetCanvas || !ctx) {
        return;
      }

      const lines = trimmed.split('\n');
      const lineHeight = cfg.fontSize * 1.2;
      const totalHeight = lines.length * lineHeight;
      const startY = cfg.canvasY - totalHeight / 2 + lineHeight / 2;

      ctx.save();
      ctx.font = `${cfg.italic ? 'italic ' : ''}${cfg.bold ? '700 ' : '500 '}${cfg.fontSize}px ${cfg.fontFamily}`;
      ctx.textAlign = cfg.align;
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;

      const drawLine = (line: string, y: number, mode: 'stroke' | 'fill') => {
        if (cfg.letterSpacing === 0) {
          if (mode === 'stroke') {
            ctx.strokeText(line, cfg.canvasX, y);
          } else {
            ctx.fillText(line, cfg.canvasX, y);
          }
          return;
        }
        const chars = Array.from(line);
        const widths = chars.map((ch) => ctx.measureText(ch).width);
        const totalW =
          widths.reduce((acc, w) => acc + w, 0) + Math.max(0, chars.length - 1) * cfg.letterSpacing;
        let cursorX = cfg.canvasX;
        if (cfg.align === 'center') cursorX -= totalW / 2;
        else if (cfg.align === 'right' || cfg.align === 'end') cursorX -= totalW;

        const prevAlign = ctx.textAlign;
        ctx.textAlign = 'left';
        chars.forEach((ch, idx) => {
          if (mode === 'stroke') {
            ctx.strokeText(ch, cursorX, y);
          } else {
            ctx.fillText(ch, cursorX, y);
          }
          cursorX += widths[idx] + cfg.letterSpacing;
        });
        ctx.textAlign = prevAlign;
      };

      lines.forEach((line, idx) => {
        const y = startY + idx * lineHeight;
        if (cfg.outlineEnabled && cfg.outlineWidth > 0) {
          ctx.strokeStyle = cfg.outlineColor;
          ctx.lineWidth = cfg.outlineWidth * 2;
          drawLine(line, y, 'stroke');
        }
        ctx.fillStyle = cfg.color;
        drawLine(line, y, 'fill');
      });
      ctx.restore();

      if (createdLayerMeta) {
        const imgData = ctx.getImageData(0, 0, width, height);
        pushHistory({
          type: 'layer-add',
          layer: createdLayerMeta,
          index: createdInsertIndex,
          prevActiveId,
          imageData: imgData,
        });
      } else if (beforeImageData) {
        const tilePatch = captureSparseTilePatch(
          targetLayerId,
          { x: 0, y: 0, w: width, h: height },
          beforeImageData,
          ctx,
          width,
          height
        );
        if (tilePatch) {
          pushHistory({ type: 'tile-patch', patch: tilePatch });
        }
      }

      setTextToolOpen(false);
      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast('Text stamped to canvas');
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  // Photoshop-Style Precision Tools (Line, Curve, Rect, Ellipse, Polygon/Star, Gradient) commit handler
  const handleStampPrecisionGeometry = useCallback(
    (payload: PrecisionCommitPayload) => {
      const { geometry, style } = payload;
      const { width, height } = canvasSizeRef.current;
      let targetLayerId = activeLayerIdRef.current;
      let createdLayerMeta: LayerMeta | null = null;
      let createdInsertIndex = layersRef.current.length;
      const prevActiveId = activeLayerIdRef.current;
      let beforeImageData: ImageData | null = null;

      if (style.createNewLayer) {
        const newId = createId('layer');
        createdLayerMeta = {
          id: newId,
          name: `${getPrecisionToolLabel(geometry.kind)} Layer`,
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          alphaLock: false,
        };
        const activeIdx = layersRef.current.findIndex((l) => l.id === prevActiveId);
        createdInsertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;
        const freshCanvas = createOffscreenCanvas(width, height);
        layerCanvasesRef.current.set(newId, freshCanvas);
        const nextList = [...layersRef.current];
        nextList.splice(createdInsertIndex, 0, createdLayerMeta);
        layersRef.current = nextList;
        setLayers(nextList);
        activeLayerIdRef.current = newId;
        setActiveLayerId(newId);
        targetLayerId = newId;
      } else {
        const existingCanvas = layerCanvasesRef.current.get(targetLayerId);
        if (!existingCanvas) return;
        beforeImageData =
          existingCanvas
            .getContext('2d', { willReadFrequently: true })
            ?.getImageData(0, 0, width, height) ?? null;
      }

      const targetCanvas = layerCanvasesRef.current.get(targetLayerId);
      const ctx = targetCanvas?.getContext('2d', { willReadFrequently: true });
      if (!targetCanvas || !ctx) return;

      renderPrecisionGeometry(ctx, geometry, style, width, height);

      if (createdLayerMeta) {
        const imgData = ctx.getImageData(0, 0, width, height);
        pushHistory({
          type: 'layer-add',
          layer: createdLayerMeta,
          index: createdInsertIndex,
          prevActiveId,
          imageData: imgData,
        });
      } else if (beforeImageData) {
        const tilePatch = captureSparseTilePatch(
          targetLayerId,
          { x: 0, y: 0, w: width, h: height },
          beforeImageData,
          ctx,
          width,
          height
        );
        if (tilePatch) {
          pushHistory({ type: 'tile-patch', patch: tilePatch });
        }
      }

      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      showToast(`${getPrecisionToolLabel(geometry.kind)} stamped`);
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  // Interactive Liquify Warp Studio handlers
  const handleOpenLiquify = useCallback(() => {
    const active = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
    if (!active) return;
    if (active.kind === 'adjustment') {
      showToast('Select a paint layer to use Liquify');
      return;
    }
    if (!active.visible) {
      const updated = layersRef.current.map((l) =>
        l.id === active.id ? { ...l, visible: true } : l
      );
      layersRef.current = updated;
      setLayers(updated);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
    }
    closeAllPopovers();
    setLiquifyOpen(true);
  }, [closeAllPopovers, scheduleComposite, showToast]);

  const handleApplyLiquify = useCallback(
    (beforeImageData: ImageData) => {
      const targetLayerId = activeLayerIdRef.current;
      const targetCanvas = layerCanvasesRef.current.get(targetLayerId);
      const ctx = targetCanvas?.getContext('2d', { willReadFrequently: true });
      const { width, height } = canvasSizeRef.current;
      if (ctx) {
        const tilePatch = captureSparseTilePatch(
          targetLayerId,
          { x: 0, y: 0, w: width, h: height },
          beforeImageData,
          ctx,
          width,
          height
        );
        if (tilePatch) {
          pushHistory({ type: 'tile-patch', patch: tilePatch });
        }
      }
      setLiquifyOpen(false);
      setThumbnailVersion((v) => v + 1);
      stackCacheVersionRef.current += 1;
      scheduleComposite();
      scheduleAutosave();
      captureTimelapseRef.current?.(true);
      showToast('Liquify warp applied');
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  // Cloud Sync: Upload current artwork + layers + swatches to Firestore
  const handleSyncCurrentArtwork = useCallback(async () => {
    if (!cloudUser) return;
    const flat = renderFlattenedCanvas(true);
    try {
      await syncArtworkToCloud({
        user: cloudUser,
        artworkId: artworkIdRef.current,
        title: artworkTitleRef.current,
        width: canvasSizeRef.current.width,
        height: canvasSizeRef.current.height,
        bgMode: backgroundRef.current,
        layers: layersRef.current,
        layerCanvases: layerCanvasesRef.current,
        previewCanvas: flat,
        frameCount: animationAssistEnabledRef.current ? layersRef.current.length : 1,
        preferredBrush: activeBrush,
        swatches,
      });
    } finally {
      releaseCanvas(flat);
    }
  }, [activeBrush, cloudUser, renderFlattenedCanvas, swatches]);

  // Cloud Sync: Open a cloud-synced artwork onto the studio stage
  const handleImportCloudArtwork = useCallback(
    async (art: CloudArtworkSummary, cloudLayers: CloudSyncedLayerData[]) => {
      const width = Math.min(4096, Math.max(64, Math.round(art.width || 1920)));
      const height = Math.min(4096, Math.max(64, Math.round(art.height || 1080)));
      const map = new Map<string, HTMLCanvasElement>();
      const metas: LayerMeta[] = [];
      resetSaveCache();

      const sorted = [...cloudLayers].sort((a, b) => a.orderIndex - b.orderIndex);
      if (sorted.length === 0) {
        const fallbackId = createId('layer');
        map.set(fallbackId, createOffscreenCanvas(width, height));
        metas.push({
          id: fallbackId,
          name: 'Layer 1',
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          alphaLock: false,
        });
      } else {
        for (const cl of sorted) {
          const c = createOffscreenCanvas(width, height);
          if (cl.imageDataUrl) {
            try {
              const img = await loadImageElement(cl.imageDataUrl);
              const lctx = c.getContext('2d');
              lctx?.drawImage(img, 0, 0, width, height);
            } catch {
              // Keep blank layer if decode fails
            }
          }
          map.set(cl.id, c);
          metas.push({
            id: cl.id,
            name: cl.name || 'Layer',
            visible: cl.visible,
            opacity: cl.opacity,
            blendMode: cl.blendMode || 'source-over',
            alphaLock: false,
            clipped: false,
          });
        }
      }

      for (const oldC of layerCanvasesRef.current.values()) {
        releaseCanvas(oldC);
      }
      for (const oldMask of groupMaskCanvasesRef.current.values()) {
        releaseCanvas(oldMask);
      }
      for (const rec of nonDestructiveTransformsRef.current.values()) {
        releaseCanvas(rec.pristineCanvas);
      }
      nonDestructiveTransformsRef.current.clear();

      setActiveArtworkId(art.id);
      artworkIdRef.current = art.id;
      setArtworkId(art.id);
      setArtworkTitle(art.title || 'Cloud Artwork');
      layerCanvasesRef.current = map;
      groupMaskCanvasesRef.current = new Map();
      layerGroupsRef.current = [];
      ensureDocumentBuffers(width, height);
      clearHistoryStacks();
      canvasSizeRef.current = { width, height };
      layersRef.current = metas;
      const validActive = metas[metas.length - 1].id;
      activeLayerIdRef.current = validActive;
      backgroundRef.current = art.bgMode;
      mirrorViewRef.current = false;
      pageAssistEnabledRef.current = false;
      animationAssistEnabledRef.current = false;

      setCanvasSize({ width, height });
      setBackground(art.bgMode);
      setMirrorView(false);
      setPageAssistEnabled(false);
      setAnimationAssistEnabled(false);
      setLayers(metas);
      setLayerGroups([]);
      setEditingGroupMaskId(null);
      setEditingAdjustmentLayerId(null);
      setActiveLayerId(validActive);
      setSoloLayerState(null);
      setSelectionRegion(null);
      setSelectionToolActive(false);
      setTransformState(null);
      setReference(null);
      syncHistoryMeta();
      if (timelapseTimerRef.current !== null) {
        window.clearTimeout(timelapseTimerRef.current);
        timelapseTimerRef.current = null;
      }
      timelapseRecorderRef.current.clear();
      setTimelapseFrames([]);
      setThumbnailVersion((v) => v + 1);
      fitCanvasToViewport(width, height);
      scheduleComposite();
      scheduleAutosave();
      window.requestAnimationFrame(() => captureTimelapseRef.current?.(true));
    },
    [
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      resetSaveCache,
      scheduleAutosave,
      scheduleComposite,
      syncHistoryMeta,
    ]
  );

  const handleApplySyncedSwatches = useCallback((nextSwatches: string[]) => {
    if (nextSwatches.length > 0) {
      setSwatches(nextSwatches);
    }
  }, []);

  // Phase 3: Layered PSD Export, Resolution-Independent SVG Export & Open Project Package Export
  const handleExportPsd = useCallback(
    async (filename: string, includeBg: boolean) => {
      try {
        const { width, height } = canvasSizeRef.current;
        const flattened = renderFlattenedCanvas(includeBg);
        const psdLayers: PsdExportLayerInput[] = [];
        for (const layer of layersRef.current) {
          if (layer.kind === 'adjustment') continue;
          const c = layerCanvasesRef.current.get(layer.id);
          if (!c) continue;
          psdLayers.push({ meta: layer, canvas: c });
        }
        const { encodePsdDocument } = await import('./utils/psdCodec');
        const blob = encodePsdDocument({
          width,
          height,
          layers: psdLayers,
          flattenedCanvas: flattened,
          includeBackgroundAlpha: !includeBg || backgroundRef.current === 'transparent',
        });
        releaseCanvas(flattened);
        const clean = (filename.trim() || artworkTitleRef.current || 'atelier-artwork').replace(
          /\.psd$/i,
          ''
        );
        downloadBlobFile(blob, `${clean}.psd`);
        showToast(`Exported Layered PSD (${psdLayers.length} layers)`);
      } catch {
        showToast('Failed to export PSD');
      }
    },
    [renderFlattenedCanvas, showToast]
  );

  const handleExportSvg = useCallback(
    (filename?: string, includeBg = false, singleLayerId?: string) => {
      const { width, height } = canvasSizeRef.current;
      const targetLayers = singleLayerId
        ? layersRef.current.filter((l) => l.id === singleLayerId)
        : layersRef.current;
      const hasStrokes = targetLayers.some(
        (l) => l.kind === 'vector' && (l.vectorStrokes?.length ?? 0) > 0
      );
      if (!hasStrokes) {
        showToast('Draw on a Vector Ink layer first to export SVG');
        return;
      }
      const svgText = exportVectorLayersToSvg(
        targetLayers,
        width,
        height,
        includeBg ? backgroundRef.current : undefined
      );
      const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const baseName =
        filename?.trim() ||
        (singleLayerId
          ? targetLayers[0]?.name || 'vector-ink'
          : artworkTitleRef.current || 'atelier-vector');
      const clean = baseName.replace(/\.svg$/i, '');
      downloadBlobFile(blob, `${clean}.svg`);
      showToast('Exported Vector SVG');
    },
    [showToast]
  );

  const handleExportOpenPackage = useCallback(
    async (filename: string) => {
      try {
        const thumb = buildArtworkThumbnail();
        const pkgInput: ProjectPackageExportInput = {
          id: artworkIdRef.current,
          title: artworkTitleRef.current,
          width: canvasSizeRef.current.width,
          height: canvasSizeRef.current.height,
          background: backgroundRef.current,
          paperTexture: paperTextureRef.current,
          paperTextureStrength: paperTextureStrengthRef.current,
          activeLayerId: activeLayerIdRef.current,
          layers: layersRef.current,
          layerCanvases: layerCanvasesRef.current,
          layerGroups: layerGroupsRef.current,
          groupMaskCanvases: groupMaskCanvasesRef.current,
          thumbnailDataUrl: thumb,
        };
        const blob = await exportOpenProjectPackageZip(pkgInput);
        const clean = (filename.trim() || artworkTitleRef.current || 'atelier-project').replace(
          /(\.atelier)?\.zip$/i,
          ''
        );
        downloadBlobFile(blob, `${clean}.atelier.zip`);
        showToast('Saved Open Project Package (.atelier.zip)');
      } catch {
        showToast('Failed to export Open Project Package');
      }
    },
    [buildArtworkThumbnail, showToast]
  );

  const handleUpscaleCanvas2x = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    if (Math.max(width, height) > 2200) {
      showToast('Canvas is already ultra high-res');
      return;
    }
    const nextW = width * 2;
    const nextH = height * 2;
    const upgradedMap = new Map<string, HTMLCanvasElement>();
    const upgradedLayers: LayerMeta[] = [];

    for (const layer of layersRef.current) {
      if (layer.kind === 'adjustment') {
        upgradedMap.set(layer.id, createOffscreenCanvas(1, 1));
        upgradedLayers.push(layer);
        continue;
      }
      const newC = createOffscreenCanvas(nextW, nextH);
      if (layer.kind === 'vector') {
        const scaledStrokes = rescaleVectorStrokeCoordinates(layer.vectorStrokes ?? [], 2, 2);
        renderVectorLayerToCanvas(scaledStrokes, newC);
        upgradedMap.set(layer.id, newC);
        upgradedLayers.push({ ...layer, vectorStrokes: scaledStrokes });
      } else {
        const oldC = layerCanvasesRef.current.get(layer.id);
        const nctx = newC.getContext('2d');
        if (nctx && oldC) {
          nctx.imageSmoothingEnabled = true;
          nctx.imageSmoothingQuality = 'high';
          nctx.drawImage(oldC, 0, 0, nextW, nextH);
        }
        upgradedMap.set(layer.id, newC);
        upgradedLayers.push(layer);
      }
    }

    for (const oldC of layerCanvasesRef.current.values()) {
      releaseCanvas(oldC);
    }
    layerCanvasesRef.current = upgradedMap;
    layersRef.current = upgradedLayers;
    ensureDocumentBuffers(nextW, nextH);
    clearHistoryStacks();
    resetSaveCache();
    canvasSizeRef.current = { width: nextW, height: nextH };

    setLayers(upgradedLayers);
    setCanvasSize({ width: nextW, height: nextH });
    syncHistoryMeta();
    setThumbnailVersion((v) => v + 1);
    fitCanvasToViewport(nextW, nextH);
    scheduleComposite();
    scheduleAutosave();
    showToast(`Upgraded to HD (${nextW}×${nextH})`);
  }, [
    clearHistoryStacks,
    ensureDocumentBuffers,
    fitCanvasToViewport,
    resetSaveCache,
    scheduleAutosave,
    scheduleComposite,
    showToast,
    syncHistoryMeta,
  ]);

  const handleCreateNewCanvas = useCallback(
    (preset: CanvasPreset) => {
      const { width, height } = preset;
      const newId = createId('layer');
      const freshMap = new Map<string, HTMLCanvasElement>();
      freshMap.set(newId, createOffscreenCanvas(width, height));

      for (const oldC of layerCanvasesRef.current.values()) {
        releaseCanvas(oldC);
      }
      for (const oldMask of groupMaskCanvasesRef.current.values()) {
        releaseCanvas(oldMask);
      }
      groupMaskCanvasesRef.current.clear();
      for (const rec of nonDestructiveTransformsRef.current.values()) {
        releaseCanvas(rec.pristineCanvas);
      }
      nonDestructiveTransformsRef.current.clear();
      layerCanvasesRef.current = freshMap;
      layerGroupsRef.current = [];
      ensureDocumentBuffers(width, height);
      clearHistoryStacks();
      resetSaveCache();

      const freshLayer: LayerMeta = {
        id: newId,
        name: 'Layer 1',
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        alphaLock: false,
      };

      canvasSizeRef.current = { width, height };
      layersRef.current = [freshLayer];
      activeLayerIdRef.current = newId;
      mirrorViewRef.current = false;
      pageAssistEnabledRef.current = false;
      pageAssistBgPinnedRef.current = false;
      pageAssistFgPinnedRef.current = false;
      pageAssistOnionSkinRef.current = false;
      pageAssistSavedVisRef.current.clear();

      setCanvasSize({ width, height });
      setLayers([freshLayer]);
      setLayerGroups([]);
      setEditingGroupMaskId(null);
      setEditingAdjustmentLayerId(null);
      setActiveLayerId(newId);
      setSoloLayerState(null);
      setMirrorView(false);
      setPageAssistEnabled(false);
      setPageAssistBgPinned(false);
      setPageAssistFgPinned(false);
      setPageAssistOnionSkin(false);
      setTransformState(null);
      setRuler((prev) => ({
        ...prev,
        x1: Math.round(width * 0.2),
        y1: Math.round(height * 0.5),
        x2: Math.round(width * 0.8),
        y2: Math.round(height * 0.5),
      }));
      syncHistoryMeta();
      setThumbnailVersion((v) => v + 1);
      fitCanvasToViewport(width, height);
      scheduleComposite();
      scheduleAutosave();
      showToast(`New ${preset.label}`);
    },
    [
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      resetSaveCache,
      scheduleAutosave,
      scheduleComposite,
      showToast,
      syncHistoryMeta,
    ]
  );

  const applyReferenceDataUrl = useCallback(
    (
      dataUrl: string,
      name: string,
      initialMode: ReferenceMode = 'compare',
      options?: {
        placement?: ReferenceTracePlacement;
        grayscale?: boolean;
        flipX?: boolean;
        toastMessage?: string;
      }
    ) => {
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const { width, height } = canvasSizeRef.current;
        const nw = Math.max(1, img.naturalWidth);
        const nh = Math.max(1, img.naturalHeight);
        const fitScale = Math.min((width * 0.88) / nw, (height * 0.88) / nh);
        const nextRef: ReferenceImageState = {
          id: createId('ref'),
          name: name || 'Reference Photo',
          dataUrl,
          naturalWidth: nw,
          naturalHeight: nh,
          visible: true,
          mode: initialMode,
          placement: options?.placement ?? 'under',
          opacity: 0.45,
          x: width * 0.5,
          y: height * 0.5,
          scale: fitScale,
          rotation: 0,
          flipX: options?.flipX ?? false,
          grayscale: options?.grayscale ?? false,
          locked: false,
          editingOnCanvas: false,
        };
        referenceImgElRef.current = img;
        setReference(nextRef);
        scheduleAutosave();
        showToast(
          options?.toastMessage ??
            (initialMode === 'trace'
              ? 'Pose placed for tracing'
              : 'Pose opened in Reference Window')
        );
      };
      img.src = dataUrl;
    },
    [scheduleAutosave, showToast]
  );

  // Reference Picture handlers (Upload, Online Pose, Fit, Update, Stamp to Paint Layer, Remove)
  const handleUploadReferenceFile = useCallback(
    (file: File, initialMode: ReferenceMode = 'compare') => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        applyReferenceDataUrl(dataUrl, file.name || 'Reference Photo', initialMode, {
          toastMessage:
            initialMode === 'trace'
              ? 'Reference placed for tracing'
              : 'Reference opened in Compare Window',
        });
      };
      reader.readAsDataURL(file);
    },
    [applyReferenceDataUrl]
  );

  const addPoseLayerUnderCurrent = useCallback(
    (
      dataUrl: string,
      name: string,
      options?: {
        grayscale?: boolean;
        flipX?: boolean;
        opacity?: number;
        toastMessage?: string;
      }
    ) => {
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const { width, height } = canvasSizeRef.current;
        const maxRaster = getMaxRasterLayers(width, height);
        if (
          countRasterLayers(layersRef.current) >= maxRaster ||
          layersRef.current.length >= MAX_TOTAL_LAYERS
        ) {
          showToast(`Max ${maxRaster} paint layers reached`);
          return;
        }

        const nw = Math.max(1, img.naturalWidth);
        const nh = Math.max(1, img.naturalHeight);
        const fitScale = Math.min((width * 0.88) / nw, (height * 0.88) / nh);
        const rw = nw * fitScale;
        const rh = nh * fitScale;

        const newId = createId('layer');
        const c = createOffscreenCanvas(width, height);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        ctx.save();
        if (options?.grayscale) ctx.filter = 'grayscale(100%)';
        ctx.translate(width * 0.5, height * 0.5);
        ctx.scale(options?.flipX ? -1 : 1, 1);
        ctx.drawImage(img, -rw / 2, -rh / 2, rw, rh);
        ctx.restore();

        const imgData = ctx.getImageData(0, 0, width, height);
        const prevActive = activeLayerIdRef.current;
        const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
        const activeLayer = activeIdx >= 0 ? layersRef.current[activeIdx] : null;
        let insertIndex = activeIdx >= 0 ? activeIdx : 0;
        while (insertIndex > 0 && layersRef.current[insertIndex]?.clipped) {
          insertIndex--;
        }

        const cleanName = (name || 'Pose').trim().slice(0, 18);
        const newLayer: LayerMeta = {
          id: newId,
          name: `Pose: ${cleanName}`,
          visible: true,
          opacity: clamp(options?.opacity ?? 0.55, 0.1, 1),
          blendMode: 'source-over',
          alphaLock: false,
          groupId: activeLayer?.groupId ?? null,
        };

        layerCanvasesRef.current.set(newId, c);
        const nextLayers = [...layersRef.current];
        nextLayers.splice(insertIndex, 0, newLayer);
        layersRef.current = nextLayers;
        setLayers(nextLayers);
        if (!prevActive || activeIdx < 0) {
          activeLayerIdRef.current = newId;
          setActiveLayerId(newId);
        }

        pushHistory({
          type: 'layer-add',
          layer: newLayer,
          index: insertIndex,
          prevActiveId: prevActive || newId,
          keepPrevActive: Boolean(prevActive && activeIdx >= 0),
          imageData: imgData,
        });
        stackCacheVersionRef.current += 1;
        setThumbnailVersion((v) => v + 1);
        scheduleComposite();
        scheduleAutosave();
        const returnLayerId = prevActive && activeIdx >= 0 ? prevActive : null;
        startTransformForLayer(newId, returnLayerId);
        showToast(
          options?.toastMessage ?? 'Drag or pinch to move & resize pose, then tap Apply'
        );
      };
      img.src = dataUrl;
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast, startTransformForLayer]
  );

  const handleApplyOnlinePose = useCallback(
    (payload: {
      dataUrl: string;
      name: string;
      width: number;
      height: number;
      mode: ReferenceMode;
      placement: ReferenceTracePlacement;
      grayscale: boolean;
      flipX: boolean;
      poseQueue?: OnlinePoseItem[];
      selectedIndex?: number;
      startTimerSeconds?: number;
    }) => {
      if (payload.mode === 'trace') {
        addPoseLayerUnderCurrent(payload.dataUrl, payload.name, {
          grayscale: payload.grayscale,
          flipX: payload.flipX,
        });
      } else {
        applyReferenceDataUrl(payload.dataUrl, payload.name, payload.mode, {
          placement: payload.placement,
          grayscale: payload.grayscale,
          flipX: payload.flipX,
        });
      }
      if (
        payload.startTimerSeconds &&
        payload.startTimerSeconds > 0 &&
        payload.poseQueue &&
        payload.poseQueue.length > 0
      ) {
        setPoseSession({
          queue: payload.poseQueue,
          index: payload.selectedIndex ?? 0,
          mode: payload.mode,
          placement: payload.placement,
          grayscale: payload.grayscale,
          flipX: payload.flipX,
          totalSeconds: payload.startTimerSeconds,
          remainingSeconds: payload.startTimerSeconds,
          paused: false,
          loadingNext: false,
        });
      } else {
        setPoseSession(null);
      }
    },
    [addPoseLayerUnderCurrent, applyReferenceDataUrl]
  );

  const handleNextSessionPose = useCallback(async () => {
    const sess = poseSession;
    if (!sess || sess.queue.length === 0 || sess.loadingNext) return;
    const nextIndex = (sess.index + 1) % sess.queue.length;
    const nextPose = sess.queue[nextIndex];
    if (!nextPose) return;

    setPoseSession((prev) => (prev ? { ...prev, loadingNext: true } : null));
    try {
      const loaded = await loadPoseImageAsDataUrl(nextPose.imageUrl, nextPose.thumbUrl);
      if (sess.mode === 'trace') {
        addPoseLayerUnderCurrent(loaded.dataUrl, nextPose.title, {
          grayscale: sess.grayscale,
          flipX: sess.flipX,
          toastMessage: `Next pose layer · ${nextPose.title.slice(0, 24)}`,
        });
      } else {
        applyReferenceDataUrl(loaded.dataUrl, nextPose.title, sess.mode, {
          placement: sess.placement,
          grayscale: sess.grayscale,
          flipX: sess.flipX,
          toastMessage: `Next pose · ${nextPose.title.slice(0, 28)}`,
        });
      }
      setPoseSession((prev) =>
        prev
          ? {
              ...prev,
              index: nextIndex,
              remainingSeconds: prev.totalSeconds,
              loadingNext: false,
            }
          : null
      );
    } catch {
      setPoseSession((prev) =>
        prev
          ? {
              ...prev,
              index: nextIndex,
              remainingSeconds: prev.totalSeconds,
              loadingNext: false,
            }
          : null
      );
      showToast('Skipped unavailable pose');
    }
  }, [addPoseLayerUnderCurrent, applyReferenceDataUrl, poseSession, showToast]);

  useEffect(() => {
    if (!poseSession || poseSession.paused || poseSession.loadingNext) return;
    const id = window.setInterval(() => {
      setPoseSession((prev) => {
        if (!prev || prev.paused || prev.loadingNext) return prev;
        if (prev.remainingSeconds <= 1) {
          return { ...prev, remainingSeconds: 0 };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [poseSession?.paused, poseSession?.loadingNext, poseSession?.totalSeconds]);

  useEffect(() => {
    if (poseSession && poseSession.remainingSeconds === 0 && !poseSession.loadingNext) {
      void handleNextSessionPose();
    }
  }, [poseSession?.remainingSeconds, poseSession?.loadingNext, handleNextSessionPose]);

  const handleUpdateReference = useCallback(
    (partial: Partial<ReferenceImageState>) => {
      setReference((prev) => {
        if (!prev) return null;
        return { ...prev, ...partial };
      });
      scheduleAutosave();
    },
    [scheduleAutosave]
  );

  const handleFitReferenceToCanvas = useCallback(() => {
    setReference((prev) => {
      if (!prev) return null;
      const { width, height } = canvasSizeRef.current;
      const fitScale = Math.min(
        (width * 0.92) / Math.max(1, prev.naturalWidth),
        (height * 0.92) / Math.max(1, prev.naturalHeight)
      );
      return {
        ...prev,
        x: width * 0.5,
        y: height * 0.5,
        scale: fitScale,
        rotation: 0,
      };
    });
    scheduleAutosave();
    showToast('Reference fit to canvas');
  }, [scheduleAutosave, showToast]);

  const handleStampReferenceToLayer = useCallback(() => {
    const refState = referenceRef.current;
    const refImg = referenceImgElRef.current;
    if (!refState || !refImg) return;
    const { width, height } = canvasSizeRef.current;
    const maxRaster = getMaxRasterLayers(width, height);
    if (
      countRasterLayers(layersRef.current) >= maxRaster ||
      layersRef.current.length >= MAX_TOTAL_LAYERS
    ) {
      showToast(`Max ${maxRaster} paint layers reached`);
      return;
    }
    const newId = createId('layer');
    const c = createOffscreenCanvas(width, height);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.save();
    ctx.globalAlpha = clamp(refState.opacity, 0.05, 1);
    if (refState.grayscale) ctx.filter = 'grayscale(100%)';
    ctx.translate(refState.x, refState.y);
    ctx.rotate((refState.rotation * Math.PI) / 180);
    ctx.scale(refState.flipX ? -1 : 1, 1);
    const rw = refState.naturalWidth * refState.scale;
    const rh = refState.naturalHeight * refState.scale;
    ctx.drawImage(refImg, -rw / 2, -rh / 2, rw, rh);
    ctx.restore();

    const imgData = ctx.getImageData(0, 0, width, height);
    const newLayer: LayerMeta = {
      id: newId,
      name: `Ref: ${refState.name.slice(0, 14)}`,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      alphaLock: false,
    };

    const prevActive = activeLayerIdRef.current;
    const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
    const activeLayer = activeIdx >= 0 ? layersRef.current[activeIdx] : null;
    let insertIndex = refState.placement === 'under'
      ? Math.max(0, activeIdx)
      : layersRef.current.length;
    if (refState.placement === 'under') {
      while (insertIndex > 0 && layersRef.current[insertIndex]?.clipped) {
        insertIndex--;
      }
      newLayer.groupId = activeLayer?.groupId ?? null;
    }

    layerCanvasesRef.current.set(newId, c);
    const nextLayers = [...layersRef.current];
    nextLayers.splice(insertIndex, 0, newLayer);
    layersRef.current = nextLayers;
    setLayers(nextLayers);
    const keepPrev = refState.placement === 'under' && Boolean(prevActive && activeIdx >= 0);
    if (!keepPrev) {
      setActiveLayerId(newId);
    }

    pushHistory({
      type: 'layer-add',
      layer: newLayer,
      index: insertIndex,
      prevActiveId: prevActive || newId,
      keepPrevActive: keepPrev,
      imageData: imgData,
    });
    setReference((prev) => (prev ? { ...prev, visible: false, editingOnCanvas: false } : null));
    stackCacheVersionRef.current += 1;
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    showToast(
      keepPrev ? 'Reference imported below current layer' : 'Reference imported as paint layer'
    );
  }, [pushHistory, scheduleAutosave, scheduleComposite, showToast]);

  const handleRemoveReference = useCallback(() => {
    referenceImgElRef.current = null;
    setReference(null);
    setPoseSession(null);
    scheduleAutosave();
    showToast('Reference removed');
  }, [scheduleAutosave, showToast]);

  const handleResetRulerCenter = useCallback(() => {
    const { width, height } = canvasSizeRef.current;
    setRuler((prev) => ({
      ...prev,
      x1: Math.round(width * 0.2),
      y1: Math.round(height * 0.5),
      x2: Math.round(width * 0.8),
      y2: Math.round(height * 0.5),
    }));
    showToast('Ruler centered');
  }, [showToast]);

  const togglePanelsHidden = useCallback(() => {
    setPanelsHidden((prev) => {
      const next = !prev;
      if (next) closeAllPopovers();
      return next;
    });
  }, [closeAllPopovers]);

  // Procreate Selection Tool handlers
  const handleToggleSelectionTool = useCallback(() => {
    if (!artistModeProfileRef.current.canUseSelection) return;
    if (transformStateRef.current) {
      handleCancelTransform();
    }
    setSelectionToolActive((prev) => {
      const next = !prev;
      if (next) closeAllPopovers();
      return next;
    });
  }, [closeAllPopovers, handleCancelTransform]);

  const handleInvertSelection = useCallback(() => {
    setSelectionRegion((prev) => (prev ? { ...prev, inverted: !prev.inverted } : null));
    showToast('Selection inverted');
  }, [showToast]);

  const handleDeselect = useCallback(() => {
    setSelectionRegion(null);
    setSelectionToolActive(false);
    showToast('Selection cleared');
  }, [showToast]);

  const handleFillSelection = useCallback(() => {
    const sel = selectionRegionRef.current;
    const activeLayer = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
    if (!sel || !activeLayer || !activeLayer.visible) return;
    const canvas = layerCanvasesRef.current.get(activeLayer.id);
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    const { width, height } = canvasSizeRef.current;
    const before = ctx.getImageData(0, 0, width, height);
    ctx.save();
    applySelectionClip(ctx, sel, width, height);
    ctx.globalCompositeOperation = activeLayer.alphaLock ? 'source-atop' : 'source-over';
    ctx.fillStyle = colorRef.current;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    const after = ctx.getImageData(0, 0, width, height);
    pushHistory({
      type: 'patch',
      layerId: activeLayer.id,
      rect: { x: 0, y: 0, w: width, h: height },
      before,
      after,
    });
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    showToast('Filled selection');
  }, [pushHistory, scheduleAutosave, scheduleComposite, showToast]);

  const handleClearSelectionPixels = useCallback(() => {
    const sel = selectionRegionRef.current;
    const activeLayer = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
    if (!sel || !activeLayer) return;
    const canvas = layerCanvasesRef.current.get(activeLayer.id);
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    const { width, height } = canvasSizeRef.current;
    const before = ctx.getImageData(0, 0, width, height);
    ctx.save();
    applySelectionClip(ctx, sel, width, height);
    ctx.clearRect(0, 0, width, height);
    ctx.restore();

    const after = ctx.getImageData(0, 0, width, height);
    pushHistory({
      type: 'patch',
      layerId: activeLayer.id,
      rect: { x: 0, y: 0, w: width, h: height },
      before,
      after,
    });
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
    showToast('Erased inside selection');
  }, [pushHistory, scheduleAutosave, scheduleComposite, showToast]);

  // Procreate Clipboard: Copy, Copy Canvas, Cut, Paste, Cut & Paste, Duplicate
  const captureToClipboard = useCallback(
    (source: 'layer' | 'canvas'): HTMLCanvasElement | null => {
      const { width, height } = canvasSizeRef.current;
      const clip = createOffscreenCanvas(width, height);
      const cctx = clip.getContext('2d');
      if (!cctx) {
        releaseCanvas(clip);
        return null;
      }

      const sel = selectionRegionRef.current;
      cctx.save();
      if (sel) {
        applySelectionClip(cctx, sel, width, height);
      }

      if (source === 'canvas') {
        const flat = renderFlattenedCanvas(true);
        cctx.drawImage(flat, 0, 0);
        releaseCanvas(flat);
      } else {
        const activeCanvas = layerCanvasesRef.current.get(activeLayerIdRef.current);
        if (activeCanvas) {
          cctx.drawImage(activeCanvas, 0, 0);
        }
      }
      cctx.restore();

      if (clipboardCanvasRef.current && clipboardCanvasRef.current !== clip) {
        releaseCanvas(clipboardCanvasRef.current);
      }
      clipboardCanvasRef.current = clip;
      setHasClipboard(true);
      return clip;
    },
    [renderFlattenedCanvas]
  );

  const pasteCanvasAsNewLayer = useCallback(
    (sourceCanvas: HTMLCanvasElement, layerLabel: string): string | null => {
      const { width, height } = canvasSizeRef.current;
      const maxRaster = getMaxRasterLayers(width, height);
      if (
        countRasterLayers(layersRef.current) >= maxRaster ||
        layersRef.current.length >= MAX_TOTAL_LAYERS
      ) {
        showToast(`Max ${maxRaster} paint layers reached`);
        return null;
      }
      const newId = createId('layer');
      const fresh = createOffscreenCanvas(width, height);
      const fctx = fresh.getContext('2d', { willReadFrequently: true });
      if (!fctx) return null;
      fctx.drawImage(sourceCanvas, 0, 0, width, height);
      const imgData = fctx.getImageData(0, 0, width, height);

      const prevActive = activeLayerIdRef.current;
      const activeIdx = layersRef.current.findIndex((l) => l.id === prevActive);
      const insertIndex = activeIdx >= 0 ? activeIdx + 1 : layersRef.current.length;
      const newLayer: LayerMeta = {
        id: newId,
        name: layerLabel,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        alphaLock: false,
      };

      layerCanvasesRef.current.set(newId, fresh);
      const nextLayers = [...layersRef.current];
      nextLayers.splice(insertIndex, 0, newLayer);
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      activeLayerIdRef.current = newId;
      setActiveLayerId(newId);

      pushHistory({
        type: 'layer-add',
        layer: newLayer,
        index: insertIndex,
        prevActiveId: prevActive,
        imageData: imgData,
      });
      setThumbnailVersion((v) => v + 1);
      scheduleComposite();
      scheduleAutosave();
      return newId;
    },
    [pushHistory, scheduleAutosave, scheduleComposite, showToast]
  );

  const handleCopy = useCallback(() => {
    if (captureToClipboard('layer')) {
      showToast(selectionRegionRef.current ? 'Copied selection' : 'Copied layer');
    }
  }, [captureToClipboard, showToast]);

  const handleCopyCanvas = useCallback(() => {
    if (captureToClipboard('canvas')) {
      showToast('Copied flattened canvas');
    }
  }, [captureToClipboard, showToast]);

  const handleCut = useCallback(() => {
    if (!captureToClipboard('layer')) return;
    if (selectionRegionRef.current) {
      handleClearSelectionPixels();
      showToast('Cut selection');
    } else {
      handleClearLayer(activeLayerIdRef.current);
      showToast('Cut layer');
    }
  }, [captureToClipboard, handleClearLayer, handleClearSelectionPixels, showToast]);

  const handlePaste = useCallback(() => {
    const clip = clipboardCanvasRef.current;
    if (!clip) {
      showToast('Clipboard is empty');
      return;
    }
    pasteCanvasAsNewLayer(clip, 'Pasted Layer');
    showToast('Pasted to new layer');
  }, [pasteCanvasAsNewLayer, showToast]);

  const handleCutAndPaste = useCallback(() => {
    const clip = captureToClipboard('layer');
    if (!clip) return;
    if (selectionRegionRef.current) {
      handleClearSelectionPixels();
      setSelectionRegion(null);
      setSelectionToolActive(false);
    } else {
      handleClearLayer(activeLayerIdRef.current);
    }
    pasteCanvasAsNewLayer(clip, 'Cut & Pasted');
    showToast('Cut & Pasted to new layer');
  }, [
    captureToClipboard,
    handleClearLayer,
    handleClearSelectionPixels,
    pasteCanvasAsNewLayer,
    showToast,
  ]);

  const handleCopyPasteSelection = useCallback(() => {
    const clip = captureToClipboard('layer');
    if (!clip) return;
    pasteCanvasAsNewLayer(clip, 'Selection Copy');
    setSelectionToolActive(false);
    setSelectionRegion(null);
    showToast('Copied selection to new layer');
  }, [captureToClipboard, pasteCanvasAsNewLayer, showToast]);

  const handleDuplicateSelectionOrLayer = useCallback(() => {
    if (selectionRegionRef.current) {
      handleCopyPasteSelection();
    } else {
      handleDuplicateLayer(activeLayerIdRef.current);
    }
  }, [handleCopyPasteSelection, handleDuplicateLayer]);

  const handleTransformSelection = useCallback(
    (initialMode: TransformSubMode) => {
      const sel = selectionRegionRef.current;
      const sourceLayerId = activeLayerIdRef.current;
      const sourceLayer = layersRef.current.find((l) => l.id === sourceLayerId);
      if (!sel || !sourceLayer) return;
      if (!sourceLayer.visible) {
        showToast('Active layer is hidden');
        return;
      }

      const { width, height } = canvasSizeRef.current;
      const maxRaster = getMaxRasterLayers(width, height);
      if (
        countRasterLayers(layersRef.current) >= maxRaster ||
        layersRef.current.length >= MAX_TOTAL_LAYERS
      ) {
        showToast(`Max ${maxRaster} paint layers reached`);
        return;
      }

      const srcCanvas = layerCanvasesRef.current.get(sourceLayerId);
      if (!srcCanvas) return;

      const extracted = createOffscreenCanvas(width, height);
      const ectx = extracted.getContext('2d');
      if (!ectx) {
        releaseCanvas(extracted);
        return;
      }
      ectx.save();
      applySelectionClip(ectx, sel, width, height);
      ectx.drawImage(srcCanvas, 0, 0);
      ectx.restore();

      if (findLayerContentBounds(extracted).isEmpty) {
        releaseCanvas(extracted);
        showToast('Nothing painted inside selection');
        return;
      }

      // Lift pixels out of source layer cleanly (undoable)
      handleClearSelectionPixels();
      setSelectionRegion(null);
      setSelectionToolActive(false);

      const newLayerId = pasteCanvasAsNewLayer(extracted, 'Selection Transform');
      releaseCanvas(extracted);
      if (newLayerId) {
        startTransformForLayer(newLayerId, sourceLayerId, initialMode);
      }
    },
    [
      handleClearSelectionPixels,
      pasteCanvasAsNewLayer,
      showToast,
      startTransformForLayer,
    ]
  );

  const handleInsertPhotoLayer = useCallback(
    (file: File) => {
      const { width, height } = canvasSizeRef.current;
      const maxRaster = getMaxRasterLayers(width, height);
      if (
        countRasterLayers(layersRef.current) >= maxRaster ||
        layersRef.current.length >= MAX_TOTAL_LAYERS
      ) {
        showToast(`Max ${maxRaster} paint layers reached`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const img = new Image();
        img.onload = () => {
          const { width, height } = canvasSizeRef.current;
          const photoCanvas = createOffscreenCanvas(width, height);
          const pctx = photoCanvas.getContext('2d');
          if (!pctx) return;
          const fitScale = Math.min(
            (width * 0.9) / Math.max(1, img.naturalWidth),
            (height * 0.9) / Math.max(1, img.naturalHeight)
          );
          const dw = img.naturalWidth * fitScale;
          const dh = img.naturalHeight * fitScale;
          pctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
          pasteCanvasAsNewLayer(photoCanvas, file.name.replace(/\.[^.]+$/, '').slice(0, 18) || 'Inserted Photo');
          releaseCanvas(photoCanvas);
          showToast('Photo inserted as new layer');
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    },
    [pasteCanvasAsNewLayer, showToast]
  );

  const handleQuickExportPng = useCallback(async () => {
    const flat = renderFlattenedCanvas(true);
    const fileName = `${(artworkTitleRef.current || 'artwork').toLowerCase().replace(/\s+/g, '-')}.png`;
    const dataUrl = flat.toDataURL('image/png');
    if (isCapacitorNative()) {
      const res = await exportNativePng(dataUrl, fileName, false);
      if (res?.ok) {
        showToast(res.shared ? 'Ready to save/share PNG' : 'Saved PNG to Documents/AtelierTouch');
      }
      return;
    }
    const link = document.createElement('a');
    link.download = fileName;
    link.href = dataUrl;
    link.click();
    showToast('Exported PNG');
  }, [renderFlattenedCanvas, showToast]);

  const handleQuickExportTransparentPng = useCallback(async () => {
    const flat = renderFlattenedCanvas(false);
    const fileName = `${(artworkTitleRef.current || 'artwork').toLowerCase().replace(/\s+/g, '-')}-transparent.png`;
    const dataUrl = flat.toDataURL('image/png');
    if (isCapacitorNative()) {
      const res = await exportNativePng(dataUrl, fileName, false);
      if (res?.ok) {
        showToast(
          res.shared ? 'Ready to save/share Transparent PNG' : 'Saved Transparent PNG to Documents/AtelierTouch'
        );
      }
      return;
    }
    const link = document.createElement('a');
    link.download = fileName;
    link.href = dataUrl;
    link.click();
    showToast('Exported Transparent PNG');
  }, [renderFlattenedCanvas, showToast]);

  const handleQuickExportJpg = useCallback(async () => {
    const flat = renderFlattenedCanvas(true);
    const out = document.createElement('canvas');
    out.width = flat.width;
    out.height = flat.height;
    const octx = out.getContext('2d');
    if (octx) {
      // White backing ensures transparent layers do not render black in JPG
      octx.fillStyle = '#FFFFFF';
      octx.fillRect(0, 0, out.width, out.height);
      octx.drawImage(flat, 0, 0);
    }
    const fileName = `${(artworkTitleRef.current || 'artwork').toLowerCase().replace(/\s+/g, '-')}.jpg`;
    const dataUrl = out.toDataURL('image/jpeg', 0.92);
    if (isCapacitorNative()) {
      const res = await exportNativePng(dataUrl, fileName, false);
      if (res?.ok) {
        showToast(res.shared ? 'Ready to save/share JPG' : 'Saved JPG to Documents/AtelierTouch');
      }
      return;
    }
    const link = document.createElement('a');
    link.download = fileName;
    link.href = dataUrl;
    link.click();
    showToast('Exported JPG');
  }, [renderFlattenedCanvas, showToast]);

  const handleShareArtworkImmediately = useCallback(async () => {
    setTopMenuOpen(false);
    const flat = renderFlattenedCanvas(true);
    const title = artworkTitleRef.current || 'Atelier Touch Artwork';
    const fileName = `${title.toLowerCase().replace(/\s+/g, '-')}.png`;

    if (isCapacitorNative()) {
      const dataUrl = flat.toDataURL('image/png');
      const res = await exportNativePng(dataUrl, fileName, true);
      if (res && !res.ok) {
        showToast('Share cancelled');
      }
      return;
    }

    try {
      const blob = await new Promise<Blob | null>((resolve) => flat.toBlob(resolve, 'image/png'));
      if (blob) {
        const file = new File([blob], fileName, { type: 'image/png' });
        const nav = navigator as Navigator & {
          canShare?: (data?: ShareData) => boolean;
        };
        if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
          await nav.share({
            title,
            files: [file],
          });
          return;
        }
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return;
      }
    }

    // Desktop browsers without native file share: open Export modal
    closeAllPopovers();
    setExportOpen(true);
  }, [closeAllPopovers, renderFlattenedCanvas, showToast]);

  const handleUpdateInterfacePrefs = useCallback((partial: Partial<InterfacePrefs>) => {
    setInterfacePrefs((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleModifyButtonTap = useCallback(
    (clientX: number, clientY: number) => {
      const action = interfacePrefsRef.current.modifyAction;
      if (action === 'eyedropper') {
        setEyedropperMode((prev) => {
          const next = !prev;
          if (next) closeAllPopovers();
          else showToast('Dropper off');
          return next;
        });
      } else if (!artistModeProfileRef.current.showQuickMenu) {
        return;
      } else if (action === 'copypaste') {
        closeAllPopovers();
        setCopyPasteOpen(true);
      } else {
        // QuickMenu (also safe fallback for legacy clear-layer pref to prevent accidental wipes)
        closeAllPopovers();
        setQuickMenu({ open: true, anchor: { x: clientX, y: clientY } });
      }
    },
    [closeAllPopovers, showToast]
  );

  const handleToggleMirrorView = useCallback(() => {
    setMirrorView((prev) => {
      const next = !prev;
      mirrorViewRef.current = next;
      showToast(next ? 'Mirror View on' : 'Mirror View off');
      return next;
    });
  }, [showToast]);

  const handleToggleValueCheck = useCallback(() => {
    setValueCheckMode((prev) => {
      const next = !prev;
      valueCheckModeRef.current = next;
      showToast(next ? 'Value Check · B&W' : 'Value Check · Color');
      return next;
    });
  }, [showToast]);

  // Procreate Multi-Artwork Gallery Handlers
  const refreshGalleryList = useCallback(async () => {
    await flushAutosave(true);
    const list = await listGalleryArtworks();
    setGalleryArtworks(list);
  }, [flushAutosave]);

  const handleOpenGallery = useCallback(async () => {
    closeAllPopovers();
    setSelectionToolActive(false);
    await refreshGalleryList();
    setGalleryInitialNewPresets(false);
    setGalleryOpen(true);
  }, [closeAllPopovers, refreshGalleryList]);

  const handleOpenArtworkFromGallery = useCallback(
    async (targetId: string) => {
      if (targetId === artworkIdRef.current && !awaitingFirstCanvasSelectionRef.current) return;
      if (!awaitingFirstCanvasSelectionRef.current) {
        await flushAutosave(true);
      }
      awaitingFirstCanvasSelectionRef.current = false;
      const saved = await loadProjectFromIndexedDB(targetId);
      if (!saved || saved.layers.length === 0) return;

      const { width, height } = saved;
      const map = new Map<string, HTMLCanvasElement>();
      const metas: LayerMeta[] = [];
      resetSaveCache();

      for (const rec of saved.layers) {
        const c = createOffscreenCanvas(width, height);
        try {
          await drawBlobToCanvas(rec.blob, c);
        } catch {
          // Keep blank layer if decode fails
        }
        if (rec.blob) {
          saveCacheRef.current.layerBlobs.set(rec.id, rec.blob);
        }
        if (rec.kind === 'vector' && Array.isArray(rec.vectorStrokes) && rec.vectorStrokes.length > 0) {
          renderVectorLayerToCanvas(rec.vectorStrokes, c);
        }
        map.set(rec.id, c);
        metas.push({
          id: rec.id,
          name: rec.name,
          visible: rec.visible,
          opacity: rec.opacity,
          blendMode: rec.blendMode ?? 'source-over',
          alphaLock: rec.alphaLock ?? false,
          clipped: rec.clipped ?? false,
          kind: rec.kind,
          adjustment: rec.adjustment,
          vectorStrokes: rec.vectorStrokes,
          groupId: rec.groupId ?? null,
        });
      }

      const hydratedGroups: LayerGroupMeta[] = [];
      const hydratedMasks = new Map<string, HTMLCanvasElement>();
      if (Array.isArray(saved.layerGroups)) {
        for (const g of saved.layerGroups) {
          hydratedGroups.push({
            id: g.id,
            name: g.name,
            visible: g.visible,
            opacity: g.opacity,
            blendMode: g.blendMode ?? 'source-over',
            collapsed: g.collapsed ?? false,
            maskEnabled: g.maskEnabled ?? false,
            maskInverted: g.maskInverted ?? false,
          });
          if (g.maskEnabled) {
            const mc = createOffscreenCanvas(width, height);
            const mctx = mc.getContext('2d');
            if (g.maskBlob) {
              try {
                await drawBlobToCanvas(g.maskBlob, mc);
              } catch {
                if (mctx) {
                  mctx.fillStyle = '#FFFFFF';
                  mctx.fillRect(0, 0, width, height);
                }
              }
            } else if (mctx) {
              mctx.fillStyle = '#FFFFFF';
              mctx.fillRect(0, 0, width, height);
            }
            hydratedMasks.set(g.id, mc);
          }
        }
      }

      for (const oldC of layerCanvasesRef.current.values()) {
        releaseCanvas(oldC);
      }
      for (const oldMask of groupMaskCanvasesRef.current.values()) {
        releaseCanvas(oldMask);
      }
      for (const rec of nonDestructiveTransformsRef.current.values()) {
        releaseCanvas(rec.pristineCanvas);
      }
      nonDestructiveTransformsRef.current.clear();

      setActiveArtworkId(targetId);
      artworkIdRef.current = targetId;
      setArtworkId(targetId);
      setArtworkTitle(saved.title || 'Untitled Artwork');
      layerCanvasesRef.current = map;
      groupMaskCanvasesRef.current = hydratedMasks;
      layerGroupsRef.current = hydratedGroups;
      ensureDocumentBuffers(width, height);
      clearHistoryStacks();
      canvasSizeRef.current = { width, height };
      layersRef.current = metas;
      const validActive = metas.some((m) => m.id === saved.activeLayerId)
        ? saved.activeLayerId
        : metas[metas.length - 1].id;
      activeLayerIdRef.current = validActive;
      backgroundRef.current = saved.background;
      const nextTexture: PaperTextureMode = saved.paperTexture ?? 'smooth';
      const nextStrength = saved.paperTextureStrength ?? 0.75;
      paperTextureRef.current = nextTexture;
      paperTextureStrengthRef.current = nextStrength;
      mirrorViewRef.current = false;
      pageAssistEnabledRef.current = false;
      pageAssistBgPinnedRef.current = false;
      pageAssistFgPinnedRef.current = false;
      pageAssistOnionSkinRef.current = false;
      pageAssistSavedVisRef.current.clear();
      animationAssistEnabledRef.current = false;
      animationBgPinnedRef.current = false;
      animationSavedVisRef.current.clear();

      setCanvasSize({ width, height });
      setBackground(saved.background);
      setPaperTexture(nextTexture);
      setPaperTextureStrength(nextStrength);
      setMirrorView(false);
      setPageAssistEnabled(false);
      setPageAssistBgPinned(false);
      setPageAssistFgPinned(false);
      setPageAssistOnionSkin(false);
      setAnimationAssistEnabled(false);
      setAnimationBgPinned(false);
      if (timelapseTimerRef.current !== null) {
        window.clearTimeout(timelapseTimerRef.current);
        timelapseTimerRef.current = null;
      }
      timelapseRecorderRef.current.clear();
      setTimelapseFrames([]);
      setLayers(metas);
      setLayerGroups(hydratedGroups);
      setEditingGroupMaskId(null);
      setEditingAdjustmentLayerId(null);
      setActiveLayerId(validActive);
      setSoloLayerState(null);
      setSelectionRegion(null);
      setSelectionToolActive(false);
      setTransformState(null);
      setReference(null);
      syncHistoryMeta();
      setThumbnailVersion((v) => v + 1);
      fitCanvasToViewport(width, height);
      scheduleComposite();
      showToast(`Opened ${saved.title || 'Artwork'}`);
    },
    [
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      flushAutosave,
      resetSaveCache,
      scheduleComposite,
      showToast,
      syncHistoryMeta,
    ]
  );

  // Phase 3: Import Layered Photoshop (.PSD) & Open Project Packages (.atelier.zip) + Local/Cloud Folder Auto-Sync
  const handleImportPsdFile = useCallback(
    async (file: File) => {
      try {
        if (!awaitingFirstCanvasSelectionRef.current) {
          await flushAutosave(true);
        }
        awaitingFirstCanvasSelectionRef.current = false;
        const buf = await file.arrayBuffer();
        const { decodePsdDocument } = await import('./utils/psdCodec');
        const doc = decodePsdDocument(buf, file.name);
        const newArtId = createId('art');
        const map = new Map<string, HTMLCanvasElement>();
        const metas: LayerMeta[] = [];

        for (const l of doc.layers) {
          const id = createId('layer');
          map.set(id, l.canvas);
          metas.push({
            id,
            name: l.name,
            visible: l.visible,
            opacity: l.opacity,
            blendMode: l.blendMode,
            alphaLock: false,
            clipped: l.clipped,
          });
        }
        if (metas.length === 0) {
          const fallbackId = createId('layer');
          map.set(fallbackId, createOffscreenCanvas(doc.width, doc.height));
          metas.push({
            id: fallbackId,
            name: 'Layer 1',
            visible: true,
            opacity: 1,
            blendMode: 'source-over',
            alphaLock: false,
          });
        }

        for (const oldC of layerCanvasesRef.current.values()) releaseCanvas(oldC);
        for (const oldMask of groupMaskCanvasesRef.current.values()) releaseCanvas(oldMask);
        for (const rec of nonDestructiveTransformsRef.current.values()) releaseCanvas(rec.pristineCanvas);
        nonDestructiveTransformsRef.current.clear();

        const nextActiveId = metas[metas.length - 1].id;
        setActiveArtworkId(newArtId);
        artworkIdRef.current = newArtId;
        artworkTitleRef.current = doc.title;
        setArtworkId(newArtId);
        setArtworkTitle(doc.title);

        layerCanvasesRef.current = map;
        groupMaskCanvasesRef.current = new Map();
        layerGroupsRef.current = [];
        ensureDocumentBuffers(doc.width, doc.height);
        clearHistoryStacks();
        resetSaveCache();
        canvasSizeRef.current = { width: doc.width, height: doc.height };
        layersRef.current = metas;
        activeLayerIdRef.current = nextActiveId;
        backgroundRef.current = '#FFFFFF';
        paperTextureRef.current = 'smooth';
        paperTextureStrengthRef.current = 0.75;

        setCanvasSize({ width: doc.width, height: doc.height });
        setBackground('#FFFFFF');
        setPaperTexture('smooth');
        setPaperTextureStrength(0.75);
        setLayers(metas);
        setLayerGroups([]);
        setEditingGroupMaskId(null);
        setEditingAdjustmentLayerId(null);
        setActiveLayerId(nextActiveId);
        setSoloLayerState(null);
        setSelectionRegion(null);
        setSelectionToolActive(false);
        setTransformState(null);
        setReference(null);
        setGalleryOpen(false);
        syncHistoryMeta();
        setThumbnailVersion((v) => v + 1);
        fitCanvasToViewport(doc.width, doc.height);
        scheduleComposite();
        await flushAutosave(true);
        const list = await listGalleryArtworks();
        setGalleryArtworks(list);
        showToast(
          doc.trimmedCount && doc.trimmedCount > 0
            ? `Imported PSD · ${metas.length} layers (${doc.trimmedCount} trimmed to fit memory limit)`
            : `Imported PSD · ${metas.length} layers`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to parse PSD file';
        showToast(msg);
      }
    },
    [
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      flushAutosave,
      resetSaveCache,
      scheduleComposite,
      showToast,
      syncHistoryMeta,
    ]
  );

  const handleImportOpenPackageFile = useCallback(
    async (file: File) => {
      try {
        if (!awaitingFirstCanvasSelectionRef.current) {
          await flushAutosave(true);
        }
        awaitingFirstCanvasSelectionRef.current = false;
        const buf = await file.arrayBuffer();
        const { manifest, layerBlobs, maskBlobs } = await importOpenProjectPackageZip(buf);
        const { width, height } = manifest;
        const newArtId = createId('art');
        const map = new Map<string, HTMLCanvasElement>();
        const metas: LayerMeta[] = [];

        for (const rec of manifest.layers.slice(0, 12)) {
          const c =
            rec.kind === 'adjustment'
              ? createOffscreenCanvas(1, 1)
              : createOffscreenCanvas(width, height);
          if (rec.kind === 'vector' && Array.isArray(rec.vectorStrokes) && rec.vectorStrokes.length > 0) {
            renderVectorLayerToCanvas(rec.vectorStrokes, c);
          } else {
            const blob = layerBlobs.get(rec.id);
            if (blob && rec.kind !== 'adjustment') {
              try {
                await drawBlobToCanvas(blob, c);
              } catch {
                // Keep blank layer if PNG fails
              }
            }
          }
          map.set(rec.id, c);
          metas.push({
            id: rec.id,
            name: rec.name,
            visible: rec.visible,
            opacity: rec.opacity,
            blendMode: rec.blendMode ?? 'source-over',
            alphaLock: rec.alphaLock ?? false,
            clipped: rec.clipped ?? false,
            kind: rec.kind,
            adjustment: rec.adjustment,
            vectorStrokes: rec.vectorStrokes,
            groupId: rec.groupId ?? null,
          });
        }

        const hydratedGroups: LayerGroupMeta[] = [];
        const hydratedMasks = new Map<string, HTMLCanvasElement>();
        for (const g of manifest.layerGroups ?? []) {
          hydratedGroups.push({
            id: g.id,
            name: g.name,
            visible: g.visible,
            opacity: g.opacity,
            blendMode: g.blendMode ?? 'source-over',
            collapsed: g.collapsed ?? false,
            maskEnabled: g.maskEnabled ?? false,
            maskInverted: g.maskInverted ?? false,
          });
          if (g.maskEnabled) {
            const mc = createOffscreenCanvas(width, height);
            const mctx = mc.getContext('2d');
            const mBlob = maskBlobs.get(g.id);
            if (mBlob) {
              try {
                await drawBlobToCanvas(mBlob, mc);
              } catch {
                if (mctx) {
                  mctx.fillStyle = '#FFFFFF';
                  mctx.fillRect(0, 0, width, height);
                }
              }
            } else if (mctx) {
              mctx.fillStyle = '#FFFFFF';
              mctx.fillRect(0, 0, width, height);
            }
            hydratedMasks.set(g.id, mc);
          }
        }

        for (const oldC of layerCanvasesRef.current.values()) releaseCanvas(oldC);
        for (const oldMask of groupMaskCanvasesRef.current.values()) releaseCanvas(oldMask);
        for (const rec of nonDestructiveTransformsRef.current.values()) releaseCanvas(rec.pristineCanvas);
        nonDestructiveTransformsRef.current.clear();

        const validActive = metas.some((m) => m.id === manifest.activeLayerId)
          ? manifest.activeLayerId
          : metas[metas.length - 1]?.id ?? 'layer-base';

        setActiveArtworkId(newArtId);
        artworkIdRef.current = newArtId;
        artworkTitleRef.current = manifest.title || 'Imported Project';
        setArtworkId(newArtId);
        setArtworkTitle(manifest.title || 'Imported Project');

        layerCanvasesRef.current = map;
        groupMaskCanvasesRef.current = hydratedMasks;
        layerGroupsRef.current = hydratedGroups;
        ensureDocumentBuffers(width, height);
        clearHistoryStacks();
        resetSaveCache();
        canvasSizeRef.current = { width, height };
        layersRef.current = metas;
        activeLayerIdRef.current = validActive;
        backgroundRef.current = manifest.background ?? '#FFFFFF';
        paperTextureRef.current = manifest.paperTexture ?? 'smooth';
        paperTextureStrengthRef.current = manifest.paperTextureStrength ?? 0.75;

        setCanvasSize({ width, height });
        setBackground(manifest.background ?? '#FFFFFF');
        setPaperTexture(manifest.paperTexture ?? 'smooth');
        setPaperTextureStrength(manifest.paperTextureStrength ?? 0.75);
        setLayers(metas);
        setLayerGroups(hydratedGroups);
        setEditingGroupMaskId(null);
        setEditingAdjustmentLayerId(null);
        setActiveLayerId(validActive);
        setSoloLayerState(null);
        setSelectionRegion(null);
        setSelectionToolActive(false);
        setTransformState(null);
        setReference(null);
        setGalleryOpen(false);
        syncHistoryMeta();
        setThumbnailVersion((v) => v + 1);
        fitCanvasToViewport(width, height);
        scheduleComposite();
        await flushAutosave(true);
        const list = await listGalleryArtworks();
        setGalleryArtworks(list);
        showToast(`Imported ${manifest.title || 'Open Package'}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to open project package';
        showToast(msg);
      }
    },
    [
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      flushAutosave,
      resetSaveCache,
      scheduleComposite,
      showToast,
      syncHistoryMeta,
    ]
  );

  const handleSyncNowToFolder = useCallback(async () => {
    const handle = syncDirHandleRef.current;
    if (!handle) return;
    const thumb = buildArtworkThumbnail();
    const ok = await syncOpenProjectToDirectory(
      handle,
      {
        id: artworkIdRef.current,
        title: artworkTitleRef.current,
        width: canvasSizeRef.current.width,
        height: canvasSizeRef.current.height,
        background: backgroundRef.current,
        paperTexture: paperTextureRef.current,
        paperTextureStrength: paperTextureStrengthRef.current,
        activeLayerId: activeLayerIdRef.current,
        layers: layersRef.current,
        layerCanvases: layerCanvasesRef.current,
        layerGroups: layerGroupsRef.current,
        groupMaskCanvases: groupMaskCanvasesRef.current,
        thumbnailDataUrl: thumb,
      },
      true
    );
    if (ok) {
      setFolderSync((prev) => ({ ...prev, lastSyncedAt: Date.now() }));
      showToast(`Synced to ${handle.name}`);
    } else {
      showToast('Folder write permission required — reconnect folder');
    }
  }, [buildArtworkThumbnail, showToast]);

  const handleConnectSyncFolder = useCallback(async () => {
    const handle = await pickLocalSyncDirectory();
    if (!handle) return;
    syncDirHandleRef.current = handle;
    setFolderSync({
      supported: true,
      connected: true,
      folderName: handle.name,
      lastSyncedAt: null,
    });
    const thumb = buildArtworkThumbnail();
    const ok = await syncOpenProjectToDirectory(
      handle,
      {
        id: artworkIdRef.current,
        title: artworkTitleRef.current,
        width: canvasSizeRef.current.width,
        height: canvasSizeRef.current.height,
        background: backgroundRef.current,
        paperTexture: paperTextureRef.current,
        paperTextureStrength: paperTextureStrengthRef.current,
        activeLayerId: activeLayerIdRef.current,
        layers: layersRef.current,
        layerCanvases: layerCanvasesRef.current,
        layerGroups: layerGroupsRef.current,
        groupMaskCanvases: groupMaskCanvasesRef.current,
        thumbnailDataUrl: thumb,
      },
      true
    );
    if (ok) {
      setFolderSync((prev) => ({ ...prev, lastSyncedAt: Date.now() }));
      showToast(`Auto-syncing to ${handle.name}`);
    }
  }, [buildArtworkThumbnail, showToast]);

  const handleDisconnectSyncFolder = useCallback(async () => {
    syncDirHandleRef.current = null;
    await saveSyncDirectoryHandle(null);
    setFolderSync((prev) => ({
      ...prev,
      connected: false,
      folderName: null,
      lastSyncedAt: null,
    }));
    showToast('Folder sync disconnected');
  }, [showToast]);

  const handleCreateGalleryArtwork = useCallback(
    async (preset: CanvasPreset) => {
      if (!awaitingFirstCanvasSelectionRef.current) {
        await flushAutosave(true);
      }
      awaitingFirstCanvasSelectionRef.current = false;
      const activeCount = galleryArtworks.filter((a) => !a.deletedAt).length;
      const nextArtId = createId('art');
      const nextTitle = `Artwork ${activeCount + 1}`;
      setActiveArtworkId(nextArtId);
      artworkIdRef.current = nextArtId;
      artworkTitleRef.current = nextTitle;
      setArtworkId(nextArtId);
      setArtworkTitle(nextTitle);
      setSelectionRegion(null);
      setSelectionToolActive(false);
      setReference(null);
      handleCreateNewCanvas(preset);
      window.setTimeout(() => {
        void flushAutosave(true).then(async () => {
          const list = await listGalleryArtworks();
          setGalleryArtworks(list);
        });
      }, 0);
    },
    [flushAutosave, galleryArtworks, handleCreateNewCanvas]
  );

  const handleDuplicateGalleryArtwork = useCallback(
    async (sourceId: string) => {
      if (sourceId === artworkIdRef.current) await flushAutosave(true);
      const copyId = createId('art');
      await duplicateProjectInIndexedDB(sourceId, copyId);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
      showToast('Artwork duplicated');
    },
    [flushAutosave, showToast]
  );

  const handleRenameGalleryArtwork = useCallback(
    async (targetId: string, nextTitle: string) => {
      const clean = nextTitle.trim() || 'Untitled Artwork';
      if (targetId === artworkIdRef.current) {
        setArtworkTitle(clean);
        artworkTitleRef.current = clean;
      }
      await renameProjectInIndexedDB(targetId, clean);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
    },
    []
  );

  const handleDeleteGalleryArtwork = useCallback(
    async (targetId: string) => {
      if (targetId === artworkIdRef.current) {
        await flushAutosave(true);
      }
      await trashProjectInIndexedDB(targetId);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
      if (targetId === artworkIdRef.current) {
        const nextActive = list.find((a) => !a.deletedAt);
        if (nextActive) {
          await handleOpenArtworkFromGallery(nextActive.id);
        }
      }
      showToast('Moved to Recently Deleted (30 days)');
    },
    [flushAutosave, handleOpenArtworkFromGallery, showToast]
  );

  const handleRestoreGalleryArtwork = useCallback(
    async (targetId: string) => {
      const wasAwaitingFirst = awaitingFirstCanvasSelectionRef.current;
      await restoreProjectFromTrashInIndexedDB(targetId);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
      if (wasAwaitingFirst) {
        await handleOpenArtworkFromGallery(targetId);
      }
      showToast('Artwork restored');
    },
    [handleOpenArtworkFromGallery, showToast]
  );

  const handlePermanentlyDeleteGalleryArtwork = useCallback(
    async (targetId: string) => {
      await deleteProjectFromIndexedDB(targetId);
      const list = await listGalleryArtworks();
      setGalleryArtworks(list);
      showToast('Artwork permanently deleted');
    },
    [showToast]
  );

  const handleEmptyGalleryTrash = useCallback(async () => {
    await emptyTrashInIndexedDB();
    const list = await listGalleryArtworks();
    setGalleryArtworks(list);
    showToast('Trash emptied');
  }, [showToast]);

  // Keep gesture/shortcut callbacks synced
  gestureCallbacksRef.current = {
    clearActiveLayer: () => handleClearLayer(activeLayerIdRef.current),
    toggleFullscreen: () => {
      togglePanelsHidden();
      showToast(panelsHidden ? 'Interface shown' : 'Fullscreen');
    },
    copy: handleCopy,
    cut: handleCut,
    paste: handlePaste,
    toggleSelection: handleToggleSelectionTool,
    toggleTransform: handleToggleTransform,
    adjustBrushSize: (delta: number) => {
      const activeSettings = toolSettingsRef.current[activeToolRef.current];
      const curr = activeSettings.size;
      const minBound = activeSettings.minSizePx ?? 0.5;
      const maxBound = activeSettings.maxSizePx ?? 1024;
      const step = curr >= 120 ? delta * 3 : delta;
      const rawNext = curr + step;
      const next = rawNext < 10 ? Math.round(rawNext * 10) / 10 : Math.round(rawNext);
      handleSizeChange(clamp(next, minBound, maxBound));
    },
  };

  // Vanishing Point handle drag handlers
  const handleVpPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const dragWhich = vpDragRef.current;
      if (!dragWhich) return;
      e.stopPropagation();
      const pt = clientToCanvas(e.clientX, e.clientY);
      const { width, height } = canvasSizeRef.current;
      const nx = clamp(pt.x / width, -0.35, 1.35);
      const ny = clamp(pt.y / height, -0.25, 1.25);

      setPerspective((prev) => {
        if (dragWhich === 'vp1') {
          return { ...prev, horizonY: clamp(ny, 0.05, 0.95), vp1: { x: nx, y: ny } };
        }
        if (dragWhich === 'vp2') {
          return { ...prev, horizonY: clamp(ny, 0.05, 0.95), vp2: { x: nx, y: ny } };
        }
        if (dragWhich === 'vp3') {
          return { ...prev, vp3: { x: nx, y: ny } };
        }
        return { ...prev, horizonY: clamp(ny, 0.05, 0.95) };
      });
    },
    [clientToCanvas]
  );

  const activeLayerObj = layers.find((l) => l.id === activeLayerId);
  const zoomPercent = Math.round(viewport.scale * 100);
  const rotationDeg = Math.round(((viewport.rotation || 0) * 180) / Math.PI);
  const fitViewportForPill = computeFitViewport(canvasSize.width, canvasSize.height);
  const isCanvasOffFit =
    Math.abs(viewport.scale - fitViewportForPill.scale) /
      Math.max(0.01, fitViewportForPill.scale) >
      0.04 || Math.abs(rotationDeg) > 0.5;

  // Compute Vanishing Point canvas coordinates for perspective rays
  const vp1Px = { x: perspective.vp1.x * canvasSize.width, y: perspective.horizonY * canvasSize.height };
  const vp2Px = { x: perspective.vp2.x * canvasSize.width, y: perspective.horizonY * canvasSize.height };
  const vp3Px = { x: perspective.vp3.x * canvasSize.width, y: perspective.vp3.y * canvasSize.height };

  const phoneUnifiedTopBar = adaptiveProfile.effectiveMode === 'phone' && !layoutEditMode;

  const headerLeftTaken =
    !phoneUnifiedTopBar &&
    (floatingLayout.layers.dock === 'top-left' || floatingLayout.colors.dock === 'top-left');
  const headerRightTaken =
    !phoneUnifiedTopBar &&
    (floatingLayout.layers.dock === 'top-right' || floatingLayout.colors.dock === 'top-right');

  const videoDockActive =
    isLoaded &&
    videosOpen &&
    !panelsHidden &&
    !transformState &&
    !selectionToolActive &&
    videoDockLayout.active;
  const videoDockLeft =
    videoDockActive && videoDockLayout.mode === 'dock-left' ? videoDockLayout.width : 0;
  const videoDockRight =
    videoDockActive && videoDockLayout.mode === 'dock-right' ? videoDockLayout.width : 0;

  const showWetDryButton =
    activeTool === 'water' ||
    (activeTool === 'blend' && toolSettings.blend.blendModeType === 'watercolor') ||
    hasWetPaint;
  const effectivePhoneColorsLayout = phoneUnifiedTopBar
    ? { ...floatingLayout.colors, dock: 'bottom-left' as const, x: 0.1, y: 0.92 }
    : floatingLayout.colors;
  const dockCollisionClearance = computeDockCollisionLayout({
    viewportWidth: adaptiveProfile.metrics.width,
    insetLeft: videoDockLeft,
    insetRight: videoDockRight,
    displayScale: adaptiveProfile.displayScale,
    compactPhone: adaptiveProfile.effectiveMode === 'phone',
    edgeGapPx: adaptiveProfile.metrics.edgeGapPx,
    dockLayout: floatingLayout.dock,
    colorsLayout: effectivePhoneColorsLayout,
    layersLayout: floatingLayout.layers,
    layersVisible: !phoneUnifiedTopBar || layoutEditMode || floatingControlsHidden,
    dryClusterWidthPx:
      showWetDryButton && !layoutEditMode
        ? activeTool === 'water'
          ? 112
          : hasWetPaint
          ? 78
          : 44
        : 0,
  });
  const topBarClearancePx = Math.ceil(
    (adaptiveProfile.metrics.isLandscapePhone ? 52 : 64) *
      Math.min(1.35, Math.max(1, uiScales.topbar ?? 1))
  );

  const guidesActive =
    symmetry !== 'off' ||
    perspective.mode !== 'off' ||
    showGrid ||
    mirrorView ||
    ruler.showEdgeRulers ||
    ruler.showProportionBar;

  // Proactive recovery: if the OS interrupts an active touch/pen gesture (notification shade,
  // app switcher, or window blur), cleanly commit/reset active pointers and restore toolbars.
  useEffect(() => {
    const recoverInterruptedPointers = () => {
      if (drawingPointerIdRef.current !== null) {
        commitActiveStroke(false);
      }
      activePointersRef.current.clear();
      pinchStateRef.current.active = false;
      restoreToolbarProximityNow();
    };
    const onVisibilityChange = () => {
      if (document.hidden) recoverInterruptedPointers();
    };
    window.addEventListener('blur', recoverInterruptedPointers);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', recoverInterruptedPointers);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [commitActiveStroke, restoreToolbarProximityNow]);

  const handleCaptureInAppFeedbackScreen = useCallback(
    (source: InAppCaptureSource, spotlight?: AppCaptureSpotlight | null) => {
      const darkMode =
        typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
      const toolLabel =
        activeTool === 'blend'
          ? `Blend (${toolSettings.blend.blendModeType ?? 'smudge'})`
          : TOOL_DESCRIPTIONS[activeTool]?.label ?? activeTool;
      const meta = {
        toolLabel,
        zoomPercent,
        deviceLabel: adaptiveProfile.metrics.scaleSummary,
        canvasWidth: canvasSize.width,
        canvasHeight: canvasSize.height,
        darkMode,
      };
      if (source === 'canvas') {
        const flat = renderFlattenedCanvas(true);
        try {
          return captureAtelierInAppCanvas(flat, meta, spotlight);
        } finally {
          releaseCanvas(flat);
        }
      }
      return captureAtelierInAppCanvas(displayCanvasRef.current, meta, spotlight);
    },
    [
      activeTool,
      toolSettings.blend.blendModeType,
      zoomPercent,
      adaptiveProfile.metrics.scaleSummary,
      canvasSize.width,
      canvasSize.height,
      renderFlattenedCanvas,
    ]
  );

  const feedbackContextSummary = `${adaptiveProfile.metrics.scaleSummary} · ${viewportDims.w}×${viewportDims.h} · ${
    activeTool === 'blend'
      ? `Blend:${toolSettings.blend.blendModeType ?? 'smudge'}`
      : TOOL_DESCRIPTIONS[activeTool]?.label ?? activeTool
  } · ${zoomPercent}%`;

  return (
    <MotionConfig reducedMotion={interfacePrefs.reduceMotion ? 'always' : 'user'}>
      <div className="relative w-full h-[100dvh] overflow-hidden studio-desk-dots select-none touch-none">
      {/* Top Floating Circles: Paired Undo/Redo · Unified Three-Dot Bubbles & Gallery */}
      <TopFloatingMenu
        visible={
          !panelsHidden &&
          !floatingControlsHidden &&
          !transformState &&
          !selectionToolActive &&
          !textToolOpen &&
          !precisionToolsOpen &&
          !liquifyOpen
        }
        menuOpen={topMenuOpen}
        cleanMode={cleanMode}
        modeProfile={artistModeProfile}
        headerLeftTaken={headerLeftTaken}
        headerRightTaken={headerRightTaken}
        canUndo={historyMeta.canUndo}
        canRedo={historyMeta.canRedo}
        rotationDeg={rotationDeg}
        guidesActive={guidesActive}
        hasClipboard={hasClipboard}
        cloudSignedIn={Boolean(cloudUser)}
        collapsed={topBarCollapsed}
        videosOpen={videosOpen}
        videoStatus={videoStatus}
        insetLeft={videoDockLeft}
        insetRight={videoDockRight}
        uiScale={uiScales.topbar}
        isLandscapePhone={adaptiveProfile.metrics.isLandscapePhone}
        collabConnected={Boolean(collabRoomCode)}
        collabPartnerCount={collabParticipants.length}
        collabUnreadCount={collabUnreadCount}
        onToggleCollapsed={setTopBarCollapsed}
        onToggleMenu={() => {
          if (topMenuOpen) {
            setTopMenuOpen(false);
          } else {
            closeAllPopovers();
            setTopMenuOpen(true);
          }
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onResetRotation={handleResetRotation}
        onOpenGallery={() => {
          setTopMenuOpen(false);
          handleOpenGallery();
        }}
        onShareImmediately={() => {
          void handleShareArtworkImmediately();
        }}
        onQuickExportPng={() => {
          void handleQuickExportPng();
        }}
        onQuickExportTransparentPng={() => {
          void handleQuickExportTransparentPng();
        }}
        onQuickExportJpg={() => {
          void handleQuickExportJpg();
        }}
        onOpenGuides={() => {
          closeAllPopovers();
          setAssistOpen(true);
        }}
        onOpenCloudSync={() => {
          closeAllPopovers();
          setCloudSyncOpen(true);
        }}
        onOpenCollab={() => {
          closeAllPopovers();
          setCollabOpen(true);
        }}
        onOpenActionsTab={(tab) => {
          closeAllPopovers();
          setActionsInitialTab(tab);
          setActionsOpen(true);
        }}
        onPasteFromClipboard={handlePaste}
        phoneUnifiedControls={
          phoneUnifiedTopBar
            ? {
                layersCount: layers.length,
                layersOpen,
                onToggleLayers: () => {
                  const next = !layersOpen;
                  closeAllPopovers();
                  setLayersOpen(next);
                },
              }
            : undefined
        }
        onVideoTogglePlayPause={() => videoPlayerRef.current?.togglePlayPause()}
        onVideoRewind={() => videoPlayerRef.current?.rewindSeconds(5)}
        onVideoPlaceTimestamp={() => videoPlayerRef.current?.placeTimestamp()}
        onOpenHelpGuide={() => {
          closeAllPopovers();
          setHelpGuideOpen(true);
        }}
        onOpenFeedback={() => {
          closeAllPopovers();
          setFeedbackOpen(true);
        }}
      />

      {/* Full-Screen High-Resolution Pixel Drawing Stage */}
        <main
        ref={stageRef}
        className={`h-full relative overflow-hidden touch-none ${
          singleTouchPanMode
            ? 'cursor-grab active:cursor-grabbing'
            : eyedropperMode
            ? 'cursor-copy'
            : 'cursor-crosshair'
        }`}
        style={{
          touchAction: 'none',
          marginLeft: videoDockLeft > 0 ? `${videoDockLeft}px` : undefined,
          marginRight: videoDockRight > 0 ? `${videoDockRight}px` : undefined,
          width:
            videoDockLeft > 0 || videoDockRight > 0
              ? `calc(100% - ${videoDockLeft + videoDockRight}px)`
              : '100%',
        }}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={(e) => handleStagePointerUpOrCancel(e, false)}
        onPointerCancel={(e) => handleStagePointerUpOrCancel(e, true)}
        onPointerLeave={() => {
          if (activePointersRef.current.size === 0) {
            updatePointerCursor(null);
            sPenBarrelHeldRef.current = false;
            sPenBarrelConsumedOnHoverRef.current = false;
            if (sPenHoverEyedropperRef.current.active) {
              const pickedHex = sPenHoverEyedropperRef.current.latestHex;
              sPenHoverEyedropperRef.current.active = false;
              setEyedropperLoupe(null);
              handleSelectColor(pickedHex);
            }
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div data-night-paper-surface="" className="absolute inset-0 pointer-events-none">
          <div
            className="absolute inset-0 pointer-events-none"
            style={valueCheckMode ? { filter: 'grayscale(100%)' } : undefined}
          >
            <canvas
              ref={webglDisplayCanvasRef}
              className="absolute inset-0 block w-full h-full pointer-events-none"
              style={{ visibility: 'hidden' }}
            />
            <canvas
              ref={displayCanvasRef}
              className="absolute inset-0 block w-full h-full pointer-events-none"
              style={
                animationPlaybackEffect
                  ? {
                      opacity: animationPlaybackEffect.opacity,
                      transform: animationPlaybackEffect.transform,
                      transformOrigin: 'center center',
                    }
                  : undefined
              }
            />
          </div>
        </div>
        {animationPlaybackEffect && animationPlaybackEffect.flashOpacity > 0.01 && (
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none bg-white"
            style={{ opacity: animationPlaybackEffect.flashOpacity }}
          />
        )}

        {/* Non-Destructive Guides Overlay: Symmetry, 2D Grid, and 1/2/3-Point / Isometric Perspective */}
        {(symmetry !== 'off' || showGrid || perspective.mode !== 'off') && (
          <div
            ref={guidesOverlayRef}
            className="pointer-events-none absolute top-0 left-0 will-change-transform"
            style={{
              width: canvasSize.width,
              height: canvasSize.height,
              transform: mirrorView
                ? `${viewportToCssTransform(viewport)} translate(${canvasSize.width}px, 0px) scaleX(-1)`
                : viewportToCssTransform(viewport),
              transformOrigin: '0 0',
            }}
          >
            <svg
              className="w-full h-full overflow-visible"
              viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
            >
              {/* 2D Sketch Grid */}
              {showGrid && (
                <>
                  <defs>
                    <pattern
                      id="studio-sketch-grid"
                      width="120"
                      height="120"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M 120 0 L 0 0 0 120"
                        fill="none"
                        stroke="rgba(56, 152, 232, 0.24)"
                        strokeWidth={Math.max(0.6, 1.2 / viewport.scale)}
                      />
                    </pattern>
                  </defs>
                  <rect
                    width={canvasSize.width}
                    height={canvasSize.height}
                    fill="url(#studio-sketch-grid)"
                  />
                </>
              )}

              {/* Perspective Drawing Guides */}
              {perspective.mode === 'isometric' && (
                <g opacity="0.34" stroke="#38BDF8" strokeWidth={Math.max(0.6, 1.2 / viewport.scale)}>
                  {Array.from({ length: 24 }).map((_, i) => {
                    const step = 180;
                    const x = i * step;
                    return (
                      <line
                        key={`iso-v-${i}`}
                        x1={x}
                        y1={0}
                        x2={x}
                        y2={canvasSize.height}
                      />
                    );
                  })}
                  {Array.from({ length: 36 }).map((_, i) => {
                    const offset = (i - 16) * 208;
                    const rise = canvasSize.width * Math.tan(Math.PI / 6);
                    return (
                      <React.Fragment key={`iso-d-${i}`}>
                        <line x1={0} y1={offset} x2={canvasSize.width} y2={offset + rise} />
                        <line x1={0} y1={offset + rise} x2={canvasSize.width} y2={offset} />
                      </React.Fragment>
                    );
                  })}
                </g>
              )}

              {(perspective.mode === '1pt' ||
                perspective.mode === '2pt' ||
                perspective.mode === '3pt') && (
                <g>
                  {/* Horizon Line */}
                  <line
                    x1={-canvasSize.width * 0.4}
                    y1={vp1Px.y}
                    x2={canvasSize.width * 1.4}
                    y2={vp1Px.y}
                    stroke="rgba(56, 189, 248, 0.72)"
                    strokeWidth={Math.max(1, 2 / viewport.scale)}
                    strokeDasharray={`${10 / viewport.scale} ${6 / viewport.scale}`}
                  />

                  {/* Vanishing Point 1 Rays */}
                  {Array.from({ length: 18 }).map((_, i) => {
                    const angle = (i / 18) * Math.PI * 2;
                    const r = Math.hypot(canvasSize.width, canvasSize.height) * 1.5;
                    return (
                      <line
                        key={`vp1-${i}`}
                        x1={vp1Px.x}
                        y1={vp1Px.y}
                        x2={vp1Px.x + Math.cos(angle) * r}
                        y2={vp1Px.y + Math.sin(angle) * r}
                        stroke="rgba(56, 189, 248, 0.34)"
                        strokeWidth={Math.max(0.6, 1.1 / viewport.scale)}
                      />
                    );
                  })}

                  {/* Vanishing Point 2 Rays */}
                  {(perspective.mode === '2pt' || perspective.mode === '3pt') &&
                    Array.from({ length: 18 }).map((_, i) => {
                      const angle = (i / 18) * Math.PI * 2;
                      const r = Math.hypot(canvasSize.width, canvasSize.height) * 1.5;
                      return (
                        <line
                          key={`vp2-${i}`}
                          x1={vp2Px.x}
                          y1={vp2Px.y}
                          x2={vp2Px.x + Math.cos(angle) * r}
                          y2={vp2Px.y + Math.sin(angle) * r}
                          stroke="rgba(168, 85, 247, 0.34)"
                          strokeWidth={Math.max(0.6, 1.1 / viewport.scale)}
                        />
                      );
                    })}

                  {/* Vanishing Point 3 Rays */}
                  {perspective.mode === '3pt' &&
                    Array.from({ length: 16 }).map((_, i) => {
                      const angle = (i / 16) * Math.PI * 2;
                      const r = Math.hypot(canvasSize.width, canvasSize.height) * 1.5;
                      return (
                        <line
                          key={`vp3-${i}`}
                          x1={vp3Px.x}
                          y1={vp3Px.y}
                          x2={vp3Px.x + Math.cos(angle) * r}
                          y2={vp3Px.y + Math.sin(angle) * r}
                          stroke="rgba(52, 211, 153, 0.34)"
                          strokeWidth={Math.max(0.6, 1.1 / viewport.scale)}
                        />
                      );
                    })}
                </g>
              )}

              {/* Symmetry Axes */}
              {(symmetry === 'vertical' || symmetry === 'quadrant') && (
                <line
                  x1={canvasSize.width / 2}
                  y1={0}
                  x2={canvasSize.width / 2}
                  y2={canvasSize.height}
                  stroke="rgba(232, 93, 63, 0.72)"
                  strokeWidth={Math.max(0.6, 2 / viewport.scale)}
                  strokeDasharray={`${8 / viewport.scale} ${6 / viewport.scale}`}
                />
              )}

              {(symmetry === 'horizontal' || symmetry === 'quadrant') && (
                <line
                  x1={0}
                  y1={canvasSize.height / 2}
                  x2={canvasSize.width}
                  y2={canvasSize.height / 2}
                  stroke="rgba(232, 93, 63, 0.72)"
                  strokeWidth={Math.max(0.6, 2 / viewport.scale)}
                  strokeDasharray={`${8 / viewport.scale} ${6 / viewport.scale}`}
                />
              )}

              {symmetry === 'radial' &&
                [0, 1, 2, 3].map((idx) => {
                  const angle = (idx * Math.PI) / 4;
                  const r = Math.hypot(canvasSize.width, canvasSize.height);
                  const cx = canvasSize.width / 2;
                  const cy = canvasSize.height / 2;
                  return (
                    <line
                      key={idx}
                      x1={cx - Math.cos(angle) * r}
                      y1={cy - Math.sin(angle) * r}
                      x2={cx + Math.cos(angle) * r}
                      y2={cy + Math.sin(angle) * r}
                      stroke="rgba(232, 93, 63, 0.58)"
                      strokeWidth={Math.max(0.6, 1.8 / viewport.scale)}
                      strokeDasharray={`${8 / viewport.scale} ${6 / viewport.scale}`}
                    />
                  );
                })}
            </svg>
          </div>
        )}

        {/* Interactive Draggable Vanishing Points Layer (when Move VPs is active) */}
        {perspective.editingPoints &&
          perspective.mode !== 'off' &&
          perspective.mode !== 'isometric' && (
            <div
              className="fixed inset-0 z-30 touch-none"
              onPointerMove={handleVpPointerMove}
              onPointerUp={() => {
                vpDragRef.current = null;
              }}
              onPointerCancel={() => {
                vpDragRef.current = null;
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {(
                [
                  { id: 'vp1' as const, px: vp1Px, label: 'VP1', colorClass: 'bg-sky-500' },
                  ...(perspective.mode === '2pt' || perspective.mode === '3pt'
                    ? [{ id: 'vp2' as const, px: vp2Px, label: 'VP2', colorClass: 'bg-purple-500' }]
                    : []),
                  ...(perspective.mode === '3pt'
                    ? [{ id: 'vp3' as const, px: vp3Px, label: 'VP3', colorClass: 'bg-emerald-500' }]
                    : []),
                ]
              ).map((vp) => {
                const screenPt = canvasToClientPoint(vp.px.x, vp.px.y, stageRect, viewport);
                const sx = screenPt.x;
                const sy = screenPt.y;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    aria-label={`Drag ${vp.label}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      vpDragRef.current = vp.id;
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
                    style={{ left: sx, top: sy }}
                  >
                    <span
                      className={`w-8 h-8 rounded-full ${vp.colorClass} border-2 border-white shadow-xl text-[10px] font-mono font-bold text-white flex items-center justify-center`}
                    >
                      {vp.label}
                    </span>
                  </button>
                );
              })}

              <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/95 border border-sky-500/40 shadow-xl">
                <span className="text-xs font-medium text-[#141418]">Drag Vanishing Points</span>
                <button
                  type="button"
                  onClick={() => setPerspective((p) => ({ ...p, editingPoints: false }))}
                  className="min-h-[32px] px-2.5 rounded-lg bg-[#E85D3F] text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Done</span>
                </button>
              </div>
            </div>
          )}

        {/* Live Partner Cursor Overlay during 2-Person Co-Draw */}
        {collabRoomCode && collabPartnerCursor && !transformState && (() => {
          const cx = mirrorView
            ? canvasSize.width - collabPartnerCursor.x
            : collabPartnerCursor.x;
          const pt = canvasToClientPoint(cx, collabPartnerCursor.y, stageRect, viewport);
          return (
            <div
              className="pointer-events-none fixed z-30 -translate-x-1.5 -translate-y-1.5 flex items-center gap-1.5 transition-[left,top] duration-75 ease-out"
              style={{ left: pt.x, top: pt.y }}
            >
              <span
                className={`w-3.5 h-3.5 rounded-full border-2 border-white shadow-md ${
                  collabPartnerCursor.drawing ? 'scale-125 ring-4 ring-white/50' : ''
                }`}
                style={{ backgroundColor: collabPartnerCursor.color }}
              />
              <span
                className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold text-white shadow-md whitespace-nowrap"
                style={{ backgroundColor: collabPartnerCursor.color }}
              >
                {collabPartnerCursor.name}
                {collabPartnerCursor.drawing ? ' · Drawing' : ''}
              </span>
            </div>
          );
        })()}
      </main>

      {/* Isolated Live Brush-Size Circle, S Pen Air View Hover & Finger Offset Pointer Overlay */}
      <PointerCursorOverlay
        ref={cursorOverlayRef}
        disabled={Boolean(transformState || selectionToolActive || eyedropperMode || eyedropperLoupe)}
        activeTool={activeTool}
        color={color}
        currentToolSetting={currentToolSetting}
        viewportScale={viewport.scale}
        fingerPointer={fingerPointer}
        interfacePrefs={interfacePrefs}
      />

      {/* Procreate Selection Mask & Interactive Lasso / Rectangle / Ellipse Overlay */}
      <SelectionOverlay
        active={selectionToolActive}
        mode={selectionMode}
        selection={selectionRegion}
        canvasSize={canvasSize}
        viewport={viewport}
        stageRect={{ left: stageRect.left, top: stageRect.top }}
        hasClipboard={hasClipboard}
        onChangeMode={setSelectionMode}
        onChangeSelection={setSelectionRegion}
        onInvertSelection={handleInvertSelection}
        onFillSelection={handleFillSelection}
        onClearSelectionPixels={handleClearSelectionPixels}
        onCopyPasteSelection={handleCopyPasteSelection}
        onCutSelection={handleCut}
        onCopySelection={handleCopy}
        onPasteSelection={handlePaste}
        onMoveResizeSelection={() => handleTransformSelection('uniform')}
        onStretchSelection={() => handleTransformSelection('freeform')}
        onDoneEditing={() => setSelectionToolActive(false)}
        onDeselect={handleDeselect}
      />

      {/* Active Selection Mask Banner while painting inside a Selection */}
      {!selectionToolActive && selectionRegion && !transformState && !eyedropperMode && (
        <div
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-white border border-[#C84023]/80 ring-1 ring-black/10 text-xs font-semibold text-[#141418] shadow-[0_10px_28px_rgba(20,20,24,0.22),0_2px_8px_rgba(20,20,24,0.14)] whitespace-nowrap"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <Lasso className="w-3.5 h-3.5 text-[#C84023] shrink-0" />
          <span>{selectionRegion.inverted ? 'Inverted Mask' : 'Selection Active'}</span>
          <button
            type="button"
            onClick={() => handleTransformSelection('uniform')}
            className="min-h-[34px] px-2.5 rounded-lg bg-[#E85D3F]/14 hover:bg-[#E85D3F]/22 border border-[#E85D3F]/40 text-[#C84023] text-[11px] font-semibold transition"
          >
            Move / Resize
          </button>
          <button
            type="button"
            onClick={() => setSelectionToolActive(true)}
            className="min-h-[34px] px-2.5 rounded-lg bg-black/[0.08] hover:bg-black/[0.15] border border-black/15 text-[#141418] text-[11px] font-semibold transition"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={handleDeselect}
            className="min-h-[34px] px-2.5 rounded-lg bg-[#C84023] hover:bg-[#b03419] text-white text-[11px] font-semibold shadow-sm transition"
          >
            Deselect
          </button>
        </div>
      )}

      {/* Scale / Stretch / 4-Corner Perspective Warp Transform Overlay */}
      {transformState && (
        <TransformOverlay
          bounds={transformState.bounds}
          quad={transformState.quad}
          mode={transformState.mode}
          viewport={viewport}
          stageRect={{ left: stageRect.left, top: stageRect.top }}
          onChangeMode={(mode) =>
            setTransformState((prev) => (prev ? { ...prev, mode } : null))
          }
          onChangeQuad={handleChangeTransformQuad}
          onReset={handleResetTransform}
          onApply={handleApplyTransform}
          onCancel={handleCancelTransform}
        />
      )}

      {/* Hold-to-Shape Radial Progress Ring & Live Readout */}
      {holdHud && (
        <div className="pointer-events-none fixed inset-0 z-40">
          {(holdHud.phase === 'charging-line' ||
            holdHud.phase === 'line-ready' ||
            holdHud.phase === 'circle-ready') && (
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              style={{ left: holdHud.screenX, top: holdHud.screenY }}
            >
              <svg
                width="74"
                height="74"
                viewBox="0 0 74 74"
                className="-rotate-90 drop-shadow-lg"
              >
                <circle
                  cx="37"
                  cy="37"
                  r="30"
                  fill="none"
                  stroke="rgba(18, 18, 21, 0.7)"
                  strokeWidth="5"
                />
                <circle
                  cx="37"
                  cy="37"
                  r="30"
                  fill="none"
                  stroke={
                    holdHud.phase === 'circle-ready' || holdHud.phase === 'line-ready'
                      ? '#3898E8'
                      : '#E85D3F'
                  }
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 30}
                  strokeDashoffset={2 * Math.PI * 30 * (1 - holdHud.progress)}
                />
                {holdHud.phase === 'line-ready' && (
                  <circle
                    cx="37"
                    cy="37"
                    r="23"
                    fill="none"
                    stroke="#E85D3F"
                    strokeWidth="2.5"
                  />
                )}
              </svg>
              <div className="mt-1 px-2.5 py-1 rounded-lg bg-white/95 border border-black/12 text-[11px] font-mono tabular-nums text-[#141418] whitespace-nowrap shadow-xl">
                {holdHud.phase === 'charging-line' && `Line · ${holdHud.elapsedSec.toFixed(1)}s`}
                {holdHud.phase === 'line-ready' && 'Line ready · drag or hold for Circle'}
                {holdHud.phase === 'circle-ready' && 'Circle ready · drag radius'}
              </div>
            </div>
          )}

          {(holdHud.phase === 'drawing-line' || holdHud.phase === 'drawing-circle') &&
            holdHud.metricLabel && (
              <div className="fixed top-16 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-xl bg-white/95 border border-black/12 text-xs font-mono tabular-nums text-[#141418] shadow-xl">
                {holdHud.metricLabel}
              </div>
            )}
        </div>
      )}

      {/* Sketches-Style Eyedropper Teardrop + Precision Crosshair Reticle */}
      {eyedropperLoupe && (
        <EyedropperLoupe
          screenX={eyedropperLoupe.screenX}
          screenY={eyedropperLoupe.screenY}
          sampledHex={eyedropperLoupe.sampledHex}
          interactive={eyedropperMode}
          showColorName={interfacePrefs.colorNotifications}
          onPointerDownTeardrop={(e) => {
            e.stopPropagation();
            beginEyedropperSession(
              e.pointerId,
              e.clientX,
              e.clientY,
              false,
              {
                dx: eyedropperLoupe.screenX - e.clientX,
                dy: eyedropperLoupe.screenY - e.clientY,
              },
              e.pointerType
            );
          }}
        />
      )}

      {eyedropperMode && (
        <div
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2.5 pl-3 pr-1 py-1 rounded-xl bg-white/95 border border-[#E85D3F]/45 text-xs font-medium text-[#141418] shadow-lg whitespace-nowrap"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span
            className="w-4 h-4 rounded-full border border-black/25 shrink-0"
            style={{ backgroundColor: eyedropperLoupe?.sampledHex ?? color }}
          />
          <span>Drag &amp; release to pick color</span>
          <button
            type="button"
            onClick={() => {
              setEyedropperMode(false);
              showToast('Dropper off');
            }}
            className="min-h-[38px] px-3 rounded-lg bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-semibold transition active:scale-95"
          >
            Cancel
          </button>
        </div>
      )}

      {mirrorView && !eyedropperMode && !transformState && !selectionToolActive && (
        <div
          data-studio-toolbar=""
          className="fixed top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-xl bg-white/95 border border-[#E85D3F]/45 text-xs font-medium text-[#141418] shadow-lg whitespace-nowrap"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <FlipHorizontal2 className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
          <span>Mirrored View</span>
          <button
            type="button"
            onClick={() => {
              mirrorViewRef.current = false;
              setMirrorView(false);
              showToast('Mirror View off');
            }}
            className="min-h-[30px] px-2.5 rounded-lg bg-black/[0.06] hover:bg-black/[0.12] text-[11px] font-semibold text-[#141418] transition active:scale-95"
          >
            Reset
          </button>
        </div>
      )}

      {valueCheckMode && !eyedropperMode && !transformState && !selectionToolActive && (
        <button
          type="button"
          data-studio-toolbar=""
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleToggleValueCheck}
          aria-label="Exit black and white value check mode"
          title="Value Check active — tap to return to full color"
          className={`fixed left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#141418]/92 text-white border border-white/15 text-[11px] font-semibold shadow-lg whitespace-nowrap active:scale-95 transition ${
            mirrorView ? 'top-[106px]' : 'top-16'
          }`}
        >
          <Contrast className="w-3.5 h-3.5 shrink-0" />
          <span>B&amp;W Values</span>
        </button>
      )}

      {soloLayerState && !eyedropperMode && !transformState && !selectionToolActive && (
        <div
          data-studio-toolbar=""
          className={`fixed left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-xl bg-white/95 border border-amber-500/50 text-xs font-medium text-[#141418] shadow-lg whitespace-nowrap ${
            mirrorView && valueCheckMode
              ? 'top-[146px]'
              : mirrorView || valueCheckMode
              ? 'top-[106px]'
              : 'top-16'
          }`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <Eye className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span className="max-w-[160px] truncate">
            Solo · {layers.find((l) => l.id === soloLayerState.layerId)?.name ?? 'Layer'}
          </span>
          <button
            type="button"
            onClick={() => handleToggleSoloLayer(soloLayerState.layerId)}
            className="min-h-[30px] px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-semibold text-amber-800 transition active:scale-95"
          >
            Exit Solo
          </button>
        </div>
      )}

      {/* Procreate Accessibility: Color Description Notification Banner */}
      {colorNotification && interfacePrefs.colorNotifications && !eyedropperLoupe && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-white/96 border border-black/12 shadow-2xl whitespace-nowrap"
        >
          <span
            className="w-7 h-7 rounded-lg border border-black/15 shrink-0"
            style={{ backgroundColor: colorNotification.hex }}
          />
          <div className="text-left">
            <div className="text-xs font-semibold text-[#141418] leading-tight">
              {colorNotification.desc.name}
            </div>
            <div className="text-[10.5px] text-[#52525E] leading-tight">
              {colorNotification.desc.toneSummary} ·{' '}
              <span className="font-mono">{colorNotification.hex}</span>
            </div>
          </div>
        </div>
      )}

      {toastMessage &&
        !galleryOpen &&
        !colorNotification &&
        !holdHud &&
        !eyedropperMode &&
        !perspective.editingPoints && (
          <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-[60] px-3.5 py-1.5 rounded-xl bg-white/95 border border-black/12 text-xs font-medium text-[#141418] shadow-lg">
            {toastMessage}
          </div>
        )}

      {/* Tappable Zoom Level Pill (Phone/Tablet) — shown when zoomed or rotated away from fit */}
      {isLoaded &&
        !adaptiveProfile.showDesktopSideRail &&
        isCanvasOffFit &&
        !panelsHidden &&
        !floatingControlsHidden &&
        !layoutEditMode &&
        !galleryOpen &&
        !brushLibraryOpen &&
        !layersOpen &&
        !colorOpen &&
        !actionsOpen &&
        !topMenuOpen &&
        !toastMessage &&
        !colorNotification &&
        !holdHud &&
        !eyedropperMode &&
        !perspective.editingPoints && (
          <button
            type="button"
            onClick={() => {
              fitCanvasToViewport(canvasSize.width, canvasSize.height);
              showToast('Fit to Screen');
            }}
            aria-label={`Zoom ${zoomPercent}%. Tap to fit canvas.`}
            title="Tap to fit canvas"
            className="fixed top-[58px] left-1/2 -translate-x-1/2 z-[45] min-h-[28px] px-3 py-1 rounded-full bg-white/98 hover:bg-white border border-black/12 text-[11px] font-mono tabular-nums font-semibold text-[#141418] shadow-md active:scale-95 transition"
          >
            {zoomPercent}% · Fit
          </button>
        )}

      {/* Screen Reader / VoiceOver ARIA Live Announcer */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {ariaAnnouncement}
      </div>

      <OfflineIndicator />

      <AppUpdateBanner
        update={!showOpeningSplash && !updateBannerDismissed ? availableUpdate : null}
        onDismiss={() => {
          if (availableUpdate) {
            dismissUpdateKey(availableUpdate.updateKey);
          }
          setUpdateBannerDismissed(true);
        }}
      />

      {/* Slim Brush Sidebar: Size, Quick Action & Opacity (Left or Right-Hand Interface) */}
      {isLoaded &&
        !transformState &&
        !selectionToolActive &&
        !textToolOpen &&
        !precisionToolsOpen &&
        !liquifyOpen && (
        <StudioRailSliders
          tool={activeTool}
          size={currentToolSetting.size}
          minSizePx={currentToolSetting.minSizePx}
          maxSizePx={currentToolSetting.maxSizePx}
          variantKey={activeVariantKey ?? undefined}
          opacity={currentToolSetting.opacity}
          color={color}
          viewportScale={viewport.scale}
          visible={!panelsHidden && !floatingControlsHidden}
          side={interfacePrefs.rightHandInterface ? 'right' : 'left'}
          cleanMode={cleanMode}
          dockOffsetPx={interfacePrefs.rightHandInterface ? videoDockRight : videoDockLeft}
          uiScale={uiScales.sliders}
          viewportHeight={adaptiveProfile.metrics.height}
          topClearancePx={topBarClearancePx}
          bottomClearancePx={
            interfacePrefs.rightHandInterface
              ? dockCollisionClearance.rightBottomClearancePx
              : dockCollisionClearance.leftBottomClearancePx
          }
          railSizeH={adaptiveProfile.metrics.railSizeH}
          railOpacityH={adaptiveProfile.metrics.railOpacityH}
          yOffset={interfacePrefs.sidebarYOffset}
          modifyAction={interfacePrefs.modifyAction}
          eyedropperActive={eyedropperMode}
          onChangeSize={handleSizeChange}
          onChangeOpacity={handleOpacityChange}
          onChangeYOffset={(sidebarYOffset) =>
            handleUpdateInterfacePrefs({ sidebarYOffset })
          }
          onTapModify={handleModifyButtonTap}
          onDragModifyEyedropper={(pointerId, clientX, clientY) =>
            beginEyedropperSession(pointerId, clientX, clientY, false)
          }
        />
      )}

      {/* Phase 4: Adaptive Widescreen Desktop PWA Quick-Access Studio Rail */}
      {isLoaded &&
        !transformState &&
        !selectionToolActive &&
        !textToolOpen &&
        !precisionToolsOpen &&
        !liquifyOpen && (
        <DesktopStudioRail
          visible={
            adaptiveProfile.showDesktopSideRail &&
            !panelsHidden &&
            !floatingControlsHidden &&
            !layoutEditMode
          }
          modeProfile={artistModeProfile}
          side={interfacePrefs.rightHandInterface ? 'left' : 'right'}
          dockOffsetPx={interfacePrefs.rightHandInterface ? videoDockLeft : videoDockRight}
          activeColor={color}
          layerCount={layers.length}
          zoomPercent={Math.round(viewport.scale * 100)}
          canUndo={historyMeta.canUndo}
          canRedo={historyMeta.canRedo}
          brushStudioOpen={brushStudioOpen}
          brushLibraryOpen={brushLibraryOpen}
          layersOpen={layersOpen}
          colorOpen={colorOpen}
          symmetryActive={symmetry !== 'off'}
          videosOpen={videosOpen}
          animationAssistOpen={animationAssistEnabled}
          cloudSignedIn={Boolean(cloudUser)}
          onOpenBrushStudio={() => {
            closeAllPopovers();
            if (!isBrushTool(activeTool)) {
              replaceActiveSlotTool(activeBrush);
            }
            setBrushStudioOpen(true);
          }}
          onOpenBrushLibrary={() => {
            const next = !brushLibraryOpen;
            closeAllPopovers();
            setBrushLibraryOpen(next);
          }}
          onToggleLayers={() => {
            const next = !layersOpen;
            closeAllPopovers();
            setLayersOpen(next);
          }}
          onToggleColor={() => {
            const next = !colorOpen;
            closeAllPopovers();
            setColorOpen(next);
          }}
          onStartTransform={() => {
            closeAllPopovers();
            startTransformForLayer(activeLayerIdRef.current);
          }}
          onToggleSymmetry={() => {
            setSymmetry((prev) => {
              const next: SymmetryMode = prev === 'off' ? 'vertical' : 'off';
              showToast(next === 'vertical' ? 'Symmetry · Vertical' : 'Symmetry Off');
              return next;
            });
          }}
          onToggleVideos={() => setVideosOpen((prev) => !prev)}
          onOpenPrecisionTools={() => {
            closeAllPopovers();
            setPrecisionInitialMode('line');
            setPrecisionToolsOpen(true);
          }}
          onOpenTextTool={() => {
            closeAllPopovers();
            setTextToolOpen(true);
          }}
          onToggleAnimationAssist={handleToggleAnimationAssist}
          onOpenTimelapse={() => {
            closeAllPopovers();
            setTimelapseFrames(timelapseRecorderRef.current.getFrames());
            setTimelapseOpen(true);
          }}
          onOpenCloudSync={() => {
            closeAllPopovers();
            setCloudSyncOpen(true);
          }}
          onOpenExport={() => {
            closeAllPopovers();
            setExportOpen(true);
          }}
          collabConnected={Boolean(collabRoomCode)}
          collabUnreadCount={collabUnreadCount}
          onOpenCollab={() => {
            const next = !collabOpen;
            closeAllPopovers();
            setCollabOpen(next);
          }}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onFitCanvas={() => fitCanvasToViewport(canvasSize.width, canvasSize.height)}
        />
      )}

      {/* Calibrated Edge Rulers & Interactive Proportion Scale Caliper */}
      {isLoaded && !transformState && (
        <ProportionRulerOverlay
          ruler={ruler}
          canvasSize={canvasSize}
          viewport={viewport}
          stageRect={{
            left: stageRect.left,
            top: stageRect.top,
            width: stageRect.width,
            height: stageRect.height,
          }}
          liveTipScreen={rulerLiveTip}
          panelsHidden={panelsHidden}
          onUpdateRuler={(partial) => setRuler((prev) => ({ ...prev, ...partial }))}
        />
      )}

      {/* Floating Side-by-Side Reference Compare Window */}
      {reference && reference.visible && reference.mode === 'compare' && (
        <ReferenceCompareWindow
          reference={reference}
          onUpdateReference={handleUpdateReference}
          onSampleColor={(hex) => {
            handleSelectColor(hex);
            showToast(`Picked ${hex}`);
          }}
          onOpenOnlinePoses={() => {
            closeAllPopovers();
            setPoseBrowserOpen(true);
          }}
        />
      )}

      {/* Optional Timed Pose Study Countdown Bar */}
      {poseSession && (poseSession.mode === 'trace' || reference) && (
        <PoseSessionTimerBar
          remainingSeconds={poseSession.remainingSeconds}
          totalSeconds={poseSession.totalSeconds}
          paused={poseSession.paused}
          mode={poseSession.mode}
          loadingNext={poseSession.loadingNext}
          onTogglePause={() =>
            setPoseSession((prev) => (prev ? { ...prev, paused: !prev.paused } : null))
          }
          onNextPose={() => {
            void handleNextSessionPose();
          }}
          onStopSession={() => setPoseSession(null)}
        />
      )}

      {/* Floating / Dockable Art Inspiration Video Player (lazy-mounted to dispose decoders when closed) */}
      {isLoaded && videosOpen && (
        <Suspense fallback={null}>
          <VideoInspirationWindow
            ref={videoPlayerRef}
            open={!transformState && !selectionToolActive && !panelsHidden}
            onClose={() => setVideosOpen(false)}
            onNotify={showToast}
            onStatusChange={setVideoStatus}
            onDockLayoutChange={setVideoDockLayout}
          />
        </Suspense>
      )}

      {/* Interactive Trace Reference On-Canvas Reposition / Pinch-Scale Overlay */}
      {reference &&
        reference.visible &&
        reference.mode === 'trace' &&
        reference.editingOnCanvas && (
          <div
            className="fixed inset-0 z-30 touch-none cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              refEditPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              const pts = Array.from(refEditPointersRef.current.values());
              const r = referenceRef.current;
              if (!r) return;
              if (pts.length === 1) {
                refEditStartRef.current = {
                  x: r.x,
                  y: r.y,
                  scale: r.scale,
                  rotation: r.rotation,
                  midX: pts[0].x,
                  midY: pts[0].y,
                  dist: 1,
                  angle: 0,
                };
              } else if (pts.length >= 2) {
                const midX = (pts[0].x + pts[1].x) * 0.5;
                const midY = (pts[0].y + pts[1].y) * 0.5;
                const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
                const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
                refEditStartRef.current = {
                  x: r.x,
                  y: r.y,
                  scale: r.scale,
                  rotation: r.rotation,
                  midX,
                  midY,
                  dist,
                  angle,
                };
              }
            }}
            onPointerMove={(e) => {
              if (!refEditPointersRef.current.has(e.pointerId) || !refEditStartRef.current) return;
              e.stopPropagation();
              refEditPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              const pts = Array.from(refEditPointersRef.current.values());
              const start = refEditStartRef.current;

              const flipSign = mirrorViewRef.current ? -1 : 1;

              if (pts.length === 1) {
                const d = screenDeltaToCanvasDelta(
                  pts[0].x - start.midX,
                  pts[0].y - start.midY,
                  viewportRef.current
                );
                setReference((prev) =>
                  prev ? { ...prev, x: start.x + d.x * flipSign, y: start.y + d.y } : null
                );
              } else if (pts.length >= 2) {
                const midX = (pts[0].x + pts[1].x) * 0.5;
                const midY = (pts[0].y + pts[1].y) * 0.5;
                const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
                const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
                const d = screenDeltaToCanvasDelta(
                  midX - start.midX,
                  midY - start.midY,
                  viewportRef.current
                );
                const nextScale = clamp(start.scale * (dist / start.dist), 0.1, 4);
                const nextRot = start.rotation + (((angle - start.angle) * 180) / Math.PI) * flipSign;
                setReference((prev) =>
                  prev
                    ? {
                        ...prev,
                        x: start.x + d.x * flipSign,
                        y: start.y + d.y,
                        scale: nextScale,
                        rotation: nextRot,
                      }
                    : null
                );
              }
            }}
            onPointerUp={(e) => {
              refEditPointersRef.current.delete(e.pointerId);
              if (refEditPointersRef.current.size === 0) {
                refEditStartRef.current = null;
                scheduleAutosave();
              }
            }}
            onPointerCancel={(e) => {
              refEditPointersRef.current.delete(e.pointerId);
              if (refEditPointersRef.current.size === 0) {
                refEditStartRef.current = null;
              }
            }}
          >
            <div
              className="fixed top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-white/95 border border-sky-500/40 shadow-xl"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span className="text-xs font-medium text-[#141418] whitespace-nowrap">
                Drag or pinch trace photo
              </span>
              <button
                type="button"
                onClick={handleFitReferenceToCanvas}
                className="min-h-[32px] px-2 rounded-lg bg-black/[0.06] hover:bg-black/[0.12] text-[11px] font-medium text-[#141418]"
              >
                Fit
              </button>
              <button
                type="button"
                onClick={() => handleUpdateReference({ editingOnCanvas: false })}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#E85D3F] text-white text-xs font-semibold flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Done</span>
              </button>
            </div>
          </div>
        )}

      {/* Right-edge assist rail retired: Ref is in Add, Guides are in Layers, Mirror is in Top Menu & Canvas */}

      {/* Floating Layers (+ Hide/Show Toggle Below), Colors & 5-Slot Tool Memory Dock */}
      {!transformState &&
        !selectionToolActive &&
        !textToolOpen &&
        !precisionToolsOpen &&
        !liquifyOpen && (
        <FloatingToolbar
          dockSlots={dockSlots}
          activeSlotIndex={activeSlotIndex}
          blendModeType={toolSettings.blend.blendModeType ?? 'smudge'}
          eraserStyle={toolSettings.eraser.eraserStyle ?? 'hard'}
          color={color}
          previousColor={previousColor}
          recentColors={recentColors}
          panelsHidden={panelsHidden}
          floatingControlsHidden={floatingControlsHidden}
          floatingLayout={floatingLayout}
          layoutEditMode={layoutEditMode}
          selectedLayoutWidget={selectedLayoutWidget}
          snapDockEnabled={snapDockEnabled}
          brushLibraryOpen={brushLibraryOpen}
          colorOpen={colorOpen}
          layersOpen={layersOpen}
          layersCount={layers.length}
          eyedropperActive={eyedropperMode}
          insetLeft={videoDockLeft}
          insetRight={videoDockRight}
          viewportWidth={adaptiveProfile.metrics.width}
          edgeGapPx={adaptiveProfile.metrics.edgeGapPx}
          displayScale={adaptiveProfile.displayScale}
          hideLayersOrb={phoneUnifiedTopBar}
          compactPhone={adaptiveProfile.effectiveMode === 'phone'}
          phoneColorBottomCorner={phoneUnifiedTopBar ? 'bottom-left' : undefined}
          showDryButton={showWetDryButton}
          showFlowPause={activeTool === 'water'}
          hasWetPaint={hasWetPaint}
          wcFlowPaused={wcFlowPaused}
          sPenFingerBlend={interfacePrefs.sPenFingerBlend}
          onToggleSPenFingerBlend={() => {
            const next = !interfacePrefs.sPenFingerBlend;
            handleUpdateInterfacePrefs({ sPenFingerBlend: next });
            showToast(next ? 'Finger Blend · On' : 'Finger Blend · Off');
          }}
          onDryPaint={handleDryPaint}
          onToggleWcFlowPaused={handleToggleWcFlowPaused}
          onTapDockSlot={(slotIdx) => {
            const targetTool = dockSlotsRef.current[slotIdx];
            if (!targetTool) return;
            const wasEyedropper = eyedropperModeRef.current;
            eyedropperModeRef.current = false;
            setEyedropperMode(false);
            setEyedropperLoupe(null);

            const isSameActiveSlot =
              slotIdx === activeSlotIndexRef.current &&
              activeToolRef.current === targetTool &&
              !wasEyedropper;
            activeSlotIndexRef.current = slotIdx;
            setActiveSlotIndex(slotIdx);
            if (isBrushTool(targetTool)) setActiveBrush(targetTool);
            activeToolRef.current = targetTool;
            setActiveTool(targetTool);

            if (isSameActiveSlot) {
              const next = !brushLibraryOpen;
              closeAllPopovers();
              setBrushLibraryOpen(next);
            } else if (brushLibraryOpen) {
              // Keep toolbox open and jump right to the newly tapped slot's tool
              setBrushLibraryOpen(true);
            } else {
              closeAllPopovers();
            }
          }}
          onDoubleTapDockSlot={(slotIdx) => {
            const targetTool = dockSlotsRef.current[slotIdx];
            if (!targetTool) return;
            eyedropperModeRef.current = false;
            setEyedropperMode(false);
            setEyedropperLoupe(null);
            const wasActiveTool = activeToolRef.current === targetTool;
            activeSlotIndexRef.current = slotIdx;
            setActiveSlotIndex(slotIdx);
            if (isBrushTool(targetTool)) setActiveBrush(targetTool);
            activeToolRef.current = targetTool;
            setActiveTool(targetTool);
            closeAllPopovers();
            if (targetTool === 'eraser') {
              const activeLayer = layersRef.current.find(
                (l) => l.id === activeLayerIdRef.current
              );
              if (!activeLayer) return;
              if (activeLayer.kind === 'adjustment') {
                showToast('Select a drawing layer to erase');
                return;
              }
              setPendingEraseLayerConfirm({
                layerId: activeLayer.id,
                layerName: activeLayer.name,
              });
              return;
            }
            const currentSize = toolSettingsRef.current[targetTool]?.size ?? 12;
            const storedAlt = prevAltBrushSizeRef.current[targetTool];
            const nextSize =
              storedAlt !== undefined && Math.abs(storedAlt - currentSize) >= 2
                ? storedAlt
                : currentSize >= 14
                ? 6
                : 24;
            prevAltBrushSizeRef.current[targetTool] = currentSize;
            if (wasActiveTool) {
              handleSizeChange(nextSize);
            } else {
              setToolSettings((prev) => ({
                ...prev,
                [targetTool]: { ...prev[targetTool], size: nextSize },
              }));
            }
            if (interfacePrefsRef.current.sPenHaptics) {
              try {
                navigator.vibrate?.(8);
              } catch {
                // Ignore vibration errors
              }
            }
            const label = TOOL_DESCRIPTIONS[targetTool]?.label ?? targetTool;
            showToast(`${label} · ${Math.round(nextSize)} px`);
          }}
          onToggleEyedropper={() => {
            setEyedropperMode((prev) => {
              const next = !prev;
              if (next) {
                closeAllPopovers();
              } else {
                showToast('Dropper off');
              }
              return next;
            });
          }}
          onStartEyedropperDrag={(pointerId, clientX, clientY) =>
            beginEyedropperSession(pointerId, clientX, clientY, false)
          }
          onToggleLayers={() => {
            const next = !layersOpen;
            closeAllPopovers();
            setLayersOpen(next);
          }}
          onToggleFloatingControlsHidden={() => {
            setFloatingControlsHidden((prev) => {
              const next = !prev;
              if (next) {
                setBrushLibraryOpen(false);
                setDynamicsOpen(false);
                setStabilizerOpen(false);
                setEffectsOpen(false);
                setReferenceOpen(false);
                setOffsetOpen(false);
                setAssistOpen(false);
                setCanvasSetupOpen(false);
                setActionsOpen(false);
                setCopyPasteOpen(false);
                setQuickMenu({ open: false, anchor: null });
              }
              return next;
            });
          }}
          onToggleColor={() => {
            const next = !colorOpen;
            closeAllPopovers();
            setColorOpen(next);
          }}
          onSelectColor={handleSelectColor}
          onTogglePanelsHidden={togglePanelsHidden}
          onSelectLayoutWidget={setSelectedLayoutWidget}
          onUpdateWidgetLayout={handleUpdateWidgetLayout}
        />
      )}

      {/* Interactive Arrange, Dock & Size Editor for Floating Controls */}
      {!transformState && !selectionToolActive && !panelsHidden && (
        <FloatingLayoutEditor
          open={layoutEditMode}
          layout={floatingLayout}
          uiScales={uiScales}
          selectedWidget={selectedLayoutWidget}
          snapEnabled={snapDockEnabled}
          workspaceLayoutMode={interfacePrefs.workspaceLayoutMode ?? 'auto'}
          detectedFormFactorLabel={adaptiveProfile.label}
          desktopStudioRail={interfacePrefs.desktopStudioRail ?? true}
          onSelectWidget={setSelectedLayoutWidget}
          onUpdateWidget={handleUpdateWidgetLayout}
          onApplyScaleToTargets={handleApplyScaleToTargets}
          onApplyStandardPreset={handleApplyStandardLayoutPreset}
          onToggleSnap={() => setSnapDockEnabled((v) => !v)}
          onChangeWorkspaceMode={handleChangeWorkspaceMode}
          onToggleDesktopStudioRail={handleToggleDesktopStudioRail}
          onResetLayout={handleResetFloatingLayout}
          onDone={() => setLayoutEditMode(false)}
        />
      )}

      {/* Procreate-Style Brush Library (Libraries, Sets, Custom Brushes, Pin/Recent, Import/Export) */}
      <BrushLibraryPopover
        open={brushLibraryOpen}
        onClose={() => {
          setBrushLibraryOpen(false);
          pencilCaseSwapSlotIndexRef.current = null;
          setPencilCaseSwapSlotIndex(null);
        }}
        activeTool={activeTool}
        activeBrush={activeBrush}
        activeCustomBrushId={activeCustomBrushId}
        activeSlotIndex={activeSlotIndex}
        isBrushActive={isBrushTool(activeTool)}
        selectionActive={selectionToolActive}
        hasSelection={Boolean(selectionRegion)}
        toolSettings={toolSettings}
        color={color}
        libraries={brushLibraries}
        activeLibraryId={activeLibraryId}
        artistMode={artistMode}
        modeProfile={artistModeProfile}
        swappingSlotKind={
          pencilCaseSwapSlotIndex !== null
            ? pencilCaseSlots[pencilCaseSwapSlotIndex]?.kind
            : undefined
        }
        swappingSlotLabel={
          pencilCaseSwapSlotIndex !== null
            ? pencilCaseSlots[pencilCaseSwapSlotIndex]?.label
            : undefined
        }
        onChangeLibraries={handleChangeBrushLibraries}
        onChangeActiveLibraryId={handleChangeActiveLibraryId}
        onSelectBrush={(brush, stampStyle, presetSettings, variantKey) => {
          setEyedropperMode(false);
          setActiveCustomBrushId(null);
          const nextVariantKey = variantKey ?? null;
          setActiveVariantKey(nextVariantKey);
          const range =
            getVariantSizeRange(nextVariantKey ?? undefined) ??
            (presetSettings?.minSizePx != null && presetSettings?.maxSizePx != null
              ? { minSizePx: presetSettings.minSizePx, maxSizePx: presetSettings.maxSizePx }
              : undefined);
          const rememberedSize = nextVariantKey ? variantSizesRef.current[nextVariantKey] : undefined;
          const resolvedSize = range
            ? typeof rememberedSize === 'number' && Number.isFinite(rememberedSize)
              ? clamp(rememberedSize, range.minSizePx, range.maxSizePx)
              : geometricDefaultSize(range.minSizePx, range.maxSizePx)
            : typeof rememberedSize === 'number' && Number.isFinite(rememberedSize)
            ? rememberedSize
            : presetSettings?.size;
          replaceActiveSlotTool(brush);
          if (presetSettings) {
            setToolSettings((prev) => ({
              ...prev,
              [brush]: {
                ...presetSettings,
                ...(resolvedSize !== undefined ? { size: resolvedSize } : {}),
                ...(range ? { minSizePx: range.minSizePx, maxSizePx: range.maxSizePx } : {}),
              },
            }));
          } else if (stampStyle) {
            setToolSettings((prev) => ({
              ...prev,
              [brush]: {
                ...prev[brush],
                stampStyle,
                ...(resolvedSize !== undefined ? { size: resolvedSize } : {}),
                ...(range ? { minSizePx: range.minSizePx, maxSizePx: range.maxSizePx } : {}),
                ...(brush === 'airbrush'
                  ? {
                      nozzleMode:
                        stampStyle === 'flat'
                          ? 'mist'
                          : stampStyle === 'textured'
                          ? 'spatter'
                          : 'cone',
                    }
                  : {}),
              },
            }));
          }
          assignBrushToActivePencilSlot({
            label: TOOL_DESCRIPTIONS[brush]?.label ?? brush,
            kind: 'brush',
            brushTool: brush,
            stampStyle,
          });
        }}
        onSelectCustomBrush={(preset) => {
          setEyedropperMode(false);
          setActiveVariantKey(null);
          if (preset.settings.shaderParams?.tipImageDataUrl) {
            preloadCustomBrushTip(preset.settings.shaderParams.tipImageDataUrl);
          }
          setActiveCustomBrushId(preset.id);
          replaceActiveSlotTool(preset.baseTool);
          assignBrushToActivePencilSlot({
            label: preset.name,
            kind: 'custom',
            brushTool: preset.baseTool,
            customBrushId: preset.id,
          });
        }}
        onResetBuiltInBrush={handleResetBuiltInBrush}
        onSelectUtilityTool={(tool, options) => {
          setEyedropperMode(false);
          setActiveCustomBrushId(null);
          replaceActiveSlotTool(tool);
          if (tool === 'blend' && options?.blendModeType) {
            const nextMode = options.blendModeType;
            const vKey = `blend:${nextMode}`;
            setActiveVariantKey(vKey);
            const range = getVariantSizeRange(vKey);
            const rememberedSize = variantSizesRef.current[vKey];
            const resolvedSize = range
              ? typeof rememberedSize === 'number' && Number.isFinite(rememberedSize)
                ? clamp(rememberedSize, range.minSizePx, range.maxSizePx)
                : geometricDefaultSize(range.minSizePx, range.maxSizePx)
              : undefined;
            const blendPresetOverrides =
              nextMode === 'watercolor'
                ? {
                    opacity: 0.74,
                    smoothing: 0.36,
                    shaderParams: {
                      ...DEFAULT_BRUSH_SHADER_PARAMS,
                      hardness: 0.16,
                      grainTextureId: 'coldPressWatercolor' as const,
                      grainDepth: 0.38,
                      spacing: 0.05,
                    },
                  }
                : nextMode === 'grain'
                ? {
                    opacity: 0.8,
                    smoothing: 0.06,
                    shaderParams: {
                      ...DEFAULT_BRUSH_SHADER_PARAMS,
                      grainTextureId: 'coldPressWatercolor' as const,
                      grainDepth: 0.85,
                      grainContrast: 1.65,
                      spacing: 0.06,
                    },
                  }
                : nextMode === 'soften'
                ? {
                    opacity: 0.78,
                    smoothing: 0.28,
                    shaderParams: {
                      ...DEFAULT_BRUSH_SHADER_PARAMS,
                      hardness: 0.12,
                      grainDepth: 0,
                      spacing: 0.04,
                    },
                  }
                : nextMode === 'stipple'
                ? {
                    opacity: 0.84,
                    smoothing: 0.08,
                    shaderParams: {
                      ...DEFAULT_BRUSH_SHADER_PARAMS,
                      hardness: 0.72,
                      grainDepth: 0,
                      spacing: 0.1,
                    },
                  }
                : {
                    opacity: 0.82,
                    smoothing: 0.34,
                    blendPressure: 0.82,
                    shaderParams: {
                      ...DEFAULT_BRUSH_SHADER_PARAMS,
                      hardness: 0.36,
                      grainDepth: 0,
                      spacing: 0.04,
                    },
                  };
            setToolSettings((prev) => ({
              ...prev,
              blend: {
                ...prev.blend,
                blendModeType: nextMode,
                ...blendPresetOverrides,
                ...(resolvedSize !== undefined ? { size: resolvedSize } : {}),
                ...(range ? { minSizePx: range.minSizePx, maxSizePx: range.maxSizePx } : {}),
              },
            }));
            assignBrushToActivePencilSlot({
              label:
                nextMode === 'watercolor'
                  ? 'Water Blend'
                  : nextMode === 'soften'
                  ? 'Blur'
                  : nextMode === 'stipple'
                  ? 'Stipple'
                  : nextMode === 'grain'
                  ? 'Grain Smudge'
                  : 'Smudge',
              kind: 'blend',
              blendModeType: nextMode,
            });
            showToast(
              nextMode === 'watercolor'
                ? 'Blend · Water Blend'
                : nextMode === 'soften'
                ? 'Blend · Blur'
                : nextMode === 'stipple'
                ? 'Blend · Stipple'
                : nextMode === 'grain'
                ? 'Blend · Grain'
                : 'Blend · Smudge'
            );
          } else if (tool === 'eraser' && options?.eraserStyle) {
            setActiveVariantKey(null);
            const nextStyle = options.eraserStyle;
            setToolSettings((prev) => ({
              ...prev,
              eraser: {
                ...prev.eraser,
                eraserStyle: nextStyle,
              },
            }));
            const preset = ERASER_STYLE_PRESETS.find((p) => p.id === nextStyle);
            assignBrushToActivePencilSlot({
              label: preset ? preset.label : 'Eraser',
              kind: 'eraser',
              eraserStyle: nextStyle,
            });
            showToast(`Eraser · ${preset ? preset.label : nextStyle}`);
          } else {
            setActiveVariantKey(null);
          }
        }}
        onSelectSelectionTool={() => {
          setEyedropperMode(false);
          handleToggleSelectionTool();
        }}
        onOpenAdvanced={(tool, customBrush) => {
          setEyedropperMode(false);
          if (customBrush) {
            setActiveCustomBrushId(customBrush.id);
            replaceActiveSlotTool(customBrush.baseTool);
          } else {
            setActiveCustomBrushId(null);
            replaceActiveSlotTool(tool);
          }
          closeAllPopovers();
          setDynamicsOpen(true);
        }}
        onOpenBrushStudio={(brush, customBrush) => {
          setEyedropperMode(false);
          if (customBrush) {
            if (customBrush.settings.shaderParams?.tipImageDataUrl) {
              preloadCustomBrushTip(customBrush.settings.shaderParams.tipImageDataUrl);
            }
            setActiveCustomBrushId(customBrush.id);
            replaceActiveSlotTool(customBrush.baseTool);
          } else {
            setActiveCustomBrushId(null);
            replaceActiveSlotTool(brush);
          }
          closeAllPopovers();
          setBrushStudioOpen(true);
        }}
        onCreateNewBrushInStudio={() => {
          setEyedropperMode(false);
          closeAllPopovers();
          if (!isBrushTool(activeTool)) {
            replaceActiveSlotTool(activeBrush);
          }
          setBrushStudioOpen(true);
        }}
        onOpenPhotoTipCreator={() => {
          setEyedropperMode(false);
          closeAllPopovers();
          setPhotoTipCreatorOpen(true);
        }}
        onOpenOnlineBrushes={() => {
          setOnlineBrushesInitialTab('library');
          setOnlineBrushesOpen(true);
        }}
        onOpenCc0Brushes={() => {
          setOnlineBrushesInitialTab('cc0');
          closeAllPopovers();
          setOnlineBrushesOpen(true);
        }}
        detectedBrushCount={detectedBrushFiles.length}
        onShowToast={showToast}
      />

      {photoTipCreatorOpen && (
        <Suspense fallback={null}>
          <TipGrainCreatorModal
            open={photoTipCreatorOpen}
            initialMode="tip"
            initialSource="digital"
            brushTool={isBrushTool(activeTool) ? activeTool : activeBrush}
            currentSettings={effectiveToolSettings[isBrushTool(activeTool) ? activeTool : activeBrush]}
            activeColor={color}
            onClose={() => setPhotoTipCreatorOpen(false)}
            onSaveTip={(tipName, dataUrl) => {
              preloadCustomBrushTip(dataUrl);
              const target = isBrushTool(activeTool) ? activeTool : activeBrush;
              setToolSettings((prev) => ({
                ...prev,
                [target]: {
                  ...prev[target],
                  shaderParams: {
                    ...DEFAULT_BRUSH_SHADER_PARAMS,
                    ...(prev[target]?.shaderParams ?? {}),
                    enabled: true,
                    tipShape: 'custom',
                    proceduralTipId: undefined,
                    tipImageDataUrl: dataUrl,
                    tipSourceName: tipName,
                  },
                },
              }));
              setPhotoTipCreatorOpen(false);
              replaceActiveSlotTool(target);
              setBrushStudioOpen(true);
              showToast(`Applied photo tip "${tipName}"`);
            }}
            onSaveGrain={(grainName, dataUrl) => {
              preloadCustomBrushTip(dataUrl);
              const target = isBrushTool(activeTool) ? activeTool : activeBrush;
              setToolSettings((prev) => ({
                ...prev,
                [target]: {
                  ...prev[target],
                  shaderParams: {
                    ...DEFAULT_BRUSH_SHADER_PARAMS,
                    ...(prev[target]?.shaderParams ?? {}),
                    enabled: true,
                    grainTextureId: undefined,
                    grainImageDataUrl: dataUrl,
                    grainDepth: Math.max(prev[target]?.shaderParams?.grainDepth ?? 0.35, 0.35),
                  },
                },
              }));
              setPhotoTipCreatorOpen(false);
              replaceActiveSlotTool(target);
              setBrushStudioOpen(true);
              showToast(`Applied seamless grain "${grainName}"`);
            }}
            onShowToast={showToast}
          />
        </Suspense>
      )}

      {/* Color Wheel, Recent Colors, Color Naming & Accessible Color Cards */}
      <ColorPickerPopover
        open={colorOpen}
        onClose={() => setColorOpen(false)}
        modeProfile={artistModeProfile}
        color={color}
        previousColor={previousColor}
        recentColors={recentColors}
        swatches={swatches}
        colorCardsView={interfacePrefs.colorCardsView}
        spokenFeedback={interfacePrefs.spokenFeedback}
        onToggleColorCardsView={() =>
          handleUpdateInterfacePrefs({ colorCardsView: !interfacePrefs.colorCardsView })
        }
        onChangeColor={handleSelectColor}
        onSwapColors={handleSwapColors}
        onAddSwatch={handleAddSwatch}
        onRemoveSwatch={handleRemoveSwatch}
        multiColorEnabled={currentToolSetting.multiColorEnabled}
        multiColorMode={currentToolSetting.multiColorMode}
        multiColorOrientation={currentToolSetting.multiColorOrientation}
        multiColors={currentToolSetting.multiColors}
        onUpdateMultiColor={(patch) => handleUpdateToolDynamics(patch)}
      />

      {/* Drawing Settings (Brush Studio) */}
      <ToolDynamicsPopover
        open={dynamicsOpen}
        onClose={() => setDynamicsOpen(false)}
        modeProfile={artistModeProfile}
        activeTool={activeTool}
        customBrushName={activeCustomBrush?.name ?? null}
        settings={currentToolSetting}
        color={color}
        onSelectTool={(t) => {
          setEyedropperMode(false);
          setActiveCustomBrushId(null);
          replaceActiveSlotTool(t);
        }}
        onOpenBrushLibrary={() => {
          closeAllPopovers();
          setBrushLibraryOpen(true);
        }}
        onOpenBrushStudio={() => {
          closeAllPopovers();
          setBrushStudioOpen(true);
        }}
        onUpdateSettings={handleUpdateToolDynamics}
        onResetTool={handleResetActiveTool}
        onResetAllTools={handleResetAllTools}
      />

      {/* Phase 4: Interactive Brush Shader Studio (Live Test Pad, Tip Shapes, Grain/Pigment & .ABR) */}
      {brushStudioOpen && (
        <Suspense fallback={null}>
          <BrushStudioModal
            open={brushStudioOpen}
            brushTool={isBrushTool(activeTool) ? activeTool : activeBrush}
            customBrush={activeCustomBrush}
            settings={effectiveToolSettings[isBrushTool(activeTool) ? activeTool : activeBrush]}
            activeColor={color}
            onClose={() => setBrushStudioOpen(false)}
            onUpdateSettings={handleUpdateToolDynamics}
            onSaveAsPreset={handleSaveBrushStudioPreset}
            onImportAbrPresets={handleImportAbrPresets}
            onShowToast={showToast}
          />
        </Suspense>
      )}

      {/* Dedicated StreamLine & Rope Stabilization Quick-Access Popover */}
      <StabilizerPopover
        open={stabilizerOpen}
        onClose={() => setStabilizerOpen(false)}
        activeTool={activeTool}
        streamline={currentToolSetting.streamline ?? 0}
        ropeStabilization={currentToolSetting.ropeStabilization ?? 0}
        stabilizerMode={currentToolSetting.stabilizerMode ?? 'constant'}
        showRopeStabilizer={artistModeProfile.showRopeStabilizer}
        onChangeStreamline={(streamline) => handleUpdateToolDynamics({ streamline })}
        onChangeRope={(ropeStabilization) => handleUpdateToolDynamics({ ropeStabilization })}
        onChangeMode={(stabilizerMode) => {
          handleUpdateToolDynamics({ stabilizerMode });
          showToast(
            stabilizerMode === 'fast-strokes'
              ? 'Stabilizer · Fast Strokes'
              : 'Stabilizer · Constant'
          );
        }}
        onApplyPreset={(streamline, ropeStabilization, label) => {
          handleUpdateToolDynamics({ streamline, ropeStabilization });
          showToast(`Stabilizer · ${label}`);
        }}
        onApplyToAllTools={() => {
          const nextStreamline = currentToolSetting.streamline ?? 0;
          const nextRope = currentToolSetting.ropeStabilization ?? 0;
          const nextMode = currentToolSetting.stabilizerMode ?? 'constant';
          setToolSettings((prev) => {
            const updated = { ...prev };
            (Object.keys(updated) as ToolType[]).forEach((key) => {
              if (key !== 'fill' && key !== 'blend') {
                updated[key] = {
                  ...updated[key],
                  streamline: nextStreamline,
                  ropeStabilization: nextRope,
                  stabilizerMode: nextMode,
                };
              }
            });
            return updated;
          });
          showToast('Stabilizer applied to all brushes');
        }}
        onResetCurrent={() => {
          const def = DEFAULT_TOOL_SETTINGS[activeTool];
          handleUpdateToolDynamics({
            streamline: def.streamline,
            ropeStabilization: def.ropeStabilization ?? 0,
            stabilizerMode: def.stabilizerMode ?? 'constant',
          });
          showToast('Stabilizer reset for current brush');
        }}
      />

      {/* Finger Offset Pointer Settings Popover */}
      <FingerOffsetPopover
        open={offsetOpen}
        onClose={() => setOffsetOpen(false)}
        fingerPointer={fingerPointer}
        brushDiameterPx={currentToolSetting.size * viewport.scale}
        onUpdateFingerPointer={(partial) =>
          setFingerPointer((prev) => ({ ...prev, ...partial }))
        }
      />

      {/* Reference Picture Popover (Trace on Top or Compare Window) */}
      <ReferencePopover
        open={referenceOpen}
        onClose={() => setReferenceOpen(false)}
        reference={reference}
        onUploadFile={handleUploadReferenceFile}
        onOpenOnlinePoses={() => {
          closeAllPopovers();
          setPoseBrowserOpen(true);
        }}
        onUpdateReference={handleUpdateReference}
        onFitReferenceToCanvas={handleFitReferenceToCanvas}
        onStampReferenceToLayer={handleStampReferenceToLayer}
        onRemoveReference={handleRemoveReference}
      />

      {/* Online Pose Archive & Model Settings Browser */}
      {poseBrowserOpen && (
        <Suspense fallback={null}>
          <OnlinePoseBrowserModal
            open={poseBrowserOpen}
            onClose={() => setPoseBrowserOpen(false)}
            settings={poseModelSettings}
            onUpdateSettings={(partial) =>
              setPoseModelSettings((prev) => ({ ...prev, ...partial }))
            }
            onApplyPose={handleApplyOnlinePose}
            onNotify={showToast}
          />
        </Suspense>
      )}

      {/* Canvas & Layer Effects */}
      <EffectsPopover
        open={effectsOpen}
        onClose={() => {
          handlePreviewPixelEffect(null, 'active');
          setEffectsOpen(false);
        }}
        activeLayer={activeLayerObj}
        canUndo={historyMeta.canUndo}
        onUndo={handleUndo}
        onApplyEffect={handleApplyPixelEffect}
        onPreviewEffect={handlePreviewPixelEffect}
        onShowLayer={(layerId) => {
          const target = layersRef.current.find((l) => l.id === layerId);
          if (target && !target.visible) {
            handleToggleLayerVisibility(layerId);
          }
        }}
        onChangeLayerOpacity={handleChangeLayerOpacity}
        onChangeBlendMode={handleChangeBlendMode}
        onOpenLiquify={handleOpenLiquify}
      />

      {/* Dedicated Canvas & Paper Setup Sheet */}
      <CanvasSetupPopover
        open={canvasSetupOpen}
        initialTab={canvasSetupInitialTab}
        onClose={() => setCanvasSetupOpen(false)}
        modeProfile={artistModeProfile}
        canvasSize={canvasSize}
        layersCount={layers.length}
        rasterLayersCount={countRasterLayers(layers)}
        maxRasterLayers={getMaxRasterLayers(canvasSize.width, canvasSize.height)}
        background={background}
        paperTexture={paperTexture}
        paperTextureStrength={paperTextureStrength}
        paperReliefEnabled={paperReliefEnabled}
        paperReliefIntensity={paperReliefIntensity}
        paperReliefOnExport={paperReliefOnExport}
        useCanvasPaperAsBrushGrain={useCanvasPaperAsBrushGrain}
        activeColor={color}
        mirrorView={mirrorView}
        lockRotation={!interfacePrefs.rotateWithPinch}
        lockZoom={interfacePrefs.lockZoom}
        pageAssistEnabled={pageAssistEnabled}
        hasClipboard={hasClipboard}
        hasSelection={Boolean(selectionRegion)}
        guidesActive={guidesActive}
        onChangeBackground={handleChangeBackground}
        onChangePaperTexture={handleChangePaperTexture}
        onChangePaperTextureStrength={handleChangePaperTextureStrength}
        onTogglePaperRelief={(enabled) => {
          paperReliefEnabledRef.current = enabled;
          setPaperReliefEnabled(enabled);
          try {
            localStorage.setItem('atelierPaperReliefEnabled', enabled ? '1' : '0');
          } catch {}
          scheduleComposite();
        }}
        onChangePaperReliefIntensity={(val) => {
          paperReliefIntensityRef.current = val;
          setPaperReliefIntensity(val);
          try {
            localStorage.setItem('atelierPaperReliefIntensity', String(val));
          } catch {}
          scheduleComposite();
        }}
        onTogglePaperReliefOnExport={(enabled) => {
          setPaperReliefOnExport(enabled);
          try {
            localStorage.setItem('atelierPaperReliefOnExport', enabled ? '1' : '0');
          } catch {}
        }}
        onToggleUseCanvasPaperAsBrushGrain={(enabled) => {
          setUseCanvasPaperAsBrushGrain(enabled);
          try {
            localStorage.setItem('atelierUseCanvasPaperGrain', enabled ? '1' : '0');
          } catch {}
          showToast(
            enabled
              ? 'Brushes now sample active canvas paper tooth'
              : 'Brushes now use individual grain textures'
          );
        }}
        onSetupWatercolorPaper={handleSetupWatercolorPaper}
        onOpenGuides={() => {
          closeAllPopovers();
          setAssistOpen(true);
        }}
        onFlipHorizontal={() => flipAllLayers('horizontal')}
        onFlipVertical={() => flipAllLayers('vertical')}
        onToggleMirrorView={handleToggleMirrorView}
        onToggleLockRotation={() => {
          const nextLocked = interfacePrefsRef.current.rotateWithPinch;
          handleUpdateInterfacePrefs({ rotateWithPinch: !nextLocked });
          showToast(nextLocked ? 'Rotation locked' : 'Rotation unlocked');
        }}
        onToggleLockZoom={() => {
          const nextLocked = !interfacePrefsRef.current.lockZoom;
          handleUpdateInterfacePrefs({ lockZoom: nextLocked });
          showToast(nextLocked ? 'Zoom locked' : 'Zoom unlocked');
        }}
        onTogglePageAssist={handleTogglePageAssist}
        onCut={handleCut}
        onCopy={handleCopy}
        onCopyCanvas={handleCopyCanvas}
        onPaste={handlePaste}
        onQuickExportPng={handleQuickExportPng}
        onOpenExportModal={() => setExportOpen(true)}
        onUpscaleCanvas2x={handleUpscaleCanvas2x}
      />

      {/* Guides, Proportion Ruler & Perspective */}
      <CanvasActionsPopover
        open={assistOpen}
        cleanMode={cleanMode}
        onClose={() => setAssistOpen(false)}
        ruler={ruler}
        symmetry={symmetry}
        perspective={perspective}
        showGrid={showGrid}
        mirrorView={mirrorView}
        quickShapeEnabled={quickShapeEnabled}
        onUpdateRuler={(partial) => setRuler((prev) => ({ ...prev, ...partial }))}
        onResetRulerCenter={handleResetRulerCenter}
        onChangeSymmetry={(mode) => {
          setSymmetry(mode);
          showToast(mode === 'off' ? 'Symmetry off' : `Symmetry · ${mode}`);
        }}
        onUpdatePerspective={(partial) => {
          setPerspective((prev) => {
            const next = { ...prev, ...partial };
            if (partial.mode && partial.mode !== prev.mode) {
              if (partial.mode === '1pt') {
                next.vp1 = { x: 0.5, y: prev.horizonY };
              } else if (partial.mode === '2pt' || partial.mode === '3pt') {
                next.vp1 = { x: 0.14, y: prev.horizonY };
                next.vp2 = { x: 0.86, y: prev.horizonY };
                next.vp3 = { x: 0.5, y: 0.96 };
              }
              showToast(
                partial.mode === 'off'
                  ? 'Perspective guides off'
                  : `Perspective · ${partial.mode.toUpperCase()}`
              );
            }
            return next;
          });
        }}
        onResetPerspectivePoints={() => {
          setPerspective((prev) => ({
            ...prev,
            horizonY: 0.48,
            vp1: prev.mode === '1pt' ? { x: 0.5, y: 0.48 } : { x: 0.14, y: 0.48 },
            vp2: { x: 0.86, y: 0.48 },
            vp3: { x: 0.5, y: 0.96 },
          }));
          showToast('Vanishing points reset');
        }}
        onToggleGrid={() => setShowGrid((v) => !v)}
        onToggleMirrorView={handleToggleMirrorView}
        onToggleQuickShape={() => {
          setQuickShapeEnabled((prev) => {
            const next = !prev;
            showToast(next ? 'Shape Complete on' : 'Shape Complete off');
            return next;
          });
        }}
      />

      {/* Layers Panel */}
      <LayersPanel
        open={layersOpen}
        onClose={() => setLayersOpen(false)}
        modeProfile={artistModeProfile}
        cleanMode={cleanMode}
        layers={layers}
        maxRasterLayers={getMaxRasterLayers(canvasSize.width, canvasSize.height)}
        activeLayerId={activeLayerId}
        background={background}
        activeColor={color}
        layerCanvases={layerCanvasesRef}
        thumbnailVersion={thumbnailVersion}
        onSelectLayer={setActiveLayerId}
        onAddLayer={handleAddLayer}
        onDuplicateLayer={handleDuplicateLayer}
        onTransformLayer={startTransformForLayer}
        onFlipLayer={handleFlipLayer}
        onMergeDownLayer={handleMergeDownLayer}
        onMergeLayers={handleMergeLayers}
        onMergeVisibleLayers={handleMergeVisibleLayers}
        onToggleVisibility={handleToggleLayerVisibility}
        soloLayerId={soloLayerState?.layerId ?? null}
        onToggleSoloLayer={handleToggleSoloLayer}
        onToggleAlphaLock={handleToggleAlphaLock}
        onToggleClippingMask={handleToggleClippingMask}
        onChangeBlendMode={handleChangeBlendMode}
        onReorderLayer={handleReorderLayer}
        onUndo={handleUndo}
        onDeleteLayer={handleDeleteLayer}
        onClearLayer={handleClearLayer}
        onRenameLayer={handleRenameLayer}
        onChangeLayerOpacity={handleChangeLayerOpacity}
        onOpenEffects={(layerId) => {
          if (layerId) setActiveLayerId(layerId);
          closeAllPopovers();
          setEffectsOpen(true);
        }}
        layerGroups={layerGroups}
        editingGroupMaskId={editingGroupMaskId}
        onAddAdjustmentLayer={handleAddAdjustmentLayer}
        onEditAdjustmentLayer={(id) => {
          setLayersOpen(false);
          setEditingAdjustmentLayerId(id);
        }}
        onCreateGroupFromLayer={handleCreateGroupFromLayer}
        onToggleGroupCollapsed={handleToggleGroupCollapsed}
        onToggleGroupVisibility={handleToggleGroupVisibility}
        onToggleGroupMask={handleToggleGroupMask}
        onInvertGroupMask={handleInvertGroupMask}
        onEditGroupMask={handleEditGroupMask}
        onUngroup={handleUngroup}
        onAssignLayerGroup={handleAssignLayerGroup}
        onAddVectorLayer={handleAddVectorLayer}
        onScaleVectorStrokeWidth={handleScaleVectorStrokeWidth}
        onRecolorVectorLayer={handleRecolorVectorLayer}
        onRasterizeVectorLayer={handleRasterizeVectorLayer}
        onExportVectorSvg={(layerId) => handleExportSvg(undefined, false, layerId)}
      />

      {/* Phase 2: Live GPU-Shader Adjustment Layer Editor */}
      <AdjustmentLayerEditor
        open={editingAdjustmentLayerId !== null}
        layer={layers.find((l) => l.id === editingAdjustmentLayerId) ?? null}
        onClose={() => setEditingAdjustmentLayerId(null)}
        onUpdateAdjustment={handleUpdateAdjustmentLayer}
        onChangeOpacity={handleChangeLayerOpacity}
        onToggleClip={handleToggleClippingMask}
        canClip={
          editingAdjustmentLayerId !== null &&
          layers.findIndex((l) => l.id === editingAdjustmentLayerId) > 0
        }
      />

      {/* Phase 2: Floating True Group Mask Painting Mode Banner */}
      <AnimatePresence>
        {editingGroupMaskId && (
          <motion.div
            key="group-mask-edit-bar"
            {...getPanelMotionProps('top')}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed top-[max(14px,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-16px)] flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-full bg-white/95 border border-[#E85D3F]/45 shadow-2xl overflow-x-auto no-scrollbar"
          >
            <span className="text-[11px] sm:text-[11.5px] font-semibold text-[#141418] pl-1.5 pr-1 truncate max-w-[84px] sm:max-w-[160px] shrink-0">
              {layerGroups.find((g) => g.id === editingGroupMaskId)?.name ?? 'Group'} Mask
            </span>
            <div className="flex items-center p-0.5 rounded-full bg-black/[0.05] border border-black/10 shrink-0">
              <button
                type="button"
                onClick={() => setGroupMaskPaintMode('hide')}
                className={`min-h-[34px] px-2.5 rounded-full text-[11px] font-semibold transition whitespace-nowrap ${
                  groupMaskPaintMode === 'hide'
                    ? 'bg-[#E85D3F] text-white'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                Hide
              </button>
              <button
                type="button"
                onClick={() => setGroupMaskPaintMode('reveal')}
                className={`min-h-[34px] px-2.5 rounded-full text-[11px] font-semibold transition whitespace-nowrap ${
                  groupMaskPaintMode === 'reveal'
                    ? 'bg-[#E85D3F] text-white'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                Reveal
              </button>
            </div>
            <button
              type="button"
              onClick={() => handleInvertGroupMask(editingGroupMaskId)}
              title="Invert group mask"
              aria-label="Invert group mask"
              className="min-w-[34px] min-h-[34px] sm:min-w-[36px] sm:min-h-[36px] rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#141418] flex items-center justify-center transition shrink-0"
            >
              <Contrast className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleResetGroupMask(editingGroupMaskId)}
              title="Reset group mask to full reveal"
              aria-label="Reset group mask"
              className="min-w-[34px] min-h-[34px] sm:min-w-[36px] sm:min-h-[36px] rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#141418] flex items-center justify-center transition shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleEditGroupMask(null)}
              className="min-h-[34px] sm:min-h-[36px] px-2.5 sm:px-3 rounded-full bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1 transition active:scale-95 whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Streamlined 4-Tab Studio Settings (Layout, Gestures, S Pen, Access) */}
      <ActionsPopover
        open={actionsOpen}
        initialTab={actionsInitialTab}
        onClose={() => setActionsOpen(false)}
        artistMode={artistMode}
        modeProfile={artistModeProfile}
        adaptiveProfile={adaptiveProfile}
        cleanMode={cleanMode}
        onToggleCleanMode={() => {
          setCleanMode((prev) => {
            const next = !prev;
            saveCleanMode(next);
            showToast(next ? 'Clean Mode on' : 'All tools shown');
            return next;
          });
        }}
        onChangeArtistMode={handleChangeArtistMode}
        fingerPointerEnabled={fingerPointer.enabled}
        prefs={interfacePrefs}
        onOpenFingerOffset={() => setOffsetOpen(true)}
        onOpenLayoutEditor={() => handleEnterLayoutEditMode('layers')}
        onUpdatePrefs={handleUpdateInterfacePrefs}
        onOpenHelpGuide={() => {
          closeAllPopovers();
          setHelpGuideOpen(true);
        }}
        onOpenFeedback={() => {
          closeAllPopovers();
          setFeedbackOpen(true);
        }}
        availableUpdate={availableUpdate}
        updateChecking={updateChecking}
        updateStatusMessage={updateStatusMessage}
        onCheckForUpdates={(repoOverride) => {
          void runUpdateCheck(true, repoOverride);
        }}
      />

      {/* Complete Searchable Help Guide Covering Every Studio Function */}
      {helpGuideOpen && (
        <Suspense fallback={null}>
          <HelpGuideModal open={helpGuideOpen} onClose={() => setHelpGuideOpen(false)} />
        </Suspense>
      )}

      {/* In-App Feedback Questionnaire & Strictly In-App Canvas Capture */}
      {feedbackOpen && (
        <Suspense fallback={null}>
          <FeedbackModal
            open={feedbackOpen}
            onClose={() => setFeedbackOpen(false)}
            user={cloudUser}
            appContextSummary={feedbackContextSummary}
            onCaptureInAppScreen={handleCaptureInAppFeedbackScreen}
            onShowToast={showToast}
          />
        </Suspense>
      )}

      {/* Procreate Pocket Page Assist Multi-Page Sketchbook & Storyboard Bar (lazy-mounted) */}
      {pageAssistEnabled && (
        <Suspense fallback={null}>
          <PageAssistBar
            open={
              !panelsHidden &&
              !floatingControlsHidden &&
              !transformState &&
              !selectionToolActive &&
              !textToolOpen &&
              !precisionToolsOpen &&
              !liquifyOpen
            }
            layers={layers}
            maxPages={getMaxRasterLayers(canvasSize.width, canvasSize.height)}
            activeLayerId={activeLayerId}
            background={background}
            layerCanvases={layerCanvasesRef}
            thumbnailVersion={thumbnailVersion}
            bgPinned={pageAssistBgPinned}
            fgPinned={pageAssistFgPinned}
            onionSkin={pageAssistOnionSkin}
            onSelectPage={handleSelectPageAssistPage}
            onAddPage={handleAddPageAssistPage}
            onDuplicatePage={handleDuplicatePageAssistPage}
            onDeletePage={handleDeletePageAssistPage}
            onToggleBgPin={handleTogglePageAssistBgPin}
            onToggleFgPin={handleTogglePageAssistFgPin}
            onToggleOnionSkin={handleTogglePageAssistOnionSkin}
            insetLeft={videoDockLeft}
            insetRight={videoDockRight}
            onClose={handleTogglePageAssist}
          />
        </Suspense>
      )}

      {/* Animation Assist Timeline Bar & Multi-Frame Onion Skinning (lazy-mounted) */}
      {animationAssistEnabled && (
        <Suspense fallback={null}>
          <AnimationAssistBar
            open={
              !panelsHidden &&
              !floatingControlsHidden &&
              !transformState &&
              !selectionToolActive &&
              !textToolOpen &&
              !precisionToolsOpen &&
              !liquifyOpen
            }
            layers={layers}
            activeLayerId={activeLayerId}
            background={background}
            canvasWidth={canvasSize.width}
            canvasHeight={canvasSize.height}
            layerCanvases={layerCanvasesRef}
            thumbnailVersion={thumbnailVersion}
            onionConfig={animationOnion}
            bgPinned={animationBgPinned}
            insetLeft={videoDockLeft}
            insetRight={videoDockRight}
            onSelectFrame={handleSelectAnimationFrame}
            onAddFrame={handleAddAnimationFrame}
            onDuplicateFrame={handleDuplicateAnimationFrame}
            onDeleteFrame={handleDeleteAnimationFrame}
            onClearFrame={handleClearLayer}
            onReorderFrame={handleReorderLayer}
            onReverseFrames={handleReverseAnimationFrames}
            onChangeOnionConfig={handleChangeAnimationOnion}
            onToggleBgPin={handleToggleAnimationBgPin}
            onPlaybackEffect={setAnimationPlaybackEffect}
            onNotify={showToast}
            onClose={handleToggleAnimationAssist}
          />
        </Suspense>
      )}

      {/* Interactive Text Tool Overlay (Live Preview, Drag Placement & Typography Controls) */}
      {textToolOpen && (
        <TextToolOverlay
          open={textToolOpen}
          activeColor={color}
          canvasSize={canvasSize}
          viewport={viewport}
          stageRect={{
            left: stageRect.left,
            top: stageRect.top,
            width: stageRect.width,
            height: stageRect.height,
          }}
          insetLeft={videoDockLeft}
          insetRight={videoDockRight}
          onStampText={handleStampText}
          onCancel={() => setTextToolOpen(false)}
        />
      )}

      {/* Photoshop-Style Precision Tools (Line, Curvature Pen/Curve, Rect, Ellipse, Polygon/Star, Gradient) */}
      {precisionToolsOpen && (
        <PrecisionToolsOverlay
          open={precisionToolsOpen}
          initialMode={precisionInitialMode}
          activeColor={color}
          secondaryColor={previousColor}
          canvasSize={canvasSize}
          viewport={viewport}
          stageRect={{
            left: stageRect.left,
            top: stageRect.top,
            width: stageRect.width,
            height: stageRect.height,
          }}
          mirrorView={mirrorView}
          canUndo={historyMeta.canUndo}
          insetLeft={videoDockLeft}
          insetRight={videoDockRight}
          onStampGeometry={handleStampPrecisionGeometry}
          onUndo={handleUndo}
          onClose={() => setPrecisionToolsOpen(false)}
        />
      )}

      {/* Time-Lapse Replay Theater & MP4 Video Export (lazy-mounted) */}
      {timelapseOpen && (
        <Suspense fallback={null}>
          <TimelapseModal
            open={timelapseOpen}
            frames={timelapseFrames}
            recordingEnabled={timelapseRecording}
            artworkTitle={artworkTitle}
            canvasWidth={canvasSize.width}
            canvasHeight={canvasSize.height}
            onToggleRecording={() => {
              setTimelapseRecording((prev) => {
                const next = !prev;
                timelapseRecordingRef.current = next;
                showToast(next ? 'Time-lapse recording resumed' : 'Time-lapse recording paused');
                return next;
              });
            }}
            onCaptureSnapshotNow={() => {
              captureTimelapseSnapshot(true);
              showToast('Captured time-lapse frame');
            }}
            onClearRecording={handleClearTimelapse}
            onNotify={showToast}
            onClose={() => setTimelapseOpen(false)}
          />
        </Suspense>
      )}

      {/* Atelier Cloud Sync (Google Sign-In + Multi-Layer Firestore Backup & Swatches) */}
      {cloudSyncOpen && (
        <Suspense fallback={null}>
          <CloudSyncModal
            open={cloudSyncOpen}
            user={cloudUser}
            authReady={cloudAuthReady}
            currentTitle={artworkTitle}
            currentLayerCount={layers.length}
            currentSwatches={swatches}
            preferredBrush={activeBrush}
            onSyncCurrentArtwork={handleSyncCurrentArtwork}
            onImportCloudArtwork={handleImportCloudArtwork}
            onApplySyncedSwatches={handleApplySyncedSwatches}
            onNotify={showToast}
            onClose={() => setCloudSyncOpen(false)}
          />
        </Suspense>
      )}

      {/* Interactive Liquify Warp Studio (lazy-mounted so warp grids & snapshots dispose on close) */}
      {liquifyOpen && (
        <Suspense fallback={null}>
          <LiquifyOverlay
            open={liquifyOpen}
            layerName={activeLayerObj?.name ?? 'Active Layer'}
            targetCanvas={layerCanvasesRef.current.get(activeLayerId) ?? null}
            canvasSize={canvasSize}
            viewport={viewport}
            stageRect={{
              left: stageRect.left,
              top: stageRect.top,
              width: stageRect.width,
              height: stageRect.height,
            }}
            insetLeft={videoDockLeft}
            insetRight={videoDockRight}
            onPreviewUpdated={() => {
              stackCacheVersionRef.current += 1;
              scheduleComposite();
            }}
            onApply={handleApplyLiquify}
            onCancel={() => setLiquifyOpen(false)}
          />
        </Suspense>
      )}

      {/* Sketch Spark Art Prompts, Mood Palettes & Optional Floating Warm-Up Timer */}
      {activeSketchSession &&
        !panelsHidden &&
        !floatingControlsHidden &&
        !transformState &&
        !selectionToolActive &&
        !textToolOpen &&
        !precisionToolsOpen &&
        !liquifyOpen &&
        !editingGroupMaskId && (
          <Suspense fallback={null}>
            <SketchTimerPill
              session={activeSketchSession}
              insetLeft={videoDockLeft}
              insetRight={videoDockRight}
              onToggleRun={() =>
                setActiveSketchSession((prev) =>
                  prev ? { ...prev, running: !prev.running } : prev
                )
              }
              onResetTimer={() =>
                setActiveSketchSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        remainingSec: prev.durationSec,
                        running: true,
                        completed: false,
                      }
                    : prev
                )
              }
              onOpenModal={() => {
                closeAllPopovers();
                setSketchSparkOpen(true);
              }}
              onDismiss={() => setActiveSketchSession(null)}
            />
          </Suspense>
        )}

      {sketchSparkOpen && (
        <Suspense fallback={null}>
          <SketchSparkModal
            open={sketchSparkOpen}
            activeSession={activeSketchSession}
            onClose={() => setSketchSparkOpen(false)}
            onPickColor={(hex) => {
              handleSelectColor(hex);
              showToast('Color ready on brush');
            }}
            onLoadPalette={handleLoadPromptPalette}
            onStartSession={(prompt: SketchPromptCard, durationMinutes: number) => {
              const durationSec = Math.max(0, Math.round(durationMinutes * 60));
              setActiveSketchSession({
                prompt,
                durationSec,
                remainingSec: durationSec,
                running: durationSec > 0,
                completed: false,
              });
              showToast(
                durationMinutes > 0
                  ? `${durationMinutes}m sketch started — ${prompt.title}`
                  : `Prompt pinned — ${prompt.title}`
              );
            }}
            onClearSession={() => {
              setActiveSketchSession(null);
              showToast('Sketch session ended');
            }}
          />
        </Suspense>
      )}

      {/* Procreate Radial QuickMenu */}
      <QuickMenuOverlay
        open={quickMenu.open}
        anchor={quickMenu.anchor}
        cleanMode={cleanMode}
        modeProfile={artistModeProfile}
        hasClipboard={hasClipboard}
        hasWetPaint={hasWetPaint}
        floatingControlsHidden={floatingControlsHidden}
        ropeStabilization={currentToolSetting.ropeStabilization ?? 0}
        selectionActive={selectionToolActive}
        mirrorView={mirrorView}
        lockRotation={!interfacePrefs.rotateWithPinch}
        lockZoom={interfacePrefs.lockZoom}
        valueCheckMode={valueCheckMode}
        referenceVisible={Boolean(reference && reference.visible)}
        pageAssistEnabled={pageAssistEnabled}
        animationAssistEnabled={animationAssistEnabled}
        videosOpen={videosOpen}
        sketchSparkActive={Boolean(activeSketchSession)}
        zoomPercent={zoomPercent}
        onClose={() => setQuickMenu({ open: false, anchor: null })}
        onOpenStabilizer={() => {
          closeAllPopovers();
          setStabilizerOpen(true);
        }}
        onToggleSelection={handleToggleSelectionTool}
        onToggleFloatingControlsHidden={() => setFloatingControlsHidden((prev) => !prev)}
        onDryPaint={handleDryPaint}
        onCopy={handleCopy}
        onPaste={handlePaste}
        onAddPhotoLayer={(file) => {
          setQuickMenu({ open: false, anchor: null });
          handleInsertPhotoLayer(file);
        }}
        onOpenCanvasSetup={(tab) => {
          closeAllPopovers();
          setCanvasSetupInitialTab(tab);
          setCanvasSetupOpen(true);
        }}
        onFitScreen={() => {
          setQuickMenu({ open: false, anchor: null });
          fitCanvasToViewport(canvasSize.width, canvasSize.height);
        }}
        onToggleMirrorView={() => {
          setQuickMenu({ open: false, anchor: null });
          handleToggleMirrorView();
        }}
        onToggleLockRotation={() => {
          const nextLocked = interfacePrefsRef.current.rotateWithPinch;
          handleUpdateInterfacePrefs({ rotateWithPinch: !nextLocked });
          showToast(nextLocked ? 'Rotation locked' : 'Rotation unlocked');
        }}
        onToggleLockZoom={() => {
          const nextLocked = !interfacePrefsRef.current.lockZoom;
          handleUpdateInterfacePrefs({ lockZoom: nextLocked });
          showToast(nextLocked ? 'Zoom locked' : 'Zoom unlocked');
        }}
        onToggleValueCheck={() => {
          setQuickMenu({ open: false, anchor: null });
          handleToggleValueCheck();
        }}
        onTogglePageAssist={handleTogglePageAssist}
        onOpenReference={() => {
          closeAllPopovers();
          setReferenceOpen(true);
        }}
        onOpenTextTool={() => {
          closeAllPopovers();
          setTextToolOpen(true);
        }}
        onOpenPrecisionTools={(initialMode) => {
          closeAllPopovers();
          setPrecisionInitialMode(initialMode ?? 'line');
          setPrecisionToolsOpen(true);
        }}
        onOpenEffects={() => {
          closeAllPopovers();
          setEffectsOpen(true);
        }}
        onOpenLiquify={handleOpenLiquify}
        onOpenSketchSpark={() => {
          closeAllPopovers();
          setSketchSparkOpen(true);
        }}
        onToggleVideos={() => setVideosOpen((prev) => !prev)}
        onOpenTimelapse={() => {
          closeAllPopovers();
          setTimelapseFrames(timelapseRecorderRef.current.getFrames());
          setTimelapseOpen(true);
        }}
        onToggleAnimationAssist={() => {
          setQuickMenu({ open: false, anchor: null });
          handleToggleAnimationAssist();
        }}
      />

      {/* Procreate Three-Finger Swipe Down Copy & Paste Menu */}
      <CopyPasteMenuOverlay
        open={copyPasteOpen}
        hasClipboard={hasClipboard}
        hasSelection={Boolean(selectionRegion)}
        onClose={() => setCopyPasteOpen(false)}
        onCut={handleCut}
        onCopy={handleCopy}
        onCopyAll={handleCopyCanvas}
        onDuplicate={handleDuplicateSelectionOrLayer}
        onCutAndPaste={handleCutAndPaste}
        onPaste={handlePaste}
      />

      {/* Procreate Multi-Artwork Gallery */}
      {galleryOpen && (
        <Suspense fallback={null}>
          <GalleryModal
            open={galleryOpen}
            initialNewCanvas={galleryInitialNewPresets}
            cleanMode={cleanMode}
            artworks={galleryArtworks}
            activeArtworkId={artworkId}
            folderSync={folderSync}
            onClose={() => {
              awaitingFirstCanvasSelectionRef.current = false;
              setGalleryInitialNewPresets(false);
              setGalleryOpen(false);
            }}
            onOpenArtwork={handleOpenArtworkFromGallery}
            onCreateArtwork={handleCreateGalleryArtwork}
            onDuplicateArtwork={handleDuplicateGalleryArtwork}
            onRenameArtwork={handleRenameGalleryArtwork}
            onDeleteArtwork={handleDeleteGalleryArtwork}
            onRestoreArtwork={handleRestoreGalleryArtwork}
            onPermanentlyDeleteArtwork={handlePermanentlyDeleteGalleryArtwork}
            onEmptyTrash={handleEmptyGalleryTrash}
            onImportPsdFile={handleImportPsdFile}
            onImportOpenPackageFile={handleImportOpenPackageFile}
            onConnectSyncFolder={handleConnectSyncFolder}
            onSyncNowToFolder={handleSyncNowToFolder}
            onDisconnectSyncFolder={handleDisconnectSyncFolder}
          />
        </Suspense>
      )}

      {/* Procreate Single Touch Gestures Companion (Accessibility Floating Window) */}
      <SingleTouchCompanion
        open={interfacePrefs.singleTouchCompanion}
        panModeActive={singleTouchPanMode}
        eyedropperActive={eyedropperMode}
        panelsHidden={panelsHidden}
        zoomPercent={zoomPercent}
        rotationDeg={rotationDeg}
        canUndo={historyMeta.canUndo}
        canRedo={historyMeta.canRedo}
        onTogglePanMode={() => {
          setSingleTouchPanMode((prev) => {
            const next = !prev;
            if (next) setEyedropperMode(false);
            showToast(next ? 'Single-finger Move Canvas On' : 'Drawing Mode');
            return next;
          });
        }}
        onZoomStep={handleZoomStep}
        onRotateStep={handleRotateStep}
        onResetRotation={handleResetRotation}
        onFitScreen={() => {
          fitCanvasToViewport(canvasSize.width, canvasSize.height);
          showToast('Fit to Screen');
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onToggleEyedropper={() => {
          setSingleTouchPanMode(false);
          setEyedropperMode((prev) => !prev);
        }}
        onOpenCopyPaste={() => {
          closeAllPopovers();
          setCopyPasteOpen(true);
        }}
        onOpenQuickMenu={() => {
          closeAllPopovers();
          setQuickMenu({ open: true, anchor: null });
        }}
        onToggleFullscreen={togglePanelsHidden}
        onClose={() => {
          setSingleTouchPanMode(false);
          handleUpdateInterfacePrefs({ singleTouchCompanion: false });
        }}
      />

      {/* Floating Quick-Access Room & Chat Bar while connected */}
      {collabRoomCode &&
        !collabOpen &&
        !panelsHidden &&
        !floatingControlsHidden &&
        !transformState &&
        !selectionToolActive &&
        !textToolOpen &&
        !precisionToolsOpen &&
        !liquifyOpen && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed top-14 left-1/2 -translate-x-1/2 z-20 pt-[env(safe-area-inset-top)] flex items-center gap-2 px-3 py-1 rounded-full bg-white/98 border border-black/12 shadow-lg"
            style={
              videoDockLeft > 0 || videoDockRight > 0
                ? { left: `calc(${videoDockLeft}px + (100% - ${videoDockLeft + videoDockRight}px) / 2)` }
                : undefined
            }
          >
            <button
              type="button"
              onClick={() => {
                closeAllPopovers();
                setCollabOpen(true);
              }}
              className="min-h-[36px] flex items-center gap-2 text-xs font-semibold text-[#141418] whitespace-nowrap"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  collabStatus === 'connected' ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <Users className="w-3.5 h-3.5 text-[#E85D3F]" />
              <span>
                Room {collabRoomCode} ({collabParticipants.length}/2)
              </span>
              <span className="h-3.5 w-px bg-black/12" />
              <span className="flex items-center gap-1 text-[#E85D3F]">
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Chat</span>
                {collabUnreadCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#E85D3F] text-white text-[10px] font-bold flex items-center justify-center">
                    {collabUnreadCount > 9 ? '9+' : collabUnreadCount}
                  </span>
                )}
              </span>
            </button>
          </div>
        )}

      {/* One-tap Full Studio toggle when Clean Mode is active */}
      {cleanMode &&
        !panelsHidden &&
        !floatingControlsHidden &&
        !transformState &&
        !selectionToolActive &&
        !textToolOpen &&
        !precisionToolsOpen &&
        !liquifyOpen &&
        !editingGroupMaskId && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              setCleanMode(false);
              saveCleanMode(false);
              showToast('Full Studio · All tools shown');
            }}
            className="fixed bottom-[max(14px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-20 min-h-[34px] px-3.5 rounded-full bg-studio-surface/98 border border-studio-border text-studio-ink text-[11px] font-semibold shadow-lg active:scale-95 transition whitespace-nowrap"
          >
            Full Studio
          </button>
        )}

      {/* 2-Person Shared Canvas & Real-Time Messaging Drawer */}
      {collabOpen && (
        <Suspense fallback={null}>
          <CollabPopover
            open={collabOpen}
            onClose={() => setCollabOpen(false)}
            status={collabStatus}
            roomCode={collabRoomCode}
            selfId={collabSelfId}
            displayName={collabDisplayName}
            onChangeDisplayName={handleChangeCollabName}
            participants={collabParticipants}
            messages={collabMessages}
            errorMsg={collabError}
            onCreateRoom={handleCreateCollabRoom}
            onJoinRoom={handleJoinCollabRoom}
            onLeaveRoom={handleLeaveCollabRoom}
            onSendMessage={handleSendCollabMessage}
            onCopyInviteLink={handleCopyCollabInvite}
          />
        </Suspense>
      )}

      {/* Export PNG, 2x HD Upscale & New Canvas Modal */}
      {exportOpen && (
        <Suspense fallback={null}>
          <ExportModal
            open={exportOpen}
            onClose={() => setExportOpen(false)}
            canvasWidth={canvasSize.width}
            canvasHeight={canvasSize.height}
            hasVectorLayers={layers.some((l) => l.kind === 'vector' && (l.vectorStrokes?.length ?? 0) > 0)}
            renderFlattenedCanvas={renderFlattenedCanvas}
            onExportPsd={handleExportPsd}
            onExportSvg={(filename, includeBg) => handleExportSvg(filename, includeBg)}
            onExportOpenPackage={handleExportOpenPackage}
            onCreateNewCanvas={handleCreateNewCanvas}
            onUpscaleCanvas2x={handleUpscaleCanvas2x}
          />
        </Suspense>
      )}

      {/* Online Brush Browser & Downloaded Brushes Folder Manager */}
      {onlineBrushesOpen && (
        <Suspense fallback={null}>
          <OnlineBrushBrowserModal
            open={onlineBrushesOpen}
            initialTab={onlineBrushesInitialTab}
            onClose={() => setOnlineBrushesOpen(false)}
            watchStatus={brushWatchStatus}
            onImportDecodedPack={handleImportDecodedBrushPack}
            onImportFiles={handleImportMultipleBrushFiles}
            onConnectWatchFolder={handleConnectWatchFolder}
            onScanWatchFolder={(reqPerm) => runBrushWatchScan(reqPerm, true)}
            onDisconnectWatchFolder={handleDisconnectWatchFolder}
            onScanFallbackFolderFiles={handleScanFallbackFolderFiles}
            onNotify={showToast}
          />
        </Suspense>
      )}

      {/* Non-blocking prompt when downloaded brushes are detected outside the app */}
      <BrushWatchPrompt
        files={galleryOpen ? [] : detectedBrushFiles}
        busy={importingDetectedBrushes}
        onAddSelected={handleAddDetectedBrushes}
        onDismissAll={handleDismissDetectedBrushes}
      />

      {/* Confirm Erase Layer dialog triggered by double-tapping the Eraser */}
      <AnimatePresence>
        {pendingEraseLayerConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.14 } }}
            exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.12 } }}
            className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/30"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setPendingEraseLayerConfirm(null);
            }}
          >
            <motion.div
              {...getPanelMotionProps('center')}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="erase-layer-confirm-title"
              aria-describedby="erase-layer-confirm-desc"
              onPointerDown={(e) => e.stopPropagation()}
              className="w-full max-w-[308px] rounded-[22px] bg-white/98 border border-black/12 shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#E85D3F]/14 text-[#E85D3F] flex items-center justify-center shrink-0">
                  <Eraser className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="erase-layer-confirm-title"
                    className="text-[16px] font-bold text-[#141418] leading-snug"
                  >
                    Erase Layer?
                  </h3>
                  <p
                    id="erase-layer-confirm-desc"
                    className="mt-1 text-[12.5px] leading-relaxed text-[#52525E]"
                  >
                    Erase everything on{' '}
                    <span className="font-semibold text-[#141418]">
                      {pendingEraseLayerConfirm.layerName}
                    </span>
                    ? You can undo this anytime.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPendingEraseLayerConfirm(null)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[13px] font-semibold text-[#282832] transition active:scale-[0.98]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pending = pendingEraseLayerConfirm;
                    setPendingEraseLayerConfirm(null);
                    const target = layersRef.current.find((l) => l.id === pending.layerId);
                    if (!target || target.kind === 'adjustment') return;
                    handleClearLayer(pending.layerId);
                    if (interfacePrefsRef.current.sPenHaptics) {
                      try {
                        navigator.vibrate?.(12);
                      } catch {
                        // Ignore vibration errors
                      }
                    }
                    showToast('Layer cleared — tap Undo to restore');
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#D84E30] text-white text-[13px] font-semibold shadow-sm transition active:scale-[0.98]"
                >
                  Erase Layer
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Centered Fade-In Opening Animation */}
      <OpeningSplash
        visible={showOpeningSplash}
        reduceMotion={interfacePrefs.reduceMotion}
        onComplete={() => setShowOpeningSplash(false)}
      />
      </div>
    </MotionConfig>
  );
}
