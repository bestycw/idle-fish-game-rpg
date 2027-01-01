import { applyTeamPreset, saveTeamPreset, type PlayerState } from '@moyu/game-core';
import { useState } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';

export function TeamPresetBar({ player, setPlayer, pushNotice }: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (message: string) => void;
}) {
  const [activeSlot, setActiveSlot] = useState<1 | 2 | 3>(1);
  const [pending, setPending] = useState<1 | 2 | 3 | null>(null);
  useDialogKeyboard(pending != null, () => setPending(null));
  const save = (id: 1 | 2 | 3) => {
    setPlayer(saveTeamPreset(player, id));
    pushNotice(`已保存方案 ${id}；不包含技能分支与形态石。`);
    setPending(null);
  };
  const activeExisting = player.teamPresets?.find(row => row.id === activeSlot);
  return <><section className="team-preset-bar !flex !flex-nowrap !items-center !justify-between !gap-1.5 !py-1.5" aria-label="阵容装备方案">
    <div className="flex min-w-0 flex-1 items-center gap-1">
      {([1, 2, 3] as const).map(id => {
        const existing = player.teamPresets?.find(row => row.id === id);
        return (
          <button
            key={id}
            type="button"
            aria-pressed={activeSlot === id}
            onClick={() => {
              setActiveSlot(id);
              if (existing) {
                const result = applyTeamPreset(player, id);
                if (result.ok) setPlayer(result.state);
                pushNotice(result.message);
              }
            }}
            className={activeSlot === id ? '!border-amber-400/60 !bg-amber-500/15 !text-amber-100' : ''}
          >
            {existing?.name ?? `方案${id}`}{existing ? '·✓' : ''}
          </button>
        );
      })}
    </div>
    <button
      type="button"
      className="shrink-0 !border-amber-400/45 !text-amber-200"
      onClick={() => {
        if (activeExisting) setPending(activeSlot);
        else save(activeSlot);
      }}
    >
      {activeExisting ? `覆盖方案${activeSlot}` : `存方案${activeSlot}`}
    </button>
  </section>
    {pending != null ? <div className="battle-log-backdrop">
      <section className="disassemble-confirmation" role="alertdialog" aria-modal="true" aria-label="覆盖阵容方案">
        <h3>覆盖方案 {pending}？</h3><p>保存当前阵容和装备。原方案会被替换，不改变角色成长或装备属性。</p>
        <div><button type="button" onClick={() => setPending(null)}>保留原方案</button>
          <button type="button" onClick={() => save(pending)}>确认覆盖</button></div>
      </section>
    </div> : null}
  </>;
}
