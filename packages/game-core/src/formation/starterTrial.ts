import { defaultProgress, ensureRoster } from '../character/growth.js';
import {
  resolveStarterCompanionId,
  starterGiftIds,
} from '../character/starterRoster.js';
import type { GridSlot, PlayerState } from '../shared/types.js';
import { defaultFormation, normalizeFormation } from './formation.js';

/** v9 公版换代前的默认五人（主角+张飞+赵云+悟空+华佗） */
const LEGACY_DEFAULT_FIVE = ['hero', 'zhangfei', 'zhaoyun', 'wukong', 'huatuo'] as const;

export function isLegacyDefaultFiveFormation(
  formation: Partial<Record<string, GridSlot>>,
): boolean {
  const keys = Object.keys(normalizeFormation(formation)).sort();
  const legacy = [...LEGACY_DEFAULT_FIVE].sort();
  return keys.length === legacy.length && keys.every((id, i) => id === legacy[i]);
}

/** 试玩 / 序章进 Hub / 新档：默认阵（主角 + 开局紫）+ 赠送 owned */
export function ensureStarterTrialRoster(state: PlayerState): PlayerState {
  const companionId = resolveStarterCompanionId(state.seed, state.starterCompanionId);
  const gifts = starterGiftIds(companionId);
  const s = ensureRoster({
    ...state,
    starterCompanionId: companionId,
    formation: defaultFormation(companionId),
    heroManual: false,
  });
  const roster = { ...s.roster };
  for (const id of gifts) {
    const row = roster[id] ?? defaultProgress(id);
    roster[id] = { ...row, owned: true };
  }
  return { ...s, roster, starterCompanionId: companionId };
}
