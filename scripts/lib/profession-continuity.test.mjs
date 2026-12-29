import assert from 'node:assert/strict';
import test from 'node:test';
import * as g from '../../packages/game-core/dist/index.js';
import { professionContinuity } from '../report-profession-continuity.mjs';

test('副业连续对照：同档跨日、等体力、真掉落，镜饵只炼一次扣一次', () => {
  const report = professionContinuity({ count: 4, offset: 0 });
  assert.ok(report.eligible > 0);
  for (const row of report.rows) {
    for (const [day, routes] of [[7, [row.hunt[7], row.workshop[7], row.mirror[7]]],
      [30, [row.hunt[30], row.workshop[30], row.mirror[30]]]]) {
      const [hunt, workshop, mirror] = routes;
      for (const r of routes) {
        assert.equal(r.budget, day*g.STAMINA_MAX);
        assert.equal(r.unspent+r.huntStamina+r.mineStamina, r.budget);
        assert.equal(r.hardFights, day);
        assert.ok(r.acquired >= r.woreDrop && r.woreDrop >= r.keptDrop);
      }
      assert.equal(hunt.gathered+hunt.forged+hunt.baits, 0);
      assert.equal(workshop.gathered, day);
      assert.equal(workshop.baits+workshop.mines, 0);
      assert.ok(mirror.mines <= 1 && mirror.baits <= day);
      assert.equal(-(mirror.ledger.brewBait?.herbs ?? 0), mirror.baits*g.MIRROR_BAIT_HERB_COST);
      assert.ok(mirror.baitWins >= mirror.baitBonus && mirror.baitBonus >= mirror.woreBait &&
        mirror.woreBait >= mirror.keptBait);
      assert.ok(mirror.spirits || !mirror.baits, '未影铸不能炼饵');
    }
    for (const key of ['hunt', 'workshop', 'mirror']) {
      assert.ok(row[key][30].wins >= row[key][7].wins);
      assert.ok(row[key][30].acquired >= row[key][7].acquired);
    }
  }
  assert.ok(report.summary[30].workshop.totals.forged > 0);
  assert.ok(report.summary[30].mirror.totals.baits > 0);
});
