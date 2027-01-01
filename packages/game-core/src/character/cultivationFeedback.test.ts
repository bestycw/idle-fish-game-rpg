import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import { getTemplate } from './templates.js';
import {
  autoCultivationNodes, deriveGrowthStats, getProgress, levelUpWithXiuwei, previewXiuweiLevelUp, tryCultivateNode, tryBreakthrough,
  CULTIVATION_NODES_PER_TIER, maxRealmTier,
} from './growth.js';
import { displayStat } from '../shared/statScale.js';
import { getGrowthTrack } from './growthTracks.js';
import { previewCultivationStep } from './cultivationPreview.js';
import { sumEquipmentBonuses } from '../equipment/bonuses.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';

it('unified xiuwei leveling raises level, atk and maxHp on every early step with zero +0 dead levels', () => {
  for (const seed of [7, 1004, 2001, 2998, 3995, 4992, 5989, 6986]) {
    const initial = { ...createInitialPlayer(seed), currencies: { ...createInitialPlayer(seed).currencies, xiuwei: 300 } };
    for (const id of Object.keys(initial.formation)) {
      let state = initial;
      for (let n = 0; n < 4; n++) {
        const prevProg = getProgress(state, id);
        const before = deriveGrowthStats(getTemplate(id)!, prevProg);
        const step = tryCultivateNode(state, id);
        assert.equal(step.ok, true);
        if (step.ok) state = step.state;
        const nextProg = getProgress(state, id);
        const after = deriveGrowthStats(getTemplate(id)!, nextProg);
        assert.equal(nextProg.level, prevProg.level + 1);
        assert.ok(displayStat(after.atk) > displayStat(before.atk), `${id} Lv.${prevProg.level}->${nextProg.level} displayed ATK must rise`);
        assert.ok(displayStat(after.maxHp) > displayStat(before.maxHp), `${id} Lv.${prevProg.level}->${nextProg.level} displayed HP must rise`);
        assert.ok(after.spd >= before.spd);
      }
    }
  }
});

it('cultivation layers strictly bind to real character level (never Lv.4 at 炼气10重) and retain bonus across realms', () => {
  const state = createInitialPlayer(7);
  const tpl = getTemplate('hero')!;
  // 即便旧存档写入异常 { level: 4, cultivationNodes: 10 }，getProgress 与 deriveGrowthStats 也必须严格锁死为 0 重！
  const corrupted = {
    ...state,
    roster: { ...state.roster, hero: { ...state.roster.hero!, level: 4, cultivationNodes: 10, breakthroughTier: 0 } },
  };
  assert.equal(getProgress(corrupted, 'hero').cultivationNodes, 0);
  assert.equal(autoCultivationNodes(4, 0), 0);
  assert.equal(autoCultivationNodes(10, 0), 1);
  assert.equal(autoCultivationNodes(100, 0), CULTIVATION_NODES_PER_TIER);

  // 真实升至 Lv.100 圆满点亮 10/10 重，破入筑基后战力单调跃升且 筑基1重（Lv.110）继续递增
  const lv100 = deriveGrowthStats(tpl, { ...getProgress(state, 'hero'), level: 100, breakthroughTier: 0, cultivationNodes: 10 });
  const zhuji0 = deriveGrowthStats(tpl, { ...getProgress(state, 'hero'), level: 100, breakthroughTier: 1, cultivationNodes: 0 });
  const zhuji1 = deriveGrowthStats(tpl, { ...getProgress(state, 'hero'), level: 110, breakthroughTier: 1, cultivationNodes: 1 });
  assert.ok(zhuji0.atk > lv100.atk && zhuji0.maxHp > lv100.maxHp);
  assert.ok(zhuji1.atk > zhuji0.atk && zhuji1.maxHp > zhuji0.maxHp);

  // 周天吐纳批量升级可准确点亮对应重数
  const rich = { ...state, currencies: { ...state.currencies, xiuwei: 2000 } };
  const up = levelUpWithXiuwei(rich, 9);
  assert.equal(up.ok, true);
  assert.equal(getProgress(up.state, 'hero').level, 10);
  assert.equal(getProgress(up.state, 'hero').cultivationNodes, 1);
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
  const state = { ...initial, currencies: { ...initial.currencies, xiuwei: 10000 },
    roster: { ...initial.roster, hero: { ...initial.roster.hero!, breakthroughTier: maxRealmTier(), cultivationNodes: 0 } } };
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
  assert.equal(preview.ready, true);
  assert.equal(preview.cost, previewXiuweiLevelUp(state, 1).cost);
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
