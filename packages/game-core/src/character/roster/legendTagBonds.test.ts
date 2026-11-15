import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInitialPlayer } from '../../save/player.js';
import { buildPlayerParty, placeUnit } from '../../formation/formation.js';
import { createBattle } from '../../combat/combat.js';
import { getProgress } from '../growth.js';
import {
  legendTagsFor,
  resolveActiveLegendTags,
} from './legendTagBonds.js';
import { ZHONGTU_ROSTER } from './zhongtuRoster.js';

describe('legendTagBonds', () => {
  it('legendary templates have tag data', () => {
    const legs = ZHONGTU_ROSTER.filter((e) => e.rarity === 'legendary' && e.id !== 'hero');
    const missing = legs.filter((e) => legendTagsFor(e.id).length === 0).map((e) => e.id);
    assert.equal(missing.length, 0, `missing tags: ${missing.join(', ')}`);
  });

  it('guanyu + zhaoyun activate loyal and war tags', () => {
    const active = resolveActiveLegendTags(['guanyu', 'zhaoyun']);
    const labels = active.map((a) => a.def.label);
    assert.ok(labels.includes('忠义千秋'));
    assert.ok(labels.includes('万世名将'));
  });

  it('battle applies tag bond combat bonuses', () => {
    let state = createInitialPlayer(55);
    for (const id of ['guanyu', 'zhaoyun']) {
      state = {
        ...state,
        roster: {
          ...state.roster,
          [id]: { ...getProgress(state, id), owned: true },
        },
      };
    }
    // 槽 2 为主角，换到 1 号格再补第三人
    state = placeUnit(placeUnit(state, 'guanyu', 1), 'zhaoyun', 3);
    const party = buildPlayerParty(state);
    const battle = createBattle(party, 999, 0);
    assert.ok(battle.log.some((l) => l.includes('忠义千秋')));
    assert.ok(battle.log.some((l) => l.includes('万世名将')));
    const guan = battle.player.units.find((u) => u.templateId === 'guanyu');
    assert.ok(guan && guan.finalDmgBonus > 0, 'tag members should gain final damage');
    assert.ok(guan.critRating > 0, 'war tag should add crit to tag holders');
  });
});
