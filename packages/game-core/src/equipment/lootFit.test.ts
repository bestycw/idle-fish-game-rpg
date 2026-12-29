import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateEquipment } from './generate.js';
import { RARE_AFFIX_DEFS } from './catalog/rares.js';
import { getRandomAffixDef } from './catalog/randomAffixes.js';
import { createRng } from '../shared/rng.js';
import { emptyBonuses } from './bonuses.js';
import { characterPower, powerFromBonuses } from './power.js';
import { autoEquipBest } from './equipment.js';
import { createInitialPlayer } from '../save/player.js';
import type { Equipment } from '../shared/types.js';
import { equipmentFitPreview } from './fitPreview.js';
import { deriveGrowthStats, getProgress } from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import { sumEquipmentBonuses } from './bonuses.js';
import { equipItem } from './equipment.js';
import { createUnitFromTemplate } from '../character/factory.js';
import { pickWeightedAffix } from './roll.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle } from '../combat/combat.js';
import { onCritHit } from '../combat/effectAffixRuntime.js';

function item(id: string, slot: Equipment['slot'], patch: Partial<Equipment> = {}): Equipment {
  return { id, slot, name: id, rarity: 'epic', itemLevel: 1, baseStats: {}, affixes: [], enhanceLevel: 0, socketCount: 0, ...patch };
}

test('rare weights change actual generation and zero-weight open stats are never selected', () => {
  const fortune = RARE_AFFIX_DEFS.find(def => def.stat === 'fortuneRating')!;
  const speed = getRandomAffixDef('spd')!;
  const priorFortune = fortune.weight, priorSpeed = speed.weight;
  const sample = () => Array.from({ length: 1000 }, (_, index) =>
    generateEquipment(createRng(index + 17000), 'weapon', { rarity: 'legendary', itemLevel: 80, setIdChance: 0 }));
  try {
    const original = sample();
    fortune.weight = 999;
    speed.weight = 0;
    const weighted = sample();
    assert.notEqual(JSON.stringify(weighted.map(row => row.rareAffixes)), JSON.stringify(original.map(row => row.rareAffixes)));
    assert.ok(weighted.flatMap(row => row.rareAffixes ?? []).filter(row => row.stat === 'fortuneRating').length > 300);
    assert.equal(weighted.flatMap(row => row.affixes).filter(row => row.stat === 'spd').length, 0);
  } finally {
    fortune.weight = priorFortune;
    speed.weight = priorSpeed;
  }
});

test('ratings and capped combat attributes add no reference score after saturation', () => {
  const score = (patch: Partial<ReturnType<typeof emptyBonuses>>) => powerFromBonuses({ ...emptyBonuses(), ...patch }, []);
  assert.equal(score({ masteryRating: 50 }), score({ masteryRating: 100 }));
  assert.equal(score({ penRating: 80 }), score({ penRating: 160 }));
  assert.equal(score({ lifesteal: .12 }), score({ lifesteal: .5 }));
  assert.ok(score({ atk: 5 }) < score({ atk: 10 }));
});

test('duplicate combat effects and incoming conditions do not stack reference score', () => {
  const one = item('one', 'chest', { effectAffixId: 'fx_start_shield',
    conditions: [{ defId: 'dmg_taken_reduce', name: '减伤', value: .08, min: .04, max: .08 }] });
  const two = item('two', 'head', { effectAffixId: 'fx_start_shield',
    conditions: [{ defId: 'dmg_taken_reduce', name: '减伤', value: .04, min: .04, max: .08 }] });
  assert.equal(powerFromBonuses(emptyBonuses(), [one]), powerFromBonuses(emptyBonuses(), [one, two]));
});

test('auto equip compares the whole character and ignores already saturated mastery gains', () => {
  const state = createInitialPlayer(7);
  state.inventory = [
    item('mastery-body', 'chest', { affixes: [{ defId: 'masteryRating', name: '精通', stat: 'masteryRating', value: 100 }] }),
    item('attack', 'weapon', { baseStats: { atk: 5 } }),
    item('more-mastery', 'weapon', { affixes: [{ defId: 'masteryRating', name: '精通', stat: 'masteryRating', value: 20 }] }),
  ];
  state.characterEquip = { hero: { chest: 'mastery-body', weapon: 'attack' } };
  const before = structuredClone(state);
  const result = autoEquipBest(state, 'hero');
  assert.equal(result.state.characterEquip!.hero!.weapon, 'attack');
  assert.deepEqual(state, before);
});

test('safe auto equip preserves active unique effects and set thresholds, manual decisions remain possible', () => {
  const state = createInitialPlayer(7);
  state.inventory = [
    item('signature', 'weapon', { effectAffixId: 'fx_shield_qi', baseStats: { atk: 1 } }),
    item('plain', 'weapon', { baseStats: { atk: 100 } }),
    item('set-head', 'head', { setId: 'set_tiebi' }),
    item('set-chest', 'chest', { setId: 'set_tiebi' }),
    item('plain-head', 'head', { baseStats: { atk: 100 } }),
  ];
  state.characterEquip = { hero: { weapon: 'signature', head: 'set-head', chest: 'set-chest' } };
  const result = autoEquipBest(state, 'hero');
  assert.equal(result.state.characterEquip!.hero!.weapon, 'signature');
  assert.equal(result.state.characterEquip!.hero!.head, 'set-head');
  assert.equal(characterPower(result.state, 'hero'), characterPower(state, 'hero'));
});

test('auto equip does not steal from others or alter invalid/unowned characters', () => {
  const state = createInitialPlayer(7);
  state.inventory = [item('taken', 'weapon', { baseStats: { atk: 100 } })];
  state.characterEquip = { [state.starterCompanionId!]: { weapon: 'taken' } };
  assert.equal(autoEquipBest(state, 'hero').changed, 0);
  assert.equal(autoEquipBest(state, 'missing').state, state);
});

test('fit preview matches actual equip, labels saturation and never consumes assets or runtime uids', () => {
  const state = createInitialPlayer(7);
  state.inventory = [
    item('body', 'chest', { affixes: [{ defId: 'masteryRating', name: '精通', stat: 'masteryRating', value: 100 }] }),
    item('old', 'weapon', { baseStats: { atk: 5 } }),
    item('new', 'weapon', { affixes: [{ defId: 'masteryRating', name: '精通', stat: 'masteryRating', value: 20 }] }),
  ];
  state.characterEquip = { hero: { chest: 'body', weapon: 'old' } };
  const before = structuredClone(state);
  const first = createUnitFromTemplate(getTemplate('hero')!, 2);
  const preview = equipmentFitPreview(state, 'hero', 'new')!;
  const last = createUnitFromTemplate(getTemplate('hero')!, 2);
  assert.equal(Number(last.uid.split('_').at(-1)), Number(first.uid.split('_').at(-1)) + 1);
  assert.ok(preview.rows.find(row => row.key === 'masteryRating')!.wastedGain);
  assert.ok(preview.powerDelta < 0);
  const equipped = equipItem(state, 'new', 'hero');
  assert.equal(preview.powerDelta, characterPower(equipped, 'hero') - characterPower(state, 'hero'));
  const attack = preview.rows.find(row => row.key === 'atk')!;
  const growth = deriveGrowthStats(getTemplate('hero')!, getProgress(equipped, 'hero'));
  assert.equal(attack.effectiveAfter, growth.atk + sumEquipmentBonuses(equipped, 'hero').atk);
  assert.deepEqual(state, before);
});

test('fit preview reports real set losses and same-name effects do not create a new tool', () => {
  const state = createInitialPlayer(7);
  state.inventory = [
    item('set-head', 'head', { setId: 'set_tiebi', effectAffixId: 'fx_start_shield' }),
    item('set-chest', 'chest', { setId: 'set_tiebi' }),
    item('new-chest', 'chest', { effectAffixId: 'fx_start_shield', baseStats: { atk: 10 } }),
  ];
  state.characterEquip = { hero: { head: 'set-head', chest: 'set-chest' } };
  const preview = equipmentFitPreview(state, 'hero', 'new-chest')!;
  assert.equal(preview.lostSets.length, 1);
  assert.equal(preview.gainedEffects.length, 0);
  assert.ok(preview.notes.some(note => note.includes('不会按件数重复触发')));
  assert.equal(preview.safeReferenceUpgrade, false);
});

test('fit preview uses role-specific explanation and blocks unavailable equipment without invented stats', () => {
  const state = createInitialPlayer(7);
  state.inventory = [item('new', 'weapon', { baseStats: { atk: 10 } }), item('locked', 'weapon', { itemLevel: 100 })];
  state.roster.huatuo = { ...getProgress(state, 'huatuo'), owned: true };
  assert.match(equipmentFitPreview(state, 'huatuo', 'new')!.roleHint, /治疗/);
  assert.match(equipmentFitPreview(state, 'hero', 'locked')!.blocked, /方可穿戴/);
  assert.equal(equipmentFitPreview(state, 'hero', 'locked')!.rows.length, 0);
  state.characterEquip = { huatuo: { weapon: 'new' } };
  assert.match(equipmentFitPreview(state, 'hero', 'new')!.blocked, /已穿戴/);
  assert.equal(equipmentFitPreview(state, 'hero', 'gone'), null);
});

test('weighted picker rejects invalid weights, returns empty without drawing and handles huge finite weights', () => {
  const def = getRandomAffixDef('spd')!;
  let draws = 0;
  const rng = { ...createRng(7), next: () => { draws++; return .4; } };
  assert.equal(pickWeightedAffix(rng, [0, -1, NaN, Infinity].map(weight => ({ ...def, weight }))), undefined);
  assert.equal(draws, 0);
  assert.ok(pickWeightedAffix(rng, [{ ...def, weight: 1e308 }, { ...def, id: 'second', weight: 1e308 }]));
});

test('actual combat executes a duplicated shield and bleed effect only once per hook', () => {
  const state = createInitialPlayer(7);
  state.inventory = [item('head', 'head', { effectAffixId: 'fx_start_shield' }), item('chest', 'chest', { effectAffixId: 'fx_start_shield' })];
  state.characterEquip = { hero: { head: 'head', chest: 'chest' } };
  const battle = createBattle(buildPlayerParty(state), 7, 0);
  const hero = battle.player.units.find(unit => unit.templateId === 'hero')!;
  assert.equal(hero.shield, Math.floor(hero.maxHp * .08));
  assert.equal(battle.events.filter(event => event.code === 'equipment_proc' && event.payload.actorUid === hero.uid && event.payload.effectId === 'fx_start_shield').length, 1);
  hero.effectAffixIds = ['fx_crit_bleed', 'fx_crit_bleed'];
  const target = battle.enemy.units[0]!;
  onCritHit(battle, hero, target, createRng(7));
  assert.equal(target.statuses.find(status => status.statusId === 'bleed')?.layers, 1);
});
