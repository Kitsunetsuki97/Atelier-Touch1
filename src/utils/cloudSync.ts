import { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { BlendMode, CanvasBgMode, LayerMeta } from '../types/studio';

export interface CloudArtworkSummary {
  id: string;
  ownerId: string;
  title: string;
  width: number;
  height: number;
  bgMode: CanvasBgMode;
  layerCount: number;
  frameCount: number;
  previewDataUrl: string;
  updatedAtMs: number;
}

export interface CloudSyncedLayerData {
  id: string;
  name: string;
  orderIndex: number;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  imageDataUrl: string;
  kind?: LayerMeta['kind'];
  adjustment?: LayerMeta['adjustment'];
  vectorStrokes?: LayerMeta['vectorStrokes'];
}

export interface CloudUserProfileData {
  displayName: string;
  preferredBrush: string;
  swatches: string[];
}

function sanitizeDocId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 110);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function sanitizeBgMode(bg: CanvasBgMode): string {
  if (bg === 'transparent') return 'transparent';
  const trimmed = String(bg || '#FFFFFF').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  return '#FFFFFF';
}

function sanitizeSwatches(swatches: string[]): string[] {
  return swatches
    .filter((s): s is string => typeof s === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(s.trim()))
    .map((s) => s.trim())
    .slice(0, 48);
}

function isCanvasVisuallyBlank(source: HTMLCanvasElement): boolean {
  const maxProbe = 256;
  const w = Math.max(1, source.width);
  const h = Math.max(1, source.height);
  const scale = Math.min(1, maxProbe / Math.max(w, h));
  const probeW = Math.max(1, Math.round(w * scale));
  const probeH = Math.max(1, Math.round(h * scale));
  const probe = document.createElement('canvas');
  probe.width = probeW;
  probe.height = probeH;
  try {
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(source, 0, 0, probeW, probeH);
    const data = ctx.getImageData(0, 0, probeW, probeH).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] !== 0) return false;
    }
    return true;
  } finally {
    probe.width = 0;
    probe.height = 0;
  }
}

/**
 * Compresses an HTMLCanvasElement into a data URL guaranteed to stay under `maxChars`,
 * downscaling progressively if necessary so per-layer Firestore subcollection documents
 * stay safely under the 1 MiB limit and painted layers are never silently dropped.
 */
export function compressCanvasForCloud(
  source: HTMLCanvasElement,
  maxChars: number,
  mode: 'preview' | 'layer'
): string {
  if (mode === 'layer' && isCanvasVisuallyBlank(source)) {
    return '';
  }

  const tryEncode = (
    scale: number,
    mime: string,
    quality?: number,
    opaqueBackdrop?: string
  ): string => {
    const w = Math.max(1, Math.round(source.width * scale));
    const h = Math.max(1, Math.round(source.height * scale));
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    try {
      const ctx = off.getContext('2d');
      if (!ctx) return '';
      if (opaqueBackdrop) {
        ctx.fillStyle = opaqueBackdrop;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, w, h);
      try {
        return quality !== undefined ? off.toDataURL(mime, quality) : off.toDataURL(mime);
      } catch {
        return off.toDataURL('image/png');
      }
    } finally {
      off.width = 0;
      off.height = 0;
    }
  };

  if (mode === 'preview') {
    const baseScale = Math.min(1, 360 / Math.max(1, source.width, source.height));
    const attempts: [number, number][] = [
      [baseScale, 0.78],
      [baseScale * 0.8, 0.65],
      [baseScale * 0.6, 0.55],
      [baseScale * 0.45, 0.5],
      [baseScale * 0.3, 0.45],
    ];
    for (const [sc, q] of attempts) {
      const out = tryEncode(sc, 'image/jpeg', q, '#121215');
      if (out.length > 0 && out.length <= maxChars) return out;
    }
    return '';
  }

  // Layer mode: preserve alpha transparency via WebP first, then progressively downscale
  // so dense 4K layers always fit inside their own Firestore subcollection document (<750 KB).
  const attempts: [number, string, number | undefined][] = [
    [1, 'image/webp', 0.92],
    [1, 'image/webp', 0.8],
    [0.75, 'image/webp', 0.78],
    [0.6, 'image/webp', 0.72],
    [0.5, 'image/webp', 0.68],
    [0.5, 'image/png', undefined],
    [0.35, 'image/webp', 0.62],
    [0.35, 'image/png', undefined],
    [0.25, 'image/webp', 0.55],
    [0.25, 'image/png', undefined],
    [0.18, 'image/webp', 0.5],
    [0.18, 'image/png', undefined],
  ];
  for (const [sc, mime, q] of attempts) {
    const out = tryEncode(sc, mime, q);
    if (out.length > 0 && out.length <= maxChars) return out;
  }
  throw new Error('Layer image is too complex to compress under the 730 KB cloud sync limit.');
}

export async function ensureUserStudioProfile(
  user: User,
  preferredBrush: string,
  swatches: string[]
): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Please verify your email address before syncing to the cloud.');
  }
  const uid = user.uid;
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const safeName = (user.displayName || user.email?.split('@')[0] || 'Artist').trim().slice(0, 100);
  const safeBrush = (preferredBrush || 'pen').trim().slice(0, 64) || 'pen';
  const safeSwatches = sanitizeSwatches(swatches);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        displayName: safeName,
        preferredBrush: safeBrush,
        swatches: safeSwatches,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        displayName: safeName,
        preferredBrush: safeBrush,
        swatches: safeSwatches,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserStudioProfile(uid: string): Promise<CloudUserProfileData | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      displayName: typeof d.displayName === 'string' ? d.displayName : 'Artist',
      preferredBrush: typeof d.preferredBrush === 'string' ? d.preferredBrush : 'pen',
      swatches: Array.isArray(d.swatches) ? d.swatches.filter((s): s is string => typeof s === 'string') : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncArtworkToCloud(params: {
  user: User;
  artworkId: string;
  title: string;
  width: number;
  height: number;
  bgMode: CanvasBgMode;
  layers: LayerMeta[];
  layerCanvases: Map<string, HTMLCanvasElement>;
  previewCanvas?: HTMLCanvasElement | null;
  frameCount?: number;
  preferredBrush: string;
  swatches: string[];
}): Promise<string> {
  const {
    user,
    artworkId,
    title,
    width,
    height,
    bgMode,
    layers,
    layerCanvases,
    previewCanvas,
    frameCount = 1,
    preferredBrush,
    swatches,
  } = params;

  if (!user.emailVerified) {
    throw new Error('Please verify your email address before syncing artwork to the cloud.');
  }

  const uid = user.uid;
  const safeArtworkId = sanitizeDocId(artworkId, 'art');
  await ensureUserStudioProfile(user, preferredBrush, swatches);

  const artPath = `users/${uid}/artworks/${safeArtworkId}`;
  const artRef = doc(db, 'users', uid, 'artworks', safeArtworkId);
  const safeTitle = (title || 'Untitled Artwork').trim().slice(0, 120) || 'Untitled Artwork';
  const safeW = Math.min(4096, Math.max(64, Math.round(width)));
  const safeH = Math.min(4096, Math.max(64, Math.round(height)));
  const safeBg = sanitizeBgMode(bgMode);
  const syncLayers = layers.slice(0, 64);
  const safeLayerCount = Math.max(1, syncLayers.length);
  const safeFrameCount = Math.min(120, Math.max(1, Math.round(frameCount)));
  const previewDataUrl = previewCanvas
    ? compressCanvasForCloud(previewCanvas, 115000, 'preview')
    : '';

  try {
    const existingArt = await getDoc(artRef);
    if (existingArt.exists()) {
      await updateDoc(artRef, {
        title: safeTitle,
        width: safeW,
        height: safeH,
        bgMode: safeBg,
        layerCount: safeLayerCount,
        frameCount: safeFrameCount,
        previewDataUrl,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(artRef, {
        ownerId: uid,
        title: safeTitle,
        width: safeW,
        height: safeH,
        bgMode: safeBg,
        layerCount: safeLayerCount,
        frameCount: safeFrameCount,
        previewDataUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, artPath);
  }

  // Fetch existing cloud layers so we can update in place & prune removed layers
  const layersColPath = `users/${uid}/artworks/${safeArtworkId}/layers`;
  const existingLayerIds = new Set<string>();
  try {
    const existingSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'artworks', safeArtworkId, 'layers'),
        where('ownerId', '==', uid),
        limit(64)
      )
    );
    existingSnap.forEach((d) => existingLayerIds.add(d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, layersColPath);
  }

  const keptLayerIds = new Set<string>();
  for (let i = 0; i < syncLayers.length; i++) {
    const layer = syncLayers[i];
    const safeLayerId = sanitizeDocId(layer.id, `layer_${i}`);
    keptLayerIds.add(safeLayerId);
    const layerRef = doc(db, 'users', uid, 'artworks', safeArtworkId, 'layers', safeLayerId);
    const canvas = layer.kind === 'adjustment' ? undefined : layerCanvases.get(layer.id);
    const imageDataUrl = canvas ? compressCanvasForCloud(canvas, 730000, 'layer') : '';
    const safeLayerName = (layer.name || `Layer ${i + 1}`).trim().slice(0, 80) || `Layer ${i + 1}`;
    const safeOpacity = Math.min(1, Math.max(0, Number.isFinite(layer.opacity) ? layer.opacity : 1));
    const safeBlend = String(layer.blendMode || 'source-over').slice(0, 40);

    // Note: non-destructive metadata (kind/adjustment/vectorStrokes) should be added here
    // once firestore.rules expands its CloudArtworkLayer field allowlist to accept them.
    try {
      if (existingLayerIds.has(safeLayerId)) {
        await updateDoc(layerRef, {
          name: safeLayerName,
          orderIndex: i,
          visible: Boolean(layer.visible),
          opacity: safeOpacity,
          blendMode: safeBlend,
          imageDataUrl,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(layerRef, {
          ownerId: uid,
          artworkId: safeArtworkId,
          name: safeLayerName,
          orderIndex: i,
          visible: Boolean(layer.visible),
          opacity: safeOpacity,
          blendMode: safeBlend,
          imageDataUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${layersColPath}/${safeLayerId}`);
    }
  }

  // Delete stale layers removed locally using a single batched write
  const staleLayerIds = Array.from(existingLayerIds).filter((oldId) => !keptLayerIds.has(oldId));
  if (staleLayerIds.length > 0) {
    try {
      const batch = writeBatch(db);
      for (const oldId of staleLayerIds) {
        batch.delete(doc(db, 'users', uid, 'artworks', safeArtworkId, 'layers', oldId));
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, layersColPath);
    }
  }

  return safeArtworkId;
}

export async function listCloudArtworks(uid: string): Promise<CloudArtworkSummary[]> {
  const path = `users/${uid}/artworks`;
  try {
    // Ensure parent user doc exists before querying subcollection (Master Gate)
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (!userSnap.exists()) return [];

    const snap = await getDocs(
      query(collection(db, 'users', uid, 'artworks'), where('ownerId', '==', uid), limit(30))
    );
    const items: CloudArtworkSummary[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const ts = d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : Date.now();
      items.push({
        id: docSnap.id,
        ownerId: String(d.ownerId || uid),
        title: typeof d.title === 'string' ? d.title : 'Untitled Artwork',
        width: typeof d.width === 'number' ? d.width : 1200,
        height: typeof d.height === 'number' ? d.height : 1200,
        bgMode: (typeof d.bgMode === 'string' ? d.bgMode : '#FFFFFF') as CanvasBgMode,
        layerCount: typeof d.layerCount === 'number' ? d.layerCount : 1,
        frameCount: typeof d.frameCount === 'number' ? d.frameCount : 1,
        previewDataUrl: typeof d.previewDataUrl === 'string' ? d.previewDataUrl : '',
        updatedAtMs: ts,
      });
    });
    items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadCloudArtworkLayers(
  uid: string,
  artworkId: string
): Promise<CloudSyncedLayerData[]> {
  const path = `users/${uid}/artworks/${artworkId}/layers`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'artworks', artworkId, 'layers'),
        where('ownerId', '==', uid),
        limit(64)
      )
    );
    const layers: CloudSyncedLayerData[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      layers.push({
        id: docSnap.id,
        name: typeof d.name === 'string' ? d.name : 'Layer',
        orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : 0,
        visible: typeof d.visible === 'boolean' ? d.visible : true,
        opacity: typeof d.opacity === 'number' ? d.opacity : 1,
        blendMode: (typeof d.blendMode === 'string' ? d.blendMode : 'source-over') as BlendMode,
        imageDataUrl: typeof d.imageDataUrl === 'string' ? d.imageDataUrl : '',
        ...(d.kind === 'raster' || d.kind === 'vector' || d.kind === 'adjustment'
          ? { kind: d.kind }
          : {}),
        ...(d.adjustment && typeof d.adjustment === 'object'
          ? { adjustment: d.adjustment as LayerMeta['adjustment'] }
          : {}),
        ...(Array.isArray(d.vectorStrokes)
          ? { vectorStrokes: d.vectorStrokes as LayerMeta['vectorStrokes'] }
          : {}),
      });
    });
    layers.sort((a, b) => a.orderIndex - b.orderIndex);
    return layers;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudArtwork(uid: string, artworkId: string): Promise<void> {
  const layersPath = `users/${uid}/artworks/${artworkId}/layers`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'artworks', artworkId, 'layers'),
        where('ownerId', '==', uid),
        limit(64)
      )
    );
    if (snap.docs.length > 0) {
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, layersPath);
  }

  const artPath = `users/${uid}/artworks/${artworkId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'artworks', artworkId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, artPath);
  }
}
