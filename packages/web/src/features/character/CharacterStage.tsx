import {
  EQUIP_SLOTS,
  characterLoadout,
  characterPower,
  countEquippedSets,
  displayCharacterPower,
  equipItem,
  getGameProgression,
  getProgress,
  getT3Def,
  getTemplate,
  isCoreBodyId,
  markItemSeen,
  resolveSetId,
  resolveWorldPreset,
  SET_DEFS,
  unequipSlot,
  wearBlockedReason,
  type Equipment,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useState } from 'react';
import { CharacterSheet, type DesktopInspectTarget } from './CharacterScreens';
import { SoulAspectPanel } from '@/components/game/SoulAspectPanel';
import { EquipmentFitPanel } from '@/components/game/EquipmentFitPanel';
import { EquipTooltip } from '@/features/inventory/EquipTooltip';
import { InfoTip } from '@/components/game/InfoTip';
import { rarityNameTone } from '@/lib/tones';
import { equipmentDisplayName, equipmentRarityStyle } from '@/lib/equipmentRarity';
import { unitDisplayName } from '@/lib/unitName';

export function CharacterStage({ player, templateId, initialTab, setPlayer, onBack, onNotice, onGoGacha, onSelect, onFormation }: {
  player: PlayerState; templateId: string;
  initialTab?: 'stats' | 'realm' | 'skill' | 'gear';
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onBack: () => void; onNotice: (message: string) => void; onGoGacha?: () => void; onSelect: (id: string) => void;
  onFormation?: () => void;
}) {
  const [desktopInspect, setDesktopInspect] = useState<DesktopInspectTarget>(null);
  const [activeSheetTab, setActiveSheetTab] = useState<'stats' | 'realm' | 'skill' | 'gear'>(initialTab ?? 'gear');
  useEffect(() => {
    setDesktopInspect(null);
    setActiveSheetTab(initialTab ?? 'gear');
  }, [templateId, initialTab]);

  const progression = getGameProgression(player);
  const preset = resolveWorldPreset(player);
  const progress = getProgress(player, templateId);
  const equipped = characterLoadout(player, templateId);
  const sets = countEquippedSets(equipped.map(item => item.setId));
  const effects = equipped.filter(item => item.effectAffixId);
  const showMobileSidebar = progression.features.soulAspects || effects.length > 0 || sets.size > 0;
  const charEquipMap = player.characterEquip?.[templateId] ?? {};
  const unitPowerScale =
    displayCharacterPower(player, templateId) / Math.max(1, characterPower(player, templateId));
  const inspectItem: Equipment | undefined = desktopInspect
    ? player.inventory.find((it) => it.id === desktopInspect.itemId)
    : undefined;
  const ownedEntries = Object.entries(player.roster)
    .filter(([, progress]) => progress.owned)
    .sort(([a], [b]) => {
      const depDiff = Number(Boolean(player.formation[b])) - Number(Boolean(player.formation[a]));
      if (depDiff !== 0) return depDiff;
      return Number(isCoreBodyId(b)) - Number(isCoreBodyId(a));
    });

  return (
    <div className="mx-auto max-w-[1160px] space-y-4">
      {/* 顶部单行道友切换玉签条（与下方主体卡片严格同宽对齐，消除 196px 错位） */}
      <nav
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.08] pb-2.5"
        aria-label="选择角色"
      >
        <button
          type="button"
          onClick={onBack}
          className="btn-subtle min-h-[36px] shrink-0 px-2.5 py-1 text-xs"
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
              className={`btn-tablet min-h-[36px] shrink-0 gap-1.5 px-2.5 py-1 text-xs ${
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

      {/* 黄金双栏：仅在「装备」页展示右侧 320px 零遮挡灵器检视栏；切到「属性/境界/技能」释放 100% 横向呼吸感！ */}
      {(() => {
        const showGearSidebar = activeSheetTab === 'gear';
        const showAspectSidebar = !showGearSidebar && progression.features.soulAspects;
        const hasRightCol = showGearSidebar || showAspectSidebar;
        return (
      <div className={hasRightCol ? 'grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]' : 'grid grid-cols-1 items-start gap-6'}>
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
          onDesktopInspect={setDesktopInspect}
          onTabChange={(nextTab) => {
            setActiveSheetTab(nextTab);
            if (nextTab !== 'gear') setDesktopInspect(null);
          }}
        />

        {hasRightCol ? (
        <aside
          className={
            showMobileSidebar
              ? 'space-y-5 lg:border-l lg:border-white/[0.08] lg:pl-6'
              : 'hidden lg:block lg:space-y-5 lg:border-l lg:border-white/[0.08] lg:pl-6'
          }
        >
          {/* 桌面端专属内嵌零遮挡装备检视面板（仅装备页渲染，绝不在属性/境界/技能页死挂空框） */}
          {showGearSidebar ? (
          <section className="hidden lg:block" aria-label="桌面端装备检视">
            {desktopInspect && inspectItem ? (() => {
              const worn = charEquipMap[desktopInspect.slot] === inspectItem.id;
              const blocked = wearBlockedReason(inspectItem, progress.breakthroughTier, progress.level);
              const setKey = inspectItem.setId
                ? (resolveSetId(inspectItem.setId) ?? inspectItem.setId)
                : undefined;
              const previewItems = EQUIP_SLOTS.map((s) => {
                const id = s === desktopInspect.slot ? inspectItem.id : charEquipMap[s];
                return id ? player.inventory.find((e) => e.id === id) : undefined;
              }).filter(Boolean) as Equipment[];
              const setCounts = countEquippedSets(previewItems.map((it) => it.setId));
              return (
                <div
                  className="rounded-xl border border-amber-400/35 bg-[#0c1820]/95 p-3 shadow-[0_8px_28px_rgba(0,0,0,0.45)] space-y-2.5"
                  style={equipmentRarityStyle(inspectItem.rarity)}
                >
                  <header className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                    <strong className="font-display text-xs text-amber-100">
                      {worn ? '已穿戴灵器检视' : '候补灵器检视'}
                    </strong>
                    <button
                      type="button"
                      onClick={() => setDesktopInspect(null)}
                      className="btn-subtle px-2 py-0.5 text-[11px]"
                    >
                      收起 ✕
                    </button>
                  </header>
                  <div className="max-h-[56vh] overflow-y-auto pr-0.5 space-y-2">
                    {!worn ? (
                      <EquipmentFitPanel player={player} item={inspectItem} target={templateId} />
                    ) : null}
                    <EquipTooltip
                      compact
                      item={inspectItem}
                      preset={preset}
                      powerScale={unitPowerScale}
                      setPieceCount={setKey ? (setCounts.get(setKey) ?? 0) : undefined}
                    />
                  </div>
                  <footer className="flex items-center gap-2 border-t border-white/10 pt-2">
                    {worn ? (
                      <button
                        type="button"
                        className="w-full rounded-lg border border-rose-400/40 bg-rose-950/40 py-1.5 text-xs font-medium text-rose-100 transition hover:bg-rose-950/65"
                        onClick={() => {
                          setPlayer((p) => unequipSlot(p, inspectItem.slot, templateId));
                          setDesktopInspect(null);
                        }}
                      >
                        卸下此灵器
                      </button>
                    ) : blocked ? (
                      <p className="w-full text-center font-mono text-[11px] text-rose-300">{blocked}</p>
                    ) : (
                      <button
                        type="button"
                        className="btn-gilt w-full py-1.5 text-xs font-semibold"
                        onClick={() => {
                          setPlayer((p) => equipItem(markItemSeen(p, inspectItem.id), inspectItem.id, templateId));
                          setDesktopInspect(null);
                        }}
                      >
                        ✦ 穿上此灵器
                      </button>
                    )}
                  </footer>
                </div>
              );
            })() : (
              <div className="rounded-xl border border-dashed border-white/12 bg-white/[0.02] px-3 py-2.5 text-[11px] leading-relaxed text-stone-400">
                <strong className="block font-display text-xs text-amber-200/90">✦ 灵器检视台</strong>
                <p className="mt-1">
                  点选左侧任一佩装或候补灵器，即可在此细察词缀、套装与属性增减，绝不遮挡六脉佩装盘。
                </p>
              </div>
            )}
          </section>
          ) : null}

          {progression.features.soulAspects ? (
            <SoulAspectPanel
              player={player}
              templateId={templateId}
              setPlayer={setPlayer}
              onNotice={onNotice}
              onGoGacha={onGoGacha}
            />
          ) : null}

          {showGearSidebar && effects.length > 0 ? (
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

          {showGearSidebar && sets.size > 0 ? (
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
        );
      })()}
    </div>
  );
}
