import { characterLoadout, countEquippedSets, getT3Def, getTemplate, isCoreBodyId, SET_DEFS, type PlayerState } from '@moyu/game-core';
import { CharacterSheet } from './CharacterScreens';
import { SoulAspectPanel } from '@/components/game/SoulAspectPanel';
import { InfoTip } from '@/components/game/InfoTip';
import { rarityNameTone } from '@/lib/tones';
import { equipmentDisplayName } from '@/lib/equipmentRarity';

export function CharacterStage({ player, templateId, setPlayer, onBack, onNotice, onGoGacha, onSelect, onFormation }: {
  player: PlayerState; templateId: string;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onBack: () => void; onNotice: (message: string) => void; onGoGacha: () => void; onSelect: (id: string) => void;
  onFormation?: () => void;
}) {
  const equipped = characterLoadout(player, templateId);
  const sets = countEquippedSets(equipped.map(item => item.setId));
  const effects = equipped.filter(item => item.effectAffixId);
  const ownedEntries = Object.entries(player.roster)
    .filter(([, progress]) => progress.owned)
    .sort(([a], [b]) => Number(isCoreBodyId(b)) - Number(isCoreBodyId(a)));
  return <div className="stage-character-layout">
    <aside className="stage-surface stage-character-roster" aria-label="选择角色">{ownedEntries.map(([id, progress]) => {
      const template = getTemplate(id);
      const isCore = isCoreBodyId(id);
      return <button type="button" aria-pressed={templateId === id} key={id} onClick={() => onSelect(id)}>
        <span className={template ? rarityNameTone(template.rarity) : ''}>{template?.name.slice(0, 1)}</span>
        <div><strong>{template?.name ?? id}{!isCore ? ' · 残魂体' : ''}</strong><small>Lv{progress.level} · {player.formation[id] ? '出战' : '休整'}</small></div>
      </button>;
    })}</aside>
    <CharacterSheet key={templateId} player={player} templateId={templateId} setPlayer={setPlayer} onBack={onBack} onNotice={onNotice} onGoGacha={onGoGacha} onFormation={onFormation} />
    <aside className="stage-character-effects">
      <SoulAspectPanel player={player} templateId={templateId} setPlayer={setPlayer} onNotice={onNotice} onGoGacha={onGoGacha} />
      {effects.length > 0 ? (
        <section className="stage-surface">
          <header className="stage-panel-heading"><strong>装备特技</strong><span>{effects.length} 项</span></header>
          <div className="divide-y divide-white/[0.06]">
            {effects.map(item => {
              const effect = getT3Def(item.effectAffixId!);
              return (
                <div className="flex items-center justify-between gap-2 py-1.5 text-xs" key={item.id}>
                  <InfoTip
                    label={<strong className="text-amber-100">{effect?.name ?? equipmentDisplayName(item)}</strong>}
                    title={effect?.name ?? equipmentDisplayName(item)}
                    body={effect?.description ?? '专属器纹特效'}
                    meta={`来源：${equipmentDisplayName(item)}`}
                  />
                  <span className="truncate text-[10px] text-muted-foreground">{equipmentDisplayName(item)}</span>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
      {sets.size > 0 ? (
        <section className="stage-surface">
          <header className="stage-panel-heading"><strong>套装组合</strong><span>同角色计数</span></header>
          <div className="divide-y divide-white/[0.06]">
            {SET_DEFS.map(set => {
              const count = sets.get(set.id) ?? 0;
              if (!count) return null;
              return (
                <div className="space-y-1 py-1.5 text-xs" key={set.id}>
                  <div className="flex items-center justify-between gap-2">
                    <InfoTip
                      label={<strong className="text-amber-100">{set.name}</strong>}
                      title={`${set.name}（已穿 ${count} 件）`}
                      body={
                        <div className="space-y-1">
                          <p>{set.blurb}</p>
                          {set.bonuses.map(bonus => (
                            <p key={bonus.pieces} className={count >= bonus.pieces ? 'text-emerald-300' : 'text-stone-400'}>
                              {bonus.label}（{count >= bonus.pieces ? '已激活' : `差 ${bonus.pieces - count} 件`}）
                            </p>
                          ))}
                        </div>
                      }
                    />
                    <span className="font-mono text-[11px] text-amber-200">{count} 件</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {set.bonuses.map(bonus => (
                      <span
                        key={bonus.pieces}
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          count >= bonus.pieces ? 'bg-emerald-500/18 text-emerald-200' : 'bg-white/[0.05] text-stone-400'
                        }`}
                      >
                        {bonus.pieces}件{count >= bonus.pieces ? '✓' : ''}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </aside>
  </div>;
}
