import assert from 'node:assert/strict';
import * as g from '../../packages/game-core/dist/index.js';

// 固定回归组检查场景是否实际跑到。临时抽查少量种子时允许报告零入场。
export function checkScenarioCoverage(summary) {
  assert.ok(summary.length, '没有配置猎装场景');
  for (const row of summary) {
    assert.equal(row.entered + row.locked + row.shortTeam, row.paths, `${row.target} 路径漏记`);
    assert.ok(row.entered > 0, `${row.target} 没有五人首战样本`);
    assert.ok(row.directBatches > 0, `${row.target} 没有首胜后续刷样本`);
    assert.equal(row.immediateCapacity.reduce((n, value) => n + value, 0), row.entered);
    assert.equal(row.immediateCapacity[5] + row.waitedForBatch, row.entered);
    assert.equal(row.scavenge.revisit.pairs, row.scavenge.equipped, `${row.target} 拾遗换装后漏测回访`);
  }
  for (const key of ['movedRetries', 'immediateExtraFights', 'waitedAtEntry', 'sameVisitRetries']) {
    assert.ok(summary.some(row => row[key] > 0), `回归缺少场景：${key}`);
  }
  assert.ok(summary.some(row => row.scavenge.fights > 0), '未实际进行拾遗');
  assert.ok(summary.some(row => row.scavenge.revisit.pairs > 0), '未实际进行拾遗换装对照');
}

export function checkParty(player, dungeon) {
  assert.ok(g.isContentUnlocked(player, 'dungeon', dungeon), `未解锁：${dungeon}`);
  const formation = g.normalizeFormation(player.formation);
  assert.deepEqual(formation, player.formation, '不能静默补人或重排站位');
  assert.equal(Object.keys(formation).length, g.MAX_PARTY_SIZE, '需要五人满编');
  const worn = g.unavailableEquipment(player, Object.keys(formation));
  for (const id of Object.keys(formation)) {
    const slot = formation[id];
    assert.ok(Number.isInteger(slot) && slot >= 1 && slot <= 9, `阵位非法：${id}`);
    const p = player.roster[id];
    assert.ok(p?.owned && g.getTemplate(id), `未拥有：${id}`);
    const tier = p.breakthroughTier ?? 0;
    assert.ok(Number.isInteger(tier) && tier >= 0 && tier <= g.maxRealmTier(), `境界越界：${id}`);
    assert.ok(Number.isInteger(p.level) && p.level > 0 && p.level <= g.levelCapForTier(tier), `等级越界：${id}`);
    for (const [slot, key] of Object.entries(player.characterEquip?.[id] ?? {})) {
      if (!key) continue;
      const item = player.inventory.find(i => i.id === key);
      assert.ok(item && g.EQUIP_SLOTS.includes(slot) && item.slot === slot && g.canWearEquipment(item, tier), `穿戴非法：${id}/${slot}`);
      assert.ok(!worn.has(key), `重复占用：${key}`);
      worn.add(key);
    }
  }
}

// 只看角色推荐格，不读战果。主角留在原位，坦克与治疗优先，同排已满再考虑中排。
export function roleFormation(player) {
  const formation = { hero: player.formation.hero };
  const priority = { tank: 0, st_heal: 1, aoe_heal: 1 };
  const members = Object.keys(player.formation).filter(id => id !== 'hero').map(id => g.getTemplate(id));
  members.sort((a, b) => (priority[a.role] ?? 2) - (priority[b.role] ?? 2));
  for (const { id, preferredSlot } of members) {
    const row = preferredSlot < 4 ? [1, 3, 2] : preferredSlot > 6 ? [8, 7, 9] : [5, 4, 6];
    formation[id] = [preferredSlot, ...row, 5, 4, 6, 7, 9, 8, 1, 3, 2].find(s => !Object.values(formation).includes(s));
  }
  let arranged = player;
  for (const [id, slot] of Object.entries(formation)) {
    if (arranged.formation[id] !== slot) arranged = g.placeUnit(arranged, id, slot);
  }
  assert.deepEqual(arranged.formation, formation, '推荐站位必须能通过正式换位实现');
  return arranged.formation;
}

// 比较的是同一次开战的两个选择。正规重试必须与失败时的敌阵及异种一致。
export function checkSameEncounter(a, b) {
  for (const key of ['encounterId', 'enemy', 'encounterModifierIds', 'wild', 'mixed', 'field']) {
    assert.deepEqual(a[key], b[key], `对照组遭遇不一致：${key}`);
  }
}

export function checkBattle(player, dungeon, battle) {
  checkParty(player, dungeon);
  const def = g.getGearDungeon(dungeon);
  assert.equal(battle.enemySquad?.tier, def.tier, '未使用正式猎装补阵');
  assert.ok(g.gearHasEncounter(g.filterEncounterPool(player, def.encounterPool), battle.encounterId), '敌阵不在开放池');
  for (const side of [battle.player, battle.enemy]) {
    const bodies = side.units.filter(u => !u.shadeOf && !u.weaponSpiritOf);
    const expected = side === battle.enemy && battle.mixed?.version === 2 ? battle.mixed.enemies.length : 5;
    assert.ok(expected >= 2 && expected <= 5, '本体人数越界');
    assert.equal(bodies.length, expected, side === battle.player || battle.mixed?.version !== 2
      ? '旧阵及我方须有五名本体' : '编队本体数在开战时被改写');
    assert.equal(new Set(bodies.map(u => u.slot)).size, expected);
    for (const u of bodies) {
      assert.ok(Number.isInteger(u.slot) && u.slot >= 1 && u.slot <= 9 && u.skill?.id && u.atk > 0 && u.maxHp > 0);
      if (side === battle.player) assert.equal(player.formation[u.templateId], u.slot);
    }
  }
}
