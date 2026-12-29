import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { grantItem } from './grants.js';
import { tItem } from './locale.js';
import { getItemDef, listItemDefs } from './registry.js';
import { itemCount, listOwnedStackables } from './counts.js';
import { getItemCount, hasItems, snapshotWallet, spendItem, spendItems, transactItems } from './ledger.js';
import { obtainLinesFromPlayerDelta, playerGrantDeltaRows } from './obtainDisplay.js';
import { settlementGrantRows } from './settlementDisplay.js';
import { grantCurrency } from '../character/growth.js';
import { buildBattleSettlement } from '../reward/battleSettlement.js';

describe('item registry', () => {
  it('registers live currencies and planned disabled mats', () => {
    assert.ok(getItemDef('gold')?.enabled);
    assert.equal(getItemDef('mat_herb_mist')?.enabled, true);
    assert.equal(getItemDef('mat_herb_fire')?.enabled, false);
    assert.ok(listItemDefs({ enabledOnly: true }).every((d) => d.enabled));
  });

  it('tItem respects world preset', () => {
    assert.equal(tItem('gold', 'xianxia'), '灵石');
    assert.equal(tItem('gold', 'cyberpunk'), '信用点');
    assert.equal(tItem('enhance_stone', 'xianxia'), '淬灵石');
  });

  it('grantItem maps to player fields', () => {
    let p = createInitialPlayer(1);
    const g = grantItem(p, 'gold', 5);
    assert.ok(g.ok);
    p = g.state;
    assert.equal(p.gold, 5);
    const s = grantItem(p, 'enhance_stone', 3);
    assert.ok(s.ok);
    assert.equal(s.state.enhanceStones, 3);
  });

  it('reads legacy resource fields through the item registry', () => {
    const player = {
      ...createInitialPlayer(11),
      equipmentFragments: 4,
      enhanceStones: 3,
      gems: [{ gemId: 'gem_atk', count: 2 }],
      morphStones: ['morph_chain', 'morph_chain'],
      materials: { mat_herb_mist: 5 },
    };

    assert.equal(itemCount(player, 'equipment_fragments'), 4);
    assert.equal(itemCount(player, 'enhance_stone'), 3);
    assert.equal(itemCount(player, 'gem_atk'), 2);
    assert.equal(itemCount(player, 'morph_chain'), 2);
    assert.equal(itemCount(player, 'mat_herb_mist'), 5);
    assert.equal(itemCount(player, 'mat_herb_fire'), 0);
  });

  it('lists only owned enabled stackables and leaves wallet currencies in the HUD', () => {
    const player = {
      ...createInitialPlayer(12),
      currencies: { ...createInitialPlayer(12).currencies, ticket: 2 },
      materials: { mat_herb_mist: 3, mat_herb_fire: 9 },
    };
    const owned = listOwnedStackables(player);

    assert.deepEqual(owned.map((item) => [item.id, item.count]), [['mat_herb_mist', 3]]);
    assert.equal(owned.some((item) => item.id === 'ticket'), false);
    assert.equal(owned.some((item) => item.id === 'mat_herb_fire'), false);
  });

  it('requires live stackable resources to declare at least one source and one use', () => {
    const missingFlow = listItemDefs({ enabledOnly: true })
      .filter((item) => item.kind !== 'currency' && item.kind !== 'ticket' &&
        item.storage.type !== 'character_exp' &&
        (!item.flow?.sources.length || !item.flow?.uses.length))
      .map((item) => item.id);
    assert.deepEqual(missingFlow, []);
  });

  it('settlementGrantRows use item ids', () => {
    const before = createInitialPlayer(2);
    const after = { ...before, gold: before.gold + 4, enhanceStones: 2 };
    const s = buildBattleSettlement({
      source: 'chapter',
      before,
      after,
      lines: [],
    });
    const rows = settlementGrantRows(s);
    assert.deepEqual(rows, [
      { itemId: 'gold', amount: 4 },
      { itemId: 'enhance_stone', amount: 2 },
    ]);
  });

  it('playerGrantDeltaRows lists positive currency gains', () => {
    let before = createInitialPlayer(4);
    let after = grantCurrency(before, 'ticket', 1);
    after = { ...after, stamina: (after.stamina ?? 0) + 20 };
    const rows = playerGrantDeltaRows(before, after);
    assert.ok(rows.some((r) => r.itemId === 'ticket' && r.amount === 1));
    assert.ok(rows.some((r) => r.itemId === 'stamina' && r.amount === 20));
    const lines = obtainLinesFromPlayerDelta(before, after, 'xianxia');
    assert.ok(lines.some((l) => l.includes('寻访帖')));
  });

  it('hides character_exp grant when partyExpRows present', () => {
    const before = createInitialPlayer(3);
    const after = { ...before, gold: before.gold + 2 };
    const s = buildBattleSettlement({
      source: 'dungeon',
      before,
      after,
      characterExpPerMember: 26,
      partyExpRows: [
        {
          templateId: 'hero',
          name: '主角',
          expGained: 26,
          levelBefore: 1,
          levelAfter: 1,
          expAfter: 26,
          expToNext: 40,
          leveledUp: false,
        },
      ],
      lines: [],
    });
    const rows = settlementGrantRows(s);
    assert.deepEqual(rows, [{ itemId: 'gold', amount: 2 }]);
    assert.equal(rows.some((r) => r.itemId === 'character_exp'), false);
  });

  it('unified ledger enforces atomic spend and transact conservation', () => {
    let p = createInitialPlayer(77);
    const seedGrant = transactItems(p, {
      gain: [
        { itemId: 'gold', count: 100 },
        { itemId: 'enhance_stone', count: 5 },
        { itemId: 'mat_herb_mist', count: 6 },
        { itemId: 'gem_atk', count: 2 },
      ],
    });
    assert.ok(seedGrant.ok);
    p = seedGrant.state;
    assert.equal(getItemCount(p, 'gold'), 100);
    assert.equal(hasItems(p, [{ itemId: 'gold', count: 60 }, { itemId: 'gold', count: 40 }]), true);
    assert.equal(hasItems(p, [{ itemId: 'gold', count: 60 }, { itemId: 'gold', count: 41 }]), false);

    // 余额不足时整笔回滚（包括前面足够的项也不会被扣）
    const failed = transactItems(p, {
      cost: [
        { itemId: 'gold', count: 50 },
        { itemId: 'enhance_stone', count: 9 },
      ],
      gain: [{ itemId: 'exp_pill_1', count: 1 }],
    });
    assert.equal(failed.ok, false);
    assert.equal(failed.state, p);
    assert.equal(getItemCount(p, 'gold'), 100);
    assert.equal(getItemCount(p, 'exp_pill_1'), 0);

    // 非法数量拒绝
    assert.equal(spendItem(p, 'gold', -1).ok, false);
    assert.equal(spendItem(p, 'gold', 1.5).ok, false);
    assert.equal(spendItems(p, [{ itemId: 'gold', count: Number.NaN }]).ok, false);

    // 原子扣费并发放，且清理归零项
    const traded = transactItems(p, {
      cost: [
        { itemId: 'gold', count: 30 },
        { itemId: 'mat_herb_mist', count: 6 },
        { itemId: 'gem_atk', count: 2 },
      ],
      gain: [{ itemId: 'exp_pill_1', count: 3 }],
    });
    assert.ok(traded.ok);
    const wallet = snapshotWallet(traded.state);
    assert.equal(wallet.gold, 70);
    assert.equal(wallet.enhance_stone, 5);
    assert.equal(wallet.exp_pill_1, 3);
    assert.equal(wallet.mat_herb_mist, undefined);
    assert.equal(wallet.gem_atk, undefined);
  });
});

