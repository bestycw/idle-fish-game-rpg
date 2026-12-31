import {
  CAVE_MARKET_MAX_REFRESH_PER_DAY,
  MECHANISM_TAGS,
  buyCaveMarketOffer,
  caveMarketRefreshCost,
  consolidateGearToCoreSixSlots,
  getCaveMarketStock,
  getGameProgression,
  isAspectAlignedWithMechanisms,
  isCoreEquipSlot,
  normalizeWishlistMechanisms,
  refreshCaveMarket,
  salvageLegacyNoise,
  toggleWishlistMechanism,
  type CaveMarketOffer,
  type MechanismTagId,
  type PlayerState,
} from '@moyu/game-core';
import { useMemo } from 'react';
import { InfoTip } from '@/components/game/InfoTip';
import { playSfx } from '@/lib/sfx';

function offerTag(
  offer: CaveMarketOffer,
  wishlist: readonly MechanismTagId[],
): { label: string; cls: string; featured: boolean } | null {
  const alignedAspect =
    offer.kind === 'aspect_shard' && offer.aspectId && isAspectAlignedWithMechanisms(offer.aspectId, wishlist);
  if (offer.kind === 'treasure') {
    return { label: '奇珍黑货', cls: 'seal-tag', featured: true };
  }
  if (alignedAspect) {
    return { label: '★ 契合心愿', cls: 'meta-pill meta-pill--gold', featured: true };
  }
  if (offer.id.startsWith('plugin_')) {
    return { label: '宿命特供', cls: 'seal-tag', featured: true };
  }
  if (offer.kind === 'aspect_shard') {
    return { label: '残魂', cls: 'meta-pill', featured: true };
  }
  if (offer.kind === 'equipment') {
    return { label: '秘藏', cls: 'meta-pill', featured: true };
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
  const legacySlotCount = useMemo(
    () => player.inventory.filter((e) => !isCoreEquipSlot(e.slot) && !e.id.startsWith('kit_')).length,
    [player.inventory],
  );
  const legacyNoiseCount =
    (player.gems ?? []).reduce((s, g) => s + g.count, 0) +
    (player.rerollDust ?? 0) +
    (player.sealStamp ? 1 : 0);

  const { featuredOffers, dailyOffers } = useMemo(() => {
    const featured: typeof offers = [];
    const daily: typeof offers = [];
    for (const o of visibleOffers) {
      if (offerTag(o, wishlist)?.featured) featured.push(o);
      else daily.push(o);
    }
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

  const handleConsolidateSlots = () => {
    const res = consolidateGearToCoreSixSlots(player);
    if (res.ok) setPlayer(res.state);
    pushNotice(res.message);
  };

  const handleSalvageNoise = () => {
    const res = salvageLegacyNoise(player);
    if (res.ok) setPlayer(res.state);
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
                  ? '上卷为每日轮换稀珍（天材地宝、名宿残魂、六槽秘藏）；下卷为日常补给。勾选心愿标签可高亮契合残魂。'
                  : '上卷为每日轮换稀珍（天材地宝与六槽秘藏）；下卷为日常补给与淬灵资材。突破金丹境后更享双奇珍席位。'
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
                className="btn-jade btn-jade--gold shrink-0 whitespace-nowrap px-3 py-1.5 text-xs"
              >
                {refreshExhausted
                  ? `↻ 刷新已满 (${market.refreshCount}/${CAVE_MARKET_MAX_REFRESH_PER_DAY})`
                  : `↻ 刷新 · ${refreshCost}石 (${market.refreshCount}/${CAVE_MARKET_MAX_REFRESH_PER_DAY})`}
              </button>
            );
          })()}
        </div>

        {showWishlist ? (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] sm:flex-wrap sm:overflow-visible">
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
            <span className="seal-tag">今日稀珍</span>
            <span className="font-mono text-[11px] text-amber-200/75">每日轮换</span>
          </div>

          <div className="divide-y divide-white/[0.08]">
            {featuredOffers.map((offer) => {
              const soldOut = offer.remaining <= 0;
              const cantAfford = player.gold < offer.goldCost;
              const tag = offerTag(offer, wishlist);
              const isTreasure = offer.kind === 'treasure';
              return (
                <div
                  key={offer.id}
                  className={`flex items-center justify-between gap-3 py-3 text-xs ${
                    isTreasure ? 'border-l-2 border-l-amber-400/70 pl-3 -ml-1' : ''
                  }`}
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <InfoTip
                      tone={isTreasure ? 'amber' : 'stone'}
                      label={<strong className="font-display text-sm text-stone-100">{offer.title}</strong>}
                      title={offer.title}
                      body={offer.subtitle}
                      meta={`今日库存：${offer.remaining}/${offer.maxStock}`}
                    />
                    {tag ? <span className={`shrink-0 ${tag.cls}`}>{tag.label}</span> : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono text-sm font-semibold text-stone-100">
                      {offer.goldCost}
                      <small className="ml-0.5 font-body text-[10px] font-normal text-stone-400">石</small>
                    </span>
                    <button
                      type="button"
                      disabled={soldOut || cantAfford}
                      onClick={() => handleBuy(offer.id)}
                      className={
                        soldOut
                          ? 'btn-subtle px-3 py-1.5 text-xs'
                          : isTreasure
                            ? 'btn-gilt px-3.5 py-1.5 text-xs'
                            : 'btn-jade px-3.5 py-1.5 text-xs'
                      }
                    >
                      {soldOut ? '售罄' : '购入'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 下卷：常备补给（纯粹掌柜账单，点击商品名弹出详情玉简） */}
      <section className="space-y-1.5">
        <div className="flex items-baseline justify-between px-1">
          <strong className="font-display text-sm text-stone-200">常备补给</strong>
          <span className="text-[10px] text-muted-foreground">点品名查用途</span>
        </div>

        <div className="divide-y divide-white/[0.07] border-y border-white/[0.08] lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
          {dailyOffers.map((offer) => {
            const soldOut = offer.remaining <= 0;
            const cantAfford = player.gold < offer.goldCost;
            return (
              <div
                key={offer.id}
                className="flex items-center justify-between gap-3 py-2.5 text-xs transition hover:bg-white/[0.02] lg:border-b lg:border-white/[0.07]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <InfoTip
                    tone="stone"
                    label={<strong className="truncate font-display text-sm text-stone-100">{offer.title}</strong>}
                    title={offer.title}
                    body={offer.subtitle}
                    meta={`余 ${offer.remaining}/${offer.maxStock}`}
                  />
                  <span className="shrink-0 font-mono text-[10px] text-stone-500">
                    {offer.remaining}/{offer.maxStock}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-mono text-sm font-semibold text-amber-300">
                    {offer.goldCost}
                    <small className="ml-0.5 font-body text-[10px] font-normal text-amber-200/70">石</small>
                  </span>
                  <button
                    type="button"
                    disabled={soldOut || cantAfford}
                    onClick={() => handleBuy(offer.id)}
                    className={
                      soldOut ? 'btn-subtle px-3 py-1 text-xs opacity-45' : 'btn-jade btn-jade--gold px-3 py-1 text-xs'
                    }
                  >
                    {soldOut ? '售罄' : '购入'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {legacySlotCount > 0 || legacyNoiseCount > 0 ? (
        <section className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-400/70 bg-amber-500/[0.06] px-3.5 py-2 text-xs">
          <span className="text-amber-200">旧版冗余材料可无损折算</span>
          <div className="flex flex-wrap gap-2">
            {legacySlotCount > 0 ? (
              <button type="button" onClick={handleConsolidateSlots} className="btn-jade btn-jade--gold px-2.5 py-1 text-[11px]">
                归并旧槽 ({legacySlotCount})
              </button>
            ) : null}
            {legacyNoiseCount > 0 ? (
              <button type="button" onClick={handleSalvageNoise} className="btn-jade px-2.5 py-1 text-[11px]">
                清退旧材
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
