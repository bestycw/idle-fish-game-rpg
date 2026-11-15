import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEEP_TEMPLATE_IDS, UNIT_TEMPLATES } from '../templates.js';
import { getSkill } from '../skills.js';
import { ZHONGTU_ROSTER } from './zhongtuRoster.js';

const tplById = new Map(UNIT_TEMPLATES.map((t) => [t.id, t]));

function legendaryRows() {
  return ZHONGTU_ROSTER.filter((e) => e.rarity === 'legendary').map((e) => {
    const sk = getSkill(tplById.get(e.id)!.skillId);
    return { id: e.id, target: sk.targetPattern };
  });
}

describe('legendary target spread (roster 100)', () => {
  it('expand legendaries use at least five target shapes', () => {
    const deep = new Set<string>(DEEP_TEMPLATE_IDS);
    const targets = ZHONGTU_ROSTER.filter((e) => e.rarity === 'legendary' && !deep.has(e.id)).map(
      (e) => getSkill(`skill_${e.id}`).targetPattern,
    );
    assert.equal(targets.length, 13);
    assert.ok(new Set(targets).size >= 5, `expand targets: ${targets.join(', ')}`);
  });

  it('pool legendaries are not single-heavy (<=20 singles)', () => {
    const rows = legendaryRows();
    const single = rows.filter((r) => r.target === 'single').length;
    assert.ok(single <= 20, `single ${single}/37: ${rows.filter((r) => r.target === 'single').map((r) => r.id).join(', ')}`);
    assert.ok(single >= 14, `need enough snipers, got ${single}`);
  });

  it('each non-single shape has at least two legendaries', () => {
    const counts = new Map<string, number>();
    for (const { target } of legendaryRows()) {
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }
    for (const shape of ['all', 'row_front', 'col_focus', 'cross'] as const) {
      const n = counts.get(shape) ?? 0;
      assert.ok(n >= 2, `${shape} only ${n}`);
    }
  });
});
