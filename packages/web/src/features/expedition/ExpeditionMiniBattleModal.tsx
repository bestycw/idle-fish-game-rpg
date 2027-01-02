import { extractBattleTelemetry, formatStat, type BattleEvent, type BattleState, type UnitRuntime } from '@moyu/game-core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { InkPortrait } from '@/components/game/InkArt';
import { BattleGrid } from '@/features/battle/BattleGrid';
import { useBattleGridFx } from '@/features/battle/useBattleGridFx';
import { BattleLog, formatEventLine } from '@/features/shared/battleLog';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { playSfx } from '@/lib/sfx';

const INTERESTING_CODES = new Set<BattleEvent['code']>([
  'action',
  'hit',
  'crit',
  'block',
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
  const allUnits = [...pUnits, ...eUnits];
  const byUid = new Map<string, UnitRuntime>(allUnits.map((u) => [u.uid, u]));
  const byName = new Map<string, UnitRuntime>();
  for (const u of allUnits) {
    if (!byName.has(u.name)) byName.set(u.name, u);
  }
  const resolveUnit = (uid: unknown, name: unknown): UnitRuntime | undefined => {
    if (typeof uid === 'string' && uid && byUid.has(uid)) return byUid.get(uid);
    if (typeof name === 'string' && name) {
      // 同名小怪（如双「幽廊游妖」）按存活优先匹配，彻底杜绝已倒下 0 血怪被误判仍在出手！
      const aliveSame = allUnits.find((u) => u.name === name && !u.dead && u.hp > 0);
      if (aliveSame) return aliveSame;
      if (byName.has(name)) return byName.get(name);
    }
    return undefined;
  };
  let turn = 1;

  // 将全量事件流（含 turn_start / qi_gain / 技能耗气）同步推进到当前高光帧，确保全员气条实时呼吸跳动！
  const cutoffEv = cursor > 0 ? replayEvents[cursor - 1] : undefined;
  const rawLimit = cutoffEv ? source.events.indexOf(cutoffEv) + 1 : 0;

  for (let i = 0; i < rawLimit; i += 1) {
    const ev = source.events[i]!;
    if (ev.turn > turn) turn = ev.turn;
    const actor = resolveUnit(ev.payload.actorUid, ev.payload.actor);
    const target = resolveUnit(ev.payload.targetUid, ev.payload.target);
    const amount = Math.max(0, Number(ev.payload.amount ?? 0));

    if ((ev.code === 'turn_start' || ev.code === 'qi_gain') && (actor || target)) {
      const u = ev.code === 'turn_start' ? (actor ?? target)! : (target ?? actor)!;
      if (ev.payload.qi != null && Number.isFinite(Number(ev.payload.qi))) {
        u.qi = Math.max(0, Math.min(u.maxQi, Math.round(Number(ev.payload.qi) * 100) / 100));
      } else {
        const delta = Number(ev.payload.qiGain ?? ev.payload.amount ?? 0);
        if (Number.isFinite(delta)) {
          u.qi = Math.max(0, Math.min(u.maxQi, Math.round((u.qi + delta) * 100) / 100));
        }
      }
      continue;
    }

    if (ev.code === 'action' && actor) {
      const kind = ev.payload.kind;
      const actionStr = String(ev.payload.action ?? '');
      const isSkill =
        kind === 'skill' ||
        (actor.skill?.name && actionStr.includes(actor.skill.name)) ||
        actionStr.includes('技能');
      if (isSkill) {
        actor.qi = Math.max(0, actor.qi - (actor.skill?.qiCost ?? 0));
      }
    }

    if (target) {
      if (ev.code === 'hit' || ev.code === 'crit' || ev.code === 'block' || ev.code === 'follow_up') {
        const hasAuthoritativeHp = typeof ev.payload.hpAfter === 'number' && Number.isFinite(ev.payload.hpAfter);
        const hasAuthoritativeShield =
          typeof ev.payload.shieldAfter === 'number' && Number.isFinite(ev.payload.shieldAfter);
        if (hasAuthoritativeHp || hasAuthoritativeShield) {
          if (hasAuthoritativeShield) target.shield = Math.max(0, Number(ev.payload.shieldAfter));
          if (hasAuthoritativeHp) target.hp = Math.max(0, Math.min(target.maxHp, Number(ev.payload.hpAfter)));
        } else if (ev.payload.bypassShield === true || ev.payload.source === 'medic_poison') {
          target.hp = Math.max(0, target.hp - amount);
        } else if (
          typeof ev.payload.absorbed === 'number' &&
          typeof ev.payload.hpLoss === 'number'
        ) {
          target.shield = Math.max(0, target.shield - Math.max(0, ev.payload.absorbed));
          target.hp = Math.max(0, target.hp - Math.max(0, ev.payload.hpLoss));
        } else {
          // 优先由护盾吸收伤害再扣血条，彻底杜绝护盾纹丝不动却提前假死遭鞭尸！
          const shieldAbsorb = Math.min(target.shield, amount);
          target.shield = Math.max(0, target.shield - shieldAbsorb);
          target.hp = Math.max(0, target.hp - (amount - shieldAbsorb));
        }
        if (target.hp <= 0 && ev.payload.knockdown !== false) target.dead = true;
      } else if (ev.code === 'heal') {
        if (!target.dead) {
          target.hp = Math.min(target.maxHp, target.hp + amount);
        }
      } else if (ev.code === 'shield_gain') {
        if (!target.dead) {
          if (typeof ev.payload.shieldAfter === 'number' && Number.isFinite(ev.payload.shieldAfter)) {
            target.shield = Math.max(0, Number(ev.payload.shieldAfter));
          } else if (ev.turn > 0) {
            target.shield += amount;
          }
        }
      } else if (ev.code === 'status_apply') {
        if (!target.dead && target.hp > 0) {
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
        }
      } else if (ev.code === 'status_remove') {
        if (ev.payload.status === '护盾') {
          if (typeof ev.payload.shieldAfter === 'number' && Number.isFinite(ev.payload.shieldAfter)) {
            target.shield = Math.max(0, Number(ev.payload.shieldAfter));
          } else {
            target.shield = Math.max(0, target.shield - amount);
          }
        }
        const statusId = typeof ev.payload.statusId === 'string' ? ev.payload.statusId : '';
        if (statusId) {
          target.statuses = target.statuses.filter((s) => s.statusId !== statusId);
        }
      } else if (ev.code === 'unit_down') {
        target.hp = 0;
        target.shield = 0;
        target.dead = true;
        target.statuses = [];
      } else if (ev.code === 'unit_revive') {
        target.dead = false;
        target.hp = Math.max(1, Math.min(target.maxHp, amount || Math.floor(target.maxHp * 0.35)));
      }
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
  heroName,
  defaultSpeed,
  defeatHints,
  onAdjustFormation,
  onClose,
}: {
  battle: BattleState;
  title: string;
  lootSummary?: string;
  continueLabel?: string;
  heroName?: string;
  defaultSpeed?: 1 | 2 | 3;
  defeatHints?: string[];
  onAdjustFormation?: () => void;
  onClose: () => void;
}) {
  const resolvedHeroName = useMemo(() => {
    if (heroName?.trim()) return heroName.trim();
    const h = battle.player.units.find((u) => u.isHero)?.name;
    return h && h !== '主角' ? h : '云行者';
  }, [battle.player.units, heroName]);
  const replayEvents = useMemo(
    () => battle.events.filter((e) => INTERESTING_CODES.has(e.code)),
    [battle.events],
  );
  const telemetry = useMemo(() => extractBattleTelemetry(battle), [battle]);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [logOpen, setLogOpen] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2 | 3>(() => {
    try {
      const saved = window.localStorage.getItem('moyu_battle_speed_v1');
      if (saved === '1' || saved === '2' || saved === '3') return Number(saved) as 1 | 2 | 3;
    } catch { /* ignore */ }
    return defaultSpeed ?? 2;
  });
  const pickSpeed = (next: 1 | 2 | 3) => {
    setSpeedMult(next);
    try {
      window.localStorage.setItem('moyu_battle_speed_v1', String(next));
    } catch { /* ignore */ }
  };
  const shakeRef = useRef<HTMLDivElement | null>(null);
  const triggerArenaShake = () => {
    const el = shakeRef.current;
    if (!el) return;
    el.classList.remove('arena-impact-shake');
    void el.offsetWidth;
    el.classList.add('arena-impact-shake');
  };
  const pausedByStealthRef = useRef(false);

  // 恒定可读节拍（1×=460ms / 2×=260ms / 3×=150ms），绝不因回合数多把单步压缩成 20ms 频闪；长战支持一键跳过！
  const stepMs = speedMult === 3 ? 150 : speedMult === 2 ? 260 : 460;

  useDialogKeyboard(true, onClose);

  useEffect(() => {
    setCursor(0);
    setPlaying(true);
    pausedByStealthRef.current = false;
  }, [battle]);

  useEffect(() => {
    const pauseOnStealth = () => {
      pausedByStealthRef.current = true;
      setPlaying(false);
    };
    const onStealthState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      if (detail?.active) {
        pausedByStealthRef.current = true;
        setPlaying(false);
      } else if (detail?.active === false && pausedByStealthRef.current) {
        pausedByStealthRef.current = false;
        setPlaying(true);
      }
    };
    window.addEventListener('moyu:boss-key', pauseOnStealth);
    window.addEventListener('moyu:boss-key-state', onStealthState);
    return () => {
      window.removeEventListener('moyu:boss-key', pauseOnStealth);
      window.removeEventListener('moyu:boss-key-state', onStealthState);
    };
  }, []);

  const done = cursor >= replayEvents.length;

  useEffect(() => {
    if (!playing || done) return;
    const curEv = replayEvents[cursor];
    const isAllySkillCast =
      Boolean(curEv) &&
      curEv?.code === 'action' &&
      battle.player.units.some((u) => u.uid === curEv.payload.actorUid) &&
      (curEv.payload.kind === 'skill' || String(curEv.payload.action ?? '').includes('技能'));
    const isBigMoment =
      Boolean(curEv) &&
      (Number(curEv?.payload.chainDepth ?? 0) >= 2 ||
        curEv?.code === 'unit_down' ||
        isAllySkillCast ||
        (curEv?.code === 'crit' && Number(curEv?.payload.amount ?? 0) >= 15));
    const bigPause = speedMult === 3 ? 60 : speedMult === 2 ? 110 : 160;
    const timer = window.setTimeout(() => {
      if (curEv) {
        if (Number(curEv.payload.chainDepth ?? 0) >= 2 || curEv.payload.resonanceName) {
          playSfx('chain');
          triggerArenaShake();
        } else if (isAllySkillCast) {
          playSfx('chain');
          triggerArenaShake();
        } else if (curEv.code === 'crit' && Number(curEv.payload.amount ?? 0) >= 15) {
          playSfx('crit');
          triggerArenaShake();
        } else if (curEv.code === 'unit_down') {
          playSfx('crit');
          triggerArenaShake();
        } else if (curEv.code === 'hit') {
          playSfx('hit');
        } else if (curEv.code === 'battle_end' && curEv.payload.result === 'won') {
          playSfx('win');
        }
      }
      setCursor((c) => Math.min(replayEvents.length, c + 1));
    }, isBigMoment ? stepMs + bigPause : stepMs);
    return () => window.clearTimeout(timer);
  }, [playing, done, cursor, replayEvents, stepMs, speedMult, battle.player.units]);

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
  const currentAllyUnit = currentEv?.payload.actorUid
    ? battle.player.units.find((u) => u.uid === currentEv.payload.actorUid)
    : undefined;
  const currentEnemyUnit = currentEv?.payload.actorUid
    ? battle.enemy.units.find((u) => u.uid === currentEv.payload.actorUid)
    : undefined;
  const allySkillBanner = useMemo(() => {
    if (!currentEv || currentEv.code !== 'action' || !currentAllyUnit) return null;
    const rawAction = String(currentEv.payload.action ?? '');
    const isSkill =
      currentEv.payload.kind === 'skill' ||
      rawAction.includes('技能') ||
      Boolean(currentAllyUnit.skill?.name && rawAction.includes(currentAllyUnit.skill.name));
    if (!isSkill) return null;
    const cleanSkill = rawAction.replace(/^技能[·:：\s]*/, '') || currentAllyUnit.skill?.name || '绝技';
    const cleanActor = currentAllyUnit.name === '主角' ? resolvedHeroName : currentAllyUnit.name.replace(/^主角·/, '');
    return `✦ 绝技 · ${cleanActor}「${cleanSkill}」`;
  }, [currentEv, currentAllyUnit, resolvedHeroName]);
  const enemySkillBanner = useMemo(() => {
    if (!currentEv || currentEv.code !== 'action' || !currentEnemyUnit) return null;
    const rawAction = String(currentEv.payload.action ?? '');
    const isSkill =
      currentEv.payload.kind === 'skill' ||
      rawAction.includes('技能') ||
      Boolean(currentEnemyUnit.skill?.name && rawAction.includes(currentEnemyUnit.skill.name));
    if (!isSkill) return null;
    const cleanSkill = rawAction.replace(/^技能[·:：\s]*/, '') || currentEnemyUnit.skill?.name || '妖术';
    return `⚔ 敌方绝技 · ${currentEnemyUnit.name}「${cleanSkill}」`;
  }, [currentEv, currentEnemyUnit]);
  const won = battle.status === 'won';
  const bossUnit = useMemo(
    () => snapshot.enemy.units.find((u) => u.rank === 'boss'),
    [snapshot.enemy.units],
  );
  const bossHpPct =
    bossUnit && !bossUnit.dead && bossUnit.hp > 0 && bossUnit.maxHp > 0
      ? Math.max(0, Math.min(100, (bossUnit.hp / bossUnit.maxHp) * 100))
      : 0;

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
      <section className="expedition-battle-stage reveal-up mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col overflow-hidden px-2.5 py-2 sm:my-auto sm:h-auto sm:max-h-[min(640px,92dvh)] sm:rounded-2xl sm:border sm:border-amber-400/20 sm:bg-[#0a161d]/92 sm:px-6 sm:py-4 sm:shadow-[0_0_64px_rgba(0,0,0,0.68)]">
        {/* 一、极简单行战盘顶栏（固定不滚，紧凑排版保证 390px 端标题零截断） */}
        <header className="flex shrink-0 items-center justify-between gap-1.5 border-b border-white/[0.08] pb-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <strong className="truncate font-display text-xs text-amber-100 sm:text-base">{title}</strong>
            <span className="meta-pill shrink-0 font-mono text-[10px]">
              R{snapshot.turn}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1 text-xs">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('moyu:boss-key'))}
              aria-label="摸鱼老板键伪装"
              title="老板键一键伪装（Alt+B / Option+B）"
              className="btn-subtle min-h-[36px] min-w-[40px] px-2 py-1 text-[11px] text-stone-200 sm:px-2.5"
            >
              伪装
            </button>
            {!done ? (
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="btn-subtle min-h-[36px] min-w-[42px] px-2.5 py-1 text-[11px] text-amber-100"
              >
                {playing ? '暂停' : '继续'}
              </button>
            ) : null}
            <div className="inline-flex items-center overflow-hidden rounded-lg border border-white/15 bg-black/30" role="group" aria-label="战斗倍速">
              {([1, 2, 3] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  aria-pressed={speedMult === spd}
                  onClick={() => pickSpeed(spd)}
                  className={`min-h-[36px] min-w-[36px] px-2 font-mono text-[11px] transition ${
                    speedMult === spd
                      ? 'bg-amber-400/25 font-bold text-amber-100'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setLogOpen(true)}
              className="btn-subtle min-h-[36px] min-w-[42px] px-2.5 py-1 text-[11px] text-stone-200"
            >
              战报
            </button>
            {!done ? (
              <span className="hidden sm:inline-flex">
                <button
                  type="button"
                  onClick={() => {
                    setCursor(replayEvents.length);
                    setPlaying(false);
                  }}
                  className="btn-jade min-h-[36px] px-3 py-1 text-[11px]"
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
                className="btn-subtle min-h-[36px] min-w-[42px] px-2.5 py-1 text-[11px]"
              >
                重播
              </button>
            )}
          </div>
        </header>

        {/* 关底首领专属威压顶栏血盾大条（仅首领战展示） */}
        {bossUnit ? (
          <div className="mt-1.5 shrink-0 rounded-lg border border-rose-400/40 bg-gradient-to-r from-[#2c1116]/90 via-[#1d0f14]/90 to-[#2c1116]/90 px-3 py-1.5 shadow-[0_0_18px_rgba(225,29,72,0.18)]">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex min-w-0 items-center gap-1.5 font-display font-bold text-amber-200">
                <span className="shrink-0 rounded border border-rose-400/60 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[9px] text-rose-200">
                  首领威压
                </span>
                <span className="truncate">{bossUnit.name}</span>
              </span>
              <span className="shrink-0 font-mono text-[10px] text-stone-200 tabular-nums">
                {bossUnit.dead ? '已伏诛' : `${formatStat(bossUnit.hp)} / ${formatStat(bossUnit.maxHp)}`}
                {!bossUnit.dead && bossUnit.shield > 0 ? ` · 盾 ${formatStat(bossUnit.shield)}` : ''}
              </span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-black/50 ring-1 ring-rose-400/30">
              {bossHpPct > 0 ? (
                <div
                  className="h-full bg-gradient-to-r from-rose-700 via-rose-500 to-amber-400 transition-[width] duration-200"
                  style={{ width: `${bossHpPct}%` }}
                />
              ) : null}
            </div>
          </div>
        ) : null}

        {/* 二、中央玄墨九宫对峙舞台（移动端顶齐收紧消灭顶部黑洞 + 敌我双侧绝技横幅 + 边界安全微震） */}
        <div
          className="relative flex min-h-0 w-full min-w-0 flex-1 flex-col items-center justify-start overflow-x-hidden overflow-y-auto pt-2.5 pb-1 sm:justify-center sm:py-3"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 68% 54% at 50% 42%, rgba(212,163,89,0.12) 0%, rgba(24,52,64,0.24) 48%, transparent 80%), linear-gradient(180deg, rgba(16,32,40,0.42) 0%, transparent 22%, transparent 78%, rgba(12,24,30,0.45) 100%)',
          }}
        >
          <div className="mb-2 mt-1 flex min-h-[36px] shrink-0 w-full items-center justify-center px-1 py-0.5">
            {!done &&
            (chainName ||
              allySkillBanner ||
              enemySkillBanner ||
              (currentEv?.code === 'crit' &&
                Number(currentEv?.payload.amount ?? 0) >= 15 &&
                Boolean(currentAllyUnit))) ? (
              <div
                className={
                  enemySkillBanner && !chainName && !allySkillBanner
                    ? 'pointer-events-none inline-flex max-w-full items-center gap-2 rounded-full border-2 border-rose-500/85 bg-gradient-to-r from-[#2c0910]/96 via-[#4c101b]/96 to-[#2c0910]/96 px-3.5 py-1 text-center shadow-[0_0_24px_rgba(225,29,72,0.5)]'
                    : allySkillBanner && !chainName
                      ? 'pointer-events-none inline-flex max-w-full items-center gap-2 rounded-full border-2 border-amber-400/85 bg-gradient-to-r from-[#2a1907]/96 via-[#40260b]/96 to-[#2a1907]/96 px-3.5 py-1 text-center shadow-[0_0_28px_rgba(245,158,11,0.52)]'
                      : 'pointer-events-none inline-flex max-w-full items-center gap-2 rounded-full border border-amber-400/75 bg-gradient-to-r from-[#1a1207]/95 via-[#2a1d0b]/95 to-[#1a1207]/95 px-3 py-1 text-center shadow-[0_0_24px_rgba(245,158,11,0.45)]'
                }
              >
                {currentAllyUnit && !enemySkillBanner ? (
                  <InkPortrait
                    id={currentAllyUnit.isHero ? 'hero' : currentAllyUnit.templateId}
                    fallbackGlyph={currentAllyUnit.name.slice(0, 1)}
                    alt={currentAllyUnit.name}
                    className="h-6 w-6 shrink-0 rounded-full border border-amber-300/70"
                    glyphClassName="text-[10px]"
                  />
                ) : null}
                <span className={`truncate font-display text-xs font-bold tracking-wider sm:text-sm ${enemySkillBanner && !chainName && !allySkillBanner ? 'text-rose-100' : 'text-amber-200'}`}>
                  {chainName
                    ? `✦ ${chainDepth >= 2 ? `${chainDepth}段连锁 · ` : ''}${chainName}`
                    : allySkillBanner
                      ? allySkillBanner
                      : enemySkillBanner
                        ? enemySkillBanner
                        : `✦ 会心暴击 · ${String(currentEv?.payload.actor ?? '').replace(/^主角$/, resolvedHeroName)} 轰出 ${formatStat(Number(currentEv?.payload.amount ?? 0))}`}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[11px] text-amber-200/70">
                <span className="h-px w-6 bg-amber-400/25" aria-hidden="true" />
                <span className="font-display tracking-[0.18em]">
                  {done ? (won ? '✦ 战局已定 · 胜券在握 ✦' : '战局已定') : !playing ? '已暂停 · 点击上方「继续」恢复' : '九宫交锋 · 实况演算中'}
                </span>
                <span className="h-px w-6 bg-amber-400/25" aria-hidden="true" />
              </div>
            )}
          </div>
          <div className="w-full min-w-0 max-w-full overflow-visible px-0.5 pt-2">
            <div ref={shakeRef} className="w-full min-w-0 max-w-full">
              <BattleGrid battle={snapshot} compact layout="focus" fx={fx} floats={floats} />
            </div>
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
                    ? currentEv.payload.artReport.replace(/主角/g, resolvedHeroName)
                    : formatEventLine(currentEv, resolvedHeroName)
                  : '双方入阵，交锋一触即发…'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="font-mono text-[10px] text-stone-400 tabular-nums">
                {cursor}/{replayEvents.length}
              </span>
              <span className="inline-flex sm:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setCursor(replayEvents.length);
                    setPlaying(false);
                  }}
                  className="btn-jade min-h-[36px] px-3 py-1.5 text-xs"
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
                    {telemetry.turns}回合 · 总伤 {formatStat(telemetry.totalDamage)}
                    {telemetry.ruleDamageSharePct > 0 ? ` · 因果 ${telemetry.ruleDamageSharePct}%` : ''}
                  </span>
                </div>
                {lootSummary ? (
                  <p className="max-h-24 overflow-y-auto text-[11px] leading-snug text-amber-100/90 sm:text-xs">
                    {lootSummary}
                  </p>
                ) : null}
                {!won && defeatHints && defeatHints.length > 0 ? (
                  <ul className="mt-1 space-y-0.5 rounded-lg border border-rose-400/25 bg-rose-950/30 px-2.5 py-1.5 text-[11px] leading-snug text-rose-100/90">
                    {defeatHints.map((hint, idx) => (
                      <li key={idx}>• {hint}</li>
                    ))}
                  </ul>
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
              <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
                {!won && onAdjustFormation ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onAdjustFormation();
                    }}
                    className="btn-jade min-h-[38px] flex-1 px-4 py-2 text-xs sm:flex-none sm:py-2.5"
                  >
                    ❖ 调阵再战
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-seal min-h-[38px] flex-1 px-5 py-2 text-xs sm:w-auto sm:flex-none sm:py-2.5 sm:text-sm"
                >
                  {continueLabel ?? (won ? '收下战利品 · 继续前行 →' : '继续 →')}
                </button>
              </div>
            </div>
          </footer>
        )}
      </section>
      {logOpen ? (
        <div
          className="fixed inset-0 z-[135] flex items-end justify-center bg-black/70 p-2 backdrop-blur-sm sm:items-center sm:p-4"
          role="presentation"
          onClick={() => setLogOpen(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="完整战报"
            className="flex max-h-[82dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#0b161d] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
              <strong className="font-display text-sm text-amber-100">完整战报 · {title}</strong>
              <button
                type="button"
                onClick={() => setLogOpen(false)}
                className="btn-subtle px-3 py-1 text-xs"
              >
                关闭
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
              <BattleLog battle={battle} tall />
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
