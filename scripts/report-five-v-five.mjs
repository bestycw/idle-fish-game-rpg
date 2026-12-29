import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as g from '../packages/game-core/dist/index.js';
import { grantStarterEquipmentKit } from '../packages/game-core/dist/equipment/starterKit.js';
import { checkBattle, checkParty } from './lib/five-party.mjs';

const count = Number(process.argv[2] ?? 30);
assert.ok(Number.isSafeInteger(count) && count > 0);
const prepared = process.argv.includes('--prepared');
const json = process.argv.includes('--json');
const output = process.argv.find(arg => arg.startsWith('--output='))?.slice('--output='.length);
const lootSeedArg = process.argv.find(arg => arg.startsWith('--loot-seed='));
const lootSeed = lootSeedArg ? Number(lootSeedArg.split('=')[1]) : 611;
assert.ok(Number.isSafeInteger(lootSeed));
const budget = process.argv.find(arg => arg.startsWith('--normal-budget='));
if (budget) g.FIVE_SQUAD_BUDGET.normal = Number(budget.split('=')[1]);
for (const arg of process.argv.filter(arg => arg.startsWith('--budget-'))) {
  const [key, value] = arg.slice('--budget-'.length).split('=');
  const def = g.getGearDungeon(key);
  assert.ok(def, key);
  def.squadBudget = Number(value);
}

const base = g.skipPrologueToMainline(g.createInitialPlayer(2001));
base.chapterCleared = 10;
base.twin = { learned: ['regen'] };

export const STANDARD_TEAMS = {
  均衡队: { hero: 2, zhangfei: 1, guanyu: 5, huatuo: 8, xushu: 7 },
  速攻队: { hero: 2, zhangfei: 1, huangzhong: 8, zhaoyun: 3, huatuo: 7 },
  后手队: { hero: 2, zhangfei: 1, guanyu: 5, huatuo: 8, xushu: 7 },
  控制队: { hero: 2, menghuo: 1, guanyu: 5, diaochan: 4, liubei: 7 },
  生存队: { hero: 2, zhangfei: 1, dianwei: 3, huatuo: 8, liubei: 7 },
};

const LEVEL_BY_TIER = { normal: 10, hard: 20, hell: 30, rift: 40 };
const TIER_LABELS = { normal: '普通', hard: '困难', hell: '地狱', rift: '秘境' };
// 仅为受控装备准备夹具，不模拟通关、资源消耗或自然成长。
const PREVIOUS_SOURCE = { normal: 'gear_raider_trail', hard: 'gear_raider_trail',
  hell: 'gear_raider_hard', rift: 'gear_warden_trial' };

function prepareEquipment(player, tier) {
  const initialLevels = Object.fromEntries(Object.keys(player.formation).map(id => [id, player.roster[id].level]));
  for (let i = 0; i < 100; i++) {
    const reward = g.grantDungeonReward(player, PREVIOUS_SOURCE[tier], false, false,
      undefined, undefined, undefined, false, lootSeed + i * 997);
    player = { ...player, inventory: reward.state.inventory };
  }
  // 轮流给队员配装，不让首位成员独占全部候选。仍采用正式安全配装规则。
  const members = Object.keys(player.formation);
  for (const slot of g.EQUIP_SLOTS) {
    const candidates = new Set(player.inventory.filter(item => item.slot === slot).map(item => item.id));
    for (const id of members) player = g.autoEquipBest(player, id, candidates).state;
  }
  for (const id of members) {
    assert.equal(player.roster[id].level, initialLevels[id], '装备夹具不能增加等级');
    for (const itemId of Object.values(player.characterEquip[id])) {
      const item = player.inventory.find(item => item.id === itemId);
      assert.ok(item && g.canWearEquipment(item, player.roster[id].breakthroughTier ?? 0), '所有装备必须实际可穿');
    }
  }
  return player;
}

function team(form, level) {
  let player = structuredClone(base);
  player.formation = form;
  for (const id of Object.keys(form)) {
    player.roster[id].owned = true;
    player.roster[id].level = level;
    let realm = 0;
    while (g.levelCapForTier(realm) < level) {
      realm++;
      assert.ok(realm < 17, '测试等级必须存在合法境界');
    }
    player.roster[id].breakthroughTier = realm;
  }
  player = grantStarterEquipmentKit(player);
  assert.equal(Object.keys(player.formation).length, 5);
  return player;
}

function equipTempoBuild(player) {
  const guanyuEquipment = player.characterEquip?.guanyu;
  const weaponId = guanyuEquipment?.weapon;
  const feetId = guanyuEquipment?.feet;
  assert.ok(weaponId && feetId, '后手队的关羽应先获得入门武器和鞋子');
  const conditionsById = {
    [weaponId]: [{ defId: 'momentum', name: '蓄势', value: .04, min: .03, max: .05 }],
    [feetId]: [{ defId: 'dull', name: '迟钝', value: .14, min: .12, max: .15 }],
  };
  player.inventory = player.inventory.map(item =>
    conditionsById[item.id] ? { ...item, conditions: conditionsById[item.id] } : item,
  );
  return player;
}

const rows = [];
const equipmentRows = [];
let fights = 0;
const tierCounts = new Set();
for (const dungeon of g.GEAR_DUNGEON_DEFS) {
  const cursor = dungeon.id === 'gear_raider_trail' ? 2 : dungeon.id === 'gear_spirit_gate' ? 1 : 0;
  const level = LEVEL_BY_TIER[dungeon.tier];
  assert.ok(level, `未配置副本档位等级：${dungeon.id} (${dungeon.tier})`);
  tierCounts.add(dungeon.tier);
  for (const [name, form] of Object.entries(STANDARD_TEAMS)) {
    let ready = team(form, level);
    if (prepared) ready = prepareEquipment(ready, dungeon.tier);
    if (name === '后手队') ready = equipTempoBuild(ready);
    checkParty(ready, dungeon.id);
    const equippedIds = new Set(Object.keys(form).flatMap(id => Object.values(ready.characterEquip[id])));
    const worn = ready.inventory.filter(item => equippedIds.has(item.id));
    equipmentRows.push({ 副本: dungeon.id, 队伍: name, 已穿件数: worn.length,
      入门件数: worn.filter(item => item.id.startsWith('kit_')).length,
      装等: [...new Set(worn.map(item => item.itemLevel))].sort((a,b) => a-b),
      境界: ready.roster.hero.breakthroughTier,
      因境界不可穿件数: ready.inventory.filter(item => !g.canWearEquipment(item, ready.roster.hero.breakthroughTier)).length });
    const encounters = new Set();
    let wins = 0, timeout = 0, turns = 0, deaths = 0, enemies = 0;
    for (let i = 0; i < count; i++) {
      const seed = 7 + i * 997;
      const player = { ...ready, seed, huntSeeds: g.huntSeeds(seed), encounterIndex: cursor };
      const opening = g.buildBagTrialOpening(player, dungeon.id, g.pickUnlockedEncounterIndex(player, dungeon.id, cursor + i));
      assert.ok(opening, dungeon.id);
      encounters.add(opening.encounterId);
      assert.equal(g.buildPlayerParty(player).length, 5, '我方必须满编');
      const enemyBodies = opening.enemy.units.filter(u => !u.shadeOf && !u.weaponSpiritOf).length;
      assert.equal(enemyBodies, 5, `${dungeon.id} 应为 5 名敌方本体，实际 ${enemyBodies}`);
      enemies += enemyBodies;
      const start = g.startBattleSession(player, opening, { id: '5v5', source: 'dungeon', dungeonId: dungeon.id, returnTo: 'trials' });
      assert.ok(start.ok, start.message);
      checkBattle(player, dungeon.id, start.state.battleSession.battle);
      const end = g.runAutoBattle(start.state.battleSession.battle, start.state.battleSession.seed);
      fights++;
      wins += Number(end.status === 'won');
      timeout += Number(end.events.some(e => e.code === 'battle_end' && e.payload.reason === 'timeout'));
      turns += end.turn;
      deaths += end.player.units.filter(u => !u.shadeOf && !u.weaponSpiritOf && (u.dead || u.hp <= 0)).length;
    }
    rows.push({
      副本: dungeon.id, 档位: TIER_LABELS[dungeon.tier], 等级: level, 队伍: name,
      遭遇: [...encounters],
      敌人数: Number((enemies / count).toFixed(1)), 胜场: wins, 超时: timeout,
      均回合: Number((turns / count).toFixed(1)), 均阵亡: Number((deaths / count).toFixed(1)),
    });
  }
}
assert.deepEqual([...tierCounts].sort(), Object.keys(TIER_LABELS).sort(), '应覆盖普通、困难、地狱、秘境四档');
if (!json) console.table(rows);
const summary = [];
for (const tier of Object.values(TIER_LABELS)) {
  const tierRows = rows.filter(row => row.档位 === tier);
  for (const name of Object.keys(STANDARD_TEAMS)) {
    const teamRows = tierRows.filter(row => row.队伍 === name);
    const total = teamRows.length * count;
    if (total === 0) continue;
    summary.push({
      档位: tier,
      队伍: name,
      副本数: teamRows.length,
      胜场: teamRows.reduce((sum, row) => sum + row.胜场, 0),
      总场: total,
      胜率: `${(teamRows.reduce((sum, row) => sum + row.胜场, 0) / total * 100).toFixed(1)}%`,
      超时: teamRows.reduce((sum, row) => sum + row.超时, 0),
      均回合: Number((teamRows.reduce((sum, row) => sum + row.均回合, 0) / teamRows.length).toFixed(1)),
      均阵亡: Number((teamRows.reduce((sum, row) => sum + row.均阵亡, 0) / teamRows.length).toFixed(1)),
    });
  }
}
const report = { 装备准备: prepared, 装备种子: lootSeed, 每组场数: count,
  来源: prepared ? PREVIOUS_SOURCE : '入门装', 说明: '固定等级、使用容纳等级的最低境界、无小节点或强化。预生成100次奖励仅取装备，非自然成长。后手队在同底材上人工置入中值词缀。遭遇游标轮换，仅覆盖当前解锁池。',
  总场次: fights, 装备明细: equipmentRows, 明细: rows, 汇总: summary };
if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
if (json) console.log(JSON.stringify(report, null, 2));
else {
  console.log('档位汇总');
  console.table(summary);
  console.log('总场次', fights);
}
