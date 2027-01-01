import {
  obtainLinesFromPlayerDelta,
  obtainLinesFromSettlement,
  resolveWorldPreset,
  type BattleSettlement,
  type PlayerState,
} from '@moyu/game-core';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  OBTAIN_FLOAT_LINE_MS,
  OBTAIN_FLOAT_STAGGER_MS,
} from '@/components/game/ObtainOverlay';

export interface ToastNoticeItem {
  id: number;
  text: string;
}

export function useToastNotifications(playerRef: React.RefObject<PlayerState>) {
  const [notices, setNotices] = useState<ToastNoticeItem[]>([]);
  const [obtainLines, setObtainLines] = useState<string[] | null>(null);
  const noticeSeqRef = useRef(1);
  const noticeTimersRef = useRef<Map<number, number>>(new Map());
  const obtainTimerRef = useRef<number | null>(null);

  const dismissNotice = useCallback((id?: number) => {
    if (id == null) {
      for (const t of noticeTimersRef.current.values()) window.clearTimeout(t);
      noticeTimersRef.current.clear();
      setNotices([]);
      return;
    }
    const t = noticeTimersRef.current.get(id);
    if (t != null) {
      window.clearTimeout(t);
      noticeTimersRef.current.delete(id);
    }
    setNotices((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushNotice = useCallback((msg: string) => {
    const text = msg.trim();
    if (!text) return;
    const id = noticeSeqRef.current++;
    setNotices((prev) => {
      // 去重同文案并保留最多 2 条独立队列（杜绝同帧双通知 14ms 秒顶掉操作回执！）
      const deduped = prev.filter((item) => item.text !== text);
      const kept = deduped.slice(-1);
      for (const dropped of prev) {
        if (!kept.some((k) => k.id === dropped.id)) {
          const oldTimer = noticeTimersRef.current.get(dropped.id);
          if (oldTimer != null) {
            window.clearTimeout(oldTimer);
            noticeTimersRef.current.delete(dropped.id);
          }
        }
      }
      return [...kept, { id, text }];
    });
    const timer = window.setTimeout(() => {
      noticeTimersRef.current.delete(id);
      setNotices((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
    noticeTimersRef.current.set(id, timer);
  }, []);

  const dismissObtain = useCallback(() => {
    if (obtainTimerRef.current != null) {
      window.clearTimeout(obtainTimerRef.current);
      obtainTimerRef.current = null;
    }
    setObtainLines(null);
  }, []);

  const showObtainLines = useCallback(
    (lines: string[]) => {
      if (!lines.length) return;
      dismissObtain();
      setObtainLines(lines);
      const total =
        OBTAIN_FLOAT_LINE_MS + Math.max(0, lines.length - 1) * OBTAIN_FLOAT_STAGGER_MS;
      obtainTimerRef.current = window.setTimeout(() => {
        obtainTimerRef.current = null;
        setObtainLines(null);
      }, total);
    },
    [dismissObtain],
  );

  const pushObtain = useCallback(
    (before: PlayerState, after: PlayerState) => {
      const preset = resolveWorldPreset(after);
      showObtainLines(obtainLinesFromPlayerDelta(before, after, preset));
    },
    [showObtainLines],
  );

  const pushObtainSettlement = useCallback(
    (settlement: BattleSettlement) => {
      const preset = resolveWorldPreset(playerRef.current);
      showObtainLines(obtainLinesFromSettlement(settlement, preset));
    },
    [playerRef, showObtainLines],
  );

  useEffect(() => {
    const timers = noticeTimersRef.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
      if (obtainTimerRef.current != null) window.clearTimeout(obtainTimerRef.current);
    };
  }, []);

  const notice = notices.length > 0 ? notices[notices.length - 1]!.text : null;

  return {
    notice,
    notices,
    obtainLines,
    dismissNotice,
    dismissObtain,
    pushNotice,
    pushObtain,
    pushObtainSettlement,
  };
}
