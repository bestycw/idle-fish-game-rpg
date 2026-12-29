/** 固定策略模拟；成长档取自正式地区流程，刷装预算另用同档试战，不代表真人行为。 */
import assert from 'node:assert/strict';
import * as c from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

function trial(player, dungeonId, mirror = false) {
  const battle = c.createBattle(c.buildPlayerParty(player), player.seed + player.wins,
    c.pickUnlockedEncounterIndex(player, dungeonId, player.encounterIndex),
    { pressure: c.gearDungeonBattlePressure(dungeonId), rollEncounterModifiers: true });
  const opened = c.startBattleSession(player, battle, { id: `sim-${player.seed}`, dungeonId,
    source: 'dungeon', returnTo: 'hub', mirror: mirror || undefined });
  assert.ok(opened.ok, opened.message);
  const session = opened.state.battleSession;
  const final = c.runAutoBattle(session.battle, session.seed);
  return { final, state: c.settleBattleSession(opened.state, final, session.id).state };
}
const arrow = { samples: 100, unlocked: 0, eligible: 0, wins: [0,0,0], saved: 0, casts: 0, flipped: 0, reversed: 0 };
const hunt = { images: 0, wins: [0, 0], pieces: [0, 0], upgrades: [0, 0], disposable: [0, 0], swapped: 0 };
const geared = { samples: 0, images: 0, wins: [0, 0], upgrades: [0,0], swapped: 0 };
const discoveries = {};
for (const id of c.variantIds) discoveries[id] = { eligible: 0, by5: 0, by10: 0, by30: 0 };
for (let i = 0; i < 100; i++) {
  const seed = 7 + i * 997;
  const initial = { ...c.loadOrCreatePlayer({load: () => c.createInitialPlayer(seed), save() {}, clear() {}}), twin: {} };
  const wall = [trial(initial, c.TWIN.source), trial(initial, c.TWIN.source, true)];
  if (wall[1].final.mirrorUid) hunt.images++;
  for (const [j, { final, state }] of wall.entries()) {
    if (final.status !== 'won') continue;
    hunt.wins[j]++;
    let result = state;
    const offer = state.battleSession.mirrorOffers?.[0];
    if (offer && c.itemPower(offer.alternative) > c.itemPower(c.mirrorOriginal(state, offer))) {
      result = c.swapMirror(state, offer.originalId);
      hunt.swapped++;
    }
    const items = result.inventory.slice(initial.inventory.length);
    hunt.pieces[j] += items.length;
    const safe = new Set(c.cleanupCandidates(result).map(row => row.item.id));
    hunt.disposable[j] += items.filter(e => safe.has(e.id)).length;
    hunt.upgrades[j] += items.filter(e => Object.keys(result.formation).some(id =>
      c.equipmentFitPreview(result, id, e.id)?.safeReferenceUpgrade)).length;
  }
  if ([10,30,100].includes(i + 1)) console.log('同体力独立首战', i + 1, JSON.stringify(hunt));
  let kit = initial;
  for (let n = 0; n < 5; n++) {
    kit = c.clearBattleSession(trial(kit, c.TWIN.source).state);
    for (const id of Object.keys(kit.formation)) kit = c.autoEquipBest(kit, id).state;
  }
  geared.samples++;
  for (const [j, mirror] of [false,true].entries()) {
    const { final, state } = trial(kit, c.TWIN.source, mirror);
    if (final.mirrorUid) geared.images++;
    if (final.status !== 'won') continue;
    geared.wins[j]++;
    const offer = state.battleSession.mirrorOffers?.[0];
    const fit = (p,e) => Object.keys(p.formation).some(id => c.equipmentFitPreview(p,id,e.id)?.safeReferenceUpgrade);
    let result = state;
    if (offer) {
      const swap = c.swapMirror(state, offer.originalId);
      if (!fit(state,c.mirrorOriginal(state,offer)) && fit(swap,offer.alternative)) {
        result = swap;
        geared.swapped++;
      }
    }
    geared.upgrades[j] += result.inventory.slice(kit.inventory.length).filter(e => fit(result,e)).length;
  }
  const p = regionalGrowthJourney(seed).entries[3];
  if (!p || !c.isContentUnlocked(p, 'dungeon', 'gear_arrow_lane')) continue;
  arrow.unlocked++;
  for (const id of c.variantIds) {
    if (p.twin?.learned?.includes(id)) continue;
    const stats = discoveries[id];
    stats.eligible++;
    // 假设每场取胜，只检查首次见到目标异种的时间，不等于领悟。
    let sim = p;
    for (let n = 0; n < 30; n++) {
      const wild = c.wildEncounter(sim, c.VARIANTS[id].source);
      sim = c.settleWild({...sim,seed:sim.seed+1,wins:sim.wins+1},{wild},true,c.EMPTY_SETTLEMENT).state;
      if (wild?.id !== id) continue;
      for (const limit of [5,10,30]) if (n < limit) stats[`by${limit}`]++;
      break;
    }
  }
  if (!c.knowsTwin(p)) continue;
  const party = c.previewPartyForTraits(p);
  const owner = party.find(u => p.characterEquip[u.templateId]?.chest && c.twinNeighbor(party, u));
  if (!owner || c.getStaminaView(p).current < 10) continue;
  arrow.eligible++;
  const recipient = c.twinNeighbor(party, owner).templateId;
  const fights = [undefined, { kind:'person', id:owner.templateId },
    { kind:'chest', id:p.characterEquip[owner.templateId].chest }].map((binding,j) => {
    const { final } = trial(c.bindTwin(p, binding), 'gear_arrow_lane');
    arrow.wins[j] += Number(final.status === 'won');
    return final;
  });
  const [a,,b] = fights.map(f => f.player.units.find(u => u.templateId === recipient));
  if (!a.hp && b.hp) arrow.saved++;
  if ((a.skillCastCount ?? 0) < (b.skillCastCount ?? 0)) arrow.casts++;
  if (fights[0].status === 'lost' && fights[2].status === 'won') arrow.flipped++;
  if (fights[0].status === 'won' && fights[2].status === 'lost') arrow.reversed++;
}
console.log('五场配装后', geared, '第三区入口 · 落鸦矢道', arrow, '异种可见性（假设全胜）', discoveries);
