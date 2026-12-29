import type { GridSlot, UnitRuntime } from '../shared/types.js';
import { colOf, isAdjacent, rowOf, rowRank } from '../formation/grid.js';
import { isLiving } from '../combat/lifecycle.js';
import { unitHasStatusFlag } from '../combat/statusFx.js';
import {
  registerBusRule,
  scaleChainValue,
  type RuleBusContext,
  type RuleTrigger,
} from '../combat/ruleBus.js';
import type { Art } from './shadows.js';
import { skillAction } from '../combat/skillAction.js';

export type TraitFamily = 'twin' | 'regen' | 'chain';

export interface DaoResonanceDef {
  id: string;
  name: string;
  /** 触发该隐藏共鸣所需的两条道韵（可跨人/兵/甲三槽，也可跨系组合）。 */
  needs: readonly [Art['key'], Art['key']];
  families: readonly [TraitFamily, TraitFamily];
  tier: 'core' | 'hidden';
  blurb: string;
  /** 一级线索：网文风提示（**关键词**高亮） */
  clue: string;
  /** 二级提示：消耗心境值可展开的直白配方 */
  plainHint: string;
  /** 非规则总线型的旧兼容配对（同根/合雷仍保留原精准触发路径） */
  legacyLinked?: true;
  priority: number;
  triggers: readonly RuleTrigger[];
  run?: (owner: UnitRuntime, ctx: RuleBusContext) => boolean;
}

const mirrorSlot = (slot: GridSlot): GridSlot => (10 - slot) as GridSlot;

function livingFoes(ctx: RuleBusContext): UnitRuntime[] {
  return ctx.foes.filter((u) => isLiving(u));
}

function livingAllies(ctx: RuleBusContext): UnitRuntime[] {
  return ctx.allies.filter((u) => isLiving(u) && !u.shadeOf);
}

function lowestHpEnemy(ctx: RuleBusContext, exclude?: UnitRuntime): UnitRuntime | undefined {
  return livingFoes(ctx)
    .filter((u) => u !== exclude)
    .sort((a, b) => a.hp - b.hp || a.slot - b.slot)[0];
}

function highestHpEnemy(ctx: RuleBusContext): UnitRuntime | undefined {
  return livingFoes(ctx).sort((a, b) => b.hp - a.hp || a.slot - b.slot)[0];
}

function rowMateMostHurt(ctx: RuleBusContext, owner: UnitRuntime): UnitRuntime | undefined {
  return livingAllies(ctx)
    .filter((u) => u !== owner && rowOf(u.slot) === rowOf(owner.slot) && !unitHasStatusFlag(u, 'healBlocked'))
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0];
}

function hasResonance(owner: UnitRuntime, id: string): boolean {
  const list = owner.t3State?.daoResonances;
  if (typeof list === 'string') return list.split(',').includes(id);
  return false;
}

/**
 * 20 组《道藏》隐藏道韵共鸣矩阵：
 * - 保留原有 2 组同系共鸣（同根、合雷）
 * - 新增 18 组跨槽/跨系（影×雷、影×生、生×雷、影×影）大胆规则共鸣，全部接入 CombatRuleBus
 */
export const DAO_RESONANCES: readonly DaoResonanceDef[] = [
  // 1-2: 原有双核保留
  {
    id: 'sharedRoot',
    name: '同根',
    needs: ['regen', 'mend'],
    families: ['regen', 'regen'],
    tier: 'core',
    blurb: '半血自救时，同排血量比例最低的队友等量回血。',
    clue: '人甲皆蕴**再生**之机，一株受创，同排共沐生泉。',
    plainHint: '同角色同时赋予：人物【再生】+ 胸甲【再生】。',
    legacyLinked: true,
    priority: 25,
    triggers: [],
  },
  {
    id: 'twinBolt',
    name: '合雷',
    needs: ['chain', 'relay'],
    families: ['chain', 'chain'],
    tier: 'core',
    blurb: '普攻与技能双线传导后，追击残血敌人一次（100%攻击）。',
    clue: '身甲共织**连锁**电网，两度传导之后，天雷自斩残躯。',
    plainHint: '同角色同时赋予：人物【连锁】+ 胸甲【连锁】。',
    legacyLinked: true,
    priority: 35,
    triggers: [],
  },

  // 3: 影 × 雷
  {
    id: 'shadowTempest',
    name: '雷影分身',
    needs: ['borrow', 'conduct'],
    families: ['twin', 'chain'],
    tier: 'hidden',
    blurb: '任意己方击破敌盾时，借影主人麾下每道存活分身各劈出一道「雷影弧」（30%攻无视护盾）。',
    clue: '以**借影**布阵，复以**引线**导雷；敌盾崩裂之刻，万影齐劈雷弧。',
    plainHint: '同角色同时赋予：人物【借影】+ 武器【引线】，任意己方（含剑灵）破盾即可引爆。',
    priority: 32,
    triggers: ['on_shield_break'],
    run(owner, ctx) {
      if (!isLiving(owner) || !hasResonance(owner, 'shadowTempest')) return false;
      const shades = ctx.allies.filter((u) => u.shadeOf === owner.uid && !u.weaponSpiritOf && isLiving(u));
      if (!shades.length) return false;
      const enemies = livingFoes(ctx);
      if (!enemies.length) return false;
      const perShade = scaleChainValue(Math.floor(owner.atk * 0.3), ctx.chainDepth);
      let hitAny = false;
      for (const shade of shades) {
        const victim =
          livingFoes(ctx)
            .filter((e) => colOf(e.slot) === colOf(shade.slot))
            .sort((a, b) => rowRank(a.slot) - rowRank(b.slot) || a.slot - b.slot)[0] ??
          lowestHpEnemy(ctx);
        if (!victim) break;
        const res = ctx.actions.dealRuleDamage(owner, victim, perShade, {
          source: 'dao_resonance',
          bypassShield: true,
          resonanceId: 'shadowTempest',
          resonanceName: '雷影分身',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: ctx.chainFrom ?? '破盾',
          report: (dealt) => `${owner.name}【道韵共鸣·雷影分身】${shade.name}雷弧贯透${victim.name} ${dealt}`,
        });
        if (res.dealt > 0) hitAny = true;
      }
      return hitAny;
    },
  },

  // 4: 雷 × 影
  {
    id: 'mirrorThunder',
    name: '镜像天雷',
    needs: ['spark', 'reflect'],
    families: ['chain', 'twin'],
    tier: 'hidden',
    blurb: '直击扣血时，自目标对称格降下「倒影天雷」，轰击对称格与同列敌人（55%攻）。',
    clue: '雷落此方，**倒影**映彼端；以**引雷**借镜面，天雷自九宫对角轰落。',
    plainHint: '同角色同时赋予：人物【引雷】+ 武器【倒影】。',
    priority: 36,
    triggers: ['on_direct_hit'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !ctx.target || !isLiving(owner) || !hasResonance(owner, 'mirrorThunder')) return false;
      if ((ctx.amount ?? 0) <= 0) return false;
      const sym = mirrorSlot(ctx.target.slot);
      const targets = livingFoes(ctx)
        .filter((e) => e.slot === sym || colOf(e.slot) === colOf(sym))
        .sort((a, b) => (a.slot === sym ? -1 : b.slot === sym ? 1 : a.slot - b.slot))
        .slice(0, 2);
      const finalTargets = targets.length ? targets : lowestHpEnemy(ctx) ? [lowestHpEnemy(ctx)!] : [];
      if (!finalTargets.length) return false;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.55), ctx.chainDepth);
      let fired = false;
      for (const victim of finalTargets) {
        const res = ctx.actions.dealRuleDamage(owner, victim, dmg, {
          source: 'dao_resonance',
          resonanceId: 'mirrorThunder',
          resonanceName: '镜像天雷',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: ctx.chainFrom ?? '引雷直击',
          report: (dealt) => `${owner.name}【道韵共鸣·镜像天雷】${sym}号位天雷劈落${victim.name} ${dealt}`,
        });
        if (res.dealt > 0) fired = true;
        if (res.brokeShield) {
          ctx.dispatchNested('on_shield_break', { actor: owner, target: victim, absorbed: res.absorbed, chainFrom: '镜像天雷' });
        }
      }
      return fired;
    },
  },

  // 5: 雷 × 生
  {
    id: 'bloodCircuit',
    name: '血脉回环',
    needs: ['circuit', 'flow'],
    families: ['chain', 'regen'],
    tier: 'hidden',
    blurb: '直击扣血触发回路时，将电流化作生机，为同排最伤队友治疗并加盾（各 10% 自身血量上限）。',
    clue: '**回路**生息，**导流**润脉；雷电游走敌阵之际，亦能反哺同排袍泽。',
    plainHint: '同角色同时赋予：人物【回路】+ 胸甲【导流】。',
    priority: 38,
    triggers: ['on_direct_hit'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !isLiving(owner) || !hasResonance(owner, 'bloodCircuit')) return false;
      if ((ctx.amount ?? 0) <= 0) return false;
      const mate = rowMateMostHurt(ctx, owner) ?? owner;
      const val = scaleChainValue(Math.floor(owner.maxHp * 0.1), ctx.chainDepth);
      const healed = ctx.actions.healUnit(owner, mate, val, {
        source: 'dao_resonance',
        resonanceId: 'bloodCircuit',
        resonanceName: '血脉回环',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: ctx.chainFrom ?? '回路',
        report: (applied) => `${owner.name}【道韵共鸣·血脉回环】电脉冲转生机，${mate.name} +${applied}血`,
      });
      const shield = ctx.actions.grantShield(owner, mate, val, {
        source: 'dao_resonance',
        resonanceId: 'bloodCircuit',
        resonanceName: '血脉回环',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '血脉回环',
        report: (amt) => `${owner.name}【道韵共鸣·血脉回环】${mate.name}护盾 +${amt}`,
      });
      if (healed.overflow > 0) {
        ctx.dispatchNested('on_overheal', { actor: owner, overflow: healed.overflow, chainFrom: '血脉回环' });
      }
      return healed.applied > 0 || shield > 0;
    },
  },

  // 6: 影 × 雷
  {
    id: 'soulDetonate',
    name: '焚影殉爆',
    needs: ['lastShot', 'conduct'],
    families: ['twin', 'chain'],
    tier: 'hidden',
    blurb: '己方分身被敌击杀时，震碎凶手 50% 护盾并将碎盾量 + 45% 攻击爆向凶手及相邻敌人！',
    clue: '**殉影**含恨而陨，借**引线**炸裂敌盾；破影者反受雷火焚身。',
    plainHint: '同角色同时赋予：人物【殉影】+ 武器【引线】。',
    priority: 30,
    triggers: ['on_shadow_vanish'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !ctx.target || !isLiving(ctx.target) || !hasResonance(owner, 'soulDetonate')) return false;
      const killer = ctx.target;
      const shatter = Math.floor(killer.shield * 0.5);
      const baseDmg = scaleChainValue(shatter + Math.floor(owner.atk * 0.45), ctx.chainDepth);
      const victims = [
        killer,
        ...livingFoes(ctx).filter((e) => e !== killer && isAdjacent(e.slot, killer.slot)),
      ];
      let fired = false;
      for (const v of victims) {
        const res = ctx.actions.dealRuleDamage(owner, v, baseDmg, {
          source: 'dao_resonance',
          resonanceId: 'soulDetonate',
          resonanceName: '焚影殉爆',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: ctx.chainFrom ?? '殉影消散',
          report: (dealt) => `${owner.name}【道韵共鸣·焚影殉爆】震爆${v.name} ${dealt}`,
        });
        if (res.dealt > 0) fired = true;
        if (res.brokeShield) {
          ctx.dispatchNested('on_shield_break', { actor: owner, target: v, absorbed: res.absorbed, chainFrom: '焚影殉爆' });
        }
      }
      return fired;
    },
  },

  // 7: 影 × 生
  {
    id: 'undyingLegion',
    name: '九幽还魂阵',
    needs: ['borrow', 'raise'],
    families: ['twin', 'regen'],
    tier: 'hidden',
    blurb: '还阳召回分身瞬间，为分身披上 40% 攻击护盾并立刻顺列斩击敌阵（55%攻）。',
    clue: '**借影**成军，**还阳**续命；亡影重临九宫之刻，披幽甲而先登斩敌。',
    plainHint: '同角色同时赋予：人物【借影】+ 武器【还阳】。',
    priority: 34,
    triggers: ['on_shadow_recall'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !isLiving(owner) || !hasResonance(owner, 'undyingLegion')) return false;
      const shade = ctx.target;
      if (shade && isLiving(shade)) {
        ctx.actions.grantShield(owner, shade, scaleChainValue(Math.floor(owner.atk * 0.4), ctx.chainDepth), {
          source: 'dao_resonance',
          resonanceId: 'undyingLegion',
          resonanceName: '九幽还魂阵',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: '还阳召影',
          report: (amt) => `${owner.name}【道韵共鸣·九幽还魂阵】${shade.name}披幽甲 +${amt}盾`,
        });
      }
      const foe =
        (shade
          ? livingFoes(ctx)
              .filter((e) => colOf(e.slot) === colOf(shade.slot))
              .sort((a, b) => rowRank(a.slot) - rowRank(b.slot))[0]
          : undefined) ?? lowestHpEnemy(ctx);
      if (!foe) return true;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.55), ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'dao_resonance',
        resonanceId: 'undyingLegion',
        resonanceName: '九幽还魂阵',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '还阳召影',
        report: (dealt) => `${owner.name}【道韵共鸣·九幽还魂阵】归影瞬斩${foe.name} ${dealt}`,
      });
      if (res.brokeShield) {
        ctx.dispatchNested('on_shield_break', { actor: owner, target: foe, absorbed: res.absorbed, chainFrom: '九幽还魂阵' });
      }
      return true;
    },
  },

  // 8: 影 × 生
  {
    id: 'phantomSacrifice',
    name: '替命借道',
    needs: ['guard', 'raise'],
    families: ['twin', 'regen'],
    tier: 'hidden',
    blurb: '替身消耗分身挡下致命伤时，本体立刻回复 25 灵气并向残血敌反斩一剑（65%攻）。',
    clue: '以**替身**代死，携**还阳**之气；向死而生之瞬，气海暴涨反斩敌酋。',
    plainHint: '同角色同时赋予：胸甲【替身】+ 武器【还阳】。',
    priority: 28,
    triggers: ['on_shadow_guard'],
    run(owner, ctx) {
      if (ctx.target !== owner || !isLiving(owner) || !hasResonance(owner, 'phantomSacrifice')) return false;
      ctx.actions.grantQi(owner, owner, scaleChainValue(25, ctx.chainDepth), {
        source: 'dao_resonance',
        resonanceId: 'phantomSacrifice',
        resonanceName: '替命借道',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '替身挡死',
        report: (q) => `${owner.name}【道韵共鸣·替命借道】劫后气海涌动 +${q}气`,
      });
      const foe = lowestHpEnemy(ctx);
      if (foe) {
        ctx.actions.dealRuleDamage(owner, foe, scaleChainValue(Math.floor(owner.atk * 0.65), ctx.chainDepth), {
          source: 'dao_resonance',
          resonanceId: 'phantomSacrifice',
          resonanceName: '替命借道',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: '替命借道',
          report: (dealt) => `${owner.name}【道韵共鸣·替命借道】残血反斩${foe.name} ${dealt}`,
        });
      }
      return true;
    },
  },

  // 9: 生 × 影
  {
    id: 'crimsonMirror',
    name: '血镜逆映',
    needs: ['torrent', 'reflect'],
    families: ['regen', 'twin'],
    tier: 'hidden',
    blurb: '主动溢疗触发逆流时，从对称格折射第二道「血镜光」（50%溢疗，最高80%攻）劈向血量最高敌。',
    clue: '**逆流**化煞，**倒影**折光；满溢之生机经镜折射，双倍倾泻于敌首。',
    plainHint: '治疗角色同时赋予：人物【逆流】+ 武器【倒影】。',
    priority: 36,
    triggers: ['on_overheal'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !isLiving(owner) || !hasResonance(owner, 'crimsonMirror')) return false;
      const overflow = ctx.overflow ?? 0;
      if (overflow <= 0) return false;
      const foe = highestHpEnemy(ctx);
      if (!foe) return false;
      const raw = Math.min(Math.floor(owner.atk * 0.8), Math.floor(overflow * 0.5));
      const dmg = scaleChainValue(Math.max(1, raw), ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'dao_resonance',
        resonanceId: 'crimsonMirror',
        resonanceName: '血镜逆映',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: ctx.chainFrom ?? '逆流',
        report: (dealt) => `${owner.name}【道韵共鸣·血镜逆映】血光折斩${foe.name} ${dealt}`,
      });
      if (res.brokeShield) {
        ctx.dispatchNested('on_shield_break', { actor: owner, target: foe, absorbed: res.absorbed, chainFrom: '血镜逆映' });
      }
      return res.dealt > 0;
    },
  },

  // 10: 生 × 影
  {
    id: 'springBastion',
    name: '生生不息壁',
    needs: ['spring', 'protect'],
    families: ['regen', 'twin'],
    tier: 'hidden',
    blurb: '回春将溢疗化作护盾时，同步将 45% 盾量渡给血量比例最低队友并使其回 10 气。',
    clue: '**回春**凝壁，**护邻**渡盾；溢而不散，壁立而灵气自生。',
    plainHint: '治疗角色同时赋予：人物【回春】+ 胸甲【护邻】。',
    priority: 30,
    triggers: ['on_overheal'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !isLiving(owner) || !hasResonance(owner, 'springBastion')) return false;
      const overflow = ctx.overflow ?? 0;
      if (overflow <= 0) return false;
      const mate = livingAllies(ctx)
        .filter((u) => u !== owner)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot)[0];
      if (!mate) return false;
      const shieldAmt = scaleChainValue(Math.min(owner.atk, Math.floor(overflow * 0.45)), ctx.chainDepth);
      if (shieldAmt <= 0) return false;
      ctx.actions.grantShield(owner, mate, shieldAmt, {
        source: 'dao_resonance',
        resonanceId: 'springBastion',
        resonanceName: '生生不息壁',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '回春溢盾',
        report: (amt) => `${owner.name}【道韵共鸣·生生不息壁】渡盾予${mate.name} +${amt}`,
      });
      ctx.actions.grantQi(owner, mate, scaleChainValue(10, ctx.chainDepth), {
        source: 'dao_resonance',
        resonanceId: 'springBastion',
        resonanceName: '生生不息壁',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '生生不息壁',
      });
      return true;
    },
  },

  // 11: 生 × 雷
  {
    id: 'plagueChain',
    name: '瘟疫连环',
    needs: ['poison', 'relay'],
    families: ['regen', 'chain'],
    tier: 'hidden',
    blurb: '毒医施毒时，毒雾立刻沿相邻格传染 1 名敌人，并在回合末按敌方中毒人数引爆「蚀骨毒雷」（每人25%攻）。',
    clue: '**毒医**借**连锁**播疫，一染牵邻，轮末毒雷齐爆。',
    plainHint: '携净疗的治疗角色同时赋予：人物【毒医】+ 胸甲【连锁】。',
    priority: 40,
    triggers: ['on_poison_apply', 'on_turn_end'],
    run(owner, ctx) {
      if (!isLiving(owner) || !hasResonance(owner, 'plagueChain')) return false;
      if (ctx.trigger === 'on_poison_apply' && ctx.actor === owner && ctx.target) {
        const neighbor = livingFoes(ctx).find((e) => e !== ctx.target && isAdjacent(e.slot, ctx.target!.slot));
        if (!neighbor) return false;
        ctx.actions.applyStatus(owner, neighbor, 'poison', 2, { value: 0.05 });
        ctx.actions.emit(ctx.state, 'follow_up', {
          source: 'dao_resonance',
          resonanceId: 'plagueChain',
          resonanceName: '瘟疫连环',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          actor: owner.name,
          actorUid: owner.uid,
          target: neighbor.name,
          targetUid: neighbor.uid,
          artReport: `${owner.name}【道韵共鸣·瘟疫连环】毒雾蔓延至${neighbor.name}`,
        });
        return true;
      }
      if (ctx.trigger === 'on_turn_end') {
        const poisoned = livingFoes(ctx).filter((e) => e.statuses.some((s) => s.statusId === 'poison' && s.remaining > 0));
        if (!poisoned.length) return false;
        const dmg = scaleChainValue(Math.floor(owner.atk * 0.25 * poisoned.length), ctx.chainDepth);
        const victim = poisoned.sort((a, b) => a.hp - b.hp)[0]!;
        ctx.actions.dealRuleDamage(owner, victim, dmg, {
          source: 'dao_resonance',
          bypassShield: true,
          resonanceId: 'plagueChain',
          resonanceName: '瘟疫连环',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: '轮末毒爆',
          report: (dealt) => `${owner.name}【道韵共鸣·瘟疫连环】${poisoned.length}毒齐爆，蚀伤${victim.name} ${dealt}`,
        });
        return true;
      }
      return false;
    },
  },

  // 12: 生 × 影
  {
    id: 'venomShadow',
    name: '毒影噬心',
    needs: ['poison', 'reflect'],
    families: ['regen', 'twin'],
    tier: 'hidden',
    blurb: '毒医施毒瞬间，同步施加 2 回合「禁疗」并从对称格补出一道毒影针（50%攻穿盾）。',
    clue: '**毒医**藏针于**倒影**，毒入膏肓则灵药难医。',
    plainHint: '携净疗的治疗角色同时赋予：人物【毒医】+ 武器【倒影】。',
    priority: 32,
    triggers: ['on_poison_apply'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !ctx.target || !isLiving(ctx.target) || !hasResonance(owner, 'venomShadow')) return false;
      ctx.actions.applyStatus(owner, ctx.target, 'heal_block', 2);
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.5), ctx.chainDepth);
      ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
        source: 'dao_resonance',
        bypassShield: true,
        resonanceId: 'venomShadow',
        resonanceName: '毒影噬心',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '毒医施毒',
        report: (dealt) => `${owner.name}【道韵共鸣·毒影噬心】封生毒针穿刺${ctx.target!.name} ${dealt}（禁疗2动）`,
      });
      return true;
    },
  },

  // 13: 雷 × 生
  {
    id: 'phoenixThunder',
    name: '雷劫涅槃',
    needs: ['spark', 'returnSoul'],
    families: ['chain', 'regen'],
    tier: 'hidden',
    blurb: '返魂复起瞬间，向敌方全体降下「渡劫神雷」（65%攻）并立刻回复 40 灵气，绝境翻盘！',
    clue: '身携**引雷**而逢**返魂**，死而复起之瞬，九天劫雷轰灭群敌。',
    plainHint: '同角色同时赋予：人物【引雷】+ 胸甲【返魂】，被队友治疗唤起时爆发。',
    priority: 22,
    triggers: ['on_ally_revive'],
    run(owner, ctx) {
      if (ctx.target !== owner || !isLiving(owner) || !hasResonance(owner, 'phoenixThunder')) return false;
      ctx.actions.grantQi(owner, owner, scaleChainValue(40, ctx.chainDepth), {
        source: 'dao_resonance',
        resonanceId: 'phoenixThunder',
        resonanceName: '雷劫涅槃',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '返魂复起',
        report: (q) => `${owner.name}【道韵共鸣·雷劫涅槃】涅槃聚气 +${q}`,
      });
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.65), ctx.chainDepth);
      let hit = false;
      for (const foe of livingFoes(ctx)) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          resonanceId: 'phoenixThunder',
          resonanceName: '雷劫涅槃',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: '返魂复起',
          report: (dealt) => `${owner.name}【道韵共鸣·雷劫涅槃】劫雷轰击${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) hit = true;
      }
      return hit;
    },
  },

  // 14: 影 × 雷
  {
    id: 'reaperPursuit',
    name: '断魂追命',
    needs: ['pursuit', 'conduct'],
    families: ['twin', 'chain'],
    tier: 'hidden',
    blurb: '触发追击或击破敌盾时，追加一记「穿心雷枪」（70%攻无视护盾）并削去目标 15 灵气！',
    clue: '以**追击**咬敌破绽，接**引线**贯心断息，令强敌有招难出。',
    plainHint: '同角色同时赋予：人物【追击】+ 武器【引线】。',
    priority: 33,
    triggers: ['on_pursuit', 'on_shield_break'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !ctx.target || !isLiving(owner) || !isLiving(ctx.target) || !hasResonance(owner, 'reaperPursuit')) return false;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.7), ctx.chainDepth);
      ctx.target.qi = Math.max(0, ctx.target.qi - 15);
      const res = ctx.actions.dealRuleDamage(owner, ctx.target, dmg, {
        source: 'dao_resonance',
        bypassShield: true,
        resonanceId: 'reaperPursuit',
        resonanceName: '断魂追命',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: ctx.chainFrom ?? '追击破阵',
        report: (dealt) => `${owner.name}【道韵共鸣·断魂追命】穿心雷枪贯伤${ctx.target!.name} ${dealt}（削气15）`,
      });
      return res.dealt > 0;
    },
  },

  // 15: 雷 × 影
  {
    id: 'chainShelter',
    name: '电甲护邻',
    needs: ['chain', 'protect'],
    families: ['chain', 'twin'],
    tier: 'hidden',
    blurb: '自身或相邻队友受击时，护甲释放静电反震（35%攻），并沿攻击者同列传导至后排！',
    clue: '**护邻**结阵，**连锁**附甲；敢犯阵线者，雷弧顺列反噬其后。',
    plainHint: '同角色同时赋予：人物【连锁】+ 胸甲【护邻】。',
    priority: 26,
    triggers: ['on_ally_attacked'],
    run(owner, ctx) {
      if (!isLiving(owner) || !ctx.target || !ctx.actor || !isLiving(ctx.actor) || !hasResonance(owner, 'chainShelter')) return false;
      const defended = ctx.target === owner || isAdjacent(owner.slot, ctx.target.slot);
      if (!defended) return false;
      const attacker = ctx.actor;
      const colFoes = livingFoes(ctx)
        .filter((e) => colOf(e.slot) === colOf(attacker.slot))
        .sort((a, b) => rowRank(a.slot) - rowRank(b.slot))
        .slice(0, 2);
      if (!colFoes.length) return false;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.35), ctx.chainDepth);
      let hit = false;
      for (const foe of colFoes) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          resonanceId: 'chainShelter',
          resonanceName: '电甲护邻',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: '护邻受击',
          report: (dealt) => `${owner.name}【道韵共鸣·电甲护邻】静电顺列反震${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) hit = true;
      }
      return hit;
    },
  },

  // 16: 生 × 雷
  {
    id: 'lifeRelay',
    name: '灵脉导流阵',
    needs: ['regen', 'flow'],
    families: ['regen', 'chain'],
    tier: 'hidden',
    blurb: '导流分摊治疗时，令同排所有存活队友一并回复 10 灵气，形成高频大招永动阵！',
    clue: '**再生**润脉，**导流**通排；甘霖流转之处，全排气海齐鸣。',
    plainHint: '同角色同时赋予：人物【再生】+ 胸甲【导流】。',
    priority: 30,
    triggers: ['on_heal_share'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !isLiving(owner) || !hasResonance(owner, 'lifeRelay')) return false;
      const rowAllies = livingAllies(ctx).filter((u) => rowOf(u.slot) === rowOf(owner.slot));
      if (!rowAllies.length) return false;
      const qiAmt = scaleChainValue(10, ctx.chainDepth);
      let gainedAny = false;
      for (const mate of rowAllies) {
        const g = ctx.actions.grantQi(owner, mate, qiAmt, {
          source: 'dao_resonance',
          resonanceId: 'lifeRelay',
          resonanceName: '灵脉导流阵',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: '导流润脉',
          report: (amt) => `${owner.name}【道韵共鸣·灵脉导流阵】同排${mate.name}灵气 +${amt}`,
        });
        if (g > 0) gainedAny = true;
      }
      return gainedAny;
    },
  },

  // 17: 影 × 雷
  {
    id: 'ghostRelay',
    name: '影链收割',
    needs: ['lastShot', 'relay'],
    families: ['twin', 'chain'],
    tier: 'hidden',
    blurb: '殉影反击后将 60% 伤害连锁至残血敌；若成功斩杀则当场为主人补召一道新影！',
    clue: '**殉影**遗恨，借**连锁**夺残魂；一影陨而斩敌首，新影自灰烬重生。',
    plainHint: '同角色同时赋予：人物【殉影】+ 胸甲【连锁】。',
    priority: 37,
    triggers: ['on_shadow_vanish'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !isLiving(owner) || !hasResonance(owner, 'ghostRelay')) return false;
      const foe = lowestHpEnemy(ctx);
      if (!foe) return false;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.6), ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'dao_resonance',
        resonanceId: 'ghostRelay',
        resonanceName: '影链收割',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '殉影连锁',
        report: (dealt) => `${owner.name}【道韵共鸣·影链收割】锁斩残敌${foe.name} ${dealt}`,
      });
      if (res.killed && ctx.actions.spawnExtraShade) {
        const fresh = ctx.actions.spawnExtraShade(owner);
        if (fresh) {
          ctx.actions.emit(ctx.state, 'follow_up', {
            source: 'dao_resonance',
            resonanceId: 'ghostRelay',
            resonanceName: '影链收割',
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            actor: owner.name,
            actorUid: owner.uid,
            target: fresh.name,
            targetUid: fresh.uid,
            artReport: `${owner.name}【道韵共鸣·影链收割】斩敌夺魂，补召${fresh.name}`,
          });
        }
      }
      return res.dealt > 0;
    },
  },

  // 18: 雷 × 生
  {
    id: 'soulCircuit',
    name: '魂灯回路',
    needs: ['circuit', 'returnSoul'],
    families: ['chain', 'regen'],
    tier: 'hidden',
    blurb: '返魂复起时，瞬间点亮全队灵脉：所有存活队友回 18 气并获得 12% 生命护盾！',
    clue: '**回路**锁魂灯，**返魂**燃残薪；归来一念，全队气盾齐盈。',
    plainHint: '同角色同时赋予：人物【回路】+ 胸甲【返魂】。',
    priority: 24,
    triggers: ['on_ally_revive'],
    run(owner, ctx) {
      if (ctx.target !== owner || !isLiving(owner) || !hasResonance(owner, 'soulCircuit')) return false;
      const mates = livingAllies(ctx);
      if (!mates.length) return false;
      const qiAmt = scaleChainValue(18, ctx.chainDepth);
      for (const mate of mates) {
        ctx.actions.grantQi(owner, mate, qiAmt, {
          source: 'dao_resonance',
          resonanceId: 'soulCircuit',
          resonanceName: '魂灯回路',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: '返魂复起',
          report: (amt) => `${owner.name}【道韵共鸣·魂灯回路】${mate.name}回气 +${amt}`,
        });
        ctx.actions.grantShield(owner, mate, scaleChainValue(Math.floor(mate.maxHp * 0.12), ctx.chainDepth), {
          source: 'dao_resonance',
          resonanceId: 'soulCircuit',
          resonanceName: '魂灯回路',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: '魂灯回路',
          report: (amt) => `${owner.name}【道韵共鸣·魂灯回路】${mate.name}获盾 +${amt}`,
        });
      }
      return true;
    },
  },

  // 19: 影 × 影
  {
    id: 'mirrorPursuit',
    name: '双锋映月',
    needs: ['pursuit', 'reflect'],
    families: ['twin', 'twin'],
    tier: 'hidden',
    blurb: '普攻触发追击后，倒影顺势突袭敌方后排血量最低单位（65%攻），双线秒后！',
    clue: '**追击**斩前锋，**倒影**切后心；一击双锋，敌后无处藏身。',
    plainHint: '同角色同时赋予：人物【追击】+ 武器【倒影】。',
    priority: 34,
    triggers: ['on_pursuit'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !isLiving(owner) || !hasResonance(owner, 'mirrorPursuit')) return false;
      const back = livingFoes(ctx)
        .filter((e) => rowOf(e.slot) === 'back')
        .sort((a, b) => a.hp - b.hp || a.slot - b.slot)[0] ?? lowestHpEnemy(ctx, ctx.target);
      if (!back) return false;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.65), ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, back, dmg, {
        source: 'dao_resonance',
        resonanceId: 'mirrorPursuit',
        resonanceName: '双锋映月',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        chainFrom: '追击映月',
        report: (dealt) => `${owner.name}【道韵共鸣·双锋映月】倒影切后斩${back.name} ${dealt}`,
      });
      if (res.brokeShield) {
        ctx.dispatchNested('on_shield_break', { actor: owner, target: back, absorbed: res.absorbed, chainFrom: '双锋映月' });
      }
      return res.dealt > 0;
    },
  },

  // 20: 生 × 雷
  {
    id: 'jadeVortex',
    name: '碧玉漩涡',
    needs: ['torrent', 'flow'],
    families: ['regen', 'chain'],
    tier: 'hidden',
    blurb: '主动溢疗触发逆流时，卷起灵涡对随机/最低血 2 名敌人降防 20%（2动）并补 40% 攻灵伤！',
    clue: '**逆流**化涡，**导流**卷澜；生机极盛则碎敌甲骨。',
    plainHint: '治疗角色同时赋予：人物【逆流】+ 胸甲【导流】。',
    priority: 35,
    triggers: ['on_overheal'],
    run(owner, ctx) {
      if (ctx.actor !== owner || !isLiving(owner) || !hasResonance(owner, 'jadeVortex')) return false;
      if ((ctx.overflow ?? 0) <= 0) return false;
      const targets = livingFoes(ctx)
        .sort((a, b) => a.hp - b.hp || a.slot - b.slot)
        .slice(0, 2);
      if (!targets.length) return false;
      const dmg = scaleChainValue(Math.floor(owner.atk * 0.4), ctx.chainDepth);
      let fired = false;
      for (const foe of targets) {
        ctx.actions.applyStatus(owner, foe, 'shred', 2, { value: 0.8 });
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          resonanceId: 'jadeVortex',
          resonanceName: '碧玉漩涡',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          chainFrom: '逆流导流',
          report: (dealt) => `${owner.name}【道韵共鸣·碧玉漩涡】灵涡破甲并击伤${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) fired = true;
      }
      return fired;
    },
  },
] as const;

export const DAO_RESONANCE_MAP: ReadonlyMap<string, DaoResonanceDef> = new Map(
  DAO_RESONANCES.map((r) => [r.id, r]),
);

/** 返回一名角色当前 1–3 个道韵槽激活的全部共鸣（支持三槽三角同时点亮多组）。 */
export function findUnitResonances(keys: readonly Art['key'][]): DaoResonanceDef[] {
  if (keys.length < 2) return [];
  return DAO_RESONANCES.filter((r) => r.needs.every((need) => keys.includes(need)));
}

export function previewUnitResonances(
  keys: readonly Art['key'][],
  unit: UnitRuntime,
  party: UnitRuntime[],
): { id: string; name: string; hint: string; missing?: string }[] {
  return findUnitResonances(keys).map((r) => {
    let missing: string | undefined;
    if (r.id === 'sharedRoot' && !party.some((u) => u.uid !== unit.uid && !u.shadeOf && rowRank(u.slot) === rowRank(unit.slot))) {
      missing = '需同排队友';
    } else if (r.id === 'twinBolt' && skillAction(unit.skill) !== 'hit') {
      missing = '需伤害技能';
    }
    return { id: r.id, name: r.name, hint: missing ?? r.blurb, missing };
  });
}

// 模块加载时将全部非旧兼容型共鸣自动注册到统一 CombatRuleBus
for (const def of DAO_RESONANCES) {
  if (def.legacyLinked || !def.run || !def.triggers.length) continue;
  const runFn = def.run;
  registerBusRule({
    id: `dao:${def.id}`,
    source: 'dao_resonance',
    name: def.name,
    priority: def.priority,
    perUnitTurnLimit: 1,
    triggers: def.triggers,
    run: runFn,
  });
}
