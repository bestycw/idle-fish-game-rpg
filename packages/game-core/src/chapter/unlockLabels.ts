import { ENCOUNTERS } from '../dungeon/encounters.js';
import type { ContentUnlock } from './defs.js';

import { GEAR_DUNGEON_DEFS, GEAR_TIER_LABELS } from '../dungeon/gearDungeons.js';
import { tGearDungeonName } from '../dungeon/gearDungeonLocale.js';

const DUNGEON_LABELS: Record<string, string> = {
  gear_trial: '猎装试炼（旧）',
  abyss_mirror: '镜渊试炼（旧）',
  tower: '修炼塔',
  stardust_realm: '星尘秘境',
};

for (const g of GEAR_DUNGEON_DEFS) {
  DUNGEON_LABELS[g.id] = `猎装·${tGearDungeonName(g.id, 'xianxia')}（${GEAR_TIER_LABELS[g.tier]}）`;
}

/** 玩家可读的解锁一句（Hub / 通关 toast） */
export function formatContentUnlockLabel(u: ContentUnlock): string {
  if (u.kind === 'dungeon') {
    return DUNGEON_LABELS[u.id] ?? `副本·${u.id}`;
  }
  if (u.kind === 'encounter') {
    const enc = ENCOUNTERS.find((e) => e.id === u.id);
    return enc ? `八题·${enc.name}` : `遭遇·${u.id}`;
  }
  if (u.kind === 'gacha_unit') {
    return `伙伴·${u.id}`;
  }
  return `${u.kind}:${u.id}`;
}

/** 通关 toast：副本 / 八题 */
export function formatUnlockSummary(unlocks: ContentUnlock[]): string {
  if (unlocks.length === 0) return '';

  const parts: string[] = [];
  for (const u of unlocks) {
    if (u.kind === 'dungeon' || u.kind === 'encounter') {
      parts.push(formatContentUnlockLabel(u));
    }
  }

  return `解锁：${parts.join(' · ')}`;
}
