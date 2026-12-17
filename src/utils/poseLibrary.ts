import {
  OnlinePoseItem,
  PoseModelAttire,
  PoseModelGender,
  PoseModelSettings,
  PoseSourceId,
  PoseSubjectFocus,
  PoseTimerSeconds,
} from '../types/studio';

export const DEFAULT_POSE_MODEL_SETTINGS: PoseModelSettings = {
  source: 'all',
  gender: 'all',
  attire: 'all',
  subject: 'full_body',
  query: '',
  timerSeconds: 0,
  grayscale: false,
  flipX: false,
  tracePlacement: 'under',
};

export const POSE_SOURCE_OPTIONS: { id: PoseSourceId; label: string; hint: string }[] = [
  { id: 'all', label: 'All Archives', hint: 'Combined live pose & model streams' },
  { id: 'posemaniacs', label: 'Posemaniacs 3D', hint: '3D anatomy & ecorché figures' },
  { id: 'openverse', label: 'Openverse Models', hint: 'Creative Commons pose photos' },
  { id: 'commons', label: 'Wikimedia Studio', hint: 'Portraits, ballet & gestures' },
  { id: 'museum', label: 'Classical Study', hint: 'Museum sculpture & anatomy' },
];

export const POSE_GENDER_OPTIONS: { id: PoseModelGender; label: string }[] = [
  { id: 'all', label: 'All Models' },
  { id: 'female', label: 'Female' },
  { id: 'male', label: 'Male' },
  { id: 'unisex', label: 'Unisex / Mix' },
];

export const POSE_ATTIRE_OPTIONS: { id: PoseModelAttire; label: string }[] = [
  { id: 'all', label: 'All Styles' },
  { id: 'athletic', label: 'Athletic / Swim' },
  { id: 'clothed', label: 'Clothed / Draped' },
  { id: 'costumed', label: 'Costumed / Dynamic' },
  { id: 'anatomy', label: 'Anatomy / Ecorché' },
  { id: 'sculpture', label: 'Classical Statue' },
];

export const POSE_SUBJECT_OPTIONS: { id: PoseSubjectFocus; label: string }[] = [
  { id: 'full_body', label: 'Full Body' },
  { id: 'action', label: 'Action & Dynamic' },
  { id: 'seated', label: 'Seated & Reclining' },
  { id: 'portrait', label: 'Faces & Expressions' },
  { id: 'hands_feet', label: 'Hands & Feet' },
  { id: 'animals', label: 'Animals & Creatures' },
];

export const POSE_TIMER_OPTIONS: { id: PoseTimerSeconds; label: string }[] = [
  { id: 0, label: 'No Timer' },
  { id: 30, label: '30s' },
  { id: 60, label: '60s' },
  { id: 120, label: '2m' },
  { id: 300, label: '5m' },
];

export function getExternalArchiveLinks(settings: PoseModelSettings): {
  lineOfActionUrl: string;
  lineOfActionLabel: string;
  adorkaStockUrl: string;
  adorkaStockLabel: string;
} {
  let loaPath = 'figure-drawing';
  let loaLabel = 'Line of Action · Figure';
  if (settings.subject === 'animals') {
    loaPath = 'animal-drawing';
    loaLabel = 'Line of Action · Animals';
  } else if (settings.subject === 'portrait') {
    loaPath = 'faces-expressions';
    loaLabel = 'Line of Action · Expressions';
  } else if (settings.subject === 'hands_feet') {
    loaPath = 'hands-feet';
    loaLabel = 'Line of Action · Hands & Feet';
  }

  let adorkaSearch = 'pose';
  if (settings.subject === 'action') adorkaSearch = 'action';
  else if (settings.subject === 'seated') adorkaSearch = 'sitting';
  else if (settings.subject === 'hands_feet') adorkaSearch = 'hand';
  else if (settings.attire === 'costumed') adorkaSearch = 'sword cape';

  return {
    lineOfActionUrl: `https://line-of-action.com/practice-tools/app/${loaPath}`,
    lineOfActionLabel: loaLabel,
    adorkaStockUrl: `https://www.adorkastock.com/?s=${encodeURIComponent(adorkaSearch)}`,
    adorkaStockLabel: 'AdorkaStock Archive',
  };
}

export async function searchOnlinePoses(
  settings: PoseModelSettings,
  page = 1,
  signal?: AbortSignal
): Promise<OnlinePoseItem[]> {
  const params = new URLSearchParams({
    source: settings.source,
    gender: settings.gender,
    attire: settings.attire,
    subject: settings.subject,
    q: settings.query.trim(),
    page: String(page),
  });

  const res = await fetch(`/api/poses/search?${params.toString()}`, { signal });
  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({}));
    throw new Error(
      typeof errPayload?.error === 'string'
        ? errPayload.error
        : `Pose search failed (${res.status})`
    );
  }
  const data = (await res.json()) as { items?: OnlinePoseItem[] };
  return Array.isArray(data.items) ? data.items : [];
}

async function blobToSafeDataUrl(blob: Blob): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode reference image'));
      el.src = objectUrl;
    });

    const nw = Math.max(1, img.naturalWidth);
    const nh = Math.max(1, img.naturalHeight);
    const maxDim = 2200;
    const scale = Math.min(1, maxDim / Math.max(nw, nh));
    const w = Math.max(1, Math.round(nw * scale));
    const h = Math.max(1, Math.round(nh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    ctx.drawImage(img, 0, 0, w, h);
    const isPng = blob.type === 'image/png';
    const dataUrl = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.92);
    canvas.width = 0;
    canvas.height = 0;
    return { dataUrl, width: w, height: h };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function loadPoseImageAsDataUrl(
  imageUrl: string,
  fallbackThumbUrl?: string
): Promise<{ dataUrl: string; width: number; height: number }> {
  const urlsToTry = [imageUrl];
  if (fallbackThumbUrl && fallbackThumbUrl !== imageUrl) {
    urlsToTry.push(fallbackThumbUrl);
  }

  let lastErr: Error | null = null;
  for (const target of urlsToTry) {
    try {
      const res = await fetch(target);
      if (!res.ok) {
        const msg = await res.json().catch(() => ({}));
        throw new Error(
          typeof msg?.error === 'string' ? msg.error : `Failed to download image (${res.status})`
        );
      }
      const blob = await res.blob();
      if (!blob.type.startsWith('image/')) {
        throw new Error('URL did not return a valid raster image');
      }
      return await blobToSafeDataUrl(blob);
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error('Image download failed');
    }
  }
  throw lastErr ?? new Error('Unable to load pose image');
}

export async function loadExternalImageUrlAsDataUrl(rawUrl: string): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) {
    throw new Error('Please paste an HTTPS image URL');
  }
  const proxied = `/api/poses/image?url=${encodeURIComponent(trimmed)}`;
  return loadPoseImageAsDataUrl(proxied);
}

export async function loadClipboardImageAsDataUrl(blob: Blob): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  return blobToSafeDataUrl(blob);
}
