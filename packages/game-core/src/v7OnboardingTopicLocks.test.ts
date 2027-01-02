import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACT_CEREMONY_SPECS,
  NOVICE_GUIDE_STEPS,
  ascensionOrderRealmGate,
  availableBranchPoints,
  cashOutMoyuGamble,
  chooseExpeditionNode,
  claimNoviceGuideStep,
  collectIdleDojo,
  createInitialPlayer,
  decideExpeditionRetreat,
  effectivePillExp,
  expToNextLevel,
  getCaveMarketStock,
  getDaoSealBalance,
  getGameProgression,
  getIdleDojoView,
  getProgressionBand,
  getTreasureProgressionStage,
  levelUpWithExpPills,
  previewPillLevelUp,
  pushMoyuGamble,
  realmStartLevel,
  resolveExpeditionTreasureDropSpec,
  startExpedition,
  startIdleDojo,
  tryClaimDaily,
  tryInfuseXiuweiToLevel,
  type PlayerState,
} from './index.js';

function atHeroState(
  base: PlayerState,
  patch: { level?: number; breakthroughTier?: number; cultivationNodes?: number },
): PlayerState {
  return {
    ...base,
    roster: {
      ...base.roster,
      hero: {
        ...base.roster.hero!,
        ...patch,
      },
    },
  };
}

describe('Topic 1 Layer 0 Regression Locks: 前 15 分钟破冰与 Lv.40 筑基心流', () => {
  it('Lock 1A: 严格解耦第一劫与 Lv.40 筑基，Band 0~2 及仅渡第一/二劫(Lv.13/25/41未破筑基)严锁 Band 3 终局模块与幽灵货币', () => {
    const base = createInitialPlayer(8801);
    const qiSnapshots: { label: string; state: PlayerState }[] = [
      { label: 'Band 0 开局', state: base },
      { label: 'Band 1 首探完成 Lv.6', state: { ...atHeroState(base, { level: 6, cultivationNodes: 2 }), wins: 1 } },
      { label: 'Band 2 炼气4重 Lv.10', state: { ...atHeroState(base, { level: 10, cultivationNodes: 4 }), wins: 3 } },
      {
        label: '仅渡第一劫未筑基 Lv.13',
        state: { ...atHeroState(base, { level: 13, cultivationNodes: 4 }), wins: 4, chapterCleared: 1 },
      },
      {
        label: '仅渡第二劫未筑基 Lv.25',
        state: { ...atHeroState(base, { level: 25, cultivationNodes: 7 }), wins: 6, chapterCleared: 2 },
      },
      {
        label: '炼气圆满未破筑基 Lv.41',
        state: { ...atHeroState(base, { level: 41, cultivationNodes: 10, breakthroughTier: 0 }), wins: 8, chapterCleared: 1 },
      },
    ];

    for (const { label, state } of qiSnapshots) {
      const band = getProgressionBand(state);
      const prog = getGameProgression(state);
      assert.ok(band <= 2, `${label}: band 应 ≤2，实际 ${band}`);
      assert.ok(prog.act <= 2, `${label}: act 应 ≤2，实际 ${prog.act}`);
      assert.equal(availableBranchPoints(state), 0, `${label}: 筑基前不得发放天道道果`);
      assert.equal(prog.features.natalArtifact, false, `${label}: 筑基前不得解锁本命法宝`);
      assert.equal(prog.features.expeditionTalents, false, `${label}: 筑基前不得解锁秘境灵枢/悟道印`);
      assert.equal(prog.features.gearForge, false, `${label}: 筑基前不得解锁定向锻造/器胚碎片`);
      assert.equal(prog.features.tower, false, `${label}: 筑基前不得解锁修炼塔`);
      assert.equal(prog.features.expeditionSha, false, `${label}: 筑基前不得解锁煞阶`);
      assert.equal(prog.features.karmaTribulation, false, `${label}: 筑基前不得解锁天机劫气`);
      assert.equal(getTreasureProgressionStage(state), 0, `${label}: 筑基前天材地宝阶段必须为 0`);

      // 坊市不得售卖奇珍/器胚/引魔香/残魂，且寻访帖不得剧透古圣法相
      const offers = getCaveMarketStock(state, Date.UTC(2026, 9, 1)).offers;
      assert.equal(offers.some((o) => o.kind === 'treasure'), false, `${label}: 坊市不得上架奇珍`);
      assert.equal(offers.some((o) => o.kind === 'aspect_shard'), false, `${label}: 坊市不得上架法相残魂`);
      assert.equal(offers.some((o) => o.id === 'offer_charm'), false, `${label}: 坊市不得上架引魔香`);
      assert.equal(offers.some((o) => o.id === 'offer_fragments'), false, `${label}: 坊市不得上架器胚碎片`);
      const fateOffer = offers.find((o) => o.id === 'offer_fate');
      assert.ok(fateOffer && !fateOffer.subtitle.includes('古圣法相'), `${label}: 寻访帖不得提前剧透古圣法相`);

      // 秘境奇珍掉落预览在 Band 0~2 全部为 ineligible（含卷二油火丹窟！）
      for (const realmId of ['realm_shield_corridor', 'realm_oil_cavern'] as const) {
        const dropSpec = resolveExpeditionTreasureDropSpec(state, realmId, 0);
        assert.equal(dropSpec.eligible, false, `${label} @ ${realmId}: 筑基前不得掉落奇珍`);
        assert.ok(!dropSpec.label.includes('第一劫'), `${label}: 锁文不应再错绑第一劫`);
      }

      // 每日摸鱼补给与摸鱼道场在 Band 0~2 严禁产出悟道印/器胚碎片/劫气
      const daily = tryClaimDaily(state, Date.UTC(2026, 9, 1, 9, 0, 0));
      assert.equal(daily.ok, true);
      assert.equal(getDaoSealBalance(daily.state), getDaoSealBalance(state), `${label}: 每日补给不得产悟道印`);
      assert.ok(!daily.message.includes('悟道印'), `${label}: 每日补给文案不得含悟道印`);

      const dojoView = getIdleDojoView(startIdleDojo(state, 1_000_000), 1_000_000 + 6 * 3_600_000);
      assert.equal(dojoView.pendingYield.daoSeals, 0, `${label}: 摸鱼道场不得产悟道印`);
      assert.equal(dojoView.pendingYield.fragments, 0, `${label}: 摸鱼道场不得产器胚碎片`);
      const collected = collectIdleDojo(startIdleDojo(state, 1_000_000), 1_000_000 + 6 * 3_600_000);
      assert.equal(collected.ok, true);
      assert.equal(getDaoSealBalance(collected.state), getDaoSealBalance(state), `${label}: 收菜不得增悟道印`);
      assert.equal(collected.state.equipmentFragments ?? 0, state.equipmentFragments ?? 0, `${label}: 收菜不得增器胚碎片`);
    }

    // 渡第一劫（Lv.13）仍启封卷二油火丹窟且领赏 0 奇珍 / 0 悟道印 / 0 器胚碎片
    const qiOrder1 = { ...atHeroState(base, { level: 13, cultivationNodes: 4 }), wins: 4, chapterCleared: 1 };
    assert.ok(getGameProgression(qiOrder1).unlockedRealmIds.includes('realm_oil_cavern'));
    const c1 = claimNoviceGuideStep(qiOrder1, 'guide_4_expedition');
    assert.equal(c1.ok, true);
    assert.equal(getDaoSealBalance(c1.state), 0);
    assert.equal(c1.state.equipmentFragments ?? 0, 0);
    const c5 = claimNoviceGuideStep(c1.state, 'guide_7_ascension');
    assert.equal(c5.ok, true);
    assert.equal(getDaoSealBalance(c5.state), 0);
    assert.equal(Object.values(c5.state.treasures ?? {}).reduce((a, b) => a + (b ?? 0), 0), 0);

    // 破入筑基境（Lv.40 · breakthroughTier=1）→ 瞬间启封全套 Band 3 / Act 3 筑基高潮！
    const zhuji = {
      ...atHeroState(base, { level: 40, breakthroughTier: 1, cultivationNodes: 0 }),
      wins: 8,
      chapterCleared: 1,
    };
    assert.equal(getProgressionBand(zhuji), 3);
    const pZ = getGameProgression(zhuji);
    assert.equal(pZ.act, 3);
    assert.equal(availableBranchPoints(zhuji), 1);
    assert.equal(pZ.features.natalArtifact, true);
    assert.equal(pZ.features.expeditionTalents, true);
    assert.equal(pZ.features.gearForge, true);
    assert.equal(pZ.features.tower, true);
    assert.equal(pZ.features.expeditionSha, true);
    assert.equal(getTreasureProgressionStage(zhuji), 1);
    assert.equal(getCaveMarketStock(zhuji, Date.UTC(2026, 9, 1)).offers.some((o) => o.kind === 'treasure'), true);
  });

  it('Lock 1B: 穷举 390 次 Band 1~2 摸鱼连押与 80 趟 Band 0~2 秘境，零「引魔香 / 奇珍 / 劫气 / 悟道印 / 器胚碎片」渗漏', () => {
    const pBand2 = {
      ...atHeroState(createInitialPlayer(8802), { level: 12, cultivationNodes: 4 }),
      wins: 3,
      gold: 500,
    };

    // 390 次 Band 1~2 摸鱼连押（1→2→3 / 见好就收）
    for (let i = 0; i < 390; i += 1) {
      const now = Date.UTC(2026, 9, 1, 8, 0, 0) + i * 7_000;
      const startState = { ...pBand2, seed: 1000 + i };
      const r1 = pushMoyuGamble(startState, now);
      assert.equal(r1.ok, true);
      assert.ok(!/奇珍|劫气/.test(r1.message), `r1 leaked: ${r1.message}`);
      const r2 = pushMoyuGamble(r1.state, now + 1000);
      assert.equal(r2.ok, true);
      assert.ok(!/奇珍|劫气/.test(r2.message), `r2 leaked: ${r2.message}`);
      assert.equal(r2.state.karma?.heat ?? 0, 0, 'Band 2 摸鱼不得静默累积劫气');
      if (r2.streakAfter === 2) {
        const end = i % 2 === 0 ? pushMoyuGamble(r2.state, now + 2000) : cashOutMoyuGamble(r2.state, now + 2000);
        assert.equal(end.ok, true);
        assert.ok(!/奇珍|劫气|悟道印|碎片/.test(end.message), `r3/cashout leaked: ${end.message}`);
        assert.equal(end.state.karma?.heat ?? 0, 0);
        assert.equal(getDaoSealBalance(end.state), 0);
        assert.equal(end.state.equipmentFragments ?? 0, 0);
      }
    }

    // 80 个种子检验首探 & Band 2 秘境行脚商无引魔香、首探第 1 层直奔唯一首战且 0 异象
    for (let seed = 1; seed <= 80; seed += 1) {
      const fresh = createInitialPlayer(8900 + seed);
      const maiden = startExpedition(fresh, 'realm_shield_corridor', { maidenRun: true, seed });
      assert.equal(maiden.ok, true);
      const mRun = maiden.state.expeditionRun!;
      assert.equal(mRun.phase, 'choosing', '首探免开局三选一墙');
      assert.equal(mRun.blessings.length, 1, '首探自动赐予 1 枚开局秘宝');
      assert.equal(mRun.currentChoices.length, 1, '首探第 1 层仅呈唯一首战节点');
      assert.equal(mRun.currentChoices[0]?.kind, 'skirmish');
      assert.ok(!mRun.currentChoices.some((c) => c.kind === 'anomaly'));

      const normal = startExpedition({ ...pBand2, seed: 9100 + seed }, 'realm_shield_corridor', {
        mode: 'empowered',
        seed: 9100 + seed,
      });
      assert.equal(normal.ok, true);
      for (const ch of normal.state.expeditionRun!.currentChoices) {
        if (ch.kind === 'merchant') {
          assert.equal(
            (ch.merchantOffers ?? []).some((o) => o.id === 'm_charm' || o.refId === 'cons_encounter_charm'),
            false,
            `Band 2 秘境行脚商不得售卖引魔香 (seed=${seed})`,
          );
        }
      }
    }

    // 首探结算 0 悟道印 / 0 器胚碎片 / 0 劫气
    const mStart = startExpedition(createInitialPlayer(8803), 'realm_shield_corridor', { maidenRun: true, seed: 77 }).state;
    const fought = chooseExpeditionNode(mStart, mStart.expeditionRun!.currentChoices[0]!.id).state;
    const settled = fought.expeditionRun!.phase === 'finished' ? fought : decideExpeditionRetreat(fought, 'retreat').state;
    assert.equal(settled.expeditionRun?.earnedSeals ?? 0, 0, '首探结算悟道印必须为 0');
    assert.equal(getDaoSealBalance(settled), 0);
    assert.equal(settled.equipmentFragments ?? 0, 0);
    assert.equal(settled.karma?.heat ?? 0, 0);
  });

  it('Lock 1C: 破劫飞升一~十劫唯一真源（第二劫严格 Lv.24，第一劫含推荐战力与满阵提示，第三劫严格锚定筑基 Lv.40）', () => {
    const p = createInitialPlayer(8804);
    const g1 = ascensionOrderRealmGate(p, 1);
    const g2 = ascensionOrderRealmGate(p, 2);
    const g3 = ascensionOrderRealmGate(p, 3);
    assert.equal(g1.unlocked, true);
    assert.ok((g1.recommendedPower ?? 0) >= 15000, '第一劫应标明推荐战力');
    assert.equal(g1.recommendedPartySize, 5, '第一劫应标明推荐 5 人满阵');
    assert.equal(g2.minLevel, 24);
    assert.ok(g2.realmTitle.includes('Lv.24'), `第二劫标题必须含 Lv.24，实际：${g2.realmTitle}`);
    assert.ok(g2.requiredLabel.includes('Lv.24'), `第二劫锁钮门槛必须含 Lv.24，实际：${g2.requiredLabel}`);
    assert.ok(!g2.realmTitle.includes('Lv.30'), '第二劫不得再残留 Lv.30');
    assert.equal(g3.minLevel, realmStartLevel(1));
    assert.ok(g3.realmTitle.includes(`Lv.${realmStartLevel(1)}`));
  });

  it('Lock 2A: 小培元丹 Math.ceil 向上取整锁定 Lv.2~40 零 4丹/5丹抖动，且 Lv.38 十脉圆满可正常化修为升至 Lv.40', () => {
    const base = createInitialPlayer(8805);
    for (let lv = 2; lv <= 40; lv += 1) {
      const stepExp = expToNextLevel(lv, 0);
      const pillExp = effectivePillExp('exp_pill_1', lv, 0);
      assert.ok(pillExp * 4 >= stepExp, `Lv.${lv}: 4 颗小培元丹(${pillExp * 4})必须覆盖当级经验(${stepExp})`);
      const probe: PlayerState = {
        ...atHeroState(base, { level: lv, breakthroughTier: 0 }),
        materials: { ...(base.materials ?? {}), exp_pill_1: 20 },
      };
      const prev = previewPillLevelUp(probe, 'hero', 1);
      assert.equal(prev.ready, true);
      assert.ok(prev.pillsNeeded <= 4, `Lv.${lv} 单级耗丹不得超过 4 颗，实际 ${prev.pillsNeeded}`);
    }

    // Lv.38 十脉圆满、0 丹、修为充足 → tryInfuseXiuweiToLevel 连冲两级直达 Lv.40
    let p38: PlayerState = {
      ...atHeroState(base, { level: 38, breakthroughTier: 0, cultivationNodes: 10 }),
      currencies: { ...base.currencies, xiuwei: 500 },
      materials: {},
    };
    const r1 = tryInfuseXiuweiToLevel(p38, 'hero');
    assert.equal(r1.ok, true, r1.message);
    assert.equal(r1.state.roster.hero!.level, 39);
    const r2 = tryInfuseXiuweiToLevel(r1.state, 'hero');
    assert.equal(r2.ok, true, r2.message);
    assert.equal(r2.state.roster.hero!.level, 40);
  });

  it('Lock 4: 前 15 分钟核心文本零研发黑话与错配词（分钟级离线灵脉 / 道脉共鸣 / 0 体力渡首重天劫 / 开局习得）', () => {
    const blacklist = ['分钟级离线灵脉', '道脉共鸣', '0 体力渡首重天劫', '开局习得', '未注入额外魔道法则'];
    const samples: string[] = [
      JSON.stringify(ACT_CEREMONY_SPECS),
      JSON.stringify(NOVICE_GUIDE_STEPS),
    ];
    const pPill: PlayerState = {
      ...createInitialPlayer(8806),
      materials: { exp_pill_1: 10 },
    };
    const pillRes = levelUpWithExpPills(pPill, 'hero', 1);
    samples.push(pillRes.message);
    const maidenRes = startExpedition(createInitialPlayer(8807), 'realm_shield_corridor', { maidenRun: true, seed: 11 });
    samples.push(maidenRes.message, ...(maidenRes.state.expeditionRun?.history ?? []));

    const joined = samples.join('\n');
    for (const bad of blacklist) {
      assert.equal(joined.includes(bad), false, `前 15 分钟核心文案命中黑名单研发腔：${bad}`);
    }
  });
});
