import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';
import { journey } from './report-m2-journey.mjs';
import { checkBattle } from './lib/five-party.mjs';

export const sources = ['gear_break_wall', 'gear_wall_hard', 'gear_arrow_hard', 'gear_oil_furnace'];
const counters = ['gold', 'ticket', 'stardust', 'xiuwei', 'enhanceStones'];

function rested(player, cost) {
  const missing = Math.max(0, cost - g.getStaminaView(player).current);
  if (!missing) return structuredClone(player);
  const next = g.syncStamina(player, player.staminaUpdatedAt + missing * g.STAMINA_REGEN_MS);
  return { ...next, staminaUpdatedAt: Date.now() };
}

/** 走正式逐场结算，保留升级和掉落。只在批次开始前模拟足够体力自然恢复。 */
export function fiveRuns(player, source, onFinished) {
  const saved = structuredClone(player);
  const cost = g.staminaCostForDungeon(source);
  let p = rested(player, cost * 5);
  const before = structuredClone(p);
  const outcomes = [], earned = [], materialTotals = new Map();
  let spent = 0;
  const actual = Object.fromEntries(counters.map(key => [key, 0]));
  for (let run = 0; run < 5; run++) {
    const index = g.pickUnlockedEncounterIndex(p, source, p.encounterIndex);
    const battle = g.buildBagTrialOpening(g.clearBattleSession(p), source, index);
    assert.ok(battle, `${source} 无法构建第 ${run + 1} 场`);
    assert.ok(g.gearHasEncounter(g.getGearDungeon(source).encounterPool, battle.encounterId));
    const id = `bag-five-${player.seed}-${source}-${run}`;
    const started = g.startBattleSession(p, battle, {
      id, source: 'dungeon', dungeonId: source, returnTo: 'trials', repeatRemaining: 4 - run,
    });
    assert.ok(started.ok, started.message);
    assert.equal(started.state.stamina, p.stamina - cost, '每场只扣本场费用');
    spent += cost;
    const session = started.state.battleSession;
    if (Object.keys(p.formation).length === g.MAX_PARTY_SIZE) checkBattle(p, source, session.battle);
    const end = g.runAutoBattle(session.battle, session.seed);
    const settled = g.settleBattleSession(started.state, end, id);
    assert.ok(settled.applied);
    p = settled.state;
    assert.equal(g.settleBattleSession(p, end, id).applied, false, '重复回调不能再次发奖');
    const receipt = p.battleSession.settlement;
    outcomes.push(g.readBagTrialBattle(end));
    if (end.status === 'won') {
      earned.push(...[receipt.equipment, ...receipt.bonusEquipment].flatMap(item => item ? [item.id] : []));
      for (const key of counters) actual[key] += receipt[key];
      for (const row of receipt.materialDrops) materialTotals.set(row.itemId, (materialTotals.get(row.itemId) ?? 0) + row.amount);
    } else {
      assert.equal(p.battleSession.repeatRemaining, 0, '首败停止');
      assert.equal(p.gold, started.state.gold, '战败不扣除之前已到账金币');
      break;
    }
  }
  const receipt = g.huntReceipt(p);
  const wins = outcomes.filter(row => row.won).length;
  assert.equal(p.wins - before.wins, wins);
  assert.equal(before.stamina - p.stamina, spent);
  assert.equal(p.gold - before.gold, actual.gold);
  if (wins) {
    assert.ok(receipt);
    const ids = [receipt.equipment, ...receipt.bonusEquipment].flatMap(item => item ? [item.id] : []);
    assert.deepEqual(ids, earned, '五连汇总只包含实际胜场掉落');
    for (const key of counters) assert.equal(receipt[key], actual[key], `${key}逐场与小计一致`);
    assert.deepEqual(new Map(receipt.materialDrops.map(row => [row.itemId, row.amount])), materialTotals,
      '草药、碎片等材料逐场与小计一致');
  } else assert.equal(receipt, undefined);
  assert.equal(p.inventory.length - before.inventory.length, earned.length);
  assert.deepEqual(player, saved, '五连诊断分支不能回写自然主档');
  const itemIds = new Set(earned);
  const drops = p.inventory.filter(item => itemIds.has(item.id));
  const exclusive = new Set(g.sourceSignatureDropProfile(source).filter(def => def.hardExclusive).map(def => def.name));
  onFinished?.(structuredClone(g.clearBattleSession(p)));
  return {
    complete: wins === 5, wins, spent, attempts: outcomes.length,
    failedAt: wins === 5 ? null : outcomes.length,
    timeouts: outcomes.filter(row => row.timeout).length,
    turns: outcomes.reduce((n, row) => n + row.turns, 0),
    items: earned.length, herbs: (p.materials?.[g.HERB_ID] ?? 0) - (before.materials?.[g.HERB_ID] ?? 0),
    fragments: (p.equipmentFragments ?? 0) - (before.equipmentFragments ?? 0), ...actual,
    rareItems: drops.filter(item => ['rare', 'epic', 'legendary'].includes(item.rarity)).length,
    exclusiveItems: drops.filter(item => exclusive.has(item.name)).length,
    itemLevels: drops.reduce((n, item) => n + item.itemLevel, 0),
    arrows: outcomes.reduce((n, row) => n + row.arrows, 0),
    flows: outcomes.reduce((n, row) => n + row.flows, 0),
    outcomes,
  };
}

function summary(rows) {
  const sum = key => rows.reduce((n, row) => n + row[key], 0);
  const spent = sum('spent');
  const successes = rows.flatMap(row => row.outcomes.filter(outcome => outcome.won));
  return {
    批次数: rows.length, 五连完走: rows.filter(row => row.complete).length,
    总尝试: sum('attempts'), 胜场: sum('wins'), 实扣体力: spent, 超时: sum('timeouts'),
    首败位置: [1, 2, 3, 4, 5].map(n => rows.filter(row => row.failedAt === n).length),
    实得装备: sum('items'), 实得灵石: sum('gold'), 实得寻访帖: sum('ticket'),
    实得修为: sum('xiuwei'), 实得强化石: sum('enhanceStones'),
    实得灵草: sum('herbs'), 实得装备碎片: sum('fragments'),
    实得稀有以上装备: sum('rareItems'), 实得困难专属: sum('exclusiveItems'),
    平均掉落装等: sum('items') ? +(sum('itemLevels') / sum('items')).toFixed(2) : null,
    每百体力稀有以上装备: spent ? +(sum('rareItems') * 100 / spent).toFixed(2) : null,
    每百体力装备: spent ? +(sum('items') * 100 / spent).toFixed(2) : null,
    每百体力灵石: spent ? +(sum('gold') * 100 / spent).toFixed(2) : null,
    胜局平均回合: successes.length ? +(successes.reduce((n, row) => n + row.turns, 0) / successes.length).toFixed(2) : null,
  };
}

export function bagTrialReport(count = 100, limit = 100, onExample) {
  const buckets = new Map(), examples = [], regressions = [];
  for (let sample = 0; sample < count; sample++) {
    const seed = 7 + sample * 997;
    journey(seed, limit, undefined, (player, checkpoint) => {
      const saved = structuredClone(player);
      for (const source of sources) {
        if (!g.isContentUnlocked(player, 'dungeon', source)) continue;
        const index = g.pickUnlockedEncounterIndex(player, source, player.encounterIndex);
        const result = g.trialBagEquipment(player, source, index);
        assert.ok(result);
        const best = result.rows.find(row => row.verdict.favorable);
        const chosen = best ? g.equipItem(player, best.itemId, best.target) : player;
        const base = fiveRuns(player, source);
        const changed = best ? fiveRuns(chosen, source) : base;
        assert.deepEqual(base.outcomes[0], result.before, '试配原装必须与五连首场一致');
        assert.deepEqual(changed.outcomes[0], best?.after ?? result.before, '试配换装必须与五连首场一致');
        const key = `${checkpoint}:${source}`;
        if (!buckets.has(key)) buckets.set(key, { checkpoint, source, rows: [] });
        const row = {
          seed, best: !!best, lower: !!best && best.powerDelta < 0,
          flip: best?.verdict.kind === 'flip', worse: result.rows.filter(r => r.verdict.kind === 'loss' || r.verdict.kind === 'slower').length,
          evaluated: result.evaluated, eligible: result.eligible, base, changed,
        };
        buckets.get(key).rows.push(row);
        if (best && base.complete && !changed.complete) regressions.push({
          seed, 检查点: checkpoint, 副本: source, 装备: best.itemId, 持有者: best.target,
          单场原装: result.before, 单场试配: best.after, 原装五连: base, 试配五连: changed,
        });
        if (best && examples.filter(example => example.副本 === source).length < 3) {
          examples.push({ seed, 检查点: checkpoint, 副本: source,
            装备: best.itemId, 装备名称: player.inventory.find(item => item.id === best.itemId).name,
            持有者: best.target, 面板变化: best.powerDelta,
            单场原装: result.before, 单场试配: best.after,
            原装五连: base, 试配五连: changed });
          onExample?.(structuredClone(player), source, checkpoint, best);
        }
      }
      assert.deepEqual(player, saved);
    });
    if ((sample + 1) % 10 === 0) console.error(`困难试配及五连 ${sample + 1}/${count} 档`);
  }
  return {
    口径: '新档有限策略10/30/100场快照，只用实际获得装备和伙伴。主动试配最多30种已有应弦搭配，每次只换一件，不换人换位。五连在独立分支开始前模拟体力自然恢复，其后真实扣费、升级、随机掉落，首败停止，无干预自动配装。试配不回写自然主档；当前敌阵收益不等于未来五连胜率或真人留存。副本分母只含自然开放档。',
    汇总: [...buckets.values()].map(({ checkpoint, source, rows }) => ({
      检查点: checkpoint, 副本: source, 自然开放档数: rows.length,
      有可试装备档数: rows.filter(row => row.eligible).length,
      当前敌阵有收益档数: rows.filter(row => row.best).length,
      低面板有收益档数: rows.filter(row => row.lower).length,
      当前敌阵可翻盘档数: rows.filter(row => row.flip).length,
      存在换装变差档数: rows.filter(row => row.worse).length,
      未全覆盖档数: rows.filter(row => row.evaluated < row.eligible).length,
      原装: summary(rows.map(row => row.base)), 确认单场有益方案: summary(rows.map(row => row.changed)),
      五连改善档数: rows.filter(row => !row.base.complete && row.changed.complete).length,
      五连退步档数: rows.filter(row => row.base.complete && !row.changed.complete).length,
    })).sort((a, b) => a.检查点 - b.检查点 || sources.indexOf(a.副本) - sources.indexOf(b.副本)),
    样例: examples, 五连反例: regressions,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let fixture;
  const report = bagTrialReport(Number(process.argv[2] ?? 100), Number(process.argv[3] ?? 100),
    (player, source, checkpoint) => {
      if (!fixture && source !== 'gear_break_wall') fixture = { player, source, checkpoint };
    });
  if (process.argv[4]) {
    const path = process.argv[4];
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(report, null, 2) + '\n');
    if (fixture) await writeFile(`${dirname(path)}/fixture.json`, JSON.stringify(fixture, null, 2) + '\n');
  }
  console.log(JSON.stringify({ 口径: report.口径, 汇总: report.汇总 }, null, 2));
}
