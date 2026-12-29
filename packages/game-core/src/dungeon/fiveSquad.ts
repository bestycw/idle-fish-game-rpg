import type { GridSlot } from '../shared/types.js';
import type { EncounterDef, EnemySpec } from './encounters.js';
import type { GearDungeonTier } from './gearDungeons.js';

export const STANDARD_ENEMY_SQUAD_SIZE = 5;
export const FIVE_SQUAD_BUDGET: Record<GearDungeonTier, number> = {
  normal: 1.32,
  hard: .85,
  hell: .9,
  rift: .86,
};

type Duty = 'front' | 'assassin' | 'backline' | 'healer' | 'control' | 'support';
type DutySource = { encounter: string; slot: GridSlot; name: string; skillId?: string };

const SOURCES: Record<Duty, DutySource[]> = {
  front: [
    { encounter: 'hunt_wall_patrol', slot: 3, name: '阵前盾卫', skillId: 'mob_smash' },
    { encounter: 'archers', slot: 2, name: '挡锋卫', skillId: 'mob_guard' },
  ],
  assassin: [
    { encounter: 'raiders', slot: 9, name: '侧翼刺客', skillId: 'mob_reap' },
    { encounter: 'boss_raiders', slot: 1, name: '突阵客', skillId: 'mob_arrow' },
  ],
  backline: [
    { encounter: 'archers', slot: 7, name: '后阵弓手', skillId: 'mob_arrow' },
    { encounter: 'spirit_wall', slot: 8, name: '后阵灵术师', skillId: 'mob_spirit_bolt' },
  ],
  healer: [
    { encounter: 'oil_cask', slot: 7, name: '阵后医士', skillId: 'mob_mend' },
  ],
  control: [
    { encounter: 'raiders', slot: 5, name: '封阵客', skillId: 'mob_stun' },
    { encounter: 'raiders', slot: 4, name: '迟滞客', skillId: 'mob_slow' },
    { encounter: 'chaos_rite', slot: 6, name: '催眠客', skillId: 'mob_sleep' },
  ],
  support: [
    { encounter: 'boss_warden', slot: 9, name: '封脉侍从', skillId: 'mob_heal_block' },
    { encounter: 'hunt_wall_patrol', slot: 1, name: '护阵卫', skillId: 'mob_guard' },
  ],
};

const THEME_DUTIES: Record<string, Duty[]> = {
  wall: ['front', 'backline', 'support', 'control'],
  archers: ['backline', 'front', 'assassin', 'control'],
  raiders: ['assassin', 'control', 'front', 'backline'],
  spirit: ['backline', 'support', 'front', 'control'],
  oil: ['healer', 'front', 'assassin', 'support'],
  shield: ['support', 'backline', 'front', 'assassin'],
  chaos: ['control', 'assassin', 'backline', 'front'],
  warden: ['front', 'assassin', 'healer', 'control'],
};

const SLOT_ORDER: Record<Duty, GridSlot[]> = {
  front: [1, 3, 2],
  assassin: [4, 6, 5, 1, 3],
  backline: [7, 9, 8],
  healer: [8, 7, 9, 5],
  control: [5, 4, 6, 8],
  support: [5, 8, 4, 6],
};

/** 先保留原阵，再按主题补职责。这里只决定成员和站位，数值预算由开战压力统一缩放。 */
export function expandEncounterToFive(
  encounter: EncounterDef,
  enemies: EnemySpec[],
  encounters: EncounterDef[],
  tier: GearDungeonTier,
  budgetOverride?: number,
): EnemySpec[] {
  const out = enemies.map(spec => ({ ...spec }));
  if (out.length >= STANDARD_ENEMY_SQUAD_SIZE) return out.slice(0, STANDARD_ENEMY_SQUAD_SIZE);

  const before = budget(out);
  const used = new Set(out.map(u => u.slot));
  const duties = themeFor(encounter);
  let cursor = 0;
  while (out.length < STANDARD_ENEMY_SQUAD_SIZE && cursor < 20) {
    const duty = duties[cursor % duties.length]!;
    const source = SOURCES[duty][Math.floor(cursor / duties.length) % SOURCES[duty].length]!;
    const raw = encounters.find(e => e.id === source.encounter)?.enemies.find(u => u.slot === source.slot);
    const slot = SLOT_ORDER[duty].find(s => !used.has(s)) ?? ([1,2,3,4,5,6,7,8,9] as GridSlot[]).find(s => !used.has(s));
    cursor += 1;
    if (!raw || !slot) continue;
    used.add(slot);
    out.push({ ...raw, name: source.name, slot, skillId: source.skillId ?? raw.skillId, rank: undefined });
  }

  // 补位成员不能把总量翻倍：普通本略增压，高难本把原首领和补位共同分配到 5 人。
  const factor = budgetOverride ?? FIVE_SQUAD_BUDGET[tier];
  const after = budget(out);
  const hpScale = before.hp * factor / Math.max(1, after.hp);
  const atkScale = before.atk * factor / Math.max(1, after.atk);
  for (const unit of out) {
    unit.maxHp = Math.max(1, Math.round(unit.maxHp * hpScale));
    unit.atk = Math.max(1, Math.round(unit.atk * atkScale));
    if (unit.startShield) unit.startShield = Math.max(1, Math.round(unit.startShield * hpScale));
  }
  return out.sort((a, b) => a.slot - b.slot);
}

function themeFor(encounter: EncounterDef): Duty[] {
  const id = encounter.formationOf ?? encounter.id;
  if (id.includes('shield')) return THEME_DUTIES.shield!;
  if (id.includes('spirit')) return THEME_DUTIES.spirit!;
  if (id.includes('oil')) return THEME_DUTIES.oil!;
  if (id.includes('archer')) return THEME_DUTIES.archers!;
  if (id.includes('raider')) return THEME_DUTIES.raiders!;
  if (id.includes('chaos')) return THEME_DUTIES.chaos!;
  if (id.includes('warden')) return THEME_DUTIES.warden!;
  return THEME_DUTIES.wall!;
}

function budget(units: EnemySpec[]) {
  return units.reduce((sum, unit) => ({
    hp: sum.hp + unit.maxHp + (unit.startShield ?? 0),
    atk: sum.atk + unit.atk,
  }), { hp: 0, atk: 0 });
}
