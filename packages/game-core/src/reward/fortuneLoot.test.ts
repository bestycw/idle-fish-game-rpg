import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyFortuneToEquipRollChances,
  applyFortuneToRarityWeights,
  fortuneAffixDoubleRollChance,
} from './fortuneLoot.js';

describe('fortuneLoot', () => {
  it('boosts epic/legendary weights with fortune', () => {
    const out = applyFortuneToRarityWeights({ rare: 40, epic: 30, legendary: 10 }, 120);
    assert.ok((out.epic ?? 0) > 30);
    assert.ok((out.legendary ?? 0) > 10);
    assert.equal(out.rare, 40);
  });

  it('boosts extra equip roll slots', () => {
    const base = [1, 0.2, 0.05];
    const boosted = applyFortuneToEquipRollChances(base, 100);
    assert.equal(boosted[0], 1);
    assert.ok(boosted[1]! > base[1]!);
  });

  it('affix double roll chance scales with fortune', () => {
    assert.ok(fortuneAffixDoubleRollChance(0) === 0);
    assert.ok(fortuneAffixDoubleRollChance(100) > 0.1);
  });
});
