import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer } from '../save/player.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { pickEncounterIndex } from '../dungeon/defs.js';
import { tryDisassemble } from '../equipment/disassemble.js';
import { equipItem } from '../equipment/equipment.js';
import type { PlayerState } from '../shared/types.js';
import { normalizeBattleSession, settleBattleSession, startBattleSession } from './battleSession.js';
import { scavengeChance, scavengeMisses, SCAVENGE_GUARANTEE } from './scavenge.js';
import { huntReceipt } from './huntReceipt.js';
import { realityView } from '../reality/growth.js';
import { huntOpening } from './huntOpening.js';

const ctx = {source:'dungeon', dungeonId:'gear_break_wall', returnTo:'hub', scavenge:true, id:'free'} as const;
function reload(state: PlayerState) {
  return loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(state)), save(){}, clear(){}});
}
function fixture() {
  const player = reload({...createInitialPlayer(2001), stamina:0, recruitChallengeProgress:59});
  const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex(ctx.dungeonId,0));
  return {player, battle};
}

test('只有体力不足、已开放的普通本、明确选择才可拾遗，不能混入塔、地区或高难', () => {
  const {player,battle} = fixture();
  assert.equal(startBattleSession(player,battle, {...ctx,scavenge:undefined}).ok,false);
  assert.equal(startBattleSession({...player,stamina:10},battle,ctx).ok,false);
  assert.equal(startBattleSession({...player,stamina:9},battle,ctx).ok,true);
  assert.equal(startBattleSession(player,battle,{...ctx,source:'chapter'}).ok,false);
  assert.equal(startBattleSession(player,battle,{...ctx,dungeonId:'gear_oil_well'}).ok,false);
  for (const dungeonId of ['gear_arrow_lane','gear_wall_hard','gear_wall_hell','gear_warden_rift','tower','gear_trial']) {
    const encounter = createBattle(buildPlayerParty(player),player.seed,pickEncounterIndex(dungeonId,0));
    assert.equal(startBattleSession(player,encounter,{...ctx,dungeonId}).ok,false,dungeonId);
  }
  const session = startBattleSession(player,battle,ctx).state.battleSession!;
  assert.equal(normalizeBattleSession({...session,staminaSpent:10}),undefined);
  assert.equal(normalizeBattleSession({...session,dungeonId:'gear_wall_hard'}),undefined);
  assert.equal(normalizeBattleSession({...session,scavenge:'true'}),undefined);
  for (const invalid of [-1, 1.5, 4, 99, NaN]) assert.equal(scavengeMisses({scavengeMisses:invalid}),0);
});

test('跨本和刷新保留未出货胜场，战败不清零，胜利只到账一次，分解不能套取资源', () => {
  const {player,battle} = fixture();
  const ready = {...player,scavengeMisses:3};
  const started = startBattleSession(ready,battle,{...ctx,repeatRemaining:4});
  const loss = reload(settleBattleSession(started.state,{...battle,status:'lost'},ctx.id).state);
  assert.equal(loss.battleSession?.repeatRemaining,0);
  assert.equal(scavengeChance(loss),1);
  const oil = createBattle(buildPlayerParty(loss),loss.seed,pickEncounterIndex('gear_oil_well',0));
  const next = startBattleSession(loss,oil,{...ctx,id:'oil',dungeonId:'gear_oil_well'});
  assert.ok(next.ok);
  const final = {...oil,status:'won' as const};
  const result = settleBattleSession(reload(next.state),final,'oil');
  assert.ok(result.applied);
  const state = reload(result.state);
  const item = state.battleSession!.settlement!.equipment!;
  assert.ok(item.scavenged);
  assert.equal(state.scavengeMisses,0);
  assert.equal(state.lastHuntId,'gear_oil_well');
  assert.equal(state.inventory.length,player.inventory.length+1);
  assert.equal(settleBattleSession(state,final,'oil').applied,false);
  assert.equal(tryDisassemble(equipItem(state,item.id,'hero'),item.id).ok,false);
  assert.deepEqual(tryDisassemble(state,item.id,'hero').reward,{gold:0,stones:0,fragments:0});
  const invested = {...state,inventory:state.inventory.map(i=>i.id === item.id ? {...i,enhanceLevel:5} : i)};
  assert.deepEqual(tryDisassemble(invested,item.id).reward,{gold:0,stones:4,fragments:0});
});

test('拾遗五连途中恢复体力仍不扣费，不切换奖励；批次结束后新场必须重新按当前体力开战', () => {
  const {player,battle} = fixture();
  let state = player;
  for (let remaining=4;remaining>=0;remaining--) {
    if (remaining === 3) {
      state = reload({...state,stamina:10});
      assert.equal(startBattleSession(state,battle,{...ctx,scavenge:undefined,repeatRemaining:3}).ok,false);
    }
    const id = `free-${remaining}`;
    const mode = huntOpening(state,ctx.dungeonId,ctx);
    assert.equal(mode.scavenge,true);
    assert.equal(mode.mixed,undefined);
    const next = createBattle(buildPlayerParty(state),state.seed,pickEncounterIndex(ctx.dungeonId,0),{mixed:mode.mixed});
    const opened = startBattleSession(state,next,{...ctx,id,repeatRemaining:remaining});
    assert.ok(opened.ok,opened.message);
    assert.equal(opened.state.battleSession?.staminaSpent,0);
    state = reload(settleBattleSession(opened.state,{...next,status:'won'},id).state);
    assert.equal(state.stamina,remaining === 4 ? 0 : 10);
    assert.equal(state.battleSession?.huntBatch?.wins,5-remaining);
    assert.ok(scavengeMisses(state)<SCAVENGE_GUARANTEE);
    assert.deepEqual(realityView(state), realityView(player));
    for (const key of ['currencies','recruitChallengeProgress','gold','roster','materials','equipmentFragments','enhanceStones','rerollDust'] as const) {
      assert.deepEqual(state[key],player[key],key);
    }
  }
  const receipt = huntReceipt(state)!;
  assert.ok(receipt.equipment?.scavenged);
  assert.equal(receipt.gold+receipt.ticket+receipt.characterExpPerMember,0);
  assert.equal(startBattleSession(state,battle,ctx).ok,false);
  const paid = startBattleSession(state,battle,{...ctx,scavenge:undefined,id:'paid'});
  assert.equal(paid.state.stamina,0);
  const settled = settleBattleSession(paid.state,{...battle,status:'won'},'paid').state;
  assert.equal(settled.scavengeMisses,state.scavengeMisses);
  assert.equal(settled.battleSession?.huntBatch,undefined);
  assert.equal(settled.currencies.ticket,player.currencies.ticket+1);
  assert.equal(settled.recruitChallengeProgress,9);
  assert.equal(settled.battleSession?.settlement?.equipment?.scavenged,undefined);
});
