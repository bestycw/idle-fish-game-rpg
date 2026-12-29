import type { Equipment, Rng } from '../shared/types.js';

const rolls = {
  fx_shield_qi: { min: 4, max: 8, unit: '气', label: '破盾回气' },
  fx_start_shield: { min: 8, max: 14, unit: '%', label: '开场护盾' },
} as const;

type RollId = keyof typeof rolls;

function rollDefinition(id?: string) {
  return id && Object.hasOwn(rolls, id) ? rolls[id as RollId] : undefined;
}

export function signatureRollValue(id: RollId, value?: number): number {
  const { min, max } = rolls[id];
  return value != null && Number.isInteger(value) && value >= min && value <= max ? value : min;
}

export function rollSignatureEffect(id: string, rng: Rng): number | undefined {
  const def = rollDefinition(id);
  if (!def) return undefined;
  return rng.int(def.min, def.max);
}

export function equipmentSignatureRoll(item: Equipment) {
  const def = rollDefinition(item.effectAffixId);
  if (!def) return undefined;
  const value = signatureRollValue(item.effectAffixId as RollId, item.effectRoll);
  return { ...def, value, rolled: item.effectRoll === value,
    quality: value === def.max ? '满值' : value === def.max - 1 ? '近满' : undefined };
}

export function signatureEffectDescription(id: string, value?: number): string | undefined {
  const def = rollDefinition(id);
  if (!def) return undefined;
  const amount = value == null ? `${def.min}–${def.max}` : signatureRollValue(id as RollId, value);
  if (id === 'fx_shield_qi') return `打破或驱散护盾时回 ${amount} 气`;
  return `开战获得最大生命 ${amount}% 的护盾`;
}
