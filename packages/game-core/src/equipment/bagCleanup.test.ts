import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import type { Equipment, PlayerState } from '../shared/types.js';
import { cleanupCandidates, confirmCleanup, previewCleanup } from './bagCleanup.js';
import { tryDisassemble } from './disassemble.js';
import { sealCondition } from './seal.js';

const loose = (id: string, fields: Partial<Equipment> = {}): Equipment => ({
  id, name: '散件', slot: 'head', itemLevel: 1, rarity: 'common', baseStats: {def: 3},
  affixes: [], enhanceLevel: 0, socketCount: 0, ...fields,
});
const bag = (...inventory: Equipment[]): PlayerState => ({...createInitialPlayer(7), inventory, characterEquip: {}});

test('穿戴、预设、收藏、强化、洗练、镶嵌、特殊件和重复编号均不可批量分解', () => {
  const player = bag(loose('free'), loose('worn'), loose('preset'), loose('favorite', {favorite: true}),
    loose('enhanced', {enhanceLevel: 1}), loose('rerolled', {rerollAffixIndex: 0}), loose('socket', {socketCount: 1}),
    loose('rare', {rarity: 'rare'}), loose('set', {setId: 'set_tiebi'}), loose('effect', {effectAffixId: 'fx_block_qi'}),
    loose('duplicate'), loose('duplicate'), loose('kit_1'), loose('sample_1'), loose('opening_technique_weapon'));
  player.characterEquip = {hero: {head: 'worn'}};
  player.teamPresets = [{id: 1, name: '备用', formation: {hero: 2}, characterEquip: {hero: {head: 'preset'}}}];
  assert.deepEqual(cleanupCandidates(player).map(r => r.item.id), ['free']);
  for (const item of player.inventory.slice(1)) assert.equal(previewCleanup(player, ['free', item.id]), null);
});

test('影铸武器和镜饵引用武器不可单件或批量分解', () => {
  const spiritWeapon = loose('spirit-weapon', {slot: 'weapon'});
  const baitWeapon = loose('bait-weapon', {slot: 'weapon'});
  const player = {
    ...bag(spiritWeapon, baitWeapon, loose('ordinary')),
    weaponSpirit: {itemId: spiritWeapon.id, ownerId: 'hero'},
    mirrorBait: {itemId: baitWeapon.id},
  };

  assert.equal(tryDisassemble(player, spiritWeapon.id).ok, false);
  assert.equal(tryDisassemble(player, baitWeapon.id).ok, false);
  assert.deepEqual(cleanupCandidates(player).map(row => row.item.id), ['ordinary']);
  assert.equal(previewCleanup(player, [spiritWeapon.id]), null);
  assert.equal(previewCleanup(player, [baitWeapon.id]), null);
});

test('批量整理预览后武器变为影铸或被镜饵引用时，旧预览不能删除它', () => {
  const spiritWeapon = loose('spirit-weapon', {slot: 'weapon'});
  const baitWeapon = loose('bait-weapon', {slot: 'weapon'});
  const player = bag(spiritWeapon, baitWeapon);
  const spiritPreview = previewCleanup(player, [spiritWeapon.id])!;
  const baitPreview = previewCleanup(player, [baitWeapon.id])!;
  const afterSpirit = {...player, weaponSpirit: {itemId: spiritWeapon.id, ownerId: 'hero'}};
  const afterBait = {...player, mirrorBait: {itemId: baitWeapon.id}};

  assert.equal(confirmCleanup(afterSpirit, spiritPreview).ok, false);
  assert.equal(confirmCleanup(afterBait, baitPreview).ok, false);
  assert.ok(afterSpirit.inventory.some(item => item.id === spiritWeapon.id));
  assert.ok(afterBait.inventory.some(item => item.id === baitWeapon.id));
});

test('封存不能销毁影铸或镜饵引用的武器', () => {
  const spiritWeapon = loose('spirit-weapon', {slot: 'weapon', conditions: [{
    defId: 'skill_power', name: '技能威力', value: 0.1, min: 0.08, max: 0.14,
  }]});
  const baitWeapon = loose('bait-weapon', {slot: 'weapon', conditions: [{
    defId: 'skill_power', name: '技能威力', value: 0.1, min: 0.08, max: 0.14,
  }]});
  const player = {
    ...bag(spiritWeapon, baitWeapon),
    gold: 1000,
    enhanceStones: 20,
    weaponSpirit: {itemId: spiritWeapon.id, ownerId: 'hero'},
    mirrorBait: {itemId: baitWeapon.id},
  };

  assert.equal(sealCondition(player, spiritWeapon.id, 0).ok, false);
  assert.equal(sealCondition(player, baitWeapon.id, 0).ok, false);
});

test('预选保留至少一件，跨穿戴门槛、不同槽位、属性有取舍均不自动选', () => {
  const player = bag(loose('first'),loose('duplicate'),loose('better',{baseStats:{def:4}}),
    loose('otherTier',{itemLevel:21}),loose('otherSlot',{slot:'hands'}),
    loose('speed',{baseStats:{def:1,spd:2}}));
  assert.deepEqual(cleanupCandidates(player).filter(r => r.redundant).map(r => r.item.id), ['first','duplicate']);
});

test('批量收益与背包顺序逐件分解一致，拾遗零产出，过期预览和重复提交不删物品', () => {
  const player = bag(loose('a'), loose('b',{rarity:'uncommon'}), loose('free',{scavenged:true}), loose('keep'));
  const ids = ['a','b','free'];
  const quote = previewCleanup(player, [...ids].reverse())!;
  assert.equal(quote.fragments,3);
  assert.equal(quote.scavenged,1);
  assert.equal(previewCleanup(player, ['a','a']),null);
  const expected = ids.reduce((state, id) => tryDisassemble(state, id).state, player);
  const result = confirmCleanup(player, quote);
  assert.ok(result.ok);
  for (const key of ['gold','inventory','seed','equipmentFragments','enhanceStones'] as const) {
    assert.deepEqual(result.state[key], expected[key]);
  }
  const changed = {...player,inventory:[loose('a',{favorite:true}), ...player.inventory.slice(1)]};
  for (const updated of [result.state, changed, {...player,seed:player.seed+1}]) {
    assert.equal(confirmCleanup(updated,quote).state,updated);
  }
});
