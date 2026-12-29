import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import { generateEquipment } from '../equipment/generate.js';
import { createRng } from '../shared/rng.js';
import { saveTeamPreset, applyTeamPreset, normalizeTeamPresets } from './teamPresets.js';
import { toggleEquipmentFavorite } from '../equipment/protection.js';
import { tryDisassemble } from '../equipment/disassemble.js';
import { sealCondition } from '../equipment/seal.js';
import type { PlayerState } from '../shared/types.js';

function playerFixture(): PlayerState {
  const player = createInitialPlayer(19);
  const item = generateEquipment(createRng(19), 'weapon', { rarity: 'uncommon', itemLevel: 1 });
  return { ...player, inventory: [item], characterEquip: { hero: { weapon: item.id } } };
}

test('presets save and restore formation and equipment without changing inventory or currencies', () => {
  const player = saveTeamPreset(playerFixture(), 1);
  const changed: PlayerState = { ...player, formation: { hero: 1 }, characterEquip: { hero: {} } };
  const result = applyTeamPreset(changed, 1);
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.formation, player.formation);
  assert.deepEqual(result.state.characterEquip, player.teamPresets![0]!.characterEquip);
  assert.equal(result.state.inventory, changed.inventory);
  assert.equal(result.state.gold, changed.gold);
});

test('missing items, outside occupancy and repeated items refuse the whole preset', () => {
  const player = saveTeamPreset(playerFixture(), 1);
  const missing = { ...player, inventory: [] };
  assert.equal(applyTeamPreset(missing, 1).state, missing);
  const outside: PlayerState = { ...player, characterEquip: { stranger: { weapon: player.inventory[0]!.id } } };
  assert.equal(applyTeamPreset(outside, 1).ok, false);
  const duplicate = structuredClone(player);
  const member = Object.keys(player.formation).find(id => id !== 'hero')!;
  duplicate.teamPresets![0]!.characterEquip[member] = { weapon: player.inventory[0]!.id };
  assert.equal(applyTeamPreset(duplicate, 1).ok, false);
});

test('favorite blocks both destruction paths; removing protection allows ordinary disassembly', () => {
  const player = playerFixture();
  const itemId = player.inventory[0]!.id;
  const protectedPlayer = toggleEquipmentFavorite({ ...player, characterEquip: {} }, itemId);
  assert.equal(tryDisassemble(protectedPlayer, itemId).ok, false);
  assert.equal(sealCondition(protectedPlayer, itemId, 0).ok, false);
  const unlocked = toggleEquipmentFavorite(protectedPlayer, itemId);
  assert.equal(tryDisassemble(unlocked, itemId).ok, true);
});

test('presets and favorites survive the real save pipeline', () => {
  let player = saveTeamPreset(playerFixture(), 2);
  player = toggleEquipmentFavorite(player, player.inventory[0]!.id);
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save: (state: PlayerState) => { saved = JSON.parse(JSON.stringify(state)); }, clear: () => undefined };
  persistPlayer(adapter, player);
  const restored = loadOrCreatePlayer(adapter);
  assert.equal(restored.teamPresets?.[0]?.id, 2);
  assert.equal(restored.inventory.find(item => item.id === player.inventory[0]!.id)?.favorite, true);
  assert.equal(applyTeamPreset(restored, 2).ok, true);
  assert.deepEqual(normalizeTeamPresets([{ id: 4, name: 'bad' }, null]), []);
});
