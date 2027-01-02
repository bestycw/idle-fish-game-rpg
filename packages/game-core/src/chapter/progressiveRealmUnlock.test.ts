import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canDispatchAvatar,
  canUseMoyuGamble,
  canWearEquipment,
  cancelUntouchedExpedition,
  checkOverLevelSecrets,
  chooseDaoBranch,
  chooseExpeditionNode,
  clearFinishedExpedition,
  createInitialPlayer,
  cultivationNodeMinLevel,
  decideExpeditionRetreat,
  deriveGrowthStats,
  effectiveDojoCapHours,
  getCaveMarketStock,
  getCultivationMetrics,
  getGameProgression,
  getIdleDojoView,
  getNoviceGuideView,
  getProgress,
  getTemplate,
  grantCharacterExpAndLevel,
  grantCurrency,
  isGuideTargetUnlocked,
  isMaidenExpeditionEligible,
  levelUpWithExpPills,
  loadOrCreatePlayer,
  maxUnlockedCultivationNodes,
  minBreakthroughLevel,
  overLevelCount,
  overLevelFoundationGain,
  overLevelThunderRelief,
  pickExpeditionBlessing,
  pushMoyuGamble,
  startExpedition,
  tryBreakthrough,
  tryCultivateNode,
  unlockSoulAspect,
  type Equipment,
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

    // 仅将道友喂到 Lv.10（炼气 3 重启脉线）→ 开启 Stage 1（洞府摸鱼道场 + 强化 + 核心寻访）
    const pStage1 = withCompanionGrowth(base, { level: 10, cultivationNodes: 3 });
    assert.equal(getCultivationMetrics(pStage1).maxSteps, 3);
    assert.equal(getCultivationMetrics(pStage1).maxLevel, 10);
    const prog1 = getGameProgression(pStage1);
    assert.equal(prog1.act, 2);
    assert.equal(prog1.features.idleDojo, true);
    assert.equal(prog1.features.gearEnhance, true);
    assert.equal(prog1.features.natalArtifact, false);

    // 仅将道友喂到 Lv.20 → 开启 Band 2（初阶坊市 + 破劫飞升；本命法宝/修炼塔留待 Band 3）
    const pStage2 = withCompanionGrowth(base, { level: 20 });
    const prog2 = getGameProgression(pStage2);
    assert.equal(prog2.features.caveMarket, true);
    assert.equal(prog2.features.ascension, true);
    assert.equal(prog2.features.natalArtifact, false);
    assert.equal(prog2.features.tower, false);

    // 仅将道友突破至元婴（tier 5）→ 开放元婴云游
    const pYuanYing = withCompanionGrowth(base, { breakthroughTier: 5 });
    const prog5 = getGameProgression(pYuanYing);
    assert.equal(prog5.features.avatarRoam, true);
    assert.equal(prog5.features.idleDojoCap24h, true);
    assert.equal(prog5.features.marketDoubleTreasure, true);
  });

  it('纵向境界阶梯全链验证（炼气→筑基→开光→辟谷→金丹→元婴→化神），筑基正式启 Act 3 择道高潮', () => {
    const base = createInitialPlayer(1002);

    // 筑基境（tier 1，Band 3）→ 正式步入 Act 3 筑基择道，开启本命法宝、定向锻造、修炼塔、摸鱼赌局与卷二油火丹窟
    const zhuji = withCompanionGrowth(base, { breakthroughTier: 1 });
    const pZhuji = getGameProgression(zhuji);
    assert.equal(pZhuji.act, 3, '破入筑基境即进入 Act 3 筑基择道高潮');
    assert.equal(pZhuji.features.natalArtifact, true);
    assert.equal(pZhuji.features.gearForge, true);
    assert.equal(pZhuji.features.tower, true);
    assert.equal(pZhuji.features.dungeonsTower, false);
    assert.equal(pZhuji.features.moyuGamble, true);
    assert.equal(pZhuji.features.gearWash, false);
    assert.equal(pZhuji.features.ascensionThunderMarks, false);
    assert.deepEqual(pZhuji.unlockedRealmIds, [
      'realm_shield_corridor',
      'realm_oil_cavern',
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
    let legacy: PlayerState = { ...withCompanionGrowth(createInitialPlayer(1004), { breakthroughTier: 2, level: 120 }), chapterCleared: 3 };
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
      { ...createInitialPlayer(1005), wins: 1, onboardingClaims: ['guide_4_expedition', 'guide_3_grow', 'guide_gacha_recruit'] },
      { ...createInitialPlayer(1005), wins: 1, onboardingClaims: ['guide_4_expedition', 'guide_3_grow', 'guide_gacha_recruit', 'guide_1_dojo'] },
      {
        ...withCompanionGrowth(createInitialPlayer(1005), { level: 20 }),
        wins: 1,
        onboardingClaims: ['guide_4_expedition', 'guide_3_grow', 'guide_gacha_recruit', 'guide_1_dojo'],
      },
      {
        ...withCompanionGrowth(createInitialPlayer(1005), { level: 20 }),
        wins: 2,
        chapterCleared: 1,
        onboardingClaims: ['guide_4_expedition', 'guide_3_grow', 'guide_gacha_recruit', 'guide_1_dojo', 'guide_7_ascension'],
      },
      {
        ...createInitialPlayer(1005),
        wins: 2,
        chapterCleared: 1,
        onboardingClaims: ['guide_4_expedition', 'guide_3_grow', 'guide_gacha_recruit', 'guide_1_dojo', 'guide_7_ascension', 'guide_2_artifact'],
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

  it('V26 A2 回归：Act 1 洞府未启前 pushMoyuGamble 安全回落，Act 2 洞府初开立即可连押加码', () => {
    const act1 = createInitialPlayer(1006);
    assert.equal(canUseMoyuGamble(act1), false);
    const res1 = pushMoyuGamble(act1, Date.UTC(2026, 6, 2, 10, 0, 0));
    assert.equal(res1.ok, true);
    assert.equal(res1.state.idleDojo?.gambleStreak ?? 0, 0);
    // Act 2（首探结束洞府初开）立即可连押加码，与按钮文案 100% 一致
    const act2 = { ...act1, wins: 1 };
    assert.equal(canUseMoyuGamble(act2), true);
    const res2 = pushMoyuGamble(act2, Date.UTC(2026, 6, 2, 10, 0, 0));
    assert.equal(res2.ok, true);
    assert.equal(res2.state.idleDojo?.gambleStreak, 1);
  });

  it('千级破境门槛 + 压境夯基单调更强不变量（Lv.39 拦截、Lv.40 筑基可破、Lv.190 破境保等级且凝底蕴不倒退）', () => {
    let p = grantCurrency(createInitialPlayer(2001), 'xiuwei', 5000);
    // Lv.39（即便手动 10 脉）未达筑基门槛 Lv.40，破境必被拦截
    const lv39: PlayerState = {
      ...p,
      roster: {
        ...p.roster,
        hero: { ...p.roster.hero!, level: 39, cultivationNodes: 10, breakthroughTier: 0 },
      },
    };
    assert.equal(minBreakthroughLevel(0), 40);
    assert.equal(tryBreakthrough(lv39, 'hero').ok, false);

    // 压境至 炼气 Lv.190 再破筑基：保留 Lv.190、写入永久 foundationPct、且战力严格递增
    const lv190: PlayerState = {
      ...p,
      roster: {
        ...p.roster,
        hero: { ...p.roster.hero!, level: 190, cultivationNodes: 10, breakthroughTier: 0 },
      },
    };
    const heroTpl = getTemplate('hero')!;
    const beforeStats = deriveGrowthStats(heroTpl, getProgress(lv190, 'hero'));
    const bt = tryBreakthrough(lv190, 'hero');
    assert.equal(bt.ok, true);
    if (bt.ok) {
      const afterHero = getProgress(bt.state, 'hero');
      assert.equal(afterHero.breakthroughTier, 1);
      assert.equal(afterHero.level, 190, '压境破境后必须保留已修等级');
      assert.equal(overLevelCount(190, 0), 150);
      const expectedGain = overLevelFoundationGain(190, 0);
      assert.ok(expectedGain > 0 && expectedGain <= 0.035);
      assert.equal(afterHero.foundationPct, expectedGain);
      const afterStats = deriveGrowthStats(heroTpl, afterHero);
      assert.ok(afterStats.atk > beforeStats.atk, '破境后攻击必须单调增强');
      assert.ok(afterStats.maxHp > beforeStats.maxHp, '破境后生命必须单调增强');
    }
  });

  it('无限升级 + 1-① 道脉共鸣 + 流派 1 双节拍阶梯启脉 + 炼气极境秘闻与雷劫减压', () => {
    let p = grantCurrency(createInitialPlayer(2002), 'xiuwei', 2000);
    // 连续注灵直接突破 Lv.40 达到 炼气 Lv.220+（绝不封顶！）
    const leveled = grantCharacterExpAndLevel(p, 'hero', 1_300_000);
    p = checkOverLevelSecrets(leveled.state);
    const hero = getProgress(p, 'hero');
    assert.ok(hero.level >= 220, `无限升级应突破 Lv.220，实际 Lv.${hero.level}`);
    assert.equal(hero.breakthroughTier, 0);
    // 流派 1：升级解锁全部 10 重启脉资格，但必须通过周天吐纳消耗修为逐一点亮（不会白送）
    assert.equal(hero.cultivationNodes, 0);
    assert.equal(maxUnlockedCultivationNodes(hero.level, 0), 10);
    assert.equal(cultivationNodeMinLevel(0, 0), 1);
    assert.equal(cultivationNodeMinLevel(0, 1), 3);
    assert.equal(cultivationNodeMinLevel(0, 2), 6);
    assert.equal(cultivationNodeMinLevel(0, 3), 10);
    assert.equal(cultivationNodeMinLevel(0, 9), 38);
    for (let i = 0; i < 10; i += 1) {
      const r = tryCultivateNode(p, 'hero');
      assert.equal(r.ok, true, r.message);
      if (r.ok) p = r.state;
    }
    assert.equal(getProgress(p, 'hero').cultivationNodes, 10);

    // 1-① 道脉共鸣：已拥有道友自动同步主角等级
    const companionId = Object.keys(p.roster).find((id) => id !== 'hero' && p.roster[id]?.owned)!;
    assert.equal(getProgress(p, companionId).level, hero.level);

    // 炼气 Lv.200+ 自动触发《天机秘闻录》secret_qi_monster，并享雷纹减压
    assert.ok(p.daoOpen?.discoveredSecrets.includes('secret_qi_monster'));
    const withLv = (lv: number): PlayerState => ({
      ...p,
      roster: { ...p.roster, hero: { ...p.roster.hero!, level: lv, breakthroughTier: 0 } },
    });
    assert.equal(overLevelThunderRelief(withLv(90)), 0.06);
    assert.equal(overLevelThunderRelief(withLv(140)), 0.12);
    assert.equal(overLevelThunderRelief(withLv(190)), 0.15);

    // 经验丹同样支持在 Lv.200+ 无限继续升级，不被境限卡死（1 颗特级丹直涨 ≥3 级！）
    const withPills: PlayerState = {
      ...p,
      materials: { ...(p.materials ?? {}), exp_pill_4: 50 },
    };
    const pillRes = levelUpWithExpPills(withPills, 'hero', 1);
    assert.equal(pillRes.ok, true);
    if (pillRes.ok) {
      assert.ok(getProgress(pillRes.state, 'hero').level >= hero.level + 3);
    }
  });

  it('压境老怪防锁死：炼气 Lv.105 不破筑基仍可解锁 Stage 3 玩法与筑基装穿戴', () => {
    const base = createInitialPlayer(2003);
    const qiMaster: PlayerState = {
      ...base,
      roster: {
        ...base.roster,
        hero: { ...base.roster.hero!, level: 105, breakthroughTier: 0 },
      },
    };
    const prog = getGameProgression(qiMaster);
    assert.equal(prog.features.tower, true);
    assert.equal(prog.features.gearForge, true);
    assert.equal(prog.features.natalArtifact, true);
    assert.equal(prog.features.moyuGamble, true);
    assert.ok(prog.unlockedRealmIds.includes('realm_oil_cavern'));
    assert.equal(prog.unlockedRealmIds.includes('realm_raven_cliff'), false, '落鸦断崖归属 Band 4（Lv.120/第二劫）');

    const tier1Gear: Equipment = {
      id: 'test-zhuji-sword',
      name: '青云剑',
      slot: 'weapon',
      rarity: 'rare',
      itemLevel: 25,
      baseStats: { atk: 40 },
      affixes: [],
      enhanceLevel: 0,
      socketCount: 0,
    };
    assert.equal(canWearEquipment(tier1Gear, 0, 30), false);
    assert.equal(canWearEquipment(tier1Gear, 0, 45), true);
  });

  it('存档 V21 → V22 无损迁移：老档等级自动映射至千级阶梯且无战力倒退', () => {
    const base = createInitialPlayer(2004);
    const v21Save: PlayerState = {
      ...base,
      version: 21,
      roster: {
        ...base.roster,
        hero: { ...base.roster.hero!, level: 30, breakthroughTier: 6, cultivationNodes: 4 },
      },
    };
    let stored: PlayerState | null = structuredClone(v21Save);
    const adapter: SaveAdapter = {
      load: () => stored,
      save: (s) => {
        stored = structuredClone(s);
      },
      clear: () => {
        stored = null;
      },
    };
    const migrated = loadOrCreatePlayer(adapter);
    assert.equal(migrated.version, 22);
    const hero = getProgress(migrated, 'hero');
    assert.equal(hero.breakthroughTier, 6);
    assert.ok(hero.level >= 860, `旧化神 Lv.30 应平滑迁移至 Lv.860+，实际 Lv.${hero.level}`);
    const companionId = Object.keys(migrated.roster).find((id) => id !== 'hero' && migrated.roster[id]?.owned)!;
    assert.equal(getProgress(migrated, companionId).level, hero.level, '迁移后全队道脉共鸣对齐');
  });

  it('首探免费防白嫖与前期零术语泄露：1层未操作返回保留免费；中途撤离消耗首探且绝不弹出未解锁「双生/劫气」', () => {
    const fresh = createInitialPlayer(3099);
    assert.equal(isMaidenExpeditionEligible(fresh), true);

    // 1) 开局首探 → 1层未操作返回选卷 → 仍保留首探免费
    const enter1 = startExpedition(fresh, 'realm_shield_corridor', { maidenRun: true, seed: 401 });
    assert.equal(enter1.ok, true);
    const backed = cancelUntouchedExpedition(enter1.state);
    assert.equal(backed.ok, true);
    assert.equal(isMaidenExpeditionEligible(backed.state), true);

    // 2) 再次首探（自动赐福免开局三选一墙）、推进 1 步常规战斗后中途撤离 → 首探资格立即消耗，且不泄露「初悟·双生」与「天机劫气」
    const enter2 = startExpedition(backed.state, 'realm_shield_corridor', { maidenRun: true, seed: 402 });
    assert.equal(enter2.ok, true);
    assert.equal(enter2.state.expeditionRun?.phase, 'choosing');
    assert.equal(enter2.state.expeditionRun?.blessings.length, 1);
    const skirmishNode = enter2.state.expeditionRun!.currentChoices.find((n) => n.kind === 'skirmish');
    let progressed = enter2.state;
    if (skirmishNode) {
      const fought = chooseExpeditionNode(progressed, skirmishNode.id);
      if (fought.ok) progressed = fought.state;
    }
    const settled =
      progressed.expeditionRun!.phase === 'finished'
        ? progressed
        : (() => {
            const ret = decideExpeditionRetreat(progressed, 'retreat');
            assert.equal(ret.ok, true);
            return ret.state;
          })();
    const run = settled.expeditionRun!;
    assert.equal(run.phase, 'finished');
    assert.deepEqual(run.bag.enlightenedLabels, [], 'Act 1 未解锁道藏/万物赋予前绝不提前弹出「初悟·双生」');
    assert.ok(!run.history.join('\n').includes('天机劫气'), 'Act 1 未解锁天机劫盘前绝不泄露劫气文案');
    assert.equal(settled.expeditionMeta?.maidenUsed, true);
    assert.equal(isMaidenExpeditionEligible(settled), false);

    // 收卷后再次满额开局必须正常扣 10 体力（彻底封死中途撤离无限白嫖！）
    const cleared = clearFinishedExpedition(settled);
    const staminaBefore = cleared.stamina;
    const enter3 = startExpedition(cleared, 'realm_shield_corridor', { maidenRun: true, seed: 403 });
    assert.equal(enter3.ok, true);
    assert.equal(enter3.state.stamina, staminaBefore - 10);
  });
});
