import { displayStat, isScaledStatKey, itemBonuses, wearBlockedReason, type Equipment, type EquipmentBonuses, type PlayerState } from '@moyu/game-core';
import { unitDisplayName } from './unitName';

const STAT_LABELS: Record<keyof EquipmentBonuses, { label: string; percent?: boolean }> = {
  atk: { label: '攻击' }, def: { label: '防御' }, res: { label: '灵防' },
  maxHp: { label: '生命' }, spd: { label: '身法' },
  critRating: { label: '暴击' }, critDmgRating: { label: '暴伤' },
  penRating: { label: '穿透' }, masteryRating: { label: '精通' },
  tenacityRating: { label: '坚韧' }, fortuneRating: { label: '气运' },
  dodge: { label: '闪避', percent: true }, lifesteal: { label: '吸血', percent: true },
  critResist: { label: '抗暴', percent: true }, block: { label: '格挡', percent: true },
  counter: { label: '反击', percent: true }, resilience: { label: '不屈', percent: true },
  echo: { label: '连击', percent: true }, thorns: { label: '反伤', percent: true },
  steal: { label: '窃取', percent: true }, qiSiphon: { label: '夺气' },
  qiRefund: { label: '回元' }, finalDmgBonus: { label: '终伤', percent: true },
};

/** 装备自身全属性差值，不把套装、条件效果算成常驻属性。 */
export function equipmentDeltaRows(item: Equipment, current?: Equipment) {
  const before = current ? itemBonuses(current) : null;
  const after = itemBonuses(item);
  return (Object.keys(STAT_LABELS) as (keyof EquipmentBonuses)[]).map(key => {
    const delta = after[key] - (before?.[key] ?? 0);
    const { label, percent } = STAT_LABELS[key];
    const display = percent
      ? Math.round(delta * 1000) / 10
      : isScaledStatKey(key)
        ? displayStat(after[key]) - displayStat(before?.[key] ?? 0)
        : Math.round(delta * 100) / 100;
    return { key, label, delta, text: `${display > 0 ? '+' : ''}${display}${percent ? '%' : ''}` };
  }).filter(row => Math.abs(row.delta) > 1e-8);
}

export function equipmentWearReason(player: PlayerState, item: Equipment, target: string): string {
  if (!player.inventory.some(entry => entry.id === item.id)) return '此件已不在行囊中';
  if (!player.roster[target]?.owned) return '请选择已拥有角色';
  const other = Object.entries(player.characterEquip ?? {}).find(([id, slots]) =>
    id !== target && Object.values(slots ?? {}).includes(item.id));
  if (other) return `${unitDisplayName(player, other[0])}已穿戴此件，请先卸下`;
  return wearBlockedReason(item, player.roster[target].breakthroughTier ?? 0) ?? '';
}
