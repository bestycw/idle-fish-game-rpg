import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as g from '../../packages/game-core/dist/index.js';
import { cases, makeFixture, fixedReport, inspectBattle, substituteOwned, naturalReport } from '../report-partner-substitutes.mjs';

test('固定伙伴对照只替换一人，规则开关不改变面板或投入', () => {
  for (const spec of cases) {
    const p = makeFixture(17000, spec.low, spec), off = makeFixture(17000, spec.low, spec, false);
    const stats = state => g.buildPlayerParty(state).map(u => [u.templateId, u.slot, u.atk, u.maxHp, u.def, u.res, u.spd]);
    assert.deepEqual(stats(p), stats(off));
    assert.equal(Object.keys(p.formation).length, 3);
    assert.ok(Object.values(p.roster).every(r => r.level === 5 && r.star === 0 && !r.cultivationNodes));
    assert.equal(p.inventory.length, 6);
  }
});

test('只统计我方施给敌方的禁疗，敌我同名不影响归属', () => {
  const units = [{ uid: 'own', templateId: 'hero' }], enemy = [{ uid: 'enemy' }];
  const battle = { status: 'won', turn: 1, player: { units }, enemy: { units: enemy }, events: [
    { code: 'status_apply', payload: { actorUid: 'own', targetUid: 'enemy', status: '禁疗' } },
    { code: 'status_apply', payload: { actorUid: 'enemy', targetUid: 'own', status: '禁疗' } },
    { code: 'status_apply', payload: { actorUid: 'own', targetUid: 'own', status: '禁疗' } },
  ] };
  assert.equal(inspectBattle(battle, 'hero').block, 1);
});

test('自然替代不凭空拥有伙伴、不复制成长、不回写原档', () => {
  const p = makeFixture(17000, 'huatuo', cases[0]), saved = structuredClone(p);
  assert.equal(substituteOwned(p, 'huatuo', 'tieguaili'), undefined);
  p.roster.tieguaili = { ...g.defaultProgress('tieguaili'), owned: true };
  p.currencies.xiuwei = 0;
  const changed = substituteOwned(p, 'huatuo', 'tieguaili');
  assert.ok(changed);
  assert.equal(changed.player.formation.tieguaili, 5);
  assert.equal(changed.player.formation.huatuo, undefined);
  assert.equal(changed.player.roster.tieguaili.level, 1);
  assert.equal(changed.cost, 0);
  assert.equal(changed.player.characterEquip.tieguaili.weapon, p.characterEquip.huatuo.weapon);
  assert.equal(p.roster.huatuo.level, saved.roster.huatuo.level);
  assert.equal(p.characterEquip.tieguaili, undefined);
  assert.deepEqual(p.formation, saved.formation);
});

test('报告保留低高品及规则关停对照，天然开放图才进入困难样本', () => {
  const rows = fixedReport(2);
  assert.equal(rows.length, cases.length * 3);
  for (const row of rows) {
    assert.equal(row.普通.场次, 2);
    assert.equal(row.普通移除规则.场次, 2);
    assert.equal(row.高品.场次, 2);
    assert.equal(row.高品移除规则.场次, 2);
  }
  assert.ok(rows.some(row => row.方向 === '攻击器纹提供禁疗' && row.高品.敌方禁疗施加次数 > 0),
    '原生禁疗也必须带角色UID，不能把实际施加漏计为零');
  assert.equal(naturalReport(1, 10)[0].档数, 1);
});
