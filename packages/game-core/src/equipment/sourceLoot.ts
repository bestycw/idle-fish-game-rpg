import { EQUIP_SLOTS, type Equipment, type EquipSlot, type PlayerState, type Rarity, type Rng } from '../shared/types.js';
import { getProgress } from '../character/growth.js';
import { tierForLevel } from '../character/realmLadder.js';
import { getGearDungeon, itemLevelForGearTier } from '../dungeon/gearDungeons.js';
import { getLineForGearDungeonId } from '../dungeon/gearDungeonLines.js';
import { gearDungeonScaleChapterCleared } from '../chapter/powerSpine.js';
import { isContentUnlocked } from '../chapter/progress.js';
import { generateEquipment, type GenerateEquipmentOptions } from './generate.js';
import { equipmentDisplayName } from './displayName.js';
import { getT3Def, listRandomT3ForSlot, listT3ForSlot } from './catalog/t3.js';
import { itemLevelRangeForEffectiveTier } from './catalog/rarity.js';
import { CORE_EQUIP_SLOTS } from './coreSlots.js';
import { wearBandFromRealm } from './wear.js';
import { getSetDef } from './sets.js';
import { createRng } from '../shared/rng.js';
import { resolveGearRarityWeights } from '../dungeon/gearRarityByTier.js';
import { ADVANCED_SIGNATURE_GEAR, ADVANCED_SOURCE_POOLS, getAdvancedGear } from './advancedGear.js';
import { findExclusiveGear, HARD_EXCLUSIVE_CHANCE, HARD_EXCLUSIVE_GEAR, hardExclusiveGear, REGION_EXCLUSIVE_GEAR } from './sourceExclusives.js';
import { rollSignatureEffect, signatureEffectDescription } from './signatureRoll.js';

export const SIGNATURE_GEAR = [
  { id: 'shield_breath', name: '盾鸣·破盾息', dungeonId: 'gear_break_wall', slot: 'weapon', effectId: 'fx_shield_qi', hint: '破盾后回气，适合破盾伙伴；无盾敌人收益较低。' },
  { id: 'first_barrier', name: '盾鸣·先手结界', dungeonId: 'gear_break_wall', slot: 'chest', effectId: 'fx_start_shield', hint: '开场获得护盾，保护脆弱成员；不增加输出。' },
  { id: 'bleeding_edge', name: '落鸦·噬血锋', dungeonId: 'gear_arrow_lane', slot: 'weapon', effectId: 'fx_crit_bleed', hint: '暴击附加流血，需要暴击搭配。' },
  { id: 'splash_edge', name: '落鸦·震荡', dungeonId: 'gear_arrow_lane', slot: 'weapon', effectId: 'fx_splash', hint: '普攻或单体命中概率溅射上下左右邻格；孤立目标不会触发，群攻主击不触发。' },
  { id: 'cleanse_charm', name: '林蹊·净疗', dungeonId: 'gear_raider_trail', slot: 'trinket1', effectId: 'fx_heal_cleanse', hint: '治疗概率净化异常，需要治疗伙伴。' },
  { id: 'energy_charm', name: '林蹊·引气', dungeonId: 'gear_raider_trail', slot: 'trinket1', effectId: 'fx_qi_share', hint: '技能后概率为上下左右邻格的存活伙伴回气，不包括斜角；需要配合站位。' },
  { id: 'cinder_lock', name: '油火·封生刃', dungeonId: 'gear_oil_well', slot: 'weapon', effectId: 'fx_skill_heal_block', hint: '仅造成伤害的技能命中概率禁疗，普通攻击不触发；适合攻击正在被治疗的目标，无治疗敌人收益低。' },
  { id: 'cinder_soul', name: '油火·夺焰', dungeonId: 'gear_oil_well', slot: 'weapon', effectId: 'fx_soul_rip', hint: '击杀回气，用医士或杂兵带动连续出手；无法击杀时不会触发。' },
  { id: 'shield_erode', name: '叠盾·蚀界', dungeonId: 'gear_shield_vault', slot: 'weapon', effectId: 'fx_purge_hit', hint: '命中驱散护盾，每回合一次；抗驱散护盾只移除一部分。' },
  { id: 'shield_rebound', name: '叠盾·应激甲', dungeonId: 'gear_shield_vault', slot: 'chest', effectId: 'fx_hit_shield', hint: '受击概率护盾，适合承伤成员；无人攻击时不会触发。' },
] as const satisfies readonly { id: string; name: string; dungeonId: string; slot: EquipSlot; effectId: string; hint: string }[];

/** 每件装备进入来源特色池的总概率；池内随机，不指定某件。 */
export const NATURAL_SIGNATURE_CHANCE = 0.16;
export const SET_FORGE_COST = 12;
export const SIGNATURE_FORGE_COST = 16;

export type SourceDropProfile = {
  label: string;
  preferredSlots: readonly EquipSlot[];
  preferredSetId?: string;
};

/** 所有难度继承副本线倾向；仍保留全十二槽和其他套装的机会。 */
export const SOURCE_DROP_PROFILES: Record<string, SourceDropProfile> = {
  line_wall: { label: '武器、盾与护甲 · 铁壁倾向', preferredSlots: ['weapon', 'offhand', 'head', 'chest'], preferredSetId: 'set_tiebi' },
  line_archer: { label: '武器、手套与项链 · 破军倾向', preferredSlots: ['weapon', 'hands', 'neck'], preferredSetId: 'set_pojun' },
  line_raider: { label: '鞋、护甲与饰品 · 济世倾向', preferredSlots: ['feet', 'chest', 'trinket1', 'trinket2'], preferredSetId: 'set_jishi' },
  line_spirit: { label: '法器、项链与戒指 · 济世倾向', preferredSlots: ['weapon', 'neck', 'ring1', 'ring2'], preferredSetId: 'set_jishi' },
  line_oil: { label: '武器、手套与戒指 · 破军倾向', preferredSlots: ['weapon', 'hands', 'ring1'], preferredSetId: 'set_pojun' },
  line_shield: { label: '盾、护甲与饰品 · 铁壁倾向', preferredSlots: ['offhand', 'head', 'chest', 'trinket2'], preferredSetId: 'set_tiebi' },
  line_chaos: { label: '项链与饰品 · 锁心倾向', preferredSlots: ['neck', 'trinket1', 'trinket2'], preferredSetId: 'set_suoxin' },
  line_warden: { label: '全槽位随机 · 对症特技池', preferredSlots: [] },
};

export function getSourceDropProfile(dungeonId: string): SourceDropProfile | undefined {
  const line = getLineForGearDungeonId(dungeonId);
  return line ? SOURCE_DROP_PROFILES[line.id] : undefined;
}

function baseSignatureGearForDungeon(dungeonId: string) {
  const line = getLineForGearDungeonId(dungeonId);
  const sourceId = line?.tiers.normal ?? dungeonId;
  return SIGNATURE_GEAR.filter(def => def.dungeonId === sourceId);
}

/** 每件概率；高阶、困难专属和基础不一定等权，所有展示与抽取都读取这里。 */
export function sourceSignatureDropProfile(dungeonId: string) {
  const base = baseSignatureGearForDungeon(dungeonId);
  const advanced = ADVANCED_SOURCE_POOLS[dungeonId];
  const hard = getGearDungeon(dungeonId)?.tier === 'hard' ? hardExclusiveGear(dungeonId) : undefined;
  const total = base.length ? NATURAL_SIGNATURE_CHANCE : (advanced?.chance ?? 0) + (hard ? HARD_EXCLUSIVE_CHANCE : 0);
  const advancedChance = advanced?.chance ?? 0;
  return [
    ...base.map(def => ({ ...def, advanced: false, hardExclusive: false, chance: (total - advancedChance) / base.length })),
    ...(advanced?.ids ?? []).map(id => ({ ...getAdvancedGear(id)!, advanced: true, hardExclusive: false,
      chance: advancedChance / advanced!.ids.length })),
    ...(hard ? [{ ...hard, advanced: false, hardExclusive: true, chance: HARD_EXCLUSIVE_CHANCE }] : []),
  ].filter(def => def.chance > 0);
}

export function signatureGearForDungeon(dungeonId: string) {
  return sourceSignatureDropProfile(dungeonId);
}

export function naturalSignatureChance(dungeonId: string): number {
  return getGearDungeon(dungeonId) ? sourceSignatureDropProfile(dungeonId).reduce((sum, def) => sum + def.chance, 0) : 0;
}

/** 按名称（或高阶神锻对应槽位+器纹）识别命名装备：基础特色、高阶器纹、困难与险境专属。 */
export function namedGearFor(item: Pick<Equipment, 'name'> & Partial<Pick<Equipment, 'effectAffixId' | 'slot'>>) {
  return SIGNATURE_GEAR.find(entry => entry.name === item.name)
    ?? ADVANCED_SIGNATURE_GEAR.find(entry => entry.name === item.name)
    ?? [...REGION_EXCLUSIVE_GEAR, ...HARD_EXCLUSIVE_GEAR].find(entry => entry.name === item.name)
    ?? (item.effectAffixId && item.slot
      ? ADVANCED_SIGNATURE_GEAR.find(entry => entry.effectId === item.effectAffixId && entry.slot === item.slot)
      : undefined);
}
export function isNamedGear(item: Pick<Equipment, 'name'>): boolean {
  return Boolean(namedGearFor(item));
}

export function recordNamedLoot(state: PlayerState, items: Equipment[]): string[] | undefined {
  const known = new Set(state.discoveredNamedGearIds ?? []);
  for (const item of state.discoveredNamedGearIds ? [] : state.inventory) {
    const def = namedGearFor(item);
    if (def) known.add(def.id);
  }
  for (const item of items) {
    const def = namedGearFor(item);
    if (!def || known.has(def.id)) continue;
    known.add(def.id);
    item.firstNamedDrop = true;
  }
  return [...known];
}

/** 生成命名装备：基础特色、高阶器纹、困难与险境专属共用。 */
export function generateSignature(rng: Rng, id: string, opts: GenerateEquipmentOptions, higherTier = false, rarity?: Rarity, rollEffect: boolean | Rng = false): Equipment {
  const def = SIGNATURE_GEAR.find(entry => entry.id === id) ?? getAdvancedGear(id) ?? findExclusiveGear(id)!;
  if (!listT3ForSlot(def.slot).some(effect => effect.id === def.effectId)) throw new Error('特色装备槽位不合法');
  const base = generateEquipment(rng, def.slot, { ...opts, rarity: rarity ?? (higherTier ? undefined : 'uncommon'), setIdChance: 0, t3IdWeights: undefined });
  const effectRoll = rollEffect ? rollSignatureEffect(def.effectId, rollEffect === true ? rng : rollEffect) : undefined;
  return { ...base, name: def.name, effectAffixId: def.effectId, ...(effectRoll == null ? {} : { effectRoll }) };
}

function sourceSlot(rng: Rng, profile: SourceDropProfile | undefined): EquipSlot {
  if (!profile?.preferredSlots.length) return rng.pick(EQUIP_SLOTS);
  const weight = (slot: EquipSlot) => profile.preferredSlots.includes(slot) ? 3 : 1;
  let roll = rng.next() * EQUIP_SLOTS.reduce((sum, slot) => sum + weight(slot), 0);
  for (const slot of EQUIP_SLOTS) {
    roll -= weight(slot);
    if (roll < 0) return slot;
  }
  return EQUIP_SLOTS[EQUIP_SLOTS.length - 1]!;
}

export interface SourceDropExtras {
  /** 覆盖命名神装自然概率（如魔主 25%/40%，3趟保底传 1.0） */
  signatureChanceOverride?: number;
  /** 仅在未命中命名装时将槽位收束到 6 核心槽（避免先随机槽位把命名池砍剩 1/6！） */
  coreSlotsOnly?: boolean;
  /** 软防歪：主角当前尚未凑齐套装的优先槽位（权重 ×2） */
  missingSetSlots?: readonly EquipSlot[];
  /** 可选：覆盖来源 75% 主倾向套装（如秘境卷 5 镜花幻界→锁心套） */
  preferredSetIdOverride?: string;
}

/** 只由来源与难度决定；可选传入秘境四层金字塔参数（先判命名池再走 6 核槽，避免命名率被强制槽位腰斩）。 */
export function generateSourceDrop(
  dungeonId: string,
  rng: Rng,
  opts: GenerateEquipmentOptions,
  rollEffect: boolean | Rng = true,
  forcedSlot?: EquipSlot,
  extras?: SourceDropExtras,
): Equipment {
  const gear = getGearDungeon(dungeonId);
  if (!gear) return generateEquipment(rng, forcedSlot, opts);
  const pool = signatureGearForDungeon(dungeonId).filter((x) => !forcedSlot || x.slot === forcedSlot);
  const baseTotal = naturalSignatureChance(dungeonId);
  const effectiveChance = extras?.signatureChanceOverride != null ? extras.signatureChanceOverride : baseTotal;
  if (pool.length && effectiveChance > 0 && rng.next() < effectiveChance) {
    // 保留原先“先入池、再选件”的两次抽取；高品权重或秘境魔主绝不强降绿装
    const sumPoolChance = pool.reduce((s, d) => s + d.chance, 0) || pool.length;
    let roll = rng.next() * sumPoolChance;
    const selected = pool.find((def) => {
      roll -= def.chance || 1;
      return roll < 0;
    }) ?? pool[pool.length - 1]!;
    const explicitHighWeights =
      Boolean(opts.rarityWeights) &&
      (opts.rarityWeights!.common ?? 0) === 0 &&
      (opts.rarityWeights!.uncommon ?? 0) === 0;
    const pureEpicOrHigher = explicitHighWeights && (opts.rarityWeights!.rare ?? 0) === 0;
    const useHigherTier = gear.tier !== 'normal' || explicitHighWeights || extras?.signatureChanceOverride != null;
    return generateSignature(
      rng,
      selected.id,
      {
        ...opts,
        rarityWeights: opts.rarityWeights ?? resolveGearRarityWeights(gear),
      },
      useHigherTier,
      selected.hardExclusive && !pureEpicOrHigher ? 'rare' : undefined,
      rollEffect,
    );
  }
  const profile = getSourceDropProfile(dungeonId);
  const defaultFourSets = [
    { id: 'set_pojun', weight: 1 },
    { id: 'set_tiebi', weight: 1 },
    { id: 'set_jishi', weight: 1 },
    { id: 'set_suoxin', weight: 1 },
  ];
  let setIdWeights = opts.setIdWeights;
  const effectivePreferredSetId =
    extras?.preferredSetIdOverride === '__balanced__'
      ? undefined
      : (extras?.preferredSetIdOverride ?? profile?.preferredSetId);
  if (effectivePreferredSetId) {
    const baseWeights = (opts.setIdWeights?.length ? opts.setIdWeights : defaultFourSets).filter((e) => e.weight > 0);
    const others = baseWeights.filter((entry) => entry.id !== effectivePreferredSetId).length;
    setIdWeights = baseWeights.map((entry) => ({
      id: entry.id,
      weight: entry.id === effectivePreferredSetId ? Math.max(1, others * 3) : 1,
    }));
  } else if (extras?.preferredSetIdOverride === '__balanced__') {
    setIdWeights = defaultFourSets;
  }
  let chosenSlot = forcedSlot;
  if (!chosenSlot && extras?.coreSlotsOnly) {
    const missing = new Set(extras.missingSetSlots ?? []);
    const weighted = CORE_EQUIP_SLOTS.map((s) => ({
      slot: s,
      w: (missing.has(s) ? 2 : 1) * (profile?.preferredSlots.includes(s) ? 1.5 : 1),
    }));
    let r = rng.next() * weighted.reduce((sum, x) => sum + x.w, 0);
    for (const entry of weighted) {
      r -= entry.w;
      if (r <= 0) {
        chosenSlot = entry.slot;
        break;
      }
    }
    chosenSlot = chosenSlot ?? CORE_EQUIP_SLOTS[0]!;
  }
  return generateEquipment(rng, chosenSlot ?? sourceSlot(rng, profile), {
    ...opts,
    setIdWeights,
  });
}

export function forgeSourceEquipment(state: PlayerState, dungeonId: string, slot: EquipSlot, target: { signatureId?: string; setId?: string }) {
  if (state.battleSession) return { ok: false, state, message: '请先完成战斗与结算，再来锻造。' };
  const gear = getGearDungeon(dungeonId);
  const signature = SIGNATURE_GEAR.find(entry => entry.id === target.signatureId);
  const valid = gear?.tier === 'normal' && isContentUnlocked(state, 'dungeon', gear.id) &&
    EQUIP_SLOTS.includes(slot) &&
    Boolean(target.signatureId || target.setId) && !(target.signatureId && target.setId) &&
    (!target.signatureId || signature?.dungeonId === dungeonId && signature.slot === slot) &&
    (!target.setId || Boolean(getSetDef(target.setId)));
  if (!valid) return { ok: false, state, message: '请选择已开放来源与合法的套装或特色装备。' };
  const cost = target.signatureId ? SIGNATURE_FORGE_COST : SET_FORGE_COST;
  if (!Number.isSafeInteger(state.equipmentFragments ?? 0) || (state.equipmentFragments ?? 0) < cost)
    return { ok: false, state, message: `器胚碎片不足或库存异常（需要 ${cost}）。` };
  const rng = createRng(state.seed + 7183);
  const opts: GenerateEquipmentOptions = {
    rarity: 'uncommon',
    itemLevel: itemLevelForGearTier(gearDungeonScaleChapterCleared(dungeonId), 0, 'normal'),
    setIdChance: target.setId ? 1 : 0,
    setIdWeights: target.setId ? [{ id: target.setId, weight: 1 }] : undefined,
  };
  const item = target.signatureId ? generateSignature(rng, target.signatureId, opts, false, undefined, true) : generateEquipment(rng, slot, opts);
  return { ok: true, state: {
    ...state, discoveredNamedGearIds: recordNamedLoot(state, [item]),
    inventory: [...state.inventory, item], equipmentFragments: (state.equipmentFragments ?? 0) - cost, seed: state.seed + 1,
  }, message: `锻造完成：${item.name}。底子和副属性仍随机。`, item };
}

export function signatureDescription(id: string, rolled = true) {
  const def = SIGNATURE_GEAR.find(entry => entry.id === id) ?? getAdvancedGear(id) ?? findExclusiveGear(id);
  if (!def) return '';
  const range = rolled ? signatureEffectDescription(def.effectId) : undefined;
  return range ?? getT3Def(def.effectId)?.description ?? def.hint;
}

export const MASTER_FORGE_TIERS = {
  epic: { label: '史诗精锻', fragments: 45, gold: 1200, minRealmTier: 0, rarity: 'epic' as const },
  legendary: { label: '传说心愿神锻', fragments: 150, gold: 8000, minRealmTier: 2, rarity: 'legendary' as const },
} as const;

export type MasterForgeTier = keyof typeof MASTER_FORGE_TIERS;

/** 高阶神锻可选器纹池：严格只含实战有效器纹（剔除旧版场外鸿运/点金/登塔/拆骨），传说神锻开放 5 件高阶命名器纹！ */
export function listMasterForgeT3ForSlot(slot: EquipSlot, tier: MasterForgeTier = 'epic') {
  const allCombat = listT3ForSlot(slot).filter((d) => d.scope === 'combat');
  if (tier === 'legendary') return allCombat;
  return allCombat.filter((d) => !d.sourceOnly);
}

/** 中后期高阶碎片与灵石水槽：在 6 核心槽位按当前最高可穿戴装等定向锻造史诗或传说器纹装备 */
export function forgeMasterEquipment(
  state: PlayerState,
  slot: EquipSlot,
  tier: MasterForgeTier,
  desiredT3Id?: string,
  desiredSetId?: string,
): { ok: boolean; state: PlayerState; item?: Equipment; message: string } {
  if (state.battleSession) return { ok: false, state, message: '请先完成战斗与结算，再来神锻。' };
  if (!CORE_EQUIP_SLOTS.includes(slot)) return { ok: false, state, message: '高阶神锻仅支持 6 核心槽位。' };
  const cfg = MASTER_FORGE_TIERS[tier];
  const hero = getProgress(state, 'hero');
  const effectiveTier = Math.max(hero.breakthroughTier, tierForLevel(hero.level));
  if (effectiveTier < cfg.minRealmTier && (state.chapterCleared ?? 0) < cfg.minRealmTier) {
    return { ok: false, state, message: `需达到对应大境（${tier === 'legendary' ? '开光境 / 破劫二重' : '破劫一重'}）方可开启${cfg.label}。` };
  }
  const haveFrag = state.equipmentFragments ?? 0;
  if (haveFrag < cfg.fragments) {
    return { ok: false, state, message: `器胚碎片不足（${haveFrag}/${cfg.fragments}）。` };
  }
  if (state.gold < cfg.gold) {
    return { ok: false, state, message: `灵石不足（${state.gold}/${cfg.gold}）。` };
  }
  const band = Math.max(wearBandFromRealm(hero.breakthroughTier), wearBandFromRealm(effectiveTier));
  const maxWearable = Math.min(100, (band + 1) * 20);
  const itemLevel = Math.min(maxWearable, Math.max(20, itemLevelRangeForEffectiveTier(effectiveTier).max));
  const rng = createRng(state.seed * 41 + state.inventory.length * 19 + (tier === 'legendary' ? 997 : 311));
  const validT3Pool = listMasterForgeT3ForSlot(slot, tier);
  const chosenT3 =
    desiredT3Id && validT3Pool.some((d) => d.id === desiredT3Id)
      ? desiredT3Id
      : validT3Pool.length > 0
        ? rng.pick(validT3Pool).id
        : undefined;
  const validSetId = desiredSetId && getSetDef(desiredSetId) ? desiredSetId : undefined;
  const base = generateEquipment(rng, slot, {
    rarity: cfg.rarity,
    itemLevel,
    setIdChance: validSetId ? 1 : tier === 'legendary' ? 0.9 : 0.55,
    ...(validSetId ? { setIdWeights: [{ id: validSetId, weight: 1 }] } : {}),
  });
  // 传说心愿神锻确保底子高于史诗精锻（主属性 +20%，副词缀保底 75% 高区间），匹配 3~4 倍造价
  const polishedBaseStats =
    tier === 'legendary'
      ? Object.fromEntries(
          Object.entries(base.baseStats).map(([k, v]) => [k, typeof v === 'number' ? Math.max(1, Math.round(v * 1.2)) : v]),
        )
      : base.baseStats;
  const polishedAffixes =
    tier === 'legendary'
      ? base.affixes.map((a) => {
          if (a.min != null && a.max != null && a.max > a.min) {
            const floor = Math.round(a.min + (a.max - a.min) * 0.72);
            return a.value < floor ? { ...a, value: floor } : a;
          }
          return a;
        })
      : base.affixes;
  const item: Equipment = {
    ...base,
    baseStats: polishedBaseStats,
    affixes: polishedAffixes,
    socketCount: 0,
    ...(chosenT3 ? { effectAffixId: chosenT3 } : {}),
  };
  return {
    ok: true,
    state: {
      ...state,
      discoveredNamedGearIds: recordNamedLoot(state, [item]),
      inventory: [...state.inventory, item],
      equipmentFragments: haveFrag - cfg.fragments,
      gold: state.gold - cfg.gold,
      seed: state.seed + 1,
    },
    item,
    message: `✦ ${cfg.label}成器：【${equipmentDisplayName(item)}】（${item.itemLevel} 阶${chosenT3 ? ` · 器纹「${getT3Def(chosenT3)?.name ?? chosenT3}」` : ''}）！`,
  };
}
