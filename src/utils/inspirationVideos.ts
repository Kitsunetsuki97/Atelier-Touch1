export type VideoCategory = 'all' | 'saved' | 'anime' | 'sketching' | 'painting';

export type StoredVideoCategory = Exclude<VideoCategory, 'all' | 'saved'>;

export interface VideoBookmark {
  id: string;
  timeSec: number;
  label: string;
}

export interface InspirationVideoItem {
  id: string;
  kind: 'youtube' | 'local';
  youtubeId?: string;
  localObjectUrl?: string;
  title: string;
  creator: string;
  category: StoredVideoCategory;
  savedByUser?: boolean;
  startSeconds?: number;
  bookmarks?: VideoBookmark[];
}

export const VIDEO_CATEGORY_OPTIONS: { id: VideoCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'saved', label: 'My Links' },
  { id: 'anime', label: 'Anime' },
  { id: 'sketching', label: 'Sketching' },
  { id: 'painting', label: 'Painting' },
];

export const DEFAULT_INSPIRATION_VIDEOS: InspirationVideoItem[] = [
  {
    id: 'vid-ktyart-xhatch-eye',
    kind: 'youtube',
    youtubeId: 'fJlBVLhy7l0',
    title: 'Anime Eye Tutorial Using Crosshatching',
    creator: 'ktyart',
    category: 'anime',
    bookmarks: [
      { id: 'bm-1', timeSec: 0, label: 'Start of tutorial' },
    ],
  },
  {
    id: 'vid-sketch-from-scratch',
    kind: 'youtube',
    youtubeId: 'KtAI8xNMv_8',
    title: 'Drawing from Scratch — Line & Control Warm-Up',
    creator: 'Digital Sketching',
    category: 'sketching',
  },
  {
    id: 'vid-sketch-reference',
    kind: 'youtube',
    youtubeId: 'Xlwq3c1gur8',
    title: 'Sketching from Reference to Clean Lines & Shading',
    creator: 'Digital Sketching',
    category: 'sketching',
  },
  {
    id: 'vid-procreate-fundamentals',
    kind: 'youtube',
    youtubeId: 'Vn8bj0YpZg4',
    title: 'Digital Painting Fundamentals — Brushes & Color',
    creator: 'Procreate Series',
    category: 'painting',
  },
  {
    id: 'vid-procreate-fast',
    kind: 'youtube',
    youtubeId: 'QwtFYWczrXY',
    title: 'Layering, Blend Modes & QuickShape Essentials',
    creator: 'Digital Art Guide',
    category: 'painting',
  },
];

const STORAGE_KEY = 'atelier-touch-inspiration-videos-v1';

export function parseYouTubeTimeParam(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (/^\d+$/.test(cleaned)) {
    return Math.max(0, parseInt(cleaned, 10));
  }
  const match = cleaned.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!match) return undefined;
  const h = match[1] ? parseInt(match[1], 10) : 0;
  const m = match[2] ? parseInt(match[2], 10) : 0;
  const s = match[3] ? parseInt(match[3], 10) : 0;
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : undefined;
}

export function extractYouTubeVideoInfo(
  input: string
): { videoId: string; startSeconds?: number } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return { videoId: trimmed };
  }

  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProtocol);
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    const startSeconds =
      parseYouTubeTimeParam(url.searchParams.get('t')) ??
      parseYouTubeTimeParam(url.searchParams.get('start'));

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      if (seg && /^[a-zA-Z0-9_-]{11}$/.test(seg)) {
        return { videoId: seg, startSeconds };
      }
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
        return { videoId: vParam, startSeconds };
      }
      const parts = url.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{11}$/.test(parts[1])
      ) {
        return { videoId: parts[1], startSeconds };
      }
    }
  } catch {
    // Fallback regex parsing below
  }

  const match = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([a-zA-Z0-9_-]{11})/);
  if (match) {
    return { videoId: match[1] };
  }
  return null;
}

export function formatTimestamp(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function parseTimestampInput(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    return Math.max(0, parseInt(trimmed, 10));
  }
  const parts = trimmed.split(':').map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3) return null;
  if (parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map((p) => parseInt(p, 10));
  if (nums.length === 2) {
    return nums[0] * 60 + nums[1];
  }
  return nums[0] * 3600 + nums[1] * 60 + nums[2];
}

export function loadInspirationVideos(): InspirationVideoItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_INSPIRATION_VIDEOS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_INSPIRATION_VIDEOS;
    }
    const valid: InspirationVideoItem[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      if (item.kind !== 'youtube' || typeof item.youtubeId !== 'string') continue;
      valid.push({
        id: typeof item.id === 'string' ? item.id : `vid-${item.youtubeId}`,
        kind: 'youtube',
        youtubeId: item.youtubeId,
        title: typeof item.title === 'string' && item.title.trim() ? item.title : 'Art Video',
        creator: typeof item.creator === 'string' && item.creator.trim() ? item.creator : 'YouTube',
        category:
          item.category === 'anime' || item.category === 'sketching' || item.category === 'painting'
            ? item.category
            : 'sketching',
        savedByUser: Boolean(item.savedByUser),
        startSeconds: typeof item.startSeconds === 'number' ? item.startSeconds : undefined,
        bookmarks: Array.isArray(item.bookmarks)
          ? item.bookmarks.filter(
              (b: unknown): b is VideoBookmark =>
                Boolean(b) &&
                typeof b === 'object' &&
                typeof (b as VideoBookmark).id === 'string' &&
                typeof (b as VideoBookmark).timeSec === 'number' &&
                typeof (b as VideoBookmark).label === 'string'
            )
          : undefined,
      });
    }
    return valid.length > 0 ? valid : DEFAULT_INSPIRATION_VIDEOS;
  } catch {
    return DEFAULT_INSPIRATION_VIDEOS;
  }
}

export function saveInspirationVideos(videos: InspirationVideoItem[]): void {
  try {
    // Persist YouTube videos only (blob URLs from local file uploads cannot survive reloads)
    const persistable = videos.filter((v) => v.kind === 'youtube');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Attempts to fetch the real YouTube title & channel name via YouTube's public oEmbed endpoint.
 * Falls back gracefully to null if offline or blocked by CORS.
 */
export async function fetchYouTubeVideoMeta(
  videoId: string
): Promise<{ title: string; creator: string } | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(
        videoId
      )}&format=json`,
      { signal: controller.signal }
    );
    window.clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; author_name?: string };
    if (typeof data.title === 'string' && data.title.trim()) {
      return {
        title: data.title.trim(),
        creator:
          typeof data.author_name === 'string' && data.author_name.trim()
            ? data.author_name.trim()
            : 'YouTube',
      };
    }
    return null;
  } catch {
    return null;
  }
}
