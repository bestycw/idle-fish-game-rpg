import { formatStat, summarizeBattle, trialGearEffect } from '@moyu/game-core';

const rawValue = (number: number) => Math.round(number).toLocaleString('zh-CN');
const statValue = (number: number) => formatStat(number);

function payoff(proc: ReturnType<typeof summarizeBattle>['equipmentProcs'][number]) {
  const amount = statValue(proc.amount);
  const qiAmount = rawValue(proc.amount);
  const to = proc.recipients.join('、');
  switch (proc.effectId) {
    case 'fx_shield_intercept': return `截下 ${proc.count} 次补盾 · 自身获盾 ${amount}`;
    case 'fx_shield_link': return `给${to || '邻位'}共补盾 ${amount}`;
    case 'fx_bleed_burst': return `引爆伤害 ${amount}`;
    case 'fx_front_guard': return `替${to || '队友'}分担 ${amount}`;
    case 'fx_cleanse_qi':
    case 'fx_qi_share': return proc.amount ? `为${to || '目标'}共回气 ${qiAmount}` : '气已满，未增加';
    case 'fx_heal_cleanse': return `净化 ${proc.count} 次`;
    case 'fx_shield_qi': return `自身回气 ${qiAmount}`;
    case 'fx_start_shield': return `开场护盾 ${amount}`;
    default: return '';
  }
}

type SummaryProps = { summary: ReturnType<typeof summarizeBattle> };

export function BattleLinkHighlight({ summary, batch, trialOnly }: SummaryProps & { batch: boolean; trialOnly?: boolean }) {
  const highlight = summary.equipmentProcs.find(p => p.amount > 0 && trialGearEffect(p.effectId)) ??
    (!trialOnly && summary.equipmentProcs.find(p => p.amount > 0 &&
    ['fx_shield_link', 'fx_bleed_burst', 'fx_front_guard', 'fx_cleanse_qi', 'fx_qi_share',
      'fx_shield_qi', 'fx_start_shield'].includes(p.effectId)));
  const flow = !trialOnly && summary.overhealFlows[0];
  return flow ? <p className="gear-link-line" aria-label="实战联动">
    <b>{batch ? '末战' : '本场'} · 逆流</b>{flow.actor} · 溢疗 {statValue(flow.overflow)} 转灵伤 {statValue(flow.amount)} → {flow.target}
  </p> : highlight ? <p className="gear-link-line" aria-label="实战联动">
    <b>{batch ? '末战' : '本场'} · {highlight.name}</b>{highlight.actor} · {payoff(highlight)}
  </p> : null;
}

export function BattleSummaryPanel({ summary }: SummaryProps) {
  return (
    <details className="battle-summary-panel">
      <summary>
        <span>战斗复盘</span>
        <span>伤害 {statValue(summary.totalDamage)} · 治疗 {statValue(summary.totalHealing)} · 技能 {summary.totalSkills}</span>
      </summary>
      {summary.equipmentProcs.length ? <div className="battle-equipment-procs" aria-label="装备实际触发">
        <strong>已记录装备特技</strong>
        <div>{summary.equipmentProcs.map(proc => <span key={`${proc.actorUid}-${proc.effectId}`}>
          {proc.actor} · {proc.name} <b>×{proc.count}</b>{payoff(proc) && ` · ${payoff(proc)}`}
        </span>)}</div>
        <p>仅列已接入记录的实际触发，其他效果可查详细战报；说明记录不重复计伤害。</p>
      </div> : null}
      {summary.overhealFlows.length ? <div className="battle-equipment-procs" aria-label="逆流实际触发">
        <strong>逆流</strong>
        <div>{summary.overhealFlows.map((flow, index) =>
          <span key={`${flow.actor}-${flow.target}-${index}`}>{flow.actor} · 溢疗 {statValue(flow.overflow)} 转灵伤 {statValue(flow.amount)} → {flow.target}</span>)}</div>
      </div> : null}
      <p className="px-3 pt-1 text-right font-mono text-[10px] text-stone-400 sm:hidden">
        ← 横滑查看完整战报列 →
      </p>
      <div className="battle-summary-scroll">
        <table>
          <thead><tr><th>成员／阵位</th><th>伤害</th><th>承伤</th><th>有效治疗</th><th>技能</th><th>护盾／回气／净化</th></tr></thead>
          <tbody>{summary.rows.map(row => (
            <tr key={row.uid}>
              <th>{row.name}<small>{row.slot}号位 · {row.alive ? '存活' : '退场'}</small></th>
              <td>{statValue(row.damage)}</td><td>{statValue(row.taken)}</td><td>{statValue(row.healing)}</td>
              <td>{row.skills}</td><td>{statValue(row.shields)}／{rawValue(row.extraQi)}／{row.cleanses}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="battle-summary-notes">{summary.notes.map(note => <p key={note}>{note}</p>)}</div>
    </details>
  );
}
