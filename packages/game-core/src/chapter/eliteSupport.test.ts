import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';
import { listRegionChallenges, selectRegionChallenge, resolveRegionChallengeWin } from './region.js';
import { isCh1FirstUnitElite, applyCh1EliteDefeatReward, grantCh1EliteVictorySupport } from './ch1TeachGate.js';
import type { PlayerState } from '../shared/types.js';
import { resolveChapterBattleAfterWin } from './progress.js';

function firstElite() {
  const player = skipPrologueToMainline(createInitialPlayer(7));
  const choice = listRegionChallenges(player).find(row => isCh1FirstUnitElite(selectRegionChallenge(player, row.id)!))!;
  return selectRegionChallenge(player, choice.id)!;
}

test('first elite victory receives the same once-only support without defeat dialogue', () => {
  const player = firstElite();
  const result = resolveRegionChallengeWin(player)!;
  assert.equal(result.state.currencies.ticket, player.currencies.ticket + 1);
  assert.equal(result.settlement.ticket, 1);
  assert.equal(result.state.tutorialFlags?.ch1EliteTicketGranted, true);
  assert.notEqual(result.state.tutorialFlags?.ch1EliteDialoguePending, true);
  assert.equal(grantCh1EliteVictorySupport(result.state), result.state);
});

test('defeat and victory share a single support mark, even across save reload', () => {
  const player = firstElite();
  const defeated = applyCh1EliteDefeatReward(player).state;
  assert.equal(grantCh1EliteVictorySupport(defeated), defeated);
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save: (next: PlayerState) => { saved = JSON.parse(JSON.stringify(next)); }, clear: () => undefined };
  persistPlayer(adapter, defeated);
  const restored = loadOrCreatePlayer(adapter);
  const choice = listRegionChallenges(restored).find(row => isCh1FirstUnitElite(selectRegionChallenge(restored, row.id)!))!;
  const result = resolveRegionChallengeWin(selectRegionChallenge(restored, choice.id)!)!;
  assert.equal(result.settlement.ticket, 0);
  assert.equal(result.state.currencies.ticket, defeated.currencies.ticket);
});

test('ordinary guard victories do not become an unlimited ticket source', () => {
  const player = firstElite();
  const guard = listRegionChallenges(player).find(row => row.waveIndex === 0 && !row.finale)!;
  const selected = selectRegionChallenge(player, guard.id)!;
  const result = resolveRegionChallengeWin(selected)!;
  assert.equal(result.settlement.ticket, 0);
  assert.equal(grantCh1EliteVictorySupport(selected), selected);
});

test('legacy consecutive route grants support for the defeated elite, not the next wave', () => {
  const elite = firstElite();
  const second = { ...elite, regionChallenge: undefined, chapterBattleWaveIndex: 1 };
  const beforeElite = resolveChapterBattleAfterWin(second);
  assert.equal(beforeElite.ok, true);
  if (!beforeElite.ok) return;
  assert.equal(beforeElite.state.chapterBattleWaveIndex, 2);
  assert.equal(beforeElite.settlement.ticket, 0);
  assert.notEqual(beforeElite.state.tutorialFlags?.ch1EliteTicketGranted, true);
  const afterElite = resolveChapterBattleAfterWin(beforeElite.state);
  assert.equal(afterElite.ok, true);
  if (!afterElite.ok) return;
  assert.equal(afterElite.settlement.ticket, 1);
  assert.equal(afterElite.state.tutorialFlags?.ch1EliteTicketGranted, true);
});
