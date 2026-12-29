import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBattle, runAutoBattle } from './combat.js';
import { createInitialPlayer } from '../save/player.js';
import { buildPlayerParty } from '../formation/formation.js';
import { summarizeBattle } from './battleSummary.js';
import { ENCOUNTERS } from '../dungeon/encounters.js';

test('同名敌我也能按单位编号区分开场器纹、敌方续盾和技能驱散', () => {
  const party = buildPlayerParty(createInitialPlayer(7));
  const hero = party[0]!;
  hero.maxHp = 5000; // 保证能观察到首轮之后的再次施盾。
  hero.effectAffixIds = ['fx_start_shield'];
  hero.skill = { ...hero.skill, aiWeight: 1, qiCost: 0, effects: [{kind: 'purge'}] };
  const opening = createBattle(party, 7, ENCOUNTERS.findIndex(e => e.id === 'boss_shield_stack'),
    { enemySquadTier: 'hard', enemyDisplayNames: [hero.name, hero.name, hero.name], pressure: 3 });
  const end = runAutoBattle(opening, 7);
  const foes = new Set(end.enemy.units.map(u => u.uid));
  const gains = end.events.filter(e => e.code === 'shield_gain');
  const purges = end.events.filter(e => e.code === 'status_remove' && e.payload.status === '护盾');
  assert.ok(gains.some(e => e.turn > 1 && foes.has(String(e.payload.targetUid))));
  assert.ok(gains.some(e => e.payload.targetUid === hero.uid));
  assert.ok(purges.some(e => e.payload.actorUid === hero.uid && foes.has(String(e.payload.targetUid))));
  for (const event of [...gains, ...purges]) {
    assert.ok(event.payload.actorUid && event.payload.targetUid);
  }
  assert.equal(summarizeBattle(end).rows[0]!.shields, opening.player.units[0]!.shield);
});

function battleFixture() {
  const player = createInitialPlayer(17);
  return createBattle(buildPlayerParty(player), player.seed, 0);
}

test('复盘合计同一人多次联动，受益者去重，不重复计入伤害或回气', () => {
  const battle = battleFixture();
  const [actor, ally] = battle.player.units;
  const payload = {actorUid: actor!.uid, targetUid: ally!.uid, effectId: 'fx_qi_share', amount: 4};
  battle.events = [
    {code:'equipment_proc', turn:1, payload},
    {code:'equipment_proc', turn:2, payload:{...payload, amount:1}},
    {code:'equipment_proc', turn:3, payload:{...payload, actorUid:battle.enemy.units[0]!.uid}},
    {code:'qi_gain', turn:1, payload:{actorUid:ally!.uid, qiGain:4}},
    {code:'qi_gain', turn:2, payload:{actorUid:ally!.uid, qiGain:1}},
  ];
  const summary = summarizeBattle(battle);
  assert.equal(summary.equipmentProcs.length, 1);
  assert.equal(summary.equipmentProcs[0]!.amount, 5);
  assert.deepEqual(summary.equipmentProcs[0]!.recipients, [ally!.name]);
  assert.equal(summary.rows[1]!.extraQi, 5);
  assert.equal(summary.totalDamage, 0);
});

test('summary counts mutually-exclusive hit, crit and block once, not follow-up labels', () => {
  const battle = battleFixture();
  const actor = battle.player.units[0]!;
  const target = battle.enemy.units[0]!;
  battle.events = [
    { code: 'hit', turn: 1, payload: { actor: actor.name, target: target.name, amount: 10 } },
    { code: 'crit', turn: 1, payload: { actor: actor.name, target: target.name, amount: 20 } },
    { code: 'block', turn: 1, payload: { actor: actor.name, target: target.name, amount: 5 } },
    { code: 'follow_up', turn: 1, payload: { actor: actor.name, target: target.name, amount: 20 } },
    { code: 'follow_up', turn: 1, payload: { actor: actor.name, target: target.name, amount: 3, standaloneDamage: true } },
  ];
  assert.equal(summarizeBattle(battle).totalDamage, 38);
});

test('summary uses actual healing, separates extra qi and records first friendly death', () => {
  const battle = battleFixture();
  const actor = battle.player.units[0]!;
  battle.events = [
    { code: 'heal', turn: 1, payload: { actor: actor.name, target: actor.name, amount: 99, actualAmount: 4 } },
    { code: 'turn_start', turn: 1, payload: { actor: actor.name, qiGain: 5 } },
    { code: 'qi_gain', turn: 1, payload: { actor: actor.name, qiGain: 7 } },
    { code: 'unit_down', turn: 2, payload: { target: actor.name } },
    { code: 'unit_down', turn: 3, payload: { target: actor.name } },
  ];
  const summary = summarizeBattle(battle);
  assert.equal(summary.totalHealing, 4);
  assert.equal(summary.rows[0]!.extraQi, 7);
  assert.equal(summary.firstDown?.turn, 2);
});

test('summary never guesses identical names, but accepts explicit unit ids', () => {
  const battle = battleFixture();
  const actor = battle.player.units[0]!;
  battle.enemy.units[0]!.name = actor.name;
  battle.events = [
    { code: 'hit', turn: 1, payload: { actor: actor.name, amount: 50 } },
    { code: 'hit', turn: 1, payload: { actor: actor.name, actorUid: actor.uid, amount: 8 } },
  ];
  assert.equal(summarizeBattle(battle).totalDamage, 8);
});

test('actual counter-follow damage is included, unlike follow-up labels after ordinary hits', () => {
  const battle = battleFixture();
  for (const unit of battle.enemy.units) {
    unit.counter = 1;
    unit.counterFollow = true;
  }
  const final = runAutoBattle(battle, 932);
  const playerNames = new Set(final.player.units.map(unit => unit.name));
  const directCounter = final.events.filter(event => event.code === 'follow_up' &&
    event.payload.standaloneDamage === true && playerNames.has(String(event.payload.target)));
  assert.ok(directCounter.length > 0, '真实反击链应记录独立伤害');
  const expected = final.events.filter(event => playerNames.has(String(event.payload.target)) &&
    (['hit', 'crit', 'block'].includes(event.code) || event.code === 'follow_up' && event.payload.standaloneDamage === true))
    .reduce((sum, event) => sum + Number(event.payload.amount ?? 0), 0);
  const actual = summarizeBattle(final).rows.reduce((sum, row) => sum + row.taken, 0);
  assert.equal(actual, expected);
});
