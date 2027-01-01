import {
  DAO_SEAL_EXCHANGE_OFFERS,
  exchangeDaoSeals,
  EXPEDITION_TALENTS,
  getDaoSealBalance,
  getDaoSealExchangeOffers,
  normalizeExpeditionMeta,
  talentUpgradeCost,
  upgradeExpeditionTalent,
  type ExpeditionTalentId,
  type PlayerState,
} from '@moyu/game-core';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { playSfx } from '@/lib/sfx';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { InfoTip } from '@/components/game/InfoTip';

/**
 * 秘境灵枢 · 悟道宝库弹窗：
 * 统一消耗「悟道印」（秘境结算 + 古碑参悟 + 摸鱼奇闻 + 破劫），
 * 既可点亮 6 项永久灵枢天赋，又可在悟道宝库随时兑换命缘币/器魂材/修为/三宝，彻底永不溢出！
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
  const [tab, setTab] = useState<'talents' | 'vault'>('talents');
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

  const onExchange = (offerId: string) => {
    const res = exchangeDaoSeals(player, offerId);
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
              ✦ 秘境灵枢 · 悟道宝库
            </strong>
            <span className="rounded bg-amber-500/20 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-200 ring-1 ring-amber-400/45">
              悟道印 {daoSeals}
            </span>
            <InfoTip
              iconOnly
              title="悟道印与秘境灵枢"
              body="秘境结算、古碑参悟与摸鱼奇闻统一积攒「悟道印」：可点永久灵枢天赋、揭《道藏》线索、秘境开局祈愿，或直换命缘币与器魂材。"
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

        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            aria-pressed={tab === 'talents'}
            onClick={() => setTab('talents')}
            className="btn-tablet px-3 py-1 text-xs"
          >
            灵枢天赋 (6)
          </button>
          <button
            type="button"
            aria-pressed={tab === 'vault'}
            onClick={() => setTab('vault')}
            className="btn-tablet px-3 py-1 text-xs"
          >
            悟道宝库
          </button>
        </div>

        {tab === 'talents' ? (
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
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <InfoTip
                      label={<strong className="font-display text-sm text-amber-100">{def.name}</strong>}
                      title={`${def.name}（Lv.${cur}/${def.maxLevel}）`}
                      body={def.blurb(cur)}
                      meta={maxed ? '已圆满' : `下一重消耗 ${cost} 悟道印`}
                    />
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
        ) : (
          <div className="divide-y divide-white/[0.07]">
            {(getDaoSealExchangeOffers(player) ?? DAO_SEAL_EXCHANGE_OFFERS).map((offer) => {
              const canAfford = daoSeals >= offer.costSeals;
              return (
                <div
                  key={offer.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
                >
                  <div className="min-w-0 flex-1">
                    <InfoTip
                      label={<strong className="font-display text-sm text-amber-100">{offer.name}</strong>}
                      title={offer.name}
                      body={offer.blurb}
                      meta={`每次兑换消耗 ${offer.costSeals} 悟道印`}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => onExchange(offer.id)}
                    className={canAfford ? 'btn-gilt min-h-[36px] shrink-0 px-3 py-1 text-xs' : 'btn-subtle min-h-[36px] shrink-0 px-3 py-1 text-xs opacity-45'}
                  >
                    兑换 · {offer.costSeals} 印
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
