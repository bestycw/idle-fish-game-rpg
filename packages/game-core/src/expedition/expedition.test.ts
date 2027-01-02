import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { grantStarterEquipmentKit } from '../equipment/starterKit.js';
import { transactItems, getItemCount } from '../items/ledger.js';
import { brewExpeditionConsumable } from '../reward/alchemy.js';
import {
  applyExpeditionBlessingsOnStart,
  applyRealmLawOnStart,
  buyExpeditionMerchantOffer,
  CHARM_ITEM_ID,
  chooseExpeditionNode,
  clearFinishedExpedition,
  computeActiveSynergies,
  computeBlessingPoolOdds,
  decideExpeditionRetreat,
  EXPEDITION_BLESSING_MAP,
  EXPEDITION_BLESSINGS,
  EXPEDITION_REALMS,
  EXPEDITION_TALENTS,
  leaveExpeditionMerchant,
  pickExpeditionBlessing,
  previewDemonBoss,
  RATIONS_ITEM_ID,
  REALM_LAWS,
  rerollExpeditionBlessings,
  resolveExpeditionEvent,
  rollTieredBlessings,
  startExpedition,
  swapExpeditionReserve,
  TEA_ITEM_ID,
  unlockedShaTierForRealm,
  upgradeExpeditionTalent,
  useExpeditionConsumable,
} from './index.js';
import { createRng } from '../shared/rng.js';
import type { PlayerState } from '../shared/types.js';
import type { Art } from '../traits/shadows.js';

function makePartyPlayer(seed: number, level = 8): PlayerState {
  let p = grantStarterEquipmentKit(createInitialPlayer(seed));
  const roster = { ...p.roster };
  for (const id of ['hero', 'zhangfei', 'zhaoyun', 'wukong', 'huatuo', 'guanyu', 'zhuge']) {
    if (roster[id]) roster[id] = { ...roster[id]!, owned: true, level, breakthroughTier: 1 };
  }
  p = {
    ...p,
    gold: 200,
    chapterCleared: 3,
    roster,
    formation: { hero: 2, zhangfei: 1, zhaoyun: 9, wukong: 5, huatuo: 8 },
    twin: { hasTwin: true, learned: ['regen', 'chain'], twists: ['lastShot', 'torrent', 'circuit'] },
  };
  return p;
}

describe('Phase 1b: Short-Run Expedition & Demon Forge', () => {
  it('defines 6 themed realms with 6 field laws and 25 six-tier blessings', () => {
    assert.equal(EXPEDITION_REALMS.length, 6);
    assert.equal(REALM_LAWS.length, 6);
    assert.equal(EXPEDITION_BLESSINGS.length, 25);
    assert.equal(new Set(EXPEDITION_BLESSINGS.map((b) => b.id)).size, 25);
    const tiers = new Set(EXPEDITION_BLESSINGS.map((b) => b.poolTier));
    assert.deepEqual([...tiers].sort(), ['earth', 'immortal', 'mortal', 'mystic', 'primordial', 'spirit']);
  });

  it('allows 0-stamina free_explore, reserve swapping, consumables via unified ledger, and reload recovery', () => {
    let p = makePartyPlayer(1001, 10);
    p = { ...p, stamina: 0 };
    // 先用统一账本在洞府炼制调息丹与悟道茶
    p = transactItems(p, { gain: [{ itemId: 'mat_herb_mist', count: 10 }, { itemId: 'gold', count: 50 }] }).state;
    const b1 = brewExpeditionConsumable(p, RATIONS_ITEM_ID, 2);
    assert.ok(b1.ok);
    const b2 = brewExpeditionConsumable(b1.state, TEA_ITEM_ID, 1);
    assert.ok(b2.ok);
    const b3 = brewExpeditionConsumable(b2.state, CHARM_ITEM_ID, 1);
    assert.ok(b3.ok);
    p = b3.state;

    // 灵气满额模式体力不足会提示；切换 0 体力自由探索可畅通进入！
    assert.equal(startExpedition(p, 'realm_shield_corridor', { mode: 'empowered' }).ok, false);
    const started = startExpedition(p, 'realm_shield_corridor', {
      mode: 'free_explore',
      demonInfusions: ['borrow', 'spark'],
      useCharm: true,
    });
    assert.ok(started.ok);
    p = started.state;
    assert.equal(p.expeditionRun?.reserves.length, 2);
    assert.equal(getItemCount(p, CHARM_ITEM_ID), 0);

    // 模拟断电/刷新读档，秘境进度完好恢复
    let stored: PlayerState | null = null;
    const adapter = {
      load: () => (stored ? structuredClone(stored) : null),
      save: (s: PlayerState) => { stored = structuredClone(s); },
      clear: () => { stored = null; },
    };
    persistPlayer(adapter, p);
    const reloaded = loadOrCreatePlayer(adapter);
    assert.equal(reloaded.expeditionRun?.id, p.expeditionRun?.id);
    assert.equal(reloaded.expeditionRun?.demonInfusions.length, 2);

    // 候补轮换 + 悟道茶 + 调息丹
    const swapped = swapExpeditionReserve(reloaded, 'zhangfei', reloaded.expeditionRun!.reserves[0]!);
    assert.ok(swapped.ok);
    const tead = useExpeditionConsumable(swapped.state, TEA_ITEM_ID);
    assert.ok(tead.ok);
    assert.equal(getItemCount(tead.state, TEA_ITEM_ID), 0);
    const healed = useExpeditionConsumable(tead.state, RATIONS_ITEM_ID);
    assert.ok(healed.ok);
    assert.equal(getItemCount(healed.state, RATIONS_ITEM_ID), 1);
  });

  it('supports universal Demon Forge across all realms, randomized roguelike routes, merchant spending, and retreat', () => {
    for (const realm of EXPEDITION_REALMS) {
      const preview = previewDemonBoss(realm.id, ['borrow', 'lastShot', 'returnSoul']);
      assert.match(preview.title, /魔尊/);
      assert.ok(preview.pressureMultiplier > 1.3);
      assert.ok(preview.relicBonusChance >= 0.6);
    }

    // 验证不同局种子能生成真正多样化的 3 岔路路线与奇遇标题（不再固定背板）
    const base = makePartyPlayer(2026, 12);
    const layer1Signatures = new Set<string>();
    const steleTitles = new Set<string>();
    let sawMerchant = false;
    let sawRetreat = false;

    for (let s = 1; s <= 24; s += 1) {
      let p = startExpedition(base, 'realm_oil_cavern', { mode: 'empowered', seed: 100 + s * 37, bypassRealmGate: true }).state;
      assert.equal(p.expeditionRun?.currentChoices.length, 3);
      layer1Signatures.add(p.expeditionRun!.currentChoices.map((n) => `${n.kind}:${n.title}`).join('|'));
      for (const n of p.expeditionRun!.currentChoices) {
        if (n.kind === 'stele') steleTitles.add(n.title);
      }

      // 动态走到第 3 层，验证行脚商扣灵石购祝福与保底古传送阵平安撤离
      let guard = 0;
      while (p.expeditionRun && p.expeditionRun.phase !== 'finished' && guard++ < 10) {
        const cur = p.expeditionRun;
        if (cur.phase === 'choosing') {
          const merch = !sawMerchant ? cur.currentChoices.find((n) => n.kind === 'merchant') : undefined;
          const retreat = cur.depth >= 3 && !sawRetreat ? cur.currentChoices.find((n) => n.kind === 'retreat') : undefined;
          const stele = cur.currentChoices.find((n) => n.kind === 'stele');
          const pick = merch ?? retreat ?? stele ?? cur.currentChoices[0]!;
          p = chooseExpeditionNode(p, pick.id).state;
        } else if (cur.phase === 'merchant') {
          const totalGoldBefore = p.gold + cur.bag.gold;
          const offer = cur.activeNode!.merchantOffers![0]!;
          const bought = buyExpeditionMerchantOffer(p, offer.id);
          assert.ok(bought.ok);
          assert.equal(
            bought.state.gold + bought.state.expeditionRun!.bag.gold,
            totalGoldBefore - offer.costGold,
          );
          assert.ok(bought.state.expeditionRun!.blessings.includes(offer.refId));
          sawMerchant = true;
          p = leaveExpeditionMerchant(bought.state).state;
        } else if (cur.phase === 'event') {
          const opts = cur.activeNode!.eventOptions!;
          const safe = opts.find((o) => o.effect === 'scavenge_supplies' || o.effect === 'meditate_mindset' || o.effect === 'bypass_anomaly' || o.effect === 'camp_heal') ?? opts[0]!;
          p = resolveExpeditionEvent(p, safe.id).state;
        } else if (cur.phase === 'blessing_pick') {
          p = pickExpeditionBlessing(p, cur.pendingBlessingChoices![0]!).state;
        } else if (cur.phase === 'retreat_choice') {
          const retreated = decideExpeditionRetreat(p, 'retreat');
          assert.ok(retreated.ok);
          assert.equal(retreated.state.expeditionRun?.outcome, 'retreated');
          assert.equal(clearFinishedExpedition(retreated.state).expeditionRun, undefined);
          sawRetreat = true;
          p = clearFinishedExpedition(retreated.state);
        }
      }
      if (sawMerchant && sawRetreat && layer1Signatures.size >= 6 && steleTitles.size >= 3) break;
    }

    assert.ok(layer1Signatures.size >= 6, `expected diverse Layer-1 layouts, got ${layer1Signatures.size}`);
    assert.ok(steleTitles.size >= 3, `expected >=3 distinct curated stele events, got ${steleTitles.size}`);
    assert.ok(sawMerchant, 'expected merchant node to appear across randomized runs');
    assert.ok(sawRetreat, 'expected guaranteed retreat portal to appear in mid-run');
  });

  it('decision entropy gate (200 runs): strategic HP/campfire/retreat play outperforms blind rushing by >=15%', () => {
    const RUNS = 200;
    let blindTotalValue = 0;
    let smartTotalValue = 0;

    const lootScore = (before: PlayerState, after: PlayerState) =>
      (after.gold - before.gold) +
      ((after.equipmentFragments ?? 0) - (before.equipmentFragments ?? 0)) * 8 +
      (after.inventory.length - before.inventory.length) * 35;

    for (let i = 1; i <= RUNS; i++) {
      // 中压队伍打高难落鸦绝壁（带 2 条炼魔法则）：盲目一路莽高危极易残血翻车丢装备
      const base = makePartyPlayer(5000 + i, 2);
      const startOpts = {
        mode: 'empowered' as const,
        demonInfusions: ['borrow', 'spark'] as Art['key'][],
        seed: i * 97 + 13,
      };

      // 策略 A：无脑一路莽最左高危节点、永不回血、永不撤离
      let blind = startExpedition(base, 'realm_raven_cliff', { ...startOpts, bypassRealmGate: true }).state;
      let guard = 0;
      while (blind.expeditionRun && blind.expeditionRun.phase !== 'finished' && guard++ < 25) {
        const run = blind.expeditionRun;
        if (run.phase === 'choosing') {
          blind = chooseExpeditionNode(blind, run.currentChoices[0]!.id).state;
        } else if (run.phase === 'event') {
          blind = resolveExpeditionEvent(blind, run.activeNode!.eventOptions![0]!.id).state;
        } else if (run.phase === 'merchant') {
          blind = leaveExpeditionMerchant(blind).state;
        } else if (run.phase === 'retreat_choice') {
          blind = decideExpeditionRetreat(blind, 'push_deeper').state;
        } else if (run.phase === 'blessing_pick') {
          blind = pickExpeditionBlessing(blind, run.pendingBlessingChoices![0]!).state;
        }
      }
      blindTotalValue += lootScore(base, blind);

      // 策略 B：理智探索——前期打怪攒宝 + 残血服丹/轮换候补/进营火 + 见残血满载则在撤离阵见好就收
      let smart = startExpedition(base, 'realm_raven_cliff', { ...startOpts, bypassRealmGate: true }).state;
      guard = 0;
      while (smart.expeditionRun && smart.expeditionRun.phase !== 'finished' && guard++ < 25) {
        const run = smart.expeditionRun;
        const deployed = Object.keys(run.formation);
        const avgHp = deployed.reduce((sum, id) => sum + (run.hpRatios[id] ?? 1), 0) / Math.max(1, deployed.length);
        // 残血主力先和满血候补轮换
        const lowestDeployed = [...deployed].sort((a, b) => (run.hpRatios[a] ?? 1) - (run.hpRatios[b] ?? 1))[0];
        const highestReserve = [...run.reserves].sort((a, b) => (run.hpRatios[b] ?? 1) - (run.hpRatios[a] ?? 1))[0];
        if (lowestDeployed && highestReserve && (run.hpRatios[lowestDeployed] ?? 1) + 0.25 < (run.hpRatios[highestReserve] ?? 1)) {
          smart = swapExpeditionReserve(smart, lowestDeployed, highestReserve).state;
        }
        if (avgHp < 0.7 && getItemCount(smart, RATIONS_ITEM_ID) > 0) {
          smart = useExpeditionConsumable(smart, RATIONS_ITEM_ID).state;
        }
        const curRun = smart.expeditionRun!;
        if (curRun.phase === 'choosing') {
          const retreat = curRun.currentChoices.find((n) => n.kind === 'retreat');
          const camp = curRun.currentChoices.find((n) => n.kind === 'campfire');
          const skirmish = curRun.currentChoices.find((n) => n.kind === 'skirmish');
          const elite = curRun.currentChoices.find((n) => n.kind === 'elite');
          const stele = curRun.currentChoices.find((n) => n.kind === 'stele');
          const pick =
            curRun.depth === 1
              ? (skirmish ?? stele ?? curRun.currentChoices[0]!)
              : retreat && (curRun.bag.gold >= 40 || curRun.bag.equipment.length > 0)
                ? retreat
                : camp && avgHp < 0.85
                  ? camp
                  : skirmish ?? elite ?? curRun.currentChoices[0]!;
          smart = chooseExpeditionNode(smart, pick.id).state;
        } else if (curRun.phase === 'event') {
          const opts = curRun.activeNode!.eventOptions!;
          const pref =
            opts.find((o) => o.effect === 'camp_heal') ??
            opts.find((o) => o.effect === 'scavenge_supplies') ??
            opts.find((o) => o.effect === 'bypass_anomaly') ??
            opts[0]!;
          smart = resolveExpeditionEvent(smart, pref.id).state;
        } else if (curRun.phase === 'merchant') {
          smart = leaveExpeditionMerchant(smart).state;
        } else if (curRun.phase === 'retreat_choice') {
          smart = decideExpeditionRetreat(smart, 'retreat').state;
        } else if (curRun.phase === 'blessing_pick') {
          smart = pickExpeditionBlessing(smart, curRun.pendingBlessingChoices![0]!).state;
        }
      }
      smartTotalValue += lootScore(base, smart);
    }

    assert.ok(
      smartTotalValue >= blindTotalValue * 1.15,
      `expected strategic expedition play (${smartTotalValue}) >= 1.15x blind rushing (${blindTotalValue})`,
    );
  });

  it('Expedition 2.0: 4-tier dynamic odds, rerolls (free & paid), rank-up stacks, synergies, Sha Tier unlock & Meta Talents', () => {
    // 1. 动态六阶气运概率金字塔：前层凡/灵/玄筑底，深层 + 高煞阶 + 养魔 + 气运天赋 + 万法归墟 显著抬升地/仙/鸿蒙
    const earlyOdds = computeBlessingPoolOdds({ depth: 1, maxDepth: 5, shaTier: 0, infusionCount: 0, luckTalentLv: 0 });
    const deepOdds = computeBlessingPoolOdds({
      depth: 5,
      maxDepth: 5,
      shaTier: 5,
      infusionCount: 3,
      luckTalentLv: 3,
      isVoidAbyss: true,
      isAnomaly: true,
    });
    assert.equal(
      earlyOdds.mortal + earlyOdds.spirit + earlyOdds.mystic + earlyOdds.earth + earlyOdds.immortal + earlyOdds.primordial,
      100,
    );
    assert.equal(
      deepOdds.mortal + deepOdds.spirit + deepOdds.mystic + deepOdds.earth + deepOdds.immortal + deepOdds.primordial,
      100,
    );
    assert.ok(earlyOdds.mortal > earlyOdds.spirit && earlyOdds.spirit > earlyOdds.mystic && earlyOdds.mystic > earlyOdds.earth && earlyOdds.earth > earlyOdds.immortal && earlyOdds.immortal > earlyOdds.primordial);
    assert.ok(deepOdds.primordial > earlyOdds.primordial * 4);
    assert.ok(deepOdds.immortal > earlyOdds.immortal * 2);

    // 2. 分级抽牌支持 minTier 约束与未满重重复抽取
    const primordialOnly = rollTieredBlessings(createRng(42), deepOdds, 3, {}, { minTier: 'primordial' });
    assert.equal(primordialOnly.length, 3);
    for (const id of primordialOnly) {
      const def = EXPEDITION_BLESSINGS.find((b) => b.id === id);
      assert.equal(def?.poolTier, 'primordial');
    }

    // 3. 同系羁绊计算
    const syns = computeActiveSynergies(['blessing_shatter_nova', 'blessing_edge_honing']);
    assert.ok(syns.some((s) => s.id === 'syn_break'));

    // 4. 永久灵印 + 秘境灵枢天赋（开局赐福 + 洗签秘术 + 三才候补）+ 煞阶解锁
    let p = makePartyPlayer(8888, 22);
    p = { ...p, gold: 300, expeditionMeta: { seals: 120, highestClearedTierByRealm: {}, talents: {} } };
    assert.equal(EXPEDITION_TALENTS.length, 6);
    assert.equal(unlockedShaTierForRealm(p, 'realm_shield_corridor'), 0);

    const u1 = upgradeExpeditionTalent(p, 'talent_opening_gift');
    assert.ok(u1.ok);
    const u2 = upgradeExpeditionTalent(u1.state, 'talent_reroll');
    assert.ok(u2.ok);
    const u3 = upgradeExpeditionTalent(u2.state, 'talent_third_reserve');
    assert.ok(u3.ok);
    p = u3.state;

    // 踏入秘境：开局赐福自动触发第 1 层三选一，且候补席位扩为 3 人（若花名册足够）
    const started = startExpedition(p, 'realm_shield_corridor', { mode: 'empowered', seed: 777 });
    assert.ok(started.ok);
    p = started.state;
    assert.equal(p.expeditionRun?.phase, 'blessing_pick');
    assert.equal(p.expeditionRun?.pendingDraftIsOpening, true);
    assert.equal(p.expeditionRun?.pendingBlessingChoices?.length, 3);
    assert.equal(p.expeditionRun?.rerollsLeft, 1);

    // 免费洗签重抽 1 次，再按 35 -> 70 -> 140 灵石递增付费重抽 3 次，第 4 次触发每轮上限拦截
    const firstChoices = [...p.expeditionRun!.pendingBlessingChoices!];
    const r1 = rerollExpeditionBlessings(p);
    assert.ok(r1.ok);
    assert.equal(r1.state.expeditionRun?.rerollsLeft, 0);
    assert.equal(r1.state.expeditionRun?.draftPaidRerolls, 0);
    assert.equal(r1.state.gold, p.gold);
    assert.notDeepEqual(r1.state.expeditionRun?.pendingBlessingChoices, firstChoices);

    let paidState = { ...r1.state, gold: r1.state.gold + 400 };
    for (const stepCost of [35, 70, 140]) {
      const before = paidState.gold;
      const res = rerollExpeditionBlessings(paidState);
      assert.ok(res.ok, `expected reroll at cost ${stepCost} to succeed`);
      assert.equal(before - res.state.gold, stepCost);
      paidState = res.state;
    }
    assert.equal(paidState.expeditionRun?.draftPaidRerolls, 3);
    const rOver = rerollExpeditionBlessings(paidState);
    assert.equal(rOver.ok, false, '4th paid reroll in same draft must be blocked');

    // 选定开局赐福后留在第 1 层（不跳过第 1 层），且本轮付费洗签计数归零
    const pickId = paidState.expeditionRun!.pendingBlessingChoices![0]!;
    const picked = pickExpeditionBlessing(paidState, pickId);
    assert.ok(picked.ok);
    assert.equal(picked.state.expeditionRun?.depth, 1);
    assert.equal(picked.state.expeditionRun?.phase, 'choosing');
    assert.equal(picked.state.expeditionRun?.draftPaidRerolls, 0);
    assert.equal(picked.state.expeditionRun?.blessingStacks?.[pickId], 1);

    // 验证同名叠重 + 一路打通解锁「一煞」并获秘境灵印
    p = picked.state;
    const sealsBefore = p.expeditionMeta?.seals ?? 0;
    let guard = 0;
    while (p.expeditionRun && p.expeditionRun.phase !== 'finished' && guard++ < 30) {
      const cur = p.expeditionRun;
      if (cur.phase === 'choosing') {
        p = chooseExpeditionNode(p, cur.currentChoices[0]!.id).state;
      } else if (cur.phase === 'event') {
        const opts = cur.activeNode!.eventOptions!;
        const chainOpt = opts.find((o) => o.effect === 'chain_payoff' || o.effect === 'chain_foreshadow');
        const safe = chainOpt ?? opts.find((o) => o.effect === 'meditate_mindset' || o.effect === 'camp_heal') ?? opts[0]!;
        p = resolveExpeditionEvent(p, safe.id).state;
      } else if (cur.phase === 'merchant') {
        p = leaveExpeditionMerchant(p).state;
      } else if (cur.phase === 'retreat_choice') {
        p = decideExpeditionRetreat(p, 'push_deeper').state;
      } else if (cur.phase === 'blessing_pick') {
        p = pickExpeditionBlessing(p, cur.pendingBlessingChoices![0]!).state;
      }
    }
    assert.equal(p.expeditionRun?.phase, 'finished');
    assert.ok((p.expeditionMeta?.seals ?? 0) > sealsBefore, 'expected permanent seals gained');
    if (p.expeditionRun?.outcome === 'cleared') {
      assert.equal(unlockedShaTierForRealm(p, 'realm_shield_corridor'), 1);
      assert.equal(p.expeditionRun.unlockedNextShaTier, 1);
    }
    // 确认导出函数可安全调用
    assert.equal(typeof applyRealmLawOnStart, 'function');
    assert.equal(typeof applyExpeditionBlessingsOnStart, 'function');
  });

  it('Wave 1 fixes: maiden auto-blessing excludes curse pacts/locked traps, Demon Forge targets true boss & spawns borrow shades, replay snapshot captured', () => {
    // 1. 新手首探开局自动赐福（免三选一墙）且绝不为魔契或未解锁机制陷阱
    for (let seed = 101; seed <= 125; seed += 1) {
      const fresh = grantStarterEquipmentKit(createInitialPlayer(seed));
      const started = startExpedition(fresh, 'realm_shield_corridor', { maidenRun: true, seed });
      assert.equal(started.ok, true);
      assert.equal(started.state.expeditionRun?.phase, 'choosing');
      const picks = started.state.expeditionRun?.blessings ?? [];
      assert.equal(picks.length, 1);
      for (const bid of picks) {
        const def = EXPEDITION_BLESSING_MAP.get(bid);
        assert.ok(def, `unknown blessing ${bid}`);
        assert.notEqual(def?.isPact, true, `maiden opening should never offer pact ${bid}`);
        assert.notEqual(bid, 'blessing_venom_surge', 'maiden opening should not offer DOT trap');
      }
    }

    // 2. 炼魔台「借影」精准命中真正的 rank===boss 首领并召出 2 名魔影卫 + 记录开局重演快照
    let vet = makePartyPlayer(555, 160);
    vet = { ...vet, wins: 8, chapterCleared: 2 };
    const s = startExpedition(vet, 'realm_shield_corridor', {
      mode: 'empowered',
      demonInfusions: ['borrow', 'spark'],
      seed: 909,
    });
    assert.equal(s.ok, true);
    let run = s.state.expeditionRun!;
    // 直达第 6 层 Boss 节点
    const bossNode = {
      id: 'd6_boss',
      depth: 6,
      lane: 0,
      kind: 'boss' as const,
      title: '盾鸣古廊·秘境魔主',
      hint: 'Boss',
      encounterId: 'boss_wall',
    };
    const atBoss: PlayerState = {
      ...s.state,
      expeditionRun: { ...run, depth: 6, phase: 'choosing', currentChoices: [bossNode] },
    };
    const bossFight = chooseExpeditionNode(atBoss, bossNode.id);
    assert.equal(bossFight.ok, true);
    assert.ok(bossFight.battle, 'boss battle should be returned');
    const bossUnit = bossFight.battle!.enemy.units.find((u) => u.rank === 'boss');
    assert.ok(bossUnit, 'true boss unit must exist');
    assert.match(bossUnit!.name, /魔尊|魔主|天劫|千面/, `true boss should receive demon title, got ${bossUnit!.name}`);
    const enemyShades = bossFight.battle!.enemy.units.filter((u) => u.shadeOf === bossUnit!.uid);
    assert.equal(enemyShades.length, 2, 'borrow infusion must spawn 2 real enemy shadow guards');
    assert.ok(bossFight.battle!.initialUnitsSnapshot, 'battle must store initialUnitsSnapshot for lossless replay');
    assert.ok(bossFight.battle!.initialUnitsSnapshot!.enemy.length >= 3);
  });
});
