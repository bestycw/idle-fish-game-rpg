import type { Equipment, EquipSlot, PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { localDayKey } from '../dungeon/dailyClaim.js';
import { generateEquipment } from '../equipment/generate.js';
import { CORE_EQUIP_SLOTS, CORE_SLOT_LABELS } from '../equipment/coreSlots.js';
import { getItemCount, transactItems } from '../items/ledger.js';
import { runCaveMarketOfferProviders } from '../plugins/lifecycleHooks.js';
import {
  SOUL_ASPECT_REGISTRY,
  getSoulAspectDef,
  normalizeSoulAspects,
  unlockSoulAspect,
} from '../character/soulAspects.js';
import {
  grantHeavenlyTreasure,
  HEAVENLY_TREASURE_MAP,
  rollHeavenlyTreasure,
  type TreasureId,
} from '../equipment/natalArtifact.js';
import { isPrimaryDaoBranch } from '../chapter/daoOpen.js';
import { getCultivationMetrics } from '../chapter/progressiveDisclosure.js';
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

  // 轮换一件 6 核槽精炼装备（V22.1 G4：解除旧章节硬锁，按破劫/大境/压境等级三轨取高）
  const pickedSlot = rng.pick(CORE_EQUIP_SLOTS);
  const cult = getCultivationMetrics(state);
  const chapter = Math.max(0, state.chapterCleared ?? 0);
  const marketTier = Math.max(cult.maxTier, Math.floor(cult.maxLevel / 120));
  const gearBand = Math.max(chapter, cult.maxTier, Math.floor(cult.maxLevel / 120));
  const equipLevel = Math.min(100, Math.max(5, (gearBand + 1) * 10));
  const xiuweiScale = Math.min(5, 1 + marketTier * 0.45);
  const scaledXiuweiCount = Math.round(90 * xiuweiScale);
  const marketPill = realmExpPillFor(Math.max(cult.maxTier, chapter), cult.maxLevel);

  // 轮换一件每日奇珍阁黑货（天材地宝，一物三用）
  const pickedTreasure = rollHeavenlyTreasure(rng, chapter >= 3 || cult.maxTier >= 3);

  const rawOffers: CaveMarketOffer[] = [
    {
      id: 'offer_rations',
      kind: 'item',
      title: '调息丹 ×2',
      subtitle: '秘境战间全队（含候补）回复 35% 生命',
      goldCost: 140,
      maxStock: 2,
      itemId: 'cons_battle_rations',
      itemCount: 2,
    },
    {
      id: 'offer_charm',
      kind: 'item',
      title: '引魔香 ×2',
      subtitle: '秘境燃香引异象，奇物与法相残魂掉率 +25%',
      goldCost: 180,
      maxStock: 2,
      itemId: 'cons_encounter_charm',
      itemCount: 2,
    },
    {
      id: 'offer_tea',
      kind: 'item',
      title: '悟道茶 ×1',
      subtitle: '重窥秘境岔路并增加 2 点《道藏》心境值',
      goldCost: 160,
      maxStock: 2,
      itemId: 'cons_wudao_tea',
      itemCount: 1,
    },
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
    {
      id: 'offer_fragments',
      kind: 'item',
      title: '装备碎片 ×8',
      subtitle: '工坊定向锻造套装与特色器纹',
      goldCost: 260,
      maxStock: 1,
      itemId: 'equipment_fragments',
      itemCount: 8,
    },
    {
      id: 'offer_xiuwei',
      kind: 'item',
      title: `凝神修为囊 (+${scaledXiuweiCount})`,
      subtitle: '随大境扩容 · 用于大境破境与修为化气冲级',
      goldCost: 240,
      maxStock: 2,
      itemId: 'xiuwei',
      itemCount: scaledXiuweiCount,
    },
    {
      id: 'offer_exp_pills',
      kind: 'item',
      title: `${marketPill.label}匣 ×3`,
      subtitle: '按当前大境品阶供应培元丹，丹效随道脉等级自适应缩放',
      goldCost: 200,
      maxStock: 2,
      itemId: marketPill.id,
      itemCount: 3,
    },
    {
      id: 'offer_fate',
      kind: 'item',
      title: '命缘币 ×50',
      subtitle: '核心本体寻访、名宿法相唤醒与升阶通货',
      goldCost: 340,
      maxStock: 2,
      itemId: 'fate_token',
      itemCount: 50,
    },
    {
      id: `offer_aspect_${pickedAspect.id}`,
      kind: 'aspect_shard',
      title: `${pickedAspect.shortTitle}残魂 ×1`,
      subtitle: `解锁或升阶【${pickedAspect.name}】（${pickedAspect.archetypeLabel}）`,
      goldCost: pickedAspect.rarity === 'legendary' ? 480 : 320,
      maxStock: 1,
      aspectId: pickedAspect.id,
    },
    {
      id: `offer_gear_${pickedSlot}_${market.refreshCount}`,
      kind: 'equipment',
      title: `坊市秘藏 · ${CORE_SLOT_LABELS[pickedSlot] ?? pickedSlot}（装等 ${equipLevel}）`,
      subtitle: '6 核心槽位精良以上装备，必带条件词缀或器纹',
      goldCost: 380 + chapter * 40,
      maxStock: 1,
      equipSlot: pickedSlot,
      equipLevel,
    },
    {
      id: `offer_treasure_${pickedTreasure.id}_${market.refreshCount}`,
      kind: 'treasure',
      title: `奇珍黑货 · ${pickedTreasure.name}`,
      subtitle: `天材地宝（${pickedTreasure.schoolTag}系）· 可祭炼法宝解锁【${pickedTreasure.powerName}】，或吞服证道`,
      goldCost: pickedTreasure.rarity === 'legendary' ? 620 : 480,
      maxStock: 1,
      treasureId: pickedTreasure.id,
    },
  ];

  const extraBranchOffers: CaveMarketOffer[] = [];
  // 金丹境（tier >= 4）、压境 Lv.460 或破劫四重起，坊市解锁【双奇珍黑货】席位
  if (cult.maxTier >= 4 || cult.maxLevel >= 460 || chapter >= 4) {
    let secondTreasure = rollHeavenlyTreasure(rng, true);
    if (secondTreasure.id === pickedTreasure.id) {
      secondTreasure = rollHeavenlyTreasure(rng, true);
    }
    extraBranchOffers.push({
      id: `offer_jindan_treasure_${secondTreasure.id}_${market.refreshCount}`,
      kind: 'treasure',
      title: `金丹秘藏 · ${secondTreasure.name}`,
      subtitle: `金丹境坊市双珍席位 · 可祭炼法宝解锁【${secondTreasure.powerName}】，或吞服证道`,
      goldCost: secondTreasure.rarity === 'legendary' ? 600 : 460,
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
  if (isPrimaryDaoBranch(state, 'artifact')) {
    const bonusTreasure = rollHeavenlyTreasure(rng, true);
    extraBranchOffers.push({
      id: `offer_primary_treasure_${bonusTreasure.id}_${market.refreshCount}`,
      kind: 'treasure',
      title: `✦ 主修器灵特供 · ${bonusTreasure.name}`,
      subtitle: `万物器灵道主修专属奇珍黑货：可祭炼解锁【${bonusTreasure.powerName}】`,
      goldCost: 440,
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
      message: `购得坊市秘藏【${gear.name}】（装等 ${gear.itemLevel}）。`,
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
  const nextMarket: CaveMarketState = {
    day: market.day,
    refreshCount: market.refreshCount + 1,
    purchased: {},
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
      message: '没有需要清退的历史冗余材料（宝石/洗练砂/封存印）。',
    };
  }

  const goldGained = gemCount * 60 + dustCount * 25 + (hasSeal ? 180 : 0);
  const stonesGained = gemCount * 2 + Math.ceil(dustCount / 2) + (hasSeal ? 4 : 0);
  const fateTokenGained = gemCount * 10 + (hasSeal ? 30 : 0);

  const cleared: PlayerState = {
    ...state,
    gems: [],
    rerollDust: 0,
    sealStamp: undefined,
  };
  const gains: { itemId: string; count: number }[] = [];
  if (goldGained > 0) gains.push({ itemId: 'gold', count: goldGained });
  if (stonesGained > 0) gains.push({ itemId: 'enhance_stone', count: stonesGained });
  if (fateTokenGained > 0) gains.push({ itemId: 'fate_token', count: fateTokenGained });
  const tx = transactItems(cleared, { gain: gains });
  const next = tx.ok ? tx.state : cleared;
  return {
    ok: true,
    state: next,
    goldGained,
    stonesGained,
    fateTokenGained,
    message: `已清退冗余耗材，折算灵石 +${goldGained}、淬灵石 +${stonesGained}${fateTokenGained ? `、命缘币 +${fateTokenGained}` : ''}。`,
  };
}

export interface SharedBuildPayload {
  v: 1;
  formation: Record<string, number>;
  aspects: Record<string, string>;
  resonances: string[];
  t3s: string[];
}

/** 将当前构筑编码为紧凑可分享的 `MOYU-BUILD-...` 口令 */
export function encodeBuildShareCode(state: PlayerState): string {
  const normalized = normalizeSoulAspects(state);
  const formation: Record<string, number> = {};
  const aspects: Record<string, string> = {};
  const t3Set = new Set<string>();
  for (const [tid, slot] of Object.entries(state.formation ?? {})) {
    if (slot == null) continue;
    formation[tid] = slot;
    if (normalized.mounted[tid]) aspects[tid] = normalized.mounted[tid]!;
    const loadout = state.characterEquip?.[tid];
    for (const eqId of Object.values(loadout ?? {})) {
      const item = state.inventory.find((e) => e.id === eqId);
      if (item?.effectAffixId) t3Set.add(item.effectAffixId);
    }
  }
  const payload: SharedBuildPayload = {
    v: 1,
    formation,
    aspects,
    resonances: state.daoCodex?.discoveredResonances ?? [],
    t3s: [...t3Set].slice(0, 12),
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
    const summary = `${members.length} 人阵 · 法相：${aspectNames.length ? aspectNames.join('、') : '无'} · 已悟道藏 ${parsed.resonances?.length ?? 0} 项`;
    return { ok: true, payload: parsed, summary, message: `解析成功：${summary}` };
  } catch {
    return { ok: false, message: '构筑分享码解码失败，请检查是否完整复制。' };
  }
}
