import type { EquipSlot } from '../shared/types.js';

export interface AdvancedGearDef {
  id: string;
  name: string;
  slot: EquipSlot;
  effectId: string;
  hint: string;
  /** 有明确对局条件、可用现有行囊试配比较的器纹。 */
  trial?: true;
}

export const ADVANCED_SIGNATURE_GEAR: readonly AdvancedGearDef[] = [
  { id:'shield_intercept', name:'叠盾·截盾甲', slot:'chest', effectId:'fx_shield_intercept', trial:true,
    hint:'同列敌人给自己主动补盾时，将这次新盾转给穿戴者，每场两次。只挡新盾；没有主动自补盾的敌人就不用换。' },
  { id: 'blood_tide', name: '古陵·血潮刃', slot: 'weapon', effectId: 'fx_bleed_burst',
    hint: '伤害技能命中后消耗目标两层流血，爆向目标和上下左右敌人；每回合一次。需要其他流血来源，孤立敌人可能不如保留持续伤害。' },
  { id: 'shield_link', name: '盾鸣·转护甲', slot: 'chest', effectId: 'fx_shield_link',
    hint: '自身护盾真正归零且存活后，保护上下左右队友；每回合一次。本身不生盾，不含斜角，无盾或无邻位时无收益。' },
  { id: 'clean_flow', name: '乱心·清流符', slot: 'trinket1', effectId: 'fx_cleanse_qi',
    hint: '友方净化、净疗或自净成功后，被净化者回4气；每回合一次。没有可清除负面不会触发，敌方驱散和负面转移不算。' },
  { id: 'spring_relay', name: '油火·引泉甲', slot: 'chest', effectId: 'fx_break_relay', trial: true,
    hint: '打碎或完整驱散存活敌人的护盾后，给上下左右缺气最多的本体队友回 10 气，每回合一次；无盾或无人可接应不触发。' },
];

/** 占用旧猎装原有装备掉落，不额外发装（保持旧猎装测试池纯净）。 */
export const ADVANCED_SOURCE_POOLS: Record<string, { chance: number; ids: readonly string[] }> = {
  gear_shield_vault: { chance:.06, ids:['shield_intercept'] },
  gear_wall_hell: { chance: .08, ids: ['shield_link'] },
  gear_chaos_hell: { chance: .08, ids: ['clean_flow'] },
  gear_warden_rift: { chance: .12, ids: ['blood_tide', 'shield_link', 'clean_flow'] },
};

/** 线上 6 卷《山海秘境录》魔主/精英专属高阶器纹掉落池：确保 5 件高阶命名神装 100% 可刷出，彻底告别绝版！ */
export const EXPEDITION_ADVANCED_GEAR_POOLS: Record<string, { chance: number; ids: readonly string[] }> = {
  realm_shield_corridor: { chance: 0.12, ids: ['shield_link'] },
  realm_oil_cavern: { chance: 0.13, ids: ['spring_relay'] },
  realm_raven_cliff: { chance: 0.13, ids: ['clean_flow'] },
  realm_blood_tomb: { chance: 0.14, ids: ['blood_tide'] },
  realm_mirror_realm: { chance: 0.14, ids: ['shield_intercept'] },
  realm_void_abyss: { chance: 0.2, ids: ['blood_tide', 'shield_link', 'clean_flow', 'spring_relay', 'shield_intercept'] },
};

export function getAdvancedGear(id: string) {
  return ADVANCED_SIGNATURE_GEAR.find(def => def.id === id);
}

export function trialGearEffect(effectId?: string) {
  return effectId ? ADVANCED_SIGNATURE_GEAR.find(def=>def.trial && def.effectId===effectId) : undefined;
}
