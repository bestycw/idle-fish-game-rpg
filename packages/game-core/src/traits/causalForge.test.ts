import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAUSAL_CAUSES,
  CAUSAL_EFFECTS,
  CAUSAL_MODIFIERS,
  DUMMY_TARGETS,
  buildCausalGraph,
  buildPlayerParty,
  buildTowerBattle,
  cancelUntouchedExpedition,
  challengeHeartDemon,
  chooseStarBranch,
  createBattle,
  createInitialPlayer,
  createRng,
  generateSourceDrop,
  listStarTrackRows,
  loadOrCreatePlayer,
  normalizeExpeditionMeta,
  persistPlayer,
  pullCoreBodies,
  removeCustomLawAtSlot,
  respecStarBranch,
  runAutoBattle,
  runDummySparring,
  setCustomLawAtSlot,
  startExpedition,
  type PlayerState,
  type SaveAdapter,
} from '../index.js';

function createMemoryAdapter(): SaveAdapter {
  let raw: string | null = null;
  return {
    load() {
      return raw ? (JSON.parse(raw) as PlayerState) : null;
    },
    save(state: PlayerState) {
      raw = JSON.stringify(state);
    },
    clear() {
      raw = null;
    },
  };
}

describe('traits/causalForge zero-enumeration Cause×Effect×Modifier engine', () => {
  it('auto-discovers multi-step chains and closed feedback loops purely by graph edges', () => {
    assert.equal(CAUSAL_CAUSES.length, 9);
    assert.equal(CAUSAL_EFFECTS.length, 11);
    assert.equal(CAUSAL_MODIFIERS.length, 6);

    const base77 = createInitialPlayer(77);
    let p: PlayerState = {
      ...base77,
      wins: 4,
      chapterCleared: 4,
      roster: { ...base77.roster, hero: { ...base77.roster.hero!, level: 120, breakthroughTier: 2 } },
    };
    // 玩家自创开发者未枚举的套路：暴击 → 全队回血（产溢疗）→ 溢疗 → 叠流血·十字（产挂异常）→ 挂异常 → 引爆异常
    p = setCustomLawAtSlot(p, 0, { cause: 'on_crit', effect: 'heal_party', modifier: 'none' }).state;
    p = setCustomLawAtSlot(p, 1, { cause: 'on_overheal', effect: 'apply_bleed', modifier: 'cross' }).state;
    p = setCustomLawAtSlot(p, 2, { cause: 'on_dot_apply', effect: 'detonate_dot', modifier: 'pierce' }).state;

    const graph = buildCausalGraph(p);
    assert.ok(graph.edges.some((e) => e.viaEvent === 'on_overheal'));
    assert.ok(graph.edges.some((e) => e.viaEvent === 'on_dot_apply'));
    assert.ok(graph.longestChain.length >= 3);

    // 玩家自创闭环永动机：己盾碎 → 唤影分身 ♻ 分身散 → 续命护盾
    const base88 = createInitialPlayer(88);
    let loopP: PlayerState = {
      ...base88,
      wins: 4,
      chapterCleared: 4,
      roster: { ...base88.roster, hero: { ...base88.roster.hero!, level: 120, breakthroughTier: 2 } },
    };
    loopP = setCustomLawAtSlot(loopP, 0, { cause: 'on_ally_shield_break', effect: 'summon_shade', modifier: 'none' }).state;
    loopP = setCustomLawAtSlot(loopP, 1, { cause: 'on_shadow_vanish', effect: 'grant_shield', modifier: 'none' }).state;
    const loopGraph = buildCausalGraph(loopP);
    assert.equal(loopGraph.hasClosedLoop, true);
  });

  it('persists customLaws across save reload and supports slot removal', () => {
    const adapter = createMemoryAdapter();
    const base55 = createInitialPlayer(55);
    let p: PlayerState = {
      ...base55,
      wins: 3,
      chapterCleared: 4,
      roster: { ...base55.roster, hero: { ...base55.roster.hero!, level: 120, breakthroughTier: 2 } },
    };
    p = setCustomLawAtSlot(p, 0, { cause: 'on_crit', effect: 'apply_bleed', modifier: 'cross' }).state;
    p = setCustomLawAtSlot(p, 1, { cause: 'on_dot_apply', effect: 'grant_qi', modifier: 'none' }).state;
    persistPlayer(adapter, p);

    const reloaded = loadOrCreatePlayer(adapter);
    assert.equal(reloaded.customLaws?.length, 2);
    assert.equal(reloaded.customLaws?.[0]?.cause, 'on_crit');
    assert.equal(reloaded.customLaws?.[1]?.effect, 'grant_qi');

    const afterRemove = removeCustomLawAtSlot(reloaded, 0).state;
    assert.equal(afterRemove.customLaws?.length, 1);
    assert.equal(afterRemove.customLaws?.[0]?.effect, 'grant_qi');
  });

  it('executes custom Cause×Effect×Modifier rules live in battle and chains overheal -> bleed', () => {
    let p = { ...createInitialPlayer(42), wins: 4, chapterCleared: 2 };
    p = setCustomLawAtSlot(p, 0, { cause: 'on_crit', effect: 'heal_party', modifier: 'none' }).state;
    p = setCustomLawAtSlot(p, 1, { cause: 'on_overheal', effect: 'apply_bleed', modifier: 'cross' }).state;

    const party = buildPlayerParty(p);
    // 确保主角必暴击以确定性验证真实链路触发
    party[0]!.critRating = 200;
    const battle = createBattle(party, 42, 0);
    assert.ok(battle.log.some((line) => line.includes('【自编因果法阵生效】')));

    const finished = runAutoBattle(battle, 42);
    const hasCustomHeal = finished.events.some((ev) => String(ev.payload.artReport ?? '').includes('自编法阵1·全队回血'));
    const hasChainedBleed = finished.events.some((ev) => String(ev.payload.artReport ?? '').includes('自编法阵2·叠流血'));
    assert.ok(hasCustomHeal, 'expected custom law 1 (crit -> heal_party) to fire live in battle');
    assert.ok(hasChainedBleed, 'expected chained custom law 2 (overheal -> apply_bleed) to fire live from law 1 overflow');
  });

  it('preserves chainDepth >= 2 on on_dot_apply chaining, loads twin/shadows in Tower, and caps core-banner Xushu repeats', () => {
    let p: PlayerState = { ...createInitialPlayer(77), wins: 12, chapterCleared: 6 };
    p.roster.hero = { ...p.roster.hero!, level: 300, breakthroughTier: 3, star: 3 };
    for (const id of ['zhangfei', 'zhaoyun', 'guanyu', 'huatuo']) {
      p.roster[id] = { ...p.roster[id]!, owned: true, level: 300, breakthroughTier: 3, star: 3 };
    }
    p.formation = { hero: 2, zhangfei: 1, zhaoyun: 9, guanyu: 5, huatuo: 8 };
    p = setCustomLawAtSlot(p, 0, { cause: 'on_crit', effect: 'apply_bleed', modifier: 'pierce' }).state;
    p = setCustomLawAtSlot(p, 1, { cause: 'on_dot_apply', effect: 'detonate_dot', modifier: 'cross' }).state;
    p = setCustomLawAtSlot(p, 2, { cause: 'on_crit', effect: 'strike_spirit', modifier: 'pierce' }).state;
    const dummy = runDummySparring(p, DUMMY_TARGETS[0]!.id);
    assert.ok(dummy.telemetry.maxChainDepth >= 2, `expected chainDepth >= 2, got ${dummy.telemetry.maxChainDepth}`);

    const twinPlayer: PlayerState = {
      ...p,
      towerFloor: 5,
      twin: { hasTwin: true, learned: ['regen', 'chain'], arts: [{ key: 'borrow', id: 'hero' }] },
    };
    const tb = buildTowerBattle(twinPlayer);
    assert.ok(tb.player.units.some((u) => Boolean(u.shadeOf)), 'Tower battle must summon Twin shades');

    const rich: PlayerState = { ...createInitialPlayer(91), currencies: { ...createInitialPlayer(91).currencies, fateToken: 3000 } };
    const ten = pullCoreBodies(rich, 10, 'fate_token');
    assert.equal(ten.ok, true);
    if (ten.ok) {
      const xushuCount = ten.items.filter((i) => i.templateId === 'xushu').length;
      assert.ok(xushuCount <= 2, `expected <= 2 Xushu in 10-pull, got ${xushuCount}`);
    }
  });

  it('guards Round-1 P0 fixes: Heart Demon starts fair qi with snapshot, cancelUntouchedExpedition locks seed, high-sha drops never downgrade uncommon, star respec uses gold', () => {
    // 1. Heart Demon fairness + initialUnitsSnapshot
    const hdBase: PlayerState = {
      ...createInitialPlayer(101),
      wins: 10,
      chapterCleared: 4,
      karma: { heat: 95, demonClears: 0, lucidRunsLeft: 0 },
    };
    const hdRes = challengeHeartDemon(hdBase);
    assert.equal(hdRes.ok, true);
    assert.ok(hdRes.battle?.initialUnitsSnapshot, 'Heart Demon battle must record initialUnitsSnapshot');
    const enemySnaps = hdRes.battle!.initialUnitsSnapshot!.enemy;
    assert.ok(enemySnaps.every((u) => u.qi <= 40), `Heart Demon mirror must not start at 100 qi, got ${enemySnaps.map((u) => u.qi).join(',')}`);

    // 2. cancelUntouchedExpedition seed-lock anti-reroll
    const expBase: PlayerState = {
      ...createInitialPlayer(202),
      wins: 2,
      expeditionMeta: {
        ...normalizeExpeditionMeta(undefined),
        talents: { talent_opening_gift: 1 },
        highestClearedTierByRealm: { realm_shield_corridor: 0 },
      },
    };
    const run1 = startExpedition(expBase, 'realm_shield_corridor', { mode: 'empowered' });
    assert.equal(run1.ok, true);
    const firstChoices = run1.state.expeditionRun?.pendingBlessingChoices;
    const cancelled = cancelUntouchedExpedition(run1.state);
    assert.equal(cancelled.ok, true);
    assert.equal(cancelled.state.seed, expBase.seed, 'cancelUntouchedExpedition must not advance player.seed');
    const run2 = startExpedition(cancelled.state, 'realm_shield_corridor', { mode: 'empowered' });
    assert.deepEqual(run2.state.expeditionRun?.pendingBlessingChoices, firstChoices, 're-entering untouched expedition must yield identical opening draft');

    // 3. High-sha boss drops never downgrade to uncommon
    for (let i = 0; i < 60; i++) {
      const drop = generateSourceDrop('gear_break_wall', createRng(3000 + i), {
        itemLevel: 40,
        rarityWeights: { rare: 20, epic: 65, legendary: 15 },
      });
      assert.notEqual(drop.rarity, 'uncommon', 'high-sha drop must never downgrade to uncommon');
    }

    // 4. Star branch respec works with 0 stardust using gold
    let sp: PlayerState = {
      ...createInitialPlayer(303),
      gold: 5000,
      currencies: { ...createInitialPlayer(303).currencies, stardust: 0 },
    };
    sp.roster.hero = { ...sp.roster.hero!, star: 3 };
    const star3Branches = listStarTrackRows('hero', 3, undefined).find((r) => r.star === 3)?.branches ?? [];
    assert.ok(star3Branches.length >= 2, 'hero star 3 must have at least 2 branches');
    const b1 = chooseStarBranch(sp, 'hero', 3, star3Branches[0]!.id);
    assert.equal(b1.ok, true);
    // Do first free respec, then second paid respec using gold (0 stardust)
    const r1 = respecStarBranch(b1.state, 'hero', 3, star3Branches[1]!.id);
    assert.equal(r1.ok, true);
    const r2 = respecStarBranch(r1.state, 'hero', 3, star3Branches[0]!.id);
    assert.equal(r2.ok, true, `second respec with 0 stardust must succeed via gold: ${r2.message}`);
  });
});
