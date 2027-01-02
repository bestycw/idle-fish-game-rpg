import type { BattleState, Equipment, GridSlot, PlayerState, UnitRuntime } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty, normalizeFormation } from '../formation/formation.js';
import { ALL_SLOTS } from '../formation/grid.js';
import { getTemplate } from '../character/templates.js';
import { expToNextLevel, getProgress } from '../character/growth.js';
import { tierForLevel } from '../character/realmLadder.js';
import { grantCrossedMilestones } from '../character/milestones.js';
import { grantDeployedBattleExp } from '../reward/battleExp.js';
import { grantRecruitChallengeProgress } from '../reward/recruitProgress.js';
import { wearBandFromLevel, wearBandFromRealm } from '../equipment/wear.js';
import { itemLevelRangeForEffectiveTier, RARITY_MULTIPLIER } from '../equipment/catalog/rarity.js';
import { equipmentDisplayName } from '../equipment/displayName.js';
import { SOUL_ASPECT_REGISTRY, unlockSoulAspect } from '../character/soulAspects.js';
import { grantSecretDiscovery, normalizeDaoOpen } from '../chapter/daoOpen.js';
import { getGameProgression } from '../chapter/progressiveDisclosure.js';
import { buildCausalGraph } from '../traits/causalForge.js';
import { detectActiveHiddenAspectDuos } from '../traits/shadows.js';
import { characterPower } from '../equipment/power.js';
import { ENCOUNTERS } from '../dungeon/encounters.js';
import { generateSourceDrop, getSourceDropProfile, isNamedGear, recordNamedLoot, signatureGearForDungeon } from '../equipment/sourceLoot.js';
import { EXPEDITION_ADVANCED_GEAR_POOLS, getAdvancedGear } from '../equipment/advancedGear.js';
import { generateEquipment } from '../equipment/generate.js';
import { getSetDef } from '../equipment/sets.js';
import { CORE_EQUIP_SLOTS } from '../equipment/coreSlots.js';
import { STAMINA_MAX, trySpendStamina } from '../stamina/stamina.js';
import { getItemCount, transactItems } from '../items/ledger.js';
import { runExpeditionEventHooks } from '../plugins/lifecycleHooks.js';
import { prepareShadows, type Art } from '../traits/shadows.js';
import { prepareTwin } from '../traits/twin.js';
import { prepareField } from '../traits/fields.js';
import { settleDaoProgress, normalizeDaoCodex } from '../traits/enlightenment.js';
import { extractBattleTelemetry } from '../traits/combatDummy.js';
import { EMPTY_SETTLEMENT } from '../reward/battleSettlement.js';
import {
  getProgressionBand,
  resolveExpeditionGearLootSpec,
  resolveMaxBlessingTier,
} from '../chapter/progressionLadder.js';
import {
  clampTreasureToMaxTier,
  getTreasureProgressionStage,
  grantHeavenlyTreasure,
  HEAVENLY_TREASURE_MAP,
  resolveExpeditionTreasureDropSpec,
  rollHeavenlyTreasure,
  type TreasureId,
} from '../equipment/natalArtifact.js';
import {
  applyExpeditionBlessingsOnStart,
  BLESSING_TIER_META,
  computeActiveSynergies,
  computeBlessingPoolOdds,
  EXPEDITION_BLESSINGS,
  EXPEDITION_BLESSING_MAP,
  rollTieredBlessings,
  sortBlessingIdsByTierDesc,
  type BlessingPoolOdds,
  type BlessingPoolTier,
  type BlessingTag,
} from './blessings.js';
import {
  applyRealmLawOnStart,
  ascensionLootMultiplier,
  DEMON_INFUSIONS,
  getExpeditionRealm,
  getExpeditionTalentLevel,
  getShaTierSpec,
  isMaidenExpeditionEligible,
  MAX_DEMON_INFUSIONS,
  MAX_SHA_TIER,
  maxInfusionsForRealm,
  normalizeExpeditionMeta,
  previewDemonBoss,
  unlockedShaTierForRealm,
  type ExpeditionRealmId,
} from './realms.js';
import {
  consumeLucidBlessing,
  getKarmaTier,
  normalizeKarmaState,
  settleExpeditionKarma,
} from './karmaTribulation.js';

/** 经济配置开关：Web/小游戏默认双轨灵气（有体力满额、0体力自由探索每日限2次轻量赏金，超额后无限0产试阵）。 */
export const FREE_EXPLORE_DAILY_REWARD_LIMIT = 2;

export const EXPEDITION_ECONOMY_CONFIG = {
  empoweredStaminaCost: 10,
  freeExploreLootMultiplier: 0.35,
  defeatSalvageRatio: 0.25,
  reserveHealPerDepth: 0.25,
  rationsHealRatio: 0.35,
  freeStaminaMode: false,
} as const;

function expeditionDayKey(now = Date.now()): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 查询今日「0 体力自由探索」剩余可领轻量赏金次数（0 次后仍可无限试阵演练，不产经济资源） */
export function getFreeExploreRewardsRemaining(player: PlayerState, now = Date.now()): number {
  const meta = normalizeExpeditionMeta(player.expeditionMeta);
  const today = expeditionDayKey(now);
  const used = meta.freeExploreRewardDay === today ? (meta.freeExploreRewardCount ?? 0) : 0;
  return Math.max(0, FREE_EXPLORE_DAILY_REWARD_LIMIT - used);
}

export const RATIONS_ITEM_ID = 'cons_battle_rations';
export const CHARM_ITEM_ID = 'cons_encounter_charm';
export const TEA_ITEM_ID = 'cons_wudao_tea';

export type ExpeditionMode = 'empowered' | 'free_explore';
export type ExpeditionNodeKind =
  | 'skirmish'
  | 'elite'
  | 'stele'
  | 'anomaly'
  | 'campfire'
  | 'merchant'
  | 'retreat'
  | 'boss';

export interface ExpeditionMerchantOffer {
  id: string;
  kind: 'blessing' | 'item';
  refId: string;
  label: string;
  blurb: string;
  costGold: number;
  sold?: boolean;
}

export const EXPEDITION_REROLL_GOLD_STEPS = [35, 70, 140] as const;
export const EXPEDITION_REROLL_GOLD_COST = EXPEDITION_REROLL_GOLD_STEPS[0];
export const EXPEDITION_MAX_PAID_REROLLS_PER_DRAFT = EXPEDITION_REROLL_GOLD_STEPS.length;

export type ExpeditionChainKey =
  | 'chain_sword'
  | 'chain_pill'
  | 'chain_mirror'
  | 'chain_seal'
  | 'chain_altar';

export interface ExpeditionEventOption {
  id: string;
  label: string;
  blurb: string;
  effect:
    | 'blood_for_blessing'
    | 'meditate_mindset'
    | 'scavenge_supplies'
    | 'trigger_anomaly'
    | 'bypass_anomaly'
    | 'camp_heal'
    | 'camp_qi'
    | 'camp_mindset'
    | 'tomb_loot'
    | 'overclock_altar'
    | 'gamble_blessing'
    | 'bounty_blessing'
    | 'spring_bottle'
    | 'chain_foreshadow'
    | 'chain_payoff';
  blessingId?: string;
  chainKey?: ExpeditionChainKey;
}

export interface ExpeditionNode {
  id: string;
  depth: number;
  lane: number;
  kind: ExpeditionNodeKind;
  title: string;
  hint: string;
  encounterId?: string;
  anomalyActive?: boolean;
  eventOptions?: ExpeditionEventOption[];
  merchantOffers?: ExpeditionMerchantOffer[];
}

export interface ExpeditionBagLoot {
  gold: number;
  fragments: number;
  enhanceStones: number;
  herbs: number;
  spiritOre: number;
  equipment: Equipment[];
  treasures?: TreasureId[];
  discoveredResonances: string[];
  enlightenedLabels: string[];
}

export interface ExpeditionRun {
  schema: 1;
  id: string;
  realmId: ExpeditionRealmId;
  mode: ExpeditionMode;
  seed: number;
  depth: number;
  maxDepth: number;
  /** 深入风险加码倍率（每越过一次撤离阵或激发异象递增） */
  riskMultiplier: number;
  /** 本局使用引魔香额外奇物掉率 */
  charmActive?: boolean;
  /** 炼魔台喂给终层魔主的额外法则 */
  demonInfusions: Art['key'][];
  /** 当前 5 主力出战站位 */
  formation: Partial<Record<string, GridSlot>>;
  /** 2 名候补板凳角色（跨场每层休整自动回血 25%） */
  reserves: string[];
  /** 全员（主力+候补）跨场血量比例 0..1 */
  hpRatios: Record<string, number>;
  /** 下一场战斗开局额外灵气（营火磨枪） */
  nextBattleBonusQi: number;
  /** 当前选定的煞阶（0=凡尘，1~10=一煞~十煞） */
  shaTier?: number;
  /** 本局是否使用了开局祈愿及真实扣除拆分（用于 1 层无损返回原路退还，杜绝心境洗灵印） */
  focusTag?: BlessingTag;
  focusTagPaidSeals?: number;
  focusTagPaidMindset?: number;
  /** 本趟是否为该卷秘境真实首次通关（仅首次通关展示首通礼赏，防 2/3 趟重复误标） */
  firstRealmCleared?: boolean;
  /** 已拾取的秘境局内法则祝福 */
  blessings: string[];
  /** 同名秘宝叠重（1~3重，升重放大效果） */
  blessingStacks?: Record<string, number>;
  /** 剩余免费「三选一洗签重抽」次数（来自灵枢天赋） */
  rerollsLeft?: number;
  /** 本局累计洗签次数（保证洗签随机种子可复现且不重复） */
  rerollCount?: number;
  /** 本轮三选一已使用的付费洗签次数（每轮上限 3 次，费用 35→70→140 递增） */
  draftPaidRerolls?: number;
  /** 当前三选一展示用的四阶动态气运概率表 */
  pendingPoolOdds?: BlessingPoolOdds;
  /** 新手首趟秘境：0体力满额体验标记（取消时不额外返还体力） */
  maidenFree?: boolean;
  /** 本局实际打赢的战斗场次（用于识别 0 战非战斗路径瞬撤，堵死 0 体力 0 战白嫖悟道印与劫气） */
  battlesWon?: number;
  /** 若为「开局赐福」触发的第 1 层三选一，选完回到第 1 层而非跳第 2 层 */
  pendingDraftIsOpening?: boolean;
  /** 已埋下的跨层连锁奇遇暗线（前层埋伏笔，后层必爆鸿蒙/仙品奇遇） */
  chainFlags?: ExpeditionChainKey[];
  /** 本局已结算过的连锁奇遇 */
  completedChains?: ExpeditionChainKey[];
  /** 本局结算时获得的永久「秘境灵印」数量 */
  earnedSeals?: number;
  /** 若本局通关解锁了更高煞阶，记录新解锁的煞阶号 */
  unlockedNextShaTier?: number;
  /** 开局锁定的天机劫气快照（0~100） */
  karmaHeatSnapshot?: number;
  /** 本局是否享有斩破心魔后的「道心通明」顺风祝福（每战 +20气 +12%盾 +1免费洗签） */
  lucidActive?: boolean;
  /** 本局在传送阵主动放弃撤离加码深入的次数 */
  pushedDeeperCount?: number;
  /** 本局结算时的天机劫气变动值（如 +16 / -18） */
  karmaDelta?: number;
  /** 当前层可选岔路节点（迷雾只揭示当前层） */
  currentChoices: ExpeditionNode[];
  /** 若处于事件/营火/行脚商/撤离抉择中，记录当前选中节点 */
  activeNode?: ExpeditionNode;
  /** 暂存战利品（撤离/通关全额入袋；战败仅带出 40% 保底基础材） */
  bag: ExpeditionBagLoot;
  /** 最近一场秘境战果摘要（含真实触发次数、因果占比与本战具体掉落清单） */
  lastBattleSummary?: {
    won: boolean;
    title: string;
    turns: number;
    chains: number;
    resonances: string[];
    logTail: string[];
    totalDamage?: number;
    ruleDamageSharePct?: number;
    maxChainDepth?: number;
    topTriggers?: { name: string; count: number }[];
    highlightLines?: string[];
    lootDelta?: {
      gold: number;
      fragments: number;
      enhanceStones: number;
      herbs: number;
      equipmentNames: string[];
      treasureNames?: string[];
    };
  };
  /** 上一层古碑变体序号（防止「残血豪赌台」连续两层重复刷出） */
  lastSteleVariant?: number;
  /** 击败精英/异象后的三选一局内祝福候选 */
  pendingBlessingChoices?: string[];
  phase: 'choosing' | 'event' | 'merchant' | 'retreat_choice' | 'blessing_pick' | 'finished';
  outcome?: 'cleared' | 'retreated' | 'defeated';
  history: string[];
}

export interface ExpeditionActionResult {
  ok: boolean;
  state: PlayerState;
  message: string;
  battle?: BattleState;
}

function emptyBag(): ExpeditionBagLoot {
  return {
    gold: 0,
    fragments: 0,
    enhanceStones: 0,
    herbs: 0,
    spiritOre: 0,
    equipment: [],
    treasures: [],
    discoveredResonances: [],
    enlightenedLabels: [],
  };
}

function pickReserves(player: PlayerState, formation: Partial<Record<string, GridSlot>>): string[] {
  const deployed = new Set(Object.keys(formation));
  const limit = getExpeditionTalentLevel(player, 'talent_third_reserve') > 0 ? 3 : 2;
  return Object.entries(player.roster)
    .filter(([id, row]) => row.owned && !deployed.has(id) && Boolean(getTemplate(id)))
    .sort((a, b) => characterPower(player, b[0]) - characterPower(player, a[0]))
    .slice(0, limit)
    .map(([id]) => id);
}

function ownedStacksFromRun(run: Pick<ExpeditionRun, 'blessings' | 'blessingStacks'>): Record<string, number> {
  const map: Record<string, number> = {};
  for (const id of run.blessings) {
    const raw = run.blessingStacks?.[id];
    map[id] = typeof raw === 'number' && raw >= 1 ? Math.min(3, Math.floor(raw)) : 1;
  }
  return map;
}

function grantRunBlessing(
  run: Pick<ExpeditionRun, 'blessings' | 'blessingStacks'>,
  blessingId: string,
): {
  blessings: string[];
  blessingStacks: Record<string, number>;
  newRank: number;
  activatedSynergyName?: string;
} {
  const def = EXPEDITION_BLESSING_MAP.get(blessingId);
  const cap = def?.maxRank ?? 3;
  const prevStacks = ownedStacksFromRun(run);
  const prevRank = prevStacks[blessingId] ?? 0;
  const newRank = Math.min(cap, prevRank + 1);
  const blessings = run.blessings.includes(blessingId) ? [...run.blessings] : [...run.blessings, blessingId];
  const blessingStacks = { ...prevStacks, [blessingId]: newRank };
  const prevSynIds = new Set(computeActiveSynergies(run.blessings).map((s) => s.id));
  const newSyns = computeActiveSynergies(blessings).filter((s) => !prevSynIds.has(s.id));
  return {
    blessings,
    blessingStacks,
    newRank,
    activatedSynergyName: newSyns[0]?.name,
  };
}

function clampTierToMax(
  tier: BlessingPoolTier,
  maxTier?: BlessingPoolTier,
): BlessingPoolTier {
  if (!maxTier) return tier;
  return BLESSING_TIER_META[tier].order > BLESSING_TIER_META[maxTier].order ? maxTier : tier;
}

function resolveRunBlessingMaxTier(
  run: Pick<ExpeditionRun, 'realmId' | 'depth' | 'shaTier' | 'demonInfusions' | 'maidenFree'>,
  isAnomaly = false,
): ReturnType<typeof resolveMaxBlessingTier> {
  return resolveMaxBlessingTier({
    realmId: run.realmId,
    shaTier: run.shaTier ?? 0,
    isMaiden: run.maidenFree,
    isAnomaly,
    infusionCount: run.demonInfusions.length,
  });
}

function computeRunOdds(
  player: PlayerState,
  run: Pick<ExpeditionRun, 'realmId' | 'depth' | 'maxDepth' | 'shaTier' | 'demonInfusions' | 'karmaHeatSnapshot' | 'maidenFree'>,
  isAnomaly = false,
): BlessingPoolOdds {
  if (run.maidenFree) {
    return { mortal: 44, spirit: 34, mystic: 22, earth: 0, immortal: 0, primordial: 0 };
  }
  const karmaTier = getKarmaTier(run.karmaHeatSnapshot ?? normalizeKarmaState(player.karma).heat);
  const maxTier = resolveRunBlessingMaxTier(run, isAnomaly);
  return computeBlessingPoolOdds({
    depth: run.depth,
    maxDepth: run.maxDepth,
    shaTier: run.shaTier ?? 0,
    infusionCount: run.demonInfusions.length,
    luckTalentLv: getExpeditionTalentLevel(player, 'talent_luck') + karmaTier.luckBonus,
    isVoidAbyss: run.realmId === 'realm_void_abyss',
    isAnomaly,
    maxTier,
  });
}

function blessingMerchantCost(tier: BlessingPoolTier, merchantLv: number): number {
  const base =
    tier === 'primordial'
      ? 56
      : tier === 'immortal'
        ? 42
        : tier === 'earth'
          ? 34
          : tier === 'mystic'
            ? 28
            : tier === 'spirit'
              ? 24
              : 18;
  return Math.max(10, Math.round(base * (1 - merchantLv * 0.15)));
}

interface LayerGenContext {
  ownedStacks: Record<string, number>;
  odds: BlessingPoolOdds;
  anomalyOdds?: BlessingPoolOdds;
  merchantLv: number;
  campfireForgeLv: number;
  chainFlags: ExpeditionChainKey[];
  completedChains: ExpeditionChainKey[];
  focusTag?: BlessingTag;
  pushedDeeperCount?: number;
  maidenFree?: boolean;
  canAffordMerchant?: boolean;
  lastSteleVariant?: number;
  shaTier?: number;
  infusionCount?: number;
  realmId?: ExpeditionRealmId;
  maxTier?: BlessingPoolTier;
  anomalyMaxTier?: BlessingPoolTier;
  lockedBlessingIds?: ReadonlySet<string>;
  hasCausalForge?: boolean;
  allowCharm?: boolean;
  allowSeals?: boolean;
  allowFragments?: boolean;
  mode?: ExpeditionMode;
  freeExploreOverCap?: boolean;
}

/** 按玩家当前已解锁系统 + 实际出战阵容配置过滤无效死牌（无奶/无异常/0自编法阵/0挂法相/无分身绝不推送白板或纯扣血魔契！） */
function computeLockedBlessingIds(player: PlayerState): Set<string> {
  const prog = getGameProgression(player);
  const locked = new Set<string>();
  const activeCustomLaws = (player.customLaws ?? []).filter((l) => l && l.enabled !== false);
  if (!prog.features.causalForge || activeCustomLaws.length === 0) {
    locked.add('blessing_law_overclock');
    locked.add('blessing_pact_blood_law');
    locked.add('blessing_chain_no_decay');
    locked.add('blessing_primordial_all_in_one');
    locked.add('blessing_primordial_echo');
  }
  const deployedIds = Object.keys(normalizeFormation(player.formation));
  const hasMountedAspect =
    prog.features.soulAspects &&
    deployedIds.some((id) => Boolean(player.soulAspects?.mounted?.[id]));
  if (!hasMountedAspect) {
    locked.add('blessing_aspect_echo');
  }
  const hasShadowBuild =
    Boolean(player.twin?.hasTwin) &&
    ((player.twin?.arts?.length ?? 0) > 0 || activeCustomLaws.some((l) => l.effect === 'summon_shade'));
  if (!hasShadowBuild) {
    locked.add('blessing_shadow_bloom');
  }
  // 检查出战阵容是否具备治疗/回春能力与异常（流血/中毒/灼烧）施加能力
  const party = buildPlayerParty(player);
  const hasHealerOrRegen =
    party.some(
      (u) =>
        u.skill?.tags?.includes('heal') ||
        u.skill?.effects?.some((fx) => fx.kind === 'heal' || fx.kind === 'self_regen' || fx.kind === 'follow_heal' || fx.kind === 'heal_on_skill'),
    ) ||
    activeCustomLaws.some((l) => l.effect === 'heal_party') ||
    Boolean(player.natalArtifact?.equippedPowers?.includes('treasure_crimson_heart'));
  if (!hasHealerOrRegen) {
    locked.add('blessing_overheal_spear');
  }
  const hasDotApplier =
    party.some((u) =>
      u.skill?.applyStatus?.some((st) => st.statusId === 'bleed' || st.statusId === 'poison' || st.statusId === 'burn'),
    ) ||
    activeCustomLaws.some((l) => l.effect === 'apply_bleed' || l.effect === 'apply_poison') ||
    Boolean(player.natalArtifact?.equippedPowers?.includes('treasure_blood_orb'));
  if (!hasDotApplier) {
    locked.add('blessing_venom_surge');
  }
  return locked;
}

function defaultLayerGenCtx(
  realmId: ExpeditionRealmId,
  depth: number,
  maxDepth: number,
  ownedBlessings: readonly string[],
): LayerGenContext {
  const ownedStacks: Record<string, number> = {};
  for (const id of ownedBlessings) ownedStacks[id] = 1;
  const maxTier = resolveMaxBlessingTier({ realmId, shaTier: 0 });
  const anomalyMaxTier = resolveMaxBlessingTier({ realmId, shaTier: 0, isAnomaly: true });
  return {
    ownedStacks,
    odds: computeBlessingPoolOdds({
      depth,
      maxDepth,
      isVoidAbyss: realmId === 'realm_void_abyss',
      maxTier,
    }),
    anomalyOdds: computeBlessingPoolOdds({
      depth,
      maxDepth,
      isVoidAbyss: realmId === 'realm_void_abyss',
      isAnomaly: true,
      maxTier: anomalyMaxTier,
    }),
    merchantLv: 0,
    campfireForgeLv: 0,
    chainFlags: [],
    completedChains: [],
    shaTier: 0,
    infusionCount: 0,
    realmId,
    maxTier,
    anomalyMaxTier,
  };
}

function layerGenCtxFromPlayerRun(player: PlayerState, run: ExpeditionRun, targetDepth = run.depth): LayerGenContext {
  const probeRun = { ...run, depth: targetDepth };
  const prog = getGameProgression(player);
  const today = expeditionDayKey();
  const metaForCap = normalizeExpeditionMeta(player.expeditionMeta);
  const usedFreeToday =
    metaForCap.freeExploreRewardDay === today ? (metaForCap.freeExploreRewardCount ?? 0) : 0;
  const freeExploreOverCap =
    run.mode === 'free_explore' && usedFreeToday >= FREE_EXPLORE_DAILY_REWARD_LIMIT;
  return {
    ownedStacks: ownedStacksFromRun(run),
    odds: computeRunOdds(player, probeRun),
    anomalyOdds: computeRunOdds(player, probeRun, true),
    merchantLv: getExpeditionTalentLevel(player, 'talent_merchant_craft'),
    campfireForgeLv: getExpeditionTalentLevel(player, 'talent_campfire_forge'),
    chainFlags: [...(run.chainFlags ?? [])],
    completedChains: [...(run.completedChains ?? [])],
    focusTag: run.focusTag,
    pushedDeeperCount: run.pushedDeeperCount ?? 0,
    maidenFree: Boolean(run.maidenFree),
    canAffordMerchant: (player.gold ?? 0) + (run.bag.gold ?? 0) >= 18,
    lastSteleVariant: run.lastSteleVariant,
    shaTier: run.shaTier ?? 0,
    infusionCount: run.demonInfusions.length,
    realmId: run.realmId,
    maxTier: resolveRunBlessingMaxTier(probeRun),
    anomalyMaxTier: resolveRunBlessingMaxTier(probeRun, true),
    lockedBlessingIds: computeLockedBlessingIds(player),
    hasCausalForge: Boolean(prog.features.causalForge),
    allowCharm: !run.maidenFree && getProgressionBand(player) >= 4,
    allowSeals: Boolean(prog.features.expeditionTalents),
    allowFragments: Boolean(prog.features.gearForge),
    mode: run.mode,
    freeExploreOverCap,
  };
}

function pickWeightedDistinct<T>(
  rng: ReturnType<typeof createRng>,
  pool: { value: T; weight: number }[],
  count: number,
): T[] {
  const remaining = pool.filter((p) => p.weight > 0);
  const picked: T[] = [];
  while (picked.length < count && remaining.length > 0) {
    const total = remaining.reduce((s, x) => s + x.weight, 0);
    let roll = rng.next() * total;
    let idx = 0;
    for (let i = 0; i < remaining.length; i += 1) {
      roll -= remaining[i]!.weight;
      if (roll <= 0) {
        idx = i;
        break;
      }
    }
    picked.push(remaining[idx]!.value);
    remaining.splice(idx, 1);
  }
  return picked;
}

const CHAIN_KEYS: readonly ExpeditionChainKey[] = [
  'chain_sword',
  'chain_pill',
  'chain_mirror',
  'chain_seal',
  'chain_altar',
];

function buildChainForeshadowNode(
  chainKey: ExpeditionChainKey,
  depth: number,
  lane: number,
  opts: { isFreeExplore?: boolean; allowSeals?: boolean; allowFragments?: boolean } = {},
): ExpeditionNode {
  const isFreeExplore = Boolean(opts.isFreeExplore);
  const canGainSeals = !isFreeExplore && Boolean(opts.allowSeals);
  const allowFragments = Boolean(opts.allowFragments);
  const meta: Record<
    ExpeditionChainKey,
    { title: string; hint: string; acceptLabel: string; acceptBlurb: string }
  > = {
    chain_sword: {
      title: '石中残剑 · 奇遇暗线',
      hint: '一柄断剑插于青苔石缝，剑脊仍在低鸣。若愿滴血认主，深层或有剑冢回响。',
      acceptLabel: '滴血拔剑 · 收下【断剑剑意】',
      acceptBlurb: '全队微耗 8% 血量收下剑印；深入第 4 层后必触发【古剑冢】奇遇直赠高阶天道秘宝！',
    },
    chain_pill: {
      title: '丹痴残方 · 奇遇暗线',
      hint: '壁龛中藏着半卷焦黑丹方，落款「赤鼎老怪」。带在身上或许能在深层遇到炉灵。',
      acceptLabel: isFreeExplore ? '微耗 5% 血拓印【残缺丹方】' : '花 15 灵石拓印【残缺丹方】',
      acceptBlurb: isFreeExplore
        ? '0 体力试阵免收永久灵石，微耗 5% 血收下古丹方；深入第 4 层后必遇【赤鼎炉灵】献上高阶秘宝与炉火回春！'
        : '消耗 15 灵石收下古丹方；深入第 4 层后必遇【赤鼎炉灵】献上高阶秘宝与丹药！',
    },
    chain_mirror: {
      title: '古镜残片 · 奇遇暗线',
      hint: '碎裂的青铜镜面倒映出你队中九宫站位，仿佛在等待另一半镜身合璧。',
      acceptLabel: '滴血拭镜 · 收好【九宫镜片】',
      acceptBlurb: '全队微耗 5% 血量拭去铜锈带走镜片；深入第 4 层后必触发【照神古镜】重铸奇遇，赐予高阶秘宝！',
    },
    chain_seal: {
      title: '散修遗碑 · 奇遇暗线',
      hint: '一名无名散修坐化于此，怀中紧攥一枚温热灵印，似有未了遗愿。',
      acceptLabel: '灵血刻名 · 承接【散修遗印】',
      acceptBlurb: allowFragments
        ? '全队微耗 5% 血量刻碑承接遗愿；深入第 4 层后必遇【洞府秘藏】回馈高阶秘宝与丰厚碎片！'
        : '全队微耗 5% 血量刻碑承接遗愿；深入第 4 层后必遇【古修暗藏】回馈高阶秘宝与丰厚灵石！',
    },
    chain_altar: {
      title: '鸿蒙刻痕 · 奇遇暗线',
      hint: '石壁上刻着极古老的天道残契，凡俗修士不敢直视，却透出改写规则的气息。',
      acceptLabel: '拓印【鸿蒙残契】（倍率 +15%）',
      acceptBlurb: '本趟战利品倍率 +15%；深入第 4 层后必开【鸿蒙遗坛】直接赐下鸿蒙禁忌神物！',
    },
  };
  const m = meta[chainKey];
  const altChoiceByChain: Record<ExpeditionChainKey, ExpeditionEventOption> = {
    chain_sword: {
      id: 'camp_qi_sword',
      label: '借残剑引气 · 下战全员 +30 气',
      blurb: '不沾剑冢因果，改借残剑煞气磨锋，下场战斗全员开局 +30 灵气先手爆发！',
      effect: 'camp_qi',
    },
    chain_pill: {
      id: 'supplies_pill',
      label: isFreeExplore ? '搜刮残炉灵露 · 全队回血 20%' : '搜刮残炉余材 · 调息丹×1 + 灵石 15',
      blurb: isFreeExplore
        ? '跳过丹方伏笔，就地饮下炉旁灵露回复全队 20% 血量（0 体力试阵不产永久消耗品）。'
        : '跳过丹方伏笔，直接取走炉旁完好的调息丹 ×1 与暂存灵石 +15。',
      effect: 'scavenge_supplies',
    },
    chain_mirror: {
      id: 'supplies_mirror',
      label: isFreeExplore ? '聚拢残镜微光 · 全队回血 20%' : '拆取镜框玄铁 · 调息丹×1 + 灵石 15',
      blurb: isFreeExplore
        ? '放弃合璧暗线，当场调息回复全队 20% 血量稳健前行（0 体力试阵不产永久消耗品）。'
        : '放弃合璧暗线，当场回收调息丹 ×1 与暂存灵石 +15 稳健前行。',
      effect: 'scavenge_supplies',
    },
    chain_seal: {
      id: 'meditate_seal',
      label: canGainSeals
        ? '静坐参碑 · 悟道印 +3 & 回血 10%'
        : isFreeExplore
          ? '静坐参碑 · 试阵调息（回血 25% + 20 气）'
          : '静坐参碑 · 调息聚气（回血 20% + 20 气）',
      blurb: canGainSeals
        ? '稳健参悟残碑，无损回复全队 10% 生命并积累 3 点悟道印。'
        : isFreeExplore
          ? '稳健参悟残碑，无损回复全队 25% 血量并令下战开局 +20 灵气（0 体力试阵）。'
          : '稳健参悟残碑，无损回复全队 20% 生命并令下战开局 +20 灵气。',
      effect: 'meditate_mindset',
    },
    chain_altar: {
      id: 'supplies_altar',
      label: isFreeExplore ? '借坛基灵雾调息 · 全队回血 20%' : '撬取坛基灵石 · 调息丹×1 + 灵石 15',
      blurb: isFreeExplore
        ? '不碰禁忌残契，立刻借残余灵雾回复全队 20% 血量（0 体力试阵不产永久消耗品）。'
        : '不碰禁忌残契，立刻带走调息丹 ×1 与暂存灵石 +15。',
      effect: 'scavenge_supplies',
    },
  };
  return {
    id: `d${depth}_chain1_${chainKey}_${lane}`,
    depth,
    lane,
    kind: 'stele',
    title: m.title,
    hint: m.hint,
    eventOptions: [
      {
        id: `foreshadow_${chainKey}`,
        label: m.acceptLabel,
        blurb: m.acceptBlurb,
        effect: 'chain_foreshadow',
        chainKey,
      },
      altChoiceByChain[chainKey],
    ],
  };
}

function buildChainPayoffNode(
  chainKey: ExpeditionChainKey,
  depth: number,
  lane: number,
  rng: ReturnType<typeof createRng>,
  ctx: LayerGenContext,
): ExpeditionNode {
  const desiredMin: BlessingPoolTier = ctx.maidenFree
    ? 'mystic'
    : chainKey === 'chain_sword' || chainKey === 'chain_altar'
      ? 'primordial'
      : 'immortal';
  const maxTier: BlessingPoolTier | undefined = ctx.maidenFree ? 'mystic' : ctx.maxTier;
  const minTier: BlessingPoolTier = clampTierToMax(desiredMin, maxTier);
  const [rewardId] = rollTieredBlessings(rng, ctx.odds, 1, ctx.ownedStacks, {
    minTier,
    maxTier,
    maidenSafe: Boolean(ctx.maidenFree),
    excludeIds: ctx.lockedBlessingIds,
  });
  const def = EXPEDITION_BLESSING_MAP.get(rewardId ?? '') ?? EXPEDITION_BLESSINGS[0]!;
  const tierLabel = BLESSING_TIER_META[def.poolTier].label;

  const isFree = ctx.mode === 'free_explore';
  const canGainSeals = !isFree && Boolean(ctx.allowSeals);
  const overCap = Boolean(ctx.freeExploreOverCap);
  const titles: Record<ExpeditionChainKey, { title: string; hint: string; action: string }> = {
    chain_sword: {
      title: '古剑冢共鸣 · 暗线收束',
      hint: '你怀中的【断剑剑意】引动万剑齐鸣，剑冢深处飞出一道绝世神物！',
      action: `承接剑冢传承 · 领【${tierLabel}·${def.name}】`,
    },
    chain_pill: {
      title: '赤鼎炉灵现身 · 暗线收束',
      hint: '焦黑丹方忽然自燃化作丹火，沉睡的赤鼎炉灵喜极而泣，开炉赠宝！',
      action: isFree
        ? `开炉纳宝 · 得【${tierLabel}·${def.name}】+ 全队回血 45%`
        : `开炉领丹 · 得【${tierLabel}·${def.name}】+ 调息丹×2`,
    },
    chain_mirror: {
      title: '照神古镜合璧 · 暗线收束',
      hint: '你收下的【九宫镜片】破空飞出，与残镜合二为一，照出失落的天道秘宝！',
      action: overCap
        ? `镜光赐法 · 领【${tierLabel}·${def.name}】+ 下战全员 30 气`
        : `镜光赐法 · 领【${tierLabel}·${def.name}】+ 灵石 40`,
    },
    chain_seal: {
      title: ctx.allowFragments ? '散修洞府开启 · 暗线收束' : '古修暗藏开启 · 暗线收束',
      hint: ctx.allowFragments
        ? '【散修遗印】在石壁上亮起金纹，隐秘洞府轰然洞开，内藏前辈毕生所悟！'
        : '【散修遗印】在石壁上亮起金纹，石壁暗藏轰然洞开，内藏前辈毕生珍藏！',
      action: overCap
        ? `开启暗藏 · 得【${tierLabel}·${def.name}】+ 下战全员 30 气`
        : ctx.allowFragments
          ? `开启洞府 · 得【${tierLabel}·${def.name}】+ 器胚碎片 8`
          : `开启暗藏 · 得【${tierLabel}·${def.name}】+ 灵石 55`,
    },
    chain_altar: {
      title: '鸿蒙遗坛降世 · 暗线收束',
      hint: '【鸿蒙残契】引动天道雷鸣，虚空浮现一座禁忌祭坛，向你垂落鸿蒙神物！',
      action: `纳鸿蒙神物 · 领【${tierLabel}·${def.name}】`,
    },
  };
  const t = titles[chainKey];
  return {
    id: `d${depth}_chain2_${chainKey}_${lane}`,
    depth,
    lane,
    kind: 'stele',
    title: t.title,
    hint: t.hint,
    eventOptions: [
      {
        id: `payoff_${chainKey}`,
        label: t.action,
        blurb: `连锁奇遇大成！立刻获得${tierLabel}秘宝「${def.blurb}」并附赠额外秘境重宝！`,
        effect: 'chain_payoff',
        chainKey,
        blessingId: def.id,
      },
      {
        id: 'meditate',
        label: canGainSeals
          ? '散去执念 · 稳健调息'
          : isFree
            ? '散去执念 · 试阵调息（回血 25% + 20 气）'
            : '散去执念 · 调息聚气（回血 20% + 20 气）',
        blurb: canGainSeals
          ? '改为回复全队 10% 血量并获 3 点悟道印。'
          : isFree
            ? '改为回复全队 25% 血量并令下战开局 +20 灵气（0 体力试阵）。'
            : '改为回复全队 20% 血量并令下战开局 +20 灵气。',
        effect: 'meditate_mindset',
      },
    ],
  };
}

function buildCuratedSteleNode(
  depth: number,
  lane: number,
  seed: number,
  ctx: LayerGenContext,
): ExpeditionNode {
  const rng = createRng(seed ^ Math.imul(depth, 7919) ^ Math.imul(lane + 3, 104729));

  // 跨层连锁奇遇 Stage 2：第 4 层起若身上带暗线伏笔，必在古碑节点收束爆鸿蒙/仙品大奖！
  const activePendingChain = ctx.chainFlags.find((k) => !ctx.completedChains.includes(k));
  if (depth >= 4 && activePendingChain) {
    return buildChainPayoffNode(activePendingChain, depth, lane, rng, ctx);
  }
  // 跨层连锁奇遇 Stage 1：第 1~3 层高概率遇到 5 条暗线伏笔之一（每局最多埋 2 条）
  if (depth <= 3 && ctx.chainFlags.length + ctx.completedChains.length < 2 && rng.next() < 0.48) {
    const unused = CHAIN_KEYS.filter(
      (k) =>
        !ctx.chainFlags.includes(k) &&
        !ctx.completedChains.includes(k) &&
        !(k === 'chain_pill' && (ctx.maidenFree || ctx.canAffordMerchant === false)) &&
        !(k === 'chain_altar' && ctx.maxTier !== 'primordial'),
    );
    if (unused.length) {
      return buildChainForeshadowNode(rng.pick(unused), depth, lane, {
        isFreeExplore: ctx.mode === 'free_explore',
        allowSeals: ctx.allowSeals,
        allowFragments: ctx.allowFragments,
      });
    }
  }

  const [bId] = rollTieredBlessings(rng, ctx.odds, 1, ctx.ownedStacks, {
    focusTag: ctx.focusTag,
    maxTier: ctx.maxTier,
    maidenSafe: Boolean(ctx.maidenFree),
    excludeIds: ctx.lockedBlessingIds,
  });
  const bDef = EXPEDITION_BLESSING_MAP.get(bId ?? '') ?? EXPEDITION_BLESSINGS[0]!;
  const hiMinTier: BlessingPoolTier = clampTierToMax(
    ctx.maidenFree ? 'mystic' : 'immortal',
    ctx.maxTier,
  );
  const [hiId] = rollTieredBlessings(rng, ctx.odds, 1, ctx.ownedStacks, {
    minTier: hiMinTier,
    maxTier: ctx.maxTier,
    focusTag: ctx.focusTag,
    maidenSafe: Boolean(ctx.maidenFree),
    excludeIds: ctx.lockedBlessingIds,
  });
  const hiBless = EXPEDITION_BLESSING_MAP.get(hiId ?? '') ?? bDef;
  const bTier = BLESSING_TIER_META[bDef.poolTier].label;
  const hiTier = BLESSING_TIER_META[hiBless.poolTier].label;

  // 未解锁因果法阵前隐藏「法阵超频坛」；第 1 层满血时不刷「残血豪赌台」（避免零风险满血白嫖）；且禁止连续两层刷出同一变体
  const rawVariants = ctx.maidenFree || ctx.hasCausalForge === false ? [0, 1, 3, 4, 5] : [0, 1, 2, 3, 4, 5];
  const baseVariants = depth <= 1 ? rawVariants.filter((v) => v !== 3) : rawVariants;
  const steleVariants =
    ctx.lastSteleVariant != null
      ? baseVariants.filter((v) => v !== ctx.lastSteleVariant)
      : baseVariants;
  const variant = steleVariants[Math.floor(rng.next() * steleVariants.length)] ?? 0;
  const isFreeExplore = ctx.mode === 'free_explore';
  const canGainSeals = !isFreeExplore && Boolean(ctx.allowSeals);
  if (variant === 0) {
    return {
      id: `d${depth}_stele_blood_${lane}`,
      depth,
      lane,
      kind: 'stele',
      title: '断碑残韵',
      hint: '前人留下的残缺石碑，可抉择以血换法则、静坐参碑或搜寻暗格。',
      eventOptions: [
        {
          id: 'blood_blessing',
          label: `血祭古碑 · 领【${bTier}·${bDef.name}】`,
          blurb: `全队损失 15% 血量，立刻获得本趟秘宝「${bDef.blurb}」`,
          effect: 'blood_for_blessing',
          blessingId: bDef.id,
        },
        {
          id: 'meditate',
          label: canGainSeals
            ? '静坐参碑 · 悟道印 +3'
            : isFreeExplore
              ? '静坐参碑 · 试阵调息（回血 25% + 20 气）'
              : '静坐参碑 · 调息聚气（回血 20% + 20 气）',
          blurb: canGainSeals
            ? ctx.hasCausalForge
              ? '无损恢复全队 10% 血量并积累 3 点悟道印（用于秘境灵枢与《道藏》推演）。'
              : '无损恢复全队 10% 血量并积累 3 点悟道印（用于秘境灵枢强化）。'
            : isFreeExplore
              ? '0 体力试阵：无损恢复全队 25% 血量并令下战全员开局 +20 灵气。'
              : '无损恢复全队 20% 血量并令下战全员开局 +20 灵气。',
          effect: 'meditate_mindset',
        },
        {
          id: 'supplies',
          label: isFreeExplore ? '就地休整 · 搜补回血 20%' : '搜寻碑后暗格',
          blurb: isFreeExplore
            ? '0 体力试阵：全队就地回血 20%（不产永久调息丹）。'
            : '获得调息丹 ×1 与暂存灵石 +15。',
          effect: 'scavenge_supplies',
        },
      ],
    };
  }
  if (variant === 1) {
    const overCap = Boolean(ctx.freeExploreOverCap);
    return {
      id: `d${depth}_stele_tomb_${lane}`,
      depth,
      lane,
      kind: 'stele',
      title: '古修遗冢',
      hint: '尘封古棺泛出微光，启棺夺宝恐遭禁制反噬，亦可恭敬参拜。',
      eventOptions: [
        {
          id: 'tomb_loot',
          label: overCap
            ? '研读古棺残阵（下战全员 +35 气）'
            : ctx.allowFragments
              ? '启棺取宝（灵石 +35 · 器胚碎片 +4）'
              : '启棺取宝（灵石 +55）',
          blurb: overCap
            ? '今日 0 体力赏金已满：微耗 10% 血研读棺中残阵，换取下战全员开局 +35 灵气先手！'
            : ctx.allowFragments
              ? '全队承受 10% 禁制反噬掉血，立刻将大笔灵石与器胚碎片收入暂存袋！'
              : '全队承受 10% 禁制反噬掉血，立刻将灵石 +55 收入暂存袋！',
          effect: 'tomb_loot',
        },
        {
          id: 'meditate',
          label: canGainSeals
            ? '恭敬祭拜 · 灵气回春'
            : isFreeExplore
              ? '恭敬祭拜 · 回血 25% + 20 气'
              : '恭敬祭拜 · 回血 20% + 20 气',
          blurb: canGainSeals
            ? '无损回复全队 10% 血量并获 3 点悟道印。'
            : isFreeExplore
              ? '0 体力试阵：无损回复全队 25% 血量并令下战 +20 灵气。'
              : '无损回复全队 20% 血量并令下战开局 +20 灵气。',
          effect: 'meditate_mindset',
        },
        {
          id: 'blood_blessing',
          label: `强参残卷 · 悟【${bTier}·${bDef.name}】`,
          blurb: `全队耗 15% 血参透残卷，习得「${bDef.blurb}」`,
          effect: 'blood_for_blessing',
          blessingId: bDef.id,
        },
      ],
    };
  }
  if (variant === 2) {
    return {
      id: `d${depth}_stele_altar_${lane}`,
      depth,
      lane,
      kind: 'stele',
      title: '法阵超频坛',
      hint: `一座嗡鸣不止的古修法则祭坛，可用灵石强行换取【${hiTier}】高阶秘宝！`,
      eventOptions: [
        {
          id: 'overclock_altar',
          label: `献灵石 30 · 夺【${hiTier}·${hiBless.name}】`,
          blurb: `消耗 30 灵石，立刻领悟高阶秘宝「${hiBless.blurb}」`,
          effect: 'overclock_altar',
          blessingId: hiBless.id,
        },
        {
          id: 'supplies',
          label: isFreeExplore ? '拆解阵石 · 就地回血 20%' : '拆解外围阵石',
          blurb: isFreeExplore
            ? '0 体力试阵：无风险就地回血 20%（不产永久调息丹）。'
            : '无风险拿走调息丹 ×1 与暂存灵石 +15。',
          effect: 'scavenge_supplies',
        },
        {
          id: 'meditate',
          label: canGainSeals
            ? '记下阵纹 · 悟道印 +3'
            : isFreeExplore
              ? '记下阵纹 · 回血 25% + 20 气'
              : '记下阵纹 · 回血 20% + 20 气',
          blurb: canGainSeals
            ? '无损恢复全队 10% 血并增加 3 点悟道印。'
            : isFreeExplore
              ? '0 体力试阵：无损恢复全队 25% 血量并令下战 +20 灵气。'
              : '无损恢复全队 20% 血量并令下战开局 +20 灵气。',
          effect: 'meditate_mindset',
        },
      ],
    };
  }
  if (variant === 3) {
    return {
      id: `d${depth}_stele_gamble_${lane}`,
      depth,
      lane,
      kind: 'stele',
      title: '残血豪赌台',
      hint: `神秘器灵摆下气运赌局：押 18% 血量掷签搏命（68% 赢【${hiTier}】秘宝与 +35% 倍率 / 32% 反噬多损 10% 血仅得灵品秘宝），或稳拿筹码走人。`,
      eventOptions: [
        {
          id: 'gamble_blessing',
          label: `押血豪赌（68% 赢【${hiTier}·${hiBless.name}】& 倍率 +35%）`,
          blurb: `全队先押 18% 血（真实延续至下战！）：胜出得「${hiBless.blurb}」与 +35% 倍率；失手遭器灵反噬再损 10% 血仅得常规秘宝。`,
          effect: 'gamble_blessing',
          blessingId: hiBless.id,
        },
        {
          id: 'supplies',
          label: isFreeExplore ? '稳健休整 · 回血 20% 走人' : '稳拿筹码走人',
          blurb: isFreeExplore
            ? '0 体力试阵：稳健回复全队 20% 血量离开赌台（不产永久调息丹）。'
            : '稳赚暂存灵石 +15 与调息丹 ×1。',
          effect: 'scavenge_supplies',
        },
      ],
    };
  }
  if (variant === 4) {
    const healPct = ctx.campfireForgeLv > 0 ? 60 : 45;
    const allowTea = !isFreeExplore && !ctx.maidenFree && Boolean(ctx.allowSeals);
    return {
      id: `d${depth}_stele_spring_${lane}`,
      depth,
      lane,
      kind: 'stele',
      title: '双生灵泉',
      hint: isFreeExplore
        ? '阴阳两眼古泉并流，可饮泉补血、充能或阴阳共饮。'
        : allowTea
          ? '阴阳两眼古泉并流，可饮泉补血/充能，亦可装瓶带走丹茶。'
          : '阴阳两眼古泉并流，可饮泉补血/充能，亦可装瓶带走调息丹。',
      eventOptions: [
        {
          id: 'camp_heal',
          label: `饮阴泉 · 全队回血 ${healPct}%`,
          blurb: `主力与候补一并恢复 ${healPct}% 最大生命。`,
          effect: 'camp_heal',
        },
        {
          id: 'camp_qi',
          label: '饮阳泉 · 下战全员 +30 气',
          blurb: '下场战斗开局全队直接多 30 点灵气抢先手。',
          effect: 'camp_qi',
        },
        {
          id: 'spring_bottle',
          label: isFreeExplore
            ? '阴阳共饮 · 全队回血 35% + 下战 30 气'
            : allowTea
              ? '装瓶带走（调息丹×1 + 悟道茶×1）'
              : '装瓶带走（调息丹×2）',
          blurb: isFreeExplore
            ? '0 体力试阵：当场共饮双泉，立刻回血 35% 且下战全员开局 +30 灵气（不产永久耗材）。'
            : allowTea
              ? '不饮泉，改为打包带走 1 颗调息丹和 1 盏悟道茶。'
              : '不饮泉，改为打包带走 2 颗调息丹，助你稳健深入。',
          effect: 'spring_bottle',
        },
      ],
    };
  }
  return {
    id: `d${depth}_stele_bounty_${lane}`,
    depth,
    lane,
    kind: 'stele',
    title: '秘境悬赏榜',
    hint: '前代散修钉在石壁上的血誓悬赏令：滴血揭榜加码收益与秘宝，或顺手拾取榜下残囊。',
    eventOptions: [
      {
        id: 'bounty_blessing',
        label: `血誓揭榜（-10% 血 · 倍率 +25% & 【${bTier}·${bDef.name}】）`,
        blurb: `全队微耗 10% 血量立誓接榜，奖励倍率 +25% 并习得「${bDef.blurb}」`,
        effect: 'bounty_blessing',
        blessingId: bDef.id,
      },
      {
        id: 'supplies',
        label: isFreeExplore ? '就地取囊补给（全队回血 20%）' : '搜取榜下残囊（灵石 +15 · 调息丹 ×1）',
        blurb: isFreeExplore
          ? '0 体力试阵：不沾血誓风险，就地包扎回复全队 20% 血量（不产永久调息丹）。'
          : '不沾血誓风险，稳健拾取暂存灵石 +15 与调息丹 ×1。',
        effect: 'scavenge_supplies',
      },
      {
        id: 'meditate',
        label: canGainSeals
          ? '抄录榜文 · 悟道印 +3'
          : isFreeExplore
            ? '抄录榜文 · 回血 25% + 20 气'
            : '抄录榜文 · 回血 20% + 20 气',
        blurb: canGainSeals
          ? '无损回血 10% 并积累 3 点悟道印。'
          : isFreeExplore
            ? '0 体力试阵：无损回血 25% 并令下战开局 +20 灵气。'
            : '无损回血 20% 并令下战开局 +20 灵气。',
        effect: 'meditate_mindset',
      },
    ],
  };
}

function buildNodeByKind(
  kind: ExpeditionNodeKind,
  realm: NonNullable<ReturnType<typeof getExpeditionRealm>>,
  depth: number,
  lane: number,
  seed: number,
  ctx: LayerGenContext,
): ExpeditionNode {
  const rng = createRng(seed ^ Math.imul(depth, 0x27d4eb2d) ^ Math.imul(lane + 1, 9973));
  const eliteEnc = rng.pick(realm.eliteEncounterIds);
  const skirmishEnc = rng.pick(realm.skirmishEncounterIds);
  const rolledPair = rollTieredBlessings(rng, ctx.odds, 2, ctx.ownedStacks, {
    minTier: kind === 'merchant' && ctx.merchantLv > 0 ? 'spirit' : undefined,
    maxTier: ctx.maxTier,
    focusTag: ctx.focusTag,
    maidenSafe: Boolean(ctx.maidenFree),
    excludeIds: ctx.lockedBlessingIds,
  });
  const b1 = rolledPair[0] ?? EXPEDITION_BLESSINGS[0]!.id;
  const b2 = rolledPair[1] ?? EXPEDITION_BLESSINGS[1]!.id;
  const b1Def = EXPEDITION_BLESSING_MAP.get(b1)!;
  const b2Def = EXPEDITION_BLESSING_MAP.get(b2)!;
  const b1Tier = BLESSING_TIER_META[b1Def.poolTier].label;
  const b2Tier = BLESSING_TIER_META[b2Def.poolTier].label;

  if (kind === 'stele') {
    return buildCuratedSteleNode(depth, lane, seed, ctx);
  }
  if (kind === 'skirmish') {
    const titles = ['古道前哨', '秘境伏兵', '残阵巡卫', '迷雾游妖'];
    return {
      id: `d${depth}_skirmish_${lane}`,
      depth,
      lane,
      kind: 'skirmish',
      title: rng.pick(titles),
      hint: ctx.allowFragments
        ? '中低压力常规战，稳健积攒灵石、器胚碎片与精良装备。'
        : '中低压力常规战，稳健赢取灵石、精良装备与修为。',
      encounterId: skirmishEnc,
    };
  }
  if (kind === 'elite') {
    const titles = ['异兽巢穴（高危）', '古修魔傀（高危）', '镇碑强敌（高危）'];
    return {
      id: `d${depth}_elite_${lane}`,
      depth,
      lane,
      kind: 'elite',
      title: rng.pick(titles),
      hint: ctx.maidenFree
        ? '强敌镇守；胜后弹出天道秘宝三选一（可叠重进阶）！'
        : '强敌镇守；胜后按当前气运概率弹出六阶天道秘宝三选一（支持洗签与升重）！',
      encounterId: eliteEnc,
    };
  }
  if (kind === 'anomaly') {
    const aOdds = ctx.anomalyOdds ?? ctx.odds;
    const anomalyPoolCopy =
      (aOdds.primordial ?? 0) > 0
        ? '仙/鸿蒙秘宝掉率飙升'
        : (aOdds.immortal ?? 0) > 0
          ? '仙/地品秘宝掉率飙升'
          : (aOdds.earth ?? 0) > 0
            ? '地/玄品秘宝概率抬升'
            : '玄品秘宝概率抬升';
    return {
      id: `d${depth}_anomaly_${lane}`,
      depth,
      lane,
      kind: 'anomaly',
      title: realm.anomalyField === 'regen' ? '异象阵眼·归墟' : '异象阵眼·雷巢',
      hint: `激发异象迎战强敌，风险倍率 +35% 并${anomalyPoolCopy}；亦可绕行避战。`,
      encounterId: eliteEnc,
      eventOptions: [
        {
          id: 'trigger_anomaly',
          label: `激发异象迎战（倍率 +35% · ${anomalyPoolCopy}）`,
          blurb: '敌方开启归墟/蜂巢异象；胜利必获高气运三选一秘宝并大幅抬升本趟奖励！',
          effect: 'trigger_anomaly',
        },
        {
          id: 'bypass_anomaly',
          label: '稳健绕行（避开异象）',
          blurb: ctx.allowFragments
            ? '无战斗直接进入下一层，拾取少量器胚碎片。'
            : '无战斗直接进入下一层，顺手拾取少量灵石。',
          effect: 'bypass_anomaly',
        },
      ],
    };
  }
  if (kind === 'merchant') {
    const discountMult = 1 - ctx.merchantLv * 0.15;
    const isFreeMerchant = ctx.mode === 'free_explore';
    const allowMerchantCharm = !isFreeMerchant && !ctx.maidenFree && Boolean(ctx.allowCharm);
    const allowMerchantTea = !isFreeMerchant && !ctx.maidenFree && Boolean(ctx.allowSeals);
    const thirdOffer: ExpeditionMerchantOffer =
      !allowMerchantCharm && !allowMerchantTea
        ? (() => {
            const [b3Raw] = rollTieredBlessings(rng, ctx.odds, 1, ctx.ownedStacks, {
              minTier: ctx.merchantLv > 0 ? 'spirit' : undefined,
              maxTier: ctx.maxTier,
              maidenSafe: Boolean(ctx.maidenFree),
              excludeIds: new Set([...(ctx.lockedBlessingIds ?? []), b1, b2]),
            });
            const b3 = b3Raw ?? EXPEDITION_BLESSINGS.find((x) => x.id !== b1 && x.id !== b2)?.id ?? b1;
            const b3Def = EXPEDITION_BLESSING_MAP.get(b3) ?? EXPEDITION_BLESSINGS[0]!;
            const b3Tier = BLESSING_TIER_META[b3Def.poolTier].label;
            return {
              id: `m_bless_${b3}_3`,
              kind: 'blessing' as const,
              refId: b3,
              label: `【${b3Tier}】${b3Def.name}`,
              blurb: b3Def.blurb,
              costGold: blessingMerchantCost(b3Def.poolTier, ctx.merchantLv),
            };
          })()
        : allowMerchantCharm && (!allowMerchantTea || rng.next() < 0.5)
          ? {
              id: 'm_charm',
              kind: 'item' as const,
              refId: CHARM_ITEM_ID,
              label: '引魔香 ×1',
              blurb: '本趟秘境奇物掉率额外 +25%。',
              costGold: Math.max(15, Math.round(30 * discountMult)),
            }
          : {
              id: 'm_tea',
              kind: 'item' as const,
              refId: TEA_ITEM_ID,
              label: '悟道茶 ×1',
              blurb: '重窥本层迷雾岔路，并为全队下战赐福 +15 灵气。',
              costGold: Math.max(25, Math.round(50 * discountMult)),
            };
    return {
      id: `d${depth}_merchant_${lane}`,
      depth,
      lane,
      kind: 'merchant',
      title: ctx.merchantLv > 0 ? '秘境行脚商（商路折扣）' : '秘境行脚商',
      hint: isFreeMerchant
        ? '0 体力自由试阵：可购置三道本趟秘宝验阵（不售永久耗材）。'
        : !allowMerchantCharm && !allowMerchantTea
          ? '花费灵石购置本趟秘宝（重复购入可升重！）。'
          : '花费灵石购置六阶天道秘宝（重复购入可升重！）或秘境丹香。',
      merchantOffers: [
        {
          id: `m_bless_${b1}`,
          kind: 'blessing',
          refId: b1,
          label: `【${b1Tier}】${b1Def.name}`,
          blurb: b1Def.blurb,
          costGold: blessingMerchantCost(b1Def.poolTier, ctx.merchantLv),
        },
        {
          id: `m_bless_${b2}`,
          kind: 'blessing',
          refId: b2,
          label: `【${b2Tier}】${b2Def.name}`,
          blurb: b2Def.blurb,
          costGold: blessingMerchantCost(b2Def.poolTier, ctx.merchantLv),
        },
        thirdOffer,
      ],
    };
  }
  if (kind === 'retreat') {
    return {
      id: `d${depth}_retreat_${lane}`,
      depth,
      lane,
      kind: 'retreat',
      title: '古传送阵（撤离 / 加码）',
      hint: '可立刻带走全部暂存战利品平安撤离；或放弃撤离使后续奖励倍率 +40%！',
    };
  }
  const healPct = ctx.campfireForgeLv > 0 ? 60 : 45;
  return {
    id: `d${depth}_campfire_${lane}`,
    depth,
    lane,
    kind: 'campfire',
    title: '灵泉营火',
    hint:
      ctx.campfireForgeLv > 0
        ? '休整回血 60%、蓄气推演，且可临阵打开【因果法阵】微调流派！'
        : '休整回复全队血量，或为下场大战积蓄开局灵气。',
    eventOptions: [
      {
        id: 'camp_heal',
        label: `汲泉调息（全队回血 ${healPct}%）`,
        blurb: `主力与候补一并恢复 ${healPct}% 最大生命，稳健备战深层。`,
        effect: 'camp_heal',
      },
      {
        id: 'camp_qi',
        label: '临阵磨枪（下场全员 +30 气）',
        blurb: '不回血，但下场战斗开局全队直接获得 +30 灵气先手爆发。',
        effect: 'camp_qi',
      },
      {
        id: 'camp_mindset',
        label:
          ctx.mode === 'free_explore' || !ctx.allowSeals
            ? `篝火推演（获得【${b1Tier}·${b1Def.name}】）`
            : `篝火推演（悟道印 +3 & 【${b1Tier}·${b1Def.name}】）`,
        blurb:
          ctx.mode === 'free_explore' || !ctx.allowSeals
            ? `直接获得「${b1Def.blurb}」。`
            : `获得悟道印 +3，并获得「${b1Def.blurb}」。`,
        effect: 'camp_mindset',
        blessingId: b1,
      },
    ],
  };
}

function generateLayerNodes(
  realmId: ExpeditionRealmId,
  depth: number,
  maxDepth: number,
  seed: number,
  ownedBlessings: readonly string[],
  avgHp = 1,
  ctx?: LayerGenContext,
): ExpeditionNode[] {
  const realm = getExpeditionRealm(realmId)!;
  const resolvedCtx = ctx ?? defaultLayerGenCtx(realmId, depth, maxDepth, ownedBlessings);
  const rng = createRng(seed ^ Math.imul(depth, 0x9e3779b9));

  if (depth >= maxDepth) {
    return [
      {
        id: `d${depth}_boss`,
        depth,
        lane: 0,
        kind: 'boss',
        title: `${realm.name}·秘境魔主`,
        hint: resolvedCtx.maidenFree
          ? '终层镇守之敌，胜后满载凯旋并开启随身洞府与道友寻访！'
          : resolvedCtx.allowSeals
            ? '终层镇守之敌，胜后满载凯旋、收获永久悟道印并解锁更高煞阶！'
            : '终层镇守之敌，胜后满载凯旋并带走本趟全额战利品！',
        encounterId: realm.bossEncounterId,
      },
    ];
  }

  // 新手首探第 1 层：直接呈现唯一首战节点（零迷雾岔路三选一、零归墟异象），兑现「10 秒入界 · ≤2 次点击开打」！
  if (depth === 1 && resolvedCtx.maidenFree) {
    return [buildNodeByKind('skirmish', realm, depth, 0, seed, resolvedCtx)];
  }

  // 真随机肉鸽岔路生成（每层 3 条互不重复且乱序排列；第 1 层满血绝不刷营火、买不起绝不刷行脚商！）
  const kinds: ExpeditionNodeKind[] = [];
  if (depth === 1) {
    kinds.push('skirmish');
    const extras = pickWeightedDistinct<ExpeditionNodeKind>(
      rng,
      [
        { value: 'stele', weight: 46 },
        { value: 'elite' as const, weight: 26 },
        ...(resolvedCtx.canAffordMerchant === false ? [] : [{ value: 'merchant' as const, weight: 18 }]),
        { value: 'anomaly' as const, weight: 18 },
        ...(avgHp < 0.95 ? [{ value: 'campfire' as const, weight: 16 }] : []),
      ],
      2,
    );
    kinds.push(...extras);
  } else {
    const midRetreatFloor = Math.max(3, Math.ceil(maxDepth / 2));
    // 古传送阵每局最多触发 1 次加码（杜绝 3 层 + 5 层双白嫖 +80% 倍率 0 战逃课）
    const allowRetreat = (resolvedCtx.pushedDeeperCount ?? 0) < 1;
    const needRetreat = allowRetreat && depth === midRetreatFloor;
    if (needRetreat) kinds.push('retreat');
    // 若第 4 层起身上怀揣未收束的连锁暗线，优先保证至少有一座古碑/奇遇节点可触发收束！
    const hasPendingChain =
      depth >= 4 && resolvedCtx.chainFlags.some((k) => !resolvedCtx.completedChains.includes(k));
    if (hasPendingChain && kinds.length < 3) kinds.push('stele');
    // 每层至少保底 1 个实战节点（遭遇或精英），避免全程纯点事件无战斗张力
    if (kinds.length < 3 && !kinds.includes('skirmish') && !kinds.includes('elite')) {
      kinds.push(depth >= 3 && !resolvedCtx.maidenFree ? 'elite' : 'skirmish');
    }

    const pool: { value: ExpeditionNodeKind; weight: number }[] = [
      ...(kinds.includes('skirmish') ? [] : [{ value: 'skirmish' as const, weight: 22 }]),
      ...(kinds.includes('elite') || (resolvedCtx.maidenFree && depth <= 2)
        ? []
        : [{ value: 'elite' as const, weight: 25 }]),
      ...(kinds.includes('stele') ? [] : [{ value: 'stele' as const, weight: 26 }]),
      ...(resolvedCtx.maidenFree ? [] : [{ value: 'anomaly' as const, weight: 18 }]),
      ...(resolvedCtx.canAffordMerchant === false ? [] : [{ value: 'merchant' as const, weight: 16 }]),
      { value: 'campfire', weight: avgHp < 0.65 ? 36 : avgHp < 0.95 ? 16 : 6 },
      ...(allowRetreat && depth >= 3 && !needRetreat ? [{ value: 'retreat' as const, weight: 10 }] : []),
    ];
    const needed = 3 - kinds.length;
    if (needed > 0) kinds.push(...pickWeightedDistinct(rng, pool, needed));
  }

  // 随机洗牌 3 条岔路的左右位置，但新手首探第 1 层把「常规战斗」置首，呼应开屏「亲手打响第一战」预期
  for (let i = kinds.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
  }
  if (depth === 1 && resolvedCtx.maidenFree) {
    const skirmIdx = kinds.indexOf('skirmish');
    if (skirmIdx > 0) {
      [kinds[0], kinds[skirmIdx]] = [kinds[skirmIdx]!, kinds[0]!];
    }
  }

  return kinds.map((kind, lane) =>
    buildNodeByKind(kind, realm, depth, lane, seed, resolvedCtx),
  );
}

export function normalizeExpeditionRun(raw: unknown): ExpeditionRun | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Partial<ExpeditionRun>;
  if (
    r.schema !== 1 ||
    typeof r.id !== 'string' ||
    !r.id ||
    !getExpeditionRealm(String(r.realmId)) ||
    !['empowered', 'free_explore'].includes(String(r.mode)) ||
    !Number.isSafeInteger(r.seed) ||
    !Number.isInteger(r.depth) ||
    !Number.isInteger(r.maxDepth) ||
    !r.formation ||
    !r.bag ||
    !Array.isArray(r.currentChoices)
  ) {
    return undefined;
  }
  return r as ExpeditionRun;
}

/** 发起一趟新的短局秘境行（支持灵气满额 10 体力，或 0 体力无限自由探索，含煞阶攀登与灵枢开局赐福）。 */
export function startExpedition(
  player: PlayerState,
  realmId: ExpeditionRealmId,
  opts: {
    mode?: ExpeditionMode;
    shaTier?: number;
    focusTag?: BlessingTag;
    demonInfusions?: readonly Art['key'][];
    useCharm?: boolean;
    seed?: number;
    /** 新手人生首趟秘境：免体力、满额收益、必赠开局三选一赐福 */
    maidenRun?: boolean;
    /** 仅测试/内部模拟用：跳过卷宗解锁门控校验 */
    bypassRealmGate?: boolean;
  } = {},
): ExpeditionActionResult {
  if (player.battleSession?.phase === 'running') {
    return { ok: false, state: player, message: '请先结束当前进行中的战斗。' };
  }
  if (player.expeditionRun && player.expeditionRun.phase !== 'finished') {
    return { ok: false, state: player, message: '当前已有进行中的秘境行，请先继续或撤离。' };
  }
  const realm = getExpeditionRealm(realmId);
  if (!realm) return { ok: false, state: player, message: '未知秘境。' };
  if (!opts.bypassRealmGate && !getGameProgression(player).unlockedRealmIds.includes(realmId)) {
    return { ok: false, state: player, message: `【${realm.name}】尚未启封，请先推进境界或通关前置破劫。` };
  }

  const formation = normalizeFormation(player.formation);
  if (!Object.keys(formation).length) {
    return { ok: false, state: player, message: '阵上无人，请先布阵。' };
  }

  const maxUnlockedSha = unlockedShaTierForRealm(player, realmId);
  const shaTier = Math.max(0, Math.min(maxUnlockedSha, Math.floor(opts.shaTier ?? 0)));
  const shaSpec = getShaTierSpec(shaTier);

  const isFreshMaiden = Boolean(opts.maidenRun) && isMaidenExpeditionEligible(player);
  const mode: ExpeditionMode = isFreshMaiden ? 'empowered' : (opts.mode ?? 'empowered');
  let state = player;
  if (isFreshMaiden && getItemCount(state, RATIONS_ITEM_ID) < 1) {
    const gifted = transactItems(state, { gain: [{ itemId: RATIONS_ITEM_ID, count: 1 }] });
    if (gifted.ok) state = gifted.state;
  }
  if (mode === 'empowered' && !EXPEDITION_ECONOMY_CONFIG.freeStaminaMode && !isFreshMaiden) {
    const spent = trySpendStamina(state, EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost);
    if (!spent.ok) {
      return {
        ok: false,
        state: spent.state,
        message: `${spent.message} 可切换「0体力自由探索」随时进境参悟道韵！`,
      };
    }
    state = spent.state;
  }

  let charmActive = false;
  if (opts.useCharm) {
    const used = transactItems(state, { cost: [{ itemId: CHARM_ITEM_ID, count: 1 }] });
    if (!used.ok) return { ok: false, state, message: '行囊中暂无引魔香。' };
    state = used.state;
    charmActive = true;
  }

  let focusTag: BlessingTag | undefined;
  let focusTagPaidSeals = 0;
  let focusTagPaidMindset = 0;
  if (opts.focusTag && opts.focusTag !== '贪婪') {
    const prayerCost = 6;
    const meta = normalizeExpeditionMeta(state.expeditionMeta);
    const codex = normalizeDaoCodex(state.daoCodex);
    const totalSeals = meta.seals + codex.mindset;
    if (totalSeals < prayerCost) {
      return { ok: false, state: player, message: `悟道印不足（流派祈愿需 ${prayerCost}，当前 ${totalSeals}）。` };
    }
    const takeSeals = Math.min(meta.seals, prayerCost);
    const takeMindset = prayerCost - takeSeals;
    focusTagPaidSeals = takeSeals;
    focusTagPaidMindset = takeMindset;
    state = {
      ...state,
      expeditionMeta: { ...meta, seals: meta.seals - takeSeals },
      daoCodex: { ...codex, mindset: codex.mindset - takeMindset },
    };
    focusTag = opts.focusTag;
  }

  const validInfusions = [...new Set(opts.demonInfusions ?? [])]
    .filter((id) => DEMON_INFUSIONS.some((d) => d.id === id))
    .slice(0, maxInfusionsForRealm(realmId));

  const reserves = pickReserves(state, formation);
  const hpRatios: Record<string, number> = {};
  for (const id of [...Object.keys(formation), ...reserves]) hpRatios[id] = 1;

  const lucidRes = consumeLucidBlessing(state);
  state = lucidRes.state;
  const lucidActive = lucidRes.active;
  const karmaHeatSnapshot = normalizeKarmaState(state.karma).heat;
  const karmaTier = getKarmaTier(karmaHeatSnapshot);

  const prevMetaForSeed = normalizeExpeditionMeta(state.expeditionMeta);
  const derivedSeed = ((state.seed * 1664525 + state.wins * 1013904223 + 37) >>> 0) || 1;
  // 满额出征若上次未迈步就取消，复用 lockedEntrySeed（堵死 0 消耗重洗）；0 体力自由探索使用独立派生种子，绝不干扰或清除满额种子锁！
  const freeExploreDerivedSeed = ((derivedSeed ^ 0x5bd1e995 ^ (realmId.length * 7919)) >>> 0) || 1;
  const seed =
    mode === 'empowered'
      ? ((opts.seed ?? prevMetaForSeed.lockedEntrySeed ?? derivedSeed) >>> 0) || 1
      : ((opts.seed ?? freeExploreDerivedSeed) >>> 0) || 1;
  const openingRunStub = {
    realmId,
    depth: 1,
    maxDepth: realm.depth,
    shaTier,
    demonInfusions: validInfusions,
    karmaHeatSnapshot,
    maidenFree: isFreshMaiden,
  };
  const openingOdds = computeRunOdds(state, openingRunStub);
  const openingAnomalyOdds = computeRunOdds(state, openingRunStub, true);
  const openingMaxTier = resolveRunBlessingMaxTier(openingRunStub);
  const openingAnomalyMaxTier = resolveRunBlessingMaxTier(openingRunStub, true);
  const lockedBlessings = computeLockedBlessingIds(state);
  const progAtStart = getGameProgression(state);
  const initCtx: LayerGenContext = {
    ownedStacks: {},
    odds: openingOdds,
    anomalyOdds: openingAnomalyOdds,
    merchantLv: getExpeditionTalentLevel(state, 'talent_merchant_craft'),
    campfireForgeLv: getExpeditionTalentLevel(state, 'talent_campfire_forge'),
    chainFlags: [],
    completedChains: [],
    focusTag,
    maidenFree: isFreshMaiden,
    canAffordMerchant: (state.gold ?? 0) >= 18,
    shaTier,
    infusionCount: validInfusions.length,
    realmId,
    maxTier: openingMaxTier,
    anomalyMaxTier: openingAnomalyMaxTier,
    lockedBlessingIds: lockedBlessings,
    hasCausalForge: Boolean(progAtStart.features.causalForge),
    allowCharm: !isFreshMaiden && getProgressionBand(state) >= 4,
    allowSeals: Boolean(progAtStart.features.expeditionTalents),
    allowFragments: Boolean(progAtStart.features.gearForge),
    mode,
  };
  const currentChoices = generateLayerNodes(realmId, 1, realm.depth, seed, [], 1, initCtx);
  const bossPreview = previewDemonBoss(realmId, validInfusions);

  // 新手首探免开局三选一决策墙：自动赐予 1 枚强力直伤/破盾秘宝直奔第 1 战；常规局若已点灵枢「开局赐福」照常三选一
  const hasOpeningGift = !isFreshMaiden && getExpeditionTalentLevel(state, 'talent_opening_gift') > 0;
  // 满额出征未迈步取消重进时，若存在 lockedOpeningChoices 则原样复用，彻底堵死切换祈愿/引魔香/煞阶参数偷看改牌！
  const reuseLockedOpening =
    mode === 'empowered' &&
    hasOpeningGift &&
    !opts.seed &&
    prevMetaForSeed.lockedOpeningChoices?.length === 3;
  const openingChoices = reuseLockedOpening
    ? sortBlessingIdsByTierDesc(prevMetaForSeed.lockedOpeningChoices!)
    : hasOpeningGift
      ? rollTieredBlessings(createRng(seed ^ 0x6a09e667), openingOdds, 3, {}, {
          focusTag,
          maidenSafe: false,
          maxTier: openingMaxTier,
          excludeIds: lockedBlessings,
        })
      : undefined;

  const autoMaidenBlessingId = isFreshMaiden
    ? (['blessing_edge_honing', 'blessing_shatter_nova', 'blessing_echo_blade'][Math.abs(seed) % 3] ?? 'blessing_edge_honing')
    : undefined;
  const autoMaidenDef = autoMaidenBlessingId ? EXPEDITION_BLESSING_MAP.get(autoMaidenBlessingId) : undefined;

  const shaTag = shaTier > 0 ? ` · ${shaSpec.label}` : '';
  const run: ExpeditionRun = {
    schema: 1,
    id: `exp_${realmId}_${seed}_${state.wins}`,
    realmId,
    mode,
    seed,
    depth: 1,
    maxDepth: realm.depth,
    shaTier,
    focusTag,
    ...(focusTag ? { focusTagPaidSeals, focusTagPaidMindset } : {}),
    karmaHeatSnapshot,
    lucidActive: lucidActive || undefined,
    pushedDeeperCount: 0,
    riskMultiplier: Number(
      (
        1 +
        validInfusions.length * 0.2 +
        (charmActive ? 0.15 : 0) +
        shaSpec.lootMultiplierBonus +
        karmaTier.lootBonus
      ).toFixed(2),
    ),
    charmActive,
    demonInfusions: validInfusions,
    formation,
    reserves,
    hpRatios,
    nextBattleBonusQi: 0,
    blessings: autoMaidenBlessingId ? [autoMaidenBlessingId] : [],
    blessingStacks: autoMaidenBlessingId ? { [autoMaidenBlessingId]: 1 } : {},
    rerollsLeft: getExpeditionTalentLevel(state, 'talent_reroll') + (lucidActive ? 1 : 0),
    rerollCount: 0,
    draftPaidRerolls: 0,
    chainFlags: [],
    completedChains: [],
    currentChoices,
    pendingBlessingChoices: openingChoices,
    pendingPoolOdds: hasOpeningGift ? openingOdds : undefined,
    pendingDraftIsOpening: hasOpeningGift || undefined,
    maidenFree: isFreshMaiden || undefined,
    battlesWon: 0,
    bag: emptyBag(),
    phase: hasOpeningGift ? 'blessing_pick' : 'choosing',
    history: [
      isFreshMaiden
        ? `踏入【${realm.name}】（新手首探·免体满额）· 开局获赐【${autoMaidenDef?.name ?? '锋刃淬炼'}】`
        : `踏入【${realm.name}${shaTag}】（${mode === 'empowered' ? '灵气满额' : '0体力自由探索'}）· 终层目标：${bossPreview.title}`,
    ],
  };

  // 仅满额出征写入 lockedEntrySeed + lockedOpeningChoices；0 体力自由探索不触碰也不清除满额开局种子锁
  const curMeta = normalizeExpeditionMeta(state.expeditionMeta);
  const metaWithLock =
    mode === 'empowered'
      ? {
          ...curMeta,
          lockedEntrySeed: seed,
          ...(openingChoices && openingChoices.length === 3 ? { lockedOpeningChoices: openingChoices } : {}),
        }
      : curMeta;
  const startedState = runExpeditionEventHooks({
    stage: 'start',
    state: { ...state, expeditionMeta: metaWithLock, expeditionRun: run },
    realmId,
  });

  return {
    ok: true,
    state: startedState,
    message: isFreshMaiden
      ? `已踏入【${realm.name}】！开局获赐【${autoMaidenDef?.name ?? '锋刃淬炼'}】，点击首战即刻挥剑！`
      : hasOpeningGift
        ? `已踏入【${realm.name}${shaTag}】！灵枢「开局赐福」生效，请先从 3 项天道秘宝中选 1 项。`
        : `已踏入【${realm.name}${shaTag}】，请选择第 1 层路线。`,
  };
}

/** 战间轮换：将一名主力与一名候补互换站位。 */
export function swapExpeditionReserve(
  player: PlayerState,
  deployedId: string,
  reserveId: string,
): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run || run.phase === 'finished') return { ok: false, state: player, message: '当前不在秘境中。' };
  const slot = run.formation[deployedId];
  if (!slot || !run.reserves.includes(reserveId)) {
    return { ok: false, state: player, message: '无效的主力或候补角色。' };
  }
  const nextFormation = { ...run.formation };
  delete nextFormation[deployedId];
  nextFormation[reserveId] = slot;
  const nextReserves = run.reserves.map((id) => (id === reserveId ? deployedId : id));
  const nextRun: ExpeditionRun = {
    ...run,
    formation: nextFormation,
    reserves: nextReserves,
    history: [...run.history, `阵前轮换：${getTemplate(reserveId)?.name ?? reserveId} 接替 ${getTemplate(deployedId)?.name ?? deployedId}`].slice(-16),
  };
  return { ok: true, state: { ...player, expeditionRun: nextRun }, message: '已完成秘境候补轮换。' };
}

/** 秘境中使用调息丹（全队回血 35%）或悟道茶（重置当前层岔路 +2 心境）。 */
export function useExpeditionConsumable(
  player: PlayerState,
  itemId: typeof RATIONS_ITEM_ID | typeof TEA_ITEM_ID,
): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run || run.phase === 'finished') return { ok: false, state: player, message: '当前不在秘境中。' };
  if (getItemCount(player, itemId) < 1) {
    return { ok: false, state: player, message: itemId === RATIONS_ITEM_ID ? '调息丹不足。' : '悟道茶不足。' };
  }
  const spent = transactItems(player, { cost: [{ itemId, count: 1 }] });
  if (!spent.ok) return { ok: false, state: player, message: spent.message };

  if (itemId === RATIONS_ITEM_ID) {
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    for (const id of Object.keys(hpRatios)) {
      hpRatios[id] = Math.min(1, Math.max(0.15, (hpRatios[id] ?? 1) + EXPEDITION_ECONOMY_CONFIG.rationsHealRatio));
    }
    const nextRun: ExpeditionRun = {
      ...run,
      hpRatios,
      history: [...run.history, '服用调息丹：全队（含候补）回复 35% 生命。'].slice(-16),
    };
    return { ok: true, state: { ...spent.state, expeditionRun: nextRun }, message: '全队已服调息丹，生命回复 35%。' };
  }

  // 悟道茶（V26 A1 消除灵石买茶换悟道印循环套娃）：重窥本层迷雾岔路，并为全队下战赐福 +15 灵气
  const newSeed = (run.seed + run.depth * 97 + 13) >>> 0;
  const deployed = Object.keys(run.formation);
  const avgHp = deployed.reduce((sum, id) => sum + (run.hpRatios[id] ?? 1), 0) / Math.max(1, deployed.length);
  const refreshedChoices =
    run.phase === 'choosing'
      ? generateLayerNodes(
          run.realmId,
          run.depth,
          run.maxDepth,
          newSeed,
          run.blessings,
          avgHp,
          layerGenCtxFromPlayerRun(spent.state, run, run.depth),
        )
      : run.currentChoices;
  const nextRun: ExpeditionRun = {
    ...run,
    seed: newSeed,
    nextBattleBonusQi: Math.min(60, (run.nextBattleBonusQi ?? 0) + 15),
    currentChoices: refreshedChoices,
    history: [...run.history, '饮悟道茶：下战全队灵气 +15，重窥本层迷雾岔路。'].slice(-16),
  };
  return {
    ok: true,
    state: {
      ...spent.state,
      expeditionRun: nextRun,
    },
    message: '下战全队灵气 +15，本层岔路已重新推演。',
  };
}

function advanceLayer(player: PlayerState, run: ExpeditionRun, note: string): ExpeditionRun {
  const nextDepth = run.depth + 1;
  // 候补角色每进一层自动调息回血（默认 25%，点亮「三才候补」后 35%）
  const reserveHeal =
    getExpeditionTalentLevel(player, 'talent_third_reserve') > 0
      ? 0.35
      : EXPEDITION_ECONOMY_CONFIG.reserveHealPerDepth;
  const hpRatios: Record<string, number> = { ...run.hpRatios };
  for (const id of run.reserves) {
    const cur = hpRatios[id] ?? 1;
    hpRatios[id] = Math.min(1, cur + reserveHeal);
  }
  const deployed = Object.keys(run.formation);
  const avgHp = deployed.reduce((sum, id) => sum + (hpRatios[id] ?? 1), 0) / Math.max(1, deployed.length);
  const ctx = layerGenCtxFromPlayerRun(player, run, nextDepth);
  return {
    ...run,
    depth: nextDepth,
    hpRatios,
    activeNode: undefined,
    pendingDraftIsOpening: undefined,
    pendingPoolOdds: undefined,
    phase: 'choosing',
    currentChoices: generateLayerNodes(
      run.realmId,
      nextDepth,
      run.maxDepth,
      run.seed + nextDepth * 53,
      run.blessings,
      avgHp,
      ctx,
    ),
    history: [...run.history, note].slice(-16),
  };
}

function finalizeExpeditionPayout(
  player: PlayerState,
  run: ExpeditionRun,
  outcome: 'cleared' | 'retreated' | 'defeated',
  opts: { droppedNamedOnBoss?: boolean } = {},
): { state: PlayerState; message: string } {
  const realm = getExpeditionRealm(run.realmId)!;
  const greedBonus = run.blessings.includes('blessing_greed_banner') ? 1.45 : 1;
  const isEmpowered = run.mode === 'empowered' || EXPEDITION_ECONOMY_CONFIG.freeStaminaMode;
  const zeroBattleFreeRetreat = !isEmpowered && outcome === 'retreated' && (run.battlesWon ?? 0) === 0;
  const today = expeditionDayKey();
  const curMetaForCap = normalizeExpeditionMeta(player.expeditionMeta);
  const usedFreeToday =
    curMetaForCap.freeExploreRewardDay === today ? (curMetaForCap.freeExploreRewardCount ?? 0) : 0;
  const freeExploreHasReward = !isEmpowered && !zeroBattleFreeRetreat && usedFreeToday < FREE_EXPLORE_DAILY_REWARD_LIMIT;
  const freeExploreCapped = !isEmpowered && !freeExploreHasReward;

  const modeMult = isEmpowered
    ? 1
    : freeExploreHasReward
      ? EXPEDITION_ECONOMY_CONFIG.freeExploreLootMultiplier
      : 0;
  const outcomeRatio = outcome === 'defeated' ? EXPEDITION_ECONOMY_CONFIG.defeatSalvageRatio : 1;
  const ascMult = ascensionLootMultiplier(player);
  const totalMult = run.riskMultiplier * greedBonus * modeMult * outcomeRatio * ascMult;

  const settleProg = getGameProgression(player);
  const allowSettleFragments = settleProg.features.gearForge;
  const allowSettleSeals = settleProg.features.expeditionTalents;
  const allowSettleKarma = settleProg.features.karmaTribulation;

  const rawFragments = freeExploreCapped || zeroBattleFreeRetreat ? 0 : Math.max(0, Math.round(run.bag.fragments * totalMult));
  const fragments = allowSettleFragments ? rawFragments : 0;
  const convertedFragGold = !allowSettleFragments && rawFragments > 0 ? Math.round(rawFragments * 8) : 0;
  const gold = (freeExploreCapped || zeroBattleFreeRetreat ? 0 : Math.max(0, Math.round(run.bag.gold * totalMult))) + convertedFragGold;
  const enhanceStones = freeExploreCapped || zeroBattleFreeRetreat ? 0 : Math.max(0, Math.round(run.bag.enhanceStones * totalMult));
  const herbs = 0;
  const spiritOre = !isEmpowered || outcome === 'defeated' ? 0 : run.bag.spiritOre;
  // V25 单通货收敛：秘境常态通过「历练赠帖 0/60」攒整张寻访帖；深渊/三煞及以上通关额外直赠寻访帖 ×1，彻底移除寻访缘分碎片
  const bonusClearTickets =
    isEmpowered && outcome === 'cleared' && (run.realmId === 'realm_void_abyss' || (run.shaTier ?? 0) >= 3)
      ? 1
      : 0;
  const realmOrderMap: Record<ExpeditionRealmId, number> = {
    realm_shield_corridor: 0,
    realm_oil_cavern: 1,
    realm_raven_cliff: 2,
    realm_blood_tomb: 3,
    realm_mirror_realm: 4,
    realm_void_abyss: 5,
  };
  const realmIdx = realmOrderMap[run.realmId] ?? 0;
  const xiuweiGain = isEmpowered
    ? outcome === 'cleared'
      ? Math.max(
          20,
          Math.round(
            (26 + run.depth * 6 + (run.shaTier ?? 0) * 10 + realmIdx * 8) *
              ascMult *
              Math.min(2.5, run.riskMultiplier),
          ),
        )
      : outcome === 'retreated'
        ? Math.max(10, Math.round((12 + run.depth * 4 + realmIdx * 4) * ascMult))
        : Math.max(6, Math.round(run.depth * 3))
    : 0;
  const expPillItemId =
    run.realmId === 'realm_blood_tomb' ||
    run.realmId === 'realm_mirror_realm' ||
    run.realmId === 'realm_void_abyss' ||
    (run.shaTier ?? 0) >= 3
      ? 'exp_pill_3'
      : run.realmId === 'realm_oil_cavern' ||
          run.realmId === 'realm_raven_cliff' ||
          (run.shaTier ?? 0) >= 1
        ? 'exp_pill_2'
        : 'exp_pill_1';
  const expPillLabel =
    expPillItemId === 'exp_pill_3'
      ? '大培元丹'
      : expPillItemId === 'exp_pill_2'
        ? '中培元丹'
        : '小培元丹';
  const expPillCount = isEmpowered
    ? outcome === 'cleared'
      ? Math.max(2, Math.min(4, Math.floor((run.depth + (run.shaTier ?? 0) + 2) / 3)))
      : outcome === 'retreated' && run.depth >= 2
        ? 1
        : 0
    : 0;
  // 按主角当前等级自适应缩放秘境道脉经验，高煞封顶防单趟连跳 30 级核爆（稳健 2~5.5 级/趟）
  const heroProg = getProgress(player, 'hero');
  const stepExp = expToNextLevel(heroProg.level, heroProg.breakthroughTier);
  const shaBonus = 1 + Math.min(2.0, (run.shaTier ?? 0) * 0.12 + realmIdx * 0.1);
  const clearStepMult = Math.min(5.5, 1.8 * shaBonus * Math.min(1.6, run.riskMultiplier));
  const partyExpPerMember = isEmpowered
    ? outcome === 'cleared'
      ? Math.max(200, Math.round(stepExp * clearStepMult))
      : outcome === 'retreated'
        ? Math.max(90, Math.round(stepExp * Math.min(2.8, (0.4 + run.depth * 0.22) * shaBonus)))
        : Math.max(40, Math.round(stepExp * (0.15 + run.depth * 0.08)))
    : 0;

  const gains = [
    ...(gold > 0 ? [{ itemId: 'gold', count: gold }] : []),
    ...(fragments > 0 ? [{ itemId: 'equipment_fragments', count: fragments }] : []),
    ...(enhanceStones > 0 ? [{ itemId: 'enhance_stone', count: enhanceStones }] : []),
    ...(spiritOre > 0 ? [{ itemId: 'mat_ore_spirit', count: spiritOre }] : []),
    ...(bonusClearTickets > 0 ? [{ itemId: 'ticket', count: bonusClearTickets }] : []),
    ...(xiuweiGain > 0 ? [{ itemId: 'xiuwei', count: xiuweiGain }] : []),
    ...(expPillCount > 0 ? [{ itemId: expPillItemId, count: expPillCount }] : []),
  ];

  const ticketsBeforePayout = player.currencies?.ticket ?? 0;
  const tx = transactItems(player, { gain: gains });
  let next = tx.ok ? tx.state : player;
  const ticketsCondensed = (next.currencies?.ticket ?? 0) - ticketsBeforePayout;
  let milestoneNote = '';
  if (partyExpPerMember > 0) {
    const beforeExp = next;
    next = grantDeployedBattleExp(next, partyExpPerMember).state;
    const ms = grantCrossedMilestones(beforeExp, next);
    next = ms.state;
    milestoneNote = ms.note ? `；${ms.note}` : '';
  }
  const growthNote =
    isEmpowered && (xiuweiGain > 0 || partyExpPerMember > 0)
      ? `，修为 +${xiuweiGain}，全队经验 +${partyExpPerMember}${expPillCount > 0 ? `，${expPillLabel} ×${expPillCount}` : ''}${milestoneNote}`
      : milestoneNote;

  // 通关或燃引魔香深入 4 层以上：额外掉落 1 枚随机历史名宿残魂（仅满额出征、法相已启封且非首探时掉落，堵死 0 体力刷残魂）
  let droppedAspectNote = '';
  const aspectsAlreadyOpen = getGameProgression(next).features.soulAspects;
  if (isEmpowered && !run.maidenFree && aspectsAlreadyOpen && (outcome === 'cleared' || (outcome === 'retreated' && run.charmActive && run.depth >= 4))) {
    const aspectPool = SOUL_ASPECT_REGISTRY.filter((a) => !a.morphId);
    const rng = createRng(run.seed * 71 + run.depth * 31 + next.wins * 19 + 409);
    const picked = rng.pick(aspectPool);
    const unlocked = unlockSoulAspect(next, picked.id);
    if (unlocked.ok) {
      next = unlocked.state;
      droppedAspectNote = `，${unlocked.message}`;
    }
  }

  // 装备入袋（满额出征保留全部暂存装备；0体力自由探索每日赏金内最多带回 1 件非命名普通装，超额试阵模式 0 掉落）
  let keptEquip: Equipment[];
  if (freeExploreCapped) {
    keptEquip = [];
  } else if (!isEmpowered) {
    const nonNamed = run.bag.equipment.filter((e) => !isNamedGear(e));
    keptEquip = nonNamed.length > 0 ? [nonNamed[0]!] : [];
  } else if (outcome === 'defeated') {
    if (run.bag.equipment.length > 0) {
      const sorted = [...run.bag.equipment].sort((a, b) => {
        const sa = RARITY_MULTIPLIER[a.rarity] * 100 + a.itemLevel + (isNamedGear(a) ? 50 : 0);
        const sb = RARITY_MULTIPLIER[b.rarity] * 100 + b.itemLevel + (isNamedGear(b) ? 50 : 0);
        return sb - sa;
      });
      keptEquip = [sorted[0]!];
    } else {
      keptEquip = [];
    }
  } else {
    keptEquip = run.bag.equipment;
  }
  if (keptEquip.length) {
    next = {
      ...next,
      discoveredNamedGearIds: recordNamedLoot(next, keptEquip),
      inventory: [...next.inventory, ...keptEquip],
    };
  }

  // 天材地宝入匣（仅满额出征带回，0 体力试阵不产奇珍）
  const keptTreasures = !isEmpowered || outcome === 'defeated' ? [] : (run.bag.treasures ?? []);
  for (const tid of keptTreasures) {
    next = grantHeavenlyTreasure(next, tid, 1);
  }
  const treasureNote = keptTreasures.length
    ? `，天材地宝：${keptTreasures.map((id) => HEAVENLY_TREASURE_MAP.get(id)?.name ?? id).join('、')}`
    : '';

  // 秘境行 2.0 + 破劫跨系统咬合：发放统一「悟道印」（筑基 Band 3 起产，未解封前严格 0 产杜绝幽灵货币；0 体力每日限 2 趟且封顶 ≤3 印；0 战瞬撤 0 印）
  const shaTier = run.shaTier ?? 0;
  const shaSpec = getShaTierSpec(shaTier);
  const earnedSeals =
    !allowSettleSeals || freeExploreCapped || zeroBattleFreeRetreat
      ? 0
      : !isEmpowered
        ? outcome === 'cleared'
          ? 3
          : outcome === 'retreated'
            ? Math.min(2, Math.max(1, Math.floor(run.depth / 2)))
            : 0
        : outcome === 'cleared'
          ? Math.max(
              8,
              Math.round(
                (10 + run.depth * 2 + shaSpec.sealBonus + run.demonInfusions.length * 3) *
                  (greedBonus > 1 ? 1.2 : 1) *
                  ascMult,
              ),
            )
          : outcome === 'retreated'
            ? Math.max(3, Math.round((run.depth * 2 + shaSpec.sealBonus * 0.5) * ascMult))
            : Math.max(1, Math.floor(run.depth * 0.8));

  const prevMeta = normalizeExpeditionMeta(next.expeditionMeta);
  // 0 体力自由探索严禁清除满额出征的开局种子锁（lockedEntrySeed / lockedOpeningChoices），彻底堵死 0 体洗满额开局秘宝漏洞！
  const cleanMeta = isEmpowered
    ? (() => {
        const { lockedEntrySeed: _unlock, lockedOpeningChoices: _unlockChoices, ...rest } = prevMeta;
        return rest;
      })()
    : prevMeta;
  const prevClearedTier = cleanMeta.highestClearedTierByRealm[run.realmId];
  let unlockedNextShaTier: number | undefined;
  const nextHighest = { ...cleanMeta.highestClearedTierByRealm };
  const nextSigPity = { ...(cleanMeta.signaturePityByRealm ?? {}) };
  // 仅满额出征可触发首通破格奖励与煞阶解锁（0 体力自由探索严禁绕过首通白嫖寻访帖/奇珍/法相！）
  const isFirstRealmClear = isEmpowered && outcome === 'cleared' && prevClearedTier == null;
  if (isEmpowered && outcome === 'cleared') {
    const newBest = prevClearedTier == null ? shaTier : Math.max(prevClearedTier, shaTier);
    nextHighest[run.realmId] = newBest;
    if ((prevClearedTier == null || shaTier > prevClearedTier) && shaTier < MAX_SHA_TIER) {
      unlockedNextShaTier = shaTier + 1;
    }
    if (opts.droppedNamedOnBoss) {
      nextSigPity[run.realmId] = 0;
    } else {
      nextSigPity[run.realmId] = Math.min(2, (nextSigPity[run.realmId] ?? 0) + 1);
    }
  }
  const isValidFirstRunFinish =
    outcome === 'cleared' ||
    (outcome === 'retreated' && !zeroBattleFreeRetreat && (run.battlesWon ?? 0) >= 1);
  next = {
    ...next,
    seed: isEmpowered ? next.seed + 1 : next.seed,
    expeditionMeta: {
      ...cleanMeta,
      seals: cleanMeta.seals + earnedSeals,
      highestClearedTierByRealm: nextHighest,
      signaturePityByRealm: nextSigPity,
      maidenUsed: Boolean(cleanMeta.maidenUsed || !zeroBattleFreeRetreat),
      ...(cleanMeta.firstRunCompleted || isValidFirstRunFinish ? { firstRunCompleted: true } : {}),
      ...(!isEmpowered
        ? {
            freeExploreRewardDay: today,
            freeExploreRewardCount: freeExploreHasReward ? usedFreeToday + 1 : usedFreeToday,
          }
        : {}),
    },
  };

  // 并行秘境星图首通破格奖励（每卷首通直接提前馈赠专属机缘！）
  let realmBreakNote = '';
  if (isFirstRealmClear) {
    if (run.realmId === 'realm_shield_corridor') {
      next = {
        ...next,
        currencies: { ...next.currencies, ticket: (next.currencies.ticket ?? 0) + 1 },
      };
      realmBreakNote = '，✦ 首通盾鸣古廊获赠【寻访帖 ×1】，可去道友·寻访再邀 1 位道友！';
    } else if (run.realmId === 'realm_oil_cavern') {
      if (getTreasureProgressionStage(next) >= 1) {
        next = grantHeavenlyTreasure(next, 'treasure_crimson_heart', 1);
        realmBreakNote = '，✦ 首通油火丹窟破格获赠奇珍【赤焰丹心】！';
      } else {
        const boost = transactItems(next, {
          gain: [
            { itemId: 'gold', count: 220 },
            { itemId: 'exp_pill_1', count: 4 },
            { itemId: 'xiuwei', count: 120 },
          ],
        });
        if (boost.ok) next = boost.state;
        realmBreakNote = '，✦ 首通油火丹窟获赠筑基冲刺重赏（灵石 +220 · 小培元丹 ×4 · 修为 +120）！';
      }
    } else if (run.realmId === 'realm_raven_cliff') {
      const unlocked = unlockSoulAspect(next, 'aspect_libai');
      next = unlocked.state;
      const open = next.daoOpen ?? { chosenBranches: [], earlyUnlocks: [], discoveredSecrets: [] };
      next = {
        ...next,
        daoOpen: { ...open, earlyUnlocks: [...new Set([...open.earlyUnlocks, 'aspect_early'])] },
      };
      realmBreakNote = '，✦ 首通落鸦绝壁破格唤醒名宿法相【李白】并提前开启法相附体！';
    } else if (run.realmId === 'realm_blood_tomb') {
      const open = next.daoOpen ?? { chosenBranches: [], earlyUnlocks: [], discoveredSecrets: [] };
      next = {
        ...next,
        daoOpen: { ...open, earlyUnlocks: [...new Set([...open.earlyUnlocks, 'demon_slot'])] },
      };
      realmBreakNote = '，✦ 首通血煞古陵破格提前解锁【炼魔台 1 号位】！';
    } else if (run.realmId === 'realm_mirror_realm') {
      const open = next.daoOpen ?? { chosenBranches: [], earlyUnlocks: [], discoveredSecrets: [] };
      next = {
        ...next,
        twin: {
          ...(next.twin ?? { hasTwin: true, learned: [], arts: [] }),
          hasTwin: true,
          learned: [...new Set([...(next.twin?.learned ?? []), 'regen' as const])],
          foldStone: next.twin?.foldStone ?? 'stored',
        },
        daoOpen: { ...open, earlyUnlocks: [...new Set([...open.earlyUnlocks, 'twin_early'])] },
      };
      realmBreakNote = '，✦ 首通镜花幻界破格获赠【折阵石】并提前解封万物赋予！';
    }
  }

  // 隐秘④：贪得无厌（单趟秘境连续 2 次放弃撤离加码仍活着出境 → 劫气撕裂提前直通心魔劫！）
  let secretNote = '';
  if (outcome !== 'defeated' && (run.pushedDeeperCount ?? 0) >= 2) {
    const disc = grantSecretDiscovery(next, 'secret_greed_rift', { earlyUnlock: 'karma_rift' });
    next = disc.state;
    if (disc.message) secretNote += `，${disc.message}`;
  }

  // 天机劫气跨局结算（仅魔修劫气启封后生效；凯旋/贪心深入推高劫气博更高档红利，折戟自动缓落）
  const karmaSettled =
    !allowSettleKarma || zeroBattleFreeRetreat || freeExploreCapped
      ? {
          state: next,
          delta: 0,
          heat: normalizeKarmaState(next.karma).heat,
          tier: getKarmaTier(normalizeKarmaState(next.karma).heat),
        }
      : settleExpeditionKarma(next, {
          outcome,
          shaTier,
          infusionCount: run.demonInfusions.length,
          pushedDeeperCount: run.pushedDeeperCount ?? 0,
        });
  next = karmaSettled.state;
  const payoutProg = getGameProgression(next);
  const karmaNote =
    payoutProg.features.karmaTribulation && karmaSettled.delta !== 0
      ? `，天机劫气 ${karmaSettled.delta > 0 ? `+${karmaSettled.delta}` : karmaSettled.delta}（当前 ${karmaSettled.heat}·${karmaSettled.tier.label}）`
      : '';

  const unlockNote =
    unlockedNextShaTier != null && payoutProg.features.expeditionSha
      ? `，解锁【${getShaTierSpec(unlockedNextShaTier).label}】`
      : '';
  const label =
    outcome === 'cleared'
      ? '满载凯旋'
      : outcome === 'retreated'
        ? '见好就收·平安撤离'
        : keptEquip.length > 0
          ? `折戟撤退（保底抢回基础材与【${equipmentDisplayName(keptEquip[0]!)}】）`
          : '折戟撤退（保底带出基础材）';
  const fateNote =
    bonusClearTickets > 0
      ? `，寻访帖 +${bonusClearTickets}`
      : '';
  const freePracticeNote = freeExploreCapped
    ? `（今日 0 体力探索赏金已领满 ${FREE_EXPLORE_DAILY_REWARD_LIMIT}/${FREE_EXPLORE_DAILY_REWARD_LIMIT} · 试阵模式 0 掉落）`
    : !isEmpowered
      ? `（0体力轻量探索 ${usedFreeToday + 1}/${FREE_EXPLORE_DAILY_REWARD_LIMIT}，耗10体力可享全额掉落）`
      : '';
  const fragPart = fragments > 0 ? `，器胚碎片 +${fragments}` : '';
  const stonePart = enhanceStones > 0 ? `，淬灵石 +${enhanceStones}` : '';
  const sealPart = earnedSeals > 0 ? `，悟道印 +${earnedSeals}` : '';
  const finishedRun: ExpeditionRun = {
    ...run,
    bag: !isEmpowered || outcome === 'defeated' ? { ...run.bag, equipment: keptEquip } : run.bag,
    phase: 'finished',
    outcome,
    firstRealmCleared: isFirstRealmClear || undefined,
    activeNode: undefined,
    earnedSeals,
    unlockedNextShaTier,
    karmaDelta: karmaSettled.delta,
    history: [
      ...run.history,
      freeExploreCapped
        ? `${label}${freePracticeNote}${unlockNote}${realmBreakNote}${secretNote}`
        : `${label}：灵石 +${gold}${fragPart}${stonePart}${fateNote}${sealPart}${growthNote}${keptEquip.length ? `，装备 ×${keptEquip.length}` : ''}${treasureNote}${droppedAspectNote}${unlockNote}${realmBreakNote}${secretNote}${karmaNote}${freePracticeNote}`,
    ].slice(-16),
  };

  // 接入寻访免费保底「历练赠帖 0/60」：满额出征或新手首探通关即计 10 点（深入 ≥3 层撤离计 5 点）
  if (isEmpowered && (outcome === 'cleared' || (outcome === 'retreated' && run.depth >= 3))) {
    const recruitPts = outcome === 'cleared' ? EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost : 5;
    next = grantRecruitChallengeProgress(next, recruitPts).state;
  }

  // 通关/首探自动点亮洞府·摸鱼道场离线吐纳，彻底杜绝「步入洞府忘了点开启吐纳白挂半天」
  if ((outcome === 'cleared' || outcome === 'retreated') && !next.gathering) {
    next = { ...next, gathering: { since: Date.now(), hours: 0 } };
  }

  // 初始化新档 daoOpen 标记，避免新档因秘境残魂/道韵掉落误触老档反推而锁死四枝主修！
  if (!next.daoOpen) {
    next = { ...next, daoOpen: normalizeDaoOpen(undefined) };
  }
  const finalState = runExpeditionEventHooks({
    stage: 'finish',
    state: {
      ...next,
      expeditionRun: finishedRun,
      wins: outcome === 'cleared' && !freeExploreCapped ? next.wins + 1 : next.wins,
    },
    realmId: run.realmId,
    outcome,
  });
  const rawSettlementMsg = freeExploreCapped
    ? `【${realm.name}】${label}${freePracticeNote}${unlockNote}${realmBreakNote}${secretNote}`
    : `【${realm.name}】${label}！灵石 +${gold}${fragPart}${fateNote}${sealPart}${growthNote}${keptEquip.length ? `，装备 ×${keptEquip.length}` : ''}${treasureNote}${droppedAspectNote}${unlockNote}${realmBreakNote}${secretNote}${karmaNote}${freePracticeNote}`;
  return {
    state: finalState,
    message: /[！。]$/.test(rawSettlementMsg) ? rawSettlementMsg : `${rawSettlementMsg}。`,
  };
}

function executeExpeditionBattle(
  player: PlayerState,
  run: ExpeditionRun,
  node: ExpeditionNode,
  opts: { anomalyActive?: boolean; bonusBlessingId?: string } = {},
): ExpeditionActionResult {
  const realm = getExpeditionRealm(run.realmId)!;
  const encIndex = Math.max(0, ENCOUNTERS.findIndex((e) => e.id === (node.encounterId ?? realm.skirmishEncounterIds[0])));
  const isBoss = node.kind === 'boss';
  const isElite = node.kind === 'elite' || opts.anomalyActive;
  const bossPreview = isBoss ? previewDemonBoss(run.realmId, run.demonInfusions) : null;

  const shaTier = run.shaTier ?? 0;
  const shaSpec = getShaTierSpec(shaTier);
  const karmaTier = getKarmaTier(run.karmaHeatSnapshot ?? normalizeKarmaState(player.karma).heat);
  // 新手平滑梯级爬坡（wins 0..5 每步 Boss 血量增量严格 ≤1.40× 且逐趟真实抬升张力，彻底告别断崖与无压迫碾压！）
  const isNoviceCorridor = run.realmId === 'realm_shield_corridor' && shaTier === 0;
  const winsNow = player.wins ?? 0;
  const novicePressureMult = run.maidenFree
    ? isBoss
      ? 0.42
      : 0.5
    : isNoviceCorridor
      ? winsNow <= 1
        ? isBoss
          ? 0.53
          : 0.62
        : winsNow === 2
          ? isBoss
            ? 0.67
            : 0.76
          : winsNow === 3
            ? isBoss
              ? 0.85
              : 0.94
            : winsNow === 4
              ? isBoss
                ? 1.07
                : 1.14
              : 1.28
      : 1;
  const effectiveKarmaPressure = isNoviceCorridor && winsNow < 4 ? 0 : karmaTier.enemyPressureBonus;
  const pressure =
    (realm.basePressure + (run.depth - 1) * realm.pressureStep) *
    novicePressureMult *
    (1 + shaSpec.pressureBonus + effectiveKarmaPressure) *
    (opts.anomalyActive ? 1.3 : isElite ? 1.22 : 1) *
    (isBoss ? 1.35 : 1) *
    (bossPreview ? bossPreview.pressureMultiplier : 1);

  const partyPlayer: PlayerState = { ...player, formation: run.formation };
  const party = buildPlayerParty(partyPlayer).map((u): UnitRuntime => {
    const ratio = Math.max(0.1, Math.min(1, run.hpRatios[u.templateId] ?? 1));
    // 严格以标准开战基础灵气 20 + 角色天赋开局气为起点（杜绝读取 factory 默认 maxQi=100 导致营火+30气与开战加气秘宝全失效！）
    const startBaseQi = 20 + (u.startQiBonus ?? 0);
    return {
      ...u,
      hp: Math.max(1, Math.floor(u.maxHp * ratio)),
      qi: Math.min(u.maxQi, startBaseQi + run.nextBattleBonusQi),
    };
  });

  const battleSeed = (run.seed ^ Math.imul(run.depth, 0x45d9f3b) ^ Math.imul(node.lane + 1, 997)) >>> 0;
  const battle = createBattle(party, battleSeed, encIndex, {
    pressure,
    preservePlayerVitals: true,
    encounterDisplayName:
      isBoss && bossPreview
        ? bossPreview.title
        : `${realm.name}${shaTier > 0 ? `·${shaSpec.label}` : ''}·第${run.depth}层·${node.title}`,
  });

  // 按节点主题分化敌军称谓，兼顾九宫紧凑格宽（Boss 格称谓 ≤ 5 字防截断）
  if (isBoss && bossPreview) {
    let guardIdx = 0;
    for (const foe of battle.enemy.units) {
      if (foe.rank === 'boss') {
        foe.name = run.demonInfusions.length > 0 ? `${realm.name.slice(0, 2)}·魔主` : `${realm.name.slice(0, 2)}魔主`;
      } else {
        guardIdx += 1;
        foe.name = guardIdx === 1 ? '左护卫' : '右护卫';
      }
    }
  } else if (node.title.includes('异兽巢穴')) {
    const beastNames = ['玄甲岩兽', '裂脊妖狼', '赤鳞地龙'];
    battle.enemy.units.forEach((foe, idx) => {
      foe.name = foe.rank === 'boss' ? '巢穴妖王' : (beastNames[idx % beastNames.length] ?? foe.name);
    });
  } else if (node.title.includes('古修魔傀')) {
    const puppetNames = ['玄铜战傀', '噬灵石俑', '残阵符傀'];
    battle.enemy.units.forEach((foe, idx) => {
      foe.name = foe.rank === 'boss' ? '古修镇傀' : (puppetNames[idx % puppetNames.length] ?? foe.name);
    });
  } else if (node.title.includes('迷雾游妖')) {
    const mistNames = ['迷雾影煞', '幽廊游妖', '断魂斥候'];
    battle.enemy.units.forEach((foe, idx) => {
      foe.name = mistNames[idx % mistNames.length] ?? foe.name;
    });
  } else if (node.title.includes('镇碑强敌')) {
    const guardNames = ['碑灵卫士', '石铭煞将', '古碑守卫'];
    battle.enemy.units.forEach((foe, idx) => {
      foe.name = foe.rank === 'boss' ? '古碑煞主' : (guardNames[idx % guardNames.length] ?? foe.name);
    });
  } else if (node.title.includes('古道前哨')) {
    const scoutNames = ['玄铁哨卒', '重盾前锋', '古道游骑'];
    battle.enemy.units.forEach((foe, idx) => {
      foe.name = scoutNames[idx % scoutNames.length] ?? foe.name;
    });
  } else if (node.title.includes('秘境伏兵')) {
    const ambushNames = ['暗廊刺客', '煞甲伏兵', '阴煞弩手'];
    battle.enemy.units.forEach((foe, idx) => {
      foe.name = ambushNames[idx % ambushNames.length] ?? foe.name;
    });
  } else if (node.title.includes('残阵巡卫')) {
    const patrolNames = ['残阵铁卫', '青铜巡傀', '断剑卫士'];
    battle.enemy.units.forEach((foe, idx) => {
      foe.name = patrolNames[idx % patrolNames.length] ?? foe.name;
    });
  } else if (node.title.includes('异象阵眼·归墟')) {
    const voidNames = ['归墟噬影', '裂隙阵灵', '幽渊守魂'];
    battle.enemy.units.forEach((foe, idx) => {
      foe.name = foe.rank === 'boss' ? '归墟阵主' : (voidNames[idx % voidNames.length] ?? foe.name);
    });
  } else if (node.title.includes('异象阵眼·雷巢')) {
    const thunderNames = ['雷巢妖蜂', '电弧灵兽', '紫霄雷傀'];
    battle.enemy.units.forEach((foe, idx) => {
      foe.name = foe.rank === 'boss' ? '雷巢妖主' : (thunderNames[idx % thunderNames.length] ?? foe.name);
    });
  }

  // 6 卷全周期双轨敌强标定：
  // - 卷 1~3 凡尘~二煞：静态安全刷；三煞起（shaTier >= 3）按离散大境 effectiveTier 查固定静态表自适应抬升（绝不读取实时攻击/战力，破境换装永远严格变强！）
  // - 卷 4~6：固定对应大境标定，与解冻后的中后期装等强度精准咬合
  const isEarlyThreeRealm =
    run.realmId === 'realm_shield_corridor' ||
    run.realmId === 'realm_oil_cavern' ||
    run.realmId === 'realm_raven_cliff';
  const heroScaleProg = getProgress(player, 'hero');
  const heroEffectiveTier = Math.max(heroScaleProg.breakthroughTier, tierForLevel(heroScaleProg.level));
  const HIGH_SHA_TIER_TABLE: Record<number, { hp: number; atk: number; def: number }> = {
    1: { hp: 2.1, atk: 1.75, def: 1.65 },  // 筑基
    2: { hp: 3.6, atk: 2.7, def: 2.5 },    // 开光
    3: { hp: 5.8, atk: 4.0, def: 3.6 },    // 辟谷
    4: { hp: 9.2, atk: 6.0, def: 5.4 },    // 金丹
    5: { hp: 15.0, atk: 9.2, def: 8.2 },   // 元婴
    6: { hp: 24.0, atk: 14.0, def: 12.2 }, // 化神及以上
  };
  const endgameRealmMult =
    run.realmId === 'realm_void_abyss'
      ? { hp: 24.0, atk: 13.5, def: 11.5 }
      : run.realmId === 'realm_mirror_realm'
        ? heroEffectiveTier >= 2
          ? { hp: 9.2, atk: 5.6, def: 4.8 }
          : { hp: 3.8, atk: 2.6, def: 2.2 }
        : run.realmId === 'realm_blood_tomb'
          ? heroEffectiveTier >= 2
            ? { hp: 5.5, atk: 3.8, def: 3.4 }
            : { hp: 2.6, atk: 2.0, def: 1.8 }
          : isEarlyThreeRealm && shaTier >= 3 && heroEffectiveTier >= 1
            ? HIGH_SHA_TIER_TABLE[Math.min(6, heroEffectiveTier)]!
            : null;
  const smoothShaHpMult = shaTier > 0 ? Math.pow(shaTier <= 4 ? 1.19 : 1.24, shaTier) : 1;
  const smoothShaAtkMult = shaTier > 0 ? Math.pow(1.23, shaTier) : 1;
  const smoothShaDefMult = shaTier > 0 ? Math.pow(1.13, shaTier) : 1;
  const enemyShieldPct = (shaTier >= 2 ? 0.1 + (shaTier - 2) * 0.04 : 0) + karmaTier.enemyStartShieldPct;

  if (endgameRealmMult || shaTier > 0 || enemyShieldPct > 0) {
    for (const foe of battle.enemy.units) {
      if (foe.shadeOf) continue;
      const rHp = endgameRealmMult ? endgameRealmMult.hp : 1;
      const rAtk = endgameRealmMult ? endgameRealmMult.atk : 1;
      const rDef = endgameRealmMult ? endgameRealmMult.def : 1;
      const totalHpMult = rHp * smoothShaHpMult;
      const totalAtkMult = rAtk * smoothShaAtkMult;
      const totalDefMult = rDef * smoothShaDefMult;
      if (totalHpMult > 1) {
        foe.maxHp = Math.round(foe.maxHp * totalHpMult);
        foe.hp = foe.maxHp;
      }
      if (totalAtkMult > 1) {
        foe.atk = Math.max(foe.atk, Math.round(foe.atk * totalAtkMult));
      }
      if (totalDefMult > 1) {
        foe.def = Math.max(foe.def, Math.round(foe.def * totalDefMult));
        foe.res = Math.max(foe.res, Math.round(foe.res * totalDefMult));
      }
      if (enemyShieldPct > 0) {
        foe.shield += Math.max(1, Math.floor(foe.maxHp * enemyShieldPct));
      }
      if (shaTier >= 5) {
        foe.critResist = Math.min(0.45, (foe.critResist ?? 0) + (shaTier - 4) * 0.035);
      }
      if (shaTier >= 7) {
        foe.qi = Math.min(foe.maxQi, foe.qi + 14);
        foe.critRating = (foe.critRating ?? 0) + (shaTier - 6) * 20;
        if (shaTier >= 9 && isBoss) {
          foe.shield += Math.floor(foe.maxHp * 0.14);
          foe.critResist = Math.min(0.5, (foe.critResist ?? 0) + 0.08);
        }
      }
    }
  }

  // 斩破心魔后的「道心通明」顺风祝福：全队开局 +20 气 +12% 护盾
  if (run.lucidActive) {
    for (const ally of battle.player.units) {
      if (ally.shadeOf) continue;
      ally.qi = Math.min(ally.maxQi, ally.qi + 20);
      ally.shield += Math.max(1, Math.floor(ally.maxHp * 0.12));
    }
    battle.log.push('✦ 【道心通明】顺风加持：全队开局 +20 灵气与 12% 护盾！');
  }

  // 注入己方万物道韵、共鸣与剑灵
  prepareTwin(partyPlayer, battle);
  prepareShadows(partyPlayer, battle);

  // 注入六卷专属场地天道法则 + 秘境局内四阶秘宝（含升重与羁绊）
  applyRealmLawOnStart(battle, run.realmId);
  // 首探/二探适度收紧盾鸣古廊开局白给护盾（18% → 10%/12%），避免护盾完全吞噬敌伤致全屏 ⚡-10 刮痧，同时保首探 95% 稳胜！
  if (isNoviceCorridor && (run.maidenFree || winsNow <= 1)) {
    const allyShieldCapPct = run.maidenFree ? 0.1 : 0.12;
    for (const ally of battle.player.units) {
      if (ally.shadeOf) continue;
      ally.shield = Math.min(ally.shield, Math.max(10, Math.floor(ally.maxHp * allyShieldCapPct)));
    }
  }
  applyExpeditionBlessingsOnStart(battle, run.blessings, run.blessingStacks);
  // 盾鸣古廊前 5 趟平滑梯级调校：首探 95%+ 稳赢但每层均有真实破盾与血量交锋，2~5 趟逐步撤除新手保护让玩家感受到升级/抽卡/换装/布阵的真实拉动力！
  if (isNoviceCorridor) {
    battle.maxTurns = Math.max(battle.maxTurns, run.maidenFree ? 42 : 36);
  }
  if (run.maidenFree || (isNoviceCorridor && winsNow <= 4) || (run.realmId === 'realm_shield_corridor' && shaTier === 1 && winsNow <= 2)) {
    const isEarlySha1 = !run.maidenFree && !isNoviceCorridor && shaTier === 1;
    const shieldCapPct = run.maidenFree ? 0.08 : isEarlySha1 ? 0.16 : winsNow <= 1 ? 0.13 : winsNow === 2 ? 0.16 : winsNow === 3 ? 0.19 : 0.21;
    const minionHpMult = run.maidenFree ? 0.65 : isEarlySha1 ? 0.82 : winsNow <= 1 ? 0.8 : winsNow === 2 ? 0.86 : winsNow === 3 ? 0.9 : 0.94;
    const minionDefMult = run.maidenFree ? 0.54 : isEarlySha1 ? 0.82 : winsNow <= 1 ? 0.76 : winsNow === 2 ? 0.84 : winsNow === 3 ? 0.9 : 0.94;
    const bossHpMult = run.maidenFree ? 0.58 : isEarlySha1 ? 0.72 : winsNow <= 1 ? 0.65 : winsNow === 2 ? 0.74 : winsNow === 3 ? 0.82 : 0.9;
    const bossDefMult = run.maidenFree ? 0.45 : isEarlySha1 ? 0.78 : winsNow <= 1 ? 0.7 : winsNow === 2 ? 0.8 : winsNow === 3 ? 0.88 : 0.92;
    const noviceAtkBoost = run.maidenFree ? (isBoss ? 0.95 : 1.03) : isEarlySha1 ? 1.05 : winsNow <= 1 ? 1.46 : winsNow === 2 ? 1.34 : 1.22;
    // 静态最低攻击底线（绝不读玩家属性）：前两层跨过低防阈值（告别开场固定 -10 木桩），同时保持首探 ≥96% 稳胜！
    const staticAtkFloor = run.maidenFree
      ? run.depth <= 2
        ? 9
        : 0
      : winsNow <= 1
        ? isBoss
          ? 16
          : isElite
            ? 15
            : 13
        : 0;
    for (const foe of battle.enemy.units) {
      if (foe.shadeOf) continue;
      if (noviceAtkBoost > 1) {
        foe.atk = Math.max(foe.atk, Math.round(foe.atk * noviceAtkBoost));
      }
      if (staticAtkFloor > 0) {
        foe.atk = Math.max(foe.atk, foe.rank === 'boss' ? staticAtkFloor : Math.round(staticAtkFloor * 0.92));
      }
      if (foe.rank !== 'boss') {
        foe.maxHp = Math.max(20, Math.round(foe.maxHp * minionHpMult));
        foe.hp = Math.min(foe.hp, foe.maxHp);
        foe.def = Math.max(1, Math.round(foe.def * minionDefMult));
        foe.res = Math.max(1, Math.round(foe.res * minionDefMult));
      } else {
        foe.maxHp = Math.max(40, Math.round(foe.maxHp * bossHpMult));
        foe.hp = Math.min(foe.hp, foe.maxHp);
        foe.def = Math.max(1, Math.round(foe.def * bossDefMult));
        foe.res = Math.max(1, Math.round(foe.res * bossDefMult));
      }
      foe.shield = Math.min(foe.shield, Math.max(4, Math.floor(foe.maxHp * shieldCapPct)));
    }
  }

  // 异象节点启用归墟/蜂巢
  if (opts.anomalyActive) {
    prepareField(battle, realm.anomalyField);
  }

  // 终层魔主注入炼魔台法则：精准定位真正的首领单位（rank === 'boss'），杜绝喂错给前排小怪！
  if (isBoss && run.demonInfusions.length) {
    const boss = battle.enemy.units.find((u) => u.rank === 'boss') ?? battle.enemy.units[0];
    if (boss) {
      boss.name = bossPreview!.title;
      boss.traitArts = [...run.demonInfusions];
      boss.shadowGuard = boss.shadowGuard || run.demonInfusions.includes('borrow');
      boss.shadowRaise = boss.shadowRaise || run.demonInfusions.includes('raise');
      boss.t3State = {
        ...(boss.t3State ?? {}),
        spark: run.demonInfusions.includes('spark'),
        spring: run.demonInfusions.includes('spring'),
        returnSoul: run.demonInfusions.includes('returnSoul'),
      };
      // 喂入「借影」时，在敌方空位真实召出 2 名「魔影卫」替魔主承伤与替死！
      if (run.demonInfusions.includes('borrow')) {
        const occupied = new Set(battle.enemy.units.map((u) => u.slot));
        const freeSlots = ALL_SLOTS.filter((s) => !occupied.has(s)).slice(0, 2);
        for (const slot of freeSlots) {
          const shadeHp = Math.max(1, Math.floor(boss.maxHp * 0.22));
          battle.enemy.units.push({
            ...boss,
            slot,
            uid: `shade:${boss.uid}:${slot}`,
            shadeOf: boss.uid,
            templateId: 'shade',
            rank: 'normal',
            name: `魔影卫${slot}`,
            hp: shadeHp,
            maxHp: shadeHp,
            shield: 0,
            qi: 0,
            statuses: [],
            traitArts: undefined,
            shadowGuard: false,
            shadowRaise: false,
            t3State: {},
            skill: { ...boss.skill, tags: [], effects: [], applyStatus: [] },
          });
        }
        if (freeSlots.length > 0) {
          battle.log.push(`✦ 炼魔【借影】生效：${boss.name} 化出 ${freeSlots.length} 道魔影卫护驾替死！`);
        }
      }
    }
  }

  // 终局第六卷「万法归墟」关底魔主启用首回合防 1T FTK 保护（与高难天劫同口径，杜绝满配化神一回合秒杀魔主）
  if (isBoss && run.realmId === 'realm_void_abyss') {
    battle.antiFtkTurn1 = true;
  }

  // 战前锁定敌我初始生命/护盾/灵气快照，供全屏战盘逐帧重演精准还原开局盾与残血
  battle.initialUnitsSnapshot = {
    player: battle.player.units.map((u) => ({
      uid: u.uid,
      hp: u.hp,
      maxHp: u.maxHp,
      shield: u.shield,
      qi: u.qi,
    })),
    enemy: battle.enemy.units.map((u) => ({
      uid: u.uid,
      hp: u.hp,
      maxHp: u.maxHp,
      shield: u.shield,
      qi: u.qi,
    })),
  };

  const finished = runAutoBattle(battle, battleSeed);
  const won = finished.status === 'won';

  // 回写跨场血量（阵亡主力留 15% 残血，强制鼓励候补轮换或调息丹）
  const nextHpRatios: Record<string, number> = { ...run.hpRatios };
  for (const u of finished.player.units) {
    if (u.shadeOf) continue;
    nextHpRatios[u.templateId] = u.dead ? 0.15 : Math.max(0.1, Number((u.hp / Math.max(1, u.maxHp)).toFixed(3)));
  }

  const telemetry = extractBattleTelemetry(finished);
  const resonances = [
    ...new Set(
      finished.events
        .map((e) => (typeof e.payload.resonanceName === 'string' ? e.payload.resonanceName : ''))
        .filter(Boolean),
    ),
  ];
  const chains = telemetry.chainEvents;
  const summary = {
    won,
    title: isBoss && bossPreview ? bossPreview.title : node.title,
    turns: finished.turn,
    chains,
    resonances,
    logTail: finished.log.slice(-6),
    totalDamage: telemetry.totalDamage,
    ruleDamageSharePct: telemetry.ruleDamageSharePct,
    maxChainDepth: telemetry.maxChainDepth,
    topTriggers: telemetry.ruleTriggers.slice(0, 4).map((t) => ({ name: t.name, count: t.count })),
    highlightLines: telemetry.highlightLines.slice(0, 6),
  };

  if (!won) {
    const failedRun: ExpeditionRun = {
      ...run,
      hpRatios: nextHpRatios,
      nextBattleBonusQi: 0,
      lastBattleSummary: summary,
    };
    const clearedStealth = player.daoOpen?.bossKeyBuffReady
      ? { ...player, daoOpen: { ...normalizeDaoOpen(player.daoOpen), bossKeyBuffReady: false } }
      : player;
    const payout = finalizeExpeditionPayout(clearedStealth, failedRun, 'defeated');
    const timeoutNote =
      finished.turn >= finished.maxTurns
        ? `（${finished.maxTurns} 回合超时 · 破盾/输出不足，建议调整主角对位或换装强化）`
        : '';
    return {
      ok: true,
      state: payout.state,
      message: timeoutNote ? `${payout.message}${timeoutNote}` : payout.message,
      battle: finished,
    };
  }

  // 胜利：仅在满额出征且已解锁《道藏》/万物赋予后推进战场条件参悟（堵死 0 体力自由探索无限刷悟道印换寻访帖漏洞！）
  const isEmpoweredBattle = run.mode === 'empowered' || EXPEDITION_ECONOMY_CONFIG.freeStaminaMode;
  const battleProg = getGameProgression(player);
  const daoProg =
    isEmpoweredBattle && (battleProg.tabs.codex || battleProg.features.causalForge || battleProg.features.twinForge)
      ? settleDaoProgress(player, finished, { ...EMPTY_SETTLEMENT })
      : { state: player, settlement: { ...EMPTY_SETTLEMENT } };
  let nextState = daoProg.state;
  // 战斗中若触发了老板键「暗度陈仓」隐匿，消耗掉一次性状态
  if (nextState.daoOpen?.bossKeyBuffReady) {
    nextState = { ...nextState, daoOpen: { ...nextState.daoOpen, bossKeyBuffReady: false } };
  }

  // 隐秘②④⑥自动记录：单骑孤勇 / 残血绝境翻盘 / 隐藏拓扑牌型 / 华夏宿命暗线
  const liveOriginals = finished.player.units.filter((u) => !u.shadeOf);
  if (party.length === 1) {
    const solo = grantSecretDiscovery(nextState, 'secret_solo_victory', { earlyUnlock: 'twin_early', bonusSeals: 15 });
    nextState = solo.state;
    if (solo.newlyDiscovered) {
      nextState = {
        ...nextState,
        twin: {
          ...(nextState.twin ?? { hasTwin: true, learned: [], arts: [] }),
          hasTwin: true,
          learned: [...new Set([...(nextState.twin?.learned ?? []), 'regen' as const])],
        },
      };
    }
  }
  const survivors = liveOriginals.filter((u) => !u.dead && u.hp > 0);
  if (survivors.length > 0 && survivors.every((u) => u.hp / Math.max(1, u.maxHp) < 0.2)) {
    nextState = grantSecretDiscovery(nextState, 'secret_brink_comeback', {
      earlyUnlock: 'blood_pact',
      bonusFate: 60,
    }).state;
  }
  const graphHands = buildCausalGraph(nextState).topologyHands;
  if (graphHands.includes('taiji_loop')) nextState = grantSecretDiscovery(nextState, 'secret_topology_taiji').state;
  if (graphHands.includes('infinity_loops')) nextState = grantSecretDiscovery(nextState, 'secret_topology_infinity').state;
  if (graphHands.includes('one_sword')) nextState = grantSecretDiscovery(nextState, 'secret_topology_one_sword').state;
  if (detectActiveHiddenAspectDuos(nextState, party).length > 0) {
    nextState = grantSecretDiscovery(nextState, 'secret_aspect_destiny').state;
  }

  // 累积暂存战利品并记录单战掉落清单（严格与结算发放规则对齐：0 体力超限 0 掉落、未超限最多 1 件非命名普通装且不报灵草）
  const rng = createRng(battleSeed ^ 0x517cc1b7);
  const freeExploreHasRewardNow = isEmpoweredBattle || getFreeExploreRewardsRemaining(nextState) > 0;
  const deltaGold = freeExploreHasRewardNow ? realm.baseGoldPerDepth * (isBoss ? 3 : isElite ? 2 : 1) : 0;
  const deltaFragments =
    freeExploreHasRewardNow && getGameProgression(nextState).features.gearForge
      ? realm.baseFragmentsPerDepth * (isBoss ? 3 : isElite ? 2 : 1)
      : 0;
  const deltaEnhanceStones = freeExploreHasRewardNow
    ? (isBoss ? 4 : isElite ? 2 : 1) + (isEmpoweredBattle && isBoss && rng.next() < 0.35 ? 1 : 0)
    : 0;
  const deltaHerbs = 0;
  const droppedEquipThisBattle: Equipment[] = [];
  const droppedTreasureNamesThisBattle: string[] = [];
  const nextBag: ExpeditionBagLoot = {
    ...run.bag,
    gold: run.bag.gold + deltaGold,
    fragments: run.bag.fragments + deltaFragments,
    enhanceStones: run.bag.enhanceStones + deltaEnhanceStones,
    herbs: run.bag.herbs + deltaHerbs,
    // 彻底停产已退役孤岛材料「留影矿」(mat_ore_spirit)，改为上方额外淬灵石直补！
    spiritOre: run.bag.spiritOre,
    equipment: [...run.bag.equipment],
    treasures: [...(run.bag.treasures ?? [])],
    discoveredResonances: [
      ...new Set([...run.bag.discoveredResonances, ...(daoProg.settlement.discoveredResonances ?? [])]),
    ],
    enlightenedLabels: [
      ...run.bag.enlightenedLabels,
      ...(daoProg.settlement.enlightenedLabel ? [daoProg.settlement.enlightenedLabel] : []),
    ],
  };

  // 四层装备金字塔掉落（按主角有效大境精准锚定细分装等；卷 1~3 低煞 0~2 在高境时封顶低 1 阶不倒挂 4~6 卷，3+ 煞解锁满装等！）
  const heroLootProg = getProgress(nextState, 'hero');
  const lootEffectiveTier = Math.max(heroLootProg.breakthroughTier, tierForLevel(heroLootProg.level));
  const dropTier =
    isEarlyThreeRealm && shaTier <= 2 && lootEffectiveTier >= 2
      ? lootEffectiveTier - 1
      : lootEffectiveTier;
  const heroWearBand = Math.max(
    wearBandFromRealm(heroLootProg.breakthroughTier),
    wearBandFromLevel(heroLootProg.level),
  );
  const maxWearableIlvl = Math.min(100, (heroWearBand + 1) * 20);
  const tierRange = itemLevelRangeForEffectiveTier(dropTier);
  const rangeMin = Math.min(maxWearableIlvl, tierRange.min);
  const rangeMax = Math.min(maxWearableIlvl, tierRange.max);
  const rangeSpan = Math.max(1, rangeMax - rangeMin);
  const calcDropIlvl = (bonusFrac = 0) => {
    const depthFrac = Math.min(1, (run.depth - 1) / Math.max(1, run.maxDepth - 1) + bonusFrac);
    return Math.min(rangeMax, Math.max(rangeMin, Math.round(rangeMin + rangeSpan * depthFrac)));
  };

  // 计算主角当前尚未集齐本卷倾向套装的核心槽位（软防歪 ×2 权重），支持本卷专属套装覆盖（如镜花幻界→锁心）
  const dropProfile = getSourceDropProfile(realm.baseDungeonId);
  const realmPreferredSetId = realm.preferredSetId ?? dropProfile?.preferredSetId;
  const heroEquippedSlots = nextState.characterEquip?.hero ?? {};
  const missingSetSlots = realmPreferredSetId
    ? CORE_EQUIP_SLOTS.filter((slot) => {
        const eid = heroEquippedSlots[slot];
        if (!eid) return true;
        const worn = nextState.inventory.find((x) => x.id === eid);
        return worn?.setId !== realmPreferredSetId;
      })
    : undefined;

  const sigPityNow = normalizeExpeditionMeta(nextState.expeditionMeta).signaturePityByRealm?.[run.realmId] ?? 0;
  const dropChance = isBoss
    ? 1
    : isElite
      ? 0.62 + (run.charmActive ? 0.25 : 0)
      : 0.28 + (run.charmActive ? 0.15 : 0);

  const tierLootCfg = resolveExpeditionGearLootSpec({
    realmId: run.realmId,
    shaTier,
    isBoss: Boolean(isBoss),
    isElite: Boolean(isElite),
    isMaiden: Boolean(run.maidenFree),
    sigPity: sigPityNow,
  });

  const freeExploreCanDropOneMore =
    !isEmpoweredBattle && freeExploreHasRewardNow && !nextBag.equipment.some((e) => !isNamedGear(e));
  if ((isEmpoweredBattle || freeExploreCanDropOneMore) && rng.next() < dropChance) {
    const advPool =
      isEmpoweredBattle && tierLootCfg.allowAdvancedPool && (isBoss || isElite)
        ? EXPEDITION_ADVANCED_GEAR_POOLS[run.realmId]
        : undefined;
    const advChance = advPool
      ? Math.min(0.45, advPool.chance + (isBoss ? 0.06 : 0) + shaTier * 0.02 + run.demonInfusions.length * 0.03)
      : 0;
    let eq: Equipment;
    if (advPool && !run.maidenFree && rng.next() < advChance) {
      const advId = rng.pick(advPool.ids);
      const advDef = getAdvancedGear(advId)!;
      const baseAdv = generateEquipment(rng, advDef.slot, {
        itemLevel: calcDropIlvl(isBoss ? 0.35 : 0.18),
        rarityWeights: tierLootCfg.rarityWeights,
        setIdChance: Math.max(0.55, tierLootCfg.setIdChance),
      });
      eq = {
        ...baseAdv,
        name: advDef.name,
        rarity: baseAdv.rarity === 'common' || baseAdv.rarity === 'uncommon' ? 'rare' : baseAdv.rarity,
        effectAffixId: advDef.effectId,
        socketCount: 0,
      };
    } else {
      eq = generateSourceDrop(
        realm.baseDungeonId,
        rng,
        {
          itemLevel: calcDropIlvl(isBoss ? 0.25 : isElite ? 0.1 : 0),
          rarityWeights: tierLootCfg.rarityWeights,
          setIdChance: tierLootCfg.setIdChance,
        },
        true,
        undefined,
        {
          signatureChanceOverride: isEmpoweredBattle ? tierLootCfg.sigChance : 0,
          coreSlotsOnly: true,
          missingSetSlots,
          preferredSetIdOverride: run.realmId === 'realm_void_abyss' ? '__balanced__' : realm.preferredSetId,
        },
      );
    }
    nextBag.equipment.push(eq);
    droppedEquipThisBattle.push(eq);
  }
  if (isEmpoweredBattle && isBoss && bossPreview && bossPreview.relicBonusChance > 0 && rng.next() < bossPreview.relicBonusChance) {
    const bonusEq = generateSourceDrop(
      realm.baseDungeonId,
      rng,
      {
        itemLevel: calcDropIlvl(0.35),
        rarityWeights: tierLootCfg.rarityWeights,
        setIdChance: tierLootCfg.setIdChance,
      },
      true,
      undefined,
      {
        signatureChanceOverride: Math.min(0.65, tierLootCfg.sigChance * 0.8),
        coreSlotsOnly: true,
        missingSetSlots,
        preferredSetIdOverride: run.realmId === 'realm_void_abyss' ? '__balanced__' : realm.preferredSetId,
      },
    );
    nextBag.equipment.push(bonusEq);
    droppedEquipThisBattle.push(bonusEq);
  }

  // 终层魔主掉落「天材地宝」（接入统一三阶奇珍梯度：前期/首卷0煞永不产奇珍，随卷次/煞级解锁初阶地宝→中阶灵宝→传说天宝）
  if (isBoss && isEmpoweredBattle) {
    const dropSpec = resolveExpeditionTreasureDropSpec(player, run.realmId, shaTier, {
      demonInfusions: run.demonInfusions.length,
      charmActive: Boolean(run.charmActive),
      karmaBonus: karmaTier.treasureChanceBonus,
      karmaHigh: karmaTier.id === 'tribulation',
    });
    if (dropSpec.eligible && dropSpec.maxTier >= 1 && rng.next() < dropSpec.chance) {
      const rolled = rollHeavenlyTreasure(rng, {
        minTier: 1,
        maxTier: dropSpec.maxTier as 1 | 2 | 3,
        preferLegendary: dropSpec.preferLegendary,
      });
      nextBag.treasures = [...(nextBag.treasures ?? []), rolled.id];
      droppedTreasureNamesThisBattle.push(rolled.name);
    }
  }

  const enrichedSummary = {
    ...summary,
    lootDelta: {
      gold: deltaGold,
      fragments: deltaFragments,
      enhanceStones: deltaEnhanceStones,
      herbs: deltaHerbs,
      equipmentNames: droppedEquipThisBattle.map((e) => equipmentDisplayName(e)),
      ...(droppedTreasureNamesThisBattle.length ? { treasureNames: droppedTreasureNamesThisBattle } : {}),
    },
  };

  let nextBlessings = [...run.blessings];
  let nextStacks = ownedStacksFromRun(run);
  if (opts.bonusBlessingId) {
    const granted = grantRunBlessing({ blessings: nextBlessings, blessingStacks: nextStacks }, opts.bonusBlessingId);
    nextBlessings = granted.blessings;
    nextStacks = granted.blessingStacks;
  }

  const updatedRun: ExpeditionRun = {
    ...run,
    battlesWon: (run.battlesWon ?? 0) + 1,
    hpRatios: nextHpRatios,
    nextBattleBonusQi: 0,
    riskMultiplier: Number((run.riskMultiplier + (opts.anomalyActive ? 0.35 : 0)).toFixed(2)),
    blessings: nextBlessings,
    blessingStacks: nextStacks,
    bag: nextBag,
    lastBattleSummary: enrichedSummary,
  };

  if (isBoss) {
    const droppedNamedOnBoss = droppedEquipThisBattle.some((e) => isNamedGear(e));
    const payout = finalizeExpeditionPayout(nextState, updatedRun, 'cleared', { droppedNamedOnBoss });
    return { ok: true, state: payout.state, message: payout.message, battle: finished };
  }

  // 击破精英或异象后弹出四阶「天道秘宝池」动态三选一（支持洗签、升重与同系羁绊！）
  if (isElite) {
    const odds = computeRunOdds(nextState, updatedRun, Boolean(opts.anomalyActive));
    const pickRng = createRng(battleSeed ^ 0x9e3779b9);
    const choices = rollTieredBlessings(pickRng, odds, 3, nextStacks, {
      focusTag: updatedRun.focusTag,
      maxTier: resolveRunBlessingMaxTier(updatedRun, Boolean(opts.anomalyActive)),
      maidenSafe: Boolean(updatedRun.maidenFree),
      excludeIds: computeLockedBlessingIds(nextState),
    });
    if (choices.length > 0) {
      const waitingRun: ExpeditionRun = {
        ...updatedRun,
        phase: 'blessing_pick',
        pendingBlessingChoices: choices,
        pendingPoolOdds: odds,
        pendingDraftIsOpening: undefined,
        draftPaidRerolls: 0,
        history: [
          ...updatedRun.history,
          `第${run.depth}层破敌【${node.title}】（${finished.turn}回合 · 因果占比 ${telemetry.ruleDamageSharePct}%），获六阶天道秘宝三选一！`,
        ],
      };
      const nodeState = runExpeditionEventHooks({
        stage: 'node',
        state: { ...nextState, expeditionRun: waitingRun },
        realmId: run.realmId,
      });
      return {
        ok: true,
        state: nodeState,
        message: `破敌【${node.title}】！请从 3 项天道秘宝中任选 1 项加持此行。`,
        battle: finished,
      };
    }
  }

  const advanced = advanceLayer(
    nextState,
    updatedRun,
    `第${run.depth}层破敌【${node.title}】（${finished.turn}回合${resonances.length ? ` · 触发${resonances.join('/')}` : ''}）`,
  );
  const nodeState = runExpeditionEventHooks({
    stage: 'node',
    state: { ...nextState, expeditionRun: advanced },
    realmId: run.realmId,
  });
  return {
    ok: true,
    state: nodeState,
    message: `第 ${run.depth} 层胜利！进入第 ${advanced.depth} 层。`,
    battle: finished,
  };
}

/** 在当前层选择一条岔路节点 */
export function chooseExpeditionNode(player: PlayerState, nodeId: string): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run || run.phase !== 'choosing') return { ok: false, state: player, message: '当前无法选择路线。' };
  const node = run.currentChoices.find((n) => n.id === nodeId);
  if (!node) return { ok: false, state: player, message: '无效的秘境节点。' };

  // 一旦满额出征真正踏入首个节点，解除 entrySeed 锁定并推进 player.seed；0 体自由探索严禁清除满额种子锁！
  let committedPlayer = player;
  const curMeta = normalizeExpeditionMeta(player.expeditionMeta);
  if ((run.mode ?? 'empowered') === 'empowered' && (curMeta.lockedEntrySeed != null || curMeta.lockedOpeningChoices != null)) {
    const { lockedEntrySeed: _dropSeed, lockedOpeningChoices: _dropChoices, ...restMeta } = curMeta;
    committedPlayer = { ...player, seed: player.seed + 1, expeditionMeta: restMeta };
  }

  if (node.kind === 'skirmish' || node.kind === 'elite' || node.kind === 'boss') {
    return executeExpeditionBattle(committedPlayer, run, node);
  }
  if (node.kind === 'stele' || node.kind === 'anomaly' || node.kind === 'campfire') {
    return {
      ok: true,
      state: { ...committedPlayer, expeditionRun: { ...run, phase: 'event', activeNode: node } },
      message: `抵达【${node.title}】，请做出抉择。`,
    };
  }
  if (node.kind === 'merchant') {
    return {
      ok: true,
      state: { ...committedPlayer, expeditionRun: { ...run, phase: 'merchant', activeNode: node } },
      message: '偶遇秘境行脚商，可用灵石换取秘境补给或法则。',
    };
  }
  if (node.kind === 'retreat') {
    return {
      ok: true,
      state: { ...player, expeditionRun: { ...run, phase: 'retreat_choice', activeNode: node } },
      message: '抵达古传送阵：选择见好就收带宝撤离，或加码深入深层！',
    };
  }
  return { ok: false, state: player, message: '未知节点类型。' };
}

/** 处理古碑 / 营火 / 异象事件抉择 */
export function resolveExpeditionEvent(player: PlayerState, optionId: string): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run || run.phase !== 'event' || !run.activeNode) {
    return { ok: false, state: player, message: '当前没有待处理事件。' };
  }
  const opt = run.activeNode.eventOptions?.find((o) => o.id === optionId);
  if (!opt) return { ok: false, state: player, message: '无效的事件选项。' };

  if (opt.effect === 'trigger_anomaly') {
    return executeExpeditionBattle(player, run, run.activeNode, {
      anomalyActive: true,
      bonusBlessingId: opt.blessingId,
    });
  }

  let nextState = player;
  let nextRun = { ...run };

  if (opt.effect === 'blood_for_blessing' && opt.blessingId) {
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    for (const id of Object.keys(hpRatios)) {
      hpRatios[id] = Math.max(0.2, Number(((hpRatios[id] ?? 1) - 0.15).toFixed(3)));
    }
    const granted = grantRunBlessing(run, opt.blessingId);
    nextRun = {
      ...run,
      hpRatios,
      blessings: granted.blessings,
      blessingStacks: granted.blessingStacks,
    };
    const rankStr = granted.newRank > 1 ? `（升至${['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][granted.newRank]}重）` : '';
    const synStr = granted.activatedSynergyName ? ` · 激活【${granted.activatedSynergyName}】` : '';
    const advanced = advanceLayer(
      nextState,
      nextRun,
      `古碑血祭：习得【${EXPEDITION_BLESSING_MAP.get(opt.blessingId)?.name ?? opt.blessingId}】${rankStr}${synStr}。`,
    );
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: `已领悟秘宝${rankStr}${synStr}，继续深入！` };
  }

  const isFreeExplore = run.mode === 'free_explore';

  if (opt.effect === 'meditate_mindset') {
    const canGainSeals = !isFreeExplore && getGameProgression(nextState).features.expeditionTalents;
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    const healAmt = canGainSeals ? 0.1 : isFreeExplore ? 0.25 : 0.2;
    for (const id of Object.keys(hpRatios)) hpRatios[id] = Math.min(1, (hpRatios[id] ?? 1) + healAmt);
    if (canGainSeals) {
      const codex = normalizeDaoCodex(nextState.daoCodex);
      nextState = { ...nextState, daoCodex: { ...codex, mindset: codex.mindset + 3 } };
    }
    const note = canGainSeals
      ? '静坐参碑：悟道印 +3，全队小幅调息。'
      : isFreeExplore
        ? '静坐参碑（自由试阵）：全队调息回血 25%，下战开局 +20 真气。'
        : '静坐参碑：全队调息回血 20%，下战开局 +20 灵气。';
    const advanced = advanceLayer(
      nextState,
      { ...run, hpRatios, nextBattleBonusQi: run.nextBattleBonusQi + (canGainSeals ? 0 : 20) },
      note,
    );
    return {
      ok: true,
      state: { ...nextState, expeditionRun: advanced },
      message: canGainSeals
        ? '悟道印 +3，继续探索！'
        : isFreeExplore
          ? '试阵调息回血 25% 且下战 +20 气！'
          : '调息聚气：全队回血 20%，下战开局 +20 灵气！',
    };
  }

  if (opt.effect === 'scavenge_supplies') {
    if (!isFreeExplore) {
      const granted = transactItems(nextState, { gain: [{ itemId: RATIONS_ITEM_ID, count: 1 }] });
      if (granted.ok) nextState = granted.state;
    }
    const bag = { ...run.bag, gold: run.bag.gold + 15 };
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    if (isFreeExplore) {
      for (const id of Object.keys(hpRatios)) hpRatios[id] = Math.min(1, (hpRatios[id] ?? 1) + 0.2);
    }
    const note = isFreeExplore
      ? '搜寻古碑暗格（自由试阵）：全队当场补给回血 20%，暂存灵石 +15。'
      : '搜寻古碑暗格：调息丹 ×1，暂存灵石 +15。';
    const advanced = advanceLayer(nextState, { ...run, hpRatios, bag }, note);
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: isFreeExplore ? '试阵就地补给回血 20%，继续探索！' : '获得调息丹 ×1 与暂存灵石 +15！' };
  }

  if (opt.effect === 'bypass_anomaly') {
    const allowFrags = getGameProgression(nextState).features.gearForge;
    const bag = allowFrags
      ? { ...run.bag, fragments: run.bag.fragments + 2 }
      : { ...run.bag, gold: run.bag.gold + 20 };
    const advanced = advanceLayer(
      nextState,
      { ...run, bag },
      allowFrags ? '稳健绕开异象阵眼，拾得器胚碎片 +2。' : '稳健绕开异象阵眼，顺手拾得灵石 +20。',
    );
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: '已绕开异象，进入下一层。' };
  }

  if (opt.effect === 'camp_heal') {
    const healRatio = getExpeditionTalentLevel(nextState, 'talent_campfire_forge') > 0 ? 0.6 : 0.45;
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    for (const id of Object.keys(hpRatios)) hpRatios[id] = Math.min(1, (hpRatios[id] ?? 1) + healRatio);
    const pct = Math.round(healRatio * 100);
    const advanced = advanceLayer(nextState, { ...run, hpRatios }, `灵泉营火调息：全队回复 ${pct}% 生命。`);
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: `全队已调息回血 ${pct}%。` };
  }

  if (opt.effect === 'camp_qi') {
    const advanced = advanceLayer(nextState, { ...run, nextBattleBonusQi: run.nextBattleBonusQi + 30 }, '临阵磨枪：下场战斗全员开局 +30 气。');
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: '下场开局全员 +30 灵气！' };
  }

  if (opt.effect === 'camp_mindset') {
    const canGainSeals = !isFreeExplore && getGameProgression(nextState).features.expeditionTalents;
    if (canGainSeals) {
      const codex = normalizeDaoCodex(nextState.daoCodex);
      nextState = { ...nextState, daoCodex: { ...codex, mindset: codex.mindset + 3 } };
    }
    const granted = opt.blessingId ? grantRunBlessing(run, opt.blessingId) : null;
    const advanced = advanceLayer(
      nextState,
      granted ? { ...run, blessings: granted.blessings, blessingStacks: granted.blessingStacks } : run,
      canGainSeals
        ? `篝火推演：悟道印 +3，获得【${EXPEDITION_BLESSING_MAP.get(opt.blessingId ?? '')?.name ?? '秘宝'}】。`
        : `篝火推演：获得【${EXPEDITION_BLESSING_MAP.get(opt.blessingId ?? '')?.name ?? '秘宝'}】。`,
    );
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: '篝火推演完成，继续前行！' };
  }

  if (opt.effect === 'tomb_loot') {
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    for (const id of Object.keys(hpRatios)) {
      hpRatios[id] = Math.max(0.2, Number(((hpRatios[id] ?? 1) - 0.1).toFixed(3)));
    }
    const today = expeditionDayKey();
    const metaCap = normalizeExpeditionMeta(nextState.expeditionMeta);
    const usedFree = metaCap.freeExploreRewardDay === today ? (metaCap.freeExploreRewardCount ?? 0) : 0;
    const isOverCapFree = isFreeExplore && usedFree >= FREE_EXPLORE_DAILY_REWARD_LIMIT;
    if (isOverCapFree) {
      const advanced = advanceLayer(
        nextState,
        { ...run, hpRatios, nextBattleBonusQi: run.nextBattleBonusQi + 35 },
        '古修遗冢研读残阵：下战全员开局 +35 灵气。',
      );
      return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: '研读古棺残阵：下战全员开局 +35 灵气！' };
    }
    const allowFrags = getGameProgression(nextState).features.gearForge;
    const bag = allowFrags
      ? { ...run.bag, gold: run.bag.gold + 35, fragments: run.bag.fragments + 4 }
      : { ...run.bag, gold: run.bag.gold + 55 };
    const advanced = advanceLayer(
      nextState,
      { ...run, hpRatios, bag },
      allowFrags ? '古修遗冢启棺取宝：暂存灵石 +35、器胚碎片 +4。' : '古修遗冢启棺取宝：暂存灵石 +55。',
    );
    return {
      ok: true,
      state: { ...nextState, expeditionRun: advanced },
      message: allowFrags ? '启棺夺宝成功：暂存灵石 +35、器胚碎片 +4！' : '启棺夺宝成功：暂存灵石 +55！',
    };
  }

  if (opt.effect === 'overclock_altar' && opt.blessingId) {
    const tx = transactItems(nextState, { cost: [{ itemId: 'gold', count: 30 }] });
    if (!tx.ok) return { ok: false, state: player, message: '灵石不足 30，无法激发超频祭坛。' };
    nextState = tx.state;
    const granted = grantRunBlessing(run, opt.blessingId);
    const name = EXPEDITION_BLESSING_MAP.get(opt.blessingId)?.name ?? opt.blessingId;
    const advanced = advanceLayer(
      nextState,
      { ...run, blessings: granted.blessings, blessingStacks: granted.blessingStacks },
      `超频祭坛献金：习得高阶秘宝【${name}】！`,
    );
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: `已献灵石 30，习得高阶秘宝【${name}】！` };
  }

  if (opt.effect === 'gamble_blessing' && opt.blessingId) {
    const gambleRng = createRng((run.seed ^ Math.imul(run.depth, 9973) ^ 0x5f3759df) >>> 0);
    const jackpot = gambleRng.next() < 0.68;
    const hpCost = jackpot ? 0.18 : 0.28;
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    for (const id of Object.keys(hpRatios)) {
      hpRatios[id] = Math.max(0.15, Number(((hpRatios[id] ?? 1) - hpCost).toFixed(3)));
    }
    const fallbackBless =
      EXPEDITION_BLESSINGS.find((b) => b.poolTier === 'spirit' && !run.blessings.includes(b.id))?.id ?? opt.blessingId;
    const wonBlessId = jackpot ? opt.blessingId : fallbackBless;
    const granted = grantRunBlessing(run, wonBlessId);
    const multDelta = jackpot ? 0.35 : 0.12;
    const riskMultiplier = Number((run.riskMultiplier + multDelta).toFixed(2));
    const name = EXPEDITION_BLESSING_MAP.get(wonBlessId)?.name ?? wonBlessId;
    const note = jackpot
      ? `✦ 残血豪赌大胜！倍率跃升至 ×${riskMultiplier.toFixed(2)}，夺得高阶秘宝【${name}】！`
      : `⚠ 豪赌遭器灵反噬！全队失血 28%，勉强保住【${name}】与倍率 ×${riskMultiplier.toFixed(2)}。`;
    const advanced = advanceLayer(
      nextState,
      {
        ...run,
        hpRatios,
        blessings: granted.blessings,
        blessingStacks: granted.blessingStacks,
        riskMultiplier,
        lastSteleVariant: 3,
      },
      note,
    );
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: note };
  }

  if (opt.effect === 'bounty_blessing' && opt.blessingId) {
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    for (const id of Object.keys(hpRatios)) {
      hpRatios[id] = Math.max(0.2, Number(((hpRatios[id] ?? 1) - 0.1).toFixed(3)));
    }
    const granted = grantRunBlessing(run, opt.blessingId);
    const riskMultiplier = Number((run.riskMultiplier + 0.25).toFixed(2));
    const name = EXPEDITION_BLESSING_MAP.get(opt.blessingId)?.name ?? opt.blessingId;
    const advanced = advanceLayer(
      nextState,
      { ...run, hpRatios, blessings: granted.blessings, blessingStacks: granted.blessingStacks, riskMultiplier },
      `血誓揭榜：全队微耗 10% 血，倍率升至 ×${riskMultiplier.toFixed(2)}，习得【${name}】！`,
    );
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: `血誓揭榜成功！倍率 ×${riskMultiplier.toFixed(2)}，习得【${name}】！` };
  }

  if (opt.effect === 'spring_bottle') {
    if (!isFreeExplore) {
      const allowTea = !run.maidenFree && getGameProgression(nextState).features.expeditionTalents;
      const granted = transactItems(nextState, {
        gain: allowTea
          ? [
              { itemId: RATIONS_ITEM_ID, count: 1 },
              { itemId: TEA_ITEM_ID, count: 1 },
            ]
          : [{ itemId: RATIONS_ITEM_ID, count: 2 }],
      });
      if (granted.ok) nextState = granted.state;
      const advanced = advanceLayer(
        nextState,
        run,
        allowTea
          ? '双生灵泉装瓶：获得调息丹 ×1、悟道茶 ×1。'
          : '双生灵泉装瓶：获得调息丹 ×2。',
      );
      return {
        ok: true,
        state: { ...nextState, expeditionRun: advanced },
        message: allowTea ? '获得调息丹 ×1 与悟道茶 ×1！' : '获得调息丹 ×2！',
      };
    }
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    for (const id of Object.keys(hpRatios)) hpRatios[id] = Math.min(1, (hpRatios[id] ?? 1) + 0.35);
    const advanced = advanceLayer(
      nextState,
      { ...run, hpRatios, nextBattleBonusQi: run.nextBattleBonusQi + 30 },
      '双生灵泉共饮（自由试阵）：全队回血 35%，下战开局 +30 真气。',
    );
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: '自由试阵当场饮泉：回血 35% + 下战开局 +30 真气！' };
  }

  if (opt.effect === 'chain_foreshadow' && opt.chainKey) {
    const chainKey = opt.chainKey;
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    let riskMultiplier = run.riskMultiplier;
    let nextBag = run.bag;
    if (chainKey === 'chain_sword') {
      for (const id of Object.keys(hpRatios)) {
        hpRatios[id] = Math.max(0.2, Number(((hpRatios[id] ?? 1) - 0.08).toFixed(3)));
      }
    } else if (chainKey === 'chain_mirror' || chainKey === 'chain_seal') {
      for (const id of Object.keys(hpRatios)) {
        hpRatios[id] = Math.max(0.2, Number(((hpRatios[id] ?? 1) - 0.05).toFixed(3)));
      }
    } else if (chainKey === 'chain_pill') {
      if (isFreeExplore || run.maidenFree) {
        for (const id of Object.keys(hpRatios)) {
          hpRatios[id] = Math.max(0.2, Number(((hpRatios[id] ?? 1) - 0.05).toFixed(3)));
        }
      } else if ((run.bag.gold ?? 0) >= 15) {
        nextBag = { ...run.bag, gold: run.bag.gold - 15 };
      } else if ((nextState.gold ?? 0) + (run.bag.gold ?? 0) >= 15) {
        const fromBag = Math.min(15, run.bag.gold ?? 0);
        const fromPerm = 15 - fromBag;
        const tx = transactItems(nextState, { cost: [{ itemId: 'gold', count: fromPerm }] });
        if (!tx.ok) {
          for (const id of Object.keys(hpRatios)) {
            hpRatios[id] = Math.max(0.2, Number(((hpRatios[id] ?? 1) - 0.05).toFixed(3)));
          }
        } else {
          nextState = tx.state;
          if (fromBag > 0) nextBag = { ...run.bag, gold: run.bag.gold - fromBag };
        }
      } else {
        // 灵石暂不足 15 时改为以血拓印（绝不卡死在 0 灵石事件页！）
        for (const id of Object.keys(hpRatios)) {
          hpRatios[id] = Math.max(0.2, Number(((hpRatios[id] ?? 1) - 0.05).toFixed(3)));
        }
      }
    } else if (chainKey === 'chain_altar') {
      riskMultiplier = Number((run.riskMultiplier + 0.15).toFixed(2));
    }
    const chainFlags = run.chainFlags?.includes(chainKey)
      ? [...(run.chainFlags ?? [])]
      : [...(run.chainFlags ?? []), chainKey];
    const advanced = advanceLayer(
      nextState,
      { ...run, bag: nextBag, hpRatios, riskMultiplier, chainFlags },
      `奇遇伏笔已埋下（${opt.label}），深层必有天道回响！`,
    );
    return { ok: true, state: { ...nextState, expeditionRun: advanced }, message: '已埋下跨层奇遇暗线，深入第 4 层后必见回响！' };
  }

  if (opt.effect === 'chain_payoff' && opt.chainKey && opt.blessingId) {
    const chainKey = opt.chainKey;
    const granted = grantRunBlessing(run, opt.blessingId);
    const def = EXPEDITION_BLESSING_MAP.get(opt.blessingId);
    let bag = { ...run.bag };
    const hpRatios: Record<string, number> = { ...run.hpRatios };
    let nextBattleBonusQi = run.nextBattleBonusQi;
    const today = expeditionDayKey();
    const metaCap = normalizeExpeditionMeta(nextState.expeditionMeta);
    const usedFree = metaCap.freeExploreRewardDay === today ? (metaCap.freeExploreRewardCount ?? 0) : 0;
    const isOverCapFree = isFreeExplore && usedFree >= FREE_EXPLORE_DAILY_REWARD_LIMIT;
    const allowFrags = getGameProgression(nextState).features.gearForge;
    if (chainKey === 'chain_pill') {
      if (isFreeExplore) {
        for (const id of Object.keys(hpRatios)) {
          hpRatios[id] = Math.min(1, Number(((hpRatios[id] ?? 1) + 0.45).toFixed(3)));
        }
      } else {
        const tx = transactItems(nextState, { gain: [{ itemId: RATIONS_ITEM_ID, count: 2 }] });
        if (tx.ok) nextState = tx.state;
      }
    } else if (chainKey === 'chain_mirror') {
      if (isOverCapFree) nextBattleBonusQi += 30;
      else bag = { ...bag, gold: bag.gold + 40 };
    } else if (chainKey === 'chain_seal') {
      if (isOverCapFree) nextBattleBonusQi += 30;
      else if (allowFrags) bag = { ...bag, fragments: bag.fragments + 8 };
      else bag = { ...bag, gold: bag.gold + 55 };
    } else if (chainKey === 'chain_sword' || chainKey === 'chain_altar') {
      if (!isOverCapFree) {
        bag = allowFrags
          ? { ...bag, gold: bag.gold + 25, fragments: bag.fragments + 4 }
          : { ...bag, gold: bag.gold + 45 };
      }
    }
    const chainTreasureMap: Record<ExpeditionChainKey, TreasureId> = {
      chain_sword: 'treasure_chaos_embryo',
      chain_pill: 'treasure_crimson_heart',
      chain_mirror: 'treasure_lunar_mirror',
      chain_seal: 'treasure_taiyi_gold',
      chain_altar: 'treasure_primordial_marrow',
    };
    const chainEmpowered = run.mode === 'empowered' || EXPEDITION_ECONOMY_CONFIG.freeStaminaMode;
    const chainDropSpec = resolveExpeditionTreasureDropSpec(player, run.realmId, run.shaTier ?? 0, {
      demonInfusions: run.demonInfusions.length,
      charmActive: Boolean(run.charmActive),
    });
    const grantsChainTreasure = chainEmpowered && chainDropSpec.eligible && chainDropSpec.maxTier >= 1;
    const bonusTreasureId = grantsChainTreasure
      ? clampTreasureToMaxTier(chainTreasureMap[chainKey], chainDropSpec.maxTier as 1 | 2 | 3)
      : undefined;
    const bonusTreasureName = bonusTreasureId ? (HEAVENLY_TREASURE_MAP.get(bonusTreasureId)?.name ?? '奇珍') : '';
    if (grantsChainTreasure && bonusTreasureId) {
      bag = { ...bag, treasures: [...(bag.treasures ?? []), bonusTreasureId] };
    } else if (chainEmpowered && !isOverCapFree) {
      // 未到奇珍产区（炼气初期 / 首卷 0 煞）：暗线收束改为前期实用硬通货（灵石 + 淬灵石）
      bag = { ...bag, gold: bag.gold + 45, enhanceStones: bag.enhanceStones + 2 };
    }
    const completedChains = run.completedChains?.includes(chainKey)
      ? [...(run.completedChains ?? [])]
      : [...(run.completedChains ?? []), chainKey];
    const chainFlags = (run.chainFlags ?? []).filter((k) => k !== chainKey);
    const tierLabel = def ? BLESSING_TIER_META[def.poolTier].label : '高阶';
    const treasureSuffix = grantsChainTreasure
      ? `＋天材地宝【${bonusTreasureName}】`
      : chainEmpowered && !isOverCapFree
        ? '＋灵石 45 · 淬灵石 ×2'
        : chainKey === 'chain_pill'
          ? '＋炉火回春 45%'
          : '（自由演武验阵回馈）';
    const advanced = advanceLayer(
      nextState,
      {
        ...run,
        hpRatios,
        nextBattleBonusQi,
        bag,
        blessings: granted.blessings,
        blessingStacks: granted.blessingStacks,
        chainFlags,
        completedChains,
      },
      `✦ 连锁奇遇大成！获【${tierLabel}·${def?.name ?? opt.blessingId}】${treasureSuffix}！`,
    );
    return {
      ok: true,
      state: { ...nextState, expeditionRun: advanced },
      message: `✦ 跨层奇遇收束成功！喜获${tierLabel}秘宝【${def?.name ?? opt.blessingId}】${treasureSuffix}！`,
    };
  }

  return { ok: false, state: player, message: '未处理的事件选项。' };
}

/** 秘境行脚商：支持优先消耗本趟暂存灵石、不足再用库藏灵石补足，彻底杜绝首趟手握暂存灵石却买不起的死路陷阱！ */
export function buyExpeditionMerchantOffer(player: PlayerState, offerId: string): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run || run.phase !== 'merchant' || !run.activeNode?.merchantOffers) {
    return { ok: false, state: player, message: '当前不在行脚商节点。' };
  }
  const offer = run.activeNode.merchantOffers.find((o) => o.id === offerId && !o.sold);
  if (!offer) return { ok: false, state: player, message: '该货物已售罄或不存在。' };
  // 0 体力自由试阵严禁用局内暂存灵石套购永久局外消耗品（彻底堵死刷悟道茶→无限换寻访帖漏洞！）
  if (run.mode === 'free_explore' && offer.kind === 'item') {
    return { ok: false, state: player, message: '0 体力自由试阵仅可购入本趟秘宝验阵，不可套购永久行囊耗材。' };
  }

  const bagGold = Math.max(0, run.bag.gold ?? 0);
  const permGold = Math.max(0, player.gold ?? 0);
  if (bagGold + permGold < offer.costGold) {
    return { ok: false, state: player, message: `灵石不足（需 ${offer.costGold}，当前暂存+库藏共 ${bagGold + permGold}）。` };
  }
  const spendBag = Math.min(bagGold, offer.costGold);
  const spendPerm = offer.costGold - spendBag;

  const gain =
    offer.kind === 'item'
      ? [{ itemId: offer.refId, count: offer.refId === RATIONS_ITEM_ID ? 2 : 1 }]
      : [];
  const tx = transactItems(player, {
    cost: spendPerm > 0 ? [{ itemId: 'gold', count: spendPerm }] : [],
    gain,
  });
  if (!tx.ok) return { ok: false, state: player, message: `灵石不足（需 ${offer.costGold}）。` };

  const updatedOffers = run.activeNode.merchantOffers.map((o) => (o.id === offerId ? { ...o, sold: true } : o));
  const granted = offer.kind === 'blessing' ? grantRunBlessing(run, offer.refId) : null;
  const rankNote = granted && granted.newRank > 1 ? `（升至${['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][granted.newRank]}重）` : '';
  const payNote = spendBag > 0 && spendPerm > 0
    ? `暂存 -${spendBag} + 库藏 -${spendPerm}`
    : spendBag > 0
      ? `暂存 -${spendBag}`
      : `-${spendPerm}`;
  const nextRun: ExpeditionRun = {
    ...run,
    bag: { ...run.bag, gold: bagGold - spendBag },
    blessings: granted ? granted.blessings : run.blessings,
    blessingStacks: granted ? granted.blessingStacks : run.blessingStacks,
    charmActive: offer.refId === CHARM_ITEM_ID ? true : run.charmActive,
    activeNode: { ...run.activeNode, merchantOffers: updatedOffers },
    history: [...run.history, `行脚商购入：${offer.label}${rankNote}（${payNote} 灵石）`].slice(-16),
  };
  return { ok: true, state: { ...tx.state, expeditionRun: nextRun }, message: `已购入 ${offer.label}${rankNote}（${payNote} 灵石）！` };
}

export function leaveExpeditionMerchant(player: PlayerState): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run || run.phase !== 'merchant') return { ok: false, state: player, message: '当前不在行脚商节点。' };
  const advanced = advanceLayer(player, run, '辞别秘境行脚商，继续深入。');
  return { ok: true, state: { ...player, expeditionRun: advanced }, message: `进入第 ${advanced.depth} 层。` };
}

/** 撤离阵抉择：retreat 见好就收 100% 带走；push_deeper 放弃撤离并把战利品倍率 +40% */
export function decideExpeditionRetreat(
  player: PlayerState,
  decision: 'retreat' | 'push_deeper',
): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run || (run.phase !== 'retreat_choice' && decision === 'push_deeper')) {
    return { ok: false, state: player, message: '当前不在传送阵节点。' };
  }
  if (run.phase === 'finished') return { ok: false, state: player, message: '本次秘境行已结束。' };
  if (decision === 'retreat') {
    const payout = finalizeExpeditionPayout(player, run, 'retreated');
    return { ok: true, state: payout.state, message: payout.message };
  }
  const boosted: ExpeditionRun = {
    ...run,
    riskMultiplier: Number((run.riskMultiplier * 1.4).toFixed(2)),
    pushedDeeperCount: (run.pushedDeeperCount ?? 0) + 1,
  };
  const advanced = advanceLayer(player, boosted, `放弃撤离继续深入！当前战利品倍率跃升至 ×${boosted.riskMultiplier.toFixed(2)}！`);
  return { ok: true, state: { ...player, expeditionRun: advanced }, message: `已加码深入！当前奖励倍率 ×${boosted.riskMultiplier.toFixed(2)}。` };
}

/** 精英/异象/开局赐福的三选一天道秘宝（支持同名升重 Ⅰ→Ⅱ→Ⅲ 与同系羁绊激活） */
export function pickExpeditionBlessing(
  player: PlayerState,
  blessingId: string,
): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run || run.phase !== 'blessing_pick') {
    return { ok: false, state: player, message: '当前没有待选的天道秘宝。' };
  }
  const choices = run.pendingBlessingChoices ?? [];
  if (!choices.includes(blessingId)) {
    return { ok: false, state: player, message: '所选秘宝不在本次三选一候选中。' };
  }
  const def = EXPEDITION_BLESSING_MAP.get(blessingId);
  const granted = grantRunBlessing(run, blessingId);
  const rankStr = granted.newRank > 1 ? `（升至${['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][granted.newRank]}重）` : '';
  const synStr = granted.activatedSynergyName ? ` · 激活【${granted.activatedSynergyName}】` : '';
  const withPick: ExpeditionRun = {
    ...run,
    blessings: granted.blessings,
    blessingStacks: granted.blessingStacks,
    pendingBlessingChoices: undefined,
    pendingPoolOdds: undefined,
    pendingDraftIsOpening: undefined,
    draftPaidRerolls: 0,
  };

  // 若为灵枢「开局赐福」触发的第 1 层起手选牌，选完留在第 1 层继续选岔路；仅满额出征解除开局种子锁并推进种子，严禁 0 体自由探索洗满额种子！
  if (run.pendingDraftIsOpening) {
    const curMeta = normalizeExpeditionMeta(player.expeditionMeta);
    const isEmpoweredRun = (run.mode ?? 'empowered') === 'empowered';
    const nextMeta = isEmpoweredRun
      ? (() => {
          const { lockedEntrySeed: _dropSeed, lockedOpeningChoices: _dropChoices, ...rest } = curMeta;
          return rest;
        })()
      : curMeta;
    const readyRun: ExpeditionRun = {
      ...withPick,
      phase: 'choosing',
      history: [...run.history, `开局赐福：领悟【${def?.name ?? blessingId}】${rankStr}${synStr}！`].slice(-16),
    };
    return {
      ok: true,
      state: {
        ...player,
        seed: isEmpoweredRun && curMeta.lockedEntrySeed != null ? player.seed + 1 : player.seed,
        expeditionMeta: nextMeta,
        expeditionRun: readyRun,
      },
      message: `开局获赐【${def?.name ?? blessingId}】${rankStr}${synStr}，请选择第 1 层路线！`,
    };
  }

  const advanced = advanceLayer(
    player,
    withPick,
    `获得天道秘宝【${def?.name ?? blessingId}】${rankStr}${synStr}！`,
  );
  return {
    ok: true,
    state: { ...player, expeditionRun: advanced },
    message: `已获取【${def?.name ?? blessingId}】${rankStr}${synStr}，继续深入第 ${advanced.depth} 层！`,
  };
}

export interface ExpeditionRerollPreview {
  freeLeft: number;
  usedPaid: number;
  maxPaid: number;
  nextGoldCost: number;
  exhausted: boolean;
}

/** 预览当前三选一洗签状态：先耗灵枢免费次数，付费按 35→70→140 灵石递增，每轮最多 3 次 */
export function getExpeditionRerollPreview(
  run: Pick<ExpeditionRun, 'rerollsLeft' | 'draftPaidRerolls'>,
): ExpeditionRerollPreview {
  const freeLeft = Math.max(0, run.rerollsLeft ?? 0);
  const usedPaid = Math.max(0, run.draftPaidRerolls ?? 0);
  const maxPaid = EXPEDITION_MAX_PAID_REROLLS_PER_DRAFT;
  const exhausted = freeLeft <= 0 && usedPaid >= maxPaid;
  const nextGoldCost =
    freeLeft > 0
      ? 0
      : usedPaid < maxPaid
        ? EXPEDITION_REROLL_GOLD_STEPS[usedPaid]!
        : EXPEDITION_REROLL_GOLD_STEPS[maxPaid - 1]!;
  return { freeLeft, usedPaid, maxPaid, nextGoldCost, exhausted };
}

/** 三选一「洗签重抽」：优先消耗灵枢免费洗签次数，否则按 35→70→140 灵石递增重洗，每轮上限 3 次 */
export function rerollExpeditionBlessings(player: PlayerState): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run || run.phase !== 'blessing_pick') {
    return { ok: false, state: player, message: '当前不在三选一秘宝阶段，无法洗签。' };
  }
  const preview = getExpeditionRerollPreview(run);
  let nextState = player;
  let nextFree = preview.freeLeft;
  let nextDraftPaid = preview.usedPaid;
  let paidCost = 0;

  if (preview.freeLeft > 0) {
    nextFree = preview.freeLeft - 1;
  } else {
    if (preview.exhausted) {
      return {
        ok: false,
        state: player,
        message: `本轮三选一付费洗签已达上限（${preview.maxPaid}/${preview.maxPaid} 次），请择一领悟！`,
      };
    }
    paidCost = preview.nextGoldCost;
    const tx = transactItems(player, { cost: [{ itemId: 'gold', count: paidCost }] });
    if (!tx.ok) {
      return { ok: false, state: player, message: `免费洗签已用尽，本次洗签需 ${paidCost} 灵石。` };
    }
    nextState = tx.state;
    nextDraftPaid = preview.usedPaid + 1;
  }

  const nextRerollCount = (run.rerollCount ?? 0) + 1;
  const odds = run.pendingPoolOdds ?? computeRunOdds(nextState, run);
  const rng = createRng((run.seed ^ Math.imul(run.depth, 0x2c1b3c6d) ^ Math.imul(nextRerollCount, 0x297a2d39)) >>> 0);
  const stacks = ownedStacksFromRun(run);
  const prev = new Set(run.pendingBlessingChoices ?? []);

  // 先抽 6 张（严禁先排序以免「6 抽择最高 3 张」拉爆高品掉率），避开上一手旧牌截 3 张后再统一按品阶降序展示
  const candidates = rollTieredBlessings(rng, odds, 6, stacks, {
    focusTag: run.focusTag,
    maxTier: resolveRunBlessingMaxTier(run, Boolean(run.activeNode?.anomalyActive)),
    maidenSafe: Boolean(run.maidenFree),
    excludeIds: computeLockedBlessingIds(nextState),
    sortByTierDesc: false,
  });
  const fresh = candidates.filter((id) => !prev.has(id)).slice(0, 3);
  const rawChoices = fresh.length >= 3 ? fresh : candidates.slice(0, 3);
  const finalChoices = sortBlessingIdsByTierDesc(rawChoices);

  const nextRun: ExpeditionRun = {
    ...run,
    rerollsLeft: nextFree,
    rerollCount: nextRerollCount,
    draftPaidRerolls: nextDraftPaid,
    pendingBlessingChoices: finalChoices,
    pendingPoolOdds: odds,
    history: [
      ...run.history,
      paidCost > 0
        ? `消耗 ${paidCost} 灵石洗签重抽天道秘宝（本轮 ${nextDraftPaid}/${preview.maxPaid}）。`
        : `施展灵枢洗签秘术重抽秘宝（余 ${nextFree} 次免费）。`,
    ].slice(-16),
  };

  return {
    ok: true,
    state: { ...nextState, expeditionRun: nextRun },
    message:
      paidCost > 0
        ? `已花 ${paidCost} 灵石重洗三签（本轮 ${nextDraftPaid}/${preview.maxPaid}）！`
        : `免费洗签成功（本趟余 ${nextFree} 次免费）！`,
  };
}

/** 未迈出第一步（第 1 层且尚未完成任何节点）时无损返回选卷：退还体力与引魔香 */
export function cancelUntouchedExpedition(player: PlayerState): ExpeditionActionResult {
  const run = player.expeditionRun;
  if (!run) return { ok: false, state: player, message: '当前不在秘境中。' };
  const isUntouchedPhase =
    run.phase === 'choosing' || (run.phase === 'blessing_pick' && Boolean(run.pendingDraftIsOpening));
  if (run.depth > 1 || !isUntouchedPhase || run.history.length > 1) {
    return { ok: false, state: player, message: '已深入秘境，请使用「平安撤离」带走战利品结算。' };
  }
  const { expeditionRun: _drop, ...rest } = player;
  let next: PlayerState = rest;
  if (run.mode === 'empowered' && !run.maidenFree) {
    next = {
      ...next,
      stamina: Math.min(STAMINA_MAX, (next.stamina ?? 0) + EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost),
    };
  }
  if (run.charmActive) {
    next = transactItems(next, { gain: [{ itemId: CHARM_ITEM_ID, count: 1 }] }).state;
  }
  if (run.focusTag) {
    const refundSeals = run.focusTagPaidSeals ?? (run.focusTagPaidMindset != null ? 0 : 6);
    const refundMindset = run.focusTagPaidMindset ?? 0;
    if (refundSeals > 0) {
      const meta = normalizeExpeditionMeta(next.expeditionMeta);
      next = { ...next, expeditionMeta: { ...meta, seals: meta.seals + refundSeals } };
    }
    if (refundMindset > 0) {
      const codex = normalizeDaoCodex(next.daoCodex);
      next = { ...next, daoCodex: { ...codex, mindset: codex.mindset + refundMindset } };
    }
  }
  if (run.lucidActive) {
    const prevKarma = normalizeKarmaState(next.karma);
    next = { ...next, karma: { ...prevKarma, lucidRunsLeft: Math.min(3, prevKarma.lucidRunsLeft + 1) } };
  }
  return {
    ok: true,
    state: next,
    message:
      run.mode === 'empowered' && !run.maidenFree
        ? `已返回秘境大厅，并退还 ${EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost} 体力${run.charmActive ? '与引魔香' : ''}。`
        : '已返回秘境大厅。',
  };
}

export function clearFinishedExpedition(player: PlayerState): PlayerState {
  if (!player.expeditionRun || player.expeditionRun.phase !== 'finished') return player;
  const { expeditionRun: _done, ...rest } = player;
  return rest;
}

export interface RealmLootPreview {
  realmId: ExpeditionRealmId;
  setId?: string;
  setName: string;
  setSummary: string;
  signatureItems: { id: string; name: string; hint: string }[];
  dropSummary: string;
}

/** 获取每一卷秘境的专属套装与命名神装预览，供秘境星图卡片与战前引导统一读取。 */
export function getRealmLootPreview(realmId: ExpeditionRealmId): RealmLootPreview {
  const realm = getExpeditionRealm(realmId);
  if (!realm) {
    return {
      realmId,
      setName: '四套随机',
      setSummary: '铁壁/破军/济世/锁心均衡掉落',
      signatureItems: [],
      dropSummary: '常规装备与修仙资材',
    };
  }
  const profile = getSourceDropProfile(realm.baseDungeonId);
  const preferredSetId = realm.preferredSetId ?? profile?.preferredSetId;
  const setDef = preferredSetId ? getSetDef(preferredSetId) : undefined;
  const isVoid = realmId === 'realm_void_abyss';
  const advIds = EXPEDITION_ADVANCED_GEAR_POOLS[realmId]?.ids ?? [];
  const advSigs = advIds
    .map((id) => getAdvancedGear(id))
    .filter((g): g is NonNullable<typeof g> => Boolean(g))
    .map((g) => ({ id: g.id, name: g.name, hint: g.hint }));
  const baseSigs = isVoid
    ? []
    : signatureGearForDungeon(realm.baseDungeonId)
        .filter((s) => !s.advanced && !s.hardExclusive)
        .slice(0, 3)
        .map((s) => ({ id: s.id, name: s.name, hint: s.hint }));
  const seenSigIds = new Set<string>();
  const sigs = [...baseSigs, ...advSigs].filter((s) => {
    if (seenSigIds.has(s.id)) return false;
    seenSigIds.add(s.id);
    return true;
  });
  const setName = isVoid ? '四套祈愿 · 全池高爆' : setDef ? `【${setDef.name}】套` : '四套均衡';
  const setSummary = isVoid
    ? '铁壁 / 破军 / 济世 / 锁心高阶史诗与传说器纹'
    : setDef
      ? setDef.bonuses.map((b) => b.label).join(' · ')
      : '多套装备与特技器纹';
  const sigLine = sigs.length ? sigs.map((s) => s.name).join(' / ') : '高阶器纹传说装备';
  return {
    realmId,
    setId: setDef?.id,
    setName,
    setSummary,
    signatureItems: sigs,
    dropSummary: `${setName} · 专属神装：${sigLine}`,
  };
}

/**
 * 秘境途中调整「❖ 阵盘」时，同步最新九宫布阵至进行中的 expeditionRun.formation（保留原有道友血量比例，新上阵道友满血入阵），
 * 确保弹窗承诺的「调整前中后排站位即时生效」在秘境下战 100% 兑现！
 */
export function syncExpeditionRunFormation(player: PlayerState): PlayerState {
  const run = player.expeditionRun;
  if (!run || run.phase === 'finished') return player;
  const nextFormation = normalizeFormation(player.formation);
  const nextReserves = pickReserves(player, nextFormation);
  const nextHpRatios: Record<string, number> = { ...run.hpRatios };
  for (const id of [...Object.keys(nextFormation), ...nextReserves]) {
    if (nextHpRatios[id] == null) nextHpRatios[id] = 1;
  }
  return {
    ...player,
    expeditionRun: {
      ...run,
      formation: nextFormation,
      reserves: nextReserves,
      hpRatios: nextHpRatios,
    },
  };
}
