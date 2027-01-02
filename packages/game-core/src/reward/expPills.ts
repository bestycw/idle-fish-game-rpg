import {
  breakthroughLabel,
  ensureRoster,
  expToNextLevel,
  getProgress,
  grantCharacterExpAndLevel,
  isOwned,
  maxUnlockedCultivationNodes,
  realmStartLevel,
  syncRosterResonance,
} from '../character/growth.js';
import { grantCrossedMilestones } from '../character/milestones.js';
import { checkOverLevelSecrets } from '../chapter/daoOpen.js';
import { grantItem } from '../items/grants.js';
import type { PlayerState, Rng } from '../shared/types.js';

export type ExpPillTier = 1 | 2 | 3 | 4;

export interface ExpPillDef {
  id: string;
  tier: ExpPillTier;
  /** 低级保底经验（兼容前 15 级精准开荒曲线） */
  exp: number;
  /** V22.1 双轨丹效比例：高阶千级下锚定当前级所需经验，永不贬值 */
  levelRatio: number;
}

/** 低 → 特；伙伴页优先消耗低档（保底 + 当前级比例双轨制；高阶丹炼制单草效率严格更优，无负收益陷阱） */
export const EXP_PILL_DEFS: readonly ExpPillDef[] = [
  { id: 'exp_pill_1', tier: 1, exp: 25, levelRatio: 0.25 },
  { id: 'exp_pill_2', tier: 2, exp: 80, levelRatio: 0.9 },
  { id: 'exp_pill_3', tier: 3, exp: 240, levelRatio: 1.5 },
  { id: 'exp_pill_4', tier: 4, exp: 600, levelRatio: 3.4 },
] as const;

export const EXP_PILL_IDS = EXP_PILL_DEFS.map((d) => d.id);

export function getExpPillDef(itemId: string): ExpPillDef | undefined {
  return EXP_PILL_DEFS.find((d) => d.id === itemId);
}

/**
 * V22.1 双轨培元丹效：max(保底经验, ceil(当前级所需经验 × 丹阶比例))
 * - 全等级段采用 Math.ceil 向上取整，杜绝 1 点经验尾差引发的 4 丹/5 丹抖动！
 * - 小丹恒定 ≤4 颗升 1 级、中丹≈90%级、大丹=1颗稳升1.5级、特级丹=1颗连升3.4级！
 */
export function effectivePillExp(itemId: string, level: number, breakthroughTier?: number): number {
  const def = getExpPillDef(itemId);
  if (!def) return 0;
  const stepExp = expToNextLevel(level, breakthroughTier);
  return Math.max(def.exp, Math.ceil(stepExp * def.levelRatio));
}

/** 按境界/等级选择对应品阶培元丹 ID 与中文名（挂靠 realmLadder 唯一真源：化神/金丹/开光/炼气筑基） */
export function realmExpPillFor(tier: number, level: number): { id: string; label: string } {
  if (tier >= 6 || level >= realmStartLevel(6)) return { id: 'exp_pill_4', label: '特级培元丹' };
  if (tier >= 4 || level >= realmStartLevel(4)) return { id: 'exp_pill_3', label: '大培元丹' };
  if (tier >= 2 || level >= realmStartLevel(2)) return { id: 'exp_pill_2', label: '中培元丹' };
  return { id: 'exp_pill_1', label: '小培元丹' };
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

/** 背包内全部经验丹按当前主角境界/等级折合的总经验 */
export function totalExpFromPills(state: PlayerState): number {
  const hero = getProgress(state, 'hero');
  let pool = 0;
  for (const pill of EXP_PILL_DEFS) {
    pool += materialCount(state, pill.id) * effectivePillExp(pill.id, hero.level, hero.breakthroughTier);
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

/**
 * 精准预演：按低档优先逐级吃丹，同步更新当前等级下的双轨丹效，
 * 保证 preview / maxAffordable / levelUpWithExpPills 三处口径 100% 严丝合缝。
 */
function simulatePillPlan(
  state: PlayerState,
  targetLevels: number,
): {
  levelsAchieved: number;
  pillsUsed: Record<string, number>;
  totalExpGained: number;
  finalLevel: number;
  finalExp: number;
} {
  const hero = getProgress(state, 'hero');
  const stock: Record<string, number> = {};
  for (const pill of EXP_PILL_DEFS) {
    stock[pill.id] = materialCount(state, pill.id);
  }
  const pillsUsed: Record<string, number> = {};
  let lv = hero.level;
  let exp = hero.exp;
  const tier = hero.breakthroughTier;
  let totalExpGained = 0;
  let levelsAchieved = 0;
  const cap = Math.max(1, Math.min(500, Math.floor(targetLevels)));

  while (levelsAchieved < cap) {
    let stepNeed = expToNextLevel(lv, tier);
    while (exp >= stepNeed && levelsAchieved < cap) {
      exp -= stepNeed;
      lv += 1;
      levelsAchieved += 1;
      stepNeed = expToNextLevel(lv, tier);
    }
    if (levelsAchieved >= cap) break;

    let rem = stepNeed - exp;
    let pickedAny = false;
    for (const pill of EXP_PILL_DEFS) {
      if (rem <= 0) break;
      const have = stock[pill.id] ?? 0;
      if (have <= 0) continue;
      const unitExp = effectivePillExp(pill.id, lv, tier);
      if (unitExp <= 0) continue;
      const take = Math.min(have, Math.ceil(rem / unitExp));
      stock[pill.id] = have - take;
      pillsUsed[pill.id] = (pillsUsed[pill.id] ?? 0) + take;
      const delta = take * unitExp;
      exp += delta;
      totalExpGained += delta;
      rem = Math.max(0, rem - delta);
      pickedAny = true;
    }
    if (!pickedAny) break;
    while (exp >= expToNextLevel(lv, tier)) {
      exp -= expToNextLevel(lv, tier);
      lv += 1;
      levelsAchieved += 1;
    }
    if (rem > 0) break;
  }

  return { levelsAchieved, pillsUsed, totalExpGained, finalLevel: lv, finalExp: exp };
}

/** 计算当前背包经验丹最多能连升多少级（供 UI「满」一键连升使用） */
export function maxAffordablePillLevels(state: PlayerState, _templateId: string): number {
  return simulatePillPlan(state, 500).levelsAchieved;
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
  const need = expNeededForLevels(s, anchorId, want);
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

  const plan = simulatePillPlan(s, want);
  const usedEntries = Object.entries(plan.pillsUsed).filter(([, c]) => c > 0);
  if (usedEntries.length === 0 || plan.totalExpGained <= 0) {
    return { ok: false, message: '培元丹不足，可探秘境或收洞府灵脉获取。' };
  }

  let next = s;
  for (const [pillId, take] of usedEntries) {
    const spent = spendMaterial(next, pillId, take);
    if (!spent) return { ok: false, message: '培元丹数量变动，请重试。' };
    next = spent;
  }

  const heroBefore = getProgress(s, anchorId);
  const unlockedBefore = maxUnlockedCultivationNodes(heroBefore.level, heroBefore.breakthroughTier);
  const usedTotalCount = usedEntries.reduce((sum, [, c]) => sum + c, 0);
  const leveled = grantCharacterExpAndLevel(next, anchorId, plan.totalExpGained);
  const syncedState = checkOverLevelSecrets(
    syncRosterResonance({
      ...leveled.state,
      expPillsUsed: (leveled.state.expPillsUsed ?? 0) + usedTotalCount,
    }),
  );
  const ms = grantCrossedMilestones(s, syncedState);
  const finalState = ms.state;
  const after = getProgress(finalState, templateId);
  const heroAfter = getProgress(finalState, anchorId);
  const unlockedAfter = maxUnlockedCultivationNodes(heroAfter.level, heroAfter.breakthroughTier);
  const unlockBit =
    unlockedAfter > unlockedBefore && (heroAfter.cultivationNodes ?? 0) < unlockedAfter
      ? ` · ✦ 已启${breakthroughLabel(heroAfter.breakthroughTier)}${(heroAfter.cultivationNodes ?? 0) + 1}重脉门，可周天吐纳！`
      : '';
  const PILL_LABEL: Record<string, string> = {
    exp_pill_1: '小培元丹',
    exp_pill_2: '中培元丹',
    exp_pill_3: '大培元丹',
    exp_pill_4: '特级培元丹',
  };
  const usedLine = EXP_PILL_DEFS.filter((d) => (plan.pillsUsed[d.id] ?? 0) > 0)
    .map((d) => `${PILL_LABEL[d.id] ?? '培元丹'}×${plan.pillsUsed[d.id]}`)
    .join(' ');
  const baseMsg =
    leveled.levelsGained > 0
      ? `全队共升至 Lv.${after.level}${usedLine ? `（${usedLine}）` : ''}${unlockBit}`
      : `已服用培元丹，全队经验 +${plan.totalExpGained}`;
  return {
    ok: true,
    state: finalState,
    message: ms.note ? `${baseMsg} · ${ms.note}` : baseMsg,
    levelsGained: leveled.levelsGained,
    pillsUsed: plan.pillsUsed,
  };
}

export function previewPillLevelUp(
  state: PlayerState,
  templateId: string,
  levels: number,
): {
  ready: boolean;
  actualLevels: number;
  pillsNeeded: number;
  pillsUsed: Record<string, number>;
  costLine: string;
  effectLine: string;
  needExp: number;
  haveExpFromPills: number;
} {
  const anchor = getProgress(state, 'hero');
  const progress = getProgress(state, templateId);
  const lvBase = Math.max(anchor.level, progress.level);
  const target = Math.max(1, Math.min(500, Math.floor(levels)));
  const needExp = expNeededForLevels(state, 'hero', target);
  const pool = totalExpFromPills(state);
  const plan = simulatePillPlan(state, target);
  const ready = needExp > 0 && plan.levelsAchieved >= target;
  const actualLevels = ready ? plan.levelsAchieved : target;
  // 精确计算升 target 级所需丹药颗数（持有不足时也按当境主力丹品推算需几颗，杜绝前端出现「余3丹·不足」却不说需几丹！）
  const usedCount = Object.values(plan.pillsUsed).reduce((sum, c) => sum + c, 0);
  let pillsNeeded = usedCount;
  if (!ready && needExp > 0) {
    const primaryPill = realmExpPillFor(anchor.breakthroughTier, anchor.level);
    const heldFirst = EXP_PILL_DEFS.find((d) => materialCount(state, d.id) > 0);
    const refId = heldFirst?.id ?? primaryPill.id;
    const unitExp = Math.max(1, effectivePillExp(refId, anchor.level, anchor.breakthroughTier));
    pillsNeeded = Math.max(1, Math.ceil(needExp / unitExp));
  }
  const PILL_LABEL: Record<string, string> = {
    exp_pill_1: '小培元丹',
    exp_pill_2: '中培元丹',
    exp_pill_3: '大培元丹',
    exp_pill_4: '特级培元丹',
  };
  const usedDetail = EXP_PILL_DEFS.filter((d) => (plan.pillsUsed[d.id] ?? 0) > 0)
    .map((d) => `${PILL_LABEL[d.id]}×${plan.pillsUsed[d.id]}`)
    .join(' + ');
  return {
    ready,
    actualLevels,
    pillsNeeded,
    pillsUsed: plan.pillsUsed,
    costLine: ready && usedDetail ? `消耗 ${usedDetail}（需经验 ${needExp}）` : `需约 ${pillsNeeded} 颗培元丹（需经验 ${needExp} · 现有丹药约 ${pool}）`,
    effectLine: `Lv.${lvBase} → Lv.${lvBase + actualLevels}`,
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
