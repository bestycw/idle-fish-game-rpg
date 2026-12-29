import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rollEquipmentDropCount } from './gearEquipRolls.js';
import { createRng } from '../shared/rng.js';

test('later additional rolls remain independent when the earlier extra fails', () => {
  const values = [.99, .01];
  assert.equal(rollEquipmentDropCount({ next: () => values.shift()! }, [1, .22, .06]), 2);
  assert.equal(values.length, 0);
});

test('both successful extras create three pieces, not a separate signature reward', () => {
  assert.equal(rollEquipmentDropCount({ next: () => .01 }, [1, .22, .06]), 3);
  assert.equal(rollEquipmentDropCount({ next: () => .99 }, [1, .22, .06]), 1);
});

test('normal base count matches independent 22% and 6% rolls statistically', () => {
  const rng = createRng(1337);
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < 20000; i++) counts[rollEquipmentDropCount(rng, [1, .22, .06])]!++;
  const mean = counts.reduce((sum, count, pieces) => sum + count * pieces, 0) / 20000;
  assert.ok(mean > 1.265 && mean < 1.295, `mean ${mean}`);
  assert.ok(counts[3]! / 20000 > .010 && counts[3]! / 20000 < .017);
});
