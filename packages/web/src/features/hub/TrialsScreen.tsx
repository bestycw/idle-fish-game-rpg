import {
  deployedPartyPower, getChapterBand,
  getGameProgression,
  resolveWorldPreset,
  canChooseOpeningTechnique, OPENING_TECHNIQUES, tGearDungeonName,
  worldFrontier, worldView, type NoviceGuideTarget, type PlayerState,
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
  onChallenge?: (challengeId: string, thunderMarks?: 0 | 1 | 2 | 3) => void;
  onOpeningTechnique: (key: keyof typeof OPENING_TECHNIQUES) => void;
  onFormation: () => void;
  onCharacter: (id: string) => void;
  onNavigate?: (target: NoviceGuideTarget) => void;
  onReality?: () => void;
  pushNotice: (message: string) => void;
  onClearNotice?: () => void;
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
  onNavigate,
  onReality,
  pushNotice,
  onClearNotice,
  pushObtain,
  category,
  onCategory,
  sourceRequest,
}: Props) {
  const preset = resolveWorldPreset(player);
  const progression = getGameProgression(player);
  const frontier = worldFrontier(player);
  const clearedAll = worldView(player).clearedRegions.length >= 10;

  const canTower = progression.features.tower || progression.features.dungeonsTower;
  // 架构减法：旧版平行「定向猎装」已全面收编进《山海秘境录》（含历练赠帖与词缀装备掉落），不再平行渲染避免战力跨标尺错比
  const canDungeons = false;

  // 若目标分页尚未到揭幕幕次，纯净回落至秘境行
  const effectiveCategory: TrialsCategory =
    (category === 'ascension' && !progression.features.ascension) ||
    (category === 'tower' && !canTower) ||
    (category === 'dungeons' && !canDungeons)
      ? 'expedition'
      : category;

  const fullWidthStage =
    effectiveCategory === 'expedition' ||
    effectiveCategory === 'ascension' ||
    effectiveCategory === 'dungeons';
  const inActiveExpeditionRun = Boolean(
    effectiveCategory === 'expedition' &&
      player.expeditionRun,
  );
  const showSubnav = !inActiveExpeditionRun && (progression.features.ascension || canTower || canDungeons);

  return (
    <div className={effectiveCategory === 'dungeons' ? 'stage-trials night-trials' : 'stage-trials'}>
      {/* 纯净揭幕二级导航：仅当解锁 ≥2 种秘境玩法且不在秘境探索局内时展示（平级直达秘境行/破劫飞升/修炼塔/定向猎装） */}
      {showSubnav ? (
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:border-b sm:border-white/[0.08]">
          <nav className="stage-subnav !pb-0 border-b border-white/[0.08] sm:border-b-0" aria-label="秘境核心模式">
            <button
              type="button"
              aria-pressed={effectiveCategory === 'expedition'}
              onClick={() => onCategory('expedition')}
            >
              秘境行
            </button>
            {progression.features.ascension ? (
              <button
                type="button"
                aria-pressed={effectiveCategory === 'ascension'}
                onClick={() => onCategory('ascension')}
              >
                <span>破劫飞升</span>
                {!clearedAll ? (
                  <span className="font-mono text-[10px] font-semibold text-amber-300/90">
                    ·{frontier}重
                  </span>
                ) : null}
              </button>
            ) : null}
            {canTower ? (
              <button
                type="button"
                aria-pressed={effectiveCategory === 'tower'}
                onClick={() => onCategory('tower')}
              >
                修炼塔
              </button>
            ) : null}
            {canDungeons ? (
              <button
                type="button"
                aria-pressed={effectiveCategory === 'dungeons'}
                onClick={() => onCategory('dungeons')}
              >
                定向猎装
              </button>
            ) : null}
          </nav>
        </div>
      ) : null}

      <div className={fullWidthStage ? 'min-w-0 flex flex-1 min-h-0 flex-col' : 'stage-trials-layout'}>
        <div className="stage-trials-content">
          <div hidden={effectiveCategory !== 'dungeons'}>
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
              {effectiveCategory === 'dungeons' && canChooseOpeningTechnique(player) ? (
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
          {effectiveCategory === 'expedition' ? (
            <Suspense fallback={<div className="p-6 text-center text-sm text-muted-foreground">正在展开秘境图卷…</div>}>
              <ExpeditionScreen
                player={player}
                setPlayer={setPlayer}
                pushNotice={pushNotice}
                onClearNotice={onClearNotice}
                onOpenFormation={onFormation}
                onOpenCharacter={onCharacter}
                onNavigate={onNavigate}
              />
            </Suspense>
          ) : null}
          {effectiveCategory === 'ascension' ? (
            <AscensionTribulationScreen
              player={player}
              setPlayer={setPlayer}
              onChallenge={(id, marks) => onChallenge?.(id, marks)}
              onReality={onReality}
              onFormation={onFormation}
              pushNotice={pushNotice}
            />
          ) : null}
          {effectiveCategory === 'tower' ? (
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
