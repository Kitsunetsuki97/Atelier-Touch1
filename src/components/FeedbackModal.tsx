import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  Crosshair,
  Loader2,
  LogIn,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { signInWithGoogle } from '../firebase';
import { AppCaptureSpotlight, InAppCaptureResult } from '../utils/appScreenCapture';
import {
  FEEDBACK_CATEGORY_OPTIONS,
  FEEDBACK_PRIORITY_OPTIONS,
  FeedbackCategoryId,
  FeedbackPriorityId,
  SubmittedFeedbackItem,
  deleteAppFeedback,
  isFeedbackAdminUser,
  loadAllAppFeedbackForAdmin,
  loadMyAppFeedback,
  submitAppFeedback,
} from '../utils/feedbackSync';

export type InAppCaptureSource = 'viewport' | 'canvas';

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  appContextSummary: string;
  onCaptureInAppScreen: (
    source: InAppCaptureSource,
    spotlight?: AppCaptureSpotlight | null
  ) => InAppCaptureResult | null;
  onShowToast?: (message: string) => void;
}

const PRIORITY_LABELS: Record<FeedbackPriorityId, string> = {
  fix_bug: 'Fix a glitch or bug',
  drawing_feel: 'Improve drawing feel',
  mobile_menus: 'Polish mobile menus',
  performance: 'Boost speed & smoothness',
  new_tool: 'Add a new tool',
};

const CATEGORY_LABELS: Record<FeedbackCategoryId, string> = {
  brushes: 'Brushes',
  spen: 'S Pen',
  mobile_ui: 'Menus & Scale',
  canvas: 'Canvas',
  layers: 'Layers',
  performance: 'Speed',
  import_export: 'Import/Export',
  feature_idea: 'New Idea',
};

function formatShortDate(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  open,
  onClose,
  user,
  appContextSummary,
  onCaptureInAppScreen,
  onShowToast,
}) => {
  const [view, setView] = useState<'form' | 'history'>('form');
  const [selectedCategories, setSelectedCategories] = useState<FeedbackCategoryId[]>(['brushes']);
  const [rating, setRating] = useState<number>(4);
  const [priority, setPriority] = useState<FeedbackPriorityId>('drawing_feel');
  const [notes, setNotes] = useState<string>('');
  const [captureSource, setCaptureSource] = useState<InAppCaptureSource>('viewport');
  const [spotlight, setSpotlight] = useState<AppCaptureSpotlight | null>(null);
  const [capture, setCapture] = useState<InAppCaptureResult | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [submittedBanner, setSubmittedBanner] = useState<boolean>(false);

  const [historyItems, setHistoryItems] = useState<SubmittedFeedbackItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isAdmin = isFeedbackAdminUser(user);

  const refreshHistory = useCallback(async () => {
    if (!user || !user.emailVerified) {
      setHistoryItems([]);
      return;
    }
    setHistoryLoading(true);
    try {
      const items = isAdmin
        ? await loadAllAppFeedbackForAdmin(user)
        : await loadMyAppFeedback(user);
      setHistoryItems(items);
    } catch {
      setHistoryItems([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [user, isAdmin]);

  useEffect(() => {
    if (!open) return;
    setErrorMessage('');
    setSubmittedBanner(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open && view === 'history') {
      void refreshHistory();
    }
  }, [open, view, refreshHistory]);

  const toggleCategory = (id: FeedbackCategoryId) => {
    setErrorMessage('');
    setSelectedCategories((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  };

  const handleCapture = (
    nextSource: InAppCaptureSource = captureSource,
    nextSpotlight: AppCaptureSpotlight | null = spotlight
  ) => {
    setErrorMessage('');
    const result = onCaptureInAppScreen(nextSource, nextSpotlight);
    if (!result) {
      setErrorMessage('Could not capture the active canvas right now. Try again after painting.');
      return;
    }
    setCaptureSource(nextSource);
    setCapture(result);
  };

  const handlePreviewTap = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    // Account for the 34px in-app header strip (~8% of height)
    const relX = Math.max(0.03, Math.min(0.97, (e.clientX - rect.left) / rect.width));
    const rawRelY = (e.clientY - rect.top) / rect.height;
    const relY = Math.max(0.03, Math.min(0.97, (rawRelY - 0.08) / 0.92));
    const nextPin: AppCaptureSpotlight = { x: relX, y: relY };
    setSpotlight(nextPin);
    handleCapture(captureSource, nextPin);
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    setErrorMessage('');
    try {
      await signInWithGoogle();
      onShowToast?.('Signed in — ready to send feedback');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Sign-in did not complete.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = async () => {
    setErrorMessage('');
    if (!user) {
      setErrorMessage('Sign in with Google below so your feedback saves securely.');
      return;
    }
    if (!user.emailVerified) {
      setErrorMessage('A verified Google account email is required to send feedback.');
      return;
    }
    if (selectedCategories.length === 0) {
      setErrorMessage('Pick at least one area you would like improved.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await submitAppFeedback(user, {
        categories: selectedCategories,
        rating,
        priority,
        notes,
        appContext: appContextSummary,
        screenshotDataUrl: capture?.dataUrl ?? '',
      });
      setHistoryItems((prev) => [saved, ...prev]);
      setNotes('');
      setCapture(null);
      setSpotlight(null);
      setSubmittedBanner(true);
      onShowToast?.('Feedback sent — thank you!');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not send feedback right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteAppFeedback(id);
      setHistoryItems((prev) => prev.filter((item) => item.id !== id));
      onShowToast?.('Feedback removed');
    } catch {
      setErrorMessage('Could not delete that feedback item.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4 bg-black/30 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('bottom')}
        role="dialog"
        aria-modal="true"
        aria-label="Send Atelier Touch feedback"
        onPointerDown={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[460px] max-h-[90dvh] sm:max-h-[84dvh] rounded-t-3xl sm:rounded-3xl bg-white/98 border border-black/12 shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquarePlus className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-tight text-[#141418] leading-tight truncate">
                Studio Feedback
              </h2>
              <p className="text-[11px] text-[#646472] truncate">
                Tell us what to improve next
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="grid grid-cols-2 p-0.5 rounded-xl bg-[#EEF0F4] border border-black/10">
              <button
                type="button"
                onClick={() => setView('form')}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold transition ${
                  view === 'form'
                    ? 'bg-white text-[#141418] shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                New
              </button>
              <button
                type="button"
                onClick={() => setView('history')}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold transition ${
                  view === 'history'
                    ? 'bg-white text-[#141418] shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                {isAdmin ? 'Inbox' : 'Sent'}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close feedback modal"
              className="min-h-[40px] min-w-[40px] -mr-1 flex items-center justify-center rounded-xl text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4 overscroll-contain"
          style={{ touchAction: 'pan-y' }}
        >
          {view === 'form' ? (
            <>
              <AnimatePresence>
                {submittedBanner && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="p-3 rounded-2xl bg-emerald-500/12 border border-emerald-600/30 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 text-[12px] font-semibold text-emerald-700">
                      <Check className="w-4 h-4 shrink-0" />
                      <span>Thanks! Your feedback was saved.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setView('history')}
                      className="text-[11px] font-semibold text-[#141418] underline shrink-0"
                    >
                      View
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Q1: Multi-select improvement questionnaire */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label className="text-[12.5px] font-semibold text-[#141418]">
                    1. What would you like improved?
                  </label>
                  <span className="text-[11px] text-[#646472] tabular-nums">
                    {selectedCategories.length}/6 selected
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {FEEDBACK_CATEGORY_OPTIONS.map((opt) => {
                    const active = selectedCategories.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleCategory(opt.id)}
                        className={`min-h-[52px] px-3 py-2 rounded-2xl border text-left transition active:scale-[0.98] ${
                          active
                            ? 'bg-[#E85D3F]/14 border-[#E85D3F] text-[#141418]'
                            : 'bg-[#F6F7F9] hover:bg-black/[0.05] border-black/10 text-[#282832]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[12px] font-semibold leading-tight">
                            {opt.label}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />}
                        </div>
                        <p className="text-[10.5px] text-[#646472] leading-snug mt-0.5 line-clamp-1">
                          {opt.hint}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Q2: Overall studio feel rating */}
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-[12.5px] font-semibold text-[#141418]">
                    2. How smooth does the app feel right now?
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[#C84023]">
                    {rating}/5
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((value) => {
                    const filled = value <= rating;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setRating(value)}
                        aria-label={`Rate ${value} out of 5`}
                        aria-pressed={rating === value}
                        className={`min-h-[44px] rounded-xl border flex items-center justify-center gap-1 transition active:scale-95 ${
                          filled
                            ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#C84023]'
                            : 'bg-[#F6F7F9] border-black/10 text-[#646472]'
                        }`}
                      >
                        <Star
                          className={`w-4 h-4 ${
                            filled ? 'fill-[#E85D3F] text-[#E85D3F]' : ''
                          }`}
                        />
                        <span className="text-[11.5px] font-mono font-semibold">{value}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Q3: Top Priority */}
              <div className="space-y-1.5">
                <span className="text-[12.5px] font-semibold text-[#141418] block">
                  3. Biggest priority for the next update
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {FEEDBACK_PRIORITY_OPTIONS.map((opt) => {
                    const active = priority === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPriority(opt.id)}
                        className={`min-h-[42px] px-3 rounded-xl border text-left text-[12px] font-medium flex items-center justify-between gap-2 transition active:scale-[0.98] ${
                          active
                            ? 'bg-[#141418] border-[#141418] text-white'
                            : 'bg-[#F6F7F9] hover:bg-black/[0.05] border-black/10 text-[#282832]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Q4: In-App-Only Screen Capture (Strictly Atelier Touch Canvas Only) */}
              <div className="p-3 rounded-2xl bg-[#F6F7F9] border border-black/10 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[12.5px] font-semibold text-[#141418]">
                      4. In-App Screen Capture
                    </div>
                    <p className="text-[11px] text-[#646472] leading-snug mt-0.5">
                      Captures only your Atelier Touch canvas view — never outside apps or files.
                    </p>
                  </div>
                </div>

                {!capture ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleCapture('viewport', null)}
                      className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-black/[0.04] border border-black/12 text-[12px] font-semibold text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                    >
                      <Camera className="w-4 h-4 text-[#E85D3F] shrink-0" />
                      <span>Capture View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCapture('canvas', null)}
                      className="min-h-[44px] px-3 rounded-xl bg-white hover:bg-black/[0.04] border border-black/12 text-[12px] font-semibold text-[#141418] flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                    >
                      <Camera className="w-4 h-4 text-[#52525E] shrink-0" />
                      <span>Full Canvas</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={handlePreviewTap}
                      aria-label="Tap anywhere on the in-app capture to circle a spot"
                      className="relative w-full overflow-hidden rounded-xl border border-black/15 bg-white block group focus:outline-none"
                    >
                      <img
                        src={capture.dataUrl}
                        alt="In-app Atelier Touch canvas capture"
                        className="w-full max-h-[200px] object-contain bg-[#ECEEF2]"
                      />
                      <span className="pointer-events-none absolute bottom-2 left-2 px-2 py-0.5 rounded-lg bg-[#141418]/80 text-white text-[10px] font-medium flex items-center gap-1">
                        <Crosshair className="w-3 h-3" />
                        <span>Tap image to circle an area</span>
                      </span>
                    </button>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                      <span className="text-[#646472] font-mono tabular-nums">
                        {captureSource === 'viewport' ? 'Live View' : 'Full Canvas'} ·{' '}
                        {Math.max(1, Math.round(capture.bytes / 1024))} KB
                      </span>
                      <div className="flex items-center gap-1.5">
                        {spotlight && (
                          <button
                            type="button"
                            onClick={() => {
                              setSpotlight(null);
                              handleCapture(captureSource, null);
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-white border border-black/12 text-[#52525E] font-medium"
                          >
                            Clear Pin
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleCapture(
                              captureSource === 'viewport' ? 'canvas' : 'viewport',
                              spotlight
                            )
                          }
                          className="min-h-[34px] px-2.5 rounded-lg bg-white border border-black/12 text-[#141418] font-medium flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{captureSource === 'viewport' ? 'Full Canvas' : 'Live View'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCapture(null);
                            setSpotlight(null);
                          }}
                          aria-label="Remove screen capture"
                          className="min-h-[34px] px-2.5 rounded-lg bg-white border border-black/12 text-[#B91C1C] font-medium"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Q5: Notes */}
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <label
                    htmlFor="atelier-feedback-notes"
                    className="text-[12.5px] font-semibold text-[#141418]"
                  >
                    5. Details or ideas (optional)
                  </label>
                  <span className="text-[10.5px] font-mono tabular-nums text-[#646472]">
                    {notes.length}/1000
                  </span>
                </div>
                <textarea
                  id="atelier-feedback-notes"
                  rows={3}
                  maxLength={1000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe what happened, what felt off, or what you'd love to see..."
                  className="w-full px-3 py-2.5 rounded-2xl bg-[#F6F7F9] border border-black/12 text-[13px] text-[#141418] placeholder:text-[#787886] focus:outline-none focus:border-[#E85D3F] resize-none select-text"
                />
                <p className="text-[10.5px] text-[#646472] truncate">
                  Device context attached · {appContextSummary}
                </p>
              </div>

              {errorMessage && (
                <p className="text-[12px] font-medium text-[#B91C1C] bg-[#FEE2E2]/80 px-3 py-2 rounded-xl">
                  {errorMessage}
                </p>
              )}
            </>
          ) : (
            <div className="space-y-2.5">
              {!user ? (
                <div className="p-4 rounded-2xl bg-[#F6F7F9] border border-black/10 text-center space-y-2.5">
                  <p className="text-[12.5px] text-[#52525E]">
                    Sign in with Google to see your submitted feedback.
                  </p>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void handleSignIn()}
                    className="min-h-[44px] px-4 rounded-xl bg-[#141418] text-white text-[12.5px] font-semibold inline-flex items-center gap-2 active:scale-[0.98]"
                  >
                    {signingIn ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LogIn className="w-4 h-4" />
                    )}
                    <span>Sign in with Google</span>
                  </button>
                </div>
              ) : historyLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#646472]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#E85D3F]" />
                  <span>Loading feedback…</span>
                </div>
              ) : historyItems.length === 0 ? (
                <div className="py-10 text-center space-y-1">
                  <p className="text-[13px] font-semibold text-[#141418]">No feedback sent yet</p>
                  <p className="text-[11.5px] text-[#646472]">
                    Your improvement requests and captures will show up here.
                  </p>
                </div>
              ) : (
                historyItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-2xl bg-[#F6F7F9] border border-black/10 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[12px] font-semibold text-[#141418] truncate">
                          {item.categories.map((c) => CATEGORY_LABELS[c]).join(' · ')}
                        </div>
                        <div className="text-[10.5px] text-[#646472]">
                          {isAdmin ? `${item.displayName} · ` : ''}
                          {PRIORITY_LABELS[item.priority]} · {item.rating}/5 ·{' '}
                          {formatShortDate(item.createdAtMs)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => void handleDeleteItem(item.id)}
                        aria-label="Delete feedback entry"
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#646472] hover:text-[#B91C1C] hover:bg-black/[0.06] shrink-0"
                      >
                        {deletingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    {item.notes && (
                      <p className="text-[12px] text-[#282832] leading-snug whitespace-pre-wrap">
                        {item.notes}
                      </p>
                    )}
                    {item.screenshotDataUrl && (
                      <img
                        src={item.screenshotDataUrl}
                        alt="Attached in-app capture"
                        className="w-full max-h-[150px] object-contain rounded-xl border border-black/10 bg-white"
                      />
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer Action */}
        {view === 'form' && (
          <div className="px-4 py-3 border-t border-black/10 bg-white/95 shrink-0">
            {!user ? (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignIn()}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#141418] hover:opacity-92 text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>Sign in with Google to Send Feedback</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#E85D3F] hover:bg-[#d84e30] text-white text-[13px] font-semibold flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.98] disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{submitting ? 'Sending…' : 'Send Feedback'}</span>
              </button>
            )}
          </div>
        )}
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
