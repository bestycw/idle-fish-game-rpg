import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { defaultProgress } from '../character/growth.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { startBattleSession } from '../session/battleSession.js';
import { setForgePlan } from './setForgePlan.js';
import { forgeSourceEquipment } from './sourceLoot.js';
import type { Equipment } from '../shared/types.js';
import { tryEnhance, tryEnhanceTo, inheritEnhance } from './enhance.js';
import { tryDisassemble } from './disassemble.js';
import { reforgeT3 } from './reforge.js';
import { brewPills } from '../reward/alchemy.js';

const piece = (id: string, slot: Equipment['slot'], setId = 'set_tiebi', itemLevel = 1): Equipment =>
  ({ id, slot, setId, itemLevel, name: '测试套装', rarity: 'uncommon', baseStats: {}, affixes: [], enhanceLevel: 0, socketCount: 0 });

test('套装补缺按本人穿戴计数，不借队友装备，过滤无法穿戴的行囊部位', () => {
  const p = { ...createInitialPlayer(7), roster: { hero: { ...defaultProgress('hero'), owned: true },
    huangzhong: { ...defaultProgress('huangzhong'), owned: true } },
    inventory: [piece('worn', 'weapon'), piece('ally', 'head'), piece('bag', 'feet'), piece('high', 'chest', 'set_tiebi', 81)],
    characterEquip: { hero: { weapon: 'worn' }, huangzhong: { head: 'ally' } } };
  const saved = structuredClone(p), plan = setForgePlan(p, 'hero', 'set_tiebi')!;
  assert.equal(plan.count, 1);
  assert.equal(plan.slots.find(row => row.slot === 'weapon')!.equipped, true);
  assert.equal(plan.slots.find(row => row.slot === 'head')!.availableId, undefined);
  assert.equal(plan.slots.find(row => row.slot === 'feet')!.availableId, 'bag');
  assert.equal(plan.slots.find(row => row.slot === 'chest')!.availableId, undefined);
  assert.equal(plan.slots.find(row => row.slot === 'weapon')!.countAfter, 1);
  assert.deepEqual(plan.slots.find(row => row.slot === 'head')!.gainedBonuses, ['2件·铁壁骨：格挡+4% · 韧性+4%']);
  assert.equal(setForgePlan(p, 'unknown', 'set_tiebi'), undefined);
  assert.equal(setForgePlan(p, 'hero', 'unknown'), undefined);
  assert.deepEqual(p, saved, '查看补缺不修改库存或装备');
});

test('补件提示同时列出新套装收益和被替换套装损失，兼容旧套装别名', () => {
  const p = { ...createInitialPlayer(7), inventory: [piece('a', 'weapon', 'set_demo_1'),
    piece('b', 'head', 'set_pojun'), piece('c', 'feet')], characterEquip: { hero: { weapon: 'a', head: 'b', feet: 'c' } } };
  const row = setForgePlan(p, 'hero', 'set_tiebi')!.slots.find(row => row.slot === 'head')!;
  assert.equal(row.countAfter, 2);
  assert.deepEqual(row.gainedBonuses, ['2件·铁壁骨：格挡+4% · 韧性+4%']);
  assert.deepEqual(row.lostBonuses, ['2件·破军锋：终伤+4% · 穿透+8']);
  assert.equal(setForgePlan(p, 'hero', 'set_demo_1')!.count, 2);
});

test('锻造拒绝战斗中、未清结算及异常碎片库存，失败不修改任何状态', () => {
  const p = { ...createInitialPlayer(7), equipmentFragments: 24 };
  const battle = createBattle(buildPlayerParty(p), p.seed, 0);
  const opened = startBattleSession(p, battle, { source: 'dungeon', dungeonId: 'gear_break_wall', id: 'forge-block', returnTo: 'hub' });
  assert.ok(opened.ok);
  for (const state of [opened.state, { ...opened.state, battleSession: { ...opened.state.battleSession!, phase: 'settled' as const } },
    ...[NaN, Infinity, -1, 12.5].map(equipmentFragments => ({ ...p, equipmentFragments }))]) {
    const result = forgeSourceEquipment(state, 'gear_break_wall', 'head', { setId: 'set_tiebi' });
    assert.equal(result.ok, false);
    assert.equal(result.state, state);
    if (state.battleSession) {
      assert.equal(tryEnhance(state, 'any').state, state);
      assert.equal(tryEnhanceTo(state, 'any', 5).state, state);
      assert.equal(inheritEnhance(state, 'any', 'other').state, state);
      assert.equal(tryDisassemble(state, 'any').state, state);
      assert.equal(reforgeT3(state, 'any').state, state);
      assert.equal(brewPills(state, 1).state, state);
    }
  }
});
