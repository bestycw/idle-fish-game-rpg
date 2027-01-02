import { getItemCount, transactItems, type ItemStack } from '../items/ledger.js';
import { normalizeExpeditionMeta } from '../expedition/realms.js';
import { normalizeDaoCodex } from '../traits/enlightenment.js';
import type { PlayerState } from '../shared/types.js';
import type { BlessingTag } from '../expedition/blessings.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 《摸鱼修仙》五大核心资源总纲（Single Source of Truth）
 * 1. 灵石 (gold)         : 通用软通货（坊市、强化/洗练、行脚商、法相升阶）
 * 2. 寻访帖 (ticket)     : 横向广度唯一抽卡通货（名宿寻访 + 法相唤醒，全游彻底移除寻访缘分双轨）
 * 3. 修为 (xiuwei)       : 纵向冲脉（周天吐纳十重经脉、境界突破与道友追赶）
 * 4. 器魂材 (碎片+淬灵石): 纵向养装（6槽定向锻造、强化、洗练）
 * 5. 悟道印 (灵印+心境)  : 策略探索（秘境灵枢、道藏揭秘、开局祈愿、宝库换寻访帖）
 * ═══════════════════════════════════════════════════════════════════════════
 */

export type CoreResourcePillarId = 'gold' | 'ticket' | 'fate_token' | 'xiuwei' | 'gear_mats' | 'dao_seal';

export interface CoreResourcePillarDef {
  id: CoreResourcePillarId;
  name: string;
  shortName: string;
  role: string;
  sources: string;
  sinks: string;
}

export const CORE_RESOURCE_PILLARS: readonly CoreResourcePillarDef[] = [
  {
    id: 'gold',
    name: '灵石',
    shortName: '灵',
    role: '通用软通货 · 日常润滑',
    sources: '秘境行、摸鱼道场、破劫飞升',
    sinks: '坊市购货、装备强化洗炼、秘境行脚商与洗签',
  },
  {
    id: 'ticket',
    name: '寻访帖',
    shortName: '帖',
    role: '名宿与法相唯一抽卡通货',
    sources: '秘境历练攒帖、每日补给、破劫首通、悟道宝库兑换、坊市',
    sinks: '寻访核心道友、唤醒名宿法相（均 1 帖/抽）',
  },
  {
    id: 'xiuwei',
    name: '修为',
    shortName: '修',
    role: '冲脉专线 · 周天吐纳与破境',
    sources: '摸鱼道场（主产）、秘境、破劫',
    sinks: '周天吐纳冲重、大境突破与道友境界追赶（与培元丹升级各司其职）',
  },
  {
    id: 'gear_mats',
    name: '器魂材',
    shortName: '器',
    role: '养装专线 · 碎片与淬灵石',
    sources: '秘境行、破劫飞升、分解装备、摸鱼道场',
    sinks: '6 槽定向锻造、装备强化、词缀洗炼',
  },
  {
    id: 'dao_seal',
    name: '悟道印',
    shortName: '印',
    role: '肉鸽 × 道藏统一战略通货',
    sources: '秘境结算、古碑参悟、摸鱼奇闻、破劫',
    sinks: '秘境灵枢、开局流派祈愿、道藏揭秘、宝库换寻访帖',
  },
] as const;

export const EXPEDITION_PRAYER_COST = 6;
export const EXPEDITION_PRAYER_TAGS: readonly Exclude<BlessingTag, '贪婪'>[] = [
  '破盾',
  '连携',
  '续航',
  '暗影',
  '爆发',
] as const;

/** 统一读取「悟道印」总余额（合并秘境灵印 expeditionMeta.seals 与道藏心境 daoCodex.mindset）。 */
export function getDaoSealBalance(player: PlayerState): number {
  const seals = normalizeExpeditionMeta(player.expeditionMeta).seals;
  const mindset = normalizeDaoCodex(player.daoCodex).mindset;
  return seals + mindset;
}

/** 原子发放统一「悟道印」（写入 expeditionMeta.seals）。 */
export function grantDaoSeals(player: PlayerState, amount: number): PlayerState {
  const n = Math.max(0, Math.floor(amount));
  if (n <= 0) return player;
  const meta = normalizeExpeditionMeta(player.expeditionMeta);
  return {
    ...player,
    expeditionMeta: { ...meta, seals: meta.seals + n },
  };
}

/**
 * 原子扣减统一「悟道印」：
 * prefer = 'seals' 先扣 expeditionMeta.seals 不足再扣 daoCodex.mindset；
 * prefer = 'mindset' 先扣 daoCodex.mindset 不足再扣 expeditionMeta.seals（100% 兼容既有单测）。
 */
export function spendDaoSeals(
  player: PlayerState,
  amount: number,
  prefer: 'seals' | 'mindset' = 'seals',
): { ok: boolean; state: PlayerState; message: string } {
  const cost = Math.max(0, Math.floor(amount));
  if (cost <= 0) return { ok: true, state: player, message: '' };
  const meta = normalizeExpeditionMeta(player.expeditionMeta);
  const codex = normalizeDaoCodex(player.daoCodex);
  const total = meta.seals + codex.mindset;
  if (total < cost) {
    return { ok: false, state: player, message: `悟道印不足（需 ${cost}，当前 ${total}）。` };
  }
  let nextSeals = meta.seals;
  let nextMindset = codex.mindset;
  if (prefer === 'mindset') {
    const takeMind = Math.min(nextMindset, cost);
    nextMindset -= takeMind;
    nextSeals -= cost - takeMind;
  } else {
    const takeSeals = Math.min(nextSeals, cost);
    nextSeals -= takeSeals;
    nextMindset -= cost - takeSeals;
  }
  return {
    ok: true,
    state: {
      ...player,
      expeditionMeta: { ...meta, seals: nextSeals },
      daoCodex: { ...codex, mindset: nextMindset },
    },
    message: '',
  };
}

export interface DaoSealExchangeOffer {
  id: string;
  name: string;
  blurb: string;
  costSeals: number;
  gains: readonly ItemStack[];
}

/** 悟道印永久宝库（防满级溢出，随时可换寻访帖 / 器魂材 / 修为 / 秘境三宝） */
export const DAO_SEAL_EXCHANGE_OFFERS: readonly DaoSealExchangeOffer[] = [
  {
    id: 'dao_ex_fate',
    name: '寻访帖 ×1',
    blurb: '以悟道印凝炼 1 张寻访帖，直通核心名宿寻访与法相唤醒。',
    costSeals: 25,
    gains: [{ itemId: 'ticket', count: 1 }],
  },
  {
    id: 'dao_ex_gear',
    name: '器魂锻材 · 碎片×6 + 淬灵石×6',
    blurb: '换取 6 槽装备定向锻造与强化的核心器魂材料。',
    costSeals: 15,
    gains: [
      { itemId: 'equipment_fragments', count: 6 },
      { itemId: 'enhance_stone', count: 6 },
    ],
  },
  {
    id: 'dao_ex_xiuwei',
    name: '凝神灌顶 · 修为 +120',
    blurb: '化悟道印为精纯修为，快速推进周天吐纳冲重与境界突破。',
    costSeals: 12,
    gains: [{ itemId: 'xiuwei', count: 120 }],
  },
  {
    id: 'dao_ex_supplies',
    name: '行囊补给 · 调息丹×2 + 引魔香×1 + 悟道茶×1',
    blurb: '备齐冲刺高煞阶秘境所需的全部策略丹香。',
    costSeals: 10,
    gains: [
      { itemId: 'cons_battle_rations', count: 2 },
      { itemId: 'cons_encounter_charm', count: 1 },
      { itemId: 'cons_wudao_tea', count: 1 },
    ],
  },
] as const;

function treasuryScaleTier(player: PlayerState): number {
  let maxTier = 0;
  let maxLv = 1;
  for (const r of Object.values(player.roster ?? {})) {
    if (!r || !r.owned) continue;
    if ((r.breakthroughTier ?? 0) > maxTier) maxTier = r.breakthroughTier ?? 0;
    if ((r.level ?? 1) > maxLv) maxLv = r.level ?? 1;
  }
  return Math.max(maxTier, Math.floor(maxLv / 120));
}

/** V22.1 G4：悟道宝库动态货单（凝神灌顶修为随大境/千级扩容，120 → 最高 600） */
export function getDaoSealExchangeOffers(player: PlayerState): DaoSealExchangeOffer[] {
  const scale = Math.min(5, 1 + treasuryScaleTier(player) * 0.45);
  const scaledXiuwei = Math.round(120 * scale);
  return DAO_SEAL_EXCHANGE_OFFERS.map((offer) =>
    offer.id === 'dao_ex_xiuwei'
      ? {
          ...offer,
          name: `凝神灌顶 · 修为 +${scaledXiuwei}`,
          blurb: '化悟道印为精纯修为（随大境扩容），直助破境与周天吐纳。',
          gains: [{ itemId: 'xiuwei', count: scaledXiuwei }],
        }
      : offer,
  );
}

export function exchangeDaoSeals(
  player: PlayerState,
  offerId: string,
): { ok: boolean; state: PlayerState; message: string } {
  const offer = getDaoSealExchangeOffers(player).find((o) => o.id === offerId);
  if (!offer) return { ok: false, state: player, message: '未知宝库兑换项。' };
  const spent = spendDaoSeals(player, offer.costSeals, 'seals');
  if (!spent.ok) return spent;
  const tx = transactItems(spent.state, { gain: offer.gains });
  if (!tx.ok) return { ok: false, state: player, message: tx.message };
  return {
    ok: true,
    state: tx.state,
    message: `✦ 已消耗 ${offer.costSeals} 悟道印，换得【${offer.name}】！`,
  };
}

export interface CoreResourceSnapshot {
  gold: number;
  tickets: number;
  fateProgress: number;
  /** @deprecated 保留字段，等于当前寻访缘分余数 (0..99) */
  fateToken: number;
  xiuwei: number;
  fragments: number;
  enhanceStones: number;
  daoSeals: number;
  legacyClutterCount: number;
}

export function getCoreResourceSnapshot(player: PlayerState): CoreResourceSnapshot {
  const stardust = player.currencies?.stardust ?? 0;
  const rerollDust = player.rerollDust ?? 0;
  const gemCount = (player.gems ?? []).reduce((sum, g) => sum + Math.max(0, g.count), 0);
  const morphCount = (player.morphStones ?? []).length;
  const fateProgress = Math.max(0, Math.floor(player.currencies?.fateToken ?? 0)) % 100;
  return {
    gold: player.gold ?? 0,
    tickets: getItemCount(player, 'ticket'),
    fateProgress,
    fateToken: fateProgress,
    xiuwei: player.currencies?.xiuwei ?? 0,
    fragments: player.equipmentFragments ?? 0,
    enhanceStones: player.enhanceStones ?? 0,
    daoSeals: getDaoSealBalance(player),
    legacyClutterCount: stardust + rerollDust + gemCount + morphCount,
  };
}

/**
 * 一键无损归并旧版零散材料（星尘→寻访缘分/寻访帖、洗练砂/旧宝石/形胚→淬灵石；经验丹为合法养人资产不再销毁！）
 * 让旧档资产无缝进入五大统一资源体系，只增不减！
 */
export function consolidateLegacyResources(player: PlayerState): {
  ok: boolean;
  state: PlayerState;
  message: string;
} {
  const stardust = Math.max(0, Math.floor(player.currencies?.stardust ?? 0));
  const rerollDust = Math.max(0, Math.floor(player.rerollDust ?? 0));
  const gemRows = (player.gems ?? []).filter((g) => g.count > 0);
  const gemTotal = gemRows.reduce((s, g) => s + g.count, 0);
  const morphTotal = (player.morphStones ?? []).length;

  if (stardust + rerollDust + gemTotal + morphTotal <= 0) {
    return { ok: false, state: player, message: '行囊已十分整洁，无需归并旧材。' };
  }

  const gains: ItemStack[] = [];
  const notes: string[] = [];
  if (stardust > 0) {
    const tix = Math.max(1, Math.ceil(stardust / 100));
    gains.push({ itemId: 'ticket', count: tix });
    notes.push(`寻访帖 +${tix}`);
  }
  const stonesGained = rerollDust + gemTotal * 2 + morphTotal * 3;
  if (stonesGained > 0) {
    gains.push({ itemId: 'enhance_stone', count: stonesGained });
    notes.push(`淬灵石 +${stonesGained}`);
  }

  const costs: ItemStack[] = [
    ...(stardust > 0 ? [{ itemId: 'stardust', count: stardust }] : []),
    ...(rerollDust > 0 ? [{ itemId: 'reroll_dust', count: rerollDust }] : []),
  ];
  // 宝石与旧形胚直接清空并用 gains 发放对应淬灵石
  const stripped: PlayerState =
    gemTotal > 0 || morphTotal > 0 ? { ...player, gems: [], morphStones: [] } : player;
  const tx = transactItems(stripped, { cost: costs, gain: gains, allowDisabled: true });
  if (!tx.ok) return { ok: false, state: player, message: tx.message };

  return {
    ok: true,
    state: tx.state,
    message: `✦ 旧材归并完成：${notes.join(' · ')}！`,
  };
}
