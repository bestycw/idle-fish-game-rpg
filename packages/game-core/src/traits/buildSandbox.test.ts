import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LAW_CONVERTERS,
  MECHANISM_TAGS,
  analyzePlayerBuild,
  buildPlayerParty,
  createBattle,
  createInitialPlayer,
  describeLawCombo,
  listBuildingBlocks,
  loadOrCreatePlayer,
  persistPlayer,
  runAutoBattle,
  toggleActiveLaw,
  toggleWishlistMechanism,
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

describe('traits/buildSandbox free rule-crafting engine', () => {
  it('exposes 6 mechanism tags, 6 law converters, and all 15 pairwise emergent combos', () => {
    assert.equal(MECHANISM_TAGS.length, 6);
    assert.equal(LAW_CONVERTERS.length, 6);
    let comboCount = 0;
    for (let i = 0; i < LAW_CONVERTERS.length; i += 1) {
      for (let j = i + 1; j < LAW_CONVERTERS.length; j += 1) {
        const combo = describeLawCombo([LAW_CONVERTERS[i]!.id, LAW_CONVERTERS[j]!.id]);
        assert.ok(combo, `missing combo for ${LAW_CONVERTERS[i]!.id} + ${LAW_CONVERTERS[j]!.id}`);
        comboCount += 1;
      }
    }
    assert.equal(comboCount, 15);
    assert.ok(listBuildingBlocks('dot').length >= 5);
    assert.ok(listBuildingBlocks('heal_dmg').length >= 5);
  });

  it('toggles up to 2 laws + wishlist tags and persists across save reload', () => {
    const adapter = createMemoryAdapter();
    let p = createInitialPlayer(108);
    p = toggleActiveLaw(p, 'blood_frenzy').state;
    p = toggleActiveLaw(p, 'dot_battery').state;
    p = toggleWishlistMechanism(p, 'dot').state;
    p = toggleWishlistMechanism(p, 'heal_dmg').state;

    const analysis = analyzePlayerBuild(p);
    assert.equal(analysis.activeLaws.length, 2);
    assert.equal(analysis.lawCombo?.title, '极速血爆永动流');
    assert.ok(analysis.chains.some((c) => c.id === 'chain_bleed'));

    persistPlayer(adapter, p);
    const reloaded = loadOrCreatePlayer(adapter);
    assert.deepEqual(reloaded.activeLaws, ['blood_frenzy', 'dot_battery']);
    assert.deepEqual(reloaded.wishlistMechanisms, ['dot', 'heal_dmg']);
  });

  it('injects real battle effects for mirror_aegis + heal_reversal without rigid class locks', () => {
    let p = createInitialPlayer(19);
    p = toggleActiveLaw(p, 'mirror_aegis').state;
    p = toggleActiveLaw(p, 'heal_reversal').state;

    const party = buildPlayerParty(p);
    assert.equal(party[0]?.t3State?.activeLawsCsv, 'mirror_aegis,heal_reversal');

    const battle = createBattle(party, 19, 0);
    assert.ok(battle.log.some((line) => line.includes('【逆天法则·镜盾反噬 × 生杀逆转 → 毒盾奶不死炮台】')));
    assert.ok((battle.player.units[0]?.shield ?? 0) > 0);

    const finished = runAutoBattle(battle, 19);
    assert.ok(finished.turn >= 1);
  });
});
