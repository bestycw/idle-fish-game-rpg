import { Backpack } from 'lucide-react';
import { cn } from '@/lib/utils';

type GameShellProps = {
  brand?: string;
  subtitle?: string;
  /** 玩家道号（替代顶栏静态游戏名，手机/桌面统一作为角色身份入口） */
  playerName?: string;
  /** 玩家当前境界（含层数，如「炼气1层」「筑基圆满」） */
  playerRealm?: string;
  /** 玩家主角当前等级（与境界并列展示于顶栏身份副行） */
  playerLevel?: number;
  /** 是否处于压境夯基状态（超出当前大境最低破境等级仍继续升级） */
  pressingRealm?: boolean;
  /** 点击玩家道号入口（默认打开主角详情） */
  onOpenProfile?: () => void;
  status?: React.ReactNode;
  /** 手机端顶栏第二行（全量核心资源带，桌面端隐藏） */
  subStatus?: React.ReactNode;
  notice?: string | null;
  /** 关闭居中提示（遮罩/卡片点击） */
  onDismissNotice?: () => void;
  /** 底栏导航等；战斗页可隐藏 */
  dock?: React.ReactNode;
  /** 全局常驻新手引路条（位于顶栏之下、主舞台之上） */
  guideBar?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** 战斗等需要更宽主舞台 */
  layout?: 'home' | 'focus';
  /** 角色详情等：隐藏大标题，省出一屏高度 */
  hideBrand?: boolean;
  /** 主内容区整页滚动（Hub/召唤等）；战斗/战前由页内分区滚 */
  scrollMain?: boolean;
  onBag?: () => void;
  pageName?: string;
};

/**
 * 自适应壳：
 * - 窄屏：单列舞台 + 底栏（偏 A）
 * - 宽屏：加大内容区，由页面内部自行双栏（偏 C）
 * - focus：锁死视口高度，交由页内分区滚动
 */
export function GameShell({
  brand = '摸鱼修仙',
  subtitle,
  playerName,
  playerRealm,
  playerLevel,
  pressingRealm = false,
  onOpenProfile,
  status,
  subStatus,
  notice,
  onDismissNotice,
  dock,
  guideBar,
  children,
  className,
  layout: _layout = 'home',
  hideBrand = false,
  scrollMain = false,
  onBag,
  pageName,
}: GameShellProps) {
  const showHeader = !hideBrand || Boolean(status);
  const displayName = playerName?.trim() || '云行者';
  const sealGlyph = displayName.slice(0, 1) || '仙';
  const fallbackSub = subtitle ?? brand;
  const profileTooltip = onOpenProfile
    ? `查看主角【${displayName}】详情${playerRealm || playerLevel != null ? `（${[playerRealm, playerLevel != null ? `Lv.${playerLevel}` : null].filter(Boolean).join(' · ')}）` : ''}`
    : displayName;

  return (
    <div className="game-stage-shell">
      <div
        className={cn(
          'game-stage-frame',
          className,
        )}
      >
        {showHeader || onBag ? (
          <header
            className={cn(
              'game-stage-topbar',
            )}
          >
            <div className="game-stage-topbar-row">
              {!hideBrand ? (
                <button
                  type="button"
                  onClick={onOpenProfile}
                  title={profileTooltip}
                  className="game-stage-brand group flex items-center text-left transition hover:brightness-110"
                >
                  <span className="game-stage-seal shrink-0" aria-hidden="true">{sealGlyph}</span>
                  <div className="min-w-0 leading-tight">
                    <div className="max-w-[136px] truncate font-display text-xs font-bold tracking-wide text-amber-100 md:max-w-[152px] md:text-base">
                      {displayName}
                    </div>
                    <div className="mt-0.5 max-w-[148px] truncate font-mono text-[10px] leading-tight text-stone-400 md:max-w-[168px] md:text-[11px]">
                      {playerRealm || playerLevel != null ? (
                        <>
                          {playerRealm ? (
                            <span className="font-sans text-stone-300/85">{playerRealm}</span>
                          ) : null}
                          {playerRealm && playerLevel != null ? (
                            <span className="mx-1 text-stone-600">·</span>
                          ) : null}
                          {playerLevel != null ? (
                            <span className="text-amber-200/85">Lv.{playerLevel}</span>
                          ) : null}
                          {pressingRealm ? (
                            <span
                              title="压境夯基中 · 破境后保留当前等级并凝结永久道基底蕴"
                              className="ml-1 inline-flex h-[14px] w-[14px] items-center justify-center rounded-[3px] border border-amber-400/55 bg-amber-400/15 align-middle font-serif text-[9px] font-bold leading-none text-amber-200"
                            >
                              夯
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="font-sans">{fallbackSub}</span>
                      )}
                    </div>
                  </div>
                </button>
              ) : null}
              {status ? (
                <div className="game-stage-resources">
                  {status}
                </div>
              ) : null}
              {onBag ? (
                <button
                  type="button"
                  className="game-stage-bag inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1 md:min-h-0 md:min-w-0"
                  onClick={onBag}
                  aria-label="打开行囊"
                  title="行囊"
                >
                  <Backpack size={16} strokeWidth={1.8} aria-hidden="true" />
                  <span className="hidden md:inline">行囊</span>
                </button>
              ) : null}
            </div>
            {subStatus ? (
              <div className="game-stage-topbar-sub md:hidden">
                {subStatus}
              </div>
            ) : null}
          </header>
        ) : null}

        <div className={cn('game-stage-body', !dock && 'game-stage-body--focus')}>
        {dock ? <aside className="game-stage-navigation">{dock}<p className="game-stage-world">双界独行<br /><b>修行在异界</b></p></aside> : null}
        <div className="game-stage-workspace">
        {guideBar}
        {notice ? (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed inset-x-3 top-[calc(env(safe-area-inset-top,0px)+82px)] z-40 flex justify-center md:inset-x-auto md:left-1/2 md:top-[56px] md:w-auto md:max-w-[420px] md:-translate-x-1/2 md:justify-center"
          >
            <div className="game-notice-pop pointer-events-none flex w-full max-w-[400px] items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-[#0e1f26]/95 px-3 py-1.5 text-left shadow-[0_8px_24px_rgba(0,0,0,0.52)] backdrop-blur-md">
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
                <p className="line-clamp-2 min-w-0 flex-1 text-xs leading-snug text-amber-50/95">{notice}</p>
              </div>
              <button
                type="button"
                aria-label="关闭提示"
                onClick={() => onDismissNotice?.()}
                className="pointer-events-auto flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-sm text-stone-300 transition hover:bg-white/10 hover:text-white"
              >
                ×
              </button>
            </div>
          </div>
        ) : null}
        <main
          key={pageName}
          className={cn(
            'game-stage-main min-h-0 flex-1',
            scrollMain
              ? 'app-main-scroll overflow-y-auto'
              : 'flex flex-col overflow-hidden',
          )}
        >
          {children}
        </main>
        </div>
        </div>
      </div>
    </div>
  );
}
