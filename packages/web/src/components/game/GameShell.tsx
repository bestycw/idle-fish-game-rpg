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
  const displayName = playerName?.trim() || '散修';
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
                  className="game-stage-bag inline-flex shrink-0 items-center justify-center gap-1"
                  onClick={onBag}
                  aria-label="打开行囊"
                  title="行囊"
                >
                  <Backpack size={15} strokeWidth={1.8} aria-hidden="true" />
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

      {notice ? (
        <div className="pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[42] flex justify-center md:inset-x-auto md:bottom-5 md:right-5 md:justify-end">
          <button
            type="button"
            aria-live="polite"
            aria-label="关闭提示"
            onClick={() => onDismissNotice?.()}
            className="pointer-events-auto max-w-md"
          >
            <div
              role="status"
              className="game-notice-pop flex cursor-pointer items-center gap-2.5 rounded-full border border-amber-400/50 bg-[#12262c]/95 px-4 py-2 text-left shadow-[0_12px_32px_rgba(0,0,0,0.6)] backdrop-blur-md"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
              <p className="line-clamp-2 text-xs leading-snug text-amber-50/95">{notice}</p>
              <span className="ml-1 shrink-0 text-[11px] text-stone-400" aria-hidden="true">×</span>
            </div>
          </button>
        </div>
      ) : null}

    </div>
  );
}
