/**
 * 扩展卡（珍/良/凡）招牌去 kit 模板：在 compose + 绝品钩子 + 形状补丁之后套用。
 * 按篇章去 kit：西游 → 封神 → 蜀/群雄珍品。
 */
import type { SkillDef } from '../../shared/types.js';

export const EXPAND_SKILL_PATCHES: Record<string, Partial<SkillDef>> = {
  hexiangu: {
    // 原本由横扫副模组借出前排选区；治疗形状直接声明，不需要继承敌方伤害标签。
    targetPattern: 'row_front',
    blurb: '为己方前排治疗，残血目标获得更多治疗。',
  },
  honghaier: {
    name: '三昧真火',
    blurb: '真火横扫前排并灼烧；身旁有人时火势更猛。已灼烧者真火再炽、迟滞脚步（与周瑜业火分流）。',
    targetPattern: 'row_front',
    tags: ['aoe', 'damage'],
    multiplier: 1.02,
    qiCost: 52,
    damageSchool: 'spirit',
    applyStatus: [{ statusId: 'burn', duration: 2, layers: 1, value: 0.04 }],
    effects: [{ kind: 'surround', multiplier: 1.18 }],
    softModes: [
      {
        when: { kind: 'target_has_status', statusId: 'burn' },
        then: {
          statusPatches: [{ statusId: 'slow', duration: 1 }],
          multiplierDelta: 0.1,
        },
        copy: '灼烧：真火再炽',
      },
    ],
  },
  bajie: {
    name: '高老庄',
    blurb: '怒喝锁住焦点并筑盾；自己残血时盾更厚，并按挨打回血（与牛魔壁、沙僧分流）。',
    targetPattern: 'single',
    tags: ['guard', 'damage'],
    multiplier: 1.12,
    qiCost: 44,
    damageSchool: 'phys',
    applyStatus: [{ statusId: 'taunt', duration: 1 }],
    effects: [
      { kind: 'self_shield', multiplier: 0.42 },
      { kind: 'self_low_hp', value: 0.4, multiplier: 1.2 },
    ],
    softModes: [
      {
        when: { kind: 'self_hp_below', value: 0.4 },
        then: { effectPatches: [{ kind: 'heal_from_taken', value: 0.4 }] },
        copy: '残血：猪头反噬',
      },
    ],
  },
  wenzhong: {
    name: '金鞭贯列',
    blurb: '金鞭沿列破甲；对统领更疼。同列已破甲时再甩一鞭（与关羽温酒分列分流）。',
    targetPattern: 'col_focus',
    tags: ['aoe', 'damage'],
    multiplier: 1.08,
    qiCost: 52,
    damageSchool: 'phys',
    applyStatus: [{ statusId: 'shred', duration: 2, value: 0.8 }],
    effects: [{ kind: 'vs_rank', multiplier: 1.2 }],
    softModes: [
      {
        when: { kind: 'target_has_status', statusId: 'shred' },
        then: { followUp: { chance: 0.32, multiplier: 0.55, targetPattern: 'col_focus' } },
        copy: '破甲列：金鞭再甩',
      },
    ],
  },
  zhaogongming: {
    name: '财神锁脉',
    blurb: '财神断脉：闭气并抽一口元气。已闭气者再被钉住脚步（与姜子牙封神分流）。',
    targetPattern: 'single',
    tags: ['damage'],
    multiplier: 0.58,
    qiCost: 50,
    damageSchool: 'spirit',
    applyStatus: [{ statusId: 'qi_drought', duration: 2 }],
    effects: [{ kind: 'steal_qi', value: 16 }],
    softModes: [
      {
        when: { kind: 'target_has_status', statusId: 'qi_drought' },
        then: {
          statusPatches: [{ statusId: 'slow', duration: 2 }],
          effectPatches: [{ kind: 'steal_qi', value: 10 }],
        },
        copy: '已闭气：钉脉抽息',
      },
    ],
  },
  lijing: {
    name: '托塔天罡',
    blurb: '托塔压阵：为全队结界并迟滞前排。敌已迟滞时塔影更重（与牛魔壁分流）。',
    targetPattern: 'row_front',
    tags: ['aoe', 'guard'],
    multiplier: 0.82,
    qiCost: 48,
    damageSchool: 'spirit',
    applyStatus: [{ statusId: 'slow', duration: 1 }],
    effects: [{ kind: 'team_shield', multiplier: 0.36 }],
    softModes: [
      {
        when: { kind: 'target_has_status', statusId: 'slow' },
        then: { effectPatches: [{ kind: 'team_shield', multiplier: 0.44 }], multiplierDelta: 0.08 },
        copy: '已迟滞：塔影加厚',
      },
    ],
  },
  leizhenzi: {
    name: '风雷翅',
    blurb: '雷翼十字穿阵并短晕；打中后排更疼。已受制时风雷再击（与悟空十字分流）。',
    targetPattern: 'cross',
    tags: ['aoe', 'damage'],
    multiplier: 0.96,
    qiCost: 50,
    damageSchool: 'spirit',
    applyStatus: [{ statusId: 'stun', duration: 1, chance: 0.7 }],
    effects: [{ kind: 'vs_back', multiplier: 1.16 }],
    softModes: [
      {
        when: { kind: 'target_under_cc' },
        then: { followUp: { chance: 0.3, multiplier: 0.52, targetPattern: 'cross' } },
        copy: '受制：风雷再击',
      },
    ],
  },
  machao: {
    name: '西凉铁骑',
    blurb: '铁骑冲后排并挂猎印；印在身时西凉收命（与赵云龙胆分流）。',
    targetPattern: 'single',
    tags: ['pierce', 'damage'],
    multiplier: 1.88,
    qiCost: 54,
    damageSchool: 'phys',
    focusPolicy: 'backline',
    applyStatus: [{ statusId: 'mark_prey', duration: 2 }],
    effects: [{ kind: 'vs_back', multiplier: 1.14 }],
    softModes: [
      {
        when: { kind: 'target_has_status', statusId: 'mark_prey' },
        then: { effectPatches: [{ kind: 'execute', value: 0.34, multiplier: 1.35 }] },
        copy: '猎印：西凉收命',
      },
    ],
  },
  huangzhong: {
    name: '百步穿杨',
    blurb: '老将军点最脆之人；满血敌更难扛。敌血将尽时穿杨一箭（与后羿九日分流）。',
    targetPattern: 'single',
    tags: ['pierce', 'damage'],
    multiplier: 1.78,
    qiCost: 52,
    damageSchool: 'phys',
    focusPolicy: 'lowest_hp',
    applyStatus: [{ statusId: 'slow', duration: 1 }],
    effects: [{ kind: 'vs_high_hp', value: 0.6, multiplier: 1.22 }],
    softModes: [
      {
        when: { kind: 'target_hp_below', value: 0.35 },
        then: { effectPatches: [{ kind: 'execute', value: 0.35, multiplier: 1.42 }] },
        copy: '残血：穿杨一箭',
      },
    ],
  },
  guojia: {
    name: '十胜十败',
    blurb: '先算一筹：迟滞并抽气。已迟滞者十胜再算、闭气更深（与诸葛亮东风分流）。',
    targetPattern: 'single',
    tags: ['damage'],
    multiplier: 0.72,
    qiCost: 48,
    damageSchool: 'spirit',
    applyStatus: [{ statusId: 'slow', duration: 2 }],
    effects: [{ kind: 'steal_qi', value: 12 }],
    softModes: [
      {
        when: { kind: 'target_has_status', statusId: 'slow' },
        then: {
          statusPatches: [{ statusId: 'qi_drought', duration: 1 }],
          multiplierDelta: 0.1,
        },
        copy: '已迟滞：十胜再算',
      },
    ],
  },
  xuchu: {
    name: '虎痴挡关',
    blurb: '虎痴怒喝锁敌并筑厚盾；自己残血时盾墙更硬（与典韦恶来分流）。',
    targetPattern: 'single',
    tags: ['guard'],
    multiplier: 1.14,
    qiCost: 44,
    damageSchool: 'phys',
    applyStatus: [{ statusId: 'taunt', duration: 2 }],
    effects: [{ kind: 'self_shield', multiplier: 0.5 }],
    softModes: [
      {
        when: { kind: 'self_hp_below', value: 0.38 },
        then: { effectPatches: [{ kind: 'self_shield', multiplier: 0.62 }] },
        copy: '残血：虎痴铁壁',
      },
    ],
  },
  zhangliao: {
    name: '威震逍遥',
    blurb: '逍遥津浪扫一列；身旁有人时势更沉。已破甲处再斩一浪（与穆桂英挂帅分流）。',
    targetPattern: 'col_focus',
    tags: ['aoe', 'damage'],
    multiplier: 1.12,
    qiCost: 52,
    damageSchool: 'phys',
    applyStatus: [{ statusId: 'shred', duration: 1, value: 0.78 }],
    effects: [{ kind: 'surround', multiplier: 1.2 }],
    softModes: [
      {
        when: { kind: 'target_has_status', statusId: 'shred' },
        then: { followUp: { chance: 0.34, multiplier: 0.58, targetPattern: 'col_focus' } },
        copy: '破甲列：逍遥再斩',
      },
    ],
  },
  diaochan: {
    name: '闭月乱心',
    blurb: '乱心横扫前排；已乱者再被迟滞。身旁有人时月影更沉（与铁扇封招分流）。',
    targetPattern: 'row_front',
    tags: ['aoe', 'damage'],
    multiplier: 0.88,
    qiCost: 50,
    damageSchool: 'spirit',
    applyStatus: [{ statusId: 'havoc', duration: 1 }],
    effects: [{ kind: 'surround', multiplier: 1.18 }],
    softModes: [
      {
        when: { kind: 'target_has_status', statusId: 'havoc' },
        then: { statusPatches: [{ statusId: 'slow', duration: 2 }] },
        copy: '已乱：闭月迟步',
      },
    ],
  },
  shaseng: {
    name: '流沙护阵',
    blurb: '流沙护体并卸力；自己残血时为全队薄盾（西游凡品坦克招牌）。',
    targetPattern: 'single',
    tags: ['guard'],
    multiplier: 1.08,
    qiCost: 42,
    applyStatus: [{ statusId: 'shield', duration: 99, value: 0.75 }],
    effects: [{ kind: 'self_stagger' }, { kind: 'heal_from_taken', value: 0.35 }],
    softModes: [
      {
        when: { kind: 'self_hp_below', value: 0.42 },
        then: { effectPatches: [{ kind: 'team_shield', multiplier: 0.22 }] },
        copy: '残血：流沙结阵',
      },
    ],
  },
};

export function applyExpandSkillPatch(templateId: string, skill: SkillDef): SkillDef {
  const patch = EXPAND_SKILL_PATCHES[templateId];
  if (!patch) return skill;
  return {
    ...skill,
    ...patch,
    tags: patch.tags ?? skill.tags,
    applyStatus: patch.applyStatus ?? skill.applyStatus,
    effects: patch.effects !== undefined ? patch.effects : skill.effects,
    softModes: patch.softModes ?? skill.softModes,
  };
}
