import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AnimatedPopoverBackdrop, getPanelMotionProps } from "./PanelMotion";
import { PhoneSheetHandle, usePhoneSheet } from "./PhoneSheetHandle";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Brush,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  FolderInput,
  Globe,
  Lasso,
  Layers,
  Library,
  Loader2,
  PenTool,
  Plus,
  RotateCcw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  DEFAULT_BRUSH_LIBRARY_ID,
  DEFAULT_TOOL_SETTINGS,
  createDefaultBrushLibraries,
  createDefaultBrushLibrary,
  isBuiltInBrushModified,
  loadFavoriteBrushes,
  loadRecentBrushes,
  parseImportedBrushPayload,
  saveFavoriteBrushes,
  saveRecentBrushes,
} from "../utils/storage";
import {
  BLEND_TOOL_PRESETS,
  BRUSH_STAMP_PRESETS,
  BRUSH_TOOLS,
  BlendToolMode,
  BrushLibraryCollection,
  BrushSetCollection,
  BrushStampStyle,
  BrushToolType,
  CustomBrushPreset,
  ERASER_STYLE_PRESETS,
  EraserStyle,
  TOOL_DESCRIPTIONS,
  ToolSettings,
  ToolType,
  isColorMixingBrush,
} from "../types/studio";
import { deleteUserBrush, saveUserBrushes } from "../utils/userBrushStore";
import { preloadCustomBrushTip } from "../utils/brushEngine";
import {
  SketchesPatternId,
  renderSketchesPatternTile,
} from "../utils/geometricPatterns";
import {
  ARTIST_MODE_PROFILES,
  ArtistMode,
  ArtistModeProfile,
} from "../utils/artistModes";
import {
  FamilyToolGlyph,
  TOOL_FAMILY_LABELS,
  TipGlyphKind,
  TipShapeGlyph,
  ToolFamilyId,
  getSignatureBrushForFamily,
  inferTipGlyph,
  resolveFamilyForTool,
} from "./AccordionToolGlyphs";
import { BrushFamilyAssignPopup } from "./BrushFamilyAssignPopup";
import {
  ASSIGNABLE_TOOL_FAMILIES,
  TAYASUI_TOOL_FAMILIES,
  getBrushFamilyOverride,
  loadAutoAssignNewBrushes,
  loadBrushFamilyOverrides,
  saveAutoAssignNewBrushes,
  saveBrushFamilyOverride,
  saveBrushFamilyOverrides,
} from "../utils/brushFamilyAssignments";
import {
  SKETCHES_STROKE_FAMILIES,
  TayasuiStrokePreset,
  materializeTayasuiStrokeSettings,
} from "../utils/brushes";
import { assignCleanImportedBrushNames } from "../utils/brushFormatUtils";
import {
  CompactCategoryId,
  ResolvedBrushEntry,
  ToolboxPaneId,
  UTILITY_TOOLS,
  UtilityToolType,
  classifyBrushCategory,
  isBuiltInBrushId,
  slugifyFilename,
  triggerJsonDownload,
} from "./brushLibrary/brushLibraryHelpers";
import { UtilitySilhouetteIcon } from "./brushLibrary/ToolSilhouettes";
import {
  BlendModeBadge,
  EraserStrokeSample,
  EraserStyleBadge,
  FootprintStampBadge,
  HorizontalStrokeSample,
  UtilityStrokeSample,
  patternSwatchUrlCache,
} from "./brushLibrary/BrushPreviewSamples";

export {
  BRUSH_CATEGORY_SECTIONS,
  BRUSH_ICONS,
  ToolSilhouetteIcon,
  UtilitySilhouetteIcon,
} from "./brushLibrary/ToolSilhouettes";

interface BrushLibraryPopoverProps {
  open: boolean;
  onClose: () => void;
  activeTool: ToolType;
  activeBrush: BrushToolType;
  activeCustomBrushId: string | null;
  activeSlotIndex: number;
  isBrushActive: boolean;
  selectionActive: boolean;
  hasSelection: boolean;
  toolSettings: Record<ToolType, ToolSettings>;
  color: string;
  libraries: BrushLibraryCollection[];
  activeLibraryId: string;
  onChangeLibraries: (next: BrushLibraryCollection[]) => void;
  onChangeActiveLibraryId: (id: string) => void;
  onSelectBrush: (
    brush: BrushToolType,
    stampStyle?: BrushStampStyle,
    presetSettings?: ToolSettings,
    variantKey?: string
  ) => void;
  onSelectCustomBrush: (preset: CustomBrushPreset) => void;
  onResetBuiltInBrush: (brush: BrushToolType) => void;
  onSelectUtilityTool: (
    tool: UtilityToolType,
    options?: { blendModeType?: BlendToolMode; eraserStyle?: EraserStyle }
  ) => void;
  onSelectSelectionTool: () => void;
  onOpenAdvanced: (tool: ToolType, customBrush?: CustomBrushPreset | null) => void;
  onOpenBrushStudio?: (brush: BrushToolType, customBrush?: CustomBrushPreset | null) => void;
  onCreateNewBrushInStudio?: () => void;
  onOpenPhotoTipCreator?: () => void;
  onOpenOnlineBrushes?: () => void;
  onOpenCc0Brushes?: () => void;
  detectedBrushCount?: number;
  onShowToast?: (message: string) => void;
  artistMode?: ArtistMode;
  modeProfile?: ArtistModeProfile;
  swappingSlotKind?: 'brush' | 'custom' | 'blend' | 'eraser';
  swappingSlotLabel?: string;
}

export const BrushLibraryPopover: React.FC<BrushLibraryPopoverProps> = ({
  open,
  onClose,
  activeTool,
  activeBrush,
  activeCustomBrushId,
  activeSlotIndex,
  isBrushActive,
  selectionActive,
  hasSelection,
  toolSettings,
  color,
  libraries,
  activeLibraryId,
  onChangeLibraries,
  onChangeActiveLibraryId,
  onSelectBrush,
  onSelectCustomBrush,
  onResetBuiltInBrush,
  onSelectUtilityTool,
  onSelectSelectionTool,
  onOpenAdvanced,
  onOpenBrushStudio,
  onCreateNewBrushInStudio,
  onOpenPhotoTipCreator,
  onOpenOnlineBrushes,
  onOpenCc0Brushes,
  detectedBrushCount = 0,
  onShowToast,
  artistMode = 'pro',
  modeProfile,
  swappingSlotKind,
  swappingSlotLabel,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const phoneSheet = usePhoneSheet(open, onClose);
  const profile = modeProfile ?? ARTIST_MODE_PROFILES[artistMode];
  const activeLibrary: BrushLibraryCollection =
    libraries.find((l) => l.id === activeLibraryId) ?? libraries[0] ?? createDefaultBrushLibrary();

  const [activePane, setActivePane] = useState<ToolboxPaneId>(
    () => activeLibrary.sets[0]?.id ?? 'recent'
  );
  const [compactTab, setCompactTab] = useState<CompactCategoryId>('sketch');
  const [expandedFamily, setExpandedFamily] = useState<ToolFamilyId | null>(null);
  const [lastPickedByFamily, setLastPickedByFamily] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem('atelier_last_picked_family_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [familyOverrides, setFamilyOverrides] = useState<Record<string, ToolFamilyId>>(() =>
    loadBrushFamilyOverrides()
  );
  const [autoAssign, setAutoAssign] = useState<boolean>(() => loadAutoAssignNewBrushes());
  const [assignTarget, setAssignTarget] = useState<{
    id: string;
    name: string;
    baseTool: ToolType;
    currentFamily: ToolFamilyId;
  } | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [collectionTab, setCollectionTab] = useState<'downloaded' | 'normal' | 'other'>('normal');
  const [importingFileLabel, setImportingFileLabel] = useState<string | null>(null);
  const [manageSetsOpen, setManageSetsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [blendOnlyFilter, setBlendOnlyFilter] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => loadFavoriteBrushes());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentBrushes().slice(0, 8));
  const [expandedBrush, setExpandedBrush] = useState<string | null>(null);

  const [libraryMenuOpen, setLibraryMenuOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [activeSetMenuId, setActiveSetMenuId] = useState<string | null>(null);
  const [activeBrushMenuId, setActiveBrushMenuId] = useState<string | null>(null);
  const [moveBrushTargetId, setMoveBrushTargetId] = useState<string | null>(null);
  const [swipedBrushId, setSwipedBrushId] = useState<string | null>(null);
  const [highlightedBrushId, setHighlightedBrushId] = useState<string | null>(null);
  const [sheetCompact, setSheetCompact] = useState(false);

  const [inlinePrompt, setInlinePrompt] = useState<
    | null
    | { mode: 'new-library'; value: string }
    | { mode: 'rename-library'; libraryId: string; value: string }
    | { mode: 'new-set'; value: string }
    | { mode: 'rename-set'; setId: string; value: string }
    | { mode: 'rename-brush'; brushId: string; value: string }
    | { mode: 'new-brush'; name: string; baseTool: BrushToolType }
  >(null);

  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
  );
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollFamilyRef = useRef<ToolFamilyId | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; id: string } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const accordionPressTimerRef = useRef<number | null>(null);
  const accordionPressTriggeredRef = useRef(false);
  const accordionPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const handleDragStartYRef = useRef<number | null>(null);
  const handleDidDragRef = useRef(false);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchTriggeredRef = useRef(false);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const sync = () => setIsDarkTheme(document.documentElement.dataset.theme === 'dark');
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, [open]);

  const scrollFamilyHeadingToTop = (familyId: ToolFamilyId) => {
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const pane = rightPaneRef.current;
      if (!pane) return;
      const section = pane.querySelector<HTMLElement>(`[data-family-section="${familyId}"]`);
      if (!section) return;
      pane.scrollTop = Math.max(0, section.offsetTop);
    });
  };

  const clearAccordionPressTimer = () => {
    if (accordionPressTimerRef.current !== null) {
      window.clearTimeout(accordionPressTimerRef.current);
      accordionPressTimerRef.current = null;
    }
    accordionPressStartRef.current = null;
  };

  const notify = (msg: string) => {
    if (onShowToast) onShowToast(msg);
  };

  // Resolve a brush ID (built-in or custom in active library), filtered by active profile (respects Clean Mode)
  const resolveBrush = (id: string): ResolvedBrushEntry | null => {
    if (isBuiltInBrushId(id)) {
      if (!profile.allowedBrushes.includes(id)) return null;
      const settings = toolSettings[id] ?? DEFAULT_TOOL_SETTINGS[id];
      return {
        id,
        isCustom: false,
        baseTool: id,
        label: TOOL_DESCRIPTIONS[id].label,
        settings,
        isModified: isBuiltInBrushModified(id, settings),
      };
    }
    const custom = activeLibrary.customBrushes[id];
    if (custom) {
      if (!profile.allowedBrushes.includes(custom.baseTool)) return null;
      return {
        id: custom.id,
        isCustom: true,
        baseTool: custom.baseTool,
        label: custom.name,
        settings: custom.settings,
        customBrush: custom,
        isModified: false,
      };
    }
    return null;
  };

  const visibleSets = activeLibrary.sets.filter((set) => {
    if (!set.isDefault && profile.showCustomBrushCreation) return true;
    return set.brushIds.some((id) => resolveBrush(id) !== null);
  });

  const updateActiveLibrary = (
    updater: (lib: BrushLibraryCollection) => BrushLibraryCollection
  ) => {
    const next = libraries.map((l) => (l.id === activeLibrary.id ? updater(l) : l));
    onChangeLibraries(next);
  };

  const recordRecent = (id: string) => {
    const next = [id, ...recentIds.filter((item) => item !== id)].slice(0, 8);
    setRecentIds(next);
    saveRecentBrushes(next);
  };

  const openBrushStudioForEntry = (entry: ResolvedBrushEntry) => {
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    if (entry.isCustom && entry.customBrush) {
      onSelectCustomBrush(entry.customBrush);
      if (onOpenBrushStudio && profile.showBrushStudio) {
        onOpenBrushStudio(entry.baseTool, entry.customBrush);
      } else {
        onOpenAdvanced(entry.baseTool, entry.customBrush);
      }
    } else {
      onSelectBrush(entry.baseTool);
      if (onOpenBrushStudio && profile.showBrushStudio) {
        onOpenBrushStudio(entry.baseTool, null);
      } else {
        onOpenAdvanced(entry.baseTool, null);
      }
    }
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleEquipResolvedBrush = (
    entry: ResolvedBrushEntry,
    stampStyle?: BrushStampStyle,
    presetSettings?: ToolSettings,
    variantKey?: string
  ) => {
    recordRecent(entry.id);
    if (entry.isCustom && entry.customBrush) {
      onSelectCustomBrush(entry.customBrush);
    } else {
      onSelectBrush(entry.baseTool, stampStyle, presetSettings, variantKey);
    }
    onClose();
  };

  const resolveTargetTabAndFamily = (
    overrides: Record<string, ToolFamilyId>
  ): { tab: 'downloaded' | 'normal' | 'other'; family: ToolFamilyId } => {
    if (swappingSlotKind === 'blend' || activeTool === 'blend') {
      return { tab: 'normal', family: 'smudge' };
    }
    if (swappingSlotKind === 'eraser' || activeTool === 'eraser') {
      return { tab: 'normal', family: 'eraser' };
    }
    if (activeTool === 'fill') {
      return { tab: 'normal', family: 'water' };
    }
    if (activeCustomBrushId) {
      const inActive = activeLibrary.customBrushes[activeCustomBrushId];
      if (inActive) {
        const assigned = getBrushFamilyOverride(overrides, inActive.id);
        const downloaded = isDownloadedBrush(activeLibrary.id, inActive);
        return {
          tab: downloaded && !assigned ? 'downloaded' : 'normal',
          family: assigned ?? resolveFamilyForTool(inActive.baseTool, inActive.name, false),
        };
      }
      for (const lib of libraries) {
        if (lib.id === activeLibrary.id) continue;
        const inOther = lib.customBrushes[activeCustomBrushId];
        if (!inOther) continue;
        const assigned = getBrushFamilyOverride(overrides, inOther.id);
        const downloaded = isDownloadedBrush(lib.id, inOther);
        if (downloaded && !assigned) {
          return {
            tab: 'downloaded',
            family: resolveFamilyForTool(inOther.baseTool, inOther.name, false),
          };
        }
        return {
          tab: downloaded && assigned ? 'normal' : 'other',
          family: assigned ?? resolveFamilyForTool(inOther.baseTool, inOther.name, false),
        };
      }
    }
    return {
      tab: 'normal',
      family:
        getBrushFamilyOverride(overrides, activeBrush) ??
        resolveFamilyForTool(activeBrush, TOOL_DESCRIPTIONS[activeBrush]?.label, false),
    };
  };

  useLayoutEffect(() => {
    if (!open) return;
    setLibraryMenuOpen(false);
    setPlusMenuOpen(false);
    setManageSetsOpen(false);
    setActiveSetMenuId(null);
    setActiveBrushMenuId(null);
    setMoveBrushTargetId(null);
    setSwipedBrushId(null);
    setInlinePrompt(null);
    setSearchOpen(false);
    setFavoritesOnly(false);

    const freshOverrides = loadBrushFamilyOverrides();
    setFamilyOverrides(freshOverrides);
    setAutoAssign(loadAutoAssignNewBrushes());
    setAssignTarget(null);

    const target = resolveTargetTabAndFamily(freshOverrides);
    setCollectionTab(target.tab);
    setExpandedFamily(target.family);
    pendingScrollFamilyRef.current = target.family;

    if (isBrushActive) {
      const currentId = activeCustomBrushId ?? activeBrush;
      const homeSet = visibleSets.find((s) => s.brushIds.includes(currentId));
      if (homeSet) setActivePane(homeSet.id);
      const resolved = resolveBrush(currentId);
      if (resolved) {
        setCompactTab(classifyBrushCategory(resolved.baseTool, resolved.label, homeSet?.name));
      }
    } else {
      setCompactTab('sketch');
    }
    setExpandedBrush(null);
  }, [open, activeTool, activeBrush, activeCustomBrushId, swappingSlotKind]);

  useEffect(() => {
    if (open) {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (plusMenuOpen) {
            setPlusMenuOpen(false);
          } else if (searchOpen || query) {
            setQuery('');
            setSearchOpen(false);
          } else {
            onClose();
          }
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    } else {
      setQuery('');
      setSearchOpen(false);
      setPlusMenuOpen(false);
      setFavoritesOnly(false);
      setAssignTarget(null);
      pendingScrollFamilyRef.current = null;
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      clearLongPressTimer();
      clearAccordionPressTimer();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !expandedFamily) return;
    if (pendingScrollFamilyRef.current !== expandedFamily) return;
    pendingScrollFamilyRef.current = null;
    scrollFamilyHeadingToTop(expandedFamily);
  }, [open, expandedFamily, collectionTab]);

  // Ensure activePane & filters stay valid if libraries/sets/mode change
  useEffect(() => {
    if (!profile.showMixTab && blendOnlyFilter) {
      setBlendOnlyFilter(false);
    }
    if (activePane === 'recent' || activePane === 'pinned' || activePane === 'tools') return;
    if (!visibleSets.some((s) => s.id === activePane)) {
      setActivePane(visibleSets[0]?.id ?? 'recent');
    }
  }, [activeLibrary, activePane, artistMode, blendOnlyFilter, profile.showMixTab]);

  useEffect(() => {
    if (rightPaneRef.current) {
      rightPaneRef.current.scrollTop = 0;
    }
    setSwipedBrushId(null);
    setActiveBrushMenuId(null);
    setMoveBrushTargetId(null);
  }, [activePane, activeLibrary.id]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
      if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
      clearLongPressTimer();
      clearAccordionPressTimer();
    };
  }, []);

  const validPinnedEntries = pinnedIds
    .map(resolveBrush)
    .filter((b): b is ResolvedBrushEntry => Boolean(b));
  const validRecentEntries = recentIds
    .map(resolveBrush)
    .filter((b): b is ResolvedBrushEntry => Boolean(b));

  const togglePin = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const exists = pinnedIds.includes(id);
    const next = exists ? pinnedIds.filter((item) => item !== id) : [id, ...pinnedIds];
    setPinnedIds(next);
    saveFavoriteBrushes(next);
    notify(exists ? 'Removed from Favorites' : 'Added to Favorites');
  };

  const handleClearRecent = () => {
    setRecentIds([]);
    saveRecentBrushes([]);
    notify('Cleared Recent brushes');
  };

  const handleFindBrush = (brushId: string) => {
    const homeSet = activeLibrary.sets.find((s) => s.brushIds.includes(brushId));
    if (!homeSet) {
      notify('Brush is not in a set in this library');
      return;
    }
    setQuery('');
    setBlendOnlyFilter(false);
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    setActivePane(homeSet.id);
    setHighlightedBrushId(brushId);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedBrushId(null), 1800);
    notify(`Found in ${homeSet.name}`);
  };

  // --- Brush CRUD & Organization ---

  const getTargetSetIdForCreate = (): string => {
    const currentSet = activeLibrary.sets.find((s) => s.id === activePane);
    if (currentSet) return currentSet.id;
    return activeLibrary.sets[0]?.id ?? '';
  };

  const handleCreateNewBrush = (name: string, baseTool: BrushToolType) => {
    const trimmed = name.trim() || `${TOOL_DESCRIPTIONS[baseTool].label} Custom`;
    const newPreset: CustomBrushPreset = {
      id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed.slice(0, 48),
      baseTool,
      settings: { ...(DEFAULT_TOOL_SETTINGS[baseTool] ?? DEFAULT_TOOL_SETTINGS.brush) },
      createdAt: Date.now(),
    };

    const targetSetId = getTargetSetIdForCreate();
    let destSetId = targetSetId;

    updateActiveLibrary((lib) => {
      const nextCustom = { ...lib.customBrushes, [newPreset.id]: newPreset };
      if (!destSetId || !lib.sets.some((s) => s.id === destSetId)) {
        const createdSet: BrushSetCollection = {
          id: `set-${Date.now()}`,
          name: 'Custom Brushes',
          brushIds: [newPreset.id],
        };
        destSetId = createdSet.id;
        return { ...lib, customBrushes: nextCustom, sets: [createdSet, ...lib.sets] };
      }
      return {
        ...lib,
        customBrushes: nextCustom,
        sets: lib.sets.map((s) =>
          s.id === destSetId ? { ...s, brushIds: [newPreset.id, ...s.brushIds] } : s
        ),
      };
    });

    setInlinePrompt(null);
    setActivePane(destSetId);
    recordRecent(newPreset.id);
    onSelectCustomBrush(newPreset);
    notify(`Created "${newPreset.name}"`);
    onOpenAdvanced(newPreset.baseTool, newPreset);
  };

  const handleDuplicateBrush = (entry: ResolvedBrushEntry, inSetId?: string) => {
    const copyName = `${entry.label} Copy`.slice(0, 48);
    const newPreset: CustomBrushPreset = {
      id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: copyName,
      baseTool: entry.baseTool,
      settings: {
        ...entry.settings,
        multiColors: [...(entry.settings.multiColors ?? [])],
      },
      createdAt: Date.now(),
    };

    const targetSetId =
      inSetId ??
      activeLibrary.sets.find((s) => s.brushIds.includes(entry.id))?.id ??
      getTargetSetIdForCreate();

    updateActiveLibrary((lib) => {
      const nextCustom = { ...lib.customBrushes, [newPreset.id]: newPreset };
      const nextSets = lib.sets.map((s) => {
        if (s.id !== targetSetId) return s;
        const idx = s.brushIds.indexOf(entry.id);
        const nextIds = [...s.brushIds];
        if (idx >= 0) {
          nextIds.splice(idx + 1, 0, newPreset.id);
        } else {
          nextIds.unshift(newPreset.id);
        }
        return { ...s, brushIds: nextIds };
      });
      return { ...lib, customBrushes: nextCustom, sets: nextSets };
    });

    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    notify(`Duplicated "${entry.label}"`);
  };

  const handleRenameCustomBrush = (brushId: string, nextName: string) => {
    const trimmed = nextName.trim().slice(0, 48);
    if (!trimmed) return;
    updateActiveLibrary((lib) => {
      const existing = lib.customBrushes[brushId];
      if (!existing) return lib;
      return {
        ...lib,
        customBrushes: {
          ...lib.customBrushes,
          [brushId]: { ...existing, name: trimmed },
        },
      };
    });
    setInlinePrompt(null);
    setActiveBrushMenuId(null);
    notify(`Renamed to "${trimmed}"`);
  };

  const handleDeleteCustomBrush = (brushId: string, label: string) => {
    updateActiveLibrary((lib) => {
      const nextCustom = { ...lib.customBrushes };
      delete nextCustom[brushId];
      return {
        ...lib,
        customBrushes: nextCustom,
        sets: lib.sets.map((s) => ({
          ...s,
          brushIds: s.brushIds.filter((id) => id !== brushId),
        })),
      };
    });
    const nextPinned = pinnedIds.filter((id) => id !== brushId);
    setPinnedIds(nextPinned);
    saveFavoriteBrushes(nextPinned);
    const nextRecent = recentIds.filter((id) => id !== brushId);
    setRecentIds(nextRecent);
    saveRecentBrushes(nextRecent);
    if (activeCustomBrushId === brushId) {
      onSelectBrush(activeBrush);
    }
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    notify(`Deleted "${label}"`);
  };

  const handleRemoveBrushFromSet = (brushId: string, setId: string, label: string) => {
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.map((s) =>
        s.id === setId ? { ...s, brushIds: s.brushIds.filter((id) => id !== brushId) } : s
      ),
    }));
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    notify(`Removed "${label}" from set`);
  };

  const handleReorderBrushInSet = (setId: string, brushId: string, direction: -1 | 1) => {
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.map((s) => {
        if (s.id !== setId) return s;
        const idx = s.brushIds.indexOf(brushId);
        const targetIdx = idx + direction;
        if (idx < 0 || targetIdx < 0 || targetIdx >= s.brushIds.length) return s;
        const nextIds = [...s.brushIds];
        const [moved] = nextIds.splice(idx, 1);
        nextIds.splice(targetIdx, 0, moved);
        return { ...s, brushIds: nextIds };
      }),
    }));
  };

  const handleMoveOrCopyBrushToSet = (
    brushId: string,
    fromSetId: string | null,
    toSetId: string,
    mode: 'move' | 'copy'
  ) => {
    const destSet = activeLibrary.sets.find((s) => s.id === toSetId);
    if (!destSet) return;
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.map((s) => {
        let ids = s.brushIds;
        if (mode === 'move' && fromSetId && s.id === fromSetId && fromSetId !== toSetId) {
          ids = ids.filter((id) => id !== brushId);
        }
        if (s.id === toSetId && !ids.includes(brushId)) {
          ids = [...ids, brushId];
        }
        return ids === s.brushIds ? s : { ...s, brushIds: ids };
      }),
    }));
    setMoveBrushTargetId(null);
    setActiveBrushMenuId(null);
    notify(mode === 'move' ? `Moved to ${destSet.name}` : `Copied to ${destSet.name}`);
  };

  const handleShareBrush = (entry: ResolvedBrushEntry) => {
    const preset: CustomBrushPreset = entry.customBrush ?? {
      id: `export-${entry.baseTool}`,
      name: entry.label,
      baseTool: entry.baseTool,
      settings: entry.settings,
      createdAt: Date.now(),
    };
    triggerJsonDownload(
      { format: 'atelier-brush-v1', kind: 'brush', brush: preset },
      `${slugifyFilename(entry.label)}.brush.json`
    );
    setActiveBrushMenuId(null);
    setSwipedBrushId(null);
    notify(`Exported "${entry.label}"`);
  };

  const triggerAbrDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportBrushAbr = async (entry: ResolvedBrushEntry) => {
    try {
      const { encodeAbrBrushPack } = await import('../utils/abrCodec');
      const blob = await encodeAbrBrushPack([
        { name: entry.label, baseTool: entry.baseTool, settings: entry.settings },
      ]);
      triggerAbrDownload(blob, `${slugifyFilename(entry.label)}.abr`);
      setActiveBrushMenuId(null);
      setSwipedBrushId(null);
      notify(`Exported "${entry.label}" as .ABR`);
    } catch {
      notify('Could not encode .ABR brush');
    }
  };

  const handleExportBrushGbr = async (entry: ResolvedBrushEntry) => {
    try {
      const { encodeGbrBrush } = await import('../utils/brushFileCodec');
      const blob = await encodeGbrBrush({
        name: entry.label,
        baseTool: entry.baseTool,
        settings: entry.settings,
      });
      triggerAbrDownload(blob, `${slugifyFilename(entry.label)}.gbr`);
      setActiveBrushMenuId(null);
      setSwipedBrushId(null);
      notify(`Exported "${entry.label}" as .GBR`);
    } catch {
      notify('Could not encode .GBR brush');
    }
  };

  const handleExportBrushPng = async (entry: ResolvedBrushEntry) => {
    try {
      const { encodeBrushTipPng } = await import('../utils/brushFileCodec');
      const blob = await encodeBrushTipPng({
        name: entry.label,
        baseTool: entry.baseTool,
        settings: entry.settings,
      });
      triggerAbrDownload(blob, `${slugifyFilename(entry.label)}-tip.png`);
      setActiveBrushMenuId(null);
      setSwipedBrushId(null);
      notify(`Exported "${entry.label}" tip as .PNG`);
    } catch {
      notify('Could not export .PNG tip');
    }
  };

  // --- Brush Set CRUD ---

  const handleCreateSet = (name: string) => {
    const trimmed = name.trim().slice(0, 40) || 'New Set';
    const newSet: BrushSetCollection = {
      id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: trimmed,
      brushIds: [],
    };
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: [newSet, ...lib.sets],
    }));
    setInlinePrompt(null);
    setActivePane(newSet.id);
    notify(`Created set "${trimmed}"`);
  };

  const handleRenameSet = (setId: string, nextName: string) => {
    const trimmed = nextName.trim().slice(0, 40);
    if (!trimmed) return;
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.map((s) => (s.id === setId ? { ...s, name: trimmed } : s)),
    }));
    setInlinePrompt(null);
    setActiveSetMenuId(null);
    notify(`Renamed set to "${trimmed}"`);
  };

  const handleDuplicateSet = (set: BrushSetCollection) => {
    const clonedCustom: Record<string, CustomBrushPreset> = {};
    const clonedBrushIds = set.brushIds.map((id) => {
      const existingCustom = activeLibrary.customBrushes[id];
      if (!existingCustom) return id;
      const newId = `cb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      clonedCustom[newId] = {
        ...existingCustom,
        id: newId,
        settings: { ...existingCustom.settings },
        createdAt: Date.now(),
      };
      return newId;
    });
    const duplicated: BrushSetCollection = {
      id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${set.name} Copy`.slice(0, 40),
      subtitle: set.subtitle,
      brushIds: clonedBrushIds,
    };
    updateActiveLibrary((lib) => {
      const idx = lib.sets.findIndex((s) => s.id === set.id);
      const nextSets = [...lib.sets];
      nextSets.splice(idx >= 0 ? idx + 1 : 0, 0, duplicated);
      return {
        ...lib,
        customBrushes: { ...lib.customBrushes, ...clonedCustom },
        sets: nextSets,
      };
    });
    setActiveSetMenuId(null);
    setActivePane(duplicated.id);
    notify(`Duplicated "${set.name}"`);
  };

  const handleMoveSet = (setId: string, direction: -1 | 1) => {
    updateActiveLibrary((lib) => {
      const idx = lib.sets.findIndex((s) => s.id === setId);
      const target = idx + direction;
      if (idx < 0 || target < 0 || target >= lib.sets.length) return lib;
      const nextSets = [...lib.sets];
      const [moved] = nextSets.splice(idx, 1);
      nextSets.splice(target, 0, moved);
      return { ...lib, sets: nextSets };
    });
  };

  const handleDeleteSet = (set: BrushSetCollection) => {
    if (activeLibrary.sets.length <= 1) {
      notify('A library must keep at least one set');
      return;
    }
    updateActiveLibrary((lib) => ({
      ...lib,
      sets: lib.sets.filter((s) => s.id !== set.id),
    }));
    setActiveSetMenuId(null);
    if (activePane === set.id) {
      const remaining = activeLibrary.sets.find((s) => s.id !== set.id);
      setActivePane(remaining?.id ?? 'recent');
    }
    notify(`Deleted set "${set.name}"`);
  };

  const serializeSetBrushes = (set: BrushSetCollection): CustomBrushPreset[] =>
    set.brushIds
      .map(resolveBrush)
      .filter((entry): entry is ResolvedBrushEntry => Boolean(entry))
      .map((entry) =>
        entry.customBrush ?? {
          id: `export-${entry.baseTool}`,
          name: entry.label,
          baseTool: entry.baseTool,
          settings: entry.settings,
          createdAt: Date.now(),
        }
      );

  const handleShareSet = (set: BrushSetCollection) => {
    const brushes = serializeSetBrushes(set);
    triggerJsonDownload(
      {
        format: 'atelier-brush-v1',
        kind: 'set',
        set: {
          name: set.name,
          subtitle: set.subtitle,
          brushes,
        },
      },
      `${slugifyFilename(set.name)}.brushset.json`
    );
    setActiveSetMenuId(null);
    notify(`Exported "${set.name}" (${brushes.length} brushes)`);
  };

  const handleExportSetAbr = async (set: BrushSetCollection) => {
    const brushes = serializeSetBrushes(set);
    if (brushes.length === 0) {
      notify('This set has no brushes to export');
      return;
    }
    try {
      const { encodeAbrBrushPack } = await import('../utils/abrCodec');
      const blob = await encodeAbrBrushPack(
        brushes.map((b) => ({ name: b.name, baseTool: b.baseTool, settings: b.settings }))
      );
      triggerAbrDownload(blob, `${slugifyFilename(set.name)}.abr`);
      setActiveSetMenuId(null);
      notify(`Exported "${set.name}.abr" (${brushes.length} tips)`);
    } catch {
      notify('Could not export .ABR pack');
    }
  };

  const handleExportSetBrushset = async (set: BrushSetCollection) => {
    const brushes = serializeSetBrushes(set);
    if (brushes.length === 0) {
      notify('This set has no brushes to export');
      return;
    }
    try {
      const { encodeBrushsetZip } = await import('../utils/brushFileCodec');
      const blob = await encodeBrushsetZip(
        set.name,
        brushes.map((b) => ({ name: b.name, baseTool: b.baseTool, settings: b.settings }))
      );
      triggerAbrDownload(blob, `${slugifyFilename(set.name)}.brushset`);
      setActiveSetMenuId(null);
      notify(`Exported "${set.name}.brushset" (${brushes.length} brushes, Atelier Brush.json format)`);
    } catch {
      notify('Could not export .brushset pack');
    }
  };

  // --- Brush Library CRUD ---

  const handleCreateLibrary = (name: string) => {
    const trimmed = name.trim().slice(0, 40) || 'Custom Library';
    const starterSet: BrushSetCollection = {
      id: `set-${Date.now()}`,
      name: 'Essentials',
      subtitle: 'Custom brush collection',
      brushIds: ['water', 'brush', 'pencil', 'pen'],
    };
    const newLib: BrushLibraryCollection = {
      id: `lib-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: trimmed,
      sets: [starterSet],
      customBrushes: {},
      createdAt: Date.now(),
    };
    onChangeLibraries([...libraries, newLib]);
    onChangeActiveLibraryId(newLib.id);
    setActivePane(starterSet.id);
    setInlinePrompt(null);
    setLibraryMenuOpen(false);
    notify(`Created library "${trimmed}"`);
  };

  const handleRenameLibrary = (libraryId: string, nextName: string) => {
    const trimmed = nextName.trim().slice(0, 40);
    if (!trimmed) return;
    onChangeLibraries(libraries.map((l) => (l.id === libraryId ? { ...l, name: trimmed } : l)));
    setInlinePrompt(null);
    notify(`Renamed library to "${trimmed}"`);
  };

  const handleDuplicateLibrary = (lib: BrushLibraryCollection) => {
    const copy: BrushLibraryCollection = {
      ...lib,
      id: `lib-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${lib.name} Copy`.slice(0, 40),
      isDefault: false,
      sets: lib.sets.map((s, idx) => ({
        ...s,
        id: `set-${Date.now()}-${idx}`,
        isDefault: false,
        brushIds: [...s.brushIds],
      })),
      customBrushes: Object.fromEntries(
        Object.entries(lib.customBrushes).map(([k, v]) => [k, { ...v, settings: { ...v.settings } }])
      ),
      createdAt: Date.now(),
    };
    onChangeLibraries([...libraries, copy]);
    onChangeActiveLibraryId(copy.id);
    setActivePane(copy.sets[0]?.id ?? 'recent');
    setLibraryMenuOpen(false);
    notify(`Duplicated library "${lib.name}"`);
  };

  const handleDeleteLibrary = (lib: BrushLibraryCollection) => {
    if (lib.isDefault || libraries.length <= 1) {
      notify('Default library cannot be deleted');
      return;
    }
    const next = libraries.filter((l) => l.id !== lib.id);
    onChangeLibraries(next);
    if (activeLibrary.id === lib.id && next[0]) {
      onChangeActiveLibraryId(next[0].id);
      setActivePane(next[0].sets[0]?.id ?? 'recent');
    }
    notify(`Deleted library "${lib.name}"`);
  };

  const handleShareLibrary = (lib: BrushLibraryCollection) => {
    const sets = lib.sets.map((s) => ({
      name: s.name,
      subtitle: s.subtitle,
      brushes: s.brushIds
        .map((id) => {
          if (isBuiltInBrushId(id)) {
            const settings = toolSettings[id] ?? DEFAULT_TOOL_SETTINGS[id];
            return {
              id: `export-${id}`,
              name: TOOL_DESCRIPTIONS[id].label,
              baseTool: id,
              settings,
              createdAt: Date.now(),
            };
          }
          return lib.customBrushes[id] ?? null;
        })
        .filter((b): b is CustomBrushPreset => Boolean(b)),
    }));
    triggerJsonDownload(
      {
        format: 'atelier-brush-v1',
        kind: 'library',
        library: { name: lib.name, sets },
      },
      `${slugifyFilename(lib.name)}.brushlibrary.json`
    );
    setLibraryMenuOpen(false);
    notify(`Exported library "${lib.name}"`);
  };

  const handleRestoreDefaultLibrary = () => {
    const freshDefaults = createDefaultBrushLibraries();
    const defaultIds = new Set(freshDefaults.map((l) => l.id));
    const userCustomLibs = libraries.filter(
      (l) => !l.isDefault && !defaultIds.has(l.id) && l.id !== DEFAULT_BRUSH_LIBRARY_ID
    );
    const next = [...freshDefaults, ...userCustomLibs];
    onChangeLibraries(next);
    const targetDefault = freshDefaults[0];
    onChangeActiveLibraryId(targetDefault.id);
    setActivePane(targetDefault.sets[0]?.id ?? 'recent');
    setLibraryMenuOpen(false);
    notify('Restored core brushes');
  };

  // --- Universal Multi-Format File Import (.abr / .brush / .brushset / .gbr / .gih / .vbr / .myb / .kpp / .sut / .json / .zip / images) ---

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;

    setImportingFileLabel(
      fileList.length === 1 ? fileList[0].name : `${fileList.length} brush files`
    );

    let totalAdded = 0;
    let lastSelected: CustomBrushPreset | null = null;
    let lastSetId = '';
    const newSetsToPrepend: BrushSetCollection[] = [];
    const newCustomMap: Record<string, CustomBrushPreset> = {};
    const presetsToPersist: CustomBrushPreset[] = [];
    const formatLabels = new Set<string>();
    let lastErrorMessage = '';

    try {
      for (const file of fileList) {
        setImportingFileLabel(file.name);
        try {
          const lower = file.name.toLowerCase();
          // Preserve full library structure for Atelier .brushlibrary / JSON library files
          if (lower.endsWith('.json') || lower.endsWith('.brushlibrary')) {
            const text = await file.text();
            const payload = parseImportedBrushPayload(text);
            if (payload?.kind === 'library') {
              const libCustom: Record<string, CustomBrushPreset> = {};
              const sets: BrushSetCollection[] = payload.library.sets.map((s, sIdx) => {
                const cleanedBrushes = assignCleanImportedBrushNames(
                  s.brushes.map((b) => ({
                    ...b,
                    sourceKind: b.sourceKind ?? 'userImported',
                  }))
                );
                const ids: string[] = [];
                for (const tagged of cleanedBrushes) {
                  libCustom[tagged.id] = tagged;
                  ids.push(tagged.id);
                }
                return {
                  id: `set-imp-${Date.now()}-${sIdx}`,
                  name: s.name,
                  subtitle: s.subtitle,
                  brushIds: ids,
                };
              });
              const newLib: BrushLibraryCollection = {
                id: `lib-imp-${Date.now()}`,
                name: payload.library.name,
                sets,
                customBrushes: libCustom,
                createdAt: Date.now(),
              };
              onChangeLibraries([...libraries, newLib]);
              onChangeActiveLibraryId(newLib.id);
              setActivePane(sets[0]?.id ?? 'recent');
              setFavoritesOnly(false);
              setCollectionTab('downloaded');
              notify(`Imported library "${newLib.name}"`);
              return;
            }
          }

          const { decodeAnyBrushFile } = await import('../utils/brushFileCodec');
          const decoded = await decodeAnyBrushFile(file);
          if (decoded.brushes.length === 0) continue;

          const ids: string[] = [];
          for (const rawPreset of decoded.brushes) {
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
            newCustomMap[preset.id] = preset;
            presetsToPersist.push(preset);
            ids.push(preset.id);
            if (!lastSelected) lastSelected = preset;
          }
          const newSet: BrushSetCollection = {
            id: `set-imp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: decoded.packName.slice(0, 40),
            subtitle: decoded.sourceSubtitle,
            brushIds: ids,
          };
          newSetsToPrepend.push(newSet);
          lastSetId = newSet.id;
          totalAdded += ids.length;
          formatLabels.add(decoded.formatLabel);
        } catch (err) {
          lastErrorMessage = err instanceof Error ? err.message : '';
          // Keep trying remaining files if multiple were selected
          if (fileList.length === 1) {
            notify(lastErrorMessage || `Could not read "${file.name}"`);
            return;
          }
        }
      }

      if (totalAdded === 0) {
        notify(lastErrorMessage || 'No supported brushes found in selected file(s)');
        return;
      }

      const importedPackNames = new Set(
        newSetsToPrepend.map((s) => s.name.trim().toLowerCase())
      );
      const replacedBrushIds: string[] = [];
      updateActiveLibrary((lib) => {
        const nextCustom = { ...lib.customBrushes };
        const keptSets = lib.sets.filter((s) => {
          if (!s.isDefault && importedPackNames.has(s.name.trim().toLowerCase())) {
            for (const bid of s.brushIds) {
              delete nextCustom[bid];
              replacedBrushIds.push(bid);
            }
            return false;
          }
          return true;
        });
        return {
          ...lib,
          customBrushes: { ...nextCustom, ...newCustomMap },
          sets: [...newSetsToPrepend, ...keptSets],
        };
      });
      for (const oldId of replacedBrushIds) {
        void deleteUserBrush(oldId);
      }
      if (presetsToPersist.length > 0) {
        void saveUserBrushes(presetsToPersist);
      }
      if (lastSetId) setActivePane(lastSetId);
      setFavoritesOnly(false);
      setCollectionTab('downloaded');
      if (lastSelected) {
        const fam = resolveFamilyForTool(lastSelected.baseTool, lastSelected.name, false);
        setExpandedFamily(fam);
        onSelectCustomBrush(lastSelected);
        recordRecent(lastSelected.id);
      }
      const fmtText = Array.from(formatLabels).join(', ');
      notify(
        totalAdded === 1 && lastSelected
          ? `Added "${lastSelected.name}" (${fmtText})`
          : `Added ${totalAdded} brushes (${fmtText})`
      );
    } finally {
      setImportingFileLabel(null);
    }
  };

  // --- Search matching ---

  const normalizedQuery = query.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;
  const showFilteredResults = isSearching || blendOnlyFilter;

  const allLibraryBrushEntries: ResolvedBrushEntry[] = (() => {
    const seen = new Set<string>();
    const out: ResolvedBrushEntry[] = [];
    for (const s of activeLibrary.sets) {
      for (const id of s.brushIds) {
        if (seen.has(id)) continue;
        seen.add(id);
        const resolved = resolveBrush(id);
        if (resolved) out.push(resolved);
      }
    }
    for (const b of Object.values(activeLibrary.customBrushes)) {
      if (seen.has(b.id)) continue;
      seen.add(b.id);
      const resolved = resolveBrush(b.id);
      if (resolved) out.push(resolved);
    }
    for (const id of BRUSH_TOOLS) {
      if (seen.has(id)) continue;
      seen.add(id);
      const resolved = resolveBrush(id);
      if (resolved) out.push(resolved);
    }
    return out;
  })();

  const matchesBrushQuery = (entry: ResolvedBrushEntry) => {
    const blends = isColorMixingBrush(entry.settings);
    if (blendOnlyFilter && !blends) return false;
    if (!normalizedQuery) return true;
    if (
      blends &&
      (normalizedQuery === 'blend' ||
        normalizedQuery === 'blends' ||
        normalizedQuery === 'mix' ||
        normalizedQuery === 'wet')
    ) {
      return true;
    }
    const baseInfo = TOOL_DESCRIPTIONS[entry.baseTool];
    const stamps = BRUSH_STAMP_PRESETS[entry.baseTool] ?? [];
    const setNames = activeLibrary.sets
      .filter((s) => s.brushIds.includes(entry.id))
      .map((s) => s.name.toLowerCase())
      .join(' ');
    return (
      entry.label.toLowerCase().includes(normalizedQuery) ||
      baseInfo.label.toLowerCase().includes(normalizedQuery) ||
      baseInfo.shortDesc.toLowerCase().includes(normalizedQuery) ||
      setNames.includes(normalizedQuery) ||
      stamps.some(
        (s) =>
          s.label.toLowerCase().includes(normalizedQuery) ||
          s.desc.toLowerCase().includes(normalizedQuery)
      )
    );
  };

  const matchesUtilityQuery = (toolId: UtilityToolType) => {
    if (!normalizedQuery) return true;
    const info = TOOL_DESCRIPTIONS[toolId];
    const extra =
      toolId === 'blend'
        ? 'smudge soften blur mix smear gaussian smooth water watercolor diffuse wash bleed'
        : toolId === 'eraser'
        ? 'erase rubber remove clear hard clean soft airbrush kneaded putty textured grain charcoal'
        : 'bucket flood paint fill';
    return (
      info.label.toLowerCase().includes(normalizedQuery) ||
      info.shortDesc.toLowerCase().includes(normalizedQuery) ||
      extra.includes(normalizedQuery)
    );
  };

  const matchesSelectionQuery = () => {
    if (!normalizedQuery) return true;
    return 'select selection lasso marquee mask isolate freehand rectangle ellipse'.includes(
      normalizedQuery
    );
  };

  const activeBlendMode: BlendToolMode = toolSettings.blend.blendModeType ?? 'smudge';
  const activeEraserStyle: EraserStyle = toolSettings.eraser.eraserStyle ?? 'hard';
  const activeEraserPreset =
    ERASER_STYLE_PRESETS.find((e) => e.id === activeEraserStyle) ?? ERASER_STYLE_PRESETS[0];

  const activeCustomPreset = activeCustomBrushId
    ? activeLibrary.customBrushes[activeCustomBrushId] ?? null
    : null;

  const activeToolDisplayTitle = activeCustomPreset
    ? activeCustomPreset.name
    : activeTool === 'blend'
    ? activeBlendMode === 'soften'
      ? 'Blur'
      : activeBlendMode === 'watercolor'
      ? 'Water Blend'
      : 'Smudge'
    : activeTool === 'eraser'
    ? `Eraser · ${activeEraserPreset.label}`
    : TOOL_DESCRIPTIONS[activeTool].label;

  // --- Brush Row Renderer (Built-in & Custom, Swipe-Left & Action Menu) ---

  const renderBrushRow = (
    entry: ResolvedBrushEntry,
    context: { setId?: string; indexInSet?: number; totalInSet?: number; showFind?: boolean } = {}
  ) => {
    const selected =
      isBrushActive &&
      (entry.isCustom
        ? activeCustomBrushId === entry.id
        : !activeCustomBrushId && activeBrush === entry.baseTool);
    const stamps = BRUSH_STAMP_PRESETS[entry.baseTool] ?? [];
    const hasMultipleStamps =
      !entry.isCustom && stamps.length > 1 && profile.showTipVariations;
    const expanded = hasMultipleStamps && expandedBrush === entry.id;
    const currentStamp: BrushStampStyle = stamps.some((s) => s.id === entry.settings.stampStyle)
      ? (entry.settings.stampStyle as BrushStampStyle)
      : stamps[0]?.id ?? 'classic';
    const isPinned = pinnedIds.includes(entry.id);
    const isMenuOpen = profile.showCustomBrushCreation && activeBrushMenuId === entry.id;
    const isSwiped = profile.showCustomBrushCreation && swipedBrushId === entry.id;
    const isHighlighted = highlightedBrushId === entry.id;
    const isMoveOpen = moveBrushTargetId === entry.id;

    const canReorder =
      Boolean(context.setId) &&
      typeof context.indexInSet === 'number' &&
      typeof context.totalInSet === 'number' &&
      context.totalInSet > 1;

    return (
      <div
        key={`${context.setId ?? compactTab}-${entry.id}`}
        onPointerDown={(e) => {
          longPressTriggeredRef.current = false;
          swipeStartRef.current = { x: e.clientX, y: e.clientY, id: entry.id };
          if (profile.showCustomBrushCreation) {
            clearLongPressTimer();
            longPressTimerRef.current = window.setTimeout(() => {
              longPressTriggeredRef.current = true;
              setMoveBrushTargetId(null);
              setActiveBrushMenuId(entry.id);
              if (typeof navigator !== 'undefined' && navigator.vibrate) {
                try {
                  navigator.vibrate(12);
                } catch {
                  return;
                }
              }
            }, 460);
          }
        }}
        onPointerMove={(e) => {
          const start = swipeStartRef.current;
          if (!start || start.id !== entry.id) return;
          if (Math.abs(e.clientX - start.x) > 10 || Math.abs(e.clientY - start.y) > 10) {
            clearLongPressTimer();
          }
        }}
        onPointerUp={() => {
          clearLongPressTimer();
          swipeStartRef.current = null;
        }}
        onPointerCancel={() => {
          clearLongPressTimer();
          swipeStartRef.current = null;
        }}
        onContextMenu={(e) => {
          if (!profile.showCustomBrushCreation) return;
          e.preventDefault();
          clearLongPressTimer();
          setMoveBrushTargetId(null);
          setActiveBrushMenuId(entry.id);
        }}
        className={`relative rounded-xl border p-2 flex flex-col gap-1 transition active:scale-[0.98] ${
          isHighlighted
            ? 'bg-[#E85D3F]/14 border-[#E85D3F]/80'
            : selected
            ? 'bg-[#E85D3F]/[0.11] border-[#E85D3F]/75'
            : isMenuOpen
            ? 'bg-[#F8F9FB] border-black/25'
            : 'bg-[#F6F7F9] border-black/[0.08] hover:border-black/20'
        }`}
      >
        <div className="flex items-center justify-between gap-1 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (longPressTriggeredRef.current) {
                longPressTriggeredRef.current = false;
                return;
              }
              handleEquipResolvedBrush(entry);
            }}
            aria-label={`Select ${entry.label}`}
            className="flex-1 min-w-0 text-left flex items-center gap-1"
          >
            <span
              title={entry.label}
              className={`text-[11px] font-semibold leading-[1.2] line-clamp-2 break-words ${
                selected ? 'text-[#C84023]' : 'text-[#141418]'
              }`}
            >
              {entry.label}
            </span>
            {entry.isModified && (
              <span
                title="Modified from default"
                className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
              />
            )}
          </button>

          <button
            type="button"
            onClick={(e) => togglePin(entry.id, e)}
            aria-label={isPinned ? `Unstar ${entry.label}` : `Star ${entry.label}`}
            aria-pressed={isPinned}
            className={`w-6 h-6 -my-0.5 -mr-0.5 rounded-lg flex items-center justify-center shrink-0 transition active:scale-90 ${
              isPinned
                ? 'text-amber-500 hover:bg-amber-500/12'
                : 'text-[#8E8E9E] hover:text-[#141418] hover:bg-black/[0.06]'
            }`}
          >
            <Star className={`w-3 h-3 ${isPinned ? 'fill-current' : ''}`} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (longPressTriggeredRef.current) {
              longPressTriggeredRef.current = false;
              return;
            }
            handleEquipResolvedBrush(entry);
          }}
          aria-label={`Equip ${entry.label}`}
          className="w-full block text-left"
        >
          <HorizontalStrokeSample
            brush={entry.baseTool}
            stampStyle={currentStamp}
            settings={entry.settings}
            color={color}
            compact
          />
        </button>

        {isMenuOpen && (
          <div className="mt-0.5 pt-1.5 border-t border-black/[0.08] space-y-1.5 col-span-full">
            <div className="flex flex-wrap gap-1">
              {profile.showBrushStudio && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveBrushMenuId(null);
                    if (entry.isCustom && entry.customBrush) {
                      onSelectCustomBrush(entry.customBrush);
                      if (onOpenBrushStudio) {
                        onOpenBrushStudio(entry.baseTool, entry.customBrush);
                      } else {
                        onOpenAdvanced(entry.baseTool, entry.customBrush);
                      }
                    } else {
                      onSelectBrush(entry.baseTool);
                      if (onOpenBrushStudio) {
                        onOpenBrushStudio(entry.baseTool, null);
                      } else {
                        onOpenAdvanced(entry.baseTool, null);
                      }
                    }
                  }}
                  className="min-h-[28px] px-2 rounded-lg bg-[#E85D3F] hover:bg-[#d85033] text-white text-[10.5px] font-semibold flex items-center gap-1 transition"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Studio</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleDuplicateBrush(entry, context.setId)}
                className="min-h-[32px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[11px] font-medium flex items-center gap-1 transition"
              >
                <Copy className="w-3 h-3" />
                <span>Duplicate</span>
              </button>

              <button
                type="button"
                onClick={() => setMoveBrushTargetId((prev) => (prev === entry.id ? null : entry.id))}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 transition ${
                  isMoveOpen
                    ? 'bg-[#141418] text-white'
                    : 'bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418]'
                }`}
              >
                <FolderInput className="w-3 h-3" />
                <span>Move / Copy</span>
              </button>

              {context.showFind && (
                <button
                  type="button"
                  onClick={() => handleFindBrush(entry.id)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <ArrowRight className="w-3 h-3" />
                  <span>Find in Set</span>
                </button>
              )}

              {hasMultipleStamps && (
                <button
                  type="button"
                  onClick={() => {
                    setExpandedBrush((prev) => (prev === entry.id ? null : entry.id));
                    setActiveBrushMenuId(null);
                  }}
                  className="min-h-[32px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <Layers className="w-3 h-3" />
                  <span>{expanded ? 'Hide Tips' : `Tips (${stamps.length})`}</span>
                </button>
              )}

              {entry.isCustom && (
                <button
                  type="button"
                  onClick={() =>
                    setInlinePrompt({ mode: 'rename-brush', brushId: entry.id, value: entry.label })
                  }
                  className="min-h-[32px] px-2.5 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Rename</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveBrushMenuId(null)}
                aria-label="Close brush actions"
                className="ml-auto min-h-[32px] px-2 rounded-lg text-[#646472] hover:text-[#141418] text-[11px] font-medium"
              >
                Done
              </button>

              {canReorder && context.setId && (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={context.indexInSet === 0}
                    onClick={() => handleReorderBrushInSet(context.setId!, entry.id, -1)}
                    aria-label="Move brush up"
                    title="Move up"
                    className="w-8 h-[32px] rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-[#141418] flex items-center justify-center transition"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={context.indexInSet === (context.totalInSet ?? 1) - 1}
                    onClick={() => handleReorderBrushInSet(context.setId!, entry.id, 1)}
                    aria-label="Move brush down"
                    title="Move down"
                    className="w-8 h-[32px] rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 disabled:opacity-35 text-[#141418] flex items-center justify-center transition"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                </div>
              )}

              {!entry.isCustom && (
                <button
                  type="button"
                  onClick={() => {
                    onResetBuiltInBrush(entry.baseTool);
                    setActiveBrushMenuId(null);
                    notify(`Reset "${entry.label}" to defaults`);
                  }}
                  className="min-h-[32px] px-2.5 rounded-lg bg-amber-500/14 hover:bg-amber-500/24 text-amber-700 text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}

              {!entry.isCustom &&
                context.setId &&
                activeLibrary.sets.filter((s) => s.brushIds.includes(entry.id)).length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveBrushFromSet(entry.id, context.setId!, entry.label)}
                    className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/14 hover:bg-rose-500/24 text-rose-700 text-[11px] font-medium flex items-center gap-1 transition"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                )}

              {entry.isCustom && (
                <button
                  type="button"
                  onClick={() => handleDeleteCustomBrush(entry.id, entry.label)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/14 hover:bg-rose-500/24 text-rose-700 text-[11px] font-medium flex items-center gap-1 transition"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <div className="pt-1.5 border-t border-black/[0.06] flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#646472] mr-0.5">
                Export
              </span>
              <button
                type="button"
                onClick={() => handleShareBrush(entry)}
                className="min-h-[28px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[10.5px] font-medium flex items-center gap-1 transition"
              >
                <Share2 className="w-3 h-3" />
                <span>JSON</span>
              </button>
              {profile.showAbrImportExport && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void handleExportBrushAbr(entry);
                    }}
                    className="min-h-[28px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[10.5px] font-medium flex items-center gap-1 transition"
                  >
                    <Download className="w-3 h-3 text-sky-600" />
                    <span>.ABR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleExportBrushGbr(entry);
                    }}
                    className="min-h-[28px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[10.5px] font-medium flex items-center gap-1 transition"
                  >
                    <Download className="w-3 h-3 text-emerald-600" />
                    <span>.GBR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleExportBrushPng(entry);
                    }}
                    className="min-h-[28px] px-2 rounded-lg bg-white hover:bg-[#ECEEF2] border border-black/10 text-[#141418] text-[10.5px] font-medium flex items-center gap-1 transition"
                  >
                    <Download className="w-3 h-3 text-amber-600" />
                    <span>.PNG</span>
                  </button>
                </>
              )}
            </div>

            {/* Inline Move / Copy to Set Picker */}
            {isMoveOpen && (
              <div className="pt-1.5 border-t border-black/[0.08] space-y-1">
                <div className="text-[10px] font-medium text-[#646472]">
                  Choose destination set:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeLibrary.sets.map((s) => {
                    const isCurrent = s.id === context.setId;
                    return (
                      <div
                        key={s.id}
                        className="inline-flex items-center rounded-lg bg-white border border-black/10 overflow-hidden"
                      >
                        <span className="px-2 py-1 text-[10.5px] text-[#282832]">{s.name}</span>
                        {!isCurrent && (
                          <>
                            {context.setId && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleMoveOrCopyBrushToSet(entry.id, context.setId!, s.id, 'move')
                                }
                                className="px-1.5 py-1 text-[10px] font-semibold text-[#C84023] hover:bg-black/[0.06] border-l border-black/10"
                              >
                                Move
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleMoveOrCopyBrushToSet(
                                  entry.id,
                                  context.setId ?? null,
                                  s.id,
                                  'copy'
                                )
                              }
                              className="px-1.5 py-1 text-[10px] font-semibold text-sky-700 hover:bg-black/[0.06] border-l border-black/10"
                            >
                              Copy
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Expanded Built-in Tip Picker */}
        {expanded && hasMultipleStamps && (
          <div className="pb-2 pt-0.5 space-y-0.5 border-t border-black/[0.06]">
            {stamps.map((stamp) => {
              const isEquippedStamp = selected && currentStamp === stamp.id;
              return (
                <button
                  key={stamp.id}
                  type="button"
                  onClick={() => handleEquipResolvedBrush(entry, stamp.id)}
                  className={`w-full min-h-[48px] px-3 py-1 flex items-center gap-2.5 text-left transition active:scale-[0.99] ${
                    isEquippedStamp ? 'bg-[#E85D3F]/14' : 'hover:bg-black/[0.04]'
                  }`}
                >
                  <FootprintStampBadge
                    brush={entry.baseTool}
                    stampStyle={stamp.id}
                    settings={entry.settings}
                    color={color}
                    active={isEquippedStamp}
                  />

                  <div className="flex-1 min-w-0">
                    <HorizontalStrokeSample
                      brush={entry.baseTool}
                      stampStyle={stamp.id}
                      settings={entry.settings}
                      color={color}
                      compact
                    />
                    <span
                      title={stamp.label}
                      className={`block text-[10.5px] font-medium leading-tight line-clamp-2 break-words px-0.5 ${
                        isEquippedStamp ? 'text-[#C84023]' : 'text-[#646472]'
                      }`}
                    >
                      {stamp.label}
                    </span>
                  </div>

                  <div className="w-4 flex items-center justify-center shrink-0">
                    {isEquippedStamp && <Check className="w-3.5 h-3.5 text-[#E85D3F]" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // --- Right Panes ---

  const renderSmudgePane = () => (
    <div className="p-2 grid grid-cols-3 gap-1.5">
      {BLEND_TOOL_PRESETS.map((preset) => {
        const isEquipped = activeTool === 'blend' && activeBlendMode === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              onSelectUtilityTool('blend', { blendModeType: preset.id });
              onClose();
            }}
            className={`p-2 rounded-xl border text-center transition active:scale-[0.98] flex flex-col items-center gap-1 ${
              isEquipped
                ? 'bg-[#E85D3F]/14 border-[#E85D3F]/70'
                : 'bg-[#F6F7F9] border-black/10 hover:bg-black/[0.05]'
            }`}
          >
            <BlendModeBadge mode={preset.id} active={isEquipped} />
            <span
              title={preset.label}
              className={`text-[11px] font-semibold leading-tight line-clamp-2 break-words max-w-full ${
                isEquipped ? 'text-[#C84023]' : 'text-[#141418]'
              }`}
            >
              {preset.label}
            </span>
          </button>
        );
      })}
    </div>
  );

  const renderErasePane = () => (
    <div className="p-2 grid grid-cols-2 gap-1.5">
      {ERASER_STYLE_PRESETS.map((preset) => {
        const isEquipped = activeTool === 'eraser' && activeEraserStyle === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              onSelectUtilityTool('eraser', { eraserStyle: preset.id });
              onClose();
            }}
            className={`p-2 rounded-xl border text-left transition active:scale-[0.98] flex flex-col gap-1 ${
              isEquipped
                ? 'bg-[#E85D3F]/14 border-[#E85D3F]/70'
                : 'bg-[#F6F7F9] border-black/10 hover:bg-black/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span
                title={preset.label}
                className={`text-[11px] font-semibold leading-tight line-clamp-2 break-words ${
                  isEquipped ? 'text-[#C84023]' : 'text-[#141418]'
                }`}
              >
                {preset.label}
              </span>
              {isEquipped && <Check className="w-3 h-3 text-[#E85D3F] shrink-0" />}
            </div>
            <EraserStrokeSample
              eraserStyle={preset.id}
              settings={toolSettings.eraser}
              compact
            />
          </button>
        );
      })}
    </div>
  );

  const renderCompactCategoryGrid = (cat: CompactCategoryId) => {
    const entries =
      cat === 'recent'
        ? validRecentEntries
        : cat === 'pinned'
        ? validPinnedEntries
        : (() => {
            const setLookup = new Map<string, string>();
            for (const s of activeLibrary.sets) {
              for (const id of s.brushIds) {
                if (!setLookup.has(id)) setLookup.set(id, s.name);
              }
            }
            return allLibraryBrushEntries.filter(
              (entry) => classifyBrushCategory(entry.baseTool, entry.label, setLookup.get(entry.id)) === cat
            );
          })();

    if (entries.length === 0) {
      return (
        <div className="px-5 py-10 text-center space-y-1">
          <p className="text-xs font-medium text-[#646472]">
            {cat === 'recent'
              ? 'No recent brushes yet'
              : cat === 'pinned'
              ? 'No starred brushes yet'
              : 'No brushes in this category yet'}
          </p>
          <p className="text-[10.5px] text-[#787886]">
            {cat === 'pinned'
              ? 'Tap the star icon on any brush tile'
              : 'Pick a different tab or tap + to add brushes'}
          </p>
        </div>
      );
    }

    return (
      <div className="p-2 space-y-1.5">
        {cat === 'recent' && validRecentEntries.length > 0 && (
          <div className="flex justify-end px-0.5">
            <button
              type="button"
              onClick={handleClearRecent}
              className="text-[10.5px] font-medium text-[#646472] hover:text-rose-600 transition"
            >
              Clear Recents
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          {entries.map((entry) => renderBrushRow(entry, { showFind: true }))}
        </div>
      </div>
    );
  };

  const renderRecentPane = () => renderCompactCategoryGrid('recent');
  const renderPinnedPane = () => renderCompactCategoryGrid('pinned');

  const renderSetPane = (set: BrushSetCollection) => {
    const entries = set.brushIds
      .map(resolveBrush)
      .filter((b): b is ResolvedBrushEntry => Boolean(b));
    const setIndex = activeLibrary.sets.findIndex((s) => s.id === set.id);
    const setActionsOpen = profile.showCustomBrushCreation && activeSetMenuId === set.id;

    return (
      <div>
        {setActionsOpen && (
          <div className="px-2.5 py-2 bg-[#F3F4F6] border-b border-black/10 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setInlinePrompt({ mode: 'new-brush', name: '', baseTool: 'brush' })
              }
              className="min-h-[28px] px-2 rounded-lg bg-[#E85D3F]/15 hover:bg-[#E85D3F]/25 text-[#C84023] text-[10.5px] font-semibold flex items-center gap-1"
            >
              <Plus className="w-3 h-3 text-[#E85D3F]" />
              <span>Brush</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setInlinePrompt({ mode: 'rename-set', setId: set.id, value: set.name })
              }
              className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
            >
              <Edit3 className="w-3 h-3" />
              <span>Rename</span>
            </button>
            <button
              type="button"
              onClick={() => handleDuplicateSet(set)}
              className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              onClick={() => handleShareSet(set)}
              className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
            >
              <Share2 className="w-3 h-3" />
              <span>JSON</span>
            </button>
            {profile.showAbrImportExport && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    void handleExportSetAbr(set);
                  }}
                  className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
                >
                  <Download className="w-3 h-3 text-sky-600" />
                  <span>.ABR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleExportSetBrushset(set);
                  }}
                  className="min-h-[28px] px-2 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[#282832] text-[10.5px] font-medium flex items-center gap-1"
                >
                  <Download className="w-3 h-3 text-[#E85D3F]" />
                  <span>.BRUSHSET</span>
                </button>
              </>
            )}
            <button
              type="button"
              disabled={setIndex <= 0}
              onClick={() => handleMoveSet(set.id, -1)}
              title="Move set up"
              className="w-7 h-[28px] rounded-lg bg-black/[0.05] hover:bg-black/[0.1] disabled:opacity-35 text-[#282832] flex items-center justify-center"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={setIndex >= activeLibrary.sets.length - 1}
              onClick={() => handleMoveSet(set.id, 1)}
              title="Move set down"
              className="w-7 h-[28px] rounded-lg bg-black/[0.05] hover:bg-black/[0.1] disabled:opacity-35 text-[#282832] flex items-center justify-center"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            {activeLibrary.sets.length > 1 && (
              <button
                type="button"
                onClick={() => handleDeleteSet(set)}
                className="min-h-[28px] px-2 rounded-lg bg-rose-500/14 hover:bg-rose-500/22 text-rose-700 text-[10.5px] font-medium flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            )}
          </div>
        )}

        {entries.length === 0 ? (
          <div className="px-5 py-10 text-center space-y-2.5">
            <p className="text-xs font-medium text-[#646472]">Empty set</p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setInlinePrompt({ mode: 'new-brush', name: '', baseTool: 'brush' })
                }
                className="min-h-[34px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#D94F32] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Brush</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[34px] px-3 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-2 grid grid-cols-2 gap-1.5">
            {entries.map((entry, idx) =>
              renderBrushRow(entry, {
                setId: set.id,
                indexInSet: idx,
                totalInSet: entries.length,
              })
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSearchResults = () => {
    const allowedUtilities = UTILITY_TOOLS.filter((u) => profile.allowedUtilities.includes(u));
    const matchingUtilities = blendOnlyFilter
      ? allowedUtilities.includes('blend') && (!isSearching || matchesUtilityQuery('blend'))
        ? (['blend'] as UtilityToolType[])
        : []
      : allowedUtilities.filter(matchesUtilityQuery);
    const showSelect = profile.canUseSelection && !blendOnlyFilter && matchesSelectionQuery();
    const matchingBrushes = allLibraryBrushEntries.filter(matchesBrushQuery);

    if (matchingUtilities.length === 0 && !showSelect && matchingBrushes.length === 0) {
      return (
        <div className="px-6 py-10 text-center text-xs text-[#646472]">
          {blendOnlyFilter && !isSearching
            ? 'No blending brushes found.'
            : `No brushes or tools match “${query.trim()}”.`}
        </div>
      );
    }

    return (
      <div>
        {(matchingUtilities.length > 0 || showSelect) && (
          <div className="p-3 border-b border-black/10 space-y-2">
            {matchingUtilities.includes('blend') && (
              <div className="grid grid-cols-3 gap-1.5">
                {BLEND_TOOL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelectUtilityTool('blend', { blendModeType: preset.id });
                      onClose();
                    }}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center gap-2 text-left transition"
                  >
                    <BlendModeBadge
                      mode={preset.id}
                      active={activeTool === 'blend' && activeBlendMode === preset.id}
                    />
                    <span className="text-xs font-semibold text-[#141418] truncate">
                      {preset.label}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {matchingUtilities.includes('eraser') && (
              <div className="grid grid-cols-2 gap-1.5">
                {ERASER_STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelectUtilityTool('eraser', { eraserStyle: preset.id });
                      onClose();
                    }}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center gap-2 text-left transition"
                  >
                    <EraserStyleBadge
                      styleId={preset.id}
                      active={activeTool === 'eraser' && activeEraserStyle === preset.id}
                    />
                    <span className="text-xs font-semibold text-[#141418] truncate">
                      {preset.label}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {(matchingUtilities.includes('fill') || showSelect) && (
              <div className="grid grid-cols-2 gap-1.5">
                {matchingUtilities.includes('fill') && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectUtilityTool('fill');
                      onClose();
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center gap-2 text-left transition"
                  >
                    <UtilitySilhouetteIcon
                      tool="fill"
                      active={activeTool === 'fill'}
                      className="w-5 h-6"
                    />
                    <span className="text-xs font-semibold text-[#141418]">Fill Bucket</span>
                  </button>
                )}
                {showSelect && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectSelectionTool();
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 flex items-center gap-2 text-left transition"
                  >
                    <Lasso className="w-4 h-4 text-[#282832]" />
                    <span className="text-xs font-semibold text-[#141418]">Select</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="p-2 grid grid-cols-2 gap-1.5">
          {matchingBrushes.map((entry) => renderBrushRow(entry, { showFind: true }))}
        </div>
      </div>
    );
  };

  type AccordionItem = {
    key: string;
    pinId: string;
    searchText: string;
    family: ToolFamilyId;
    glyph: TipGlyphKind;
    active: boolean;
    label?: string;
    isDownloaded?: boolean;
    entry?: ResolvedBrushEntry;
    stampStyle?: BrushStampStyle;
    presetSettings?: ToolSettings;
    previewShape?: TayasuiStrokePreset['previewShape'];
    patternId?: SketchesPatternId;
    utilityKind?: 'smudge' | 'eraser';
    blendModeType?: BlendToolMode;
    eraserStyle?: EraserStyle;
  };

  type AccordionFamilyGroup = {
    id: ToolFamilyId;
    signatureItem: AccordionItem;
    items: AccordionItem[];
  };

  const isUserCreatedBrush = (preset: CustomBrushPreset): boolean =>
    /^cb-\d{10,}/.test(preset.id) ||
    preset.sourceKind === 'userImported' ||
    preset.sourceKind === 'userPhoto';

  const isDownloadedBrush = (libId: string, preset: CustomBrushPreset): boolean => {
    const isCuratedDefault = libId === DEFAULT_BRUSH_LIBRARY_ID;
    return (
      preset.sourceKind === 'userImported' ||
      preset.id.startsWith('cb-imp') ||
      preset.id.startsWith('cb-orig') ||
      preset.id.startsWith('cb-dl') ||
      Boolean(preset.settings.shaderParams?.tipImageDataUrl) ||
      !isCuratedDefault
    );
  };

  const resolveEffectiveFamily = (id: string, baseTool: ToolType, label?: string): ToolFamilyId =>
    getBrushFamilyOverride(familyOverrides, id) ?? resolveFamilyForTool(baseTool, label, false);

  const finalizeFamilies = (
    map: Map<ToolFamilyId, AccordionItem[]>,
    order: ToolFamilyId[] = ASSIGNABLE_TOOL_FAMILIES
  ): AccordionFamilyGroup[] => {
    const out: AccordionFamilyGroup[] = [];
    for (const famId of order) {
      const items = map.get(famId) ?? [];
      if (items.length === 0) continue;
      const sigBrush = getSignatureBrushForFamily(famId);
      const sigItem = items.find((it) => it.entry?.baseTool === sigBrush) ?? items[0];
      out.push({ id: famId, signatureItem: sigItem, items });
    }
    return out;
  };

  const buildAccordionFamilies = (): AccordionFamilyGroup[] => {
    const map = new Map<ToolFamilyId, AccordionItem[]>();
    [...ASSIGNABLE_TOOL_FAMILIES, 'fx', 'custom'].forEach((f) => map.set(f as ToolFamilyId, []));

    for (const famDef of SKETCHES_STROKE_FAMILIES) {
      const bucket = map.get(famDef.id);
      if (!bucket) continue;
      const activeFamilyKey =
        lastPickedByFamily[`normal:${famDef.id}`] ?? lastPickedByFamily[famDef.id];
      const activeFamilyMatchesCurrentTool = Boolean(
        activeFamilyKey &&
          famDef.presets.some((p) => p.id === activeFamilyKey && p.tool === activeBrush)
      );
      let matchedToolFallback = false;
      for (let idx = 0; idx < famDef.presets.length; idx++) {
        const preset = famDef.presets[idx];
        if (!profile.allowedBrushes.includes(preset.tool)) continue;
        const baseSettings = DEFAULT_TOOL_SETTINGS[preset.tool];
        const currentSettings = toolSettings[preset.tool] ?? baseSettings;
        const presetSettings = materializeTayasuiStrokeSettings(preset, baseSettings);
        const itemKey = preset.id;
        const activePatternOnMarker = Boolean(toolSettings.marker?.shaderParams?.sketchesPatternId);
        const toolMatches =
          isBrushActive &&
          !activeCustomBrushId &&
          activeBrush === preset.tool &&
          !(preset.tool === 'marker' && activePatternOnMarker);
        let isActive = false;
        if (toolMatches) {
          if (activeFamilyMatchesCurrentTool) {
            isActive = activeFamilyKey === itemKey;
          } else if (!matchedToolFallback) {
            isActive = true;
            matchedToolFallback = true;
          }
        }
        const resolved: ResolvedBrushEntry = {
          id: preset.tool,
          isCustom: false,
          baseTool: preset.tool,
          label: preset.label,
          settings: presetSettings,
          isModified: isBuiltInBrushModified(preset.tool, currentSettings),
        };
        bucket.push({
          key: itemKey,
          pinId: preset.tool,
          label: preset.label,
          searchText: `${TOOL_FAMILY_LABELS[famDef.id]} ${preset.label} ${preset.desc} ${preset.tool} ${famDef.id}`.toLowerCase(),
          family: famDef.id,
          glyph: preset.glyph,
          active: isActive,
          entry: resolved,
          stampStyle: preset.stampStyle,
          presetSettings,
          previewShape: preset.previewShape,
        });
      }
    }

    const smudgeBucket = map.get('smudge')!;
    const activeBlendMode = toolSettings.blend?.blendModeType ?? 'smudge';
    const primarySmudgeModes: { id: BlendToolMode; label: string; glyph: TipGlyphKind }[] = [
      { id: 'smudge', label: 'Smudge', glyph: 'droplet' },
      { id: 'soften', label: 'Blur', glyph: 'largeCircle' },
      { id: 'watercolor', label: 'Water Blend', glyph: 'doubleSquares' },
      { id: 'stipple', label: 'Stipple', glyph: 'stippleDots' },
      { id: 'grain', label: 'Grain', glyph: 'dottedCluster' },
    ];
    for (const sm of primarySmudgeModes) {
      smudgeBucket.push({
        key: `blend:${sm.id}`,
        pinId: `blend:${sm.id}`,
        label: sm.label,
        searchText: `smudge blend blur water stipple grain ${sm.id} ${sm.label}`.toLowerCase(),
        family: 'smudge',
        glyph: sm.glyph,
        active: activeTool === 'blend' && activeBlendMode === sm.id,
        utilityKind: 'smudge',
        blendModeType: sm.id,
      });
    }

    const eraserBucket = map.get('eraser')!;
    const activeEraserStyle = toolSettings.eraser?.eraserStyle ?? 'hard';
    for (const preset of ERASER_STYLE_PRESETS) {
      eraserBucket.push({
        key: `eraser:${preset.id}`,
        pinId: `eraser:${preset.id}`,
        searchText: `eraser erase ${preset.id} ${preset.label}`.toLowerCase(),
        family: 'eraser',
        glyph:
          preset.id === 'hard'
            ? 'squareBox'
            : preset.id === 'soft'
            ? 'mediumCircle'
            : preset.id === 'kneaded'
            ? 'scallopedCircle'
            : 'diagonalHatch',
        active: activeTool === 'eraser' && activeEraserStyle === preset.id,
        utilityKind: 'eraser',
        eraserStyle: preset.id,
      });
    }

    const normalOrder: ToolFamilyId[] =
      swappingSlotKind === 'blend'
        ? ['smudge']
        : swappingSlotKind === 'eraser'
        ? ['eraser']
        : TAYASUI_TOOL_FAMILIES;
    return finalizeFamilies(map, normalOrder);
  };

  const buildUnassignedDownloadedItems = (): AccordionItem[] => {
    const items: AccordionItem[] = [];
    const seen = new Set<string>();
    for (const lib of libraries) {
      const sortedPresets = Object.values(lib.customBrushes).sort(
        (a, b) => a.createdAt - b.createdAt
      );
      for (const preset of sortedPresets) {
        if (seen.has(preset.id)) continue;
        if (!profile.allowedBrushes.includes(preset.baseTool)) continue;
        if (!isDownloadedBrush(lib.id, preset)) continue;
        if (getBrushFamilyOverride(familyOverrides, preset.id)) continue;
        seen.add(preset.id);
        const fam = resolveFamilyForTool(preset.baseTool, preset.name, false);
        const resolved: ResolvedBrushEntry = {
          id: preset.id,
          isCustom: true,
          baseTool: preset.baseTool,
          label: preset.name,
          settings: preset.settings,
          customBrush: preset,
          isModified: false,
        };
        items.push({
          key: `downloaded:${preset.id}`,
          pinId: preset.id,
          label: preset.name,
          searchText: `${preset.name} ${preset.baseTool} ${lib.name} ${fam} downloaded imported`.toLowerCase(),
          family: fam,
          glyph: inferTipGlyph(
            preset.baseTool,
            preset.settings.stampStyle,
            preset.name,
            preset.settings
          ),
          active: isBrushActive && activeCustomBrushId === preset.id,
          isDownloaded: true,
          entry: resolved,
          stampStyle: preset.settings.stampStyle ?? 'classic',
        });
      }
    }
    return items;
  };

  const buildOtherCollectionFamilies = (): AccordionFamilyGroup[] | null => {
    if (collectionTab !== 'other') return null;
    const allOrder: ToolFamilyId[] = [...ASSIGNABLE_TOOL_FAMILIES, 'fx', 'custom'];
    const map = new Map<ToolFamilyId, AccordionItem[]>();
    allOrder.forEach((f) => map.set(f, []));
    const seen = new Set<string>();

    for (const lib of libraries) {
      for (const preset of Object.values(lib.customBrushes)) {
        if (seen.has(preset.id)) continue;
        if (!profile.allowedBrushes.includes(preset.baseTool)) continue;
        seen.add(preset.id);
        const downloaded = isDownloadedBrush(lib.id, preset);
        const fam = resolveEffectiveFamily(preset.id, preset.baseTool, preset.name);
        const safeFam: ToolFamilyId = map.has(fam) ? fam : 'fx';
        const bucket = map.get(safeFam);
        if (!bucket) continue;
        const resolved: ResolvedBrushEntry = {
          id: preset.id,
          isCustom: true,
          baseTool: preset.baseTool,
          label: preset.name,
          settings: preset.settings,
          customBrush: preset,
          isModified: false,
        };
        bucket.push({
          key: `other:${preset.id}`,
          pinId: preset.id,
          label: preset.name,
          searchText: `${preset.name} ${preset.baseTool} ${lib.name} ${safeFam} custom ${downloaded ? 'downloaded imported' : ''}`.toLowerCase(),
          family: safeFam,
          glyph: inferTipGlyph(
            preset.baseTool,
            preset.settings.stampStyle,
            preset.name,
            preset.settings
          ),
          active: isBrushActive && activeCustomBrushId === preset.id,
          isDownloaded: downloaded,
          entry: resolved,
          stampStyle: preset.settings.stampStyle ?? 'classic',
        });
      }
    }
    return finalizeFamilies(map, allOrder);
  };

  const normalFamilies = useMemo(
    () => (open ? buildAccordionFamilies() : []),
    [
      open,
      profile,
      toolSettings,
      isBrushActive,
      activeCustomBrushId,
      activeBrush,
      activeTool,
      activeLibrary,
      libraries,
      familyOverrides,
      swappingSlotKind,
      lastPickedByFamily,
    ]
  );
  const unassignedDownloadedItems = useMemo(
    () => (open ? buildUnassignedDownloadedItems() : []),
    [open, profile, libraries, familyOverrides, isBrushActive, activeCustomBrushId]
  );
  const otherCollectionFamilies = useMemo(
    () => (open ? buildOtherCollectionFamilies() : null),
    [
      open,
      collectionTab,
      libraries,
      activeLibrary.id,
      profile,
      familyOverrides,
      isBrushActive,
      activeCustomBrushId,
    ]
  );
  const activeAccordionFamilies = otherCollectionFamilies ?? normalFamilies;
  const allFlatItems = useMemo(
    () => (open ? [...normalFamilies.flatMap((f) => f.items), ...unassignedDownloadedItems] : []),
    [open, normalFamilies, unassignedDownloadedItems]
  );
  const trimmedQuery = query.trim().toLowerCase();

  const visibleFlatItems = trimmedQuery
    ? allFlatItems.filter((it) => it.searchText.includes(trimmedQuery))
    : favoritesOnly
    ? allFlatItems.filter((it) => pinnedIds.includes(it.pinId))
    : collectionTab === 'downloaded'
    ? unassignedDownloadedItems
    : null;

  const handleEquipAccordionItem = (item: AccordionItem) => {
    const nextPicked = {
      ...lastPickedByFamily,
      [`${collectionTab}:${item.family}`]: item.key,
      ...(collectionTab === 'normal' ? { [item.family]: item.key } : {}),
    };
    setLastPickedByFamily(nextPicked);
    try {
      localStorage.setItem('atelier_last_picked_family_v1', JSON.stringify(nextPicked));
    } catch {
      // Ignore storage quota errors
    }
    if (item.utilityKind === 'smudge' && item.blendModeType) {
      onSelectUtilityTool('blend', { blendModeType: item.blendModeType });
      onClose();
      return;
    }
    if (item.utilityKind === 'eraser' && item.eraserStyle) {
      onSelectUtilityTool('eraser', { eraserStyle: item.eraserStyle });
      onClose();
      return;
    }
    if (item.entry) {
      handleEquipResolvedBrush(item.entry, item.stampStyle, item.presetSettings, item.key);
    }
  };

  const handleAssignFamily = (family: ToolFamilyId) => {
    if (!assignTarget) return;
    const next = saveBrushFamilyOverride(assignTarget.id, family);
    setFamilyOverrides(next);
    if (collectionTab === 'normal') {
      setExpandedFamily(family);
    }
    notify(`Assigned "${assignTarget.name}" to ${TOOL_FAMILY_LABELS[family]}`);
    setAssignTarget(null);
  };

  const handleToggleAutoAssign = () => {
    const next = !autoAssign;
    setAutoAssign(next);
    saveAutoAssignNewBrushes(next);
    notify(next ? 'Auto-assign enabled for new brushes' : 'Auto-assign turned off');
  };

  const handleAddAllDownloaded = () => {
    if (unassignedDownloadedItems.length === 0) return;
    const entries: Record<string, ToolFamilyId> = {};
    for (const item of unassignedDownloadedItems) {
      if (!item.entry) continue;
      entries[item.entry.id] = resolveFamilyForTool(item.entry.baseTool, item.entry.label, false);
    }
    const count = Object.keys(entries).length;
    if (count === 0) return;
    const next = saveBrushFamilyOverrides(entries);
    setFamilyOverrides(next);
    notify(`Added ${count} ${count === 1 ? 'brush' : 'brushes'} to main tool families`);
  };

  useEffect(() => {
    if (!open || !autoAssign || unassignedDownloadedItems.length === 0) return;
    const entries: Record<string, ToolFamilyId> = {};
    for (const item of unassignedDownloadedItems) {
      if (!item.entry) continue;
      entries[item.entry.id] = resolveFamilyForTool(item.entry.baseTool, item.entry.label, false);
    }
    if (Object.keys(entries).length === 0) return;
    const next = saveBrushFamilyOverrides(entries);
    setFamilyOverrides(next);
  }, [open, autoAssign, libraries, familyOverrides, unassignedDownloadedItems]);

  const renderStrokePreview = (item: AccordionItem, compact = true) => {
    if (item.utilityKind === 'smudge') {
      return <UtilityStrokeSample kind="smudge" variant={item.blendModeType ?? 'smudge'} darkTheme={isDarkTheme} />;
    }
    if (item.utilityKind === 'eraser') {
      return <UtilityStrokeSample kind="eraser" variant={item.eraserStyle ?? 'hard'} darkTheme={isDarkTheme} />;
    }
    if (item.patternId) {
      const inkHex = isDarkTheme ? '#F2F3F7' : '#141418';
      const cacheKey = `${item.patternId}|${inkHex}`;
      let bgUrl = patternSwatchUrlCache.get(cacheKey);
      if (!bgUrl) {
        bgUrl = renderSketchesPatternTile(item.patternId, inkHex, 96).toDataURL();
        patternSwatchUrlCache.set(cacheKey, bgUrl);
      }
      return (
        <span
          className="block w-full h-[20px] rounded-full ring-1 ring-black/10 overflow-hidden"
          style={{
            backgroundColor: isDarkTheme ? 'rgba(255,255,255,0.06)' : '#F5F5F7',
            backgroundImage: `url(${bgUrl})`,
            backgroundSize: '36px 36px',
            backgroundRepeat: 'repeat',
          }}
        />
      );
    }
    if (item.entry) {
      return (
        <HorizontalStrokeSample
          brush={item.entry.baseTool}
          stampStyle={item.stampStyle ?? item.entry.settings.stampStyle ?? 'classic'}
          settings={item.entry.settings}
          color={color}
          compact={compact}
          monochrome
          darkTheme={isDarkTheme}
          previewShape={item.previewShape}
        />
      );
    }
    return null;
  };

  const renderSubBrushRow = (item: AccordionItem) => {
    const isPinned = pinnedIds.includes(item.pinId);
    const canAssign = Boolean(item.entry);

    const openAssignForItem = () => {
      if (!item.entry) return;
      navigator.vibrate?.(12);
      setAssignTarget({
        id: item.entry.id,
        name: item.entry.label,
        baseTool: item.entry.baseTool,
        currentFamily: item.family,
      });
    };

    return (
      <div
        key={item.key}
        className={`min-h-[54px] py-1.5 px-3 flex items-center gap-2 transition-colors select-none ${
          item.active
            ? 'bg-[#E85D3F]/[0.11] text-[#141418]'
            : 'hover:bg-black/[0.04] active:bg-black/[0.07] text-[#141418]'
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            if (!canAssign) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            clearAccordionPressTimer();
            accordionPressTriggeredRef.current = false;
            accordionPressStartRef.current = { x: e.clientX, y: e.clientY };
            accordionPressTimerRef.current = window.setTimeout(() => {
              accordionPressTimerRef.current = null;
              accordionPressTriggeredRef.current = true;
              openAssignForItem();
            }, 420);
          }}
          onPointerMove={(e) => {
            const start = accordionPressStartRef.current;
            if (!start) return;
            if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
              clearAccordionPressTimer();
            }
          }}
          onPointerUp={clearAccordionPressTimer}
          onPointerCancel={clearAccordionPressTimer}
          onPointerLeave={clearAccordionPressTimer}
          onContextMenu={(e) => {
            if (!canAssign) return;
            e.preventDefault();
            clearAccordionPressTimer();
            openAssignForItem();
          }}
          onClick={() => {
            if (accordionPressTriggeredRef.current) {
              accordionPressTriggeredRef.current = false;
              return;
            }
            handleEquipAccordionItem(item);
          }}
          aria-label={item.entry?.label ?? item.utilityKind ?? item.family}
          aria-pressed={item.active}
          className="flex-1 min-w-0 h-full flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D3F]/60 rounded-lg"
        >
          {item.entry?.customBrush?.iconDataUrl ? (
            <span className="w-9 h-9 rounded-lg overflow-hidden shrink-0 ring-1 ring-black/10 bg-black/[0.04] flex items-center justify-center shadow-[0_1px_2px_rgba(0,0,0,0.08)]">
              <img
                src={item.entry.customBrush.iconDataUrl}
                alt={item.entry.label}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </span>
          ) : (
            <span
              className={`w-6 h-6 flex items-center justify-center shrink-0 ${
                item.active ? 'text-[#E85D3F]' : 'text-[#52525E]'
              }`}
            >
              <TipShapeGlyph kind={item.glyph} active={item.active} className="w-[20px] h-[20px]" />
            </span>
          )}
          {(item.label || item.entry?.label) && (
            <span
              title={item.label ?? item.entry?.label}
              className={`${
                item.active ? 'w-[114px] sm:w-[130px]' : 'w-[126px] sm:w-[144px]'
              } text-[11.5px] leading-[1.22] line-clamp-2 break-words shrink-0 font-medium ${
                item.active ? 'text-[#E85D3F] font-semibold' : 'text-[#3F3F48]'
              }`}
            >
              {item.label ?? item.entry?.label}
            </span>
          )}
          <span className="flex-1 min-w-[56px] block overflow-hidden">
            {renderStrokePreview(item, true)}
          </span>
          {item.isDownloaded && !item.entry?.customBrush?.iconDataUrl && (
            <span
              title="Downloaded brush"
              aria-label="Downloaded brush"
              className={`w-5 h-5 flex items-center justify-center shrink-0 ${
                item.active ? 'text-[#E85D3F]' : 'text-[#7A7A88]'
              }`}
            >
              <Download className="w-3.5 h-3.5 stroke-[2.2]" />
            </span>
          )}
        </button>

        {item.active && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={(e) => togglePin(item.pinId, e)}
              aria-label={isPinned ? 'Unstar brush' : 'Star brush'}
              aria-pressed={isPinned}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                isPinned
                  ? 'text-[#E85D3F]'
                  : 'text-[#646472] hover:text-[#141418] hover:bg-black/[0.06]'
              }`}
            >
              <Star className={`w-4 h-4 ${isPinned ? 'fill-current' : ''}`} />
            </button>
            {item.entry && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openBrushStudioForEntry(item.entry!);
                }}
                aria-label="Open Brush Studio"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const activeCustomBrushPreset = useMemo(() => {
    if (!activeCustomBrushId) return null;
    for (const lib of libraries) {
      const found = lib.customBrushes[activeCustomBrushId];
      if (found) return found;
    }
    return null;
  }, [activeCustomBrushId, libraries]);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-0 pt-[max(12px,env(safe-area-inset-top,0px))] sm:px-3 sm:pb-[calc(94px+env(safe-area-inset-bottom,0px))] bg-transparent sm:bg-black/10"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleImportFile}
      />

      <motion.div
        {...getPanelMotionProps('sheet-bottom-left')}
        role="dialog"
        aria-modal="true"
        aria-label="Brush Library"
        style={phoneSheet.sheetDragStyle}
        onPointerDown={(e) => e.stopPropagation()}
        className={`relative w-full sm:max-w-[432px] ${
          phoneSheet.hasCustomHeight
            ? ''
            : phoneSheet.isExpanded
            ? 'h-[min(84dvh,720px)] max-h-[min(84dvh,720px)]'
            : 'max-h-[min(52dvh,440px)]'
        } sm:h-auto sm:max-h-[min(72dvh,580px)] rounded-t-[26px] rounded-b-none sm:rounded-[28px] pb-[env(safe-area-inset-bottom,0px)] sm:pb-0 bg-white/98 border border-b-0 sm:border-b border-black/12 shadow-[0_-10px_36px_rgba(20,20,24,0.16)] sm:shadow-[0_14px_38px_rgba(20,20,24,0.2)] flex flex-col overflow-hidden ${
          phoneSheet.dragging ? '' : 'transition-[height,max-height] duration-200'
        } ${phoneSheet.peekOpacityClass}`}
      >
        {/* Tactile mobile drag/resize/peek handle */}
        <PhoneSheetHandle sheet={phoneSheet} bgClassName="bg-white/98" />

        <div className="h-[40px] sm:h-[44px] px-2 flex items-center justify-between border-b border-black/[0.08] shrink-0">
          {searchOpen ? (
            <div className="flex-1 flex items-center gap-1.5 px-1">
              <Search className="w-4 h-4 text-[#646472] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search brushes..."
                aria-label="Search brushes"
                className="flex-1 min-w-0 h-8 bg-transparent text-[13px] text-[#141418] placeholder:text-[#8E8E9E] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Close search"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setFavoritesOnly((v) => !v);
                  }}
                  aria-label="Favorites"
                  title="Favorites"
                  aria-pressed={favoritesOnly}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    favoritesOnly
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <Star className={`w-[17px] h-[17px] ${favoritesOnly ? 'fill-current' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFavoritesOnly(false);
                    setPlusMenuOpen(false);
                    setCollectionTab('downloaded');
                  }}
                  aria-label="Downloaded brushes"
                  title="Downloaded brushes"
                  aria-pressed={!favoritesOnly && collectionTab === 'downloaded'}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    !favoritesOnly && collectionTab === 'downloaded'
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <Download className="w-[17px] h-[17px]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFavoritesOnly(false);
                    setPlusMenuOpen(false);
                    setCollectionTab('normal');
                  }}
                  aria-label="Normal brushes"
                  title="Normal brushes"
                  aria-pressed={!favoritesOnly && collectionTab === 'normal'}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    !favoritesOnly && collectionTab === 'normal'
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <PenTool className="w-[17px] h-[17px]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFavoritesOnly(false);
                    setPlusMenuOpen(false);
                    setCollectionTab('other');
                  }}
                  aria-label="Extra brush library"
                  title="Brush library"
                  aria-pressed={!favoritesOnly && collectionTab === 'other'}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    !favoritesOnly && collectionTab === 'other'
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <Library className="w-[17px] h-[17px]" />
                </button>
              </div>
              <div className="flex items-center gap-0.5">
                {onOpenBrushStudio && profile.showBrushStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBrushStudio(
                        activeCustomBrushPreset?.baseTool ?? activeBrush,
                        activeCustomBrushPreset
                      );
                    }}
                    aria-label="Edit active brush in Brush Studio"
                    title="Edit in Brush Studio"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#E85D3F] hover:bg-[#E85D3F]/10 active:scale-90 transition"
                  >
                    <SlidersHorizontal className="w-[16px] h-[16px]" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setSearchOpen(true);
                  }}
                  aria-label="Search brushes"
                  title="Search"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition"
                >
                  <Search className="w-[17px] h-[17px]" />
                </button>
                <button
                  type="button"
                  onClick={() => setPlusMenuOpen((v) => !v)}
                  aria-label="Add or import brush"
                  title="Add or import brush"
                  aria-expanded={plusMenuOpen}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                    plusMenuOpen
                      ? 'text-[#E85D3F] bg-[#E85D3F]/12 rotate-45'
                      : 'text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                  }`}
                >
                  <Plus className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  title="Close"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition"
                >
                  <X className="w-[17px] h-[17px]" />
                </button>
              </div>
            </>
          )}
        </div>

        <AnimatePresence initial={false}>
          {plusMenuOpen && !searchOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.05 }
                  : { duration: 0.16, ease: [0.16, 1, 0.3, 1] }
              }
              className="overflow-hidden border-b border-black/[0.08] shrink-0"
            >
              <div className="px-2.5 py-2 grid grid-cols-4 gap-1.5 bg-[#F6F7F9]">
                <button
                  type="button"
                  disabled={Boolean(importingFileLabel)}
                  onClick={() => {
                    setPlusMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  aria-label="Import brush file (.bundle, .abr, .brush, .brushset, .kpp, .gbr, .zip)"
                  title="Import brush file (.bundle, .abr, .brush, .brushset, .kpp, .gbr, .zip)"
                  className="min-h-[42px] px-1.5 py-1.5 rounded-xl bg-[#E85D3F] text-white hover:bg-[#d85033] disabled:opacity-50 flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
                >
                  <Upload className="w-[15px] h-[15px]" />
                  <span className="text-[10.5px] font-semibold leading-tight">Import</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    if (onCreateNewBrushInStudio) {
                      onCreateNewBrushInStudio();
                    } else {
                      handleCreateNewBrush('', activeBrush);
                    }
                  }}
                  aria-label="Create new brush in Brush Studio"
                  title="New Brush"
                  className="min-h-[42px] px-1.5 py-1.5 rounded-xl bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
                >
                  <Brush className="w-[15px] h-[15px]" />
                  <span className="text-[10.5px] font-semibold leading-tight">New</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    if (onOpenPhotoTipCreator) {
                      onOpenPhotoTipCreator();
                    } else {
                      onOpenBrushStudio?.(activeBrush, null);
                    }
                  }}
                  aria-label="Create tip or grain from photo"
                  title="Tip or Grain from Photo"
                  className="min-h-[42px] px-1.5 py-1.5 rounded-xl bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
                >
                  <Camera className="w-[15px] h-[15px]" />
                  <span className="text-[10.5px] font-semibold leading-tight">Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    if (onOpenCc0Brushes) {
                      onOpenCc0Brushes();
                    } else {
                      onOpenOnlineBrushes?.();
                    }
                  }}
                  aria-label="Browse free CC0 open-source brush packs"
                  title="Free Brush Packs"
                  className="min-h-[42px] px-1.5 py-1.5 rounded-xl bg-white border border-black/10 text-[#141418] hover:bg-black/[0.04] flex flex-col items-center justify-center gap-0.5 active:scale-95 transition"
                >
                  <Globe className="w-[15px] h-[15px] text-[#E85D3F]" />
                  <span className="text-[10.5px] font-semibold leading-tight">Packs</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {importingFileLabel && (
          <div className="px-3 py-2 flex items-center gap-2 bg-[#FFF5F2] border-b border-[#E85D3F]/20 text-[11.5px] font-medium text-[#141418] shrink-0">
            <Loader2 className="w-3.5 h-3.5 text-[#E85D3F] animate-spin shrink-0" />
            <span className="truncate">Importing {importingFileLabel}…</span>
          </div>
        )}

        {!favoritesOnly && !trimmedQuery && collectionTab === 'downloaded' && (
          <div className="h-[42px] px-2.5 flex items-center justify-between gap-1.5 border-b border-black/[0.08] bg-[#F8F8FA] shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                disabled={Boolean(importingFileLabel)}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[30px] px-2.5 rounded-full bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1 transition active:scale-95 shrink-0"
              >
                <Upload className="w-3 h-3" />
                <span>Import</span>
              </button>
              <button
                type="button"
                onClick={handleToggleAutoAssign}
                aria-pressed={autoAssign}
                className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1 transition active:scale-95 shrink-0 ${
                  autoAssign
                    ? 'bg-[#141418] text-white'
                    : 'bg-black/[0.06] text-[#3F3F48] hover:bg-black/[0.1]'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Auto</span>
              </button>
            </div>
            {unassignedDownloadedItems.length > 0 && (
              <button
                type="button"
                onClick={handleAddAllDownloaded}
                className="min-h-[30px] px-2.5 rounded-full bg-[#141418] hover:bg-[#272730] text-white text-[11px] font-semibold flex items-center gap-1 transition active:scale-95 shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Add All ({unassignedDownloadedItems.length})</span>
              </button>
            )}
          </div>
        )}

        <div
          ref={rightPaneRef}
          className="relative flex-1 min-h-0 overflow-y-auto divide-y divide-black/[0.06]"
          style={{ touchAction: 'pan-y' }}
        >
          {visibleFlatItems ? (
            visibleFlatItems.length > 0 ? (
              visibleFlatItems.map(renderSubBrushRow)
            ) : (
              <div className="min-h-[140px] px-4 py-5 flex flex-col items-center justify-center gap-2.5 text-center text-[#71717A]">
                {favoritesOnly ? (
                  <Star className="w-7 h-7 stroke-[1.5]" />
                ) : trimmedQuery ? (
                  <Search className="w-7 h-7 stroke-[1.5]" />
                ) : collectionTab === 'downloaded' ? (
                  <>
                    <div className="text-[12px] font-medium text-[#52525E]">
                      Import .bundle, .abr, .brushset, .kpp, .gbr, or .zip packs
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(importingFileLabel)}
                        onClick={() => fileInputRef.current?.click()}
                        className="h-9 px-3.5 rounded-xl bg-[#E85D3F] text-white text-[12px] font-semibold flex items-center gap-1.5 hover:bg-[#d85033] active:scale-95 transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Import Brush File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenCc0Brushes) {
                            onOpenCc0Brushes();
                          } else {
                            onOpenOnlineBrushes?.();
                          }
                        }}
                        aria-label="Browse free CC0 open-source brushes"
                        title="Free CC0 Open-Source Brushes"
                        className="h-9 px-3 rounded-xl bg-black/[0.06] text-[#141418] text-[12px] font-semibold flex items-center gap-1.5 hover:bg-black/[0.1] active:scale-95 transition"
                      >
                        <Globe className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Free Packs</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <Search className="w-7 h-7 stroke-[1.5]" />
                )}
              </div>
            )
          ) : activeAccordionFamilies.length === 0 ? (
            <div className="h-[120px] flex items-center justify-center gap-3 text-[#9494A3]">
              <Library className="w-7 h-7 stroke-[1.5]" />
            </div>
          ) : (
            activeAccordionFamilies.map((family) => {
              const isExpanded = expandedFamily === family.id;
              const hasActiveChild = family.items.some((it) => it.active);
              const lastKey =
                lastPickedByFamily[`${collectionTab}:${family.id}`] ??
                lastPickedByFamily[family.id];
              const lastPickedItem =
                family.items.find((it) => it.key === lastKey) ??
                family.items.find((it) => it.active) ??
                family.signatureItem;
              return (
                <section
                  key={`${collectionTab}:${family.id}`}
                  data-family-section={family.id}
                  aria-label={TOOL_FAMILY_LABELS[family.id]}
                >
                  <div
                    className={`w-full min-h-[56px] py-1.5 px-2.5 flex items-center gap-1.5 transition-colors ${
                      hasActiveChild
                        ? 'bg-[#E85D3F]/[0.11]'
                        : isExpanded
                        ? 'bg-black/[0.04]'
                        : 'hover:bg-black/[0.03]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (family.items.length === 1 && lastPickedItem) {
                          handleEquipAccordionItem(lastPickedItem);
                        } else if (isExpanded) {
                          setExpandedFamily(null);
                        } else {
                          pendingScrollFamilyRef.current = family.id;
                          setExpandedFamily(family.id);
                        }
                      }}
                      aria-label={TOOL_FAMILY_LABELS[family.id]}
                      aria-expanded={family.items.length > 1 ? isExpanded : undefined}
                      aria-pressed={hasActiveChild}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left touch-manipulation rounded-xl px-1 active:bg-black/[0.05] transition-colors"
                    >
                      <span
                        className={`w-8 h-10 flex items-center justify-center shrink-0 ${
                          hasActiveChild ? 'text-[#E85D3F]' : isExpanded ? 'text-[#141418]' : 'text-[#3F3F48]'
                        }`}
                      >
                        <FamilyToolGlyph
                          family={family.id}
                          active={hasActiveChild || isExpanded}
                          accentColor={hasActiveChild ? color : undefined}
                          className="w-7 h-10"
                        />
                      </span>
                      <span className="w-[126px] sm:w-[146px] shrink-0 flex flex-col justify-center min-w-0">
                        <span
                          className={`text-[13.5px] font-semibold tracking-tight leading-tight ${
                            hasActiveChild || isExpanded ? 'text-[#141418]' : 'text-[#3F3F48]'
                          }`}
                        >
                          {TOOL_FAMILY_LABELS[family.id]}
                        </span>
                        {family.items.length > 0 && (
                          <span
                            title={lastPickedItem?.label ?? 'Presets'}
                            className="text-[10px] font-medium text-[#8E8E9E] leading-[1.2] line-clamp-2 break-words mt-0.5"
                          >
                            {family.items.length} · {lastPickedItem?.label ?? 'Presets'}
                          </span>
                        )}
                      </span>
                      {lastPickedItem && (
                        <span className="flex-1 min-w-0 opacity-85 pointer-events-none">
                          {renderStrokePreview(lastPickedItem, true)}
                        </span>
                      )}
                    </button>
                    {family.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isExpanded) {
                            setExpandedFamily(null);
                          } else {
                            pendingScrollFamilyRef.current = family.id;
                            setExpandedFamily(family.id);
                          }
                        }}
                        aria-label={`${isExpanded ? 'Hide' : 'Show'} ${TOOL_FAMILY_LABELS[family.id]} tips`}
                        aria-expanded={isExpanded}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[#8E8E9E] hover:text-[#141418] hover:bg-black/[0.06] active:scale-90 transition shrink-0 touch-manipulation"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="border-t border-black/[0.05] divide-y divide-black/[0.04]">
                      {family.items.map(renderSubBrushRow)}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
        {!visibleFlatItems && collectionTab === 'normal' && swappingSlotKind !== 'blend' && swappingSlotKind !== 'eraser' && (
          <div className="h-[46px] px-3 border-t border-black/[0.08] flex items-center justify-between gap-2 shrink-0 bg-black/[0.02]">
            <button
              type="button"
              onClick={() => {
                onSelectUtilityTool('blend', { blendModeType: toolSettings.blend?.blendModeType ?? 'smudge' });
                onClose();
              }}
              aria-pressed={activeTool === 'blend'}
              className={`flex-1 h-[34px] rounded-xl text-[12px] font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.97] touch-manipulation ${
                activeTool === 'blend'
                  ? 'bg-[#E85D3F]/15 text-[#E85D3F]'
                  : 'text-[#3F3F48] hover:bg-black/[0.06]'
              }`}
            >
              <FamilyToolGlyph family="smudge" active={activeTool === 'blend'} className="w-4 h-6" />
              <span>Smudge</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectUtilityTool('eraser', { eraserStyle: toolSettings.eraser?.eraserStyle ?? 'hard' });
                onClose();
              }}
              aria-pressed={activeTool === 'eraser'}
              className={`flex-1 h-[34px] rounded-xl text-[12px] font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.97] touch-manipulation ${
                activeTool === 'eraser'
                  ? 'bg-[#E85D3F]/15 text-[#E85D3F]'
                  : 'text-[#3F3F48] hover:bg-black/[0.06]'
              }`}
            >
              <FamilyToolGlyph family="eraser" active={activeTool === 'eraser'} className="w-4 h-6" />
              <span>Eraser</span>
            </button>
          </div>
        )}
      </motion.div>

      <BrushFamilyAssignPopup
        open={Boolean(assignTarget)}
        brushName={assignTarget?.name ?? ''}
        currentFamily={assignTarget?.currentFamily ?? 'paint'}
        suggestedFamily={
          assignTarget
            ? resolveFamilyForTool(assignTarget.baseTool, assignTarget.name, false)
            : undefined
        }
        onAutoAssign={
          assignTarget
            ? () =>
                handleAssignFamily(
                  resolveFamilyForTool(assignTarget.baseTool, assignTarget.name, false)
                )
            : undefined
        }
        onSelect={handleAssignFamily}
        onClose={() => setAssignTarget(null)}
      />
    </AnimatedPopoverBackdrop>
  );
};
