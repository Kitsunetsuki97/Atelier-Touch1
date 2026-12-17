import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  LogOut,
  Palette,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { signInWithGoogle, signOutFromStudio } from '../firebase';
import {
  CloudArtworkSummary,
  CloudSyncedLayerData,
  deleteCloudArtwork,
  ensureUserStudioProfile,
  listCloudArtworks,
  loadCloudArtworkLayers,
  loadUserStudioProfile,
} from '../utils/cloudSync';

interface CloudSyncModalProps {
  open: boolean;
  user: User | null;
  authReady: boolean;
  currentTitle: string;
  currentLayerCount: number;
  currentSwatches: string[];
  preferredBrush: string;
  onSyncCurrentArtwork: () => Promise<void>;
  onImportCloudArtwork: (
    artwork: CloudArtworkSummary,
    layers: CloudSyncedLayerData[]
  ) => Promise<void>;
  onApplySyncedSwatches: (swatches: string[]) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  open,
  user,
  authReady,
  currentTitle,
  currentLayerCount,
  currentSwatches,
  preferredBrush,
  onSyncCurrentArtwork,
  onImportCloudArtwork,
  onApplySyncedSwatches,
  onNotify,
  onClose,
}) => {
  const [artworks, setArtworks] = useState<CloudArtworkSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshCloudList = useCallback(async () => {
    if (!user) return;
    setLoadingList(true);
    setErrorMsg(null);
    try {
      const list = await listCloudArtworks(user.uid);
      setArtworks(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load cloud artworks.');
    } finally {
      setLoadingList(false);
    }
  }, [user]);

  useEffect(() => {
    if (open && authReady && user) {
      void refreshCloudList();
    }
  }, [open, authReady, user, refreshCloudList]);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setBusyAction('signin');
    setErrorMsg(null);
    try {
      await signInWithGoogle();
      onNotify('Signed in to Atelier Cloud');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Sign-in was cancelled or blocked by popup settings.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = async () => {
    setBusyAction('signout');
    try {
      await signOutFromStudio();
      setArtworks([]);
      onNotify('Signed out of Atelier Cloud');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadCurrent = async () => {
    if (!user) return;
    setBusyAction('upload');
    setErrorMsg(null);
    try {
      await onSyncCurrentArtwork();
      await refreshCloudList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cloud backup failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncSwatches = async (direction: 'push' | 'pull') => {
    if (!user) return;
    setBusyAction(`swatches-${direction}`);
    setErrorMsg(null);
    try {
      if (direction === 'push') {
        await ensureUserStudioProfile(user, preferredBrush, currentSwatches);
        onNotify('Swatches saved to cloud');
      } else {
        const profile = await loadUserStudioProfile(user.uid);
        if (profile && profile.swatches.length > 0) {
          onApplySyncedSwatches(profile.swatches);
          onNotify(`Restored ${profile.swatches.length} cloud swatches`);
        } else {
          onNotify('No saved cloud swatches yet');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Swatch sync failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenArtwork = async (art: CloudArtworkSummary) => {
    if (!user) return;
    setBusyAction(`open-${art.id}`);
    setErrorMsg(null);
    try {
      const layers = await loadCloudArtworkLayers(user.uid, art.id);
      await onImportCloudArtwork(art, layers);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not download artwork layers.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteArtwork = async (art: CloudArtworkSummary) => {
    if (!user) return;
    setBusyAction(`del-${art.id}`);
    setErrorMsg(null);
    try {
      await deleteCloudArtwork(user.uid, art.id);
      setArtworks((prev) => prev.filter((item) => item.id !== art.id));
      onNotify(`Removed "${art.title}" from cloud`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete cloud artwork.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-md flex items-center justify-center p-4"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl max-h-[86dvh] rounded-2xl bg-white border border-black/12 shadow-2xl flex flex-col overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-black/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cloud className="w-5 h-5 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#141418] truncate">
                Atelier Cloud Sync
              </h2>
              <p className="text-xs text-[#52525E] truncate">
                Back up multi-layer artworks and color swatches across devices
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cloud Sync"
            className="w-10 h-10 rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] flex items-center justify-center transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!authReady ? (
            <div className="py-12 text-center text-sm text-[#52525E]">
              Connecting to Atelier Cloud...
            </div>
          ) : !user ? (
            <div className="py-8 max-w-md mx-auto text-center space-y-5">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E85D3F]/12 border border-[#E85D3F]/30 flex items-center justify-center">
                <Cloud className="w-7 h-7 text-[#E85D3F]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-base font-semibold text-[#141418]">
                  Sync your studio across phone, tablet, and desktop
                </h3>
                <p className="text-sm text-[#52525E] leading-relaxed">
                  Sign in with Google to save your active multi-layer canvases and custom color
                  palettes privately to your account and pick up where you left off anywhere.
                </p>
              </div>
              {errorMsg && <p className="text-xs text-[#DC2626]">{errorMsg}</p>}
              <button
                type="button"
                disabled={busyAction === 'signin'}
                onClick={() => void handleGoogleSignIn()}
                className="min-h-[46px] px-6 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition whitespace-nowrap"
              >
                <Cloud className="w-4 h-4" />
                <span>{busyAction === 'signin' ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </div>
          ) : (
            <>
              {/* Account & Quick Sync Row */}
              <div className="rounded-xl bg-[#F6F7F9] border border-black/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Artist'}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-black/15 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[#E85D3F]/15 text-[#C84023] font-semibold flex items-center justify-center shrink-0">
                      {(user.displayName || user.email || 'A').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#141418] truncate">
                      {user.displayName || 'Signed-in Artist'}
                    </div>
                    <div className="text-xs text-[#52525E] truncate">{user.email}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleUploadCurrent()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
                  >
                    <CloudUpload className="w-4 h-4 shrink-0" />
                    <span>
                      {busyAction === 'upload' ? 'Syncing...' : `Sync "${currentTitle.slice(0, 18)}"`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleSignOut()}
                    aria-label="Sign out"
                    title="Sign out"
                    className="w-10 h-10 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Swatches Sync Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 text-xs text-[#52525E]">
                  <Palette className="w-4 h-4 text-[#E85D3F]" />
                  <span>
                    Current canvas: {currentLayerCount} layer{currentLayerCount === 1 ? '' : 's'} ·{' '}
                    {currentSwatches.length} swatches
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleSyncSwatches('push')}
                    className="min-h-[36px] px-3 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] border border-black/10 text-xs font-medium text-[#141418] transition whitespace-nowrap"
                  >
                    Save Swatches
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleSyncSwatches('pull')}
                    className="min-h-[36px] px-3 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] border border-black/10 text-xs font-medium text-[#141418] transition whitespace-nowrap"
                  >
                    Restore Swatches
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-[#FEE2E2]/80 border border-[#EF4444]/35 px-3.5 py-2.5 text-xs text-[#B91C1C]">
                  {errorMsg}
                </div>
              )}

              {/* Cloud Artworks Grid */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#3C3C46]">
                    Cloud Library ({artworks.length})
                  </h3>
                  <button
                    type="button"
                    disabled={loadingList}
                    onClick={() => void refreshCloudList()}
                    className="min-h-[36px] px-2.5 rounded-lg text-xs text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] flex items-center gap-1.5 transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {loadingList && artworks.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#52525E]">
                    Loading cloud artworks...
                  </div>
                ) : artworks.length === 0 ? (
                  <div className="py-10 text-center rounded-xl border border-dashed border-black/12 space-y-2">
                    <p className="text-sm text-[#141418]">No artworks synced yet</p>
                    <p className="text-xs text-[#52525E]">
                      Tap Sync above to back up your current multi-layer canvas to the cloud.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {artworks.map((art) => {
                      const isOpening = busyAction === `open-${art.id}`;
                      const isDeleting = busyAction === `del-${art.id}`;
                      return (
                        <div
                          key={art.id}
                          className="rounded-xl bg-[#F6F7F9] border border-black/10 overflow-hidden flex flex-col"
                        >
                          <div className="aspect-[16/10] bg-[#E9ECEF] relative flex items-center justify-center overflow-hidden">
                            {art.previewDataUrl ? (
                              <img
                                src={art.previewDataUrl}
                                alt={art.title}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <Cloud className="w-6 h-6 text-[#787886]" />
                            )}
                          </div>
                          <div className="p-3 flex items-center justify-between gap-2 bg-white">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#141418] truncate">
                                {art.title}
                              </div>
                              <div className="text-[11px] text-[#52525E] font-mono tabular-nums truncate">
                                {art.width}×{art.height} · {art.layerCount}L ·{' '}
                                {new Date(art.updatedAtMs).toLocaleDateString()}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleOpenArtwork(art)}
                                className="min-h-[36px] px-3 rounded-lg bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
                              >
                                <CloudDownload className="w-3.5 h-3.5" />
                                <span>{isOpening ? 'Loading...' : 'Open'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => void handleDeleteArtwork(art)}
                                aria-label={`Delete ${art.title} from cloud`}
                                title="Remove from cloud"
                                className="w-9 h-9 rounded-lg text-[#646472] hover:text-[#DC2626] hover:bg-black/[0.06] flex items-center justify-center transition"
                              >
                                <Trash2 className={`w-3.5 h-3.5 ${isDeleting ? 'opacity-40' : ''}`} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
