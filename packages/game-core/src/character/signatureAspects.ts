import type { UnitRuntime } from '../shared/types.js';
import { registerBusRule, scaleChainValue } from '../combat/ruleBus.js';
import { isLiving } from '../combat/lifecycle.js';
import { colOf, rowOf } from '../formation/grid.js';

export interface SignatureAspectOverdriveDef {
  aspectId: string;
  title: string;
  blurb: string;
}

/**
 * 15 位核心历史/神话名宿法相的【专属本命绝学】：
 * 在法相原型规则之外额外赋予独特战局改写机制，全部接入统一 CombatRuleBus。
 */
export const SIGNATURE_ASPECT_OVERDRIVES: SignatureAspectOverdriveDef[] = [
  {
    aspectId: 'aspect_caocao',
    title: '挟天子以令诸侯',
    blurb: '奇偶隔回合初：夺取敌方护盾最高者 50% 护盾（若无盾则抽 18 气）均分全队！',
  },
  {
    aspectId: 'aspect_hanxin',
    title: '背水点兵',
    blurb: '技能直击时，场上每多 1 名存活我方本体追加 14% 攻真实伤害，并为最缺气友军回 18 气。',
  },
  {
    aspectId: 'aspect_libai',
    title: '青莲剑歌·十步杀一人',
    blurb: '击杀敌将瞬间，飞剑连斩残血敌将 55% 攻穿盾真伤，并回复自身 20% 生命。',
  },
  {
    aspectId: 'aspect_chiyou',
    title: '兵主魔躯',
    blurb: '受击时永久激怒自身攻击 +8%（叠 5 层），并对敌方前排震出 35% 攻冲击波。',
  },
  {
    aspectId: 'aspect_fuxi',
    title: '先天八卦阵',
    blurb: '奇数回合阳卦：中后排全员回 20 气；偶数回合阴卦：前排全员披 16% 上限护盾。',
  },
  {
    aspectId: 'aspect_simayi',
    title: '冢虎隐忍',
    blurb: '每逢第 3/6/9 回合末，将全队近期累计承伤的 45%（至少 60% 攻）化作暗雷轰击敌方全体！',
  },
  {
    aspectId: 'aspect_lvdongbin',
    title: '纯阳剑阵',
    blurb: '暴击时御出双道纯阳飞剑各斩 32% 攻，破盾可继续接力触发《道藏》破盾连携。',
  },
  {
    aspectId: 'aspect_diaochan',
    title: '闭月离间',
    blurb: '技能直击魅惑目标，令其立刻反戈重击敌方攻击最高者（75% 敌方自身攻击）！',
  },
  {
    aspectId: 'aspect_lishimin',
    title: '天策玄甲',
    blurb: '任意破盾触发玄甲冲锋：全队披 10% 上限护盾且永久提升身法 +2。',
  },
  {
    aspectId: 'aspect_xingtian',
    title: '断首舞干戚',
    blurb: '受击血量跌破 35% 时激起无头战意：立获 28% 上限盾并横扫敌方前排 65% 攻！',
  },
  {
    aspectId: 'aspect_guojia',
    title: '十胜鬼谋',
    blurb: '首回合初锁定敌方攻击最高者挂猎印与迟缓，并为自身同排友军灌注 25 气。',
  },
  {
    aspectId: 'aspect_muguiying',
    title: '天门破阵',
    blurb: '技能直击贯穿目标整列，削去半数残盾并造成 35% 攻破阵斩击。',
  },
  {
    aspectId: 'aspect_linchong',
    title: '风雪枪魂',
    blurb: '直击流血目标时引爆全部流血层数（每层 45% 攻真伤，最多计 3 层）。',
  },
  {
    aspectId: 'aspect_xiwangmu',
    title: '瑶池不死药',
    blurb: '回合末治愈最伤友军 16% 上限生命，若其尚未拥有涅槃则赐予 30% 血不死火种！',
  },
  {
    aspectId: 'aspect_lijing',
    title: '玲珑宝塔',
    blurb: '友军受击时落下宝塔镇压出手敌将：削 20 气、挂破甲并镇伤 32% 攻。',
  },
];

const OVERDRIVE_MAP = new Map(SIGNATURE_ASPECT_OVERDRIVES.map((o) => [o.aspectId, o]));

export function getSignatureAspectOverdrive(aspectId: string): SignatureAspectOverdriveDef | undefined {
  return OVERDRIVE_MAP.get(aspectId);
}

export function registerSignatureAspectOverdrive(def: SignatureAspectOverdriveDef): void {
  const idx = SIGNATURE_ASPECT_OVERDRIVES.findIndex((o) => o.aspectId === def.aspectId);
  if (idx >= 0) SIGNATURE_ASPECT_OVERDRIVES[idx] = def;
  else SIGNATURE_ASPECT_OVERDRIVES.push(def);
  OVERDRIVE_MAP.set(def.aspectId, def);
}

export function unregisterSignatureAspectOverdrive(aspectId: string): boolean {
  const idx = SIGNATURE_ASPECT_OVERDRIVES.findIndex((o) => o.aspectId === aspectId);
  if (idx < 0) return false;
  SIGNATURE_ASPECT_OVERDRIVES.splice(idx, 1);
  OVERDRIVE_MAP.delete(aspectId);
  return true;
}

function livingReal(units: UnitRuntime[]): UnitRuntime[] {
  return units.filter((u) => isLiving(u) && !u.shadeOf);
}

function lowestHp(units: UnitRuntime[]): UnitRuntime | undefined {
  return units
    .filter((u) => isLiving(u) && !u.shadeOf)
    .sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp) || a.slot - b.slot)[0];
}

function highestAtk(units: UnitRuntime[]): UnitRuntime | undefined {
  return units
    .filter((u) => isLiving(u) && !u.shadeOf)
    .sort((a, b) => b.atk - a.atk || a.slot - b.slot)[0];
}

let signatureRegistered = false;

export function registerSignatureAspectBusRules(): void {
  if (signatureRegistered) return;
  signatureRegistered = true;

  // 1. 曹操 · 挟天子以令诸侯
  registerBusRule({
    id: 'sig_aspect_caocao',
    source: 'soul_aspect',
    name: '挟天子以令诸侯',
    priority: 32,
    triggers: ['on_turn_start'],
    run(owner, ctx) {
      if (owner.soulAspect?.id !== 'aspect_caocao') return false;
      if (ctx.state.turn % 2 === 0) return false;
      const allies = livingReal(ctx.allies);
      const foes = livingReal(ctx.foes);
      if (!allies.length || !foes.length) return false;
      const shielded = [...foes].filter((f) => f.shield > 0).sort((a, b) => b.shield - a.shield)[0];
      if (shielded) {
        const stolen = Math.max(1, Math.floor(shielded.shield * 0.5));
        shielded.shield = Math.max(0, shielded.shield - stolen);
        const each = Math.max(1, Math.floor(stolen / allies.length));
        for (const ally of allies) {
          ctx.actions.grantShield(owner, ally, each, {
            source: 'soul_aspect',
            resonanceId: 'aspect_caocao',
            resonanceName: '挟天子以令诸侯',
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (amt) => `【绝学·挟天子以令诸侯】夺 ${shielded.name} 护盾均分 ${ally.name} +${amt}！`,
          });
        }
        return true;
      }
      const victim = [...foes].sort((a, b) => b.qi - a.qi)[0]!;
      const stealQi = Math.min(victim.qi, 18);
      victim.qi = Math.max(0, victim.qi - stealQi);
      const eachQi = Math.max(6, Math.floor(Math.max(12, stealQi) / allies.length));
      for (const ally of allies) {
        ctx.actions.grantQi(owner, ally, eachQi, {
          source: 'soul_aspect',
          resonanceId: 'aspect_caocao',
          resonanceName: '挟天子以令诸侯',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
        });
      }
      return true;
    },
  });

  // 2. 韩信 · 背水点兵
  registerBusRule({
    id: 'sig_aspect_hanxin',
    source: 'soul_aspect',
    name: '背水点兵',
    priority: 33,
    triggers: ['on_direct_hit'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid || !ctx.isSkill || !ctx.target || !isLiving(ctx.target)) return false;
      if (owner.soulAspect?.id !== 'aspect_hanxin') return false;
      const allies = livingReal(ctx.allies);
      const count = Math.min(5, Math.max(1, allies.length));
      const dmg = scaleChainValue(owner.atk * 0.14 * count, ctx.chainDepth);
      ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
        source: 'soul_aspect',
        bypassShield: true,
        resonanceId: 'aspect_hanxin',
        resonanceName: '背水点兵',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【绝学·背水点兵】韩信点将 ${count} 路合击，真伤 ${ctx.target!.name} ${dealt} 点！`,
      });
      const needy = [...allies].sort((a, b) => a.qi - b.qi || a.slot - b.slot)[0];
      if (needy) {
        ctx.actions.grantQi(owner, needy, 18, {
          source: 'soul_aspect',
          resonanceId: 'aspect_hanxin',
          resonanceName: '背水点兵',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
        });
      }
      return true;
    },
  });

  // 3. 李白 · 青莲剑歌
  registerBusRule({
    id: 'sig_aspect_libai',
    source: 'soul_aspect',
    name: '青莲剑歌',
    priority: 31,
    triggers: ['on_unit_kill'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid || owner.soulAspect?.id !== 'aspect_libai') return false;
      const nextFoe = lowestHp(ctx.foes);
      if (nextFoe) {
        const dmg = scaleChainValue(owner.atk * 0.55, ctx.chainDepth);
        ctx.actions.dealRuleDamage(owner, nextFoe, dmg, {
          source: 'soul_aspect',
          bypassShield: true,
          resonanceId: 'aspect_libai',
          resonanceName: '青莲剑歌',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【绝学·青莲剑歌】十步杀一人，剑光连斩 ${nextFoe.name} ${dealt} 点！`,
        });
      }
      ctx.actions.healUnit(owner, owner, Math.max(1, Math.floor(owner.maxHp * 0.2)), {
        source: 'soul_aspect',
        resonanceId: 'aspect_libai',
        resonanceName: '青莲剑歌',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (applied) => `【绝学·青莲剑歌】酒剑回春 +${applied}。`,
      });
      return true;
    },
  });

  // 4. 蚩尤 · 兵主魔躯
  registerBusRule({
    id: 'sig_aspect_chiyou',
    source: 'soul_aspect',
    name: '兵主魔躯',
    priority: 34,
    triggers: ['on_ally_attacked'],
    run(owner, ctx) {
      if (owner.soulAspect?.id !== 'aspect_chiyou' || ctx.target?.uid !== owner.uid) return false;
      const flags = (owner.t3State ??= {});
      const stacks = Number(flags['sig_chiyou_stacks'] ?? 0);
      if (stacks < 5) {
        flags['sig_chiyou_stacks'] = stacks + 1;
        owner.atk = Math.max(1, Math.round(owner.atk * 1.08));
      }
      const frontFoes = ctx.foes.filter((f) => isLiving(f) && rowOf(f.slot) === 'front');
      const targets = frontFoes.length ? frontFoes : ctx.foes.filter((f) => isLiving(f)).slice(0, 2);
      for (const foe of targets) {
        const dmg = scaleChainValue(owner.atk * 0.35, ctx.chainDepth);
        ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'soul_aspect',
          resonanceId: 'aspect_chiyou',
          resonanceName: '兵主魔躯',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【绝学·兵主魔躯】战意激怒，反震前排 ${foe.name} ${dealt} 点！`,
        });
      }
      return true;
    },
  });

  // 5. 伏羲 · 先天八卦阵
  registerBusRule({
    id: 'sig_aspect_fuxi',
    source: 'soul_aspect',
    name: '先天八卦阵',
    priority: 30,
    triggers: ['on_turn_start'],
    run(owner, ctx) {
      if (owner.soulAspect?.id !== 'aspect_fuxi') return false;
      const allies = livingReal(ctx.allies);
      const isYang = ctx.state.turn % 2 === 1;
      let fired = false;
      if (isYang) {
        for (const ally of allies.filter((u) => rowOf(u.slot) !== 'front')) {
          ctx.actions.grantQi(owner, ally, 20, {
            source: 'soul_aspect',
            resonanceId: 'aspect_fuxi',
            resonanceName: '先天八卦·阳卦',
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
          });
          fired = true;
        }
      } else {
        for (const ally of allies.filter((u) => rowOf(u.slot) === 'front')) {
          ctx.actions.grantShield(owner, ally, scaleChainValue(ally.maxHp * 0.16, ctx.chainDepth), {
            source: 'soul_aspect',
            resonanceId: 'aspect_fuxi',
            resonanceName: '先天八卦·阴卦',
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (amt) => `【绝学·先天八卦阵】阴卦护持前排 ${ally.name} +${amt} 盾！`,
          });
          fired = true;
        }
      }
      return fired;
    },
  });

  // 6. 司马懿 · 冢虎隐忍
  registerBusRule({
    id: 'sig_aspect_simayi',
    source: 'soul_aspect',
    name: '冢虎隐忍',
    priority: 35,
    triggers: ['on_turn_end'],
    run(owner, ctx) {
      if (owner.soulAspect?.id !== 'aspect_simayi') return false;
      if (ctx.state.turn % 3 !== 0) return false;
      const foes = livingReal(ctx.foes);
      if (!foes.length) return false;
      const teamTaken = ctx.allies.reduce((sum, u) => sum + (u.recentDamageTaken ?? 0), 0);
      const base = Math.max(owner.atk * 0.6, teamTaken * 0.45);
      const perFoe = scaleChainValue(base / Math.max(1, foes.length * 0.65), ctx.chainDepth);
      for (const foe of foes) {
        ctx.actions.dealRuleDamage(owner, foe, perFoe, {
          source: 'soul_aspect',
          resonanceId: 'aspect_simayi',
          resonanceName: '冢虎隐忍',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【绝学·冢虎隐忍】三回合蓄势反噬，暗雷轰击 ${foe.name} ${dealt} 点！`,
        });
      }
      return true;
    },
  });

  // 7. 吕洞宾 · 纯阳剑阵
  registerBusRule({
    id: 'sig_aspect_lvdongbin',
    source: 'soul_aspect',
    name: '纯阳剑阵',
    priority: 33,
    triggers: ['on_crit'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid || owner.soulAspect?.id !== 'aspect_lvdongbin') return false;
      const foes = livingReal(ctx.foes).slice(0, 2);
      if (!foes.length) return false;
      for (const foe of foes) {
        const res = ctx.actions.dealRuleDamage(owner, foe, scaleChainValue(owner.atk * 0.32, ctx.chainDepth), {
          source: 'soul_aspect',
          resonanceId: 'aspect_lvdongbin',
          resonanceName: '纯阳剑阵',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【绝学·纯阳剑阵】飞剑御空斩伤 ${foe.name} ${dealt} 点！`,
        });
        if (res.brokeShield) {
          ctx.dispatchNested('on_shield_break', { actor: owner, target: foe, chainFrom: '纯阳剑阵' });
        }
      }
      return true;
    },
  });

  // 8. 貂蝉 · 闭月离间
  registerBusRule({
    id: 'sig_aspect_diaochan',
    source: 'soul_aspect',
    name: '闭月离间',
    priority: 34,
    triggers: ['on_direct_hit'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid || !ctx.isSkill || !ctx.target || !isLiving(ctx.target)) return false;
      if (owner.soulAspect?.id !== 'aspect_diaochan') return false;
      const otherFoes = ctx.foes.filter((u) => isLiving(u) && u.uid !== ctx.target!.uid);
      const victim = highestAtk(otherFoes) ?? ctx.target;
      if (!victim) return false;
      const dmg = scaleChainValue(ctx.target.atk * 0.75, ctx.chainDepth);
      ctx.actions.dealRuleDamage(owner, victim, dmg, {
        source: 'soul_aspect',
        resonanceId: 'aspect_diaochan',
        resonanceName: '闭月离间',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【绝学·闭月离间】${ctx.target!.name}受惑反戈，重创同僚 ${victim.name} ${dealt} 点！`,
      });
      return true;
    },
  });

  // 9. 李世民 · 天策玄甲
  registerBusRule({
    id: 'sig_aspect_lishimin',
    source: 'soul_aspect',
    name: '天策玄甲',
    priority: 35,
    triggers: ['on_shield_break'],
    run(owner, ctx) {
      if (owner.soulAspect?.id !== 'aspect_lishimin') return false;
      const allies = livingReal(ctx.allies);
      if (!allies.length) return false;
      for (const ally of allies) {
        ally.spd += 2;
        ctx.actions.grantShield(owner, ally, scaleChainValue(ally.maxHp * 0.1, ctx.chainDepth), {
          source: 'soul_aspect',
          resonanceId: 'aspect_lishimin',
          resonanceName: '天策玄甲',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (amt) => `【绝学·天策玄甲】玄甲冲阵，${ally.name} 得盾 ${amt} 且身法 +2！`,
        });
      }
      return true;
    },
  });

  // 10. 刑天 · 断首舞干戚
  registerBusRule({
    id: 'sig_aspect_xingtian',
    source: 'soul_aspect',
    name: '断首舞干戚',
    priority: 31,
    triggers: ['on_ally_attacked'],
    run(owner, ctx) {
      if (owner.soulAspect?.id !== 'aspect_xingtian' || ctx.target?.uid !== owner.uid) return false;
      if (owner.hp > owner.maxHp * 0.35) return false;
      const flags = (owner.t3State ??= {});
      if (flags['sig_xingtian_used']) return false;
      flags['sig_xingtian_used'] = true;
      ctx.actions.grantShield(owner, owner, Math.max(1, Math.floor(owner.maxHp * 0.28)), {
        source: 'soul_aspect',
        resonanceId: 'aspect_xingtian',
        resonanceName: '断首舞干戚',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (amt) => `【绝学·断首舞干戚】猛志固常在！${owner.name} 暴起护盾 ${amt}！`,
      });
      const frontFoes = ctx.foes.filter((u) => isLiving(u) && rowOf(u.slot) === 'front');
      const targets = frontFoes.length ? frontFoes : ctx.foes.filter((u) => isLiving(u)).slice(0, 3);
      for (const foe of targets) {
        ctx.actions.dealRuleDamage(owner, foe, scaleChainValue(owner.atk * 0.65, ctx.chainDepth), {
          source: 'soul_aspect',
          resonanceId: 'aspect_xingtian',
          resonanceName: '断首舞干戚',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【绝学·断首舞干戚】干戚狂斧横扫 ${foe.name} ${dealt} 点！`,
        });
      }
      return true;
    },
  });

  // 11. 郭嘉 · 十胜鬼谋
  registerBusRule({
    id: 'sig_aspect_guojia',
    source: 'soul_aspect',
    name: '十胜鬼谋',
    priority: 30,
    triggers: ['on_turn_start'],
    run(owner, ctx) {
      if (owner.soulAspect?.id !== 'aspect_guojia' || ctx.state.turn !== 1) return false;
      const foe = highestAtk(ctx.foes);
      if (foe) {
        ctx.actions.applyStatus(owner, foe, 'mark_prey', 2);
        ctx.actions.applyStatus(owner, foe, 'slow', 2);
      }
      for (const ally of livingReal(ctx.allies).filter((u) => rowOf(u.slot) === rowOf(owner.slot))) {
        ctx.actions.grantQi(owner, ally, 25, {
          source: 'soul_aspect',
          resonanceId: 'aspect_guojia',
          resonanceName: '十胜鬼谋',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
        });
      }
      return true;
    },
  });

  // 12. 穆桂英 · 天门破阵
  registerBusRule({
    id: 'sig_aspect_muguiying',
    source: 'soul_aspect',
    name: '天门破阵',
    priority: 36,
    triggers: ['on_direct_hit'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid || !ctx.isSkill || !ctx.target) return false;
      if (owner.soulAspect?.id !== 'aspect_muguiying') return false;
      const col = colOf(ctx.target.slot);
      const colFoes = ctx.foes.filter((u) => isLiving(u) && colOf(u.slot) === col);
      if (!colFoes.length) return false;
      for (const foe of colFoes) {
        if (foe.shield > 0) foe.shield = Math.floor(foe.shield * 0.5);
        ctx.actions.dealRuleDamage(owner, foe, scaleChainValue(owner.atk * 0.35, ctx.chainDepth), {
          source: 'soul_aspect',
          resonanceId: 'aspect_muguiying',
          resonanceName: '天门破阵',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【绝学·天门破阵】长枪贯列破盾，斩伤 ${foe.name} ${dealt} 点！`,
        });
      }
      return true;
    },
  });

  // 13. 林冲 · 风雪枪魂
  registerBusRule({
    id: 'sig_aspect_linchong',
    source: 'soul_aspect',
    name: '风雪枪魂',
    priority: 37,
    triggers: ['on_direct_hit'],
    run(owner, ctx) {
      if (owner.uid !== ctx.actor.uid || !ctx.target || !isLiving(ctx.target)) return false;
      if (owner.soulAspect?.id !== 'aspect_linchong') return false;
      const bleed = ctx.target.statuses.find((s) => s.statusId === 'bleed' && s.remaining > 0);
      if (!bleed) return false;
      const layers = Math.min(3, Math.max(1, bleed.layers ?? 1));
      const dmg = scaleChainValue(owner.atk * 0.45 * layers, ctx.chainDepth);
      ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
        source: 'soul_aspect',
        bypassShield: true,
        resonanceId: 'aspect_linchong',
        resonanceName: '风雪枪魂',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【绝学·风雪枪魂】引爆 ${layers} 层流血，枪劲真伤 ${ctx.target!.name} ${dealt} 点！`,
      });
      return true;
    },
  });

  // 14. 西王母 · 瑶池不死药
  registerBusRule({
    id: 'sig_aspect_xiwangmu',
    source: 'soul_aspect',
    name: '瑶池不死药',
    priority: 38,
    triggers: ['on_turn_end'],
    run(owner, ctx) {
      if (owner.soulAspect?.id !== 'aspect_xiwangmu') return false;
      const ally = lowestHp(ctx.allies);
      if (!ally) return false;
      ctx.actions.healUnit(owner, ally, scaleChainValue(ally.maxHp * 0.16, ctx.chainDepth), {
        source: 'soul_aspect',
        resonanceId: 'aspect_xiwangmu',
        resonanceName: '瑶池不死药',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (applied) => `【绝学·瑶池不死药】仙露续命 ${ally.name} +${applied}！`,
      });
      if (ally.nirvanaHpRatio == null) {
        ally.nirvanaHpRatio = 0.3;
      }
      return true;
    },
  });

  // 15. 李靖 · 玲珑宝塔
  registerBusRule({
    id: 'sig_aspect_lijing',
    source: 'soul_aspect',
    name: '玲珑宝塔',
    priority: 39,
    triggers: ['on_ally_attacked'],
    run(owner, ctx) {
      if (owner.soulAspect?.id !== 'aspect_lijing' || !ctx.actor || !isLiving(ctx.actor)) return false;
      ctx.actor.qi = Math.max(0, ctx.actor.qi - 20);
      ctx.actions.applyStatus(owner, ctx.actor, 'shred', 2);
      ctx.actions.dealRuleDamage(owner, ctx.actor, scaleChainValue(owner.atk * 0.32, ctx.chainDepth), {
        source: 'soul_aspect',
        resonanceId: 'aspect_lijing',
        resonanceName: '玲珑宝塔',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【绝学·玲珑宝塔】宝塔镇压 ${ctx.actor.name}，削气破甲并伤 ${dealt} 点！`,
      });
      return true;
    },
  });
}

registerSignatureAspectBusRules();
