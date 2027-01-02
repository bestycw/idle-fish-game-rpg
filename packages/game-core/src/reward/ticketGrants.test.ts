import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { getChapterByOrder } from '../chapter/defs.js';
import { applyChapterFirstClear } from './chapterFirstClear.js';
import {
  freeTicketSourceRows,
  nextFreeTicketHint,
  primaryFreeTicketFocus,
} from './ticketGrants.js';

describe('free ticket grants', () => {
  it('new player starts with no tickets and hints elite teach', () => {
    const p = createInitialPlayer(9);
    assert.equal(p.currencies.ticket ?? 0, 0);
    assert.match(nextFreeTicketHint(p, '寻访帖')!, /精锐/);
    const rows = freeTicketSourceRows(p, '寻访帖');
    assert.ok(rows.some((r) => r.key === 'teach_ch1_elite' && r.status === 'progress'));
    assert.ok(rows.some((r) => r.key === 'daily_moyu'));
    assert.ok(primaryFreeTicketFocus(p, '寻访帖')?.headline);
  });

  it('chapter 1 and 2 first clear include ticket', () => {
    let p = createInitialPlayer(10);
    const ch1 = getChapterByOrder(1)!;
    const r1 = applyChapterFirstClear(p, ch1);
    assert.equal(r1.applied?.ticket, 1);
    assert.equal(r1.state.currencies.ticket, 1);

    const ch2 = getChapterByOrder(2)!;
    p = { ...r1.state, chapterCleared: 1 };
    const r2 = applyChapterFirstClear(p, ch2);
    assert.equal(r2.applied?.ticket, 1);
    // V25 单通货：第 1 重 +1 帖、第 2 重 +1 帖，累计 2 张整张寻访帖（0 寻访缘分）
    assert.equal(r2.state.currencies.ticket, 2);
    assert.equal(r2.state.currencies.fateToken ?? 0, 0);
  });
});
