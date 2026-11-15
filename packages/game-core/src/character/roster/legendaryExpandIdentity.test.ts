import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEEP_TEMPLATE_IDS } from '../templates.js';
import { getSkill } from '../skills.js';
import { ZHONGTU_ROSTER } from './zhongtuRoster.js';

const ROSTER_EXPAND_LEGENDARIES = ZHONGTU_ROSTER.filter(
  (e) => e.rarity === 'legendary' && !new Set<string>(DEEP_TEMPLATE_IDS).has(e.id),
).map((e) => e.id);

function expandFingerprint(id: string): string {
  const sk = getSkill(`skill_${id}`);
  const when = sk.softModes?.[0]?.when;
  const status =
    when && 'statusId' in when ? when.statusId : when?.kind === 'target_has_shield' ? 'shield' : '';
  const prim = sk.applyStatus?.[0]?.statusId ?? 'none';
  return `${when?.kind ?? 'none'}|${status}|${prim}|${sk.softModes?.[0]?.copy ?? ''}`;
}

describe('legendary expand identity (roster pool)', () => {
  it('pool expand legendaries have distinct hook fingerprints', () => {
    const fps = ROSTER_EXPAND_LEGENDARIES.map((id) => expandFingerprint(id));
    assert.equal(
      new Set(fps).size,
      fps.length,
      `dup: ${ROSTER_EXPAND_LEGENDARIES.filter((id, i) => fps.indexOf(expandFingerprint(id)) !== i).join(', ')}`,
    );
  });

  it('zhangliang silence chain is not xiwangmu sleep chain', () => {
    const zl = getSkill('skill_zhangliang');
    const xw = getSkill('skill_xiwangmu');
    const zWhen = zl.softModes?.[0]?.when;
    const xWhen = xw.softModes?.[0]?.when;
    assert.equal(zWhen?.kind, 'target_has_status');
    assert.equal(xWhen?.kind, 'target_has_status');
    assert.equal(zWhen?.kind === 'target_has_status' ? zWhen.statusId : '', 'silence');
    assert.equal(xWhen?.kind === 'target_has_status' ? xWhen.statusId : '', 'sleep');
    assert.notEqual(zl.softModes?.[0]?.copy, xw.softModes?.[0]?.copy);
  });

  it('hanxin targets enemy hp; caocao/simayi target qi_drought', () => {
    assert.equal(getSkill('skill_hanxin').softModes?.[0]?.when?.kind, 'target_hp_below');
    const caoWhen = getSkill('skill_caocao').softModes?.[0]?.when;
    const simWhen = getSkill('skill_simayi').softModes?.[0]?.when;
    assert.equal(caoWhen?.kind === 'target_has_status' ? caoWhen.statusId : '', 'qi_drought');
    assert.equal(simWhen?.kind === 'target_has_status' ? simWhen.statusId : '', 'qi_drought');
    assert.notEqual(
      getSkill('skill_caocao').softModes?.[0]?.copy,
      getSkill('skill_simayi').softModes?.[0]?.copy,
    );
  });
});
