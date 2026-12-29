import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EquipSlot, PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { createInitialPlayer } from '../save/player.js';
import { grantDungeonReward } from '../dungeon/lootTables.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle } from '../combat/combat.js';
import { generateSourceDrop } from './sourceLoot.js';
import { generateEquipment } from './generate.js';
import { autoEquipBest } from './equipment.js';
import { activeSetEffectIds, getSetDef, listEquippedSetProgress } from './sets.js';
import { loadoutT3Ids } from './loadout.js';
import { tSetName } from './equipLocale.js';
import { equipmentFitPreview } from './fitPreview.js';

const LINE_SET: Record<string, string> = {
  gear_break_wall: 'set_tiebi', gear_shield_vault: 'set_tiebi',
  gear_arrow_lane: 'set_pojun', gear_oil_well: 'set_pojun',
  gear_raider_trail: 'set_jishi', gear_spirit_gate: 'set_jishi',
  gear_chaos_shrine: 'set_suoxin',
};

function drops(source: string, count: number, itemLevel = 19) {
  return Array.from({ length: count }, (_, seed) => generateSourceDrop(source, createRng(seed + 31000), { itemLevel, setIdChance: .30, setIdWeights: [
    { id: 'set_pojun', weight: 2 }, { id: 'set_tiebi', weight: 2 }, { id: 'set_jishi', weight: 1 }, { id: 'set_suoxin', weight: 1 },
  ] }));
}

test('each themed line concentrates on its own set while other sets still appear', () => {
  for (const [source, setId] of Object.entries(LINE_SET)) {
    const items = drops(source, 3000);
    const withSet = items.filter(item => item.setId);
    const own = withSet.filter(item => item.setId === setId).length;
    const share = own / withSet.length;
    assert.ok(withSet.length / items.length > .22 && withSet.length / items.length < .32, `${source} 套装率 ${withSet.length / items.length}`);
    assert.ok(share > .72 && share < .78, `${source} 本线套装占比 ${share}`);
    assert.equal(new Set(withSet.map(item => item.setId)).size, 4, `${source} 仍会掉其他套装`);
    const rest = ['set_pojun', 'set_tiebi', 'set_jishi', 'set_suoxin'].filter(id => id !== setId)
      .map(id => withSet.filter(item => item.setId === id).length / withSet.length);
    assert.ok(rest.every(rate => rate > .05 && rate < .12), `${source} 其余套装应平分，实际 ${rest.map(rate => rate.toFixed(3))}`);
    assert.ok(items.every(item => !item.setId || item.name.startsWith(`${tSetName(item.setId)}·`)), '套装件名称带套装前缀');
  }
  const mixed = drops('gear_warden_trial', 3000, 59);
  const counts = new Map<string, number>();
  for (const item of mixed) if (item.setId) counts.set(item.setId, (counts.get(item.setId) ?? 0) + 1);
  assert.equal(counts.size, 4);
});

test('repeated wins on one line offer four-piece choices; auto organize keeps them once chosen', () => {
  const source = 'gear_arrow_lane';
  let state: PlayerState = { ...createInitialPlayer(7), chapterCleared: 1, equipmentFragments: 0 };
  state.roster.hero = { ...state.roster.hero, owned: true };
  const firstSeen = new Map<string, number>();
  for (let run = 1; run <= 60; run++) {
    const reward = grantDungeonReward(state, source);
    state = reward.state;
    for (const item of state.inventory) {
      if (item.setId === 'set_pojun' && !firstSeen.has(item.slot)) firstSeen.set(item.slot, run);
    }
  }
  const byRun = [...firstSeen.values()].sort((a, b) => a - b);
  assert.ok(byRun[1]! <= 30, `两件套所需的两个槽位应在三十场内出现，实际 ${byRun[1]}`);
  assert.ok(byRun.length >= 4 && byRun[3]! <= 60, `六十场内应有四个槽位的套装件可选，实际 ${byRun.length}`);
  // 一键整理只按战力换装，不会主动凑套；四件套需要玩家自己选。
  assert.ok(countSet(autoEquipBest(state, 'hero').state, 'set_pojun') < 4);
  const chosen = Object.fromEntries([...firstSeen.keys()].slice(0, 4).map(slot => [slot,
    state.inventory.find(item => item.setId === 'set_pojun' && item.slot === slot)!.id]));
  state = { ...state, characterEquip: { hero: { ...state.characterEquip?.hero, ...chosen } } };
  assert.ok(loadoutT3Ids(state, 'hero').includes('fx_crit_bleed'), '四件套效果进入战斗器纹列表');
  assert.equal(countSet(autoEquipBest(state, 'hero').state, 'set_pojun'), 4, '选定后一键整理保留四件套');
});

function countSet(state: PlayerState, setId: string) {
  return Object.values(state.characterEquip?.hero ?? {}).filter(Boolean)
    .filter(id => state.inventory.find(item => item.id === id)?.setId === setId).length;
}

test('the new suoxin set is two-piece stats and a four-piece self-cleanse hook', () => {
  assert.ok(getSetDef('set_suoxin'));
  assert.deepEqual(activeSetEffectIds(['set_suoxin', 'set_suoxin']), []);
  assert.deepEqual(activeSetEffectIds(Array(4).fill('set_suoxin')), ['fx_self_cleanse']);
  const slots: EquipSlot[] = ['weapon', 'chest', 'hands', 'feet'];
  const base = createInitialPlayer(43);
  const items = slots.map(slot => ({ ...generateEquipment(createRng(43 + slots.indexOf(slot)), slot, { itemLevel: 19, rarity: 'uncommon', setIdChance: 0 }),
    setId: 'set_suoxin' }));
  const player = { ...base, inventory: items, characterEquip: { hero: Object.fromEntries(items.map(item => [item.slot, item.id])) } };
  assert.deepEqual(listEquippedSetProgress(items.map(item => item.setId)).map(row => [row.name, row.count, row.activeLabels.length]),
    [['锁心', 4, 2]]);
  const battle = createBattle(buildPlayerParty(player), 43, 0);
  const hero = battle.player.units.find(unit => unit.templateId === 'hero')!;
  assert.ok((hero.effectAffixIds ?? []).includes('fx_self_cleanse'));
});

test('swapping a set piece for a higher item level shows what is lost and keeps the active set under auto organize', () => {
  const slots: EquipSlot[] = ['weapon', 'chest', 'hands', 'feet'];
  const base = createInitialPlayer(43);
  const pieces = slots.map(slot => ({ ...generateEquipment(createRng(43 + slots.indexOf(slot)), slot, { itemLevel: 7, rarity: 'uncommon', setIdChance: 0 }),
    setId: 'set_tiebi', name: '铁壁·测试件' }));
  const loose = { ...generateEquipment(createRng(99), 'weapon', { itemLevel: 19, rarity: 'rare', setIdChance: 0 }), setId: undefined, name: '散件·测试刃' };
  const player = { ...base, inventory: [...pieces, loose], characterEquip: { hero: Object.fromEntries(pieces.map(item => [item.slot, item.id])) } };
  assert.deepEqual(activeSetEffectIds(pieces.map(item => item.setId)), ['fx_block_qi']);
  const fit = equipmentFitPreview(player, 'hero', loose.id)!;
  assert.ok(fit.lostSets.some(set => set.label.includes('铁壁心')), '比较面板应提示失去四件套效果');
  const organized = autoEquipBest(player, 'hero');
  assert.equal(countSet(organized.state, 'set_tiebi'), 4, '一键整理不拆已生效的四件套');
});
