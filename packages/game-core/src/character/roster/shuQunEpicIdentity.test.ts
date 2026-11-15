import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getSkill } from '../skills.js';

describe('shu / qunxiong epic expand identity', () => {
  it('machao backline mark_prey; zhaoyun also mark but different soft', () => {
    const ma = getSkill('skill_machao');
    const zy = getSkill('skill_zhaoyun_longdan');
    assert.equal(ma.focusPolicy, 'backline');
    assert.equal(ma.applyStatus?.[0]?.statusId, 'mark_prey');
    assert.equal(zy.applyStatus?.[0]?.statusId, 'mark_prey');
    assert.notEqual(ma.softModes?.[0]?.copy, zy.softModes?.[0]?.copy);
  });

  it('huangzhong sniper without first_cast opener', () => {
    const sk = getSkill('skill_huangzhong');
    assert.match(sk.name, /穿杨|百步/);
    assert.equal(sk.effects?.some((e) => e.kind === 'first_cast'), false);
    assert.ok(sk.effects?.some((e) => e.kind === 'vs_high_hp'));
  });

  it('guojia slow into qi_drought; zhuge has qi_drought base', () => {
    const gj = getSkill('skill_guojia');
    const zg = getSkill('skill_zhuge_qimen');
    assert.equal(gj.applyStatus?.[0]?.statusId, 'slow');
    assert.equal(zg.applyStatus?.[0]?.statusId, 'qi_drought');
    assert.match(gj.softModes?.[0]?.copy ?? '', /十胜|迟滞/);
  });

  it('xuchu taunt shield; zhangliao col shred', () => {
    assert.ok(getSkill('skill_xuchu').applyStatus.some((s) => s.statusId === 'taunt'));
    assert.equal(getSkill('skill_zhangliao').targetPattern, 'col_focus');
    assert.equal(getSkill('skill_diaochan').applyStatus?.[0]?.statusId, 'havoc');
  });
});
