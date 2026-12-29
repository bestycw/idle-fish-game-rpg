/**
 * 极薄平台适配层（当前默认 Web PWA 公测；未来可平滑接入 Steam Electron / 微信小游戏）。
 */
export type PlatformKind = 'web_pwa' | 'steam_desktop' | 'wechat_minigame';

export interface TelemetryEntry {
  event: string;
  ts: number;
  meta?: Record<string, string | number | boolean>;
}

export interface PlatformAdapter {
  kind: PlatformKind;
  trackEvent: (event: string, meta?: Record<string, string | number | boolean>) => void;
  recentTelemetry: () => TelemetryEntry[];
  copyText: (text: string) => Promise<boolean>;
}

const TELEMETRY_KEY = 'moyu_telemetry_ring_v1';
const MAX_RING = 80;

function readRing(): TelemetryEntry[] {
  try {
    const raw = localStorage.getItem(TELEMETRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const webPlatformAdapter: PlatformAdapter = {
  kind: 'web_pwa',
  trackEvent(event, meta) {
    try {
      const ring = readRing();
      ring.push({ event, ts: Date.now(), meta });
      if (ring.length > MAX_RING) ring.splice(0, ring.length - MAX_RING);
      localStorage.setItem(TELEMETRY_KEY, JSON.stringify(ring));
    } catch {
      // telemetry must never break gameplay
    }
  },
  recentTelemetry: readRing,
  async copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  },
};
