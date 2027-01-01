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

  const derived = useMemo<{ fx: Record<string, BattleCellFx>; floats: BattleCellFloat[] }>(() => {
    if (!enabled || evLen === 0 || expiredLen === evLen) {
      return { fx: {}, floats: [] };
    }
    // 仅抽取与末条可见战斗事件同批的最后 1 个原子事件，保证底栏战报与战盘金/红框严格 1:1 对齐！
    let idx = evLen - 1;
    while (idx >= 0 && !VISUAL_EVENT_CODES.has(battle.events[idx]!.code)) {
      idx -= 1;
    }
    if (idx < 0) return { fx: {}, floats: [] };
    const latestEv = battle.events[idx]!;
    const slice = [latestEv];
    const res = fxFromNewEvents(slice, battle);
    return { fx: res.fx, floats: res.floats };
  }, [battle, enabled, evLen, expiredLen]);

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
