import type { PlayerState, UnitRuntime } from '../shared/types.js';
import type { Art } from './shadows.js';
import type { SoulAspectArchetype } from '../character/soulAspects.js';
import { getSoulAspectDef, normalizeSoulAspects } from '../character/soulAspects.js';
import { countEquippedSets } from '../equipment/sets.js';
import { equippedItems } from '../equipment/bonuses.js';
import { registerBusRule, scaleChainValue, type RuleBusContext } from '../combat/ruleBus.js';
import { isLiving } from '../combat/lifecycle.js';
import { addBattleCreateHook } from '../plugins/lifecycleHooks.js';

export type DaoSchoolId = 'shadow' | 'thunder' | 'vitality' | 'bastion';

export interface DaoSchoolDef {
  id: DaoSchoolId;
  name: string;
  title: string;
  tagline: string;
  /** 核心玩法链路一句话 */
  loopSummary: string;
  /** 契合的装备套装 ID */
  gearSetIds: readonly string[];
  gearSetLabels: readonly string[];
  /** 契合的万物赋予道韵 */
  artKeys: readonly Art['key'][];
  /** 契合的《道藏》隐藏共鸣 ID */
  resonanceIds: readonly string[];
  /** 契合的名宿法相流派 */
  aspectArchetypes: readonly SoulAspectArchetype[];
  /** 契合的秘境主场 ID */
  homeRealmId: 'realm_shield_corridor' | 'realm_oil_cavern' | 'realm_raven_cliff' | 'realm_void_abyss';
  homeRealmName: string;
  /** 推荐喂魔道韵 */
  demonInfusions: readonly Art['key'][];
  /** 2/3/4 环成道实战加护描述 */
  tierCopy: {
    tier2: string;
    tier3: string;
    tier4: string;
  };
}

export const DAO_SCHOOLS: readonly DaoSchoolDef[] = [
  {
    id: 'shadow',
    name: '墨影道',
    title: '墨影 · 分身斩绝',
    tagline: '分身占位 × 破盾追击 × 替死反杀',
    loopSummary: '借影铺满空位 → 破军套 + 剑仙/化影法相斩杀 → 触发雷影/焚影连携收割',
    gearSetIds: ['set_pojun'],
    gearSetLabels: ['破军套'],
    artKeys: ['borrow', 'lastShot', 'reflect', 'guard', 'pursuit', 'raise'],
    resonanceIds: ['shadowTempest', 'soulDetonate', 'nineNetherRecall', 'substituteStrike', 'twinMoonSlash', 'shadowChainReap'],
    aspectArchetypes: ['shadow_step', 'sword_immortal', 'twin_heart'],
    homeRealmId: 'realm_shield_corridor',
    homeRealmName: '盾鸣古廊',
    demonInfusions: ['borrow', 'lastShot', 'raise'],
    tierCopy: {
      tier2: '全队暴击 +8%、穿透 +10',
      tier3: '分身消散或己方破盾时，向残血敌补斩 25% 攻穿盾影刃并回 8 气',
      tier4: '开战全队 +15 气，影刃威力升至 50% 攻',
    },
  },
  {
    id: 'thunder',
    name: '赤雷道',
    title: '赤雷 · 破盾跳链',
    tagline: '引雷跳伤 × 回路回气 × 全队大招连发',
    loopSummary: '破盾引线起爆 → 邻格跳雷高频回气 → 破阵/焚天法相引爆连锁天雷',
    gearSetIds: ['set_pojun', 'set_suoxin'],
    gearSetLabels: ['破军套', '锁心套'],
    artKeys: ['spark', 'circuit', 'chain', 'conduct', 'relay'],
    resonanceIds: ['twinBolt', 'mirrorThunder', 'bloodCircuit', 'thunderPursuit', 'staticAegis', 'thunderNirvana'],
    aspectArchetypes: ['war_breaker', 'starfire_blaze', 'imperial_edict'],
    homeRealmId: 'realm_raven_cliff',
    homeRealmName: '落鸦绝壁',
    demonInfusions: ['spark', 'borrow'],
    tierCopy: {
      tier2: '全队穿透 +12、开战全队 +12 气',
      tier3: '任意己方击破敌盾时，向敌全体降下 22% 攻天雷并全队回 8 气',
      tier4: '天雷升至 42% 攻，全队开战额外 +10 气',
    },
  },
  {
    id: 'vitality',
    name: '青生道',
    title: '青生 · 溢疗逆流',
    tagline: '高频回春 × 溢疗化煞 × 毒医返魂',
    loopSummary: '济世套 + 医圣/诡道法相拉满回春 → 溢疗逆流全额转伤 → 返魂绝境翻盘',
    gearSetIds: ['set_jishi'],
    gearSetLabels: ['济世套'],
    artKeys: ['regen', 'torrent', 'spring', 'poison', 'returnSoul', 'flow', 'mend'],
    resonanceIds: ['sharedRoot', 'bloodCircuit', 'bloodMirror', 'evergreenWall', 'plagueChain', 'venomShadow', 'meridianFlow', 'jadeVortex'],
    aspectArchetypes: ['heaven_mend', 'soul_hex'],
    homeRealmId: 'realm_oil_cavern',
    homeRealmName: '油火丹窟',
    demonInfusions: ['spring', 'returnSoul'],
    tierCopy: {
      tier2: '全队生命 +10%、韧性 +12',
      tier3: '触发溢疗时，向血量最高敌射出 28% 攻「生煞蚀波」并为其施加禁疗压制',
      tier4: '蚀波升至 55% 攻，并同步为己方最残血队友套 8% 生命生机盾',
    },
  },
  {
    id: 'bastion',
    name: '玄岳道',
    title: '玄岳 · 铁壁反震',
    tagline: '先手厚盾 × 护邻替死 × 破盾全屏反震',
    loopSummary: '铁壁/锁心套筑起前排壁垒 → 豪侠/奇谋法相抽气控场 → 盾反磨穿终层魔主',
    gearSetIds: ['set_tiebi', 'set_suoxin'],
    gearSetLabels: ['铁壁套', '锁心套'],
    artKeys: ['protect', 'guard', 'flow', 'returnSoul', 'spring'],
    resonanceIds: ['evergreenWall', 'staticAegis', 'soulLampCircuit', 'substituteStrike', 'sharedRoot'],
    aspectArchetypes: ['oath_guardian', 'gambit_tactician', 'demon_seal', 'ancient_relic'],
    homeRealmId: 'realm_void_abyss',
    homeRealmName: '万法归墟',
    demonInfusions: ['spring', 'returnSoul', 'lastShot'],
    tierCopy: {
      tier2: '开战全队获 12% 生命护盾、防御 +12',
      tier3: '己方破盾或分身消散时，向敌全体反震 28% 攻穿盾震波',
      tier4: '开战护盾升至 20% 生命，反震升至 55% 攻并全队回 12 气',
    },
  },
];

export const DAO_SCHOOL_MAP = new Map<DaoSchoolId, DaoSchoolDef>(
  DAO_SCHOOLS.map((s) => [s.id, s]),
);

export function getDaoSchoolDef(id: DaoSchoolId | undefined): DaoSchoolDef | undefined {
  return id ? DAO_SCHOOL_MAP.get(id) : undefined;
}

export interface DaoSchoolPillarStatus {
  id: 'gear' | 'aspect' | 'art' | 'resonance';
  label: string;
  done: boolean;
  detail: string;
}

export interface DaoSchoolEvaluation {
  school: DaoSchoolDef;
  pillars: DaoSchoolPillarStatus[];
  completedCount: number;
  tier: 0 | 2 | 3 | 4;
  tierLabel: string;
}

function collectAssignedArtKeys(player: PlayerState): string[] {
  const twin = player.twin;
  if (!twin) return [];
  const keys: string[] = [];
  if (Array.isArray(twin.arts)) {
    for (const entry of twin.arts) {
      if (entry?.key) keys.push(entry.key);
    }
  }
  if (twin.binding) {
    if (twin.binding.kind === 'person') keys.push('borrow');
    else if (twin.binding.kind === 'chest') keys.push('protect');
  }
  return keys;
}

/** 评估当前出战阵容在指定道统下的四维成型度（套装 / 法相 / 万物赋予 / 道藏共鸣） */
export function evaluateDaoSchool(player: PlayerState, schoolId: DaoSchoolId): DaoSchoolEvaluation {
  const school = DAO_SCHOOL_MAP.get(schoolId) ?? DAO_SCHOOLS[0];
  const deployedIds = Object.keys(player.formation ?? {}).filter(
    (id) => player.formation[id] != null && player.roster?.[id]?.owned,
  );

  // 1. 装备套装（任意出战角色凑齐契合 2 件套）
  let matchedSetName: string | null = null;
  for (const tid of deployedIds) {
    const equipped = equippedItems(player, tid);
    const counts = countEquippedSets(equipped.map((it) => it.setId));
    for (let i = 0; i < school.gearSetIds.length; i += 1) {
      if ((counts.get(school.gearSetIds[i]) ?? 0) >= 2) {
        matchedSetName = school.gearSetLabels[i];
        break;
      }
    }
    if (matchedSetName) break;
  }

  // 2. 名宿法相（任意出战角色附体契合派系法相）
  const aspects = normalizeSoulAspects(player);
  let matchedAspectName: string | null = null;
  for (const tid of deployedIds) {
    const aid = aspects.mounted[tid];
    if (!aid) continue;
    const def = getSoulAspectDef(aid);
    if (def && school.aspectArchetypes.includes(def.archetype)) {
      matchedAspectName = def.shortTitle;
      break;
    }
  }

  // 3. 万物赋予（已为角色/武器/胸甲赋予至少 1 条契合道韵）
  const activeArtKeys = collectAssignedArtKeys(player);
  const matchedArt = activeArtKeys.find((key) => school.artKeys.includes(key as Art['key']));

  // 4. 《道藏》共鸣（已实证收录至少 1 条该道统核心共鸣）
  const discoveredResonances = player.daoCodex?.discoveredResonances ?? [];
  const matchedRes = discoveredResonances.find((rid) => school.resonanceIds.includes(rid));

  const pillars: DaoSchoolPillarStatus[] = [
    {
      id: 'gear',
      label: '装备套装',
      done: Boolean(matchedSetName),
      detail: matchedSetName ? `已穿 ${matchedSetName}（2件+）` : `穿戴 ${school.gearSetLabels.join(' / ')} 2 件`,
    },
    {
      id: 'aspect',
      label: '名宿法相',
      done: Boolean(matchedAspectName),
      detail: matchedAspectName ? `已附体 ${matchedAspectName}` : '为出战道友附体契合派系法相',
    },
    {
      id: 'art',
      label: '万物赋予',
      done: Boolean(matchedArt),
      detail: matchedArt ? `已赋予契合道韵` : '给人/武器/胸甲赋予 1 条本道法则',
    },
    {
      id: 'resonance',
      label: '道藏共鸣',
      done: Boolean(matchedRes),
      detail: matchedRes ? '已实证收录本道共鸣' : '在秘境或战斗中实证 1 项本道共鸣',
    },
  ];

  const completedCount = pillars.filter((p) => p.done).length;
  const tier: 0 | 2 | 3 | 4 = completedCount >= 4 ? 4 : completedCount === 3 ? 3 : completedCount === 2 ? 2 : 0;
  const tierLabel =
    tier === 4 ? '万法归宗 (4/4)' : tier === 3 ? '道统大成 (3/4)' : tier === 2 ? '道统初成 (2/4)' : `修行中 (${completedCount}/4)`;

  return { school, pillars, completedCount, tier, tierLabel };
}

/** 选定或切换当前立志道统（零消耗，随时可换） */
export function setActiveDaoSchool(
  player: PlayerState,
  schoolId: DaoSchoolId,
): { ok: true; state: PlayerState; message: string } {
  const def = DAO_SCHOOL_MAP.get(schoolId) ?? DAO_SCHOOLS[0];
  return {
    ok: true,
    state: { ...player, activeDaoSchool: def.id },
    message: `已立道志【${def.title}】，秘境、坊市与道藏将联动指引本道构筑。`,
  };
}

/** 获取当前玩家生效的道统（若未手动选择，自动选成型度最高的道统） */
export function resolveActiveDaoSchool(player: PlayerState): DaoSchoolEvaluation {
  if (player.activeDaoSchool && DAO_SCHOOL_MAP.has(player.activeDaoSchool)) {
    return evaluateDaoSchool(player, player.activeDaoSchool);
  }
  const all = DAO_SCHOOLS.map((s) => evaluateDaoSchool(player, s.id));
  all.sort((a, b) => b.completedCount - a.completedCount);
  return all[0];
}

/** 判断某名宿法相是否契合指定道统 */
export function isAspectAlignedWithSchool(aspectId: string, schoolId: DaoSchoolId | undefined): boolean {
  if (!schoolId) return false;
  const school = DAO_SCHOOL_MAP.get(schoolId);
  const def = getSoulAspectDef(aspectId);
  if (!school || !def) return false;
  return school.aspectArchetypes.includes(def.archetype);
}

/** 组队时将当前激活道统印记写入出战单位，供开战钩子与实战连携总线读取 */
export function stampDaoSchoolOnParty(player: PlayerState, units: UnitRuntime[]): void {
  const evalRes = resolveActiveDaoSchool(player);
  if (evalRes.tier < 2) return;
  for (const u of units) {
    u.t3State = { ...(u.t3State ?? {}), daoSchool: evalRes.school.id, daoSchoolTier: evalRes.tier };
  }
}

// ─── 体系成道实战规则接入（通过标准 CombatRuleBus + onBattleCreate 钩子） ──────────────

function livingFoes(ctx: RuleBusContext): UnitRuntime[] {
  return ctx.foes.filter((u) => isLiving(u));
}

function livingAllies(ctx: RuleBusContext): UnitRuntime[] {
  return ctx.allies.filter((u) => isLiving(u) && !u.shadeOf);
}

let schoolHooksInstalled = false;

export function ensureDaoSchoolCombatHooks(): void {
  if (schoolHooksInstalled) return;
  schoolHooksInstalled = true;

  // 开战注入道统初成 / 大成 / 归宗属性与护盾
  addBattleCreateHook(
    'builtin_dao_school_synergy',
    (battle) => {
      const allies = battle.player.units.filter((u) => !u.shadeOf);
      const leader = allies[0];
      const schoolId = leader?.t3State?.daoSchool as DaoSchoolId | undefined;
      const tier = Number(leader?.t3State?.daoSchoolTier ?? 0);
      if (!schoolId || tier < 2) return;
      const school = DAO_SCHOOL_MAP.get(schoolId);
      if (!school) return;

      const tierLabel = tier >= 4 ? '万法归宗 (4/4)' : tier === 3 ? '道统大成 (3/4)' : '道统初成 (2/4)';
      for (const u of allies) {
        if (school.id === 'shadow') {
          u.critRating = (u.critRating ?? 0) + 8;
          u.penRating = (u.penRating ?? 0) + 10;
          if (tier >= 4) u.qi = Math.min(u.maxQi, u.qi + 15);
        } else if (school.id === 'thunder') {
          u.penRating = (u.penRating ?? 0) + 12;
          u.qi = Math.min(u.maxQi, u.qi + (tier >= 4 ? 22 : 12));
        } else if (school.id === 'vitality') {
          const hpGain = Math.max(1, Math.floor(u.maxHp * 0.1));
          u.maxHp += hpGain;
          u.hp += hpGain;
          u.tenacityRating = (u.tenacityRating ?? 0) + 12;
        } else if (school.id === 'bastion') {
          const shieldPct = tier >= 4 ? 0.2 : 0.12;
          u.shield += Math.max(1, Math.floor(u.maxHp * shieldPct));
          u.def += 12;
        }
      }
      battle.log.push(`【道统成道·${school.name} ${tierLabel}】${school.tierCopy.tier2}`);
    },
    30,
  );

  // 3/4 & 4/4 道统实战连携规则
  registerBusRule({
    id: 'dao_school_shadow_blade',
    source: 'dao_resonance',
    name: '墨影道·影刃',
    priority: 46,
    triggers: ['on_shield_break', 'on_shadow_vanish'],
    run(owner, ctx) {
      if (owner.t3State?.daoSchool !== 'shadow' || Number(owner.t3State?.daoSchoolTier ?? 0) < 3) return false;
      if (!isLiving(owner) || owner.shadeOf) return false;
      // 仅由队首存活单位代表全队触发，防止 5 人重复轰炸
      const leader = livingAllies(ctx)[0];
      if (leader !== owner) return false;
      const target = livingFoes(ctx).sort((a, b) => a.hp - b.hp || a.slot - b.slot)[0];
      if (!target) return false;
      const tier = Number(owner.t3State?.daoSchoolTier ?? 3);
      const dmg = scaleChainValue(Math.floor(owner.atk * (tier >= 4 ? 0.5 : 0.25)), ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, target, dmg, {
        source: 'dao_resonance',
        bypassShield: true,
        resonanceId: 'school_shadow',
        resonanceName: '墨影道·影刃',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【墨影道成道】影刃穿盾补斩${target.name} ${dealt}`,
      });
      owner.qi = Math.min(owner.maxQi, owner.qi + 8);
      return res.dealt > 0;
    },
  });

  registerBusRule({
    id: 'dao_school_thunder_storm',
    source: 'dao_resonance',
    name: '赤雷道·天雷',
    priority: 47,
    triggers: ['on_shield_break'],
    run(owner, ctx) {
      if (owner.t3State?.daoSchool !== 'thunder' || Number(owner.t3State?.daoSchoolTier ?? 0) < 3) return false;
      if (!isLiving(owner) || owner.shadeOf) return false;
      const leader = livingAllies(ctx)[0];
      if (leader !== owner) return false;
      const foes = livingFoes(ctx);
      if (!foes.length) return false;
      const tier = Number(owner.t3State?.daoSchoolTier ?? 3);
      const dmg = scaleChainValue(Math.floor(owner.atk * (tier >= 4 ? 0.42 : 0.22)), ctx.chainDepth);
      let any = false;
      for (const foe of foes) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          resonanceId: 'school_thunder',
          resonanceName: '赤雷道·天雷',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【赤雷道成道】破盾天雷轰击${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) any = true;
      }
      for (const ally of livingAllies(ctx)) {
        ally.qi = Math.min(ally.maxQi, ally.qi + 8);
      }
      return any;
    },
  });

  registerBusRule({
    id: 'dao_school_vitality_wave',
    source: 'dao_resonance',
    name: '青生道·生煞蚀波',
    priority: 48,
    triggers: ['on_overheal'],
    run(owner, ctx) {
      if (owner.t3State?.daoSchool !== 'vitality' || Number(owner.t3State?.daoSchoolTier ?? 0) < 3) return false;
      if (!isLiving(owner) || owner.shadeOf) return false;
      const leader = livingAllies(ctx)[0];
      if (leader !== owner) return false;
      const target = livingFoes(ctx).sort((a, b) => b.hp - a.hp || a.slot - b.slot)[0];
      if (!target) return false;
      const tier = Number(owner.t3State?.daoSchoolTier ?? 3);
      const dmg = scaleChainValue(Math.floor(owner.atk * (tier >= 4 ? 0.55 : 0.28)), ctx.chainDepth);
      const res = ctx.actions.dealRuleDamage(owner, target, dmg, {
        source: 'dao_resonance',
        resonanceId: 'school_vitality',
        resonanceName: '青生道·生煞蚀波',
        chainGroupId: ctx.chainGroupId,
        chainDepth: ctx.chainDepth,
        report: (dealt) => `【青生道成道】溢疗化煞蚀波击中${target.name} ${dealt}`,
      });
      if (tier >= 4) {
        const hurt = livingAllies(ctx).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (hurt) {
          ctx.actions.grantShield(owner, hurt, Math.max(1, Math.floor(hurt.maxHp * 0.08)), {
            source: 'dao_resonance',
            resonanceId: 'school_vitality',
            resonanceName: '青生道·生机盾',
            chainGroupId: ctx.chainGroupId,
            chainDepth: ctx.chainDepth,
            report: (amount) => `【青生道成道】生机盾护佑${hurt.name} +${amount}`,
          });
        }
      }
      return res.dealt > 0;
    },
  });

  registerBusRule({
    id: 'dao_school_bastion_quake',
    source: 'dao_resonance',
    name: '玄岳道·铁壁震波',
    priority: 49,
    triggers: ['on_shield_break', 'on_shadow_vanish'],
    run(owner, ctx) {
      if (owner.t3State?.daoSchool !== 'bastion' || Number(owner.t3State?.daoSchoolTier ?? 0) < 3) return false;
      if (!isLiving(owner) || owner.shadeOf) return false;
      const leader = livingAllies(ctx)[0];
      if (leader !== owner) return false;
      const foes = livingFoes(ctx);
      if (!foes.length) return false;
      const tier = Number(owner.t3State?.daoSchoolTier ?? 3);
      const dmg = scaleChainValue(Math.floor(owner.atk * (tier >= 4 ? 0.55 : 0.28)), ctx.chainDepth);
      let any = false;
      for (const foe of foes) {
        const res = ctx.actions.dealRuleDamage(owner, foe, dmg, {
          source: 'dao_resonance',
          bypassShield: true,
          resonanceId: 'school_bastion',
          resonanceName: '玄岳道·铁壁震波',
          chainGroupId: ctx.chainGroupId,
          chainDepth: ctx.chainDepth,
          report: (dealt) => `【玄岳道成道】铁壁穿盾震波反震${foe.name} ${dealt}`,
        });
        if (res.dealt > 0) any = true;
      }
      if (tier >= 4) {
        for (const ally of livingAllies(ctx)) {
          ally.qi = Math.min(ally.maxQi, ally.qi + 12);
        }
      }
      return any;
    },
  });
}

// 已由自由法则构筑引擎（buildSandbox.ts）取代固定 4 选 1 打卡成道钩子，避免惩罚玩家跨界混搭。
