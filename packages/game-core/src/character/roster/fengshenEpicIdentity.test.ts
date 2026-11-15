import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getSkill } from '../skills.js';

describe('fengshen expand identity', () => {
  it('wenzhong col shred not first_cast bleed', () => {
    const sk = getSkill('skill_wenzhong');
    assert.match(sk.name, /金鞭/);
    assert.equal(sk.targetPattern, 'col_focus');
    assert.equal(sk.applyStatus?.[0]?.statusId, 'shred');
    assert.equal(sk.effects?.some((e) => e.kind === 'first_cast'), false);
  });

  it('zhaogongming qi_drought steal not slow_pin only', () => {
    const sk = getSkill('skill_zhaogongming');
    assert.match(sk.name, /财神|锁脉/);
    assert.equal(sk.applyStatus?.[0]?.statusId, 'qi_drought');
    assert.ok(sk.effects?.some((e) => e.kind === 'steal_qi'));
  });

  it('lijing team shield row slow', () => {
    const sk = getSkill('skill_lijing');
    assert.match(sk.name, /托塔/);
    assert.ok(sk.effects?.some((e) => e.kind === 'team_shield'));
    assert.equal(sk.targetPattern, 'row_front');
  });

  it('leizhenzi cross stun vs wukong cross', () => {
    const lz = getSkill('skill_leizhenzi');
    assert.equal(lz.targetPattern, 'cross');
    assert.equal(lz.applyStatus?.[0]?.statusId, 'stun');
    assert.ok(lz.effects?.some((e) => e.kind === 'vs_back'));
  });
});
