import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  Accessibility,
  CircleHelp,
  Download,
  Hand,
  Loader2,
  MessageSquarePlus,
  Monitor,
  Moon,
  PenTool,
  RefreshCw,
  Sliders,
  Smartphone,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import {
  AccessibilityTextScale,
  InterfacePrefs,
  ModifyButtonAction,
  SPenButtonAction,
  SPenPalmMode,
  TouchHoldAction,
} from '../types/studio';
import {
  playStudioCue,
  speakAccessibilityText,
  stopAccessibilitySpeech,
} from '../utils/feedbackAudio';
import { triggerSPenHaptic } from '../utils/sPenUtils';
import {
  ARTIST_MODE_ORDER,
  ARTIST_MODE_PROFILES,
  ArtistMode,
  ArtistModeProfile,
} from '../utils/artistModes';
import {
  AppUpdateInfo,
  getBakedGithubRepo,
  getCurrentBuildInfo,
  saveConfiguredGithubRepo,
} from '../utils/appUpdater';
import { SPenPressureCurveEditor } from './SPenPressureCurveEditor';
import { AdaptiveWorkspaceProfile } from '../utils/adaptiveLayout';

interface ActionsPopoverProps {
  open: boolean;
  initialTab?: ActionsTab;
  onClose: () => void;
  artistMode?: ArtistMode;
  modeProfile?: ArtistModeProfile;
  adaptiveProfile?: AdaptiveWorkspaceProfile;
  cleanMode?: boolean;
  onToggleCleanMode?: () => void;
  onChangeArtistMode?: (mode: ArtistMode) => void;
  fingerPointerEnabled: boolean;
  prefs: InterfacePrefs;
  onOpenFingerOffset: () => void;
  onOpenLayoutEditor: () => void;
  onUpdatePrefs: (partial: Partial<InterfacePrefs>) => void;
  onOpenHelpGuide?: () => void;
  onOpenFeedback?: () => void;
  availableUpdate?: AppUpdateInfo | null;
  updateChecking?: boolean;
  updateStatusMessage?: string;
  onCheckForUpdates?: (repoOverride?: string) => void;
}

export type ActionsTab = 'layout' | 'gestures' | 'spen' | 'access';

const QUICK_ACTION_OPTIONS: { id: Exclude<ModifyButtonAction, 'clear-layer'>; label: string }[] = [
  { id: 'quickmenu', label: 'QuickMenu' },
  { id: 'eyedropper', label: 'Dropper' },
  { id: 'copypaste', label: 'Copy/Paste' },
];

const SPEN_PALM_OPTIONS: { id: SPenPalmMode; label: string; sub: string }[] = [
  { id: 'off', label: 'Pen + Finger', sub: 'Both draw' },
  { id: 'palm-reject', label: 'Palm Reject', sub: 'S Pen only' },
  { id: 'finger-pan', label: 'Finger Pan', sub: '1-finger pan' },
];

const SPEN_BUTTON_OPTIONS: { id: SPenButtonAction; label: string }[] = [
  { id: 'hold-eraser', label: 'Hold Erase' },
  { id: 'hold-blend', label: 'Hold Blend' },
  { id: 'toggle-eraser', label: 'Eraser' },
  { id: 'toggle-blend', label: 'Blend' },
  { id: 'eyedropper', label: 'Dropper' },
  { id: 'value-check', label: 'B&W' },
  { id: 'quickmenu', label: 'QuickMenu' },
  { id: 'undo', label: 'Undo' },
  { id: 'color-picker', label: 'Colors' },
  { id: 'off', label: 'Off' },
];

const SPEN_DOUBLE_PRESS_OPTIONS: {
  id: Exclude<SPenButtonAction, 'hold-eraser' | 'hold-blend'>;
  label: string;
}[] = [
  { id: 'quickmenu', label: 'QuickMenu' },
  { id: 'value-check', label: 'B&W' },
  { id: 'toggle-blend', label: 'Blend' },
  { id: 'toggle-eraser', label: 'Eraser' },
  { id: 'undo', label: 'Undo' },
  { id: 'eyedropper', label: 'Dropper' },
  { id: 'color-picker', label: 'Colors' },
  { id: 'off', label: 'Off' },
];

const MULTI_FINGER_SHORTCUTS = [
  { key: 'quickPinchFit' as const, label: 'Quick-Pinch Fit' },
  { key: 'twoFingerUndo' as const, label: '2-Finger Undo' },
  { key: 'threeFingerRedo' as const, label: '3-Finger Redo' },
  { key: 'rapidUndoRedoHold' as const, label: 'Hold Rapid Undo' },
  { key: 'threeFingerSwipeCopyPaste' as const, label: '3-Swipe Copy' },
  { key: 'threeFingerScrubClear' as const, label: '3-Scrub Clear' },
  { key: 'fourFingerFullscreen' as const, label: '4-Tap Fullscreen' },
];

export const ActionsPopover: React.FC<ActionsPopoverProps> = ({
  open,
  initialTab,
  onClose,
  artistMode = 'pro',
  modeProfile,
  adaptiveProfile,
  cleanMode = false,
  onToggleCleanMode,
  onChangeArtistMode,
  fingerPointerEnabled,
  prefs,
  onOpenFingerOffset,
  onOpenLayoutEditor,
  onUpdatePrefs,
  onOpenHelpGuide,
  onOpenFeedback,
  availableUpdate,
  updateChecking = false,
  updateStatusMessage = '',
  onCheckForUpdates,
}) => {
  const profile = modeProfile ?? ARTIST_MODE_PROFILES[artistMode];
  const availableTabs: { id: ActionsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'layout', label: 'Layout', icon: Sliders },
    { id: 'gestures', label: 'Gestures', icon: Hand },
    ...(profile.showSPenTab ? [{ id: 'spen' as const, label: 'S Pen', icon: PenTool }] : []),
    ...(profile.showAccessTab ? [{ id: 'access' as const, label: 'Access', icon: Accessibility }] : []),
  ];

  const [tab, setTab] = useState<ActionsTab>(initialTab ?? 'layout');
  const [spenSub, setSpenSub] = useState<'pressure' | 'tilt' | 'buttons'>('pressure');
  const [accessSub, setAccessSub] = useState<'motor' | 'visual'>('motor');
  const bakedRepo = getBakedGithubRepo();
  const buildInfo = getCurrentBuildInfo();
  const [repoDraft, setRepoDraft] = useState<string>(buildInfo.repo);
  const [repoEditorOpen, setRepoEditorOpen] = useState<boolean>(false);
  const [repoError, setRepoError] = useState<string>('');

  useEffect(() => {
    if (open && initialTab) {
      const allowed =
        (initialTab === 'spen' && !profile.showSPenTab) ||
        (initialTab === 'access' && !profile.showAccessTab)
          ? 'layout'
          : initialTab;
      setTab(allowed);
    }
  }, [open, initialTab, profile.showSPenTab, profile.showAccessTab]);

  useEffect(() => {
    if ((tab === 'spen' && !profile.showSPenTab) || (tab === 'access' && !profile.showAccessTab)) {
      setTab('layout');
    }
  }, [tab, profile.showSPenTab, profile.showAccessTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const effectiveQuickAction: Exclude<ModifyButtonAction, 'clear-layer'> =
    prefs.modifyAction === 'clear-layer' ? 'quickmenu' : prefs.modifyAction;

  const autoDeviceScale = prefs.autoDeviceScale ?? true;
  const overlayScaleOverride = prefs.overlayScaleOverride ?? 1;
  const scaleSummaryText =
    adaptiveProfile?.metrics.scaleSummary ??
    `${autoDeviceScale ? 'Auto' : 'Manual'} · ${Math.round(overlayScaleOverride * 100)}%`;

  const renderToggleChip = (label: string, on: boolean, onClick: () => void, badge?: string) => (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-[46px] px-3 py-2 rounded-2xl border flex items-center justify-between gap-2 text-left transition-transform duration-150 active:scale-[0.98] touch-manipulation ${
        on
          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
          : 'bg-[#F6F7F9] hover:bg-black/[0.05] border-black/10 text-[#282832]'
      }`}
    >
      <span className="text-[12px] font-medium truncate">{label}</span>
      <span
        className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold shrink-0 ${
          on ? 'bg-[#E85D3F] text-white' : 'bg-black/[0.08] text-[#52525E]'
        }`}
      >
        {badge ?? (on ? 'On' : 'Off')}
      </span>
    </button>
  );

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-0 sm:items-start sm:justify-start sm:p-4 sm:pt-16 bg-black/20 sm:bg-black/10"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-left')}
        role="dialog"
        aria-label="Studio settings and preferences"
        className="w-full sm:w-[356px] max-h-[86dvh] sm:max-h-[min(var(--studio-panel-max-h,80dvh),640px)] [@media(max-height:500px)]:max-h-[calc(100dvh-14px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] rounded-t-3xl sm:rounded-3xl bg-white/98 border-t sm:border border-black/12 shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Mobile bottom-sheet pull handle (tap or swipe down to dismiss) */}
        <div
          className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0 cursor-pointer touch-pan-y"
          onClick={onClose}
        >
          <div className="w-10 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Wrench className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <h2 className="text-[15px] sm:text-sm font-semibold tracking-tight text-[#141418] truncate">
              Studio Settings
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenFeedback && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFeedback();
                }}
                aria-label="Send app feedback"
                title="Send feedback & improvement ideas"
                className="min-h-[38px] px-2.5 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] border border-black/10 text-[11.5px] font-semibold text-[#282832] flex items-center gap-1.5 transition active:scale-95 touch-manipulation"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Feedback</span>
              </button>
            )}
            {onOpenHelpGuide && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHelpGuide();
                }}
                aria-label="Open Studio Help Guide"
                title="Help Guide — every function explained"
                className="min-h-[38px] px-2.5 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] border border-black/10 text-[11.5px] font-semibold text-[#282832] flex items-center gap-1.5 transition active:scale-95 touch-manipulation"
              >
                <CircleHelp className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Help</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close studio settings"
              className="min-h-[42px] min-w-[42px] -mr-1 flex items-center justify-center rounded-xl text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition touch-manipulation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Artist Mode Selector */}
        {!cleanMode && onChangeArtistMode && (
          <div className="px-3.5 pt-2.5 pb-1.5 border-b border-black/[0.08] bg-[#FAFBFD]">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#52525E]">
                Artist Mode
              </span>
              <span className="text-[10.5px] font-medium text-[#C84023]">
                {profile.tagline}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="Artist Experience Mode"
              className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10"
            >
              {ARTIST_MODE_ORDER.map((modeId) => {
                const modeItem = ARTIST_MODE_PROFILES[modeId];
                const selected = artistMode === modeId;
                return (
                  <button
                    key={modeId}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChangeArtistMode(modeId)}
                    className={`min-h-[34px] px-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                      selected
                        ? 'bg-[#141418] text-white shadow-sm'
                        : 'text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    {modeItem.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[10.5px] leading-snug text-[#646472]">{profile.summary}</p>
          </div>
        )}

        {/* Primary Tab Bar */}
        <div className="px-3.5 pt-2.5 pb-1">
          <div
            role="tablist"
            aria-label="Studio settings categories"
            className={`grid gap-1 p-1 rounded-2xl bg-[#EEF0F4] border border-black/10 ${
              availableTabs.length === 4
                ? 'grid-cols-4'
                : availableTabs.length === 3
                ? 'grid-cols-3'
                : 'grid-cols-2'
            }`}
          >
            {availableTabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`min-h-[42px] px-1 rounded-xl text-[11px] font-semibold flex flex-col items-center justify-center gap-0.5 transition whitespace-nowrap ${
                    active
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Active Tab Body */}
        <div
          className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3 overscroll-contain"
          style={{ touchAction: 'pan-y' }}
        >
          {/* TAB 1: WORKSPACE LAYOUT */}
          {tab === 'layout' && (
            <div className="space-y-3">
              {/* Auto Device Overlay Scale Card */}
              <div className="p-3 rounded-2xl bg-[#F6F7F9] border border-black/10 space-y-2.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoDeviceScale}
                  onClick={() => onUpdatePrefs({ autoDeviceScale: !autoDeviceScale })}
                  className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left touch-manipulation"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Smartphone className="w-4 h-4 text-[#E85D3F] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#141418] leading-tight">
                        Auto Device Scale
                      </div>
                      <div className="text-[11px] text-[#646472] leading-snug mt-0.5 truncate">
                        {scaleSummaryText}
                      </div>
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                      autoDeviceScale ? 'bg-[#E85D3F]' : 'bg-black/15'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                        autoDeviceScale ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>

                {!autoDeviceScale && (
                  <div className="pt-2 border-t border-black/10 space-y-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { label: 'Compact', val: 0.88 },
                          { label: 'Balanced', val: 1.0 },
                          { label: 'Large', val: 1.18 },
                        ] as const
                      ).map((preset) => {
                        const active = Math.abs(overlayScaleOverride - preset.val) < 0.03;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onUpdatePrefs({ overlayScaleOverride: preset.val })}
                            className={`min-h-[38px] rounded-xl border text-[11.5px] font-semibold transition active:scale-95 ${
                              active
                                ? 'bg-[#141418] border-[#141418] text-white'
                                : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-0.5">
                        <span className="text-[#52525E]">Manual Overlay Scale</span>
                        <span className="font-mono tabular-nums text-[#C84023]">
                          {Math.round(overlayScaleOverride * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={80}
                        max={135}
                        step={2}
                        value={Math.min(135, Math.max(80, Math.round(overlayScaleOverride * 100)))}
                        onChange={(e) =>
                          onUpdatePrefs({ overlayScaleOverride: Number(e.target.value) / 100 })
                        }
                        aria-label="Manual overlay scale percentage"
                        className="w-full studio-slider h-6"
                      />
                    </div>
                  </div>
                )}
              </div>
              {onToggleCleanMode && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={cleanMode}
                  onClick={onToggleCleanMode}
                  className={`w-full min-h-[52px] px-3 py-2 rounded-2xl border flex items-center justify-between gap-3 text-left transition active:scale-[0.98] ${
                    cleanMode
                      ? 'bg-[#E85D3F]/12 border-[#E85D3F]/60 text-[#141418]'
                      : 'bg-[#F6F7F9] hover:bg-black/[0.05] border-black/10 text-[#141418]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold leading-tight">Clean Mode</div>
                    <div className="text-[10.5px] text-[#52525E] leading-snug mt-0.5">
                      {cleanMode ? 'Showing simple essentials only' : 'Hide advanced tools & menus'}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative w-10 h-6 rounded-full transition-colors shrink-0 ${
                      cleanMode ? 'bg-[#E85D3F]' : 'bg-black/15'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                        cleanMode ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLayoutEditor();
                }}
                className="w-full min-h-[52px] px-3 py-2 rounded-2xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center justify-between gap-3 text-left transition active:scale-[0.98]"
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-[#141418] leading-tight">
                    Resize &amp; Arrange Toolbars
                  </div>
                  <div className="text-[10.5px] text-[#52525E] leading-snug mt-0.5">
                    Scale trays or move them along edges
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-[#E85D3F]/15 text-[#C84023] shrink-0">
                  Edit
                </span>
              </button>

              {/* Appearance: System / Light / Dark */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#52525E]">Appearance</div>
                <div
                  role="radiogroup"
                  aria-label="Appearance theme"
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10"
                >
                  {(
                    [
                      { id: 'system', label: 'System', Icon: Monitor },
                      { id: 'light', label: 'Light', Icon: Sun },
                      { id: 'dark', label: 'Dark', Icon: Moon },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const selected = (prefs.themeMode ?? 'system') === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onUpdatePrefs({ themeMode: id })}
                        className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                          selected
                            ? 'bg-[#141418] text-white shadow-sm'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Display-only Paper Tint Strip (never alters exported pixels) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-medium text-[#52525E]">Paper Tint</span>
                  <span className="text-[10px] text-[#646472]">Display only</span>
                </div>
                <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#F3F4F6] border border-black/10">
                  {(
                    [
                      { id: 'white', label: 'White', color: '#FFFFFF' },
                      { id: 'cream', label: 'Cream', color: '#FBF4E4' },
                      { id: 'sepia', label: 'Sepia', color: '#EFE0C2' },
                      { id: 'cool', label: 'Cool', color: '#EAF1F8' },
                      { id: 'slate', label: 'Slate', color: '#CFD3DC' },
                    ] as const
                  ).map((opt) => {
                    const selected = (prefs.paperTint ?? 'white') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdatePrefs({ paperTint: opt.id })}
                        aria-pressed={selected}
                        aria-label={`Paper tint ${opt.label}`}
                        className={`min-h-[38px] px-1 rounded-lg border flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
                          selected
                            ? 'bg-white border-[#E85D3F] ring-1 ring-[#E85D3F] text-[#141418] shadow-sm'
                            : 'border-transparent hover:bg-black/[0.05] text-[#52525E]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                          style={{ backgroundColor: opt.color }}
                        />
                        <span className="text-[9.5px] font-semibold leading-none">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {renderToggleChip('Night Paper', Boolean(prefs.nightPaper), () =>
                  onUpdatePrefs({ nightPaper: !prefs.nightPaper })
                )}
                {renderToggleChip('Right-Hand Bar', prefs.rightHandInterface, () =>
                  onUpdatePrefs({ rightHandInterface: !prefs.rightHandInterface })
                )}
                {renderToggleChip('Fade While Draw', prefs.autoHideWhileDrawing, () =>
                  onUpdatePrefs({ autoHideWhileDrawing: !prefs.autoHideWhileDrawing })
                )}
                {renderToggleChip('Brush Outline', prefs.showBrushCursor, () =>
                  onUpdatePrefs({ showBrushCursor: !prefs.showBrushCursor })
                )}
                {renderToggleChip(
                  'Finger Offset',
                  fingerPointerEnabled,
                  () => {
                    onClose();
                    onOpenFingerOffset();
                  },
                  fingerPointerEnabled ? 'On' : 'Set'
                )}
              </div>

              {profile.showQuickMenu && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#52525E]">
                    Side Extras Button
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {QUICK_ACTION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={effectiveQuickAction === opt.id}
                        onClick={() => onUpdatePrefs({ modifyAction: opt.id })}
                        className={`min-h-[40px] px-1.5 rounded-xl border text-[11px] font-medium transition whitespace-nowrap ${
                          effectiveQuickAction === opt.id
                            ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                            : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {prefs.sidebarYOffset !== 0 && (
                <button
                  type="button"
                  onClick={() => onUpdatePrefs({ sidebarYOffset: 0 })}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-black/[0.05] hover:bg-black/[0.1] text-[11px] font-medium text-[#52525E] hover:text-[#141418] transition"
                >
                  Center Sidebar Vertically
                </button>
              )}

              {/* App Updates (GitHub Releases Auto-Delivery) */}
              {onCheckForUpdates && (
                <div className="pt-2.5 border-t border-black/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[#141418] leading-tight">
                        App Updates
                      </div>
                      <div className="text-[10px] font-mono text-[#646472] truncate">
                        {buildInfo.isConfiguredBuild
                          ? `v${buildInfo.versionName}${buildInfo.shortSha ? ` · ${buildInfo.shortSha}` : ''}`
                          : 'Local build'}
                        {buildInfo.repo ? ` · ${buildInfo.repo}` : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={updateChecking}
                      onClick={() => onCheckForUpdates()}
                      className="min-h-[34px] px-2.5 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.07] border border-black/10 text-[11px] font-semibold text-[#141418] flex items-center gap-1.5 shrink-0 transition active:scale-[0.98] disabled:opacity-60"
                    >
                      {updateChecking ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E85D3F]" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5 text-[#E85D3F]" />
                      )}
                      <span>{updateChecking ? 'Checking' : 'Check'}</span>
                    </button>
                  </div>

                  {updateStatusMessage && (
                    <p className="text-[10.5px] leading-snug text-[#52525E]">
                      {updateStatusMessage}
                    </p>
                  )}

                  {availableUpdate && (
                    <a
                      href={availableUpdate.apkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#D84E30] text-white text-[11.5px] font-semibold flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.98]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download v{availableUpdate.versionName} APK</span>
                    </a>
                  )}

                  {!bakedRepo && (
                    <div className="space-y-1.5">
                      {!repoEditorOpen && !buildInfo.repo ? (
                        <button
                          type="button"
                          onClick={() => setRepoEditorOpen(true)}
                          className="text-[10.5px] font-medium text-[#C84023] hover:underline"
                        >
                          Link GitHub repo for updates
                        </button>
                      ) : !repoEditorOpen ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRepoDraft(buildInfo.repo);
                            setRepoError('');
                            setRepoEditorOpen(true);
                          }}
                          className="text-[10.5px] font-medium text-[#646472] hover:text-[#141418] hover:underline"
                        >
                          Change GitHub repo
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={repoDraft}
                            onChange={(e) => {
                              setRepoDraft(e.target.value);
                              setRepoError('');
                            }}
                            placeholder="owner/repo"
                            aria-label="GitHub repository owner/repo"
                            className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#F6F7F9] border border-black/12 text-[11px] font-mono text-[#141418] placeholder:text-[#8A8A98] focus:outline-none focus:border-[#E85D3F]/65"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cleaned = repoDraft.trim();
                              if (!cleaned) {
                                saveConfiguredGithubRepo('');
                                setRepoEditorOpen(false);
                                setRepoError('');
                                return;
                              }
                              const saved = saveConfiguredGithubRepo(cleaned);
                              if (!saved) {
                                setRepoError('Use owner/repo or GitHub URL.');
                                return;
                              }
                              setRepoDraft(saved);
                              setRepoError('');
                              setRepoEditorOpen(false);
                              onCheckForUpdates(saved);
                            }}
                            className="h-8 px-2.5 rounded-lg bg-[#141418] text-white text-[11px] font-semibold shrink-0"
                          >
                            Save
                          </button>
                        </div>
                      )}
                      {repoError && (
                        <p className="text-[10px] text-[#C84023]">{repoError}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Direct Feedback Questionnaire Entry */}
              {onOpenFeedback && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFeedback();
                  }}
                  className="w-full min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-[#FFF5F2] hover:bg-[#E85D3F]/15 border border-[#E85D3F]/30 flex items-center justify-between gap-3 text-left transition active:scale-[0.98] touch-manipulation"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MessageSquarePlus className="w-4 h-4 text-[#E85D3F] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-[#141418] leading-tight">
                        Send Feedback &amp; Ideas
                      </div>
                      <div className="text-[10.5px] text-[#52525E] leading-snug mt-0.5 truncate">
                        Pick what to improve · attach in-app canvas capture
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-[#C84023] shrink-0">
                    Open
                  </span>
                </button>
              )}
            </div>
          )}

          {/* TAB 2: GESTURES */}
          {tab === 'gestures' && (
            <div className="space-y-2.5">
              {/* 1-Finger Hold Mode */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#52525E]">Touch &amp; Hold</span>
                  {prefs.touchHoldAction === 'eyedropper' && (
                    <span className="font-mono tabular-nums text-[#141418]">
                      {(prefs.touchHoldDelayMs / 1000).toFixed(2)}s
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'eyedropper', label: 'Eyedropper' },
                      { id: 'shape-hold', label: 'Shapes' },
                      { id: 'off', label: 'Off' },
                    ] as { id: TouchHoldAction; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={prefs.touchHoldAction === opt.id}
                      onClick={() => onUpdatePrefs({ touchHoldAction: opt.id })}
                      className={`min-h-[38px] px-2 rounded-xl border text-[11px] font-medium transition whitespace-nowrap ${
                        prefs.touchHoldAction === opt.id
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                          : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {prefs.touchHoldAction === 'eyedropper' && (
                  <input
                    type="range"
                    min={250}
                    max={900}
                    step={50}
                    value={prefs.touchHoldDelayMs}
                    onChange={(e) =>
                      onUpdatePrefs({ touchHoldDelayMs: Number(e.target.value) })
                    }
                    aria-label="Touch and hold eyedropper delay"
                    className="w-full studio-slider h-5"
                  />
                )}
              </div>

              {/* Canvas Locks */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#52525E]">Canvas Locks</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {renderToggleChip('Lock Rotation', !prefs.rotateWithPinch, () =>
                    onUpdatePrefs({ rotateWithPinch: !prefs.rotateWithPinch })
                  )}
                  {renderToggleChip('Lock Zoom', prefs.lockZoom, () =>
                    onUpdatePrefs({ lockZoom: !prefs.lockZoom })
                  )}
                </div>
              </div>

              {/* Multi-Finger Shortcuts Compact 2-Col Grid */}
              <div className="grid grid-cols-2 gap-1.5">
                {MULTI_FINGER_SHORTCUTS.map((g) => {
                  const isOn = prefs[g.key];
                  return (
                    <React.Fragment key={g.key}>
                      {renderToggleChip(g.label, isOn, () => onUpdatePrefs({ [g.key]: !isOn }))}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: SAMSUNG S PEN (Sub-tabs: Pressure | Tilt & Hover | Buttons) */}
          {tab === 'spen' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10">
                {(
                  [
                    { id: 'pressure' as const, label: 'Pressure' },
                    { id: 'tilt' as const, label: 'Tilt & Hover' },
                    { id: 'buttons' as const, label: 'Buttons' },
                  ]
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSpenSub(s.id)}
                    className={`min-h-[34px] px-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                      spenSub === s.id
                        ? 'bg-white text-[#141418] shadow-sm'
                        : 'text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {spenSub === 'pressure' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-1">
                    {SPEN_PALM_OPTIONS.map((opt) => {
                      const active = prefs.sPenOnlyMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onUpdatePrefs({ sPenOnlyMode: opt.id })}
                          className={`min-h-[44px] px-1.5 py-1 rounded-xl border text-center transition flex flex-col items-center justify-center ${
                            active
                              ? 'bg-[#E85D3F]/14 border-[#E85D3F] text-[#141418]'
                              : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418]'
                          }`}
                        >
                          <span className="text-[10.5px] font-semibold text-[#141418] whitespace-nowrap">
                            {opt.label}
                          </span>
                          <span className="text-[9px] text-[#646472] whitespace-nowrap">
                            {opt.sub}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {renderToggleChip('Finger Blends While S Pen Draws', prefs.sPenFingerBlend, () =>
                    onUpdatePrefs({ sPenFingerBlend: !prefs.sPenFingerBlend })
                  )}

                  {renderToggleChip('Pressure Sensitivity (4,096)', prefs.sPenPressureEnabled, () =>
                    onUpdatePrefs({ sPenPressureEnabled: !prefs.sPenPressureEnabled })
                  )}

                  {profile.showAdvancedSPenCurves && (
                    <SPenPressureCurveEditor
                      curve={prefs.sPenPressureCurve}
                      disabled={!prefs.sPenPressureEnabled}
                      onChange={(sPenPressureCurve) => onUpdatePrefs({ sPenPressureCurve })}
                    />
                  )}

                  {prefs.sPenPressureEnabled && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-0.5">
                        <span className="text-[#52525E]">Pressure → Opacity</span>
                        <span className="font-mono tabular-nums text-[#C84023]">
                          {Math.round(prefs.sPenPressureOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round(prefs.sPenPressureOpacity * 100)}
                        onChange={(e) =>
                          onUpdatePrefs({ sPenPressureOpacity: Number(e.target.value) / 100 })
                        }
                        aria-label="S Pen pressure to opacity strength"
                        className="w-full studio-slider h-6"
                      />
                    </div>
                  )}
                </div>
              )}

              {spenSub === 'tilt' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    {renderToggleChip('Tilt Shading', prefs.sPenTiltEnabled, () =>
                      onUpdatePrefs({ sPenTiltEnabled: !prefs.sPenTiltEnabled })
                    )}
                    {renderToggleChip('Azimuth Angle', prefs.sPenAzimuthEnabled, () =>
                      onUpdatePrefs({ sPenAzimuthEnabled: !prefs.sPenAzimuthEnabled })
                    )}
                  </div>

                  {prefs.sPenTiltEnabled && (
                    <div className="p-2.5 rounded-xl bg-[#F6F7F9] border border-black/10">
                      <div className="flex items-center justify-between text-[11px] mb-0.5">
                        <span className="text-[#52525E]">Tilt Strength</span>
                        <span className="font-mono tabular-nums text-[#C84023]">
                          {Math.round(prefs.sPenTiltStrength * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        step={5}
                        value={Math.round(prefs.sPenTiltStrength * 100)}
                        onChange={(e) =>
                          onUpdatePrefs({ sPenTiltStrength: Number(e.target.value) / 100 })
                        }
                        aria-label="S Pen tilt shading strength"
                        className="w-full studio-slider h-6"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    {renderToggleChip('Air View Hover', prefs.sPenHoverPreview, () =>
                      onUpdatePrefs({ sPenHoverPreview: !prefs.sPenHoverPreview })
                    )}
                    {renderToggleChip('Hover Tint', prefs.sPenHoverColorPreview, () =>
                      onUpdatePrefs({ sPenHoverColorPreview: !prefs.sPenHoverColorPreview })
                    )}
                  </div>
                </div>
              )}

              {spenSub === 'buttons' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdatePrefs({
                          sPenButtonAction: 'hold-eraser',
                          sPenDoublePressAction: 'eyedropper',
                        });
                        triggerSPenHaptic(prefs.sPenHaptics, 12);
                      }}
                      className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-left transition ${
                        prefs.sPenButtonAction === 'hold-eraser' &&
                        prefs.sPenDoublePressAction === 'eyedropper'
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                          : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      <div className="text-[10.5px] font-semibold leading-tight">Hold Erase</div>
                      <div className="text-[9.5px] opacity-75 leading-tight mt-0.5">2× Dropper</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdatePrefs({
                          sPenButtonAction: 'hold-blend',
                          sPenDoublePressAction: 'value-check',
                        });
                        triggerSPenHaptic(prefs.sPenHaptics, 12);
                      }}
                      className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-left transition ${
                        prefs.sPenButtonAction === 'hold-blend' &&
                        prefs.sPenDoublePressAction === 'value-check'
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                          : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      <div className="text-[10.5px] font-semibold leading-tight">Hold Blend</div>
                      <div className="text-[9.5px] opacity-75 leading-tight mt-0.5">2× B&amp;W</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdatePrefs({
                          sPenButtonAction: 'eyedropper',
                          sPenDoublePressAction: 'toggle-eraser',
                        });
                        triggerSPenHaptic(prefs.sPenHaptics, 12);
                      }}
                      className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-left transition ${
                        prefs.sPenButtonAction === 'eyedropper' &&
                        prefs.sPenDoublePressAction === 'toggle-eraser'
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                          : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      <div className="text-[10.5px] font-semibold leading-tight">Dropper</div>
                      <div className="text-[9.5px] opacity-75 leading-tight mt-0.5">2× Eraser</div>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#52525E]">Side Button</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {SPEN_BUTTON_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={prefs.sPenButtonAction === opt.id}
                          onClick={() => onUpdatePrefs({ sPenButtonAction: opt.id })}
                          className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-medium transition whitespace-nowrap ${
                            prefs.sPenButtonAction === opt.id
                              ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                              : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#52525E]">Double-Press</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {SPEN_DOUBLE_PRESS_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={prefs.sPenDoublePressAction === opt.id}
                          onClick={() => onUpdatePrefs({ sPenDoublePressAction: opt.id })}
                          className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-medium transition whitespace-nowrap ${
                            prefs.sPenDoublePressAction === opt.id
                              ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                              : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {renderToggleChip('Haptic Vibration Pulse', prefs.sPenHaptics, () => {
                    const next = !prefs.sPenHaptics;
                    onUpdatePrefs({ sPenHaptics: next });
                    if (next) triggerSPenHaptic(true, 16);
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: ACCESSIBILITY (Sub-tabs: Motor | Visual & Voice) */}
          {tab === 'access' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10">
                <button
                  type="button"
                  onClick={() => setAccessSub('motor')}
                  className={`min-h-[34px] rounded-lg text-xs font-semibold transition ${
                    accessSub === 'motor'
                      ? 'bg-white text-[#141418] shadow-sm'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  Motor Assist
                </button>
                <button
                  type="button"
                  onClick={() => setAccessSub('visual')}
                  className={`min-h-[34px] rounded-lg text-xs font-semibold transition ${
                    accessSub === 'visual'
                      ? 'bg-white text-[#141418] shadow-sm'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  Visual &amp; Voice
                </button>
              </div>

              {accessSub === 'motor' ? (
                <div className="space-y-2.5">
                  {renderToggleChip(
                    'Single-Touch Companion',
                    prefs.singleTouchCompanion,
                    () => onUpdatePrefs({ singleTouchCompanion: !prefs.singleTouchCompanion })
                  )}

                  <div className="p-3 rounded-2xl bg-[#F6F7F9] border border-black/10 space-y-2.5">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-0.5">
                        <span className="font-medium text-[#141418]">Global Stabilization</span>
                        <span className="font-mono tabular-nums text-[11px] text-[#C84023]">
                          {Math.round(prefs.globalStabilization * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round(prefs.globalStabilization * 100)}
                        onChange={(e) =>
                          onUpdatePrefs({ globalStabilization: Number(e.target.value) / 100 })
                        }
                        aria-label="Global Stroke Stabilization percentage"
                        className="w-full studio-slider h-6"
                      />
                    </div>

                    <div className="pt-2 border-t border-black/10">
                      <div className="flex items-center justify-between text-xs mb-0.5">
                        <span className="font-medium text-[#141418]">Tremor Filtering</span>
                        <span className="font-mono tabular-nums text-[11px] text-[#C84023]">
                          {Math.round(prefs.globalMotionFiltering * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round(prefs.globalMotionFiltering * 100)}
                        onChange={(e) =>
                          onUpdatePrefs({ globalMotionFiltering: Number(e.target.value) / 100 })
                        }
                        aria-label="Global Motion Filtering tremor assistance percentage"
                        className="w-full studio-slider h-6"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10">
                    {(
                      [
                        { id: 'default', label: 'Default Text' },
                        { id: 'large', label: 'Large Text' },
                        { id: 'xlarge', label: 'XL Text' },
                      ] as { id: AccessibilityTextScale; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={prefs.textScale === opt.id}
                        onClick={() => onUpdatePrefs({ textScale: opt.id })}
                        className={`min-h-[36px] px-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                          prefs.textScale === opt.id
                            ? 'bg-[#E85D3F] text-white'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {renderToggleChip('Color Names', prefs.colorNotifications, () =>
                      onUpdatePrefs({ colorNotifications: !prefs.colorNotifications })
                    )}
                    {renderToggleChip('Color Cards', prefs.colorCardsView, () =>
                      onUpdatePrefs({ colorCardsView: !prefs.colorCardsView })
                    )}
                    {renderToggleChip('High Contrast', prefs.highContrastUI, () =>
                      onUpdatePrefs({ highContrastUI: !prefs.highContrastUI })
                    )}
                    {renderToggleChip('Reduce Motion', prefs.reduceMotion, () =>
                      onUpdatePrefs({ reduceMotion: !prefs.reduceMotion })
                    )}
                    {renderToggleChip('Hover Preview', prefs.hoverBrushPreview, () =>
                      onUpdatePrefs({ hoverBrushPreview: !prefs.hoverBrushPreview })
                    )}
                    {renderToggleChip('Bold Cursor', prefs.highContrastCursor, () =>
                      onUpdatePrefs({ highContrastCursor: !prefs.highContrastCursor })
                    )}
                    {renderToggleChip('UI Sounds', prefs.feedbackSounds, () => {
                      const next = !prefs.feedbackSounds;
                      onUpdatePrefs({ feedbackSounds: next });
                      if (next) playStudioCue('action');
                    })}
                    {renderToggleChip('Voice Readout', prefs.spokenFeedback, () => {
                      const next = !prefs.spokenFeedback;
                      onUpdatePrefs({ spokenFeedback: next });
                      if (next) {
                        speakAccessibilityText('Spoken accessibility feedback enabled', true);
                      } else {
                        stopAccessibilitySpeech();
                      }
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
