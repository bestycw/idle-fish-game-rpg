import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEEP_TEMPLATE_IDS } from './templates.js';
import { getSkill } from './skills.js';
import { getTemplate } from './templates.js';

/** 批次 A 深做：机制指纹应可区分（pattern + 主状态 + 首条 soft when） */
const BATCH_A = [
  'hero',
  'zhaoyun',
  'guanyu',
  'lvbu',
  'zhuge',
  'zhouyu',
  'daji',
  'wukong',
  'huatuo',
  'houyi',
] as const;

const BATCH_C = [
  'baigujing',
  'xishi',
  'change',
  'sunbin',
  'nuwa',
  'niumowang',
  'tangseng',
  'tieshan',
] as const;

const BATCH_B = [
  'zhangfei',
  'dianwei',
  'liubei',
  'pangtong',
  'nezha',
  'yangjian',
  'jiangziya',
  'xiangyu',
  'yuefei',
] as const;

function primaryStatus(skill: ReturnType<typeof getSkill>): string {
  return skill.applyStatus?.[0]?.statusId ?? 'none';
}

function softWhenKey(skill: ReturnType<typeof getSkill>): string {
  const w = skill.softModes?.[0]?.when;
  if (!w) return 'none';
  if ('statusId' in w) return `${w.kind}:${w.statusId}`;
  if ('value' in w) return `${w.kind}:${w.value}`;
  return w.kind;
}

function roleTag(skill: ReturnType<typeof getSkill>): string {
  if (skill.tags.includes('heal')) return 'heal';
  if (skill.tags.includes('guard')) return 'guard';
  return 'dmg';
}

export function fingerprint(templateId: string): string {
  const tpl = getTemplate(templateId)!;
  const skill = getSkill(tpl.skillId);
  return `${skill.targetPattern}|${primaryStatus(skill)}|${softWhenKey(skill)}|${roleTag(skill)}`;
}

describe('deep27 batch A identity', () => {
  it('batch A fingerprints are unique', () => {
    const fps = BATCH_A.map((id) => fingerprint(id));
    assert.equal(new Set(fps).size, fps.length, `dup: ${fps.join(', ')}`);
  });

  it('zhaoyun / guanyu / houyi do not share bleed-primary kit', () => {
    for (const id of ['zhaoyun', 'guanyu', 'houyi'] as const) {
      const s = getSkill(getTemplate(id)!.skillId);
      const prim = primaryStatus(s);
      assert.notEqual(prim, 'bleed', `${id} should not be bleed-primary`);
    }
  });

  it('daji is single-target cc chain; zhouyu is row fire', () => {
    const daji = getSkill(getTemplate('daji')!.skillId);
    const zhouyu = getSkill(getTemplate('zhouyu')!.skillId);
    assert.equal(daji.targetPattern, 'single');
    assert.equal(zhouyu.targetPattern, 'row_front');
    assert.equal(daji.applyStatus?.[0]?.statusId, 'charm');
  });

  it('lvbu is execute line; xiangyu is row surround opener', () => {
    const lvbu = getSkill(getTemplate('lvbu')!.skillId);
    const xy = getSkill(getTemplate('xiangyu')!.skillId);
    assert.ok(lvbu.effects?.some((e) => e.kind === 'execute'));
    assert.ok(lvbu.effects?.some((e) => e.kind === 'vs_high_hp'));
    assert.equal(lvbu.effects?.some((e) => e.kind === 'vs_shield'), false);
    assert.ok(xy.effects?.some((e) => e.kind === 'surround'));
    assert.equal(xy.softModes?.[0]?.when?.kind, 'target_hp_below');
    assert.notEqual(fingerprint('lvbu'), fingerprint('xiangyu'));
  });

  it('all deep templates resolve skills', () => {
    for (const id of DEEP_TEMPLATE_IDS) {
      const tpl = getTemplate(id);
      assert.ok(tpl, id);
      assert.ok(getSkill(tpl.skillId).name.length >= 2, id);
    }
  });
});

describe('deep27 batch B identity', () => {
  it('batch B fingerprints are unique', () => {
    const fps = BATCH_B.map((id) => fingerprint(id));
    assert.equal(new Set(fps).size, fps.length, `dup: ${BATCH_B.filter((id, i) => fps.indexOf(fingerprint(id)) !== i).join(', ')}`);
  });

  it('nezha stun chain; yangjian shred; zhaoyun mark_prey', () => {
    assert.equal(primaryStatus(getSkill(getTemplate('nezha')!.skillId)), 'stun');
    assert.equal(primaryStatus(getSkill(getTemplate('yangjian')!.skillId)), 'shred');
    assert.equal(primaryStatus(getSkill(getTemplate('zhaoyun')!.skillId)), 'mark_prey');
  });

  it('yuefei chases enemy hp; hanxin expand uses target_hp_below on enemy', () => {
    const yf = getSkill(getTemplate('yuefei')!.skillId);
    assert.equal(yf.softModes?.[0]?.when?.kind, 'target_hp_below');
    const han = getSkill('skill_hanxin');
    assert.equal(han.softModes?.[0]?.when?.kind, 'target_hp_below');
    assert.notEqual(yf.softModes?.[0]?.copy, han.softModes?.[0]?.copy);
  });

  it('liubei / nuwa / tangseng do not share ally_downed opener', () => {
    for (const id of ['liubei', 'tangseng'] as const) {
      assert.notEqual(getSkill(getTemplate(id)!.skillId).softModes?.[0]?.when?.kind, 'ally_downed', id);
    }
    assert.equal(getSkill(getTemplate('nuwa')!.skillId).softModes?.[0]?.when?.kind, 'ally_downed');
  });

  it('pangtong havoc burn; yuefei rank sniper without slow', () => {
    const pt = getSkill(getTemplate('pangtong')!.skillId);
    const yf = getSkill(getTemplate('yuefei')!.skillId);
    assert.equal(pt.applyStatus?.[0]?.statusId, 'havoc');
    const ptWhen = pt.softModes?.[0]?.when;
    assert.equal(ptWhen?.kind === 'target_has_status' ? ptWhen.statusId : '', 'havoc');
    assert.equal(yf.applyStatus?.length ?? 0, 0);
    assert.ok(yf.effects?.some((e) => e.kind === 'vs_rank'));
  });
});

describe('deep27 batch C identity', () => {
  it('batch C fingerprints are unique', () => {
    const fps = BATCH_C.map((id) => fingerprint(id));
    assert.equal(new Set(fps).size, fps.length, `dup: ${BATCH_C.filter((id, i) => fps.indexOf(fingerprint(id)) !== i).join(', ')}`);
  });

  it('baigujing slow→sleep→heal_block; tieshan silence row', () => {
    const bg = getSkill(getTemplate('baigujing')!.skillId);
    const ts = getSkill(getTemplate('tieshan')!.skillId);
    assert.equal(bg.targetPattern, 'row_front');
    assert.equal(bg.applyStatus?.[0]?.statusId, 'slow');
    assert.equal(ts.applyStatus?.[0]?.statusId, 'silence');
    assert.equal(ts.applyStatus?.some((s) => s.statusId === 'slow'), false);
  });

  it('change regen+aegis; nuwa revive; xishi heal_block not charm', () => {
    const ch = getSkill(getTemplate('change')!.skillId);
    const nw = getSkill(getTemplate('nuwa')!.skillId);
    const xs = getSkill(getTemplate('xishi')!.skillId);
    assert.ok(ch.applyStatus?.some((s) => s.statusId === 'regen'));
    assert.ok(ch.effects?.some((e) => e.kind === 'team_shield'));
    assert.equal(nw.softModes?.[0]?.when?.kind, 'ally_downed');
    assert.equal(xs.applyStatus?.[0]?.statusId, 'heal_block');
  });

  it('sunbin shred trap; niumowang team wall', () => {
    const sb = getSkill(getTemplate('sunbin')!.skillId);
    const niu = getSkill(getTemplate('niumowang')!.skillId);
    assert.equal(sb.applyStatus?.[0]?.statusId, 'shred');
    assert.ok(sb.applyStatus?.some((s) => s.statusId === 'unstable'));
    assert.ok(niu.effects?.some((e) => e.kind === 'team_shield'));
  });
});

describe('deep27 full pool fingerprints', () => {
  it('all 27 fingerprints are unique', () => {
    const fps = DEEP_TEMPLATE_IDS.map((id) => fingerprint(id));
    const dupIds: string[] = [];
    for (let i = 0; i < DEEP_TEMPLATE_IDS.length; i++) {
      const fp = fps[i]!;
      const j = fps.indexOf(fp);
      if (j !== i) dupIds.push(`${DEEP_TEMPLATE_IDS[i]}~${DEEP_TEMPLATE_IDS[j]}`);
    }
    assert.equal(new Set(fps).size, fps.length, `collisions: ${dupIds.join('; ')}`);
  });
});
