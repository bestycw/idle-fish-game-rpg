import {
  ensureRoster,
  expToNextLevel,
  getProgress,
  grantCharacterExpAndLevel,
  isOwned,
  syncRosterResonance,
} from '../character/growth.js';
import { checkOverLevelSecrets } from '../chapter/daoOpen.js';
import { grantItem } from '../items/grants.js';
import type { PlayerState, Rng } from '../shared/types.js';

export type ExpPillTier = 1 | 2 | 3 | 4;

export interface ExpPillDef {
  id: string;
  tier: ExpPillTier;
  /** 服用后立刻获得的经验（匹配千级无限升级曲线） */
  exp: number;
}

/** 低 → 特；伙伴页优先消耗低档 */
export const EXP_PILL_DEFS: readonly ExpPillDef[] = [
  { id: 'exp_pill_1', tier: 1, exp: 25 },
  { id: 'exp_pill_2', tier: 2, exp: 80 },
  { id: 'exp_pill_3', tier: 3, exp: 220 },
  { id: 'exp_pill_4', tier: 4, exp: 600 },
] as const;

export const EXP_PILL_IDS = EXP_PILL_DEFS.map((d) => d.id);

export function getExpPillDef(itemId: string): ExpPillDef | undefined {
  return EXP_PILL_DEFS.find((d) => d.id === itemId);
}

export function materialCount(state: PlayerState, itemId: string): number {
  return Math.max(0, state.materials?.[itemId] ?? 0);
}

function spendMaterial(state: PlayerState, itemId: string, count: number): PlayerState | null {
  const have = materialCount(state, itemId);
  if (count <= 0) return state;
  if (have < count) return null;
  const materials = { ...(state.materials ?? {}) };
  const left = have - count;
  if (left <= 0) delete materials[itemId];
  else materials[itemId] = left;
  return { ...state, materials };
}

/** 背包内全部经验丹折合总经验 */
export function totalExpFromPills(state: PlayerState): number {
  let pool = 0;
  for (const pill of EXP_PILL_DEFS) {
    pool += materialCount(state, pill.id) * pill.exp;
  }
  return pool;
}

/** 升 `levels` 级所需总经验（无限升级：不再受境界上限卡死！） */
export function expNeededForLevels(state: PlayerState, templateId: string, levels: number): number {
  const progress = getProgress(state, templateId);
  const n = Math.max(0, Math.min(2000, Math.floor(levels)));
  let need = 0;
  let lv = progress.level;
  let exp = progress.exp;
  const tier = progress.breakthroughTier;
  for (let i = 0; i < n; i += 1) {
    const step = expToNextLevel(lv, tier);
    need += Math.max(0, step - exp);
    exp = 0;
    lv += 1;
  }
  return need;
}

/** 计算当前背包经验丹最多能连升多少级（供 UI「满」一键连升使用） */
export function maxAffordablePillLevels(state: PlayerState, templateId: string): number {
  const progress = getProgress(state, templateId);
  let pool = totalExpFromPills(state);
  if (pool <= 0) return 0;
  let gained = 0;
  let lv = progress.level;
  let exp = progress.exp;
  const tier = progress.breakthroughTier;
  while (gained < 500) {
    const step = expToNextLevel(lv, tier);
    const need = Math.max(0, step - exp);
    if (pool < need) break;
    pool -= need;
    exp = 0;
    lv += 1;
    gained += 1;
  }
  return gained;
}

export type LevelWithPillsResult =
  | { ok: true; state: PlayerState; message: string; levelsGained: number; pillsUsed: Record<string, number> }
  | { ok: false; message: string };

/**
 * 用低档优先的经验丹升指定级数（支持 1 / 10 / 满，永不卡境界上限；1-① 道脉共鸣自动同步全队等级！）
 */
export function levelUpWithExpPills(
  state: PlayerState,
  templateId: string,
  levels: number,
): LevelWithPillsResult {
  const s = ensureRoster(state);
  if (!isOwned(s, templateId)) {
    return { ok: false, message: '尚未拥有该角色。' };
  }
  const want = Math.max(1, Math.min(500, Math.floor(levels)));
  // 1-① 道脉共鸣：以主角为核心道脉注灵，再共鸣全队
  const anchorId = 'hero';
  let need = expNeededForLevels(s, anchorId, want);
  if (need <= 0) {
    const leveled = grantCharacterExpAndLevel(s, anchorId, 0);
    const synced = checkOverLevelSecrets(syncRosterResonance(leveled.state));
    return {
      ok: true,
      state: synced,
      message: `升级至 Lv ${getProgress(synced, templateId).level}`,
      levelsGained: leveled.levelsGained,
      pillsUsed: {},
    };
  }

  let next = s;
  const pillsUsed: Record<string, number> = {};
  let gained = 0;

  for (const pill of EXP_PILL_DEFS) {
    if (need <= 0) break;
    const have = materialCount(next, pill.id);
    if (have <= 0) continue;
    const take = Math.min(have, Math.ceil(need / pill.exp));
    const spent = spendMaterial(next, pill.id, take);
    if (!spent) continue;
    next = spent;
    pillsUsed[pill.id] = (pillsUsed[pill.id] ?? 0) + take;
    const delta = take * pill.exp;
    gained += delta;
    need = Math.max(0, need - delta);
  }

  if (gained <= 0) {
    return { ok: false, message: '经验丹不足。去秘境或洞府摸鱼积累培元丹吧。' };
  }

  const leveled = grantCharacterExpAndLevel(next, anchorId, gained);
  const finalState = checkOverLevelSecrets(syncRosterResonance(leveled.state));
  const after = getProgress(finalState, templateId);
  const usedLine = EXP_PILL_DEFS.filter((d) => (pillsUsed[d.id] ?? 0) > 0)
    .map((d) => `${d.id.replace('exp_pill_', 'T')}×${pillsUsed[d.id]}`)
    .join(' ');
  return {
    ok: true,
    state: finalState,
    message:
      leveled.levelsGained > 0
        ? `道脉共鸣升至 Lv.${after.level}${usedLine ? `（${usedLine}）` : ''}`
        : `已服用培元丹，经验 +${gained}`,
    levelsGained: leveled.levelsGained,
    pillsUsed,
  };
}

export function previewPillLevelUp(
  state: PlayerState,
  templateId: string,
  levels: number,
): { ready: boolean; costLine: string; effectLine: string; needExp: number; haveExpFromPills: number } {
  const anchor = getProgress(state, 'hero');
  const progress = getProgress(state, templateId);
  const lvBase = Math.max(anchor.level, progress.level);
  const target = Math.max(1, Math.min(500, Math.floor(levels)));
  const needExp = expNeededForLevels(state, 'hero', target);
  const pool = totalExpFromPills(state);
  return {
    ready: pool >= needExp && needExp > 0,
    costLine: `需经验 ${needExp} · 丹药约 ${pool}`,
    effectLine: `Lv.${lvBase} → Lv.${lvBase + target}`,
    needExp,
    haveExpFromPills: pool,
  };
}

/**
 * 非必掉经验丹。章越高档位权重越大。
 * @returns 掉落件数（0 = 未掉）
 */
export function rollExpPillDrop(
  rng: Rng,
  chapterCleared: number,
): { itemId: string; count: number } | null {
  const ch = Math.max(0, chapterCleared);
  const chance = Math.min(0.32, 0.14 + ch * 0.018);
  if (rng.next() >= chance) return null;

  const w1 = Math.max(8, 40 - ch * 3);
  const w2 = 12 + ch * 4;
  const w3 = ch >= 2 ? 4 + (ch - 2) * 3 : 0;
  const w4 = ch >= 5 ? 1 + (ch - 5) : 0;
  const weights = [
    { id: 'exp_pill_1', w: w1 },
    { id: 'exp_pill_2', w: w2 },
    { id: 'exp_pill_3', w: w3 },
    { id: 'exp_pill_4', w: w4 },
  ].filter((r) => r.w > 0);
  const total = weights.reduce((s, r) => s + r.w, 0);
  let roll = rng.int(1, total);
  for (const row of weights) {
    roll -= row.w;
    if (roll <= 0) return { itemId: row.id, count: 1 };
  }
  return { itemId: 'exp_pill_1', count: 1 };
}

export function grantExpPillDrop(
  state: PlayerState,
  drop: { itemId: string; count: number } | null,
): PlayerState {
  if (!drop) return state;
  const r = grantItem(state, drop.itemId, drop.count);
  return r.ok ? r.state : state;
}
