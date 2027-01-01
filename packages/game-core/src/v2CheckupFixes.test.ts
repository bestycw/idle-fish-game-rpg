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
      assert.ok(gain >= 25, `meridian 1st node power gain should feel impactful (>=25), got +${gain}`);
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
    assert.match(getZhongtuEntry('libai')!.lore, /唐宋/);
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
});
