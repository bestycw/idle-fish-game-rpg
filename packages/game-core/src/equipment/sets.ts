import type { EquipmentBonuses } from './equipment.js';

export interface SetPieceBonus {
  /** 件数门槛：2 或 4 */
  pieces: 2 | 4;
  label: string;
  apply: (bonus: EquipmentBonuses) => void;
  /** 复用已实现的战斗钩子；与装备同名效果不重复添加。 */
  effectAffixIds?: string[];
}

export interface SetDef {
  id: string;
  name: string;
  /** 短定位（装·风格） */
  blurb: string;
  bonuses: SetPieceBonus[];
}

/** 破军（攻）/ 铁壁（防）/ 济世（续）/ 锁心（控与自净） */
export const SET_DEFS: SetDef[] = [
  {
    id: 'set_pojun',
    name: '破军',
    blurb: '终伤与会心，适合爆发点杀',
    bonuses: [
      {
        pieces: 2,
        label: '2件·破军锋：终伤+4% · 穿透+8',
        apply: (b) => {
          b.penRating += 8;
          b.atk += 3;
          b.finalDmgBonus += 0.04;
        },
      },
      {
        pieces: 4,
        label: '4件·破军势：暴击附加流血 · 终伤+9% · 会心+14',
        effectAffixIds: ['fx_crit_bleed'],
        apply: (b) => {
          b.critRating += 14;
          b.critDmgRating += 12;
          b.finalDmgBonus += 0.09;
        },
      },
    ],
  },
  {
    id: 'set_tiebi',
    name: '铁壁',
    blurb: '气血与格挡，适合扛速攻',
    bonuses: [
      {
        pieces: 2,
        label: '2件·铁壁骨：格挡+4% · 韧性+4%',
        apply: (b) => {
          b.maxHp += 32;
          b.def += 7;
          b.block += 0.04;
          b.resilience += 0.04;
        },
      },
      {
        pieces: 4,
        label: '4件·铁壁心：格挡回复5气 · 格挡+9% · 韧性+6%',
        effectAffixIds: ['fx_block_qi'],
        apply: (b) => {
          b.block += 0.09;
          b.resilience += 0.06;
          b.tenacityRating += 14;
        },
      },
    ],
  },
  {
    id: 'set_jishi',
    name: '济世',
    blurb: '精通与灵力，适合治疗/破甲辅助',
    bonuses: [
      {
        pieces: 2,
        label: '2件·济世脉：终伤+3% · 回响+3% · 精通+10',
        apply: (b) => {
          b.masteryRating += 10;
          b.atk += 3;
          b.finalDmgBonus += 0.03;
          b.echo += 0.03;
        },
      },
      {
        pieces: 4,
        label: '4件·济世元：治疗25%净化 · 终伤+6% · 精通+16',
        effectAffixIds: ['fx_heal_cleanse'],
        apply: (b) => {
          b.tenacityRating += 14;
          b.masteryRating += 16;
          b.finalDmgBonus += 0.06;
          b.res += 6;
        },
      },
    ],
  },
  {
    id: 'set_suoxin',
    name: '锁心',
    blurb: '精通与自净，适合控场或常吃负面的一方',
    bonuses: [
      {
        pieces: 2,
        label: '2件·锁心脉：回响+4% · 韧性+3% · 精通+10',
        apply: (b) => {
          b.masteryRating += 10;
          b.maxHp += 20;
          b.echo += 0.04;
          b.resilience += 0.03;
        },
      },
      {
        pieces: 4,
        label: '4件·锁心境：每三回合自净 · 回响+6% · 身法+3',
        effectAffixIds: ['fx_self_cleanse'],
        apply: (b) => {
          b.res += 6;
          b.spd += 3;
          b.echo += 0.06;
          b.masteryRating += 12;
        },
      },
    ],
  },
];

/** 旧 demo id → 新 id（读档/库存兼容） */
export const SET_ID_ALIASES: Record<string, string> = {
  set_demo_1: 'set_pojun',
  set_demo_2: 'set_tiebi',
};

export function resolveSetId(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  return SET_ID_ALIASES[raw] ?? raw;
}

export function getSetDef(id: string): SetDef | undefined {
  const resolved = resolveSetId(id);
  return SET_DEFS.find((s) => s.id === resolved);
}

export function activeSetEffectIds(setIds: (string | undefined)[]): string[] {
  const counts = countEquippedSets(setIds);
  return [...new Set(SET_DEFS.flatMap(def => def.bonuses
    .filter(bonus => (counts.get(def.id) ?? 0) >= bonus.pieces)
    .flatMap(bonus => bonus.effectAffixIds ?? [])))];
}

export function countEquippedSets(
  setIds: (string | undefined)[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const raw of setIds) {
    const id = resolveSetId(raw);
    if (!id) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function applyActiveSetBonuses(
  bonus: EquipmentBonuses,
  counts: Map<string, number>,
): { id: string; name: string; labels: string[] }[] {
  const active: { id: string; name: string; labels: string[] }[] = [];
  for (const def of SET_DEFS) {
    const n = counts.get(def.id) ?? 0;
    if (n < 2) continue;
    const labels: string[] = [];
    for (const piece of def.bonuses) {
      if (n >= piece.pieces) {
        piece.apply(bonus);
        labels.push(piece.label);
      }
    }
    if (labels.length > 0) active.push({ id: def.id, name: def.name, labels });
  }
  return active;
}

/** 已穿戴套装进度 + 已激活件效（供 UI） */
export function listEquippedSetProgress(
  setIds: (string | undefined)[],
): { id: string; name: string; count: number; blurb: string; activeLabels: string[] }[] {
  const counts = countEquippedSets(setIds);
  const rows: {
    id: string;
    name: string;
    count: number;
    blurb: string;
    activeLabels: string[];
  }[] = [];
  for (const def of SET_DEFS) {
    const n = counts.get(def.id) ?? 0;
    if (n <= 0) continue;
    rows.push({
      id: def.id,
      name: def.name,
      count: n,
      blurb: def.blurb,
      activeLabels: def.bonuses.filter((b) => n >= b.pieces).map((b) => b.label),
    });
  }
  return rows;
}
