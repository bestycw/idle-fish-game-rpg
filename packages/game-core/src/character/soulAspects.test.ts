import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer } from '../save/player.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle, stepBattle } from '../combat/combat.js';
import { DEEP_TEMPLATE_IDS, getTemplate } from './templates.js';
import { STARTER_EPIC_POOL } from './starterRoster.js';
import { CH1_TEACH_RARE_POOL } from '../chapter/ch1TeachGate.js';
import { MORPH_STONE_DEFS } from '../equipment/morphs.js';
import { resolveActiveLegendTagsForUnits } from './roster/legendTagBonds.js';
import { getItemCount, transactItems } from '../items/ledger.js';
import {
  CORE_BODY_IDS,
  SOUL_ASPECT_REGISTRY,
  getSoulAspectDef,
  isCoreBodyId,
  mountSoulAspect,
  normalizeSoulAspects,
  reclaimExpandBodiesToAspects,
  unlockSoulAspect,
  unmountSoulAspect,
  upgradeSoulAspect,
} from './soulAspects.js';
import {
  CORE_PULL_FATE_COST,
  ASPECT_PULL_FATE_COST,
  exchangeLegacyToFateTokens,
  pullCoreBodies,
  pullSoulAspects,
} from '../gacha/soulRecruit.js';
import type { PlayerState, SaveAdapter } from '../shared/types.js';

describe('Phase 1c: 36 Core Bodies + 72 Soul Aspects + Bidirectional Bonds', () => {
  it('partitions 100 live templates into 36 Core Bodies + 64 Historical Aspects + 8 Absorbed Morphs = 72 Aspects', () => {
    assert.equal(CORE_BODY_IDS.length, 36);
    for (const id of CORE_BODY_IDS) assert.ok(getTemplate(id), `core body missing template: ${id}`);
    for (const id of DEEP_TEMPLATE_IDS) assert.equal(isCoreBodyId(id), true, `deep missing: ${id}`);
    for (const id of STARTER_EPIC_POOL) assert.equal(isCoreBodyId(id), true, `starter epic missing: ${id}`);
    for (const id of CH1_TEACH_RARE_POOL) {
      if (getTemplate(id)) assert.equal(isCoreBodyId(id), true, `live ch1 rare missing: ${id}`);
    }

    assert.equal(SOUL_ASPECT_REGISTRY.length, 64 + MORPH_STONE_DEFS.length);
    const ids = new Set(SOUL_ASPECT_REGISTRY.map((a) => a.id));
    assert.equal(ids.size, SOUL_ASPECT_REGISTRY.length);
    for (const aspect of SOUL_ASPECT_REGISTRY) {
      assert.ok(aspect.name.length >= 4);
      assert.ok(aspect.legendTags.length >= 1, `missing legendTags on ${aspect.id}`);
      assert.equal(aspect.rankCopy.length, 3);
    }
  });

  it('activates higher-tier Legend Tag Bonds jointly from Core Bodies + mounted Soul Aspects', () => {
    let p = createInitialPlayer(101);
    p = {
      ...p,
      roster: {
        ...p.roster,
        zhaoyun: { ...p.roster.zhaoyun!, owned: true },
        guanyu: { ...p.roster.guanyu!, owned: true },
      },
      formation: { hero: 2, zhaoyun: 9, guanyu: 1 },
    };

    // Without Soul Aspects: zhaoyun + guanyu = 2 tag_war_god (锋出鞘)
    const beforeUnits = buildPlayerParty(p);
    const beforeBonds = resolveActiveLegendTagsForUnits(beforeUnits);
    const beforeWar = beforeBonds.find((b) => b.def.id === 'tag_war_god');
    assert.equal(beforeWar?.count, 2);

    // Unlock & mount hanxin (war_god + master_mind) on hero, and lishimin (first_emperor + war_god) on zhaoyun
    p = unlockSoulAspect(p, 'aspect_hanxin').state;
    p = unlockSoulAspect(p, 'aspect_lishimin').state;
    p = unlockSoulAspect(p, 'aspect_caocao').state; // first_emperor + master_mind on guanyu
    assert.equal(mountSoulAspect(p, 'hero', 'aspect_hanxin').ok, true);
    p = mountSoulAspect(p, 'hero', 'aspect_hanxin').state;
    p = mountSoulAspect(p, 'zhaoyun', 'aspect_lishimin').state;
    p = mountSoulAspect(p, 'guanyu', 'aspect_caocao').state;

    const afterUnits = buildPlayerParty(p);
    const afterBonds = resolveActiveLegendTagsForUnits(afterUnits);
    const afterWar = afterBonds.find((b) => b.def.id === 'tag_war_god');
    const afterMind = afterBonds.find((b) => b.def.id === 'tag_master_mind');
    const afterEmp = afterBonds.find((b) => b.def.id === 'tag_first_emperor');
    assert.equal(afterWar?.count, 4, '2 bodies + 2 aspects should reach 4-piece 万世名将');
    assert.equal(afterWar?.tier.log, '国士无双');
    assert.equal(afterMind?.count, 2, '2 aspects alone should activate 2-piece 绝代谋臣');
    assert.equal(afterEmp?.count, 2, '2 aspects alone should activate 2-piece 千古一帝');

    const battle = createBattle(afterUnits, 77, 0);
    assert.ok(battle.log.some((l) => l.includes('万世名将') && l.includes('国士无双')));
    assert.ok(battle.log.some((l) => l.includes('绝代谋臣')));
    assert.ok(battle.log.some((l) => l.includes('千古一帝')));
  });

  it('triggers bold Soul Aspect rules (imperial_edict, sword_immortal, war_breaker, morph_echo_strike) on CombatRuleBus', () => {
    let p = createInitialPlayer(202);
    p = {
      ...p,
      roster: {
        ...p.roster,
        zhaoyun: { ...p.roster.zhaoyun!, owned: true, level: 12 },
        zhangfei: { ...p.roster.zhangfei!, owned: true, level: 12 },
      },
      formation: { hero: 2, zhaoyun: 9, zhangfei: 1 },
    };
    p = unlockSoulAspect(p, 'aspect_lishimin').state; // imperial_edict -> turn 1 front shield + back qi
    p = unlockSoulAspect(p, 'aspect_libai').state;    // sword_immortal -> crit/kill piercing beam
    p = unlockSoulAspect(p, 'aspect_morph_echo_strike').state; // absorbed morph -> real echo strike!
    p = mountSoulAspect(p, 'zhangfei', 'aspect_lishimin').state;
    p = mountSoulAspect(p, 'zhaoyun', 'aspect_libai').state;
    p = mountSoulAspect(p, 'hero', 'aspect_morph_echo_strike').state;

    const units = buildPlayerParty(p);
    let battle = createBattle(units, 888, 0);
    // Turn 1 imperial_edict should immediately shield front row
    assert.ok(
      battle.log.some((l) => l.includes('法相·李世民') && l.includes('敕令')),
      'imperial_edict should fire at battle start',
    );
    const zhangfei = battle.player.units.find((u) => u.templateId === 'zhangfei')!;
    assert.ok(zhangfei.shield > 0, 'front row should have edict shield');

    // Boost zhaoyun crit & hero qi to guarantee triggers during combat steps
    const zhaoyun = battle.player.units.find((u) => u.templateId === 'zhaoyun')!;
    const hero = battle.player.units.find((u) => u.templateId === 'hero')!;
    zhaoyun.critRating = 2000;
    hero.qi = 100;

    for (let i = 0; i < 40 && battle.status === 'ongoing'; i += 1) {
      battle = stepBattle(battle, 888 + i);
    }
    const aspectEvents = battle.events.filter((e) => e.payload?.source === 'soul_aspect');
    assert.ok(aspectEvents.length >= 2, `expected >= 2 soul_aspect CombatRuleBus procs, got ${aspectEvents.length}`);
    assert.ok(
      battle.log.some((l) => l.includes('法相·李白') || l.includes('回音击')),
      'expected live sword_immortal or echo_strike log',
    );
  });

  it('supports zero-leveling swap, Rank 1->2->3 upgrades, unified fate_token recruit, and lossless migration', () => {
    let p = createInitialPlayer(303);
    // 全游统一为寻访帖：禁止旧版拆帖，旧星尘无损折算为寻访缘分（满100自动凝帖）
    p = { ...p, currencies: { ...p.currencies, ticket: 2, stardust: 40 } };
    const ex1 = exchangeLegacyToFateTokens(p, 'ticket', 2);
    assert.equal(ex1.ok, false);

    const ex2 = exchangeLegacyToFateTokens(p, 'stardust', 40);
    assert.equal(ex2.ok, true);
    p = ex2.state;
    assert.equal(getItemCount(p, 'ticket'), 2);
    assert.equal(getItemCount(p, 'fate_token'), 40);

    // Core Body recruit strictly draws from 36 Core Bodies using unified ticket
    p = transactItems(p, { gain: [{ itemId: 'fate_token', count: CORE_PULL_FATE_COST * 10 }] }).state;
    const corePull = pullCoreBodies(p, 10, 'ticket');
    assert.equal(corePull.ok, true);
    if (!corePull.ok) return;
    p = corePull.state;
    assert.equal(corePull.items.length, 10);
    for (const item of corePull.items) {
      assert.equal(isCoreBodyId(item.templateId), true, `non-core pulled in core banner: ${item.templateId}`);
    }

    // Soul Aspect recruit draws from 69 Soul Aspects using unified ticket (1 ticket/pull)
    p = transactItems(p, { gain: [{ itemId: 'ticket', count: 5 }] }).state;
    const aspPull = pullSoulAspects(p, 5, 'ticket');
    assert.equal(aspPull.ok, true);
    if (!aspPull.ok) return;
    p = aspPull.state;
    assert.equal(aspPull.items.length, 5);
    assert.ok(getSoulAspectDef(aspPull.items[0]!.aspectId));

    // Upgrade aspect Rank 1 -> 2 -> 3 and verify max-rank duplicate refunds fate_token
    const testId = 'aspect_chiyou';
    p = unlockSoulAspect(p, testId).state;
    p = unlockSoulAspect(p, testId).state;
    p = unlockSoulAspect(p, testId).state; // 2 shards
    const up2 = upgradeSoulAspect(p, testId, 'shards');
    assert.equal(up2.ok, true);
    p = up2.state;
    assert.equal(p.soulAspects?.owned[testId]?.rank, 2);

    p = transactItems(p, { gain: [{ itemId: 'gold', count: 1000 }] }).state;
    const up3 = upgradeSoulAspect(p, testId, 'gold');
    assert.equal(up3.ok, true);
    p = up3.state;
    assert.equal(p.soulAspects?.owned[testId]?.rank, 3);

    const ticketsBefore = getItemCount(p, 'ticket');
    const goldBefore = p.gold;
    const maxDupe = unlockSoulAspect(p, testId);
    assert.equal(maxDupe.kind, 'max_refund');
    assert.ok(
      getItemCount(maxDupe.state, 'ticket') > ticketsBefore || maxDupe.state.gold > goldBefore,
      'max-rank duplicate aspect must refund whole ticket or gold (V25 single-ticket)',
    );

    // Mount / unmount / auto-transfer between heroes
    p = mountSoulAspect(p, 'hero', testId).state;
    assert.equal(p.soulAspects?.mounted.hero, testId);
    p = unmountSoulAspect(p, 'hero').state;
    assert.equal(p.soulAspects?.mounted.hero, undefined);

    // Lossless legacy migration: morphStones + owned non-core expand character
    const legacyState: PlayerState = {
      ...createInitialPlayer(404),
      morphStones: ['morph_life_drain'],
      characterMorphs: { hero: 'morph_chain' },
      roster: {
        ...createInitialPlayer(404).roster,
        caocao: {
          templateId: 'caocao',
          level: 10,
          exp: 0,
          breakthroughTier: 1,
          cultivationNodes: 4,
          star: 2,
          owned: true,
          cardShards: 1,
        },
      },
    };
    let saved: PlayerState | null = legacyState;
    const memAdapter: SaveAdapter = {
      load: () => saved,
      save: (s) => { saved = s; },
      clear: () => { saved = null; },
    };
    const loaded = loadOrCreatePlayer(memAdapter);
    const norm = normalizeSoulAspects(loaded);
    assert.ok(norm.owned.aspect_morph_life_drain, 'legacy morphStone should become owned aspect');
    assert.equal(norm.mounted.hero, 'aspect_morph_chain', 'legacy characterMorph should auto-mount');
    assert.equal(norm.owned.aspect_caocao?.rank, 2, 'legacy 2-star caocao should auto-unlock Rank 2 aspect');

    // Voluntary reclaim refunds xiuwei + gold/tickets (zero fateToken) without deleting core bodies
    const reclaimed = reclaimExpandBodiesToAspects(loaded);
    assert.equal(reclaimed.ok, true);
    assert.equal(reclaimed.convertedCount, 1);
    assert.ok(reclaimed.refundedXiuwei > 0);
    assert.equal(reclaimed.refundedFateToken, 0);
    assert.equal(reclaimed.state.currencies.fateToken ?? 0, 0);
    assert.ok(reclaimed.state.gold > loaded.gold || getItemCount(reclaimed.state, 'ticket') > getItemCount(loaded, 'ticket'));
  });
});
