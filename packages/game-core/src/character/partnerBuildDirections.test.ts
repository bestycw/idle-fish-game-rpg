import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { defaultProgress } from './growth.js';
import { buildDirectionsForPartner, partyBuildDirections } from './partnerOverview.js';
import { equipItem } from '../equipment/equipment.js';
import { generateEquipment } from '../equipment/generate.js';
import { createRng } from '../shared/rng.js';
import { createUnitFromTemplate } from './factory.js';
import { getTemplate } from './templates.js';
import type { Equipment, EquipSlot, PlayerState } from '../shared/types.js';

function fixture(formation: PlayerState['formation']) {
  const p = createInitialPlayer(7);
  p.formation = formation;
  p.inventory = [];
  p.characterEquip = {};
  p.twin = undefined;
  for (const id of Object.keys(formation)) p.roster[id] = { ...defaultProgress(id), owned: true };
  return p;
}
function wear(p: PlayerState, id: string, slot: EquipSlot, extra: Partial<Equipment>) {
  const item = { ...generateEquipment(createRng(71), slot, { rarity: 'common', itemLevel: 1 }),
    id: `direction-${id}-${slot}`, ...extra };
  return equipItem({ ...p, inventory: [...p.inventory, item] }, item.id, id);
}
const has = (p: PlayerState, id: string) => partyBuildDirections(p).some(row => row.id === id);

test('逆流识别治疗者自己持渡生、任意同列配对和异列断开', () => {
  let p = fixture({ hero: 2, tieguaili: 4, sanshengmu: 8 });
  p = wear(p, 'sanshengmu', 'weapon', { ruleId: 'return_arrow', arrowVariant: 'mender' });
  assert.equal(has(p, 'overheal'), true, '第一名治疗不在同列也不能漏掉持渡生的治疗者');
  assert.equal(buildDirectionsForPartner(p, 'tieguaili').find(r => r.id === 'overheal')?.ready, false);
  p = { ...p, formation: { hero: 2, tieguaili: 5, sanshengmu: 7 } };
  assert.equal(buildDirectionsForPartner(p, 'tieguaili').find(r => r.id === 'overheal')?.ready, false);
});

test('实际毒医不承接逆流，人物再生与渡生的替代条件均可识别', () => {
  let p = fixture({ hero: 2, tieguaili: 5 });
  p = wear(p, 'hero', 'weapon', { ruleId: 'return_arrow', arrowVariant: 'mender' });
  p = wear(p, 'tieguaili', 'trinket1', { effectAffixId: 'fx_heal_cleanse' });
  p.twin = { learned: ['regen'], binding: { kind: 'person', id: 'tieguaili', trait: 'regen', poisonMedic: true } };
  assert.equal(has(p, 'overheal'), false);
  p.twin.binding = { kind: 'person', id: 'tieguaili', trait: 'regen' };
  p.characterEquip = { ...p.characterEquip, hero: {} };
  assert.equal(has(p, 'overheal'), true, '无需渡生，人物再生也能转溢疗');
});

test('驱散或破甲本身不等于千影成型，真实千影须有另一个同列伙伴', () => {
  let p = fixture({ hero: 2, huangzhong: 7 });
  assert.equal(has(p, 'shield_chase'), false);
  p = wear(p, 'huangzhong', 'weapon', { ruleId: 'return_arrow', arrowVariant: 'shadow' });
  assert.equal(has(p, 'shield_chase'), false);
  p.formation.huangzhong = 8;
  assert.equal(has(p, 'shield_chase'), true);
});

test('只有流血或只有血潮都不报成型，治疗技能的流血标签不冒充敌方来源', () => {
  let p = fixture({ hero: 2, chenxiang: 8 });
  assert.equal(has(p, 'bleed_burst'), false);
  p = wear(p, 'hero', 'weapon', { effectAffixId: 'fx_bleed_burst' });
  assert.equal(has(p, 'bleed_burst'), true);
  p = { ...p, formation: { hero: 2, shennong: 8 } };
  p.roster.shennong = { ...defaultProgress('shennong'), owned: true };
  assert.equal(has(p, 'bleed_burst'), false);
});

test('净化不会被说成禁疗，休整伙伴不显示已经就位', () => {
  const p = fixture({ hero: 2, tieguaili: 5 });
  const row = buildDirectionsForPartner(p, 'tieguaili').find(r => r.id === 'anti_heal');
  assert.ok(row);
  assert.doesNotMatch(`${row.label}${row.text}`, /可处理.*医士|已有禁疗|减少.*治疗/);
  p.formation = { hero: 2 };
  assert.equal(buildDirectionsForPartner(p, 'tieguaili').some(r => r.ready), false);
});

test('休整治疗者自己穿着渡生时仍能看见线索，千影孤列不报配对就绪', () => {
  let p = fixture({ hero: 2, tieguaili: 5 });
  p = wear(p, 'tieguaili', 'weapon', { ruleId: 'return_arrow', arrowVariant: 'mender' });
  p.formation = { hero: 2 };
  const incoming = buildDirectionsForPartner(p, 'tieguaili').find(row => row.id === 'overheal');
  assert.equal(incoming?.ready, false);
  assert.match(incoming?.text ?? '', /已持渡生.*需上阵/);
  p = wear(p, 'hero', 'weapon', { ruleId: 'return_arrow', arrowVariant: 'shadow' });
  const solo = buildDirectionsForPartner(p, 'hero').find(row => row.id === 'shield_chase');
  assert.equal(solo?.ready, false);
  assert.match(solo?.text ?? '', /另一名伙伴同列/);
});

test('魏征的对敌禁疗与攻击器纹都能提供禁疗手段', () => {
  let p = fixture({ hero: 2, weizheng: 8, chenxiang: 5 });
  assert.equal(has(p, 'anti_heal'), true);
  p = wear(p, 'chenxiang', 'trinket1', { effectAffixId: 'fx_skill_heal_block' });
  const direction = buildDirectionsForPartner(p, 'chenxiang').find(row => row.id === 'anti_heal');
  assert.equal(direction?.label, '禁疗手段');
  assert.equal(direction?.ready, true);
});

test('摘要不写存档、不消耗战斗UID，同一输入稳定且至多两条', () => {
  const p = fixture({ hero: 2, tieguaili: 5, chenxiang: 8 });
  const saved = structuredClone(p);
  const before = createUnitFromTemplate(getTemplate('hero')!, 2);
  const rows = partyBuildDirections(p);
  assert.deepEqual(partyBuildDirections(p), rows);
  for (const id of ['hero', 'tieguaili', 'chenxiang', 'not-real']) assert.ok(buildDirectionsForPartner(p, id).length <= 2);
  const after = createUnitFromTemplate(getTemplate('hero')!, 2);
  assert.equal(Number(after.uid.split('_').at(-1)), Number(before.uid.split('_').at(-1)) + 1);
  assert.deepEqual(p, saved);
});
