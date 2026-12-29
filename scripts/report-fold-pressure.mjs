/** 折阵配对试验。独立战斗，不结算，不写存档。困难假设仅修改隔离的开战快照。 */
import assert from 'node:assert/strict';
import * as game from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const samples = 100;
const teams = [
  { seed: 7, target: 'huangzhong', name: '黄忠' },
  { seed: 4992, target: 'machao', name: '马超' },
  { seed: 8980, target: 'jingke', name: '荆轲' },
  { seed: 1004, target: 'zhinu', name: '织女', guard: 'bajie' },
];
const dungeons = ['gear_arrow_lane', 'gear_shield_vault', 'gear_arrow_hard', 'gear_wall_hard'];

function arrange(p, { target, guard }) {
  assert.ok(p.formation[target] && p.formation[guard ?? 'hero']);
  // 对照组假设已学双生并拿到唯一奇物。不改等级、技能、装备、队员或体力。
  let front = { ...p, twin: { ...p.twin, hasTwin:true, foldStone: 'stored' } };
  if (guard) front = game.placeUnit(front, 'hero', front.formation[guard]);
  front = game.placeUnit(front, target, 8);
  const binding = guard ? { kind: 'chest', id: p.characterEquip[guard].chest } : { kind: 'person', id: 'hero' };
  const stored = game.bindTwin(front, binding);
  assert.equal(stored.formation[guard ?? 'hero'], 2);
  assert.equal(stored.formation[target], 8);
  assert.deepEqual(game.classicBindings(stored), [binding]);
  const folded = game.toggleFoldStone(stored);
  const moved = game.placeUnit(stored, target, 5);
  assert.equal(moved.formation[target], 5);
  return { stored, folded, moved };
}

function fight(player, team, dungeonId, index, mode, {
  hypothetical = false, shieldPercent, guardEnabled = true, traceGuard = false, stopBleed = true,
} = {}) {
  const gear = game.getGearDungeon(dungeonId);
  const seed = 7 + 997 * index;
  const p = { ...player, seed };
  const encounter = game.pickUnlockedEncounterIndex(p, dungeonId, index);
  const initial = game.createBattle(game.buildPlayerParty(p), seed + p.wins, encounter,
    { pressure: game.gearDungeonBattlePressure(dungeonId), rollEncounterModifiers: true });
  assert.ok(gear.encounterPool.includes(initial.encounterId));
  const opened = game.startBattleSession(p, initial, {
    id: `pressure-${index}-${mode}`, source: 'dungeon', dungeonId, returnTo: 'trials',
  });
  assert.ok(opened.ok, opened.message);
  const session = opened.state.battleSession;
  assert.equal(session.staminaSpent, gear.staminaCost);
  const b = session.battle;
  if (gear.tier === 'hard') {
    assert.equal(b.twin, undefined, '正式困难本规则已改变，需要重新审定对照组');
    if (hypothetical) game.prepareTwin(p, b, dungeonId);
  }
  const target = b.player.units.find(u => u.templateId === team.target);
  const enabled = hypothetical || gear.tier === 'normal';
  if (enabled) {
    assert.equal(b.twin.kind, team.guard ? 'chest' : 'person');
    const paired = team.guard ? b.twin.targetUid : b.twin.assistUid;
    assert.equal(paired === target.uid, mode !== 'stored', `${team.name} ${mode} 预设配对未命中`);
  }
  if (shieldPercent !== undefined) {
    // 只替换本次开场已加的双生盾，不改其他来源护盾、实际配置或存档。
    assert.equal(b.twin.targetUid, target.uid);
    const gain = b.events.find(e => e.code === 'shield_gain' && e.payload.source === 'twin');
    const amount = Math.floor(target.maxHp * shieldPercent / 100);
    target.shield += amount - b.twin.amount;
    gain.payload.amount = b.twin.amount = amount;
  }
  if (b.twin?.kind === 'chest') {
    if (!guardEnabled) b.twin.guardUsed = true;
    if (!guardEnabled || !stopBleed) delete b.twin.guardBleed;
  }
  const result = game.runAutoBattle(b, session.seed);
  assert.doesNotMatch(result.defeatHint ?? '', /步数上限/);
  // 仅长战可能被旧版截断。与原来显式限步、以及前端逐步播放分别比对。
  const long = result.turn * (b.player.units.length + b.enemy.units.length + 1) > 200;
  const old = long ? game.runAutoBattle(b, session.seed, 200) : result;
  const capped = old.defeatHint?.includes('步数上限') ?? false;
  if (capped) {
    let playback = b;
    for (let i = 0; playback.status === 'ongoing' && i < 500; i++) playback = game.stepAuto(playback, session.seed);
    assert.deepEqual(playback, result);
  }
  const ally = result.player.units.find(u => u.templateId === team.target);
  const assists = result.events.filter(e => e.payload.source === 'twin_assist');
  const guards = result.events.filter(e => e.payload.source === 'twin_guard');
  assert.ok(assists.length <= 1);
  const link = team.guard ? b.twin?.targetUid === target.uid : assists[0]?.payload.actorUid === target.uid;
  const guardTrace = traceGuard && guards.length ? traceProtection(b, session.seed, result, target.uid) : undefined;
  return {
    win: result.status === 'won', turns: result.turn, link, capped,
    alive: game.isLiving(ally), casts: ally.skillCastCount ?? 0,
    survivors: result.player.units.filter(game.isLiving).length,
    guardUsed: guards.length > 0,
    guardHits: guards.length,
    guardHealthLost: guards.reduce((sum, event) => sum + event.payload.hpLost, 0),
    guardianAlive: team.guard ? game.isLiving(result.player.units.find(u => u.templateId === team.guard)) : undefined,
    guardTrace,
    encounter: b.encounterId, modifiers: b.encounterModifierIds,
  };
}

function traceProtection(initial, seed, result, protectedUid) {
  const start = result.events.findIndex(e => e.payload.source === 'twin_guard');
  const guard = result.events[start];
  assert.equal(guard.payload.targetUid, protectedUid);
  let battle = initial;
  let acted = false;
  let cast = false;
  let guardianDownOnTrigger = false;
  let protectedDown = false;
  let downInSameRound = false;
  const getUnit = (snapshot, uid) => snapshot.player.units.find(u => u.uid === uid);
  for (let i = 0; battle.status === 'ongoing' && i < result.events.length; i++) {
    const next = game.stepAuto(battle, seed);
    if (battle.events.length <= start && next.events.length > start) {
      guardianDownOnTrigger = next.events.slice(start + 1).some(e =>
        e.code === 'unit_down' && e.payload.targetUid === guard.payload.actorUid);
    } else if (!protectedDown && battle.events.length > start) {
      acted ||= next.events.slice(battle.events.length).some(e =>
        e.code === 'action' && e.payload.actorUid === protectedUid);
      const oldCount = getUnit(battle, protectedUid).skillCastCount ?? 0;
      const newCount = getUnit(next, protectedUid).skillCastCount ?? 0;
      cast ||= newCount > oldCount;
    }
    if (!protectedDown && next.events.length > start) {
      protectedDown = !game.isLiving(getUnit(next, protectedUid));
      downInSameRound = protectedDown && next.turn === guard.turn;
    }
    battle = next;
  }
  assert.deepEqual(battle, result, '逐步追踪与跳过战斗的结果必须一致');
  return { acted, cast, downInSameRound, guardianDownOnTrigger };
}

function summarize(rows, key) {
  const count = predicate => rows.filter(row => predicate(row[key], row.stored)).length;
  const mean = field => rows.reduce((s, row) => s + row[key][field], 0) / rows.length;
  return {
    胜: count(a => a.win), 平均回合: mean('turns'), 达成配对效果: count(a => a.link),
    目标存活: count(a => a.alive), 平均存活人数: mean('survivors'),
    守护触发: count(a => a.guardUsed), 守护者存活: rows.some(r => r[key].guardianAlive !== undefined) ? count(a => a.guardianAlive) : undefined,
    逆转: count((a, b) => a.win && !b.win), 反失: count((a, b) => !a.win && b.win),
    救下: count((a, b) => a.alive && !b.alive), 反失队友: count((a, b) => !a.alive && b.alive),
    多施法: count((a, b) => a.casts > b.casts), 旧版截断: count(a => a.capped), 旧版误负: count(a => a.capped && a.win),
  };
}

const journeys = teams.map(team => regionalGrowthJourney(team.seed));
if (process.argv.includes('--guard-follow-up')) {
  const team = teams[3];
  const setup = arrange(journeys[3].entries[3], team);
  for (const dungeonId of dungeons.slice(0, 2)) {
    const rows = Array.from({ length: samples }, (_, index) => {
      const run = options => fight(setup.folded, team, dungeonId, index, 'folded', { traceGuard: true, ...options });
      const disabled = run({ guardEnabled: false });
      const single = run({ stopBleed: false });
      const bleed = run({});
      for (const result of [single, bleed]) {
        assert.equal(result.encounter, disabled.encounter);
        assert.deepEqual(result.modifiers, disabled.modifiers);
        assert.equal(result.guardUsed, single.guardUsed, '首次触发条件相同');
      }
      assert.equal(disabled.guardUsed, false);
      assert.ok(single.guardHits <= 1);
      assert.ok(bleed.guardHits <= 1);
      return { disabled, single, bleed };
    });
    const report = {};
    for (const [key, label] of [['disabled', '关闭挡伤'], ['single', '只挡一次'], ['bleed', '挡一次并压住流血']]) {
      const count = predicate => rows.filter(row => predicate(row[key], row.single)).length;
      const sum = field => rows.reduce((total, row) => total + row[key][field], 0);
      report[label] = {
        胜场: count(a => a.win), 触发场: count(a => a.guardUsed), 触发后出手场: count(a => a.guardTrace?.acted),
        触发后施法场: count(a => a.guardTrace?.cast), 总施法: sum('casts'), 织女存活场: count(a => a.alive),
        猪八戒存活场: count(a => a.guardianAlive), 转移伤害次数: sum('guardHits'), 实扣守护者生命: sum('guardHealthLost'),
        平均存活人数: sum('survivors') / samples,
        较一次挡伤翻胜: count((a, b) => a.win && !b.win), 较一次挡伤反失: count((a, b) => !a.win && b.win),
      };
    }
    console.log(dungeonId, '每组', samples, '场');
    console.table(report);
  }
  process.exit(0);
}
for (const dungeonId of dungeons) {
  const hard = game.getGearDungeon(dungeonId).tier === 'hard';
  const report = {};
  for (const [i, team] of teams.entries()) {
    const p = hard ? journeys[i].player : journeys[i].entries[3];
    assert.ok(game.isContentUnlocked(p, 'dungeon', dungeonId));
    const setup = arrange(p, team);
    const rows = Array.from({ length: samples }, (_, index) => {
      const run = (mode, hypothetical = false) => fight(setup[mode], team, dungeonId, index, mode, { hypothetical, stopBleed: false });
      const actual = hard ? run('stored') : undefined;
      if (actual) {
        assert.deepEqual(run('folded'), actual);
        assert.ok(!actual.link);
      }
      const stored = run('stored', hard), folded = run('folded', hard), moved = run('moved', hard);
      for (const other of [folded, moved]) {
        assert.equal(other.encounter, stored.encounter);
        assert.deepEqual(other.modifiers, stored.modifiers);
      }
      return { actual, stored, folded, moved };
    });
    if (hard) report[`${team.name} 正式开关相同`] = { 胜: rows.filter(r => r.actual.win).length, 达成配对效果: 0 };
    for (const [key, label] of [['stored', '收起'], ['folded', '折阵'], ['moved', '移位']]) {
      report[`${team.name} ${hard ? '假设' : ''}${label}`] = summarize(rows, key);
    }
    if (team.guard && dungeonId === 'gear_arrow_lane') {
      const guardRows = rows.map((_, index) => {
        const enabled = fight(setup.folded, team, dungeonId, index, 'folded', { traceGuard: true, stopBleed: false });
        const disabled = fight(setup.folded, team, dungeonId, index, 'folded', { guardEnabled: false });
        assert.equal(disabled.guardUsed, false);
        if (!enabled.guardUsed) assert.deepEqual(enabled, disabled);
        return { enabled, disabled };
      });
      const guardSummary = {
        守护触发: guardRows.filter(r => r.enabled.guardUsed).length,
        织女首次退场之前出手: guardRows.filter(r => r.enabled.guardTrace?.acted).length,
        织女触发后实际施放技能: guardRows.filter(r => r.enabled.guardTrace?.cast).length,
        织女触发当回合退场: guardRows.filter(r => r.enabled.guardTrace?.downInSameRound).length,
        猪八戒触发当步退场: guardRows.filter(r => r.enabled.guardTrace?.guardianDownOnTrigger).length,
        猪八戒终场存活_开启: guardRows.filter(r => r.enabled.guardianAlive).length,
        猪八戒终场存活_关闭: guardRows.filter(r => r.disabled.guardianAlive).length,
        猪八戒仅开启时退场: guardRows.filter(r => !r.enabled.guardianAlive && r.disabled.guardianAlive).length,
        猪八戒仅关闭时退场: guardRows.filter(r => r.enabled.guardianAlive && !r.disabled.guardianAlive).length,
        织女多施法: guardRows.filter(r => r.enabled.casts > r.disabled.casts).length,
        织女少施法: guardRows.filter(r => r.enabled.casts < r.disabled.casts).length,
        织女总施法_开启: guardRows.reduce((sum, r) => sum + r.enabled.casts, 0),
        织女总施法_关闭: guardRows.reduce((sum, r) => sum + r.disabled.casts, 0),
        开守护胜场: guardRows.filter(r => r.enabled.win).length,
        关闭守护胜场: guardRows.filter(r => r.disabled.win).length,
        平均存活人数变化: Number((guardRows.reduce((sum, r) => sum + r.enabled.survivors - r.disabled.survivors, 0) / samples).toFixed(2)),
      };
      console.log('织女双生护阵对照', JSON.stringify(guardSummary));
      for (const shieldPercent of [32, 50]) {
        const trials = rows.map(({ stored }, index) => ({
          stored, boosted: fight(setup.folded, team, dungeonId, index, 'folded', { shieldPercent, stopBleed: false }),
        }));
        report[`${team.name} 假设${shieldPercent}%盾`] = summarize(trials, 'boosted');
      }
    }
  }
  console.log(dungeonId, '每组', samples, '场，增减均对比同队收起；移位另改变站位，非奇物净效果');
  console.table(report);
}
