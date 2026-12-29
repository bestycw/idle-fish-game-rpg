import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { mock } from 'node:test';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkBattle, checkParty, checkSameEncounter, roleFormation } from './lib/five-party.mjs';

const EPOCH = Date.UTC(2026, 10, 1, 12);
const DAY = 24 * g.GATHER_HOUR;
const CHECKPOINTS = [7, 30];
const HARD = ['gear_wall_hard', 'gear_arrow_hard', 'gear_raider_hard'];
const NORMAL = ['gear_break_wall', 'gear_oil_well', 'gear_arrow_lane'];
const ROUTES = ['hunt', 'workshop', 'mirror'];
const sum = (xs, pick) => xs.reduce((n, x) => n + pick(x), 0);
const increment = (record, key, amount = 1) => { record[key] = (record[key] ?? 0) + amount; };
const material = (p, key) => p.materials?.[key] ?? 0;
const stock = p => ({
  herbs: material(p, g.HERB_ID), fragments: p.equipmentFragments ?? 0,
  stones: p.enhanceStones ?? 0, gold: p.gold, ore: material(p, g.SPIRIT_ORE_ID),
  basic: material(p, g.BREW_PILL_ID), advanced: material(p, g.ADVANCED_PILL_ID),
  high: material(p, 'exp_pill_3'), special: material(p, 'exp_pill_4'),
  xiuwei: p.currencies.xiuwei, items: p.inventory.length,
});
const partyIds = p => Object.keys(p.formation);
const worn = p => new Set(partyIds(p).flatMap(id => Object.values(p.characterEquip[id] ?? {})));
const signature = item => Boolean(item.ruleId || item.inheritance || g.isNamedGear(item));

function opening(p, id, bait) {
  const { mixed, retryIndex, retryModifiers } = g.huntOpening(p, id, { scavenge: false, mirrorBait: bait });
  const index = retryIndex ?? g.pickUnlockedEncounterIndex(p, id, p.encounterIndex);
  return g.createBattle(g.buildPlayerParty(p), p.seed + p.wins, index, {
    pressure: g.gearDungeonBattlePressure(id), mixed, encounterModifierIds: retryModifiers,
    rollEncounterModifiers: true, ...g.gearSquadOptions(id),
  });
}

function play(p, id, key, remaining, bait = false) {
  const base = opening(p, id, bait);
  const prep = g.startBattleSession(p, base, {
    id: key, source: 'dungeon', dungeonId: id, returnTo: 'trials',
    repeatRemaining: remaining, mirrorBait: bait || undefined,
  });
  assert.ok(prep.ok, prep.message);
  const s = prep.state.battleSession;
  const cost = g.staminaCostForDungeon(id);
  assert.equal(p.stamina - prep.state.stamina, cost, '开战只扣本场体力，不在同一时刻回体');
  if (bait) {
    assert.ok(!prep.state.mirrorBait && s.battle.enemy.units.some(unit => unit.weaponSpiritOf));
    assert.equal(material(p, g.HERB_ID), material(prep.state, g.HERB_ID), '炼饵已扣草，开战不能重复扣');
  }
  const battle = g.runAutoBattle(s.battle, s.seed);
  const after = g.settleBattleSession(prep.state, battle, s.id);
  assert.ok(after.applied);
  const next = after.state;
  const win = battle.status === 'won';
  const receipt = next.battleSession.settlement;
  const loot = [receipt.equipment, ...receipt.bonusEquipment].filter(Boolean);
  if (!win) {
    assert.equal(next.battleSession.repeatRemaining, 0, '首败中断批次');
    assert.equal(loot.length, 0);
    assert.deepEqual(stock(next), stock(prep.state), '战败不发材料或扣回已有奖励');
  }
  assert.equal(next.stamina, prep.state.stamina);
  assert.equal(next.inventory.length - p.inventory.length, loot.length);
  assert.equal(next.wins - p.wins, Number(win));
  const timeout = !win && battle.events.some(event => event.code === 'battle_end' && event.payload.reason === 'timeout');
  return { base, session: s, battle, cost, win, timeout, next, loot };
}

function pickForge(p) {
  if ((p.equipmentFragments ?? 0) < g.SET_FORGE_COST) return;
  return partyIds(p).flatMap(id => {
    const load = g.characterLoadout(p, id);
    return g.SET_DEFS.flatMap(set => {
      const plan = g.setForgePlan(p, id, set.id);
      return plan.slots.flatMap(slot => {
        if (!slot.gainedBonuses.length || slot.lostBonuses.length || slot.availableId) return [];
        const old = load.find(i => i.slot === slot.slot);
        if (old && (old.favorite || old.setId || old.effectAffixId || old.enhanceLevel ||
          old.conditions?.length || signature(old) || g.artOn(p, old.id))) return [];
        return [{ id, set: set.id, slot: slot.slot, count: plan.count, occupied: Boolean(old), level: old?.itemLevel ?? 0 }];
      });
    });
  }).sort((a,b) => Number(a.occupied)-Number(b.occupied) || b.count-a.count || a.level-b.level)[0];
}

function snapshot(state) {
  let save;
  const adapter = { load: () => JSON.parse(save), save: p => { save = JSON.stringify(p); } };
  g.persistPlayer(adapter, state);
  const loaded = g.loadOrCreatePlayer(adapter);
  assert.deepEqual(stock(loaded), stock(state), '重进不能改变库存');
  for (const key of ['formation', 'characterEquip', 'seed', 'stamina', 'gathering', 'weaponSpirit', 'mirrorBait']) {
    assert.deepEqual(loaded[key], state[key], `重进后不应丢失 ${key}`);
  }
  return loaded;
}

function simulate(seed, initial, route) {
  let p = g.clearBattleSession(structuredClone(initial));
  const openedStock = stock(p);
  const availableHard = HARD.filter(id => g.isContentUnlocked(p, 'dungeon', id));
  const availableNormal = NORMAL.filter(id => g.isContentUnlocked(p, 'dungeon', id));
  const stats = {
    budget: 0, huntStamina: 0, mineStamina: 0, unspent: 0, fights: 0, wins: 0, timeouts: 0,
    hardFights: 0, hardWins: 0, normalBatches: 0, attemptedFive: 0, batchFiveWon: 0, fieldChanges: 0,
    gathered: 0, cleaned: 0, forged: 0, mines: 0, spirits: 0, spiritFights: 0,
    advancedUses: 0, pillLevels: 0, missingPillDays: 0, spentBaitBlockedPillDays: 0,
    baits: 0, baitWins: 0, baitPairs: 0, baitPairedLoss: 0, baitPairedFlip: 0, baitPairedSlower: 0,
    baitPairedFaster: 0, baitBonus: 0, dayOfFirstHardWin: null, dayOfFirstSpirit: null,
  };
  const gained = new Map(), used = new Set(), ledger = {}, quality = {}, targets = {}, milestones = {};
  const examples = {};
  let moved = false;
  const isCraft = route !== 'hunt';
  const isBait = route === 'mirror';

  function change(action, next) {
    const before = stock(p), after = stock(next);
    const delta = ledger[action] ??= {};
    for (const key of Object.keys(before)) if (before[key] !== after[key]) increment(delta, key, after[key] - before[key]);
    p = next;
  }

  function track(item, kind) {
    assert.ok(!gained.has(item.id), '不能重复统计同一件装备');
    if (kind !== 'forge') increment(quality, `${kind}:${item.rarity}`);
    gained.set(item.id, { kind, rarity: item.rarity, itemLevel: item.itemLevel, signature: signature(item) });
  }

  function equipDrops(ids) {
    if (!ids.size) return;
    for (const id of partyIds(p)) p = g.autoEquipBest(p, id, ids).state;
    for (const id of worn(p)) if (ids.has(id)) used.add(id);
  }

  function recordFight(result, id, day, bait = false) {
    const hard = g.getGearDungeon(id).tier === 'hard';
    const group = targets[id] ??= { fights: 0, wins: 0 };
    group.fights++;
    group.wins += Number(result.win);
    stats.fights++;
    stats.wins += Number(result.win);
    stats.timeouts += Number(result.timeout);
    stats.huntStamina += result.cost;
    if (result.session.battle.player.units.some(unit => unit.weaponSpiritOf)) stats.spiritFights++;
    if (hard) {
      stats.hardFights++;
      stats.hardWins += Number(result.win);
      if (result.win) stats.dayOfFirstHardWin ??= day;
    }
    if (bait) {
      stats.baits++;
      stats.baitWins += Number(result.win);
    }
    for (const item of result.loot) {
      const bonus = item.id.startsWith('bait_');
      assert.ok(!bonus || bait, '额外镜饵掉落不能混入普通轮');
      stats.baitBonus += Number(bonus);
      track(item, bonus ? 'bait' : hard ? 'hard' : 'normal');
    }
    change(result.win ? 'huntWins' : 'huntLosses', result.next);
  }

  function runBatch(id, day, count) {
    stats.normalBatches++;
    stats.attemptedFive += Number(count === 5);
    const ids = new Set();
    let wins = 0;
    for (let i = 0; i < count; i++) {
      const result = play(p, id, `regular-${day}-${stats.fights}`, count-i-1);
      recordFight(result, id, day);
      result.loot.forEach(item => ids.add(item.id));
      if (!result.win) break;
      wins++;
    }
    stats.batchFiveWon += Number(wins === 5);
    p = g.clearBattleSession(p);
    equipDrops(ids);
    return wins === count;
  }

  function train(spentBait) {
    // 两路线都能吃猎装掉的成药。工坊每天最多额外炼服一次，不追着战斗回合数挑目标。
    const ids = partyIds(p).sort((a,b) => p.roster[a].level - p.roster[b].level);
    let crafted = false, needsHerbs = false;
    for (const id of ids) {
      const plan = g.pillStepPreview(p, id);
      if (!plan) continue;
      const stocked = g.levelUpWithExpPills(p, id, 1);
      if (stocked.ok) {
        stats.pillLevels += stocked.levelsGained;
        change('stockedPills', stocked.state);
        continue;
      }
      if (crafted || !isCraft) continue;
      let next = p, advanced = false;
      const recipe = g.brewPreview(p, g.ADVANCED_PILL_ID);
      const needs = g.expNeededForLevels(p, id, 1);
      const high = recipe.unlocked && recipe.unitCost < plan.cost && recipe.exp >= needs;
      if (high && recipe.count > 0) {
        next = g.brewAndTakeAdvanced(p, id);
        advanced = next !== p;
      }
      if (next === p && !plan.missing) {
        const result = g.takePillStep(p, id);
        assert.ok(result.ok);
        next = result.state;
      }
      if (next === p) needsHerbs = true;
      if (next !== p) {
        crafted = true;
        stats.advancedUses += Number(advanced);
        stats.pillLevels += next.roster[id].level - p.roster[id].level;
        change(advanced ? 'brewAdvanced' : 'brewBasic', next);
      }
    }
    if (!needsHerbs || crafted) return;
    stats.missingPillDays++;
    if (!spentBait) return;
    const herbsIfSaved = material(p, g.HERB_ID) + g.MIRROR_BAIT_HERB_COST;
    const couldReplenish = ids.some(id => {
      const plan = g.pillStepPreview(p, id);
      if (!plan?.missing) return false;
      const high = g.brewPreview(p, g.ADVANCED_PILL_ID);
      return plan.cost <= herbsIfSaved || high.unlocked && high.unitCost <= herbsIfSaved &&
        high.exp >= g.expNeededForLevels(p, id, 1);
    });
    stats.spentBaitBlockedPillDays += Number(couldReplenish);
  }

  const closeDay = day => {
    const currentStock = stock(p);
    for (const [key, start] of Object.entries(openedStock)) {
      assert.equal(start + sum(Object.values(ledger), delta => delta[key] ?? 0), currentStock[key], `第${day}天 ${key} 收支不平`);
    }
    assert.equal(stats.budget, stats.mineStamina+stats.huntStamina+stats.unspent);
    if (!CHECKPOINTS.includes(day)) return;
    const current = worn(p);
    const acquisitions = [...gained.values()];
    const equipped = [...used].map(id => gained.get(id));
    const kept = [...current].map(id => gained.get(id)).filter(Boolean);
    milestones[day] = structuredClone({
      ...stats, stock: currentStock, ledger, quality, targets, partyLevels: sum(partyIds(p), id => p.roster[id].level),
      acquired: acquisitions.length, rareDrops: acquisitions.filter(i => i.kind !== 'forge' && ['rare', 'epic', 'legendary'].includes(i.rarity)).length,
      signatureDrops: acquisitions.filter(i => i.kind !== 'forge' && i.signature).length,
      woreDrop: equipped.filter(i => i.kind !== 'forge').length, woreBait: equipped.filter(i => i.kind === 'bait').length,
      keptDrop: kept.filter(i => i.kind !== 'forge').length,
      keptSignature: kept.filter(i => i.kind !== 'forge' && i.signature).length,
      keptHard: kept.filter(i => i.kind === 'hard').length, keptBait: kept.filter(i => i.kind === 'bait').length,
      keptForge: kept.filter(i => i.kind === 'forge').length, examples,
    });
    p = snapshot(p);
  };

  if (isCraft) p = g.startGathering(p, EPOCH);
  for (let day = 1; day <= CHECKPOINTS.at(-1); day++) {
    const now = EPOCH + day * DAY;
    mock.timers.setTime(now);
    p = g.syncStamina(p, now);
    stats.budget += p.stamina;
    const hard = availableHard[(day-1) % availableHard.length];
    const normal = availableNormal[(day-1) % availableNormal.length];
    checkParty(p, hard);
    if (isCraft) {
      const gathered = g.collectGathering(p, now);
      stats.gathered += Number(gathered !== p);
      change('gather', gathered);
      // 每周清一次：仅分解正式规则判定可替代的普通散件。
      if ((day-1) % 7 === 0) {
        const ids = g.cleanupCandidates(p).filter(row => row.redundant && !row.item.scavenged).map(row => row.item.id);
        const quote = g.previewCleanup(p, ids);
        if (quote) {
          const cleanup = g.confirmCleanup(p, quote);
          assert.ok(cleanup.ok);
          stats.cleaned += ids.length;
          change('cleanup', cleanup.state);
        }
      }
      const forge = pickForge(p);
      if (forge) {
        const result = g.forgeSourceEquipment(p, normal, forge.slot, { setId: forge.set });
        assert.ok(result.ok, result.message);
        const next = g.equipItem(result.state, result.item.id, forge.id);
        assert.equal(g.setForgePlan(next, forge.id, forge.set).count, forge.count + 1);
        assert.equal(stock(p).fragments-stock(next).fragments, g.SET_FORGE_COST);
        stats.forged++;
        track(result.item, 'forge');
        used.add(result.item.id);
        change('forge', next);
      }
    }
    if (isBait && !p.weaponSpirit) {
      const source = g.weaponSpiritCandidates(p).find(i => !i.ruleId && !i.effectAffixId);
      if (source && !stats.mines && !material(p, g.SPIRIT_ORE_ID)) {
        const mined = g.doMine(p, 'mine_spirit', undefined, now);
        assert.ok(mined.ok, mined.message);
        stats.mines++;
        stats.mineStamina += p.stamina-mined.state.stamina;
        assert.equal(stats.mineStamina, g.MINE_STAMINA_COST);
        change('mine', mined.state);
      }
      if (source && material(p, g.SPIRIT_ORE_ID) >= g.SPIRIT_ORE_COST) {
        const result = g.forgeWeaponSpirit(p, source.id, 'hero');
        assert.ok(result.ok, result.message);
        stats.spirits++;
        stats.dayOfFirstSpirit = day;
        change('spirit', result.state);
      }
    }
    // 故意用同一份草：经验丹先用实际库存，只在结算后按需炼；
    // 镜饵每日最多一份，只用于第一次普通出发，始终预留足够体力打这一场。
    const paid = play(p, hard, `hard-${day}`, 0);
    checkBattle(p, hard, paid.session.battle);
    recordFight(paid, hard, day);
    p = g.clearBattleSession(p);
    equipDrops(new Set(paid.loot.map(i=>i.id)));
    if (!paid.win && !moved) {
      const formation = roleFormation(p);
      stats.fieldChanges += Number(JSON.stringify(formation) !== JSON.stringify(p.formation));
      p = { ...p, formation };
      moved = true;
    }
    const normalCost = g.staminaCostForDungeon(normal);
    let paidBait = false;
    if (isBait && p.stamina >= normalCost) {
      const brewed = g.brewMirrorBait(p);
      if (brewed.ok) {
        change('brewBait', brewed.state);
        const result = play(p, normal, `bait-${day}`, 0, true);
        checkBattle(p, normal, result.session.battle);
        // 有普通败局时两种模式可能不是同一遭遇，只算真实收支，不冒充同阵因果对照。
        if (!p.huntRetries?.[normal]) {
          // 镜饵沿用旧编队；普通落鸦已切新编队。同阵对照只撤镜饵本身，不顺带换敌阵。
          const plain = opening(p, normal, true);
          checkSameEncounter(plain, result.base);
          g.prepareHuntTraits(p, plain, normal);
          const control = g.runAutoBattle(plain, result.session.seed);
          stats.baitPairs++;
          stats.baitPairedLoss += Number(control.status === 'won' && !result.win);
          stats.baitPairedFlip += Number(control.status === 'lost' && result.win);
          if (control.status === 'won' && result.win) {
            stats.baitPairedSlower += Number(result.battle.turn > control.turn);
            stats.baitPairedFaster += Number(result.battle.turn < control.turn);
          }
          if (control.status === 'won' && (!result.win || result.battle.turn > control.turn)) {
            examples[result.win ? 'baitSlower' : 'baitLoss'] ??= {
              seed, day, normal, controlTurns: control.turn, turns: result.battle.turn, won: result.win,
            };
          }
        }
        recordFight(result, normal, day, true);
        paidBait = true;
        p = g.clearBattleSession(p);
        equipDrops(new Set(result.loot.map(i=>i.id)));
      }
    }
    for (let batch = 0; p.stamina >= normalCost; batch++) {
      // 继续按实际五连开战；首败即结束当次访问，不额外回体或强行清掉败局。
      if (!runBatch(normal, day, Math.min(5, Math.floor(p.stamina / normalCost)))) break;
      assert.ok(batch < 3);
    }
    train(paidBait);
    for (const id of partyIds(p)) {
      const grow = p.roster[id].cultivationNodes >= g.CULTIVATION_NODES_PER_TIER
        ? g.tryBreakthrough(p, id) : g.tryCultivateNode(p, id);
      if (grow.ok) change('cultivate', grow.state);
    }
    stats.unspent += p.stamina;
    closeDay(day);
  }
  return milestones;
}

function summarize(rows, day, route) {
  const samples = rows.map(r => r[route][day]);
  const ratio = (n, d) => d ? +(n/d).toFixed(3) : null;
  const totals = Object.fromEntries(Object.entries(samples[0] ?? {}).filter(([,value]) => typeof value === 'number')
    .map(([key]) => [key, sum(samples, row => row[key])]));
  delete totals.dayOfFirstHardWin;
  delete totals.dayOfFirstSpirit;
  const stockMean = Object.fromEntries(Object.keys(samples[0]?.stock ?? {}).map(key =>
    [key, ratio(sum(samples, row => row.stock[key]), rows.length)]));
  const versus = {};
  if (route !== 'hunt') for (const key of ['hardWins', 'woreDrop', 'keptDrop', 'keptSignature', 'partyLevels']) {
    const compareTo = route === 'mirror' ? 'workshop' : 'hunt';
    const deltas = rows.map(row => row[route][day][key]-row[compareTo][day][key]);
    versus[key] = { better: deltas.filter(d=>d>0).length, same: deltas.filter(d=>!d).length, worse: deltas.filter(d=>d<0).length };
  }
  return {
    totals, stockMean, versus,
    clearedHard: samples.filter(s => s.hardWins).length,
    allThreeHardSourcesCleared: samples.filter(s => HARD.every(id => s.targets[id]?.wins > 0)).length,
    firstHardWinMedian: samples.map(s=>s.dayOfFirstHardWin).filter(Boolean).sort((a,b)=>a-b)
      [Math.floor(samples.filter(s=>s.hardWins).length/2)] ?? null,
    wornDropsPer100Budget: ratio(totals.woreDrop*100, totals.budget),
    wornDropsPer100Spent: ratio(totals.woreDrop*100, totals.huntStamina+totals.mineStamina),
    rareDropsPer100Spent: ratio(totals.rareDrops*100, totals.huntStamina+totals.mineStamina),
    resourceFlows: samples.reduce((total,s) => {
      for (const [action,changes] of Object.entries(s.ledger)) {
        for (const [key,value] of Object.entries(changes)) increment(total[action] ??= {}, key, value);
      }
      return total;
    }, {}),
  };
}

export function professionContinuity({ count, offset }) {
  assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(offset) && offset >= 0);
  mock.timers.enable({ apis: ['Date'], now: EPOCH });
  const rows = [];
  try {
    for (let i = offset; i < offset+count; i++) {
      mock.timers.setTime(EPOCH);
      const seed = 7+997*i;
      const initial = regionalGrowthJourney(seed).fullPartyEntries[3];
      if (initial && HARD.some(id => g.isContentUnlocked(initial, 'dungeon', id))) {
        const before = structuredClone(initial);
        rows.push({ seed, initial: { ...stock(initial), stamina: initial.stamina, formation: initial.formation },
          ...Object.fromEntries(ROUTES.map(route => [route, simulate(seed, initial, route)])) });
        assert.deepEqual(initial, before, '持续分支不能回写自然档');
      }
      if ((i-offset+1)%10 === 0) console.error(`副业连续存档 ${i-offset+1}/${count} · 入组 ${rows.length}`);
    }
  } finally {
    mock.timers.reset();
  }
  assert.ok(rows.length, '没有第三地满编自然档');
  return {
    count, offset, eligible: rows.length,
    summary: Object.fromEntries(CHECKPOINTS.map(day => [day,
      Object.fromEntries(ROUTES.map(route => [route, summarize(rows, day, route)]))])),
    rows,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const report = professionContinuity({
    count: Number(args.find(arg => !arg.startsWith('--')) ?? 40),
    offset: Number(args.find(arg => arg.startsWith('--offset='))?.slice(9) ?? 0),
  });
  const output = args.find(arg=>arg.startsWith('--output='))?.slice(9);
  if (output) writeFileSync(output, JSON.stringify(report, null, 2)+'\n');
  console.log(JSON.stringify({ ...report, rows: undefined }, null, 2));
}
