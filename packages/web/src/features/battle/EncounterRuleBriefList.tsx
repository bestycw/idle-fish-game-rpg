import type { EncounterRuleBrief } from '@moyu/game-core';

/** 冒险与备战共用相同的效果和解法；不要求悬停或打开新弹窗。 */
export function EncounterRuleBriefList({ rules }: { rules: readonly EncounterRuleBrief[] }) {
  return <ul className="encounter-rule-list" aria-label="险境规则与应对">
    {rules.map(rule => <li key={rule.id}>
      <strong>{rule.label}</strong>
      <div><p>{rule.effect}</p><p className="encounter-rule-counter">{rule.counter}</p></div>
    </li>)}
  </ul>;
}
