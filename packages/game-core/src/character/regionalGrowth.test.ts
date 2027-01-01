import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { normalizeWorldProgress } from '../chapter/world.js';
import { getGearDungeon } from '../dungeon/gearDungeons.js';
import { getProgress, deriveGrowthStats } from './growth.js';
import { displayStat } from '../shared/statScale.js';
import { trainRecruit, previewRecruitTraining } from './recruitTraining.js';
import { getTemplate } from './templates.js';
import { createUnitFromTemplate } from './factory.js';
import { regionalGearRoute, regionalGrowthPlan, recruitCatchUpAction } from './regionalGrowth.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle } from '../combat/combat.js';
import { battleRecovery } from './battleRecovery.js';
import { climbTower } from '../dungeon/tower.js';

function prepared() {
  const state = createInitialPlayer(7);
  state.chapterCleared = 2;
  state.worldProgress = normalizeWorldProgress(undefined, state);
  state.roster.hero = { ...getProgress(state, 'hero'), level: 120, breakthroughTier: 1 };
  state.roster.huatuo = { ...getProgress(state, 'huatuo'), owned: true, level: 120, breakthroughTier: 0 };
  state.formation = { hero: 2, huatuo: 8 };
  state.currencies.xiuwei = 500;
  return state;
}

test('selected region uses its available normal source, not the newest unlocked difficulty', () => {
  const state = prepared();
  assert.equal(regionalGearRoute(state, 1)?.dungeonId, 'gear_break_wall');
  assert.equal(regionalGearRoute(state, 2)?.dungeonId, 'gear_raider_trail');
  assert.equal(regionalGearRoute(state, 3)?.dungeonId, 'gear_arrow_lane');
  state.chapterCleared = 10;
  state.worldProgress = normalizeWorldProgress(undefined, state);
  for (const order of [1, 2, 3, 4, 10]) {
    const source = regionalGearRoute(state, order)!;
    assert.equal(getGearDungeon(source.dungeonId!)!.tier, 'normal');
  }
  assert.equal(regionalGearRoute(state, 2)?.dungeonId, 'gear_raider_trail', '旧完结档回访不推荐地狱');
});

test('locked or invalid regions have no actionable growth route', () => {
  const state = createInitialPlayer(7);
  for (const order of [0, 2, 11, NaN, 1.5]) {
    assert.equal(regionalGearRoute(state, order), null);
    assert.equal(regionalGrowthPlan(state, order), null);
  }
});

test('catch-up action reports actual paid training level and stats without mutating or creating runtime uids', () => {
  const state = prepared(), before = structuredClone(state);
  const uid = createUnitFromTemplate(getTemplate('hero')!, 2);
  const action = recruitCatchUpAction(state, 'huatuo')!;
  const actual = trainRecruit(state, 'huatuo');
  assert.ok(actual.ok);
  assert.equal(action.cost, previewRecruitTraining(state, 'huatuo').cost);
  const prior = deriveGrowthStats(getTemplate('huatuo')!, getProgress(state, 'huatuo'));
  const after = deriveGrowthStats(getTemplate('huatuo')!, getProgress(actual.state, 'huatuo'));
  assert.ok(action.detail.includes(`攻击 +${displayStat(after.atk) - displayStat(prior.atk)}`));
  assert.ok(action.detail.includes(`生命 +${displayStat(after.maxHp) - displayStat(prior.maxHp)}`));
  assert.ok(action.detail.includes(`道脉共鸣 Lv${getProgress(actual.state, 'huatuo').level}`));
  assert.equal(regionalGrowthPlan(state, 3)!.growth?.targetId, 'huatuo');
  assert.deepEqual(state, before);
  const next = createUnitFromTemplate(getTemplate('hero')!, 2);
  assert.equal(Number(next.uid.split('_').at(-1)), Number(uid.uid.split('_').at(-1)) + 1);
});

test('hero, unowned, near-level and unaffordable partners do not claim available catch-up', () => {
  const state = prepared();
  assert.equal(recruitCatchUpAction(state, 'hero'), null);
  assert.equal(recruitCatchUpAction(state, 'missing'), null);
  state.currencies.xiuwei = 0;
  assert.equal(recruitCatchUpAction(state, 'huatuo'), null);
  state.currencies.xiuwei = 500;
  state.roster.huatuo = { ...getProgress(state, 'huatuo'), breakthroughTier: 1 };
  assert.equal(recruitCatchUpAction(state, 'huatuo'), null);
});

test('level cap does not hide affordable cultivation catch-up when the hero is at least two ranks ahead', () => {
  const state = prepared();
  state.roster.hero = { ...getProgress(state, 'hero'), level: 120, breakthroughTier: 1, cultivationNodes: 3 };
  state.roster.huatuo = { ...getProgress(state, 'huatuo'), level: 120, breakthroughTier: 0, cultivationNodes: 10 };
  state.currencies.xiuwei = 1000;
  const actual = trainRecruit(state, 'huatuo'); assert.ok(actual.ok);
  const action = recruitCatchUpAction(state, 'huatuo');
  assert.ok(action);
  assert.equal(action.cost, state.currencies.xiuwei - actual.state.currencies.xiuwei);
  assert.equal(getProgress(actual.state, 'huatuo').level, 120);
  assert.equal(getProgress(actual.state, 'huatuo').breakthroughTier, 1);
  assert.ok(action.detail.includes('修炼'), '层数收益不能伪装成升级');
});

test('defeat prioritizes a significantly lagging first-down partner and sends players to the selected regional source', () => {
  const state = prepared();
  const battle = createBattle(buildPlayerParty(state), 7, 0);
  battle.status = 'lost';
  const healer = battle.player.units.find(unit => unit.templateId === 'huatuo')!;
  battle.events.push({ code: 'unit_down', turn: 2, payload: { target: healer.name, targetUid: healer.uid } });
  const action = battleRecovery(state, battle)!.actions[0]!;
  assert.equal(action.targetId, 'huatuo');
  assert.match(action.title, /追赶/);
  assert.equal(battleRecovery(state, battle)!.gearRoute?.dungeonId, 'gear_arrow_lane');
});

test('an affordable hero upgrade does not hide another deployed partners available catch-up', () => {
  const state = prepared(), battle = createBattle(buildPlayerParty(state), 7, 0);
  battle.status = 'lost';
  const hero = battle.player.units.find(unit => unit.templateId === 'hero')!;
  battle.events.push({ code: 'unit_down', turn: 2, payload: { target: hero.name, targetUid: hero.uid } });
  const recovery = battleRecovery(state, battle)!;
  assert.equal(recovery.firstDown?.uid, hero.uid, '退场事实不能被推荐伙伴覆盖');
  assert.equal(recovery.actions[0]!.targetId, 'huatuo');
  assert.match(recovery.actions[0]!.title, /追赶/);
});

test('tower growth route matches equipment-adjusted actual rewards and resource shortage', () => {
  const state = prepared();
  state.stamina = 0; state.staminaUpdatedAt = Date.now();
  state.inventory.push({ id: 'tower-growth', name: '塔修测试', slot: 'head', rarity: 'uncommon',
    itemLevel: 1, baseStats: {}, affixes: [], enhanceLevel: 0, socketCount: 0, effectAffixId: 'fx_tower_xp' });
  state.characterEquip = { ...state.characterEquip, hero: { ...state.characterEquip?.hero, head: 'tower-growth' } };
  const actual = climbTower(state);
  const plan = regionalGrowthPlan(state, 3)!;
  assert.ok(plan.tower!.detail.includes(`修为 +${actual.gainedXiuwei}`));
  assert.match(plan.tower!.detail, /体力不足（0\/5）/);
  assert.match(plan.gear!.detail, /体力不足（0\/10）/);
});

test('available bench is only a viewing option, never auto-deployed or an asserted winning team', () => {
  const state = prepared();
  state.formation = { hero: 2 };
  state.currencies.xiuwei = 0;
  const before = structuredClone(state);
  const plan = regionalGrowthPlan(state, 3)!;
  assert.equal(plan.growth?.button, '查看伙伴');
  assert.equal(plan.growth?.targetId, 'huatuo');
  assert.ok(!JSON.stringify(plan).includes('必过'));
  assert.deepEqual(state, before);
});

test('fourth-region preparation offers normal anti-shield accumulation and a separate optional early hard route', () => {
  const state = prepared();
  state.chapterCleared = 3;
  state.worldProgress = normalizeWorldProgress(undefined, state);
  const before = structuredClone(state), plan = regionalGrowthPlan(state, 4)!;
  assert.equal(plan.gear?.dungeonId, 'gear_shield_vault');
  assert.equal(plan.hard?.dungeonId, 'gear_wall_hard');
  assert.equal(plan.hard?.cost, 11);
  assert.match(plan.hard!.detail, /装等 19.*需炼气/);
  assert.match(plan.hard!.detail, /不是必经/);
  assert.equal(regionalGrowthPlan(state, 3)!.hard, null);
  assert.deepEqual(state, before);
});
