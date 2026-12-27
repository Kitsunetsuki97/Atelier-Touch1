import { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';

export type FeedbackCategoryId =
  | 'brushes'
  | 'spen'
  | 'canvas'
  | 'layers'
  | 'mobile_ui'
  | 'performance'
  | 'import_export'
  | 'feature_idea';

export type FeedbackPriorityId =
  | 'fix_bug'
  | 'drawing_feel'
  | 'mobile_menus'
  | 'new_tool'
  | 'performance';

export interface FeedbackCategoryOption {
  id: FeedbackCategoryId;
  label: string;
  hint: string;
}

export interface FeedbackPriorityOption {
  id: FeedbackPriorityId;
  label: string;
}

export const FEEDBACK_CATEGORY_OPTIONS: FeedbackCategoryOption[] = [
  { id: 'brushes', label: 'Brushes & Blending', hint: 'Stroke feel, wet paint, custom packs' },
  { id: 'spen', label: 'S Pen & Gestures', hint: 'Pressure, tilt, palm rejection, shortcuts' },
  { id: 'mobile_ui', label: 'Menus & Scale', hint: 'Button layout, settings, thumb reach' },
  { id: 'canvas', label: 'Canvas & Guides', hint: 'Zoom/rotate locks, grid, symmetry' },
  { id: 'layers', label: 'Layers & Masks', hint: 'Blend modes, clipping, groups' },
  { id: 'performance', label: 'Speed & Smoothness', hint: 'Lag, frame rate, load time' },
  { id: 'import_export', label: 'Import & Export', hint: 'Brush bundles, PSD, PNG, backup' },
  { id: 'feature_idea', label: 'New Feature Idea', hint: 'Tools or workflows you want next' },
];

export const FEEDBACK_PRIORITY_OPTIONS: FeedbackPriorityOption[] = [
  { id: 'fix_bug', label: 'Fix a glitch or bug' },
  { id: 'drawing_feel', label: 'Improve drawing feel' },
  { id: 'mobile_menus', label: 'Polish mobile menus' },
  { id: 'performance', label: 'Boost speed & smoothness' },
  { id: 'new_tool', label: 'Add a new tool' },
];

const ALLOWED_CATEGORIES = new Set<FeedbackCategoryId>(
  FEEDBACK_CATEGORY_OPTIONS.map((item) => item.id)
);
const ALLOWED_PRIORITIES = new Set<FeedbackPriorityId>(
  FEEDBACK_PRIORITY_OPTIONS.map((item) => item.id)
);

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const ADMIN_EMAIL = 'kutaiba.fox@gmail.com';
const MAX_SCREENSHOT_BYTES = 220000;

export interface SubmittedFeedbackItem {
  id: string;
  ownerId: string;
  displayName: string;
  categories: FeedbackCategoryId[];
  rating: number;
  priority: FeedbackPriorityId;
  notes: string;
  appContext: string;
  screenshotDataUrl: string;
  createdAtMs: number;
}

export interface SubmitFeedbackPayload {
  categories: FeedbackCategoryId[];
  rating: number;
  priority: FeedbackPriorityId;
  notes: string;
  appContext: string;
  screenshotDataUrl: string;
}

export function isFeedbackAdminUser(user: User | null): boolean {
  return Boolean(user && user.emailVerified && user.email === ADMIN_EMAIL);
}

function makeFeedbackDocId(uid: string): string {
  const safePrefix = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'artist';
  const rand = Math.random().toString(36).slice(2, 10);
  const candidate = `fb_${safePrefix}_${Date.now().toString(36)}_${rand}`;
  return SAFE_DOC_ID_RE.test(candidate) ? candidate : `fb_${Date.now()}`;
}

function sanitizeDisplayName(user: User): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'Artist').trim();
  const safe = raw.slice(0, 100);
  return safe.length >= 1 ? safe : 'Artist';
}

function sanitizeCategories(categories: FeedbackCategoryId[]): FeedbackCategoryId[] {
  const unique: FeedbackCategoryId[] = [];
  for (const cat of categories) {
    if (ALLOWED_CATEGORIES.has(cat) && !unique.includes(cat)) {
      unique.push(cat);
    }
    if (unique.length >= 6) break;
  }
  return unique.length > 0 ? unique : ['feature_idea'];
}

function sanitizeScreenshotDataUrl(value: string): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return '';
  if (trimmed.length > MAX_SCREENSHOT_BYTES) return '';
  return SAFE_IMAGE_DATA_URL_RE.test(trimmed) ? trimmed : '';
}

function mapDocToFeedbackItem(id: string, data: Record<string, unknown>): SubmittedFeedbackItem {
  const rawCats = Array.isArray(data.categories) ? data.categories : [];
  const categories = rawCats.filter((c): c is FeedbackCategoryId =>
    typeof c === 'string' && ALLOWED_CATEGORIES.has(c as FeedbackCategoryId)
  );
  const rawPriority = typeof data.priority === 'string' ? data.priority : 'drawing_feel';
  const priority: FeedbackPriorityId = ALLOWED_PRIORITIES.has(rawPriority as FeedbackPriorityId)
    ? (rawPriority as FeedbackPriorityId)
    : 'drawing_feel';
  const createdAt = data.createdAt;
  const createdAtMs =
    createdAt instanceof Timestamp
      ? createdAt.toMillis()
      : typeof createdAt === 'object' &&
        createdAt !== null &&
        'toMillis' in createdAt &&
        typeof (createdAt as { toMillis: () => number }).toMillis === 'function'
      ? (createdAt as { toMillis: () => number }).toMillis()
      : Date.now();

  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Artist',
    categories: categories.length > 0 ? categories : ['feature_idea'],
    rating:
      typeof data.rating === 'number' && Number.isFinite(data.rating)
        ? Math.min(5, Math.max(1, Math.round(data.rating)))
        : 5,
    priority,
    notes: typeof data.notes === 'string' ? data.notes : '',
    appContext: typeof data.appContext === 'string' ? data.appContext : '',
    screenshotDataUrl:
      typeof data.screenshotDataUrl === 'string' ? data.screenshotDataUrl : '',
    createdAtMs,
  };
}

export async function submitAppFeedback(
  user: User,
  payload: SubmitFeedbackPayload
): Promise<SubmittedFeedbackItem> {
  if (!user.emailVerified) {
    throw new Error('Please sign in with a verified Google account to send feedback.');
  }

  const feedbackId = makeFeedbackDocId(user.uid);
  const path = `feedback/${feedbackId}`;
  const categories = sanitizeCategories(payload.categories);
  const rating = Math.min(5, Math.max(1, Math.round(payload.rating || 5)));
  const priority: FeedbackPriorityId = ALLOWED_PRIORITIES.has(payload.priority)
    ? payload.priority
    : 'drawing_feel';
  const notes = (payload.notes || '').trim().slice(0, 1000);
  const appContext = (payload.appContext || '').trim().slice(0, 240);
  const screenshotDataUrl = sanitizeScreenshotDataUrl(payload.screenshotDataUrl);
  const displayName = sanitizeDisplayName(user);

  try {
    await setDoc(doc(db, 'feedback', feedbackId), {
      ownerId: user.uid,
      displayName,
      categories,
      rating,
      priority,
      notes,
      appContext,
      screenshotDataUrl,
      createdAt: serverTimestamp(),
    });

    return {
      id: feedbackId,
      ownerId: user.uid,
      displayName,
      categories,
      rating,
      priority,
      notes,
      appContext,
      screenshotDataUrl,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadMyAppFeedback(user: User): Promise<SubmittedFeedbackItem[]> {
  const path = 'feedback';
  try {
    const q = query(
      collection(db, 'feedback'),
      where('ownerId', '==', user.uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToFeedbackItem(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllAppFeedbackForAdmin(user: User): Promise<SubmittedFeedbackItem[]> {
  if (!isFeedbackAdminUser(user)) {
    return loadMyAppFeedback(user);
  }
  const path = 'feedback';
  try {
    const q = query(
      collection(db, 'feedback'),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToFeedbackItem(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteAppFeedback(feedbackId: string): Promise<void> {
  if (!SAFE_DOC_ID_RE.test(feedbackId)) {
    throw new Error('Invalid feedback ID.');
  }
  const path = `feedback/${feedbackId}`;
  try {
    await deleteDoc(doc(db, 'feedback', feedbackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
