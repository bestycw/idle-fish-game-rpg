import {
  FATE_PROGRESS_PER_TICKET,
  ensureRoster,
  getProgress,
  isOwned,
  maxStarForTemplate,
  syncRosterResonance,
} from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import {
  CORE_BODY_IDS,
  SOUL_ASPECT_REGISTRY,
  normalizeSoulAspects,
  unlockSoulAspect,
  type SoulAspectDef,
} from '../character/soulAspects.js';
import { MAX_STAR_DUPLICATE_DUST } from './duplicateConversion.js';
import { getItemCount, transactItems } from '../items/ledger.js';
import { createRng } from '../shared/rng.js';
import { RARITY_LABELS, type PlayerState, type Rarity, type Rng } from '../shared/types.js';
import type { GachaPullItem } from './gacha.js';

/** 寻访缘分满 100 自动凝成 1 张寻访帖 */
export const TICKET_TO_FATE_TOKEN = FATE_PROGRESS_PER_TICKET;
export const STARDUST_TO_FATE_TOKEN = 1;

/** 核心本体寻访：36 位核心本体，0 凑数白卡，3.5% 绝品，30 抽必出绝品（统一消耗寻访帖） */
export const CORE_PULL_FATE_COST = FATE_PROGRESS_PER_TICKET;
export const CORE_PULL_TICKET_COST = 1;
export const CORE_LEGENDARY_PITY = 30;

/** 名宿法相唤醒：69 尊法相，统一消耗 1 张寻访帖，满阶返寻访缘分 */
export const ASPECT_PULL_FATE_COST = FATE_PROGRESS_PER_TICKET;
export const ASPECT_PULL_TICKET_COST = 1;

export type SoulRecruitCurrency = 'ticket' | 'fate_token';

/** 当前已积攒的寻访缘分进度（0 ~ 99，满 100 自动凝成 1 张寻访帖） */
export function getRecruitFateProgress(state: PlayerState): number {
  const raw = Math.max(0, Math.floor(state.currencies?.fateToken ?? 0));
  return raw % FATE_PROGRESS_PER_TICKET;
}

/** 将零碎缘分增量格式化为直白文案（如 100→寻访帖 +1，30→寻访缘分 +30） */
export function formatFateProgressGain(amount: number, ticketsCondensed?: number): string {
  const n = Math.max(0, Math.floor(amount));
  if (n <= 0) return '';
  const whole = Math.floor(n / FATE_PROGRESS_PER_TICKET);
  const rem = n % FATE_PROGRESS_PER_TICKET;
  if (whole > 0 && rem === 0) return `寻访帖 +${whole}`;
  if (whole > 0 && rem > 0) return `寻访帖 +${whole} · 寻访缘分 +${rem}`;
  if (ticketsCondensed && ticketsCondensed > 0) {
    return `寻访缘分 +${n}（满100凝成 寻访帖 +${ticketsCondensed}！）`;
  }
  return `寻访缘分 +${n}`;
}

export interface AspectPullItem {
  aspectId: string;
  name: string;
  shortTitle: string;
  rarity: Rarity;
  archetypeLabel: string;
  kind: 'new' | 'shard' | 'max_refund';
  fateTokenGained: number;
}

export type CorePullResult =
  | { ok: true; state: PlayerState; items: GachaPullItem[]; message: string }
  | { ok: false; message: string };

export type AspectPullResult =
  | { ok: true; state: PlayerState; items: AspectPullItem[]; message: string }
  | { ok: false; message: string };

export function coreBodyPoolIds(): string[] {
  return CORE_BODY_IDS.filter((id) => id !== 'hero' && Boolean(getTemplate(id)));
}

/** 将历史星尘原子兑换为寻访缘分（满 100 自动凝成寻访帖） */
export function exchangeLegacyToFateTokens(
  state: PlayerState,
  source: 'ticket' | 'stardust',
  amount: number,
): { ok: boolean; state: PlayerState; gained: number; message: string } {
  const n = Math.floor(amount);
  if (!Number.isSafeInteger(n) || n <= 0) {
    return { ok: false, state, gained: 0, message: '兑换数量需为正整数。' };
  }
  if (source === 'ticket') {
    return { ok: false, state, gained: 0, message: '全游已统一使用寻访帖，无需拆帖。' };
  }
  const gained = n * STARDUST_TO_FATE_TOKEN;
  const beforeTickets = getItemCount(state, 'ticket');
  const tx = transactItems(state, {
    cost: [{ itemId: source, count: n }],
    gain: [{ itemId: 'fate_token', count: gained }],
  });
  if (!tx.ok) {
    return { ok: false, state, gained: 0, message: '星尘不足，无法兑换。' };
  }
  const condensed = getItemCount(tx.state, 'ticket') - beforeTickets;
  return {
    ok: true,
    state: tx.state,
    gained,
    message: `已化为 ${formatFateProgressGain(gained, condensed)}。`,
  };
}

function rollCoreRarity(rng: Rng): Rarity {
  const roll = rng.int(1, 1000);
  if (roll <= 35) return 'legendary'; // 3.5%（30抽保底绝品）
  if (roll <= 880) return 'epic';     // 84.5%（9位核心珍品轮番登场，杜绝单蓝池重复刷屏）
  return 'rare';                      // 12%（核心良品）
}

function rollAspectRarity(rng: Rng): Rarity {
  const roll = rng.int(1, 1000);
  if (roll <= 80) return 'legendary'; // 8%
  if (roll <= 400) return 'epic';     // 32%
  if (roll <= 750) return 'rare';     // 35%
  return 'common';                    // 25%
}

function applyCoreOnePull(
  state: PlayerState,
  templateId: string,
): { state: PlayerState; item: GachaPullItem } {
  const t = getTemplate(templateId)!;
  const progress = { ...getProgress(state, templateId) };
  if (!progress.owned) {
    const hero = getProgress(state, 'hero');
    progress.owned = true;
    progress.level = Math.max(progress.level, hero.level);
    progress.exp = hero.exp;
    progress.breakthroughTier = Math.max(progress.breakthroughTier ?? 0, hero.breakthroughTier ?? 0);
    progress.cultivationNodes =
      progress.breakthroughTier === hero.breakthroughTier
        ? Math.max(progress.cultivationNodes ?? 0, hero.cultivationNodes ?? 0)
        : 0;
    progress.cardShards = progress.cardShards ?? 0;
    return {
      state: syncRosterResonance({ ...state, roster: { ...state.roster, [templateId]: progress } }),
      item: { templateId, name: t.name, rarity: t.rarity, kind: 'new', shardsGained: 0 },
    };
  }
  const atMax = progress.star >= maxStarForTemplate(templateId);
  const ticketGained = atMax && t.rarity === 'legendary' ? 1 : 0;
  const goldGained = atMax && t.rarity !== 'legendary' ? (t.rarity === 'epic' ? 180 : 100) : 0;
  progress.cardShards = (progress.cardShards ?? 0) + (atMax ? 0 : 1);
  let next: PlayerState = { ...state, roster: { ...state.roster, [templateId]: progress } };
  if (atMax) {
    // V26 单通货彻底收敛：满星传说直接返还寻访帖 ×1，史诗/稀有返还灵石，绝不再泄漏已退役「寻访缘分」字段
    const gains =
      ticketGained > 0
        ? [{ itemId: 'ticket', count: ticketGained }]
        : [{ itemId: 'gold', count: goldGained }];
    const tx = transactItems(next, { gain: gains });
    if (tx.ok) next = tx.state;
  }
  return {
    state: next,
    item: {
      templateId,
      name: t.name,
      rarity: t.rarity,
      kind: 'duplicate',
      shardsGained: atMax ? 0 : 1,
      stardustGained: 0,
      ...(goldGained > 0 ? { goldGained } : {}),
      ...(ticketGained > 0 ? { ticketGained } : {}),
    },
  };
}

/**
 * 核心本体池寻访：只出 36 位核心深做/开局本体（绝无凑数白板角色）。
 * 全游统一消耗 `ticket`（寻访帖）；兼容旧调用传 `'fate_token'` 自动折算。
 */
export function pullCoreBodies(
  state: PlayerState,
  times = 1,
  _payWith: SoulRecruitCurrency = 'ticket',
): CorePullResult {
  let s = ensureRoster(state);
  const n = Math.max(1, Math.min(10, Math.floor(times)));
  const totalCost = CORE_PULL_TICKET_COST * n;
  // 若旧存档内存里还残留 >=100 缘分未凝帖，先无损自动凝成寻访帖
  const rawFate = Math.max(0, Math.floor(s.currencies?.fateToken ?? 0));
  if (rawFate >= FATE_PROGRESS_PER_TICKET) {
    s = {
      ...s,
      currencies: {
        ...s.currencies,
        ticket: (s.currencies?.ticket ?? 0) + Math.floor(rawFate / FATE_PROGRESS_PER_TICKET),
        fateToken: rawFate % FATE_PROGRESS_PER_TICKET,
      },
    };
  }
  const have = getItemCount(s, 'ticket');
  if (have < totalCost) {
    return { ok: false, message: `寻访帖不足（${have}/${totalCost}）。` };
  }

  const paid = transactItems(s, { cost: [{ itemId: 'ticket', count: totalCost }] });
  if (!paid.ok) return { ok: false, message: paid.message };
  s = { ...paid.state, seed: s.seed + 1 };

  const pool = coreBodyPoolIds();
  const legPool = pool.filter((id) => getTemplate(id)?.rarity === 'legendary');
  let legPity = Math.max(0, s.gachaLegendaryPity ?? 0);
  const rng = createRng(s.seed * 31 + legPity * 19 + n * 73 + 503);
  const items: GachaPullItem[] = [];
  const batchCounts = new Map<string, number>();

  for (let i = 0; i < n; i += 1) {
    let pickId: string;
    if (legPool.length > 0 && legPity + 1 >= CORE_LEGENDARY_PITY) {
      const missingLeg = legPool.filter((id) => !isOwned(s, id));
      pickId = rng.pick(missingLeg.length > 0 ? missingLeg : legPool);
    } else {
      const rarity = rollCoreRarity(rng);
      const tierPool = pool.filter((id) => getTemplate(id)?.rarity === rarity);
      const rawCandidates = tierPool.length > 0 ? tierPool : pool;
      // 单次十连内防过度重复：同一名非绝品角色单批尽量不超过 2 张（如单人蓝池超限则自动升档入珍品池）
      const freshInBatch = rawCandidates.filter((id) => (batchCounts.get(id) ?? 0) < 2);
      const candidates =
        freshInBatch.length > 0
          ? freshInBatch
          : pool.filter((id) => getTemplate(id)?.rarity === 'epic' && (batchCounts.get(id) ?? 0) < 2).length > 0
            ? pool.filter((id) => getTemplate(id)?.rarity === 'epic' && (batchCounts.get(id) ?? 0) < 2)
            : rawCandidates;
      const missing = candidates.filter((id) => !isOwned(s, id));
      // 阵位未满 5 人前 100% 保底必出未拥有新名宿：若当前抽中品阶池已全拥有（例如仅 1 人的稀有池），自动跨池取未拥有名宿！
      const ownedTotal = Object.values(s.roster ?? {}).filter((r) => r && r.owned).length;
      if (ownedTotal < 5) {
        const allMissing = missing.length > 0 ? missing : pool.filter((id) => !isOwned(s, id));
        pickId = rng.pick(allMissing.length > 0 ? allMissing : candidates);
      } else {
        pickId = rng.pick(missing.length > 0 && rng.next() < 0.72 ? missing : candidates);
      }
    }
    batchCounts.set(pickId, (batchCounts.get(pickId) ?? 0) + 1);
    const applied = applyCoreOnePull(s, pickId);
    s = applied.state;
    items.push(applied.item);
    if (applied.item.rarity === 'legendary') legPity = 0;
    else legPity += 1;
  }

  s = { ...s, gachaLegendaryPity: legPity };
  const summary = items
    .map((it) => {
      const tag = RARITY_LABELS[it.rarity];
      return it.kind === 'new'
        ? `新·${tag}${it.name}`
        : `重复·${tag}${it.name}${it.ticketGained ? `+${it.ticketGained}寻访帖` : it.goldGained ? `+${it.goldGained}灵石` : '+碎片'}`;
    })
    .join('、');

  return { ok: true, state: s, items, message: summary };
}

/**
 * 名宿法相池唤醒：从 69 尊历史名宿法相与古器残魂中抽取（统一消耗 1 张寻访帖）。
 */
export function pullSoulAspects(
  state: PlayerState,
  times = 1,
  _payWith: SoulRecruitCurrency = 'ticket',
): AspectPullResult {
  let s: PlayerState = { ...state, soulAspects: normalizeSoulAspects(state) };
  const n = Math.max(1, Math.min(10, Math.floor(times)));
  const totalCost = ASPECT_PULL_TICKET_COST * n;
  const rawFate = Math.max(0, Math.floor(s.currencies?.fateToken ?? 0));
  if (rawFate >= FATE_PROGRESS_PER_TICKET) {
    s = {
      ...s,
      currencies: {
        ...s.currencies,
        ticket: (s.currencies?.ticket ?? 0) + Math.floor(rawFate / FATE_PROGRESS_PER_TICKET),
        fateToken: rawFate % FATE_PROGRESS_PER_TICKET,
      },
    };
  }
  const have = getItemCount(s, 'ticket');
  if (have < totalCost) {
    return { ok: false, message: `寻访帖不足（${have}/${totalCost}）。` };
  }

  const paid = transactItems(s, { cost: [{ itemId: 'ticket', count: totalCost }] });
  if (!paid.ok) return { ok: false, message: paid.message };
  s = { ...paid.state, seed: s.seed + 1 };

  const rng = createRng(s.seed * 47 + Object.keys(s.soulAspects?.owned ?? {}).length * 13 + n * 89 + 911);
  const items: AspectPullItem[] = [];

  for (let i = 0; i < n; i += 1) {
    const rarity = rollAspectRarity(rng);
    const tierPool = SOUL_ASPECT_REGISTRY.filter((a) => a.rarity === rarity);
    const candidates: readonly SoulAspectDef[] = tierPool.length > 0 ? tierPool : SOUL_ASPECT_REGISTRY;
    const unowned = candidates.filter((a) => !s.soulAspects?.owned[a.id]);
    const picked = rng.pick(unowned.length > 0 && rng.next() < 0.78 ? unowned : candidates);
    const res = unlockSoulAspect(s, picked.id);
    s = res.state;
    items.push({
      aspectId: picked.id,
      name: picked.name,
      shortTitle: picked.shortTitle,
      rarity: picked.rarity,
      archetypeLabel: picked.archetypeLabel,
      kind: res.kind,
      fateTokenGained: res.fateTokenGained,
    });
  }

  const summary = items
    .map((it) =>
      it.kind === 'new'
        ? `唤醒·${it.shortTitle}`
        : it.kind === 'max_refund'
          ? `证道返还·${it.shortTitle}（${it.rarity === 'legendary' ? '寻访帖 +1' : '灵石礼赏'}）`
          : `残魂·${it.shortTitle}+1`,
    )
    .join('、');

  return { ok: true, state: s, items, message: summary };
}
