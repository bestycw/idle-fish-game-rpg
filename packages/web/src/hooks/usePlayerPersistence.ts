import {
  loadOrCreatePlayer,
  needsPrologue,
  persistPlayer,
  syncRealityMilestones,
  syncStamina,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useRef, useState } from 'react';
import { hasStoredSave, localSaveAdapter } from '@/adapters/localSave';
import { playSfx } from '@/lib/sfx';

export type InitialBootScreen = 'prologue' | 'home' | 'trials' | 'battle' | 'result';

export interface SessionBootstrap {
  player: PlayerState;
  screen: InitialBootScreen;
  storageError: boolean;
  storageUnreadable: boolean;
}

export function bootstrapSession(): SessionBootstrap {
  let player: PlayerState;
  let storageError = false;
  let storageUnreadable = false;
  try {
    player = loadOrCreatePlayer({
      ...localSaveAdapter,
      load: () => {
        try {
          return localSaveAdapter.load();
        } catch (error) {
          storageUnreadable = true;
          throw error;
        }
      },
    });
  } catch (error) {
    if (!(error instanceof DOMException) || !['QuotaExceededError', 'SecurityError'].includes(error.name)) {
      throw error;
    }
    player = storageUnreadable
      ? loadOrCreatePlayer({ load: () => null, save: () => undefined, clear: () => undefined })
      : loadOrCreatePlayer({ ...localSaveAdapter, save: () => undefined });
    storageError = true;
  }
  const screen: InitialBootScreen = player.battleSession
    ? player.battleSession.phase === 'settled'
      ? 'result'
      : 'battle'
    : needsPrologue(player)
      ? 'prologue'
      : player.expeditionRun && player.expeditionRun.phase !== 'finished'
        ? 'trials'
        : 'home';
  return { player, screen, storageError, storageUnreadable };
}

export function usePlayerPersistence(
  boot: SessionBootstrap,
  opts: {
    onStorageFailure: () => void;
    onNotice: (msg: string) => void;
    onAfterImport: (fresh: PlayerState) => void;
    onAfterReset: (fresh: PlayerState) => void;
  },
) {
  const [player, setPlayer] = useState<PlayerState>(boot.player);
  const [storageError, setStorageError] = useState(boot.storageError);
  const playerRef = useRef(player);
  const storageUnreadableRef = useRef(boot.storageUnreadable);
  const pendingWriteRef = useRef<PlayerState | null>(
    boot.storageError && !boot.storageUnreadable ? boot.player : null,
  );
  const lastPersistedPlayerRef = useRef<PlayerState | null>(
    boot.storageError ? null : boot.player,
  );

  useEffect(() => {
    playerRef.current = player;
    const synced = syncRealityMilestones(player);
    if (synced !== player) setPlayer(synced);
  }, [player]);

  useEffect(() => {
    if (pendingWriteRef.current || storageUnreadableRef.current) return;
    if (lastPersistedPlayerRef.current === player) return;
    try {
      persistPlayer(localSaveAdapter, player);
      lastPersistedPlayerRef.current = player;
    } catch {
      pendingWriteRef.current = player;
      setStorageError(true);
      opts.onStorageFailure();
    }
  }, [player]);

  useEffect(() => {
    setPlayer((p) => syncStamina(p));
    const id = window.setInterval(() => {
      if (!pendingWriteRef.current && !storageUnreadableRef.current) {
        setPlayer((p) => syncStamina(p));
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  /** 关键事务先持久化，再更新状态；保存失败时阻断后续流程并保留待写状态供重试。 */
  const savePlayerNow = (next: PlayerState): boolean => {
    if (storageUnreadableRef.current) return false;
    if (
      !next ||
      !Array.isArray(next.inventory) ||
      !Number.isFinite(next.gold) ||
      !Number.isFinite(next.seed) ||
      !next.roster ||
      !next.formation ||
      !next.currencies
    ) {
      opts.onNotice('进度状态无效，已阻止保存；原存档保持不变。');
      return false;
    }
    try {
      persistPlayer(localSaveAdapter, next);
      lastPersistedPlayerRef.current = next;
      playerRef.current = next;
      setPlayer(next);
      return true;
    } catch {
      pendingWriteRef.current = next;
      setStorageError(true);
      opts.onStorageFailure();
      return false;
    }
  };

  const retryPendingSave = () => {
    if (storageUnreadableRef.current) {
      try {
        const existing = localSaveAdapter.load();
        if (!existing && hasStoredSave()) {
          opts.onNotice('原存档存在但无法解析，请先备份；已阻止覆盖。');
          return;
        }
        if (!existing) persistPlayer(localSaveAdapter, boot.player);
        storageUnreadableRef.current = false;
        window.location.reload();
      } catch {
        setStorageError(true);
      }
      return;
    }
    const pending = pendingWriteRef.current;
    if (!pending) return;
    try {
      persistPlayer(localSaveAdapter, pending);
      pendingWriteRef.current = null;
      window.location.reload();
    } catch {
      setStorageError(true);
    }
  };

  const importSaveJson = (rawJson: string) => {
    try {
      const parsed = JSON.parse(rawJson) as PlayerState;
      if (!parsed || typeof parsed !== 'object' || typeof parsed.version !== 'number') {
        opts.onNotice('存档格式不正确，请确认粘贴的是完整 JSON。');
        return;
      }
      const hydrated = loadOrCreatePlayer({
        load: () => parsed,
        save: (s) => localSaveAdapter.save(s),
        clear: () => localSaveAdapter.clear(),
      });
      persistPlayer(localSaveAdapter, hydrated);
      lastPersistedPlayerRef.current = hydrated;
      playerRef.current = hydrated;
      setPlayer(hydrated);
      opts.onAfterImport(hydrated);
      playSfx('unlock');
      opts.onNotice('存档导入并校验完成！');
    } catch {
      opts.onNotice('存档 JSON 解析失败，请检查是否复制完整。');
    }
  };

  const resetSave = () => {
    localSaveAdapter.clear();
    const fresh = loadOrCreatePlayer(localSaveAdapter);
    lastPersistedPlayerRef.current = fresh;
    playerRef.current = fresh;
    setPlayer(fresh);
    opts.onAfterReset(fresh);
    opts.onNotice('存档已清空，故事从头开始。');
  };

  return {
    player,
    setPlayer,
    playerRef,
    storageError,
    storageUnreadableRef,
    pendingWriteRef,
    savePlayerNow,
    retryPendingSave,
    importSaveJson,
    resetSave,
  };
}
