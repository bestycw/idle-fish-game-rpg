import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle } from './combat.js';
import { onHitTarget } from './effectAffixRuntime.js';
import { createRng } from '../shared/rng.js';
import { signatureGearForDungeon } from '../equipment/sourceLoot.js';
import { runAutoBattle } from './combat.js';
import { summarizeBattle } from './battleSummary.js';
import { unitCombatTools, skillCombatTools } from '../character/combatTools.js';
import { getSkill } from '../character/skills.js';
import { ENCOUNTERS } from '../dungeon/encounters.js';
import { getGearDungeon } from '../dungeon/gearDungeons.js';
import { getTemplate } from '../character/templates.js';
import { generateSourceDrop, forgeSourceEquipment } from '../equipment/sourceLoot.js';

function fixture() {
  const state = createInitialPlayer(7);
  const battle = createBattle(buildPlayerParty(state), 7, 0);
  const actor = battle.player.units[0]!, target = battle.enemy.units[0]!;
  actor.effectAffixIds = ['fx_purge_hit'];
  actor.qi = 0;
  target.shield = 100;
  target.shieldPurgeFactor = .3;
  return { battle, actor, target };
}

it('purge equipment respects resistant shields and does not grant unrelated qi', () => {
  const { battle, actor, target } = fixture();
  onHitTarget(battle, actor, target, 5, battle.enemy.units, createRng(7), true);
  assert.equal(target.shield, 70);
  assert.equal(actor.qi, 0);
});

it('purge and shield-qi combination grants qi once per turn and records it', () => {
  const { battle, actor, target } = fixture();
  actor.effectAffixIds = ['fx_purge_hit', 'fx_shield_qi'];
  onHitTarget(battle, actor, target, 5, battle.enemy.units, createRng(7), true);
  onHitTarget(battle, actor, target, 5, battle.enemy.units, createRng(7), true);
  assert.equal(target.shield, 70);
  assert.equal(actor.qi, 4);
  assert.equal(battle.events.filter(e => e.code === 'qi_gain').length, 1);
});

it('困难继承基础器纹，但叠盾秘库的截盾甲不进入其他来源', () => {
  const oil = signatureGearForDungeon('gear_oil_well');
  const shield = signatureGearForDungeon('gear_shield_vault');
  assert.equal(oil.length, 2);
  assert.deepEqual(shield.map(def=>[def.id,def.chance]),[
    ['shield_erode',.05], ['shield_rebound',.05], ['shield_intercept',.06],
  ]);
  assert.notDeepEqual(oil.map(i => i.effectId), shield.map(i => i.effectId));
  assert.deepEqual(signatureGearForDungeon('gear_oil_furnace').filter(def => !def.hardExclusive), oil);
  assert.deepEqual(signatureGearForDungeon('gear_shield_bastion').filter(def => !def.hardExclusive).map(def=>def.id),
    shield.filter(def=>!def.advanced).map(def=>def.id));
  assert.deepEqual(signatureGearForDungeon('gear_oil_furnace').filter(def => def.hardExclusive).map(def => def.name), ['锻炉·点印锤']);
  assert.deepEqual(signatureGearForDungeon('gear_shield_bastion').filter(def => def.hardExclusive).map(def => def.name), ['堡垒·溅血锥']);
});

it('splash is single-hit equipment, not extra area damage on every AOE skill target', () => {
  const { battle, actor, target } = fixture();
  actor.effectAffixIds = ['fx_splash'];
  actor.skill = { ...actor.skill, targetPattern: 'all' };
  target.shield = 0;
  target.slot = 1;
  battle.enemy.units[1]!.slot = 2;
  onHitTarget(battle, actor, target, 20, battle.enemy.units, { ...createRng(7), next: () => 0 }, true);
  assert.equal(battle.events.filter(e => e.code === 'hit').length, 0);
  onHitTarget(battle, actor, target, 20, battle.enemy.units, { ...createRng(7), next: () => 0 }, false);
  assert.equal(battle.events.filter(e => e.code === 'hit').length, 1);
});

it('anti-heal equipment only triggers on damaging skills and records real application', () => {
  const { battle, actor, target } = fixture();
  actor.effectAffixIds = ['fx_skill_heal_block'];
  const rng = { ...createRng(7), next: () => 0 };
  onHitTarget(battle, actor, target, 10, battle.enemy.units, rng, false);
  assert.equal(target.statuses.some(s => s.statusId === 'heal_block'), false);
  onHitTarget(battle, actor, target, 10, battle.enemy.units, rng, true);
  assert.equal(target.statuses.find(s => s.statusId === 'heal_block')?.remaining, 2);
  const status = battle.events.find(e => e.code === 'status_apply' && e.payload.status === '禁疗');
  assert.equal(status?.payload.actorUid, actor.uid);
  assert.equal(status?.payload.targetUid, target.uid);
  assert.ok(battle.events.some(e => e.code === 'equipment_proc' && e.payload.effectId === 'fx_skill_heal_block'));
  assert.ok(unitCombatTools(actor).some(tool => tool.label === '禁疗' && tool.source === 'gear'));
});

it('new difficult oil encounter changes positions, not enemy base stats or count', () => {
  const old = ENCOUNTERS.find(e => e.id === 'boss_oil')!;
  const changed = ENCOUNTERS.find(e => e.id === 'boss_oil_furnace')!;
  assert.equal(old.enemies.length, changed.enemies.length);
  assert.notDeepEqual(old.enemies.map(e => e.slot), changed.enemies.map(e => e.slot));
  assert.deepEqual(old.enemies.map(({ slot: _s, ...rest }) => rest),
    changed.enemies.map(({ slot: _s, ...rest }) => rest));
  assert.notDeepEqual(getGearDungeon('gear_oil_furnace')!.encounterPool, getGearDungeon('gear_raider_hard')!.encounterPool);
});

it('equipment proc records are visible in summary without double counting damage', () => {
  const { battle, actor } = fixture();
  const target = battle.enemy.units[0]!;
  battle.events = [
    { code: 'hit', turn: 1, payload: { actor: actor.name, actorUid: actor.uid, target: target.name, amount: 20 } },
    { code: 'equipment_proc', turn: 1, payload: { actor: actor.name, actorUid: actor.uid, effectId: 'fx_splash', effectName: '震荡', amount: 20 } },
  ];
  const summary = summarizeBattle(battle);
  assert.equal(summary.totalDamage, 20);
  assert.equal(summary.equipmentProcs[0]?.count, 1);
});

it('real battle initialization records the equipment shield effect', () => {
  const state = createInitialPlayer(2001);
  const units = buildPlayerParty(state);
  units[0]!.effectAffixIds = ['fx_start_shield'];
  units[0]!.skill = { ...getSkill('mob_mend') };
  const final = runAutoBattle(createBattle(units, 211, 0), 211);
  assert.ok(summarizeBattle(final).equipmentProcs.some(p => p.effectId === 'fx_start_shield'));
});

it('rolled signature values change the real opening shield and shield-break qi', () => {
  const { battle, actor, target } = fixture();
  actor.effectAffixIds = ['fx_purge_hit', 'fx_shield_qi'];
  actor.effectRolls = { fx_shield_qi: 8 };
  actor.qi = 0;
  target.shieldPurgeFactor = 1;
  target.shield = 1;
  onHitTarget(battle, actor, target, 5, battle.enemy.units, createRng(7), true);
  assert.equal(target.shield, 0);
  assert.equal(actor.qi, 8);

  const state = createInitialPlayer(2001);
  const units = buildPlayerParty(state);
  units[0]!.effectAffixIds = ['fx_start_shield'];
  units[0]!.effectRolls = { fx_start_shield: 14 };
  const expected = Math.floor(units[0]!.maxHp * .14);
  const started = createBattle(units, 211, 0);
  assert.equal(started.player.units[0]!.shield, expected);
  assert.ok(started.events.some(event => event.code === 'equipment_proc' &&
    event.payload.effectId === 'fx_start_shield' && event.payload.amount === expected));
});

it('cleanse and multi-purge skills display their actual counter tools', () => {
  const skill = { ...getSkill('mob_mend'), effects: [{ kind: 'cleanse' }, { kind: 'purge_all' }] };
  assert.ok(skillCombatTools(skill).includes('净化'));
  assert.ok(skillCombatTools(skill).includes('驱散'));
});

it('skill shield dispel activates the same shield-qi equipment as hit-based dispel', () => {
  const { battle, actor, target } = fixture();
  battle.player.units = [actor];
  battle.enemy.units = [target];
  target.shieldPurgeFactor = 1;
  target.shield = 1000;
  target.maxHp = 5000; target.hp = 5000;
  actor.effectAffixIds = ['fx_shield_qi'];
  actor.qi = 50; actor.hp = actor.maxHp = 1000;
  actor.skill = { id: 'test_purge', name: '测试驱散', targetPattern: 'single', multiplier: 0, qiCost: 40,
    tags: ['damage'], aiWeight: 1, applyStatus: [], effects: [{ kind: 'purge' }] };
  const final = runAutoBattle(battle, 13);
  assert.ok(final.events.some(e => e.code === 'status_remove' && e.payload.status === '护盾'));
  const procs = final.events.filter(e => e.code === 'equipment_proc' && e.payload.effectId === 'fx_shield_qi');
  assert.equal(procs.length, 1);
  assert.equal(procs[0]!.payload.amount, 4);
});

it('new signatures keep the 16 percent per-item pool and high difficulty rarity boundary', () => {
  for (const id of ['gear_oil_well', 'gear_shield_vault']) {
    const rng = createRng(13777);
    const signatures = signatureGearForDungeon(id);
    const counts = new Map(signatures.map(def => [def.name as string, 0]));
    for (let i = 0; i < 4000; i++) {
      const item = generateSourceDrop(id, rng, { itemLevel: 12, rarityWeights: { common: 62, uncommon: 38 } });
      assert.ok(['common', 'uncommon'].includes(item.rarity));
      if (counts.has(item.name)) counts.set(item.name, counts.get(item.name)! + 1);
    }
    for (const def of signatures) assert.ok(Math.abs(counts.get(def.name)! - def.chance * 4000) < 85,
      `${def.name}: ${counts.get(def.name)}`);
  }
  const rng = createRng(733);
  for (let i = 0; i < 400; i++) {
    const item = generateSourceDrop('gear_oil_furnace', rng, { itemLevel: 22, rarityWeights: { uncommon: 42, rare: 58 } });
    assert.ok(['uncommon', 'rare'].includes(item.rarity));
  }
});

it('new signature crafting rejects locked sources and wrong slots', () => {
  const base = { ...createInitialPlayer(7), equipmentFragments: 16 };
  assert.equal(forgeSourceEquipment(base, 'gear_shield_vault', 'weapon', { signatureId: 'shield_erode' }).ok, false);
  const crafted = forgeSourceEquipment(base, 'gear_oil_well', 'weapon', { signatureId: 'cinder_lock' });
  assert.ok(crafted.ok);
  assert.equal(crafted.state.equipmentFragments, 0);
  assert.equal(crafted.item?.effectAffixId, 'fx_skill_heal_block');
  assert.equal(forgeSourceEquipment(base, 'gear_oil_well', 'chest', { signatureId: 'cinder_lock' }).ok, false);
});

it('front-row healing is not labelled as offensive area damage', () => {
  const tools = skillCombatTools(getSkill(getTemplate('hexiangu')!.skillId));
  assert.ok(tools.includes('治疗'));
  assert.ok(tools.includes('前排作用'));
  assert.equal(tools.includes('前排群攻'), false);
});

it('equipment traces keep distinct owners even when character display names match', () => {
  const { battle } = fixture();
  const a = battle.player.units[0]!, b = battle.player.units[1]!;
  b.name = a.name;
  battle.events = [a, b].map(unit => ({ code: 'equipment_proc' as const, turn: 1,
    payload: { actor: unit.name, actorUid: unit.uid, effectId: 'fx_start_shield', effectName: '先手结界' } }));
  const summary = summarizeBattle(battle);
  assert.equal(summary.equipmentProcs.length, 2);
  assert.notEqual(summary.equipmentProcs[0]!.actorUid, summary.equipmentProcs[1]!.actorUid);
});
