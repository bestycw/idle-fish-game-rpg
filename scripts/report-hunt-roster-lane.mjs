import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const dungeon = process.argv.find(value => value.startsWith('--dungeon='))?.split('=')[1] ?? 'gear_arrow_lane';
const def = g.getGearDungeon(dungeon);
assert.ok(def, `未知副本：${dungeon}`);
const cost = def.staminaCost;
const gate = g.unlockAtChapterCleared('dungeon', dungeon);
const count = Number(process.argv[2] ?? 120);
const offset = Number(process.argv.find(value => value.startsWith('--offset='))?.split('=')[1] ?? 0);
const baselineOnly = process.argv.includes('--baseline');
assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(offset) && offset >= 0);
const rows = [];
for (let i = 0; i < count; i++) {
  const seed = 7 + 997 * (i + offset);
  const journey = regionalGrowthJourney(seed);
  // 取第一次合法满编入场档，不垫等级、伙伴或装备。
  const entry = Object.entries(journey.fullPartyEntries)
    .find(([chapter, p]) => Number(chapter) >= gate && g.isContentUnlocked(p, 'dungeon', dungeon))?.[1];
  if (!entry) continue;
  const baseline = play(entry, true);
  rows.push({ seed, baseline, next: baselineOnly ? undefined : play(entry, false) });
}
assert.ok(rows.length, '没有合法满编入场档');

function play(entry, baseline) {
  let p = g.clearBattleSession(structuredClone(entry));
  for (let i = 0; p.stamina < 5 * cost && i < 3; i++) p = g.syncStamina(p, p.staminaUpdatedAt + 24 * 3600000);
  assert.ok(p.stamina >= 5 * cost && Object.keys(p.formation).length === 5);
  const outcomes = [];
  for (let i = 0; i < 5; i++) {
    const index = g.pickUnlockedEncounterIndex(p, dungeon, p.encounterIndex);
    const battle = baseline
      ? g.createBattle(g.buildPlayerParty(p), p.seed + p.wins, index, {
        ...g.gearSquadOptions(dungeon), pressure: g.gearDungeonBattlePressure(dungeon), rollEncounterModifiers: true,
        mixed: g.mixedHunt(p, dungeon),
      })
      : build(p, index);
    const id = `${dungeon}-${i}`;
    const started = g.startBattleSession(p, battle, { id, source: 'dungeon', dungeonId: dungeon, returnTo: 'trials', repeatRemaining: 4-i });
    assert.ok(started.ok, started.message);
    const session = started.state.battleSession;
    const end = g.runAutoBattle(session.battle, session.seed);
    const done = g.settleBattleSession(started.state, end, id);
    assert.ok(done.applied);
    assert.equal(started.state.stamina, p.stamina - cost);
    assert.equal(g.settleBattleSession(done.state, end, id).applied, false);
    const dropped = done.state.inventory.slice(p.inventory.length);
    outcomes.push({ ...g.readBagTrialBattle(end), size: end.enemy.units.filter(u => !u.shadeOf && !u.weaponSpiritOf).length,
      version: end.mixed?.version ?? 0, tactic: end.mixed?.tactic, drops: dropped.length,
      arts: dropped.filter(item => item.ruleId === 'return_arrow').length });
    p = done.state;
    if (end.status !== 'won') break;
  }
  return outcomes;
}

function build(p, index) {
  // 与网页五连相同：读取新开场，但不能清掉真正交给会话的上一场连刷记录。
  const { mixed, retryIndex, retryModifiers } = g.huntOpening(p, dungeon, { scavenge: false });
  return g.createBattle(g.buildPlayerParty(p), p.seed + p.wins, retryIndex ?? index, {
    ...g.gearSquadOptions(dungeon), pressure: g.gearDungeonBattlePressure(dungeon),
    mixed, encounterModifierIds: retryModifiers, rollEncounterModifiers: true,
  });
}
function summarize(key) {
  const runs = rows.map(row => row[key]);
  const fights = runs.flat();
  const sizes = Object.fromEntries([2, 3, 4, 5].map(size => [size, fights.filter(row => row.size === size).length]));
  const sum = f => fights.reduce((total, row) => total + Number(f(row)), 0);
  return { firstWins: runs.filter(run => run[0].won).length, complete: runs.filter(run => run.length === 5 && run[4].won).length,
    wins: sum(row => row.won), fights: fights.length, turns: +(sum(row => row.turns) / fights.length).toFixed(2),
    timeouts: sum(row => row.timeout), equipPerHundredStamina: +(100 * sum(row => row.drops) / (cost * fights.length)).toFixed(2),
    arrowItems: sum(row => row.arts), generated: sum(row => row.version === 2), sizes };
}
const baseline = summarize('baseline');
const next = baselineOnly ? undefined : summarize('next');
const stable = next && rows.filter(({ baseline }) => baseline.length === 5 && baseline[4].won);
const stableComplete = stable?.filter(({ next }) => next.length === 5 && next[4].won).length;
const interrupted = stable?.flatMap(({seed,next}) => {
  const last = next.at(-1);
  return last.won ? [] : [{seed, slot:next.length, size:last.size, tactic:last.tactic, turns:last.turns,
    timeout:last.timeout, enemyHpPercent:last.enemyHpPercent}];
});
console.log(JSON.stringify({ dungeon, routes: count, offset, valid: rows.length, baseline, next, stable: stable?.length, stableComplete, interrupted }, null, 2));
if (process.argv.includes('--check') && next) {
  assert.ok(stable.length > 0 && stableComplete / stable.length >= .95, '稳定五连完成率下降超过 5 个百分点');
}
