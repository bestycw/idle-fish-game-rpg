import type { AffixDef, AffixInstance, Rng } from '../shared/types.js';
import { isPercentRare } from './catalog/rares.js';

export function pickFrom<T>(rng: Rng, items: T[]): T {
  if (items.length === 0) throw new Error('empty pick');
  return rng.pick(items);
}

/** 权重只控制抽取，不改变roll区间；缩放后累加避免大权重溢出。 */
export function pickWeightedAffix(rng: Rng, items: readonly AffixDef[]): AffixDef | undefined {
  const eligible = items.filter(def => Number.isFinite(def.weight) && def.weight > 0);
  if (!eligible.length) return undefined;
  const largest = Math.max(...eligible.map(def => def.weight));
  const total = eligible.reduce((sum, def) => sum + def.weight / largest, 0);
  let roll = rng.next() * total;
  for (const def of eligible) {
    roll -= def.weight / largest;
    if (roll < 0) return def;
  }
  return eligible[eligible.length - 1];
}

export function rollInt(rng: Rng, min: number, max: number): number {
  return rng.int(min, max);
}

export function rollAffixValue(
  rng: Rng,
  def: AffixDef,
  doubleRollChance = 0,
): AffixInstance {
  let raw = rng.int(def.min, def.max);
  if (doubleRollChance > 0 && rng.next() < doubleRollChance) {
    raw = Math.max(raw, rng.int(def.min, def.max));
  }
  return {
    defId: def.id,
    name: def.name,
    stat: def.stat,
    value: isPercentRare(def.stat) ? raw / 100 : raw,
  };
}

export function chanceChain(rng: Rng, first: number, second: number): number {
  if (first <= 0) return 0;
  if (rng.next() >= first) return 0;
  if (second <= 0) return 1;
  return rng.next() < second ? 2 : 1;
}
