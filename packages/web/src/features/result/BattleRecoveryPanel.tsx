import type { BattleRecovery, RecoveryAction } from '@moyu/game-core';

export function BattleRecoveryPanel({ recovery, onAction }: {
  recovery: BattleRecovery;
  onAction: (action: RecoveryAction) => void;
}) {
  return <section className="battle-recovery-panel" aria-label="战败后的成长选择">
    <header><strong>重整再战</strong><span>操作入口不消耗资源</span></header>
    <p className="battle-recovery-fact">{recovery.fact}</p>
    {recovery.dangerNote ? <p className="battle-recovery-danger-note">{recovery.dangerNote}</p> : null}
    <div className="battle-recovery-actions">
      {recovery.actions.map((action, index) => <article key={`${action.kind}-${action.targetId ?? ''}`} data-kind={action.kind}>
        <span className="battle-recovery-index">{String(index + 1).padStart(2, '0')}</span>
        <div><strong>{action.title}</strong><p>{action.detail}</p></div>
        <button type="button" onClick={() => onAction(action)}>{action.button} →</button>
      </article>)}
    </div>
    {recovery.gearRoute && !recovery.actions.some(action => action.kind === 'gear') ? <div className="battle-recovery-gear">
      <span>{recovery.dangerNote ? `${recovery.gearRoute.title} · ` : ''}{recovery.gearRoute.detail}</span>
      <button type="button" onClick={() => onAction(recovery.gearRoute!)}>前往秘境历练 →</button>
    </div> : null}
    <small>当前面板收益不包含战斗条件，不代表下一场胜率。准备好后返回仙途或秘境继续整备。</small>
  </section>;
}
