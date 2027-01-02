import type { BattleState, Rng, UnitRuntime } from '../shared/types.js';
import { isAdjacent } from '../formation/grid.js';
import { isLiving } from '../combat/lifecycle.js';
import { registerBusRule, scaleChainValue, type RuleBusContext } from '../combat/ruleBus.js';

export type BlessingPoolTier = 'mortal' | 'spirit' | 'mystic' | 'earth' | 'immortal' | 'primordial';
export type BlessingTag = '破盾' | '连携' | '续航' | '暗影' | '爆发' | '贪婪';

export const BLESSING_TIER_META: Record<
  BlessingPoolTier,
  { label: string; short: string; order: number }
> = {
  mortal: { label: '凡品', short: '凡', order: 0 },
  spirit: { label: '灵品', short: '灵', order: 1 },
  mystic: { label: '玄品', short: '玄', order: 2 },
  earth: { label: '地品', short: '地', order: 3 },
  immortal: { label: '仙品', short: '仙', order: 4 },
  primordial: { label: '鸿蒙禁忌', short: '鸿蒙', order: 5 },
};

export interface BlessingPoolOdds {
  mortal: number;
  spirit: number;
  mystic: number;
  earth: number;
  immortal: number;
  primordial: number;
}

export interface ExpeditionBlessingDef {
  id: string;
  name: string;
  rarity: 'rare' | 'epic' | 'legendary';
  /** 六阶天道秘宝池分级：凡品 / 灵品 / 玄品 / 地品 / 仙品 / 鸿蒙禁忌 */
  poolTier: BlessingPoolTier;
  tag: BlessingTag;
  /** 双刃剑魔契标记（高代价换质变） */
  isPact?: boolean;
  /** 同名叠重上限（默认 3 重） */
  maxRank?: number;
  blurb: string;
  /** 开战时一次性注入到 BattleState / 单位（支持升重 rank 1~3） */
  onBattleStart?: (state: BattleState, rank: number) => void;
}

export interface ExpeditionSynergyDef {
  id: string;
  tag: Exclude<BlessingTag, '贪婪'>;
  needCount: number;
  name: string;
  blurb: string;
}

export const EXPEDITION_SYNERGIES: readonly ExpeditionSynergyDef[] = [
  {
    id: 'syn_break',
    tag: '破盾',
    needCount: 2,
    name: '破盾羁绊 · 碎天之威',
    blurb: '同局集齐 2 条破盾秘宝：破敌盾时额外对全体造成 40% 攻击穿甲真伤。',
  },
  {
    id: 'syn_chain',
    tag: '连携',
    needCount: 2,
    name: '连携羁绊 · 流光不息',
    blurb: '同局集齐 2 条连携秘宝：所有自编因果法阵伤害额外 +25%。',
  },
  {
    id: 'syn_sustain',
    tag: '续航',
    needCount: 2,
    name: '续航羁绊 · 生生不息',
    blurb: '同局集齐 2 条续航秘宝：回合末全队存活道友获得 10% 最大生命护盾。',
  },
  {
    id: 'syn_shadow',
    tag: '暗影',
    needCount: 2,
    name: '暗影羁绊 · 千影归寂',
    blurb: '同局集齐 2 条暗影秘宝：分身消散时额外为全队回复 8 点灵气并提攻 12%。',
  },
  {
    id: 'syn_burst',
    tag: '爆发',
    needCount: 2,
    name: '爆发羁绊 · 斩星绝命',
    blurb: '同局集齐 2 条爆发秘宝：开战全员暴击 +25、终伤 +14%。',
  },
] as const;

export function activeBlessings(state: BattleState): string[] {
  const raw = state.expeditionBlessings;
  return Array.isArray(raw) ? raw : [];
}

export function blessingRankOf(state: BattleState, id: string): number {
  if (!activeBlessings(state).includes(id)) return 0;
  const raw = state.expeditionBlessingStacks?.[id];
  return typeof raw === 'number' && raw >= 1 ? Math.min(3, Math.floor(raw)) : 1;
}

function hasBlessing(state: BattleState, id: string): boolean {
  return blessingRankOf(state, id) > 0;
}

/** 升重倍率：1重 = 1.00，2重 = 1.45，3重 = 1.95 */
export function rankScale(rank: number): number {
  if (rank >= 3) return 1.95;
  if (rank === 2) return 1.45;
  return 1;
}

/** 根据当前重数（1~3重）动态缩放天道秘宝描述中的真实数值，确保升重预览与详情气泡名实相符 */
export function formatBlessingBlurb(defOrId: ExpeditionBlessingDef | string, rank = 1): string {
  const def = typeof defOrId === 'string' ? EXPEDITION_BLESSING_MAP.get(defOrId) : defOrId;
  if (!def) return '';
  const r = Math.max(1, Math.min(def.maxRank ?? 3, Math.floor(rank)));
  if (r <= 1) return def.blurb;
  const s = rankScale(r);
  const pct = (base: number) => Math.round(base * s);
  const num = (base: number) => Math.round(base * s);
  switch (def.id) {
    case 'blessing_first_strike':
      return `开战全员初始灵气 +${num(28)}、身法 +${num(5)}（${['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][r]}重强化）。`;
    case 'blessing_thorns_aegis':
      return `开战全员获 ${pct(22)}% 生命护盾，受击反震攻击者 ${pct(30)}% 攻伤害。`;
    case 'blessing_spirit_breath':
      return `回合末全队存活道友回复 ${pct(7)}% 最大生命并补 ${num(8)} 点灵气（触发溢疗连锁）。`;
    case 'blessing_edge_honing':
      return `开战全员攻击 +${pct(18)}%、穿透 +${num(20)}，破盾与直伤同步抬升。`;
    case 'blessing_blood_frenzy':
      return `开战血量低于 70% 单位攻击 +${pct(28)}%，直击附带 ${pct(25)}% 攻燃血追伤。`;
    case 'blessing_opening_spark':
      return `开战全队暴击 +${num(25)}、获 ${pct(15)}% 护盾并立刻 +${num(15)} 气，瞬间点燃法阵！`;
    case 'blessing_qi_tide':
      return `任意追击或破盾触发时，全队存活道友立刻回复 ${num(10)} 气。`;
    case 'blessing_venom_surge':
      return `回合末，所有携带中毒或流血的敌人承受 ${pct(35)}% 最高攻穿盾蚀伤。`;
    case 'blessing_shatter_nova':
      return `破敌盾时，对敌方全体溅射 ${pct(45)}% 破盾量（至少 ${pct(35)}% 攻）穿甲雷伤。`;
    case 'blessing_overheal_spear':
      return `触发溢疗时，将 ${pct(80)}% 溢疗凝成雷矛贯射敌方最高血单位（上限 ${pct(120)}% 攻）。`;
    case 'blessing_chain_overload':
      return `直击扣血时，向目标相邻的 1 名敌人传导 ${pct(35)}% 雷伤。`;
    case 'blessing_echo_blade':
      return `技能直击敌人时，向最低血敌追加一记 ${pct(45)}% 攻剑气追斩。`;
    case 'blessing_shadow_bloom':
      return `己方分身消散时，炸伤最低血敌人（${pct(65)}% 攻）并为主人补 ${num(12)} 气。`;
    case 'blessing_greed_banner':
      return `【双刃魔契】敌方攻击 +${18 * r}%，但本趟秘境暂存灵石、碎片与灵印收益 +${45 + (r - 1) * 20}%！`;
    case 'blessing_pact_blood_law':
      return `【双刃魔契】开战全队扣除 ${15 + (r - 1) * 5}% 当前血，但全部自编因果法阵威力暴涨 +${85 + (r - 1) * 25}%！`;
    case 'blessing_pact_berserk_oath':
      return `【双刃魔契】我方防御 -25%，换取全员暴击 +${num(55)}、最终伤害 +${pct(32)}%！`;
    case 'blessing_law_overclock':
      return `本局秘境内，你的【自编法阵 1】每回合触发上限提升至 ${r + 1} 次！`;
    case 'blessing_chain_no_decay':
      return `本局秘境内，所有 2~3 段因果法阵连携伤害额外增幅 +${pct(35)}%！`;
    case 'blessing_aspect_echo':
      return `附体名宿法相友军开战 +${num(20)} 气、终伤 +${pct(14)}%，直击引动 ${pct(40)}% 攻天雷！`;
    case 'blessing_heaven_rebound':
      return `回合末，我方全员剩余护盾总量的 ${pct(30)}%（至少 ${pct(35)}% 攻）化作天劫真伤劈向敌方全体！`;
    case 'blessing_phoenix_ember':
      return `开战赋予全员一次「涅槃」火种（首次致死保留 ${Math.min(60, 25 + (r - 1) * 12)}% 血起死回生）。`;
    case 'blessing_primordial_all_in_one':
      return `【鸿蒙神物】全部自编因果法阵威力 +${45 * r}%，且 2~3 段接力连携额外增幅 +55%！`;
    case 'blessing_primordial_echo':
      return `【鸿蒙神物】你的【自编法阵 1】每次触发额外回响 ${r} 次，且开战全队 +${35 * r} 灵气！`;
    case 'blessing_primordial_immortal_vow':
      return `【鸿蒙神物】全队获 45% 血涅槃火种与 ${pct(35)}% 护盾，首次濒死复活立刻满气反杀！`;
    case 'blessing_primordial_heaven_verdict':
      return `【鸿蒙神物】回合末降下穿盾天劫，按敌方已损生命 ${pct(16)}% + 我方最高攻 ${pct(75)}% 轰杀敌方全体！`;
    default:
      return `${def.blurb}（${['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][r]}重倍率 ×${s.toFixed(2)}）`;
  }
}

/** 计算当前本局已激活的同系羁绊列表 */
export function computeActiveSynergies(blessingIds: readonly string[]): ExpeditionSynergyDef[] {
  const counts = new Map<BlessingTag, number>();
  for (const id of new Set(blessingIds)) {
    const def = EXPEDITION_BLESSING_MAP.get(id);
    if (!def) continue;
    counts.set(def.tag, (counts.get(def.tag) ?? 0) + 1);
  }
  return EXPEDITION_SYNERGIES.filter((s) => (counts.get(s.tag) ?? 0) >= s.needCount);
}

/**
 * 25 条六阶「天道秘宝池」：
 * - 凡品 (4)：基础数值稳底盘
 * - 灵品 (4)：流派起手引擎（燃血/满势/回气/毒血）
 * - 玄品 (4)：跨格连携与进阶机制放大（碎盾溅射/溢疗雷矛/雷脉传导/剑意追斩）
 * - 地品 (4)：强力规则转化与高风险双刃魔契（万影爆杀/贪狼/舍身/暴虐）
 * - 仙品 (5)：战局核心质变神通（双重咏唱/无损接力/法相天雷/天道反噬/涅槃）
 * - 鸿蒙禁忌 (4)：改写底层规则的稀世禁物（深层/高煞阶/养魔/连锁奇遇出货）
 */
export const EXPEDITION_BLESSINGS: ExpeditionBlessingDef[] = [
  // ─── 一阶 · 凡品池 (mortal · 4) ───
  {
    id: 'blessing_first_strike',
    name: '先发制人',
    rarity: 'rare',
    poolTier: 'mortal',
    tag: '爆发',
    blurb: '开战全员初始灵气 +28、身法 +5（升重进一步提气与先手）。',
    onBattleStart(state, rank) {
      const qi = Math.round(28 * rankScale(rank));
      const spd = Math.round(5 * rankScale(rank));
      for (const u of state.player.units) {
        if (!u.shadeOf) {
          u.qi = Math.min(u.maxQi, u.qi + qi);
          u.spd += spd;
        }
      }
    },
  },
  {
    id: 'blessing_thorns_aegis',
    name: '玄棘护阵',
    rarity: 'rare',
    poolTier: 'mortal',
    tag: '续航',
    blurb: '开战全员获 22% 生命护盾，受击反震攻击者 30% 攻击伤害。',
    onBattleStart(state, rank) {
      const pct = 0.22 * rankScale(rank);
      for (const u of state.player.units) {
        if (!u.shadeOf) {
          u.shield += Math.max(1, Math.floor(u.maxHp * pct));
        }
      }
    },
  },
  {
    id: 'blessing_spirit_breath',
    name: '灵息润脉',
    rarity: 'rare',
    poolTier: 'mortal',
    tag: '续航',
    blurb: '回合末全队存活道友回复 7% 最大生命并补 8 点灵气（触发溢疗连锁）。',
  },
  {
    id: 'blessing_edge_honing',
    name: '锐锋磨砺',
    rarity: 'rare',
    poolTier: 'mortal',
    tag: '破盾',
    blurb: '开战全员攻击 +18%、穿透 +20，破盾与直伤同步抬升。',
    onBattleStart(state, rank) {
      const s = rankScale(rank);
      for (const u of state.player.units) {
        if (!u.shadeOf) {
          u.atk = Math.max(1, Math.round(u.atk * (1 + 0.18 * s)));
          u.penRating = (u.penRating ?? 0) + Math.round(20 * s);
        }
      }
    },
  },

  // ─── 二阶 · 灵品池 (spirit · 4) ───
  {
    id: 'blessing_blood_frenzy',
    name: '燃血战意',
    rarity: 'rare',
    poolTier: 'spirit',
    tag: '爆发',
    blurb: '开战血量低于 70% 单位攻击 +28%，直击附带 25% 攻燃血追伤。',
    onBattleStart(state, rank) {
      const mult = 1 + 0.28 * rankScale(rank);
      for (const u of state.player.units) {
        if (!u.shadeOf && u.hp < u.maxHp * 0.7) {
          u.atk = Math.max(1, Math.round(u.atk * mult));
        }
      }
    },
  },
  {
    id: 'blessing_opening_spark',
    name: '开局引信 · 全员满势',
    rarity: 'epic',
    poolTier: 'spirit',
    tag: '爆发',
    blurb: '开战全队暴击 +25、获 15% 护盾并立刻 +15 气，瞬间点燃法阵！',
    onBattleStart(state, rank) {
      const s = rankScale(rank);
      for (const u of state.player.units) {
        if (!u.shadeOf) {
          u.critRating = (u.critRating ?? 0) + Math.round(25 * s);
          u.shield += Math.max(1, Math.floor(u.maxHp * 0.15 * s));
          u.qi = Math.min(u.maxQi, u.qi + Math.round(15 * s));
        }
      }
    },
  },
  {
    id: 'blessing_qi_tide',
    name: '灵潮倒灌',
    rarity: 'epic',
    poolTier: 'spirit',
    tag: '连携',
    blurb: '任意追击或破盾触发时，全队存活道友立刻回复 10 气。',
  },
  {
    id: 'blessing_venom_surge',
    name: '蚀骨毒潮',
    rarity: 'epic',
    poolTier: 'spirit',
    tag: '连携',
    blurb: '回合末，所有携带中毒或流血的敌人承受 35% 最高攻穿盾蚀伤。',
  },

  // ─── 三阶 · 玄品池 (mystic · 4) ───
  {
    id: 'blessing_shatter_nova',
    name: '碎盾星爆',
    rarity: 'epic',
    poolTier: 'mystic',
    tag: '破盾',
    blurb: '破敌盾时，对敌方全体溅射 45% 破盾量（至少 35% 攻）穿甲雷伤。',
  },
  {
    id: 'blessing_overheal_spear',
    name: '溢生雷矛',
    rarity: 'epic',
    poolTier: 'mystic',
    tag: '续航',
    blurb: '触发溢疗时，将 80% 溢疗凝成雷矛贯射敌方最高血单位（上限 120% 攻）。',
  },
  {
    id: 'blessing_chain_overload',
    name: '雷脉超载',
    rarity: 'epic',
    poolTier: 'mystic',
    tag: '连携',
    blurb: '直击扣血时，向目标相邻的 1 名敌人传导 35% 雷伤。',
  },
  {
    id: 'blessing_echo_blade',
    name: '剑意双鸣',
    rarity: 'epic',
    poolTier: 'mystic',
    tag: '爆发',
    blurb: '技能直击敌人时，向最低血敌追加一记 45% 攻剑气追斩。',
  },

  // ─── 四阶 · 地品池 (earth · 4，高爆转化与双刃魔契) ───
  {
    id: 'blessing_shadow_bloom',
    name: '万影生花',
    rarity: 'legendary',
    poolTier: 'earth',
    tag: '暗影',
    blurb: '己方分身消散时，炸伤最低血敌人（65% 攻）并为主人补 12 气。',
  },
  {
    id: 'blessing_greed_banner',
    name: '魔契 · 贪狼战旗',
    rarity: 'legendary',
    poolTier: 'earth',
    tag: '贪婪',
    isPact: true,
    maxRank: 2,
    blurb: '【双刃魔契】敌方攻击 +18%，但本趟秘境暂存灵石、碎片与灵印收益 +45%！',
    onBattleStart(state, rank) {
      const boost = 1 + 0.18 * rank;
      for (const foe of state.enemy.units) {
        foe.atk = Math.max(1, Math.round(foe.atk * boost));
      }
    },
  },
  {
    id: 'blessing_pact_blood_law',
    name: '魔契 · 舍身入魔',
    rarity: 'legendary',
    poolTier: 'earth',
    tag: '连携',
    isPact: true,
    blurb: '【双刃魔契】开战全队扣除 15% 当前血，但全部自编因果法阵威力暴涨 +85%！',
    onBattleStart(state, rank) {
      const costPct = 0.15 + (rank - 1) * 0.05;
      for (const u of state.player.units) {
        if (!u.shadeOf && u.hp > 1) {
          u.hp = Math.max(1, Math.floor(u.hp * (1 - costPct)));
        }
      }
    },
  },
  {
    id: 'blessing_pact_berserk_oath',
    name: '魔契 · 暴虐献祭',
    rarity: 'legendary',
    poolTier: 'earth',
    tag: '爆发',
    isPact: true,
    blurb: '【双刃魔契】我方防御 -25%，换取全员暴击 +55、最终伤害 +32%！',
    onBattleStart(state, rank) {
      const s = rankScale(rank);
      for (const u of state.player.units) {
        if (!u.shadeOf) {
          u.def = Math.max(1, Math.round(u.def * 0.75));
          u.critRating = (u.critRating ?? 0) + Math.round(55 * s);
          u.finalDmgBonus += 0.32 * s;
        }
      }
    },
  },

  // ─── 五阶 · 仙品池 (immortal · 5) ───
  {
    id: 'blessing_law_overclock',
    name: '法阵超频 · 双重咏唱',
    rarity: 'legendary',
    poolTier: 'immortal',
    tag: '连携',
    maxRank: 2,
    blurb: '本局秘境内，你的【自编法阵 1】每回合触发上限翻倍至 2 次！',
  },
  {
    id: 'blessing_chain_no_decay',
    name: '无损接力 · 满额连携',
    rarity: 'legendary',
    poolTier: 'immortal',
    tag: '连携',
    blurb: '本局秘境内，所有 2~3 段因果法阵连携伤害额外增幅 +35%！',
  },
  {
    id: 'blessing_aspect_echo',
    name: '法相双鸣',
    rarity: 'legendary',
    poolTier: 'immortal',
    tag: '暗影',
    blurb: '附体名宿法相友军开战 +20 气、终伤 +14%，直击引动 40% 攻天雷！',
    onBattleStart(state, rank) {
      const s = rankScale(rank);
      for (const u of state.player.units) {
        if (!u.shadeOf && u.soulAspect) {
          u.qi = Math.min(u.maxQi, u.qi + Math.round(20 * s));
          u.finalDmgBonus += 0.14 * s;
        }
      }
    },
  },
  {
    id: 'blessing_heaven_rebound',
    name: '天道反噬',
    rarity: 'legendary',
    poolTier: 'immortal',
    tag: '破盾',
    blurb: '回合末，我方全员剩余护盾总量的 30%（至少 35% 攻）化作天劫真伤劈向敌方全体！',
  },
  {
    id: 'blessing_phoenix_ember',
    name: '残火不熄',
    rarity: 'legendary',
    poolTier: 'immortal',
    tag: '续航',
    blurb: '开战赋予全员一次「涅槃」火种（首次致死保留 25% 血起死回生）。',
    onBattleStart(state, rank) {
      const ratio = Math.min(0.6, 0.25 + (rank - 1) * 0.12);
      for (const u of state.player.units) {
        if (!u.shadeOf && (u.nirvanaHpRatio == null || u.nirvanaHpRatio < ratio)) {
          u.nirvanaHpRatio = ratio;
        }
      }
    },
  },

  // ─── 鸿蒙禁忌池 (primordial · 4，极稀有改规则神物！) ───
  {
    id: 'blessing_primordial_all_in_one',
    name: '鸿蒙 · 万法归一',
    rarity: 'legendary',
    poolTier: 'primordial',
    tag: '连携',
    maxRank: 2,
    blurb: '【鸿蒙神物】全部自编因果法阵威力 +45%，且 2~3 段接力连携额外增幅 +55%！',
  },
  {
    id: 'blessing_primordial_echo',
    name: '鸿蒙 · 时空倒影',
    rarity: 'legendary',
    poolTier: 'primordial',
    tag: '暗影',
    maxRank: 2,
    blurb: '【鸿蒙神物】你的【自编法阵 1】每次触发额外回响 1 次，且开战全队 +35 灵气！',
    onBattleStart(state, rank) {
      for (const u of state.player.units) {
        if (!u.shadeOf) {
          u.qi = Math.min(u.maxQi, u.qi + 35 * rank);
        }
      }
    },
  },
  {
    id: 'blessing_primordial_immortal_vow',
    name: '鸿蒙 · 天劫借命',
    rarity: 'legendary',
    poolTier: 'primordial',
    tag: '续航',
    maxRank: 2,
    blurb: '【鸿蒙神物】全队获 45% 血涅槃火种与 35% 护盾，首次濒死复活立刻满气反杀！',
    onBattleStart(state, rank) {
      for (const u of state.player.units) {
        if (!u.shadeOf) {
          u.nirvanaHpRatio = Math.max(u.nirvanaHpRatio ?? 0, 0.45);
          u.shield += Math.max(1, Math.floor(u.maxHp * 0.35 * rankScale(rank)));
          u.qi = Math.min(u.maxQi, u.qi + 25);
        }
      }
    },
  },
  {
    id: 'blessing_primordial_heaven_verdict',
    name: '鸿蒙 · 天道裁决',
    rarity: 'legendary',
    poolTier: 'primordial',
    tag: '破盾',
    maxRank: 2,
    blurb: '【鸿蒙神物】回合末降下穿盾天劫，按敌方已损生命 16% + 我方最高攻 75% 轰杀敌方全体！',
  },
];

export const EXPEDITION_BLESSING_MAP: Map<string, ExpeditionBlessingDef> = new Map(
  EXPEDITION_BLESSINGS.map((b) => [b.id, b]),
);

export type ExpeditionBlessingInput = Omit<ExpeditionBlessingDef, 'poolTier'> & {
  poolTier?: BlessingPoolTier;
};

export function registerExpeditionBlessing(input: ExpeditionBlessingInput): void {
  const def: ExpeditionBlessingDef = {
    ...input,
    poolTier:
      input.poolTier ??
      (input.rarity === 'legendary' ? 'immortal' : input.rarity === 'epic' ? 'spirit' : 'mortal'),
  };
  const idx = EXPEDITION_BLESSINGS.findIndex((b) => b.id === def.id);
  if (idx >= 0) EXPEDITION_BLESSINGS[idx] = def;
  else EXPEDITION_BLESSINGS.push(def);
  EXPEDITION_BLESSING_MAP.set(def.id, def);
}

export function unregisterExpeditionBlessing(id: string): boolean {
  const idx = EXPEDITION_BLESSINGS.findIndex((b) => b.id === id);
  if (idx < 0) return false;
  EXPEDITION_BLESSINGS.splice(idx, 1);
  EXPEDITION_BLESSING_MAP.delete(id);
  return true;
}

/**
 * 动态六阶气运概率表（类似自走棋/黑帝斯阶梯卡池）：
 * 随层数深度、煞阶等级、养魔条数、灵枢「气运加护」天赋与终极深渊实时抬升仙品/鸿蒙出货率！
 */
export function computeBlessingPoolOdds(params: {
  depth: number;
  maxDepth: number;
  shaTier?: number;
  infusionCount?: number;
  luckTalentLv?: number;
  isVoidAbyss?: boolean;
  isAnomaly?: boolean;
  /** 统一梯度最高品阶上限（mystic=凡灵玄 · earth=+地品 · immortal=+仙品 · primordial=+鸿蒙禁忌） */
  maxTier?: 'mystic' | 'earth' | 'immortal' | 'primordial';
}): BlessingPoolOdds {
  const progress = Math.max(0, Math.min(1, (params.depth - 1) / Math.max(1, params.maxDepth - 1)));
  const sha = Math.max(0, Math.min(10, params.shaTier ?? 0));
  const inf = Math.max(0, Math.min(4, params.infusionCount ?? 0));
  const luck = Math.max(0, Math.min(3, params.luckTalentLv ?? 0));
  const maxOrder = params.maxTier ? BLESSING_TIER_META[params.maxTier].order : 5;

  // 六阶修仙金字塔：严格受 maxTier 阶梯上限约束，绝不在前期/低煞越界早产高阶秘宝！
  const allowPrimordial =
    maxOrder >= BLESSING_TIER_META.primordial.order &&
    !(sha === 0 && !params.isVoidAbyss && !params.isAnomaly && inf === 0 && luck === 0);
  let primordial = !allowPrimordial
    ? 0
    : Math.round(
        (0.8 + progress * 3.5 + sha * 0.8 + inf * 1.4 + luck * 1.5 + (params.isAnomaly ? 3 : 0)) *
          (params.isVoidAbyss ? 1.6 : 1),
      );
  primordial = !allowPrimordial ? 0 : Math.max(1, Math.min(20, primordial));

  const allowImmortal = maxOrder >= BLESSING_TIER_META.immortal.order;
  let immortal = !allowImmortal
    ? 0
    : Math.round(
        (!allowPrimordial ? 2 : 3) +
          progress * 9 +
          sha * 1.3 +
          inf * 2.4 +
          luck * 2.5 +
          (params.isAnomaly ? 5 : 0),
      );
  immortal = !allowImmortal ? 0 : Math.max(!allowPrimordial ? 2 : 3, Math.min(30, immortal));

  const allowEarth = maxOrder >= BLESSING_TIER_META.earth.order;
  let earth = !allowEarth
    ? 0
    : Math.round(8 + progress * 9 + sha * 1.1 + inf * 1.8 + luck * 1.5 + (params.isAnomaly ? 3 : 0));
  earth = !allowEarth ? 0 : Math.max(8, Math.min(28, earth));

  let mystic = Math.round(16 + progress * 5 + sha * 0.5 - (params.isVoidAbyss ? 4 : 0));
  mystic = Math.max(10, Math.min(26, mystic));

  let rem = 100 - primordial - immortal - earth - mystic;
  if (rem < 6) {
    const deficit = 6 - rem;
    mystic = Math.max(6, mystic - deficit);
    rem = 100 - primordial - immortal - earth - mystic;
  }

  const mortalShare = Math.max(0.25, 0.58 - progress * 0.22 - sha * 0.03 - inf * 0.03);
  const mortal = Math.max(2, Math.min(rem - 2, Math.round(rem * mortalShare)));
  const spirit = Math.max(2, rem - mortal);

  return { mortal, spirit, mystic, earth, immortal, primordial };
}

const MAIDEN_UNSAFE_BLESSING_IDS = new Set<string>([
  'blessing_shadow_bloom',
  'blessing_venom_surge',
  'blessing_law_overclock',
  'blessing_aspect_echo',
  'blessing_chain_no_decay',
  'blessing_primordial_all_in_one',
  'blessing_primordial_echo',
]);

/** 按秘宝品阶由高到低稳定排序（同阶保留原有相对顺序），确保三选一左侧显眼呈现最高品阶 */
export function sortBlessingIdsByTierDesc(ids: readonly string[]): string[] {
  return [...ids]
    .map((id, index) => ({
      id,
      index,
      order: BLESSING_TIER_META[EXPEDITION_BLESSING_MAP.get(id)?.poolTier ?? 'mortal'].order,
    }))
    .sort((a, b) => b.order - a.order || a.index - b.index)
    .map((entry) => entry.id);
}

/**
 * 按六阶动态概率表抽选 N 张不重复天道秘宝（支持抽中已有未满重秘宝以触发「升重 Ⅰ→Ⅱ→Ⅲ」！）
 */
export function rollTieredBlessings(
  rng: Rng,
  odds: BlessingPoolOdds,
  count: number,
  ownedStacks: Record<string, number>,
  opts: {
    minTier?: BlessingPoolTier;
    maxTier?: BlessingPoolTier;
    focusTag?: BlessingTag;
    maidenSafe?: boolean;
    excludeIds?: ReadonlySet<string>;
    sortByTierDesc?: boolean;
  } = {},
): string[] {
  const rawMinOrder = opts.minTier ? BLESSING_TIER_META[opts.minTier].order : 0;
  const maxOrder = opts.maxTier ? BLESSING_TIER_META[opts.maxTier].order : 99;
  const minOrder = Math.min(rawMinOrder, maxOrder);

  const passesSafetyAndMax = (b: ExpeditionBlessingDef): boolean => {
    const order = BLESSING_TIER_META[b.poolTier].order;
    if (order > maxOrder) return false;
    if (opts.maidenSafe && (b.isPact || MAIDEN_UNSAFE_BLESSING_IDS.has(b.id))) return false;
    if (opts.excludeIds?.has(b.id)) return false;
    return true;
  };

  // 三级严格封顶回退：strict(min..max & cur<cap) → relaxMin(0..max & cur<cap) → relaxCap(0..max)，永不绕过 maxOrder！
  const strictEligible = EXPEDITION_BLESSINGS.filter((b) => {
    if (!passesSafetyAndMax(b)) return false;
    const cap = b.maxRank ?? 3;
    const cur = ownedStacks[b.id] ?? 0;
    const order = BLESSING_TIER_META[b.poolTier].order;
    return cur < cap && order >= minOrder;
  });
  const relaxMinEligible =
    strictEligible.length >= count
      ? strictEligible
      : EXPEDITION_BLESSINGS.filter((b) => {
          if (!passesSafetyAndMax(b)) return false;
          const cap = b.maxRank ?? 3;
          const cur = ownedStacks[b.id] ?? 0;
          return cur < cap;
        });
  const pool =
    strictEligible.length >= count
      ? strictEligible
      : relaxMinEligible.length >= count
        ? relaxMinEligible
        : EXPEDITION_BLESSINGS.filter(passesSafetyAndMax);

  const picked: string[] = [];
  const tierOrder: BlessingPoolTier[] = ['mortal', 'spirit', 'mystic', 'earth', 'immortal', 'primordial'];
  const fallbackTier: BlessingPoolTier =
    tierOrder
      .filter((t) => BLESSING_TIER_META[t].order <= maxOrder)
      .slice(-1)[0] ?? 'mortal';

  const pickOneTier = (): BlessingPoolTier => {
    const weights = tierOrder.map((t) => {
      const ord = BLESSING_TIER_META[t].order;
      return ord >= minOrder && ord <= maxOrder ? (odds[t] ?? 0) : 0;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) {
      return BLESSING_TIER_META.spirit.order <= maxOrder ? 'spirit' : fallbackTier;
    }
    let roll = rng.next() * total;
    for (let i = 0; i < tierOrder.length; i += 1) {
      roll -= weights[i]!;
      if (roll <= 0) return tierOrder[i]!;
    }
    return fallbackTier;
  };

  for (let i = 0; i < count; i += 1) {
    const desiredTier = pickOneTier();
    let candidates = pool.filter((b) => b.poolTier === desiredTier && !picked.includes(b.id));
    if (!candidates.length) {
      candidates = pool.filter((b) => !picked.includes(b.id));
    }
    if (!candidates.length) break;
    // 已有 1~2 重的秘宝降权（首探降至 0.22× 防单趟反复复读同一两张卡；常态 0.55× 保留升重机会同时鼓励新鲜感）；若开启祈愿定向流派权重 ×2.2！
    const ownedRepeatWeight = opts.maidenSafe ? 0.22 : 0.55;
    const weighted = candidates.map((c) => ({
      item: c,
      w: ((ownedStacks[c.id] ?? 0) > 0 ? ownedRepeatWeight : 1) * (opts.focusTag && c.tag === opts.focusTag ? 2.2 : 1),
    }));
    const wSum = weighted.reduce((a, b) => a + b.w, 0);
    let r = rng.next() * wSum;
    let chosen = weighted[weighted.length - 1]!.item;
    for (const entry of weighted) {
      r -= entry.w;
      if (r <= 0) {
        chosen = entry.item;
        break;
      }
    }
    picked.push(chosen.id);
  }

  return opts.sortByTierDesc === false ? picked : sortBlessingIdsByTierDesc(picked);
}

export function applyExpeditionBlessingsOnStart(
  state: BattleState,
  blessingIds: readonly string[],
  stacks?: Record<string, number>,
): void {
  if (!blessingIds.length) return;
  const unique = [...new Set(blessingIds.filter((id) => EXPEDITION_BLESSING_MAP.has(id)))];
  state.expeditionBlessings = unique;
  const resolvedStacks: Record<string, number> = {};
  for (const id of unique) {
    resolvedStacks[id] = Math.max(1, Math.min(3, stacks?.[id] ?? 1));
  }
  state.expeditionBlessingStacks = resolvedStacks;

  const synergies = computeActiveSynergies(unique);
  state.expeditionSynergies = synergies.map((s) => s.id);

  for (const id of unique) {
    const def = EXPEDITION_BLESSING_MAP.get(id);
    const rank = resolvedStacks[id] ?? 1;
    def?.onBattleStart?.(state, rank);
    if (def) {
      const rankMark = rank > 1 ? `（${['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][rank]}重）` : '';
      state.log.push(`天道秘宝【${def.name}${rankMark}】：${formatBlessingBlurb(def, rank)}`);
    }
  }

  // 同系羁绊开战效果
  for (const syn of synergies) {
    state.log.push(`✦ 激活秘境羁绊【${syn.name}】：${syn.blurb}`);
    if (syn.id === 'syn_burst') {
      for (const u of state.player.units) {
        if (!u.shadeOf) {
          u.critRating = (u.critRating ?? 0) + 25;
          u.finalDmgBonus += 0.14;
        }
      }
    }
  }
}

function isPlayerOwner(owner: UnitRuntime, ctx: RuleBusContext): boolean {
  return ctx.state.player.units.includes(owner);
}

// ─── CombatRuleBus 规则注册（全部支持升重倍率与羁绊联动） ───

registerBusRule({
  id: 'exp:blessing_shatter_nova',
  source: 'field',
  name: '碎盾星爆',
  priority: 31,
  perUnitTurnLimit: 1,
  triggers: ['on_shield_break'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_shatter_nova');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.actor !== owner) return false;
    const foes = ctx.foes.filter((u) => isLiving(u));
    if (!foes.length) return false;
    const s = rankScale(rank);
    const base = Math.max(Math.floor((ctx.absorbed ?? 0) * 0.45 * s), Math.floor(owner.atk * 0.35 * s));
    const dmg = scaleChainValue(base, ctx.chainDepth);
    let hit = false;
    for (const foe of foes) {
      const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'expedition_blessing',
        bypassShield: true,
        resonanceName: '碎盾星爆',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: ctx.chainFrom ?? '破盾',
        report: (dealt) => `${owner.name}【秘宝·碎盾星爆】震伤${foe.name} ${dealt}`,
      });
      if (res.dealt > 0) hit = true;
    }
    return hit;
  },
});

registerBusRule({
  id: 'exp:synergy_break',
  source: 'field',
  name: '破盾羁绊·碎天之威',
  priority: 32,
  perUnitTurnLimit: 1,
  triggers: ['on_shield_break'],
  run(owner, ctx) {
    if (!ctx.state.expeditionSynergies?.includes('syn_break') || !isPlayerOwner(owner, ctx) || ctx.actor !== owner) {
      return false;
    }
    const foes = ctx.foes.filter((u) => isLiving(u));
    if (!foes.length) return false;
    const dmg = scaleChainValue(Math.floor(owner.atk * 0.4), ctx.chainDepth);
    let any = false;
    for (const foe of foes) {
      const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'expedition_blessing',
        bypassShield: true,
        resonanceName: '破盾羁绊·碎天之威',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【羁绊·碎天之威】穿甲震伤${foe.name} ${dealt}`,
      });
      if (res.dealt > 0) any = true;
    }
    return any;
  },
});

registerBusRule({
  id: 'exp:blessing_blood_frenzy',
  source: 'field',
  name: '燃血战意',
  priority: 37,
  perUnitTurnLimit: 1,
  triggers: ['on_direct_hit'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_blood_frenzy');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.actor !== owner || !ctx.target || !isLiving(ctx.target)) return false;
    if (owner.hp >= owner.maxHp * 0.7) return false;
    const dmg = scaleChainValue(Math.floor(owner.atk * 0.25 * rankScale(rank)), ctx.chainDepth);
    const res = ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
      source: 'expedition_blessing',
      resonanceName: '燃血战意',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      chainFrom: '燃血',
      report: (dealt) => `${owner.name}【秘宝·燃血战意】追伤${ctx.target!.name} ${dealt}`,
    });
    return res.dealt > 0;
  },
});

registerBusRule({
  id: 'exp:blessing_spirit_breath',
  source: 'field',
  name: '灵息润脉',
  priority: 82,
  perUnitTurnLimit: 1,
  triggers: ['on_turn_end'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_spirit_breath');
    if (!rank || !isPlayerOwner(owner, ctx)) return false;
    const first = ctx.allies.find((u) => !u.shadeOf && isLiving(u));
    if (first !== owner) return false;
    const s = rankScale(rank);
    let any = false;
    for (const mate of ctx.allies.filter((u) => !u.shadeOf && isLiving(u))) {
      const healAmt = Math.max(1, Math.floor(mate.maxHp * 0.07 * s));
      const h = ctx.actions.healUnit(owner, mate, healAmt, {
        source: 'expedition_blessing',
        resonanceName: '灵息润脉',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (applied) => `【秘宝·灵息润脉】为${mate.name}回血 ${applied}`,
      });
      if (h.overflow > 0) {
        ctx.dispatchNested('on_overheal', { actor: owner, target: mate, overflow: h.overflow, chainFrom: '灵息润脉' });
      }
      ctx.actions.grantQi(owner, mate, Math.round(8 * s), {
        source: 'expedition_blessing',
        resonanceName: '灵息润脉',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
      });
      any = true;
    }
    return any;
  },
});

registerBusRule({
  id: 'exp:synergy_sustain',
  source: 'field',
  name: '续航羁绊·生生不息',
  priority: 83,
  perUnitTurnLimit: 1,
  triggers: ['on_turn_end'],
  run(owner, ctx) {
    if (!ctx.state.expeditionSynergies?.includes('syn_sustain') || !isPlayerOwner(owner, ctx)) return false;
    const first = ctx.allies.find((u) => !u.shadeOf && isLiving(u));
    if (first !== owner) return false;
    for (const mate of ctx.allies.filter((u) => !u.shadeOf && isLiving(u))) {
      ctx.actions.grantShield(owner, mate, Math.max(1, Math.floor(mate.maxHp * 0.1)), {
        source: 'expedition_blessing',
        resonanceName: '续航羁绊·生生不息',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (amt) => `【羁绊·生生不息】为${mate.name}加护盾 ${amt}`,
      });
    }
    return true;
  },
});

registerBusRule({
  id: 'exp:blessing_qi_tide',
  source: 'field',
  name: '灵潮倒灌',
  priority: 42,
  perUnitTurnLimit: 1,
  triggers: ['on_shield_break', 'on_pursuit'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_qi_tide');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.actor !== owner) return false;
    const mates = ctx.allies.filter((u) => !u.shadeOf && isLiving(u));
    const qi = scaleChainValue(Math.round(10 * rankScale(rank)), ctx.chainDepth);
    let gained = false;
    for (const mate of mates) {
      if (
        ctx.actions.grantQi(owner, mate, qi, {
          source: 'expedition_blessing',
          resonanceName: '灵潮倒灌',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: ctx.chainFrom ?? '连携',
          report: (amt) => `【秘宝·灵潮倒灌】${mate.name}灵气 +${amt}`,
        }) > 0
      ) {
        gained = true;
      }
    }
    return gained;
  },
});

registerBusRule({
  id: 'exp:blessing_shadow_bloom',
  source: 'field',
  name: '万影生花',
  priority: 31,
  perUnitTurnLimit: 1,
  triggers: ['on_shadow_vanish'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_shadow_bloom');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.actor !== owner) return false;
    const foe = ctx.foes.filter((u) => isLiving(u)).sort((a, b) => a.hp - b.hp || a.slot - b.slot)[0];
    if (!foe) return false;
    const s = rankScale(rank);
    const dmg = scaleChainValue(Math.floor(owner.atk * 0.65 * s), ctx.chainDepth);
    ctx.actions.dealRuleDamage(owner, foe, dmg, {
      source: 'expedition_blessing',
      resonanceName: '万影生花',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      chainFrom: '影陨',
      report: (dealt) => `${owner.name}【秘宝·万影生花】影爆轰伤${foe.name} ${dealt}`,
    });
    ctx.actions.grantQi(owner, owner, scaleChainValue(Math.round(12 * s), ctx.chainDepth), {
      source: 'expedition_blessing',
      resonanceName: '万影生花',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
    });
    return true;
  },
});

registerBusRule({
  id: 'exp:synergy_shadow',
  source: 'field',
  name: '暗影羁绊·千影归寂',
  priority: 33,
  perUnitTurnLimit: 2,
  triggers: ['on_shadow_vanish'],
  run(owner, ctx) {
    if (!ctx.state.expeditionSynergies?.includes('syn_shadow') || !isPlayerOwner(owner, ctx) || ctx.actor !== owner) {
      return false;
    }
    for (const mate of ctx.allies.filter((u) => !u.shadeOf && isLiving(u))) {
      ctx.actions.grantQi(owner, mate, 8, {
        source: 'expedition_blessing',
        resonanceName: '暗影羁绊·千影归寂',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
      });
    }
    owner.atk = Math.round(owner.atk * 1.06);
    return true;
  },
});

registerBusRule({
  id: 'exp:blessing_overheal_spear',
  source: 'field',
  name: '溢生雷矛',
  priority: 35,
  perUnitTurnLimit: 1,
  triggers: ['on_overheal'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_overheal_spear');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.actor !== owner) return false;
    const overflow = ctx.overflow ?? 0;
    if (overflow <= 0) return false;
    const foe = ctx.foes.filter((u) => isLiving(u)).sort((a, b) => b.hp - a.hp || a.slot - b.slot)[0];
    if (!foe) return false;
    const s = rankScale(rank);
    const oilBonus = ctx.state.expeditionRealmLawId === 'realm_oil_cavern' ? 1.5 : 1;
    const dmg = scaleChainValue(
      Math.min(Math.floor(owner.atk * 1.2 * s * oilBonus), Math.floor(overflow * 0.8 * s * oilBonus)),
      ctx.chainDepth,
    );
    const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
      source: 'expedition_blessing',
      resonanceName: '溢生雷矛',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      chainFrom: '溢疗',
      report: (dealt) => `${owner.name}【秘宝·溢生雷矛】贯射${foe.name} ${dealt}`,
    });
    return res.dealt > 0;
  },
});

registerBusRule({
  id: 'exp:blessing_thorns_aegis',
  source: 'field',
  name: '玄棘护阵',
  priority: 29,
  perUnitTurnLimit: 1,
  triggers: ['on_ally_attacked'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_thorns_aegis');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.target !== owner || !ctx.actor || !isLiving(ctx.actor)) return false;
    const dmg = scaleChainValue(Math.floor(owner.atk * 0.3 * rankScale(rank)), ctx.chainDepth);
    const res = ctx.actions.dealRuleDamage(owner, ctx.actor, dmg, {
      source: 'expedition_blessing',
      resonanceName: '玄棘护阵',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      chainFrom: '受击反震',
      report: (dealt) => `${owner.name}【秘宝·玄棘护阵】反震${ctx.actor.name} ${dealt}`,
    });
    return res.dealt > 0;
  },
});

registerBusRule({
  id: 'exp:blessing_venom_surge',
  source: 'field',
  name: '蚀骨毒潮',
  priority: 85,
  perUnitTurnLimit: 1,
  triggers: ['on_turn_end'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_venom_surge');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.actor !== owner) return false;
    const afflicted = ctx.foes.filter(
      (u) => isLiving(u) && u.statuses.some((s) => (s.statusId === 'poison' || s.statusId === 'bleed') && s.remaining > 0),
    );
    if (!afflicted.length) return false;
    const maxAtk = Math.max(...ctx.allies.filter((u) => !u.shadeOf && isLiving(u)).map((u) => u.atk), owner.atk);
    const dmg = scaleChainValue(Math.floor(maxAtk * 0.35 * rankScale(rank)), ctx.chainDepth);
    let hit = false;
    for (const foe of afflicted) {
      const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'expedition_blessing',
        bypassShield: true,
        resonanceName: '蚀骨毒潮',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '轮末毒潮',
        report: (dealt) => `【秘宝·蚀骨毒潮】蚀伤${foe.name} ${dealt}`,
      });
      if (res.dealt > 0) hit = true;
    }
    return hit;
  },
});

registerBusRule({
  id: 'exp:blessing_chain_overload',
  source: 'field',
  name: '雷脉超载',
  priority: 39,
  perUnitTurnLimit: 1,
  triggers: ['on_direct_hit'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_chain_overload');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.actor !== owner || !ctx.target || (ctx.amount ?? 0) <= 0) return false;
    const neighbor = ctx.foes.find((u) => u !== ctx.target && isLiving(u) && isAdjacent(u.slot, ctx.target!.slot));
    if (!neighbor) return false;
    const cliffBoost = ctx.state.expeditionRealmLawId === 'realm_raven_cliff' ? 1.4 : 1;
    const dmg = scaleChainValue(Math.floor((ctx.amount ?? 0) * 0.35 * rankScale(rank) * cliffBoost), ctx.chainDepth);
    const res = ctx.actions.dealRuleDamage(owner, neighbor, dmg, {
      source: 'expedition_blessing',
      resonanceName: '雷脉超载',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      chainFrom: '直击超载',
      report: (dealt) => `${owner.name}【秘宝·雷脉超载】传导雷伤至${neighbor.name} ${dealt}`,
    });
    return res.dealt > 0;
  },
});

registerBusRule({
  id: 'exp:blessing_echo_blade',
  source: 'field',
  name: '剑意双鸣',
  priority: 41,
  perUnitTurnLimit: 1,
  triggers: ['on_direct_hit'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_echo_blade');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.actor !== owner || !ctx.isSkill) return false;
    const victim = ctx.foes.filter((u) => isLiving(u)).sort((a, b) => a.hp - b.hp || a.slot - b.slot)[0];
    if (!victim) return false;
    const dmg = scaleChainValue(Math.floor(owner.atk * 0.45 * rankScale(rank)), ctx.chainDepth);
    const res = ctx.actions.dealRuleDamage(owner, victim, dmg, {
      source: 'expedition_blessing',
      resonanceName: '剑意双鸣',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      chainFrom: '技能剑意',
      report: (dealt) => `${owner.name}【秘宝·剑意双鸣】剑气追斩${victim.name} ${dealt}`,
    });
    return res.dealt > 0;
  },
});

registerBusRule({
  id: 'exp:blessing_aspect_echo',
  source: 'field',
  name: '法相双鸣',
  priority: 38,
  perUnitTurnLimit: 1,
  triggers: ['on_direct_hit'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_aspect_echo');
    if (!rank || !isPlayerOwner(owner, ctx) || ctx.actor !== owner || !owner.soulAspect) return false;
    const target = ctx.foes.filter((u) => isLiving(u)).sort((a, b) => a.hp - b.hp)[0];
    if (!target) return false;
    const dmg = scaleChainValue(Math.floor(owner.atk * 0.4 * rankScale(rank)), ctx.chainDepth);
    const res = ctx.actions.dealRuleDamage(owner, target, dmg, {
      source: 'expedition_blessing',
      resonanceName: '法相双鸣',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      chainFrom: owner.soulAspect.name,
      report: (dealt) => `${owner.name}【法相双鸣·${owner.soulAspect!.name}】降下天雷劈伤 ${target.name} ${dealt}！`,
    });
    return res.dealt > 0;
  },
});

registerBusRule({
  id: 'exp:blessing_heaven_rebound',
  source: 'field',
  name: '天道反噬',
  priority: 39,
  perUnitTurnLimit: 1,
  triggers: ['on_turn_end'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_heaven_rebound');
    if (!rank || !isPlayerOwner(owner, ctx)) return false;
    const first = ctx.allies.find((u) => !u.shadeOf && isLiving(u));
    if (first !== owner) return false;
    const totalShield = ctx.allies
      .filter((u) => !u.shadeOf && isLiving(u))
      .reduce((sum, u) => sum + Math.max(0, u.shield), 0);
    const foes = ctx.foes.filter((u) => isLiving(u));
    if (!foes.length) return false;
    const s = rankScale(rank);
    const base = Math.max(Math.floor(owner.atk * 0.35 * s), Math.floor(totalShield * 0.3 * s));
    const dmg = scaleChainValue(Math.max(1, Math.floor(base / Math.max(1, foes.length * 0.7))), ctx.chainDepth);
    let any = false;
    for (const foe of foes) {
      const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'expedition_blessing',
        bypassShield: true,
        resonanceName: '天道反噬',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【秘宝·天道反噬】天劫真伤劈向 ${foe.name} ${dealt}！`,
      });
      if (res.dealt > 0) any = true;
    }
    return any;
  },
});

registerBusRule({
  id: 'exp:blessing_primordial_heaven_verdict',
  source: 'field',
  name: '鸿蒙·天道裁决',
  priority: 88,
  perUnitTurnLimit: 1,
  triggers: ['on_turn_end'],
  run(owner, ctx) {
    const rank = blessingRankOf(ctx.state, 'blessing_primordial_heaven_verdict');
    if (!rank || !isPlayerOwner(owner, ctx)) return false;
    const first = ctx.allies.find((u) => !u.shadeOf && isLiving(u));
    if (first !== owner) return false;
    const foes = ctx.foes.filter((u) => isLiving(u));
    if (!foes.length) return false;
    const maxAtk = Math.max(...ctx.allies.filter((u) => !u.shadeOf && isLiving(u)).map((u) => u.atk), owner.atk);
    const s = rankScale(rank);
    let any = false;
    for (const foe of foes) {
      const missingHp = Math.max(0, foe.maxHp - foe.hp);
      const dmg = scaleChainValue(
        Math.floor((missingHp * 0.16 + maxAtk * 0.75) * s),
        ctx.chainDepth,
      );
      const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'expedition_blessing',
        bypassShield: true,
        resonanceName: '鸿蒙·天道裁决',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【鸿蒙神物·天道裁决】天劫裁斩 ${foe.name} ${dealt}！`,
      });
      if (res.dealt > 0) any = true;
    }
    return any;
  },
});

export { hasBlessing };
