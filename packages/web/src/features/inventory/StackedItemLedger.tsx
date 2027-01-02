import {
  getGameProgression,
  listOwnedStackables,
  resolveWorldPreset,
  tItem,
  type PlayerState,
} from '@moyu/game-core';
import { ResourceArt } from '@/components/game/ItemArt';

export function StackedItemLedger({
  player,
  onOpenWorkshop,
}: {
  player: PlayerState;
  onOpenWorkshop?: () => void;
  onOpenDojo?: () => void;
}) {
  const items = listOwnedStackables(player).filter((it) => it.id !== 'reroll_dust');
  const preset = resolveWorldPreset(player);
  const progression = getGameProgression(player);

  return (
    <details className="console-details mb-2">
      <summary>
        资源仓 · {items.length} 项材料
      </summary>
      <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {items.length ? (
          items.map((item) => (
            <div
              key={item.id}
              className="flex min-w-0 items-center justify-between gap-2 rounded border border-border/70 bg-background/35 px-2 py-1.5"
            >
              <span className="min-w-0">
                <span className="flex min-w-0 items-center gap-1.5 truncate text-xs">
                  <ResourceArt itemId={item.id} preset={preset} />
                  <span className="truncate">{tItem(item.id, preset)}</span>
                </span>
                {item.flow ? (
                  <small
                    className="mt-0.5 line-clamp-2 text-[9px] leading-tight text-muted-foreground"
                    title={`来源：${item.flow.sources.join('、')}；用途：${item.flow.uses.join('、')}`}
                  >
                    {item.flow.sources.join('/')} → {item.flow.uses.join('/')}
                  </small>
                ) : null}
              </span>
              <b className="shrink-0 font-mono text-xs tabular-nums">{item.count}</b>
            </div>
          ))
        ) : (
          <p className="col-span-full text-xs text-muted-foreground">
            {progression.features.expeditionTalents || progression.features.gearForge
              ? '常用资源（灵石/寻访帖/修为/器胚碎片/悟道印）可在顶栏或洞府查看。'
              : '常用资源（灵石、修为与寻访帖等）可在顶栏或洞府摸鱼道场查看。'}
          </p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {onOpenWorkshop ? (
          <button type="button" className="btn-subtle px-3 py-1 text-xs" onClick={onOpenWorkshop}>
            前往洞府工坊 ›
          </button>
        ) : null}
      </div>
    </details>
  );
}
