import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookmarkPlus,
  CircleHelp,
  Clipboard,
  Cloud,
  Compass,
  Download,
  LayoutGrid,
  MoreHorizontal,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Settings,
  Share2,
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
  onQuickExportPng?: () => void;
  onQuickExportJpg?: () => void;
  onVideoTogglePlayPause?: () => void;
  onVideoRewind?: () => void;
  onVideoPlaceTimestamp?: () => void;
}

const MONO_DROP =
  'drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(20,20,24,0.18)]';

export const TopFloatingMenu: React.FC<TopFloatingMenuProps> = ({
  visible,
  menuOpen,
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
  onQuickExportPng,
  onQuickExportJpg,
  onVideoTogglePlayPause,
  onVideoRewind,
  onVideoPlaceTimestamp,
}) => {
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const [socialExpanded, setSocialExpanded] = useState(false);
  const [exportExpanded, setExportExpanded] = useState(false);
  const toolbarCollapsed = collapsed ?? localCollapsed;
  const setToolbarCollapsed = (next: boolean) => {
    if (onToggleCollapsed) onToggleCollapsed(next);
    else setLocalCollapsed(next);
  };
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

  useEffect(() => {
    return () => stopHistoryRepeat();
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      setSocialExpanded(false);
      setExportExpanded(false);
    }
  }, [menuOpen]);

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
    setSocialExpanded(false);
    setExportExpanded(false);
    if (menuOpen) onToggleMenu();
  };

  // Collapsed pull-down tab
  if (toolbarCollapsed) {
    return (
      <div
        data-studio-toolbar=""
        className="fixed top-0 left-1/2 -translate-x-1/2 z-30 pt-[env(safe-area-inset-top)] pointer-events-auto"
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
          aria-label="Show top toolbar (tap or swipe down)"
          title="Tap or swipe down to show top toolbar"
          className="px-6 py-2.5 flex flex-col items-center gap-1 active:scale-95 transition touch-none"
        >
          <span
            className="w-9 h-1.5 rounded-full bg-[#141418] border border-white/90 shadow-[0_2px_6px_rgba(20,20,24,0.25)]"
            aria-hidden="true"
          />
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Subtle tap-outside backdrop while floating bubbles are open */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-[35] bg-black/10"
          onPointerDown={(e) => {
            e.stopPropagation();
            closeMenu();
          }}
        />
      )}

      {/* Minimal Top Bar: Undo & Redo on Left · Three-Dot Menu & Gallery on Right */}
      <header
        data-studio-toolbar=""
        className={`fixed ${isLandscapePhone ? 'top-1' : 'top-2 min-[400px]:top-2.5'} inset-x-0 ${
          menuOpen ? 'z-40' : 'z-30'
        } flex items-center justify-between gap-1 pt-[env(safe-area-inset-top)] pointer-events-none`}
        style={{
          paddingLeft: `calc(env(safe-area-inset-left, 0px) + ${(headerLeftTaken ? 58 : 8) + insetLeft}px)`,
          paddingRight: `calc(env(safe-area-inset-right, 0px) + ${(headerRightTaken ? 58 : 8) + insetRight}px)`,
          transform: uiScale !== 1 ? `scale(${Math.min(1.45, Math.max(0.75, uiScale))})` : undefined,
          transformOrigin: 'top center',
        }}
      >
        {/* Left: Undo / Redo / Rotation Reset */}
        <div
          className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 shrink-0"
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

        {/* Right: Single Three-Dot Menu Button + Gallery */}
        <div
          className="pointer-events-auto flex items-center gap-1 shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              setSocialExpanded(false);
              setExportExpanded(false);
              onToggleMenu();
            }}
            aria-label={menuOpen ? 'Close menu' : 'Open menu (Social, Guides, Paste, Settings, Help)'}
            aria-expanded={menuOpen}
            title="Social, Guides, Paste, Settings & Help"
            className={`relative w-10 h-10 min-[400px]:w-11 min-[400px]:h-11 ${
              isLandscapePhone ? '!h-9' : ''
            } flex items-center justify-center text-[#141418] hover:scale-108 active:scale-90 transition shrink-0 ${MONO_DROP}`}
          >
            {menuOpen ? (
              <X className="w-[21px] h-[21px]" />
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

          <button
            type="button"
            onClick={() => {
              closeMenu();
              onOpenGallery();
            }}
            aria-label="Open Gallery — create, switch, and organize artworks"
            title="Gallery"
            className={`w-10 h-10 min-[400px]:w-11 min-[400px]:h-11 sm:w-auto sm:px-2 ${
              isLandscapePhone ? '!h-9' : ''
            } flex items-center justify-center gap-1.5 text-xs font-semibold text-[#141418] hover:scale-108 active:scale-90 transition whitespace-nowrap shrink-0 ${MONO_DROP}`}
          >
            <LayoutGrid className="w-[21px] h-[21px] min-[400px]:w-[22px] min-[400px]:h-[22px] shrink-0" />
            <span className="hidden sm:inline">Gallery</span>
          </button>
        </div>
      </header>

      {/* Separate Floating Bubbles Under the Three-Dot Menu (No Toolbox Card) */}
      <AnimatePresence>
        {menuOpen && (
          <div
            data-studio-toolbar=""
            role="menu"
            aria-label="Quick top bubbles"
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed z-40 flex flex-col items-end gap-2 pointer-events-none"
            style={{
              top: `calc(env(safe-area-inset-top, 0px) + ${isLandscapePhone ? 46 : 56}px)`,
              right: `calc(env(safe-area-inset-right, 0px) + ${(headerRightTaken ? 58 : 10) + insetRight}px)`,
            }}
          >
            {/* 1. Social Bubble (+ separate sub-bubbles row directly underneath when tapped) */}
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.92 }}
              transition={{ duration: 0.14, delay: 0 }}
              className="pointer-events-auto flex flex-col items-end gap-1.5 max-w-[calc(100vw-24px)]"
            >
              <button
                type="button"
                role="menuitem"
                aria-expanded={socialExpanded}
                onClick={() => {
                  setExportExpanded(false);
                  setSocialExpanded((prev) => !prev);
                }}
                className={`h-10 px-3.5 rounded-full backdrop-blur-md border shadow-[0_6px_20px_rgba(20,20,24,0.14)] flex items-center gap-2 text-xs font-semibold transition active:scale-95 whitespace-nowrap ${
                  socialExpanded || socialLive
                    ? 'bg-[#141418] border-[#141418] text-white'
                    : 'bg-white/95 border-black/10 text-[#141418] hover:bg-white'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <span>Social</span>
              </button>

              <AnimatePresence>
                {socialExpanded && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.94 }}
                    transition={{ duration: 0.14 }}
                    className="flex flex-wrap items-center justify-end gap-1.5 pr-0.5"
                  >
                    {onOpenCollab && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeMenu();
                          onOpenCollab();
                        }}
                        className={`h-9 px-3 rounded-full border shadow-[0_6px_18px_rgba(20,20,24,0.14)] flex items-center gap-1.5 text-xs font-semibold transition active:scale-95 whitespace-nowrap ${
                          socialLive
                            ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                            : 'bg-white/95 border-black/10 text-[#141418] hover:bg-white'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span>{collabConnected ? `Live ${Math.max(1, collabPartnerCount)}/2` : 'Together'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeMenu();
                        onShareImmediately();
                      }}
                      className="h-9 px-3 rounded-full bg-white/95 hover:bg-white border border-black/10 shadow-[0_6px_18px_rgba(20,20,24,0.14)] flex items-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Share</span>
                    </button>
                    {onOpenCloudSync && modeProfile.showCloudSync && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeMenu();
                          onOpenCloudSync();
                        }}
                        className={`h-9 px-3 rounded-full border shadow-[0_6px_18px_rgba(20,20,24,0.14)] flex items-center gap-1.5 text-xs font-semibold transition active:scale-95 whitespace-nowrap ${
                          cloudSignedIn
                            ? 'bg-[#141418] border-[#141418] text-white'
                            : 'bg-white/95 border-black/10 text-[#141418] hover:bg-white'
                        }`}
                      >
                        <Cloud className="w-3.5 h-3.5 shrink-0" />
                        <span>{cloudSignedIn ? 'Synced' : 'Cloud'}</span>
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>

            {/* 2. Quick Export PNG / JPG Bubble */}
            {(onQuickExportPng || onQuickExportJpg) && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.92 }}
                transition={{ duration: 0.14, delay: 0.02 }}
                className="pointer-events-auto flex flex-col items-end gap-1.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={exportExpanded}
                  onClick={() => {
                    setSocialExpanded(false);
                    setExportExpanded((prev) => !prev);
                  }}
                  className={`h-10 px-3.5 rounded-full backdrop-blur-md border shadow-[0_6px_20px_rgba(20,20,24,0.14)] flex items-center gap-2 text-xs font-semibold transition active:scale-95 whitespace-nowrap ${
                    exportExpanded
                      ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                      : 'bg-white/95 border-black/10 text-[#141418] hover:bg-white'
                  }`}
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Export</span>
                </button>

                <AnimatePresence>
                  {exportExpanded && (
                    <motion.div
                      initial={{ opacity: 0, y: -6, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.94 }}
                      transition={{ duration: 0.14 }}
                      className="flex items-center justify-end gap-1.5 pr-0.5"
                    >
                      {onQuickExportPng && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeMenu();
                            onQuickExportPng();
                          }}
                          className="h-9 px-3.5 rounded-full bg-white/95 hover:bg-white border border-black/10 shadow-[0_6px_18px_rgba(20,20,24,0.14)] flex items-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                          <span>PNG</span>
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
                          className="h-9 px-3.5 rounded-full bg-white/95 hover:bg-white border border-black/10 shadow-[0_6px_18px_rgba(20,20,24,0.14)] flex items-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 text-[#141418] shrink-0" />
                          <span>JPG</span>
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}

            {/* 3. Symmetry & Perspective Bubble */}
            {onOpenGuides && (
              <motion.button
                type="button"
                role="menuitem"
                initial={{ opacity: 0, y: -8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.92 }}
                transition={{ duration: 0.14, delay: 0.035 }}
                onClick={() => {
                  closeMenu();
                  onOpenGuides();
                }}
                className={`pointer-events-auto h-10 px-3.5 rounded-full backdrop-blur-md border shadow-[0_6px_20px_rgba(20,20,24,0.14)] flex items-center gap-2 text-xs font-semibold transition active:scale-95 whitespace-nowrap ${
                  guidesActive
                    ? 'bg-[#141418] border-[#141418] text-white'
                    : 'bg-white/95 border-black/10 text-[#141418] hover:bg-white'
                }`}
              >
                <Compass className="w-4 h-4 shrink-0" />
                <span>Symmetry &amp; Grid</span>
              </motion.button>
            )}

            {/* 3. Paste From Clipboard Bubble */}
            {onPasteFromClipboard && (
              <motion.button
                type="button"
                role="menuitem"
                initial={{ opacity: 0, y: -8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.92 }}
                transition={{ duration: 0.14, delay: 0.05 }}
                onClick={() => {
                  closeMenu();
                  onPasteFromClipboard();
                }}
                className={`pointer-events-auto h-10 px-3.5 rounded-full backdrop-blur-md border shadow-[0_6px_20px_rgba(20,20,24,0.14)] flex items-center gap-2 text-xs font-semibold transition active:scale-95 whitespace-nowrap ${
                  hasClipboard
                    ? 'bg-white/95 border-black/10 text-[#141418] hover:bg-white'
                    : 'bg-white/90 border-black/10 text-[#141418]/75 hover:text-[#141418] hover:bg-white'
                }`}
              >
                <Clipboard className="w-4 h-4 shrink-0" />
                <span>Paste</span>
              </motion.button>
            )}

            {/* 4. Settings Bubble (includes toolbar resizing & Clean Mode) */}
            <motion.button
              type="button"
              role="menuitem"
              initial={{ opacity: 0, y: -8, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.92 }}
              transition={{ duration: 0.14, delay: 0.075 }}
              onClick={() => {
                closeMenu();
                onOpenActionsTab('layout');
              }}
              className="pointer-events-auto h-10 px-3.5 rounded-full bg-white/95 hover:bg-white backdrop-blur-md border border-black/10 shadow-[0_6px_20px_rgba(20,20,24,0.14)] flex items-center gap-2 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Settings</span>
            </motion.button>

            {/* 5. Help Bubble */}
            {onOpenHelpGuide && (
              <motion.button
                type="button"
                role="menuitem"
                initial={{ opacity: 0, y: -8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.92 }}
                transition={{ duration: 0.14, delay: 0.1 }}
                onClick={() => {
                  closeMenu();
                  onOpenHelpGuide();
                }}
                className="pointer-events-auto h-10 px-3.5 rounded-full bg-white/95 hover:bg-white backdrop-blur-md border border-black/10 shadow-[0_6px_20px_rgba(20,20,24,0.14)] flex items-center gap-2 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
              >
                <CircleHelp className="w-4 h-4 shrink-0" />
                <span>Help</span>
              </motion.button>
            )}
          </div>
        )}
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
              <Pause className="w-4 h-4 fill-[#141418] shrink-0" />
            ) : (
              <Play className="w-4 h-4 fill-[#141418] shrink-0" />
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
