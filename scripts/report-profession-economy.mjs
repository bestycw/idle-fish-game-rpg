/**
 * 7/30日副业资源收支压力测试。
 * 这是明确假设下的资源模拟，不模拟战斗胜率、装备质量或真人消费偏好。
 */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';
import { journey } from './report-m2-journey.mjs';

const DAY_MS = 86_400_000;
const BASE_TIME = Date.UTC(2026, 0, 1, 12);
const DAYS = [7, 30];
const HUNTS_PER_DAY = 5;
const HUNT_COST = g.staminaCostForDungeon('gear_break_wall');

const scenarios = [
  { id: 'balanced_no_mining', name: '平衡采集·不挖矿·不炼镜饵', route: 'balanced', minesPerDay: 0, baitsPerDay: 0 },
  { id: 'balanced_one_bait', name: '平衡采集·每日挖矿·每日炼1份镜饵', route: 'balanced', minesPerDay: 5, baitsPerDay: 1 },
  { id: 'herb_five_baits', name: '寻药采集·每日挖矿·每日最多炼5份镜饵', route: 'herbs', minesPerDay: 5, baitsPerDay: 5 },
];

function addMaterial(state, id, count) {
  if (!count) return state;
  return { ...state, materials: { ...state.materials, [id]: (state.materials?.[id] ?? 0) + count } };
}

// 独立分支：只补足一次采矿所需的自然恢复，不补武器、伙伴或灵草。
function firstForgeTrial(snapshot) {
  if (!g.getAvailableMines(snapshot.chapterCleared).some(m => m.id === 'mine_spirit')) return {};
  const missing = Math.max(0, g.MINE_STAMINA_COST - snapshot.stamina);
  const now = snapshot.staminaUpdatedAt + missing * g.STAMINA_REGEN_MS;
  const mined = g.doMine(snapshot, 'mine_spirit', undefined, now);
  assert.ok(mined.ok && mined.spiritOre);
  const result = { unlocked: true, immediate: !missing };
  const weapon = g.weaponSpiritCandidates(mined.state)[0];
  if (!weapon) return result;
  const forged = g.forgeWeaponSpirit(mined.state, weapon.id, 'hero');
  assert.ok(forged.ok);
  result.forged = true;
  result.bait = g.brewMirrorBait(forged.state).ok;

  // 固定按上阵顺序，每人最多补一级。仅预留五次单场的草药，不模拟五连用饵。
  function train(reserve) {
    let player = forged.state, levels = 0;
    for (const id of Object.keys(player.formation)) {
      const plan = g.pillStepPreview(player, id);
      if (!plan || plan.cost + reserve > (player.materials?.[g.HERB_ID] ?? 0)) continue;
      const trained = g.takePillStep(player, id);
      assert.ok(trained.ok);
      player = trained.state;
      levels++;
    }
    return levels;
  }
  const reserve = HUNTS_PER_DAY * g.MIRROR_BAIT_HERB_COST;
  if ((forged.state.materials?.[g.HERB_ID] ?? 0) >= reserve) {
    result.levels = train(0);
    result.reservedLevels = train(reserve);
  }
  return result;
}

function simulate(seed, days, scenario) {
  const initial = g.createInitialPlayer(seed);
  const weapon = {
    id: `economy-weapon-${seed}`, name: '模拟闲置武器', slot: 'weapon', rarity: 'common',
    itemLevel: 1, baseStats: { atk: 1 }, affixes: [], enhanceLevel: 0, socketCount: 0,
  };
  let player = {
    ...initial,
    inventory: [...initial.inventory, weapon],
    chapterCleared: 6,
    stamina: g.STAMINA_MAX,
    staminaUpdatedAt: BASE_TIME,
  };
  let totalBaits = 0;
  let totalMines = 0;
  let firstSpiritDay;
  let harvestedHerbs = 0;
  let huntHerbs = 0;

  for (let day = 0; day < days; day++) {
    const now = BASE_TIME + day * DAY_MS;
    player = g.syncStamina(player, now);
    const gather = g.gatheringRouteYield(scenario.route, day * 12);
    harvestedHerbs += gather.herbs;
    player = addMaterial(player, g.HERB_ID, gather.herbs);
    player = { ...player, enhanceStones: (player.enhanceStones ?? 0) + gather.stones,
      equipmentFragments: (player.equipmentFragments ?? 0) + gather.fragments };

    const winsHerbs = g.HERBS_PER_WIN * HUNTS_PER_DAY;
    huntHerbs += winsHerbs;
    player = addMaterial(player, g.HERB_ID, winsHerbs);

    if (scenario.minesPerDay > 0) {
      const plan = g.mineBatchPreview(player, 'mine_secret', now);
      const count = Math.min(scenario.minesPerDay, plan.count);
      if (count > 0) {
        const mined = g.doMineBatch(player, 'mine_secret', count, now);
        assert.equal(mined.ok, true, `第${day + 1}天批量采矿失败`);
        player = mined.state;
        totalMines += count;
      }
    }

    const huntSpend = HUNTS_PER_DAY * HUNT_COST;
    assert.ok(player.stamina >= huntSpend,
      `${scenario.id} 第${day + 1}天体力不足：剩余${player.stamina}，刷本需${huntSpend}`);
    player = { ...player, stamina: player.stamina - huntSpend };

    if (!player.weaponSpirit && (player.materials?.[g.SPIRIT_ORE_ID] ?? 0) > 0) {
      const forged = g.forgeWeaponSpirit(player, weapon.id, 'hero');
      assert.equal(forged.ok, true, '已有留影矿与闲置武器时应能影铸');
      player = forged.state;
      firstSpiritDay = day + 1;
    }

    const dailyTarget = Math.min(scenario.baitsPerDay, HUNTS_PER_DAY);
    for (let use = 0; use < dailyTarget; use++) {
      const brewed = g.brewMirrorBait(player);
      if (!brewed.ok) break;
      player = g.clearMirrorBait(brewed.state);
      totalBaits++;
    }
  }

  const herbs = player.materials?.[g.HERB_ID] ?? 0;
  const ores = player.materials?.[g.SPIRIT_ORE_ID] ?? 0;
  return {
    scenario: scenario.id,
    days,
    harvestedHerbs,
    huntHerbs,
    totalHerbsIn: harvestedHerbs + huntHerbs,
    mirrorBaitsCraftedAndUsed: totalBaits,
    herbsSpentOnMirrorBait: totalBaits * g.MIRROR_BAIT_HERB_COST,
    remainingHerbs: herbs,
    basicPillsStillCraftable: Math.floor(herbs / g.HERBS_PER_PILL),
    extraGearExpectedAtCurrent22Pct: Number((totalBaits * g.MIRROR_BAIT_BONUS_DROP_CHANCE).toFixed(2)),
    minesCompleted: totalMines,
    spiritOreSpentOnFirstForge: player.weaponSpirit ? g.SPIRIT_ORE_COST : 0,
    spiritOreRemaining: ores,
    firstSpiritDay: firstSpiritDay ?? null,
    staminaRequiredPerDay: totalMines / days * g.MINE_STAMINA_COST + HUNTS_PER_DAY * HUNT_COST,
  };
}

export function professionEconomyReport(samples = 200) {
  const report = { assumptions: {
    samples,
    dailyGatherHours: 12,
    dailyOrdinaryHuntWins: HUNTS_PER_DAY,
    ordinaryHuntCostPerRun: HUNT_COST,
    dailyMineCapUsedWhenSelected: 5,
    mineType: 'mine_secret（第四章后解锁）',
    initialRareOre: 0,
    initialSpiritWeapon: '1把模拟闲置武器，仅在实际影铸时使用',
    firstNonIronMineGuarantee: `首次成功采灵矿或秘矿必得1块留影矿，之后每次${g.SPIRIT_ORE_CHANCE * 100}%`,
    checkpointBranch: '各检查点独立采灵矿一次，必要时仅等自然回体。按上阵顺序每人最多炼服升一级，对照预留五份单场镜饵材料。不回写原档。',
    mirrorBaitCost: `${g.MIRROR_BAIT_HERB_COST}株灵草/份`,
    extraEquipmentChance: `${g.MIRROR_BAIT_BONUS_DROP_CHANCE * 100}%/次胜利`,
    exclusions: ['未模拟装备分解、锻造、角色等级上限与玩家是否真的会选择炼丹',
      '未模拟战斗失败、掉落随机品质或实时日期中断'],
  }, results: {} };
  const naturalSnapshots = new Map([10, 30, 100].map(point => [point, []]));
  for (let index = 0; index < samples; index++) {
    const seed = 7 + index * 997;
    journey(seed, 100, undefined, (player, point) => {
      naturalSnapshots.get(point)?.push({
        seed,
        trial: firstForgeTrial(player),
        ores: player.materials?.[g.SPIRIT_ORE_ID] ?? 0,
        herbs: player.materials?.[g.MIRROR_BAIT_HERB_ID] ?? 0,
        weaponSpirit: Boolean(player.weaponSpirit),
        idleWeapons: g.weaponSpiritCandidates(player).length,
        deployed: Object.keys(player.formation).length,
        underLevelCap: Object.keys(player.formation).filter(id =>
          player.roster[id]?.level < g.levelCapForTier(player.roster[id]?.breakthroughTier ?? 0)).length,
      });
    });
  }
  report.results['自然成长参考'] = {
    name: '复用现有100场固定策略成长档，不主动采矿或制作',
    samples,
    roundsPerAccount: 100,
    checkpoints: Object.fromEntries([...naturalSnapshots].map(([point, rows]) => [point, {
      样本数: rows.length,
      留影矿均值: Number((rows.reduce((sum, row) => sum + row.ores, 0) / Math.max(1, rows.length)).toFixed(2)),
      灵草均值: Number((rows.reduce((sum, row) => sum + row.herbs, 0) / Math.max(1, rows.length)).toFixed(2)),
      有至少一块留影矿: rows.filter(row => row.ores > 0).length,
      有闲置武器可影铸: rows.filter(row => row.idleWeapons > 0).length,
      当前已有影铸: rows.filter(row => row.weaponSpirit).length,
      独立首采分支: {
        已开放灵矿: rows.filter(row => row.trial.unlocked).length,
        无需等待即可采矿: rows.filter(row => row.trial.immediate).length,
        含等待后完成影铸: rows.filter(row => row.trial.forged).length,
        含等待后可炼镜饵: rows.filter(row => row.trial.bait).length,
        足够预留五份的档数: rows.filter(row => row.trial.levels != null).length,
        不预留时升级总数: rows.reduce((sum, row) => sum + (row.trial.levels ?? 0), 0),
        预留后升级总数: rows.reduce((sum, row) => sum + (row.trial.reservedLevels ?? 0), 0),
        预留后少升级的档数: rows.filter(row => row.trial.reservedLevels < row.trial.levels).length,
      },
      平均上阵人数: Number((rows.reduce((sum, row) => sum + row.deployed, 0) / Math.max(1, rows.length)).toFixed(2)),
      平均仍未满等级上限人数: Number((rows.reduce((sum, row) => sum + row.underLevelCap, 0) / Math.max(1, rows.length)).toFixed(2)),
      镜饵理论可制作份数按灵草: Number((rows.reduce((sum, row) =>
        sum + Math.floor(row.herbs / g.MIRROR_BAIT_HERB_COST), 0) / Math.max(1, rows.length)).toFixed(2)),
    } ])),
  };

  for (const days of DAYS) {
    report.results[`${days}日`] = {};
    for (const scenario of scenarios) {
      const rows = Array.from({ length: samples }, (_, index) =>
        simulate(73 + index * 997, days, scenario));
      const mean = key => Number((rows.reduce((sum, row) => sum + row[key], 0) / samples).toFixed(2));
      const activated = rows.filter(row => row.firstSpiritDay != null);
      report.results[`${days}日`][scenario.id] = {
        name: scenario.name,
        average: {
          harvestAndHuntHerbs: mean('totalHerbsIn'),
          mirrorBaitsCraftedAndUsed: mean('mirrorBaitsCraftedAndUsed'),
          herbsSpentOnMirrorBait: mean('herbsSpentOnMirrorBait'),
          remainingHerbs: mean('remainingHerbs'),
          basicPillsStillCraftable: mean('basicPillsStillCraftable'),
          expectedExtraEquipment: mean('extraGearExpectedAtCurrent22Pct'),
          minesCompleted: mean('minesCompleted'),
          spiritOreRemaining: mean('spiritOreRemaining'),
        },
        activation: {
          accountsWithWeaponSpirit: activated.length,
          averageFirstSpiritDay: activated.length
            ? Number((activated.reduce((sum, row) => sum + row.firstSpiritDay, 0) / activated.length).toFixed(2))
            : null,
        },
        perAccountRange: {
          mirrorBaitsCraftedAndUsed: [
            Math.min(...rows.map(row => row.mirrorBaitsCraftedAndUsed)),
            Math.max(...rows.map(row => row.mirrorBaitsCraftedAndUsed)),
          ],
          remainingHerbs: [
            Math.min(...rows.map(row => row.remainingHerbs)),
            Math.max(...rows.map(row => row.remainingHerbs)),
          ],
        },
        staminaRequiredPerDay: rows[0]?.staminaRequiredPerDay ?? 0,
      };
    }
  }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const samples = Math.max(1, Math.min(2000, Number(process.argv[2]) || 200));
  const result = professionEconomyReport(samples);
  if (process.argv[3]) {
    await mkdir(dirname(process.argv[3]), { recursive: true });
    await writeFile(process.argv[3], `${JSON.stringify(result, null, 2)}\n`);
  }
  console.log(JSON.stringify(result, null, 2));
}
