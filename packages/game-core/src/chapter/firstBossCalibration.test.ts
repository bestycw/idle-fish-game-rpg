import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chapterBattlePressure } from './ch1TeachGate.js';
import { buildRegionBattle, regionChallengeDetails } from './regionBattle.js';
import { listRegionChallenges, selectRegionChallenge } from './region.js';
import { mainlineStoryPressure } from './bands.js';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { FIRST_BOSS_SAMPLE_SEEDS, firstBossTrial, prepareFirstBoss } from '../tools/firstBossJourney.js';
import { startBattleSession } from '../session/battleSession.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { encounterIndexFromId } from './battleWaves.js';
import type { PlayerState } from '../shared/types.js';

test('first normal boss has fixed local calibration; side encounters, later regions and danger retain pressure', () => {
  const player = createInitialPlayer(7);
  for (const choice of listRegionChallenges(player)) {
    const selected = selectRegionChallenge(player, choice.id)!;
    const expected = chapterBattlePressure(selected) * (choice.finale ? .8 : 1);
    assert.equal(regionChallengeDetails(selected, choice).pressure, expected);
  }
  const late = { ...player, chapterCleared: 10 };
  const second = listRegionChallenges(late, 2).find(row => row.finale)!;
  const selected = selectRegionChallenge(late, second.id)!;
  assert.equal(regionChallengeDetails(selected, second).pressure, chapterBattlePressure(selected));
  const danger = listRegionChallenges(late, 1, 1).find(row => row.finale)!;
  assert.equal(regionChallengeDetails(late, danger).pressure, mainlineStoryPressure(0, 1) * 1.18);
  const first = listRegionChallenges(player, 1).find(row => row.finale)!;
  assert.equal(regionChallengeDetails(player, first).pressure, regionChallengeDetails(late, first).pressure);
});

test('eight real-resource starts retain challenge but growth and one fixed reposition improve completion', () => {
  let initial = 0, old = 0, current = 0;
  for (const seed of FIRST_BOSS_SAMPLE_SEEDS) {
    const journey = prepareFirstBoss(seed);
    initial += Number(firstBossTrial(journey.initial).status === 'won');
    old += Number(firstBossTrial(journey.grown, true).status === 'won' || firstBossTrial(journey.arranged, true).status === 'won');
    current += Number(firstBossTrial(journey.grown).status === 'won' || firstBossTrial(journey.arranged).status === 'won');
    assert.equal(journey.grown.stamina, 40);
    assert.ok(journey.grown.currencies.xiuwei >= 0);
  }
  assert.equal(initial, 0, '初始双人并非必过首领');
  assert.ok(current >= 5 && current > old, `${old} → ${current}`);
  assert.ok(current < FIRST_BOSS_SAMPLE_SEEDS.length, '有限策略仍应保留失败样本');
});

test('building newly calibrated enemies never mutates a saved running snapshot', () => {
  const player = createInitialPlayer(7);
  const boss = listRegionChallenges(player).find(row => row.finale)!;
  const selected = selectRegionChallenge(player, boss.id)!;
  const battle = createBattle(buildPlayerParty(selected), selected.seed + selected.wins + 1000,
    encounterIndexFromId(boss.encounterId), { pressure: chapterBattlePressure(selected), rollEncounterModifiers: true });
  const opened = startBattleSession(selected, battle, { id: 'boss-snapshot', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(opened.ok);
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save: (state: PlayerState) => { saved = structuredClone(state); }, clear: () => { saved = null; } };
  persistPlayer(adapter, opened.state);
  const restored = loadOrCreatePlayer(adapter);
  const before = structuredClone(restored.battleSession);
  const stats = (units: typeof battle.enemy.units) => units.map(unit => [unit.atk, unit.def, unit.maxHp]);
  assert.deepEqual(stats(restored.battleSession!.battle.enemy.units), stats(battle.enemy.units));
  const nextBattle = buildRegionBattle(restored)!;
  assert.notDeepEqual(stats(nextBattle.enemy.units), stats(battle.enemy.units));
  assert.deepEqual(restored.battleSession, before);
});
