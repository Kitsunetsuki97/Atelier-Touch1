import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

export interface TimelapseFrame {
  id: number;
  dataUrl: string;
  timestamp: number;
}

export interface ExportedVideoResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  mimeType: string;
  encoder: 'webcodecs-mp4' | 'mediarecorder-mp4' | 'mediarecorder-webm';
}

const MAX_TIMELAPSE_FRAMES = 320;
const MAX_FRAME_EDGE = 960;

export class TimelapseRecorder {
  private frames: TimelapseFrame[] = [];
  private nextId = 1;
  private scratchCanvas: HTMLCanvasElement | null = null;
  private lastCaptureAt = 0;

  getFrames(): TimelapseFrame[] {
    return this.frames;
  }

  getCount(): number {
    return this.frames.length;
  }

  clear(): void {
    this.frames = [];
    this.lastCaptureAt = 0;
  }

  canCapture(force = false): boolean {
    if (force) return true;
    return Date.now() - this.lastCaptureAt >= 450;
  }

  /**
   * Captures a flattened snapshot of the artwork into the time-lapse buffer.
   * Throttles rapid bursts and thins older frames smoothly if the cap is exceeded.
   */
  captureFromCanvas(source: HTMLCanvasElement, force = false): number {
    const now = Date.now();
    if (!force && now - this.lastCaptureAt < 450) {
      return this.frames.length;
    }
    this.lastCaptureAt = now;

    const srcW = Math.max(1, source.width);
    const srcH = Math.max(1, source.height);
    const scale = Math.min(1, MAX_FRAME_EDGE / Math.max(srcW, srcH));
    const dstW = Math.max(16, Math.round(srcW * scale));
    const dstH = Math.max(16, Math.round(srcH * scale));

    if (!this.scratchCanvas) {
      this.scratchCanvas = document.createElement('canvas');
    }
    if (this.scratchCanvas.width !== dstW || this.scratchCanvas.height !== dstH) {
      this.scratchCanvas.width = dstW;
      this.scratchCanvas.height = dstH;
    }

    const ctx = this.scratchCanvas.getContext('2d');
    if (!ctx) return this.frames.length;
    ctx.clearRect(0, 0, dstW, dstH);
    ctx.drawImage(source, 0, 0, dstW, dstH);

    const dataUrl = this.scratchCanvas.toDataURL('image/jpeg', 0.8);
    // Avoid recording identical consecutive frames
    if (this.frames.length > 0 && this.frames[this.frames.length - 1].dataUrl === dataUrl) {
      return this.frames.length;
    }

    this.frames.push({
      id: this.nextId++,
      dataUrl,
      timestamp: now,
    });

    // If over cap, drop every second frame from the older half to keep full process history
    if (this.frames.length > MAX_TIMELAPSE_FRAMES) {
      const thinned: TimelapseFrame[] = [];
      const split = Math.floor(this.frames.length * 0.6);
      for (let i = 0; i < this.frames.length; i++) {
        if (i === 0 || i >= split || i % 2 === 0) {
          thinned.push(this.frames[i]);
        }
      }
      this.frames = thinned;
    }

    return this.frames.length;
  }
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode frame image'));
    img.src = src;
  });
}

function toEvenDimension(value: number): number {
  const clamped = Math.max(64, Math.round(value));
  return clamped % 2 === 0 ? clamped : clamped + 1;
}

async function tryExportWithWebCodecsMp4(
  frameDataUrls: string[],
  width: number,
  height: number,
  fps: number,
  onProgress?: (ratio: number) => void,
  holdLastFrameMs = 0
): Promise<ExportedVideoResult | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  const encW = toEvenDimension(width);
  const encH = toEvenDimension(height);
  const safeFps = Math.max(1, Math.min(60, Math.round(fps)));
  const bitrate = Math.min(6_000_000, Math.max(1_500_000, encW * encH * 4));

  const codecCandidates = ['avc1.42001f', 'avc1.4d001f', 'avc1.64001f', 'avc1.42E01E'];
  let chosenConfig: VideoEncoderConfig | null = null;
  for (const codec of codecCandidates) {
    const candidate: VideoEncoderConfig = {
      codec,
      width: encW,
      height: encH,
      bitrate,
      framerate: safeFps,
      avc: { format: 'avc' },
    };
    try {
      const support = await VideoEncoder.isConfigSupported(candidate);
      if (support.supported) {
        chosenConfig = support.config ?? candidate;
        break;
      }
    } catch {
      // Try next H.264 profile
    }
  }

  if (!chosenConfig) return null;

  const canvas = document.createElement('canvas');
  canvas.width = encW;
  canvas.height = encH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: encW,
      height: encH,
    },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encodeError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  try {
    encoder.configure(chosenConfig);

    const frameDurationUs = Math.round(1_000_000 / safeFps);
    const extraHoldFrames =
      holdLastFrameMs > 0 ? Math.min(30, Math.max(0, Math.round((holdLastFrameMs / 1000) * safeFps))) : 0;
    const totalFrames = frameDataUrls.length + extraHoldFrames;
    const keyframeEvery = Math.max(1, safeFps * 2);

    let lastImg: HTMLImageElement | null = null;

    for (let i = 0; i < totalFrames; i++) {
      if (encodeError) throw encodeError;

      if (i < frameDataUrls.length) {
        lastImg = await loadImageElement(frameDataUrls[i]);
        ctx.fillStyle = '#0D0D10';
        ctx.fillRect(0, 0, encW, encH);
        ctx.drawImage(lastImg, 0, 0, encW, encH);
      }

      while (encoder.encodeQueueSize > 8) {
        await new Promise((r) => window.setTimeout(r, 4));
      }

      const vf = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      try {
        encoder.encode(vf, { keyFrame: i === 0 || i % keyframeEvery === 0 });
      } finally {
        vf.close();
      }

      onProgress?.((i + 1) / totalFrames);
    }

    await encoder.flush();
    if (encodeError) throw encodeError;
    encoder.close();
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    if (blob.size < 256) return null;

    return {
      blob,
      extension: 'mp4',
      mimeType: 'video/mp4',
      encoder: 'webcodecs-mp4',
    };
  } catch {
    try {
      if (encoder.state !== 'closed') encoder.close();
    } catch {
      // ignore cleanup errors
    }
    return null;
  }
}

/**
 * Exports a sequence of image data URLs (time-lapse or animation frames) to a social-ready
 * H.264 `.mp4` via WebCodecs + mp4-muxer, falling back smoothly to MediaRecorder MP4/WebM
 * on older engines without WebCodecs support.
 */
export async function exportFramesToVideo(
  frameDataUrls: string[],
  width: number,
  height: number,
  fps: number,
  onProgress?: (ratio: number) => void,
  options?: { holdLastFrameMs?: number }
): Promise<ExportedVideoResult> {
  if (frameDataUrls.length === 0) {
    throw new Error('No frames available to export.');
  }

  const holdLastFrameMs = options?.holdLastFrameMs ?? 0;

  // 1. Preferred universal path: Hardware/software WebCodecs H.264 -> fast-start .mp4
  const mp4Result = await tryExportWithWebCodecsMp4(
    frameDataUrls,
    width,
    height,
    fps,
    onProgress,
    holdLastFrameMs
  );
  if (mp4Result) {
    return mp4Result;
  }

  // 2. Fallback path: MediaRecorder (prefer MP4 container when supported, else WebM)
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video export is not supported in this browser.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = toEvenDimension(width);
  canvas.height = toEvenDimension(height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize export canvas.');

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mimeType =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
  const isMp4 = mimeType.startsWith('video/mp4');

  const stream = canvas.captureStream(Math.max(1, fps));
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 4_000_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('MediaRecorder failed during export.'));
  });

  recorder.start();
  const frameDelayMs = Math.max(20, Math.round(1000 / Math.max(1, fps)));

  for (let i = 0; i < frameDataUrls.length; i++) {
    const img = await loadImageElement(frameDataUrls[i]);
    ctx.fillStyle = '#0D0D10';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    onProgress?.((i + 1) / frameDataUrls.length);
    await new Promise((r) => window.setTimeout(r, frameDelayMs));
  }

  if (holdLastFrameMs > 0) {
    await new Promise((r) => window.setTimeout(r, Math.min(900, holdLastFrameMs)));
  }
  recorder.stop();

  const blob = await finished;
  return {
    blob,
    extension: isMp4 ? 'mp4' : 'webm',
    mimeType,
    encoder: isMp4 ? 'mediarecorder-mp4' : 'mediarecorder-webm',
  };
}

/**
 * Legacy helper kept for compatibility; exports video blob via `exportFramesToVideo`.
 */
export async function exportFramesToWebM(
  frameDataUrls: string[],
  width: number,
  height: number,
  fps: number,
  onProgress?: (ratio: number) => void
): Promise<Blob> {
  const result = await exportFramesToVideo(frameDataUrls, width, height, fps, onProgress, {
    holdLastFrameMs: 750,
  });
  return result.blob;
}
