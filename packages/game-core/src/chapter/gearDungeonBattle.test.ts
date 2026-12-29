import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { grantCharacterExpAndLevel } from '../character/growth.js';
import { buildHuntReplay } from '../session/bagTrial.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';
import { ensureStarterTrialRoster } from '../formation/starterTrial.js';
import { grantStarterEquipmentKit } from '../equipment/starterKit.js';
import { createInitialPlayer } from '../save/player.js';
import { runAutoBattle } from '../combat/combat.js';
import { pickEncounterIndex } from '../dungeon/defs.js';
import { getDungeon } from '../dungeon/defs.js';
import { estimateMainlineExpThroughChapter } from '../reward/battleExp.js';
import { gearDungeonBattlePressure } from './powerSpine.js';

describe('gearDungeonBattlePressure', () => {
  it('first normal dungeon is elite wall, not boss_wall', () => {
    const pool = getDungeon('gear_break_wall').encounterPool;
    assert.deepEqual(pool, ['hunt_wall_patrol']);
  });

  it('first normal dungeon uses unlock band + normal soften (not current chapter)', () => {
    const p = gearDungeonBattlePressure('gear_break_wall');
    assert.ok(p < 0.72, `expected softened pressure, got ${p}`);
    assert.equal(p, 0.48);
  });
  it('actual new-save gear with encounter modifiers allows all starter roles to farm', () => {
    let wins = 0;
    let turns = 0;
    const trials = 80;
    for (let seed = 0; seed < trials; seed++) {
      const state = skipPrologueToMainline(createInitialPlayer(seed));
      const opening = buildHuntReplay(state, 'gear_break_wall', pickEncounterIndex('gear_break_wall', 0))!;
      assert.ok(opening.mixed && opening.shadowRules);
      assert.equal(opening.enemy.units.filter(u => !u.shadeOf && !u.weaponSpiritOf).length, 5);
      const battle = runAutoBattle(opening, state.seed);
      turns += battle.turn;
      if (battle.status === 'won') wins++;
    }
    assert.ok(wins >= 76, `first hunt win ${wins}/${trials}`);
    assert.ok(turns / trials <= 14, `首场平均 ${turns / trials} 回合`);
  });

  it('post-ch1 tank starter can clear first gear dungeon (power not fake)', () => {
    const encIdx = pickEncounterIndex('gear_break_wall', 0);
    const pressure = gearDungeonBattlePressure('gear_break_wall');
    const ch1Exp = estimateMainlineExpThroughChapter(1);
    let wins = 0;
    const trials = 80;
    for (let i = 0; i < trials; i++) {
      let state = ensureStarterTrialRoster({
        ...createInitialPlayer(i),
        seed: i,
        starterCompanionId: 'bajie',
      });
      state = grantStarterEquipmentKit(state);
      state = { ...state, chapterCleared: 1 };
      for (const id of Object.keys(state.formation)) {
        state = grantCharacterExpAndLevel(state, id, ch1Exp).state;
      }
      const battle = runAutoBattle(buildHuntReplay(state, 'gear_break_wall', encIdx)!, state.seed);
      if (battle.status === 'won') wins++;
    }
    const rate = wins / trials;
    assert.ok(
      rate >= 0.85,
      `tank opener should farm first gear, got ${(rate * 100).toFixed(1)}% at pressure ${pressure}`,
    );
  });
});
