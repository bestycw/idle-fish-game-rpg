import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createUnitFromTemplate } from '../character/factory.js';
import { getTemplate } from '../character/templates.js';
import {
  conditionHealMult,
  conditionIncomingMult,
  conditionOutgoingMult,
  consumeTempoBonus,
  conditionSpeedMultiplier,
  prepareTempoAction,
} from './conditionRuntime.js';

function unit(id: string, slot: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9) {
  return createUnitFromTemplate(getTemplate(id)!, slot);
}

describe('conditionRuntime', () => {
  it('applies skill_power only on skill hits and caps outgoing', () => {
    const actor = unit('zhaoyun', 8);
    const target = unit('zhangfei', 1);
    actor.conditionAffixes = [
      { defId: 'skill_power', name: '技能威力', value: 0.2, min: 0.08, max: 0.14 },
      { defId: 'skill_power', name: '技能威力', value: 0.2, min: 0.08, max: 0.14 },
    ];
    assert.equal(conditionOutgoingMult(actor, target, 'attack'), 1);
    assert.equal(conditionOutgoingMult(actor, target, 'skill'), 1.35);
  });

  it('vs_front / vs_back look at the target row', () => {
    const actor = unit('zhaoyun', 8);
    const front = unit('zhangfei', 1);
    const back = unit('huatuo', 8);
    actor.conditionAffixes = [
      { defId: 'vs_front', name: '对前排', value: 0.1, min: 0.1, max: 0.16 },
    ];
    assert.ok(conditionOutgoingMult(actor, front, 'attack') > 1);
    assert.equal(conditionOutgoingMult(actor, back, 'attack'), 1);
  });

  it('incoming reduce and back-row taken stack as separate multipliers', () => {
    const target = unit('zhangfei', 1);
    const fromBack = unit('zhaoyun', 8);
    target.conditionAffixes = [
      { defId: 'dmg_taken_reduce', name: '受伤害减少', value: 0.08, min: 0.04, max: 0.08 },
      { defId: 'dmg_taken_from_back', name: '受后排伤害减少', value: 0.1, min: 0.06, max: 0.12 },
    ];
    assert.ok(Math.abs(conditionIncomingMult(target, fromBack) - 0.92 * 0.9) < 1e-9);
  });

  it('heal uses skill_power', () => {
    const healer = unit('huatuo', 5);
    healer.conditionAffixes = [
      { defId: 'skill_power', name: '技能威力', value: 0.1, min: 0.08, max: 0.14 },
    ];
    assert.equal(conditionHealMult(healer), 1.1);
  });

  it('momentum is prepared from previous body actions and consumed once', () => {
    const actor = unit('zhaoyun', 2);
    const ally = unit('huatuo', 8);
    actor.conditionAffixes = [
      { defId: 'momentum', name: '蓄势', value: 0.04, min: 0.03, max: 0.05 },
    ];
    prepareTempoAction({
      player: { units: [actor, ally] },
      enemy: { units: [] },
      actedUids: [ally.uid],
    } as never, actor);
    assert.deepEqual(consumeTempoBonus(actor, 'attack'), { total: 0.04, momentum: 0.04, finale: 0, stacks: 1 });
    assert.deepEqual(consumeTempoBonus(actor, 'attack'), { total: 0, momentum: 0, finale: 0, stacks: 0 });
  });

  it('momentum caps at four bodies and ignores shadows', () => {
    const actor = unit('zhaoyun', 2);
    const others = [unit('huatuo', 8), unit('zhangfei', 1), unit('huangzhong', 3), unit('xushu', 7), unit('zhaoyun', 9)];
    const shadow = { ...unit('zhaoyun', 6), shadeOf: actor.uid };
    actor.conditionAffixes = [
      { defId: 'momentum', name: '蓄势', value: 0.05, min: 0.03, max: 0.05 },
    ];
    prepareTempoAction({
      player: { units: [actor, ...others.slice(0, 2), shadow] },
      enemy: { units: others.slice(2) },
      actedUids: [...others.map((u) => u.uid), shadow.uid],
    } as never, actor);
    assert.deepEqual(consumeTempoBonus(actor, 'skill'), { total: 0.2, momentum: 0.2, finale: 0, stacks: 4 });
  });

  it('tempo shares the 35 percent condition cap', () => {
    const actor = unit('zhaoyun', 2);
    const target = unit('zhangfei', 1);
    actor.conditionAffixes = [
      { defId: 'vs_front', name: '对前排', value: 0.16, min: 0.1, max: 0.16 },
    ];
    assert.equal(conditionOutgoingMult(actor, target, 'attack', 0.3), 1.35);
  });

  it('dull halves runtime speed without changing the base stat', () => {
    const actor = unit('zhaoyun', 2);
    const base = actor.spd;
    actor.conditionAffixes = [
      { defId: 'dull', name: '迟钝', value: 0.14, min: 0.12, max: 0.15 },
    ];
    assert.equal(conditionSpeedMultiplier(actor.conditionAffixes), 0.5);
    assert.equal(actor.spd, base);
  });
});
