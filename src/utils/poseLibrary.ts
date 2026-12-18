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

function isNativeCapacitorApp(): boolean {
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return typeof cap?.isNativePlatform === 'function' && cap.isNativePlatform();
  } catch {
    return false;
  }
}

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

function buildDirectKeywords(settings: PoseModelSettings): string {
  const parts: string[] = [];
  const q = settings.query.trim();
  if (q) parts.push(q);

  if (settings.gender === 'female') parts.push('woman');
  else if (settings.gender === 'male') parts.push('man');

  if (settings.subject === 'action') parts.push('dancer jump action');
  else if (settings.subject === 'seated') parts.push('seated sitting');
  else if (settings.subject === 'portrait') parts.push('portrait face expression');
  else if (settings.subject === 'hands_feet') parts.push('hand gesture');
  else if (settings.subject === 'animals') parts.push('animal horse');
  else parts.push('full body pose');

  if (settings.attire === 'athletic') parts.push('athlete fitness');
  else if (settings.attire === 'clothed') parts.push('draped coat');
  else if (settings.attire === 'costumed') parts.push('costume cape');
  else if (settings.attire === 'anatomy') parts.push('anatomy sculpture');
  else if (settings.attire === 'sculpture') parts.push('classical marble statue');

  return parts.join(' ').trim();
}

function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  outerSignal?: AbortSignal
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  const onOuterAbort = () => ctrl.abort();
  if (outerSignal) {
    if (outerSignal.aborted) {
      window.clearTimeout(timer);
      ctrl.abort();
    } else {
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
  }
  return fetch(url, { signal: ctrl.signal }).finally(() => {
    window.clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onOuterAbort);
  });
}

async function fetchDirectOpenversePoses(
  query: string,
  page: number,
  pageSize: number,
  signal?: AbortSignal
): Promise<OnlinePoseItem[]> {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
    query
  )}&mature=false&page=${page}&page_size=${pageSize}`;
  const res = await fetchWithTimeout(url, 8000, signal);
  if (!res.ok) return [];
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('json')) return [];
  const json = (await res.json()) as {
    results?: Array<{
      id?: string;
      title?: string;
      url?: string;
      thumbnail?: string;
      creator?: string;
      license?: string;
      foreign_landing_url?: string;
      width?: number;
      height?: number;
    }>;
  };
  const out: OnlinePoseItem[] = [];
  for (const item of json.results ?? []) {
    if (!item.id || !item.url || !item.thumbnail) continue;
    if (!item.url.startsWith('https://') || !item.thumbnail.startsWith('https://')) continue;
    out.push({
      id: `ov_${item.id}`,
      title: (item.title || 'Pose Reference').slice(0, 80),
      sourceId: 'openverse',
      sourceLabel: 'Openverse Models',
      thumbUrl: item.thumbnail,
      imageUrl: item.url,
      credit: (item.creator || 'CC Contributor').slice(0, 50),
      license: (item.license || 'CC').toUpperCase(),
      pageUrl: item.foreign_landing_url || item.url,
      width: item.width || 800,
      height: item.height || 1000,
    });
  }
  return out;
}

async function fetchDirectCommonsPoses(
  settings: PoseModelSettings,
  page: number,
  signal?: AbortSignal
): Promise<OnlinePoseItem[]> {
  let searchTerm = settings.query.trim();
  if (!searchTerm) {
    if (settings.attire === 'anatomy') {
      searchTerm = 'human anatomy drawing muscle figure';
    } else if (settings.subject === 'portrait') {
      searchTerm = settings.gender === 'male' ? 'male studio portrait' : 'studio portrait model';
    } else if (settings.subject === 'hands_feet') {
      searchTerm = 'human hand gesture studio';
    } else if (settings.subject === 'animals') {
      searchTerm = 'horse running photography';
    } else if (settings.subject === 'action') {
      searchTerm = 'contemporary dance leap';
    } else if (settings.subject === 'seated') {
      searchTerm = 'seated portrait studio';
    } else {
      searchTerm = settings.gender === 'male' ? 'ballet male dancer' : 'ballet dancer pose';
    }
  }

  const offset = (page - 1) * 12;
  const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&origin=*&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    searchTerm
  )}&gsrlimit=14&gsroffset=${offset}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=760&format=json`;
  const res = await fetchWithTimeout(apiUrl, 8000, signal);
  if (!res.ok) return [];
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('json')) return [];
  const json = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            width?: number;
            height?: number;
            mime?: string;
          }>;
        }
      >;
    };
  };

  const out: OnlinePoseItem[] = [];
  for (const p of Object.values(json.query?.pages ?? {})) {
    const info = p.imageinfo?.[0];
    if (!info?.mime?.startsWith('image/')) continue;
    if (info.mime === 'image/svg+xml' || info.mime === 'image/gif') continue;
    const rawUrl = info.thumburl || info.url;
    if (!rawUrl || !rawUrl.startsWith('https://')) continue;
    out.push({
      id: `wm_${p.pageid ?? Math.random().toString(36).slice(2, 8)}`,
      title: (p.title || 'Commons Study')
        .replace(/^File:/, '')
        .replace(/\.[a-z0-9]+$/i, '')
        .replace(/_/g, ' ')
        .slice(0, 80),
      sourceId: 'commons',
      sourceLabel: 'Wikimedia Studio',
      thumbUrl: rawUrl,
      imageUrl: rawUrl,
      credit: 'Wikimedia Commons',
      license: 'CC / Public',
      pageUrl: info.descriptionurl || rawUrl,
      width: info.width || 760,
      height: info.height || 960,
    });
  }
  return out;
}

async function fetchDirectMuseumPoses(
  settings: PoseModelSettings,
  page: number,
  signal?: AbortSignal
): Promise<OnlinePoseItem[]> {
  let q = settings.query.trim();
  if (!q) {
    if (settings.attire === 'anatomy') q = 'anatomy figure sculpture';
    else if (settings.subject === 'portrait') q = 'marble bust portrait sculpture';
    else if (settings.subject === 'seated') q = 'seated figure sculpture';
    else if (settings.subject === 'animals') q = 'horse bronze sculpture';
    else if (settings.subject === 'action') q = 'dancing figure sculpture';
    else if (settings.subject === 'hands_feet') q = 'sculpture hand detail';
    else q = 'bronze figure sculpture';
  }
  const skip = (page - 1) * 12;
  const url = `https://openaccess-api.clevelandart.org/api/artworks/?has_image=1&cc0=1&q=${encodeURIComponent(
    q
  )}&limit=12&skip=${skip}`;
  const res = await fetchWithTimeout(url, 8000, signal);
  if (!res.ok) return [];
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('json')) return [];
  const json = (await res.json()) as {
    data?: Array<{
      id?: number;
      title?: string;
      url?: string;
      creators?: Array<{ description?: string }>;
      images?: {
        web?: { url?: string; width?: string | number; height?: string | number };
      };
    }>;
  };
  const out: OnlinePoseItem[] = [];
  for (const item of json.data ?? []) {
    const imgUrl = item.images?.web?.url;
    if (!imgUrl || !imgUrl.startsWith('https://')) continue;
    out.push({
      id: `cma_${item.id ?? Math.random().toString(36).slice(2, 8)}`,
      title: (item.title || 'Classical Study').slice(0, 80),
      sourceId: 'museum',
      sourceLabel: 'Cleveland Classical',
      thumbUrl: imgUrl,
      imageUrl: imgUrl,
      credit: (item.creators?.[0]?.description || 'Cleveland Museum of Art').slice(0, 50),
      license: 'CC0',
      pageUrl: item.url || imgUrl,
      width: Number(item.images?.web?.width || 800),
      height: Number(item.images?.web?.height || 1000),
    });
  }
  return out;
}

async function searchOnlinePosesDirect(
  settings: PoseModelSettings,
  page: number,
  signal?: AbortSignal
): Promise<OnlinePoseItem[]> {
  const keywords = buildDirectKeywords(settings);
  const tasks: Promise<OnlinePoseItem[]>[] = [];

  if (settings.source === 'openverse') {
    tasks.push(fetchDirectOpenversePoses(keywords, page, 18, signal).catch(() => []));
  } else if (settings.source === 'commons') {
    tasks.push(fetchDirectCommonsPoses(settings, page, signal).catch(() => []));
  } else if (settings.source === 'museum') {
    tasks.push(fetchDirectMuseumPoses(settings, page, signal).catch(() => []));
  } else if (settings.source === 'posemaniacs') {
    // Posemaniacs blocks direct browser CORS scraping, so fall back cleanly to anatomy & figure archives
    const anatomySettings: PoseModelSettings = { ...settings, attire: 'anatomy' };
    tasks.push(fetchDirectCommonsPoses(anatomySettings, page, signal).catch(() => []));
    tasks.push(fetchDirectMuseumPoses(anatomySettings, page, signal).catch(() => []));
  } else {
    tasks.push(fetchDirectCommonsPoses(settings, page, signal).catch(() => []));
    tasks.push(fetchDirectMuseumPoses(settings, page, signal).catch(() => []));
    tasks.push(fetchDirectOpenversePoses(keywords, page, 12, signal).catch(() => []));
  }

  const settled = await Promise.all(tasks);
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  // Interleave items cleanly across providers & deduplicate URLs
  const merged: OnlinePoseItem[] = [];
  const seen = new Set<string>();
  const maxLen = settled.reduce((m, arr) => Math.max(m, arr.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const list of settled) {
      const item = list[i];
      if (!item || seen.has(item.imageUrl)) continue;
      seen.add(item.imageUrl);
      merged.push(item);
    }
  }
  return merged;
}

export async function searchOnlinePoses(
  settings: PoseModelSettings,
  page = 1,
  signal?: AbortSignal
): Promise<OnlinePoseItem[]> {
  // On native Android/Capacitor there is no local /api backend, so query CORS-enabled archives directly.
  if (isNativeCapacitorApp()) {
    return searchOnlinePosesDirect(settings, page, signal);
  }

  const params = new URLSearchParams({
    source: settings.source,
    gender: settings.gender,
    attire: settings.attire,
    subject: settings.subject,
    q: settings.query.trim(),
    page: String(page),
  });

  try {
    const res = await fetch(`/api/poses/search?${params.toString()}`, { signal });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    // Static hosts & Capacitor WebView return index.html (text/html) for unknown /api routes.
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as { items?: OnlinePoseItem[] };
      if (Array.isArray(data.items) && data.items.length > 0) {
        return data.items;
      }
      if (Array.isArray(data.items)) {
        const direct = await searchOnlinePosesDirect(settings, page, signal);
        return direct.length > 0 ? direct : data.items;
      }
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    // Fall through cleanly to direct public archive requests
  }

  return searchOnlinePosesDirect(settings, page, signal);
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

async function imageElementToDataUrl(url: string): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.referrerPolicy = 'no-referrer';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Image host blocked direct canvas loading'));
    el.src = url;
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
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  canvas.width = 0;
  canvas.height = 0;
  return { dataUrl, width: w, height: h };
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
      const res = await fetchWithTimeout(target, 10000);
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok) {
        if (ct.includes('json')) {
          const msg = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            typeof msg?.error === 'string' ? msg.error : `Failed to download image (${res.status})`
          );
        }
        throw new Error(`Failed to download image (${res.status})`);
      }
      const blob = await res.blob();
      if (!blob.type.startsWith('image/')) {
        throw new Error('URL did not return a valid raster image');
      }
      return await blobToSafeDataUrl(blob);
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error('Image download failed');
      if (target.startsWith('https://')) {
        try {
          return await imageElementToDataUrl(target);
        } catch {
          // Keep original error and try next fallback URL
        }
      }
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
  if (!isNativeCapacitorApp()) {
    try {
      const proxied = `/api/poses/image?url=${encodeURIComponent(trimmed)}`;
      return await loadPoseImageAsDataUrl(proxied);
    } catch {
      // Fall through cleanly to direct HTTPS load when no backend proxy exists
    }
  }
  return loadPoseImageAsDataUrl(trimmed);
}

export async function loadClipboardImageAsDataUrl(blob: Blob): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  return blobToSafeDataUrl(blob);
}
