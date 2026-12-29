import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import type { EquipSlot, PlayerState } from '../shared/types.js';
import { createBattle, runAutoBattle, stepBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { pickEncounterIndex, staminaCostForDungeon } from '../dungeon/defs.js';
import { checkpointBattleSession, clearBattleSession, normalizeBattleSession, settleBattleSession, startBattleSession } from './battleSession.js';
import { equipHuntBatch, huntReceipt, quickHuntId } from './huntReceipt.js';
import { deployedPartyPower } from '../equipment/power.js';
import { activeEquipmentBuildKeys } from '../equipment/buildSafety.js';
import { listRegionChallenges, selectRegionChallenge } from '../chapter/region.js';
import { buildRegionBattle } from '../chapter/regionBattle.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';
import { unequipSlot } from '../equipment/equipment.js';
import { tryDisassemble } from '../equipment/disassemble.js';

function fixture() {
  const player = createInitialPlayer(37);
  const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex('gear_break_wall', 0));
  return { player, battle };
}

function roundTrip(player: PlayerState) {
  let saved: PlayerState | null = null;
  const adapter = {
    load: () => saved,
    save: (next: PlayerState) => { saved = JSON.parse(JSON.stringify(next)); },
    clear: () => { saved = null; },
  };
  persistPlayer(adapter, player);
  return loadOrCreatePlayer(adapter);
}

test('主动卸装、分解后战中刷新，不补发、不强穿、不重掷掉落', () => {
  const p = skipPrologueToMainline(createInitialPlayer(73));
  const removed = tryDisassemble(unequipSlot(unequipSlot(p,'head','hero'),'hands','hero'),'kit_hero_head');
  assert.ok(removed.ok);
  const player = removed.state;
  const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex('gear_break_wall',0));
  const started = startBattleSession(player,battle,{id:'loot',source:'dungeon',dungeonId:'gear_break_wall',returnTo:'trials'}).state;
  const restored = roundTrip(started);
  assert.deepEqual(restored.inventory.map(i=>i.id),player.inventory.map(i=>i.id));
  assert.deepEqual(restored.characterEquip,player.characterEquip);
  assert.equal(restored.gold,player.gold);
  const loot = (s: PlayerState) => {
    const final = runAutoBattle(s.battleSession!.battle,s.battleSession!.seed);
    assert.equal(final.status,'won');
    const result = settleBattleSession(s,final,'loot').state.battleSession!.settlement!;
    return [result.equipment,...(result.bonusEquipment ?? [])].map(i=>({...i,id:undefined}));
  };
  const expected = loot(started);
  assert.deepEqual(loot(restored),expected);
  assert.deepEqual(loot({...restored,inventory:restored.inventory.filter(i=>i.id!=='kit_hero_hands')}),expected);
});

test('current-format save must preserve an interrupted battle and its charged stamina', () => {
  const player = createInitialPlayer(37);
  const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex('gear_break_wall', 0));
  const session = {
    schema: 1,
    id: 'run-37',
    phase: 'running',
    source: 'dungeon',
    dungeonId: 'gear_break_wall',
    returnTo: 'trials',
    seed: player.seed,
    battle,
  };
  const saved = { ...player, stamina: 91, battleSession: session };
  const restored = roundTrip(saved as PlayerState);
  assert.deepEqual((restored as unknown as { battleSession?: unknown }).battleSession, JSON.parse(JSON.stringify(session)));
  assert.equal(restored.stamina, saved.stamina);
});

test('starting and reloading the same run charges only once', () => {
  const { player, battle } = fixture();
  const first = startBattleSession(player, battle, { id: 'start', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' });
  assert.equal(first.ok, true);
  assert.equal(first.state.stamina, player.stamina - staminaCostForDungeon('gear_break_wall'));
  const duplicate = startBattleSession(first.state, battle, { id: 'other', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.state, first.state);
});

test('checkpoint reload resumes the exact same deterministic battle', () => {
  const { player, battle } = fixture();
  const started = startBattleSession(player, battle, { id: 'checkpoint', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' }).state;
  const stepped = stepBattle(battle, player.seed, { heroManual: false });
  const saved = checkpointBattleSession(started, stepped, 'checkpoint');
  const restored = roundTrip(saved);
  assert.ok(restored.battleSession);
  const expected = runAutoBattle(stepped, player.seed);
  const actual = runAutoBattle(restored.battleSession.battle, restored.battleSession.seed);
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(expected)));
});

test('settlement is once-only, including after save reload; clearing does not remove assets', () => {
  const { player, battle } = fixture();
  const started = startBattleSession(player, battle, { id: 'settled', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' }).state;
  const final = { ...battle, status: 'won' as const };
  const applied = settleBattleSession(started, final, 'settled');
  assert.equal(applied.applied, true);
  assert.equal(applied.state.wins, player.wins + 1);
  assert.equal(applied.state.battleSession?.phase, 'settled');
  const restored = roundTrip(applied.state);
  const again = settleBattleSession(restored, final, 'settled');
  assert.equal(again.applied, false);
  assert.equal(again.state, restored);
  const cleared = clearBattleSession(restored);
  assert.equal(cleared.battleSession, undefined);
  assert.deepEqual(cleared.inventory, restored.inventory);
  assert.equal(cleared.gold, restored.gold);
});

test('wrong id, ongoing final and duplicate callbacks do not grant rewards', () => {
  const { player, battle } = fixture();
  const started = startBattleSession(player, battle, { id: 'guard', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' }).state;
  assert.equal(settleBattleSession(started, battle, 'guard').applied, false);
  assert.equal(settleBattleSession(started, { ...battle, status: 'won' }, 'stale').applied, false);
});

test('insufficient stamina and empty formation do not create a charged run', () => {
  const { player, battle } = fixture();
  const context = { id: 'blocked', source: 'dungeon' as const, dungeonId: 'gear_break_wall', returnTo: 'trials' as const };
  assert.equal(startBattleSession({ ...player, stamina: 0, staminaUpdatedAt: Date.now() }, battle, context).ok, false);
  const empty = { ...player, formation: {} };
  assert.equal(startBattleSession(empty, battle, context).ok, false);
  assert.equal(empty.stamina, player.stamina);
});

test('two-person party can start a regular battle session', () => {
  const player = skipPrologueToMainline(createInitialPlayer(37));
  const twoPerson = {
    ...player,
    formation: Object.fromEntries(Object.entries(player.formation).slice(0, 2)),
  };
  const party = buildPlayerParty(twoPerson);
  assert.equal(party.length, 2);
  const battle = createBattle(party, twoPerson.seed, pickEncounterIndex('gear_break_wall', 0));

  const started = startBattleSession(twoPerson, battle, {
    id: 'two-person-start',
    source: 'dungeon',
    dungeonId: 'gear_break_wall',
    returnTo: 'trials',
  });

  assert.equal(started.ok, true);
  assert.equal(started.state.battleSession?.phase, 'running');
  assert.equal(started.state.stamina, twoPerson.stamina - staminaCostForDungeon('gear_break_wall'));
});

test('region challenge context and first-clear settlement are preserved and deduplicated', () => {
  const { player } = fixture();
  const boss = listRegionChallenges(player).find(row => row.finale)!;
  const selected = selectRegionChallenge(player, boss.id)!;
  const battle = buildRegionBattle(selected)!;
  const opening = startBattleSession(selected, battle, { id: 'region', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(opening.ok);
  const started = opening.state;
  assert.equal(started.stamina, selected.stamina);
  const final = { ...battle, status: 'won' as const };
  const result = settleBattleSession(started, final, 'region');
  assert.equal(result.state.chapterCleared, 1);
  assert.equal(result.clearedChapter, true);
  assert.equal(settleBattleSession(result.state, final, 'region').applied, false);
});

test('old saves retain assets; unsupported and malformed sessions are ignored', () => {
  const { player, battle } = fixture();
  assert.equal(normalizeBattleSession({ schema: 9 }), undefined);
  const started = startBattleSession(player, battle, { id: 'valid', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' }).state;
  assert.equal(normalizeBattleSession({ ...started.battleSession, battle: { ...battle, player: { units: [null] } } }), undefined);
  assert.equal(normalizeBattleSession({ ...started.battleSession, battle: { ...battle, events: [null] } }), undefined);
  assert.equal(normalizeBattleSession({ ...started.battleSession, battle: {
    ...battle, player: { units: [{ ...battle.player.units[0], skill: {} }] },
  } }), undefined);
  assert.equal(normalizeBattleSession({ ...started.battleSession, battle: { ...battle, encounterModifierIds: {} } }), undefined);
  const brokenUnit = {
    ...battle.player.units[0], skill: {
      ...battle.player.units[0]!.skill,
      softModes: [{ when: { kind: 'first_cast' }, then: { effectPatches: {} } }],
    },
  };
  assert.equal(normalizeBattleSession({ ...started.battleSession, battle: { ...battle, player: { units: [brokenUnit] } } }), undefined);
  const old = loadOrCreatePlayer({ load: () => ({ ...player, gold: 73 }), save: () => undefined, clear: () => undefined });
  assert.equal(old.gold, 73);
  assert.equal(old.battleSession, undefined);
});

test('单次猎装也允许按收据整理，只穿本场掉落，已使用的装备不能重复提升', () => {
  const { player, battle } = fixture();
  const started = startBattleSession(player, battle, { id: 'single-gear', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.equal(equipHuntBatch(started.state).changed, 0);
  const earned = settleBattleSession(started.state, { ...battle, status: 'won' }, 'single-gear').state;
  assert.equal(earned.battleSession?.huntBatch, undefined);
  const result = equipHuntBatch(earned);
  assert.ok(result.changed > 0);
  assert.equal(result.state.inventory, earned.inventory);
  assert.equal(equipHuntBatch(result.state).changed, 0);
  assert.equal(equipHuntBatch({ ...earned, inventory: earned.inventory.map(item => ({ ...item, favorite: true })) }).changed, 0);
});

test('five-run batches preserve remaining count across saves without auto-awarding future runs', () => {
  const { player, battle } = fixture();
  let current = player;
  const earned: string[] = [];
  for (let remaining = 4; remaining >= 0; remaining--) {
    const started = startBattleSession(current, battle, {
      id: `batch-${remaining}`, source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials',
      repeatRemaining: remaining,
    });
    assert.equal(started.ok, true);
    const restored = roundTrip(started.state);
    assert.equal(restored.battleSession?.repeatRemaining, remaining);
    assert.equal(restored.wins, current.wins);
    current = settleBattleSession(restored, { ...battle, status: 'won' }, `batch-${remaining}`).state;
    const reward = current.battleSession!.settlement!;
    earned.push(...[reward.equipment, ...reward.bonusEquipment].flatMap(item => item ? [item.id] : []));
    assert.deepEqual(current.battleSession?.huntBatch?.itemIds, earned);
  }
  assert.equal(current.wins, player.wins + 5);
  assert.equal(current.battleSession?.repeatRemaining, 0);
  assert.equal(current.battleSession?.huntBatch?.wins, 5);
  const summary = huntReceipt(roundTrip(current))!;
  assert.equal(summary.gold, current.gold - player.gold);
  assert.deepEqual([summary.equipment, ...summary.bonusEquipment].map(item => item?.id),
    earned);
  assert.equal(quickHuntId(roundTrip(clearBattleSession(current))), 'gear_break_wall');
  const ready = roundTrip(current);
  const before = structuredClone(ready);
  const applied = equipHuntBatch(ready);
  assert.ok(applied.changed > 0);
  assert.deepEqual(ready, before);
  assert.ok(deployedPartyPower(applied.state) > deployedPartyPower(ready));
  assert.equal(applied.state.inventory, ready.inventory);
  for (const id of Object.keys(ready.formation)) {
    const keys = activeEquipmentBuildKeys(applied.state, id);
    for (const effect of activeEquipmentBuildKeys(ready, id)) assert.ok(keys.has(effect));
    for (const [slot, item] of Object.entries(applied.state.characterEquip?.[id] ?? {})) {
      if (!earned.includes(item)) assert.equal(item, ready.characterEquip?.[id]?.[slot as EquipSlot]);
    }
  }
  assert.equal(equipHuntBatch(clearBattleSession(ready)).changed, 0);
  assert.equal(equipHuntBatch({ ...ready, inventory: ready.inventory.map(item => ({ ...item, favorite: true })) }).changed, 0);
  const next = startBattleSession(current, battle, { id: 'one', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials', repeatRemaining: 0 });
  assert.equal(next.state.battleSession?.huntBatch, undefined);
});

test('猎装收获：换本记忆、失败保留前场、损坏汇总不影响实际奖励', () => {
  const { player, battle } = fixture();
  const ctx = { source: 'dungeon' as const, dungeonId: 'gear_oil_well', returnTo: 'trials' as const };
  const run = startBattleSession(player, battle, { ...ctx, id: 'a', repeatRemaining: 4 });
  const won = settleBattleSession(run.state, { ...battle, status: 'won' }, 'a').state;
  const started = startBattleSession(roundTrip(won), battle, { ...ctx, id: 'b', repeatRemaining: 3 });
  const lost = roundTrip(settleBattleSession(started.state, { ...battle, status: 'lost' }, 'b').state);
  assert.equal(quickHuntId(lost), ctx.dungeonId);
  assert.equal(lost.battleSession?.repeatRemaining, 0);
  assert.equal(lost.battleSession?.huntBatch?.wins, 1);
  assert.equal(huntReceipt(lost)?.gold, won.gold - player.gold);
  assert.equal(quickHuntId({ ...lost, lastHuntId: 'gear_wall_hard' }), 'gear_break_wall');
  assert.equal(quickHuntId({ ...lost, lastHuntId: 'tower' }), 'gear_break_wall');
  const damaged = normalizeBattleSession({ ...won.battleSession, huntBatch: { wins: 9, itemIds: {} } });
  assert.equal(damaged?.huntBatch, undefined);
  assert.equal(damaged?.id, 'a');
  assert.equal(damaged?.settlement?.gold, won.gold - player.gold);
});
