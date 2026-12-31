import type { PlayerState } from '../shared/types.js';
import { getProgress, grantCharacterExpAndLevel, syncRosterResonance } from '../character/growth.js';
import { checkOverLevelSecrets } from '../chapter/daoOpen.js';
import { transactItems } from '../items/ledger.js';
import { effectivePillExp, expNeededForLevels, levelUpWithExpPills, materialCount } from './expPills.js';

import { GATHER_MILESTONES, HERB_ID, normalizeGathering } from './gathering.js';
export { HERB_ID } from './gathering.js';
export const HERBS_PER_WIN = 1;
export const HERBS_PER_PILL = 2;
export const BREW_PILL_ID = 'exp_pill_1';
export const ADVANCED_PILL_ID = 'exp_pill_2';
type Recipe = typeof BREW_PILL_ID | typeof ADVANCED_PILL_ID;

export function brewPreview(state: PlayerState, id: Recipe = BREW_PILL_ID) {
  const herbs = materialCount(state, HERB_ID);
  const stock = materialCount(state, id);
  const unitCost = id === ADVANCED_PILL_ID ? 6 : HERBS_PER_PILL;
  const unlocked = id === BREW_PILL_ID || (normalizeGathering(state.gathering)?.hours ?? 0) >= GATHER_MILESTONES[1];
  const count = unlocked && Number.isSafeInteger(herbs) ? Math.floor(herbs / unitCost) : 0;
  const hero = getProgress(state, 'hero');
  return { herbs, stock, count, cost: count * unitCost, unitCost, unlocked, exp: effectivePillExp(id, hero.level, hero.breakthroughTier) };
}

/** 工坊显式选择历练丹才消耗该档；无限升级下不再被境界上限拦住。 */
export function takeAdvancedPill(state: PlayerState, id: string): PlayerState {
  const member = state.roster[id];
  const { stock, exp, unlocked } = brewPreview(state, ADVANCED_PILL_ID);
  if (!unlocked || !Number.isSafeInteger(stock) || !stock || state.battleSession || !member?.owned) return state;
  const materials = { ...state.materials };
  if (stock === 1) delete materials[ADVANCED_PILL_ID];
  else materials[ADVANCED_PILL_ID] = stock - 1;
  const leveled = grantCharacterExpAndLevel({ ...state, materials }, 'hero', exp).state;
  return checkOverLevelSecrets(syncRosterResonance(leveled));
}

/** 明确选择炼服一份。先用库存，只有确实能服用时才允许扣制作材料。 */
export function brewAndTakeAdvanced(state: PlayerState, id: string): PlayerState {
  if (state.battleSession) return state;
  const plan = brewPreview(state, ADVANCED_PILL_ID);
  if (plan.stock > 0) return takeAdvancedPill(state, id);
  if (plan.stock !== 0 || !plan.count) return state;
  const prepared = brewPills(state, 1, ADVANCED_PILL_ID);
  if (!prepared.ok) return state;
  const next = takeAdvancedPill(prepared.state, id);
  return next === prepared.state ? state : next;
}

/** 按预览的份数一次结清，材料不足时不部分制作，也不推进掉落种子。 */
export function brewPills(state: PlayerState, count: number, id: Recipe = BREW_PILL_ID) {
  if (id !== BREW_PILL_ID && id !== ADVANCED_PILL_ID) return { ok: false, state };
  const preview = brewPreview(state, id);
  if (state.battleSession || !Number.isSafeInteger(count) || count < 1 || count > preview.count ||
    !Number.isSafeInteger(preview.stock + count)) return { ok: false, state };
  const result = transactItems(state, {
    cost: [{ itemId: HERB_ID, count: count * preview.unitCost }],
    gain: [{ itemId: id, count }],
  });
  return result.ok ? result : { ok: false, state };
}

/** 只用最低档成药和草药补足下一级。材料不够时不消耗，也不借用高级丹。 */
export function pillStepPreview(state: PlayerState, id: string) {
  const progress = state.roster[id];
  if (!progress?.owned || state.battleSession) return null;
  const { stock, herbs, exp } = brewPreview(state);
  const need = expNeededForLevels(state, id, 1);
  if (need <= 0 || !Number.isSafeInteger(stock) || !Number.isSafeInteger(herbs)) return null;
  const total = Math.ceil(need / exp);
  const pills = Math.min(total, stock);
  const brew = total - pills;
  const cost = brew * HERBS_PER_PILL;
  return { level: progress.level, pills, brew, cost, missing: Math.max(0, cost - herbs) };
}

export function takePillStep(state: PlayerState, id: string) {
  const plan = pillStepPreview(state, id);
  if (!plan || plan.missing) return { ok: false, state };
  const prepared = plan.brew ? brewPills(state, plan.brew) : { ok: true, state };
  if (!prepared.ok) return { ok: false, state };
  const result = levelUpWithExpPills(prepared.state, id, 1);
  if (!result.ok || !result.levelsGained || result.pillsUsed[BREW_PILL_ID] !== plan.pills + plan.brew ||
      Object.keys(result.pillsUsed).length !== 1) return { ok: false, state };
  return { ok: true, state: result.state };
}

export const EXPEDITION_ALCHEMY_RECIPES = {
  cons_battle_rations: {
    name: '调息丹',
    cost: [{ itemId: HERB_ID, count: 2 }],
    blurb: '秘境战间服用，全队回复 35% 生命',
  },
  cons_encounter_charm: {
    name: '引魔香',
    cost: [{ itemId: HERB_ID, count: 2 }, { itemId: 'gold', count: 15 }],
    blurb: '秘境投入后奇物掉率额外 +25%',
  },
  cons_wudao_tea: {
    name: '悟道茶',
    cost: [{ itemId: HERB_ID, count: 3 }, { itemId: 'gold', count: 10 }],
    blurb: '秘境重窥岔路并 +2 心境值',
  },
} as const;

export type ExpeditionConsumableRecipeId = keyof typeof EXPEDITION_ALCHEMY_RECIPES;

/** 洞府炼制秘境策略消耗品（统一走原子账本 transactItems）。 */
export function brewExpeditionConsumable(
  state: PlayerState,
  recipeId: ExpeditionConsumableRecipeId,
  count = 1,
): { ok: boolean; state: PlayerState; message: string } {
  if (state.battleSession || !Number.isSafeInteger(count) || count < 1) {
    return { ok: false, state, message: '当前无法炼制。' };
  }
  const recipe = EXPEDITION_ALCHEMY_RECIPES[recipeId];
  if (!recipe) return { ok: false, state, message: '未知秘境丹方。' };
  const cost = recipe.cost.map((c) => ({ itemId: c.itemId, count: c.count * count }));
  const tx = transactItems(state, { cost, gain: [{ itemId: recipeId, count }] });
  if (!tx.ok) return { ok: false, state, message: '灵草或灵石不足。' };
  return { ok: true, state: tx.state, message: `已炼成${recipe.name} ×${count}。` };
}
