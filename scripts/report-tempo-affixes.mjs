import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

const count = Number(process.argv[2] ?? 100);
assert.ok(Number.isSafeInteger(count) && count > 0);

const base = g.skipPrologueToMainline(g.createInitialPlayer(2001));
base.chapterCleared = 10;
base.twin = { learned: ['regen'] };
base.formation = { hero: 2, huangzhong: 8 };
for (const id of Object.keys(base.formation)) {
  base.roster[id].owned = true;
  base.roster[id].level = 5;
}

const weapon = g.generateEquipment(g.createRng(611), 'weapon', { rarity: 'common', itemLevel: 1 });
const feet = g.generateEquipment(g.createRng(612), 'feet', { rarity: 'common', itemLevel: 1 });
const conditions = {
  regularWeapon: { defId: 'vs_front', name: '对前排', value: .13, min: .1, max: .16 },
  regularFeet: { defId: 'dmg_taken_reduce', name: '受伤害减少', value: .06, min: .04, max: .08 },
  momentum: { defId: 'momentum', name: '蓄势', value: .04, min: .03, max: .05 },
  dull: { defId: 'dull', name: '迟钝', value: .14, min: .12, max: .15 },
};

const variants = {
  常规: ['regularWeapon', 'regularFeet'],
  只蓄势: ['momentum', 'regularFeet'],
  只迟钝: ['regularWeapon', 'dull'],
  组合: ['momentum', 'dull'],
};

function ready(variant) {
  let player = structuredClone(base);
  const w = structuredClone(weapon);
  const f = structuredClone(feet);
  const [weaponCondition, feetCondition] = variants[variant];
  w.conditions = [conditions[weaponCondition]];
  f.conditions = [conditions[feetCondition]];
  player.inventory.push(w, f);
  player = g.equipItem(player, w.id, 'huangzhong');
  player = g.equipItem(player, f.id, 'huangzhong');
  return player;
}

const readyPlayers = Object.fromEntries(Object.keys(variants).map(name => [name, ready(name)]));
const rows = [];
let fights = 0;
for (const def of g.GEAR_DUNGEON_DEFS.filter(d => d.tier === 'normal')) {
  const cursor = def.id === 'gear_raider_trail' ? 2 : def.id === 'gear_spirit_gate' ? 1 : 0;
  const outcomes = {};
  for (const [variant, player] of Object.entries(readyPlayers)) {
    let wins = 0, timeout = 0, turns = 0, tempo = 0, finale = 0;
    const won = [];
    for (let i = 0; i < count; i++) {
      const seed = 7 + i * 997;
      const p = { ...player, seed, huntSeeds: g.huntSeeds(seed), encounterIndex: cursor };
      const opening = g.buildBagTrialOpening(p, def.id, g.pickUnlockedEncounterIndex(p, def.id, cursor));
      assert.ok(opening, def.id);
      const start = g.startBattleSession(p, opening, { id: 'tempo', source: 'dungeon', dungeonId: def.id, returnTo: 'trials' });
      assert.ok(start.ok, start.message);
      const end = g.runAutoBattle(start.state.battleSession.battle, start.state.battleSession.seed);
      fights++;
      const victory = end.status === 'won';
      won.push(victory);
      wins += Number(victory);
      timeout += Number(end.events.some(e => e.code === 'battle_end' && e.payload.reason === 'timeout'));
      turns += end.turn;
      const procs = end.events.filter(e => e.code === 'follow_up' && e.payload.source === 'tempo_condition');
      tempo += procs.length;
      finale += procs.filter(e => Number(e.payload.finale) > 0).length;
    }
    outcomes[variant] = { wins, timeout, turns, tempo, finale, won };
  }
  const baseWins = outcomes.常规.won;
  for (const [variant, row] of Object.entries(outcomes)) {
    rows.push({
      副本: def.id,
      配置: variant,
      胜场: row.wins,
      超时: row.timeout,
      均回合: Number((row.turns / count).toFixed(1)),
      触发: row.tempo,
      压轴: row.finale,
      败转胜: row.won.filter((w, i) => w && !baseWins[i]).length,
      胜转败: row.won.filter((w, i) => !w && baseWins[i]).length,
    });
  }
}
console.table(rows);
console.log('总场次', fights);
if (count === 100) {
  const row = (dungeon, variant) => rows.find(r => r.副本 === dungeon && r.配置 === variant);
  assert.ok(row('gear_spirit_gate', '只迟钝').胜场 >= row('gear_spirit_gate', '常规').胜场 + 5, '碎星阵应体现后手收益');
  assert.ok(row('gear_arrow_lane', '常规').胜场 >= row('gear_arrow_lane', '只迟钝').胜场 + 5, '速攻敌阵应保留常规装优势');
}
