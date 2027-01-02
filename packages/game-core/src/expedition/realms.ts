import type { BattleState, PlayerState, UnitRuntime } from '../shared/types.js';
import type { Art } from '../traits/shadows.js';
import { ARTS, knowsArt } from '../traits/shadows.js';
import type { Variant } from '../traits/twin.js';
import { isAdjacent } from '../formation/grid.js';
import { isLiving } from '../combat/lifecycle.js';
import { registerBusRule, scaleChainValue, type RuleBusContext } from '../combat/ruleBus.js';

export type ExpeditionRealmId =
  | 'realm_shield_corridor'
  | 'realm_oil_cavern'
  | 'realm_raven_cliff'
  | 'realm_blood_tomb'
  | 'realm_mirror_realm'
  | 'realm_void_abyss';

export interface ExpeditionRealmDef {
  id: ExpeditionRealmId;
  name: string;
  subtitle: string;
  depth: number;
  baseDungeonId: string;
  /** 可选：覆盖本卷掉落与预览的 75% 主倾向套装（与旧猎装副本线解耦，确保 6 卷涵盖 4 大套装！） */
  preferredSetId?: string;
  bossEncounterId: string;
  skirmishEncounterIds: readonly string[];
  eliteEncounterIds: readonly string[];
  anomalyField: Variant;
  basePressure: number;
  pressureStep: number;
  baseGoldPerDepth: number;
  baseFragmentsPerDepth: number;
  themeBlurb: string;
}

/** 首批 3 大主题秘境（5–7 层短局探索） */
export const EXPEDITION_REALMS: ExpeditionRealmDef[] = [
  {
    id: 'realm_shield_corridor',
    name: '盾鸣古廊',
    subtitle: '玄铁盾阵 · 借影断碑',
    depth: 6,
    baseDungeonId: 'gear_break_wall',
    bossEncounterId: 'boss_wall',
    skirmishEncounterIds: ['hunt_wall_patrol', 'wall'],
    eliteEncounterIds: ['wall', 'boss_wall'],
    anomalyField: 'regen',
    basePressure: 0.62,
    pressureStep: 0.09,
    baseGoldPerDepth: 14,
    baseFragmentsPerDepth: 2,
    themeBlurb: '重盾叠壁与古修影碑交错。破盾连携与分身阵法在此收益倍增。',
  },
  {
    id: 'realm_oil_cavern',
    name: '油火丹窟',
    subtitle: '丹炉炙火 · 溢疗增幅',
    depth: 6,
    baseDungeonId: 'gear_oil_well',
    bossEncounterId: 'boss_oil_furnace',
    skirmishEncounterIds: ['oil_cask', 'boss_oil'],
    eliteEncounterIds: ['boss_oil_furnace', 'boss_chaos_rite'],
    anomalyField: 'regen',
    basePressure: 1.06,
    pressureStep: 0.16,
    baseGoldPerDepth: 18,
    baseFragmentsPerDepth: 3,
    themeBlurb: '丹炉赤焰每回合灼烧双方；我方溢疗转化与溢疗因果法阵威力 +50%，医士续命与溢疗爆发在此如鱼得水。',
  },
  {
    id: 'realm_raven_cliff',
    name: '落鸦绝壁',
    subtitle: '穿列寒矢 · 雷兽绝涧',
    depth: 7,
    baseDungeonId: 'gear_arrow_lane',
    bossEncounterId: 'boss_warden',
    skirmishEncounterIds: ['archers', 'raiders'],
    eliteEncounterIds: ['boss_archers', 'boss_raiders'],
    anomalyField: 'chain',
    basePressure: 1.48,
    pressureStep: 0.22,
    baseGoldPerDepth: 22,
    baseFragmentsPerDepth: 3,
    themeBlurb: '绝壁暗箭与雷兽蜂巢潜伏。善用九宫错列、雷脉传导与候补轮换方能登顶。',
  },
  {
    id: 'realm_blood_tomb',
    name: '血煞古陵',
    subtitle: '暴击血潮 · 济世净疗',
    depth: 7,
    baseDungeonId: 'gear_raider_trail',
    bossEncounterId: 'boss_chaos_rite',
    skirmishEncounterIds: ['raiders', 'oil_cask'],
    eliteEncounterIds: ['boss_raiders', 'boss_chaos_rite'],
    anomalyField: 'regen',
    basePressure: 1.54,
    pressureStep: 0.23,
    baseGoldPerDepth: 24,
    baseFragmentsPerDepth: 3,
    themeBlurb: '古战煞气凝结成陵。主产【济世】套装与净疗引气神装，暴击叠流血与续航净化在此如鱼得水。',
  },
  {
    id: 'realm_mirror_realm',
    name: '镜花幻界',
    subtitle: '万影分身 · 锁心叠盾',
    depth: 7,
    baseDungeonId: 'gear_shield_vault',
    preferredSetId: 'set_suoxin',
    bossEncounterId: 'boss_shield_stack',
    skirmishEncounterIds: ['wall', 'archers'],
    eliteEncounterIds: ['boss_shield_stack', 'boss_archers'],
    anomalyField: 'chain',
    basePressure: 1.62,
    pressureStep: 0.24,
    baseGoldPerDepth: 26,
    baseFragmentsPerDepth: 4,
    themeBlurb: '虚实倒映的九宫幻境。主产【锁心】套装与蚀界驱盾/应激甲神装，借影与折阵能打出离奇连携。',
  },
  {
    id: 'realm_void_abyss',
    name: '万法归墟',
    subtitle: '八层深渊 · 四法炼魔 · 名宿残魂秘藏',
    depth: 8,
    baseDungeonId: 'gear_wall_hard',
    bossEncounterId: 'boss_warden',
    skirmishEncounterIds: ['boss_shield_stack', 'boss_oil', 'raiders'],
    eliteEncounterIds: ['boss_wall', 'boss_oil_furnace', 'boss_archers'],
    anomalyField: 'chain',
    basePressure: 1.32,
    pressureStep: 0.23,
    baseGoldPerDepth: 30,
    baseFragmentsPerDepth: 4,
    themeBlurb: '终极 8 层万法深渊：炼魔台最多可注入 4 条魔道法则，通关必掉整张寻访帖与名宿残魂！',
  },
];

export const EXPEDITION_REALM_MAP: Map<ExpeditionRealmId, ExpeditionRealmDef> = new Map(
  EXPEDITION_REALMS.map((r) => [r.id, r]),
);

export function registerExpeditionRealm(def: ExpeditionRealmDef): void {
  const idx = EXPEDITION_REALMS.findIndex((r) => r.id === def.id);
  if (idx >= 0) EXPEDITION_REALMS[idx] = def;
  else EXPEDITION_REALMS.push(def);
  EXPEDITION_REALM_MAP.set(def.id, def);
}

export function unregisterExpeditionRealm(id: ExpeditionRealmId): boolean {
  const idx = EXPEDITION_REALMS.findIndex((r) => r.id === id);
  if (idx < 0) return false;
  EXPEDITION_REALMS.splice(idx, 1);
  EXPEDITION_REALM_MAP.delete(id);
  return true;
}

export function getExpeditionRealm(id: string): ExpeditionRealmDef | undefined {
  return EXPEDITION_REALM_MAP.get(id as ExpeditionRealmId);
}

/** 通用「炼魔台」可喂给任意秘境魔主的法则目录（扩展自盾鸣廊养敌，全秘境通用）。 */
export interface DemonInfusionDef {
  id: Art['key'];
  name: string;
  epithet: string;
  pressureBonus: number;
  relicChanceBonus: number;
  threatHint: string;
}

export const DEMON_INFUSIONS: readonly DemonInfusionDef[] = [
  {
    id: 'borrow',
    name: '借影',
    epithet: '千面',
    pressureBonus: 0.1,
    relicChanceBonus: 0.18,
    threatHint: '魔主开战召唤影卫替死，需群攻或先清影卫。',
  },
  {
    id: 'raise',
    name: '还阳',
    epithet: '还魂',
    pressureBonus: 0.08,
    relicChanceBonus: 0.16,
    threatHint: '魔主击杀后可召回消散分身，切忌减员送气。',
  },
  {
    id: 'lastShot',
    name: '殉影',
    epithet: '葬影',
    pressureBonus: 0.12,
    relicChanceBonus: 0.22,
    threatHint: '击杀魔主分身将遭反击遗箭，需护盾或控血承压。',
  },
  {
    id: 'spring',
    name: '回春',
    epithet: '不朽',
    pressureBonus: 0.1,
    relicChanceBonus: 0.18,
    threatHint: '魔主溢疗转高额护盾，建议带破盾或禁疗手段。',
  },
  {
    id: 'spark',
    name: '引雷',
    epithet: '天劫',
    pressureBonus: 0.12,
    relicChanceBonus: 0.2,
    threatHint: '魔主直击沿邻格跳雷，九宫分散站位可断链。',
  },
  {
    id: 'returnSoul',
    name: '返魂',
    epithet: '九幽',
    pressureBonus: 0.14,
    relicChanceBonus: 0.24,
    threatHint: '魔主首倒可借友军治疗复起，先斩护法医士。',
  },
] as const;

export const MAX_DEMON_INFUSIONS = 3;

export function maxInfusionsForRealm(realmId: ExpeditionRealmId): number {
  return realmId === 'realm_void_abyss' ? 4 : MAX_DEMON_INFUSIONS;
}

export function availableDemonInfusions(player: PlayerState): DemonInfusionDef[] {
  return DEMON_INFUSIONS.filter((d) => knowsArt(player, d.id));
}

export function previewDemonBoss(realmId: ExpeditionRealmId, infusions: readonly Art['key'][]): {
  title: string;
  pressureMultiplier: number;
  relicBonusChance: number;
  threats: string[];
} {
  const realm = getExpeditionRealm(realmId);
  const cap = maxInfusionsForRealm(realmId);
  const valid = [...new Set(infusions)]
    .map((id) => DEMON_INFUSIONS.find((d) => d.id === id))
    .filter((d): d is DemonInfusionDef => Boolean(d))
    .slice(0, cap);

  if (!valid.length) {
    return {
      title: `${realm?.name ?? '秘境'}·守关魔主`,
      pressureMultiplier: 1,
      relicBonusChance: 0,
      threats: ['本卷终层守关首领，击破后即可满载凯旋。'],
    };
  }

  const epithets = valid.map((v) => v.epithet).join('');
  const rankTitle =
    valid.length >= 4 ? '归墟魔皇' : valid.length === 3 ? '魔尊' : valid.length === 2 ? '魔侯' : '魔将';
  return {
    title: `${epithets}${rankTitle}（${realm?.name ?? '秘境'}）`,
    pressureMultiplier: Number((1 + valid.reduce((sum, v) => sum + v.pressureBonus, 0)).toFixed(2)),
    relicBonusChance: Number(valid.reduce((sum, v) => sum + v.relicChanceBonus, 0).toFixed(2)),
    threats: valid.map((v) => `${ARTS[v.id].name}：${v.threatHint}`),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 秘境行 2.0：六卷专属场地天道法则 + 煞阶 0~10 + 局外永久「秘境灵枢」天赋树
// ═══════════════════════════════════════════════════════════════════════════

export interface RealmLawDef {
  realmId: ExpeditionRealmId;
  name: string;
  shortTag: string;
  blurb: string;
  onBattleStart?: (state: BattleState) => void;
}

export const REALM_LAWS: readonly RealmLawDef[] = [
  {
    realmId: 'realm_shield_corridor',
    name: '天道法则 · 玄铁壁垒',
    shortTag: '破盾 +45%',
    blurb: '开战敌我全员获 18% 护盾；我方击破护盾时，额外对全体敌方造成 45% 攻穿甲雷伤。',
    onBattleStart(state) {
      for (const u of [...state.player.units, ...state.enemy.units]) {
        if (!u.shadeOf) u.shield += Math.max(1, Math.floor(u.maxHp * 0.18));
      }
    },
  },
  {
    realmId: 'realm_oil_cavern',
    name: '天道法则 · 丹炉赤焰',
    shortTag: '溢疗 ×1.5',
    blurb: '回合末双方受 4% 最大生命灼烧；我方所有溢疗转化与溢疗因果法阵威力 +50%。',
  },
  {
    realmId: 'realm_raven_cliff',
    name: '天道法则 · 绝壁疾风',
    shortTag: '先手必暴·跳雷',
    blurb: '开战我方身法最高 2 人暴击 +40；我方直击时额外向相邻敌方传导 30% 攻雷伤。',
    onBattleStart(state) {
      const fast = state.player.units
        .filter((u) => !u.shadeOf)
        .sort((a, b) => b.spd - a.spd || a.slot - b.slot)
        .slice(0, 2);
      for (const u of fast) u.critRating = (u.critRating ?? 0) + 40;
    },
  },
  {
    realmId: 'realm_blood_tomb',
    name: '天道法则 · 血煞凝潮',
    shortTag: '暴击叠血·引爆+35%',
    blurb: '我方暴击额外附加 1 层流血；本卷所有异常引爆法阵伤害 +35%。',
  },
  {
    realmId: 'realm_mirror_realm',
    name: '天道法则 · 镜花倒影',
    shortTag: '分身补气·折阵',
    blurb: '我方全员开战 +15 气；己方分身消散时立刻为主人补 14 气并造成 35% 攻反震伤。',
    onBattleStart(state) {
      for (const u of state.player.units) {
        if (!u.shadeOf) u.qi = Math.min(u.maxQi, u.qi + 15);
      }
    },
  },
  {
    realmId: 'realm_void_abyss',
    name: '天道法则 · 万法归墟',
    shortTag: '鸿蒙掉率翻倍',
    blurb: '开战全队 +20 气、+12% 护盾，且本卷天道秘宝池【鸿蒙禁忌】基础出货率翻倍！',
    onBattleStart(state) {
      for (const u of state.player.units) {
        if (!u.shadeOf) {
          u.qi = Math.min(u.maxQi, u.qi + 20);
          u.shield += Math.max(1, Math.floor(u.maxHp * 0.12));
        }
      }
    },
  },
] as const;

export const REALM_LAW_MAP = new Map<ExpeditionRealmId, RealmLawDef>(
  REALM_LAWS.map((l) => [l.realmId, l]),
);

export function getRealmLaw(realmId: ExpeditionRealmId): RealmLawDef | undefined {
  return REALM_LAW_MAP.get(realmId);
}

export function applyRealmLawOnStart(state: BattleState, realmId: ExpeditionRealmId): void {
  const law = REALM_LAW_MAP.get(realmId);
  if (!law) return;
  state.expeditionRealmLawId = realmId;
  law.onBattleStart?.(state);
  state.log.push(`【${law.name}】${law.blurb}`);
}

function isPlayerUnit(owner: UnitRuntime, ctx: RuleBusContext): boolean {
  return ctx.state.player.units.includes(owner);
}

registerBusRule({
  id: 'realm_law:shield_corridor',
  source: 'field',
  name: '场地法则·玄铁壁垒',
  priority: 30,
  perUnitTurnLimit: 1,
  triggers: ['on_shield_break'],
  run(owner, ctx) {
    if (ctx.state.expeditionRealmLawId !== 'realm_shield_corridor' || !isPlayerUnit(owner, ctx) || ctx.actor !== owner) {
      return false;
    }
    const foes = ctx.foes.filter((u) => isLiving(u) && u.hp > 0);
    if (!foes.length) return false;
    const dmg = scaleChainValue(Math.floor(owner.atk * 0.45), ctx.chainDepth);
    let any = false;
    for (const foe of foes) {
      if (!isLiving(foe) || foe.hp <= 0) continue;
      const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
        source: 'expedition_blessing',
        bypassShield: true,
        resonanceName: '场地·玄铁壁垒',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (d) => `【场地·玄铁壁垒】破盾雷震${foe.name} ${d}`,
      });
      if (res.dealt > 0) any = true;
    }
    return any;
  },
});

registerBusRule({
  id: 'realm_law:oil_cavern_burn',
  source: 'field',
  name: '场地法则·丹炉赤焰',
  priority: 86,
  perUnitTurnLimit: 1,
  triggers: ['on_turn_end'],
  run(owner, ctx) {
    if (ctx.state.expeditionRealmLawId !== 'realm_oil_cavern' || !isPlayerUnit(owner, ctx)) return false;
    const first = ctx.allies.find((u) => !u.shadeOf && isLiving(u));
    if (first !== owner) return false;
    for (const u of [...ctx.allies, ...ctx.foes]) {
      if (!isLiving(u) || u.shadeOf) continue;
      const burn = Math.max(1, Math.floor(u.maxHp * 0.04));
      u.hp = Math.max(1, u.hp - burn);
    }
    return true;
  },
});

registerBusRule({
  id: 'realm_law:raven_cliff_arc',
  source: 'field',
  name: '场地法则·绝壁疾风',
  priority: 40,
  perUnitTurnLimit: 1,
  triggers: ['on_direct_hit'],
  run(owner, ctx) {
    if (ctx.state.expeditionRealmLawId !== 'realm_raven_cliff' || !isPlayerUnit(owner, ctx) || ctx.actor !== owner || !ctx.target) {
      return false;
    }
    const neighbor = ctx.foes.find((u) => u !== ctx.target && isLiving(u) && isAdjacent(u.slot, ctx.target!.slot));
    if (!neighbor) return false;
    const dmg = scaleChainValue(Math.floor(owner.atk * 0.3), ctx.chainDepth);
    const res = ctx.actions.dealRuleDamage(owner, neighbor, dmg, {
      source: 'expedition_blessing',
      resonanceName: '场地·绝壁疾风',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
      report: (d) => `【场地·绝壁疾风】电弧跳斩${neighbor.name} ${d}`,
    });
    return res.dealt > 0;
  },
});

registerBusRule({
  id: 'realm_law:blood_tomb_bleed',
  source: 'field',
  name: '场地法则·血煞凝潮',
  priority: 36,
  perUnitTurnLimit: 2,
  triggers: ['on_crit'],
  run(owner, ctx) {
    if (ctx.state.expeditionRealmLawId !== 'realm_blood_tomb' || !isPlayerUnit(owner, ctx) || ctx.actor !== owner || !ctx.target || !isLiving(ctx.target)) {
      return false;
    }
    ctx.actions.applyStatus(owner, ctx.target, 'bleed', 2, { layers: 1, value: 0.04 });
    ctx.dispatchNested('on_dot_apply', { actor: owner, target: ctx.target, chainFrom: '场地·血煞凝潮' });
    return true;
  },
});

registerBusRule({
  id: 'realm_law:mirror_realm_shade',
  source: 'field',
  name: '场地法则·镜花倒影',
  priority: 34,
  perUnitTurnLimit: 2,
  triggers: ['on_shadow_vanish'],
  run(owner, ctx) {
    if (ctx.state.expeditionRealmLawId !== 'realm_mirror_realm' || !isPlayerUnit(owner, ctx) || ctx.actor !== owner) {
      return false;
    }
    ctx.actions.grantQi(owner, owner, 14, {
      source: 'expedition_blessing',
      resonanceName: '场地·镜花倒影',
      chainGroupId: ctx.chainGroupId,
      chainDepth: ctx.chainDepth,
    });
    const foe = ctx.foes.filter((u) => isLiving(u)).sort((a, b) => a.hp - b.hp)[0];
    if (foe) {
      ctx.actions.dealRuleDamage(owner, foe, scaleChainValue(Math.floor(owner.atk * 0.35), ctx.chainDepth), {
        source: 'expedition_blessing',
        resonanceName: '场地·镜花倒影',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (d) => `【场地·镜花倒影】分身消散反震${foe.name} ${d}`,
      });
    }
    return true;
  },
});

// ─── 煞阶攀登 (0 ~ 10) ───
export const MAX_SHA_TIER = 10;

export interface ShaTierSpec {
  tier: number;
  label: string;
  pressureBonus: number;
  lootMultiplierBonus: number;
  sealBonus: number;
  affixHint: string;
}

const SHA_CN = ['凡尘', '一煞', '二煞', '三煞', '四煞', '五煞', '六煞', '七煞', '八煞', '九煞', '十煞·绝顶'];

export function getShaTierSpec(tier: number): ShaTierSpec {
  const t = Math.max(0, Math.min(MAX_SHA_TIER, Math.floor(tier)));
  // 0~10 煞平滑递进（每煞 +22% 起，匹配前中段装备与强化增速，杜绝 2~3 煞全员满血碾压）
  const highShaBoost = t >= 4 ? Math.pow(t - 3, 1.3) * 0.14 : 0;
  const pressureBonus = Number((t * 0.22 + highShaBoost).toFixed(2));
  const lootMultiplierBonus = Number((t * 0.14).toFixed(2));
  const pct = Math.round(pressureBonus * 100);
  const lootPct = Math.round(lootMultiplierBonus * 100);
  return {
    tier: t,
    label: SHA_CN[t] ?? `${t}煞`,
    pressureBonus,
    lootMultiplierBonus,
    sealBonus: t * 3,
    affixHint:
      t === 0
        ? '标准难度，适合开荒与熟手试阵'
        : t <= 3
          ? `敌压 +${pct}% · 奖励倍率 +${lootPct}% · 魔主保底紫/金装`
          : t <= 6
            ? `敌压 +${pct}% · 敌方开战附带护盾 · 高额灵印与高阶奇物`
            : `极境煞阶：敌压 +${pct}% · 敌方附带厚盾、抗暴与先手 +12 气 · 鸿蒙出货飙升`,
  };
}

// ─── 局外永久「秘境灵枢」肉鸽天赋树 ───
export type ExpeditionTalentId =
  | 'talent_luck'
  | 'talent_reroll'
  | 'talent_opening_gift'
  | 'talent_third_reserve'
  | 'talent_merchant_craft'
  | 'talent_campfire_forge';

export interface ExpeditionTalentDef {
  id: ExpeditionTalentId;
  name: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  blurb: (level: number) => string;
}

export const EXPEDITION_TALENTS: readonly ExpeditionTalentDef[] = [
  {
    id: 'talent_luck',
    name: '气运加护',
    maxLevel: 3,
    baseCost: 12,
    costStep: 14,
    blurb: (lv) => `每级抬升三选一仙品 +4%、鸿蒙 +2% 掉率（当前 +${lv * 4}% / +${lv * 2}%）。`,
  },
  {
    id: 'talent_reroll',
    name: '洗签秘术',
    maxLevel: 2,
    baseCost: 15,
    costStep: 20,
    blurb: (lv) => `每局秘境自带 ${Math.max(1, lv)} 次免费「三选一洗签重抽」（当前 ${lv} 次）。`,
  },
  {
    id: 'talent_opening_gift',
    name: '开局赐福',
    maxLevel: 1,
    baseCost: 24,
    costStep: 0,
    blurb: (lv) => (lv > 0 ? '已生效：入卷初始额外赐福 1 次天道秘宝择选！' : '入卷初始额外赐福 1 次天道秘宝择选。'),
  },
  {
    id: 'talent_third_reserve',
    name: '三才候补',
    maxLevel: 1,
    baseCost: 20,
    costStep: 0,
    blurb: (lv) => (lv > 0 ? '已生效：秘境候补席位扩至 3 人，每层候补自回提升至 35%！' : '秘境候补席位从 2 人扩至 3 人，每层候补回血升至 35%。'),
  },
  {
    id: 'talent_merchant_craft',
    name: '商路通幽',
    maxLevel: 2,
    baseCost: 14,
    costStep: 16,
    blurb: (lv) => `秘境行脚商货价 -${Math.max(1, lv) * 15}%，且货架必含灵品以上秘宝（当前 -${lv * 15}%）。`,
  },
  {
    id: 'talent_campfire_forge',
    name: '营火悟阵',
    maxLevel: 1,
    baseCost: 18,
    costStep: 0,
    blurb: (lv) => (lv > 0 ? '已生效：营火调息回血升至 60%，且可在秘境中随时临阵改法阵！' : '解锁营火高阶调息（回血 60%）与秘境中临阵重编因果法阵。'),
  },
] as const;

export interface ExpeditionMetaState {
  /** 秘境通关/撤离永久积累的「秘境灵印」，用于点亮局外灵枢天赋 */
  seals: number;
  /** 每卷秘境已征服的最高煞阶（缺失代表未通凡尘 0 阶；0 代表已通凡尘解锁一煞） */
  highestClearedTierByRealm: Partial<Record<ExpeditionRealmId, number>>;
  /** 已点亮的秘境灵枢天赋等级 */
  talents: Partial<Record<ExpeditionTalentId, number>>;
  /** 每卷魔主连续未出命名神装的保底计数（达 2 次后第 3 趟必出本卷专属命名器纹！） */
  signaturePityByRealm?: Partial<Record<ExpeditionRealmId, number>>;
  /** 是否已消耗过新手「首探免费」机会（任何非 0 战免费撤退的结算都会消耗，1层未操作返回选卷不消耗） */
  maidenUsed?: boolean;
  /** 是否已完成过至少一趟有效首探（通关或至少打赢 1 战后的平安撤离），用于稳定持久化解封洞府与【初试锋芒】 */
  firstRunCompleted?: boolean;
  /** 未迈出第一步取消返回时锁定的开局随机种子（防止 0 消耗反复进退白嫖刷新开局赐福与第 1 层岔路） */
  lockedEntrySeed?: number;
  /** 未迈出第一步取消返回时锁定的满额开局三选一秘宝列表（彻底堵死切祈愿/引魔香/煞阶参数偷看改牌） */
  lockedOpeningChoices?: string[];
  /** 0 体力自由探索每日奖励计数（超额后仍可 0 体力无限试阵，但不产经济资源防击穿体力） */
  freeExploreRewardDay?: string;
  freeExploreRewardCount?: number;
}

export function normalizeExpeditionMeta(raw: unknown): ExpeditionMetaState {
  if (!raw || typeof raw !== 'object') {
    return { seals: 0, highestClearedTierByRealm: {}, talents: {} };
  }
  const o = raw as Partial<ExpeditionMetaState>;
  const seals = typeof o.seals === 'number' && Number.isFinite(o.seals) && o.seals >= 0 ? Math.floor(o.seals) : 0;
  const highestClearedTierByRealm: Partial<Record<ExpeditionRealmId, number>> = {};
  if (o.highestClearedTierByRealm && typeof o.highestClearedTierByRealm === 'object') {
    for (const [k, v] of Object.entries(o.highestClearedTierByRealm)) {
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_SHA_TIER) {
        highestClearedTierByRealm[k as ExpeditionRealmId] = v;
      }
    }
  }
  const talents: Partial<Record<ExpeditionTalentId, number>> = {};
  if (o.talents && typeof o.talents === 'object') {
    for (const def of EXPEDITION_TALENTS) {
      const lv = o.talents[def.id];
      if (typeof lv === 'number' && Number.isInteger(lv) && lv > 0) {
        talents[def.id] = Math.min(def.maxLevel, lv);
      }
    }
  }
  const lockedEntrySeed =
    typeof o.lockedEntrySeed === 'number' && Number.isInteger(o.lockedEntrySeed) && o.lockedEntrySeed > 0
      ? o.lockedEntrySeed
      : undefined;
  const lockedOpeningChoices = Array.isArray(o.lockedOpeningChoices)
    ? o.lockedOpeningChoices.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 3)
    : undefined;
  const signaturePityByRealm: Partial<Record<ExpeditionRealmId, number>> = {};
  if (o.signaturePityByRealm && typeof o.signaturePityByRealm === 'object') {
    for (const [k, v] of Object.entries(o.signaturePityByRealm)) {
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10) {
        signaturePityByRealm[k as ExpeditionRealmId] = v;
      }
    }
  }
  const freeExploreRewardDay = typeof o.freeExploreRewardDay === 'string' ? o.freeExploreRewardDay : undefined;
  const freeExploreRewardCount =
    typeof o.freeExploreRewardCount === 'number' && Number.isInteger(o.freeExploreRewardCount) && o.freeExploreRewardCount >= 0
      ? Math.min(20, o.freeExploreRewardCount)
      : 0;
  return {
    seals,
    highestClearedTierByRealm,
    talents,
    ...(Object.keys(signaturePityByRealm).length ? { signaturePityByRealm } : {}),
    ...(o.maidenUsed ? { maidenUsed: true } : {}),
    ...(o.firstRunCompleted ? { firstRunCompleted: true } : {}),
    ...(lockedEntrySeed != null ? { lockedEntrySeed } : {}),
    ...(lockedOpeningChoices && lockedOpeningChoices.length === 3 ? { lockedOpeningChoices } : {}),
    ...(freeExploreRewardDay ? { freeExploreRewardDay, freeExploreRewardCount } : {}),
  };
}

/** 是否仍具新手「首探免费」资格（未结算过任何一趟秘境、且零通关纪录） */
export function isMaidenExpeditionEligible(player: PlayerState): boolean {
  const meta = normalizeExpeditionMeta(player.expeditionMeta);
  return (
    !meta.maidenUsed &&
    (player.wins ?? 0) === 0 &&
    Object.keys(meta.highestClearedTierByRealm).length === 0
  );
}

export function getExpeditionTalentLevel(player: PlayerState, id: ExpeditionTalentId): number {
  return normalizeExpeditionMeta(player.expeditionMeta).talents[id] ?? 0;
}

export function unlockedShaTierForRealm(player: PlayerState, realmId: ExpeditionRealmId): number {
  const cleared = normalizeExpeditionMeta(player.expeditionMeta).highestClearedTierByRealm[realmId];
  if (cleared == null) return 0;
  return Math.min(MAX_SHA_TIER, cleared + 1);
}

export function talentUpgradeCost(def: ExpeditionTalentDef, currentLevel: number): number {
  return def.baseCost + currentLevel * def.costStep;
}

/** 破劫飞升已破重数（0~10），作为全游戏统一境界脊梁驱动双界摸鱼台与秘境收益 */
export function ascensionTierCount(player: PlayerState): number {
  const fromWorld = Array.isArray(player.worldProgress?.clearedRegions)
    ? player.worldProgress!.clearedRegions.length
    : 0;
  const fromLegacy = typeof player.chapterCleared === 'number' ? player.chapterCleared : 0;
  return Math.max(0, Math.min(10, Math.max(fromWorld, fromLegacy)));
}

/** 每渡过 1 重破劫天劫，秘境灵石与悟道印产出永久 +10%（十重飞升 ×2.00） */
export function ascensionLootMultiplier(player: PlayerState): number {
  return Number((1 + ascensionTierCount(player) * 0.1).toFixed(2));
}

export function upgradeExpeditionTalent(
  player: PlayerState,
  talentId: ExpeditionTalentId,
): { ok: boolean; state: PlayerState; message: string } {
  const def = EXPEDITION_TALENTS.find((t) => t.id === talentId);
  if (!def) return { ok: false, state: player, message: '未知灵枢天赋。' };
  const meta = normalizeExpeditionMeta(player.expeditionMeta);
  const cur = meta.talents[talentId] ?? 0;
  if (cur >= def.maxLevel) {
    return { ok: false, state: player, message: `【${def.name}】已达圆满。` };
  }
  const cost = talentUpgradeCost(def, cur);
  const mindset =
    typeof player.daoCodex?.mindset === 'number' && Number.isFinite(player.daoCodex.mindset)
      ? Math.max(0, Math.floor(player.daoCodex.mindset))
      : 0;
  const totalDaoSeals = meta.seals + mindset;
  if (totalDaoSeals < cost) {
    return { ok: false, state: player, message: `悟道印不足（需 ${cost}，当前 ${totalDaoSeals}）。` };
  }
  const takeSeals = Math.min(meta.seals, cost);
  const takeMindset = cost - takeSeals;
  const nextMeta: ExpeditionMetaState = {
    ...meta,
    seals: meta.seals - takeSeals,
    talents: { ...meta.talents, [talentId]: cur + 1 },
  };
  const nextDaoCodex =
    takeMindset > 0 && player.daoCodex
      ? { ...player.daoCodex, mindset: Math.max(0, mindset - takeMindset) }
      : player.daoCodex;
  return {
    ok: true,
    state: { ...player, expeditionMeta: nextMeta, ...(nextDaoCodex ? { daoCodex: nextDaoCodex } : {}) },
    message: `✦ 已点亮灵枢天赋【${def.name} Lv.${cur + 1}】！`,
  };
}
