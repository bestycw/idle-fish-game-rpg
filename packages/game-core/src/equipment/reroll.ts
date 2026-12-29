import type { AffixInstance, ConditionAffix, Equipment, PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { rerollAffixLine, rerollConditionLine, rerollRareLine } from './generate.js';
import { tItem } from '../items/locale.js';

const REROLL_STONE_COST = 1;

export { REROLL_STONE_COST };

export type RerollLayer = 'random' | 'condition' | 'rare';
export type PendingReroll = { itemId: string; layer: RerollLayer; index: number; previous: AffixInstance | ConditionAffix };

function lineAt(item: Equipment, layer: RerollLayer, index: number) {
  return (layer === 'random' ? item.affixes : layer === 'condition' ? item.conditions : item.rareAffixes)?.[index];
}

export function normalizePendingReroll(value: PendingReroll | undefined, inventory: Equipment[]): PendingReroll | undefined {
  if (!value || !['random', 'condition', 'rare'].includes(value.layer) || !Number.isSafeInteger(value.index) || value.index < 0) return;
  const item = inventory.find(item => item.id === value.itemId), old = value.previous;
  if (!item || !lineAt(item, value.layer, value.index) || !old || typeof old.defId !== 'string' ||
    typeof old.name !== 'string' || !Number.isFinite(old.value) ||
    (old.min != null && !Number.isFinite(old.min)) || (old.max != null && !Number.isFinite(old.max))) return;
  if (value.layer === 'condition' ? !('min' in old && 'max' in old) : !('stat' in old)) return;
  return { itemId: value.itemId, layer: value.layer, index: value.index, previous: { ...old } };
}

function replaceItem(state: PlayerState, item: Equipment): PlayerState {
  return {
    ...state,
    inventory: state.inventory.map((e) => (e.id === item.id ? item : e)),
    enhanceStones: (state.enhanceStones ?? 0) - REROLL_STONE_COST,
    seed: state.seed + 1,
  };
}

export function rerollEquipmentLine(
  state: PlayerState,
  itemId: string,
  layer: RerollLayer,
  index: number,
): { ok: boolean; state: PlayerState; message: string } {
  if (state.battleSession || state.pendingReroll) return { ok: false, state, message: '请先完成战斗结算或确认上一次洗练。' };
  if (!['random', 'condition', 'rare'].includes(layer) || !Number.isSafeInteger(index) || index < 0)
    return { ok: false, state, message: '无效的洗练行。' };
  const item = state.inventory.find((e) => e.id === itemId);
  if (!item) return { ok: false, state, message: '物品不存在' };
  if (!Number.isSafeInteger(state.enhanceStones ?? 0) || (state.enhanceStones ?? 0) < REROLL_STONE_COST) {
    return { ok: false, state, message: `${tItem('enhance_stone')}不足` };
  }
  const rng = createRng(state.seed + index * 31 + layer.length);

  if (layer === 'random') {
    const locked = item.rerollAffixIndex;
    if (locked != null && locked !== index) {
      return { ok: false, state, message: '该件已锁定另一条随机词' };
    }
    const next = rerollAffixLine(rng, item, index);
    if (!next) return { ok: false, state, message: '没有这条随机词' };
    const affixes = item.affixes.map((a, i) => (i === index ? next : a));
    return {
      ok: true,
      state: replaceItem(state, { ...item, affixes, rerollAffixIndex: index }),
      message: `洗练：${next.name} ${next.value}`,
    };
  }

  if (layer === 'condition') {
    const locked = item.rerollConditionIndex;
    if (locked != null && locked !== index) {
      return { ok: false, state, message: '该件已锁定另一条条件词' };
    }
    const next = rerollConditionLine(rng, item, index);
    if (!next) return { ok: false, state, message: '没有这条条件词' };
    const conditions = (item.conditions ?? []).map((c, i) => (i === index ? next : c));
    return {
      ok: true,
      state: replaceItem(state, { ...item, conditions, rerollConditionIndex: index }),
      message: `洗练：${next.name}`,
    };
  }

  const next = rerollRareLine(rng, item, index);
  if (!next) return { ok: false, state, message: '没有这条稀有词' };
  const rareAffixes = (item.rareAffixes ?? []).map((a, i) => (i === index ? next : a));
  return {
    ok: true,
    state: replaceItem(state, { ...item, rareAffixes }),
    message: `洗练：${next.name}`,
  };
}

/** 付费时立即保存新结果与旧行。刷新不会退费或重抽，旧行选择仍保留。 */
export function beginRerollChoice(state: PlayerState, itemId: string, layer: RerollLayer, index: number) {
  const item = state.inventory.find(row => row.id === itemId);
  const previous = item && lineAt(item, layer, index);
  const result = rerollEquipmentLine(state, itemId, layer, index);
  if (!result.ok || !previous) return result;
  return { ...result, state: { ...result.state, pendingReroll: { itemId, layer, index, previous: { ...previous } } } };
}

export function resolveRerollChoice(state: PlayerState, keep: 'old' | 'new') {
  const pending = normalizePendingReroll(state.pendingReroll, state.inventory);
  if (state.battleSession || !pending || !['old', 'new'].includes(keep)) return { ok: false, state, message: '无法确认洗练，请检查装备或战斗状态。' };
  const key = pending.layer === 'random' ? 'affixes' : pending.layer === 'condition' ? 'conditions' : 'rareAffixes';
  const inventory = keep === 'new' ? state.inventory : state.inventory.map(item => item.id !== pending.itemId ? item :
    { ...item, [key]: item[key]!.map((line, index) => index === pending.index ? { ...pending.previous } : line) });
  return { ok: true, state: { ...state, inventory, pendingReroll: undefined },
    message: keep === 'old' ? '已保留原词条，本次洗练材料已消耗，洗练行保持锁定。' : '已采用新词条。' };
}
