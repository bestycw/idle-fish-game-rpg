import type { PlayerState, UnitRuntime } from '../shared/types.js';
import type { Art } from './shadows.js';
import {
  SOUL_ASPECT_REGISTRY,
  getSoulAspectDef,
  normalizeSoulAspects,
  type SoulAspectArchetype,
} from '../character/soulAspects.js';
import { SET_DEFS, countEquippedSets } from '../equipment/sets.js';
import { T3_DEFS, getT3Def } from '../equipment/catalog/t3.js';
import { equippedItems } from '../equipment/bonuses.js';
import { registerBusRule, scaleChainValue, type RuleBusContext } from '../combat/ruleBus.js';
import { isLiving } from '../combat/lifecycle.js';
import { colOf, isAdjacent } from '../formation/grid.js';
import { addBattleCreateHook } from '../plugins/lifecycleHooks.js';

// ─── 1. 六大通用大白话机制积木标签（全系统统一语言） ────────────────────────────────────

export type MechanismTagId = 'burst' | 'dot' | 'heal_dmg' | 'shield' | 'shadow' | 'qi_chain';

export type BlockRole = 'engine' | 'converter' | 'payoff';

export interface MechanismTagDef {
  id: MechanismTagId;
  name: string;
  short: string;
  blurb: string;
  accent: string;
}

export const MECHANISM_TAGS: readonly MechanismTagDef[] = [
  {
    id: 'burst',
    name: '暴击爆发',
    short: '爆发',
    blurb: '暴击、暴伤、破甲、猎印与收势点杀',
    accent: 'amber',
  },
  {
    id: 'dot',
    name: '流血异常',
    short: '流血/毒火',
    blurb: '流血、剧毒、灼烧叠层与血潮/余烬引爆',
    accent: 'rose',
  },
  {
    id: 'heal_dmg',
    name: '疗转伤',
    short: '溢疗/续命',
    blurb: '高频治疗、溢疗转真伤/护盾、毒医与返魂',
    accent: 'emerald',
  },
  {
    id: 'shield',
    name: '护盾反震',
    short: '盾反',
    blurb: '叠盾、格挡、截盾、转护与盾碎反震',
    accent: 'cyan',
  },
  {
    id: 'shadow',
    name: '分身阵位',
    short: '影/阵',
    blurb: '借影铺场、殉影反杀、折阵改邻格与同列追击',
    accent: 'violet',
  },
  {
    id: 'qi_chain',
    name: '破盾雷链',
    short: '雷/回气',
    blurb: '破盾抽气、邻格跳雷与全队大招连发',
    accent: 'yellow',
  },
];

export const MECHANISM_TAG_MAP = new Map<MechanismTagId, MechanismTagDef>(
  MECHANISM_TAGS.map((m) => [m.id, m]),
);

// ─── 2. 六大「逆天法则改写器」（最多任选 2 条自由混搭，零成本随换，不锁死流派） ──────────

export type LawConverterId =
  | 'blood_frenzy'
  | 'heal_reversal'
  | 'mirror_aegis'
  | 'shadow_breaker'
  | 'dot_battery'
  | 'formation_volley';

export const MAX_ACTIVE_LAWS = 2;

export interface LawConverterDef {
  id: LawConverterId;
  name: string;
  subtitle: string;
  /** 用一句「把 A 改写成 B」说清规则改写 */
  rewriteRule: string;
  /** 具体战斗效果 */
  detail: string;
  mechanisms: readonly [MechanismTagId, MechanismTagId];
  /** 建议搭配方向（启发用，绝不强制） */
  synergyHint: string;
}

export const LAW_CONVERTERS: readonly LawConverterDef[] = [
  {
    id: 'blood_frenzy',
    name: '以血代锋',
    subtitle: '暴击叠血 · 自动血爆',
    rewriteRule: '暴击 → 必挂流血；命中 ≥2 层流血 → 自动引爆十字溅射',
    detail: '全队暴击必叠 1 层流血；命中 ≥2 层流血敌自动消耗 2 层，对目标与相邻格造成 55% 攻伤害并回 10 气。',
    mechanisms: ['burst', 'dot'],
    synergyHint: '高暴击、多段群攻、破军套或血潮/溅血武器收益极高',
  },
  {
    id: 'heal_reversal',
    name: '生杀逆转',
    subtitle: '溢疗核爆 · 奶即是毒',
    rewriteRule: '溢疗 → 100% 穿盾灵伤 + 叠剧毒',
    detail: '己方产生溢疗时，将 100% 溢疗值（上限 140% 攻）化作穿盾灵伤轰击最高血敌，并顺带挂 1 层剧毒。',
    mechanisms: ['heal_dmg', 'dot'],
    synergyHint: '华佗、济世套、治疗法相或回春/连泽赋予可直接变身主C',
  },
  {
    id: 'mirror_aegis',
    name: '镜盾反噬',
    subtitle: '破壁震波 · 残血续盾',
    rewriteRule: '己方护盾碎裂 → 全屏反震真伤 + 队友续盾',
    detail: '开战全队获 12% 生命护盾；任意己方护盾碎裂时，向敌全体反震 42% 攻穿盾震波，并为最残血队友套 10% 生命盾。',
    mechanisms: ['shield', 'heal_dmg'],
    synergyHint: '铁壁套、豪侠法相、回春(溢疗转盾)或转护器纹可形成永动反伤',
  },
  {
    id: 'shadow_breaker',
    name: '影即是盾',
    subtitle: '分身殉爆 · 跨界引雷',
    rewriteRule: '分身消散/被杀 → 视同击破敌盾 + 补斩影刃',
    detail: '己方分身消散时，立即触发一次全队「破盾」事件（联动跳雷/引泉/雷影），并向残血敌穿盾补斩 45% 攻影刃。',
    mechanisms: ['shadow', 'qi_chain'],
    synergyHint: '把借影/殉影分身流直接焊到破盾/引雷/回气体系上',
  },
  {
    id: 'dot_battery',
    name: '血债气偿',
    subtitle: '异常充能 · 大招永动',
    rewriteRule: '施加流血/剧毒/灼烧 → 缺气队友狂回气力',
    detail: '每次成功对敌施加流血、剧毒或灼烧时，为我方气力最低的 2 名存活队友各回 8 气，大招连发不断档。',
    mechanisms: ['dot', 'qi_chain'],
    synergyHint: '任意流血/毒医/焚天灼烧手段都能变身全队永动充能引擎',
  },
  {
    id: 'formation_volley',
    name: '折阵同频',
    subtitle: '阵眼连射 · 追击翻倍',
    rewriteRule: '触发追击/护佑/暴击 → 同列队友追加穿甲灵箭',
    detail: '己方触发追击或单回合首次暴击时，同列另一名存活队友立即向敌血量最低目标补射 45% 攻穿盾灵箭。',
    mechanisms: ['shadow', 'burst'],
    synergyHint: '配合九宫同列站位、折阵石与追击/护邻赋予，打造炮台阵法',
  },
];

export const LAW_CONVERTER_MAP = new Map<LawConverterId, LawConverterDef>(
  LAW_CONVERTERS.map((l) => [l.id, l]),
);

const PAIR_COMBOS: Record<string, { title: string; blurb: string }> = {
  'blood_frenzy+dot_battery': {
    title: '极速血爆永动流',
    blurb: '暴击挂流血 → 狂给全队回气 → 大招连发再暴击 → 2层自动十字血爆！',
  },
  'blood_frenzy+heal_reversal': {
    title: '血毒双蚀收割流',
    blurb: '前排暴击炸流血，后排溢疗轰真伤+叠剧毒，双异常并行撕穿高防怪。',
  },
  'blood_frenzy+mirror_aegis': {
    title: '铁血反伤突击流',
    blurb: '开战厚盾顶住首轮并反震全屏，同时高频暴击引爆十字流血收场。',
  },
  'blood_frenzy+shadow_breaker': {
    title: '影刃破壁血爆流',
    blurb: '分身消散补影刃并触发破盾链，本体高暴击十字血爆，残血零逃生。',
  },
  'blood_frenzy+formation_volley': {
    title: '同列连射血箭流',
    blurb: '暴击既叠流血又拉动同列队友补射灵箭，箭箭叠加把敌阵射成筛子。',
  },
  'dot_battery+heal_reversal': {
    title: '毒奶无限大招流',
    blurb: '溢疗转真伤并叠剧毒 → 叠毒立刻全队回气 → 奶妈每回合连发治疗再炸溢疗！',
  },
  'heal_reversal+mirror_aegis': {
    title: '毒盾奶不死炮台',
    blurb: '盾碎反震全屏并给残血套盾，奶妈满血溢疗化作穿盾核爆，攻防一体。',
  },
  'heal_reversal+shadow_breaker': {
    title: '借影毒疗双核流',
    blurb: '分身替死引爆破盾链，后排满血溢疗精准轰击高血首领，软硬通吃。',
  },
  'formation_volley+heal_reversal': {
    title: '阵眼圣泉齐射流',
    blurb: '前排暴击拉动后排追射，治疗溢疗同时轰击敌主坦，上下夹击。',
  },
  'dot_battery+mirror_aegis': {
    title: '盾反异常蓄能流',
    blurb: '开战厚盾抗压反震，靠流血/毒火疯狂给全队回气抢出先手大招潮。',
  },
  'mirror_aegis+shadow_breaker': {
    title: '自爆影盾核弹流',
    blurb: '分身与护盾每次碎裂都触发全屏反震+影刃破盾连携，越打越炸！',
  },
  'formation_volley+mirror_aegis': {
    title: '铁壁同列炮台阵',
    blurb: '前排开战厚盾反震护阵，后排同列疯狂追射穿盾箭，攻守严密。',
  },
  'dot_battery+shadow_breaker': {
    title: '影雷毒链永动流',
    blurb: '分身消散引爆破盾跳雷，异常叠层再把全队气力灌满，全自动连环炸场。',
  },
  'formation_volley+shadow_breaker': {
    title: '万影同列追斩流',
    blurb: '分身消散补影刃 + 同列队友同步齐射，把单点斩杀叠到极致。',
  },
  'dot_battery+formation_volley': {
    title: '异常齐射快攻流',
    blurb: '异常叠层灌满气力，大招暴击立刻拉动同列追射，节奏快到飞起。',
  },
};

export function normalizeActiveLaws(raw: unknown): LawConverterId[] {
  if (!Array.isArray(raw)) return [];
  const valid: LawConverterId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && LAW_CONVERTER_MAP.has(item as LawConverterId) && !valid.includes(item as LawConverterId)) {
      valid.push(item as LawConverterId);
      if (valid.length >= MAX_ACTIVE_LAWS) break;
    }
  }
  return valid;
}

export function normalizeWishlistMechanisms(raw: unknown): MechanismTagId[] {
  if (!Array.isArray(raw)) return [];
  const valid: MechanismTagId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && MECHANISM_TAG_MAP.has(item as MechanismTagId) && !valid.includes(item as MechanismTagId)) {
      valid.push(item as MechanismTagId);
      if (valid.length >= 2) break;
    }
  }
  return valid;
}

export function toggleActiveLaw(
  player: PlayerState,
  lawId: LawConverterId,
): { ok: boolean; state: PlayerState; message: string } {
  const def = LAW_CONVERTER_MAP.get(lawId);
  if (!def) return { ok: false, state: player, message: '未知法则。' };
  const cur = normalizeActiveLaws(player.activeLaws);
  if (cur.includes(lawId)) {
    const next = cur.filter((id) => id !== lawId);
    return {
      ok: true,
      state: { ...player, activeLaws: next },
      message: `已卸下逆天法则【${def.name}】。`,
    };
  }
  const next = cur.length >= MAX_ACTIVE_LAWS ? [cur[cur.length - 1]!, lawId] : [...cur, lawId];
  return {
    ok: true,
    state: { ...player, activeLaws: next },
    message: `已装载法则【${def.name}】（${next.length}/${MAX_ACTIVE_LAWS}）：${def.rewriteRule}`,
  };
}

export function toggleWishlistMechanism(
  player: PlayerState,
  tagId: MechanismTagId,
): { ok: true; state: PlayerState; message: string } {
  const def = MECHANISM_TAG_MAP.get(tagId)!;
  const cur = normalizeWishlistMechanisms(player.wishlistMechanisms);
  if (cur.includes(tagId)) {
    const next = cur.filter((id) => id !== tagId);
    return {
      ok: true,
      state: { ...player, wishlistMechanisms: next },
      message: `已取消追踪【${def.name}】。`,
    };
  }
  const next = cur.length >= 2 ? [cur[1]!, tagId] : [...cur, tagId];
  return {
    ok: true,
    state: { ...player, wishlistMechanisms: next },
    message: `已将【${def.name}】设为心愿方向，秘境与坊市将为你高亮相关积木。`,
  };
}

export function describeLawCombo(laws: readonly LawConverterId[]): { title: string; blurb: string } | null {
  if (laws.length < 2) return null;
  const key = [...laws].slice(0, 2).sort().join('+');
  return PAIR_COMBOS[key] ?? null;
}

// ─── 3. 全系统积木统一标签映射（套装 / 器纹 / 法相 / 万物赋予 / 秘境） ──────────────────

const SET_MECHANISMS: Record<string, { tags: MechanismTagId[]; role: BlockRole }> = {
  set_pojun: { tags: ['burst', 'dot'], role: 'engine' },
  set_tiebi: { tags: ['shield', 'qi_chain'], role: 'engine' },
  set_jishi: { tags: ['heal_dmg'], role: 'engine' },
  set_suoxin: { tags: ['qi_chain', 'shield'], role: 'converter' },
};

const T3_MECHANISMS: Record<string, { tags: MechanismTagId[]; role: BlockRole }> = {
  fx_crit_bleed: { tags: ['burst', 'dot'], role: 'converter' },
  fx_bleed_burst: { tags: ['dot', 'burst'], role: 'payoff' },
  fx_bleed_spread: { tags: ['dot'], role: 'converter' },
  fx_skill_mark: { tags: ['burst'], role: 'engine' },
  fx_skill_shred: { tags: ['burst'], role: 'engine' },
  fx_splash: { tags: ['burst'], role: 'payoff' },
  fx_follow_up: { tags: ['burst', 'shadow'], role: 'payoff' },
  fx_soul_rip: { tags: ['burst', 'qi_chain'], role: 'converter' },
  fx_purge_hit: { tags: ['qi_chain'], role: 'engine' },
  fx_shield_qi: { tags: ['qi_chain', 'shield'], role: 'converter' },
  fx_break_relay: { tags: ['qi_chain', 'shadow'], role: 'converter' },
  fx_skill_heal_block: { tags: ['dot'], role: 'engine' },
  fx_slow_hit: { tags: ['qi_chain'], role: 'engine' },
  fx_start_shield: { tags: ['shield'], role: 'engine' },
  fx_hit_shield: { tags: ['shield'], role: 'engine' },
  fx_shield_intercept: { tags: ['shield'], role: 'converter' },
  fx_shield_link: { tags: ['shield', 'shadow'], role: 'converter' },
  fx_block_qi: { tags: ['shield', 'qi_chain'], role: 'converter' },
  fx_front_guard: { tags: ['shield', 'shadow'], role: 'engine' },
  fx_ally_cover: { tags: ['shield', 'shadow'], role: 'engine' },
  fx_death_save: { tags: ['heal_dmg', 'shield'], role: 'payoff' },
  fx_dodge_heal: { tags: ['heal_dmg'], role: 'engine' },
  fx_cc_end_heal: { tags: ['heal_dmg'], role: 'engine' },
  fx_heal_cleanse: { tags: ['heal_dmg'], role: 'engine' },
  fx_cleanse_qi: { tags: ['heal_dmg', 'qi_chain'], role: 'converter' },
  fx_self_cleanse: { tags: ['heal_dmg', 'shield'], role: 'engine' },
  fx_qi_share: { tags: ['qi_chain', 'shadow'], role: 'converter' },
  fx_buff_extend: { tags: ['heal_dmg', 'burst'], role: 'converter' },
  fx_debuff_reflect: { tags: ['dot', 'shield'], role: 'converter' },
};

const ASPECT_ARCHETYPE_MECHANISMS: Record<SoulAspectArchetype, { tags: MechanismTagId[]; role: BlockRole }> = {
  sword_immortal: { tags: ['burst', 'shadow'], role: 'payoff' },
  war_breaker: { tags: ['burst', 'qi_chain'], role: 'payoff' },
  shadow_step: { tags: ['shadow', 'burst'], role: 'engine' },
  twin_heart: { tags: ['shadow', 'qi_chain'], role: 'converter' },
  heaven_mend: { tags: ['heal_dmg'], role: 'engine' },
  soul_hex: { tags: ['dot', 'heal_dmg'], role: 'payoff' },
  starfire_blaze: { tags: ['dot', 'burst'], role: 'payoff' },
  oath_guardian: { tags: ['shield', 'shadow'], role: 'payoff' },
  gambit_tactician: { tags: ['qi_chain'], role: 'converter' },
  imperial_edict: { tags: ['qi_chain', 'burst'], role: 'payoff' },
  demon_seal: { tags: ['shield', 'dot'], role: 'engine' },
  ancient_relic: { tags: ['shield', 'burst'], role: 'converter' },
};

export interface ArtMechanismEntry {
  key: Art['key'];
  name: string;
  slot: 'person' | 'weapon' | 'chest';
  blurb: string;
  tags: readonly MechanismTagId[];
  role: BlockRole;
}

export const ART_MECHANISM_CATALOG: readonly ArtMechanismEntry[] = [
  { key: 'borrow', name: '借影', slot: 'person', blurb: '开战召分身占位跟攻，替死一次', tags: ['shadow'], role: 'engine' },
  { key: 'lastShot', name: '殉影', slot: 'person', blurb: '分身被击杀时本体 60% 攻反击凶手', tags: ['shadow', 'burst'], role: 'payoff' },
  { key: 'reflect', name: '倒影', slot: 'weapon', blurb: '分身阵亡时给本体反哺护盾或反斩', tags: ['shadow', 'shield'], role: 'converter' },
  { key: 'pursuit', name: '追击', slot: 'weapon', blurb: '邻格队友出手时同步合击追斩', tags: ['shadow', 'burst'], role: 'payoff' },
  { key: 'guard', name: '替身', slot: 'chest', blurb: '受致命/重击时由分身代受伤害', tags: ['shadow', 'shield'], role: 'converter' },
  { key: 'protect', name: '护邻', slot: 'chest', blurb: '给邻格队友立盾护佑（受折阵影响）', tags: ['shield', 'shadow'], role: 'engine' },
  { key: 'raise', name: '唤影', slot: 'chest', blurb: '战斗中重新召出新分身补位', tags: ['shadow'], role: 'engine' },
  { key: 'regen', name: '再生', slot: 'person', blurb: '半血自救回血并续命', tags: ['heal_dmg'], role: 'engine' },
  { key: 'torrent', name: '逆流', slot: 'person', blurb: '主动溢疗 100% 转化为灵伤（上限150%攻）', tags: ['heal_dmg', 'burst'], role: 'converter' },
  { key: 'spring', name: '回春', slot: 'person', blurb: '主动溢疗 60% 转化为自身护盾', tags: ['heal_dmg', 'shield'], role: 'converter' },
  { key: 'poison', name: '毒医', slot: 'person', blurb: '施疗后向敌最高血目标叠加剧毒', tags: ['heal_dmg', 'dot'], role: 'converter' },
  { key: 'flow', name: '连泽', slot: 'weapon', blurb: '同排分摊治疗，大幅抬高溢疗频次', tags: ['heal_dmg', 'shadow'], role: 'engine' },
  { key: 'returnSoul', name: '返魂', slot: 'chest', blurb: '倒下后队友施疗立刻以 35% 血复起', tags: ['heal_dmg'], role: 'payoff' },
  { key: 'spark', name: '引雷', slot: 'person', blurb: '直击扣血触发邻格跳雷连锁伤害', tags: ['qi_chain', 'burst'], role: 'payoff' },
  { key: 'circuit', name: '回路', slot: 'person', blurb: '跳雷每跳回 10 气，高速循环大招', tags: ['qi_chain'], role: 'converter' },
  { key: 'chain', name: '连锁', slot: 'weapon', blurb: '攻击传导至相邻格目标', tags: ['qi_chain'], role: 'payoff' },
  { key: 'conduct', name: '引线', slot: 'weapon', blurb: '破盾/技能命中引导连锁天雷', tags: ['qi_chain'], role: 'engine' },
];

const ART_MECHANISM_MAP = new Map<string, ArtMechanismEntry>(
  ART_MECHANISM_CATALOG.map((a) => [a.key, a]),
);

const REALM_MECHANISMS: Record<string, readonly MechanismTagId[]> = {
  realm_shield_corridor: ['shadow', 'shield', 'burst'],
  realm_oil_cavern: ['heal_dmg', 'dot'],
  realm_raven_cliff: ['qi_chain', 'burst'],
  realm_blood_tomb: ['burst', 'dot'],
  realm_mirror_realm: ['shadow', 'shield'],
  realm_void_abyss: ['shield', 'dot', 'shadow', 'qi_chain'],
};

export function getRealmMechanisms(realmId: string): readonly MechanismTagId[] {
  return REALM_MECHANISMS[realmId] ?? [];
}

export function getArtMechanisms(artKey: string): readonly MechanismTagId[] {
  return ART_MECHANISM_MAP.get(artKey)?.tags ?? [];
}

export function isAspectAlignedWithMechanisms(
  aspectId: string | undefined,
  targets: readonly MechanismTagId[],
): boolean {
  if (!aspectId || !targets.length) return false;
  const def = getSoulAspectDef(aspectId);
  if (!def) return false;
  const tags = ASPECT_ARCHETYPE_MECHANISMS[def.archetype]?.tags ?? [];
  return targets.some((t) => tags.includes(t));
}

export interface BuildingBlockItem {
  id: string;
  kind: 'law' | 'set' | 't3' | 'art' | 'aspect';
  name: string;
  sub: string;
  blurb: string;
  role: BlockRole;
  tags: readonly MechanismTagId[];
  sourceNote?: string;
}

export function listBuildingBlocks(mechanism?: MechanismTagId): BuildingBlockItem[] {
  const out: BuildingBlockItem[] = [];

  for (const law of LAW_CONVERTERS) {
    out.push({
      id: `law:${law.id}`,
      kind: 'law',
      name: law.name,
      sub: law.subtitle,
      blurb: law.rewriteRule,
      role: 'converter',
      tags: law.mechanisms,
      sourceNote: '构筑台随换',
    });
  }

  for (const s of SET_DEFS) {
    const meta = SET_MECHANISMS[s.id];
    if (!meta) continue;
    out.push({
      id: `set:${s.id}`,
      kind: 'set',
      name: `${s.name}套装`,
      sub: '装备 2/4 件套',
      blurb: s.bonuses.map((b) => b.label).join('；'),
      role: meta.role,
      tags: meta.tags,
      sourceNote: '山海秘境 / 工坊锻造',
    });
  }

  for (const t3 of T3_DEFS) {
    if (t3.scope !== 'combat') continue;
    const meta = T3_MECHANISMS[t3.id];
    if (!meta) continue;
    out.push({
      id: `t3:${t3.id}`,
      kind: 't3',
      name: `器纹·${t3.name}`,
      sub: t3.group === 'weapon' ? '武器器纹' : t3.group === 'armor' ? '防具器纹' : '饰品器纹',
      blurb: t3.description,
      role: meta.role,
      tags: meta.tags,
      sourceNote: t3.sourceOnly ? '秘境炼魔 / 精英高阶掉落' : '山海秘境 / 工坊洗炼',
    });
  }

  for (const art of ART_MECHANISM_CATALOG) {
    out.push({
      id: `art:${art.key}`,
      kind: 'art',
      name: `赋予·${art.name}`,
      sub: art.slot === 'person' ? '人物赋予' : art.slot === 'weapon' ? '武器赋予' : '胸甲赋予',
      blurb: art.blurb,
      role: art.role,
      tags: art.tags,
      sourceNote: '秘境悟道 / 实战启迪',
    });
  }

  // 名宿法相按 12 大派系汇总展示 + 代表名宿，避免 72 条把百科撑爆
  const byArch = new Map<SoulAspectArchetype, typeof SOUL_ASPECT_REGISTRY[number][]>();
  for (const def of SOUL_ASPECT_REGISTRY) {
    const list = byArch.get(def.archetype) ?? [];
    list.push(def);
    byArch.set(def.archetype, list);
  }
  for (const [arch, list] of byArch.entries()) {
    const meta = ASPECT_ARCHETYPE_MECHANISMS[arch];
    const sample = list[0];
    if (!meta || !sample) continue;
    const names = list
      .slice(0, 4)
      .map((x) => (x.name.startsWith('古器·') ? x.name.replace(/^古器·/, '') : x.name.split('·')[0]))
      .join(' / ');
    const suffix = list.length > 4 ? ' 等' : '';
    const isArtifactGroup = list.every((x) => Boolean(x.morphId));
    out.push({
      id: `aspect:${arch}`,
      kind: 'aspect',
      name: `法相·${sample.archetypeLabel}`,
      sub: isArtifactGroup
        ? `共 ${list.length} 道古器残魂（${names}${suffix}）`
        : `共 ${list.length} 位名宿（${names}${suffix}）`,
      blurb: sample.rankCopy[0],
      role: meta.role,
      tags: meta.tags,
      sourceNote: '寻访唤醒 / 坊市残魂',
    });
  }

  if (!mechanism) return out;
  return out.filter((item) => item.tags.includes(mechanism));
}

// ─── 4. 实时因果构筑诊断（纯解析、不强迫、不扣分） ─────────────────────────────────────

export interface LiveCausalChain {
  id: string;
  title: string;
  steps: string[];
  tag: MechanismTagId;
}

export interface PlayerBuildAnalysis {
  activeLaws: LawConverterDef[];
  lawCombo: { title: string; blurb: string } | null;
  wishlist: MechanismTagId[];
  mechanismScores: Record<MechanismTagId, number>;
  topMechanisms: MechanismTagId[];
  chains: LiveCausalChain[];
  hints: string[];
}

function collectArtKeys(player: PlayerState): string[] {
  const keys: string[] = [];
  if (Array.isArray(player.twin?.arts)) {
    for (const a of player.twin.arts) {
      if (a?.key) keys.push(a.key);
    }
  }
  if (player.twin?.binding) {
    if (player.twin.binding.kind === 'person') keys.push('borrow');
    else if (player.twin.binding.kind === 'chest') keys.push('protect');
  }
  return keys;
}

export function analyzePlayerBuild(player: PlayerState): PlayerBuildAnalysis {
  const scores: Record<MechanismTagId, number> = {
    burst: 0,
    dot: 0,
    heal_dmg: 0,
    shield: 0,
    shadow: 0,
    qi_chain: 0,
  };
  const bump = (tags: readonly MechanismTagId[], weight = 1) => {
    for (const t of tags) scores[t] += weight;
  };

  const activeLawIds = normalizeActiveLaws(player.activeLaws);
  const activeLaws = activeLawIds
    .map((id) => LAW_CONVERTER_MAP.get(id))
    .filter((x): x is LawConverterDef => Boolean(x));
  for (const law of activeLaws) bump(law.mechanisms, 2);

  const deployedIds = Object.keys(player.formation ?? {}).filter(
    (id) => player.formation[id] != null && player.roster?.[id]?.owned,
  );

  const wornSetIds = new Set<string>();
  const wornT3Ids = new Set<string>();
  for (const tid of deployedIds) {
    const items = equippedItems(player, tid);
    const counts = countEquippedSets(items.map((it) => it.setId));
    for (const [sid, cnt] of counts.entries()) {
      if (cnt >= 2) {
        wornSetIds.add(sid);
        const meta = SET_MECHANISMS[sid];
        if (meta) bump(meta.tags, cnt >= 4 ? 2 : 1);
      }
    }
    for (const it of items) {
      if (!it.effectAffixId) continue;
      wornT3Ids.add(it.effectAffixId);
      const meta = T3_MECHANISMS[it.effectAffixId];
      if (meta) bump(meta.tags, 1);
    }
  }

  const aspects = normalizeSoulAspects(player);
  const mountedArchetypes = new Set<SoulAspectArchetype>();
  for (const tid of deployedIds) {
    const aid = aspects.mounted[tid];
    if (!aid) continue;
    const def = getSoulAspectDef(aid);
    if (!def) continue;
    mountedArchetypes.add(def.archetype);
    const meta = ASPECT_ARCHETYPE_MECHANISMS[def.archetype];
    if (meta) bump(meta.tags, 1);
  }

  const artKeys = new Set(collectArtKeys(player));
  for (const k of artKeys) {
    const entry = ART_MECHANISM_MAP.get(k);
    if (entry) bump(entry.tags, 2);
  }
  if (player.twin?.foldStone === 'active') scores.shadow += 1;

  // 自动拼装玩家当前真实生效的「造因 → 转化 → 引爆」因果链
  const chains: LiveCausalChain[] = [];
  if (activeLawIds.includes('blood_frenzy') || wornT3Ids.has('fx_bleed_burst') || wornT3Ids.has('fx_crit_bleed')) {
    const steps = ['暴击 / 破军套叠流血'];
    if (activeLawIds.includes('blood_frenzy')) steps.push('以血代锋(2层自动十字血爆+回10气)');
    else if (wornT3Ids.has('fx_bleed_burst')) steps.push('器纹·血潮(耗2层流血炸十字65%)');
    if (activeLawIds.includes('dot_battery')) steps.push('血债气偿(叠血再回全队气力)');
    if (wornT3Ids.has('fx_bleed_spread')) steps.push('器纹·溅血(击杀传染相邻)');
    chains.push({ id: 'chain_bleed', title: '暴击流血引爆链', steps, tag: 'dot' });
  }

  if (
    activeLawIds.includes('heal_reversal') ||
    artKeys.has('torrent') ||
    artKeys.has('spring') ||
    artKeys.has('poison')
  ) {
    const steps = [wornSetIds.has('set_jishi') ? '济世套 + 治疗技能产溢疗' : '治疗技能产溢疗'];
    if (activeLawIds.includes('heal_reversal')) steps.push('生杀逆转(溢疗100%转穿盾灵伤+剧毒)');
    if (artKeys.has('torrent')) steps.push('赋予·逆流(溢疗再转150%灵伤)');
    if (artKeys.has('spring')) steps.push('赋予·回春(溢疗60%化护盾)');
    if (artKeys.has('poison')) steps.push('赋予·毒医(治疗叠剧毒)');
    if (activeLawIds.includes('dot_battery')) steps.push('血债气偿(施毒回气连发治疗)');
    chains.push({ id: 'chain_heal', title: '疗转伤 / 毒奶链', steps, tag: 'heal_dmg' });
  }

  if (
    activeLawIds.includes('mirror_aegis') ||
    wornSetIds.has('set_tiebi') ||
    wornT3Ids.has('fx_shield_link') ||
    mountedArchetypes.has('oath_guardian')
  ) {
    const steps = [activeLawIds.includes('mirror_aegis') ? '开战12%护盾 / 叠盾技能' : '铁壁套 / 护邻叠盾'];
    if (activeLawIds.includes('mirror_aegis')) steps.push('镜盾反噬(盾碎全屏反震42%+残血续盾)');
    if (wornT3Ids.has('fx_shield_link')) steps.push('器纹·转护(盾碎给邻格补盾)');
    if (mountedArchetypes.has('oath_guardian')) steps.push('豪侠法相(同排受击立盾反斩)');
    chains.push({ id: 'chain_shield', title: '护盾反震循环链', steps, tag: 'shield' });
  }

  if (activeLawIds.includes('shadow_breaker') || artKeys.has('borrow') || artKeys.has('lastShot')) {
    const steps = [artKeys.has('borrow') || artKeys.has('lastShot') ? '借影 / 殉影铺场造分身' : '化影法相 / 影系分身'];
    if (activeLawIds.includes('shadow_breaker')) steps.push('影即是盾(分身消散视同破盾+补45%影刃)');
    if (artKeys.has('lastShot')) steps.push('赋予·殉影(分身被杀60%反击)');
    if (artKeys.has('conduct') || artKeys.has('spark') || artKeys.has('circuit')) {
      steps.push('雷系赋予(承接破盾触发跳雷回气)');
    }
    chains.push({ id: 'chain_shadow', title: '分身跨界引爆链', steps, tag: 'shadow' });
  }

  if (activeLawIds.includes('formation_volley') || artKeys.has('pursuit') || player.twin?.foldStone === 'active') {
    const steps = [player.twin?.foldStone === 'active' ? '折阵石(邻格改同列前后排)' : '九宫格同列 / 邻格站位'];
    if (activeLawIds.includes('formation_volley')) steps.push('折阵同频(暴击/追击触发同列45%灵箭)');
    if (artKeys.has('pursuit')) steps.push('赋予·追击(队友出手同步合击)');
    chains.push({ id: 'chain_formation', title: '阵位同列齐射链', steps, tag: 'shadow' });
  }

  // 纯启发式补强提示（最多 2 条，不强制）
  const hints: string[] = [];
  if (activeLawIds.length < MAX_ACTIVE_LAWS) {
    hints.push(`你还有 ${MAX_ACTIVE_LAWS - activeLawIds.length} 个逆天法则槽空着，可再挑 1 条与现有规则混搭出跨界连携。`);
  }
  if (activeLawIds.includes('heal_reversal') && scores.heal_dmg <= 2) {
    hints.push('已装【生杀逆转】，队里补一名治疗伙伴（如华佗）或济世套即可瞬间点燃溢疗核爆。');
  }
  if (activeLawIds.includes('shadow_breaker') && !artKeys.has('borrow') && !artKeys.has('lastShot')) {
    hints.push('已装【影即是盾】，在下方万物赋予台给主力贴上【借影】或【殉影】就能稳定造分身引爆。');
  }
  if (activeLawIds.includes('blood_frenzy') && !wornSetIds.has('set_pojun') && hints.length < 2) {
    hints.push('已装【以血代锋】，穿戴破军套或高暴击武器能让每回合十字血爆频率翻倍。');
  }

  const topMechanisms = [...MECHANISM_TAGS]
    .map((m) => m.id)
    .filter((id) => scores[id] > 0)
    .sort((a, b) => scores[b] - scores[a])
    .slice(0, 3);

  return {
    activeLaws,
    lawCombo: describeLawCombo(activeLawIds),
    wishlist: normalizeWishlistMechanisms(player.wishlistMechanisms),
    mechanismScores: scores,
    topMechanisms,
    chains,
    hints: hints.slice(0, 2),
  };
}

// ─── 5. 实战物理法则注入（组队印记 + 开战钩子 + 7 条 CombatRuleBus 真规则） ────────────

const LAWS_STATE_KEY = 'activeLawsCsv';

export function stampBuildLawsOnParty(player: PlayerState, units: UnitRuntime[]): void {
  const laws = normalizeActiveLaws(player.activeLaws);
  if (!laws.length) return;
  const csv = laws.join(',');
  for (const u of units) {
    u.t3State = { ...(u.t3State ?? {}), [LAWS_STATE_KEY]: csv };
  }
}

function unitHasLaw(unit: UnitRuntime, lawId: LawConverterId): boolean {
  const csv = unit.t3State?.[LAWS_STATE_KEY];
  return typeof csv === 'string' && csv.split(',').includes(lawId);
}

function livingAllies(ctx: RuleBusContext): UnitRuntime[] {
  return ctx.allies.filter((u) => isLiving(u) && !u.shadeOf);
}

function livingFoes(ctx: RuleBusContext): UnitRuntime[] {
  return ctx.foes.filter((u) => isLiving(u));
}

let lawHooksInstalled = false;

export function ensureLawConverterCombatHooks(): void {
  if (lawHooksInstalled) return;
  lawHooksInstalled = true;

  // 开战注入护盾与战报播报
  addBattleCreateHook(
    'builtin_law_converters',
    (battle) => {
      const allies = battle.player.units.filter((u) => !u.shadeOf);
      const csv = allies[0]?.t3State?.[LAWS_STATE_KEY];
      if (typeof csv !== 'string' || !csv) return;
      const laws = csv
        .split(',')
        .map((id) => LAW_CONVERTER_MAP.get(id as LawConverterId))
        .filter((x): x is LawConverterDef => Boolean(x));
      if (!laws.length) return;

      if (laws.some((l) => l.id === 'mirror_aegis')) {
        for (const u of allies) {
          u.shield += Math.max(1, Math.floor(u.maxHp * 0.12));
        }
      }
      const combo = describeLawCombo(laws.map((l) => l.id));
      const names = laws.map((l) => l.name).join(' × ');
      battle.log.push(
        combo
          ? `【逆天法则·${names} → ${combo.title}】${combo.blurb}`
          : `【逆天法则·${names}】${laws[0]!.rewriteRule}`,
      );
    },
    28,
  );

  // ① 以血代锋 (A)：暴击必叠 1 层流血
  registerBusRule({
    id: 'law_blood_frenzy_crit',
    source: 'dao_resonance',
    name: '以血代锋·暴击流血',
    priority: 36,
    perUnitTurnLimit: 2,
    triggers: ['on_crit'],
    run(owner, ctx) {
      if (!unitHasLaw(owner, 'blood_frenzy') || owner !== ctx.actor || !ctx.target || !isLiving(ctx.target)) {
        return false;
      }
      ctx.actions.applyStatus(owner, ctx.target, 'bleed', 2, { layers: 1, value: 0.04 });
      return true;
    },
  });

  // ① 以血代锋 (B)：命中 >=2 层流血敌自动引爆 2 层十字溅射 + 回 10 气
  registerBusRule({
    id: 'law_blood_frenzy_burst',
    source: 'dao_resonance',
    name: '以血代锋·血爆',
    priority: 44,
    perUnitTurnLimit: 1,
    triggers: ['on_direct_hit', 'on_crit'],
    run(owner, ctx) {
      if (!unitHasLaw(owner, 'blood_frenzy') || owner !== ctx.actor || !ctx.target || !isLiving(ctx.target)) {
        return false;
      }
      const bleed = ctx.target.statuses.find((s) => s.statusId === 'bleed');
      if (!bleed || (bleed.layers ?? 1) < 2) return false;
      const nextLayers = (bleed.layers ?? 2) - 2;
      if (nextLayers <= 0) {
        ctx.target.statuses = ctx.target.statuses.filter((s) => s !== bleed);
      } else {
        bleed.layers = nextLayers;
      }
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.55), ctx.chainDepth);
      const targets = livingFoes(ctx).filter((f) => f === ctx.target || isAdjacent(ctx.target!.slot, f.slot));
      let any = false;
      for (const foe of targets) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          resonanceId: 'law_blood_frenzy',
          resonanceName: '以血代锋·十字血爆',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【以血代锋】引爆流血十字炸伤${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) any = true;
      }
      ctx.actions.grantQi(owner, owner, 10, {
        source: 'dao_resonance',
        resonanceId: 'law_blood_frenzy',
        resonanceName: '以血代锋·回气',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
      });
      return any;
    },
  });

  // ② 生杀逆转：溢疗 100% 化作穿盾灵伤轰击最高血敌并叠 1 层剧毒
  registerBusRule({
    id: 'law_heal_reversal',
    source: 'dao_resonance',
    name: '生杀逆转·毒奶核爆',
    priority: 45,
    perUnitTurnLimit: 1,
    triggers: ['on_overheal'],
    run(owner, ctx) {
      if (!unitHasLaw(owner, 'heal_reversal') || owner !== ctx.actor || !isLiving(owner)) return false;
      const overflow = ctx.overflow ?? 0;
      if (overflow <= 0) return false;
      const target = livingFoes(ctx).sort((a, b) => b.hp - a.hp || a.slot - b.slot)[0];
      if (!target) return false;
      const raw = Math.min(overflow, Math.floor(owner.atk * 1.4));
      const dmg = scaleChainValue(Math.max(1, raw), ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, target, dmg, {
        source: 'dao_resonance',
        bypassShield: true,
        resonanceId: 'law_heal_reversal',
        resonanceName: '生杀逆转·溢疗核爆',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【生杀逆转】${owner.name}溢疗化作穿盾灵伤轰击${target.name} ${dealt}并叠毒`,
      });
      if (isLiving(target)) {
        ctx.actions.applyStatus(owner, target, 'poison', 2, { layers: 1, value: 0.04, suppressDotBus: true });
      }
      return res.dealt > 0;
    },
  });

  // ③ 镜盾反噬：己方护盾碎裂时全屏反震 68% 攻穿盾震波 + 最残血队友续 14% 盾
  registerBusRule({
    id: 'law_mirror_aegis',
    source: 'dao_resonance',
    name: '镜盾反噬·破壁震波',
    priority: 46,
    perUnitTurnLimit: 1,
    triggers: ['on_ally_shield_break'],
    run(owner, ctx) {
      if (!unitHasLaw(owner, 'mirror_aegis') || owner !== ctx.actor || !isLiving(owner)) return false;
      const foes = livingFoes(ctx);
      if (!foes.length) return false;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.68), ctx.chainDepth);
      let any = false;
      for (const foe of foes) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          bypassShield: true,
          resonanceId: 'law_mirror_aegis',
          resonanceName: '镜盾反噬·震波',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【镜盾反噬】护盾碎裂反震${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) any = true;
      }
      const hurt = livingAllies(ctx).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (hurt) {
        ctx.actions.grantShield(owner, hurt, Math.max(1, Math.floor(hurt.maxHp * 0.1)), {
          source: 'dao_resonance',
          resonanceId: 'law_mirror_aegis',
          resonanceName: '镜盾反噬·续盾',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (amt) => `【镜盾反噬】为${hurt.name}续上护盾 +${amt}`,
        });
      }
      return any;
    },
  });

  // ④ 影即是盾：分身消散时补斩 45% 攻影刃，并连锁派发 on_shield_break
  registerBusRule({
    id: 'law_shadow_breaker',
    source: 'dao_resonance',
    name: '影即是盾·替死引雷',
    priority: 42,
    perUnitTurnLimit: 2,
    triggers: ['on_shadow_vanish'],
    run(owner, ctx) {
      if (!unitHasLaw(owner, 'shadow_breaker') || owner.shadeOf || !isLiving(owner)) return false;
      const leader = livingAllies(ctx)[0];
      if (leader !== owner) return false;
      const target = livingFoes(ctx).sort((a, b) => a.hp - b.hp || a.slot - b.slot)[0];
      if (!target) return false;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.45), ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, target, dmg, {
        source: 'dao_resonance',
        bypassShield: true,
        resonanceId: 'law_shadow_breaker',
        resonanceName: '影即是盾·影刃',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【影即是盾】分身消散化作破壁影刃斩向${target.name} ${dealt}`,
      });
      ctx.dispatchNested('on_shield_break', {
        actor: owner,
        target,
        chainFrom: '影即是盾',
      });
      return res.dealt > 0;
    },
  });

  // ⑤ 血债气偿：施加流血/剧毒/灼烧时，我方气力最低 2 人各回 8 气
  registerBusRule({
    id: 'law_dot_battery',
    source: 'dao_resonance',
    name: '血债气偿·异常充能',
    priority: 48,
    perUnitTurnLimit: 2,
    triggers: ['on_dot_apply', 'on_poison_apply'],
    run(owner, ctx) {
      if (!unitHasLaw(owner, 'dot_battery') || owner.shadeOf || !isLiving(owner)) return false;
      const leader = livingAllies(ctx)[0];
      if (leader !== owner) return false;
      const lowQi = livingAllies(ctx)
        .sort((a, b) => a.qi - b.qi || a.slot - b.slot)
        .slice(0, 2);
      if (!lowQi.length) return false;
      for (const ally of lowQi) {
        ctx.actions.grantQi(owner, ally, 8, {
          source: 'dao_resonance',
          resonanceId: 'law_dot_battery',
          resonanceName: '血债气偿·充能',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
        });
      }
      return true;
    },
  });

  // ⑥ 折阵同频：追击或暴击时，同列另一存活队友补射 45% 攻穿盾灵箭
  registerBusRule({
    id: 'law_formation_volley',
    source: 'dao_resonance',
    name: '折阵同频·同列齐射',
    priority: 49,
    perUnitTurnLimit: 2,
    triggers: ['on_pursuit', 'on_crit'],
    run(owner, ctx) {
      if (!unitHasLaw(owner, 'formation_volley') || owner !== ctx.actor || owner.shadeOf || !isLiving(owner)) {
        return false;
      }
      const colMate = livingAllies(ctx).find((u) => u !== owner && colOf(u.slot) === colOf(owner.slot));
      if (!colMate) return false;
      const target = livingFoes(ctx).sort((a, b) => a.hp - b.hp || a.slot - b.slot)[0];
      if (!target) return false;
      const dmg = scaleChainValue(Math.floor(colMate.atk * 0.45), ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(colMate, target, dmg, {
        source: 'dao_resonance',
        bypassShield: true,
        resonanceId: 'law_formation_volley',
        resonanceName: '折阵同频·穿甲箭',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【折阵同频】同列${colMate.name}顺势追射${target.name} ${dealt}`,
      });
      return res.dealt > 0;
    },
  });
}

ensureLawConverterCombatHooks();
