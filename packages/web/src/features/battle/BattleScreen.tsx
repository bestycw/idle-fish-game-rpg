import {
  ENCOUNTERS,
  formatStat,
  getEncounterModifier,
  getFormationResonance,
  encounterDisplayTier,
  type BattleState,
} from '@moyu/game-core';
import { BattleLog, extractLatestChainCard, formatEventLine } from '../shared/battleLog';
import { useEffect, useRef, useState } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { playSfx } from '@/lib/sfx';
import { BattleGrid } from './BattleGrid';
import { BattleEncounterBar } from './BattleEncounterBar';
import { useBattleGridFx } from './useBattleGridFx';
import type { BattleSpeed } from './BattleSpeedControls';

type BattleScreenProps = {
  battle: BattleState;
  playing: boolean;
  speed: BattleSpeed;
  onSpeed: (speed: BattleSpeed) => void;
  onSkip: () => void;
  onSkipBatch: () => void;
  onTogglePlayback: () => void;
  repeatRemaining?: number;
  onStopBatch?: () => void;
  onDevInstantWin?: () => void;
};

export function BattleScreen({
  battle,
  playing,
  speed,
  onSpeed,
  onSkip,
  onSkipBatch,
  onTogglePlayback,
  repeatRemaining = 0,
  onStopBatch,
  onDevInstantWin,
}: BattleScreenProps) {
  const encounter = ENCOUNTERS.find((e) => e.id === battle.encounterId);
  const encounterName = battle.towerFloor
    ? `修炼塔 ${battle.towerFloor}层 · ${encounter?.name ?? ''}`
    : battle.mixed?.formationName ?? battle.encounterDisplayName ?? encounter?.formationName ?? encounter?.name ?? battle.encounterId;
  const modifierLabels = (battle.encounterModifierIds ?? [])
    .map((id) => getEncounterModifier(id)?.label)
    .filter((l): l is string => Boolean(l));
  const resonanceLabels = (battle.formationResonanceIds ?? [])
    .map((id) => getFormationResonance(id)?.label)
    .filter((l): l is string => Boolean(l));

  const statusLine =
    battle.status !== 'ongoing' ? '结束' : playing ? '交战中' : '暂停';

  const { fx, floats, latestEvent: latest } = useBattleGridFx(battle, playing);
  const [logOpen, setLogOpen] = useState(false);
  const shakeRef = useRef<HTMLDivElement | null>(null);
  const triggerArenaShake = () => {
    const el = shakeRef.current;
    if (!el) return;
    el.classList.remove('arena-impact-shake');
    void el.offsetWidth;
    el.classList.add('arena-impact-shake');
  };
  useDialogKeyboard(logOpen, () => setLogOpen(false));
  const bossUnit = battle.enemy.units.find((u) => u.rank === 'boss');
  const bossHpPct =
    bossUnit && !bossUnit.dead && bossUnit.hp > 0 && bossUnit.maxHp > 0
      ? Math.max(0, Math.min(100, (bossUnit.hp / bossUnit.maxHp) * 100))
      : 0;
  const latestChain = extractLatestChainCard(battle);
  const lastEventCountRef = useRef(battle.events.length);
  useEffect(() => {
    if (!playing || battle.events.length <= lastEventCountRef.current) {
      lastEventCountRef.current = battle.events.length;
      return;
    }
    const recentSlice = battle.events.slice(lastEventCountRef.current);
    lastEventCountRef.current = battle.events.length;
    const allySkillHit = recentSlice.some(
      (e) =>
        e.code === 'action' &&
        battle.player.units.some((u) => u.uid === e.payload.actorUid) &&
        (e.payload.kind === 'skill' || String(e.payload.action ?? '').includes('技能')),
    );
    if (recentSlice.some((e) => e.code === 'battle_end' && e.payload.result === 'won')) {
      playSfx('win');
    } else if (recentSlice.some((e) => Number(e.payload.chainDepth ?? 0) >= 2 || e.payload.source === 'soul_aspect')) {
      playSfx('chain');
      triggerArenaShake();
    } else if (allySkillHit) {
      playSfx('chain');
      triggerArenaShake();
    } else if (recentSlice.some((e) => e.code === 'crit')) {
      playSfx('crit');
      triggerArenaShake();
    } else if (recentSlice.some((e) => e.code === 'hit')) {
      playSfx('hit');
    }
  }, [battle.events, battle.player.units, playing]);
  const calloutBanner = (() => {
    if (battle.status !== 'ongoing' || !latest) return null;
    if (latestChain && latestChain.steps >= 2 && latestChain.resonances.length > 0) {
      return `✦ ${latestChain.steps}段连携 · ${latestChain.resonances[0]}`;
    }
    const ally = latest.payload.actorUid
      ? battle.player.units.find((u) => u.uid === latest.payload.actorUid)
      : undefined;
    if (ally && latest.code === 'action') {
      const rawAct = String(latest.payload.action ?? '');
      if (latest.payload.kind === 'skill' || rawAct.includes('技能')) {
        const clean = rawAct.replace(/^技能[·:：\s]*/, '') || ally.skill?.name || '绝技';
        return `✦ 绝技 · ${ally.name}「${clean}」`;
      }
    }
    const enemy = latest.payload.actorUid
      ? battle.enemy.units.find((u) => u.uid === latest.payload.actorUid)
      : undefined;
    if (enemy && latest.code === 'action') {
      const rawAct = String(latest.payload.action ?? '');
      if (latest.payload.kind === 'skill' || rawAct.includes('技能')) {
        const clean = rawAct.replace(/^技能[·:：\s]*/, '') || enemy.skill?.name || '妖术';
        return `⚔ 敌方绝技 · ${enemy.name}「${clean}」`;
      }
    }
    if (ally && latest.code === 'crit' && Number(latest.payload.amount ?? 0) >= 15) {
      return `✦ 会心暴击 · ${ally.name} 轰出 ${formatStat(Number(latest.payload.amount ?? 0))}`;
    }
    return null;
  })();
  const actionTitle = latest?.code === 'action' ? String(latest.payload.action ?? '技能行动') : latest?.code === 'equipment_proc'
    ? String(latest.payload.effectName ?? '器纹触发') : latest?.code === 'status_apply' ? String(latest.payload.status ?? '状态变化') : undefined;
  const recent = battle.log.filter((line) =>
    !/^(遭遇【|——|战败提示：)/.test(line),
  ).slice(-3);

  return (
    <div className="battle-tactical-screen">
      <BattleEncounterBar
        turn={battle.turn}
        maxTurns={battle.maxTurns}
        statusLine={statusLine}
        encounterName={encounterName}
        encounterTier={encounterDisplayTier(battle.encounterId)}
        modifierLabels={modifierLabels}
        resonanceLabels={resonanceLabels}
        onBossKey={() => window.dispatchEvent(new CustomEvent('moyu:boss-key'))}
        controls={
          <>
            <button
              type="button"
              disabled={battle.status !== 'ongoing'}
              onClick={onTogglePlayback}
              className="inline-flex min-h-[28px] shrink-0 items-center rounded border border-white/15 bg-black/35 px-2 py-0.5 text-[11px] text-stone-200 transition hover:border-amber-400/50 disabled:opacity-40"
            >
              {playing ? '暂停' : '继续'}
            </button>
            <div className="inline-flex overflow-hidden rounded border border-white/15 bg-black/35 font-mono text-[11px]">
              {([1, 2, 3] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={battle.status !== 'ongoing'}
                  aria-pressed={speed === s}
                  onClick={() => onSpeed(s)}
                  className={`min-h-[28px] px-1.5 py-0.5 transition ${
                    speed === s ? 'bg-amber-400/25 font-semibold text-amber-200' : 'text-stone-300 hover:text-white'
                  }`}
                >
                  {s}×
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setLogOpen(true)}
              className="inline-flex min-h-[28px] shrink-0 items-center rounded border border-white/15 bg-black/35 px-2 py-0.5 text-[11px] text-stone-200 transition hover:border-amber-400/50"
            >
              战报
            </button>
            <button
              type="button"
              disabled={battle.status !== 'ongoing'}
              onClick={onSkip}
              className="inline-flex min-h-[28px] shrink-0 items-center rounded border border-amber-400/55 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-500/30 disabled:opacity-40"
            >
              跳过 ››
            </button>
            {!repeatRemaining && onDevInstantWin && import.meta.env.DEV ? (
              <button
                type="button"
                disabled={battle.status !== 'ongoing'}
                onClick={onDevInstantWin}
                className="inline-flex min-h-[28px] shrink-0 items-center rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-200"
              >
                瞬胜
              </button>
            ) : null}
          </>
        }
      />

      <div className="battle-tactical-scroll flex flex-1 flex-col justify-center px-2 pt-1 sm:px-5">
        <div className="mx-auto flex w-full max-w-6xl flex-col">
        {bossUnit ? (
          <div className="mb-1.5 shrink-0 rounded-lg border border-rose-400/40 bg-gradient-to-r from-[#2c1116]/90 via-[#1d0f14]/90 to-[#2c1116]/90 px-3 py-1.5 shadow-[0_0_18px_rgba(225,29,72,0.18)]">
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
        <div className="mb-1.5 flex min-h-[30px] shrink-0 w-full items-center justify-center py-0.5">
          {calloutBanner ? (
            <div
              className="pointer-events-none rounded-full border border-amber-400/70 bg-gradient-to-r from-[#1a1207]/95 via-[#2a1d0b]/95 to-[#1a1207]/95 px-3.5 py-0.5 text-center shadow-[0_0_20px_rgba(245,158,11,0.4)]"
            >
              <span className="font-display text-xs font-bold tracking-wider text-amber-200 sm:text-sm">
                {calloutBanner}
              </span>
            </div>
          ) : null}
        </div>
        <div ref={shakeRef} className="w-full min-w-0">
          <BattleGrid battle={battle} compact layout="focus" fx={fx} floats={floats} />
        </div>
        <div className="battle-latest-action flex flex-col gap-1" aria-live="off">
          <div className="flex items-center justify-between gap-2">
            <span className="shrink-0">{actionTitle ?? '最新行动'}</span>
            <p className="min-w-0 flex-1 text-left">{latest ? formatEventLine(latest) : '双方入阵，等待首轮行动。'}</p>
          </div>
          {latestChain && latestChain.resonances.length > 0 ? (
            <p className="text-xs font-medium text-amber-300">
              ✦ {latestChain.steps}段连携 · {latestChain.resonances.map((n) => `【${n}】`).join(' ')} — {latestChain.summary}
            </p>
          ) : null}
        </div>
        <details className="battle-recent-log"><summary>最近战况 · {recent.length} 条</summary>
          {recent.map((line, index) => <p key={`${index}-${line}`}>{line}</p>)}
        </details>
        </div>
      </div>
      {repeatRemaining > 0 && <div className="battle-batch-actions">
        <button type="button" onClick={onStopBatch}>停止连刷（余 {repeatRemaining}）</button>
        <button type="button" onClick={onSkipBatch}>跳过整批 · 含本场 {repeatRemaining + 1} 场</button>
      </div>}
      {logOpen ? (
        <div className="battle-log-backdrop" role="presentation" onClick={() => setLogOpen(false)}>
          <section role="dialog" aria-modal="true" aria-label="完整战报"
            className="battle-log-dialog" onClick={(event) => event.stopPropagation()}>
            <header><h2>完整战报</h2><button type="button" onClick={() => setLogOpen(false)}>关闭</button></header>
            <BattleLog battle={battle} tall />
          </section>
        </div>
      ) : null}
    </div>
  );
}
