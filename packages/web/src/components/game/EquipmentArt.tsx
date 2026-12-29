import type { EquipSlot, WorldPreset } from '@moyu/game-core';
import { equipmentIcon } from '@/lib/itemArt';
import { ItemArt } from './ItemArt';

export function EquipmentArt({ slot, preset, itemName, size, className }: {
  slot: EquipSlot; preset?: WorldPreset; itemName?: string; size?: 'compact' | 'detail'; className?: string;
}) {
  const classes = className ? `equipment-art ${className}` : 'equipment-art';
  const icon = equipmentIcon(slot, preset, itemName, size);
  const fallback = <EquipmentGlyph slot={slot} className={classes} />;
  return icon ? <ItemArt key={icon} icon={icon} className={classes} fallback={fallback} /> : fallback;
}

/** 空槽、未配图题材及加载失败均使用原有矢量轮廓。 */
function EquipmentGlyph({ slot, className }: { slot: EquipSlot; className: string }) {
  const jewellery = ['neck', 'ring1', 'ring2', 'trinket1', 'trinket2'].includes(slot);
  return (
    <svg className={className} viewBox="0 0 64 80" fill="none" aria-hidden="true">
      {slot === 'weapon' ? <>
        <path d="M34 6 42 16 33 51 25 48Z" fill="currentColor" opacity=".25" />
        <path d="m34 6 8 10-9 35-8-3 9-42Z M34 14 29 47 M17 46l25 7 M27 51l-4 16 M18 66l9 3" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
      </> : slot === 'offhand' ? <>
        <path d="m32 12 21 8-3 28-18 17-18-17-3-28 21-8Z" fill="currentColor" opacity=".18" />
        <path d="m32 12 21 8-3 28-18 17-18-17-3-28 21-8Z m0 8 13 5-2 20-11 11-11-11-2-20 13-5Z M32 20v36" stroke="currentColor" strokeWidth="2.3" />
      </> : jewellery ? <>
        <circle cx="32" cy="43" r="16" stroke="currentColor" strokeWidth="3" />
        <circle cx="32" cy="43" r="11" stroke="currentColor" opacity=".4" />
        <path d="m32 12 9 10-9 10-9-10 9-10Z" fill="currentColor" opacity=".35" />
        <path d="m32 12 9 10-9 10-9-10 9-10Z M32 14v15" stroke="currentColor" strokeWidth="2" />
      </> : slot === 'head' ? <>
        <path d="M15 48V31c0-27 34-27 34 0v17l-12 8H27l-12-8Z" fill="currentColor" opacity=".2" />
        <path d="M15 48V31c0-27 34-27 34 0v17l-12 8H27l-12-8Z M32 14v42 M15 33l12 4 M49 33l-12 4 M12 58h40" stroke="currentColor" strokeWidth="2.4" />
      </> : slot === 'feet' ? <>
        <path d="M22 16h20l-3 34 12 8v9H14V54l8-9V16Z" fill="currentColor" opacity=".2" />
        <path d="M22 16h20l-3 34 12 8v9H14V54l8-9V16Z M23 26h17 M15 59h32" stroke="currentColor" strokeWidth="2.4" />
      </> : slot === 'legs' ? <>
        <path d="M18 14h28l3 51H35l-3-27-3 27H15l3-51Z" fill="currentColor" opacity=".2" />
        <path d="M18 14h28l3 51H35l-3-27-3 27H15l3-51Z M18 23h28 M17 53h13 M35 53h13" stroke="currentColor" strokeWidth="2.4" />
      </> : slot === 'hands' ? <>
        <path d="m18 16 18-3 5 24 10 9-8 16-16 3-14-19 9-8-4-22Z" fill="currentColor" opacity=".2" />
        <path d="m18 16 18-3 5 24 10 9-8 16-16 3-14-19 9-8-4-22Z M21 29l16-3 M24 43l8 13 M32 39l8 12" stroke="currentColor" strokeWidth="2.3" />
      </> : <>
        <path d="m23 13 9 6 9-6 14 12-8 15-5-3 3 29H19l3-29-5 3-8-15 14-12Z" fill="currentColor" opacity=".2" />
        <path d="m23 13 9 6 9-6 14 12-8 15-5-3 3 29H19l3-29-5 3-8-15 14-12Z M32 19v46 M22 43h20 M21 54h22" stroke="currentColor" strokeWidth="2.3" />
      </>}
    </svg>
  );
}
