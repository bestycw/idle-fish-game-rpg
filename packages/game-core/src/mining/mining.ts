/**
 * 挖矿系统：每日 5 次，消耗体力 6/次。
 * 主产：淬灵石。副产：宝石（概率，受气运影响）。
 */
import type { PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { characterHasT3, deployedHasT3 } from '../equipment/loadout.js';
import { tItem } from '../items/locale.js';
import { grantItems } from '../items/grants.js';
import { getStaminaView, syncStamina } from '../stamina/stamina.js';
import { hasDiscoveredSpiritOre, SPIRIT_ORE_ID } from '../equipment/weaponSpirit.js';

export const MINE_STAMINA_COST = 6;
export const MINE_DAILY_LIMIT = 5;
export const SPIRIT_ORE_CHANCE = 0.08;

export interface MineDef {
  id: string;
  name: string;
  /** 章节解锁要求 */
  unlockChapter: number;
  /** 强化石产量 [min, max] */
  stoneRange: [number, number];
  /** 宝石池 */
  gemPool: string[];
  /** 基础宝石概率 */
  gemBaseChance: number;
  hasSpiritOre?: boolean;
}

export const MINE_DEFS: MineDef[] = [
  {
    id: 'mine_iron',
    name: '铁矿',
    unlockChapter: 0,
    stoneRange: [1, 2],
    gemPool: ['gem_def', 'gem_hp', 'gem_res'],
    gemBaseChance: 0.15,
  },
  {
    id: 'mine_spirit',
    hasSpiritOre: true,
    name: '灵矿',
    unlockChapter: 2,
    stoneRange: [1, 2],
    gemPool: ['gem_atk', 'gem_crit', 'gem_pen'],
    gemBaseChance: 0.15,
  },
  {
    id: 'mine_secret',
    hasSpiritOre: true,
    name: '秘矿',
    unlockChapter: 4,
    stoneRange: [2, 3],
    gemPool: ['gem_mastery', 'gem_tenacity', 'gem_atk', 'gem_def', 'gem_res', 'gem_hp', 'gem_crit', 'gem_pen'],
    gemBaseChance: 0.20,
  },
];

export function getAvailableMines(chapterCleared: number): MineDef[] {
  return MINE_DEFS.filter((m) => chapterCleared >= m.unlockChapter);
}

function todayString(now = Date.now()): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getMineCount(state: PlayerState, now = Date.now()): number {
  const today = todayString(now);
  if (state.mineDay !== today) return 0;
  return state.mineCountToday ?? 0;
}

function getMineLimit(state: PlayerState): number {
  return MINE_DAILY_LIMIT + (state.mineExtraLimit ?? 0);
}

export function canMine(state: PlayerState): boolean {
  return !state.battleSession && getMineCount(state) < getMineLimit(state) && getStaminaView(state).current >= MINE_STAMINA_COST;
}

export interface MineResult {
  ok: boolean;
  state: PlayerState;
  stones: number;
  gem?: string;
  spiritOre?: boolean;
  message: string;
}

export function doMine(state: PlayerState, mineId: string, templateId?: string, now = Date.now()): MineResult {
  if (state.battleSession || !Number.isSafeInteger(now) || now <= 0)
    return { ok: false, state, stones: 0, message: '请先完成战斗与结算，或校准设备时间。' };
  const mine = MINE_DEFS.find((m) => m.id === mineId);
  if (!mine) return { ok: false, state, stones: 0, message: '矿脉不存在' };
  if (state.chapterCleared < mine.unlockChapter) {
    return { ok: false, state, stones: 0, message: '未解锁该矿脉' };
  }
  const ready = syncStamina(state, now);
  if (ready.stamina < MINE_STAMINA_COST) {
    return { ok: false, state, stones: 0, message: '体力不足' };
  }
  const today = todayString(now);
  const count = state.mineDay === today ? (state.mineCountToday ?? 0) : 0;
  const limit = getMineLimit(state);
  if (count >= limit) {
    return { ok: false, state, stones: 0, message: '今日挖矿次数已满' };
  }

  const rng = createRng(state.seed + count * 7 + mineId.length);
  const stones = rng.int(mine.stoneRange[0], mine.stoneRange[1]);

  const fortunePct = 0;
  const probe =
    templateId != null
      ? characterHasT3(state, templateId, 'fx_mine_gem')
      : deployedHasT3(state, 'fx_mine_gem');
  const actualGemChance = mine.gemBaseChance * (1 + fortunePct * 0.8) * (probe ? 1.25 : 1);
  let gem: string | undefined;
  if (rng.next() < actualGemChance && mine.gemPool.length > 0) {
    gem = rng.pick(mine.gemPool);
  }
  // 保底只把首次未命中改为命中，不额外发一块，也不跳过原随机判定。
  const spiritOre = !!mine.hasSpiritOre && (rng.next() < SPIRIT_ORE_CHANCE || !hasDiscoveredSpiritOre(state));

  const baseNext: PlayerState = {
    ...ready,
    stamina: ready.stamina - MINE_STAMINA_COST,
    mineCountToday: count + 1,
    mineDay: today,
    ...(mine.hasSpiritOre && { spiritOreDiscoveryClaimed: true }),
    seed: state.seed + 1,
  };
  const grants = [
    { itemId: 'enhance_stone', count: stones },
    ...(gem ? [{ itemId: gem, count: 1 }] : []),
    ...(spiritOre ? [{ itemId: SPIRIT_ORE_ID, count: 1 }] : []),
  ];
  const granted = grantItems(baseNext, grants);
  const next = granted.ok ? granted.state : baseNext;

  return {
    ok: true,
    state: next,
    stones,
    gem,
    spiritOre,
    message: `获得${tItem('enhance_stone')}×${stones}${gem ? ` + 宝石` : ''}${spiritOre ? ' · 发现留影矿' : ''}`,
  };
}

/** 一次操作按单次规则逐笔执行，日额度、体力、宝石概率和种子推进均保持一致。 */
export function mineBatchPreview(state: PlayerState, mineId: string, now = Date.now()) {
  const mine = getAvailableMines(state.chapterCleared).find(row => row.id === mineId);
  const remaining = Math.max(0, getMineLimit(state) - getMineCount(state, now));
  const affordable = Math.floor(getStaminaView(state, now).current / MINE_STAMINA_COST);
  const count = !state.battleSession && mine && Number.isSafeInteger(remaining) && Number.isSafeInteger(affordable)
    ? Math.min(remaining, affordable) : 0;
  return { count, cost: count * MINE_STAMINA_COST, remaining };
}

export function doMineBatch(state: PlayerState, mineId: string, count: number, now = Date.now()) {
  const plan = mineBatchPreview(state, mineId, now);
  if (!Number.isSafeInteger(count) || count < 1 || count > plan.count)
    return { ok: false, state, stones: 0, gems: [] as string[], message: '矿脉、体力或剩余采集次数已变化。' };
  let next = state, stones = 0, spiritOres = 0;
  const gems: string[] = [];
  for (let index = 0; index < count; index++) {
    const result = doMine(next, mineId, undefined, now);
    if (!result.ok) return { ok: false, state, stones: 0, gems: [] as string[], message: result.message };
    next = result.state; stones += result.stones;
    spiritOres += Number(Boolean(result.spiritOre));
    if (result.gem) gems.push(result.gem);
  }
  return { ok: true, state: next, stones, gems, spiritOres,
    message: `采矿${count}次 · ${tItem('enhance_stone')} +${stones}${gems.length ? ` · 宝石 +${gems.length}` : ''}${spiritOres ? ` · 留影矿 +${spiritOres}` : ''} · 体力 −${count * MINE_STAMINA_COST}` };
}
