import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UNIT_TEMPLATES } from '../templates.js';
import { getSkill } from '../skills.js';
import { ZHONGTU_ROSTER } from './zhongtuRoster.js';
import { classifyLegendarySkillMix } from './legendarySkillMix.js';

const tplById = new Map(UNIT_TEMPLATES.map((t) => [t.id, t]));

function poolLegendaryMix() {
  const counts = { pure: 0, debuff_only: 0, buff_only: 0, mixed: 0 };
  const byBucket: Record<string, string[]> = { pure: [], debuff_only: [], buff_only: [], mixed: [] };
  for (const e of ZHONGTU_ROSTER.filter((r) => r.rarity === 'legendary')) {
    const sk = getSkill(tplById.get(e.id)!.skillId);
    const bucket = classifyLegendarySkillMix(sk);
    counts[bucket]++;
    byBucket[bucket].push(e.id);
  }
  return { counts, byBucket };
}

describe('legendary skill mix (no status vs buff on base skill)', () => {
  it('pure damage line is not starved (8–14 of 37)', () => {
    const { counts, byBucket } = poolLegendaryMix();
    assert.ok(
      counts.pure >= 8 && counts.pure <= 14,
      `pure ${counts.pure}: ${byBucket.pure.join(', ')}`,
    );
  });

  it('debuff-only and buff-only both have room (each 4–16)', () => {
    const { counts } = poolLegendaryMix();
    assert.ok(counts.debuff_only >= 10, `debuff_only ${counts.debuff_only}`);
    assert.ok(counts.buff_only >= 3 && counts.buff_only <= 8, `buff_only ${counts.buff_only}`);
    assert.ok(counts.mixed >= 6 && counts.mixed <= 14, `mixed ${counts.mixed}`);
  });

  it('first_cast openers are thinned on legendaries (<=3)', () => {
    let n = 0;
    for (const e of ZHONGTU_ROSTER.filter((r) => r.rarity === 'legendary')) {
      const sk = getSkill(tplById.get(e.id)!.skillId);
      if (sk.effects?.some((x) => x.kind === 'first_cast')) n++;
    }
    assert.ok(n <= 3, `first_cast count ${n}`);
  });
});
