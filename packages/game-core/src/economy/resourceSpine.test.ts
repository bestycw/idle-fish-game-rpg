import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { transactItems, getItemCount } from '../items/ledger.js';
import { revealDaoClue } from '../traits/enlightenment.js';
import { upgradeExpeditionTalent, ascensionLootMultiplier } from '../expedition/realms.js';
import { cancelUntouchedExpedition, startExpedition } from '../expedition/expedition.js';
import {
  CORE_RESOURCE_PILLARS,
  DAO_SEAL_EXCHANGE_OFFERS,
  EXPEDITION_PRAYER_COST,
  consolidateLegacyResources,
  exchangeDaoSeals,
  getCoreResourceSnapshot,
  getDaoSealBalance,
  grantDaoSeals,
  spendDaoSeals,
} from './resourceSpine.js';
import {
  DOJO_REALM_TIERS,
  IDLE_DOJO_QUICK_LIMIT,
  collectIdleDojo,
  getIdleDojoView,
  quickIdleDojo,
} from './idleDojo.js';
import { GATHER_HOUR } from '../reward/gathering.js';

describe('Unified Resource Spine & Idle Dojo Foundation', () => {
  it('defines 5 canonical resource pillars and unifies seals + mindset into 悟道印 seamlessly', () => {
    assert.equal(CORE_RESOURCE_PILLARS.length, 5);
    let p = createInitialPlayer(101);
    p = {
      ...p,
      expeditionMeta: { seals: 10, highestClearedTierByRealm: {}, talents: {} },
      daoCodex: { discoveredResonances: [], revealedClues: [], mindset: 5 },
    };
    assert.equal(getDaoSealBalance(p), 15);

    // 1. 秘境灵枢天赋可跨池消耗道藏心境（总计 15 >= 12）
    const up = upgradeExpeditionTalent(p, 'talent_luck');
    assert.equal(up.ok, true);
    assert.equal(getDaoSealBalance(up.state), 3);
    assert.equal(up.state.expeditionMeta?.seals, 0);
    assert.equal(up.state.daoCodex?.mindset, 3);

    // 2. 道藏揭秘线索可跨池消耗秘境灵印
    let p2 = createInitialPlayer(102);
    p2 = grantDaoSeals(p2, 4);
    const rev = revealDaoClue(p2, 'enlighten_twin');
    assert.equal(rev.ok, true);
    assert.equal(getDaoSealBalance(rev.state), 2);
    assert.ok(rev.state.daoCodex?.revealedClues.includes('enlighten_twin'));

    // 3. 悟道印永久宝库兑换（永不溢出）
    let p3 = grantDaoSeals(createInitialPlayer(103), 30);
    const ex = exchangeDaoSeals(p3, DAO_SEAL_EXCHANGE_OFFERS[0]!.id);
    assert.equal(ex.ok, true);
    assert.equal(getDaoSealBalance(ex.state), 10);
    assert.equal(getItemCount(ex.state, 'fate_token'), 60);

    // 4. spendDaoSeals 原子校验
    const failSpend = spendDaoSeals(ex.state, 99);
    assert.equal(failSpend.ok, false);
    assert.equal(failSpend.state, ex.state);
  });

  it('losslessly consolidates legacy clutter (stardust, rerollDust, gems) while preserving exp pills', () => {
    let p = createInitialPlayer(202);
    p = {
      ...p,
      currencies: { ...p.currencies, stardust: 40, xiuwei: 10 },
      rerollDust: 7,
      gems: [{ gemId: 'gem_atk', count: 3 }],
      materials: { exp_pill_1: 2, exp_pill_2: 1 },
    };
    const before = getCoreResourceSnapshot(p);
    assert.ok(before.legacyClutterCount > 0);

    const res = consolidateLegacyResources(p);
    assert.equal(res.ok, true);
    assert.equal(getItemCount(res.state, 'fate_token'), 40);
    assert.equal(res.state.enhanceStones, 7 + 3 * 2);
    assert.equal(res.state.currencies.xiuwei, 10);
    // 经验丹作为合法养人资产被完整保留，不再被一键归并销毁！
    assert.equal(getItemCount(res.state, 'exp_pill_1'), 2);
    assert.equal(getItemCount(res.state, 'exp_pill_2'), 1);
    assert.equal(getCoreResourceSnapshot(res.state).legacyClutterCount, 0);
  });

  it('supports Expedition 流派祈愿 (6 悟道印) with full refund on cancel', () => {
    let p = grantDaoSeals(createInitialPlayer(303), 10);
    p = transactItems(p, { gain: [{ itemId: 'gold', count: 100 }] }).state;
    const started = startExpedition(p, 'realm_shield_corridor', {
      mode: 'free_explore',
      focusTag: '破盾',
      seed: 99,
    });
    assert.equal(started.ok, true);
    assert.equal(started.state.expeditionRun?.focusTag, '破盾');
    assert.equal(getDaoSealBalance(started.state), 10 - EXPEDITION_PRAYER_COST);

    const cancelled = cancelUntouchedExpedition(started.state);
    assert.equal(cancelled.ok, true);
    assert.equal(getDaoSealBalance(cancelled.state), 10);
  });

  it('scales 双界摸鱼台 & 秘境倍率 directly with 破劫飞升 tiers and enforces 3/day quick rest', () => {
    assert.equal(DOJO_REALM_TIERS.length, 11);
    const now = 1_750_000_000_000;
    let p0 = createInitialPlayer(404);
    let p5 = { ...createInitialPlayer(405), chapterCleared: 5 };
    assert.equal(ascensionLootMultiplier(p0), 1);
    assert.equal(ascensionLootMultiplier(p5), 1.5);

    const v0 = getIdleDojoView(p0, now);
    const v5 = getIdleDojoView(p5, now);
    assert.equal(v0.tier.order, 0);
    assert.equal(v5.tier.order, 5);
    assert.ok(v5.hourlyYield.xiuwei > v0.hourlyYield.xiuwei * 1.8);
    assert.ok(v5.hourlyYield.gold > v0.hourlyYield.gold * 1.8);

    // 每日 3 次 0 体力「带薪小憩」+ 摸鱼奇闻 + 悟道印产出
    let cur = p5;
    for (let i = 0; i < IDLE_DOJO_QUICK_LIMIT; i += 1) {
      const q = quickIdleDojo(cur, now);
      assert.equal(q.ok, true);
      cur = q.state;
    }
    assert.equal(quickIdleDojo(cur, now).ok, false);
    assert.ok((cur.idleDojo?.recentAnecdotes?.length ?? 0) >= 3);
    assert.ok(getDaoSealBalance(cur) >= 3);

    // 离线 4 小时一键收取
    const later = now + 4 * GATHER_HOUR;
    const beforeGold = cur.gold;
    const collected = collectIdleDojo(cur, later);
    assert.equal(collected.ok, true);
    assert.ok(collected.state.gold > beforeGold);
  });
});
