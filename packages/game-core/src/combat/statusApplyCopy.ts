/**
 * 挂状态文案与命中率：战斗、技能正文、升星说明共用这一条线。
 * - 命中率只算一次：hostileStatusApplyRate（见 mastery.ts）
 * - 玩家可见数字只出现在招式 rules 句里；点词只解释状态机制，不写另一套概率。
 */
import type { ApplyStatusDef, Role } from '../shared/types.js';
import { getStatusDef, statusLabel } from './statusFx.js';
import {
  hostileStatusApplyRate,
  markPreyValueWithMastery,
  shredValueWithMastery,
} from './mastery.js';

const TICK_HP_PCT_DEFAULT: Record<string, number> = {
  bleed_hp_pct: 0.03,
  regen_hp_pct: 0.04,
};

export type StatusDisplayCtx = {
  role: Role;
  masteryRating: number;
};

function statusPotencyText(s: ApplyStatusDef, ctx: StatusDisplayCtx): string | null {
  const meta = getStatusDef(s.statusId);
  if (!meta) return null;
  const carrier = { role: ctx.role, masteryRating: ctx.masteryRating };
  const bits: string[] = [];
  if (meta.incomingDefMultFromValue && s.value != null) {
    bits.push(`防御×${Math.round(shredValueWithMastery(carrier, s.value) * 100)}%`);
  }
  if (meta.incomingDamageTakenFromValue && s.value != null) {
    bits.push(`承伤×${Math.round(markPreyValueWithMastery(carrier, s.value) * 100)}%`);
  }
  if (meta.tickKind && TICK_HP_PCT_DEFAULT[meta.tickKind] != null) {
    const pct = s.value ?? TICK_HP_PCT_DEFAULT[meta.tickKind]!;
    const layers = s.layers ?? 1;
    bits.push(`每回生命上限${Math.round(pct * layers * 100)}%`);
  }
  if (meta.actionWeightMult != null && meta.actionWeightMult !== 1) {
    bits.push(`行动权重×${Math.round(meta.actionWeightMult * 100)}%`);
  }
  if (meta.outgoingDamageMult != null && meta.outgoingDamageMult !== 1) {
    bits.push(`出手伤害×${Math.round(meta.outgoingDamageMult * 100)}%`);
  }
  return bits.length > 0 ? bits.join('、') : null;
}

/** 状态名 + 层数/回数/强度（不含命中） */
export function formatStatusBody(s: ApplyStatusDef, ctx: StatusDisplayCtx): string {
  const meta = getStatusDef(s.statusId);
  const name = statusLabel(s.statusId);
  const bits: string[] = [name];
  if (s.layers != null && s.layers > 1) bits.push(`${s.layers}层`);
  if (s.duration != null && !meta?.appliesAsShield) bits.push(`${s.duration}回`);
  const potency = statusPotencyText(s, ctx);
  if (potency) bits.push(`（${potency}）`);
  return bits.join('');
}

/** 技能 rules 正文里接在伤害后的半句：「并有53%几率使其魅惑（1回）」 */
export function formatStatusRulesClause(s: ApplyStatusDef, ctx: StatusDisplayCtx): string {
  const meta = getStatusDef(s.statusId);
  const body = formatStatusBody(s, ctx);
  const isHostile = meta?.kind === 'debuff' || meta?.kind === 'cc';
  if (!isHostile) return `并获得${body}`;
  if (meta?.guaranteedLand) {
    if (s.chance != null && s.chance < 1) {
      return `有${Math.round(s.chance * 100)}%几率附加${body}`;
    }
    return `并附加${body}`;
  }
  const rate = Math.round(hostileStatusApplyRate(ctx.role, ctx.masteryRating, s) * 100);
  return `并有${rate}%几率使其${body}`;
}

/** 升星/ diff 用：「魅惑 1回 · 约53%命中」 */
export function formatStatusStarSummary(
  s: ApplyStatusDef,
  ctx: StatusDisplayCtx = { role: 'flex', masteryRating: 0 },
): string {
  const meta = getStatusDef(s.statusId);
  const name = statusLabel(s.statusId);
  const head: string[] = [name];
  if (s.layers != null && s.layers > 1) head.push(`${s.layers}层`);
  if (s.duration != null && !meta?.appliesAsShield) head.push(`${s.duration}回`);
  const potency = statusPotencyText(s, ctx);
  let line = head.join(' ');
  if (potency) line += `（${potency}）`;
  const isHostile = meta?.kind === 'debuff' || meta?.kind === 'cc';
  if (!isHostile) return line;
  if (meta?.guaranteedLand) {
    if (s.chance != null && s.chance < 1) {
      return `${Math.round(s.chance * 100)}%附加${line}`;
    }
    return line;
  }
  const rate = Math.round(hostileStatusApplyRate(ctx.role, ctx.masteryRating, s) * 100);
  return `${line} · 约${rate}%命中`;
}

/** 工具/单测：带命中的一句（勿与 rules 同屏重复展示） */
export function formatStatusDetailLine(s: ApplyStatusDef, ctx: StatusDisplayCtx): string {
  const meta = getStatusDef(s.statusId);
  const body = formatStatusBody(s, ctx);
  const isHostile = meta?.kind === 'debuff' || meta?.kind === 'cc';
  if (!isHostile) return body;
  if (meta?.guaranteedLand) {
    if (s.chance != null && s.chance < 1) {
      return `${Math.round(s.chance * 100)}%附加${body}`;
    }
    return `附加${body}`;
  }
  const rate = Math.round(hostileStatusApplyRate(ctx.role, ctx.masteryRating, s) * 100);
  return `附加${body} · 约${rate}%命中`;
}

export function formatSkillStatusText(
  applyStatus: ApplyStatusDef[],
  ctx: StatusDisplayCtx,
): string {
  if (applyStatus.length === 0) return '';
  return applyStatus.map((s) => formatStatusDetailLine(s, ctx)).join(' · ');
}
