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
    // 第 1 重 45 + 第 2 重 60 = 105 寻访缘分，满 100 自动再凝成 1 张寻访帖（累计 3 帖 + 5 缘分）
    assert.equal(r2.state.currencies.ticket, 3);
    assert.equal(r2.state.currencies.fateToken, 5);
  });
});
