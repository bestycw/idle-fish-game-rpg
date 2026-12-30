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
  const fateTokens = getItemCount(player, 'fate_token');
  const daoSeals = getDaoSealBalance(player);
  const staminaPct = Math.max(0, Math.min(100, Math.round((stamina.current / Math.max(1, stamina.max)) * 100)));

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
          体力 {stamina.current}/{stamina.max}
          {chapterLabel ? ` · ${progressDisplay(chapterLabel)}` : ''}
        </span>
        <span className="tabular-nums text-foreground/80">胜 {player.wins ?? 0}</span>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-nowrap items-center justify-between gap-2 md:gap-x-4', className)}>
      {/* 极简素雅资源条：收掉四色彩虹字，统一宣纸白数值 + 灰标签 */}
      <div className="flex min-w-0 flex-nowrap items-center gap-2.5 text-[11px] md:gap-4 md:text-xs">
        <div
          className="flex shrink-0 items-center gap-1 md:gap-2"
          title={`体力 ${stamina.current}/${stamina.max}`}
        >
          <Zap size={12} className="text-amber-300/80" aria-hidden="true" />
          <span className="hidden text-[11px] text-muted-foreground md:inline">体力</span>
          <div className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-white/10 md:block">
            <div
              className="h-full rounded-full bg-amber-300/80 transition-all"
              style={{ width: `${staminaPct}%` }}
            />
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">
            {stamina.current}<span className="hidden text-[11px] text-stone-400 sm:inline">/{stamina.max}</span>
          </span>
        </div>

        <span className="h-3 w-px bg-white/10" aria-hidden="true" />

        <div
          className="flex shrink-0 items-center gap-1"
          title={`${tItem('gold', preset)} ${player.gold}`}
        >
          <span className="text-[10px] text-stone-400 md:hidden">灵</span>
          <span className="hidden text-[11px] text-muted-foreground md:inline">{tItem('gold', preset)}</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">{player.gold}</span>
        </div>

        <span className="h-3 w-px bg-white/10" aria-hidden="true" />

        <div
          className="flex shrink-0 items-center gap-1"
          title={`命缘币 ${fateTokens}`}
        >
          <span className="text-[10px] text-stone-400 md:hidden">缘</span>
          <span className="hidden text-[11px] text-muted-foreground md:inline">命缘币</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">{fateTokens}</span>
        </div>

        <span className="h-3 w-px bg-white/10" aria-hidden="true" />

        <div
          className="flex shrink-0 items-center gap-1"
          title={`悟道印 ${daoSeals}（秘境灵枢 · 开局祈愿 · 道藏揭秘 · 宝库兑换通用）`}
        >
          <span className="text-[10px] text-stone-400 md:hidden">印</span>
          <span className="hidden text-[11px] text-muted-foreground md:inline">悟道印</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-stone-100">{daoSeals}</span>
        </div>

        <div className="hidden items-center gap-1.5 pl-1 lg:flex">
          <span className="h-3 w-px bg-white/10" aria-hidden="true" />
          <span className="pl-1.5 text-[11px] text-muted-foreground">战力</span>
          <span className="font-mono text-xs font-semibold tabular-nums text-amber-200">{deployedPower}</span>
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
