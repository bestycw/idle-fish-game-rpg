import assert from 'node:assert/strict';
import { test } from 'node:test';
import { battleRecovery } from './battleRecovery.js';
import { createInitialPlayer } from '../save/player.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { previewCultivationStep } from './cultivationPreview.js';
import { createUnitFromTemplate } from './factory.js';
import { getTemplate } from './templates.js';
import { levelUpWithExpPills } from '../reward/expPills.js';
import { getProgress } from './growth.js';
import { climbTower } from '../dungeon/tower.js';
import { tItem } from '../items/locale.js';
import { resolveWorldPreset } from '../items/registry.js';
import { grantStarterEquipmentKit } from '../equipment/starterKit.js';

function fixture() {
  const player = createInitialPlayer(7);
  const battle = { ...createBattle(buildPlayerParty(player), 7, 10), status: 'lost' as const };
  const first = battle.player.units[0]!;
  battle.events = [{ code: 'unit_down', turn: 3, payload: { target: first.name, targetUid: first.uid } }];
  return { player, battle, first };
}

test('recovery is read-only, uses exact death attribution and real cultivation cost/deltas', () => {
  const { player, battle, first } = fixture();
  const before = structuredClone({ player, battle });
  const uidBefore = createUnitFromTemplate(getTemplate('hero')!, 2);
  const summary = battleRecovery(player, battle)!;
  const uidAfter = createUnitFromTemplate(getTemplate('hero')!, 2);
  assert.equal(Number(uidAfter.uid.split('_').at(-1)), Number(uidBefore.uid.split('_').at(-1)) + 1);
  assert.deepEqual({ player, battle }, before);
  assert.equal(summary.firstDown?.uid, first.uid);
  assert.match(summary.fact, /第3回合/);
  const action = summary.actions.find(action => action.kind === 'character')!;
  assert.equal(action.targetId, first.templateId);
  assert.equal(action.cost, previewCultivationStep(player, first.templateId).cost);
  assert.match(action.detail, /攻击.*生命/);
  assert.ok(summary.actions.some(action => action.kind === 'formation'));
  assert.ok(summary.actions.length <= 3);
  assert.equal(summary.gearRoute?.kind, 'gear');
});

test('多人退场未施放技能先看布阵，缺少施放记录不当作零次', () => {
  const {player, battle} = fixture();
  for (const unit of battle.player.units) Object.assign(unit, {dead:true, hp:0, skillCastCount:0});
  const recovery = battleRecovery(player, battle)!;
  assert.equal(recovery.actions[0]?.kind, 'formation');
  assert.match(recovery.fact, /未放出技能/);
  for (const unit of battle.player.units) delete unit.skillCastCount;
  assert.doesNotMatch(battleRecovery(player, battle)!.fact, /未放出技能/);
});

test('empty resources route to tower with actual cost and shortage, never advertise an available upgrade or empty pull', () => {
  const { player, battle } = fixture();
  player.currencies.xiuwei = 0;
  player.currencies.ticket = 0;
  player.materials = {};
  player.stamina = 0;
  player.staminaUpdatedAt = Date.now();
  const summary = battleRecovery(player, battle)!;
  assert.ok(!summary.actions.some(action => action.kind === 'character' || action.kind === 'gacha'));
  assert.match(summary.actions.find(action => action.kind === 'tower')!.detail, /体力不足（0\/5）/);
  assert.match(summary.gearRoute!.detail, /体力不足（0\/10）/);
});

test('available tickets give a usable recruit route without promising a specific character or victory', () => {
  const { player, battle } = fixture();
  player.currencies.ticket = 2;
  const summary = battleRecovery(player, battle)!;
  assert.match(summary.actions.find(action => action.kind === 'gacha')!.detail, /2张/);
  assert.ok(!JSON.stringify(summary).includes('必过'));
});

test('pill upgrade action reports actual level rather than a claimed level when pills cannot cover it', () => {
  const { player, battle } = fixture();
  player.currencies.xiuwei = 0;
  player.materials = { exp_pill_2: 1 };
  const summary = battleRecovery(player, battle)!;
  const action = summary.actions.find(action => action.kind === 'character')!;
  const actual = levelUpWithExpPills(player, action.targetId!, 1);
  assert.ok(actual.ok);
  assert.equal(action.cost, Object.values(actual.pillsUsed).reduce((sum, count) => sum + count, 0));
  assert.match(action.detail, /消耗 .* 枚经验丹/);
  for (const [id, count] of Object.entries(actual.pillsUsed)) assert.ok(action.detail.includes(`${tItem(id, resolveWorldPreset(player))}×${count}`));
  assert.match(action.detail, new RegExp(`Lv${getProgress(actual.state, action.targetId!).level}`));
  player.roster.hero = { ...player.roster.hero!, level: 3, exp: 0 };
  player.roster[player.starterCompanionId!] = { ...player.roster[player.starterCompanionId!]!, level: 3, exp: 0 };
  player.materials = { exp_pill_1: 1 };
  assert.ok(!battleRecovery(player, battle)!.actions.some(row => row.kind === 'character'));
});

test('same names never cause guessed death attribution; explicit uid works; non-losses have no recovery', () => {
  const { player, battle, first } = fixture();
  battle.enemy.units[0]!.name = first.name;
  battle.events[0]!.payload = { target: first.name };
  assert.equal(battleRecovery(player, battle)!.firstDown, null);
  battle.events[0]!.payload.targetUid = first.uid;
  assert.equal(battleRecovery(player, battle)!.firstDown?.uid, first.uid);
  assert.equal(battleRecovery(player, { ...battle, status: 'won' }), null);
  assert.equal(battleRecovery(player, { ...battle, status: 'ongoing' }), null);
});

test('stale or unowned members cannot be recommended for paid growth', () => {
  const { player, battle } = fixture();
  for (const unit of battle.player.units) player.roster[unit.templateId] = { ...getProgress(player, unit.templateId), owned: false };
  assert.ok(!battleRecovery(player, battle)!.actions.some(action => action.kind === 'character'));
});

test('tower preview includes the same deployed equipment modifier as real tower rewards', () => {
  const { player, battle } = fixture();
  player.currencies.xiuwei = 0;
  player.materials = {};
  const item = grantStarterEquipmentKit(player).inventory[0]!;
  item.effectAffixId = 'fx_tower_xp';
  player.inventory = [item];
  player.characterEquip = { hero: { [item.slot]: item.id } };
  const actual = climbTower(player).gainedXiuwei;
  const action = battleRecovery(player, battle)!.actions.find(action => action.kind === 'tower')!;
  assert.match(action.detail, new RegExp(`修为 \\+${actual}`));
});
