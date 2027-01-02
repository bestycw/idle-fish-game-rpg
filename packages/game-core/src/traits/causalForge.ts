import type { PlayerState, UnitRuntime } from '../shared/types.js';
import { getSoulAspectDef, normalizeSoulAspects, type SoulAspectArchetype } from '../character/soulAspects.js';
import { equippedItems } from '../equipment/bonuses.js';
import { registerBusRule, scaleChainValue, type RuleBusContext, type RuleTrigger } from '../combat/ruleBus.js';
import { isLiving } from '../combat/lifecycle.js';
import { isAdjacent } from '../formation/grid.js';
import { addBattleCreateHook } from '../plugins/lifecycleHooks.js';
import { isPrimaryDaoBranch } from '../chapter/daoOpen.js';
import { getProgressionBand } from '../chapter/progressionLadder.js';
import { normalizeAffinities, resolveArtifactTemperament } from '../equipment/natalArtifact.js';

// ─── 1. 零枚举原子积木：【因（触发器）】×【果（执行块）】×【律（形态改写）】 ─────────────

export type CausalCauseId =
  | 'on_crit'
  | 'on_dot_apply'
  | 'on_overheal'
  | 'on_shield_break'
  | 'on_ally_shield_break'
  | 'on_shadow_vanish'
  | 'on_pursuit'
  | 'on_unit_kill'
  | 'on_turn_end'
  | 'on_enemy_surge';

export type CausalEffectId =
  | 'strike_spirit'
  | 'apply_bleed'
  | 'apply_poison'
  | 'detonate_dot'
  | 'detonate_all_dots'
  | 'heal_party'
  | 'grant_shield'
  | 'shield_to_blast'
  | 'grant_qi'
  | 'trigger_break'
  | 'summon_shade';

export type CausalModifierId =
  | 'none'
  | 'pierce'
  | 'cross'
  | 'aoe'
  | 'blood_pact'
  | 'echo_twice'
  | 'corrupted_shatter'
  | 'reverse_cause';

export type CorruptedDemonPartId = 'cause_enemy_surge' | 'mod_corrupted_shatter' | 'mod_reverse_cause';

export interface CorruptedDemonPartDef {
  id: CorruptedDemonPartId;
  kind: 'cause' | 'modifier';
  refId: CausalCauseId | CausalModifierId;
  name: string;
  tag: string;
  blurb: string;
}

export const CORRUPTED_DEMON_PARTS: readonly CorruptedDemonPartDef[] = [
  {
    id: 'cause_enemy_surge',
    kind: 'cause',
    refId: 'on_enemy_surge',
    name: '因 · 窃敌之机',
    tag: '心魔剥离·寄生触发器',
    blurb: '每当敌方出手攻击己方或敌阵保有护盾/满血时，反向触发我方法阵！',
  },
  {
    id: 'mod_corrupted_shatter',
    kind: 'modifier',
    refId: 'corrupted_shatter',
    name: '律 · 劫火同焚',
    tag: '心魔剥离·自碎盾永动',
    blurb: '伤害倍率升至 ×132% 穿盾真伤，代价是每回合至多震碎己方 1 层护盾（主动触发「己盾碎」闭环）',
  },
  {
    id: 'mod_reverse_cause',
    kind: 'modifier',
    refId: 'reverse_cause',
    name: '律 · 倒果为因',
    tag: '心魔剥离·强焊闭环',
    blurb: '倍率 ×92%，释放后额外伪造广播 1 次「挂异常」或「暴击」事件强行接续下一条法阵！',
  },
] as const;

export const CORRUPTED_DEMON_PART_MAP = new Map<CorruptedDemonPartId, CorruptedDemonPartDef>(
  CORRUPTED_DEMON_PARTS.map((p) => [p.id, p]),
);

const hasStrippedPart = (p: PlayerState, partId: CorruptedDemonPartId): boolean =>
  Boolean(p.karma?.strippedParts?.includes(partId));

export interface CustomLawRule {
  id: string;
  cause: CausalCauseId;
  effect: CausalEffectId;
  modifier: CausalModifierId;
  enabled?: boolean;
}

export interface CausalCauseDef {
  id: CausalCauseId;
  name: string;
  eventLabel: string;
  blurb: string;
  /** 解锁条件（空表示初始可用） */
  unlockHint?: string;
  isUnlocked: (player: PlayerState) => boolean;
}

export interface CausalEffectDef {
  id: CausalEffectId;
  name: string;
  blurb: string;
  /** 该效果在实战中自然产出的事件（供图引擎自动连线，零枚举） */
  emits: readonly CausalCauseId[];
  /** 是否属于可被【律】扩散/穿盾改写的伤害/异常效果 */
  offensive: boolean;
  unlockHint?: string;
  isUnlocked: (player: PlayerState) => boolean;
}

export interface CausalModifierDef {
  id: CausalModifierId;
  name: string;
  blurb: string;
  scale: number;
  pierce?: boolean;
  scope?: 'single' | 'cross' | 'aoe';
  selfHpCostPct?: number;
  unlockHint?: string;
  isUnlocked: (player: PlayerState) => boolean;
}

export const MAX_CUSTOM_LAWS = 3;

export function unlockedLawSlotCount(player: PlayerState): number {
  if (isPrimaryDaoBranch(player, 'causal')) return 3;
  // 初启道藏（Band 3）开放 2 条回路专注搭首条接力；渡第二劫 / 开光境（Band 4）解封第 3 条回路！
  return getProgressionBand(player) >= 4 ? 3 : 2;
}

const hasAnyTrait = (p: PlayerState) =>
  Boolean(p.twin?.hasTwin || (p.twin?.learned?.length ?? 0) > 0 || (p.twin?.arts?.length ?? 0) > 0);

/**
 * 《道藏》因果积木三阶渐进梯度（挂靠 progressionLadder Band 3 → 4 → 5）：
 * - 初启（Band 3）：4 核心因 × 5 核心果 × 2 核心律，30 秒搭通首条直观连携
 * - 进阶（Band 4 · 渡第二劫 / 开光）：解封异常/盾碎/分身/追击/引爆/穿盾/全体/血契
 * - 终局（Band 5 · 渡第四劫 / 金丹）：解封回合末/万蚀同爆/盾爆天劫/双生回响 + 心魔剥离魔化件
 */
export const CAUSAL_CAUSES: readonly CausalCauseDef[] = [
  {
    id: 'on_crit',
    name: '暴击时',
    eventLabel: '暴击',
    blurb: '任意己方打出暴击命中时',
    isUnlocked: () => true,
  },
  {
    id: 'on_overheal',
    name: '溢疗时',
    eventLabel: '溢疗',
    blurb: '任意治疗超出目标血量上限时',
    isUnlocked: () => true,
  },
  {
    id: 'on_shield_break',
    name: '破敌盾时',
    eventLabel: '击破敌盾',
    blurb: '击破或驱散敌方护盾（含伪破壁）时',
    isUnlocked: () => true,
  },
  {
    id: 'on_unit_kill',
    name: '击杀时',
    eventLabel: '击杀敌人',
    blurb: '任意己方击杀敌方单位时',
    isUnlocked: () => true,
  },
  {
    id: 'on_dot_apply',
    name: '挂异常时',
    eventLabel: '施加流血/毒/火',
    blurb: '成功对敌方施加流血、剧毒或灼烧时',
    unlockHint: '渡过第二劫或开光境解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4,
  },
  {
    id: 'on_ally_shield_break',
    name: '己盾碎时',
    eventLabel: '己方盾碎',
    blurb: '任意己方护盾归零碎裂时',
    unlockHint: '渡过第二劫或开光境解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4,
  },
  {
    id: 'on_shadow_vanish',
    name: '分身散时',
    eventLabel: '分身消散',
    blurb: '己方分身消散或被击杀时',
    unlockHint: '渡过第二劫或领悟万物赋予解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4 || hasAnyTrait(p),
  },
  {
    id: 'on_pursuit',
    name: '追击合击时',
    eventLabel: '追击合击',
    blurb: '触发邻格/同列追击或合击时',
    unlockHint: '渡过第二劫或领悟万物赋予解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4 || hasAnyTrait(p),
  },
  {
    id: 'on_turn_end',
    name: '回合末时',
    eventLabel: '回合结算',
    blurb: '终局零件：每回合结束时必然触发一次终结结算',
    unlockHint: '渡过第四劫或金丹境解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 5,
  },
];

export const CAUSAL_EFFECTS: readonly CausalEffectDef[] = [
  {
    id: 'strike_spirit',
    name: '灵刃补斩',
    blurb: '向残血敌斩出 55% 攻伤害',
    emits: ['on_shield_break', 'on_unit_kill'],
    offensive: true,
    isUnlocked: () => true,
  },
  {
    id: 'apply_bleed',
    name: '叠流血',
    blurb: '对目标挂 1 层流血（2回合）并造成 20% 攻伤害',
    emits: ['on_dot_apply'],
    offensive: true,
    isUnlocked: () => true,
  },
  {
    id: 'heal_party',
    name: '全队回血',
    blurb: '为全队回复 10% 生命（满血部分自动产生溢疗！）',
    emits: ['on_overheal'],
    offensive: false,
    isUnlocked: () => true,
  },
  {
    id: 'grant_shield',
    name: '续命护盾',
    blurb: '为最残血队友套 14% 生命护盾（碎裂可再触己盾碎）',
    emits: ['on_ally_shield_break'],
    offensive: false,
    isUnlocked: () => true,
  },
  {
    id: 'grant_qi',
    name: '全队充能',
    blurb: '为气力最低的 2 名队友各回 10 气',
    emits: [],
    offensive: false,
    isUnlocked: () => true,
  },
  {
    id: 'apply_poison',
    name: '叠剧毒',
    blurb: '对最高血敌挂 1 层剧毒（2回合）并造成 20% 攻伤害',
    emits: ['on_dot_apply'],
    offensive: true,
    unlockHint: '渡过第二劫或开光境解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4,
  },
  {
    id: 'detonate_dot',
    name: '引爆异常',
    blurb: '若敌方 ≥2 层流血/毒/灼烧，耗 2 层造成 78% 攻爆发伤',
    emits: ['on_shield_break', 'on_unit_kill'],
    offensive: true,
    unlockHint: '渡过第二劫或开光境解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4,
  },
  {
    id: 'trigger_break',
    name: '伪破壁',
    blurb: '造成 28% 攻伤害并强制触发全队「破敌盾」连锁事件',
    emits: ['on_shield_break'],
    offensive: true,
    unlockHint: '渡过第二劫或开光境解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4,
  },
  {
    id: 'summon_shade',
    name: '唤影分身',
    blurb: '若己方有空位，当场召 1 道分身入阵（散时可再触分身散）',
    emits: ['on_shadow_vanish'],
    offensive: false,
    unlockHint: '渡过第二劫或领悟万物赋予解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4 || hasAnyTrait(p),
  },
  {
    id: 'shield_to_blast',
    name: '盾爆天劫',
    blurb: '终局零件：消耗自身 22% 护盾化作穿盾真伤（按己盾与全队盾池结算）',
    emits: ['on_shield_break', 'on_unit_kill'],
    offensive: true,
    unlockHint: '渡过第四劫或金丹境解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 5,
  },
  {
    id: 'detonate_all_dots',
    name: '万蚀同爆',
    blurb: '终局零件：引爆敌全体全部异常层数，每层轰出 32% 攻穿盾真伤',
    emits: ['on_shield_break', 'on_unit_kill'],
    offensive: true,
    unlockHint: '渡过第四劫或金丹境解锁（噬魂器灵可提前参透）',
    isUnlocked: (p) =>
      getProgressionBand(p) >= 5 ||
      Boolean(p.daoOpen?.earlyUnlocks?.includes('detonate_all_dots')) ||
      (Boolean(p.natalArtifact) &&
        resolveArtifactTemperament(normalizeAffinities(p.natalArtifact?.affinities)).id === 'soul_reaver'),
  },
];

export const CAUSAL_MODIFIERS: readonly CausalModifierDef[] = [
  {
    id: 'none',
    name: '原初单体',
    blurb: '常规生效（倍率 100%）',
    scale: 1,
    scope: 'single',
    isUnlocked: () => true,
  },
  {
    id: 'cross',
    name: '十字溅射',
    blurb: '波及目标与上下左右相邻格（倍率 ×65%）',
    scale: 0.65,
    scope: 'cross',
    isUnlocked: () => true,
  },
  {
    id: 'pierce',
    name: '穿盾破壁',
    blurb: '无视护盾直接扣血（倍率 ×85%）',
    scale: 0.85,
    pierce: true,
    scope: 'single',
    unlockHint: '渡过第二劫或开光境解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4,
  },
  {
    id: 'aoe',
    name: '全体扩散',
    blurb: '波及敌方全体目标（倍率 ×48%）',
    scale: 0.48,
    scope: 'aoe',
    unlockHint: '渡过第二劫或开光境解锁',
    isUnlocked: (p) => getProgressionBand(p) >= 4,
  },
  {
    id: 'blood_pact',
    name: '以血换威',
    blurb: '自扣 5% 当前血，效果/伤害倍率暴涨至 ×145%',
    scale: 1.45,
    selfHpCostPct: 0.05,
    scope: 'single',
    unlockHint: '渡过第二劫或开光境解锁',
    isUnlocked: (p) =>
      getProgressionBand(p) >= 4 || Boolean(p.daoOpen?.earlyUnlocks?.includes('blood_pact')),
  },
  {
    id: 'echo_twice',
    name: '双生回响',
    blurb: '终局禁忌律：倍率缩至 ×62%，但连续释放 2 次（双倍叠层与接力！）',
    scale: 0.62,
    scope: 'single',
    unlockHint: '渡过第四劫或金丹境解锁',
    isUnlocked: (p) =>
      getProgressionBand(p) >= 5 || Boolean(p.daoOpen?.earlyUnlocks?.includes('echo_twice')),
  },
];

/** 心魔剥离的魔化零件定义（独立扩展，保持基础 9/11/6 零件表纯净） */
export const CORRUPTED_CAUSE_DEFS: readonly CausalCauseDef[] = [
  {
    id: 'on_enemy_surge',
    name: '窃敌之机',
    eventLabel: '敌方来袭/立盾',
    blurb: '心魔魔化件：每当敌方出手来袭或敌阵保有护盾时，反向触发我方法阵！',
    unlockHint: '斩破活体心魔后剥离解锁',
    isUnlocked: (p) => hasStrippedPart(p, 'cause_enemy_surge'),
  },
];

export const CORRUPTED_MODIFIER_DEFS: readonly CausalModifierDef[] = [
  {
    id: 'corrupted_shatter',
    name: '劫火同焚',
    blurb: '心魔魔化律：伤害倍率升至 ×132% 穿盾真伤，每回合首次触发时震碎己方 35% 护盾引爆「己盾承震/碎裂」连锁！',
    scale: 1.32,
    pierce: true,
    scope: 'single',
    unlockHint: '斩破活体心魔后剥离解锁',
    isUnlocked: (p) => hasStrippedPart(p, 'mod_corrupted_shatter'),
  },
  {
    id: 'reverse_cause',
    name: '倒果为因',
    blurb: '心魔魔化律：倍率 ×92%，释放后额外伪造广播 1 次「挂异常」事件强焊闭环！',
    scale: 0.92,
    scope: 'single',
    unlockHint: '斩破活体心魔后剥离解锁',
    isUnlocked: (p) => hasStrippedPart(p, 'mod_reverse_cause'),
  },
];

export const CAUSAL_CAUSE_MAP = new Map<CausalCauseId, CausalCauseDef>(
  [...CAUSAL_CAUSES, ...CORRUPTED_CAUSE_DEFS].map((c) => [c.id, c]),
);
export const CAUSAL_EFFECT_MAP = new Map<CausalEffectId, CausalEffectDef>(CAUSAL_EFFECTS.map((e) => [e.id, e]));
export const CAUSAL_MODIFIER_MAP = new Map<CausalModifierId, CausalModifierDef>(
  [...CAUSAL_MODIFIERS, ...CORRUPTED_MODIFIER_DEFS].map((m) => [m.id, m]),
);

export function normalizeCustomLaws(raw: unknown): CustomLawRule[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomLawRule[] = [];
  for (let i = 0; i < raw.length && out.length < MAX_CUSTOM_LAWS; i += 1) {
    const item = raw[i] as Partial<CustomLawRule> | undefined;
    if (!item || typeof item !== 'object') continue;
    if (!item.cause || !CAUSAL_CAUSE_MAP.has(item.cause)) continue;
    if (!item.effect || !CAUSAL_EFFECT_MAP.has(item.effect)) continue;
    const mod = item.modifier && CAUSAL_MODIFIER_MAP.has(item.modifier) ? item.modifier : 'none';
    out.push({
      id: typeof item.id === 'string' && item.id ? item.id : `law_slot_${out.length + 1}`,
      cause: item.cause,
      effect: item.effect,
      modifier: mod,
      enabled: item.enabled !== false,
    });
  }
  return out;
}

export function formatCustomLaw(rule: CustomLawRule): string {
  const c = CAUSAL_CAUSE_MAP.get(rule.cause);
  const e = CAUSAL_EFFECT_MAP.get(rule.effect);
  const m = CAUSAL_MODIFIER_MAP.get(rule.modifier);
  const modText = m && m.id !== 'none' ? ` · ${m.name}` : '';
  return `【${c?.name ?? rule.cause}】→【${e?.name ?? rule.effect}${modText}】`;
}

export function setCustomLawAtSlot(
  player: PlayerState,
  slotIndex: number,
  patch: Omit<CustomLawRule, 'id'>,
): { ok: boolean; state: PlayerState; message: string } {
  const cap = unlockedLawSlotCount(player);
  if (slotIndex < 0 || slotIndex >= cap) {
    return { ok: false, state: player, message: `当前已解锁 ${cap} 个法阵槽位。` };
  }
  const causeDef = CAUSAL_CAUSE_MAP.get(patch.cause);
  const effectDef = CAUSAL_EFFECT_MAP.get(patch.effect);
  const modDef = CAUSAL_MODIFIER_MAP.get(patch.modifier);
  if (!causeDef || !effectDef || !modDef) {
    return { ok: false, state: player, message: '法阵零件无效。' };
  }
  const cur = normalizeCustomLaws(player.customLaws);
  const existingRule = cur[slotIndex];
  const causeOk = causeDef.isUnlocked(player) || existingRule?.cause === patch.cause;
  const effectOk = effectDef.isUnlocked(player) || existingRule?.effect === patch.effect;
  const modOk = modDef.isUnlocked(player) || existingRule?.modifier === patch.modifier;
  if (!causeOk || !effectOk || !modOk) {
    return { ok: false, state: player, message: '所选零件尚未解锁。' };
  }
  const next = [...cur];
  const rule: CustomLawRule = {
    id: `law_slot_${slotIndex + 1}`,
    cause: patch.cause,
    effect: patch.effect,
    modifier: patch.modifier,
    enabled: patch.enabled !== false,
  };
  if (slotIndex < next.length) next[slotIndex] = rule;
  else next.push(rule);
  return {
    ok: true,
    state: { ...player, customLaws: next },
    message: `已编成法阵 ${slotIndex + 1}：${formatCustomLaw(rule)}`,
  };
}

export function removeCustomLawAtSlot(
  player: PlayerState,
  slotIndex: number,
): { ok: boolean; state: PlayerState; message: string } {
  const cur = normalizeCustomLaws(player.customLaws);
  if (slotIndex < 0 || slotIndex >= cur.length) {
    return { ok: false, state: player, message: '该法阵槽位本就是空的。' };
  }
  const next = cur.filter((_, idx) => idx !== slotIndex);
  return {
    ok: true,
    state: { ...player, customLaws: next },
    message: `已拆除法阵 ${slotIndex + 1}。`,
  };
}

// ─── 2. 零枚举「自动图遍历因果连线引擎」（纯基于 emits ∩ listens 拓扑连线） ──────────────

export interface CausalGraphNode {
  id: string;
  kind: 'custom_law' | 't3' | 'art' | 'aspect';
  label: string;
  listens: CausalCauseId[];
  emits: CausalCauseId[];
}

export interface CausalGraphEdge {
  fromId: string;
  fromLabel: string;
  toId: string;
  toLabel: string;
  viaEvent: CausalCauseId;
  viaLabel: string;
}

export type TopologyHandId =
  | 'three_veins'
  | 'taiji_loop'
  | 'infinity_loops'
  | 'one_sword'
  | 'flawless_circuit';

export interface TopologyHandDef {
  id: TopologyHandId;
  name: string;
  tag: string;
  blurb: string;
}

export const TOPOLOGY_HAND_DEFS: Record<TopologyHandId, TopologyHandDef> = {
  three_veins: {
    id: 'three_veins',
    name: '三脉贯通',
    tag: '长链 ≥3 跳',
    blurb: '第 3 段及以上因果接力自动穿盾 50% 且伤害 +25%！',
  },
  taiji_loop: {
    id: 'taiji_loop',
    name: '太极闭环',
    tag: '首尾相衔',
    blurb: '每回合首次触发 2 段以上连携时，本命法宝无视冷却自动共鸣追击 1 次！',
  },
  infinity_loops: {
    id: 'infinity_loops',
    name: '∞ 双环过载',
    tag: '双独立闭环',
    blurb: '同时焊出两道独立闭环，本场战斗因果回路连携深度上限额外撬开至 4 段！',
  },
  one_sword: {
    id: 'one_sword',
    name: '一剑破万法',
    tag: '单阵串 ≥4 跳',
    blurb: '故意只装 1 条自编法阵却串起 ≥4 跳超长单链：穿盾破壁且伤害飙升 +60%！',
  },
  flawless_circuit: {
    id: 'flawless_circuit',
    name: '天衣无缝',
    tag: '≥4 节点零孤点',
    blurb: '电路无任何浪费箭头：开战全队初始灵气 +18，全法阵规则伤害 +15%！',
  },
};

export interface CausalGraphAnalysis {
  nodes: CausalGraphNode[];
  edges: CausalGraphEdge[];
  /** 是否存在闭环反馈（如 A→B→A，或 A→B→C→A） */
  hasClosedLoop: boolean;
  /** 独立闭环数量（≥2 触发隐藏牌型【∞ 双环过载】） */
  loopCount: number;
  /** 最长因果连招路径（节点标签序列） */
  longestChain: string[];
  /** 未闭合的孤立产出提示（纯拓扑发现，零枚举） */
  danglingEmits: CausalCauseId[];
  /** 自动点亮的隐藏拓扑牌型列表（实战真实生效！） */
  topologyHands: TopologyHandId[];
}

const T3_IO: Record<string, { name: string; listens: CausalCauseId[]; emits: CausalCauseId[] }> = {
  fx_crit_bleed: { name: '器纹·噬血锋', listens: ['on_crit'], emits: ['on_dot_apply'] },
  fx_bleed_burst: { name: '器纹·血潮', listens: ['on_dot_apply'], emits: ['on_shield_break', 'on_unit_kill'] },
  fx_bleed_spread: { name: '器纹·溅血', listens: ['on_unit_kill'], emits: ['on_dot_apply'] },
  fx_shield_link: { name: '器纹·转护', listens: ['on_ally_shield_break'], emits: ['on_ally_shield_break'] },
  fx_break_relay: { name: '器纹·引泉', listens: ['on_shield_break'], emits: [] },
  fx_shield_qi: { name: '器纹·破盾息', listens: ['on_shield_break'], emits: [] },
  fx_soul_rip: { name: '器纹·夺魂', listens: ['on_unit_kill'], emits: [] },
  fx_start_shield: { name: '器纹·先手结界', listens: [], emits: ['on_ally_shield_break'] },
  fx_hit_shield: { name: '器纹·临危结界', listens: [], emits: ['on_ally_shield_break'] },
};

const ART_IO: Record<string, { name: string; listens: CausalCauseId[]; emits: CausalCauseId[] }> = {
  borrow: { name: '赋予·借影', listens: [], emits: ['on_shadow_vanish'] },
  lastShot: { name: '赋予·殉影', listens: ['on_shadow_vanish'], emits: ['on_unit_kill'] },
  raise: { name: '赋予·唤影', listens: [], emits: ['on_shadow_vanish'] },
  pursuit: { name: '赋予·追击', listens: ['on_pursuit'], emits: ['on_crit', 'on_unit_kill'] },
  protect: { name: '赋予·护邻', listens: [], emits: ['on_ally_shield_break'] },
  torrent: { name: '赋予·逆流', listens: ['on_overheal'], emits: ['on_shield_break', 'on_unit_kill'] },
  spring: { name: '赋予·回春', listens: ['on_overheal'], emits: ['on_ally_shield_break'] },
  poison: { name: '赋予·毒医', listens: ['on_overheal'], emits: ['on_dot_apply'] },
  spark: { name: '赋予·引雷', listens: ['on_shield_break'], emits: ['on_unit_kill'] },
  circuit: { name: '赋予·回路', listens: ['on_shield_break'], emits: [] },
  conduct: { name: '赋予·引线', listens: ['on_shield_break'], emits: [] },
};

const ASPECT_IO: Partial<Record<SoulAspectArchetype, { listens: CausalCauseId[]; emits: CausalCauseId[] }>> = {
  war_breaker: { listens: ['on_shield_break'], emits: ['on_unit_kill'] },
  shadow_step: { listens: [], emits: ['on_shadow_vanish'] },
  heaven_mend: { listens: [], emits: ['on_overheal'] },
  soul_hex: { listens: ['on_dot_apply'], emits: ['on_dot_apply'] },
  starfire_blaze: { listens: ['on_dot_apply'], emits: ['on_dot_apply'] },
  oath_guardian: { listens: ['on_ally_shield_break'], emits: ['on_ally_shield_break'] },
};

export function buildCausalGraph(player: PlayerState): CausalGraphAnalysis {
  const nodes: CausalGraphNode[] = [];
  const customLaws = normalizeCustomLaws(player.customLaws).filter((l) => l.enabled !== false);

  customLaws.forEach((law, idx) => {
    const eDef = CAUSAL_EFFECT_MAP.get(law.effect);
    const emits: CausalCauseId[] = [...(eDef?.emits ?? [])];
    if (law.modifier === 'reverse_cause' && !emits.includes('on_dot_apply')) emits.push('on_dot_apply');
    if (law.modifier === 'corrupted_shatter' && !emits.includes('on_ally_shield_break')) {
      emits.push('on_ally_shield_break');
    }
    nodes.push({
      id: `law:${idx}`,
      kind: 'custom_law',
      label: `法阵${idx + 1} ${formatCustomLaw(law)}`,
      listens: [law.cause],
      emits,
    });
  });

  // 扫描当前出战阵容真实穿戴的器纹 / 法相 / 赋予，全部并入同一张因果图
  const deployedIds = Object.keys(player.formation ?? {}).filter(
    (id) => player.formation[id] != null && player.roster?.[id]?.owned,
  );

  const seenT3 = new Set<string>();
  for (const tid of deployedIds) {
    for (const item of equippedItems(player, tid)) {
      const fx = item.effectAffixId;
      if (!fx || seenT3.has(fx) || !T3_IO[fx]) continue;
      seenT3.add(fx);
      const io = T3_IO[fx]!;
      nodes.push({ id: `t3:${fx}`, kind: 't3', label: io.name, listens: [...io.listens], emits: [...io.emits] });
    }
  }

  const aspects = normalizeSoulAspects(player);
  const seenArch = new Set<SoulAspectArchetype>();
  for (const tid of deployedIds) {
    const aid = aspects.mounted[tid];
    if (!aid) continue;
    const def = getSoulAspectDef(aid);
    if (!def || seenArch.has(def.archetype) || !ASPECT_IO[def.archetype]) continue;
    seenArch.add(def.archetype);
    const io = ASPECT_IO[def.archetype]!;
    nodes.push({
      id: `aspect:${def.archetype}`,
      kind: 'aspect',
      label: `法相·${def.shortTitle}`,
      listens: [...io.listens],
      emits: [...io.emits],
    });
  }

  const seenArts = new Set<string>();
  for (const art of player.twin?.arts ?? []) {
    if (!art?.key || seenArts.has(art.key) || !ART_IO[art.key]) continue;
    seenArts.add(art.key);
    const io = ART_IO[art.key]!;
    nodes.push({ id: `art:${art.key}`, kind: 'art', label: io.name, listens: [...io.listens], emits: [...io.emits] });
  }

  // 自动拓扑连线：凡 A.emits 命中 B.listens（且 A !== B）即生成一条真实因果边
  const edges: CausalGraphEdge[] = [];
  const adj = new Map<string, string[]>();
  const listenedSet = new Set<CausalCauseId>();
  const emittedSet = new Set<CausalCauseId>();

  for (const n of nodes) {
    for (const l of n.listens) listenedSet.add(l);
    for (const e of n.emits) emittedSet.add(e);
  }

  for (const a of nodes) {
    for (const b of nodes) {
      if (a.id === b.id) continue;
      for (const ev of a.emits) {
        if (!b.listens.includes(ev)) continue;
        edges.push({
          fromId: a.id,
          fromLabel: a.label,
          toId: b.id,
          toLabel: b.label,
          viaEvent: ev,
          viaLabel: CAUSAL_CAUSE_MAP.get(ev)?.eventLabel ?? ev,
        });
        const list = adj.get(a.id) ?? [];
        if (!list.includes(b.id)) list.push(b.id);
        adj.set(a.id, list);
      }
    }
  }

  // DFS 寻找闭环（永动机）、独立闭环数与最长简单链路（深度上限 5）
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  let hasClosedLoop = false;
  let longestIds: string[] = [];
  const cycleSignatures = new Set<string>();

  function dfs(curId: string, path: string[]) {
    if (path.length > longestIds.length) longestIds = [...path];
    if (path.length >= 5) return;
    for (const nxt of adj.get(curId) ?? []) {
      const idxInPath = path.indexOf(nxt);
      if (idxInPath >= 0) {
        if (path.length - idxInPath >= 2) {
          hasClosedLoop = true;
          const cycleNodes = path.slice(idxInPath).sort().join('|');
          cycleSignatures.add(cycleNodes);
        }
        continue;
      }
      dfs(nxt, [...path, nxt]);
    }
  }
  for (const n of nodes) {
    if ((adj.get(n.id)?.length ?? 0) > 0) dfs(n.id, [n.id]);
  }

  const loopCount = cycleSignatures.size;
  const danglingEmits = [...emittedSet].filter((ev) => !listenedSet.has(ev));
  const topologyHands: TopologyHandId[] = [];
  if (longestIds.length >= 3) topologyHands.push('three_veins');
  if (hasClosedLoop) topologyHands.push('taiji_loop');
  if (loopCount >= 2) topologyHands.push('infinity_loops');
  if (customLaws.length === 1 && longestIds.length >= 4 && longestIds.includes('law:0')) {
    topologyHands.push('one_sword');
  }
  if (nodes.length >= 4 && edges.length >= 2 && danglingEmits.length === 0) topologyHands.push('flawless_circuit');

  return {
    nodes,
    edges,
    hasClosedLoop,
    loopCount,
    longestChain: longestIds.map((id) => nodeMap.get(id)?.label ?? id),
    danglingEmits,
    topologyHands,
  };
}

// ─── 3. 零枚举实战解释器（3 个通用法阵槽，实时执行任意 因 × 果 × 律） ────────────────────

const CUSTOM_LAWS_KEY = 'customLawsJson';
const TOPOLOGY_HANDS_KEY = 'topologyHandsCsv';

export function stampCustomLawsOnParty(player: PlayerState, units: UnitRuntime[]): void {
  const laws = normalizeCustomLaws(player.customLaws).filter((l) => l.enabled !== false);
  const graph = buildCausalGraph(player);
  const handsCsv = graph.topologyHands.join(',');
  if (!laws.length && !handsCsv) return;
  const raw = laws.length ? JSON.stringify(laws) : '';
  for (const u of units) {
    u.t3State = {
      ...(u.t3State ?? {}),
      ...(raw ? { [CUSTOM_LAWS_KEY]: raw } : {}),
      ...(handsCsv ? { [TOPOLOGY_HANDS_KEY]: handsCsv } : {}),
    };
  }
}

function readUnitCustomLaws(unit: UnitRuntime): CustomLawRule[] {
  const raw = unit.t3State?.[CUSTOM_LAWS_KEY];
  if (typeof raw !== 'string' || !raw) return [];
  try {
    return JSON.parse(raw) as CustomLawRule[];
  } catch {
    return [];
  }
}

const ALL_CAUSE_TRIGGERS: readonly RuleTrigger[] = [
  ...CAUSAL_CAUSES.map((c) => c.id as RuleTrigger),
  'on_ally_attacked',
];
const SELF_TRIGGER_SET = new Set<RuleTrigger>([
  'on_crit',
  'on_overheal',
  'on_pursuit',
]);

function executeCustomLaw(
  slotIndex: number,
  owner: UnitRuntime,
  ctx: RuleBusContext,
): boolean {
  if (!isLiving(owner) || owner.shadeOf) return false;
  const laws = readUnitCustomLaws(owner);
  const law = laws[slotIndex];
  if (!law || law.enabled === false) return false;
  // 心魔剥离件「窃敌之机」监听敌方攻击己方或敌阵保有护盾时的回合末
  const matchesTrigger =
    law.cause === 'on_enemy_surge'
      ? ctx.trigger === 'on_ally_attacked' ||
        (ctx.trigger === 'on_turn_end' && ctx.foes.some((f) => isLiving(f) && (f.shield > 0 || f.hp >= f.maxHp)))
      : law.cause === ctx.trigger;
  if (!matchesTrigger) return false;

  const allies = ctx.allies.filter((u) => isLiving(u) && !u.shadeOf);
  const foes = ctx.foes.filter((u) => isLiving(u));
  if (!allies.length || !foes.length) return false;

  if (SELF_TRIGGER_SET.has(ctx.trigger)) {
    if (owner !== ctx.actor) return false;
  } else {
    if (allies[0] !== owner) return false;
  }

  const mod = CAUSAL_MODIFIER_MAP.get(law.modifier) ?? CAUSAL_MODIFIERS[0]!;
  const blessings = ctx.state.expeditionBlessings ?? [];
  const stacks = ctx.state.expeditionBlessingStacks ?? {};
  const hasOverclock = blessings.includes('blessing_law_overclock');
  const hasNoDecay = blessings.includes('blessing_chain_no_decay');
  const bloodPactRank = blessings.includes('blessing_pact_blood_law') ? Math.max(1, stacks['blessing_pact_blood_law'] ?? 1) : 0;
  const primordialAllRank = blessings.includes('blessing_primordial_all_in_one') ? Math.max(1, stacks['blessing_primordial_all_in_one'] ?? 1) : 0;
  const primordialEcho = blessings.includes('blessing_primordial_echo');
  const hasChainSynergy = Boolean(ctx.state.expeditionSynergies?.includes('syn_chain'));
  const realmLaw = ctx.state.expeditionRealmLawId;

  if (slotIndex === 0 && !hasOverclock) {
    const turnKey = `cl0_t${ctx.state.turn}`;
    if (owner.t3State?.[turnKey]) return false;
  }
  const chainBoost =
    primordialAllRank > 0 && ctx.chainDepth >= 2
      ? 1.55
      : hasNoDecay && ctx.chainDepth >= 2
        ? 1.35
        : 1;
  const pactBoost = bloodPactRank > 0 ? 1 + 0.85 + (bloodPactRank - 1) * 0.25 : 1;
  const primordialBoost = primordialAllRank > 0 ? 1 + 0.45 * primordialAllRank : 1;
  const synergyBoost = hasChainSynergy ? 1.25 : 1;
  const realmBoost =
    (realmLaw === 'realm_oil_cavern' && law.cause === 'on_overheal')
      ? 1.5
      : (realmLaw === 'realm_blood_tomb' && (law.effect === 'detonate_dot' || law.effect === 'detonate_all_dots'))
        ? 1.35
        : 1;

  const natalBoost =
    (ctx.state.natalArtifact?.powers.includes('treasure_primordial_marrow') ? 1.2 : 1) *
    (ctx.state.natalArtifact?.temperament === 'celestial_loom' ? 1.12 : 1);
  const hands = ctx.state.topologyHands ?? [];
  const threeVeinsActive = hands.includes('three_veins') && ctx.chainDepth >= 3;
  const oneSwordActive = hands.includes('one_sword');
  const flawlessActive = hands.includes('flawless_circuit');
  const topologyBoost =
    (threeVeinsActive ? 1.25 : 1) *
    (oneSwordActive ? 1.6 : 1) *
    (flawlessActive ? 1.15 : 1);
  const effectiveScale =
    1.38 * mod.scale * chainBoost * pactBoost * primordialBoost * synergyBoost * realmBoost * natalBoost * topologyBoost;
  const scaleOpts = {
    noDecay: Boolean(slotIndex === 0 && ctx.state.playerOverclockSlot0),
    overdrive4: Boolean(ctx.state.playerOverdrive4),
  };
  const forcePierce = Boolean(mod.pierce || threeVeinsActive || oneSwordActive);
  const repeatTimes = (mod.id === 'echo_twice' ? 2 : 1) + (slotIndex === 0 && primordialEcho ? 1 : 0);
  const label = `自编法阵${slotIndex + 1}·${CAUSAL_EFFECT_MAP.get(law.effect)?.name ?? law.effect}`;

  const runOnce = (): boolean => {
    const liveFoes = ctx.foes.filter((u) => isLiving(u));
    if (!liveFoes.length) return false;
    const primaryTarget =
      ctx.target && liveFoes.includes(ctx.target)
        ? ctx.target
        : law.effect === 'apply_poison'
          ? liveFoes.sort((a, b) => b.hp - a.hp || a.slot - b.slot)[0]!
          : liveFoes.sort((a, b) => a.hp - b.hp || a.slot - b.slot)[0]!;

    const pickOffensiveTargets = (): UnitRuntime[] => {
      if (mod.scope === 'aoe') return liveFoes;
      if (mod.scope === 'cross') {
        return liveFoes.filter((f) => f === primaryTarget || isAdjacent(primaryTarget.slot, f.slot));
      }
      return [primaryTarget];
    };

    if (law.effect === 'strike_spirit') {
      // 破盾、己盾碎与溢疗流派在高压厚盾关（如 10 重 3 纹与十煞归墟）与盾爆天劫处于同一强度梯队
      const causeBoost =
        law.cause === 'on_overheal'
          ? 2.25
          : law.cause === 'on_ally_shield_break'
            ? 3.15
            : law.cause === 'on_shield_break'
              ? 2.95
              : 1.5;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.78 * causeBoost * effectiveScale), ctx.chainDepth, scaleOpts);
      let any = false;
      for (const foe of pickOffensiveTargets()) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          bypassShield: forcePierce || law.cause === 'on_shield_break' || law.cause === 'on_overheal' || law.cause === 'on_ally_shield_break',
          resonanceId: `custom_law_${slotIndex}`,
          resonanceName: label,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【${label}】斩击${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) any = true;
        if (res.brokeShield) ctx.dispatchNested('on_shield_break', { actor: owner, target: foe, chainFrom: label });
        if (res.killed) ctx.dispatchNested('on_unit_kill', { actor: owner, target: foe, chainFrom: label });
      }
      // 破盾雷 / 盾反触发时同步以余劲为残血 2 名队友凝护 9% 灵盾，令纯攻破盾/非堕落盾反具备真实高压续航容错！
      if (any && (law.cause === 'on_shield_break' || law.cause === 'on_ally_shield_break')) {
        const lowestTwo = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, 2);
        for (const lowest of lowestTwo) {
          ctx.actions.grantShield(owner, lowest, Math.max(1, Math.floor(lowest.maxHp * 0.09)), {
            source: 'dao_resonance',
            resonanceId: `custom_law_${slotIndex}`,
            resonanceName: `${label}·护脉`,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (sh) => `【${label}】余劲护脉为${lowest.name}凝盾 +${sh}`,
          });
        }
      }
      return any;
    }

    if (law.effect === 'apply_bleed' || law.effect === 'apply_poison') {
      const statusId = law.effect === 'apply_bleed' ? 'bleed' : 'poison';
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.36 * effectiveScale), ctx.chainDepth, scaleOpts);
      let any = false;
      for (const foe of pickOffensiveTargets()) {
        ctx.actions.applyStatus(owner, foe, statusId, 2, { layers: 2, value: 0.04, suppressDotBus: true });
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          bypassShield: forcePierce || true,
          resonanceId: `custom_law_${slotIndex}`,
          resonanceName: label,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【${label}】蚀伤${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) any = true;
        ctx.dispatchNested('on_dot_apply', { actor: owner, target: foe, chainFrom: label });
      }
      return any || true;
    }

    if (law.effect === 'detonate_dot') {
      const dotTarget =
        [primaryTarget, ...liveFoes].find((f) =>
          f.statuses.some(
            (s) =>
              (s.statusId === 'bleed' || s.statusId === 'poison' || s.statusId === 'burn') &&
              (s.layers ?? 1) >= 1,
          ),
        ) ?? null;
      if (!dotTarget) return false;
      const dot = dotTarget.statuses.find(
        (s) =>
          (s.statusId === 'bleed' || s.statusId === 'poison' || s.statusId === 'burn') &&
          (s.layers ?? 1) >= 1,
      )!;
      const nextLayers = (dot.layers ?? 1) - 1;
      if (nextLayers <= 0) dotTarget.statuses = dotTarget.statuses.filter((s) => s !== dot);
      else dot.layers = nextLayers;

      const dmg = scaleChainValue(Math.floor(owner.atk * 2.55 * effectiveScale), ctx.chainDepth, scaleOpts);
      const targets =
        mod.scope === 'aoe'
          ? liveFoes
          : mod.scope === 'cross'
            ? liveFoes.filter((f) => f === dotTarget || isAdjacent(dotTarget.slot, f.slot))
            : [dotTarget];
      let any = false;
      for (const foe of targets) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          bypassShield: true,
          resonanceId: `custom_law_${slotIndex}`,
          resonanceName: label,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【${label}】引爆异常炸伤${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) any = true;
        if (res.brokeShield) ctx.dispatchNested('on_shield_break', { actor: owner, target: foe, chainFrom: label });
        if (res.killed) ctx.dispatchNested('on_unit_kill', { actor: owner, target: foe, chainFrom: label });
      }
      if (any) {
        const lowestTwo = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, 2);
        for (const lowest of lowestTwo) {
          ctx.actions.healUnit(owner, lowest, Math.max(1, Math.floor(lowest.maxHp * 0.12)), {
            source: 'dao_resonance',
            resonanceId: `custom_law_${slotIndex}`,
            resonanceName: `${label}·汲血`,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (applied) => `【${label}】引爆汲灵为${lowest.name}回血 ${applied}`,
          });
        }
      }
      return any;
    }

    if (law.effect === 'detonate_all_dots') {
      let any = false;
      let detonatedLayers = 0;
      for (const foe of liveFoes) {
        const dots = foe.statuses.filter(
          (s) => s.statusId === 'bleed' || s.statusId === 'poison' || s.statusId === 'burn',
        );
        const totalLayers = dots.reduce((sum, s) => sum + Math.max(1, s.layers ?? 1), 0);
        if (totalLayers <= 0) continue;
        detonatedLayers += totalLayers;
        foe.statuses = foe.statuses.filter(
          (s) => s.statusId !== 'bleed' && s.statusId !== 'poison' && s.statusId !== 'burn',
        );
        const dmg = scaleChainValue(Math.floor(owner.atk * Math.max(2.4, 1.35 * totalLayers) * effectiveScale), ctx.chainDepth, scaleOpts);
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          bypassShield: true,
          resonanceId: `custom_law_${slotIndex}`,
          resonanceName: label,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【${label}】引爆${totalLayers}层异常轰杀${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) any = true;
        if (res.brokeShield) ctx.dispatchNested('on_shield_break', { actor: owner, target: foe, chainFrom: label });
        if (res.killed) ctx.dispatchNested('on_unit_kill', { actor: owner, target: foe, chainFrom: label });
      }
      if (any && detonatedLayers >= 1) {
        for (const ally of allies) {
          ctx.actions.healUnit(owner, ally, Math.max(1, Math.floor(ally.maxHp * 0.1)), {
            source: 'dao_resonance',
            resonanceId: `custom_law_${slotIndex}`,
            resonanceName: `${label}·蚀灵回春`,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (applied) => `【${label}】万蚀反哺为${ally.name}回血 ${applied}`,
          });
        }
      }
      return any;
    }

    if (law.effect === 'shield_to_blast') {
      const spend = Math.floor(owner.shield * 0.22);
      owner.shield = Math.max(0, owner.shield - spend);
      const teamShieldPool = Math.round(allies.reduce((sum, a) => sum + a.shield, 0) * 0.22);
      const effectiveShieldBase = Math.min(
        Math.floor(owner.maxHp * 0.28),
        Math.max(spend * 1.65, teamShieldPool),
      );
      const raw = Math.floor(effectiveShieldBase * 0.55 * effectiveScale + owner.atk * 0.95 * effectiveScale);
      const dmg = scaleChainValue(Math.max(1, raw), ctx.chainDepth, scaleOpts);
      let any = false;
      for (const foe of pickOffensiveTargets()) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          bypassShield: true,
          resonanceId: `custom_law_${slotIndex}`,
          resonanceName: label,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【${label}】燃盾化劫真伤${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) any = true;
        if (res.brokeShield) ctx.dispatchNested('on_shield_break', { actor: owner, target: foe, chainFrom: label });
        if (res.killed) ctx.dispatchNested('on_unit_kill', { actor: owner, target: foe, chainFrom: label });
      }
      return any;
    }

    if (law.effect === 'heal_party') {
      let totalOverflow = 0;
      let totalApplied = 0;
      for (const ally of allies) {
        const amt = Math.max(1, Math.floor(ally.maxHp * 0.1 * effectiveScale));
        const res = ctx.actions.healUnit(owner, ally, amt, {
          source: 'dao_resonance',
          resonanceId: `custom_law_${slotIndex}`,
          resonanceName: label,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (applied, ov) => `【${label}】为${ally.name}回血 ${applied}${ov > 0 ? `（溢疗 ${ov}）` : ''}`,
        });
        totalApplied += res.applied;
        totalOverflow += res.overflow;
      }
      if (totalOverflow > 0) {
        ctx.dispatchNested('on_overheal', { actor: owner, overflow: totalOverflow, chainFrom: label });
      }
      return totalApplied > 0 || totalOverflow > 0;
    }

    if (law.effect === 'grant_shield') {
      const hurt = allies.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (!hurt) return false;
      const amt = Math.max(1, Math.floor(hurt.maxHp * 0.14 * effectiveScale));
      ctx.actions.grantShield(owner, hurt, amt, {
        source: 'dao_resonance',
        resonanceId: `custom_law_${slotIndex}`,
        resonanceName: label,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (shield) => `【${label}】为${hurt.name}立盾 +${shield}`,
      });
      return true;
    }

    if (law.effect === 'grant_qi') {
      const low = allies.sort((a, b) => a.qi - b.qi || a.slot - b.slot).slice(0, 2);
      const amt = Math.max(4, Math.round(10 * effectiveScale));
      for (const ally of low) {
        ctx.actions.grantQi(owner, ally, amt, {
          source: 'dao_resonance',
          resonanceId: `custom_law_${slotIndex}`,
          resonanceName: label,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
        });
      }
      return low.length > 0;
    }

    if (law.effect === 'trigger_break') {
      // 伪破壁大幅削减目标当前护盾（30% 当前盾 + 1.15 攻破盾真伤）并反哺 2 名残血队友护盾，令破盾雷链在高压厚盾关兼具爆破与容错！
      if (primaryTarget.shield > 0) {
        const shred = Math.max(1, Math.floor(primaryTarget.shield * 0.3 + owner.atk * 1.15 * effectiveScale));
        primaryTarget.shield = Math.max(0, primaryTarget.shield - shred);
      }
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.95 * effectiveScale), ctx.chainDepth, scaleOpts);
      ctx.actions.dealRuleDamage(owner, primaryTarget, dmg, {
        source: 'dao_resonance',
        bypassShield: true,
        resonanceId: `custom_law_${slotIndex}`,
        resonanceName: label,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【${label}】伪破壁震盾斩击${primaryTarget.name} ${dealt}并触发破盾连锁`,
      });
      const lowestTwo = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, 2);
      for (const lowest of lowestTwo) {
        ctx.actions.grantShield(owner, lowest, Math.max(1, Math.floor(lowest.maxHp * 0.075)), {
          source: 'dao_resonance',
          resonanceId: `custom_law_${slotIndex}`,
          resonanceName: `${label}·汲盾`,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (sh) => `【${label}】汲盾反哺为${lowest.name}凝盾 +${sh}`,
        });
      }
      ctx.dispatchNested('on_shield_break', { actor: owner, target: primaryTarget, chainFrom: label });
      return true;
    }

    if (law.effect === 'summon_shade') {
      const shade = ctx.actions.spawnExtraShade?.(owner);
      if (!shade) return false;
      ctx.state.log.push(`【${label}】${owner.name}当场唤出分身${shade.name}入阵！`);
      return true;
    }

    return false;
  };

  let fired = false;
  for (let i = 0; i < repeatTimes; i += 1) {
    if (runOnce()) fired = true;
  }
  if (!fired) return false;
  // 实际触发后再结算槽 0 限次、以血换威自扣与劫火同焚碎盾，防止空触发白扣血/锁槽！
  if (slotIndex === 0 && !hasOverclock) {
    (owner.t3State ??= {})[`cl0_t${ctx.state.turn}`] = 1;
  }
  if (mod.selfHpCostPct && owner.hp > 1) {
    const cost = Math.max(1, Math.floor(owner.hp * mod.selfHpCostPct));
    owner.hp = Math.max(1, owner.hp - cost);
  }
  if (mod.id === 'corrupted_shatter') {
    // 劫火同焚每回合限自碎 1 次（防多槽 1 回合连环自爆 FTK 秒杀每日天劫与十重劫主！）
    const shatterKey = `corr_shatter_t${ctx.state.turn}`;
    const leader = allies[0]!;
    if (!leader.t3State?.[shatterKey]) {
      const shatterTarget =
        owner.shield > 0
          ? owner
          : allies
              .filter((a) => a.shield > 0)
              .sort((a, b) => b.shield - a.shield)[0];
      if (shatterTarget && shatterTarget.shield > 0) {
        (leader.t3State ??= {})[shatterKey] = 1;
        const shattered = Math.max(1, Math.floor(shatterTarget.shield * 0.35));
        shatterTarget.shield = Math.max(0, shatterTarget.shield - shattered);
        const blastTarget = ctx.foes.filter((f) => isLiving(f)).sort((a, b) => a.hp - b.hp)[0];
        if (blastTarget) {
          const shatterDmg = Math.max(1, Math.floor(owner.atk * 0.28 * effectiveScale));
          ctx.actions.dealRuleDamage(owner, blastTarget, shatterDmg, {
            source: 'dao_resonance',
            bypassShield: true,
            resonanceId: `custom_law_${slotIndex}_shatter`,
            resonanceName: `${label}·劫火碎盾`,
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (dealt) => `【${label}·劫火碎盾】自碎护盾灼烧${blastTarget.name} ${dealt}`,
          });
        }
        ctx.dispatchNested('on_ally_shield_break', { actor: shatterTarget, chainFrom: `${label}·劫火碎盾` });
      }
    }
  }
  // 心魔剥离律：倒果为因（额外伪造广播 1 次「挂异常」事件强行接续闭环！）
  if (mod.id === 'reverse_cause') {
    const liveFoe = ctx.foes.find((f) => isLiving(f));
    if (liveFoe) {
      ctx.dispatchNested('on_dot_apply', { actor: owner, target: liveFoe, chainFrom: `${label}·倒果为因` });
    }
  }
  // 隐藏牌型【太极闭环】：每回合首次 2 段以上连携，本命法宝无视冷却自动免费追击 1 次！
  if (fired && hands.includes('taiji_loop') && ctx.chainDepth >= 2 && ctx.state.natalArtifact) {
    const taijiKey = `taiji_t${ctx.state.turn}`;
    const leader = allies[0]!;
    if (!leader.t3State?.[taijiKey]) {
      (leader.t3State ??= {})[taijiKey] = 1;
      const foe = ctx.foes.filter((f) => isLiving(f)).sort((a, b) => a.hp - b.hp)[0];
      if (foe) {
        const artDmg = Math.max(1, Math.floor(owner.atk * 0.45));
        ctx.actions.dealRuleDamage(owner, foe, artDmg, {
          source: 'dao_resonance',
          bypassShield: true,
          resonanceId: 'topology_taiji_loop',
          resonanceName: `太极闭环·${ctx.state.natalArtifact.name}`,
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `☯ 【太极闭环·器灵合道】${ctx.state.natalArtifact!.name}自动共鸣穿斩${foe.name} ${dealt}！`,
        });
      }
    }
  }
  return fired;
}

let customHooksInstalled = false;

export function ensureCustomLawCombatHooks(): void {
  if (customHooksInstalled) return;
  customHooksInstalled = true;

  addBattleCreateHook(
    'builtin_custom_causal_laws',
    (battle) => {
      const leader = battle.player.units.find((u) => !u.shadeOf);
      if (!leader) return;
      const laws = readUnitCustomLaws(leader);
      if (laws.length) {
        battle.log.push(`【自编因果法阵生效】${laws.map((l) => formatCustomLaw(l)).join(' ｜ ')}`);
      }
      const handsCsv = leader.t3State?.[TOPOLOGY_HANDS_KEY];
      if (typeof handsCsv === 'string' && handsCsv) {
        const hands = handsCsv.split(',').filter(Boolean) as TopologyHandId[];
        battle.topologyHands = hands;
        if (hands.includes('infinity_loops')) {
          battle.playerMaxChainDepth = 4;
        }
        if (hands.includes('flawless_circuit')) {
          for (const u of battle.player.units) {
            if (!u.shadeOf) u.qi = Math.min(u.maxQi, u.qi + 18);
          }
        }
        const names = hands.map((id) => `【${TOPOLOGY_HAND_DEFS[id]?.name ?? id}】`).join(' · ');
        battle.log.push(`✦ 因果拓扑共鸣点火：${names}！`);
      }
    },
    27,
  );

  for (let slot = 0; slot < MAX_CUSTOM_LAWS; slot += 1) {
    registerBusRule({
      id: `custom_law_slot_${slot}`,
      source: 'dao_resonance',
      name: `自编法阵 ${slot + 1}`,
      priority: 40 + slot,
      perUnitTurnLimit: slot === 0 ? 2 : 1,
      triggers: ALL_CAUSE_TRIGGERS,
      run(owner, ctx) {
        return executeCustomLaw(slot, owner, ctx);
      },
    });
  }
}

ensureCustomLawCombatHooks();
