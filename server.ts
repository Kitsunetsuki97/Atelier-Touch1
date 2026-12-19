import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

type PoseSourceId = 'all' | 'posemaniacs' | 'openverse' | 'commons' | 'museum';
type PoseModelGender = 'all' | 'female' | 'male' | 'unisex';
type PoseModelAttire = 'all' | 'athletic' | 'clothed' | 'costumed' | 'anatomy' | 'sculpture';
type PoseSubjectFocus =
  | 'full_body'
  | 'action'
  | 'seated'
  | 'portrait'
  | 'hands_feet'
  | 'animals';

interface NormalizedPose {
  id: string;
  title: string;
  sourceId: Exclude<PoseSourceId, 'all'>;
  sourceLabel: string;
  rawThumbUrl: string;
  rawImageUrl: string;
  credit: string;
  license: string;
  pageUrl: string;
  width: number;
  height: number;
}

const ALLOWED_IMAGE_EXACT_HOSTS = new Set<string>([
  'cdn2.posemaniacs.com',
  'posemaniacs.com',
  'www.posemaniacs.com',
  'api.openverse.org',
  'live.staticflickr.com',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'commons.wikimedia.org',
  'images.rawpixel.com',
  'openaccess-cdn.clevelandart.org',
  'www.artic.edu',
  'images.unsplash.com',
  'images.pexels.com',
  'i.imgur.com',
  'www.adorkastock.com',
  'adorkastock.com',
  'line-of-action.com',
  'www.line-of-action.com',
]);

function isAllowedImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (ALLOWED_IMAGE_EXACT_HOSTS.has(host)) return true;
  if (/^farm\d+\.staticflickr\.com$/.test(host)) return true;
  if (/^images-wixmp-[a-z0-9]+\.wixmp\.com$/.test(host)) return true;
  if (host.endsWith('.adorkastock.com')) return true;
  if (host.endsWith('.posemaniacs.com')) return true;
  return false;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '');
  const version = net.isIP(clean);
  if (!version) return true;

  if (version === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  const lower = clean.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true;
  }
  if (lower.startsWith('ff')) return true;
  return false;
}

async function validateOutboundImageUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS image URLs are allowed');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URL are not allowed');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Non-standard ports are not allowed');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || net.isIP(hostname) !== 0) {
    throw new Error('Direct IP or localhost hosts are not allowed');
  }
  if (!isAllowedImageHost(hostname)) {
    throw new Error('Host is not in the supported pose archive allowlist');
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Unable to resolve image host');
  }
  for (const rec of records) {
    if (isPrivateOrBlockedIp(rec.address)) {
      throw new Error('Resolved address is restricted');
    }
  }

  return parsed;
}

const searchCache = new Map<string, { expiresAt: number; items: NormalizedPose[] }>();
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

function sanitizeQueryString(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^\w\s-]/g, ' ').trim().slice(0, 80);
}

function normalizeSource(raw: unknown): PoseSourceId {
  if (
    raw === 'posemaniacs' ||
    raw === 'openverse' ||
    raw === 'commons' ||
    raw === 'museum'
  ) {
    return raw;
  }
  return 'all';
}

function normalizeGender(raw: unknown): PoseModelGender {
  if (raw === 'female' || raw === 'male' || raw === 'unisex') return raw;
  return 'all';
}

function normalizeAttire(raw: unknown): PoseModelAttire {
  if (
    raw === 'athletic' ||
    raw === 'clothed' ||
    raw === 'costumed' ||
    raw === 'anatomy' ||
    raw === 'sculpture'
  ) {
    return raw;
  }
  return 'all';
}

function normalizeSubject(raw: unknown): PoseSubjectFocus {
  if (
    raw === 'action' ||
    raw === 'seated' ||
    raw === 'portrait' ||
    raw === 'hands_feet' ||
    raw === 'animals'
  ) {
    return raw;
  }
  return 'full_body';
}

function buildSearchKeywords(
  gender: PoseModelGender,
  attire: PoseModelAttire,
  subject: PoseSubjectFocus,
  userQuery: string
): string {
  const parts: string[] = [];
  if (userQuery) parts.push(userQuery);

  if (subject === 'animals') {
    parts.push('horse dog cat animal anatomy');
    return parts.join(' ');
  }

  if (gender === 'female') parts.push('woman');
  else if (gender === 'male') parts.push('man');

  if (subject === 'full_body') parts.push('dancer pose standing full body');
  else if (subject === 'action') parts.push('martial arts leap kick dynamic pose');
  else if (subject === 'seated') parts.push('seated sitting pose chair model');
  else if (subject === 'portrait') parts.push('portrait studio face expression');
  else if (subject === 'hands_feet') parts.push('hand gesture fingers anatomy');

  if (attire === 'athletic') parts.push('athlete fitness gymnastics');
  else if (attire === 'costumed') parts.push('cosplay costume cape armor');
  else if (attire === 'clothed') parts.push('fashion coat draped');
  else if (attire === 'sculpture') parts.push('marble bronze classical statue');
  else if (attire === 'anatomy') parts.push('ecorche anatomy figure');

  return parts.join(' ').trim();
}

function mapPosemaniacsTag(subject: PoseSubjectFocus, attire: PoseModelAttire): string {
  if (subject === 'action') return 'fighting';
  if (subject === 'seated') return 'sitting';
  if (subject === 'hands_feet') return 'standing';
  if (attire === 'athletic') return 'sports';
  if (attire === 'costumed') return 'dancing';
  return 'standing';
}

async function fetchPosemaniacsPoses(
  gender: PoseModelGender,
  attire: PoseModelAttire,
  subject: PoseSubjectFocus,
  page: number
): Promise<NormalizedPose[]> {
  if (subject === 'animals') return [];
  const params = new URLSearchParams();
  const tag = mapPosemaniacsTag(subject, attire);
  if (tag) params.set('tag', tag);
  if (page > 1) params.set('page', String(page));

  const basePath =
    gender === 'female'
      ? 'https://www.posemaniacs.com/en/poses/female'
      : gender === 'male'
      ? 'https://www.posemaniacs.com/en/poses/male'
      : 'https://www.posemaniacs.com/en/poses';
  const targetUrl = `${basePath}?${params.toString()}`;
  const res = await fetch(targetUrl, {
    headers: { 'User-Agent': 'AtelierTouchStudio/1.0' },
    signal: AbortSignal.timeout(6500),
  });
  if (!res.ok) return [];
  const html = await res.text();
  const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!match) return [];

  const parsed = JSON.parse(match[1]) as {
    props?: {
      pageProps?: {
        poseList?: Array<{
          id?: string;
          poseId?: string;
          modelId?: string;
          thumbnail?: string;
        }>;
      };
    };
  };
  let list = parsed.props?.pageProps?.poseList ?? [];
  if (gender === 'male') {
    const filtered = list.filter((i) => i.modelId === '00001');
    if (filtered.length > 0) list = filtered;
  } else if (gender === 'female') {
    const filtered = list.filter((i) => i.modelId === '00002');
    if (filtered.length > 0) list = filtered;
  }
  const offset = (page - 1) * 18;
  const slice = list.slice(offset % Math.max(1, list.length), (offset % Math.max(1, list.length)) + 18);

  return slice
    .filter((item) => item.thumbnail && item.poseId)
    .map((item) => {
      const thumbPath = String(item.thumbnail);
      const rawUrl = thumbPath.startsWith('http')
        ? thumbPath
        : `https://cdn2.posemaniacs.com${thumbPath.startsWith('/') ? '' : '/'}${thumbPath}`;
      const modelLabel =
        item.modelId === '00001'
          ? 'Male Anatomy'
          : item.modelId === '00002'
          ? 'Female Anatomy'
          : 'Figure Anatomy';
      return {
        id: `pm_${item.id ?? item.poseId}`,
        title: `${modelLabel} · ${tag ? tag.replace(/-/g, ' ') : 'pose'} #${item.poseId}`,
        sourceId: 'posemaniacs',
        sourceLabel: 'Posemaniacs 3D',
        rawThumbUrl: rawUrl,
        rawImageUrl: rawUrl,
        credit: 'Posemaniacs Ecorché',
        license: 'Study Reference',
        pageUrl: `https://www.posemaniacs.com/en/poses/${item.id ?? ''}`,
        width: 720,
        height: 960,
      };
    });
}

async function fetchOpenversePoses(
  query: string,
  page: number,
  pageSize: number
): Promise<NormalizedPose[]> {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
    query
  )}&mature=false&page=${page}&page_size=${pageSize}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'AtelierTouchStudio/1.0' },
    signal: AbortSignal.timeout(6500),
  });
  if (!res.ok) return [];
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
  const results = json.results ?? [];
  const out: NormalizedPose[] = [];
  for (const item of results) {
    if (!item.id || !item.url || !item.thumbnail) continue;
    try {
      const parsedImg = new URL(item.url);
      const parsedThumb = new URL(item.thumbnail);
      if (parsedImg.protocol !== 'https:' || parsedThumb.protocol !== 'https:') continue;
      if (!isAllowedImageHost(parsedImg.hostname) || !isAllowedImageHost(parsedThumb.hostname)) {
        continue;
      }
      out.push({
        id: `ov_${item.id}`,
        title: (item.title || 'Pose Reference').slice(0, 80),
        sourceId: 'openverse',
        sourceLabel: 'Openverse Models',
        rawThumbUrl: item.thumbnail,
        rawImageUrl: item.url,
        credit: (item.creator || 'CC Contributor').slice(0, 50),
        license: (item.license || 'CC').toUpperCase(),
        pageUrl: item.foreign_landing_url || item.url,
        width: item.width || 800,
        height: item.height || 1000,
      });
    } catch {
      continue;
    }
  }
  return out;
}

async function fetchCommonsPoses(
  subject: PoseSubjectFocus,
  gender: PoseModelGender,
  userQuery: string,
  page: number
): Promise<NormalizedPose[]> {
  let searchTerm = userQuery || '';
  if (!searchTerm) {
    if (subject === 'portrait') {
      searchTerm = gender === 'male' ? 'male studio portrait' : 'studio portrait model';
    } else if (subject === 'hands_feet') {
      searchTerm = 'human hand gesture studio';
    } else if (subject === 'animals') {
      searchTerm = 'horse running photography';
    } else if (subject === 'action') {
      searchTerm = 'contemporary dance leap';
    } else if (subject === 'seated') {
      searchTerm = 'seated portrait studio';
    } else {
      searchTerm = gender === 'male' ? 'ballet male dancer' : 'ballet dancer pose';
    }
  }

  const offset = (page - 1) * 12;
  const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    searchTerm
  )}&gsrlimit=12&gsroffset=${offset}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=760&format=json`;
  const res = await fetch(apiUrl, {
    headers: { 'User-Agent': 'AtelierTouchStudio/1.0' },
    signal: AbortSignal.timeout(6500),
  });
  if (!res.ok) return [];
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

  const pages = Object.values(json.query?.pages ?? {});
  const out: NormalizedPose[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info || !info.mime || !info.mime.startsWith('image/')) continue;
    if (info.mime === 'image/svg+xml' || info.mime === 'image/gif') continue;
    const rawThumb = info.thumburl || info.url;
    const rawImage = info.thumburl || info.url;
    if (!rawThumb || !rawImage) continue;
    try {
      const parsedThumb = new URL(rawThumb);
      if (parsedThumb.protocol !== 'https:' || !isAllowedImageHost(parsedThumb.hostname)) continue;
      out.push({
        id: `wm_${p.pageid ?? Math.random().toString(36).slice(2, 8)}`,
        title: (p.title || 'Commons Study')
          .replace(/^File:/, '')
          .replace(/\.[a-z0-9]+$/i, '')
          .replace(/_/g, ' ')
          .slice(0, 80),
        sourceId: 'commons',
        sourceLabel: 'Wikimedia Studio',
        rawThumbUrl: rawThumb,
        rawImageUrl: rawImage,
        credit: 'Wikimedia Commons',
        license: 'CC / Public',
        pageUrl: info.descriptionurl || rawImage,
        width: info.width || 760,
        height: info.height || 960,
      });
    } catch {
      continue;
    }
  }
  return out;
}

async function fetchMuseumSculpturePoses(
  subject: PoseSubjectFocus,
  userQuery: string,
  page: number
): Promise<NormalizedPose[]> {
  let q = userQuery || 'bronze figure sculpture';
  if (!userQuery) {
    if (subject === 'portrait') q = 'marble bust portrait sculpture';
    else if (subject === 'seated') q = 'seated figure sculpture';
    else if (subject === 'animals') q = 'horse bronze sculpture';
    else if (subject === 'action') q = 'dancing figure sculpture';
    else if (subject === 'hands_feet') q = 'sculpture hand detail';
  }
  const skip = (page - 1) * 12;
  const url = `https://openaccess-api.clevelandart.org/api/artworks/?has_image=1&cc0=1&q=${encodeURIComponent(
    q
  )}&limit=12&skip=${skip}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'AtelierTouchStudio/1.0' },
    signal: AbortSignal.timeout(6500),
  });
  if (!res.ok) return [];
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
  const out: NormalizedPose[] = [];
  for (const item of json.data ?? []) {
    const imgUrl = item.images?.web?.url;
    if (!imgUrl) continue;
    try {
      const parsed = new URL(imgUrl);
      if (parsed.protocol !== 'https:' || !isAllowedImageHost(parsed.hostname)) continue;
      out.push({
        id: `cma_${item.id ?? Math.random().toString(36).slice(2, 8)}`,
        title: (item.title || 'Classical Study').slice(0, 80),
        sourceId: 'museum',
        sourceLabel: 'Cleveland Classical',
        rawThumbUrl: imgUrl,
        rawImageUrl: imgUrl,
        credit: (item.creators?.[0]?.description || 'Cleveland Museum of Art').slice(0, 50),
        license: 'CC0',
        pageUrl: item.url || imgUrl,
        width: Number(item.images?.web?.width || 800),
        height: Number(item.images?.web?.height || 1000),
      });
    } catch {
      continue;
    }
  }
  return out;
}

function toProxiedResponseItem(item: NormalizedPose) {
  return {
    id: item.id,
    title: item.title,
    sourceId: item.sourceId,
    sourceLabel: item.sourceLabel,
    thumbUrl: `/api/poses/image?url=${encodeURIComponent(item.rawThumbUrl)}`,
    imageUrl: `/api/poses/image?url=${encodeURIComponent(item.rawImageUrl)}`,
    credit: item.credit,
    license: item.license,
    pageUrl: item.pageUrl,
    width: item.width,
    height: item.height,
  };
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.get('/api/poses/search', async (req, res) => {
    try {
      const source = normalizeSource(req.query.source);
      const gender = normalizeGender(req.query.gender);
      const attire = normalizeAttire(req.query.attire);
      const subject = normalizeSubject(req.query.subject);
      const userQuery = sanitizeQueryString(req.query.q);
      const rawPage = Number(req.query.page ?? 1);
      const page = Number.isFinite(rawPage) ? Math.min(10, Math.max(1, Math.floor(rawPage))) : 1;

      const cacheKey = `${source}|${gender}|${attire}|${subject}|${userQuery}|${page}`;
      const cached = searchCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json({
          items: cached.items.map(toProxiedResponseItem),
          page,
          cached: true,
        });
        return;
      }

      const keywords = buildSearchKeywords(gender, attire, subject, userQuery);
      const tasks: Promise<NormalizedPose[]>[] = [];

      if (source === 'all') {
        if (attire !== 'sculpture') {
          tasks.push(fetchPosemaniacsPoses(gender, attire, subject, page).catch(() => []));
        }
        tasks.push(fetchOpenversePoses(keywords, page, 10).catch(() => []));
        tasks.push(fetchCommonsPoses(subject, gender, userQuery, page).catch(() => []));
        if (attire === 'sculpture' || attire === 'all') {
          tasks.push(fetchMuseumSculpturePoses(subject, userQuery, page).catch(() => []));
        }
      } else if (source === 'posemaniacs') {
        tasks.push(fetchPosemaniacsPoses(gender, attire, subject, page).catch(() => []));
      } else if (source === 'openverse') {
        tasks.push(fetchOpenversePoses(keywords, page, 20).catch(() => []));
      } else if (source === 'commons') {
        tasks.push(fetchCommonsPoses(subject, gender, userQuery, page).catch(() => []));
      } else if (source === 'museum') {
        tasks.push(fetchMuseumSculpturePoses(subject, userQuery, page).catch(() => []));
      }

      const settled = await Promise.all(tasks);
      // Interleave items cleanly across providers when viewing "all"
      const merged: NormalizedPose[] = [];
      const seenUrls = new Set<string>();
      const maxLen = settled.reduce((m, arr) => Math.max(m, arr.length), 0);
      for (let i = 0; i < maxLen; i++) {
        for (const list of settled) {
          const item = list[i];
          if (!item || seenUrls.has(item.rawImageUrl)) continue;
          seenUrls.add(item.rawImageUrl);
          merged.push(item);
        }
      }

      searchCache.set(cacheKey, {
        expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
        items: merged,
      });
      if (searchCache.size > 120) {
        const firstKey = searchCache.keys().next().value;
        if (firstKey) searchCache.delete(firstKey);
      }

      res.json({
        items: merged.map(toProxiedResponseItem),
        page,
        cached: false,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to load pose catalog',
      });
    }
  });

  app.get('/api/poses/image', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'Missing or invalid image URL' });
      return;
    }

    try {
      let currentUrl = await validateOutboundImageUrl(rawUrl);
      let upstream: Response | null = null;

      for (let hop = 0; hop < 4; hop++) {
        const candidate = await fetch(currentUrl.toString(), {
          headers: {
            'User-Agent': 'AtelierTouchStudio/1.0',
            Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(10000),
        });

        if (candidate.status >= 300 && candidate.status < 400) {
          const loc = candidate.headers.get('location');
          if (!loc) {
            res.status(502).json({ error: 'Upstream redirect missing target' });
            return;
          }
          const nextAbs = new URL(loc, currentUrl).toString();
          currentUrl = await validateOutboundImageUrl(nextAbs);
          continue;
        }

        upstream = candidate;
        break;
      }

      if (!upstream || !upstream.ok) {
        res.status(upstream?.status || 502).json({ error: 'Upstream image unavailable' });
        return;
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
      if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
        res.status(415).json({ error: 'Only raster images are supported' });
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (contentLength > MAX_IMAGE_BYTES) {
        res.status(413).json({ error: 'Reference image exceeds 12MB limit' });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength > MAX_IMAGE_BYTES) {
        res.status(413).json({ error: 'Reference image exceeds 12MB limit' });
        return;
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(arrayBuf));
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to fetch image',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === 'index.html' || base === 'sw.js' || base === 'manifest.webmanifest') {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/assets/') || req.path.startsWith('/api/')) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 3 * 1024 * 1024 });

  interface CollabParticipant {
    clientId: string;
    name: string;
    color: string;
    ws: WebSocket;
    cursor: { x: number; y: number; drawing: boolean } | null;
    alive: boolean;
  }

  interface CollabStrokeOp {
    id: string;
    kind: 'stroke';
    authorId: string;
    authorName: string;
    tool: string;
    color: string;
    settings: Record<string, unknown>;
    points: Array<{ x: number; y: number; pressure: number; t: number }>;
    symmetry: string;
    seed: number;
    ts: number;
  }

  interface CollabFillOp {
    id: string;
    kind: 'fill';
    authorId: string;
    authorName: string;
    x: number;
    y: number;
    color: string;
    tolerance: number;
    opacity: number;
    ts: number;
  }

  interface CollabClearOp {
    id: string;
    kind: 'clear';
    authorId: string;
    authorName: string;
    ts: number;
  }

  type CollabOp = CollabStrokeOp | CollabFillOp | CollabClearOp;

  interface CollabChatMessage {
    id: string;
    senderId: string;
    senderName: string;
    senderColor: string;
    text: string;
    createdAt: number;
  }

  interface CollabRoom {
    roomCode: string;
    canvasWidth: number;
    canvasHeight: number;
    bgMode: string;
    snapshotDataUrl: string | null;
    participants: Map<string, CollabParticipant>;
    operations: CollabOp[];
    opIds: Set<string>;
    messages: CollabChatMessage[];
    msgIds: Set<string>;
    emptySince: number | null;
  }

  const MAX_ROOM_PARTICIPANTS = 2;
  const PARTNER_COLORS = ['#E85D3F', '#2563EB'];
  const collabRooms = new Map<string, CollabRoom>();

  function sendWsJson(ws: WebSocket, payload: unknown) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcastToRoom(room: CollabRoom, payload: unknown, excludeClientId?: string) {
    const encoded = JSON.stringify(payload);
    for (const p of room.participants.values()) {
      if (excludeClientId && p.clientId === excludeClientId) continue;
      if (p.ws.readyState === WebSocket.OPEN) {
        p.ws.send(encoded);
      }
    }
  }

  function serializeParticipants(room: CollabRoom) {
    return Array.from(room.participants.values()).map((p) => ({
      clientId: p.clientId,
      name: p.name,
      color: p.color,
      cursor: p.cursor,
    }));
  }

  function sanitizeRoomCode(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }

  function sanitizeDisplayName(raw: unknown): string {
    if (typeof raw !== 'string') return 'Artist';
    const cleaned = raw.replace(/[\r\n\t]/g, ' ').trim().slice(0, 28);
    return cleaned || 'Artist';
  }

  function isValidCanvasSnapshot(raw: unknown): raw is string {
    if (typeof raw !== 'string') return false;
    if (raw.length > 2_500_000) return false;
    return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw);
  }

  const wsCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of collabRooms.entries()) {
      for (const [cid, p] of room.participants.entries()) {
        if (!p.alive) {
          p.ws.terminate();
          room.participants.delete(cid);
          broadcastToRoom(room, {
            type: 'room:presence',
            participants: serializeParticipants(room),
          });
          continue;
        }
        p.alive = false;
        if (p.ws.readyState === WebSocket.OPEN) {
          p.ws.ping();
        }
      }
      if (room.participants.size === 0) {
        if (room.emptySince === null) {
          room.emptySince = now;
        } else if (now - room.emptySince > 15 * 60 * 1000) {
          collabRooms.delete(code);
        }
      } else {
        room.emptySince = null;
      }
    }
  }, 30_000);
  wsCleanupTimer.unref?.();

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (reqUrl.pathname !== '/ws/collab') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let activeRoomCode: string | null = null;
    let activeClientId: string | null = null;

    const leaveCurrentRoom = () => {
      if (!activeRoomCode || !activeClientId) return;
      const room = collabRooms.get(activeRoomCode);
      if (room) {
        const departing = room.participants.get(activeClientId);
        room.participants.delete(activeClientId);
        if (room.participants.size === 0) {
          room.emptySince = Date.now();
        } else {
          broadcastToRoom(room, {
            type: 'room:presence',
            participants: serializeParticipants(room),
            leftName: departing?.name,
          });
        }
      }
      activeRoomCode = null;
      activeClientId = null;
    };

    ws.on('pong', () => {
      if (!activeRoomCode || !activeClientId) return;
      const room = collabRooms.get(activeRoomCode);
      const p = room?.participants.get(activeClientId);
      if (p) p.alive = true;
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'room:join') {
        const roomCode = sanitizeRoomCode(msg.roomCode);
        if (roomCode.length < 4) {
          sendWsJson(ws, {
            type: 'room:error',
            code: 'INVALID_ROOM',
            message: 'Room code must be 4–12 letters or numbers.',
          });
          return;
        }

        const requestedClientId =
          typeof msg.clientId === 'string' && /^[a-zA-Z0-9_-]{6,48}$/.test(msg.clientId)
            ? msg.clientId
            : `artist_${crypto.randomBytes(6).toString('hex')}`;
        const displayName = sanitizeDisplayName(msg.name);

        if (activeRoomCode && activeRoomCode !== roomCode) {
          leaveCurrentRoom();
        }

        let room = collabRooms.get(roomCode);
        if (!room) {
          const w = Number(msg.canvasWidth);
          const h = Number(msg.canvasHeight);
          const canvasWidth = Number.isFinite(w) ? Math.min(4096, Math.max(256, Math.round(w))) : 1600;
          const canvasHeight = Number.isFinite(h) ? Math.min(4096, Math.max(256, Math.round(h))) : 1200;
          const bgMode =
            typeof msg.bgMode === 'string' && msg.bgMode.length <= 24 ? msg.bgMode : '#FFFFFF';
          room = {
            roomCode,
            canvasWidth,
            canvasHeight,
            bgMode,
            snapshotDataUrl: isValidCanvasSnapshot(msg.initialSnapshotDataUrl)
              ? msg.initialSnapshotDataUrl
              : null,
            participants: new Map(),
            operations: [],
            opIds: new Set(),
            messages: [],
            msgIds: new Set(),
            emptySince: null,
          };
          collabRooms.set(roomCode, room);
        }

        const existingSlot = room.participants.get(requestedClientId);
        if (!existingSlot && room.participants.size >= MAX_ROOM_PARTICIPANTS) {
          sendWsJson(ws, {
            type: 'room:error',
            code: 'ROOM_FULL',
            message: 'This shared canvas room already has 2 artists connected.',
          });
          return;
        }

        if (existingSlot && existingSlot.ws !== ws) {
          existingSlot.ws.terminate();
        }

        const usedColors = new Set(
          Array.from(room.participants.values())
            .filter((p) => p.clientId !== requestedClientId)
            .map((p) => p.color)
        );
        const assignedColor =
          existingSlot?.color ||
          PARTNER_COLORS.find((c) => !usedColors.has(c)) ||
          PARTNER_COLORS[room.participants.size % PARTNER_COLORS.length];

        const participant: CollabParticipant = {
          clientId: requestedClientId,
          name: displayName,
          color: assignedColor,
          ws,
          cursor: null,
          alive: true,
        };
        room.participants.set(requestedClientId, participant);
        room.emptySince = null;
        activeRoomCode = roomCode;
        activeClientId = requestedClientId;

        sendWsJson(ws, {
          type: 'room:joined',
          roomCode: room.roomCode,
          selfId: requestedClientId,
          selfColor: assignedColor,
          canvasWidth: room.canvasWidth,
          canvasHeight: room.canvasHeight,
          bgMode: room.bgMode,
          snapshotDataUrl: room.snapshotDataUrl,
          participants: serializeParticipants(room),
          operations: room.operations,
          messages: room.messages,
        });

        broadcastToRoom(
          room,
          {
            type: 'room:presence',
            participants: serializeParticipants(room),
            joinedName: existingSlot ? undefined : displayName,
          },
          requestedClientId
        );
        return;
      }

      if (!activeRoomCode || !activeClientId) return;
      const room = collabRooms.get(activeRoomCode);
      const sender = room?.participants.get(activeClientId);
      if (!room || !sender) return;
      sender.alive = true;

      if (msg.type === 'room:leave') {
        leaveCurrentRoom();
        return;
      }

      if (msg.type === 'cursor:move') {
        const x = Number(msg.x);
        const y = Number(msg.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        sender.cursor = {
          x: Math.max(-200, Math.min(room.canvasWidth + 200, x)),
          y: Math.max(-200, Math.min(room.canvasHeight + 200, y)),
          drawing: Boolean(msg.drawing),
        };
        broadcastToRoom(
          room,
          {
            type: 'cursor:update',
            clientId: sender.clientId,
            name: sender.name,
            color: sender.color,
            x: sender.cursor.x,
            y: sender.cursor.y,
            drawing: sender.cursor.drawing,
          },
          sender.clientId
        );
        return;
      }

      if (msg.type === 'stroke:live') {
        const strokeId = typeof msg.strokeId === 'string' ? msg.strokeId.slice(0, 48) : '';
        const tool = typeof msg.tool === 'string' ? msg.tool.slice(0, 32) : 'pen';
        const color = typeof msg.color === 'string' ? msg.color.slice(0, 24) : '#141418';
        const size = Number(msg.size);
        const opacity = Number(msg.opacity);
        const ptsRaw = Array.isArray(msg.points) ? msg.points.slice(0, 32) : [];
        const points = ptsRaw
          .map((pt) => {
            const p = pt as { x?: unknown; y?: unknown; pressure?: unknown };
            return {
              x: Number(p?.x),
              y: Number(p?.y),
              pressure: Number(p?.pressure ?? 0.6),
            };
          })
          .filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y));
        if (!strokeId || points.length === 0) return;

        broadcastToRoom(
          room,
          {
            type: 'stroke:live',
            clientId: sender.clientId,
            strokeId,
            tool,
            color,
            size: Number.isFinite(size) ? Math.max(1, Math.min(400, size)) : 12,
            opacity: Number.isFinite(opacity) ? Math.max(0.02, Math.min(1, opacity)) : 1,
            points,
          },
          sender.clientId
        );
        return;
      }

      if (msg.type === 'op:commit') {
        const rawOp = msg.op as Record<string, unknown> | undefined;
        if (!rawOp || typeof rawOp.id !== 'string' || typeof rawOp.kind !== 'string') return;
        const opId = rawOp.id.slice(0, 64);
        if (!opId || room.opIds.has(opId)) return;

        let validatedOp: CollabOp | null = null;
        if (rawOp.kind === 'stroke') {
          const ptsRaw = Array.isArray(rawOp.points) ? rawOp.points.slice(0, 5000) : [];
          const points = ptsRaw
            .map((pt) => {
              const p = pt as { x?: unknown; y?: unknown; pressure?: unknown; t?: unknown };
              return {
                x: Number(p?.x),
                y: Number(p?.y),
                pressure: Number(p?.pressure ?? 0.6),
                t: Number(p?.t ?? 0),
              };
            })
            .filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y));
          if (points.length === 0) return;

          validatedOp = {
            id: opId,
            kind: 'stroke',
            authorId: sender.clientId,
            authorName: sender.name,
            tool: typeof rawOp.tool === 'string' ? rawOp.tool.slice(0, 32) : 'pen',
            color: typeof rawOp.color === 'string' ? rawOp.color.slice(0, 24) : '#141418',
            settings:
              rawOp.settings && typeof rawOp.settings === 'object'
                ? (rawOp.settings as Record<string, unknown>)
                : {},
            points,
            symmetry: typeof rawOp.symmetry === 'string' ? rawOp.symmetry.slice(0, 24) : 'off',
            seed: Number.isFinite(Number(rawOp.seed)) ? Number(rawOp.seed) : 1,
            ts: Date.now(),
          };
        } else if (rawOp.kind === 'fill') {
          const x = Number(rawOp.x);
          const y = Number(rawOp.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          validatedOp = {
            id: opId,
            kind: 'fill',
            authorId: sender.clientId,
            authorName: sender.name,
            x,
            y,
            color: typeof rawOp.color === 'string' ? rawOp.color.slice(0, 24) : '#141418',
            tolerance: Number.isFinite(Number(rawOp.tolerance)) ? Number(rawOp.tolerance) : 24,
            opacity: Number.isFinite(Number(rawOp.opacity)) ? Number(rawOp.opacity) : 1,
            ts: Date.now(),
          };
        } else if (rawOp.kind === 'clear') {
          validatedOp = {
            id: opId,
            kind: 'clear',
            authorId: sender.clientId,
            authorName: sender.name,
            ts: Date.now(),
          };
        }

        if (!validatedOp) return;
        room.opIds.add(opId);
        room.operations.push(validatedOp);
        if (room.operations.length > 400) {
          const removed = room.operations.shift();
          if (removed) room.opIds.delete(removed.id);
        }

        broadcastToRoom(room, {
          type: 'op:applied',
          op: validatedOp,
        });
        return;
      }

      if (msg.type === 'op:undo') {
        const targetOpId = typeof msg.targetOpId === 'string' ? msg.targetOpId.slice(0, 64) : '';
        if (!targetOpId) return;
        const idx = room.operations.findIndex(
          (o) => o.id === targetOpId && o.authorId === sender.clientId
        );
        if (idx < 0) return;
        room.operations.splice(idx, 1);
        room.opIds.delete(targetOpId);
        broadcastToRoom(room, {
          type: 'op:undone',
          targetOpId,
          authorId: sender.clientId,
        });
        return;
      }

      if (msg.type === 'chat:send') {
        const rawChatId =
          typeof msg.msgId === 'string'
            ? msg.msgId
            : typeof msg.id === 'string'
            ? msg.id
            : '';
        const msgId =
          rawChatId && rawChatId.length <= 64
            ? rawChatId
            : `msg_${crypto.randomBytes(6).toString('hex')}`;
        if (room.msgIds.has(msgId)) return;
        const text =
          typeof msg.text === 'string'
            ? msg.text.replace(/\r/g, '').trim().slice(0, 500)
            : '';
        if (!text) return;

        const chatMsg: CollabChatMessage = {
          id: msgId,
          senderId: sender.clientId,
          senderName: sender.name,
          senderColor: sender.color,
          text,
          createdAt: Date.now(),
        };
        room.msgIds.add(msgId);
        room.messages.push(chatMsg);
        if (room.messages.length > 150) {
          const dropped = room.messages.shift();
          if (dropped) room.msgIds.delete(dropped.id);
        }

        broadcastToRoom(room, {
          type: 'chat:message',
          message: chatMsg,
        });
      }
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Atelier Touch server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
