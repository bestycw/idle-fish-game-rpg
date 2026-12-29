import type { UnitRuntime as Unit } from '../shared/types.js';

export type DamageResult = { loss: number; absorbed: number; amount: number };

/** 数值只扣一次；致死、破盾响应和战报的先后由结算入口控制。 */
export function absorbDamage(target: Unit, damage: number, bypass = false): DamageResult {
  const absorbed = bypass ? 0 : Math.min(target.shield, damage);
  const loss = Math.min(target.hp, damage - absorbed);
  target.shield -= absorbed;
  target.hp -= loss;
  target.recentDamageTaken = (target.recentDamageTaken ?? 0) + loss;
  return { loss, absorbed, amount: loss + absorbed };
}

/** 调用方先检查禁疗；被拦截的治疗不产生溢出。 */
export function restoreHp(target: Unit, amount: number) {
  const applied = Math.min(target.maxHp - target.hp, amount);
  target.hp += applied;
  return { applied, overflow: amount - applied };
}
