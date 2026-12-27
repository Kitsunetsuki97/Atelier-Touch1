import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookmarkPlus,
  CircleHelp,
  Clipboard,
  Cloud,
  Compass,
  Download,
  Layers as LayersIcon,
  LayoutGrid,
  MessageSquarePlus,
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
  onQuickExportPng,
  onQuickExportTransparentPng,
  onQuickExportJpg,
  onVideoTogglePlayPause,
  onVideoRewind,
  onVideoPlaceTimestamp,
  phoneUnifiedControls,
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
      {(() => {
        const safeTopScale = Math.min(phoneUnifiedControls ? 1.32 : 1.45, Math.max(0.75, uiScale));
        const clusterScaleStyle = (origin: string): React.CSSProperties | undefined =>
          safeTopScale !== 1
            ? { transform: `scale(${safeTopScale})`, transformOrigin: origin }
            : undefined;
        return (
      <header
        data-studio-toolbar=""
        className={`fixed ${isLandscapePhone ? 'top-1' : 'top-2 min-[400px]:top-2.5'} inset-x-0 ${
          menuOpen ? 'z-40' : 'z-30'
        } flex items-center justify-between gap-1 pt-[env(safe-area-inset-top)] pointer-events-none`}
        style={{
          paddingLeft: `calc(env(safe-area-inset-left, 0px) + ${(headerLeftTaken ? 58 : 8) + insetLeft}px)`,
          paddingRight: `calc(env(safe-area-inset-right, 0px) + ${(headerRightTaken ? 58 : 8) + insetRight}px)`,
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

        {/* Center: Three-Dot Arc Menu Button */}
        <div
          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-0 flex items-center pt-[env(safe-area-inset-top)]"
          style={{
            ...(insetLeft > 0 || insetRight > 0
              ? { left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)` }
              : {}),
            ...(safeTopScale !== 1
              ? { transform: `translateX(-50%) scale(${safeTopScale})`, transformOrigin: 'center center' }
              : {}),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              setSocialExpanded(false);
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
        </div>

        {/* Right: Gallery (+ unified compact Layers & Color on phone to eliminate 4-edge clutter) */}
        <div
          className="pointer-events-auto flex items-center gap-1 shrink-0"
          style={clusterScaleStyle('right center')}
          onPointerDown={(e) => e.stopPropagation()}
        >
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
      </header>
        );
      })()}

      {/* Downward Arc Bubble Menu radiating from the top-center three dots */}
      <AnimatePresence>
        {menuOpen && (() => {
          type ArcItem = {
            id: string;
            label: string;
            icon: React.ReactNode;
            active?: boolean;
            muted?: boolean;
            ariaExpanded?: boolean;
            onClick: () => void;
          };
          const arcItems: ArcItem[] = [];

          if (cleanMode) {
            arcItems.push({
              id: 'share',
              label: 'Share',
              icon: <Share2 className="w-[18px] h-[18px]" />,
              onClick: () => {
                closeMenu();
                onShareImmediately();
              },
            });
          } else {
            arcItems.push({
              id: 'social',
              label: 'Social',
              icon: <Users className="w-[18px] h-[18px]" />,
              active: socialExpanded || socialLive,
              ariaExpanded: socialExpanded,
              onClick: () => {
                setExportExpanded(false);
                setSocialExpanded((prev) => !prev);
              },
            });
          }

          if (onQuickExportPng || onQuickExportTransparentPng || onQuickExportJpg) {
            arcItems.push({
              id: 'export',
              label: 'Export',
              icon: <Download className="w-[18px] h-[18px]" />,
              active: exportExpanded,
              ariaExpanded: exportExpanded,
              onClick: () => {
                setSocialExpanded(false);
                setExportExpanded((prev) => !prev);
              },
            });
          }

          if (onOpenGuides) {
            arcItems.push({
              id: 'guides',
              label: 'Guides',
              icon: <Compass className="w-[18px] h-[18px]" />,
              active: guidesActive,
              onClick: () => {
                closeMenu();
                onOpenGuides();
              },
            });
          }

          if (onPasteFromClipboard && (!cleanMode || hasClipboard)) {
            arcItems.push({
              id: 'paste',
              label: 'Paste',
              icon: <Clipboard className="w-[18px] h-[18px]" />,
              muted: !hasClipboard,
              onClick: () => {
                closeMenu();
                onPasteFromClipboard();
              },
            });
          }

          arcItems.push({
            id: 'settings',
            label: 'Settings',
            icon: <Settings className="w-[18px] h-[18px]" />,
            onClick: () => {
              closeMenu();
              onOpenActionsTab('layout');
            },
          });

          if (onOpenFeedback) {
            arcItems.push({
              id: 'feedback',
              label: 'Feedback',
              icon: <MessageSquarePlus className="w-[18px] h-[18px]" />,
              onClick: () => {
                closeMenu();
                onOpenFeedback();
              },
            });
          }

          if (!cleanMode && onOpenHelpGuide) {
            arcItems.push({
              id: 'help',
              label: 'Help',
              icon: <CircleHelp className="w-[18px] h-[18px]" />,
              onClick: () => {
                closeMenu();
                onOpenHelpGuide();
              },
            });
          }

          const count = arcItems.length;
          const arcCoords: { x: number; y: number }[] =
            count <= 1
              ? [{ x: 0, y: 68 }]
              : count === 2
              ? [
                  { x: -72, y: 58 },
                  { x: 72, y: 58 },
                ]
              : count === 3
              ? [
                  { x: -104, y: 34 },
                  { x: 0, y: 78 },
                  { x: 104, y: 34 },
                ]
              : count === 4
              ? [
                  { x: -102, y: 32 },
                  { x: -58, y: 86 },
                  { x: 58, y: 86 },
                  { x: 102, y: 32 },
                ]
              : count === 5
              ? [
                  { x: -108, y: 28 },
                  { x: -64, y: 82 },
                  { x: 0, y: 134 },
                  { x: 64, y: 82 },
                  { x: 108, y: 28 },
                ]
              : count === 6
              ? [
                  { x: -112, y: 26 },
                  { x: -66, y: 80 },
                  { x: -56, y: 134 },
                  { x: 56, y: 134 },
                  { x: 66, y: 80 },
                  { x: 112, y: 26 },
                ]
              : [
                  { x: -112, y: 26 },
                  { x: -68, y: 78 },
                  { x: -58, y: 132 },
                  { x: 0, y: 178 },
                  { x: 58, y: 132 },
                  { x: 68, y: 78 },
                  { x: 112, y: 26 },
                ];
          const maxArcY = Math.max(...arcCoords.map((p) => p.y));
          const subRowTopPx = maxArcY + 46;
          const centerTopPx = isLandscapePhone ? 34 : 46;

          return (
            <div
              data-studio-toolbar=""
              role="menu"
              aria-label="Quick top bubbles"
              onPointerDown={(e) => e.stopPropagation()}
              className="fixed z-40 left-1/2 -translate-x-1/2 pointer-events-none w-0 h-0"
              style={{
                top: `calc(env(safe-area-inset-top, 0px) + ${centerTopPx}px)`,
                ...(insetLeft > 0 || insetRight > 0
                  ? { left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)` }
                  : {}),
              }}
            >
              {arcItems.map((item, idx) => {
                const pos = arcCoords[idx] ?? { x: 0, y: 72 };
                return (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, x: 0, y: -12, scale: 0.55 }}
                    animate={{ opacity: 1, x: pos.x, y: pos.y, scale: 1 }}
                    exit={{ opacity: 0, x: 0, y: -10, scale: 0.55 }}
                    transition={{
                      type: 'spring',
                      stiffness: 420,
                      damping: 26,
                      delay: idx * 0.025,
                    }}
                    className="pointer-events-none absolute top-0 left-0"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      aria-expanded={item.ariaExpanded}
                      aria-label={item.label}
                      onClick={item.onClick}
                      className={`pointer-events-auto -translate-x-1/2 -translate-y-1/2 h-[42px] px-4 rounded-full border shadow-[0_8px_22px_rgba(20,20,24,0.24)] flex items-center gap-1.5 text-[13px] font-semibold leading-none whitespace-nowrap transition-transform duration-150 active:scale-95 hover:scale-105 focus:outline-none touch-manipulation ${
                        item.active
                          ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                          : item.muted
                          ? 'bg-white/92 border-black/12 text-[#141418]/75'
                          : 'bg-white/95 border-black/12 text-[#141418]'
                      }`}
                    >
                      <span className="shrink-0 flex items-center justify-center">
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                    </button>
                  </motion.div>
                );
              })}

              {/* Expanded Export Sub-Bubbles (centered neatly below the arc) */}
              <AnimatePresence>
                {exportExpanded && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.92 }}
                    transition={{ duration: 0.14 }}
                    className="pointer-events-auto absolute left-1/2 -translate-x-1/2 flex items-center justify-center gap-2"
                    style={{ top: `${subRowTopPx}px` }}
                  >
                    {onQuickExportPng && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeMenu();
                          onQuickExportPng();
                        }}
                        className="h-9 px-3 rounded-full bg-white/95 hover:bg-white border border-black/10 shadow-[0_6px_18px_rgba(20,20,24,0.18)] flex items-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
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
                        className="h-9 px-3 rounded-full bg-white/95 hover:bg-white border border-black/10 shadow-[0_6px_18px_rgba(20,20,24,0.18)] flex items-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
                      >
                        <span
                          aria-hidden="true"
                          className="w-3.5 h-3.5 rounded-[4px] border border-black/20 studio-checkerboard-sm shrink-0"
                        />
                        <span>Clear PNG</span>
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
                        className="h-9 px-3 rounded-full bg-white/95 hover:bg-white border border-black/10 shadow-[0_6px_18px_rgba(20,20,24,0.18)] flex items-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5 text-[#141418] shrink-0" />
                        <span>JPG</span>
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Expanded Social Sub-Bubbles (Full Mode only, centered below the arc) */}
              <AnimatePresence>
                {!cleanMode && socialExpanded && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.92 }}
                    transition={{ duration: 0.14 }}
                    className="pointer-events-auto absolute left-1/2 -translate-x-1/2 flex items-center justify-center gap-2"
                    style={{ top: `${subRowTopPx}px` }}
                  >
                    {onOpenCollab && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeMenu();
                          onOpenCollab();
                        }}
                        className={`h-9 px-3 rounded-full border shadow-[0_6px_18px_rgba(20,20,24,0.18)] flex items-center gap-1.5 text-xs font-semibold transition active:scale-95 whitespace-nowrap ${
                          socialLive
                            ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                            : 'bg-white/95 border-black/10 text-[#141418] hover:bg-white'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {collabConnected ? `Live ${Math.max(1, collabPartnerCount)}/2` : 'Together'}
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
                      className="h-9 px-3 rounded-full bg-white/95 hover:bg-white border border-black/10 shadow-[0_6px_18px_rgba(20,20,24,0.18)] flex items-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-95 whitespace-nowrap"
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
                        className={`h-9 px-3 rounded-full border shadow-[0_6px_18px_rgba(20,20,24,0.18)] flex items-center gap-1.5 text-xs font-semibold transition active:scale-95 whitespace-nowrap ${
                          cloudSignedIn
                            ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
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
            </div>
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
