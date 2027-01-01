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
          highlight={unit.isHero}
          className={cn(
            'shrink-0 rounded-[4px] border border-emerald-400/35',
            compact ? 'h-6 w-6' : 'h-7 w-7',
            down && 'grayscale opacity-50',
          )}
          glyphClassName="text-[11px]"
        />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            'flex shrink-0 items-center justify-center rounded-[4px] border font-display font-bold',
            compact ? 'h-6 w-6 text-[11px]' : 'h-7 w-7 text-xs',
            unit.rank === 'boss'
              ? 'border-amber-400/70 bg-gradient-to-br from-rose-950 via-[#3b1218] to-amber-950 text-amber-200 shadow-[0_0_8px_rgba(245,158,11,0.35)]'
              : unit.rank === 'elite'
                ? 'border-rose-400/55 bg-gradient-to-br from-rose-950 to-[#241216] text-rose-200'
                : 'border-rose-400/30 bg-[#251518] text-rose-300/90',
            down && 'grayscale opacity-45',
          )}
        >
          {unit.rank === 'boss' ? '魔' : displayName.slice(0, 1)}
        </span>
      )}
      <div
        className={cn('battle-unit-health relative min-w-0 flex-1 overflow-hidden rounded-sm', compact ? 'h-6' : 'h-7')}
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
        <div className="absolute inset-0 flex items-center justify-between gap-1 px-1.5">
          <span className={cn('battle-health-name min-w-0 truncate text-xs font-semibold', down && 'line-through')}>
            {displayName}
          </span>
          <span className="battle-health-value">{formatStat(Math.max(0, unit.hp), { compact: true })}/{formatStat(Math.max(0, unit.maxHp), { compact: true })}</span>
          <span className="battle-health-slot">{down ? '倒下' : slot}</span>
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
    <div
      className={cn(
        'relative flex flex-col rounded border p-1 text-left transition',
        shellMin,
        unitCellFrame(unit, side),
        unit.shadeOf && 'battle-shade',
        down && 'battle-unit-down',
        unit.isHero && side === 'ally' && 'ring-1 ring-primary/45',
        cellFx && FX_CLASS[cellFx.kind],
      )}
      title={`格 ${slot} · ${rowLabel(rowOf(unit.slot))}`}
    >
      {cellFloats?.map((f) => (
        <span
          key={f.id}
          className={cn(
            'battle-cell-float pointer-events-none absolute left-1/2 -top-4 z-40 -translate-x-1/2 whitespace-nowrap rounded bg-[#070e12]/90 px-1.5 py-px font-mono font-extrabold tabular-nums ring-1 ring-white/10 shadow-[0_2px_10px_rgba(0,0,0,0.85)]',
            f.kind === 'crit'
              ? 'text-[15px] text-amber-200 ring-amber-400/55 drop-shadow-[0_0_10px_rgba(245,158,11,0.9)]'
              : 'text-[13px]',
            f.kind === 'heal' && 'text-emerald-300 ring-emerald-400/40',
            f.kind === 'damage' && 'text-amber-50',
            f.kind === 'miss' && 'text-stone-300',
            f.kind === 'block' && 'text-sky-300 ring-sky-400/40',
          )}
        >
          {f.kind === 'crit' ? `⚡${f.text}` : f.text}
        </span>
      ))}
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
