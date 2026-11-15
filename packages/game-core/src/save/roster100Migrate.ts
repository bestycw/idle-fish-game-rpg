/**
 * SAVE_VERSION 20：名册 200 → 100；退场伙伴折星尘 + 同职能迁移。
 */
import { defaultProgress } from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import {
  ROSTER_100_REMOVED_IDS,
  ROSTER_100_REMOVED_V21_IDS,
  ROSTER_100_TEMPLATE_IDS,
} from '../character/roster/roster100Keep.js';
import { roleForRetiredRosterId } from '../character/roster/zhongtuRoster.js';
import type { CharacterProgress, PlayerState, Role } from '../shared/types.js';

function shardGain(row: CharacterProgress): number {
  return 1 + (row.star ?? 0);
}

function stardustRefund(row: CharacterProgress): number {
  return 40 + shardGain(row) * 25 + (row.level ?? 1) * 2;
}

function roleOfRetired(oldId: string): Role | undefined {
  const live = getTemplate(oldId);
  if (live) return live.role;
  return roleForRetiredRosterId(oldId);
}

function pickMergeTarget(oldId: string, roster: PlayerState['roster']): string | undefined {
  const role = roleOfRetired(oldId);
  if (!role) return undefined;
  const candidates = ROSTER_100_TEMPLATE_IDS.filter((id) => {
    if (id === oldId || id === 'hero') return false;
    const c = getTemplate(id);
    return c?.role === role;
  });
  const unowned = candidates.find((id) => !roster[id]?.owned);
  if (unowned) return unowned;
  return candidates[0];
}

function mergeProgress(dest: CharacterProgress, src: CharacterProgress): CharacterProgress {
  return {
    ...dest,
    owned: true,
    level: Math.max(dest.level ?? 1, src.level ?? 1),
    exp: dest.owned ? dest.exp : src.exp,
    breakthroughTier: Math.max(dest.breakthroughTier ?? 0, src.breakthroughTier ?? 0),
    cultivationNodes: dest.owned ? dest.cultivationNodes : src.cultivationNodes,
    star: dest.owned ? dest.star : src.star,
    cardShards: (dest.cardShards ?? 0) + (dest.owned ? shardGain(src) : src.cardShards ?? 0),
    starBranch: dest.owned ? dest.starBranch : src.starBranch,
  };
}

function migrateRosterRemovedBatch(
  state: PlayerState,
  removedIds: readonly string[],
): PlayerState {
  const roster = { ...(state.roster ?? {}) };
  let formation = { ...(state.formation ?? {}) };
  const characterEquip = { ...(state.characterEquip ?? {}) };
  let stardust = state.currencies?.stardust ?? 0;

  for (const oldId of removedIds) {
    const row = roster[oldId];
    if (!row?.owned) {
      delete roster[oldId];
      delete formation[oldId];
      delete characterEquip[oldId];
      continue;
    }
    const target = pickMergeTarget(oldId, roster);
    if (target) {
      const dest = roster[target] ?? defaultProgress(target);
      const already = Boolean(dest.owned);
      roster[target] = mergeProgress(dest, row);
      if (formation[oldId] != null) {
        if (formation[target] == null) formation[target] = formation[oldId];
        delete formation[oldId];
      }
      if (characterEquip[oldId]) {
        if (!already && !characterEquip[target]) characterEquip[target] = characterEquip[oldId];
        delete characterEquip[oldId];
      }
    } else {
      stardust += stardustRefund(row);
    }
    delete roster[oldId];
    delete formation[oldId];
    delete characterEquip[oldId];
  }

  return {
    ...state,
    roster,
    formation,
    characterEquip,
    currencies: { ...state.currencies, stardust },
  };
}

export function migrateRoster100V20(state: PlayerState): PlayerState {
  return migrateRosterRemovedBatch(state, ROSTER_100_REMOVED_IDS);
}

export function migrateRoster100V21(state: PlayerState): PlayerState {
  return migrateRosterRemovedBatch(state, ROSTER_100_REMOVED_V21_IDS);
}
