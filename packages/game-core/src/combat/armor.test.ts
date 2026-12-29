import assert from 'node:assert/strict';
import { it } from 'node:test';
import { damageAfterArmor } from './armor.js';

it('armor reduces damage smoothly without a subtractive one-point cliff', () => {
  assert.equal(damageAfterArmor(20, 0), 20);
  assert.equal(damageAfterArmor(20, 60), 4);
  assert.ok(damageAfterArmor(20, 20) > damageAfterArmor(20, 60));
  assert.ok(damageAfterArmor(40, 60) > damageAfterArmor(20, 60) * 2);
});
it('armor preserves scaling and rejects zero damage', () => {
  assert.equal(damageAfterArmor(0, 100), 0);
  assert.equal(damageAfterArmor(20, -10), 20);
  assert.ok(Math.abs(damageAfterArmor(200, 600) / damageAfterArmor(20, 60) - 10) < 1e-9);
});
