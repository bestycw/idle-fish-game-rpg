import {
  EXPEDITION_TALENTS,
  getDaoSealBalance,
  normalizeExpeditionMeta,
  talentUpgradeCost,
  upgradeExpeditionTalent,
  type ExpeditionTalentId,
  type PlayerState,
} from '@moyu/game-core';
import type { Dispatch, SetStateAction } from 'react';
import { playSfx } from '@/lib/sfx';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { InfoTip } from '@/components/game/InfoTip';

/**
 * 秘境灵枢弹窗（V26 A1 单轨收敛）：
 * 悟道印纯粹点亮 6 项永久灵枢天赋与《道藏》线索/开局祈愿，消耗品与寻访帖统一收口至灵石坊市。
 */
export function ExpeditionTalentDrawer({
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
  const meta = normalizeExpeditionMeta(player.expeditionMeta);
  const daoSeals = getDaoSealBalance(player);

  const onUpgrade = (id: ExpeditionTalentId) => {
    const res = upgradeExpeditionTalent(player, id);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/74 p-3 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="秘境灵枢"
        onClick={(e) => e.stopPropagation()}
        className="gilded-altar flex max-h-[88vh] w-full max-w-xl flex-col gap-3.5 overflow-y-auto rounded-2xl p-4 sm:p-5"
      >
        <header className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="font-display text-base text-amber-100 sm:text-lg">
              ✦ 秘境灵枢 · 永久天赋
            </strong>
            <span className="rounded bg-amber-500/20 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-200 ring-1 ring-amber-400/45">
              悟道印 {daoSeals}
            </span>
            <InfoTip
              iconOnly
              title="悟道印与秘境灵枢"
              body="秘境结算、古碑参悟与摸鱼奇闻统一积攒「悟道印」，专用于点亮 6 项永久灵枢天赋、揭《道藏》线索与秘境开局祈愿；日常补给与寻访帖请至洞府坊市以灵石购置。"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-subtle shrink-0 px-3 py-1 text-xs"
          >
            关闭
          </button>
        </header>

        <div className="divide-y divide-white/[0.07]">
          {EXPEDITION_TALENTS.map((def) => {
            const cur = meta.talents[def.id] ?? 0;
            const maxed = cur >= def.maxLevel;
            const cost = talentUpgradeCost(def, cur);
            const canAfford = !maxed && daoSeals >= cost;
            return (
              <div
                key={def.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="font-display text-sm text-amber-100">{def.name}</strong>
                    <div className="flex items-center gap-1" aria-label={`等级 ${cur}/${def.maxLevel}`}>
                      {Array.from({ length: def.maxLevel }).map((_, i) => (
                        <span
                          key={i}
                          className={`h-1.5 w-3 rounded-full ${
                            i < cur ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.55)]' : 'bg-white/15'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-[10px] text-amber-300/80">
                      {maxed ? '圆满' : `${cur}/${def.maxLevel}`}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-stone-300/90">{def.blurb(cur)}</p>
                </div>

                <button
                  type="button"
                  disabled={maxed || !canAfford}
                  onClick={() => onUpgrade(def.id)}
                  className={`min-h-[36px] shrink-0 px-3 py-1 text-xs ${
                    maxed
                      ? 'btn-subtle !border-emerald-500/35 !text-emerald-300'
                      : canAfford
                        ? 'btn-gilt cursor-pointer'
                        : 'btn-subtle opacity-45'
                  }`}
                >
                  {maxed ? '✓ 圆满' : `${cost} 印`}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
