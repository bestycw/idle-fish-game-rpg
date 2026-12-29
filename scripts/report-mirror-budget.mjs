import assert from 'node:assert/strict';
import * as game from '../packages/game-core/dist/index.js';

// 两条路径从同一份已领悟存档开始，连刷失败停批，剩余预算重新开批。
const checkpoints = [10, 30, 100];
const samples = 100;
const dungeonId = game.TWIN.source;
const cost = game.getGearDungeon(dungeonId).staminaCost;
function run(initial, mirror) {
  let player = initial;
  const results = [];
  const totals = { spent: 0, failed: 0, drops: 0, swaps: 0, upgrades: 0, victories: 0,
    dismantled: 0, fragments: 0, stones: 0, salvageGold: 0, turns: 0 };
  for (let attempt = 1; attempt <= checkpoints.at(-1); attempt++) {
    // 只模拟等待恢复满体力，正常开战扣费，保留种子、经验、装备和资源。
    if (player.stamina < cost) player = { ...player, stamina: game.STAMINA_MAX, staminaUpdatedAt: Date.now() };
    const encounter = game.pickUnlockedEncounterIndex(player, dungeonId, player.encounterIndex);
    const battle = game.createBattle(game.buildPlayerParty(player), player.seed + player.wins, encounter,
      { pressure: game.gearDungeonBattlePressure(dungeonId), rollEncounterModifiers: true });
    const opened = game.startBattleSession(player, battle, { source: 'dungeon', dungeonId, id: `budget-${attempt}`,
      returnTo: 'trials', mirror: mirror || undefined, repeatRemaining: (5 - attempt % 5) % 5 });
    assert.ok(opened.ok, opened.message);
    const session = opened.state.battleSession;
    assert.equal(session.staminaSpent, cost);
    assert.equal(Boolean(session.battle.twin), !mirror);
    totals.spent += session.staminaSpent;
    const final = game.runAutoBattle(session.battle, session.seed);
    const result = game.settleBattleSession(opened.state, final, session.id);
    assert.ok(result.applied);
    totals.drops += result.state.inventory.length - player.inventory.length;
    totals.turns += final.turn;
    if (final.status === 'lost') totals.failed += cost;
    else totals.victories++;
    player = result.state;
    if (player.battleSession.repeatRemaining) continue;
    for (const offer of player.battleSession.mirrorOffers ?? []) {
      const fit = (p, item) => Object.keys(p.formation).some(id => game.equipmentFitPreview(p, id, item.id)?.safeReferenceUpgrade);
      const original = game.mirrorOriginal(player, offer);
      assert.ok(original);
      if (fit(player, original)) continue;
      const swapped = game.swapMirror(player, original.id);
      assert.equal(swapped.inventory.length, player.inventory.length);
      if (fit(swapped, offer.alternative)) {
        player = swapped;
        totals.swaps++;
      }
    }
    const equipped = game.equipHuntBatch(player);
    totals.upgrades += equipped.changed;
    player = game.clearBattleSession(equipped.state);
    const redundant = game.cleanupCandidates(player).filter(row => row.redundant).map(row => row.item.id);
    if (redundant.length) {
      const preview = game.previewCleanup(player, redundant);
      const cleaned = game.confirmCleanup(player, preview);
      assert.ok(cleaned.ok);
      totals.dismantled += redundant.length;
      totals.fragments += preview.fragments;
      totals.stones += preview.stones;
      totals.salvageGold += preview.gold;
      player = cleaned.state;
    }
    assert.equal(player.inventory.length, initial.inventory.length + totals.drops - totals.dismantled);
    if (checkpoints.includes(attempt)) {
      assert.equal(totals.spent, cost * attempt);
      results.push({ ...totals, power: game.deployedPartyPower(player), bag: player.inventory.length, gold: player.gold, tickets: player.currencies.ticket });
    }
  }
  return results;
}
const pairs = [];
for (let i = 0; i < samples; i++) {
  const fresh = game.loadOrCreatePlayer({load: () => game.createInitialPlayer(7 + i * 997), save() {}, clear() {}});
  const initial = game.bindTwin({ ...fresh, twin: {} }, { kind: 'person', id: 'hero' });
  pairs.push([run(structuredClone(initial), false), run(structuredClone(initial), true)]);
}
for (const [index, attempts] of checkpoints.entries()) {
  const sum = mode => Object.fromEntries(Object.keys(pairs[0][mode][index]).map(key =>
    [key, pairs.reduce((total, pair) => total + pair[mode][index][key], 0)]));
  const diff = pairs.map(([normal, mirror]) => mirror[index].upgrades - normal[index].upgrades);
  const stronger = pairs.filter(([normal, mirror]) => mirror[index].power > normal[index].power).length;
  console.log(attempts, JSON.stringify({normal:sum(0), mirror:sum(1), stronger, better:diff.filter(n => n > 0).length,
    same:diff.filter(n => n === 0).length, worse:diff.filter(n => n < 0).length}));
}
