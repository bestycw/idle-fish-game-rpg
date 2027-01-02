import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { createRng } from '../shared/rng.js';
import { generateEquipment } from './generate.js';
import { equipItem } from './equipment.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { prepareShadows } from '../traits/shadows.js';
import { getItemCount } from '../items/ledger.js';
import { getDaoSealBalance } from '../economy/resourceSpine.js';
import { getCaveMarketStock, buyCaveMarketOffer } from '../economy/caveMarket.js';
import {
  HEAVENLY_TREASURES,
  NATAL_ARTIFACT_FORMS,
  SPIRIT_ORE_TO_ARTIFACT_EXP,
  TREASURE_AUCTION_FATE,
  TREASURE_AUCTION_GOLD,
  TREASURE_CONSUME_SEALS,
  TREASURE_CONSUME_XIUWEI,
  absorbLegacySpiritOre,
  artifactFeedableByAffinity,
  artifactFeedableEquipment,
  artifactPowerSlotCount,
  awakenNatalArtifact,
  feedEquipmentToArtifact,
  feedGearMatsToArtifact,
  getNatalArtifactTier,
  getTreasureCount,
  grantHeavenlyTreasure,
  rebindNatalArtifact,
  renameNatalArtifact,
  resolveArtifactTemperament,
  switchArtifactForm,
  toggleArtifactPower,
  useHeavenlyTreasure,
} from './natalArtifact.js';

describe('天材地宝（一物三用）× 本命法宝 2.0（一宝四态 × 喂养塑灵）', () => {
  it('免费认主、改绑、更名、吞噬闲置装备并自动保护穿戴与收藏装备', () => {
    let player = createInitialPlayer(101);
    const rng = createRng(777);
    const wornWeapon = generateEquipment(rng, 'weapon', { itemLevel: 15, rarity: 'epic' });
    const favChest = { ...generateEquipment(rng, 'chest', { itemLevel: 15, rarity: 'rare' }), favorite: true };
    const idle1 = generateEquipment(rng, 'legs', { itemLevel: 18, rarity: 'rare' });
    const idle2 = generateEquipment(rng, 'feet', { itemLevel: 20, rarity: 'epic' });

    player = { ...player, inventory: [wornWeapon, favChest, idle1, idle2] };
    player = equipItem(player, wornWeapon.id, 'hero');

    const aw = awakenNatalArtifact(player, 'hero', '青莲本命剑');
    assert.equal(aw.ok, true);
    assert.equal(aw.state.natalArtifact?.name, '青莲本命剑');
    assert.equal(aw.state.natalArtifact?.level, 1);
    assert.equal(aw.state.natalArtifact?.form, 'sword');
    player = aw.state;

    // 仅 idle1 与 idle2 可被吞噬，已穿戴与收藏装备自动受保护
    const feedable = artifactFeedableEquipment(player);
    assert.deepEqual(feedable.map((e) => e.id).sort(), [idle1.id, idle2.id].sort());

    // 投喂腿甲/鞋履主要滋养【罡壁脉】并孕育【镇岳器灵】！
    const fed = feedEquipmentToArtifact(player, [wornWeapon.id, favChest.id, idle1.id, idle2.id]);
    assert.equal(fed.ok, true);
    assert.ok(fed.expGained > 200);
    assert.ok(fed.affinityGained.gang > fed.affinityGained.feng);
    assert.equal(resolveArtifactTemperament(fed.state.natalArtifact!.affinities!).id, 'mountain_ward');
    assert.deepEqual(fed.state.inventory.map((e) => e.id).sort(), [wornWeapon.id, favChest.id].sort());
    assert.ok(fed.state.natalArtifact!.level > 1);

    const renamed = renameNatalArtifact(fed.state, '太虚剑胎');
    assert.equal(renamed.ok, true);
    assert.equal(renamed.state.natalArtifact?.name, '太虚剑胎');

    const deployedOther = Object.keys(renamed.state.formation).find((id) => id !== 'hero');
    if (deployedOther) {
      const rebound = rebindNatalArtifact(renamed.state, deployedOther);
      expectTruthy(rebound.ok);
      assert.equal(rebound.state.natalArtifact?.ownerId, deployedOther);
    }
  });

  it('吃什么长什么：定向投喂兵刃养锋芒/剑骨、淬灵石注灵枢/天机、四脉圆融孕育混沌道胎', () => {
    let p = awakenNatalArtifact(createInitialPlayer(109), 'hero', '百变灵胎').state;
    const rng = createRng(999);
    const w1 = generateEquipment(rng, 'weapon', { itemLevel: 20, rarity: 'epic' });
    const c1 = generateEquipment(rng, 'chest', { itemLevel: 20, rarity: 'epic' });
    p = { ...p, inventory: [w1, c1], enhanceStones: 30 };

    // 按脉络筛选闲置装
    assert.deepEqual(artifactFeedableByAffinity(p, 'feng').map((i) => i.id), [w1.id]);
    assert.deepEqual(artifactFeedableByAffinity(p, 'gang').map((i) => i.id), [c1.id]);

    // 只喂兵刃 → 锋芒独尊 → 剑骨器灵
    const fedSword = feedEquipmentToArtifact(p, [w1.id]);
    assert.equal(resolveArtifactTemperament(fedSword.state.natalArtifact!.affinities!).id, 'sword_bone');

    // 用淬灵石定向狂注灵枢脉 → 追平并反超，蜕变为天机器灵！
    const fedLing = feedGearMatsToArtifact(fedSword.state, 15, 'ling');
    assert.equal(fedLing.ok, true);
    assert.equal(resolveArtifactTemperament(fedLing.state.natalArtifact!.affinities!).id, 'celestial_loom');

    // 四脉均衡 >= 120 → 混沌道胎
    assert.equal(
      resolveArtifactTemperament({ feng: 200, gang: 180, ling: 190, sha: 170 }).id,
      'chaos_embryo',
    );
  });

  it('无损收编旧版留影矿（未铸宝拦截、铸宝后可化入），并可用淬灵石直接温养至灵宝/仙器进阶', () => {
    let player = createInitialPlayer(202);
    player = {
      ...player,
      enhanceStones: 20,
      materials: { ...(player.materials ?? {}), mat_ore_spirit: 10 },
    };

    // 未铸就本命法宝前拦截留影矿化入，避免跳过认主选型仪式
    assert.equal(absorbLegacySpiritOre(player).ok, false);
    player = awakenNatalArtifact(player, 'hero', '青竹本命剑').state;
    const absorbed = absorbLegacySpiritOre(player);
    assert.equal(absorbed.ok, true);
    assert.equal(absorbed.state.materials?.mat_ore_spirit ?? 0, 0);
    assert.ok(absorbed.state.natalArtifact);
    assert.equal(SPIRIT_ORE_TO_ARTIFACT_EXP * 10, 1800);
    assert.ok(absorbed.state.natalArtifact!.level >= 8);
    // 留影矿主养煞蚀脉 → 噬魂器灵
    assert.equal(resolveArtifactTemperament(absorbed.state.natalArtifact!.affinities!).id, 'soul_reaver');

    const fedMats = feedGearMatsToArtifact(absorbed.state, 15);
    assert.equal(fedMats.ok, true);
    assert.equal(fedMats.state.enhanceStones, 5);
    assert.ok(getNatalArtifactTier(fedMats.state.natalArtifact!.level).powerSlots >= 1);
  });

  it('天材地宝一物三用（祭炼法宝 / 吞服证道 / 坊市寄拍）与永久神通库自由切换', () => {
    let player = createInitialPlayer(303);
    assert.equal(HEAVENLY_TREASURES.length, 8);
    assert.equal(NATAL_ARTIFACT_FORMS.length, 4);

    player = grantHeavenlyTreasure(player, 'treasure_blood_orb', 1);
    player = grantHeavenlyTreasure(player, 'treasure_thunder_dew', 1);
    player = grantHeavenlyTreasure(player, 'treasure_crimson_heart', 1);
    assert.equal(getTreasureCount(player, 'treasure_blood_orb'), 1);

    // 1) 吞服证道：修为 + 悟道印
    const xiuBefore = player.currencies.xiuwei ?? 0;
    const sealsBefore = getDaoSealBalance(player);
    const consumed = useHeavenlyTreasure(player, 'treasure_crimson_heart', 'consume_dao');
    assert.equal(consumed.ok, true);
    assert.equal(consumed.state.currencies.xiuwei, xiuBefore + TREASURE_CONSUME_XIUWEI);
    assert.equal(getDaoSealBalance(consumed.state), sealsBefore + TREASURE_CONSUME_SEALS);
    assert.equal(getTreasureCount(consumed.state, 'treasure_crimson_heart'), 0);

    // 2) 坊市寄拍：灵石 + 悟道印（V25 移除寻访缘分碎片）
    const goldBefore = consumed.state.gold;
    const sealsBeforeAuction = getDaoSealBalance(consumed.state);
    const auctioned = useHeavenlyTreasure(consumed.state, 'treasure_thunder_dew', 'auction_market');
    assert.equal(auctioned.ok, true);
    assert.ok(auctioned.state.gold > goldBefore + TREASURE_AUCTION_GOLD);
    assert.ok(getDaoSealBalance(auctioned.state) >= sealsBeforeAuction + 8);

    // 3) 祭炼本命法宝：永久解锁神通 + 灌注煞蚀脉 + 随时切槽 & 切器型
    const p = {
      ...auctioned.state,
      natalArtifact: {
        name: '玄金剑',
        ownerId: 'hero',
        level: 10,
        exp: 0,
        form: 'sword' as const,
        affinities: { feng: 100, gang: 40, ling: 40, sha: 20 },
        unlockedPowers: ['treasure_taiyi_gold' as const],
        equippedPowers: ['treasure_taiyi_gold' as const],
      },
    };
    const infused = useHeavenlyTreasure(p, 'treasure_blood_orb', 'infuse_artifact');
    assert.equal(infused.ok, true);
    assert.ok(infused.state.natalArtifact?.unlockedPowers.includes('treasure_blood_orb'));
    assert.ok((infused.state.natalArtifact?.affinities?.sha ?? 0) >= 150);
    assert.equal(artifactPowerSlotCount(infused.state.natalArtifact!.level), 1);

    const swapped = toggleArtifactPower(infused.state, 'treasure_blood_orb');
    assert.equal(swapped.ok, true);
    assert.deepEqual(swapped.state.natalArtifact?.equippedPowers, ['treasure_blood_orb']);

    const morphed = switchArtifactForm(swapped.state, 'cauldron');
    assert.equal(morphed.ok, true);
    assert.equal(morphed.state.natalArtifact?.form, 'cauldron');
  });

  it('洞府坊市按奇珍梯度上架：前期 0 奇珍，渡第一劫后每日轮换初阶地宝并可正常购入奇珍匣', () => {
    const fresh = { ...createInitialPlayer(404), gold: 2000 };
    assert.equal(getCaveMarketStock(fresh, Date.UTC(2026, 4, 10)).offers.some((o) => o.kind === 'treasure'), false);

    // 仅渡第一劫未破筑基仍为 0 奇珍；破入筑基境（Lv.40 · breakthroughTier=1）后每日轮换初阶地宝并可购入
    const qiAfterOrder1 = { ...fresh, chapterCleared: 1 };
    assert.equal(getCaveMarketStock(qiAfterOrder1, Date.UTC(2026, 4, 10)).offers.some((o) => o.kind === 'treasure'), false);

    const player = {
      ...qiAfterOrder1,
      roster: { ...qiAfterOrder1.roster, hero: { ...qiAfterOrder1.roster.hero!, level: 40, breakthroughTier: 1 } },
    };
    const { offers } = getCaveMarketStock(player, Date.UTC(2026, 4, 10));
    const treasureOffer = offers.find((o) => o.kind === 'treasure');
    assert.ok(treasureOffer);

    const bought = buyCaveMarketOffer(player, treasureOffer!.id, Date.UTC(2026, 4, 10));
    expectTruthy(bought.ok);
    assert.equal(getTreasureCount(bought.state, treasureOffer!.treasureId!), 1);
  });

  it('实战总线接入：四态器型（丹鼎立盾回血 / 镇印群攻 / 玄镜折射）与器灵品格生效', () => {
    // 1) 乾坤丹鼎 + 镇岳器灵
    const pCauldron = {
      ...createInitialPlayer(505),
      natalArtifact: {
        name: '青莲丹鼎',
        ownerId: 'hero',
        level: 16,
        exp: 0,
        form: 'cauldron' as const,
        affinities: { feng: 40, gang: 260, ling: 60, sha: 40 },
        unlockedPowers: ['treasure_crimson_heart' as const],
        equippedPowers: ['treasure_crimson_heart' as const],
      },
    };
    const b1 = createBattle(buildPlayerParty(pCauldron), 9001, 0, { pressure: 0.7 });
    prepareShadows(pCauldron, b1);
    assert.equal(b1.natalArtifact?.form, 'cauldron');
    assert.equal(b1.natalArtifact?.temperament, 'mountain_ward');
    // 镇岳器灵开战立盾
    assert.ok(b1.player.units[0]!.shield > 0);
    const f1 = runAutoBattle(b1, 9001);
    assert.ok(f1.log.some((l) => l.includes('乾坤丹鼎')));

    // 2) 翻天镇印 + 剑骨器灵
    const pSeal = {
      ...createInitialPlayer(506),
      natalArtifact: {
        name: '翻天镇印',
        ownerId: 'hero',
        level: 22,
        exp: 0,
        form: 'seal' as const,
        affinities: { feng: 300, gang: 50, ling: 120, sha: 50 },
        unlockedPowers: ['treasure_taiyi_gold' as const, 'treasure_primordial_marrow' as const],
        equippedPowers: ['treasure_taiyi_gold' as const, 'treasure_primordial_marrow' as const],
      },
    };
    const b2 = createBattle(buildPlayerParty(pSeal), 9002, 0, { pressure: 0.7 });
    prepareShadows(pSeal, b2);
    assert.equal(b2.natalArtifact?.form, 'seal');
    assert.equal(b2.natalArtifact?.temperament, 'sword_bone');
    const f2 = runAutoBattle(b2, 9002);
    assert.ok(f2.log.some((l) => l.includes('翻天镇印')));
  });
});

function expectTruthy(v: unknown): void {
  assert.equal(Boolean(v), true);
}
