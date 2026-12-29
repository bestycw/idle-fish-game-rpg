/** 同属性、同种子机制对照；条件夹具不是自然开荒或玩家胜率。 */
import { createBattle, stepBattle, createUnitFromTemplate, getTemplate, getSkill, generateSourceDrop, createRng, sourceSignatureDropProfile } from '../index.js';
import type { BattleState, GridSlot } from '../shared/types.js';

function base(slots: GridSlot[]) {
  const battle = createBattle(slots.map((slot, index) => createUnitFromTemplate(getTemplate(index ? 'huatuo' : 'hero')!, slot)), 7, 0);
  for (const unit of [...battle.player.units, ...battle.enemy.units]) {
    Object.assign(unit, { maxHp: 2000, hp: 2000, atk: 70, def: 0, res: 0, critRating: 0, masteryRating: 0,
      block: 0, counter: 0, dodge: 0, thorns: 0, critResist: 0, shield: 0, statuses: [], effectAffixIds: [], role: 'flex', spd: 1 });
    unit.skill = { ...getSkill('skill_hero_strike'), qiCost: 0, aiWeight: 1, targetPattern: 'single', multiplier: 1, applyStatus: [], effects: [] };
  }
  return battle;
}
function runWindow(battle: BattleState, turns: number) {
  let state = battle;
  for (let step = 0; step < 200 && state.status === 'ongoing' && state.turn <= turns; step++) state = stepBattle(state, 7);
  return {
    status: state.status,
    enemyHp: state.enemy.units.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0),
    partyHp: state.player.units.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0),
    skills: state.player.units.map(unit => ({ name: unit.name, casts: unit.skillCastCount ?? 0, qi: unit.qi, shield: unit.shield })),
    procs: state.events.filter(event => event.code === 'equipment_proc').map(event => ({ name: event.payload.effectName, actor: event.payload.actor, amount: event.payload.amount })),
  };
}
function pair(battle: BattleState, holder: number, effect: string, turns: number) {
  const ordinary = structuredClone(battle), advanced = structuredClone(battle);
  advanced.player.units[holder]!.effectAffixIds = [effect];
  return { ordinary: runWindow(ordinary, turns), advanced: runWindow(advanced, turns) };
}

export function advancedGearFeelReport() {
  const cases = [];
  for (const clustered of [true, false]) {
    const battle = base([5]);
    battle.player.units[0]!.spd = 10;
    battle.player.units[0]!.qi = 100;
    const model = battle.enemy.units[0]!;
    battle.enemy.units = (clustered ? [5, 2, 4, 6, 8] : [5]).map(slot => ({
      ...structuredClone(model), uid: `feel-enemy-${slot}`, slot: slot as GridSlot, maxHp: 600, hp: 600, atk: 0,
    }));
    battle.enemy.units[0]!.statuses = [{ statusId: 'bleed', remaining: 3, layers: 2, value: .03 }];
    cases.push({ 场景: clustered ? '流血目标与四个近邻' : '孤立流血目标', 窗口回合: 6, ...pair(battle, 0, 'fx_bleed_burst', 6) });
  }
  for (const shield of [40, 0]) {
    const battle = base([5, 8, 9]);
    for (const unit of battle.player.units) { unit.atk = 10; unit.skill.qiCost = 999; }
    battle.player.units[0]!.shield = shield;
    battle.enemy.units = [battle.enemy.units[0]!];
    Object.assign(battle.enemy.units[0]!, { slot: 5, maxHp: 20000, hp: 20000, atk: 50, spd: 50 });
    battle.enemy.units[0]!.skill = { ...battle.enemy.units[0]!.skill, targetPattern: 'col_focus' };
    cases.push({ 场景: shield ? '同列攻击击破原始护盾' : '没有原始护盾的同列攻击', 窗口回合: 6, ...pair(battle, 0, 'fx_shield_link', 6) });
  }
  for (const negative of [true, false]) {
    const battle = base([2, 8]);
    const hero = battle.player.units[0]!, healer = battle.player.units[1]!;
    hero.hp = 1000; hero.qi = 52; hero.spd = 10; hero.skill = { ...hero.skill, qiCost: 60, multiplier: 2 };
    healer.spd = 20; healer.role = 'st_heal'; healer.skill = { ...getSkill('skill_huatuo_qingnang'),
      qiCost: 0, aiWeight: 1, multiplier: .1, targetPattern: 'single', tags: ['heal'], applyStatus: [], effects: [{ kind: 'cleanse' }] };
    if (negative) hero.statuses = [{ statusId: 'bleed', remaining: 3, layers: 1, value: .03 }];
    battle.enemy.units = [battle.enemy.units[0]!];
    Object.assign(battle.enemy.units[0]!, { maxHp: 20000, hp: 20000, atk: 0 });
    cases.push({ 场景: negative ? '治疗先净化，输出接近技能气门槛' : '同样治疗但没有负面', 窗口回合: 1, ...pair(battle, 1, 'fx_cleanse_qi', 1) });
  }
  const drops = [];
  for (const id of ['gear_wall_hell', 'gear_chaos_hell', 'gear_warden_rift']) {
    const profile = sourceSignatureDropProfile(id), counts = new Map(profile.map(def => [def.name, 0]));
    for (let index = 0; index < 5000; index++) {
      const item = generateSourceDrop(id, createRng(17000 + index), { itemLevel: 40 });
      if (counts.has(item.name)) counts.set(item.name, counts.get(item.name)! + 1);
    }
    drops.push({ 来源: id, 件数: 5000, 装备: profile.map(def => ({ 名称: def.name, 理论每件概率: def.chance,
      实际件数: counts.get(def.name), 实际比例: counts.get(def.name)! / 5000 })) });
  }
  return { 说明: '同属性、同种子、固定条件的实际战斗窗口，不是自然开荒、掉率承诺或玩家胜率；低收益与不触发场景保留。普通配装只移除新增器纹，其他输入完全相同。',
    对照: cases, 掉落采样: drops };
}

if (process.argv[1]?.endsWith('/advancedGearFeel.js')) console.log(JSON.stringify(advancedGearFeelReport(), null, 2));
