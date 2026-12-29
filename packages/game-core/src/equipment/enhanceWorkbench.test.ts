import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';
import { inheritEnhance, tryEnhanceTo, previewEnhanceTo } from './enhance.js';

it('inheritance cannot pay currency to transfer enhancement to itself', () => {
  let state = skipPrologueToMainline(createInitialPlayer(7));
  const id = state.inventory[0]!.id;
  state = { ...state, gold: 500, inventory: state.inventory.map(item => item.id === id ? { ...item, enhanceLevel: 3 } : item) };
  const result = inheritEnhance(state, id, id);
  assert.equal(result.ok, false);
  assert.equal(result.state, state);
});

it('enhancement milestone is atomic and matches its full displayed cost', () => {
  const initial = skipPrologueToMainline(createInitialPlayer(7));
  const state = { ...initial, gold: 500, enhanceStones: 10 };
  const id = state.inventory[0]!.id;
  const preview = previewEnhanceTo(state, id, 5);
  assert.deepEqual([preview.gold, preview.stones, preview.ready], [50, 5, true]);
  const result = tryEnhanceTo(state, id, 5);
  assert.ok(result.ok);
  assert.equal(result.state.gold, 450);
  assert.equal(result.state.enhanceStones, 5);
  assert.equal(result.state.inventory[0]!.enhanceLevel, 5);
  assert.deepEqual(result.state.inventory[0]!.affixes, state.inventory[0]!.affixes);
  const poor = { ...state, enhanceStones: 1 };
  const denied = tryEnhanceTo(poor, id, 5);
  assert.equal(denied.ok, false);
  assert.equal(denied.state, poor);
  assert.equal(tryEnhanceTo(state, id, 16).ok, false);
  assert.equal(tryEnhanceTo(state, id, 0).ok, false);
});

it('inheritance preserves both items and transfers only enhancement', () => {
  const initial = skipPrologueToMainline(createInitialPlayer(7));
  const weapons = initial.inventory.filter(item => item.slot === 'weapon');
  const from = weapons[0]!.id, to = weapons[1]!.id;
  const state = { ...initial, gold: 500, inventory: initial.inventory.map(item => item.id === from ? { ...item, enhanceLevel: 5 } : item) };
  const result = inheritEnhance(state, from, to);
  assert.ok(result.ok);
  assert.equal(result.state.gold, 490);
  assert.equal(result.state.inventory.length, state.inventory.length);
  assert.equal(result.state.inventory.find(item => item.id === from)!.enhanceLevel, 0);
  assert.equal(result.state.inventory.find(item => item.id === to)!.enhanceLevel, 5);
  assert.deepEqual(result.state.inventory.find(item => item.id === to)!.affixes, weapons[1]!.affixes);
});

it('inheritance cannot erase a stronger target enhancement', () => {
  let state = skipPrologueToMainline(createInitialPlayer(7));
  const weapons = state.inventory.filter(item => item.slot === 'weapon');
  const from = weapons[0]!.id, to = weapons[1]!.id;
  state = { ...state, gold: 500, inventory: state.inventory.map(item =>
    ({ ...item, enhanceLevel: item.id === from ? 2 : item.id === to ? 5 : item.enhanceLevel })) };
  const result = inheritEnhance(state, from, to);
  assert.equal(result.ok, false);
  assert.equal(result.state, state);
});

it('first enhancement milestone fits early dungeon currency instead of requiring 250 gold', () => {
  const initial = skipPrologueToMainline(createInitialPlayer(7));
  assert.equal(previewEnhanceTo({ ...initial, gold: 50, enhanceStones: 5 }, initial.inventory[0]!.id, 5).gold, 50);
});
