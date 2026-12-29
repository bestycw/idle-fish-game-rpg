import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';
import { softenStarterItem, rebalanceStarterKitInventory } from './starterKit.js';
import { generateEquipment } from './generate.js';
import { createRng } from '../shared/rng.js';
import type { PlayerState } from '../shared/types.js';
import { EXP_PILL_IDS } from '../reward/expPills.js';

test('starter equipment does not get weaker after repeated real save/load cycles', () => {
  let player = skipPrologueToMainline(createInitialPlayer(7));
  const before = JSON.parse(JSON.stringify(player.inventory.filter(item => item.id.startsWith('kit_'))));
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save: (next: PlayerState) => { saved = JSON.parse(JSON.stringify(next)); }, clear: () => undefined };
  for (let i = 0; i < 4; i++) {
    persistPlayer(adapter, player);
    player = loadOrCreatePlayer(adapter);
  }
  assert.deepEqual(player.inventory.filter(item => item.id.startsWith('kit_')), before);
});

test('starter soften is idempotent and does not lose upgrade or gem fields', () => {
  const item = generateEquipment(createRng(77), 'weapon', { rarity: 'common', itemLevel: 1, skipEarlyBaseSoft: true });
  const once = softenStarterItem({ ...item, enhanceLevel: 3, gemId: 'gem_atk' });
  assert.deepEqual(softenStarterItem(once), once);
  assert.equal(once.enhanceLevel, 3);
  assert.equal(once.gemId, 'gem_atk');
});

test('starter rebalancing does not touch earned equipment', () => {
  const player = skipPrologueToMainline(createInitialPlayer(7));
  const earned = generateEquipment(createRng(313), 'weapon', { rarity: 'uncommon', itemLevel: 1 });
  const next = rebalanceStarterKitInventory({ ...player, inventory: [...player.inventory, earned] });
  assert.deepEqual(next.inventory.find(item => item.id === earned.id), earned);
});

test('save reload preserves earned growth resources, pity, tutorial state and original companion', () => {
  const player = skipPrologueToMainline(createInitialPlayer(7));
  const expected: PlayerState = {
    ...player, seed: player.seed + 1,
    gachaLegendaryPity: 17, rerollDust: 9, materials: { [EXP_PILL_IDS[0]!]: 3 },
    chapterFirstClearClaimed: [1], tutorialFlags: { ch1EliteDialogueSeen: true, ch2GearGuideSeen: true },
    pendingTutorialLine: '测试成长成果保留',
    stardustExchangeDay: '2026-12-06', stardustExchangesToday: 2,
    starBranchRespecDay: '2026-12-06', starBranchRespecToday: 1,
    sealStamp: { condition: { defId: 'basic_attack', name: '普攻增强', value: .08, min: .05, max: .12 },
      sourceSlot: 'weapon', wearTier: 0, sourceRarity: 'rare' },
  };
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save: (next: PlayerState) => { saved = JSON.parse(JSON.stringify(next)); }, clear: () => undefined };
  persistPlayer(adapter, expected);
  const restored = loadOrCreatePlayer(adapter);
  for (const field of ['starterCompanionId', 'gachaLegendaryPity', 'rerollDust', 'materials', 'chapterFirstClearClaimed',
    'tutorialFlags', 'pendingTutorialLine', 'stardustExchangeDay', 'stardustExchangesToday',
    'starBranchRespecDay', 'starBranchRespecToday', 'sealStamp'] as const) {
    assert.deepEqual(restored[field], expected[field], `${field} 不应在读档中消失`);
  }
});
