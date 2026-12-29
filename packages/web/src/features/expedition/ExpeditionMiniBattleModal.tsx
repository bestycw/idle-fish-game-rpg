import type { BattleEvent, BattleState, UnitRuntime } from '@moyu/game-core';
import { useEffect, useMemo, useState } from 'react';
import { BattleGrid } from '@/features/battle/BattleGrid';
import { formatEventLine } from '@/features/shared/battleLog';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { playSfx } from '@/lib/sfx';

const INTERESTING_CODES = new Set<BattleEvent['code']>([
  'action',
  'hit',
  'crit',
  'follow_up',
  'heal',
  'shield_gain',
  'status_apply',
  'unit_down',
  'battle_end',
]);

function cloneUnitsAtStart(units: UnitRuntime[]): UnitRuntime[] {
  return units.map((u) => ({
    ...u,
    hp: u.maxHp,
    shield: 0,
    dead: false,
    statuses: [],
  }));
}

/** 根据已结束 BattleState 的事件流，在轻量弹窗里逐帧重演九宫格攻防与连携跳字 */
function buildSnapshotAtCursor(source: BattleState, events: BattleEvent[], cursor: number): BattleState {
  if (cursor >= events.length) return source;
  const pUnits = cloneUnitsAtStart(source.player.units);
  const eUnits = cloneUnitsAtStart(source.enemy.units);
  const byUid = new Map<string, UnitRuntime>([...pUnits, ...eUnits].map((u) => [u.uid, u]));
  let turn = 1;

  for (let i = 0; i < cursor; i += 1) {
    const ev = events[i]!;
    if (ev.turn > turn) turn = ev.turn;
    const targetUid = typeof ev.payload.targetUid === 'string' ? ev.payload.targetUid : '';
    const target = targetUid ? byUid.get(targetUid) : undefined;
    const amount = Math.max(0, Number(ev.payload.amount ?? 0));

    if (target) {
      if (ev.code === 'hit' || ev.code === 'crit' || ev.code === 'follow_up') {
        const absorbed = Math.max(0, Number(ev.payload.absorbed ?? 0));
        if (absorbed > 0) target.shield = Math.max(0, target.shield - absorbed);
        target.hp = Math.max(0, target.hp - amount);
        if (target.hp <= 0) target.dead = true;
      } else if (ev.code === 'heal') {
        target.hp = Math.min(target.maxHp, target.hp + amount);
      } else if (ev.code === 'shield_gain') {
        target.shield += amount;
      } else if (ev.code === 'unit_down') {
        target.hp = 0;
        target.dead = true;
      }
    }
  }

  return {
    ...source,
    turn,
    status: cursor >= events.length ? source.status : 'ongoing',
    player: { units: pUnits },
    enemy: { units: eUnits },
    events: events.slice(0, cursor),
  };
}

export function ExpeditionMiniBattleModal({
  battle,
  title,
  onClose,
}: {
  battle: BattleState;
  title: string;
  onClose: () => void;
}) {
  const replayEvents = useMemo(
    () => battle.events.filter((e) => INTERESTING_CODES.has(e.code)),
    [battle.events],
  );
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedMs, setSpeedMs] = useState<number>(220);

  useDialogKeyboard(true, onClose);

  useEffect(() => {
    setCursor(0);
    setPlaying(true);
  }, [battle]);

  useEffect(() => {
    if (!playing || cursor >= replayEvents.length) return;
    const timer = window.setTimeout(() => {
      const ev = replayEvents[cursor];
      if (ev) {
        if (Number(ev.payload.chainDepth ?? 0) >= 2 || ev.payload.resonanceName) playSfx('chain');
        else if (ev.code === 'crit') playSfx('crit');
        else if (ev.code === 'battle_end' && ev.payload.result === 'won') playSfx('win');
      }
      setCursor((c) => Math.min(replayEvents.length, c + 1));
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [playing, cursor, replayEvents, speedMs]);

  const snapshot = useMemo(
    () => buildSnapshotAtCursor(battle, replayEvents, cursor),
    [battle, replayEvents, cursor],
  );
  const currentEv = cursor > 0 ? replayEvents[cursor - 1] : undefined;
  const done = cursor >= replayEvents.length;
  const chainName =
    typeof currentEv?.payload.resonanceName === 'string' ? currentEv.payload.resonanceName : undefined;
  const chainDepth = Number(currentEv?.payload.chainDepth ?? 0);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="gilded-altar flex max-h-[90vh] w-full max-w-3xl flex-col gap-3 overflow-y-auto rounded-2xl p-4 sm:p-5"
      >
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div>
            <strong className="font-display text-base text-amber-100">⚔ 实况战盘 · {title}</strong>
            <span className="ml-2 font-mono text-xs text-muted-foreground">
              第 {snapshot.turn} 回合 · 进度 {cursor}/{replayEvents.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setSpeedMs((s) => (s === 220 ? 110 : s === 110 ? 420 : 220))}
              className="rounded border border-white/15 bg-black/35 px-2.5 py-1 font-mono text-amber-200 hover:border-amber-400/55"
            >
              {speedMs === 110 ? '3× 极速' : speedMs === 220 ? '2× 快播' : '1× 细看'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (done) {
                  setCursor(0);
                  setPlaying(true);
                } else {
                  setPlaying((p) => !p);
                }
              }}
              className="rounded border border-white/15 bg-black/35 px-2.5 py-1 text-stone-200 hover:border-amber-400/55"
            >
              {done ? '重播' : playing ? '暂停' : '继续'}
            </button>
            {!done ? (
              <button
                type="button"
                onClick={() => {
                  setCursor(replayEvents.length);
                  setPlaying(false);
                }}
                className="rounded border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-amber-200"
              >
                跳过
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-white/15 bg-black/35 px-2.5 py-1 text-stone-300 hover:text-white"
            >
              关闭 ×
            </button>
          </div>
        </header>

        {/* 真实双侧 3×3 九宫格战盘 */}
        <BattleGrid battle={snapshot} compact layout="focus" />

        {/* 实时连携高光字幕条 */}
        <div className="rounded-xl border border-amber-400/30 bg-black/35 px-3.5 py-2.5 text-xs">
          {chainName ? (
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-300">
              <span>⚡ {chainDepth > 1 ? `${chainDepth}段连锁` : '因果触发'}</span>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px]">{chainName}</span>
            </div>
          ) : null}
          <p className="text-stone-100">
            {currentEv
              ? typeof currentEv.payload.artReport === 'string' && currentEv.payload.artReport
                ? currentEv.payload.artReport
                : formatEventLine(currentEv)
              : '双方就位，即将开打…'}
          </p>
        </div>
      </section>
    </div>
  );
}
