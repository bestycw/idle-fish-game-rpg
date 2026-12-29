import type { EnemySpec, EncounterDef } from './encounters.js';
import { ALL_SLOTS, colOf, rowOf } from '../formation/grid.js';
import { createRng } from '../shared/rng.js';
import type { GridSlot, Rng, Row } from '../shared/types.js';
import type { GeneratedHunt } from './mixedHunt.js';

/** 注册部件，不登记完整敌阵。成本含技能压力，不能只按血攻配阵。 */
export type RosterMove = { id: string; grade: string; cost: number; early?: number; pressure?: number };
export type RosterMember = {
  id: string; limit?: number;
  source: { encounter: string; slot: GridSlot }; name: string; tags: readonly string[]; rows: readonly Row[];
  moves: readonly RosterMove[]; weight: number; shield?: number; notice?: string;
};
type Need = { tag: string; move?: string; column?: 'same' | 'different' };
export type RosterTactic = {
  id: string; name: string; weight: number; lead: Need; partner: Need;
  reaction?: 'return_arrow'; pressure?: number; attackScale?: number; counter: string;
};
export type HuntRosterConfig = {
  dungeonId: string; base: string; size: readonly [number, number]; budget: readonly [number, number];
  maxEarly: number; maxPressure: number; hp: readonly [number, number]; attack: readonly [number, number];
  members: readonly RosterMember[]; tactics: readonly RosterTactic[];
};

function weighted<T extends { weight: number }>(rng: Rng, choices: readonly T[]) {
  let value = rng.next() * choices.reduce((sum, item) => sum + item.weight, 0);
  return choices.find(item => (value -= item.weight) < 0);
}

export function generateHuntRoster(config: HuntRosterConfig, seed: number, source: readonly EncounterDef[]): GeneratedHunt | undefined {
  const base = source.find(e => e.id === config.base);
  if (!base || !config.tactics.length) return;
  const rng = createRng(seed);
  const members = config.members.flatMap(chassis => {
    const template = source.find(e => e.id === chassis.source.encounter)?.enemies.find(e => e.slot === chassis.source.slot);
    return template ? [{ chassis, template }] : [];
  });
  for (let attempt = 0; attempt < 8; attempt++) {
    const selection = weighted(rng, config.tactics);
    if (!selection) return;
    const tactic: RosterTactic = selection;
    const used: EnemySpec[] = [];
    const notices: string[] = [];
    const counts = new Map<string,number>();
    let budget = rng.int(...config.budget);
    let early = config.maxEarly - Number(!!tactic.reaction);
    let pressure = config.maxPressure - (tactic.pressure ?? 0);
    function deploy(need?: Need, relative?: GridSlot) {
      const options = members.flatMap(({ chassis, template }) => {
        if (need && !chassis.tags.includes(need.tag) ||
          (counts.get(chassis.id) ?? 0) >= (chassis.limit ?? config.size[1])) return [];
        const slots = ALL_SLOTS.filter(slot => chassis.rows.includes(rowOf(slot)) &&
          !used.some(unit => unit.slot === slot) &&
          (!relative || !need?.column || (colOf(relative) === colOf(slot)) === (need.column === 'same')));
        if (!slots.length) return [];
        return chassis.moves.flatMap(move => {
          if (need?.move && move.grade !== need.move) return [];
          const earlyCost = 1 + (move.early ?? 0);
          const pressureCost = (move.pressure ?? 0) + Number(!!chassis.shield);
          const cost = 2 + move.cost + Number(!!chassis.shield);
          if (earlyCost > early || pressureCost > pressure || cost > budget) return [];
          const {startShield: _shield, rank, ...stats} = template;
          return [{ weight: chassis.weight / chassis.moves.length, slots, chassis: chassis.id, unit: { ...stats, name: chassis.name, skillId: move.id,
            ...(chassis.shield && { startShield: chassis.shield }), ...(need === tactic.lead && rank && { rank }) },
            early: earlyCost, pressure: pressureCost, cost, notice: chassis.notice }];
        });
      });
      const picked = weighted(rng, options);
      if (!picked) return;
      const unit = { ...picked.unit, slot: rng.pick(picked.slots) };
      used.push(unit);
      if (!need && picked.notice) notices.push(`${unit.slot}号${unit.name}${picked.notice}`);
      counts.set(picked.chassis,(counts.get(picked.chassis) ?? 0) + 1);
      budget -= picked.cost;
      early -= picked.early;
      pressure -= picked.pressure;
      return unit;
    }
    const lead = deploy(tactic.lead);
    if (!lead) continue;
    const partner = deploy(tactic.partner, lead.slot);
    if (!partner) continue;
    while (used.length < config.size[1] && deploy()) { /* 每次消耗预算与一个空位 */ }
    if (used.length < config.size[0]) continue;

    const target = ([flat, perUnit]: readonly [number, number]) => flat + perUnit * used.length;
    const totalHp = used.reduce((sum, unit) => sum + unit.maxHp + (unit.startShield ?? 0), 0);
    const totalAttack = used.reduce((sum, unit) => sum + unit.atk, 0);
    const durability = target(config.hp) / totalHp;
    const attack = target(config.attack) * (tactic.attackScale ?? 1) / totalAttack;
    const enemies = used.map(unit => ({
      ...unit, maxHp: Math.max(1, Math.round(unit.maxHp * durability)),
      atk: Math.max(1, Math.round(unit.atk * attack)),
      ...(unit.startShield && { startShield: Math.max(1, Math.round(unit.startShield * durability)) }),
    })).sort((a, b) => a.slot - b.slot);
    const hint = tactic.counter.replaceAll('{partner}', `${partner.slot}号${partner.name}`);
    return { version: 2, dungeonId: config.dungeonId, seed, id: base.id, leader: lead.slot,
      partner: partner.slot, tactic: tactic.id, ...(tactic.reaction && { archer: lead.slot }),
      name: tactic.name, formationName: tactic.name, ...(base.maxTurns !== undefined && { maxTurns: base.maxTurns }), enemies,
      prepHint: `${lead.slot}号${lead.name} · ${hint}${notices.length ? `另有${notices[0]}。` : ''}` };
  }
}
