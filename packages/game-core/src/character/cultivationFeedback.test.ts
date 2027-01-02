import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import type { PlayerState } from '../shared/types.js';
import { getTemplate } from './templates.js';
import {
  cultivationNodeCost,
  cultivationNodeMinLevel,
  deriveGrowthStats,
  getProgress,
  maxUnlockedCultivationNodes,
  tryCultivateNode,
  tryBreakthrough,
  CULTIVATION_NODES_PER_TIER,
  maxRealmTier,
  realmStartLevel,
} from './growth.js';
import { levelUpWithExpPills } from '../reward/expPills.js';
import { displayStat } from '../shared/statScale.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { getGrowthTrack } from './growthTracks.js';
import { previewCultivationStep } from './cultivationPreview.js';
import { sumEquipmentBonuses } from '../equipment/bonuses.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';

it('流派 1 双节拍互锁：周天吐纳当场点亮经脉并立爆主属性，严格受前密后疏等级阶梯约束（杜绝 Lv.4 炼气 10 重）', () => {
  // 炼气十重前密后疏启脉线（锚定 Lv.40 筑基）：1 / 3 / 6 / 10 / 14 / 19 / 24 / 29 / 34 / 38
  assert.deepEqual(
    Array.from({ length: CULTIVATION_NODES_PER_TIER }, (_, i) => cultivationNodeMinLevel(0, i)),
    [1, 3, 6, 10, 14, 19, 24, 29, 34, 38],
  );
  assert.equal(maxUnlockedCultivationNodes(1, 0), 1);
  assert.equal(maxUnlockedCultivationNodes(2, 0), 1);
  assert.equal(maxUnlockedCultivationNodes(3, 0), 2);
  assert.equal(maxUnlockedCultivationNodes(6, 0), 3);
  assert.equal(maxUnlockedCultivationNodes(10, 0), 4);
  assert.equal(maxUnlockedCultivationNodes(38, 0), 10);

  for (const seed of [7, 1004, 2001]) {
    let state: PlayerState = {
      ...createInitialPlayer(seed),
      currencies: { ...createInitialPlayer(seed).currencies, xiuwei: 300 },
      materials: { ...(createInitialPlayer(seed).materials ?? {}), exp_pill_2: 40 },
    };
    // Lv.1：可立刻点亮炼气一重，ATK/HP 当场暴涨 +5%，消耗 12 修为
    const before1 = deriveGrowthStats(getTemplate('hero')!, getProgress(state, 'hero'));
    const c1 = tryCultivateNode(state, 'hero');
    assert.equal(c1.ok, true);
    state = c1.state;
    assert.equal(getProgress(state, 'hero').cultivationNodes, 1);
    assert.equal(getProgress(state, 'hero').level, 1, '吐纳只冲经脉重数，不抢培元丹升级职责');
    assert.equal(state.currencies.xiuwei, 300 - cultivationNodeCost(0, 0));
    const after1 = deriveGrowthStats(getTemplate('hero')!, getProgress(state, 'hero'));
    assert.ok(displayStat(after1.atk) > displayStat(before1.atk));
    assert.ok(displayStat(after1.maxHp) > displayStat(before1.maxHp));

    // Lv.1~2 尝试冲破炼气二重：必被阶梯等级锁拦截（需 Lv.3）！
    const blockedAt1 = tryCultivateNode(state, 'hero');
    assert.equal(blockedAt1.ok, false);
    assert.match(blockedAt1.message, /Lv\.3/);

    // 吃培元丹升至 Lv.2 仍不能冲二重；升至 Lv.3 立刻启脉可冲二重！
    const toLv2 = levelUpWithExpPills(state, 'hero', 1);
    assert.equal(toLv2.ok, true);
    state = toLv2.state;
    assert.equal(getProgress(state, 'hero').level, 2);
    assert.equal(getProgress(state, 'hero').cultivationNodes, 1, '服丹升等级不白送经脉重数');
    assert.equal(tryCultivateNode(state, 'hero').ok, false);

    const toLv3 = levelUpWithExpPills(state, 'hero', 1);
    assert.equal(toLv3.ok, true);
    assert.match(toLv3.message, /炼气2重启脉|启炼气2重脉门/);
    state = toLv3.state;
    const c2 = tryCultivateNode(state, 'hero');
    assert.equal(c2.ok, true);
    assert.equal(getProgress(c2.state, 'hero').cultivationNodes, 2);
  }
});

it('Lv.1..20 每级升级无 +0 死水，且突破筑基后战力单调跃升并解锁新境十脉', () => {
  const base = createInitialPlayer(7);
  const tpl = getTemplate('hero')!;
  for (let lv = 1; lv < 20; lv++) {
    const a = deriveGrowthStats(tpl, { ...getProgress(base, 'hero'), level: lv });
    const b = deriveGrowthStats(tpl, { ...getProgress(base, 'hero'), level: lv + 1 });
    assert.ok(displayStat(b.maxHp) - displayStat(a.maxHp) >= 5, `Lv.${lv}->${lv + 1} 生命应稳定增长`);
    assert.ok(displayStat(b.atk) > displayStat(a.atk), `Lv.${lv}->${lv + 1} 攻击应有感增长`);
  }

  // 炼气 Lv.100 十脉圆满 → 破入筑基（0 重）→ 点亮筑基 1 重：全程严格单调递增
  const lv100 = deriveGrowthStats(tpl, { ...getProgress(base, 'hero'), level: 100, breakthroughTier: 0, cultivationNodes: 10 });
  const zhuji0 = deriveGrowthStats(tpl, { ...getProgress(base, 'hero'), level: 100, breakthroughTier: 1, cultivationNodes: 0 });
  const zhuji1 = deriveGrowthStats(tpl, { ...getProgress(base, 'hero'), level: 100, breakthroughTier: 1, cultivationNodes: 1 });
  assert.ok(zhuji0.atk > lv100.atk && zhuji0.maxHp > lv100.maxHp);
  assert.ok(zhuji1.atk > zhuji0.atk && zhuji1.maxHp > zhuji0.maxHp);
});

it('combat logs and heal reports emit zero IEEE-754 float artifacts under tenth-precision stats', () => {
  const base = createInitialPlayer(77);
  const p = {
    ...base,
    roster: {
      ...base.roster,
      hero: { ...base.roster.hero!, level: 2 },
      huangzhong: { ...getProgress(base, 'huangzhong'), owned: true, level: 2 },
      huatuo: { ...getProgress(base, 'huatuo'), owned: true, level: 2 },
    },
    formation: { hero: 2 as const, huangzhong: 7 as const, huatuo: 8 as const },
  };
  const battle = runAutoBattle(createBattle(buildPlayerParty(p), 77, 1), 77);
  for (const line of battle.log) {
    assert.ok(!/\d+\.\d{4,}/.test(line), `战报出现浮点尾巴：${line}`);
  }
  for (const ev of battle.events) {
    for (const key of ['report', 'artReport', 'text'] as const) {
      const str = ev.payload[key];
      if (typeof str === 'string') {
        assert.ok(!/\d+\.\d{4,}/.test(str), `事件 ${ev.code}.${key} 出现浮点尾巴：${str}`);
      }
    }
  }
});

it('cultivation-derived stats survive repeated persistence without changing equipment', () => {
  let state = skipPrologueToMainline(createInitialPlayer(2001));
  const step = tryCultivateNode(state, 'hero');
  assert.ok(step.ok);
  state = step.state;
  const before = deriveGrowthStats(getTemplate('hero')!, getProgress(state, 'hero'));
  const inventory = structuredClone(state.inventory);
  let stored = state;
  const adapter = { load: () => stored, save: (s: typeof state) => { stored = structuredClone(s); }, clear: () => {} };
  for (let n = 0; n < 3; n++) {
    persistPlayer(adapter, state);
    state = loadOrCreatePlayer(adapter);
  }
  assert.deepEqual(deriveGrowthStats(getTemplate('hero')!, getProgress(state, 'hero')), before);
  assert.equal(JSON.stringify(state.inventory), JSON.stringify(inventory));
});

it('panel preview explicitly excludes reinforcement chain scaling', () => {
  const state = skipPrologueToMainline(createInitialPlayer(7));
  const enhanced = { ...state, inventory: state.inventory.map(item => ({ ...item, enhanceLevel: 15 })) };
  const preview = previewCultivationStep(enhanced, 'hero');
  const derived = deriveGrowthStats(getTemplate('hero')!, getProgress(enhanced, 'hero'));
  const bonus = sumEquipmentBonuses(enhanced, 'hero');
  assert.equal(preview.stats.find(row => row.key === 'maxHp')!.before, derived.maxHp + bonus.maxHp);
});

it('unowned character cannot spend cultivation on breakthrough', () => {
  const state = createInitialPlayer(7);
  const unowned = { ...state, currencies: { ...state.currencies, xiuwei: 2000 },
    roster: { ...state.roster, zhaoyun: { ...state.roster.zhaoyun!, owned: false, cultivationNodes: 10 } } };
  assert.equal(tryBreakthrough(unowned, 'zhaoyun').ok, false);
  assert.equal(getGrowthTrack('breakthrough')!.preview(unowned, 'zhaoyun').ready, false);
  assert.equal(getGrowthTrack('cultivate')!.preview(unowned, 'zhaoyun').ready, false);
});

it('highest realm unfinished cultivation has consistent preview and action', () => {
  const initial = createInitialPlayer(7);
  const daloStart = realmStartLevel(maxRealmTier());
  const state = {
    ...initial,
    currencies: { ...initial.currencies, xiuwei: 10000 },
    roster: {
      ...initial.roster,
      hero: { ...initial.roster.hero!, level: daloStart, breakthroughTier: maxRealmTier(), cultivationNodes: 0 },
    },
  };
  assert.equal(tryCultivateNode(state, 'hero').ok, true);
  assert.equal(getGrowthTrack('cultivate')!.preview(state, 'hero').ready, true);
});

it('read-only cultivation preview agrees with actual equipped stats and currency', () => {
  const state = createInitialPlayer(7);
  const copy = structuredClone(state);
  const preview = previewCultivationStep(state, 'hero');
  const step = tryCultivateNode(state, 'hero');
  assert.ok(step.ok);
  const after = deriveGrowthStats(getTemplate('hero')!, getProgress(step.state, 'hero'));
  const bonus = sumEquipmentBonuses(step.state, 'hero');
  assert.equal(preview.action, 'cultivate');
  assert.equal(preview.ready, true);
  assert.equal(preview.levelMet, true);
  assert.equal(preview.cost, cultivationNodeCost(0, 0));
  assert.equal(preview.resourceAfter, step.state.currencies.xiuwei);
  for (const row of preview.stats) assert.equal(row.after, after[row.key] + bonus[row.key]);
  assert.deepEqual(state, copy);
  const poor = previewCultivationStep({ ...state, currencies: { ...state.currencies, xiuwei: 0 } }, 'hero');
  assert.equal(poor.ready, false);
  assert.match(poor.reason, /修为不足/);
  assert.deepEqual(poor.stats, preview.stats);
});

it('breakthrough preview retains cultivation and includes actual perk attributes', () => {
  const initial = createInitialPlayer(7);
  const state = { ...initial, currencies: { ...initial.currencies, xiuwei: 2000 },
    roster: { ...initial.roster, hero: { ...initial.roster.hero!, level: 100, cultivationNodes: 10 } } };
  const preview = previewCultivationStep(state, 'hero');
  const result = tryBreakthrough(state, 'hero');
  assert.ok(result.ok);
  const stats = deriveGrowthStats(getTemplate('hero')!, getProgress(result.state, 'hero'));
  const bonus = sumEquipmentBonuses(result.state, 'hero');
  assert.equal(preview.action, 'breakthrough');
  assert.equal(preview.resourceAfter, result.state.currencies.xiuwei);
  for (const row of preview.stats) assert.equal(row.after, stats[row.key] + bonus[row.key]);
});
