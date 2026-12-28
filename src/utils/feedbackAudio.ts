export type StudioAudioCue =
  | 'undo'
  | 'redo'
  | 'eyedropper'
  | 'layer'
  | 'snap'
  | 'action'
  | 'toggle';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  delaySec: number,
  gainPeak: number,
  type: OscillatorType = 'sine'
): void {
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Already disconnected
    }
  };
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Plays subtle, pleasant Procreate-style studio feedback sounds via Web Audio API.
 * Zero external asset dependencies; works fully offline.
 */
export function playStudioCue(cue: StudioAudioCue): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  switch (cue) {
    case 'undo':
      playTone(ctx, 540, 490, 0.075, 0, 0.08, 'triangle');
      playTone(ctx, 410, 370, 0.09, 0.055, 0.07, 'sine');
      break;
    case 'redo':
      playTone(ctx, 410, 440, 0.075, 0, 0.075, 'triangle');
      playTone(ctx, 560, 620, 0.095, 0.055, 0.075, 'sine');
      break;
    case 'eyedropper':
      playTone(ctx, 520, 880, 0.09, 0, 0.085, 'sine');
      break;
    case 'snap':
      playTone(ctx, 660, 660, 0.06, 0, 0.075, 'sine');
      playTone(ctx, 990, 990, 0.1, 0.045, 0.065, 'sine');
      break;
    case 'layer':
      playTone(ctx, 340, 460, 0.085, 0, 0.08, 'triangle');
      break;
    case 'action':
      playTone(ctx, 587, 784, 0.11, 0, 0.075, 'sine');
      break;
    case 'toggle':
    default:
      playTone(ctx, 480, 540, 0.05, 0, 0.06, 'sine');
      break;
  }
}

// Keep strong reference to the active utterance so Chromium/Android GC never drops it mid-speech
let activeUtterance: SpeechSynthesisUtterance | null = null;
let cachedVoices: SpeechSynthesisVoice[] = [];
let pendingSpeakTimer: number | null = null;
let lastExplicitSpeakAt = 0;
let lastSpokenText = '';
let lastSpokenAt = 0;

function refreshVoices(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const list = window.speechSynthesis.getVoices();
    if (list && list.length > 0) {
      cachedVoices = list;
    }
  } catch {
    // Ignore voice enumeration errors
  }
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  } catch {
    // Fallback for older browsers
  }
}

function pickPreferredVoice(): SpeechSynthesisVoice | null {
  if (cachedVoices.length === 0) refreshVoices();
  if (cachedVoices.length === 0) return null;
  const langPrefix = (typeof navigator !== 'undefined' ? navigator.language : 'en')
    .slice(0, 2)
    .toLowerCase();
  return (
    cachedVoices.find((v) => v.default && v.lang.toLowerCase().startsWith(langPrefix)) ||
    cachedVoices.find((v) => v.lang.toLowerCase().startsWith(langPrefix) && v.localService) ||
    cachedVoices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
    cachedVoices.find((v) => v.default) ||
    cachedVoices[0] ||
    null
  );
}

function dispatchUtteranceNow(clean: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const synth = window.speechSynthesis;

  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.rate = 1.05;
  utterance.pitch = 1.0;
  utterance.volume = 1.0;
  const voice = pickPreferredVoice();
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  }

  activeUtterance = utterance;
  utterance.onend = () => {
    if (activeUtterance === utterance) activeUtterance = null;
  };
  utterance.onerror = () => {
    if (activeUtterance === utterance) activeUtterance = null;
  };

  try {
    if (synth.paused) {
      synth.resume();
    }
    synth.speak(utterance);
  } catch {
    activeUtterance = null;
  }
}

/**
 * Speaks concise accessibility announcements via Web Speech API (VoiceOver-style spoken feedback).
 * Handles Chromium/Android cancel-then-speak drops, utterance GC, and paused synth states reliably.
 */
export function speakAccessibilityText(text: string, priority = false): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return;

  const now = performance.now();
  if (!priority && clean === lastSpokenText && now - lastSpokenAt < 350) return;

  lastSpokenText = clean;
  lastSpokenAt = now;
  lastExplicitSpeakAt = now;

  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }

  const synth = window.speechSynthesis;
  try {
    if (synth.speaking || synth.pending) {
      synth.cancel();
      // Short yield after cancel() prevents Chromium & Android WebView from silently dropping the next utterance
      pendingSpeakTimer = window.setTimeout(() => {
        pendingSpeakTimer = null;
        dispatchUtteranceNow(clean);
      }, 45);
    } else {
      dispatchUtteranceNow(clean);
    }
  } catch {
    // Gracefully ignore speech synthesis errors in restricted environments
  }
}

/**
 * Returns the timestamp (performance.now()) of the last explicit spoken announcement
 * so global UI click narration never double-speaks over rich domain announcements.
 */
export function getLastExplicitSpeakTimestamp(): number {
  return lastExplicitSpeakAt;
}

/**
 * Stops any ongoing or queued speech (used when turning Spoken Voice Feedback off).
 */
export function stopAccessibilitySpeech(): void {
  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  activeUtterance = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}
