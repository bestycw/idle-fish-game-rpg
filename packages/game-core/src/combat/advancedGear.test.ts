import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBattle, stepBattle } from './combat.js';
import { summarizeBattle } from './battleSummary.js';
import { createUnitFromTemplate } from '../character/factory.js';
import { getTemplate } from '../character/templates.js';
import { getSkill } from '../character/skills.js';
import { createRng } from '../shared/rng.js';
import { onHealApplied, onHitTarget, onShieldBroken } from './effectAffixRuntime.js';
import { runSkillEffects } from './effectRegistry.js';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import { generateSourceDrop, sourceSignatureDropProfile, forgeSourceEquipment } from '../equipment/sourceLoot.js';
import { generateEquipment } from '../equipment/generate.js';
import { canReforgeT3, reforgeT3 } from '../equipment/reforge.js';
import { ADVANCED_SIGNATURE_GEAR } from '../equipment/advancedGear.js';
import { startBattleSession, checkpointBattleSession } from '../session/battleSession.js';
import type { BattleState, PlayerState, UnitRuntime, SkillEffect } from '../shared/types.js';

const procs = (battle: BattleState, id: string) => battle.events.filter(event => event.code === 'equipment_proc' && event.payload.effectId === id);
function fixture() {
  const party = ['hero', 'xuchu', 'huatuo'].map((id, index) => createUnitFromTemplate(getTemplate(id)!, [2, 3, 6][index] as 2 | 3 | 6));
  const battle = createBattle(party, 7, 0);
  for (const unit of [...battle.player.units, ...battle.enemy.units]) {
    Object.assign(unit, { maxHp: 2000, hp: 2000, atk: 40, def: 0, res: 0, critRating: 0, masteryRating: 0,
      block: 0, counter: 0, dodge: 0, thorns: 0, critResist: 0, shield: 0, effectAffixIds: [], statuses: [], spd: 1 });
  }
  const hero = battle.player.units[0]!;
  hero.spd = 999; hero.qi = 100;
  hero.skill = { ...getSkill('skill_hero_strike'), qiCost: 0, multiplier: .1, targetPattern: 'single', applyStatus: [], effects: [] };
  battle.enemy.units[0]!.slot = 2; battle.enemy.units[1]!.slot = 3;
  return battle;
}
function cast(battle: BattleState) {
  const ready = stepBattle(battle, 7, { heroManual: true });
  return stepBattle(ready, 7, { heroManual: true, heroAction: 'skill' });
}
function effects(battle: BattleState, effectList: SkillEffect[], actor: UnitRuntime, targets: UnitRuntime[]) {
  runSkillEffects(effectList, { state: battle, actor, targets, allies: battle.player.units,
    rng: createRng(7), emit: (state, code, payload) => state.events.push({ code, payload, turn: state.turn }),
    grantQi: (_state, unit, amount) => { unit.qi = Math.min(unit.maxQi, unit.qi + amount); },
    attackPower: unit => unit.atk, shieldMasteryMult: () => 1 });
}

test('引泉只在敌盾归零时给正邻本体回气，部分驱散、同回合再次破盾与斜角无效', () => {
  const battle = fixture();
  const [wearer,near,diagonal] = battle.player.units;
  const enemy = battle.enemy.units[0]!;
  wearer!.effectAffixIds=['fx_break_relay','fx_break_relay'];
  near!.qi=10;
  diagonal!.qi=0;
  enemy.shield=30;
  enemy.shieldPurgeFactor=.5;
  effects(battle,[{kind:'purge'}],wearer!,[enemy]);
  assert.equal(near!.qi,10);
  assert.equal(enemy.shield,15);
  enemy.shieldPurgeFactor=1;
  effects(battle,[{kind:'purge'}],wearer!,[enemy]);
  assert.equal(near!.qi,20);
  assert.equal(diagonal!.qi,0);
  assert.equal(procs(battle,'fx_break_relay').length,1);
  enemy.shield=30;
  const restored=JSON.parse(JSON.stringify(battle)) as BattleState;
  const [actor,mate]=restored.player.units;
  const target=restored.enemy.units[0]!;
  effects(restored,[{kind:'purge'}],actor!,[target]);
  assert.equal(mate!.qi,20);
  restored.turn++;
  mate!.qi=mate!.maxQi-3;
  target.shield=30;
  effects(restored,[{kind:'purge'}],actor!,[target]);
  assert.equal(mate!.qi,mate!.maxQi);
  assert.equal(procs(restored,'fx_break_relay').at(-1)?.payload.amount,3);
});

test('截盾只夺同列主动自补的新盾，每场两次，旧盾和掉血均不受影响', () => {
  const battle = fixture();
  const wearer = battle.player.units[0]!, caster = battle.enemy.units[0]!;
  wearer.effectAffixIds = ['fx_shield_intercept', 'fx_shield_intercept'];
  caster.shield = 31;
  const skill = [{ kind: 'self_shield', multiplier: 1 }] satisfies SkillEffect[];
  effects(battle, skill, battle.enemy.units[1]!, []);
  effects(battle, skill, battle.player.units[1]!, []);
  assert.equal(procs(battle, 'fx_shield_intercept').length, 0);
  effects(battle, skill, caster, []);
  assert.equal(wearer.shield, 40);
  assert.equal(caster.shield, 31);
  assert.equal(caster.hp, 2000);
  const restored: BattleState = JSON.parse(JSON.stringify(battle));
  effects(restored, skill, restored.enemy.units[0]!, []);
  effects(restored, skill, restored.enemy.units[0]!, []);
  assert.equal(restored.player.units[0]!.shield, 80);
  assert.equal(restored.enemy.units[0]!.shield, 71);
  assert.deepEqual(procs(restored, 'fx_shield_intercept').map(e => e.payload.amount), [40, 40]);
});

test('正式叠盾由同列最靠前的存活穿戴者截走，同一次不连锁', () => {
  const battle = fixture();
  const [front, back] = battle.player.units;
  const caster = battle.enemy.units[0]!;
  front!.effectAffixIds = back!.effectAffixIds = ['fx_shield_intercept'];
  back!.slot = 8;
  caster.spd = 2000;
  caster.qi = 100;
  caster.skill = { ...getSkill('mob_stack_shield'), aiWeight: 1 };
  const end = stepBattle(battle, 7, { heroManual: false });
  assert.equal(end.enemy.units[0]!.shield, 0);
  assert.equal(end.player.units[0]!.shield, 124);
  assert.equal(end.player.units[1]!.shield, 0);
  assert.equal(procs(end, 'fx_shield_intercept').length, 1);
});

test('blood tide requires two active layers and a skill; actual damage reaches near enemies, not distant enemies', () => {
  const battle = fixture();
  battle.player.units[0]!.effectAffixIds = ['fx_bleed_burst', 'fx_bleed_burst'];
  battle.enemy.units[0]!.statuses = [{ statusId: 'bleed', remaining: 3, layers: 2, value: .03 }];
  const far = { ...battle.enemy.units[1]!, uid: 'far', slot: 9 as const, statuses: [] };
  battle.enemy.units.push(far);
  const result = cast(battle);
  assert.equal(procs(result, 'fx_bleed_burst').length, 1);
  assert.equal(summarizeBattle(result).equipmentProcs.find(p => p.effectId === 'fx_bleed_burst')!.amount,
    procs(result, 'fx_bleed_burst')[0]!.payload.amount);
  assert.ok(result.enemy.units[1]!.hp < 2000);
  assert.equal(result.enemy.units[2]!.hp, 2000);
  assert.ok(!result.enemy.units[0]!.statuses.some(status => status.statusId === 'bleed'));
  for (const layers of [0, 1]) {
    const simple = fixture();
    simple.player.units[0]!.effectAffixIds = ['fx_bleed_burst'];
    simple.enemy.units[0]!.statuses = layers ? [{ statusId: 'bleed', remaining: 3, layers, value: .03 }] : [];
    assert.equal(procs(cast(simple), 'fx_bleed_burst').length, 0);
  }
});

test('blood tide rate limit survives save reload; additional hits do not create an equipment chain', () => {
  const battle = fixture();
  const hero = battle.player.units[0]!;
  hero.effectAffixIds = ['fx_bleed_burst', 'fx_splash'];
  battle.enemy.units[0]!.statuses = [{ statusId: 'bleed', remaining: 3, layers: 3, value: .03 }];
  const result = cast(battle);
  assert.equal(procs(result, 'fx_bleed_burst').length, 1);
  assert.equal(result.enemy.units[0]!.statuses.find(status => status.statusId === 'bleed')?.layers, 1);
  const opened = startBattleSession(createInitialPlayer(7), battle, { id: 'advanced-limit',
    source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(opened.ok);
  const player = checkpointBattleSession(opened.state, result, 'advanced-limit');
  let save: PlayerState | null = null;
  const adapter = { load: () => save, save: (value: PlayerState) => { save = structuredClone(value); }, clear: () => {} };
  persistPlayer(adapter, player);
  const restored = loadOrCreatePlayer(adapter).battleSession!.battle;
  const restoredHero = restored.player.units[0]!;
  restored.enemy.units[0]!.statuses = [{ statusId: 'bleed', remaining: 3, layers: 2, value: .03 }];
  let callbacks = 0;
  onHitTarget(restored, restoredHero, restored.enemy.units[0]!, 5, restored.enemy.units, createRng(7), true, true, () => { callbacks++; return 0; });
  assert.equal(callbacks, 0);
});

test('blood burst extra damage respects shields and lethal saves and does not refund kill gear qi', () => {
  const shielded = fixture();
  shielded.player.units[0]!.effectAffixIds = ['fx_bleed_burst'];
  shielded.enemy.units[0]!.statuses = [{ statusId: 'bleed', remaining: 3, layers: 2, value: .03 }];
  for (const enemy of shielded.enemy.units) enemy.shield = 1000;
  const absorbed = cast(shielded);
  assert.equal(procs(absorbed, 'fx_bleed_burst').length, 1);
  assert.ok(absorbed.enemy.units.every(unit => unit.hp === 2000));
  const lethal = fixture();
  lethal.player.units[0]!.effectAffixIds = ['fx_bleed_burst', 'fx_soul_rip'];
  lethal.player.units[0]!.qi = 20;
  lethal.enemy.units[0]!.hp = 5;
  lethal.enemy.units[0]!.effectAffixIds = ['fx_death_save'];
  lethal.enemy.units[0]!.statuses = [{ statusId: 'bleed', remaining: 3, layers: 2, value: .03 }];
  lethal.enemy.units[1]!.hp = 10;
  const baseline = structuredClone(lethal);
  baseline.player.units[0]!.effectAffixIds = ['fx_soul_rip'];
  const result = cast(lethal), ordinary = cast(baseline);
  assert.equal(result.enemy.units[0]!.hp, 1);
  assert.equal(result.enemy.units[0]!.dead, false);
  assert.equal(result.enemy.units[1]!.dead, true);
  assert.equal(result.player.units[0]!.qi, ordinary.player.units[0]!.qi);
});

test('shield link reacts to real shield depletion, only protects orthogonal living allies and not a dead holder', () => {
  for (const originalShield of [0, 1]) {
    const battle = fixture();
    const hero = battle.player.units[0]!;
    hero.effectAffixIds = ['fx_shield_link', 'fx_shield_link'];
    hero.shield = originalShield; hero.spd = 1;
    const enemy = battle.enemy.units[0]!;
    enemy.spd = 999; enemy.qi = 100; enemy.skill = { ...hero.skill, multiplier: 1 };
    const result = stepBattle(battle, 7);
    assert.equal(procs(result, 'fx_shield_link').length, originalShield);
    assert.equal(result.player.units[1]!.shield, originalShield ? 80 : 0);
    assert.equal(result.player.units[2]!.shield, 0, '斜角不接护盾');
    if (originalShield) {
      const summary = summarizeBattle(result);
      assert.deepEqual(summary.equipmentProcs[0]?.recipients, [result.player.units[1]!.name]);
      assert.equal(summary.equipmentProcs[0]?.amount, 80);
      assert.equal(summary.rows[0]?.shields, 80);
      onShieldBroken(result, result.player.units[0]!, result.enemy.units[0]!, createRng(7));
      assert.equal(result.player.units[1]!.shield, 80);
    }
  }
  const dead = fixture();
  dead.player.units[0]!.effectAffixIds = ['fx_shield_link'];
  dead.player.units[0]!.dead = true; dead.player.units[0]!.hp = 0;
  onShieldBroken(dead, dead.player.units[0]!, dead.enemy.units[0]!, createRng(7));
  assert.equal(procs(dead, 'fx_shield_link').length, 0);
});

test('partial purge does not transfer shields; full purge does', () => {
  const battle = fixture(), hero = battle.player.units[0]!, enemy = battle.enemy.units[0]!;
  hero.effectAffixIds = ['fx_shield_link']; hero.shield = 40; hero.shieldPurgeFactor = .5;
  effects(battle, [{ kind: 'purge' }], enemy, [hero]);
  assert.equal(procs(battle, 'fx_shield_link').length, 0);
  hero.shieldPurgeFactor = 1;
  effects(battle, [{ kind: 'purge' }], enemy, [hero]);
  assert.equal(procs(battle, 'fx_shield_link').length, 1);
});

test('legacy splash notifies shield link only on depletion of a living holder', () => {
  for (const [shield, hp, expected] of [[0, 2000, 0], [1, 2000, 1], [100, 2000, 0], [1, 10, 0]]) {
    const battle = fixture(), actor = battle.player.units[0]!, focus = battle.enemy.units[0]!;
    const holder = battle.enemy.units[1]!;
    holder.effectAffixIds = ['fx_shield_link'];
    holder.shield = shield!; holder.hp = hp!;
    const neighbor = { ...structuredClone(holder), uid: 'splash-neighbor', slot: 6 as const,
      effectAffixIds: [], shield: 0, hp: 2000 };
    battle.enemy.units.push(neighbor);
    actor.effectAffixIds = ['fx_splash'];
    onHitTarget(battle, actor, focus, 100, battle.enemy.units, { ...createRng(7), next: () => 0 }, false, true);
    assert.equal(holder.shield, Math.max(0, shield! - 25));
    assert.equal(procs(battle, 'fx_splash').length, 1);
    assert.equal(procs(battle, 'fx_shield_link').length, expected);
    assert.equal(neighbor.shield, expected ? 80 : 0);
  }
});

test('aoe does not attack a later target killed by blood tide or create corpse lifesteal', () => {
  const battle = fixture(), hero = battle.player.units[0]!;
  hero.effectAffixIds = ['fx_bleed_burst'];
  hero.skill = { ...hero.skill, targetPattern: 'row_front', tags: ['aoe'] };
  hero.hp = 1000; hero.lifesteal = 1;
  battle.enemy.units[0]!.statuses = [{ statusId: 'bleed', remaining: 3, layers: 2, value: .03 }];
  const victim = battle.enemy.units[1]!;
  victim.hp = 10;
  const result = cast(battle);
  const downIndex = result.events.findIndex(event => event.code === 'unit_down' && event.payload.targetUid === victim.uid);
  assert.ok(downIndex >= 0);
  assert.equal(procs(result, 'fx_bleed_burst').length, 1);
  assert.ok(!result.events.slice(downIndex + 1).some(event =>
    ['hit', 'crit', 'block', 'dodge'].includes(event.code) && event.payload.targetUid === victim.uid));
  const actualHits = result.events.filter(event => ['hit', 'crit', 'block'].includes(event.code)
    && event.payload.actorUid === hero.uid);
  assert.equal(result.player.units[0]!.hp, 1000 + actualHits.reduce((sum, event) => sum + Number(event.payload.amount), 0));
});

test('clean flow needs a real friendly cleanse and does not trigger for empty cleanses or hostile purge', () => {
  const battle = fixture(), hero = battle.player.units[0]!, ally = battle.player.units[1]!;
  hero.effectAffixIds = ['fx_cleanse_qi']; ally.qi = 10;
  effects(battle, [{ kind: 'cleanse' }], hero, [ally]);
  assert.equal(ally.qi, 10);
  ally.statuses = [{ statusId: 'bleed', remaining: 2, layers: 1, value: .03 }];
  effects(battle, [{ kind: 'cleanse' }], hero, [ally]);
  assert.equal(ally.qi, 14);
  ally.statuses = [{ statusId: 'bleed', remaining: 2, layers: 1, value: .03 }];
  effects(battle, [{ kind: 'cleanse' }], hero, [ally]);
  assert.equal(ally.qi, 14);
  assert.equal(procs(battle, 'fx_cleanse_qi').length, 1);
  const hostile = fixture(), attacker = hostile.player.units[0]!, enemy = hostile.enemy.units[0]!;
  attacker.effectAffixIds = ['fx_cleanse_qi']; enemy.qi = 10;
  enemy.statuses = [{ statusId: 'mark_prey', remaining: 2, value: 1.2 }];
  effects(hostile, [{ kind: 'purge' }], attacker, [enemy]);
  assert.equal(procs(hostile, 'fx_cleanse_qi').length, 0);
  hostile.player.units[1]!.statuses = [{ statusId: 'bleed', remaining: 2, value: .03 }];
  effects(hostile, [{ kind: 'transfer_debuff' }], attacker, [enemy]);
  assert.equal(procs(hostile, 'fx_cleanse_qi').length, 0);
});

test('healing cleanse can activate clean flow without relying on gear order, qi still caps', () => {
  const battle = fixture(), hero = battle.player.units[0]!, ally = battle.player.units[1]!;
  hero.effectAffixIds = ['fx_cleanse_qi', 'fx_heal_cleanse'];
  ally.qi = 99; ally.statuses = [{ statusId: 'bleed', remaining: 2, layers: 1, value: .03 }];
  onHealApplied(battle, hero, ally, { ...createRng(7), next: () => 0 });
  assert.equal(ally.qi, 100);
  assert.equal(procs(battle, 'fx_cleanse_qi').length, 1);
  assert.equal(summarizeBattle(battle).equipmentProcs.find(p => p.effectId === 'fx_cleanse_qi')!.amount, 1);
});

test('advanced source profiles preserve basic tiers and exact per-item totals', () => {
  const baseHard = sourceSignatureDropProfile('gear_wall_hard').filter(def => !def.hardExclusive);
  assert.deepEqual(baseHard, sourceSignatureDropProfile('gear_break_wall'));
  assert.deepEqual(sourceSignatureDropProfile('gear_wall_hard').filter(def => def.hardExclusive).map(def => [def.id, def.chance]),
    [['hard_wall_slow', .10]]);
  assert.deepEqual(sourceSignatureDropProfile('gear_wall_hell').map(def => def.chance), [.04, .04, .08]);
  assert.equal(sourceSignatureDropProfile('gear_chaos_hell')[0]!.chance, .08);
  assert.equal(sourceSignatureDropProfile('gear_warden_rift').length, 3);
  for (const def of sourceSignatureDropProfile('gear_warden_rift')) assert.equal(def.chance, .04);
});

test('advanced effects only come from their source pools, not generic generation, low forge or reforge', () => {
  const advancedIds = new Set(ADVANCED_SIGNATURE_GEAR.map(def => def.effectId));
  for (let i = 0; i < 1000; i++) {
    assert.ok(!advancedIds.has(generateEquipment(createRng(i), undefined, { rarity: 'legendary', itemLevel: 100 }).effectAffixId ?? ''));
    assert.ok(!advancedIds.has(generateSourceDrop('gear_wall_hard', createRng(i), { itemLevel: 20 }).effectAffixId ?? ''));
  }
  const state = createInitialPlayer(7);
  state.equipmentFragments = 100; state.enhanceStones = 100; state.gold = 10000;
  assert.equal(forgeSourceEquipment(state, 'gear_break_wall', 'chest', { signatureId: 'shield_link' }).ok, false);
  let example;
  for (let i = 0; i < 200; i++) {
    const item = generateSourceDrop('gear_wall_hell', createRng(i), { itemLevel: 20 });
    if (item.effectAffixId === 'fx_shield_link') { example = item; break; }
  }
  assert.ok(example);
  state.inventory = [example];
  const before = structuredClone(state);
  assert.equal(canReforgeT3(state, example.id).ok, false);
  assert.equal(reforgeT3(state, example.id).ok, false);
  assert.deepEqual(state, before);
});
