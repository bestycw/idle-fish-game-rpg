import { encounterDisplayTier, type EncounterRuleBrief } from '@moyu/game-core';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { EncounterRuleBriefList } from './EncounterRuleBriefList';

type BattlePrepBriefProps = {
  encounterId: string;
  encounterName: string;
  modifierLabels: string[];
  rules?: readonly EncounterRuleBrief[];
  resonanceLabels: string[];
  prepHint?: string;
};

type PrepPanel = 'hint' | 'mods' | 'res' | null;

function MetaIconButton({
  active,
  label,
  title,
  expanded,
  onClick,
  className,
}: {
  active: boolean;
  label: string;
  title: string;
  expanded?: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border px-1.5 font-mono text-[10px] font-semibold leading-none transition',
        active
          ? 'border-primary/70 bg-primary/20 text-primary'
          : 'border-border/70 bg-muted/40 text-muted-foreground hover:border-primary/45 hover:text-foreground',
        className,
      )}
    >
      {label}
    </button>
  );
}

/** 战前情报：单行关名 + 图标条，详情按需展开（不占布阵空间） */
export function BattlePrepBrief({
  encounterId,
  encounterName,
  modifierLabels,
  rules,
  resonanceLabels,
  prepHint,
}: BattlePrepBriefProps) {
  const [panel, setPanel] = useState<PrepPanel>(null);
  const tier = encounterDisplayTier(encounterId);
  const danger = !!rules?.length;

  const toggle = (next: PrepPanel) => {
    setPanel((cur) => (cur === next ? null : next));
  };

  useEffect(() => {
    if (!prepHint || danger) return;
    const key = `moyu_prep_hint_seen_${encounterId}`;
    try {
      if (!localStorage.getItem(key)) {
        setPanel('hint');
        localStorage.setItem(key, '1');
      }
    } catch {
      /* private mode */
    }
  }, [danger, encounterId, prepHint]);

  return (
    <div
      className={cn(
        'battle-prep-brief shrink-0 space-y-1.5 rounded-lg border px-2 py-1.5',
        tier === 'boss'
          ? 'border-amber-400/40 bg-amber-100/20 shadow-[inset_0_1px_0_rgba(251,191,36,0.12)]'
          : tier === 'elite'
            ? 'border-rose-400/35 bg-rose-100/15 shadow-[inset_0_1px_0_rgba(244,63,94,0.08)]'
            : 'border-transparent',
      )}
    >
      <div className="flex items-center gap-2">
        <h2 className="font-display flex min-w-0 flex-1 items-center gap-1.5 truncate text-lg leading-tight tracking-wide">
          {tier === 'boss' ? (
            <span className="shrink-0 rounded border border-amber-400/50 bg-amber-100/55 px-1 py-0.5 font-mono text-[9px] font-semibold text-amber-800">
              首领
            </span>
          ) : tier === 'elite' ? (
            <span className="shrink-0 rounded border border-rose-400/45 bg-rose-100/55 px-1 py-0.5 font-mono text-[9px] font-semibold text-rose-800">
              精锐
            </span>
          ) : null}
          <span className="truncate">{encounterName}</span>
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          {modifierLabels.length > 0 ? (
            <MetaIconButton
              active={panel === 'mods'}
              expanded={panel === 'mods'}
              label={danger ? `规则 ${rules.length}` : modifierLabels.length > 1 ? `缀${modifierLabels.length}` : '缀'}
              title={danger ? '险境规则' : '遭遇词缀'}
              onClick={() => toggle('mods')}
              className={danger ? 'h-11 px-2' : 'border-amber-500/40 text-amber-800/90'}
            />
          ) : null}
          {resonanceLabels.length > 0 ? (
            <MetaIconButton
              active={panel === 'res'}
              label="鸣"
              title="阵型共鸣"
              onClick={() => toggle('res')}
              className="border-teal-500/40 text-teal-800/90"
            />
          ) : null}
          {prepHint ? (
            <MetaIconButton
              active={panel === 'hint'}
              label="?"
              title="战前攻略"
              onClick={() => toggle('hint')}
            />
          ) : null}
        </div>
      </div>

      {panel === 'mods' ? danger ? <EncounterRuleBriefList rules={rules} /> : (
        <div className="rounded-lg border border-amber-500/30 bg-amber-100/20 px-2.5 py-2">
          <p className="mb-1 font-mono text-[9px] tracking-widest text-amber-800/70">遭遇词缀</p>
          <ul className="space-y-0.5 font-mono text-[11px] leading-snug text-amber-800/90">
            {modifierLabels.map((l) => (
              <li key={l}>· {l}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {panel === 'res' ? (
        <div className="rounded-lg border border-teal-500/30 bg-teal-100/15 px-2.5 py-2">
          <p className="mb-1 font-mono text-[9px] tracking-widest text-teal-800/70">阵型共鸣</p>
          <ul className="space-y-0.5 font-mono text-[11px] leading-snug text-teal-800/90">
            {resonanceLabels.map((l) => (
              <li key={l}>· {l}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {panel === 'hint' && prepHint ? (
        <div className="rounded-lg border border-primary/35 bg-primary/10 px-2.5 py-2">
          <p className="mb-1 font-mono text-[9px] tracking-widest text-primary/80">战前攻略</p>
          <p className="font-mono text-[11px] leading-relaxed text-foreground/90">{prepHint}</p>
        </div>
      ) : null}
    </div>
  );
}
