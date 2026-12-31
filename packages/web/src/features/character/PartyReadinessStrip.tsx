import {
  DESTINY_DUOS,
  DESTINY_DUOS_PLUGIN,
  MAX_PARTY_SIZE,
  displayCharacterPower,
  formatPower,
  getMountedSoulAspect,
  isPluginInstalled,
  normalizeFormation,
  partnerOverview,
  partyBuildDirections,
  partyToolCoverage,
  roleLabel,
  type PlayerState,
} from '@moyu/game-core';
import { InkPortrait } from '@/components/game/InkArt';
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
  narrow = false,
}: {
  player: PlayerState;
  onOpen: (id: string) => void;
  onFormation?: () => void;
  compact?: boolean;
  narrow?: boolean;
}) {
  const members = Object.keys(normalizeFormation(player.formation))
    .map((id) => partnerOverview(player, id))
    .filter((row) => row?.owned);
  const coverage = partyToolCoverage(player);
  const builds = partyBuildDirections(player);

  return (
    <section className="min-w-0 w-full space-y-2" aria-label="当前队伍与法相指挥条">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-[11px] font-medium tracking-wider text-amber-200/80">出战五人阵</span>
          <span className="font-mono text-[11px] text-muted-foreground">
            {members.length}/{MAX_PARTY_SIZE}
          </span>
        </div>
        {!compact && onFormation ? (
          <button
            type="button"
            onClick={onFormation}
            className="btn-jade px-2.5 py-1 text-xs"
          >
            调整阵容 →
          </button>
        ) : null}
      </div>

      {/* 五印横廊：宽栏铺五列，窄栏（寻访侧栏）保持横滑绝不挤爆重叠 */}
      <div
        className={
          narrow
            ? 'no-scrollbar -mx-1 flex items-stretch gap-2 overflow-x-auto px-1 py-1'
            : 'no-scrollbar -mx-1 flex items-stretch gap-2 overflow-x-auto px-1 py-1 sm:mx-0 sm:grid sm:grid-cols-5 sm:gap-2 sm:px-0'
        }
      >
        {members.map((member) => {
          if (!member) return null;
          const mounted = getMountedSoulAspect(player, member.template.id);
          const duo = activeDestinyDuo(member.template.id, mounted?.def.id);
          const power = displayCharacterPower(player, member.template.id);
          return (
            <button
              type="button"
              key={member.template.id}
              onClick={() => onOpen(member.template.id)}
              aria-label={`查看${member.template.name}`}
              className={
                narrow
                  ? 'clickable-card group flex min-w-[138px] shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left'
                  : 'clickable-card group flex min-w-[144px] shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left sm:min-w-0'
              }
            >
              <InkPortrait
                id={member.template.id}
                fallbackGlyph={member.template.name.slice(0, 1)}
                highlight={Boolean(duo)}
                className="h-9 w-9 group-hover:border-amber-400/55"
                glyphClassName={`text-sm ${rarityNameTone(member.template.rarity)}`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-1">
                  <strong className="truncate text-xs font-semibold text-stone-100 group-hover:text-amber-100">
                    {member.template.name}
                  </strong>
                  <span className="shrink-0 font-mono text-[10px] text-stone-400" title={power.toLocaleString('en-US')}>
                    {formatPower(power)}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1 truncate text-[10px]">
                  {duo ? (
                    <span className="truncate font-medium text-amber-300">◈ {duo.title}</span>
                  ) : mounted ? (
                    <span className="truncate text-stone-300">{mounted.def.shortTitle}</span>
                  ) : (
                    <span className="truncate text-muted-foreground">
                      Lv{member.progress.level} · {roleLabel(member.template.role)}
                    </span>
                  )}
                </div>
              </div>
              <span className="text-xs text-stone-600 transition group-hover:text-amber-300">›</span>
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
          <div className="mt-2 border-t border-white/[0.08] pt-2">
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
