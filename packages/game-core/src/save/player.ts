import { equipItem } from '../equipment/equipment.js';
import { migrateSeenItemIds } from '../equipment/unseen.js';
import { canWearEquipment, wearBlockedReason } from '../equipment/wear.js';
import { defaultFormation, normalizeFormation } from '../formation/formation.js';
import { syncRealityMilestones } from '../reality/growth.js';
import {
  defaultNewNarrativeState,
  migratedMainlineNarrative,
} from '../narrative/onboarding.js';
import { normalizePlayerNarrative } from '../narrative/narrativePreferences.js';
import type { Equipment, EquipSlot, PlayerState, SaveAdapter } from '../shared/types.js';
import { normalizeWorldProgress } from '../chapter/world.js';
import {
  defaultCurrencies,
  ensureRoster,
  expToNextLevel,
  maxUnlockedCultivationNodes,
  migrateLegacyRealmTier,
  migrateLevelV21ToV22,
  syncRosterResonance,
} from '../character/growth.js';
import { UNIT_TEMPLATES } from '../character/templates.js';
import { SAMPLE_GEAR_PREFIX } from '../equipment/sample.js';
import {
  ensureStarterEquipmentKit,
  grantStarterEquipmentKit,
  playerNeedsStarterKit,
  rebalanceStarterKitInventory,
} from '../equipment/starterKit.js';
import {
  ensureStarterTrialRoster,
  isLegacyDefaultFiveFormation,
} from '../formation/starterTrial.js';
import { STAMINA_MAX, syncStamina } from '../stamina/stamina.js';
import { migrateZhongtuV16, REMOVED_FOREIGN_IDS } from './zhongtuMigrate.js';
import { migrateRoster100V20, migrateRoster100V21 } from './roster100Migrate.js';
import { normalizeBattleSession } from '../session/battleSession.js';
import { normalizeTwin } from '../traits/twin.js';
import { normalizeDiscovery } from '../traits/discovery.js';
import { normalizeDaoCodex } from '../traits/enlightenment.js';
import { normalizeExpeditionRun } from '../expedition/expedition.js';
import { normalizeExpeditionMeta } from '../expedition/realms.js';
import { normalizeKarmaState } from '../expedition/karmaTribulation.js';
import { normalizeDaoOpen, normalizeRealmGrades } from '../chapter/daoOpen.js';
import { normalizeIdleDojo } from '../economy/idleDojo.js';
import { normalizeNatalArtifact, normalizeTreasures } from '../equipment/natalArtifact.js';
import { normalizeSoulAspects } from '../character/soulAspects.js';
import { normalizeActiveLaws, normalizeWishlistMechanisms } from '../traits/buildSandbox.js';
import { normalizeCustomLaws } from '../traits/causalForge.js';
import { runSaveMigrateHooks } from '../plugins/lifecycleHooks.js';
import { huntSeeds } from '../dungeon/mixedHunt.js';
import { normalizeHuntRetries } from '../dungeon/huntRetry.js';
import { normalizeHuntStories } from '../dungeon/huntStory.js';
import { scavengeMisses } from '../session/scavenge.js';
import { normalizeGathering } from '../reward/gathering.js';
import { normalizePendingReroll } from '../equipment/reroll.js';
import { normalizeTeamPresets } from '../formation/teamPresets.js';
import { isStarterEpicPoolId, STARTER_EPIC_POOL } from '../character/starterRoster.js';
import { hasDiscoveredSpiritOre, normalizeWeaponSpiritLinks } from '../equipment/weaponSpirit.js';

type LegacySave = Omit<Partial<PlayerState>, 'version'> & { version?: number };

const SAVE_VERSION = 22 as const;

function loadedStarterCompanion(loaded: LegacySave): string | undefined {
  if (typeof loaded.starterCompanionId === 'string' && isStarterEpicPoolId(loaded.starterCompanionId)) {
    return loaded.starterCompanionId;
  }
  // 旧档若丢了标识，只在已有开局池伙伴唯一时恢复；多候选不凭当前变化的seed重抽。
  const candidates = STARTER_EPIC_POOL.filter(id => loaded.roster?.[id]?.owned);
  return candidates.length === 1 ? candidates[0] : undefined;
}

function loadedMaterials(value: PlayerState['materials']): PlayerState['materials'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return Object.fromEntries(Object.entries(value).filter(([, amount]) =>
    Number.isFinite(amount) && amount >= 0).map(([id, amount]) => [id, Math.floor(amount)]));
}

function normalizePlayerNarrativeOnLoad(
  narrative: PlayerState['narrative'],
): PlayerState['narrative'] {
  return normalizePlayerNarrative(narrative) ?? narrative;
}

/** 旧占位卡 + 已下架国外 id；迁移时从 roster/formation 剔除 */
const REMOVED_TEMPLATE_IDS = new Set([
  'tank_a',
  'burst_a',
  'aoe_a',
  'col_a',
  'heal_a',
  'ctrl_a',
  ...REMOVED_FOREIGN_IDS,
]);

function stripDevSampleGear(state: PlayerState): PlayerState {
  if (!state.inventory.some((e) => e.id.startsWith(SAMPLE_GEAR_PREFIX))) return state;
  return {
    ...state,
    inventory: state.inventory.filter((e) => !e.id.startsWith(SAMPLE_GEAR_PREFIX)),
  };
}

function withStaminaDefaults(state: PlayerState, now = Date.now()): PlayerState {
  const withChapter = {
    ...state,
    chapterCleared: state.chapterCleared ?? 0,
    chapterNodeIndex: state.chapterNodeIndex ?? 0,
    chapterBattleWaveIndex: state.chapterBattleWaveIndex ?? 0,
    lastDailyClaimDay: state.lastDailyClaimDay,
    version: SAVE_VERSION,
  };
  const base =
    withChapter.stamina == null || withChapter.staminaUpdatedAt == null
      ? { ...withChapter, stamina: STAMINA_MAX, staminaUpdatedAt: now }
      : withChapter;
  return syncStamina(base, now);
}

function pruneRoster(
  roster: PlayerState['roster'] | undefined,
): PlayerState['roster'] {
  const next: PlayerState['roster'] = {};
  const valid = new Set(UNIT_TEMPLATES.map((t) => t.id));
  for (const [id, row] of Object.entries(roster ?? {})) {
    if (!valid.has(id) || REMOVED_TEMPLATE_IDS.has(id)) continue;
    next[id] = row;
  }
  return next;
}

export function createInitialPlayer(seed = Date.now() % 1_000_000): PlayerState {
  const now = Date.now();
  const base: PlayerState = {
    version: SAVE_VERSION,
    gold: 0,
    inventory: [],
    equipped: {},
    formation: defaultFormation(),
    heroManual: false,
    wins: 0,
    seed,
    huntSeeds: huntSeeds(seed),
    encounterIndex: 0,
    currencies: { ...defaultCurrencies(), xiuwei: 36, stardust: 0, ticket: 0 },
    roster: {},
    towerFloor: 1,
    gachaPity: 0,
    gachaLegendaryPity: 0,
    stamina: STAMINA_MAX,
    staminaUpdatedAt: now,
    chapterCleared: 0,
    chapterNodeIndex: 0,
    chapterBattleWaveIndex: 0,
    characterEquip: {},
    narrative: defaultNewNarrativeState(),
  };
  return ensureStarterTrialRoster(ensureRoster(base));
}

/** Migrate old shared `equipped` to per-character `characterEquip` */
function migrateEquipToPerCharacter(state: PlayerState): PlayerState {
  if (state.characterEquip && Object.keys(state.characterEquip).length > 0) return state;
  if (!state.equipped || Object.keys(state.equipped).length === 0) return state;

  // Slot remapping from old 16-slot to new 12-slot
  const slotRemap: Record<string, EquipSlot> = {
    mainHand: 'weapon',
    offHand: 'offhand',
    head: 'head',
    shoulder: 'chest',
    back: 'legs',
    chest: 'chest',
    wrist: 'hands',
    hands: 'hands',
    waist: 'legs',
    legs: 'legs',
    feet: 'feet',
    neck: 'neck',
    finger1: 'ring1',
    finger2: 'ring2',
    trinket1: 'trinket1',
    trinket2: 'trinket2',
  };

  // Give all old equipped items to first deployed character
  const deployed = Object.keys(state.formation);
  const firstChar = deployed[0] ?? 'hero';
  const charSlots: Partial<Record<EquipSlot, string>> = {};

  for (const [oldSlot, eqId] of Object.entries(state.equipped)) {
    if (!eqId) continue;
    const newSlot = slotRemap[oldSlot];
    if (!newSlot) continue;
    // Only take first item per new slot
    if (!charSlots[newSlot]) {
      charSlots[newSlot] = eqId;
    }
  }

  // Also remap inventory items to new slot types
  const inventory = state.inventory.map((item) => {
    const newSlot = slotRemap[item.slot as string];
    if (newSlot && newSlot !== item.slot) {
      return {
        ...item,
        slot: newSlot,
        baseStats: item.baseStats ?? {},
        socketCount: item.socketCount ?? 0,
        enhanceLevel: item.enhanceLevel ?? 0,
      };
    }
    return {
      ...item,
      baseStats: item.baseStats ?? {},
      socketCount: item.socketCount ?? 0,
      enhanceLevel: item.enhanceLevel ?? 0,
    };
  });

  return {
    ...state,
    inventory,
    characterEquip: { [firstChar]: charSlots },
    equipped: {},
  };
}

export function loadOrCreatePlayer(adapter: SaveAdapter): PlayerState {
  const loaded = adapter.load() as LegacySave | null;
  const loadedVersion = typeof loaded?.version === 'number' ? loaded.version : null;
  if (
    loaded &&
    loadedVersion != null &&
    loadedVersion >= 2 &&
    loadedVersion <= SAVE_VERSION
  ) {
    const now = Date.now();
    const fromPreV9 = loadedVersion < 9;
    const rawFormation = loaded.formation ?? {};
    const formation = fromPreV9
      ? defaultFormation()
      : !rawFormation || Object.keys(rawFormation).length === 0
        ? defaultFormation()
        : normalizeFormation(rawFormation);

    const migrated: PlayerState = {
      version: SAVE_VERSION,
      battleSession: loadedVersion === SAVE_VERSION ? normalizeBattleSession(loaded.battleSession) : undefined,
      lastHuntId: typeof loaded.lastHuntId === 'string' ? loaded.lastHuntId : undefined,
      seenHuntStories: normalizeHuntStories(loaded.seenHuntStories),
      discovery: normalizeDiscovery(loaded.discovery),
      daoCodex: loaded.daoCodex ? normalizeDaoCodex(loaded.daoCodex) : undefined,
      expeditionRun: normalizeExpeditionRun(loaded.expeditionRun),
      soulAspects: loaded.soulAspects,
      caveMarket:
        loaded.caveMarket &&
        typeof loaded.caveMarket.day === 'string' &&
        typeof loaded.caveMarket.refreshCount === 'number'
          ? {
              day: loaded.caveMarket.day,
              refreshCount: Math.max(0, Math.floor(loaded.caveMarket.refreshCount)),
              purchased:
                loaded.caveMarket.purchased && typeof loaded.caveMarket.purchased === 'object'
                  ? { ...loaded.caveMarket.purchased }
                  : {},
            }
          : undefined,
      onboardingClaims: Array.isArray(loaded.onboardingClaims)
        ? [...new Set(loaded.onboardingClaims.filter((id): id is string => typeof id === 'string'))]
        : undefined,
      claimedRealmMilestones: Array.isArray(loaded.claimedRealmMilestones)
        ? [...new Set(loaded.claimedRealmMilestones.filter((n): n is number => Number.isInteger(n) && n >= 1))].sort((a, b) => a - b)
        : undefined,
      claimedLevelMilestones: Array.isArray(loaded.claimedLevelMilestones)
        ? [...new Set(loaded.claimedLevelMilestones.filter((n): n is number => Number.isInteger(n) && n >= 100 && n % 100 === 0))].sort((a, b) => a - b)
        : undefined,
      activeDaoSchool:
        loaded.activeDaoSchool === 'shadow' ||
        loaded.activeDaoSchool === 'thunder' ||
        loaded.activeDaoSchool === 'vitality' ||
        loaded.activeDaoSchool === 'bastion'
          ? loaded.activeDaoSchool
          : undefined,
      activeLaws: Array.isArray(loaded.activeLaws) ? normalizeActiveLaws(loaded.activeLaws) : undefined,
      customLaws: Array.isArray(loaded.customLaws) ? normalizeCustomLaws(loaded.customLaws) : undefined,
      wishlistMechanisms: Array.isArray(loaded.wishlistMechanisms)
        ? normalizeWishlistMechanisms(loaded.wishlistMechanisms)
        : undefined,
      dailyTrialBest:
        loaded.dailyTrialBest && typeof loaded.dailyTrialBest.day === 'string'
          ? {
              day: loaded.dailyTrialBest.day,
              won: Boolean(loaded.dailyTrialBest.won),
              bestTurns: Math.max(1, Number(loaded.dailyTrialBest.bestTurns ?? 1)),
              bestRuleDamage: Math.max(0, Number(loaded.dailyTrialBest.bestRuleDamage ?? 0)),
              maxChainDepth: Math.max(0, Number(loaded.dailyTrialBest.maxChainDepth ?? 0)),
            }
          : undefined,
      huntSeeds: huntSeeds(loaded.seed ?? 0, loaded.huntSeeds),
      huntRetries: normalizeHuntRetries(loaded.huntRetries, huntSeeds(loaded.seed ?? 0)),
      scavengeMisses: scavengeMisses(loaded),
      teamPresets: normalizeTeamPresets(loaded.teamPresets),
      gold: loaded.gold ?? 0,
      openingTechnique: loaded.openingTechnique === 'purge' || loaded.openingTechnique === 'antiheal'
        ? loaded.openingTechnique : undefined,
      inventory: loaded.inventory ?? [],
      discoveredNamedGearIds: Array.isArray(loaded.discoveredNamedGearIds)
        ? [...new Set(loaded.discoveredNamedGearIds.filter(id => typeof id === 'string'))] : undefined,
      equipped: loaded.equipped ?? {},
      formation,
      heroManual: Boolean(loaded.heroManual),
      wins: loaded.wins ?? 0,
      seed: loaded.seed ?? Date.now() % 1_000_000,
      encounterIndex: loaded.encounterIndex ?? 0,
      currencies: {
        ...defaultCurrencies(),
        ...(loaded.currencies ?? {}),
      },
      roster: loaded.roster ?? {},
      towerFloor: Math.max(1, loaded.towerFloor ?? 1),
      gachaPity: Math.max(0, loaded.gachaPity ?? 0),
      recruitChallengeProgress: Number.isSafeInteger(loaded.recruitChallengeProgress) && (loaded.recruitChallengeProgress ?? 0) >= 0
        ? loaded.recruitChallengeProgress! % 60 : 0,
      gachaLegendaryPity: Math.max(0, loaded.gachaLegendaryPity ?? 0),
      stamina: loaded.stamina ?? STAMINA_MAX,
      staminaUpdatedAt: loaded.staminaUpdatedAt ?? now,
      chapterCleared: Math.max(0, loaded.chapterCleared ?? 0),
      chapterNodeIndex: Math.max(0, loaded.chapterNodeIndex ?? 0),
      chapterBattleWaveIndex: Math.max(0, loaded.chapterBattleWaveIndex ?? 0),
      chapterFirstClearClaimed: Array.isArray(loaded.chapterFirstClearClaimed)
        ? loaded.chapterFirstClearClaimed.filter(order => Number.isInteger(order) && order > 0) : undefined,
      regionChallenge: loaded.regionChallenge,
      worldProgress: loaded.worldProgress ? normalizeWorldProgress(loaded.worldProgress, { chapterCleared: loaded.chapterCleared ?? 0 }) : undefined,
      realityGrowth: loaded.realityGrowth,
      equipmentFragments: Math.max(0, loaded.equipmentFragments ?? 0),
      // 旧追求设置不再进入运行态；已有装备、材料和货币原样保留。
      lastDailyClaimDay:
        typeof loaded.lastDailyClaimDay === 'string' ? loaded.lastDailyClaimDay : undefined,
      stardustExchangeDay: typeof loaded.stardustExchangeDay === 'string' ? loaded.stardustExchangeDay : undefined,
      stardustExchangesToday: Math.max(0, loaded.stardustExchangesToday ?? 0),
      starBranchRespecDay: typeof loaded.starBranchRespecDay === 'string' ? loaded.starBranchRespecDay : undefined,
      starBranchRespecToday: Math.max(0, loaded.starBranchRespecToday ?? 0),
      towerRevisitDay: typeof loaded.towerRevisitDay === 'string' ? loaded.towerRevisitDay : undefined,
      towerRevisitCount: Math.max(0, loaded.towerRevisitCount ?? 0),
      xiuweiChannelDay: typeof loaded.xiuweiChannelDay === 'string' ? loaded.xiuweiChannelDay : undefined,
      xiuweiChanneledToday: Math.max(0, loaded.xiuweiChanneledToday ?? 0),
      characterEquip: (loaded as any).characterEquip ?? {},
      characterMorphs: (loaded as any).characterMorphs,
      morphStones: (loaded as any).morphStones,
      enhanceStones: (loaded as any).enhanceStones,
      rerollDust: Math.max(0, loaded.rerollDust ?? 0),
      materials: loadedMaterials(loaded.materials),
      weaponSpirit: loaded.weaponSpirit && typeof loaded.weaponSpirit.itemId === 'string' &&
        typeof loaded.weaponSpirit.ownerId === 'string' ? loaded.weaponSpirit : undefined,
      mirrorBait: loaded.mirrorBait && typeof loaded.mirrorBait.itemId === 'string' &&
        loaded.inventory?.some(item => item.id === loaded.mirrorBait!.itemId && item.slot === 'weapon')
        ? loaded.mirrorBait : undefined,
      gathering: normalizeGathering(loaded.gathering),
      pendingReroll: normalizePendingReroll(loaded.pendingReroll, loaded.inventory ?? []),
      sealStamp: loaded.sealStamp,
      gems: (loaded as any).gems,
      mineCountToday: (loaded as any).mineCountToday,
      mineDay: (loaded as any).mineDay,
      spiritOreDiscoveryClaimed: loaded.spiritOreDiscoveryClaimed === true ? true : undefined,
      mineExtraLimit: (loaded as any).mineExtraLimit,
      seenItemIds: migrateSeenItemIds(loaded as any),
      narrative: normalizePlayerNarrativeOnLoad((loaded as PlayerState).narrative),
      starterCompanionId: loadedStarterCompanion(loaded),
      tutorialFlags: loaded.tutorialFlags && typeof loaded.tutorialFlags === 'object' && !Array.isArray(loaded.tutorialFlags)
        ? { ...loaded.tutorialFlags } : undefined,
      pendingTutorialLine: typeof loaded.pendingTutorialLine === 'string' ? loaded.pendingTutorialLine : undefined,
    };
    if (loadedVersion === 2) {
      migrated.currencies.xiuwei = Math.max(migrated.currencies.xiuwei ?? 0, 80);
      migrated.currencies.stardust = Math.max(migrated.currencies.stardust ?? 0, 40);
    }
    if ((migrated.currencies.ticket ?? 0) < 1 && (loadedVersion ?? 0) < 5) {
      migrated.currencies.ticket = Math.max(migrated.currencies.ticket ?? 0, 12);
    }
    // v10→v11: attribute system migration (affix stat keys)
    if ((loadedVersion ?? 0) < 11) {
      const statRemap: Record<string, string> = {
        physAtk: 'atk',
        spiritAtk: 'atk',
        physDef: 'def',
        spiritDef: 'res',
        hasteRating: 'penRating',
        versRating: 'tenacityRating',
        finalDmgRating: 'penRating',
        fortune: 'fortuneRating',
      };
      for (const item of migrated.inventory) {
        for (const affix of item.affixes) {
          const mapped = statRemap[affix.stat];
          if (mapped) affix.stat = mapped as any;
        }
      }
    }
    // v11→v12: migrate shared equipped to per-character
    if ((loadedVersion ?? 0) < 12) {
      const migrated2 = migrateEquipToPerCharacter(migrated);
      Object.assign(migrated, migrated2);
    }
    if ((loadedVersion ?? 0) < 13) {
      migrated.inventory = [];
      migrated.characterEquip = {};
      migrated.equipped = {};
      migrated.sealStamp = undefined;
    }
    if ((loadedVersion ?? 0) < 14) {
      for (const [id, row] of Object.entries(migrated.roster)) {
        migrated.roster[id] = {
          ...row,
          breakthroughTier: migrateLegacyRealmTier(row.breakthroughTier ?? 0),
        };
      }
    }
    if ((loadedVersion ?? 0) < 16) {
      Object.assign(migrated, migrateZhongtuV16(migrated));
    }
    if ((loadedVersion ?? 0) < 17) {
      migrated.narrative = migrated.narrative ?? migratedMainlineNarrative();
    }
    if ((loadedVersion ?? 0) < 20) {
      Object.assign(migrated, migrateRoster100V20(migrated));
    }
    if ((loadedVersion ?? 0) < 21) {
      Object.assign(migrated, migrateRoster100V21(migrated));
    }
    if ((loadedVersion ?? 0) < 22) {
      // V21→V22 战力守恒升格：把旧 Lv.1..116 映射至新千级天梯，保底抬至当前境界起步级并开启全队道脉共鸣
      for (const [id, row] of Object.entries(migrated.roster)) {
        if (!row) continue;
        const tier = Math.max(0, row.breakthroughTier ?? 0);
        const oldLv = Math.max(1, Math.floor(row.level ?? 1));
        const oldNeed = Math.max(20, Math.floor(28 * Math.pow(oldLv, 1.45) + 12));
        const ratio = Math.max(0, Math.min(0.99, (row.exp ?? 0) / oldNeed));
        const newLv = migrateLevelV21ToV22(oldLv, tier);
        const newExp = Math.floor(ratio * expToNextLevel(newLv, tier));
        const newNodes = Math.min(
          Math.max(0, Math.floor(row.cultivationNodes ?? 0)),
          maxUnlockedCultivationNodes(newLv, tier),
        );
        migrated.roster[id] = {
          ...row,
          level: newLv,
          exp: newExp,
          cultivationNodes: newNodes,
        };
      }
    }
    if ((loadedVersion ?? 0) < 19) {
      // 旧档仍带 v9「五人默认阵」或从未写入 starterCompanionId 的早期进度 → 主角+开局紫
      const early =
        (migrated.chapterCleared ?? 0) === 0 &&
        (migrated.chapterNodeIndex ?? 0) === 0 &&
        (migrated.wins ?? 0) === 0;
      if (
        isLegacyDefaultFiveFormation(migrated.formation) ||
        (early && !migrated.starterCompanionId && Object.keys(normalizeFormation(migrated.formation)).length > 2)
      ) {
        Object.assign(migrated, ensureStarterTrialRoster(migrated));
      }
    }
    migrated.roster = pruneRoster(migrated.roster);
    // 迁移后若阵容被剔空，回默认（主角 + 开局紫）
    if (Object.keys(normalizeFormation(migrated.formation)).length === 0) {
      const companionId = migrated.starterCompanionId;
      migrated.formation = defaultFormation(
        companionId ?? undefined,
      );
      if (!companionId) {
        Object.assign(migrated, ensureStarterTrialRoster(migrated));
      }
    }
    migrated.equipped = {};
    let ready = syncRosterResonance(withStaminaDefaults(ensureRoster(migrated), now));
    // 现行档允许空槽和空背包，不能把主动卸装或分解视为缺失数据。
    if (loadedVersion < 21) {
      ready = playerNeedsStarterKit(ready) ? grantStarterEquipmentKit(ready) : ensureStarterEquipmentKit(ready);
    }
    ready = rebalanceStarterKitInventory(ready);
    const restored = syncRealityMilestones(normalizeWeaponSpiritLinks(stripDevSampleGear(ready)));
    if (hasDiscoveredSpiritOre(restored)) restored.spiritOreDiscoveryClaimed = true;
    const soulAspects = normalizeSoulAspects(restored);
    const withAspects =
      Object.keys(soulAspects.owned).length > 0 || Object.keys(soulAspects.mounted).length > 0 || restored.soulAspects
        ? { ...restored, soulAspects }
        : restored;
    const twin = normalizeTwin(withAspects, loaded.twin);
    const withTwin = twin ? { ...withAspects, twin } : withAspects;
    const rawMeta = loaded.expeditionMeta;
    const normalizedMeta = rawMeta ? normalizeExpeditionMeta(rawMeta) : undefined;
    const withMeta = normalizedMeta ? { ...withTwin, expeditionMeta: normalizedMeta } : withTwin;
    const withDojo = loaded.idleDojo
      ? { ...withMeta, idleDojo: normalizeIdleDojo(loaded.idleDojo) }
      : withMeta;
    const normalizedArtifact = normalizeNatalArtifact(loaded.natalArtifact);
    const normalizedTreasures = normalizeTreasures(loaded.treasures);
    const normalizedKarma = loaded.karma ? normalizeKarmaState(loaded.karma) : undefined;
    const normalizedDaoOpen = loaded.daoOpen ? normalizeDaoOpen(loaded.daoOpen) : undefined;
    const normalizedRealmGrades = loaded.realmGrades ? normalizeRealmGrades(loaded.realmGrades) : undefined;
    // V25 单通货无损迁移：历史存档中残留的寻访缘分/命缘币向上取整折算为整张寻访帖并清零，全游只保留唯一抽卡凭证「寻访帖」
    const rawFate = Math.max(0, Math.floor(withDojo.currencies?.fateToken ?? 0));
    const migratedCurrencies =
      rawFate > 0
        ? {
            ...withDojo.currencies,
            ticket: (withDojo.currencies?.ticket ?? 0) + Math.ceil(rawFate / 100),
            fateToken: 0,
          }
        : withDojo.currencies;
    const baseLoaded: PlayerState = {
      ...withDojo,
      currencies: migratedCurrencies,
      ...(normalizedArtifact ? { natalArtifact: normalizedArtifact } : {}),
      ...(Object.keys(normalizedTreasures).length > 0 ? { treasures: normalizedTreasures } : {}),
      ...(normalizedKarma ? { karma: normalizedKarma } : {}),
      ...(normalizedDaoOpen ? { daoOpen: normalizedDaoOpen } : {}),
      ...(normalizedRealmGrades && Object.keys(normalizedRealmGrades).length > 0
        ? { realmGrades: normalizedRealmGrades }
        : {}),
    };
    return runSaveMigrateHooks(baseLoaded, { loadedVersion });
  }
  const fresh: PlayerState = {
    ...stripDevSampleGear(
      rebalanceStarterKitInventory(
        grantStarterEquipmentKit(ensureStarterTrialRoster(createInitialPlayer())),
      ),
    ),
    daoOpen: normalizeDaoOpen(undefined),
  };
  adapter.save(fresh);
  return fresh;
}

export function persistPlayer(adapter: SaveAdapter, state: PlayerState): void {
  adapter.save(syncRealityMilestones(withStaminaDefaults(ensureRoster(state))));
}

export function firstWearableDeployed(state: PlayerState, item: Equipment): string | undefined {
  return Object.keys(normalizeFormation(state.formation)).find((id) =>
    canWearEquipment(item, state.roster?.[id]?.breakthroughTier ?? 0, state.roster?.[id]?.level),
  );
}

export type WearLootResult = {
  state: PlayerState;
  ok: boolean;
  message?: string;
};

export function wearLoot(state: PlayerState, itemId: string): WearLootResult {
  const item = state.inventory.find((e) => e.id === itemId);
  if (!item) {
    return { ok: false, state, message: '行囊中找不到这件装备。' };
  }
  const wearer = firstWearableDeployed(state, item);
  if (!wearer) {
    return { ok: false, state, message: `阵中无人可穿戴（品阶 ${item.itemLevel}）。` };
  }
  const tier = state.roster?.[wearer]?.breakthroughTier ?? 0;
  const level = state.roster?.[wearer]?.level;
  const blocked = wearBlockedReason(item, tier, level);
  if (blocked) {
    return { ok: false, state, message: blocked };
  }
  const next = equipItem(state, itemId, wearer);
  if (next.characterEquip?.[wearer]?.[item.slot] !== itemId) {
    return { ok: false, state, message: '该装备已被其他角色穿戴。' };
  }
  return { ok: true, state: next };
}
