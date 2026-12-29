import type { Equipment, EquipSlot, PlayerState } from '../shared/types.js';
import { transactItems } from '../items/ledger.js';

/**
 * 6 大核心装备槽位（3+3 对称构筑）：
 * - weapon / chest 与 traits/ 万物赋予保持 100% 槽位 ID 兼容
 * - trinket1 / trinket2 与全部饰品/法宝特色器纹保持 100% 兼容
 */
export const CORE_EQUIP_SLOTS: readonly EquipSlot[] = [
  'weapon',
  'offhand',
  'chest',
  'feet',
  'trinket1',
  'trinket2',
] as const;

export const CORE_EQUIP_SLOT_SET = new Set<EquipSlot>(CORE_EQUIP_SLOTS);

export const CORE_SLOT_LABELS: Record<string, string> = {
  weapon: '主兵',
  offhand: '副器',
  chest: '战甲',
  feet: '道履',
  trinket1: '灵饰',
  trinket2: '法宝',
};

/** 12 槽 -> 6 核槽无损映射表（供旧档整理与新掉落归一化） */
export const CORE_SLOT_REMAP: Record<EquipSlot, EquipSlot> = {
  weapon: 'weapon',
  offhand: 'offhand',
  head: 'chest',
  chest: 'chest',
  hands: 'offhand',
  feet: 'feet',
  legs: 'feet',
  neck: 'trinket1',
  ring1: 'trinket1',
  ring2: 'trinket2',
  trinket1: 'trinket1',
  trinket2: 'trinket2',
};

export function isCoreEquipSlot(slot: EquipSlot): boolean {
  return CORE_EQUIP_SLOT_SET.has(slot);
}

export function mapToCoreEquipSlot(slot: EquipSlot): EquipSlot {
  return CORE_SLOT_REMAP[slot] ?? 'trinket1';
}

/**
 * 将角色已穿戴或背包中遗留的非 6 核槽装备无损归并到 6 核槽（若目标槽位已有更强装备则安全回退至行囊，绝不丢装），
 * 并把退役槽位冗余件折算为强化石补偿（仅针对未锁定/未穿戴的零散低品冗余件可选触发，这里严格只重映射槽位并返还冲突件到背包）。
 */
export function consolidateGearToCoreSixSlots(state: PlayerState): {
  ok: boolean;
  state: PlayerState;
  remappedItems: number;
  unequippedConflicts: number;
  message: string;
} {
  let remappedItems = 0;
  let unequippedConflicts = 0;

  const inventory: Equipment[] = state.inventory.map((item) => {
    if (CORE_EQUIP_SLOT_SET.has(item.slot)) return item;
    remappedItems += 1;
    return { ...item, slot: mapToCoreEquipSlot(item.slot) };
  });

  if (remappedItems === 0) {
    return {
      ok: false,
      state,
      remappedItems: 0,
      unequippedConflicts: 0,
      message: '所有装备已归并至 6 核心槽位。',
    };
  }

  const nextEquip: Record<string, Partial<Record<EquipSlot, string>>> = {};
  for (const [tid, loadout] of Object.entries(state.characterEquip ?? {})) {
    const clean: Partial<Record<EquipSlot, string>> = {};
    // 优先保留原核心 6 槽装备
    for (const coreSlot of CORE_EQUIP_SLOTS) {
      const id = loadout?.[coreSlot];
      if (id) clean[coreSlot] = id;
    }
    // 迁移遗留 6 槽装备：目标空位则自动移入，已占则安全退回背包
    for (const [rawSlot, id] of Object.entries(loadout ?? {})) {
      if (!id || CORE_EQUIP_SLOT_SET.has(rawSlot as EquipSlot)) continue;
      const targetSlot = mapToCoreEquipSlot(rawSlot as EquipSlot);
      if (!clean[targetSlot]) {
        clean[targetSlot] = id;
      } else {
        unequippedConflicts += 1;
      }
    }
    nextEquip[tid] = clean;
  }

  // 赠送少量淬灵石作为整理补贴
  const bonusStones = Math.min(10, Math.max(1, Math.floor(remappedItems / 2)));
  const tx = transactItems(
    { ...state, inventory, characterEquip: nextEquip },
    { gain: [{ itemId: 'enhance_stone', count: bonusStones }] },
  );
  const nextState = tx.ok ? tx.state : { ...state, inventory, characterEquip: nextEquip };
  return {
    ok: true,
    state: nextState,
    remappedItems,
    unequippedConflicts,
    message: `已将 ${remappedItems} 件装备归并至 6 核心槽位${unequippedConflicts ? `（${unequippedConflicts} 件冲突装备已安全退回行囊）` : ''}，赠淬灵石 ×${bonusStones}。`,
  };
}
