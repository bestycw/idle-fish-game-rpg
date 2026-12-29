import type { BattleState } from '../shared/types.js';

export interface BattleUnitSummary {
  uid: string;
  name: string;
  slot: number;
  damage: number;
  taken: number;
  healing: number;
  shields: number;
  extraQi: number;
  skills: number;
  cleanses: number;
  alive: boolean;
}

/** 只归因结构化事件：名字冲突不猜，跟随命中的连击说明不重复计伤害。 */
export function summarizeBattle(battle: BattleState) {
  const all = [...battle.player.units, ...battle.enemy.units];
  const rows: BattleUnitSummary[] = battle.player.units.map(unit => ({
    uid: unit.uid, name: unit.name, slot: unit.slot,
    damage: 0, taken: 0, healing: 0, shields: 0, extraQi: 0,
    skills: unit.skillCastCount ?? 0, cleanses: 0, alive: !unit.dead && unit.hp > 0,
  }));
  const byUid = new Map(rows.map(row => [row.uid, row]));
  const shades = new Set(battle.player.units.filter(u => u.shadeOf && !u.weaponSpiritOf).map(u => u.uid));
  const shadow = { count: shades.size, saves: 0, raised: 0, shattered: 0, damage: 0, healing: 0 };
  const resolve = (name: unknown, uid: unknown) => {
    if (typeof uid === 'string') return byUid.get(uid);
    const matches = all.filter(unit => unit.name === name);
    return matches.length === 1 ? byUid.get(matches[0]!.uid) : undefined;
  };
  const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
  let firstDown: { uid: string; name: string; turn: number; slot: number } | null = null;
  const equipment = new Map<string, { actor: string; actorUid: string; effectId: string; name: string;
    count: number; amount: number; recipients: Set<string> }>();
  const overhealFlows: { actor: string; amount: number; overflow: number; target: string }[] = [];
  for (const event of battle.events) {
    const p = event.payload;
    const actor = resolve(p.actor, p.actorUid);
    const target = resolve(p.target, p.targetUid);
    if (event.code === 'follow_up' && p.source === 'overheal_flow' && actor) {
      const victim = all.find(unit => unit.uid === p.targetUid);
      if (victim) overhealFlows.push({ actor: actor.name, amount: number(p.amount),
        overflow: number(p.overflow), target: victim.name });
    }
    if (actor && p.source === 'shadow') {
      if (p.art === 'guard' || p.art === 'soul') shadow.saves++;
      if (p.art === 'raise' || p.art === 'bone') shadow.raised++;
      if (p.art === 'shatter') shadow.shattered += number(p.absorbed);
      if (shades.has(actor.uid) || p.art === 'shatter') {
        if (p.standaloneDamage) shadow.damage += number(p.amount);
        if (event.code === 'heal') shadow.healing += number(p.amount);
      }
    }
    if (event.code === 'equipment_proc' && actor && typeof p.effectId === 'string') {
      const key = `${actor.uid}:${p.effectId}`;
      const row = equipment.get(key) ?? { actor: actor.name, actorUid: actor.uid, effectId: p.effectId,
        name: typeof p.effectName === 'string' ? p.effectName : p.effectId, count: 0, amount: 0, recipients: new Set<string>() };
      row.count++;
      row.amount += number(p.amount);
      if (target && number(p.amount) > 0) row.recipients.add(target.uid);
      if (Array.isArray(p.recipientUids)) for (const uid of p.recipientUids) {
        if (typeof uid === 'string' && byUid.has(uid)) row.recipients.add(uid);
      }
      equipment.set(key, row);
    } else if (event.code === 'follow_up' && p.source === 'twin_guard') {
      if (actor) actor.taken += p.hpLost === undefined ? number(p.amount) : number(p.hpLost) + number(p.absorbed);
    } else if (['hit', 'crit', 'block'].includes(event.code) ||
      event.code === 'follow_up' && p.standaloneDamage === true) {
      if (actor) actor.damage += number(p.amount);
      if (target) target.taken += number(p.amount);
    } else if (event.code === 'heal') {
      if (actor) actor.healing += number(p.actualAmount ?? p.amount);
    } else if (event.code === 'shield_gain') {
      if (actor) actor.shields += number(p.amount);
    } else if (event.code === 'qi_gain') {
      if (actor) actor.extraQi += number(p.qiGain);
    } else if (event.code === 'status_remove' && ['净疗', '净化', '自净'].includes(String(p.reason))) {
      if (actor ?? target) (actor ?? target)!.cleanses += 1;
    } else if (event.code === 'unit_down' && target && !firstDown &&
      battle.player.units.some(u => u.uid === target.uid && !u.shadeOf && !u.weaponSpiritOf)) {
      firstDown = { uid: target.uid, name: target.name, turn: event.turn, slot: target.slot };
    }
  }
  return {
    rows, firstDown, shadow,
    totalDamage: rows.reduce((sum, row) => sum + row.damage, 0),
    totalHealing: rows.reduce((sum, row) => sum + row.healing, 0),
    totalSkills: rows.reduce((sum, row) => sum + row.skills, 0),
    equipmentProcs: [...equipment.values()].map(({ recipients, ...row }) => ({ ...row,
      recipients: [...recipients].map(uid => byUid.get(uid)!.name) })),
    overhealFlows,
    notes: [
      firstDown ? `第 ${firstDown.turn} 回合，${firstDown.name}（${firstDown.slot}号位）首先退场；可检查其站位与保护。` : '没有记录到我方成员退场。',
      '伤害含护盾命中量；仅统计有明确来源的事件，不推断未记录的持续伤害或环境伤害。',
      '回气记录包含普攻、技能返还和装备等来源，不等于装备回气贡献；特技触发另列。',
    ],
  };
}
