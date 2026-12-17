import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Bookmark,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Film,
  GripHorizontal,
  Link2,
  ListVideo,
  Lock,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Pause,
  Pencil,
  PictureInPicture2,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { clamp } from '../utils/color';
import {
  DEFAULT_INSPIRATION_VIDEOS,
  InspirationVideoItem,
  StoredVideoCategory,
  VIDEO_CATEGORY_OPTIONS,
  VideoCategory,
  extractYouTubeVideoInfo,
  fetchYouTubeVideoMeta,
  formatTimestamp,
  loadInspirationVideos,
  parseTimestampInput,
  saveInspirationVideos,
} from '../utils/inspirationVideos';

type TrayTab = 'library' | 'add' | 'bookmarks';
type DragKind =
  | 'move'
  | 'resize-se'
  | 'resize-sw'
  | 'resize-e'
  | 'resize-w'
  | 'resize-s'
  | 'dock-resize'
  | null;

export type VideoDockMode = 'float' | 'dock-left' | 'dock-right';

export interface VideoDockLayout {
  mode: VideoDockMode;
  width: number;
  active: boolean;
}

export interface VideoRemoteStatus {
  isPlaying: boolean;
  currentTimeSec: number;
  title: string;
  bookmarkCount: number;
}

export interface VideoInspirationHandle {
  togglePlayPause: () => void;
  rewindSeconds: (delta?: number) => void;
  placeTimestamp: (customLabel?: string) => void;
  restoreWindow: () => void;
}

interface VideoInspirationWindowProps {
  open: boolean;
  onClose: () => void;
  onNotify?: (message: string) => void;
  onStatusChange?: (status: VideoRemoteStatus) => void;
  onDockLayoutChange?: (layout: VideoDockLayout) => void;
}

interface StoredVideoLayoutPrefs {
  dockMode: VideoDockMode;
  dockWidth: number;
  compactPip: boolean;
  positionLocked: boolean;
  box: { x: number; y: number; w: number; h: number };
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5] as const;
const LAYOUT_STORAGE_KEY = 'atelier-touch-video-layout-v1';

const FLOAT_MIN_W = 180;
const FLOAT_MAX_W = 960;
const FLOAT_MIN_H = 240;
const FLOAT_MAX_H = 860;
const DOCK_MIN_W = 190;
const DOCK_MAX_W = 720;

function getDefaultFloatBox(): { x: number; y: number; w: number; h: number } {
  if (typeof window === 'undefined') {
    return { x: 880, y: 72, w: 268, h: 420 };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (vw < 640) {
    const w = Math.min(224, vw - 24);
    return {
      x: Math.max(10, vw - w - 10),
      y: 66,
      w,
      h: Math.min(360, Math.round(vh * 0.5)),
    };
  }
  const w = 268;
  return {
    x: Math.max(16, vw - w - 76),
    y: 72,
    w,
    h: Math.min(440, vh - 140),
  };
}

function getDefaultDockWidth(): number {
  if (typeof window === 'undefined') return 292;
  return window.innerWidth < 768 ? Math.min(244, Math.max(DOCK_MIN_W, Math.round(window.innerWidth * 0.4))) : 292;
}

function loadStoredLayoutPrefs(): StoredVideoLayoutPrefs {
  const fallback: StoredVideoLayoutPrefs = {
    dockMode: 'float',
    dockWidth: getDefaultDockWidth(),
    compactPip: true,
    positionLocked: false,
    box: getDefaultFloatBox(),
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredVideoLayoutPrefs>;
    const dockMode: VideoDockMode =
      parsed.dockMode === 'dock-left' || parsed.dockMode === 'dock-right' || parsed.dockMode === 'float'
        ? parsed.dockMode
        : 'float';
    const maxDock = Math.max(DOCK_MIN_W, Math.min(DOCK_MAX_W, window.innerWidth - 180));
    const dockWidth =
      typeof parsed.dockWidth === 'number' && Number.isFinite(parsed.dockWidth)
        ? clamp(Math.round(parsed.dockWidth), DOCK_MIN_W, maxDock)
        : fallback.dockWidth;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rawBox = parsed.box;
    let box = fallback.box;
    if (
      rawBox &&
      typeof rawBox.w === 'number' &&
      typeof rawBox.h === 'number' &&
      typeof rawBox.x === 'number' &&
      typeof rawBox.y === 'number'
    ) {
      const w = clamp(Math.round(rawBox.w), FLOAT_MIN_W, Math.max(FLOAT_MIN_W, Math.min(FLOAT_MAX_W, vw - 20)));
      const h = clamp(Math.round(rawBox.h), FLOAT_MIN_H, Math.max(FLOAT_MIN_H, Math.min(FLOAT_MAX_H, vh - 68)));
      const x = clamp(Math.round(rawBox.x), 8, Math.max(8, vw - w - 8));
      const y = clamp(Math.round(rawBox.y), 54, Math.max(54, vh - 120));
      box = { x, y, w, h };
    }

    return {
      dockMode,
      dockWidth,
      compactPip: typeof parsed.compactPip === 'boolean' ? parsed.compactPip : true,
      positionLocked: Boolean(parsed.positionLocked),
      box,
    };
  } catch {
    return fallback;
  }
}

export const VideoInspirationWindow = forwardRef<
  VideoInspirationHandle,
  VideoInspirationWindowProps
>(({ open, onClose, onNotify, onStatusChange, onDockLayoutChange }, ref) => {
  const initialLayout = useMemo(() => loadStoredLayoutPrefs(), []);

  const [videos, setVideos] = useState<InspirationVideoItem[]>(() => loadInspirationVideos());
  const [activeVideoId, setActiveVideoId] = useState<string>(
    () => loadInspirationVideos()[0]?.id ?? DEFAULT_INSPIRATION_VIDEOS[0].id
  );
  const [activeTab, setActiveTab] = useState<TrayTab>('library');
  const [categoryFilter, setCategoryFilter] = useState<VideoCategory>('all');

  // Placement, lock, compact drawer & opacity state
  const [dockMode, setDockMode] = useState<VideoDockMode>(initialLayout.dockMode);
  const [dockWidth, setDockWidth] = useState<number>(initialLayout.dockWidth);
  const [compactPip, setCompactPip] = useState<boolean>(initialLayout.compactPip);
  const [positionLocked, setPositionLocked] = useState<boolean>(initialLayout.positionLocked);
  const [minimized, setMinimized] = useState<boolean>(false);
  const [windowOpacity, setWindowOpacity] = useState<number>(1);
  const [showOpacitySlider, setShowOpacitySlider] = useState<boolean>(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number }>(initialLayout.box);
  const [activeDragKind, setActiveDragKind] = useState<DragKind>(null);

  // Live playback status (synced from YouTube postMessage API or HTML5 <video>)
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const isPlayingRef = useRef<boolean>(false);
  isPlayingRef.current = isPlaying;
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const currentTimeRef = useRef<number>(0);
  currentTimeRef.current = currentTimeSec;
  const ytApiConnectedRef = useRef<boolean>(false);
  const ytRetryTimerRef = useRef<number | null>(null);

  // YouTube iframe ref & initial start-time seed
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const [ytSeekNonce, setYtSeekNonce] = useState<number>(0);
  const [ytStartOverride, setYtStartOverride] = useState<number | null>(null);
  const [ytAutoplayOnSeek, setYtAutoplayOnSeek] = useState<boolean>(false);

  // Local video playback state
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const [localSpeed, setLocalSpeed] = useState<number>(1);
  const [localLoop, setLocalLoop] = useState<boolean>(false);

  // Add video form state
  const [urlInput, setUrlInput] = useState<string>('');
  const [titleInput, setTitleInput] = useState<string>('');
  const [newCategory, setNewCategory] = useState<StoredVideoCategory>('sketching');
  const [addingUrl, setAddingUrl] = useState<boolean>(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  // Bookmark form & inline edit state
  const [bookmarkTimeInput, setBookmarkTimeInput] = useState<string>('');
  const [bookmarkLabelInput, setBookmarkLabelInput] = useState<string>('');
  const [bookmarkError, setBookmarkError] = useState<string | null>(null);
  const [editingBookmarkId, setEditingBookmarkId] = useState<string | null>(null);
  const [editingBookmarkLabel, setEditingBookmarkLabel] = useState<string>('');

  const dragRef = useRef<{
    kind: DragKind;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origDockW: number;
  }>({
    kind: null,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    origW: 0,
    origH: 0,
    origDockW: 292,
  });

  // Persist layout preferences to localStorage
  useEffect(() => {
    try {
      const payload: StoredVideoLayoutPrefs = {
        dockMode,
        dockWidth,
        compactPip,
        positionLocked,
        box,
      };
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [dockMode, dockWidth, compactPip, positionLocked, box]);

  // Report active side-docking layout upward so the canvas & toolbars slide cleanly out of the way
  useEffect(() => {
    const isDocked = open && !minimized && dockMode !== 'float';
    onDockLayoutChange?.({
      mode: dockMode,
      width: dockWidth,
      active: isDocked,
    });
  }, [open, minimized, dockMode, dockWidth, onDockLayoutChange]);

  // Keep floating box and dock width clamped inside viewport on window resize / rotation
  useEffect(() => {
    const onWinResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxDock = Math.max(DOCK_MIN_W, Math.min(DOCK_MAX_W, vw - 180));
      setDockWidth((prev) => clamp(prev, DOCK_MIN_W, maxDock));
      setBox((prev) => {
        const w = clamp(prev.w, FLOAT_MIN_W, Math.max(FLOAT_MIN_W, Math.min(FLOAT_MAX_W, vw - 20)));
        const h = clamp(prev.h, FLOAT_MIN_H, Math.max(FLOAT_MIN_H, Math.min(FLOAT_MAX_H, vh - 68)));
        const x = clamp(prev.x, 8, Math.max(8, vw - w - 8));
        const y = clamp(prev.y, 54, Math.max(54, vh - 110));
        return { x, y, w, h };
      });
    };
    window.addEventListener('resize', onWinResize, { passive: true });
    return () => window.removeEventListener('resize', onWinResize);
  }, []);

  // Persist YouTube videos to localStorage whenever list updates
  useEffect(() => {
    saveInspirationVideos(videos);
  }, [videos]);

  // Revoke any local object URLs and clear timers on unmount
  const localUrlsRef = useRef<string[]>([]);
  useEffect(() => {
    return () => {
      if (ytRetryTimerRef.current !== null) {
        window.clearTimeout(ytRetryTimerRef.current);
        ytRetryTimerRef.current = null;
      }
      for (const u of localUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  const activeVideo = useMemo(
    () => videos.find((v) => v.id === activeVideoId) ?? videos[0],
    [videos, activeVideoId]
  );
  const activeVideoRef = useRef<InspirationVideoItem | undefined>(activeVideo);
  activeVideoRef.current = activeVideo;

  const filteredVideos = useMemo(() => {
    if (categoryFilter === 'all') return videos;
    if (categoryFilter === 'saved') return videos.filter((v) => v.savedByUser || v.kind === 'local');
    return videos.filter((v) => v.category === categoryFilter);
  }, [videos, categoryFilter]);

  const activeIndex = useMemo(
    () => videos.findIndex((v) => v.id === activeVideo?.id),
    [videos, activeVideo]
  );

  // Keep local video playback speed synced
  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.playbackRate = localSpeed;
    }
  }, [localSpeed, activeVideoId]);

  // Reset playing state when window closes
  useEffect(() => {
    if (!open) {
      setIsPlaying(false);
      ytApiConnectedRef.current = false;
    }
  }, [open]);

  // Report live playback status upward to TopFloatingMenu remote pill
  useEffect(() => {
    if (!activeVideo) return;
    onStatusChange?.({
      isPlaying,
      currentTimeSec,
      title: activeVideo.title,
      bookmarkCount: activeVideo.bookmarks?.length ?? 0,
    });
  }, [activeVideo, currentTimeSec, isPlaying, onStatusChange]);

  // Send commands to YouTube IFrame Player API via postMessage
  const postYouTubeCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({
        event: 'command',
        func,
        args,
      }),
      '*'
    );
  }, []);

  const handshakeYouTubeIframe = useCallback(() => {
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({
        event: 'listening',
        id: 1,
        channel: 'widget',
      }),
      '*'
    );
    win.postMessage(
      JSON.stringify({
        event: 'command',
        func: 'addEventListener',
        args: ['onStateChange'],
      }),
      '*'
    );
  }, []);

  // Listen for YouTube IFrame postMessage state & currentTime updates
  useEffect(() => {
    if (!open) return;
    const onMessage = (ev: MessageEvent) => {
      if (
        typeof ev.origin !== 'string' ||
        (!ev.origin.includes('youtube.com') && !ev.origin.includes('youtube-nocookie.com'))
      ) {
        return;
      }
      let data: unknown = ev.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== 'object') return;
      const msg = data as {
        event?: string;
        info?:
          | {
              playerState?: number;
              currentTime?: number;
            }
          | number;
      };

      if (msg.event === 'onReady') {
        ytApiConnectedRef.current = true;
      }

      if (msg.event === 'onStateChange' && typeof msg.info === 'number') {
        ytApiConnectedRef.current = true;
        setIsPlaying(msg.info === 1);
      }

      if (
        (msg.event === 'infoDelivery' || msg.event === 'initialDelivery') &&
        msg.info &&
        typeof msg.info === 'object'
      ) {
        ytApiConnectedRef.current = true;
        if (typeof msg.info.playerState === 'number') {
          setIsPlaying(msg.info.playerState === 1);
        }
        if (typeof msg.info.currentTime === 'number' && Number.isFinite(msg.info.currentTime)) {
          setCurrentTimeSec(Math.max(0, msg.info.currentTime));
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [open]);

  // Smooth 1s fallback clock when playing (keeps current time crisp even if YouTube throttles infoDelivery)
  useEffect(() => {
    if (!open || !isPlaying || activeVideo?.kind !== 'youtube') return;
    const id = window.setInterval(() => {
      setCurrentTimeSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, isPlaying, activeVideo?.kind]);

  // Retry YouTube listening handshake briefly after iframe loads
  const handleYouTubeIframeLoad = useCallback(() => {
    ytApiConnectedRef.current = false;
    handshakeYouTubeIframe();
    if (ytRetryTimerRef.current !== null) {
      window.clearTimeout(ytRetryTimerRef.current);
    }
    ytRetryTimerRef.current = window.setTimeout(() => {
      ytRetryTimerRef.current = null;
      if (!ytApiConnectedRef.current) handshakeYouTubeIframe();
    }, 600);
  }, [handshakeYouTubeIframe]);

  const handleTogglePlayPause = useCallback(() => {
    const vid = activeVideoRef.current;
    if (!vid) return;

    if (vid.kind === 'local' && localVideoRef.current) {
      const el = localVideoRef.current;
      if (el.paused) {
        void el.play().catch(() => {});
      } else {
        el.pause();
      }
      return;
    }

    if (vid.kind === 'youtube') {
      handshakeYouTubeIframe();
      if (isPlayingRef.current) {
        postYouTubeCommand('pauseVideo');
        setIsPlaying(false);
      } else {
        postYouTubeCommand('playVideo');
        setIsPlaying(true);
      }
    }
  }, [handshakeYouTubeIframe, postYouTubeCommand]);

  const handleRewindSeconds = useCallback(
    (delta = 5) => {
      const vid = activeVideoRef.current;
      if (!vid) return;

      if (vid.kind === 'local' && localVideoRef.current) {
        const next = Math.max(0, (localVideoRef.current.currentTime || 0) - delta);
        localVideoRef.current.currentTime = next;
        setCurrentTimeSec(next);
        onNotify?.(`Rewound to ${formatTimestamp(next)}`);
        return;
      }

      if (vid.kind === 'youtube') {
        const next = Math.max(0, Math.floor(currentTimeRef.current) - delta);
        setCurrentTimeSec(next);
        if (ytApiConnectedRef.current) {
          postYouTubeCommand('seekTo', [next, true]);
        } else {
          setYtStartOverride(next);
          setYtAutoplayOnSeek(true);
          setYtSeekNonce((n) => n + 1);
        }
        onNotify?.(`Rewound to ${formatTimestamp(next)}`);
      }
    },
    [onNotify, postYouTubeCommand]
  );

  const handlePlaceTimestamp = useCallback(
    (customLabel?: string) => {
      const vid = activeVideoRef.current;
      if (!vid) return;

      let timeSec = Math.floor(currentTimeRef.current);
      if (vid.kind === 'local' && localVideoRef.current) {
        timeSec = Math.floor(localVideoRef.current.currentTime || 0);
      }

      const existingCount = vid.bookmarks?.length ?? 0;
      const label =
        customLabel?.trim() || `Timestamp ${existingCount + 1} (${formatTimestamp(timeSec)})`;
      const newBm = {
        id: `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        timeSec,
        label,
      };

      setVideos((prev) =>
        prev.map((item) => {
          if (item.id !== vid.id) return item;
          const nextBms = [...(item.bookmarks ?? []), newBm].sort((a, b) => a.timeSec - b.timeSec);
          return { ...item, bookmarks: nextBms };
        })
      );
      onNotify?.(`Timestamp placed · ${formatTimestamp(timeSec)}`);
    },
    [onNotify]
  );

  useImperativeHandle(
    ref,
    () => ({
      togglePlayPause: handleTogglePlayPause,
      rewindSeconds: handleRewindSeconds,
      placeTimestamp: handlePlaceTimestamp,
      restoreWindow: () => setMinimized(false),
    }),
    [handleTogglePlayPause, handleRewindSeconds, handlePlaceTimestamp]
  );

  const ytEmbedUrl = useMemo(() => {
    if (!activeVideo || activeVideo.kind !== 'youtube' || !activeVideo.youtubeId) return '';
    const params = new URLSearchParams({
      enablejsapi: '1',
      playsinline: '1',
      rel: '0',
      modestbranding: '1',
    });
    if (typeof window !== 'undefined' && window.location.origin) {
      params.set('origin', window.location.origin);
    }
    const startSec = ytStartOverride ?? activeVideo.startSeconds ?? 0;
    if (startSec > 0) params.set('start', String(startSec));
    if (ytAutoplayOnSeek) params.set('autoplay', '1');
    return `https://www.youtube.com/embed/${activeVideo.youtubeId}?${params.toString()}`;
  }, [activeVideo, ytStartOverride, ytAutoplayOnSeek]);

  if (!open || !activeVideo) return null;

  const isDocked = dockMode !== 'float';
  const effectiveWidth = isDocked ? dockWidth : box.w;
  const isNarrow = effectiveWidth < 255;

  const handleSetDockMode = (nextMode: VideoDockMode) => {
    setDockMode(nextMode);
    if (nextMode === 'dock-left') {
      setCompactPip(false);
      onNotify?.('Videos locked to left side');
    } else if (nextMode === 'dock-right') {
      setCompactPip(false);
      onNotify?.('Videos locked to right side');
    } else {
      setCompactPip(true);
      onNotify?.('Videos floating on canvas');
    }
  };

  const selectVideo = (video: InspirationVideoItem) => {
    setActiveVideoId(video.id);
    const start = video.startSeconds ?? 0;
    setCurrentTimeSec(start);
    setIsPlaying(false);
    ytApiConnectedRef.current = false;
    setYtStartOverride(video.startSeconds ?? null);
    setYtAutoplayOnSeek(false);
    setYtSeekNonce((n) => n + 1);
  };

  const handleStepPlaylist = (dir: -1 | 1) => {
    if (videos.length <= 1) return;
    const nextIdx = (activeIndex + dir + videos.length) % videos.length;
    selectVideo(videos[nextIdx]);
  };

  const handleAddYouTubeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = extractYouTubeVideoInfo(urlInput);
    if (!parsed) {
      setUrlError('Paste a valid YouTube link, Shorts URL, or 11-character video ID.');
      return;
    }
    setUrlError(null);
    setAddingUrl(true);

    const existing = videos.find(
      (v) => v.kind === 'youtube' && v.youtubeId === parsed.videoId
    );
    if (existing) {
      selectVideo(existing);
      setUrlInput('');
      setTitleInput('');
      setAddingUrl(false);
      setActiveTab('library');
      onNotify?.(`Playing ${existing.title}`);
      return;
    }

    let resolvedTitle = titleInput.trim();
    let resolvedCreator = 'YouTube';
    if (!resolvedTitle) {
      const meta = await fetchYouTubeVideoMeta(parsed.videoId);
      if (meta) {
        resolvedTitle = meta.title;
        resolvedCreator = meta.creator;
      } else {
        resolvedTitle = `Art Video (${parsed.videoId})`;
      }
    }

    const newItem: InspirationVideoItem = {
      id: `vid-yt-${Date.now().toString(36)}`,
      kind: 'youtube',
      youtubeId: parsed.videoId,
      title: resolvedTitle,
      creator: resolvedCreator,
      category: newCategory,
      savedByUser: true,
      startSeconds: parsed.startSeconds,
      bookmarks:
        parsed.startSeconds && parsed.startSeconds > 0
          ? [{ id: `bm-${Date.now()}`, timeSec: parsed.startSeconds, label: 'Saved start' }]
          : [],
    };

    setVideos((prev) => [newItem, ...prev]);
    setActiveVideoId(newItem.id);
    setCurrentTimeSec(parsed.startSeconds ?? 0);
    setIsPlaying(false);
    ytApiConnectedRef.current = false;
    setYtStartOverride(parsed.startSeconds ?? null);
    setYtAutoplayOnSeek(false);
    setYtSeekNonce((n) => n + 1);
    setUrlInput('');
    setTitleInput('');
    setAddingUrl(false);
    setActiveTab('library');
    onNotify?.(`Added "${resolvedTitle}"`);
  };

  const handleImportLocalVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    localUrlsRef.current.push(objectUrl);
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '').trim() || 'Local Art Video';
    const newItem: InspirationVideoItem = {
      id: `vid-local-${Date.now().toString(36)}`,
      kind: 'local',
      localObjectUrl: objectUrl,
      title: cleanTitle,
      creator: 'Local File',
      category: newCategory,
      savedByUser: true,
      bookmarks: [],
    };
    setVideos((prev) => [newItem, ...prev]);
    setActiveVideoId(newItem.id);
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setLocalSpeed(1);
    setActiveTab('library');
    onNotify?.(`Loaded "${cleanTitle}"`);
  };

  const handleDeleteVideo = (id: string) => {
    if (videos.length <= 1) {
      onNotify?.('Keep at least one video in your list');
      return;
    }
    setVideos((prev) => {
      const next = prev.filter((v) => v.id !== id);
      if (activeVideoId === id && next[0]) {
        setActiveVideoId(next[0].id);
        setCurrentTimeSec(next[0].startSeconds ?? 0);
        setIsPlaying(false);
      }
      return next;
    });
  };

  const handleAddBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    let timeSec: number | null = null;
    if (!bookmarkTimeInput.trim()) {
      timeSec = Math.floor(currentTimeRef.current);
      if (activeVideo.kind === 'local' && localVideoRef.current) {
        timeSec = Math.floor(localVideoRef.current.currentTime || 0);
      }
    } else {
      timeSec = parseTimestampInput(bookmarkTimeInput);
    }

    if (timeSec === null) {
      setBookmarkError('Enter a time like 1:24 or leave blank for current time.');
      return;
    }

    setBookmarkError(null);
    const label = bookmarkLabelInput.trim() || `Step at ${formatTimestamp(timeSec)}`;
    const newBm = {
      id: `bm-${Date.now().toString(36)}`,
      timeSec,
      label,
    };

    setVideos((prev) =>
      prev.map((v) => {
        if (v.id !== activeVideo.id) return v;
        const nextBms = [...(v.bookmarks ?? []), newBm].sort((a, b) => a.timeSec - b.timeSec);
        return { ...v, bookmarks: nextBms };
      })
    );
    setBookmarkTimeInput('');
    setBookmarkLabelInput('');
    onNotify?.(`Timestamp placed · ${formatTimestamp(timeSec)}`);
  };

  const handleJumpToTimestamp = (timeSec: number) => {
    setCurrentTimeSec(timeSec);
    if (activeVideo.kind === 'local' && localVideoRef.current) {
      localVideoRef.current.currentTime = timeSec;
      void localVideoRef.current.play().catch(() => {});
      return;
    }
    if (ytApiConnectedRef.current) {
      postYouTubeCommand('seekTo', [timeSec, true]);
      postYouTubeCommand('playVideo');
      setIsPlaying(true);
      return;
    }
    setYtStartOverride(timeSec);
    setYtAutoplayOnSeek(true);
    setYtSeekNonce((n) => n + 1);
  };

  const handleSaveEditedBookmark = (bmId: string) => {
    const trimmed = editingBookmarkLabel.trim();
    if (trimmed) {
      setVideos((prev) =>
        prev.map((v) =>
          v.id === activeVideo.id
            ? {
                ...v,
                bookmarks: (v.bookmarks ?? []).map((b) =>
                  b.id === bmId ? { ...b, label: trimmed } : b
                ),
              }
            : v
        )
      );
    }
    setEditingBookmarkId(null);
    setEditingBookmarkLabel('');
  };

  const handleDeleteBookmark = (bmId: string) => {
    setVideos((prev) =>
      prev.map((v) =>
        v.id === activeVideo.id
          ? { ...v, bookmarks: (v.bookmarks ?? []).filter((b) => b.id !== bmId) }
          : v
      )
    );
  };

  const startDrag = (kind: DragKind, e: React.PointerEvent) => {
    if (!kind) return;
    if (kind !== 'dock-resize' && !minimized && positionLocked) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      origX: box.x,
      origY: box.y,
      origW: box.w,
      origH: box.h,
      origDockW: dockWidth,
    };
    setActiveDragKind(kind);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.kind) return;
    e.stopPropagation();
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (d.kind === 'dock-resize') {
      const maxDock = Math.max(DOCK_MIN_W, Math.min(DOCK_MAX_W, vw - 180));
      const nextW = dockMode === 'dock-left' ? d.origDockW + dx : d.origDockW - dx;
      setDockWidth(clamp(Math.round(nextW), DOCK_MIN_W, maxDock));
      return;
    }

    if (d.kind === 'move') {
      const currentW = minimized ? 220 : box.w;
      const currentH = minimized ? 52 : compactPip ? Math.round((box.w * 9) / 16) + 84 : box.h;
      const maxX = Math.max(8, vw - currentW - 8);
      const maxY = Math.max(54, vh - Math.min(currentH, vh - 70) - 8);
      setBox((prev) => ({
        ...prev,
        x: clamp(Math.round(d.origX + dx), 8, maxX),
        y: clamp(Math.round(d.origY + dy), 54, maxY),
      }));
      return;
    }

    // Floating multi-edge & corner resizing
    const maxAllowedW = Math.max(FLOAT_MIN_W, Math.min(FLOAT_MAX_W, vw - 20));
    const maxAllowedH = Math.max(FLOAT_MIN_H, Math.min(FLOAT_MAX_H, vh - d.origY - 10));

    if (d.kind === 'resize-e') {
      const maxW = Math.min(maxAllowedW, vw - d.origX - 8);
      setBox((prev) => ({
        ...prev,
        w: clamp(Math.round(d.origW + dx), FLOAT_MIN_W, Math.max(FLOAT_MIN_W, maxW)),
      }));
    } else if (d.kind === 'resize-w') {
      const rightEdge = d.origX + d.origW;
      const maxW = Math.min(maxAllowedW, rightEdge - 8);
      const nextW = clamp(Math.round(d.origW - dx), FLOAT_MIN_W, Math.max(FLOAT_MIN_W, maxW));
      setBox((prev) => ({
        ...prev,
        x: Math.round(rightEdge - nextW),
        w: nextW,
      }));
    } else if (d.kind === 'resize-s') {
      if (compactPip) {
        const maxW = Math.min(maxAllowedW, vw - d.origX - 8);
        const nextW = clamp(
          Math.round(d.origW + dy * (16 / 9)),
          FLOAT_MIN_W,
          Math.max(FLOAT_MIN_W, maxW)
        );
        setBox((prev) => ({ ...prev, w: nextW }));
      } else {
        setBox((prev) => ({
          ...prev,
          h: clamp(Math.round(d.origH + dy), FLOAT_MIN_H, Math.max(FLOAT_MIN_H, maxAllowedH)),
        }));
      }
    } else if (d.kind === 'resize-se') {
      const maxW = Math.min(maxAllowedW, vw - d.origX - 8);
      const deltaW = compactPip && Math.abs(dy) > Math.abs(dx) ? dy * (16 / 9) : dx;
      setBox((prev) => ({
        ...prev,
        w: clamp(Math.round(d.origW + deltaW), FLOAT_MIN_W, Math.max(FLOAT_MIN_W, maxW)),
        h: compactPip
          ? prev.h
          : clamp(Math.round(d.origH + dy), FLOAT_MIN_H, Math.max(FLOAT_MIN_H, maxAllowedH)),
      }));
    } else if (d.kind === 'resize-sw') {
      const rightEdge = d.origX + d.origW;
      const maxW = Math.min(maxAllowedW, rightEdge - 8);
      const deltaW = compactPip && Math.abs(dy) > Math.abs(dx) ? dy * (16 / 9) : -dx;
      const nextW = clamp(Math.round(d.origW + deltaW), FLOAT_MIN_W, Math.max(FLOAT_MIN_W, maxW));
      setBox((prev) => ({
        ...prev,
        x: Math.round(rightEdge - nextW),
        w: nextW,
        h: compactPip
          ? prev.h
          : clamp(Math.round(d.origH + dy), FLOAT_MIN_H, Math.max(FLOAT_MIN_H, maxAllowedH)),
      }));
    }
  };

  const handlePointerUp = () => {
    dragRef.current.kind = null;
    setActiveDragKind(null);
  };

  const isActivelyResizing =
    activeDragKind !== null && activeDragKind !== 'move';

  const containerStyle: React.CSSProperties = isDocked
    ? {
        top: 0,
        bottom: 0,
        left: dockMode === 'dock-left' ? 0 : undefined,
        right: dockMode === 'dock-right' ? 0 : undefined,
        width: dockWidth,
        opacity: minimized ? 0 : 1,
      }
    : {
        left: box.x,
        top: box.y,
        width: box.w,
        height: compactPip ? 'auto' : box.h,
        opacity: minimized ? 0 : windowOpacity,
      };

  return (
    <>
      {/* Minimized Pill (keeps video iframe mounted off-screen so playback continues seamlessly) */}
      {minimized && (
        <div
          data-studio-toolbar=""
          className="fixed z-30 rounded-full bg-white/95 backdrop-blur-xl border border-black/15 shadow-2xl flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 select-none touch-none max-w-[290px]"
          style={{ left: box.x, top: box.y }}
          onPointerDown={(e) => startDrag('move', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleTogglePlayPause}
            aria-label={isPlaying ? 'Pause video' : 'Play video'}
            className="w-8 h-8 rounded-full bg-[#E85D3F] text-white flex items-center justify-center shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <span className="text-xs font-semibold text-[#141418] truncate">{activeVideo.title}</span>
          <span className="text-[11px] font-mono tabular-nums text-[#646472] shrink-0">
            {formatTimestamp(currentTimeSec)}
          </span>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setMinimized(false)}
            aria-label="Expand inspiration video window"
            title="Expand video player"
            className="w-8 h-8 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] flex items-center justify-center transition shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onClose}
            aria-label="Close inspiration video window"
            title="Close videos"
            className="w-8 h-8 rounded-full hover:bg-black/[0.08] text-[#646472] hover:text-[#141418] flex items-center justify-center transition shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Video Window: Docked Side Panel (away from canvas) OR Compact Floating PiP (on canvas) */}
      <div
        data-studio-toolbar=""
        className={`fixed z-30 flex flex-col select-none transition-opacity duration-150 ${
          isDocked
            ? `bg-white/98 backdrop-blur-xl ${
                dockMode === 'dock-left' ? 'border-r' : 'border-l'
              } border-black/12 shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]`
            : `rounded-2xl bg-white/96 backdrop-blur-xl border ${
                positionLocked ? 'border-[#E85D3F]/60' : 'border-black/15'
              } shadow-2xl overflow-hidden`
        } ${minimized ? 'pointer-events-none opacity-0 -translate-y-[9999px]' : ''}`}
        style={containerStyle}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <input
          ref={localFileInputRef}
          type="file"
          accept="video/*"
          onChange={handleImportLocalVideo}
          className="hidden"
        />

        {/* Top Bar: Drag Handle (when floating & unlocked) + Dock Left / Float / Dock Right / Lock / Drawer */}
        <div
          className={`h-9 px-2 bg-[#F3F4F6] border-b border-black/10 flex items-center justify-between gap-1 shrink-0 touch-none ${
            !isDocked && !positionLocked ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
          }`}
          onPointerDown={(e) => {
            if (!isDocked && !positionLocked) {
              startDrag('move', e);
            }
          }}
          onDoubleClick={() => setCompactPip((v) => !v)}
          title={
            isDocked
              ? 'Locked to side away from canvas · Double-click to toggle playlist'
              : positionLocked
              ? 'Pinned on canvas · Tap lock icon to move or resize'
              : 'Drag to move · Double-click to toggle playlist'
          }
        >
          <div className="flex items-center gap-1 min-w-0">
            {!isDocked && (
              <GripHorizontal
                className={`w-3.5 h-3.5 shrink-0 ${
                  positionLocked ? 'text-[#E85D3F]/75' : 'text-[#646472]'
                }`}
              />
            )}
            {!isNarrow && (
              <span className="text-[11.5px] font-semibold text-[#141418] truncate">
                {isDocked ? 'Art Videos' : 'Videos'}
              </span>
            )}
          </div>

          <div
            className="flex items-center gap-0.5 shrink-0"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {/* Dock Left / Right / Float Controls */}
            {isDocked ? (
              <>
                <button
                  type="button"
                  onClick={() => handleSetDockMode('float')}
                  aria-label="Float video window on canvas"
                  title="Undock & float on canvas"
                  className="w-7 h-7 rounded-lg text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSetDockMode(dockMode === 'dock-left' ? 'dock-right' : 'dock-left')
                  }
                  aria-label={
                    dockMode === 'dock-left' ? 'Move dock to right side' : 'Move dock to left side'
                  }
                  title={dockMode === 'dock-left' ? 'Lock to right side' : 'Lock to left side'}
                  className="w-7 h-7 rounded-lg bg-[#E85D3F]/14 text-[#C84023] hover:bg-[#E85D3F]/22 flex items-center justify-center transition"
                >
                  {dockMode === 'dock-left' ? (
                    <PanelRight className="w-3.5 h-3.5" />
                  ) : (
                    <PanelLeft className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleSetDockMode('dock-left')}
                  aria-label="Lock video panel to left side away from canvas"
                  title="Lock to left side (away from canvas)"
                  className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
                >
                  <PanelLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSetDockMode('dock-right')}
                  aria-label="Lock video panel to right side away from canvas"
                  title="Lock to right side (away from canvas)"
                  className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
                >
                  <PanelRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPositionLocked((prev) => {
                      const next = !prev;
                      onNotify?.(
                        next ? 'Video position locked on canvas' : 'Video position unlocked'
                      );
                      return next;
                    });
                  }}
                  aria-pressed={positionLocked}
                  aria-label={
                    positionLocked
                      ? 'Unlock floating video position'
                      : 'Lock floating video position on canvas'
                  }
                  title={
                    positionLocked
                      ? 'Unlock position & resize'
                      : 'Lock position so drawing never moves it'
                  }
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
                    positionLocked
                      ? 'bg-[#E85D3F] text-white'
                      : 'text-[#646472] hover:text-[#141418] hover:bg-black/[0.08]'
                  }`}
                >
                  {positionLocked ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}

            {/* Toggle Playlist / Add / Marks Drawer */}
            <button
              type="button"
              onClick={() => setCompactPip((v) => !v)}
              aria-pressed={!compactPip}
              aria-label={
                compactPip ? 'Show playlist, add video, and timestamps' : 'Collapse to video only'
              }
              title={compactPip ? 'Show playlist & timestamps' : 'Compact video-only view'}
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
                !compactPip
                  ? 'bg-[#E85D3F]/14 text-[#C84023]'
                  : 'text-[#646472] hover:text-[#141418] hover:bg-black/[0.08]'
              }`}
            >
              <ListVideo className="w-3.5 h-3.5" />
            </button>

            {/* Opacity toggle (floating mode when width allows) */}
            {!isDocked && !isNarrow && (
              <button
                type="button"
                onClick={() => setShowOpacitySlider((v) => !v)}
                aria-label="Adjust video window opacity"
                title="Window opacity"
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
                  showOpacitySlider || windowOpacity < 0.99
                    ? 'bg-[#E85D3F]/14 text-[#C84023]'
                    : 'text-[#646472] hover:text-[#141418] hover:bg-black/[0.08]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
            )}

            {effectiveWidth >= 225 && (
              <button
                type="button"
                onClick={() => setMinimized(true)}
                aria-label="Minimize video window"
                title="Minimize to compact bar"
                className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close art video window"
              title="Close"
              className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Optional Slim Window Opacity Strip */}
        {!isDocked && showOpacitySlider && (
          <div className="px-3 py-1.5 bg-[#F6F7F9] border-b border-black/10 flex items-center gap-2.5 shrink-0">
            <span className="text-[11px] text-[#52525E] whitespace-nowrap">Opacity</span>
            <input
              type="range"
              min={35}
              max={100}
              value={Math.round(windowOpacity * 100)}
              onChange={(e) => setWindowOpacity(Number(e.target.value) / 100)}
              aria-label="Video window opacity"
              className="flex-1 studio-slider h-6"
            />
            <span className="text-[11px] font-mono tabular-nums text-[#C84023] w-9 text-right">
              {Math.round(windowOpacity * 100)}%
            </span>
          </div>
        )}

        {/* Video Stage (16:9 responsive player + active drag/resize iframe shield) */}
        <div className="relative w-full aspect-video bg-[#0C0C0F] shrink-0">
          {activeVideo.kind === 'youtube' && activeVideo.youtubeId ? (
            <iframe
              ref={ytIframeRef}
              key={`${activeVideo.id}-${ytSeekNonce}`}
              src={ytEmbedUrl}
              title={activeVideo.title}
              onLoad={handleYouTubeIframeLoad}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : activeVideo.localObjectUrl ? (
            <video
              ref={localVideoRef}
              key={activeVideo.id}
              src={activeVideo.localObjectUrl}
              controls
              loop={localLoop}
              playsInline
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime || 0)}
              className="w-full h-full object-contain bg-black"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xs text-[#9898A6]">
              Select or add a video to begin
            </div>
          )}

          {/* Pointer shield while dragging or resizing so YouTube iframe never swallows pointer events */}
          {activeDragKind !== null && <div className="absolute inset-0 z-20" />}

          {/* Transient pixel-size readout shown ONLY while actively resizing */}
          {isActivelyResizing && (
            <div className="pointer-events-none absolute bottom-2 right-2 z-30 px-2 py-0.5 rounded-md bg-black/80 border border-white/15 text-[10.5px] font-mono tabular-nums text-[#F4F4F6]">
              {isDocked
                ? `${dockWidth}px wide`
                : compactPip
                ? `${box.w}px wide`
                : `${box.w} × ${box.h}`}
            </div>
          )}
        </div>

        {/* Now-Playing & Quick Transport + One-Tap Timestamp Bar */}
        <div className="px-2 py-1.5 bg-[#F3F4F6] border-b border-black/10 flex items-center justify-between gap-1.5 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="text-[11.5px] font-semibold text-[#141418] truncate">
              {activeVideo.title}
            </div>
            <div className="text-[10.5px] text-[#646472] truncate">
              {!isNarrow && (
                <>
                  <span>{activeVideo.creator}</span>
                  <span aria-hidden="true"> · </span>
                </>
              )}
              <span className="font-mono tabular-nums text-[#3C3C46]">
                {formatTimestamp(currentTimeSec)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handleTogglePlayPause}
              aria-label={isPlaying ? 'Pause video (K)' : 'Play video (K)'}
              title={isPlaying ? 'Pause (K)' : 'Play (K)'}
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
                isPlaying
                  ? 'bg-[#E85D3F]/16 text-[#C84023]'
                  : 'text-[#141418] hover:bg-black/[0.08]'
              }`}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => handleRewindSeconds(5)}
              aria-label="Rewind 5 seconds (J)"
              title="Rewind 5s (J)"
              className="w-7 h-7 rounded-lg text-[#3C3C46] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handlePlaceTimestamp()}
              aria-label="Place timestamp at current time (T)"
              title="Place timestamp at current time (T)"
              className="w-7 h-7 rounded-lg text-[#E85D3F] hover:bg-[#E85D3F]/14 flex items-center justify-center transition"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
            </button>
            {!isNarrow && (
              <>
                <button
                  type="button"
                  onClick={() => handleStepPlaylist(-1)}
                  disabled={videos.length <= 1}
                  aria-label="Previous video"
                  title="Previous video"
                  className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#141418] hover:bg-black/[0.08] disabled:opacity-30 flex items-center justify-center transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepPlaylist(1)}
                  disabled={videos.length <= 1}
                  aria-label="Next video"
                  title="Next video"
                  className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#141418] hover:bg-black/[0.08] disabled:opacity-30 flex items-center justify-center transition"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {activeVideo.kind === 'youtube' && activeVideo.youtubeId && (
                  <a
                    href={`https://youtu.be/${activeVideo.youtubeId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open video on YouTube"
                    title="Open on YouTube"
                    className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </>
            )}
          </div>
        </div>

        {/* Local Video Speed & Loop Controls */}
        {activeVideo.kind === 'local' && (
          <div className="px-2 py-1.5 bg-[#F6F7F9] border-b border-black/10 flex items-center justify-between gap-1.5 shrink-0 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-0.5">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setLocalSpeed(spd)}
                  className={`h-7 px-1.5 rounded-md text-[10.5px] font-mono tabular-nums font-medium transition shrink-0 ${
                    localSpeed === spd
                      ? 'bg-[#E85D3F] text-white'
                      : 'text-[#646472] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setLocalLoop((v) => !v)}
              aria-pressed={localLoop}
              title="Loop video continuously"
              className={`h-7 px-2 rounded-md text-[10.5px] font-medium flex items-center gap-1 transition whitespace-nowrap shrink-0 ${
                localLoop
                  ? 'bg-[#E85D3F]/14 text-[#C84023] border border-[#E85D3F]/50'
                  : 'text-[#646472] hover:text-[#141418] hover:bg-black/[0.06]'
              }`}
            >
              <Repeat className="w-3 h-3" />
              <span>Loop</span>
            </button>
          </div>
        )}

        {/* Lower Playlist / Add / Timestamps Tray */}
        {!compactPip && (
          <>
            <div className="px-2.5 pt-2 pb-1.5 bg-[#F6F7F9] border-b border-black/10 shrink-0">
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E8EAEE] border border-black/8">
                {(
                  [
                    { id: 'library' as TrayTab, label: 'Playlist', icon: ListVideo },
                    { id: 'add' as TrayTab, label: 'Add', icon: Plus },
                    {
                      id: 'bookmarks' as TrayTab,
                      label: `Marks${activeVideo.bookmarks?.length ? ` (${activeVideo.bookmarks.length})` : ''}`,
                      icon: Bookmark,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`min-h-[34px] px-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#E85D3F] text-white shadow-sm'
                          : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.05]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5 bg-white"
              style={{ touchAction: 'pan-y' }}
            >
              {activeTab === 'library' && (
                <>
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
                    {VIDEO_CATEGORY_OPTIONS.map((cat) => {
                      const active = categoryFilter === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCategoryFilter(cat.id)}
                          className={`h-8 px-2.5 rounded-lg text-[11px] font-medium transition whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-black/[0.1] text-[#141418]'
                              : 'text-[#646472] hover:text-[#141418] hover:bg-black/[0.05]'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>

                  {filteredVideos.length === 0 ? (
                    <div className="py-6 text-center space-y-2">
                      <p className="text-xs text-[#646472]">
                        No saved videos in this category yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('add')}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#E85D3F] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add YouTube or Local Video</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {filteredVideos.map((vid) => {
                        const isCurrent = vid.id === activeVideo.id;
                        const thumbUrl =
                          vid.kind === 'youtube' && vid.youtubeId && !brokenThumbs[vid.id]
                            ? `https://i.ytimg.com/vi/${vid.youtubeId}/mqdefault.jpg`
                            : null;

                        return (
                          <div
                            key={vid.id}
                            className={`group rounded-xl border p-1.5 flex items-center gap-2 transition ${
                              isCurrent
                                ? 'bg-[#E85D3F]/12 border-[#E85D3F]/55'
                                : 'bg-[#F6F7F9] hover:bg-black/[0.05] border-black/10'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => selectVideo(vid)}
                              className="flex items-center gap-2 flex-1 min-w-0 text-left"
                            >
                              <div className="w-14 h-9 rounded-lg overflow-hidden bg-[#E5E7EB] border border-black/10 shrink-0 relative flex items-center justify-center">
                                {thumbUrl ? (
                                  <img
                                    src={thumbUrl}
                                    alt={vid.title}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setBrokenThumbs((prev) => ({ ...prev, [vid.id]: true }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Film className="w-4 h-4 text-[#646472]" />
                                )}
                                {isCurrent && (
                                  <span className="absolute inset-0 bg-black/40 flex items-center justify-center">
                                    <Play className="w-3 h-3 text-[#E85D3F] fill-[#E85D3F]" />
                                  </span>
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-[#141418] truncate">
                                  {vid.title}
                                </div>
                                <div className="text-[10.5px] text-[#646472] truncate">
                                  {vid.creator}
                                </div>
                              </div>
                            </button>

                            {videos.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteVideo(vid.id)}
                                aria-label={`Remove ${vid.title}`}
                                title="Remove from list"
                                className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#DC2626] hover:bg-black/[0.06] flex items-center justify-center shrink-0 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {activeTab === 'add' && (
                <div className="space-y-3">
                  <form onSubmit={handleAddYouTubeUrl} className="space-y-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="yt-inspiration-url"
                        className="text-xs font-semibold text-[#141418] flex items-center gap-1.5"
                      >
                        <Link2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Paste YouTube Link</span>
                      </label>
                      <input
                        id="yt-inspiration-url"
                        type="text"
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                        placeholder="https://youtu.be/... or YouTube Shorts"
                        className="w-full h-10 px-3 rounded-xl bg-white border border-black/12 text-xs text-[#141418] placeholder:text-[#787886] focus:outline-none focus:border-[#E85D3F]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={titleInput}
                        onChange={(e) => setTitleInput(e.target.value)}
                        placeholder="Optional title"
                        aria-label="Optional custom video title"
                        className="h-9 px-2.5 rounded-xl bg-white border border-black/12 text-xs text-[#141418] placeholder:text-[#787886] focus:outline-none focus:border-[#E85D3F]"
                      />

                      <select
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value as StoredVideoCategory)}
                        aria-label="Video category"
                        className="h-9 px-2 rounded-xl bg-white border border-black/12 text-xs text-[#141418] focus:outline-none focus:border-[#E85D3F]"
                      >
                        <option value="sketching">Sketching</option>
                        <option value="painting">Painting</option>
                        <option value="anime">Anime</option>
                      </select>
                    </div>

                    {urlError && <p className="text-[11px] text-[#DC2626]">{urlError}</p>}

                    <button
                      type="submit"
                      disabled={addingUrl}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{addingUrl ? 'Loading video...' : 'Add & Watch Now'}</span>
                    </button>
                  </form>

                  <div className="flex items-center gap-2 text-[11px] text-[#646472]">
                    <span className="flex-1 h-px bg-black/10" />
                    <span>or</span>
                    <span className="flex-1 h-px bg-black/10" />
                  </div>

                  <button
                    type="button"
                    onClick={() => localFileInputRef.current?.click()}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-[#141418] text-left flex items-center gap-2.5 transition"
                  >
                    <Upload className="w-4 h-4 text-[#E85D3F] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">Open Video from Device</div>
                      <div className="text-[10.5px] text-[#646472]">
                        MP4, MOV, WebM with speed &amp; loop
                      </div>
                    </div>
                  </button>
                </div>
              )}

              {activeTab === 'bookmarks' && (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => handlePlaceTimestamp()}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center justify-center gap-2 transition whitespace-nowrap"
                  >
                    <BookmarkPlus className="w-4 h-4 shrink-0" />
                    <span>
                      Stamp Current ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatTimestamp(currentTimeSec)}
                      </span>
                    </span>
                  </button>

                  <form onSubmit={handleAddBookmark} className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={bookmarkTimeInput}
                        onChange={(e) => setBookmarkTimeInput(e.target.value)}
                        placeholder={formatTimestamp(currentTimeSec)}
                        aria-label="Timestamp (minutes:seconds)"
                        className="w-16 h-9 px-2 rounded-xl bg-white border border-black/12 text-xs font-mono tabular-nums text-[#141418] placeholder:text-[#787886] focus:outline-none focus:border-[#E85D3F]"
                      />
                      <input
                        type="text"
                        value={bookmarkLabelInput}
                        onChange={(e) => setBookmarkLabelInput(e.target.value)}
                        placeholder="Note (e.g. Shading)"
                        aria-label="Bookmark label"
                        className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-white border border-black/12 text-xs text-[#141418] placeholder:text-[#787886] focus:outline-none focus:border-[#E85D3F]"
                      />
                      <button
                        type="submit"
                        aria-label="Add custom timestamp bookmark"
                        className="h-9 px-2.5 rounded-xl bg-black/[0.07] hover:bg-black/[0.12] text-xs font-semibold text-[#141418] whitespace-nowrap shrink-0 transition"
                      >
                        Add
                      </button>
                    </div>
                    {bookmarkError && <p className="text-[11px] text-[#DC2626]">{bookmarkError}</p>}
                  </form>

                  <p className="text-[11px] text-[#646472] leading-snug">
                    Top bar remote or K (Play/Pause), J (-5s), T (Stamp) work without touching this
                    window.
                  </p>

                  {!activeVideo.bookmarks || activeVideo.bookmarks.length === 0 ? (
                    <div className="py-3 text-center text-xs text-[#646472]">
                      No timestamps placed on this video yet.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {activeVideo.bookmarks.map((bm) => {
                        const isEditing = editingBookmarkId === bm.id;
                        return (
                          <div
                            key={bm.id}
                            className="rounded-xl bg-[#F6F7F9] border border-black/10 px-2 py-1.5 flex items-center justify-between gap-1.5"
                          >
                            {isEditing ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleSaveEditedBookmark(bm.id);
                                }}
                                className="flex items-center gap-1.5 flex-1 min-w-0"
                              >
                                <span className="text-[11px] font-mono tabular-nums font-semibold text-[#C84023] shrink-0">
                                  {formatTimestamp(bm.timeSec)}
                                </span>
                                <input
                                  type="text"
                                  value={editingBookmarkLabel}
                                  onChange={(e) => setEditingBookmarkLabel(e.target.value)}
                                  autoFocus
                                  className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-white border border-[#E85D3F]/60 text-xs text-[#141418] focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  aria-label="Save timestamp label"
                                  className="w-7 h-7 rounded-lg bg-[#E85D3F] text-white flex items-center justify-center shrink-0"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleJumpToTimestamp(bm.timeSec)}
                                  className="flex items-center gap-2 flex-1 min-w-0 text-left hover:text-[#141418] transition"
                                >
                                  <span className="text-[11px] font-mono tabular-nums font-semibold text-[#C84023] shrink-0">
                                    {formatTimestamp(bm.timeSec)}
                                  </span>
                                  <span className="text-xs text-[#141418] truncate">{bm.label}</span>
                                </button>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingBookmarkId(bm.id);
                                      setEditingBookmarkLabel(bm.label);
                                    }}
                                    aria-label={`Rename timestamp ${bm.label}`}
                                    title="Rename timestamp"
                                    className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] flex items-center justify-center transition"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBookmark(bm.id)}
                                    aria-label={`Delete timestamp ${bm.label}`}
                                    title="Delete timestamp"
                                    className="w-7 h-7 rounded-lg text-[#646472] hover:text-[#DC2626] hover:bg-black/[0.06] flex items-center justify-center transition"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {/* DOCKED MODE: Full-Height Canvas-Facing Edge Resize Sash */}
        {isDocked && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize docked video side panel"
            title="Drag to resize side panel"
            onPointerDown={(e) => startDrag('dock-resize', e)}
            className={`group absolute top-0 bottom-0 w-4 z-30 flex items-center justify-center cursor-ew-resize touch-none ${
              dockMode === 'dock-left' ? '-right-2' : '-left-2'
            }`}
          >
            <span
              className={`w-1 h-14 rounded-full transition-colors ${
                activeDragKind === 'dock-resize'
                  ? 'bg-[#E85D3F]'
                  : 'bg-black/20 group-hover:bg-[#E85D3F]'
              }`}
            />
          </div>
        )}

        {/* FLOATING MODE: Multi-Edge & Corner Resize Handles (disabled when positionLocked) */}
        {!isDocked && !positionLocked && (
          <>
            {/* Left edge resize strip */}
            <div
              aria-label="Resize video window from left edge"
              title="Drag to resize width"
              onPointerDown={(e) => startDrag('resize-w', e)}
              className="absolute top-10 bottom-7 left-0 w-2.5 z-20 cursor-ew-resize touch-none"
            />
            {/* Right edge resize strip */}
            <div
              aria-label="Resize video window from right edge"
              title="Drag to resize width"
              onPointerDown={(e) => startDrag('resize-e', e)}
              className="absolute top-10 bottom-7 right-0 w-2.5 z-20 cursor-ew-resize touch-none"
            />
            {/* Bottom edge resize strip */}
            <div
              aria-label="Resize video window from bottom edge"
              title="Drag to resize"
              onPointerDown={(e) => startDrag('resize-s', e)}
              className="absolute bottom-0 left-7 right-7 h-2.5 z-20 cursor-ns-resize touch-none"
            />
            {/* Bottom-Left corner grip (ideal when positioned on the right side of the canvas) */}
            <div
              aria-label="Resize video window from bottom-left corner"
              title="Drag to resize"
              onPointerDown={(e) => startDrag('resize-sw', e)}
              className="group absolute bottom-0 left-0 w-7 h-7 z-30 flex items-end justify-start p-1.5 cursor-nesw-resize touch-none"
            >
              <span className="w-2.5 h-2.5 border-l-2 border-b-2 border-black/30 group-hover:border-[#E85D3F] rounded-bl-sm transition-colors" />
            </div>
            {/* Bottom-Right corner grip */}
            <div
              aria-label="Resize video window from bottom-right corner"
              title="Drag to resize"
              onPointerDown={(e) => startDrag('resize-se', e)}
              className="group absolute bottom-0 right-0 w-7 h-7 z-30 flex items-end justify-end p-1.5 cursor-nwse-resize touch-none"
            >
              <span className="w-2.5 h-2.5 border-r-2 border-b-2 border-black/30 group-hover:border-[#E85D3F] rounded-br-sm transition-colors" />
            </div>
          </>
        )}
      </div>
    </>
  );
});

VideoInspirationWindow.displayName = 'VideoInspirationWindow';
