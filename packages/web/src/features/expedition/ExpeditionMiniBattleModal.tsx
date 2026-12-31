import { extractBattleTelemetry, type BattleEvent, type BattleState, type UnitRuntime } from '@moyu/game-core';
import { useEffect, useMemo, useState } from 'react';
import { BattleGrid } from '@/features/battle/BattleGrid';
import { useBattleGridFx } from '@/features/battle/useBattleGridFx';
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

/** 根据已结束 BattleState 的事件流，在玄墨九宫战盘里逐帧重演攻防、受击震动与伤害飘字 */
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
  lootSummary,
  continueLabel,
  onClose,
}: {
  battle: BattleState;
  title: string;
  lootSummary?: string;
  continueLabel?: string;
  onClose: () => void;
}) {
  const replayEvents = useMemo(
    () => battle.events.filter((e) => INTERESTING_CODES.has(e.code)),
    [battle.events],
  );
  const telemetry = useMemo(() => extractBattleTelemetry(battle), [battle]);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speedMs, setSpeedMs] = useState<number>(155);

  useDialogKeyboard(true, onClose);

  useEffect(() => {
    setCursor(0);
    setPlaying(true);
  }, [battle]);

  const done = cursor >= replayEvents.length;

  useEffect(() => {
    if (!playing || done) return;
    const timer = window.setTimeout(() => {
      const ev = replayEvents[cursor];
      if (ev) {
        if (Number(ev.payload.chainDepth ?? 0) >= 2 || ev.payload.resonanceName) playSfx('chain');
        else if (ev.code === 'crit') playSfx('crit');
        else if (ev.code === 'hit') playSfx('hit');
        else if (ev.code === 'battle_end' && ev.payload.result === 'won') playSfx('win');
      }
      setCursor((c) => Math.min(replayEvents.length, c + 1));
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [playing, done, cursor, replayEvents, speedMs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (done) onClose();
        else {
          setCursor(replayEvents.length);
          setPlaying(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done, onClose, replayEvents.length]);

  const snapshot = useMemo(
    () => buildSnapshotAtCursor(battle, replayEvents, cursor),
    [battle, replayEvents, cursor],
  );
  const { fx, floats } = useBattleGridFx(snapshot, playing && !done);
  const currentEv = cursor > 0 ? replayEvents[cursor - 1] : undefined;
  const chainName =
    typeof currentEv?.payload.resonanceName === 'string' ? currentEv.payload.resonanceName : undefined;
  const chainDepth = Number(currentEv?.payload.chainDepth ?? 0);
  const won = battle.status === 'won';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/84 p-2 backdrop-blur-md sm:p-4"
      role="presentation"
      onClick={done ? onClose : undefined}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="expedition-battle-stage reveal-up flex max-h-[92vh] w-full max-w-3xl flex-col gap-3 overflow-y-auto rounded-xl bg-[#0b1217]/96 p-3.5 shadow-[0_32px_96px_rgba(0,0,0,0.88)] sm:p-5"
      >
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-display text-base text-stone-100">{title}</strong>
              <span className="meta-pill font-mono">
                第 {snapshot.turn} 回合
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setSpeedMs((s) => (s === 155 ? 75 : s === 75 ? 290 : 155))}
              className="btn-subtle px-2.5 py-1 font-mono text-[11px]"
            >
              {speedMs === 75 ? '3× 极速' : speedMs === 155 ? '2× 疾战' : '1× 细看'}
            </button>
            {!done ? (
              <button
                type="button"
                onClick={() => {
                  setCursor(replayEvents.length);
                  setPlaying(false);
                }}
                className="btn-jade px-2.5 py-1 text-[11px]"
              >
                跳过 ››
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCursor(0);
                  setPlaying(true);
                }}
                className="btn-subtle px-2.5 py-1 text-[11px]"
              >
                重播
              </button>
            )}
          </div>
        </header>

        {/* 玄墨暗金 3×3 九宫格实景交锋（带真实受击闪光与伤害飘字） */}
        <BattleGrid battle={snapshot} compact layout="focus" fx={fx} floats={floats} />

        {/* 交锋进行中：无框单行实时招式播报 */}
        {!done ? (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3.5 py-2.5 text-xs">
            <div className="min-w-0 space-y-0.5">
              {chainName ? (
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                  <span>{chainDepth > 1 ? `${chainDepth}段连锁` : '因果触发'}</span>
                  <span className="meta-pill meta-pill--gold">{chainName}</span>
                </div>
              ) : null}
              <p className="truncate text-stone-200">
                {currentEv
                  ? typeof currentEv.payload.artReport === 'string' && currentEv.payload.artReport
                    ? currentEv.payload.artReport
                    : formatEventLine(currentEv)
                  : '双方入阵，交锋一触即发…'}
              </p>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-stone-500">
              {cursor}/{replayEvents.length}
            </span>
          </div>
        ) : (
          /* 战局落幕：去边框极简战果区 + 唯一朱砂继续按钮（Space/Enter 直通） */
          <footer className="reveal-up flex flex-col gap-3 border-t border-white/[0.07] pt-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong className={`font-display text-lg font-bold ${won ? 'text-amber-200' : 'text-stone-300'}`}>
                  {won ? '交锋大捷' : '暂避锋芒'}
                </strong>
                <span className="font-mono text-xs text-stone-400">
                  {telemetry.turns}回合 · 总伤 {telemetry.totalDamage.toLocaleString()}
                  {telemetry.ruleDamageSharePct > 0 ? ` · 因果 ${telemetry.ruleDamageSharePct}%` : ''}
                </span>
              </div>
              {lootSummary ? (
                <p className="text-xs text-amber-100/90">{lootSummary}</p>
              ) : null}
              {telemetry.ruleTriggers.length > 0 ? (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {telemetry.ruleTriggers.slice(0, 4).map((t) => (
                    <span key={t.name} className="meta-pill">
                      {t.name} ×{t.count}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="btn-seal shrink-0 px-5 py-2.5 text-sm"
            >
              {continueLabel ?? (won ? '收下战利品 · 继续前行 →' : '继续 →')}
            </button>
          </footer>
        )}
      </section>
    </div>
  );
}
