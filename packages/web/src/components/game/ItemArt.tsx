import { useState, type ReactNode } from 'react';
import type { WorldPreset } from '@moyu/game-core';
import { resourceIcon } from '@/lib/itemArt';

/** 文字已在容器中展示；图标加载失败也不遮挡真实名称或数值。 */
export function ItemArt({ icon, className, fallback }: { icon: string; className: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return fallback;
  return <img src={`${import.meta.env.BASE_URL}art/items/${icon}.webp`} width={128} height={128}
    alt="" aria-hidden="true" draggable={false} decoding="async" className={className} onError={() => setFailed(true)} />;
}

export function ResourceArt({
  itemId,
  preset,
  fallback = null,
  className = 'resource-art',
}: {
  itemId: string;
  preset: WorldPreset;
  fallback?: ReactNode;
  className?: string;
}) {
  const icon = resourceIcon(itemId, preset);
  return icon ? <ItemArt key={icon} icon={icon} className={className} fallback={fallback} /> : fallback;
}
