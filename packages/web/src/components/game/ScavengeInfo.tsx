import { SCAVENGE_CHANCE, SCAVENGE_GUARANTEE, scavengeMisses, type PlayerState } from '@moyu/game-core';

export function ScavengeInfo({ player }: { player: PlayerState }) {
  const left = SCAVENGE_GUARANTEE - scavengeMisses(player);
  return <p className="scavenge-info">
    <strong>{left === 1 ? '下次胜利必出 1 件' : `胜后 ${SCAVENGE_CHANCE * 100}% · 最多再赢 ${left} 场出装`}</strong>
    <span>只掉装备 · 分解无碎片</span>
  </p>;
}
