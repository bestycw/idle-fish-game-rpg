import {
  ENCOUNTERS,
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
import { BattleSpeedControls, type BattleSpeed } from './BattleSpeedControls';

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
  const encounterName = battle.towerFloor ? `修炼塔 · 第${battle.towerFloor}层 · ${encounter?.name ?? ''}` :
    battle.mixed?.formationName ?? encounter?.formationName ?? encounter?.name ?? battle.encounterId;
  const modifierLabels = (battle.encounterModifierIds ?? [])
    .map((id) => getEncounterModifier(id)?.label)
    .filter((l): l is string => Boolean(l));
  const resonanceLabels = (battle.formationResonanceIds ?? [])
    .map((id) => getFormationResonance(id)?.label)
    .filter((l): l is string => Boolean(l));

  const statusLine =
    battle.status !== 'ongoing' ? '结束' : playing ? '交战中' : '暂停';

  const { fx, floats } = useBattleGridFx(battle, playing);
  const [logOpen, setLogOpen] = useState(false);
  useDialogKeyboard(logOpen, () => setLogOpen(false));
  const latest = [...battle.events].reverse().find((event) =>
    ['hit', 'crit', 'heal', 'unit_down', 'shield_gain', 'status_apply', 'action', 'follow_up'].includes(event.code),
  );
  const latestChain = extractLatestChainCard(battle);
  const lastEventCountRef = useRef(battle.events.length);
  useEffect(() => {
    if (!playing || battle.events.length <= lastEventCountRef.current) {
      lastEventCountRef.current = battle.events.length;
      return;
    }
    const recentSlice = battle.events.slice(lastEventCountRef.current);
    lastEventCountRef.current = battle.events.length;
    if (recentSlice.some((e) => e.code === 'battle_end' && e.payload.result === 'won')) {
      playSfx('win');
    } else if (recentSlice.some((e) => Number(e.payload.chainDepth ?? 0) >= 2 || e.payload.source === 'soul_aspect')) {
      playSfx('chain');
    } else if (recentSlice.some((e) => e.code === 'crit')) {
      playSfx('crit');
    } else if (recentSlice.some((e) => e.code === 'hit')) {
      playSfx('hit');
    }
  }, [battle.events, playing]);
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
      />

      <div className="battle-tactical-scroll">
        <BattleGrid battle={battle} compact layout="focus" fx={fx} floats={floats} />
        <div className="battle-latest-action" aria-live="off">
          <span>{actionTitle ?? '最新行动'}</span>
          <p>{latest ? formatEventLine(latest) : '双方入阵，等待首轮行动。'}</p>
          {latestChain && latestChain.resonances.length > 0 ? (
            <p className="mt-1 text-xs font-medium text-amber-300">
              ⚡ {latestChain.steps}段连携 · {latestChain.resonances.map((n) => `【${n}】`).join(' ')} — {latestChain.summary}
            </p>
          ) : null}
        </div>
        <details className="battle-recent-log"><summary>最近战况 · {recent.length} 条</summary>
          {recent.map((line, index) => <p key={`${index}-${line}`}>{line}</p>)}
        </details>
      </div>
      <footer className="battle-toolbar">
      <button type="button" className="battle-log-trigger" onClick={onTogglePlayback}
        disabled={battle.status !== 'ongoing'}>{playing ? '暂停' : '继续战斗'}</button>
      <BattleSpeedControls
        speed={speed}
        onSpeed={onSpeed}
        onSkip={onSkip}
        onDevInstantWin={repeatRemaining ? undefined : onDevInstantWin}
        disabled={battle.status !== 'ongoing'}
      />
      <button type="button" onClick={() => setLogOpen(true)} className="battle-log-trigger">完整战报</button>
      </footer>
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
