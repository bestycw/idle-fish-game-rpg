import {
  deployedPartyPower, getChapterBand,
  resolveWorldPreset,
  canChooseOpeningTechnique, OPENING_TECHNIQUES, tGearDungeonName,
  worldFrontier, worldView, type PlayerState,
} from '@moyu/game-core';
import { lazy, Suspense } from 'react';
import { GearDungeonBrowser, type EnterHunt, type StartHunt } from './GearDungeonBrowser';
import { HubPartyRail } from './HubPartyRail';
import { TowerTrialPanel } from './TowerTrialPanel';
import { AscensionTribulationScreen } from './AscensionTribulationScreen';

const ExpeditionScreen = lazy(() =>
  import('../expedition/ExpeditionScreen').then((m) => ({ default: m.ExpeditionScreen })),
);

export type TrialsCategory = 'expedition' | 'ascension' | 'dungeons' | 'tower';
type Props = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onEnter: EnterHunt;
  onHunt: StartHunt;
  onChallenge?: (challengeId: string) => void;
  onOpeningTechnique: (key: keyof typeof OPENING_TECHNIQUES) => void;
  onFormation: () => void;
  onCharacter: (id: string) => void;
  onReality?: () => void;
  pushNotice: (message: string) => void;
  pushObtain: (before: PlayerState, after: PlayerState) => void;
  category: TrialsCategory;
  onCategory: (value: TrialsCategory) => void;
  sourceRequest?: { id?: string; sequence: number };
};

export function TrialsScreen({
  player,
  setPlayer,
  onEnter,
  onHunt,
  onChallenge,
  onOpeningTechnique,
  onFormation,
  onCharacter,
  onReality,
  pushNotice,
  pushObtain,
  category,
  onCategory,
  sourceRequest,
}: Props) {
  const preset = resolveWorldPreset(player);
  const frontier = worldFrontier(player);
  const clearedAll = worldView(player).clearedRegions.length >= 10;

  const isLegacyFarm = category === 'dungeons' || category === 'tower';
  const fullWidthStage = category === 'expedition' || category === 'ascension' || category === 'dungeons';

  return (
    <div className={category === 'dungeons' ? 'stage-trials night-trials' : 'stage-trials'}>
      {/* 无框流金底线三柱导航：严格单行齐平 */}
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:border-b sm:border-white/[0.08]">
        <nav className="stage-subnav !pb-0 border-b border-white/[0.08] sm:border-b-0" aria-label="秘境核心模式">
          <button
            type="button"
            aria-pressed={category === 'expedition'}
            onClick={() => onCategory('expedition')}
          >
            秘境行
          </button>
          <button
            type="button"
            aria-pressed={category === 'ascension'}
            onClick={() => onCategory('ascension')}
          >
            <span>破劫飞升</span>
            {!clearedAll ? (
              <span className="font-mono text-[10px] font-semibold text-amber-300/90">
                ·{frontier}重
              </span>
            ) : null}
          </button>
          <button
            type="button"
            aria-pressed={isLegacyFarm}
            onClick={() => {
              if (!isLegacyFarm) onCategory('dungeons');
            }}
          >
            定向猎装
          </button>
        </nav>
      </div>

      {/* 定向补装与里程碑试炼（零散星尘/采矿已统一收编进「洞府 · 摸鱼道场」） */}
      {isLegacyFarm ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['dungeons', '定向猎装'],
                ['tower', '修炼塔'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={category === id}
                onClick={() => onCategory(id)}
                className="btn-tablet px-3 py-1 text-xs"
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-muted-foreground">
            挂机修为、灵石与矿草已统一收归「洞府 · 摸鱼道场」
          </span>
        </div>
      ) : null}

      <div className={fullWidthStage ? 'min-w-0' : 'stage-trials-layout'}>
        <div className="stage-trials-content">
          <div hidden={category !== 'dungeons'}>
            <GearDungeonBrowser
              key={sourceRequest?.sequence ?? 0}
              initialDungeonId={sourceRequest?.id}
              player={player}
              setPlayer={setPlayer}
              recommendedPower={getChapterBand(player.chapterCleared).recommendedPower}
              deployedPower={deployedPartyPower(player)}
              onEnter={onEnter}
              onHunt={onHunt}
            >
              {category === 'dungeons' && canChooseOpeningTechnique(player) ? (
                <details className="hunt-opening">
                  <summary>试炼剑 · 可选领一把</summary>
                  <section aria-label="选择开荒器纹">
                    <div>
                      {(['purge', 'antiheal'] as const).map((key) => {
                        const choice = OPENING_TECHNIQUES[key];
                        return (
                          <button key={key} type="button" onClick={() => onOpeningTechnique(key)}>
                            <strong>取剑 · {choice.label}</strong>
                            <small>
                              {tGearDungeonName(choice.target, preset)} · {choice.detail}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                    <p>领用后装备给主角，旧武器留在行囊。两把剑基础属性相同；都不是通关必需。</p>
                  </section>
                </details>
              ) : null}
            </GearDungeonBrowser>
          </div>
          {category === 'expedition' ? (
            <Suspense fallback={<div className="p-6 text-center text-sm text-muted-foreground">正在展开秘境图卷…</div>}>
              <ExpeditionScreen player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
            </Suspense>
          ) : null}
          {category === 'ascension' ? (
            <AscensionTribulationScreen
              player={player}
              setPlayer={setPlayer}
              onChallenge={(id) => onChallenge?.(id)}
              onReality={onReality}
              onFormation={onFormation}
              pushNotice={pushNotice}
            />
          ) : null}
          {category === 'tower' ? (
            <TowerTrialPanel
              player={player}
              setPlayer={setPlayer}
              onChallenge={() => onEnter('tower')}
              onCharacter={onCharacter}
              pushNotice={pushNotice}
              pushObtain={pushObtain}
            />
          ) : null}
        </div>
        {!fullWidthStage && (
          <aside className="stage-party-rail">
            <HubPartyRail player={player} onOpenFormation={onFormation} onOpenCharacter={onCharacter} />
          </aside>
        )}
      </div>
    </div>
  );
}
