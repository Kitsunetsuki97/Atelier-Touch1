/**
 * In-App-Only Screen Capture for Atelier Touch Feedback.
 *
 * Strictly renders ONLY Atelier Touch's own canvas surface (live viewport or full artwork)
 * with an optional compact diagnostic header bar and optional user spotlight highlight pin.
 * Never invokes getDisplayMedia, OS screenshot APIs, or external file inputs.
 */

export interface AppCaptureSpotlight {
  /** Normalized X coordinate (0..1) inside the captured image */
  x: number;
  /** Normalized Y coordinate (0..1) inside the captured image */
  y: number;
}

export interface InAppCaptureMetadata {
  toolLabel: string;
  zoomPercent: number;
  deviceLabel: string;
  canvasWidth: number;
  canvasHeight: number;
  darkMode: boolean;
}

export interface InAppCaptureResult {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
}

const MAX_CAPTURE_DATA_URL_LENGTH = 205000;

function encodeBoundedCanvas(canvas: HTMLCanvasElement): string {
  const formats: Array<{ mime: 'image/webp' | 'image/jpeg'; qualities: number[] }> = [
    { mime: 'image/webp', qualities: [0.82, 0.72, 0.6, 0.48, 0.36] },
    { mime: 'image/jpeg', qualities: [0.8, 0.68, 0.56, 0.44, 0.34] },
  ];

  for (const { mime, qualities } of formats) {
    for (const q of qualities) {
      const url = canvas.toDataURL(mime, q);
      // Skip unsupported mime fallback where browser silently emits image/png
      if (!url.startsWith(`data:${mime};base64,`)) break;
      if (url.length <= MAX_CAPTURE_DATA_URL_LENGTH) {
        return url;
      }
    }
  }

  // Final guaranteed-small JPEG fallback
  const tiny = document.createElement('canvas');
  const scale = 0.65;
  tiny.width = Math.max(240, Math.round(canvas.width * scale));
  tiny.height = Math.max(160, Math.round(canvas.height * scale));
  const tctx = tiny.getContext('2d');
  if (tctx) {
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(canvas, 0, 0, tiny.width, tiny.height);
    const out = tiny.toDataURL('image/jpeg', 0.55);
    tiny.width = 0;
    tiny.height = 0;
    if (out.length <= MAX_CAPTURE_DATA_URL_LENGTH) {
      return out;
    }
  }
  return '';
}

/**
 * Captures ONLY the live Atelier Touch canvas surface (viewport display canvas or flattened
 * artwork canvas) and composites an in-app header strip + optional user spotlight ring.
 */
export function captureAtelierInAppCanvas(
  sourceCanvas: HTMLCanvasElement | null,
  meta: InAppCaptureMetadata,
  spotlight?: AppCaptureSpotlight | null
): InAppCaptureResult | null {
  if (!sourceCanvas || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) {
    return null;
  }

  const maxDim = 960;
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const drawW = Math.max(280, Math.round(srcW * scale));
  const drawH = Math.max(180, Math.round(srcH * scale));
  const headerH = 34;

  const out = document.createElement('canvas');
  out.width = drawW;
  out.height = drawH + headerH;
  const ctx = out.getContext('2d');
  if (!ctx) {
    out.width = 0;
    out.height = 0;
    return null;
  }

  // Studio backdrop behind canvas
  ctx.fillStyle = meta.darkMode ? '#18181b' : '#f4f4f5';
  ctx.fillRect(0, 0, out.width, out.height);

  // Subtle in-app header bar (strictly Atelier Touch context)
  ctx.fillStyle = meta.darkMode ? '#111114' : '#ffffff';
  ctx.fillRect(0, 0, out.width, headerH);
  ctx.fillStyle = meta.darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(24,24,27,0.08)';
  ctx.fillRect(0, headerH - 1, out.width, 1);

  ctx.font = '600 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = meta.darkMode ? '#f4f4f5' : '#18181b';
  ctx.fillText('Atelier Touch · In-App Capture', 12, headerH / 2);

  const rightSummary = `${meta.toolLabel} · ${meta.zoomPercent}% · ${meta.canvasWidth}×${meta.canvasHeight} · ${meta.deviceLabel}`;
  ctx.font = '500 10px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillStyle = meta.darkMode ? '#a1a1aa' : '#52525b';
  ctx.textAlign = 'right';
  ctx.fillText(rightSummary.slice(0, 72), out.width - 12, headerH / 2);
  ctx.textAlign = 'left';

  // Draw the live Atelier Touch canvas
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, srcW, srcH, 0, headerH, drawW, drawH);

  // Optional user-placed spotlight ring inside the app capture
  if (spotlight) {
    const sx = Math.max(0.03, Math.min(0.97, spotlight.x)) * drawW;
    const sy = headerH + Math.max(0.03, Math.min(0.97, spotlight.y)) * drawH;
    const radius = Math.max(22, Math.min(44, Math.round(Math.min(drawW, drawH) * 0.08)));

    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx, sy, radius - 2, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ef4444';
    ctx.stroke();
    ctx.restore();
  }

  const dataUrl = encodeBoundedCanvas(out);
  const width = out.width;
  const height = out.height;
  out.width = 0;
  out.height = 0;

  if (!dataUrl) return null;
  return {
    dataUrl,
    width,
    height,
    bytes: dataUrl.length,
  };
}
