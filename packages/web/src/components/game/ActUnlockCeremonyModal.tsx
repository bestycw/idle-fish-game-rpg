import { createPortal } from 'react-dom';
import { ACT_CEREMONY_SPECS, type GameAct, type NoviceGuideTarget } from '@moyu/game-core';
import { playSfx } from '@/lib/sfx';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';

/**
 * 纯净揭幕仪式玉简：每当玩家跨入新的一幕（Act 2 洞府 / Act 3 道藏法相破劫 / Act 4 心魔劫深水终局），
 * 隆重呈现解锁的新玩法并一键直达体验。
 */
export function ActUnlockCeremonyModal({
  act,
  onGo,
  onClose,
}: {
  act: GameAct;
  onGo: (target: NoviceGuideTarget) => void;
  onClose: () => void;
}) {
  useDialogKeyboard(true, onClose);
  const spec = ACT_CEREMONY_SPECS[act];

  const modal = (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/82 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`${spec.badge} · ${spec.title} 开启`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="reveal-up w-full max-w-md sm:max-w-xl rounded-2xl bg-[#0e151a]/96 p-6 text-center shadow-[0_32px_96px_rgba(0,0,0,0.86)] ring-1 ring-white/[0.06] outline-none space-y-5"
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2">
            <span className="vermilion-seal h-7 w-7 rounded text-xs" aria-hidden="true">
              启
            </span>
            <span className="font-mono text-xs tracking-[0.22em] text-amber-300">
              ✦ {spec.badge} · 揭幕 ✦
            </span>
          </div>
          <h2 className="font-display text-3xl font-bold tracking-[0.16em] text-amber-100">
            {spec.title}
          </h2>
          <p className="text-xs leading-relaxed text-stone-300/90">
            「{spec.poeticLine}」
          </p>
        </div>

        <div
          className={`grid gap-2 border-y border-white/[0.06] py-4 text-left ${
            spec.unlocks.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {spec.unlocks.map((item) => (
            <div
              key={item.name}
              className="rounded-lg bg-white/[0.035] px-3 py-2"
            >
              <strong className="block font-display text-sm text-amber-100">{item.name}</strong>
              <span className="text-[10px] text-amber-300/80">{item.tag}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => {
              playSfx('unlock');
              onGo(spec.ctaTarget);
            }}
            className="btn-seal w-full cursor-pointer px-5 py-2.5 text-sm sm:flex-1"
          >
            {spec.ctaLabel}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn-subtle px-4 py-2.5 text-xs"
          >
            稍后再看
          </button>
        </div>
      </section>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
