/**
 * 强化系统：绑装备本身，上限 +15，100% 成功。
 * 每级 +8% 基础属性（+5 达 +40%，+15 达 +120%）。
 */
import type { Equipment, PlayerState } from '../shared/types.js';
import { tItem } from '../items/locale.js';
import { transactItems } from '../items/ledger.js';
import { CORE_EQUIP_SLOTS } from './coreSlots.js';
import { equipmentDisplayName } from './displayName.js';

export const ENHANCE_MAX = 15;
export const ENHANCE_INHERIT_GOLD = 10;

export function enhanceCost(level: number): { gold: number; stones: number } {
  if (level < 5) return { gold: 10, stones: 1 };
  if (level < 10) return { gold: 40, stones: 2 };
  return { gold: 100, stones: 3 };
}

/** Total cost to reach a given level from 0 */
export function totalEnhanceCost(targetLevel: number): { gold: number; stones: number } {
  let gold = 0;
  let stones = 0;
  for (let i = 0; i < targetLevel; i++) {
    const c = enhanceCost(i);
    gold += c.gold;
    stones += c.stones;
  }
  return { gold, stones };
}

export function tryEnhance(
  state: PlayerState,
  equipId: string,
): { ok: boolean; state: PlayerState; message: string } {
  if (state.battleSession) return { ok: false, state, message: '请先完成战斗与结算，再强化。' };
  const itemIdx = state.inventory.findIndex((e) => e.id === equipId);
  if (itemIdx < 0) return { ok: false, state, message: '装备不存在' };
  const item = state.inventory[itemIdx]!;
  if (item.enhanceLevel >= ENHANCE_MAX) {
    return { ok: false, state, message: '已达最高强化等级' };
  }
  const cost = enhanceCost(item.enhanceLevel);
  const stones = state.enhanceStones ?? 0;
  if (stones < cost.stones) return { ok: false, state, message: `${tItem('enhance_stone')}不足` };
  if (state.gold < cost.gold) return { ok: false, state, message: `${tItem('gold')}不足` };

  const paid = transactItems(state, {
    cost: [
      ...(cost.gold > 0 ? [{ itemId: 'gold', count: cost.gold }] : []),
      ...(cost.stones > 0 ? [{ itemId: 'enhance_stone', count: cost.stones }] : []),
    ],
  });
  if (!paid.ok) return { ok: false, state, message: paid.message };

  const newItem: Equipment = { ...item, enhanceLevel: item.enhanceLevel + 1 };
  const newInventory = [...paid.state.inventory];
  newInventory[itemIdx] = newItem;

  return {
    ok: true,
    state: {
      ...paid.state,
      inventory: newInventory,
    },
    message: `强化成功：+${newItem.enhanceLevel}`,
  };
}

/**
 * 继承：同槽位装备间转移强化等级。
 * 旧装备变+0，新装备变+N，花 ENHANCE_INHERIT_GOLD 灵石（名称走物品本地化）。
 */
export function inheritEnhance(
  state: PlayerState,
  fromEquipId: string,
  toEquipId: string,
): { ok: boolean; state: PlayerState; message: string } {
  if (state.battleSession) return { ok: false, state, message: '请先完成战斗与结算，再继承。' };
  if (fromEquipId === toEquipId) return { ok: false, state, message: '请选择另一件同槽位装备。' };
  const fromIdx = state.inventory.findIndex((e) => e.id === fromEquipId);
  const toIdx = state.inventory.findIndex((e) => e.id === toEquipId);
  if (fromIdx < 0 || toIdx < 0) return { ok: false, state, message: '装备不存在' };
  const from = state.inventory[fromIdx]!;
  const to = state.inventory[toIdx]!;
  if (from.slot !== to.slot) return { ok: false, state, message: '槽位不同，无法继承' };
  if (from.enhanceLevel <= 0) return { ok: false, state, message: '源装备无强化等级' };
  if (to.enhanceLevel >= from.enhanceLevel) return { ok: false, state, message: '目标强化不低于来源，不能覆盖。' };
  if (state.gold < ENHANCE_INHERIT_GOLD) return { ok: false, state, message: `${tItem('gold')}不足` };

  const paid = transactItems(state, {
    cost: [{ itemId: 'gold', count: ENHANCE_INHERIT_GOLD }],
  });
  if (!paid.ok) return { ok: false, state, message: `${tItem('gold')}不足` };

  const newInventory = [...paid.state.inventory];
  newInventory[fromIdx] = { ...from, enhanceLevel: 0 };
  newInventory[toIdx] = { ...to, enhanceLevel: from.enhanceLevel };

  return {
    ok: true,
    state: { ...paid.state, inventory: newInventory },
    message: `继承成功：${equipmentDisplayName(to)} → +${from.enhanceLevel}`,
  };
}

export function previewEnhanceTo(state: PlayerState, equipId: string, target: number) {
  const item = state.inventory.find(e => e.id === equipId);
  let gold = 0, stones = 0;
  const valid = item && Number.isInteger(target) && target > item.enhanceLevel && target <= ENHANCE_MAX;
  if (valid) for (let level = item.enhanceLevel; level < target; level++) {
    const cost = enhanceCost(level);
    gold += cost.gold; stones += cost.stones;
  }
  const missingParts: string[] = [];
  if (valid && state.gold < gold) missingParts.push(`${gold - state.gold} ${tItem('gold')}`);
  if (valid && (state.enhanceStones ?? 0) < stones) {
    missingParts.push(`${stones - (state.enhanceStones ?? 0)} ${tItem('enhance_stone')}`);
  }
  const reason = state.battleSession ? '请先完成战斗与结算，再强化。' : !valid ? '强化目标无效或已经满级。'
    : missingParts.length > 0 ? `还缺 ${missingParts.join('、')}。` : '';
  return { gold, stones, ready: !reason, reason };
}

/** 一次推进到选定里程碑；先检查全部费用，资源不足不部分强化/扣费。 */
export function tryEnhanceTo(state: PlayerState, equipId: string, target: number) {
  const preview = previewEnhanceTo(state, equipId, target);
  if (!preview.ready) return { ok: false, state, message: preview.reason };
  const paid = transactItems(state, {
    cost: [
      ...(preview.gold > 0 ? [{ itemId: 'gold', count: preview.gold }] : []),
      ...(preview.stones > 0 ? [{ itemId: 'enhance_stone', count: preview.stones }] : []),
    ],
  });
  if (!paid.ok) return { ok: false, state, message: paid.message };
  return {
    ok: true,
    state: {
      ...paid.state,
      inventory: paid.state.inventory.map((item) =>
        item.id === equipId ? { ...item, enhanceLevel: target } : item,
      ),
    },
    message: `强化成功：+${target}，消耗 ${preview.gold} ${tItem('gold')}、${preview.stones} ${tItem('enhance_stone')}。`,
  };
}

/**
 * 连锁1（单角色）：6 核心槽位中最低强化等级。
 * 全属性 +(level × 1%)。
 */
export function getChainBonus(
  state: PlayerState,
  templateId: string,
): { level: number; bonus: number } {
  const equipMap = state.characterEquip?.[templateId];
  if (!equipMap) return { level: 0, bonus: 0 };

  const levels: number[] = [];
  for (const slot of CORE_EQUIP_SLOTS) {
    const eqId = equipMap[slot];
    if (!eqId) return { level: 0, bonus: 0 };
    const item = state.inventory.find((e) => e.id === eqId);
    if (!item) return { level: 0, bonus: 0 };
    levels.push(item.enhanceLevel);
  }
  const minLevel = Math.min(...levels);
  if (minLevel <= 0) return { level: 0, bonus: 0 };
  return { level: minLevel, bonus: minLevel * 0.01 };
}

/**
 * 连锁2（全队）：5 个出战角色的连锁1等级中最低值。
 * 全队额外 +(level × 0.5%)。
 */
export function getTeamChainBonus(
  state: PlayerState,
): { level: number; bonus: number } {
  const deployed = Object.keys(state.formation);
  if (deployed.length < 5) return { level: 0, bonus: 0 };

  const chainLevels: number[] = [];
  for (const tid of deployed) {
    const chain = getChainBonus(state, tid);
    chainLevels.push(chain.level);
  }
  const minLevel = Math.min(...chainLevels);
  if (minLevel <= 0) return { level: 0, bonus: 0 };
  return { level: minLevel, bonus: minLevel * 0.005 };
}
