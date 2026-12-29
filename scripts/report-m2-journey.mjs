import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';
import { opening, readBattle } from './report-m2-integration.mjs';

// 新档固定有限策略。每五场整理一次，只用实际掉落、实际抽卡和可支付培养。
// 每批尝试一次当前地区首领。未解锁副本不参与选择，失败下一批退回盾鸣廊。
export function journey(seed, limit = 100, onSettlement, onCheckpoint) {
  let p = g.skipPrologueToMainline(g.createInitialPlayer(seed));
  let waited = 0, battles = 0, failedBatch = false, lastSource = '', serial = 0;
  const visits = {}, wins = {}, seenRules = new Set(), wornRules = new Set(), checkpoints = [];
  let shots = 0, reverse = 0, deployments = 0, draws = 0, usedRules = 0, shifts = 0;
  function restore(cost) {
    const missing = Math.max(0, cost - g.getStaminaView(p).current);
    if (!missing) return;
    const elapsed = missing * g.STAMINA_REGEN_MS;
    p = g.syncStamina(p, p.staminaUpdatedAt + elapsed);
    p = { ...p, staminaUpdatedAt: Date.now() };
    waited += elapsed;
    assert.ok(g.getStaminaView(p).current >= cost);
  }
  function grow() {
    for (const id of Object.keys(p.formation)) {
      const trained = id !== 'hero' && g.trainRecruit(p, id);
      if (trained?.ok) p = trained.state;
      const pill = g.levelUpWithExpPills(p, id, 1);
      if (pill.ok) p = pill.state;
      const cultivation = g.tryCultivateNode(p, id);
      if (cultivation.ok) p = cultivation.state;
    }
    if (p.currencies.ticket > 0) {
      const pull = g.pullGacha(p, 1);
      if (pull.ok) {
        p = pull.state; draws++;
        const item = pull.items[0];
        if (item.kind === 'new') {
          const old = Object.keys(p.formation).length;
          p = g.autoDeployCompanion(p, item.templateId);
          deployments += Number(Object.keys(p.formation).length > old);
        }
      }
    }
    for (const id of Object.keys(p.formation)) p = g.autoEquipBest(p, id).state;
  }
  function frontier() {
    const boss = g.listRegionChallenges(p, g.worldFrontier(p)).find(row => row.finale);
    const selected = boss && g.selectRegionChallenge(p, boss.id);
    if (!selected) return;
    restore(g.regionChallengeDetails(selected, boss).stamina);
    const choice = g.selectRegionChallenge(p, boss.id);
    const battle = g.buildRegionBattle(choice);
    const started = g.startBattleSession(choice, battle, {
      id: `m2-region-${serial++}`, source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub',
    });
    assert.ok(started.ok, started.message);
    const session = started.state.battleSession;
    const end = g.runAutoBattle(session.battle, session.seed);
    p = g.clearBattleSession(g.settleBattleSession(started.state, end, session.id).state);
  }
  let source;
  for (let run = 1; run <= limit; run++) {
    if ((run - 1) % 5 === 0) {
      const available = ['gear_break_wall', 'gear_oil_well', 'gear_arrow_lane']
        .filter(id => g.isContentUnlocked(p, 'dungeon', id));
      const batch = Math.floor((run - 1) / 5);
      source = failedBatch ? 'gear_break_wall' : available[batch % available.length];
      shifts += Number(Boolean(lastSource) && source !== lastSource);
      lastSource = source;
      failedBatch = false;
    }
    assert.ok(g.isContentUnlocked(p, 'dungeon', source));
    restore(g.staminaCostForDungeon(source));
    const started = opening(p, source);
    const session = started.state.battleSession;
    session.id = `m2-journey-${seed}-${serial++}`;
    const end = g.runAutoBattle(session.battle, session.seed);
    const read = readBattle(end);
    visits[source] = (visits[source] ?? 0) + 1;
    wins[source] = (wins[source] ?? 0) + Number(read.won);
    failedBatch ||= !read.won;
    shots += read.arrows;
    reverse += read.reverse;
    usedRules += Number(read.arrows + read.reverse > 0);
    const done = g.settleBattleSession(started.state, end, session.id);
    assert.ok(done.applied);
    // 观察分支拿副本，试穿结论绝不回写自然成长主档。
    if (onSettlement) onSettlement(structuredClone(done.state), run);
    p = g.clearBattleSession(done.state);
    for (const item of p.inventory.filter(item => item.ruleId)) seenRules.add(item.id);
    battles++;
    if (run % 5 === 0) { grow(); frontier(); }
    for (const member of Object.keys(p.formation)) {
      const slots = p.characterEquip[member] ?? {};
      const item = p.inventory.find(entry => entry.id === slots.weapon);
      if (item?.ruleId) wornRules.add(item.id);
    }
    if ([10, 30, 100].includes(run)) checkpoints.push({
      场次: run, 副本尝试: { ...visits }, 副本胜场: { ...wins }, 地区进度: p.chapterCleared,
      已获规则装备数: seenRules.size, 实际穿戴过规则件数: wornRules.size, 规则实际触发场次: usedRules,
      我方应弦次数: shots, 我方逆流次数: reverse, 寻访次数: draws, 新伙伴上阵次数: deployments,
      当前人数: Object.keys(p.formation).length, 换本次数: shifts,
      模拟恢复分钟: Math.round(waited / 60000),
    });
    if ([10, 30, 100].includes(run) && onCheckpoint) onCheckpoint(structuredClone(p), run);
  }
  return { seed, 已打猎装场数: battles, 检查点: checkpoints };
}

export function journeyReport(count = 100, limit = 100) {
  const rows = Array.from({ length: count }, (_, index) => journey(7 + index * 997, limit));
  const checkpoints = [10, 30, 100].filter(n => n <= limit).map(n => {
    const at = rows.map(row => row.检查点.find(point => point.场次 === n));
    const has = key => at.filter(row => row[key] > 0).length;
    return {
      场次: n, 样本数: count,
      获得规则装备档数: has('已获规则装备数'), 实际穿戴过规则件档数: has('实际穿戴过规则件数'),
      实战触发规则档数: has('规则实际触发场次'), 实战触发逆流档数: has('我方逆流次数'),
      寻访档数: has('寻访次数'), 新伙伴上阵档数: has('新伙伴上阵次数'),
      解锁落鸦档数: at.filter(row => row.地区进度 >= 2).length,
      副本: Object.fromEntries(['gear_break_wall', 'gear_oil_well', 'gear_arrow_lane'].map(id => [id, {
        尝试: at.reduce((n, row) => n + (row.副本尝试[id] ?? 0), 0),
        胜场: at.reduce((n, row) => n + (row.副本胜场[id] ?? 0), 0),
      }])),
    };
  });
  return { 说明: '100场指猎装尝试次数，地区首领另外结算。新档真实开战、扣费、掉落、抽卡和有限培养。只模拟体力自然恢复，等待分钟不是实际游戏时长。固定五场换本，失败下一批回盾鸣廊，不搜索最优站位或试穿，不指定抽卡和掉落。不能代表玩家留存或最优策略。', 汇总: checkpoints, 样本: rows };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = journeyReport(Number(process.argv[2] ?? 100), Number(process.argv[3] ?? 100));
  if (process.argv[4]) await writeFile(process.argv[4], JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ 说明: result.说明, 汇总: result.汇总 }, null, 2));
}
