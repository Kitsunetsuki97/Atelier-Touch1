import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Film,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Trash2,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { TimelapseFrame, exportFramesToVideo } from '../utils/timelapseRecorder';

interface TimelapseModalProps {
  open: boolean;
  frames: TimelapseFrame[];
  recordingEnabled: boolean;
  artworkTitle: string;
  canvasWidth: number;
  canvasHeight: number;
  onToggleRecording: () => void;
  onCaptureSnapshotNow: () => void;
  onClearRecording: () => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

const SPEED_PRESETS = [
  { label: '1×', fps: 6 },
  { label: '2×', fps: 12 },
  { label: '4×', fps: 24 },
  { label: '8×', fps: 36 },
] as const;

export const TimelapseModal: React.FC<TimelapseModalProps> = ({
  open,
  frames,
  recordingEnabled,
  artworkTitle,
  canvasWidth,
  canvasHeight,
  onToggleRecording,
  onCaptureSnapshotNow,
  onClearRecording,
  onNotify,
  onClose,
}) => {
  const [frameIndex, setFrameIndex] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [fps, setFps] = useState<number>(12);
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setPlaying(false);
      return;
    }
    if (frames.length > 0) {
      setFrameIndex(0);
      setPlaying(frames.length > 1);
    } else {
      setFrameIndex(0);
      setPlaying(false);
    }
  }, [open, frames.length]);

  useEffect(() => {
    if (!open || !playing || frames.length <= 1) return;
    const delay = Math.max(25, Math.round(1000 / fps));
    timerRef.current = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev + 1 >= frames.length) {
          setPlaying(false);
          return frames.length - 1;
        }
        return prev + 1;
      });
    }, delay);
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [open, playing, fps, frames.length]);

  if (!open) return null;

  const safeIdx = Math.min(frameIndex, Math.max(0, frames.length - 1));
  const currentFrame = frames[safeIdx];

  const handleTogglePlay = () => {
    if (frames.length <= 1) return;
    if (!playing && safeIdx >= frames.length - 1) {
      setFrameIndex(0);
    }
    setPlaying((p) => !p);
  };

  const handleExportVideo = async () => {
    if (frames.length === 0 || exporting) return;
    setPlaying(false);
    setExporting(true);
    setExportProgress(0);
    try {
      const scale = Math.min(1, 960 / Math.max(1, canvasWidth, canvasHeight));
      const exportW = Math.max(128, Math.round(canvasWidth * scale));
      const exportH = Math.max(128, Math.round(canvasHeight * scale));
      const result = await exportFramesToVideo(
        frames.map((f) => f.dataUrl),
        exportW,
        exportH,
        fps,
        (ratio) => setExportProgress(Math.round(ratio * 100)),
        { holdLastFrameMs: 750 }
      );
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      const slug = (artworkTitle || 'atelier-timelapse')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      a.href = url;
      a.download = `${slug || 'atelier'}-timelapse.${result.extension}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotify(`Time-lapse video exported (.${result.extension})`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to export time-lapse video');
    } finally {
      setExporting(false);
      setExportProgress(0);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-md flex items-center justify-center p-4"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Time-Lapse Replay"
        className="w-full max-w-3xl max-h-[86dvh] rounded-2xl bg-white border border-black/12 shadow-2xl flex flex-col overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-black/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Film className="w-5 h-5 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#141418] truncate">
                Time-Lapse Replay
              </h2>
              <p className="text-xs text-[#52525E] truncate">
                {frames.length} captured step{frames.length === 1 ? '' : 's'} ·{' '}
                {recordingEnabled ? 'Auto-recording strokes' : 'Recording paused'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleRecording}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                recordingEnabled
                  ? 'bg-[#E85D3F]/14 text-[#C84023] border border-[#E85D3F]/45'
                  : 'bg-black/[0.06] text-[#52525E] hover:text-[#141418]'
              }`}
            >
              {recordingEnabled ? (
                <Video className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <VideoOff className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{recordingEnabled ? 'Recording' : 'Paused'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Time-Lapse Replay"
              className="w-10 h-10 rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] flex items-center justify-center transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Replay Stage */}
        <div className="flex-1 min-h-[260px] bg-[#ECEFF3] p-4 flex items-center justify-center overflow-hidden">
          {currentFrame ? (
            <img
              data-keep-light=""
              src={currentFrame.dataUrl}
              alt={`Time-lapse step ${safeIdx + 1}`}
              className="max-w-full max-h-[52dvh] rounded-lg shadow-xl object-contain border border-black/10 bg-white"
            />
          ) : (
            <div className="text-center space-y-3 max-w-xs">
              <Film className="w-10 h-10 text-[#787886] mx-auto" />
              <p className="text-sm text-[#141418]">No strokes recorded yet</p>
              <p className="text-xs text-[#52525E]">
                Draw on the canvas with recording enabled, or capture the current state now.
              </p>
              <button
                type="button"
                onClick={onCaptureSnapshotNow}
                className="min-h-[40px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold transition"
              >
                Capture Current Canvas
              </button>
            </div>
          )}
        </div>

        {/* Scrubber & Transport Controls */}
        <div className="px-5 py-4 bg-[#F6F7F9] border-t border-black/10 space-y-3">
          {frames.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono tabular-nums text-[#3C3C46] w-16 shrink-0">
                {safeIdx + 1} / {frames.length}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0, frames.length - 1)}
                value={safeIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setFrameIndex(Number(e.target.value));
                }}
                aria-label="Scrub time-lapse timeline"
                className="flex-1 studio-slider h-7"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Playback buttons */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={frames.length === 0}
                onClick={() => {
                  setPlaying(false);
                  setFrameIndex(0);
                }}
                aria-label="Restart replay"
                title="Restart"
                className="w-10 h-10 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] disabled:opacity-35 text-[#141418] flex items-center justify-center transition"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safeIdx <= 0}
                onClick={() => {
                  setPlaying(false);
                  setFrameIndex((i) => Math.max(0, i - 1));
                }}
                aria-label="Previous step"
                title="Step back"
                className="w-10 h-10 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] disabled:opacity-35 text-[#141418] flex items-center justify-center transition"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={frames.length <= 1}
                onClick={handleTogglePlay}
                aria-label={playing ? 'Pause replay' : 'Play replay'}
                className="min-h-[40px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                disabled={safeIdx >= frames.length - 1}
                onClick={() => {
                  setPlaying(false);
                  setFrameIndex((i) => Math.min(frames.length - 1, i + 1));
                }}
                aria-label="Next step"
                title="Step forward"
                className="w-10 h-10 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] disabled:opacity-35 text-[#141418] flex items-center justify-center transition"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            {/* Speed segmented buttons */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF0F4] border border-black/10">
              {SPEED_PRESETS.map((sp) => (
                <button
                  key={sp.label}
                  type="button"
                  onClick={() => setFps(sp.fps)}
                  className={`h-8 px-2.5 rounded-lg text-xs font-mono tabular-nums font-medium transition ${
                    fps === sp.fps
                      ? 'bg-[#141418] text-white'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>

            {/* Export & Clear */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={frames.length === 0 || exporting}
                onClick={onClearRecording}
                aria-label="Clear time-lapse recording"
                title="Clear recording"
                className="w-10 h-10 rounded-xl bg-black/[0.06] hover:bg-[#DC2626]/12 text-[#52525E] hover:text-[#DC2626] disabled:opacity-35 flex items-center justify-center transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={frames.length === 0 || exporting}
                onClick={() => void handleExportVideo()}
                className="min-h-[40px] px-4 rounded-xl bg-[#141418] hover:bg-[#27272E] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-[#E85D3F]" />
                <span>{exporting ? `Exporting ${exportProgress}%` : 'Export MP4'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
