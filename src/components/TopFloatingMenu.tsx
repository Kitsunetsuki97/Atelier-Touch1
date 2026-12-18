import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Settings,
  Undo2,
  X,
} from 'lucide-react';
import { ActionsTab } from './ActionsPopover';
import { CanvasSetupTab } from './CanvasSetupPopover';
import { PWAInstallButton } from './PWAInstallButton';
import { VideoRemoteStatus } from './VideoInspirationWindow';
import { formatTimestamp } from '../utils/inspirationVideos';
import { ARTIST_MODE_PROFILES, ArtistModeProfile } from '../utils/artistModes';
import {
  AnimateFramesArt,
  CanvasFrameArt,
  CloudSyncArt,
  FiltersWandArt,
  FitCanvasArt,
  FollowVideoArt,
  GuidesCompassArt,
  LiquifySwirlArt,
  MirrorViewArt,
  PaperSurfaceArt,
  PhotoImportArt,
  PromptsSparkArt,
  ShapesVectorArt,
  ShareExportArt,
  SketchPagesArt,
  SocialTogetherArt,
  TimelapseReplayArt,
  TraceVellumArt,
  TypographyArt,
} from './StudioArtIcons';

interface TopFloatingMenuProps {
  visible: boolean;
  menuOpen: boolean;
  modeProfile?: ArtistModeProfile;
  headerLeftTaken: boolean;
  headerRightTaken: boolean;
  canUndo: boolean;
  canRedo: boolean;
  zoomPercent: number;
  rotationDeg: number;
  referenceVisible: boolean;
  mirrorView: boolean;
  guidesActive?: boolean;
  pageAssistEnabled?: boolean;
  animationAssistEnabled?: boolean;
  videosOpen?: boolean;
  videoStatus?: VideoRemoteStatus;
  cloudSignedIn?: boolean;
  sketchSparkActive?: boolean;
  collapsed?: boolean;
  insetLeft?: number;
  insetRight?: number;
  displayScale?: number;
  uiScale?: number;
  isLandscapePhone?: boolean;
  onToggleMenu: () => void;
  onToggleCollapsed?: (collapsed: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  onResetRotation: () => void;
  onOpenGallery: () => void;
  onShareImmediately: () => void;
  onAddPhotoLayer: (file: File) => void;
  onOpenReference: () => void;
  onOpenTextTool?: () => void;
  onOpenPrecisionTools?: (
    initialMode?: 'line' | 'curve' | 'rect' | 'ellipse' | 'polygon' | 'gradient'
  ) => void;
  onOpenEffects?: () => void;
  onOpenCanvasSetup?: (tab: CanvasSetupTab) => void;
  onOpenGuides?: () => void;
  onOpenTimelapse?: () => void;
  onOpenCloudSync?: () => void;
  onOpenActionsTab: (tab: ActionsTab) => void;
  onFitScreen: () => void;
  onToggleMirrorView: () => void;
  onTogglePageAssist?: () => void;
  onToggleAnimationAssist?: () => void;
  onToggleVideos?: () => void;
  onVideoTogglePlayPause?: () => void;
  onVideoRewind?: () => void;
  onVideoPlaceTimestamp?: () => void;
  onOpenSketchSpark?: () => void;
  onOpenLiquify?: () => void;
  collabConnected?: boolean;
  collabPartnerCount?: number;
  collabUnreadCount?: number;
  onOpenCollab?: () => void;
  onOpenQuickMenu?: (anchor: { x: number; y: number }) => void;
  onOpenHelpGuide?: () => void;
}

export const TopFloatingMenu: React.FC<TopFloatingMenuProps> = ({
  visible,
  menuOpen,
  modeProfile = ARTIST_MODE_PROFILES.pro,
  headerLeftTaken,
  headerRightTaken,
  canUndo,
  canRedo,
  zoomPercent,
  rotationDeg,
  referenceVisible,
  mirrorView,
  guidesActive = false,
  pageAssistEnabled = false,
  animationAssistEnabled = false,
  videosOpen = false,
  videoStatus,
  cloudSignedIn = false,
  sketchSparkActive = false,
  collapsed,
  insetLeft = 0,
  insetRight = 0,
  displayScale = 1,
  uiScale = 1,
  isLandscapePhone = false,
  onToggleMenu,
  onToggleCollapsed,
  onUndo,
  onRedo,
  onResetRotation,
  onOpenGallery,
  onShareImmediately,
  onAddPhotoLayer,
  onOpenReference,
  onOpenTextTool,
  onOpenPrecisionTools,
  onOpenEffects,
  onOpenCanvasSetup,
  onOpenGuides,
  onOpenTimelapse,
  onOpenCloudSync,
  onOpenActionsTab,
  onFitScreen,
  onToggleMirrorView,
  onTogglePageAssist,
  onToggleAnimationAssist,
  onToggleVideos,
  onVideoTogglePlayPause,
  onVideoRewind,
  onVideoPlaceTimestamp,
  onOpenSketchSpark,
  onOpenLiquify,
  collabConnected = false,
  collabPartnerCount = 0,
  collabUnreadCount = 0,
  onOpenCollab,
}) => {
  const imagePickerRef = useRef<HTMLInputElement | null>(null);
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const toolbarCollapsed = collapsed ?? localCollapsed;
  const setToolbarCollapsed = (next: boolean) => {
    if (onToggleCollapsed) onToggleCollapsed(next);
    else setLocalCollapsed(next);
  };
  const [activeBubble, setActiveBubble] = useState<'create' | 'video' | 'canvas' | 'social'>('create');
  const [bubbleAnchor, setBubbleAnchor] = useState<{ x: number; y: number } | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const [carouselState, setCarouselState] = useState<{
    scrollLeft: number;
    clientWidth: number;
    canLeft: boolean;
    canRight: boolean;
    progress: number;
    overflows: boolean;
  }>({
    scrollLeft: 0,
    clientWidth: 360,
    canLeft: false,
    canRight: false,
    progress: 0,
    overflows: false,
  });
  const arcDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startScroll: number;
    moved: boolean;
  } | null>(null);
  const suppressArcClickRef = useRef(false);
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

  useEffect(() => {
    return () => stopHistoryRepeat();
  }, []);

  const syncCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const overflows = maxScroll > 8;
    setCarouselState({
      scrollLeft: el.scrollLeft,
      clientWidth: el.clientWidth,
      canLeft: el.scrollLeft > 6,
      canRight: el.scrollLeft < maxScroll - 6,
      progress: maxScroll > 0 ? Math.min(1, Math.max(0, el.scrollLeft / maxScroll)) : 0,
      overflows,
    });
  };

  useEffect(() => {
    if (!menuOpen) return;
    const raf = requestAnimationFrame(() => {
      if (carouselRef.current) {
        carouselRef.current.scrollLeft = 0;
      }
      syncCarouselScroll();
    });
    return () => cancelAnimationFrame(raf);
  }, [menuOpen, activeBubble]);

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

  const createActive = referenceVisible || sketchSparkActive;
  const videoActive = (modeProfile.showAnimationAssist && animationAssistEnabled) || videosOpen;
  const canvasActive =
    mirrorView || (modeProfile.showPageAssist && pageAssistEnabled) || guidesActive;
  const socialLive = collabConnected || collabUnreadCount > 0;
  const socialActive = (modeProfile.showCloudSync && cloudSignedIn) || socialLive;

  const handleBubbleClick = (
    bubble: 'create' | 'video' | 'canvas' | 'social',
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (pillSwipedRef.current) {
      pillSwipedRef.current = false;
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setBubbleAnchor({ x: rect.left + rect.width * 0.5, y: rect.bottom });

    if (menuOpen && activeBubble === bubble) {
      onToggleMenu();
    } else if (menuOpen) {
      setActiveBubble(bubble);
    } else {
      setActiveBubble(bubble);
      onToggleMenu();
    }
  };

  // When collapsed via swipe-up, show only a compact pull-down handle at the top center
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

  const closeMenu = () => {
    if (menuOpen) onToggleMenu();
  };

  const MONO_DROP =
    'drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(20,20,24,0.18)]';

  interface PopBubbleItem {
    key: string;
    label: string;
    icon: React.ReactNode;
    active?: boolean;
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  }

  const getPopItems = (): PopBubbleItem[] => {
    if (activeBubble === 'create') {
      const items: PopBubbleItem[] = [];
      if (onOpenPrecisionTools && modeProfile.showPrecisionShapes) {
        items.push({
          key: 'shapes',
          label: 'Shapes',
          icon: <ShapesVectorArt className="w-[34px] h-[34px]" />,
          onClick: () => {
            closeMenu();
            onOpenPrecisionTools('line');
          },
        });
      }
      if (onOpenTextTool) {
        items.push({
          key: 'text',
          label: 'Text',
          icon: <TypographyArt className="w-[34px] h-[34px]" />,
          onClick: () => {
            closeMenu();
            onOpenTextTool();
          },
        });
      }
      items.push({
        key: 'photo',
        label: 'Photo',
        icon: <PhotoImportArt className="w-[34px] h-[34px]" />,
        onClick: () => {
          closeMenu();
          imagePickerRef.current?.click();
        },
      });
      items.push({
        key: 'reference',
        label: 'Trace',
        icon: <TraceVellumArt className="w-[34px] h-[34px]" active={referenceVisible} />,
        active: referenceVisible,
        onClick: () => {
          closeMenu();
          onOpenReference();
        },
      });
      if (onOpenEffects && modeProfile.showLayerEffects) {
        items.push({
          key: 'filters',
          label: 'Filters',
          icon: <FiltersWandArt className="w-[34px] h-[34px]" />,
          onClick: () => {
            closeMenu();
            onOpenEffects();
          },
        });
      }
      if (onOpenLiquify && modeProfile.showLiquify) {
        items.push({
          key: 'liquify',
          label: 'Liquify',
          icon: <LiquifySwirlArt className="w-[34px] h-[34px]" />,
          onClick: () => {
            closeMenu();
            onOpenLiquify();
          },
        });
      }
      if (onOpenSketchSpark) {
        items.push({
          key: 'prompts',
          label: 'Prompts',
          icon: <PromptsSparkArt className="w-[34px] h-[34px]" active={sketchSparkActive} />,
          active: sketchSparkActive,
          onClick: () => {
            closeMenu();
            onOpenSketchSpark();
          },
        });
      }
      return items;
    }

    if (activeBubble === 'video') {
      const items: PopBubbleItem[] = [];
      if (onToggleVideos) {
        items.push({
          key: 'videos',
          label: 'Videos',
          icon: <FollowVideoArt className="w-[34px] h-[34px]" active={videosOpen} />,
          active: videosOpen,
          onClick: () => {
            onToggleVideos();
            closeMenu();
          },
        });
      }
      if (onOpenTimelapse && modeProfile.showTimelapse) {
        items.push({
          key: 'timelapse',
          label: 'Replay',
          icon: <TimelapseReplayArt className="w-[34px] h-[34px]" />,
          onClick: () => {
            closeMenu();
            onOpenTimelapse();
          },
        });
      }
      if (onToggleAnimationAssist && modeProfile.showAnimationAssist) {
        items.push({
          key: 'animate',
          label: 'Animate',
          icon: <AnimateFramesArt className="w-[34px] h-[34px]" active={animationAssistEnabled} />,
          active: animationAssistEnabled,
          onClick: () => {
            onToggleAnimationAssist();
            closeMenu();
          },
        });
      }
      return items;
    }

    if (activeBubble === 'social') {
      const socialItems: PopBubbleItem[] = [];
      if (onOpenCollab) {
        socialItems.push({
          key: 'collab',
          label: collabConnected ? `Live ${Math.max(1, collabPartnerCount)}/2` : 'Together',
          icon: (
            <SocialTogetherArt
              className="w-[34px] h-[34px]"
              active={collabConnected || collabUnreadCount > 0}
            />
          ),
          active: collabConnected || collabUnreadCount > 0,
          onClick: () => {
            closeMenu();
            onOpenCollab();
          },
        });
      }
      socialItems.push({
        key: 'share',
        label: 'Share',
        icon: <ShareExportArt className="w-[34px] h-[34px]" />,
        onClick: () => {
          closeMenu();
          onShareImmediately();
        },
      });
      if (onOpenCloudSync && modeProfile.showCloudSync) {
        socialItems.push({
          key: 'cloud',
          label: cloudSignedIn ? 'Synced' : 'Cloud',
          icon: <CloudSyncArt className="w-[34px] h-[34px]" active={cloudSignedIn} />,
          active: cloudSignedIn,
          onClick: () => {
            closeMenu();
            onOpenCloudSync();
          },
        });
      }
      return socialItems;
    }

    const canvasItems: PopBubbleItem[] = [
      {
        key: 'paper',
        label: 'Paper',
        icon: <PaperSurfaceArt className="w-[34px] h-[34px]" />,
        onClick: () => {
          closeMenu();
          onOpenCanvasSetup?.('paper');
        },
      },
      {
        key: 'canvas',
        label: 'Canvas',
        icon: <CanvasFrameArt className="w-[34px] h-[34px]" />,
        onClick: () => {
          closeMenu();
          onOpenCanvasSetup?.('canvas');
        },
      },
      {
        key: 'guides',
        label: 'Guides',
        icon: <GuidesCompassArt className="w-[34px] h-[34px]" active={guidesActive} />,
        active: guidesActive,
        onClick: () => {
          closeMenu();
          onOpenGuides?.();
        },
      },
      {
        key: 'fit',
        label: `Fit ${zoomPercent}%`,
        icon: <FitCanvasArt className="w-[34px] h-[34px]" />,
        onClick: () => {
          closeMenu();
          onFitScreen();
        },
      },
      {
        key: 'mirror',
        label: mirrorView ? 'Mirror On' : 'Mirror',
        icon: <MirrorViewArt className="w-[34px] h-[34px]" active={mirrorView} />,
        active: mirrorView,
        onClick: () => {
          onToggleMirrorView();
          closeMenu();
        },
      },
    ];
    if (onTogglePageAssist && modeProfile.showPageAssist) {
      canvasItems.push({
        key: 'pages',
        label: 'Pages',
        icon: <SketchPagesArt className="w-[34px] h-[34px]" active={pageAssistEnabled} />,
        active: pageAssistEnabled,
        onClick: () => {
          onTogglePageAssist();
          closeMenu();
        },
      });
    }
    return canvasItems;
  };

  const popItems = menuOpen ? getPopItems() : [];
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 390;
  const isCompactW = viewportW < 385;
  const arcSlotW = isLandscapePhone ? 58 : isCompactW ? 58 : Math.round(68 * Math.min(1.04, Math.max(0.9, displayScale)));
  const arcGap = isCompactW || isLandscapePhone ? 4 : 8;
  const arcStep = arcSlotW + arcGap;
  const arcSidePad = isCompactW ? 14 : 24;
  const maxCarouselW = Math.min(viewportW - 16, isLandscapePhone ? 420 : 444);
  const naturalWidth = popItems.length * arcStep - arcGap + arcSidePad * 2;
  const carouselWidth = Math.min(maxCarouselW, Math.max(220, naturalWidth));
  const arcDepth = isLandscapePhone ? 12 : popItems.length <= 2 ? 10 : isCompactW ? 20 : 28;
  const rawAnchorX = bubbleAnchor?.x ?? viewportW * 0.5;
  const clampedCenterX = Math.min(
    viewportW - carouselWidth * 0.5 - 8,
    Math.max(carouselWidth * 0.5 + 8, rawAnchorX)
  );
  const popTopY = (bubbleAnchor?.y ?? (isLandscapePhone ? 46 : 58)) + (isLandscapePhone ? 2 : 6);

  const scrollCarouselBy = (delta: number) => {
    const el = carouselRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <>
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

      {/* Tap-outside backdrop when bubbles are popped out */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-[35] bg-black/15 backdrop-blur-[1px]"
          onPointerDown={(e) => {
            e.stopPropagation();
            onToggleMenu();
          }}
        />
      )}

      {/* Unified Non-Overlapping Top Bar (Undo/Redo · Create/Video/Canvas/Social Bubbles · Settings & Gallery) */}
      <header
        data-studio-toolbar=""
        className={`fixed ${isLandscapePhone ? 'top-1' : 'top-2 min-[400px]:top-2.5'} inset-x-0 ${
          menuOpen ? 'z-40' : 'z-30'
        } flex items-center justify-between gap-0.5 min-[390px]:gap-1 pt-[env(safe-area-inset-top)] pointer-events-none`}
        style={{
          paddingLeft: `calc(env(safe-area-inset-left, 0px) + ${(headerLeftTaken ? 58 : 6) + insetLeft}px)`,
          paddingRight: `calc(env(safe-area-inset-right, 0px) + ${(headerRightTaken ? 58 : 6) + insetRight}px)`,
          transform: uiScale !== 1 ? `scale(${Math.min(1.45, Math.max(0.75, uiScale))})` : undefined,
          transformOrigin: 'top center',
        }}
      >
        {/* Top-Left Borderless Undo & Redo (hold for rapid stepping) + Rotation Reset */}
        <div
          className="pointer-events-auto flex items-center gap-0.5 sm:gap-1.5 shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            disabled={!canUndo}
            aria-label="Undo last stroke (hold for rapid undo)"
            title="Undo (Ctrl+Z) — tap or hold"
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
            className={`w-[34px] h-10 min-[380px]:w-[38px] min-[390px]:w-10 min-[400px]:w-11 min-[400px]:h-11 sm:w-12 sm:h-12 ${isLandscapePhone ? '!h-9' : ''} flex items-center justify-center text-[#141418] hover:scale-110 disabled:opacity-30 active:scale-90 transition ${MONO_DROP}`}
          >
            <Undo2 className="w-[20px] h-[20px] min-[390px]:w-[21px] min-[390px]:h-[21px] min-[400px]:w-[22px] min-[400px]:h-[22px] sm:w-[24px] sm:h-[24px]" />
          </button>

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
            className={`w-[34px] h-10 min-[380px]:w-[38px] min-[390px]:w-10 min-[400px]:w-11 min-[400px]:h-11 sm:w-12 sm:h-12 ${isLandscapePhone ? '!h-9' : ''} flex items-center justify-center text-[#141418] hover:scale-110 disabled:opacity-30 active:scale-90 transition ${MONO_DROP}`}
          >
            <Redo2 className="w-[20px] h-[20px] min-[390px]:w-[21px] min-[390px]:h-[21px] min-[400px]:w-[22px] min-[400px]:h-[22px] sm:w-[24px] sm:h-[24px]" />
          </button>

          {rotationDeg !== 0 && (
            <button
              type="button"
              onClick={onResetRotation}
              aria-label={`Reset canvas rotation from ${rotationDeg} degrees to 0 degrees`}
              title="Reset canvas rotation to 0°"
              className={`h-10 sm:h-11 px-1 flex items-center gap-1 text-[11px] font-mono tabular-nums font-semibold text-[#141418] hover:scale-105 active:scale-90 transition whitespace-nowrap ${MONO_DROP}`}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{rotationDeg}°</span>
            </button>
          )}
        </div>

        {/* Top-Center Four Borderless Monochrome Studio Triggers: Create · Video · Canvas · Social */}
        <div
          className="pointer-events-auto flex items-center justify-center gap-0.5 min-[390px]:gap-1.5 sm:gap-3 min-w-0"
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
        >
          {(
            [
              {
                id: 'create' as const,
                label: 'Create',
                title: 'Create — Shapes, Text, Photo, Trace, Filters, Liquify & Prompts',
                icon: <ShapesVectorArt className="w-[27px] h-[27px] min-[400px]:w-[29px] min-[400px]:h-[29px] shrink-0" active={createActive} />,
                hasActive: createActive,
                accentDot: false,
              },
              {
                id: 'video' as const,
                label: 'Video',
                title: 'Video — Videos, Replay & Animate',
                icon: <AnimateFramesArt className="w-[27px] h-[27px] min-[400px]:w-[29px] min-[400px]:h-[29px] shrink-0" active={videoActive} />,
                hasActive: videoActive,
                accentDot: false,
              },
              {
                id: 'canvas' as const,
                label: 'Canvas',
                title: 'Canvas — Paper, Size & Flip, Guides, Fit, Mirror & Pages',
                icon: <CanvasFrameArt className="w-[27px] h-[27px] min-[400px]:w-[29px] min-[400px]:h-[29px] shrink-0" active={canvasActive} />,
                hasActive: canvasActive,
                accentDot: false,
              },
              {
                id: 'social' as const,
                label: 'Social',
                title: 'Social — Together Live Session, Share & Cloud Sync',
                icon: <SocialTogetherArt className="w-[27px] h-[27px] min-[400px]:w-[29px] min-[400px]:h-[29px] shrink-0" active={socialActive} />,
                hasActive: socialActive,
                accentDot: socialLive,
              },
            ]
          ).map((b) => {
            const isOpen = menuOpen && activeBubble === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={(e) => handleBubbleClick(b.id, e)}
                aria-label={isOpen ? `Close ${b.label} bubbles` : `Pop out ${b.label} bubbles`}
                aria-expanded={isOpen}
                title={b.title}
                className={`relative ${isLandscapePhone ? 'h-9 min-w-[36px]' : 'h-9 min-[390px]:h-10 min-w-[32px] min-[385px]:min-w-[36px] min-[400px]:h-11 min-[400px]:min-w-[42px]'} min-[740px]:px-1 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#141418] transition active:scale-90 hover:scale-108 whitespace-nowrap shrink-0 ${
                  isOpen ? 'scale-110' : ''
                } ${MONO_DROP}`}
              >
                <span className="flex items-center justify-center">
                  {isOpen ? <X className="w-[19px] h-[19px] min-[400px]:w-[20px] min-[400px]:h-[20px]" /> : b.icon}
                </span>
                <span className="hidden min-[740px]:inline">{b.label}</span>
                {b.hasActive && !isOpen && (
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full border border-white/90 ${
                      b.accentDot ? 'bg-[#E85D3F]' : 'bg-[#141418]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Top-Right Borderless Install App + 1-Tap Settings Gear + Multi-Artwork Gallery */}
        <div
          className="pointer-events-auto flex items-center gap-0.5 sm:gap-1.5 shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="hidden min-[600px]:flex">
            <PWAInstallButton />
          </div>
          <button
            type="button"
            onClick={() => onOpenActionsTab('layout')}
            aria-label="Open Studio Settings — Artist Mode, Layout, Gestures, S Pen & Help"
            title="Settings — Artist Mode, Layout, Gestures, S Pen & Help"
            className={`w-[34px] h-10 min-[380px]:w-[38px] min-[390px]:w-10 min-[400px]:w-11 min-[400px]:h-11 sm:w-11 sm:h-12 ${isLandscapePhone ? '!h-9' : ''} flex items-center justify-center text-[#141418] hover:scale-108 active:scale-90 transition shrink-0 ${MONO_DROP}`}
          >
            <Settings className="w-[20px] h-[20px] min-[390px]:w-[21px] min-[390px]:h-[21px] min-[400px]:w-[22px] min-[400px]:h-[22px] text-[#141418] shrink-0" />
          </button>
          <button
            type="button"
            onClick={onOpenGallery}
            aria-label="Open Gallery — create, switch, and organize artworks"
            title="Gallery — all saved artworks"
            className={`w-[34px] h-10 min-[380px]:w-[38px] min-[390px]:w-10 min-[400px]:w-11 min-[400px]:h-11 sm:w-auto sm:h-12 sm:px-1.5 ${isLandscapePhone ? '!h-9' : ''} flex items-center justify-center gap-1.5 text-xs font-semibold text-[#141418] hover:scale-108 active:scale-90 transition whitespace-nowrap shrink-0 ${MONO_DROP}`}
          >
            <LayoutGrid className="w-[20px] h-[20px] min-[390px]:w-[21px] min-[390px]:h-[21px] min-[400px]:w-[22px] min-[400px]:h-[22px] text-[#141418] shrink-0" />
            <span className="hidden sm:inline">Gallery</span>
          </button>
        </div>
      </header>

      {/* Borderless Hands-Free Video Remote (floats cleanly below the top bar while Videos is open) */}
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
            className={`h-9 px-1.5 flex items-center justify-center gap-1.5 text-[#141418] hover:scale-108 active:scale-90 transition whitespace-nowrap shrink-0 ${MONO_DROP}`}
          >
            {videoStatus?.isPlaying ? (
              <Pause className="w-4 h-4 text-[#141418] fill-[#141418] shrink-0" />
            ) : (
              <Play className="w-4 h-4 text-[#141418] fill-[#141418] shrink-0" />
            )}
            {videoStatus && (
              <span className="text-[11px] font-mono tabular-nums font-semibold text-[#141418]">
                {formatTimestamp(videoStatus.currentTimeSec)}
              </span>
            )}
          </button>

          {onVideoRewind && (
            <button
              type="button"
              onClick={onVideoRewind}
              aria-label="Rewind video 5 seconds (J)"
              title="Rewind 5s (J)"
              className={`w-8 h-8 flex items-center justify-center text-[#141418] hover:scale-110 active:scale-90 transition shrink-0 ${MONO_DROP}`}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onVideoPlaceTimestamp}
            aria-label="Place timestamp at current video time (T)"
            title="Place timestamp at current video time (T)"
            className={`h-9 px-1.5 flex items-center justify-center gap-1 text-[#141418] hover:scale-108 active:scale-90 transition whitespace-nowrap shrink-0 ${MONO_DROP}`}
          >
            <BookmarkPlus className="w-4 h-4 shrink-0" />
            <span className="text-[11px] font-semibold text-[#141418]">Stamp</span>
          </button>
        </div>
      )}

      {/* Tactile Pop-Out Curved Arc Carousel springing directly from the tapped top bubble */}
      <AnimatePresence mode="wait">
        {menuOpen && (
          <motion.div
            key={activeBubble}
            data-studio-toolbar=""
            role="menu"
            aria-label={`${activeBubble} bubble arc carousel`}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed z-40 pointer-events-none flex flex-col items-center"
            style={{
              width: `${carouselWidth}px`,
              left: `${clampedCenterX - carouselWidth * 0.5}px`,
              top: `${popTopY}px`,
            }}
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.14 } }}
          >
            <div className="relative w-full">
              {/* Subtle Monochrome Arc Track Filament behind the floating icons */}
              <svg
                aria-hidden="true"
                viewBox={`0 0 ${carouselWidth} ${68 + arcDepth}`}
                className="pointer-events-none absolute inset-x-0 top-0 w-full overflow-visible"
                style={{ height: `${68 + arcDepth}px` }}
                fill="none"
              >
                <defs>
                  <linearGradient id="studio-arc-rail" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#141418" stopOpacity="0" />
                    <stop offset="20%" stopColor="#141418" stopOpacity="0.16" />
                    <stop offset="50%" stopColor="#141418" stopOpacity="0.38" />
                    <stop offset="80%" stopColor="#141418" stopOpacity="0.16" />
                    <stop offset="100%" stopColor="#141418" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d={`M 16 36 Q ${carouselWidth * 0.5} ${36 + arcDepth * 2} ${carouselWidth - 16} 36`}
                  stroke="url(#studio-arc-rail)"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>

              {/* Borderless Left Arc Nudge Arrow */}
              {carouselState.overflows && carouselState.canLeft && (
                <button
                  type="button"
                  onClick={() => scrollCarouselBy(-arcStep * 2.2)}
                  aria-label="Spin arc left"
                  className={`pointer-events-auto absolute left-0.5 top-4 z-20 w-7 h-7 text-[#141418] flex items-center justify-center hover:scale-115 active:scale-90 transition ${MONO_DROP}`}
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {/* Swipeable & Mouse-Draggable Curved Arc Track */}
              <div
                ref={carouselRef}
                onScroll={syncCarouselScroll}
                onWheel={(e) => {
                  if (carouselRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                    carouselRef.current.scrollLeft += e.deltaY;
                  }
                }}
                onPointerDown={(e) => {
                  if (e.pointerType !== 'mouse' || !carouselRef.current || !carouselState.overflows) {
                    return;
                  }
                  arcDragRef.current = {
                    active: true,
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startScroll: carouselRef.current.scrollLeft,
                    moved: false,
                  };
                }}
                onPointerMove={(e) => {
                  const drag = arcDragRef.current;
                  if (!drag?.active || !carouselRef.current) return;
                  const dx = e.clientX - drag.startX;
                  if (Math.abs(dx) > 6) drag.moved = true;
                  if (drag.moved) {
                    carouselRef.current.scrollLeft = drag.startScroll - dx;
                  }
                }}
                onPointerUp={() => {
                  if (arcDragRef.current) {
                    const wasMoved = arcDragRef.current.moved;
                    arcDragRef.current = null;
                    if (wasMoved) {
                      suppressArcClickRef.current = true;
                      window.setTimeout(() => {
                        suppressArcClickRef.current = false;
                      }, 60);
                    }
                  }
                }}
                onPointerCancel={() => {
                  arcDragRef.current = null;
                }}
                className={`pointer-events-auto w-full flex items-start overflow-x-auto no-scrollbar snap-x snap-proximity pt-2.5 pb-11 select-none ${
                  carouselState.overflows ? 'justify-start cursor-grab active:cursor-grabbing' : 'justify-center'
                }`}
                style={{
                  touchAction: 'pan-x',
                  gap: `${arcGap}px`,
                  paddingLeft: `${arcSidePad}px`,
                  paddingRight: `${arcSidePad}px`,
                }}
              >
                {popItems.map((item, idx) => {
                  const effectiveTrackW = carouselState.clientWidth || carouselWidth;

                  let u = 0;
                  if (carouselState.overflows) {
                    const itemCenter = arcSidePad + idx * arcStep + arcSlotW * 0.5;
                    const viewportCenter = carouselState.scrollLeft + effectiveTrackW * 0.5;
                    const halfSpan = Math.max(116, effectiveTrackW * 0.46);
                    u = Math.max(-1.3, Math.min(1.3, (itemCenter - viewportCenter) / halfSpan));
                  } else if (popItems.length > 1) {
                    const spread = Math.max(1.25, (popItems.length - 1) * 0.5);
                    u = (idx - (popItems.length - 1) * 0.5) / spread;
                  }

                  const clampedU = Math.max(-1.15, Math.min(1.15, u));
                  const arcY = (1 - Math.min(1.18, clampedU * clampedU)) * arcDepth;
                  const arcRotate = -clampedU * 9.5;
                  const arcScale = 1.08 - Math.min(1, clampedU * clampedU) * 0.17;
                  const arcOpacity = Math.max(0.45, 1 - Math.max(0, Math.abs(clampedU) - 0.8) * 0.85);
                  const isApexFocus = Math.abs(clampedU) < 0.34;

                  const approxItemX =
                    clampedCenterX -
                    carouselWidth * 0.5 +
                    (idx + 0.5) * (carouselWidth / Math.max(1, Math.min(popItems.length, 5)));
                  const originX = Math.max(-140, Math.min(140, rawAnchorX - approxItemX));

                  return (
                    <motion.div
                      key={item.key}
                      className="snap-center shrink-0 flex justify-center"
                      style={{ width: `${arcSlotW}px` }}
                      initial={{ opacity: 0, scale: 0.25, x: originX, y: -38 }}
                      animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
                      exit={{
                        opacity: 0,
                        scale: 0.25,
                        x: originX,
                        y: -32,
                        transition: { duration: 0.12 },
                      }}
                      transition={{
                        type: 'spring',
                        stiffness: 490,
                        damping: 26,
                        mass: 0.72,
                        delay: Math.min(idx, 6) * 0.024,
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        aria-pressed={item.active}
                        onClick={(e) => {
                          if (suppressArcClickRef.current) return;
                          item.onClick(e);
                        }}
                        style={{
                          transform: `translate3d(0, ${arcY.toFixed(1)}px, 0) scale(${arcScale.toFixed(3)}) rotate(${arcRotate.toFixed(1)}deg)`,
                          opacity: Number(arcOpacity.toFixed(2)),
                        }}
                        className="w-full group flex flex-col items-center gap-1 focus:outline-none will-change-transform"
                      >
                        <span
                          className={`relative w-[48px] h-[48px] flex items-center justify-center transition-transform duration-150 group-hover:scale-115 group-active:scale-90 ${
                            item.active ? 'scale-110' : isApexFocus ? 'scale-105' : ''
                          } drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_3px_8px_rgba(20,20,24,0.22)]`}
                        >
                          {item.icon}
                        </span>
                        <span
                          className={`text-[10.5px] leading-none tracking-tight whitespace-nowrap transition-opacity ${
                            item.active
                              ? 'font-bold text-[#141418]'
                              : isApexFocus
                              ? 'font-semibold text-[#141418]'
                              : 'font-medium text-[#141418]/90'
                          } drop-shadow-[0_0_2.5px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]`}
                        >
                          {item.label}
                        </span>
                        {item.active && (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-[#141418] border border-white/90"
                          />
                        )}
                      </button>
                    </motion.div>
                  );
                })}
              </div>

              {/* Borderless Right Arc Nudge Arrow */}
              {carouselState.overflows && carouselState.canRight && (
                <button
                  type="button"
                  onClick={() => scrollCarouselBy(arcStep * 2.2)}
                  aria-label="Spin arc right"
                  className={`pointer-events-auto absolute right-0.5 top-4 z-20 w-7 h-7 text-[#141418] flex items-center justify-center hover:scale-115 active:scale-90 transition ${MONO_DROP}`}
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Borderless Monochrome Arc Position Dots */}
            {carouselState.overflows && (
              <div
                aria-hidden="true"
                className="pointer-events-none -mt-2 flex items-center gap-1.5"
              >
                {[0, 0.5, 1].map((stop, i) => {
                  const activeDot = Math.abs(carouselState.progress - stop) < 0.28;
                  return (
                    <span
                      key={i}
                      className={`h-1.5 rounded-full border border-white/90 shadow-sm transition-all duration-200 ${
                        activeDot ? 'w-4 bg-[#141418]' : 'w-1.5 bg-[#141418]/40'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
