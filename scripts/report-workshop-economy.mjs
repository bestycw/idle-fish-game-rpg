import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';
import { journey } from './report-m2-journey.mjs';
import { checkSameEncounter } from './lib/five-party.mjs';
import { fiveRuns } from './report-bag-trials.mjs';

export function balances(p) {
  return { 灵草: p.materials?.[g.HERB_ID] ?? 0, 碎片: p.equipmentFragments ?? 0,
    淬灵石: p.enhanceStones ?? 0, 灵石: p.gold, 装备: p.inventory.length,
    低阶丹: p.materials?.[g.BREW_PILL_ID] ?? 0, 高阶丹: p.materials?.[g.ADVANCED_PILL_ID] ?? 0 };
}

/** 独立消费分支。只拆严格劣势散件，最多补一件达到2/4件门槛的装备，炼服另开分支。 */
export function workshopBranch(player) {
  const saved = structuredClone(player);
  const ids = g.cleanupCandidates(player).filter(row => row.redundant && !row.item.scavenged).map(row => row.item.id);
  const quote = g.previewCleanup(player, ids);
  const cleanup = quote ? g.confirmCleanup(player, quote).state : player;
  const source = g.listUnlockedGearDungeons(cleanup).find(row => row.tier === 'normal')?.id;
  let forge, forged = cleanup;
  outer: for (const member of Object.keys(cleanup.formation)) for (const set of g.SET_DEFS) {
    const plan = g.setForgePlan(cleanup, member, set.id);
    if (!plan || ![1, 3].includes(plan.count)) continue;
    // 已有可用部位时应先比较库存，本报告不假定玩家会自动换装。
    const slot = plan.slots.find(row => !row.equipped && !row.availableId);
    if (!slot || !source) continue;
    const result = g.forgeSourceEquipment(cleanup, source, slot.slot, { setId: set.id });
    forge = { member, setId: set.id, slot: slot.slot, ready: result.ok, cost: g.SET_FORGE_COST,
      gained: slot.gainedBonuses, lost: slot.lostBonuses };
    if (result.ok) {
      forged = g.equipItem(result.state, result.item.id, member);
      assert.equal(forged.characterEquip[member][slot.slot], result.item.id);
      assert.equal(g.setForgePlan(forged, member, set.id).count, plan.count + 1);
      assert.equal(cleanup.equipmentFragments - forged.equipmentFragments, g.SET_FORGE_COST);
      assert.equal(forged.inventory.length, cleanup.inventory.length + 1);
    }
    break outer;
  }
  const targets = Object.keys(player.formation).sort((a, b) => player.roster[a].level - player.roster[b].level);
  const target = targets.find(id => g.pillStepPreview(player, id)?.missing === 0);
  const pillPlan = target && g.pillStepPreview(player, target);
  const brewed = target ? g.takePillStep(player, target).state : player;
  if (target) {
    assert.equal(brewed.seed, player.seed);
    assert.equal((player.materials?.[g.HERB_ID] ?? 0) - (brewed.materials?.[g.HERB_ID] ?? 0), pillPlan.cost);
    assert.equal(brewed.roster[target].level, player.roster[target].level + 1);
    assert.equal(brewed.materials?.[g.ADVANCED_PILL_ID], player.materials?.[g.ADVANCED_PILL_ID]);
  }
  assert.deepEqual(player, saved);
  return { cleanup, forged, brewed, cleanupCount: ids.length, quote, forge,
    pill: target ? { member: target, herbs: pillPlan.cost, pills: pillPlan.pills } : undefined };
}

/** 诊断固定同敌阵和战斗随机种子，仅测即时属性/套装收益。加工种子变化不会冒充战力收益。 */
export function compareWorkshop(player, branches, source) {
  const index = g.pickUnlockedEncounterIndex(player, source, player.encounterIndex);
  const baseline = g.buildHuntReplay(player, source, index);
  assert.ok(baseline);
  const result = {};
  for (const [key, candidate] of Object.entries(branches)) {
    const battle = g.buildHuntReplay({ ...candidate, seed: player.seed }, source, index);
    assert.ok(battle);
    checkSameEncounter(baseline, battle);
    const end = g.runAutoBattle(battle, player.seed);
    result[key] = g.readBagTrialBattle(end);
  }
  return result;
}

export function gatherReport() {
  const start = Date.UTC(2026, 11, 20);
  return g.GATHER_ROUTES.map(route => {
    let p = g.chooseGatheringRoute(g.createInitialPlayer(7), route.id, start);
    const checkpoints = [];
    for (let hour = 12; hour <= 48; hour += 12) {
      p = g.collectGathering(p, start + hour * g.GATHER_HOUR);
      if ([12, 24, 48].includes(hour)) checkpoints.push({ 小时: hour, ...balances(p),
        可制基础丹: g.brewPreview(p).count, 可制高阶丹: g.brewPreview(p, g.ADVANCED_PILL_ID).count,
        可锻基础套装件: Math.floor((p.equipmentFragments ?? 0) / g.SET_FORGE_COST) });
    }
    return { 路线: route.name, 检查点: checkpoints };
  });
}

export function economyReport(samples = 100, limit = 100) {
  const buckets = new Map(), examples = [], regressions = [];
  for (let i = 0; i < samples; i++) {
    journey(7 + i * 997, limit, undefined, (player, point) => {
      const saved = structuredClone(player), branch = workshopBranch(player);
      if (!buckets.has(point)) buckets.set(point, []);
      const tests = [], hardDrops = [];
      for (const source of ['gear_wall_hard', 'gear_arrow_hard', 'gear_oil_furnace']) {
        if (!g.isContentUnlocked(player, 'dungeon', source)) continue;
        tests.push({ source, ...compareWorkshop(player, { original: player, cleanup: branch.cleanup,
          forged: branch.forged, brewed: branch.brewed }, source) });
        let afterHard;
        const batch = fiveRuns(player, source, p => { afterHard = p; });
        const sourceItems = afterHard.inventory.filter(item => item.conditions?.length && !item.favorite &&
          !g.artOn(afterHard,item.id));
        hardDrops.push({ source, wins: batch.wins, hasCondition: sourceItems.length > 0,
          affordable: sourceItems.length > 0 && afterHard.gold >= g.SEAL_GOLD_COST && (afterHard.enhanceStones ?? 0) >= g.SEAL_STONE_COST,
          oldAffordable: sourceItems.length > 0 && afterHard.gold >= 2000 && (afterHard.enhanceStones ?? 0) >= g.SEAL_STONE_COST });
      }
      buckets.get(point).push({ 原库存: balances(player), 仅分解: balances(branch.cleanup),
        锻造后: balances(branch.forged), 炼服后: balances(branch.brewed), 分解件数: branch.cleanupCount,
        封存有条件源件: player.inventory.some(item => item.conditions?.length && !item.favorite),
        封存可负担: player.gold >= g.SEAL_GOLD_COST && (player.enhanceStones ?? 0) >= g.SEAL_STONE_COST,
        旧封存可负担: player.gold >= 2000 && (player.enhanceStones ?? 0) >= g.SEAL_STONE_COST,
        锻造: branch.forge, 炼服: branch.pill, tests, hardDrops });
      for (const row of tests) {
        assert.deepEqual(row.original, row.cleanup, '分解严格劣势未穿戴件不改变当前战斗');
        if (examples.length < 12 && (row.original.won !== row.forged.won || row.original.turns !== row.forged.turns))
          examples.push({ seed: player.seed, 检查点: point, 锻造: branch.forge, ...row });
        for (const key of ['forged', 'brewed']) if (row.original.won && !row[key].won)
          regressions.push({ seed: player.seed, 检查点: point, 消费分支: key, 锻造: branch.forge, 炼服: branch.pill, ...row });
      }
      assert.deepEqual(player, saved, '工坊诊断分支不回写自然主档');
    });
    if ((i + 1) % 10 === 0) console.error(`工坊资源与实战 ${i + 1}/${samples}`);
  }
  const compare = (tests, key) => ({ 场次: tests.length, 原装胜场: tests.filter(r => r.original.won).length,
    消费后胜场: tests.filter(r => r[key].won).length,
    翻盘: tests.filter(r => !r.original.won && r[key].won).length,
    退步战败: tests.filter(r => r.original.won && !r[key].won).length,
    同胜更快: tests.filter(r => r.original.won && r[key].won && r[key].turns < r.original.turns).length,
    同胜更慢: tests.filter(r => r.original.won && r[key].won && r[key].turns > r.original.turns).length });
  return { 口径: '复用新档有限策略，不做工坊也能继续的主档独立保留。10/30/100场不是天数。采集48小时单列，不把模拟体力等待换算为离线收入。分解只选未穿戴且属性逐项被覆盖的普通精良散件。锻造至多一件补2/4件门槛，确认后试穿，不搜索最优结果。炼服为从原档另开的分支，优先最低等级上阵者，只付当前可支付的一次。战斗冻结同敌阵与同战斗随机种子测即时效果，未将加工后的掉落种子变化当作战力提升，不代表正式未来连刷、真人留存或长期最优策略。',
    汇总: [...buckets].map(([point, rows]) => {
      const total = (field, key) => rows.reduce((sum, row) => sum + row[field][key], 0);
      const keys = Object.keys(rows[0].原库存);
      const tests = rows.flatMap(row => row.tests);
      return { 检查点: point, 档数: rows.length,
        原库存合计: Object.fromEntries(keys.map(key => [key, total('原库存', key)])),
        分解后合计: Object.fromEntries(keys.map(key => [key, total('仅分解', key)])),
        安全分解件数: rows.reduce((sum, row) => sum + row.分解件数, 0),
        有套装门槛可补档数: rows.filter(row => row.锻造).length,
        实际支付锻造档数: rows.filter(row => row.锻造?.ready).length,
        锻造支出碎片: total('仅分解', '碎片') - total('锻造后', '碎片'),
        实际炼服档数: rows.filter(row => row.炼服).length,
        有条件源件档数: rows.filter(row => row.封存有条件源件).length,
        封存当前可支付档数: rows.filter(row => row.封存有条件源件 && row.封存可负担).length,
        封存旧价可支付档数: rows.filter(row => row.封存有条件源件 && row.旧封存可负担).length,
        困难五连独立分支数: rows.reduce((n, row) => n + row.hardDrops.length, 0),
        困难五连后有条件源件分支数: rows.flatMap(row => row.hardDrops).filter(row => row.hasCondition).length,
        困难五连后封存可支付分支数: rows.flatMap(row => row.hardDrops).filter(row => row.affordable).length,
        困难五连后旧价可支付分支数: rows.flatMap(row => row.hardDrops).filter(row => row.oldAffordable).length,
        炼服支出灵草: total('原库存', '灵草') - total('炼服后', '灵草'),
        锻造实战: compare(rows.filter(row => row.锻造?.ready).flatMap(row => row.tests), 'forged'),
        炼服实战: compare(rows.filter(row => row.炼服).flatMap(row => row.tests), 'brewed'),
        仅分解实战: compare(tests, 'cleanup') };
    }), 离线路线: gatherReport(), 样例: examples, 战败反例: regressions };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = economyReport(Number(process.argv[2] ?? 100), Number(process.argv[3] ?? 100));
  if (process.argv[4]) { await mkdir(dirname(process.argv[4]), { recursive: true }); await writeFile(process.argv[4], JSON.stringify(result, null, 2) + '\n'); }
  console.log(JSON.stringify(result, null, 2));
}
