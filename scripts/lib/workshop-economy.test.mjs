import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as g from '../../packages/game-core/dist/index.js';
import { workshopBranch, compareWorkshop, gatherReport } from '../report-workshop-economy.mjs';
import { makePlayer } from '../report-m2-integration.mjs';

test('消费观察只用已有库存，不凭空锻造或炼丹，不回写原成长档', () => {
  const p = makePlayer(17000), saved = structuredClone(p);
  const result = workshopBranch(p);
  assert.deepEqual(p, saved);
  assert.equal(result.pill, undefined);
  assert.equal(result.forge?.ready ?? false, false);
  assert.equal(result.forged.inventory.length, result.cleanup.inventory.length);
});

test('补套装分支实际扣费、穿戴，比较保留同敌阵，分解不冒充战斗收益', () => {
  const p = makePlayer(17000);
  const piece = g.generateEquipment(g.createRng(51), 'feet', { rarity: 'uncommon', itemLevel: 1, setIdChance: 1, setIdWeights: [{ id: 'set_tiebi', weight: 1 }] });
  p.inventory.push(piece); p.equipmentFragments = 12;
  const ready = g.equipItem(p, piece.id, 'hero'), saved = structuredClone(ready);
  const branch = workshopBranch(ready);
  assert.ok(branch.forge.ready);
  assert.equal(branch.forged.equipmentFragments, 0);
  assert.ok(g.setForgePlan(branch.forged, 'hero', 'set_tiebi').count >= 2);
  const comparison = compareWorkshop(ready, { original: ready, cleanup: branch.cleanup, forged: branch.forged }, 'gear_wall_hard');
  assert.deepEqual(comparison.original, comparison.cleanup);
  assert.deepEqual(ready, saved);
});

test('离线资源取舍独立于战斗场次，巡采保持旧产量并保留定向取舍', () => {
  const rows = gatherReport();
  assert.equal(rows.length, 4);
  const balance = rows[0].检查点[0], salvage = rows[3].检查点[0];
  assert.equal(balance.灵草, 12);
  assert.equal(balance.碎片, 2);
  assert.equal(salvage.碎片, 6);
  assert.equal(salvage.灵草, 3);
});
