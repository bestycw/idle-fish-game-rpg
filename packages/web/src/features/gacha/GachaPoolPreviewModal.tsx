import {
  CORE_BODY_IDS,
  RIVER_ERAS,
  RARITY_LABELS,
  SOUL_ASPECT_REGISTRY,
  gachaPoolIds,
  getTemplate,
  isOwned,
  normalizeSoulAspects,
  riverEraForTemplate,
  roleLabel,
  type PlayerState,
  type RiverEra,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { cn } from '@/lib/utils';
import { rarityNameTone } from '@/lib/tones';
import { InkPortrait } from '@/components/game/InkArt';
import { GachaSkillPanel } from './GachaSkillPanel';

const CORE_BODY_ID_SET = new Set<string>(CORE_BODY_IDS);

type GachaPoolPreviewModalProps = {
  player: PlayerState;
  banner?: 'core' | 'aspect';
  open: boolean;
  onClose: () => void;
};

/** 卡池伙伴/法相一览 + 招牌技（严格与真实可抽池 100% 同步，绝不掺杂未实装幽灵角色） */
export function GachaPoolPreviewModal({ player, banner = 'core', open, onClose }: GachaPoolPreviewModalProps) {
  const ids = useMemo(
    () => gachaPoolIds(player).filter((id) => CORE_BODY_ID_SET.has(id)),
    [player],
  );
  const byEra = useMemo(() => {
    const map = new Map<RiverEra, string[]>();
    for (const era of RIVER_ERAS) map.set(era, []);
    for (const id of ids) {
      const era = riverEraForTemplate(id);
      map.get(era)?.push(id);
    }
    return map;
  }, [ids]);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedAspectId, setSelectedAspectId] = useState<string | null>(null);
  useDialogKeyboard(open, onClose);

  const ownedAspects = useMemo(() => normalizeSoulAspects(player).owned, [player]);
  const activeId = selected && ids.includes(selected) ? selected : (ids[0] ?? null);
  const active = activeId ? getTemplate(activeId) : undefined;
  const activeAspect =
    SOUL_ASPECT_REGISTRY.find((a) => a.id === selectedAspectId) ?? SOUL_ASPECT_REGISTRY[0];

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center sm:items-center sm:p-4">
      <button type="button" aria-label="关闭" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className="relative flex max-h-[min(88vh,38rem)] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-primary/25 bg-card sm:rounded-2xl"
        role="dialog"
        aria-modal
        aria-label={banner === 'aspect' ? '法相卷宗' : '寻访卷宗'}
      >
        <header className="shrink-0 border-b border-border/50 px-4 py-3">
          <p className="font-mono text-[10px] tracking-[0.2em] text-primary/75">
            {banner === 'aspect' ? `诸圣法相池 · 共 ${SOUL_ASPECT_REGISTRY.length} 尊` : `名宿寻访池 · 共 ${ids.length} 位`}
          </p>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg">
              {banner === 'aspect' ? '诸圣法相名录' : '寻访名宿名录'}
            </h2>
            <button type="button" onClick={onClose} className="min-h-[36px] px-2.5 py-1 text-sm text-primary">关闭</button>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {banner === 'aspect'
              ? '点选查看法相词条与定位 · 已唤醒会标注'
              : '本卷共录 35 位历代名宿 · 点选查看招牌绝学'}
          </p>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-6 pt-3">
          {banner === 'aspect' ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {SOUL_ASPECT_REGISTRY.map((a) => {
                  const has = Boolean(ownedAspects[a.id]);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setSelectedAspectId(a.id)}
                      className={cn(
                        'rounded-md border px-2 py-1 text-left transition',
                        activeAspect?.id === a.id
                          ? 'border-primary/50 bg-primary/10'
                          : 'border-border/50 bg-card/40 hover:border-primary/30',
                      )}
                    >
                      <span className={cn('font-display text-xs', rarityNameTone(a.rarity))}>{a.name}</span>
                      <span className="ml-1 font-mono text-[9px] text-muted-foreground">
                        {RARITY_LABELS[a.rarity]}
                        {has ? ' · 已醒' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
              {activeAspect ? (
                <div className="flex items-start gap-3 rounded-xl border border-amber-400/25 bg-black/30 p-3 text-xs">
                  <InkPortrait
                    id={activeAspect.id}
                    fallbackGlyph={activeAspect.name.slice(0, 1)}
                    alt={activeAspect.name}
                    highlight={activeAspect.rarity === 'legendary'}
                    transparentFallback
                    className="h-16 w-16 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className={cn('font-display text-sm', rarityNameTone(activeAspect.rarity))}>
                        {activeAspect.name}
                      </strong>
                      <span className="font-mono text-[10px] text-amber-300/85">{activeAspect.shortTitle}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-stone-300">{activeAspect.rankCopy[0]}</p>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="space-y-3">
                {RIVER_ERAS.map((era) => {
                  const eraIds = byEra.get(era) ?? [];
                  if (!eraIds.length) return null;
                  return (
                    <section key={era}>
                      <p className="mb-1.5 font-mono text-[10px] tracking-[0.18em] text-primary/70">{era}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {eraIds.map((id) => {
                          const t = getTemplate(id);
                          if (!t) return null;
                          const owned = isOwned(player, id);
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setSelected(id)}
                              className={cn(
                                'rounded-md border px-2 py-1 text-left transition',
                                activeId === id
                                  ? 'border-primary/50 bg-primary/10'
                                  : 'border-border/50 bg-card/40 hover:border-primary/30',
                              )}
                            >
                              <span className={cn('font-display text-xs', rarityNameTone(t.rarity))}>{t.name}</span>
                              <span className="ml-1 font-mono text-[9px] text-muted-foreground">
                                {RARITY_LABELS[t.rarity]}
                                {owned ? ' · 已有' : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>

              {active ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-muted-foreground">
                    {roleLabel(active.role)} · {active.name}
                  </p>
                  <GachaSkillPanel templateId={active.id} player={player} preview={!isOwned(player, active.id)} />
                </div>
              ) : null}
            </>
          )}
        </div>

        <footer className="shrink-0 border-t border-border/40 p-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-lg border border-border/60 py-2.5 font-display text-sm text-foreground hover:border-primary/40"
          >
            返回寻访
          </button>
        </footer>
      </div>
    </div>
  );
}
