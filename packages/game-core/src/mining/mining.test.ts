import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { dismissWeaponSpirit, forgeWeaponSpirit, SPIRIT_ORE_ID } from '../equipment/weaponSpirit.js';
import type { PlayerState } from '../shared/types.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { startBattleSession } from '../session/battleSession.js';
import { STAMINA_REGEN_MS } from '../stamina/stamina.js';
import { doMine, doMineBatch, mineBatchPreview } from './mining.js';

test('批次采矿逐笔等同单次，体力、日次数、随机数和宝石均核账，旧库存不被修改', () => {
  const now = Date.now();
  for (let seed = 1; seed < 100; seed++) {
    const p = { ...createInitialPlayer(seed), staminaUpdatedAt: now, gems: [{ gemId: 'gem_def', count: 1 }] };
    const saved = structuredClone(p), plan = mineBatchPreview(p, 'mine_iron', now);
    assert.equal(plan.count, 5);
    const batch = doMineBatch(p, 'mine_iron', 5, now);
    assert.ok(batch.ok);
    let single = p;
    for (let i = 0; i < 5; i++) single = doMine(single, 'mine_iron', undefined, now).state as typeof p;
    assert.deepEqual(batch.state, single);
    assert.equal(batch.state.stamina, p.stamina - 30);
    assert.equal(batch.state.mineCountToday, 5);
    assert.equal(batch.state.seed, p.seed + 5);
    assert.equal(doMineBatch(batch.state, 'mine_iron', 1, now).state, batch.state);
    assert.deepEqual(p, saved);
  }
});

test('批次预览包含自然恢复，拒绝超额、未解锁、非法次数及战斗中操作', () => {
  const now = Date.now(), p = { ...createInitialPlayer(7), stamina: 0, staminaUpdatedAt: now - 13 * STAMINA_REGEN_MS };
  const plan = mineBatchPreview(p, 'mine_iron', now);
  assert.equal(plan.count, 2);
  assert.equal(plan.cost, 12);
  assert.equal(doMineBatch(p, 'mine_iron', 2, now).state.stamina, 1);
  for (const count of [0, -1, NaN, Infinity, 1.1, 3]) assert.equal(doMineBatch(p, 'mine_iron', count, now).state, p);
  assert.equal(doMineBatch(p, 'mine_secret', 1, now).state, p);
  const battle = createBattle(buildPlayerParty(p), p.seed, 0);
  const opened = startBattleSession({ ...p, stamina: 100 }, battle, { source: 'dungeon', dungeonId: 'gear_break_wall', id: 'mine-block', returnTo: 'hub' });
  const running = opened.state;
  assert.equal(mineBatchPreview(running, 'mine_iron', now).count, 0);
  assert.equal(doMine(running, 'mine_iron', undefined, now).state, running);
  assert.equal(doMineBatch(running, 'mine_iron', 1, now).state, running);
});

test('灵矿批次保留逐次留影矿发现并汇总提示', () => {
  const now=Date.now();
  const p={...createInitialPlayer(1),chapterCleared:4,stamina:100,staminaUpdatedAt:now};
  let single=p, ores=0;
  for(let i=0;i<5;i++) {
    const result=doMine(single,'mine_secret',undefined,now);
    single=result.state; ores+=Number(Boolean(result.spiritOre));
  }
  const batch=doMineBatch(p,'mine_secret',5,now);
  assert.ok(batch.ok);
  assert.deepEqual(batch.state,single);
  assert.equal(batch.spiritOres,ores);
  assert.equal(batch.state.materials?.mat_ore_spirit ?? 0,ores);
  assert.equal(batch.message.includes('留影矿'),ores>0);
});

test('第一次成功采灵矿或秘矿只得一块留影矿，不与原随机命中叠加', () => {
  const now = Date.now();
  const base = {
    ...createInitialPlayer(9137),
    chapterCleared: 2,
    stamina: 100,
    staminaUpdatedAt: now,
  };
  const first = doMine(base, 'mine_spirit', undefined, now);
  assert.equal(first.ok, true);
  assert.equal(first.spiritOre, true);
  assert.equal(first.state.materials?.mat_ore_spirit, 1);
  assert.equal(first.state.spiritOreDiscoveryClaimed, true);

  const oldSaveWithOre = doMine({
    ...base,
    materials: { mat_ore_spirit: 1 },
  }, 'mine_spirit', undefined, now);
  assert.equal(oldSaveWithOre.ok, true);
  assert.equal(oldSaveWithOre.state.spiritOreDiscoveryClaimed, true);
  assert.equal(oldSaveWithOre.state.materials?.mat_ore_spirit, 1 + Number(Boolean(oldSaveWithOre.spiritOre)));
});

function reload(player: PlayerState) {
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save(value: PlayerState) { saved = structuredClone(value); }, clear() {} };
  persistPlayer(adapter, player);
  return loadOrCreatePlayer(adapter);
}

test('旧档持矿、用尽留矿记录、有剑灵或镜饵时读档即标记，先收回也不会补发', () => {
  const item = { id: 'old-weapon', name: '旧法器', slot: 'weapon' as const, rarity: 'common' as const,
    itemLevel: 1, baseStats: { atk: 6 }, affixes: [], enhanceLevel: 0, socketCount: 0 as const };
  const base = { ...createInitialPlayer(7), chapterCleared: 4, inventory: [item] };
  for (const history of [
    { materials: { [SPIRIT_ORE_ID]: 1 } },
    { materials: { [SPIRIT_ORE_ID]: 0 } },
    { weaponSpirit: { itemId: item.id, ownerId: 'hero' } },
    { mirrorBait: { itemId: item.id } },
  ]) {
    const loaded = reload({ ...base, ...history });
    assert.equal(loaded.spiritOreDiscoveryClaimed, true);
    assert.equal(reload(dismissWeaponSpirit(loaded)).spiritOreDiscoveryClaimed, true);
  }
  assert.equal(reload(base).spiritOreDiscoveryClaimed, undefined);
});

test('采矿失败不领，首采后化形、收回、跨日读档再换矿脉只走原随机判定', () => {
  const now = Date.now();
  const item = { id: 'idle', name: '法器', slot: 'weapon' as const, rarity: 'common' as const,
    itemLevel: 1, baseStats: { atk: 6 }, affixes: [], enhanceLevel: 0, socketCount: 0 as const };
  const base = { ...createInitialPlayer(7), chapterCleared: 2, inventory: [item], staminaUpdatedAt: now };
  assert.equal(doMine(base, 'mine_secret', undefined, now).state, base);
  const tired = { ...base, stamina: 5 };
  assert.equal(doMine(tired, 'mine_spirit', undefined, now).state, tired);
  const mined = doMine(base, 'mine_spirit', undefined, now);
  const forged = forgeWeaponSpirit(mined.state, item.id, 'hero');
  assert.ok(forged.ok);
  const restored = reload(dismissWeaponSpirit(forged.state));
  assert.equal(restored.spiritOreDiscoveryClaimed, true);
  assert.equal(restored.materials?.[SPIRIT_ORE_ID], 0);
  const nextDay = now + 86_400_000;
  const second = doMine({ ...restored, chapterCleared: 4 }, 'mine_secret', undefined, nextDay);
  assert.ok(second.ok);
  assert.equal(second.spiritOre, false);
});

test('两矿脉共享一次首采：首批与已领取对照只差首抽，宝石和后续判定相同', () => {
  const now = Date.now();
  let hits = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const p = { ...createInitialPlayer(seed), chapterCleared: 4, staminaUpdatedAt: now };
    const claimed = { ...p, spiritOreDiscoveryClaimed: true };
    const first = doMine(claimed, 'mine_secret', undefined, now);
    hits += Number(first.spiritOre);
    const fresh = doMineBatch(p, 'mine_secret', 5, now);
    const repeat = doMineBatch(claimed, 'mine_secret', 5, now);
    assert.ok(fresh.ok && repeat.ok);
    assert.equal(fresh.spiritOres, repeat.spiritOres! + 1 - Number(first.spiritOre));
    assert.deepEqual(fresh.gems, repeat.gems);
    assert.equal(fresh.stones, repeat.stones);
    assert.equal(fresh.state.seed, repeat.state.seed);
  }
  assert.ok(hits > 0 && hits < 100);
});

test('铁矿不会提前领取留影矿保底', () => {
  const now = Date.now();
  const result = doMine({
    ...createInitialPlayer(77),
    stamina: 100,
    staminaUpdatedAt: now,
  }, 'mine_iron', undefined, now);
  assert.equal(result.ok, true);
  assert.equal(result.spiritOre, false);
  assert.equal(result.state.spiritOreDiscoveryClaimed, undefined);
  assert.equal(result.state.materials?.mat_ore_spirit ?? 0, 0);
});
