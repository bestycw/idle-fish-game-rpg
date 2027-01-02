import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialPlayer,
  createRng,
  getProgressionBand,
  getGameProgression,
  resolveExpeditionGearLootSpec,
  resolveMaxBlessingTier,
  resolveCaveMarketShelfSpec,
  resolveNatalArtifactStage,
  getCaveMarketStock,
  computeBlessingPoolOdds,
  awakenNatalArtifact,
  switchArtifactForm,
  CAUSAL_CAUSES,
  CAUSAL_EFFECTS,
  CAUSAL_MODIFIERS,
  unlockedLawSlotCount,
  getTreasureProgressionStage,
  resolveExpeditionTreasureDropSpec,
  rollHeavenlyTreasure,
} from '../index.js';

describe('全游统一 6-Band 渐进梯度规范验证（progressionLadder）', () => {
  it('Band 0→5 单调拆拍：彻底杜绝前期同一秒连开本命/坊市/破劫/灵枢', () => {
    // Band 0: 刚开局首探前
    const b0 = createInitialPlayer(7001);
    assert.equal(getProgressionBand(b0), 0);
    const p0 = getGameProgression(b0);
    assert.equal(p0.tabs.workshop, false);
    assert.equal(p0.features.gacha, false);
    assert.equal(p0.features.caveMarket, false);
    assert.equal(p0.features.natalArtifact, false);

    // Band 1: 首探完成（核心三板斧：摸鱼道场 + 装备强化 + 道友寻访，暂不开坊市/本命/破劫）
    const b1 = { ...b0, wins: 1 };
    assert.equal(getProgressionBand(b1), 1);
    const p1 = getGameProgression(b1);
    assert.equal(p1.features.idleDojo, true);
    assert.equal(p1.features.gearEnhance, true);
    assert.equal(p1.features.gacha, true);
    assert.equal(p1.features.caveMarket, false, 'Band 1 暂不开坊市');
    assert.equal(p1.features.ascension, false, 'Band 1 暂不开破劫');
    assert.equal(p1.features.natalArtifact, false, 'Band 1 暂不开本命法宝');

    // Band 2: 炼气 4 重 / 3 胜（开初阶坊市 5 样 + 破劫飞升，本命/灵枢仍留给渡第一劫后）
    const b2 = { ...b0, wins: 3 };
    assert.equal(getProgressionBand(b2), 2);
    const p2 = getGameProgression(b2);
    assert.equal(p2.features.caveMarket, true);
    assert.equal(p2.features.ascension, true);
    assert.equal(p2.features.natalArtifact, false, 'Band 2 暂不开本命法宝，留给渡第一劫');
    assert.equal(p2.features.expeditionTalents, false, 'Band 2 暂不开秘境灵枢');

    // 炼气期仅渡第一劫（Lv.13）严守 Band 2：启封卷二油火丹窟，但本命法宝/灵枢/锻造/修炼塔留待 Lv.40 筑基！
    const b2Order1 = { ...b2, chapterCleared: 1 };
    assert.equal(getProgressionBand(b2Order1), 2);
    const p2o1 = getGameProgression(b2Order1);
    assert.equal(p2o1.features.natalArtifact, false);
    assert.equal(p2o1.features.expeditionTalents, false);
    assert.equal(p2o1.features.gearForge, false);
    assert.equal(p2o1.features.tower, false);
    assert.deepEqual(p2o1.unlockedRealmIds, ['realm_shield_corridor', 'realm_oil_cavern']);

    // Band 3: 破入筑基境（Lv.40 · breakthroughTier=1）（铸本命凡器 + 秘境灵枢 + 定向锻造 + 修炼塔 + 卷二油火丹窟）
    const b3 = {
      ...b2Order1,
      roster: { ...b2Order1.roster, hero: { ...b2Order1.roster.hero!, level: 40, breakthroughTier: 1 } },
    };
    assert.equal(getProgressionBand(b3), 3);
    const p3 = getGameProgression(b3);
    assert.equal(p3.features.natalArtifact, true);
    assert.equal(p3.features.expeditionTalents, true);
    assert.equal(p3.features.gearForge, true);
    assert.equal(p3.features.tower, true);
    assert.deepEqual(p3.unlockedRealmIds, ['realm_shield_corridor', 'realm_oil_cavern']);

    // Band 4: 破入开光境（Lv.120 · breakthroughTier=2）（中段三卷 + 洗炼/祈愿/雷纹）
    const b4 = {
      ...b3,
      chapterCleared: 4,
      roster: { ...b3.roster, hero: { ...b3.roster.hero!, level: 120, breakthroughTier: 2 } },
    };
    assert.equal(getProgressionBand(b4), 4);
    const p4 = getGameProgression(b4);
    assert.equal(p4.features.gearWash, true);
    assert.equal(p4.features.expeditionPrayer, true);
    assert.equal(p4.features.ascensionThunderMarks, true);
    assert.deepEqual(p4.unlockedRealmIds, [
      'realm_shield_corridor',
      'realm_oil_cavern',
      'realm_raven_cliff',
      'realm_blood_tomb',
      'realm_mirror_realm',
    ]);

    // Band 5: 破入金丹境（Lv.400 · breakthroughTier=4）（双珍坊市 + 传说天宝）
    const b5 = {
      ...b4,
      chapterCleared: 6,
      roster: { ...b4.roster, hero: { ...b4.roster.hero!, level: 400, breakthroughTier: 4 } },
    };
    assert.equal(getProgressionBand(b5), 5);
    assert.equal(getGameProgression(b5).features.marketDoubleTreasure, true);
  });

  it('坊市货架梯度：初开仅日常核心 6 样（5 样基座 + 每日特惠丹匣），绝不提前售卖未解锁法相残魂或天材地宝', () => {
    const b2 = { ...createInitialPlayer(7002), wins: 3 };
    const shelf2 = resolveCaveMarketShelfSpec(b2);
    assert.equal(shelf2.band, 2);
    assert.equal(shelf2.showExpeditionSupplies, false);
    assert.equal(shelf2.showCharm, false);
    assert.equal(shelf2.treasureMaxTier, 0);

    const offers2 = getCaveMarketStock(b2, Date.UTC(2026, 5, 1)).offers;
    const baseOffers2 = offers2.filter((o) => !o.id.startsWith('offer_plugin_'));
    assert.equal(baseOffers2.length, 5, `Band 2 坊市基座应仅售核心 5 样，实际 ${baseOffers2.map((o) => o.id).join(', ')}`);
    assert.equal(offers2.length, 6, `Band 2 含每日特惠培元丹匣共 6 样，实际 ${offers2.map((o) => o.id).join(', ')}`);
    assert.equal(offers2.some((o) => o.kind === 'treasure'), false, 'Band 2 不得上架奇珍');
    assert.equal(offers2.some((o) => o.kind === 'aspect_shard'), false, '未解锁法相不得上架名宿残魂');
    assert.equal(offers2.some((o) => o.id === 'offer_charm'), false, 'Band 2 不得上架引魔香');
    assert.equal(offers2.some((o) => o.id === 'offer_rations' || o.id === 'offer_tea' || o.id === 'offer_fragments'), false, 'Band 2 不得提前上架秘境补给与器胚碎片');

    const b3 = {
      ...b2,
      chapterCleared: 1,
      roster: { ...b2.roster, hero: { ...b2.roster.hero!, level: 40, breakthroughTier: 1 } },
    };
    const offers3 = getCaveMarketStock(b3, Date.UTC(2026, 5, 1)).offers;
    assert.equal(offers3.some((o) => o.kind === 'treasure'), true, 'Band 3（筑基）上架初阶地宝');
    assert.equal(offers3.some((o) => o.id === 'offer_rations'), true, 'Band 3 上架调息丹');
    assert.equal(offers3.some((o) => o.id === 'offer_charm'), false, 'Band 3 暂不上架引魔香');
    assert.equal(offers3.some((o) => o.kind === 'aspect_shard'), false, '未择法相道仍不上架残魂');

    const b5 = {
      ...b3,
      chapterCleared: 6,
      roster: { ...b3.roster, hero: { ...b3.roster.hero!, level: 400, breakthroughTier: 4 } },
    };
    const offers5 = getCaveMarketStock(b5, Date.UTC(2026, 5, 1)).offers;
    assert.ok(offers5.filter((o) => o.kind === 'treasure').length >= 2, 'Band 5 开放金丹双珍');
    assert.equal(offers5.some((o) => o.id === 'offer_charm'), true, 'Band 4+ 上架引魔香');
  });

  it('秘境装备品阶 & 六阶秘宝池梯度：首探/卷一0煞绝不越界早产紫橙/地仙鸿蒙', () => {
    const maidenBoss = resolveExpeditionGearLootSpec({
      realmId: 'realm_shield_corridor',
      shaTier: 0,
      isBoss: true,
      isElite: false,
      isMaiden: true,
      sigPity: 0,
    });
    assert.equal(maidenBoss.rarityWeights.epic ?? 0, 0, '首探 Boss 0 史诗');
    assert.equal(maidenBoss.rarityWeights.legendary ?? 0, 0, '首探 Boss 0 传说');

    const r1Sha0Boss = resolveExpeditionGearLootSpec({
      realmId: 'realm_shield_corridor',
      shaTier: 0,
      isBoss: true,
      isElite: false,
      isMaiden: false,
      sigPity: 0,
    });
    assert.ok((r1Sha0Boss.rarityWeights.rare ?? 0) >= 80, '卷一 0 煞 Boss 蓝装主力');
    assert.ok((r1Sha0Boss.rarityWeights.epic ?? 0) <= 15, '卷一 0 煞 Boss 仅极低惊喜紫装');
    assert.equal(r1Sha0Boss.rarityWeights.legendary ?? 0, 0, '卷一 0 煞 Boss 0 传说');

    const r2Sha0Boss = resolveExpeditionGearLootSpec({
      realmId: 'realm_oil_cavern',
      shaTier: 0,
      isBoss: true,
      isElite: false,
      isMaiden: false,
      sigPity: 0,
    });
    assert.ok((r2Sha0Boss.rarityWeights.epic ?? 0) >= 60, '卷二起进入紫装主力');
    assert.equal(r2Sha0Boss.rarityWeights.legendary ?? 0, 0, '卷二 0 煞仍 0 传说');

    const r3Sha0Boss = resolveExpeditionGearLootSpec({
      realmId: 'realm_raven_cliff',
      shaTier: 0,
      isBoss: true,
      isElite: false,
      isMaiden: false,
      sigPity: 0,
    });
    assert.ok((r3Sha0Boss.rarityWeights.legendary ?? 0) >= 10, '卷三/二煞起开放传说橙装');

    // 六阶秘宝池严格按卷次/煞级截断
    assert.equal(resolveMaxBlessingTier({ realmId: 'realm_shield_corridor', shaTier: 0 }), 'mystic');
    assert.equal(resolveMaxBlessingTier({ realmId: 'realm_oil_cavern', shaTier: 0 }), 'earth');
    assert.equal(resolveMaxBlessingTier({ realmId: 'realm_raven_cliff', shaTier: 0 }), 'immortal');
    assert.equal(resolveMaxBlessingTier({ realmId: 'realm_shield_corridor', shaTier: 3 }), 'primordial');

    const oddsMystic = computeBlessingPoolOdds({ depth: 6, maxDepth: 6, shaTier: 0, maxTier: 'mystic' });
    assert.equal(oddsMystic.earth, 0);
    assert.equal(oddsMystic.immortal, 0);
    assert.equal(oddsMystic.primordial, 0);
    assert.equal(oddsMystic.mortal + oddsMystic.spirit + oddsMystic.mystic, 100);

    const oddsEarth = computeBlessingPoolOdds({ depth: 6, maxDepth: 6, shaTier: 1, maxTier: 'earth' });
    assert.ok(oddsEarth.earth > 0);
    assert.equal(oddsEarth.immortal, 0);
    assert.equal(oddsEarth.primordial, 0);
  });

  it('本命法宝四境梯度 & 道藏因果积木三阶梯度 & 天材地宝三阶纯度', () => {
    // 本命法宝：Lv.1 凡器（Band 3 筑基）锁四态切换与四脉，升至 Lv.10 灵宝解封
    const base7003 = createInitialPlayer(7003);
    const b3 = {
      ...base7003,
      wins: 3,
      chapterCleared: 1,
      roster: { ...base7003.roster, hero: { ...base7003.roster.hero!, level: 40, breakthroughTier: 1 } },
    };
    const art1 = awakenNatalArtifact(b3, 'hero', '青竹剑', 'sword').state;
    assert.equal(resolveNatalArtifactStage(1, art1).canSwitchForms, false);
    assert.equal(resolveNatalArtifactStage(1, art1).canShapeVeins, false);
    assert.equal(switchArtifactForm(art1, 'cauldron').ok, false, '凡器阶段不得提前切换四态');

    const art10 = { ...art1, natalArtifact: { ...art1.natalArtifact!, level: 10 } };
    assert.equal(resolveNatalArtifactStage(10, art10).canSwitchForms, true);
    assert.equal(resolveNatalArtifactStage(10, art10).canShapeVeins, true);
    assert.equal(switchArtifactForm(art10, 'cauldron').ok, true, '灵宝 Lv.10 解封一宝四态');

    // 道藏因果积木：Band 3 仅开 4因×5果×2律（2槽），Band 4（开光）解进阶（3槽），Band 5（金丹）解终局禁忌
    assert.equal(unlockedLawSlotCount(b3), 2);
    assert.equal(CAUSAL_CAUSES.filter((c) => c.isUnlocked(b3)).length, 4);
    assert.equal(CAUSAL_EFFECTS.filter((e) => e.isUnlocked(b3)).length, 5);
    assert.equal(CAUSAL_MODIFIERS.filter((m) => m.isUnlocked(b3)).length, 2);

    const b4 = {
      ...b3,
      chapterCleared: 4,
      roster: { ...b3.roster, hero: { ...b3.roster.hero!, level: 120, breakthroughTier: 2 } },
    };
    assert.equal(unlockedLawSlotCount(b4), 3);
    assert.equal(CAUSAL_CAUSES.filter((c) => c.isUnlocked(b4)).length, 8);
    assert.equal(CAUSAL_EFFECTS.filter((e) => e.isUnlocked(b4)).length, 9);
    assert.equal(CAUSAL_MODIFIERS.filter((m) => m.isUnlocked(b4)).length, 5);

    const b5 = {
      ...b4,
      chapterCleared: 6,
      roster: { ...b4.roster, hero: { ...b4.roster.hero!, level: 400, breakthroughTier: 4 } },
    };
    assert.equal(CAUSAL_CAUSES.filter((c) => c.isUnlocked(b5)).length, 9);
    assert.equal(CAUSAL_EFFECTS.filter((e) => e.isUnlocked(b5)).length, 11);
    assert.equal(CAUSAL_MODIFIERS.filter((m) => m.isUnlocked(b5)).length, 6);

    // 天材地宝三阶纯度
    assert.equal(getTreasureProgressionStage(createInitialPlayer(7004)), 0);
    assert.equal(getTreasureProgressionStage(b3), 1);
    assert.equal(getTreasureProgressionStage(b4), 2);
    assert.equal(getTreasureProgressionStage(b5), 3);
    assert.equal(resolveExpeditionTreasureDropSpec(b3, 'realm_shield_corridor', 0).eligible, false);
    const rng = createRng(7005);
    for (let i = 0; i < 60; i++) {
      assert.equal(rollHeavenlyTreasure(rng, { minTier: 1, maxTier: 1 }).tier, 1);
    }
  });
});
