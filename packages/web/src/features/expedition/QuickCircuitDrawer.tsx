import type { PlayerState } from '@moyu/game-core';
import type { Dispatch, SetStateAction } from 'react';
import { CausalCircuitBoard } from '@/features/codex/CausalCircuitBoard';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';

/**
 * 营火临阵调法抽屉：
 * 点亮灵枢「营火悟阵」后，在秘境营火节点可随时打开并修改自编因果法阵，针对关底魔主与本局秘宝现场变阵！
 */
export function QuickCircuitDrawer({
  player,
  setPlayer,
  pushNotice,
  onClose,
}: {
  player: PlayerState;
  setPlayer: Dispatch<SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
  onClose: () => void;
}) {
  useDialogKeyboard(true, onClose);
  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="临阵编排因果法阵"
        onClick={(e) => e.stopPropagation()}
        className="gilded-altar flex max-h-[88vh] w-full max-w-3xl flex-col gap-3 overflow-y-auto rounded-2xl p-4 sm:p-5"
      >
        <header className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div>
            <strong className="font-display text-base text-amber-100">✦ 营火悟阵 · 临阵改法阵</strong>
            <p className="text-[11px] text-muted-foreground">
              根据本局抽到的天道秘宝与终层魔主机制，即时微调自编因果法阵！
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-jade btn-jade--gold px-3.5 py-1 text-xs"
          >
            调法完成
          </button>
        </header>
        <CausalCircuitBoard player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
      </section>
    </div>
  );
}
