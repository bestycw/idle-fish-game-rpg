/**
 * 装备分解：灵石 / 淬灵石 / 洗练砂 / T4 石。拆骨看当前角色的 T3。
 */
import type { Equipment, PlayerState, Rarity, Rng } from '../shared/types.js';
import { artOn } from '../traits/shadows.js';
import { createRng } from '../shared/rng.js';
import { tItem } from '../items/locale.js';
import { MORPH_STONE_DEFS } from './morphs.js';
import { characterHasT3, isItemWorn } from './loadout.js';
import { isWeaponSpiritSource } from './weaponSpirit.js';
import { runEconomyTransactHooks } from '../plugins/lifecycleHooks.js';

export interface DisassembleResult {
  gold: number;
  stones: number;
  gem?: string;
  dust?: number;
  morphStone?: string;
  fragments?: number;
}

function rollReward(item: Equipment, rng: Rng, extraStone: boolean): DisassembleResult {
  const rarity: Rarity = item.rarity;
  const enhanceStones = Math.floor((item.enhanceLevel ?? 0) * 0.8);
  let gold = 0;
  let stones = enhanceStones;
  let gem: string | undefined;
  let dust: number | undefined;
  let morphStone: string | undefined;

  switch (rarity) {
    case 'common':
      gold = rng.int(10, 20);
      break;
    case 'uncommon':
      gold = rng.int(30, 50);
      if (rng.next() < 0.5) stones += 1;
      break;
    case 'rare':
      gold = rng.int(80, 120);
      stones += rng.int(1, 2);
      dust = 1;
      break;
    case 'epic':
      gold = rng.int(150, 200);
      stones += rng.int(2, 3);
      if (rng.next() < 0.1) gem = 'gem_atk';
      break;
    case 'legendary':
      gold = rng.int(300, 380);
      stones += 4;
      morphStone = rng.pick(MORPH_STONE_DEFS).id;
      break;
  }
  if (extraStone) stones += 1;
  return { gold, stones, gem, dust, morphStone };
}

/** 单件和批量使用同一份掉落判定。批量按背包顺序逐件推进种子。 */
export function disassemblyYield(item: Equipment, seed: number, extraStone = false): DisassembleResult {
  const reward: DisassembleResult = item.scavenged
    ? { gold: 0, stones: Math.floor((item.enhanceLevel ?? 0) * .8) }
    : rollReward(item, createRng(seed + item.id.length * 13), extraStone);
  reward.fragments = item.scavenged || item.id.startsWith('kit_') || item.id.startsWith('sample_')
    ? 0 : ({ common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5 } as const)[item.rarity];
  return reward;
}

export function tryDisassemble(
  state: PlayerState,
  itemId: string,
  templateId?: string,
): { ok: boolean; state: PlayerState; message: string; reward?: DisassembleResult } {
  if (state.battleSession?.phase === 'running' || state.battleSession?.repeatRemaining)
    return { ok: false, state, message: '请先完成当前战斗或连刷，再分解。' };
  const item = state.inventory.find((e) => e.id === itemId);
  if (!item) return { ok: false, state, message: '物品不存在' };
  if (state.pendingReroll?.itemId === itemId) return { ok: false, state, message: '请先确认这件装备的洗练结果。' };
  if (isWeaponSpiritSource(state, itemId)) return { ok: false, state, message: '该武器正被影铸或镜饵引用，请先解除相关配置。' };
  if (artOn(state,itemId)) return { ok: false, state, message: '请先解除装备赋予。' };
  if (item.favorite) return { ok: false, state, message: '该装备已收藏保护，请先取消收藏。' };
  if (isItemWorn(state, itemId)) return { ok: false, state, message: '该装备已穿戴，请先卸下' };

  const extraStone = Boolean(templateId && characterHasT3(state, templateId, 'fx_disassemble'));
  const reward = disassemblyYield(item, state.seed, extraStone);

  const newState: PlayerState = {
    ...state,
    gold: state.gold + reward.gold,
    enhanceStones: (state.enhanceStones ?? 0) + reward.stones,
    inventory: state.inventory.filter((e) => e.id !== itemId),
    seed: state.seed + 1,
    equipmentFragments: (state.equipmentFragments ?? 0) + (reward.fragments ?? 0),
  };

  if (reward.gem) {
    const gems = (newState.gems ?? []).map(gem => ({ ...gem }));
    const existing = gems.find((g) => g.gemId === reward.gem);
    if (existing) existing.count += 1;
    else gems.push({ gemId: reward.gem, count: 1 });
    newState.gems = gems;
  }
  if (reward.dust) {
    newState.rerollDust = (newState.rerollDust ?? 0) + reward.dust;
  }
  if (reward.morphStone) {
    newState.morphStones = [...(newState.morphStones ?? []), reward.morphStone];
  }

  const extras: string[] = [];
  if (reward.fragments) extras.push(`装备碎片×${reward.fragments}`);
  if (reward.dust) extras.push(`${tItem('reroll_dust')}×${reward.dust}`);
  if (reward.gem) extras.push('宝石×1');
  if (reward.morphStone) extras.push('形态石×1');

  const gainEntries: { itemId: string; count: number }[] = [];
  if (reward.gold > 0) gainEntries.push({ itemId: 'gold', count: reward.gold });
  if (reward.stones > 0) gainEntries.push({ itemId: 'enhance_stone', count: reward.stones });
  if ((reward.fragments ?? 0) > 0) gainEntries.push({ itemId: 'equipment_fragments', count: reward.fragments! });
  if ((reward.dust ?? 0) > 0) gainEntries.push({ itemId: 'reroll_dust', count: reward.dust! });
  if (reward.gem) gainEntries.push({ itemId: reward.gem, count: 1 });
  if (reward.morphStone) gainEntries.push({ itemId: reward.morphStone, count: 1 });
  if (gainEntries.length > 0) {
    runEconomyTransactHooks({ before: state, after: newState, cost: [], gain: gainEntries });
  }

  return {
    ok: true,
    state: newState,
    message: item.scavenged ? `已分解拾遗装备${reward.stones ? `，返还强化投入：${reward.stones}${tItem('enhance_stone')}` : '，无材料收益'}。`
      : `分解获得：${reward.gold}${tItem('gold')} + ${reward.stones}${tItem('enhance_stone')}${extras.length ? ` + ${extras.join(' + ')}` : ''}`,
    reward,
  };
}
