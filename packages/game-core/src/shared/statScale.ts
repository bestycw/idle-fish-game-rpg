/**
 * 全站统一四维与战斗数值展示量级（纯常数 ×10）：
 * - 内部九宫战斗公式、胜率与 948 项平衡脊柱完全守恒；
 * - 面向玩家的攻击 / 防御 / 灵防 / 生命 / 护盾 / 伤害 / 治疗统一以 ×10 展示：
 *   开局炼气攻 150+ / 血 1,000+，单次升级攻 +10~+35 / 血 +50~+200，
 *   大罗 Lv.6200 封顶在数万~数十万，严格加减自洽且永不通胀！
 * - 速度（spd）、灵气（qi, 上限 100）、评级与百分比属性保持 1× 不缩放。
 */
export const STAT_DISPLAY_SCALE = 10;

const SCALED_STAT_KEYS = new Set<string>(['atk', 'def', 'res', 'maxHp', 'hp', 'shield']);

export function isScaledStatKey(stat: string): boolean {
  return SCALED_STAT_KEYS.has(stat);
}

export function displayStat(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Math.round(raw * STAT_DISPLAY_SCALE);
}

export function formatStat(raw: number, opts?: { compact?: boolean }): string {
  const v = displayStat(raw);
  const abs = Math.abs(v);
  if (opts?.compact && abs >= 100_000) {
    const num = (v / 10_000).toFixed(abs >= 1_000_000 ? 0 : 1).replace(/\.0$/, '');
    return `${num}万`;
  }
  return v.toLocaleString('zh-CN');
}

export function formatSignedStat(rawDelta: number): string {
  const v = displayStat(rawDelta);
  if (v > 0) return `+${v.toLocaleString('zh-CN')}`;
  if (v < 0) return v.toLocaleString('zh-CN');
  return '0';
}
