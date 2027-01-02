import { isLiving } from '../combat/lifecycle.js';
import { registerBusRule, scaleChainValue, type RuleBusContext } from '../combat/ruleBus.js';
import { isAdjacent } from '../formation/grid.js';
import { transactItems } from '../items/ledger.js';
import { grantSecretDiscovery, isPrimaryDaoBranch } from '../chapter/daoOpen.js';
import { getProgressionBand, resolveNatalArtifactStage } from '../chapter/progressionLadder.js';
import type { BattleState, Equipment, EquipSlot, PlayerState, Rarity, Rng, UnitRuntime } from '../shared/types.js';

function wornItemIds(player: PlayerState): Set<string> {
  const worn = new Set<string>();
  for (const slots of Object.values(player.characterEquip ?? {})) {
    for (const id of Object.values(slots ?? {})) {
      if (typeof id === 'string' && id) worn.add(id);
    }
  }
  for (const id of Object.values(player.equipped ?? {})) {
    if (typeof id === 'string' && id) worn.add(id);
  }
  return worn;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 本命法宝 2.0：一宝四态（剑 / 鼎 / 镜 / 印）× 喂养塑灵（器灵四脉）× 天材地宝（8 奇珍一物三用）
 * - 零增肝：全队唯一成长载具，共享一套 Lv.1→30 灵蕴等级，随时免费切换器型与认主对象
 * - 喂养塑灵：喂什么长什么！兵刃养「锋芒脉」、甲胄养「罡壁脉」、饰品养「灵枢脉」、异常/血煞养「煞蚀脉」
 * - 器灵品格：四脉主导倾向自动孕育专属器灵品格（剑骨 / 镇岳 / 天机 / 噬魂 / 混沌道胎），可随时定向追养切换
 * - 奇珍神通：8 种天材地宝一物三用，祭炼后永久解锁神通随时切槽，直连《道藏》自编因果法阵
 * ═══════════════════════════════════════════════════════════════════════════
 */

export type TreasureId =
  | 'treasure_taiyi_gold'
  | 'treasure_thunder_dew'
  | 'treasure_crimson_heart'
  | 'treasure_blood_orb'
  | 'treasure_lunar_mirror'
  | 'treasure_jianmu_branch'
  | 'treasure_chaos_embryo'
  | 'treasure_primordial_marrow';

export type NatalArtifactForm = 'sword' | 'cauldron' | 'mirror' | 'seal';

export interface NatalArtifactFormDef {
  id: NatalArtifactForm;
  name: string;
  shortLabel: string;
  sealChar: string;
  favoredAffinity: ArtifactAffinityKey;
  triggerHint: string;
  blurb: string;
  synergyHint: string;
}

export type ArtifactAffinityKey = 'feng' | 'gang' | 'ling' | 'sha';

export type ArtifactAffinities = Record<ArtifactAffinityKey, number>;

export interface ArtifactAffinityDef {
  key: ArtifactAffinityKey;
  name: string;
  shortName: string;
  colorTone: 'amber' | 'emerald' | 'sky' | 'rose';
  feedSources: string;
  statBlurb: string;
}

export type ArtifactTemperamentId =
  | 'unformed'
  | 'sword_bone'
  | 'mountain_ward'
  | 'celestial_loom'
  | 'soul_reaver'
  | 'chaos_embryo';

export interface ArtifactTemperamentDef {
  id: ArtifactTemperamentId;
  name: string;
  dominant?: ArtifactAffinityKey | 'balanced';
  blurb: string;
}

export const ARTIFACT_AFFINITIES: readonly ArtifactAffinityDef[] = [
  {
    key: 'feng',
    name: '锋芒脉',
    shortName: '锋芒',
    colorTone: 'amber',
    feedSources: '吞噬武器 / 手腕 / 破盾爆发奇珍',
    statBlurb: '抬升主力暴击、穿透与剑/印破伐倍率',
  },
  {
    key: 'gang',
    name: '罡壁脉',
    shortName: '罡壁',
    colorTone: 'emerald',
    feedSources: '吞噬胸甲 / 腿甲 / 护脉续航奇珍',
    statBlurb: '抬升主力气血、双防与丹鼎护盾/回血量',
  },
  {
    key: 'ling',
    name: '灵枢脉',
    shortName: '灵枢',
    colorTone: 'sky',
    feedSources: '吞噬头饰 / 灵饰 / 雷链鸿蒙奇珍',
    statBlurb: '抬升主力速度、开局灵气与镇印/法阵连携',
  },
  {
    key: 'sha',
    name: '煞蚀脉',
    shortName: '煞蚀',
    colorTone: 'rose',
    feedSources: '吞噬器纹高品装 / 血煞暗影奇珍 / 留影矿',
    statBlurb: '抬升主力暴伤、吸血与玄镜异常折射伤害',
  },
] as const;

export const ARTIFACT_AFFINITY_MAP = new Map<ArtifactAffinityKey, ArtifactAffinityDef>(
  ARTIFACT_AFFINITIES.map((a) => [a.key, a]),
);

export const NATAL_ARTIFACT_FORMS: readonly NatalArtifactFormDef[] = [
  {
    id: 'sword',
    name: '诛邪剑胚',
    shortLabel: '剑胚',
    sealChar: '剑',
    favoredAffinity: 'feng',
    triggerHint: '主力施技 → 残血单斩',
    blurb: '绑定主力施放技能时，化剑光高倍率追斩血量最低的敌人（受锋芒脉大幅增幅）。',
    synergyHint: '契合：暴击爆发 / 单点破盾 / 收割',
  },
  {
    id: 'cauldron',
    name: '乾坤丹鼎',
    shortLabel: '丹鼎',
    sealChar: '鼎',
    favoredAffinity: 'gang',
    triggerHint: '主力施技 → 群疗立盾',
    blurb: '绑定主力施放技能时，为最残血 2 名友军回复生命并立盾，满血溢出自动引爆【溢疗】因果！（受罡壁脉增幅）',
    synergyHint: '契合：溢疗转伤 / 盾爆天劫 / 持久续航',
  },
  {
    id: 'mirror',
    name: '太虚玄镜',
    shortLabel: '玄镜',
    sealChar: '镜',
    favoredAffinity: 'sha',
    triggerHint: '暴击/影散 → 折射叠血',
    blurb: '每当己方暴击或分身消散，玄镜自动折射灵光伤敌并挂 1 层流血、为主人回 8 气，引爆【流血】因果！（受煞蚀脉增幅）',
    synergyHint: '契合：流血引爆 / 万影分身 / 高频连携',
  },
  {
    id: 'seal',
    name: '翻天镇印',
    shortLabel: '镇印',
    sealChar: '印',
    favoredAffinity: 'ling',
    triggerHint: '主力施技 → 全体镇压',
    blurb: '绑定主力施放技能时，法印镇压敌方全体造成群体伤害，对护盾伤害额外 +60%！（受灵枢与锋芒双脉增幅）',
    synergyHint: '契合：群体破盾 / 雷链扩散 / 全屏压制',
  },
] as const;

export const NATAL_ARTIFACT_FORM_MAP = new Map<NatalArtifactForm, NatalArtifactFormDef>(
  NATAL_ARTIFACT_FORMS.map((f) => [f.id, f]),
);

export const ARTIFACT_TEMPERAMENTS: Record<ArtifactTemperamentId, ArtifactTemperamentDef> = {
  unformed: {
    id: 'unformed',
    name: '初生灵胚',
    blurb: '灵性尚未定型：定向投喂装备、淬灵石或天材地宝（四脉总值满 80）即可孕育专属器灵品格！',
  },
  sword_bone: {
    id: 'sword_bone',
    name: '剑骨器灵',
    dominant: 'feng',
    blurb: '锋芒独尊：法宝主动攻击伤害 +18%，且附带穿盾破甲锐气！',
  },
  mountain_ward: {
    id: 'mountain_ward',
    name: '镇岳器灵',
    dominant: 'gang',
    blurb: '罡壁独尊：开战为绑定主力立 14% 最大生命重盾，且丹鼎护盾/回血额外 +18%！',
  },
  celestial_loom: {
    id: 'celestial_loom',
    name: '天机器灵',
    dominant: 'ling',
    blurb: '灵枢独尊：开战为绑定主力额外 +18 灵气，且本场全自编【因果法阵】伤害额外 +12%！',
  },
  soul_reaver: {
    id: 'soul_reaver',
    name: '噬魂器灵',
    dominant: 'sha',
    blurb: '煞蚀独尊：法宝造成伤害的 25% 转化为绑定主力吸血，且对流血/剧毒/灼烧目标伤害 +18%！',
  },
  chaos_embryo: {
    id: 'chaos_embryo',
    name: '混沌道胎',
    dominant: 'balanced',
    blurb: '四脉圆融：开战全队攻血 +8%，且无论切换何种器型均享 +12% 全能灵性增幅！',
  },
};

export type TreasureTier = 1 | 2 | 3;

export const TREASURE_TIER_LABELS: Record<TreasureTier, string> = {
  1: '初阶地珍',
  2: '中阶玄珍',
  3: '传说天宝',
};

export interface HeavenlyTreasureDef {
  id: TreasureId;
  name: string;
  schoolTag: '破盾' | '连携' | '续航' | '爆发' | '暗影' | '至宝';
  rarity: 'epic' | 'legendary';
  /** 天材地宝三阶品秩：1=初阶地宝（渡一劫/卷二/一煞起）· 2=中阶灵宝（渡二劫/筑基/卷三+/二煞+）· 3=传说天宝（渡四劫/金丹/三煞+/归墟） */
  tier: TreasureTier;
  tierLabel: string;
  unlockStageLabel: string;
  artifactExp: number;
  affinityBias: Partial<ArtifactAffinities>;
  powerName: string;
  powerBlurb: string;
  emitsHint: string;
  flavor: string;
}

export const HEAVENLY_TREASURES: readonly HeavenlyTreasureDef[] = [
  {
    id: 'treasure_taiyi_gold',
    name: '太乙青金',
    schoolTag: '破盾',
    rarity: 'epic',
    tier: 1,
    tierLabel: TREASURE_TIER_LABELS[1],
    unlockStageLabel: '第一劫 / 卷二油火丹窟 / 一煞+',
    artifactExp: 180,
    affinityBias: { feng: 130, ling: 35 },
    powerName: '青金裂甲',
    powerBlurb: '法宝追击对护盾伤害翻倍，并震伤敌全体 35% 攻穿甲伤；击破护盾立刻引爆【破盾】因果！',
    emitsHint: '产·击破敌盾',
    flavor: '昆仑绝顶采得一缕太乙庚金，斩铁如泥，最克重盾。',
  },
  {
    id: 'treasure_thunder_dew',
    name: '九霄雷劫液',
    schoolTag: '连携',
    rarity: 'epic',
    tier: 2,
    tierLabel: TREASURE_TIER_LABELS[2],
    unlockStageLabel: '第二劫 / 筑基 / 卷三+ / 二煞+ / 心魔劫',
    artifactExp: 195,
    affinityBias: { ling: 125, feng: 40 },
    powerName: '雷液九折',
    powerBlurb: '法宝追击时引动电弧向目标邻格跳跃 45% 攻雷伤，无缝接力雷链与【直击】因果！',
    emitsHint: '产·直击/跳雷',
    flavor: '天劫劈落凝成的紫金灵液，滴入器胎便生不息雷纹。',
  },
  {
    id: 'treasure_crimson_heart',
    name: '赤焰丹心',
    schoolTag: '续航',
    rarity: 'epic',
    tier: 1,
    tierLabel: TREASURE_TIER_LABELS[1],
    unlockStageLabel: '第一劫 / 卷二油火丹窟 / 一煞+',
    artifactExp: 180,
    affinityBias: { gang: 115, ling: 50 },
    powerName: '丹心回春',
    powerBlurb: '法宝出手时为全体友军回复 6% 最大生命，溢出治疗自动引爆【溢疗】因果法阵！',
    emitsHint: '产·溢疗',
    flavor: '上古丹鼎内温养千年的火髓丹心，生生不息。',
  },
  {
    id: 'treasure_blood_orb',
    name: '血煞魔珠',
    schoolTag: '爆发',
    rarity: 'epic',
    tier: 2,
    tierLabel: TREASURE_TIER_LABELS[2],
    unlockStageLabel: '第二劫 / 筑基 / 卷三+ / 二煞+ / 心魔劫',
    artifactExp: 195,
    affinityBias: { sha: 130, feng: 35 },
    powerName: '血珠蚀心',
    powerBlurb: '法宝追击必定暴击并附加 2 层流血，一口气引爆【暴击】与【施加流血】双因果！',
    emitsHint: '产·暴击/流血',
    flavor: '血煞古陵深处凝结的赤红魔珠，饮血愈烈。',
  },
  {
    id: 'treasure_lunar_mirror',
    name: '太阴玄镜片',
    schoolTag: '暗影',
    rarity: 'epic',
    tier: 2,
    tierLabel: TREASURE_TIER_LABELS[2],
    unlockStageLabel: '第二劫 / 筑基 / 卷三+ / 二煞+ / 心魔劫',
    artifactExp: 195,
    affinityBias: { sha: 115, ling: 50 },
    powerName: '玄镜追影',
    powerBlurb: '法宝出手为主人补 14 气；且每当己方分身消散，法宝立刻追斩最低血敌人 50% 攻！',
    emitsHint: '联·分身消散',
    flavor: '碎裂的太阴古镜残片，能映照千影回响。',
  },
  {
    id: 'treasure_jianmu_branch',
    name: '建木残枝',
    schoolTag: '续航',
    rarity: 'epic',
    tier: 1,
    tierLabel: TREASURE_TIER_LABELS[1],
    unlockStageLabel: '第一劫 / 卷二油火丹窟 / 一煞+',
    artifactExp: 180,
    affinityBias: { gang: 135, ling: 30 },
    powerName: '建木护脉',
    powerBlurb: '开战全队获 16% 最大生命护盾；法宝每次出手为最低血友军再叠 12% 护盾！',
    emitsHint: '联·护盾承伤',
    flavor: '通天建木坠落凡尘的一截灵枝，生机浩瀚。',
  },
  {
    id: 'treasure_chaos_embryo',
    name: '混沌剑胎',
    schoolTag: '爆发',
    rarity: 'legendary',
    tier: 3,
    tierLabel: TREASURE_TIER_LABELS[3],
    unlockStageLabel: '第四劫 / 金丹 / 三煞+ / 万法归墟 / 元婴云游',
    artifactExp: 240,
    affinityBias: { feng: 145, sha: 85 },
    powerName: '混沌斩灭',
    powerBlurb: '法宝追击额外附带敌方已损生命 12% 穿盾斩杀真伤，极速收割残血强敌！',
    emitsHint: '产·击杀收割',
    flavor: '孕育于鸿蒙裂隙的剑胚雏形，锋芒直指大道本源。',
  },
  {
    id: 'treasure_primordial_marrow',
    name: '鸿蒙星髓',
    schoolTag: '至宝',
    rarity: 'legendary',
    tier: 3,
    tierLabel: TREASURE_TIER_LABELS[3],
    unlockStageLabel: '第四劫 / 金丹 / 三煞+ / 万法归墟 / 元婴云游',
    artifactExp: 320,
    affinityBias: { ling: 140, feng: 60, gang: 60, sha: 60 },
    powerName: '鸿蒙共鸣',
    powerBlurb: '开战全队 +15 灵气，且本场所有【自编因果法阵】伤害永久增幅 +20%！',
    emitsHint: '增幅全法阵 +20%',
    flavor: '星辰寂灭后沉淀的一滴鸿蒙髓，万物法则皆受其引动。',
  },
] as const;

export const HEAVENLY_TREASURE_MAP = new Map<TreasureId, HeavenlyTreasureDef>(
  HEAVENLY_TREASURES.map((t) => [t.id, t]),
);

export type NatalArtifactTier = 'mortal' | 'spirit' | 'immortal' | 'primordial';

export interface NatalArtifactTierDef {
  id: NatalArtifactTier;
  label: string;
  minLevel: number;
  powerSlots: number;
  blurb: string;
}

export const NATAL_ARTIFACT_TIERS: readonly NatalArtifactTierDef[] = [
  { id: 'mortal', label: '凡器', minLevel: 1, powerSlots: 1, blurb: '随绑定主力出战，开放首道奇珍神通槽，喂装升级稳步养器' },
  { id: 'spirit', label: '灵宝', minLevel: 10, powerSlots: 1, blurb: '解封一宝四态自由切换（剑/鼎/镜/印）与器灵四脉塑灵，直连《道藏》法阵' },
  { id: 'immortal', label: '仙器', minLevel: 20, powerSlots: 2, blurb: '解锁双神通槽混搭，每战首次替绑定主力挡致命伤' },
  { id: 'primordial', label: '鸿蒙至宝', minLevel: 30, powerSlots: 2, blurb: '开战展开鸿蒙灵域，全队终伤 +12% 且法宝器灵满额增幅' },
] as const;

export const NATAL_ARTIFACT_MAX_LEVEL = 30;
export const TREASURE_CONSUME_XIUWEI = 160;
export const TREASURE_CONSUME_SEALS = 12;
export const TREASURE_AUCTION_GOLD = 160;
/** @deprecated V26 单通货收敛：寄拍不再产出寻访缘分，改为灵石 + 悟道印，请使用 getTreasureAuctionReward */
export const TREASURE_AUCTION_FATE = 0;
export const SPIRIT_ORE_TO_ARTIFACT_EXP = 180;

/** 奇珍寄拍前后端唯一真源（杜绝按钮文案与实际入账脱节） */
export function getTreasureAuctionReward(
  rarity: 'epic' | 'legendary' | Pick<HeavenlyTreasureDef, 'rarity'>,
): { gold: number; daoSeals: number } {
  const r = typeof rarity === 'string' ? rarity : rarity.rarity;
  const bonusMult = r === 'legendary' ? 1.45 : 1;
  return {
    gold: Math.round((TREASURE_AUCTION_GOLD + 60) * bonusMult),
    daoSeals: r === 'legendary' ? 12 : 8,
  };
}

export interface NatalArtifactState {
  name: string;
  ownerId: string;
  level: number;
  exp: number;
  /** 一宝四态当前器型（剑/鼎/镜/印，随时免费切形） */
  form?: NatalArtifactForm;
  /** 喂养塑灵沉淀的四条器灵脉络（锋芒 / 罡壁 / 灵枢 / 煞蚀） */
  affinities?: ArtifactAffinities;
  unlockedPowers: TreasureId[];
  equippedPowers: TreasureId[];
}

export interface BattleNatalArtifact {
  name: string;
  ownerId: string;
  tier: NatalArtifactTier;
  form: NatalArtifactForm;
  temperament: ArtifactTemperamentId;
  affinities: ArtifactAffinities;
  level: number;
  powers: TreasureId[];
  aegisUsed?: boolean;
}

export function emptyAffinities(): ArtifactAffinities {
  return { feng: 0, gang: 0, ling: 0, sha: 0 };
}

export function normalizeAffinities(raw: unknown): ArtifactAffinities {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyAffinities();
  const o = raw as Partial<ArtifactAffinities>;
  const clean = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return {
    feng: clean(o.feng),
    gang: clean(o.gang),
    ling: clean(o.ling),
    sha: clean(o.sha),
  };
}

function addAffinities(base: ArtifactAffinities, delta: Partial<ArtifactAffinities>): ArtifactAffinities {
  return {
    feng: base.feng + Math.max(0, Math.floor(delta.feng ?? 0)),
    gang: base.gang + Math.max(0, Math.floor(delta.gang ?? 0)),
    ling: base.ling + Math.max(0, Math.floor(delta.ling ?? 0)),
    sha: base.sha + Math.max(0, Math.floor(delta.sha ?? 0)),
  };
}

/** 脉络加成倍率（软上限 +80%，长线定向养脉可持续拉开流派差异） */
export function affinityScaleBonus(val: number): number {
  return Math.min(0.8, Math.max(0, val) / 1500);
}

/** 根据四条器灵脉络实时推导孕育出的「器灵品格」 */
export function resolveArtifactTemperament(affinities: ArtifactAffinities): ArtifactTemperamentDef {
  const entries: [ArtifactAffinityKey, number][] = [
    ['feng', affinities.feng],
    ['gang', affinities.gang],
    ['ling', affinities.ling],
    ['sha', affinities.sha],
  ];
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (total < 80) return ARTIFACT_TEMPERAMENTS.unformed;

  const sorted = [...entries].sort((a, b) => b[1] - a[1]);
  const maxVal = sorted[0]![1];
  const minVal = sorted[3]![1];
  if (minVal >= 120 && maxVal <= minVal * 1.45) {
    return ARTIFACT_TEMPERAMENTS.chaos_embryo;
  }
  const topKey = sorted[0]![0];
  if (topKey === 'feng') return ARTIFACT_TEMPERAMENTS.sword_bone;
  if (topKey === 'gang') return ARTIFACT_TEMPERAMENTS.mountain_ward;
  if (topKey === 'ling') return ARTIFACT_TEMPERAMENTS.celestial_loom;
  return ARTIFACT_TEMPERAMENTS.soul_reaver;
}

export type HiddenArtifactRecipeId = 'extremist' | 'chaos_balance';

/** 隐藏食谱检测（不写进说明书！）：高阶深度极偏喂养触发【偏执剑魔异变】，四脉绝对均衡触发【混沌道胎】 */
export function detectHiddenArtifactRecipe(affinities: ArtifactAffinities): HiddenArtifactRecipeId | null {
  const vals = [affinities.feng, affinities.gang, affinities.ling, affinities.sha].sort((a, b) => b - a);
  const total = vals[0]! + vals[1]! + vals[2]! + vals[3]!;
  if (total < 120) return null;
  if (vals[3]! >= 80 && vals[0]! - vals[3]! <= 10) return 'chaos_balance';
  // 须持续单脉深度喂养（总脉 ≥ 200 且主脉 ≥ 150，防新手第 1 枚教程奇珍血煞魔珠总脉 165 误触扣血异变！）
  if (total >= 200 && vals[0]! >= 150 && vals[0]! >= Math.max(1, vals[1]!) * 2.5) return 'extremist';
  return null;
}

export function getNatalArtifactTier(level: number): NatalArtifactTierDef {
  if (level >= 30) return NATAL_ARTIFACT_TIERS[3]!;
  if (level >= 20) return NATAL_ARTIFACT_TIERS[2]!;
  if (level >= 10) return NATAL_ARTIFACT_TIERS[1]!;
  return NATAL_ARTIFACT_TIERS[0]!;
}

export function artifactPowerSlotCount(level: number, player?: PlayerState): number {
  const base = getNatalArtifactTier(level).powerSlots;
  if (!player) return base;
  const art = player.natalArtifact;
  const aff = normalizeAffinities(art?.affinities);
  // 隐藏食谱【混沌道胎】直接无视等级提前解封双神通槽！
  if (detectHiddenArtifactRecipe(aff) === 'chaos_balance') return 2;
  const primaryArtifactBonus = isPrimaryDaoBranch(player, 'artifact') ? 1 : 0;
  return Math.min(2, base + primaryArtifactBonus);
}

export function expForArtifactLevel(level: number): number {
  if (level >= NATAL_ARTIFACT_MAX_LEVEL) return 0;
  return 80 + level * 32;
}

export function normalizeTreasures(raw: unknown): Partial<Record<TreasureId, number>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Partial<Record<TreasureId, number>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (HEAVENLY_TREASURE_MAP.has(k as TreasureId) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
      out[k as TreasureId] = Math.floor(v);
    }
  }
  return out;
}

export function normalizeNatalArtifact(raw: unknown): NatalArtifactState | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Partial<NatalArtifactState>;
  if (typeof o.ownerId !== 'string' || !o.ownerId) return undefined;
  const level =
    typeof o.level === 'number' && Number.isInteger(o.level)
      ? Math.max(1, Math.min(NATAL_ARTIFACT_MAX_LEVEL, o.level))
      : 1;
  const exp = typeof o.exp === 'number' && Number.isFinite(o.exp) && o.exp >= 0 ? Math.floor(o.exp) : 0;
  const unlockedPowers = Array.isArray(o.unlockedPowers)
    ? [...new Set(o.unlockedPowers.filter((id): id is TreasureId => HEAVENLY_TREASURE_MAP.has(id as TreasureId)))]
    : [];
  // 上限保留全局最大 2 槽，避免主修器灵道或混沌道胎提前开启的神通槽在无上下文 normalize 时被误清空！
  const equippedPowers = Array.isArray(o.equippedPowers)
    ? [...new Set(o.equippedPowers.filter((id): id is TreasureId => unlockedPowers.includes(id as TreasureId)))].slice(0, 2)
    : [];
  const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 14) : '青竹本命剑';
  const form: NatalArtifactForm =
    o.form && NATAL_ARTIFACT_FORM_MAP.has(o.form) ? o.form : 'sword';
  const affinities = o.affinities
    ? normalizeAffinities(o.affinities)
    : level > 1
      ? { feng: level * 14, gang: level * 8, ling: level * 8, sha: level * 8 }
      : emptyAffinities();
  return { name, ownerId: o.ownerId, level, exp, form, affinities, unlockedPowers, equippedPowers };
}

export function getTreasureCount(player: PlayerState, id: TreasureId): number {
  return normalizeTreasures(player.treasures)[id] ?? 0;
}

export function totalTreasureCount(player: PlayerState): number {
  return Object.values(normalizeTreasures(player.treasures)).reduce((s, n) => s + (n ?? 0), 0);
}

export function listOwnedTreasures(player: PlayerState): { def: HeavenlyTreasureDef; count: number }[] {
  const bag = normalizeTreasures(player.treasures);
  return HEAVENLY_TREASURES.filter((d) => (bag[d.id] ?? 0) > 0).map((def) => ({
    def,
    count: bag[def.id]!,
  }));
}

export function grantHeavenlyTreasure(player: PlayerState, id: TreasureId, count = 1): PlayerState {
  if (!HEAVENLY_TREASURE_MAP.has(id) || count < 1) return player;
  const bag = normalizeTreasures(player.treasures);
  return {
    ...player,
    treasures: { ...bag, [id]: (bag[id] ?? 0) + Math.floor(count) },
  };
}

/**
 * 天材地宝全游唯一进度梯队（0=凡尘未启 · 1=初阶地宝 · 2=中阶灵宝 · 3=传说天宝）：
 * - Stage 0（炼气初期、未渡第一劫且未铸本命入卷二）：全游 0 掉落、0 上架，杜绝首趟秘境就掉看不懂的奇珍！
 * - Stage 1（渡过第一劫，或铸本命且通卷二油火丹窟）：开放初阶地宝（太乙青金 / 赤焰丹心 / 建木残枝）
 * - Stage 2（渡过第二劫 / 筑基境 / 通卷三+）：开放中阶灵宝（九霄雷劫液 / 血煞魔珠 / 太阴玄镜片）
 * - Stage 3（渡过第四劫 / 金丹境 / 压境 Lv.460 / 通万法归墟）：解封传说天宝（混沌剑胎 / 鸿蒙星髓）
 */
export function getTreasureProgressionStage(player: PlayerState): 0 | 1 | 2 | 3 {
  const band = getProgressionBand(player);
  if (band >= 5) return 3;
  if (band >= 4) return 2;
  if (band >= 3) return 1;
  return 0;
}

const REALM_TREASURE_RANK: Record<string, 0 | 1 | 2 | 3> = {
  realm_shield_corridor: 0,
  realm_oil_cavern: 1,
  realm_raven_cliff: 2,
  realm_blood_tomb: 2,
  realm_mirror_realm: 2,
  realm_void_abyss: 3,
};

export interface ExpeditionTreasureDropSpec {
  eligible: boolean;
  maxTier: 0 | TreasureTier;
  baseChance: number;
  chance: number;
  preferLegendary: boolean;
  label: string;
  lockReason?: string;
}

/**
 * 秘境行天材地宝掉落前后端唯一真源（同时驱动 Boss 掉落、暗线奇遇降档与大厅掉落预览）：
 * - 炼气初阶（Stage 0）与首卷盾鸣古廊 0 煞永不产出奇珍
 * - 卷一 一煞 / 卷二 0 煞：仅产初阶地宝（20%~22% 起步）
 * - 卷二 一煞+ / 卷三~五 0~2 煞：解锁中阶灵宝（32%~56%）
 * - 三煞+ / 万法归墟 / 卷三+二煞+炼魔：解封传说天宝（混沌剑胎 / 鸿蒙星髓）
 */
export function resolveExpeditionTreasureDropSpec(
  player: PlayerState,
  realmId: string,
  shaTier: number,
  opts: {
    demonInfusions?: number;
    charmActive?: boolean;
    karmaBonus?: number;
    karmaHigh?: boolean;
  } = {},
): ExpeditionTreasureDropSpec {
  const stage = getTreasureProgressionStage(player);
  const realmRank = REALM_TREASURE_RANK[realmId] ?? 1;
  const sha = Math.max(0, Math.floor(shaTier));
  const demonInfusions = Math.max(0, Math.floor(opts.demonInfusions ?? 0));
  const charmActive = Boolean(opts.charmActive);
  const karmaBonus = Math.max(0, opts.karmaBonus ?? 0);

  if (stage === 0) {
    return {
      eligible: false,
      maxTier: 0,
      baseChance: 0,
      chance: 0,
      preferLegendary: false,
      label: '渡第一劫后启封地珍',
      lockReason: '渡过第一劫（或铸就本命入卷二）后开启天材地宝掉落',
    };
  }
  if (realmRank === 0 && sha <= 0) {
    return {
      eligible: false,
      maxTier: 0,
      baseChance: 0,
      chance: 0,
      preferLegendary: false,
      label: '一煞起产地珍',
      lockReason: '首卷 0 煞不产天材地宝，升至【一煞】起产出初阶地珍',
    };
  }

  const maxTier: TreasureTier =
    sha >= 3 || realmRank >= 3 || (realmRank >= 2 && sha >= 2 && demonInfusions >= 1)
      ? 3
      : sha >= 2 || realmRank >= 2 || (realmRank >= 1 && sha >= 1)
        ? 2
        : 1;

  const baseChance =
    realmRank === 0
      ? 0.2 + Math.max(0, sha - 1) * 0.12
      : realmRank === 1
        ? 0.22 + sha * 0.12
        : realmRank === 2
          ? 0.32 + sha * 0.12
          : 0.55 + sha * 0.1;

  const chance = Math.min(1, Math.round((baseChance + demonInfusions * 0.14 + (charmActive ? 0.22 : 0) + karmaBonus) * 100) / 100);
  const preferLegendary =
    maxTier >= 3 && (sha >= 4 || realmRank >= 3 || demonInfusions >= 2 || Boolean(opts.karmaHigh));

  return {
    eligible: true,
    maxTier,
    baseChance: Math.round(baseChance * 100) / 100,
    chance,
    preferLegendary,
    label: maxTier === 3 ? '含传说天宝' : maxTier === 2 ? '中阶玄珍池' : '初阶地珍池',
  };
}

/** 暗线事件奇珍按当前梯队上限平滑约束，杜绝低层秘境偷渡传说天宝 */
export function clampTreasureToMaxTier(id: TreasureId, maxTier: TreasureTier): TreasureId {
  const def = HEAVENLY_TREASURE_MAP.get(id);
  if (!def || def.tier <= maxTier) return id;
  if (id === 'treasure_chaos_embryo') return maxTier >= 2 ? 'treasure_blood_orb' : 'treasure_taiyi_gold';
  if (id === 'treasure_primordial_marrow') return maxTier >= 2 ? 'treasure_thunder_dew' : 'treasure_jianmu_branch';
  if (id === 'treasure_lunar_mirror') return 'treasure_jianmu_branch';
  if (id === 'treasure_blood_orb' || id === 'treasure_thunder_dew') return 'treasure_taiyi_gold';
  return 'treasure_taiyi_gold';
}

export interface RollHeavenlyTreasureOpts {
  minTier?: TreasureTier;
  maxTier?: TreasureTier;
  preferLegendary?: boolean;
}

export function rollHeavenlyTreasure(
  rng: Rng,
  optsOrPreferLegendary: boolean | RollHeavenlyTreasureOpts = false,
): HeavenlyTreasureDef {
  const opts: RollHeavenlyTreasureOpts =
    typeof optsOrPreferLegendary === 'boolean'
      ? { preferLegendary: optsOrPreferLegendary, minTier: 1, maxTier: 3 }
      : optsOrPreferLegendary;
  const minTier = opts.minTier ?? 1;
  const maxTier = opts.maxTier ?? 3;
  const preferLegendary = Boolean(opts.preferLegendary);
  const candidates = HEAVENLY_TREASURES.filter((t) => t.tier >= minTier && t.tier <= maxTier);
  const pool = candidates.length > 0 ? candidates : HEAVENLY_TREASURES.filter((t) => t.tier <= maxTier);
  const effectivePool = pool.length > 0 ? pool : HEAVENLY_TREASURES;

  const weighted = effectivePool.map((t) => ({
    item: t,
    w:
      t.tier === 3
        ? preferLegendary
          ? 1.35
          : 0.45
        : t.tier === 2
          ? 1.05
          : maxTier >= 2
            ? 0.85
            : 1,
  }));
  const sum = weighted.reduce((a, b) => a + b.w, 0);
  let r = rng.next() * sum;
  for (const entry of weighted) {
    r -= entry.w;
    if (r <= 0) return entry.item;
  }
  return effectivePool[0]!;
}

function addArtifactExp(art: NatalArtifactState, gainExp: number): NatalArtifactState {
  let level = art.level;
  let exp = art.exp + Math.max(0, Math.floor(gainExp));
  while (level < NATAL_ARTIFACT_MAX_LEVEL) {
    const need = expForArtifactLevel(level);
    if (exp < need) break;
    exp -= need;
    level += 1;
  }
  if (level >= NATAL_ARTIFACT_MAX_LEVEL) exp = 0;
  return { ...art, level, exp };
}

/** 免费认主铸就全队唯一本命法宝（默认选器型，零门槛开启） */
export function awakenNatalArtifact(
  player: PlayerState,
  ownerId?: string,
  customName?: string,
  form: NatalArtifactForm = 'sword',
): { ok: boolean; state: PlayerState; message: string } {
  const existing = normalizeNatalArtifact(player.natalArtifact);
  if (existing) return { ok: true, state: player, message: `本命法宝【${existing.name}】已在丹田温养中。` };
  const deployed = Object.keys(player.formation).filter((id) => player.roster[id]?.owned);
  const chosenOwner = ownerId && player.roster[ownerId]?.owned ? ownerId : deployed[0] ?? 'hero';
  const legacyWeapon = player.weaponSpirit?.itemId
    ? player.inventory.find((i) => i.id === player.weaponSpirit!.itemId)
    : undefined;
  const chosenForm = NATAL_ARTIFACT_FORM_MAP.has(form) ? form : 'sword';
  const defaultFormNames: Record<NatalArtifactForm, string> = {
    sword: '青竹本命剑',
    cauldron: '乾坤青莲鼎',
    mirror: '太虚照神镜',
    seal: '翻天镇岳印',
  };
  const name = customName?.trim()
    ? customName.trim().slice(0, 14)
    : legacyWeapon
      ? `${legacyWeapon.name}·本命`
      : defaultFormNames[chosenForm];
  const artifact: NatalArtifactState = {
    name,
    ownerId: chosenOwner,
    level: 1,
    exp: 0,
    form: chosenForm,
    affinities: emptyAffinities(),
    unlockedPowers: [],
    equippedPowers: [],
  };
  return {
    ok: true,
    state: { ...player, natalArtifact: artifact },
    message: `✦ 滴血认主成功！【${name}（${NATAL_ARTIFACT_FORM_MAP.get(chosenForm)!.name}）】已化为你的本命法宝！`,
  };
}

/** 一宝四态：随时免费切换本命器型（剑 / 鼎 / 镜 / 印），灵蕴等级与神通全保留 */
export function switchArtifactForm(
  player: PlayerState,
  form: NatalArtifactForm,
): { ok: boolean; state: PlayerState; message: string } {
  const art = normalizeNatalArtifact(player.natalArtifact);
  if (!art) return { ok: false, state: player, message: '尚未铸就本命法宝。' };
  const formDef = NATAL_ARTIFACT_FORM_MAP.get(form);
  if (!formDef) return { ok: false, state: player, message: '未知法宝器型。' };
  if (art.form === form) return { ok: true, state: player, message: `当前已为【${formDef.name}】形态。` };
  if (!resolveNatalArtifactStage(art.level, player).canSwitchForms) {
    return {
      ok: false,
      state: player,
      message: '本命法宝升至 Lv.10 蜕变【灵宝】（或渡过第二劫）后，方可自由切换剑/鼎/镜/印四态！',
    };
  }
  return {
    ok: true,
    state: { ...player, natalArtifact: { ...art, form } },
    message: `✦ 【${art.name}】一念化形为【${formDef.name}】（${formDef.triggerHint}）！`,
  };
}

export function rebindNatalArtifact(
  player: PlayerState,
  ownerId: string,
): { ok: boolean; state: PlayerState; message: string } {
  const art = normalizeNatalArtifact(player.natalArtifact);
  if (!art) return { ok: false, state: player, message: '尚未铸就本命法宝。' };
  if (!player.roster[ownerId]?.owned) return { ok: false, state: player, message: '未拥有该道友。' };
  return {
    ok: true,
    state: { ...player, natalArtifact: { ...art, ownerId } },
    message: `✦ 【${art.name}】已随心意改绑，战斗中将随新主出战！`,
  };
}

export function renameNatalArtifact(
  player: PlayerState,
  nextName: string,
): { ok: boolean; state: PlayerState; message: string } {
  const art = normalizeNatalArtifact(player.natalArtifact);
  if (!art) return { ok: false, state: player, message: '尚未铸就本命法宝。' };
  const trimmed = nextName.trim().slice(0, 14);
  if (!trimmed) return { ok: false, state: player, message: '法宝名号不能为空。' };
  return {
    ok: true,
    state: { ...player, natalArtifact: { ...art, name: trimmed } },
    message: `✦ 本命法宝已更名为【${trimmed}】。`,
  };
}

const RARITY_FEED_EXP: Record<Rarity, number> = {
  common: 28,
  uncommon: 50,
  rare: 88,
  epic: 150,
  legendary: 260,
};

export function equipmentFeedExp(item: Equipment): number {
  const base = RARITY_FEED_EXP[item.rarity] ?? 30;
  return base + Math.floor(Math.min(100, item.itemLevel) * 2.2) + item.enhanceLevel * 12;
}

const RARITY_FEED_FRAG_BASE: Record<Rarity, number> = {
  common: 1,
  uncommon: 2,
  rare: 4,
  epic: 7,
  legendary: 12,
};

const FENG_SLOTS = new Set<EquipSlot>(['weapon', 'hands']);
const GANG_SLOTS = new Set<EquipSlot>(['chest', 'legs', 'feet', 'offhand']);

/** 判断单件装备喂入本命法宝时主导滋养哪一条器灵脉络 */
export function equipmentPrimaryAffinity(item: Equipment): ArtifactAffinityKey {
  if (item.effectAffixId && (item.rarity === 'epic' || item.rarity === 'legendary')) return 'sha';
  if (FENG_SLOTS.has(item.slot)) return 'feng';
  if (GANG_SLOTS.has(item.slot)) return 'gang';
  return 'ling';
}

/** 计算单件装备喂入后为四条脉络沉淀的真实灵性值（吃什么长什么！） */
export function equipmentAffinityGain(item: Equipment): ArtifactAffinities {
  const total = equipmentFeedExp(item);
  const gain = emptyAffinities();
  const hasSpecial = Boolean(item.effectAffixId || (item.conditions?.length ?? 0) > 0);

  if (FENG_SLOTS.has(item.slot)) {
    gain.feng += Math.round(total * 0.72);
    gain.sha += Math.round(total * (hasSpecial ? 0.34 : 0.22));
  } else if (GANG_SLOTS.has(item.slot)) {
    gain.gang += Math.round(total * 0.74);
    gain.ling += Math.round(total * 0.22);
    if (hasSpecial) gain.sha += Math.round(total * 0.14);
  } else {
    gain.ling += Math.round(total * 0.72);
    gain.feng += Math.round(total * 0.2);
    if (hasSpecial) gain.sha += Math.round(total * 0.18);
  }
  return gain;
}

/** 列出可安全投喂给本命法宝的多余装备（自动排除已穿戴、收藏、赋予绑定、旧剑灵源） */
export function artifactFeedableEquipment(player: PlayerState): Equipment[] {
  const worn = wornItemIds(player);
  const twinBound = new Set((player.twin?.arts ?? []).map((a) => a.id));
  return player.inventory.filter(
    (item) =>
      !worn.has(item.id) &&
      !item.favorite &&
      !item.inheritance &&
      !twinBound.has(item.id) &&
      player.weaponSpirit?.itemId !== item.id &&
      player.mirrorBait?.itemId !== item.id,
  );
}

/** 按目标脉络筛选可定向投喂的闲置装备（让玩家精准养出想走的器灵品格） */
export function artifactFeedableByAffinity(player: PlayerState, affinity: ArtifactAffinityKey): Equipment[] {
  return artifactFeedableEquipment(player).filter((item) => {
    if (affinity === 'feng') return FENG_SLOTS.has(item.slot);
    if (affinity === 'gang') return GANG_SLOTS.has(item.slot);
    if (affinity === 'sha') return Boolean(item.effectAffixId || (item.conditions?.length ?? 0) > 0);
    return !FENG_SLOTS.has(item.slot) && !GANG_SLOTS.has(item.slot);
  });
}

function summarizeAffinityGain(delta: ArtifactAffinities): string {
  const parts: string[] = [];
  for (const def of ARTIFACT_AFFINITIES) {
    const v = delta[def.key];
    if (v > 0) parts.push(`${def.shortName}+${v}`);
  }
  return parts.join(' · ');
}

/** 吞噬多余装备喂养本命法宝（满 30 级后仍可继续塑灵调整四脉！） */
export function feedEquipmentToArtifact(
  player: PlayerState,
  itemIds: readonly string[],
): {
  ok: boolean;
  state: PlayerState;
  message: string;
  expGained: number;
  affinityGained: ArtifactAffinities;
  fragmentsRefunded: number;
} {
  const art = normalizeNatalArtifact(player.natalArtifact);
  if (!art) {
    return {
      ok: false,
      state: player,
      message: '请先认主铸就本命法宝。',
      expGained: 0,
      affinityGained: emptyAffinities(),
      fragmentsRefunded: 0,
    };
  }
  const allowed = new Set(artifactFeedableEquipment(player).map((i) => i.id));
  const targetIds = new Set(itemIds.filter((id) => allowed.has(id)));
  if (targetIds.size === 0) {
    return {
      ok: false,
      state: player,
      message: '没有可吞噬的闲置装备（已自动保护穿戴/收藏装）。',
      expGained: 0,
      affinityGained: emptyAffinities(),
      fragmentsRefunded: 0,
    };
  }
  let expGained = 0;
  let rawFragSum = 0;
  let affinityGained = emptyAffinities();
  const remaining: Equipment[] = [];
  for (const item of player.inventory) {
    if (targetIds.has(item.id)) {
      expGained += equipmentFeedExp(item);
      rawFragSum += RARITY_FEED_FRAG_BASE[item.rarity] ?? 1;
      affinityGained = addAffinities(affinityGained, equipmentAffinityGain(item));
    } else {
      remaining.push(item);
    }
  }
  // 吞噬闲置装同时返还 50% 装备碎片，彻底终结「喂法宝 vs 拆碎片锻造」的内耗互抢！
  const fragmentsRefunded = Math.max(1, Math.round(rawFragSum * 0.5));
  const veinMult = isPrimaryDaoBranch(player, 'artifact') ? 1.25 : 1;
  const scaledAffinity: ArtifactAffinities = {
    feng: Math.round(affinityGained.feng * veinMult),
    gang: Math.round(affinityGained.gang * veinMult),
    ling: Math.round(affinityGained.ling * veinMult),
    sha: Math.round(affinityGained.sha * veinMult),
  };
  const prevTemp = resolveArtifactTemperament(art.affinities ?? emptyAffinities());
  const leveled = addArtifactExp(art, expGained);
  const nextAffinities = addAffinities(art.affinities ?? emptyAffinities(), scaledAffinity);
  const nextArt: NatalArtifactState = { ...leveled, affinities: nextAffinities };
  const nextTemp = resolveArtifactTemperament(nextAffinities);
  const tierUp = getNatalArtifactTier(nextArt.level).id !== getNatalArtifactTier(art.level).id;
  const tempChanged = nextTemp.id !== prevTemp.id && nextTemp.id !== 'unformed';
  const veinText = summarizeAffinityGain(scaledAffinity);

  let nextState: PlayerState = { ...player, inventory: remaining, natalArtifact: nextArt };
  if (fragmentsRefunded > 0) {
    const fragTx = transactItems(nextState, { gain: [{ itemId: 'equipment_fragments', count: fragmentsRefunded }] });
    if (fragTx.ok) nextState = fragTx.state;
  }
  let secretNote = '';
  const hiddenRecipe = detectHiddenArtifactRecipe(nextAffinities);
  if (hiddenRecipe === 'extremist') {
    const disc = grantSecretDiscovery(nextState, 'secret_artifact_extremist');
    nextState = disc.state;
    if (disc.newlyDiscovered) secretNote = ' ✦ 触发隐藏异变【偏执器灵·剑魔入道】！';
  } else if (hiddenRecipe === 'chaos_balance') {
    const disc = grantSecretDiscovery(nextState, 'secret_artifact_chaos');
    nextState = disc.state;
    if (disc.newlyDiscovered) secretNote = ' ✦ 触发隐藏食谱【混沌道胎·四脉绝衡】！';
  }

  const fragNote = fragmentsRefunded > 0 ? ` · 返还装备碎片 +${fragmentsRefunded}` : '';
  const note =
    (tierUp
      ? `✦ 【${nextArt.name}】吞噬 ${targetIds.size} 件器物晋升【${getNatalArtifactTier(nextArt.level).label} Lv.${nextArt.level}】（${veinText}${fragNote}）！`
      : tempChanged
        ? `✦ 【${nextArt.name}】灵性蜕变为【${nextTemp.name}】！（${veinText}${fragNote}）`
        : `✦ 【${nextArt.name}】吞噬 ${targetIds.size} 件装备：灵蕴 +${expGained}（${veinText}${fragNote}）。`) + secretNote;

  return {
    ok: true,
    state: nextState,
    expGained,
    affinityGained: scaledAffinity,
    fragmentsRefunded,
    message: note,
  };
}

/** 用淬灵石定向注入指定器灵脉络（每颗 +35 灵蕴，可精准重塑四脉品格，满级亦可继续调脉！） */
export function feedGearMatsToArtifact(
  player: PlayerState,
  stoneCount = 5,
  targetAffinity?: ArtifactAffinityKey,
): { ok: boolean; state: PlayerState; message: string } {
  const art = normalizeNatalArtifact(player.natalArtifact);
  if (!art) return { ok: false, state: player, message: '请先认主铸就本命法宝。' };
  const n = Math.max(1, Math.floor(stoneCount));
  const tx = transactItems(player, { cost: [{ itemId: 'enhance_stone', count: n }] });
  if (!tx.ok) return { ok: false, state: player, message: `淬灵石不足（需 ${n} 颗）。` };
  const expGain = n * 35;
  const delta: Partial<ArtifactAffinities> = targetAffinity
    ? { [targetAffinity]: Math.round(expGain * 0.85) }
    : {
        feng: Math.round(expGain * 0.25),
        gang: Math.round(expGain * 0.25),
        ling: Math.round(expGain * 0.25),
        sha: Math.round(expGain * 0.25),
      };
  const prevTemp = resolveArtifactTemperament(art.affinities ?? emptyAffinities());
  const leveled = addArtifactExp(art, expGain);
  const nextAffinities = addAffinities(art.affinities ?? emptyAffinities(), delta);
  const nextArt: NatalArtifactState = { ...leveled, affinities: nextAffinities };
  const nextTemp = resolveArtifactTemperament(nextAffinities);
  const veinLabel = targetAffinity ? ARTIFACT_AFFINITY_MAP.get(targetAffinity)?.name ?? targetAffinity : '四脉均衡';
  const tempNote =
    nextTemp.id !== prevTemp.id && nextTemp.id !== 'unformed' ? ` · 器灵化为【${nextTemp.name}】` : '';
  let nextState: PlayerState = { ...tx.state, natalArtifact: nextArt };
  let secretNote = '';
  const hiddenRecipe = detectHiddenArtifactRecipe(nextAffinities);
  if (hiddenRecipe === 'extremist') {
    const disc = grantSecretDiscovery(nextState, 'secret_artifact_extremist');
    nextState = disc.state;
    if (disc.newlyDiscovered) secretNote = ' ✦ 触发隐藏异变【偏执器灵·剑魔入道】！';
  } else if (hiddenRecipe === 'chaos_balance') {
    const disc = grantSecretDiscovery(nextState, 'secret_artifact_chaos');
    nextState = disc.state;
    if (disc.newlyDiscovered) secretNote = ' ✦ 触发隐藏食谱【混沌道胎·四脉绝衡】！';
  }
  return {
    ok: true,
    state: nextState,
    message: `✦ 耗 ${n} 颗淬灵石注入【${veinLabel}】，灵蕴 +${expGain}（Lv.${nextArt.level}${tempNote}）！${secretNote}`,
  };
}

/** 将旧版孤岛材料「留影矿」无损折算进本命法宝灵蕴与煞蚀/灵枢脉（每块 +180 灵蕴） */
export function absorbLegacySpiritOre(player: PlayerState): { ok: boolean; state: PlayerState; message: string } {
  const ore = player.materials?.mat_ore_spirit ?? 0;
  if (ore <= 0) return { ok: false, state: player, message: '当前无留影矿可折算。' };
  const art = normalizeNatalArtifact(player.natalArtifact);
  if (!art) {
    return { ok: false, state: player, message: '请先在上方铸就本命法宝，再化入留影矿。' };
  }
  const tx = transactItems(player, { cost: [{ itemId: 'mat_ore_spirit', count: ore }] });
  if (!tx.ok) return { ok: false, state: player, message: tx.message };
  const expGain = ore * SPIRIT_ORE_TO_ARTIFACT_EXP;
  const leveled = addArtifactExp(art, expGain);
  const nextAffinities = addAffinities(art.affinities ?? emptyAffinities(), {
    sha: Math.round(expGain * 0.65),
    ling: Math.round(expGain * 0.35),
  });
  const nextArt: NatalArtifactState = { ...leveled, affinities: nextAffinities };
  let nextState: PlayerState = { ...tx.state, natalArtifact: nextArt };
  const hiddenRecipe = detectHiddenArtifactRecipe(nextAffinities);
  if (hiddenRecipe === 'extremist') nextState = grantSecretDiscovery(nextState, 'secret_artifact_extremist').state;
  else if (hiddenRecipe === 'chaos_balance') nextState = grantSecretDiscovery(nextState, 'secret_artifact_chaos').state;
  return {
    ok: true,
    state: nextState,
    message: `✦ 已将 ${ore} 块旧版留影矿化入【${nextArt.name}】，灵蕴 +${expGain}（煞蚀+${Math.round(expGain * 0.65)} · 灵枢+${Math.round(expGain * 0.35)}）！`,
  };
}

export type TreasureUseMode = 'infuse_artifact' | 'consume_dao' | 'auction_market';

/**
 * 天材地宝「一物三用」核心抉择：
 * 1) infuse_artifact: 祭炼本命法宝（大额灵蕴 + 精准灌注对应脉络 + 永久解锁神通进神通库）
 * 2) consume_dao    : 吞服证道（修为 +160 · 悟道印 +12）
 * 3) auction_market : 坊市寄拍（灵石 +160 · 寻访缘分 +22）
 */
export function useHeavenlyTreasure(
  player: PlayerState,
  treasureId: TreasureId,
  mode: TreasureUseMode,
): { ok: boolean; state: PlayerState; message: string } {
  const def = HEAVENLY_TREASURE_MAP.get(treasureId);
  if (!def) return { ok: false, state: player, message: '未知天材地宝。' };
  const bag = normalizeTreasures(player.treasures);
  const owned = bag[treasureId] ?? 0;
  if (owned < 1) return { ok: false, state: player, message: `行囊中暂无【${def.name}】。` };

  const nextBag = { ...bag };
  if (owned === 1) delete nextBag[treasureId];
  else nextBag[treasureId] = owned - 1;

  if (mode === 'infuse_artifact') {
    const baseArt = normalizeNatalArtifact(player.natalArtifact);
    if (!baseArt) {
      return { ok: false, state: player, message: '请先在上方铸就本命法宝，再祭炼天材地宝。' };
    }
    const ensured = player;
    const leveled = addArtifactExp(baseArt, def.artifactExp);
    const nextAffinities = addAffinities(baseArt.affinities ?? emptyAffinities(), def.affinityBias);
    const unlocked = leveled.unlockedPowers.includes(treasureId)
      ? leveled.unlockedPowers
      : [...leveled.unlockedPowers, treasureId];
    const previewState: PlayerState = {
      ...ensured,
      natalArtifact: { ...leveled, affinities: nextAffinities, unlockedPowers: unlocked },
    };
    const slotCap = artifactPowerSlotCount(leveled.level, previewState);
    const equipped =
      !leveled.equippedPowers.includes(treasureId) && leveled.equippedPowers.length < slotCap
        ? [...leveled.equippedPowers, treasureId]
        : leveled.equippedPowers;
    const nextArt: NatalArtifactState = {
      ...leveled,
      affinities: nextAffinities,
      unlockedPowers: unlocked,
      equippedPowers: equipped,
    };
    let nextState: PlayerState = { ...ensured, treasures: nextBag, natalArtifact: nextArt };
    const hiddenRecipe = detectHiddenArtifactRecipe(nextAffinities);
    if (hiddenRecipe === 'extremist') nextState = grantSecretDiscovery(nextState, 'secret_artifact_extremist').state;
    else if (hiddenRecipe === 'chaos_balance') nextState = grantSecretDiscovery(nextState, 'secret_artifact_chaos').state;
    const newPower = !baseArt.unlockedPowers.includes(treasureId);
    const veinText = summarizeAffinityGain(normalizeAffinities(def.affinityBias));
    return {
      ok: true,
      state: nextState,
      message: newPower
        ? `✦ 将【${def.name}】祭入【${nextArt.name}】：灵蕴 +${def.artifactExp}（${veinText}），永久解锁神通「${def.powerName}」！`
        : `✦ 将【${def.name}】祭入【${nextArt.name}】：灵蕴 +${def.artifactExp}（${veinText}，Lv.${nextArt.level}）！`,
    };
  }

  if (mode === 'consume_dao') {
    const bonusMult = def.rarity === 'legendary' ? 1.35 : 1;
    const xiuweiGain = Math.round(TREASURE_CONSUME_XIUWEI * bonusMult);
    const sealGain = Math.round(TREASURE_CONSUME_SEALS * bonusMult);
    const tx = transactItems({ ...player, treasures: nextBag }, { gain: [{ itemId: 'xiuwei', count: xiuweiGain }] });
    if (!tx.ok) return { ok: false, state: player, message: tx.message };
    const prevMeta = tx.state.expeditionMeta ?? { seals: 0, highestClearedTierByRealm: {}, talents: {} };
    const nextState: PlayerState = {
      ...tx.state,
      expeditionMeta: { ...prevMeta, seals: (prevMeta.seals ?? 0) + sealGain },
    };
    return {
      ok: true,
      state: nextState,
      message: `✦ 炼化吞服【${def.name}】：修为 +${xiuweiGain} · 悟道印 +${sealGain}！`,
    };
  }

  // auction_market（V26 单通货收敛：寄拍产灵石 + 悟道印，前后端共用 getTreasureAuctionReward 唯一真源）
  const { gold: goldGain, daoSeals: sealGain } = getTreasureAuctionReward(def);
  const tx = transactItems(
    { ...player, treasures: nextBag },
    {
      gain: [{ itemId: 'gold', count: goldGain }],
    },
  );
  if (!tx.ok) return { ok: false, state: player, message: tx.message };
  const prevMeta = tx.state.expeditionMeta ?? { seals: 0, highestClearedTierByRealm: {}, talents: {} };
  const nextState: PlayerState = {
    ...tx.state,
    expeditionMeta: { ...prevMeta, seals: (prevMeta.seals ?? 0) + sealGain },
  };
  return {
    ok: true,
    state: nextState,
    message: `✦ 【${def.name}】在云游坊市高价拍出：灵石 +${goldGain} · 悟道印 +${sealGain}！`,
  };
}

/** 在永久解锁的神通库中随时免费装配/卸下奇珍神通 */
export function toggleArtifactPower(
  player: PlayerState,
  treasureId: TreasureId,
): { ok: boolean; state: PlayerState; message: string } {
  const art = normalizeNatalArtifact(player.natalArtifact);
  if (!art) return { ok: false, state: player, message: '尚未铸就本命法宝。' };
  if (!art.unlockedPowers.includes(treasureId)) {
    return { ok: false, state: player, message: '请先祭炼对应天材地宝解锁该神通。' };
  }
  const def = HEAVENLY_TREASURE_MAP.get(treasureId)!;
  if (art.equippedPowers.includes(treasureId)) {
    return {
      ok: true,
      state: {
        ...player,
        natalArtifact: { ...art, equippedPowers: art.equippedPowers.filter((p) => p !== treasureId) },
      },
      message: `已卸下法宝神通【${def.powerName}】。`,
    };
  }
  const cap = artifactPowerSlotCount(art.level, player);
  if (cap <= 0) {
    return { ok: false, state: player, message: '铸就本命法宝 Lv.1 即开第 1 神通槽，Lv.20、主修万物器灵道或喂出【混沌道胎】可开双槽！' };
  }
  const nextEquipped =
    art.equippedPowers.length >= cap
      ? [...art.equippedPowers.slice(1), treasureId]
      : [...art.equippedPowers, treasureId];
  return {
    ok: true,
    state: { ...player, natalArtifact: { ...art, equippedPowers: nextEquipped } },
    message: `✦ 本命法宝已装配神通【${def.powerName}】！`,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 战斗注入 & CombatRuleBus 规则（四态器型 × 四脉属性 × 器灵品格 × 奇珍神通）
// ═══════════════════════════════════════════════════════════════════════════

export function applyNatalArtifactOnStart(player: PlayerState, state: BattleState): void {
  const art = normalizeNatalArtifact(player.natalArtifact);
  if (!art) return;
  const tier = getNatalArtifactTier(art.level);
  const form = art.form ?? 'sword';
  const formDef = NATAL_ARTIFACT_FORM_MAP.get(form) ?? NATAL_ARTIFACT_FORMS[0]!;
  const affinities = art.affinities ?? emptyAffinities();
  const temp = resolveArtifactTemperament(affinities);
  const owner =
    state.player.units.find((u) => !u.shadeOf && u.templateId === art.ownerId) ??
    state.player.units.find((u) => !u.shadeOf);
  if (!owner) return;

  state.natalArtifact = {
    name: art.name,
    ownerId: owner.templateId,
    tier: tier.id,
    form,
    temperament: temp.id,
    affinities,
    level: art.level,
    powers: [...art.equippedPowers],
    aegisUsed: false,
  };

  // 1. 等级共鸣 + 四脉差异化面板加成（喂什么长什么，实战立竿见影！）
  const fengB = affinityScaleBonus(affinities.feng);
  const gangB = affinityScaleBonus(affinities.gang);
  const lingB = affinityScaleBonus(affinities.ling);
  const shaB = affinityScaleBonus(affinities.sha);

  const atkScale = 1 + 0.03 + art.level * 0.014 + fengB * 0.55;
  const hpScale = 1 + 0.02 + art.level * 0.01 + gangB * 0.65;
  owner.atk = Math.max(1, Math.round(owner.atk * atkScale));
  owner.maxHp = Math.max(1, Math.round(owner.maxHp * hpScale));
  owner.hp = Math.min(owner.maxHp, Math.round(owner.hp * hpScale));
  if (fengB > 0) {
    owner.critRating += Math.round(fengB * 180);
    owner.penRating += Math.round(fengB * 150);
  }
  if (gangB > 0) {
    owner.def = Math.max(1, Math.round(owner.def * (1 + gangB * 0.5)));
    owner.res = Math.max(1, Math.round(owner.res * (1 + gangB * 0.5)));
  }
  if (lingB > 0) {
    owner.spd = Math.max(1, Math.round(owner.spd * (1 + lingB * 0.28)));
    owner.qi = Math.min(owner.maxQi, owner.qi + Math.round(lingB * 45));
  }
  if (shaB > 0) {
    owner.critDmgRating += Math.round(shaB * 220);
    owner.lifesteal = Math.min(0.55, owner.lifesteal + Number((shaB * 0.22).toFixed(3)));
  }

  // 2. 器灵品格开战质变 + 隐藏食谱异变
  const hiddenRecipe = detectHiddenArtifactRecipe(affinities);
  if (hiddenRecipe === 'extremist') {
    owner.hp = Math.max(1, Math.floor(owner.hp * 0.95));
    owner.critDmgRating += 220;
    owner.lifesteal = Math.min(0.65, owner.lifesteal + 0.18);
    state.log.push(`✦ 【隐藏异变·偏执器灵】${art.name}嗜灵发狂：开战损 5% 血，暴伤 +220、吸血 +18%！`);
  } else if (hiddenRecipe === 'chaos_balance') {
    for (const u of state.player.units) {
      if (u.shadeOf) continue;
      u.atk = Math.max(1, Math.round(u.atk * 1.1));
      u.maxHp = Math.max(1, Math.round(u.maxHp * 1.1));
      u.hp = Math.min(u.maxHp, Math.round(u.hp * 1.1));
    }
    state.log.push(`✦ 【隐藏食谱·混沌道胎】四脉绝衡共生，全队攻血 +10%！`);
  }
  if (temp.id === 'mountain_ward') {
    owner.shield += Math.max(1, Math.floor(owner.maxHp * 0.14));
  } else if (temp.id === 'celestial_loom') {
    owner.qi = Math.min(owner.maxQi, owner.qi + 18);
  } else if (temp.id === 'chaos_embryo' && hiddenRecipe !== 'chaos_balance') {
    for (const u of state.player.units) {
      if (u.shadeOf) continue;
      u.atk = Math.max(1, Math.round(u.atk * 1.08));
      u.maxHp = Math.max(1, Math.round(u.maxHp * 1.08));
      u.hp = Math.min(u.maxHp, Math.round(u.hp * 1.08));
    }
  }

  const powerNames = art.equippedPowers
    .map((pid) => HEAVENLY_TREASURE_MAP.get(pid)?.powerName)
    .filter(Boolean)
    .join('·');
  state.log.push(
    `本命法宝【${art.name === formDef.name ? art.name : `${art.name}·${formDef.name}`}（${tier.label} Lv.${art.level} · ${temp.name}）】随${owner.name}出战${powerNames ? ` · 神通：${powerNames}` : ''}！`,
  );

  if (tier.id === 'primordial') {
    for (const u of state.player.units) {
      if (!u.shadeOf) u.finalDmgBonus += 0.12;
    }
    state.log.push(`✦ 【${art.name}·鸿蒙灵域】展开，全队终伤 +12%！`);
  }
  if (art.equippedPowers.includes('treasure_jianmu_branch')) {
    for (const u of state.player.units) {
      if (!u.shadeOf) u.shield += Math.max(1, Math.floor(u.maxHp * 0.16));
    }
  }
  if (art.equippedPowers.includes('treasure_primordial_marrow')) {
    for (const u of state.player.units) {
      if (!u.shadeOf) u.qi = Math.min(u.maxQi, u.qi + 15);
    }
  }
}

function isPlayerUnit(owner: UnitRuntime, ctx: RuleBusContext): boolean {
  return ctx.state.player.units.includes(owner);
}

function applySoulReaverHeal(owner: UnitRuntime, totalDealt: number, ctx: RuleBusContext, artName: string): void {
  if (totalDealt <= 0 || !isLiving(owner)) return;
  const healAmt = Math.max(1, Math.floor(totalDealt * 0.25));
  const h = ctx.actions.healUnit(owner, owner, healAmt, {
    source: 'natal_artifact',
    resonanceName: `噬魂器灵·${artName}`,
    chainGroupId: ctx.chainGroupId,
    chainDepth: ctx.chainDepth,
    report: (applied) => `【噬魂器灵】汲魂回血 ${applied}`,
  });
  if (h.overflow > 0) {
    ctx.dispatchNested('on_overheal', { actor: owner, target: owner, overflow: h.overflow, chainFrom: '噬魂器灵' });
  }
}

function triggerEquippedTreasurePowers(
  art: BattleNatalArtifact,
  owner: UnitRuntime,
  primaryTarget: UnitRuntime | undefined,
  hadShieldBefore: boolean,
  absorbedBefore: number,
  ctx: RuleBusContext,
): void {
  const powers = art.powers;

  // 神通联动 1：太乙青金（破盾震全体 + 触发 on_shield_break 因果）
  if (powers.includes('treasure_taiyi_gold')) {
    if (primaryTarget && hadShieldBefore && primaryTarget.shield <= 0) {
      ctx.dispatchNested('on_shield_break', { actor: owner, target: primaryTarget, absorbed: absorbedBefore, chainFrom: art.name });
    }
    const splash = scaleChainValue(Math.floor(owner.atk * 0.35), ctx.chainDepth);
    for (const foe of ctx.foes.filter((u) => isLiving(u))) {
      ctx.actions.dealRuleDamage(owner, foe, splash, {
        source: 'natal_artifact',
        bypassShield: true,
        resonanceName: '神通·青金裂甲',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (d) => `【青金裂甲】震伤 ${foe.name} ${d}`,
      });
    }
  }

  // 神通联动 2：九霄雷劫液（跳雷邻格）
  if (powers.includes('treasure_thunder_dew') && primaryTarget) {
    const neighbor = ctx.foes.find((u) => u !== primaryTarget && isLiving(u) && isAdjacent(u.slot, primaryTarget.slot));
    if (neighbor) {
      const arcDmg = scaleChainValue(Math.floor(owner.atk * 0.45), ctx.chainDepth);
      ctx.actions.dealRuleDamage(owner, neighbor, arcDmg, {
        source: 'natal_artifact',
        resonanceName: '神通·雷液九折',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (d) => `【雷液九折】电弧跳击 ${neighbor.name} ${d}`,
      });
    }
  }

  // 神通联动 3：赤焰丹心（全队回血 6% + 触发 on_overheal 因果！）
  if (powers.includes('treasure_crimson_heart')) {
    for (const mate of ctx.allies.filter((u) => !u.shadeOf && isLiving(u))) {
      const h = ctx.actions.healUnit(owner, mate, Math.max(1, Math.floor(mate.maxHp * 0.06)), {
        source: 'natal_artifact',
        resonanceName: '神通·丹心回春',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (applied) => `【丹心回春】为 ${mate.name} 回血 ${applied}`,
      });
      if (h.overflow > 0) {
        ctx.dispatchNested('on_overheal', { actor: owner, target: mate, overflow: h.overflow, chainFrom: '丹心回春' });
      }
    }
  }

  // 神通联动 4：血煞魔珠（必暴 + 叠 2 层流血，直接触发 on_crit + on_dot_apply 因果！）
  if (powers.includes('treasure_blood_orb') && primaryTarget && isLiving(primaryTarget)) {
    ctx.actions.applyStatus(owner, primaryTarget, 'bleed', 2, { layers: 2, value: 0.045 });
    ctx.dispatchNested('on_crit', { actor: owner, target: primaryTarget, chainFrom: '血珠蚀心' });
    ctx.dispatchNested('on_dot_apply', { actor: owner, target: primaryTarget, chainFrom: '血珠蚀心' });
  }

  // 神通联动 5：太阴玄镜片（为主人补 14 气）
  if (powers.includes('treasure_lunar_mirror')) {
    ctx.actions.grantQi(owner, owner, 14, {
      source: 'natal_artifact',
      resonanceName: '神通·玄镜追影',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
    });
  }

  // 神通联动 6：建木残枝（为最低血友军加 12% 护盾）
  if (powers.includes('treasure_jianmu_branch')) {
    const lowestAlly = ctx.allies
      .filter((u) => !u.shadeOf && isLiving(u))
      .sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))[0];
    if (lowestAlly) {
      ctx.actions.grantShield(owner, lowestAlly, Math.max(1, Math.floor(lowestAlly.maxHp * 0.12)), {
        source: 'natal_artifact',
        resonanceName: '神通·建木护脉',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (amt) => `【建木护脉】为 ${lowestAlly.name} 加盾 ${amt}`,
      });
    }
  }
}

registerBusRule({
  id: 'natal:artifact_strike',
  source: 'field',
  name: '本命法宝出战',
  priority: 35,
  perUnitTurnLimit: 1,
  triggers: ['on_direct_hit', 'on_skill_cast'],
  run(owner, ctx) {
    const art = ctx.state.natalArtifact;
    if (!art || !isPlayerUnit(owner, ctx) || ctx.actor !== owner || owner.templateId !== art.ownerId || !ctx.isSkill) {
      return false;
    }
    const livingFoes = ctx.foes.filter((u) => isLiving(u)).sort((a, b) => a.hp - b.hp || a.slot - b.slot);
    const target = livingFoes[0];
    const chaosBonus = art.temperament === 'chaos_embryo' ? 1.12 : 1;
    const baseRatio = (0.32 + art.level * 0.022) * chaosBonus;
    let totalDealt = 0;
    let hadShieldBefore = false;
    let absorbedBefore = 0;

    if (art.form === 'cauldron') {
      // 乾坤丹鼎：为最残血 2 名友军回血并立盾，满血溢出天然引爆【溢疗】因果！
      const gangMult = (1 + affinityScaleBonus(art.affinities.gang)) * (art.temperament === 'mountain_ward' ? 1.18 : 1) * chaosBonus;
      const mates = ctx.allies
        .filter((u) => !u.shadeOf && isLiving(u))
        .sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))
        .slice(0, 2);
      for (const mate of mates) {
        const healAmt = Math.max(1, Math.floor(mate.maxHp * (0.075 + art.level * 0.002) * gangMult));
        const h = ctx.actions.healUnit(owner, mate, healAmt, {
          source: 'natal_artifact',
          resonanceName: `丹鼎·${art.name}`,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (applied) => `【本命法宝·${art.name}（乾坤丹鼎）】滋养 ${mate.name} 回血 ${applied}`,
        });
        if (h.overflow > 0) {
          ctx.dispatchNested('on_overheal', { actor: owner, target: mate, overflow: h.overflow, chainFrom: art.name });
        }
        const shieldAmt = Math.max(1, Math.floor(mate.maxHp * (0.09 + art.level * 0.0025) * gangMult));
        ctx.actions.grantShield(owner, mate, shieldAmt, {
          source: 'natal_artifact',
          resonanceName: `丹鼎·${art.name}`,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (amt) => `【本命法宝·${art.name}（乾坤丹鼎）】为 ${mate.name} 立盾 ${amt}`,
        });
      }
      triggerEquippedTreasurePowers(art, owner, target, false, 0, ctx);
      return mates.length > 0;
    }

    if (!target) return false;

    const hasDot = (u: UnitRuntime) =>
      u.statuses.some((s) => s.statusId === 'bleed' || s.statusId === 'poison' || s.statusId === 'burn');

    if (art.form === 'seal') {
      // 翻天镇印：群体镇压全体敌人，对盾伤 +60%！
      const sealScale =
        baseRatio *
        0.62 *
        (1 + affinityScaleBonus(art.affinities.ling) * 0.6 + affinityScaleBonus(art.affinities.feng) * 0.4) *
        (art.temperament === 'sword_bone' ? 1.18 : 1);
      for (const foe of livingFoes) {
        let raw = Math.floor(owner.atk * sealScale);
        if (foe.shield > 0) raw = Math.floor(raw * 1.6);
        if (art.temperament === 'soul_reaver' && hasDot(foe)) raw = Math.floor(raw * 1.18);
        const foeHadShield = foe.shield > 0;
        const dmg = scaleChainValue(raw, ctx.chainDepth);
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'natal_artifact',
          resonanceName: `镇印·${art.name}`,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: art.name,
          report: (dealt) => `【本命法宝·${art.name}（翻天镇印）】镇压 ${foe.name} ${dealt}！`,
        });
        totalDealt += res.dealt;
        if (foe === target) {
          hadShieldBefore = foeHadShield;
          absorbedBefore = res.absorbed;
        }
        if (foeHadShield && foe.shield <= 0) {
          ctx.dispatchNested('on_shield_break', { actor: owner, target: foe, absorbed: res.absorbed, chainFrom: art.name });
        }
      }
    } else if (art.form === 'mirror') {
      // 太虚玄镜：折射灵光伤敌并挂流血 + 主人补 8 气
      const shaMult = (1 + affinityScaleBonus(art.affinities.sha)) * (art.temperament === 'soul_reaver' && hasDot(target) ? 1.18 : 1);
      const dmg = scaleChainValue(Math.floor(owner.atk * baseRatio * 0.78 * shaMult), ctx.chainDepth);
      hadShieldBefore = target.shield > 0;
      const res = ctx.actions.dealRuleDamage(owner, target, dmg, {
        source: 'natal_artifact',
        resonanceName: `玄镜·${art.name}`,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: art.name,
        report: (dealt) => `【本命法宝·${art.name}（太虚玄镜）】映照蚀伤 ${target.name} ${dealt}！`,
      });
      totalDealt += res.dealt;
      absorbedBefore = res.absorbed;
      if (isLiving(target)) {
        ctx.actions.applyStatus(owner, target, 'bleed', 2, { layers: 1, value: 0.045 });
        ctx.dispatchNested('on_dot_apply', { actor: owner, target, chainFrom: art.name });
      }
      ctx.actions.grantQi(owner, owner, 8, {
        source: 'natal_artifact',
        resonanceName: `玄镜·${art.name}`,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
      });
    } else {
      // 诛邪剑胚（默认）：高倍率残血单斩
      const powers = art.powers;
      const fengMult =
        (1 + affinityScaleBonus(art.affinities.feng)) *
        (art.temperament === 'sword_bone' ? 1.18 : 1) *
        (art.temperament === 'soul_reaver' && hasDot(target) ? 1.18 : 1);
      let rawDmg = Math.floor(owner.atk * baseRatio * fengMult);
      if (powers.includes('treasure_taiyi_gold') && target.shield > 0) {
        rawDmg = Math.floor(rawDmg * 1.9);
      }
      if (powers.includes('treasure_chaos_embryo')) {
        rawDmg += Math.floor(Math.max(0, target.maxHp - target.hp) * 0.12);
      }
      if (powers.includes('treasure_blood_orb')) {
        rawDmg = Math.floor(rawDmg * 1.35);
      }
      const dmg = scaleChainValue(rawDmg, ctx.chainDepth);
      hadShieldBefore = target.shield > 0;
      const res = ctx.actions.dealRuleDamage(owner, target, dmg, {
        source: 'natal_artifact',
        bypassShield: art.temperament === 'sword_bone' && !hadShieldBefore,
        resonanceName: `法宝·${art.name}`,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: art.name,
        report: (dealt) => `【本命法宝·${art.name}】化灵追斩 ${target.name} ${dealt}！`,
      });
      totalDealt += res.dealt;
      absorbedBefore = res.absorbed;
    }

    if (art.temperament === 'soul_reaver' && totalDealt > 0) {
      applySoulReaverHeal(owner, totalDealt, ctx, art.name);
    }

    triggerEquippedTreasurePowers(art, owner, target, hadShieldBefore, absorbedBefore, ctx);
    return totalDealt > 0;
  },
});

// 太虚玄镜器型专属高频触发：己方暴击或分身消散时，自动折射灵光叠流血并补气！
registerBusRule({
  id: 'natal:mirror_form_refract',
  source: 'field',
  name: '本命玄镜折射',
  priority: 34,
  perUnitTurnLimit: 2,
  triggers: ['on_crit', 'on_shadow_vanish'],
  run(owner, ctx) {
    const art = ctx.state.natalArtifact;
    if (!art || art.form !== 'mirror' || !isPlayerUnit(owner, ctx)) return false;
    const bound = ctx.allies.find((u) => !u.shadeOf && isLiving(u) && u.templateId === art.ownerId);
    if (bound !== owner) return false;
    const foe = ctx.foes.filter((u) => isLiving(u)).sort((a, b) => a.hp - b.hp)[0];
    if (!foe) return false;
    const shaMult = 1 + affinityScaleBonus(art.affinities.sha);
    const dmg = scaleChainValue(Math.floor(owner.atk * (0.24 + art.level * 0.012) * shaMult), ctx.chainDepth);
    const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
      source: 'natal_artifact',
      resonanceName: `玄镜折射·${art.name}`,
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      report: (d) => `【本命法宝·${art.name}（玄镜折射）】灵光蚀伤 ${foe.name} ${d} 并叠流血！`,
    });
    if (isLiving(foe)) {
      ctx.actions.applyStatus(owner, foe, 'bleed', 2, { layers: 1, value: 0.04 });
      ctx.dispatchNested('on_dot_apply', { actor: owner, target: foe, chainFrom: `${art.name}·玄镜` });
    }
    ctx.actions.grantQi(owner, owner, 6, {
      source: 'natal_artifact',
      resonanceName: `玄镜折射·${art.name}`,
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
    });
    if (art.temperament === 'soul_reaver' && res.dealt > 0) {
      applySoulReaverHeal(owner, res.dealt, ctx, art.name);
    }
    return res.dealt > 0;
  },
});

registerBusRule({
  id: 'natal:lunar_mirror_vanish',
  source: 'field',
  name: '法宝神通·玄镜追影',
  priority: 36,
  perUnitTurnLimit: 2,
  triggers: ['on_shadow_vanish'],
  run(owner, ctx) {
    const art = ctx.state.natalArtifact;
    if (!art || !art.powers.includes('treasure_lunar_mirror') || !isPlayerUnit(owner, ctx)) return false;
    const bound = ctx.allies.find((u) => !u.shadeOf && isLiving(u) && u.templateId === art.ownerId);
    if (bound !== owner) return false;
    const foe = ctx.foes.filter((u) => isLiving(u)).sort((a, b) => a.hp - b.hp)[0];
    if (!foe) return false;
    const dmg = scaleChainValue(Math.floor(owner.atk * 0.5), ctx.chainDepth);
    const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
      source: 'natal_artifact',
      resonanceName: '神通·玄镜追影',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      report: (d) => `【玄镜追影】借影消散斩伤 ${foe.name} ${d}！`,
    });
    return res.dealt > 0;
  },
});

registerBusRule({
  id: 'natal:immortal_aegis',
  source: 'field',
  name: '仙器护主',
  priority: 25,
  perUnitTurnLimit: 1,
  triggers: ['on_ally_attacked'],
  run(owner, ctx) {
    const art = ctx.state.natalArtifact;
    if (
      !art ||
      art.aegisUsed ||
      (art.tier !== 'immortal' && art.tier !== 'primordial') ||
      !isPlayerUnit(owner, ctx) ||
      owner.templateId !== art.ownerId ||
      ctx.target !== owner ||
      !isLiving(owner)
    ) {
      return false;
    }
    if (owner.hp > owner.maxHp * 0.28) return false;
    art.aegisUsed = true;
    const shieldAmt = Math.max(1, Math.floor(owner.maxHp * 0.28));
    ctx.actions.grantShield(owner, owner, shieldAmt, {
      source: 'natal_artifact',
      resonanceName: `仙器护主·${art.name}`,
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      report: (amt) => `✦ 【仙器护主·${art.name}】化光护住 ${owner.name}，生成 ${amt} 护盾！`,
    });
    return true;
  },
});
