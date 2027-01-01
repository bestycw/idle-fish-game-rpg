import { getProgress } from '../character/growth.js';
import { EQUIP_SLOTS } from '../shared/types.js';
import { assignedArts } from '../traits/shadows.js';
import type { Equipment, EquipSlot, PlayerState } from '../shared/types.js';
import { characterPower } from './power.js';
import { markItemSeen } from './unseen.js';
import { canWearEquipment, unavailableEquipment } from './wear.js';
import { activeEquipmentBuildKeys, equipmentContextState } from './buildSafety.js';

export { generateEquipment, createEquipmentId } from './generate.js';
export type { GenerateEquipmentOptions } from './generate.js';
export {
  applyBonusesToUnit,
  emptyBonuses,
  equippedItems,
  itemBonuses,
  sumEquipmentBonuses,
} from './bonuses.js';
export type { EquipmentBonuses } from './bonuses.js';
export { canWearEquipment, wearBlockedReason } from './wear.js';

export function equipItem(state: PlayerState, itemId: string, templateId: string): PlayerState {
  if (!templateId) return state;
  const item = state.inventory.find((e) => e.id === itemId);
  if (!item) return state;
  if (!EQUIP_SLOTS.includes(item.slot)) return state;

  const progress = getProgress(state, templateId);
  if (!canWearEquipment(item, progress.breakthroughTier, progress.level)) return state;
  if (unavailableEquipment(state, [templateId]).has(itemId)) return state;
  const charEquip = { ...(state.characterEquip ?? {}) };
  const slots = { ...(charEquip[templateId] ?? {}) };
  const replacedId = slots[item.slot];
  slots[item.slot] = item.id;
  charEquip[templateId] = slots;
  let next: PlayerState = { ...state, characterEquip: charEquip };
  next = markItemSeen(next, item.id);
  if (replacedId) next = markItemSeen(next, replacedId);
  return next;
}

export function unequipSlot(state: PlayerState, slot: EquipSlot, templateId: string): PlayerState {
  if (!templateId) return state;
  const charEquip = { ...(state.characterEquip ?? {}) };
  const slots = { ...(charEquip[templateId] ?? {}) };
  if (!slots[slot]) return state;
  const removedId = slots[slot]!;
  delete slots[slot];
  charEquip[templateId] = slots;
  return markItemSeen({ ...state, characterEquip: charEquip }, removedId);
}

export function itemsForSlot(
  state: PlayerState,
  slot: EquipSlot,
  /** 传入时排除其他角色已穿的同槽装备 */
  templateId?: string,
): Equipment[] {
  const base = state.inventory.filter((e) => e.slot === slot);
  if (!templateId) return base;
  const taken = unavailableEquipment(state, [templateId]);
  return base.filter((e) => !taken.has(e.id));
}

/** 不写存档：按槽位预览穿上 / 卸下后的人物状态。 */
export function previewLoadout(
  state: PlayerState,
  templateId: string,
  patch: Partial<Record<EquipSlot, string | null>>,
): PlayerState {
  const slots: Partial<Record<EquipSlot, string>> = {
    ...(state.characterEquip?.[templateId] ?? {}),
  };
  for (const slot of EQUIP_SLOTS) {
    if (!(slot in patch)) continue;
    const id = patch[slot];
    if (id == null) delete slots[slot];
    else slots[slot] = id;
  }
  return {
    ...state,
    characterEquip: { ...(state.characterEquip ?? {}), [templateId]: slots },
  };
}

export type AutoEquipBestResult = {
  state: PlayerState;
  changed: number;
};

/**
 * 逐槽比较当前角色全身参考分，不是全局最优或胜率预测。
 * 不抢装、不破坏已生效器纹和套装；换打法请手动比较。
 */
export function autoEquipBest(state: PlayerState, templateId: string, candidatesOnly?: ReadonlySet<string>): AutoEquipBestResult {
  if (!state.roster?.[templateId]?.owned) return { state, changed: 0 };
  const progress = getProgress(state, templateId);
  const taken = unavailableEquipment(state, [templateId]);
  const mine: Partial<Record<EquipSlot, string>> = { ...(state.characterEquip?.[templateId] ?? {}) };
  let changed = 0;
  const seenTouches: string[] = [];
  const bound = new Set(assignedArts(state).map(a=>a.id));

  for (const slot of EQUIP_SLOTS) {
    if (mine[slot]) {
      if (bound.has(mine[slot])) continue;
      const worn = state.inventory.find(item => item.id === mine[slot]);
      if (worn && (worn.ruleId || worn.inheritance || candidatesOnly && (worn.favorite || worn.enhanceLevel > 0))) continue;
    }
    const candidates = state.inventory.filter(
      (e) => e.slot === slot && !bound.has(e.id) &&
        (!candidatesOnly || candidatesOnly.has(e.id)) && !taken.has(e.id) && canWearEquipment(e, progress.breakthroughTier, progress.level),
    );
    if (candidates.length === 0) continue;
    const current = equipmentContextState({ ...state, characterEquip: { ...state.characterEquip, [templateId]: mine } }, templateId);
    const protectedKeys = activeEquipmentBuildKeys(current, templateId);
    let bestId = mine[slot];
    let bestScore = characterPower(current, templateId);
    for (const item of candidates) {
      if (item.id === mine[slot]) continue;
      const candidate = previewLoadout({ ...current, inventory: [...current.inventory.filter(existing => existing.id !== item.id), item] },
        templateId, { [slot]: item.id });
      const candidateKeys = activeEquipmentBuildKeys(candidate, templateId);
      if ([...protectedKeys].some(key => !candidateKeys.has(key))) continue;
      const score = characterPower(candidate, templateId);
      if (score > bestScore) { bestScore = score; bestId = item.id; }
    }
    if (bestId && mine[slot] !== bestId) {
      if (mine[slot]) seenTouches.push(mine[slot]!);
      seenTouches.push(bestId);
      mine[slot] = bestId;
      changed++;
    }
  }

  if (changed === 0) return { state, changed: 0 };
  let next: PlayerState = {
    ...state,
    characterEquip: { ...(state.characterEquip ?? {}), [templateId]: mine },
  };
  for (const touchedId of seenTouches) next = markItemSeen(next, touchedId);
  return {
    state: next,
    changed,
  };
}
