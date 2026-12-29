import type { EquipSlot, PlayerState } from '../shared/types.js';
import { EQUIP_SLOTS } from '../shared/types.js';

export type RealityGrowth = NonNullable<PlayerState['realityGrowth']>;
export const REALITY_FACILITIES = {
  desk: { name: '独立书桌', description: '现实主角有了自己的生活空间；不影响异界经验。' },
  shelf: { name: '整理好的储物架', description: '现实住所更整洁；不影响异界掉落或装备功能。' },
} as const;

function count(value: unknown, max = Number.MAX_SAFE_INTEGER) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(0, Math.floor(value))) : 0;
}

export function realityView(state: PlayerState): RealityGrowth {
  const raw = state.realityGrowth;
  const facilities = [...new Set(raw?.facilities ?? [])].filter(id => id === 'desk' || id === 'shelf');
  const prep = raw?.preparation;
  return {
    milestones: [...new Set(raw?.milestones ?? [])],
    progress: count(raw?.progress),
    facilities,
    timeChances: count((raw?.timeChances ?? 0) + (prep ? 1 : 0), 2),
    victoryRemainder: count(raw?.victoryRemainder, 2),
    // 旧档缺少可靠的主线单场胜利计数，通区视为已首次获胜，但不补送安排机会。
    victoryCount: count(raw?.victoryCount ?? (
      state.chapterCleared > 0 || state.wins > 0 ||
      (!state.regionChallenge && ((state.chapterBattleWaveIndex ?? 0) > 0 || state.chapterNodeIndex > 1))
        ? 1 : 0)),
    lastVictoryKey: raw?.lastVictoryKey,
    preparation: undefined,
    comparison: raw?.comparison && EQUIP_SLOTS.includes(raw.comparison.slot) ? raw.comparison : undefined,
    recentLinks: (raw?.recentLinks ?? []).slice(-8),
  };
}

function link(view: RealityGrowth, text: string): RealityGrowth {
  return { ...view, recentLinks: [...view.recentLinks, text].slice(-8) };
}

export function syncRealityMilestones(state: PlayerState): PlayerState {
  let view = realityView(state);
  const milestones: [string, boolean, string][] = [
    ['first_win', view.victoryCount > 0, '首次战斗胜利'],
    ['third_partner', Object.values(state.roster).filter(p => p.owned).length >= 3, '拥有第3位伙伴'],
    ['first_region', state.chapterCleared >= 1, '首次通过地区首领'],
  ];
  for (const [id, achieved, label] of milestones) {
    if (!achieved || view.milestones.includes(id)) continue;
    view = link({ ...view, milestones: [...view.milestones, id], progress: view.progress + 1 },
      `异界${label} → 生活进展 +1`);
  }
  if (JSON.stringify(state.realityGrowth) === JSON.stringify(view)) return state;
  return { ...state, realityGrowth: view };
}

export function buyRealityFacility(state: PlayerState, id: keyof typeof REALITY_FACILITIES) {
  const ready = syncRealityMilestones(state);
  const view = realityView(ready);
  if (!(id in REALITY_FACILITIES)) return { ok: false, state: ready, message: '未知设施。' };
  if (view.facilities.includes(id)) return { ok: false, state: ready, message: '该设施已经拥有。' };
  if (view.progress < 1) return { ok: false, state: ready, message: '生活进展不足。' };
  return {
    ok: true,
    state: { ...ready, realityGrowth: link({
      ...view, progress: view.progress - 1, facilities: [...view.facilities, id],
    }, `现实改善：${REALITY_FACILITIES[id].name} → ${REALITY_FACILITIES[id].description}`) },
    message: `已开放${REALITY_FACILITIES[id].name}。`,
  };
}

export function arrangeRealityTime(state: PlayerState, preparation: NonNullable<RealityGrowth['preparation']>) {
  // 旧调用保留兼容签名，现实不得再配置异界收益。
  void preparation;
  return { ok: false, state: syncRealityMilestones(state), message: '现实只保留生活变化，异界培养和装备目标已移至异界。' };
}

/** 由一次实际胜利奖励路径调用；安排机会不按自然时间生成。 */
export function recordRealityVictory(state: PlayerState, key: string): PlayerState {
  let view = realityView(state);
  if (view.lastVictoryKey === key) return state;
  const total = view.victoryRemainder + 1;
  const earned = total >= 3 && view.timeChances < 2;
  view = {
    ...view, victoryCount: view.victoryCount + 1, lastVictoryKey: key,
    timeChances: Math.min(2, view.timeChances + (earned ? 1 : 0)),
    victoryRemainder: total >= 3 ? earned ? 0 : 2 : total,
  };
  if (earned) view = link(view, '异界累计3场胜利 → 自主时间 +1');
  return syncRealityMilestones({ ...state, realityGrowth: view });
}

export function finishRealityStudy(state: PlayerState, targetName: string, budget: number): PlayerState {
  const view = realityView(state);
  return { ...state, realityGrowth: link({ ...view, preparation: undefined },
    `现实定向研习 → ${targetName} 获得 ${budget} 经验，总经验不变`) };
}

export function finishRealityOrganize(state: PlayerState, itemIds: string[]): PlayerState {
  const view = realityView(state);
  if (view.preparation?.kind !== 'organize') return state;
  const slot = view.preparation.slot;
  const matches = itemIds.filter(id => state.inventory.some(item => item.id === id && item.slot === slot));
  return { ...state, realityGrowth: link({
    ...view, preparation: undefined, comparison: { slot, itemIds: matches },
  }, matches.length ? '现实整理装备 → 已生成目标槽位比较摘要' : '现实整理装备 → 本场没有目标槽位掉落，安排已完成') };
}

export function dismissRealityComparison(state: PlayerState): PlayerState {
  return { ...state, realityGrowth: { ...realityView(state), comparison: undefined } };
}
