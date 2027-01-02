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
  getDaoSealExchangeOffers,
  grantDaoSeals,
  spendDaoSeals,
} from './resourceSpine.js';
import {
  DOJO_REALM_TIERS,
  IDLE_DOJO_QUICK_LIMIT,
  collectIdleDojo,
  getIdleDojoView,
  quickIdleDojo,
  realmDojoOrder,
} from './idleDojo.js';
import { getCaveMarketStock, buyCaveMarketOffer } from './caveMarket.js';
import { effectivePillExp, levelUpWithExpPills, maxAffordablePillLevels, previewPillLevelUp } from '../reward/expPills.js';
import { channelXiuweiToExp, expToNextLevel, getProgress, grantCurrency, tryBreakthrough, tryCultivateNode } from '../character/growth.js';
import { claimProgressionMilestones, getProgressionMilestoneView } from '../character/milestones.js';
import { grantTowerVictory } from '../dungeon/towerBattle.js';
import { xiuweiForFloor } from '../dungeon/tower.js';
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

    // 3. 悟道印永久宝库兑换（永不溢出，直换寻访帖）
    let p3 = grantDaoSeals(createInitialPlayer(103), 30);
    const ex = exchangeDaoSeals(p3, DAO_SEAL_EXCHANGE_OFFERS[0]!.id);
    assert.equal(ex.ok, true);
    assert.equal(getDaoSealBalance(ex.state), 5);
    assert.equal(getItemCount(ex.state, 'ticket'), 1);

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

    const ticketsBefore = getItemCount(p, 'ticket');
    const res = consolidateLegacyResources(p);
    assert.equal(res.ok, true);
    assert.equal(getItemCount(res.state, 'ticket'), ticketsBefore + 1);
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

  it('V22.1 G1~G5 千级经济闭环仿真：双轨培元丹、修为化气、无尽塔、大境摸鱼倍率、坊市/宝库扩容与百级/首破里程碑', () => {
    // G1: 双轨培元丹在 Lv.1 严守旧保底，在 Lv.1000+ 依旧大丹 1 颗 1 级、特级丹 1 颗 3 级！
    assert.equal(effectivePillExp('exp_pill_1', 1, 0), 25);
    assert.equal(effectivePillExp('exp_pill_4', 1, 0), 600);
    const step1000 = expToNextLevel(1000, 6);
    assert.ok(effectivePillExp('exp_pill_3', 1000, 6) >= step1000, 'Lv.1000 大培元丹必须 1 颗稳升 1 级');
    assert.ok(effectivePillExp('exp_pill_4', 1000, 6) >= step1000 * 3, 'Lv.1000 特级培元丹必须 1 颗连升 3 级');

    let high = createInitialPlayer(9001);
    high = {
      ...high,
      roster: {
        ...high.roster,
        hero: { ...high.roster.hero!, level: 1000, breakthroughTier: 6, cultivationNodes: 10 },
      },
      materials: { exp_pill_4: 5 },
    };
    assert.ok(maxAffordablePillLevels(high, 'hero') >= 15, '5 颗特级丹在 Lv.1000 应可连升 ≥15 级');
    assert.equal(previewPillLevelUp(high, 'hero', 10).ready, true);
    const pillRes = levelUpWithExpPills(high, 'hero', 10);
    assert.equal(pillRes.ok, true);
    if (pillRes.ok) {
      assert.ok(getProgress(pillRes.state, 'hero').level >= 1010);
    }

    // G2: 修为化气在 Lv.220 压境与 Lv.1000 均能切实推动升级（不再 4% 蚊子腿）
    let chP = grantCurrency(
      {
        ...createInitialPlayer(9002),
        roster: {
          ...createInitialPlayer(9002).roster,
          hero: { ...createInitialPlayer(9002).roster.hero!, level: 220, breakthroughTier: 0, cultivationNodes: 10 },
        },
      },
      'xiuwei',
      500,
    );
    const chRes = channelXiuweiToExp(chP, 120);
    assert.equal(chRes.ok, true);
    if (chRes.ok) {
      assert.ok((chRes.levelsGained ?? 0) >= 1, `压境 Lv.220 化气 120 修为应至少升 1 级，实际 +${chRes.levelsGained}`);
    }

    // G3: 无尽天劫塔 35 层修为幂次抬升、单层经验 ≥ 0.7 级，且 5 层守关赠培元丹 ×2
    assert.ok(xiuweiForFloor(40) > 10 + 40 * 3, '30 层之上修为应开启无尽幂次抬升');
    let towerP = {
      ...createInitialPlayer(9003),
      towerFloor: 35,
      roster: {
        ...createInitialPlayer(9003).roster,
        hero: { ...createInitialPlayer(9003).roster.hero!, level: 640, breakthroughTier: 5 },
      },
    };
    const tv = grantTowerVictory(towerP, 35)!;
    assert.ok(tv.perMember >= expToNextLevel(640, 5), '35 层单层经验应稳涨 ≥1 级');
    assert.equal(tv.milestonePill?.count, 2);
    assert.equal(getItemCount(tv.state, tv.milestonePill!.itemId), 2);

    // G4: 摸鱼台大境倍率兜底 + 坊市培元丹匣/修为囊扩容 + 悟道宝库修为扩容
    const qiMaster = {
      ...createInitialPlayer(9004),
      chapterCleared: 0, // 故意不打破劫，检验纯压境不卡 ×1.0！
      roster: {
        ...createInitialPlayer(9004).roster,
        hero: { ...createInitialPlayer(9004).roster.hero!, level: 220, breakthroughTier: 0 },
      },
    };
    assert.equal(realmDojoOrder(qiMaster), 2);
    assert.equal(getIdleDojoView(qiMaster).tier.order, 2);
    assert.ok(getIdleDojoView(qiMaster).effectiveMultiplier >= 1.32);

    const richHigh = transactItems(high, { gain: [{ itemId: 'gold', count: 5000 }] }).state;
    const market = getCaveMarketStock(richHigh, Date.UTC(2026, 6, 20));
    const pillOffer = market.offers.find((o) => o.id === 'offer_exp_pills')!;
    const xiuweiOffer = market.offers.find((o) => o.id === 'offer_xiuwei')!;
    assert.ok(pillOffer && pillOffer.itemId === 'exp_pill_4' && pillOffer.itemCount === 3);
    assert.ok((xiuweiOffer.itemCount ?? 0) >= 350, '化神千级坊市修为囊应大幅扩容');
    const boughtPills = buyCaveMarketOffer(richHigh, 'offer_exp_pills', Date.UTC(2026, 6, 20));
    assert.equal(boughtPills.ok, true);

    const scaledTreasury = getDaoSealExchangeOffers(high).find((o) => o.id === 'dao_ex_xiuwei')!;
    assert.ok((scaledTreasury.gains[0]?.count ?? 0) >= 450, '高境悟道宝库修为应同步扩容');

    // G5: 首破大境 & 整百级里程碑（自动发放 + 老档一键补领 + 严格防重领）
    let msP = grantCurrency(createInitialPlayer(9005), 'xiuwei', 2000);
    msP = {
      ...msP,
      roster: {
        ...msP.roster,
        hero: { ...msP.roster.hero!, level: 99, breakthroughTier: 0, cultivationNodes: 9 },
      },
      materials: { exp_pill_3: 2 },
    };
    const cross100 = levelUpWithExpPills(msP, 'hero', 1);
    assert.equal(cross100.ok, true);
    if (cross100.ok) {
      assert.ok(cross100.state.claimedLevelMilestones?.includes(100));
      assert.ok(getItemCount(cross100.state, 'ticket') >= 1);
      assert.ok(getDaoSealBalance(cross100.state) >= 10);
      const node10 = tryCultivateNode(cross100.state, 'hero');
      assert.equal(node10.ok, true);
      const bt = tryBreakthrough(node10.ok ? node10.state : cross100.state, 'hero');
      assert.equal(bt.ok, true);
      if (bt.ok) {
        assert.ok(bt.state.claimedRealmMilestones?.includes(1));
        assert.ok(
          getItemCount(bt.state, 'ticket') >= 2,
          '百级 +1 帖 + 首破筑基 +1 帖 = ≥2 张整张寻访帖（V25 单通货）',
        );
        // 不可重复领取
        assert.equal(getProgressionMilestoneView(bt.state).pendingCount, 0);
        assert.equal(claimProgressionMilestones(bt.state).ok, false);
      }
    }

    // 老档一键补领历史未领里程碑
    const veteranView = getProgressionMilestoneView(high);
    assert.ok(veteranView.pendingRealmTiers.length === 6 && veteranView.pendingLevels.length === 10);
    const claimed = claimProgressionMilestones(high);
    assert.equal(claimed.ok, true);
    assert.equal(claimed.grantedCount, 16);
    assert.equal(getProgressionMilestoneView(claimed.state).pendingCount, 0);
  });
});
