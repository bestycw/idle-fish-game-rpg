import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import { getTemplate } from './templates.js';
import {
  deriveGrowthStats, getProgress, tryCultivateNode, tryBreakthrough,
  CULTIVATION_NODES_PER_TIER, maxRealmTier,
} from './growth.js';
import { getGrowthTrack } from './growthTracks.js';
import { previewCultivationStep } from './cultivationPreview.js';
import { sumEquipmentBonuses } from '../equipment/bonuses.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';

it('two affordable early cultivation nodes increase attack for every starter', () => {
  for (const seed of [7, 1004, 2001, 2998, 3995, 4992, 5989, 6986]) {
    const initial = createInitialPlayer(seed);
    for (const id of Object.keys(initial.formation)) for (const level of [1, 2]) {
      initial.roster[id] = { ...initial.roster[id]!, level };
      const before = deriveGrowthStats(getTemplate(id)!, getProgress(initial, id));
      let state = initial;
      for (let n = 0; n < 2; n++) {
        const step = tryCultivateNode(state, id);
        assert.equal(step.ok, true);
        if (step.ok) state = step.state;
      }
      const after = deriveGrowthStats(getTemplate(id)!, getProgress(state, id));
      assert.ok(after.atk > before.atk, `${id} spending 29 cultivation should increase attack`);
      assert.ok(after.maxHp > before.maxHp);
      assert.equal(after.spd, before.spd);
      assert.equal(state.currencies.xiuwei, initial.currencies.xiuwei - 29);
    }
  }
});

it('early bonus is retained across realms, later layers keep original 1.2 percent', () => {
  const state = createInitialPlayer(7);
  const tpl = getTemplate('hero')!;
  const p = getProgress(state, 'hero');
  const full = deriveGrowthStats(tpl, { ...p, cultivationNodes: CULTIVATION_NODES_PER_TIER });
  assert.equal(full.atk, Math.round(tpl.baseAtk * 1.4));
  const tier1 = deriveGrowthStats(tpl, { ...p, breakthroughTier: 1, cultivationNodes: 0 });
  const layer1 = deriveGrowthStats(tpl, { ...p, breakthroughTier: 1, cultivationNodes: 1 });
  assert.equal(tier1.maxHp, Math.round(tpl.baseMaxHp * 1.04 * 1.4));
  assert.equal(layer1.maxHp, Math.round(tpl.baseMaxHp * 1.04 * 1.412));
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
  assert.equal(preview.cost, 12);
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
