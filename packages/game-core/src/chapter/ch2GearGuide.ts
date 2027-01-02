/**
 * 第二章碰壁：引导去已解锁的第一本猎装（通关 ch1 开启的 gear_break_wall）。
 * 不新开本；只弹对话 + CTA。
 */
import type { PlayerState } from '../shared/types.js';
import { START_UNLOCKS } from './defs.js';

export type Ch2GearGuideBeat = {
  speaker: string;
  text: string;
};

export function ch2GearGuideDialogueBeats(): Ch2GearGuideBeat[] {
  return [
    {
      speaker: '破劫箴言',
      text: '初渡高重天劫遇阻？单凭寻访人手已难撼动劫主护阵。',
    },
    {
      speaker: '你',
      text: '……看来单靠先前那套阵势，确实不够用了。',
    },
    {
      speaker: '破劫箴言',
      text: '阵位已齐，装备尚浅。秘境行中历练可寻得高阶词缀与套装，再去洞府淬炼强化，渡劫自当游刃有余。',
    },
    {
      speaker: '破劫箴言',
      text: '先去盾鸣古廊或油火丹窟寻几件称手装备，调顺站位后再来渡劫破关！',
    },
  ];
}

export type Ch2GearGuideResult = {
  state: PlayerState;
  showDialogue: boolean;
};

/** 第二章（已通 ch1）主线首次战败：挂起猎装引导对话 */
export function applyCh2GearGuideOnDefeat(state: PlayerState): Ch2GearGuideResult {
  if ((state.chapterCleared ?? 0) !== 1) {
    return { state, showDialogue: false };
  }
  if (state.tutorialFlags?.ch2GearGuideSeen || state.tutorialFlags?.ch2GearGuidePending) {
    return { state, showDialogue: false };
  }
  // 新手引导只导向开局即开放的猎装本。
  if (!START_UNLOCKS.some(u => u.kind === 'dungeon' && u.id === 'gear_break_wall')) {
    return { state, showDialogue: false };
  }
  return {
    state: {
      ...state,
      tutorialFlags: {
        ...state.tutorialFlags,
        ch2GearGuidePending: true,
      },
    },
    showDialogue: true,
  };
}

export function markCh2GearGuideSeen(state: PlayerState): PlayerState {
  return {
    ...state,
    tutorialFlags: {
      ...state.tutorialFlags,
      ch2GearGuidePending: false,
      ch2GearGuideSeen: true,
    },
  };
}
