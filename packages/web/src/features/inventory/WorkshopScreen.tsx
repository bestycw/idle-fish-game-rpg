import { tItem, resolveWorldPreset, getGameProgression, getIdleDojoView, totalTreasureCount, type PlayerState } from '@moyu/game-core';
import { useState } from 'react';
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
  onGear,
  onBag,
}: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  tab?: 'market' | 'dojo' | 'artifact' | 'gear';
  onTab?: (next: 'market' | 'dojo' | 'artifact' | 'gear') => void;
  pushNotice: (message: string) => void;
  onGear: () => void;
  onBag?: () => void;
}) {
  const preset = resolveWorldPreset(player);
  const progression = getGameProgression(player);
  const [localTab, setLocalTab] = useState<'market' | 'dojo' | 'artifact' | 'gear'>('artifact');
  const rawTab = controlledTab ?? localTab;
  const tab: 'market' | 'dojo' | 'artifact' | 'gear' =
    (rawTab === 'market' && !progression.features.caveMarket) ||
    (rawTab === 'gear' && !progression.features.gearWorkshop)
      ? player.natalArtifact
        ? 'dojo'
        : 'artifact'
      : rawTab;
  const setTab = (next: 'market' | 'dojo' | 'artifact' | 'gear') => {
    setLocalTab(next);
    onTab?.(next);
  };
  const [gearMode, setGearMode] = useState<'enhance' | 'forge' | 'wash'>('enhance');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const items = player.inventory.filter(
    (item) => item.affixes.length || item.conditions?.length || item.rareAffixes?.length,
  );
  const selected =
    items.find((item) => item.id === player.pendingReroll?.itemId) ??
    items.find((item) => item.id === selectedId) ??
    items[0];
  const dojo = getIdleDojoView(player);
  const dojoReady = dojo.readyHours > 0 || dojo.quickLeft > 0;
  const treasureCount = totalTreasureCount(player);

  return (
    <div className="stage-workshop space-y-3">
      {/* 无框流金底线四页首：坊市货栈 / 摸鱼道场 / 本命法宝 / 装备工坊 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08]">
        <nav className="stage-subnav !m-0 !border-0 !pb-0" aria-label="洞府分类">
          {progression.features.caveMarket ? (
            <button type="button" aria-pressed={tab === 'market'} onClick={() => setTab('market')}>
              坊市货栈
            </button>
          ) : null}
          <button type="button" aria-pressed={tab === 'dojo'} onClick={() => setTab('dojo')}>
            摸鱼道场
            {dojoReady ? <span className="ml-1 text-[10px] text-amber-300">●</span> : null}
          </button>
          <button type="button" aria-pressed={tab === 'artifact'} onClick={() => setTab('artifact')}>
            本命法宝
            {treasureCount > 0 ? (
              <span className="ml-1 font-mono text-[10px] text-amber-300">·{treasureCount}</span>
            ) : !player.natalArtifact ? (
              <span className="ml-1 text-[10px] text-emerald-300">●</span>
            ) : null}
          </button>
          {progression.features.gearWorkshop ? (
            <button type="button" aria-pressed={tab === 'gear'} onClick={() => setTab('gear')}>
              装备工坊{player.pendingReroll ? '·待选' : ''}
            </button>
          ) : null}
        </nav>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <ResourceArt itemId="equipment_fragments" preset={preset} />
            碎片 <b className="font-mono text-amber-200">{player.equipmentFragments ?? 0}</b>
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <ResourceArt itemId="enhance_stone" preset={preset} />
            {tItem('enhance_stone', preset)} <b className="font-mono text-amber-200">{player.enhanceStones ?? 0}</b>
          </span>
          {onBag ? (
            <button
              type="button"
              onClick={onBag}
              className="hidden text-muted-foreground underline-offset-4 hover:text-amber-200 hover:underline md:inline"
            >
              行囊
            </button>
          ) : null}
        </div>
      </div>

      {/* 内容区直接铺开，去除外层多余套娃边框 */}
      {tab === 'market' ? (
        <CaveMarketPanel player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
      ) : tab === 'dojo' ? (
        <IdleDojoPanel player={player} setPlayer={setPlayer} pushNotice={pushNotice} onGear={onGear} />
      ) : tab === 'artifact' ? (
        <NatalArtifactPanel player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 text-xs">
            {(
              [
                ['enhance', '装备强化'],
                ['forge', '定向锻造'],
                ['wash', `词缀洗练${player.pendingReroll ? '·待选' : ''}`],
              ] as const
            ).map(([gk, gl]) => (
              <button
                key={gk}
                type="button"
                aria-pressed={gearMode === gk}
                onClick={() => setGearMode(gk)}
                className="btn-tablet px-3 py-1 text-xs"
              >
                {gl}
              </button>
            ))}
          </div>
          <section className="stage-surface stage-workbench">
            {gearMode === 'enhance' ? (
              <EnhanceWorkbench player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
            ) : gearMode === 'forge' ? (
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
                <button type="button" className="stage-text-link" onClick={onGear}>
                  去猎装攒碎片 ›
                </button>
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
                            selected={item.id === selected?.id}
                            onSelect={() => setSelectedId(item.id)}
                          />
                        </div>
                      ))}
                    </div>
                    {selected ? (
                      <div className="stage-workshop-selected" key={selected.id}>
                        <EquipTooltip item={selected} preset={preset} />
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
