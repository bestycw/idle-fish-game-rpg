import { characterLoadout, countEquippedSets, getGameProgression, getProgress, getT3Def, getTemplate, isCoreBodyId, SET_DEFS, type PlayerState } from '@moyu/game-core';
import { CharacterSheet } from './CharacterScreens';
import { SoulAspectPanel } from '@/components/game/SoulAspectPanel';
import { InfoTip } from '@/components/game/InfoTip';
import { rarityNameTone } from '@/lib/tones';
import { equipmentDisplayName } from '@/lib/equipmentRarity';
import { unitDisplayName } from '@/lib/unitName';

export function CharacterStage({ player, templateId, initialTab, setPlayer, onBack, onNotice, onGoGacha, onSelect, onFormation }: {
  player: PlayerState; templateId: string;
  initialTab?: 'stats' | 'realm' | 'skill' | 'gear';
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onBack: () => void; onNotice: (message: string) => void; onGoGacha?: () => void; onSelect: (id: string) => void;
  onFormation?: () => void;
}) {
  const progression = getGameProgression(player);
  const equipped = characterLoadout(player, templateId);
  const sets = countEquippedSets(equipped.map(item => item.setId));
  const effects = equipped.filter(item => item.effectAffixId);
  const showRightSidebar = progression.features.soulAspects || effects.length > 0 || sets.size > 0;
  const ownedEntries = Object.entries(player.roster)
    .filter(([, progress]) => progress.owned)
    .sort(([a], [b]) => {
      const depDiff = Number(Boolean(player.formation[b])) - Number(Boolean(player.formation[a]));
      if (depDiff !== 0) return depDiff;
      return Number(isCoreBodyId(b)) - Number(isCoreBodyId(a));
    });

  return (
    <div className={`mx-auto space-y-4 ${showRightSidebar ? 'max-w-[1160px]' : 'max-w-3xl'}`}>
      {/* 顶部单行道友切换玉签条（与下方主体卡片严格同宽对齐，消除 196px 错位） */}
      <nav
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.08] pb-2.5"
        aria-label="选择角色"
      >
        <button
          type="button"
          onClick={onBack}
          className="btn-subtle min-h-[34px] shrink-0 px-2.5 py-1 text-xs"
        >
          ← 名录
        </button>
        <span className="h-4 w-px shrink-0 bg-white/10" aria-hidden="true" />
        {ownedEntries.map(([id]) => {
          const template = getTemplate(id);
          const resolvedProgress = getProgress(player, id);
          const active = templateId === id;
          const deployed = Boolean(player.formation[id]);
          return (
            <button
              type="button"
              key={id}
              aria-pressed={active}
              onClick={() => onSelect(id)}
              className={`btn-tablet min-h-[34px] shrink-0 gap-1.5 px-2.5 py-1 text-xs ${
                active ? '!border-amber-400/75 !bg-amber-500/16 !text-amber-100' : ''
              }`}
            >
              <span className={`font-display text-xs ${template ? rarityNameTone(template.rarity) : ''}`}>
                {unitDisplayName(player, id)}
              </span>
              {deployed ? (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="出战" />
              ) : null}
              <span className="font-mono text-[10px] opacity-65">Lv{resolvedProgress.level}</span>
            </button>
          );
        })}
      </nav>

      {/* 黄金双栏：左主卷（舒展 6 核槽 + 精炼属性/境界/技能） + 右神龛构筑栏（按幕次纯净揭幕） */}
      <div
        className={
          showRightSidebar
            ? 'grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]'
            : 'mx-auto max-w-3xl'
        }
      >
        <CharacterSheet
          key={`${templateId}-${initialTab ?? 'gear'}`}
          player={player}
          templateId={templateId}
          initialTab={initialTab}
          setPlayer={setPlayer}
          onBack={onBack}
          onNotice={onNotice}
          onGoGacha={onGoGacha}
          onFormation={onFormation}
        />

        {showRightSidebar ? (
          <aside className="space-y-5 lg:border-l lg:border-white/[0.08] lg:pl-6">
            {progression.features.soulAspects ? (
              <SoulAspectPanel
                player={player}
                templateId={templateId}
                setPlayer={setPlayer}
                onNotice={onNotice}
                onGoGacha={onGoGacha}
              />
            ) : null}

          {effects.length > 0 ? (
            <section className="space-y-2 border-t border-white/[0.08] pt-4">
              <header className="flex items-center justify-between text-xs">
                <strong className="font-display text-sm text-amber-100">装备特技</strong>
                <span className="font-mono text-[11px] text-muted-foreground">{effects.length} 项</span>
              </header>
              <div className="divide-y divide-white/[0.06]">
                {effects.map(item => {
                  const effect = getT3Def(item.effectAffixId!);
                  return (
                    <div className="flex items-center justify-between gap-2 py-2 text-xs" key={item.id}>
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
            <section className="space-y-2 border-t border-white/[0.08] pt-4">
              <header className="flex items-center justify-between text-xs">
                <strong className="font-display text-sm text-amber-100">套装组合</strong>
                <span className="font-mono text-[11px] text-muted-foreground">同角色计数</span>
              </header>
              <div className="divide-y divide-white/[0.06]">
                {SET_DEFS.map(set => {
                  const count = sets.get(set.id) ?? 0;
                  if (!count) return null;
                  return (
                    <div className="flex items-center justify-between gap-2 py-2 text-xs" key={set.id}>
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
                      <div className="flex items-center gap-1.5">
                        {set.bonuses.map(bonus => (
                          <span
                            key={bonus.pieces}
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                              count >= bonus.pieces ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/[0.05] text-stone-400'
                            }`}
                          >
                            {bonus.pieces}件{count >= bonus.pieces ? '✓' : ''}
                          </span>
                        ))}
                        <span className="font-mono text-[11px] text-amber-200">{count}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
