import { CORE_EQUIP_SLOTS, characterPower, displayCharacterPower, tItem, resolveWorldPreset, getGameProgression, getIdleDojoView, totalTreasureCount, type PlayerState } from '@moyu/game-core';
import { useState } from 'react';
import { InfoTip } from '@/components/game/InfoTip';
import { unitDisplayName } from '@/lib/unitName';
import { EquipmentForgePanel } from './EquipmentForgePanel';
import { EquipCraftPanel, SealStampBanner } from './EquipCraftPanel';
import { EquipTooltip } from './EquipTooltip';
import { EquipBagCell } from './EquipBagCell';
import { ResourceArt } from '@/components/game/ItemArt';
import { EnhanceWorkbench } from './EnhanceWorkbench';
import { BagCleanup } from './BagCleanup';
import { CaveMarketPanel } from './CaveMarketPanel';
import { IdleDojoPanel } from './IdleDojoPanel';
import { NatalArtifactPanel } from './NatalArtifactPanel';
import { MedicChoice } from '@/components/game/MedicChoice';

export function WorkshopScreen({
  player,
  setPlayer,
  tab: controlledTab,
  onTab,
  pushNotice,
  onClearNotice,
  onGear,
}: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  tab?: 'market' | 'dojo' | 'artifact' | 'gear';
  onTab?: (next: 'market' | 'dojo' | 'artifact' | 'gear') => void;
  pushNotice: (message: string) => void;
  onClearNotice?: () => void;
  onGear: () => void;
  onBag?: () => void;
}) {
  const preset = resolveWorldPreset(player);
  const progression = getGameProgression(player);
  const [localTab, setLocalTab] = useState<'market' | 'dojo' | 'artifact' | 'gear'>('dojo');
  const rawTab = controlledTab ?? localTab;
  const isTabOpen = (t: 'market' | 'dojo' | 'artifact' | 'gear') => {
    if (t === 'market') return progression.features.caveMarket;
    if (t === 'dojo') return progression.features.idleDojo;
    if (t === 'artifact') return progression.features.natalArtifact;
    return progression.features.gearWorkshop;
  };
  const fallbackTab: 'market' | 'dojo' | 'artifact' | 'gear' = progression.features.idleDojo
    ? 'dojo'
    : progression.features.gearWorkshop
      ? 'gear'
      : progression.features.natalArtifact
        ? 'artifact'
        : 'market';
  const tab: 'market' | 'dojo' | 'artifact' | 'gear' = isTabOpen(rawTab) ? rawTab : fallbackTab;
  const setTab = (next: 'market' | 'dojo' | 'artifact' | 'gear') => {
    if (!isTabOpen(next)) return;
    setLocalTab(next);
    onTab?.(next);
  };
  const [gearMode, setGearMode] = useState<'enhance' | 'forge' | 'wash'>('enhance');
  const availableGearModes: readonly ('enhance' | 'forge' | 'wash')[] = [
    ...(progression.features.gearEnhance ? (['enhance'] as const) : []),
    ...(progression.features.gearForge ? (['forge'] as const) : []),
    ...(progression.features.gearWash ? (['wash'] as const) : []),
  ];
  const effectiveGearMode: 'enhance' | 'forge' | 'wash' = availableGearModes.includes(gearMode)
    ? gearMode
    : (availableGearModes[0] ?? 'enhance');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const items = player.inventory.filter(
    (item) =>
      CORE_EQUIP_SLOTS.includes(item.slot) &&
      (item.affixes.length || item.conditions?.length || item.rareAffixes?.length),
  );
  const selected =
    items.find((item) => item.id === player.pendingReroll?.itemId) ??
    items.find((item) => item.id === selectedId) ??
    items[0];
  const wearerByItemId = new Map<string, string>();
  for (const [tid, slots] of Object.entries(player.characterEquip ?? {})) {
    const label = unitDisplayName(player, tid);
    for (const eqId of Object.values(slots ?? {})) {
      if (eqId) wearerByItemId.set(eqId, label);
    }
  }
  const heroPowerScale = displayCharacterPower(player, 'hero') / Math.max(1, characterPower(player, 'hero'));
  const dojo = getIdleDojoView(player);
  const dojoReady = dojo.readyHours > 0 || dojo.quickLeft > 0;
  const treasureCount = totalTreasureCount(player);

  return (
    <div className="stage-workshop space-y-3">
      {/* 无框流金底线四页首：坊市货栈 / 摸鱼道场 / 本命法宝 / 装备工坊（移动端横滑零裁切） */}
      <div className="space-y-1.5 border-b border-white/[0.08]">
        <div className="flex items-center justify-between gap-2">
          <nav className="stage-subnav no-scrollbar !m-0 min-w-0 flex-1 flex-nowrap overflow-x-auto !border-0 !pb-0" aria-label="洞府分类">
            {progression.features.caveMarket ? (
              <button type="button" className="shrink-0 whitespace-nowrap" aria-pressed={tab === 'market'} onClick={() => setTab('market')}>
                坊市货栈
              </button>
            ) : null}
            {progression.features.idleDojo ? (
              <button type="button" className="shrink-0 whitespace-nowrap" aria-pressed={tab === 'dojo'} onClick={() => setTab('dojo')}>
                摸鱼道场
                {dojoReady ? <span className="ml-1 text-[10px] text-amber-300">●</span> : null}
              </button>
            ) : null}
            {progression.features.natalArtifact ? (
              <button type="button" className="shrink-0 whitespace-nowrap" aria-pressed={tab === 'artifact'} onClick={() => setTab('artifact')}>
                本命法宝
                {treasureCount > 0 ? (
                  <span className="ml-1 font-mono text-[10px] text-amber-300">·{treasureCount}</span>
                ) : !player.natalArtifact ? (
                  <span className="ml-1 text-[10px] text-emerald-300">●</span>
                ) : null}
              </button>
            ) : null}
            {progression.features.gearWorkshop ? (
              <button type="button" className="shrink-0 whitespace-nowrap" aria-pressed={tab === 'gear'} onClick={() => setTab('gear')}>
                装备工坊{player.pendingReroll && progression.features.gearWash ? '·待选' : ''}
              </button>
            ) : null}
          </nav>
          {!progression.features.natalArtifact ? (
            <span className="hidden shrink-0 items-center px-1.5 py-1 text-[11px] text-stone-500 sm:inline-flex">
              <InfoTip
                tone="stone"
                label="◦ 炼气六层 · 法宝与坊市"
                title="下一阶洞府启封"
                body="任意道友修炼至【炼气 6 层】或升至【Lv.45】（或再探 1 趟秘境）后，洞府将自动启封「本命法宝」与「坊市货栈」。"
              />
            </span>
          ) : !progression.features.gearForge ? (
            <span className="hidden shrink-0 items-center px-1.5 py-1 text-[11px] text-stone-500 sm:inline-flex">
              <InfoTip
                tone="stone"
                label="◦ 筑基 · 定向锻造"
                title="下一阶工坊启封"
                body="突破【筑基境】或渡过第 1 重破劫飞升后，装备工坊将开放「定向锻造」，同时解锁修炼塔与摸鱼连押。"
              />
            </span>
          ) : null}
        </div>
        {!progression.features.natalArtifact || (!progression.features.gearForge && tab !== 'gear') ? (
          <div className="flex items-center pb-1 text-[11px] text-stone-400 sm:hidden">
            {!progression.features.natalArtifact ? (
              <InfoTip
                tone="stone"
                label="◦ 炼气六层启封：法宝与坊市"
                title="下一阶洞府启封"
                body="任意道友修炼至【炼气 6 层】或升至【Lv.45】（或再探 1 趟秘境）后，洞府将自动启封「本命法宝」与「坊市货栈」。"
              />
            ) : (
              <InfoTip
                tone="stone"
                label="◦ 筑基启封：定向锻造"
                title="下一阶工坊启封"
                body="突破【筑基境】或渡过第 1 重破劫飞升后，装备工坊将开放「定向锻造」，同时解锁修炼塔与摸鱼连押。"
              />
            )}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 pb-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <ResourceArt itemId="equipment_fragments" preset={preset} />
            碎片 <b className="font-mono text-amber-200">{player.equipmentFragments ?? 0}</b>
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <ResourceArt itemId="enhance_stone" preset={preset} />
            {tItem('enhance_stone', preset)} <b className="font-mono text-amber-200">{player.enhanceStones ?? 0}</b>
          </span>
        </div>
      </div>

      {/* 内容区直接铺开，去除外层多余套娃边框 */}
      {tab === 'market' ? (
        <CaveMarketPanel player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
      ) : tab === 'dojo' ? (
        <IdleDojoPanel
          player={player}
          setPlayer={setPlayer}
          pushNotice={pushNotice}
          onClearNotice={onClearNotice}
          onGear={onGear}
        />
      ) : tab === 'artifact' ? (
        <NatalArtifactPanel player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
      ) : (
        <div className="space-y-3 pb-10 sm:pb-4">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                ['enhance', '装备强化', progression.features.gearEnhance],
                ['forge', '定向锻造', progression.features.gearForge],
                ['wash', `词缀洗练${player.pendingReroll ? '·待选' : ''}`, progression.features.gearWash],
              ] as const
            )
              .filter(([, , open]) => open)
              .map(([gk, gl]) => (
                <button
                  key={gk}
                  type="button"
                  aria-pressed={effectiveGearMode === gk}
                  onClick={() => setGearMode(gk)}
                  className="btn-tablet px-3 py-1 text-xs"
                >
                  {gl}
                </button>
              ))}
            {!progression.features.gearForge ? (
              <span className="ml-1 text-[11px] text-stone-500">◦ 筑基境启定向锻造</span>
            ) : !progression.features.gearWash ? (
              <span className="ml-1 text-[11px] text-stone-500">◦ 开光境启词缀洗练</span>
            ) : null}
          </div>
          <section className="stage-surface stage-workbench">
            {effectiveGearMode === 'enhance' ? (
              <EnhanceWorkbench player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
            ) : effectiveGearMode === 'forge' ? (
              <>
                <header className="workshop-section-heading">
                  <div>
                    <h3>定向锻造</h3>
                    <span>补齐核心六槽与套装词缀</span>
                  </div>
                  <BagCleanup player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
                </header>
                <EquipmentForgePanel player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
                <MedicChoice player={player} setPlayer={setPlayer} />
                {progression.features.dungeonsTower ? (
                  <button type="button" className="stage-text-link" onClick={onGear}>
                    去猎装攒碎片 ›
                  </button>
                ) : null}
              </>
            ) : (
              <>
                {player.sealStamp ? <SealStampBanner player={player} /> : null}
                <header className="stage-panel-heading">
                  <strong>选择加工装备</strong>
                  <span>{items.length} 件 · 包含已穿戴装备</span>
                </header>
                {items.length ? (
                  <>
                    <div className="stage-workshop-items">
                      {items.map((item) => (
                        <div key={item.id}>
                          <EquipBagCell
                            item={item}
                            preset={preset}
                            worn={wearerByItemId.has(item.id)}
                            wearerLabel={wearerByItemId.get(item.id)}
                            selected={item.id === selected?.id}
                            powerScale={heroPowerScale}
                            onSelect={() => setSelectedId(item.id)}
                          />
                        </div>
                      ))}
                    </div>
                    {selected ? (
                      <div className="stage-workshop-selected" key={selected.id}>
                        <div className="space-y-1.5">
                          {wearerByItemId.has(selected.id) ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
                              ✦ 穿戴中 · {wearerByItemId.get(selected.id)}
                            </span>
                          ) : null}
                          <EquipTooltip item={selected} preset={preset} powerScale={heroPowerScale} />
                        </div>
                        <EquipCraftPanel
                          player={player}
                          item={selected}
                          setPlayer={setPlayer}
                          notice={pushNotice}
                          onGone={() => setSelectedId(null)}
                        />
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="stage-empty">还没有可加工的词缀装备。先去副本获得装备。</p>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
