import {
  DESTINY_DUOS,
  DESTINY_DUOS_PLUGIN,
  characterPower,
  compareRosterTemplates,
  getMountedSoulAspect,
  isPluginInstalled,
  partnerOverview,
  RARITY_LABELS,
  ROLE_LABELS,
  roleLabel,
  UNIT_TEMPLATES,
  type PlayerState,
  type Rarity,
  type Role,
} from '@moyu/game-core';
import { useMemo } from 'react';
import { rarityNameTone } from '@/lib/tones';
import { PartyReadinessStrip } from './PartyReadinessStrip';

export type PartnerRosterFilters = {
  owned: 'owned' | 'bench' | 'missing' | 'all';
  query: string;
  role: Role | 'all';
  rarity: Rarity | 'all';
};
export const DEFAULT_PARTNER_FILTERS: PartnerRosterFilters = {
  owned: 'owned',
  query: '',
  role: 'all',
  rarity: 'all',
};

export function PartnerRosterScreen({
  player,
  onOpen,
  onOpenFormation,
  onGoGacha,
  filters,
  setFilters,
}: {
  player: PlayerState;
  onOpen: (id: string) => void;
  onOpenFormation: () => void;
  onGoGacha?: () => void;
  filters: PartnerRosterFilters;
  setFilters: React.Dispatch<React.SetStateAction<PartnerRosterFilters>>;
}) {
  const summaries = useMemo(
    () => UNIT_TEMPLATES.map((template) => partnerOverview(player, template.id)!).filter(Boolean),
    [player],
  );
  const visible = useMemo(
    () =>
      summaries
        .filter((summary) => {
          if (filters.owned === 'owned' && !summary.owned) return false;
          if (filters.owned === 'bench' && (!summary.owned || summary.onField)) return false;
          if (filters.owned === 'missing' && summary.owned) return false;
          if (filters.role !== 'all' && summary.template.role !== filters.role) return false;
          if (filters.rarity !== 'all' && summary.template.rarity !== filters.rarity) return false;
          const query = filters.query.trim().toLocaleLowerCase();
          return (
            !query ||
            [
              summary.template.name,
              summary.skill.name,
              roleLabel(summary.template.role),
              ...summary.tools.map((tool) => tool.label),
            ].some((text) => text.toLocaleLowerCase().includes(query))
          );
        })
        .sort((a, b) => compareRosterTemplates(a.template, b.template, player)),
    [summaries, player, filters],
  );
  const owned = summaries.filter((summary) => summary.owned);
  const hasCustomFilter =
    filters.owned !== 'owned' ||
    filters.query !== '' ||
    filters.role !== 'all' ||
    filters.rarity !== 'all';

  const change = <K extends keyof PartnerRosterFilters>(key: K, value: PartnerRosterFilters[K]) =>
    setFilters((current) => ({ ...current, [key]: value }));

  return (
    <div className="partner-roster-screen space-y-5">
      {/* 极简页首 */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3">
        <div className="flex items-baseline gap-2.5">
          <h2 className="font-display text-xl font-bold text-amber-100">道友名录</h2>
          <span className="font-mono text-xs text-muted-foreground">
            {owned.length}/{UNIT_TEMPLATES.length} 已获 · 修为 {player.currencies.xiuwei}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenFormation}
            className="btn-jade px-3.5 py-1.5 text-xs"
          >
            ❖ 调整阵容
          </button>
          {onGoGacha ? (
            <button
              type="button"
              onClick={onGoGacha}
              className="btn-gilt px-4 py-1.5 text-xs"
            >
              寻访 · 唤醒法相
            </button>
          ) : null}
        </div>
      </header>

      {/* 出战主力 + 附体法相（无套娃外框） */}
      <PartyReadinessStrip player={player} onOpen={onOpen} compact />

      {/* 单行收拢筛选栏（把原来 4 层筛选条合并为清爽 1 行） */}
      <section className="space-y-3" aria-label="伙伴名录">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['owned', `已有 (${owned.length})`],
                ['bench', '休整'],
                ['missing', '未获'],
                ['all', '全部'],
              ] as const
            ).map(([key, label]) => (
              <button
                type="button"
                key={key}
                aria-pressed={filters.owned === key}
                onClick={() => change('owned', key)}
                className="btn-tablet px-2.5 py-1 text-xs"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="search"
              aria-label="搜索伙伴或手段"
              placeholder="搜姓名 / 技能…"
              value={filters.query}
              onChange={(event) => change('query', event.target.value)}
              className="w-36 rounded-md border border-border bg-black/30 px-2.5 py-1 text-xs text-foreground sm:w-44"
            />
            <select
              aria-label="筛选伙伴职能"
              value={filters.role}
              onChange={(event) => change('role', event.target.value as PartnerRosterFilters['role'])}
              className="rounded-md border border-border bg-black/30 px-2 py-1 text-xs text-foreground"
            >
              <option value="all">全部职能</option>
              {Object.entries(ROLE_LABELS).map(([role, label]) => (
                <option key={role} value={role}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="筛选品级"
              value={filters.rarity}
              onChange={(event) => change('rarity', event.target.value as PartnerRosterFilters['rarity'])}
              className="rounded-md border border-border bg-black/30 px-2 py-1 text-xs text-foreground"
            >
              <option value="all">全品级</option>
              {(['legendary', 'epic', 'rare', 'common'] as const).map((r) => (
                <option key={r} value={r}>
                  {RARITY_LABELS[r]}
                </option>
              ))}
            </select>
            {hasCustomFilter ? (
              <button
                type="button"
                onClick={() => setFilters({ ...DEFAULT_PARTNER_FILTERS })}
                className="text-amber-300 hover:underline"
              >
                重置
              </button>
            ) : null}
          </div>
        </div>

        {/* 极简三要素伙伴卡片：印章+名 / 职能·技能 / 战力+法相 */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((summary, idx) => {
            const mounted = getMountedSoulAspect(player, summary.template.id);
            const duo =
              mounted && isPluginInstalled(DESTINY_DUOS_PLUGIN.id)
                ? DESTINY_DUOS.find((d) => d.bodyId === summary.template.id && d.aspectId === mounted.def.id)
                : null;
            return (
              <button
                type="button"
                key={summary.template.id}
                data-guide-id={idx === 0 ? 'guide-char-first' : undefined}
                onClick={() => onOpen(summary.template.id)}
                aria-label={`查看${summary.template.name}详情`}
                className={`omen-card flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                  summary.owned
                    ? duo
                      ? 'border-rose-400/45 bg-gradient-to-r from-rose-950/30 to-[#122327]'
                      : 'border-white/10 bg-[#122327]/90 hover:border-amber-400/45'
                    : 'border-white/8 bg-black/20 opacity-65 hover:opacity-90'
                }`}
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-400/30 bg-[#162c31] font-display text-lg ${rarityNameTone(
                    summary.template.rarity,
                  )}`}
                >
                  {summary.template.name.slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <strong className={`truncate font-display text-sm ${summary.owned ? rarityNameTone(summary.template.rarity) : 'text-foreground'}`}>
                        {summary.template.name}
                      </strong>
                      {summary.onField ? (
                        <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-200">
                          出战
                        </span>
                      ) : null}
                    </div>
                    {duo ? (
                      <span className="seal-tag shrink-0 px-1.5 py-0.5 text-[10px]">
                        ◈ {duo.title}
                      </span>
                    ) : mounted ? (
                      <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                        {mounted.def.shortTitle}
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {roleLabel(summary.template.role)} · {summary.skill.name}
                  </p>

                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-mono text-muted-foreground">
                      {summary.owned
                        ? `Lv${summary.progress.level} · ★${summary.progress.star} · ${characterPower(player, summary.template.id)}`
                        : RARITY_LABELS[summary.template.rarity]}
                    </span>
                    <span className="text-amber-300/90">
                      {summary.canStarUp ? '可升星' : summary.training.ready ? '可训练' : '详情 →'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {!visible.length ? (
          <div className="py-10 text-center text-xs text-muted-foreground">
            没有符合条件的道友，
            <button
              type="button"
              className="ml-1 text-amber-300 underline"
              onClick={() => setFilters({ ...DEFAULT_PARTNER_FILTERS })}
            >
              重置筛选
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
