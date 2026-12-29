import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gearDungeonBuildBrief, gearDungeonChoiceBrief, gearDungeonTactics } from './gearTactics.js';
import { createInitialPlayer } from '../save/player.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';
import { defaultProgress } from '../character/growth.js';
import { generateEquipment } from '../equipment/generate.js';
import { equipItem } from '../equipment/equipment.js';
import { createRng } from '../shared/rng.js';
import { generateSignature, signatureGearForDungeon } from '../equipment/sourceLoot.js';

test('三张核心猎装图有清晰且稳定的身份、目标和构筑方向', () => {
  for (const id of ['gear_break_wall', 'gear_arrow_lane', 'gear_oil_well']) {
    const brief = gearDungeonBuildBrief(id);
    assert.ok(brief);
    assert.ok(brief.identity.length >= 4);
    assert.ok(brief.danger.length >= 12);
    assert.ok(brief.objective.length >= 12);
    assert.equal(brief.builds.length, 3);
    assert.ok(gearDungeonTactics(id)?.problem);
  }
});

test('同一副本线的困难档沿用核心定位，不复制一套敌情文案', () => {
  assert.deepEqual(gearDungeonBuildBrief('gear_wall_hard'), gearDungeonBuildBrief('gear_break_wall'));
  assert.deepEqual(gearDungeonBuildBrief('gear_arrow_hard'), gearDungeonBuildBrief('gear_arrow_lane'));
  assert.deepEqual(gearDungeonBuildBrief('gear_oil_furnace'), gearDungeonBuildBrief('gear_oil_well'));
});

function choicePlayer() {
  let p = skipPrologueToMainline(createInitialPlayer(7));
  p = { ...p, formation: { hero: 2, tieguaili: 5, huangzhong: 8 },
    roster: { ...p.roster, tieguaili: { ...defaultProgress('tieguaili'), owned: true },
      huangzhong: { ...defaultProgress('huangzhong'), owned: true } } };
  const item = { ...generateEquipment(createRng(735), 'weapon', { rarity: 'common', itemLevel: 1 }),
    id: 'choice-mender', ruleId: 'return_arrow' as const, arrowVariant: 'mender' as const };
  return equipItem({ ...p, inventory: [...p.inventory, item] }, item.id, 'huangzhong');
}

test('刷本取舍提示读取真实难度掉落池，不把困难专属说成普通掉落', () => {
  const p = choicePlayer();
  const normal = gearDungeonChoiceBrief(p, 'gear_break_wall')!;
  const hard = gearDungeonChoiceBrief(p, 'gear_wall_hard')!;
  assert.match(normal.reward, /破盾息/);
  assert.doesNotMatch(normal.reward, /凝滞锤/);
  assert.match(hard.reward, /凝滞锤/, '困难档优先突出本档新增的专属掉落');
  assert.equal(hard.reward.includes('等'), signatureGearForDungeon('gear_wall_hard').length > 2);
  assert.equal(gearDungeonChoiceBrief(p, 'not-a-dungeon'), undefined);
});

test('渡生提示跟随同列治疗与站位变化，没有条件时不宣称可逆流', () => {
  const p = choicePlayer();
  assert.match(gearDungeonChoiceBrief(p, 'gear_oil_well')!.advice, /铁拐李.*可转溢疗/);
  const apart = { ...p, formation: { ...p.formation, tieguaili: 4 as const } };
  assert.match(gearDungeonChoiceBrief(apart, 'gear_oil_well')!.advice, /暂无同列渡生/);
  const noHealer = { ...p, formation: { hero: 2 as const, huangzhong: 8 as const } };
  assert.match(gearDungeonChoiceBrief(noHealer, 'gear_oil_well')!.advice, /没有主动治疗/);
});

test('毒医不作为逆流治疗来源，副本取舍读取不改变存档', () => {
  const base = choicePlayer();
  const charm = generateSignature(createRng(8),'cleanse_charm',{itemLevel:1});
  const p = equipItem({...base,inventory:[...base.inventory,charm]},charm.id,'tieguaili');
  p.twin = { learned:['regen'], arts:[{key:'poison',id:'tieguaili'}] };
  assert.match(gearDungeonChoiceBrief({...base,twin:p.twin},'gear_oil_well')!.advice,/可转溢疗/);
  const saved = structuredClone(p);
  assert.doesNotMatch(gearDungeonChoiceBrief(p, 'gear_oil_well')!.advice, /可转溢疗/);
  for (const id of ['gear_break_wall', 'gear_arrow_lane', 'gear_oil_well']) gearDungeonChoiceBrief(p, id);
  assert.deepEqual(p, saved);
});
