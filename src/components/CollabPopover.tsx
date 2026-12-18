import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Copy,
  Link2,
  LogOut,
  MessageCircle,
  Send,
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

interface CollabPopoverProps {
  open: boolean;
  onClose: () => void;
  status: 'disconnected' | 'connecting' | 'connected';
  roomCode: string | null;
  selfId: string;
  displayName: string;
  onChangeDisplayName: (name: string) => void;
  participants: CollabParticipantInfo[];
  messages: CollabChatMessage[];
  errorMsg: string | null;
  onCreateRoom: () => void;
  onJoinRoom: (codeOrUrl: string) => void;
  onLeaveRoom: () => void;
  onSendMessage: (text: string) => void;
  onCopyInviteLink: () => void;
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
  displayName,
  onChangeDisplayName,
  participants,
  messages,
  errorMsg,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSendMessage,
  onCopyInviteLink,
}) => {
  const [joinInput, setJoinInput] = useState<string>('');
  const [chatDraft, setChatDraft] = useState<string>('');
  const [copiedJustNow, setCopiedJustNow] = useState<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length]);

  const handleCopy = () => {
    onCopyInviteLink();
    setCopiedJustNow(true);
    window.setTimeout(() => setCopiedJustNow(false), 1800);
  };

  const handleSubmitMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatDraft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setChatDraft('');
  };

  const isConnected = Boolean(roomCode) && status === 'connected';
  const partner = participants.find((p) => p.clientId !== selfId) ?? null;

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
        className="w-full max-w-[360px] sm:w-[344px] max-h-[min(78dvh,580px)] rounded-3xl bg-white/98 backdrop-blur-2xl border border-black/12 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center shrink-0">
          <div className="w-9 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-[#141418] truncate">
                2-Person Shared Canvas
              </h2>
              <p className="text-[11px] text-[#646472] truncate">
                {isConnected
                  ? `Room ${roomCode} · ${participants.length}/2 artists`
                  : 'Draw live together and send messages'}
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
                Your Name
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
            </div>

            <button
              type="button"
              disabled={status === 'connecting'}
              onClick={onCreateRoom}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition whitespace-nowrap disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>
                {status === 'connecting' ? 'Connecting...' : 'Create 2-Person Room'}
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
              Your current canvas joins the room so both of you paint on one shared canvas and
              chat side-by-side.
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Room Info & Invite Controls */}
            <div className="px-4 py-2.5 bg-[#F8F9FB] border-b border-black/10 space-y-2 shrink-0">
              {errorMsg && (
                <div className="px-2.5 py-1.5 rounded-xl bg-[#E85D3F]/10 border border-[#E85D3F]/40 text-[11px] text-[#9C2F18]">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-mono font-bold tracking-widest text-[#141418] bg-white px-2.5 py-1 rounded-lg border border-black/10">
                    {roomCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="min-h-[34px] px-2.5 rounded-lg bg-white hover:bg-black/[0.05] border border-black/10 text-[11.5px] font-medium text-[#141418] flex items-center gap-1 whitespace-nowrap shrink-0 transition"
                  >
                    {copiedJustNow ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Copy Invite</span>
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onLeaveRoom}
                  title="Leave shared canvas"
                  className="min-h-[34px] px-2.5 rounded-lg bg-white hover:bg-[#E85D3F]/12 border border-black/10 text-[11.5px] font-medium text-[#646472] hover:text-[#C84023] flex items-center gap-1 whitespace-nowrap shrink-0 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave</span>
                </button>
              </div>

              {/* 2-Seat Presence Row */}
              <div className="grid grid-cols-2 gap-1.5 text-[11.5px]">
                {participants.map((p) => (
                  <div
                    key={p.clientId}
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-black/8 flex items-center gap-1.5 min-w-0"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="font-medium text-[#141418] truncate">
                      {p.name}
                      {p.clientId === selfId ? ' (You)' : ''}
                    </span>
                  </div>
                ))}
                {!partner && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-2.5 py-1.5 rounded-xl border border-dashed border-black/20 text-[#646472] hover:text-[#141418] flex items-center gap-1.5 min-w-0 transition"
                  >
                    <Copy className="w-3 h-3 shrink-0" />
                    <span className="truncate">Waiting for partner</span>
                  </button>
                )}
              </div>
            </div>

            {/* Real-Time Chat Messages */}
            <div className="flex-1 min-h-[210px] max-h-[360px] overflow-y-auto px-3.5 py-3 space-y-2.5 bg-white">
              {messages.length === 0 ? (
                <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center px-4 gap-1.5 text-[#646472]">
                  <MessageCircle className="w-5 h-5 text-[#E85D3F]" />
                  <div className="text-xs font-medium text-[#141418]">
                    Shared Chat Ready
                  </div>
                  <p className="text-[11px]">
                    Send a message to coordinate brushes, colors, or poses while you draw together.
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
                            ? 'bg-[#E85D3F] text-white rounded-br-sm'
                            : 'bg-[#F3F4F6] text-[#141418] rounded-bl-sm'
                        }`}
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
                className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-white border border-black/12 text-xs sm:text-sm text-[#141418] placeholder:text-[#8E8E9E] focus:outline-none focus:border-[#E85D3F]"
              />
              <button
                type="submit"
                disabled={!chatDraft.trim() || status !== 'connected'}
                aria-label="Send message"
                className="min-h-[42px] min-w-[42px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-40 text-white flex items-center justify-center transition shrink-0"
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
