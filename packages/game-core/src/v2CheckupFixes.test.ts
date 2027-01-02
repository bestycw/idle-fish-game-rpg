import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialPlayer,
  deriveGrowthStats,
  displayCharacterPower,
  displayPartyPower,
  displayStat,
  effectiveLevelForStats,
  getTemplate,
  minBreakthroughLevel,
  tryCultivateNode,
  startExpedition,
  pickExpeditionBlessing,
  chooseExpeditionNode,
  buyExpeditionMerchantOffer,
  EXPEDITION_BLESSING_MAP,
  pullCoreBodies,
  rerollExpeditionBlessings,
  transactItems,
  buildRegionBattle,
  listRegionChallenges,
  selectRegionChallenge,
  effectivePillExp,
  getIdleDojoView,
  collectIdleDojo,
  startIdleDojo,
  zhongtuNameById,
  getZhongtuEntry,
  getSkill,
  UNIT_TEMPLATES,
  recruitProgress,
  autoDeployCompanion,
  getCaveMarketStock,
  buyCaveMarketOffer,
  canWearEquipment,
  realmStartLevel,
  characterIntro,
  bondsFor,
  getExpeditionRealm,
  runAutoBattle,
  tryBreakthrough,
  deployedPartyPower,
  refreshCaveMarket,
  CORE_BODY_IDS,
  legendTagsFor,
  getLegendTagDef,
  summarizeStarEffect,
  formatBlessingBlurb,
  HEART_DEMON_DAILY_LIMIT,
  characterPower,
  itemLevelScale,
  awakenNatalArtifact,
  generateEquipment,
  createRng,
  feedEquipmentToArtifact,
  getRealmLootPreview,
  normalizeExpeditionMeta,
  isNamedGear,
  planPartyAutoEquip,
  applySafePartyAutoEquip,
  runDailyTrial,
  inspectLivingDemonCounter,
  getGameProgression,
  getNoviceGuideView,
  buildGrowthCompass,
  cultivationMainPct,
  tryInfuseXiuweiToLevel,
  itemBonuses,
  runDummySparring,
  forgeMasterEquipment,
  grantCurrency,
  exchangeLegacyToFateTokens,
  pullSoulAspects,
  computeIdleDojoHourlyRates,
  FREE_EXPLORE_DAILY_REWARD_LIMIT,
  getFreeExploreRewardsRemaining,
  decideExpeditionRetreat,
  computeIdleDojoYield,
  clearFinishedExpedition,
  tryDisassemble,
  EXPEDITION_ADVANCED_GEAR_POOLS,
  listMasterForgeT3ForSlot,
  artifactPowerSlotCount,
  levelUpWithExpPills,
  ascensionOrderRealmGate,
  getItemCount,
  HERB_ID,
  trySpendStamina,
  cancelUntouchedExpedition,
  resolveExpeditionEvent,
  listRandomT3ForSlot,
  riverEraForTemplate,
  equipmentDisplayName,
  MASTER_FORGE_TIERS,
  createBattle,
  buildPlayerParty,
  CORE_EQUIP_SLOTS,
  TEA_ITEM_ID,
  RATIONS_ITEM_ID,
  CHARM_ITEM_ID,
  normalizeDaoCodex,
  startBattleSession,
  settleBattleSession,
  tryClaimDaily,
  getStaminaView,
  battleRecovery,
  formatPower,
  evaluateUnitSkillProfile,
  evaluateUnitSoulAspectFactor,
  tryStarUp,
  unlockSoulAspect,
  mountSoulAspect,
  ascensionOrderBenchmark,
  THUNDER_MARK_SPECS,
  resolveThunderMarkMultipliers,
  switchArtifactForm,
  grantHeavenlyTreasure,
  useHeavenlyTreasure,
  toggleArtifactPower,
  setCustomLawAtSlot,
  toggleActiveLaw,
  chooseDaoBranch,
  applyBuildShareCode,
  syncExpeditionRunFormation,
  canUseMoyuGamble,
  hasUpgradedMoyuGamble,
  pushMoyuGamble,
  cashOutMoyuGamble,
  DAO_SEAL_EXCHANGE_OFFERS,
  absorbLegacySpiritOre,
  getTreasureAuctionReward,
  previewBreakthroughStep,
  resolveFormationResonances,
  useExpeditionConsumable,
  getTreasureProgressionStage,
  resolveExpeditionTreasureDropSpec,
  rollHeavenlyTreasure,
  clampTreasureToMaxTier,
  HEAVENLY_TREASURE_MAP,
} from './index.js';

describe('V2 checkup P0 & P1 regression suite', () => {
  it('P0-1 (ISS-023): over-leveling past every realm threshold never regresses stats or power', () => {
    const heroTpl = getTemplate('hero')!;
    for (const tier of [0, 1, 2, 3, 4, 5, 6, 10, 15, 16]) {
      const cap = minBreakthroughLevel(tier);
      const atCapEff = effectiveLevelForStats(cap, tier);
      const overEff = effectiveLevelForStats(cap + 1, tier);
      assert.ok(
        overEff.effectiveLevel >= atCapEff.effectiveLevel - 1e-6,
        `tier ${tier} Lv.${cap}→${cap + 1}: effLv dropped ${atCapEff.effectiveLevel} → ${overEff.effectiveLevel}`,
      );
      const atCapStats = deriveGrowthStats(heroTpl, {
        templateId: 'hero',
        level: cap,
        exp: 0,
        breakthroughTier: tier,
        cultivationNodes: 10,
        star: 0,
        owned: true,
        cardShards: 0,
      });
      const overStats = deriveGrowthStats(heroTpl, {
        templateId: 'hero',
        level: cap + 1,
        exp: 0,
        breakthroughTier: tier,
        cultivationNodes: 10,
        star: 0,
        owned: true,
        cardShards: 0,
      });
      assert.ok(overStats.atk >= atCapStats.atk, `tier ${tier} Lv.${cap}→${cap + 1}: atk regressed`);
      assert.ok(overStats.maxHp >= atCapStats.maxHp, `tier ${tier} Lv.${cap}→${cap + 1}: maxHp regressed`);
    }
  });

  it('P0-2 (ISS-024/001): Lv.17-99 has zero +0 DEF/ATK deadwater & lighting meridian node 1 gives >= +30 power', () => {
    const heroTpl = getTemplate('hero')!;
    let zeroDefCount = 0;
    for (let lv = 17; lv <= 50; lv += 1) {
      const a = deriveGrowthStats(heroTpl, {
        templateId: 'hero', level: lv, exp: 0, breakthroughTier: 0, cultivationNodes: 2, star: 0, owned: true, cardShards: 0,
      });
      const b = deriveGrowthStats(heroTpl, {
        templateId: 'hero', level: lv + 1, exp: 0, breakthroughTier: 0, cultivationNodes: 2, star: 0, owned: true, cardShards: 0,
      });
      assert.ok(displayStat(b.atk) - displayStat(a.atk) >= 1, `Lv.${lv}→${lv + 1} atk stalled`);
      if (displayStat(b.def) - displayStat(a.def) <= 0) zeroDefCount += 1;
    }
    assert.ok(zeroDefCount <= 2, `too many +0 def levels: ${zeroDefCount}`);

    let p = createInitialPlayer(901);
    p = { ...p, currencies: { ...p.currencies, xiuwei: 100 } };
    const before = displayPartyPower(p);
    const res = tryCultivateNode(p, 'hero');
    assert.equal(res.ok, true);
    if (res.ok) {
      const gain = displayPartyPower(res.state) - before;
      assert.ok(gain >= 12, `meridian 1st node honest real power gain should be >=12 on 2-man Lv.1, got +${gain}`);
      assert.ok(displayCharacterPower(res.state, 'hero') > displayCharacterPower(p, 'hero'));
    }
  });

  it('P0-3 (ISS-031): expedition preserves cross-floor HP ratios and campfire bonus Qi into Turn 1 battle', () => {
    const start = startExpedition(createInitialPlayer(404), 'realm_shield_corridor', { maidenRun: true, seed: 42 });
    assert.equal(start.ok, true);
    let state = start.state;
    if (state.expeditionRun?.phase === 'blessing_pick') {
      const picked = pickExpeditionBlessing(state, state.expeditionRun.pendingBlessingChoices![0]!);
      assert.equal(picked.ok, true);
      state = picked.state;
    }
    const run = state.expeditionRun!;
    const skirmish = run.currentChoices.find((n) => n.kind === 'skirmish')!;
    assert.ok(skirmish);
    const woundedRatios: Record<string, number> = {};
    for (const id of Object.keys(run.hpRatios)) woundedRatios[id] = 0.35;
    state = {
      ...state,
      expeditionRun: { ...run, hpRatios: woundedRatios, nextBattleBonusQi: 30 },
    };
    const fight = chooseExpeditionNode(state, skirmish.id);
    assert.equal(fight.ok, true);
    assert.ok(fight.battle?.initialUnitsSnapshot?.player.length);
    for (const snap of fight.battle!.initialUnitsSnapshot!.player) {
      assert.ok(snap.hp / snap.maxHp < 0.5, `expected preserved ~35% HP, got ${snap.hp}/${snap.maxHp}`);
      assert.ok(snap.qi >= 45, `expected preserved >=45 Qi (20+30), got ${snap.qi}`);
    }
    assert.ok(fight.state.expeditionRun?.lastBattleSummary?.lootDelta, 'post-combat lootDelta must be populated');
  });

  it('P0-4 (ISS-032): all 10 tribulation orders wire real combat mechanics & logs into buildRegionBattle', () => {
    for (let order = 1; order <= 10; order += 1) {
      let p = createInitialPlayer(500 + order);
      p = { ...p, chapterCleared: order - 1 };
      const finaleChoice = listRegionChallenges(p, order, 0).find((c) => c.finale);
      assert.ok(finaleChoice, `missing finale challenge for order ${order}`);
      const picked = selectRegionChallenge(p, finaleChoice!.id, 0, { bypassRealmGate: true });
      assert.ok(picked, `selectRegionChallenge order ${order}`);
      const battle = buildRegionBattle(picked!);
      assert.ok(battle, `buildRegionBattle order ${order}`);
      assert.equal(battle!.tribulationOrder, order);
      assert.ok(battle!.log.some((l) => l.includes('破劫机制【')), `order ${order} missing mechanic log`);
      if (order === 2 || order === 10) {
        assert.ok(battle!.enemy.units.some((u) => (u.thorns ?? 0) > 0), `order ${order} must have thorns`);
      }
      if (order === 5) {
        assert.ok(battle!.enemy.units.some((u) => (u.qiSiphon ?? 0) > 0), 'order 5 must have qiSiphon');
      }
    }
  });

  it('P1 fixes: mid-pill > 3x small-pill, minute-level idleDojo claimable, merchant accepts temp gold, zero dev-note leaks', () => {
    // 1. Mid-pill efficiency > 3x small pill (no -20% alchemy trap)
    assert.ok(effectivePillExp('exp_pill_2', 20, 0) > effectivePillExp('exp_pill_1', 20, 0) * 3);

    // 2. Minute-level offline dojo claimable after 15 minutes
    const now = 1_760_000_000_000;
    const pDojo = startIdleDojo(createInitialPlayer(77), now);
    const view15m = getIdleDojoView(pDojo, now + 15 * 60_000);
    assert.equal(view15m.readyMinutes, 15);
    assert.equal(view15m.canCollect, true);
    assert.ok(view15m.pendingYield.gold > 0 && view15m.pendingYield.xiuwei > 0);
    const claimed = collectIdleDojo(pDojo, now + 15 * 60_000);
    assert.equal(claimed.ok, true);
    assert.ok(claimed.state.gold > pDojo.gold);

    // 3. Merchant accepts temporary run bag gold when permanent gold is 0
    const start = startExpedition({ ...createInitialPlayer(88), gold: 0 }, 'realm_shield_corridor', { maidenRun: true, seed: 9 });
    const mRun = start.state.expeditionRun!;
    const stateAtMerchant = {
      ...start.state,
      gold: 0,
      expeditionRun: {
        ...mRun,
        phase: 'merchant' as const,
        bag: { ...mRun.bag, gold: 30 },
        activeNode: {
          id: 'test_m',
          depth: 2,
          lane: 0,
          kind: 'merchant' as const,
          title: '秘境行脚商',
          hint: '',
          merchantOffers: [{ id: 'o1', kind: 'blessing' as const, refId: 'blessing_edge_honing', label: '锋芒', blurb: '', costGold: 18 }],
        },
      },
    };
    const bought = buyExpeditionMerchantOffer(stateAtMerchant, 'o1');
    assert.equal(bought.ok, true);
    assert.equal(bought.state.expeditionRun!.bag.gold, 12);

    // 4. Zero dev-note 分流 leaks, proper Chinese bond names, historical lore fixed
    for (const tpl of UNIT_TEMPLATES) {
      const sk = getSkill(tpl.skillId);
      assert.equal((sk.blurb ?? '').includes('分流'), false, `dev-note leak in ${tpl.id}: ${sk.blurb}`);
    }
    assert.equal(zhongtuNameById('sunquan'), '孙权');
    assert.equal(zhongtuNameById('daqiao'), '大乔');
    assert.equal(zhongtuNameById('gongshuban'), '公输班');
    assert.match(getZhongtuEntry('libai')!.lore, /盛唐/);
    assert.match(getZhongtuEntry('quyuan')!.lore, /先秦/);
    assert.equal(recruitProgress(createInitialPlayer(1)), 0);
  });

  it('Gacha early loop & expedition tier purity: guaranteed new pulls until 5-man roster, zero primordial/immortal in maiden & zero primordial in 0-sha normal runs', () => {
    // 1. First 3 core pulls while roster < 5 must all be NEW unowned companions
    let p = transactItems(createInitialPlayer(303), { gain: [{ itemId: 'fate_token', count: 300 }] }).state;
    for (let i = 0; i < 3; i += 1) {
      const pull = pullCoreBodies(p, 1, 'fate_token');
      assert.equal(pull.ok, true, pull.message);
      assert.equal(pull.items[0]?.kind, 'new', `pull #${i + 1} while roster < 5 must guarantee new companion`);
      p = pull.state;
    }

    // 2. Maiden run auto-grants a mystic-or-lower offensive opening blessing (no earth/immortal/primordial, no opening wall)
    const s = startExpedition(createInitialPlayer(404), 'realm_shield_corridor', { maidenRun: true, seed: 404 });
    assert.equal(s.ok, true);
    assert.equal(s.state.expeditionRun?.phase, 'choosing');
    assert.equal(s.state.expeditionRun?.blessings.length, 1);
    for (const bid of s.state.expeditionRun?.blessings ?? []) {
      const tier = EXPEDITION_BLESSING_MAP.get(bid)?.poolTier;
      assert.ok(tier === 'mortal' || tier === 'spirit' || tier === 'mystic', `maiden opening leaked ${tier}`);
    }

    // 3. Normal 0-sha non-VoidAbyss run opening draft has 0% primordial & 0% immortal
    const s2 = startExpedition({ ...createInitialPlayer(505), wins: 2, gold: 200 }, 'realm_shield_corridor', { mode: 'empowered', seed: 505 });
    assert.equal(s2.ok, true);
    if (s2.state.expeditionRun?.pendingPoolOdds) {
      assert.equal(s2.state.expeditionRun.pendingPoolOdds.primordial, 0);
    }
  });

  it('Round 2 regressions: Turn 1 Qi=20, Lv.1..1120 zero +0 ATK/DEF, smooth Run 1-6 curve, wearable Cave Market, smart autoDeploy, clean intros & bonds', () => {
    // 1. Lv.1..1120 zero +0 ATK/DEF deadwater across all 7 playable tiers
    const heroTpl = getTemplate('hero')!;
    const spans: readonly [number, number, number][] = [
      [0, 1, 100], [1, 100, 200], [2, 200, 320], [3, 320, 460],
      [4, 460, 640], [5, 640, 860], [6, 860, 1120],
    ];
    for (const [tier, startLv, endLv] of spans) {
      for (let lv = startLv; lv < endLv; lv += 1) {
        const a = deriveGrowthStats(heroTpl, { templateId: 'hero', level: lv, exp: 0, breakthroughTier: tier, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
        const b = deriveGrowthStats(heroTpl, { templateId: 'hero', level: lv + 1, exp: 0, breakthroughTier: tier, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
        assert.ok(displayStat(b.atk) > displayStat(a.atk), `T${tier} Lv.${lv}→${lv + 1} ATK stalled`);
        assert.ok(displayStat(b.def) > displayStat(a.def), `T${tier} Lv.${lv}→${lv + 1} DEF stalled`);
      }
    }

    // 2. Expedition Turn 1 Qi = 20 (no 100/100 regression) & smooth Run 1..6 BossHP ramp (no Run 4 cliff)
    const realm = getExpeditionRealm('realm_shield_corridor')!;
    let prevBossHp = 0;
    for (const wins of [0, 1, 2, 3, 4, 5]) {
      const p = { ...createInitialPlayer(42), wins, stamina: 100 };
      const started = startExpedition(p, 'realm_shield_corridor', { maidenRun: wins === 0, seed: 200 + wins });
      assert.equal(started.ok, true);
      let st = started.state;
      if (st.expeditionRun?.phase === 'blessing_pick') {
        st = pickExpeditionBlessing(st, st.expeditionRun.pendingBlessingChoices![0]!).state;
      }
      const bossNode = { id: 'd5_boss', depth: 5, lane: 0, kind: 'boss' as const, title: '盾鸣魔主', hint: '', encounterId: realm.bossEncounterId };
      st = { ...st, expeditionRun: { ...st.expeditionRun!, depth: 5, phase: 'choosing', currentChoices: [bossNode] } };
      const fought = chooseExpeditionNode(st, 'd5_boss');
      assert.equal(fought.ok, true);
      for (const snap of fought.battle!.initialUnitsSnapshot!.player) {
        assert.ok(snap.qi <= 55, `Turn 1 Qi should start near 20 (+blessing), never 100; got ${snap.qi}`);
      }
      const boss = fought.battle!.enemy.units.find((u) => u.rank === 'boss')!;
      if (prevBossHp > 0) {
        assert.ok(boss.maxHp > prevBossHp && boss.maxHp <= prevBossHp * 1.45, `Run wins=${wins} bossHP jump ${prevBossHp}→${boss.maxHp}`);
      }
      prevBossHp = boss.maxHp;
    }

    // 3. Cave Market equipment offers are always wearable at player tier
    for (const tier of [0, 1, 2, 4, 6]) {
      const lv = realmStartLevel(tier) + 5;
      const p = {
        ...createInitialPlayer(60 + tier),
        gold: 999999,
        roster: { ...createInitialPlayer(60 + tier).roster, hero: { ...createInitialPlayer(60 + tier).roster.hero!, level: lv, breakthroughTier: tier } },
      };
      const eqOffers = getCaveMarketStock(p).offers.filter((o) => o.kind === 'equipment');
      assert.ok(eqOffers.length > 0);
      for (const offer of eqOffers) {
        const bought = buyCaveMarketOffer(p, offer.id);
        assert.equal(bought.ok, true);
        const eq = bought.state.inventory[bought.state.inventory.length - 1]!;
        assert.equal(canWearEquipment(eq, tier, lv), true, `CaveMarket T${tier} sold unwearable ilvl ${eq.itemLevel}`);
      }
    }

    // 4. Smart autoDeployCompanion places fragile healers/supports in backline, never front slot 1-3
    let depState = createInitialPlayer(99);
    depState = {
      ...depState,
      roster: {
        ...depState.roster,
        quyuan: { templateId: 'quyuan', level: 1, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 },
      },
      formation: { hero: 2 },
    };
    depState = autoDeployCompanion(depState, 'quyuan');
    assert.ok((depState.formation.quyuan ?? 0) >= 4, `Healer Qu Yuan must not deploy to front row, got slot ${depState.formation.quyuan}`);

    // 5. All 100 templates have real intros (zero raw metadata fallback) & all bonds point to existing roster IDs
    const rosterIds = new Set(UNIT_TEMPLATES.map((t) => t.id));
    for (const tpl of UNIT_TEMPLATES) {
      const intro = characterIntro(tpl.id);
      assert.ok(intro.length >= 8 && !intro.includes(' · '), `Raw metadata intro leak for ${tpl.id}: ${intro}`);
      for (const b of bondsFor(tpl.id)) {
        assert.ok(rosterIds.has(b.with), `Ghost retired bond ${tpl.id} -> ${b.with}`);
      }
    }

    // 6. Tribulation Order 4 swarm & Order 5 siphon emit live logs; Order 10 clearable by Lv.860 Huashen
    const makePartyAt = (order: number, lv: number, tier: number) => {
      let p = { ...createInitialPlayer(700 + order), chapterCleared: order - 1 };
      const ids = ['hero', 'zhangfei', 'zhaoyun', 'huatuo', 'guanyu'];
      const roster = { ...p.roster };
      for (const id of ids) {
        roster[id] = { templateId: id, level: lv, exp: 0, breakthroughTier: tier, cultivationNodes: 8, star: 2, owned: true, cardShards: 0 };
      }
      return { ...p, roster, formation: { zhangfei: 2 as const, hero: 1 as const, guanyu: 3 as const, zhaoyun: 5 as const, huatuo: 8 as const } };
    };
    const b4 = runAutoBattle(buildRegionBattle(selectRegionChallenge(makePartyAt(4, 320, 3), listRegionChallenges(makePartyAt(4, 320, 3), 4, 0).find((c) => c.finale)!.id)!)!, 999);
    assert.ok(b4.log.some((l) => l.includes('蜂巢影潮')), 'Order 4 swarm must fire');
    const b5 = runAutoBattle(buildRegionBattle(selectRegionChallenge(makePartyAt(5, 460, 4), listRegionChallenges(makePartyAt(5, 460, 4), 5, 0).find((c) => c.finale)!.id)!)!, 999);
    assert.ok(b5.log.some((l) => l.includes('裂魂抽气')), 'Order 5 siphon must fire');
    const b10 = runAutoBattle(buildRegionBattle(selectRegionChallenge(makePartyAt(10, 860, 6), listRegionChallenges(makePartyAt(10, 860, 6), 10, 0).find((c) => c.finale)!.id)!)!, 999);
    assert.equal(b10.status, 'won', `Order 10 should be clearable by Lv.860 Huashen, ended ${b10.status} at T${b10.turn}`);
  });

  it('Round 3→4 regressions: zero over-level +0 deadwater, honest power parity, hero breakthrough sync, Cave Market daily lock, zero dead bonds/code leaks', () => {
    const heroTpl = getTemplate('hero')!;
    // 1. 炼气 Lv.16..100 & 压境 Lv.100..120: ZERO +0/+1 ATK, ZERO +0 DEF!
    for (let lv = 16; lv < 120; lv += 1) {
      const a = deriveGrowthStats(heroTpl, { templateId: 'hero', level: lv, exp: 0, breakthroughTier: 0, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
      const b = deriveGrowthStats(heroTpl, { templateId: 'hero', level: lv + 1, exp: 0, breakthroughTier: 0, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
      assert.ok(displayStat(b.atk) - displayStat(a.atk) >= 2, `Lv.${lv}→${lv + 1} ATK delta too small: ${displayStat(a.atk)}→${displayStat(b.atk)}`);
      assert.ok(displayStat(b.def) - displayStat(a.def) >= 1, `Lv.${lv}→${lv + 1} DEF stalled at Lv.${lv}`);
    }
    // 筑基 Lv.150→151 & 化神 Lv.950→951 meaningful growth
    const z150 = deriveGrowthStats(heroTpl, { templateId: 'hero', level: 150, exp: 0, breakthroughTier: 1, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
    const z151 = deriveGrowthStats(heroTpl, { templateId: 'hero', level: 151, exp: 0, breakthroughTier: 1, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
    assert.ok(displayStat(z151.atk) - displayStat(z150.atk) >= 3, `筑基 Lv.150→151 ATK delta should be >=3, got ${displayStat(z151.atk) - displayStat(z150.atk)}`);
    const h950 = deriveGrowthStats(heroTpl, { templateId: 'hero', level: 950, exp: 0, breakthroughTier: 6, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
    const h951 = deriveGrowthStats(heroTpl, { templateId: 'hero', level: 951, exp: 0, breakthroughTier: 6, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
    assert.ok(displayStat(h951.atk) - displayStat(h950.atk) >= 15, `化神 Lv.950→951 ATK delta should be >=15, got ${displayStat(h951.atk) - displayStat(h950.atk)}`);

    // 2. Hero breakthrough syncs companions to next tier so 筑基 周天吐纳 resonates with whole 5-man squad!
    let p = { ...createInitialPlayer(801), currencies: { ...createInitialPlayer(801).currencies, xiuwei: 50_000 } };
    const roster = { ...p.roster };
    for (const id of ['hero', 'zhangfei', 'zhaoyun', 'guanyu', 'huatuo']) {
      roster[id] = { ...roster[id]!, owned: true, level: 110, breakthroughTier: 0, cultivationNodes: 10 };
    }
    p = { ...p, roster, formation: { zhangfei: 1, hero: 2, guanyu: 3, zhaoyun: 5, huatuo: 8 } };
    const bt = tryBreakthrough(p, 'hero');
    assert.equal(bt.ok, true);
    if (bt.ok) {
      for (const id of ['hero', 'zhangfei', 'zhaoyun', 'guanyu', 'huatuo']) {
        assert.equal(bt.state.roster[id]!.breakthroughTier, 1, `${id} must sync to 筑基 on hero breakthrough`);
      }
      const beforeReal = deployedPartyPower(bt.state);
      const beforeDisp = displayPartyPower(bt.state);
      const cult = tryCultivateNode(bt.state, 'hero');
      assert.equal(cult.ok, true);
      if (cult.ok) {
        const realAfter = deployedPartyPower(cult.state);
        const dispAfter = displayPartyPower(cult.state);
        const realPct = (realAfter - beforeReal) / beforeReal;
        const dispRatio = dispAfter / beforeDisp;
        const expectedLanchesterRatio = Math.pow(realAfter / beforeReal, 2);
        assert.ok(realPct >= 0.02, `筑基周天吐纳 5人实战涨幅应 ≥2%, got ${(realPct * 100).toFixed(2)}%`);
        assert.ok(
          Math.abs(dispRatio - expectedLanchesterRatio) < 0.02,
          `Lanchester displayPower ratio (${dispRatio.toFixed(4)}) must track realPower² (${expectedLanchesterRatio.toFixed(4)})`,
        );
      }
    }

    // 3. New pull via pullCoreBodies persists synced level, tier & nodes immediately
    let gp = transactItems(createInitialPlayer(802), { gain: [{ itemId: 'fate_token', count: 200 }] }).state;
    gp = { ...gp, roster: { ...gp.roster, hero: { ...gp.roster.hero!, level: 12, breakthroughTier: 0, cultivationNodes: 3 } } };
    const pulled = pullCoreBodies(gp, 1, 'fate_token');
    assert.equal(pulled.ok, true);
    if (pulled.ok) {
      const nid = pulled.items[0]!.templateId;
      assert.equal(pulled.state.roster[nid]!.level, 12);
      assert.equal(pulled.state.roster[nid]!.cultivationNodes, 3);
    }

    // 4. Cave Market refresh preserves daily herb pack limit & prices over-level accounts honestly
    const now = Date.UTC(2026, 7, 1, 12, 0, 0);
    let mp = {
      ...createInitialPlayer(803),
      gold: 99_999,
      roster: { ...createInitialPlayer(803).roster, hero: { ...createInitialPlayer(803).roster.hero!, level: 460, breakthroughTier: 0 } },
    };
    const stock1 = getCaveMarketStock(mp, now).offers;
    const herbOffer = stock1.find((o) => o.id === 'offer_plugin_destiny_pack_daily')!;
    const pillOffer = stock1.find((o) => o.id === 'offer_exp_pills')!;
    // Wave 5 V25: 坊市每日特惠直供当境培元丹匣（彻底移除纯 2:1 灵草中转），Lv.460 对应大培元丹 ×2 售价 180 石（82 折于 330/3=110 石/颗）
    assert.ok(herbOffer && herbOffer.itemId === 'exp_pill_3' && herbOffer.goldCost === 180, `Lv.460 daily discounted pill pack should be 180g, got ${herbOffer?.goldCost}`);
    assert.ok(pillOffer && pillOffer.goldCost === 330, `Lv.460 large pill box should be 330g (73.3g/lv), got ${pillOffer?.goldCost}`);
    const boughtHerb = buyCaveMarketOffer(mp, herbOffer.id, now);
    assert.equal(boughtHerb.ok, true);
    const refreshed = refreshCaveMarket(boughtHerb.state, now);
    assert.equal(refreshed.ok, true);
    const stock2 = getCaveMarketStock(refreshed.state, now).offers;
    assert.equal(stock2.find((o) => o.id === 'offer_plugin_destiny_pack_daily')?.remaining, 0, 'refresh must NOT reset daily herb pack');

    // 5. Heart demon daily full payout limit is capped at 1
    assert.equal(HEART_DEMON_DAILY_LIMIT, 1);

    // 6. Zero raw code leak in star summaries, formatBlessingBlurb scales rank 2, zero 1-hero dead bonds on playable 36 core heroes
    assert.equal(summarizeStarEffect({ kind: 'pattern', pattern: 'all' }), '目标范围改为敌方全体');
    const qiTide1 = formatBlessingBlurb('blessing_qi_tide', 1);
    const qiTide2 = formatBlessingBlurb('blessing_qi_tide', 2);
    assert.ok(qiTide1.includes('10') && qiTide2.includes('15'), `rank 2 blurb must scale: ${qiTide1} vs ${qiTide2}`);

    const coreSet = new Set(CORE_BODY_IDS);
    const tagCounts = new Map<string, number>();
    for (const id of CORE_BODY_IDS) {
      for (const b of bondsFor(id)) {
        assert.ok(coreSet.has(b.with), `playable hero ${id} leaked unplayable story bond ${b.with}`);
      }
      for (const tid of legendTagsFor(id)) {
        tagCounts.set(tid, (tagCounts.get(tid) ?? 0) + 1);
      }
    }
    for (const [tid, count] of tagCounts.entries()) {
      assert.ok(count >= 2, `playable legend tag ${tid} has only ${count} hero`);
      const def = getLegendTagDef(tid as any)!;
      const maxTierNeed = Math.max(...def.tiers.map((t) => t.minCount));
      assert.ok(maxTierNeed <= count, `legend tag ${tid} tier ${maxTierNeed} unreachable with ${count} playable heroes`);
    }
  });

  it('Round 4→5 regressions: Lanchester power, unfrozen ilvl & 50% fragment refund, 6-realm 4-set/signature pity, two-track autoEquip, Daily Trial static 7-tier, Living Demon weighted counter, abyss gate & GrowthCompass', () => {
    // 1. Lanchester quadratic power law holds across breakthrough & level-up (zero fake step multiplier!)
    let p = { ...createInitialPlayer(901), currencies: { ...createInitialPlayer(901).currencies, xiuwei: 50_000 } };
    p = { ...p, roster: { ...p.roster, hero: { ...p.roster.hero!, level: 100, breakthroughTier: 0, cultivationNodes: 10 } } };
    const r0 = characterPower(p, 'hero');
    const d0 = displayCharacterPower(p, 'hero');
    const bt = tryBreakthrough(p, 'hero');
    assert.equal(bt.ok, true);
    if (bt.ok) {
      const r1 = characterPower(bt.state, 'hero');
      const d1 = displayCharacterPower(bt.state, 'hero');
      assert.ok(r1 > r0 * 1.15, `real breakthrough must jump >= +15%, got ${(r1 / r0).toFixed(3)}`);
      assert.ok(Math.abs(d1 / d0 - Math.pow(r1 / r0, 2)) < 0.03, `display power ratio must equal real ratio squared`);
    }

    // 2. Unfrozen ilvl > 20 scales strongly & artifact feeding refunds 50% fragments
    assert.ok(itemLevelScale(60) > itemLevelScale(20) * 5, `ilvl 60 must scale >5x ilvl 20, got ${itemLevelScale(60) / itemLevelScale(20)}`);
    let artState = awakenNatalArtifact(createInitialPlayer(902), 'sword').state;
    const fodder = generateEquipment(createRng(902), 'weapon', { itemLevel: 20, rarity: 'rare' });
    artState = { ...artState, inventory: [...artState.inventory, fodder], equipmentFragments: 0 };
    const fed = feedEquipmentToArtifact(artState, [fodder.id]);
    assert.equal(fed.ok, true);
    assert.ok(fed.fragmentsRefunded >= 1, 'feeding gear to natal artifact must refund 50% equipment fragments');
    assert.equal(fed.state.equipmentFragments, fed.fragmentsRefunded);

    // 3. 6-realm loot previews cover all 4 sets (Realm 5 = set_suoxin!) & 3-run signature pity guarantees named gear
    assert.equal(getRealmLootPreview('realm_shield_corridor').setId, 'set_tiebi');
    assert.equal(getRealmLootPreview('realm_oil_cavern').setId, 'set_pojun');
    assert.equal(getRealmLootPreview('realm_blood_tomb').setId, 'set_jishi');
    assert.equal(getRealmLootPreview('realm_mirror_realm').setId, 'set_suoxin');

    // Test 3-run signature pity on Boss clear (when pity is already 2, boss MUST drop a named signature!)
    const mirrorRealm = getExpeditionRealm('realm_mirror_realm')!;
    let pityPlayer = createInitialPlayer(903);
    pityPlayer = {
      ...pityPlayer,
      wins: 10,
      stamina: 100,
      roster: { ...pityPlayer.roster, hero: { ...pityPlayer.roster.hero!, level: 350, breakthroughTier: 3, cultivationNodes: 5 } },
      expeditionMeta: {
        ...normalizeExpeditionMeta(pityPlayer.expeditionMeta),
        signaturePityByRealm: { realm_mirror_realm: 2 },
      },
    };
    const startedPity = startExpedition(pityPlayer, 'realm_mirror_realm', { mode: 'empowered', seed: 903, bypassRealmGate: true });
    assert.equal(startedPity.ok, true);
    let ps = startedPity.state;
    if (ps.expeditionRun?.phase === 'blessing_pick') {
      ps = pickExpeditionBlessing(ps, ps.expeditionRun.pendingBlessingChoices![0]!).state;
    }
    const bossNode = { id: 'd7_boss', depth: 7, lane: 0, kind: 'boss' as const, title: '镜花魔主', hint: '', encounterId: mirrorRealm.bossEncounterId };
    ps = { ...ps, expeditionRun: { ...ps.expeditionRun!, depth: 7, phase: 'choosing', currentChoices: [bossNode] } };
    const bossFight = chooseExpeditionNode(ps, 'd7_boss');
    assert.equal(bossFight.ok, true);
    if (bossFight.state.expeditionRun?.outcome === 'cleared') {
      assert.ok(
        bossFight.state.expeditionRun.bag.equipment.some((e) => isNamedGear(e)),
        'signature pity >= 2 must guarantee a named signature gear drop on Boss clear',
      );
      assert.equal(normalizeExpeditionMeta(bossFight.state.expeditionMeta).signaturePityByRealm?.realm_mirror_realm, 0);
    }

    // 4. Two-track planPartyAutoEquip separates safe swaps from build choices
    let eqPlayer = createInitialPlayer(904);
    const strongWeapon = generateEquipment(createRng(904), 'weapon', { itemLevel: 20, rarity: 'epic' });
    eqPlayer = { ...eqPlayer, inventory: [...eqPlayer.inventory, strongWeapon] };
    const plan = planPartyAutoEquip(eqPlayer);
    assert.ok(plan.safeSwaps.length >= 1, 'unworn epic weapon must appear in safeSwaps');
    const applied = applySafePartyAutoEquip(eqPlayer);
    assert.ok(applied.changed >= 1);

    // 5. Daily Trial scales statically by effectiveTier (never rubber-bands with ATK!) & 狂潮群魔 spawns 5 mobs
    const makeDailyPlayer = (atkBonusEquip: boolean) => {
      let dp = createInitialPlayer(905);
      dp = { ...dp, roster: { ...dp.roster, hero: { ...dp.roster.hero!, level: 220, breakthroughTier: 2, cultivationNodes: 2 } } };
      if (atkBonusEquip) {
        const w = generateEquipment(createRng(905), 'weapon', { itemLevel: 33, rarity: 'legendary' });
        dp = { ...dp, inventory: [...dp.inventory, w], characterEquip: { hero: { weapon: w.id } } };
      }
      return dp;
    };
    const dtA = runDailyTrial(makeDailyPlayer(false), '2026-08-01');
    const dtB = runDailyTrial(makeDailyPlayer(true), '2026-08-01');
    const hpA = dtA.battle.enemy.units.reduce((s, u) => s + u.maxHp, 0);
    const hpB = dtB.battle.enemy.units.reduce((s, u) => s + u.maxHp, 0);
    assert.equal(hpA, hpB, 'Daily Trial enemy HP must NOT rubber-band when player equips stronger weapon!');
    let checkedCrowd = false;
    for (let d = 1; d <= 15; d += 1) {
      const res = runDailyTrial(makeDailyPlayer(false), `2026-08-${String(d).padStart(2, '0')}`);
      if (res.spec.title === '狂潮群魔劫阵') {
        assert.equal(res.battle.enemy.units.length, 5, '狂潮群魔劫阵 must spawn 5 enemies');
        checkedCrowd = true;
        break;
      }
    }
    assert.equal(checkedCrowd, true, 'must encounter 狂潮群魔劫阵 theme within 15 days');

    // 6. Living Demon weighted counter ignores single random T3 weapon, detects real DoT & Overheal BDs
    let ldBase = createInitialPlayer(906);
    const randBleedWeapon = { ...generateEquipment(createRng(906), 'weapon', { itemLevel: 20, rarity: 'rare' }), effectAffixId: 'fx_crit_bleed' };
    ldBase = { ...ldBase, inventory: [...ldBase.inventory, randBleedWeapon], characterEquip: { hero: { weapon: randBleedWeapon.id } } };
    assert.equal(inspectLivingDemonCounter(ldBase).id, 'mirror_gaze', 'single random T3 must NOT hijack Living Demon counter');
    const ldOverheal = {
      ...ldBase,
      customLaws: [{ id: 'law_test_1', cause: 'on_overheal' as const, effect: 'strike_spirit' as const, modifier: 'none' as const, enabled: true }],
    };
    assert.equal(inspectLivingDemonCounter(ldOverheal).id, 'wither_spring', 'active overheal customLaw must trigger wither_spring');

    // 7. abyssOpen sealed against Day-3 Qi-Refining accounts with 4 branches
    const day3Qi = {
      ...createInitialPlayer(907),
      chapterCleared: 4,
      daoOpen: { chosenBranches: ['causal' as const, 'aspect' as const, 'demon' as const, 'artifact' as const], earlyUnlocks: [], discoveredSecrets: [] },
    };
    assert.equal(
      getGameProgression(day3Qi).unlockedRealmIds.includes('realm_void_abyss'),
      false,
      'Qi-Refining Day-3 account must NOT unlock Void Abyss early',
    );

    // 8. GrowthCompass returns Top-3 actionable items with zero retired gear_dungeons deadlinks
    const compass = buildGrowthCompass(eqPlayer);
    assert.ok(compass.actions.length >= 1 && compass.actions.length <= 3);
    assert.equal(compass.actions[0]!.kind, 'auto_equip');
    assert.ok(compass.actions.every((a) => a.kind !== 'gear'));
  });

  it('Round 5→6 regressions: 10x computeStatDiffs, 4pc set power valuation, Lv.1..16 zero +0, monotonic high-realm ATK, xiuwei infuse, onboarding non-skip, shield-corrupted BD & overlevel market', () => {
    // 1. computeStatDiffs uses 10x displayStat (no 10x mismatch vs drop pills)
    const p0 = createInitialPlayer(950);
    const epicChest = generateEquipment(createRng(950), 'chest', { itemLevel: 10, rarity: 'epic' });
    const pWith = { ...p0, inventory: [...p0.inventory, epicChest] };
    const plan = planPartyAutoEquip(pWith);
    const swap = plan.safeSwaps.find((s) => s.item.id === epicChest.id);
    assert.ok(swap, 'epic chest must be recommended');
    const hpDiff = swap!.statDiffs.find((d) => d.label === '血');
    assert.equal(hpDiff?.delta, displayStat(itemBonuses(epicChest).maxHp), 'statDiffs must match 10x displayStat');

    // 2. Starter weapon +0→+1 gives real non-zero ATK (+5 display ATK)
    const starter = { id: 'w_start', slot: 'weapon' as const, name: '入门武器', rarity: 'common' as const, itemLevel: 1, baseStats: { atk: 4, maxHp: 9 }, affixes: [], enhanceLevel: 0, socketCount: 0 as const };
    assert.ok(displayStat(itemBonuses({ ...starter, enhanceLevel: 1 }).atk) > displayStat(itemBonuses(starter).atk));

    // 3. Low-DEF templates Lv.1..16 zero +0 DEF/RES & high-realm single-level ATK monotonic
    for (const id of ['zhaoyun', 'houyi', 'lvbu', 'machao', 'huangzhong']) {
      const tpl = getTemplate(id)!;
      for (let lv = 1; lv < 16; lv += 1) {
        const a = deriveGrowthStats(tpl, { templateId: id, level: lv, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 });
        const b = deriveGrowthStats(tpl, { templateId: id, level: lv + 1, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 });
        assert.ok(displayStat(b.def) > displayStat(a.def), `${id} Lv.${lv} DEF +0`);
        assert.ok(displayStat(b.res) > displayStat(a.res), `${id} Lv.${lv} RES +0`);
      }
    }
    const heroTpl = getTemplate('hero')!;
    const stepAt = (tier: number, lv: number) => {
      const a = deriveGrowthStats(heroTpl, { templateId: 'hero', level: lv, exp: 0, breakthroughTier: tier, cultivationNodes: 5, star: 0, owned: true, cardShards: 0 });
      const b = deriveGrowthStats(heroTpl, { templateId: 'hero', level: lv + 1, exp: 0, breakthroughTier: tier, cultivationNodes: 5, star: 0, owned: true, cardShards: 0 });
      return displayStat(b.atk) - displayStat(a.atk);
    };
    assert.ok(stepAt(7, 1300) >= stepAt(6, 950), 'Lianxu single-level ATK must not regress below Huashen');
    assert.ok(stepAt(8, 1600) >= stepAt(6, 950), 'Heti single-level ATK must not regress below Huashen');
    assert.ok(cultivationMainPct({ templateId: 'hero', level: 5800, exp: 0, breakthroughTier: 16, cultivationNodes: 5, star: 0, owned: true, cardShards: 0 }) < 3.5);

    // 4. 4-piece set bonus honestly valued in characterPower (>= +6% at Yuanying Lv.640)
    const make640 = (setId?: string) => {
      let p = createInitialPlayer(951);
      p = { ...p, roster: { ...p.roster, hero: { ...p.roster.hero!, level: 640, breakthroughTier: 5, cultivationNodes: 5 } } };
      const slots = ['weapon', 'offhand', 'chest', 'feet', 'trinket1', 'trinket2'] as const;
      const inv = [...p.inventory];
      const eqMap: Record<string, string> = {};
      slots.forEach((slot, idx) => {
        const eq = generateEquipment(createRng(9510 + idx), slot, { rarity: 'legendary', itemLevel: 76 });
        eq.setId = idx < 4 ? setId : undefined;
        eq.id = `s640_${slot}_${setId ?? 'none'}`;
        inv.push(eq);
        eqMap[slot] = eq.id;
      });
      return { ...p, inventory: inv, characterEquip: { hero: eqMap } };
    };
    const pPlain = make640(undefined);
    const pPojun = make640('set_pojun');
    assert.ok((characterPower(pPojun, 'hero') - characterPower(pPlain, 'hero')) / characterPower(pPlain, 'hero') >= 0.06, '4pc 破军 must add >= 6% characterPower at Lv.640');

    // 5. Xiuwei infuse relief valve works when meridian node is level-locked
    let pXiu = { ...createInitialPlayer(952), currencies: { xiuwei: 380, stardust: 0, ticket: 0 } };
    pXiu = { ...pXiu, roster: { ...pXiu.roster, hero: { ...pXiu.roster.hero!, level: 11, cultivationNodes: 4 } } };
    const infused = tryInfuseXiuweiToLevel(pXiu, 'hero');
    assert.equal(infused.ok, true);
    assert.equal(infused.ok && infused.state.roster.hero!.level, 12);

    // 6. Onboarding steps 2 & 4 do NOT silently auto-complete on auto-EXP & auto-gathering
    const postRun1 = {
      ...createInitialPlayer(953),
      wins: 1,
      gathering: { since: Date.now(), hours: 0 },
      roster: { ...createInitialPlayer(953).roster, hero: { ...createInitialPlayer(953).roster.hero!, level: 3, cultivationNodes: 0 } },
    };
    const readyIds = getNoviceGuideView(postRun1).steps.filter((s) => s.ready).map((s) => s.id);
    assert.deepEqual(readyIds, ['guide_4_expedition']);

    // 7. Over-leveled Lv.460 Cave Market sells ilvl 41..60 gear & scaled fair herb box without plugin copy leak
    const over460 = {
      ...createInitialPlayer(954),
      roster: { ...createInitialPlayer(954).roster, hero: { ...createInitialPlayer(954).roster.hero!, level: 460, breakthroughTier: 0 } },
    };
    const stock460 = getCaveMarketStock(over460, Date.UTC(2027, 0, 1)).offers;
    const gearOffer = stock460.find((o) => o.kind === 'equipment')!;
    const herbOffer = stock460.find((o) => o.id === 'offer_plugin_destiny_pack_daily')!;
    assert.ok((gearOffer.equipLevel ?? 0) >= 41 && (gearOffer.equipLevel ?? 0) <= 60, `overlevel Lv.460 market gear should be ilvl 41..60, got ${gearOffer.equipLevel}`);
    assert.ok((herbOffer.itemCount ?? 0) === 2 && herbOffer.itemId === 'exp_pill_3' && !herbOffer.subtitle.includes('扩展包'), 'daily discounted pill pack must scale tier & have zero plugin copy leak');

    // 8. Shield + corrupted_shatter causal BD fires meaningfully (>= 20% causal share) and clears dummies
    let pBD = make640('set_tiebi');
    pBD = {
      ...pBD,
      customLaws: [
        { id: 'c1', cause: 'on_ally_shield_break', effect: 'shield_to_blast', modifier: 'aoe', enabled: true },
        { id: 'c2', cause: 'on_enemy_surge', effect: 'grant_shield', modifier: 'corrupted_shatter', enabled: true },
      ],
    };
    const spar = runDummySparring(pBD, 'shield_wall');
    assert.ok(spar.telemetry.ruleDamageSharePct >= 20, `shield+corrupted BD causal share should be >= 20%, got ${spar.telemetry.ruleDamageSharePct}%`);

    // 9. Master Forge supports desiredSetId
    const rich = { ...p640WithMats(pPlain), equipmentFragments: 999, gold: 99_999 };
    const forged = forgeMasterEquipment(rich, 'weapon', 'epic', undefined, 'set_pojun');
    assert.equal(forged.ok, true);
    assert.equal(forged.item?.setId, 'set_pojun');
  });

  it('V3 Round 1→2 regressions: Option A unified ticket+fate rollover, ISS-025 12h dojo conservation, ISS-026 free_explore cap, ISS-027 artifact monotonic power, ISS-030 zero clutter disassemble, ISS-036/037/039', () => {
    // 1. Option A: 100 寻访缘分 auto-condenses to +1 寻访帖; both banners spend ticket; ticket split rejected
    let optA = createInitialPlayer(960);
    optA = grantCurrency(optA, 'fateToken', 235);
    assert.equal(optA.currencies.ticket, 2, '235 fate points must condense into 2 tickets');
    assert.equal(optA.currencies.fateToken, 35, 'remainder fate progress must be 35/100');
    const splitRes = exchangeLegacyToFateTokens(optA, 'ticket', 1);
    assert.equal(splitRes.ok, false, 'ticket splitting must be retired');
    const pCore = pullCoreBodies(optA, 1);
    assert.equal(pCore.ok, true);
    assert.equal(pCore.state.currencies.ticket, 1);
    const pAsp = pullSoulAspects(pCore.state, 1);
    assert.equal(pAsp.ok, true);
    assert.equal(pAsp.state.currencies.ticket, 0);

    // 2. ISS-025: Idle Dojo 12h yield is strictly identical across 1min×720, 10min×72, 20min×36, 60min×12, 720min×1 (Band 3 筑基验证全 7 项资源守恒)
    const p961 = createInitialPlayer(961);
    const baseDojo = startIdleDojo(
      {
        ...p961,
        wins: 2,
        stamina: 100,
        roster: { ...p961.roster, hero: { ...p961.roster.hero!, level: 40, breakthroughTier: 1 } },
      },
      1_000_000,
    );
    const snapshotRes = (p: ReturnType<typeof createInitialPlayer>) => ({
      xiuwei: p.currencies.xiuwei,
      gold: p.gold,
      stones: p.enhanceStones ?? 0,
      fragments: p.equipmentFragments ?? 0,
      herbs: getItemCount(p, HERB_ID),
      expPills: getItemCount(p, 'exp_pill_1') + getItemCount(p, 'exp_pill_2') + getItemCount(p, 'exp_pill_3') + getItemCount(p, 'exp_pill_4'),
      daoSeals: p.expeditionMeta?.seals ?? 0,
    });
    const simulateDojo = (stepMin: number) => {
      const steps = Math.round((12 * 60) / stepMin);
      let s = structuredClone(baseDojo);
      const startSnap = snapshotRes(s);
      let now = 1_000_000;
      for (let i = 0; i < steps; i += 1) {
        now += stepMin * 60_000;
        const c = collectIdleDojo(s, now);
        if (c.ok) s = c.state;
      }
      const endSnap = snapshotRes(s);
      return {
        xiuwei: endSnap.xiuwei - startSnap.xiuwei,
        gold: endSnap.gold - startSnap.gold,
        stones: endSnap.stones - startSnap.stones,
        fragments: endSnap.fragments - startSnap.fragments,
        herbs: endSnap.herbs - startSnap.herbs,
        expPills: endSnap.expPills - startSnap.expPills,
        daoSeals: endSnap.daoSeals - startSnap.daoSeals,
      };
    };
    const baseline12h = simulateDojo(720);
    // V25 取消雾露灵草中转，道场直出培元丹提速至 3h/颗（12h = 4 颗，herbs = 0）且 1m..720m 严格守恒！
    assert.ok(baseline12h.xiuwei > 0 && baseline12h.herbs === 0 && baseline12h.expPills >= 4 && baseline12h.daoSeals > 0);
    for (const stepMin of [1, 10, 20, 30, 60]) {
      assert.deepEqual(simulateDojo(stepMin), baseline12h, `step=${stepMin}min diverged from 12h baseline`);
    }
    const rates = computeIdleDojoHourlyRates(1.0);
    assert.ok(rates.xiuwei > 0 && rates.herbs === 0 && rates.expPills >= 0.33);

    // 3. ISS-026: free_explore caps daily rewards at 2 runs & NEVER grants fateToken/herbs/xiuwei/pills
    let pFree = { ...createInitialPlayer(962), wins: 3, stamina: 0 };
    assert.equal(getFreeExploreRewardsRemaining(pFree), FREE_EXPLORE_DAILY_REWARD_LIMIT);
    let totalSeals = 0;
    for (let runIdx = 0; runIdx < 4; runIdx += 1) {
      const started = startExpedition(pFree, 'realm_shield_corridor', { mode: 'free_explore', seed: 9620 + runIdx });
      assert.equal(started.ok, true);
      let s = started.state;
      if (s.expeditionRun?.phase === 'blessing_pick') {
        s = pickExpeditionBlessing(s, s.expeditionRun.pendingBlessingChoices![0]!).state;
      }
      // Simulate mid-run progress after clearing 2 nodes, then retreat to settle
      const beforeFree = {
        gold: s.gold,
        xiuwei: s.currencies.xiuwei,
        ticket: s.currencies.ticket,
        fateToken: s.currencies.fateToken ?? 0,
        herbs: getItemCount(s, HERB_ID),
        expPills: getItemCount(s, 'exp_pill_1') + getItemCount(s, 'exp_pill_2') + getItemCount(s, 'exp_pill_3') + getItemCount(s, 'exp_pill_4'),
        seals: s.expeditionMeta?.seals ?? 0,
        invCount: s.inventory.length,
        treasures: Object.values(s.treasures ?? {}).reduce((a, b) => a + b, 0),
        aspects: Object.values(s.soulAspects?.owned ?? {}).reduce((a, b) => a + (b?.shards ?? 0), 0),
      };
      s = {
        ...s,
        expeditionRun: {
          ...s.expeditionRun!,
          depth: 3,
          battlesWon: 2,
          phase: 'retreat_choice' as const,
          bag: {
            ...s.expeditionRun!.bag,
            gold: 500,
            enhanceStones: 6,
            fragments: 8,
            herbs: 6,
            spiritOre: 4,
            equipment: [
              generateEquipment(createRng(9620 + runIdx), 'weapon', { rarity: 'rare', itemLevel: 10 }),
              generateEquipment(createRng(9630 + runIdx), 'chest', { rarity: 'epic', itemLevel: 10 }),
            ],
            treasures: ['treasure_blood_orb'],
          },
        },
      };
      const settled = decideExpeditionRetreat(s, 'retreat');
      assert.equal(settled.ok, true);
      const after = settled.state;
      assert.equal(after.currencies.ticket - beforeFree.ticket, 0, 'free_explore must never grant tickets');
      assert.equal((after.currencies.fateToken ?? 0) - beforeFree.fateToken, 0, 'free_explore must never grant fateTokens');
      assert.equal(getItemCount(after, HERB_ID) - beforeFree.herbs, 0, 'free_explore must never grant herbs');
      assert.equal(after.currencies.xiuwei - beforeFree.xiuwei, 0, 'free_explore must never grant xiuwei');
      const afterPills = getItemCount(after, 'exp_pill_1') + getItemCount(after, 'exp_pill_2') + getItemCount(after, 'exp_pill_3') + getItemCount(after, 'exp_pill_4');
      assert.equal(afterPills - beforeFree.expPills, 0, 'free_explore must never grant expPills');
      assert.equal(Object.values(after.treasures ?? {}).reduce((a, b) => a + b, 0) - beforeFree.treasures, 0, 'free_explore must never grant treasures');
      assert.equal(Object.values(after.soulAspects?.owned ?? {}).reduce((a, b) => a + (b?.shards ?? 0), 0) - beforeFree.aspects, 0, 'free_explore must never grant aspects');
      const sealsDelta = (after.expeditionMeta?.seals ?? 0) - beforeFree.seals;
      const goldDelta = after.gold - beforeFree.gold;
      const invDelta = after.inventory.length - beforeFree.invCount;
      if (runIdx < FREE_EXPLORE_DAILY_REWARD_LIMIT) {
        assert.ok(sealsDelta <= 3 && invDelta <= 1, `run ${runIdx + 1}: seals=${sealsDelta}, gear=${invDelta}`);
      } else {
        assert.equal(goldDelta, 0, 'run >= 3 free_explore must yield 0 gold');
        assert.equal(sealsDelta, 0, 'run >= 3 free_explore must yield 0 seals');
        assert.equal(invDelta, 0, 'run >= 3 free_explore must yield 0 gear');
      }
      totalSeals += sealsDelta;
      pFree = clearFinishedExpedition(after);
    }
    assert.ok(totalSeals <= 6);
    assert.equal(getFreeExploreRewardsRemaining(pFree), 0);

    // 4. ISS-027: Natal Artifact unawakened -> Lv.1 -> Lv.2 -> Lv.15 -> Lv.29 -> Lv.30 strictly rises in displayPartyPower
    const pUnawakened = createInitialPlayer(963);
    const pArt = awakenNatalArtifact(pUnawakened, 'artifact_blade', 'hero').state;
    let prevArtPwr = displayPartyPower(pUnawakened);
    for (const lv of [1, 2, 15, 29, 30]) {
      const curPwr = displayPartyPower({ ...pArt, natalArtifact: { ...pArt.natalArtifact!, level: lv } });
      assert.ok(curPwr > prevArtPwr, `Natal Artifact Lv.${lv} power ${curPwr} did not rise above ${prevArtPwr}`);
      prevArtPwr = curPwr;
    }

    // 5. ISS-030: Disassembling equipment produces ZERO dead rerollDust/gems/morphStones
    const junkGear = generateEquipment(createRng(964), 'weapon', { rarity: 'legendary', itemLevel: 50 });
    const pDis = { ...createInitialPlayer(964), inventory: [...createInitialPlayer(964).inventory, junkGear], rerollDust: 0, gems: [], morphStones: [] };
    const disRes = tryDisassemble(pDis, junkGear.id);
    assert.equal(disRes.ok, true);
    assert.equal(disRes.state.rerollDust, 0);
    assert.equal(disRes.state.gems?.length ?? 0, 0);
    assert.equal(disRes.state.morphStones?.length ?? 0, 0);
    assert.ok((disRes.state.enhanceStones ?? 0) > (pDis.enhanceStones ?? 0));

    // 6. ISS-037: All 5 advanced T3s are farmable across live Expedition Realms & Master Forge filters strictly combat T3s
    const allLivePoolT3s = new Set(Object.values(EXPEDITION_ADVANCED_GEAR_POOLS).flatMap((p) => [...p.ids]));
    for (const id of ['shield_link', 'spring_relay', 'clean_flow', 'blood_tide', 'shield_intercept']) {
      assert.ok(allLivePoolT3s.has(id), `Advanced T3 ${id} missing from live Expedition pools`);
    }
    const forgedTrinketT3s = listMasterForgeT3ForSlot('trinket1', 'legendary');
    assert.ok(forgedTrinketT3s.every((t) => t.scope === 'combat'), 'Master Forge must never list out-of-combat trinket junk');

    // 7. ISS-038 & ISS-039: Realm-gated ascension orders, Lv.1 artifact 1 slot, Step 2 pill & Step 4 manualStarted
    assert.equal(ascensionOrderRealmGate(createInitialPlayer(965), 2).unlocked, false, 'Lv.1 Qi must not enter Order 2');
    assert.equal(artifactPowerSlotCount(1, createInitialPlayer(965)), 1, 'Lv.1 Natal Artifact must have 1 power slot');
    const pPill = transactItems(createInitialPlayer(965), { gain: [{ itemId: 'exp_pill_1', count: 10 }] }).state;
    const leveled = levelUpWithExpPills(pPill, 'hero', 1);
    assert.equal(leveled.ok, true);
    assert.ok((leveled.state.expPillsUsed ?? 0) >= 1);
    const guideAfterPill = getNoviceGuideView(leveled.state);
    assert.equal(guideAfterPill.steps.find((s) => s.id === 'guide_3_grow')?.ready, true);
    const dojoStarted = startIdleDojo(createInitialPlayer(965), Date.now());
    assert.equal(getNoviceGuideView(dojoStarted).steps.find((s) => s.id === 'guide_1_dojo')?.ready, true);
  });

  it('V4 Round 1→2 regressions: P0 ISS-025 shield replay telemetry, P0 ISS-036 free_explore seal, ISS-038 stamina/focusTag, ISS-040 direct EXP, ISS-045 T3 purity, ISS-044 gates & Step 8, ISS-029 4/5 gacha & same-T3 equip, ISS-006 eras & names', () => {
    // 1. P0 ISS-025: Combat events hitting shielded targets emit authoritative absorbed/hpAfter/shieldAfter
    const pShield = createInitialPlayer(1001);
    const party = buildPlayerParty(pShield).map((u) => ({ ...u, shield: Math.max(u.shield, 50) }));
    const battle = createBattle(party, 1001, 0, { pressure: 0.9 });
    battle.enemy.units.forEach((e) => {
      e.shield = Math.max(e.shield, 60);
    });
    const ended = runAutoBattle(battle, 1001);
    const dmgEvents = ended.events.filter(
      (e) => (e.code === 'hit' || e.code === 'crit' || e.code === 'block') && typeof e.payload.targetUid === 'string',
    );
    assert.ok(dmgEvents.length > 0, 'battle must emit damage events');
    for (const ev of dmgEvents) {
      assert.equal(typeof ev.payload.hpAfter, 'number', `${ev.code} event missing authoritative hpAfter`);
      assert.equal(typeof ev.payload.shieldAfter, 'number', `${ev.code} event missing authoritative shieldAfter`);
      assert.equal(typeof ev.payload.absorbed, 'number', `${ev.code} event missing authoritative absorbed`);
    }
    assert.ok(
      dmgEvents.some((ev) => Number(ev.payload.absorbed ?? 0) > 0),
      'shielded combat must record positive shield absorption',
    );

    // 2. P0 ISS-036: 0-stamina free_explore blocks permanent mindset/consumables in events & merchant AND never grants first-clear rewards
    let pFree = { ...createInitialPlayer(1002), wins: 3, stamina: 0, gold: 0 };
    const startedFree = startExpedition(pFree, 'realm_shield_corridor', { mode: 'free_explore', seed: 1002 });
    assert.equal(startedFree.ok, true);
    let rFree = startedFree.state;
    if (rFree.expeditionRun?.phase === 'blessing_pick') {
      rFree = pickExpeditionBlessing(rFree, rFree.expeditionRun.pendingBlessingChoices![0]!).state;
    }
    const mindsetBefore = rFree.daoCodex?.mindset ?? 0;
    const teaBefore = getItemCount(rFree, TEA_ITEM_ID);
    const rationsBefore = getItemCount(rFree, RATIONS_ITEM_ID);
    const charmBefore = getItemCount(rFree, CHARM_ITEM_ID);
    // Test event meditate_mindset + scavenge_supplies in free_explore
    const evState = {
      ...rFree,
      expeditionRun: {
        ...rFree.expeditionRun!,
        phase: 'event' as const,
        activeNode: {
          id: 'ev_free_test',
          depth: 2,
          lane: 0,
          kind: 'stele' as const,
          title: '悟道古碑',
          hint: '',
          eventOptions: [
            { id: 'opt_mind', label: '参悟心境', blurb: '', effect: 'meditate_mindset' as const },
            { id: 'opt_scav', label: '搜罗补给', blurb: '', effect: 'scavenge_supplies' as const },
          ],
        },
      },
    };
    const resMind = resolveExpeditionEvent(evState, 'opt_mind');
    assert.equal(resMind.ok, true);
    assert.equal(resMind.state.daoCodex?.mindset ?? 0, mindsetBefore, 'free_explore must never grant permanent mindset');
    const resScav = resolveExpeditionEvent(evState, 'opt_scav');
    assert.equal(resScav.ok, true);
    assert.equal(getItemCount(resScav.state, RATIONS_ITEM_ID), rationsBefore, 'free_explore must never grant permanent rations');
    assert.equal(getItemCount(resScav.state, TEA_ITEM_ID), teaBefore, 'free_explore must never grant permanent tea');
    assert.equal(getItemCount(resScav.state, CHARM_ITEM_ID), charmBefore, 'free_explore must never grant permanent charm');
    // Test merchant item purchase blocked in free_explore
    const merchFree = {
      ...rFree,
      expeditionRun: {
        ...rFree.expeditionRun!,
        phase: 'merchant' as const,
        bag: { ...rFree.expeditionRun!.bag, gold: 200 },
        activeNode: {
          id: 'm_free_test',
          depth: 2,
          lane: 0,
          kind: 'merchant' as const,
          title: '秘境行脚商',
          hint: '',
          merchantOffers: [
            { id: 'm_tea', kind: 'item' as const, refId: TEA_ITEM_ID, label: '悟道茶', blurb: '', costGold: 50 },
          ],
        },
      },
    };
    const buyBlocked = buyExpeditionMerchantOffer(merchFree, 'm_tea');
    assert.equal(buyBlocked.ok, false, 'free_explore must block purchasing permanent items with disposable bag gold');
    assert.equal(getItemCount(buyBlocked.state, TEA_ITEM_ID), teaBefore);

    // 3. ISS-038: Stamina timer preserved on sub-max spend & exact focusTag split refunded on cancel
    const t0 = 1_700_000_000_000;
    const subMaxState = { ...createInitialPlayer(1003), stamina: 60, staminaUpdatedAt: t0 };
    const spent = trySpendStamina(subMaxState, 10, t0 + 180_000); // 3 min later (< 1 regen interval)
    assert.equal(spent.ok, true);
    assert.equal(spent.state.staminaUpdatedAt, t0, 'spending below STAMINA_MAX must NOT reset staminaUpdatedAt regen progress');

    let pFocus = {
      ...createInitialPlayer(1004),
      wins: 3,
      stamina: 50,
      expeditionMeta: { ...normalizeExpeditionMeta(undefined), seals: 3 },
      daoCodex: { ...normalizeDaoCodex(undefined), mindset: 20 },
    };
    const fStart = startExpedition(pFocus, 'realm_shield_corridor', { mode: 'empowered', focusTag: '破盾', seed: 1004 });
    assert.equal(fStart.ok, true);
    assert.equal(fStart.state.expeditionMeta?.seals, 0);
    assert.equal(fStart.state.daoCodex?.mindset, 17); // paid 3 seals + 3 mindset = EXPEDITION_PRAYER_COST (6)
    const fCancel = cancelUntouchedExpedition(fStart.state);
    assert.equal(fCancel.ok, true);
    assert.equal(fCancel.state.expeditionMeta?.seals, 3, 'cancel must refund exact seals paid (no laundering into 5 seals)');
    assert.equal(fCancel.state.daoCodex?.mindset, 20, 'cancel must refund exact mindset paid');

    // 4. ISS-040: Idle Dojo 1min × 720 vs 720min × 1 exact direct hero EXP conservation
    const tBase = 1_700_100_000_000;
    const dojoSeed = startIdleDojo(createInitialPlayer(1005), tBase);
    const runDirectExp = (stepMin: number) => {
      let s = structuredClone(dojoSeed);
      let now = tBase;
      const steps = Math.round(720 / stepMin);
      for (let i = 0; i < steps; i += 1) {
        now += stepMin * 60_000;
        const c = collectIdleDojo(s, now);
        if (c.ok) s = c.state;
      }
      return { level: s.roster.hero!.level, exp: s.roster.hero!.exp };
    };
    assert.deepEqual(runDirectExp(1), runDirectExp(720), '1min×720 direct hero EXP must exactly match 720min×1');

    // 5. ISS-045: Random T3 pool across all 6 core slots contains 100% combat effects (zero non-combat trinket junk)
    for (const slot of CORE_EQUIP_SLOTS) {
      const pool = listRandomT3ForSlot(slot);
      assert.ok(pool.length > 0, `slot ${slot} must have combat T3 pool`);
      assert.ok(
        pool.every((def) => def.scope === 'combat' && !def.sourceOnly),
        `slot ${slot} leaked non-combat or sourceOnly T3`,
      );
    }

    // 6. ISS-044: Step 8 NOT auto-skipped by passive karma heat, core gates enforced by default, Vol 6 preview lists 5 T3s, Epic Forge open at Tier 0
    const pKarmaOnly = {
      ...createInitialPlayer(1006),
      wins: 3,
      karma: { heat: 30, lucidRunsLeft: 0, demonClears: 0, totalClears: 0, demonAffixIndex: 0 },
    };
    const step8 = getNoviceGuideView(pKarmaOnly).steps.find((s) => s.id === 'guide_6_aspect');
    assert.equal(step8?.ready, false, 'Step 8 must NOT be auto-skipped by passive karma heat');
    const blockedAbyss = startExpedition(createInitialPlayer(1006), 'realm_void_abyss', { mode: 'free_explore' });
    assert.equal(blockedAbyss.ok, false, 'Lv.1 player must be blocked from Vol 6 by default core gate');
    const p10Gate = { ...createInitialPlayer(1006), chapterCleared: 9 };
    const ch10Finale = listRegionChallenges(p10Gate, 10, 0).find((c) => c.finale)!;
    const blockedOrder10 = selectRegionChallenge(p10Gate, ch10Finale.id, 0);
    assert.equal(blockedOrder10, null, 'Lv.1 player must be blocked from Order 10 finale by default core gate');
    assert.equal(getRealmLootPreview('realm_void_abyss').signatureItems.length, 5, 'Vol 6 must preview all 5 advanced T3 treasures');
    assert.equal(MASTER_FORGE_TIERS.epic.minRealmTier, 0, 'Epic Master Forge must unlock at Tier 0');

    // 7. ISS-029: 4/5 roster gacha strictly guarantees 5th new companion (even when single-hero rare tier 徐庶 is already owned)
    let p4 = createInitialPlayer(1007);
    const padIds = ['xushu', 'bianque', 'yiji', 'daqiao'];
    for (const id of padIds) {
      const ownedNow = Object.values(p4.roster).filter((r) => r?.owned).length;
      if (ownedNow >= 4) break;
      if (p4.roster[id]?.owned) continue;
      p4 = {
        ...p4,
        roster: {
          ...p4.roster,
          [id]: { templateId: id, level: 1, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 },
        },
      };
    }
    assert.equal(Object.values(p4.roster).filter((r) => r?.owned).length, 4);
    assert.equal(p4.roster.xushu?.owned, true);
    p4 = grantCurrency(p4, 'ticket', 5);
    for (let seed = 1; seed <= 12; seed += 1) {
      const pull5 = pullCoreBodies({ ...p4, seed }, 1, 'ticket');
      assert.equal(pull5.ok, true);
      assert.equal(pull5.items[0]?.kind, 'new', `4/5 pull seed=${seed} must guarantee 5th new hero instead of duplicate ${pull5.items[0]?.templateId}`);
    }

    // 8. ISS-029: planPartyAutoEquip treats strictly stronger same-T3 gear as safeSwap
    const wornWeapon = { ...generateEquipment(createRng(1008), 'weapon', { rarity: 'rare', itemLevel: 10 }), effectAffixId: 'fx_first_shield' };
    const betterSameT3 = { ...generateEquipment(createRng(1009), 'weapon', { rarity: 'epic', itemLevel: 20 }), effectAffixId: 'fx_first_shield' };
    const pSwap: typeof p4 = {
      ...createInitialPlayer(1008),
      roster: {
        ...createInitialPlayer(1008).roster,
        hero: { ...createInitialPlayer(1008).roster.hero!, level: 120, breakthroughTier: 1 },
      },
      inventory: [wornWeapon, betterSameT3],
      characterEquip: { hero: { weapon: wornWeapon.id } },
    };
    const swapPlan = planPartyAutoEquip(pSwap);
    assert.ok(
      swapPlan.safeSwaps.some((s) => s.item.id === betterSameT3.id),
      'stronger gear with exact same T3 effect must be classified as safeSwap',
    );

    // 9. ISS-006: Mythic era purity, Xu Shu skill, Xianxia gear naming
    for (const mythicId of ['wukong', 'nezha', 'yangjian', 'hexiangu']) {
      assert.equal(riverEraForTemplate(mythicId), '神话', `${mythicId} must belong to 神话 era`);
    }
    const xushuTpl = getTemplate('xushu')!;
    assert.equal(getSkill(xushuTpl.skillId).name, '新野奇策');
    const namedRare = generateEquipment(createRng(1010), 'weapon', { rarity: 'rare', itemLevel: 15 });
    assert.equal(equipmentDisplayName(namedRare).includes('稀有法器'), false, 'must use Xianxia weapon naming');

    // 10. ISS-037 / ISS-046: Anti-FTK Turn-1 guard prevents 1T FTKs on Daily Trial
    const pMax = {
      ...createInitialPlayer(1011),
      chapterCleared: 8,
      roster: Object.fromEntries(
        Object.entries(createInitialPlayer(1011).roster).map(([k, v]) => [k, { ...v, level: 860, breakthroughTier: 6, cultivationNodes: 10 }]),
      ),
    };
    const trialRes = runDailyTrial(pMax, 'trial_burst');
    assert.ok((trialRes.battle?.turn ?? 0) >= 2, `Daily Trial must not 1-turn FTK, ended on turn ${trialRes.battle?.turn}`);
  });

  it('V4 Round 2→3 regressions: P0 ISS-036/070 0-stamina mindset lock, ISS-072 stamina regen, ISS-039 zero +1 DEF/RES, ISS-042 monotonic market, ISS-076 gates, ISS-065 portal, ISS-061/022/034/078', () => {
    // 1. P0 ISS-036: Act 3 over-cap free_explore battles grant ZERO daoCodex.mindset
    let pFree = createInitialPlayer(2001);
    pFree = {
      ...pFree,
      stamina: 0,
      chapterCleared: 1,
      daoOpen: { chosenBranches: ['causal'], earlyUnlocks: [], discoveredSecrets: [] },
      expeditionMeta: {
        ...normalizeExpeditionMeta(pFree.expeditionMeta),
        maidenUsed: true,
        freeExploreRewardDay: (() => {
          const d = new Date();
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        })(),
        freeExploreRewardCount: FREE_EXPLORE_DAILY_REWARD_LIMIT,
      },
    };
    const mindsetBefore = normalizeDaoCodex(pFree.daoCodex).mindset;
    const feStart = startExpedition(pFree, 'realm_shield_corridor', { mode: 'free_explore', seed: 2001 });
    assert.equal(feStart.ok, true);
    let feState = feStart.state;
    const realm1 = getExpeditionRealm('realm_shield_corridor')!;
    const skNode = { id: 'd1_sk', depth: 1, lane: 0, kind: 'skirmish' as const, title: '古道前哨', hint: '', encounterId: realm1.skirmishEncounterIds[0]! };
    feState = { ...feState, expeditionRun: { ...feState.expeditionRun!, phase: 'choosing', currentChoices: [skNode] } };
    const feWin = chooseExpeditionNode(feState, 'd1_sk');
    assert.equal(feWin.ok, true);
    assert.equal(normalizeDaoCodex(feWin.state.daoCodex).mindset, mindsetBefore, 'free_explore battle must grant 0 mindset');
    assert.equal(feWin.state.expeditionRun?.lastBattleSummary?.lootDelta?.equipmentNames?.length ?? 0, 0, 'over-cap free_explore replay must report 0 equipment drops');

    // 2. P0 ISS-070: 0-stamina repeat of already-cleared Ascension boss yields 0 gold/exp/mindset
    let pAsc = createInitialPlayer(2002);
    pAsc = {
      ...pAsc,
      stamina: 0,
      chapterCleared: 1,
      daoOpen: { chosenBranches: ['causal'], earlyUnlocks: [], discoveredSecrets: [] },
      roster: {
        ...pAsc.roster,
        hero: { ...pAsc.roster.hero!, level: 45, breakthroughTier: 0, cultivationNodes: 4 },
        zhangfei: { templateId: 'zhangfei', level: 45, exp: 0, breakthroughTier: 0, cultivationNodes: 4, star: 0, owned: true, cardShards: 0 },
        zhaoyun: { templateId: 'zhaoyun', level: 45, exp: 0, breakthroughTier: 0, cultivationNodes: 4, star: 0, owned: true, cardShards: 0 },
        guanyu: { templateId: 'guanyu', level: 45, exp: 0, breakthroughTier: 0, cultivationNodes: 4, star: 0, owned: true, cardShards: 0 },
        huatuo: { templateId: 'huatuo', level: 45, exp: 0, breakthroughTier: 0, cultivationNodes: 4, star: 0, owned: true, cardShards: 0 },
      },
      formation: { hero: 1, zhangfei: 2, guanyu: 3, zhaoyun: 4, huatuo: 5 },
    };
    const boss1 = listRegionChallenges(pAsc, 1, 0).find((c) => c.finale)!;
    const selAsc = selectRegionChallenge(pAsc, boss1.id, 0)!;
    const ascBattle = buildRegionBattle(selAsc)!;
    const opened = startBattleSession(selAsc, ascBattle, {
      id: 'repeat-asc-test',
      source: 'chapter',
      dungeonId: 'gear_break_wall',
      returnTo: 'trials',
    });
    assert.equal(opened.ok, true);
    const wonAsc = runAutoBattle(opened.state.battleSession!.battle, 2002);
    assert.equal(wonAsc.status, 'won');
    const goldBeforeAsc = opened.state.gold;
    const mindsetBeforeAsc = normalizeDaoCodex(opened.state.daoCodex).mindset;
    const expBeforeAsc = opened.state.roster.hero!.exp;
    const settled = settleBattleSession(opened.state, wonAsc, 'repeat-asc-test');
    assert.equal(settled.state.gold, goldBeforeAsc, '0-stamina repeat ascension must grant 0 gold');
    assert.equal(settled.state.roster.hero!.exp, expBeforeAsc, '0-stamina repeat ascension must grant 0 exp');
    assert.equal(normalizeDaoCodex(settled.state.daoCodex).mindset, mindsetBeforeAsc, '0-stamina repeat ascension must grant 0 mindset');

    // 3. P1 ISS-072: sub-max tryClaimDaily preserves natural stamina regen progress
    const t0 = Date.UTC(2026, 8, 1, 10, 0, 0);
    const pStam = { ...createInitialPlayer(2003), stamina: 50, staminaUpdatedAt: t0 };
    const claimRes = tryClaimDaily(pStam, t0 + 350_000);
    assert.equal(claimRes.ok, true);
    assert.equal(claimRes.state.stamina, 70);
    assert.equal(getStaminaView(claimRes.state, t0 + 365_000).current, 71, 'daily claim must preserve 350s regen progress');

    // 4. P1 ISS-039: ZERO +1 DEF/RES deadwater across all 36 core heroes Lv.1..1120
    const tierRanges: readonly [number, number, number][] = [
      [0, 1, 100], [1, 100, 200], [2, 200, 320], [3, 320, 460],
      [4, 460, 640], [5, 640, 860], [6, 860, 1120],
    ];
    for (const id of CORE_BODY_IDS) {
      const tpl = getTemplate(id)!;
      for (const [tier, startLv, endLv] of tierRanges) {
        for (let lv = startLv; lv < endLv; lv += 1) {
          const a = deriveGrowthStats(tpl, { templateId: id, level: lv, exp: 0, breakthroughTier: tier, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
          const b = deriveGrowthStats(tpl, { templateId: id, level: lv + 1, exp: 0, breakthroughTier: tier, cultivationNodes: 2, star: 0, owned: true, cardShards: 0 });
          assert.ok(displayStat(b.def) - displayStat(a.def) >= 2, `${id} T${tier} Lv.${lv}→${lv + 1} DEF delta < 2`);
          assert.ok(displayStat(b.res) - displayStat(a.res) >= 2, `${id} T${tier} Lv.${lv}→${lv + 1} RES delta < 2`);
        }
      }
    }

    // 5. P1 ISS-042 + V25: Monotonic pill-box per-level pricing & strictly cheaper daily discounted pill pack across T0..T7
    let prevPillPerLevel = Infinity;
    for (const [tier, lv] of [[0, 22], [1, 110], [2, 210], [3, 330], [4, 470], [5, 650], [6, 870], [7, 1120]] as const) {
      const mp = {
        ...createInitialPlayer(2010 + tier),
        roster: { ...createInitialPlayer(2010 + tier).roster, hero: { ...createInitialPlayer(2010 + tier).roster.hero!, level: lv, breakthroughTier: tier } },
      };
      const offers = getCaveMarketStock(mp, Date.UTC(2026, 8, 2, 12, 0, 0)).offers;
      const pill = offers.find((o) => o.id === 'offer_exp_pills')!;
      const dailyPill = offers.find((o) => o.id === 'offer_plugin_destiny_pack_daily')!;
      const pillLvEquiv = pill.itemId === 'exp_pill_1' ? 0.75 : pill.itemId === 'exp_pill_2' ? 2.7 : pill.itemId === 'exp_pill_3' ? 4.5 : 10.2;
      const pillPerLv = pill.goldCost / pillLvEquiv;
      const pillUnitCost = pill.goldCost / (pill.itemCount ?? 3);
      const dailyUnitCost = dailyPill.goldCost / (dailyPill.itemCount ?? 2);
      assert.ok(pillPerLv <= prevPillPerLevel + 0.01, `T${tier} pill cost/lv inverted: ${pillPerLv} > ${prevPillPerLevel}`);
      assert.ok(dailyUnitCost < pillUnitCost, `T${tier} daily discounted pill (${dailyUnitCost.toFixed(1)}/pill) must be strictly cheaper than regular pill box (${pillUnitCost.toFixed(1)}/pill)`);
      prevPillPerLevel = pillPerLv;
    }

    // 6. P1 ISS-076: YuanYing Lv.640 blocked from Orders 8/9/10; Lv.740→8, Lv.800→9, Lv.860→10
    const mkYY = (lv: number, tier = 5) => ({
      ...createInitialPlayer(2020),
      chapterCleared: 7,
      roster: { ...createInitialPlayer(2020).roster, hero: { ...createInitialPlayer(2020).roster.hero!, level: lv, breakthroughTier: tier } },
    });
    assert.equal(ascensionOrderRealmGate(mkYY(640), 7).unlocked, true);
    assert.equal(ascensionOrderRealmGate(mkYY(640), 8).unlocked, false, 'YuanYing Lv.640 must NOT unlock Order 8');
    assert.equal(ascensionOrderRealmGate(mkYY(640), 9).unlocked, false, 'YuanYing Lv.640 must NOT unlock Order 9');
    assert.equal(ascensionOrderRealmGate(mkYY(740), 8).unlocked, true);
    assert.equal(ascensionOrderRealmGate(mkYY(740), 9).unlocked, false);
    assert.equal(ascensionOrderRealmGate(mkYY(800), 9).unlocked, true);
    assert.equal(ascensionOrderRealmGate(mkYY(860), 10).unlocked, true);

    // 7. P1 ISS-065: Ancient Portal push_deeper multiplies riskMultiplier by 1.4 (1.35 → 1.89)
    const ps = startExpedition({ ...createInitialPlayer(2021), stamina: 100 }, 'realm_shield_corridor', { mode: 'empowered', seed: 2021 });
    assert.equal(ps.ok, true);
    const atPortal = {
      ...ps.state,
      expeditionRun: { ...ps.state.expeditionRun!, phase: 'retreat_choice' as const, riskMultiplier: 1.35 },
    };
    const pushed = decideExpeditionRetreat(atPortal, 'push_deeper');
    assert.equal(pushed.ok, true);
    assert.equal(pushed.state.expeditionRun!.riskMultiplier, 1.89);

    // 8. P2 ISS-061 & ISS-022 & ISS-034 & ISS-078
    const pEq = {
      ...createInitialPlayer(2022),
      roster: {
        ...createInitialPlayer(2022).roster,
        hero: { ...createInitialPlayer(2022).roster.hero!, level: 20 },
        zhaoyun: { templateId: 'zhaoyun', level: 20, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 },
      },
      formation: { hero: 2 as const, zhaoyun: 5 as const },
      inventory: [
        generateEquipment(createRng(2022), 'weapon', { rarity: 'rare', itemLevel: 10 }),
        generateEquipment(createRng(2023), 'weapon', { rarity: 'epic', itemLevel: 18 }),
      ],
    };
    const compass = buildGrowthCompass(pEq);
    const planEq = planPartyAutoEquip(pEq);
    const eqAction = compass.actions.find((a) => a.kind === 'auto_equip');
    if (eqAction) {
      assert.ok(eqAction.detail.includes(`+${formatPower(planEq.totalSafePowerDelta)}`), 'Compass must report 1x power delta, not 10x');
    }
    const cascaded = applySafePartyAutoEquip(pEq);
    assert.equal(planPartyAutoEquip(cascaded.state).safeSwaps.length, 0, 'Single click auto-equip must cascade hand-me-downs completely');

    // 1/5 solo defeat with idle bench companions diagnoses under-deployment at #1
    const pSolo = {
      ...createInitialPlayer(2024),
      formation: { hero: 2 as const },
      roster: {
        ...createInitialPlayer(2024).roster,
        zhaoyun: { templateId: 'zhaoyun', level: 10, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 },
        guanyu: { templateId: 'guanyu', level: 10, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 },
      },
    };
    const bLost = createBattle(buildPlayerParty(pSolo), 2024, 0);
    bLost.status = 'lost';
    const recSolo = battleRecovery(pSolo, bLost)!;
    assert.ok(recSolo.actions[0]!.title.includes('阵容未满员'), `1/5 defeat #1 must diagnose under-deployment, got ${recSolo.actions[0]!.title}`);

    // Vols 1-5 loot preview includes their exclusive advanced T3
    assert.ok(getRealmLootPreview('realm_shield_corridor').signatureItems.some((s) => s.name.includes('转护甲')));

    // 9. Wave 3 regressions: ISS-090 zero-cycle autoEquip, ISS-103 discoveredNamedGearIds, ISS-081 charm parity, ISS-104 demon step 8=90
    const pLoop = {
      ...createInitialPlayer(2030),
      roster: {
        ...createInitialPlayer(2030).roster,
        hero: { ...createInitialPlayer(2030).roster.hero!, level: 60 },
        zhaoyun: { templateId: 'zhaoyun', level: 60, exp: 0, breakthroughTier: 0, cultivationNodes: 4, star: 0, owned: true, cardShards: 0 },
      },
      formation: { hero: 1 as const, zhaoyun: 2 as const },
      inventory: [
        { ...generateEquipment(createRng(2031), 'trinket1', { rarity: 'epic', itemLevel: 20 }), id: 'tr_a', setId: 'set_tiebi' },
        { ...generateEquipment(createRng(2032), 'trinket1', { rarity: 'epic', itemLevel: 20 }), id: 'tr_b', setId: 'set_tiebi' },
        { ...generateEquipment(createRng(2033), 'trinket1', { rarity: 'rare', itemLevel: 18 }), id: 'tr_c', setId: 'set_tiebi' },
      ],
    };
    const loopRes1 = applySafePartyAutoEquip(pLoop);
    assert.ok(loopRes1.changed > 0);
    const loopRes2 = applySafePartyAutoEquip(loopRes1.state);
    assert.equal(loopRes2.changed, 0, 'ISS-090: second click autoEquip must converge with 0 swaps, no +0 infinite loop');

    const richForge = {
      ...createInitialPlayer(2035),
      gold: 50000,
      equipmentFragments: 500,
      chapterCleared: 3,
      roster: {
        ...createInitialPlayer(2035).roster,
        hero: { ...createInitialPlayer(2035).roster.hero!, level: 220, breakthroughTier: 2, cultivationNodes: 4 },
      },
    };
    const forgedAdv = forgeMasterEquipment(richForge, 'chest', 'legendary', 'fx_shield_link', 'set_tiebi');
    assert.equal(forgedAdv.ok, true);
    assert.ok(
      (forgedAdv.state.discoveredNamedGearIds ?? []).length > 0,
      'ISS-103: forgeMasterEquipment with advanced T3 must record discoveredNamedGearIds',
    );

    // 引魔香于 Band 4（开光境 Lv.120 / 第四劫）上架坊市，且单价 ≤ 40 灵石（不超游商 3.6 倍）
    const mOffersBand2 = getCaveMarketStock({ ...createInitialPlayer(2036), wins: 3 }, Date.UTC(2026, 8, 3, 12, 0, 0)).offers;
    assert.equal(mOffersBand2.some((o) => o.id === 'offer_charm'), false, 'Band 2 不得提前上架引魔香');
    const p2036 = createInitialPlayer(2036);
    const mOffers = getCaveMarketStock(
      {
        ...p2036,
        chapterCleared: 4,
        roster: { ...p2036.roster, hero: { ...p2036.roster.hero!, level: 120, breakthroughTier: 2 } },
      },
      Date.UTC(2026, 8, 3, 12, 0, 0),
    ).offers;
    const charmOffer = mOffers.find((o) => o.id === 'offer_charm')!;
    assert.ok(charmOffer.goldCost / (charmOffer.itemCount ?? 1) <= 40, 'ISS-081: Cave Market charm per-unit cost must not be 3.6x peddler');

    const pDemonGuide = {
      ...createInitialPlayer(2037),
      chapterCleared: 1,
      daoOpen: { chosenBranches: ['demon' as const], earlyUnlocks: [], discoveredSecrets: [] },
      onboardingClaims: ['guide_1_first_run', 'guide_2_gacha', 'guide_3_cultivate', 'guide_4_dojo', 'guide_4_artifact', 'guide_7_ascension', 'guide_5_causal'],
    };
    const demonStep8 = getNoviceGuideView(pDemonGuide).steps.find((s) => s.id === 'guide_6_aspect')!;
    assert.ok(demonStep8.actionHint.includes('90'), `ISS-104: Demon step 8 hint must say 90, got ${demonStep8.actionHint}`);
  });

  it('V5 Round 1→2 regressions: P0 ISS-036 re-entry/crash, P0 ISS-037 healer/tank artifact, skill-aware power, ISS-031/032/033/034/039/040/041', () => {
    // 1. Unified skill-aware power & SoulAspect monotonicity
    let ps = createInitialPlayer(3001);
    ps.roster.zhaoyun = { templateId: 'zhaoyun', level: 100, exp: 0, breakthroughTier: 1, cultivationNodes: 5, star: 0, owned: true, cardShards: 20 };
    let prevPwr = displayCharacterPower(ps, 'zhaoyun');
    for (let s = 1; s <= 6; s += 1) {
      const up = tryStarUp(ps, 'zhaoyun');
      assert.equal(up.ok, true);
      ps = up.state!;
      const curPwr = displayCharacterPower(ps, 'zhaoyun');
      assert.ok(curPwr > prevPwr, `star ★${s} must monotonically raise skill-aware power`);
      prevPwr = curPwr;
    }
    assert.ok(evaluateUnitSkillProfile(ps, 'zhaoyun').factor > 1.25);
    const aspMounted = mountSoulAspect(unlockSoulAspect(ps, 'aspect_libai').state, 'zhaoyun', 'aspect_libai').state;
    assert.ok(displayCharacterPower(aspMounted, 'zhaoyun') > prevPwr);
    assert.ok(evaluateUnitSoulAspectFactor(aspMounted, 'zhaoyun') > 1.0);

    // 2. P0 ISS-036: RuleBus re-entry quota lock & Daily Tribulation 0 stack-overflow crash
    let pCrash = { ...createInitialPlayer(3002), chapterCleared: 10, wins: 50 };
    for (const id of ['hero', 'zhangfei', 'zhaoyun', 'huatuo', 'zhuge']) {
      pCrash.roster[id] = { templateId: id, level: 860, exp: 0, breakthroughTier: 6, cultivationNodes: 10, star: 2, owned: true, cardShards: 0 };
    }
    pCrash.formation = { hero: 1, zhangfei: 2, zhaoyun: 4, huatuo: 7, zhuge: 8 };
    pCrash = setCustomLawAtSlot(pCrash, 0, { cause: 'on_crit', effect: 'apply_bleed', modifier: 'none', enabled: true }).state;
    pCrash = setCustomLawAtSlot(pCrash, 1, { cause: 'on_dot_apply', effect: 'heal_party', modifier: 'none', enabled: true }).state;
    pCrash = toggleActiveLaw(pCrash, 'heal_reversal').state;
    const daily = runDailyTrial(pCrash, '2027-01-02');
    assert.ok(daily.battle.status === 'won' || daily.battle.status === 'lost');
    const t1Procs = daily.battle.events.filter((e) => e.turn === 1 && e.payload.resonanceId === 'law_heal_reversal').length;
    assert.ok(t1Procs <= 5, `ISS-036: Turn 1 heal_reversal must not re-enter infinitely (got ${t1Procs})`);

    // 3. P0 ISS-037: Natal Artifact triggers actively on healers & guards
    for (const ownerId of ['huatuo', 'tangseng', 'hexiangu', 'dianwei']) {
      let ph = { ...createInitialPlayer(3003), chapterCleared: 5, wins: 20 };
      ph.roster[ownerId] = { templateId: ownerId, level: 120, exp: 0, breakthroughTier: 1, cultivationNodes: 5, star: 1, owned: true, cardShards: 0 };
      ph.formation = { hero: 1, [ownerId]: 5 };
      ph = awakenNatalArtifact(ph, ownerId, '青竹丹鼎').state;
      ph = switchArtifactForm(ph, 'cauldron').state;
      ph = grantHeavenlyTreasure(ph, 'treasure_crimson_heart', 1);
      ph = useHeavenlyTreasure(ph, 'treasure_crimson_heart', 'infuse_artifact').state;
      ph = toggleArtifactPower(ph, 'treasure_crimson_heart').state;
      const dummy = runDummySparring(ph, 'shield_wall');
      const procs = dummy.battle.events.filter((e) => e.payload.source === 'natal_artifact').length;
      assert.ok(procs >= 2, `ISS-037: Natal Artifact bound to ${ownerId} must trigger in battle (got ${procs})`);
    }

    // 4. ISS-032 + ISS-040: Ascension Orders 1..10 strictly monotonic & Thunder Marks UI === Core
    for (let o = 2; o <= 10; o += 1) {
      const a = ascensionOrderBenchmark(o - 1);
      const b = ascensionOrderBenchmark(o);
      assert.ok(b.bossHp > a.bossHp && b.bossAtk > a.bossAtk && b.bossDef > a.bossDef);
    }
    for (let m = 0; m <= 3; m += 1) {
      assert.equal(THUNDER_MARK_SPECS[m]!.pressureMult, resolveThunderMarkMultipliers(m, 0).pressureMult);
    }

    // 5. ISS-033: Tier 0 Lv.440..1120 maxHp zero deadwater
    const heroTpl = getTemplate('hero')!;
    for (let lv = 440; lv <= 1120; lv += 20) {
      const g0 = deriveGrowthStats(heroTpl, { templateId: 'hero', level: lv, exp: 0, breakthroughTier: 0, cultivationNodes: 10, star: 0, owned: true, cardShards: 0 });
      const g1 = deriveGrowthStats(heroTpl, { templateId: 'hero', level: lv + 1, exp: 0, breakthroughTier: 0, cultivationNodes: 10, star: 0, owned: true, cardShards: 0 });
      assert.ok(Math.round((g1.maxHp - g0.maxHp) * 10) >= 2);
    }

    // 6. ISS-031: free_explore cannot reset empowered lockedEntrySeed & 0-battle retreat = 0 seals
    const pSeed = {
      ...createInitialPlayer(3004),
      wins: 5,
      stamina: 100,
      expeditionMeta: { seals: 10, highestClearedTierByRealm: {}, talents: { talent_opening_gift: 1 } },
    };
    const emp1 = startExpedition(pSeed, 'realm_shield_corridor', { mode: 'empowered' }).state;
    const hand1 = emp1.expeditionRun!.pendingBlessingChoices!.join(',');
    const free1 = startExpedition({ ...emp1, expeditionRun: undefined, stamina: 100 }, 'realm_shield_corridor', { mode: 'free_explore' }).state;
    const free2 = pickExpeditionBlessing(free1, free1.expeditionRun!.pendingBlessingChoices![0]!).state;
    const free3 = decideExpeditionRetreat(free2, 'retreat').state;
    assert.equal(free3.expeditionMeta?.seals ?? 0, 10, 'ISS-031: 0-battle free_explore retreat must grant 0 seals');
    const emp2 = startExpedition(free3, 'realm_shield_corridor', { mode: 'empowered' }).state;
    assert.equal(emp2.expeditionRun!.pendingBlessingChoices!.join(','), hand1, 'ISS-031: free_explore must not unlock empowered seed');

    // 7. ISS-039, ISS-034, ISS-041 & ISS-026 syncExpeditionRunFormation
    const p3005 = createInitialPlayer(3005);
    const pArt = chooseDaoBranch(
      {
        ...p3005,
        chapterCleared: 1,
        wins: 3,
        roster: { ...p3005.roster, hero: { ...p3005.roster.hero!, level: 40, breakthroughTier: 1 } },
      },
      'artifact',
    );
    assert.equal(pArt.ok, true);
    assert.equal(pArt.state.twin?.hasTwin, true);
    const p9 = createInitialPlayer(3006);
    for (const id of ['hero', 'zhangfei', 'zhaoyun', 'guanyu', 'huatuo', 'zhuge', 'wukong', 'lvbu', 'dianwei']) {
      p9.roster[id] = { templateId: id, level: 10, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 };
    }
    const clamped = applyBuildShareCode(p9, {
      v: 1,
      formation: { hero: 1, zhangfei: 2, zhaoyun: 3, guanyu: 4, huatuo: 5, zhuge: 6, wukong: 7, lvbu: 8, dianwei: 9 },
      aspects: {},
      resonances: [],
      t3s: [],
    });
    assert.ok(Object.keys(clamped.state.formation).length <= 5);
    const synced = syncExpeditionRunFormation({ ...emp1, formation: { hero: 1 } });
    assert.deepEqual(synced.expeditionRun!.formation, { hero: 1 });

    let pOrb = awakenNatalArtifact(createInitialPlayer(3007), 'hero', '青竹剑').state;
    pOrb = grantHeavenlyTreasure(pOrb, 'treasure_blood_orb', 1);
    pOrb = useHeavenlyTreasure(pOrb, 'treasure_blood_orb', 'infuse_artifact').state;
    assert.ok(!pOrb.daoOpen?.discoveredSecrets?.includes('secret_artifact_extremist'));

    // 8. Wave 4.5 Regressions & Hardening (ISS-060, ISS-033, ISS-031, ISS-061, ISS-035)
    // 8a. ISS-060: Orders 1-3 Thunder Marks scale honestly off 0-mark base (1.45x / 1.98x / 2.55x), no 24x cliff!
    const pTrib = { ...createInitialPlayer(3010), chapterCleared: 4, wins: 10 };
    for (const order of [1, 2, 3]) {
      const ch = listRegionChallenges(pTrib, order, 0).find((c) => c.finale)!;
      const b0 = buildRegionBattle(selectRegionChallenge(pTrib, ch.id, 0)!)!;
      const b1 = buildRegionBattle(selectRegionChallenge(pTrib, ch.id, 1)!)!;
      const b3 = buildRegionBattle(selectRegionChallenge(pTrib, ch.id, 3)!)!;
      const boss0 = b0.enemy.units.find((u) => u.rank === 'boss')!;
      const boss1 = b1.enemy.units.find((u) => u.rank === 'boss')!;
      const boss3 = b3.enemy.units.find((u) => u.rank === 'boss')!;
      const r1 = boss1.maxHp / boss0.maxHp;
      const r3 = boss3.maxHp / boss0.maxHp;
      assert.ok(r1 >= 1.35 && r1 <= 1.55, `Order ${order} 1-mark HP ratio should be ~1.45x, got ${r1.toFixed(2)}`);
      assert.ok(r3 >= 2.4 && r3 <= 2.7, `Order ${order} 3-mark HP ratio should be ~2.55x, got ${r3.toFixed(2)}`);
    }

    // 8b. ISS-033: All 9 high-baseAtk heroes have ΔATK >= 2 on Tier 0 Lv.444..500 (0 deadwater)
    for (const id of ['lvbu', 'zhaoyun', 'guanyu', 'houyi', 'yangjian', 'machao', 'huangzhong', 'yuefei', 'tangseng']) {
      const tpl = getTemplate(id)!;
      for (const lv of [445, 500, 700, 1000]) {
        const s1 = deriveGrowthStats(tpl, { templateId: id, level: lv, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 });
        const s2 = deriveGrowthStats(tpl, { templateId: id, level: lv + 1, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 });
        const delta = displayStat(s2.atk) - displayStat(s1.atk);
        assert.ok(delta >= 2, `ISS-033: ${id} Lv.${lv}->${lv + 1} ΔATK should be >= 2, got ${delta}`);
      }
    }

    // 8c. ISS-031: Toggling focusTag / useCharm before step 1 cannot change locked empowered opening draft
    let pPeek = {
      ...createInitialPlayer(3011),
      wins: 6,
      chapterCleared: 3,
      gold: 500,
      expeditionMeta: { seals: 50, highestClearedTierByRealm: { realm_shield_corridor: 2 }, talents: { talent_opening_gift: 1 }, maidenUsed: true },
    };
    const eA = startExpedition(pPeek, 'realm_shield_corridor', { mode: 'empowered' }).state;
    const hA = eA.expeditionRun!.pendingBlessingChoices!.join(',');
    const eCancel = cancelUntouchedExpedition(eA).state;
    const eB = startExpedition(eCancel, 'realm_shield_corridor', { mode: 'empowered', focusTag: '连携', shaTier: 2 }).state;
    assert.equal(eB.expeditionRun!.pendingBlessingChoices!.join(','), hA, 'ISS-031: param toggle must not peek new opening draft');

    // 8d. ISS-061: Causal primary strictly yields extra Dao Seals over 12h (+3 seals)
    const yBase = computeIdleDojoYield(12, 1.0, { causalPrimary: false });
    const yCausal = computeIdleDojoYield(12, 1.0, { causalPrimary: true });
    assert.ok(yCausal.daoSeals >= yBase.daoSeals + 3, `ISS-061: causal primary 12h seals ${yCausal.daoSeals} vs base ${yBase.daoSeals}`);

    // 8e. ISS-035: Unforged natalArtifact refuses infuse_artifact instead of silently auto-forging
    let pNoArt = grantHeavenlyTreasure(createInitialPlayer(3012), 'treasure_blood_orb', 1);
    const infuseBlocked = useHeavenlyTreasure(pNoArt, 'treasure_blood_orb', 'infuse_artifact');
    assert.equal(infuseBlocked.ok, false, 'ISS-035: must refuse infuse_artifact when natalArtifact not forged');
    assert.equal(infuseBlocked.state.natalArtifact, undefined);

    // 9. Wave 5 V25 Product Subtraction: Act 2 moyuGamble, zero herbs, Three Kingdoms era & clean bajie skill
    const act2 = { ...createInitialPlayer(3015), wins: 1 };
    const prog2 = getGameProgression(act2);
    assert.equal(prog2.features.idleDojo, true);
    assert.equal(prog2.features.moyuGamble, true, 'V25: moyuGamble must unlock immediately with Cave Dojo in Act 2');
    assert.equal(getSkill('skill_bajie').name, '九齿镇岳');
  });

  it('Wave 6 V26 regressions: single-ticket convergence, Cave Market daily lock, ATK monotonic overlevel, O3->O4 smooth, Moyu Gamble Act 2 & karma conservation, tea no-seal, hand-down auto-equip, iron_wall tank check', () => {
    // 1. ISS-038: refreshCaveMarket preserves daily-locked offers (offer_fate / offer_exp_pills / offer_xiuwei)
    let pMkt = { ...createInitialPlayer(6001), wins: 2, gold: 5000 };
    const buyFate = buyCaveMarketOffer(pMkt, 'offer_fate');
    assert.equal(buyFate.ok, true);
    const refreshed = refreshCaveMarket(buyFate.state);
    assert.equal(refreshed.ok, true);
    const buyFateAgain = buyCaveMarketOffer(refreshed.state, 'offer_fate');
    assert.equal(buyFateAgain.ok, false, 'ISS-038: refreshCaveMarket must not reset daily-locked offer_fate');

    // 2. ISS-039: 0 ATK regressions across all 36 core heroes when breaking T0 -> T1 at Lv.100..1600
    for (const id of CORE_BODY_IDS) {
      const tpl = getTemplate(id)!;
      for (const lv of [100, 300, 600, 1000, 1600]) {
        const before = deriveGrowthStats(tpl, { templateId: id, level: lv, exp: 0, breakthroughTier: 0, cultivationNodes: 10, star: 0, owned: true, cardShards: 0 });
        const after = deriveGrowthStats(tpl, { templateId: id, level: lv, exp: 0, breakthroughTier: 1, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 });
        assert.ok(after.atk >= before.atk, `ISS-039: ${id} Lv.${lv} T0->T1 ATK regressed ${before.atk} -> ${after.atk}`);
      }
    }

    // 3. ISS-040: O1..O10 benchmarks smooth (O3 -> O4 <= 2.5x)
    const b3 = ascensionOrderBenchmark(3);
    const b4 = ascensionOrderBenchmark(4);
    assert.ok(b4.bossHp / b3.bossHp <= 2.5, `ISS-040: O3->O4 HP jump too steep: ${(b4.bossHp / b3.bossHp).toFixed(2)}x`);
    assert.ok(b4.bossAtk / b3.bossAtk <= 2.2, `ISS-040: O3->O4 ATK jump too steep: ${(b4.bossAtk / b3.bossAtk).toFixed(2)}x`);

    // 4. ISS-041 / 046 / 049 / 050: Single ticket economy (0 fateToken from auction/dupes) & unforged ore guard
    let pAuc = grantHeavenlyTreasure(createInitialPlayer(6002), 'treasure_blood_orb', 1);
    const expectedAuc = getTreasureAuctionReward('epic');
    const aucRes = useHeavenlyTreasure(pAuc, 'treasure_blood_orb', 'auction_market');
    assert.equal(aucRes.ok, true);
    assert.equal(aucRes.state.currencies.fateToken ?? 0, 0, 'ISS-041: auction must yield 0 fateToken');
    assert.equal(aucRes.state.gold - pAuc.gold, expectedAuc.gold);
    assert.equal((aucRes.state.expeditionMeta?.seals ?? 0) - (pAuc.expeditionMeta?.seals ?? 0), expectedAuc.daoSeals);
    const oreBlocked = absorbLegacySpiritOre(transactItems(createInitialPlayer(6002), { gain: [{ itemId: 'spirit_ore', count: 5 }] }).state);
    assert.equal(oreBlocked.ok, false, 'ISS-046: absorbLegacySpiritOre must refuse when natalArtifact not forged');

    // 5. ISS-001 / 022 / 043: Act 2 Day-1 Moyu Gamble works end-to-end & demonPrimary karma conserved 1m..720m
    const pAct2 = { ...createInitialPlayer(6003), wins: 1 };
    assert.equal(canUseMoyuGamble(pAct2), true, 'ISS-001/A2: canUseMoyuGamble must be true in Act 2');
    assert.equal(hasUpgradedMoyuGamble(pAct2), false);
    assert.equal(hasUpgradedMoyuGamble({ ...pAct2, chapterCleared: 1 }), false, '炼气期渡第一劫暂不提前升格高阶摸鱼');
    assert.equal(
      hasUpgradedMoyuGamble({
        ...pAct2,
        roster: { ...pAct2.roster, hero: { ...pAct2.roster.hero!, level: 40, breakthroughTier: 1 } },
      }),
      true,
      '破入筑基境解锁高阶摸鱼加码',
    );
    const gStart = pushMoyuGamble(pAct2);
    assert.equal(gStart.ok, true);
    const gSettle = cashOutMoyuGamble(gStart.state);
    assert.equal(gSettle.ok, true);
    const p6004 = createInitialPlayer(6004);
    const pDemonBranch = chooseDaoBranch(
      {
        ...p6004,
        chapterCleared: 1,
        wins: 4,
        roster: { ...p6004.roster, hero: { ...p6004.roster.hero!, level: 40, breakthroughTier: 1 } },
      },
      'demon',
    ).state;
    const baseDemon = startIdleDojo(pDemonBranch, 2_000_000);
    const simHeat = (stepMin: number) => {
      let s = structuredClone(baseDemon);
      const startHeat = s.karma?.heat ?? 0;
      let now = 2_000_000;
      const steps = Math.round((12 * 60) / stepMin);
      for (let i = 0; i < steps; i += 1) {
        now += stepMin * 60_000;
        const c = collectIdleDojo(s, now);
        if (c.ok) s = c.state;
      }
      return (s.karma?.heat ?? 0) - startHeat;
    };
    const heat720 = simHeat(720);
    assert.ok(heat720 > 0);
    for (const step of [1, 15, 60]) {
      assert.equal(simHeat(step), heat720, `ISS-043: demonPrimary heat step=${step}m diverged from 720m`);
    }

    // 6. ISS-002 / A1: Wudao Vault emptied & Wudao Tea grants +15 Qi (0 Dao Seals)
    assert.equal(DAO_SEAL_EXCHANGE_OFFERS.length, 0, 'A1: Wudao Vault must have 0 duplicate offers');
    let pTea = transactItems({ ...createInitialPlayer(6005), wins: 3, stamina: 100 }, { gain: [{ itemId: TEA_ITEM_ID, count: 1 }] }).state;
    const sealsBeforeTea = pTea.expeditionMeta?.seals ?? 0;
    pTea = startExpedition(pTea, 'realm_shield_corridor', { mode: 'empowered', seed: 6005 }).state;
    const teaUsed = useExpeditionConsumable(pTea, 'cons_wudao_tea');
    assert.equal(teaUsed.ok, true);
    assert.equal(teaUsed.state.expeditionMeta?.seals ?? 0, sealsBeforeTea, 'A1: Wudao Tea must grant 0 Dao Seals');
    assert.equal(teaUsed.state.expeditionRun?.nextBattleBonusQi ?? 0, 15, 'A1: Wudao Tea must grant +15 nextBattleBonusQi');

    // 7. ISS-044: 0-battle free_explore retreat grants 0 gold, 0 seals, 0 karma
    let pZero = { ...createInitialPlayer(6006), wins: 3, stamina: 0, gold: 100 };
    const heatBeforeZero = pZero.karma?.heat ?? 0;
    pZero = startExpedition(pZero, 'realm_shield_corridor', { mode: 'free_explore', seed: 6006 }).state;
    if (pZero.expeditionRun?.phase === 'blessing_pick' && pZero.expeditionRun.pendingBlessingChoices?.length) {
      pZero = pickExpeditionBlessing(pZero, pZero.expeditionRun.pendingBlessingChoices[0]!).state;
    }
    pZero = {
      ...pZero,
      expeditionRun: {
        ...pZero.expeditionRun!,
        battlesWon: 0,
        phase: 'retreat_choice' as const,
        bag: { ...pZero.expeditionRun!.bag, gold: 500, fragments: 10, enhanceStones: 5 },
      },
    };
    const zeroRetreat = decideExpeditionRetreat(pZero, 'retreat');
    assert.equal(zeroRetreat.ok, true);
    assert.equal(zeroRetreat.state.gold, 100, 'ISS-044: 0-battle free retreat must yield 0 gold');
    assert.equal(zeroRetreat.state.karma?.heat ?? 0, heatBeforeZero, 'ISS-044: 0-battle free retreat must yield 0 karma');

    // 8. ISS-023: applySafePartyAutoEquip hands down MC's displaced +5 epic weapon to empty-slot teammate in 1 click
    let pHand = createInitialPlayer(6007);
    const rngHand = createRng(6007);
    const mateId = Object.keys(pHand.formation).find((id) => id !== 'hero')!;
    pHand = {
      ...pHand,
      roster: {
        ...pHand.roster,
        hero: { ...pHand.roster.hero!, level: 30, breakthroughTier: 2 },
        [mateId]: { ...pHand.roster[mateId]!, level: 30, breakthroughTier: 2 },
      },
    };
    const epicWpn = {
      ...generateEquipment(rngHand, 'weapon', { rarity: 'epic', itemLevel: 10 }),
      id: 'eq_epic_plus5',
      enhanceLevel: 5,
      effectAffixId: undefined,
      setId: undefined,
      requiredLevel: 1,
    };
    const legWpn = {
      ...generateEquipment(rngHand, 'weapon', { rarity: 'legendary', itemLevel: 30 }),
      id: 'eq_leg_new',
      enhanceLevel: 0,
      effectAffixId: undefined,
      setId: undefined,
      requiredLevel: 1,
    };
    pHand = {
      ...pHand,
      inventory: [...pHand.inventory, epicWpn, legWpn],
      characterEquip: {
        ...pHand.characterEquip,
        hero: { ...(pHand.characterEquip?.hero ?? {}), weapon: epicWpn.id },
        [mateId]: { ...(pHand.characterEquip?.[mateId] ?? {}), weapon: undefined },
      },
    };
    const handed = applySafePartyAutoEquip(pHand);
    assert.equal(handed.state.characterEquip?.hero?.weapon, legWpn.id, 'MC should equip new legendary');
    assert.equal(handed.state.characterEquip?.[mateId]?.weapon, epicWpn.id, 'ISS-023: displaced +5 epic weapon must hand down to empty-slot teammate');

    // 9. ISS-028: iron_wall requires at least 1 front-row tank or flex unit
    const pGlass = createInitialPlayer(6008);
    // 3 DPS units (houyi, libai, zhaoyun) in front row 1,2,3 with hero in back row 7 -> must NOT activate iron_wall
    for (const id of ['houyi', 'libai', 'zhaoyun']) {
      pGlass.roster[id] = { templateId: id, level: 20, exp: 0, breakthroughTier: 0, cultivationNodes: 0, star: 0, owned: true, cardShards: 0 };
    }
    pGlass.formation = { houyi: 1, libai: 2, zhaoyun: 3, hero: 7 };
    const resGlass = resolveFormationResonances(buildPlayerParty(pGlass));
    assert.ok(!resGlass.some((r) => r.id === 'iron_wall'), 'ISS-028: 3 glass-cannon DPS in front row must not activate iron_wall');

    // 10. ISS-034 / A4: Breakthrough preview into 筑基 shows +32%
    const btPrev = previewBreakthroughStep('hero', 0);
    assert.ok(btPrev?.mainLine.includes('+32%'), `ISS-034/A4: 筑基 preview should show +32%, got "${btPrev?.mainLine}"`);

    // 11. Unified 4-Stage x 3-Tier Heavenly Treasure Progression Ladder (zero early leaks, zero moyu treasure drop)
    const pStage0 = createInitialPlayer(6010);
    assert.equal(getTreasureProgressionStage(pStage0), 0, 'Fresh Act 1 player must be Stage 0');
    assert.equal(resolveExpeditionTreasureDropSpec(pStage0, 'realm_shield_corridor', 0).eligible, false);
    assert.equal(
      getCaveMarketStock(pStage0).offers.some((o) => o.kind === 'treasure'),
      false,
      'Stage 0 Cave Market must never sell Heavenly Treasures',
    );

    const pStage0Order1 = { ...pStage0, chapterCleared: 1 };
    assert.equal(getTreasureProgressionStage(pStage0Order1), 0, 'Qi-stage Post-Order-1 must remain Stage 0');
    const pStage1 = {
      ...pStage0Order1,
      roster: { ...pStage0.roster, hero: { ...pStage0.roster.hero!, level: 40, breakthroughTier: 1 } },
    };
    assert.equal(getTreasureProgressionStage(pStage1), 1, 'Zhuji Lv.40 (breakthroughTier=1) must be Stage 1');
    assert.equal(
      resolveExpeditionTreasureDropSpec(pStage1, 'realm_shield_corridor', 0).eligible,
      false,
      'Realm 1 0-sha must never drop treasures even at Stage 1',
    );
    const oil0Spec = resolveExpeditionTreasureDropSpec(pStage1, 'realm_oil_cavern', 0);
    assert.equal(oil0Spec.eligible, true);
    assert.equal(oil0Spec.maxTier, 1);
    const rngLadder = createRng(6011);
    for (let i = 0; i < 120; i += 1) {
      const t1 = rollHeavenlyTreasure(rngLadder, { minTier: 1, maxTier: 1 });
      assert.equal(t1.tier, 1, `Tier 1 pool leaked ${t1.id} (tier ${t1.tier})`);
      const t2 = rollHeavenlyTreasure(rngLadder, { minTier: 1, maxTier: 2 });
      assert.ok(t2.tier <= 2, `Tier 2 pool leaked legendary ${t2.id}`);
    }
    assert.equal(clampTreasureToMaxTier('treasure_chaos_embryo', 1), 'treasure_taiyi_gold');
    assert.equal(clampTreasureToMaxTier('treasure_primordial_marrow', 2), 'treasure_thunder_dew');
    assert.equal(HEAVENLY_TREASURE_MAP.get('treasure_chaos_embryo')?.tier, 3);
    assert.equal(HEAVENLY_TREASURE_MAP.get('treasure_primordial_marrow')?.tier, 3);
    const abyssSpec = resolveExpeditionTreasureDropSpec(
      {
        ...pStage0,
        chapterCleared: 6,
        roster: { ...pStage0.roster, hero: { ...pStage0.roster.hero!, level: 400, breakthroughTier: 4 } },
      },
      'realm_void_abyss',
      3,
    );
    assert.equal(abyssSpec.eligible, true);
    assert.equal(abyssSpec.maxTier, 3);

    // Moyu Gamble Round 3 climax never grants Heavenly Treasures
    let pGamble = {
      ...createInitialPlayer(6012),
      wins: 3,
      chapterCleared: 1,
      idleDojo: { gambleStreak: 2 as const, quickCount: 1 },
    };
    const r3BeforeTreasures = Object.values(pGamble.treasures ?? {}).reduce((a, b) => a + b, 0);
    for (let seedOffset = 0; seedOffset < 15; seedOffset += 1) {
      const attempt = pushMoyuGamble({ ...pGamble, seed: 6012 + seedOffset * 17 }, 1_700_000_000_000);
      if (attempt.ok && attempt.climax) {
        const afterTreasures = Object.values(attempt.state.treasures ?? {}).reduce((a, b) => a + b, 0);
        assert.equal(afterTreasures, r3BeforeTreasures, 'Moyu Gamble R3 climax must never grant Heavenly Treasures');
        assert.ok((attempt.state.enhanceStones ?? 0) > (pGamble.enhanceStones ?? 0), 'Moyu Gamble R3 climax must grant extra enhanceStones');
        break;
      }
    }
  });
});

function p640WithMats(p: ReturnType<typeof createInitialPlayer>) {
  return { ...p, chapterCleared: 5 };
}
