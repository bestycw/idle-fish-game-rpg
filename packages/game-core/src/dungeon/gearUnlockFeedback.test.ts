import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { listRegionChallenges, selectRegionChallenge, resolveRegionChallengeWin } from '../chapter/region.js';
import { isContentUnlocked } from '../chapter/progress.js';
import { gearUnlocksForRegionClear } from './gearDungeonDisplay.js';

it('first boss unlock feedback only lists newly available real equipment sources', () => {
  const initial = createInitialPlayer(7);
  const boss = listRegionChallenges(initial).find(choice => choice.finale)!;
  const result = resolveRegionChallengeWin(selectRegionChallenge(initial, boss.id)!)!;
  const rows = gearUnlocksForRegionClear(result.state, result.settlement.firstClearChapter!.order, 'xianxia');
  assert.ok(rows.length > 0);
  for (const row of rows) {
    assert.equal(isContentUnlocked(initial, 'dungeon', row.dungeonId), false);
    assert.equal(isContentUnlocked(result.state, 'dungeon', row.dungeonId), true);
    assert.equal(row.view.id, row.dungeonId);
    assert.ok(row.view.lootPreview.length > 0);
  }
  assert.equal(gearUnlocksForRegionClear(initial, 1, 'xianxia').length, 0);
  assert.equal(gearUnlocksForRegionClear(result.state, 0, 'xianxia').length, 0);
  assert.equal(gearUnlocksForRegionClear(result.state, 1.5, 'xianxia').length, 0);
});

it('later clear feedback never repeats sources from earlier regions', () => {
  const initial = createInitialPlayer(7);
  const state = { ...initial, chapterCleared: 4 };
  const rows = gearUnlocksForRegionClear(state, 4, 'wuxia');
  for (const row of rows) assert.equal(isContentUnlocked({ ...state, chapterCleared: 3 }, 'dungeon', row.dungeonId), false);
  const original = structuredClone(state);
  gearUnlocksForRegionClear(state, 1, 'cyberpunk');
  assert.deepEqual(state, original);
});
