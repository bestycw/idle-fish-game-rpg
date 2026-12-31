import { extractBattleTelemetry, type BattleEvent, type BattleState, type UnitRuntime } from '@moyu/game-core';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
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
  'status_remove',
  'unit_down',
  'unit_revive',
  'battle_end',
]);

function cloneUnitsAtStart(
  units: UnitRuntime[],
  initialList?: { uid: string; hp: number; maxHp: number; shield: number; qi: number }[],
): UnitRuntime[] {
  const byInit = initialList ? new Map(initialList.map((row) => [row.uid, row])) : null;
  return units.map((u) => {
    const init = byInit?.get(u.uid);
    return {
      ...u,
      hp: init ? init.hp : u.maxHp,
      maxHp: init ? init.maxHp : u.maxHp,
      shield: init ? init.shield : 0,
      qi: init ? init.qi : 0,
      dead: false,
      statuses: [],
    };
  });
}

/** 根据已结束 BattleState 的事件流，在玄墨九宫战盘里逐帧重演攻防、护盾、异常、灵气与伤害飘字 */
function buildSnapshotAtCursor(source: BattleState, replayEvents: BattleEvent[], cursor: number): BattleState {
  if (cursor >= replayEvents.length) return source;
  const pUnits = cloneUnitsAtStart(source.player.units, source.initialUnitsSnapshot?.player);
  const eUnits = cloneUnitsAtStart(source.enemy.units, source.initialUnitsSnapshot?.enemy);
  const byUid = new Map<string, UnitRuntime>([...pUnits, ...eUnits].map((u) => [u.uid, u]));
  let turn = 1;

  // 将全量事件流（含静默合并的 qi_gain）同步推进到当前高光帧，确保气条精准且节拍紧凑！
  const cutoffEv = cursor > 0 ? replayEvents[cursor - 1] : undefined;
  const rawLimit = cutoffEv ? source.events.indexOf(cutoffEv) + 1 : 0;

  for (let i = 0; i < rawLimit; i += 1) {
    const ev = source.events[i]!;
    if (ev.turn > turn) turn = ev.turn;
    const actorUid = typeof ev.payload.actorUid === 'string' ? ev.payload.actorUid : '';
    const targetUid = typeof ev.payload.targetUid === 'string' ? ev.payload.targetUid : '';
    const actor = actorUid ? byUid.get(actorUid) : undefined;
    const target = targetUid ? byUid.get(targetUid) : undefined;
    const amount = Math.max(0, Number(ev.payload.amount ?? 0));

    if (ev.code === 'action' && actor) {
      const kind = ev.payload.kind;
      if (kind === 'skill') {
        actor.qi = Math.max(0, actor.qi - (actor.skill?.qiCost ?? 0));
      } else if (kind === 'attack') {
        actor.qi = Math.min(actor.maxQi, actor.qi + 25);
      }
    }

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
      } else if (ev.code === 'qi_gain') {
        target.qi = Math.max(0, Math.min(target.maxQi, target.qi + Number(ev.payload.amount ?? 0)));
      } else if (ev.code === 'status_apply') {
        const statusId = typeof ev.payload.statusId === 'string' ? ev.payload.statusId : '';
        if (statusId) {
          const duration = Math.max(1, Number(ev.payload.duration ?? 2));
          const existing = target.statuses.find((s) => s.statusId === statusId);
          if (existing) {
            existing.remaining = Math.max(existing.remaining, duration);
          } else {
            target.statuses = [
              ...target.statuses,
              { statusId, remaining: duration, value: Number(ev.payload.value ?? 0) },
            ];
          }
        }
      } else if (ev.code === 'status_remove') {
        const statusId = typeof ev.payload.statusId === 'string' ? ev.payload.statusId : '';
        if (statusId) {
          target.statuses = target.statuses.filter((s) => s.statusId !== statusId);
        }
      } else if (ev.code === 'unit_down') {
        target.hp = 0;
        target.dead = true;
      } else if (ev.code === 'unit_revive') {
        target.dead = false;
        target.hp = Math.max(1, Math.min(target.maxHp, amount || Math.floor(target.maxHp * 0.35)));
      }
    } else if (ev.code === 'qi_gain' && actor) {
      actor.qi = Math.max(0, Math.min(actor.maxQi, actor.qi + Number(ev.payload.amount ?? 0)));
    }
  }

  return {
    ...source,
    turn,
    status: cursor >= replayEvents.length ? source.status : 'ongoing',
    player: { units: pUnits },
    enemy: { units: eUnits },
    events: replayEvents.slice(0, cursor),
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

  const isHeartDemon = title.includes('心魔');
  const content = (
    <div
      className="expedition-battle-fullscreen fixed inset-0 z-[120] flex h-[100dvh] w-full flex-col overflow-hidden bg-[#070e12]"
      style={{
        backgroundImage: isHeartDemon
          ? 'radial-gradient(ellipse 90% 55% at 50% 42%, rgba(127,29,29,0.34), rgba(10,7,12,0.99) 72%)'
          : 'radial-gradient(ellipse 90% 55% at 50% 42%, rgba(26,56,64,0.34), rgba(7,14,18,0.99) 72%)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <section className="expedition-battle-stage reveal-up mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col overflow-hidden px-2.5 py-2 sm:px-5 sm:py-4">
        {/* 一、极简单行战盘顶栏（固定不滚，彻底遮盖秘境与导航） */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] pb-1.5 sm:pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <strong className="truncate font-display text-sm text-amber-100 sm:text-base">{title}</strong>
            <span className="meta-pill shrink-0 font-mono text-[10px]">
              第 {snapshot.turn} 回合
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setSpeedMs((s) => (s === 155 ? 75 : s === 75 ? 290 : 155))}
              className="btn-subtle px-2.5 py-1 font-mono text-[11px]"
            >
              {speedMs === 75 ? '3× 极速' : speedMs === 155 ? '2× 疾战' : '1× 细看'}
            </button>
            {!done ? (
              <span className="hidden sm:inline-flex">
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
              </span>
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

        {/* 二、中央玄墨九宫对峙舞台（单屏同时完整展示敌我双方，并叠加法则/秘宝/因果连携实时触发横幅） */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto py-1 sm:py-3">
          {!done && (chainName || currentEv?.code === 'crit') ? (
            <div
              key={`callout-${cursor}`}
              className="pointer-events-none absolute left-1/2 top-2 z-30 -translate-x-1/2 animate-pulse rounded-full border border-amber-400/65 bg-gradient-to-r from-[#1a1207]/95 via-[#2a1d0b]/95 to-[#1a1207]/95 px-3.5 py-1 text-center shadow-[0_0_24px_rgba(245,158,11,0.4)]"
            >
              <span className="font-display text-xs font-bold tracking-wider text-amber-200 sm:text-sm">
                {chainName
                  ? `⚡ ${chainDepth >= 2 ? `${chainDepth}段连锁 · ` : ''}${chainName}`
                  : `✦ 会心暴击 · ${String(currentEv?.payload.actor ?? '')} 轰出 ${Number(currentEv?.payload.amount ?? 0)}`}
              </span>
            </div>
          ) : null}
          <div className="w-full">
            <BattleGrid battle={snapshot} compact layout="focus" fx={fx} floats={floats} />
          </div>
        </div>

        {/* 三、底栏常驻锁定（战斗中显实时播报 + 手机单手快进/跳过；战罢固定显完整「交锋大捷」+ 继续按钮，绝不裁切！） */}
        {!done ? (
          <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-[#0a141a]/95 px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 text-xs sm:px-3 sm:py-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              {chainName ? (
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-amber-300">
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
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="hidden font-mono text-[10px] text-stone-500 sm:inline">
                {cursor}/{replayEvents.length}
              </span>
              <span className="inline-flex sm:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setCursor(replayEvents.length);
                    setPlaying(false);
                  }}
                  className="btn-jade px-3 py-1.5 text-xs"
                >
                  跳过 ››
                </button>
              </span>
            </div>
          </footer>
        ) : (
          <footer className="reveal-up shrink-0 border-t border-amber-400/25 bg-[#0b161d]/98 px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 sm:px-4 sm:py-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-0.5 sm:space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <strong className={`font-display text-base font-bold sm:text-lg ${won ? 'text-amber-200' : 'text-stone-300'}`}>
                    {won ? '交锋大捷' : '暂避锋芒'}
                  </strong>
                  <span className="font-mono text-[11px] text-stone-400">
                    {telemetry.turns}回合 · 总伤 {telemetry.totalDamage.toLocaleString()}
                    {telemetry.ruleDamageSharePct > 0 ? ` · 因果 ${telemetry.ruleDamageSharePct}%` : ''}
                  </span>
                </div>
                {lootSummary ? (
                  <p className="line-clamp-2 text-[11px] leading-snug text-amber-100/90 sm:text-xs">
                    {lootSummary}
                  </p>
                ) : null}
                {telemetry.ruleTriggers.length > 0 ? (
                  <div className="hidden flex-wrap gap-1 pt-0.5 sm:flex">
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
                className="btn-seal w-full shrink-0 px-5 py-2 text-xs sm:w-auto sm:py-2.5 sm:text-sm"
              >
                {continueLabel ?? (won ? '收下战利品 · 继续前行 →' : '继续 →')}
              </button>
            </div>
          </footer>
        )}
      </section>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
