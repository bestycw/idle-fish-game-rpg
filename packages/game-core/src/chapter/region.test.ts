import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer } from '../save/player.js';
import { currentChapterBattleContext } from './battleWaves.js';
import { listRegionChallenges, selectRegionChallenge, resolveRegionChallengeWin } from './region.js';

it('region allows direct boss and side challenges, with one battle and no mandatory story', () => {
  const state = createInitialPlayer(7);
  const choices = listRegionChallenges(state);
  assert.ok(choices.length >= 3);
  const boss = choices.find((choice) => choice.finale)!;
  const selected = selectRegionChallenge(state, boss.id)!;
  assert.equal(currentChapterBattleContext(selected)?.waveTotal, 1);
  const won = resolveRegionChallengeWin(selected)!;
  assert.equal(won.state.chapterCleared, 1);
  assert.ok(won.state.chapterFirstClearClaimed?.includes(1));
  assert.equal(won.state.regionChallenge, undefined);
  assert.equal(resolveRegionChallengeWin(won.state), null);
});

it('side victories remain in same region and can repeat without first-clear grants', () => {
  const state = createInitialPlayer(7);
  const side = listRegionChallenges(state).find((choice) => !choice.finale)!;
  const result = resolveRegionChallengeWin(selectRegionChallenge(state, side.id)!)!;
  assert.equal(result.state.chapterCleared, 0);
  assert.equal(result.settlement.firstClearChapter, undefined);
  assert.ok(result.state.gold > state.gold);
  assert.ok(selectRegionChallenge(result.state, side.id));
  assert.equal(selectRegionChallenge(state, 'invalid'), null);
});

it('active region challenge survives save loading', () => {
  const state = createInitialPlayer(7);
  const selected = selectRegionChallenge(state, listRegionChallenges(state)[0]!.id)!;
  const loaded = loadOrCreatePlayer({ load: () => selected, save: () => {}, clear: () => {} });
  assert.deepEqual(loaded.regionChallenge, selected.regionChallenge);
});
