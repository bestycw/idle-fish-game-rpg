import {
  ascensionLootMultiplier,
  canClaimDaily,
  cashOutMoyuGamble,
  collectIdleDojo,
  consolidateLegacyResources,
  getCoreResourceSnapshot,
  getGameProgression,
  getIdleDojoView,
  pushMoyuGamble,
  quickIdleDojo,
  tryClaimDaily,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { InfoTip } from '@/components/game/InfoTip';
import { playSfx } from '@/lib/sfx';
import { AlchemyPanel } from './AlchemyPanel';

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
  onGear,
}: {
  player: PlayerState;
  setPlayer: Dispatch<SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
  onGear: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [alchemyOpen, setAlchemyOpen] = useState(false);
  const [gambleBanner, setGambleBanner] = useState<{ kind: 'bust' | 'jackpot' | 'cashout'; text: string } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const progression = getGameProgression(player);
  const view = getIdleDojoView(player, now);
  const snap = getCoreResourceSnapshot(player);
  const ascMult = ascensionLootMultiplier(player);
  const dailyAvailable = canClaimDaily(player);

  const onClaimDaily = () => {
    const res = tryClaimDaily(player);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const onCollect = () => {
    const res = collectIdleDojo(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const canGamble = progression.features.moyuGamble;
  const gambleStreak = canGamble ? (player.idleDojo?.gambleStreak ?? 0) : 0;

  const onPushMoyu = () => {
    const res = canGamble ? pushMoyuGamble(player, Date.now()) : quickIdleDojo(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      const isBust = 'bust' in res && Boolean(res.bust);
      playSfx(isBust ? 'crit' : 'win');
      if (isBust) {
        setGambleBanner({ kind: 'bust', text: res.message });
      } else if (res.message.includes('×3.0')) {
        setGambleBanner({ kind: 'jackpot', text: res.message });
      } else {
        setGambleBanner(null);
      }
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const onCashOutMoyu = () => {
    const res = cashOutMoyuGamble(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
      setGambleBanner({ kind: 'cashout', text: res.message });
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const onConsolidate = () => {
    const res = consolidateLegacyResources(player);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  return (
    <div className="space-y-5">
      {/* 1. 双界摸鱼台主卷宗（清爽留白，长说明收进浮窗） */}
      <article className="folio-frame reveal-up space-y-4 px-4 py-4 sm:px-6 sm:py-5">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-amber-300/85">
              <InfoTip
                label={`综合 ×${view.effectiveMultiplier.toFixed(2)}`}
                title="道场吐纳倍率"
                body={
                  <>
                    <p>破劫境界倍率：×{view.tier.multiplier.toFixed(2)}</p>
                    <p>
                      永久道心加成：×{view.daoHeartMultiplier.toFixed(2)}（已斩 {view.demonClears} 重心魔）
                    </p>
                    <p>同期秘境收益倍率：×{ascMult.toFixed(2)}</p>
                  </>
                }
                meta={
                  view.nextTier
                    ? `再渡 1 重破劫升至【${view.nextTier.title} ×${view.nextTier.multiplier.toFixed(2)}】`
                    : '已登双界极境'
                }
              />
              {view.demonClears > 0 ? (
                <span className="font-mono text-stone-400">道心 ×{view.daoHeartMultiplier.toFixed(2)}</span>
              ) : null}
              <span className="font-mono text-stone-400">秘境 ×{ascMult.toFixed(2)}</span>
            </div>
            <h3 className="font-display text-xl font-bold tracking-wider text-stone-100 sm:text-2xl">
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
                className="btn-seal col-span-2 whitespace-nowrap px-3.5 py-2 text-xs sm:col-auto"
              >
                带薪摸鱼 · 2时辰 ({view.quickLeft}/{view.quickLimit})
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onCashOutMoyu}
                  className="btn-jade btn-jade--gold whitespace-nowrap px-3.5 py-2 text-xs"
                >
                  {gambleStreak === 2 ? '稳收 ×1.8 (+2印)' : '稳收 ×1.0 (-10劫)'}
                </button>
                <button
                  type="button"
                  onClick={onPushMoyu}
                  className="btn-seal whitespace-nowrap px-3.5 py-2 text-xs"
                >
                  {gambleStreak === 1 ? '再摸一轮 ×1.8 (+20劫)' : '孤注一掷 ×3.0+奇珍 (爆跌×0.45)'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onCollect}
              disabled={view.active && view.readyHours <= 0}
              className={`btn-jade whitespace-nowrap px-3.5 py-2 text-xs ${dailyAvailable ? '' : 'col-span-2 sm:col-auto'}`}
            >
              {!view.active
                ? '开启吐纳'
                : view.readyHours > 0
                  ? `收取 ${view.readyHours} 时辰`
                  : `聚气 · ${formatCountdown(view.nextMs)}`}
            </button>
            {dailyAvailable ? (
              <button
                type="button"
                onClick={onClaimDaily}
                className="btn-jade whitespace-nowrap px-3 py-2 text-xs"
              >
                每日补给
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
                ? 'reveal-up flex items-start justify-between gap-2 rounded-xl border border-rose-500/60 bg-gradient-to-r from-rose-950/75 via-rose-900/45 to-black/40 px-3.5 py-2.5 text-xs text-rose-100 shadow-[0_0_24px_rgba(225,29,72,0.28)]'
                : gambleBanner.kind === 'jackpot'
                  ? 'reveal-up flex items-start justify-between gap-2 rounded-xl border border-amber-400/65 bg-gradient-to-r from-amber-500/20 via-amber-900/35 to-black/35 px-3.5 py-2.5 text-xs text-amber-100 shadow-[0_0_24px_rgba(245,158,11,0.28)]'
                  : 'reveal-up flex items-start justify-between gap-2 rounded-xl border border-emerald-400/40 bg-emerald-950/35 px-3.5 py-2 text-xs text-emerald-100'
            }
          >
            <div className="min-w-0 leading-relaxed">
              <strong className="mr-1.5 font-display">
                {gambleBanner.kind === 'bust'
                  ? '🚨 突发需求评审会！'
                  : gambleBanner.kind === 'jackpot'
                    ? '✦ 带薪渡劫大成！'
                    : '✓ 见好就收'}
              </strong>
              <span>{gambleBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setGambleBanner(null)}
              className="shrink-0 text-stone-400 hover:text-stone-100"
              aria-label="收起提示"
            >
              ×
            </button>
          </div>
        ) : null}

        {/* 每时辰产率 + 当前蓄灵（统一宣纸白数字 + 灰标签，彻底去除五色彩虹字） */}
        <section className="grid gap-3 border-y border-white/[0.08] py-3 text-xs sm:grid-cols-2">
          <div className="space-y-1">
            <div className="text-[11px] text-muted-foreground">每时辰吐纳</div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-stone-400">
              <span>修为 <b className="text-stone-100">+{view.hourlyYield.xiuwei}</b></span>
              <span>经验丹 <b className="text-stone-100">×{view.hourlyYield.expPills}</b></span>
              <span>灵石 <b className="text-stone-100">+{view.hourlyYield.gold}</b></span>
              <span>淬灵石 <b className="text-stone-100">+{view.hourlyYield.enhanceStones}</b></span>
              <span>碎片 <b className="text-stone-100">+{view.hourlyYield.fragments}</b></span>
              <span className="text-amber-200/90">2时辰 +1 印</span>
            </div>
          </div>

          <div className="space-y-1 sm:border-l sm:border-white/[0.07] sm:pl-4">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>已蓄灵气</span>
              <span className="font-mono text-stone-200">
                {view.readyHours}/{view.capHours} 时辰
                {progression.features.idleDojoCap24h ? ' · 辟谷扩容' : ''}
              </span>
            </div>
            {view.readyHours > 0 ? (
              <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-stone-200">
                <span>修为 +{view.pendingYield.xiuwei}</span>
                {view.pendingYield.expPills > 0 ? <span>丹 ×{view.pendingYield.expPills}</span> : null}
                <span>灵石 +{view.pendingYield.gold}</span>
                {view.pendingYield.enhanceStones > 0 ? <span>淬 +{view.pendingYield.enhanceStones}</span> : null}
                {view.pendingYield.fragments > 0 ? <span>碎 +{view.pendingYield.fragments}</span> : null}
                {view.pendingYield.daoSeals > 0 ? <span className="text-amber-200">印 +{view.pendingYield.daoSeals}</span> : null}
              </div>
            ) : (
              <p className="font-mono text-[11px] text-stone-400">
                {view.active
                  ? `离线挂机中：关闭网页也会按真实时间累积（满 ${view.capHours} 时辰封顶），下次上线一键收菜`
                  : `点击「开启吐纳」后，关闭游戏也会按真实时间自动累积灵气（上限 ${view.capHours} 时辰）`}
              </p>
            )}
          </div>
        </section>

        {/* 摸鱼奇闻录（网文风味保留，简洁 2 条） */}
        {view.recentAnecdotes.length > 0 ? (
          <div className="space-y-1 border-l-2 border-amber-400/35 pl-3 text-[11px] text-stone-300/90">
            {[...view.recentAnecdotes].reverse().slice(0, 2).map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        ) : null}
      </article>

      {/* 2. 折叠丹炉 + 历史旧材归并（已移除与顶栏完全重复的五大资材行，仅在有旧材时展示归并按钮） */}
      <section>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAlchemyOpen((v) => !v)}
            className="btn-subtle px-3 py-1.5 text-xs"
          >
            <span>{alchemyOpen ? '收起丹炉 ▲' : '丹炉炼制（秘境丹药）▼'}</span>
          </button>
          {snap.legacyClutterCount > 0 ? (
            <button
              type="button"
              onClick={onConsolidate}
              className="btn-jade btn-jade--gold shrink-0 px-3 py-1.5 text-xs"
            >
              ✦ 归并旧材 ({snap.legacyClutterCount})
            </button>
          ) : null}
        </div>
        {alchemyOpen ? (
          <div className="mt-3">
            <section className="stage-surface stage-workbench">
              <AlchemyPanel player={player} setPlayer={setPlayer} pushNotice={pushNotice} onGear={onGear} />
            </section>
          </div>
        ) : null}
      </section>
    </div>
  );
}
