import { gearDungeonBattlePressure } from '../chapter/powerSpine.js';
import { isContentUnlocked } from '../chapter/progress.js';
import { getTemplate } from '../character/templates.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { ENCOUNTERS, gearHasEncounter } from '../dungeon/encounters.js';
import { HUNT_ROSTERS } from '../dungeon/huntRosterCatalog.js';
import { gearSquadOptions, getGearDungeon, supportsHuntTraits } from '../dungeon/gearDungeons.js';
import { equipItem } from '../equipment/equipment.js';
import { createEquipmentFitReader } from '../equipment/fitPreview.js';
import { trialGearEffect } from '../equipment/advancedGear.js';
import { canWearEquipment, unavailableEquipment } from '../equipment/wear.js';
import { buildPlayerParty } from '../formation/formation.js';
import type { BattleState, Equipment, PlayerState } from '../shared/types.js';
import { LEGACIES } from '../traits/shadows.js';
import { huntOpening, prepareHuntTraits } from './huntOpening.js';
import { compareRuleTrial } from './ruleTrial.js';
import { huntMutation, huntMutationTrialEffects, type HuntMutationId } from '../dungeon/huntMutation.js';
import { OPENING_TECHNIQUES } from '../equipment/openingTechnique.js';

export const BAG_TRIAL_LIMIT = 30;

export function bagTrialEffect(item: Equipment, dungeonId?: string, mutation?: HuntMutationId) {
  const antiheal = OPENING_TECHNIQUES.antiheal;
  if (item.effectAffixId === antiheal.effectId &&
    (dungeonId === antiheal.target || huntMutationTrialEffects(mutation).includes(antiheal.effectId) ||
      HUNT_ROSTERS.some(config => config.dungeonId === dungeonId && config.mutation === mutation &&
      config.members.some(member => member.moves.some(move => move.grade === 'heal'))))) {
    return { effectId: antiheal.effectId, hint: '伤害技能命中有机会施加禁疗；对医士正在治疗的目标使用才能拦截。' };
  }
  if (item.effectAffixId === OPENING_TECHNIQUES.purge.effectId && huntMutationTrialEffects(mutation).includes(item.effectAffixId)) {
    return { effectId: item.effectAffixId, hint: '命中时驱散护盾，可用来拆主医的回春盾。' };
  }
  return trialGearEffect(item.effectAffixId);
}

export function bagTrialGroup(item: Equipment, dungeonId: string, mutation?: HuntMutationId) {
  if (item.slot === 'weapon' && item.ruleId === 'return_arrow') return `arrow:${item.arrowVariant ?? 'base'}`;
  if (item.slot === 'chest' && item.inheritance && Object.hasOwn(LEGACIES,item.inheritance) &&
    supportsHuntTraits(dungeonId)) return `legacy:${item.inheritance}`;
  if (bagTrialEffect(item, dungeonId, mutation)) return `gear:${item.effectAffixId}`;
}

/** 常规猎装与可重战异变的原始快照。 */
export function buildBagTrialOpening(player: PlayerState, dungeonId: string, encounterIndex: number, mutation?: HuntMutationId) {
  const gear = getGearDungeon(dungeonId);
  if (!gear || !isContentUnlocked(player, 'dungeon', dungeonId) ||
      !Number.isInteger(encounterIndex) || encounterIndex < 0 ||
      player.battleSession?.phase === 'running' || player.battleSession?.repeatRemaining ||
      (mutation && huntMutation(mutation)?.dungeonId !== dungeonId)) return;
  const {mixed, retryIndex, retryModifiers} = huntOpening(player,dungeonId,{scavenge:false,huntMutation:mutation});
  const encounter = ENCOUNTERS[(retryIndex ?? encounterIndex) % ENCOUNTERS.length];
  if (mixed?.version === 2 && (!encounter || !gearHasEncounter(gear.encounterPool, encounter.id))) return;
  const battle = createBattle(buildPlayerParty(player), player.seed + player.wins, retryIndex ?? encounterIndex, {
    pressure: gearDungeonBattlePressure(dungeonId), mixed, encounterModifierIds: retryModifiers,
    rollEncounterModifiers: true, ...gearSquadOptions(dungeonId),
  });
  if (!gearHasEncounter(gear.encounterPool, battle.encounterId) ||
      !battle.player.units.length) return;
  return battle;
}

/** 只读复演一次常规耗体猎装。已经完成战前准备，不可再次交给 startBattleSession。 */
export function buildHuntReplay(player: PlayerState, dungeonId: string, encounterIndex: number, mutation?: HuntMutationId) {
  const battle = buildBagTrialOpening(player, dungeonId, encounterIndex, mutation);
  if (battle) prepareHuntTraits(player, battle, dungeonId, false, undefined, false, mutation);
  return battle;
}

export function readBagTrialBattle(battle: BattleState) {
  const friendly = new Set(battle.player.units.map(unit => unit.uid));
  const events = battle.events.filter(event => friendly.has(String(event.payload.actorUid)));
  const enemies = battle.enemy.units.filter(u=>!u.shadeOf);
  const hp = enemies.reduce((sum,u)=>sum+(u.dead ? 0 : Math.max(0,u.hp)),0);
  const max = enemies.reduce((sum,u)=>sum+u.maxHp,0);
  return {
    won: battle.status === 'won', turns: battle.turn,
    timeout: battle.events.some(e=>e.code==='battle_end' && e.payload.reason==='timeout'),
    enemyHpPercent: max ? Math.min(100,Math.ceil(100*hp/max)) : 0,
    alive: battle.player.units.filter(u=>!u.shadeOf && !u.dead && u.hp>0).length,
    arrows: events.filter(event => event.code === 'follow_up' && event.payload.source === 'return_arrow').length,
    flows: events.filter(event => event.code === 'follow_up' && event.payload.source === 'overheal_flow').length,
  };
}

/** 只认试穿者自己的事件。合并遗箭仍是一次命中，不把总伤害归给其中一件装备。 */
export function trialEffectCount(battle: BattleState, target: string, item: Equipment, dungeonId?: string, mutation?: HuntMutationId) {
  const owner = battle.player.units.find(u=>!u.shadeOf && u.templateId===target);
  const gear = bagTrialEffect(item, dungeonId, mutation);
  const key = item.inheritance ?? item.ruleId ?? gear?.effectId;
  if (!owner || !key) return 0;
  return battle.events.filter(({code,payload:p})=>p.actorUid===owner.uid &&
    (p.source===key && !gear || p.art===key || Array.isArray(p.sources) && p.sources.includes(key) ||
      code==='equipment_proc' && p.effectId===key &&
        (key===OPENING_TECHNIQUES.antiheal.effectId || Number(p.amount)>0))).length;
}

/** 一次一件，只读试配。按变异及上阵伙伴轮流比较，避免大行囊长时间阻塞手机。 */
export function trialBagEquipment(player: PlayerState, dungeonId: string, encounterIndex: number, mutation?: HuntMutationId) {
  const opening = buildBagTrialOpening(player, dungeonId, encounterIndex, mutation);
  if (!opening) return;
  const retryIndex = huntOpening(player,dungeonId,{scavenge:false,huntMutation:mutation}).retryIndex ?? encounterIndex;
  function run(state: PlayerState) {
    const battle = createBattle(buildPlayerParty(state), state.seed + state.wins, retryIndex, {
      pressure: gearDungeonBattlePressure(dungeonId), mixed: opening!.mixed,
      encounterModifierIds: opening!.encounterModifierIds, ...gearSquadOptions(dungeonId),
    });
    prepareHuntTraits(state, battle, dungeonId, false, undefined, false, mutation);
    return runAutoBattle(battle, state.seed);
  }
  const before = readBagTrialBattle(run(player));
  type Candidate = { item: Equipment; target: string; powerDelta: number };
  const groups = new Map<string, Map<string,Candidate[]>>();
  for (const target of Object.keys(player.formation)) {
    if (!player.roster[target]?.owned || !getTemplate(target)) continue;
    const readFit = createEquipmentFitReader(player, target);
    const taken = unavailableEquipment(player,[target]);
    for (const item of player.inventory) {
      const key = bagTrialGroup(item,dungeonId,mutation);
      if (!key || taken.has(item.id) ||
          player.characterEquip?.[target]?.[item.slot] === item.id ||
          !canWearEquipment(item, player.roster[target]?.breakthroughTier ?? 0)) continue;
      if (!groups.has(key)) groups.set(key, new Map());
      const members=groups.get(key)!;
      if (!members.has(target)) members.set(target,[]);
      members.get(target)!.push({ item, target, powerDelta: readFit(item.id)?.powerDelta ?? 0 });
    }
  }
  // 同一持有者和变异先试面板较高的底材，仍允许负面板候选进入比较。
  const candidates: Candidate[][] = [];
  const effects = [...groups.values()].map(members=>[...members.values()]);
  // 每种效果轮换首位试穿者，满队超出上限时也能覆盖各个阵位。
  for (let i=0;i<Object.keys(player.formation).length;i++) {
    effects.forEach((members,offset)=>{
      if (i>=members.length) return;
      const group=members[(offset+i)%members.length]!;
      candidates.push(group.sort((a,b)=>b.powerDelta-a.powerDelta || a.item.id.localeCompare(b.item.id)));
    });
  }
  const eligible = candidates.reduce((n, group) => n + group.length, 0);
  const selected = [];
  for (let depth = 0; selected.length < Math.min(eligible, BAG_TRIAL_LIMIT); depth++) {
    for (const group of candidates) {
      if (selected.length >= BAG_TRIAL_LIMIT) break;
      if (group[depth]) selected.push(group[depth]!);
    }
  }
  const rows = selected.map(({item,target,powerDelta}) => {
    const end = run(equipItem(player, item.id, target));
    const after = readBagTrialBattle(end);
    return { itemId:item.id, target, powerDelta, after, triggers:trialEffectCount(end,target,item,dungeonId,mutation),
      verdict: compareRuleTrial(before, after) };
  });
  rows.sort((a, b) => Number(b.verdict.favorable) - Number(a.verdict.favorable) ||
    Number(b.after.won) - Number(a.after.won) ||
    (a.after.won && b.after.won ? a.after.turns - b.after.turns : 0) ||
    b.after.alive - a.after.alive ||
    b.powerDelta - a.powerDelta || a.itemId.localeCompare(b.itemId));
  return { before, rows, evaluated: rows.length, eligible };
}

export type BagTrialResult = NonNullable<ReturnType<typeof trialBagEquipment>>;
