import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createRng } from '../shared/rng.js';
import { generateEquipment, rerollAffixLine, rerollConditionLine, rerollRareLine } from './generate.js';
import { getRandomAffixDef } from './catalog/randomAffixes.js';
import { getRareAffixDef } from './catalog/rares.js';
import { affixLevelScale } from './catalog/rarity.js';
import { formatAffixLine } from './affixDisplay.js';
import { displayStat, isScaledStatKey } from '../shared/statScale.js';
import type { Equipment } from '../shared/types.js';

function item(): Equipment {
  return {
    id: 'consistency', name: 'test', rarity: 'epic', slot: 'weapon', itemLevel: 1,
    enhanceLevel: 0, socketCount: 0, baseStats: {},
    affixes: [{ defId: 'critRating', name: '暴击', stat: 'critRating', value: 2 }],
    rareAffixes: [{ defId: 'dodge', name: '闪避', stat: 'dodge', value: .01 }],
    conditions: [{ defId: 'vs_front', name: '对前排', value: .04, min: .032, max: .051 }],
  };
}
it('low-level random rerolls obey the same value scale as drops', () => {
  for (let seed = 0; seed < 80; seed++) {
    const result = rerollAffixLine(createRng(seed), item(), 0)!;
    const def = getRandomAffixDef(result.defId)!;
    assert.ok(result.value <= Math.max(1, Math.round(def.max * affixLevelScale(1))),
      `${result.stat}: ${result.value}`);
  }
});
it('low-level rare and condition rerolls obey drop scaling', () => {
  for (let seed = 0; seed < 80; seed++) {
    const rare = rerollRareLine(createRng(seed), item(), 0)!;
    const def = getRareAffixDef(rare.defId)!;
    const pct = ['dodge', 'block', 'lifesteal', 'critResist', 'counter', 'echo'].includes(rare.stat);
    const max = pct ? Math.round(def.max / 100 * affixLevelScale(1) * 1000) / 1000
      : Math.max(1, Math.round(def.max * affixLevelScale(1)));
    assert.ok(rare.value <= max, `${rare.stat}: ${rare.value} > ${max}`);
    const condition = rerollConditionLine(createRng(seed), item(), 0)!;
    assert.ok(condition.value <= .06, `${condition.defId}: ${condition.value}`);
    assert.ok(condition.value >= condition.min && condition.value <= condition.max);
  }
});
it('generated affix displayed ranges contain the actual scaled roll', () => {
  const generated = generateEquipment(createRng(91), 'weapon', { rarity: 'rare', itemLevel: 1 });
  for (const affix of generated.affixes) {
    const formatted = formatAffixLine(affix);
    const bounds = formatted.rangeText.match(/[\d.]+/g)!.map(Number);
    const shown = isScaledStatKey(affix.stat) ? displayStat(affix.value) : affix.value;
    assert.equal(formatted.valueText, `+${shown}`);
    assert.ok(shown >= bounds[0]! && shown <= bounds[1]!,
      `${shown} outside ${formatted.rangeText}`);
  }
});
