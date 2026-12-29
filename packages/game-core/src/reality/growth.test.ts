import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer } from '../save/player.js';
import { defaultProgress } from '../character/growth.js';
import { buyRealityFacility, realityView, recordRealityVictory, syncRealityMilestones } from './growth.js';

it('reality milestones are once-only and old saves preserve purchases', () => {
  const initial = createInitialPlayer(7);
  const state = syncRealityMilestones({ ...initial, chapterCleared: 1,
    roster: { ...initial.roster, xushu: { ...defaultProgress('xushu'), owned: true } } });
  assert.equal(realityView(state).progress, 3);
  const bought = buyRealityFacility(state, 'desk');
  assert.ok(bought.ok);
  assert.equal(realityView(syncRealityMilestones(bought.state)).progress, 2);
  assert.equal(buyRealityFacility(bought.state, 'desk').ok, false);
  const loaded = loadOrCreatePlayer({ load: () => bought.state, save: () => {}, clear: () => {} });
  assert.equal(realityView(loaded).progress, 2);
  assert.ok(realityView(loaded).facilities.includes('desk'));
});
it('victories award capped time without duplicate consecutive settlement', () => {
  let state = createInitialPlayer(7);
  for (let i = 0; i < 9; i++) state = recordRealityVictory(state, String(i));
  assert.equal(realityView(state).timeChances, 2);
  assert.equal(realityView(state).victoryRemainder, 2);
  assert.deepEqual(recordRealityVictory(state, '8'), state);
});
it('legacy partial mainline victories receive first-win progress without time windfall', () => {
  const state = syncRealityMilestones({ ...createInitialPlayer(7),
    chapterNodeIndex: 1, chapterBattleWaveIndex: 1 });
  assert.ok(realityView(state).milestones.includes('first_win'));
  assert.equal(realityView(state).timeChances, 0);
  const selected = syncRealityMilestones({ ...createInitialPlayer(7),
    chapterNodeIndex: 1, chapterBattleWaveIndex: 2,
    regionChallenge: { regionOrder: 1, nodeId: 'ch1_n2', waveIndex: 2, finale: false } });
  assert.equal(realityView(selected).victoryCount, 0);
});
