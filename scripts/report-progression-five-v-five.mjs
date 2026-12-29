import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkBattle, checkParty, roleFormation } from './lib/five-party.mjs';

const journeyCount = Number(process.argv[2] ?? 24);
const fightsPerCase = Number(process.argv[3] ?? 20);
assert.ok(Number.isSafeInteger(journeyCount) && journeyCount > 0);
assert.ok(Number.isSafeInteger(fightsPerCase) && fightsPerCase > 0);
const output = process.argv.find(arg => arg.startsWith('--output='))?.slice('--output='.length);

const journeys = [];
const cases = [];
const formationCases = [];
const budgetCases = [];
const shieldPurgeCases = [];
const wallCases = {};
function recordWall(group, opening, end) {
  const rows = wallCases[group] ??= {};
  const row = rows[opening.encounterId] ??= { fights: 0, wins: 0, timeouts: 0, turns: 0, renewed: 0, shieldAdded: 0 };
  const enemy = new Set(opening.enemy.units.map(unit => unit.uid));
  const gains = end.events.filter(e => e.code === 'shield_gain' && e.turn > 1 && enemy.has(e.payload.targetUid));
  row.fights++;
  row.wins += Number(end.status === 'won');
  row.timeouts += Number(g.readBagTrialBattle(end).timeout);
  row.turns += end.turn;
  row.renewed += Number(gains.length > 0);
  row.shieldAdded += gains.reduce((sum, e) => sum + e.payload.amount, 0);
}
let totalFights = 0;
function wallTrial(group, opening, player) {
  checkBattle(player, 'gear_wall_hard', opening);
  recordWall(group, opening, g.runAutoBattle(opening, player.seed));
  totalFights++;
}
function formationVariants(state) {
  const members = Object.keys(g.normalizeFormation(state.formation));
  const spreadSlots = [1, 5, 9, 3, 7];
  const spreadFormation = Object.fromEntries(members.map((id, index) => [id, spreadSlots[index]]));
  return {
    原阵: state.formation,
    伙伴推荐格: roleFormation(state),
    错列分散: spreadFormation,
  };
}

for (let index = 0; index < journeyCount; index++) {
  const journeySeed = 7 + index * 997;
  const result = regionalGrowthJourney(journeySeed);
  const state = result.player;
  const members = Object.keys(g.normalizeFormation(state.formation));
  const unlocked = g.GEAR_DUNGEON_DEFS.filter(def => g.isContentUnlocked(state, 'dungeon', def.id));
  const steps = [...result.preparation, ...result.steps];
  journeys.push({
    seed: journeySeed,
    clearedRegions: g.worldView(state).clearedRegions,
    memberCount: members.length,
    members,
    levels: members.map(id => g.getProgress(state, id).level),
    breakthroughTiers: members.map(id => g.getProgress(state, id).breakthroughTier),
    unlockedGearDungeons: unlocked.map(def => def.id),
    openingWins: result.preparation.filter(step => step.content === '刷装' && step.result === 'won').length,
    wonPaidBattles: steps.filter(step => step.staminaSpent > 0 && step.result === 'won').length,
    spentStamina: steps.reduce((sum, step) => sum + step.staminaSpent, 0),
    endedAt: state.stamina,
  });
  if (members.length !== g.MAX_PARTY_SIZE) continue;

  for (const dungeon of unlocked) {
    checkParty(state, dungeon.id);
    let wins = 0, timeouts = 0, turns = 0, deaths = 0;
    const encounterIds = new Set();
    const maxTurns = [];
    for (let sample = 0; sample < fightsPerCase; sample++) {
      const seed = 31 + sample * 997;
      const player = {
        ...structuredClone(state),
        seed: state.seed + seed,
        huntSeeds: g.huntSeeds(state.seed + seed),
      };
      const cursor = sample;
      const encounterIndex = g.pickUnlockedEncounterIndex(player, dungeon.id, cursor);
      const opening = g.buildHuntReplay(player, dungeon.id, encounterIndex);
      assert.ok(opening, `应可构造已解锁副本 ${dungeon.id}`);
      checkBattle(player, dungeon.id, opening);
      encounterIds.add(opening.encounterId);
      const end = g.runAutoBattle(opening, player.seed);
      wins += Number(end.status === 'won');
      timeouts += Number(end.events.some(event => event.code === 'battle_end' && event.payload.reason === 'timeout'));
      turns += end.turn;
      deaths += end.player.units.filter(unit => !unit.shadeOf && !unit.weaponSpiritOf && (unit.dead || unit.hp <= 0)).length;
      maxTurns.push(end.turn);
      totalFights++;
      if (dungeon.id === 'gear_wall_hard') {
        recordWall('current', opening, end);
        const tempo = dungeon.squadTempo;
        try {
          delete dungeon.squadTempo;
          const prior = g.buildHuntReplay(player, dungeon.id, encounterIndex);
          assert.equal(prior.encounterId, opening.encounterId);
          wallTrial('prior', prior, player);
        } finally {
          dungeon.squadTempo = tempo;
        }
        // 只移除本来就穿在身上的破灵，不改底材，也不赠送未获得的装备。
        if (opening.player.units.some(u => u.effectAffixIds?.includes('fx_purge_hit'))) {
          const control = structuredClone(opening);
          for (const u of control.player.units) {
            u.effectAffixIds = u.effectAffixIds?.filter(id => id !== 'fx_purge_hit');
          }
          wallTrial('withoutPurgeGear', control, player);
          recordWall('withPurgeGear', opening, end);
        }
        const isBonus = e => e.kind === 'vs_shield';
        if (opening.player.units.some(({skill}) => skill.effects?.some(isBonus) ||
          skill.softModes?.some(mode => mode.then.effectPatches?.some(isBonus)))) {
          const control = structuredClone(opening);
          for (const u of control.player.units) {
            // 破妄斩命中持盾目标会重新写入 vs_shield；保留独立的倍率增量和驱散。
            u.skill.effects = u.skill.effects?.filter(e => !isBonus(e));
            for (const { then } of u.skill.softModes ?? []) {
              then.effectPatches = then.effectPatches?.filter(e => !isBonus(e));
            }
          }
          wallTrial('withoutShieldBonus', control, player);
          recordWall('withShieldBonus', opening, end);
        }
        const boss = opening.enemy.units.find(u => u.rank === 'boss');
        const formation = g.normalizeFormation(player.formation);
        if (boss && !Object.values(formation).includes(boss.slot)) {
          const moved = g.placeUnit(player, 'hero', boss.slot);
          assert.deepEqual(moved.formation, { ...formation, hero: boss.slot });
          const other = g.buildHuntReplay(moved, dungeon.id, encounterIndex);
          assert.deepEqual(other.enemy, opening.enemy);
          wallTrial('heroOppositeBoss', other, moved);
          recordWall('heroOriginal', opening, end);
        }
      }
    }
    cases.push({
      journeySeed,
      clearedRegions: g.worldView(state).clearedRegions,
      dungeon: dungeon.id,
      tier: dungeon.tier,
      team: members,
      levels: members.map(id => g.getProgress(state, id).level),
      breakthroughTiers: members.map(id => g.getProgress(state, id).breakthroughTier),
      equippedItems: members.reduce((sum, id) =>
        sum + Object.values(state.characterEquip?.[id] ?? {}).filter(Boolean).length, 0),
      encounterIds: [...encounterIds],
      sampleCount: fightsPerCase,
      wins,
      timeouts,
      averageTurns: Number((turns / fightsPerCase).toFixed(1)),
      averageDeaths: Number((deaths / fightsPerCase).toFixed(1)),
      maxTurns,
    });
    if (dungeon.tier !== 'hard') continue;
    for (const [formationName, formation] of Object.entries(formationVariants(state))) {
      if (formationName === '原阵') continue;
      const candidate = { ...state, formation };
      let variantWins = 0, variantTimeouts = 0, variantTurns = 0, variantDeaths = 0;
      for (let sample = 0; sample < fightsPerCase; sample++) {
        const seed = 31 + sample * 997;
        const player = {
          ...structuredClone(candidate),
          seed: state.seed + seed,
          huntSeeds: g.huntSeeds(state.seed + seed),
        };
        const encounterIndex = g.pickUnlockedEncounterIndex(player, dungeon.id, sample);
        const opening = g.buildHuntReplay(player, dungeon.id, encounterIndex);
        assert.ok(opening, `应可构造已解锁副本 ${dungeon.id}`);
        checkBattle(player, dungeon.id, opening);
        const end = g.runAutoBattle(opening, player.seed);
        variantWins += Number(end.status === 'won');
        variantTimeouts += Number(end.events.some(event => event.code === 'battle_end' && event.payload.reason === 'timeout'));
        variantTurns += end.turn;
        variantDeaths += end.player.units.filter(unit => !unit.shadeOf && !unit.weaponSpiritOf && (unit.dead || unit.hp <= 0)).length;
        totalFights++;
      }
      formationCases.push({
        journeySeed,
        clearedRegions: g.worldView(state).clearedRegions,
        dungeon: dungeon.id,
        formation: formationName,
        team: members,
        sampleCount: fightsPerCase,
        wins: variantWins,
        timeouts: variantTimeouts,
        averageTurns: Number((variantTurns / fightsPerCase).toFixed(1)),
        averageDeaths: Number((variantDeaths / fightsPerCase).toFixed(1)),
      });
    }
    // 仅对困难档做一次敌方总预算敏感性试验，不改真实副本定义。
    for (const budget of [0.5, 0.6, 0.65, 0.7, 0.75, 0.85, 0.95]) {
      let budgetWins = 0, budgetTimeouts = 0, budgetTurns = 0, budgetDeaths = 0;
      for (let sample = 0; sample < fightsPerCase; sample++) {
        const seed = 31 + sample * 997;
        const player = {
          ...structuredClone(state),
          seed: state.seed + seed,
          huntSeeds: g.huntSeeds(state.seed + seed),
        };
        const encounterIndex = g.pickUnlockedEncounterIndex(player, dungeon.id, sample);
        const originalBudget = dungeon.squadBudget;
        dungeon.squadBudget = budget;
        let opening;
        try {
          opening = g.buildHuntReplay(player, dungeon.id, encounterIndex);
        } finally {
          dungeon.squadBudget = originalBudget;
        }
        assert.ok(opening, `预算敏感性试验应可构造 ${dungeon.id}`);
        checkBattle(player, dungeon.id, opening);
        const end = g.runAutoBattle(opening, player.seed);
        budgetWins += Number(end.status === 'won');
        budgetTimeouts += Number(end.events.some(event => event.code === 'battle_end' && event.payload.reason === 'timeout'));
        budgetTurns += end.turn;
        budgetDeaths += end.player.units.filter(unit => !unit.shadeOf && !unit.weaponSpiritOf && (unit.dead || unit.hp <= 0)).length;
        totalFights++;
      }
      budgetCases.push({
        journeySeed,
        clearedRegions: g.worldView(state).clearedRegions,
        dungeon: dungeon.id,
        squadBudget: budget,
        team: members,
        sampleCount: fightsPerCase,
        wins: budgetWins,
        timeouts: budgetTimeouts,
        averageTurns: Number((budgetTurns / fightsPerCase).toFixed(1)),
        averageDeaths: Number((budgetDeaths / fightsPerCase).toFixed(1)),
      });
    }
    if (dungeon.id === 'gear_wall_hard') {
      const shields = g.ENCOUNTERS.filter(encounter => (encounter.formationOf ?? encounter.id) === 'boss_shield_stack');
      const shieldEncounterIds = new Set(shields.map(e => e.id));
      const shieldSpecs = shields
        .flatMap(encounter => encounter.enemies.filter(unit => unit.startShield && unit.shieldPurgeFactor != null)
          .map(unit => ({ unit, factor: unit.shieldPurgeFactor })));
      for (const purgeFactor of [0.35, 0.5, 0.65]) {
        for (const { unit } of shieldSpecs) unit.shieldPurgeFactor = purgeFactor;
        let shieldFights = 0, shieldWins = 0, shieldTimeouts = 0, shieldTurns = 0, remainingHp = 0;
        let purgeProcs = 0, purgedShield = 0, enemyHealing = 0;
        try {
          for (let sample = 0; sample < fightsPerCase; sample++) {
            const seed = 31 + sample * 997;
            const player = {
              ...structuredClone(state),
              seed: state.seed + seed,
              huntSeeds: g.huntSeeds(state.seed + seed),
            };
            const encounterIndex = g.pickUnlockedEncounterIndex(player, dungeon.id, sample);
            const opening = g.buildHuntReplay(player, dungeon.id, encounterIndex);
            assert.ok(opening, `盾墙词缀敏感性试验应可构造 ${dungeon.id}`);
            if (!shieldEncounterIds.has(opening.encounterId)) continue;
            checkBattle(player, dungeon.id, opening);
            const enemyIds = new Set(opening.enemy.units.map(unit => unit.uid));
            const end = g.runAutoBattle(opening, player.seed);
            shieldFights++;
            shieldWins += Number(end.status === 'won');
            shieldTimeouts += Number(end.events.some(event => event.code === 'battle_end' && event.payload.reason === 'timeout'));
            shieldTurns += end.turn;
            remainingHp += end.enemy.units.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0);
            const procs = end.events.filter(event => event.code === 'equipment_proc' && event.payload.effectId === 'fx_purge_hit');
            purgeProcs += procs.length;
            purgedShield += end.events.filter(event =>
              event.code === 'status_remove' && enemyIds.has(String(event.payload.targetUid)) &&
              event.payload.status === '护盾').reduce((sum, event) => sum + Number(event.payload.amount ?? 0), 0);
            enemyHealing += end.events.filter(event =>
              event.code === 'heal' && enemyIds.has(String(event.payload.targetUid)))
              .reduce((sum, event) => sum + Number(event.payload.actualAmount ?? event.payload.amount ?? 0), 0);
            totalFights++;
          }
        } finally {
          for (const { unit, factor } of shieldSpecs) unit.shieldPurgeFactor = factor;
        }
        shieldPurgeCases.push({
          journeySeed,
          clearedRegions: g.worldView(state).clearedRegions,
          purgeFactor,
          sampleCount: shieldFights,
          wins: shieldWins,
          timeouts: shieldTimeouts,
          averageTurns: shieldFights ? Number((shieldTurns / shieldFights).toFixed(1)) : 0,
          averageRemainingEnemyHp: shieldFights ? Number((remainingHp / shieldFights).toFixed(1)) : 0,
          purgeProcs,
          shieldRemoved: purgedShield,
          enemyHealing,
        });
      }
    }
  }
}

const aggregates = [];
for (const tier of ['normal', 'hard', 'hell', 'rift']) {
  const tierCases = cases.filter(row => row.tier === tier);
  const groups = [...new Set(tierCases.map(row => row.dungeon))];
  for (const dungeon of groups) {
    const rows = tierCases.filter(row => row.dungeon === dungeon);
    const total = rows.reduce((sum, row) => sum + row.sampleCount, 0);
    const wins = rows.reduce((sum, row) => sum + row.wins, 0);
    aggregates.push({
      dungeon,
      tier,
      journeySnapshots: rows.length,
      fights: total,
      wins,
      winRate: `${(wins / total * 100).toFixed(1)}%`,
      timeouts: rows.reduce((sum, row) => sum + row.timeouts, 0),
      averageTurns: Number((rows.reduce((sum, row) => sum + row.averageTurns * row.sampleCount, 0) / total).toFixed(1)),
      averageDeaths: Number((rows.reduce((sum, row) => sum + row.averageDeaths * row.sampleCount, 0) / total).toFixed(1)),
      encounterIds: [...new Set(rows.flatMap(row => row.encounterIds))],
    });
  }
}

const report = {
  note: '基于 regionalGrowthJourney 固定有限策略结束状态的自动战斗重测。该路径使用真实战斗、奖励、抽取、自动配装与成长入口，显式模拟八小时返回。只纳入最终满编五人的状态，不补装备、不升等级、不改境界。每个已解锁副本用固定等级档状态重复战斗，仅供当前成长状态与遭遇池对照，不代表玩家胜率或完整自然掉落周期。',
  journeyCount,
  fullFiveJourneys: journeys.filter(row => row.memberCount === 5).length,
  incompleteJourneys: journeys.filter(row => row.memberCount < 5).length,
  fightsPerSnapshotDungeon: fightsPerCase,
  totalFights,
  journeys,
  aggregates,
  cases,
  formationCases,
  budgetCases,
  shieldPurgeCases,
  wallCases,
};
if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(output ? { fullFiveJourneys: report.fullFiveJourneys, totalFights, aggregates, wallCases } : report, null, 2));
