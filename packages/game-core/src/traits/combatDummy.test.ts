import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DUMMY_TARGETS,
  TRIBULATION_MECHANICS,
  createInitialPlayer,
  getDailyTrialSpec,
  loadOrCreatePlayer,
  persistPlayer,
  runDailyTrial,
  runDummySparring,
  setCustomLawAtSlot,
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

describe('traits/combatDummy & endgameTrials', () => {
  it('runs 1-second sparring against all 3 dummies and reports real causal telemetry', () => {
    assert.equal(DUMMY_TARGETS.length, 3);
    assert.equal(TRIBULATION_MECHANICS.length, 10);

    let p = { ...createInitialPlayer(42), wins: 6, chapterCleared: 2 };
    p = setCustomLawAtSlot(p, 0, { cause: 'on_crit', effect: 'heal_party', modifier: 'none' }).state;
    p = setCustomLawAtSlot(p, 1, { cause: 'on_overheal', effect: 'apply_bleed', modifier: 'cross' }).state;

    for (const d of DUMMY_TARGETS) {
      const res = runDummySparring(p, d.id);
      assert.equal(res.dummy.id, d.id);
      assert.ok(res.telemetry.turns >= 1);
      assert.ok(res.telemetry.totalDamage >= 0);
      assert.ok(res.battle.log.some((line) => line.includes('【自编因果法阵生效】')));
      if (d.id === 'swarm_horde') {
        assert.equal(res.battle.enemy.units.length, 5, '五魔群聚桩必须满编 5 名敌人');
      }
      if (d.id === 'thorns_boss') {
        assert.ok(res.battle.enemy.units.some((u) => (u.thorns ?? 0) >= 0.25), '荆棘魔主桩必须具备反伤荆棘');
      }
    }
  });

  it('runs deterministic Daily Seed Trial and persists dailyTrialBest across save reload', () => {
    const adapter = createMemoryAdapter();
    const specA = getDailyTrialSpec('2026-12-27');
    const specB = getDailyTrialSpec('2026-12-27');
    assert.equal(specA.seed, specB.seed);
    assert.equal(specA.title, specB.title);

    let p = { ...createInitialPlayer(99), wins: 5, chapterCleared: 2 };
    const run1 = runDailyTrial(p, '2026-12-27');
    assert.equal(run1.isNewRecord, true);
    assert.equal(run1.state.dailyTrialBest?.day, '2026-12-27');

    persistPlayer(adapter, run1.state);
    const reloaded = loadOrCreatePlayer(adapter);
    assert.equal(reloaded.dailyTrialBest?.day, '2026-12-27');
    assert.equal(reloaded.dailyTrialBest?.bestTurns, run1.telemetry.turns);
  });
});
