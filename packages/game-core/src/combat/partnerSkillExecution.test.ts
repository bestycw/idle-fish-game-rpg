import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUnitFromTemplate } from '../character/factory.js';
import { getSkill } from '../character/skills.js';
import { getTemplate } from '../character/templates.js';
import { createBattle, stepAuto } from './combat.js';
import { huntBattleReadout } from './huntReadout.js';
import { skillAction } from './skillAction.js';

function scene(id: string) {
  const battle = createBattle([createUnitFromTemplate(getTemplate(id)!, 2)], 7, 0);
  const actor = battle.player.units[0]!;
  const patient = battle.enemy.units[0]!;
  const medic = {
    ...structuredClone(patient), uid: 'test-medic', name: '试阵医士', slot: 8 as const,
    skill: { ...getSkill('mob_mend'), aiWeight: 1 },
  };
  battle.enemy.units = [patient, medic];
  Object.assign(actor, { spd: 999, qi: actor.maxQi, skill: { ...actor.skill, aiWeight: 1 } });
  Object.assign(patient, { slot: 2, spd: 1, maxHp: 1000, hp: 500, dodge: 0, block: 0 });
  Object.assign(medic, { spd: 50, qi: medic.maxQi, maxHp: 1000, hp: 1000, dodge: 0, block: 0 });
  return { battle, actor, patient, medic };
}

test('直谏命中对位敌人并实际拦下医士给该目标的治疗', () => {
  const { battle, actor, patient, medic } = scene('weizheng');
  assert.equal(actor.skill.name, '直谏禁疗');
  const afterCast = stepAuto(battle, 7);
  assert.ok(afterCast.events.some(e => ['hit', 'crit', 'block'].includes(e.code) &&
    e.payload.actorUid === actor.uid && e.payload.targetUid === patient.uid));
  assert.ok(afterCast.events.some(e => e.code === 'status_apply' && e.payload.actorUid === actor.uid &&
    e.payload.targetUid === patient.uid && e.payload.status === '禁疗'));
  assert.match(afterCast.log.join('\n'), /直谏禁疗/);
  assert.deepEqual(huntBattleReadout(afterCast, 'gear_oil_well')?.notices,
    ['本场已挂禁疗，但没拦到对受伤目标的治疗。']);
  const afterHeal = stepAuto(afterCast, 7);
  assert.equal(afterHeal.events.filter(e => e.code === 'heal_denied' && e.payload.actorUid === medic.uid &&
    e.payload.targetUid === patient.uid).length, 1);
  assert.deepEqual(huntBattleReadout(afterHeal, 'gear_oil_well')?.notices,
    ['敌方有 1 次对受伤目标的治疗被拦下。']);
  const control = structuredClone(afterCast);
  control.enemy.units[0]!.statuses = [];
  assert.ok(stepAuto(control, 7).events.some(e => e.code === 'heal' && e.payload.actorUid === medic.uid &&
    e.payload.targetUid === patient.uid));
});

test('林冲的风雪山神是附加流血的攻击，不会被副模组改为治疗', () => {
  const { battle, actor } = scene('linchong');
  assert.equal(skillAction(actor.skill), 'hit');
  const next = stepAuto(battle, 7);
  assert.ok(next.events.some(e => e.code === 'status_apply' && e.payload.actorUid === actor.uid &&
    e.payload.status === '流血'));
});
