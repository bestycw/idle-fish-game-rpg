import type { dangerEntryAdvice } from '@moyu/game-core';

export function DangerEntryBrief({ advice }: { advice: ReturnType<typeof dangerEntryAdvice> }) {
  return <section className="battle-formation-hints danger-entry-brief" aria-label="险境首档备战">
    <header><strong>首档备战</strong><span>可选回访挑战</span></header>
    <p>{advice.positioning}</p>
    <p>{advice.roster}</p>
  </section>;
}
