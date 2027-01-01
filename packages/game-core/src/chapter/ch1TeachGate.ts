/**
 * 第一章教学门：同阵「两小怪 → 阵末精锐」。
 * 第一阵精锐固定难度：战败发券 → 保蓝抽 → 新伙伴增加解法，但不改敌人属性。
 * 小怪波保持双人可过；不必凑满 5 人。
 */
import { isOwned } from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import { placeUnit } from '../formation/formation.js';
import { grantFreeTicket } from '../reward/ticketGrants.js';
import { createRng } from '../shared/rng.js';
import type { GridSlot, PlayerState, Role } from '../shared/types.js';
import { mainlineStoryPressure } from './bands.js';
import { currentChapterBattleContext } from './battleWaves.js';
import { getChapterByOrder } from './defs.js';

/** 教学保蓝池（开局即可抽到的良品） */
export const CH1_TEACH_RARE_POOL = ['xushu', 'weiyan', 'zhurong', 'bailongma'] as const;

function playingChapterOrder(state: PlayerState): number {
  if (state.regionChallenge) return state.regionChallenge.regionOrder;
  const cleared = Math.max(0, state.chapterCleared ?? 0);
  return getChapterByOrder(cleared + 1)?.order ?? cleared + 1;
}

export function hasOwnedRareCompanion(state: PlayerState): boolean {
  for (const [id, row] of Object.entries(state.roster ?? {})) {
    if (!row?.owned) continue;
    const t = getTemplate(id);
    if (t && !t.isHero && t.rarity === 'rare') return true;
  }
  return false;
}

/** 是否正处于第一章第一阵阵末精锐 */
export function isCh1FirstUnitElite(state: PlayerState): boolean {
  if (state.regionChallenge && (state.chapterCleared >= 1 || (state.regionChallenge.dangerLevel ?? 0) > 0)) return false;
  if (playingChapterOrder(state) !== 1) return false;
  const ctx = currentChapterBattleContext(state);
  if (!ctx) return false;
  return ctx.unitIndex === 0 && ctx.waveInUnit === 2;
}

/** 教学门是否仍锁着（未拥有蓝） */
export function ch1EliteGateActive(state: PlayerState): boolean {
  return isCh1FirstUnitElite(state) && !hasOwnedRareCompanion(state);
}

/**
 * 主线本场压力仅由关卡决定，与获取/上阵良品无关。
 */
export function chapterBattlePressure(state: PlayerState): number {
  const order = playingChapterOrder(state);
  const cleared = state.regionChallenge ? order - 1 : state.chapterCleared ?? 0;
  const base = mainlineStoryPressure(cleared, order);
  const ctx = currentChapterBattleContext(state);
  if (!ctx || order !== 1) return base;

  // 阵内前两波小怪：教学可过
  if (ctx.waveInUnit < 2) return base * 0.68;

  // 招募只影响队伍，同一精锐的攻防血不变。
  if (ctx.unitIndex === 0 && ctx.waveInUnit === 2) {
    return base * 1.1;
  }

  return base * 0.9;
}

/** 阵上是否有良品（蓝）伙伴 */
export function hasRareCompanionOnField(state: PlayerState): boolean {
  for (const id of Object.keys(state.formation ?? {})) {
    const t = getTemplate(id);
    if (t && !t.isHero && t.rarity === 'rare') return true;
  }
  return false;
}

const FRONT_SLOTS: GridSlot[] = [2, 1, 3, 5, 4, 6, 8, 7, 9];
const MID_SLOTS: GridSlot[] = [5, 4, 6, 8, 7, 9, 2, 1, 3];
const BACK_SLOTS: GridSlot[] = [8, 7, 9, 5, 4, 6, 2, 1, 3];

/** 抽到新道友/一键上阵：按职能与职业智能选位（绝不把脆皮治疗/法师/射手塞进前排 1 号位抗伤！） */
export function autoDeployCompanion(state: PlayerState, templateId: string): PlayerState {
  if (!isOwned(state, templateId)) return state;
  if (state.formation?.[templateId] != null) return state;
  const t = getTemplate(templateId);
  if (!t) return state;
  const used = new Set(Object.values(state.formation ?? {}));
  const isFrontline = t.role === 'tank' || t.job === 'vanguard';
  const isBackline =
    t.role === 'st_heal' ||
    t.role === 'aoe_heal' ||
    t.role === 'group_amp' ||
    t.job === 'healer' ||
    t.job === 'mage' ||
    t.job === 'ranger' ||
    t.job === 'warlock' ||
    t.job === 'support' ||
    (!isFrontline && (t.preferredSlot ?? 0) >= 7);
  const fallbackOrder = isFrontline ? FRONT_SLOTS : isBackline ? BACK_SLOTS : MID_SLOTS;
  // 若模板 preferredSlot 与脆弱职能冲突（如治疗/后排被配到 1-3 前排），优先按职能安全排落位
  const preferredSafe =
    t.preferredSlot != null &&
    !used.has(t.preferredSlot) &&
    !(isBackline && t.preferredSlot <= 3)
      ? t.preferredSlot
      : null;
  const slot = preferredSafe ?? fallbackOrder.find((s) => !used.has(s));
  if (slot == null) return state;
  return placeUnit(state, templateId, slot);
}

export type Ch1TeachDialogueBeat = {
  speaker: string;
  text: string;
};

/** 战败弹层：先嘲讽，再发券，把人推向召唤 */
export function ch1EliteDefeatDialogueBeats(): Ch1TeachDialogueBeat[] {
  return [
    {
      speaker: '系统',
      text: '精锐比前面的守军更难对付。先检查站位、技能和装备，不必硬凿。',
    },
    {
      speaker: '你',
      text: '……刚才那两波小怪明明挺顺。',
    },
    {
      speaker: '系统',
      text: '精锐的属性不会因为你招募了谁而改变。换人、破甲或调整站位，才是真正的解法。',
    },
    {
      speaker: '系统',
      text: '支援到账：寻访帖 ×1。可以去寻访补一位稀有（蓝）道友，也可以先调整现有队伍。',
    },
    {
      speaker: '系统',
      text: '新伙伴能增加选择，但不是通关许可证。敌情保持不变，带上合适的人再试。',
    },
  ];
}

export type Ch1EliteDefeatResult = {
  state: PlayerState;
  /** 本次战败刚发了教学券 */
  grantedTicket: boolean;
  /** 应弹出嘲讽→发券对话 */
  showDialogue: boolean;
  systemLine: string | null;
};

/** 第一阵精锐战败：首次发 1 张抽卡券，并挂起对话弹层 */
export function applyCh1EliteDefeatReward(state: PlayerState): Ch1EliteDefeatResult {
  if (!isCh1FirstUnitElite(state)) {
    return { state, grantedTicket: false, showDialogue: false, systemLine: null };
  }
  if (state.tutorialFlags?.ch1EliteTicketGranted) {
    return {
      state,
      grantedTicket: false,
      showDialogue: false,
      systemLine: hasOwnedRareCompanion(state)
        ? '蓝卡已在名册——布阵带上再打这一阵精锐。'
        : '寻访帖还在。去召唤抽稀有（蓝）道友，再回来破阵。',
    };
  }
  const next: PlayerState = {
    ...grantFreeTicket(state, 1, 'teach_ch1_elite'),
    tutorialFlags: {
      ...state.tutorialFlags,
      ch1EliteTicketGranted: true,
      ch1EliteDialoguePending: true,
    },
    pendingTutorialLine: undefined,
  };
  return {
    state: next,
    grantedTicket: true,
    showDialogue: true,
    systemLine: null,
  };
}

/** 对话弹层关闭后：标记已看过 */
export function markCh1EliteDialogueSeen(state: PlayerState): PlayerState {
  return {
    ...state,
    tutorialFlags: {
      ...state.tutorialFlags,
      ch1EliteDialoguePending: false,
      ch1EliteDialogueSeen: true,
    },
    pendingTutorialLine: undefined,
  };
}

function ownedRoles(state: PlayerState): Set<Role> {
  const roles = new Set<Role>();
  for (const [id, row] of Object.entries(state.roster ?? {})) {
    if (!row?.owned) continue;
    const t = getTemplate(id);
    if (t && !t.isHero) roles.add(t.role);
  }
  return roles;
}

/** 从教学池挑一张未拥有的蓝；优先补缺失职能 */
export function pickCh1TeachRareId(state: PlayerState): string {
  const missing = CH1_TEACH_RARE_POOL.filter((id) => !isOwned(state, id) && getTemplate(id));
  const pool = missing.length > 0 ? missing : [...CH1_TEACH_RARE_POOL];
  const roles = ownedRoles(state);
  const complement = pool.filter((id) => {
    const role = getTemplate(id)?.role;
    return role && !roles.has(role);
  });
  const use = complement.length > 0 ? complement : pool;
  const rng = createRng(state.seed + (state.currencies.ticket ?? 0) * 13 + 404);
  return use[rng.int(0, use.length - 1)]!;
}

/** 单抽是否应强制教学蓝（仅限早期单道友教学态；已成队或已破境/多胜老档绝不误触发！） */
export function shouldForceCh1TeachRare(state: PlayerState): boolean {
  if (!state.tutorialFlags?.ch1EliteTicketGranted || hasOwnedRareCompanion(state)) return false;
  const ownedCompanions = Object.entries(state.roster ?? {}).filter(
    ([id, row]) => row?.owned && id !== 'hero',
  ).length;
  return ownedCompanions < 2 && (state.wins ?? 0) < 2 && (state.chapterCleared ?? 0) === 0;
}

export function clearPendingTutorialLine(state: PlayerState): PlayerState {
  if (state.pendingTutorialLine == null) return state;
  return { ...state, pendingTutorialLine: undefined };
}

/** 首次精锐胜利也给予一次支援；输赢共用同一领取标记，不鼓励故意战败。 */
export function grantCh1EliteVictorySupport(state: PlayerState): PlayerState {
  if (!isCh1FirstUnitElite(state) || state.tutorialFlags?.ch1EliteTicketGranted) return state;
  const next = grantFreeTicket(state, 1, 'teach_ch1_elite');
  return {
    ...next,
    tutorialFlags: { ...next.tutorialFlags, ch1EliteTicketGranted: true },
    pendingTutorialLine: '首次精锐挑战完成：寻访帖 ×1。新伙伴增加搭配选择，不是通关许可证。',
  };
}
