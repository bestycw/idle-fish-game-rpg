import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chapterBattlePressure } from './ch1TeachGate.js';
import { regionChallengeDetails, buildRegionBattle } from './regionBattle.js';
import { listRegionChallenges, selectRegionChallenge } from './region.js';
import { mainlineStoryPressure } from './bands.js';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { encounterIndexFromId } from './battleWaves.js';
import { startBattleSession } from '../session/battleSession.js';
import type { PlayerState } from '../shared/types.js';

test('third normal boss is locally calibrated, ordinary encounters and other regions are unchanged', () => {
  const player = { ...createInitialPlayer(7), chapterCleared: 10 };
  for (const order of [2, 3, 4]) for (const choice of listRegionChallenges(player, order)) {
    const selected = selectRegionChallenge(player, choice.id)!;
    assert.equal(regionChallengeDetails(selected, choice).pressure,
      chapterBattlePressure(selected) * (order === 3 && choice.finale ? .85 : 1));
  }
  const danger = listRegionChallenges(player, 3, 1).find(row => row.finale)!;
  assert.equal(regionChallengeDetails(player, danger).pressure, mainlineStoryPressure(2, 3) * 1.18);
});

test('third boss calibration is the same on revisit and does not inspect player strength or defeats', () => {
  const player = { ...createInitialPlayer(7), chapterCleared: 2 };
  const boss = listRegionChallenges(player, 3).find(row => row.finale)!;
  const selected = selectRegionChallenge(player, boss.id, 0, { bypassRealmGate: true })!;
  const changed = { ...selected, chapterCleared: 10, gold: 99999, roster: {
    ...selected.roster, hero: { ...selected.roster.hero!, level: 20 },
  } };
  assert.equal(regionChallengeDetails(selected, boss).pressure, regionChallengeDetails(changed, boss).pressure);
});

test('older running third-boss battles restore their exact snapshot instead of applying new pressure on reload', () => {
  const player = { ...createInitialPlayer(7), chapterCleared: 2 };
  const boss = listRegionChallenges(player, 3).find(row => row.finale)!;
  const selected = selectRegionChallenge(player, boss.id, 0, { bypassRealmGate: true })!;
  const old = createBattle(buildPlayerParty(selected), selected.seed + 1000, encounterIndexFromId(boss.encounterId),
    { pressure: chapterBattlePressure(selected), rollEncounterModifiers: true });
  const opened = startBattleSession(selected, old, { id: 'third-old-running', source: 'chapter',
    dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(opened.ok);
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save: (value: PlayerState) => { saved = structuredClone(value); }, clear: () => {} };
  persistPlayer(adapter, opened.state);
  const restored = loadOrCreatePlayer(adapter);
  const before = structuredClone(restored.battleSession);
  const newBattle = buildRegionBattle(restored)!;
  assert.deepEqual(restored.battleSession!.battle.enemy.units.map(unit => unit.maxHp), old.enemy.units.map(unit => unit.maxHp));
  assert.notDeepEqual(newBattle.enemy.units.map(unit => unit.maxHp), old.enemy.units.map(unit => unit.maxHp));
  assert.deepEqual(restored.battleSession, before);
});
