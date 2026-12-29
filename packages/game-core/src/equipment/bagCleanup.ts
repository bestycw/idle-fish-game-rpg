import type { Equipment, PlayerState } from '../shared/types.js';
import { wornItemIds } from './loadout.js';
import { assignedArts } from '../traits/shadows.js';
import { disassemblyYield } from './disassemble.js';
import { isNamedGear } from './sourceLoot.js';
import { itemBonuses } from './bonuses.js';
import { wearTierForItemLevel } from './catalog/rarity.js';

/** 只列普通、精良散件。不拿参考分决定去留：同穿戴档、同槽位，每条属性都不低才算可替代。 */
export function cleanupCandidates(player: PlayerState) {
  const protectedIds = wornItemIds(player);
  if (player.pendingReroll) protectedIds.add(player.pendingReroll.itemId);
  if (player.weaponSpirit) protectedIds.add(player.weaponSpirit.itemId);
  if (player.mirrorBait) protectedIds.add(player.mirrorBait.itemId);
  for (const art of assignedArts(player)) protectedIds.add(art.id);
  for (const preset of player.teamPresets ?? []) {
    for (const slots of Object.values(preset.characterEquip)) {
      for (const id of Object.values(slots ?? {})) if (id) protectedIds.add(id);
    }
  }
  const seen = new Set<string>();
  for (const item of player.inventory) {
    if (seen.has(item.id)) protectedIds.add(item.id);
    seen.add(item.id);
  }
  const loose = player.inventory.filter(item => !item.inheritance && !item.ruleId && !protectedIds.has(item.id) && !item.favorite &&
    !item.id.startsWith('kit_') && !item.id.startsWith('sample_') && item.id !== 'opening_technique_weapon' &&
    (item.rarity === 'common' || item.rarity === 'uncommon') && !item.setId && !item.effectAffixId && !isNamedGear(item) &&
    !item.enhanceLevel && !item.socketCount && !item.gemId && !item.conditions?.length && !item.rareAffixes?.length &&
    item.rerollAffixIndex == null && item.rerollConditionIndex == null);
  const groups = new Map<string, { item: Equipment; values: number[] }[]>();
  const redundant = new Set<string>();
  for (const item of loose) {
    const key = `${item.slot}:${wearTierForItemLevel(item.itemLevel)}`;
    const values = Object.values(itemBonuses(item));
    const group = groups.get(key) ?? [];
    if (group.some(other => values.every((v, i) => v <= other.values[i]!))) {
      redundant.add(item.id);
      continue;
    }
    const kept = group.filter(other => {
      if (!values.every((v, i) => v >= other.values[i]!)) return true;
      redundant.add(other.item.id);
      return false;
    });
    kept.push({item, values});
    groups.set(key, kept);
  }
  return loose.map(item => ({item, redundant: redundant.has(item.id)}));
}

/** UI 只提交确认时看到的物品，不把刷新后的新掉落自动加入。 */
export function previewCleanup(player: PlayerState, ids: readonly string[]) {
  if (player.battleSession || !ids.length) return null;
  const selected = new Set(ids);
  const items = cleanupCandidates(player).filter(row => selected.has(row.item.id)).map(row => row.item);
  if (items.length !== ids.length) return null;
  let gold = 0, stones = 0, fragments = 0, scavenged = 0;
  items.forEach((item, i) => {
    const reward = disassemblyYield(item, player.seed + i);
    gold += reward.gold;
    stones += reward.stones;
    fragments += reward.fragments ?? 0;
    if (item.scavenged) scavenged++;
  });
  return { items, gold, stones, fragments, scavenged, seed: player.seed };
}

export function confirmCleanup(player: PlayerState, preview: NonNullable<ReturnType<typeof previewCleanup>>) {
  const ids = preview.items.map(item => item.id);
  const verified = previewCleanup(player, ids);
  if (!verified || verified.seed !== preview.seed || verified.items.some((item, i) => item !== preview.items[i])) {
    return {ok: false, state: player};
  }
  const remove = new Set(ids);
  return {ok: true, state: { ...player, inventory: player.inventory.filter(item => !remove.has(item.id)),
    seenItemIds: player.seenItemIds?.filter(id => !remove.has(id)), seed: player.seed + ids.length,
    gold: player.gold + verified.gold, enhanceStones: (player.enhanceStones ?? 0) + verified.stones,
    equipmentFragments: (player.equipmentFragments ?? 0) + verified.fragments }};
}
