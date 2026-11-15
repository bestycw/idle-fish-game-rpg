import type { BattleSettlement } from '../reward/battleSettlement.js';
import type { Equipment, PlayerState, WorldPreset } from '../shared/types.js';
import { EXP_PILL_IDS } from '../reward/expPills.js';
import { tItem } from './locale.js';
import { SETTLEMENT_FIELD_TO_ITEM_ID } from './registry.js';
import { settlementGrantRows, type SettlementGrantRow } from './settlementDisplay.js';

/** 单行展示：`寻访帖 ×1`（前缀「获得」由 UI 统一加） */
export function formatObtainAmountLine(
  itemId: string,
  amount: number,
  preset: WorldPreset = 'xianxia',
): string {
  const name = tItem(itemId, preset);
  return `${name} ×${amount}`;
}

export function formatObtainAmountLines(
  rows: SettlementGrantRow[],
  preset: WorldPreset = 'xianxia',
): string[] {
  return rows.map((r) => formatObtainAmountLine(r.itemId, r.amount, preset));
}

export function formatObtainEquipmentLine(displayName: string): string {
  return `${displayName} ×1`;
}

/** 对比前后存档，列出正向获得的资源（不含装备实例、不含扣费） */
export function playerGrantDeltaRows(
  before: PlayerState,
  after: PlayerState,
): SettlementGrantRow[] {
  const rows: SettlementGrantRow[] = [];

  const goldD = after.gold - before.gold;
  if (goldD > 0) rows.push({ itemId: 'gold', amount: goldD });

  const staminaD = (after.stamina ?? 0) - (before.stamina ?? 0);
  if (staminaD > 0) rows.push({ itemId: 'stamina', amount: staminaD });

  const enhanceD = (after.enhanceStones ?? 0) - (before.enhanceStones ?? 0);
  if (enhanceD > 0) {
    rows.push({ itemId: SETTLEMENT_FIELD_TO_ITEM_ID.enhanceStones, amount: enhanceD });
  }

  const rerollD = (after.rerollDust ?? 0) - (before.rerollDust ?? 0);
  if (rerollD > 0) rows.push({ itemId: 'reroll_dust', amount: rerollD });

  for (const key of ['stardust', 'xiuwei', 'ticket'] as const) {
    const d = (after.currencies?.[key] ?? 0) - (before.currencies?.[key] ?? 0);
    if (d > 0) {
      const itemId = SETTLEMENT_FIELD_TO_ITEM_ID[key] ?? key;
      rows.push({ itemId, amount: d });
    }
  }

  for (const id of EXP_PILL_IDS) {
    const d = (after.materials?.[id] ?? 0) - (before.materials?.[id] ?? 0);
    if (d > 0) rows.push({ itemId: id, amount: d });
  }

  const gemBefore = new Map((before.gems ?? []).map((g) => [g.gemId, g.count]));
  for (const g of after.gems ?? []) {
    const d = g.count - (gemBefore.get(g.gemId) ?? 0);
    if (d > 0) rows.push({ itemId: g.gemId, amount: d });
  }

  return rows;
}

export function obtainLinesFromPlayerDelta(
  before: PlayerState,
  after: PlayerState,
  preset: WorldPreset = 'xianxia',
): string[] {
  return formatObtainAmountLines(playerGrantDeltaRows(before, after), preset);
}

export function obtainLinesFromSettlement(
  settlement: BattleSettlement,
  preset: WorldPreset = 'xianxia',
): string[] {
  const lines = formatObtainAmountLines(settlementGrantRows(settlement), preset);
  const gear: Equipment[] = [];
  if (settlement.equipment) gear.push(settlement.equipment);
  for (const e of settlement.bonusEquipment) gear.push(e);
  for (const item of gear) {
    const label = item.name;
    lines.push(formatObtainEquipmentLine(label));
  }
  return lines;
}
