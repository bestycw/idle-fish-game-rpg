import type { BattleState, PlayerState, Rarity, UnitRuntime } from '../shared/types.js';
import type { SkillModifier } from './skillCompose.js';
import { registerBusRule, scaleChainValue, type RuleBusContext } from '../combat/ruleBus.js';
import { isLiving } from '../combat/lifecycle.js';
import { colOf, rowOf } from '../formation/grid.js';
import { DEEP_TEMPLATE_IDS } from './templates.js';
import { STARTER_EPIC_POOL } from './starterRoster.js';
import { ZHONGTU_ROSTER, type ZhongtuEntry } from './roster/zhongtuRoster.js';
import { LEGEND_TAG_BY_TEMPLATE } from './roster/legendTagMembers.js';
import { MORPH_STONE_DEFS } from '../equipment/morphs.js';
import { getItemCount, transactItems } from '../items/ledger.js';

/** 第一章教学保蓝卡（仅保留名册 100 在册角色，与 ch1TeachGate 解耦以防循环依赖） */
const CH1_TEACH_LIVE_RARE_IDS = ['xushu'] as const;

/**
 * 36 核心可培养本体：
 * - 27 名中土深做绝品（含主角）
 * - 8 名开局紫伙伴（序章绑定池）
 * - 1 名首章教学蓝伙伴（徐庶）
 */
export const CORE_BODY_IDS: readonly string[] = [
  ...DEEP_TEMPLATE_IDS,
  ...STARTER_EPIC_POOL,
  ...CH1_TEACH_LIVE_RARE_IDS,
];

export const CORE_BODY_ID_SET = new Set<string>(CORE_BODY_IDS);

export function isCoreBodyId(templateId: string): boolean {
  return CORE_BODY_ID_SET.has(templateId);
}

export type SoulAspectRank = 1 | 2 | 3;

export const SOUL_ASPECT_RANK_LABELS: Record<SoulAspectRank, string> = {
  1: '初显',
  2: '融神',
  3: '证道',
};

export type SoulAspectArchetype =
  | 'war_breaker'
  | 'gambit_tactician'
  | 'sword_immortal'
  | 'heaven_mend'
  | 'soul_hex'
  | 'oath_guardian'
  | 'starfire_blaze'
  | 'twin_heart'
  | 'imperial_edict'
  | 'demon_seal'
  | 'shadow_step'
  | 'ancient_relic';

export interface SoulAspectDef {
  id: string;
  /** 来源历史/神话模板 ID（古器形态为 undefined） */
  sourceTemplateId?: string;
  /** 若由 T4 形态石转化而来，记录原 morphId */
  morphId?: string;
  name: string;
  shortTitle: string;
  rarity: Rarity;
  archetype: SoulAspectArchetype;
  archetypeLabel: string;
  /** 挂载后可与本体共同计入绝品标签羁绊 */
  legendTags: readonly string[];
  lore: string;
  /** 1/2/3 阶战技描述 */
  rankCopy: readonly [string, string, string];
}

export interface SoulAspectOwnedEntry {
  rank: SoulAspectRank;
  shards: number;
}

export interface SoulAspectState {
  owned: Record<string, SoulAspectOwnedEntry>;
  /** 角色 templateId -> 挂载的法相 aspectId（同一法相同时仅能附体一名角色） */
  mounted: Record<string, string>;
}

export interface UnitSoulAspectRuntime {
  id: string;
  name: string;
  rank: SoulAspectRank;
  archetype: SoulAspectArchetype;
  morphId?: string;
  tags: string[];
}

export const ASPECT_UPGRADE_COST: Record<1 | 2, { shards: number; gold: number; fateToken: number }> = {
  1: { shards: 2, gold: 400, fateToken: 400 },
  2: { shards: 4, gold: 900, fateToken: 900 },
};

export const ASPECT_MAX_DUPLICATE_FATE_TOKEN: Record<Rarity, number> = {
  common: 20,
  uncommon: 25,
  rare: 30,
  epic: 45,
  legendary: 80,
};

const ARCHETYPE_META: Record<
  SoulAspectArchetype,
  {
    label: string;
    suffix: string;
    rankCopy: readonly [string, string, string];
  }
> = {
  war_breaker: {
    label: '破阵·兵主',
    suffix: '兵主破阵相',
    rankCopy: [
      '破敌护盾或技能直击后，对目标身后同列贯刺 26% 攻击力真实余劲并回 10 气。',
      '破敌护盾或技能直击后，对目标身后同列贯刺 38% 攻击力真实余劲、挂破甲并回 14 气。',
      '破敌护盾或技能直击后，对目标身后同列贯刺 52% 攻击力真实余劲、挂破甲并回 20 气。',
    ],
  },
  gambit_tactician: {
    label: '背水·奇谋',
    suffix: '奇谋背水相',
    rankCopy: [
      '施放技能命中时，抽吸气力最高敌将 12 气转给自身并补 24% 攻击力灵伤。',
      '施放技能命中时，抽吸气力最高敌将 18 气转给自身并补 36% 攻击力灵伤。',
      '施放技能命中时，抽吸气力最高敌将 24 气转给自身并补 48% 攻击力灵伤（半血以下伤害翻倍）。',
    ],
  },
  sword_immortal: {
    label: '剑仙·飞虹',
    suffix: '青莲飞虹相',
    rankCopy: [
      '暴击或击杀时，飞剑无视护盾直取残血敌将 38% 攻击力；击杀再返 25 气。',
      '暴击或击杀时，飞剑无视护盾直取残血敌将 54% 攻击力；击杀再返 35 气。',
      '暴击或击杀时，飞剑无视护盾直取残血敌将 72% 攻击力；击杀再返 45 气并追加流血。',
    ],
  },
  heaven_mend: {
    label: '补天·造化',
    suffix: '造化补天相',
    rankCopy: [
      '溢疗或回合末触发造化：为最伤友军披 14% 上限金盾并回 10% 已损生命。',
      '溢疗或回合末触发造化：为前排与最伤友军披 20% 上限金盾并回 14% 已损生命。',
      '溢疗或回合末触发造化：为全队披 24% 上限金盾并净疗回 18% 已损生命。',
    ],
  },
  soul_hex: {
    label: '锁魂·诡道',
    suffix: '诡道锁魂相',
    rankCopy: [
      '技能或施毒命中后，触发蚀脉灵波 26% 攻击力并附加猎印 2 动。',
      '技能或施毒命中后，触发蚀脉灵波 38% 攻击力并附加猎印与迟缓 2 动。',
      '技能或施毒命中后，触发蚀脉灵波 52% 攻击力并附加猎印、迟缓与禁疗 2 动。',
    ],
  },
  oath_guardian: {
    label: '聚义·豪侠',
    suffix: '豪侠赴义相',
    rankCopy: [
      '同排友军受击时，豪侠立起 14% 上限护盾并对敌方出手者反斩 36% 攻击力。',
      '同排友军受击时，豪侠立起 20% 上限护盾并对敌方出手者反斩 50% 攻击力。',
      '同排友军受击时，豪侠立起 26% 上限护盾并对敌方出手者反斩 68% 攻击力、回 12 气。',
    ],
  },
  starfire_blaze: {
    label: '焚天·星火',
    suffix: '星火燎原相',
    rankCopy: [
      '技能命中点燃目标及邻格灼烧；若目标已灼烧则引爆 34% 攻击力余烬。',
      '技能命中点燃目标及邻格灼烧；若目标已灼烧则引爆 48% 攻击力余烬波及同排。',
      '技能命中点燃目标及邻格灼烧；若目标已灼烧则引爆 64% 攻击力余烬波及同排并破盾。',
    ],
  },
  twin_heart: {
    label: '倾城·连心',
    suffix: '连心共鸣相',
    rankCopy: [
      '技能命中或击杀后，同列友军回 14 气并协同补射 30% 攻击力。',
      '技能命中或击杀后，同列友军回 20 气并协同补射 44% 攻击力。',
      '技能命中或击杀后，同列友军回 26 气并协同补射 60% 攻击力且各自披盾。',
    ],
  },
  imperial_edict: {
    label: '天命·敕令',
    suffix: '天命敕令相',
    rankCopy: [
      '首回合及每 3 回合颁敕令：前排披 12% 上限护盾，中后排回 12 气。',
      '首回合及每 3 回合颁敕令：前排披 18% 上限护盾，中后排回 18 气。',
      '首回合及每 3 回合颁敕令：前排披 24% 上限护盾，全队回 22 气并清 1 负面。',
    ],
  },
  demon_seal: {
    label: '镇魔·玄法',
    suffix: '镇魔金印相',
    rankCopy: [
      '敌方破盾或友军受击时落下金印：反震敌将 30% 攻击力灵伤并削 12 气。',
      '敌方破盾或友军受击时落下金印：反震敌将 44% 攻击力灵伤并削 18 气、挂迟缓。',
      '敌方破盾或友军受击时落下金印：反震敌将 60% 攻击力灵伤并削 24 气、挂迟缓与破甲。',
    ],
  },
  shadow_step: {
    label: '化影·鬼步',
    suffix: '鬼步化影相',
    rankCopy: [
      '直击后幻化残影补斩 28% 攻击力；若场上已有我方分身则伤害再增 40%。',
      '直击后幻化残影补斩 40% 攻击力；若场上已有我方分身则伤害再增 50% 并回 10 气。',
      '直击后幻化残影补斩 54% 攻击力，并有空位时召 1 具残影参与合击！',
    ],
  },
  ancient_relic: {
    label: '古器·残魂',
    suffix: '古器法相',
    rankCopy: [
      '将古器形胚化入灵台，赋予对应器魂战技与属性增幅。',
      '器魂融神：战技系数与触发强度大幅提升。',
      '器魂证道：触发时额外联动回气并突破上限。',
    ],
  },
};

const CIRCLE_FALLBACK_TAG: Record<string, string> = {
  shu: 'tag_loyal_soul',
  qunxiong: 'tag_war_god',
  xiyou: 'tag_journey_west',
  fengshen: 'tag_fengshen',
  shanggu: 'tag_myth_ancestor',
  baxian: 'tag_sword_immortal',
  wuyue: 'tag_sword_immortal',
  jiangnan: 'tag_beauty_calamity',
  chuhan: 'tag_first_emperor',
  bingjia: 'tag_hundred_schools',
  zhonglie: 'tag_women_legend',
  liangshan: 'tag_outlaw_hero',
  wagang: 'tag_war_god',
  baolian: 'tag_healer_sage',
};

const EXPLICIT_ARCHETYPE: Record<string, SoulAspectArchetype> = {
  // 帝王/敕令
  caocao: 'gambit_tactician',
  liubang: 'imperial_edict',
  lishimin: 'imperial_edict',
  huangdi: 'imperial_edict',
  sunquan: 'imperial_edict',
  songjiang: 'imperial_edict',
  lijing: 'imperial_edict',
  taibai: 'imperial_edict',
  // 谋士/背水
  hanxin: 'gambit_tactician',
  simayi: 'gambit_tactician',
  guojia: 'gambit_tactician',
  zhangliang: 'gambit_tactician',
  guiguzi: 'gambit_tactician',
  sunwu: 'gambit_tactician',
  fanzeng: 'gambit_tactician',
  xiaohe: 'gambit_tactician',
  fanli: 'gambit_tactician',
  huangyueying: 'gambit_tactician',
  // 剑仙/飞虹
  libai: 'sword_immortal',
  lvdongbin: 'sword_immortal',
  ganjiang: 'sword_immortal',
  moye: 'sword_immortal',
  nieyinniang: 'sword_immortal',
  jingke: 'sword_immortal',
  yuenv: 'sword_immortal',
  zhuanzhu: 'sword_immortal',
  yanchixia: 'sword_immortal',
  // 兵主/破阵
  chiyou: 'war_breaker',
  zhangliao: 'war_breaker',
  jiangwei: 'war_breaker',
  yingbu: 'war_breaker',
  ganning: 'war_breaker',
  pangjuan: 'war_breaker',
  taishici: 'war_breaker',
  // 造化/补天
  fuxi: 'heaven_mend',
  dayu: 'heaven_mend',
  shennong: 'heaven_mend',
  taiyi: 'heaven_mend',
  zhenyuanzi: 'heaven_mend',
  baisuzhen: 'heaven_mend',
  tieguaili: 'heaven_mend',
  caiwenji: 'heaven_mend',
  qixiannv: 'heaven_mend',
  sanshengmu: 'heaven_mend',
  xuxian: 'heaven_mend',
  longnv: 'heaven_mend',
  // 星火/焚天
  luxun: 'starfire_blaze',
  wenzhong: 'starfire_blaze',
  aobing: 'starfire_blaze',
  leizhenzi: 'starfire_blaze',
  zhurongshi: 'starfire_blaze',
  jingwei: 'starfire_blaze',
  hanxiangzi: 'starfire_blaze',
  gongshuban: 'starfire_blaze',
  // 豪侠/聚义
  linchong: 'oath_guardian',
  wusong: 'oath_guardian',
  luzhishen: 'oath_guardian',
  xingtian: 'oath_guardian',
  qinqiong: 'oath_guardian',
  yuchigong: 'oath_guardian',
  luocheng: 'oath_guardian',
  wuzixu: 'oath_guardian',
  fankuai: 'oath_guardian',
  hanzhongli: 'oath_guardian',
  yangye: 'oath_guardian',
  shaseng: 'oath_guardian',
  huangfeihu: 'oath_guardian',
  menghuo: 'oath_guardian',
  kunlunnu: 'oath_guardian',
  caoguojiu: 'oath_guardian',
  // 倾城/连心
  yuji: 'twin_heart',
  daqiao: 'twin_heart',
  zhinu: 'twin_heart',
  muguiying: 'twin_heart',
  mulan: 'twin_heart',
  shetaijun: 'twin_heart',
  xiaoqing: 'twin_heart',
  zhuyingtai: 'twin_heart',
  hongxian: 'twin_heart',
  liangshanbo: 'twin_heart',
  niulang: 'twin_heart',
  // 锁魂/诡道
  shengongbao: 'soul_hex',
  xiwangmu: 'soul_hex',
  diaochan: 'soul_hex',
  fahai: 'soul_hex',
  gaojianli: 'soul_hex',
  zhizhujing: 'soul_hex',
  nvguowang: 'soul_hex',
  nuba: 'soul_hex',
  xiaoqiao: 'soul_hex',
  baimudan: 'soul_hex',
  mengjiangnv: 'soul_hex',
  // 镇魔/玄法
  zhaogongming: 'demon_seal',
  yunxiao: 'demon_seal',
  qiongxiao: 'demon_seal',
  bixiao: 'demon_seal',
  aoguang: 'demon_seal',
  zhongkui: 'demon_seal',
  zhangdaoling: 'demon_seal',
  xuxun: 'demon_seal',
  jigong: 'demon_seal',
  zhangguolao: 'demon_seal',
  // 化影/鬼步
  tuxingsun: 'shadow_step',
  dengchanyu: 'shadow_step',
  yaoli: 'shadow_step',
  yuangong: 'shadow_step',
  jinjiao: 'shadow_step',
  yinjiao: 'shadow_step',
  chenxiang: 'shadow_step',
  kuafu: 'shadow_step',
  gonggong: 'shadow_step',
  jumang: 'shadow_step',
  chengong: 'shadow_step',
  zhouwang: 'shadow_step',
  huangfeng: 'shadow_step',
  lancahe: 'shadow_step',
  wanxiliang: 'shadow_step',
  dongyong: 'shadow_step',
  xiangbo: 'shadow_step',
  pengyue: 'shadow_step',
};

function inferArchetype(entry: ZhongtuEntry): SoulAspectArchetype {
  const mapped = EXPLICIT_ARCHETYPE[entry.id];
  if (mapped) return mapped;
  switch (entry.role) {
    case 'tank':
      return 'oath_guardian';
    case 'st_heal':
    case 'aoe_heal':
      return 'heaven_mend';
    case 'group_amp':
      return 'imperial_edict';
    case 'st_ctrl':
    case 'aoe_ctrl':
      return 'soul_hex';
    case 'aoe_dps':
      return 'starfire_blaze';
    case 'st_burst':
      return 'sword_immortal';
    default:
      return 'shadow_step';
  }
}

function resolveAspectLegendTags(entry: ZhongtuEntry): string[] {
  const explicit = LEGEND_TAG_BY_TEMPLATE[entry.id];
  if (explicit?.length) return [...explicit];
  const fallback = entry.circleId ? CIRCLE_FALLBACK_TAG[entry.circleId] : undefined;
  return fallback ? [fallback] : ['tag_hundred_schools'];
}

function buildZhongtuSoulAspects(): SoulAspectDef[] {
  return ZHONGTU_ROSTER.filter((entry) => !CORE_BODY_ID_SET.has(entry.id)).map((entry) => {
    const archetype = inferArchetype(entry);
    const meta = ARCHETYPE_META[archetype];
    return {
      id: `aspect_${entry.id}`,
      sourceTemplateId: entry.id,
      name: `${entry.name}·${entry.motif}`,
      shortTitle: `${entry.name}法相`,
      rarity: entry.rarity,
      archetype,
      archetypeLabel: meta.label,
      legendTags: resolveAspectLegendTags(entry),
      lore: entry.lore || `唤醒${entry.name}【${entry.motif}】残魂附体，与本体共鸣羁绊。`,
      rankCopy: meta.rankCopy,
    };
  });
}

const MORPH_RANK_COPY: Record<string, readonly [string, string, string]> = {
  morph_bleed_edge: [
    '技能附带 1 层流血（2 动），命中流血目标追加 18% 攻击力撕裂伤害。',
    '技能附带 1 层流血（2 动），命中流血目标追加 30% 攻击力撕裂伤害。',
    '技能附带 2 层流血（2 动），命中流血目标追加 44% 攻击力撕裂伤害并回 10 气。',
  ],
  morph_frost_touch: [
    '技能附带迟缓（1 动），对迟缓目标额外造成 20% 攻击力寒霜伤害。',
    '技能附带迟缓（2 动），对迟缓目标额外造成 32% 攻击力寒霜伤害。',
    '技能附带迟缓（2 动），对迟缓目标额外造成 46% 攻击力寒霜伤害并削 12 气。',
  ],
  morph_life_drain: [
    '直击伤害的 18% 转为自身回血（溢疗可联动《道藏》共鸣）。',
    '直击伤害的 28% 转为自身回血（溢疗可联动《道藏》共鸣）。',
    '直击伤害的 38% 转为自身回血，溢出部分按 50% 转为护盾。',
  ],
  morph_shield_break: [
    '对有盾目标技能 +40% 伤害；破盾时额外炸出 28% 攻击力破甲冲击。',
    '对有盾目标技能 +50% 伤害；破盾时额外炸出 42% 攻击力破甲冲击并回 12 气。',
    '对有盾目标技能 +60% 伤害；破盾时额外炸出 58% 攻击力破甲冲击并回 18 气。',
  ],
  morph_chain: [
    '击杀目标后，对另一名敌将追击 50% 攻击力连锁斩击。',
    '击杀目标后，对另一名敌将追击 70% 攻击力连锁斩击并回 15 气。',
    '击杀目标后，对最多 2 名敌将追击 65% 攻击力连锁斩击并回 20 气。',
  ],
  morph_guard_up: [
    '施放技能后为自身披上 14% 生命上限护盾。',
    '施放技能后为自身及同排友军披上 18% 生命上限护盾。',
    '施放技能后为自身及同排友军披上 24% 生命上限护盾并回 10 气。',
  ],
  morph_echo_strike: [
    '施放技能直击后，额外回响追击一次 38% 攻击力（每回合限 1 次）。',
    '施放技能直击后，额外回响追击一次 54% 攻击力（每回合限 1 次）。',
    '施放技能直击后，额外回响追击一次 72% 攻击力并回复 12 气。',
  ],
  morph_cleanse_heal: [
    '治疗技能附带净化 1 个负面效果，并为最伤友军附加 10% 上限护盾。',
    '治疗技能附带净化 1 个负面效果，并为最伤友军附加 16% 上限护盾与 10 气。',
    '治疗技能附带净化 1 个负面效果，并为全队最伤 2 人附加 20% 上限护盾与 14 气。',
  ],
};

function buildMorphSoulAspects(): SoulAspectDef[] {
  return MORPH_STONE_DEFS.map((m) => ({
    id: `aspect_${m.id}`,
    morphId: m.id,
    name: `古器·${m.name}相`,
    shortTitle: `${m.name}器魂`,
    rarity: 'epic' as Rarity,
    archetype: 'ancient_relic' as const,
    archetypeLabel: ARCHETYPE_META.ancient_relic.label,
    legendTags: ['tag_hundred_schools'],
    lore: `由古器形胚「${m.name}」炼化而成的器魂法相：${m.description}。`,
    rankCopy: MORPH_RANK_COPY[m.id] ?? ARCHETYPE_META.ancient_relic.rankCopy,
  }));
}

/** 全部法相名录（64 名宿残魂 + 8 古器形胚 = 72 尊基础法相，支持插件动态扩展） */
export const SOUL_ASPECT_REGISTRY: SoulAspectDef[] = [
  ...buildZhongtuSoulAspects(),
  ...buildMorphSoulAspects(),
];

const ASPECT_BY_ID = new Map(SOUL_ASPECT_REGISTRY.map((a) => [a.id, a]));
const ASPECT_BY_SOURCE_TEMPLATE = new Map(
  SOUL_ASPECT_REGISTRY.filter((a) => a.sourceTemplateId).map((a) => [a.sourceTemplateId!, a]),
);
const ASPECT_BY_MORPH = new Map(
  SOUL_ASPECT_REGISTRY.filter((a) => a.morphId).map((a) => [a.morphId!, a]),
);

export function registerSoulAspect(def: SoulAspectDef): void {
  const idx = SOUL_ASPECT_REGISTRY.findIndex((a) => a.id === def.id);
  if (idx >= 0) SOUL_ASPECT_REGISTRY[idx] = def;
  else SOUL_ASPECT_REGISTRY.push(def);
  ASPECT_BY_ID.set(def.id, def);
  if (def.sourceTemplateId) ASPECT_BY_SOURCE_TEMPLATE.set(def.sourceTemplateId, def);
  if (def.morphId) ASPECT_BY_MORPH.set(def.morphId, def);
}

export function unregisterSoulAspect(aspectId: string): boolean {
  const idx = SOUL_ASPECT_REGISTRY.findIndex((a) => a.id === aspectId);
  if (idx < 0) return false;
  const [removed] = SOUL_ASPECT_REGISTRY.splice(idx, 1);
  ASPECT_BY_ID.delete(aspectId);
  if (removed?.sourceTemplateId) ASPECT_BY_SOURCE_TEMPLATE.delete(removed.sourceTemplateId);
  if (removed?.morphId) ASPECT_BY_MORPH.delete(removed.morphId);
  return true;
}

export function getSoulAspectDef(aspectId: string): SoulAspectDef | undefined {
  return ASPECT_BY_ID.get(aspectId);
}

export function soulAspectForTemplate(templateId: string): SoulAspectDef | undefined {
  return ASPECT_BY_SOURCE_TEMPLATE.get(templateId);
}

export function soulAspectForMorph(morphId: string): SoulAspectDef | undefined {
  return ASPECT_BY_MORPH.get(morphId);
}

export function listSoulAspectDefs(): readonly SoulAspectDef[] {
  return SOUL_ASPECT_REGISTRY;
}

export function defaultSoulAspectState(): SoulAspectState {
  return { owned: {}, mounted: {} };
}

/**
 * 幂等归一化并无损兼容旧档：
 * 1. 自动把背包 `morphStones` 与角色 `characterMorphs` 映射为已拥有/已挂载的古器法相；
 * 2. 自动为旧档中已拥有的非核心扩展历史人物解锁对应名宿法相（保留 100% 收藏进度）。
 */
export function normalizeSoulAspects(state: PlayerState): SoulAspectState {
  const raw = state.soulAspects;
  const owned: Record<string, SoulAspectOwnedEntry> = {};
  if (raw?.owned && typeof raw.owned === 'object') {
    for (const [id, entry] of Object.entries(raw.owned)) {
      if (!ASPECT_BY_ID.has(id) || !entry) continue;
      const rankNum = Number(entry.rank);
      const rank: SoulAspectRank = rankNum >= 3 ? 3 : rankNum === 2 ? 2 : 1;
      const shards = Number.isFinite(entry.shards) && entry.shards > 0 ? Math.floor(entry.shards) : 0;
      owned[id] = { rank, shards };
    }
  }

  // 兼容旧档 T4 形态石
  for (const morphId of state.morphStones ?? []) {
    const def = ASPECT_BY_MORPH.get(morphId);
    if (def && !owned[def.id]) owned[def.id] = { rank: 1, shards: 0 };
  }
  for (const morphId of Object.values(state.characterMorphs ?? {})) {
    const def = ASPECT_BY_MORPH.get(morphId);
    if (def && !owned[def.id]) owned[def.id] = { rank: 1, shards: 0 };
  }

  // 兼容旧档已拥有的非核心扩展卡 -> 同步解锁同名名宿法相
  for (const [tid, prog] of Object.entries(state.roster ?? {})) {
    if (!prog?.owned || CORE_BODY_ID_SET.has(tid)) continue;
    const def = ASPECT_BY_SOURCE_TEMPLATE.get(tid);
    if (!def) continue;
    const targetRank: SoulAspectRank = prog.star >= 4 ? 3 : prog.star >= 2 ? 2 : 1;
    const cur = owned[def.id];
    if (!cur) {
      owned[def.id] = { rank: targetRank, shards: Math.max(0, prog.cardShards ?? 0) };
    } else if (cur.rank < targetRank) {
      owned[def.id] = { ...cur, rank: targetRank };
    }
  }

  const mounted: Record<string, string> = {};
  const usedAspects = new Set<string>();
  if (raw?.mounted && typeof raw.mounted === 'object') {
    for (const [tid, aspectId] of Object.entries(raw.mounted)) {
      if (!aspectId || !owned[aspectId] || usedAspects.has(aspectId)) continue;
      mounted[tid] = aspectId;
      usedAspects.add(aspectId);
    }
  }
  // 若旧档有 characterMorphs 且该角色尚未挂载法相，自动承接挂载
  for (const [tid, morphId] of Object.entries(state.characterMorphs ?? {})) {
    if (mounted[tid]) continue;
    const def = ASPECT_BY_MORPH.get(morphId);
    if (!def || !owned[def.id] || usedAspects.has(def.id)) continue;
    mounted[tid] = def.id;
    usedAspects.add(def.id);
  }

  return { owned, mounted };
}

export function getMountedSoulAspect(
  state: PlayerState,
  templateId: string,
): { def: SoulAspectDef; rank: SoulAspectRank } | undefined {
  const aspectId = state.soulAspects?.mounted?.[templateId];
  if (!aspectId) return undefined;
  const def = ASPECT_BY_ID.get(aspectId);
  const owned = state.soulAspects?.owned?.[aspectId];
  if (!def || !owned) return undefined;
  return { def, rank: owned.rank };
}

export function getMountedSoulAspectRuntime(
  state: PlayerState,
  templateId: string,
): UnitSoulAspectRuntime | undefined {
  const active = getMountedSoulAspect(state, templateId);
  if (!active) return undefined;
  return {
    id: active.def.id,
    name: active.def.shortTitle,
    rank: active.rank,
    archetype: active.def.archetype,
    morphId: active.def.morphId,
    tags: [...active.def.legendTags],
  };
}

/** 法相对技能组合器的修饰（零养成成本即刻改变技能形态） */
export function listSoulAspectSkillModifiers(
  state: PlayerState,
  templateId: string,
): SkillModifier[] {
  const active = getMountedSoulAspect(state, templateId);
  if (!active) return [];
  const { def, rank } = active;
  // 若旧档 characterMorphs 已挂同一 morphId，不重复叠加技能修饰
  if (def.morphId && state.characterMorphs?.[templateId] === def.morphId) {
    return [];
  }
  const baseBonus = rank === 3 ? 0.14 : rank === 2 ? 0.08 : 0.04;
  const mod: SkillModifier = {
    source: 'equipment',
    label: `法相·${def.shortTitle}`,
    multiplierDelta: baseBonus,
  };
  if (def.morphId === 'morph_bleed_edge') {
    mod.statusPatches = [{ statusId: 'bleed', duration: 2, layers: rank === 3 ? 2 : 1 }];
  } else if (def.morphId === 'morph_frost_touch') {
    mod.statusPatches = [{ statusId: 'slow', duration: rank >= 2 ? 2 : 1 }];
  } else if (def.morphId === 'morph_shield_break') {
    mod.effectPatches = [{ kind: 'vs_shield', multiplier: rank === 3 ? 1.6 : rank === 2 ? 1.5 : 1.4 }];
  } else if (def.morphId === 'morph_cleanse_heal') {
    mod.effectPatches = [{ kind: 'cleanse' }];
    mod.addTags = ['cleanse'];
  } else if (def.archetype === 'starfire_blaze') {
    mod.statusPatches = [{ statusId: 'burn', duration: 2 }];
  } else if (def.archetype === 'war_breaker' && rank >= 2) {
    mod.statusPatches = [{ statusId: 'shred', duration: 2 }];
  } else if (def.archetype === 'soul_hex') {
    mod.statusPatches = [{ statusId: 'mark_prey', duration: 2 }];
  }
  return [mod];
}

export function unlockSoulAspect(
  state: PlayerState,
  aspectId: string,
): {
  ok: boolean;
  state: PlayerState;
  kind: 'new' | 'shard' | 'max_refund';
  fateTokenGained: number;
  message: string;
} {
  const def = ASPECT_BY_ID.get(aspectId);
  if (!def) {
    return { ok: false, state, kind: 'new', fateTokenGained: 0, message: `未知法相：${aspectId}` };
  }
  const cur = normalizeSoulAspects(state);
  const existing = cur.owned[aspectId];
  if (!existing) {
    const next: PlayerState = {
      ...state,
      soulAspects: {
        ...cur,
        owned: { ...cur.owned, [aspectId]: { rank: 1, shards: 0 } },
      },
    };
    return {
      ok: true,
      state: next,
      kind: 'new',
      fateTokenGained: 0,
      message: `唤醒名宿法相【${def.name}】（初显）`,
    };
  }
  if (existing.rank >= 3) {
    const isLeg = def.rarity === 'legendary';
    const goldRefund = def.rarity === 'epic' ? 220 : def.rarity === 'rare' ? 140 : 80;
    const tx = transactItems(state, {
      gain: isLeg ? [{ itemId: 'ticket', count: 1 }] : [{ itemId: 'gold', count: goldRefund }],
    });
    const nextState = tx.ok ? { ...tx.state, soulAspects: cur } : { ...state, soulAspects: cur };
    return {
      ok: true,
      state: nextState,
      kind: 'max_refund',
      fateTokenGained: 0,
      message: isLeg
        ? `【${def.shortTitle}】已证道满阶，化作寻访帖 +1！`
        : `【${def.shortTitle}】已证道满阶，化作灵石 +${goldRefund}。`,
    };
  }
  const next: PlayerState = {
    ...state,
    soulAspects: {
      ...cur,
      owned: {
        ...cur.owned,
        [aspectId]: { ...existing, shards: existing.shards + 1 },
      },
    },
  };
  return {
    ok: true,
    state: next,
    kind: 'shard',
    fateTokenGained: 0,
    message: `获得【${def.shortTitle}】残魂 ×1（当前 ${existing.shards + 1}）`,
  };
}

export function mountSoulAspect(
  state: PlayerState,
  templateId: string,
  aspectId: string,
): { ok: boolean; state: PlayerState; message: string } {
  const def = ASPECT_BY_ID.get(aspectId);
  if (!def) return { ok: false, state, message: '未知法相' };
  const cur = normalizeSoulAspects(state);
  if (!cur.owned[aspectId]) return { ok: false, state, message: `尚未唤醒【${def.shortTitle}】` };
  if (!state.roster?.[templateId]?.owned && templateId !== 'hero') {
    return { ok: false, state, message: '角色尚未拥有，无法附体法相' };
  }
  const mounted = { ...cur.mounted };
  // 同一尊法相只可附体一人：若别处已挂则自动卸下转挂
  for (const [holderId, mountedId] of Object.entries(mounted)) {
    if (mountedId === aspectId && holderId !== templateId) {
      delete mounted[holderId];
    }
  }
  mounted[templateId] = aspectId;
  return {
    ok: true,
    state: { ...state, soulAspects: { ...cur, mounted } },
    message: `已将【${def.name}】附体，零养成即刻生效。`,
  };
}

export function unmountSoulAspect(
  state: PlayerState,
  templateId: string,
): { ok: boolean; state: PlayerState; message: string } {
  const cur = normalizeSoulAspects(state);
  if (!cur.mounted[templateId]) return { ok: false, state, message: '当前未附体法相' };
  const mounted = { ...cur.mounted };
  const prev = ASPECT_BY_ID.get(mounted[templateId]!);
  delete mounted[templateId];
  return {
    ok: true,
    state: { ...state, soulAspects: { ...cur, mounted } },
    message: `已卸下【${prev?.shortTitle ?? '法相'}】。`,
  };
}

export function upgradeSoulAspect(
  state: PlayerState,
  aspectId: string,
  payment: 'shards' | 'gold' | 'fate_token' = 'shards',
): { ok: boolean; state: PlayerState; message: string } {
  const def = ASPECT_BY_ID.get(aspectId);
  if (!def) return { ok: false, state, message: '未知法相' };
  const cur = normalizeSoulAspects(state);
  const owned = cur.owned[aspectId];
  if (!owned) return { ok: false, state, message: '尚未唤醒该法相' };
  if (owned.rank >= 3) return { ok: false, state, message: '该法相已达最高境界【证道】' };

  const curRank = owned.rank as 1 | 2;
  const cost = ASPECT_UPGRADE_COST[curRank];
  const nextRank = (curRank + 1) as SoulAspectRank;
  let nextState = state;
  let nextShards = owned.shards;

  if (payment === 'shards') {
    if (owned.shards < cost.shards) {
      return {
        ok: false,
        state,
        message: `残魂不足（${owned.shards}/${cost.shards}），可改用 ${cost.gold} 灵石升阶。`,
      };
    }
    nextShards -= cost.shards;
  } else {
    const have = getItemCount(state, 'gold');
    if (have < cost.gold) {
      return {
        ok: false,
        state,
        message: `灵石不足（${have}/${cost.gold}）。`,
      };
    }
    const tx = transactItems(state, { cost: [{ itemId: 'gold', count: cost.gold }] });
    if (!tx.ok) return { ok: false, state, message: tx.message };
    nextState = tx.state;
  }

  return {
    ok: true,
    state: {
      ...nextState,
      soulAspects: {
        ...cur,
        owned: {
          ...cur.owned,
          [aspectId]: { rank: nextRank, shards: nextShards },
        },
      },
    },
    message: `【${def.shortTitle}】升阶至【${SOUL_ASPECT_RANK_LABELS[nextRank]}】！`,
  };
}

/**
 * 自愿将已培养的非核心扩展体资源折算返还为：对应名宿法相残魂 + 修为 + 命缘币。
 * 不删核心本体、不强迫旧档操作。
 */
export function reclaimExpandBodiesToAspects(state: PlayerState): {
  ok: boolean;
  state: PlayerState;
  convertedCount: number;
  refundedXiuwei: number;
  refundedFateToken: number;
  message: string;
} {
  const cur = normalizeSoulAspects(state);
  const owned = { ...cur.owned };
  const roster = { ...(state.roster ?? {}) };
  const formation = { ...(state.formation ?? {}) };
  let convertedCount = 0;
  let refundedXiuwei = 0;
  let refundedFateToken = 0;

  for (const [tid, prog] of Object.entries(roster)) {
    if (!prog?.owned || CORE_BODY_ID_SET.has(tid)) continue;
    const def = ASPECT_BY_SOURCE_TEMPLATE.get(tid);
    if (!def) continue;
    const investedLevels = Math.max(0, (prog.level ?? 1) - 1);
    const investedNodes = (prog.cultivationNodes ?? 0) + (prog.breakthroughTier ?? 0) * 6;
    const shardGain = Math.max(1, (prog.star ?? 0) + (prog.cardShards ?? 0));
    refundedXiuwei += investedLevels * 12 + investedNodes * 18;
    refundedFateToken += 25 + (prog.star ?? 0) * 15;
    const prev = owned[def.id] ?? { rank: 1 as SoulAspectRank, shards: 0 };
    owned[def.id] = { rank: prev.rank, shards: prev.shards + shardGain };
    roster[tid] = {
      ...prog,
      level: 1,
      exp: 0,
      star: 0,
      cardShards: 0,
      cultivationNodes: 0,
      breakthroughTier: 0,
    };
    if (formation[tid] != null) delete formation[tid];
    convertedCount += 1;
  }

  if (convertedCount === 0) {
    return {
      ok: false,
      state,
      convertedCount: 0,
      refundedXiuwei: 0,
      refundedFateToken: 0,
      message: '没有可归元折算的非核心扩展伙伴。',
    };
  }

  const gains: { itemId: string; count: number }[] = [];
  if (refundedXiuwei > 0) gains.push({ itemId: 'xiuwei', count: refundedXiuwei });
  const ticketsRefunded = Math.floor(refundedFateToken / 100);
  const goldRefunded = (refundedFateToken % 100) * 3;
  if (ticketsRefunded > 0) gains.push({ itemId: 'ticket', count: ticketsRefunded });
  if (goldRefunded > 0) gains.push({ itemId: 'gold', count: goldRefunded });
  const tx = transactItems(
    { ...state, roster, formation, soulAspects: { ...cur, owned } },
    { gain: gains },
  );
  const nextState = tx.ok ? tx.state : { ...state, roster, formation, soulAspects: { ...cur, owned } };
  const refundParts = [
    ...(refundedXiuwei > 0 ? [`${refundedXiuwei} 修为`] : []),
    ...(ticketsRefunded > 0 ? [`寻访帖 +${ticketsRefunded}`] : []),
    ...(goldRefunded > 0 ? [`灵石 +${goldRefunded}`] : []),
  ];
  return {
    ok: true,
    state: nextState,
    convertedCount,
    refundedXiuwei,
    refundedFateToken: 0,
    message: `已归元 ${convertedCount} 位名宿残魂，返还 ${refundParts.join('、')}，残魂已入法相库。`,
  };
}

// ─── CombatRuleBus 注册：12 大名宿法相原型 + 8 大古器残魂 ──────────────────────────

function lowestHpLiving(units: UnitRuntime[]): UnitRuntime | undefined {
  return units
    .filter((u) => isLiving(u) && !u.shadeOf)
    .sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp) || a.slot - b.slot)[0];
}

function highestQiLiving(units: UnitRuntime[]): UnitRuntime | undefined {
  return units
    .filter((u) => isLiving(u) && !u.shadeOf)
    .sort((a, b) => b.qi - a.qi || a.slot - b.slot)[0];
}

function behindTargetInColumn(foes: UnitRuntime[], target: UnitRuntime): UnitRuntime | undefined {
  const c = colOf(target.slot);
  return foes
    .filter((u) => isLiving(u) && u.uid !== target.uid && colOf(u.slot) === c)
    .sort((a, b) => b.slot - a.slot)[0];
}

function rankPick<T>(rank: SoulAspectRank, r1: T, r2: T, r3: T): T {
  return rank === 3 ? r3 : rank === 2 ? r2 : r1;
}

let aspectBusRegistered = false;

export function registerSoulAspectBusRules(): void {
  if (aspectBusRegistered) return;
  aspectBusRegistered = true;

  // 1. 破阵·兵主
  registerBusRule({
    id: 'aspect_rule_war_breaker',
    source: 'soul_aspect',
    name: '破阵兵主',
    priority: 42,
    triggers: ['on_shield_break', 'on_direct_hit'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid) return false;
      if (owner.soulAspect?.archetype !== 'war_breaker') return false;
      if (ctx.trigger === 'on_direct_hit' && !ctx.isSkill) return false;
      if (!ctx.target) return false;
      const rank = owner.soulAspect.rank;
      const pierceTarget = behindTargetInColumn(ctx.foes, ctx.target) ?? lowestHpLiving(ctx.foes);
      if (!pierceTarget || !isLiving(pierceTarget)) return false;
      const pct = rankPick(rank, 0.26, 0.38, 0.52);
      const qiGain = rankPick(rank, 10, 14, 20);
      const dmg = scaleChainValue(owner.atk * pct, ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, pierceTarget, dmg, {
        source: 'soul_aspect',
        bypassShield: true,
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: ctx.chainFrom,
        report: (dealt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】兵主贯阵，穿透直伤 ${pierceTarget.name} ${dealt} 点。`,
      });
      if (rank >= 2 && isLiving(pierceTarget)) {
        ctx.actions.applyStatus(owner, pierceTarget, 'shred', 2);
      }
      ctx.actions.grantQi(owner, owner, qiGain, {
        source: 'soul_aspect',
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
      });
      if (res.killed) {
        ctx.dispatchNested('on_unit_kill', { actor: owner, target: pierceTarget, chainFrom: owner.soulAspect.name });
      }
      return true;
    },
  });

  // 2. 背水·奇谋
  registerBusRule({
    id: 'aspect_rule_gambit_tactician',
    source: 'soul_aspect',
    name: '背水奇谋',
    priority: 44,
    triggers: ['on_direct_hit'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid || !ctx.isSkill) return false;
      if (owner.soulAspect?.archetype !== 'gambit_tactician') return false;
      const rank = owner.soulAspect.rank;
      const victim = highestQiLiving(ctx.foes) ?? ctx.target;
      if (!victim || !isLiving(victim)) return false;
      const steal = rankPick(rank, 12, 18, 24);
      const actualSteal = Math.min(victim.qi, steal);
      victim.qi = Math.max(0, victim.qi - actualSteal);
      ctx.actions.grantQi(owner, owner, Math.max(8, actualSteal), {
        source: 'soul_aspect',
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
      });
      const mult = rankPick(rank, 0.24, 0.36, 0.48) * (rank === 3 && owner.hp <= owner.maxHp * 0.5 ? 2 : 1);
      const dmg = scaleChainValue(owner.atk * mult, ctx.chainDepth);
      ctx.actions.dealRuleDamage(owner, victim, dmg, {
        source: 'soul_aspect',
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: ctx.chainFrom,
        report: (dealt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】背水奇策抽气 ${actualSteal}，灵伤 ${victim.name} ${dealt} 点。`,
      });
      return true;
    },
  });

  // 3. 剑仙·飞虹
  registerBusRule({
    id: 'aspect_rule_sword_immortal',
    source: 'soul_aspect',
    name: '剑仙飞虹',
    priority: 41,
    triggers: ['on_crit', 'on_unit_kill'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid) return false;
      if (owner.soulAspect?.archetype !== 'sword_immortal') return false;
      const rank = owner.soulAspect.rank;
      const target = lowestHpLiving(ctx.foes);
      if (!target) return false;
      const pct = rankPick(rank, 0.38, 0.54, 0.72);
      const dmg = scaleChainValue(owner.atk * pct, ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, target, dmg, {
        source: 'soul_aspect',
        bypassShield: true,
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: ctx.chainFrom,
        report: (dealt) => {
          const id = owner.soulAspect!.id;
          const verb =
            id === 'aspect_libai'
              ? '青莲剑歌斩落'
              : id === 'aspect_yuenv'
                ? '越女剑意疾刺'
                : id === 'aspect_lvdongbin'
                  ? '纯阳剑诀破空'
                  : '飞虹剑气贯穿';
          return `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】${verb} ${target.name} ${dealt} 点！`;
        },
      });
      if (rank === 3 && isLiving(target)) {
        ctx.actions.applyStatus(owner, target, 'bleed', 2, { layers: 1 });
      }
      if (ctx.trigger === 'on_unit_kill' || res.killed) {
        const refund = rankPick(rank, 25, 35, 45);
        ctx.actions.grantQi(owner, owner, refund, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
        });
      }
      return true;
    },
  });

  // 4. 补天·造化
  registerBusRule({
    id: 'aspect_rule_heaven_mend',
    source: 'soul_aspect',
    name: '补天造化',
    priority: 45,
    triggers: ['on_overheal', 'on_turn_end'],
    run(owner, ctx) {
      if (owner.soulAspect?.archetype !== 'heaven_mend') return false;
      if (ctx.trigger === 'on_overheal' && owner.uid !== ctx.actor.uid) return false;
      const rank = owner.soulAspect.rank;
      const shieldPct = rankPick(rank, 0.14, 0.2, 0.24);
      const healPct = rankPick(rank, 0.1, 0.14, 0.18);
      const targets =
        rank === 3
          ? ctx.allies.filter((u) => isLiving(u) && !u.shadeOf)
          : [lowestHpLiving(ctx.allies)].filter((u): u is UnitRuntime => Boolean(u));
      if (!targets.length) return false;
      for (const ally of targets) {
        const sh = scaleChainValue(ally.maxHp * shieldPct, ctx.chainDepth);
        ctx.actions.grantShield(owner, ally, sh, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (amt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】造化金盾护持 ${ally.name} +${amt}。`,
        });
        const missing = Math.max(0, ally.maxHp - ally.hp);
        if (missing > 0) {
          ctx.actions.healUnit(owner, ally, scaleChainValue(missing * healPct, ctx.chainDepth), {
            source: 'soul_aspect',
            resonanceId: owner.soulAspect.id,
            resonanceName: owner.soulAspect.name,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (applied) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】造化回春 ${ally.name} +${applied}。`,
          });
        }
      }
      return true;
    },
  });

  // 5. 锁魂·诡道
  registerBusRule({
    id: 'aspect_rule_soul_hex',
    source: 'soul_aspect',
    name: '锁魂诡道',
    priority: 46,
    triggers: ['on_direct_hit', 'on_poison_apply'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid) return false;
      if (owner.soulAspect?.archetype !== 'soul_hex') return false;
      if (ctx.trigger === 'on_direct_hit' && !ctx.isSkill) return false;
      if (!ctx.target || !isLiving(ctx.target)) return false;
      const rank = owner.soulAspect.rank;
      const pct = rankPick(rank, 0.26, 0.38, 0.52);
      const dmg = scaleChainValue(owner.atk * pct, ctx.chainDepth);
      ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
        source: 'soul_aspect',
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】诡道蚀脉，灵伤 ${ctx.target!.name} ${dealt} 点。`,
      });
      if (isLiving(ctx.target)) {
        ctx.actions.applyStatus(owner, ctx.target, 'mark_prey', 2);
        if (rank >= 2) ctx.actions.applyStatus(owner, ctx.target, 'slow', 2);
        if (rank === 3) ctx.actions.applyStatus(owner, ctx.target, 'heal_block', 2);
      }
      return true;
    },
  });

  // 6. 聚义·豪侠
  registerBusRule({
    id: 'aspect_rule_oath_guardian',
    source: 'soul_aspect',
    name: '聚义豪侠',
    priority: 43,
    triggers: ['on_ally_attacked'],
    run(owner, ctx) {
      if (owner.soulAspect?.archetype !== 'oath_guardian') return false;
      if (!ctx.target || rowOf(ctx.target.slot) !== rowOf(owner.slot)) return false;
      const rank = owner.soulAspect.rank;
      const shieldAmt = scaleChainValue(owner.maxHp * rankPick(rank, 0.14, 0.2, 0.26), ctx.chainDepth);
      ctx.actions.grantShield(owner, owner, shieldAmt, {
        source: 'soul_aspect',
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (amt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】豪侠护排，得盾 ${amt}。`,
      });
      if (ctx.actor && isLiving(ctx.actor)) {
        const dmg = scaleChainValue(owner.atk * rankPick(rank, 0.36, 0.5, 0.68), ctx.chainDepth);
        ctx.actions.dealRuleDamage(owner, ctx.actor, dmg, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】反斩来敌 ${ctx.actor.name} ${dealt} 点！`,
        });
      }
      if (rank === 3) {
        ctx.actions.grantQi(owner, owner, 12, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
        });
      }
      return true;
    },
  });

  // 7. 焚天·星火
  registerBusRule({
    id: 'aspect_rule_starfire_blaze',
    source: 'soul_aspect',
    name: '焚天星火',
    priority: 47,
    triggers: ['on_direct_hit'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid || !ctx.isSkill) return false;
      if (owner.soulAspect?.archetype !== 'starfire_blaze') return false;
      if (!ctx.target || !isLiving(ctx.target)) return false;
      const rank = owner.soulAspect.rank;
      const alreadyBurning = ctx.target.statuses.some((s) => s.statusId === 'burn' && s.remaining > 0);
      ctx.actions.applyStatus(owner, ctx.target, 'burn', 2);
      if (!alreadyBurning) return true;
      const pct = rankPick(rank, 0.34, 0.48, 0.64);
      const targets =
        rank >= 2
          ? ctx.foes.filter((u) => isLiving(u) && rowOf(u.slot) === rowOf(ctx.target!.slot))
          : [ctx.target];
      for (const foe of targets) {
        const res = ctx.actions.dealRuleDamage(owner, foe, scaleChainValue(owner.atk * pct, ctx.chainDepth), {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】引爆星火余烬，灼伤 ${foe.name} ${dealt} 点。`,
        });
        if (res.brokeShield) {
          ctx.dispatchNested('on_shield_break', { actor: owner, target: foe, chainFrom: owner.soulAspect.name });
        }
      }
      return true;
    },
  });

  // 8. 倾城·连心
  registerBusRule({
    id: 'aspect_rule_twin_heart',
    source: 'soul_aspect',
    name: '倾城连心',
    priority: 48,
    triggers: ['on_direct_hit', 'on_unit_kill'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid) return false;
      if (owner.soulAspect?.archetype !== 'twin_heart') return false;
      if (ctx.trigger === 'on_direct_hit' && !ctx.isSkill) return false;
      const mate = ctx.allies.find(
        (u) => isLiving(u) && !u.shadeOf && u.uid !== owner.uid && colOf(u.slot) === colOf(owner.slot),
      );
      if (!mate) return false;
      const rank = owner.soulAspect.rank;
      ctx.actions.grantQi(owner, mate, rankPick(rank, 14, 20, 26), {
        source: 'soul_aspect',
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
      });
      const foe = (ctx.target && isLiving(ctx.target) ? ctx.target : undefined) ?? lowestHpLiving(ctx.foes);
      if (foe) {
        const dmg = scaleChainValue(mate.atk * rankPick(rank, 0.3, 0.44, 0.6), ctx.chainDepth);
        ctx.actions.dealRuleDamage(mate, foe, dmg, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】${mate.name}同列连心补射 ${foe.name} ${dealt} 点。`,
        });
      }
      if (rank === 3) {
        for (const u of [owner, mate]) {
          ctx.actions.grantShield(owner, u, scaleChainValue(u.maxHp * 0.1, ctx.chainDepth), {
            source: 'soul_aspect',
            resonanceId: owner.soulAspect.id,
            resonanceName: owner.soulAspect.name,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (amt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】连心同护 ${u.name} +${amt} 盾。`,
          });
        }
      }
      return true;
    },
  });

  // 9. 天命·敕令
  registerBusRule({
    id: 'aspect_rule_imperial_edict',
    source: 'soul_aspect',
    name: '天命敕令',
    priority: 40,
    triggers: ['on_turn_start'],
    run(owner, ctx) {
      if (owner.soulAspect?.archetype !== 'imperial_edict') return false;
      if ((ctx.state.turn - 1) % 3 !== 0) return false;
      const rank = owner.soulAspect.rank;
      const shPct = rankPick(rank, 0.12, 0.18, 0.24);
      const qiAmt = rankPick(rank, 12, 18, 22);
      let did = false;
      for (const ally of ctx.allies.filter((u) => isLiving(u) && !u.shadeOf)) {
        if (rowOf(ally.slot) === 'front') {
          ctx.actions.grantShield(owner, ally, scaleChainValue(ally.maxHp * shPct, ctx.chainDepth), {
            source: 'soul_aspect',
            resonanceId: owner.soulAspect.id,
            resonanceName: owner.soulAspect.name,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (amt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】颁布敕令，前排 ${ally.name} 得盾 ${amt}。`,
          });
          did = true;
        }
        if (rank === 3 || rowOf(ally.slot) !== 'front') {
          ctx.actions.grantQi(owner, ally, qiAmt, {
            source: 'soul_aspect',
            resonanceId: owner.soulAspect.id,
            resonanceName: owner.soulAspect.name,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
          });
          did = true;
        }
      }
      return did;
    },
  });

  // 10. 镇魔·玄法
  registerBusRule({
    id: 'aspect_rule_demon_seal',
    source: 'soul_aspect',
    name: '镇魔玄法',
    priority: 49,
    triggers: ['on_shield_break', 'on_ally_attacked'],
    run(owner, ctx) {
      if (owner.soulAspect?.archetype !== 'demon_seal') return false;
      const foe = ctx.trigger === 'on_shield_break' ? ctx.target : ctx.actor;
      if (!foe || !isLiving(foe)) return false;
      const rank = owner.soulAspect.rank;
      const dmg = scaleChainValue(owner.atk * rankPick(rank, 0.3, 0.44, 0.6), ctx.chainDepth);
      ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'soul_aspect',
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】镇魔金印反震 ${foe.name} ${dealt} 点。`,
      });
      foe.qi = Math.max(0, foe.qi - rankPick(rank, 12, 18, 24));
      if (rank >= 2 && isLiving(foe)) ctx.actions.applyStatus(owner, foe, 'slow', 2);
      if (rank === 3 && isLiving(foe)) ctx.actions.applyStatus(owner, foe, 'shred', 2);
      return true;
    },
  });

  // 11. 化影·鬼步
  registerBusRule({
    id: 'aspect_rule_shadow_step',
    source: 'soul_aspect',
    name: '化影鬼步',
    priority: 50,
    triggers: ['on_direct_hit'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid) return false;
      if (owner.soulAspect?.archetype !== 'shadow_step') return false;
      if (!ctx.target || !isLiving(ctx.target)) return false;
      const rank = owner.soulAspect.rank;
      const hasShade = ctx.allies.some((u) => isLiving(u) && Boolean(u.shadeOf));
      const basePct = rankPick(rank, 0.28, 0.4, 0.54);
      const bonus = hasShade ? (rank >= 2 ? 1.5 : 1.4) : 1;
      const dmg = scaleChainValue(owner.atk * basePct * bonus, ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
        source: 'soul_aspect',
        resonanceId: owner.soulAspect.id,
        resonanceName: owner.soulAspect.name,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【法相·${owner.soulAspect!.name.replace(/法相$/, '')}】鬼步残影补斩 ${ctx.target!.name} ${dealt} 点。`,
      });
      if (rank >= 2 && hasShade) {
        ctx.actions.grantQi(owner, owner, 10, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
        });
      }
      if (rank === 3 && !hasShade) {
        ctx.actions.spawnExtraShade?.(owner);
      }
      if (res.brokeShield) {
        ctx.dispatchNested('on_shield_break', { actor: owner, target: ctx.target, chainFrom: owner.soulAspect.name });
      }
      return true;
    },
  });

  // 12. 古器·残魂（8 大吸收的 T4 形态石，全部真实现实战斗规则！）
  registerBusRule({
    id: 'aspect_rule_ancient_relic',
    source: 'soul_aspect',
    name: '古器残魂',
    priority: 51,
    triggers: ['on_direct_hit', 'on_shield_break', 'on_unit_kill', 'on_overheal'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid) return false;
      if (owner.soulAspect?.archetype !== 'ancient_relic') return false;
      const morphId = owner.soulAspect.morphId;
      if (!morphId) return false;
      const rank = owner.soulAspect.rank;

      if (morphId === 'morph_bleed_edge' && ctx.trigger === 'on_direct_hit' && ctx.target && isLiving(ctx.target)) {
        const bleeding = ctx.target.statuses.some((s) => s.statusId === 'bleed' && s.remaining > 0);
        if (!bleeding) return false;
        const dmg = scaleChainValue(owner.atk * rankPick(rank, 0.18, 0.3, 0.44), ctx.chainDepth);
        ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【法相·血刃】撕裂流血伤口，追伤 ${ctx.target!.name} ${dealt} 点。`,
        });
        if (rank === 3) ctx.actions.grantQi(owner, owner, 10, { source: 'soul_aspect', chainGroupId: ctx.chainGroupId, chainDepth: ctx.chainDepth });
        return true;
      }

      if (morphId === 'morph_frost_touch' && ctx.trigger === 'on_direct_hit' && ctx.target && isLiving(ctx.target)) {
        const slowed = ctx.target.statuses.some((s) => s.statusId === 'slow' && s.remaining > 0);
        if (!slowed) return false;
        const dmg = scaleChainValue(owner.atk * rankPick(rank, 0.2, 0.32, 0.46), ctx.chainDepth);
        ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【法相·寒霜触】凝冰爆裂，追伤 ${ctx.target!.name} ${dealt} 点。`,
        });
        if (rank === 3) ctx.target.qi = Math.max(0, ctx.target.qi - 12);
        return true;
      }

      if (morphId === 'morph_life_drain' && ctx.trigger === 'on_direct_hit' && (ctx.amount ?? 0) > 0) {
        const ratio = rankPick(rank, 0.18, 0.28, 0.38);
        const healAmt = scaleChainValue((ctx.amount ?? 0) * ratio, ctx.chainDepth);
        const res = ctx.actions.healUnit(owner, owner, healAmt, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (applied) => `【法相·汲命】吸取生机回复 ${applied} 点。`,
        });
        if (rank === 3 && res.overflow > 0) {
          ctx.actions.grantShield(owner, owner, Math.max(1, Math.floor(res.overflow * 0.5)), {
            source: 'soul_aspect',
            resonanceId: owner.soulAspect.id,
            resonanceName: owner.soulAspect.name,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (amt) => `【法相·汲命】溢生凝盾 +${amt}。`,
          });
        }
        return true;
      }

      if (morphId === 'morph_shield_break' && ctx.trigger === 'on_shield_break' && ctx.target && isLiving(ctx.target)) {
        const dmg = scaleChainValue(owner.atk * rankPick(rank, 0.28, 0.42, 0.58), ctx.chainDepth);
        ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【法相·破盾】碎盾冲击 ${ctx.target!.name} ${dealt} 点。`,
        });
        if (rank >= 2) {
          ctx.actions.grantQi(owner, owner, rank === 3 ? 18 : 12, { source: 'soul_aspect', chainGroupId: ctx.chainGroupId, chainDepth: ctx.chainDepth });
        }
        return true;
      }

      if (morphId === 'morph_chain' && ctx.trigger === 'on_unit_kill') {
        const targets = ctx.foes.filter((u) => isLiving(u)).slice(0, rank === 3 ? 2 : 1);
        if (!targets.length) return false;
        const pct = rankPick(rank, 0.5, 0.7, 0.65);
        for (const foe of targets) {
          ctx.actions.dealRuleDamage(owner, foe, scaleChainValue(owner.atk * pct, ctx.chainDepth), {
            source: 'soul_aspect',
            resonanceId: owner.soulAspect.id,
            resonanceName: owner.soulAspect.name,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (dealt) => `【法相·连锁】击杀追斩 ${foe.name} ${dealt} 点！`,
          });
        }
        if (rank >= 2) {
          ctx.actions.grantQi(owner, owner, rank === 3 ? 20 : 15, { source: 'soul_aspect', chainGroupId: ctx.chainGroupId, chainDepth: ctx.chainDepth });
        }
        return true;
      }

      if (morphId === 'morph_guard_up' && ctx.trigger === 'on_direct_hit' && ctx.isSkill) {
        const targets =
          rank >= 2
            ? ctx.allies.filter((u) => isLiving(u) && !u.shadeOf && rowOf(u.slot) === rowOf(owner.slot))
            : [owner];
        const pct = rankPick(rank, 0.14, 0.18, 0.24);
        for (const ally of targets) {
          ctx.actions.grantShield(owner, ally, scaleChainValue(ally.maxHp * pct, ctx.chainDepth), {
            source: 'soul_aspect',
            resonanceId: owner.soulAspect.id,
            resonanceName: owner.soulAspect.name,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (amt) => `【法相·坚壁】铁壁加盾 ${ally.name} +${amt}。`,
          });
        }
        if (rank === 3) ctx.actions.grantQi(owner, owner, 10, { source: 'soul_aspect', chainGroupId: ctx.chainGroupId, chainDepth: ctx.chainDepth });
        return true;
      }

      if (morphId === 'morph_echo_strike' && ctx.trigger === 'on_direct_hit' && ctx.isSkill && ctx.target && isLiving(ctx.target)) {
        const dmg = scaleChainValue(owner.atk * rankPick(rank, 0.38, 0.54, 0.72), ctx.chainDepth);
        ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
          source: 'soul_aspect',
          resonanceId: owner.soulAspect.id,
          resonanceName: owner.soulAspect.name,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【法相·回音击】二次回响追击 ${ctx.target!.name} ${dealt} 点！`,
        });
        if (rank === 3) ctx.actions.grantQi(owner, owner, 12, { source: 'soul_aspect', chainGroupId: ctx.chainGroupId, chainDepth: ctx.chainDepth });
        return true;
      }

      if (morphId === 'morph_cleanse_heal' && ctx.trigger === 'on_overheal') {
        const targets = ctx.allies
          .filter((u) => isLiving(u) && !u.shadeOf)
          .sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))
          .slice(0, rank === 3 ? 2 : 1);
        const pct = rankPick(rank, 0.1, 0.16, 0.2);
        for (const ally of targets) {
          ctx.actions.grantShield(owner, ally, scaleChainValue(ally.maxHp * pct, ctx.chainDepth), {
            source: 'soul_aspect',
            resonanceId: owner.soulAspect.id,
            resonanceName: owner.soulAspect.name,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (amt) => `【法相·净化之愈】清流凝盾 ${ally.name} +${amt}。`,
          });
          if (rank >= 2) {
            ctx.actions.grantQi(owner, ally, rank === 3 ? 14 : 10, { source: 'soul_aspect', chainGroupId: ctx.chainGroupId, chainDepth: ctx.chainDepth });
          }
        }
        return true;
      }

      return false;
    },
  });
}

// 模块加载时自动注册全部法相战技规则
registerSoulAspectBusRules();
