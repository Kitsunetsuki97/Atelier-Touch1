import { decodeAnyBrushBuffer, DecodedBrushPack } from './brushFileCodec';

export type OnlineBrushSourceId = 'all' | 'mypaint' | 'gimp' | 'openverse' | 'commons';
export type OnlineBrushCategoryId =
  | 'all'
  | 'ink'
  | 'pencil'
  | 'paint'
  | 'texture'
  | 'organic'
  | 'stamps'
  | 'halftone';

export interface OnlineBrushItem {
  id: string;
  title: string;
  sourceId: Exclude<OnlineBrushSourceId, 'all'>;
  sourceLabel: string;
  category: string;
  collection?: string;
  formatLabel: string;
  thumbUrl: string;
  downloadUrl: string;
  filename: string;
  credit: string;
  license: string;
  pageUrl: string;
}

export interface KritaBundleItem {
  id: string;
  name: string;
  description: string;
  sizeLabel: string;
  formatLabel: string;
  license: string;
  filename: string;
  downloadUrl: string;
}

export interface BrushCollectionSummary {
  id: string;
  label: string;
  count: number;
}

export interface OpenSourceCatalogResponse {
  kritaBundles: KritaBundleItem[];
  mypaintTotal: number;
  mypaintCollections: BrushCollectionSummary[];
  gimpTotal: number;
  gimpCollections: BrushCollectionSummary[];
}

export const BRUSH_SEARCH_CATEGORIES: { id: OnlineBrushCategoryId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'ink', label: 'Ink & Pens' },
  { id: 'pencil', label: 'Pencil' },
  { id: 'paint', label: 'Paint' },
  { id: 'texture', label: 'Texture' },
  { id: 'organic', label: 'Organic' },
  { id: 'stamps', label: 'Stamps' },
  { id: 'halftone', label: 'Halftone' },
];

export interface ExternalBrushSite {
  id: string;
  name: string;
  group: 'ibispaint' | 'procreate' | 'photoshop-csp' | 'universal';
  formats: string;
  url: string;
  desc: string;
}

export const EXTERNAL_BRUSH_SITES: ExternalBrushSite[] = [
  // ibisPaint X Free Pens & QR Codes
  {
    id: 'ibis-reddit',
    name: 'r/Ibispaintx Brush QR Codes',
    group: 'ibispaint',
    formats: '.png (QR cards)',
    url: 'https://www.reddit.com/r/Ibispaintx/search/?q=brush+QR+codes+lineart+pen&restrict_sr=1',
    desc: 'Free community lineart pens, sketch pencils & rendering brushes',
  },
  {
    id: 'ibis-deviantart',
    name: 'DeviantArt · ibisPaint Pens',
    group: 'ibispaint',
    formats: '.png · .zip',
    url: 'https://www.deviantart.com/search?q=ibis+paint+brush+qr+code+free',
    desc: 'Free artist-shared ibisPaint pen sets and brush QR sheets',
  },
  {
    id: 'ibis-pinterest',
    name: 'Pinterest · ibisPaint Brush QRs',
    group: 'ibispaint',
    formats: '.png',
    url: 'https://www.pinterest.com/search/pins/?q=ibispaint%20x%20free%20brush%20qr%20codes%20lineart',
    desc: 'Largest free collection of ibisPaint liner, hair & sketch pens',
  },
  {
    id: 'ibis-youtube',
    name: 'YouTube · Free ibisPaint Pens',
    group: 'ibispaint',
    formats: '.png (QR links)',
    url: 'https://www.youtube.com/results?search_query=free+ibispaint+x+brush+qr+codes+lineart',
    desc: 'Artist walkthroughs sharing free custom QR codes in descriptions',
  },

  // Procreate Free Pens & Brushsets
  {
    id: 'procreate-brusher',
    name: 'Brusher.art Free Lineart Sets',
    group: 'procreate',
    formats: '.brushset · .brush',
    url: 'https://brusher.art/',
    desc: 'Free Basic Sketch, Line Builder & Base Brushes packs',
  },
  {
    id: 'procreate-brushes-work',
    name: 'Brushes.work',
    group: 'procreate',
    formats: '.brushset · .brush',
    url: 'https://brushes.work/',
    desc: 'Curated free Procreate comic inking, manga & sketching pens',
  },
  {
    id: 'procreate-librium',
    name: 'Librium Free Procreate Pens',
    group: 'procreate',
    formats: '.brushset · .brush',
    url: 'https://librium.digital/',
    desc: 'Free high-rated Procreate pen & hatching sets',
  },
  {
    id: 'procreate-folio',
    name: 'Procreate Folio Resources',
    group: 'procreate',
    formats: '.brush · .brushset',
    url: 'https://folio.procreate.com/discussions/10',
    desc: 'Official forum where artists share free Procreate brush packs',
  },
  {
    id: 'procreate-paperlike',
    name: 'Paperlike Freebies Hub',
    group: 'procreate',
    formats: '.brushset',
    url: 'https://paperlike.com/pages/freebies',
    desc: 'Full artist-collaborated Procreate lettering, watercolor & sketch sets',
  },
  {
    id: 'procreate-bardot',
    name: 'Bardot Brush Freebies',
    group: 'procreate',
    formats: '.brushset · .brush',
    url: 'https://bardotbrush.com/free/',
    desc: 'Free gouache, crayon, pencil & pixel art Procreate sample packs',
  },
  {
    id: 'procreate-flo',
    name: 'Art with Flo Treasure Chest',
    group: 'procreate',
    formats: '.brushset',
    url: 'https://artwithflo.com/',
    desc: '80+ free handmade Procreate brushes & palettes for illustration',
  },

  // Photoshop & Clip Studio Free Packs
  {
    id: 'brusheezy',
    name: 'Brusheezy Free Photoshop',
    group: 'photoshop-csp',
    formats: '.abr · .zip',
    url: 'https://www.brusheezy.com/free/photoshop',
    desc: 'Thousands of free Photoshop-compatible .ABR brush sets',
  },
  {
    id: 'resource-boy',
    name: 'Resource Boy Brushes',
    group: 'photoshop-csp',
    formats: '.abr · .zip',
    url: 'https://resourceboy.com/photoshop-brushes/',
    desc: 'Ultra-high-res 4K ink, grunge, smoke, halftone & doodle packs',
  },
  {
    id: 'myphotoshopbrushes',
    name: 'MyPhotoshopBrushes',
    group: 'photoshop-csp',
    formats: '.abr · .zip',
    url: 'https://www.myphotoshopbrushes.com/brushes/',
    desc: 'Massive archive of natural media, foliage, cloud & stamp brushes',
  },
  {
    id: 'brushlovers',
    name: 'BrushLovers',
    group: 'photoshop-csp',
    formats: '.abr · .zip',
    url: 'https://www.brushlovers.com/photoshop-brushes/',
    desc: 'Hand-picked free digital ink, paint & texture brush packs',
  },
  {
    id: 'clip-studio-assets',
    name: 'Clip Studio ASSETS (Free)',
    group: 'photoshop-csp',
    formats: '.sut',
    url: 'https://assets.clip-studio.com/en-us/search?pay=free&type=brush&order=dl',
    desc: 'Official Clip Studio library filtered to most-downloaded free pens',
  },
  {
    id: 'behance-free-brushes',
    name: 'Behance Free Brushes',
    group: 'photoshop-csp',
    formats: '.abr · .brushset · .zip',
    url: 'https://www.behance.net/search/projects/free%20brushes?locale=en_US',
    desc: 'Designer-published free brush collections, grain sets & pen packs',
  },
  {
    id: 'deviantart-all',
    name: 'DeviantArt · All Free Brushes',
    group: 'photoshop-csp',
    formats: '.abr · .sut · .brushset',
    url: 'https://www.deviantart.com/search?q=free+brushes+download',
    desc: 'Illustrator pens & brush packs across CSP, Photoshop & Procreate',
  },

  // Open-Source & Multi-Format Free Packs
  {
    id: 'gumroad-free-brushes',
    name: 'Gumroad Free Brushes Wishlist',
    group: 'universal',
    formats: '.brushset · .abr · .zip',
    url: 'https://350609288148.gumroad.com/wishlists/free-brushes-689095795',
    desc: 'Curated wishlist of free artist brush packs & ink pens on Gumroad',
  },
  {
    id: 'itch-free-brushes',
    name: 'Itch.io Free Brush Packs',
    group: 'universal',
    formats: '.abr · .brushset · .zip',
    url: 'https://itch.io/game-assets/free/tag-brushes',
    desc: 'Indie artist foliage, chalk, pixel art & concept painting packs',
  },
  {
    id: 'sketchbook-extras',
    name: 'Sketchbook Free Brushes',
    group: 'universal',
    formats: '.skbrushes · .zip',
    url: 'https://www.sketchbook.com/extras/category/Brushes',
    desc: 'Official free Sketchbook brush sets including ink, watercolor & texture packs',
  },
  {
    id: 'david-revoy',
    name: 'David Revoy CC0 Brushes',
    group: 'universal',
    formats: '.bundle · .kpp (CC0)',
    url: 'https://www.davidrevoy.com/article953/krita-brushes-2023-01-bundle',
    desc: 'Public-domain ink pens, pencils & painting brushes by Krita co-creator',
  },
  {
    id: 'gdquest-krita',
    name: 'GDQuest Free Brush Pack',
    group: 'universal',
    formats: '.bundle · .kpp · .zip',
    url: 'https://github.com/GDQuest/krita-brushes-for-game-artists',
    desc: '100+ open-source inking, sketching & texturing presets',
  },
  {
    id: 'krita-resources',
    name: 'Krita Artists Brush Forum',
    group: 'universal',
    formats: '.kpp · .bundle · .gbr',
    url: 'https://krita-artists.org/c/resources/brushes-and-bundles/32',
    desc: 'Hundreds of free community brush bundles & lineart pens',
  },
  {
    id: 'mypaint-official',
    name: 'MyPaint Official Brush Packs',
    group: 'universal',
    formats: '.myb · .zip',
    url: 'https://mypaint.app/',
    desc: 'Classic open-source organic painting, charcoal & ink brush kits',
  },
  {
    id: 'opengameart',
    name: 'OpenGameArt CC0 Brushes',
    group: 'universal',
    formats: '.gbr · .myb · .png',
    url: 'https://opengameart.org/art-search-advanced?keys=brush&field_art_type_tid%5B%5D=14',
    desc: 'Free public-domain stamps, alphas & painting brushes',
  },
];

export async function fetchOpenSourceCatalog(
  signal?: AbortSignal
): Promise<OpenSourceCatalogResponse> {
  const res = await fetch('/api/brushes/catalog', { signal });
  if (!res.ok) {
    throw new Error('Could not load open-source brush catalog');
  }
  return (await res.json()) as OpenSourceCatalogResponse;
}

export async function downloadKritaBundle(bundle: KritaBundleItem): Promise<DecodedBrushPack> {
  const res = await fetch(bundle.downloadUrl);
  if (!res.ok) {
    throw new Error(`Could not download ${bundle.name}`);
  }
  const buffer = await res.arrayBuffer();
  const decoded = await decodeAnyBrushBuffer(buffer, bundle.filename);
  return {
    ...decoded,
    packName: bundle.name,
  };
}

export async function searchOnlineBrushes(
  params: {
    query: string;
    category: OnlineBrushCategoryId;
    source: OnlineBrushSourceId;
    collection?: string;
    page?: number;
  },
  signal?: AbortSignal
): Promise<{ items: OnlineBrushItem[]; total?: number }> {
  const sp = new URLSearchParams();
  if (params.query.trim()) sp.set('q', params.query.trim());
  sp.set('category', params.category);
  sp.set('source', params.source);
  if (params.collection) sp.set('collection', params.collection);
  sp.set('page', String(params.page ?? 1));

  const res = await fetch(`/api/brushes/search?${sp.toString()}`, { signal });
  if (!res.ok) {
    throw new Error('Could not reach online brush archives');
  }
  const data = (await res.json()) as { items?: OnlineBrushItem[]; total?: number };
  return { items: data.items ?? [], total: data.total };
}

/**
 * Downloads a proxied online brush item and decodes it into ready-to-use Atelier Touch presets.
 */
export async function downloadOnlineBrushItem(item: OnlineBrushItem): Promise<DecodedBrushPack> {
  const res = await fetch(item.downloadUrl);
  if (!res.ok) {
    throw new Error('Could not download this brush');
  }
  const buffer = await res.arrayBuffer();
  const contentType = res.headers.get('content-type') || undefined;
  const decoded = await decodeAnyBrushBuffer(buffer, item.filename, contentType);
  if (decoded.brushes.length === 1 && item.title) {
    decoded.brushes[0] = {
      ...decoded.brushes[0],
      name: item.title.slice(0, 42),
    };
  }
  return decoded;
}

/**
 * Fetches ANY direct HTTPS brush URL (`.abr`, `.brush`, `.brushset`, `.bundle`, `.gbr`, `.gih`,
 * `.vbr`, `.myb`, `.kpp`, `.sut`, `.json`, `.zip`, `.png`, `.webp`, `.svg`, etc.) via our SSRF-safe
 * proxy and decodes all brushes contained inside.
 */
export async function importBrushFromRemoteUrl(rawUrl: string): Promise<DecodedBrushPack> {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) {
    throw new Error('Please enter an https:// link to a brush file');
  }
  const filename = trimmed.split('?')[0].split('#')[0].split('/').pop() || 'remote-brush';
  const proxyUrl = `/api/brushes/fetch?url=${encodeURIComponent(trimmed)}&filename=${encodeURIComponent(
    filename
  )}`;
  const res = await fetch(proxyUrl);
  if (!res.ok) {
    let msg = 'Unable to download brush file from that URL';
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      // Ignore
    }
    throw new Error(msg);
  }
  const buffer = await res.arrayBuffer();
  const serverName = res.headers.get('x-brush-filename') || filename;
  const contentType = res.headers.get('content-type') || undefined;
  return decodeAnyBrushBuffer(buffer, serverName, contentType);
}
