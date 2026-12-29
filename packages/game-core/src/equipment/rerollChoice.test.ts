import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { createRng } from '../shared/rng.js';
import { generateEquipment } from './generate.js';
import { beginRerollChoice, resolveRerollChoice, rerollEquipmentLine } from './reroll.js';
import { cleanupCandidates } from './bagCleanup.js';
import { tryDisassemble } from './disassemble.js';
import { sealCondition, applySeal, SEAL_GOLD_COST, SEAL_STONE_COST } from './seal.js';
import type { PlayerState } from '../shared/types.js';

function fixture() {
  const item = generateEquipment(createRng(3), 'weapon', { rarity: 'epic', itemLevel: 1 });
  return { ...createInitialPlayer(7), inventory: [item], enhanceStones: 20, gold: 5000 };
}

test('洗练选择先付费且保存新词，保留旧词不退费不解锁，采用新词不再扣费', () => {
  for (const choice of ['old', 'new'] as const) {
    const p = fixture(), saved = structuredClone(p), item = p.inventory[0]!;
    const rolled = beginRerollChoice(p, item.id, 'random', 0);
    assert.ok(rolled.ok);
    assert.equal(rolled.state.enhanceStones, 19);
    assert.equal(rolled.state.seed, p.seed + 1);
    assert.deepEqual(rolled.state.pendingReroll?.previous, item.affixes[0]);
    const selected = resolveRerollChoice(rolled.state, choice);
    assert.ok(selected.ok);
    assert.equal(selected.state.pendingReroll, undefined);
    assert.equal(selected.state.enhanceStones, 19);
    assert.equal(selected.state.seed, p.seed + 1);
    assert.equal(selected.state.inventory[0]!.rerollAffixIndex, 0);
    assert.deepEqual(selected.state.inventory[0]!.affixes[0], choice === 'old' ? item.affixes[0] : rolled.state.inventory[0]!.affixes[0]);
    assert.equal(resolveRerollChoice(selected.state, choice).state, selected.state, '重复确认不重复执行');
    assert.deepEqual(p, saved);
  }
});

test('洗练待选记录跨读档保留，待选时不能重洗、拆解或封存该件', () => {
  const p = fixture(), item = p.inventory[0]!, rolled = beginRerollChoice(p, item.id, 'condition', 0);
  assert.ok(rolled.ok);
  let disk: PlayerState | null = null;
  const adapter = { load: () => disk, save: (value: PlayerState) => { disk = JSON.parse(JSON.stringify(value)); }, clear() {} };
  persistPlayer(adapter, rolled.state);
  const loaded = loadOrCreatePlayer(adapter);
  assert.deepEqual(loaded.pendingReroll, JSON.parse(JSON.stringify(rolled.state.pendingReroll)));
  assert.equal(rerollEquipmentLine(loaded, item.id, 'random', 0).state, loaded);
  assert.equal(beginRerollChoice(loaded, item.id, 'condition', 0).state, loaded);
  assert.equal(tryDisassemble(loaded, item.id).state, loaded);
  assert.equal(sealCondition(loaded, item.id, 0).state, loaded);
  assert.equal(applySeal(loaded, item.id, 0).state, loaded);
  assert.ok(!cleanupCandidates(loaded).some(row => row.item.id === item.id));
  assert.deepEqual(resolveRerollChoice(loaded, 'old').state.inventory[0]!.conditions, JSON.parse(JSON.stringify(item.conditions)));
});

test('旧词范围缺省仍可保留，非法待选记录被丢弃，非法请求不消耗', () => {
  const p = fixture(), item = p.inventory[0]!;
  delete item.affixes[0]!.min; delete item.affixes[0]!.max;
  const result = beginRerollChoice(p, item.id, 'random', 0);
  assert.ok(result.ok);
  const loaded = loadOrCreatePlayer({ load: () => result.state, save() {}, clear() {} });
  assert.ok(resolveRerollChoice(loaded, 'old').ok);
  const corrupted = { ...result.state, pendingReroll: { ...result.state.pendingReroll!, index: 100 } };
  assert.equal(loadOrCreatePlayer({ load: () => corrupted, save() {}, clear() {} }).pendingReroll, undefined);
  for (const index of [-1, NaN, 0.5, 100]) assert.equal(beginRerollChoice(p, item.id, 'random', index).state, p);
  assert.equal(beginRerollChoice(p, item.id, 'unknown' as never, 0).state, p);
});

test('封存可负担定价准确扣费并返还宝石，不改原库存，已有印不能被静默覆盖', () => {
  const p = fixture(), source = p.inventory[0]!;
  source.gemId = 'gem_atk'; source.socketCount = 1;
  p.gems = [{ gemId: 'gem_atk', count: 2 }];
  const saved = structuredClone(p);
  const sealed = sealCondition(p, source.id, 0);
  assert.ok(sealed.ok);
  assert.equal(sealed.state.gold, p.gold - SEAL_GOLD_COST);
  assert.equal(sealed.state.enhanceStones, p.enhanceStones - SEAL_STONE_COST);
  assert.equal(sealed.state.gems![0]!.count, 3);
  assert.equal(sealed.state.inventory.length, 0);
  assert.deepEqual(p, saved);
  const another = { ...sealed.state, inventory: p.inventory, enhanceStones: 20 };
  assert.equal(sealCondition(another, source.id, 0).state, another);
  assert.ok(sealCondition(another, source.id, 0, true).ok, '明确确认后可以替换旧印，无需先找到移印目标');
});
