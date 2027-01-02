import {
  encodeBuildShareCode,
  type PlayerState,
} from '@moyu/game-core';
import { useState } from 'react';
import { exportRawSaveText, restoreBackupSaveToLocal } from '@/adapters/localSave';
import { webPlatformAdapter } from '@/adapters/platform';
import { isSfxEnabled, playSfx, setSfxEnabled } from '@/lib/sfx';
import { useUiPlugins } from '@/plugins/uiPlugins';
import type { BattleSpeed } from '@/features/battle/BattleSpeedControls';

export function SettingsModal({
  open,
  player,
  battleSpeed,
  onChangeSpeed,
  onRenameHero,
  onClose,
  onToggleBossKey,
  onReplayPrologue,
  onImportSave,
  onResetSave,
  pushNotice,
}: {
  open: boolean;
  player: PlayerState;
  battleSpeed: BattleSpeed;
  onChangeSpeed: (speed: BattleSpeed) => void;
  onRenameHero?: (name: string) => void;
  onClose: () => void;
  onToggleBossKey: () => void;
  onReplayPrologue?: () => void;
  onImportSave: (rawJson: string) => void;
  onResetSave: () => void;
  pushNotice: (msg: string) => void;
}) {
  const [sfxOn, setSfxOn] = useState(() => isSfxEnabled());
  const [heroNameDraft, setHeroNameDraft] = useState(() => player.narrative?.heroName ?? '');
  const [importText, setImportText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [, setTick] = useState(0);
  const uiPlugins = useUiPlugins();

  if (!open) return null;

  const toggleSfx = () => {
    const next = !sfxOn;
    setSfxOn(next);
    setSfxEnabled(next);
    if (next) playSfx('coin');
    pushNotice(next ? '已开启轻量音效' : '已静音');
  };

  const handleCopySave = async () => {
    const raw = exportRawSaveText();
    if (!raw) {
      pushNotice('当前尚无本地存档可导出。');
      return;
    }
    const ok = await webPlatformAdapter.copyText(raw);
    pushNotice(ok ? '完整存档 JSON 已复制到剪贴板，可安全异地备份！' : '复制失败，请检查浏览器剪贴板权限。');
  };

  const handleCopyBuild = async () => {
    const code = encodeBuildShareCode(player);
    const ok = await webPlatformAdapter.copyText(code);
    pushNotice(ok ? '流派法阵码已复制到剪贴板！' : '复制失败，请前往《道藏》页手动复制。');
  };

  const handleRestoreIdb = async () => {
    const ok = await restoreBackupSaveToLocal();
    if (ok) {
      pushNotice('已从 IndexedDB 镜像槽恢复备份，即将刷新生效…');
      window.location.reload();
    } else {
      pushNotice('IndexedDB 镜像槽暂无可用备份。');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="系统设置"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="gilded-altar max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl p-5 text-foreground shadow-2xl space-y-4">
        <header className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-base font-bold text-amber-100">系统设置</h2>
          <button
            type="button"
            onClick={onClose}
            className="btn-subtle min-h-[34px] px-3 py-1 text-xs"
          >
            关闭
          </button>
        </header>

        <div className="space-y-2.5 text-xs">
          {onRenameHero ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
              <strong>修士道号</strong>
              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  onRenameHero(heroNameDraft);
                  pushNotice(`道号已更新为【${heroNameDraft.trim() || '云行者'}】`);
                }}
              >
                <input
                  type="text"
                  maxLength={12}
                  value={heroNameDraft}
                  onChange={(e) => setHeroNameDraft(e.target.value)}
                  placeholder="道号（≤12字）"
                  className="w-32 rounded border border-border bg-black/35 px-2 py-1 text-xs text-amber-100"
                />
                <button
                  type="submit"
                  className="btn-jade btn-jade--gold min-h-[34px] px-3 py-1 text-xs"
                >
                  保存
                </button>
              </form>
            </div>
          ) : null}

          <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
            <strong>水墨音效</strong>
            <button
              type="button"
              onClick={toggleSfx}
              className={`min-h-[36px] rounded border px-3 py-1 font-medium ${
                sfxOn ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground'
              }`}
            >
              {sfxOn ? '已开启' : '已静音'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <strong>摸鱼老板键</strong>
                <kbd className="hidden rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-amber-200 md:inline">Alt+B</kbd>
              </div>
              <p className="mt-0.5 text-[10px] text-stone-400">
                桌面按 Alt+B、手机点顶栏「伪装」一键切换工作页；页内暗藏每日 3 次静默吐纳。
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onToggleBossKey();
              }}
              className="btn-jade btn-jade--gold min-h-[36px] shrink-0 px-3 py-1 text-xs"
            >
              立即伪装
            </button>
          </div>

          <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
            <strong>默认战斗倍速</strong>
            <div className="flex gap-1.5">
              {([1, 2, 3] as BattleSpeed[]).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onChangeSpeed(spd)}
                  className={`min-h-[36px] min-w-[42px] rounded border px-2.5 py-1 font-mono text-xs ${
                    battleSpeed === spd ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          {onReplayPrologue ? (
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-2.5">
              <div className="min-w-0">
                <strong>前尘旧卷（完整双界序章）</strong>
                <p className="mt-0.5 text-[10px] text-stone-400">
                  随时重温午夜 23:58 蓝屏跨界与初遇名宿的九幕完整叙事，不影响当前存档进度。
                </p>
              </div>
              <button
                type="button"
                onClick={onReplayPrologue}
                className="btn-subtle min-h-[36px] shrink-0 px-3 py-1 text-xs text-amber-200"
              >
                翻阅旧卷 →
              </button>
            </div>
          ) : null}

          <div className="space-y-2 border-b border-white/[0.06] pb-2.5">
            <strong>天机玉简（存档备份）</strong>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopySave}
                className="min-h-[36px] rounded border border-primary/40 bg-primary/10 px-2.5 py-1 text-primary hover:bg-primary/20"
              >
                复制完整存档
              </button>
              <button
                type="button"
                onClick={() => setShowImport((v) => !v)}
                className="min-h-[36px] rounded border border-border px-2.5 py-1 hover:bg-muted"
              >
                导入存档玉简
              </button>
              <button
                type="button"
                onClick={handleCopyBuild}
                className="min-h-[36px] rounded border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 text-emerald-200 hover:bg-emerald-500/25"
              >
                复制流派法阵码
              </button>
              <button
                type="button"
                onClick={handleRestoreIdb}
                className="min-h-[36px] rounded border border-border px-2.5 py-1 text-muted-foreground hover:text-foreground"
              >
                从本地备份恢复
              </button>
            </div>
            {showImport ? (
              <div className="space-y-1.5 pt-1">
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={3}
                  placeholder="粘贴之前导出的存档文本..."
                  className="w-full rounded border border-border bg-background p-2 font-mono text-[11px]"
                />
                <button
                  type="button"
                  disabled={!importText.trim()}
                  onClick={() => {
                    onImportSave(importText);
                    setImportText('');
                    setShowImport(false);
                    onClose();
                  }}
                  className="rounded border border-primary bg-primary/15 px-3 py-1 font-medium text-primary disabled:opacity-40"
                >
                  确认导入并载入
                </button>
              </div>
            ) : null}
          </div>

          {uiPlugins.settingsSections.map((sec) => (
            <div key={sec.id}>
              {sec.render({
                player,
                pushNotice,
                refreshUi: () => setTick((n) => n + 1),
              })}
            </div>
          ))}

          <div className="flex items-center justify-between pt-1">
            <span className="text-[10px] text-muted-foreground">高危操作区</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onResetSave();
              }}
              className="min-h-[34px] rounded border border-destructive/40 px-3 py-1 text-destructive hover:bg-destructive/10"
            >
              清空当前存档重开
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
