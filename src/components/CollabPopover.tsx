import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  BellOff,
  Check,
  Copy,
  Eye,
  EyeOff,
  Link2,
  Lock,
  LogOut,
  MessageCircle,
  PauseCircle,
  PenTool,
  Radio,
  Send,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  CollabChatMessage,
  CollabParticipantInfo,
  parseRoomCodeInput,
} from '../utils/collabClient';

const ARTIST_BADGE_COLORS = [
  '#E85D3F',
  '#2563EB',
  '#059669',
  '#9333EA',
  '#D97706',
  '#E11D48',
];

const QUICK_CHAT_CHIPS = [
  'Great line!',
  'Check this spot',
  'Swap colors?',
  'Ready!',
  'Hold on a sec',
];

interface CollabPopoverProps {
  open: boolean;
  onClose: () => void;
  status: 'disconnected' | 'connecting' | 'connected';
  roomCode: string | null;
  selfId: string;
  selfColor: string;
  onChangeSelfColor: (hex: string) => void;
  displayName: string;
  onChangeDisplayName: (name: string) => void;
  participants: CollabParticipantInfo[];
  maxParticipants: number;
  hostId: string | null;
  roomLocked: boolean;
  showCursors: boolean;
  broadcastStrokes: boolean;
  receiveStrokes: boolean;
  muteAlerts: boolean;
  onToggleShowCursors: () => void;
  onToggleBroadcastStrokes: () => void;
  onToggleReceiveStrokes: () => void;
  onToggleMuteAlerts: () => void;
  onToggleRoomLock: () => void;
  onSendPing: () => void;
  onClearMessages: () => void;
  messages: CollabChatMessage[];
  errorMsg: string | null;
  onCreateRoom: () => void;
  onJoinRoom: (codeOrUrl: string) => void;
  onLeaveRoom: () => void;
  onSendMessage: (text: string) => void;
  onCopyInviteLink: () => void;
  onCopyRoomCode: () => void;
}

function formatMessageTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const CollabPopover: React.FC<CollabPopoverProps> = ({
  open,
  onClose,
  status,
  roomCode,
  selfId,
  selfColor,
  onChangeSelfColor,
  displayName,
  onChangeDisplayName,
  participants,
  maxParticipants,
  hostId,
  roomLocked,
  showCursors,
  broadcastStrokes,
  receiveStrokes,
  muteAlerts,
  onToggleShowCursors,
  onToggleBroadcastStrokes,
  onToggleReceiveStrokes,
  onToggleMuteAlerts,
  onToggleRoomLock,
  onSendPing,
  onClearMessages,
  messages,
  errorMsg,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSendMessage,
  onCopyInviteLink,
  onCopyRoomCode,
}) => {
  const [joinInput, setJoinInput] = useState<string>('');
  const [chatDraft, setChatDraft] = useState<string>('');
  const [copiedMode, setCopiedMode] = useState<'none' | 'link' | 'code'>('none');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length]);

  const handleCopyLink = () => {
    onCopyInviteLink();
    setCopiedMode('link');
    window.setTimeout(() => setCopiedMode('none'), 1800);
  };

  const handleCopyCode = () => {
    onCopyRoomCode();
    setCopiedMode('code');
    window.setTimeout(() => setCopiedMode('none'), 1800);
  };

  const handleSubmitMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatDraft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setChatDraft('');
  };

  const isConnected = Boolean(roomCode) && status === 'connected';
  const openSeats = Math.max(0, maxParticipants - participants.length);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2.5 sm:items-start sm:justify-end sm:p-4 sm:pt-16"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        onPointerDown={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] sm:w-[368px] max-h-[min(84dvh,660px)] rounded-3xl bg-white/98 border border-black/12 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center shrink-0">
          <div className="w-9 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-semibold tracking-tight text-[#141418] truncate">
                  Draw Together
                </h2>
                {isConnected && roomLocked && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-semibold">
                    <Lock className="w-2.5 h-2.5" />
                    Locked
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#646472] truncate">
                {isConnected
                  ? `Room ${roomCode} · ${participants.length}/${maxParticipants} artists`
                  : `Up to ${maxParticipants} artists on one live shared canvas`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close collaboration panel"
            className="min-h-[40px] min-w-[40px] -mr-1 rounded-xl flex items-center justify-center text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!roomCode ? (
          <div className="p-4 space-y-4 overflow-y-auto">
            {errorMsg && (
              <div className="px-3 py-2 rounded-xl bg-[#E85D3F]/10 border border-[#E85D3F]/40 text-xs text-[#9C2F18]">
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="collab-display-name"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#646472]"
              >
                Your Name & Cursor Badge
              </label>
              <input
                id="collab-display-name"
                type="text"
                maxLength={28}
                value={displayName}
                onChange={(e) => onChangeDisplayName(e.target.value)}
                placeholder="Artist name"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F6F7F9] border border-black/10 text-sm text-[#141418] focus:outline-none focus:border-[#E85D3F]"
              />
              <div className="flex items-center gap-2 pt-1">
                {ARTIST_BADGE_COLORS.map((hex) => {
                  const selected = selfColor.toUpperCase() === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onChangeSelfColor(hex)}
                      aria-label={`Choose badge color ${hex}`}
                      className={`w-6 h-6 rounded-full transition flex items-center justify-center ${
                        selected ? 'ring-2 ring-offset-2 ring-[#141418] scale-110' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: hex }}
                    >
                      {selected && <Check className="w-3 h-3 text-white stroke-[3]" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={status === 'connecting'}
              onClick={onCreateRoom}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition whitespace-nowrap disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>
                {status === 'connecting' ? 'Connecting...' : 'Create Shared Room'}
              </span>
            </button>

            <div className="relative flex items-center justify-center py-0.5">
              <span className="h-px flex-1 bg-black/10" />
              <span className="px-2.5 text-[11px] font-medium text-[#646472]">
                or join with code / link
              </span>
              <span className="h-px flex-1 bg-black/10" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseRoomCodeInput(joinInput);
                if (parsed.length >= 4) onJoinRoom(parsed);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                placeholder="Enter room code or link"
                className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[#F6F7F9] border border-black/10 text-sm text-[#141418] placeholder:text-[#8E8E9E] focus:outline-none focus:border-[#E85D3F]"
              />
              <button
                type="submit"
                disabled={parseRoomCodeInput(joinInput).length < 4 || status === 'connecting'}
                className="min-h-[44px] px-4 rounded-xl bg-[#141418] hover:bg-[#2a2a32] disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition"
              >
                Join
              </button>
            </form>

            <p className="text-[11px] leading-relaxed text-[#646472]">
              Share a live canvas with up to 4 artists, control cursor visibility, toggle view-only
              or sync pause, lock the room, and ping spots on the canvas.
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Room Info, Invite & Live Session Controls */}
            <div className="px-3.5 py-2.5 bg-[#F8F9FB] border-b border-black/10 space-y-2 shrink-0">
              {errorMsg && (
                <div className="px-2.5 py-1.5 rounded-xl bg-[#E85D3F]/10 border border-[#E85D3F]/40 text-[11px] text-[#9C2F18]">
                  {errorMsg}
                </div>
              )}

              {/* Room Code + Copy + Leave */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    title="Copy room code"
                    className="min-h-[32px] px-2.5 rounded-lg bg-white hover:bg-black/[0.04] border border-black/10 text-xs font-mono font-bold tracking-widest text-[#141418] flex items-center gap-1 transition"
                  >
                    <span>{roomCode}</span>
                    {copiedMode === 'code' ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3 text-[#646472]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="min-h-[32px] px-2 rounded-lg bg-white hover:bg-black/[0.05] border border-black/10 text-[11px] font-medium text-[#141418] flex items-center gap-1 whitespace-nowrap shrink-0 transition"
                  >
                    {copiedMode === 'link' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Invite</span>
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onLeaveRoom}
                  title="Leave shared canvas"
                  className="min-h-[32px] px-2.5 rounded-lg bg-white hover:bg-[#E85D3F]/12 border border-black/10 text-[11px] font-medium text-[#646472] hover:text-[#C84023] flex items-center gap-1 whitespace-nowrap shrink-0 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave</span>
                </button>
              </div>

              {/* Presence Seats (up to 4) + Self Color Quick Switch */}
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {participants.map((p) => {
                  const isSelf = p.clientId === selfId;
                  const isHost = hostId === p.clientId;
                  return (
                    <div
                      key={p.clientId}
                      className="px-2 py-1.5 rounded-xl bg-white border border-black/8 flex items-center gap-1.5 min-w-0"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-medium text-[#141418] truncate">
                        {p.name}
                        {isSelf ? ' (You)' : ''}
                      </span>
                      {isHost && (
                        <span className="ml-auto text-[9px] font-semibold uppercase tracking-wide text-[#646472] shrink-0">
                          Host
                        </span>
                      )}
                    </div>
                  );
                })}
                {openSeats > 0 && !roomLocked && (
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="px-2 py-1.5 rounded-xl border border-dashed border-black/20 text-[#646472] hover:text-[#141418] flex items-center gap-1.5 min-w-0 transition"
                  >
                    <UserPlus className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {openSeats === 1 ? '1 seat open' : `${openSeats} seats open`}
                    </span>
                  </button>
                )}
              </div>

              {/* Live Session Controls Grid */}
              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={onToggleShowCursors}
                  title="Show or hide partner live cursors"
                  className={`min-h-[32px] px-2 rounded-lg border text-[10.5px] font-semibold flex items-center justify-center gap-1 transition ${
                    showCursors
                      ? 'bg-white border-black/12 text-[#141418]'
                      : 'bg-black/[0.06] border-transparent text-[#646472]'
                  }`}
                >
                  {showCursors ? <Eye className="w-3 h-3 text-[#2563EB]" /> : <EyeOff className="w-3 h-3" />}
                  <span className="truncate">Cursors</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleBroadcastStrokes}
                  title="Toggle broadcasting your strokes vs View-Only sketching"
                  className={`min-h-[32px] px-2 rounded-lg border text-[10.5px] font-semibold flex items-center justify-center gap-1 transition ${
                    broadcastStrokes
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <PenTool className="w-3 h-3" />
                  <span className="truncate">{broadcastStrokes ? 'Send Live' : 'View-Only'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleReceiveStrokes}
                  title="Pause or resume incoming partner strokes"
                  className={`min-h-[32px] px-2 rounded-lg border text-[10.5px] font-semibold flex items-center justify-center gap-1 transition ${
                    receiveStrokes
                      ? 'bg-white border-black/12 text-[#141418]'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <PauseCircle className="w-3 h-3" />
                  <span className="truncate">{receiveStrokes ? 'Sync On' : 'Paused'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleRoomLock}
                  title="Lock or unlock room for new joins"
                  className={`min-h-[32px] px-2 rounded-lg border text-[10.5px] font-semibold flex items-center justify-center gap-1 transition ${
                    roomLocked
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-white border-black/12 text-[#141418]'
                  }`}
                >
                  {roomLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3 text-[#646472]" />}
                  <span className="truncate">{roomLocked ? 'Locked' : 'Open'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleMuteAlerts}
                  title="Mute or unmute join and chat alerts"
                  className={`min-h-[32px] px-2 rounded-lg border text-[10.5px] font-semibold flex items-center justify-center gap-1 transition ${
                    muteAlerts
                      ? 'bg-black/[0.06] border-transparent text-[#646472]'
                      : 'bg-white border-black/12 text-[#141418]'
                  }`}
                >
                  {muteAlerts ? <BellOff className="w-3 h-3" /> : <Bell className="w-3 h-3 text-[#E85D3F]" />}
                  <span className="truncate">{muteAlerts ? 'Muted' : 'Alerts'}</span>
                </button>

                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={onSendPing}
                  title="Send an attention ripple beacon on the canvas"
                  className="min-h-[32px] px-2 rounded-lg bg-[#E85D3F]/10 hover:bg-[#E85D3F]/20 border border-[#E85D3F]/30 text-[#B83B1F] text-[10.5px] font-semibold flex items-center justify-center gap-1 disabled:opacity-40 transition"
                >
                  <Radio className="w-3 h-3" />
                  <span className="truncate">Ping</span>
                </button>
              </div>

              {/* Artist Badge Color Strip */}
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#646472]">
                  Your Badge
                </span>
                <div className="flex items-center gap-1.5">
                  {ARTIST_BADGE_COLORS.map((hex) => {
                    const selected = selfColor.toUpperCase() === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onChangeSelfColor(hex)}
                        aria-label={`Set badge color ${hex}`}
                        className={`w-4 h-4 rounded-full transition ${
                          selected ? 'ring-2 ring-offset-1 ring-[#141418] scale-110' : 'opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Chat Header + Quick Chips */}
            <div className="px-3 py-1.5 bg-white border-b border-black/6 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {QUICK_CHAT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={!isConnected}
                    onClick={() => onSendMessage(chip)}
                    className="px-2 py-0.5 rounded-full bg-[#F3F4F6] hover:bg-[#E85D3F]/12 hover:text-[#B83B1F] text-[10.5px] font-medium text-[#4A4A57] whitespace-nowrap shrink-0 disabled:opacity-40 transition"
                  >
                    {chip}
                  </button>
                ))}
              </div>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={onClearMessages}
                  title="Clear chat history"
                  className="p-1 rounded-lg text-[#8E8E9E] hover:text-[#C84023] hover:bg-black/[0.05] shrink-0 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Real-Time Chat Messages */}
            <div className="flex-1 min-h-[160px] max-h-[290px] overflow-y-auto px-3.5 py-2.5 space-y-2.5 bg-white">
              {messages.length === 0 ? (
                <div className="h-full min-h-[130px] flex flex-col items-center justify-center text-center px-4 gap-1.5 text-[#646472]">
                  <MessageCircle className="w-5 h-5 text-[#E85D3F]" />
                  <div className="text-xs font-medium text-[#141418]">
                    Shared Chat Ready
                  </div>
                  <p className="text-[11px]">
                    Tap a quick prompt above or write a note while you paint together.
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isSelf = m.senderId === selfId;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-1.5 text-[10px] text-[#646472] mb-0.5 px-1">
                        <span className="font-semibold" style={{ color: m.senderColor }}>
                          {isSelf ? 'You' : m.senderName}
                        </span>
                        <span>· {formatMessageTime(m.createdAt)}</span>
                      </div>
                      <div
                        className={`max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed break-words ${
                          isSelf
                            ? 'text-white rounded-br-sm'
                            : 'bg-[#F3F4F6] text-[#141418] rounded-bl-sm'
                        }`}
                        style={isSelf ? { backgroundColor: selfColor } : undefined}
                      >
                        {m.text}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Send Message Bar */}
            <form
              onSubmit={handleSubmitMessage}
              className="p-2.5 border-t border-black/10 bg-[#F8F9FB] flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                maxLength={500}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Write a message..."
                className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-white border border-black/12 text-xs sm:text-sm text-[#141418] placeholder:text-[#8E8E9E] focus:outline-none focus:border-[#E85D3F]"
              />
              <button
                type="submit"
                disabled={!chatDraft.trim() || status !== 'connected'}
                aria-label="Send message"
                className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-40 text-white flex items-center justify-center transition shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
