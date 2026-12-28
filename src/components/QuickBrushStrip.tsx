import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion, type Transition } from 'motion/react';
import { Clock, Library, Star } from 'lucide-react';
import {
  BRUSH_TOOLS,
  BrushLibraryCollection,
  BrushToolType,
  CustomBrushPreset,
  TOOL_DESCRIPTIONS,
  ToolType,
} from '../types/studio';
import {
  loadFavoriteBrushes,
  loadRecentBrushes,
  saveFavoriteBrushes,
  saveRecentBrushes,
} from '../utils/storage';
import { FamilyToolGlyph, resolveFamilyForTool } from './AccordionToolGlyphs';

interface QuickBrushStripProps {
  open: boolean;
  isDockVertical: boolean;
  isDockRightEdge: boolean;
  openDownward: boolean;
  activeTool: ToolType;
  activeCustomBrushId: string | null;
  color: string;
  libraries: BrushLibraryCollection[];
  onSelectBrush: (brush: BrushToolType) => void;
  onSelectCustomBrush: (preset: CustomBrushPreset) => void;
  onOpenFullLibrary: () => void;
  onClose: () => void;
}

interface QuickBrushEntry {
  id: string;
  label: string;
  baseTool: BrushToolType;
  isCustom: boolean;
  customBrush?: CustomBrushPreset;
}

const STARTER_QUICK_BRUSHES: BrushToolType[] = [
  'pencil',
  'ink',
  'water',
  'brush',
  'oil',
  'airbrush',
];

const isBuiltInBrushTool = (id: string): id is BrushToolType =>
  (BRUSH_TOOLS as string[]).includes(id);

export const QuickBrushStrip: React.FC<QuickBrushStripProps> = ({
  open,
  isDockVertical,
  isDockRightEdge,
  openDownward,
  activeTool,
  activeCustomBrushId,
  color,
  libraries,
  onSelectBrush,
  onSelectCustomBrush,
  onOpenFullLibrary,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [tab, setTab] = useState<'favorites' | 'recents'>('favorites');
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteBrushes());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentBrushes());

  // Refresh from storage whenever the quick-strip opens so pins/recents stay synced with the full library
  useEffect(() => {
    if (!open) return;
    const favs = loadFavoriteBrushes();
    const recs = loadRecentBrushes();
    setFavoriteIds(favs);
    setRecentIds(recs);
    if (favs.length === 0 && recs.length > 0) {
      setTab('recents');
    } else if (favs.length > 0) {
      setTab('favorites');
    }
  }, [open]);

  const customBrushMap = useMemo(() => {
    const map = new Map<string, CustomBrushPreset>();
    for (const lib of libraries) {
      if (!lib.customBrushes) continue;
      for (const cb of Object.values(lib.customBrushes)) {
        map.set(cb.id, cb);
      }
    }
    return map;
  }, [libraries]);

  const resolveEntry = (id: string): QuickBrushEntry | null => {
    if (isBuiltInBrushTool(id)) {
      return {
        id,
        label: TOOL_DESCRIPTIONS[id]?.label ?? id,
        baseTool: id,
        isCustom: false,
      };
    }
    const custom = customBrushMap.get(id);
    if (custom) {
      return {
        id: custom.id,
        label: custom.name,
        baseTool: custom.baseTool,
        isCustom: true,
        customBrush: custom,
      };
    }
    return null;
  };

  const favoriteEntries = useMemo(
    () =>
      favoriteIds
        .map(resolveEntry)
        .filter((e): e is QuickBrushEntry => e !== null),
    [favoriteIds, customBrushMap]
  );

  const recentEntries = useMemo(() => {
    const resolved = recentIds
      .map(resolveEntry)
      .filter((e): e is QuickBrushEntry => e !== null);
    if (resolved.length > 0) return resolved;
    return STARTER_QUICK_BRUSHES.map((b) => ({
      id: b,
      label: TOOL_DESCRIPTIONS[b]?.label ?? b,
      baseTool: b,
      isCustom: false,
    }));
  }, [recentIds, customBrushMap]);

  const displayedEntries =
    tab === 'favorites'
      ? favoriteEntries.length > 0
        ? favoriteEntries
        : STARTER_QUICK_BRUSHES.map((b) => ({
            id: b,
            label: TOOL_DESCRIPTIONS[b]?.label ?? b,
            baseTool: b,
            isCustom: false,
          }))
      : recentEntries;

  const isShowingStarterHint = tab === 'favorites' && favoriteEntries.length === 0;

  const handleTogglePin = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const exists = favoriteIds.includes(id);
    const next = exists ? favoriteIds.filter((item) => item !== id) : [id, ...favoriteIds];
    setFavoriteIds(next);
    saveFavoriteBrushes(next);
  };

  const handlePickEntry = (entry: QuickBrushEntry) => {
    const nextRecents = [entry.id, ...recentIds.filter((r) => r !== entry.id)].slice(0, 12);
    setRecentIds(nextRecents);
    saveRecentBrushes(nextRecents);
    if (entry.isCustom && entry.customBrush) {
      onSelectCustomBrush(entry.customBrush);
    } else {
      onSelectBrush(entry.baseTool);
    }
    onClose();
  };

  const panelSpring: Transition = prefersReducedMotion
    ? { duration: 0.08 }
    : { type: 'spring', stiffness: 480, damping: 32, mass: 0.7 };

  const tabSpring: Transition = prefersReducedMotion
    ? { duration: 0.08 }
    : { type: 'spring', stiffness: 520, damping: 34, mass: 0.7 };

  const positionClasses = isDockVertical
    ? isDockRightEdge
      ? 'right-full mr-2.5 top-1/2 -translate-y-1/2 w-[264px] max-w-[calc(100vw-92px)]'
      : 'left-full ml-2.5 top-1/2 -translate-y-1/2 w-[264px] max-w-[calc(100vw-92px)]'
    : openDownward
    ? 'top-full mt-2 left-1/2 -translate-x-1/2 w-[328px] sm:w-[376px] max-w-[calc(100vw-24px)]'
    : 'bottom-full mb-2 left-1/2 -translate-x-1/2 w-[328px] sm:w-[376px] max-w-[calc(100vw-24px)]';

  const enterOffset = isDockVertical
    ? { x: isDockRightEdge ? 10 : -10, y: 0 }
    : { x: 0, y: openDownward ? -10 : 12 };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-label="Quick favorite and recent brushes"
          initial={{ opacity: 0, ...enterOffset, scale: 0.94 }}
          animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
          exit={{ opacity: 0, ...enterOffset, scale: 0.94, transition: { duration: 0.11 } }}
          transition={panelSpring}
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className={`absolute ${positionClasses} z-40 rounded-2xl bg-white/96 backdrop-blur-md border border-black/12 shadow-[0_12px_32px_rgba(20,20,24,0.22)] p-2 pointer-events-auto`}
        >
          {/* Header Row: Segmented Favorites / Recents + Full Library Jump */}
          <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5">
            <LayoutGroup id="quick-brush-strip-tabs">
              <div className="inline-flex items-center p-0.5 rounded-xl bg-black/[0.05] border border-black/[0.06]">
                <button
                  type="button"
                  onClick={() => setTab('favorites')}
                  className={`relative px-2.5 py-1 rounded-[9px] text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                    tab === 'favorites' ? 'text-[#141418]' : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  {tab === 'favorites' && (
                    <motion.span
                      layoutId="quick-brush-tab-pill"
                      transition={tabSpring}
                      className="absolute inset-0 rounded-[9px] bg-white shadow-sm border border-black/8"
                    />
                  )}
                  <Star
                    className={`relative w-3 h-3 ${
                      tab === 'favorites' ? 'text-[#E85D3F] fill-[#E85D3F]' : ''
                    }`}
                  />
                  <span className="relative">Favorites</span>
                  {favoriteEntries.length > 0 && (
                    <span className="relative text-[10px] font-mono opacity-60">
                      {favoriteEntries.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('recents')}
                  className={`relative px-2.5 py-1 rounded-[9px] text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                    tab === 'recents' ? 'text-[#141418]' : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  {tab === 'recents' && (
                    <motion.span
                      layoutId="quick-brush-tab-pill"
                      transition={tabSpring}
                      className="absolute inset-0 rounded-[9px] bg-white shadow-sm border border-black/8"
                    />
                  )}
                  <Clock className="relative w-3 h-3" />
                  <span className="relative">Recents</span>
                </button>
              </div>
            </LayoutGroup>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullLibrary();
              }}
              className="h-7 px-2.5 rounded-xl text-[11px] font-semibold text-[#141418] bg-black/[0.045] hover:bg-black/[0.08] active:scale-95 transition flex items-center gap-1 shrink-0"
            >
              <Library className="w-3.5 h-3.5 text-[#E85D3F]" />
              <span>Library</span>
            </button>
          </div>

          {isShowingStarterHint && (
            <p className="text-[10.5px] text-[#6B6B76] px-1 mb-1">
              Tap ★ on any brush below to pin your go-to favorites.
            </p>
          )}

          {/* Scrollable Quick Brush Chips */}
          <div className="flex items-stretch gap-1.5 overflow-x-auto overscroll-x-contain touch-pan-x pb-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            {displayedEntries.map((entry) => {
              const isSelected = entry.isCustom
                ? activeCustomBrushId === entry.id
                : !activeCustomBrushId && activeTool === entry.baseTool;
              const isPinned = favoriteIds.includes(entry.id);
              const family = resolveFamilyForTool(entry.baseTool, entry.label, entry.isCustom);

              return (
                <div
                  key={entry.id}
                  className="relative shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => handlePickEntry(entry)}
                    title={entry.label}
                    className={`group w-[90px] h-full pt-2 pb-1.5 px-1.5 rounded-xl border flex flex-col items-center justify-start gap-1 transition active:scale-95 touch-manipulation ${
                      isSelected
                        ? 'bg-[#E85D3F]/[0.09] border-[#E85D3F]/55 shadow-sm'
                        : 'bg-[#F8F8FA] hover:bg-[#F1F1F5] border-black/8'
                    }`}
                  >
                    <FamilyToolGlyph
                      family={family}
                      active={isSelected}
                      accentColor={isSelected ? color : undefined}
                      className="w-[24px] h-[34px] shrink-0 pointer-events-none"
                    />
                    <span
                      className={`w-full text-center text-[10.5px] leading-[1.18] line-clamp-2 break-words font-medium ${
                        isSelected ? 'text-[#C84023] font-semibold' : 'text-[#141418]'
                      }`}
                    >
                      {entry.label}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label={isPinned ? `Unpin ${entry.label}` : `Pin ${entry.label} to favorites`}
                    title={isPinned ? 'Remove from Favorites' : 'Pin to Favorites'}
                    onClick={(e) => handleTogglePin(entry.id, e)}
                    className={`absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center transition active:scale-90 ${
                      isPinned
                        ? 'text-[#E85D3F]'
                        : 'text-[#8E8E98] hover:text-[#141418]'
                    }`}
                  >
                    <Star className={`w-2.5 h-2.5 ${isPinned ? 'fill-current' : ''}`} />
                  </button>
                </div>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
