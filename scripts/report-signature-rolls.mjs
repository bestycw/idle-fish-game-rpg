import * as core from '../packages/game-core/dist/index.js';
import assert from 'node:assert/strict';

// 固定六胜档，只切换已经穿上的器纹值，重建战斗以覆盖开场盾。
const dungeonId = 'gear_break_wall';
const stats = { 特装: 0, 满值: 0, 近满: 0, 同批同款不同值: 0, 携带档: 0, 基础胜: 0, 实掷胜: 0, 满值胜: 0, 负转胜: 0, 胜转负: 0, 回合数改变: 0, 技能数改变: 0 };
for (let i = 0; i < 100; i++) {
  const seed = 7 + 997 * i;
  let p = core.skipPrologueToMainline(core.loadOrCreatePlayer({ load: () => core.createInitialPlayer(seed), save() {}, clear() {} }));
  for (let n = 0; n < 6; n++) {
    const encounter = core.pickUnlockedEncounterIndex(p, dungeonId, p.encounterIndex);
    const battle = core.createBattle(core.buildPlayerParty(p), p.seed + p.wins, encounter,
      { pressure: core.gearDungeonBattlePressure(dungeonId), rollEncounterModifiers: true });
    const id = 'hunt-' + seed + '-' + n;
    const opened = core.startBattleSession(p, battle, { id, source: 'dungeon', dungeonId, returnTo: 'hub', repeatRemaining: n ? 5 - n : 0 });
    assert.ok(opened.ok, opened.message);
    const end = core.runAutoBattle(battle, opened.state.battleSession.seed);
    assert.equal(end.status, 'won');
    p = core.settleBattleSession(opened.state, end, id).state;
    const first = p.battleSession.settlement.equipment;
    if (!n && first && core.equipmentFitPreview(p, 'hero', first.id)?.safeReferenceUpgrade) p = core.equipItem(p, first.id, 'hero');
  }
  const batch = p.inventory.filter(x => p.battleSession.huntBatch.itemIds.includes(x.id) && x.effectRoll != null);
  stats.同批同款不同值 += Number(batch.some(x => batch.some(y => y.name === x.name && x.effectRoll !== y.effectRoll)));
  for (const x of batch) {
    stats.特装++;
    const q = core.equipmentSignatureRoll(x)?.quality;
    if (q) stats[q]++;
  }
  const draw = core.pullGacha(core.clearBattleSession(core.equipHuntBatch(p).state), 1);
  assert.ok(draw.ok);
  const party = core.autoDeployCompanion(draw.state, draw.items[0].templateId);
  const boss = core.selectRegionChallenge(party, core.listRegionChallenges(party, 1).find(x => x.finale).id);
  const fight = mode => {
    const inventory = boss.inventory.map(x => {
      const roll = core.equipmentSignatureRoll(x);
      return roll?.rolled ? { ...x, effectRoll: roll[mode] } : x;
    });
    return core.runAutoBattle(core.buildRegionBattle({ ...boss, inventory }), boss.seed);
  };
  const a = fight('min'), b = fight('value'), c = fight('max');
  stats.携带档 += Number(b.player.units.some(u => u.effectRolls));
  stats.基础胜 += Number(a.status === 'won');
  stats.实掷胜 += Number(b.status === 'won');
  stats.满值胜 += Number(c.status === 'won');
  stats.负转胜 += Number(a.status !== 'won' && b.status === 'won');
  stats.胜转负 += Number(a.status === 'won' && b.status !== 'won');
  stats.回合数改变 += Number(a.turn !== b.turn);
  stats.技能数改变 += Number(a.player.units.some((u,k) => u.skillCastCount !== b.player.units[k].skillCastCount));
}
console.log(JSON.stringify(stats));
