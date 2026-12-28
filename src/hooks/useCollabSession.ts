import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CanvasBgMode,
  DirtyRect,
  LayerGroupMeta,
  LayerMeta,
} from '../types/studio';
import {
  CollabChatMessage,
  CollabLiveStrokeChunk,
  CollabOp,
  CollabParticipantInfo,
  CollabRoomJoinedPayload,
  CollabSocketClient,
  generateRoomCode,
  parseRoomCodeInput,
  renderCollabOpToLayerCanvas,
} from '../utils/collabClient';
import { clamp } from '../utils/color';
import { createId, createOffscreenCanvas, releaseCanvas } from '../utils/studioHistoryHelpers';
import type { LayerTransformRecord } from '../utils/nonDestructiveTransform';

export interface CollabPartnerCursorState {
  name: string;
  color: string;
  x: number;
  y: number;
  drawing: boolean;
}

export interface UseCollabSessionOptions {
  isLoaded: boolean;
  canvasSizeRef: React.MutableRefObject<{ width: number; height: number }>;
  backgroundRef: React.MutableRefObject<CanvasBgMode>;
  layersRef: React.MutableRefObject<LayerMeta[]>;
  activeLayerIdRef: React.MutableRefObject<string>;
  layerCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  groupMaskCanvasesRef: React.MutableRefObject<Map<string, HTMLCanvasElement>>;
  layerGroupsRef: React.MutableRefObject<LayerGroupMeta[]>;
  nonDestructiveTransformsRef: React.MutableRefObject<Map<string, LayerTransformRecord>>;
  collabLiveCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  setCanvasSize: React.Dispatch<React.SetStateAction<{ width: number; height: number }>>;
  setLayers: React.Dispatch<React.SetStateAction<LayerMeta[]>>;
  setLayerGroups: React.Dispatch<React.SetStateAction<LayerGroupMeta[]>>;
  setActiveLayerId: React.Dispatch<React.SetStateAction<string>>;
  setBackground: React.Dispatch<React.SetStateAction<CanvasBgMode>>;
  setThumbnailVersion: React.Dispatch<React.SetStateAction<number>>;
  clearHistoryStacks: () => void;
  ensureDocumentBuffers: (width: number, height: number) => void;
  fitCanvasToViewport: (width: number, height: number) => void;
  resetSaveCache: () => void;
  markLayersDirty: (layerIds: string[], dirtyRect?: DirtyRect | DirtyRect[]) => void;
  scheduleComposite: () => void;
  scheduleAutosave: () => void;
  showToast: (message: string) => void;
}

export function useCollabSession({
  isLoaded,
  canvasSizeRef,
  backgroundRef,
  layersRef,
  activeLayerIdRef,
  layerCanvasesRef,
  groupMaskCanvasesRef,
  layerGroupsRef,
  nonDestructiveTransformsRef,
  collabLiveCanvasRef,
  setCanvasSize,
  setLayers,
  setLayerGroups,
  setActiveLayerId,
  setBackground,
  setThumbnailVersion,
  clearHistoryStacks,
  ensureDocumentBuffers,
  fitCanvasToViewport,
  resetSaveCache,
  markLayersDirty,
  scheduleComposite,
  scheduleAutosave,
  showToast,
}: UseCollabSessionOptions) {
  const [collabOpen, setCollabOpen] = useState<boolean>(false);
  const collabOpenRef = useRef<boolean>(false);
  collabOpenRef.current = collabOpen;

  const [collabStatus, setCollabStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );
  const [collabRoomCode, setCollabRoomCode] = useState<string | null>(null);
  const collabRoomCodeRef = useRef<string | null>(null);
  collabRoomCodeRef.current = collabRoomCode;

  const [collabSelfId] = useState<string>(() => createId('artist'));
  const collabSelfIdRef = useRef<string>(collabSelfId);

  const [collabDisplayName, setCollabDisplayName] = useState<string>(() => {
    try {
      return localStorage.getItem('atelier_collab_name') || 'Artist';
    } catch {
      return 'Artist';
    }
  });
  const collabDisplayNameRef = useRef<string>(collabDisplayName);
  collabDisplayNameRef.current = collabDisplayName;

  const [collabParticipants, setCollabParticipants] = useState<CollabParticipantInfo[]>([]);
  const [collabPartnerCursor, setCollabPartnerCursor] =
    useState<CollabPartnerCursorState | null>(null);
  const [collabMessages, setCollabMessages] = useState<CollabChatMessage[]>([]);
  const [collabUnreadCount, setCollabUnreadCount] = useState<number>(0);
  const [collabError, setCollabError] = useState<string | null>(null);

  const collabClientRef = useRef<CollabSocketClient | null>(null);
  const collabLayerIdRef = useRef<string | null>(null);
  const collabBaseSnapshotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const collabOpsRef = useRef<CollabOp[]>([]);
  const collabAppliedOpIdsRef = useRef<Set<string>>(new Set());
  const collabSeenMsgIdsRef = useRef<Set<string>>(new Set());
  const collabHistoryOpsRef = useRef<WeakMap<object, CollabOp>>(new WeakMap());
  const collabStrokeIdRef = useRef<string | null>(null);
  const collabLastLiveIdxRef = useRef<number>(0);
  const collabLastLiveSentMsRef = useRef<number>(0);
  const collabLastCursorSentMsRef = useRef<number>(0);
  const collabAutoJoinedRef = useRef<boolean>(false);
  const collabPartnerLiveRef = useRef<boolean>(false);
  const collabPartnerLiveLastPtRef = useRef<{ strokeId: string; x: number; y: number } | null>(
    null
  );

  const clearCollabLiveCanvas = useCallback(() => {
    const c = collabLiveCanvasRef.current;
    if (c) {
      c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    }
    collabPartnerLiveRef.current = false;
    collabPartnerLiveLastPtRef.current = null;
  }, [collabLiveCanvasRef]);

  const rebuildCollabLayerFromBaseAndOps = useCallback(() => {
    const sharedId = collabLayerIdRef.current;
    if (!sharedId) return;
    const targetCanvas = layerCanvasesRef.current.get(sharedId);
    const tctx = targetCanvas?.getContext('2d', { willReadFrequently: true });
    if (!targetCanvas || !tctx) return;

    const { width, height } = canvasSizeRef.current;
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, width, height);
    if (collabBaseSnapshotCanvasRef.current) {
      tctx.drawImage(collabBaseSnapshotCanvasRef.current, 0, 0, width, height);
    }

    for (const op of collabOpsRef.current) {
      renderCollabOpToLayerCanvas(targetCanvas, op, width, height);
    }

    markLayersDirty([sharedId]);
    setThumbnailVersion((v) => v + 1);
    scheduleComposite();
    scheduleAutosave();
  }, [
    canvasSizeRef,
    layerCanvasesRef,
    markLayersDirty,
    scheduleAutosave,
    scheduleComposite,
    setThumbnailVersion,
  ]);

  const handleCollabJoined = useCallback(
    (payload: CollabRoomJoinedPayload) => {
      clearCollabLiveCanvas();
      setCollabError(null);
      setCollabRoomCode(payload.roomCode);
      setCollabParticipants(payload.participants);

      // Deduplicate & seed room messages
      const seenMsgs = new Set<string>();
      const dedupedMsgs: CollabChatMessage[] = [];
      for (const m of payload.messages || []) {
        if (!seenMsgs.has(m.id)) {
          seenMsgs.add(m.id);
          dedupedMsgs.push(m);
        }
      }
      collabSeenMsgIdsRef.current = seenMsgs;
      setCollabMessages(dedupedMsgs);

      // Sync canvas dimensions if joining a room with a different canvas resolution
      const curSize = canvasSizeRef.current;
      let nextLayers = [...layersRef.current];
      if (curSize.width !== payload.canvasWidth || curSize.height !== payload.canvasHeight) {
        const { canvasWidth: w, canvasHeight: h } = payload;
        for (const oldC of layerCanvasesRef.current.values()) {
          releaseCanvas(oldC);
        }
        for (const oldMask of groupMaskCanvasesRef.current.values()) {
          releaseCanvas(oldMask);
        }
        groupMaskCanvasesRef.current.clear();
        for (const rec of nonDestructiveTransformsRef.current.values()) {
          releaseCanvas(rec.pristineCanvas);
        }
        nonDestructiveTransformsRef.current.clear();
        layerCanvasesRef.current = new Map();
        layerGroupsRef.current = [];
        ensureDocumentBuffers(w, h);
        clearHistoryStacks();
        resetSaveCache();

        const sharedId = createId('layer');
        const sharedCanvas = createOffscreenCanvas(w, h);
        layerCanvasesRef.current.set(sharedId, sharedCanvas);
        const sharedLayer: LayerMeta = {
          id: sharedId,
          name: 'Shared Canvas',
          visible: true,
          opacity: 1,
          blendMode: 'source-over',
          alphaLock: false,
        };
        nextLayers = [sharedLayer];
        collabLayerIdRef.current = sharedId;

        canvasSizeRef.current = { width: w, height: h };
        layersRef.current = nextLayers;
        activeLayerIdRef.current = sharedId;
        setCanvasSize({ width: w, height: h });
        setLayers(nextLayers);
        setLayerGroups([]);
        setActiveLayerId(sharedId);
        if (
          payload.bgMode === 'transparent' ||
          payload.bgMode === '#FFFFFF' ||
          payload.bgMode === '#121215' ||
          payload.bgMode === '#F4EFE6'
        ) {
          backgroundRef.current = payload.bgMode as CanvasBgMode;
          setBackground(payload.bgMode as CanvasBgMode);
        }
        fitCanvasToViewport(w, h);
      } else {
        // Dimensions match: ensure a raster Shared Canvas layer is active
        let targetId = collabLayerIdRef.current;
        const existingTarget = targetId
          ? nextLayers.find(
              (l) => l.id === targetId && l.kind !== 'vector' && l.kind !== 'adjustment'
            )
          : null;
        if (!existingTarget) {
          const newId = createId('layer');
          const c = createOffscreenCanvas(payload.canvasWidth, payload.canvasHeight);
          layerCanvasesRef.current.set(newId, c);
          const sharedLayer: LayerMeta = {
            id: newId,
            name: 'Shared Canvas',
            visible: true,
            opacity: 1,
            blendMode: 'source-over',
            alphaLock: false,
          };
          nextLayers = [...nextLayers, sharedLayer];
          layersRef.current = nextLayers;
          setLayers(nextLayers);
          targetId = newId;
        }
        collabLayerIdRef.current = targetId;
        activeLayerIdRef.current = targetId!;
        setActiveLayerId(targetId!);
      }

      const appliedIds = new Set<string>();
      const opsCopy: CollabOp[] = [];
      for (const op of payload.operations || []) {
        if (!appliedIds.has(op.id)) {
          appliedIds.add(op.id);
          opsCopy.push(op);
        }
      }
      collabAppliedOpIdsRef.current = appliedIds;
      collabOpsRef.current = opsCopy;

      if (payload.snapshotDataUrl) {
        const img = new Image();
        const targetRoom = payload.roomCode;
        img.onload = () => {
          if (collabRoomCodeRef.current !== targetRoom) return;
          const snapCanvas = createOffscreenCanvas(payload.canvasWidth, payload.canvasHeight);
          snapCanvas
            .getContext('2d')
            ?.drawImage(img, 0, 0, payload.canvasWidth, payload.canvasHeight);
          releaseCanvas(collabBaseSnapshotCanvasRef.current);
          collabBaseSnapshotCanvasRef.current = snapCanvas;
          rebuildCollabLayerFromBaseAndOps();
        };
        img.src = payload.snapshotDataUrl;
      } else {
        rebuildCollabLayerFromBaseAndOps();
      }
    },
    [
      activeLayerIdRef,
      backgroundRef,
      canvasSizeRef,
      clearCollabLiveCanvas,
      clearHistoryStacks,
      ensureDocumentBuffers,
      fitCanvasToViewport,
      groupMaskCanvasesRef,
      layerCanvasesRef,
      layerGroupsRef,
      layersRef,
      nonDestructiveTransformsRef,
      rebuildCollabLayerFromBaseAndOps,
      resetSaveCache,
      setActiveLayerId,
      setBackground,
      setCanvasSize,
      setLayerGroups,
      setLayers,
    ]
  );

  // Maintain single WebSocket collaboration client with latest reactive callbacks
  useEffect(() => {
    if (!collabClientRef.current) {
      collabClientRef.current = new CollabSocketClient({});
    }
    collabClientRef.current.updateEvents({
      onStatusChange: (status) => {
        setCollabStatus(status);
      },
      onJoined: (payload) => {
        handleCollabJoined(payload);
      },
      onPresence: (participants, info) => {
        setCollabParticipants(participants);
        const hasPartner = participants.some((p) => p.clientId !== collabSelfIdRef.current);
        if (!hasPartner) {
          setCollabPartnerCursor(null);
          clearCollabLiveCanvas();
          scheduleComposite();
        }
        if (info?.joinedName) {
          showToast(`${info.joinedName} joined the canvas`);
        } else if (info?.leftName) {
          showToast(`${info.leftName} left the room`);
        }
      },
      onCursor: (update) => {
        if (update.clientId === collabSelfIdRef.current) return;
        setCollabPartnerCursor({
          name: update.name,
          color: update.color,
          x: update.x,
          y: update.y,
          drawing: update.drawing,
        });
      },
      onLiveStroke: (chunk: CollabLiveStrokeChunk) => {
        if (chunk.clientId === collabSelfIdRef.current) return;
        const { width, height } = canvasSizeRef.current;
        if (!collabLiveCanvasRef.current || collabLiveCanvasRef.current.width !== width || collabLiveCanvasRef.current.height !== height) {
          const fresh = document.createElement('canvas');
          fresh.width = width;
          fresh.height = height;
          collabLiveCanvasRef.current = fresh;
        }
        const c = collabLiveCanvasRef.current;
        const ctx = c.getContext('2d');
        if (!ctx || !chunk.points || chunk.points.length === 0) return;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const isEraser = chunk.tool === 'eraser';
        ctx.strokeStyle = isEraser ? 'rgba(255, 255, 255, 0.75)' : chunk.color;
        ctx.globalAlpha = clamp(chunk.opacity * 0.78, 0.25, 0.9);
        ctx.lineWidth = Math.max(1.5, chunk.size);

        let prev =
          collabPartnerLiveLastPtRef.current &&
          collabPartnerLiveLastPtRef.current.strokeId === chunk.strokeId
            ? {
                x: collabPartnerLiveLastPtRef.current.x,
                y: collabPartnerLiveLastPtRef.current.y,
              }
            : null;

        if (!prev && chunk.points.length === 1) {
          const p0 = chunk.points[0];
          ctx.beginPath();
          ctx.arc(p0.x, p0.y, Math.max(1, chunk.size * 0.5), 0, Math.PI * 2);
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fill();
          prev = { x: p0.x, y: p0.y };
        } else {
          ctx.beginPath();
          if (prev) {
            ctx.moveTo(prev.x, prev.y);
          } else {
            ctx.moveTo(chunk.points[0].x, chunk.points[0].y);
          }
          for (let i = prev ? 0 : 1; i < chunk.points.length; i++) {
            ctx.lineTo(chunk.points[i].x, chunk.points[i].y);
          }
          ctx.stroke();
          const last = chunk.points[chunk.points.length - 1];
          prev = { x: last.x, y: last.y };
        }

        if (prev) {
          collabPartnerLiveLastPtRef.current = {
            strokeId: chunk.strokeId,
            x: prev.x,
            y: prev.y,
          };
        }
        ctx.restore();
        collabPartnerLiveRef.current = true;
        scheduleComposite();
      },
      onOpApplied: (op) => {
        clearCollabLiveCanvas();
        if (collabAppliedOpIdsRef.current.has(op.id)) {
          scheduleComposite();
          return;
        }
        collabAppliedOpIdsRef.current.add(op.id);
        collabOpsRef.current.push(op);

        const sharedId = collabLayerIdRef.current;
        const targetCanvas = sharedId ? layerCanvasesRef.current.get(sharedId) : null;
        if (sharedId && targetCanvas) {
          const { width, height } = canvasSizeRef.current;
          renderCollabOpToLayerCanvas(targetCanvas, op, width, height);
          markLayersDirty([sharedId]);
          setThumbnailVersion((v) => v + 1);
          scheduleComposite();
          scheduleAutosave();
        }
      },
      onOpUndone: (targetOpId, authorId) => {
        if (!collabAppliedOpIdsRef.current.has(targetOpId)) return;
        collabAppliedOpIdsRef.current.delete(targetOpId);
        collabOpsRef.current = collabOpsRef.current.filter((o) => o.id !== targetOpId);
        rebuildCollabLayerFromBaseAndOps();
        if (authorId !== collabSelfIdRef.current) {
          showToast('Partner undid their stroke');
        }
      },
      onChatMessage: (msg) => {
        if (collabSeenMsgIdsRef.current.has(msg.id)) return;
        collabSeenMsgIdsRef.current.add(msg.id);
        setCollabMessages((prev) => [...prev.slice(-149), msg]);
        if (!collabOpenRef.current && msg.senderId !== collabSelfIdRef.current) {
          setCollabUnreadCount((c) => c + 1);
          showToast(`${msg.senderName}: ${msg.text.slice(0, 44)}`);
        }
      },
      onError: (code, message) => {
        setCollabError(message);
        showToast(message);
        if (code === 'ROOM_FULL') {
          setCollabRoomCode(null);
          collabClientRef.current?.leave();
        }
      },
    });
  }, [
    canvasSizeRef,
    clearCollabLiveCanvas,
    collabLiveCanvasRef,
    handleCollabJoined,
    layerCanvasesRef,
    markLayersDirty,
    rebuildCollabLayerFromBaseAndOps,
    scheduleAutosave,
    scheduleComposite,
    setThumbnailVersion,
    showToast,
  ]);

  // Clean up WebSocket on unmount
  useEffect(() => {
    return () => {
      collabClientRef.current?.leave();
    };
  }, []);

  // Reset unread counter when chat drawer opens
  useEffect(() => {
    if (collabOpen) {
      setCollabUnreadCount(0);
    }
  }, [collabOpen]);

  const handleCreateCollabRoom = useCallback(() => {
    const client = collabClientRef.current;
    if (!client) return;
    setCollabError(null);
    const code = generateRoomCode();
    const { width, height } = canvasSizeRef.current;

    const curActive = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
    const usableLayer =
      curActive && curActive.kind !== 'vector' && curActive.kind !== 'adjustment'
        ? curActive
        : null;

    let initialSnapshotDataUrl: string | null = null;
    if (usableLayer) {
      collabLayerIdRef.current = usableLayer.id;
      const srcCanvas = layerCanvasesRef.current.get(usableLayer.id);
      if (srcCanvas) {
        const snap = createOffscreenCanvas(width, height);
        snap.getContext('2d')?.drawImage(srcCanvas, 0, 0, width, height);
        releaseCanvas(collabBaseSnapshotCanvasRef.current);
        collabBaseSnapshotCanvasRef.current = snap;
        try {
          const png = srcCanvas.toDataURL('image/png');
          if (png.length <= 2_400_000) {
            initialSnapshotDataUrl = png;
          } else {
            const webp = srcCanvas.toDataURL('image/webp', 0.86);
            if (webp.length <= 2_400_000) {
              initialSnapshotDataUrl = webp;
            }
          }
        } catch {
          initialSnapshotDataUrl = null;
        }
      }
    } else {
      collabLayerIdRef.current = null;
      releaseCanvas(collabBaseSnapshotCanvasRef.current);
      collabBaseSnapshotCanvasRef.current = null;
    }

    client.connectAndJoin({
      roomCode: code,
      name: collabDisplayNameRef.current.trim() || 'Artist',
      clientId: collabSelfIdRef.current,
      canvasWidth: width,
      canvasHeight: height,
      bgMode: backgroundRef.current,
      initialSnapshotDataUrl,
    });
  }, [activeLayerIdRef, backgroundRef, canvasSizeRef, layerCanvasesRef, layersRef]);

  const handleJoinCollabRoom = useCallback(
    (codeOrUrl: string) => {
      const client = collabClientRef.current;
      if (!client) return;
      const parsed = parseRoomCodeInput(codeOrUrl);
      if (parsed.length < 4) {
        setCollabError('Enter a valid 4-12 character room code');
        return;
      }
      setCollabError(null);
      collabLayerIdRef.current = null;
      releaseCanvas(collabBaseSnapshotCanvasRef.current);
      collabBaseSnapshotCanvasRef.current = null;
      const { width, height } = canvasSizeRef.current;
      client.connectAndJoin({
        roomCode: parsed,
        name: collabDisplayNameRef.current.trim() || 'Artist',
        clientId: collabSelfIdRef.current,
        canvasWidth: width,
        canvasHeight: height,
        bgMode: backgroundRef.current,
      });
    },
    [backgroundRef, canvasSizeRef]
  );

  // Auto-open & join if user opened an invite URL with ?room=CODE
  useEffect(() => {
    if (!isLoaded || collabAutoJoinedRef.current) return;
    collabAutoJoinedRef.current = true;
    try {
      const url = new URL(window.location.href);
      const roomParam = url.searchParams.get('room');
      if (roomParam) {
        const parsed = parseRoomCodeInput(roomParam);
        url.searchParams.delete('room');
        window.history.replaceState({}, '', url.toString());
        if (parsed.length >= 4) {
          setCollabOpen(true);
          handleJoinCollabRoom(parsed);
        }
      }
    } catch {
      // ignore URL parsing errors
    }
  }, [handleJoinCollabRoom, isLoaded]);

  const handleLeaveCollabRoom = useCallback(() => {
    collabClientRef.current?.leave();
    clearCollabLiveCanvas();
    collabLayerIdRef.current = null;
    releaseCanvas(collabBaseSnapshotCanvasRef.current);
    collabBaseSnapshotCanvasRef.current = null;
    collabOpsRef.current = [];
    collabAppliedOpIdsRef.current.clear();
    collabSeenMsgIdsRef.current.clear();
    setCollabRoomCode(null);
    setCollabParticipants([]);
    setCollabPartnerCursor(null);
    setCollabMessages([]);
    setCollabUnreadCount(0);
    setCollabError(null);
    scheduleComposite();
    showToast('Left shared canvas');
  }, [clearCollabLiveCanvas, scheduleComposite, showToast]);

  const handleSendCollabMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !collabClientRef.current || !collabRoomCodeRef.current) return;
    collabClientRef.current.send(
      {
        type: 'chat:send',
        msgId: createId('msg'),
        text: trimmed,
      },
      true
    );
  }, []);

  const handleCopyCollabInvite = useCallback(() => {
    const code = collabRoomCodeRef.current;
    if (!code) return;
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    const inviteUrl = url.toString();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(inviteUrl).then(
        () => showToast(`Invite link copied · Room ${code}`),
        () => showToast(`Room code: ${code}`)
      );
    } else {
      showToast(`Room code: ${code}`);
    }
  }, [showToast]);

  const handleChangeCollabName = useCallback((name: string) => {
    setCollabDisplayName(name);
    try {
      localStorage.setItem('atelier_collab_name', name);
    } catch {
      // ignore storage failure
    }
  }, []);

  return {
    collabOpen,
    setCollabOpen,
    collabOpenRef,
    collabStatus,
    collabRoomCode,
    collabRoomCodeRef,
    collabSelfId,
    collabSelfIdRef,
    collabDisplayName,
    collabDisplayNameRef,
    collabParticipants,
    collabPartnerCursor,
    collabMessages,
    collabUnreadCount,
    collabError,
    collabClientRef,
    collabLayerIdRef,
    collabBaseSnapshotCanvasRef,
    collabOpsRef,
    collabAppliedOpIdsRef,
    collabSeenMsgIdsRef,
    collabHistoryOpsRef,
    collabStrokeIdRef,
    collabLastLiveIdxRef,
    collabLastLiveSentMsRef,
    collabLastCursorSentMsRef,
    collabPartnerLiveRef,
    collabPartnerLiveLastPtRef,
    clearCollabLiveCanvas,
    rebuildCollabLayerFromBaseAndOps,
    handleCreateCollabRoom,
    handleJoinCollabRoom,
    handleLeaveCollabRoom,
    handleSendCollabMessage,
    handleCopyCollabInvite,
    handleChangeCollabName,
  };
}
