import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import { listRegionChallenges, selectRegionChallenge, resolveRegionChallengeWin, regionChallengeKey } from './region.js';
import { buildRegionBattle, regionChallengeDetails } from './regionBattle.js';
import { regionDangerRules } from './dangerRules.js';
import { worldView, worldDifficultyOpen, worldRegionOpen, selectWorldRegion, WORLD_REGIONS } from './world.js';
import { collectUnlocks, currentChapterEncounterIndex, isContentUnlocked } from './progress.js';
import { chapterFirstClearReward } from '../reward/chapterFirstClear.js';
import { startBattleSession, settleBattleSession, clearBattleSession } from '../session/battleSession.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import type { PlayerState } from '../shared/types.js';

function firstClear(seed = 7) {
  const state = createInitialPlayer(seed);
  const boss = listRegionChallenges(state).find(choice => choice.finale)!;
  return resolveRegionChallengeWin(selectRegionChallenge(state, boss.id)!)!.state;
}
function roundTrip(player: PlayerState) {
  let value: PlayerState | null = null;
  const adapter = { load: () => value, save: (state: PlayerState) => { value = JSON.parse(JSON.stringify(state)); }, clear: () => { value = null; } };
  persistPlayer(adapter, player);
  return loadOrCreatePlayer(adapter);
}

test('old completed saves retain all regions and adventure encounters instead of empty completion page', () => {
  const player = { ...createInitialPlayer(7), chapterCleared: 10 };
  const view = worldView(player);
  assert.equal(view.clearedRegions.length, WORLD_REGIONS.length);
  assert.equal(view.selectedRegion, 10);
  assert.ok(listRegionChallenges(player, 10).length > 0);
  assert.ok(selectWorldRegion(player, 1));
  assert.equal(worldDifficultyOpen(player, 1, 1), true);
  assert.equal(worldDifficultyOpen(player, 1, 2), false);
});

test('normal boss first-clear advances world directly without changing story records', () => {
  const player = createInitialPlayer(7);
  const before = structuredClone(player.narrative);
  const result = firstClear();
  assert.deepEqual(worldView(result).clearedRegions, [1]);
  assert.equal(worldView(result).selectedRegion, 1);
  assert.equal(result.chapterCleared, 1);
  assert.ok(result.chapterFirstClearClaimed?.includes(1));
  assert.deepEqual(result.narrative, before);
  assert.equal(worldView(result).recentEvents.length, 1);
  assert.ok(selectWorldRegion(result, 2));
});

test('world record is authoritative: changing compatibility chapter projection cannot unlock story content', () => {
  const player = selectWorldRegion(createInitialPlayer(7), 1)!;
  const tamperedProjection = { ...player, chapterCleared: 10 };
  assert.equal(selectWorldRegion(tamperedProjection, 2), null);
  assert.equal(collectUnlocks(tamperedProjection).length, collectUnlocks(player).length);
});

test('revisiting boss preserves frontier, assets and first-clear eligibility without repeat first rewards', () => {
  const player = firstClear();
  const before = structuredClone(player);
  const boss = listRegionChallenges(player, 1).find(choice => choice.finale)!;
  const won = resolveRegionChallengeWin(selectRegionChallenge(player, boss.id)!)!;
  assert.equal(won.state.chapterCleared, player.chapterCleared);
  assert.equal(won.settlement.firstClearChapter, undefined);
  assert.equal(won.state.currencies.ticket, player.currencies.ticket);
  assert.equal(won.state.currencies.stardust, player.currencies.stardust);
  assert.deepEqual(won.state.chapterFirstClearClaimed, player.chapterFirstClearClaimed);
  assert.equal(worldView(won.state).recentEvents.length, worldView(player).recentEvents.length);
  assert.deepEqual(player, before);
});

test('old missing claim markers do not retroactively grant completed-region first-clear packs', () => {
  const player = { ...createInitialPlayer(7), chapterCleared: 10 };
  delete player.chapterFirstClearClaimed;
  const boss = listRegionChallenges(player, 1).find(choice => choice.finale)!;
  const won = resolveRegionChallengeWin(selectRegionChallenge(player, boss.id)!)!;
  assert.equal(won.state.currencies.ticket, player.currencies.ticket);
  assert.equal(won.state.currencies.stardust, player.currencies.stardust);
  assert.ok(won.state.gold - player.gold < chapterFirstClearReward(1)!.gold);
});

test('revisited enemy pressure uses selected region, not furthest unlocked region or party power', () => {
  const base = firstClear();
  const late = { ...base, chapterCleared: 10, worldProgress: undefined };
  const choice = listRegionChallenges(base, 1).find(choice => choice.finale)!;
  const earlyBattle = buildRegionBattle(selectRegionChallenge(base, choice.id)!)!;
  const lateBattle = buildRegionBattle(selectRegionChallenge(late, choice.id)!)!;
  assert.deepEqual(regionChallengeDetails(base, choice).environmentIds, earlyBattle.encounterModifierIds);
  assert.equal(currentChapterEncounterIndex(selectRegionChallenge(late, choice.id)!), currentChapterEncounterIndex(selectRegionChallenge(base, choice.id)!));
  assert.deepEqual(earlyBattle.enemy.units.map(unit => [unit.atk, unit.def, unit.maxHp]), lateBattle.enemy.units.map(unit => [unit.atk, unit.def, unit.maxHp]));
});

test('locked region/danger and invalid ids cannot select or mutate state', () => {
  const player = createInitialPlayer(7), before = structuredClone(player);
  assert.equal(selectWorldRegion(player, 2), null);
  assert.equal(selectWorldRegion(player, 1, 1), null);
  assert.equal(selectWorldRegion(player, 1, 6), null);
  assert.equal(selectRegionChallenge(player, 'ch10_n4:2'), null);
  assert.equal(selectRegionChallenge(player, 'ch1_n4:2:danger-9'), null);
  assert.equal(selectRegionChallenge(player, 'invalid'), null);
  assert.deepEqual(player, before);
});

test('danger starts charge once and a reloaded win grants first dust and recruit progress once', () => {
  const player = { ...firstClear(), recruitChallengeProgress: 59 };
  const boss = listRegionChallenges(player, 1, 1).find(choice => choice.finale)!;
  const selected = selectRegionChallenge(player, boss.id)!;
  const battle = buildRegionBattle(selected)!;
  const opened = startBattleSession(selected, battle, { id: 'danger-first', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(opened.ok);
  assert.equal(opened.state.stamina, player.stamina - 8);
  assert.equal(opened.state.battleSession!.staminaSpent, 8);
  const running = roundTrip(opened.state);
  const final = { ...running.battleSession!.battle, status: 'won' as const };
  const result = settleBattleSession(running, final, 'danger-first');
  assert.ok(result.applied);
  assert.equal(worldView(result.state).dangerClears[1], 1);
  assert.equal(result.state.currencies.stardust, player.currencies.stardust);
  assert.equal(result.state.currencies.fateToken ?? 0, player.currencies.fateToken ?? 0);
  assert.ok(result.state.gold > player.gold, 'danger first win pays gold instead of retired fateToken');
  assert.equal(result.state.currencies.xiuwei, player.currencies.xiuwei + 6);
  assert.equal(result.state.currencies.ticket, player.currencies.ticket + 1);
  assert.equal(result.state.recruitChallengeProgress, 7);
  assert.equal(result.state.battleSession!.settlement!.stardust, 0);
  const restored = roundTrip(result.state);
  assert.equal(settleBattleSession(restored, final, 'danger-first').state, restored);
});

test('danger replay grants ordinary rewards but no first dust or normal-region unlocks', () => {
  const player = firstClear();
  const boss = listRegionChallenges(player, 1, 1).find(choice => choice.finale)!;
  const first = resolveRegionChallengeWin(selectRegionChallenge(player, boss.id)!)!;
  const replay = resolveRegionChallengeWin(selectRegionChallenge(first.state, boss.id)!)!;
  assert.equal(replay.state.currencies.stardust, first.state.currencies.stardust);
  assert.equal(replay.state.chapterCleared, 1);
  assert.deepEqual(worldView(replay.state).clearedRegions, [1]);
  assert.ok(worldDifficultyOpen(replay.state, 1, 2));
  assert.equal(worldDifficultyOpen(replay.state, 1, 3), false);
});

test('danger variant and environment depend on region/tier, not unrelated seed or victories', () => {
  const player = firstClear();
  player.worldProgress!.dangerClears[1] = 1;
  const boss = listRegionChallenges(player, 1, 2).find(choice => choice.finale)!;
  const selected = selectRegionChallenge(player, boss.id)!;
  const first = buildRegionBattle(selected)!;
  const second = buildRegionBattle({ ...selected, seed: 9031, wins: 999 })!;
  assert.equal(first.encounterId, second.encounterId);
  assert.deepEqual(first.encounterModifierIds, regionDangerRules(1, 2).map(rule => rule.id));
  assert.deepEqual(first.encounterModifierIds, ['danger_row_mid_1', 'danger_enemy_qi_1']);
  assert.deepEqual(first.encounterModifierIds, second.encounterModifierIds);
  assert.equal(regionChallengeDetails(selected, boss).stamina, 8);
});

test('danger defeat and insufficient stamina do not grant progression or resources', () => {
  const player = firstClear();
  const boss = listRegionChallenges(player, 1, 1).find(choice => choice.finale)!;
  const selected = selectRegionChallenge(player, boss.id)!;
  const battle = buildRegionBattle(selected)!;
  const poor = { ...selected, stamina: 0, staminaUpdatedAt: Date.now() };
  assert.equal(startBattleSession(poor, battle, { id: 'poor', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' }).ok, false);
  const opened = startBattleSession(selected, battle, { id: 'lost', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  const lost = settleBattleSession(opened.state, { ...battle, status: 'lost' }, 'lost');
  assert.equal(worldView(lost.state).dangerClears[1], undefined);
  assert.deepEqual(lost.state.currencies, selected.currencies);
  assert.equal(lost.state.chapterCleared, 1);
});

test('legacy normal region session without new context fields remains settleable', () => {
  const player = createInitialPlayer(7);
  const boss = listRegionChallenges(player).find(choice => choice.finale)!;
  const selected = selectRegionChallenge(player, boss.id)!;
  delete selected.worldProgress;
  delete selected.regionChallenge!.dangerLevel;
  delete selected.regionChallenge!.encounterId;
  const battle = buildRegionBattle(selected)!;
  const opened = startBattleSession(selected, battle, { id: 'legacy', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  const restored = roundTrip(opened.state);
  const result = settleBattleSession(restored, { ...restored.battleSession!.battle, status: 'won' }, 'legacy');
  assert.ok(result.applied);
  assert.equal(result.state.chapterCleared, 1);
  assert.equal(clearBattleSession(result.state).battleSession, undefined);
});

test('legacy chapter session without region context cannot fork world progress from chapter progress', () => {
  const player = firstClear();
  const boss = listRegionChallenges(player, 2).find(choice => choice.finale)!;
  const legacy = { ...selectRegionChallenge(player, boss.id, 0, { bypassRealmGate: true })!, regionChallenge: undefined };
  const battle = createBattle(buildPlayerParty(legacy), legacy.seed, currentChapterEncounterIndex(legacy)!, { pressure: 1 });
  const opened = startBattleSession(legacy, battle, { id: 'legacy-fork', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.equal(opened.state.battleSession!.regionChallenge, undefined);
  const result = settleBattleSession(opened.state, { ...battle, status: 'won' }, 'legacy-fork');
  assert.ok(result.applied);
  assert.equal(result.state.chapterCleared, 2);
  assert.deepEqual(worldView(result.state).clearedRegions, [1, 2]);
  assert.ok(isContentUnlocked(result.state, 'dungeon', 'gear_arrow_lane'));
  assert.ok(worldRegionOpen(result.state, 3));
});

test('all five danger clears keep adventure replay choices available at last region', () => {
  const player = { ...createInitialPlayer(7), chapterCleared: 10 };
  let state: PlayerState = player;
  for (let tier = 1; tier <= 5; tier++) {
    const boss = listRegionChallenges(state, 10, tier).find(choice => choice.finale)!;
    state = resolveRegionChallengeWin(selectRegionChallenge(state, boss.id)!)!.state;
  }
  assert.equal(worldView(state).dangerClears[10], 5);
  assert.ok(listRegionChallenges(state, 10).length);
  assert.ok(listRegionChallenges(state, 10, 5).length);
  assert.equal(worldDifficultyOpen(state, 10, 6), false);
});

test('restored challenge keys keep danger tier while legacy normal keys stay compatible', () => {
  const player = firstClear();
  const danger = listRegionChallenges(player, 1, 1).find(choice => choice.finale)!;
  const active = selectRegionChallenge(player, danger.id)!.regionChallenge!;
  assert.equal(regionChallengeKey(JSON.parse(JSON.stringify(active))), danger.id);
  assert.equal(selectRegionChallenge(player, regionChallengeKey(active))!.regionChallenge!.dangerLevel, 1);
  const normal = listRegionChallenges(player, 1).find(choice => choice.finale)!;
  const legacy = { regionOrder: 1, nodeId: normal.nodeId, waveIndex: normal.waveIndex, finale: true };
  assert.equal(regionChallengeKey(legacy), normal.id);
});
