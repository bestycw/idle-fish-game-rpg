import test from 'node:test';
import assert from 'node:assert/strict';
import { journey } from '../report-m2-journey.mjs';

test('自然成长观察分支即使改动副本，也不污染主档路线和收益', () => {
  const base = journey(73, 10);
  const observed = journey(73, 10, p => {
    p.inventory.length = 0;
    p.gold = 999999;
    p.formation = {};
    p.currencies.ticket = 999999;
  });
  assert.deepEqual(observed, base);
});
