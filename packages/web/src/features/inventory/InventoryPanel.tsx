import {
  CORE_EQUIP_SLOTS,
  characterPower,
  displayCharacterPower,
  getGameProgression,
  isItemUnseen,
  artOn, setArt,
  markItemSeen,
  resolveWorldPreset,
  toggleEquipmentFavorite,
  tryDisassemble,
  wornItemIds,
  type Equipment,
  type PlayerState,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { EquipBagCell } from './EquipBagCell';
import { EquipCraftPanel } from './EquipCraftPanel';
import { EquipTooltip } from './EquipTooltip';
import { BagCleanup } from './BagCleanup';
import { InventoryItemActions, DisassembleConfirmation } from './InventoryItemActions';
import { StackedItemLedger } from './StackedItemLedger';

const BAG_COLS = 8;
const BAG_MIN_ROWS = 5;

type InventoryPanelProps = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onBack: () => void;
  pushNotice: (msg: string) => void;
  onOpenGear?: () => void;
  onOpenWorkshop?: () => void;
  onOpenDojo?: () => void;
};

function allEquippedIds(player: PlayerState): Set<string> {
  return wornItemIds(player);
}

export function InventoryPanel({
  player,
  setPlayer,
  onBack,
  pushNotice,
  onOpenGear,
  onOpenWorkshop,
  onOpenDojo,
}: InventoryPanelProps) {
  const preset = resolveWorldPreset(player);
  const progression = getGameProgression(player);
  const [openId, setOpenId] = useState<string | null>(null);
  const [craftOpen, setCraftOpen] = useState(false);
  const [disassembleId, setDisassembleId] = useState<string | null>(null);
  const dismantling = player.inventory.find(item => item.id === disassembleId);
  const equippedIds = useMemo(() => allEquippedIds(player), [player]);
  const heroPowerScale = useMemo(
    () => displayCharacterPower(player, 'hero') / Math.max(1, characterPower(player, 'hero')),
    [player],
  );
  const unequipped = useMemo(
    () =>
      [...player.inventory.filter((e) => CORE_EQUIP_SLOTS.includes(e.slot) && !equippedIds.has(e.id))].reverse(),
    [player.inventory, equippedIds],
  );
  const selected = unequipped.find((e) => e.id === openId) ?? null;
  useDialogKeyboard(Boolean(selected) && !disassembleId, () => setOpenId(null));

  const cellCount =
    unequipped.length <= 8
      ? Math.max(10, Math.ceil(Math.max(unequipped.length, 1) / 5) * 5)
      : Math.max(
          BAG_COLS * BAG_MIN_ROWS,
          Math.ceil(Math.max(unequipped.length, 1) / BAG_COLS) * BAG_COLS,
        );
  const cells: Array<Equipment | undefined> = Array.from(
    { length: cellCount },
    (_, i) => unequipped[i],
  );

  const onDisassemble = (itemId: string) => {
    setPlayer((p) => {
      const r = tryDisassemble(p, itemId);
      pushNotice(r.message);
      return r.ok ? r.state : p;
    });
    setOpenId(null);
  };

  const renderInspectPanel = (activeItem: Equipment, isMobileSheet: boolean) => (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2">
        <strong className="font-display text-sm text-amber-100">装备检视</strong>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={Boolean(activeItem.favorite)}
            onClick={() => setPlayer((previous) => toggleEquipmentFavorite(previous, activeItem.id))}
            className={cn(
              'rounded border px-2 py-1 text-xs transition',
              activeItem.favorite
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-white/15 bg-white/[0.04] text-stone-300 hover:text-amber-200',
            )}
            title={activeItem.favorite ? '取消收藏保护' : '收藏保护（防误分解）'}
          >
            {activeItem.favorite ? '★ 已保护' : '☆ 保护'}
          </button>
          {isMobileSheet ? (
            <button
              type="button"
              onClick={() => setOpenId(null)}
              className="btn-subtle px-2.5 py-1 text-xs"
            >
              关闭
            </button>
          ) : null}
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
        <EquipTooltip item={activeItem} preset={preset} powerScale={heroPowerScale} />
        {craftOpen && progression.features.gearWash && activeItem.affixes.length > 0 ? (
          <div className="rounded-lg border border-amber-400/30 bg-white/[0.03] p-2.5 text-xs">
            <EquipCraftPanel
              player={player}
              item={activeItem}
              setPlayer={setPlayer}
              notice={pushNotice}
              onGone={() => setOpenId(null)}
            />
          </div>
        ) : null}
      </div>
      {/* 常驻吸底单手操作栏：手机 375px 与桌面 1440×900 均零滚屏直接点「装备 / 洗练 / 分解」 */}
      <footer className="shrink-0 space-y-2 border-t border-white/12 bg-[#0a151c]/98 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-8px_20px_rgba(0,0,0,0.45)]">
        <InventoryItemActions
          player={player}
          item={activeItem}
          setPlayer={setPlayer}
          pushNotice={pushNotice}
          onGone={() => setOpenId(null)}
          compactBar
        />
        <div className="flex items-center justify-between gap-2 pt-0.5">
          {progression.features.gearWash && activeItem.affixes.length > 0 ? (
            <button
              type="button"
              onClick={() => setCraftOpen((v) => !v)}
              className="rounded border border-amber-400/35 bg-amber-500/12 px-2.5 py-1.5 font-mono text-xs text-amber-200 transition hover:bg-amber-500/20"
            >
              {craftOpen ? '收起洗练' : '词缀洗练'}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            disabled={Boolean(activeItem.favorite) && !artOn(player, activeItem.id)}
            onClick={() => {
              if (artOn(player, activeItem.id)) {
                setPlayer((current) => setArt(current, activeItem.id));
                return;
              }
              setOpenId(null);
              setDisassembleId(activeItem.id);
            }}
            className="rounded border border-rose-400/35 bg-rose-950/35 px-3 py-1.5 font-mono text-xs text-rose-200 transition hover:bg-rose-900/50 disabled:opacity-40"
          >
            {artOn(player, activeItem.id)
              ? '解除特性'
              : activeItem.favorite
                ? '已保护'
                : '分解此件'}
          </button>
        </div>
      </footer>
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="btn-subtle px-2.5 py-1 text-xs"
          >
            ← 返回
          </button>
          <h2 className="font-display text-lg tracking-wide sm:text-xl">行囊</h2>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {unequipped.length}/{cellCount}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <BagCleanup player={player} setPlayer={setPlayer} pushNotice={pushNotice} />
          {onOpenGear ? (
            <button
              type="button"
              onClick={onOpenGear}
              className="font-mono text-[11px] tracking-wide text-muted-foreground/85 transition hover:text-amber-200"
            >
              {progression.features.dungeonsTower ? '去刷装备 ›' : '去秘境寻宝 ›'}
            </button>
          ) : null}
        </div>
      </div>

      <StackedItemLedger player={player} onOpenWorkshop={onOpenWorkshop} onOpenDojo={onOpenDojo} />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_21rem]">
        <div
          className={cn(
            'min-h-0 overflow-y-auto overflow-x-hidden rounded-lg border border-border p-2.5',
            'bg-card shadow-[inset_0_2px_12px_rgba(0,0,0,0.55)]',
          )}
        >
          {unequipped.length === 0 ? (
            <div className="flex h-full min-h-40 flex-col items-center justify-center px-6 py-10 text-center">
              <span className="size-2 rotate-45 border border-amber-700/50 bg-amber-900/40" />
              <p className="font-display mt-3 text-lg tracking-wide text-foreground/50">空囊</p>
              <p className="mt-1 text-[12px] text-muted-foreground">灵器入袋后，点格子检视。</p>
              {onOpenGear ? (
                <button type="button" className="mt-3 text-sm text-primary" onClick={onOpenGear}>
                  {progression.features.dungeonsTower ? '进入猎装秘境 ›' : '踏入山海秘境 ›'}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-[repeat(auto-fill,3.5rem)]">
              {cells.map((item, i) => {
                if (!item) {
                  return <EquipBagCell key={`empty-${i}`} />;
                }
                const open = item.id === openId;
                return (
                  <div key={item.id} className="min-w-0 w-full">
                    <EquipBagCell
                      item={item}
                      preset={preset}
                      selected={open}
                      powerScale={heroPowerScale}
                      unseen={isItemUnseen(player, item.id)}
                      onSelect={() => {
                        setPlayer((p) => markItemSeen(p, item.id));
                        setCraftOpen(false);
                        setOpenId((cur) => (cur === item.id ? null : item.id));
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 桌面端常驻右侧装备检视与操作面板（严格限高在视口内，sticky 底栏零腰斩裁切） */}
        <aside className="hidden max-h-[calc(100dvh-9.5rem)] min-h-0 flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0e1920]/95 md:flex">
          {selected ? (
            renderInspectPanel(selected, false)
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center text-xs text-stone-400">
              <p className="font-display text-sm text-stone-300">灵器检视台</p>
              <p className="mt-1.5">点选左侧任意装备即可查看完整词缀、穿戴对比与分解强化。</p>
            </div>
          )}
        </aside>
      </div>

      {/* 移动端居中/底部抽屉式装备检视（高于底栏且内部可滚，绝不腰斩裁切、绝不压底栏） */}
      {selected && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[115] flex items-end justify-center bg-black/70 p-2 backdrop-blur-sm md:hidden"
              role="presentation"
              onClick={() => setOpenId(null)}
            >
              <section
                role="dialog"
                aria-modal="true"
                aria-label="装备检视"
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[84dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-amber-400/30 bg-[#0e1a21] shadow-2xl"
              >
                {renderInspectPanel(selected, true)}
              </section>
            </div>,
            document.body,
          )
        : null}

      {dismantling ? (
        <DisassembleConfirmation
          name={dismantling.name}
          scavenged={dismantling.scavenged}
          onCancel={() => setDisassembleId(null)}
          onConfirm={() => {
            onDisassemble(dismantling.id);
            setDisassembleId(null);
          }}
        />
      ) : null}
    </div>
  );
}
