import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buyCaveMarketOffer,
  claimOnboardingMilestone,
  createInitialPlayer,
  loadOrCreatePlayer,
  mountSoulAspect,
  persistPlayer,
  unlockSoulAspect,
  type PlayerState,
  type SaveAdapter,
} from '../index.js';

function createMemoryAdapter(): SaveAdapter {
  let raw: string | null = null;
  return {
    load() {
      return raw ? (JSON.parse(raw) as PlayerState) : null;
    },
    save(state: PlayerState) {
      raw = JSON.stringify(state);
    },
    clear() {
      raw = null;
    },
  };
}

describe('save/player persistence round-trip', () => {
  it('preserves soulAspects, caveMarket, onboardingClaims, and daoCodex across reload', () => {
    const adapter = createMemoryAdapter();
    let state = createInitialPlayer();
    state = {
      ...state,
      gold: 5000,
      wins: 3,
      chapterCleared: 2,
      roster: {
        ...state.roster,
        hero: { ...state.roster.hero!, level: 40, breakthroughTier: 1 },
      },
      daoCodex: {
        discoveredResonances: ['shadowTempest', 'mirrorThunder'],
        revealedClues: ['enlighten_twin'],
        mindset: 9,
      },
    };

    const unlocked = unlockSoulAspect(state, 'aspect_libai');
    state = unlocked.state;
    const mounted = mountSoulAspect(state, 'hero', 'aspect_libai');
    assert.equal(mounted.ok, true);
    state = mounted.state;

    const bought = buyCaveMarketOffer(state, 'offer_rations');
    assert.equal(bought.ok, true);
    state = bought.state;

    const claimed = claimOnboardingMilestone(state, 'ob_first_expedition');
    assert.equal(claimed.ok, true);
    state = claimed.state;

    persistPlayer(adapter, state);
    const reloaded = loadOrCreatePlayer(adapter);

    assert.equal(reloaded.soulAspects?.owned.aspect_libai?.rank, 1);
    assert.equal(reloaded.soulAspects?.mounted.hero, 'aspect_libai');
    assert.equal(reloaded.caveMarket?.purchased.offer_rations, 1);
    assert.ok(reloaded.onboardingClaims?.includes('ob_first_expedition'));
    assert.deepEqual(reloaded.daoCodex?.discoveredResonances, ['shadowTempest', 'mirrorThunder']);
    assert.deepEqual(reloaded.daoCodex?.revealedClues, ['enlighten_twin']);
    assert.equal(reloaded.daoCodex?.mindset, 9);
  });
});
