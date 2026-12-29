import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRegionBattle } from '../chapter/regionBattle.js';
import { listRegionChallenges, selectRegionChallenge } from '../chapter/region.js';
import { startBattleSession, settleBattleSession } from '../session/battleSession.js';
import { createInitialPlayer } from '../save/player.js';
import { placeUnit } from '../formation/formation.js';
import { rowOf } from '../formation/grid.js';
import { defaultProgress } from './growth.js';
import { dangerEntryAdvice } from './dangerEntry.js';
import { battleRecovery } from './battleRecovery.js';

function start() {
  const base = { ...createInitialPlayer(1004), worldProgress: undefined, chapterCleared: 1 };
  const boss = listRegionChallenges(base, 1, 1).find(choice => choice.finale)!;
  const player = selectRegionChallenge(base, boss.id)!;
  return { player, battle: buildRegionBattle(player)! };
}

test('danger entry uses the current formation and names a free slot outside the actual pressure row', () => {
  const { player, battle } = start();
  const before = structuredClone({ player, battle });
  const advice = dangerEntryAdvice(player, battle);
  assert.equal(advice.row, 'front');
  assert.equal(advice.move?.id, 'hero');
  const move = advice.move!;
  assert.equal(rowOf(move.from), 'front');
  assert.notEqual(rowOf(move.to), 'front');
  assert.ok(!Object.values(player.formation).includes(move.to));
  assert.ok(!dangerEntryAdvice(placeUnit(player, 'hero', move.to), battle).exposed.some(unit => unit.isHero));
  assert.deepEqual({ player, battle }, before);
});

test('owned support gets the spare seat suggestion; unowned and full-party candidates stay hidden', () => {
  const { player, battle } = start();
  for (const [id, owned] of [['huangzhong', true], ['quyuan', true], ['zhinu', false]] as const) {
    player.roster[id] = { ...defaultProgress(id), owned };
  }
  assert.equal(dangerEntryAdvice(player, battle).candidate?.id, 'quyuan');
  player.roster.quyuan!.owned = false;
  assert.equal(dangerEntryAdvice(player, battle).candidate?.id, 'huangzhong');
  player.roster.quyuan!.owned = true;
  const full = { ...player, formation: { hero: 2, huangzhong: 8, quyuan: 7, xushu: 5, bajie: 1 },
    roster: { ...player.roster, xushu: { ...defaultProgress('xushu'), owned: true }, bajie: { ...defaultProgress('bajie'), owned: true } } } as typeof player;
  assert.equal(dangerEntryAdvice(full, buildRegionBattle(full)!).candidate, null);
});

test('first-tier recovery reports actual placement, offers the correct gear source, and keeps other snapshots generic', () => {
  const { player, battle } = start();
  const started = startBattleSession(player, battle, { id: 'entry-loss', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(started.ok);
  const hero = battle.player.units.find(unit => unit.isHero)!;
  const lost = { ...battle, status: 'lost' as const, events: [{ code: 'unit_down' as const, turn: 3, payload: { targetUid: hero.uid } }] };
  const settled = settleBattleSession(started.state, lost, 'entry-loss');
  assert.ok(settled.applied);
  const result = settled.state;
  assert.deepEqual(result.tutorialFlags, player.tutorialFlags);
  const summary = battleRecovery(result, lost)!;
  assert.match(summary.fact, /第3回合/);
  assert.match(summary.dangerNote!, /当时在受压前排/);
  assert.equal(summary.actions[0]?.kind, 'formation');
  assert.equal(summary.gearRoute?.dungeonId, 'gear_break_wall');
  const session = result.battleSession!;
  const legacy = { ...session.battle, encounterModifierIds: [] };
  assert.equal(battleRecovery({ ...result, battleSession: { ...session, battle: legacy } }, legacy)?.dangerNote, undefined);
  assert.equal(battleRecovery({ ...result, battleSession: { ...session, regionChallenge: { ...session.regionChallenge!, dangerLevel: 2 } } }, lost)?.dangerNote, undefined);
  const changed = placeUnit(result, 'hero', 8);
  assert.match(battleRecovery(changed, lost)!.dangerNote!, /当时在受压前排/);
  assert.ok(!battleRecovery(changed, lost)!.actions.find(action => action.kind === 'formation')!.detail.includes('主角在受压'));
});
