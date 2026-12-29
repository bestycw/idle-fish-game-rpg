import type { PlayerState, UnitRuntime } from '../shared/types.js';
import { getSoulAspectDef, normalizeSoulAspects, type SoulAspectArchetype } from '../character/soulAspects.js';
import { equippedItems } from '../equipment/bonuses.js';
import { registerBusRule, scaleChainValue, type RuleBusContext, type RuleTrigger } from '../combat/ruleBus.js';
import { isLiving } from '../combat/lifecycle.js';
import { isAdjacent } from '../formation/grid.js';
import { addBattleCreateHook } from '../plugins/lifecycleHooks.js';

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
  | 'on_turn_end';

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

export type CausalModifierId = 'none' | 'pierce' | 'cross' | 'aoe' | 'blood_pact' | 'echo_twice';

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
  return (player.wins ?? 0) >= 3 || (player.chapterCleared ?? 0) >= 1 ? 3 : 2;
}

const hasAnyTrait = (p: PlayerState) =>
  Boolean(p.twin?.hasTwin || (p.twin?.learned?.length ?? 0) > 0 || (p.twin?.arts?.length ?? 0) > 0);

export const CAUSAL_CAUSES: readonly CausalCauseDef[] = [
  {
    id: 'on_crit',
    name: '暴击时',
    eventLabel: '暴击',
    blurb: '任意己方打出暴击命中时',
    isUnlocked: () => true,
  },
  {
    id: 'on_dot_apply',
    name: '挂异常时',
    eventLabel: '施加流血/毒/火',
    blurb: '成功对敌方施加流血、剧毒或灼烧时',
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
    id: 'on_ally_shield_break',
    name: '己盾碎时',
    eventLabel: '己方盾碎',
    blurb: '任意己方护盾归零碎裂时',
    isUnlocked: () => true,
  },
  {
    id: 'on_unit_kill',
    name: '击杀时',
    eventLabel: '击杀敌人',
    blurb: '任意己方击杀敌方单位时',
    unlockHint: '累计获胜 1 场解锁',
    isUnlocked: (p) => (p.wins ?? 0) >= 1 || (p.chapterCleared ?? 0) >= 1,
  },
  {
    id: 'on_shadow_vanish',
    name: '分身散时',
    eventLabel: '分身消散',
    blurb: '己方分身消散或被击杀时',
    unlockHint: '领悟万物赋予或获胜 2 场解锁',
    isUnlocked: (p) => hasAnyTrait(p) || (p.wins ?? 0) >= 2,
  },
  {
    id: 'on_pursuit',
    name: '追击合击时',
    eventLabel: '追击合击',
    blurb: '触发邻格/同列追击或合击时',
    unlockHint: '领悟万物赋予或获胜 2 场解锁',
    isUnlocked: (p) => hasAnyTrait(p) || (p.wins ?? 0) >= 2,
  },
  {
    id: 'on_turn_end',
    name: '回合末时',
    eventLabel: '回合结算',
    blurb: '禁忌零件：每回合结束时必然触发一次终结结算',
    unlockHint: '破劫 2 重或获胜 5 场解锁',
    isUnlocked: (p) => (p.chapterCleared ?? 0) >= 2 || (p.wins ?? 0) >= 5,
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
    id: 'apply_poison',
    name: '叠剧毒',
    blurb: '对最高血敌挂 1 层剧毒（2回合）并造成 20% 攻伤害',
    emits: ['on_dot_apply'],
    offensive: true,
    isUnlocked: () => true,
  },
  {
    id: 'detonate_dot',
    name: '引爆异常',
    blurb: '若敌方 ≥2 层流血/毒/灼烧，耗 2 层造成 78% 攻爆发伤',
    emits: ['on_shield_break', 'on_unit_kill'],
    offensive: true,
    isUnlocked: () => true,
  },
  {
    id: 'detonate_all_dots',
    name: '万蚀同爆',
    blurb: '禁忌零件：引爆敌全体全部异常层数，每层轰出 32% 攻穿盾真伤',
    emits: ['on_shield_break', 'on_unit_kill'],
    offensive: true,
    unlockHint: '破劫 2 重或获胜 6 场解锁',
    isUnlocked: (p) => (p.chapterCleared ?? 0) >= 2 || (p.wins ?? 0) >= 6,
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
    id: 'shield_to_blast',
    name: '盾爆天劫',
    blurb: '禁忌零件：消耗自身 30% 护盾化作 180% 盾值穿盾真伤（无盾则斩 35% 攻）',
    emits: ['on_shield_break', 'on_unit_kill'],
    offensive: true,
    unlockHint: '破劫 1 重或获胜 5 场解锁',
    isUnlocked: (p) => (p.chapterCleared ?? 0) >= 1 || (p.wins ?? 0) >= 5,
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
    id: 'trigger_break',
    name: '伪破壁',
    blurb: '造成 28% 攻伤害并强制触发全队「破敌盾」连锁事件',
    emits: ['on_shield_break'],
    offensive: true,
    unlockHint: '获胜 1 场或通关首区解锁',
    isUnlocked: (p) => (p.wins ?? 0) >= 1 || (p.chapterCleared ?? 0) >= 1,
  },
  {
    id: 'summon_shade',
    name: '唤影分身',
    blurb: '若己方有空位，当场召 1 道分身入阵（散时可再触分身散）',
    emits: ['on_shadow_vanish'],
    offensive: false,
    unlockHint: '领悟万物赋予或获胜 2 场解锁',
    isUnlocked: (p) => hasAnyTrait(p) || (p.wins ?? 0) >= 2,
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
    id: 'pierce',
    name: '穿盾破壁',
    blurb: '无视护盾直接扣血（倍率 ×85%）',
    scale: 0.85,
    pierce: true,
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
    id: 'aoe',
    name: '全体扩散',
    blurb: '波及敌方全体目标（倍率 ×48%）',
    scale: 0.48,
    scope: 'aoe',
    unlockHint: '获胜 2 场解锁',
    isUnlocked: (p) => (p.wins ?? 0) >= 2 || (p.chapterCleared ?? 0) >= 1,
  },
  {
    id: 'blood_pact',
    name: '以血换威',
    blurb: '自扣 5% 当前血，效果/伤害倍率暴涨至 ×145%',
    scale: 1.45,
    selfHpCostPct: 0.05,
    scope: 'single',
    unlockHint: '获胜 3 场解锁',
    isUnlocked: (p) => (p.wins ?? 0) >= 3 || (p.chapterCleared ?? 0) >= 2,
  },
  {
    id: 'echo_twice',
    name: '双生回响',
    blurb: '禁忌律：倍率缩至 ×62%，但连续释放 2 次（双倍叠层与接力！）',
    scale: 0.62,
    scope: 'single',
    unlockHint: '破劫 3 重或获胜 8 场解锁',
    isUnlocked: (p) => (p.chapterCleared ?? 0) >= 3 || (p.wins ?? 0) >= 8,
  },
];

export const CAUSAL_CAUSE_MAP = new Map<CausalCauseId, CausalCauseDef>(CAUSAL_CAUSES.map((c) => [c.id, c]));
export const CAUSAL_EFFECT_MAP = new Map<CausalEffectId, CausalEffectDef>(CAUSAL_EFFECTS.map((e) => [e.id, e]));
export const CAUSAL_MODIFIER_MAP = new Map<CausalModifierId, CausalModifierDef>(CAUSAL_MODIFIERS.map((m) => [m.id, m]));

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
  if (!causeDef.isUnlocked(player) || !effectDef.isUnlocked(player) || !modDef.isUnlocked(player)) {
    return { ok: false, state: player, message: '所选零件尚未解锁。' };
  }
  const cur = normalizeCustomLaws(player.customLaws);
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

export interface CausalGraphAnalysis {
  nodes: CausalGraphNode[];
  edges: CausalGraphEdge[];
  /** 是否存在闭环反馈（如 A→B→A，或 A→B→C→A） */
  hasClosedLoop: boolean;
  /** 最长因果连招路径（节点标签序列） */
  longestChain: string[];
  /** 未闭合的孤立产出提示（纯拓扑发现，零枚举） */
  danglingEmits: CausalCauseId[];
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
    nodes.push({
      id: `law:${idx}`,
      kind: 'custom_law',
      label: `法阵${idx + 1} ${formatCustomLaw(law)}`,
      listens: [law.cause],
      emits: [...(eDef?.emits ?? [])],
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

  // DFS 寻找是否存在闭环（永动机）与最长简单链路（深度上限 5）
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  let hasClosedLoop = false;
  let longestIds: string[] = [];

  function dfs(curId: string, path: string[]) {
    if (path.length > longestIds.length) longestIds = [...path];
    if (path.length >= 5) return;
    for (const nxt of adj.get(curId) ?? []) {
      if (path.includes(nxt)) {
        if (path.length >= 2) hasClosedLoop = true;
        continue;
      }
      dfs(nxt, [...path, nxt]);
    }
  }
  for (const n of nodes) {
    if ((adj.get(n.id)?.length ?? 0) > 0) dfs(n.id, [n.id]);
  }

  const danglingEmits = [...emittedSet].filter((ev) => !listenedSet.has(ev));

  return {
    nodes,
    edges,
    hasClosedLoop,
    longestChain: longestIds.map((id) => nodeMap.get(id)?.label ?? id),
    danglingEmits,
  };
}

// ─── 3. 零枚举实战解释器（3 个通用法阵槽，实时执行任意 因 × 果 × 律） ────────────────────

const CUSTOM_LAWS_KEY = 'customLawsJson';

export function stampCustomLawsOnParty(player: PlayerState, units: UnitRuntime[]): void {
  const laws = normalizeCustomLaws(player.customLaws).filter((l) => l.enabled !== false);
  if (!laws.length) return;
  const raw = JSON.stringify(laws);
  for (const u of units) {
    u.t3State = { ...(u.t3State ?? {}), [CUSTOM_LAWS_KEY]: raw };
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

const ALL_CAUSE_TRIGGERS: readonly RuleTrigger[] = CAUSAL_CAUSES.map((c) => c.id);
const SELF_TRIGGER_SET = new Set<RuleTrigger>([
  'on_crit',
  'on_overheal',
  'on_ally_shield_break',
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
  if (!law || law.enabled === false || law.cause !== ctx.trigger) return false;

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
    (owner.t3State ??= {})[turnKey] = 1;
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
  const effectiveScale = mod.scale * chainBoost * pactBoost * primordialBoost * synergyBoost * realmBoost * natalBoost;
  const repeatTimes = (mod.id === 'echo_twice' ? 2 : 1) + (slotIndex === 0 && primordialEcho ? 1 : 0);
  const label = `自编法阵${slotIndex + 1}·${CAUSAL_EFFECT_MAP.get(law.effect)?.name ?? law.effect}`;

  // 律：以血换威
  if (mod.selfHpCostPct && owner.hp > 1) {
    const cost = Math.max(1, Math.floor(owner.hp * mod.selfHpCostPct));
    owner.hp = Math.max(1, owner.hp - cost);
  }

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
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.55 * effectiveScale), ctx.chainDepth);
      let any = false;
      for (const foe of pickOffensiveTargets()) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          bypassShield: Boolean(mod.pierce),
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
      return any;
    }

    if (law.effect === 'apply_bleed' || law.effect === 'apply_poison') {
      const statusId = law.effect === 'apply_bleed' ? 'bleed' : 'poison';
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.2 * effectiveScale), ctx.chainDepth);
      let any = false;
      for (const foe of pickOffensiveTargets()) {
        ctx.actions.applyStatus(owner, foe, statusId, 2, { layers: 1, value: 0.04 });
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          bypassShield: Boolean(mod.pierce),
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
              (s.layers ?? 1) >= 2,
          ),
        ) ?? null;
      if (!dotTarget) return false;
      const dot = dotTarget.statuses.find(
        (s) =>
          (s.statusId === 'bleed' || s.statusId === 'poison' || s.statusId === 'burn') &&
          (s.layers ?? 1) >= 2,
      )!;
      const nextLayers = (dot.layers ?? 2) - 2;
      if (nextLayers <= 0) dotTarget.statuses = dotTarget.statuses.filter((s) => s !== dot);
      else dot.layers = nextLayers;

      const dmg = scaleChainValue(Math.floor(owner.atk * 0.78 * effectiveScale), ctx.chainDepth);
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
          bypassShield: Boolean(mod.pierce),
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
      return any;
    }

    if (law.effect === 'detonate_all_dots') {
      let any = false;
      for (const foe of liveFoes) {
        const dots = foe.statuses.filter(
          (s) => s.statusId === 'bleed' || s.statusId === 'poison' || s.statusId === 'burn',
        );
        const totalLayers = dots.reduce((sum, s) => sum + Math.max(1, s.layers ?? 1), 0);
        if (totalLayers <= 0) continue;
        foe.statuses = foe.statuses.filter(
          (s) => s.statusId !== 'bleed' && s.statusId !== 'poison' && s.statusId !== 'burn',
        );
        const dmg = scaleChainValue(Math.floor(owner.atk * 0.32 * totalLayers * effectiveScale), ctx.chainDepth);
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
      return any;
    }

    if (law.effect === 'shield_to_blast') {
      const spend = Math.floor(owner.shield * 0.3);
      owner.shield = Math.max(0, owner.shield - spend);
      const raw = spend > 0 ? Math.floor(spend * 1.8 * effectiveScale) : Math.floor(owner.atk * 0.35 * effectiveScale);
      const dmg = scaleChainValue(Math.max(1, raw), ctx.chainDepth);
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
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.28 * effectiveScale), ctx.chainDepth);
      ctx.actions.dealRuleDamage(owner, primaryTarget, dmg, {
        source: 'dao_resonance',
        bypassShield: true,
        resonanceId: `custom_law_${slotIndex}`,
        resonanceName: label,
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【${label}】伪破壁斩击${primaryTarget.name} ${dealt}并触发破盾连锁`,
      });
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
      if (!laws.length) return;
      battle.log.push(`【自编因果法阵生效】${laws.map((l) => formatCustomLaw(l)).join(' ｜ ')}`);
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
