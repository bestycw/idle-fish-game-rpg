import { getTemplate } from '../templates.js';
import type { UnitRuntime } from '../../shared/types.js';
import { LEGEND_TAG_BY_TEMPLATE } from './legendTagMembers.js';

export type LegendTagId =
  | 'tag_first_emperor'
  | 'tag_war_god'
  | 'tag_master_mind'
  | 'tag_loyal_soul'
  | 'tag_fengshen'
  | 'tag_myth_ancestor'
  | 'tag_journey_west'
  | 'tag_demon_king'
  | 'tag_sword_immortal'
  | 'tag_beauty_calamity'
  | 'tag_healer_sage'
  | 'tag_outlaw_hero'
  | 'tag_hundred_schools'
  | 'tag_women_legend';

export type LegendTagEffect =
  | { kind: 'team_start_qi'; amount: number }
  | { kind: 'team_stat_mult'; stat: 'atk' | 'def' | 'res' | 'maxHp'; mult: number }
  | { kind: 'team_spd'; amount: number }
  | { kind: 'team_final_dmg'; amount: number }
  /** 仅带该标签的绝品 */
  | { kind: 'tag_members_final_dmg'; amount: number }
  | { kind: 'tag_members_crit_rating'; amount: number }
  | { kind: 'tag_members_crit_dmg_rating'; amount: number }
  | { kind: 'tag_members_mastery_rating'; amount: number }
  | { kind: 'tag_members_pen_rating'; amount: number }
  | { kind: 'tag_members_tenacity_rating'; amount: number }
  | { kind: 'tag_members_basic_qi'; amount: number }
  | { kind: 'tag_members_stat_mult'; stat: 'atk' | 'def' | 'res' | 'maxHp'; mult: number };

export type LegendTagTier = {
  minCount: number;
  effects: LegendTagEffect[];
  log: string;
};

export type LegendTagDef = {
  id: LegendTagId;
  label: string;
  blurb: string;
  tiers: LegendTagTier[];
};

export type ActiveLegendTag = {
  def: LegendTagDef;
  count: number;
  tier: LegendTagTier;
};

const TAG_REGISTRY: LegendTagDef[] = [
  {
    id: 'tag_first_emperor',
    label: '千古一帝',
    blurb: '开国定鼎、称尊一方',
    tiers: [
      {
        minCount: 2,
        log: '敕令初颁',
        effects: [
          { kind: 'tag_members_final_dmg', amount: 0.05 },
          { kind: 'team_stat_mult', stat: 'maxHp', mult: 1.04 },
        ],
      },
      {
        minCount: 3,
        log: '万国来朝',
        effects: [
          { kind: 'tag_members_final_dmg', amount: 0.08 },
          { kind: 'team_final_dmg', amount: 0.04 },
          { kind: 'team_start_qi', amount: 4 },
        ],
      },
      {
        minCount: 4,
        log: '千秋一统',
        effects: [
          { kind: 'tag_members_final_dmg', amount: 0.12 },
          { kind: 'team_final_dmg', amount: 0.06 },
          { kind: 'team_stat_mult', stat: 'atk', mult: 1.04 },
        ],
      },
    ],
  },
  {
    id: 'tag_war_god',
    label: '万世名将',
    blurb: '阵前定军、万人敌',
    tiers: [
      {
        minCount: 2,
        log: '锋出鞘',
        effects: [
          { kind: 'tag_members_final_dmg', amount: 0.06 },
          { kind: 'tag_members_crit_rating', amount: 14 },
        ],
      },
      {
        minCount: 3,
        log: '百战不殆',
        effects: [
          { kind: 'tag_members_final_dmg', amount: 0.1 },
          { kind: 'tag_members_pen_rating', amount: 10 },
          { kind: 'tag_members_crit_dmg_rating', amount: 8 },
        ],
      },
      {
        minCount: 4,
        log: '国士无双',
        effects: [
          { kind: 'tag_members_final_dmg', amount: 0.15 },
          { kind: 'tag_members_crit_rating', amount: 20 },
          { kind: 'team_spd', amount: 2 },
        ],
      },
    ],
  },
  {
    id: 'tag_master_mind',
    label: '绝代谋臣',
    blurb: '运筹帷幄、借势成事',
    tiers: [
      {
        minCount: 2,
        log: '庙算先机',
        effects: [
          { kind: 'team_start_qi', amount: 6 },
          { kind: 'tag_members_mastery_rating', amount: 16 },
        ],
      },
      {
        minCount: 3,
        log: '空城胆色',
        effects: [
          { kind: 'team_start_qi', amount: 8 },
          { kind: 'tag_members_mastery_rating', amount: 24 },
          { kind: 'tag_members_final_dmg', amount: 0.05 },
        ],
      },
      {
        minCount: 4,
        log: '算无遗策',
        effects: [
          { kind: 'team_start_qi', amount: 10 },
          { kind: 'tag_members_mastery_rating', amount: 32 },
          { kind: 'team_final_dmg', amount: 0.05 },
        ],
      },
    ],
  },
  {
    id: 'tag_loyal_soul',
    label: '忠义千秋',
    blurb: '信义重于生死',
    tiers: [
      {
        minCount: 2,
        log: '同袍并肩',
        effects: [
          { kind: 'tag_members_tenacity_rating', amount: 18 },
          { kind: 'tag_members_stat_mult', stat: 'def', mult: 1.05 },
        ],
      },
      {
        minCount: 3,
        log: '誓死不降',
        effects: [
          { kind: 'tag_members_tenacity_rating', amount: 28 },
          { kind: 'team_stat_mult', stat: 'def', mult: 1.05 },
          { kind: 'team_stat_mult', stat: 'res', mult: 1.04 },
        ],
      },
      {
        minCount: 4,
        log: '浩气长存',
        effects: [
          { kind: 'tag_members_tenacity_rating', amount: 36 },
          { kind: 'tag_members_stat_mult', stat: 'maxHp', mult: 1.06 },
          { kind: 'team_start_qi', amount: 3 },
        ],
      },
    ],
  },
  {
    id: 'tag_fengshen',
    label: '封神榜',
    blurb: '阐截之争、榜上有名',
    tiers: [
      {
        minCount: 2,
        log: '榜光微照',
        effects: [
          { kind: 'tag_members_mastery_rating', amount: 20 },
          { kind: 'team_stat_mult', stat: 'res', mult: 1.05 },
        ],
      },
      {
        minCount: 3,
        log: '法宝齐出',
        effects: [
          { kind: 'tag_members_mastery_rating', amount: 30 },
          { kind: 'tag_members_final_dmg', amount: 0.07 },
          { kind: 'team_start_qi', amount: 5 },
        ],
      },
      {
        minCount: 4,
        log: '封神正位',
        effects: [
          { kind: 'tag_members_mastery_rating', amount: 40 },
          { kind: 'tag_members_final_dmg', amount: 0.11 },
          { kind: 'team_final_dmg', amount: 0.04 },
        ],
      },
    ],
  },
  {
    id: 'tag_myth_ancestor',
    label: '开天立极',
    blurb: '造序补天、文明初光',
    tiers: [
      {
        minCount: 2,
        log: '混沌初开',
        effects: [
          { kind: 'team_stat_mult', stat: 'maxHp', mult: 1.05 },
          { kind: 'tag_members_stat_mult', stat: 'res', mult: 1.04 },
        ],
      },
      {
        minCount: 3,
        log: '补天续运',
        effects: [
          { kind: 'team_stat_mult', stat: 'maxHp', mult: 1.08 },
          { kind: 'tag_members_tenacity_rating', amount: 22 },
          { kind: 'team_start_qi', amount: 4 },
        ],
      },
      {
        minCount: 4,
        log: '万法归宗',
        effects: [
          { kind: 'team_stat_mult', stat: 'maxHp', mult: 1.1 },
          { kind: 'team_final_dmg', amount: 0.05 },
          { kind: 'tag_members_basic_qi', amount: 2 },
        ],
      },
    ],
  },
  {
    id: 'tag_journey_west',
    label: '西游释厄',
    blurb: '西行历劫、降伏心魔',
    tiers: [
      {
        minCount: 2,
        log: '心魔初降',
        effects: [
          { kind: 'tag_members_basic_qi', amount: 2 },
          { kind: 'tag_members_stat_mult', stat: 'res', mult: 1.05 },
        ],
      },
      {
        minCount: 3,
        log: '九九归真',
        effects: [
          { kind: 'tag_members_basic_qi', amount: 3 },
          { kind: 'tag_members_final_dmg', amount: 0.06 },
          { kind: 'team_start_qi', amount: 4 },
        ],
      },
      {
        minCount: 4,
        log: '斗战齐天',
        effects: [
          { kind: 'tag_members_basic_qi', amount: 4 },
          { kind: 'tag_members_final_dmg', amount: 0.1 },
          { kind: 'team_spd', amount: 1 },
        ],
      },
    ],
  },
  {
    id: 'tag_demon_king',
    label: '妖王霸主',
    blurb: '占山称王、惑世乱心',
    tiers: [
      {
        minCount: 2,
        log: '妖气侵阵',
        effects: [
          { kind: 'tag_members_final_dmg', amount: 0.07 },
          { kind: 'tag_members_crit_dmg_rating', amount: 12 },
        ],
      },
      {
        minCount: 3,
        log: '惑心乱武',
        effects: [
          { kind: 'tag_members_final_dmg', amount: 0.11 },
          { kind: 'tag_members_mastery_rating', amount: 18 },
          { kind: 'team_final_dmg', amount: 0.03 },
        ],
      },
      {
        minCount: 4,
        log: '魔王降世',
        effects: [
          { kind: 'tag_members_final_dmg', amount: 0.14 },
          { kind: 'tag_members_crit_dmg_rating', amount: 18 },
          { kind: 'tag_members_pen_rating', amount: 8 },
        ],
      },
    ],
  },
  {
    id: 'tag_sword_immortal',
    label: '剑仙诗魄',
    blurb: '剑气与诗酒、侠骨',
    tiers: [
      {
        minCount: 2,
        log: '剑意初凝',
        effects: [
          { kind: 'tag_members_pen_rating', amount: 12 },
          { kind: 'tag_members_crit_rating', amount: 10 },
        ],
      },
      {
        minCount: 3,
        log: '酒酣诗剑',
        effects: [
          { kind: 'tag_members_pen_rating', amount: 18 },
          { kind: 'tag_members_final_dmg', amount: 0.08 },
          { kind: 'tag_members_crit_dmg_rating', amount: 10 },
        ],
      },
      {
        minCount: 4,
        log: '天外飞仙',
        effects: [
          { kind: 'tag_members_pen_rating', amount: 24 },
          { kind: 'tag_members_final_dmg', amount: 0.12 },
          { kind: 'team_spd', amount: 2 },
        ],
      },
    ],
  },
  {
    id: 'tag_beauty_calamity',
    label: '倾国倾城',
    blurb: '色艺倾城、牵动战局',
    tiers: [
      {
        minCount: 2,
        log: '一顾倾城',
        effects: [
          { kind: 'tag_members_mastery_rating', amount: 22 },
          { kind: 'team_start_qi', amount: 4 },
        ],
      },
      {
        minCount: 3,
        log: '再顾倾国',
        effects: [
          { kind: 'tag_members_mastery_rating', amount: 32 },
          { kind: 'tag_members_final_dmg', amount: 0.05 },
          { kind: 'team_final_dmg', amount: 0.03 },
        ],
      },
      {
        minCount: 4,
        log: '祸国红颜',
        effects: [
          { kind: 'tag_members_mastery_rating', amount: 42 },
          { kind: 'tag_members_final_dmg', amount: 0.09 },
          { kind: 'team_start_qi', amount: 6 },
        ],
      },
    ],
  },
  {
    id: 'tag_healer_sage',
    label: '青囊圣手',
    blurb: '医道济世、续命扶危',
    tiers: [
      {
        minCount: 2,
        log: '金针渡厄',
        effects: [
          { kind: 'tag_members_stat_mult', stat: 'maxHp', mult: 1.06 },
          { kind: 'team_stat_mult', stat: 'res', mult: 1.04 },
        ],
      },
      {
        minCount: 3,
        log: '妙手回春',
        effects: [
          { kind: 'tag_members_stat_mult', stat: 'maxHp', mult: 1.09 },
          { kind: 'team_start_qi', amount: 5 },
          { kind: 'tag_members_tenacity_rating', amount: 16 },
        ],
      },
      {
        minCount: 4,
        log: '悬壶天下',
        effects: [
          { kind: 'tag_members_stat_mult', stat: 'maxHp', mult: 1.12 },
          { kind: 'team_stat_mult', stat: 'def', mult: 1.05 },
          { kind: 'tag_members_basic_qi', amount: 2 },
        ],
      },
    ],
  },
  {
    id: 'tag_outlaw_hero',
    label: '聚义梁山',
    blurb: '替天行道、草莽聚义',
    tiers: [
      {
        minCount: 2,
        log: '义旗初起',
        effects: [
          { kind: 'tag_members_stat_mult', stat: 'atk', mult: 1.05 },
          { kind: 'team_spd', amount: 1 },
        ],
      },
      {
        minCount: 3,
        log: '替天行道',
        effects: [
          { kind: 'tag_members_stat_mult', stat: 'atk', mult: 1.08 },
          { kind: 'tag_members_final_dmg', amount: 0.06 },
          { kind: 'team_start_qi', amount: 3 },
        ],
      },
      {
        minCount: 4,
        log: '百八星聚',
        effects: [
          { kind: 'tag_members_stat_mult', stat: 'atk', mult: 1.1 },
          { kind: 'tag_members_final_dmg', amount: 0.1 },
          { kind: 'team_final_dmg', amount: 0.04 },
        ],
      },
    ],
  },
  {
    id: 'tag_hundred_schools',
    label: '百家争锋',
    blurb: '兵纵横、术与器',
    tiers: [
      {
        minCount: 2,
        log: '奇正相生',
        effects: [
          { kind: 'tag_members_pen_rating', amount: 14 },
          { kind: 'tag_members_mastery_rating', amount: 14 },
        ],
      },
      {
        minCount: 3,
        log: '围魏救赵',
        effects: [
          { kind: 'tag_members_pen_rating', amount: 20 },
          { kind: 'team_start_qi', amount: 6 },
          { kind: 'tag_members_final_dmg', amount: 0.05 },
        ],
      },
      {
        minCount: 4,
        log: '不战屈人',
        effects: [
          { kind: 'tag_members_pen_rating', amount: 28 },
          { kind: 'tag_members_mastery_rating', amount: 28 },
          { kind: 'team_final_dmg', amount: 0.06 },
        ],
      },
    ],
  },
  {
    id: 'tag_women_legend',
    label: '巾帼绝色',
    blurb: '挂帅、替父、断情',
    tiers: [
      {
        minCount: 2,
        log: '红妆披甲',
        effects: [
          { kind: 'tag_members_stat_mult', stat: 'atk', mult: 1.04 },
          { kind: 'tag_members_tenacity_rating', amount: 14 },
        ],
      },
      {
        minCount: 3,
        log: '挂帅出征',
        effects: [
          { kind: 'tag_members_stat_mult', stat: 'atk', mult: 1.07 },
          { kind: 'tag_members_final_dmg', amount: 0.06 },
          { kind: 'team_spd', amount: 1 },
        ],
      },
      {
        minCount: 4,
        log: '巾帼不让',
        effects: [
          { kind: 'tag_members_stat_mult', stat: 'atk', mult: 1.1 },
          { kind: 'tag_members_final_dmg', amount: 0.09 },
          { kind: 'tag_members_crit_rating', amount: 12 },
        ],
      },
    ],
  },
];

const TAG_BY_ID = new Map(TAG_REGISTRY.map((d) => [d.id, d]));

export function getLegendTagDef(id: LegendTagId): LegendTagDef | undefined {
  return TAG_BY_ID.get(id);
}

export function listLegendTagDefs(): LegendTagDef[] {
  return [...TAG_REGISTRY];
}

export function legendTagsFor(templateId: string): LegendTagId[] {
  const t = getTemplate(templateId);
  if (!t || t.rarity !== 'legendary') return [];
  const raw = LEGEND_TAG_BY_TEMPLATE[templateId];
  if (!raw?.length) return [];
  return raw as LegendTagId[];
}

export function legendTagLabelsFor(templateId: string): string[] {
  return legendTagsFor(templateId).map((id) => TAG_BY_ID.get(id)?.label ?? id);
}

function countTags(deployedIds: string[], extraTags?: readonly string[]): Map<LegendTagId, number> {
  const counts = new Map<LegendTagId, number>();
  for (const id of deployedIds) {
    for (const tag of legendTagsFor(id)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  if (extraTags?.length) {
    for (const raw of extraTags) {
      if (TAG_BY_ID.has(raw as LegendTagId)) {
        const tag = raw as LegendTagId;
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
  }
  return counts;
}

function pickTier(def: LegendTagDef, count: number): LegendTagTier | null {
  let best: LegendTagTier | null = null;
  for (const tier of def.tiers) {
    if (count >= tier.minCount) best = tier;
  }
  return best;
}

function unitHasLegendTag(u: UnitRuntime, tagId: LegendTagId): boolean {
  if (legendTagsFor(u.templateId).includes(tagId)) return true;
  if (u.soulAspect?.tags?.includes(tagId)) return true;
  return false;
}

function tagHolders(units: UnitRuntime[], tagId: LegendTagId): UnitRuntime[] {
  return units.filter((u) => unitHasLegendTag(u, tagId));
}

function applyStatMult(u: UnitRuntime, stat: 'atk' | 'def' | 'res' | 'maxHp', mult: number): void {
  if (stat === 'atk') u.atk = Math.round(u.atk * mult);
  if (stat === 'def') u.def = Math.round(u.def * mult);
  if (stat === 'res') u.res = Math.round(u.res * mult);
  if (stat === 'maxHp') {
    u.maxHp = Math.round(u.maxHp * mult);
    u.hp = Math.min(u.hp, u.maxHp);
  }
}

function applyOneEffect(
  fx: LegendTagEffect,
  units: UnitRuntime[],
  holders: UnitRuntime[],
): void {
  switch (fx.kind) {
    case 'team_start_qi':
      for (const u of units) u.startQiBonus = (u.startQiBonus ?? 0) + fx.amount;
      break;
    case 'team_spd':
      for (const u of units) u.spd += fx.amount;
      break;
    case 'team_final_dmg':
      for (const u of units) u.finalDmgBonus += fx.amount;
      break;
    case 'team_stat_mult':
      for (const u of units) applyStatMult(u, fx.stat, fx.mult);
      break;
    case 'tag_members_final_dmg':
      for (const u of holders) u.finalDmgBonus += fx.amount;
      break;
    case 'tag_members_crit_rating':
      for (const u of holders) u.critRating += fx.amount;
      break;
    case 'tag_members_crit_dmg_rating':
      for (const u of holders) u.critDmgRating += fx.amount;
      break;
    case 'tag_members_mastery_rating':
      for (const u of holders) u.masteryRating += fx.amount;
      break;
    case 'tag_members_pen_rating':
      for (const u of holders) u.penRating += fx.amount;
      break;
    case 'tag_members_tenacity_rating':
      for (const u of holders) u.tenacityRating += fx.amount;
      break;
    case 'tag_members_basic_qi':
      for (const u of holders) u.basicQiBonus = (u.basicQiBonus ?? 0) + fx.amount;
      break;
    case 'tag_members_stat_mult':
      for (const u of holders) applyStatMult(u, fx.stat, fx.mult);
      break;
    default:
      break;
  }
}

export function resolveActiveLegendTags(
  deployedIds: string[],
  extraTags?: readonly string[],
): ActiveLegendTag[] {
  const counts = countTags(deployedIds, extraTags);
  const out: ActiveLegendTag[] = [];
  for (const def of TAG_REGISTRY) {
    const count = counts.get(def.id) ?? 0;
    const tier = pickTier(def, count);
    if (tier) out.push({ def, count, tier });
  }
  return out;
}

/** 联合统计上阵本体与各自附体名宿法相的标签羁绊（5 本体 + 5 法相最多 10 路拼图）。 */
export function resolveActiveLegendTagsForUnits(units: readonly UnitRuntime[]): ActiveLegendTag[] {
  const realUnits = units.filter((u) => !u.shadeOf && !u.weaponSpiritOf);
  const deployedIds = realUnits.map((u) => u.templateId);
  const aspectTags = realUnits.flatMap((u) => u.soulAspect?.tags ?? []);
  return resolveActiveLegendTags(deployedIds, aspectTags);
}

export function applyLegendTagEffects(units: UnitRuntime[], active: ActiveLegendTag[]): void {
  for (const bond of active) {
    const holders = tagHolders(units, bond.def.id);
    for (const fx of bond.tier.effects) {
      applyOneEffect(fx, units, holders);
    }
  }
}

export function legendTagLogLines(active: ActiveLegendTag[]): string[] {
  return active.map((a) => `羁绊【${a.def.label}】×${a.count}·${a.tier.log}。`);
}

export function legendTagPreviewLine(
  deployedIds: string[],
  extraTags?: readonly string[],
): string | null {
  const active = resolveActiveLegendTags(deployedIds, extraTags);
  if (active.length === 0) return null;
  return active.map((a) => `${a.def.label}×${a.count}·${a.tier.log}`).join(' · ');
}

export function legendTagNearHint(
  deployedIds: string[],
  extraTags?: readonly string[],
): string | null {
  const counts = countTags(deployedIds, extraTags);
  let best: { def: LegendTagDef; n: number; next: number } | null = null;
  for (const def of TAG_REGISTRY) {
    const n = counts.get(def.id) ?? 0;
    if (n === 0) continue;
    const nextTier = def.tiers.find((t) => t.minCount > n);
    if (!nextTier) continue;
    if (!best || nextTier.minCount - n < best.next - best.n) {
      best = { def, n, next: nextTier.minCount };
    }
  }
  if (!best) return null;
  return `再上阵 ${best.next - best.n} 名【${best.def.label}】→ 升至下一档羁绊`;
}

export function legendTagBonusSummary(def: LegendTagDef): string {
  return def.tiers
    .map((t) => `${t.minCount}人·${t.log}：${tierEffectText(t)}`)
    .join('；');
}

function tierEffectText(tier: LegendTagTier): string {
  const bits: string[] = [];
  for (const fx of tier.effects) {
    bits.push(effectLabel(fx));
  }
  return bits.join('、') || tier.log;
}

function effectLabel(fx: LegendTagEffect): string {
  switch (fx.kind) {
    case 'team_start_qi':
      return `全队开战气+${fx.amount}`;
    case 'team_spd':
      return `全队速+${fx.amount}`;
    case 'team_final_dmg':
      return `全队终伤+${Math.round(fx.amount * 100)}%`;
    case 'team_stat_mult': {
      const pct = Math.round((fx.mult - 1) * 100);
      const stat =
        fx.stat === 'atk' ? '攻' : fx.stat === 'def' ? '防' : fx.stat === 'res' ? '抗' : '生命';
      return `全队${stat}+${pct}%`;
    }
    case 'tag_members_final_dmg':
      return `同羁绊终伤+${Math.round(fx.amount * 100)}%`;
    case 'tag_members_crit_rating':
      return `同羁绊暴击+${fx.amount}`;
    case 'tag_members_crit_dmg_rating':
      return `同羁绊暴伤+${fx.amount}`;
    case 'tag_members_mastery_rating':
      return `同羁绊精通+${fx.amount}`;
    case 'tag_members_pen_rating':
      return `同羁绊穿透+${fx.amount}`;
    case 'tag_members_tenacity_rating':
      return `同羁绊韧性+${fx.amount}`;
    case 'tag_members_basic_qi':
      return `同羁绊普攻回气+${fx.amount}`;
    case 'tag_members_stat_mult': {
      const pct = Math.round((fx.mult - 1) * 100);
      const stat =
        fx.stat === 'atk' ? '攻' : fx.stat === 'def' ? '防' : fx.stat === 'res' ? '抗' : '生命';
      return `同羁绊${stat}+${pct}%`;
    }
    default:
      return '';
  }
}
