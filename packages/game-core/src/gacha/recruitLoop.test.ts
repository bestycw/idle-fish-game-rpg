import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { breakthroughCost, CULTIVATION_NODES_PER_TIER, cultivationNodeCost, getProgress, maxStarForTemplate } from '../character/growth.js';
import { previewRecruitTraining, trainRecruit } from '../character/recruitTraining.js';
import { MAX_STAR_DUPLICATE_DUST, convertMaxStarShards } from './duplicateConversion.js';
import { pullGacha, gachaPoolIds } from './gacha.js';
import { getTemplate } from '../character/templates.js';
import { grantRecruitChallengeProgress, recruitProgress } from '../reward/recruitProgress.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { pickEncounterIndex, staminaCostForDungeon } from '../dungeon/defs.js';
import { settleBattleSession, startBattleSession } from '../session/battleSession.js';
import { buildTowerBattle, revisitTower } from '../dungeon/towerBattle.js';
import type { PlayerState } from '../shared/types.js';

function fixture() {
  const player = createInitialPlayer(37);
  return { ...player, currencies: { ...player.currencies, xiuwei: 2000 },
    roster: { ...player.roster, hero: { ...getProgress(player, 'hero'), level: 220, breakthroughTier: 2 },
      zhangfei: { ...getProgress(player, 'zhangfei'), owned: true, level: 220, breakthroughTier: 0, cardShards: 2, star: 1 } } };
}

test('training previews exact fees and protects star, shards, equipment and input state', () => {
  const player = fixture();
  const before = structuredClone(player);
  const preview = previewRecruitTraining(player, 'zhangfei');
  // 流派 1：等级由道脉共鸣同步，此处按 35% 折扣收取落后经脉十重 + 大境破境修为
  let rawTier0 = breakthroughCost(0);
  for (let n = 0; n < CULTIVATION_NODES_PER_TIER; n += 1) rawTier0 += cultivationNodeCost(0, n);
  assert.equal(preview.cost, Math.ceil(rawTier0 * .35));
  assert.equal(preview.level, 220);
  assert.equal(preview.tier, 1);
  const result = trainRecruit(player, 'zhangfei');
  assert.ok(result.ok);
  assert.equal(result.state.currencies.xiuwei, player.currencies.xiuwei - preview.cost);
  assert.equal(result.state.roster.zhangfei!.star, 1);
  assert.equal(result.state.roster.zhangfei!.cardShards, 2);
  assert.deepEqual(result.state.characterEquip, player.characterEquip);
  assert.deepEqual(player, before);
});

test('training reaches but never exceeds hero-relative realm limits', () => {
  let player: PlayerState = fixture();
  for (let i = 0; i < 10; i += 1) {
    const next = trainRecruit(player, 'zhangfei');
    if (!next.ok) break;
    player = next.state;
  }
  assert.equal(player.roster.zhangfei!.level, 220);
  assert.equal(player.roster.zhangfei!.breakthroughTier, 2);
  assert.equal(trainRecruit(player, 'zhangfei').ok, false);
});

test('training rejects hero, unowned and insufficient currency without mutations', () => {
  const player = fixture();
  assert.equal(trainRecruit(player, 'hero').ok, false);
  assert.equal(trainRecruit(player, 'houyi').ok, false);
  const poor = { ...player, currencies: { ...player.currencies, xiuwei: 0 } };
  const before = structuredClone(poor);
  assert.equal(trainRecruit(poor, 'zhangfei').ok, false);
  assert.deepEqual(poor, before);
});

test('training crosses a paid breakthrough and preserves carried exp', () => {
  const player = fixture();
  player.roster.hero = { ...player.roster.hero!, level: 150, breakthroughTier: 1 };
  player.roster.zhangfei = { ...player.roster.zhangfei!, level: 100, exp: 500, breakthroughTier: 0 };
  const preview = previewRecruitTraining(player, 'zhangfei');
  assert.equal(preview.tier, 1);
  assert.equal(preview.level, 150);
  assert.ok(preview.cost > 0);
  const result = trainRecruit(player, 'zhangfei');
  assert.ok(result.ok);
  assert.equal(result.state.roster.zhangfei!.exp, 500);
});

test('surplus exp survives when training realm catch-up', () => {
  const player = fixture();
  player.roster.zhangfei = { ...player.roster.zhangfei!, level: 220, exp: 999, breakthroughTier: 0 };
  const result = trainRecruit(player, 'zhangfei');
  assert.ok(result.ok);
  assert.equal(result.state.roster.zhangfei!.level, 220);
  assert.equal(result.state.roster.zhangfei!.exp, 999);
});

test('legacy max-star shards convert once into tickets/gold (zero fateToken), nonmax shards remain protected', () => {
  const player: PlayerState = fixture();
  assert.equal(convertMaxStarShards(player, 'zhangfei').ok, false);
  player.roster.zhangfei = { ...player.roster.zhangfei!, star: maxStarForTemplate('zhangfei') };
  const result = convertMaxStarShards(player, 'zhangfei');
  assert.ok(result.ok);
  assert.equal(result.state.roster.zhangfei!.cardShards, 0);
  assert.equal(result.state.currencies.stardust, player.currencies.stardust);
  assert.equal(result.state.currencies.fateToken ?? 0, player.currencies.fateToken ?? 0);
  const rawAmt = 2 * MAX_STAR_DUPLICATE_DUST[getTemplate('zhangfei')!.rarity];
  assert.equal(result.state.currencies.ticket, (player.currencies.ticket ?? 0) + Math.floor(rawAmt / 100));
  assert.equal(result.state.gold, player.gold + (rawAmt % 100) * 3);
  assert.equal(convertMaxStarShards(result.state, 'zhangfei').ok, false);
});

test('max-star pulls directly refund whole tickets or gold with zero fateToken leak', () => {
  let player: PlayerState = fixture();
  for (const id of gachaPoolIds()) player.roster[id] = { ...getProgress(player, id), owned: true, star: maxStarForTemplate(id), cardShards: 0 };
  player = { ...player, currencies: { ...player.currencies, ticket: 10 } };
  const before = structuredClone(player);
  const result = pullGacha(player, 10);
  assert.ok(result.ok);
  assert.equal(result.items.length, 10);
  assert.ok(result.items.every(item => item.shardsGained === 0 && ((item.ticketGained ?? 0) > 0 || (item.goldGained ?? 0) > 0)));
  assert.equal(result.state.currencies.stardust, player.currencies.stardust);
  assert.equal(result.state.currencies.fateToken ?? 0, player.currencies.fateToken ?? 0);
  assert.equal(
    result.state.currencies.ticket,
    (player.currencies.ticket ?? 0) - 10 + result.items.reduce((sum, item) => sum + (item.ticketGained ?? 0), 0),
  );
  assert.equal(
    result.state.gold,
    player.gold + result.items.reduce((sum, item) => sum + (item.goldGained ?? 0), 0),
  );
  assert.deepEqual(player, before);
});

test('challenge progress rolls over, rejects invalid cost and persists exact remainder', () => {
  const player = { ...fixture(), recruitChallengeProgress: 59 };
  const result = grantRecruitChallengeProgress(player, 12);
  assert.equal(result.tickets, 1);
  assert.equal(recruitProgress(result.state), 11);
  assert.equal(grantRecruitChallengeProgress(player, -1).state, player);
  assert.equal(grantRecruitChallengeProgress(player, NaN).state, player);
  let stored: PlayerState | null = null;
  const adapter = { save: (next: PlayerState) => { stored = structuredClone(next); }, load: () => stored, clear: () => { stored = null; } };
  persistPlayer(adapter, result.state);
  assert.equal(recruitProgress(loadOrCreatePlayer(adapter)), 11);
});

test('paid victory awards challenge ticket once, including after reload', () => {
  const player = { ...fixture(), recruitChallengeProgress: 59 };
  const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex('gear_break_wall', 0));
  const started = startBattleSession(player, battle, { id: 'recruit', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' });
  assert.ok(started.ok);
  const won = { ...battle, status: 'won' as const };
  let stored: PlayerState | null = null;
  const adapter = { save: (next: PlayerState) => { stored = structuredClone(next); }, load: () => stored, clear: () => { stored = null; } };
  persistPlayer(adapter, started.state);
  const running = loadOrCreatePlayer(adapter);
  assert.equal(running.battleSession!.staminaSpent, staminaCostForDungeon('gear_break_wall'));
  const result = settleBattleSession(running, won, 'recruit');
  assert.equal(result.state.currencies.ticket, player.currencies.ticket + 1);
  assert.equal(result.state.battleSession!.settlement!.ticket, 1);
  assert.equal(recruitProgress(result.state), 59 + staminaCostForDungeon('gear_break_wall') - 60);
  persistPlayer(adapter, result.state);
  const restored = loadOrCreatePlayer(adapter);
  assert.equal(settleBattleSession(restored, won, 'recruit').state, restored);
});

test('tower victory and bounded daily revisit accumulate paid stamina progress', () => {
  const player = { ...fixture(), recruitChallengeProgress: 59 };
  const battle = buildTowerBattle(player);
  const opened = startBattleSession(player, battle, { id: 'tower-recruit', source: 'dungeon', dungeonId: 'tower', returnTo: 'trials' });
  const result = settleBattleSession(opened.state, { ...battle, status: 'won' }, 'tower-recruit');
  assert.equal(result.state.currencies.ticket, player.currencies.ticket + 1);
  assert.equal(recruitProgress(result.state), 4);
  const revisited = revisitTower(result.state);
  assert.ok(revisited.ok);
  assert.equal(recruitProgress(revisited.state), 9);
  assert.equal(revisited.state.currencies.ticket, result.state.currencies.ticket);
});

test('legacy running sessions without charged-cost snapshot do not gain retroactive recruit credit', () => {
  const player = { ...fixture(), recruitChallengeProgress: 59 };
  const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex('gear_break_wall', 0));
  const opened = startBattleSession(player, battle, { id: 'legacy-recruit', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' });
  delete opened.state.battleSession!.staminaSpent;
  const result = settleBattleSession(opened.state, { ...battle, status: 'won' }, 'legacy-recruit');
  assert.equal(recruitProgress(result.state), 59);
  assert.equal(result.state.currencies.ticket, player.currencies.ticket);
});

test('paid defeat does not award challenge progress', () => {
  const player = { ...fixture(), recruitChallengeProgress: 59 };
  const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex('gear_break_wall', 0));
  const started = startBattleSession(player, battle, { id: 'lost', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' });
  const result = settleBattleSession(started.state, { ...battle, status: 'lost' }, 'lost');
  assert.equal(recruitProgress(result.state), 59);
  assert.equal(result.state.currencies.ticket, player.currencies.ticket);
});

test('free chapter sessions record zero cost and cannot farm challenge tickets', () => {
  const player = { ...fixture(), recruitChallengeProgress: 59 };
  const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex('gear_break_wall', 0));
  const started = startBattleSession(player, battle, { id: 'free', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.equal(started.state.battleSession!.staminaSpent, 0);
  const result = settleBattleSession(started.state, { ...battle, status: 'won' }, 'free');
  assert.equal(recruitProgress(result.state), 59);
});
