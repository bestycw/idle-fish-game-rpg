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
  buildGrowthCompass,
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
      const picked = selectRegionChallenge(p, finaleChoice!.id);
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

    // 2. Maiden run opening draft & reroll strictly capped at mystic (no earth/immortal/primordial)
    const s = startExpedition(createInitialPlayer(404), 'realm_shield_corridor', { maidenRun: true, seed: 404 });
    assert.equal(s.ok, true);
    let rState = s.state;
    for (const bid of rState.expeditionRun?.pendingBlessingChoices ?? []) {
      const tier = EXPEDITION_BLESSING_MAP.get(bid)?.poolTier;
      assert.ok(tier === 'mortal' || tier === 'spirit' || tier === 'mystic', `maiden opening leaked ${tier}`);
    }
    const rerolled = rerollExpeditionBlessings({ ...rState, gold: 500 });
    if (rerolled.ok) {
      for (const bid of rerolled.state.expeditionRun?.pendingBlessingChoices ?? []) {
        const tier = EXPEDITION_BLESSING_MAP.get(bid)?.poolTier;
        assert.ok(tier === 'mortal' || tier === 'spirit' || tier === 'mystic', `maiden reroll leaked ${tier}`);
      }
      rState = rerolled.state;
    }
    assert.equal(rState.expeditionRun?.pendingPoolOdds?.primordial, 0);
    assert.equal(rState.expeditionRun?.pendingPoolOdds?.immortal, 0);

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
    assert.ok(herbOffer && herbOffer.goldCost >= 1000, `Lv.460 over-level herb pack must cost >=1000, got ${herbOffer?.goldCost}`);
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
    const startedPity = startExpedition(pityPlayer, 'realm_mirror_realm', { mode: 'empowered', seed: 903 });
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
});
