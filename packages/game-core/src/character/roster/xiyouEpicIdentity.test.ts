import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getSkill } from '../skills.js';
import { ZHONGTU_ROSTER } from './zhongtuRoster.js';

const XIYOU_EPIC_IDS = ZHONGTU_ROSTER.filter((e) => e.circleId === 'xiyou' && e.rarity === 'epic').map(
  (e) => e.id,
);

describe('xiyou epic expand identity', () => {
  it('pool has honghaier and bajie epics', () => {
    assert.ok(XIYOU_EPIC_IDS.includes('honghaier'));
    assert.ok(XIYOU_EPIC_IDS.includes('bajie'));
  });

  it('honghaier is row burn not first_cast opener', () => {
    const sk = getSkill('skill_honghaier');
    assert.match(sk.name, /三昧|真火/);
    assert.equal(sk.targetPattern, 'row_front');
    assert.equal(sk.applyStatus?.[0]?.statusId, 'burn');
    assert.equal(sk.effects?.some((e) => e.kind === 'first_cast'), false);
    assert.match(sk.softModes?.[0]?.copy ?? '', /灼烧|真火/);
  });

  it('bajie is taunt guard not first_strike kit', () => {
    const sk = getSkill('skill_bajie');
    assert.match(sk.name, /九齿镇岳/);
    assert.ok(sk.applyStatus.some((s) => s.statusId === 'taunt'));
    assert.equal(sk.effects?.some((e) => e.kind === 'first_cast'), false);
    assert.match(sk.softModes?.[0]?.copy ?? '', /残血|反噬/);
  });

  it('shaseng common tank distinct from bajie', () => {
    const sha = getSkill('skill_shaseng');
    const bj = getSkill('skill_bajie');
    assert.match(sha.name, /流沙/);
    assert.notEqual(sha.name, bj.name);
    assert.equal(sha.softModes?.[0]?.when?.kind, 'self_hp_below');
    assert.equal(bj.softModes?.[0]?.when?.kind, 'self_hp_below');
    assert.notEqual(sha.softModes?.[0]?.copy, bj.softModes?.[0]?.copy);
  });
});
