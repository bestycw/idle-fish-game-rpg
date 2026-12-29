import type { PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { listRandomT3ForSlot, getT3Def } from './catalog/t3.js';
import { isNamedGear } from './sourceLoot.js';
import { tItem } from '../items/locale.js';

const REFORGE_STONE_COST = 8;
const REFORGE_GOLD_COST = 800;

export function canReforgeT3(
  state: PlayerState,
  itemId: string,
): { ok: boolean; message?: string } {
  if (state.battleSession) return { ok: false, message: '请先完成战斗与结算，再重铸。' };
  const item = state.inventory.find((e) => e.id === itemId);
  if (!item) return { ok: false, message: '物品不存在' };
  if (!item.effectAffixId) return { ok: false, message: '该装备没有T3效果' };
  if (getT3Def(item.effectAffixId)?.sourceOnly) return { ok: false, message: '来源限定的高阶器纹不能通用重铸。' };
  if (isNamedGear(item)) return { ok: false, message: '命名特色装备的固定特技不能通用重铸。' };
  if (item.rarity === 'common' || item.rarity === 'uncommon')
    return { ok: false, message: '低品级特色底材的招牌效果不能重铸。' };
  if ((state.enhanceStones ?? 0) < REFORGE_STONE_COST)
    return { ok: false, message: `${tItem('enhance_stone')}不足（需要${REFORGE_STONE_COST}）` };
  if (state.gold < REFORGE_GOLD_COST)
    return { ok: false, message: `${tItem('gold')}不足（需要${REFORGE_GOLD_COST}）` };
  return { ok: true };
}

export function reforgeT3(
  state: PlayerState,
  itemId: string,
): { ok: boolean; state: PlayerState; message: string } {
  if (state.battleSession) return { ok: false, state, message: '请先完成战斗与结算，再重铸。' };
  const item = state.inventory.find((e) => e.id === itemId);
  if (!item) return { ok: false, state, message: '物品不存在' };
  if (!item.effectAffixId) return { ok: false, state, message: '该装备没有T3效果' };
  if (getT3Def(item.effectAffixId)?.sourceOnly) return { ok: false, state, message: '来源限定的高阶器纹不能通用重铸。' };
  if (isNamedGear(item)) return { ok: false, state, message: '命名特色装备的固定特技不能通用重铸。' };
  if (item.rarity === 'common' || item.rarity === 'uncommon')
    return { ok: false, state, message: '低品级特色底材的招牌效果不能重铸。' };
  if ((state.enhanceStones ?? 0) < REFORGE_STONE_COST)
    return { ok: false, state, message: `${tItem('enhance_stone')}不足` };
  if (state.gold < REFORGE_GOLD_COST) return { ok: false, state, message: `${tItem('gold')}不足` };

  const pool = listRandomT3ForSlot(item.slot).filter((d) => d.id !== item.effectAffixId);
  if (pool.length === 0) return { ok: false, state, message: '效果池太小，无法重铸' };

  const rng = createRng(state.seed + state.inventory.length * 17);
  const next = rng.pick(pool);
  const oldName = getT3Def(item.effectAffixId)?.name ?? item.effectAffixId;

  return {
    ok: true,
    state: {
      ...state,
      inventory: state.inventory.map((e) =>
        e.id === itemId ? { ...e, effectAffixId: next.id } : e,
      ),
      enhanceStones: (state.enhanceStones ?? 0) - REFORGE_STONE_COST,
      gold: state.gold - REFORGE_GOLD_COST,
      seed: state.seed + 1,
    },
    message: `重铸成功：${oldName} → ${next.name}`,
  };
}
