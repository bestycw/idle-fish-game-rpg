import { useEffect, useMemo, useRef, useState } from 'react';
import type { BattleEvent, BattleState } from '@moyu/game-core';
import {
  type BattleCellFloat,
  type BattleCellFx,
  fxFromNewEvents,
} from './battleGridFx';

const FX_HOLD_MS = 480;
const VISUAL_EVENT_CODES = new Set<BattleEvent['code']>([
  'action',
  'hit',
  'crit',
  'block',
  'dodge',
  'follow_up',
  'heal',
  'shield_gain',
  'status_apply',
  'unit_down',
  'unit_revive',
]);

/**
 * 零滞后同步高亮与飘字引擎：
 * 直接从当前步 `battle.events` 的末条有效战斗事件同步派生 `fx` 与 `floats`（同帧原子更新），
 * 彻底根治 useEffect 异步 setState 导致的高亮框滞后一动、主宾语指错人与旧框残留顽疾！
 */
export function useBattleGridFx(battle: BattleState, enabled: boolean) {
  const [expiredLen, setExpiredLen] = useState(-1);
  const timerRef = useRef<number | null>(null);
  const evLen = battle.events.length;

  const latestEvent = useMemo<BattleEvent | undefined>(() => {
    if (evLen === 0) return undefined;
    for (let idx = evLen - 1; idx >= 0; idx -= 1) {
      const ev = battle.events[idx]!;
      if (VISUAL_EVENT_CODES.has(ev.code)) return ev;
    }
    return undefined;
  }, [battle.events, evLen]);

  const derived = useMemo<{
    fx: Record<string, BattleCellFx>;
    floats: BattleCellFloat[];
    latestEvent: BattleEvent | undefined;
  }>(() => {
    if (!enabled || evLen === 0 || expiredLen === evLen || !latestEvent) {
      return { fx: {}, floats: [], latestEvent };
    }
    // 单一真相：仅对 latestEvent 原子派生战盘金/红框与飘字，确保底栏「最新行动」与画面亮框 100% 同步！
    const res = fxFromNewEvents([latestEvent], battle);
    return { fx: res.fx, floats: res.floats, latestEvent };
  }, [battle, enabled, evLen, expiredLen, latestEvent]);

  useEffect(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!enabled || evLen === 0) return;
    timerRef.current = window.setTimeout(() => {
      setExpiredLen(evLen);
      timerRef.current = null;
    }, FX_HOLD_MS);
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, [enabled, evLen, battle.encounterId]);

  return derived;
}
