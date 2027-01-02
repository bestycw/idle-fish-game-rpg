import type { PlayerState } from '@moyu/game-core';
import { FormationEditor } from './FormationEditor';
import { TeamPresetBar } from './TeamPresetBar';
import { TwinPanel } from '@/components/game/TwinPanel';

type FormationScreenProps = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onBack: () => void;
  onOpenCharacter: (templateId: string) => void;
  pushNotice: (msg: string) => void;
};

/** 布阵独立页：九宫 + 可选池（从伙伴 Tab 进入） */
export function FormationScreen({
  player,
  setPlayer,
  onBack,
  onOpenCharacter,
  pushNotice,
}: FormationScreenProps) {
  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-lg flex-col overflow-hidden pb-2">
      <header className="flex shrink-0 items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="btn-subtle min-h-[34px] px-2.5 py-1 text-xs"
          >
            ← 返回
          </button>
          <h2 className="font-display text-xl tracking-wide sm:text-2xl">九宫阵盘</h2>
        </div>
      </header>
      <TeamPresetBar player={player} setPlayer={setPlayer} pushNotice={pushNotice} />

      <div className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain sm:mt-3">
        <div className="hidden sm:block">
          <TwinPanel player={player} setPlayer={setPlayer} hideEmbeddedCodex />
        </div>
        <FormationEditor
          showTwin
          player={player}
          setPlayer={setPlayer}
          pushNotice={pushNotice}
          onOpenCharacter={onOpenCharacter}
        />
      </div>
    </div>
  );
}
