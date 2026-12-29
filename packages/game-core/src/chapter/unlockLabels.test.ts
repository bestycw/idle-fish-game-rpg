import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CHAPTERS } from './defs.js';
import { formatUnlockSummary } from './unlockLabels.js';

describe('unlockLabels', () => {
  it('summarizes ch2 dungeon and encounter unlocks', () => {
    const ch2 = CHAPTERS.find((c) => c.id === 'ch2');
    assert.ok(ch2);
    const msg = formatUnlockSummary(ch2!.unlocksOnClear);
    assert.match(msg, /落鸦矢道/);
    assert.doesNotMatch(msg, /乱阵林蹊/);
    assert.match(msg, /铁壁灵阵/);
    assert.match(msg, /八题·铁壁灵阵/);
    assert.doesNotMatch(msg, /召唤/);
    assert.ok(msg.length < 320, `toast too long: ${msg.length}`);
  });
  it('first region offers a new route rather than repeating the starting dungeon', () => {
    const ch1 = CHAPTERS.find(c => c.id === 'ch1')!;
    const msg = formatUnlockSummary(ch1.unlocksOnClear);
    assert.match(msg, /乱阵林蹊/);
    assert.doesNotMatch(msg, /盾鸣廊/);
  });
});
