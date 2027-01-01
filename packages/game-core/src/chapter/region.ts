import type { Equipment, PlayerState } from '../shared/types.js';
import { grantCurrency } from '../character/growth.js';
import { getChapterByOrder, isChapterFinaleBattleNode } from './defs.js';
import { battleWavesForNode } from './battleWaves.js';
import { grantMainlineBattleWaveReward } from '../reward/mainlineBattleScrap.js';
import { buildBattleSettlement } from '../reward/battleSettlement.js';
import { ENCOUNTERS } from '../dungeon/encounters.js';
import { syncRealityMilestones } from '../reality/growth.js';
import { applyChapterFirstClear } from '../reward/chapterFirstClear.js';
import { grantDangerExclusive } from '../reward/dangerExclusive.js';
import { DANGER_EXCLUSIVE_REPEAT_CHANCE } from '../equipment/sourceExclusives.js';
import { contiguousRegionClears, REGION_DANGER_MAX, worldDifficultyOpen, worldFrontier, worldView, WORLD_REGIONS } from './world.js';
import { consumeActiveSmuggledBlessing, grantSecretDiscovery, settleTribulationGrade } from './daoOpen.js';
import { buildCausalGraph } from '../traits/causalForge.js';
import { detectActiveHiddenAspectDuos } from '../traits/shadows.js';
import { buildPlayerParty } from '../formation/formation.js';
import { ascensionOrderRealmGate } from './progressiveDisclosure.js';

export interface RegionChallenge {
  id: string;
  title: string;
  hint: string;
  nodeId: string;
  nodeIndex: number;
  waveIndex: number;
  encounterId: string;
  finale: boolean;
  regionOrder: number;
  dangerLevel: number;
  thunderMarks?: 0 | 1 | 2 | 3;
}

export function regionChallengeKey(active: NonNullable<PlayerState['regionChallenge']>): string {
  return `${active.nodeId}:${active.waveIndex}${active.dangerLevel ? `:danger-${active.dangerLevel}` : ''}`;
}

/** 一个区域列出不同遭遇；普通挑战可重复，区域首领不要求前置清单。 */
export function listRegionChallenges(state: PlayerState, regionOrder = worldFrontier(state), dangerLevel = 0): RegionChallenge[] {
  const chapter = getChapterByOrder(regionOrder);
  const region = WORLD_REGIONS.find(region => region.order === regionOrder);
  if (!chapter || !region || !worldDifficultyOpen(state, regionOrder, dangerLevel)) return [];
  const rows: RegionChallenge[] = [];
  const seen = new Set<string>();
  chapter.nodes.forEach((node, nodeIndex) => {
    if (node.kind !== 'battle') return;
    const waves = battleWavesForNode(node, chapter.order, chapter);
    waves.forEach((wave, waveIndex) => {
      const finale = isChapterFinaleBattleNode(chapter, node) && waveIndex === waves.length - 1;
      if (seen.has(wave.encounterId) && !finale) return;
      seen.add(wave.encounterId);
      const encounterId = finale && dangerLevel > 0
        ? region.dangerBosses[(dangerLevel - 1) % region.dangerBosses.length]! : wave.encounterId;
      const encounter = ENCOUNTERS.find((entry) => entry.id === encounterId);
      if (!encounter) return;
      rows.push({
        id: `${node.id}:${waveIndex}${dangerLevel ? `:danger-${dangerLevel}` : ''}`, title: encounter.name,
        hint: encounter.prepHint ?? '检查阵容，挑战守军。',
        nodeId: node.id, nodeIndex, waveIndex, encounterId, finale, regionOrder, dangerLevel,
      });
    });
  });
  return rows;
}

export function selectRegionChallenge(
  state: PlayerState,
  challengeId: string,
  thunderMarks: 0 | 1 | 2 | 3 = 0,
  opts?: { bypassRealmGate?: boolean },
): PlayerState | null {
  if (state.battleSession?.phase === 'running') return null;
  const order = Number(challengeId.match(/^ch(\d+)_/)?.[1]);
  const danger = Number(challengeId.match(/:danger-(\d+)$/)?.[1] ?? 0);
  const choice = listRegionChallenges(state, order, danger).find((entry) => entry.id === challengeId);
  if (!choice) return null;
  if (choice.finale && danger === 0 && !opts?.bypassRealmGate) {
    const gate = ascensionOrderRealmGate(state, order);
    if (!gate.unlocked) return null;
  }
  const marks = danger === 0 && choice.finale ? (Math.max(0, Math.min(3, Math.floor(thunderMarks))) as 0 | 1 | 2 | 3) : 0;
  return {
    ...state, chapterNodeIndex: choice.nodeIndex, chapterBattleWaveIndex: choice.waveIndex,
    worldProgress: { ...worldView(state), selectedRegion: order, selectedDanger: danger },
    regionChallenge: {
      regionOrder: order, nodeId: choice.nodeId,
      waveIndex: choice.waveIndex, finale: choice.finale, dangerLevel: danger, encounterId: choice.encounterId,
      ...(marks > 0 ? { thunderMarks: marks } : {}),
    },
  };
}

export function activeRegionChallenge(state: PlayerState): RegionChallenge | null {
  const active = state.regionChallenge;
  if (!active) return null;
  const choice = listRegionChallenges(state, active.regionOrder, active.dangerLevel ?? 0).find(entry =>
    entry.nodeId === active.nodeId && entry.waveIndex === active.waveIndex &&
    entry.finale === active.finale && (!active.encounterId || entry.encounterId === active.encounterId));
  if (!choice || state.chapterNodeIndex !== choice.nodeIndex || (state.chapterBattleWaveIndex ?? 0) !== choice.waveIndex) return null;
  return active.thunderMarks ? { ...choice, thunderMarks: active.thunderMarks } : choice;
}

/** 胜利结算复用原奖励；只有区域首领推进解锁与首通，不自动串下一战。 */
export function resolveRegionChallengeWin(
  state: PlayerState,
  opts?: { repeatZeroYield?: boolean },
) {
  const active = state.regionChallenge;
  const choice = activeRegionChallenge(state);
  if (!active || !choice) return null;
  const region = WORLD_REGIONS.find(region => region.order === active.regionOrder)!;
  let view = worldView(state);
  const reward = opts?.repeatZeroYield
    ? { state, characterExpPerMember: 0, partyExpRows: [] }
    : grantMainlineBattleWaveReward(state, {
        chapterOrder: active.regionOrder, waveIndexInNode: active.waveIndex,
        salt: active.regionOrder * 1000 + choice.nodeIndex * 10 + active.waveIndex,
      });
  let next: PlayerState = { ...reward.state, regionChallenge: undefined };
  let clearedChapter = null;
  let exclusive: Equipment | null = null;
  const lines: string[] = [];
  if (choice.dangerLevel > 0) {
    const amount = 4 + choice.dangerLevel * 2;
    next = { ...next, gold: next.gold + choice.dangerLevel * 2,
      currencies: { ...next.currencies, xiuwei: next.currencies.xiuwei + amount } };
    const previous = view.dangerClears[region.order] ?? 0;
    if (choice.finale) {
      // 先于首通记录写入：本档首次必得，之后按概率。
      const drop = grantDangerExclusive(next, region.order, choice.dangerLevel, choice.dangerLevel > previous);
      next = drop.state;
      exclusive = drop.item;
    }
    if (choice.finale && choice.dangerLevel > previous) {
      view = { ...view, dangerClears: { ...view.dangerClears, [region.order]: choice.dangerLevel },
        recentEvents: [...view.recentEvents, { id: `danger:${region.order}:${choice.dangerLevel}`, region: region.order,
          text: `${region.name}险境${choice.dangerLevel}突破，新的布阵考验留下了记录。` }].slice(-12) };
      const fateGain = amount * 5;
      next = grantCurrency(next, 'fateToken', fateGain);
      lines.push(`险境${choice.dangerLevel}首次首领胜利：寻访缘分 +${fateGain}。`,
        choice.dangerLevel < REGION_DANGER_MAX ? '下一档险境开放，也可继续当前档或回访其他地区。' : '本地区五档险境已突破，可回访其他地区或继续刷装构筑。');
    } else lines.push(`险境${choice.dangerLevel}挑战完成；首次寻访缘分奖励不重复发放。`);
    if (choice.finale) lines.push(exclusive
      ? `险境专属：${exclusive.name}${choice.dangerLevel > previous ? '（本档首次必得）' : ''}。`
      : `险境专属本局未出，之后每次首领胜利 ${Math.round(DANGER_EXCLUSIVE_REPEAT_CHANCE * 100)}% 掉落。`);
  } else if (choice.finale && !view.clearedRegions.includes(region.order)) {
    const clearedRegions = [...view.clearedRegions, region.order].sort((a, b) => a - b);
    const content = getChapterByOrder(region.order)!;
    view = { ...view, clearedRegions, recentEvents: [...view.recentEvents, {
      id: `region:${region.order}`, region: region.order, text: `${region.name}首领被击败，通路已打通；旧地依然可回访。`,
    }].slice(-12) };
    next = { ...next, chapterCleared: contiguousRegionClears(clearedRegions) };
    next = applyChapterFirstClear(next, content).state;
    clearedChapter = { ...content, name: region.name };
    const gradeRes = settleTribulationGrade(next, region.order, active.thunderMarks ?? 0);
    next = gradeRes.state;
    if (region.order === 1 && next.idleDojo && (next.idleDojo.quickCount ?? 0) >= 3) {
      next = {
        ...next,
        idleDojo: { ...next.idleDojo, quickCount: Math.max(0, (next.idleDojo.quickCount ?? 0) - 1) },
      };
      lines.push('✦ 破劫一重特赠：摸鱼道场额外补赠 1 次「带薪摸鱼 · 连押加码」体验机会！');
    }
    lines.push('地区首领首次击败，首通权益已结算。',
      region.order < WORLD_REGIONS.length ? `${WORLD_REGIONS[region.order]!.name}已开放；当前地区保留，可自由选择下一站。`
        : '全部基础地区已开放；各地回访、险境挑战和刷装玩法继续保留。');
    if (gradeRes.line) lines.push(gradeRes.line);
  } else {
    if (choice.finale && choice.dangerLevel === 0) {
      const gradeRes = settleTribulationGrade(next, region.order, active.thunderMarks ?? 0);
      next = gradeRes.state;
      if (gradeRes.line) lines.push(gradeRes.line);
      else lines.push(opts?.repeatZeroYield
        ? '0 体力演武复盘完成（已通天劫不重复产出灵石、经验与悟道印；挂载更高雷纹可补证地/天品道基）。'
        : '首领回访胜利；已有首通奖励不重复发放。');
    } else {
      lines.push(choice.finale ? '首领回访胜利；已有首通奖励不重复发放。' : '遭遇挑战完成，可继续刷取或选择其他目标。');
    }
  }
  if (choice.finale && choice.dangerLevel === 0 && next.daoOpen?.activeSmuggledBlessing) {
    const used = consumeActiveSmuggledBlessing(next);
    next = used.state;
    if (used.consumed) lines.push('✦ 携带的元婴神物残韵已在天劫战中燃尽发威！');
  }
  // 消费一次性暗度陈仓隐匿态，并收录破劫战中触发的隐藏拓扑/宿命秘闻
  if (next.daoOpen?.bossKeyBuffReady) {
    next = { ...next, daoOpen: { ...next.daoOpen, bossKeyBuffReady: false } };
  }
  const hands = buildCausalGraph(next).topologyHands;
  if (hands.includes('taiji_loop')) next = grantSecretDiscovery(next, 'secret_topology_taiji').state;
  if (hands.includes('infinity_loops')) next = grantSecretDiscovery(next, 'secret_topology_infinity').state;
  if (hands.includes('one_sword')) next = grantSecretDiscovery(next, 'secret_topology_one_sword').state;
  if (detectActiveHiddenAspectDuos(next, buildPlayerParty(next)).length > 0) {
    next = grantSecretDiscovery(next, 'secret_aspect_destiny').state;
  }
  next = { ...next, worldProgress: view, chapterNodeIndex: 0, chapterBattleWaveIndex: 0 };
  next = syncRealityMilestones(next);
  return {
    state: next, clearedChapter,
    settlement: buildBattleSettlement({
      source: 'chapter', before: state, after: next,
      equipment: exclusive,
      characterExpPerMember: reward.characterExpPerMember, partyExpRows: reward.partyExpRows,
      lines,
      firstClearChapter: clearedChapter
        ? { order: clearedChapter.order, name: clearedChapter.name } : undefined,
    }),
  };
}
