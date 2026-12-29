import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';

export const scenarios = [
  { id: 'gear_break_wall', name: '盾鸣廊', encounter: 'hunt_wall_patrol' },
  { id: 'gear_arrow_lane', name: '落鸦矢道', encounter: 'boss_archers' },
  { id: 'gear_oil_well', name: '油火井', encounter: 'boss_oil' },
];

// 固定实验档，手动拥有伙伴、开放副本和设为五级。不是自然成长档。
// 两组从同一档复制，只改武器规则，满血、初始气和速度均由正式开战逻辑计算。
export function makePlayer(seed, formation = { hero: 2, huangzhong: 8 }, level = 5) {
  let p = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  Object.assign(p, { seed, huntSeeds: g.huntSeeds(seed), chapterCleared: 4, formation, twin: undefined });
  for (const id of Object.keys(formation)) {
    p.roster[id] = { ...g.defaultProgress(id), owned: true, level };
    if (!p.characterEquip?.[id]?.weapon) {
      const weapon = { ...g.generateEquipment(g.createRng(735), 'weapon', { rarity: 'common', itemLevel: 1 }),
        id: `m2-weapon-${id}` };
      p = g.equipItem({ ...p, inventory: [...p.inventory, weapon] }, weapon.id, id);
    }
  }
  return p;
}

export function withArrow(player, holder, variant) {
  const p = structuredClone(player);
  const weapon = p.inventory.find(item => item.id === p.characterEquip[holder].weapon);
  assert.ok(weapon);
  weapon.ruleId = 'return_arrow';
  weapon.arrowVariant = variant;
  return p;
}

export function opening(player, id) {
  const index = g.pickUnlockedEncounterIndex(player, id, player.encounterIndex);
  const battle = g.buildBagTrialOpening(player, id, index);
  assert.ok(battle, `${id} 无法按正式规则开战`);
  const def = g.getGearDungeon(id);
  assert.ok(g.gearHasEncounter(def.encounterPool, battle.encounterId), `${id} 使用了错误遭遇 ${battle.encounterId}`);
  const started = g.startBattleSession(player, battle, {
    source: 'dungeon', dungeonId: id, id: 'm2-control', returnTo: 'trials',
  });
  assert.ok(started.ok, started.message);
  return started;
}

// 只计我方有明确来源的事件，敌方应弦和治疗单独统计。
export function readBattle(battle) {
  const friendly = new Set(battle.player.units.map(unit => unit.uid));
  const hostile = new Set(battle.enemy.units.map(unit => unit.uid));
  const own = battle.events.filter(event => friendly.has(event.payload.actorUid));
  const enemy = battle.events.filter(event => hostile.has(event.payload.actorUid));
  const sum = (events, source) => events.filter(event => event.payload.source === source && event.code === 'follow_up');
  const arrows = sum(own, 'return_arrow');
  const reverse = sum(own, 'overheal_flow');
  return {
    won: battle.status === 'won', turns: battle.turn,
    arrows: arrows.length, reverse: reverse.length,
    reverseDamage: reverse.reduce((n, e) => n + Number(e.payload.amount ?? 0), 0),
    enemyArrows: sum(enemy, 'return_arrow').length,
    enemyHealing: enemy.filter(e => e.code === 'heal').reduce((n, e) => n + Number(e.payload.actualAmount ?? e.payload.amount ?? 0), 0),
    firstDown: g.summarizeBattle(battle).firstDown?.name ?? '',
    timeout: battle.events.some(e => e.payload.reason === 'timeout'),
  };
}

export function fight(player, id) {
  const started = opening(player, id);
  const session = started.state.battleSession;
  return readBattle(g.runAutoBattle(session.battle, session.seed));
}

function summarize(values) {
  return {
    胜场: values.filter(row => row.won).length,
    平均回合: +(values.reduce((n, row) => n + row.turns, 0) / values.length).toFixed(2),
    我方规则触发场次: values.filter(row => row.arrows || row.reverse).length,
    我方应弦次数: values.reduce((n, row) => n + row.arrows, 0),
    我方逆流次数: values.reduce((n, row) => n + row.reverse, 0),
    我方逆流伤害: values.reduce((n, row) => n + row.reverseDamage, 0),
    敌方应弦次数: values.reduce((n, row) => n + row.enemyArrows, 0),
    敌方实际治疗: values.reduce((n, row) => n + row.enemyHealing, 0),
    超时: values.filter(row => row.timeout).length,
  };
}

export function report(samples = 100) {
  const teams = [
    { label: '两人队', formation: { hero: 2, huangzhong: 8 }, holder: 'huangzhong' },
    { label: '三人治疗队', formation: { hero: 2, huangzhong: 8, tieguaili: 5 }, holder: 'tieguaili' },
    { label: '五人队', formation: { hero: 2, huangzhong: 8, tieguaili: 5, quyuan: 1, xushu: 7 }, holder: 'tieguaili' },
  ];
  const result = [];
  for (const scenario of scenarios) for (const team of teams) {
    const pairs = [];
    for (let i = 0; i < samples; i++) {
      const seed = 17000 + i * 997;
      const p = makePlayer(seed, team.formation);
      p.encounterIndex = i % 3;
      const base = fight(p, scenario.id);
      const variants = [undefined, ...Object.keys(g.ARROW_VARIANTS)].map(variant =>
        fight(withArrow(p, team.holder, variant), scenario.id));
      pairs.push({ seed, base, variants });
    }
    result.push({
      副本: scenario.name, 阵容: team.label, 实验持有者: team.holder, 样本数: samples,
      无应弦: summarize(pairs.map(row => row.base)),
      规则对照: [undefined, ...Object.keys(g.ARROW_VARIANTS)].map((variant, index) => ({
        名称: g.arrowName(variant), ...summarize(pairs.map(row => row.variants[index])),
        翻盘: pairs.filter(row => !row.base.won && row.variants[index].won).length,
        反失: pairs.filter(row => row.base.won && !row.variants[index].won).length,
        同胜加速: pairs.filter(row => row.base.won && row.variants[index].won && row.variants[index].turns < row.base.turns).length,
      })),
    });
  }
  return { 说明: '固定实验档，同队同等级同底材同敌阵同种子，只改武器规则。各阵容人数不同，不能横向称为同资源。未模拟自然获取、实际穿戴或真人留存。', 结果: result };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = report(Number(process.argv[2] ?? 100));
  if (process.argv[3]) await writeFile(process.argv[3], JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}
