import {
  ALLY_BATTLE_ROWS,
  ENEMY_BATTLE_ROWS,
  displayStat,
  formatStat,
  isLiving,
  rowLabel,
  rowOf,
  statusLabel,
  type BattleState,
  type GridSlot,
  type UnitRuntime,
} from '@moyu/game-core';
import { statusToneKey, unitAt } from '../shared/unitViews';
import { InkPortrait } from '@/components/game/InkArt';
import { cn } from '@/lib/utils';
import {
  battleCellKey,
  type BattleCellFloat,
  type BattleCellFx,
} from './battleGridFx';
import { specTone } from '@/lib/tones';

const COL_LABELS = ['左列', '中列', '右列'];

function EnemyEmblemSvg({ unit, compact }: { unit: UnitRuntime; compact?: boolean }) {
  const size = compact ? 15 : 17;
  const name = unit.name;
  if (unit.rank === 'boss') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 17L6 7l4 4 2-6 2 6 4-4 2 10H4Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" fill="currentColor" fillOpacity="0.22" />
        <path d="M7 20h10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (/傀|俑|碑|阵|灵/.test(name)) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <polygon points="12,3 20,12 12,21 4,12" stroke="currentColor" strokeWidth="1.6" fill="currentColor" fillOpacity="0.18" />
        <circle cx="12" cy="12" r="2.6" fill="currentColor" />
      </svg>
    );
  }
  if (/雷|蜂|电|狐|妖|兽|狼|龙/.test(name)) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M13 2L5 14h6l-1 8 9-12h-6l0-8Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" fill="currentColor" fillOpacity="0.22" />
      </svg>
    );
  }
  if (/盾|铁|甲|卫|壁/.test(name)) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 3l7 3v5c0 4.6-2.9 8.2-7 10-4.1-1.8-7-5.4-7-10V6l7-3Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" fill="currentColor" fillOpacity="0.18" />
        <path d="M12 7v9M8.5 11h7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 19L19 5M14 5h5v5M5 5l5 5M14 14l5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function HpBar({
  unit,
  slot,
  side,
  compact,
}: {
  unit: UnitRuntime;
  slot: GridSlot;
  side: 'enemy' | 'ally';
  compact?: boolean;
}) {
  const pct = unit.maxHp > 0
    ? Math.min(100, Math.max(0, (unit.hp / unit.maxHp) * 100))
    : 0;
  const down = !isLiving(unit);
  const fillTone =
    side === 'enemy'
      ? pct <= 25
        ? 'bg-[#7f1d1d]'
        : pct <= 55
          ? 'bg-[#b45309]'
          : 'bg-gradient-to-r from-[#991b1b] to-[#c2410c]'
      : pct <= 25
        ? 'bg-[#a84640]'
        : pct <= 50
          ? 'bg-[#946b32]'
          : 'bg-gradient-to-r from-[#1f6b54] to-[#2e8568]';
  const displayName = unit.name === '主角' ? '云行者' : unit.name.replace('主角·', '');
  const portraitId = unit.isHero ? 'hero' : unit.templateId;
  return (
    <div className="flex items-center gap-1.5">
      {side === 'ally' ? (
        <InkPortrait
          id={portraitId}
          fallbackGlyph={displayName.slice(0, 1)}
          alt={displayName}
          highlight={false}
          className={cn(
            'shrink-0 rounded-[5px] border border-emerald-400/40',
            compact ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-8 w-8',
            down && 'grayscale opacity-50',
          )}
          glyphClassName="text-[11px]"
        />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            'flex shrink-0 items-center justify-center rounded-[5px] border',
            compact ? 'h-7 w-7 sm:h-8 sm:w-8' : 'h-8 w-8',
            unit.rank === 'boss'
              ? 'border-amber-400/75 bg-gradient-to-br from-rose-950 via-[#42141a] to-amber-950 text-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.38)]'
              : unit.rank === 'elite'
                ? 'border-rose-400/60 bg-gradient-to-br from-rose-950 to-[#271217] text-rose-200'
                : 'border-rose-400/35 bg-gradient-to-br from-[#2c171b] to-[#1a1014] text-rose-300/95',
            down && 'grayscale opacity-45',
          )}
        >
          <EnemyEmblemSvg unit={unit} compact={compact} />
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center justify-between gap-1 leading-none">
          <span
            className={cn(
              'min-w-0 truncate font-display text-[11px] font-semibold tracking-tight sm:text-xs',
              unit.rank === 'boss' ? 'text-amber-200' : side === 'enemy' ? 'text-rose-100/95' : 'text-stone-100',
              down && 'line-through opacity-60',
            )}
          >
            {displayName}
          </span>
          {down ? (
            <span className="shrink-0 font-mono text-[9px] font-semibold text-rose-300">倒下</span>
          ) : null}
        </div>
        <div
          className={cn('battle-unit-health battle-unit-health--stacked relative w-full overflow-hidden rounded-sm', compact ? 'h-3.5 sm:h-4' : 'h-4')}
          role="progressbar"
          aria-label={`${displayName}生命`}
          aria-valuemin={0}
          aria-valuemax={displayStat(Math.max(0, unit.maxHp))}
          aria-valuenow={displayStat(Math.max(0, Math.min(unit.maxHp, unit.hp)))}
          aria-valuetext={down ? '已倒下' : `${formatStat(unit.hp)}/${formatStat(unit.maxHp)}`}
          title={`${displayName} · 生命 ${formatStat(unit.hp)}/${formatStat(unit.maxHp)}`}
        >
          <div
            className={cn('absolute inset-y-0 left-0 transition-[width] duration-200', fillTone)}
            style={{ width: `${pct}%` }}
          />
          <div className="absolute inset-0 flex items-center justify-center overflow-hidden px-0.5">
            <span className="truncate font-mono text-[8.5px] font-semibold leading-none tabular-nums text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)] sm:text-[10px]">
              {formatStat(Math.max(0, unit.hp), { compact: true })}/{formatStat(Math.max(0, unit.maxHp), { compact: true })}
            </span>
          </div>
          <span className="sr-only">{slot}</span>
        </div>
      </div>
    </div>
  );
}

function unitCellFrame(unit: UnitRuntime, side: 'enemy' | 'ally'): string {
  return cn('battle-unit-frame', `battle-unit-frame--${side}`, unit.rank === 'boss' && 'battle-unit-frame--boss');
}

function QiBar({ unit }: { unit: UnitRuntime }) {
  const current = Math.max(0, Math.min(unit.maxQi, unit.qi));
  const pct = unit.maxQi > 0 ? current / unit.maxQi * 100 : 0;
  return (
    <div className="battle-unit-energy" role="progressbar"
      aria-label={`${unit.name}能量`} aria-valuemin={0}
      aria-valuemax={Math.max(0, unit.maxQi)} aria-valuenow={current}
      title={`能量 ${current}/${unit.maxQi}`}>
      <span className="battle-unit-energy-fill" style={{ width: `${pct}%` }} />
      <span className="battle-unit-energy-value">{Math.floor(current)}/{Math.round(unit.maxQi)}</span>
    </div>
  );
}

const FX_CLASS: Record<BattleCellFx['kind'], string> = {
  hit: 'battle-cell-fx-hit',
  crit: 'battle-cell-fx-crit',
  heal: 'battle-cell-fx-heal',
  block: 'battle-cell-fx-block',
  dodge: 'battle-cell-fx-dodge',
  down: 'battle-cell-fx-down',
  cast: 'battle-cell-fx-cast',
  shield: 'battle-cell-fx-shield',
};

/** 有无 buff / 气条时框高一致：状态条与气条恒定占位，不随内容伸缩 */
function cellMinHeight(side: 'enemy' | 'ally', compact?: boolean): string {
  if (compact) return 'min-h-[2.75rem]';
  return side === 'ally' ? 'min-h-[5.25rem]' : 'min-h-[4.5rem]';
}

function GridCell({
  slot,
  unit,
  side,
  compact,
  cellFx,
  cellFloats,
}: {
  slot: GridSlot;
  unit: UnitRuntime | undefined;
  side: 'enemy' | 'ally';
  compact?: boolean;
  cellFx?: BattleCellFx;
  cellFloats?: BattleCellFloat[];
}) {
  const shellMin = cellMinHeight(side, compact);

  if (!unit) {
    return (
      <div
        className={cn(
          'battle-empty-slot flex flex-col items-center justify-center',
          shellMin,
        )}
      >
        <span className="font-mono text-[10px] text-muted-foreground/45">{slot}</span>
      </div>
    );
  }

  const down = !isLiving(unit);
  const statuses = unit.statuses.filter((s) => s.remaining > 0).slice(0, 3);
  const extraStatus = unit.statuses.filter((s) => s.remaining > 0).length - statuses.length;
  const showQi = side === 'ally' && !unit.shadeOf;

  return (
    <div className="relative min-w-0">
      {cellFloats?.map((f) => (
        <span
          key={f.id}
          className="pointer-events-none absolute -top-1 left-1/2 z-50 flex -translate-x-1/2 justify-center opacity-100"
        >
          <span
            className={cn(
              'battle-cell-float whitespace-nowrap rounded-md bg-[#070e12]/98 px-1.5 py-0.5 font-mono font-black tracking-tight tabular-nums opacity-100 ring-1 ring-white/30 shadow-[0_4px_14px_rgba(0,0,0,0.96)]',
              f.kind === 'crit'
                ? 'scale-105 text-[12px] text-amber-200 ring-amber-400/85 drop-shadow-[0_0_12px_rgba(245,158,11,0.95)] sm:text-[14px]'
                : 'text-[10.5px] sm:text-[12px]',
              f.kind === 'heal' && 'text-emerald-300 ring-emerald-400/60',
              f.kind === 'damage' && 'text-rose-100 ring-rose-400/75',
              f.kind === 'miss' && 'text-stone-300',
              f.kind === 'block' && 'text-sky-300 ring-sky-400/60',
            )}
          >
            {f.kind === 'crit' ? `⚡${f.text}` : f.text}
          </span>
        </span>
      ))}
      <div
        className={cn(
          'relative flex flex-col rounded border p-1 text-left transition-none',
          shellMin,
          unitCellFrame(unit, side),
          unit.shadeOf && 'battle-shade',
          down && 'battle-unit-down',
          cellFx && FX_CLASS[cellFx.kind],
        )}
        title={`格 ${slot} · ${rowLabel(rowOf(unit.slot))}`}
      >
        <HpBar unit={unit} slot={slot} side={side} compact={compact} />
        {showQi ? <QiBar unit={unit} /> : null}
        <div
          className="battle-unit-statuses flex min-h-0 flex-nowrap items-center gap-0.5 overflow-hidden"
          aria-label="状态"
        >
          {unit.shadeOf ? <span className="battle-shade-label">{side==='ally'?'随行影':'影卫'}</span> : unit.rank === 'boss' || unit.rank === 'elite' ? (
            <span className="battle-rank-label">{unit.rank === 'boss' ? '首领' : '精锐'}</span>
          ) : null}
          {!down && unit.shield > 0 ? (
            <span className={cn(specTone('shield'), 'shrink-0')} title={`护盾 ${formatStat(unit.shield)}`}>
              盾{formatStat(unit.shield, { compact: true })}
            </span>
          ) : null}
          {statuses.map((s) => (
            <span
              key={`${s.statusId}-${s.remaining}`}
              className={cn(specTone(statusToneKey(s.statusId)), 'shrink-0')}
              title={`${statusLabel(s.statusId)} · 剩 ${s.remaining} 动`}
            >
              {statusLabel(s.statusId)}
              {s.remaining > 1 ? `${s.remaining}` : ''}
            </span>
          ))}
          {extraStatus > 0 ? (
            <span className="shrink-0 text-[9px] text-muted-foreground">+{extraStatus}</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SideGrid({
  label,
  rows,
  units,
  side,
  compact,
  fx,
  floats,
}: {
  label: string;
  rows: typeof ALLY_BATTLE_ROWS;
  units: UnitRuntime[];
  side: 'enemy' | 'ally';
  compact?: boolean;
  fx?: Record<string, BattleCellFx>;
  floats?: BattleCellFloat[];
}) {
  return (
    <div className={cn('battle-side', `battle-side--${side}`)}>
      <p
        className={cn(
          'mb-1.5 font-mono text-[10px] tracking-[0.14em]',
          side === 'enemy' ? 'text-rose-300/90' : 'text-emerald-300/90',
        )}
      >
        {label}
        <span className="battle-side-count">存活 {units.filter(isLiving).length}/{units.length}</span>
      </p>
      {!compact ? (
        <div className="mb-1 grid grid-cols-3 gap-0.5 px-0.5 font-mono text-[9px] text-muted-foreground/50">
          {COL_LABELS.map((c) => (
            <span key={c} className="text-center">
              {c}
            </span>
          ))}
        </div>
      ) : null}
      <div className={cn('battle-formation-rows', compact ? 'space-y-1' : 'space-y-1.5')}>
        {rows.map(({ row, slots }) => (
          <div className="battle-formation-row" key={`${side}-${row}`}>
            <p className="mb-0.5 font-mono text-[9px] font-medium text-stone-400/90">
              {rowLabel(row)}
            </p>
            <div className={cn('battle-formation-slots grid grid-cols-3', compact ? 'gap-1' : 'gap-1.5')}>
              {slots.map((slot) => (
                <GridCell
                  key={slot}
                  slot={slot}
                  unit={unitAt(units, slot)}
                  side={side}
                  compact={compact}
                  cellFx={fx?.[battleCellKey(side, slot)]}
                  cellFloats={floats?.filter((f) => f.side === side && f.slot === slot)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 战前：仅敌方阵预览 */
export function BattleGridEnemyOnly({
  battle,
  compact = true,
}: {
  battle: BattleState;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-rose-500/20 bg-rose-100/15',
        compact ? 'p-2' : 'p-3',
      )}
    >
      <SideGrid
        label="敌方预览"
        rows={ENEMY_BATTLE_ROWS}
        units={battle.enemy.units}
        side="enemy"
        compact={compact}
      />
    </div>
  );
}

type BattleGridLayout = 'classic' | 'focus';

/** 战斗九宫：格位与布阵 1–9 一致；focus = 我方常驻可见，敌方可滚 */
export function BattleGrid({
  battle,
  compact,
  layout = 'classic',
  fx,
  floats,
}: {
  battle: BattleState;
  compact?: boolean;
  layout?: BattleGridLayout;
  fx?: Record<string, BattleCellFx>;
  floats?: BattleCellFloat[];
}) {
  if (layout === 'focus') {
    return (
      <div className="battle-arena">
        <div className="battle-arena-side battle-arena-side--enemy">
          <SideGrid
            label="敌方"
            rows={ENEMY_BATTLE_ROWS}
            units={battle.enemy.units}
            side="enemy"
            compact={compact}
            fx={fx}
            floats={floats}
          />
        </div>
        <div className="battle-arena-divider" aria-hidden="true">交锋</div>
        <div className="battle-arena-side battle-arena-side--ally">
          <SideGrid
            label="我方"
            rows={ALLY_BATTLE_ROWS}
            units={battle.player.units}
            side="ally"
            compact={compact}
            fx={fx}
            floats={floats}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'rounded-xl border border-border/80 bg-gradient-to-b from-card/60 to-card/30',
        compact ? 'p-2' : 'p-3 sm:p-4',
      )}
    >
      <SideGrid
        label="敌方"
        rows={ENEMY_BATTLE_ROWS}
        units={battle.enemy.units}
        side="enemy"
        compact={compact}
        fx={fx}
        floats={floats}
      />
      <div className={cn('flex items-center gap-2', compact ? 'my-1' : 'my-2')}>
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-border to-transparent" />
        <span className="font-mono text-[9px] tracking-widest text-muted-foreground">交锋</span>
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-border to-transparent" />
      </div>
      <SideGrid
        label="我方"
        rows={ALLY_BATTLE_ROWS}
        units={battle.player.units}
        side="ally"
        compact={compact}
        fx={fx}
        floats={floats}
      />
      {!compact ? (
        <p className="mt-2 text-center font-mono text-[9px] text-muted-foreground/60">
          同列对位 · 格位 1–9 与布阵页一致
        </p>
      ) : null}
    </div>
  );
}
