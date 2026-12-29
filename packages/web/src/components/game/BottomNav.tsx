import { BookOpen, Compass, Home, Users } from 'lucide-react';

/**
 * 4 大核心主导航（桌面支持 1/2/3/4 快捷键直达）：
 * - 1 秘境：短局秘境行 / 猎装本 / 修炼塔 / 主线征途
 * - 2 道友：阵容法相指挥台 / 名录 / 寻访
 * - 3 洞府：坊市货栈 / 强化锻造 / 炼丹 / 洗练
 * - 4 道藏：三才共鸣星盘 / 72 名宿图鉴 / 构筑码
 */
const tabs = [
  { id: 'trials', label: '秘境', shortcut: '1', Icon: Compass },
  { id: 'characters', label: '道友', shortcut: '2', Icon: Users },
  { id: 'workshop', label: '洞府', shortcut: '3', Icon: Home },
  { id: 'codex', label: '道藏', shortcut: '4', Icon: BookOpen },
] as const;

export type NavTab = (typeof tabs)[number]['id'] | 'gacha' | 'bag';

export function BottomNav({ active, onChange }: { active: NavTab; onChange: (tab: NavTab) => void }) {
  const normalizedActive =
    active === 'gacha'
      ? 'characters'
      : active === 'bag'
        ? 'workshop'
        : active;

  return (
    <nav className="console-nav" aria-label="主导航">
      {tabs.map(({ id, label, shortcut, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-current={normalizedActive === id ? 'page' : undefined}
          title={`${label}（快捷键 ${shortcut}）`}
          className="relative"
        >
          <Icon size={21} strokeWidth={1.6} aria-hidden="true" />
          <span>{label}</span>
          <kbd className="pointer-events-none absolute right-1.5 top-1 hidden font-mono text-[9px] opacity-45 md:inline">
            {shortcut}
          </kbd>
        </button>
      ))}
    </nav>
  );
}
