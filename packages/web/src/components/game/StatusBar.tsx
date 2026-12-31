import { Settings, Zap } from 'lucide-react';
import {
  deployedPartyPower,
  getDaoSealBalance,
  getItemCount,
  getStaminaView,
  resolveWorldPreset,
  tItem,
  type PlayerState,
} from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { progressDisplay } from '@/lib/progressDisplay';
import { ResourceArt } from './ItemArt';

type StatusBarProps = {
  player: PlayerState;
  adventure?: boolean;
  chapterLabel?: string;
  className?: string;
  /** 战斗/战前：单行体力 + 章节，省高度 */
  compact?: boolean;
  /** 顶栏系统入口（老板键 / 设置） */
  onBossKey?: () => void;
  onMail?: () => void;
  onSettings?: () => void;
};

export function StatusBar({
  player,
  adventure,
  chapterLabel,
  className,
  compact,
  onBossKey,
  onMail,
  onSettings,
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

  const deployedPower = deployedPartyPower(player);
  const xiuwei = player.currencies.xiuwei ?? 0;
  const fateTokens = getItemCount(player, 'fate_token');
  const daoSeals = getDaoSealBalance(player);
  const staminaPct = Math.max(0, Math.min(100, Math.round((stamina.current / Math.max(1, stamina.max)) * 100)));
  const fmtMobile = (n: number) =>
    n >= 10000 ? `${(n / 10000).toFixed(1).replace(/\.0$/, '')}万` : String(n);

  if (compact) {
    return (
      <div
        className={cn(
          'flex items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground',
          className,
        )}
      >
        <span className="tabular-nums">
          战力 {deployedPower}
          <span className="text-border"> · </span>
          修为 {xiuwei}
          <span className="text-border"> · </span>
          体力 {stamina.current}/{stamina.max}
          {chapterLabel ? ` · ${progressDisplay(chapterLabel)}` : ''}
        </span>
        <span className="tabular-nums text-foreground/80">胜 {player.wins ?? 0}</span>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-nowrap items-center justify-between gap-2 md:gap-x-4', className)}>
      {/* 极简素雅资源条：战力与修为置顶前置，桌面全显、手机聚焦「战力·修为·体力·灵石」零溢出 */}
      <div className="flex min-w-0 flex-nowrap items-center gap-1.5 text-[11px] sm:gap-2.5 md:gap-3.5 md:text-xs">
        <span className="mr-0.5 h-3 w-px shrink-0 bg-white/12 md:hidden" aria-hidden="true" />
        <div
          className="flex shrink-0 items-center gap-1"
          title={`出战战力 ${deployedPower}`}
        >
          <span className="text-[10px] text-amber-300/75 md:hidden">战</span>
          <span className="hidden text-[11px] text-muted-foreground md:inline">战力</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-amber-200 md:hidden">
            {fmtMobile(deployedPower)}
          </span>
          <span className="hidden font-mono text-xs font-semibold tabular-nums text-amber-200 md:inline">
            {deployedPower}
          </span>
        </div>

        <span className="h-3 w-px shrink-0 bg-white/10" aria-hidden="true" />

        <div
          className="flex shrink-0 items-center gap-1"
          title={`修为 ${xiuwei}（用于仙途与道友修炼破境）`}
        >
          <span className="text-[10px] text-stone-400 md:hidden">修</span>
          <span className="hidden text-[11px] text-muted-foreground md:inline">修为</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100 md:hidden">
            {fmtMobile(xiuwei)}
          </span>
          <span className="hidden font-mono text-xs font-semibold tabular-nums text-stone-100 md:inline">
            {xiuwei}
          </span>
        </div>

        <span className="h-3 w-px shrink-0 bg-white/10" aria-hidden="true" />

        <div
          className="flex shrink-0 items-center gap-1 md:gap-1.5"
          title={`体力 ${stamina.current}/${stamina.max}`}
        >
          <Zap size={12} className="text-amber-300/80" aria-hidden="true" />
          <span className="hidden text-[11px] text-muted-foreground md:inline">体力</span>
          <div className="hidden h-1.5 w-11 overflow-hidden rounded-full bg-white/10 lg:block">
            <div
              className="h-full rounded-full bg-amber-300/80 transition-all"
              style={{ width: `${staminaPct}%` }}
            />
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">
            {stamina.current}<span className="hidden text-[11px] text-stone-400 sm:inline">/{stamina.max}</span>
          </span>
        </div>

        <span className="h-3 w-px shrink-0 bg-white/10" aria-hidden="true" />

        <div
          className="flex shrink-0 items-center gap-1"
          title={`${tItem('gold', preset)} ${player.gold}`}
        >
          <span className="text-[10px] text-stone-400 md:hidden">灵</span>
          <span className="hidden text-[11px] text-muted-foreground md:inline">{tItem('gold', preset)}</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100 md:hidden">
            {fmtMobile(player.gold)}
          </span>
          <span className="hidden font-mono text-xs font-semibold tabular-nums text-stone-100 md:inline">
            {player.gold}
          </span>
        </div>

        <div className="hidden shrink-0 items-center gap-1.5 lg:flex" title={`命缘币 ${fateTokens}`}>
          <span className="h-3 w-px bg-white/10" aria-hidden="true" />
          <span className="pl-1 text-[11px] text-muted-foreground">命缘币</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">{fateTokens}</span>
        </div>

        <div
          className="hidden shrink-0 items-center gap-1.5 lg:flex"
          title={`悟道印 ${daoSeals}（秘境灵枢 · 开局祈愿 · 道藏揭秘 · 宝库兑换通用）`}
        >
          <span className="h-3 w-px bg-white/10" aria-hidden="true" />
          <span className="pl-1 text-[11px] text-muted-foreground">悟道印</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">{daoSeals}</span>
        </div>
      </div>

      {/* 右侧无框轻量工具图标 */}
      <div className="flex shrink-0 items-center gap-1 text-[11px] md:gap-2">
        {chapterLabel ? (
          <span className="hidden pr-1 text-muted-foreground/80 xl:inline">{progressDisplay(chapterLabel)}</span>
        ) : null}
        {onBossKey ? (
          <button
            type="button"
            onClick={onBossKey}
            title="摸鱼老板键（快捷键 Alt+B）"
            className="hidden rounded-md px-2 py-1 text-muted-foreground transition hover:bg-white/6 hover:text-amber-200 md:inline-flex md:items-center"
          >
            伪装 <kbd className="ml-1 font-mono text-[9px] opacity-60">Alt+B</kbd>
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition hover:bg-white/6 hover:text-amber-200 md:h-auto md:w-auto md:gap-1 md:px-2 md:py-1"
          >
            <Settings size={15} strokeWidth={1.7} aria-hidden="true" />
            <span className="hidden md:inline">设置</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
