import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

const player = g.skipPrologueToMainline(g.createInitialPlayer(2001));
player.formation = { hero:2, huangzhong:8, huatuo:7 };
for (const id of Object.keys(player.formation)) Object.assign(player.roster[id], { owned:true, level:5 });
const id = g.ENCOUNTERS.findIndex(e => e.id === 'chaos_rite');
assert.ok(id >= 0);
for (const pressure of [1, 1.25]) {
  const rows = [0, 10, 30, 60].map(rating => ({ pressure, rating, wins:0, flip:0, loss:0, extra:0, shortened:0 }));
  for (let i=0; i<400; i++) {
    const seed = 7 + i * 997;
    const b = g.createBattle(g.buildPlayerParty(player), seed, id, { pressure });
    const party = new Set(b.player.units.map(u => u.uid));
    let original;
    for (const row of rows) {
      const test = structuredClone(b);
      for (const u of test.player.units) u.tenacityRating += row.rating;
      const result = g.runAutoBattle(test, seed);
      const won = result.status === 'won';
      original ??= won;
      row.wins += Number(won);
      row.flip += Number(won && !original);
      row.loss += Number(!won && original);
      for (const {payload} of result.events) {
        if (!party.has(payload.targetUid)) continue;
        row.extra += payload.tenacityBonus ?? 0;
        row.shortened += payload.tenacitySaved ?? 0;
      }
    }
    if (i === 99 || i === 399) {
      console.log(`压力 ${pressure} · ${i === 99 ? '前100组' : '独立300组'}`);
      console.table(rows);
      const baseline = rows[0].wins;
      for (const row of rows) {
        assert.equal(row.wins, baseline + row.flip - row.loss);
        row.wins = row.flip = row.loss = row.extra = row.shortened = 0;
      }
    }
  }
}
