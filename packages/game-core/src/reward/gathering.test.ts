import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import type { PlayerState } from '../shared/types.js';
import { collectGathering, gatheringView, GATHER_HOUR, HERB_ID, startGathering, chooseGatheringRoute, GATHER_ROUTES } from './gathering.js';
import { ADVANCED_PILL_ID, brewPills, brewPreview, takeAdvancedPill, takePillStep } from './alchemy.js';
import { breakthroughCost, CULTIVATION_NODES_PER_TIER, cultivationNodeCost } from '../character/growth.js';
import { recruitTrainingBatch, trainRecruit } from '../character/recruitTraining.js';

const start = Date.UTC(2026, 11, 15);
const at = (hour: number) => start + hour * GATHER_HOUR;
const fresh = () => createInitialPlayer(37);
function reload(player: PlayerState) {
  let saved: PlayerState | null = null;
  const adapter = {load: () => saved, save(p: PlayerState) { saved = JSON.parse(JSON.stringify(p)); }, clear() {}};
  persistPlayer(adapter, player);
  return loadOrCreatePlayer(adapter);
}

test('旧档与损坏记录不追溯发奖；启动只设置时间边界，不能反复重启', () => {
  const player = reload(fresh());
  for (const gathering of [undefined, {since: -1, hours: 0}, {since: start, hours: -1}, {since: start, hours: 0.1},
    {since: start, hours: Number.MAX_SAFE_INTEGER}, {since: NaN, hours: 0}]) {
    const loaded = reload({...player, gathering});
    assert.equal(loaded.gathering, undefined);
    assert.equal(collectGathering(loaded, at(500)), loaded);
    assert.equal(brewPreview(loaded, ADVANCED_PILL_ID).unlocked, false);
  }
  const active = startGathering(player, start);
  assert.deepEqual(active, {...player, gathering: {since: start, hours: 0}});
  assert.equal(startGathering(active, at(5)), active);
  assert.equal(collectGathering(active, at(1) - 1), active);
});

test('回拨、超长离线、读档、同一时刻再次领取，不损失资产也不多发', () => {
  const active = startGathering(reload(fresh()), start);
  assert.ok(gatheringView(active, at(-5)).blocked);
  assert.equal(collectGathering(active, at(-5)), active);
  const claimed = collectGathering(active, at(500));
  assert.deepEqual(claimed, {...active, gathering: {since: at(500), hours: 12}, materials: {[HERB_ID]: 12},
    enhanceStones: 3, equipmentFragments: 2});
  const loaded = reload(claimed);
  for (const time of [at(500), at(3), at(501) - 1, NaN, Infinity]) assert.equal(collectGathering(loaded, time), loaded);
  assert.equal(gatheringView(loaded, at(501)).herbs, 1);
});

test('未满仓余时、累计矿产和跨熟练度门槛产量不受领取频率影响', () => {
  const player = startGathering(fresh(), start);
  const partial = collectGathering(player, at(3.5));
  assert.equal(gatheringView(partial, at(3.5)).nextMs, GATHER_HOUR / 2);
  assert.equal(gatheringView(partial, at(4)).stones, 1);
  let split = partial, merged = player;
  for (let i = 4; i <= 60; i++) {
    split = collectGathering(split, at(i));
    if (i % 12 === 0) merged = collectGathering(merged, at(i));
  }
  assert.deepEqual(split, merged);
  assert.equal(split.materials?.[HERB_ID], 72);
  assert.equal(split.enhanceStones, 16);
  assert.equal(split.equipmentFragments, 10);
});

test('24 小时解锁历练丹，按方结算，快捷炼服不消耗高阶成药', () => {
  const one = collectGathering(startGathering(fresh(), start), at(12));
  assert.equal(brewPills(one, 1, ADVANCED_PILL_ID).state, one);
  const two = reload(collectGathering(one, at(24)));
  const plan = brewPreview(two, ADVANCED_PILL_ID);
  assert.equal(plan.count, 4);
  assert.equal(brewPills(two, 5, ADVANCED_PILL_ID).state, two);
  const brewed = brewPills(two, 4, ADVANCED_PILL_ID).state;
  assert.deepEqual(brewed.materials, {[HERB_ID]: 3, [ADVANCED_PILL_ID]: 4});
  assert.equal(takePillStep(brewed, 'hero').state, brewed);
  assert.equal(takeAdvancedPill(brewed, 'missing'), brewed);
  const used = takeAdvancedPill(brewed, 'hero');
  assert.equal(used.roster.hero!.level, 2);
  assert.equal(used.roster.hero!.exp, 40);
  assert.equal(used.materials?.[ADVANCED_PILL_ID], 3);
});

test('连训按已有单次大境追赶逐笔计价，预算不足停在可支付步骤，追平主角大境后不额外花修为', () => {
  const player = fresh();
  player.roster.hero = { ...player.roster.hero!, level: 340, breakthroughTier: 3 };
  player.roster.zhangfei = { ...player.roster.zhangfei!, owned: true, level: 340, breakthroughTier: 0 };
  player.currencies.xiuwei = 2000;
  const tierCatchUpCost = (tier: number) => {
    let raw = breakthroughCost(tier);
    for (let n = 0; n < CULTIVATION_NODES_PER_TIER; n += 1) raw += cultivationNodeCost(tier, n);
    return Math.ceil(raw * 0.35);
  };
  const c0 = tierCatchUpCost(0);
  const c1 = tierCatchUpCost(1);
  const c2 = tierCatchUpCost(2);
  const batch = recruitTrainingBatch(player, 'zhangfei')!;
  assert.equal(batch.steps, 3);
  assert.equal(batch.cost, c0 + c1 + c2);
  assert.equal(batch.progress.level, 340);
  assert.equal(batch.progress.breakthroughTier, 3);
  let manual = player;
  for (let i = 0; i < 3; i++) {
    const next = trainRecruit(manual, 'zhangfei');
    assert.ok(next.ok);
    manual = next.state;
  }
  assert.deepEqual(batch.state, manual);
  assert.equal(recruitTrainingBatch(manual, 'zhangfei'), null);
  assert.equal(recruitTrainingBatch(player, 'hero'), null);
  assert.equal(player.currencies.xiuwei, 2000);
  assert.equal(recruitTrainingBatch({ ...player, currencies: { ...player.currencies, xiuwei: c0 + c1 + c2 - 1 } }, 'zhangfei')?.steps, 2);
});

test('各采集路线分次领取与合并领取相同，有资源取舍且旧档保持巡采', () => {
  for (const route of GATHER_ROUTES) {
    let split = chooseGatheringRoute(fresh(), route.id, start), merged = split;
    for (let hour = 1; hour <= 60; hour++) {
      split = collectGathering(split, at(hour));
      if (hour % 12 === 0) merged = collectGathering(merged, at(hour));
    }
    assert.deepEqual(split, merged, route.id);
    assert.deepEqual(reload(split).gathering, split.gathering);
  }
  const initial = fresh(), balances = Object.fromEntries(GATHER_ROUTES.map(route => {
    const p = collectGathering(chooseGatheringRoute(initial, route.id, start), at(12));
    return [route.id, [p.materials?.[HERB_ID] ?? 0, p.enhanceStones ?? 0, p.equipmentFragments ?? 0]];
  }));
  assert.deepEqual(balances, { balanced: [12, 3, 2], herbs: [24, 1, 0], ore: [4, 6, 0], salvage: [3, 1, 6] });
});

test('预约采集切换保留旧产出，读档后按旧路线结算再切换，不回溯、不重复领取', () => {
  const active = startGathering(fresh(), start);
  const queued = chooseGatheringRoute(active, 'salvage', at(5.5));
  assert.equal(queued.gathering!.since, start);
  assert.equal(queued.gathering!.pendingRoute, 'salvage');
  assert.equal(gatheringView(queued, at(5.5)).fragments, 0, '已经累计的巡采收益不能改成拾荒');
  const claimed = collectGathering(reload(queued), at(6.5));
  assert.equal(claimed.equipmentFragments, 1);
  assert.equal(claimed.materials?.[HERB_ID], 6);
  assert.equal(claimed.gathering!.route, 'salvage');
  assert.equal(claimed.gathering!.pendingRoute, undefined);
  assert.equal(gatheringView(claimed, at(6.5)).nextMs, GATHER_HOUR / 2);
  assert.equal(collectGathering(claimed, at(6.5)), claimed);
  const back = chooseGatheringRoute(chooseGatheringRoute(active, 'ore', at(5)), 'balanced', at(5));
  assert.deepEqual(back, active, '可取消预约');
  assert.equal(chooseGatheringRoute(active, 'invalid' as never, at(5)), active);
  assert.equal(chooseGatheringRoute(active, 'ore', at(-1)), active);
});
