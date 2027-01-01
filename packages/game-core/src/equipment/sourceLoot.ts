import { EQUIP_SLOTS, type Equipment, type EquipSlot, type PlayerState, type Rarity, type Rng } from '../shared/types.js';
import { getProgress } from '../character/growth.js';
import { getGearDungeon, itemLevelForGearTier } from '../dungeon/gearDungeons.js';
import { getLineForGearDungeonId } from '../dungeon/gearDungeonLines.js';
import { gearDungeonScaleChapterCleared } from '../chapter/powerSpine.js';
import { isContentUnlocked } from '../chapter/progress.js';
import { generateEquipment, type GenerateEquipmentOptions } from './generate.js';
import { equipmentDisplayName } from './displayName.js';
import { getT3Def, listRandomT3ForSlot, listT3ForSlot } from './catalog/t3.js';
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

/** 按名称识别命名装备：基础特色、高阶器纹、困难与险境专属。 */
export function namedGearFor(item: Pick<Equipment, 'name'>) {
  return SIGNATURE_GEAR.find(entry => entry.name === item.name)
    ?? ADVANCED_SIGNATURE_GEAR.find(entry => entry.name === item.name)
    ?? [...REGION_EXCLUSIVE_GEAR, ...HARD_EXCLUSIVE_GEAR].find(entry => entry.name === item.name);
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

/** 只由来源与难度决定；不读取玩家目标。非猎装来源保持原生成路径。 */
export function generateSourceDrop(dungeonId: string, rng: Rng, opts: GenerateEquipmentOptions, rollEffect: boolean | Rng = true, forcedSlot?: EquipSlot): Equipment {
  const gear = getGearDungeon(dungeonId);
  if (!gear) return generateEquipment(rng, undefined, opts);
  const pool = signatureGearForDungeon(dungeonId).filter(x=>!forcedSlot || x.slot===forcedSlot);
  const total = naturalSignatureChance(dungeonId);
  if (pool.length && rng.next() < total) {
    // 保留原先“先入池、再选件”的两次抽取，基础来源的种子路径不变；若调用方传入高品权重（如一煞以上魔主排除白/绿装），绝不强降绿装
    let roll = rng.next() * total;
    const selected = pool.find(def => { roll -= def.chance; return roll < 0; }) ?? pool[pool.length - 1]!;
    const explicitHighWeights =
      Boolean(opts.rarityWeights) &&
      (opts.rarityWeights!.common ?? 0) === 0 &&
      (opts.rarityWeights!.uncommon ?? 0) === 0;
    const pureEpicOrHigher = explicitHighWeights && (opts.rarityWeights!.rare ?? 0) === 0;
    const useHigherTier = gear.tier !== 'normal' || explicitHighWeights;
    return generateSignature(rng, selected.id, {
      ...opts, rarityWeights: opts.rarityWeights ?? resolveGearRarityWeights(gear),
    }, useHigherTier, selected.hardExclusive && !pureEpicOrHigher ? 'rare' : undefined, rollEffect);
  }
  const profile = getSourceDropProfile(dungeonId);
  let setIdWeights = opts.setIdWeights;
  if (profile?.preferredSetId && opts.setIdWeights?.length) {
    // 本线套装占 75%：按其余套装权重之和的 3 倍计算，各难度底数不同也保持一致。
    const others = opts.setIdWeights.filter(entry => entry.weight > 0 && entry.id !== profile.preferredSetId).length;
    setIdWeights = opts.setIdWeights.filter(entry => entry.weight > 0).map(entry => ({
      id: entry.id, weight: entry.id === profile.preferredSetId ? others * 3 : 1,
    }));
  }
  return generateEquipment(rng, forcedSlot ?? sourceSlot(rng, profile), {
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
    return { ok: false, state, message: `装备碎片不足或库存异常（需要${cost}）。` };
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
  epic: { label: '史诗精锻', fragments: 60, gold: 2400, minRealmTier: 2, rarity: 'epic' as const },
  legendary: { label: '传说心愿神锻', fragments: 180, gold: 10000, minRealmTier: 4, rarity: 'legendary' as const },
} as const;

export type MasterForgeTier = keyof typeof MASTER_FORGE_TIERS;

/** 中后期高阶碎片与灵石水槽：在 6 核心槽位按当前最高可穿戴装等定向锻造史诗或传说器纹装备 */
export function forgeMasterEquipment(
  state: PlayerState,
  slot: EquipSlot,
  tier: MasterForgeTier,
  desiredT3Id?: string,
): { ok: boolean; state: PlayerState; item?: Equipment; message: string } {
  if (state.battleSession) return { ok: false, state, message: '请先完成战斗与结算，再来神锻。' };
  if (!CORE_EQUIP_SLOTS.includes(slot)) return { ok: false, state, message: '高阶神锻仅支持 6 核心槽位。' };
  const cfg = MASTER_FORGE_TIERS[tier];
  const hero = getProgress(state, 'hero');
  if (hero.breakthroughTier < cfg.minRealmTier && (state.chapterCleared ?? 0) < cfg.minRealmTier) {
    return { ok: false, state, message: `需达到对应大境（${tier === 'legendary' ? '金丹境' : '开光境'}）方可开启${cfg.label}。` };
  }
  const haveFrag = state.equipmentFragments ?? 0;
  if (haveFrag < cfg.fragments) {
    return { ok: false, state, message: `装备碎片不足（${haveFrag}/${cfg.fragments}）。` };
  }
  if (state.gold < cfg.gold) {
    return { ok: false, state, message: `灵石不足（${state.gold}/${cfg.gold}）。` };
  }
  const band = wearBandFromRealm(hero.breakthroughTier);
  const itemLevel = Math.min(100, Math.max(20, (band + 1) * 20));
  const rng = createRng(state.seed * 41 + state.inventory.length * 19 + (tier === 'legendary' ? 997 : 311));
  const validT3Pool = listRandomT3ForSlot(slot);
  const chosenT3 =
    desiredT3Id && validT3Pool.some((d) => d.id === desiredT3Id)
      ? desiredT3Id
      : validT3Pool.length > 0
        ? rng.pick(validT3Pool).id
        : undefined;
  const base = generateEquipment(rng, slot, {
    rarity: cfg.rarity,
    itemLevel,
    setIdChance: tier === 'legendary' ? 0.9 : 0.55,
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
      inventory: [...state.inventory, item],
      equipmentFragments: haveFrag - cfg.fragments,
      gold: state.gold - cfg.gold,
      seed: state.seed + 1,
    },
    item,
    message: `✦ ${cfg.label}成器：【${equipmentDisplayName(item)}】（装等 ${item.itemLevel}${chosenT3 ? ` · 器纹「${getT3Def(chosenT3)?.name ?? chosenT3}」` : ''}）！`,
  };
}
