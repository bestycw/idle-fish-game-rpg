import { BookOpen, Compass, Home, Sparkles, Users } from 'lucide-react';

/**
 * 随四幕进度纯净揭幕的主导航（桌面支持数字快捷键直达）：
 * - 第一幕（初入仙途）：仙途 / 秘境 / 道友（3 栏极简开荒）
 * - 第二幕（辟府铸宝）：+ 洞府（4 栏）
 * - 第三/四幕（悟道编阵/万法归宗）：+ 道藏（完整 5 栏）
 */
const allTabs = [
  { id: 'home', label: '仙途', Icon: Sparkles },
  { id: 'trials', label: '秘境', Icon: Compass },
  { id: 'characters', label: '道友', Icon: Users },
  { id: 'workshop', label: '洞府', Icon: Home },
  { id: 'codex', label: '道藏', Icon: BookOpen },
] as const;

export type PrimaryNavTab = (typeof allTabs)[number]['id'];
export type NavTab = PrimaryNavTab | 'gacha' | 'bag';

export function BottomNav({
  active,
  onChange,
  unlockedTabs,
}: {
  active: NavTab;
  onChange: (tab: NavTab) => void;
  unlockedTabs?: Record<PrimaryNavTab, boolean>;
}) {
  const normalizedActive =
    active === 'gacha'
      ? 'characters'
      : active === 'bag'
        ? unlockedTabs?.workshop === false
          ? 'home'
          : 'workshop'
        : active;

  const visibleTabs = unlockedTabs
    ? allTabs.filter((t) => unlockedTabs[t.id])
    : allTabs;

  return (
    <nav className="console-nav" aria-label="主导航">
      {visibleTabs.map(({ id, label, Icon }, idx) => {
        const shortcut = String(idx + 1);
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            aria-current={normalizedActive === id ? 'page' : undefined}
            title={`${label}（快捷键 ${shortcut}）`}
            className="relative"
          >
            <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
            <span>{label}</span>
            <kbd className="pointer-events-none absolute right-1.5 top-1 hidden font-mono text-[9px] opacity-45 md:inline">
              {shortcut}
            </kbd>
          </button>
        );
      })}
    </nav>
  );
}
