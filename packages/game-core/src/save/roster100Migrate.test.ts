import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from './player.js';
import { defaultProgress } from '../character/growth.js';
import { migrateRoster100V20 } from './roster100Migrate.js';
import { ROSTER_100_REMOVED_IDS, ROSTER_100_TEMPLATE_IDS } from '../character/roster/roster100Keep.js';

describe('migrateRoster100V20', () => {
  it('merges owned removed hero onto same-role pool member', () => {
    const base = createInitialPlayer(1);
    const removed = ROSTER_100_REMOVED_IDS[0]!;
    assert.ok(!ROSTER_100_TEMPLATE_IDS.includes(removed));
    const migrated = migrateRoster100V20({
      ...base,
      roster: {
        ...base.roster,
        [removed]: { ...defaultProgress(removed), owned: true, star: 2, level: 10 },
      },
      formation: { hero: 2, [removed]: 1 },
    });
    assert.equal(migrated.roster[removed], undefined);
    assert.equal(migrated.formation[removed], undefined);
    const merged = Object.entries(migrated.roster).find(([, r]) => r.owned && r.star === 2);
    assert.ok(merged, 'progress should land on a keep id');
  });
});
