import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canDispatchAvatar,
  canUseMoyuGamble,
  chooseDaoBranch,
  createInitialPlayer,
  effectiveDojoCapHours,
  getCaveMarketStock,
  getCultivationMetrics,
  getGameProgression,
  getIdleDojoView,
  getNoviceGuideView,
  isGuideTargetUnlocked,
  loadOrCreatePlayer,
  pushMoyuGamble,
  startExpedition,
  unlockSoulAspect,
  type PlayerState,
  type SaveAdapter,
} from '../index.js';

function createEmptyMemoryAdapter(): SaveAdapter {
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

function withCompanionGrowth(
  base: PlayerState,
  patch: { level?: number; breakthroughTier?: number; cultivationNodes?: number },
): PlayerState {
  const companionId = Object.keys(base.roster).find((id) => id !== 'hero' && base.roster[id]?.owned);
  assert.ok(companionId, 'initial player should have an owned companion');
  return {
    ...base,
    roster: {
      ...base.roster,
      [companionId]: {
        ...base.roster[companionId]!,
        ...patch,
      },
    },
  };
}

describe('红队回归：境界 × 等级渐进解锁引擎、防软锁与防白嫖', () => {
  it('防软锁（全队最高口径）：主角保持 Lv.1 炼气0层，只喂高品道友仍正常解锁各阶境界与功能', () => {
    const base = createInitialPlayer(1001);
    assert.equal(getGameProgression(base).act, 1);

    // 仅将道友喂到炼气 3 层 → 开启 Stage 1（洞府摸鱼道场 + 强化 + 核心寻访）
    const pStage1 = withCompanionGrowth(base, { cultivationNodes: 3 });
    assert.equal(getCultivationMetrics(pStage1).maxSteps, 3);
    const prog1 = getGameProgression(pStage1);
    assert.equal(prog1.act, 2);
    assert.equal(prog1.features.idleDojo, true);
    assert.equal(prog1.features.gearEnhance, true);
    assert.equal(prog1.features.natalArtifact, false);

    // 仅将道友喂到 Lv.5 → 开启 Stage 2（本命法宝 + 坊市 + 秘境灵枢 + 破劫飞升）
    const pStage2 = withCompanionGrowth(base, { level: 5 });
    const prog2 = getGameProgression(pStage2);
    assert.equal(prog2.features.natalArtifact, true);
    assert.equal(prog2.features.caveMarket, true);
    assert.equal(prog2.features.ascension, true);
    assert.equal(prog2.features.tower, false);

    // 仅将道友突破至元婴（tier 5）→ 开放元婴云游
    const pYuanYing = withCompanionGrowth(base, { breakthroughTier: 5 });
    const prog5 = getGameProgression(pYuanYing);
    assert.equal(prog5.features.avatarRoam, true);
    assert.equal(prog5.features.idleDojoCap24h, true);
    assert.equal(prog5.features.marketDoubleTreasure, true);
  });

  it('纵向境界阶梯全链验证（炼气→筑基→开光→辟谷→金丹→元婴→化神），且纯修炼不误跳 Act 3', () => {
    const base = createInitialPlayer(1002);

    // 筑基境（tier 1，chapterCleared 仍为 0）→ 开启定向锻造、修炼塔、摸鱼赌局、丹窟与落鸦，但 act 严守 2！
    const zhuji = withCompanionGrowth(base, { breakthroughTier: 1 });
    const pZhuji = getGameProgression(zhuji);
    assert.equal(pZhuji.act, 2, '未渡首重天劫或未择枝时绝不可误跳 Act 3');
    assert.equal(pZhuji.features.gearForge, true);
    assert.equal(pZhuji.features.tower, true);
    assert.equal(pZhuji.features.dungeonsTower, false);
    assert.equal(pZhuji.features.moyuGamble, true);
    assert.equal(pZhuji.features.gearWash, false);
    assert.equal(pZhuji.features.ascensionThunderMarks, false);
    assert.deepEqual(pZhuji.unlockedRealmIds, [
      'realm_shield_corridor',
      'realm_oil_cavern',
      'realm_raven_cliff',
    ]);

    // 开光境（tier 2）→ 开启词缀洗练、祈愿、雷纹渡劫、古陵与幻界
    const kaiguang = withCompanionGrowth(base, { breakthroughTier: 2 });
    const pKaiguang = getGameProgression(kaiguang);
    assert.equal(pKaiguang.features.gearWash, true);
    assert.equal(pKaiguang.features.expeditionPrayer, true);
    assert.equal(pKaiguang.features.ascensionThunderMarks, true);
    assert.deepEqual(pKaiguang.unlockedRealmIds, [
      'realm_shield_corridor',
      'realm_oil_cavern',
      'realm_raven_cliff',
      'realm_blood_tomb',
      'realm_mirror_realm',
    ]);

    // 辟谷境（tier 3）→ 摸鱼道场离线蓄满上限由 12h 扩至 24h
    assert.equal(effectiveDojoCapHours(kaiguang), 12);
    const bigu = withCompanionGrowth(base, { breakthroughTier: 3 });
    assert.equal(effectiveDojoCapHours(bigu), 24);
    assert.equal(getIdleDojoView(bigu).capHours, 24);

    // 金丹境（tier 4）→ 坊市开启双奇珍黑货席位
    const jindan = withCompanionGrowth(base, { breakthroughTier: 4 });
    const jindanOffers = getCaveMarketStock(jindan, Date.UTC(2026, 6, 1)).offers;
    assert.ok(jindanOffers.filter((o) => o.kind === 'treasure').length >= 2);

    // 元婴境（tier 5）→ 通关卷 1 后允许遣元婴云游；炼气期即便通关卷 1 仍被拦住
    const qiClearedRealm: PlayerState = {
      ...base,
      expeditionMeta: { seals: 10, highestClearedTierByRealm: { realm_shield_corridor: 0 }, talents: {} },
    };
    assert.equal(canDispatchAvatar(qiClearedRealm, 'realm_shield_corridor'), false);
    const yuanyingCleared = withCompanionGrowth(qiClearedRealm, { breakthroughTier: 5 });
    assert.equal(canDispatchAvatar(yuanyingCleared, 'realm_shield_corridor'), true);

    // 化神境（tier 6）→ 开放万法归墟
    const huashen = withCompanionGrowth(base, { breakthroughTier: 6 });
    assert.ok(getGameProgression(huashen).unlockedRealmIds.includes('realm_void_abyss'));
  });

  it('首趟秘境中途强制冻结 Act 1，避免战斗/探索中途弹窗打断', () => {
    const p = createInitialPlayer(1003);
    const started = startExpedition(p, 'realm_shield_corridor', { maidenRun: true, seed: 77 });
    assert.equal(started.ok, true);
    const midRun: PlayerState = {
      ...started.state,
      wins: 1, // 即便中途产生胜场，未归卷前也绝不打破 Act 1 冻结
      expeditionRun: { ...started.state.expeditionRun!, depth: 3, phase: 'choosing' },
    };
    assert.equal(getGameProgression(midRun).act, 1);
    assert.equal(getGameProgression(midRun).tabs.workshop, false);
  });

  it('老档无损继承：未初始化 daoOpen 但已有名宿法相的老档首次择选阵道后，法相绝不被锁回', () => {
    let legacy: PlayerState = { ...createInitialPlayer(1004), chapterCleared: 2 };
    legacy = unlockSoulAspect(legacy, 'aspect_libai').state;
    assert.equal(legacy.daoOpen, undefined);
    assert.equal(getGameProgression(legacy).features.soulAspects, true);

    const pick = chooseDaoBranch(legacy, 'causal');
    assert.equal(pick.ok, true);
    const afterProg = getGameProgression(pick.state);
    assert.equal(afterProg.features.causalForge, true);
    assert.equal(afterProg.features.soulAspects, true, '老档既有名宿法相系统绝不可因首次择道被锁回');
  });

  it('新档 loadOrCreatePlayer 默认初始化 daoOpen，保证择道槽纯净', () => {
    const adapter = createEmptyMemoryAdapter();
    const fresh = loadOrCreatePlayer(adapter);
    assert.deepEqual(fresh.daoOpen, {
      chosenBranches: [],
      earlyUnlocks: [],
      discoveredSecrets: [],
    });
  });

  it('仙途引路可达性不变量：从开局到全通关，每一步激活态的直达目标 100% 已解锁', () => {
    const snapshots: PlayerState[] = [
      createInitialPlayer(1005),
      { ...createInitialPlayer(1005), wins: 1 },
      { ...createInitialPlayer(1005), wins: 1, onboardingClaims: ['guide_4_expedition'] },
      { ...createInitialPlayer(1005), wins: 1, onboardingClaims: ['guide_4_expedition', 'guide_3_grow'] },
      { ...createInitialPlayer(1005), wins: 1, onboardingClaims: ['guide_4_expedition', 'guide_3_grow', 'guide_1_dojo'] },
      {
        ...withCompanionGrowth(createInitialPlayer(1005), { cultivationNodes: 6 }),
        wins: 1,
        onboardingClaims: ['guide_4_expedition', 'guide_3_grow', 'guide_1_dojo'],
      },
      {
        ...withCompanionGrowth(createInitialPlayer(1005), { cultivationNodes: 6 }),
        wins: 2,
        onboardingClaims: ['guide_4_expedition', 'guide_3_grow', 'guide_1_dojo', 'guide_2_artifact'],
      },
      {
        ...createInitialPlayer(1005),
        wins: 2,
        chapterCleared: 1,
        onboardingClaims: ['guide_4_expedition', 'guide_3_grow', 'guide_1_dojo', 'guide_2_artifact', 'guide_7_ascension'],
      },
    ];
    for (const snap of snapshots) {
      const prog = getGameProgression(snap);
      const guide = getNoviceGuideView(snap);
      if (guide.currentStep) {
        assert.equal(
          isGuideTargetUnlocked(prog, guide.currentStep.target),
          true,
          `步骤 ${guide.currentStep.id} 的目标 ${guide.currentStep.target} 必须已解锁`,
        );
      }
    }
  });

  it('防白嫖回归：炼气期 pushMoyuGamble 自动回落安全摸鱼（零劫气零连押）', () => {
    const p = createInitialPlayer(1006);
    assert.equal(canUseMoyuGamble(p), false);
    const res = pushMoyuGamble(p, Date.UTC(2026, 6, 2, 10, 0, 0));
    assert.equal(res.ok, true);
    assert.equal(res.state.idleDojo?.gambleStreak ?? 0, 0);
    assert.equal(res.state.karma?.heat ?? 0, 0);
  });
});
