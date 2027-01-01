import {
  clearBattleSession,
  createSessionId,
  currentChapterEncounterIndex,
  devForceBattleWin,
  EMPTY_SETTLEMENT,
  getDungeon,
  getTowerFloor,
  isContentUnlocked,
  isGearDungeonId,
  pickUnlockedEncounterIndex,
  quickHuntId,
  regionChallengeKey,
  runAutoBattle,
  selectRegionChallenge,
  settleBattleSession,
  startBattleSession,
  stepBattle,
  towerStage,
  type BattleSettlement,
  type BattleState,
  type DungeonId,
  type HuntMutationId,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useRef, useState } from 'react';
import {
  buildPreparedBattle,
  type BattlePrepConfig,
} from '@/features/battle/BattlePrepScreen';
import type { BattleSpeed } from '@/features/battle/BattleSpeedControls';
import type { TrialsCategory } from '@/features/hub/TrialsScreen';

export type BattleSource = 'dungeon' | 'chapter';

const DEFAULT_BATTLE_DUNGEON: DungeonId = 'gear_break_wall';
const BATTLE_BASE_TICK_MS = 220;

export function useBattleController<TScreen extends string>(deps: {
  initialPlayer: PlayerState;
  playerRef: React.RefObject<PlayerState>;
  pendingWriteRef: React.RefObject<PlayerState | null>;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  savePlayerNow: (next: PlayerState) => boolean;
  setScreen: (screen: TScreen) => void;
  setTrialsCategory: (cat: TrialsCategory) => void;
  setSourceRequest: React.Dispatch<React.SetStateAction<{ id?: string; sequence: number }>>;
  pushNotice: (msg: string) => void;
  dismissNotice: () => void;
  pushObtainSettlement: (settlement: BattleSettlement) => void;
}) {
  const {
    initialPlayer,
    playerRef,
    pendingWriteRef,
    savePlayerNow,
    setScreen,
    setTrialsCategory,
    setSourceRequest,
    pushNotice,
    dismissNotice,
    pushObtainSettlement,
  } = deps;

  const [battle, setBattle] = useState<BattleState | null>(initialPlayer.battleSession?.battle ?? null);
  const [lastSettlement, setLastSettlement] = useState<BattleSettlement>(
    initialPlayer.battleSession?.settlement ?? EMPTY_SETTLEMENT,
  );
  const [activeDungeonId, setActiveDungeonId] = useState<DungeonId>(
    initialPlayer.battleSession?.dungeonId ?? DEFAULT_BATTLE_DUNGEON,
  );
  const [playing, setPlaying] = useState(false);
  const [autoContinuing, setAutoContinuing] = useState(false);
  const [battlePrep, setBattlePrep] = useState<BattlePrepConfig | null>(null);
  const [battleSpeed, setBattleSpeed] = useState<BattleSpeed>(() => {
    try {
      const saved = window.localStorage.getItem('moyu_battle_speed_v1');
      if (saved === '1' || saved === '2' || saved === '3') return Number(saved) as BattleSpeed;
    } catch { /* ignore */ }
    return 2;
  });

  const timerRef = useRef<number | null>(null);
  const batchTimerRef = useRef<number | null>(null);
  const battleSpeedRef = useRef<BattleSpeed>(battleSpeed);
  const battleRef = useRef<BattleState | null>(initialPlayer.battleSession?.battle ?? null);
  const battleSourceRef = useRef<BattleSource>(initialPlayer.battleSession?.source ?? 'dungeon');
  const prepReturnScreenRef = useRef<TScreen>('trials' as TScreen);
  const initialRegion = initialPlayer.battleSession?.regionChallenge;
  const regionChallengeIdRef = useRef<string | null>(
    initialRegion ? regionChallengeKey(initialRegion) : null,
  );

  useEffect(() => {
    battleSpeedRef.current = battleSpeed;
    try {
      window.localStorage.setItem('moyu_battle_speed_v1', String(battleSpeed));
    } catch { /* ignore */ }
  }, [battleSpeed]);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearInterval(timerRef.current);
      if (batchTimerRef.current != null) window.clearTimeout(batchTimerRef.current);
    };
  }, []);

  const stopPlayback = () => {
    setAutoContinuing(false);
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setPlaying(false);
    if (batchTimerRef.current != null) {
      window.clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
  };

  const resetBattleRuntime = () => {
    stopPlayback();
    battleRef.current = null;
    setBattle(null);
    setLastSettlement(EMPTY_SETTLEMENT);
    setActiveDungeonId(DEFAULT_BATTLE_DUNGEON);
    setBattlePrep(null);
  };

  const finishBattle = (finalState: BattleState, basePlayer: PlayerState, fastBatch = false) => {
    stopPlayback();
    dismissNotice();
    const session = basePlayer.battleSession;
    if (!session) return;
    const result = settleBattleSession(basePlayer, finalState, session.id);
    if (!result.applied) {
      const settled = result.state.battleSession;
      if (settled?.phase === 'settled' && settled.settlement) {
        battleRef.current = settled.battle;
        setBattle(settled.battle);
        setLastSettlement(settled.settlement);
        setScreen('result' as TScreen);
        return;
      }
      pushNotice('这场战斗的状态已变化，未结算。请重新选择挑战。');
      if (!savePlayerNow(clearBattleSession(result.state))) return;
      battleRef.current = null;
      setBattle(null);
      setLastSettlement(EMPTY_SETTLEMENT);
      setBattlePrep(null);
      setScreen('trials' as TScreen);
      return;
    }
    if (!savePlayerNow(result.state)) return;
    battleRef.current = finalState;
    setBattle(finalState);
    const settlement = result.state.battleSession?.settlement ?? EMPTY_SETTLEMENT;
    setLastSettlement(settlement);
    const gearResult = session.source === 'dungeon' && isGearDungeonId(session.dungeonId);
    const ascensionFinale = session.source === 'chapter' && Boolean(session.regionChallenge?.finale);
    if (finalState.status === 'won' && !gearResult && !ascensionFinale && !result.state.battleSession?.huntBatch) {
      pushObtainSettlement(settlement);
    }
    setScreen('result' as TScreen);
    const remaining = result.state.battleSession?.repeatRemaining ?? 0;
    if (finalState.status === 'won' && session.source === 'dungeon' && remaining > 0) {
      setAutoContinuing(true);
      batchTimerRef.current = window.setTimeout(() => {
        batchTimerRef.current = null;
        setAutoContinuing(false);
        const latest = playerRef.current.battleSession;
        if (latest?.id === session.id && latest.phase === 'settled' && latest.repeatRemaining === remaining) {
          repeatDungeonBattle(remaining - 1, latest.scavenge, fastBatch);
        }
      }, fastBatch ? 550 : 1200);
    } else if (finalState.status === 'lost' && (session.repeatRemaining ?? 0) > 0) {
      pushNotice('本场战败，连刷已停止。可先查看复盘和调整队伍。');
    }
  };

  const tick = () => {
    const cur = battleRef.current;
    if (!cur || cur.status !== 'ongoing') return;
    const next = stepBattle(cur, playerRef.current.battleSession?.seed ?? playerRef.current.seed, {
      heroManual: false,
    });
    if (next.status !== 'ongoing') {
      finishBattle(next, playerRef.current);
      return;
    }
    battleRef.current = next;
    setBattle({ ...next, log: [...next.log], events: [...next.events] });
  };

  const startPlayback = () => {
    stopPlayback();
    setPlaying(true);
    const ms = Math.max(48, Math.round(BATTLE_BASE_TICK_MS / battleSpeedRef.current));
    timerRef.current = window.setInterval(tick, ms);
  };

  const setBattlePlaybackSpeed = (speed: BattleSpeed) => {
    setBattleSpeed(speed);
    battleSpeedRef.current = speed;
    if (battleRef.current?.status === 'ongoing') startPlayback();
  };

  const skipBattleToResult = (fastBatch = false) => {
    const cur = battleRef.current;
    if (!cur || cur.status !== 'ongoing') return;
    stopPlayback();
    const final = runAutoBattle(cur, playerRef.current.battleSession?.seed ?? playerRef.current.seed);
    battleRef.current = final;
    setBattle({ ...final, log: [...final.log], events: [...final.events] });
    finishBattle(final, playerRef.current, fastBatch);
  };

  const openDungeonPrep = (
    dungeonId: DungeonId = DEFAULT_BATTLE_DUNGEON,
    returnTo: TScreen = 'trials' as TScreen,
    mirror = false,
    challenge?: true,
    huntMutation?: HuntMutationId,
  ) => {
    let dest = returnTo;
    if (dungeonId === 'tower') {
      setTrialsCategory('tower');
      dest = 'trials' as TScreen;
    }
    if (isGearDungeonId(dungeonId)) {
      if (!isContentUnlocked(playerRef.current, 'dungeon', dungeonId)) return;
      setSourceRequest((prev) => ({ ...prev, id: dungeonId }));
    }
    stopPlayback();
    if (
      playerRef.current.battleSession?.phase === 'settled' &&
      !savePlayerNow(clearBattleSession(playerRef.current))
    ) {
      return;
    }
    const dungeon = getDungeon(dungeonId);
    if (dungeon.runMode !== 'battle') return;
    prepReturnScreenRef.current = dest;
    const current = playerRef.current;
    const encIdx =
      dungeonId === 'tower'
        ? towerStage(getTowerFloor(current)).encounterIndex
        : pickUnlockedEncounterIndex(current, dungeonId, current.encounterIndex);
    battleSourceRef.current = 'dungeon';
    regionChallengeIdRef.current = null;
    setActiveDungeonId(dungeonId);
    setBattlePrep({ kind: 'dungeon', dungeonId, encounterIndex: encIdx, mirror, challenge, huntMutation });
    setScreen('battle_prep' as TScreen);
  };

  const openChapterPrep = (challengeId?: string, thunderMarks: 0 | 1 | 2 | 3 = 0) => {
    stopPlayback();
    prepReturnScreenRef.current = 'trials' as TScreen;
    if (
      playerRef.current.battleSession?.phase === 'settled' &&
      !savePlayerNow(clearBattleSession(playerRef.current))
    ) {
      return;
    }
    const current = playerRef.current;
    const selected = challengeId ? selectRegionChallenge(current, challengeId, thunderMarks) : current;
    if (!selected) return;
    if (challengeId && !savePlayerNow(selected)) return;
    regionChallengeIdRef.current = challengeId ?? regionChallengeIdRef.current;
    const encIdx = currentChapterEncounterIndex(selected);
    if (encIdx == null) {
      pushNotice('当前没有有效地区遭遇，请重新选择挑战。');
      return;
    }
    battleSourceRef.current = 'chapter';
    setActiveDungeonId(DEFAULT_BATTLE_DUNGEON);
    const prepConfig: BattlePrepConfig = { kind: 'chapter', dungeonId: DEFAULT_BATTLE_DUNGEON, encounterIndex: encIdx };
    if (selected.regionChallenge?.finale) {
      const initial = buildPreparedBattle(selected, prepConfig, encIdx);
      if (initial) {
        commitBattleStart(initial, prepConfig);
        return;
      }
    }
    setBattlePrep(prepConfig);
    setScreen('battle_prep' as TScreen);
  };

  const commitBattleStart = (
    initial: BattleState,
    prep: BattlePrepConfig | null = battlePrep,
    repeatRemaining = 0,
    scavenge = false,
    fastBatch = false,
    mirrorBait = false,
  ) => {
    stopPlayback();
    if (!prep) return;
    const started = startBattleSession(playerRef.current, initial, {
      id: createSessionId(),
      source: prep.kind,
      dungeonId: prep.dungeonId,
      repeatRemaining,
      scavenge: scavenge ? true : undefined,
      mirror: prep.mirror && !scavenge ? true : undefined,
      mirrorBait: mirrorBait ? true : undefined,
      challenge: prep.challenge,
      huntMutation: prep.huntMutation,
      returnTo: 'trials',
    });
    if (!started.ok) {
      const current = playerRef.current;
      if ((current.battleSession?.repeatRemaining ?? 0) > 0) {
        savePlayerNow({
          ...current,
          battleSession: { ...current.battleSession!, repeatRemaining: 0 },
        });
      }
      pushNotice(started.message);
      return;
    }
    if (!savePlayerNow(started.state)) return;
    const opened = started.state.battleSession!.battle;
    battleRef.current = opened;
    setBattle(opened);
    setLastSettlement(EMPTY_SETTLEMENT);
    setBattlePrep(null);
    setScreen('battle' as TScreen);
    if (fastBatch) skipBattleToResult(true);
    else startPlayback();
  };

  const restartBattlePrep = () => {
    if (playerRef.current.battleSession?.challenge && !playerRef.current.twin?.disciple) {
      pushNotice('本次首领挑战已结束，请返回副本。');
      return;
    }
    if (battleSourceRef.current === 'chapter') {
      const context =
        playerRef.current.battleSession?.regionChallenge ?? playerRef.current.regionChallenge;
      const key = context ? regionChallengeKey(context) : regionChallengeIdRef.current;
      if (key) {
        const marks = context?.thunderMarks ?? 0;
        const available = selectRegionChallenge(playerRef.current, key, marks);
        if (!available) {
          setScreen('trials' as TScreen);
          return;
        }
        openChapterPrep(key, marks);
      } else {
        openChapterPrep();
      }
    } else {
      const session = playerRef.current.battleSession;
      openDungeonPrep(
        activeDungeonId,
        prepReturnScreenRef.current,
        session?.mirror,
        session?.challenge,
        session?.huntMutation,
      );
    }
  };

  const launchDungeon = (
    id: DungeonId,
    repeatRemaining: number,
    scavenge = false,
    mirror = false,
    fastBatch = false,
    challenge?: true,
    huntMutation?: HuntMutationId,
  ) => {
    const current = playerRef.current;
    const encounterIndex =
      id === 'tower'
        ? towerStage(getTowerFloor(current)).encounterIndex
        : pickUnlockedEncounterIndex(current, id, current.encounterIndex);
    const config: BattlePrepConfig = {
      kind: 'dungeon',
      dungeonId: id,
      encounterIndex,
      mirror,
      challenge,
      scavenge,
      huntMutation,
    };
    const initial = buildPreparedBattle(current, config, encounterIndex);
    if (!initial) {
      pushNotice('阵上无人，请先调整队伍。');
      return;
    }
    commitBattleStart(initial, config, repeatRemaining, scavenge, fastBatch);
  };

  const repeatDungeonBattle = (repeatRemaining = 0, scavenge = false, fastBatch = false) => {
    const session = playerRef.current.battleSession;
    if (session?.source !== 'dungeon' || session.phase !== 'settled' || session.battle.status !== 'won') {
      return;
    }
    launchDungeon(
      session.dungeonId,
      repeatRemaining,
      scavenge,
      session.mirror,
      fastBatch,
      undefined,
      session.huntMutation,
    );
  };

  const startHunt = (
    id: DungeonId,
    count: number,
    scavenge: boolean,
    from: TScreen,
    mirror = false,
    challenge?: true,
    huntMutation?: HuntMutationId,
  ) => {
    const current = playerRef.current;
    if (
      current.battleSession ||
      pendingWriteRef.current ||
      !isGearDungeonId(id) ||
      !isContentUnlocked(current, 'dungeon', id) ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 5
    ) {
      return;
    }
    prepReturnScreenRef.current = from;
    battleSourceRef.current = 'dungeon';
    regionChallengeIdRef.current = null;
    setActiveDungeonId(id);
    setSourceRequest((prev) => ({ ...prev, id }));
    launchDungeon(id, count - 1, scavenge, mirror, false, challenge, huntMutation);
  };

  const quickHunt = (fresh?: PlayerState, scavenge = false) => {
    if (playerRef.current.battleSession || pendingWriteRef.current) return;
    if (fresh) {
      if (!savePlayerNow(fresh)) return;
      setScreen('trials' as TScreen);
    }
    startHunt(quickHuntId(playerRef.current), 1, scavenge, 'trials' as TScreen);
  };

  const stopBatch = () => {
    setAutoContinuing(false);
    if (batchTimerRef.current != null) window.clearTimeout(batchTimerRef.current);
    batchTimerRef.current = null;
    const current = playerRef.current;
    if (current.battleSession) {
      savePlayerNow({
        ...current,
        battleSession: { ...current.battleSession, repeatRemaining: 0 },
      });
    }
    pushNotice('已停止后续连刷；当前战斗或收获保留。');
  };

  const devInstantWinBattle = () => {
    const cur = battleRef.current;
    if (!cur || cur.status !== 'ongoing') return;
    stopPlayback();
    finishBattle(devForceBattleWin(cur), playerRef.current);
  };

  return {
    battle,
    lastSettlement,
    activeDungeonId,
    playing,
    autoContinuing,
    battlePrep,
    setBattlePrep,
    battleSpeed,
    battleSourceRef,
    prepReturnScreenRef,
    regionChallengeIdRef,
    stopPlayback,
    startPlayback,
    setBattlePlaybackSpeed,
    skipBattleToResult,
    openDungeonPrep,
    openChapterPrep,
    commitBattleStart,
    restartBattlePrep,
    repeatDungeonBattle,
    startHunt,
    quickHunt,
    stopBatch,
    devInstantWinBattle,
    resetBattleRuntime,
  };
}
