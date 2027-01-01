import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatStat, type BattleEvent, type BattleState } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { logTone } from '@/lib/tones';
import {
  aggregatedForScroll,
  buildAggregatedLines,
  type AggregatedLogLine,
} from './battleLogAggregate';

/** 紧凑战报刷新间隔（与战斗 tick 解耦，避免连闪） */
const COMPACT_LOG_THROTTLE_MS = 720;

const MOMENT_CODES = new Set<BattleEvent['code']>([
  'crit',
  'unit_down',
  'follow_up',
  'status_apply',
  'block',
  'dodge',
  'heal',
  'shield_gain',
  'equipment_proc',
]);

const VERBOSE_ONLY = new Set<BattleEvent['code']>(['turn_start', 'qi_gain']);

const SETUP_LOG =
  /^(遭遇【|共鸣【|词缀【|—— 第 \d+ 回合)/;

function filterLogLine(text: string, verbose: boolean): boolean {
  const t = text.trim();
  if (/^战败提示：/.test(t)) return false;
  if (verbose) return true;
  return !SETUP_LOG.test(t);
}

export function eventTone(ev: BattleEvent): string {
  if (ev.code === 'crit') return 'log-crit';
  if (ev.code === 'status_apply') {
    const st = String(ev.payload.status ?? '');
    if (/眩晕|魅惑|沉默|混乱|禁疗|流血|破甲|迟缓|沉眠|狂乱/.test(st)) return 'log-special';
    return 'log-status';
  }
  if (ev.code === 'status_remove' || ev.code === 'status_block') return 'log-special';
  if (ev.code === 'follow_up' || ev.code === 'effect_miss') return 'log-special';
  if (ev.code === 'equipment_proc') return 'log-special';
  if (ev.code === 'resist') return 'log-resist';
  if (ev.code === 'heal') return 'log-heal';
  if (ev.code === 'shield_gain') return 'log-shield';
  if (ev.code === 'block' || ev.code === 'dodge') return 'log-mitigation';
  if (ev.code === 'unit_down') return 'log-down';
  if (ev.code === 'unit_revive') return 'log-special';
  if (ev.code === 'hit') return 'log-hit';
  return '';
}

function fmtQiNum(v: unknown): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v ?? 0);
  return String(Math.round(n));
}

function fmtAmt(v: unknown): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v ?? 0);
  return formatStat(n);
}

function cleanHeroActor(v: unknown, heroName = '云行者'): string {
  const s = String(v ?? '');
  return s === '主角' ? heroName : s.replace(/^主角·/, '');
}

export function formatEventLine(ev: BattleEvent, heroName = '云行者'): string {
  const p = ev.payload;
  const actor = cleanHeroActor(p.actor, heroName);
  const target = cleanHeroActor(p.target, heroName);
  const owner = cleanHeroActor(p.owner, heroName);
  if ((ev.code === 'heal' || ev.code === 'status_apply') && typeof p.report === 'string') {
    return p.report.replace(/主角/g, heroName);
  }
  switch (ev.code) {
    case 'turn_start':
      return `${actor} 行动开始，灵气 +${fmtQiNum(p.qiGain)}（${fmtQiNum(p.qi)}/${fmtQiNum(p.maxQi)}）。`;
    case 'action': {
      const rawAct = String(p.action ?? '');
      if (rawAct === '普攻' || !rawAct) return `${actor} 出手攻敌！`;
      const skillName = rawAct.replace(/^技能[·:：\s]*/, '');
      return `${actor} 祭出绝技「${skillName}」！`;
    }
    case 'hit':
      if (p.source === 'medic_poison') return `${actor}【毒医】毒雾使${target}损失 ${fmtAmt(p.amount)} 生命。`;
      return `${actor} → ${target}，造成 ${fmtAmt(p.amount)} 伤害${p.knockdown ? '，一击斩落！' : '。'}`;
    case 'crit':
      return `${actor} → ${target}【会心暴击】，轰出 ${fmtAmt(p.amount)} 伤害${p.knockdown ? '，当场斩落！' : '！'}`;
    case 'heal':
      return `${actor} 为 ${target} 回复 ${fmtAmt(p.amount)} 点生命。`;
    case 'shield_gain':
      if (typeof p.artReport === 'string') return p.artReport.replace(/主角/g, heroName);
      if (p.source === 'twin') return `${actor}【护邻】为${target}施加 ${fmtAmt(p.amount)} 护盾。`;
      return `${actor} 凝起 ${fmtAmt(p.amount)} 点护盾。`;
    case 'resist':
      return `${target} 抵抗了 ${p.status}。`;
    case 'status_apply':
      return `${target} 获得 ${p.status}（${p.duration} 动）。`;
    case 'status_block':
      return `${target} ${p.reason ?? '免疫'}，未能挂上 ${p.status}。`;
    case 'status_remove':
      return `${target} 的 ${p.status} 被${p.reason ?? '移除'}。`;
    case 'follow_up':
      if (typeof p.artReport === 'string') return p.artReport.replace(/主角/g, heroName);
      if (typeof p.report === 'string') return p.report.replace(/主角/g, heroName);
      if (typeof p.text === 'string') return p.text.replace(/主角/g, heroName);
      if (p.source === 'shadow') return String(p.text).replace(/主角/g, heroName);
      if (p.source === 'twin_assist') return `${actor}【穿阵合击】接应${owner}，对${target}造成 ${fmtAmt(p.amount)} 伤害。`;
      if (p.source === 'twin_guard') return `${actor}【双生护阵】替${target}挡下致命一击，承受 ${fmtAmt(p.amount)} 伤害。`;
      if (p.source === 'twin_stop_bleed') return `${actor}【双生护阵】压住本次行动的流血伤害。`;
      if (p.source === 'twin') return `${actor}【双生】追击${target}，伤害 ${fmtAmt(p.amount)}。`;
      return `${actor} 连击 → ${target}，伤害 ${fmtAmt(p.amount)}。`;
    case 'effect_miss': {
      const actorText = p.actor ? `${actor} ` : '';
      return `${actorText}${p.effect ?? '效果'}未触发。`;
    }
    case 'equipment_proc':
      return `${actor}【${p.effectName ?? '装备特技'}】触发${p.target ? `→${target}` : ''}。`;
    case 'block':
      return `${target} 格挡，伤害降至 ${fmtAmt(p.amount)}。`;
    case 'dodge':
      return `${target} 闪避。`;
    case 'unit_down':
      return `${target} 倒下。`;
    case 'unit_revive':
      return `${target} 借归墟残魂复苏，重聚 ${fmtAmt(p.amount)} 点生命！`;
    case 'qi_gain':
      return `${actor} 灵气 +${fmtQiNum(p.qiGain ?? p.amount)}（${fmtQiNum(p.qi)}/${fmtQiNum(p.maxQi)}）。`;
    case 'battle_end':
      return p.result === 'won' ? '战斗胜利。' : '队伍溃败。';
    default:
      return '';
  }
}

function isMoment(ev: BattleEvent): boolean {
  return MOMENT_CODES.has(ev.code);
}

function EventLineBody({ ev, text }: { ev: BattleEvent; text: string }) {
  const p = ev.payload;
  const resonanceName = typeof p.resonanceName === 'string' ? p.resonanceName : undefined;
  const chainDepth = typeof p.chainDepth === 'number' ? p.chainDepth : 0;
  if (resonanceName) {
    return (
      <span className="inline-flex flex-wrap items-baseline gap-1">
        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-amber-300">
          ✦ {chainDepth >= 2 ? `${chainDepth}段连携·` : '共鸣·'}{resonanceName}
        </span>
        <span>{text}</span>
      </span>
    );
  }
  if (ev.code === 'crit') {
    return (
      <span className="inline-flex flex-wrap items-baseline gap-1">
        <span>
          {String(p.actor)}→{String(p.target)}
        </span>
        <span className="log-crit-pop rounded bg-amber-500/25 px-1.5 py-0.5 text-xs font-bold tracking-wide text-amber-300">
          暴击
        </span>
        <span className="font-semibold tabular-nums text-amber-300">{fmtAmt(p.amount)}</span>
        {p.knockdown ? <span className="text-rose-400">击倒</span> : null}
      </span>
    );
  }
  if (ev.code === 'hit' || ev.code === 'follow_up') {
    const amtText = fmtAmt(p.amount);
    const parts = text.split(amtText);
    if (parts.length === 2) {
      return (
        <>
          {parts[0]}
          <span className="font-semibold tabular-nums text-orange-300">{amtText}</span>
          {parts[1]}
        </>
      );
    }
  }
  if (ev.code === 'heal' && !p.report) {
    return (
      <>
        {String(p.actor)} 为 {String(p.target)} 回复{' '}
        <span className="font-semibold tabular-nums text-emerald-300">{fmtAmt(p.amount)}</span> 生命
      </>
    );
  }
  if (/【暴击】/.test(text)) {
    const [a, b] = text.split('【暴击】');
    return (
      <>
        {a}
        <span className="log-crit-pop font-bold text-amber-300">【暴击】</span>
        {b}
      </>
    );
  }
  return text;
}

type LogLine = { key: string; text: string; tone: string; ev?: BattleEvent; moment?: boolean };

function buildLines(battle: BattleState, verbose: boolean): LogLine[] {
  if (battle.events.length > 0) {
    const chronological = [...battle.events].reverse();
    return chronological
      .filter((ev) => verbose || !VERBOSE_ONLY.has(ev.code))
      .map((ev, i) => {
        const text = formatEventLine(ev);
        if (!text) return null;
        return {
          key: `${ev.turn}-${ev.code}-${i}-${text.slice(0, 24)}`,
          text,
          tone: eventTone(ev),
          ev,
          moment: isMoment(ev),
        };
      })
      .filter(Boolean) as LogLine[];
  }
  return [...battle.log]
    .reverse()
    .filter((line) => filterLogLine(line, verbose))
    .map((line, i) => ({
      key: `${line}-${i}`,
      text: line,
      tone: /【暴击】|暴击/.test(line)
        ? 'log-crit'
        : /获得|沉默|眩晕|魅惑|混乱|禁疗|流血|破甲|迟缓/.test(line)
          ? 'log-special'
          : /伤害 \d+/.test(line)
            ? 'log-hit'
            : '',
      moment: /【暴击】|倒下|连击|闪避|格挡/.test(line),
    }));
}

/** 进行中战斗：降低战报 UI 刷新频率 */
function useThrottledBattleForLog(
  battle: BattleState,
  enabled: boolean,
): BattleState {
  const [snap, setSnap] = useState(battle);
  const latestRef = useRef(battle);
  latestRef.current = battle;

  useEffect(() => {
    if (!enabled) {
      setSnap(battle);
      return;
    }
    if (battle.status !== 'ongoing') {
      setSnap(battle);
      return;
    }
    const id = window.setInterval(() => {
      const b = latestRef.current;
      setSnap({ ...b, events: [...b.events], log: [...b.log] });
    }, COMPACT_LOG_THROTTLE_MS);
    return () => window.clearInterval(id);
  }, [enabled, battle.status]);

  useEffect(() => {
    setSnap(battle);
  }, [battle.encounterId]);

  useEffect(() => {
    if (battle.status !== 'ongoing') setSnap(battle);
  }, [battle, battle.status, battle.events.length]);

  if (!enabled || battle.status !== 'ongoing') return battle;
  return snap;
}

function AggregatedScrollRow({ line }: { line: AggregatedLogLine }) {
  if (line.kind === 'turn') {
    return (
      <p className="py-1 text-center font-mono text-[9px] tracking-wide text-muted-foreground/75">
        {line.headline}
      </p>
    );
  }
  if (line.kind === 'setup') {
    return (
      <p className="text-[10px] leading-snug text-muted-foreground/90">{line.headline}</p>
    );
  }
  if (line.kind === 'end' || line.kind === 'note') {
    return (
      <p className={cn('py-0.5 text-[12px] font-medium', logTone(line.tone ?? 'log-down'))}>
        {line.headline}
      </p>
    );
  }
  const detailLine =
    line.details && line.details.length > 0 ? line.details.join(' · ') : undefined;
  return (
    <p
      className={cn(
        'py-0.5 text-[11px] leading-snug sm:text-[12px]',
        logTone(line.tone ?? ''),
      )}
    >
      {line.headline}
      {detailLine ? (
        <span className="text-muted-foreground">
          {' '}
          · {detailLine}
        </span>
      ) : null}
    </p>
  );
}

export function extractLatestChainCard(battle: BattleState): {
  groupId: string;
  steps: number;
  resonances: string[];
  summary: string;
} | null {
  for (let i = battle.events.length - 1; i >= 0; i--) {
    const ev = battle.events[i]!;
    const groupId = typeof ev.payload.chainGroupId === 'string' ? ev.payload.chainGroupId : undefined;
    if (!groupId) continue;
    const grouped = battle.events.filter((e) => e.payload.chainGroupId === groupId);
    const resonances = [
      ...new Set(
        grouped
          .map((e) => (typeof e.payload.resonanceName === 'string' ? e.payload.resonanceName : ''))
          .filter(Boolean),
      ),
    ];
    const maxDepth = Math.max(1, ...grouped.map((e) => Number(e.payload.chainDepth ?? 1)));
    const texts = grouped
      .map((e) => (typeof e.payload.artReport === 'string' ? e.payload.artReport : formatEventLine(e)))
      .filter(Boolean);
    return {
      groupId,
      steps: Math.max(maxDepth, grouped.length),
      resonances,
      summary: texts.slice(-2).join(' → '),
    };
  }
  return null;
}

export function BattleLog({
  battle,
  tall,
  compact,
}: {
  battle: BattleState;
  tall?: boolean;
  compact?: boolean;
}) {
  const [verbose, setVerbose] = useState(!compact);
  const [chainOnly, setChainOnly] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickBottomRef = useRef(true);

  const throttled = useThrottledBattleForLog(battle, Boolean(compact && !verbose));
  const source = compact && !verbose ? throttled : battle;

  const rawLines = useMemo(() => buildLines(source, verbose), [source, verbose]);
  const lines = useMemo(
    () =>
      chainOnly
        ? rawLines.filter(
            (l) =>
              Boolean(l.ev?.payload.resonanceName) ||
              Number(l.ev?.payload.chainDepth ?? 0) >= 2 ||
              l.ev?.code === 'follow_up' ||
              l.ev?.code === 'equipment_proc' ||
              /连携|法相|共鸣|因果|宿命/.test(l.text),
          )
        : rawLines,
    [rawLines, chainOnly],
  );
  const scrollRows = useMemo(() => {
    if (verbose || chainOnly) return null;
    const aggregated = buildAggregatedLines(source, false);
    if (aggregated.length === 0) return null;
    return aggregatedForScroll(aggregated);
  }, [source, verbose, chainOnly]);

  const useAggregatedScroll = compact && !verbose && !chainOnly && scrollRows && scrollRows.length > 0;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [scrollRows?.length, source.events.length, verbose]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-2 px-0.5 pb-1">
        <p className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground">
          战报 · {lines.length} 条
        </p>
        <div className="flex items-center gap-2.5">
          {!compact ? (
            <button
              type="button"
              onClick={() => setChainOnly((v) => !v)}
              className={cn(
                'font-mono text-[10px] transition',
                chainOnly ? 'text-amber-300 font-semibold' : 'text-stone-400 hover:text-amber-200',
              )}
            >
              {chainOnly ? '✦ 仅看因果/连携' : '筛选因果/连携'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setVerbose((v) => !v)}
            className="font-mono text-[10px] text-primary/85 hover:text-primary"
          >
            {verbose ? '精简战报' : '含回气明细'}
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className={cn(
          'formation-scroll min-h-0 flex-1 rounded-md border border-border/80 bg-card/50 font-mono',
          tall && !compact && 'max-h-[min(56vh,460px)]',
          !tall && !compact && 'max-h-[min(36vh,260px)]',
          compact && 'min-h-[5rem] max-h-[12rem]',
        )}
      >
        <div className="space-y-0.5 p-2.5 sm:p-3">
          {useAggregatedScroll ? (
            scrollRows!.map((row) => <AggregatedScrollRow key={row.key} line={row} />)
          ) : lines.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">
              {chainOnly ? '本场尚未触发因果/连携事件。' : '等待首回合…'}
            </p>
          ) : (
            lines.map((line) => (
              <p
                key={line.key}
                className={cn(
                  'flex items-baseline gap-1.5 text-[12px] leading-relaxed text-stone-200 sm:text-[13px]',
                  logTone(line.tone),
                  line.ev?.code === 'crit' && !compact && battle.status !== 'ongoing' && 'log-crit-pop',
                )}
              >
                <span className="shrink-0 text-muted-foreground/45">›</span>
                <span className="min-w-0 flex-1">
                  {line.ev ? <EventLineBody ev={line.ev} text={line.text} /> : line.text}
                </span>
              </p>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
