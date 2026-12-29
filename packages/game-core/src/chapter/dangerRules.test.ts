import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSkill } from '../character/skills.js';
import { createBattle, stepBattle } from '../combat/combat.js';
import { DEFAULT_ENCOUNTER_MODIFIER_POOL, getEncounterModifier } from '../dungeon/encounterModifiers.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { settleBattleSession, startBattleSession } from '../session/battleSession.js';
import type { BattleEvent, BattleState, GridSlot, PlayerState, UnitRuntime } from '../shared/types.js';
import { DANGER_PRESSURE_MULT, regionDangerRules } from './dangerRules.js';
import { listRegionChallenges, selectRegionChallenge } from './region.js';
import { buildRegionBattle, regionChallengeDetails } from './regionBattle.js';
import { REGION_DANGER_MAX, WORLD_REGIONS, worldView } from './world.js';
import { mainlineStoryPressure } from './bands.js';

const seed = 123;

test('every region and tier has one position rule and one distinct build rule; ordinary pool unchanged', () => {
  const player = { ...createInitialPlayer(seed), worldProgress: undefined, chapterCleared: WORLD_REGIONS.length };
  const view = worldView(player);
  const ready = { ...player, worldProgress: { ...view, dangerClears: Object.fromEntries(
    WORLD_REGIONS.map(region => [region.order, REGION_DANGER_MAX])), } };
  const combinations = new Set<string>();
  for (const { order } of WORLD_REGIONS) {
    const localBuildRules = new Set<string>();
    for (let level = 1; level <= REGION_DANGER_MAX; level++) {
      const rules = regionDangerRules(order, level);
      assert.equal(rules.length, 2);
      const [row, build] = rules;
      assert.match(row!.id, /^danger_row_/);
      assert.doesNotMatch(build!.id, /^danger_row_/);
      localBuildRules.add(build!.label);
      combinations.add(rules.map(rule => rule.label).join('/'));
      for (const rule of rules) {
        assert.equal(rule.label, getEncounterModifier(rule.id)?.label);
        assert.ok(rule.effect && rule.counter);
      }
      const boss = listRegionChallenges(ready, order, level).find(choice => choice.finale)!;
      const selected = selectRegionChallenge(ready, boss.id)!;
      const details = regionChallengeDetails(ready, boss);
      const battle = buildRegionBattle(selected)!;
      assert.deepEqual(details.environmentIds, rules.map(rule => rule.id));
      assert.deepEqual(battle.encounterModifierIds, details.environmentIds);
      assert.equal(battle.encounterId, boss.encounterId);
      assert.equal(details.pressure, mainlineStoryPressure(order - 1, order) * DANGER_PRESSURE_MULT[level - 1]!);
      assert.equal(details.stamina, 8);
    }
    assert.equal(localBuildRules.size, 5);
  }
  assert.equal(combinations.size, 15);
  assert.deepEqual(DEFAULT_ENCOUNTER_MODIFIER_POOL, ['spirit_surge', 'frontline_pressure', 'qi_overflow']);
  assert.deepEqual(regionDangerRules(1, 0), []);
  assert.deepEqual(regionDangerRules(11, 1), []);
});

function duel(ids: string[], first: 'player' | 'enemy', slot: GridSlot = 2) {
  const hero = buildPlayerParty(createInitialPlayer(seed)).find(unit => unit.isHero)!;
  const battle = createBattle([hero], seed, 0, { encounterModifierIds: ids });
  const player = battle.player.units[0]!, enemy = battle.enemy.units[0]!;
  battle.enemy.units = [enemy];
  for (const unit of [player, enemy]) Object.assign(unit, {
    atk: 200, def: 5, res: 5, hp: 2000, maxHp: 2000, qi: 0, maxQi: 100,
    critRating: 0, dodge: 0, block: 0, shield: 0, statuses: [],
  } satisfies Partial<UnitRuntime>);
  player.slot = slot;
  (first === 'player' ? player : enemy).spd = 100;
  (first === 'player' ? enemy : player).spd = 1;
  return battle;
}

function eventAmount(battle: BattleState, code: BattleEvent['code'], field = 'amount') {
  const event = battle.events.find(entry => entry.code === code);
  assert.ok(event, code);
  return Number(event.payload[field]);
}

test('advancing a real attack only increases damage in the chosen player row; changing slot removes the extra damage', () => {
  for (const [row, slot, safeSlot] of [['front', 2, 5], ['mid', 5, 8], ['back', 8, 2]] as const) {
    const id = `danger_row_${row}_3`;
    const hit = (ids: string[], slot: GridSlot) => eventAmount(stepBattle(duel(ids, 'enemy', slot), seed), 'hit');
    assert.ok(hit([id], slot) > hit([], slot), row);
    assert.equal(hit([id], safeSlot), hit([], safeSlot), row);
    assert.equal(eventAmount(stepBattle(duel([id], 'player', slot), seed), 'hit'),
      eventAmount(stepBattle(duel([], 'player', slot), seed), 'hit'));
  }
});

test('damage boons favor their own school and do not buff the enemy', () => {
  const strike = (ids: string[], first: 'enemy' | 'player', spirit = false) => {
    const battle = duel(ids, first);
    if (spirit) {
      const actor = battle[first].units[0]!;
      actor.skill = { ...getSkill('skill_hero_strike'), tags: [], damageSchool: 'spirit', aiWeight: 1 };
      actor.qi = actor.maxQi;
    }
    return eventAmount(stepBattle(battle, seed), 'hit');
  };
  assert.ok(strike(['danger_phys_1'], 'player') > strike([], 'player'));
  assert.equal(strike(['danger_spirit_1'], 'player'), strike([], 'player'));
  assert.ok(strike(['danger_spirit_1'], 'player', true) > strike([], 'player', true));
  assert.equal(strike(['danger_phys_1'], 'enemy'), strike([], 'enemy'));
});

test('tempo variants change action-start qi on the indicated side only', () => {
  const qi = (ids: string[], side: 'player' | 'enemy') => eventAmount(stepBattle(duel(ids, side), seed), 'turn_start', 'qiGain');
  assert.equal(qi(['danger_player_qi_3'], 'player'), 3.7);
  assert.equal(qi(['danger_player_qi_3'], 'enemy'), 5);
  assert.equal(qi(['danger_enemy_qi_3'], 'enemy'), 6.3);
  assert.equal(qi(['danger_enemy_qi_3'], 'player'), 5);
  assert.equal(qi(['region_enemy_qi'], 'enemy'), 5.75);
});

test('healing pressure reduces a real healing skill on the player side without disabling it', () => {
  const heal = (ids: string[], side: 'player' | 'enemy') => {
    const battle = duel(ids, side);
    const actor = battle[side].units[0]!;
    actor.skill = { ...getSkill('skill_hero_strike'), targetPattern: 'single', tags: ['heal'], multiplier: 2, aiWeight: 1 };
    actor.hp = 1000;
    actor.qi = actor.maxQi;
    return eventAmount(stepBattle(battle, seed), 'heal');
  };
  const reduced = heal(['danger_heal_3'], 'player');
  assert.ok(reduced > 0 && reduced < heal([], 'player'));
  assert.equal(heal(['danger_heal_3'], 'enemy'), heal([], 'enemy'));
});

test('old running danger snapshots reload without picking new rules and settle once', () => {
  const base = { ...createInitialPlayer(seed), worldProgress: undefined, chapterCleared: 1 };
  const choice = listRegionChallenges(base, 1, 1).find(row => row.finale)!;
  const selected = selectRegionChallenge(base, choice.id)!;
  const battle = buildRegionBattle(selected)!;
  battle.encounterModifierIds = []; // 旧险境 1 没有词缀。
  const opened = startBattleSession(selected, battle, { id: 'legacy-danger', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(opened.ok);
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save: (value: PlayerState) => { saved = JSON.parse(JSON.stringify(value)); }, clear: () => { saved = null; } };
  persistPlayer(adapter, opened.state);
  const reopened = loadOrCreatePlayer(adapter);
  assert.deepEqual(reopened.battleSession?.battle.encounterModifierIds, []);
  const final = { ...reopened.battleSession!.battle, status: 'won' as const };
  const settled = settleBattleSession(reopened, final, 'legacy-danger');
  assert.ok(settled.applied);
  assert.equal(worldView(settled.state).dangerClears[1], 1);
  assert.equal(settled.state.battleSession?.settlement?.equipment?.name, '关隘·护阵甲');
  assert.equal(settleBattleSession(settled.state, final, 'legacy-danger').applied, false);
});
