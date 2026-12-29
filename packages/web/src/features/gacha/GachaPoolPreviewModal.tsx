import {
  RIVER_ERAS,
  RARITY_LABELS,
  gachaPoolIds,
  getTemplate,
  isOwned,
  riverEraForTemplate,
  roleLabel,
  type PlayerState,
  type RiverEra,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { cn } from '@/lib/utils';
import { rarityNameTone } from '@/lib/tones';
import { GachaSkillPanel } from './GachaSkillPanel';

type GachaPoolPreviewModalProps = {
  player: PlayerState;
  open: boolean;
  onClose: () => void;
};

/** 卡池伙伴一览 + 招牌技（抽前可查阅，类似阴阳师图鉴/预览） */
export function GachaPoolPreviewModal({ player, open, onClose }: GachaPoolPreviewModalProps) {
  const ids = useMemo(() => gachaPoolIds(player), [player]);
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
  useDialogKeyboard(open, onClose);

  const activeId = selected ?? ids[0] ?? null;
  const active = activeId ? getTemplate(activeId) : undefined;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center sm:items-center sm:p-4">
      <button type="button" aria-label="关闭" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className="relative flex max-h-[min(88vh,36rem)] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-primary/25 bg-card sm:rounded-2xl"
        role="dialog"
        aria-modal
        aria-label="寻访卷宗"
      >
        <header className="shrink-0 border-b border-border/50 px-4 py-3">
          <p className="font-mono text-[10px] tracking-[0.2em] text-primary/75">常驻池</p>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg">可召唤伙伴</h2>
            <button type="button" onClick={onClose} className="px-2 py-1 text-sm text-primary">关闭</button>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">点选查看招牌技 · 已拥有会标注</p>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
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
        </div>

        <footer className="shrink-0 border-t border-border/40 p-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-lg border border-border/60 py-2.5 font-display text-sm text-foreground hover:border-primary/40"
          >
            返回召唤
          </button>
        </footer>
      </div>
    </div>
  );
}
