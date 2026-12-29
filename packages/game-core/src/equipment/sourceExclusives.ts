import type { EquipSlot, Rarity } from '../shared/types.js';
import { tItem } from '../items/locale.js';
import { itemLevelForGearTier } from '../dungeon/gearDungeons.js';

export type ExclusiveGearDef = {
  id: string;
  name: string;
  slot: EquipSlot;
  effectId: string;
  hint: string;
  source: { kind: 'danger'; region: number } | { kind: 'hard'; dungeonId: string };
};

/** 险境专属：每地区一件，仅险境首领胜利结算。特技全部复用已实现器纹。 */
export const REGION_EXCLUSIVE_GEAR: readonly ExclusiveGearDef[] = [
  { id: 'region_pass_guard', name: '关隘·护阵甲', slot: 'chest', effectId: 'fx_front_guard',
    hint: '站前排，为正后方的中排成员分担伤害；隔格、斜角无效。',
    source: { kind: 'danger', region: 1 } },
  { id: 'region_mist_crown', name: '迷瘴·自净冠', slot: 'head', effectId: 'fx_self_cleanse',
    hint: '每三回合清除一个负面；敌方没有控制或异常时不会触发。',
    source: { kind: 'danger', region: 2 } },
  { id: 'region_trial_edge', name: '试剑·裂甲锋', slot: 'weapon', effectId: 'fx_skill_shred',
    hint: '技能命中后概率破甲，需要技能型伙伴；只靠普攻的伙伴收益较低。',
    source: { kind: 'danger', region: 3 } },
  { id: 'region_camp_charm', name: '灵石营·余韵佩', slot: 'trinket1', effectId: 'fx_buff_extend',
    hint: '自身获得增益时概率让该增益延长一回合；自己没有被施加增益时不会触发。',
    source: { kind: 'danger', region: 4 } },
  { id: 'region_ash_edge', name: '劫灰·收势刃', slot: 'weapon', effectId: 'fx_follow_up',
    hint: '本场第一次技能后的下一记普攻伤害提高；每场只有一次，长战斗中收益被摊薄。',
    source: { kind: 'danger', region: 5 } },
  { id: 'region_station_bell', name: '歇马驿·因果铃', slot: 'trinket2', effectId: 'fx_debuff_reflect',
    hint: '被施加负面时概率弹回给施术者；敌方不施加负面时不会触发。',
    source: { kind: 'danger', region: 6 } },
  { id: 'region_sky_mail', name: '天阙·不动心铠', slot: 'chest', effectId: 'fx_cc_cut',
    hint: '缩短自身受控时间；敌方没有控制时没有收益。',
    source: { kind: 'danger', region: 7 } },
  { id: 'region_corridor_guard', name: '回廊·铁息盾', slot: 'offhand', effectId: 'fx_block_qi',
    hint: '格挡成功时回气；需要格挡属性支持，不被攻击时不会触发。',
    source: { kind: 'danger', region: 8 } },
  { id: 'region_hall_boots', name: '传功殿·起身履', slot: 'feet', effectId: 'fx_cc_end_heal',
    hint: '控制结束后回复生命；不被控制时没有收益。',
    source: { kind: 'danger', region: 9 } },
  { id: 'region_gate_mail', name: '劫域门·改命甲', slot: 'chest', effectId: 'fx_death_save',
    hint: '受到致命伤害时保留一点生命，每场一次；没有被击倒风险时没有收益。',
    source: { kind: 'danger', region: 10 } },
];

/** 困难专属：每困难本一件，只占困难档原有装备位。 */
export const HARD_EXCLUSIVE_GEAR: readonly ExclusiveGearDef[] = [
  { id: 'hard_wall_slow', name: '重关·凝滞锤', slot: 'weapon', effectId: 'fx_slow_hit',
    hint: '攻击命中概率使目标迟缓，推迟其出手；适合压制出手顺序。', source: { kind: 'hard', dungeonId: 'gear_wall_hard' } },
  { id: 'hard_furnace_mark', name: '锻炉·点印锤', slot: 'weapon', effectId: 'fx_skill_mark',
    hint: '技能命中概率留下猎印，便于集火；单体技能点标记治疗者时更有价值。', source: { kind: 'hard', dungeonId: 'gear_oil_furnace' } },
  { id: 'hard_bastion_spike', name: '堡垒·溅血锥', slot: 'weapon', effectId: 'fx_bleed_spread',
    hint: '击倒流血目标时让相邻敌人继承一层流血；队伍没有流血来源时不会触发。', source: { kind: 'hard', dungeonId: 'gear_shield_bastion' } },
  { id: 'hard_string_boots', name: '紧弦·闪身履', slot: 'feet', effectId: 'fx_dodge_heal',
    hint: '闪避成功后回复生命；需要闪避属性支持，被必中技能命中时不会触发。', source: { kind: 'hard', dungeonId: 'gear_arrow_hard' } },
  { id: 'hard_raid_gloves', name: '急袭·同袍护手', slot: 'hands', effectId: 'fx_ally_cover',
    hint: '相邻伙伴受到致命伤害时概率为其分摊一部分；身边没有伙伴或无人承伤时不会触发。', source: { kind: 'hard', dungeonId: 'gear_raider_hard' } },
  { id: 'hard_array_orb', name: '灵阵·点金珠', slot: 'trinket1', effectId: 'fx_gold_find',
    hint: `场外器纹：出战时本场${tItem('gold')}增加。不提供战斗属性收益。`, source: { kind: 'hard', dungeonId: 'gear_spirit_array' } },
  { id: 'hard_rite_talisman', name: '祭场·鸿运符', slot: 'trinket2', effectId: 'fx_lucky_stone',
    hint: `场外器纹：出战并获胜时额外获得${tItem('enhance_stone')}。不提供战斗属性收益。`, source: { kind: 'hard', dungeonId: 'gear_chaos_shrine' } },
];

/** 困难档每件装备掉落进入困难专属的概率，占用原有装备位。 */
export const HARD_EXCLUSIVE_CHANCE = 0.10;
/** 险境专属在该档首次首领胜利后，每次首领胜利的掉落概率。 */
export const DANGER_EXCLUSIVE_REPEAT_CHANCE = 0.25;

export function findExclusiveGear(id: string): ExclusiveGearDef | undefined {
  return REGION_EXCLUSIVE_GEAR.find(def => def.id === id) ?? HARD_EXCLUSIVE_GEAR.find(def => def.id === id);
}

export function regionExclusiveGear(regionOrder: number): ExclusiveGearDef | undefined {
  return REGION_EXCLUSIVE_GEAR.find(def => def.source.kind === 'danger' && def.source.region === regionOrder);
}

export function hardExclusiveGear(dungeonId: string): ExclusiveGearDef | undefined {
  return HARD_EXCLUSIVE_GEAR.find(def => def.source.kind === 'hard' && def.source.dungeonId === dungeonId);
}

/**
 * 险境专属装等：与「进入该地区时已开放」的困难本相同，不随玩家战力或档位变化。
 * 地区 r 的险境在通关后开放；此时玩家已在用的是通关 r-1 时解锁的那一档困难装。
 */
export function dangerExclusiveItemLevel(regionOrder: number): number {
  return itemLevelForGearTier(Math.max(0, regionOrder - 2), 0, 'hard');
}

/** 品级下限随险境档位提高；绝品仍只在秘境出。 */
export function dangerExclusiveRarityWeights(dangerLevel: number): Partial<Record<Rarity, number>> {
  switch (dangerLevel) {
    case 1: return { rare: 100 };
    case 2: return { rare: 70, epic: 30 };
    case 3: return { rare: 40, epic: 60 };
    default: return { epic: 100 };
  }
}
