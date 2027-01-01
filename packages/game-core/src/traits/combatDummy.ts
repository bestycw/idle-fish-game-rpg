import type { BattleState, PlayerState } from '../shared/types.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { ENCOUNTERS } from '../dungeon/encounters.js';
import { prepareShadows } from './shadows.js';
import { prepareTwin } from './twin.js';

export type DummyTargetId = 'shield_wall' | 'swarm_horde' | 'thorns_boss';

export interface DummyTargetDef {
  id: DummyTargetId;
  name: string;
  subtitle: string;
  blurb: string;
  encounterId: string;
  pressure: number;
  setup: (battle: BattleState) => void;
}

export const DUMMY_TARGETS: readonly DummyTargetDef[] = [
  {
    id: 'shield_wall',
    name: '玄铁重盾桩',
    subtitle: '高盾抗压 · 验穿盾/破壁',
    blurb: '全员开战叠 45% 厚盾，检验你的穿盾破壁、伪破壁与破盾跳雷连携。',
    encounterId: 'boss_shield_stack',
    pressure: 1.0,
    setup(battle) {
      for (const foe of battle.enemy.units) {
        foe.maxHp = Math.round(foe.maxHp * 1.45);
        foe.hp = foe.maxHp;
        foe.shield += Math.max(120, Math.floor(foe.maxHp * 0.45));
      }
    },
  },
  {
    id: 'swarm_horde',
    name: '五魔群聚桩',
    subtitle: '五怪满编 · 验扩散/击杀链',
    blurb: '5 名均衡标靶站满阵位，检验十字溅射、全体扩散、溅血与击杀滚雪球。',
    encounterId: 'skirmish_raiders_four',
    pressure: 0.95,
    setup(battle) {
      // 补足第 5 名标靶确保 5 怪满编（避免仅 4 怪或退化为 3 关丁）
      if (battle.enemy.units.length < 5 && battle.enemy.units[0]) {
        const used = new Set(battle.enemy.units.map((u) => u.slot));
        const freeSlot = ([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).find((s) => !used.has(s));
        if (freeSlot) {
          const base = battle.enemy.units[0];
          battle.enemy.units.push({
            ...base,
            uid: `dummy_swarm_5_${freeSlot}`,
            slot: freeSlot,
            name: '群魔桩·戊',
            statuses: [],
            t3State: {},
          });
        }
      }
      for (const foe of battle.enemy.units) {
        foe.maxHp = Math.round(foe.maxHp * 1.25);
        foe.hp = foe.maxHp;
      }
    },
  },
  {
    id: 'thorns_boss',
    name: '荆棘魔主桩',
    subtitle: '反伤高血 · 验疗转伤/毒血',
    blurb: '高血首领自带 25% 反伤荆棘，检验溢疗核爆、流血毒蚀与护盾反震续航。',
    encounterId: 'boss_oil_furnace',
    pressure: 1.1,
    setup(battle) {
      for (const foe of battle.enemy.units) {
        foe.maxHp = Math.round(foe.maxHp * 1.75);
        foe.hp = foe.maxHp;
        foe.thorns = Math.max(foe.thorns ?? 0, 0.25);
      }
    },
  },
];

export interface BattleTelemetry {
  won: boolean;
  turns: number;
  totalDamage: number;
  ruleDamage: number;
  ruleDamageSharePct: number;
  totalHeal: number;
  totalShield: number;
  maxChainDepth: number;
  chainEvents: number;
  ruleTriggers: { name: string; count: number; totalAmount: number; unitKind?: 'stat' | 'qi' }[];
  highlightLines: string[];
}

const QI_PROC_EFFECT_IDS = new Set([
  'fx_cleanse_qi',
  'fx_break_relay',
  'fx_soul_rip',
  'fx_qi_share',
  'fx_shield_qi',
]);

export function extractBattleTelemetry(battle: BattleState): BattleTelemetry {
  const playerUids = new Set(battle.player.units.map((u) => u.uid));
  let totalDamage = 0;
  let ruleDamage = 0;
  let totalHeal = 0;
  let totalShield = 0;
  let maxChainDepth = 0;
  let chainEvents = 0;
  const triggerMap = new Map<string, { count: number; totalAmount: number; unitKind: 'stat' | 'qi' }>();
  const highlightLines: string[] = [];

  for (const ev of battle.events) {
    const actorUid = typeof ev.payload.actorUid === 'string' ? ev.payload.actorUid : '';
    const isPlayerActor = !actorUid || playerUids.has(actorUid);
    const amount = Number(ev.payload.amount ?? 0);
    const depth = Number(ev.payload.chainDepth ?? 0);
    if (depth > maxChainDepth) maxChainDepth = depth;
    if (typeof ev.payload.chainGroupId === 'string') chainEvents += 1;

    if (isPlayerActor && (ev.code === 'hit' || ev.code === 'crit' || ev.code === 'follow_up')) {
      totalDamage += Math.max(0, amount);
      const isRule =
        ev.code === 'follow_up' ||
        ev.payload.source === 'dao_resonance' ||
        ev.payload.source === 'soul_aspect' ||
        ev.payload.source === 'expedition_blessing';
      if (isRule) ruleDamage += Math.max(0, amount);
    }
    if (isPlayerActor && ev.code === 'heal') {
      totalHeal += Math.max(0, amount);
    }
    if (isPlayerActor && ev.code === 'shield_gain') {
      totalShield += Math.max(0, amount);
    }

    const rName =
      typeof ev.payload.resonanceName === 'string' && ev.payload.resonanceName
        ? ev.payload.resonanceName
        : typeof ev.payload.effectName === 'string' && ev.payload.effectName
          ? ev.payload.effectName
          : '';
    if (rName && isPlayerActor) {
      const effId = typeof ev.payload.effectId === 'string' ? ev.payload.effectId : '';
      const isQiProc = ev.code === 'qi_gain' || QI_PROC_EFFECT_IDS.has(effId);
      const entry = triggerMap.get(rName) ?? { count: 0, totalAmount: 0, unitKind: isQiProc ? 'qi' : 'stat' };
      entry.count += 1;
      entry.totalAmount += Math.max(0, amount);
      triggerMap.set(rName, entry);
    }

    const report = typeof ev.payload.artReport === 'string' ? ev.payload.artReport : '';
    if (report && highlightLines.length < 10) {
      highlightLines.push(report);
    }
  }

  const ruleTriggers = [...triggerMap.entries()]
    .map(([name, v]) => ({ name, count: v.count, totalAmount: v.totalAmount, unitKind: v.unitKind }))
    .sort((a, b) => b.count - a.count || b.totalAmount - a.totalAmount);

  return {
    won: battle.status === 'won',
    turns: battle.turn,
    totalDamage,
    ruleDamage,
    ruleDamageSharePct: totalDamage > 0 ? Math.min(100, Math.round((ruleDamage / totalDamage) * 100)) : 0,
    totalHeal,
    totalShield,
    maxChainDepth,
    chainEvents,
    ruleTriggers,
    highlightLines: highlightLines.length > 0 ? highlightLines : battle.log.slice(-6),
  };
}

export interface DummySparringResult {
  dummy: DummyTargetDef;
  telemetry: BattleTelemetry;
  battle: BattleState;
}

/** 0 体力 1 秒试剑演武：实时运行玩家真实阵容 + 自编法阵 + 赋予 + 法相，返回详尽触发与伤害拆解 */
export function runDummySparring(
  player: PlayerState,
  dummyId: DummyTargetId,
  opts: { seed?: number; maxTurns?: number } = {},
): DummySparringResult {
  const dummy = DUMMY_TARGETS.find((d) => d.id === dummyId) ?? DUMMY_TARGETS[0]!;
  const encIndex = Math.max(
    0,
    ENCOUNTERS.findIndex((e) => e.id === dummy.encounterId),
  );
  const seed = opts.seed ?? ((player.seed ?? 2026) ^ 0x2f6e2b1);
  const party = buildPlayerParty(player);
  const battle = createBattle(party, seed, encIndex, {
    pressure: dummy.pressure,
    encounterDisplayName: `试剑演武 · ${dummy.name}`,
  });
  battle.maxTurns = opts.maxTurns ?? 6;
  prepareTwin(player, battle);
  prepareShadows(player, battle);
  dummy.setup(battle);
  // 按玩家队伍总攻击动态兜底木桩血量，防止中后期满配队 1 回合秒杀导致测不出多段连携！
  const totalPartyAtk = battle.player.units
    .filter((u) => !u.shadeOf)
    .reduce((sum, u) => sum + u.atk, 0);
  const foeCount = Math.max(1, battle.enemy.units.length);
  const targetTurnFactor = dummy.id === 'thorns_boss' ? 14 : dummy.id === 'shield_wall' ? 11 : 8;
  const minDummyHp = Math.round((totalPartyAtk * targetTurnFactor) / foeCount);
  for (const foe of battle.enemy.units) {
    if (foe.maxHp < minDummyHp) {
      foe.maxHp = minDummyHp;
      foe.hp = minDummyHp;
      if (dummy.id === 'shield_wall') {
        foe.shield = Math.max(foe.shield, Math.floor(foe.maxHp * 0.45));
      }
    }
  }

  const finished = runAutoBattle(battle, seed);
  return {
    dummy,
    telemetry: extractBattleTelemetry(finished),
    battle: finished,
  };
}
