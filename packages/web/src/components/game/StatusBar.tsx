import { Settings } from 'lucide-react';
import {
  displayPartyPower,
  formatPower,
  getDaoSealBalance,
  getGameProgression,
  getItemCount,
  getStaminaView,
  resolveWorldPreset,
  tItem,
  worldView,
  type PlayerState,
} from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { progressDisplay } from '@/lib/progressDisplay';
import { ResourceSymbol } from './DaoSymbols';
import { ResourceArt } from './ItemArt';

type StatusBarProps = {
  player: PlayerState;
  adventure?: boolean;
  chapterLabel?: string;
  className?: string;
  /** 战斗/战前：单行体力 + 章节，省高度 */
  compact?: boolean;
  /** 顶栏系统入口（老板键 / 设置 / 破劫飞升） */
  onBossKey?: () => void;
  onMail?: () => void;
  onSettings?: () => void;
  onOpenAscension?: () => void;
};

function fmtCompact(n: number): string {
  return n >= 10000 ? `${(n / 10000).toFixed(1).replace(/\.0$/, '')}万` : String(n);
}

/** 手机端顶栏第二行极简资源带：渐进揭示（未解锁且为 0 的高阶通货不在首屏添噪） */
export function MobileResourceStrip({ player }: { player: PlayerState }) {
  const stamina = getStaminaView(player);
  const preset = resolveWorldPreset(player);
  const progression = getGameProgression(player);
  const xiuwei = player.currencies.xiuwei ?? 0;
  const tickets = getItemCount(player, 'ticket');
  const fateProgress = Math.max(0, Math.floor(player.currencies?.fateToken ?? 0)) % 100;
  const daoSeals = getDaoSealBalance(player);
  const showTickets = tickets > 0 || fateProgress > 0 || progression.features.gacha;
  const showSeals =
    progression.features.expeditionTalents ||
    progression.features.expeditionPrayer ||
    progression.tabs.codex;

  return (
    <div
      className="flex items-center justify-around gap-1 text-[10px]"
      aria-label="核心资源总览"
    >
      <div className="flex shrink-0 items-center gap-0.5" title={`修为 ${xiuwei}`}>
        <ResourceSymbol kind="xiuwei" size={11} className="text-stone-400" />
        <span className="text-stone-400">修为</span>
        <span className="font-mono text-[11px] font-semibold tabular-nums text-stone-100">
          {fmtCompact(xiuwei)}
        </span>
      </div>

      <span className="h-2.5 w-px shrink-0 bg-white/10" aria-hidden="true" />

      <div className="flex shrink-0 items-center gap-0.5" title={`体力 ${stamina.current}/${stamina.max}`}>
        <ResourceSymbol kind="stamina" size={11} className="text-amber-300/80" />
        <span className="text-stone-400">体力</span>
        <span className="font-mono text-[11px] font-semibold tabular-nums text-stone-100">
          {stamina.current}
        </span>
      </div>

      <span className="h-2.5 w-px shrink-0 bg-white/10" aria-hidden="true" />

      <div className="flex shrink-0 items-center gap-0.5" title={`${tItem('gold', preset)} ${player.gold}`}>
        <ResourceSymbol kind="gold" size={11} className="text-stone-400" />
        <span className="text-stone-400">{tItem('gold', preset)}</span>
        <span className="font-mono text-[11px] font-semibold tabular-nums text-stone-100">
          {fmtCompact(player.gold)}
        </span>
      </div>

      {showTickets ? (
        <>
          <span className="h-2.5 w-px shrink-0 bg-white/10" aria-hidden="true" />
          <div className="flex shrink-0 items-center gap-0.5" title={`寻访帖 ${tickets}（寻访缘分 ${fateProgress}/100，满100自动凝1帖）`}>
            <ResourceArt itemId="ticket" preset={preset} className="h-3 w-3 shrink-0" />
            <span className="text-stone-400">寻访帖</span>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-stone-100">
              {tickets}
            </span>
          </div>
        </>
      ) : null}

      {showSeals ? (
        <>
          <span className="h-2.5 w-px shrink-0 bg-white/10" aria-hidden="true" />
          <div
            className="flex shrink-0 items-center gap-0.5"
            title={`悟道印 ${daoSeals}（灵枢天赋 · 祈愿 · 道藏揭秘 · 宝库兑换）`}
          >
            <ResourceSymbol kind="daoSeal" size={11} className="text-stone-400" />
            <span className="text-stone-400">悟道</span>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-stone-100">
              {fmtCompact(daoSeals)}
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function StatusBar({
  player,
  adventure,
  chapterLabel,
  className,
  compact,
  onBossKey,
  onMail,
  onSettings,
  onOpenAscension,
}: StatusBarProps) {
  const stamina = getStaminaView(player);
  const preset = resolveWorldPreset(player);

  if (adventure) {
    return (
      <div className="pass-wallet">
        <span aria-label={`${tItem('gold', preset)} ${player.gold}`}>
          <ResourceArt itemId="gold" preset={preset} fallback={tItem('gold', preset)} />
          {player.gold}
        </span>
        <span>修为 {player.currencies.xiuwei ?? 0}</span>
      </div>
    );
  }

  const progression = getGameProgression(player);
  const deployedPower = displayPartyPower(player);
  const powerText = formatPower(deployedPower);
  const xiuwei = player.currencies.xiuwei ?? 0;
  const tickets = getItemCount(player, 'ticket');
  const fateProgress = Math.max(0, Math.floor(player.currencies?.fateToken ?? 0)) % 100;
  const daoSeals = getDaoSealBalance(player);
  const showTickets = tickets > 0 || fateProgress > 0 || progression.features.gacha;
  const showSeals =
    progression.features.expeditionTalents ||
    progression.features.expeditionPrayer ||
    progression.tabs.codex;
  const showAscensionProgress = progression.features.ascension;
  const clearedRegions = worldView(player).clearedRegions.length;
  const staminaPct = Math.max(0, Math.min(100, Math.round((stamina.current / Math.max(1, stamina.max)) * 100)));

  if (compact) {
    return (
      <div
        className={cn(
          'flex items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground',
          className,
        )}
      >
        <span className="truncate tabular-nums">
          战力 {powerText}
          <span className="text-border"> · </span>
          修为 {fmtCompact(xiuwei)}
          <span className="text-border"> · </span>
          体力 {stamina.current}/{stamina.max}
          {chapterLabel ? <span className="hidden sm:inline"> · {progressDisplay(chapterLabel)}</span> : null}
        </span>
        <span className="hidden shrink-0 tabular-nums text-foreground/80 sm:inline">胜 {player.wins ?? 0}</span>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-nowrap items-center justify-end gap-2 md:justify-between md:gap-x-4', className)}>
      {/* 手机端第一行右侧仅显「战力」，五大资源落在顶栏第二行；桌面/平板单行全显六项核心数值 */}
      <div className="flex min-w-0 flex-nowrap items-center gap-2 text-[11px] md:gap-3 lg:gap-3.5 md:text-xs">
        <div
          className="flex shrink-0 items-center gap-1"
          title={`出战仙道战力 ${deployedPower.toLocaleString('en-US')}`}
        >
          <ResourceSymbol kind="power" size={13} className="text-amber-300/85" />
          <span className="text-[10px] text-amber-300/80 md:text-[11px] md:text-muted-foreground">战力</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-amber-200">
            {powerText}
          </span>
        </div>

        <span className="hidden h-3 w-px shrink-0 bg-white/10 md:inline-block" aria-hidden="true" />

        <div
          className="hidden shrink-0 items-center gap-1 md:flex"
          title={`修为 ${xiuwei}（用于仙途与道友修炼破境）`}
        >
          <ResourceSymbol kind="xiuwei" size={13} className="text-stone-400" />
          <span className="text-[11px] text-muted-foreground">修为</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">
            {xiuwei}
          </span>
        </div>

        <span className="hidden h-3 w-px shrink-0 bg-white/10 md:inline-block" aria-hidden="true" />

        <div
          className="hidden shrink-0 items-center gap-1.5 md:flex"
          title={`体力 ${stamina.current}/${stamina.max}`}
        >
          <ResourceSymbol kind="stamina" size={13} className="text-amber-300/80" />
          <span className="text-[11px] text-muted-foreground">体力</span>
          <div className="hidden h-1.5 w-11 overflow-hidden rounded-full bg-white/10 lg:block">
            <div
              className="h-full rounded-full bg-amber-300/80 transition-all"
              style={{ width: `${staminaPct}%` }}
            />
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">
            {stamina.current}<span className="text-[11px] text-stone-400">/{stamina.max}</span>
          </span>
        </div>

        <span className="hidden h-3 w-px shrink-0 bg-white/10 md:inline-block" aria-hidden="true" />

        <div
          className="hidden shrink-0 items-center gap-1 md:flex"
          title={`${tItem('gold', preset)} ${player.gold}`}
        >
          <ResourceSymbol kind="gold" size={13} className="text-stone-400" />
          <span className="text-[11px] text-muted-foreground">{tItem('gold', preset)}</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">
            {player.gold}
          </span>
        </div>

        {showTickets ? (
          <div
            className="hidden shrink-0 items-center gap-1 md:flex"
            title={`寻访帖 ${tickets}（寻访缘分 ${fateProgress}/100，满100自动凝1帖）`}
          >
            <span className="mr-1 h-3 w-px shrink-0 bg-white/10" aria-hidden="true" />
            <ResourceArt itemId="ticket" preset={preset} className="h-3.5 w-3.5 shrink-0" />
            <span className="text-[11px] text-muted-foreground">
              寻访<span className="hidden lg:inline">帖</span>
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">{tickets}</span>
          </div>
        ) : null}

        {showSeals ? (
          <div
            className="hidden shrink-0 items-center gap-1 md:flex"
            title={`悟道印 ${daoSeals}（秘境灵枢 · 开局祈愿 · 道藏揭秘 · 宝库兑换通用）`}
          >
            <span className="mr-1 h-3 w-px shrink-0 bg-white/10" aria-hidden="true" />
            <ResourceSymbol kind="daoSeal" size={13} className="text-stone-400" />
            <span className="text-[11px] text-muted-foreground">
              悟道<span className="hidden lg:inline">印</span>
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">{daoSeals}</span>
          </div>
        ) : null}
      </div>

      {/* 右侧无框轻量工具图标（移动端放大热区至 40×40px 防误触） */}
      <div className="flex shrink-0 items-center gap-1.5 text-[11px] md:gap-2">
        {showAscensionProgress ? (
          onOpenAscension ? (
            <button
              type="button"
              onClick={onOpenAscension}
              className="hidden cursor-pointer rounded-md px-2 py-1 text-muted-foreground/85 transition hover:bg-white/6 hover:text-amber-200 xl:inline-flex"
              title="点击前往「秘境 · 破劫飞升」"
            >
              破劫 · 已渡 {clearedRegions}/10 重
            </button>
          ) : (
            <span
              className="hidden pr-1 text-muted-foreground/80 xl:inline"
              title="破劫飞升十重进度（通关秘境·破劫飞升推进）"
            >
              破劫 · 已渡 {clearedRegions}/10 重
            </span>
          )
        ) : null}
        {onBossKey ? (
          <button
            type="button"
            onClick={onBossKey}
            aria-label="摸鱼老板键伪装"
            title="摸鱼老板键（快捷键 Alt+B / Option+B）"
            className="inline-flex min-h-[40px] min-w-[44px] items-center justify-center rounded-md px-2.5 py-1 text-muted-foreground transition hover:bg-white/6 hover:text-amber-200 md:min-h-[34px] md:min-w-0 md:px-2.5"
          >
            <span className="text-xs md:text-[11px]">伪装</span>
            <kbd className="ml-1 hidden font-mono text-[9px] opacity-60 md:inline">Alt+B</kbd>
          </button>
        ) : null}
        {onMail ? (
          <button
            type="button"
            onClick={onMail}
            className="hidden rounded-md px-2 py-1 text-muted-foreground transition hover:bg-white/6 hover:text-foreground md:inline-flex"
          >
            邮件
          </button>
        ) : null}
        {onSettings ? (
          <button
            type="button"
            onClick={onSettings}
            aria-label="系统设置"
            title="设置"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md text-muted-foreground transition hover:bg-white/6 hover:text-amber-200 md:min-h-[34px] md:min-w-0 md:gap-1 md:px-2.5 md:py-1"
          >
            <Settings size={16} strokeWidth={1.7} aria-hidden="true" />
            <span className="hidden md:inline">设置</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
