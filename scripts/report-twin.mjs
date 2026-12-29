/** 对照不发奖。第二组是承压夹具，不能当自然胜率。 */
import assert from 'node:assert/strict';
import * as core from '../packages/game-core/dist/index.js';

for (const [dungeonId, pressure] of [[core.TWIN.source, core.gearDungeonBattlePressure(core.TWIN.source)],
  [core.TWIN.source, 1], ['gear_arrow_lane', core.gearDungeonBattlePressure('gear_arrow_lane')]]) {
  const stats = { dungeonId, pressure, samples: 100, trigger: 0, faster: 0, extraDamage: 0, shield: 0, savedHero: 0,
    wins: [0, 0, 0], moreSkills: 0, survivalExample: null, speedExample: null };
  for (let i = 0; i < stats.samples; i++) {
    const seed = 7 + i * 997;
    const player = core.loadOrCreatePlayer({ load: () => core.createInitialPlayer(seed), save() {}, clear() {} });
    const friend = Object.keys(player.formation).find(id => id !== 'hero');
    const party = { ...core.placeUnit(player, friend, 5), twin: {} };
    const encounter = core.pickEncounterIndex(dungeonId, 0);
    const initial = core.createBattle(core.buildPlayerParty(party), seed,
      encounter, { pressure, rollEncounterModifiers: true });
    assert.ok(core.getGearDungeon(dungeonId).encounterPool.includes(initial.encounterId));
    const variants = [undefined, {kind: 'person', id: friend}, {kind: 'chest', id: party.characterEquip[friend].chest}];
    const [base, attack, guard] = variants.map((binding, j) => {
      const trial = core.startBattleSession(core.bindTwin(party, binding), initial,
        { id: `test-${seed}`, source: 'dungeon', dungeonId, returnTo: 'hub' });
      assert.ok(trial.ok);
      const battle = core.runAutoBattle(trial.state.battleSession.battle, seed);
      stats.wins[j] += Number(battle.status === 'won');
      return battle;
    });
    if (attack.twin.amount) stats.trigger++;
    stats.extraDamage += attack.twin.amount ?? 0;
    stats.shield += guard.twin.amount ?? 0;
    if (attack.status === 'won' && base.status === 'won' && attack.turn < base.turn) {
      stats.faster++;
      stats.speedExample ??= { seed, turns: [base.turn, attack.turn] };
    }
    const hero = b => b.player.units.find(u => u.templateId === 'hero');
    if (!hero(base).hp && hero(guard).hp > 0) {
      stats.savedHero++;
      stats.survivalExample ??= { seed, hp: [0, hero(guard).hp] };
    }
    if (hero(guard).skillCastCount > hero(base).skillCastCount) stats.moreSkills++;
  }
  console.log(JSON.stringify(stats));
}
