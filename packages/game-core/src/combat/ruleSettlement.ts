import type { UnitRuntime as Unit } from '../shared/types.js';

export type DamageResult = { loss: number; absorbed: number; amount: number };

const cleanTenth = (v: number): number => Math.round(v * 10) / 10;

/** 数值只扣一次；致死、破盾响应和战报的先后由结算入口控制。 */
export function absorbDamage(target: Unit, damage: number, bypass = false): DamageResult {
  const absorbed = bypass ? 0 : cleanTenth(Math.min(target.shield, damage));
  const loss = cleanTenth(Math.min(target.hp, Math.max(0, damage - absorbed)));
  target.shield = Math.max(0, cleanTenth(target.shield - absorbed));
  target.hp = Math.max(0, cleanTenth(target.hp - loss));
  target.recentDamageTaken = cleanTenth((target.recentDamageTaken ?? 0) + loss);
  return { loss, absorbed, amount: cleanTenth(loss + absorbed) };
}

/** 调用方先检查禁疗；被拦截的治疗不产生溢出。 */
export function restoreHp(target: Unit, amount: number) {
  const room = Math.max(0, cleanTenth(target.maxHp - target.hp));
  const applied = cleanTenth(Math.min(room, amount));
  target.hp = Math.min(target.maxHp, cleanTenth(target.hp + applied));
  return { applied, overflow: Math.max(0, cleanTenth(amount - applied)) };
}
