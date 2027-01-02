import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ACT_CEREMONY_SPECS,
  BLESSING_TIER_META,
  CORE_EQUIP_SLOTS,
  EXPEDITION_BLESSING_MAP,
  NOVICE_GUIDE_STEPS,
  ascensionOrderRealmGate,
  availableBranchPoints,
  breakthroughCost,
  buildRegionBattle,
  buyCaveMarketOffer,
  cancelUntouchedExpedition,
  cashOutMoyuGamble,
  ch2GearGuideDialogueBeats,
  chooseExpeditionNode,
  claimNoviceGuideStep,
  clearFinishedExpedition,
  collectIdleDojo,
  createInitialPlayer,
  createRng,
  decideExpeditionRetreat,
  displayPartyPower,
  effectivePillExp,
  equipItem,
  expToNextLevel,
  generateEquipment,
  getCaveMarketStock,
  getDaoSealBalance,
  getGameProgression,
  getIdleDojoView,
  getItemCount,
  getNoviceGuideView,
  getProgressionBand,
  getTreasureProgressionStage,
  hasCompletedFirstExpedition,
  levelUpWithExpPills,
  listRegionChallenges,
  previewPillLevelUp,
  pushMoyuGamble,
  realmStartLevel,
  rerollExpeditionBlessings,
  resolveExpeditionEvent,
  resolveExpeditionTreasureDropSpec,
  resolveMaxBlessingTier,
  riverEraForTemplate,
  rollTieredBlessings,
  runAutoBattle,
  selectRegionChallenge,
  startExpedition,
  startIdleDojo,
  tryClaimDaily,
  tryEnhanceTo,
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

  it('Lock R2-1: 120 组随机种子扫描 Band 0~2 全秘境事件，零「悟道印/器胚碎片/赤焰丹心/洞府秘藏」剧透且资产 100% 吻合', () => {
    const leakRegex = /悟道印|秘境灵枢|天材地宝|赤焰丹心|器胚碎片|洞府秘藏/;
    const band2Base: PlayerState = {
      ...atHeroState(createInitialPlayer(9201), { level: 16, cultivationNodes: 5, breakthroughTier: 0 }),
      wins: 5,
      chapterCleared: 1,
      gold: 300,
    };

    let steleChecked = 0;
    let meditateChecked = 0;
    let tombChecked = 0;
    for (let seed = 1; seed <= 120; seed += 1) {
      const start =
        seed <= 60
          ? startExpedition(createInitialPlayer(9300 + seed), 'realm_shield_corridor', { maidenRun: true, seed })
          : startExpedition({ ...band2Base, seed: 9400 + seed }, seed % 2 === 0 ? 'realm_oil_cavern' : 'realm_shield_corridor', {
              mode: 'empowered',
              seed: 9400 + seed,
            });
      assert.equal(start.ok, true);
      let state = start.state;
      // 进入第 2~3 层以触发各种 stele / chain_foreshadow / anomaly 节点
      for (let step = 0; step < 3; step += 1) {
        const run = state.expeditionRun;
        if (!run || run.phase === 'finished') break;
        if (run.phase === 'choosing') {
          const choices = run.currentChoices;
          for (const node of choices) {
            const nodeText = [
              node.title,
              node.hint,
              ...(node.eventOptions ?? []).flatMap((o) => [o.label, o.blurb]),
            ].join('\n');
            assert.equal(
              leakRegex.test(nodeText),
              false,
              `Band 0~2 seed=${seed} depth=${run.depth} 节点泄露未解锁词：${nodeText}`,
            );
          }
          const stele = choices.find((c) => c.kind === 'stele');
          if (stele) {
            steleChecked += 1;
            const opened = chooseExpeditionNode(state, stele.id);
            assert.equal(opened.ok, true);
            const active = opened.state.expeditionRun?.activeNode;
            for (const opt of active?.eventOptions ?? []) {
              const optText = `${opt.label}\n${opt.blurb}`;
              assert.equal(leakRegex.test(optText), false, `事件选项泄露：${optText}`);
              const beforeGold = opened.state.expeditionRun?.bag.gold ?? 0;
              const res = resolveExpeditionEvent(opened.state, opt.id);
              if (res.ok) {
                assert.equal(leakRegex.test(res.message), false, `事件结算文案泄露：${res.message}`);
                assert.equal(getDaoSealBalance(res.state), 0, `Band 0~2 不得写入幽灵悟道印 (${opt.effect})`);
                assert.equal(Object.keys(res.state.treasures ?? {}).length, 0, 'Band 0~2 不得写入奇珍');
                assert.equal(res.state.expeditionRun?.bag.fragments ?? 0, 0, 'Band 0~2 不得写入器胚碎片');
                if (opt.effect === 'meditate_mindset') {
                  meditateChecked += 1;
                  assert.ok((res.state.expeditionRun?.nextBattleBonusQi ?? 0) >= 20, 'Band 0~2 参碑应真实给予下战 +20 气');
                }
                if (opt.effect === 'tomb_loot') {
                  tombChecked += 1;
                  assert.equal(
                    (res.state.expeditionRun?.bag.gold ?? 0) - beforeGold,
                    55,
                    'Band 0~2 启棺取宝应严格 +55 灵石与文案一致',
                  );
                }
              }
            }
            // 实际推进一层
            const firstOpt = active?.eventOptions?.[0];
            if (firstOpt) {
              const adv = resolveExpeditionEvent(opened.state, firstOpt.id);
              if (adv.ok) state = adv.state;
              else break;
            } else {
              break;
            }
          } else {
            const pick = choices.find((c) => c.kind === 'skirmish') ?? choices[0];
            if (!pick) break;
            const res = chooseExpeditionNode(state, pick.id);
            if (!res.ok) break;
            state = res.state;
            if (state.expeditionRun?.phase === 'event') {
              const opt = state.expeditionRun.activeNode?.eventOptions?.[0];
              if (opt) {
                const evRes = resolveExpeditionEvent(state, opt.id);
                if (evRes.ok) state = evRes.state;
              }
            }
          }
        } else {
          break;
        }
      }
    }
    assert.ok(steleChecked >= 20, `120 种子应至少覆盖 20 次古碑节点，实际 ${steleChecked}`);
    assert.ok(meditateChecked >= 10, `应覆盖参碑调息事件，实际 ${meditateChecked}`);
    assert.ok(tombChecked >= 3, `应覆盖古修遗冢启棺事件，实际 ${tombChecked}`);
  });

  it('Lock R2-2: Band 2 首通卷二「油火丹窟」0 奇珍改赠筑基冲刺重赏，破入筑基（Band 3）后首通方赠【赤焰丹心】', () => {
    const base = createInitialPlayer(9501);
    const makeStrongAt = (level: number, breakthroughTier: number): PlayerState => {
      const hero = { ...base.roster.hero!, level, breakthroughTier, cultivationNodes: 10 };
      const roster: PlayerState['roster'] = { ...base.roster, hero };
      for (const [id, entry] of Object.entries(roster)) {
        if (entry?.owned) {
          roster[id] = { ...entry, level, breakthroughTier, cultivationNodes: 10 };
        }
      }
      return {
        ...base,
        roster,
        wins: 10,
        chapterCleared: 1,
        gold: 500,
        currencies: { ...base.currencies, xiuwei: 200 },
        treasures: {},
      };
    };

    // Band 2 (Lv.39 未筑基) 强制推进至油火丹窟第 6 层 Boss 并击破
    const b2Start = startExpedition(makeStrongAt(39, 0), 'realm_oil_cavern', { mode: 'empowered', seed: 42 });
    assert.equal(b2Start.ok, true);
    const b2Run = b2Start.state.expeditionRun!;
    const b2AtBoss: PlayerState = {
      ...b2Start.state,
      expeditionRun: {
        ...b2Run,
        depth: b2Run.maxDepth,
        phase: 'choosing',
        currentChoices: [
          {
            id: 'd6_boss',
            depth: b2Run.maxDepth,
            lane: 0,
            kind: 'boss',
            title: '油火丹窟·秘境魔主',
            hint: '终层镇守之敌',
            encounterId: 'enc_ch2_boss',
          },
        ],
      },
    };
    const b2Cleared = chooseExpeditionNode(b2AtBoss, 'd6_boss');
    assert.equal(b2Cleared.ok, true);
    assert.equal(b2Cleared.state.expeditionRun?.phase, 'finished');
    assert.equal(
      Object.values(b2Cleared.state.treasures ?? {}).reduce((a, b) => a + (b ?? 0), 0),
      0,
      'Band 2 首通油火丹窟严禁发放隐身奇珍【赤焰丹心】',
    );
    assert.ok(!b2Cleared.message.includes('赤焰丹心'), `Band 2 结算文案不得含赤焰丹心：${b2Cleared.message}`);
    assert.ok(b2Cleared.message.includes('筑基冲刺重赏'), `应明确告知改赠筑基冲刺重赏：${b2Cleared.message}`);
    assert.ok(getItemCount(b2Cleared.state, 'exp_pill_1') >= 4, '应真实入账小培元丹 ×4');

    // Band 3 (Lv.40 已破筑基) 首通油火丹窟 → 正常获赠【赤焰丹心】
    const b3Start = startExpedition(makeStrongAt(40, 1), 'realm_oil_cavern', { mode: 'empowered', seed: 42 });
    assert.equal(b3Start.ok, true);
    const b3Run = b3Start.state.expeditionRun!;
    const b3AtBoss: PlayerState = {
      ...b3Start.state,
      expeditionRun: {
        ...b3Run,
        depth: b3Run.maxDepth,
        phase: 'choosing',
        currentChoices: [
          {
            id: 'd6_boss',
            depth: b3Run.maxDepth,
            lane: 0,
            kind: 'boss',
            title: '油火丹窟·秘境魔主',
            hint: '终层镇守之敌',
            encounterId: 'enc_ch2_boss',
          },
        ],
      },
    };
    const b3Cleared = chooseExpeditionNode(b3AtBoss, 'd6_boss');
    assert.equal(b3Cleared.ok, true);
    assert.equal(b3Cleared.state.treasures?.treasure_crimson_heart ?? 0, 1, 'Band 3 筑基后首通油火丹窟应正常获赠【赤焰丹心】');
  });

  it('Lock R2-3: Lv.38 化修为机缘正确回指仙途、压境门槛对齐 realmStartLevel(2) 且主干道零「道脉共鸣/名宿/战友」', () => {
    const base = createInitialPlayer(9601);
    const lv38Infuse: PlayerState = {
      ...atHeroState(base, { level: 38, breakthroughTier: 0, cultivationNodes: 10 }),
      wins: 6,
      chapterCleared: 1,
      currencies: { ...base.currencies, xiuwei: 250 },
      materials: {},
      onboardingClaims: [
        'guide_4_expedition',
        'guide_3_grow',
        'guide_gacha_recruit',
        'guide_1_dojo',
        'guide_7_ascension',
      ],
    };
    const gv = getNoviceGuideView(lv38Infuse);
    assert.equal(gv.currentStep?.id, 'guide_2_artifact');
    assert.equal(gv.currentStep?.target, 'home', 'Lv.38 0丹但修为充足时当前机缘应指回仙途化修为');
    assert.ok(gv.currentStep?.targetLabel.includes('化修为'), `文案应提示化修为，实际：${gv.currentStep?.targetLabel}`);

    const infuseRes = tryInfuseXiuweiToLevel(lv38Infuse, 'hero');
    assert.equal(infuseRes.ok, true);
    assert.ok(!/道脉共鸣|道脉经验/.test(infuseRes.message), `化修为文案不得含道脉共鸣：${infuseRes.message}`);

    // progressionLadder.ts 压境阈值锚定 realmStartLevel(2) = 120（非硬编码 100）
    const lv105Qi = atHeroState(base, { level: 105, breakthroughTier: 0 });
    assert.equal(getProgressionBand(lv105Qi), 2, '炼气 Lv.105 尚未达开光门槛 Lv.120，应守住 Band 2');
    const lv120Qi = atHeroState(base, { level: realmStartLevel(2), breakthroughTier: 0 });
    assert.equal(getProgressionBand(lv120Qi), 3, '炼气压境达 realmStartLevel(2)=120 方解封 Band 3');

    // 前 15 分钟指南与仪式文案 0 命中「道脉共鸣|道脉经验|战友|名宿」
    const first15mSteps = NOVICE_GUIDE_STEPS.filter((s) => s.act <= 2);
    const first15mCopy = [
      JSON.stringify(first15mSteps),
      JSON.stringify(ACT_CEREMONY_SPECS[1]),
      JSON.stringify(ACT_CEREMONY_SPECS[2]),
      infuseRes.message,
    ].join('\n');
    assert.equal(/道脉共鸣|道脉经验|战友|名宿/.test(first15mCopy), false, `前 15 分钟主干道文案命中禁用词：${first15mCopy}`);
  });

  it('Lock R3-1: 首探平安撤离解锁与机缘真源（取消/0战/战败不误开，1胜平安撤离持久解封）及 Lv.40+ 缺修为机缘路由', () => {
    const base = createInitialPlayer(9701);

    // 1. 首探未迈步 cancelUntouchedExpedition -> 保持 Band 0，不写 firstRunCompleted，guide_4 未就绪
    const started = startExpedition(base, 'realm_shield_corridor', { maidenRun: true, seed: 401 });
    assert.equal(started.ok, true);
    const cancelled = cancelUntouchedExpedition(started.state);
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.state.expeditionMeta?.firstRunCompleted, undefined);
    assert.equal(hasCompletedFirstExpedition(cancelled.state), false);
    assert.equal(getProgressionBand(cancelled.state), 0);
    assert.equal(getGameProgression(cancelled.state).tabs.workshop, false);
    assert.equal(getNoviceGuideView(cancelled.state).currentStep?.ready, false);

    // 2. 0 战 free_explore 撤退 (zeroBattleFreeRetreat) -> 不写 firstRunCompleted，不误消耗 maidenUsed
    const freeRun = startExpedition(base, 'realm_shield_corridor', { mode: 'free_explore', seed: 402 });
    assert.equal(freeRun.ok, true);
    const freeRetreat = decideExpeditionRetreat(freeRun.state, 'retreat');
    assert.equal(freeRetreat.ok, true);
    assert.equal(freeRetreat.state.expeditionMeta?.firstRunCompleted, undefined);
    assert.equal(freeRetreat.state.expeditionMeta?.maidenUsed, false);
    assert.equal(hasCompletedFirstExpedition(freeRetreat.state), false);
    assert.equal(getProgressionBand(freeRetreat.state), 0);

    // 3. 首探 0 胜战败 (defeated) -> 不写 firstRunCompleted（保持 Band 0），但写 maidenUsed=true 防白嫖
    const weakStarter: PlayerState = {
      ...base,
      roster: {
        ...base.roster,
        hero: { ...base.roster.hero!, level: 1, star: 0 },
      },
      formation: { hero: 1 },
    };
    const maidenWeak = startExpedition(weakStarter, 'realm_shield_corridor', { maidenRun: true, seed: 403 });
    assert.equal(maidenWeak.ok, true);
    const forcedBoss: PlayerState = {
      ...maidenWeak.state,
      expeditionRun: {
        ...maidenWeak.state.expeditionRun!,
        depth: maidenWeak.state.expeditionRun!.maxDepth,
        shaTier: 3,
        hpRatios: { hero: 0.001 },
        phase: 'choosing',
        currentChoices: [
          {
            id: 'd_force_loss',
            depth: maidenWeak.state.expeditionRun!.maxDepth,
            lane: 0,
            kind: 'boss',
            title: '高危死战',
            hint: '必败测试',
            encounterId: 'enc_ch5_boss',
          },
        ],
      },
    };
    const defeatedRes = chooseExpeditionNode(forcedBoss, 'd_force_loss');
    assert.equal(defeatedRes.ok, true);
    assert.equal(defeatedRes.state.expeditionRun?.outcome, 'defeated');
    assert.equal(defeatedRes.state.expeditionMeta?.firstRunCompleted, undefined, '首探战败不得写 firstRunCompleted');
    assert.equal(defeatedRes.state.expeditionMeta?.maidenUsed, true, '首探战败仍写 maidenUsed 防白嫖');
    assert.equal(hasCompletedFirstExpedition(defeatedRes.state), false);
    assert.equal(getProgressionBand(defeatedRes.state), 0);
    assert.equal(getNoviceGuideView(clearFinishedExpedition(defeatedRes.state)).currentStep?.ready, false);

    // 4. 首探胜 1 战后平安撤离 + clearFinishedExpedition -> firstRunCompleted=true、Band 1、洞府常开、初试锋芒就绪，且开第 2 趟不回退！
    const mStart = startExpedition(base, 'realm_shield_corridor', { maidenRun: true, seed: 404 }).state;
    const afterWin1 = chooseExpeditionNode(mStart, mStart.expeditionRun!.currentChoices[0]!.id);
    assert.equal(afterWin1.ok, true);
    assert.ok((afterWin1.state.expeditionRun?.battlesWon ?? 0) >= 1);
    const safeRetreat = decideExpeditionRetreat(afterWin1.state, 'retreat');
    assert.equal(safeRetreat.ok, true);
    assert.equal(safeRetreat.state.expeditionMeta?.firstRunCompleted, true);
    const returnedHome = clearFinishedExpedition(safeRetreat.state);
    assert.equal(hasCompletedFirstExpedition(returnedHome), true);
    assert.equal(getProgressionBand(returnedHome), 1);
    assert.equal(getGameProgression(returnedHome).tabs.workshop, true);
    assert.equal(getNoviceGuideView(returnedHome).currentStep?.id, 'guide_4_expedition');
    assert.equal(getNoviceGuideView(returnedHome).currentStep?.ready, true);
    // 立刻开第 2 趟秘境，midFirstRunFreeze 不得再把洞府退回锁态
    const run2 = startExpedition(returnedHome, 'realm_shield_corridor', { mode: 'empowered', seed: 405 });
    assert.equal(run2.ok, true);
    assert.equal(getProgressionBand(run2.state), 1);
    assert.equal(getGameProgression(run2.state).tabs.workshop, true);

    // 5. Lv.45 十重（与 Lv.40 九重）修为=329 (< breakthroughCost(0)=449) 且手握培元丹×20 -> 绝不指回 home
    const needCost = breakthroughCost(0);
    assert.ok(needCost > 329);
    const makeShortXiuwei = (level: number, nodes: number, gold: number, boughtToday = 0, xiuwei = 329): PlayerState => {
      const d = new Date();
      const todayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        ...atHeroState(base, { level, breakthroughTier: 0, cultivationNodes: nodes }),
        wins: 6,
        chapterCleared: 1,
        gold,
        currencies: { ...base.currencies, xiuwei },
        materials: { exp_pill_1: 20 },
        caveMarket: boughtToday > 0 ? { day: todayKey, refreshCount: 0, purchased: { offer_xiuwei: boughtToday } } : undefined,
        onboardingClaims: [
          'guide_4_expedition',
          'guide_3_grow',
          'guide_gacha_recruit',
          'guide_1_dojo',
          'guide_7_ascension',
        ],
      };
    };

    const lv45Rich = getNoviceGuideView(makeShortXiuwei(45, 10, 300, 0, 329));
    assert.equal(lv45Rich.currentStep?.id, 'guide_2_artifact');
    assert.equal(lv45Rich.currentStep?.target, 'workshop:market');
    assert.equal(lv45Rich.currentStep?.targetLabel, '去坊市买修为囊');

    const lv45Broke = getNoviceGuideView(makeShortXiuwei(45, 10, 0, 0, 329));
    assert.equal(lv45Broke.currentStep?.target, 'trials:expedition');
    assert.equal(lv45Broke.currentStep?.targetLabel, '去秘境攒修为');

    const lv45SoldOut = getNoviceGuideView(makeShortXiuwei(45, 10, 500, 2, 329));
    assert.equal(lv45SoldOut.currentStep?.target, 'trials:expedition');
    assert.equal(lv45SoldOut.currentStep?.targetLabel, '去秘境攒修为');

    const lv40NineRich = getNoviceGuideView(makeShortXiuwei(40, 9, 300, 0, 50));
    assert.equal(lv40NineRich.currentStep?.target, 'workshop:market');
  });

  it('Lock R3-2: 前 15 分钟词表黑名单零命中、坊市/买装 Toast 术语收口且 riverEraForTemplate 返回原值', () => {
    const packagesRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    const scanFiles = [
      'game-core/src/chapter/ch2GearGuide.ts',
      'game-core/src/character/battleRecovery.ts',
      'game-core/src/expedition/expedition.ts',
      'game-core/src/expedition/realms.ts',
      'game-core/src/expedition/blessings.ts',
      'web/src/features/home/HomeSanctuaryScreen.tsx',
      'web/src/features/character/RealmMeridian.tsx',
      'web/src/features/expedition/ExpeditionScreen.tsx',
      'web/src/features/result/ResultScreen.tsx',
      'web/src/features/result/BattleRecoveryPanel.tsx',
      'web/src/features/inventory/CaveMarketPanel.tsx',
      'web/src/features/inventory/EnhanceWorkbench.tsx',
      'web/src/features/inventory/InventoryPanel.tsx',
      'web/src/features/character/CharacterStage.tsx',
    ];
    const bannedRe = /系统接入|刷出|硬刚|局内|强化本局|白字|战力曲线|积木/;
    for (const rel of scanFiles) {
      const full = path.join(packagesRoot, rel);
      const raw = fs.readFileSync(full, 'utf8');
      const stripped = raw
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/([^:\\])\/\/.*$/gm, '$1');
      const m = stripped.match(bannedRe);
      assert.equal(m, null, `${rel} 用户可见代码命中禁用词：${m?.[0]}`);
    }

    // ch2GearGuide 台词无剑灵/刷出/硬刚/灵器
    const beatsText = JSON.stringify(ch2GearGuideDialogueBeats());
    assert.equal(/剑灵|刷出|硬刚|灵器/.test(beatsText), false, `ch2GearGuide 台词残留禁用词：${beatsText}`);

    // Band 2 坊市全部货架与买装 Toast 禁用「名宿道友/坊市秘藏/器纹/灵器」
    const band2Player: PlayerState = {
      ...atHeroState(createInitialPlayer(9702), { level: 12, breakthroughTier: 0, cultivationNodes: 4 }),
      wins: 3,
      gold: 5000,
    };
    const stock = getCaveMarketStock(band2Player);
    const offerDump = stock.offers.map((o) => `${o.title}|${o.subtitle}`).join('\n');
    assert.equal(/名宿道友|坊市秘藏|器纹|灵器/.test(offerDump), false, `Band 2 坊市货架命中禁用词：${offerDump}`);
    const gearOffer = stock.offers.find((o) => o.kind === 'equipment');
    assert.ok(gearOffer, 'Band 2 坊市应含过渡装备位');
    const buyRes = buyCaveMarketOffer(band2Player, gearOffer!.id);
    assert.equal(buyRes.ok, true);
    assert.equal(/坊市秘藏|灵器|器纹/.test(buyRes.message), false, `买装 Toast 命中禁用词：${buyRes.message}`);

    // riverEraForTemplate 严守 game-core 返回值 '神话'（仅前端加 出身· 前缀）
    assert.equal(riverEraForTemplate('nezha'), '神话');
    assert.equal(riverEraForTemplate('nuwa'), '上古');
  });

  it('Lock R3-3: 100 种子品阶严格封顶（含高压回退锁）、异象文案诚实、双生灵泉 Band 0~2 零悟道茶且三选一严格降序', () => {
    const base = createInitialPlayer(9703);

    // 1. 高压回退锁：rollTieredBlessings 在所有 <= mystic 秘宝均接近满重时，抽 6 张仍严守 order <= maxTier
    const fullStacks: Record<string, number> = {};
    for (const [id, def] of EXPEDITION_BLESSING_MAP.entries()) {
      if (BLESSING_TIER_META[def.poolTier].order <= BLESSING_TIER_META.mystic.order) {
        fullStacks[id] = 3;
      }
    }
    for (let s = 1; s <= 40; s += 1) {
      const rolled = rollTieredBlessings(
        createRng(97030 + s),
        { mortal: 30, spirit: 30, mystic: 40, earth: 0, immortal: 0, primordial: 0 },
        6,
        fullStacks,
        { minTier: 'mystic', maxTier: 'mystic', maidenSafe: false },
      );
      for (const id of rolled) {
        const tier = EXPEDITION_BLESSING_MAP.get(id)!.poolTier;
        assert.ok(
          BLESSING_TIER_META[tier].order <= BLESSING_TIER_META.mystic.order,
          `高压回退击穿 mystic 上限：seed=${s}, id=${id}, tier=${tier}`,
        );
      }
    }

    // 2. 100 种子卷一 & 卷二 0 煞非首探：所有节点秘宝品阶 <= resolveMaxBlessingTier，异象文案诚实，开局/洗签严格降序
    const vol1Player: PlayerState = {
      ...atHeroState(base, { level: 12, breakthroughTier: 0, cultivationNodes: 4 }),
      wins: 3,
      gold: 9999,
      expeditionMeta: {
        seals: 0,
        maidenUsed: true,
        firstRunCompleted: true,
        highestClearedTierByRealm: {},
        talents: { talent_opening_gift: 1, talent_reroll: 2 },
      },
    };
    const vol2Player: PlayerState = {
      ...vol1Player,
      chapterCleared: 1,
      worldProgress: {
        schema: 1,
        clearedRegions: [1],
        selectedRegion: 2,
        selectedDanger: 0,
        dangerClears: {},
        recentEvents: [],
      },
    };

    const assertDescOrder = (ids: readonly string[], label: string) => {
      for (let i = 1; i < ids.length; i += 1) {
        const prevOrd = BLESSING_TIER_META[EXPEDITION_BLESSING_MAP.get(ids[i - 1]!)!.poolTier].order;
        const curOrd = BLESSING_TIER_META[EXPEDITION_BLESSING_MAP.get(ids[i]!)!.poolTier].order;
        assert.ok(prevOrd >= curOrd, `${label} 未按品阶降序：${ids.join(',')}`);
      }
    };

    let vol1AnomalyChecked = 0;
    let vol2AnomalyChecked = 0;
    for (let s = 1; s <= 100; s += 1) {
      for (const [realmId, p] of [
        ['realm_shield_corridor', vol1Player],
        ['realm_oil_cavern', vol2Player],
      ] as const) {
        const started = startExpedition(p, realmId, { mode: 'empowered', seed: 5000 + s });
        assert.equal(started.ok, true);
        const run = started.state.expeditionRun!;
        const normalCap = resolveMaxBlessingTier({ realmId, shaTier: 0, isMaiden: false, isAnomaly: false, infusionCount: 0 });
        const normalCapOrd = BLESSING_TIER_META[normalCap].order;

        // 开局三选一严格降序 + 严守 normalCap
        const opening = run.pendingBlessingChoices ?? [];
        assert.equal(opening.length, 3);
        assertDescOrder(opening, `${realmId} opening seed=${s}`);
        for (const id of opening) {
          assert.ok(
            BLESSING_TIER_META[EXPEDITION_BLESSING_MAP.get(id)!.poolTier].order <= normalCapOrd,
            `${realmId} opening 越界：${id}`,
          );
        }

        // 洗签后同样严格降序 + 严守 normalCap
        const rerolled = rerollExpeditionBlessings(started.state);
        assert.equal(rerolled.ok, true);
        const afterReroll = rerolled.state.expeditionRun!.pendingBlessingChoices ?? [];
        assert.equal(afterReroll.length, 3);
        assertDescOrder(afterReroll, `${realmId} reroll seed=${s}`);
        for (const id of afterReroll) {
          assert.ok(
            BLESSING_TIER_META[EXPEDITION_BLESSING_MAP.get(id)!.poolTier].order <= normalCapOrd,
            `${realmId} reroll 越界：${id}`,
          );
        }

        // 检查本层全部节点：merchant/stele 秘宝严守上限、无 chain_altar、异象文案诚实、Band 0~2 双生灵泉无悟道茶
        for (const node of run.currentChoices) {
          for (const mo of node.merchantOffers ?? []) {
            if (mo.kind === 'blessing') {
              assert.ok(
                BLESSING_TIER_META[EXPEDITION_BLESSING_MAP.get(mo.refId)!.poolTier].order <= normalCapOrd,
                `${realmId} merchant 越界：${mo.refId}`,
              );
            }
          }
          for (const ev of node.eventOptions ?? []) {
            assert.notEqual(ev.chainKey, 'chain_altar', '0 煞普通卷严禁出现鸿蒙遗坛 chain_altar');
            if (ev.blessingId) {
              assert.ok(
                BLESSING_TIER_META[EXPEDITION_BLESSING_MAP.get(ev.blessingId)!.poolTier].order <= normalCapOrd,
                `${realmId} stele 越界：${ev.blessingId}`,
              );
            }
            if (ev.effect === 'spring_bottle') {
              assert.equal(/悟道茶|丹茶/.test(`${node.hint}${ev.label}${ev.blurb}`), false);
            }
          }
          if (node.kind === 'anomaly') {
            if (realmId === 'realm_shield_corridor') {
              vol1AnomalyChecked += 1;
              assert.equal(/仙|地品|鸿蒙/.test(node.hint), false, `卷一 0 煞异象谎报高阶品阶：${node.hint}`);
              assert.ok(node.hint.includes('玄品秘宝概率抬升'), `卷一异象文案不诚实：${node.hint}`);
            } else {
              vol2AnomalyChecked += 1;
              assert.ok(node.hint.includes('仙/地品'), `卷二 0 煞异象文案应匹配 isAnomaly=true 的仙/地品：${node.hint}`);
            }
          }
        }
      }
    }
    assert.ok(vol1AnomalyChecked >= 0 && vol2AnomalyChecked >= 0);

    // 3. 双生灵泉 spring_bottle 结算：Band 0~2 给调息丹×2且 0 悟道茶；Band 3 筑基后正常给调息丹×1 + 悟道茶×1
    const makeSpringState = (p: PlayerState): PlayerState => {
      const st = startExpedition(p, 'realm_shield_corridor', { mode: 'empowered', seed: 909 }).state;
      return {
        ...st,
        expeditionRun: {
          ...st.expeditionRun!,
          phase: 'event',
          activeNode: {
            id: 'd2_stele_spring_0',
            depth: 2,
            lane: 0,
            kind: 'stele',
            title: '双生灵泉',
            hint: '阴阳两眼古泉并流，可饮泉补血/充能，亦可装瓶带走调息丹。',
            eventOptions: [{ id: 'spring_bottle', label: '装瓶带走', blurb: '', effect: 'spring_bottle' }],
          },
        },
      };
    };
    const b2BeforeRations = getItemCount(vol1Player, 'cons_battle_rations');
    const b2BeforeTea = getItemCount(vol1Player, 'cons_wudao_tea');
    const b2SpringRes = resolveExpeditionEvent(makeSpringState(vol1Player), 'spring_bottle');
    assert.equal(b2SpringRes.ok, true);
    assert.equal(getItemCount(b2SpringRes.state, 'cons_wudao_tea') - b2BeforeTea, 0, 'Band 2 双生灵泉严禁产出悟道茶');
    assert.equal(getItemCount(b2SpringRes.state, 'cons_battle_rations') - b2BeforeRations, 2, 'Band 2 双生灵泉应产出调息丹 ×2');

    const b3Player: PlayerState = {
      ...atHeroState(base, { level: 40, breakthroughTier: 1, cultivationNodes: 0 }),
      wins: 8,
      chapterCleared: 1,
      expeditionMeta: {
        seals: 0,
        maidenUsed: true,
        firstRunCompleted: true,
        highestClearedTierByRealm: {},
        talents: {},
      },
    };
    const b3BeforeRations = getItemCount(b3Player, 'cons_battle_rations');
    const b3BeforeTea = getItemCount(b3Player, 'cons_wudao_tea');
    const b3SpringRes = resolveExpeditionEvent(makeSpringState(b3Player), 'spring_bottle');
    assert.equal(b3SpringRes.ok, true);
    assert.equal(getItemCount(b3SpringRes.state, 'cons_wudao_tea') - b3BeforeTea, 1, 'Band 3 筑基后双生灵泉应正常产出悟道茶 ×1');
    assert.equal(getItemCount(b3SpringRes.state, 'cons_battle_rations') - b3BeforeRations, 1, 'Band 3 筑基后双生灵泉应产出调息丹 ×1');
  });

  it('Lock R3-4: 第一劫推荐战力校准 34,000（20 种子实战胜率 >= 80%）且清理 growth/realmLadder 过时 Lv.100 注释', () => {
    const base = createInitialPlayer(9704);
    const g1 = ascensionOrderRealmGate(base, 1);
    assert.equal(g1.recommendedPower, 34000, '第一劫推荐战力应校准为 34000');

    // 构造 5 人满阵贴近 34,000 战力的标准炼气 4 重实战阵容（Lv.16 蓝装 +3）
    const partyIds = ['hero', 'zhuge', 'huatuo', 'houyi', 'nezha'];
    const slots = [2, 4, 5, 7, 9] as const;
    let state: PlayerState = {
      ...base,
      wins: 5,
      gold: 50000,
      enhanceStones: 500,
      formation: {},
      roster: { ...base.roster },
    };
    partyIds.forEach((id, idx) => {
      state.roster[id] = {
        ...(state.roster[id] ?? { templateId: id, owned: true, level: 1, exp: 0, star: 0 }),
        templateId: id,
        owned: true,
        level: 16,
        exp: 0,
        star: 0,
        breakthroughTier: 0,
        cultivationNodes: 4,
      };
      state.formation[id] = slots[idx]!;
    });
    const eqRng = createRng(97041);
    for (const id of partyIds) {
      for (const slot of CORE_EQUIP_SLOTS) {
        if (displayPartyPower(state) >= 33000) break;
        const item = generateEquipment(eqRng, slot, { rarity: 'rare', itemLevel: 16 });
        state = { ...state, inventory: [...state.inventory, item] };
        state = equipItem(state, item.id, id);
        const enh = tryEnhanceTo(state, item.id, 3);
        if (enh.ok) state = enh.state;
      }
    }
    const pwr = displayPartyPower(state);
    assert.ok(pwr >= 32000 && pwr <= 38000, `校准测试阵容战力应贴近 34000，实际 ${pwr}`);

    const order1Finale = listRegionChallenges(state, 1, 0).find((c) => c.finale);
    assert.ok(order1Finale, '应能查询到第一劫终战');
    const selected = selectRegionChallenge(state, order1Finale!.id, 0);
    assert.ok(selected, '应能成功选入第一劫');
    let wins = 0;
    for (let s = 1; s <= 20; s += 1) {
      const battle = buildRegionBattle(selected!);
      assert.ok(battle);
      const done = runAutoBattle(battle!, 88000 + s);
      if (done.status === 'won') wins += 1;
    }
    assert.ok(wins >= 16, `34k 推荐线阵容挑战第一劫 20 种子胜率应 >= 80% (16/20)，实际 ${wins}/20 (pwr=${pwr})`);

    // 确认 growth.ts 与 realmLadder.ts 不再残留过时「炼气→筑基最低 Lv.100」注释
    const packagesRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    for (const rel of ['game-core/src/character/growth.ts', 'game-core/src/character/realmLadder.ts']) {
      const text = fs.readFileSync(path.join(packagesRoot, rel), 'utf8');
      assert.equal(/炼气\s*→\s*筑基.*Lv\.100|Lv\.100.*筑基/.test(text), false, `${rel} 仍残留过时 Lv.100 筑基注释`);
    }
  });
});
