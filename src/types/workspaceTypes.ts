import type { CanvasBgMode, PaperTextureMode, SavedReferenceRecord } from './canvasTypes';
import type { SavedLayerGroupRecord, SavedLayerRecord } from './layerTypes';

export type WorkspaceLayoutMode = 'auto' | 'phone' | 'tablet' | 'desktop';


export type ModifyButtonAction = 'eyedropper' | 'quickmenu' | 'copypaste' | 'clear-layer';
export type TouchHoldAction = 'eyedropper' | 'shape-hold' | 'off';
export type AccessibilityTextScale = 'default' | 'large' | 'xlarge';

export type SPenPalmMode = 'off' | 'palm-reject' | 'finger-pan';
export type SPenButtonAction =
  | 'hold-eraser'
  | 'hold-blend'
  | 'toggle-eraser'
  | 'toggle-blend'
  | 'eyedropper'
  | 'value-check'
  | 'quickmenu'
  | 'undo'
  | 'color-picker'
  | 'off';

export interface SPenPressureCurve {
  x1: number; // 0.05..0.95
  y1: number; // 0..1
  x2: number; // 0.05..0.95
  y2: number; // 0..1
}

export interface SPenInputSample {
  tiltX: number; // degrees -90..90
  tiltY: number; // degrees -90..90
  twist: number; // degrees 0..359
}

export type FloatingWidgetId = 'layers' | 'colors' | 'dock' | 'assist';

export type FloatingDockAnchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'left-center'
  | 'right-center'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'free';

export interface FloatingWidgetLayout {
  dock: FloatingDockAnchor;
  x: number; // normalized 0..1 when dock === 'free'
  y: number; // normalized 0..1 when dock === 'free'
  scale: number; // 0.75..1.65
}

export type FloatingLayoutConfig = Record<FloatingWidgetId, FloatingWidgetLayout>;

export type ResizableControlId = 'topbar' | 'sliders' | 'layers' | 'colors' | 'dock' | 'steady';

export interface UiElementScales {
  topbar: number; // 0.75..1.65
  sliders: number; // 0.75..1.65
  steady: number; // 0.75..1.65
}

export interface InterfacePrefs {
  rightHandInterface: boolean;
  showBrushCursor: boolean;
  autoHideWhileDrawing: boolean;
  sidebarYOffset: number;
  modifyAction: ModifyButtonAction;
  rotateWithPinch: boolean;
  lockZoom: boolean;
  twoFingerUndo: boolean;
  threeFingerRedo: boolean;
  rapidUndoRedoHold: boolean;
  threeFingerScrubClear: boolean;
  threeFingerSwipeCopyPaste: boolean;
  fourFingerFullscreen: boolean;
  quickPinchFit: boolean;
  touchHoldAction: TouchHoldAction;
  touchHoldDelayMs: number;
  singleTouchCompanion: boolean;
  // Procreate Accessibility suite
  colorNotifications: boolean;
  colorCardsView: boolean;
  feedbackSounds: boolean;
  spokenFeedback: boolean;
  globalStabilization: number; // 0..1 global StreamLine stabilization
  globalMotionFiltering: number; // 0..1 global tremor / jitter motion filtering
  hoverBrushPreview: boolean; // live brush outline preview on stylus/mouse hover
  highContrastCursor: boolean; // high-visibility dual-ring brush cursor + crosshair
  textScale: AccessibilityTextScale; // Dynamic Type / Larger Accessibility Text
  highContrastUI: boolean; // WCAG AAA high-contrast studio UI surfaces & borders
  reduceMotion: boolean; // Reduce UI motion & transitions
  // Samsung S Pen (Procreate Stylus Suite for Galaxy phones & tablets)
  sPenOnlyMode: SPenPalmMode; // 'off' | 'palm-reject' | 'finger-pan'
  sPenFingerBlend: boolean; // 1-finger drag smoothly blends while S Pen draws
  sPenPressureEnabled: boolean;
  sPenPressureOpacity: number; // 0..1 how strongly light S Pen pressure softens opacity
  sPenPressureCurve: SPenPressureCurve; // interactive cubic Bezier pressure curve
  sPenTiltEnabled: boolean; // side-of-nib shading width & grain boost
  sPenTiltStrength: number; // 0..1 tilt shading intensity
  sPenAzimuthEnabled: boolean; // rotate flat/calligraphy brush shape to S Pen compass angle
  sPenHoverPreview: boolean; // Samsung Air View live hover brush outline & tilt reticle
  sPenHoverColorPreview: boolean; // tinted brush footprint preview inside Air View hover ring
  sPenButtonAction: SPenButtonAction; // S Pen side barrel button primary action
  sPenDoublePressAction: Exclude<SPenButtonAction, 'hold-eraser' | 'hold-blend'>; // double-press barrel shortcut
  sPenHaptics: boolean; // subtle Samsung vibration feedback on S Pen button & snap actions
  // Phase 4: Adaptive Workspace Layouts (Android Phone, Tablet & Desktop PWA)
  workspaceLayoutMode?: WorkspaceLayoutMode;
  desktopStudioRail?: boolean;
  autoDeviceScale?: boolean;
  overlayScaleOverride?: number;
  uiScales?: UiElementScales;
  themeMode?: 'system' | 'light' | 'dark';
  nightPaper?: boolean;
  paperTint?: 'white' | 'cream' | 'sepia' | 'cool' | 'slate';
}

export interface GalleryArtworkSummary {
  id: string;
  title: string;
  width: number;
  height: number;
  layerCount: number;
  hasVectorLayers?: boolean;
  hasAdjustmentLayers?: boolean;
  updatedAt: number;
  deletedAt?: number | null;
  thumbnailDataUrl?: string;
}

export interface SavedProjectRecord {
  id: string;
  title?: string;
  width: number;
  height: number;
  background: CanvasBgMode;
  paperTexture?: PaperTextureMode;
  paperTextureStrength?: number;
  activeLayerId: string;
  layers: SavedLayerRecord[];
  layerGroups?: SavedLayerGroupRecord[];
  reference?: SavedReferenceRecord | null;
  thumbnailDataUrl?: string;
  updatedAt: number;
  deletedAt?: number | null;
}

