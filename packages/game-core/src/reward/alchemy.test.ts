import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { levelCapForTier } from '../character/growth.js';
import { createBattle } from '../combat/combat.js';
import { pickEncounterIndex } from '../dungeon/defs.js';
import { buildPlayerParty } from '../formation/formation.js';
import { clearBattleSession, settleBattleSession, startBattleSession } from '../session/battleSession.js';
import { huntReceipt } from '../session/huntReceipt.js';
import { forgeSourceEquipment } from '../equipment/sourceLoot.js';
import type { PlayerState } from '../shared/types.js';
import { brewPills, brewPreview, HERB_ID, pillStepPreview, takePillStep, brewAndTakeAdvanced } from './alchemy.js';

test('高阶炼服只补一份，库存优先，未解锁、未拥有、缺料不扣材料；满破境门槛仍可无限吃丹压境', () => {
  const base = { ...createInitialPlayer(7), materials: { mat_herb_mist: 7, exp_pill_1: 3 } };
  assert.equal(brewAndTakeAdvanced(base, 'hero'), base);
  const p = { ...base, gathering: { since: Date.now(), hours: 24 } };
  const next = brewAndTakeAdvanced(p, 'hero');
  assert.deepEqual(next.materials, { mat_herb_mist: 1, exp_pill_1: 3 });
  assert.equal(next.seed, p.seed);
  assert.equal(brewAndTakeAdvanced(next, 'hero'), next);
  assert.equal(brewAndTakeAdvanced(p, 'unknown'), p);
  const full = { ...p, roster: { ...p.roster, hero: { ...p.roster.hero!, level: levelCapForTier(0) } } };
  const over = brewAndTakeAdvanced(full, 'hero');
  assert.ok(over.roster.hero!.exp > full.roster.hero!.exp || over.roster.hero!.level > full.roster.hero!.level);
  const stocked = { ...p, materials: { ...p.materials, exp_pill_2: 1 } };
  const used = brewAndTakeAdvanced(stocked, 'hero');
  assert.deepEqual(used.materials, base.materials);
  assert.deepEqual(used.roster.hero, next.roster.hero);
});

function reload(player: PlayerState) {
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save(value: PlayerState) { saved = JSON.parse(JSON.stringify(value)); }, clear() {} };
  persistPlayer(adapter, player);
  return loadOrCreatePlayer(adapter);
}

test('旧档无材料可读；整批炼制保留余数，拒绝超量和重复扣款，不改变随机数与其他资源', () => {
  const base = createInitialPlayer(7);
  assert.equal(brewPreview(base).count, 0);
  const state = {...base, materials: { mat_herb_mist: 7, exp_pill_2: 3 }};
  for (const bad of [0, -1, NaN, Infinity, 1.1, 4]) assert.equal(brewPills(state, bad).state, state);
  const result = brewPills(state, 3);
  assert.ok(result.ok);
  assert.deepEqual(result.state, {...state, materials: { mat_herb_mist: 1, exp_pill_1: 3, exp_pill_2: 3 }});
  assert.deepEqual(reload(result.state).materials, result.state.materials);
  assert.equal(brewPills(result.state, 3).state, result.state);
});

test('按需炼服先用低阶库存，跨级经验不丢；缺料、未拥有、满级均不动库存或高阶丹', () => {
  const state = {...createInitialPlayer(2001), materials: { mat_herb_mist: 3, exp_pill_1: 1, exp_pill_4: 9 }};
  assert.deepEqual(pillStepPreview(state, 'hero'), {level: 1, pills: 1, cost: 2, brew: 1, missing: 0});
  const next = takePillStep(state, 'hero').state;
  assert.equal(next.roster.hero!.level, 2);
  assert.equal(next.roster.hero!.exp, 10);
  assert.deepEqual(next.materials, {mat_herb_mist: 1, exp_pill_4: 9});
  assert.equal(takePillStep(next, 'hero').state, next);
  assert.equal(takePillStep(state, 'unknown').state, state);
  const capped = {
    ...state,
    materials: { mat_herb_mist: 400, exp_pill_1: 10 },
    roster: { ...state.roster, hero: { ...state.roster.hero!, level: levelCapForTier(0) } },
  };
  const overStep = takePillStep(capped, 'hero');
  assert.equal(overStep.ok, true);
  assert.equal(overStep.state.roster.hero!.level, levelCapForTier(0) + 1);
});

test('体力猎装仅胜利发草和碎片，刷新与重复结算不重发，两批加两胜可实际补一件铁壁', () => {
  const dungeonId = 'gear_break_wall';
  let player = reload(createInitialPlayer(2001));
  for (let i = 0; i <= 12; i++) {
    // 固定结算测试，模拟间歇恢复体力；实战另见浏览器脚本。
    const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex(dungeonId, 0));
    const id = `brew-${i}`;
    const opened = startBattleSession({...player, stamina: 100}, battle, {source: 'dungeon', dungeonId, id, returnTo: 'hub', repeatRemaining: i ? 4 - (i-1)%5 : 0});
    assert.ok(opened.ok);
    assert.equal(brewPills(opened.state,1).ok,false);
    const final = {...battle, status: i ? 'won' as const : 'lost' as const};
    player = reload(settleBattleSession(opened.state, final, id).state);
    assert.equal(player.equipmentFragments, i);
    assert.equal(player.materials?.[HERB_ID] ?? 0, i);
    assert.equal(settleBattleSession(player, final, id).applied, false);
    if (i === 5 || i === 10) for (const itemId of [HERB_ID, 'equipment_fragments']) {
      assert.equal(huntReceipt(player)?.materialDrops.find(row => row.itemId === itemId)?.amount, 5);
    }
  }
  const crafted = forgeSourceEquipment(clearBattleSession(player), dungeonId, 'head', {setId: 'set_tiebi'});
  assert.ok(crafted.ok);
  assert.equal(crafted.item?.slot, 'head');
  assert.equal(crafted.item?.setId, 'set_tiebi');
  assert.equal(crafted.state.equipmentFragments, 0);
});
