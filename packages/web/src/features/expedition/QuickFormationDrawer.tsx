import type { PlayerState } from '@moyu/game-core';
import { FormationEditor } from '@/features/character/FormationEditor';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';

/**
 * 轻量「九宫阵盘」快捷抽屉弹窗：
 * 在秘境大厅、道藏工坊里一键拉出，原地调整 5 人站位、查看折阵与法相，不打断当前页面心流。
 */
export function QuickFormationDrawer({
  player,
  setPlayer,
  pushNotice,
  onClose,
}: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
  onClose: () => void;
}) {
  useDialogKeyboard(true, onClose);
  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/72 p-3 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="快捷九宫阵盘"
        onClick={(e) => e.stopPropagation()}
        className="gilded-altar flex max-h-[88vh] w-full max-w-xl flex-col gap-3 overflow-y-auto rounded-2xl p-4 sm:p-5"
      >
        <header className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div>
            <strong className="font-display text-base text-amber-100">⊞ 九宫阵盘 · 快捷布阵</strong>
            <p className="text-[11px] text-muted-foreground">调整前中后排站位即时生效（秘境、破劫与演武共用）</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-jade btn-jade--gold px-3.5 py-1 text-xs"
          >
            完成
          </button>
        </header>
        <FormationEditor
          showTwin
          player={player}
          setPlayer={setPlayer}
          pushNotice={pushNotice}
          onOpenCharacter={(templateId) => {
            onClose();
            window.dispatchEvent(new CustomEvent('moyu:open-character', { detail: { templateId } }));
          }}
        />
      </section>
    </div>
  );
}
