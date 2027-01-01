import {
  ascensionOrderRealmGate,
  getGameProgression,
  OPENING_TECHNIQUES,
  worldFrontier, worldView, type DungeonId, type HuntMutationId, type NoviceGuideTarget, type PlayerState,
} from '@moyu/game-core';
import { lazy, Suspense } from 'react';
import { HubPartyRail } from './HubPartyRail';
import { TowerTrialPanel } from './TowerTrialPanel';
import { AscensionTribulationScreen } from './AscensionTribulationScreen';

const ExpeditionScreen = lazy(() =>
  import('../expedition/ExpeditionScreen').then((m) => ({ default: m.ExpeditionScreen })),
);

export type EnterHunt = (id: DungeonId, mirror?: boolean, mutation?: HuntMutationId) => void;
export type StartHunt = (
  id: DungeonId,
  count: number,
  free: boolean,
  mirror: boolean,
  challenge?: true,
  mutation?: HuntMutationId,
) => void;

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
  onChallenge,
  onFormation,
  onCharacter,
  onNavigate,
  onReality,
  pushNotice,
  onClearNotice,
  pushObtain,
  category,
  onCategory,
}: Props) {
  const progression = getGameProgression(player);
  const frontier = worldFrontier(player);
  const clearedAll = worldView(player).clearedRegions.length >= 10;
  const frontierUnlocked = !clearedAll && ascensionOrderRealmGate(player, frontier).unlocked;

  const canTower = progression.features.tower || progression.features.dungeonsTower;

  // 若目标分页尚未到揭幕幕次，纯净回落至秘境行
  const effectiveCategory: TrialsCategory =
    (category === 'ascension' && !progression.features.ascension) ||
    (category === 'tower' && !canTower) ||
    category === 'dungeons'
      ? 'expedition'
      : category;

  const fullWidthStage =
    effectiveCategory === 'expedition' ||
    effectiveCategory === 'ascension';
  const inActiveExpeditionRun = Boolean(
    effectiveCategory === 'expedition' &&
      player.expeditionRun,
  );
  const showSubnav = !inActiveExpeditionRun && (progression.features.ascension || canTower);

  return (
    <div className="stage-trials">
      {/* 纯净揭幕二级导航：仅当解锁 ≥2 种秘境玩法且不在秘境探索局内时展示 */}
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
                {frontierUnlocked ? (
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
          </nav>
        </div>
      ) : null}

      <div className={fullWidthStage ? 'min-w-0 flex flex-1 min-h-0 flex-col' : 'stage-trials-layout'}>
        <div className="stage-trials-content">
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
