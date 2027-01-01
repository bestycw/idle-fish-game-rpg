import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { createInitialPlayer } from '../save/player.js';
import { listRegionChallenges, selectRegionChallenge, resolveRegionChallengeWin } from '../chapter/region.js';
import { buildRegionBattle } from '../chapter/regionBattle.js';
import { WORLD_REGIONS } from '../chapter/world.js';
import { startBattleSession, settleBattleSession } from '../session/battleSession.js';
import { grantDangerExclusive } from '../reward/dangerExclusive.js';
import { GEAR_DUNGEON_DEFS } from '../dungeon/gearDungeons.js';
import { listT3ForSlot } from './catalog/t3.js';
import { gearLootRarityMix } from '../dungeon/gearRarityByTier.js';
import { getT3Def } from './catalog/index.js';
import { canReforgeT3, reforgeT3 } from './reforge.js';
import { ADVANCED_SIGNATURE_GEAR } from './advancedGear.js';
import { SIGNATURE_GEAR, naturalSignatureChance, signatureGearForDungeon, sourceSignatureDropProfile,
  NATURAL_SIGNATURE_CHANCE, forgeSourceEquipment, generateSourceDrop } from './sourceLoot.js';
import {
  dangerExclusiveItemLevel, dangerExclusiveRarityWeights, DANGER_EXCLUSIVE_REPEAT_CHANCE, findExclusiveGear,
  HARD_EXCLUSIVE_CHANCE, HARD_EXCLUSIVE_GEAR, hardExclusiveGear, REGION_EXCLUSIVE_GEAR, regionExclusiveGear,
} from './sourceExclusives.js';

function clearedRegion(seed: number) {
  const state = createInitialPlayer(seed);
  const boss = listRegionChallenges(state).find(choice => choice.finale)!;
  return resolveRegionChallengeWin(selectRegionChallenge(state, boss.id)!)!.state;
}

function dangerBossWin(state: PlayerState, region: number, danger: number) {
  const boss = listRegionChallenges(state, region, danger).find(choice => choice.finale)!;
  return resolveRegionChallengeWin(selectRegionChallenge(state, boss.id)!)!;
}

test('every exclusive uses a distinct implemented affix that is legal for its slot', () => {
  const all = [...REGION_EXCLUSIVE_GEAR, ...HARD_EXCLUSIVE_GEAR];
  const used = new Set([...SIGNATURE_GEAR, ...ADVANCED_SIGNATURE_GEAR].map(def => def.effectId));
  const names = new Set([...SIGNATURE_GEAR, ...ADVANCED_SIGNATURE_GEAR].map(def => def.name));
  assert.equal(all.length, 17);
  assert.equal(new Set(all.map(def => def.effectId)).size, all.length, '专属件之间不重复特技');
  for (const def of all) {
    assert.ok(!used.has(def.effectId), `${def.name} 不应复用已有特色件特技`);
    assert.ok(!names.has(def.name), `${def.name} 名称重复`);
    assert.ok(getT3Def(def.effectId), `${def.name} 特技未登记`);
    assert.ok(listT3ForSlot(def.slot).some(effect => effect.id === def.effectId), `${def.name} 槽位不合法`);
    assert.equal(findExclusiveGear(def.id)?.id, def.id);
  }
});

test('each region owns exactly one danger exclusive with fixed item level and tiered rarity', () => {
  for (const region of WORLD_REGIONS) {
    const own = REGION_EXCLUSIVE_GEAR.filter(def => def.source.kind === 'danger' && def.source.region === region.order);
    assert.equal(own.length, 1, region.name);
    assert.equal(regionExclusiveGear(region.order)?.id, own[0]!.id);
    assert.equal(dangerExclusiveItemLevel(region.order), [7, 7, 13, 19, 27, 33, 39, 47, 53, 59][region.order - 1]);
  }
  assert.equal(regionExclusiveGear(11), undefined);
  // 前四个地区有真实存档证据：刚进入时仍可能是炼气，必得件必须能直接穿。
  for (let order = 1; order <= 4; order++) {
    assert.ok(dangerExclusiveItemLevel(order) <= 20, `地区${order}专属装等 ${dangerExclusiveItemLevel(order)}`);
  }
  const expected: Record<number, string[]> = { 1: ['rare'], 2: ['rare', 'epic'], 3: ['rare', 'epic'], 4: ['epic'], 5: ['epic'] };
  for (const [tier, kinds] of Object.entries(expected)) {
    const weights = dangerExclusiveRarityWeights(Number(tier));
    assert.deepEqual(Object.keys(weights).sort(), [...kinds].sort());
    assert.equal(Object.values(weights).reduce((sum, weight) => sum + weight, 0), 100);
    assert.equal(weights.legendary, undefined, '绝品仍只在秘境出');
  }
});

test('hard exclusives only join their own hard source and keep the base pool intact', () => {
  const hardIds = GEAR_DUNGEON_DEFS.filter(def => def.tier === 'hard').map(def => def.id);
  assert.equal(hardIds.length, HARD_EXCLUSIVE_GEAR.length);
  for (const id of hardIds) {
    const exclusive = hardExclusiveGear(id)!;
    assert.ok(exclusive, `${id} 缺少困难专属`);
    const pool = sourceSignatureDropProfile(id);
    const entry = pool.find(def => def.id === exclusive.id)!;
    assert.ok(entry?.hardExclusive);
    assert.equal(entry.chance, HARD_EXCLUSIVE_CHANCE);
    const base = pool.filter(def => !def.hardExclusive && !def.advanced).reduce((sum, def) => sum + def.chance, 0);
    const expectedBase = signatureGearForDungeon(id).length && base > 0 ? NATURAL_SIGNATURE_CHANCE : 0;
    assert.equal(base, expectedBase, `${id} 基础特色池不变`);
    assert.equal(naturalSignatureChance(id), expectedBase + HARD_EXCLUSIVE_CHANCE);
    assert.equal(signatureGearForDungeon(id).length, pool.length);
  }
  for (const def of GEAR_DUNGEON_DEFS.filter(def => def.tier !== 'hard')) {
    assert.equal(sourceSignatureDropProfile(def.id).some(entry => entry.hardExclusive), false, def.id);
    assert.equal(hardExclusiveGear(def.id), undefined);
  }
});

test('hard exclusives roll as rare with their fixed affix and source item level', () => {
  const mix = Object.fromEntries(gearLootRarityMix(GEAR_DUNGEON_DEFS.find(def => def.id === 'gear_wall_hard')!, 'xianxia')
    .map(entry => [entry.rarity, entry.pct]));
  assert.deepEqual(mix, { uncommon: 38, rare: 62 });
  const plain = Object.fromEntries(gearLootRarityMix(GEAR_DUNGEON_DEFS.find(def => def.id === 'gear_break_wall')!, 'xianxia')
    .map(entry => [entry.rarity, entry.pct]));
  assert.deepEqual(plain, { common: 62, uncommon: 38 });
  let seen = 0;
  for (let seed = 0; seed < 4000 && seen < 40; seed++) {
    const item = generateSourceDrop('gear_wall_hard', createRng(seed), { itemLevel: 19, setIdChance: 0 });
    if (item.name !== '重关·凝滞锤') continue;
    seen++;
    assert.equal(item.effectAffixId, 'fx_slow_hit');
    assert.equal(item.rarity, 'rare');
    assert.equal(item.itemLevel, 19);
    assert.equal(item.slot, 'weapon');
  }
  assert.equal(seen, 40, '困难专属应能从困难档实际掉落');
  const outOfCombat = generateSourceDrop('gear_chaos_shrine', createRng(0), { itemLevel: 19, setIdChance: 0 });
  assert.ok(outOfCombat);
  const forged = forgeSourceEquipment(createInitialPlayer(1), 'gear_wall_hard', 'weapon', { signatureId: 'hard_wall_slow' });
  assert.equal(forged.ok, false, '定向锻造不能获得困难专属');
});

test('danger boss first clear guarantees the region exclusive, replays roll about 25%', () => {
  const base = clearedRegion(7);
  const before = base.inventory.length;
  const first = dangerBossWin(base, 1, 1);
  assert.equal(first.settlement.equipment?.name, '关隘·护阵甲');
  assert.equal(first.settlement.equipment?.effectAffixId, 'fx_front_guard');
  assert.equal(first.settlement.equipment?.rarity, 'rare');
  assert.equal(first.settlement.equipment?.itemLevel, 7);
  assert.equal(first.state.inventory.length, before + 1);
  assert.ok(first.settlement.lines.some(line => line.includes('本档首次必得')));

  let drops = 0;
  const samples = 400;
  for (let seed = 1; seed <= samples; seed++) {
    const state = dangerBossWin(clearedRegion(seed), 1, 1).state;
    const replay = dangerBossWin(state, 1, 1);
    const lines = replay.settlement.lines.join('|');
    if (replay.settlement.equipment) {
      drops++;
      assert.equal(replay.state.inventory.length, state.inventory.length + 1);
      assert.ok(!lines.includes('本档首次必得'));
    } else {
      assert.equal(replay.state.inventory.length, state.inventory.length);
      assert.ok(lines.includes('25% 掉落'));
    }
    assert.ok(!lines.includes('首次首领胜利：星尘'), '重复挑战不发首通星尘');
  }
  const rate = drops / samples;
  assert.ok(rate > DANGER_EXCLUSIVE_REPEAT_CHANCE - .06 && rate < DANGER_EXCLUSIVE_REPEAT_CHANCE + .06, `重复掉率 ${rate}`);
});

test('danger exclusive item level follows the region and rarity rises with the tier', () => {
  let state = { ...clearedRegion(7), chapterCleared: 10 };
  state = { ...state, worldProgress: { ...state.worldProgress!, clearedRegions: WORLD_REGIONS.map(region => region.order), dangerClears: { 4: 3 } } };
  const fourth = dangerBossWin(state, 4, 4);
  assert.equal(fourth.settlement.equipment?.name, '灵石营·余韵佩');
  assert.equal(fourth.settlement.equipment?.itemLevel, 19);
  assert.equal(fourth.settlement.equipment?.rarity, 'epic');
  assert.equal(fourth.settlement.equipment?.slot, 'trinket1');
  for (let seed = 0; seed < 60; seed++) {
    const { item } = grantDangerExclusive({ ...state, seed }, 2, 5, false);
    if (item) assert.equal(item.rarity, 'epic');
  }
});

test('non-boss danger, normal encounters, normal bosses and defeats never grant the exclusive', () => {
  const base = clearedRegion(7);
  const encounter = listRegionChallenges(base, 1, 1).find(choice => !choice.finale)!;
  assert.equal(resolveRegionChallengeWin(selectRegionChallenge(base, encounter.id)!)!.settlement.equipment, null);
  assert.equal(resolveRegionChallengeWin(selectRegionChallenge(base, listRegionChallenges(base, 1).find(choice => choice.finale)!.id)!)!.settlement.equipment, null);
  assert.ok(!resolveRegionChallengeWin(selectRegionChallenge(base, listRegionChallenges(base, 2).find(choice => choice.finale)!.id, 0, { bypassRealmGate: true })!)!.settlement.equipment);

  const boss = listRegionChallenges(base, 1, 1).find(choice => choice.finale)!;
  const selected = selectRegionChallenge(base, boss.id)!;
  const battle = buildRegionBattle(selected)!;
  const opened = startBattleSession(selected, battle, { id: 'exclusive-lost', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  const lost = settleBattleSession(opened.state, { ...battle, status: 'lost' }, 'exclusive-lost');
  assert.equal(lost.state.inventory.length, base.inventory.length);
  assert.equal(lost.state.battleSession!.settlement!.equipment, null);
});

test('settling the same danger session twice cannot duplicate the exclusive', () => {
  const base = clearedRegion(7);
  const boss = listRegionChallenges(base, 1, 1).find(choice => choice.finale)!;
  const selected = selectRegionChallenge(base, boss.id)!;
  const battle = buildRegionBattle(selected)!;
  const opened = startBattleSession(selected, battle, { id: 'exclusive-once', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(opened.ok);
  const final = { ...opened.state.battleSession!.battle, status: 'won' as const };
  const settled = settleBattleSession(opened.state, final, 'exclusive-once');
  assert.ok(settled.applied);
  assert.equal(settled.state.battleSession!.settlement!.equipment?.name, '关隘·护阵甲');
  const again = settleBattleSession(settled.state, final, 'exclusive-once');
  assert.equal(again.state, settled.state);
  assert.equal(again.state.inventory.filter(item => item.name === '关隘·护阵甲').length, 1);
});

test('named exclusives keep their fixed affix: generic reforge refuses without charging', () => {
  const exclusiveItem = Array.from({ length: 4000 }, (_, seed) =>
    generateSourceDrop('gear_wall_hard', createRng(seed), { itemLevel: 19 })).find(item => item.name === '重关·凝滞锤')!;
  assert.ok(exclusiveItem, '应能生成困难专属样本');
  const baseSignature = Array.from({ length: 4000 }, (_, seed) =>
    generateSourceDrop('gear_break_wall', createRng(seed), { itemLevel: 7 })).find(item => item.name === '盾鸣·破盾息')!;
  assert.ok(baseSignature, '应能生成基础特色样本');
  const { item: dangerItem } = grantDangerExclusive({ ...clearedRegion(7), chapterCleared: 1 }, 1, 1, true);
  const state: PlayerState = { ...clearedRegion(7), inventory: [exclusiveItem, dangerItem!, baseSignature], enhanceStones: 100, gold: 10000 };
  const before = structuredClone(state);
  for (const item of state.inventory) {
    const refused = canReforgeT3(state, item.id);
    assert.equal(refused.ok, false, item.name);
    assert.match(refused.message ?? '', /命名特色装备/);
    const result = reforgeT3(state, item.id);
    assert.equal(result.ok, false, item.name);
    assert.deepEqual(result.state, before);
  }
});
