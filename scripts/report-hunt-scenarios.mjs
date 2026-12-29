import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkBattle, checkParty, checkSameEncounter, checkScenarioCoverage, roleFormation } from './lib/five-party.mjs';

// 每个目标从独立解锁快照分支。先试一次，再去低档地图刷三次，最后按客户端规则尝试五连。
const targets = [
  ['gear_raider_trail', 'gear_break_wall'],
  ['gear_shield_vault', 'gear_break_wall'],
  ['gear_wall_hard', 'gear_arrow_lane'],
];
const count = Number(process.argv[2] ?? 24);
const offset = Number(process.argv.find(arg => arg.startsWith('--offset='))?.slice(9) ?? 0);
assert.ok(Number.isSafeInteger(offset) && offset >= 0);
assert.ok(Number.isSafeInteger(count) && count > 0);
const output = process.argv.find(arg => arg.startsWith('--output='))?.slice(9);
const paths = [];

// 同档冻结对照。遍历实际开放池，每种阵只计一次，不把复演当成首战或额外掉落。
function auditEntry(player, id) {
  const pool = g.filterEncounterPool(player, g.getGearDungeon(id).encounterPool);
  const formations = g.ENCOUNTERS.filter(e => pool.includes(e.formationOf ?? e.id));
  const byRole = { ...player, formation: roleFormation(player) };
  const results = new Map();
  const next = g.huntOpening(player,id,{scavenge:false});
  const current = g.pickUnlockedEncounterIndex(player,id,player.encounterIndex);
  const indices = next.mixed?.version === 2 ? [current] :
    formations.map((_,cursor) => g.pickUnlockedEncounterIndex(player, id, cursor));
  for (const index of indices) {
    const a = g.buildHuntReplay(player, id, index);
    const b = g.buildHuntReplay(byRole, id, index);
    checkBattle(player, id, a);
    checkBattle(byRole, id, b);
    checkSameEncounter(a, b);
    const run = battle => g.readBagTrialBattle(g.runAutoBattle(battle, player.seed));
    results.set(a.mixed?.version === 2 ? a.mixed.tactic : a.encounterId, { original: run(a), arranged: run(b) });
  }
  if (next.mixed?.version !== 2)
    assert.deepEqual(new Set(results.keys()), new Set(formations.map(e => e.id)), '未覆盖全部开放敌阵');
  return { formation: byRole.formation, variants: Object.fromEntries(results) };
}

function describe(player) {
  return g.buildPlayerParty(player).map(u => {
    const progress = g.getProgress(player, u.templateId);
    return { id: u.templateId, slot: u.slot, role: u.role, skill: u.skill.id, level: progress.level,
      tier: progress.breakthroughTier, star: progress.star, nodes: progress.cultivationNodes,
      equipped: Object.values(player.characterEquip?.[u.templateId] ?? {}).filter(Boolean),
      effects: u.effectAffixIds ?? [] };
  });
}

// 复演同一场常规猎装，只允许穿戴不同。两个分支都保留战斗后实际获得的经验和物品。
function compareLoadouts(control, equipped, target) {
  for (const key of ['formation', 'roster', 'inventory', 'seed', 'wins', 'encounterIndex', 'stamina']) {
    assert.deepEqual(control[key], equipped[key], `换装对照改变了 ${key}`);
  }
  const index = g.pickUnlockedEncounterIndex(equipped, target, equipped.encounterIndex);
  const original = g.buildHuntReplay(control, target, index);
  const ready = g.buildHuntReplay(equipped, target, index);
  checkBattle(control, target, original);
  checkBattle(equipped, target, ready);
  checkSameEncounter(original, ready);
  const run = battle => g.readBagTrialBattle(g.runAutoBattle(battle, equipped.seed));
  return { original: run(original), equipped: run(ready) };
}

function scenario(seed, journey, target, source) {
  const gate = g.unlockAtChapterCleared('dungeon', target);
  const initial = journey.fullPartyEntries[gate];
  const row = { seed, target, source, gate, status: '未解锁' };
  if (!initial) {
    if (g.isContentUnlocked(journey.player, 'dungeon', target)) row.status = '解锁档未满编';
    return row;
  }
  let p = structuredClone(initial);
  assert.equal(p.chapterCleared, gate);
  checkParty(p, target);
  checkParty(p, source);
  row.status = '已入场';
  row.start = describe(p);
  row.initialStamina = p.stamina;
  row.rests = [];
  row.battles = [];
  function restIfNeeded(phase, need, rests = row.rests) {
    if (p.stamina >= need) return;
    const before = p.stamina;
    const returned = g.syncStamina(p, p.staminaUpdatedAt + 8 * 3600000);
    p = { ...returned, staminaUpdatedAt: Date.now() };
    rests.push({ phase, before, after: p.stamina });
    assert.ok(p.stamina >= need, '本次模拟返回后无法支付该阶段消耗');
  }
  function fight(id, phase, remaining = 0, log = row.battles, scavenge = false) {
    checkParty(p, id);
    const stamina = g.getStaminaView(p).current;
    const price = scavenge ? 0 : g.getGearDungeon(id).staminaCost;
    assert.ok(stamina >= (remaining + 1) * price, `${phase}体力不足以启动整批`);
    const cursor = p.encounterIndex;
    const index = g.pickUnlockedEncounterIndex(p, id, cursor);
    const occurrence = g.huntOpening(p,id,{scavenge});
    // 续战只用无会话的副本构建阵型，正式开战仍传入包含批次的原存档。
    const battle = scavenge ? g.createBattle(g.buildPlayerParty(p), p.seed + p.wins, index, {
      pressure: g.gearDungeonBattlePressure(id), ...g.gearSquadOptions(id),
      mixed: occurrence.mixed, rollEncounterModifiers: true,
    }) : g.buildBagTrialOpening(g.clearBattleSession(p), id, index);
    assert.ok(battle, id);
    const key = `${seed}-${target}-${phase}-${log.length}`;
    const opened = g.startBattleSession(p, battle, { source: 'dungeon', dungeonId: id,
      id: key, returnTo: 'trials', repeatRemaining: remaining, scavenge: scavenge || undefined });
    assert.ok(opened.ok, opened.message);
    const session = opened.state.battleSession;
    checkBattle(p, id, session.battle);
    assert.equal(session.battle.encounterId, occurrence.mixed?.id ?? g.ENCOUNTERS[occurrence.retryIndex ?? index].id);
    assert.equal(session.seed, p.seed);
    assert.equal(session.staminaSpent, price);
    assert.equal(opened.state.stamina, stamina - price, '开战实际扣费不符');
    const end = g.runAutoBattle(session.battle, session.seed);
    const settled = g.settleBattleSession(opened.state, end, key);
    assert.ok(settled.applied);
    if (scavenge) {
      assert.ok(session.scavenge && !session.battle.mixed && !session.battle.wild && !session.battle.field);
      for (const field of ['stamina', 'roster', 'currencies', 'gold', 'materials', 'recruitChallengeProgress', 'discovery']) {
        assert.deepEqual(settled.state[field], p[field], `拾遗改变了 ${field}`);
      }
    }
    p = settled.state;
    assert.equal(p.encounterIndex, cursor + Number(end.status === 'won'), '仅胜利推进遭遇');
    const receipt = p.battleSession.settlement;
    const drops = [receipt.equipment, ...receipt.bonusEquipment].filter(Boolean);
    if (scavenge) assert.ok(drops.length <= 1 && drops.every(item => item.scavenged));
    const record = { phase, id, cursor, seed: session.seed, encounter: end.encounterId, tactic: end.mixed?.tactic,
      staminaBefore: stamina, staminaAfter: p.stamina,
      modifiers: end.encounterModifierIds, wild: session.battle.wild?.id,
      enemies: session.battle.enemy.units.map(u => [u.slot, u.skill.id, u.skill.qiCost, u.atk, u.maxHp, u.shield]),
      won: end.status === 'won', turns: end.turn, timeout: g.readBagTrialBattle(end).timeout,
      deaths: end.player.units.filter(u => !u.shadeOf && !u.weaponSpiritOf && u.dead).length,
      cost: session.staminaSpent, drops: drops.map(item => item.id) };
    log.push(record);
    if (!record.won) {
      assert.equal(p.battleSession.repeatRemaining, 0);
      assert.equal(drops.length, 0);
    }
    for (const item of drops) assert.ok(p.inventory.some(i => i.id === item.id));
    return record;
  }
  const cost = g.getGearDungeon(target).staminaCost;
  restIfNeeded('首战', cost);
  row.audit = auditEntry(p, target);
  const first = fight(target, '首战');
  assert.deepEqual(row.audit.variants[first.tactic ?? first.encounter].original, g.readBagTrialBattle(p.battleSession.battle));
  p = g.clearBattleSession(g.equipHuntBatch(p).state);
  // 留在原本，最多再点一次。首败只换位重试，首胜用结算页可负担的连刷次数。
  const afterFirst = p;
  const capacity = Math.min(5, Math.floor(g.getStaminaView(p).current / cost));
  const canMove = !first.won && Object.entries(row.audit.formation).some(([id, slot]) => p.formation[id] !== slot);
  const requested = first.won ? capacity : canMove ? Math.min(1, capacity) : 0;
  row.direct = { capacity, requested, battles: [] };
  if (requested) {
    p = structuredClone(afterFirst);
    if (canMove) {
      // 双方从重试存档起步；正规重试必须保留首败的异种与词缀。
      const index = g.pickUnlockedEncounterIndex(p, target, p.encounterIndex);
      const unchanged = g.buildHuntReplay(p, target, index);
      checkBattle(p, target, unchanged);
      p.formation = roleFormation(p);
      const arranged = g.buildHuntReplay(p, target, index);
      checkBattle(p, target, arranged);
      checkSameEncounter(unchanged, arranged);
      row.direct.original = g.readBagTrialBattle(g.runAutoBattle(unchanged, p.seed));
      row.direct.arranged = g.readBagTrialBattle(g.runAutoBattle(arranged, p.seed));
    }
    for (let remaining = requested - 1; remaining >= 0; remaining--) {
      const next = fight(target, first.won ? '原本续刷' : '换位重试', remaining, row.direct.battles);
      if (!first.won) {
        assert.equal(next.encounter, first.encounter);
        assert.deepEqual(g.readBagTrialBattle(p.battleSession.battle), row.direct.arranged);
        assert.equal(next.wild, first.wild);
        assert.deepEqual(next.modifiers, first.modifiers);
        assert.deepEqual(next.enemies, first.enemies);
      }
      if (!next.won) break;
    }
    assert.equal(afterFirst.stamina - p.stamina, row.direct.battles.length * cost);
    p = afterFirst;
  }
  // 首战后若普通本已可拾遗，额外模拟一次免费五连。只在该分支试穿本批掉落。
  if (g.canScavenge(afterFirst, target)) {
    assert.equal(capacity, 0);
    p = structuredClone(afterFirst);
    const battles = [];
    for (let remaining = 4; remaining >= 0; remaining--) {
      if (!fight(target, '拾遗', remaining, battles, true).won) break;
    }
    const batch = p.battleSession.huntBatch;
    assert.equal(batch.wins, battles.filter(b => b.won).length);
    assert.deepEqual(batch.itemIds, battles.flatMap(b => b.drops));
    const fitted = g.equipHuntBatch(p);
    checkParty(fitted.state, target);
    row.scavenge = { battles, wins: batch.wins, drops: batch.itemIds.length, changed: fitted.changed };
    if (fitted.changed) {
      const oldEquip = p.characterEquip;
      p = g.clearBattleSession(fitted.state);
      const rests = [], revisit = [];
      restIfNeeded('拾遗后回访', cost, rests);
      const comparison = compareLoadouts({ ...p, characterEquip: oldEquip }, p, target);
      fight(target, '拾遗后回访', 0, revisit);
      assert.deepEqual(g.readBagTrialBattle(p.battleSession.battle), comparison.equipped);
      row.scavenge.revisit = { ...comparison, rests, battle: revisit[0] };
    }
    p = afterFirst;
  }
  restIfNeeded('补装', 3 * g.getGearDungeon(source).staminaCost);
  const before = g.saveTeamPreset(p, 1).teamPresets.find(t => t.id === 1);
  for (let i = 0; i < 3; i++) {
    const record = fight(source, '补装');
    const fitted = g.equipHuntBatch(p);
    record.changed = fitted.changed;
    p = g.clearBattleSession(fitted.state);
  }
  row.ready = describe(p);
  // 从同一个补装后快照分支。先按当前体力打短批次，不把该分支的奖励带入五连。
  row.affordable = Math.min(5, Math.floor(g.getStaminaView(p).current / cost));
  if (row.affordable < 5) {
    const saved = p;
    p = structuredClone(saved);
    row.immediate = [];
    for (let remaining = row.affordable - 1; remaining >= 0; remaining--) {
      if (!fight(target, '即刷', remaining, row.immediate).won) break;
    }
    assert.equal(saved.stamina - p.stamina, row.immediate.length * cost);
    p = saved;
  }
  restIfNeeded('五连', 5 * cost);
  // 同级、同阵、同随机、同一实际敌阵。只换回补装前的穿戴，不回滚已获得的经验。
  const restored = g.applyTeamPreset({ ...p, teamPresets: [before] }, 1);
  assert.ok(restored.ok, restored.message);
  const comparison = compareLoadouts(restored.state, p, target);
  row.withoutChanges = comparison.original;
  for (let i = 0; i < 5; i++) {
    const battle = fight(target, '五连', 4 - i);
    if (!i) assert.deepEqual(g.readBagTrialBattle(p.battleSession.battle),
      comparison.equipped, '复演与正式开战不符');
    if (!battle.won) break;
  }
  row.finalStamina = p.stamina;
  assert.equal(row.initialStamina + row.rests.reduce((n, r) => n + r.after - r.before, 0)
    - row.battles.reduce((n, b) => n + b.cost, 0), row.finalStamina);
  assert.equal(p.battleSession.huntBatch.wins, row.battles.filter(b => b.phase === '五连' && b.won).length);
  if (row.immediate) {
    const outcome = ({ encounter, seed, wild, enemies, modifiers, won, turns }) =>
      [encounter, seed, wild, enemies, modifiers, won, turns];
    assert.deepEqual(row.immediate.map(outcome), row.battles.slice(4, 4 + row.immediate.length).map(outcome));
  }
  assert.deepEqual(initial.formation, p.formation);
  return row;
}

for (let i = 0; i < count; i++) {
  const seed = 7 + 997 * (offset + i);
  const journey = regionalGrowthJourney(seed);
  for (const [target, source] of targets) paths.push(scenario(seed, journey, target, source));
}
const summary = targets.map(([target]) => {
  const all = paths.filter(r => r.target === target);
  const rows = all.filter(r => r.battles);
  const tally = predicate => rows.filter(predicate).length;
  const directBatch = r => r.battles[0].won && r.direct.requested > 0;
  const moved = r => !r.battles[0].won && r.direct.requested > 0;
  const free = rows.flatMap(r => r.scavenge ?? []);
  const returns = free.flatMap(r => r.revisit ?? []);
  const bothWon = returns.filter(r => r.original.won && r.equipped.won);
  return { target, paths: all.length, locked: all.filter(r => r.status === '未解锁').length,
    shortTeam: all.filter(r => r.status === '解锁档未满编').length,
    entered: rows.length, waitedAtEntry: tally(r => r.rests.some(s => s.phase === '首战')),
    waitedForSource: tally(r => r.rests.some(s => s.phase === '补装')),
    directBatches: tally(directBatch),
    directClears: tally(r => directBatch(r) && r.direct.battles.length === r.direct.requested && r.direct.battles.every(b => b.won)),
    movedRetries: tally(moved), movedWins: tally(r => moved(r) && r.direct.battles[0].won),
    movedFlipped: tally(r => moved(r) && !r.direct.original.won && r.direct.arranged.won),
    movedRegressed: tally(r => moved(r) && r.direct.original.won && !r.direct.arranged.won),
    noStaminaAfterFirst: tally(r => !r.direct.capacity),
    scavenge: { eligible: free.length, cleared: free.filter(b => b.wins === 5).length,
      fights: free.reduce((n, b) => n + b.battles.length, 0),
      won: free.reduce((n, b) => n + b.wins, 0),
      looted: free.filter(b => b.drops > 0).length, equipped: free.filter(b => b.changed > 0).length,
      revisit: { pairs: returns.length, flipped: returns.filter(r => !r.original.won && r.equipped.won).length,
        regressed: returns.filter(r => r.original.won && !r.equipped.won).length,
        bothWon: bothWon.length, turnsSaved: bothWon.reduce((n, r) => n + r.original.turns - r.equipped.turns, 0),
        survivorsGained: bothWon.reduce((n, r) => n + r.equipped.alive - r.original.alive, 0) } },
    directExtraFights: rows.reduce((n, r) => n + r.direct.battles.length, 0),
    sameVisitRetryWins: tally(r => r.affordable > 0 && r.rests.every(s => s.phase === '五连') && r.battles[4].won),
    sameVisitRetries: tally(r => r.affordable > 0 && r.rests.every(s => s.phase === '五连')),
    recoveredAfterLoss: tally(r => !r.battles[0].won && r.battles[4].won),
    waitedForBatch: tally(r => r.rests.some(s => s.phase === '五连')),
    immediateCapacity: Array.from({ length: 6 }, (_, i) => tally(r => r.affordable === i)),
    immediateClears: tally(r => r.affordable > 0 && (r.immediate ?? r.battles.slice(4)).every(b => b.won)),
    immediateExtraFights: rows.reduce((n, r) => n + (r.immediate?.length ?? 0), 0),
    firstTurns: rows.length ? +(rows.reduce((sum,r) => sum + r.battles[0].turns, 0) / rows.length).toFixed(1) : null,
    firstWins: tally(r => r.battles[0].won), firstTimeouts: tally(r => r.battles[0].timeout),
    firstEncounters: [...new Set(rows.map(r => r.battles[0].encounter))],
    changed: tally(r => r.battles.some(b => b.changed > 0)),
    controlWins: tally(r => r.withoutChanges.won), retryWins: tally(r => r.battles[4].won),
    flipped: tally(r => !r.withoutChanges.won && r.battles[4].won),
    regressed: tally(r => r.withoutChanges.won && !r.battles[4].won),
    fiveWins: tally(r => r.battles.length === 9 && r.battles.at(-1).won),
    paidFights: rows.reduce((sum, r) => sum + r.battles.length, 0) };
});
const variants = targets.flatMap(([target]) => {
  const rows = paths.filter(r => r.target === target && r.audit);
  return [...new Set(rows.flatMap(r => Object.keys(r.audit.variants)))].map(encounter => {
    const samples = rows.map(r => r.audit.variants[encounter]).filter(Boolean);
    return { target, encounter, samples: samples.length, wins: samples.filter(v => v.original.won).length,
      arrangedWins: samples.filter(v => v.arranged.won).length,
      timeouts: samples.filter(v => v.original.timeout).length,
      turns: +(samples.reduce((n,v) => n + v.original.turns, 0) / samples.length).toFixed(1) };
  });
});
const report = { offset, count, summary, variants };
if (process.argv.includes('--check-coverage')) checkScenarioCoverage(summary);
console.table(summary.map(({target, entered, firstWins, firstTurns, firstTimeouts, retryWins, fiveWins}) =>
  ({ 副本: target, 入场: entered, 首胜: firstWins, 首战回合: firstTurns, 首战超时: firstTimeouts, 补装再胜: retryWins, 五连全胜: fiveWins })));
if (output) writeFileSync(output, JSON.stringify(process.argv.includes('--summary') ? report : { ...report, paths }, null, 2) + '\n');
