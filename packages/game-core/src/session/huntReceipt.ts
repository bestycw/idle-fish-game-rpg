import { isContentUnlocked } from '../chapter/progress.js';
import { getGearDungeon } from '../dungeon/gearDungeons.js';
import { autoEquipBest } from '../equipment/equipment.js';
import { EMPTY_SETTLEMENT, type BattleSettlement } from '../reward/battleSettlement.js';
import type { PlayerState } from '../shared/types.js';
import { wildIds } from '../traits/discovery.js';
import { validTwists } from '../traits/shadows.js';

export function quickHuntId(player: PlayerState) {
  const id = player.lastHuntId;
  return id && getGearDungeon(id)?.tier === 'normal' && isContentUnlocked(player, 'dungeon', id)
    ? id : 'gear_break_wall';
}

const counters = ['gold', 'ticket', 'stardust', 'xiuwei', 'enhanceStones', 'characterExpPerMember'] as const;
export type HuntBatch = Pick<BattleSettlement, typeof counters[number] | 'partyExpRows' | 'materialDrops' | 'learnedVariant' | 'learnedTraits' | 'learnedTwists' | 'wildId'> & {
  wins: number; itemIds: string[]; learnedTwin?: true; foundFoldStone?: true; huntStoryId?: string; fieldUpgrades?:number;
};

export function emptyBatch(): HuntBatch {
  return { wins: 0, itemIds: [], partyExpRows: [], materialDrops: [], gold: 0, ticket: 0,
    stardust: 0, xiuwei: 0, enhanceStones: 0, characterExpPerMember: 0 };
}

export function validBatch(batch: HuntBatch) {
  return !!batch && Number.isInteger(batch.wins) && batch.wins >= 0 && batch.wins <= 20 &&
    (batch.wildId === undefined || wildIds.includes(batch.wildId)) &&
    (batch.learnedTwists === undefined || validTwists(batch.learnedTwists)) &&
    (batch.fieldUpgrades === undefined || Number.isInteger(batch.fieldUpgrades) && batch.fieldUpgrades>=0 && batch.fieldUpgrades<=batch.wins) &&
    (batch.learnedTraits === undefined || Array.isArray(batch.learnedTraits) && batch.learnedTraits.every(id => wildIds.includes(id))) &&
    counters.every(key => Number.isFinite(batch[key])) && Array.isArray(batch.itemIds) &&
    batch.itemIds.every(id => typeof id === 'string') && Array.isArray(batch.materialDrops) &&
    batch.materialDrops.every(row => typeof row?.itemId === 'string' && Number.isFinite(row.amount)) &&
    Array.isArray(batch.partyExpRows) && batch.partyExpRows.every(row => typeof row?.templateId === 'string' &&
      typeof row.name === 'string' && typeof row.leveledUp === 'boolean' &&
      [row.expGained, row.levelBefore, row.levelAfter, row.expAfter, row.expToNext].every(Number.isFinite));
}

/** 已到账的只读批次小计，永远不参与发奖。 */
export function addHuntWin(batch: HuntBatch, reward: BattleSettlement): HuntBatch {
  const items = reward.equipment ? [reward.equipment, ...reward.bonusEquipment] : reward.bonusEquipment;
  const materials = new Map(batch.materialDrops.map(row => [row.itemId, row.amount]));
  for (const row of reward.materialDrops) materials.set(row.itemId, (materials.get(row.itemId) ?? 0) + row.amount);
  const party = new Map(batch.partyExpRows.map(row => [row.templateId, row]));
  for (const row of reward.partyExpRows) {
    const before = party.get(row.templateId);
    party.set(row.templateId, before ? { ...row, levelBefore: before.levelBefore,
      expGained: before.expGained + row.expGained, leveledUp: before.leveledUp || row.leveledUp } : row);
  }
  const next = { ...batch, wins: batch.wins + 1, itemIds: [...batch.itemIds, ...items.map(item => item.id)],
    materialDrops: Array.from(materials, ([itemId, amount]) => ({ itemId, amount })), partyExpRows: [...party.values()] };
  for (const key of counters) next[key] += reward[key];
  if (reward.learnedTwin) next.learnedTwin = true;
  if (reward.learnedTwists) next.learnedTwists = [...new Set([...(batch.learnedTwists ?? []), ...reward.learnedTwists])];
  if (reward.fieldUpgrades) next.fieldUpgrades=(batch.fieldUpgrades ?? 0)+reward.fieldUpgrades;
  if (reward.foundFoldStone) next.foundFoldStone = true;
  if (reward.learnedVariant) next.learnedVariant = reward.learnedVariant;
  if (reward.wildId) next.wildId = reward.wildId;
  const learned = reward.learnedTwin ? 'twin' as const : reward.learnedVariant;
  if (learned) next.learnedTraits = [...new Set([...(batch.learnedTraits ?? []), learned])];
  if (reward.huntStoryId) next.huntStoryId = reward.huntStoryId;
  return next;
}

export function huntReceipt(player: PlayerState): BattleSettlement | undefined {
  const session = player.battleSession;
  if (session?.phase !== 'settled' || !session.huntBatch?.wins) return;
  const { itemIds, wins: _wins, ...totals } = session.huntBatch;
  const bag = new Map(player.inventory.map(item => [item.id, item]));
  const items = itemIds.flatMap(id => bag.get(id) ?? []);
  return { ...EMPTY_SETTLEMENT, ...totals, source: 'dungeon', equipment: items[0] ?? null, bonusEquipment: items.slice(1) };
}

/** 仅试穿本批未被占用的掉落。调用方先展示预览，玩家主动点击才写入。 */
export function equipHuntBatch(player: PlayerState) {
  const session = player.battleSession;
  let state = player;
  let changed = 0;
  if (session?.phase !== 'settled' || session.repeatRemaining || session.source !== 'dungeon' ||
      !getGearDungeon(session.dungeonId)) return { state, changed };
  const receipt = session.settlement;
  const ids = session.huntBatch?.wins ? session.huntBatch.itemIds
    : receipt && session.battle.status === 'won'
      ? [receipt.equipment, ...receipt.bonusEquipment].flatMap(item => item ? [item.id] : []) : [];
  if (!ids.length) return { state, changed };
  const drops = new Set(ids);
  for (const slots of Object.values(player.characterEquip ?? {})) {
    for (const id of Object.values(slots ?? {})) if (id) drops.delete(id);
  }
  for (const item of player.inventory) if (item.favorite) drops.delete(item.id);
  for (const member of Object.keys(player.formation)) {
    const result = autoEquipBest(state, member, drops);
    changed += result.changed;
    state = result.state;
  }
  return { state, changed };
}
