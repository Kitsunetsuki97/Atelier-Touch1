import React from 'react';
import { Pause, Play, SkipForward, Square } from 'lucide-react';
import { ReferenceMode } from '../types/studio';

interface PoseSessionTimerBarProps {
  remainingSeconds: number;
  totalSeconds: number;
  paused: boolean;
  mode: ReferenceMode;
  loadingNext: boolean;
  onTogglePause: () => void;
  onNextPose: () => void;
  onStopSession: () => void;
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const PoseSessionTimerBar: React.FC<PoseSessionTimerBarProps> = ({
  remainingSeconds,
  totalSeconds,
  paused,
  mode,
  loadingNext,
  onTogglePause,
  onNextPose,
  onStopSession,
}) => {
  const pct = totalSeconds > 0 ? Math.max(0, Math.min(100, (remainingSeconds / totalSeconds) * 100)) : 0;

  return (
    <div
      className="fixed top-16 left-1/2 -translate-x-1/2 z-30 rounded-2xl bg-white/95 backdrop-blur-xl border border-black/12 shadow-lg px-3 py-1.5 flex items-center gap-2.5 select-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col min-w-[68px]">
        <div className="flex items-center justify-between gap-2 text-[10px] font-medium text-[#646472]">
          <span className="whitespace-nowrap">{mode === 'trace' ? 'Trace Study' : 'Pose Study'}</span>
        </div>
        <div className="text-sm font-mono font-semibold tabular-nums text-[#141418] leading-tight">
          {formatSeconds(remainingSeconds)}
        </div>
        <div className="w-full h-1 rounded-full bg-black/10 overflow-hidden mt-0.5">
          <div
            className="h-full bg-[#E85D3F] transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onTogglePause}
          aria-label={paused ? 'Resume pose timer' : 'Pause pose timer'}
          className="min-h-[36px] min-w-[36px] rounded-xl bg-[#F6F7F9] hover:bg-black/[0.06] border border-black/10 text-[#141418] flex items-center justify-center transition"
        >
          {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          disabled={loadingNext}
          onClick={onNextPose}
          aria-label="Next pose"
          className="min-h-[36px] px-2.5 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap transition disabled:opacity-60"
        >
          <SkipForward className="w-3.5 h-3.5" />
          <span>Next</span>
        </button>
        <button
          type="button"
          onClick={onStopSession}
          aria-label="End timed pose session"
          className="min-h-[36px] min-w-[36px] rounded-xl bg-[#F6F7F9] hover:bg-[#E85D3F]/14 border border-black/10 text-[#646472] hover:text-[#C84023] flex items-center justify-center transition"
        >
          <Square className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
