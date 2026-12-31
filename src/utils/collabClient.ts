import {
  SymmetryMode,
  ToolSettings,
} from '../types/studio';
import { DEFAULT_TOOL_SETTINGS } from './storage';
import {
  VectorToolType,
  createStrokeSession,
  finishStrokeTaper,
  floodFillLayer,
  renderStrokeSegment,
  stampInitialPoint,
} from './brushEngine';

export interface CollabCursor {
  x: number;
  y: number;
  drawing: boolean;
}

export interface CollabParticipantInfo {
  clientId: string;
  name: string;
  color: string;
  cursor: CollabCursor | null;
}

export interface CollabChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  createdAt: number;
}

export interface CollabStrokePoint {
  x: number;
  y: number;
  pressure: number;
  t: number;
}

export interface CollabStrokeOp {
  id: string;
  kind: 'stroke';
  authorId: string;
  authorName: string;
  tool: string;
  color: string;
  settings: Partial<ToolSettings>;
  points: CollabStrokePoint[];
  symmetry: SymmetryMode;
  seed: number;
  ts: number;
}

export interface CollabFillOp {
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

export interface CollabClearOp {
  id: string;
  kind: 'clear';
  authorId: string;
  authorName: string;
  ts: number;
}

export type CollabOp = CollabStrokeOp | CollabFillOp | CollabClearOp;

export interface CollabLiveStrokeChunk {
  clientId: string;
  strokeId: string;
  tool: string;
  color: string;
  size: number;
  opacity: number;
  points: Array<{ x: number; y: number; pressure: number }>;
}

export interface CollabCursorUpdate {
  clientId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  drawing: boolean;
}

export interface CollabPingEvent {
  id: string;
  clientId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  ts: number;
}

export interface CollabRoomSettingsPayload {
  roomLocked: boolean;
  hostId?: string;
  updatedBy?: string;
}

export interface CollabRoomJoinedPayload {
  roomCode: string;
  selfId: string;
  selfColor: string;
  hostId?: string;
  roomLocked?: boolean;
  maxParticipants?: number;
  canvasWidth: number;
  canvasHeight: number;
  bgMode: string;
  snapshotDataUrl: string | null;
  participants: CollabParticipantInfo[];
  operations: CollabOp[];
  messages: CollabChatMessage[];
}

export interface CollabClientEvents {
  onStatusChange?: (status: 'disconnected' | 'connecting' | 'connected') => void;
  onJoined?: (payload: CollabRoomJoinedPayload) => void;
  onPresence?: (participants: CollabParticipantInfo[], info?: { joinedName?: string; leftName?: string }) => void;
  onCursor?: (update: CollabCursorUpdate) => void;
  onPing?: (ping: CollabPingEvent) => void;
  onRoomSettings?: (settings: CollabRoomSettingsPayload) => void;
  onLiveStroke?: (chunk: CollabLiveStrokeChunk) => void;
  onOpApplied?: (op: CollabOp) => void;
  onOpUndone?: (targetOpId: string, authorId: string) => void;
  onChatMessage?: (msg: CollabChatMessage) => void;
  onError?: (code: string, message: string) => void;
}

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function parseRoomCodeInput(raw: string): string {
  const trimmed = raw.trim();
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const u = new URL(trimmed);
      const qRoom = u.searchParams.get('room');
      if (qRoom) {
        return qRoom.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      }
    }
  } catch {
    // Fallback to raw cleaning
  }
  return trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export class CollabSocketClient {
  private ws: WebSocket | null = null;
  private events: CollabClientEvents;
  private manualClose = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pendingQueue: string[] = [];
  private lastJoinPayload: {
    roomCode: string;
    name: string;
    color?: string;
    clientId: string;
    canvasWidth: number;
    canvasHeight: number;
    bgMode: string;
    initialSnapshotDataUrl?: string | null;
  } | null = null;

  constructor(events: CollabClientEvents) {
    this.events = events;
  }

  public updateEvents(events: CollabClientEvents) {
    this.events = events;
  }

  public connectAndJoin(params: {
    roomCode: string;
    name: string;
    color?: string;
    clientId: string;
    canvasWidth: number;
    canvasHeight: number;
    bgMode: string;
    initialSnapshotDataUrl?: string | null;
  }) {
    this.manualClose = false;
    this.lastJoinPayload = params;
    this.clearReconnectTimer();
    this.openSocket();
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private openSocket() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
    }

    this.events.onStatusChange?.('connecting');
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws/collab`;
    const sock = new WebSocket(url);
    this.ws = sock;

    sock.onopen = () => {
      this.reconnectAttempts = 0;
      this.events.onStatusChange?.('connected');
      if (this.lastJoinPayload) {
        sock.send(
          JSON.stringify({
            type: 'room:join',
            ...this.lastJoinPayload,
          })
        );
      }
      while (this.pendingQueue.length > 0 && sock.readyState === WebSocket.OPEN) {
        const queued = this.pendingQueue.shift();
        if (queued) sock.send(queued);
      }
    };

    sock.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'room:joined':
          this.events.onJoined?.(msg as unknown as CollabRoomJoinedPayload);
          break;
        case 'room:presence':
          this.events.onPresence?.(
            (msg.participants as CollabParticipantInfo[]) || [],
            {
              joinedName: typeof msg.joinedName === 'string' ? msg.joinedName : undefined,
              leftName: typeof msg.leftName === 'string' ? msg.leftName : undefined,
            }
          );
          break;
        case 'cursor:update':
          this.events.onCursor?.(msg as unknown as CollabCursorUpdate);
          break;
        case 'cursor:ping':
          this.events.onPing?.(msg as unknown as CollabPingEvent);
          break;
        case 'room:settings':
          this.events.onRoomSettings?.({
            roomLocked: Boolean(msg.roomLocked),
            hostId: typeof msg.hostId === 'string' ? msg.hostId : undefined,
            updatedBy: typeof msg.updatedBy === 'string' ? msg.updatedBy : undefined,
          });
          break;
        case 'stroke:live':
          this.events.onLiveStroke?.(msg as unknown as CollabLiveStrokeChunk);
          break;
        case 'op:applied':
          if (msg.op) this.events.onOpApplied?.(msg.op as CollabOp);
          break;
        case 'op:undone':
          if (typeof msg.targetOpId === 'string' && typeof msg.authorId === 'string') {
            this.events.onOpUndone?.(msg.targetOpId, msg.authorId);
          }
          break;
        case 'chat:message':
          if (msg.message) {
            this.events.onChatMessage?.(msg.message as CollabChatMessage);
          }
          break;
        case 'room:error':
          this.events.onError?.(
            typeof msg.code === 'string' ? msg.code : 'ERROR',
            typeof msg.message === 'string' ? msg.message : 'Room connection error'
          );
          break;
      }
    };

    sock.onclose = () => {
      this.events.onStatusChange?.('disconnected');
      if (!this.manualClose && this.lastJoinPayload) {
        const delay = Math.min(8000, 1000 * Math.pow(1.6, this.reconnectAttempts));
        this.reconnectAttempts++;
        this.clearReconnectTimer();
        this.reconnectTimer = window.setTimeout(() => {
          if (!this.manualClose && this.lastJoinPayload) {
            this.openSocket();
          }
        }, delay);
      }
    };

    sock.onerror = () => {
      // onclose handles reconnect
    };
  }

  public send(payload: unknown, queueIfOffline = false) {
    const encoded = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(encoded);
    } else if (queueIfOffline && this.pendingQueue.length < 40) {
      this.pendingQueue.push(encoded);
    }
  }

  public leave() {
    this.manualClose = true;
    this.lastJoinPayload = null;
    this.pendingQueue = [];
    this.clearReconnectTimer();
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify({ type: 'room:leave' }));
        } catch {
          // ignore
        }
      }
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.events.onStatusChange?.('disconnected');
  }
}

export function renderCollabOpToLayerCanvas(
  targetCanvas: HTMLCanvasElement,
  op: CollabOp,
  canvasWidth: number,
  canvasHeight: number
) {
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  if (op.kind === 'clear') {
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
    return;
  }

  if (op.kind === 'fill') {
    floodFillLayer(
      ctx,
      op.x,
      op.y,
      op.color,
      op.opacity,
      op.tolerance,
      false
    );
    return;
  }

  if (op.kind === 'stroke' && op.points.length > 0) {
    const rawTool = op.tool as VectorToolType;
    const validTool: VectorToolType =
      rawTool in DEFAULT_TOOL_SETTINGS ? rawTool : 'pen';
    const baseSettings = DEFAULT_TOOL_SETTINGS[validTool] || DEFAULT_TOOL_SETTINGS.pen;
    const mergedSettings: ToolSettings = {
      ...baseSettings,
      ...(op.settings || {}),
    };

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvasWidth;
    tempCanvas.height = canvasHeight;
    const tctx = tempCanvas.getContext('2d');
    if (!tctx) return;

    const first = op.points[0];
    const session = createStrokeSession(
      validTool,
      op.color,
      mergedSettings,
      first.x,
      first.y,
      first.pressure,
      'pen',
      first.t || op.ts,
      canvasWidth,
      canvasHeight,
      op.symmetry || 'off',
      op.seed
    );
    stampInitialPoint(tctx, session);

    for (let i = 1; i < op.points.length; i++) {
      const pt = op.points[i];
      renderStrokeSegment(
        tctx,
        session,
        pt.x,
        pt.y,
        pt.pressure,
        pt.t || op.ts + i * 8
      );
    }
    finishStrokeTaper(tctx, session);

    ctx.save();
    ctx.globalCompositeOperation = validTool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.globalAlpha = session.opacity;
    ctx.drawImage(tempCanvas, 0, 0);
    ctx.restore();

    tempCanvas.width = 0;
    tempCanvas.height = 0;
  }
}
