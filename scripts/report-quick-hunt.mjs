/** 同档分支只差一次配装；不补资源、不搜索站位、首领试战不发奖。先构建 game-core。 */
import assert from 'node:assert/strict';
import * as core from '../packages/game-core/dist/index.js';

const dungeonId = 'gear_break_wall';
function firstSix(seed) {
  const initial = core.createInitialPlayer(seed);
  let player = core.skipPrologueToMainline(core.loadOrCreatePlayer({ load: () => initial, save() {}, clear() {} }));
  for (let index = 0; index < 6; index++) {
    const encounter = core.pickUnlockedEncounterIndex(player, dungeonId, player.encounterIndex);
    const battle = core.createBattle(core.buildPlayerParty(player), player.seed + player.wins, encounter,
      { pressure: core.gearDungeonBattlePressure(dungeonId), rollEncounterModifiers: true });
    const id = `hunt-${seed}-${index}`;
    const opened = core.startBattleSession(player, battle, { id, source: 'dungeon', dungeonId,
      returnTo: 'hub', repeatRemaining: index === 0 ? 0 : 5 - index });
    assert.ok(opened.ok, opened.message);
    const final = core.runAutoBattle(battle, opened.state.battleSession.seed);
    assert.equal(final.status, 'won', `开局 ${seed} 未达六胜，请按败局重新分组`);
    const result = core.settleBattleSession(opened.state, final, id);
    assert.ok(result.applied);
    player = result.state;
    if (!index) {
      const first = player.battleSession.settlement.equipment;
      if (first && core.equipmentFitPreview(player, 'hero', first.id)?.safeReferenceUpgrade) {
        player = core.equipItem(player, first.id, 'hero');
      }
    }
  }
  return player;
}

function challenge(player, useHerbs = false) {
  const drawn = core.pullGacha(core.clearBattleSession(player), 1);
  assert.ok(drawn.ok);
  const partner = drawn.items[0].templateId;
  const trained = useHerbs ? core.takePillStep(drawn.state, partner) : null;
  if (useHerbs) assert.ok(trained.ok);
  const party = core.autoDeployCompanion(trained?.state ?? drawn.state, partner);
  const choice = core.listRegionChallenges(party, 1).find(row => row.finale);
  const boss = core.selectRegionChallenge(party, choice.id);
  const final = core.runAutoBattle(core.buildRegionBattle(boss), boss.seed);
  return { partner, won: final.status === 'won', boss, final };
}

const stats = { 样本数: 100, 不配装胜场: 0, 本批配装胜场: 0, 负转胜: 0, 胜转负种子: [], 总换装件数: 0 };
const training = { 新伙伴: 0, 配装后升一级胜场: 0, 负转胜: 0, 胜转负: 0, 消耗草药: 0 };
for (let i = 0; i < stats.样本数; i++) {
  const seed = 7 + i * 997;
  const player = firstSix(seed);
  const outfit = core.equipHuntBatch(player);
  const before = challenge(player), after = challenge(outfit.state);
  const trained = challenge(outfit.state, true);
  assert.equal(trained.partner, after.partner);
  assert.equal(trained.boss.seed, after.boss.seed);
  assert.deepEqual(trained.boss.formation, after.boss.formation);
  assert.deepEqual(trained.boss.characterEquip, after.boss.characterEquip);
  training.新伙伴 += Number(!player.roster[after.partner]?.owned);
  training.配装后升一级胜场 += Number(trained.won);
  training.负转胜 += Number(!after.won && trained.won);
  training.胜转负 += Number(after.won && !trained.won);
  training.消耗草药 += core.materialCount(after.boss, core.HERB_ID) - core.materialCount(trained.boss, core.HERB_ID);
  assert.equal(before.partner, after.partner);
  stats.总换装件数 += outfit.changed;
  if (before.won) stats.不配装胜场++;
  if (after.won) stats.本批配装胜场++;
  if (!before.won && after.won) stats.负转胜++;
  if (before.won && !after.won) stats.胜转负种子.push(seed);
  if (before.won && !after.won && process.argv.includes('--review')) {
    for (const {boss, final} of [before, after]) {
      console.log(seed, core.deployedPartyPower(boss), final.status, final.turn,
        final.player.units.map(u => [u.name, u.slot, u.spd, u.effectAffixIds, u.skillCastCount, u.hp]),
        final.enemy.units.map(u => [u.name, u.hp]), core.summarizeBattle(final).equipmentProcs);
      console.log(final.log.slice(0, 15));
    }
    for (const slot of core.ALL_SLOTS) {
      if (Object.values(after.boss.formation).includes(slot)) continue;
      const moved = core.placeUnit(after.boss, after.partner, slot);
      const result = core.runAutoBattle(core.buildRegionBattle(moved), moved.seed);
      console.log(after.partner, slot, core.deployedPartyPower(moved), result.status, result.turn);
    }
  }
}
console.log(stats);
console.log(training);
