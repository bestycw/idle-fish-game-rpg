import { applyTeamPreset, saveTeamPreset, type PlayerState } from '@moyu/game-core';
import { useState } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';

export function TeamPresetBar({ player, setPlayer, pushNotice }: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (message: string) => void;
}) {
  const [pending, setPending] = useState<1 | 2 | 3 | null>(null);
  useDialogKeyboard(pending != null, () => setPending(null));
  const save = (id: 1 | 2 | 3) => {
    setPlayer(saveTeamPreset(player, id));
    pushNotice(`已保存方案 ${id}；不包含技能分支与形态石。`);
    setPending(null);
  };
  return <><section className="team-preset-bar" aria-label="阵容装备方案">
    <span>阵容＋装备方案</span>
    {([1, 2, 3] as const).map(id => {
      const existing = player.teamPresets?.find(row => row.id === id);
      return <div key={id}>
        <button type="button" disabled={!existing} onClick={() => {
          const result = applyTeamPreset(player, id);
          if (result.ok) setPlayer(result.state);
          pushNotice(result.message);
        }}>{existing?.name ?? `方案 ${id}`}</button>
        <button type="button" onClick={() => {
          if (existing) setPending(id);
          else save(id);
        }}>{existing ? '覆盖' : '保存'}</button>
      </div>;
    })}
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
