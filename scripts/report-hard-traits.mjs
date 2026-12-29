import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { skillAction } from '../packages/game-core/dist/combat/skillAction.js';
import { checkBattle, checkParty, checkSameEncounter } from './lib/five-party.mjs';

const count = Number(process.argv[2] ?? 24);
const offset = Number(process.argv.find(a => a.startsWith('--offset='))?.slice(9) ?? 0);
const output = process.argv.find(a => a.startsWith('--output='))?.slice(9);
assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(offset) && offset >= 0);
const targets = g.GEAR_DUNGEON_DEFS.filter(d => d.tier === 'hard' && g.supportsHuntTraits(d.id)
  && g.unlockAtChapterCleared('dungeon', d.id) === 3);
assert.equal(targets.length, 3);

// 固定选择顺序，不看战果。只给主角赋予一招，不补齐缺失的知识或装备。
function assign(player) {
  const key = ['borrow', 'regen', 'spark'].find(k => g.knowsArt(player, k));
  if (!key) return player;
  const assigned = g.setArt(player, 'hero', key);
  assert.equal(g.artOn(assigned, 'hero'), key);
  assert.deepEqual({ ...assigned, twin: player.twin }, player);
  return assigned;
}

// 仅搬动中排伙伴，优先保留纵列和后排，战前确定站位，不按战果选阵。
function clearMiddle(p) {
  let next = p;
  for (const [id, slot] of Object.entries(p.formation)) {
    if (slot < 4 || slot > 6) continue;
    const free = [slot + 3, 8, 7, 9, slot - 3, 1, 3, 2].find(s => !Object.values(next.formation).includes(s));
    next = g.placeUnit(next, id, free);
    assert.equal(next.formation[id], free);
  }
  assert.deepEqual({ ...next, formation: p.formation }, p);
  assert.equal(g.shadowFormation(next, g.previewPartyForTraits(next)).ranked?.templateId, 'hero');
  return next;
}

function alternatives(p) {
  const party = g.buildPlayerParty(p);
  const partners = party.filter(u => !u.isHero).sort((a,b) => b.atk - a.atk || a.slot - b.slot);
  const plans = {};
  for (const key of ['borrow','pursuit','regen','spark','chain']) {
    if (!g.knowsArt(p,key)) continue;
    const partner = partners.find(u => skillAction(u.skill) === (key === 'regen' ? 'heal' : 'hit'));
    for (const id of ['hero', partner?.templateId].filter(Boolean)) {
      const state = g.setArt(p,id,key);
      assert.deepEqual(g.assignedArts(state), [{id,key}]);
      assert.deepEqual({ ...state, twin: p.twin }, p);
      plans[id === 'hero' ? key : `${key}Partner`] = state;
    }
  }
  if (plans.borrow) plans.middle = clearMiddle(plans.borrow);
  for (const [person,chest] of [['regen','mend'],['chain','relay']]) {
    if (!g.knowsArt(p,person) || !g.knowsArt(p,chest)) continue;
    const eligible = u => p.characterEquip?.[u.templateId]?.chest && (person === 'regen'
      ? party.some(v => v !== u && g.rowOf(v.slot) === g.rowOf(u.slot))
      : skillAction(u.skill) === 'hit');
    const partner = person === 'regen'
      ? partners.filter(eligible).sort((a,b)=>a.slot-b.slot)[0] : partners.find(eligible);
    for (const u of [party.find(u=>u.isHero && eligible(u)),partner].filter(Boolean)) {
      const state = g.setArt(g.setArt(p,u.templateId,person),p.characterEquip[u.templateId].chest,chest);
      const pair = g.artPair(g.assignedArts(state).map(a=>a.key));
      assert.ok(pair);
      assert.deepEqual({...state,twin:p.twin},p);
      plans[pair.id + (u.isHero ? '' : 'Partner')] = state;
    }
  }
  return plans;
}

function checkOpening(p, dungeon, battle) {
  checkBattle(p, dungeon.id, battle);
  assert.ok(!battle.wild && !battle.field && !battle.variant && !battle.mirrorUid);
  assert.equal(battle.shadowRules, 3);
  for (const u of battle.player.units.filter(u => !u.shadeOf)) {
    const key = g.artOn(p, u.templateId);
    const keys = [key,g.artOn(p,p.characterEquip?.[u.templateId]?.chest)].filter(Boolean);
    assert.deepEqual(u.traitArts ?? [], keys);
    assert.equal(u.t3State?.artPair,g.artPair(keys)?.id);
    if (key === 'borrow') assert.equal(battle.player.units.filter(s => s.shadeOf === u.uid).length, 4);
    for (const k of keys) if (g.ARTS[k].linked) assert.ok(g.battleLinks(battle).some(l => l.actorUid === u.uid && l.artKey === k));
  }
}

function result(end) {
  const owner = end.player.units.find(u => !u.shadeOf && u.traitArts?.length);
  const key = owner?.traitArts[0];
  const source = { pursuit:'twin', spark:'spark', chain:'chain', regen:'regen' }[key];
  const shades = end.player.units.filter(u => u.shadeOf === owner?.uid && u.shadeOf && !u.weaponSpiritOf);
  const pair = owner?.t3State?.artPair;
  const triggered = !!owner && end.events.some(({payload:e}) => pair
    ? e.actorUid === owner.uid && e.source === pair && e.amount > 0 : key === 'borrow'
    ? e.source === 'shadow' && shades.some(u => u.uid === e.actorUid) && e.amount > 0
    : owner.uid === e.actorUid && e.amount > 0 && (e.source === source || (key === 'regen' && e.source === 'overheal_flow')));
  return { ...g.readBagTrialBattle(end), triggered, shattered:g.summarizeBattle(end).shadow.shattered };
}

function firstFight(p, dungeon, index, id) {
  const opened = g.startBattleSession(p, g.buildBagTrialOpening(p, dungeon.id, index),
    { id, source: 'dungeon', dungeonId: dungeon.id, returnTo: 'trials' });
  assert.ok(opened.ok, opened.message);
  const session = opened.state.battleSession;
  assert.equal(opened.state.stamina, p.stamina - dungeon.staminaCost);
  assert.equal(session.seed, p.seed);
  const restored = g.normalizeBattleSession(JSON.parse(JSON.stringify(session)));
  assert.ok(restored);
  checkOpening(p, dungeon, restored.battle);
  const end = g.runAutoBattle(restored.battle, restored.seed);
  const settled = g.settleBattleSession({ ...opened.state, battleSession: restored }, end, id);
  assert.ok(settled.applied);
  assert.deepEqual(settled.state.discovery, p.discovery);
  assert.deepEqual(settled.state.twin, p.twin);
  assert.equal(settled.state.encounterIndex, p.encounterIndex + Number(end.status === 'won'));
  const receipt = settled.state.battleSession.settlement;
  const drops = [receipt.equipment, ...receipt.bonusEquipment].filter(Boolean);
  assert.ok(drops.every(item => !item.inheritance && settled.state.inventory.some(i => i.id === item.id)));
  if (end.status !== 'won') assert.equal(drops.length, 0);
  return result(end);
}

function compare(entry, dungeon, seed) {
  const { id, staminaCost } = dungeon;
  checkParty(entry, id);
  assert.equal(g.assignedArts(entry).length, 0, '成长策略已有赋予，需要单独记录原配置');
  const waited = entry.stamina < staminaCost;
  const p = waited ? { ...g.syncStamina(entry, entry.staminaUpdatedAt + 8 * 3600000),
    staminaUpdatedAt: Date.now() } : entry;
  const active = assign(p);
  const plans = alternatives(p);
  const states = {before:p, ...plans};
  const selected = g.artOn(active, 'hero') ?? 'before';
  const index = g.pickUnlockedEncounterIndex(p, id, p.encounterIndex);
  const pool = g.filterEncounterPool(p, dungeon.encounterPool);
  const available = g.ENCOUNTERS.filter(e => pool.includes(e.formationOf ?? e.id));
  const opening = g.huntOpening(p,id,{scavenge:false});
  const tactic = opening.mixed?.version === 2 ? opening.mixed.tactic : undefined;
  const indices = tactic ? [index] : available.map((_,cursor) => g.pickUnlockedEncounterIndex(p,id,cursor));
  const variants = {};
  for (const at of indices) {
    const a = g.buildHuntReplay(p, id, at);
    const outcomes = {};
    for (const [label,state] of Object.entries(states)) {
      const b = state === p ? a : g.buildHuntReplay(state, id, at);
      checkOpening(state, dungeon, b);
      checkSameEncounter(a, b);
      outcomes[label] = result(g.runAutoBattle(b, p.seed));
      if (b.player.units.some(u=>u.t3State?.artPair)) {
        const off = structuredClone(b);
        for (const u of off.player.units) if (u.t3State) delete u.t3State.artPair;
        const control = result(g.runAutoBattle(off,p.seed));
        if (!outcomes[label].triggered) assert.deepEqual({...control,triggered:false},outcomes[label]);
        outcomes[`${label}Off`] = control;
      }
      if (label === 'middle' || label === 'borrow') {
        // 第二版与第三版在满编时仅相差单排夺盾，复演旧规则不结算奖励。
        const off = result(g.runAutoBattle({...b, shadowRules:2}, p.seed));
        assert.equal(off.shattered, 0);
        if (!outcomes[label].shattered) assert.deepEqual(off, outcomes[label]);
        outcomes[`${label}Off`] = off;
      }
    }
    variants[tactic ?? a.encounterId] = { ...outcomes, after: outcomes[selected] };
  }
  if (!tactic) assert.deepEqual(new Set(Object.keys(variants)), new Set(available.map(e => e.id)));
  const first = tactic ?? g.ENCOUNTERS[index].id;
  for (const [label, state] of Object.entries(states)) {
    const outcome = firstFight(state, dungeon, index, `${seed}-${id}-${label}`);
    assert.deepEqual(outcome, variants[first][label], '正式扣费、读档后与复演结果不一致');
  }
  return { seed, id, first, waited, stamina: entry.stamina, art: g.artOn(active, 'hero') ?? 'none',
    moved: !!plans.middle && plans.middle !== plans.borrow, variants };
}

function stats(pairs) {
  const tally = fn => pairs.filter(fn).length;
  const avg = key => pairs.length ? +(pairs.reduce((n, v) => n + v[key].turns, 0) / pairs.length).toFixed(1) : null;
  return { pairs: pairs.length, before: tally(v => v.before.won), after: tally(v => v.after.won),
    flipped: tally(v => !v.before.won && v.after.won), regressed: tally(v => v.before.won && !v.after.won),
    turnsBefore: avg('before'), turnsAfter: avg('after'),
    timeoutsBefore: tally(v => v.before.timeout), timeoutsAfter: tally(v => v.after.timeout) };
}

const rows = [], missed = [];
for (let i = offset; i < offset + count; i++) {
  const seed = 7 + 997 * i;
  const journey = regionalGrowthJourney(seed);
  const entry = journey.fullPartyEntries[3];
  if (!entry) {
    missed.push({ seed, reason: journey.player.chapterCleared < 3 ? '未解锁' : '解锁档未满编' });
    continue;
  }
  for (const dungeon of targets) rows.push(compare(entry, dungeon, seed));
}
const summary = targets.map(({ id }) => {
  const group = rows.filter(r => r.id === id);
  const first = r => r.variants[r.first];
  function comparePlans(from, to, entries = group) {
    const eligible = entries.filter(r => first(r)[from] && first(r)[to]);
    const measure = fights => ({
      ...stats(fights.map(v => ({before:v[from], after:v[to]}))),
      triggered:fights.filter(v => v[to].triggered).length,
      overflow:fights.filter(v => v[to].flows).length,
      shattered:fights.filter(v => v[to].shattered).length,
    });
    return { from, to, first:measure(eligible.map(first)), all:measure(eligible.flatMap(r => Object.values(r.variants))) };
  }
  const changed = group.filter(r => r.moved);
  const rankLosses = group.flatMap(r => Object.entries(r.variants)
    .filter(([,v]) => v.middleOff?.won && !v.middle.won)
    .map(([encounter,v]) => ({ seed:r.seed, encounter, first:encounter === r.first,
      turnsBefore:v.middleOff.turns, turnsAfter:v.middle.turns, timeout:v.middle.timeout,
      shattered:v.middle.shattered })));
  const comparisons = [
    comparePlans('borrowOff','middleOff',changed), comparePlans('middleOff','middle'),
    comparePlans('borrow','middle',changed), comparePlans('pursuit','borrow'),
    ...['borrow','pursuit','regen','spark','chain'].map(k => comparePlans(k,`${k}Partner`)),
    ...['sharedRoot','sharedRootPartner','twinBolt','twinBoltPartner'].map(k=>comparePlans(`${k}Off`,k)),
  ];
  const split = key => [...new Set(group.map(r => r[key]))].map(value => ({
    [key]: value, ...stats(group.filter(r => r[key] === value).map(first)),
  }));
  assert.equal(rankLosses.length,comparisons[1].all.regressed);
  return { id, ...stats(group.map(first)), comparisons, rankLosses, byArt: split('art'), byWait: split('waited'),
    variants: [...new Set(group.flatMap(r => Object.keys(r.variants)))].map(encounter => ({
      encounter, ...stats(group.map(r => r.variants[encounter]).filter(Boolean)),
    })) };
});
if (process.argv.includes('--check-coverage')) {
  for (const group of summary) {
    assert.equal(group.pairs + missed.length, count);
    const generated = group.id === 'gear_wall_hard';
    assert.equal(group.variants.length, generated ? 2 : 6);
    assert.ok(group.byArt.some(r => r.art !== 'none') && group.byArt.some(r => r.art === 'none'));
    assert.equal(group.byWait.length, 2);
    assert.ok(group.comparisons[0].all.pairs > 0);
    for (const c of group.comparisons) assert.equal(c.all.pairs,c.first.pairs * (generated ? 1 : 6));
  }
  assert.ok(summary.find(s => s.id === 'gear_wall_hard').comparisons[1].all.shattered > 0);
}
console.table(summary.map(({ byArt, byWait, variants, comparisons, rankLosses, ...rest }) => rest));
console.table(summary.flatMap(s => s.comparisons.map(c => ({ id:s.id, from:c.from, to:c.to, ...c.all }))));
if (output) writeFileSync(output, JSON.stringify({ offset, count, missed, summary }, null, 2) + '\n');
