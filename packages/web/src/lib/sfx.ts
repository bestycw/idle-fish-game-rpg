/**
 * 零外部资源依赖的轻量程序化 Web Audio 音效池（默认温和音量，支持静音开关持久化）。
 */
const SFX_STORAGE_KEY = 'moyu_sfx_enabled_v1';

export type SfxKind = 'click' | 'hit' | 'crit' | 'chain' | 'win' | 'coin' | 'unlock';

let ctxRef: AudioContext | null = null;
let sfxSuppressed = false;

export function setSfxSuppressed(suppressed: boolean): void {
  sfxSuppressed = suppressed;
  if (suppressed && ctxRef && ctxRef.state === 'running') {
    void ctxRef.suspend().catch(() => undefined);
  }
}

export function isSfxSuppressed(): boolean {
  return sfxSuppressed;
}

export function isSfxEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SFX_STORAGE_KEY);
    return raw == null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setSfxEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SFX_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctxRef) ctxRef = new Ctor();
  if (ctxRef.state === 'suspended') {
    void ctxRef.resume().catch(() => undefined);
  }
  return ctxRef;
}

function tone(
  ctx: AudioContext,
  freq: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  delay = 0,
  endFreq?: number,
): void {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq != null) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSfx(kind: SfxKind): void {
  if (sfxSuppressed || !isSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  switch (kind) {
    case 'click':
      tone(ctx, 520, 0.05, 'triangle', 0.04, 0, 380);
      break;
    case 'hit':
      tone(ctx, 180, 0.08, 'sawtooth', 0.05, 0, 75);
      break;
    case 'crit':
      tone(ctx, 320, 0.1, 'sawtooth', 0.07, 0, 120);
      tone(ctx, 640, 0.12, 'triangle', 0.05, 0.03, 880);
      break;
    case 'chain':
      tone(ctx, 523.25, 0.11, 'sine', 0.06, 0);
      tone(ctx, 659.25, 0.12, 'sine', 0.06, 0.06);
      tone(ctx, 783.99, 0.16, 'triangle', 0.07, 0.12);
      break;
    case 'coin':
      tone(ctx, 880, 0.08, 'sine', 0.05, 0);
      tone(ctx, 1174.66, 0.12, 'sine', 0.05, 0.05);
      break;
    case 'unlock':
      tone(ctx, 440, 0.12, 'triangle', 0.06, 0);
      tone(ctx, 554.37, 0.12, 'triangle', 0.06, 0.08);
      tone(ctx, 659.25, 0.14, 'triangle', 0.06, 0.16);
      tone(ctx, 880, 0.24, 'sine', 0.07, 0.24);
      break;
    case 'win':
      tone(ctx, 392, 0.12, 'triangle', 0.06, 0);
      tone(ctx, 523.25, 0.14, 'triangle', 0.06, 0.1);
      tone(ctx, 659.25, 0.18, 'sine', 0.07, 0.2);
      break;
  }
}
