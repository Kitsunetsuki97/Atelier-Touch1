import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ClipboardPaste,
  Clock,
  Contrast,
  ExternalLink,
  FlipHorizontal2,
  Layers,
  Link2,
  Loader2,
  PictureInPicture2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  OnlinePoseItem,
  PoseModelSettings,
  ReferenceMode,
  ReferenceTracePlacement,
} from '../types/studio';
import {
  getExternalArchiveLinks,
  loadClipboardImageAsDataUrl,
  loadExternalImageUrlAsDataUrl,
  loadPoseImageAsDataUrl,
  POSE_ATTIRE_OPTIONS,
  POSE_GENDER_OPTIONS,
  POSE_SOURCE_OPTIONS,
  POSE_SUBJECT_OPTIONS,
  POSE_TIMER_OPTIONS,
  searchOnlinePoses,
} from '../utils/poseLibrary';

interface OnlinePoseBrowserModalProps {
  open: boolean;
  onClose: () => void;
  settings: PoseModelSettings;
  onUpdateSettings: (partial: Partial<PoseModelSettings>) => void;
  onApplyPose: (payload: {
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
  }) => void;
  onNotify: (msg: string) => void;
}

export const OnlinePoseBrowserModal: React.FC<OnlinePoseBrowserModalProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
  onApplyPose,
  onNotify,
}) => {
  const [items, setItems] = useState<OnlinePoseItem[]>([]);
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [applyingMode, setApplyingMode] = useState<ReferenceMode | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);
  const [urlInput, setUrlInput] = useState<string>('');
  const [urlExpanded, setUrlExpanded] = useState<boolean>(false);
  const [searchDraft, setSearchDraft] = useState<string>(settings.query);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSearchDraft(settings.query);
  }, [settings.query]);

  const fetchPoses = useCallback(
    async (nextPage: number, currentSettings: PoseModelSettings) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setErrorMsg(null);
      try {
        const list = await searchOnlinePoses(currentSettings, nextPage, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setItems(list);
        setBrokenIds(new Set());
        if (list.length > 0) {
          setSelectedId((prev) =>
            prev && list.some((i) => i.id === prev) ? prev : list[0].id
          );
        } else {
          setSelectedId(null);
        }
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Could not reach online pose archives'
        );
      } finally {
        if (!ctrl.signal.aborted) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    fetchPoses(page, settings);
    return () => {
      abortRef.current?.abort();
    };
  }, [
    open,
    page,
    settings.source,
    settings.gender,
    settings.attire,
    settings.subject,
    settings.query,
    fetchPoses,
  ]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? items[0] ?? null,
    [items, selectedId]
  );

  const selectedIndex = useMemo(
    () => (selectedItem ? items.findIndex((i) => i.id === selectedItem.id) : -1),
    [items, selectedItem]
  );

  const externalLinks = useMemo(() => getExternalArchiveLinks(settings), [settings]);

  const handleApplySelected = async (mode: ReferenceMode) => {
    if (!selectedItem || applyingMode) return;
    setApplyingMode(mode);
    try {
      const loaded = await loadPoseImageAsDataUrl(
        selectedItem.imageUrl,
        selectedItem.thumbUrl
      );
      onApplyPose({
        dataUrl: loaded.dataUrl,
        name: selectedItem.title,
        width: loaded.width,
        height: loaded.height,
        mode,
        placement: settings.tracePlacement,
        grayscale: settings.grayscale,
        flipX: settings.flipX,
        poseQueue: items,
        selectedIndex: Math.max(0, selectedIndex),
        startTimerSeconds: settings.timerSeconds,
      });
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not load selected pose image'
      );
    } finally {
      setApplyingMode(null);
    }
  };

  const handleImportExternalUrl = async (mode: ReferenceMode) => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      onNotify('Paste an HTTPS pose image URL first');
      return;
    }
    setApplyingMode(mode);
    try {
      const loaded = await loadExternalImageUrlAsDataUrl(trimmed);
      onApplyPose({
        dataUrl: loaded.dataUrl,
        name: 'Online Pose Import',
        width: loaded.width,
        height: loaded.height,
        mode,
        placement: settings.tracePlacement,
        grayscale: settings.grayscale,
        flipX: settings.flipX,
      });
      setUrlInput('');
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Could not import URL — try copying the image directly and pasting'
      );
    } finally {
      setApplyingMode(null);
    }
  };

  const handlePasteFromClipboard = async (mode: ReferenceMode) => {
    try {
      if (navigator.clipboard?.read) {
        const clipboardItems = await navigator.clipboard.read();
        for (const clipItem of clipboardItems) {
          const imgType = clipItem.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await clipItem.getType(imgType);
            setApplyingMode(mode);
            const loaded = await loadClipboardImageAsDataUrl(blob);
            onApplyPose({
              dataUrl: loaded.dataUrl,
              name: 'Clipboard Pose',
              width: loaded.width,
              height: loaded.height,
              mode,
              placement: settings.tracePlacement,
              grayscale: settings.grayscale,
              flipX: settings.flipX,
            });
            setApplyingMode(null);
            onClose();
            return;
          }
        }
      }
      if (navigator.clipboard?.readText) {
        const text = (await navigator.clipboard.readText()).trim();
        if (text.startsWith('https://')) {
          setUrlExpanded(true);
          setUrlInput(text);
          onNotify('Image URL pasted — choose Trace or Reference');
          return;
        }
      }
      onNotify('Copy a pose image from Line of Action or AdorkaStock first, then tap Paste');
    } catch {
      onNotify('Use Ctrl/Cmd+V anywhere in this window to paste a copied pose image');
    } finally {
      setApplyingMode(null);
    }
  };

  const handleWindowPaste = async (e: React.ClipboardEvent) => {
    const file = Array.from(e.clipboardData.files || []).find((f) =>
      f.type.startsWith('image/')
    );
    if (file) {
      e.preventDefault();
      setApplyingMode('compare');
      try {
        const loaded = await loadClipboardImageAsDataUrl(file);
        onApplyPose({
          dataUrl: loaded.dataUrl,
          name: 'Pasted Pose',
          width: loaded.width,
          height: loaded.height,
          mode: 'compare',
          placement: settings.tracePlacement,
          grayscale: settings.grayscale,
          flipX: settings.flipX,
        });
        onClose();
      } catch {
        onNotify('Unable to read pasted image');
      } finally {
        setApplyingMode(null);
      }
    }
  };

  const handleShuffle = () => {
    const next = page >= 5 ? 1 : page + 1;
    setPage(next);
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 pt-[env(safe-area-inset-top,0px)] md:p-4 bg-black/25 backdrop-blur-xs"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        onPaste={handleWindowPaste}
        onPointerDown={(e) => e.stopPropagation()}
        className="w-full max-w-[980px] h-[min(88dvh,calc(100dvh-env(safe-area-inset-top,0px)-8px))] md:h-[min(82dvh,720px)] [@media(max-height:500px)]:h-[calc(100dvh-env(safe-area-inset-top,0px)-8px)] rounded-t-3xl md:rounded-3xl bg-white/98 backdrop-blur-2xl border border-black/12 shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom,0px)] md:pb-0"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#E85D3F]/12 text-[#C84023] flex items-center justify-center shrink-0">
              <UserRound className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm md:text-base font-semibold tracking-tight text-[#141418] truncate">
                Online Pose Library
              </h2>
              <p className="text-[11.5px] text-[#646472] truncate">
                Browse live figure models, adjust study settings, and send to Trace or Reference
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className={`md:hidden min-h-[40px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                mobileFiltersOpen
                  ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                  : 'bg-[#F6F7F9] border-black/10 text-[#141418]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Model Settings</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close online pose library"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition shrink-0"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Model Settings Sidebar */}
          <aside
            className={`${
              mobileFiltersOpen ? 'flex' : 'hidden'
            } md:flex flex-col w-full md:w-[292px] shrink-0 border-b md:border-b-0 md:border-r border-black/10 bg-[#F8F9FB] overflow-y-auto p-3.5 space-y-4 max-h-[46dvh] md:max-h-none`}
          >
            {/* Pose Archive Source */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#646472]">
                Pose Source
              </div>
              <div className="grid grid-cols-1 gap-1">
                {POSE_SOURCE_OPTIONS.map((opt) => {
                  const active = settings.source === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPage(1);
                        onUpdateSettings({ source: opt.id });
                      }}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-[#E85D3F]/12 border-[#E85D3F]/65 text-[#141418]'
                          : 'bg-white border-black/8 text-[#52525E] hover:text-[#141418] hover:border-black/20'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{opt.label}</div>
                        <div className="text-[10.5px] text-[#646472] truncate">{opt.hint}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Model Gender / Presentation */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#646472]">
                Model
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {POSE_GENDER_OPTIONS.map((opt) => {
                  const active = settings.gender === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPage(1);
                        onUpdateSettings({ gender: opt.id });
                      }}
                      className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-medium whitespace-nowrap transition ${
                        active
                          ? 'bg-[#E85D3F] border-[#E85D3F] text-white shadow-xs'
                          : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Attire / Surface */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#646472]">
                Attire &amp; Surface
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {POSE_ATTIRE_OPTIONS.map((opt) => {
                  const active = settings.attire === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPage(1);
                        onUpdateSettings({ attire: opt.id });
                      }}
                      className={`min-h-[38px] px-2.5 rounded-xl border text-[11.5px] font-medium whitespace-nowrap truncate transition ${
                        active
                          ? 'bg-[#141418] border-[#141418] text-white'
                          : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Subject / Pose Focus */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#646472]">
                Pose Category
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {POSE_SUBJECT_OPTIONS.map((opt) => {
                  const active = settings.subject === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPage(1);
                        onUpdateSettings({ subject: opt.id });
                      }}
                      className={`min-h-[38px] px-2.5 rounded-xl border text-[11.5px] font-medium whitespace-nowrap truncate transition ${
                        active
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                          : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Study & Trace Preferences */}
            <div className="space-y-2 pt-2 border-t border-black/10">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#646472]">
                Study &amp; Trace Options
              </div>

              {/* Practice Timer */}
              <div>
                <div className="flex items-center justify-between text-[11px] text-[#52525E] mb-1">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#E85D3F]" />
                    Gesture Timer
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {POSE_TIMER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ timerSeconds: opt.id })}
                      className={`min-h-[34px] rounded-lg border text-[11px] font-medium whitespace-nowrap transition ${
                        settings.timerSeconds === opt.id
                          ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                          : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      {opt.id === 0 ? 'Off' : opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Trace Placement Info */}
              <div className="px-2.5 py-2 rounded-xl bg-white border border-black/10 text-[11px] leading-snug text-[#52525E]">
                <span className="font-semibold text-[#141418]">Use as Trace</span> inserts the pose
                as a layer underneath your active layer so you can undo it directly.
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ grayscale: !settings.grayscale })}
                  className={`min-h-[36px] px-2 rounded-xl border text-[11.5px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition ${
                    settings.grayscale
                      ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                      : 'bg-white border-black/10 text-[#52525E]'
                  }`}
                >
                  <Contrast className="w-3.5 h-3.5" />
                  <span>B&amp;W Value</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ flipX: !settings.flipX })}
                  className={`min-h-[36px] px-2 rounded-xl border text-[11.5px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition ${
                    settings.flipX
                      ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                      : 'bg-white border-black/10 text-[#52525E]'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                  <span>Mirror Pose</span>
                </button>
              </div>
            </div>

            {/* Line of Action & AdorkaStock Companion */}
            <div className="space-y-2 pt-2 border-t border-black/10">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#646472]">
                Line of Action &amp; AdorkaStock
              </div>
              <p className="text-[11px] leading-snug text-[#646472]">
                Open a session on these sites, copy any pose image, and paste it straight here.
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                <a
                  href={externalLinks.lineOfActionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 rounded-xl bg-white hover:bg-black/[0.04] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-between gap-2 transition"
                >
                  <span className="truncate">{externalLinks.lineOfActionLabel}</span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#646472] shrink-0" />
                </a>
                <a
                  href={externalLinks.adorkaStockUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 rounded-xl bg-white hover:bg-black/[0.04] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-between gap-2 transition"
                >
                  <span className="truncate">{externalLinks.adorkaStockLabel}</span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#646472] shrink-0" />
                </a>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handlePasteFromClipboard('compare')}
                  className="min-h-[38px] px-2.5 rounded-xl bg-white hover:bg-black/[0.04] border border-black/10 text-[11.5px] font-medium text-[#141418] flex items-center justify-center gap-1.5 whitespace-nowrap transition"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Paste Pose</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUrlExpanded((v) => !v)}
                  className={`min-h-[38px] px-2.5 rounded-xl border text-[11.5px] font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition ${
                    urlExpanded
                      ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                      : 'bg-white hover:bg-black/[0.04] border-black/10 text-[#141418]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Image URL</span>
                </button>
              </div>

              {urlExpanded && (
                <div className="p-2.5 rounded-2xl bg-white border border-black/10 space-y-2">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://... pose image link"
                    className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#F6F7F9] border border-black/10 text-xs text-[#141418] placeholder:text-[#8E8E9E] focus:outline-none focus:border-[#E85D3F]"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(applyingMode)}
                      onClick={() => handleImportExternalUrl('trace')}
                      className="min-h-[34px] px-2 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-[11px] font-semibold whitespace-nowrap transition disabled:opacity-60"
                    >
                      Trace URL
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(applyingMode)}
                      onClick={() => handleImportExternalUrl('compare')}
                      className="min-h-[34px] px-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-[#141418] text-[11px] font-semibold whitespace-nowrap transition disabled:opacity-60"
                    >
                      Ref URL
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* Main Pose Gallery */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-white">
            {/* Search & Refresh Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                onUpdateSettings({ query: searchDraft.trim() });
              }}
              className="flex items-center gap-2 px-4 py-2.5 border-b border-black/8 shrink-0"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#8E8E9E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  placeholder="Search poses (e.g. sword, dance, hands)"
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#F6F7F9] border border-black/10 text-xs sm:text-sm text-[#141418] placeholder:text-[#8E8E9E] focus:outline-none focus:border-[#E85D3F]"
                />
              </div>
              <button
                type="submit"
                className="min-h-[40px] px-3.5 rounded-xl bg-[#141418] hover:bg-[#2a2a32] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition"
              >
                Search
              </button>
              <button
                type="button"
                onClick={handleShuffle}
                aria-label="Load next pose set"
                className="min-h-[40px] px-3 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-xs font-medium text-[#141418] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Next Set</span>
              </button>
            </form>

            {/* Grid Content */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4">
              {loading && items.length === 0 ? (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-2.5 text-[#646472]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#E85D3F]" />
                  <div className="text-xs font-medium">Loading online pose models...</div>
                </div>
              ) : errorMsg && items.length === 0 ? (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-3 text-center px-4">
                  <div className="text-sm font-semibold text-[#141418]">
                    Unable to fetch online poses right now
                  </div>
                  <p className="text-xs text-[#646472] max-w-sm">{errorMsg}</p>
                  <button
                    type="button"
                    onClick={() => fetchPoses(page, settings)}
                    className="min-h-[40px] px-4 rounded-xl bg-[#E85D3F] text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Try Again
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-2.5 text-center px-4">
                  <Sparkles className="w-6 h-6 text-[#E85D3F]" />
                  <div className="text-sm font-semibold text-[#141418]">
                    No poses matched these model settings
                  </div>
                  <p className="text-xs text-[#646472] max-w-sm">
                    Try switching Pose Source to All Archives or clearing the search keyword.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {items.map((item) => {
                    const isSelected = selectedItem?.id === item.id;
                    const isBroken = brokenIds.has(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`group text-left rounded-2xl border overflow-hidden flex flex-col bg-[#F6F7F9] transition ${
                          isSelected
                            ? 'border-[#E85D3F] ring-2 ring-[#E85D3F]/30 shadow-md'
                            : 'border-black/10 hover:border-black/25'
                        }`}
                      >
                        <div className="relative aspect-[3/4] w-full bg-[#ECEEF2] overflow-hidden flex items-center justify-center">
                          {isBroken ? (
                            <div className="p-3 text-center text-[11px] text-[#646472]">
                              Preview unavailable
                            </div>
                          ) : (
                            <img
                              src={item.thumbUrl}
                              alt={item.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenIds((prev) => {
                                  const next = new Set(prev);
                                  next.add(item.id);
                                  return next;
                                })
                              }
                              className={`w-full h-full object-cover transition duration-200 group-hover:scale-[1.03] ${
                                settings.grayscale ? 'grayscale' : ''
                              } ${settings.flipX ? '-scale-x-100' : ''}`}
                            />
                          )}
                        </div>
                        <div className="p-2.5 bg-white border-t border-black/6 space-y-0.5">
                          <div className="text-xs font-medium text-[#141418] truncate">
                            {item.title}
                          </div>
                          <div className="text-[10.5px] text-[#646472] truncate">
                            {item.sourceLabel} · {item.license}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Selected Action Bar */}
            <div className="border-t border-black/10 bg-[#F8F9FB] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              {selectedItem ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={selectedItem.thumbUrl}
                    alt={selectedItem.title}
                    referrerPolicy="no-referrer"
                    className={`w-11 h-11 rounded-xl object-cover border border-black/12 shrink-0 bg-[#ECEEF2] ${
                      settings.grayscale ? 'grayscale' : ''
                    } ${settings.flipX ? '-scale-x-100' : ''}`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#141418] truncate">
                      {selectedItem.title}
                    </div>
                    <div className="text-[11px] text-[#646472] truncate">
                      {selectedItem.sourceLabel} · {selectedItem.credit}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#646472]">
                  Select a pose above to place on canvas or open in reference view
                </div>
              )}

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!selectedItem || Boolean(applyingMode)}
                  onClick={() => handleApplySelected('compare')}
                  className="flex-1 sm:flex-initial min-h-[44px] px-4 rounded-2xl bg-white hover:bg-black/[0.05] border border-black/12 text-[#141418] text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition disabled:opacity-50"
                >
                  {applyingMode === 'compare' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#E85D3F]" />
                  ) : (
                    <PictureInPicture2 className="w-4 h-4 text-[#E85D3F]" />
                  )}
                  <span>Use as Reference</span>
                </button>
                <button
                  type="button"
                  disabled={!selectedItem || Boolean(applyingMode)}
                  onClick={() => handleApplySelected('trace')}
                  className="flex-1 sm:flex-initial min-h-[44px] px-4 rounded-2xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 shadow-sm transition disabled:opacity-50"
                >
                  {applyingMode === 'trace' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Layers className="w-4 h-4" />
                  )}
                  <span>Use as Trace Layer</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
