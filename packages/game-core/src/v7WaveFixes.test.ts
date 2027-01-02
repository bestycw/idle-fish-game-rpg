import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from './save/player.js';
import { minBreakthroughLevel, realmStartLevel } from './character/realmLadder.js';
import { cultivationNodeMinLevel, maxUnlockedCultivationNodes } from './character/growth.js';
import { displayCharacterPower } from './equipment/power.js';
import { planPartyAutoEquip } from './equipment/equipment.js';
import { getCaveMarketStock, refreshCaveMarket } from './economy/caveMarket.js';
import { previewPillLevelUp } from './reward/expPills.js';
import { HEAVENLY_TREASURES } from './equipment/natalArtifact.js';
import { getDailyTrialSpec, runDailyTrial, todayDayKey } from './traits/endgameTrials.js';
import { battleRecovery } from './character/battleRecovery.js';
import { getGameProgression } from './chapter/progressiveDisclosure.js';
import { createBattle, runAutoBattle } from './combat/combat.js';
import { buildPlayerParty } from './formation/formation.js';
import { startExpedition } from './expedition/expedition.js';
import './plugins/builtinPlugins.js';
import type { Equipment, PlayerState } from './shared/types.js';

describe('Wave 7 P1 clearance & Lv.40 Zhuji regressions', () => {
  it('re-anchors Zhuji breakthrough to Lv.40 with smooth non-sawtooth level-up power deltas (ISS-042)', () => {
    assert.equal(minBreakthroughLevel(0), 40);
    assert.equal(realmStartLevel(1), 40);
    assert.equal(realmStartLevel(2), 120);
    assert.equal(realmStartLevel(3), 240);
    assert.equal(realmStartLevel(4), 400);
    assert.equal(realmStartLevel(5), 600);
    assert.equal(realmStartLevel(6), 860);
    assert.deepEqual(
      Array.from({ length: 10 }, (_, i) => cultivationNodeMinLevel(0, i)),
      [1, 3, 6, 10, 14, 19, 24, 29, 34, 38],
    );
    assert.equal(maxUnlockedCultivationNodes(10, 0), 4);
    assert.equal(maxUnlockedCultivationNodes(38, 0), 10);

    // Adjacent level power deltas from Lv.1..39 must be strictly positive and smooth (no ±50% spd rounding sawtooth!)
    const base = createInitialPlayer(701);
    const deltas: number[] = [];
    for (let lv = 1; lv < 39; lv += 1) {
      const a: PlayerState = {
        ...base,
        roster: { ...base.roster, hero: { ...base.roster.hero!, level: lv, breakthroughTier: 0, cultivationNodes: 0 } },
      };
      const b: PlayerState = {
        ...base,
        roster: { ...base.roster, hero: { ...base.roster.hero!, level: lv + 1, breakthroughTier: 0, cultivationNodes: 0 } },
      };
      const delta = displayCharacterPower(b, 'hero') - displayCharacterPower(a, 'hero');
      assert.ok(delta > 0, `Lv.${lv}->${lv + 1} displayCharacterPower must increase, got ${delta}`);
      deltas.push(delta);
    }
    for (let i = 1; i < deltas.length; i += 1) {
      const prev = deltas[i - 1]!;
      const curr = deltas[i]!;
      const dropRatio = prev > 0 ? (prev - curr) / prev : 0;
      const spikeRatio = prev > 0 ? (curr - prev) / prev : 0;
      assert.ok(
        dropRatio <= 0.3 && spikeRatio <= 0.45,
        `Lv.${i}->${i + 1}->${i + 2} sawtooth too sharp: delta ${prev} -> ${curr}`,
      );
    }
  });

  it('guarantees Cave Market daily discounted pill tier parity & daily lock on enhance/fragments (economy_hacker P1)', () => {
    const now = Date.UTC(2026, 8, 10, 12, 0, 0);
    const scenarios: Array<{ label: string; tier: number; level: number; chapterCleared: number }> = [
      { label: 'Band2 炼气 Lv.12', tier: 0, level: 12, chapterCleared: 0 },
      { label: 'Band3 筑基 Lv.45 (1劫)', tier: 1, level: 45, chapterCleared: 1 },
      { label: 'Band4 开光 Lv.130 (2劫)', tier: 2, level: 130, chapterCleared: 2 },
      { label: 'Band5 金丹 Lv.420 (4劫)', tier: 4, level: 420, chapterCleared: 4 },
      { label: 'Band5 化神 Lv.900 (7劫)', tier: 6, level: 900, chapterCleared: 7 },
    ];
    for (const sc of scenarios) {
      const base = createInitialPlayer(702);
      const state: PlayerState = {
        ...base,
        wins: 10,
        gold: 999_999,
        chapterCleared: sc.chapterCleared,
        roster: {
          ...base.roster,
          hero: { ...base.roster.hero!, level: sc.level, breakthroughTier: sc.tier, cultivationNodes: 4 },
        },
      };
      const stock = getCaveMarketStock(state, now);
      const regular = stock.offers.find((o) => o.id === 'offer_exp_pills');
      const discount = stock.offers.find((o) => o.id === 'offer_plugin_destiny_pack_daily');
      assert.ok(regular, `${sc.label}: missing offer_exp_pills`);
      assert.ok(discount, `${sc.label}: missing offer_plugin_destiny_pack_daily`);
      assert.equal(
        discount!.itemId,
        regular!.itemId,
        `${sc.label}: discounted pill tier (${discount!.itemId}) must match regular pill tier (${regular!.itemId})`,
      );
      const regularUnit = regular!.goldCost / Math.max(1, regular!.itemCount ?? 1);
      const discountUnit = discount!.goldCost / Math.max(1, discount!.itemCount ?? 1);
      assert.ok(
        discountUnit < regularUnit,
        `${sc.label}: discounted per-pill (${discountUnit}) must be strictly cheaper than regular (${regularUnit})`,
      );
    }

    // Refreshing Cave Market must preserve purchased state on offer_enhance & offer_fragments (no refresh infinite farm!)
    const b4Base = createInitialPlayer(703);
    const b4: PlayerState = {
      ...b4Base,
      wins: 10,
      gold: 50_000,
      chapterCleared: 2,
      roster: { ...b4Base.roster, hero: { ...b4Base.roster.hero!, level: 130, breakthroughTier: 2, cultivationNodes: 4 } },
    };
    const m0 = getCaveMarketStock(b4, now);
    const charm = m0.offers.find((o) => o.id === 'offer_charm');
    if (charm) {
      assert.ok(!charm.subtitle.includes('及与'), `broken charm subtitle: ${charm.subtitle}`);
    }
    const boughtState: PlayerState = {
      ...b4,
      caveMarket: {
        day: m0.market.day,
        refreshCount: 0,
        purchased: { offer_enhance: 1, offer_fragments: 1, offer_fate: 1 },
      },
    };
    const refreshed = refreshCaveMarket(boughtState, now);
    assert.equal(refreshed.ok, true);
    const kept = refreshed.state.caveMarket?.purchased ?? {};
    assert.equal(kept.offer_enhance, 1, 'offer_enhance must stay daily-locked after refresh');
    assert.equal(kept.offer_fragments, 1, 'offer_fragments must stay daily-locked after refresh');
    assert.equal(kept.offer_fate, 1, 'offer_fate must stay daily-locked after refresh');
  });

  it('Two-pass planPartyAutoEquip hands down set-protected upgrades to teammates and rejects negative display downgrades (ISS-023)', () => {
    const base = createInitialPlayer(704);
    const strongHelm: Equipment = {
      id: 'eq_epic_head',
      name: '玄冥头盔',
      slot: 'head',
      rarity: 'epic',
      itemLevel: 12,
      baseStats: { maxHp: 180, def: 28 },
      affixes: [{ defId: 'aff_atk_flat', name: '锋锐', stat: 'atk', value: 18 }],
      enhanceLevel: 0,
      socketCount: 0,
    };
    const heroSetHelm: Equipment = {
      id: 'eq_set_head',
      name: '青云冠',
      slot: 'head',
      rarity: 'rare',
      itemLevel: 10,
      setId: 'set_pojun',
      baseStats: { maxHp: 110, def: 16 },
      affixes: [],
      enhanceLevel: 0,
      socketCount: 0,
    };
    const heroSetBody: Equipment = {
      id: 'eq_set_body',
      name: '青云甲',
      slot: 'weapon',
      rarity: 'rare',
      itemLevel: 10,
      setId: 'set_pojun',
      baseStats: { maxHp: 140, def: 22 },
      affixes: [],
      enhanceLevel: 0,
      socketCount: 0,
    };
    const compWeakHelm: Equipment = {
      id: 'eq_white_head',
      name: '布巾',
      slot: 'head',
      rarity: 'common',
      itemLevel: 1,
      baseStats: { maxHp: 15, def: 2 },
      affixes: [],
      enhanceLevel: 0,
      socketCount: 0,
    };
    const state: PlayerState = {
      ...base,
      roster: {
        ...base.roster,
        hero: { ...base.roster.hero!, level: 20, breakthroughTier: 0 },
        zhangfei: { ...base.roster.zhangfei!, owned: true, level: 20, breakthroughTier: 0 },
      },
      formation: { hero: 2, zhangfei: 1 },
      inventory: [heroSetHelm, heroSetBody, compWeakHelm, strongHelm],
      characterEquip: {
        hero: { head: heroSetHelm.id, weapon: heroSetBody.id },
        zhangfei: { head: compWeakHelm.id },
      },
    };
    const plan = planPartyAutoEquip(state);
    // Pass 1 must hand strongHelm directly to zhangfei (safe swap!) instead of blocking it on hero's set-protected buildChoices
    assert.ok(
      plan.safeSwaps.some((s) => s.templateId === 'zhangfei' && s.item.id === strongHelm.id),
      'strongHelm must hand down to teammate in weaker gear during Pass 1',
    );
    // Every proposed buildChoice must strictly improve displayCharacterPower (no negative downgrades!)
    for (const bc of plan.buildChoices) {
      assert.ok(bc.displayPowerDelta > 0, `buildChoice must strictly improve display power, got ${bc.displayPowerDelta}`);
    }
  });

  it('keeps explicit pillsNeeded in previewPillLevelUp, renames treasure tiers to 地珍/玄珍, and removes dead stage 10', () => {
    const p = createInitialPlayer(705);
    const shortPreview = previewPillLevelUp({ ...p, materials: { exp_pill_1: 0 } }, 'hero', 1);
    assert.equal(shortPreview.ready, false);
    assert.ok(shortPreview.pillsNeeded >= 1, 'pillsNeeded must always report single-level pill count even when short');

    // Treasure tier labels must never collide with Natal Artifact tier "灵宝"
    for (const t of HEAVENLY_TREASURES) {
      assert.ok(!t.tierLabel.includes('灵宝'), `treasure ${t.id} tierLabel collided with 灵宝: ${t.tierLabel}`);
    }

    // Band 5 pre-abyss player must get a valid nextRealmUnlock (stage 9 万法归墟, no unreachable stage 10)
    const band5: PlayerState = {
      ...p,
      wins: 20,
      chapterCleared: 4,
      roster: { ...p.roster, hero: { ...p.roster.hero!, level: 420, breakthroughTier: 4, cultivationNodes: 5 } },
    };
    const prog = getGameProgression(band5);
    assert.equal(prog.unlockedRealmIds.includes('realm_void_abyss'), false);
    assert.equal(prog.nextRealmUnlock?.stage, 9);
    assert.match(prog.nextRealmUnlock?.unlockSummary ?? '', /万法归墟/);
  });

  it('fast-paces 天雷极速劫阵 daily trial, routes battleRecovery to hero, and guards Vol 6 antiFtkTurn1', () => {
    // 1. Find a dayKey whose daily trial is 天雷极速劫阵
    let speedDay = todayDayKey(Date.UTC(2026, 8, 7, 12, 0, 0));
    for (let d = 0; d < 7; d += 1) {
      const probe = todayDayKey(Date.UTC(2026, 8, 7 + d, 12, 0, 0));
      if (getDailyTrialSpec(probe).title === '天雷极速劫阵') {
        speedDay = probe;
        break;
      }
    }
    const base = createInitialPlayer(706);
    const partyState: PlayerState = {
      ...base,
      roster: {
        ...base.roster,
        hero: { ...base.roster.hero!, level: 30, breakthroughTier: 0, cultivationNodes: 6 },
        zhangfei: { ...base.roster.zhangfei!, owned: true, level: 30 },
        zhaoyun: { ...base.roster.zhaoyun!, owned: true, level: 30 },
        guanyu: { ...base.roster.guanyu!, owned: true, level: 30 },
        huatuo: { ...base.roster.huatuo!, owned: true, level: 30 },
      },
      formation: { zhangfei: 2, hero: 1, guanyu: 3, zhaoyun: 5, huatuo: 8 },
    };
    const trialRes = runDailyTrial(partyState, speedDay);
    assert.equal(trialRes.spec.title, '天雷极速劫阵');
    assert.ok(trialRes.battle.turn <= 12, `天雷极速劫阵 should be fast-paced (<=12 turns), got T${trialRes.battle.turn}`);

    // 2. battleRecovery under 道脉共鸣 targets hero and uses 九宫阵盘 label
    const lostBattle = {
      ...createBattle(buildPlayerParty(partyState), 706, 0),
      status: 'lost' as const,
    };
    const rec = battleRecovery(partyState, lostBattle);
    assert.ok(rec, 'lost battle must produce battleRecovery');
    const charAct = rec!.actions.find((a) => a.kind === 'character');
    if (charAct) {
      assert.equal(charAct.targetId, 'hero', 'under 道脉共鸣, recovery character action must target hero');
    }
    const formAct = rec!.actions.find((a) => a.kind === 'formation');
    assert.equal(formAct?.button, '九宫阵盘');

    // 3. antiFtkTurn1 protects enemy boss from Turn 1 burst kill
    const strongParty = buildPlayerParty({
      ...partyState,
      roster: {
        ...partyState.roster,
        hero: { ...partyState.roster.hero!, level: 860, breakthroughTier: 6, cultivationNodes: 10 },
      },
      formation: { hero: 2 },
    });
    const guarded = createBattle(strongParty, 707, 0);
    guarded.antiFtkTurn1 = true;
    const finished = runAutoBattle(guarded, 50);
    assert.ok(finished.turn >= 2, `antiFtkTurn1 must prevent Turn 1 FTK, ended at T${finished.turn}`);

    // 4. Expedition maiden run starts cleanly
    const exp = startExpedition(base, 'realm_shield_corridor', { maidenRun: true, seed: 708 });
    assert.equal(exp.ok, true);
  });
});
