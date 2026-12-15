import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { getPanelMotionProps } from './PanelMotion';
import {
  BookOpen,
  BookmarkPlus,
  ChevronUp,
  FlipHorizontal2,
  Frame,
  Image as ImageIcon,
  ImagePlus,
  LayoutGrid,
  Maximize2,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Share2,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { ActionsTab } from './ActionsPopover';
import { PWAInstallButton } from './PWAInstallButton';
import { VideoRemoteStatus } from './VideoInspirationWindow';
import { formatTimestamp } from '../utils/inspirationVideos';

interface TopFloatingMenuProps {
  visible: boolean;
  menuOpen: boolean;
  headerLeftTaken: boolean;
  headerRightTaken: boolean;
  canUndo: boolean;
  canRedo: boolean;
  zoomPercent: number;
  rotationDeg: number;
  referenceVisible: boolean;
  mirrorView: boolean;
  pageAssistEnabled?: boolean;
  videosOpen?: boolean;
  videoStatus?: VideoRemoteStatus;
  insetLeft?: number;
  insetRight?: number;
  onToggleMenu: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onResetRotation: () => void;
  onOpenGallery: () => void;
  onShareImmediately: () => void;
  onAddPhotoLayer: (file: File) => void;
  onOpenReference: () => void;
  onOpenActionsTab: (tab: ActionsTab) => void;
  onFitScreen: () => void;
  onToggleMirrorView: () => void;
  onTogglePageAssist?: () => void;
  onToggleVideos?: () => void;
  onVideoTogglePlayPause?: () => void;
  onVideoRewind?: () => void;
  onVideoPlaceTimestamp?: () => void;
  onOpenQuickMenu: (anchor: { x: number; y: number }) => void;
}

const SpokedWheelIcon: React.FC = () => (
  <svg viewBox="0 0 26 26" className="w-[21px] h-[21px]" fill="none" aria-hidden="true">
    <circle cx="13" cy="13" r="6.6" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="13" cy="13" r="2.1" stroke="currentColor" strokeWidth="1.55" />
    <path
      d="M13 6.5v4.2M7.4 16.2l3.6-2.1M18.6 16.2l-3.6-2.1"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
    />
    {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((deg) => (
      <line
        key={deg}
        x1="13"
        y1="3.5"
        x2="13"
        y2="5.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        transform={`rotate(${deg} 13 13)`}
      />
    ))}
  </svg>
);

export const TopFloatingMenu: React.FC<TopFloatingMenuProps> = ({
  visible,
  menuOpen,
  headerLeftTaken,
  headerRightTaken,
  canUndo,
  canRedo,
  zoomPercent,
  rotationDeg,
  referenceVisible,
  mirrorView,
  pageAssistEnabled = false,
  videosOpen = false,
  videoStatus,
  insetLeft = 0,
  insetRight = 0,
  onToggleMenu,
  onUndo,
  onRedo,
  onResetRotation,
  onOpenGallery,
  onShareImmediately,
  onAddPhotoLayer,
  onOpenReference,
  onOpenActionsTab,
  onFitScreen,
  onToggleMirrorView,
  onTogglePageAssist,
  onToggleVideos,
  onVideoTogglePlayPause,
  onVideoRewind,
  onVideoPlaceTimestamp,
  onOpenQuickMenu,
}) => {
  const imagePickerRef = useRef<HTMLInputElement | null>(null);
  const [addChooserOpen, setAddChooserOpen] = useState(false);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const pillSwipeYRef = useRef<number | null>(null);
  const pillSwipedRef = useRef(false);
  const pullTabYRef = useRef<number | null>(null);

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

  const startHistoryPress = (dir: 'undo' | 'redo') => {
    stopHistoryRepeat();
    if (dir === 'undo') undoCbRef.current();
    else redoCbRef.current();
    repeatTimeoutRef.current = window.setTimeout(() => {
      repeatIntervalRef.current = window.setInterval(() => {
        if (dir === 'undo') undoCbRef.current();
        else redoCbRef.current();
      }, 115);
    }, 380);
  };

  useEffect(() => {
    return () => stopHistoryRepeat();
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      setAddChooserOpen(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggleMenu();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, onToggleMenu]);

  if (!visible) return null;

  if (toolbarCollapsed) {
    return (
      <div
        data-studio-toolbar=""
        className="fixed top-1 left-1/2 -translate-x-1/2 z-30 pt-[env(safe-area-inset-top)]"
        style={
          insetLeft > 0 || insetRight > 0
            ? { left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)` }
            : undefined
        }
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setToolbarCollapsed(false)}
          onPointerDown={(e) => {
            e.stopPropagation();
            pullTabYRef.current = e.clientY;
          }}
          onPointerUp={(e) => {
            if (pullTabYRef.current !== null && e.clientY - pullTabYRef.current > 14) {
              setToolbarCollapsed(false);
            }
            pullTabYRef.current = null;
          }}
          onPointerCancel={() => {
            pullTabYRef.current = null;
          }}
          aria-label="Expand top studio toolbar"
          title="Tap or swipe down to restore top toolbar"
          className="px-5 py-2 rounded-full bg-[#1C1C21]/85 hover:bg-[#282830]/95 backdrop-blur-xl border border-white/14 shadow-lg flex items-center justify-center transition active:scale-95"
        >
          <span className="w-10 h-1 rounded-full bg-white/40" />
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Hidden native image picker triggered immediately by Add -> Photo Layer */}
      <input
        ref={imagePickerRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onAddPhotoLayer(file);
          }
          e.target.value = '';
        }}
      />

      {/* Subtle tap-outside backdrop when the circular ... tray is expanded */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-20"
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleMenu();
          }}
        />
      )}

      {/* Top-Left Paired Undo & Redo Pill (hold for rapid stepping) + Rotation Reset */}
      <div
        data-studio-toolbar=""
        className={`fixed top-2.5 ${
          headerLeftTaken ? 'left-[66px] sm:left-[70px]' : 'left-2.5'
        } z-30 flex items-center gap-1.5 pt-[env(safe-area-inset-top)]`}
        style={
          insetLeft > 0
            ? { left: `${(headerLeftTaken ? 68 : 10) + insetLeft}px` }
            : undefined
        }
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center p-0.5 rounded-full bg-[#1C1C21]/92 backdrop-blur-xl border border-white/14 shadow-2xl">
          <button
            type="button"
            disabled={!canUndo}
            aria-label="Undo last stroke (hold for rapid undo)"
            title="Undo (Ctrl+Z) — tap or hold"
            onClick={(e) => {
              // Keyboard Enter/Space activation (pointer press handled in onPointerDown)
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
            className="w-11 h-11 rounded-full flex items-center justify-center text-[#F4F4F6] hover:bg-white/10 disabled:opacity-30 active:scale-95 transition"
          >
            <Undo2 className="w-[19px] h-[19px]" />
          </button>

          <span className="w-px h-5 bg-white/12" aria-hidden="true" />

          <button
            type="button"
            disabled={!canRedo}
            aria-label="Redo last stroke (hold for rapid redo)"
            title="Redo (Ctrl+Shift+Z) — tap or hold"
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
            className="w-11 h-11 rounded-full flex items-center justify-center text-[#F4F4F6] hover:bg-white/10 disabled:opacity-30 active:scale-95 transition"
          >
            <Redo2 className="w-[19px] h-[19px]" />
          </button>
        </div>

        {rotationDeg !== 0 && (
          <button
            type="button"
            onClick={onResetRotation}
            aria-label={`Reset canvas rotation from ${rotationDeg} degrees to 0 degrees`}
            title="Reset canvas rotation to 0°"
            className="min-h-[44px] px-2.5 rounded-full bg-[#1C1C21]/92 backdrop-blur-xl border border-[#E85D3F]/50 shadow-xl flex items-center gap-1 text-[11px] font-mono tabular-nums text-[#E85D3F] hover:bg-[#282830] active:scale-95 transition whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>{rotationDeg}°</span>
          </button>
        )}
      </div>

      {/* Top-Center Floating "..." Toggle & Expandable Circular Menu Row */}
      <div
        data-studio-toolbar=""
        className="fixed top-2.5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center pt-[env(safe-area-inset-top)] pointer-events-none max-w-[calc(100vw-20px)]"
        style={
          insetLeft > 0 || insetRight > 0
            ? {
                left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)`,
                maxWidth: `calc(100vw - ${insetLeft + insetRight + 20}px)`,
              }
            : undefined
        }
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              if (pillSwipedRef.current) {
                pillSwipedRef.current = false;
                return;
              }
              onToggleMenu();
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              pillSwipeYRef.current = e.clientY;
              pillSwipedRef.current = false;
            }}
            onPointerUp={(e) => {
              if (pillSwipeYRef.current !== null && pillSwipeYRef.current - e.clientY > 20) {
                pillSwipedRef.current = true;
                if (menuOpen) onToggleMenu();
                setToolbarCollapsed(true);
              }
              pillSwipeYRef.current = null;
            }}
            onPointerCancel={() => {
              pillSwipeYRef.current = null;
            }}
            aria-label={menuOpen ? 'Close studio menu' : 'Open studio menu (swipe up to minimize top bar)'}
            aria-expanded={menuOpen}
            title="Studio Menu — tap to open, swipe up to minimize top bar"
            className={`relative w-12 h-12 rounded-full backdrop-blur-xl border shadow-2xl flex items-center justify-center transition active:scale-95 shrink-0 ${
              menuOpen
                ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                : mirrorView || pageAssistEnabled
                ? 'bg-[#1C1C21]/92 border-[#E85D3F]/60 text-[#F4F4F6] hover:bg-[#282830]'
                : 'bg-[#1C1C21]/92 border-white/14 text-[#F4F4F6] hover:bg-[#282830]'
            }`}
          >
            <MoreHorizontal className="w-[22px] h-[22px]" />
            {!menuOpen && (mirrorView || pageAssistEnabled) && (
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#E85D3F] border-2 border-[#121215]"
              />
            )}
          </button>

          {/* 1-Tap Videos Launch Button (when closed) OR Hands-Free Video Remote Controls (when open) */}
          {onToggleVideos && !videosOpen && (
            <button
              type="button"
              onClick={onToggleVideos}
              aria-label="Open Art Inspiration Videos"
              title="Open Art Inspiration Videos to watch & follow along"
              className="h-12 px-3 sm:px-3.5 rounded-full bg-[#1C1C21]/92 hover:bg-[#282830] backdrop-blur-xl border border-white/14 shadow-2xl flex items-center gap-1.5 text-xs font-semibold text-[#F4F4F6] active:scale-95 transition whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4 text-[#E85D3F] fill-[#E85D3F] shrink-0" />
              <span>Videos</span>
            </button>
          )}

          {videosOpen && onVideoTogglePlayPause && onVideoPlaceTimestamp && (
            <div
              role="group"
              aria-label="Hands-free video remote controls"
              className="flex items-center p-0.5 rounded-full bg-[#1C1C21]/92 backdrop-blur-xl border border-[#E85D3F]/45 shadow-2xl shrink-0"
            >
              <button
                type="button"
                onClick={onVideoTogglePlayPause}
                aria-label={
                  videoStatus?.isPlaying
                    ? 'Pause video without touching video window (K)'
                    : 'Play video without touching video window (K)'
                }
                title={
                  videoStatus?.isPlaying
                    ? 'Pause video (K) — hands-free remote'
                    : 'Play video (K) — hands-free remote'
                }
                className={`h-11 ${
                  videoStatus ? 'px-2.5 sm:px-3' : 'w-11'
                } rounded-full flex items-center justify-center gap-1.5 text-[#F4F4F6] hover:bg-white/10 active:scale-95 transition whitespace-nowrap shrink-0`}
              >
                {videoStatus?.isPlaying ? (
                  <Pause className="w-4 h-4 text-[#E85D3F] fill-[#E85D3F] shrink-0" />
                ) : (
                  <Play className="w-4 h-4 text-[#F4F4F6] fill-[#F4F4F6] shrink-0" />
                )}
                {videoStatus && (
                  <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[#E2E2EC]">
                    {formatTimestamp(videoStatus.currentTimeSec)}
                  </span>
                )}
              </button>

              {onVideoRewind && (
                <>
                  <span className="hidden min-[400px]:block w-px h-5 bg-white/12" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={onVideoRewind}
                    aria-label="Rewind video 5 seconds (J)"
                    title="Rewind 5s (J)"
                    className="hidden min-[400px]:flex w-10 h-11 rounded-full items-center justify-center text-[#D4D4E0] hover:text-white hover:bg-white/10 active:scale-95 transition shrink-0"
                  >
                    <RotateCcw className="w-[17px] h-[17px]" />
                  </button>
                </>
              )}

              <span className="w-px h-5 bg-white/12" aria-hidden="true" />

              <button
                type="button"
                onClick={onVideoPlaceTimestamp}
                aria-label="Place timestamp at current video time (T)"
                title="Place timestamp at current video time (T)"
                className="h-11 px-2.5 sm:px-3 rounded-full flex items-center justify-center gap-1.5 text-[#E85D3F] hover:bg-[#E85D3F]/18 active:scale-95 transition whitespace-nowrap shrink-0"
              >
                <BookmarkPlus className="w-[18px] h-[18px] shrink-0" />
                <span className="hidden md:inline text-[11px] font-semibold text-[#F4F4F6]">
                  Stamp
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Expandable Circular Action Row (Sketches-style floating circles right below ...) */}
        <AnimatePresence>
          {menuOpen && (
            <motion.div
              {...getPanelMotionProps('top')}
              className="pointer-events-auto mt-2.5 flex flex-col items-center gap-2"
            >
            <div className="flex items-start justify-center gap-3 sm:gap-3.5 px-1">
              {/* 1. Share Immediately via Native Phone Share Sheet */}
              <button
                type="button"
                onClick={onShareImmediately}
                aria-label="Share artwork image immediately"
                title="Share artwork image"
                className="flex flex-col items-center gap-1 group"
              >
                <span className="w-12 h-12 rounded-full bg-[#1C1C21]/95 backdrop-blur-xl border border-white/14 shadow-2xl flex items-center justify-center text-[#F4F4F6] group-hover:bg-[#282830] group-active:scale-95 transition">
                  <Share2 className="w-[20px] h-[20px]" />
                </span>
                <span className="text-[10.5px] font-medium text-[#E8E8F2] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Share
                </span>
              </button>

              {/* 2. Add Photo Layer or Reference Picture */}
              <button
                type="button"
                onClick={() => setAddChooserOpen((prev) => !prev)}
                aria-label="Add Photo Layer or Reference Picture"
                aria-expanded={addChooserOpen}
                title="Add — Photo Layer or Reference Picture"
                className="flex flex-col items-center gap-1 group"
              >
                <span
                  className={`w-12 h-12 rounded-full backdrop-blur-xl border shadow-2xl flex items-center justify-center group-active:scale-95 transition ${
                    addChooserOpen || referenceVisible
                      ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                      : 'bg-[#1C1C21]/95 border-white/14 text-[#F4F4F6] group-hover:bg-[#282830]'
                  }`}
                >
                  <Plus className="w-[22px] h-[22px]" strokeWidth={2.2} />
                </span>
                <span className="text-[10.5px] font-medium text-[#E8E8F2] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Add
                </span>
              </button>

              {/* 3. Canvas (Flip, Mirror, Clipboard & Export) */}
              <button
                type="button"
                onClick={() => onOpenActionsTab('canvas')}
                aria-label="Canvas flip, clipboard, export, and dimensions"
                title="Canvas — Flip, Mirror, Clipboard & Export"
                className="flex flex-col items-center gap-1 group"
              >
                <span className="w-12 h-12 rounded-full bg-[#1C1C21]/95 backdrop-blur-xl border border-white/14 shadow-2xl flex items-center justify-center text-[#F4F4F6] group-hover:bg-[#282830] group-active:scale-95 transition">
                  <Frame className="w-[20px] h-[20px]" />
                </span>
                <span className="text-[10.5px] font-medium text-[#E8E8F2] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Canvas
                </span>
              </button>

              {/* 4. Prefs, Floating Buttons Layout, S Pen & Accessibility */}
              <button
                type="button"
                onClick={() => onOpenActionsTab('prefs')}
                aria-label="Preferences, floating button layouts, gestures, S Pen, and accessibility"
                title="Prefs — Layout, Gestures, S Pen & Accessibility"
                className="flex flex-col items-center gap-1 group"
              >
                <span className="w-12 h-12 rounded-full bg-[#1C1C21]/95 backdrop-blur-xl border border-white/14 shadow-2xl flex items-center justify-center text-[#F4F4F6] group-hover:bg-[#282830] group-active:scale-95 transition">
                  <SpokedWheelIcon />
                </span>
                <span className="text-[10.5px] font-medium text-[#E8E8F2] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Prefs
                </span>
              </button>
            </div>

            {/* Add Sub-Chooser: Photo Layer (Device Picker) | Reference Picture */}
            <AnimatePresence>
              {addChooserOpen && (
                <motion.div
                  {...getPanelMotionProps('top')}
                  className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#1C1C21]/96 backdrop-blur-xl border border-white/14 shadow-2xl"
                >
                <button
                  type="button"
                  onClick={() => {
                    setAddChooserOpen(false);
                    imagePickerRef.current?.click();
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-[#F4F4F6] flex items-center gap-1.5 active:scale-95 transition whitespace-nowrap"
                >
                  <ImagePlus className="w-4 h-4 text-[#E85D3F]" />
                  <span>Photo Layer</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAddChooserOpen(false);
                    onOpenReference();
                  }}
                  className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition whitespace-nowrap ${
                    referenceVisible
                      ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 text-[#F4F4F6]'
                  }`}
                >
                  <ImageIcon
                    className={`w-4 h-4 ${referenceVisible ? 'text-white' : 'text-[#E85D3F]'}`}
                  />
                  <span>Reference</span>
                </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Quick Strip: Fit Zoom · Mirror View · QuickMenu */}
            <div className="flex items-center gap-1 px-1.5 py-1 rounded-full bg-[#1C1C21]/92 backdrop-blur-xl border border-white/12 shadow-xl">
              <button
                type="button"
                onClick={onFitScreen}
                title="Fit canvas to screen"
                className="min-h-[40px] px-3 rounded-full flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#E2E2EC] hover:text-white hover:bg-white/10 active:scale-95 transition whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5 text-[#A8A8B6]" />
                <span>{zoomPercent}%</span>
              </button>

              <span className="w-px h-4 bg-white/12" aria-hidden="true" />

              <button
                type="button"
                onClick={onToggleMirrorView}
                aria-pressed={mirrorView}
                title="Mirror View — flip canvas preview horizontally without modifying artwork"
                className={`min-h-[40px] px-3 rounded-full flex items-center gap-1.5 text-[11px] font-medium active:scale-95 transition whitespace-nowrap ${
                  mirrorView
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'text-[#E2E2EC] hover:text-white hover:bg-white/10'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span>Mirror</span>
              </button>

              {onTogglePageAssist && (
                <>
                  <span className="w-px h-4 bg-white/12" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => {
                      onTogglePageAssist();
                      if (menuOpen) onToggleMenu();
                    }}
                    aria-pressed={pageAssistEnabled}
                    title="Page Assist — multi-page sketchbook & comic storyboard bar"
                    className={`min-h-[40px] px-3 rounded-full flex items-center gap-1.5 text-[11px] font-medium active:scale-95 transition whitespace-nowrap ${
                      pageAssistEnabled
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'text-[#E2E2EC] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Pages</span>
                  </button>
                </>
              )}

              {onToggleVideos && (
                <>
                  <span className="w-px h-4 bg-white/12" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => {
                      onToggleVideos();
                      if (menuOpen) onToggleMenu();
                    }}
                    aria-pressed={videosOpen}
                    title="Art Inspiration Videos — watch and follow along while drawing"
                    className={`min-h-[40px] px-3 rounded-full flex items-center gap-1.5 text-[11px] font-medium active:scale-95 transition whitespace-nowrap ${
                      videosOpen
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'text-[#E2E2EC] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Videos</span>
                  </button>
                </>
              )}

              <span className="w-px h-4 bg-white/12" aria-hidden="true" />

              <button
                type="button"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onOpenQuickMenu({
                    x: rect.left + rect.width * 0.5,
                    y: Math.max(190, rect.bottom + 110),
                  });
                }}
                title="QuickMenu (Q)"
                className="min-h-[40px] px-3 rounded-full flex items-center gap-1.5 text-[11px] font-medium text-[#E2E2EC] hover:text-white hover:bg-white/10 active:scale-95 transition whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Quick</span>
              </button>

              <span className="w-px h-4 bg-white/12" aria-hidden="true" />

              <button
                type="button"
                onClick={() => {
                  if (menuOpen) onToggleMenu();
                  setToolbarCollapsed(true);
                }}
                aria-label="Minimize top toolbar"
                title="Minimize top bar for maximum canvas space"
                className="min-h-[40px] w-9 rounded-full flex items-center justify-center text-[#A8A8B6] hover:text-white hover:bg-white/10 active:scale-95 transition shrink-0"
              >
                <ChevronUp className="w-4 h-4" />
              </button>

              <PWAInstallButton />
            </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Top-Right Floating Gallery Circle (sits right beside the circular Layers button) */}
      <div
        data-studio-toolbar=""
        className={`fixed top-2.5 ${
          headerRightTaken ? 'right-[66px] sm:right-[70px]' : 'right-2.5'
        } z-30 pt-[env(safe-area-inset-top)]`}
        style={
          insetRight > 0
            ? { right: `${(headerRightTaken ? 68 : 10) + insetRight}px` }
            : undefined
        }
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onOpenGallery}
          aria-label="Open Artwork Gallery"
          title="Gallery — switch, create, or manage artworks"
          className="w-12 h-12 rounded-full bg-[#1C1C21]/92 backdrop-blur-xl border border-white/14 shadow-2xl flex items-center justify-center text-[#F4F4F6] hover:bg-[#282830] active:scale-95 transition"
        >
          <LayoutGrid className="w-[20px] h-[20px]" />
        </button>
      </div>
    </>
  );
};
