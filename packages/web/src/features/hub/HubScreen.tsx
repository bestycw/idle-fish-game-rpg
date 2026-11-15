import {
  MAX_PARTY_SIZE,
  STAMINA_COST_STARDUST,
  STAMINA_COST_TOWER,
  advanceStoryNode,
  battleWavesForNode,
  canClaimDaily,
  currentChapterBattleContext,
  formatChapterBattleWaveProgress,
  canMine,
  climbTower,
  doMine,
  getChapterBand,
  getChapterRoute,
  ENCOUNTERS,
  getChapterView,
  getTowerFloor,
  isContentUnlocked,
  listUnlockedGearDungeons,
  STAMINA_COST_GEAR,
  MINE_DAILY_LIMIT,
  MINE_DEFS,
  MINE_STAMINA_COST,
  nodePlace,
  resolveCurrentMainlineDialogueBeats,
  resolveCurrentNodeCopy,
  resolveNodeCopy,
  formationResonancePreview,
  deployedPartyPower,
  runStardustRealm,
  tryClaimDaily,
  trySpendStamina,
  type PlayerState,
} from '@moyu/game-core';
import type { NarrativeDialogueBeat } from '@moyu/game-core';
import { useState } from 'react';
import { HubQuickRow } from '@/components/game/HubQuickRow';
import { MainlineJourneyCard } from './MainlineJourneyCard';
import { ParallelRealWorldCard } from './ParallelRealWorldCard';
import { HubOnboarding } from './HubOnboarding';
import { MainlineStoryDialogue } from './MainlineStoryDialogue';

type HubScreenProps = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onOpenGearDungeons: () => void;
  onStartChapterBattle: () => void;
  onOpenFormation: () => void;
  pushNotice: (msg: string) => void;
  pushObtain: (before: PlayerState, after: PlayerState) => void;
  onOpenParallelRealWorld?: () => void;
};

/**
 * 冒险首页：只放战斗/刷本相关
 * - 真：补给、星尘秘境、猎装、修炼塔
 * - 灰锁：悬赏、竞技（战斗向占位）
 * - 图鉴→伙伴；商会→背包；邮件/设置→顶栏
 */
export function HubScreen({
  player,
  setPlayer,
  onOpenGearDungeons,
  onStartChapterBattle,
  onOpenFormation,
  pushNotice,
  pushObtain,
  onOpenParallelRealWorld,
}: HubScreenProps) {
  const [showMinePicker, setShowMinePicker] = useState(false);
  const [storyDialogue, setStoryDialogue] = useState<{
    beats: NarrativeDialogueBeat[];
    place: string;
    title: string;
  } | null>(null);
  const chapter = getChapterView(player);
  const route = getChapterRoute(player);
  const band = getChapterBand(player.chapterCleared ?? 0);
  const deployedPower = deployedPartyPower(player);
  const gearHubUnlocked = listUnlockedGearDungeons(player).length > 0;
  const towerUnlocked = isContentUnlocked(player, 'dungeon', 'tower');
  const stardustUnlocked = isContentUnlocked(player, 'dungeon', 'stardust_realm');
  const formationCount = Object.keys(player.formation).length;
  const resonancePreview = formationResonancePreview(player);
  const node = chapter.node;
  const playing = chapter.playing;
  const dailyReady = canClaimDaily(player);
  const mineCount = (() => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    return player.mineDay === todayStr ? (player.mineCountToday ?? 0) : 0;
  })();
  const mineReady = canMine(player);
  const onMine = () => {
    setShowMinePicker(true);
  };

  const onMineSelect = (mineId: string) => {
    const result = doMine(player, mineId);
    if (!result.ok) {
      pushNotice(result.message);
    } else {
      const before = player;
      setPlayer(result.state);
      pushObtain(before, result.state);
    }
    setShowMinePicker(false);
  };

  const chapterTitle = playing?.name ?? route.chapter?.name ?? '旅途';
  const resolvedNode = node ? resolveCurrentNodeCopy(player) : null;
  const here = resolvedNode
    ? resolvedNode.place || resolvedNode.title
    : node
      ? nodePlace(node)
      : null;
  const chapterBattleWave =
    node?.kind === 'battle' ? currentChapterBattleContext(player) : null;
  const battlePrep =
    node?.kind === 'battle' && chapterBattleWave
      ? ENCOUNTERS.find((e) => e.id === chapterBattleWave.encounterId)?.prepHint
      : node?.kind === 'battle' && node.encounterId
        ? ENCOUNTERS.find((e) => e.id === node.encounterId)?.prepHint
        : undefined;
  const heroName = player.narrative?.heroName;
  const storyDialogueBeats =
    node?.kind === 'story' ? resolveCurrentMainlineDialogueBeats(player) : null;
  const skinStub = player.narrative?.skinGenerationStatus === 'stub';

  const routeStopLabel = (stop: (typeof route.stops)[number]) => {
    const copy = resolveNodeCopy(player, stop.node.id);
    const waveCount =
      stop.node.kind === 'battle' && playing
        ? battleWavesForNode(stop.node, playing.order).length
        : 0;
    const baseTitle = copy?.title ?? stop.node.title;
    return {
      place: copy?.place ?? nodePlace(stop.node),
      title: waveCount > 1 ? `${baseTitle} · ${waveCount} 场` : baseTitle,
    };
  };

  const blurb = chapter.finished
    ? '卷一已通。可猎装、爬塔或继续养成。'
    : node
      ? node.kind === 'story' && storyDialogueBeats && storyDialogueBeats.length > 0
        ? (resolvedNode?.blurb ?? node.blurb)
        : [
            resolvedNode?.blurb ?? node.blurb,
            node.kind === 'battle' && battlePrep ? battlePrep : '',
          ]
            .filter(Boolean)
            .join(' · ')
      : '';

  const completeStoryNode = () => {
    setStoryDialogue(null);
    setPlayer((p) => {
      const r = advanceStoryNode(p);
      if (!r.ok) {
        pushNotice(r.message);
        return p;
      }
      pushNotice(r.message);
      return r.state;
    });
  };

  const enterCurrent = () => {
    if (chapter.finished || !node) return;
    if (node.kind === 'story') {
      const beats = resolveCurrentMainlineDialogueBeats(player);
      const copy = resolvedNode;
      if (beats && beats.length > 0) {
        setStoryDialogue({
          beats,
          place: copy?.place ?? here ?? nodePlace(node),
          title: copy?.title ?? node.title,
        });
        return;
      }
      completeStoryNode();
      return;
    }
    onStartChapterBattle();
  };

  const onSelectStop = (stop: (typeof route.stops)[number]) => {
    if (stop.status === 'current') {
      enterCurrent();
      return;
    }
    const place = routeStopLabel(stop).place;
    if (stop.status === 'ahead') {
      pushNotice(`尚未抵达「${place}」。`);
      return;
    }
    pushNotice(`已经过了「${place}」。`);
  };

  const onDaily = () => {
    const before = player;
    const r = tryClaimDaily(player);
    setPlayer(r.state);
    if (r.ok) pushObtain(before, r.state);
    else pushNotice(r.message);
  };

  const onStardustRealm = () => {
    if (!stardustUnlocked) {
      pushNotice('星尘秘境尚未解锁。');
      return;
    }
    const spend = trySpendStamina(player, STAMINA_COST_STARDUST);
    if (!spend.ok) {
      setPlayer(spend.state);
      pushNotice(spend.message);
      return;
    }
    const before = spend.state;
    const result = runStardustRealm(spend.state);
    setPlayer(result.state);
    pushObtain(before, result.state);
  };

  const onTower = () => {
    const spend = trySpendStamina(player, STAMINA_COST_TOWER);
    if (!spend.ok) {
      setPlayer(spend.state);
      pushNotice(spend.message);
      return;
    }
    const before = spend.state;
    const result = climbTower(spend.state);
    setPlayer(result.state);
    pushObtain(before, result.state);
  };

  const ctaLabel = chapter.finished
    ? ''
    : !node
      ? ''
      : node.kind === 'battle' && chapterBattleWave && chapterBattleWave.waveTotal > 1
        ? chapterBattleWave.unitTotal > 1
          ? `开战 · ${chapterBattleWave.unitLabel ?? `第 ${chapterBattleWave.unitIndex + 1} 阵`} ${chapterBattleWave.waveInUnit + 1}/3`
          : `开战 · ${chapterBattleWave.waveIndex + 1}/${chapterBattleWave.waveTotal} 场`
        : node.kind === 'battle'
          ? '开战'
          : `进入 · ${here ?? '当前'}`;

  const storyPanel = (
    <MainlineJourneyCard
      player={player}
      chapterTitle={chapterTitle}
      chapterFinished={chapter.finished}
      sectionTotal={playing?.nodes.length ?? route.stops.length}
      sectionCurrent={chapter.nodeIndex + 1}
      here={here}
      blurb={blurb}
      skinStub={skinStub}
      battleWaveLine={
        node?.kind === 'battle' && chapterBattleWave
          ? formatChapterBattleWaveProgress(chapterBattleWave)
          : null
      }
      recommendedPower={band.recommendedPower}
      deployedPower={deployedPower}
      showBattleMeta={!chapter.finished && node?.kind === 'battle'}
      ctaLabel={ctaLabel}
      onEnter={enterCurrent}
      ticks={route.ticks}
      stops={route.stops}
      onSelectStop={onSelectStop}
      labelForStop={routeStopLabel}
      onMapNotice={pushNotice}
    />
  );

  const playPanel = (
    <section className="rounded-xl border border-border/60 bg-card/35 p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
        <p className="text-xs font-medium text-muted-foreground">历练</p>
        <button
          type="button"
          onClick={onOpenFormation}
          className="text-[11px] text-primary hover:underline"
        >
          布阵 {formationCount}/{MAX_PARTY_SIZE}
          {resonancePreview ? ` · ${resonancePreview}` : ''}
        </button>
      </div>
      <div className="space-y-1.5">
        <HubQuickRow
          title="摸鱼补给"
          hint={dailyReady ? '体力与寻访帖' : '今日已领'}
          badge={dailyReady ? '可领' : undefined}
          disabled={!dailyReady}
          onClick={onDaily}
        />
        <HubQuickRow
          title="猎装秘境"
          hint={gearHubUnlocked ? `体力约 ${STAMINA_COST_GEAR}` : '通关第一章后开放'}
          disabled={!gearHubUnlocked}
          onClick={onOpenGearDungeons}
        />
        <HubQuickRow
          title="修炼塔"
          hint={
            towerUnlocked
              ? `第 ${getTowerFloor(player)} 层 · 体力 ${STAMINA_COST_TOWER}`
              : '未解锁'
          }
          disabled={!towerUnlocked}
          onClick={onTower}
        />
        <HubQuickRow
          title="星尘秘境"
          hint={stardustUnlocked ? `体力 ${STAMINA_COST_STARDUST}` : '未解锁'}
          disabled={!stardustUnlocked}
          onClick={onStardustRealm}
        />
        <HubQuickRow
          title="挖矿"
          hint={`今日 ${mineCount}/${MINE_DAILY_LIMIT} · 体力 ${MINE_STAMINA_COST}`}
          disabled={!mineReady}
          onClick={onMine}
        />
      </div>
    </section>
  );

  return (
    <>
    <div className="mx-auto w-full max-w-6xl space-y-3 pb-3 sm:space-y-3">
      <HubOnboarding player={player} />
      {storyPanel}
      {onOpenParallelRealWorld ? (
        <ParallelRealWorldCard player={player} onOpen={onOpenParallelRealWorld} />
      ) : null}
      {playPanel}
      {showMinePicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-72 rounded-xl border border-border bg-card p-4 shadow-xl">
            <p className="mb-3 text-sm font-medium">选择矿脉</p>
            <div className="space-y-2">
              {MINE_DEFS.filter((m) => player.chapterCleared >= m.unlockChapter).map((mine) => (
                <button
                  key={mine.id}
                  type="button"
                  onClick={() => onMineSelect(mine.id)}
                  className="w-full rounded-lg border border-border/60 bg-card/80 px-3 py-2 text-left text-sm hover:border-primary/40"
                >
                  <strong>{mine.name}</strong>
                  <span className="ml-2 text-[11px] text-muted-foreground">
                    强化石 {mine.stoneRange[0]}-{mine.stoneRange[1]} · 宝石概率 {Math.round(mine.gemBaseChance * 100)}%
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowMinePicker(false)}
              className="mt-3 w-full rounded-lg border border-border py-1.5 text-sm text-muted-foreground"
            >
              取消
            </button>
          </div>
        </div>
      )}
    </div>
    {storyDialogue ? (
      <MainlineStoryDialogue
        place={storyDialogue.place}
        title={storyDialogue.title}
        heroName={heroName ?? '旅人'}
        beats={storyDialogue.beats}
        onComplete={completeStoryNode}
      />
    ) : null}
    </>
  );
}
