import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { defaultProgress } from '../character/growth.js';
import { generateEquipment } from '../equipment/generate.js';
import { createRng } from '../shared/rng.js';
import { equipItem } from '../equipment/equipment.js';
import { buildPlayerParty, placeUnit } from './formation.js';
import { gearLinkPreview, formationGearLink } from './gearLinks.js';
import { tryFrontGuard } from '../combat/effectAffixRuntime.js';
import { createBattle } from '../combat/combat.js';
import { summarizeBattle } from '../combat/battleSummary.js';
import type { PlayerState, EquipSlot } from '../shared/types.js';

function fixture(formation: PlayerState['formation']) {
  const player = createInitialPlayer(7);
  player.formation = formation;
  player.characterEquip = {};
  for (const id in formation) player.roster[id] = { ...defaultProgress(id), owned: true };
  return player;
}
function add(state: PlayerState, slot: EquipSlot, effectAffixId?: string, setId?: string) {
  const item = { ...generateEquipment(createRng(7), slot), effectAffixId, setId };
  state.inventory.push(item);
  return item.id;
}

test('转护试穿按换装后整队计算：原位结界被换下，队友的自盾不能代替群盾', () => {
  let p = fixture({hero:2, xuchu:5});
  p = equipItem(p, add(p, 'chest', 'fx_start_shield'), 'hero');
  const link = add(p, 'chest', 'fx_shield_link');
  const original = structuredClone(p);
  assert.match(gearLinkPreview(p, 'hero', link)!.text, /缺起始护盾/);
  assert.deepEqual(p, original);
  p = fixture({hero:2, change:5, xuchu:6});
  const chest = add(p, 'chest', 'fx_shield_link');
  const preview = gearLinkPreview(p, 'hero', chest)!;
  assert.equal(preview.ready, true);
  assert.match(preview.text, /嫦娥可给主角套盾/);
  assert.doesNotMatch(preview.text, /许褚/);
  assert.equal(gearLinkPreview(equipItem(p, chest, 'hero'), 'change', chest), null);
});

test('血潮不把治疗分支的流血标签当成敌方流血，也能识别队友破军四件套的得失', () => {
  let p = fixture({hero:2, shennong:5, huatuo:8});
  const blade = add(p, 'weapon', 'fx_bleed_burst');
  assert.equal(gearLinkPreview(p, 'hero', blade)?.ready, false);
  assert.match(gearLinkPreview(p, 'huatuo', blade)!.text, /换给输出/);
  p = equipItem(p, blade, 'hero');
  for (const slot of ['head','feet','hands'] as const) p = equipItem(p, add(p, slot, undefined, 'set_pojun'), 'shennong');
  const fourth = add(p, 'chest', undefined, 'set_pojun');
  assert.match(gearLinkPreview(p, 'shennong', fourth)!.text, /神农可叠流血/);
  p = equipItem(p, fourth, 'shennong');
  assert.equal(gearLinkPreview(p, 'shennong', add(p, 'chest'))?.ready, false);
});

test('清流只认佩戴者净化，自净也可触发，席下角色不算当前队友', () => {
  let p = fixture({hero:2, huatuo:8});
  const charm = add(p, 'trinket1', 'fx_cleanse_qi');
  assert.match(gearLinkPreview(p, 'hero', charm)!.text, /可试给华佗/);
  assert.equal(gearLinkPreview(p, 'huatuo', charm)?.ready, true);
  p.formation = {hero:2};
  assert.equal(gearLinkPreview(p, 'huatuo', charm), null);
  assert.doesNotMatch(gearLinkPreview(p, 'hero', charm)!.text, /华佗/);
  p = equipItem(p, add(p, 'feet', 'fx_self_cleanse'), 'hero');
  assert.equal(gearLinkPreview(p, 'hero', charm)?.ready, true);
});

test('引气不认斜角；护阵只保护正后方，复盘使用实际分担值，不重记伤害', () => {
  let p = fixture({hero:2, huatuo:4});
  const charm = add(p, 'trinket1', 'fx_qi_share');
  assert.equal(gearLinkPreview(p, 'hero', charm)?.ready, false);
  p = equipItem(p, add(p, 'chest', 'fx_front_guard'), 'hero');
  assert.deepEqual(formationGearLink(p)?.slots, [5]);
  assert.equal(formationGearLink(p)?.ready, false);
  p = placeUnit(p, 'huatuo', 5);
  assert.equal(gearLinkPreview(p, 'hero', charm)?.ready, true);
  assert.equal(formationGearLink(p)?.ready, true);
  const battle = createBattle(buildPlayerParty(p), 7, 0);
  const [guard, ally] = battle.player.units;
  guard!.hp = 6;
  assert.equal(tryFrontGuard(battle, ally!, 100), 95);
  assert.equal(tryFrontGuard(battle, ally!, 100), 100);
  const summary = summarizeBattle(battle);
  assert.equal(summary.totalDamage, 0);
  assert.deepEqual(summary.equipmentProcs[0]?.recipients, ['华佗']);
  assert.equal(summary.equipmentProcs[0]?.amount, 5);
});

test('清流候选也要试穿：同槽替换后失去净疗，不推荐；跨槽可联动', () => {
  let p = fixture({hero:2, liubei:5});
  const charm = add(p, 'trinket1', 'fx_cleanse_qi');
  p = equipItem(p, add(p, 'trinket1', 'fx_heal_cleanse'), 'liubei');
  assert.doesNotMatch(gearLinkPreview(p, 'hero', charm)!.text, /刘备/);
  p = equipItem(p, add(p, 'trinket2', 'fx_heal_cleanse'), 'liubei');
  assert.match(gearLinkPreview(p, 'hero', charm)!.text, /可试给刘备/);
});

test('装备比较提示换胸甲会暂停绑定护邻，且预览不改存档', () => {
  let p = fixture({ hero: 2, huatuo: 5 });
  const boundChest = add(p, 'chest');
  const candidate = add(p, 'chest', 'fx_start_shield');
  p = equipItem(p, boundChest, 'hero');
  p = { ...p, twin: { binding: { kind: 'chest', id: boundChest } } };
  const before = structuredClone(p);
  const preview = gearLinkPreview(p, 'hero', candidate);
  assert.equal(preview?.title, '双生护邻');
  assert.equal(preview?.ready, false);
  assert.match(preview!.text, /护邻将暂停/);
  assert.deepEqual(p, before);
  for (const trait of ['regen', 'chain'] as const) {
    p.twin = { learned: [trait], binding: { kind: 'chest', id: boundChest, trait } };
    assert.equal(gearLinkPreview(p, 'hero', candidate)?.title, trait === 'regen' ? '再生' : '连锁');
  }
});

test('毒医试穿检查净疗的最后一个来源，包括济世四件套', () => {
  let p = fixture({ hero: 2, zhinu: 8 });
  p.twin = { learned: ['regen'] };
  const charm = add(p, 'trinket1', 'fx_heal_cleanse');
  assert.match(gearLinkPreview(p, 'zhinu', charm)!.text, /毒医/);
  p = equipItem(p, charm, 'zhinu');
  p.twin = { learned: ['regen'], binding: { kind: 'person', id: 'zhinu', trait: 'regen', poisonMedic: true } };
  const swap = add(p, 'trinket1');
  assert.match(gearLinkPreview(p, 'zhinu', swap)!.text, /恢复普通再生/);
  for (const slot of ['head', 'feet', 'hands', 'chest'] as const) p = equipItem(p, add(p, slot, undefined, 'set_jishi'), 'zhinu');
  assert.doesNotMatch(gearLinkPreview(p, 'zhinu', swap)?.text ?? '', /恢复普通再生/);
  p = equipItem(p, swap, 'zhinu');
  assert.match(gearLinkPreview(p, 'zhinu', add(p, 'feet'))!.text, /恢复普通再生/);
});

test('渡生试穿与布阵都识别同列治疗伙伴，无须治疗者自己也装备渡生', () => {
  let p = fixture({ hero: 2, tieguaili: 5 });
  const weapon = add(p, 'weapon');
  Object.assign(p.inventory.find(item => item.id === weapon)!, { ruleId: 'return_arrow', arrowVariant: 'mender' });
  const before = structuredClone(p);
  const preview = gearLinkPreview(p, 'hero', weapon)!;
  assert.equal(preview.effect, 'overheal_flow');
  assert.equal(preview.ready, true);
  assert.match(preview.text, /铁拐李.*溢疗/);
  assert.deepEqual(p, before);
  p = equipItem(p, weapon, 'hero');
  assert.equal(formationGearLink(p, 'hero')?.title, '逆流');
  assert.equal(formationGearLink(p, 'tieguaili')?.title, '逆流');
  assert.doesNotMatch(formationGearLink(placeUnit(p, 'tieguaili', 4), 'hero')?.text ?? '', /溢疗/);
});

test('治疗者独自持渡生可以逆流，异列治疗者不能激活同列联动', () => {
  let p = fixture({ hero: 2, tieguaili: 7 });
  const weapon = add(p, 'weapon');
  Object.assign(p.inventory.find(item => item.id === weapon)!, { ruleId: 'return_arrow', arrowVariant: 'mender' });
  assert.equal(gearLinkPreview(p, 'hero', weapon)?.effect, 'return_arrow');
  p.formation = { tieguaili: 7 };
  assert.equal(gearLinkPreview(p, 'tieguaili', weapon)?.effect, 'overheal_flow');
  p = equipItem(p, weapon, 'tieguaili');
  assert.equal(formationGearLink(p)?.title, '逆流');
});
