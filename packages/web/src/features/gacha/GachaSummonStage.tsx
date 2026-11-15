import type { GachaPullItem, PlayerState } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { GachaChronicleOverlay } from './GachaChronicleOverlay';
import { GachaPoolScene3D, type GachaPoolMode } from './GachaPoolScene3D';
import { GachaResultBoard } from './GachaResultBoard';

type GachaSummonStageProps = {
  player: PlayerState;
  mode: GachaPoolMode;
  items: GachaPullItem[];
  flipAllNonce: number;
  focusIndex?: number | null;
  boardActive?: boolean;
  onStirDone?: () => void;
  onPick?: (index: number) => void;
  className?: string;
};

export function GachaSummonStage({
  player,
  mode,
  items,
  flipAllNonce,
  focusIndex = null,
  boardActive = false,
  onStirDone,
  onPick,
  className,
}: GachaSummonStageProps) {
  return (
    <div className={cn('gx-stage-dawn relative h-full w-full overflow-hidden', className)}>
      <GachaChronicleOverlay mode={mode} resultCount={items.length} boardActive={boardActive} />
      <GachaPoolScene3D
        player={player}
        mode={mode}
        items={items}
        flipAllNonce={flipAllNonce}
        focusIndex={focusIndex}
        boardActive={boardActive}
        onStirDone={onStirDone}
        onPick={onPick}
        className={cn(boardActive && 'opacity-[0.22] pointer-events-none')}
      />
      {mode === 'result' && boardActive && items.length > 0 ? (
        <GachaResultBoard
          items={items}
          flipAllNonce={flipAllNonce}
          focusIndex={focusIndex}
          onPick={(i) => onPick?.(i)}
        />
      ) : null}
    </div>
  );
}
