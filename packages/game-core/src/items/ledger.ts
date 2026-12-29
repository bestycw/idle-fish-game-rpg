import type { PlayerState } from '../shared/types.js';
import { itemCount } from './counts.js';
import { grantItem } from './grants.js';
import { getItemDef, listItemDefs } from './registry.js';
import { runEconomyTransactHooks } from '../plugins/lifecycleHooks.js';

export interface ItemStack {
  itemId: string;
  count: number;
}

export type LedgerResult =
  | { ok: true; state: PlayerState }
  | { ok: false; state: PlayerState; message: string; missingItemId?: string };

export interface TransactItemsOptions {
  cost?: readonly ItemStack[];
  gain?: readonly ItemStack[];
  allowDisabled?: boolean;
}

function isValidNonNegativeInt(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 0;
}

function aggregateStacks(stacks: readonly ItemStack[]): { ok: true; entries: ItemStack[] } | { ok: false; message: string } {
  const totals = new Map<string, number>();
  for (const row of stacks) {
    if (!row || typeof row.itemId !== 'string' || !isValidNonNegativeInt(row.count)) {
      return { ok: false, message: `非法物品数量：${row?.itemId ?? 'unknown'}` };
    }
    if (row.count === 0) continue;
    const sum = (totals.get(row.itemId) ?? 0) + row.count;
    if (!Number.isSafeInteger(sum)) {
      return { ok: false, message: `物品数量溢出：${row.itemId}` };
    }
    totals.set(row.itemId, sum);
  }
  return {
    ok: true,
    entries: [...totals.entries()].map(([itemId, count]) => ({ itemId, count })),
  };
}

/** 统一读取任意可堆叠物品余额（屏蔽底层多字段历史存储）。 */
export function getItemCount(state: PlayerState, itemId: string): number {
  const count = itemCount(state, itemId);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

/** 检查玩家是否同时满足全部扣费项（自动合并重复 itemId）。 */
export function hasItems(state: PlayerState, costs: readonly ItemStack[]): boolean {
  const agg = aggregateStacks(costs);
  if (!agg.ok) return false;
  return agg.entries.every(({ itemId, count }) => {
    const def = getItemDef(itemId);
    if (!def || def.storage.type === 'character_exp') return false;
    return getItemCount(state, itemId) >= count;
  });
}

function deductValidatedItem(state: PlayerState, itemId: string, count: number): PlayerState {
  const def = getItemDef(itemId)!;
  switch (def.storage.type) {
    case 'gold':
      return { ...state, gold: state.gold - count };
    case 'currency': {
      const key = def.storage.key;
      return {
        ...state,
        currencies: {
          ...state.currencies,
          [key]: (state.currencies?.[key] ?? 0) - count,
        },
      };
    }
    case 'equipment_fragments':
      return { ...state, equipmentFragments: (state.equipmentFragments ?? 0) - count };
    case 'enhance_stones':
      return { ...state, enhanceStones: (state.enhanceStones ?? 0) - count };
    case 'reroll_dust':
      return { ...state, rerollDust: (state.rerollDust ?? 0) - count };
    case 'gem': {
      const gemId = def.storage.gemId;
      const gems = (state.gems ?? [])
        .map((g) => (g.gemId === gemId ? { ...g, count: g.count - count } : g))
        .filter((g) => g.count > 0);
      return { ...state, gems };
    }
    case 'morph_stone': {
      let remaining = count;
      const morphStones = (state.morphStones ?? []).filter((id) => {
        if (id === itemId && remaining > 0) {
          remaining -= 1;
          return false;
        }
        return true;
      });
      return { ...state, morphStones };
    }
    case 'materials': {
      const materials = { ...(state.materials ?? {}) };
      const left = (materials[itemId] ?? 0) - count;
      if (left <= 0) delete materials[itemId];
      else materials[itemId] = left;
      return { ...state, materials };
    }
    case 'character_exp':
      return state;
  }
}

/** 原子扣减单项物品；数量非法或余额不足时原样返回 state。 */
export function spendItem(
  state: PlayerState,
  itemId: string,
  count: number,
  opts?: { allowDisabled?: boolean },
): LedgerResult {
  return spendItems(state, [{ itemId, count }], opts);
}

/** 原子扣减多项物品：任一项不足或非法则整笔回滚，绝不产生负余额或部分扣费。 */
export function spendItems(
  state: PlayerState,
  costs: readonly ItemStack[],
  opts?: { allowDisabled?: boolean },
): LedgerResult {
  const agg = aggregateStacks(costs);
  if (!agg.ok) return { ok: false, state, message: agg.message };

  for (const { itemId, count } of agg.entries) {
    const def = getItemDef(itemId);
    if (!def) return { ok: false, state, message: `未知物品：${itemId}`, missingItemId: itemId };
    if (!def.enabled && !opts?.allowDisabled) {
      return { ok: false, state, message: `物品未开放：${itemId}`, missingItemId: itemId };
    }
    if (def.storage.type === 'character_exp') {
      return { ok: false, state, message: `不可扣减角色历练：${itemId}`, missingItemId: itemId };
    }
    const owned = getItemCount(state, itemId);
    if (owned < count) {
      return { ok: false, state, message: `资源不足：${itemId}`, missingItemId: itemId };
    }
  }

  let next = state;
  for (const { itemId, count } of agg.entries) {
    next = deductValidatedItem(next, itemId, count);
  }
  return { ok: true, state: next };
}

/**
 * 原子经济交易（先全量校验扣费项与发放项，再执行先扣后发）。
 * 任何一项失败均完整回滚，返回原 state 引用。
 */
export function transactItems(state: PlayerState, options: TransactItemsOptions): LedgerResult {
  const costAgg = aggregateStacks(options.cost ?? []);
  if (!costAgg.ok) return { ok: false, state, message: costAgg.message };
  const gainAgg = aggregateStacks(options.gain ?? []);
  if (!gainAgg.ok) return { ok: false, state, message: gainAgg.message };

  // 先预检所有 gain 定义合法，避免扣完费才发现发放项非法
  for (const { itemId, count } of gainAgg.entries) {
    const def = getItemDef(itemId);
    if (!def) return { ok: false, state, message: `未知发放物品：${itemId}` };
    if (!def.enabled && !options.allowDisabled) {
      return { ok: false, state, message: `发放物品未开放：${itemId}` };
    }
    if (def.storage.type === 'character_exp') {
      return { ok: false, state, message: `原子交易不支持直接发放角色历练：${itemId}` };
    }
    const current = getItemCount(state, itemId);
    if (!Number.isSafeInteger(current + count)) {
      return { ok: false, state, message: `物品余额溢出：${itemId}` };
    }
  }

  const spent = spendItems(state, costAgg.entries, { allowDisabled: options.allowDisabled });
  if (!spent.ok) return spent;

  let next = spent.state;
  for (const { itemId, count } of gainAgg.entries) {
    const granted = grantItem(next, itemId, count, { allowDisabled: options.allowDisabled });
    if (!granted.ok) return { ok: false, state, message: granted.message };
    next = granted.state;
  }
  runEconomyTransactHooks({
    before: state,
    after: next,
    cost: costAgg.entries,
    gain: gainAgg.entries,
  });
  return { ok: true, state: next };
}

/** 统一快照导出：所有启用的非零堆叠资源汇总视图（供经济仿真审计与 UI 统一消费）。 */
export function snapshotWallet(state: PlayerState): Record<string, number> {
  const wallet: Record<string, number> = {};
  for (const def of listItemDefs({ enabledOnly: true })) {
    if (def.storage.type === 'character_exp') continue;
    const count = getItemCount(state, def.id);
    if (count > 0) wallet[def.id] = count;
  }
  return wallet;
}
