import type { BattleState, PlayerState } from '../shared/types.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { ENCOUNTERS } from '../dungeon/encounters.js';
import { prepareShadows } from './shadows.js';
import { prepareTwin } from './twin.js';
import { extractBattleTelemetry, type BattleTelemetry } from './combatDummy.js';
import { formatStat } from '../shared/statScale.js';

// ─── 1. 十重破劫天阶：每一重劫主的鲜明反制词条与破局思路 ───────────────────────────────

export interface TribulationMechanicDef {
  order: number;
  affixTitle: string;
  affixRule: string;
  counterTip: string;
}

export const TRIBULATION_MECHANICS: readonly TribulationMechanicDef[] = [
  { order: 1, affixTitle: '铁壁初成', affixRule: '守关怪前排叠盾抗压，久战回气。', counterTip: '建议在法阵装【穿盾破壁】或【伪破壁】抢破首盾。' },
  { order: 2, affixTitle: '荆棘毒壳', affixRule: '受直击时反弹伤害并挂流血。', counterTip: '建议编排【溢疗→灵伤/叠毒】或【己盾碎→反震】绕开硬拼。' },
  { order: 3, affixTitle: '生泉自愈', affixRule: '敌阵含高额回血，拖久易满血反扑。', counterTip: '建议【暴击→叠流血 + 引爆异常】或装备【封生】禁疗瞬杀。' },
  { order: 4, affixTitle: '蜂巢影潮', affixRule: '多目标高频连攻，极易压垮脆皮后排。', counterTip: '建议【击杀时→全队回血】配【十字溅射/全体扩散】清场。' },
  { order: 5, affixTitle: '裂魂抽气', affixRule: '敌方优先吸取我方高气主力灵气。', counterTip: '建议编排【挂异常/暴击→全队充能】强行撑起大招循环。' },
  { order: 6, affixTitle: '玄盾叠浪', affixRule: '每数回合全队重铸厚盾，常规输出刮痧。', counterTip: '建议【破敌盾/伪破壁】联动【引雷/碎盾】借敌盾反炸全场。' },
  { order: 7, affixTitle: '残血狂暴', affixRule: '首领半血后攻击飙升，易瞬间秒杀前排。', counterTip: '建议【盾爆天劫】或【万蚀同爆】在半血线一波斩杀。' },
  { order: 8, affixTitle: '万毒侵脉', affixRule: '全屏持续掉血与减益叠加。', counterTip: '建议【全队回血→溢疗触发】配合济世套净疗反向充能。' },
  { order: 9, affixTitle: '绝域反噬', affixRule: '高防高韧且反制单段大招。', counterTip: '建议【双生回响】+ 多段异常引爆，以多段真实连携撕裂。' },
  { order: 10, affixTitle: '万法终劫', affixRule: '兼备厚盾、反伤与高压爆发的终极验阵考场。', counterTip: '需自创 3 槽因果闭环 + 折阵/名宿法相全维联动方能登顶！' },
];

export function getTribulationMechanic(order: number): TribulationMechanicDef {
  return TRIBULATION_MECHANICS.find((m) => m.order === order) ?? TRIBULATION_MECHANICS[0]!;
}

// ─── 2. 每日同种天劫试炼（Daily Seed · 0 体力无限冲分 · 晒构筑码终局玩法） ────────────────

export interface DailyTrialBestRecord {
  day: string;
  won: boolean;
  bestTurns: number;
  bestRuleDamage: number;
  maxChainDepth: number;
}

export interface DailyTrialSpec {
  day: string;
  seed: number;
  title: string;
  affixName: string;
  affixBlurb: string;
  encounterId: string;
  pressure: number;
  applyModifier: (battle: BattleState) => void;
}

const DAILY_THEMES: readonly Omit<DailyTrialSpec, 'day' | 'seed'>[] = [
  {
    title: '玄冰重盾劫阵',
    affixName: '寒甲千重',
    affixBlurb: '敌全体开战获 55% 厚盾，极其考验穿盾破壁、伪破壁与盾爆流派！',
    encounterId: 'boss_shield_stack',
    pressure: 1.25,
    applyModifier(b) {
      for (const f of b.enemy.units) f.shield += Math.max(150, Math.floor(f.maxHp * 0.55));
    },
  },
  {
    title: '血棘反噬劫阵',
    affixName: '万棘反刺',
    affixBlurb: '敌全体自带 30% 反伤荆棘，常规直击自损极重，奶转伤/流血毒爆大显神威！',
    encounterId: 'boss_oil_lord',
    pressure: 1.2,
    applyModifier(b) {
      for (const f of b.enemy.units) f.thorns = Math.max(f.thorns ?? 0, 0.3);
    },
  },
  {
    title: '狂潮群魔劫阵',
    affixName: '五魔合击',
    affixBlurb: '敌全员身法 +8 且满编五怪，检验十字溅射、全体扩散与击杀滚雪球！',
    encounterId: 'mix_crowd_01',
    pressure: 1.25,
    applyModifier(b) {
      for (const f of b.enemy.units) {
        f.spd += 8;
        f.maxHp = Math.round(f.maxHp * 1.25);
        f.hp = f.maxHp;
      }
    },
  },
  {
    title: '天雷极速劫阵',
    affixName: '先手劫雷',
    affixBlurb: '敌全员开战 +35 气抢先放大招，考验开战护盾、分身替死与盾碎反震！',
    encounterId: 'boss_shield_stack',
    pressure: 1.2,
    applyModifier(b) {
      for (const f of b.enemy.units) f.qi = Math.min(f.maxQi, f.qi + 35);
    },
  },
];

function hashDay(day: string): number {
  let h = 2166136261;
  for (let i = 0; i < day.length; i += 1) {
    h ^= day.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function todayDayKey(now = Date.now()): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDailyTrialSpec(day = todayDayKey()): DailyTrialSpec {
  const seed = hashDay(`moyu-daily:${day}`);
  const theme = DAILY_THEMES[seed % DAILY_THEMES.length]!;
  return { ...theme, day, seed };
}

export function runDailyTrial(
  player: PlayerState,
  day = todayDayKey(),
): {
  state: PlayerState;
  spec: DailyTrialSpec;
  telemetry: BattleTelemetry;
  battle: BattleState;
  isNewRecord: boolean;
  message: string;
} {
  const spec = getDailyTrialSpec(day);
  const encIndex = Math.max(
    0,
    ENCOUNTERS.findIndex((e) => e.id === spec.encounterId),
  );
  const party = buildPlayerParty(player);
  const battle = createBattle(party, spec.seed, encIndex, {
    pressure: spec.pressure,
    encounterDisplayName: `每日天劫 · ${spec.title}`,
  });
  prepareTwin(player, battle);
  prepareShadows(player, battle);
  spec.applyModifier(battle);
  // 中后期每日天劫按出战总攻设血量底线，让 Lv.500+ 高配队也能打出 4~6 回合完整因果连携
  const heroLv = player.roster?.hero?.level ?? 1;
  if (heroLv >= 160) {
    const partyTotalAtk = battle.player.units.reduce((sum, u) => sum + (u.shadeOf ? 0 : u.atk), 0);
    const desiredTotalHp = Math.round(partyTotalAtk * 11.5);
    const currentTotalHp = battle.enemy.units.reduce((sum, u) => sum + u.maxHp, 0);
    if (currentTotalHp > 0 && desiredTotalHp > currentTotalHp) {
      const boost = desiredTotalHp / currentTotalHp;
      for (const foe of battle.enemy.units) {
        foe.maxHp = Math.round(foe.maxHp * boost);
        foe.hp = foe.maxHp;
      }
    }
  }

  const finished = runAutoBattle(battle, spec.seed);
  const telemetry = extractBattleTelemetry(finished);

  const prev = player.dailyTrialBest?.day === day ? player.dailyTrialBest : undefined;
  const better =
    !prev ||
    (telemetry.won && !prev.won) ||
    (telemetry.won && prev.won && (telemetry.turns < prev.bestTurns || (telemetry.turns === prev.bestTurns && telemetry.ruleDamage > prev.bestRuleDamage))) ||
    (!telemetry.won && !prev.won && telemetry.ruleDamage > prev.bestRuleDamage);

  const nextBest: DailyTrialBestRecord = better
    ? {
        day,
        won: telemetry.won,
        bestTurns: telemetry.turns,
        bestRuleDamage: telemetry.ruleDamage,
        maxChainDepth: telemetry.maxChainDepth,
      }
    : prev!;

  return {
    state: better ? { ...player, dailyTrialBest: nextBest } : player,
    spec,
    telemetry,
    battle: finished,
    isNewRecord: better,
    message: telemetry.won
      ? `每日天劫通关（${telemetry.turns} 回合 · 因果伤害 ${formatStat(telemetry.ruleDamage)}）${better ? '，刷新今日最佳纪录！' : ''}`
      : `每日天劫惜败（${telemetry.turns} 回合 · 因果伤害 ${formatStat(telemetry.ruleDamage)}），调整法阵后再试！`,
  };
}
