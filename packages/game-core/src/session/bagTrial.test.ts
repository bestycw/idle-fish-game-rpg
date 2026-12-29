import assert from 'node:assert/strict';
import test from 'node:test';
import * as g from '../index.js';
import type { PlayerState } from '../shared/types.js';

function fixture() {
  const player = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  player.chapterCleared = 4;
  player.twin = undefined;
  const old = player.inventory.find(item => item.id === player.characterEquip?.hero?.weapon)!;
  player.inventory.push({ ...structuredClone(old), id: 'bag-arrow', ruleId: 'return_arrow', arrowVariant: 'shadow',
    baseStats: { ...old.baseStats, atk: Math.max(1, (old.baseStats.atk ?? 1) - 1) } });
  return player;
}

function formal(player: PlayerState, source: 'gear_break_wall' | 'gear_wall_hard', index: number) {
  const battle = g.buildBagTrialOpening(player, source, index)!;
  const started = g.startBattleSession(player, battle, {
    id: 'bag-control', source: 'dungeon', dungeonId: source, returnTo: 'trials',
  });
  assert.ok(started.ok, started.message);
  const session = started.state.battleSession!;
  return g.readBagTrialBattle(g.runAutoBattle(session.battle, session.seed));
}

test('困难盾墙六阵共享攻击预算，叠盾有蓄气空窗，其他副本同名兵种不受影响', () => {
  const entry = { ...fixture(), chapterCleared: 10 };
  const pool = g.getGearDungeon('gear_wall_hard')!.encounterPool;
  const formations = g.ENCOUNTERS.filter(e => pool.includes(e.formationOf ?? e.id));
  assert.equal(formations.length, 6);
  for (const encounter of formations) {
    const index = g.ENCOUNTERS.indexOf(encounter);
    // 这里验证的是旧档已锁定的固定五人阵，不是新普通进场。
    const p = {...entry, huntRetries: {'gear_wall_hard': {encounterId: encounter.id, modifiers: [], wild: null}}};
    const b = g.buildHuntReplay(p, 'gear_wall_hard', index)!;
    const units = b.enemy.units;
    assert.equal(units.length, 5);
    const attack = units.reduce((sum, u) => sum + u.atk, 0);
    assert.ok(Math.abs(attack - 154) <= 6, `${encounter.id}: ${attack}`);
    const stack = units.find(u => u.skill.id === 'mob_stack_shield');
    if ((encounter.formationOf ?? encounter.id) === 'boss_shield_stack') {
      assert.equal(stack?.skill.qiCost, 75);
      const bastion = g.buildHuntReplay(p, 'gear_shield_bastion', index)!;
      assert.equal(bastion.enemy.units.find(u => u.skill.id === 'mob_stack_shield')?.skill.qiCost, 24);
    }
    assert.deepEqual(g.readBagTrialBattle(g.runAutoBattle(b, p.seed)), formal(p, 'gear_wall_hard', index));
  }
});

test('冻结快照重演与正式开战一致：普通与首批困难本准备赋予，零体力也可只读重演', () => {
  const p = g.setArt({ ...fixture(), twin: {} }, 'hero', 'borrow');
  for (const source of ['gear_break_wall', 'gear_wall_hard'] as const) {
    const index = g.pickUnlockedEncounterIndex(p, source, p.encounterIndex);
    const frozen = { ...p, stamina: 0 };
    const saved = structuredClone(frozen);
    const opening = g.buildHuntReplay(frozen, source, index)!;
    assert.ok(opening.player.units.some(u => !!u.shadeOf));
    assert.deepEqual(g.readBagTrialBattle(g.runAutoBattle(opening, p.seed)), formal(p, source, index));
    assert.deepEqual(frozen, saved);
  }
});

test('行囊试配不扣体力不领奖不换装，可复现且与正式普通及困难开战一致', () => {
  for (const source of ['gear_break_wall', 'gear_wall_hard'] as const) {
    const player = fixture();
    const saved = structuredClone(player);
    const index = g.pickUnlockedEncounterIndex(player, source, player.encounterIndex);
    const result = g.trialBagEquipment(player, source, index)!;
    assert.ok(result.rows.length > 0);
    assert.deepEqual(result.before, formal(player, source, index));
    for (const row of result.rows) {
      assert.deepEqual(row.after, formal(g.equipItem(player, row.itemId, row.target), source, index));
      assert.deepEqual(row.verdict, g.compareRuleTrial(result.before, row.after));
    }
    assert.deepEqual(g.trialBagEquipment(player, source, index), result);
    assert.deepEqual(player, saved);
  }
});

test('应弦影铸后不再计入试配，也不能通过旧方案重复穿戴',()=>{
  const p=fixture();
  const preset=g.saveTeamPreset(g.equipItem(p,'bag-arrow','hero'),1);
  const bound={...p,teamPresets:preset.teamPresets,weaponSpirit:{itemId:'bag-arrow',ownerId:'hero'}};
  const applied=g.applyTeamPreset(bound,1);
  assert.equal(applied.ok,false);
  assert.equal(applied.state,bound);
  assert.equal(g.trialBagEquipment(bound,'gear_break_wall',0)!.eligible,0);
});

test('只试已拥有且可穿戴的应弦，不借队友装备、不重复试已穿装备', () => {
  const player = fixture();
  player.inventory.push({ ...player.inventory.find(item => item.id === 'bag-arrow')!, id: 'too-high', itemLevel: 999 });
  const owner = Object.keys(player.formation).find(id => id !== 'hero')!;
  player.characterEquip = { ...player.characterEquip, [owner]: { ...player.characterEquip?.[owner], weapon: 'bag-arrow' } };
  const result = g.trialBagEquipment(player, 'gear_break_wall', 0)!;
  assert.equal(result.evaluated, 0);
  player.characterEquip[owner] = {};
  player.roster[owner]!.owned = false;
  const free = g.trialBagEquipment(player, 'gear_break_wall', 0)!;
  assert.equal(free.rows.length, 1);
  assert.equal(free.rows[0]!.target, 'hero');
  assert.equal(free.rows[0]!.itemId, 'bag-arrow');
});

test('大行囊限定计算量且报告未覆盖搭配，轮流覆盖每种变异和伙伴', () => {
  const player = fixture();
  const base = player.inventory.find(item => item.id === 'bag-arrow')!;
  for (const variant of [undefined, 'shadow', 'swift', 'mender', 'requiem'] as const) {
    for (let n = 0; n < 10; n++) player.inventory.push({
      ...structuredClone(base), id: `bag-${variant}-${n}`, arrowVariant: variant,
    });
  }
  const result = g.trialBagEquipment(player, 'gear_break_wall', 0)!;
  assert.equal(result.rows.length, g.BAG_TRIAL_LIMIT);
  assert.ok(result.eligible > result.evaluated);
  for (const target of Object.keys(player.formation)) {
    const variants = new Set(result.rows.filter(row => row.target === target)
      .map(row => player.inventory.find(item => item.id === row.itemId)!.arrowVariant));
    assert.equal(variants.size, 5);
  }
});

test('传承只试可用副本与空闲胸甲，按穿戴人记录触发，结果等于正式战',()=>{
  const p=g.setArt({...fixture(),twin:{}},'hero','borrow');
  const chest=p.inventory.find(item=>item.id==='kit_hero_chest')!;
  for(const key of Object.keys(g.LEGACIES) as g.Legacy[]) {
    p.inventory.push({...structuredClone(chest),id:`test-${key}`,inheritance:key});
  }
  const saved=structuredClone(p);
  const result=g.trialBagEquipment(p,'gear_break_wall',0)!;
  assert.equal(result.eligible,14);
  const box=result.rows.filter(r=>r.itemId==='test-box');
  assert.equal(box.find(r=>r.target==='hero')!.triggers,1);
  assert.equal(box.find(r=>r.target!=='hero')!.triggers,0);
  for (const row of result.rows) {
    assert.deepEqual(row.after,formal(g.equipItem(p,row.itemId,row.target),'gear_break_wall',0));
  }
  assert.deepEqual(p,saved);
  const hard='gear_wall_hard';
  const hardTrial=g.trialBagEquipment(p,hard,g.pickUnlockedEncounterIndex(p,hard,0))!;
  assert.equal(hardTrial.eligible, result.eligible);
  assert.equal(hardTrial.rows.find(r=>r.itemId==='test-box' && r.target==='hero')!.triggers,1);
  for (const row of hardTrial.rows) {
    assert.deepEqual(row.after,formal(g.equipItem(p,row.itemId,row.target),hard,g.pickUnlockedEncounterIndex(p,hard,0)));
  }
  assert.equal(g.bagTrialGroup(p.inventory.find(i=>i.id==='test-box')!, 'gear_wall_hell'), 'legacy:box');
  assert.equal(g.bagTrialGroup(p.inventory.find(i=>i.id==='test-box')!, 'tower'), undefined);
  const equipped=g.equipItem(p,'test-box','hero');
  assert.ok(!g.trialBagEquipment(equipped,'gear_break_wall',0)!.rows.some(r=>r.itemId==='test-box'));
});

test('同回合胜利优先存活本体，败局不按多活几人推荐',()=>{
  const baseline={won:true,turns:7,alive:1};
  const safer={...baseline,alive:2};
  assert.equal(g.compareRuleTrial(baseline,safer).kind,'safer');
  assert.equal(g.compareRuleTrial(safer,baseline).favorable,false);
  assert.equal(g.compareRuleTrial({...baseline,won:false},{...safer,won:false}).favorable,false);
});

test('未知副本、锁定困难档、错误敌阵或运行中的战斗不可试配', () => {
  const player = fixture();
  assert.equal(g.trialBagEquipment(player, 'tower', 0), undefined);
  assert.equal(g.trialBagEquipment(player, 'unknown', 0), undefined);
  assert.equal(g.trialBagEquipment({ ...player, chapterCleared: 0 }, 'gear_arrow_hard', 0), undefined);
  assert.equal(g.trialBagEquipment(player, 'gear_wall_hard', Number.NaN), undefined);
  const wrong = g.ENCOUNTERS.findIndex(encounter => !g.gearHasEncounter(g.getGearDungeon('gear_wall_hard')!.encounterPool, encounter.id));
  assert.equal(g.trialBagEquipment(player, 'gear_wall_hard', wrong), undefined);
  const initial = g.buildBagTrialOpening(player, 'gear_break_wall', 0)!;
  const started = g.startBattleSession(player, initial, {
    id: 'running', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials', repeatRemaining: 4,
  });
  assert.ok(started.ok);
  assert.equal(g.trialBagEquipment(started.state, 'gear_break_wall', 0), undefined);
});
