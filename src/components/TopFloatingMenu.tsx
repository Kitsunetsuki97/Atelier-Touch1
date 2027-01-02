import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BookmarkPlus,
  ChevronDown,
  CircleHelp,
  Clipboard,
  Cloud,
  Compass,
  Download,
  EyeOff,
  Hand,
  Layers as LayersIcon,
  LayoutGrid,
  MessageSquarePlus,
  MoreHorizontal,
  Pause,
  PenTool,
  Play,
  Redo2,
  RotateCcw,
  Settings,
  Share2,
  Sparkles,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { ActionsTab } from './ActionsPopover';
import { VideoRemoteStatus } from './VideoInspirationWindow';
import { formatTimestamp } from '../utils/inspirationVideos';
import { ARTIST_MODE_PROFILES, ArtistModeProfile } from '../utils/artistModes';

interface TopFloatingMenuProps {
  visible: boolean;
  menuOpen: boolean;
  cleanMode?: boolean;
  modeProfile?: ArtistModeProfile;
  headerLeftTaken: boolean;
  headerRightTaken: boolean;
  canUndo: boolean;
  canRedo: boolean;
  rotationDeg: number;
  guidesActive?: boolean;
  hasClipboard?: boolean;
  videosOpen?: boolean;
  videoStatus?: VideoRemoteStatus;
  cloudSignedIn?: boolean;
  collapsed?: boolean;
  insetLeft?: number;
  insetRight?: number;
  uiScale?: number;
  isLandscapePhone?: boolean;
  collabConnected?: boolean;
  collabPartnerCount?: number;
  collabUnreadCount?: number;
  onToggleMenu: () => void;
  onToggleCollapsed?: (collapsed: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  onResetRotation: () => void;
  onOpenGallery: () => void;
  onShareImmediately: () => void;
  onOpenGuides?: () => void;
  onOpenCloudSync?: () => void;
  onOpenActionsTab: (tab: ActionsTab) => void;
  onPasteFromClipboard?: () => void;
  onOpenCollab?: () => void;
  onOpenHelpGuide?: () => void;
  onOpenFeedback?: () => void;
  onToggleHideUi?: () => void;
  onQuickExportPng?: () => void;
  onQuickExportTransparentPng?: () => void;
  onQuickExportJpg?: () => void;
  onVideoTogglePlayPause?: () => void;
  onVideoRewind?: () => void;
  onVideoPlaceTimestamp?: () => void;
  phoneUnifiedControls?: {
    layersCount: number;
    layersOpen: boolean;
    onToggleLayers: () => void;
  };
}

const MONO_DROP =
  'drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(20,20,24,0.18)]';

export const TopFloatingMenu: React.FC<TopFloatingMenuProps> = ({
  visible,
  menuOpen,
  cleanMode = false,
  modeProfile = ARTIST_MODE_PROFILES.pro,
  headerLeftTaken,
  headerRightTaken,
  canUndo,
  canRedo,
  rotationDeg,
  guidesActive = false,
  hasClipboard = false,
  videosOpen = false,
  videoStatus,
  cloudSignedIn = false,
  collapsed,
  insetLeft = 0,
  insetRight = 0,
  uiScale = 1,
  isLandscapePhone = false,
  collabConnected = false,
  collabPartnerCount = 0,
  collabUnreadCount = 0,
  onToggleMenu,
  onToggleCollapsed,
  onUndo,
  onRedo,
  onResetRotation,
  onOpenGallery,
  onShareImmediately,
  onOpenGuides,
  onOpenCloudSync,
  onOpenActionsTab,
  onPasteFromClipboard,
  onOpenCollab,
  onOpenHelpGuide,
  onOpenFeedback,
  onToggleHideUi,
  onQuickExportPng,
  onQuickExportTransparentPng,
  onQuickExportJpg,
  onVideoTogglePlayPause,
  onVideoRewind,
  onVideoPlaceTimestamp,
  phoneUnifiedControls,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const [studioToolsExpanded, setStudioToolsExpanded] = useState(false);
  const [exportExpanded, setExportExpanded] = useState(false);
  const toolbarCollapsed = collapsed ?? localCollapsed;
  const setToolbarCollapsed = (next: boolean) => {
    if (onToggleCollapsed) onToggleCollapsed(next);
    else setLocalCollapsed(next);
  };
  // Live vertical drag state for the pullable/retractable toolbar head
  const [headDragY, setHeadDragY] = useState(0);
  const [isHeadDragging, setIsHeadDragging] = useState(false);
  const headDragStartYRef = useRef<number | null>(null);
  const headDragStartTimeRef = useRef<number>(0);
  const headDragMovedRef = useRef(false);

  const [pullDragY, setPullDragY] = useState(0);
  const [isPullDragging, setIsPullDragging] = useState(false);
  const pullStartYRef = useRef<number | null>(null);
  const pullStartTimeRef = useRef<number>(0);
  const pullMovedRef = useRef(false);

  // Press-and-hold rapid history stepping for Undo & Redo
  const repeatTimeoutRef = useRef<number | null>(null);
  const repeatIntervalRef = useRef<number | null>(null);
  const undoCbRef = useRef(onUndo);
  const redoCbRef = useRef(onRedo);
  undoCbRef.current = onUndo;
  redoCbRef.current = onRedo;

  const stopHistoryRepeat = () => {
    if (repeatTimeoutRef.current !== null) {
      window.clearTimeout(repeatTimeoutRef.current);
      repeatTimeoutRef.current = null;
    }
    if (repeatIntervalRef.current !== null) {
      window.clearInterval(repeatIntervalRef.current);
      repeatIntervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopHistoryRepeat();
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      setStudioToolsExpanded(false);
      setExportExpanded(false);
    }
  }, [menuOpen]);

  useEffect(() => {
    setHeadDragY(0);
    setIsHeadDragging(false);
    setPullDragY(0);
    setIsPullDragging(false);
  }, [toolbarCollapsed]);

  const startHistoryPress = (dir: 'undo' | 'redo') => {
    stopHistoryRepeat();
    if (dir === 'undo') undoCbRef.current();
    else redoCbRef.current();

    repeatTimeoutRef.current = window.setTimeout(() => {
      repeatIntervalRef.current = window.setInterval(() => {
        if (dir === 'undo') undoCbRef.current();
        else redoCbRef.current();
      }, 95);
    }, 340);
  };

  if (!visible) return null;

  const socialLive = collabConnected || collabUnreadCount > 0;
  const hasActiveBadge = guidesActive || socialLive || (modeProfile.showCloudSync && cloudSignedIn);
  const closeMenu = () => {
    setStudioToolsExpanded(false);
    setExportExpanded(false);
    if (menuOpen) onToggleMenu();
  };

  const retractToolbarHead = () => {
    closeMenu();
    setHeadDragY(0);
    setIsHeadDragging(false);
    setToolbarCollapsed(true);
  };

  const expandToolbarHead = () => {
    setPullDragY(0);
    setIsPullDragging(false);
    setToolbarCollapsed(false);
  };

  // Pointer-captured vertical pull-down gesture on the retracted top pull-tab
  const handlePullTabPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer events
    }
    pullStartYRef.current = e.clientY;
    pullStartTimeRef.current = performance.now();
    pullMovedRef.current = false;
    setIsPullDragging(true);
    setPullDragY(0);
  };

  const handlePullTabPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pullStartYRef.current === null) return;
    e.stopPropagation();
    const dy = e.clientY - pullStartYRef.current;
    if (Math.abs(dy) > 5) pullMovedRef.current = true;
    const damped =
      dy >= 0 ? Math.min(46, dy * 0.85) : Math.max(-6, dy * 0.25);
    setPullDragY(damped);
  };

  const handlePullTabPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pullStartYRef.current === null) return;
    e.stopPropagation();
    const dy = e.clientY - pullStartYRef.current;
    const dt = Math.max(16, performance.now() - pullStartTimeRef.current);
    const velocity = dy / dt; // px/ms
    const moved = pullMovedRef.current;
    pullStartYRef.current = null;
    pullMovedRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setIsPullDragging(false);
    setPullDragY(0);
    if (!moved || dy >= 18 || (dy > 8 && velocity > 0.35)) {
      expandToolbarHead();
    }
  };

  const handlePullTabPointerCancel = () => {
    pullStartYRef.current = null;
    pullMovedRef.current = false;
    setIsPullDragging(false);
    setPullDragY(0);
  };

  // Pointer-captured vertical drag-up gesture on the expanded top bar retract handle
  const handleRetractHandlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    headDragStartYRef.current = e.clientY;
    headDragStartTimeRef.current = performance.now();
    headDragMovedRef.current = false;
    setIsHeadDragging(true);
    setHeadDragY(0);
  };

  const handleRetractHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (headDragStartYRef.current === null) return;
    e.stopPropagation();
    const dy = e.clientY - headDragStartYRef.current;
    if (Math.abs(dy) > 5) headDragMovedRef.current = true;
    const clamped =
      dy <= 0 ? Math.max(-64, dy) : Math.min(12, dy * 0.22);
    setHeadDragY(clamped);
  };

  const handleRetractHandlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (headDragStartYRef.current === null) return;
    e.stopPropagation();
    const dy = e.clientY - headDragStartYRef.current;
    const dt = Math.max(16, performance.now() - headDragStartTimeRef.current);
    const velocity = dy / dt;
    const moved = headDragMovedRef.current;
    headDragStartYRef.current = null;
    headDragMovedRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setIsHeadDragging(false);
    setHeadDragY(0);
    if (!moved || dy <= -22 || (dy < -10 && velocity < -0.35)) {
      retractToolbarHead();
    }
  };

  const handleRetractHandlePointerCancel = () => {
    headDragStartYRef.current = null;
    headDragMovedRef.current = false;
    setIsHeadDragging(false);
    setHeadDragY(0);
  };

  const headPullProgress = Math.max(0, Math.min(1, -headDragY / 56));
  const tabPullProgress = Math.max(0, Math.min(1, pullDragY / 36));
  const safeTopScale = Math.min(phoneUnifiedControls ? 1.32 : 1.45, Math.max(0.75, uiScale));
  const clusterScaleStyle = (origin: string): React.CSSProperties | undefined =>
    safeTopScale !== 1
      ? { transform: `scale(${safeTopScale})`, transformOrigin: origin }
      : undefined;

  return (
    <>
      {/* Subtle tap-outside backdrop while floating bubbles are open */}
      {menuOpen && !toolbarCollapsed && (
        <div
          className="fixed inset-0 z-[35] bg-black/10"
          onPointerDown={(e) => {
            e.stopPropagation();
            closeMenu();
          }}
        />
      )}

      {/* Retracted Pull-Down Tab (pull down or tap to reveal toolbar head) */}
      <AnimatePresence>
        {toolbarCollapsed && (
          <motion.div
            key="top-toolbar-pull-tab"
            data-studio-toolbar=""
            initial={{ opacity: 0, y: -18 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: prefersReducedMotion
                ? { duration: 0.08 }
                : { type: 'spring', stiffness: 480, damping: 32, mass: 0.7 },
            }}
            exit={{
              opacity: 0,
              y: -14,
              transition: { duration: 0.12 },
            }}
            className="fixed top-0 left-1/2 -translate-x-1/2 z-40 pt-[env(safe-area-inset-top)] pointer-events-auto"
            style={
              insetLeft > 0 || insetRight > 0
                ? { left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)` }
                : undefined
            }
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={(e) => {
                // Keyboard activation fallback; pointer activation is handled in pointerUp
                if (e.detail === 0) expandToolbarHead();
              }}
              onPointerDown={handlePullTabPointerDown}
              onPointerMove={handlePullTabPointerMove}
              onPointerUp={handlePullTabPointerUp}
              onPointerCancel={handlePullTabPointerCancel}
              aria-label="Pull down or tap to show top toolbar"
              title="Pull down or tap to show top toolbar"
              className="min-w-[76px] min-h-[36px] px-7 pt-2.5 pb-4 flex flex-col items-center justify-start gap-1 touch-none cursor-ns-resize select-none"
              style={{
                transform: `translateY(${pullDragY}px)`,
                transition: isPullDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <span
                className="h-[5px] rounded-full bg-[#141418] border border-white/90 shadow-[0_2px_8px_rgba(20,20,24,0.3)]"
                style={{
                  width: `${42 + Math.round(tabPullProgress * 18)}px`,
                  transition: isPullDragging ? 'none' : 'width 180ms ease-out',
                }}
                aria-hidden="true"
              />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Expanded Pullable & Retractable Top Bar Head */}
      <AnimatePresence>
        {!toolbarCollapsed && (
          <motion.header
            key="top-toolbar-head"
            data-studio-toolbar=""
            initial={{ opacity: 0, y: -56 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: prefersReducedMotion
                ? { duration: 0.08 }
                : { type: 'spring', stiffness: 460, damping: 32, mass: 0.72 },
            }}
            exit={{
              opacity: 0,
              y: -52,
              transition: { duration: 0.14, ease: [0.4, 0, 1, 1] },
            }}
            className={`fixed ${isLandscapePhone ? 'top-1' : 'top-2 min-[400px]:top-2.5'} inset-x-0 ${
              menuOpen ? 'z-40' : 'z-30'
            } flex flex-col pt-[env(safe-area-inset-top)] pointer-events-none`}
            style={{
              paddingLeft: `calc(env(safe-area-inset-left, 0px) + ${(headerLeftTaken ? 58 : 8) + insetLeft}px)`,
              paddingRight: `calc(env(safe-area-inset-right, 0px) + ${(headerRightTaken ? 58 : 8) + insetRight}px)`,
            }}
          >
            <div
              className="relative w-full flex items-center justify-between gap-1"
              style={{
                transform: `translateY(${headDragY}px)`,
                opacity: 1 - headPullProgress * 0.45,
                transition: isHeadDragging
                  ? 'none'
                  : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out',
              }}
            >
              {/* Left: Undo / Redo / Rotation Reset */}
              <div
                className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 shrink-0"
                style={clusterScaleStyle('left center')}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  disabled={!canUndo}
                  aria-label="Undo last stroke (hold for rapid undo)"
                  title="Undo (Ctrl+Z)"
                  onClick={(e) => {
                    if (e.detail === 0 && canUndo) onUndo();
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (!canUndo) return;
                    startHistoryPress('undo');
                  }}
                  onPointerUp={stopHistoryRepeat}
                  onPointerLeave={stopHistoryRepeat}
                  onPointerCancel={stopHistoryRepeat}
                  className={`w-10 h-10 min-[400px]:w-11 min-[400px]:h-11 ${isLandscapePhone ? '!h-9' : ''} flex items-center justify-center text-[#141418] hover:scale-110 disabled:opacity-30 active:scale-90 transition ${MONO_DROP}`}
                >
                  <Undo2 className="w-[21px] h-[21px] min-[400px]:w-[22px] min-[400px]:h-[22px]" />
                </button>

                <button
                  type="button"
                  disabled={!canRedo}
                  aria-label="Redo last stroke (hold for rapid redo)"
                  title="Redo (Ctrl+Shift+Z)"
                  onClick={(e) => {
                    if (e.detail === 0 && canRedo) onRedo();
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (!canRedo) return;
                    startHistoryPress('redo');
                  }}
                  onPointerUp={stopHistoryRepeat}
                  onPointerLeave={stopHistoryRepeat}
                  onPointerCancel={stopHistoryRepeat}
                  className={`w-10 h-10 min-[400px]:w-11 min-[400px]:h-11 ${isLandscapePhone ? '!h-9' : ''} flex items-center justify-center text-[#141418] hover:scale-110 disabled:opacity-30 active:scale-90 transition ${MONO_DROP}`}
                >
                  <Redo2 className="w-[21px] h-[21px] min-[400px]:w-[22px] min-[400px]:h-[22px]" />
                </button>

                {rotationDeg !== 0 && (
                  <button
                    type="button"
                    onClick={onResetRotation}
                    aria-label={`Reset canvas rotation from ${rotationDeg} degrees to 0 degrees`}
                    title="Reset canvas rotation to 0°"
                    className={`h-10 px-1.5 flex items-center gap-1 text-[11px] font-mono tabular-nums font-semibold text-[#141418] hover:scale-105 active:scale-90 transition whitespace-nowrap ${MONO_DROP}`}
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>{rotationDeg}°</span>
                  </button>
                )}
              </div>

              {/* Center: Three-Dot Arc Menu Button + Dedicated Non-Overlapping Pull-Up Retract Pill */}
              <div
                className="pointer-events-auto absolute left-1/2 -translate-x-1/2 top-0 flex flex-col items-center z-10"
                style={{
                  ...(insetLeft > 0 || insetRight > 0
                    ? { left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)` }
                    : {}),
                  ...(safeTopScale !== 1
                    ? { transform: `translateX(-50%) scale(${safeTopScale})`, transformOrigin: 'center top' }
                    : {}),
                }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    setStudioToolsExpanded(false);
                    setExportExpanded(false);
                    onToggleMenu();
                  }}
                  aria-label={
                    menuOpen
                      ? 'Close menu'
                      : cleanMode
                      ? 'Open menu (Export, Share, Guides, Settings)'
                      : 'Open menu (Social, Guides, Paste, Settings, Help)'
                  }
                  aria-expanded={menuOpen}
                  title={
                    cleanMode
                      ? 'Export, Share, Guides & Settings'
                      : 'Social, Guides, Paste, Settings & Help'
                  }
                  className={`relative w-10 h-10 min-[400px]:w-11 min-[400px]:h-11 ${
                    isLandscapePhone ? '!h-9' : ''
                  } rounded-full flex items-center justify-center transition active:scale-90 shrink-0 ${
                    menuOpen
                      ? 'bg-[#E85D3F] text-white shadow-[0_6px_18px_rgba(232,93,63,0.4)]'
                      : `text-[#141418] hover:scale-110 ${MONO_DROP}`
                  }`}
                >
                  {menuOpen ? (
                    <X className="w-[20px] h-[20px]" />
                  ) : (
                    <MoreHorizontal className="w-[23px] h-[23px]" />
                  )}
                  {hasActiveBadge && !menuOpen && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-2 right-1.5 w-2 h-2 rounded-full border-[1.5px] border-white ${
                        socialLive ? 'bg-[#E85D3F]' : 'bg-[#141418]'
                      }`}
                    />
                  )}
                </button>

                {/* Dedicated generous pull-up / tap handle cleanly below ••• button */}
                {!menuOpen && (
                  <button
                    type="button"
                    onClick={(e) => {
                      if (e.detail === 0) retractToolbarHead();
                    }}
                    onPointerDown={handleRetractHandlePointerDown}
                    onPointerMove={handleRetractHandlePointerMove}
                    onPointerUp={handleRetractHandlePointerUp}
                    onPointerCancel={handleRetractHandlePointerCancel}
                    aria-label="Drag up or tap to retract top toolbar"
                    title="Drag up or tap to retract top toolbar"
                    className="mt-0.5 min-w-[68px] min-h-[26px] px-5 py-2 flex items-center justify-center touch-none cursor-ns-resize select-none group"
                  >
                    <span
                      aria-hidden="true"
                      className="h-[4.5px] rounded-full bg-[#141418]/55 group-hover:bg-[#141418]/85 border border-white/90 shadow-[0_1px_5px_rgba(20,20,24,0.22)] transition-colors"
                      style={{
                        width: `${34 + Math.round(headPullProgress * 14)}px`,
                      }}
                    />
                  </button>
                )}
              </div>

              {/* Right: Hide UI + Gallery (+ unified compact Layers on phone) */}
              <div
                className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 shrink-0"
                style={clusterScaleStyle('right center')}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {onToggleHideUi && (
                  <button
                    type="button"
                    onClick={() => {
                      closeMenu();
                      onToggleHideUi();
                    }}
                    aria-label="Hide studio UI (fullscreen canvas)"
                    title="Hide UI (Fullscreen)"
                    className={`w-9 h-9 min-[400px]:w-10 min-[400px]:h-10 ${
                      isLandscapePhone ? '!h-9' : ''
                    } rounded-full flex items-center justify-center text-[#141418] hover:scale-110 active:scale-90 transition shrink-0 ${MONO_DROP}`}
                  >
                    <EyeOff className="w-[19px] h-[19px] min-[400px]:w-[20px] min-[400px]:h-[20px]" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    closeMenu();
                    onOpenGallery();
                  }}
                  aria-label="Open Gallery — create, switch, and organize artworks"
                  title="Gallery"
                  className={`${
                    phoneUnifiedControls
                      ? 'w-9 h-9 min-[400px]:w-10 min-[400px]:h-10'
                      : 'w-10 h-10 min-[400px]:w-11 min-[400px]:h-11 sm:w-auto sm:px-2'
                  } ${
                    isLandscapePhone ? '!h-9' : ''
                  } flex items-center justify-center gap-1.5 text-xs font-semibold text-[#141418] hover:scale-108 active:scale-90 transition whitespace-nowrap shrink-0 ${MONO_DROP}`}
                >
                  <LayoutGrid className="w-[20px] h-[20px] min-[400px]:w-[21px] min-[400px]:h-[21px] shrink-0" />
                  {!phoneUnifiedControls && <span className="hidden sm:inline">Gallery</span>}
                </button>

                {phoneUnifiedControls && (
                  <button
                    type="button"
                    onClick={() => {
                      closeMenu();
                      phoneUnifiedControls.onToggleLayers();
                    }}
                    aria-label={`Layers panel (${phoneUnifiedControls.layersCount} layers)`}
                    aria-expanded={phoneUnifiedControls.layersOpen}
                    title={`Layers (${phoneUnifiedControls.layersCount})`}
                    className={`relative w-9 h-9 min-[400px]:w-10 min-[400px]:h-10 ${
                      isLandscapePhone ? '!h-9' : ''
                    } rounded-full flex items-center justify-center transition active:scale-90 shrink-0 ${
                      phoneUnifiedControls.layersOpen
                        ? 'bg-white/95 ring-2 ring-[#E85D3F]/70 text-[#141418] shadow-sm'
                        : `text-[#141418] hover:scale-108 ${MONO_DROP}`
                    }`}
                  >
                    <LayersIcon className="w-[19px] h-[19px] min-[400px]:w-[20px] min-[400px]:h-[20px]" />
                    <span
                      className={`absolute top-0.5 right-0 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-mono font-bold tabular-nums flex items-center justify-center shadow ${
                        phoneUnifiedControls.layersOpen
                          ? 'bg-[#E85D3F] text-white ring-1 ring-white'
                          : 'bg-[#141418] text-white ring-1 ring-white/90'
                      }`}
                    >
                      {phoneUnifiedControls.layersCount}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </motion.header>
        )}
      </AnimatePresence>

      {/* Streamlined Compact Top Menu with Collapsible Studio Tools Drawer */}
      <AnimatePresence>
        {menuOpen && (() => {
          const hasQuickExport = Boolean(
            onQuickExportPng || onQuickExportTransparentPng || onQuickExportJpg
          );
          const hasStudioToolBadge =
            socialLive || (modeProfile.showCloudSync && cloudSignedIn);
          const centerTopPx = isLandscapePhone ? 46 : 56;

          return (
            <motion.div
              data-studio-toolbar=""
              role="menu"
              aria-label="Studio top menu"
              initial={{ opacity: 0, y: -10, scale: 0.95 }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: prefersReducedMotion
                  ? { duration: 0.08 }
                  : { type: 'spring', stiffness: 480, damping: 32, mass: 0.72 },
              }}
              exit={{
                opacity: 0,
                y: -8,
                scale: 0.95,
                transition: { duration: 0.11 },
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="fixed z-40 left-1/2 -translate-x-1/2 w-[308px] sm:w-[332px] max-w-[calc(100vw-20px)] rounded-2xl bg-white/[0.97] border border-black/12 shadow-[0_14px_36px_rgba(20,20,24,0.22)] p-2 pointer-events-auto"
              style={{
                top: `calc(env(safe-area-inset-top, 0px) + ${centerTopPx}px)`,
                ...(insetLeft > 0 || insetRight > 0
                  ? { left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)` }
                  : {}),
              }}
            >
              {/* Primary Everyday Actions Row */}
              <div className="grid grid-cols-4 gap-1.5">
                {onOpenGuides && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMenu();
                      onOpenGuides();
                    }}
                    className={`py-2 px-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition active:scale-95 touch-manipulation ${
                      guidesActive
                        ? 'bg-[#E85D3F] border-[#E85D3F] text-white shadow-sm'
                        : 'bg-[#F6F6F8] hover:bg-[#EFEFF3] border-black/8 text-[#141418]'
                    }`}
                  >
                    <Compass className="w-[17px] h-[17px]" />
                    <span>Guides</span>
                  </button>
                )}

                {hasQuickExport ? (
                  <button
                    type="button"
                    role="menuitem"
                    aria-expanded={exportExpanded}
                    onClick={() => {
                      setStudioToolsExpanded(false);
                      setExportExpanded((prev) => !prev);
                    }}
                    className={`py-2 px-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition active:scale-95 touch-manipulation ${
                      exportExpanded
                        ? 'bg-[#141418] border-[#141418] text-white shadow-sm'
                        : 'bg-[#F6F6F8] hover:bg-[#EFEFF3] border-black/8 text-[#141418]'
                    }`}
                  >
                    <Download className="w-[17px] h-[17px]" />
                    <span>Export</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMenu();
                      onShareImmediately();
                    }}
                    className="py-2 px-1.5 rounded-xl border bg-[#F6F6F8] hover:bg-[#EFEFF3] border-black/8 text-[#141418] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition active:scale-95 touch-manipulation"
                  >
                    <Share2 className="w-[17px] h-[17px]" />
                    <span>Share</span>
                  </button>
                )}

                {onPasteFromClipboard && (!cleanMode || hasClipboard) && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeMenu();
                      onPasteFromClipboard();
                    }}
                    className={`py-2 px-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition active:scale-95 touch-manipulation ${
                      hasClipboard
                        ? 'bg-[#F6F6F8] hover:bg-[#EFEFF3] border-black/8 text-[#141418]'
                        : 'bg-[#F6F6F8]/60 border-black/6 text-[#141418]/45'
                    }`}
                  >
                    <Clipboard className="w-[17px] h-[17px]" />
                    <span>Paste</span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenu();
                    onOpenActionsTab('layout');
                  }}
                  className="py-2 px-1.5 rounded-xl border bg-[#F6F6F8] hover:bg-[#EFEFF3] border-black/8 text-[#141418] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition active:scale-95 touch-manipulation"
                >
                  <Settings className="w-[17px] h-[17px]" />
                  <span>Settings</span>
                </button>
              </div>

              {/* Inline Quick Export Chips */}
              <AnimatePresence initial={false}>
                {exportExpanded && hasQuickExport && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{
                      opacity: 1,
                      height: 'auto',
                      transition: prefersReducedMotion
                        ? { duration: 0.08 }
                        : { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
                    }}
                    exit={{ opacity: 0, height: 0, transition: { duration: 0.11 } }}
                    className="overflow-hidden"
                  >
                    <div className="mt-2 pt-2 border-t border-black/8 flex items-center justify-center gap-1.5">
                      {onQuickExportPng && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeMenu();
                            onQuickExportPng();
                          }}
                          className="flex-1 h-8 px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/8 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                          <span>PNG</span>
                        </button>
                      )}
                      {onQuickExportTransparentPng && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeMenu();
                            onQuickExportTransparentPng();
                          }}
                          aria-label="Export transparent PNG"
                          className="flex-1 h-8 px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/8 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
                        >
                          <span
                            aria-hidden="true"
                            className="w-3.5 h-3.5 rounded-[4px] border border-black/20 studio-checkerboard-sm shrink-0"
                          />
                          <span>Clear</span>
                        </button>
                      )}
                      {onQuickExportJpg && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeMenu();
                            onQuickExportJpg();
                          }}
                          className="flex-1 h-8 px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/8 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 text-[#141418] shrink-0" />
                          <span>JPG</span>
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Collapsible Studio Tools Drawer (Tucks Secondary & Advanced Tools Cleanly Away) */}
              <div className="mt-2 pt-1.5 border-t border-black/8">
                <button
                  type="button"
                  aria-expanded={studioToolsExpanded}
                  onClick={() => {
                    setExportExpanded(false);
                    setStudioToolsExpanded((prev) => !prev);
                  }}
                  className="w-full h-8 px-2.5 rounded-xl hover:bg-black/[0.045] flex items-center justify-between text-[12px] font-semibold text-[#141418] transition active:scale-[0.99] touch-manipulation"
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#E85D3F]" />
                    <span>Studio Tools</span>
                    {hasStudioToolBadge && !studioToolsExpanded && (
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full ${
                          socialLive ? 'bg-[#E85D3F]' : 'bg-[#141418]'
                        }`}
                      />
                    )}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#6B6B76] transition-transform duration-150 ${
                      studioToolsExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {studioToolsExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{
                        opacity: 1,
                        height: 'auto',
                        transition: prefersReducedMotion
                          ? { duration: 0.08 }
                          : { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                      }}
                      exit={{ opacity: 0, height: 0, transition: { duration: 0.12 } }}
                      className="overflow-hidden"
                    >
                      <div className="pt-1.5 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeMenu();
                            onOpenActionsTab('spen');
                          }}
                          className="h-9 px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/8 flex items-center gap-2 text-[11.5px] font-semibold text-[#141418] transition active:scale-95"
                        >
                          <PenTool className="w-3.5 h-3.5 text-[#52525E] shrink-0" />
                          <span className="truncate">S-Pen & Stylus</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeMenu();
                            onOpenActionsTab('gestures');
                          }}
                          className="h-9 px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/8 flex items-center gap-2 text-[11.5px] font-semibold text-[#141418] transition active:scale-95"
                        >
                          <Hand className="w-3.5 h-3.5 text-[#52525E] shrink-0" />
                          <span className="truncate">Touch Gestures</span>
                        </button>

                        {!cleanMode && onOpenCollab && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              closeMenu();
                              onOpenCollab();
                            }}
                            className={`h-9 px-2.5 rounded-xl border flex items-center gap-2 text-[11.5px] font-semibold transition active:scale-95 ${
                              socialLive
                                ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                                : 'bg-[#F6F6F8] hover:bg-[#ECECF2] border-black/8 text-[#141418]'
                            }`}
                          >
                            <Users className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {collabConnected
                                ? `Live ${Math.max(1, collabPartnerCount)}/2`
                                : 'Draw Together'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeMenu();
                            onShareImmediately();
                          }}
                          className="h-9 px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/8 flex items-center gap-2 text-[11.5px] font-semibold text-[#141418] transition active:scale-95"
                        >
                          <Share2 className="w-3.5 h-3.5 text-[#52525E] shrink-0" />
                          <span className="truncate">Share Artwork</span>
                        </button>

                        {!cleanMode && onOpenCloudSync && modeProfile.showCloudSync && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              closeMenu();
                              onOpenCloudSync();
                            }}
                            className={`h-9 px-2.5 rounded-xl border flex items-center gap-2 text-[11.5px] font-semibold transition active:scale-95 ${
                              cloudSignedIn
                                ? 'bg-[#E85D3F]/12 border-[#E85D3F]/35 text-[#C84023]'
                                : 'bg-[#F6F6F8] hover:bg-[#ECECF2] border-black/8 text-[#141418]'
                            }`}
                          >
                            <Cloud className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {cloudSignedIn ? 'Cloud Synced' : 'Cloud Sync'}
                            </span>
                          </button>
                        )}

                        {!cleanMode && onOpenHelpGuide && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              closeMenu();
                              onOpenHelpGuide();
                            }}
                            className="h-9 px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/8 flex items-center gap-2 text-[11.5px] font-semibold text-[#141418] transition active:scale-95"
                          >
                            <CircleHelp className="w-3.5 h-3.5 text-[#52525E] shrink-0" />
                            <span className="truncate">Help & Gestures</span>
                          </button>
                        )}

                        {onOpenFeedback && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              closeMenu();
                              onOpenFeedback();
                            }}
                            className="h-9 px-2.5 rounded-xl bg-[#F6F6F8] hover:bg-[#ECECF2] border border-black/8 flex items-center gap-2 text-[11.5px] font-semibold text-[#141418] transition active:scale-95"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5 text-[#52525E] shrink-0" />
                            <span className="truncate">Send Feedback</span>
                          </button>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Hands-Free Video Remote (floats cleanly below the top bar only while Videos is open) */}
      {videosOpen && onVideoTogglePlayPause && onVideoPlaceTimestamp && (
        <div
          data-studio-toolbar=""
          role="group"
          aria-label="Hands-free video remote controls"
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed top-[58px] left-1/2 -translate-x-1/2 z-30 pt-[env(safe-area-inset-top)] flex items-center gap-2.5"
          style={
            insetLeft > 0 || insetRight > 0
              ? { left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)` }
              : undefined
          }
        >
          <button
            type="button"
            onClick={onVideoTogglePlayPause}
            aria-label={videoStatus?.isPlaying ? 'Pause video' : 'Play video'}
            className={`h-9 px-1.5 flex items-center justify-center gap-1.5 text-[#141418] hover:scale-108 active:scale-90 transition whitespace-nowrap shrink-0 ${MONO_DROP}`}
          >
            {videoStatus?.isPlaying ? (
              <Pause className="w-4 h-4 fill-current shrink-0" />
            ) : (
              <Play className="w-4 h-4 fill-current shrink-0" />
            )}
            {videoStatus && (
              <span className="text-[11px] font-mono tabular-nums font-semibold">
                {formatTimestamp(videoStatus.currentTimeSec)}
              </span>
            )}
          </button>

          {onVideoRewind && (
            <button
              type="button"
              onClick={onVideoRewind}
              aria-label="Rewind video 5 seconds"
              className={`w-8 h-8 flex items-center justify-center text-[#141418] hover:scale-110 active:scale-90 transition shrink-0 ${MONO_DROP}`}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onVideoPlaceTimestamp}
            aria-label="Place timestamp at current video time"
            className={`h-9 px-1.5 flex items-center justify-center gap-1 text-[#141418] hover:scale-108 active:scale-90 transition whitespace-nowrap shrink-0 ${MONO_DROP}`}
          >
            <BookmarkPlus className="w-4 h-4 shrink-0" />
            <span className="text-[11px] font-semibold">Stamp</span>
          </button>
        </div>
      )}
    </>
  );
};
