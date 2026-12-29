import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { buildPlayerParty } from './formation.js';
import { createBattle } from '../combat/combat.js';
import { formationPressure, formationTacticalHints, shieldTacticalHint } from './tacticalHints.js';
import { getSkill } from '../character/skills.js';
import { hostileSkillTargets } from '../combat/targeting.js';
import { createRng } from '../shared/rng.js';

test('预览按出招范围计算，影子能占位但不算本体；换位立即重算',()=>{
  const b=createBattle(buildPlayerParty(createInitialPlayer(7)),7,0);
  const [hero,other]=b.player.units;
  const foe=b.enemy.units[0]!;
  b.enemy.units=[foe];
  hero!.slot=2;other!.slot=8;foe.slot=5;
  const shade={...hero!,uid:'shade',shadeOf:hero!.uid,slot:5 as const,hp:1};
  b.player.units.push(shade);
  foe.skill=getSkill('mob_star');
  assert.deepEqual(formationPressure(b)?.slots,[2,8]);
  other!.slot=3;
  assert.deepEqual(formationPressure(b)?.slots,[2]);
  foe.skill=getSkill('mob_reap');
  other!.hp=20;
  assert.deepEqual(formationPressure(b)?.slots,[]);
  assert.equal(hostileSkillTargets(foe,foe.skill,b.player.units,createRng(1)).focus,other);
  other!.slot=8;
  const before=structuredClone(b);
  assert.deepEqual(formationPressure(b)?.slots,[2,8]);
  assert.deepEqual(b,before);
});

test('column and row hints follow actual enemy patterns and occupied slots', () => {
  const battle = createBattle(buildPlayerParty(createInitialPlayer(7)), 7, 0);
  battle.enemy.units[0]!.skill = { ...battle.enemy.units[0]!.skill, tags: ['damage'], targetPattern: 'col_focus' };
  battle.player.units[0]!.slot = 1;
  battle.player.units[1]!.slot = 4;
  assert.ok(formationTacticalHints(battle).some(hint => hint.includes('贯穿列')));
  battle.player.units[1]!.slot = 8;
  assert.ok(!formationTacticalHints(battle).some(hint => hint.includes('贯穿列')));
  battle.player.units[1]!.slot = 2;
  battle.enemy.units[0]!.skill.targetPattern = 'row_front';
  assert.ok(formationTacticalHints(battle).some(hint => hint.includes('横排')));
  assert.ok(formationTacticalHints(battle).length <= 2);
});

test('叠盾战前提示区分技能驱散、器纹驱散和对盾增伤，并读取当前气值', () => {
  const battle = createBattle(buildPlayerParty(createInitialPlayer(7)), 7, 0);
  const hero = battle.player.units[0]!;
  hero.skill = { ...hero.skill, name: '破妄斩', qiCost: 50, effects: [{ kind: 'purge' }] };
  hero.qi = 20;
  hero.effectAffixIds = ['fx_purge_hit'];
  battle.enemy.units = battle.enemy.units.slice(0, 2).map((unit, index) => ({
    ...unit,
    rank: index === 0 ? 'boss' : 'normal',
    shield: 80,
    shieldPurgeFactor: index === 0 ? 0.2 : 0.22,
    skill: { ...unit.skill, applyStatus: [{ statusId: 'shield', duration: 99, value: 1 }] },
  }));

  const hint = shieldTacticalHint(battle)!;
  assert.match(hint, /叠盾敌人 2 名/);
  assert.match(hint, /破妄斩可驱散（需蓄气）/);
  assert.match(hint, /破灵器纹（每人每回合最多一次）/);
  assert.match(hint, /首领在/);
  assert.doesNotMatch(hint, /可将输出对位/);
  battle.enemy.units[0]!.skill = { ...getSkill('mob_stack_shield'), qiCost: 75 };
  assert.match(shieldTacticalHint(battle)!, /75 气补盾/);
});

test('没有叠盾敌人的战前不显示破盾提示', () => {
  const battle = createBattle(buildPlayerParty(createInitialPlayer(7)), 7, 0);
  assert.equal(shieldTacticalHint(battle), undefined);
});
