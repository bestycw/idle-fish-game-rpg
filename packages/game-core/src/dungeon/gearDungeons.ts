import type { Rarity } from '../shared/types.js';
import type { DungeonDef } from './defs.js';

export type GearDungeonTier = 'normal' | 'hard' | 'hell' | 'rift';

/** 地狱档：高压本偏「对症」T3，不绑套装 */
export const SOLUTION_T3_WEIGHTS: { id: string; weight: number }[] = [
  { id: 'fx_skill_shred', weight: 4 },
  { id: 'fx_purge_hit', weight: 4 },
  { id: 'fx_heal_cleanse', weight: 3 },
  { id: 'fx_skill_mark', weight: 2 },
  { id: 'fx_cc_cut', weight: 2 },
  { id: 'fx_self_cleanse', weight: 2 },
];

export const GEAR_TIER_LABELS: Record<GearDungeonTier, string> = {
  normal: '普通',
  hard: '困难',
  hell: '地狱',
  rift: '秘境',
};

export interface GearDungeonDef {
  id: string;
  tier: GearDungeonTier;
  /** 高难逐本启用己方赋予、剑灵与传承。异种和教招仍限普通猎装。 */
  carryTraits?: true;
  encounterPool: string[];
  lootTableId: string;
  pressure: number;
  /** 原敌阵补到 5 人后的攻、血总预算倍率；缺省按档位。 */
  squadBudget?: number;
  /** 局部节奏：耐久倍率、施加地区压力前的整队攻击、指定技能耗气。 */
  squadTempo?: { durability: number; attack: number; skillCosts: Record<string, number> };
  staminaCost: number;
  t3IdWeights?: { id: string; weight: number }[];
  rarityWeights?: Partial<Record<Rarity, number>>;
}

/** 卷一猎装实例：主题遭遇 + 难度分档 */
export const GEAR_DUNGEON_DEFS: GearDungeonDef[] = [
  {
    id: 'gear_break_wall',
    /** 第一本教学刷装：精英盾墙，不是满配首领（首领留给困难+） */
    tier: 'normal',
    encounterPool: ['hunt_wall_patrol'],
    lootTableId: 'loot_gear_normal',
    pressure: 1,
    // 混编已按整队分配攻血，首本补至五人沿用普通档预算。
    staminaCost: 10,
    t3IdWeights: [
      { id: 'fx_skill_shred', weight: 3 },
      { id: 'fx_purge_hit', weight: 2 },
    ],
  },
  {
    id: 'gear_wall_hard',
    carryTraits: true,
    tier: 'hard',
    encounterPool: ['boss_wall', 'boss_shield_stack'],
    lootTableId: 'loot_gear_hard',
    pressure: 1.17,
    squadTempo: { durability: .6, attack: 85, skillCosts: { mob_stack_shield: 75 } },
    staminaCost: 11,
    t3IdWeights: [
      { id: 'fx_skill_shred', weight: 4 },
      { id: 'fx_purge_hit', weight: 3 },
    ],
  },
  {
    id: 'gear_wall_hell',
    tier: 'hell',
    encounterPool: ['boss_wall', 'boss_warden'],
    lootTableId: 'loot_gear_hell',
    pressure: 1.27,
    staminaCost: 12,
    t3IdWeights: [
      { id: 'fx_skill_shred', weight: 4 },
      { id: 'fx_purge_hit', weight: 4 },
      { id: 'fx_skill_mark', weight: 2 },
    ],
  },
  {
    id: 'gear_spirit_gate',
    tier: 'normal',
    encounterPool: ['boss_spirit_wall'],
    lootTableId: 'loot_gear_normal',
    pressure: 1.04,
    squadBudget: 1.6,
    staminaCost: 10,
    t3IdWeights: [
      { id: 'fx_skill_shred', weight: 3 },
      { id: 'fx_purge_hit', weight: 2 },
    ],
  },
  {
    id: 'gear_oil_well',
    tier: 'normal',
    encounterPool: ['boss_oil'],
    lootTableId: 'loot_gear_normal',
    pressure: 1.05,
    squadBudget: 2.6,
    staminaCost: 10,
    t3IdWeights: [
      { id: 'fx_purge_hit', weight: 3 },
      { id: 'fx_skill_mark', weight: 2 },
    ],
  },
  {
    id: 'gear_oil_furnace',
    tier: 'hard',
    encounterPool: ['boss_oil_furnace', 'boss_oil'],
    lootTableId: 'loot_gear_hard',
    pressure: 1.17,
    staminaCost: 11,
    t3IdWeights: [
      { id: 'fx_purge_hit', weight: 3 },
      { id: 'fx_cc_cut', weight: 3 },
    ],
  },
  {
    id: 'gear_shield_vault',
    tier: 'normal',
    encounterPool: ['boss_shield_stack'],
    lootTableId: 'loot_gear_normal',
    pressure: 1.06,
    squadBudget: 1.32,
    // 普通秘库保留开场盾，给新满编队留出两次补盾之间的输出窗口。
    squadTempo: { durability: .6, attack: 135, skillCosts: { mob_stack_shield: 70 } },
    staminaCost: 10,
    t3IdWeights: [
      { id: 'fx_purge_hit', weight: 4 },
      { id: 'fx_skill_shred', weight: 2 },
    ],
  },
  {
    id: 'gear_shield_bastion',
    tier: 'hard',
    encounterPool: ['boss_shield_stack', 'boss_wall'],
    lootTableId: 'loot_gear_hard',
    pressure: 1.18,
    staminaCost: 11,
    t3IdWeights: [
      { id: 'fx_purge_hit', weight: 4 },
      { id: 'fx_skill_shred', weight: 3 },
    ],
  },
  {
    id: 'gear_arrow_lane',
    tier: 'normal',
    encounterPool: ['boss_archers'],
    lootTableId: 'loot_gear_normal',
    pressure: 1,
    squadBudget: 1.6,
    staminaCost: 10,
    t3IdWeights: [
      { id: 'fx_skill_mark', weight: 3 },
      { id: 'fx_cc_cut', weight: 2 },
    ],
  },
  {
    id: 'gear_arrow_hard',
    carryTraits: true,
    tier: 'hard',
    encounterPool: ['boss_archers', 'boss_raiders'],
    lootTableId: 'loot_gear_hard',
    pressure: 1.16,
    staminaCost: 11,
    t3IdWeights: [
      { id: 'fx_skill_mark', weight: 4 },
      { id: 'fx_cc_cut', weight: 3 },
    ],
  },
  {
    id: 'gear_raider_trail',
    tier: 'normal',
    encounterPool: ['boss_raiders', 'boss_oil'],
    lootTableId: 'loot_gear_normal',
    pressure: 1.05,
    // 乱阵有原生五人阵与补位阵，统一总攻，限制多医士连续续命。
    squadBudget: 1.8,
    squadTempo: { durability: .8, attack: 150, skillCosts: { mob_mend: 95 } },
    staminaCost: 10,
  },
  {
    id: 'gear_raider_hard',
    carryTraits: true,
    tier: 'hard',
    encounterPool: ['boss_raiders', 'boss_archers'],
    lootTableId: 'loot_gear_hard',
    pressure: 1.18,
    staminaCost: 11,
  },
  {
    id: 'gear_spirit_array',
    tier: 'hard',
    encounterPool: ['boss_spirit_wall', 'boss_shield_stack'],
    lootTableId: 'loot_gear_hard',
    pressure: 1.18,
    staminaCost: 11,
    t3IdWeights: [
      { id: 'fx_skill_shred', weight: 4 },
      { id: 'fx_purge_hit', weight: 3 },
    ],
  },
  {
    id: 'gear_chaos_shrine',
    tier: 'hard',
    encounterPool: ['boss_chaos_rite'],
    lootTableId: 'loot_gear_hard',
    pressure: 1.15,
    staminaCost: 11,
    t3IdWeights: [
      { id: 'fx_heal_cleanse', weight: 3 },
      { id: 'fx_self_cleanse', weight: 3 },
      { id: 'fx_purge_hit', weight: 2 },
    ],
  },
  {
    id: 'gear_chaos_hell',
    tier: 'hell',
    encounterPool: ['boss_chaos_rite', 'boss_warden'],
    lootTableId: 'loot_gear_hell',
    pressure: 1.28,
    staminaCost: 12,
    t3IdWeights: [
      { id: 'fx_heal_cleanse', weight: 4 },
      { id: 'fx_self_cleanse', weight: 4 },
      { id: 'fx_purge_hit', weight: 3 },
      { id: 'fx_skill_shred', weight: 2 },
    ],
  },
  {
    id: 'gear_warden_trial',
    tier: 'hell',
    encounterPool: ['boss_warden'],
    lootTableId: 'loot_gear_hell',
    pressure: 1.3,
    staminaCost: 12,
    t3IdWeights: SOLUTION_T3_WEIGHTS,
  },
  {
    id: 'gear_warden_rift',
    tier: 'rift',
    encounterPool: ['boss_warden', 'boss_chaos_rite', 'boss_shield_stack'],
    lootTableId: 'loot_gear_rift',
    pressure: 1.36,
    staminaCost: 13,
    t3IdWeights: SOLUTION_T3_WEIGHTS,
  },
];

const gearById = new Map(GEAR_DUNGEON_DEFS.map((g) => [g.id, g]));

export function getGearDungeon(id: string): GearDungeonDef | undefined {
  return gearById.get(id);
}

export function supportsHuntTraits(id: string, scavenge = false): boolean {
  const gear = getGearDungeon(id);
  // 全难度猎装均开放携带道韵、共鸣、剑灵与传承；仅拾遗模式禁用。
  return !scavenge && Boolean(gear);
}

/** 备战、连刷、成长模拟与行囊试配共用；不改变已保存的战斗单位。 */
export function gearSquadOptions(id: string) {
  const gear = getGearDungeon(id);
  return { enemySquadTier: gear?.tier, enemySquadBudget: gear?.squadBudget, enemySquadTempo: gear?.squadTempo };
}

export function isGearDungeonId(id: string): boolean {
  return gearById.has(id);
}

export function gearDungeonToDungeonDef(g: GearDungeonDef): DungeonDef {
  return {
    id: g.id,
    kind: 'gear',
    runMode: 'battle',
    encounterPool: g.encounterPool,
    lootTableId: g.lootTableId,
    staminaCost: g.staminaCost,
    pressure: g.pressure,
  };
}

export function itemLevelForGearTier(
  sourceScale: number,
  _nodeIndex: number,
  tier: GearDungeonTier,
): number {
  // 来源固定刻度，不按玩家当前地区或境界改掉落。每三个来源档进入一个20装等带。
  const index = Math.max(0, Number.isFinite(sourceScale) ? Math.floor(sourceScale) : 0);
  const band = Math.min(4, Math.floor(index / 3));
  const min = band * 20 + 1, max = band * 20 + 20;
  if (tier === 'hell' || tier === 'rift') return max;
  return Math.min(max, min + (index % 3) * 6 + (tier === 'hard' ? 6 : 0));
}
