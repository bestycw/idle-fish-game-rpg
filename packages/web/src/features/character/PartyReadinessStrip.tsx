import {
  DESTINY_DUOS,
  DESTINY_DUOS_PLUGIN,
  MAX_PARTY_SIZE,
  getMountedSoulAspect,
  isPluginInstalled,
  normalizeFormation,
  partnerOverview,
  partyBuildDirections,
  partyToolCoverage,
  roleLabel,
  type PlayerState,
} from '@moyu/game-core';
import { rarityNameTone } from '@/lib/tones';
import { PartnerBuildHint } from './PartnerBuildHint';

function activeDestinyDuo(bodyId: string, aspectId: string | undefined) {
  if (!aspectId || !isPluginInstalled(DESTINY_DUOS_PLUGIN.id)) return null;
  return DESTINY_DUOS.find((d) => d.bodyId === bodyId && d.aspectId === aspectId) ?? null;
}

export function PartyReadinessStrip({
  player,
  onOpen,
  onFormation,
  compact = false,
}: {
  player: PlayerState;
  onOpen: (id: string) => void;
  onFormation?: () => void;
  compact?: boolean;
}) {
  const members = Object.keys(normalizeFormation(player.formation))
    .map((id) => partnerOverview(player, id))
    .filter((row) => row?.owned);
  const coverage = partyToolCoverage(player);
  const builds = partyBuildDirections(player);

  return (
    <section className="space-y-2.5" aria-label="当前队伍与法相指挥条">
      {!compact ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <strong className="font-display text-sm text-amber-100">出战主力</strong>
            <span className="font-mono text-xs text-muted-foreground">
              {members.length}/{MAX_PARTY_SIZE}
            </span>
          </div>
          {onFormation ? (
            <button
              type="button"
              onClick={onFormation}
              className="btn-jade px-2.5 py-1 text-xs"
            >
              调整阵容 →
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {members.map((member) => {
          if (!member) return null;
          const mounted = getMountedSoulAspect(player, member.template.id);
          const duo = activeDestinyDuo(member.template.id, mounted?.def.id);
          return (
            <button
              type="button"
              key={member.template.id}
              onClick={() => onOpen(member.template.id)}
              aria-label={`查看${member.template.name}`}
              className={`omen-card flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                duo
                  ? 'border-rose-400/55 bg-gradient-to-b from-rose-950/35 to-[#122429]'
                  : 'border-white/12 bg-[#13252a]/90 hover:border-amber-400/50'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-amber-400/35 bg-[#162b30] font-display text-base ${rarityNameTone(
                    member.template.rarity,
                  )}`}
                >
                  {member.template.name.slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <strong className="block truncate text-xs text-foreground">
                    {member.template.name}
                  </strong>
                  <small className="block truncate text-[10px] text-muted-foreground">
                    Lv{member.progress.level} · {roleLabel(member.template.role)}
                  </small>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1 text-[10px]">
                {mounted ? (
                  <span className="truncate rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-200">
                    {mounted.def.shortTitle}
                  </span>
                ) : (
                  <span className="text-muted-foreground/65">未附法相</span>
                )}
                {duo ? (
                  <span className="seal-tag px-1.5 py-0.5 text-[10px]">
                    ◈ {duo.title}
                  </span>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>

      {!compact ? (
        <details className="text-xs">
          <summary className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground">
            <span>全队战术手段（已覆盖 {coverage.length} 项）</span>
            <span className="text-[10px] text-amber-300/80">展开 ⌄</span>
          </summary>
          <div className="mt-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
            <div className="flex flex-wrap gap-1">
              {coverage.length ? (
                coverage.map((tool) => (
                  <span className="partner-tool" key={tool.label} title={tool.names.join('、')}>
                    {tool.label}
                    {tool.conditional ? '·条件' : ''}
                  </span>
                ))
              ) : (
                <small className="text-muted-foreground">暂无额外手段标签。</small>
              )}
            </div>
            <PartnerBuildHint rows={builds} />
          </div>
        </details>
      ) : null}
    </section>
  );
}
