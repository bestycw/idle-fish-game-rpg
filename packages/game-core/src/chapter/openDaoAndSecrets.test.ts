import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addSmuggledBlessing,
  artifactPowerSlotCount,
  awakenNatalArtifact,
  buildCausalGraph,
  buildPlayerParty,
  buildRegionBattle,
  cashOutMoyuGamble,
  challengeHeartDemon,
  chooseDaoBranch,
  claimStrippedDemonPart,
  createBattle,
  createInitialPlayer,
  daoFoundationSummary,
  detectActiveHiddenAspectDuos,
  detectHiddenArtifactRecipe,
  dispatchAvatarRoam,
  fightRogueAvatar,
  getGameProgression,
  getItemCount,
  getRealmGrade,
  grantHeavenlyTreasure,
  HEART_DEMON_DAILY_LIMIT,
  inspectLivingDemonCounter,
  listRegionChallenges,
  loadOrCreatePlayer,
  mountSoulAspect,
  normalizeNatalArtifact,
  performBossKeySilentAction,
  persistPlayer,
  prepareShadows,
  pushMoyuGamble,
  recordBossKeyStealth,
  resolveRegionChallengeWin,
  scaleChainValue,
  selectRegionChallenge,
  setActiveSmuggledBlessing,
  setCustomLawAtSlot,
  settleTribulationGrade,
  startExpedition,
  stokeKarmaHeat,
  unlockSoulAspect,
  unlockedLawSlotCount,
  useHeavenlyTreasure,
  type PlayerState,
  type SaveAdapter,
} from '../index.js';

function createMemoryAdapter(): SaveAdapter {
  let raw: string | null = null;
  return {
    load: () => (raw ? (JSON.parse(raw) as PlayerState) : null),
    save: (state) => {
      raw = JSON.stringify(state);
    },
    clear: () => {
      raw = null;
    },
  };
}

function withRealmTier(base: PlayerState, tier: number, level: number): PlayerState {
  return {
    ...base,
    roster: {
      ...base.roster,
      hero: { ...base.roster.hero!, level, breakthroughTier: tier },
    },
  };
}

describe('开放修仙外挂系统 × 六大隐藏天机秘闻', () => {
  it('破境择道四枝星盘：玩家可自由先选魔修道或法相道，前两枝成为主修并享跨系统特权', () => {
    let p = { ...withRealmTier(createInitialPlayer(901), 1, 40), wins: 2, chapterCleared: 1 };
    assert.equal(getGameProgression(p).availableBranchPoints, 1);

    // 玩家 A 选择先开【劫海魔修道】，不必排队等金丹！
    const pickDemon = chooseDaoBranch(p, 'demon');
    assert.equal(pickDemon.ok, true);
    p = pickDemon.state;
    const prog = getGameProgression(p);
    assert.equal(prog.features.karmaTribulation, true);
    assert.equal(prog.features.demonInfuse, true);
    assert.equal(prog.features.causalForge, false);
    assert.equal(p.twin?.hasTwin, true); // 自动赠种子防炼魔台空壳

    // 玩家 B 选择先开【因果阵道】为主修，立刻享 3 槽提前解锁！
    let p2 = { ...withRealmTier(createInitialPlayer(902), 1, 40), wins: 1, chapterCleared: 1 };
    p2 = chooseDaoBranch(p2, 'causal').state;
    assert.equal(unlockedLawSlotCount(p2), 3);
  });

  it('天劫雷纹 0~3 纹 → 凡/地/天品道基、0体力重渡补证升级，且天品撬开 4 段连携 125% 暴走', () => {
    let p = createInitialPlayer(903);
    const boss = listRegionChallenges(p, 1).find((c) => c.finale)!;

    // 0 雷纹首通 → 凡品道基
    const s0 = selectRegionChallenge(p, boss.id, 0)!;
    const w0 = resolveRegionChallengeWin(s0)!;
    p = w0.state;
    assert.equal(getRealmGrade(p, 1), 'mortal');
    assert.equal(daoFoundationSummary(p).maxChainDepth, 3);

    // 0 体力带 3 雷纹重渡旧劫补证 → 晋升天品无暇道基 + 4 段暴走！
    const s3 = selectRegionChallenge(p, boss.id, 3)!;
    assert.equal(s3.regionChallenge?.thunderMarks, 3);
    const w3 = resolveRegionChallengeWin(s3)!;
    p = w3.state;
    assert.equal(getRealmGrade(p, 1), 'heaven');
    const summary = daoFoundationSummary(p);
    assert.equal(summary.maxChainDepth, 4);
    assert.equal(summary.overdrive4, true);
    assert.equal(summary.hasOverclockSeal, true);
    assert.equal(scaleChainValue(100, 4, { overdrive4: true }), 125);
    assert.equal(scaleChainValue(100, 3, { noDecay: true }), 100);

    // 品阶只升不降
    const down = settleTribulationGrade(p, 1, 0);
    assert.equal(down.upgraded, false);
    assert.equal(getRealmGrade(down.state, 1), 'heaven');
  });

  it('隐秘②：沉睡的因果拓扑图自动点亮隐藏牌型（太极闭环 / 三脉贯通 / 天衣无缝）', () => {
    let p = { ...withRealmTier(createInitialPlayer(904), 2, 120), wins: 4, chapterCleared: 4 };
    p = setCustomLawAtSlot(p, 0, { cause: 'on_ally_shield_break', effect: 'summon_shade', modifier: 'none' }).state;
    p = setCustomLawAtSlot(p, 1, { cause: 'on_shadow_vanish', effect: 'grant_shield', modifier: 'none' }).state;
    const graph = buildCausalGraph(p);
    assert.equal(graph.hasClosedLoop, true);
    assert.ok(graph.topologyHands.includes('taiji_loop'));
  });

  it('活体心魔盗版反演玩家因果图 + 斩魔后三选一剥离魔化破格零件并可装配进《道藏》', () => {
    let p = { ...createInitialPlayer(905), wins: 5, chapterCleared: 2 };
    p = setCustomLawAtSlot(p, 0, { cause: 'on_crit', effect: 'apply_bleed', modifier: 'cross' }).state;
    const counter = inspectLivingDemonCounter(p);
    assert.equal(counter.id, 'blood_feast');

    // 拉满劫气挑战活体心魔，找到必胜种子验证剥离闭环
    for (let i = 0; i < 4; i += 1) p = stokeKarmaHeat(p).state;
    let wonRes = challengeHeartDemon(p, { seed: 101 });
    for (let seed = 102; seed < 120 && !wonRes.won; seed += 1) {
      let retryP = p;
      for (let i = 0; i < 4; i += 1) retryP = stokeKarmaHeat(retryP).state;
      wonRes = challengeHeartDemon(retryP, { seed });
    }
    assert.equal(wonRes.won, true);
    assert.ok((wonRes.state.karma?.pendingStripChoices?.length ?? 0) === 3);

    const claimed = claimStrippedDemonPart(wonRes.state, 'cause_enemy_surge');
    assert.equal(claimed.ok, true);
    assert.ok(claimed.state.karma?.strippedParts?.includes('cause_enemy_surge'));

    const slotted = setCustomLawAtSlot(claimed.state, 1, {
      cause: 'on_enemy_surge',
      effect: 'strike_spirit',
      modifier: 'none',
    });
    assert.equal(slotted.ok, true);
  });

  it('隐秘① + 带薪摸鱼赌局：假文档静默热区日限 3 次 + 暗度陈仓蓄盾 + 连押见好就收', () => {
    // 洞府初开（Act 2+ / 筑基境）开放带薪摸鱼连押加码赌局
    let p = { ...withRealmTier(createInitialPlayer(906), 1, 40), wins: 1, chapterCleared: 1 };
    const now = Date.UTC(2026, 4, 15, 10, 0, 0);

    // 1. 带薪摸鱼赌局连押 1 → 2 → 见好就收 ×1.8
    const r1 = pushMoyuGamble(p, now);
    assert.equal(r1.ok, true);
    assert.equal(r1.state.idleDojo?.gambleStreak, 1);
    const r2 = pushMoyuGamble(r1.state, now);
    assert.equal(r2.ok, true);
    assert.equal(r2.state.idleDojo?.gambleStreak, 2);
    const cashed = cashOutMoyuGamble(r2.state, now);
    assert.equal(cashed.ok, true);
    assert.equal(cashed.state.idleDojo?.gambleStreak ?? 0, 0);
    assert.ok(getItemCount(cashed.state, 'exp_pill_1') >= 1);

    // 2. 老板键暗度陈仓（≥20秒）与假文档 3 次静默热区日限
    const stealth = recordBossKeyStealth(cashed.state, 35);
    assert.equal(stealth.triggered, true);
    assert.equal(stealth.state.daoOpen?.bossKeyBuffReady, true);
    assert.ok(stealth.state.daoOpen?.discoveredSecrets.includes('secret_boss_key_stealth'));

    let cur = stealth.state;
    assert.equal(performBossKeySilentAction(cur, 'cultivate', now).ok, true);
    cur = performBossKeySilentAction(cur, 'cultivate', now).state;
    cur = performBossKeySilentAction(cur, 'pacify', now).state;
    cur = performBossKeySilentAction(cur, 'seal', now).state;
    assert.equal(performBossKeySilentAction(cur, 'cultivate', now).ok, false); // 第4次被日限拦住
  });

  it('隐秘③：本命法宝极偏食谱与混沌绝衡食谱精准触发', () => {
    assert.equal(detectHiddenArtifactRecipe({ feng: 160, gang: 20, ling: 20, sha: 20 }), 'extremist');
    assert.equal(detectHiddenArtifactRecipe({ feng: 90, gang: 88, ling: 85, sha: 86 }), 'chaos_balance');
    assert.equal(detectHiddenArtifactRecipe({ feng: 50, gang: 40, ling: 30, sha: 20 }), null);
  });

  it('隐秘⑤：元婴出窍云游走私肉鸽神物 + 叛逃突袭 + 0体力擒逆徒证【斩三尸】', () => {
    let p: PlayerState = {
      ...createInitialPlayer(907),
      chapterCleared: 5,
      expeditionMeta: { seals: 0, highestClearedTierByRealm: { realm_shield_corridor: 0 }, talents: {} },
    };
    p = awakenNatalArtifact(p, 'hero', '青竹剑').state;

    // 正常云游走私 1 枚肉鸽神物
    const roam = dispatchAvatarRoam(p, {
      realmId: 'realm_shield_corridor',
      form: 'mirror',
      seed: 12345,
      forceRogue: false,
    });
    assert.equal(roam.ok, true);
    if (!roam.rogueTriggered) {
      assert.ok((roam.state.daoOpen?.smuggledBlessings?.length ?? 0) >= 1);
    }

    // 触发叛逃 → 0 体力擒逆徒
    const rogue = dispatchAvatarRoam(p, {
      realmId: 'realm_shield_corridor',
      form: 'mirror',
      seed: 54321,
      forceRogue: true,
    });
    assert.equal(rogue.ok, true);
    assert.equal(rogue.rogueTriggered, true);
    assert.ok(rogue.state.daoOpen?.rogueAvatar);

    let caught = fightRogueAvatar(rogue.state, { seed: 7 });
    for (let s = 8; s < 30 && !caught.won; s += 1) {
      caught = fightRogueAvatar(rogue.state, { seed: s });
    }
    assert.equal(caught.won, true);
    assert.equal(caught.state.daoOpen?.rogueAvatar, undefined);
    assert.ok(caught.state.daoOpen?.discoveredSecrets.includes('secret_rogue_avatar'));
  });

  it('隐秘⑥：华夏名宿宿命暗线（李白+越女）开战自动显圣并完整跨存盘持久化', () => {
    let p = createInitialPlayer(908);
    const deployed = Object.keys(p.formation);
    assert.ok(deployed.length >= 2);
    p = unlockSoulAspect(p, 'aspect_libai').state;
    p = unlockSoulAspect(p, 'aspect_yuenv').state;
    p = mountSoulAspect(p, deployed[0]!, 'aspect_libai').state;
    p = mountSoulAspect(p, deployed[1]!, 'aspect_yuenv').state;
    p = addSmuggledBlessing(p, 'blessing_chain_no_decay');

    const party = buildPlayerParty(p);
    assert.equal(detectActiveHiddenAspectDuos(p, party)[0]?.id, 'duo_qinglian');

    const battle = createBattle(party, 908, 0);
    prepareShadows(p, battle);
    assert.ok(battle.log.some((l) => l.includes('青莲越剑')));

    // 验证元婴走私神物严格限定在破劫主战（regionChallenge.finale）中注入，普通战不会误消耗
    const boss1 = listRegionChallenges(p, 1).find((c) => c.finale)!;
    const prepped = selectRegionChallenge(setActiveSmuggledBlessing(p, 'blessing_chain_no_decay'), boss1.id, 1)!;
    const tribBattle = buildRegionBattle(prepped);
    assert.ok(tribBattle);
    assert.ok(tribBattle.log.some((l) => l.includes('元婴神物显灵')));
    assert.ok(tribBattle.log.some((l) => l.includes('青莲越剑')));

    // 验证存盘读档 100% 完整保留新字段
    const adapter = createMemoryAdapter();
    p = { ...withRealmTier(p, 1, 40), chapterCleared: 1 };
    p = chooseDaoBranch(p, 'causal').state;
    p = settleTribulationGrade(p, 1, 3).state;
    persistPlayer(adapter, p);
    const reloaded = loadOrCreatePlayer(adapter);
    assert.ok(reloaded.daoOpen?.chosenBranches.includes('causal'));
    assert.equal(getRealmGrade(reloaded, 1), 'heaven');
    assert.ok(reloaded.daoOpen?.smuggledBlessings?.includes('blessing_chain_no_decay'));
  });

  it('审查回归：选劫海魔修道绝不误占器道主修槽、早开双神通读档不抹槽、心魔每日全额上限与双界推轴生效', () => {
    // 1. 新档筑基先选【劫海魔修道】获赠炼魔种子，破入开光（或渡第三劫）后稳拿完整第 2 枚道果（绝不被 twin.hasTwin 劫持为 artifact！）
    let p = { ...withRealmTier(createInitialPlayer(911), 1, 40), wins: 2, chapterCleared: 1 };
    p = chooseDaoBranch(p, 'demon').state;
    assert.deepEqual(getGameProgression(p).chosenBranches, ['demon']);
    p = { ...withRealmTier(p, 2, 120), chapterCleared: 3 };
    assert.equal(getGameProgression(p).availableBranchPoints, 1);

    // 2. 全职业 Lv.1 本命法宝立开 1 槽（确保第 9 步祭炼首颗血煞魔珠立即可装生效），主修【本命器道】再提前 +1 槽直开双神通！
    let pArt = { ...withRealmTier(createInitialPlayer(912), 1, 40), wins: 2, chapterCleared: 1 };
    pArt = chooseDaoBranch(pArt, 'artifact').state;
    pArt = awakenNatalArtifact(pArt, 'hero', '青莲鼎').state;
    assert.equal(artifactPowerSlotCount(1, pArt), 2);
    assert.equal(artifactPowerSlotCount(10, pArt), 2);
    pArt = { ...pArt, natalArtifact: { ...pArt.natalArtifact!, level: 10 } };
    pArt = grantHeavenlyTreasure(pArt, 'treasure_taiyi_gold', 1);
    pArt = grantHeavenlyTreasure(pArt, 'treasure_crimson_heart', 1);
    pArt = useHeavenlyTreasure(pArt, 'treasure_taiyi_gold', 'infuse_artifact').state;
    pArt = useHeavenlyTreasure(pArt, 'treasure_crimson_heart', 'infuse_artifact').state;
    assert.equal(pArt.natalArtifact?.equippedPowers.length, 2);
    assert.equal(normalizeNatalArtifact(pArt.natalArtifact)?.equippedPowers.length, 2);

    // 3. 摸鱼赌局推进双界现实轴（不再永远静止在未初始化态）
    const g1 = pushMoyuGamble({ ...createInitialPlayer(913), chapterCleared: 1 }, Date.UTC(2026, 4, 20));
    const cashed = cashOutMoyuGamble(g1.state, Date.UTC(2026, 4, 20));
    const axes = cashed.state.narrative?.parallelWorldAxes;
    assert.ok(axes && (axes.grit > 28 || axes.officeGrind !== 52));

    // 4. 活体心魔全额赏金受每日上限约束（第 4 次仍可清劫气但不重复印钞）
    let pDemon = { ...createInitialPlayer(914), wins: 5, chapterCleared: 2 };
    for (let run = 0; run <= HEART_DEMON_DAILY_LIMIT; run += 1) {
      for (let i = 0; i < 4; i += 1) pDemon = stokeKarmaHeat(pDemon).state;
      let res = challengeHeartDemon(pDemon, { seed: 500 + run * 20 });
      for (let s = 1; s < 25 && !res.won; s += 1) {
        let retryP = pDemon;
        for (let i = 0; i < 4; i += 1) retryP = stokeKarmaHeat(retryP).state;
        res = challengeHeartDemon(retryP, { seed: 500 + run * 20 + s });
      }
      assert.equal(res.won, true);
      if (run < HEART_DEMON_DAILY_LIMIT) {
        assert.ok(res.treasureId, `第 ${run + 1} 次应给全额奇珍`);
      } else {
        assert.equal(res.treasureId, undefined, '超过每日全额上限后不再重复印钞');
      }
      pDemon = res.state;
    }
  });

  it('新手首探心流节奏：免体力满额 + 开局自动赐福直奔首战 + 秘境途中不乱跳 Act 2 + 归卷后分浪解锁', () => {
    const p = createInitialPlayer(909);
    const maiden = startExpedition(p, 'realm_shield_corridor', { maidenRun: true, seed: 99 });
    assert.equal(maiden.ok, true);
    assert.equal(maiden.state.stamina, p.stamina); // 免扣 10 体力
    assert.equal(maiden.state.expeditionRun?.mode, 'empowered'); // 却享满额修为/经验丹/经验收益
    assert.equal(maiden.state.expeditionRun?.phase, 'choosing'); // 免三选一墙，自动赐福直奔第 1 战
    assert.equal(maiden.state.expeditionRun?.blessings.length, 1);
    assert.equal(maiden.state.expeditionRun?.currentChoices.length, 1);
    assert.equal(maiden.state.expeditionRun?.currentChoices[0]?.kind, 'skirmish');

    // 推进到第 2 层中途仍保持 Act 1，绝不在秘境行进中弹窗打断玩家
    const midRun: PlayerState = {
      ...maiden.state,
      expeditionRun: { ...maiden.state.expeditionRun!, depth: 2, phase: 'choosing' },
    };
    assert.equal(getGameProgression(midRun).act, 1);

    // 真正完成首趟秘境归卷后进入 Stage 1（先开摸鱼道场 + 装备强化 + 核心寻访，法宝与坊市待炼气6层/Lv.5或再探1趟展开）
    const finished: PlayerState = {
      ...maiden.state,
      expeditionRun: { ...maiden.state.expeditionRun!, phase: 'finished', outcome: 'cleared' },
    };
    const prog2a = getGameProgression(finished);
    assert.equal(prog2a.act, 2);
    assert.equal(prog2a.features.idleDojo, true);
    assert.equal(prog2a.features.gearEnhance, true);
    assert.equal(prog2a.features.gearForge, false);
    assert.equal(prog2a.features.natalArtifact, false);
    assert.equal(prog2a.features.caveMarket, false);

    // 即便首趟秘境选择撤离并收卷清空 expeditionRun，凭结算所获悟道印仍稳健迈入 Act 2（绝不在探索中提前弹窗，收卷后不丢进度）
    const retreatedClearedRun: PlayerState = {
      ...p,
      expeditionMeta: { seals: 2, highestClearedTierByRealm: {}, talents: {} },
    };
    assert.equal(getGameProgression(retreatedClearedRun).act, 2);

    // 升至 Lv.20 进入 Band 2：先展开初阶坊市与破劫飞升，本命法宝与秘境灵枢留待渡过第一劫（Band 3）解封
    const atLv20: PlayerState = {
      ...finished,
      roster: {
        ...finished.roster,
        hero: { ...finished.roster.hero!, level: 20 },
      },
    };
    assert.equal(getGameProgression(atLv20).features.caveMarket, true);
    assert.equal(getGameProgression(atLv20).features.ascension, true);
    assert.equal(getGameProgression(atLv20).features.natalArtifact, false);
    assert.equal(getGameProgression(atLv20).features.expeditionTalents, false);

    // 破入筑基境（Lv.40 · tier=1）进入 Band 3：解封本命法宝与秘境灵枢（炼气期渡第一劫不提前引爆！）
    const afterOrder1Qi: PlayerState = { ...atLv20, chapterCleared: 1 };
    assert.equal(getGameProgression(afterOrder1Qi).features.natalArtifact, false);
    assert.equal(getGameProgression(afterOrder1Qi).features.expeditionTalents, false);

    const afterZhuji: PlayerState = withRealmTier(afterOrder1Qi, 1, 40);
    assert.equal(getGameProgression(afterZhuji).features.natalArtifact, true);
    assert.equal(getGameProgression(afterZhuji).features.expeditionTalents, true);
    const afterArtifact = awakenNatalArtifact(afterZhuji, 'hero', '青锋').state;
    assert.equal(getGameProgression(afterArtifact).features.caveMarket, true);
    assert.equal(getGameProgression(afterArtifact).features.expeditionTalents, true);
  });
});
