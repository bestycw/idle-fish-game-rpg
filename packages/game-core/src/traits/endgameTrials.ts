import type { BattleState, GridSlot, PlayerState } from '../shared/types.js';
import { registerBusRule } from '../combat/ruleBus.js';
import { isLiving } from '../combat/lifecycle.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { ALL_SLOTS } from '../formation/grid.js';
import { ENCOUNTERS } from '../dungeon/encounters.js';
import { getProgress } from '../character/growth.js';
import { tierForLevel } from '../character/realmLadder.js';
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

/**
 * 真实挂载 1~10 重破劫飞升劫主反制机制到 BattleState（告别纯前端假文案！）。
 * 所有规则通过 CombatRuleBus 实时执行并写入战报日志，确保玩家针对性配装/调阵立竿见影。
 */
export function applyTribulationMechanicOnBattle(battle: BattleState, order: number): void {
  const clamped = Math.max(1, Math.min(10, Math.floor(order)));
  const spec = getTribulationMechanic(clamped);
  battle.tribulationOrder = clamped;
  const foes = battle.enemy.units.filter((u) => !u.shadeOf);
  const boss = foes.find((u) => u.rank === 'boss') ?? foes[0];
  if (!foes.length) return;

  switch (clamped) {
    case 1: {
      // 铁壁初成：首关已自带前排盾卫，额外附加每 2 回合久战蓄气（保持开荒首领精准标定）
      break;
    }
    case 2: {
      // 荆棘毒壳：劫主自带 14% 反伤荆棘（护卫 8%），受直击反挂流血（真实反制直伤硬拼）
      for (const f of foes) {
        f.thorns = Math.max(f.thorns ?? 0, f.rank === 'boss' ? 0.14 : 0.08);
      }
      break;
    }
    case 3: {
      // 生泉自愈：每 2 回合末劫主为己方回复 8% 生命（可被禁疗/封生完美反制！）
      if (boss) boss.t3State = { ...(boss.t3State ?? {}), tribulationHeal: true };
      break;
    }
    case 4: {
      // 蜂巢影潮：全员提速 + 40% 回响连攻
      for (const f of foes) {
        f.spd += 8;
        f.echo = Math.max(f.echo ?? 0, 0.4);
      }
      break;
    }
    case 5: {
      // 裂魂抽气：敌方命中吸取高气目标灵气
      for (const f of foes) {
        f.qiSiphon = Math.max(f.qiSiphon ?? 0, 18);
      }
      break;
    }
    case 6: {
      // 玄盾叠浪：开战叠盾 + 每 2 回合全员重铸 20% 厚盾
      for (const f of foes) {
        f.shield += Math.max(20, Math.floor(f.maxHp * 0.25));
      }
      break;
    }
    case 7: {
      // 残血狂暴：劫主血量低于 55% 攻 +45%、暴击 +30
      if (boss) boss.t3State = { ...(boss.t3State ?? {}), tribulationFrenzyReady: true };
      break;
    }
    case 8: {
      // 万毒侵脉：全员高毒侵蚀，每回合初给玩家挂中毒持续掉血
      for (const f of foes) {
        f.masteryRating = (f.masteryRating ?? 0) + 28;
      }
      break;
    }
    case 9: {
      // 绝域反噬：高防高韧（抗暴 +25%、防御/灵防 +20%），单段直击反制
      for (const f of foes) {
        f.def = Math.round(f.def * 1.2);
        f.res = Math.round(f.res * 1.2);
        f.critResist = Math.min(0.55, (f.critResist ?? 0) + 0.25);
        f.thorns = Math.max(f.thorns ?? 0, 0.14);
      }
      break;
    }
    case 10: {
      // 万法终劫：厚盾 + 18% 荆棘反伤 + 半血狂暴 + 每 3 回合重铸护盾（确保化神成型 5 人队 10~15 回合张力取胜，不恶性超时）
      for (const f of foes) {
        f.shield += Math.max(30, Math.floor(f.maxHp * 0.15));
        f.thorns = Math.max(f.thorns ?? 0, 0.18);
        f.critResist = Math.min(0.42, (f.critResist ?? 0) + 0.12);
      }
      if (boss) boss.t3State = { ...(boss.t3State ?? {}), tribulationFrenzyReady: true };
      break;
    }
  }

  battle.log.push(`✦ 破劫机制【${spec.affixTitle}】激活：${spec.affixRule}`);
}

function isEnemySideOwner(owner: { uid: string }, battle: BattleState): boolean {
  return battle.enemy.units.some((u) => u.uid === owner.uid);
}

// ─── 十重破劫天阶实时规则总线挂钩（真实生效，杜绝假文案） ───

registerBusRule({
  id: 'tribulation:thorns_bleed',
  source: 'field',
  name: '荆棘毒壳',
  priority: 45,
  perUnitTurnLimit: 1,
  triggers: ['on_ally_attacked'],
  run(owner, ctx) {
    if (ctx.state.tribulationOrder !== 2) return false;
    if (!isEnemySideOwner(owner, ctx.state) || owner.rank !== 'boss') return false;
    if (!ctx.target || ctx.target.uid !== owner.uid || !ctx.actor || !isLiving(ctx.actor)) return false;
    ctx.actions.applyStatus(owner, ctx.actor, 'bleed', 2, {
      value: 0.02,
    });
    return true;
  },
});

registerBusRule({
  id: 'tribulation:turn_end_hooks',
  source: 'field',
  name: '破劫天阶法则',
  priority: 46,
  perUnitTurnLimit: 1,
  triggers: ['on_turn_end'],
  run(owner, ctx) {
    const order = ctx.state.tribulationOrder;
    if (!order || !isEnemySideOwner(owner, ctx.state)) return false;
    const foes = ctx.state.enemy.units.filter((u) => !u.shadeOf && isLiving(u));
    const lead = foes.find((u) => u.rank === 'boss') ?? foes[0];
    if (!lead || lead.uid !== owner.uid) return false;

    if (order === 1 && ctx.state.turn % 3 === 0) {
      for (const f of foes) {
        ctx.actions.grantQi(lead, f, 6, {
          source: 'tribulation_iron_qi',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (g) => `【铁壁初成】${f.name} 久战回气 +${g}！`,
        });
      }
      return true;
    }

    if (order === 3 && ctx.state.turn % 3 === 0) {
      let healedAny = false;
      for (const f of foes) {
        if (f.hp >= f.maxHp) continue;
        const healAmt = Math.max(1, Math.round(f.maxHp * 0.05));
        const res = ctx.actions.healUnit(lead, f, healAmt, {
          source: 'tribulation_spring_heal',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (applied) =>
            applied > 0
              ? `【生泉自愈】${f.name} 汲取泉灵回复 ${formatStat(applied)} 生命！`
              : `【生泉自愈】${f.name} 受禁疗封生压制，回血失效！`,
        });
        if (res.applied > 0) healedAny = true;
      }
      return healedAny;
    }

    if (order === 4) {
      // 蜂巢影潮：即便敌方为叠盾/辅助怪，每回合末亦由全体存活敌军发动多目标蜂巢连袭，直扑我方中后排脆皮！
      const playerLiving = ctx.state.player.units.filter((u) => !u.shadeOf && isLiving(u));
      if (!playerLiving.length) return false;
      const backFirst = [...playerLiving].sort((a, b) => b.slot - a.slot);
      let anyHit = false;
      for (let i = 0; i < foes.length; i += 1) {
        const attacker = foes[i]!;
        const victim = backFirst[i % backFirst.length]!;
        if (!isLiving(victim)) continue;
        const dmg = Math.max(10, Math.round(attacker.atk * 0.32));
        const res = ctx.actions.dealRuleDamage(attacker, victim, dmg, {
          source: 'tribulation_hive_swarm',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (d) => `【蜂巢影潮】${attacker.name} 蜂群掠袭 ${victim.name} 造成 ${formatStat(d)} 伤害！`,
        });
        if (res.dealt > 0) anyHit = true;
      }
      return anyHit;
    }

    if (order === 5) {
      // 裂魂抽气：每回合末劫主锁定我方灵气最高主力，抽取 16 点灵气并明文播报！
      const playerLiving = ctx.state.player.units.filter((u) => !u.shadeOf && isLiving(u));
      if (!playerLiving.length) return false;
      const topQi = [...playerLiving].sort((a, b) => b.qi - a.qi || a.slot - b.slot)[0]!;
      const drain = Math.min(16, topQi.qi);
      if (drain > 0) {
        topQi.qi = Math.max(0, topQi.qi - drain);
        ctx.state.log.push(`【裂魂抽气】${lead.name} 锁定高气主力 ${topQi.name}，抽离 ${Math.round(drain)} 点灵气！`);
        return true;
      }
      return false;
    }

    if ((order === 6 && ctx.state.turn % 3 === 0) || (order === 10 && ctx.state.turn % 3 === 0)) {
      const pct = order === 10 ? 0.12 : 0.16;
      for (const f of foes) {
        ctx.actions.grantShield(lead, f, Math.max(10, Math.round(f.maxHp * pct)), {
          source: 'tribulation_shield_wave',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (amt) => `【${order === 10 ? '万法终劫' : '玄盾叠浪'}】${f.name} 重铸 ${formatStat(amt)} 厚盾！`,
        });
      }
      return true;
    }

    if (order === 8) {
      const targets = ctx.state.player.units.filter((u) => !u.shadeOf && isLiving(u));
      for (const p of targets) {
        ctx.actions.applyStatus(lead, p, 'poison', 2, {
          value: 0.04,
        });
      }
      return targets.length > 0;
    }

    return false;
  },
});

registerBusRule({
  id: 'tribulation:frenzy_threshold',
  source: 'field',
  name: '残血狂暴',
  priority: 44,
  perUnitTurnLimit: 1,
  triggers: ['on_ally_attacked', 'on_turn_start'],
  run(owner, ctx) {
    const order = ctx.state.tribulationOrder;
    if (order !== 7 && order !== 10) return false;
    if (!isEnemySideOwner(owner, ctx.state)) return false;
    if (!owner.t3State?.tribulationFrenzyReady || owner.t3State?.tribulationFrenzied) return false;
    if (owner.hp / Math.max(1, owner.maxHp) > 0.55) return false;
    owner.t3State.tribulationFrenzied = true;
    owner.atk = Math.round(owner.atk * 1.45);
    owner.critRating = (owner.critRating ?? 0) + 30;
    ctx.state.log.push(`✦ 【残血狂暴】${owner.name} 跌破半血，煞气沸腾：攻击飙升 45%、暴击暴涨！`);
    return true;
  },
});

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
    encounterId: 'boss_oil',
    pressure: 1.2,
    applyModifier(b) {
      for (const f of b.enemy.units) f.thorns = Math.max(f.thorns ?? 0, 0.3);
    },
  },
  {
    title: '狂潮群魔劫阵',
    affixName: '五魔合击',
    affixBlurb: '敌全员身法 +8 且满编五怪，检验十字溅射、全体扩散与击杀滚雪球！',
    encounterId: 'boss_raiders',
    pressure: 1.25,
    applyModifier(b) {
      // 补足满编 5 魔，保证真正五魔合击而非 3 怪替补
      const occupied = new Set<GridSlot>(b.enemy.units.map((u) => u.slot));
      const freeSlots = ALL_SLOTS.filter((s) => !occupied.has(s));
      const templateUnit = b.enemy.units.find((u) => u.rank !== 'boss') ?? b.enemy.units[0];
      let extraIdx = 0;
      while (b.enemy.units.length < 5 && freeSlots.length > 0 && templateUnit) {
        const slot = freeSlots.shift()!;
        extraIdx += 1;
        b.enemy.units.push({
          ...templateUnit,
          uid: `daily_crowd_extra_${extraIdx}_${slot}`,
          name: `狂潮魔卒${extraIdx}`,
          slot,
          rank: 'normal',
          hp: templateUnit.maxHp,
          statuses: [],
          t3State: {},
        });
      }
      for (const f of b.enemy.units) {
        f.spd += 8;
        f.maxHp = Math.round(f.maxHp * 1.18);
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
  // 每日天劫按主角离散大境查静态表缩放攻防血（延伸至炼虚/合体/大乘不封顶，真正检验构筑克制，告别白板 31/32 碾压！）
  const DAILY_TIER_SCALE: Record<number, { hp: number; atk: number; def: number }> = {
    0: { hp: 1.65, atk: 1.55, def: 1.35 },    // 炼气
    1: { hp: 9.2, atk: 9.5, def: 7.4 },       // 筑基
    2: { hp: 26.0, atk: 28.0, def: 21.0 },    // 开光
    3: { hp: 66.0, atk: 62.0, def: 46.0 },    // 辟谷
    4: { hp: 165.0, atk: 148.0, def: 105.0 }, // 金丹
    5: { hp: 360.0, atk: 295.0, def: 215.0 }, // 元婴
    6: { hp: 680.0, atk: 510.0, def: 365.0 }, // 化神
  };
  const heroProg = getProgress(player, 'hero');
  const rawTier = Math.max(heroProg.breakthroughTier, tierForLevel(heroProg.level));
  const tierScale =
    rawTier <= 6
      ? DAILY_TIER_SCALE[rawTier]!
      : {
          hp: Math.round(680 * Math.pow(1.48, rawTier - 6)),
          atk: Math.round(510 * Math.pow(1.42, rawTier - 6)),
          def: Math.round(365 * Math.pow(1.38, rawTier - 6)),
        };
  for (const foe of battle.enemy.units) {
    foe.maxHp = Math.round(foe.maxHp * tierScale.hp);
    foe.hp = foe.maxHp;
    foe.atk = Math.max(foe.atk, Math.round(foe.atk * tierScale.atk));
    foe.def = Math.max(foe.def, Math.round(foe.def * tierScale.def));
    foe.res = Math.max(foe.res, Math.round(foe.res * tierScale.def));
    if (foe.shield > 0) {
      foe.shield = Math.round(foe.shield * tierScale.hp);
    }
  }
  battle.antiFtkTurn1 = true;
  prepareTwin(player, battle);
  prepareShadows(player, battle);
  spec.applyModifier(battle);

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
