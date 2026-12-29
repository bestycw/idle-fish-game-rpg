import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createBattle, runAutoBattle, stepAuto } from './combat.js';
import {
  CHAIN_DECAY_FACTORS,
  MAX_CHAIN_DEPTH,
  scaleChainValue,
} from './ruleBus.js';
import {
  DAO_RESONANCES,
  findUnitResonances,
} from '../traits/daoResonances.js';
import {
  CLUE_REVEAL_MINDSET_COST,
  ENLIGHTENMENT_TRIALS,
  normalizeDaoCodex,
  revealDaoClue,
  settleDaoProgress,
} from '../traits/enlightenment.js';
import { ARTS, prepareShadows, setArt, type Art } from '../traits/shadows.js';
import { createInitialPlayer } from '../save/player.js';
import { grantStarterEquipmentKit } from '../equipment/starterKit.js';
import { createUnitFromTemplate } from '../character/factory.js';
import { getTemplate } from '../character/templates.js';
import { buildPlayerParty } from '../formation/formation.js';
import { forgeWeaponSpirit } from '../equipment/weaponSpirit.js';
import { generateEquipment } from '../equipment/generate.js';
import { createRng } from '../shared/rng.js';
import { EMPTY_SETTLEMENT } from '../reward/battleSettlement.js';
import { supportsHuntTraits } from '../dungeon/gearDungeons.js';
import type { GridSlot, PlayerState, UnitRuntime } from '../shared/types.js';

function makeUnit(templateId: string, slot: GridSlot, extra?: Partial<UnitRuntime>): UnitRuntime {
  const u = createUnitFromTemplate(getTemplate(templateId)!, slot);
  return {
    ...u,
    atk: 120,
    maxHp: 600,
    hp: 600,
    spd: 20,
    ...extra,
  };
}

describe('CombatRuleBus & 20 Dao Resonances', () => {
  it('registers exactly 20 distinct resonances with valid ARTS pairs and two-tier clues', () => {
    assert.equal(DAO_RESONANCES.length, 20);
    const ids = new Set(DAO_RESONANCES.map((r) => r.id));
    assert.equal(ids.size, 20);
    for (const r of DAO_RESONANCES) {
      assert.equal(r.needs.length, 2);
      for (const k of r.needs) {
        assert.ok(Object.hasOwn(ARTS, k), `unknown art key ${k} in ${r.id}`);
      }
      assert.ok(r.clue.length > 0 && r.plainHint.length > 0, `missing clue in ${r.id}`);
    }
  });

  it('enforces chain decay 100% / 75% / 50% and MAX_CHAIN_DEPTH = 3', () => {
    assert.equal(MAX_CHAIN_DEPTH, 3);
    assert.deepEqual([...CHAIN_DECAY_FACTORS], [1, 0.75, 0.5]);
    assert.equal(scaleChainValue(100, 1), 100);
    assert.equal(scaleChainValue(100, 2), 75);
    assert.equal(scaleChainValue(100, 3), 50);
  });

  it('unlocks hunt traits across all hard/hell/rift gear dungeons while keeping scavenge off', () => {
    for (const id of ['gear_break_wall', 'gear_wall_hard', 'gear_wall_hell', 'gear_shield_bastion', 'gear_warden_rift']) {
      assert.equal(supportsHuntTraits(id, false), true);
      assert.equal(supportsHuntTraits(id, true), false);
    }
  });

  it('weapon spirit breaking an enemy shield triggers shadowTempest via CombatRuleBus', () => {
    let p: PlayerState = grantStarterEquipmentKit(createInitialPlayer(42));
    const spareWeapon = generateEquipment(createRng(7), 'weapon', { itemLevel: 30, rarity: 'epic' });
    spareWeapon.baseStats.atk = 180;
    p = {
      ...p,
      inventory: [...p.inventory, spareWeapon],
      materials: { ...p.materials, mat_ore_spirit: 1 },
      twin: { hasTwin: true, learned: ['regen', 'chain'], twists: ['lastShot', 'torrent', 'circuit'] },
    };
    const forged = forgeWeaponSpirit(p, spareWeapon.id, 'hero');
    assert.ok(forged.ok);
    p = forged.state;
    const heroWeaponId = p.characterEquip?.hero?.weapon;
    assert.ok(heroWeaponId);
    p = setArt(p, 'hero', 'borrow');
    p = setArt(p, heroWeaponId!, 'conduct');

    const party = buildPlayerParty(p);
    const battle = createBattle(party, 42, 0);
    prepareShadows(p, battle);
    const hero = battle.player.units.find((u) => u.templateId === 'hero')!;
    hero.qi = hero.maxQi;
    hero.spd = 999;
    // 去掉主角招牌的驱散，确保护盾留到剑灵应招一击时被剑灵亲手震碎
    hero.skill = { ...hero.skill, aiWeight: 1, multiplier: 0.2, effects: [], softModes: [] };
    const spirit = battle.player.units.find((u) => u.weaponSpiritOf === hero.uid)!;
    assert.ok(spirit);
    const foe = battle.enemy.units[0]!;
    foe.slot = spirit.slot;
    foe.hp = foe.maxHp = 2000;
    foe.shield = 25;
    hero.atk = 5;
    spirit.atk = 200;

    const after = stepAuto(battle, 42);
    const fired = after.events.find((e) => e.payload.resonanceId === 'shadowTempest');
    assert.ok(fired, 'expected shadowTempest to trigger when weapon spirit breaks shield');
    assert.equal(fired.payload.resonanceName, '雷影分身');
    assert.ok(typeof fired.payload.chainGroupId === 'string');
  });

  it('triggers mirrorThunder, crimsonMirror, and phoenixThunder in real combat', () => {
    // 1. mirrorThunder (spark + reflect)
    const striker = makeUnit('zhaoyun', 2, {
      traitArts: ['spark', 'reflect'],
      t3State: { spark: true, daoResonances: 'mirrorThunder' },
      spd: 999,
    });
    const b1 = createBattle([striker], 101, 0);
    b1.enemy.units[0]!.hp = b1.enemy.units[0]!.maxHp = 2000;
    const a1 = stepAuto(b1, 101);
    assert.ok(a1.events.some((e) => e.payload.resonanceId === 'mirrorThunder'));

    // 2. crimsonMirror (torrent + reflect) on overheal
    const healer = makeUnit('huatuo', 8, {
      traitArts: ['torrent', 'reflect'],
      t3State: { torrent: true, daoResonances: 'crimsonMirror' },
      qi: 100,
      spd: 999,
    });
    healer.skill = { ...healer.skill, aiWeight: 1 };
    const ally = makeUnit('zhangfei', 1, { maxHp: 500, hp: 490 });
    const b2 = createBattle([ally, healer], 202, 0);
    // 让队友刚好差一点血以触发治疗且产生溢疗
    b2.player.units[0]!.hp = Math.floor(b2.player.units[0]!.maxHp * 0.65);
    b2.player.units[1]!.atk = 500;
    b2.player.units[1]!.qi = b2.player.units[1]!.maxQi;
    b2.enemy.units[0]!.hp = b2.enemy.units[0]!.maxHp = 3000;
    const a2 = stepAuto(b2, 202);
    assert.ok(a2.events.some((e) => e.payload.resonanceId === 'crimsonMirror'));

    // 3. phoenixThunder (spark + returnSoul) on revive
    const phoenix = makeUnit('wukong', 1, {
      traitArts: ['spark', 'returnSoul'],
      t3State: { returnSoul: 'waiting', daoResonances: 'phoenixThunder' },
      dead: true,
      hp: 0,
    });
    const savior = makeUnit('huatuo', 8, { qi: 100, spd: 999 });
    savior.skill = { ...savior.skill, aiWeight: 1 };
    const hurtMate = makeUnit('zhangfei', 2, { maxHp: 500, hp: 200 });
    const b3 = createBattle([phoenix, hurtMate, savior], 303, 0);
    b3.player.units[0]!.dead = true;
    b3.player.units[0]!.hp = 0;
    b3.player.units[0]!.t3State = { returnSoul: 'waiting', daoResonances: 'phoenixThunder' };
    b3.player.units[1]!.hp = Math.floor(b3.player.units[1]!.maxHp * 0.5);
    b3.player.units[2]!.qi = b3.player.units[2]!.maxQi;
    const a3 = stepAuto(b3, 303);
    assert.ok(a3.events.some((e) => e.payload.resonanceId === 'phoenixThunder'));
  });

  it('tracks 《道藏》 discovery, two-tier clue reveal with mindset, and battlefield enlightenment', () => {
    let p = createInitialPlayer(99);
    const striker = makeUnit('zhaoyun', 2, {
      traitArts: ['spark', 'reflect'],
      t3State: { spark: true, daoResonances: 'mirrorThunder' },
      atk: 400,
    });
    const battle = createBattle([striker], 99, 0);
    const finished = runAutoBattle(battle, 99);
    assert.equal(finished.status, 'won');

    const { state: after1, settlement: s1 } = settleDaoProgress(p, finished, { ...EMPTY_SETTLEMENT });
    assert.ok(s1.discoveredResonances?.includes('mirrorThunder'));
    assert.ok(normalizeDaoCodex(after1.daoCodex).discoveredResonances.includes('mirrorThunder'));
    assert.equal(normalizeDaoCodex(after1.daoCodex).mindset, 1);

    // 消耗心境值展开二级线索（不足 2 时拒绝，达到 2 时扣减并记录）
    assert.equal(revealDaoClue(after1, ENLIGHTENMENT_TRIALS[0]!.id).ok, false);
    const rich = {
      ...after1,
      daoCodex: { ...normalizeDaoCodex(after1.daoCodex), mindset: CLUE_REVEAL_MINDSET_COST },
    };
    const revealed = revealDaoClue(rich, ENLIGHTENMENT_TRIALS[0]!.id);
    assert.equal(revealed.ok, true);
    assert.equal(normalizeDaoCodex(revealed.state.daoCodex).mindset, 0);
    assert.ok(normalizeDaoCodex(revealed.state.daoCodex).revealedClues.includes(ENLIGHTENMENT_TRIALS[0]!.id));
  });

  it('passes 10,000 randomized high-chain fuzz battles with 0 infinite loops, 0 NaN, and >=5 winning resonance builds', () => {
    const personArts = (Object.keys(ARTS) as Art['key'][]).filter((k) => ARTS[k].slot === 'person');
    const weaponArts = (Object.keys(ARTS) as Art['key'][]).filter((k) => ARTS[k].slot === 'weapon');
    const chestArts = (Object.keys(ARTS) as Art['key'][]).filter((k) => ARTS[k].slot === 'chest');
    const pool = ['hero', 'zhangfei', 'zhaoyun', 'wukong', 'huatuo', 'zhuge', 'guanyu', 'nezha', 'change'];
    const winningResonances = new Set<string>();
    const totalFuzz = 10_000;

    for (let seed = 1; seed <= totalFuzz; seed++) {
      const rng = createRng(seed * 7919 + 17);
      const count = 2 + (seed % 3); // 2–4 人快速高密度交锋
      const usedSlots = new Set<GridSlot>();
      const units: UnitRuntime[] = [];
      for (let i = 0; i < count; i++) {
        let slot = ((rng.int(1, 9)) as GridSlot);
        while (usedSlots.has(slot)) slot = (((slot % 9) + 1) as GridSlot);
        usedSlots.add(slot);
        const tpl = pool[(seed + i * 3) % pool.length]!;
        const pArt = rng.pick(personArts);
        const wArt = rng.pick(weaponArts);
        const cArt = rng.pick(chestArts);
        const keys: Art['key'][] = [pArt, wArt, cArt];
        const resIds = findUnitResonances(keys).map((r) => r.id);
        units.push(
          makeUnit(tpl, slot, {
            atk: 80 + (seed % 60),
            maxHp: 360 + (seed % 180),
            hp: 360 + (seed % 180),
            traitArts: keys,
            t3State: {
              ...(resIds.length ? { daoResonances: resIds.join(',') } : {}),
              spark: pArt === 'spark' || pArt === 'circuit',
              circuit: pArt === 'circuit',
              conduct: wArt === 'conduct',
              torrent: pArt === 'torrent',
              spring: pArt === 'spring',
              flow: cArt === 'flow',
              returnSoul: cArt === 'returnSoul',
            },
            shadowGuard: cArt === 'guard',
            shadowRaise: wArt === 'raise',
            reflection: wArt === 'reflect',
          }),
        );
      }

      const battle = createBattle(units, seed, seed % 5, { pressure: 0.9 });
      // 给首个敌人加一点护盾以便触发破盾共鸣
      if (battle.enemy.units[0]) battle.enemy.units[0].shield += 60;
      const done = runAutoBattle(battle, seed, 240);

      assert.ok(done.status === 'won' || done.status === 'lost', `seed ${seed} did not terminate`);
      for (const u of [...done.player.units, ...done.enemy.units]) {
        assert.ok(Number.isFinite(u.hp) && u.hp >= 0, `seed ${seed} invalid hp ${u.hp}`);
        assert.ok(Number.isFinite(u.shield) && u.shield >= 0, `seed ${seed} invalid shield ${u.shield}`);
        assert.ok(Number.isFinite(u.qi) && u.qi >= 0, `seed ${seed} invalid qi ${u.qi}`);
      }
      if (done.status === 'won') {
        for (const ev of done.events) {
          if (typeof ev.payload.resonanceId === 'string') {
            winningResonances.add(ev.payload.resonanceId);
          }
        }
      }
    }

    assert.ok(
      winningResonances.size >= 5,
      `expected >=5 distinct winning resonance builds in 10k fuzz, got ${winningResonances.size}: ${[...winningResonances].join(',')}`,
    );
  });
});
