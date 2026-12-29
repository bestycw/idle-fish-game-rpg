import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer } from '../save/player.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle, runAutoBattle, stepBattle } from '../combat/combat.js';
import { startBattleSession, settleBattleSession } from '../session/battleSession.js';
import { startExpedition, chooseExpeditionNode } from '../expedition/expedition.js';
import { generateEquipment } from '../equipment/generate.js';
import { createRng } from '../shared/rng.js';
import { CORE_EQUIP_SLOTS, isCoreEquipSlot } from '../equipment/coreSlots.js';
import { getChainBonus, tryEnhance } from '../equipment/enhance.js';
import { tryDisassemble } from '../equipment/disassemble.js';
import { unlockSoulAspect, mountSoulAspect, getSoulAspectDef } from '../character/soulAspects.js';
import { getExpeditionRealm } from '../expedition/realms.js';
import { EXPEDITION_BLESSING_MAP } from '../expedition/blessings.js';
import { getCaveMarketStock } from '../economy/caveMarket.js';
import { transactItems } from '../items/ledger.js';
import {
  DESTINY_DUOS_PLUGIN,
  ensureBuiltinPlugins,
  inspectPluginDiagnostics,
  isPluginInstalled,
  registerPlugin,
  resetCustomPlugins,
  unregisterPlugin,
  type GamePlugin,
} from './index.js';
import type { PlayerState, SaveAdapter } from '../shared/types.js';

describe('Phase 3: Unified Game Plugin Host & Lifecycle Hooks', () => {
  it('installs builtin Destiny Duos plugin and triggers 赵云+韩信 / 关羽+曹操 duo combos + Cave Market offer', () => {
    ensureBuiltinPlugins();
    assert.equal(isPluginInstalled(DESTINY_DUOS_PLUGIN.id), true);

    let p = createInitialPlayer(601);
    p = {
      ...p,
      roster: {
        ...p.roster,
        zhaoyun: { ...p.roster.zhaoyun!, owned: true, level: 12 },
        guanyu: { ...p.roster.guanyu!, owned: true, level: 12 },
      },
      formation: { hero: 2, zhaoyun: 9, guanyu: 1 },
    };
    p = unlockSoulAspect(p, 'aspect_hanxin').state;
    p = unlockSoulAspect(p, 'aspect_caocao').state;
    p = mountSoulAspect(p, 'zhaoyun', 'aspect_hanxin').state;
    p = mountSoulAspect(p, 'guanyu', 'aspect_caocao').state;

    const units = buildPlayerParty(p);
    let battle = createBattle(units, 601, 0);
    assert.ok(battle.log.some((l) => l.includes('宿命合击【国士龙胆】')));
    assert.ok(battle.log.some((l) => l.includes('宿命合击【青龙挟令】')));

    for (let i = 0; i < 35 && battle.status === 'ongoing'; i += 1) {
      battle = stepBattle(battle, 601 + i);
    }
    assert.ok(
      battle.log.some((l) => l.includes('宿命·国士龙胆') || l.includes('宿命·青龙挟令')),
      'expected builtin plugin CombatRuleBus rule to trigger',
    );

    const { offers } = getCaveMarketStock(p);
    assert.ok(
      offers.some((o) => o.id.startsWith('offer_plugin_destiny_pack_')),
      'builtin plugin should inject Cave Market offer',
    );
  });

  it('supports dependency checking, dynamic content/hook registration, error isolation, and 100% clean teardown', () => {
    resetCustomPlugins();
    const beforeDiag = inspectPluginDiagnostics();
    let economyAuditEvents = 0;

    // Missing dependency must be rejected
    const orphan: GamePlugin = {
      id: 'test_orphan_plugin',
      name: '孤儿插件',
      version: '0.1.0',
      dependencies: ['non_existent_base'],
      setup() {},
    };
    assert.equal(registerPlugin(orphan).ok, false);

    // Full-featured test plugin touching realms, blessings, aspects, bus, saveMigrate, battleCreate, economyTransact, market
    const custom: GamePlugin = {
      id: 'test_season_pack',
      name: '测试赛季扩展包',
      version: '1.2.0',
      setup(ctx) {
        ctx.registerExpeditionRealm({
          id: 'realm_shield_corridor' as never, // intentionally test unique custom id via cast
          name: '幻海测试界',
          subtitle: '插件动态注入',
          depth: 5,
          baseDungeonId: 'gear_break_wall',
          bossEncounterId: 'boss_wall',
          skirmishEncounterIds: ['wall'],
          eliteEncounterIds: ['boss_wall'],
          anomalyField: 'regen',
          basePressure: 0.8,
          pressureStep: 0.1,
          baseGoldPerDepth: 15,
          baseFragmentsPerDepth: 2,
          themeBlurb: '插件注入的临时测试秘境。',
        });
        ctx.registerExpeditionBlessing({
          id: 'blessing_plugin_test_nova',
          name: '插件星爆',
          rarity: 'epic',
          tag: '爆发',
          blurb: '插件动态祝福测试',
        });
        ctx.registerSoulAspect({
          id: 'aspect_plugin_test_sage',
          name: '测试古圣法相',
          shortTitle: '测试古圣',
          rarity: 'legendary',
          archetype: 'sword_immortal',
          archetypeLabel: '剑仙·飞虹',
          legendTags: ['tag_sword_immortal'],
          lore: '插件注入法相',
          rankCopy: ['1阶', '2阶', '3阶'],
        });
        ctx.onSaveMigrate((state) => ({ ...state, gold: state.gold + 7 }));
        ctx.onEconomyTransact(() => {
          economyAuditEvents += 1;
        });
        ctx.onBattleCreate((state) => {
          state.log.push('【插件钩子】测试赛季法则生效');
        });
        // Intentional throwing hook to verify error isolation never breaks core loop
        ctx.onBattleCreate(() => {
          throw new Error('simulated plugin bug');
        });
      },
    };
    // Give unique realm id cleanly
    const origSetup = custom.setup;
    custom.setup = (ctx) => {
      origSetup({
        ...ctx,
        registerExpeditionRealm: (def) => ctx.registerExpeditionRealm({ ...def, id: 'realm_plugin_test' as never }),
      });
    };

    const installed = registerPlugin(custom);
    assert.equal(installed.ok, true);
    assert.ok(getExpeditionRealm('realm_plugin_test'));
    assert.ok(EXPEDITION_BLESSING_MAP.has('blessing_plugin_test_nova'));
    assert.ok(getSoulAspectDef('aspect_plugin_test_sage'));

    // Dependent plugin blocks parent unload until child is unloaded
    const child: GamePlugin = {
      id: 'test_season_child',
      name: '子扩展',
      version: '1.0.0',
      dependencies: ['test_season_pack'],
      setup() {},
    };
    assert.equal(registerPlugin(child).ok, true);
    assert.equal(unregisterPlugin('test_season_pack').ok, false, 'should block unload while depended on');

    // Verify lifecycle hooks fire & isolate throwing hook
    const p0 = createInitialPlayer(701);
    let stored: PlayerState | null = p0;
    const adapter: SaveAdapter = {
      load: () => stored,
      save: (s) => { stored = s; },
      clear: () => { stored = null; },
    };
    const loaded = loadOrCreatePlayer(adapter);
    assert.equal(loaded.gold, p0.gold + 7, 'onSaveMigrate hook should apply cleanly');

    const tx = transactItems(loaded, { gain: [{ itemId: 'gold', count: 50 }] });
    assert.equal(tx.ok, true);
    assert.equal(economyAuditEvents, 1, 'onEconomyTransact hook should fire once');

    const battle = createBattle(buildPlayerParty(loaded), 701, 0);
    assert.ok(battle.log.some((l) => l.includes('【插件钩子】测试赛季法则生效')));

    // Clean teardown restores every registry & hook count back to exact baseline
    assert.equal(unregisterPlugin('test_season_child').ok, true);
    assert.equal(unregisterPlugin('test_season_pack').ok, true);
    assert.equal(getExpeditionRealm('realm_plugin_test'), undefined);
    assert.equal(EXPEDITION_BLESSING_MAP.has('blessing_plugin_test_nova'), false);
    assert.equal(getSoulAspectDef('aspect_plugin_test_sage'), undefined);

    const afterDiag = inspectPluginDiagnostics();
    assert.deepEqual(afterDiag.hooks, beforeDiag.hooks);
    assert.deepEqual(afterDiag.registries, beforeDiag.registries);
  });

  it('fires onBattleSettled, expedition start/node/finish hooks, enhance/disassemble economy hooks, and 6-core-slot chain bonus', () => {
    resetCustomPlugins();
    const stages: string[] = [];
    let battleSettledCalls = 0;
    let economyCalls = 0;

    const auditPlugin: GamePlugin = {
      id: 'test_full_hooks_audit',
      name: '全链路钩子审计',
      version: '1.0.0',
      setup(ctx) {
        ctx.onBattleSettled(({ after }) => {
          battleSettledCalls += 1;
          return { ...after, gold: after.gold + 11 };
        });
        ctx.onExpeditionEvent(({ stage, state }) => {
          stages.push(stage);
          return state;
        });
        ctx.onEconomyTransact(() => {
          economyCalls += 1;
        });
      },
    };
    assert.equal(registerPlugin(auditPlugin).ok, true);

    try {
      // 1. Battle settlement hook
      const p0 = createInitialPlayer(801);
      const battle = createBattle(buildPlayerParty(p0), 801, 0);
      const started = startBattleSession(p0, battle, {
        id: 'sess_hook_test',
        source: 'chapter',
        dungeonId: 'gear_break_wall',
        returnTo: 'hub',
      });
      assert.equal(started.ok, true);
      const finished = runAutoBattle(started.state.battleSession!.battle, 801);
      const goldBefore = started.state.gold;
      const settled = settleBattleSession(started.state, finished, 'sess_hook_test');
      assert.equal(settled.applied, true);
      assert.equal(battleSettledCalls, 1, 'onBattleSettled should fire once');
      assert.ok(settled.state.gold >= goldBefore + 11, 'onBattleSettled state mutation should persist');

      // 2. Expedition start + node hooks + strict 6-core-slot drops
      let expP: PlayerState = {
        ...createInitialPlayer(802),
        roster: {
          ...createInitialPlayer(802).roster,
          hero: { ...createInitialPlayer(802).roster.hero!, level: 25, breakthroughTier: 2 },
        },
      };
      const expStart = startExpedition(expP, 'realm_shield_corridor', { mode: 'free_explore', seed: 802 });
      assert.equal(expStart.ok, true);
      assert.ok(stages.includes('start'), 'expedition start hook should fire');
      const skirmish = expStart.state.expeditionRun!.currentChoices.find(
        (n) => n.kind === 'skirmish' || n.kind === 'elite',
      );
      if (skirmish) {
        const afterNode = chooseExpeditionNode(expStart.state, skirmish.id);
        assert.equal(afterNode.ok, true);
        assert.ok(
          stages.includes('node') || stages.includes('finish'),
          'expedition node or finish hook should fire after combat node',
        );
        for (const eq of afterNode.state.expeditionRun?.bag.equipment ?? []) {
          assert.equal(isCoreEquipSlot(eq.slot), true, `expedition drop leaked non-core slot: ${eq.slot}`);
        }
      }

      // 3. Enhance + Disassemble economy hooks + 6-core-slot chain bonus
      const rng = createRng(803);
      const sixItems = CORE_EQUIP_SLOTS.map((slot) => ({
        ...generateEquipment(rng, slot, { itemLevel: 5 }),
        enhanceLevel: 3,
      }));
      const spare = generateEquipment(rng, 'weapon', { itemLevel: 5 });
      const equipMap = Object.fromEntries(sixItems.map((it) => [it.slot, it.id]));
      let eqP: PlayerState = {
        ...createInitialPlayer(803),
        gold: 500,
        enhanceStones: 20,
        inventory: [...sixItems, spare],
        characterEquip: { hero: equipMap },
      };
      const chain = getChainBonus(eqP, 'hero');
      assert.equal(chain.level, 3, '6 core slots at +3 should activate chain bonus level 3');
      assert.ok(chain.bonus > 0);

      economyCalls = 0;
      const enh = tryEnhance(eqP, spare.id);
      assert.equal(enh.ok, true);
      assert.equal(economyCalls, 1, 'tryEnhance should fire onEconomyTransact');

      const dis = tryDisassemble(enh.state, spare.id);
      assert.equal(dis.ok, true);
      assert.equal(economyCalls, 2, 'tryDisassemble should fire onEconomyTransact');
    } finally {
      unregisterPlugin('test_full_hooks_audit');
    }
  });
});
