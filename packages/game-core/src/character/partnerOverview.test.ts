import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { buildDirectionsForPartner, comparePartnerSwap, partnerOverview, partyBuildDirections, partyToolCoverage, summarizeGachaReceipts } from './partnerOverview.js';
import { trainRecruit } from './recruitTraining.js';
import { getProgress, tryStarUp } from './growth.js';
import { combatToolsForSkillAndGear, unitCombatTools } from './combatTools.js';
import { getSkill } from './skills.js';
import type { GachaPullItem } from '../gacha/gacha.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createUnitFromTemplate } from './factory.js';
import { getTemplate } from './templates.js';
import { generateEquipment } from '../equipment/generate.js';
import { equipItem } from '../equipment/equipment.js';
import { createRng } from '../shared/rng.js';

test('training stat preview matches actual trained character with unchanged equipment', () => {
  const player = createInitialPlayer(7);
  player.currencies.xiuwei = 500;
  player.roster.hero = { ...player.roster.hero!, level: 120, breakthroughTier: 1 };
  player.roster.zhangfei = { ...getProgress(player, 'zhangfei'), owned: true, level: 120, breakthroughTier: 0 };
  const before = structuredClone(player);
  const summary = partnerOverview(player, 'zhangfei')!;
  const trained = trainRecruit(player, 'zhangfei');
  assert.ok(trained.ok);
  const after = partnerOverview(trained.state, 'zhangfei')!;
  assert.ok(summary.statRows.some(row => row.after > row.before));
  for (const row of summary.statRows) assert.equal(row.after, after.statRows.find(other => other.key === row.key)!.before);
  assert.deepEqual(player, before);
});

test('star ready flag matches real shard cost and unowned protection', () => {
  const player = createInitialPlayer(7);
  player.roster.zhangfei = { ...getProgress(player, 'zhangfei'), owned: true, cardShards: 1 };
  assert.ok(partnerOverview(player, 'zhangfei')!.canStarUp);
  assert.ok(tryStarUp(player, 'zhangfei').ok);
  player.roster.zhangfei.owned = false;
  assert.equal(partnerOverview(player, 'zhangfei')!.canStarUp, false);
});

test('full tools retain abilities beyond first four while battle compact tags stay unchanged', () => {
  const player = createInitialPlayer(7);
  const skill = { ...getSkill('skill_hero_strike'), tags: ['damage', 'aoe'], targetPattern: 'all',
    effects: [{ kind: 'purge' }, { kind: 'cleanse_self' }, { kind: 'vs_shield' }] };
  const tools = combatToolsForSkillAndGear(skill, ['fx_skill_heal_block']);
  assert.ok(tools.length > 4);
  assert.ok(tools.some(tool => tool.label === '禁疗'));
  const unit = { ...buildPlayerParty(player)[0]!, skill, effectAffixIds: ['fx_skill_heal_block'] };
  assert.equal(unitCombatTools(unit).length, 4);
});

test('party coverage ignores unowned/invalid formation entries and is read only', () => {
  const player = createInitialPlayer(7);
  player.formation = { ...player.formation, huatuo: 7 };
  const before = structuredClone(player);
  const coverage = partyToolCoverage(player);
  assert.ok(!coverage.some(row => row.names.includes('华佗')));
  assert.deepEqual(player, before);
});

test('same-pull new plus duplicates are combined without losing shards, dust, gold, or tickets', () => {
  const items: GachaPullItem[] = [
    { templateId: 'zhangfei', name: '张飞', rarity: 'legendary', kind: 'new', shardsGained: 0 },
    { templateId: 'zhangfei', name: '张飞', rarity: 'legendary', kind: 'duplicate', shardsGained: 1, goldGained: 120 },
    { templateId: 'zhangfei', name: '张飞', rarity: 'legendary', kind: 'duplicate', shardsGained: 0, stardustGained: 100, ticketGained: 1 },
  ];
  const before = structuredClone(items);
  assert.deepEqual(summarizeGachaReceipts(items), [{ templateId: 'zhangfei', name: '张飞', rarity: 'legendary',
    isNew: true, copies: 3, shards: 1, stardust: 100, gold: 120, tickets: 1 }]);
  assert.deepEqual(items, before);
  assert.deepEqual(summarizeGachaReceipts([]), []);
});

test('actual Zhang Fei condition shield is exposed without changing old battle compact tags', () => {
  const player = createInitialPlayer(7);
  player.roster.zhangfei = { ...getProgress(player, 'zhangfei'), owned: true };
  player.formation = { hero: 2, zhangfei: 8 };
  const summary = partnerOverview(player, 'zhangfei')!;
  assert.ok(summary.tools.some(tool => tool.label === '护盾' && tool.conditional));
  assert.ok(partyToolCoverage(player).some(tool => tool.label === '护盾' && tool.conditional));
  const runtime = buildPlayerParty(player).find(unit => unit.templateId === 'zhangfei')!;
  assert.ok(!unitCombatTools(runtime).some(tool => tool.label === '护盾'));
});

test('actual Liu Bei ward star3 exposes its unlocked unconditional team shield', () => {
  const player = createInitialPlayer(7);
  player.roster.liubei = { ...getProgress(player, 'liubei'), owned: true, star: 3, starBranch: { 3: 'ward' } };
  const summary = partnerOverview(player, 'liubei')!;
  assert.ok(summary.skill.effects?.some(effect => effect.kind === 'team_shield'));
  assert.ok(summary.tools.some(tool => tool.label === '护盾' && !tool.conditional));
});

test('full-party recruit swap previews concrete tool gains and losses without moving gear', () => {
  const player = createInitialPlayer(7);
  for (const id of ['zhangfei', 'zhaoyun', 'wukong', 'houyi', 'huatuo']) {
    player.roster[id] = { ...getProgress(player, id), owned: true };
  }
  player.formation = { hero: 2, zhangfei: 1, zhaoyun: 3, wukong: 5, houyi: 7 };
  const gear = { ...generateEquipment(createRng(72), 'trinket1', { rarity: 'common', itemLevel: 1 }),
    effectAffixId: 'fx_skill_heal_block' };
  player.inventory.push(gear);
  player.characterEquip = {
    ...player.characterEquip,
    wukong: { trinket1: gear.id },
  };
  const before = structuredClone(player);

  const preview = comparePartnerSwap(player, 'huatuo', 'wukong');
  assert.ok(preview);
  assert.equal(preview.slot, 5);
  assert.ok(preview.gained.includes('治疗'));
  assert.ok(preview.lost.includes('禁疗'));
  assert.equal(preview.outgoingGearCount, 1);
  assert.equal(preview.incomingGearCount, 0);
  assert.deepEqual(player, before);
  assert.equal(preview.state.formation.huatuo, 5);
  assert.equal(preview.state.formation.wukong, undefined);
  assert.equal(preview.state.characterEquip?.wukong?.trinket1, player.characterEquip?.wukong?.trinket1);
});

test('swap comparison refuses to replace the hero, occupied incoming partners, or unowned partners', () => {
  const player = createInitialPlayer(7);
  player.roster.huatuo = { ...getProgress(player, 'huatuo'), owned: true };
  assert.equal(comparePartnerSwap(player, 'huatuo', 'hero'), null);
  assert.equal(comparePartnerSwap(player, 'zhangfei', 'huatuo'), null);
  player.formation = { hero: 2, huatuo: 8 };
  assert.equal(comparePartnerSwap(player, 'huatuo', 'hero'), null);
});

test('治疗和护盾的敌方异常文案不进入能力标签，攻击器纹按实际行动过滤', () => {
  const player = createInitialPlayer(7);
  for (const id of ['weizheng', 'shennong', 'mozi', 'xishi']) {
    player.roster[id] = { ...getProgress(player, id), owned: true };
  }
  for (const id of ['shennong', 'mozi']) {
    const summary = partnerOverview(player, id)!;
    assert.ok(!summary.tools.some(t => ['禁疗', '流血'].includes(t.label)), id);
    const tools = combatToolsForSkillAndGear(summary.skill, ['fx_skill_heal_block', 'fx_bleed_burst']);
    assert.ok(!tools.some(t => ['禁疗', '流血引爆'].includes(t.label)), id);
  }
  for (const id of ['weizheng', 'xishi']) {
    assert.ok(partnerOverview(player, id)!.tools.some(t => t.label === '禁疗'));
  }
});

test('伙伴构筑提示把行囊渡生和治疗伙伴连接起来，不把未上阵装备说成已生效', () => {
  const player = createInitialPlayer(7);
  player.roster.tieguaili = { ...getProgress(player, 'tieguaili'), owned: true };
  player.formation = { hero: 2, tieguaili: 5 };
  const mender = {
    ...generateEquipment(createRng(71), 'weapon', { rarity: 'common', itemLevel: 1 }),
    id: 'partner-mender',
    ruleId: 'return_arrow' as const,
    arrowVariant: 'mender' as const,
  };
  player.inventory.push(mender);
  const incoming = buildDirectionsForPartner(player, 'tieguaili');
  assert.equal(incoming[0]?.id, 'overheal');
  assert.equal(incoming[0]?.ready, false);
  assert.match(incoming[0]?.text ?? '', /行囊已有渡生/);
  const equipped = equipItem(player, mender.id, 'hero');
  const party = partyBuildDirections(equipped);
  assert.equal(party[0]?.id, 'overheal');
  assert.equal(party[0]?.ready, true);
});

test('qi and conditional revive are recognized, overview does not consume runtime UIDs', () => {
  const player = createInitialPlayer(7);
  const skill = { ...getSkill('skill_hero_strike'), effects: [{ kind: 'ally_grant_qi', value: 8 }],
    softModes: [{ when: { kind: 'ally_downed' as const }, then: { reviveAlly: { hpRatio: .35 } }, copy: '倒地时复活' }] };
  const tools = combatToolsForSkillAndGear(skill);
  assert.ok(tools.some(tool => tool.label === '回气' && !tool.conditional));
  assert.ok(tools.some(tool => tool.label === '复活' && tool.conditional));
  const before = createUnitFromTemplate(getTemplate('hero')!, 2);
  partnerOverview(player, 'hero');
  partyToolCoverage(player);
  const after = createUnitFromTemplate(getTemplate('hero')!, 2);
  assert.equal(Number(after.uid.split('_').at(-1)), Number(before.uid.split('_').at(-1)) + 1);
});
