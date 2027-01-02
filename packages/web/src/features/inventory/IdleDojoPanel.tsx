import {
  BREW_PILL_ID,
  ascensionLootMultiplier,
  brewPreview,
  canClaimDaily,
  cashOutMoyuGamble,
  collectIdleDojo,
  computeIdleDojoYield,
  getGameProgression,
  getIdleDojoView,
  getItemCount,
  getStaminaView,
  hasUpgradedMoyuGamble,
  pushMoyuGamble,
  quickIdleDojo,
  tryClaimDaily,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { InfoTip } from '@/components/game/InfoTip';
import { playSfx } from '@/lib/sfx';
import { AlchemyPanel } from './AlchemyPanel';

function formatAccruedDuration(totalMinutes: number): string {
  const m = Math.max(0, Math.floor(totalMinutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h <= 0) return `${rem} 分钟`;
  if (rem === 0) return `${h} 小时`;
  return `${h} 小时 ${rem} 分`;
}

function formatCountdown(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(min).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * 双界摸鱼台（极简禅意道场：数值与奇闻直显，规则说明全部收进交互玉简浮窗）
 */
export function IdleDojoPanel({
  player,
  setPlayer,
  pushNotice,
  onClearNotice,
  onGear,
  initialAlchemyOpen = false,
}: {
  player: PlayerState;
  setPlayer: Dispatch<SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
  onClearNotice?: () => void;
  onGear: () => void;
  initialAlchemyOpen?: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [alchemyOpen, setAlchemyOpen] = useState(initialAlchemyOpen);
  const [confirmFullDaily, setConfirmFullDaily] = useState(false);
  const [gambleBanner, setGambleBanner] = useState<{ kind: 'bust' | 'jackpot' | 'push' | 'cashout' | 'collect' | 'started'; text: string } | null>(null);

  const progression = getGameProgression(player);
  const view = getIdleDojoView(player, now);
  const needLiveCountdown = view.active && !view.canCollect;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), needLiveCountdown ? 1_000 : 30_000);
    return () => window.clearInterval(timer);
  }, [needLiveCountdown]);

  const stamina = getStaminaView(player);
  const staminaFull = stamina.current >= stamina.max;
  const ascMult = ascensionLootMultiplier(player);
  const dailyAvailable = canClaimDaily(player);
  const brewablePills = brewPreview(player, BREW_PILL_ID).count;
  const rawProd = view.tier.multiplier * view.daoHeartMultiplier;
  const isCapped = rawProd > view.effectiveMultiplier + 0.01;
  const sealsOpen = progression.features.expeditionTalents;
  const sealsAtCap = sealsOpen
    ? computeIdleDojoYield(view.capHours, view.effectiveMultiplier, {
        causalPrimary: progression.primaryBranches.includes('causal'),
      }).daoSeals
    : 0;

  const onClaimDaily = () => {
    if (staminaFull && !confirmFullDaily) {
      setConfirmFullDaily(true);
      pushNotice(
        sealsOpen
          ? '当前体力已满（100/100），此时领取将仅获寻访帖 ×1 与悟道印 +5（不叠加 +20 体）；再点一次确认领取。'
          : '当前体力已满（100/100），此时领取将仅获寻访帖 ×1（不叠加 +20 体）；再点一次确认领取。',
      );
      return;
    }
    setConfirmFullDaily(false);
    const res = tryClaimDaily(player);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const onCollect = () => {
    const wasActive = view.active;
    const res = collectIdleDojo(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
      onClearNotice?.();
      setGambleBanner({
        kind: wasActive ? 'collect' : 'started',
        text: res.message.replace(/^[✦✓\s]*/, ''),
      });
      return;
    }
    playSfx('click');
    pushNotice(res.message);
  };

  const canGamble = progression.features.moyuGamble;
  const upgradedGamble = hasUpgradedMoyuGamble(player);
  const r2MultLabel = upgradedGamble ? '×2.0' : '×1.8';
  const r3MultLabel = upgradedGamble ? '×3.5' : '×3.0';
  const showKarmaHints = progression.features.karmaTribulation;
  const gambleStreak = canGamble ? (player.idleDojo?.gambleStreak ?? 0) : 0;

  const onPushMoyu = () => {
    const res = canGamble ? pushMoyuGamble(player, Date.now()) : quickIdleDojo(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      const isBust = 'bust' in res && Boolean(res.bust);
      const isClimax = 'climax' in res && Boolean(res.climax);
      playSfx(isBust ? 'crit' : isClimax ? 'win' : 'coin');
      onClearNotice?.();
      if (isBust) {
        setGambleBanner({ kind: 'bust', text: res.message.replace(/^[^】]*】\s*/, '') });
        return;
      }
      if (isClimax) {
        setGambleBanner({ kind: 'jackpot', text: res.message.replace(/^[^】]*】\s*/, '') });
        return;
      }
      setGambleBanner({ kind: canGamble ? 'push' : 'cashout', text: res.message.replace(/^[✦✓\s]*/, '') });
      return;
    }
    playSfx('click');
    pushNotice(res.message);
  };

  const onCashOutMoyu = () => {
    const res = cashOutMoyuGamble(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
      onClearNotice?.();
      setGambleBanner({ kind: 'cashout', text: res.message.replace(/^[✦✓\s]*见好就收[！!：:·\s]*/, '') });
      return;
    }
    playSfx('click');
    pushNotice(res.message);
  };

  const { herbs: legacyHerbs, unitCost: herbUnitCost } = brewPreview(player, BREW_PILL_ID);
  const totalExpPills =
    getItemCount(player, 'exp_pill_1') +
    getItemCount(player, 'exp_pill_2') +
    getItemCount(player, 'exp_pill_3') +
    getItemCount(player, 'exp_pill_4');
  const hasLegacyHerbs = legacyHerbs >= herbUnitCost;
  const showMultiplierFormula =
    view.effectiveMultiplier > 1.001 || view.demonClears > 0 || ascMult > 1.001;

  return (
    <div className={hasLegacyHerbs ? 'grid grid-cols-1 items-start gap-4 pb-20 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)] lg:pb-4' : 'mx-auto max-w-5xl space-y-4 pb-20 lg:pb-4'}>
      {/* 1. 双界摸鱼台主卷宗（V26 拆除旧版35%宽“告别灵草中转”公告墓碑；仅当老档存留旧灵草时才显一键清仓炼丹卡） */}
      <article className="folio-frame reveal-up space-y-4 px-4 py-4 sm:px-6 sm:py-5">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            {showMultiplierFormula ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-amber-300/85">
                <InfoTip
                  label={
                    view.demonClears === 0 && view.tier.multiplier.toFixed(2) === view.effectiveMultiplier.toFixed(2)
                      ? `道场倍率 ×${view.effectiveMultiplier.toFixed(2)}`
                      : `基础 ×${view.tier.multiplier.toFixed(2)}${view.demonClears > 0 ? ` · 道心 ×${view.daoHeartMultiplier.toFixed(2)}` : ''} → 综合 ×${view.effectiveMultiplier.toFixed(2)}`
                  }
                  title="道场吐纳倍率"
                  body={
                    <>
                      <p>破劫境界基础倍率：×{view.tier.multiplier.toFixed(2)}</p>
                      <p>
                        永久道心加成：×{view.daoHeartMultiplier.toFixed(2)}（已斩 {view.demonClears} 重心魔）
                      </p>
                      <p>
                        综合道场倍率：×{view.effectiveMultiplier.toFixed(2)}
                        {isCapped ? '（已达道场稳态软顶 ×4.50）' : ''}
                      </p>
                      <p>同期秘境收益倍率：×{ascMult.toFixed(2)}</p>
                    </>
                  }
                  meta={
                    view.nextTier
                      ? `再渡 1 劫破劫升至【${view.nextTier.title} ×${view.nextTier.multiplier.toFixed(2)}】`
                      : '已登双界极境'
                  }
                />
                <span className="font-mono text-stone-400">秘境 ×{ascMult.toFixed(2)}</span>
              </div>
            ) : null}
            <h3 className="whitespace-nowrap font-display text-xl font-bold tracking-wider text-stone-100 sm:text-2xl">
              {view.tier.title}
            </h3>
            <p className="text-xs text-stone-400">「{view.tier.workstation}」</p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {gambleStreak === 0 ? (
              <button
                type="button"
                data-guide-id="guide-dojo-rest"
                disabled={view.quickLeft <= 0}
                onClick={onPushMoyu}
                className="btn-seal col-span-2 min-h-[38px] whitespace-nowrap px-3.5 py-2 text-xs sm:col-auto sm:h-[38px] sm:py-0"
              >
                {canGamble
                  ? `带薪摸鱼 · 可连押加码 (${view.quickLeft}/${view.quickLimit})`
                  : `带薪摸鱼 · 2小时 (${view.quickLeft}/${view.quickLimit})`}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onCashOutMoyu}
                  className="btn-jade btn-jade--gold min-h-[38px] whitespace-nowrap px-3 py-2 text-center text-xs leading-tight sm:h-[38px] sm:py-0"
                >
                  {gambleStreak === 2
                    ? sealsOpen
                      ? `稳收 ${r2MultLabel} (+2印)`
                      : `稳收 ${r2MultLabel}`
                    : showKarmaHints
                      ? '稳收 ×1.0 (-10劫)'
                      : '稳收 ×1.0'}
                </button>
                <button
                  type="button"
                  onClick={onPushMoyu}
                  className="btn-seal flex min-h-[38px] flex-col items-center justify-center px-2.5 py-1.5 text-center leading-tight sm:h-[38px] sm:flex-row sm:gap-1 sm:px-3 sm:py-0"
                >
                  {gambleStreak === 1 ? (
                    <>
                      <span className="whitespace-nowrap text-[11px] font-semibold sm:text-xs">再摸一轮 {r2MultLabel}</span>
                      <span className="whitespace-nowrap font-mono text-[10px] opacity-85">
                        {showKarmaHints ? '(+20劫)' : '(翻倍加码)'}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="whitespace-nowrap text-[11px] font-semibold sm:text-xs">
                        {sealsOpen ? `孤注 ${r3MultLabel}+淬灵印` : `孤注 ${r3MultLabel}+淬灵石`}
                      </span>
                      <span className="whitespace-nowrap font-mono text-[10px] opacity-85">(爆×0.45)</span>
                    </>
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onCollect}
              disabled={view.active && !view.canCollect}
              className={`btn-jade min-h-[38px] whitespace-nowrap px-3.5 py-2 text-xs sm:h-[38px] sm:py-0 ${view.canCollect ? 'btn-jade--gold' : ''} ${dailyAvailable ? '' : 'col-span-2 sm:col-auto'}`}
            >
              {!view.active
                ? '开启吐纳'
                : view.canCollect
                  ? `收取 · ${formatAccruedDuration(view.readyMinutes)}`
                  : `聚气 · ${formatCountdown(view.nextMs)}`}
            </button>
            {dailyAvailable ? (
              <button
                type="button"
                onClick={onClaimDaily}
                title={
                  sealsOpen
                    ? staminaFull
                      ? '当前体力已满，仍可立即免费领取每日寻访帖 ×1 与悟道印 +5（耗体后再领还可额外获 +20 体）'
                      : '领取每日免费体力 +20、寻访帖 ×1 与悟道印 +5'
                    : staminaFull
                      ? '当前体力已满，仍可立即免费领取每日寻访帖 ×1（耗体后再领还可额外获 +20 体）'
                      : '领取每日免费体力 +20 与寻访帖 ×1'
                }
                className="btn-jade btn-jade--gold min-h-[38px] whitespace-nowrap px-3 py-2 text-xs sm:h-[38px] sm:py-0"
              >
                {confirmFullDaily && staminaFull
                  ? '确认免费领帖×1'
                  : staminaFull
                    ? '免费领帖×1 (满体)'
                    : '免费领补给'}
              </button>
            ) : null}
          </div>
        </header>

        {/* 带薪摸鱼高潮回执横幅（突发需求评审会红警 vs 带薪渡劫大成金光特写） */}
        {gambleBanner ? (
          <div
            role="status"
            className={
              gambleBanner.kind === 'bust'
                ? 'reveal-up flex items-start justify-between gap-3 rounded-xl border border-rose-500/60 bg-gradient-to-r from-rose-950/75 via-rose-900/45 to-black/40 px-3.5 py-2.5 text-xs text-rose-100 shadow-[0_0_24px_rgba(225,29,72,0.28)]'
                : gambleBanner.kind === 'jackpot'
                  ? 'reveal-up flex items-start justify-between gap-3 rounded-xl border border-amber-400/65 bg-gradient-to-r from-amber-500/20 via-amber-900/35 to-black/35 px-3.5 py-2.5 text-xs text-amber-100 shadow-[0_0_24px_rgba(245,158,11,0.28)]'
                  : 'reveal-up flex items-start justify-between gap-3 rounded-xl border border-emerald-400/40 bg-emerald-950/35 px-3.5 py-2 text-xs text-emerald-100'
            }
          >
            <div className="min-w-0 flex-1 pr-1 leading-relaxed">
              <strong className="mr-1.5 font-display">
                {gambleBanner.kind === 'bust'
                  ? '🚨 突发需求评审会！'
                  : gambleBanner.kind === 'jackpot'
                    ? '✦ 带薪渡劫大成！'
                    : gambleBanner.kind === 'push'
                      ? '✦ 蓄势中'
                      : gambleBanner.kind === 'started'
                        ? '✦ 灵脉已启'
                        : gambleBanner.kind === 'collect'
                          ? '✓ 吐纳收取'
                          : canGamble
                            ? '✓ 见好就收'
                            : '✓ 带薪摸鱼'}
              </strong>
              <span>{gambleBanner.text.replace(/^(?:✦\s*)?摸鱼收获[：:]?\s*/, '')}</span>
            </div>
            <button
              type="button"
              onClick={() => setGambleBanner(null)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-white/10 hover:text-stone-100"
              aria-label="收起提示"
            >
              ×
            </button>
          </div>
        ) : null}

        {/* 每小时产率 + 当前蓄灵（全 7 项带小数结转严格守恒，统一小时制口径） */}
        <section className="grid gap-3 border-y border-white/[0.08] py-3 text-xs sm:grid-cols-2">
          <div className="space-y-1">
            <div className="text-[11px] text-muted-foreground">每小时吐纳（零碎时间收取零损耗）</div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-stone-400">
              <span>修为 <b className="text-stone-100">+{view.hourlyRates.xiuwei}</b></span>
              <span>灵石 <b className="text-stone-100">+{view.hourlyRates.gold}</b></span>
              <span>淬灵石 <b className="text-stone-100">+{view.hourlyRates.enhanceStones}</b></span>
              {progression.features.gearForge ? (
                <span>器胚碎片 <b className="text-stone-100">+{view.hourlyRates.fragments}</b></span>
              ) : null}
              <span className="text-amber-200/90">
                每 3 小时 +1 培元丹{sealsOpen && sealsAtCap > 0 ? ` · 满仓(${view.capHours}小时) +${sealsAtCap} 悟道印` : ''}
              </span>
            </div>
          </div>

          <div className="space-y-1 sm:border-l sm:border-white/[0.07] sm:pl-4">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>已蓄灵气</span>
              <span className="font-mono text-stone-200">
                {view.readyMinutes > 0
                  ? `${formatAccruedDuration(view.readyMinutes)} / ${view.capHours} 小时`
                  : `0 / ${view.capHours} 小时`}
                {progression.features.idleDojoCap24h ? ' · 辟谷扩容' : ''}
              </span>
            </div>
            {view.canCollect ? (
              <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-stone-200">
                <span>
                  {view.pendingYield.xiuwei > 0
                    ? `修为 +${view.pendingYield.xiuwei}`
                    : '修为 蓄势中（零损耗结转）'}
                </span>
                {view.pendingYield.expPills > 0 ? <span>丹 ×{view.pendingYield.expPills}</span> : null}
                <span>灵石 +{view.pendingYield.gold}</span>
                {view.pendingYield.enhanceStones > 0 ? <span>淬 +{view.pendingYield.enhanceStones}</span> : null}
                {progression.features.gearForge && view.pendingYield.fragments > 0 ? <span>器胚碎片 +{view.pendingYield.fragments}</span> : null}
                {view.pendingYield.daoSeals > 0 ? <span className="text-amber-200">悟道印 +{view.pendingYield.daoSeals}</span> : null}
              </div>
            ) : (
              <p className="font-mono text-[11px] text-stone-400">
                {view.active
                  ? `灵脉静默聚气中：满 1 分钟即可随手收取，离席关页照常按真实时间累积（满 ${view.capHours} 小时封顶）`
                  : `点击「开启吐纳」后，离席关页也会按真实时间自动聚气（上限 ${view.capHours} 小时）`}
              </p>
            )}
          </div>
        </section>

        {/* 摸鱼奇闻录（去重且不与上方绿条复读） */}
        {(() => {
          const uniqueNotes = Array.from(
            new Set(
              [...view.recentAnecdotes]
                .reverse()
                .map((line) => line.replace(/\s*[（(]修为\s*\+[^）)]*[）)]\s*$/, '').trim())
                .filter(Boolean),
            ),
          ).slice(0, 2);
          if (!uniqueNotes.length) return null;
          return (
            <div className="space-y-1 border-l-2 border-amber-400/35 pl-3 text-[11px] text-stone-300/90">
              {uniqueNotes.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          );
        })()}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5 text-xs text-stone-300">
          <span>
            当境培元丹库存 <b className="font-mono text-amber-200">{totalExpPills}</b> 颗
            <span className="ml-1.5 text-[11px] text-stone-400">（吐纳每 3 小时直产 1 颗 · 秘境同步掉落）</span>
          </span>
          <button type="button" onClick={onGear} className="text-[11px] text-amber-200/90 hover:text-amber-100">
            前往山海秘境获取更多 ›
          </button>
        </div>
      </article>

      {/* 2. 仅当历史存档留存旧版雾露灵草时才展示一键清仓炼丹卡，新玩家零拆迁公告噪音！ */}
      {hasLegacyHerbs ? (
        <section className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setAlchemyOpen((v) => !v)}
              className={`px-3 py-1.5 text-xs ${brewablePills > 0 && !alchemyOpen ? 'btn-jade btn-jade--gold' : 'btn-subtle'}`}
            >
              <span>{alchemyOpen ? '收起旧草清仓 ▲' : `✦ 旧灵草一键炼丹（可炼 ${brewablePills} 份）▼`}</span>
            </button>
          </div>
          <div className={alchemyOpen ? 'mt-3 lg:mt-0' : 'hidden lg:block'}>
            <section className="stage-surface stage-workbench">
              <AlchemyPanel player={player} setPlayer={setPlayer} pushNotice={pushNotice} onGear={onGear} />
            </section>
          </div>
        </section>
      ) : null}
    </div>
  );
}
