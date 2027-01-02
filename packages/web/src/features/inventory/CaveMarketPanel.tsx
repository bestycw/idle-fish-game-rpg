import {
  CAVE_MARKET_MAX_REFRESH_PER_DAY,
  MECHANISM_TAGS,
  buyCaveMarketOffer,
  caveMarketRefreshCost,
  getCaveMarketStock,
  getGameProgression,
  isAspectAlignedWithMechanisms,
  normalizeWishlistMechanisms,
  refreshCaveMarket,
  toggleWishlistMechanism,
  type CaveMarketOffer,
  type MechanismTagId,
  type PlayerState,
} from '@moyu/game-core';
import { useMemo } from 'react';
import { InfoTip } from '@/components/game/InfoTip';
import { playSfx } from '@/lib/sfx';

const DISCOUNT_PILL_OFFER_ID = 'offer_plugin_destiny_pack_daily';

function offerTag(
  offer: CaveMarketOffer,
  wishlist: readonly MechanismTagId[],
): { label: string; cls: string; featured: boolean } | null {
  const alignedAspect =
    offer.kind === 'aspect_shard' && offer.aspectId && isAspectAlignedWithMechanisms(offer.aspectId, wishlist);
  if (offer.kind === 'treasure') {
    return { label: '奇珍', cls: 'seal-tag', featured: true };
  }
  if (alignedAspect) {
    return { label: '★ 契合心愿', cls: 'meta-pill meta-pill--gold', featured: true };
  }
  if (offer.kind === 'aspect_shard') {
    return { label: '残魂', cls: 'meta-pill', featured: true };
  }
  if (offer.kind === 'equipment') {
    return { label: '精选', cls: 'meta-pill', featured: true };
  }
  return null;
}

export function CaveMarketPanel({
  player,
  setPlayer,
  pushNotice,
}: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
}) {
  const progression = getGameProgression(player);
  const { market, offers } = useMemo(() => getCaveMarketStock(player), [player]);
  const visibleOffers = useMemo(
    () =>
      progression.features.soulAspects
        ? offers
        : offers.filter((o) => o.kind !== 'aspect_shard'),
    [offers, progression.features.soulAspects],
  );
  const showWishlist = progression.features.causalForge || progression.features.soulAspects;
  const wishlist = useMemo(() => normalizeWishlistMechanisms(player.wishlistMechanisms), [player.wishlistMechanisms]);

  const { featuredOffers, dailyOffers } = useMemo(() => {
    const featured: typeof offers = [];
    const daily: typeof offers = [];
    for (const o of visibleOffers) {
      if (offerTag(o, wishlist)?.featured) featured.push(o);
      else daily.push(o);
    }
    daily.sort((a, b) => Number(b.id === DISCOUNT_PILL_OFFER_ID) - Number(a.id === DISCOUNT_PILL_OFFER_ID));
    return { featuredOffers: featured, dailyOffers: daily };
  }, [visibleOffers, wishlist]);

  const handleBuy = (offerId: string) => {
    const res = buyCaveMarketOffer(player, offerId);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const handleRefresh = () => {
    const res = refreshCaveMarket(player);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('click');
    }
    pushNotice(res.message);
  };

  return (
    <div className="space-y-5">
      {/* 极简顶栏：坊市名 + ? 说明浮窗 + 刷新 + 心愿单行 */}
      <header className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-lg font-bold tracking-[0.06em] text-amber-100">云游坊市</h3>
            <InfoTip
              iconOnly
              title="云游坊市说明"
              body={
                progression.features.soulAspects
                  ? '上卷为每日轮换稀珍（天材地宝、名宿残魂、六槽精选）；下卷为日常补给。勾选心愿标签可高亮契合残魂。'
                  : progression.features.natalArtifact
                    ? '上卷为每日轮换稀珍（初阶地珍与六槽精选）；下卷为日常补给与淬灵资材。破入开光境（Lv.120）后解封中阶玄珍，金丹境再享双珍席位。'
                    : '初阶货栈供应日常硬通货（82 折特惠培元丹匣、培元丹、修为囊、淬灵石、寻访帖与当境过渡装）。破入筑基境（Lv.40）后扩充奇珍与秘境补给。'
              }
            />
          </div>
          {(() => {
            const refreshExhausted = market.refreshCount >= CAVE_MARKET_MAX_REFRESH_PER_DAY;
            const refreshCost = caveMarketRefreshCost(market.refreshCount);
            return (
              <button
                type="button"
                disabled={refreshExhausted || player.gold < refreshCost}
                onClick={handleRefresh}
                title="每日最多刷新 3 次，灵石费用按 150 → 300 → 600 递增"
                className="btn-jade btn-jade--gold min-h-[36px] shrink-0 whitespace-nowrap px-3 py-1.5 text-xs"
              >
                {refreshExhausted
                  ? `↻ 刷新已满 (${market.refreshCount}/${CAVE_MARKET_MAX_REFRESH_PER_DAY})`
                  : `↻ 刷新 · ${refreshCost}石 (${market.refreshCount}/${CAVE_MARKET_MAX_REFRESH_PER_DAY})`}
              </button>
            );
          })()}
        </div>

        {showWishlist ? (
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5 text-[11px]">
            <span className="shrink-0 text-muted-foreground">心愿：</span>
            {MECHANISM_TAGS.map((tag) => {
              const on = wishlist.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    const res = toggleWishlistMechanism(player, tag.id);
                    setPlayer(res.state);
                    pushNotice(res.message);
                  }}
                  className="btn-tablet shrink-0 whitespace-nowrap px-2.5 py-0.5 text-[11px]"
                >
                  {on ? '✦ ' : ''}
                  {tag.name}
                </button>
              );
            })}
          </div>
        ) : null}
      </header>

      {/* 上卷：今日稀珍（点 ⓘ 查详情，主行干净利落） */}
      {featuredOffers.length > 0 ? (
        <section className="folio-frame reveal-up rounded-2xl px-4 py-3 sm:px-6 sm:py-4">
          <div className="mb-1.5 flex items-center justify-between border-b border-amber-400/15 pb-2">
            <span className="seal-tag">
              {featuredOffers.some((o) => o.kind === 'treasure' || o.kind === 'aspect_shard') ? '今日稀珍' : '坊市精选'}
            </span>
            <span className="font-mono text-[11px] text-amber-200/75">每日轮换</span>
          </div>

          <div className="divide-y divide-white/[0.08]">
            {featuredOffers.map((offer) => {
              const soldOut = offer.remaining <= 0;
              const cantAfford = player.gold < offer.goldCost;
              const tag = offerTag(offer, wishlist);
              const isTreasure = offer.kind === 'treasure';
              const cleanSub = progression.features.soulAspects
                ? offer.subtitle
                : offer.subtitle.replace(/\/?法相残魂/g, '').replace(/、\s*$/, '');
              return (
                <div
                  key={offer.id}
                  className={`flex items-center justify-between gap-3 py-3 text-xs ${
                    isTreasure ? 'border-l-2 border-l-amber-400/70 pl-3 -ml-1' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-display text-sm text-stone-100">{offer.title}</strong>
                      {tag ? <span className={`shrink-0 ${tag.cls}`}>{tag.label}</span> : null}
                      <span className="font-mono text-[10px] text-stone-400">余 {offer.remaining}/{offer.maxStock}</span>
                    </div>
                    <p className="line-clamp-2 text-[11px] leading-snug text-stone-300/90" title={cleanSub}>{cleanSub}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
                    <span className="font-mono text-sm font-semibold text-stone-100">
                      {offer.goldCost}
                      <small className="ml-0.5 font-body text-[10px] font-normal text-stone-400">石</small>
                    </span>
                    <button
                      type="button"
                      disabled={soldOut || cantAfford}
                      onClick={() => handleBuy(offer.id)}
                      className={
                        soldOut || cantAfford
                          ? 'min-h-[36px] cursor-not-allowed rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-stone-300'
                          : isTreasure
                            ? 'btn-gilt min-h-[36px] px-3.5 py-1.5 text-xs'
                            : 'btn-jade min-h-[36px] px-3.5 py-1.5 text-xs'
                      }
                    >
                      {soldOut ? '售罄' : cantAfford ? `差 ${offer.goldCost - player.gold}石` : '购入'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 下卷：常备补给（每日 82 折特惠丹匣置顶高亮，直显精炼用途） */}
      <section className="space-y-1.5 pb-14 sm:pb-16">
        <div className="flex items-baseline justify-between px-1">
          <strong className="font-display text-sm text-stone-200">常备补给</strong>
          <span className="text-[10px] text-muted-foreground">每日补货</span>
        </div>

        <div className="divide-y divide-white/[0.07] border-y border-white/[0.08] lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
          {dailyOffers.map((offer) => {
            const soldOut = offer.remaining <= 0;
            const cantAfford = player.gold < offer.goldCost;
            const isDiscountDeal = offer.id === DISCOUNT_PILL_OFFER_ID;
            const cleanSub = progression.features.soulAspects
              ? offer.subtitle
              : offer.subtitle.replace(/\/?法相残魂/g, '').replace(/、\s*$/, '');
            return (
              <div
                key={offer.id}
                data-offer-id={offer.id}
                className={
                  isDiscountDeal && !soldOut
                    ? 'my-1 flex items-center justify-between gap-3 rounded-xl border border-amber-400/50 bg-amber-500/[0.08] px-3 py-2.5 text-xs transition hover:bg-amber-500/[0.12] lg:col-span-2'
                    : 'flex items-center justify-between gap-3 py-2.5 text-xs transition hover:bg-white/[0.02] lg:border-b lg:border-white/[0.07]'
                }
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isDiscountDeal ? (
                      <span className="shrink-0 rounded border border-amber-300/60 bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                        82折特惠
                      </span>
                    ) : null}
                    <strong className={`truncate font-display text-sm ${isDiscountDeal && !soldOut ? 'text-amber-100' : 'text-stone-100'}`}>
                      {offer.title}
                    </strong>
                    <span className="shrink-0 font-mono text-[10px] text-stone-400">
                      {offer.remaining}/{offer.maxStock}
                    </span>
                  </div>
                  <p className="line-clamp-2 whitespace-normal text-[11px] leading-snug text-stone-300/90" title={cleanSub}>{cleanSub}</p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-mono text-sm font-semibold text-amber-300">
                    {offer.goldCost}
                    <small className="ml-0.5 font-body text-[10px] font-normal text-amber-200/80">石</small>
                  </span>
                  <button
                    type="button"
                    disabled={soldOut || cantAfford}
                    onClick={() => handleBuy(offer.id)}
                    className={
                      soldOut || cantAfford
                        ? 'min-h-[36px] cursor-not-allowed rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-stone-300'
                        : isDiscountDeal
                          ? 'btn-gilt min-h-[36px] px-3.5 py-1.5 text-xs font-semibold'
                          : 'btn-jade btn-jade--gold min-h-[36px] px-3.5 py-1.5 text-xs'
                    }
                  >
                    {soldOut ? '售罄' : cantAfford ? `差 ${offer.goldCost - player.gold}石` : '购入'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
