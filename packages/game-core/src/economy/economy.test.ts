import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { createRng } from '../shared/rng.js';
import { generateEquipment } from '../equipment/generate.js';
import { tryDisassemble } from '../equipment/disassemble.js';
import {
  CORE_EQUIP_SLOTS,
  consolidateGearToCoreSixSlots,
  isCoreEquipSlot,
} from '../equipment/coreSlots.js';
import { t3GroupOf } from '../equipment/catalog/slots.js';
import { getItemCount, transactItems } from '../items/ledger.js';
import { getProgressiveDisclosure } from '../chapter/progressiveDisclosure.js';
import { unlockSoulAspect, mountSoulAspect } from '../character/soulAspects.js';
import {
  CAVE_MARKET_MAX_REFRESH_PER_DAY,
  CAVE_MARKET_REFRESH_GOLD,
  buyCaveMarketOffer,
  decodeBuildShareCode,
  encodeBuildShareCode,
  getCaveMarketStock,
  refreshCaveMarket,
  salvageLegacyNoise,
} from './caveMarket.js';

describe('Phase 1d & Phase 2: 6 Core Slots, Cave Market, Progressive Disclosure, 30-Day Economy Sim', () => {
  it('defines 6 core slots covering weapon/armor/accessory and consolidates legacy 12-slot saves losslessly', () => {
    assert.equal(CORE_EQUIP_SLOTS.length, 6);
    const groups = new Set(CORE_EQUIP_SLOTS.map((s) => t3GroupOf(s)));
    assert.deepEqual([...groups].sort(), ['accessory', 'armor', 'weapon']);
    assert.equal(isCoreEquipSlot('weapon'), true);
    assert.equal(isCoreEquipSlot('chest'), true);
    assert.equal(isCoreEquipSlot('head'), false);

    const rng = createRng(101);
    const chest = generateEquipment(rng, 'chest', { itemLevel: 5 });
    const head = generateEquipment(rng, 'head', { itemLevel: 5 });
    const ring1 = generateEquipment(rng, 'ring1', { itemLevel: 5 });
    let p = createInitialPlayer(101);
    p = {
      ...p,
      inventory: [...p.inventory, chest, head, ring1],
      characterEquip: {
        ...p.characterEquip,
        hero: {
          ...(p.characterEquip?.hero ?? {}),
          chest: chest.id,
          head: head.id,
          ring1: ring1.id,
        },
      },
    };
    const beforeCount = p.inventory.length;
    const res = consolidateGearToCoreSixSlots(p);
    assert.equal(res.ok, true);
    assert.equal(res.remappedItems, 2);
    assert.equal(res.unequippedConflicts, 1, 'head colliding with existing chest should safely return to bag');
    assert.equal(res.state.inventory.length, beforeCount, 'zero items lost during consolidation');
    assert.ok(res.state.inventory.every((e) => isCoreEquipSlot(e.slot)));
    assert.equal(res.state.characterEquip?.hero?.chest, chest.id);
    assert.equal(res.state.characterEquip?.hero?.trinket1, ring1.id);
  });

  it('runs Cave Market atomic purchases, daily refresh caps, and legacy noise salvage', () => {
    const now = Date.UTC(2026, 6, 15, 10, 0, 0);
    // Band 2 初开坊市仅售日常核心 5 样基座（含可选特惠插件丹匣时 ≤ 6 样；0 奇珍、0 调息/悟道茶、0 残魂、0 引魔香）
    const pBand2 = { ...createInitialPlayer(202), wins: 3 };
    const offersBand2 = getCaveMarketStock(pBand2, now).offers;
    assert.equal(offersBand2.filter((o) => !o.id.startsWith('offer_plugin_')).length, 5);
    assert.equal(
      offersBand2.some(
        (o) =>
          o.id === 'offer_tea' ||
          o.id === 'offer_rations' ||
          o.id === 'offer_charm' ||
          o.id === 'offer_fragments' ||
          o.kind === 'treasure' ||
          o.kind === 'aspect_shard',
      ),
      false,
    );

    // Band 3（破入筑基境 Lv.40）开放秘境补给、器胚与初阶地宝黑货
    const base202 = createInitialPlayer(202);
    let p: ReturnType<typeof createInitialPlayer> = {
      ...base202,
      wins: 3,
      chapterCleared: 1,
      roster: { ...base202.roster, hero: { ...base202.roster.hero!, level: 40, breakthroughTier: 1 } },
    };
    p = transactItems(p, { gain: [{ itemId: 'gold', count: 3000 }] }).state;
    const { offers } = getCaveMarketStock(p, now);
    assert.ok(offers.length >= 9);

    // Buy strategy consumable & fate_token
    const buyTea = buyCaveMarketOffer(p, 'offer_tea', now);
    assert.equal(buyTea.ok, true);
    p = buyTea.state;
    assert.equal(getItemCount(p, 'cons_wudao_tea'), 1);

    const ticketsBefore = getItemCount(p, 'ticket');
    const buyFate = buyCaveMarketOffer(p, 'offer_fate', now);
    assert.equal(buyFate.ok, true);
    p = buyFate.state;
    assert.equal(getItemCount(p, 'ticket'), ticketsBefore + 1);

    // Buy curated 6-core-slot equipment
    const gearOffer = offers.find((o) => o.kind === 'equipment')!;
    const buyGear = buyCaveMarketOffer(p, gearOffer.id, now);
    assert.equal(buyGear.ok, true);
    assert.ok(buyGear.item && isCoreEquipSlot(buyGear.item.slot));
    p = buyGear.state;

    // Refresh up to daily cap with escalating gold costs: 150 -> 300 -> 600
    const expectedRefreshCosts = [150, 300, 600];
    for (let i = 0; i < CAVE_MARKET_MAX_REFRESH_PER_DAY; i += 1) {
      const goldBefore = p.gold;
      const ref = refreshCaveMarket(p, now);
      assert.equal(ref.ok, true);
      assert.equal(goldBefore - ref.state.gold, expectedRefreshCosts[i]);
      p = ref.state;
    }
    const overRef = refreshCaveMarket(p, now);
    assert.equal(overRef.ok, false);

    // Salvage legacy gems/rerollDust/sealStamp
    p = {
      ...p,
      gems: [{ gemId: 'gem_atk', count: 3 }],
      rerollDust: 4,
      sealStamp: {
        condition: { defId: 'skill_power', name: '技威', value: 0.1, min: 0.05, max: 0.12 },
        sourceSlot: 'weapon',
        wearTier: 1,
        sourceRarity: 'rare',
      },
    };
    const salvagedTicketsBefore = getItemCount(p, 'ticket');
    const salvaged = salvageLegacyNoise(p);
    assert.equal(salvaged.ok, true);
    assert.equal(salvaged.state.gems?.length, 0);
    assert.equal(salvaged.state.rerollDust, 0);
    assert.equal(salvaged.state.sealStamp, undefined);
    assert.ok(salvaged.goldGained > 0 && salvaged.stonesGained > 0 && getItemCount(salvaged.state, 'ticket') > salvagedTicketsBefore);
  });

  it('tracks 3-stage progressive disclosure and round-trips build share codes', () => {
    let p = createInitialPlayer(303);
    assert.equal(getProgressiveDisclosure(p).stage, 1);

    p = { ...p, chapterCleared: 1 };
    assert.equal(getProgressiveDisclosure(p).stage, 2);

    p = { ...p, chapterCleared: 2 };
    assert.equal(getProgressiveDisclosure(p).stage, 3);

    p = unlockSoulAspect(p, 'aspect_libai').state;
    p = mountSoulAspect(p, 'hero', 'aspect_libai').state;
    p = {
      ...p,
      daoCodex: {
        discoveredResonances: ['res_shadow_tempest', 'res_mirror_thunder'],
        revealedClues: [],
        mindset: 6,
      },
    };
    const code = encodeBuildShareCode(p);
    assert.ok(code.startsWith('MOYU-BUILD-'));
    const decoded = decodeBuildShareCode(code);
    assert.equal(decoded.ok, true);
    assert.equal(decoded.payload?.aspects.hero, 'aspect_libai');
    assert.equal(decoded.payload?.resonances.length, 2);
    assert.ok(decoded.summary?.includes('李白法相'));
  });

  it('passes 30-day active economy simulation with healthy gold sinks and <50 idle bag items', () => {
    let p = createInitialPlayer(505);
    const rng = createRng(505);
    let totalGoldEarned = 0;
    let totalGoldSpent = 0;
    let maxBagSize = 0;

    const baseDayMs = Date.UTC(2026, 6, 1, 12, 0, 0);
    for (let day = 0; day < 30; day += 1) {
      const now = baseDayMs + day * 86_400_000;

      // 1. Daily active expedition & dungeon earnings (~950-1250 gold + 4 core-slot drops)
      const dailyGold = rng.int(950, 1250);
      totalGoldEarned += dailyGold;
      const earned = transactItems(p, {
        gain: [
          { itemId: 'gold', count: dailyGold },
          { itemId: 'xiuwei', count: 80 },
          { itemId: 'mat_herb_mist', count: 4 },
        ],
      });
      assert.equal(earned.ok, true);
      p = earned.state;

      const drops = [];
      for (let d = 0; d < 4; d += 1) {
        const slot = rng.pick(CORE_EQUIP_SLOTS);
        drops.push(generateEquipment(rng, slot, { itemLevel: 5 + Math.floor(day / 5) * 5 }));
      }
      p = { ...p, inventory: [...p.inventory, ...drops] };

      // 2. Daily Cave Market purchases (active gold sinks)
      const { offers } = getCaveMarketStock(p, now);
      const priorityIds = ['offer_rations', 'offer_fate', 'offer_enhance', 'offer_tea'];
      for (const oid of priorityIds) {
        const offer = offers.find((o) => o.id === oid);
        if (!offer || p.gold < offer.goldCost) continue;
        const goldBefore = p.gold;
        const bought = buyCaveMarketOffer(p, oid, now);
        if (bought.ok) {
          totalGoldSpent += goldBefore - bought.state.gold;
          p = bought.state;
        }
      }
      // Every 3rd day buy the rotating Soul Aspect shard or refresh market
      if (day % 3 === 0) {
        const aspectOffer = offers.find((o) => o.kind === 'aspect_shard');
        if (aspectOffer && p.gold >= aspectOffer.goldCost) {
          const goldBefore = p.gold;
          const bought = buyCaveMarketOffer(p, aspectOffer.id, now);
          if (bought.ok) {
            totalGoldSpent += goldBefore - bought.state.gold;
            p = bought.state;
          }
        }
      }
      if (day % 5 === 0 && p.gold >= CAVE_MARKET_REFRESH_GOLD + 400) {
        const ref = refreshCaveMarket(p, now);
        if (ref.ok) {
          totalGoldSpent += CAVE_MARKET_REFRESH_GOLD;
          p = ref.state;
        }
      }

      // 3. Smart bag management: disassemble surplus unequipped low-rarity gear when bag > 30
      if (p.inventory.length > 30) {
        const equippedIds = new Set(
          Object.values(p.characterEquip ?? {}).flatMap((eq) => Object.values(eq ?? {})),
        );
        const candidates = p.inventory.filter(
          (item) => !equippedIds.has(item.id) && !item.favorite && item.rarity !== 'legendary',
        );
        for (const trash of candidates.slice(0, p.inventory.length - 24)) {
          const dis = tryDisassemble(p, trash.id);
          if (dis.ok) p = dis.state;
        }
      }

      maxBagSize = Math.max(maxBagSize, p.inventory.length);
      assert.ok(p.gold >= 0, `day ${day}: negative gold`);
      assert.ok(getItemCount(p, 'fate_token') >= 0, `day ${day}: negative fate_token`);
    }

    const sinkRatio = totalGoldSpent / Math.max(1, totalGoldEarned);
    assert.ok(
      sinkRatio >= 0.45 && sinkRatio <= 0.98,
      `expected healthy 30-day gold sink ratio in [0.45, 0.98], got ${sinkRatio.toFixed(3)} (spent=${totalGoldSpent}, earned=${totalGoldEarned})`,
    );
    assert.ok(maxBagSize < 50, `expected max idle bag size < 50, got ${maxBagSize}`);
    assert.ok(
      getItemCount(p, 'ticket') * 100 + getItemCount(p, 'fate_token') >= 1000,
      '30 days of active play should yield meaningful recruit ticket/fate progression',
    );
  });
});
