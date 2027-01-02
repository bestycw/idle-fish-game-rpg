import {
  autoDeployCompanion,
  pickCh1TeachRareId,
  shouldForceCh1TeachRare,
} from '../chapter/ch1TeachGate.js';
import { ensureRoster, getProgress, grantCurrency, isOwned, maxStarForTemplate, syncRosterResonance } from '../character/growth.js';
import { MAX_STAR_DUPLICATE_DUST } from './duplicateConversion.js';
import { getTemplate, UNIT_TEMPLATES } from '../character/templates.js';
import { createRng } from '../shared/rng.js';
import type { Rng } from '../shared/types.js';
import { RARITY_LABELS, type PlayerState, type Rarity, type Role } from '../shared/types.js';

/** 单抽消耗抽卡券 */
export const GACHA_TICKET_COST = 1;

/** 连续未出新卡达到该次数则软保底（若仍有未拥有） */
export const GACHA_SOFT_PITY = 8;

/** 连续未出绝品达到该次数则下一抽必出绝品（池内仍有绝品时） */
export const GACHA_LEGENDARY_PITY = 40;

/** 单抽品级概率（万分比，合计 10000 = 100%） */
export const GACHA_RARITY_BPS: ReadonlyArray<{ rarity: Rarity; bps: number }> = [
  { rarity: 'legendary', bps: 100 },
  { rarity: 'epic', bps: 1400 },
  { rarity: 'rare', bps: 3000 },
  { rarity: 'common', bps: 5500 },
];

/** 绝品基础概率 1%（不含 40 连保底） */
export const GACHA_LEGENDARY_RATE_BPS = 100;

export type GachaPullKind = 'new' | 'duplicate';

export interface GachaPullItem {
  templateId: string;
  name: string;
  rarity: Rarity;
  kind: GachaPullKind;
  /** 重复时增加的碎片数 */
  shardsGained: number;
  /** @deprecated V26 单通货收敛：满星重复改为直接返还寻访帖或灵石，不再产出寻访缘分 */
  stardustGained?: number;
  /** V26 单通货收敛：满星史诗/稀有重复直接返还的灵石 */
  goldGained?: number;
  /** V26 单通货收敛：满星传说重复直接返还的寻访帖 */
  ticketGained?: number;
}

export type GachaPullResult =
  | { ok: true; state: PlayerState; items: GachaPullItem[]; message: string }
  | { ok: false; message: string };

/** 常驻池：全部非主角模板（与主线通关无关） */
export function gachaPoolIds(_state?: PlayerState): string[] {
  return UNIT_TEMPLATES.filter((t) => !t.isHero).map((t) => t.id);
}

function ownedRoles(state: PlayerState): Set<Role> {
  const roles = new Set<Role>();
  for (const t of UNIT_TEMPLATES) {
    if (isOwned(state, t.id)) roles.add(t.role);
  }
  return roles;
}

function unownedIds(state: PlayerState): string[] {
  return gachaPoolIds(state).filter((id) => !isOwned(state, id));
}

function legendaryPoolIds(state: PlayerState): string[] {
  return gachaPoolIds(state).filter((id) => getTemplate(id)?.rarity === 'legendary');
}

const RARITY_WEIGHT: Record<Rarity, number> = {
  common: 8,
  uncommon: 8,
  rare: 5,
  epic: 3,
  legendary: 1,
};

/** 品级权 × 未拥有更高 × 缺职能 */
export function weightForPull(state: PlayerState, templateId: string): number {
  const t = getTemplate(templateId);
  if (!t || t.isHero) return 0;
  const owned = isOwned(state, templateId);
  let w = (owned ? 10 : 14) * (RARITY_WEIGHT[t.rarity] ?? 5);
  const roles = ownedRoles(state);
  if (!owned && !roles.has(t.role)) w += 16 * (RARITY_WEIGHT[t.rarity] ?? 5);
  return w;
}

/** 先定品级，再在候选 id 内按人头权重抽 */
export function rollGachaRarityTier(rng: Rng): Rarity {
  const roll = rng.int(1, 10_000);
  let acc = 0;
  for (const row of GACHA_RARITY_BPS) {
    acc += row.bps;
    if (roll <= acc) return row.rarity;
  }
  return 'common';
}

function filterIdsByRarity(ids: string[], rarity: Rarity): string[] {
  return ids.filter((id) => getTemplate(id)?.rarity === rarity);
}

function pickFromTier(
  state: PlayerState,
  candidateIds: string[],
  rng: Rng,
): string {
  const tier = rollGachaRarityTier(rng);
  const tierIds = filterIdsByRarity(candidateIds, tier);
  const pool = tierIds.length > 0 ? tierIds : candidateIds;
  return pickWeighted(state, pool, rng);
}

function pickWeighted(state: PlayerState, ids: string[], rng: Rng): string {
  const weights = ids.map((id) => weightForPull(state, id));
  const total = weights.reduce((s, w) => s + w, 0);
  let roll = rng.int(1, Math.max(1, total));
  for (let i = 0; i < ids.length; i += 1) {
    roll -= weights[i]!;
    if (roll <= 0) return ids[i]!;
  }
  return ids[ids.length - 1]!;
}

function applyOnePull(state: PlayerState, templateId: string): { state: PlayerState; item: GachaPullItem } {
  const t = getTemplate(templateId)!;
  const progress = { ...getProgress(state, templateId) };
  if (!progress.owned) {
    const hero = getProgress(state, 'hero');
    progress.owned = true;
    progress.level = Math.max(progress.level, hero.level);
    progress.exp = hero.exp;
    progress.cardShards = progress.cardShards ?? 0;
    return {
      state: syncRosterResonance({
        ...state,
        roster: { ...state.roster, [templateId]: progress },
      }),
      item: { templateId, name: t.name, rarity: t.rarity, kind: 'new', shardsGained: 0 },
    };
  }
  const atMax = progress.star >= maxStarForTemplate(templateId);
  const ticketGained = atMax && t.rarity === 'legendary' ? 1 : 0;
  const goldGained = atMax && t.rarity !== 'legendary' ? (t.rarity === 'epic' ? 180 : 100) : 0;
  progress.cardShards = (progress.cardShards ?? 0) + (atMax ? 0 : 1);
  let next: PlayerState = {
    ...state,
    roster: { ...state.roster, [templateId]: progress },
  };
  if (ticketGained > 0) {
    next = { ...next, currencies: { ...next.currencies, ticket: (next.currencies.ticket ?? 0) + ticketGained } };
  }
  if (goldGained > 0) {
    next = { ...next, gold: (next.gold ?? 0) + goldGained };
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
 * 常驻池抽卡。优先出新卡补职能；重复卡变碎片（升星优先消耗）。
 */
export function pullGacha(state: PlayerState, times = 1): GachaPullResult {
  let s = ensureRoster(state);
  const n = Math.max(1, Math.min(10, Math.floor(times)));
  const cost = GACHA_TICKET_COST * n;
  const tickets = s.currencies.ticket ?? 0;
  if (tickets < cost) {
    return { ok: false, message: `寻访帖不足（${tickets}/${cost}）。` };
  }

  const legPitySeed = s.gachaLegendaryPity ?? 0;
  const rng = createRng(
    s.seed + s.gachaPity * 17 + legPitySeed * 29 + (s.currencies.ticket ?? 0) * 3 + n * 91,
  );
  s = {
    ...s,
    currencies: { ...s.currencies, ticket: tickets - cost },
    seed: s.seed + 1,
  };

  const items: GachaPullItem[] = [];
  let pity = s.gachaPity;
  let legPity = Math.max(0, s.gachaLegendaryPity ?? 0);

  let teachAutoDeployed: string | null = null;
  for (let i = 0; i < n; i += 1) {
    const missing = unownedIds(s);
    const legPool = legendaryPoolIds(s);
    let pickId: string;
    const forceTeach = i === 0 && shouldForceCh1TeachRare(s);
    // 第一章教学：战败发券后的抽卡，强制出池内良品（蓝）
    if (forceTeach) {
      pickId = pickCh1TeachRareId(s);
    } else if (legPool.length > 0 && legPity + 1 >= GACHA_LEGENDARY_PITY) {
      pickId = pickWeighted(s, legPool, rng);
    } else if (missing.length > 0 && pity + 1 >= GACHA_SOFT_PITY) {
      pickId = pickFromTier(s, missing, rng);
    } else {
      pickId = pickFromTier(s, gachaPoolIds(s), rng);
    }
    const applied = applyOnePull(s, pickId);
    s = applied.state;
    items.push(applied.item);
    if (applied.item.rarity === 'legendary') legPity = 0;
    else legPity += 1;
    if (applied.item.kind === 'new') pity = 0;
    else pity += 1;
    if (forceTeach && applied.item.kind === 'new') {
      const before = s.formation?.[pickId];
      s = autoDeployCompanion(s, pickId);
      if (s.formation?.[pickId] != null && before == null) {
        teachAutoDeployed = applied.item.name;
      }
    }
  }

  s = { ...s, gachaPity: pity, gachaLegendaryPity: legPity };
  const summary = items
    .map((it) => {
      const tag = RARITY_LABELS[it.rarity];
      return it.kind === 'new'
        ? `新·${tag}${it.name}`
        : `重复·${tag}${it.name}${it.ticketGained ? `+${it.ticketGained}寻访帖` : it.goldGained ? `+${it.goldGained}灵石` : '+碎片'}`;
    })
    .join('、');
  const deployHint = teachAutoDeployed
    ? `已自动上阵「${teachAutoDeployed}」，可在布阵页调整，并用经验丹培养新伙伴。`
    : '';
  return {
    ok: true,
    state: s,
    items,
    message: deployHint ? `${summary}。${deployHint}` : summary,
  };
}
