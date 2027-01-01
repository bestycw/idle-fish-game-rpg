import {
  MAX_PARTY_SIZE,
  buildPlayerParty,
  formationResonancePreview,
  getMountedSoulAspect,
  roleLabel,
  type GridSlot,
  type PlayerState,
} from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { GhostButton, Panel } from '@/components/game/Panel';
import { unitDisplayName } from '@/lib/unitName';

/** 九宫行序与战前/战斗一致：后排在上、前排在下 */
const ROWS: GridSlot[][] = [
  [7, 8, 9],
  [4, 5, 6],
  [1, 2, 3],
];
const ROW_LABEL: Record<GridSlot, string> = {
  7: '后排',
  4: '中排',
  1: '前排',
} as Record<GridSlot, string>;

type Props = {
  player: PlayerState;
  goal?: React.ReactNode;
  onOpenFormation: () => void;
  onOpenCharacter?: (id: string) => void;
};

/**
 * 右栏：当前队伍常驻（九宫 + 成员 + 共鸣）
 * 这里只读；调整进布阵页
 */
export function HubPartyRail({ player, goal, onOpenFormation, onOpenCharacter }: Props) {
  const units = buildPlayerParty(player);
  const bySlot = new Map(units.map((u) => [u.slot, u]));
  const resonance = formationResonancePreview(player);

  return (
    <div className="flex flex-col gap-3">
      <Panel
        title={`当前队伍 · ${units.length}/${MAX_PARTY_SIZE}`}
        extra={
          <button
            type="button"
            onClick={onOpenFormation}
            className="font-mono text-[11px] text-primary hover:underline"
          >
            布阵 ›
          </button>
        }
      >
        <div className="grid grid-cols-[2.25rem_1fr] gap-y-1 px-3 pt-3">
          {ROWS.map((row) => (
            <div key={row[0]} className="contents">
              <span className="self-center font-mono text-[10px] text-muted-foreground/70">
                {ROW_LABEL[row[0]]}
              </span>
              <div className="grid grid-cols-3 gap-1">
                {row.map((slot) => {
                  const u = bySlot.get(slot);
                  const displayName = u ? unitDisplayName(player, u.templateId) : '';
                  return (
                    <div
                      key={slot}
                      className={cn(
                        'flex h-11 items-center justify-center rounded border text-[11px]',
                        u
                          ? 'border-primary/30 bg-primary/10 text-foreground'
                          : 'border-dashed border-border/60 text-muted-foreground/40',
                      )}
                      title={u ? `${displayName} · ${slot} 号位` : `${slot} 号位`}
                    >
                      {u ? displayName : slot}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <ul className="mt-3 border-t border-border/50">
          {units.map((u) => {
            const p = player.roster?.[u.templateId];
            const aspect = getMountedSoulAspect(player, u.templateId);
            const displayName = unitDisplayName(player, u.templateId);
            return (
              <li
                key={u.uid}
                className="flex items-center gap-2 border-b border-border/40 px-3 py-2 text-[12px] last:border-b-0"
              >
                {onOpenCharacter ? <button type="button" className="stage-party-character" onClick={() => onOpenCharacter(u.templateId)} aria-label={`查看${displayName}`} /> : null}
                <span className="w-5 shrink-0 font-mono text-[10px] text-muted-foreground">
                  {u.slot}
                </span>
                <span className="min-w-0 flex-1 truncate text-foreground">
                  {displayName}
                  {aspect ? <span className="ml-1 text-[10px] text-amber-300/90">·{aspect.def.shortTitle}</span> : null}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  Lv{p?.level ?? 1} · ★{p?.star ?? 0}
                </span>
                <span className="shrink-0 text-[11px] text-primary/80">
                  {roleLabel(u.role)}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="border-t border-border/50 px-3 py-2">
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {resonance ? (
              <>
                共鸣：<span className="text-emerald-300">{resonance.replace(/^共鸣[：:]\s*/, '')}</span>
              </>
            ) : (
              '当前无阵型共鸣'
            )}
          </p>
          <GhostButton className="mt-2 w-full" onClick={onOpenFormation}>
            调整阵容
          </GhostButton>
        </div>
      </Panel>

      {goal ? <Panel title="此行目标">
        <div className="px-3 py-2.5 text-[13px] leading-relaxed text-foreground/90">
          {goal}
        </div>
      </Panel> : null}
    </div>
  );
}
