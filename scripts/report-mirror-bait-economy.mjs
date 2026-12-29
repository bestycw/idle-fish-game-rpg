/**
 * 镜饵的自然成长对照：同一成长快照、同一普通副本和战斗种子，
 * 比较未启用与启用镜饵。机制对照会临时提供可用镜铸武器，
 * 真实制作率则严格按快照内现有材料与闲置武器统计。
 */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';
import { journey } from './report-m2-journey.mjs';

const SOURCES = ['gear_break_wall', 'gear_oil_well', 'gear_arrow_lane', 'gear_shield_vault'];
const CHECKPOINTS = new Set([10, 30, 100]);
const round = (value, digits = 3) => Number(value.toFixed(digits));

function battleTrial(snapshot, dungeonId, baited, seedTag) {
  const candidates = g.weaponSpiritCandidates(snapshot);
  // 机制隔离分支允许复用快照里已有的武器作为敌方剑灵原型。
  // 是否能合法影铸并炼饵，另由 naturalCraftingReadiness 严格统计。
  const sourceWeapon = candidates[0] ?? snapshot.inventory.find(item => item.slot === 'weapon');
  assert.ok(sourceWeapon, '本组战斗机制对照需要成长档里至少有一件武器');
  let base = baited
    ? { ...structuredClone(snapshot), mirrorBait: { itemId: sourceWeapon.id } }
    : structuredClone(snapshot);
  const cost = g.staminaCostForDungeon(dungeonId);
  const missing = Math.max(0, cost - g.getStaminaView(base).current);
  if (missing) base = g.syncStamina(base, base.staminaUpdatedAt + missing * g.STAMINA_REGEN_MS);
  const index = g.pickUnlockedEncounterIndex(base, dungeonId, base.encounterIndex);
  const battle = g.createBattle(g.buildPlayerParty(base), base.seed + base.wins,
    index, { pressure: g.gearDungeonBattlePressure(dungeonId), rollEncounterModifiers: true });
  const id = `mirror-bait-${seedTag}-${baited ? 'on' : 'off'}`;
  const opened = g.startBattleSession(base, battle, {
    id, source: 'dungeon', dungeonId, returnTo: 'trials', mirrorBait: baited || undefined,
  });
  assert.ok(opened.ok, opened.message);
  if (baited) {
    assert.equal(opened.state.mirrorBait, undefined, '镜饵应在正式开战時消耗');
    assert.ok(opened.state.battleSession.battle.enemy.units.some(unit => unit.weaponSpiritOf));
  }
  const session = opened.state.battleSession;
  const battleEnd = g.runAutoBattle(session.battle, session.seed);
  const settled = g.settleBattleSession(opened.state, battleEnd, session.id);
  assert.equal(settled.applied, true);
  const reward = settled.state.battleSession.settlement;
  return {
    won: battleEnd.status === 'won',
    turns: battleEnd.turn,
    encounterId: battleEnd.encounterId,
    seed: session.seed,
    enemiesAtStart: session.battle.enemy.units.length,
    equipment: [reward.equipment, ...reward.bonusEquipment].filter(Boolean).length,
    baitDrop: reward.lines.some(line => line.includes('额外装备判定成功')),
    stamina: session.staminaSpent,
  };
}

function naturalCraftingReadiness(player) {
  const ores = player.materials?.[g.SPIRIT_ORE_ID] ?? 0;
  const herbs = player.materials?.[g.MIRROR_BAIT_HERB_ID] ?? 0;
  const candidates = g.weaponSpiritCandidates(player);
  const deployedOwners = Object.keys(player.formation).filter(id => player.roster[id]?.owned);
  // 留影矿只在影铸时投入一次；之后复用该剑灵，仅消耗灵草。
  const hasReusableSpirit = Boolean(player.weaponSpirit && player.inventory.some(item =>
    item.id === player.weaponSpirit?.itemId && item.slot === 'weapon'));
  const ready = (hasReusableSpirit || (ores >= 1 && candidates.length > 0 && deployedOwners.length > 0)) &&
    herbs >= g.MIRROR_BAIT_HERB_COST;
  return { ores, herbs, idleWeapons: candidates.length, ready };
}

function miningPace() {
  return [1, 5, 10, 25, 50].map(attempts => ({
    灵矿次数: attempts,
    消耗体力: attempts * g.MINE_STAMINA_COST,
    至少1矿概率: 100,
    至少2矿概率: round((1 - (1 - g.SPIRIT_ORE_CHANCE) ** (attempts - 1)) * 100, 2),
  }));
}

export function mirrorBaitEconomyReport(samples = 100) {
  const byCheckpoint = new Map([...CHECKPOINTS].map(point => [point, []]));
  for (let index = 0; index < samples; index++) {
    const seed = 7 + index * 997;
    journey(seed, 100, undefined, (player, point) => {
      if (!CHECKPOINTS.has(point)) return;
      const unlocked = SOURCES.filter(source => g.getGearDungeon(source)?.tier === 'normal' &&
        g.isContentUnlocked(player, 'dungeon', source));
      if (!unlocked.length) return;
      const readiness = naturalCraftingReadiness(player);
      for (const source of unlocked) {
        const ordinary = battleTrial(player, source, false, `${seed}-${point}-${source}`);
        // 单纯测战斗机制时只注入一份一次性准备，不把该注入计入真实制作率。
        const baited = battleTrial(player, source, true, `${seed}-${point}-${source}`);
        assert.equal(ordinary.stamina, baited.stamina, '同一场对照的体力预算必须相同');
        assert.equal(ordinary.encounterId, baited.encounterId, '同一场对照必须使用同一个敌阵');
        assert.equal(ordinary.seed, baited.seed, '同一场对照必须使用同一个战斗种子');
        byCheckpoint.get(point).push({ seed, source, readiness, ordinary, baited });
      }
    });
    if ((index + 1) % 10 === 0) console.error(`镜饵自然成长对照 ${index + 1}/${samples}`);
  }

  const summarize = (rows) => {
    const totalWins = key => rows.filter(row => row[key].won).length;
    const totalEquipment = key => rows.reduce((sum, row) => sum + row[key].equipment, 0);
    const winsOff = totalWins('ordinary'), winsOn = totalWins('baited');
    const itemsOff = totalEquipment('ordinary'), itemsOn = totalEquipment('baited');
    const paired = rows.filter(row => row.ordinary.won && row.baited.won);
    return {
      成长档数: rows.length,
      实际可制作镜饵档数: rows.filter(row => row.readiness.ready).length,
      材料库存合计: {
        留影矿: rows.reduce((sum, row) => sum + row.readiness.ores, 0),
        灵草: rows.reduce((sum, row) => sum + row.readiness.herbs, 0),
        闲置武器档数: rows.filter(row => row.readiness.idleWeapons > 0).length,
      },
      镜饵机制对照: {
        基础路线胜场: `${winsOff}/${rows.length}`,
        镜饵路线胜场: `${winsOn}/${rows.length}`,
        基础路线装备件数: itemsOff,
        镜饵路线装备件数: itemsOn,
        镜饵额外出货次数: rows.filter(row => row.baited.baitDrop).length,
        同种子均胜场次: paired.length,
        同胜场镜饵平均装备件: round(paired.reduce((sum, row) => sum + row.baited.equipment, 0) / Math.max(1, paired.length)),
        同胜场基础平均装备件: round(paired.reduce((sum, row) => sum + row.ordinary.equipment, 0) / Math.max(1, paired.length)),
        每100体力装备件_基础: round(itemsOff / Math.max(1, rows.reduce((sum, row) => sum + row.ordinary.stamina, 0)) * 100),
        每100体力装备件_镜饵: round(itemsOn / Math.max(1, rows.reduce((sum, row) => sum + row.baited.stamina, 0)) * 100),
        基础路线胜场平均回合: round(rows.filter(row => row.ordinary.won).reduce((sum, row) => sum + row.ordinary.turns, 0) / Math.max(1, winsOff)),
        镜饵路线胜场平均回合: round(rows.filter(row => row.baited.won).reduce((sum, row) => sum + row.baited.turns, 0) / Math.max(1, winsOn)),
      },
      反例: {
        基础胜镜饵败: rows.filter(row => row.ordinary.won && !row.baited.won).map(row => row.seed),
        基础败镜饵胜: rows.filter(row => !row.ordinary.won && row.baited.won).map(row => row.seed),
      },
    };
  };

  return {
    说明: '固定成长策略下的同快照、同副本、同战斗种子对照。对每档已开放的普通本各试一场。战斗机制分支临时注入已制作镜饵以隔离敌方剑灵与掉落效果，不能代表自然档实际拥有镜饵；真实制作率按现有影铸或1块留影矿、2株灵草和闲置武器统计。不是玩家行为、胜率承诺或真人留存证据。',
    样本数: samples,
    额外装备判定率: `${g.MIRROR_BAIT_BONUS_DROP_CHANCE * 100}%`,
    当前配方机会成本: '影铸剑灵一次性消耗1块留影矿和一把闲置武器；以后每份镜饵复用该剑灵，只消耗2株灵草。',
    留影矿获取节奏: {
      规则: `灵矿每次消耗${g.MINE_STAMINA_COST}体力，灵矿和秘矿首采共保底一次，后续每次${g.SPIRIT_ORE_CHANCE * 100}%，每日基础上限${g.MINE_DAILY_LIMIT}次。`,
      统计: miningPace(),
      首块采矿次数: 1,
      首块体力: g.MINE_STAMINA_COST,
      后续每块期望采矿次数: 1 / g.SPIRIT_ORE_CHANCE,
      后续每块期望体力: g.MINE_STAMINA_COST / g.SPIRIT_ORE_CHANCE,
    },
    检查点: Object.fromEntries([...byCheckpoint].map(([point, rows]) => [point, Object.fromEntries(
      SOURCES.map(source => [source, summarize(rows.filter(row => row.source === source))])
    )])),
    原始配对样本: [...byCheckpoint].flatMap(([point, rows]) => rows.map(row => ({ 检查点: point, ...row }))),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const samples = Math.max(1, Math.min(100, Number(process.argv[2]) || 100));
  const result = mirrorBaitEconomyReport(samples);
  if (process.argv[3]) {
    await mkdir(dirname(process.argv[3]), { recursive: true });
    await writeFile(process.argv[3], `${JSON.stringify(result, null, 2)}\n`);
  }
  const { 原始配对样本: _samples, ...summary } = result;
  console.log(JSON.stringify(summary, null, 2));
}
