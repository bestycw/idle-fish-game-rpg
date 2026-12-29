import type { BuildDirection } from '@moyu/game-core';

/** 收起时只保留一条线索，条件支持触屏与键盘读取。 */
export function PartnerBuildHint({ rows, label = '搭配线索' }: { rows: BuildDirection[]; label?: string }) {
  const first = rows[0];
  if (!first) return null;
  return <details className="partner-build-hint" aria-label={label}>
    <summary><span>{label}</span><strong>{first.label}</strong>
      <small>{first.ready ? '条件已备' : '待搭配'}{rows.length > 1 ? ` · 另${rows.length - 1}条` : ''}</small>
    </summary>
    <div>{rows.map(row => <p key={row.id}><b>{row.label}</b>{row.text}</p>)}</div>
  </details>;
}
