import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';

function scene(all = false) {
  const p = g.createInitialPlayer(2001);
  p.formation = { hero: 2, tieguaili: 8 };
  p.roster.tieguaili = { ...g.defaultProgress('tieguaili'), owned: true };
  const b = g.createBattle(g.buildPlayerParty(p), 7, 0);
  const [hero, healer] = b.player.units as [g.UnitRuntime, g.UnitRuntime];
  for (const u of [...b.player.units, ...b.enemy.units]) {
    Object.assign(u, { effectAffixIds: [], statuses: [], shield: 0, t3State: {}, counter: 0,
      hp: 1000, maxHp: 1000, spd: 1, qi: 0, dodge: 0, block: 0, res: 0, def: 0,
      masteryRating: 0, conditionAffixes: [], secondWind: false, linkHeal: false });
  }
  healer.atk = 100;
  healer.spd = 999;
  healer.qi = healer.maxQi;
  healer.skill = { ...healer.skill, multiplier: 1, targetPattern: all ? 'all' : 'single',
    softModes: undefined, effects: [], applyStatus: [], tags: ['heal'], aiWeight: 1, qiCost: 20 };
  healer.ruleId = 'return_arrow';
  healer.arrowVariant = 'mender';
  b.enemy.units = b.enemy.units.slice(0, 1);
  b.enemy.units[0]!.slot = 2;
  return { b, hero, healer, target: b.enemy.units[0]! };
}
const flows = (b: g.BattleState) => b.events.filter(e => e.payload.source === 'overheal_flow');

test('逆流合计主动治疗的有效溢出，群疗只发一次，伤害不超过自身攻击', () => {
  const { b, healer, target } = scene(true);
  const before = structuredClone(b);
  const end = g.stepAuto(b, 7);
  const [event] = flows(end);
  assert.equal(flows(end).length, 1);
  assert.equal(event?.payload.actorUid, healer.uid);
  assert.equal(event?.payload.targetUid, target.uid);
  assert.equal(event?.payload.overflow, 200);
  assert.equal(event?.payload.amount, 100);
  assert.deepEqual(b, before, '自动战斗不得污染输入快照');
  const report = g.summarizeBattle(end).rows.find(u => u.uid === healer.uid)!;
  assert.equal(report.damage, 100);
  assert.equal(report.healing, 0, '溢出不能计作实际回血');
  assert.deepEqual(g.summarizeBattle(end).overhealFlows, [
    { actor: healer.name, target: target.name, amount: 100, overflow: 200 },
  ]);
});

test('逆流只取未被禁疗的溢出，先补残血，无溢出时零伤害', () => {
  const { b, hero } = scene(true);
  hero.hp = 900;
  let end = g.stepAuto(b, 7);
  assert.equal(flows(end)[0]?.payload.overflow, 100);
  assert.equal(flows(end)[0]?.payload.amount, 60);
  b.player.units.forEach(u => { u.hp = 800; });
  end = g.stepAuto(b, 7);
  assert.equal(flows(end).length, 0);
  assert.equal(end.events.filter(e => e.code === 'heal').length, 2, '确实施法而非跳过行动');
  b.player.units.forEach(u => { u.hp = 900; u.statuses = [{ statusId: 'heal_block', remaining: 3 }]; });
  end = g.stepAuto(b, 7);
  assert.equal(flows(end).length, 0);
  assert.equal(end.events.filter(e => e.code === 'heal_denied').length, 2);
});

test('再生治疗者也可逆流；胸甲再生、毒医、分身和异列渡生不激活', () => {
  const { b, healer, hero } = scene();
  healer.ruleId = undefined;
  b.twin = { kind: 'person', trait: 'regen', actorUid: healer.uid };
  assert.equal(flows(g.stepAuto(b, 7)).length, 1);
  b.twin = { ...b.twin, poisonMedic: true };
  assert.equal(flows(g.stepAuto(b, 7)).length, 0);
  b.twin = { kind: 'chest', trait: 'regen', actorUid: healer.uid };
  assert.equal(flows(g.stepAuto(b, 7)).length, 0);
  b.twin = undefined;
  hero.ruleId = 'return_arrow'; hero.arrowVariant = 'mender';
  assert.equal(flows(g.stepAuto(b, 7)).length, 1);
  hero.slot = 1;
  assert.equal(flows(g.stepAuto(b, 7)).length, 0);
  hero.slot = 2; hero.dead = true; hero.hp = 0;
  assert.equal(flows(g.stepAuto(b, 7)).length, 0);
  hero.dead = false; hero.hp = 1000;
  healer.shadeOf = hero.uid;
  assert.equal(flows(g.stepAuto(b, 7)).length, 0);
});

test('逆流两条来源同时满足不叠加，破盾和致死正常结算，同回合不重复', () => {
  const { b, healer, target } = scene(true);
  b.twin = { kind: 'person', trait: 'regen', actorUid: healer.uid };
  target.shield = 10; target.hp = 5; target.nirvanaHpRatio = .5;
  let end = g.stepAuto(b, 7);
  assert.equal(flows(end).length, 1);
  assert.equal(flows(end)[0]?.payload.absorbed, 10);
  assert.equal(flows(end)[0]?.payload.amount, 15);
  assert.equal(end.enemy.units[0]!.hp, 500);
  assert.equal(end.enemy.units[0]!.dead, false);
  assert.ok(end.events.some(e => e.code === 'unit_revive'));
  end.actedUids = [];
  end.player.units.find(u => u.uid === healer.uid)!.qi = healer.maxQi;
  assert.equal(flows(g.stepAuto(end, 7)).length, 1);
  target.nirvanaHpRatio = undefined;
  end = g.stepAuto(b, 7);
  assert.equal(end.status, 'won');
  assert.equal(end.events.filter(e => e.code === 'unit_down').length, 1);
});

test('毒医本人或同列队友持渡生都不能绕过毒医与逆流的互斥', () => {
  const { b, healer, hero } = scene(true);
  b.twin = { kind: 'person', trait: 'regen', actorUid: healer.uid, poisonMedic: true };
  assert.equal(flows(g.stepAuto(b, 7)).length, 0, '本人持渡生仍为毒医');
  healer.ruleId = undefined;
  hero.ruleId = 'return_arrow'; hero.arrowVariant = 'mender';
  assert.equal(flows(g.stepAuto(b, 7)).length, 0, '同列渡生不解除互斥');
  hero.hp = 950;
  const end = g.stepAuto(b, 7);
  assert.ok(end.events.some(event => event.code === 'heal' && event.payload.source === 'direct_heal'));
  assert.ok(end.enemy.units.some(unit => unit.statuses.some(status => status.statusId === 'poison')),
    '仍保留毒医的实际治疗与施毒');
});

test('禁疗只拦接受者；影子溢出不计逆流，普通队友溢出仍有效', () => {
  const { b, healer, hero } = scene(true);
  healer.hp = 800;
  healer.statuses = [{ statusId: 'heal_block', remaining: 3 }];
  let end = g.stepAuto(b, 7);
  assert.equal(flows(end)[0]?.payload.overflow, 100, '治疗者被禁疗仍可治疗未禁疗的队友');
  assert.equal(end.events.filter(e => e.code === 'heal_denied').length, 1);
  healer.statuses = [];
  healer.hp = healer.maxHp;
  hero.hp = 800;
  const shade = { ...structuredClone(hero), uid: 'shade:test', slot: 7 as const, hp: 1000, shadeOf: hero.uid };
  b.player.units.push(shade);
  end = g.stepAuto(b, 7);
  assert.equal(flows(end)[0]?.payload.overflow, 100, '只计满血治疗者，不计满血影子');
});

test('逆流按目标灵防减伤，优先同列前排，无同列目标才转向其他列', () => {
  const { b, target } = scene(true);
  const other = { ...structuredClone(target), uid: 'other', slot: 1 as const, res: 0 };
  target.res = 100; target.slot = 8;
  b.enemy.units.push(other);
  let end = g.stepAuto(b, 7);
  assert.equal(flows(end)[0]?.payload.targetUid, target.uid);
  assert.ok(Number(flows(end)[0]?.payload.amount) < 100);
  target.dead = true; target.hp = 0;
  end = g.stepAuto(b, 7);
  assert.equal(flows(end)[0]?.payload.targetUid, other.uid);
});
