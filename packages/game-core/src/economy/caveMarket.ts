import type { Equipment, EquipSlot, GridSlot, PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { localDayKey } from '../dungeon/dailyClaim.js';
import { generateEquipment } from '../equipment/generate.js';
import { equipmentDisplayName } from '../equipment/displayName.js';
import { CORE_EQUIP_SLOTS, CORE_SLOT_LABELS } from '../equipment/coreSlots.js';
import { getItemCount, transactItems } from '../items/ledger.js';
import { runCaveMarketOfferProviders } from '../plugins/lifecycleHooks.js';
import {
  SOUL_ASPECT_REGISTRY,
  getSoulAspectDef,
  mountSoulAspect,
  normalizeSoulAspects,
  unlockSoulAspect,
} from '../character/soulAspects.js';
import {
  getTreasureProgressionStage,
  grantHeavenlyTreasure,
  HEAVENLY_TREASURE_MAP,
  NATAL_ARTIFACT_FORM_MAP,
  normalizeNatalArtifact,
  rollHeavenlyTreasure,
  switchArtifactForm,
  type NatalArtifactForm,
  type TreasureId,
} from '../equipment/natalArtifact.js';
import {
  formatCustomLaw,
  normalizeCustomLaws,
  setCustomLawAtSlot,
  type CausalCauseId,
  type CausalEffectId,
  type CausalModifierId,
} from '../traits/causalForge.js';
import { ARTS, assignedArts, knowsArt, setArt, type Art } from '../traits/shadows.js';
import {
  LAW_CONVERTER_MAP,
  normalizeActiveLaws,
  type LawConverterId,
} from '../traits/buildSandbox.js';
import { daoFoundationSummary } from '../chapter/daoOpen.js';
import { getProgress, isOwned, tierForLevel } from '../character/growth.js';
import { wearBandFromLevel, wearBandFromRealm } from '../equipment/wear.js';
import { itemLevelRangeForEffectiveTier } from '../equipment/catalog/rarity.js';
import { isPrimaryDaoBranch } from '../chapter/daoOpen.js';
import { getCultivationMetrics, getGameProgression } from '../chapter/progressiveDisclosure.js';
import { resolveCaveMarketShelfSpec } from '../chapter/progressionLadder.js';
import { normalizeFormation } from '../formation/formation.js';
import { realmExpPillFor } from '../reward/expPills.js';

/** 洞府坊市每日刷新递增灵石阶梯（150 → 300 → 600，每日上限 3 次防无限刷） */
export const CAVE_MARKET_REFRESH_GOLD_STEPS = [150, 300, 600] as const;
export const CAVE_MARKET_REFRESH_GOLD = CAVE_MARKET_REFRESH_GOLD_STEPS[0];
export const CAVE_MARKET_MAX_REFRESH_PER_DAY = CAVE_MARKET_REFRESH_GOLD_STEPS.length;

export function caveMarketRefreshCost(refreshCount: number): number {
  const idx = Math.max(0, Math.floor(refreshCount));
  if (idx >= CAVE_MARKET_MAX_REFRESH_PER_DAY) return 0;
  return CAVE_MARKET_REFRESH_GOLD_STEPS[idx] ?? CAVE_MARKET_REFRESH_GOLD_STEPS[CAVE_MARKET_REFRESH_GOLD_STEPS.length - 1]!;
}

export type CaveMarketOfferKind = 'item' | 'aspect_shard' | 'equipment' | 'treasure';

export interface CaveMarketOffer {
  id: string;
  kind: CaveMarketOfferKind;
  title: string;
  subtitle: string;
  goldCost: number;
  maxStock: number;
  /** item 类型用 */
  itemId?: string;
  itemCount?: number;
  /** aspect_shard 类型用 */
  aspectId?: string;
  /** equipment 类型用 */
  equipSlot?: EquipSlot;
  equipLevel?: number;
  /** treasure 类型用 */
  treasureId?: TreasureId;
}

export interface CaveMarketState {
  day: string;
  refreshCount: number;
  purchased: Record<string, number>;
}

export function normalizeCaveMarket(state: PlayerState, now = Date.now()): CaveMarketState {
  const day = localDayKey(now);
  if (state.caveMarket?.day === day) {
    return {
      day,
      refreshCount: Math.max(0, Math.floor(state.caveMarket.refreshCount ?? 0)),
      purchased: { ...(state.caveMarket.purchased ?? {}) },
    };
  }
  return { day, refreshCount: 0, purchased: {} };
}

function dayHash(day: string): number {
  let h = 2166136261;
  for (let i = 0; i < day.length; i += 1) {
    h ^= day.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 1_000_000;
}

/** 生成当日洞府坊市货单（按日期 + 存档种子 + 刷新次数稳定复现） */
export function getCaveMarketStock(
  state: PlayerState,
  now = Date.now(),
): { market: CaveMarketState; offers: (CaveMarketOffer & { bought: number; remaining: number })[] } {
  const market = normalizeCaveMarket(state, now);
  const rng = createRng(state.seed * 13 + dayHash(market.day) + market.refreshCount * 97 + 709);

  // 轮换一位名宿残魂（优先高品与未满阶）
  const aspectCandidates = SOUL_ASPECT_REGISTRY.filter((a) => !a.morphId);
  const pickedAspect = rng.pick(aspectCandidates);

  // 轮换一件 6 核槽精炼装备（装等按主角大境/压境等级细分区间标定，筑基/开光/辟谷各售对应档位，压境高玩绝不锁装等 11！）
  const pickedSlot = rng.pick(CORE_EQUIP_SLOTS);
  const cult = getCultivationMetrics(state);
  const chapter = Math.max(0, state.chapterCleared ?? 0);
  const marketTier = Math.max(cult.maxTier, Math.floor(cult.maxLevel / 120));
  const heroProg = getProgress(state, 'hero');
  const heroEffTier = Math.max(heroProg.breakthroughTier, tierForLevel(heroProg.level));
  const heroWearBand = Math.max(wearBandFromRealm(heroProg.breakthroughTier), wearBandFromLevel(heroProg.level));
  const tierRange = itemLevelRangeForEffectiveTier(heroEffTier);
  const maxWearableIlvl = Math.min(100, (heroWearBand + 1) * 20);
  const equipLevel = Math.min(
    maxWearableIlvl,
    Math.min(tierRange.max, Math.max(tierRange.min, tierRange.min + Math.floor((tierRange.max - tierRange.min) * 0.65))),
  );
  const xiuweiScale = Math.min(5, 1 + marketTier * 0.45);
  const scaledXiuweiCount = Math.round(90 * xiuweiScale);
  const marketPill = realmExpPillFor(Math.max(cult.maxTier, chapter), cult.maxLevel);

  // 统一全游 6 档梯度（progressionLadder）：
  // - Band 2 初开坊市：仅售日常核心 5 样（培元丹/修为囊/淬灵石/寻访帖/过渡装），0 奇珍、0 残魂、0 引魔香
  // - Band 3 渡第一劫：扩充秘境补给（调息丹/悟道茶）、器胚碎片与初阶地宝黑货
  // - 解锁名宿法相后：才上架名宿残魂（杜绝未开系统提前卖残魂）
  // - Band 4 渡第二劫：上架引魔香，奇珍黑货升至中阶灵宝
  // - Band 5 金丹/四劫：开启金丹双珍与传说天宝
  const shelf = resolveCaveMarketShelfSpec(state);
  const prog = getGameProgression(state);
  const treasureStage = shelf.treasureMaxTier;
  const pickedTreasure =
    treasureStage >= 1
      ? rollHeavenlyTreasure(rng, {
          minTier: 1,
          maxTier: treasureStage as 1 | 2 | 3,
          preferLegendary: treasureStage >= 3,
        })
      : null;

  const rawOffers: CaveMarketOffer[] = [
    ...(shelf.showExpeditionSupplies
      ? [
          {
            id: 'offer_rations',
            kind: 'item' as const,
            title: '调息丹 ×2',
            subtitle: '秘境战间全队（含候补）回复 35% 生命',
            goldCost: 140,
            maxStock: 2,
            itemId: 'cons_battle_rations',
            itemCount: 2,
          },
          {
            id: 'offer_tea',
            kind: 'item' as const,
            title: '悟道茶 ×1',
            subtitle: '秘境中重窥本层迷雾岔路，并为全队下战赐福 +15 灵气',
            goldCost: 75,
            maxStock: 2,
            itemId: 'cons_wudao_tea',
            itemCount: 1,
          },
        ]
      : []),
    ...(shelf.showCharm
      ? [
          {
            id: 'offer_charm',
            kind: 'item' as const,
            title: '引魔香 ×2',
            subtitle: prog.features.soulAspects
              ? '秘境燃香引异象，奇物与法相残魂掉率 +25%'
              : '秘境燃香引异象，奇物与秘藏掉率 +25%',
            goldCost: 70,
            maxStock: 2,
            itemId: 'cons_encounter_charm',
            itemCount: 2,
          },
        ]
      : []),
    {
      id: 'offer_enhance',
      kind: 'item',
      title: '淬灵石 ×6',
      subtitle: '装备强化核心耗材',
      goldCost: 220,
      maxStock: 2,
      itemId: 'enhance_stone',
      itemCount: 6,
    },
    ...(shelf.showFragments || prog.features.gearForge
      ? [
          {
            id: 'offer_fragments',
            kind: 'item' as const,
            title: '器胚碎片 ×8',
            subtitle: '工坊定向锻造套装与特色器纹',
            goldCost: 260,
            maxStock: 1,
            itemId: 'equipment_fragments',
            itemCount: 8,
          },
        ]
      : []),
    {
      id: 'offer_xiuwei',
      kind: 'item',
      title: `凝神修为囊 (+${scaledXiuweiCount})`,
      subtitle: '随大境扩容 · 用于周天吐纳与破境',
      // 恒定合理单价 ~2.2 灵石/修为（高境享受 10% 批优，彻底修复旧版高境倒涨 3.5 倍！）
      goldCost: Math.max(180, Math.round(scaledXiuweiCount * (cult.maxTier >= 4 ? 2.0 : 2.2))),
      maxStock: cult.maxTier >= 4 ? 1 : 2,
      itemId: 'xiuwei',
      itemCount: scaledXiuweiCount,
    },
    {
      id: 'offer_exp_pills',
      kind: 'item',
      title: `${marketPill.label}匣 ×3`,
      subtitle: '按当前大境供应培元丹 · 品阶越高单级越划算',
      // 单级灵石成本严格递增划算：小丹 133.3 → 中丹 81.5 → 大丹 73.3 → 特级丹 64.7 石/级
      goldCost:
        marketPill.id === 'exp_pill_4'
          ? 660
          : marketPill.id === 'exp_pill_3'
            ? 330
            : marketPill.id === 'exp_pill_2'
              ? 220
              : 100,
      maxStock: marketPill.id === 'exp_pill_4' ? 1 : 2,
      itemId: marketPill.id,
      itemCount: 3,
    },
    {
      id: 'offer_fate',
      kind: 'item',
      title: '寻访帖 ×1',
      subtitle: prog.features.soulAspects
        ? '邀访历代道友与唤醒古圣法相之凭信（每日限购 1 张）'
        : '邀访历代道友之凭信（每日限购 1 张）',
      goldCost: 540,
      maxStock: 1,
      itemId: 'ticket',
      itemCount: 1,
    },
    ...(prog.features.soulAspects
      ? [
          {
            id: `offer_aspect_${pickedAspect.id}`,
            kind: 'aspect_shard' as const,
            title: `${pickedAspect.shortTitle}残魂 ×1`,
            subtitle: `解锁或升阶【${pickedAspect.name}】（${pickedAspect.archetypeLabel}）`,
            goldCost: pickedAspect.rarity === 'legendary' ? 480 : 320,
            maxStock: 1,
            aspectId: pickedAspect.id,
          },
        ]
      : []),
    {
      id: `offer_gear_${pickedSlot}_${market.refreshCount}`,
      kind: 'equipment',
      title: `坊市精选 · ${CORE_SLOT_LABELS[pickedSlot] ?? pickedSlot}（${equipLevel} 阶）`,
      subtitle: prog.features.gearForge
        ? '精良以上装备，必带条件词缀或专属器纹'
        : '精良以上过渡装备，助你稳步冲刺筑基',
      goldCost: 380 + chapter * 40,
      maxStock: 1,
      equipSlot: pickedSlot,
      equipLevel,
    },
    ...(pickedTreasure
      ? [
          {
            id: `offer_treasure_${pickedTreasure.id}_${market.refreshCount}`,
            kind: 'treasure' as const,
            title: `${pickedTreasure.tierLabel} · ${pickedTreasure.name}`,
            subtitle: `${pickedTreasure.schoolTag}系奇珍 · 可祭炼法宝解锁【${pickedTreasure.powerName}】，或吞服证道`,
            goldCost: pickedTreasure.tier === 3 ? 620 : pickedTreasure.tier === 2 ? 480 : 420,
            maxStock: 1,
            treasureId: pickedTreasure.id,
          },
        ]
      : []),
  ];

  const extraBranchOffers: CaveMarketOffer[] = [];
  // Band 5（金丹境 / 压境 Lv.460 / 破劫四劫起），坊市解锁【双奇珍黑货】席位（可出中阶灵宝与传说天宝）
  if (pickedTreasure && shelf.showDoubleTreasure) {
    let secondTreasure = rollHeavenlyTreasure(rng, { minTier: 2, maxTier: 3, preferLegendary: true });
    if (secondTreasure.id === pickedTreasure.id) {
      secondTreasure = rollHeavenlyTreasure(rng, { minTier: 2, maxTier: 3, preferLegendary: true });
    }
    extraBranchOffers.push({
      id: `offer_jindan_treasure_${secondTreasure.id}_${market.refreshCount}`,
      kind: 'treasure',
      title: `金丹秘藏 · ${secondTreasure.name}`,
      subtitle: `${secondTreasure.tierLabel} · 金丹境双珍席位，可祭炼解锁【${secondTreasure.powerName}】`,
      goldCost: secondTreasure.tier === 3 ? 600 : 460,
      maxStock: 1,
      treasureId: secondTreasure.id,
    });
  }
  if (isPrimaryDaoBranch(state, 'aspect')) {
    const bonusPool = aspectCandidates.filter((a) => a.id !== pickedAspect.id && a.rarity === 'legendary');
    const bonusAspect = rng.pick(bonusPool.length ? bonusPool : aspectCandidates);
    extraBranchOffers.push({
      id: `offer_primary_aspect_${bonusAspect.id}_${market.refreshCount}`,
      kind: 'aspect_shard',
      title: `✦ 主修法相特供 · ${bonusAspect.shortTitle}残魂 ×1`,
      subtitle: `诸圣法相道主修专属高品加货：【${bonusAspect.name}】`,
      goldCost: 360,
      maxStock: 1,
      aspectId: bonusAspect.id,
    });
  }
  if (isPrimaryDaoBranch(state, 'artifact') && treasureStage >= 1) {
    const bonusTreasure = rollHeavenlyTreasure(rng, {
      minTier: 1,
      maxTier: Math.max(2, treasureStage) as 1 | 2 | 3,
      preferLegendary: treasureStage >= 3,
    });
    extraBranchOffers.push({
      id: `offer_primary_treasure_${bonusTreasure.id}_${market.refreshCount}`,
      kind: 'treasure',
      title: `✦ 主修器灵特供 · ${bonusTreasure.name}`,
      subtitle: `${bonusTreasure.tierLabel} · 万物器灵道专属奇珍，可祭炼解锁【${bonusTreasure.powerName}】`,
      goldCost: bonusTreasure.tier === 3 ? 520 : 440,
      maxStock: 1,
      treasureId: bonusTreasure.id,
    });
  }

  const pluginOffers = runCaveMarketOfferProviders(state, {
    day: market.day,
    refreshCount: market.refreshCount,
  });
  const allOffers: CaveMarketOffer[] = [...rawOffers, ...extraBranchOffers, ...pluginOffers];

  const offers = allOffers.map((offer) => {
    const bought = market.purchased[offer.id] ?? 0;
    return { ...offer, bought, remaining: Math.max(0, offer.maxStock - bought) };
  });

  return { market, offers };
}

export function buyCaveMarketOffer(
  state: PlayerState,
  offerId: string,
  now = Date.now(),
): { ok: boolean; state: PlayerState; item?: Equipment; message: string } {
  const { market, offers } = getCaveMarketStock(state, now);
  const offer = offers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, state, message: '该坊市货品已下架。' };
  if (offer.remaining <= 0) return { ok: false, state, message: '今日库存已售罄。' };
  if (getItemCount(state, 'gold') < offer.goldCost) {
    return { ok: false, state, message: `灵石不足（${getItemCount(state, 'gold')}/${offer.goldCost}）。` };
  }

  const nextMarket: CaveMarketState = {
    ...market,
    purchased: { ...market.purchased, [offer.id]: offer.bought + 1 },
  };

  if (offer.kind === 'item' && offer.itemId && offer.itemCount) {
    const tx = transactItems(state, {
      cost: [{ itemId: 'gold', count: offer.goldCost }],
      gain: [{ itemId: offer.itemId, count: offer.itemCount }],
    });
    if (!tx.ok) return { ok: false, state, message: tx.message };
    return {
      ok: true,
      state: { ...tx.state, caveMarket: nextMarket },
      message: `购得【${offer.title}】。`,
    };
  }

  if (offer.kind === 'aspect_shard' && offer.aspectId) {
    const paid = transactItems(state, { cost: [{ itemId: 'gold', count: offer.goldCost }] });
    if (!paid.ok) return { ok: false, state, message: paid.message };
    const unlocked = unlockSoulAspect(paid.state, offer.aspectId);
    return {
      ok: true,
      state: { ...unlocked.state, caveMarket: nextMarket },
      message: `坊市换得：${unlocked.message}`,
    };
  }

  if (offer.kind === 'equipment' && offer.equipSlot) {
    const paid = transactItems(state, { cost: [{ itemId: 'gold', count: offer.goldCost }] });
    if (!paid.ok) return { ok: false, state, message: paid.message };
    const rng = createRng(state.seed * 53 + dayHash(market.day) + market.refreshCount * 17 + offer.bought * 11);
    const gear = generateEquipment(rng, offer.equipSlot, {
      itemLevel: offer.equipLevel ?? 5,
      rarityWeights: (offer.equipLevel ?? 5) >= 50 ? { epic: 70, legendary: 30 } : { rare: 65, epic: 35 },
      setIdChance: 0.35,
    });
    return {
      ok: true,
      state: {
        ...paid.state,
        inventory: [...paid.state.inventory, gear],
        seed: paid.state.seed + 1,
        caveMarket: nextMarket,
      },
      item: gear,
      message: `购得坊市精选【${equipmentDisplayName(gear)}】（品阶 ${gear.itemLevel}）。`,
    };
  }

  if (offer.kind === 'treasure' && offer.treasureId) {
    const paid = transactItems(state, { cost: [{ itemId: 'gold', count: offer.goldCost }] });
    if (!paid.ok) return { ok: false, state, message: paid.message };
    const nextState = grantHeavenlyTreasure(paid.state, offer.treasureId, 1);
    const tDef = HEAVENLY_TREASURE_MAP.get(offer.treasureId);
    return {
      ok: true,
      state: { ...nextState, caveMarket: nextMarket },
      message: `✦ 坊市淘得天材地宝【${tDef?.name ?? offer.title}】！前往「洞府 · 本命法宝」三选一处置。`,
    };
  }

  return { ok: false, state, message: '无效的坊市货品。' };
}

export function refreshCaveMarket(
  state: PlayerState,
  now = Date.now(),
): { ok: boolean; state: PlayerState; message: string } {
  const market = normalizeCaveMarket(state, now);
  if (market.refreshCount >= CAVE_MARKET_MAX_REFRESH_PER_DAY) {
    return { ok: false, state, message: `今日刷新次数已达上限（${CAVE_MARKET_MAX_REFRESH_PER_DAY} 次）。` };
  }
  const cost = caveMarketRefreshCost(market.refreshCount);
  const paid = transactItems(state, { cost: [{ itemId: 'gold', count: cost }] });
  if (!paid.ok) {
    return { ok: false, state, message: `灵石不足（本次刷新坊市需 ${cost} 灵石）。` };
  }
  // 保留全部「常备补给 · 每日限购」项（寻访帖、培元丹匣、凝神修为囊、淬灵石、器胚碎片及 _daily 插件特惠），刷新仅轮换黑货奇珍/装备/残魂与秘境补给！
  const DAILY_LOCKED_OFFER_IDS = new Set([
    'offer_fate',
    'offer_exp_pills',
    'offer_xiuwei',
    'offer_enhance',
    'offer_fragments',
  ]);
  const preservedDaily: Record<string, number> = {};
  for (const [offerId, count] of Object.entries(market.purchased ?? {})) {
    if ((offerId.endsWith('_daily') || DAILY_LOCKED_OFFER_IDS.has(offerId)) && count > 0) {
      preservedDaily[offerId] = count;
    }
  }
  const nextMarket: CaveMarketState = {
    day: market.day,
    refreshCount: market.refreshCount + 1,
    purchased: preservedDaily,
  };
  return {
    ok: true,
    state: { ...paid.state, caveMarket: nextMarket },
    message: `洞府坊市已刷新（消耗 ${cost} 灵石 · 今日 ${nextMarket.refreshCount}/${CAVE_MARKET_MAX_REFRESH_PER_DAY}）。`,
  };
}

/**
 * 一键清退历史冗余噪音物品（宝石 / 洗练砂 / 封存印），按公平价值折算为 灵石 + 淬灵石 + 命缘币。
 */
export function salvageLegacyNoise(state: PlayerState): {
  ok: boolean;
  state: PlayerState;
  goldGained: number;
  stonesGained: number;
  fateTokenGained: number;
  message: string;
} {
  const gemCount = (state.gems ?? []).reduce((s, g) => s + Math.max(0, g.count), 0);
  const dustCount = Math.max(0, state.rerollDust ?? 0);
  const hasSeal = Boolean(state.sealStamp);
  if (gemCount === 0 && dustCount === 0 && !hasSeal) {
    return {
      ok: false,
      state,
      goldGained: 0,
      stonesGained: 0,
      fateTokenGained: 0,
      message: '没有需要清退的历史冗余材料（宝石/洗炼砂/封存印）。',
    };
  }

  const goldGained = gemCount * 60 + dustCount * 25 + (hasSeal ? 180 : 0);
  const stonesGained = gemCount * 2 + Math.ceil(dustCount / 2) + (hasSeal ? 4 : 0);
  const fateTokenGained = gemCount * 10 + (hasSeal ? 30 : 0);
  const bonusTickets = fateTokenGained > 0 ? Math.max(1, Math.ceil(fateTokenGained / 100)) : 0;

  const cleared: PlayerState = {
    ...state,
    gems: [],
    rerollDust: 0,
    sealStamp: undefined,
  };
  const gains: { itemId: string; count: number }[] = [];
  if (goldGained > 0) gains.push({ itemId: 'gold', count: goldGained });
  if (stonesGained > 0) gains.push({ itemId: 'enhance_stone', count: stonesGained });
  if (bonusTickets > 0) gains.push({ itemId: 'ticket', count: bonusTickets });
  const tx = transactItems(cleared, { gain: gains });
  const next = tx.ok ? tx.state : cleared;
  return {
    ok: true,
    state: next,
    goldGained,
    stonesGained,
    fateTokenGained: 0,
    message: `已清退冗余耗材，折算灵石 +${goldGained}、淬灵石 +${stonesGained}${bonusTickets ? `、寻访帖 +${bonusTickets}` : ''}。`,
  };
}

export interface SharedCustomLawEntry {
  cause: CausalCauseId;
  effect: CausalEffectId;
  modifier: CausalModifierId;
  enabled?: boolean;
}

export interface SharedTwinArtEntry {
  key: Art['key'];
  slot: 'person' | 'weapon' | 'chest';
  holderId: string;
}

export interface SharedBuildPayload {
  v: 1;
  formation: Record<string, number>;
  aspects: Record<string, string>;
  resonances: string[];
  t3s: string[];
  customLaws?: SharedCustomLawEntry[];
  activeLaws?: LawConverterId[];
  twinArts?: SharedTwinArtEntry[];
  natalForm?: NatalArtifactForm;
}

/** 将当前构筑编码为紧凑可分享的 `MOYU-BUILD-...` 口令（含九宫阵、法相、自编因果法阵、破境逆天改命、万物赋予与本命器型） */
export function encodeBuildShareCode(state: PlayerState): string {
  const normalized = normalizeSoulAspects(state);
  const formation: Record<string, number> = {};
  const aspects: Record<string, string> = {};
  const t3Set = new Set<string>();
  const equipOwnerById = new Map<string, { holderId: string; slot: 'weapon' | 'chest' }>();
  for (const [tid, slot] of Object.entries(state.formation ?? {})) {
    if (slot == null) continue;
    formation[tid] = slot;
    if (normalized.mounted[tid]) aspects[tid] = normalized.mounted[tid]!;
    const loadout = state.characterEquip?.[tid];
    if (loadout?.weapon) equipOwnerById.set(loadout.weapon, { holderId: tid, slot: 'weapon' });
    if (loadout?.chest) equipOwnerById.set(loadout.chest, { holderId: tid, slot: 'chest' });
    for (const eqId of Object.values(loadout ?? {})) {
      const item = state.inventory.find((e) => e.id === eqId);
      if (item?.effectAffixId) t3Set.add(item.effectAffixId);
    }
  }
  const customLaws: SharedCustomLawEntry[] = normalizeCustomLaws(state.customLaws).map((r) => ({
    cause: r.cause,
    effect: r.effect,
    modifier: r.modifier,
    enabled: r.enabled,
  }));
  const activeLaws = normalizeActiveLaws(state.activeLaws);
  const twinArts: SharedTwinArtEntry[] = assignedArts(state)
    .map(({ key, id }) => {
      const artSlot = ARTS[key]?.slot;
      if (artSlot === 'person') {
        return { key, slot: 'person' as const, holderId: id };
      }
      const owner = equipOwnerById.get(id);
      if (owner && (artSlot === 'weapon' || artSlot === 'chest')) {
        return { key, slot: artSlot, holderId: owner.holderId };
      }
      return null;
    })
    .filter((entry): entry is SharedTwinArtEntry => entry !== null);
  const natalForm = normalizeNatalArtifact(state.natalArtifact)?.form;
  const payload: SharedBuildPayload = {
    v: 1,
    formation,
    aspects,
    resonances: state.daoCodex?.discoveredResonances ?? [],
    t3s: [...t3Set].slice(0, 12),
    ...(customLaws.length ? { customLaws } : {}),
    activeLaws,
    twinArts,
    ...(natalForm ? { natalForm } : {}),
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]!);
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return `MOYU-BUILD-${b64}`;
}

export function decodeBuildShareCode(code: string): {
  ok: boolean;
  payload?: SharedBuildPayload;
  summary?: string;
  message: string;
} {
  const trimmed = code.trim();
  if (!trimmed.startsWith('MOYU-BUILD-')) {
    return { ok: false, message: '无效的构筑分享码（需以 MOYU-BUILD- 开头）。' };
  }
  try {
    const rawB64 = trimmed.slice('MOYU-BUILD-'.length);
    const json =
      typeof atob === 'function'
        ? new TextDecoder().decode(Uint8Array.from(atob(rawB64), (c) => c.charCodeAt(0)))
        : Buffer.from(rawB64, 'base64').toString('utf8');
    const parsed = JSON.parse(json) as SharedBuildPayload;
    if (parsed?.v !== 1 || !parsed.formation || typeof parsed.formation !== 'object') {
      return { ok: false, message: '构筑分享码格式已损坏。' };
    }
    const members = Object.keys(parsed.formation);
    const aspectNames = Object.values(parsed.aspects ?? {})
      .map((aid) => getSoulAspectDef(aid)?.shortTitle ?? aid)
      .slice(0, 5);
    const laws = normalizeCustomLaws(parsed.customLaws);
    const lawText = laws.length
      ? laws.map((r) => formatCustomLaw(r)).join('；')
      : '无自编法阵';
    const activeLawNames = normalizeActiveLaws(parsed.activeLaws)
      .map((id) => LAW_CONVERTER_MAP.get(id)?.name ?? id)
      .filter(Boolean);
    const artNames = (parsed.twinArts ?? [])
      .map((a) => ARTS[a.key]?.name ?? a.key)
      .filter(Boolean);
    const formDef = parsed.natalForm ? NATAL_ARTIFACT_FORM_MAP.get(parsed.natalForm) : undefined;
    const parts = [
      `${members.length} 人阵`,
      `法相：${aspectNames.length ? aspectNames.join('、') : '无'}`,
      `自编法阵(${laws.length})：${lawText}`,
      ...(activeLawNames.length ? [`逆天改命：${activeLawNames.join('、')}`] : []),
      ...(artNames.length ? [`万物赋予：${artNames.join('、')}`] : []),
      ...(formDef ? [`本命器型：${formDef.shortLabel}`] : []),
      `道藏共鸣 ${parsed.resonances?.length ?? 0} 项`,
    ];
    const summary = parts.join(' · ');
    return { ok: true, payload: parsed, summary, message: `解析成功：${summary}` };
  } catch {
    return { ok: false, message: '构筑分享码解码失败，请检查是否完整复制。' };
  }
}

/** 一键套用他人分享构筑（仅应用当前账号已拥有/已解锁的阵容、法相、自编因果法阵、万物赋予与本命器型） */
export function applyBuildShareCode(
  state: PlayerState,
  codeOrPayload: string | SharedBuildPayload,
): { ok: boolean; state: PlayerState; applied: string[]; skipped: string[]; message: string } {
  if (state.battleSession) {
    return { ok: false, state, applied: [], skipped: [], message: '请先结束当前战斗再套用构筑。' };
  }
  const payload =
    typeof codeOrPayload === 'string' ? decodeBuildShareCode(codeOrPayload).payload : codeOrPayload;
  if (!payload || payload.v !== 1) {
    return { ok: false, state, applied: [], skipped: [], message: '无效的构筑数据，无法套用。' };
  }

  let next = state;
  const applied: string[] = [];
  const skipped: string[] = [];

  // 1. 套用已拥有角色九宫站位
  const nextFormation: Partial<Record<string, GridSlot>> = {};
  const usedSlots = new Set<GridSlot>();
  for (const [tid, slot] of Object.entries(payload.formation ?? {})) {
    if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 1 || slot > 9) continue;
    const gridSlot = slot as GridSlot;
    if (usedSlots.has(gridSlot)) continue;
    if (tid === 'hero' || isOwned(next, tid)) {
      nextFormation[tid] = gridSlot;
      usedSlots.add(gridSlot);
    } else {
      skipped.push(`未拥道友 ${tid}`);
    }
  }
  if (Object.keys(nextFormation).length > 0) {
    if (!nextFormation.hero) {
      const freeSlot = ([1, 2, 3, 4, 5, 6, 7, 8, 9] as GridSlot[]).find((s) => !usedSlots.has(s)) ?? 5;
      nextFormation.hero = freeSlot;
    }
    const clampedFormation = normalizeFormation(nextFormation);
    next = { ...next, formation: clampedFormation };
    applied.push(`九宫阵(${Object.keys(clampedFormation).length}人)`);
  }

  // 2. 套用已拥有名宿法相
  let aspectsMounted = 0;
  const ownedAspects = normalizeSoulAspects(next).owned;
  for (const [tid, aid] of Object.entries(payload.aspects ?? {})) {
    if (!next.formation[tid]) continue;
    if (!ownedAspects[aid]) {
      skipped.push(`未拥法相 ${getSoulAspectDef(aid)?.shortTitle ?? aid}`);
      continue;
    }
    const r = mountSoulAspect(next, tid, aid);
    if (r.ok) {
      next = r.state;
      aspectsMounted += 1;
    }
  }
  if (aspectsMounted > 0) applied.push(`法相 ${aspectsMounted} 尊`);

  // 3. 套用自编因果法阵（已解锁零件）
  const laws = normalizeCustomLaws(payload.customLaws);
  if (laws.length > 0) {
    let lawApplied = 0;
    let draft: PlayerState = { ...next, customLaws: [] };
    for (let i = 0; i < laws.length; i += 1) {
      const law = laws[i]!;
      const r = setCustomLawAtSlot(draft, i, {
        cause: law.cause,
        effect: law.effect,
        modifier: law.modifier,
        enabled: law.enabled !== false,
      });
      if (r.ok) {
        draft = r.state;
        lawApplied += 1;
      } else {
        skipped.push(`法阵${i + 1}未解锁`);
      }
    }
    if (lawApplied > 0) {
      next = draft;
      applied.push(`因果法阵 ${lawApplied} 条`);
    }
  }

  // 3b. 套用破境·逆天改命法则（已启地品及以上道基或已持法则时完整覆盖，即使导入为空数组亦清空旧法则）
  if (Array.isArray(payload.activeLaws)) {
    const importedActiveLaws = normalizeActiveLaws(payload.activeLaws);
    const canUseLaws =
      daoFoundationSummary(next).hasOverclockSeal ||
      (next.activeLaws?.length ?? 0) > 0 ||
      (next.chapterCleared ?? 0) >= 2;
    if (canUseLaws) {
      next = { ...next, activeLaws: importedActiveLaws };
      if (importedActiveLaws.length > 0) applied.push(`逆天改命 ${importedActiveLaws.length} 条`);
    } else if (importedActiveLaws.length > 0) {
      skipped.push('逆天改命未解锁');
    }
  }

  // 4. 套用万物赋予（先清空旧赋予杜绝跨构筑残留叠加，再写入已习得且穿戴对应部位的新赋予）
  if (Array.isArray(payload.twinArts)) {
    if (next.twin) {
      next = { ...next, twin: { ...next.twin, arts: [], binding: undefined } };
    }
    let artApplied = 0;
    for (const entry of payload.twinArts) {
      const def = ARTS[entry.key];
      if (!def || !knowsArt(next, entry.key)) {
        skipped.push(`未习赋予 ${def?.name ?? entry.key}`);
        continue;
      }
      const targetId =
        entry.slot === 'person'
          ? entry.holderId
          : next.characterEquip?.[entry.holderId]?.[entry.slot];
      if (!targetId) continue;
      next = setArt(next, targetId, entry.key);
      artApplied += 1;
    }
    if (artApplied > 0) applied.push(`万物赋予 ${artApplied} 项`);
  }

  // 5. 套用本命法宝器型（已觉醒本命时）
  if (payload.natalForm && NATAL_ARTIFACT_FORM_MAP.has(payload.natalForm) && next.natalArtifact) {
    const formRes = switchArtifactForm(next, payload.natalForm);
    if (formRes.ok) {
      next = formRes.state;
      applied.push(`本命器型·${NATAL_ARTIFACT_FORM_MAP.get(payload.natalForm)!.shortLabel}`);
    }
  }

  if (applied.length === 0) {
    return {
      ok: false,
      state,
      applied,
      skipped,
      message: `当前账号尚未解锁该构筑的核心配置（${skipped.slice(0, 3).join('、') || '无可用项'}）。`,
    };
  }
  const skipBit = skipped.length > 0 ? `（跳过 ${skipped.length} 项未解锁）` : '';
  return {
    ok: true,
    state: next,
    applied,
    skipped,
    message: `✦ 已一键套用构筑：${applied.join(' · ')}${skipBit}`,
  };
}
