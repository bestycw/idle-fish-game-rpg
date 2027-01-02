import {
  DESTINY_DUOS,
  DESTINY_DUOS_PLUGIN,
  displayCharacterPower,
  formatPower,
  compareRosterTemplates,
  getGameProgression,
  getMountedSoulAspect,
  isCoreBodyId,
  isPluginInstalled,
  normalizeFormation,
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
import { RoleSymbol } from '@/components/game/DaoSymbols';
import { InkPortrait } from '@/components/game/InkArt';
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
    () =>
      UNIT_TEMPLATES.filter((t) => isCoreBodyId(t.id) || Boolean(player.roster[t.id]?.owned))
        .map((template) => partnerOverview(player, template.id)!)
        .filter(Boolean),
    [player],
  );
  const availableRarities = useMemo(
    () =>
      (['legendary', 'epic', 'rare', 'common'] as const).filter((r) =>
        r === 'common'
          ? summaries.some((s) => s.template.rarity === r && !s.template.isHero)
          : summaries.some((s) => s.template.rarity === r),
      ),
    [summaries],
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
  const progression = getGameProgression(player);
  const owned = summaries.filter((summary) => summary.owned);
  const deployedCount = Object.keys(normalizeFormation(player.formation)).length;
  const availableGachaPulls = player.currencies?.ticket ?? 0;
  const hasCustomFilter =
    filters.owned !== 'owned' ||
    filters.query !== '' ||
    filters.role !== 'all' ||
    filters.rarity !== 'all';

  const change = <K extends keyof PartnerRosterFilters>(key: K, value: PartnerRosterFilters[K]) =>
    setFilters((current) => ({ ...current, [key]: value }));

  return (
    <div className="partner-roster-screen space-y-5">
      {/* 极简页首（单一寻访主钮，消除双按钮叠放） */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="font-display text-xl font-bold text-amber-100">道友名录</h2>
          <span className="font-mono text-xs text-muted-foreground">
            {owned.length}/{summaries.length} 已获 · 阵位 {deployedCount}/5
            {deployedCount < 5 && availableGachaPulls >= 1 && progression.features.gacha
              ? ' · 阵未满必出新名宿'
              : ` · 修为 ${player.currencies.xiuwei}`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenFormation}
            className="btn-jade min-h-[36px] px-3.5 py-1.5 text-xs"
          >
            ❖ 九宫阵盘
          </button>
          {onGoGacha && progression.features.gacha ? (
            <button
              type="button"
              onClick={onGoGacha}
              className={
                availableGachaPulls >= 1
                  ? 'btn-seal relative min-h-[36px] px-4 py-1.5 text-xs'
                  : 'btn-gilt min-h-[36px] px-4 py-1.5 text-xs'
              }
            >
              {availableGachaPulls >= 1
                ? progression.features.soulAspects
                  ? `✦ 寻访 / 法相 · 帖×${availableGachaPulls}`
                  : `✦ 寻访名宿 · 帖×${availableGachaPulls}`
                : progression.features.soulAspects
                  ? '寻访 · 唤醒法相'
                  : '寻访道友'}
            </button>
          ) : null}
        </div>
      </header>

      {/* 出战主力 + 附体法相（无套娃外框） */}
      <PartyReadinessStrip player={player} onOpen={onOpen} compact />

      {/* 单行收拢筛选栏（若全员均已在上方出战阵中且未自定义筛选，避免把同样 2 人原样重复列一遍） */}
      <section className="space-y-3" aria-label="道友名录">
        {owned.length > 4 || hasCustomFilter ? (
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
              {availableRarities.map((r) => (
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
        ) : (
          <div className="flex items-center justify-between border-b border-white/10 pb-2 text-xs">
            <span className="font-display text-sm text-amber-100/90">
              {owned.length <= deployedCount
                ? `全员 ${owned.length} 人已列阵出战`
                : `随行道友 (${owned.length})`}
            </span>
            <button
              type="button"
              onClick={() => change('owned', 'all')}
              className="inline-flex min-h-[30px] items-center px-1.5 text-[11px] text-stone-400 hover:text-amber-200"
            >
              查看全部名录 ({summaries.length}) ›
            </button>
          </div>
        )}

        {/* 线装人物花名册：当仅 2~4 名开局道友全员上阵时避免与上方重复克隆；满 5 人开启完整筛选栏后始终完整呈现，杜绝「已有 (5)」下方大片纯黑空白！ */}
        {owned.length <= 4 && owned.length <= deployedCount && !hasCustomFilter ? null : (
        <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
          {visible.map((summary, idx) => {
            const mounted = getMountedSoulAspect(player, summary.template.id);
            const duo =
              mounted && isPluginInstalled(DESTINY_DUOS_PLUGIN.id)
                ? DESTINY_DUOS.find((d) => d.bodyId === summary.template.id && d.aspectId === mounted.def.id)
                : null;
            const displayName = summary.template.isHero
              ? (player.narrative?.heroName?.trim() || '云行者')
              : summary.template.name;
            const power = summary.owned ? displayCharacterPower(player, summary.template.id) : 0;
            return (
              <button
                type="button"
                key={summary.template.id}
                data-guide-id={idx === 0 ? 'guide-char-first' : undefined}
                onClick={() => onOpen(summary.template.id)}
                aria-label={`查看${displayName}详情`}
                className={`group flex cursor-pointer items-center gap-3 border-b border-white/[0.07] px-2.5 py-3 text-left transition ${
                  summary.owned
                    ? 'hover:bg-white/[0.04]'
                    : 'opacity-50 hover:bg-white/[0.025] hover:opacity-80'
                }`}
              >
                <InkPortrait
                  id={summary.template.id}
                  fallbackGlyph={displayName.slice(0, 1)}
                  highlight={Boolean(duo)}
                  className="h-10 w-10 group-hover:border-amber-400/55"
                  glyphClassName={`text-base ${rarityNameTone(summary.template.rarity)}`}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <strong className={`truncate font-display text-sm ${summary.owned ? rarityNameTone(summary.template.rarity) : 'text-foreground'}`}>
                      {displayName}
                    </strong>
                    {summary.onField ? (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" title="出战中" />
                    ) : null}
                    {duo ? (
                      <span className="meta-pill meta-pill--gold shrink-0">
                        ◈ {duo.title}
                      </span>
                    ) : mounted ? (
                      <span className="shrink-0 text-[10px] text-stone-400">
                        · {mounted.def.shortTitle}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                    <RoleSymbol role={summary.template.role} size={11} className="text-stone-400" />
                    <span className="truncate">{roleLabel(summary.template.role)} · {summary.skill.name}</span>
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 text-right">
                  <div>
                    <div className="font-mono text-xs text-stone-100" title={summary.owned ? power.toLocaleString('en-US') : undefined}>
                      {summary.owned ? formatPower(power) : RARITY_LABELS[summary.template.rarity]}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {summary.owned ? (
                        summary.canStarUp ? (
                          <span className="text-amber-300">可升星</span>
                        ) : summary.training.ready ? (
                          <span className="text-amber-200">可训练</span>
                        ) : (
                          `Lv${summary.progress.level} · ★${summary.progress.star}`
                        )
                      ) : (
                        <span className="group-hover:text-amber-200">预览</span>
                      )}
                    </div>
                  </div>
                  <span className="text-sm text-stone-600 transition group-hover:text-amber-300">›</span>
                </div>
              </button>
            );
          })}
        </div>
        )}

        {!visible.length && !(owned.length <= deployedCount && !hasCustomFilter) ? (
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
