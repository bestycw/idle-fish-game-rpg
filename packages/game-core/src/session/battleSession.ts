import type { BattleSession, BattleState, PlayerState } from '../shared/types.js';
import { MAX_PARTY_SIZE } from '../shared/types.js';
import { getDungeon, DUNGEONS, staminaCostForDungeon } from '../dungeon/defs.js';
import { buildPlayerParty } from '../formation/formation.js';
import { trySpendStamina } from '../stamina/stamina.js';
import { chapterBattleAfterDefeat, isContentUnlocked, resolveChapterBattleAfterWin } from '../chapter/progress.js';
import { activeRegionChallenge, resolveRegionChallengeWin } from '../chapter/region.js';
import { regionChallengeDetails } from '../chapter/regionBattle.js';
import { REGION_DANGER_MAX, worldView, WORLD_REGIONS } from '../chapter/world.js';
import { syncRealityMilestones } from '../reality/growth.js';
import { dungeonLootSeed, grantDungeonReward } from '../dungeon/lootTables.js';
import { buildBattleSettlement, EMPTY_SETTLEMENT } from '../reward/battleSettlement.js';
import { getTowerFloor } from '../dungeon/tower.js';
import { grantTowerVictory, towerStage } from '../dungeon/towerBattle.js';
import { grantRecruitChallengeProgress, recruitProgress } from '../reward/recruitProgress.js';
import { getGearDungeon, isGearDungeonId, supportsHuntTraits } from '../dungeon/gearDungeons.js';
import { gearHasEncounter } from '../dungeon/encounters.js';
import { addHuntWin, emptyBatch, validBatch } from './huntReceipt.js';
import { canScavenge } from './scavenge.js';
import { HERB_ID, HERBS_PER_WIN } from '../reward/alchemy.js';
import { grantItems } from '../items/grants.js';
import { canPracticePoisonMedicine, knowsTwin, TWIN, VARIANTS, variantIds } from '../traits/twin.js';
import { settleWild, wildIds, wildRewards, imprint } from '../traits/discovery.js';
import { activeField, improveFieldDrop } from '../traits/fields.js';
import { allowsHuntMutation, huntOpening, isStandardHunt, prepareHuntTraits } from './huntOpening.js';
import { readHuntRetry } from '../dungeon/huntRetry.js';
import { huntMutation, mutationTarget } from '../dungeon/huntMutation.js';
export { prepareHuntTraits, huntOpening, canRehearseHunt } from './huntOpening.js';
import { prepareMirror, validMirror } from '../traits/mirror.js';
import { huntClue } from '../dungeon/huntStory.js';
import { prepareEnemyWeaponSpirit, observe, rollLegacy, validDisciple, validTraitArts, validTwists } from '../traits/shadows.js';
import { huntRosterKey, huntRosterSeed, mixedHunt, sameMixedHunt, validGeneratedHunt } from '../dungeon/mixedHunt.js';
import { captureTrial } from './ruleTrial.js';
import { clearMirrorBait } from '../equipment/weaponSpirit.js';
import { ARTS, isLinkedArt } from '../traits/shadows.js';
import { settleDaoProgress } from '../traits/enlightenment.js';
import { runBattleSettledHooks } from '../plugins/lifecycleHooks.js';
import { normalizeDaoOpen } from '../chapter/daoOpen.js';

/** 仅由实际扣体力的猎装胜局调用，不修改随机掉落序列。 */
export function grantHuntSupplies(player: PlayerState) {
  return grantItems(player, [{ itemId: HERB_ID, count: HERBS_PER_WIN }, { itemId: 'equipment_fragments', count: 1 }]).state;
}

const record = (value: unknown): value is Record<string, unknown> =>
  value != null && typeof value === 'object' && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const optionalStringArray = (value: unknown) => value === undefined || Array.isArray(value) && value.every(item => typeof item === 'string');
const validEffects = (value: unknown) => value === undefined || Array.isArray(value) &&
  value.every(effect => record(effect) && typeof effect.kind === 'string');
const validStatuses = (value: unknown) => Array.isArray(value) &&
  value.every(status => record(status) && typeof status.statusId === 'string');
const validFollowUp = (value: unknown) => value === undefined || record(value) &&
  finite(value.chance) && (value.multiplier === undefined || finite(value.multiplier));
const validMode = (value: unknown) => record(value) && record(value.when) &&
  typeof value.when.kind === 'string' && record(value.then) &&
  validEffects(value.then.effectPatches) &&
  (value.then.statusPatches === undefined || validStatuses(value.then.statusPatches)) &&
  validFollowUp(value.then.followUp) &&
  (value.then.reviveAlly === undefined || record(value.then.reviveAlly) && finite(value.then.reviveAlly.hpRatio));
const validSkill = (value: unknown): boolean => record(value) &&
  typeof value.id === 'string' && typeof value.name === 'string' &&
  typeof value.targetPattern === 'string' && finite(value.multiplier) &&
  finite(value.qiCost) && Array.isArray(value.tags) && value.tags.every(tag => typeof tag === 'string') &&
  validStatuses(value.applyStatus) && validEffects(value.effects) &&
  (value.softModes === undefined || Array.isArray(value.softModes) && value.softModes.every(validMode)) &&
  validFollowUp(value.followUp);
const validEquipment = (value: unknown): boolean => record(value) &&
  typeof value.id === 'string' && typeof value.name === 'string' && typeof value.slot === 'string' &&
  ['common', 'uncommon', 'rare', 'epic', 'legendary'].includes(String(value.rarity)) &&
  record(value.baseStats) && finite(value.itemLevel) && Array.isArray(value.affixes) &&
    value.affixes.every(affix => record(affix) && typeof affix.name === 'string' && typeof affix.stat === 'string' && finite(affix.value)) &&
  (value.conditions === undefined || Array.isArray(value.conditions) && value.conditions.every(condition => record(condition) && finite(condition.value))) &&
  (value.rareAffixes === undefined || Array.isArray(value.rareAffixes) && value.rareAffixes.every(affix => record(affix) && finite(affix.value))) &&
  (value.effectRoll === undefined || Number.isInteger(value.effectRoll) && finite(value.effectRoll)) &&
  (value.firstNamedDrop === undefined || value.firstNamedDrop === true);

/** 坏运行记录不能影响已有资产；只恢复当前支持的、结构完整的记录。 */
export function normalizeBattleSession(value: unknown): BattleSession | undefined {
  if (!record(value) || value.schema !== 1 || typeof value.id !== 'string' || !value.id ||
    value.id.length > 160 || !finite(value.seed) ||
    (value.lootSeed !== undefined && !finite(value.lootSeed)) ||
    !['running', 'settled'].includes(String(value.phase)) ||
    !['chapter', 'dungeon'].includes(String(value.source)) ||
    !['hub', 'trials', 'gear_dungeons'].includes(String(value.returnTo)) ||
    typeof value.dungeonId !== 'string' || !DUNGEONS.some(d => d.id === value.dungeonId)) return;
  if (value.repeatRemaining !== undefined && (!Number.isInteger(value.repeatRemaining) ||
    Number(value.repeatRemaining) < 0 || Number(value.repeatRemaining) > 19)) return;
  if (value.mirrorBait !== undefined && value.mirrorBait !== true) return;
  if (value.staminaSpent !== undefined && (!Number.isSafeInteger(value.staminaSpent) || Number(value.staminaSpent) < 0 || Number(value.staminaSpent) > 100)) return;
  if (value.regionChallenge !== undefined && (!record(value.regionChallenge) ||
    !finite(value.regionChallenge.regionOrder) || typeof value.regionChallenge.nodeId !== 'string' ||
    !finite(value.regionChallenge.waveIndex) || typeof value.regionChallenge.finale !== 'boolean')) return;
  if (record(value.regionChallenge) && (
    value.regionChallenge.dangerLevel !== undefined && (!Number.isInteger(value.regionChallenge.dangerLevel) ||
      Number(value.regionChallenge.dangerLevel) < 0 || Number(value.regionChallenge.dangerLevel) > REGION_DANGER_MAX) ||
    value.regionChallenge.encounterId !== undefined && typeof value.regionChallenge.encounterId !== 'string')) return;
  const battle = value.battle;
  if (value.dungeonId === 'tower' && (value.source !== 'dungeon' || !Number.isSafeInteger(value.towerFloor) ||
    Number(value.towerFloor) < 1 || Number(value.towerFloor) >= Number.MAX_SAFE_INTEGER || !record(battle) || battle.towerFloor !== value.towerFloor)) return;
  if (!record(battle) || !finite(battle.turn) || !finite(battle.maxTurns) ||
    typeof battle.encounterId !== 'string' || !Array.isArray(battle.events) ||
    !Array.isArray(battle.log) || !Array.isArray(battle.actedUids) ||
    !['ongoing', 'won', 'lost'].includes(String(battle.status)) ||
    !battle.events.every(event => record(event) && typeof event.code === 'string' && finite(event.turn) && record(event.payload)) ||
    !battle.log.every(line => typeof line === 'string') ||
    !battle.actedUids.every(uid => typeof uid === 'string') ||
    !optionalStringArray(battle.encounterModifierIds) || !optionalStringArray(battle.formationResonanceIds)) return;
  if (battle.enemySquad !== undefined && (!record(battle.enemySquad) ||
    !['normal','hard','hell','rift'].includes(String(battle.enemySquad.tier)) ||
    (battle.enemySquad.budget !== undefined && !finite(battle.enemySquad.budget)))) return;
  for (const side of [battle.player, battle.enemy]) {
    if (!record(side) || !Array.isArray(side.units) || side.units.length > 9) return;
    for (const unit of side.units) {
      if (!record(unit) || typeof unit.uid !== 'string' || typeof unit.name !== 'string' ||
        !validTraitArts(unit.traitArts) || (unit.shadeOf && unit.traitArts !== undefined) ||
        !finite(unit.hp) || !finite(unit.maxHp) || !finite(unit.qi) ||
        !finite(unit.spd) || !finite(unit.maxQi) || !finite(unit.atk) || !finite(unit.def) ||
        !finite(unit.res) || !finite(unit.shield) || !Array.isArray(unit.statuses) ||
        !unit.statuses.every(status => record(status) && typeof status.statusId === 'string' && finite(status.remaining)) ||
        (unit.conditionAffixes !== undefined && (!Array.isArray(unit.conditionAffixes) || !unit.conditionAffixes.every(condition => record(condition) && finite(condition.value)))) ||
        (unit.effectAffixIds !== undefined && (!Array.isArray(unit.effectAffixIds) || !unit.effectAffixIds.every(id => typeof id === 'string'))) ||
        (unit.effectRolls !== undefined && (!record(unit.effectRolls) ||
          !Object.values(unit.effectRolls).every(value => Number.isInteger(value) && finite(value)))) ||
        !validSkill(unit.skill)) return;
    }
  }
  if (value.phase === 'running' && battle.status !== 'ongoing') return;
  if (value.phase === 'settled') {
    const settlement = value.settlement;
    if (battle.status === 'ongoing' || !record(settlement) ||
      (settlement.wildId !== undefined && !wildIds.some(id => id === settlement.wildId)) ||
      (settlement.learnedTwists !== undefined && !validTwists(settlement.learnedTwists)) ||
      (settlement.learnedTraits !== undefined && (!Array.isArray(settlement.learnedTraits) ||
        !settlement.learnedTraits.every(id => wildIds.includes(id)))) ||
      !Array.isArray(settlement.bonusEquipment) || !Array.isArray(settlement.partyExpRows) ||
      !Array.isArray(settlement.materialDrops) || !Array.isArray(settlement.lines) ||
      !finite(settlement.gold) || !finite(settlement.characterExpPerMember) ||
      !settlement.bonusEquipment.every(validEquipment) ||
      (settlement.equipment != null && !validEquipment(settlement.equipment)) ||
      !settlement.lines.every(line => typeof line === 'string') ||
      !settlement.partyExpRows.every(row => record(row) && typeof row.templateId === 'string' && finite(row.expGained)) ||
      !settlement.materialDrops.every(row => record(row) && typeof row.itemId === 'string' && finite(row.amount))) return;
  }
  let session = value as unknown as BattleSession;
  if (session.battle.mixed?.version === 2 && (!validGeneratedHunt(session.battle.mixed, session.dungeonId) ||
    session.source !== 'dungeon' || session.battle.mixed.id !== session.battle.encounterId)) return;
  if (session.ruleTrials !== undefined && (!Array.isArray(session.ruleTrials) || session.ruleTrials.length > 20 ||
    !session.ruleTrials.every(t => (t?.mixed?.version === 1 && Array.isArray(t.mixed.enemies) ||
      validGeneratedHunt(t?.mixed, session.dungeonId)) &&
      Array.isArray(t.modifiers) && record(t.formation) && record(t.roster) && Array.isArray(t.inventory) &&
      t.inventory.every(validEquipment) && finite(t.seed) && finite(t.wins)))) {
    session = { ...session, ruleTrials: undefined };
  }
  if (battle.shadowRules !== undefined && battle.shadowRules !== 1 &&
      battle.shadowRules !== 2 && battle.shadowRules !== 3) return;
  if (!validMirror(session)) return;
  const field=session.battle.field;
  if (session.huntMutation !== undefined) {
    const def = huntMutation(session.huntMutation);
    const gear = def && getGearDungeon(def.dungeonId);
    const target = def && mutationTarget(session.battle, session.huntMutation);
    if (!def || !gear || !target || gear.id !== session.dungeonId || session.source !== 'dungeon' ||
      !session.staminaSpent || session.scavenge || session.mirror || session.challenge || session.mirrorBait ||
      field || session.battle.wild || session.battle.mixed?.version === 1 || !gearHasEncounter(gear.encounterPool, session.battle.encounterId) ||
      !target.traitArts?.includes(def.art) ||
      session.battle.enemy.units.some(unit => unit.uid !== target.uid && unit.traitArts?.includes(def.art))) return;
  }
  if (field !== undefined && (!record(field) || !variantIds.includes(field.key) ||
    VARIANTS[field.key].source!==session.dungeonId || session.source!=='dungeon' || !session.staminaSpent ||
    session.scavenge || session.mirror || session.master || session.mirrorBait || session.battle.wild ||
    !session.battle.enemy.units.some(u=>!u.shadeOf && u.uid===field.leader) ||
    ![0,1,2].includes(field.front) || (field.triggered!==undefined && field.triggered!==true))) return;
  if (session.challenge!==undefined || session.master!==undefined) {
    if(session.challenge!==true || !validDisciple(session.master) || session.source!=='dungeon' || session.dungeonId!==TWIN.source ||
      session.repeatRemaining || session.scavenge || !session.staminaSpent || !session.battle.shadowRules || session.battle.wild) return;
  }
  if (session.mirrorBait !== undefined && (session.mirrorBait !== true || session.source !== 'dungeon' ||
    session.scavenge || session.mirror || session.challenge || getGearDungeon(session.dungeonId)?.tier !== 'normal' ||
    !session.battle.enemy.units.some(unit => unit.weaponSpiritOf))) return;
  if (session.mirrorOffers !== undefined && (!Array.isArray(session.mirrorOffers) ||
    session.mirrorOffers.length > 20 || !session.mirrorOffers.every(offer =>
      record(offer) && typeof offer.originalId === 'string' && validEquipment(offer.alternative) &&
      offer.alternative.id.startsWith('mirror_')))) {
    session = { ...session, mirrorOffers: undefined };
  }
  if (session.mirrorSwaps !== undefined && (!Number.isInteger(session.mirrorSwaps) ||
    session.mirrorSwaps < 0 || session.mirrorSwaps > 20)) session = { ...session, mirrorSwaps: undefined };
  const twin = session.battle.twin;
  const variant = session.battle.variant;
  const wild = session.battle.wild;
  if (wild !== undefined && (!record(wild) || !wildIds.includes(wild.id) ||
    !Number.isSafeInteger(wild.seed) || wild.seed < 0 || wild.seed > 0xffffffff ||
    session.source !== 'dungeon' || session.scavenge || !session.staminaSpent ||
    getGearDungeon(session.dungeonId)?.tier !== 'normal' || variant || twin?.kind === 'discover' ||
    !session.battle.enemy.units.some(u => u.uid === wild.enemyUid))) return;
  if (variant !== undefined && (!record(variant) || !variantIds.includes(variant.id) ||
    session.source !== 'dungeon' || session.scavenge || VARIANTS[variant.id].source !== session.dungeonId ||
    !session.battle.enemy.units.some(u => u.uid === variant.enemyUid))) return;
  const multi = session.battle.twins;
  if (multi !== undefined && (twin !== undefined || !Array.isArray(multi) || multi.length < 2 || multi.length > MAX_PARTY_SIZE * 2 ||
    multi.some(t=>!record(t) || !['person','chest'].includes(t.kind) || typeof t.actorUid !== 'string' ||
      !session.battle.player.units.some(u=>!u.shadeOf && u.uid===t.actorUid)) ||
    new Set(multi.map(t=>`${t.kind}:${t.actorUid}`)).size !== multi.length)) return;
  const links = multi ?? (twin === undefined ? [] : [twin]);
  if (links.some(twin => !record(twin) || session.source !== 'dungeon' ||
    !supportsHuntTraits(session.dungeonId, session.scavenge) ||
    (twin.kind === 'discover'
      ? session.dungeonId !== TWIN.source || !session.battle.enemy.units.some(u => u.uid === twin.enemyUid)
      : !['person', 'chest'].includes(twin.kind) || (twin.trait !== undefined && !variantIds.includes(twin.trait)) ||
        (twin.artKey !== undefined && (!isLinkedArt(twin.artKey) || ARTS[twin.artKey].slot !== twin.kind ||
          ARTS[twin.artKey].trait !== (twin.trait ?? 'twin') ||
          (twin.artKey === 'poison') !== ('poisonMedic' in twin && twin.poisonMedic === true))) ||
        !session.battle.player.units.some(u => u.uid === twin.actorUid) ||
        ('poisonMedic' in twin && twin.poisonMedic !== undefined && (twin.kind !== 'person' || twin.poisonMedic !== true || twin.trait !== 'regen' ||
          twin.amount !== undefined || !session.battle.player.units.some(u => u.uid === twin.actorUid && canPracticePoisonMedicine(u)) ||
          (twin.targetUid !== undefined && !session.battle.enemy.units.some(u => u.uid === twin.targetUid)))) ||
        (twin.folded !== undefined && (twin.folded !== true || twin.trait !== undefined)) ||
        (twin.kind === 'person' && twin.assistUid !== undefined && (twin.trait !== undefined ||
          !session.battle.player.units.some(u => u.uid === twin.assistUid && u.uid !== twin.actorUid && u.skill.tags.includes('pierce')))) ||
        (twin.kind === 'chest' && twin.guardUsed !== undefined && (twin.guardUsed !== true || twin.trait !== undefined)) ||
        (twin.kind === 'chest' && twin.guardBleed !== undefined && (twin.trait !== undefined ||
          (twin.guardBleed !== 'ready' && twin.guardBleed !== 'pending') ||
          (twin.guardBleed === 'pending') !== (twin.guardUsed === true) ||
          !session.battle.player.units.some(u => u.uid === twin.targetUid && u.uid !== twin.actorUid))) ||
        (twin.amount !== undefined && (!finite(twin.amount) || twin.amount < 0 || typeof twin.targetUid !== 'string'))))) return;
  if (session.scavenge !== undefined && (session.scavenge !== true || session.source !== 'dungeon' ||
    session.staminaSpent !== 0 || getGearDungeon(session.dungeonId)?.tier !== 'normal')) return;
  if (session.huntBatch !== undefined && (session.source !== 'dungeon' || !isGearDungeonId(session.dungeonId) ||
    !validBatch(session.huntBatch))) return { ...session, huntBatch: undefined };
  return session;
}

export function startBattleSession(
  player: PlayerState,
  battle: BattleState,
  context: Pick<BattleSession, 'id' | 'source' | 'dungeonId' | 'returnTo' | 'scavenge' | 'repeatRemaining' | 'mirror' | 'mirrorBait' | 'challenge' | 'huntMutation'>,
): { ok: boolean; state: PlayerState; message: string } {
  if (player.battleSession?.phase === 'running') {
    return { ok: false, state: player, message: '上一场战斗尚未结束，请先继续。' };
  }
  if (context.repeatRemaining !== undefined && (!Number.isInteger(context.repeatRemaining) || context.repeatRemaining < 0 || context.repeatRemaining > 19)) {
    return { ok: false, state: player, message: '连刷场数无效。' };
  }
  if (battle.status !== 'ongoing' || Object.keys(player.formation).length === 0 || buildPlayerParty(player).length === 0 ||
    !DUNGEONS.some(d => d.id === context.dungeonId) || getDungeon(context.dungeonId).runMode !== 'battle') {
    return { ok: false, state: player, message: '战斗配置无效或阵上无人，请先布阵。' };
  }
  if (context.dungeonId === 'tower' && (context.source !== 'dungeon' ||
    battle.towerFloor !== getTowerFloor(player) || battle.encounterId !== towerStage(getTowerFloor(player)).encounterId)) {
    return { ok: false, state: player, message: '塔层已变化，请重新准备当前层。' };
  }
  const region = context.source === 'chapter' && player.regionChallenge ? activeRegionChallenge(player) : null;
  if (context.source === 'chapter' && player.regionChallenge && (!region || region.encounterId !== battle.encounterId)) {
    return { ok: false, state: player, message: '地区或遭遇已变化，请重新选择挑战。' };
  }
  const previous = player.battleSession;
  if (battle.mixed) {
    const expected = battle.mixed.version === 2
      ? huntOpening(player, context.dungeonId, {...context,scavenge:false}).mixed : mixedHunt(player, context.dungeonId);
    if (!sameMixedHunt(battle.mixed, expected) || context.source !== 'dungeon' || context.scavenge || context.mirror ||
      context.challenge || battle.encounterId !== expected?.id) {
      return { ok:false, state:player, message:'敌阵已更新，请重新布阵。' };
    }
  }
  if(context.challenge!==undefined && (context.challenge!==true || context.source!=='dungeon' || context.dungeonId!==TWIN.source ||
    context.scavenge || context.repeatRemaining || previous?.repeatRemaining || !validDisciple(player.twin?.disciple) ||
    !gearHasEncounter(getGearDungeon(TWIN.source)!.encounterPool,battle.encounterId) || !isContentUnlocked(player,'dungeon',TWIN.source))) {
    return {ok:false,state:player,message:'请先在普通盾鸣廊教招，首领仅可单场挑战。'};
  }
  const continuing = previous?.phase === 'settled' && previous.battle.status === 'won' &&
    previous.source === context.source && previous.dungeonId === context.dungeonId && (previous.repeatRemaining ?? 0) > 0 &&
    context.repeatRemaining === previous.repeatRemaining! - 1;
  if (continuing && (previous.scavenge !== context.scavenge || previous.mirror !== context.mirror ||
    previous.huntMutation !== context.huntMutation)) {
    return { ok: false, state: player, message: '连刷途中不能切换收益，请重新开战。' };
  }
  const field = context.source==='dungeon' && !context.scavenge ? activeField(player,context.dungeonId) : undefined;
  const mutation = allowsHuntMutation(player, context.dungeonId, context);
  if (context.huntMutation !== undefined) {
    const def = huntMutation(context.huntMutation);
    const gear = def && getGearDungeon(def.dungeonId);
    const expected = huntOpening(player, context.dungeonId, context).mixed;
    if (!mutation || !def || !gear || context.source !== 'dungeon' || battle.wild || (expected && !battle.mixed) ||
      !isContentUnlocked(player, 'dungeon', gear.id) || !gearHasEncounter(gear.encounterPool, battle.encounterId) ||
      !mutationTarget(battle, context.huntMutation) ||
      battle.enemy.units.some(unit => unit.traitArts?.includes(def.art))) {
      return { ok: false, state: player, message: '异变仅可在对应副本单独开启，请重新布阵。' };
    }
  }
  if (battle.field || (continuing && previous.battle.field?.key!==field) ||
    (field && (!isContentUnlocked(player,'dungeon',context.dungeonId) ||
      !gearHasEncounter(getGearDungeon(context.dungeonId)!.encounterPool,battle.encounterId)))) {
    return {ok:false,state:player,message:'副本环境已变更，请重新布阵。'};
  }
  const retry = context.source === 'dungeon' && (mutation || isStandardHunt(player, context.dungeonId, context))
    ? readHuntRetry(player, context.dungeonId, context.huntMutation) : undefined;
  if (retry && (battle.encounterId !== retry.encounterId ||
    (retry.generated !== undefined && !sameMixedHunt(battle.mixed, retry.generated)) ||
    (battle.encounterModifierIds ?? []).length !== retry.modifiers.length ||
    retry.modifiers.some((id, i) => battle.encounterModifierIds?.[i] !== id))) {
    return { ok: false, state: player, message: '原敌阵仍在，请重新准备重战。' };
  }
  if (context.mirrorBait !== undefined && (context.mirrorBait !== true || field || continuing || context.source !== 'dungeon' ||
    context.scavenge || context.mirror || context.challenge || getGearDungeon(context.dungeonId)?.tier !== 'normal' ||
    !player.mirrorBait || !isContentUnlocked(player, 'dungeon', context.dungeonId))) {
    return { ok: false, state: player, message: '镜饵仅可用于下一场普通猎装，且不能与镜界或连刷叠加。' };
  }
  const battleSnapshot = structuredClone(battle);
  if (context.mirrorBait) {
    prepareEnemyWeaponSpirit(player, battleSnapshot);
    if (!battleSnapshot.enemy.units.some(unit => unit.weaponSpiritOf)) {
      return { ok: false, state: player, message: '当前敌阵没有可容纳镜铸剑灵的位置，镜饵已保留。' };
    }
  }
  if (context.mirror !== undefined && (context.mirror !== true || !knowsTwin(player) || context.scavenge ||
    context.source !== 'dungeon' || context.dungeonId !== TWIN.source ||
    !gearHasEncounter(getGearDungeon(TWIN.source)!.encounterPool,battle.encounterId) ||
    !isContentUnlocked(player, 'dungeon', TWIN.source))) {
    return { ok: false, state: player, message: '领悟双生后，仅普通盾鸣廊可开启异变。' };
  }
  if (context.scavenge !== undefined) {
    const gear = getGearDungeon(context.dungeonId);
    if (context.scavenge !== true || context.source !== 'dungeon' || gear?.tier !== 'normal' ||
      !gearHasEncounter(gear.encounterPool,battle.encounterId) || !isContentUnlocked(player, 'dungeon', gear.id)) {
      return { ok: false, state: player, message: '仅已开放的普通猎装副本可拾遗。' };
    }
    if (!continuing && !canScavenge(player, gear.id)) {
      return { ok: false, state: player, message: '体力已恢复，本次未扣费。请确认常规猎装后再开打。' };
    }
  }
  const cost = context.scavenge ? 0 : context.source === 'dungeon' ? staminaCostForDungeon(context.dungeonId)
    : region ? regionChallengeDetails(player, region).stamina : 0;
  const spend = cost > 0
    ? trySpendStamina(player, cost)
    : { ok: true, state: player, message: '' };
  if (!spend.ok) return spend;
  const huntBatch = context.source === 'dungeon' && isGearDungeonId(context.dungeonId)
    ? (continuing ? previous.huntBatch : undefined) ?? ((context.repeatRemaining ?? 0) > 0 ? emptyBatch() : undefined)
    : undefined;
  const session: BattleSession = {
    schema: 1, ...context, phase: 'running', seed: player.seed,
    lootSeed: context.source === 'dungeon' ? dungeonLootSeed(player,context.dungeonId) : undefined,
    master: context.challenge ? structuredClone(player.twin!.disciple) : undefined,
    huntBatch,
    ruleTrials: continuing ? previous.ruleTrials : undefined,
    mirrorOffers: continuing ? previous.mirrorOffers : undefined,
    staminaSpent: cost,
    regionChallenge: context.source === 'chapter' ? player.regionChallenge : undefined,
    battle: battleSnapshot,
    towerFloor: context.dungeonId === 'tower' ? getTowerFloor(player) : undefined,
  };
  const gear = context.source === 'dungeon' && getGearDungeon(context.dungeonId);
  if (cost > 0 && gear && gearHasEncounter(gear.encounterPool,battle.encounterId)) {
    if (continuing && context.mirror && !previous.battle.shadowRules) prepareMirror(player,session.battle);
    else prepareHuntTraits(player, session.battle, gear.id, context.mirror, session.master, context.mirrorBait, context.huntMutation);
  }
  const consumed = context.mirrorBait ? clearMirrorBait(spend.state) : spend.state;
  return { ok: true, state: { ...consumed, battleSession: session }, message: '战斗已记录。' };
}

export function checkpointBattleSession(player: PlayerState, battle: BattleState, id: string): PlayerState {
  const session = player.battleSession;
  if (!session || session.id !== id || session.phase !== 'running' || battle.status !== 'ongoing') return player;
  return { ...player, battleSession: { ...session, battle: structuredClone(battle) } };
}

/** 唯一奖励入口：结算与已完成标记一起返回，重复调用返回原状态，不再执行奖励生成。 */
export function settleBattleSession(player: PlayerState, battle: BattleState, id: string): {
  state: PlayerState; applied: boolean; clearedChapter: boolean;
} {
  const session = player.battleSession;
  if (!session || session.id !== id || session.phase !== 'running' || battle.status === 'ongoing' ||
    battle.encounterId !== session.battle.encounterId ||
    session.dungeonId === 'tower' && battle.towerFloor !== session.towerFloor) {
    return { state: player, applied: false, clearedChapter: false };
  }
  const base: PlayerState = { ...player, regionChallenge: session.source === 'chapter' ? session.regionChallenge : player.regionChallenge };
  let state: PlayerState = base;
  let settlement = { ...EMPTY_SETTLEMENT, source: session.source };
  let clearedChapter = false;
  let mirrorOffers = session.mirrorOffers;
  let ruleTrials = session.ruleTrials;
  const mixed = session.battle.mixed;
  const ordinary = mixed && session.source === 'dungeon' && mixed.dungeonId === session.dungeonId &&
      !session.master && !session.mirror && !session.scavenge && !session.huntMutation && !!session.staminaSpent;
  // 可选玩法不借普通败局锁定的混编种子反复获得同一个应弦掉落机会。
  const ruleRoute = ordinary && (!(session.mirrorBait || session.battle.field) || player.huntRetries?.[session.dungeonId] === undefined);
  if (battle.status === 'won' && session.dungeonId === 'tower') {
    const reward = grantTowerVictory(base, session.towerFloor!);
    if (!reward) return { state: player, applied: false, clearedChapter: false };
    state = reward.state;
    settlement = buildBattleSettlement({ source: 'dungeon', before: base, after: state,
      characterExpPerMember: reward.perMember, partyExpRows: reward.partyRows,
      lines: [`第${reward.clearedFloor}层已突破，下一层开放。`,
        reward.milestone ? '守关首通寻访缘分已到账（每满100自动凝帖）；复修可继续获得修为与培元丹。' : '修为可用于境界突破；已通层可随时复修补给。'] });
  } else if (battle.status === 'won' && session.source === 'dungeon') {
    const reward = grantDungeonReward(base, session.dungeonId, session.scavenge,
      Boolean(session.mirror && session.battle.mirrorUid && session.staminaSpent),
      session.master ? rollLegacy(session.master,session.seed,player.wins) : undefined,
      ruleRoute && mixed.archer && session.battle.enemy.units.some(u => !u.shadeOf && u.slot === mixed.archer &&
        u.ruleId === 'return_arrow') ? mixed.seed : undefined, battle, Boolean(session.mirrorBait), session.lootSeed, session.huntMutation);
    if (reward.mirrorAlternative && reward.loot) {
      mirrorOffers = [...(mirrorOffers ?? []), { originalId: reward.loot.id, alternative: reward.mirrorAlternative }];
    }
    state = reward.state;
    if (!session.scavenge && (session.staminaSpent ?? 0) > 0 && isGearDungeonId(session.dungeonId)) {
      state = grantHuntSupplies(state);
    }
    settlement = buildBattleSettlement({
      source: 'dungeon', before: base, after: state, equipment: reward.loot,
      bonusEquipment: reward.bonusLoot, characterExpPerMember: reward.characterExpPerMember,
      partyExpRows: reward.partyExpRows,
      lines: [reward.fortuneLootHint, !reward.loot ? '本局未出装备，再试一把。' : ''].filter(Boolean) as string[],
    });
    if (session.battle.field && battle.field?.triggered && battle.field.key===session.battle.field.key &&
      !battle.enemy.units.some(u=>!u.shadeOf && !u.dead && u.hp>0) && settlement.equipment) {
      const item=structuredClone(settlement.equipment);
      if (improveFieldDrop(item,session.battle.field.key,session.seed ^ Math.imul(player.wins,997))) {
        state = { ...state, inventory: state.inventory.map(i=>i.id===item.id ? item : i) };
        settlement = { ...settlement, equipment:item, fieldUpgrades:1 };
      }
    }
    if (session.mirrorBait) settlement = { ...settlement, lines: [...settlement.lines,
      reward.mirrorBaitDrop ? '镜饵回响：额外装备判定成功。' : '镜饵回响：本次未触发额外装备。'] };
    const id = session.dungeonId;
    if (!session.scavenge && (session.staminaSpent ?? 0) > 0 && id !== TWIN.source && huntClue(state, id)) {
      state = { ...state, seenHuntStories: [...(state.seenHuntStories ?? []), id] };
      settlement = { ...settlement, huntStoryId: id };
    }
  } else if (battle.status === 'won') {
    const isRepeatZeroStaminaAscension = Boolean(
      session.regionChallenge?.finale &&
        (session.regionChallenge.dangerLevel ?? 0) === 0 &&
        (session.staminaSpent ?? 0) === 0 &&
        worldView(base).clearedRegions.includes(session.regionChallenge.regionOrder),
    );
    const regional = session.regionChallenge
      ? resolveRegionChallengeWin(base, { repeatZeroYield: isRepeatZeroStaminaAscension })
      : null;
    if (session.regionChallenge && !regional) return { state: player, applied: false, clearedChapter: false };
    const result = session.regionChallenge
      ? regional ? { ok: true as const, ...regional } : null
      : resolveChapterBattleAfterWin(base);
    if (result?.ok) {
      state = result.state;
      settlement = result.settlement;
      clearedChapter = Boolean(result.clearedChapter);
      if (!session.regionChallenge) state = reconcileLegacyChapterClear(state);
    }
  } else if (session.source === 'chapter') {
    state = chapterBattleAfterDefeat(base);
  }
  if (!session.scavenge && battle.status === 'won' && (session.source === 'dungeon' || (session.regionChallenge?.dangerLevel ?? 0) > 0)) {
    const gained = grantRecruitChallengeProgress(state, session.staminaSpent ?? 0);
    state = gained.state;
    if ((session.staminaSpent ?? 0) > 0) settlement = { ...settlement, ticket: settlement.ticket + gained.tickets,
      lines: [...settlement.lines, gained.tickets
        ? `挑战积累：寻访帖 +${gained.tickets}，余下 ${recruitProgress(state)}/60。`
        : `挑战招募 ${recruitProgress(state)}/60 · 满60点获得寻访帖。`] };
  }
  const gear = session.source === 'dungeon' && getGearDungeon(session.dungeonId);
  if (gear && gear.tier === 'normal') {
    const won = battle.status === 'won';
    if (!session.scavenge && (session.staminaSpent ?? 0) > 0 && gearHasEncounter(gear.encounterPool,battle.encounterId)) {
      if(won && idForTraining(gear.id,session)) {
        state=session.master ? {...state,twin:{...state.twin,disciple:undefined}} : observe(state,battle);
      }
      if (!session.mirror && !session.master && !session.battle.field && !session.huntMutation) {
        ({ state, receipt: settlement } = settleWild(state, session.battle, won, settlement));
      } else if (won && session.battle.mirrorUid && knowsTwin(player)) {
        // 两件候选共用一次异纹判定，换取镜像不丢失也不重抽。
        const seed = session.seed ^ Math.imul(player.wins, 997) ^ 0x7d55e128;
        const reward = wildRewards(seed);
        ({ state, receipt: settlement } = settleWild(state, session.battle, won, settlement, reward));
        if (reward.gear && settlement.equipment) {
          mirrorOffers = mirrorOffers?.map(offer => offer.originalId === settlement.equipment?.id
            ? { ...offer, alternative: imprint(offer.alternative, 'twin', reward.roll) } : offer);
        }
      }
    }
    if (won) state = { ...state, lastHuntId: session.dungeonId };
  }
  const standard = gear && !!session.staminaSpent && !session.master && !session.challenge &&
    !session.mirror && !session.mirrorBait && !session.scavenge && !session.battle.field && !session.huntMutation &&
    gearHasEncounter(gear.encounterPool, session.battle.encounterId);
  if (standard || session.huntMutation) {
    const id = huntRosterKey(session.dungeonId, session.huntMutation);
    const retries = { ...state.huntRetries };
    const initial = session.battle;
    if (battle.status === 'won') delete retries[id];
    else retries[id] = {
      encounterId: initial.encounterId,
      modifiers: initial.encounterModifierIds ?? [],
      wild: initial.wild ? { id: initial.wild.id, seed: initial.wild.seed } : null,
      ...(mixed?.version === 2 && { generated: mixed }),
    };
    state = { ...state, huntRetries: retries };
  }
  const rosterSeed = session.huntMutation
    ? mixed?.seed ?? huntRosterSeed(player,session.dungeonId,session.huntMutation)
    : ordinary ? mixed.seed : standard && !mixed ? huntRosterSeed(player,session.dungeonId) : undefined;
  if (rosterSeed !== undefined && battle.status === 'won') {
    const id = session.dungeonId;
    // 可选模式不顶掉待重试的原阵。胜过原阵后才换它的游标。
    if (standard || session.huntMutation || player.huntRetries?.[id] === undefined) {
      const key = huntRosterKey(id, session.huntMutation);
      state = { ...state, huntSeeds:{ ...state.huntSeeds, [key]:(rosterSeed + 0x9e3779b9) >>> 0 } };
    }
    const item = [settlement.equipment,...settlement.bonusEquipment].find(i=>i?.ruleId === 'return_arrow');
    if (mixed && item) ruleTrials = [...ruleTrials ?? [],captureTrial(player,session,item)];
  }
  if (session.mirror && battle.status === 'lost' && state.twin) {
    state = { ...state, twin: { ...state.twin, mirrorLosses: ((state.twin.mirrorLosses ?? 0) + 1) >>> 0 } };
  }
  if (session.mirrorBait) {
    settlement = { ...settlement, lines: [...settlement.lines, battle.status === 'won'
      ? '镜饵引出的镜铸剑灵已击破。'
      : '镜饵已消耗，镜铸剑灵随战败撤离。'] };
  }
  const isRepeatZeroAscension = Boolean(
    session.regionChallenge?.finale &&
      (session.regionChallenge.dangerLevel ?? 0) === 0 &&
      (session.staminaSpent ?? 0) === 0 &&
      worldView(base).clearedRegions.includes(session.regionChallenge.regionOrder),
  );
  if (battle.status === 'won' && !session.scavenge && !isRepeatZeroAscension) {
    ({ state, settlement } = settleDaoProgress(state, battle, settlement));
  }
  if (state.daoOpen?.bossKeyBuffReady) {
    state = { ...state, daoOpen: { ...normalizeDaoOpen(state.daoOpen), bossKeyBuffReady: false } };
  }
  const settledPlayer: PlayerState = {
    ...state,
    battleSession: {
      ...session,
      phase: 'settled',
      battle: structuredClone(battle),
      settlement,
      mirrorOffers,
      ruleTrials,
      repeatRemaining: battle.status === 'lost' ? 0 : session.repeatRemaining,
      huntBatch: session.huntBatch && battle.status === 'won' ? addHuntWin(session.huntBatch, settlement) : session.huntBatch,
    },
  };
  const hookedState = runBattleSettledHooks({
    before: player,
    after: settledPlayer,
    battle,
  });
  return {
    applied: true,
    clearedChapter,
    state: hookedState,
  };
}

/**
 * 旧章节战斗会话（没有地区挑战记录）通关时，章节进度与新世界记录必须保持一致。
 * 正常入口已不存在这种会话；这里只保证旧存档遗留的会话结算后不会分叉。
 */
function reconcileLegacyChapterClear(state: PlayerState): PlayerState {
  if (!state.worldProgress) return state;
  const view = worldView(state);
  const clearedRegions = [...new Set([...view.clearedRegions, state.chapterCleared ?? 0])]
    .filter(order => WORLD_REGIONS.some(region => region.order === order)).sort((a, b) => a - b);
  if (clearedRegions.length === view.clearedRegions.length) return state;
  return syncRealityMilestones({ ...state, worldProgress: { ...view, clearedRegions } });
}

export function clearBattleSession(player: PlayerState): PlayerState {
  if (!player.battleSession) return player;
  const { battleSession: _session, ...rest } = player;
  return rest;
}

function idForTraining(id:string,session:BattleSession) {
  return id===TWIN.source && !session.mirrorBait && !!session.battle.shadowRules;
}
