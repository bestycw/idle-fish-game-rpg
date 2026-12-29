import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAUSAL_CAUSES,
  CAUSAL_EFFECTS,
  CAUSAL_MODIFIERS,
  buildCausalGraph,
  buildPlayerParty,
  createBattle,
  createInitialPlayer,
  loadOrCreatePlayer,
  persistPlayer,
  removeCustomLawAtSlot,
  runAutoBattle,
  setCustomLawAtSlot,
  type PlayerState,
  type SaveAdapter,
} from '../index.js';

function createMemoryAdapter(): SaveAdapter {
  let raw: string | null = null;
  return {
    load() {
      return raw ? (JSON.parse(raw) as PlayerState) : null;
    },
    save(state: PlayerState) {
      raw = JSON.stringify(state);
    },
    clear() {
      raw = null;
    },
  };
}

describe('traits/causalForge zero-enumeration Cause×Effect×Modifier engine', () => {
  it('auto-discovers multi-step chains and closed feedback loops purely by graph edges', () => {
    assert.equal(CAUSAL_CAUSES.length, 9);
    assert.equal(CAUSAL_EFFECTS.length, 11);
    assert.equal(CAUSAL_MODIFIERS.length, 6);

    let p = { ...createInitialPlayer(77), wins: 4, chapterCleared: 2 };
    // 玩家自创开发者未枚举的套路：暴击 → 全队回血（产溢疗）→ 溢疗 → 叠流血·十字（产挂异常）→ 挂异常 → 引爆异常
    p = setCustomLawAtSlot(p, 0, { cause: 'on_crit', effect: 'heal_party', modifier: 'none' }).state;
    p = setCustomLawAtSlot(p, 1, { cause: 'on_overheal', effect: 'apply_bleed', modifier: 'cross' }).state;
    p = setCustomLawAtSlot(p, 2, { cause: 'on_dot_apply', effect: 'detonate_dot', modifier: 'pierce' }).state;

    const graph = buildCausalGraph(p);
    assert.ok(graph.edges.some((e) => e.viaEvent === 'on_overheal'));
    assert.ok(graph.edges.some((e) => e.viaEvent === 'on_dot_apply'));
    assert.ok(graph.longestChain.length >= 3);

    // 玩家自创闭环永动机：己盾碎 → 唤影分身 ♻ 分身散 → 续命护盾
    let loopP = { ...createInitialPlayer(88), wins: 4, chapterCleared: 2 };
    loopP = setCustomLawAtSlot(loopP, 0, { cause: 'on_ally_shield_break', effect: 'summon_shade', modifier: 'none' }).state;
    loopP = setCustomLawAtSlot(loopP, 1, { cause: 'on_shadow_vanish', effect: 'grant_shield', modifier: 'none' }).state;
    const loopGraph = buildCausalGraph(loopP);
    assert.equal(loopGraph.hasClosedLoop, true);
  });

  it('persists customLaws across save reload and supports slot removal', () => {
    const adapter = createMemoryAdapter();
    let p = { ...createInitialPlayer(55), wins: 3 };
    p = setCustomLawAtSlot(p, 0, { cause: 'on_crit', effect: 'apply_bleed', modifier: 'cross' }).state;
    p = setCustomLawAtSlot(p, 1, { cause: 'on_dot_apply', effect: 'grant_qi', modifier: 'none' }).state;
    persistPlayer(adapter, p);

    const reloaded = loadOrCreatePlayer(adapter);
    assert.equal(reloaded.customLaws?.length, 2);
    assert.equal(reloaded.customLaws?.[0]?.cause, 'on_crit');
    assert.equal(reloaded.customLaws?.[1]?.effect, 'grant_qi');

    const afterRemove = removeCustomLawAtSlot(reloaded, 0).state;
    assert.equal(afterRemove.customLaws?.length, 1);
    assert.equal(afterRemove.customLaws?.[0]?.effect, 'grant_qi');
  });

  it('executes custom Cause×Effect×Modifier rules live in battle and chains overheal -> bleed', () => {
    let p = { ...createInitialPlayer(42), wins: 4, chapterCleared: 2 };
    p = setCustomLawAtSlot(p, 0, { cause: 'on_crit', effect: 'heal_party', modifier: 'none' }).state;
    p = setCustomLawAtSlot(p, 1, { cause: 'on_overheal', effect: 'apply_bleed', modifier: 'cross' }).state;

    const party = buildPlayerParty(p);
    // 确保主角必暴击以确定性验证真实链路触发
    party[0]!.critRating = 200;
    const battle = createBattle(party, 42, 0);
    assert.ok(battle.log.some((line) => line.includes('【自编因果法阵生效】')));

    const finished = runAutoBattle(battle, 42);
    const hasCustomHeal = finished.events.some((ev) => String(ev.payload.artReport ?? '').includes('自编法阵1·全队回血'));
    const hasChainedBleed = finished.events.some((ev) => String(ev.payload.artReport ?? '').includes('自编法阵2·叠流血'));
    assert.ok(hasCustomHeal, 'expected custom law 1 (crit -> heal_party) to fire live in battle');
    assert.ok(hasChainedBleed, 'expected chained custom law 2 (overheal -> apply_bleed) to fire live from law 1 overflow');
  });
});
