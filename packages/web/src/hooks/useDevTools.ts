import {
  clearBattleSession,
  listRegionChallenges,
  resolveRegionChallengeWin,
  selectRegionChallenge,
  STAMINA_MAX,
  UNIT_TEMPLATES,
  WORLD_REGIONS,
  worldFrontier,
  worldView,
  type PlayerState,
} from '@moyu/game-core';

export function useDevTools(
  player: PlayerState,
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>,
  pushNotice: (msg: string) => void,
) {
  const applyDevPlayer = (next: PlayerState, message: string) => {
    setPlayer(next);
    pushNotice(message);
  };

  const devGrantAll = () => {
    setPlayer((p) => {
      const roster = { ...p.roster };
      for (const t of UNIT_TEMPLATES) {
        if (roster[t.id]) {
          roster[t.id] = { ...roster[t.id], owned: true, cardShards: 99, exp: 99999 };
        }
      }
      return {
        ...p,
        gold: 999999,
        stamina: STAMINA_MAX,
        staminaUpdatedAt: Date.now(),
        currencies: {
          ...p.currencies,
          xiuwei: 99999,
          stardust: 99999,
          ticket: 999,
          fateToken: 9999,
        },
        enhanceStones: 9999,
        gems: [
          { gemId: 'gem_atk', count: 99 },
          { gemId: 'gem_def', count: 99 },
          { gemId: 'gem_res', count: 99 },
          { gemId: 'gem_hp', count: 99 },
          { gemId: 'gem_crit', count: 99 },
          { gemId: 'gem_pen', count: 99 },
          { gemId: 'gem_mastery', count: 99 },
          { gemId: 'gem_tenacity', count: 99 },
        ],
        morphStones: [
          'morph_bleed_edge',
          'morph_frost_touch',
          'morph_life_drain',
          'morph_shield_break',
          'morph_chain',
          'morph_guard_up',
          'morph_echo_strike',
          'morph_cleanse_heal',
        ],
        roster,
      };
    });
    pushNotice('🔧 DEV：全资源拉满（含灵石 / 命缘币 / 淬灵石 / 形态石）');
  };

  const devClearOneChapter = () => {
    if (player.battleSession?.phase === 'running') {
      pushNotice('先完成当前战斗，再使用测试工具。');
      return;
    }
    const state = clearBattleSession(player);
    if (worldView(state).clearedRegions.length === WORLD_REGIONS.length) {
      pushNotice('基础地区已全部开放；可测试回访或险境。');
      return;
    }
    const boss = listRegionChallenges(state, worldFrontier(state)).find((choice) => choice.finale);
    const selected = boss ? selectRegionChallenge(state, boss.id) : null;
    const result = selected ? resolveRegionChallengeWin(selected) : null;
    if (result) applyDevPlayer(result.state, 'DEV测试：已模拟地区首领胜利，不代表实际通关体验。');
  };

  const devClearVolume = () => {
    if (player.battleSession?.phase === 'running') {
      pushNotice('先完成当前战斗，再使用测试工具。');
      return;
    }
    let state = clearBattleSession(player);
    for (
      let i = 0;
      i < WORLD_REGIONS.length && worldView(state).clearedRegions.length < WORLD_REGIONS.length;
      i += 1
    ) {
      const boss = listRegionChallenges(state, worldFrontier(state)).find((choice) => choice.finale);
      const selected = boss ? selectRegionChallenge(state, boss.id) : null;
      const result = selected ? resolveRegionChallengeWin(selected) : null;
      if (!result) break;
      state = result.state;
    }
    applyDevPlayer(state, 'DEV测试：已模拟开放基础地图；已有险境纪录保留。');
  };

  return { devGrantAll, devClearOneChapter, devClearVolume };
}
