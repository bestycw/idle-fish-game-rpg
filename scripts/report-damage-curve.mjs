import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

const count = Number(process.argv[2] ?? 100);
assert.ok(Number.isSafeInteger(count) && count > 0);
const base = g.skipPrologueToMainline(g.createInitialPlayer(2001));
base.chapterCleared = 10;
base.twin = { learned: ['regen'] };
const weapon = g.generateEquipment(g.createRng(12), 'weapon', { rarity: 'common', itemLevel: 1 });
const spirit = 'gear_spirit_gate';
let fights = 0;

function party(level, slot, variant) {
  let p = structuredClone(base);
  p.formation = { hero: 2, huangzhong: slot };
  if (variant === '徐庶') p.formation.xushu = 7;
  for (const id of Object.keys(p.formation)) {
    p.roster[id].owned = true;
    p.roster[id].level = level;
  }
  if (variant === '凡武') {
    p.inventory.push(weapon);
    p = g.equipItem(p, weapon.id, 'hero');
    assert.equal(p.characterEquip.hero.weapon, weapon.id);
  }
  if (variant === '借影替身') p = g.setArt(g.setArt(p, 'hero', 'borrow'), 'kit_hero_chest', 'guard');
  return p;
}

function distribution(hits) {
  hits.sort((a,b) => a-b);
  const q = pct => hits[Math.floor((hits.length - 1) * pct)];
  return `${q(.1)}/${q(.5)}/${q(.9)} 一点${hits.filter(n => n === 1).length}/${hits.length}`;
}

// 同一目标首击，排除技能占比、击杀顺序和暴击对战报中位数的影响。
function measureBasic(level, variant) {
  const p = party(level, 8, variant);
  const b = g.createBattle(g.buildPlayerParty(p), 7, 0);
  const hero = b.player.units.find(u => u.templateId === 'hero');
  hero.spd = 1000;
  hero.critRating = 0;
  const target = b.enemy.units[0];
  Object.assign(target, { slot: 1, def: 20, block: 0, dodge: 0 });
  b.enemy.units = [target];
  const end = g.stepAuto(b, 7);
  const hit = end.events.find(e => e.code === 'hit' && e.payload.actorUid === hero.uid);
  assert.ok(hit);
  console.log(`主角 Lv${level} ${variant} 攻${hero.atk} 血${hero.maxHp} 对20防前排普攻${hit.payload.amount}`);
  return hit.payload.amount;
}

function sample(id, cursor, level, slot = 8, variant = '原装') {
  const ready = party(level, slot, variant);
  const ours = [], theirs = [];
  let wins = 0, timeout = 0, turns = 0, atk;
  for (let i = 0; i < count; i++) {
    const seed = 7 + i * 997;
    const p = { ...ready, seed, huntSeeds: g.huntSeeds(seed), encounterIndex: cursor };
    const b = g.buildBagTrialOpening(p, id, g.pickUnlockedEncounterIndex(p, id, cursor));
    assert.ok(b, id);
    const start = g.startBattleSession(p, b, { id:'curve', source:'dungeon', dungeonId:id, returnTo:'trials' });
    assert.ok(start.ok, start.message);
    const session = start.state.battleSession;
    const opening = session.battle;
    if (id === spirit && cursor === 1) assert.equal(opening.encounterId, 'boss_spirit_wall_nova');
    atk = opening.player.units.find(u => u.templateId === 'hero').atk;
    const players = new Set(opening.player.units.map(u => u.uid));
    const enemies = new Set(opening.enemy.units.map(u => u.uid));
    const end = g.runAutoBattle(opening, session.seed);
    assert.notEqual(end.status, 'ongoing');
    fights++;
    wins += Number(end.status === 'won');
    turns += end.turn;
    timeout += Number(end.events.some(e => e.code === 'battle_end' && e.payload.reason === 'timeout'));
    for (const { code, payload } of end.events) {
      if (!['hit','crit','block'].includes(code)) continue;
      assert.ok(players.has(payload.actorUid) || enemies.has(payload.actorUid));
      (players.has(payload.actorUid) ? ours : theirs).push(payload.amount);
    }
  }
  console.log(id, cursor, `Lv${level}`, `2+${slot}`, variant, `攻${atk}`, `胜${wins}/${count}`,
    `超时${timeout}`, `均回合${(turns/count).toFixed(1)}`, '我', distribution(ours), '敌', distribution(theirs));
  return { wins, timeout, ours };
}

const levels = [1, 3, 5, 6, 7, 8, 9, 10, 15, 20];
const basics = levels.map(level => measureBasic(level, '原装'));
assert.deepEqual(basics, [...basics].sort((a,b) => a-b));
assert.ok(measureBasic(5, '凡武') > basics[levels.indexOf(5)]);
const results = {};
for (const def of g.GEAR_DUNGEON_DEFS.filter(d => d.tier === 'normal')) {
  const row = sample(def.id, def.id === 'gear_raider_trail' ? 2 : def.id === spirit ? 1 : 0, 5);
  if (def.id === spirit) results[5] = row;
  assert.ok(row.ours.filter(n => n === 1).length < row.ours.length * .05, def.id);
}
for (const level of levels.filter(l => l !== 5)) results[level] = sample(spirit, 1, level);
for (const variant of ['凡武','徐庶','借影替身']) {
  for (const slot of [8, 3]) results[variant + slot] = sample(spirit, 1, 5, slot, variant);
}
sample('gear_spirit_array', 2, 20, 8, '徐庶');
console.log('总场次', fights);
if (count === 100) {
  assert.ok(results[10].wins >= 50 && results[10].timeout <= 50, '10级原装队至少半数可通关');
  assert.ok(results['徐庶8'].wins >= results[5].wins + 20, '补入灵伤伙伴有收益');
  assert.ok(results['借影替身8'].wins >= results['借影替身3'].wins + 20, '分散站位保留优势');
}
