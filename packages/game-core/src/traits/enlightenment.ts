import type { BattleState, PlayerState } from '../shared/types.js';
import type { BattleSettlement } from '../reward/battleSettlement.js';
import { DAO_RESONANCE_MAP } from './daoResonances.js';
import { ARTS, knowsBase, type Twist } from './shadows.js';
import { hasTrait, knowsTwin, type Variant } from './twin.js';

export const CLUE_REVEAL_MINDSET_COST = 2;

export interface DaoCodexState {
  /** 曾在实战中触发并收录的《道藏》共鸣 ID */
  discoveredResonances: string[];
  /** 已消耗心境值展开二级直白提示的线索 ID（含共鸣 ID 或参悟 ID） */
  revealedClues: string[];
  /** 探索/摸鱼积累的心境值（用于解锁二级线索与后续秘境推演） */
  mindset: number;
}

export interface EnlightenmentTrialDef {
  id: string;
  targetKind: 'base' | 'twist';
  targetKey: 'twin' | Variant | Twist;
  requiresBase?: 'twin' | Variant;
  title: string;
  /** 一级线索（诗意 + **关键词**） */
  poeticClue: string;
  /** 二级直白条件 */
  plainHint: string;
  check: (battle: BattleState) => boolean;
}

export const ENLIGHTENMENT_TRIALS: readonly EnlightenmentTrialDef[] = [
  {
    id: 'enlighten_twin',
    targetKind: 'base',
    targetKey: 'twin',
    title: '初悟·双生',
    poeticClue: '孤身**独战**克敌，或一战之中两度**连击追击**破阵，方见己身之影。',
    plainHint: '单场战斗中，单人孤身上阵取胜，或我方触发 ≥2 次追击/连击并取胜。',
    check(battle) {
      const realBodies = battle.player.units.filter((u) => !u.shadeOf).length;
      if (realBodies === 1) return true;
      const followUps = battle.events.filter(
        (e) =>
          e.code === 'follow_up' &&
          battle.player.units.some((u) => u.uid === e.payload.actorUid || u.name === e.payload.actor),
      ).length;
      return followUps >= 2;
    },
  },
  {
    id: 'enlighten_regen',
    targetKind: 'base',
    targetKey: 'regen',
    title: '初悟·再生',
    poeticClue: '伤而复续，一战之内两度**回春疗伤**不绝，生机自现。',
    plainHint: '单场战斗中，我方成功触发 ≥2 次生命回复并获胜。',
    check(battle) {
      const heals = battle.events.filter(
        (e) =>
          e.code === 'heal' &&
          Number(e.payload.amount ?? 0) > 0 &&
          battle.player.units.some((u) => u.uid === e.payload.targetUid || u.name === e.payload.target),
      ).length;
      return heals >= 2;
    },
  },
  {
    id: 'enlighten_chain',
    targetKind: 'base',
    targetKey: 'chain',
    title: '初悟·连锁',
    poeticClue: '一击震碎敌方**护盾**，或群招同时波及**四名**以上敌手，雷脉自生传导。',
    plainHint: '单场战斗中，我方以破盾/驱散器纹破敌盾，或同一回合命中 ≥4 名不同敌人并获胜。',
    check(battle) {
      const playerNames = new Set(battle.player.units.map((u) => u.name));
      const playerUids = new Set(battle.player.units.map((u) => u.uid));
      const broke = battle.events.some(
        (e) =>
          (e.payload.source === 'shield_break' ||
            e.payload.effectName === '破灵' ||
            e.payload.effectName === '破盾息' ||
            e.payload.effectName === '引泉') &&
          (playerUids.has(String(e.payload.actorUid ?? '')) || playerNames.has(String(e.payload.actor ?? ''))),
      );
      if (broke) return true;
      const hitsByTurn = new Map<number, Set<string>>();
      for (const e of battle.events) {
        if (!['hit', 'crit'].includes(e.code)) continue;
        if (!playerUids.has(String(e.payload.actorUid ?? '')) && !playerNames.has(String(e.payload.actor ?? ''))) continue;
        const set = hitsByTurn.get(e.turn) ?? new Set<string>();
        set.add(String(e.payload.targetUid ?? e.payload.target ?? ''));
        hitsByTurn.set(e.turn, set);
        if (set.size >= 4) return true;
      }
      return false;
    },
  },
  {
    id: 'enlighten_lastShot',
    targetKind: 'twist',
    targetKey: 'lastShot',
    requiresBase: 'twin',
    title: '变招·殉影',
    poeticClue: '携**借影**出战，任分身**赴死**而不溃，方知以影换命之烈。',
    plainHint: '已悟双生后，单场内至少有 1 道己方分身倒下并最终获胜。',
    check(battle) {
      return battle.player.units.some((u) => u.shadeOf && !u.weaponSpiritOf && u.dead);
    },
  },
  {
    id: 'enlighten_torrent',
    targetKind: 'twist',
    targetKey: 'torrent',
    requiresBase: 'regen',
    title: '变招·逆流',
    poeticClue: '满溢之**生机**无处安放，逆而化煞。',
    plainHint: '已悟再生后，单场内我方触发至少 1 次溢疗转化或逆流伤害并获胜。',
    check(battle) {
      return battle.events.some(
        (e) =>
          e.payload.source === 'overheal_flow' ||
          e.payload.source === 'link_heal' ||
          (typeof e.payload.artReport === 'string' && /逆流|溢疗/.test(e.payload.artReport)),
      );
    },
  },
  {
    id: 'enlighten_circuit',
    targetKind: 'twist',
    targetKey: 'circuit',
    requiresBase: 'chain',
    title: '变招·回路',
    poeticClue: '电光**传导**不绝，气海随之鼓荡。',
    plainHint: '已悟连锁后，单场内触发至少 1 次引雷/连锁传伤并获胜。',
    check(battle) {
      return battle.events.some(
        (e) => e.payload.source === 'spark' || e.payload.source === 'chain' || e.payload.source === 'conduct',
      );
    },
  },
];

export function normalizeDaoCodex(raw?: Partial<DaoCodexState>): DaoCodexState {
  if (!raw || typeof raw !== 'object') {
    return { discoveredResonances: [], revealedClues: [], mindset: 0 };
  }
  const discoveredResonances = Array.isArray(raw.discoveredResonances)
    ? [...new Set(raw.discoveredResonances.filter((id): id is string => typeof id === 'string' && DAO_RESONANCE_MAP.has(id)))]
    : [];
  const validClueIds = new Set<string>([
    ...DAO_RESONANCE_MAP.keys(),
    ...ENLIGHTENMENT_TRIALS.map((t) => t.id),
  ]);
  const revealedClues = Array.isArray(raw.revealedClues)
    ? [...new Set(raw.revealedClues.filter((id): id is string => typeof id === 'string' && validClueIds.has(id)))]
    : [];
  const mindset = Number.isSafeInteger(raw.mindset) && raw.mindset! >= 0 ? raw.mindset! : 0;
  return { discoveredResonances, revealedClues, mindset };
}

export function isEnlightenmentLearned(state: PlayerState, trialId: string): boolean {
  const trial = ENLIGHTENMENT_TRIALS.find((t) => t.id === trialId);
  return trial ? alreadyLearned(state, trial) : false;
}

/** 将实战或演武试剑木桩中真实触发的隐藏共鸣即时收录进《道藏》 */
export function recordWitnessedResonances(
  state: PlayerState,
  battle: BattleState,
): { state: PlayerState; newlyDiscovered: string[] } {
  const codex = normalizeDaoCodex(state.daoCodex);
  const discovered = new Set(codex.discoveredResonances);
  const newlyDiscovered: string[] = [];
  for (const ev of battle.events) {
    const resId = typeof ev.payload.resonanceId === 'string' ? ev.payload.resonanceId : undefined;
    if (resId && DAO_RESONANCE_MAP.has(resId) && !discovered.has(resId)) {
      discovered.add(resId);
      newlyDiscovered.push(resId);
    }
  }
  if (newlyDiscovered.length === 0) return { state, newlyDiscovered };
  return {
    state: {
      ...state,
      daoCodex: {
        ...codex,
        discoveredResonances: [...discovered],
      },
    },
    newlyDiscovered,
  };
}

export function revealDaoClue(
  state: PlayerState,
  clueId: string,
): { ok: boolean; state: PlayerState; message: string } {
  const codex = normalizeDaoCodex(state.daoCodex);
  const trial = ENLIGHTENMENT_TRIALS.find((t) => t.id === clueId);
  if (trial && alreadyLearned(state, trial)) {
    return { ok: false, state, message: '该实战启迪已亲身证道，无需耗印点破。' };
  }
  if (codex.revealedClues.includes(clueId)) {
    return { ok: true, state, message: '该线索已展开。' };
  }
  if (!DAO_RESONANCE_MAP.has(clueId) && !trial) {
    return { ok: false, state, message: '未知《道藏》线索。' };
  }
  const extraSeals =
    typeof state.expeditionMeta?.seals === 'number' && Number.isFinite(state.expeditionMeta.seals)
      ? Math.max(0, Math.floor(state.expeditionMeta.seals))
      : 0;
  const totalDaoSeals = codex.mindset + extraSeals;
  if (totalDaoSeals < CLUE_REVEAL_MINDSET_COST) {
    return { ok: false, state, message: `悟道印不足（需 ${CLUE_REVEAL_MINDSET_COST}，当前 ${totalDaoSeals}）。` };
  }
  const takeMindset = Math.min(codex.mindset, CLUE_REVEAL_MINDSET_COST);
  const takeSeals = CLUE_REVEAL_MINDSET_COST - takeMindset;
  const nextCodex: DaoCodexState = {
    ...codex,
    mindset: codex.mindset - takeMindset,
    revealedClues: [...codex.revealedClues, clueId],
  };
  const nextMeta =
    takeSeals > 0 && state.expeditionMeta
      ? { ...state.expeditionMeta, seals: Math.max(0, extraSeals - takeSeals) }
      : state.expeditionMeta;
  return {
    ok: true,
    state: { ...state, daoCodex: nextCodex, ...(nextMeta ? { expeditionMeta: nextMeta } : {}) },
    message: '悟道通明，已展开直白条件。',
  };
}

function alreadyLearned(state: PlayerState, trial: EnlightenmentTrialDef): boolean {
  if (trial.targetKind === 'base') {
    if (trial.targetKey === 'twin') return knowsTwin(state);
    return Boolean(state.twin?.learned?.includes(trial.targetKey as Variant));
  }
  return Boolean(state.twin?.twists?.includes(trial.targetKey as Twist));
}

/**
 * 战斗胜利结算时推进《道藏》记录：
 * 1. 收录本场实战触发的新隐藏道韵共鸣；
 * 2. 若本场满足真实战术证道条件（须有实际出手事件，避免 dev 瞬胜误触发），领悟 1 项未学道韵/变招；
 * 3. 每次真实战斗胜利积累 +1 心境值。
 */
export function settleDaoProgress(
  state: PlayerState,
  battle: BattleState,
  settlement: BattleSettlement,
): { state: PlayerState; settlement: BattleSettlement } {
  if (battle.status !== 'won') return { state, settlement };

  const codex = normalizeDaoCodex(state.daoCodex);
  const hasRealCombatAction = battle.events.some((e) => e.code === 'action');
  if (!hasRealCombatAction) {
    return { state, settlement };
  }

  let nextState = state;
  let nextSettlement = settlement;
  const discovered = new Set(codex.discoveredResonances);
  const newlyDiscovered: string[] = [];

  for (const ev of battle.events) {
    const resId = typeof ev.payload.resonanceId === 'string' ? ev.payload.resonanceId : undefined;
    if (resId && DAO_RESONANCE_MAP.has(resId) && !discovered.has(resId)) {
      discovered.add(resId);
      newlyDiscovered.push(resId);
    }
  }

  // 每场最多通过战场证道领悟 1 项（保留节奏惊喜，且若本场已通过野怪异种首悟则不重复叠发）
  const alreadyGotWildLearn = Boolean(
    settlement.learnedTwin || settlement.learnedVariant || settlement.learnedTwists?.length,
  );
  let enlightenedLabel: string | undefined;

  if (!alreadyGotWildLearn) {
    for (const trial of ENLIGHTENMENT_TRIALS) {
      if (alreadyLearned(nextState, trial)) continue;
      if (trial.requiresBase && !knowsBase(nextState, trial.requiresBase)) continue;
      // 尚未领悟任何基础道韵时，避免普通开荒首战就自动弹出过多提示：至少经过 2 次行动才允许证道
      if (!hasTrait(nextState) && battle.events.filter((e) => e.code === 'action').length < 3) continue;
      if (!trial.check(battle)) continue;

      const twin = nextState.twin ?? { hasTwin: false };
      if (trial.targetKind === 'base') {
        if (trial.targetKey === 'twin') {
          nextState = { ...nextState, twin: { ...twin, hasTwin: true } };
          nextSettlement = { ...nextSettlement, learnedTwin: true };
        } else {
          const variant = trial.targetKey as Variant;
          nextState = { ...nextState, twin: { ...twin, learned: [...(twin.learned ?? []), variant] } };
          nextSettlement = { ...nextSettlement, learnedVariant: variant };
        }
      } else {
        const twist = trial.targetKey as Twist;
        nextState = { ...nextState, twin: { ...twin, twists: [...(twin.twists ?? []), twist] } };
        nextSettlement = {
          ...nextSettlement,
          learnedTwists: [...(nextSettlement.learnedTwists ?? []), twist],
        };
      }
      enlightenedLabel = `${trial.title}（${trial.targetKind === 'twist' ? ARTS[trial.targetKey as Twist].name : trial.title.slice(3)}）`;
      break;
    }
  }

  const nextCodex: DaoCodexState = {
    discoveredResonances: [...discovered],
    revealedClues: codex.revealedClues,
    mindset: codex.mindset + 1,
  };
  nextState = { ...nextState, daoCodex: nextCodex };

  const extraLines: string[] = [];
  if (newlyDiscovered.length) {
    const names = newlyDiscovered.map((id) => `【${DAO_RESONANCE_MAP.get(id)!.name}】`).join('、');
    extraLines.push(`⚡ 道藏新录 · 实战触发隐藏共鸣 ${names}！`);
    nextSettlement = { ...nextSettlement, discoveredResonances: newlyDiscovered };
  }
  if (enlightenedLabel) {
    extraLines.push(`✦ 战场证道 · 参悟 ${enlightenedLabel}！`);
    nextSettlement = { ...nextSettlement, enlightenedLabel };
  }
  if (extraLines.length) {
    nextSettlement = { ...nextSettlement, lines: [...nextSettlement.lines, ...extraLines] };
  }

  return { state: nextState, settlement: nextSettlement };
}
