import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Dices,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  pickRandomPrompt,
  SKETCH_PROMPT_CATEGORIES,
  SketchPromptCard,
  SketchPromptCategory,
} from '../utils/sketchPrompts';
import { describeColor } from '../utils/colorNames';

export interface ActiveSketchSession {
  prompt: SketchPromptCard;
  durationSec: number; // 0 = untimed reminder only
  remainingSec: number;
  running: boolean;
  completed: boolean;
}

interface SketchSparkModalProps {
  open: boolean;
  activeSession: ActiveSketchSession | null;
  onClose: () => void;
  onPickColor: (hex: string) => void;
  onLoadPalette: (colors: string[], paletteName: string) => void;
  onStartSession: (prompt: SketchPromptCard, durationMinutes: number) => void;
  onClearSession: () => void;
}

const TIMER_PRESETS = [
  { minutes: 0, label: 'No Timer' },
  { minutes: 2, label: '2 min' },
  { minutes: 5, label: '5 min' },
  { minutes: 10, label: '10 min' },
  { minutes: 15, label: '15 min' },
];

export function formatTimerClock(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function playGentleStudioChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 warm acoustic triad
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.7);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1400);
  } catch {
    // Audio playback optional if blocked by browser policy
  }
}

export const SketchSparkModal: React.FC<SketchSparkModalProps> = ({
  open,
  activeSession,
  onClose,
  onPickColor,
  onLoadPalette,
  onStartSession,
  onClearSession,
}) => {
  const [category, setCategory] = useState<SketchPromptCategory>('all');
  const [card, setCard] = useState<SketchPromptCard>(() => pickRandomPrompt('all'));
  const [timerMinutes, setTimerMinutes] = useState<number>(5);
  const [paletteLoaded, setPaletteLoaded] = useState<boolean>(false);
  const [rollTick, setRollTick] = useState<number>(0);

  // Sync modal to active session card when reopened while a sketch is underway
  useEffect(() => {
    if (open && activeSession) {
      setCard(activeSession.prompt);
      setTimerMinutes(Math.round(activeSession.durationSec / 60));
    }
    if (open) {
      setPaletteLoaded(false);
    }
  }, [open, activeSession]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleRoll = (nextCategory: SketchPromptCategory = category) => {
    const next = pickRandomPrompt(nextCategory, card.id);
    setCard(next);
    setTimerMinutes(next.suggestedMinutes);
    setPaletteLoaded(false);
    setRollTick((n) => n + 1);
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-4 bg-black/50 backdrop-blur-[3px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('bottom')}
        role="dialog"
        aria-label="Sketch Spark drawing prompts and mood palettes"
        onPointerDown={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] max-h-[80dvh] rounded-3xl bg-white/96 backdrop-blur-2xl border border-black/12 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 border-b border-black/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-full bg-[#E85D3F]/14 text-[#C84023] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#141418] tracking-tight truncate">
                Sketch Spark
              </h2>
              <p className="text-[11px] text-[#52525E] truncate">
                Art prompts, mood palettes &amp; warm-up timer
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Sketch Spark"
            className="w-9 h-9 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 space-y-4 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          {/* Category Filter Strip */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {SKETCH_PROMPT_CATEGORIES.map((cat) => {
              const selected = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategory(cat.id);
                    handleRoll(cat.id);
                  }}
                  className={`min-h-[36px] px-3 rounded-full text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'bg-black/[0.06] text-[#3C3C46] hover:bg-black/[0.12] hover:text-[#141418]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Prompt Card */}
          <motion.div
            key={`${card.id}-${rollTick}`}
            initial={{ opacity: 0.5, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="rounded-2xl bg-[#F6F7F9] border border-black/10 p-4 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-semibold text-[#141418] leading-snug">
                {card.title}
              </h3>
              <button
                type="button"
                onClick={() => handleRoll()}
                aria-label="Roll another drawing prompt"
                className="min-h-[36px] px-3 rounded-full bg-white border border-black/10 hover:bg-black/[0.05] text-xs font-semibold text-[#141418] flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap shrink-0"
              >
                <Dices className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Shuffle</span>
              </button>
            </div>

            <p className="text-[13px] leading-relaxed text-[#3C3C46]">{card.prompt}</p>

            <p className="pt-1.5 border-t border-black/10 text-[11.5px] leading-relaxed text-[#52525E]">
              <span className="font-semibold text-[#9A5B13]">Studio tip:</span> {card.tip}
            </p>
          </motion.div>

          {/* Curated 5-Color Mood Palette */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141418] min-w-0">
                <Palette className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
                <span className="truncate">{card.paletteName} Palette</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onLoadPalette([...card.palette], card.paletteName);
                  setPaletteLoaded(true);
                }}
                className={`min-h-[34px] px-3 rounded-full text-[11px] font-semibold flex items-center gap-1 transition active:scale-95 whitespace-nowrap shrink-0 ${
                  paletteLoaded
                    ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/40'
                    : 'bg-black/[0.06] hover:bg-black/[0.12] text-[#141418]'
                }`}
              >
                {paletteLoaded ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Added to Swatches</span>
                  </>
                ) : (
                  <span>Add Palette</span>
                )}
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {card.palette.map((hex) => {
                const info = describeColor(hex);
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      onPickColor(hex);
                    }}
                    title={`Pick ${info.name} (${hex})`}
                    aria-label={`Pick ${info.name} (${hex})`}
                    className="group flex flex-col items-center gap-1 focus:outline-none"
                  >
                    <span
                      className="w-full h-11 rounded-xl border border-black/15 group-hover:scale-105 group-active:scale-95 transition shadow-sm"
                      style={{ backgroundColor: hex }}
                    />
                    <span className="text-[10px] text-[#52525E] truncate max-w-full">
                      {info.name.split(' ').slice(-1)[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Warm-Up Timer */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#141418] flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>Warm-Up Timer</span>
              </span>
              <span className="text-[11px] text-[#646472]">Optional gentle chime</span>
            </div>

            <div className="grid grid-cols-5 gap-1 p-1 rounded-2xl bg-[#EEF0F4] border border-black/10">
              {TIMER_PRESETS.map((preset) => {
                const active = timerMinutes === preset.minutes;
                return (
                  <button
                    key={preset.minutes}
                    type="button"
                    onClick={() => setTimerMinutes(preset.minutes)}
                    className={`min-h-[38px] rounded-xl text-[11px] font-semibold transition whitespace-nowrap ${
                      active
                        ? 'bg-[#E85D3F] text-white shadow-sm'
                        : 'text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sticky Bottom CTA */}
        <div className="px-4 py-3 border-t border-black/10 flex items-center gap-2 shrink-0 bg-[#F6F7F9]">
          {activeSession && (
            <button
              type="button"
              onClick={() => {
                onClearSession();
                onClose();
              }}
              className="min-h-[44px] px-3.5 rounded-full bg-black/[0.07] hover:bg-black/[0.14] text-xs font-semibold text-[#3C3C46] hover:text-[#141418] transition whitespace-nowrap shrink-0"
            >
              End Current
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onLoadPalette([...card.palette], card.paletteName);
              onStartSession(card, timerMinutes);
              onClose();
            }}
            className="flex-1 min-h-[44px] px-4 rounded-full bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98] whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-white shrink-0" />
            <span>
              {timerMinutes > 0 ? `Start ${timerMinutes}m Sketch` : 'Pin Prompt & Draw'}
            </span>
          </button>
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};

interface SketchTimerPillProps {
  session: ActiveSketchSession;
  insetLeft?: number;
  insetRight?: number;
  onToggleRun: () => void;
  onResetTimer: () => void;
  onOpenModal: () => void;
  onDismiss: () => void;
}

/** Whisper-quiet floating warm-up timer & prompt reminder pill that stays clear of the canvas. */
export const SketchTimerPill: React.FC<SketchTimerPillProps> = ({
  session,
  insetLeft = 0,
  insetRight = 0,
  onToggleRun,
  onResetTimer,
  onOpenModal,
  onDismiss,
}) => {
  const chimePlayedRef = useRef(false);

  useEffect(() => {
    if (session.completed && !chimePlayedRef.current) {
      chimePlayedRef.current = true;
      playGentleStudioChime();
    } else if (!session.completed) {
      chimePlayedRef.current = false;
    }
  }, [session.completed]);

  const hasTimer = session.durationSec > 0;

  return (
    <div
      data-studio-toolbar=""
      onPointerDown={(e) => e.stopPropagation()}
      style={
        insetLeft > 0 || insetRight > 0
          ? {
              left: `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)`,
              maxWidth: `calc(100vw - ${insetLeft + insetRight + 20}px)`,
            }
          : undefined
      }
      className={`fixed top-[calc(58px+env(safe-area-inset-top,0px))] sm:top-[calc(64px+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-20px)] flex items-center gap-1 px-1.5 py-1 rounded-full backdrop-blur-xl border shadow-xl transition ${
        session.completed
          ? 'bg-[#FFF1EC]/95 border-[#E85D3F]/75 text-[#9C2F18]'
          : 'bg-white/92 border-black/12 text-[#141418]'
      }`}
    >
      <button
        type="button"
        onClick={onOpenModal}
        title="View Sketch Spark prompt & palette"
        className="h-8 px-2.5 rounded-full hover:bg-black/[0.06] flex items-center gap-1.5 text-[11px] font-semibold min-w-0 transition"
      >
        <Sparkles className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
        <span className="truncate max-w-[125px] sm:max-w-[200px]">{session.prompt.title}</span>
      </button>

      {hasTimer && (
        <>
          <span className="w-px h-4 bg-black/12 shrink-0" aria-hidden="true" />
          <span
            className={`px-1.5 text-[11.5px] font-mono tabular-nums font-semibold shrink-0 ${
              session.completed ? 'text-[#C84023]' : 'text-[#141418]'
            }`}
          >
            {session.completed ? 'Time!' : formatTimerClock(session.remainingSec)}
          </span>
          {!session.completed ? (
            <button
              type="button"
              onClick={onToggleRun}
              aria-label={session.running ? 'Pause sketch timer' : 'Resume sketch timer'}
              title={session.running ? 'Pause timer' : 'Resume timer'}
              className="w-8 h-8 rounded-full hover:bg-black/[0.06] flex items-center justify-center text-[#3C3C46] transition shrink-0"
            >
              {session.running ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onResetTimer}
              aria-label="Restart sketch timer"
              title="Restart timer"
              className="w-8 h-8 rounded-full hover:bg-black/[0.06] flex items-center justify-center text-[#C84023] transition shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </>
      )}

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss sketch prompt reminder"
        title="Dismiss"
        className="w-7 h-7 rounded-full hover:bg-black/[0.06] text-[#646472] hover:text-[#141418] flex items-center justify-center transition shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
