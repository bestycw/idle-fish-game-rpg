import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAO_SCHOOLS,
  buildPlayerParty,
  createBattle,
  createInitialPlayer,
  evaluateDaoSchool,
  loadOrCreatePlayer,
  mountSoulAspect,
  persistPlayer,
  resolveActiveDaoSchool,
  setActiveDaoSchool,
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

describe('traits/daoSchools systemic build framework', () => {
  it('defines 4 cohesive schools and evaluates 4 pillars cleanly', () => {
    assert.equal(DAO_SCHOOLS.length, 4);
    let p = createInitialPlayer(42);
    p = setActiveDaoSchool(p, 'shadow').state;
    p = unlockSoulAspect(p, 'aspect_libai').state;
    p = mountSoulAspect(p, 'hero', 'aspect_libai').state;
    p = {
      ...p,
      twin: {
        hasTwin: true,
        arts: [{ key: 'borrow', id: 'hero' }],
      },
      daoCodex: {
        discoveredResonances: ['shadowTempest'],
        revealedClues: [],
        mindset: 4,
      },
    };

    const evalRes = evaluateDaoSchool(p, 'shadow');
    assert.equal(evalRes.completedCount, 3);
    assert.equal(evalRes.tier, 3);
    assert.equal(evalRes.pillars.find((x) => x.id === 'aspect')?.done, true);
    assert.equal(evalRes.pillars.find((x) => x.id === 'art')?.done, true);
    assert.equal(evalRes.pillars.find((x) => x.id === 'resonance')?.done, true);
    assert.equal(resolveActiveDaoSchool(p).school.id, 'shadow');
  });

  it('persists activeDaoSchool across save reload', () => {
    const adapter = createMemoryAdapter();
    let p = createInitialPlayer(99);
    p = setActiveDaoSchool(p, 'thunder').state;
    persistPlayer(adapter, p);
    const reloaded = loadOrCreatePlayer(adapter);
    assert.equal(reloaded.activeDaoSchool, 'thunder');
  });

  it('evaluates 4 pillars read-only without forcing battle lock-in', () => {
    let p = createInitialPlayer(7);
    p = setActiveDaoSchool(p, 'shadow').state;
    p = unlockSoulAspect(p, 'aspect_libai').state;
    p = mountSoulAspect(p, 'hero', 'aspect_libai').state;
    p = {
      ...p,
      twin: {
        hasTwin: true,
        arts: [{ key: 'borrow', id: 'hero' }],
      },
    };
    const evalRes = evaluateDaoSchool(p, 'shadow');
    assert.equal(evalRes.tier, 2);
    const party = buildPlayerParty(p);
    const battle = createBattle(party, 7, 0);
    assert.equal(battle.status, 'ongoing');
  });
});
