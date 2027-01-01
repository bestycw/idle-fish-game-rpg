import {
  RARITY_LABELS,
  type CharacterProgress,
  type PlayerCurrencies,
  type PlayerState,
  type SkillDef,
  type UnitTemplate,
} from '../shared/types.js';
import {
  breakthroughLabel,
  effectiveLevelForStats,
  isMaxRealm,
  LEVEL_CAP_BY_TIER,
  MAX_TOTAL_FOUNDATION_PCT,
  minBreakthroughLevel,
  overLevelCount,
  overLevelFoundationGain,
  realmLevelSpan,
  realmStartLevel,
} from './breakthroughDisplay.js';
import { listBreakthroughPerks } from './breakthroughPerks.js';
import {
  accumulateSkillMods,
  emptySkillMods,
  summarizeStarEffect,
  type SkillGrowthMods,
  type StarNodeEffect,
  type StarRatingStat,
} from './starTypes.js';
import {
  IDENTITY_CLIMAX_STAR,
  IDENTITY_PICK_STAR,
  MAX_STAR,
  climaxBranchId,
  getStarBranches,
  identityChoice,
  isBranchStar,
  listIdentityTracks,
  maxStarForRarity,
  resolveStarNode,
  unlockedStarNodes,
} from './starTracks.js';
import {
  composeSkillFor,
  type SkillComposeContext,
} from './skillCompose.js';
import { resolveStarterCompanionId, STARTER_OWNED_IDS } from './starterRoster.js';
import { getTemplate, UNIT_TEMPLATES } from './templates.js';
import { grantCrossedMilestones } from './milestones.js';
import { checkOverLevelSecrets } from '../chapter/daoOpen.js';

export {
  breakthroughLabel,
  nextBreakthroughLabel,
  BREAKTHROUGH_LABELS,
  LEGACY_LEVEL_CAP_BY_TIER,
  LEVEL_CAP_BY_TIER,
  MAX_SINGLE_REALM_FOUNDATION_PCT,
  MAX_TOTAL_FOUNDATION_PCT,
  REALM_LADDER,
  clampRealmTier,
  effectiveLevelForStats,
  isMaxRealm,
  mapLevelToLegacyLevel,
  maxRealmTier,
  migrateLegacyRealmTier,
  migrateLevelV21ToV22,
  minBreakthroughLevel,
  overLevelCount,
  overLevelFoundationGain,
  realmLevelSpan,
  realmStartLevel,
} from './breakthroughDisplay.js';
export type { EffectiveLevelProfile, RealmDef } from './breakthroughDisplay.js';
export {
  listBreakthroughPerks,
  nextBreakthroughPerk,
  listNextBreakthroughPerks,
  BREAKTHROUGH_OVERRIDES,
  ROLE_BREAKTHROUGH_LADDERS,
} from './breakthroughPerks.js';
export {
  IDENTITY_CLIMAX_STAR,
  IDENTITY_PICK_STAR,
  MAX_STAR,
  MAX_STAR_BY_RARITY,
  maxStarForRarity,
  SHARED_STAR_NODES,
  STAR_OVERRIDES,
  climaxBranchId,
  getStarBranches,
  identityChoice,
  isBranchStar,
  listIdentityTracks,
  branchChoiceForStar,
  registerStarTrack,
  resolveStarNode,
  unlockedStarNodes,
} from './starTracks.js';
export { ABILITY_ATOMS } from './abilityAtoms.js';
export { ROLE_STAR_LADDERS, roleStarNode } from './roleStarTracks.js';

/** 该卡可玩星级上限（按模板稀有度） */
export function maxStarForTemplate(templateId: string): number {
  const t = getTemplate(templateId);
  if (!t) return MAX_STAR;
  return maxStarForRarity(t.rarity);
}
export type { StarNodeDef, StarNodeEffect, SkillGrowthMods } from './starTypes.js';
export {
  proseSkillEffect,
  proseSkillEffectDelta,
  summarizeApplyStatus,
  summarizeSkillEffect,
  summarizeStarEffect,
} from './starTypes.js';
export {
  composeSkill,
  composeSkillFor,
  listSkillModifiers,
  skillDiffLines,
  type SkillComposeContext,
  type SkillModifier,
  type SkillModifierSource,
} from './skillCompose.js';

export { STARTER_OWNED_IDS };

/** 每境小节点数（修为点；满后才能破境） */
export const CULTIVATION_NODES_PER_TIER = 10;

/** 每个已完成小节点折合主属性 */
export const CULTIVATION_NODE_MAIN_PCT = 0.012;

/** 仅第一境的入门成长加速；后续每层仍沿用1.2%。 */
export const CULTIVATION_FIRST_TIER_NODE_MAIN_PCT = 0.04;

export function cultivationNodeMainPct(tier: number): number {
  return tier === 0 ? CULTIVATION_FIRST_TIER_NODE_MAIN_PCT : CULTIVATION_NODE_MAIN_PCT;
}

/** 每破一境的底子（攻防血灵） */
export const REALM_TIER_MAIN_PCT = 0.04;

export function formatMainPct(pct: number): string {
  const n = Math.round(pct * 1000) / 10;
  return Number.isInteger(n) ? `主属性+${n}%` : `主属性+${n}%`;
}

export function levelCapForTier(tier: number): number {
  return minBreakthroughLevel(tier);
}

/**
 * 2-① 合一减负：按角色当前等级自动推算本境已点亮的周天经脉层数（0..10）。
 * - 炼气（1..100）：每 10 级自动亮 1 层（Lv.10=1层 … Lv.60=6层 … Lv.100=10层圆满）
 * - 筑基及以上：按 [realmStartLevel(tier), minBreakthroughLevel(tier)] 等分 10 层
 */
export function autoCultivationNodes(level: number, tier: number): number {
  const lv = Math.max(1, Math.floor(level));
  if (tier <= 0) {
    return Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, Math.floor(lv / 10)));
  }
  const start = realmStartLevel(tier);
  const end = minBreakthroughLevel(tier);
  if (lv >= end) return CULTIVATION_NODES_PER_TIER;
  if (lv <= start) return 0;
  const span = Math.max(1, end - start);
  return Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, Math.floor(((lv - start) / span) * CULTIVATION_NODES_PER_TIER)));
}

/**
 * 无限升级经验曲线（前 15 级精准锚定初入平衡，16 级起平滑开放至数千级 + 压境柔和抑肝）：
 * - Lv.1→2 = 40，Lv.10→11 = 800，Lv.20→21 = 1525，Lv.100→101 = 2965
 * - 超出当前境破境门槛继续压境升级时，经验温和递增（绝不封顶！）
 */
export function expToNextLevel(level: number, breakthroughTier?: number): number {
  const lv = Math.max(1, Math.floor(level));
  let base: number;
  if (lv <= 15) {
    base = Math.max(20, Math.floor(28 * Math.pow(lv, 1.45) + 12));
  } else if (lv <= 100) {
    base = Math.round(1435 + (lv - 15) * 18);
  } else {
    base = Math.round(2965 + (lv - 100) * 32);
  }
  if (breakthroughTier == null) return base;
  const over = overLevelCount(lv, breakthroughTier);
  if (over <= 0) return base;
  const ratio = over / realmLevelSpan(breakthroughTier);
  return Math.max(base, Math.round(base * (1 + 0.55 * Math.pow(ratio, 1.25))));
}

/** 当前境第 nodeIndex 个小节点消耗（nodeIndex 0..9） */
export function cultivationNodeCost(tier: number, nodeIndex: number): number {
  return 12 + tier * 10 + nodeIndex * 5;
}

/** 破境大节点消耗（须小节点已满；约等于本境十层总价的 1.3 倍） */
export function breakthroughCost(tier: number): number {
  let small = 0;
  for (let n = 0; n < CULTIVATION_NODES_PER_TIER; n += 1) {
    small += cultivationNodeCost(tier, n);
  }
  return Math.round(small * 1.3);
}

/** 已完成小节点总数（含往境，严格随当前等级自动同步，杜绝低级虚高重数） */
export function completedCultivationNodes(progress: CharacterProgress): number {
  const tier = Math.max(0, progress.breakthroughTier);
  const nodes = autoCultivationNodes(progress.level, tier);
  return tier * CULTIVATION_NODES_PER_TIER + nodes;
}

export function cultivationMainPct(progress: CharacterProgress): number {
  const total = completedCultivationNodes(progress);
  const firstTierNodes = Math.min(CULTIVATION_NODES_PER_TIER, total);
  return (
    firstTierNodes * CULTIVATION_FIRST_TIER_NODE_MAIN_PCT +
    Math.max(0, total - firstTierNodes) * CULTIVATION_NODE_MAIN_PCT
  );
}

/** 压境破境凝结的永久道基底蕴（独立乘区，硬封顶 MAX_TOTAL_FOUNDATION_PCT） */
export function foundationMainPct(progress: CharacterProgress): number {
  return Math.max(0, Math.min(MAX_TOTAL_FOUNDATION_PCT, progress.foundationPct ?? 0));
}

/**
 * 升到下一星所需同名碎片数（对齐「新的开始」加码，非 1:1）。
 * currentStar: 当前星（0～5）；升到 currentStar+1。
 * 表：★1/2/3 →1 · ★4/5 →2 · ★6 →3（满星共 10 碎片）
 */
export function starShardCost(currentStar: number): number {
  const next = currentStar + 1;
  if (next <= 3) return 1;
  if (next <= 5) return 2;
  return 3;
}

function isStaticOrResolvedStarter(templateId: string, state?: PlayerState): boolean {
  if ((STARTER_OWNED_IDS as readonly string[]).includes(templateId)) return true;
  if (!state) return false;
  const companionId = resolveStarterCompanionId(state.seed, state.starterCompanionId);
  return templateId === companionId;
}

export function defaultProgress(templateId: string, state?: PlayerState): CharacterProgress {
  const starter = isStaticOrResolvedStarter(templateId, state);
  return {
    templateId,
    level: 1,
    exp: 0,
    breakthroughTier: 0,
    cultivationNodes: 0,
    star: 0,
    owned: starter,
    cardShards: 0,
  };
}

export function defaultCurrencies(): PlayerCurrencies {
  return { xiuwei: 0, stardust: 0, ticket: 0 };
}

export function isOwned(state: PlayerState, templateId: string): boolean {
  const p = state.roster?.[templateId];
  if (p?.owned != null) return p.owned;
  return isStaticOrResolvedStarter(templateId, state);
}

export function ensureRoster(state: PlayerState): PlayerState {
  const roster = { ...(state.roster ?? {}) };
  let changed = false;
  for (const t of UNIT_TEMPLATES) {
    const existing = roster[t.id];
    if (!existing) {
      roster[t.id] = defaultProgress(t.id, state);
      changed = true;
      continue;
    }
    let row = existing;
    if (row.owned == null) {
      const starter = isStaticOrResolvedStarter(t.id, state);
      const onField = state.formation?.[t.id] != null;
      row = { ...row, owned: starter || onField || Boolean(t.isHero) };
      changed = true;
    }
    if (row.cardShards == null) {
      row = { ...row, cardShards: 0 };
      changed = true;
    }
    if (row.cultivationNodes == null) {
      row = { ...row, cultivationNodes: 0 };
      changed = true;
    }
    const starCap = maxStarForRarity(t.rarity);
    if ((row.star ?? 0) > starCap) {
      row = { ...row, star: starCap };
      changed = true;
    }
    roster[t.id] = row;
  }
  const currencies = { ...defaultCurrencies(), ...(state.currencies ?? {}) };
  if (currencies.ticket == null) currencies.ticket = 0;
  const currencyMissing =
    state.currencies == null ||
    state.currencies.xiuwei == null ||
    state.currencies.stardust == null ||
    state.currencies.ticket == null;
  const towerFloor = Math.max(1, state.towerFloor ?? 1);
  const towerMissing = state.towerFloor == null || state.towerFloor < 1;
  const gachaPity = Math.max(0, state.gachaPity ?? 0);
  const pityMissing = state.gachaPity == null;
  const chapterCleared = Math.max(0, state.chapterCleared ?? 0);
  const chapterNodeIndex = Math.max(0, state.chapterNodeIndex ?? 0);
  const chapterMissing = state.chapterCleared == null || state.chapterNodeIndex == null;
  // 整档版本由 save/player 管理，补齐名册不能触发旧装备迁移。
  if (
    !changed &&
    !currencyMissing &&
    !towerMissing &&
    !pityMissing &&
    !chapterMissing
  ) {
    return state;
  }
  return {
    ...state,
    roster,
    currencies,
    towerFloor,
    gachaPity,
    chapterCleared,
    chapterNodeIndex,
  };
}

/**
 * 1-① 道脉共鸣：将所有已拥有道友的等级自动同步至主角等级（并自动点亮对应周天经脉），
 * 抽到新绝品伙伴立刻以主角等级出战，彻底消除多角色重复刷级！
 */
export function syncRosterResonance(state: PlayerState): PlayerState {
  const hero = state.roster?.hero;
  if (!hero) return state;
  let heroLv = Math.max(1, Math.floor(hero.level ?? 1));
  let heroExp = Math.max(0, Math.floor(hero.exp ?? 0));
  for (const row of Object.values(state.roster)) {
    if (!row || !row.owned) continue;
    const lv = Math.max(1, Math.floor(row.level ?? 1));
    if (lv > heroLv) {
      heroLv = lv;
      heroExp = Math.max(0, Math.floor(row.exp ?? 0));
    }
  }
  const roster = { ...state.roster };
  let changed = false;
  for (const [id, row] of Object.entries(roster)) {
    if (!row || !row.owned) continue;
    const tier = Math.max(0, row.breakthroughTier ?? 0);
    const nextLv = heroLv;
    const nextExp = id === 'hero' ? heroExp : nextLv === heroLv ? heroExp : (row.exp ?? 0);
    const nextNodes = autoCultivationNodes(nextLv, tier);
    if (nextLv !== row.level || nextExp !== row.exp || nextNodes !== (row.cultivationNodes ?? 0)) {
      roster[id] = { ...row, level: nextLv, exp: nextExp, cultivationNodes: nextNodes };
      changed = true;
    }
  }
  return changed ? { ...state, roster } : state;
}

export function getProgress(state: PlayerState, templateId: string): CharacterProgress {
  const p = state.roster[templateId];
  if (!p) return defaultProgress(templateId, state);
  const base = defaultProgress(templateId, state);
  const owned = p.owned ?? base.owned;
  const heroLevel = Math.max(1, Math.floor(state.roster?.hero?.level ?? 1));
  const rawLevel = Math.max(1, Math.floor(p.level ?? base.level));
  // 1-① 道脉共鸣：已拥有道友实时共享主角等级；2-① 合一：周天经脉严格随等级自动点亮
  const level = owned && templateId !== 'hero' ? Math.max(rawLevel, heroLevel) : rawLevel;
  const tier = Math.max(0, p.breakthroughTier ?? 0);
  const cultivationNodes = autoCultivationNodes(level, tier);
  return {
    ...base,
    ...p,
    level,
    owned,
    cardShards: p.cardShards ?? 0,
    cultivationNodes,
    ...(p.foundationPct ? { foundationPct: p.foundationPct } : {}),
  };
}

export interface DerivedGrowthStats {
  atk: number;
  def: number;
  res: number;
  maxHp: number;
  spd: number;
  critRating: number;
  critDmgRating: number;
  penRating: number;
  masteryRating: number;
  tenacityRating: number;
  fortuneRating: number;
  dodge: number;
  lifesteal: number;
  critResist: number;
  block: number;
  counter: number;
  resilience: number;
  nirvanaHpRatio?: number;
  echo: number;
  thorns: number;
  steal: number;
  finalDmgBonus: number;
  startQiBonus: number;
  qiOnHit: number;
  basicQiBonus: number;
  secondWind: boolean;
  counterFollow: boolean;
  linkHeal: boolean;
  damageSchool: 'phys' | 'spirit';
  followUp?: { chance: number; multiplier?: number };
  skillMods: SkillGrowthMods;
  unlockedLabels: string[];
  breakthroughLabels: string[];
}

function applyEffectToAccum(
  fx: StarNodeEffect,
  acc: {
    mainPct: number;
    lifesteal: number;
    dodge: number;
    block: number;
    counter: number;
    resilience: number;
    nirvanaHpRatio?: number;
    echo: number;
    thorns: number;
    steal: number;
    finalDmgBonus: number;
    critResist: number;
    startQiBonus: number;
    qiOnHit: number;
    basicQiBonus: number;
    secondWind: boolean;
    counterFollow: boolean;
    linkHeal: boolean;
    hpPct: number;
    atkPct: number;
    defPct: number;
    resPct: number;
    spdPct: number;
    ratings: Partial<Record<StarRatingStat, number>>;
    followUp?: DerivedGrowthStats['followUp'];
    skillEffects: StarNodeEffect[];
  },
): void {
  if (fx.kind === 'stat_pct') acc.mainPct += fx.mainPct;
  if (fx.kind === 'rare_stat') {
    if (fx.stat === 'lifesteal') acc.lifesteal += fx.value;
    if (fx.stat === 'dodge') acc.dodge += fx.value;
    if (fx.stat === 'block') acc.block += fx.value;
    if (fx.stat === 'counter') acc.counter += fx.value;
    if (fx.stat === 'resilience') acc.resilience += fx.value;
    if (fx.stat === 'echo') acc.echo += fx.value;
    if (fx.stat === 'thorns') acc.thorns += fx.value;
    if (fx.stat === 'steal') acc.steal += fx.value;
    if (fx.stat === 'critResist') acc.critResist += fx.value;
  }
  if (fx.kind === 'split_stat') {
    if (fx.stat === 'hp') acc.hpPct += fx.pct;
    if (fx.stat === 'atk') acc.atkPct += fx.pct;
    if (fx.stat === 'def') acc.defPct += fx.pct;
    if (fx.stat === 'res') acc.resPct += fx.pct;
    if (fx.stat === 'spd') acc.spdPct += fx.pct;
  }
  if (fx.kind === 'final_dmg') acc.finalDmgBonus += fx.value;
  if (fx.kind === 'qi_passive') {
    acc.startQiBonus += fx.start ?? 0;
    acc.qiOnHit += fx.onHit ?? 0;
    acc.basicQiBonus += fx.basic ?? 0;
  }
  if (fx.kind === 'unit_flag') {
    if (fx.flag === 'secondWind') acc.secondWind = true;
    if (fx.flag === 'counterFollow') acc.counterFollow = true;
    if (fx.flag === 'linkHeal') acc.linkHeal = true;
  }
  if (fx.kind === 'rating') {
    acc.ratings[fx.stat] = (acc.ratings[fx.stat] ?? 0) + fx.value;
  }
  if (fx.kind === 'enable_follow_up') {
    acc.followUp = { chance: fx.chance, multiplier: fx.multiplier };
  }
  if (fx.kind === 'nirvana') {
    acc.nirvanaHpRatio = Math.max(acc.nirvanaHpRatio ?? 0, fx.hpRatio ?? 0.3);
  }
  if (fx.kind === 'skill_mult' || fx.kind === 'qi_cost' || fx.kind === 'status_boost') {
    acc.skillEffects.push(fx);
  }
}

/** 模板底数 × 等级（千级锚定 + 压境对数软曲线）/ 突破 / 升星（装备在外层叠加） */
export function deriveGrowthStats(
  template: UnitTemplate,
  progress: CharacterProgress,
): DerivedGrowthStats {
  const lv = Math.max(1, progress.level);
  const tier = Math.max(0, progress.breakthroughTier);
  const eff = effectiveLevelForStats(lv, tier);
  const effLv = eff.effectiveLevel;
  const levelFactor = (1 + (effLv - 1) * 0.035) * eff.overMainMult;
  // Lv.1 基准测试严格维持 REALM_TIER_MAIN_PCT (0.04)；随等级达破境门槛（Lv.100 筑基起），大境突破真实赋予显著攻防血与身法跃迁
  const breakthroughLvRamp = lv >= 20 ? Math.min(1, (lv - 20) / 80) : 0;
  const tierBonus =
    (1 + tier * REALM_TIER_MAIN_PCT) *
    (tier >= 1 ? 1 + tier * 0.24 * breakthroughLvRamp : 1);
  const cultPct = cultivationMainPct(progress);

  const acc = {
    mainPct: cultPct,
    lifesteal: template.lifesteal ?? 0,
    dodge: template.dodge ?? 0,
    block: template.block ?? 0,
    counter: 0,
    resilience: 0,
    nirvanaHpRatio: undefined as number | undefined,
    echo: 0,
    thorns: 0,
    steal: 0,
    finalDmgBonus: 0,
    critResist: 0,
    startQiBonus: 0,
    qiOnHit: 0,
    basicQiBonus: 0,
    secondWind: false,
    counterFollow: false,
    linkHeal: false,
    hpPct: 0,
    atkPct: 0,
    defPct: 0,
    resPct: 0,
    spdPct: 0,
    ratings: {} as Partial<Record<StarRatingStat, number>>,
    followUp: undefined as DerivedGrowthStats['followUp'],
    skillEffects: [] as StarNodeEffect[],
  };
  const unlockedLabels: string[] = [];
  const breakthroughLabels: string[] = [];

  for (const node of unlockedStarNodes(template.id, progress.star, progress.starBranch)) {
    unlockedLabels.push(node.label);
    for (const fx of node.effects) applyEffectToAccum(fx, acc);
  }

  for (const perk of listBreakthroughPerks(template.id, tier)) {
    breakthroughLabels.push(perk.label);
    for (const fx of perk.effects) applyEffectToAccum(fx, acc);
  }

  const foundationMult = 1 + foundationMainPct(progress);
  const starNonCultPct = acc.mainPct - cultPct;
  const curNodes = autoCultivationNodes(lv, tier);

  // Lv.1~79 保持原始公式（严格兼容低级数值测试）；Lv.80+ 启用指数级境界乘区 + 破境保底后独立叠乘本境十脉，杜绝任何节点被保底锁吞成 +0！
  let scale: number;
  if (tier >= 1 && lv >= 80) {
    const nodePctPerStep = 0.022;
    const rawTierScaleAtZero = (t: number): number => {
      const tEff = effectiveLevelForStats(lv, t);
      const tLvFactor = (1 + (tEff.effectiveLevel - 1) * 0.035) * tEff.overMainMult;
      const tBonus =
        (1 + t * REALM_TIER_MAIN_PCT) *
        (t >= 1 ? Math.pow(1 + 0.26 * breakthroughLvRamp, t) : 1);
      const tZeroCult =
        t === 0
          ? 0
          : CULTIVATION_NODES_PER_TIER * CULTIVATION_FIRST_TIER_NODE_MAIN_PCT +
            Math.max(0, (t - 1) * CULTIVATION_NODES_PER_TIER) * CULTIVATION_NODE_MAIN_PCT;
      return tLvFactor * tBonus * (1 + starNonCultPct + tZeroCult) * foundationMult;
    };

    // t = 0 满十脉的完整倍率
    const t0Eff = effectiveLevelForStats(lv, 0);
    const t0LvFactor = (1 + (t0Eff.effectiveLevel - 1) * 0.035) * t0Eff.overMainMult;
    const t0FullScale =
      t0LvFactor *
      (1 + starNonCultPct + CULTIVATION_NODES_PER_TIER * CULTIVATION_FIRST_TIER_NODE_MAIN_PCT) *
      foundationMult;

    let prevFullScale = t0FullScale;
    let curBaseScale = t0FullScale;
    for (let t = 1; t <= tier; t += 1) {
      let baseT = rawTierScaleAtZero(t);
      if (lv >= minBreakthroughLevel(t - 1)) {
        const floorT = prevFullScale * 1.2;
        if (baseT < floorT) baseT = floorT;
      }
      curBaseScale = baseT;
      prevFullScale = baseT * (1 + CULTIVATION_NODES_PER_TIER * nodePctPerStep);
    }
    scale = curBaseScale * (1 + curNodes * nodePctPerStep);
  } else {
    const starFactor = 1 + acc.mainPct;
    scale = levelFactor * tierBonus * starFactor * foundationMult;
    if (tier > 0 && lv >= minBreakthroughLevel(tier - 1)) {
      const prevEff = effectiveLevelForStats(lv, tier - 1);
      const prevLevelFactor = (1 + (prevEff.effectiveLevel - 1) * 0.035) * prevEff.overMainMult;
      const prevTierBonus =
        (1 + (tier - 1) * REALM_TIER_MAIN_PCT) *
        (tier - 1 >= 1 ? 1 + (tier - 1) * 0.24 * breakthroughLvRamp : 1);
      const prevCult = cultivationMainPct({
        ...progress,
        breakthroughTier: tier - 1,
        cultivationNodes: CULTIVATION_NODES_PER_TIER,
      });
      const prevStarFactor = 1 + (starNonCultPct + prevCult);
      const prevScaleFloor = prevLevelFactor * prevTierBonus * prevStarFactor * foundationMult * 1.045;
      if (scale < prevScaleFloor) scale = prevScaleFloor;
    }
  }

  let spdFactor = (1 + (effLv - 1) * 0.01 + tier * (0.01 + 0.06 * breakthroughLvRamp)) * eff.overSpdMult;
  if (tier > 0 && lv >= minBreakthroughLevel(tier - 1)) {
    const prevEff = effectiveLevelForStats(lv, tier - 1);
    const prevSpdFloor =
      (1 + (prevEff.effectiveLevel - 1) * 0.01 + (tier - 1) * (0.01 + 0.06 * breakthroughLvRamp)) *
      prevEff.overSpdMult *
      (lv >= 80 ? 1.06 : 1);
    if (spdFactor < prevSpdFloor) spdFactor = prevSpdFloor;
  }

  const r = (stat: StarRatingStat) => acc.ratings[stat] ?? 0;
  // 保留 0.1 内部精度（×10 展示口径下精确到个位），彻底杜绝早中期升级出现「攻击 +0」断层，同时与原整点平衡误差 ≤0.5
  const roundTenth = (v: number) => Math.max(1, Math.round(v * 10) / 10);

  return {
    atk: roundTenth(template.baseAtk * scale * (1 + acc.atkPct)),
    def: roundTenth(template.baseDef * scale * (1 + acc.defPct)),
    res: roundTenth(template.baseRes * scale * (1 + acc.resPct)),
    maxHp: roundTenth(template.baseMaxHp * scale * (1 + acc.hpPct)),
    spd: Math.max(
      1,
      Math.round(template.baseSpd * spdFactor * (1 + acc.spdPct)),
    ),
    critRating: template.critRating + Math.floor((effLv - 1) * 0.4) + r('critRating'),
    critDmgRating: template.critDmgRating + Math.floor((effLv - 1) * 0.3) + r('critDmgRating'),
    penRating: template.penRating + Math.floor((effLv - 1) * 0.25) + r('penRating'),
    masteryRating: template.masteryRating + Math.floor((effLv - 1) * 0.35) + r('masteryRating'),
    tenacityRating: template.tenacityRating + Math.floor((effLv - 1) * 0.2) + r('tenacityRating'),
    fortuneRating: template.fortuneRating + r('fortuneRating'),
    dodge: acc.dodge,
    lifesteal: acc.lifesteal,
    critResist: (template.critResist ?? 0) + acc.critResist,
    block: acc.block,
    counter: acc.counter ?? 0,
    resilience: acc.resilience ?? 0,
    nirvanaHpRatio: acc.nirvanaHpRatio,
    echo: acc.echo ?? 0,
    thorns: acc.thorns ?? 0,
    steal: acc.steal ?? 0,
    finalDmgBonus: acc.finalDmgBonus ?? 0,
    startQiBonus: acc.startQiBonus,
    qiOnHit: acc.qiOnHit,
    basicQiBonus: acc.basicQiBonus,
    secondWind: acc.secondWind,
    counterFollow: acc.counterFollow,
    linkHeal: acc.linkHeal,
    damageSchool: template.damageSchool,
    followUp: acc.followUp,
    skillMods: accumulateSkillMods(acc.skillEffects),
    unlockedLabels,
    breakthroughLabels,
  };
}

export type GrowthActionResult =
  | { ok: true; state: PlayerState; message: string; needBranch?: boolean }
  | { ok: false; message: string };

export function tryLevelUp(state: PlayerState, templateId: string): GrowthActionResult {
  const s = ensureRoster(state);
  const targetId = isOwned(s, templateId) ? templateId : 'hero';
  const progress = { ...getProgress(s, targetId) };
  const need = expToNextLevel(progress.level, progress.breakthroughTier);
  if (progress.exp < need) {
    return { ok: false, message: `经验不足（${progress.exp}/${need}）。` };
  }
  progress.exp -= need;
  progress.level += 1;
  progress.cultivationNodes = autoCultivationNodes(progress.level, progress.breakthroughTier);
  const heroProgress =
    targetId === 'hero'
      ? progress
      : {
          ...getProgress(s, 'hero'),
          level: Math.max(getProgress(s, 'hero').level, progress.level),
          exp: progress.exp,
        };
  let next: PlayerState = {
    ...s,
    roster: {
      ...s.roster,
      [targetId]: progress,
      hero: heroProgress,
    },
  };
  next = syncRosterResonance(next);
  const over = overLevelCount(progress.level, progress.breakthroughTier);
  return {
    ok: true,
    state: next,
    message: over > 0 ? `压境升级至 Lv ${progress.level}（夯基 +${over}）` : `升级至 Lv ${progress.level}`,
  };
}

function baseXiuweiForLevel(level: number, tier: number): number {
  const lv = Math.max(1, Math.floor(level));
  // 平滑单调爬坡（无 Lv.15→16 暴跌断崖）：Lv.1..15 为 28 → 84（每级 +4），Lv.16+ 稳定 85 修为/级
  let base = lv <= 15 ? 28 + (lv - 1) * 4 : 85;
  const over = overLevelCount(lv, tier);
  if (over > 0) {
    const pressMult = 1 + 0.35 * (over / realmLevelSpan(tier));
    base = Math.round(base * pressMult);
  }
  return Math.max(10, base);
}

/** 分段线性分摊单日吐纳软衰减（0..400 ×1.0 / 400..1200 ×1.6 / 1200+ ×3.0），杜绝跨档阶跃跳变 */
function proratedDailyXiuweiCost(rawBaseCost: number, alreadySpentToday: number): number {
  let rem = Math.max(0, rawBaseCost);
  let spent = Math.max(0, alreadySpentToday);
  let cost = 0;
  const tiers: readonly [number, number][] = [
    [400, 1.0],
    [1200, 1.6],
    [Infinity, 3.0],
  ];
  for (const [cap, mult] of tiers) {
    if (rem <= 0) break;
    if (spent >= cap) continue;
    const room = cap - spent;
    // 在本档可容纳的“基础修为额度” = room / mult
    const takeBase = Math.min(rem, room / mult);
    const addCost = takeBase * mult;
    cost += addCost;
    spent += addCost;
    rem -= takeBase;
  }
  return Math.max(5, Math.round(cost));
}

export interface XiuweiLevelUpPlan {
  levelsAchieved: number;
  totalCost: number;
  finalLevel: number;
  finalExp: number;
  newNodes: number;
  nextStepCost: number;
}

function simulateXiuweiLevelPlan(
  state: PlayerState,
  targetLevels: number,
  now = Date.now(),
): XiuweiLevelUpPlan {
  const synced = syncRosterResonance(state);
  const hero = getProgress(synced, 'hero');
  const today = new Date(now).toISOString().slice(0, 10);
  let spentToday = synced.xiuweiChannelDay === today ? Math.max(0, synced.xiuweiChanneledToday ?? 0) : 0;
  let have = Math.max(0, synced.currencies?.xiuwei ?? 0);
  let lv = hero.level;
  let exp = hero.exp;
  const tier = hero.breakthroughTier;
  const startNodes = autoCultivationNodes(lv, tier);
  const cap = Math.max(1, Math.min(500, Math.floor(targetLevels)));

  const stepCostOf = (curLv: number, curExp: number, curSpentToday: number): number => {
    const needExp = expToNextLevel(curLv, tier);
    if (needExp > 0 && curExp >= needExp) return 0;
    const remainRatio = needExp > 0 ? Math.max(0.15, Math.min(1, (needExp - curExp) / needExp)) : 1;
    const raw = baseXiuweiForLevel(curLv, tier) * remainRatio;
    return proratedDailyXiuweiCost(raw, curSpentToday);
  };

  let levelsAchieved = 0;
  let totalCost = 0;
  while (levelsAchieved < cap) {
    const needExp = expToNextLevel(lv, tier);
    if (needExp > 0 && exp >= needExp) {
      exp -= needExp;
      lv += 1;
      levelsAchieved += 1;
      continue;
    }
    const c = stepCostOf(lv, exp, spentToday);
    if (have < c) break;
    have -= c;
    totalCost += c;
    spentToday += c;
    lv += 1;
    exp = 0;
    levelsAchieved += 1;
  }

  const nextStepCost = stepCostOf(lv, exp, spentToday);
  return {
    levelsAchieved,
    totalCost,
    finalLevel: lv,
    finalExp: exp,
    newNodes: Math.max(0, autoCultivationNodes(lv, tier) - startNodes),
    nextStepCost,
  };
}

/** 计算当前修为最多可连续周天吐纳升级的级数（供「满」一键吐纳使用） */
export function maxAffordableXiuweiLevels(state: PlayerState, now = Date.now()): number {
  return simulateXiuweiLevelPlan(state, 500, now).levelsAchieved;
}

/** 预览「周天吐纳（耗修为直接升级）」收益（严格同步重数，彻底告别 Lv.4 炼气 10 重） */
export function previewXiuweiLevelUp(
  state: PlayerState,
  levels: number,
  templateId = 'hero',
  now = Date.now(),
): {
  ready: boolean;
  levelsAchieved: number;
  cost: number;
  have: number;
  costLine: string;
  effectLine: string;
  newNodes: number;
  reason: string;
} {
  const hero = getProgress(state, 'hero');
  const want = Math.max(1, Math.min(500, Math.floor(levels)));
  const have = Math.max(0, state.currencies?.xiuwei ?? 0);
  const owned = isOwned(state, templateId);
  if (!owned) {
    return {
      ready: false,
      levelsAchieved: 0,
      cost: 0,
      have,
      costLine: '未获得',
      effectLine: '尚未拥有该角色',
      newNodes: 0,
      reason: '尚未拥有该角色。',
    };
  }
  const plan = simulateXiuweiLevelPlan(state, want, now);
  if (plan.levelsAchieved >= 1) {
    const endLv = hero.level + plan.levelsAchieved;
    const nodeNote =
      plan.newNodes > 0
        ? ` · 点亮${breakthroughLabel(hero.breakthroughTier)}${autoCultivationNodes(endLv, hero.breakthroughTier)}重`
        : '';
    return {
      ready: true,
      levelsAchieved: plan.levelsAchieved,
      cost: plan.totalCost,
      have,
      costLine: `消耗 ${plan.totalCost} 修为（持有 ${have}）`,
      effectLine: `Lv.${hero.level} → Lv.${endLv}${nodeNote}`,
      newNodes: plan.newNodes,
      reason: '',
    };
  }
  const need = plan.nextStepCost;
  return {
    ready: false,
    levelsAchieved: 0,
    cost: need,
    have,
    costLine: `需修为 ${need}（持有 ${have}）`,
    effectLine: `Lv.${hero.level} → Lv.${hero.level + 1}`,
    newNodes: 0,
    reason: `修为不足（${have}/${need}）。`,
  };
}

/**
 * 周天吐纳升级（修为 = 升级，等级 = 重数）：
 * - 直接消耗修为提升主角等级并通过道脉共鸣同步全队；
 * - 每满本境 10% 等级自动点亮 1 重经脉（如炼气 Lv.10=1重 … Lv.100=10重圆满），彻底消除等级与重数割裂！
 */
export function levelUpWithXiuwei(
  state: PlayerState,
  levels = 1,
  now = Date.now(),
): GrowthActionResult & { levelsGained?: number; newNodes?: number } {
  const s = ensureRoster(state);
  const want = Math.max(1, Math.min(500, Math.floor(levels)));
  const plan = simulateXiuweiLevelPlan(s, want, now);
  if (plan.levelsAchieved <= 0) {
    const have = Math.max(0, s.currencies?.xiuwei ?? 0);
    return { ok: false, message: `修为不足（${have}/${plan.nextStepCost}）。` };
  }
  const today = new Date(now).toISOString().slice(0, 10);
  const alreadySpent = s.xiuweiChannelDay === today ? Math.max(0, s.xiuweiChanneledToday ?? 0) : 0;
  const hero = { ...getProgress(s, 'hero') };
  const prevNodes = autoCultivationNodes(hero.level, hero.breakthroughTier);
  hero.level = plan.finalLevel;
  hero.exp = plan.finalExp;
  const nextNodes = autoCultivationNodes(hero.level, hero.breakthroughTier);
  hero.cultivationNodes = nextNodes;

  const updated = syncRosterResonance({
    ...s,
    currencies: { ...s.currencies, xiuwei: Math.max(0, (s.currencies.xiuwei ?? 0) - plan.totalCost) },
    xiuweiChannelDay: today,
    xiuweiChanneledToday: alreadySpent + plan.totalCost,
    roster: { ...s.roster, hero },
  });
  const withSec = checkOverLevelSecrets(updated);
  const ms = grantCrossedMilestones(s, withSec);
  const realm = breakthroughLabel(hero.breakthroughTier);
  const nodeBit =
    nextNodes > prevNodes
      ? nextNodes >= CULTIVATION_NODES_PER_TIER
        ? ` · ✦ ${realm}十脉圆满！`
        : ` · ✦ 点亮${realm} ${nextNodes} 重！`
      : '';
  const baseMsg = `周天吐纳（-${plan.totalCost}修为），全队共鸣升至 Lv.${hero.level}${nodeBit}`;
  return {
    ok: true,
    state: ms.state,
    levelsGained: plan.levelsAchieved,
    newNodes: Math.max(0, nextNodes - prevNodes),
    message: ms.note ? `${baseMsg} · ${ms.note}` : baseMsg,
  };
}

/** 兼容入口：统一转为耗修为周天吐纳升 1 级（重数严格随等级自动点亮，绝不再出现低级点满十重） */
export function tryCultivateNode(state: PlayerState, templateId: string): GrowthActionResult {
  const s = ensureRoster(state);
  if (!isOwned(s, templateId)) {
    return { ok: false, message: '尚未拥有该角色。' };
  }
  return levelUpWithXiuwei(s, 1);
}

/**
 * 破境突破（最低等级门槛 + 十脉圆满 + 破境修为）：
 * - 炼气→筑基最低 Lv.100，筑基→开光最低 Lv.200 …
 * - 可选择压境不破继续升级；真正破境时完整保留等级，并将压境溢出永久凝为【夯基底蕴】！
 */
export function tryBreakthrough(state: PlayerState, templateId: string): GrowthActionResult {
  const s = ensureRoster(state);
  if (!isOwned(s, templateId)) return { ok: false, message: '尚未拥有该角色。' };
  const progress = { ...getProgress(s, templateId) };
  if (isMaxRealm(progress.breakthroughTier)) {
    return { ok: false, message: '已达当前最高境界，等级仍可无限突破！' };
  }
  const minLv = minBreakthroughLevel(progress.breakthroughTier);
  if (progress.level < minLv) {
    return {
      ok: false,
      message: `需先升至 Lv.${minLv} 方可破入${breakthroughLabel(progress.breakthroughTier + 1)}（当前 Lv.${progress.level}）。`,
    };
  }
  const nodes = Math.max(
    autoCultivationNodes(progress.level, progress.breakthroughTier),
    progress.cultivationNodes ?? 0,
  );
  if (nodes < CULTIVATION_NODES_PER_TIER) {
    return {
      ok: false,
      message: `需先修满本境十重（${nodes}/${CULTIVATION_NODES_PER_TIER}）。`,
    };
  }
  const cost = breakthroughCost(progress.breakthroughTier);
  const xiuwei = s.currencies.xiuwei ?? 0;
  if (xiuwei < cost) {
    return { ok: false, message: `破境修为不足（${xiuwei}/${cost}）。` };
  }
  const prevTier = progress.breakthroughTier;
  const over = overLevelCount(progress.level, prevTier);
  const foundationGain = overLevelFoundationGain(progress.level, prevTier);
  const prevFoundation = Math.max(0, Math.min(MAX_TOTAL_FOUNDATION_PCT, progress.foundationPct ?? 0));
  const nextFoundation = Number(Math.min(MAX_TOTAL_FOUNDATION_PCT, prevFoundation + foundationGain).toFixed(4));

  progress.breakthroughTier = prevTier + 1;
  progress.cultivationNodes = autoCultivationNodes(progress.level, progress.breakthroughTier);
  if (nextFoundation > 0) progress.foundationPct = nextFoundation;

  const unlocked = listBreakthroughPerks(templateId, progress.breakthroughTier).filter(
    (p) => p.tier === progress.breakthroughTier,
  );
  const perkBit = unlocked.length
    ? `，解锁「${unlocked.map((p) => p.label).join('、')}」（${unlocked
        .flatMap((p) => p.effects.map((fx) => summarizeStarEffect(fx)))
        .filter(Boolean)
        .join(' · ')}）`
    : '';
  const foundationBit =
    over > 0 && nextFoundation > prevFoundation
      ? `，压境 +${over} 级凝得永久底蕴 +${((nextFoundation - prevFoundation) * 100).toFixed(1)}%`
      : '';
  const nextState = syncRosterResonance({
    ...s,
    currencies: { ...s.currencies, xiuwei: xiuwei - cost },
    roster: { ...s.roster, [templateId]: progress },
  });
  const ms = grantCrossedMilestones(s, nextState);
  const baseMsg = `破境成功：${breakthroughLabel(progress.breakthroughTier)}（保留 Lv.${progress.level}）${foundationBit}${perkBit}`;
  return {
    ok: true,
    state: ms.state,
    message: ms.note ? `${baseMsg} · ${ms.note}` : baseMsg,
  };
}

function dailyChannelEfficiency(alreadySpent: number, spend: number): number {
  // 当日修为化气柔和衰减：前 300 修为 100%，300~900 为 45%，超出 900 为 15%（稳控 0 体力日增在 20~30 级区间）
  const s0 = Math.max(0, alreadySpent);
  const s1 = s0 + spend;
  const full = Math.max(0, Math.min(s1, 300) - Math.min(s0, 300));
  const mid = Math.max(0, Math.min(s1, 900) - Math.max(Math.min(s0, 900), 300));
  const high = Math.max(0, s1 - Math.max(s0, 900));
  return spend > 0 ? (full * 1 + mid * 0.45 + high * 0.15) / spend : 1;
}

/** 压境吐纳：将富余修为化作灵元经验注入主角道脉（V22.1 G2：锚定当前级 stepExp 自适应缩放 + 日柔和递减） */
export function channelXiuweiToExp(
  state: PlayerState,
  xiuweiAmount: number,
  now = Date.now(),
): GrowthActionResult & { levelsGained?: number } {
  const s = ensureRoster(state);
  const spend = Math.max(0, Math.floor(xiuweiAmount));
  if (spend <= 0) return { ok: false, message: '请输入有效的修为数量。' };
  const have = s.currencies.xiuwei ?? 0;
  if (have < spend) return { ok: false, message: `修为不足（${have}/${spend}）。` };
  const today = new Date(now).toISOString().slice(0, 10);
  const alreadySpent = s.xiuweiChannelDay === today ? Math.max(0, s.xiuweiChanneledToday ?? 0) : 0;
  const dayEff = dailyChannelEfficiency(alreadySpent, spend);
  const hero = getProgress(s, 'hero');
  // V22.1 G2：修为化气锚定当前级 stepExp（约 50 修为换 1 级，压境与当日超额柔和递减，低级保留旧下限）
  const stepExp = expToNextLevel(hero.level, hero.breakthroughTier);
  const over = overLevelCount(hero.level, hero.breakthroughTier);
  const pressDamp = over > 0 ? 1 / (1 + 0.35 * (over / realmLevelSpan(hero.breakthroughTier))) : 1;
  const legacyRate = 4 + hero.breakthroughTier * 2.5;
  const adaptiveRate = (stepExp / 50) * pressDamp * dayEff;
  const expGain = Math.max(spend * 4, Math.round(spend * Math.max(legacyRate, adaptiveRate)));
  const deducted: PlayerState = {
    ...s,
    currencies: { ...s.currencies, xiuwei: have - spend },
    xiuweiChannelDay: today,
    xiuweiChanneledToday: alreadySpent + spend,
  };
  const leveled = grantCharacterExpAndLevel(deducted, 'hero', expGain);
  const ms = grantCrossedMilestones(s, leveled.state);
  const after = getProgress(ms.state, 'hero');
  const effTag = dayEff < 0.99 ? `（今日化气效率 ${Math.round(dayEff * 100)}%）` : '';
  const baseMsg =
    leveled.levelsGained > 0
      ? `修为化气（-${spend}修为 → +${expGain}经验）${effTag}，共鸣全队升至 Lv.${after.level}！`
      : `修为化气（-${spend}修为 → +${expGain}经验）${effTag}，灵元充盈。`;
  return {
    ok: true,
    state: ms.state,
    levelsGained: leveled.levelsGained,
    message: ms.note ? `${baseMsg} · ${ms.note}` : baseMsg,
  };
}

export function tryStarUp(state: PlayerState, templateId: string): GrowthActionResult {
  const s = ensureRoster(state);
  if (!isOwned(s, templateId)) {
    return { ok: false, message: '尚未拥有该角色。' };
  }
  const progress = { ...getProgress(s, templateId) };
  const starCap = maxStarForTemplate(templateId);
  if (progress.star >= starCap) {
    const rarity = getTemplate(templateId)?.rarity;
    const rarityBit = rarity ? `（${RARITY_LABELS[rarity]}上限）` : '';
    return { ok: false, message: `已达星级上限（★${starCap}）${rarityBit}` };
  }
  const next = progress.star + 1;
  const shardNeed = starShardCost(progress.star);
  const shards = progress.cardShards ?? 0;
  if (shards < shardNeed) {
    return {
      ok: false,
      message: `同名碎片不足（${shards}/${shardNeed}），可通过寻访道友继续积累。`,
    };
  }
  progress.cardShards = shards - shardNeed;
  progress.star = next;
  const node = resolveStarNode(templateId, next);
  const needBranch = isBranchStar(templateId, next);
  let message = node
    ? `升至 ★${next}，解锁「${node.label}」`
    : `升至 ★${next}`;
  if (needBranch) {
    message = `升至 ★${next}，选定分支`;
  } else if (next === IDENTITY_CLIMAX_STAR) {
    const identityId = identityChoice(templateId, progress.starBranch);
    const climax = listIdentityTracks(templateId).find((t) => t.id === identityId)?.star6;
    message = climax
      ? `升至 ★${next}，点亮「${climax.label}」`
      : `升至 ★${next}`;
  }
  return {
    ok: true,
    state: {
      ...s,
      roster: { ...s.roster, [templateId]: progress },
    },
    message,
    needBranch,
  };
}

/* ─── 升星分支 ─── */

/** 重洗代价（灵石）：每天首次免费，之后 200/400/600… 灵石递增，次日重置 */
export function starBranchRespecCost(state: PlayerState): number {
  const today = new Date().toISOString().slice(0, 10);
  const count =
    state.starBranchRespecDay === today ? (state.starBranchRespecToday ?? 0) : 0;
  if (count === 0) return 0;
  return count * 200;
}

function writeIdentityBranch(
  templateId: string,
  starBranch: Record<number, string> | undefined,
  identityId: string,
): Record<number, string> {
  const next: Record<number, string> = { ...starBranch, [IDENTITY_PICK_STAR]: identityId };
  const climax = climaxBranchId(templateId, identityId);
  if (climax) next[IDENTITY_CLIMAX_STAR] = climax;
  return next;
}

/** 选择升星分支（首次选择，免费） */
export function chooseStarBranch(
  state: PlayerState,
  templateId: string,
  star: number,
  branchId: string,
): { ok: boolean; state: PlayerState; message: string } {
  const s = ensureRoster(state);
  const progress = { ...getProgress(s, templateId) };
  if (listIdentityTracks(templateId).length >= 2 && star === IDENTITY_CLIMAX_STAR) {
    return { ok: false, state: s, message: '分支在 ★3 选定' };
  }
  if (progress.star < star) {
    return { ok: false, state: s, message: `未升至 ★${star}，无法选择分支` };
  }
  const branches = getStarBranches(templateId, star);
  if (!branches.length) {
    return { ok: false, state: s, message: `★${star} 不是岔路节点` };
  }
  if (!branches.find((b) => b.id === branchId)) {
    return { ok: false, state: s, message: `无效分支 ${branchId}` };
  }
    const existing = identityChoice(templateId, progress.starBranch);
  if (existing) {
    const track = listIdentityTracks(templateId).find((t) => t.id === existing);
    return { ok: false, state: s, message: `已选定「${track?.label ?? existing}」，更换请重洗` };
  }
  progress.starBranch = writeIdentityBranch(templateId, progress.starBranch, branchId);
  const track = listIdentityTracks(templateId).find((t) => t.id === branchId);
  const branch = branches.find((b) => b.id === branchId)!;
  const name = track?.label ?? branch.label;
  return {
    ok: true,
    state: { ...s, roster: { ...s.roster, [templateId]: progress } },
    message: `选定「${name}」`,
  };
}

/** 重洗升星分支：扣灵石，每天首免递增 */
export function respecStarBranch(
  state: PlayerState,
  templateId: string,
  star: number,
  newBranchId: string,
): { ok: boolean; state: PlayerState; message: string } {
  const s = ensureRoster(state);
  const progress = { ...getProgress(s, templateId) };
  if (listIdentityTracks(templateId).length >= 2 && star === IDENTITY_CLIMAX_STAR) {
    return { ok: false, state: s, message: '分支在 ★3 选定' };
  }
  if (progress.star < star) {
    return { ok: false, state: s, message: `未升至 ★${star}，无法重洗` };
  }
  const branches = getStarBranches(templateId, IDENTITY_PICK_STAR).length
    ? getStarBranches(templateId, IDENTITY_PICK_STAR)
    : getStarBranches(templateId, star);
  if (!branches.length) {
    return { ok: false, state: s, message: `★${star} 不是岔路节点` };
  }
  if (!branches.find((b) => b.id === newBranchId)) {
    return { ok: false, state: s, message: `无效分支 ${newBranchId}` };
  }
  const existing = identityChoice(templateId, progress.starBranch);
  if (!existing) {
    return { ok: false, state: s, message: `尚未选择，请直接选择而非重洗` };
  }
  if (existing === newBranchId) {
    return { ok: false, state: s, message: `已是此分支` };
  }
  const goldCost = starBranchRespecCost(s);
  if (s.gold < goldCost) {
    return { ok: false, state: s, message: `灵石不足（需 ${goldCost}，有 ${s.gold}）` };
  }
  const today = new Date().toISOString().slice(0, 10);
  const todayCount =
    s.starBranchRespecDay === today ? (s.starBranchRespecToday ?? 0) : 0;
  progress.starBranch = writeIdentityBranch(templateId, progress.starBranch, newBranchId);
  const track = listIdentityTracks(templateId).find((t) => t.id === newBranchId);
  const branch = branches.find((b) => b.id === newBranchId)!;
  const name = track?.label ?? branch.label;
  return {
    ok: true,
    state: {
      ...s,
      gold: s.gold - goldCost,
      roster: { ...s.roster, [templateId]: progress },
      starBranchRespecDay: today,
      starBranchRespecToday: todayCount + 1,
    },
    message: goldCost > 0
      ? `改为「${name}」，消耗 ${goldCost} 灵石`
      : `改为「${name}」（今日首次免费）`,
  };
}

/** 调试/薄壳：发放货币 */
export function grantCurrency(
  state: PlayerState,
  currencyId: string,
  amount: number,
): PlayerState {
  const s = ensureRoster(state);
  const cur = s.currencies[currencyId] ?? 0;
  return {
    ...s,
    currencies: { ...s.currencies, [currencyId]: cur + amount },
  };
}

export function grantCharacterExp(
  state: PlayerState,
  templateId: string,
  amount: number,
): PlayerState {
  const s = ensureRoster(state);
  const progress = { ...getProgress(s, templateId) };
  progress.exp += Math.max(0, Math.floor(amount));
  return { ...s, roster: { ...s.roster, [templateId]: progress } };
}

/** 用已攒经验连升（支持无限升级，设单次安全护栏防极端死循环） */
export function applyPendingLevelUps(
  state: PlayerState,
  templateId: string,
): { state: PlayerState; levelsGained: number } {
  let next = ensureRoster(state);
  let levelsGained = 0;
  while (levelsGained < 10_000) {
    const r = tryLevelUp(next, templateId);
    if (!r.ok) break;
    next = r.state;
    levelsGained += 1;
  }
  return { state: syncRosterResonance(next), levelsGained };
}

/** 战斗结算：加经验并自动连升 */
export function grantCharacterExpAndLevel(
  state: PlayerState,
  templateId: string,
  amount: number,
): { state: PlayerState; levelsGained: number } {
  const withExp = grantCharacterExp(state, templateId, amount);
  return applyPendingLevelUps(withExp, templateId);
}

/** 战斗技能：走 compose 管道（升星/破境/装特技） */
export function skillWithGrowth(
  template: UnitTemplate,
  progress: CharacterProgress,
  ctx?: SkillComposeContext,
): SkillDef {
  return composeSkillFor(template, progress, ctx);
}
