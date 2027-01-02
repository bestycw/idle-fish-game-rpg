import { getProgressionBand } from './progressionLadder.js';
import type { PlayerState } from '../shared/types.js';
import { transactItems } from '../items/ledger.js';
import { grantDaoSeals } from '../economy/resourceSpine.js';
import type { NatalArtifactForm } from '../equipment/natalArtifact.js';
import { EXPEDITION_BLESSING_MAP } from '../expedition/blessings.js';
import { overLevelCount } from '../character/realmLadder.js';
import { THUNDER_MARK_MULTIPLIERS } from '../combat/numericalModel.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 开放修仙外挂中枢：天道四枝择道 × 雷纹凡/地/天品道基 × 六大隐藏天机秘闻
 * - 纯增量零重构：不动底层 combat/growth/wear/realmLadder/bands
 * - 统一语法：所有破格奖励与隐藏奇遇最终全部反哺《道藏》因果规则与秘境/破劫实战
 * ═══════════════════════════════════════════════════════════════════════════
 */

export type DaoBranchId = 'causal' | 'aspect' | 'demon' | 'artifact';

export interface DaoBranchDef {
  id: DaoBranchId;
  name: string;
  shortLabel: string;
  sealChar: string;
  tag: string;
  poeticLine: string;
  unlocksSummary: string;
  primaryBonus: string;
  ctaTarget: 'codex' | 'gacha' | 'trials:expedition' | 'workshop:artifact';
}

export const DAO_BRANCHES: readonly DaoBranchDef[] = [
  {
    id: 'causal',
    name: '因果阵道',
    shortLabel: '阵道',
    sealChar: '阵',
    tag: '自编连招 · 连锁轰炸',
    poeticLine: '亲手把暴击、破盾、回血串成连环炮，一击炸出满屏连携。',
    unlocksSummary: '立得：开启《道藏》自编连招阵盘 + 0 体力木桩试刀',
    primaryBonus: '主修特权：提前开第 3 法阵槽，摸鱼每 4 小时额外 +1 悟道印',
    ctaTarget: 'codex',
  },
  {
    id: 'aspect',
    name: '诸圣法相道',
    shortLabel: '法相',
    sealChar: '圣',
    tag: '名宿附体 · 零养成变身',
    poeticLine: '请李白、项羽等古圣英灵附身，不花一分升级费直接改写技能。',
    unlocksSummary: '立得：开启名宿附体神龛 + 秘境通关掉落名宿残魂',
    primaryBonus: '主修特权：洞府坊市每日额外多刷 1 尊高品名宿残魂',
    ctaTarget: 'gacha',
  },
  {
    id: 'demon',
    name: '劫海魔修道',
    shortLabel: '魔修',
    sealChar: '劫',
    tag: '以战养战 · 高危高爆',
    poeticLine: '越敢拉高难度与心魔对拼，越能从魔主身上扒出绝版禁忌件。',
    unlocksSummary: '立得：开启心魔劫（高爆奇珍）+ 秘境高煞阶与魔主加码',
    primaryBonus: '主修特权：挂机暗聚劫势，魔主加码免费开首槽爆奇珍',
    ctaTarget: 'trials:expedition',
  },
  {
    id: 'artifact',
    name: '万物器灵道',
    shortLabel: '器灵',
    sealChar: '器',
    tag: '法宝觉醒 · 器灵助战',
    poeticLine: '让本命法宝长出双神通、兵器自主斩敌，站着也能打穿深渊。',
    unlocksSummary: '立得：开启《道藏》器灵赋予台 + 本命法宝神通进阶',
    primaryBonus: '主修特权：本命法宝提前开双神通槽，喂装升阶收益 +25%',
    ctaTarget: 'workshop:artifact',
  },
] as const;

export const DAO_BRANCH_MAP = new Map<DaoBranchId, DaoBranchDef>(
  DAO_BRANCHES.map((b) => [b.id, b]),
);

// ─── 天劫雷纹加码 → 凡品 / 地品 / 天品无暇道基 ────────────────────────────────────

export type RealmGrade = 'mortal' | 'earth' | 'heaven';

export interface ThunderMarkSpec {
  marks: 0 | 1 | 2 | 3;
  grade: RealmGrade;
  label: string;
  gradeTitle: string;
  pressureMult: number;
  ruleAffixCount: number;
  rewardSummary: string;
}

export const THUNDER_MARK_SPECS: readonly ThunderMarkSpec[] = [
  {
    marks: 0,
    grade: 'mortal',
    label: '顺天平劫',
    gradeTitle: '凡品道基',
    pressureMult: THUNDER_MARK_MULTIPLIERS[0]!.pressureMult,
    ruleAffixCount: 0,
    rewardSummary: '稳健破境，领取大道道果，随时可 0 体力重渡补证',
  },
  {
    marks: 1,
    grade: 'earth',
    label: '一纹紫雷',
    gradeTitle: '地品道基',
    pressureMult: THUNDER_MARK_MULTIPLIERS[1]!.pressureMult,
    ruleAffixCount: 1,
    rewardSummary: '解锁【雷纹超频印】（法阵1槽免连携衰减）+ 破境逆天改命（血×1.45 · 攻×1.24）',
  },
  {
    marks: 2,
    grade: 'earth',
    label: '二纹玄雷',
    gradeTitle: '地品·上乘',
    pressureMult: THUNDER_MARK_MULTIPLIERS[2]!.pressureMult,
    ruleAffixCount: 2,
    rewardSummary: '地品道基 + 额外寻访帖 ×1 与悟道印嘉奖（血×1.98 · 攻×1.48）',
  },
  {
    marks: 3,
    grade: 'heaven',
    label: '三纹九霄',
    gradeTitle: '天品·无暇道基',
    pressureMult: THUNDER_MARK_MULTIPLIERS[3]!.pressureMult,
    ruleAffixCount: 3,
    rewardSummary: '永久撬开因果回路【4段连携 · 第4段125%暴走】（血×2.55 · 攻×1.75 · 雷劫金身需法阵连携破阵）',
  },
] as const;

export const GRADE_RANK: Record<RealmGrade, number> = {
  mortal: 1,
  earth: 2,
  heaven: 3,
};

export function gradeLabelForOrder(order: number, grade: RealmGrade): string {
  if (order === 4) {
    if (grade === 'heaven') return '九品鸿蒙金丹';
    if (grade === 'earth') return '七品灵丹';
    return '五品凡丹';
  }
  if (grade === 'heaven') return '天品无暇';
  if (grade === 'earth') return '地品上乘';
  return '凡品道基';
}

export function thunderSpecForMarks(marks: number): ThunderMarkSpec {
  const clamped = Math.max(0, Math.min(3, Math.floor(marks))) as 0 | 1 | 2 | 3;
  return THUNDER_MARK_SPECS[clamped]!;
}

// ─── 六大隐藏设计：《天机秘闻录》注册表（发现第 1 条前界面零剧透！） ─────────────────────

export type SecretDiscoveryId =
  | 'secret_boss_key_stealth'
  | 'secret_topology_taiji'
  | 'secret_topology_infinity'
  | 'secret_topology_one_sword'
  | 'secret_artifact_extremist'
  | 'secret_artifact_chaos'
  | 'secret_solo_victory'
  | 'secret_brink_comeback'
  | 'secret_greed_rift'
  | 'secret_rogue_avatar'
  | 'secret_aspect_destiny'
  | 'secret_qi_monster';

export interface SecretDiscoveryDef {
  id: SecretDiscoveryId;
  category: '双界秘闻' | '因果秘谱' | '器灵异变' | '野生破格' | '元婴奇谈' | '宿命暗线';
  title: string;
  rumor: string;
  discoveryText: string;
  rewardNote: string;
}

export const SECRET_DISCOVERIES: readonly SecretDiscoveryDef[] = [
  {
    id: 'secret_boss_key_stealth',
    category: '双界秘闻',
    title: '瞒天过海 · 暗度陈仓',
    rumor: '传闻有人在工位端详架构文档时，竟能神游吐纳而不露痕迹……',
    discoveryText: '你在老板键伪装的 RFC 技术文档中悄然运转灵脉，参透【暗度陈仓】之法！',
    rewardNote: '切回获首回隐匿护盾与摸鱼灵韵，文档内接口行已可静默吐纳压劫',
  },
  {
    id: 'secret_topology_taiji',
    category: '因果秘谱',
    title: '太极闭环 · 器灵合道',
    rumor: '若《道藏》因果连线首尾相衔成圆，本命器灵似会自行苏醒……',
    discoveryText: '因果电路首次首尾相连成圆，唤醒隐藏拓扑牌型【太极闭环】！',
    rewardNote: '实战中每回合首次达成 2 段连携，本命法宝无视冷却自动追击 1 次',
  },
  {
    id: 'secret_topology_infinity',
    category: '因果秘谱',
    title: '∞ 双环过载',
    rumor: '有阵修疯子在同一副阵图内焊出两道独立闭环，天地法则竟为之松动……',
    discoveryText: '你在同一套构筑中构出双闭环，引动隐藏法则【∞ 双环过载】！',
    rewardNote: '本场战斗因果回路连携深度额外 +1，极速突破天道封锁',
  },
  {
    id: 'secret_topology_one_sword',
    category: '因果秘谱',
    title: '一剑破万法',
    rumor: '弃繁就简、独留一条自编法阵却串起四重因果者，剑气无双……',
    discoveryText: '仅凭 1 条自编法阵借器纹法相串出 ≥4 跳长链，悟得【一剑破万法】！',
    rewardNote: '该单链规则伤强制穿盾破壁且伤害飙升 +60%',
  },
  {
    id: 'secret_artifact_extremist',
    category: '器灵异变',
    title: '偏执器灵 · 剑魔入道',
    rumor: '若只以单一部位极品喂养本命法宝，器灵恐生偏执异变……',
    discoveryText: '单脉灵气碾压余脉，你的本命器灵发生极偏异变，杀意与吸灵暴涨！',
    rewardNote: '开战自损 5% 血化作 +22% 暴伤与 +18% 吸血，暗通卖血/溢疗因果流',
  },
  {
    id: 'secret_artifact_chaos',
    category: '器灵异变',
    title: '混沌道胎 · 四脉绝衡',
    rumor: '四脉误差不过毫厘之时，混沌初开，法宝竟可提前容双神通……',
    discoveryText: '四脉灵气严丝合缝，提前孕育终极隐藏器灵【混沌道胎】！',
    rewardNote: '全队攻血 +10%、四态灵性共生，且无视等级提前解封第 2 神通槽',
  },
  {
    id: 'secret_solo_victory',
    category: '野生破格',
    title: '孤勇证道 · 单骑破阵',
    rumor: '敢遣独人孤身入秘境而凯旋者，天道必降万物道韵……',
    discoveryText: '主角独骑破阵凯旋，震动天机，破格顿悟【万物赋予·借影】道韵！',
    rewardNote: '无视大境提前开放万物赋予与首枚道韵，悟道印 +15',
  },
  {
    id: 'secret_brink_comeback',
    category: '野生破格',
    title: '绝境血契 · 死里逃生',
    rumor: '全队垂死一线仍逆转战局之人，方有资格执掌禁忌血律……',
    discoveryText: '全队残血低于二成仍反败为胜，破格解封禁忌律【以血换威】！',
    rewardNote: '《道藏》提前解封【以血换威】改写律，寻访帖 +1',
  },
  {
    id: 'secret_greed_rift',
    category: '野生破格',
    title: '贪极裂劫 · 独闯心魔',
    rumor: '两度弃传送阵而不归、贪婪加码者，心魔裂缝将提前为其洞开……',
    discoveryText: '一趟秘境两度放弃撤离仍活着带宝出境，劫气撕裂天机直通心魔劫！',
    rewardNote: '无视是否主修魔道，提前开放【天机劫盘 · 心魔劫】与天机引劫',
  },
  {
    id: 'secret_rogue_avatar',
    category: '元婴奇谈',
    title: '斩三尸 · 婴归本体',
    rumor: '外派云游的元婴若得鸿蒙奇珍，未必甘心乖乖归位……',
    discoveryText: '你亲手擒服自立门户的叛逃元婴，收缴双倍神物并证得【斩三尸】！',
    rewardNote: '此后元婴巡游得宝气运提升，全队基础攻血永久底蕴 +5%',
  },
  {
    id: 'secret_aspect_destiny',
    category: '宿命暗线',
    title: '华夏宿命 · 隔世重逢',
    rumor: '某些青史留名的旧友或宿敌同附一阵时，会唤起未载于典籍的诗句……',
    discoveryText: '你无意间撮合了一组未标注的华夏历史宿命法相，战阵共鸣惊天！',
    rewardNote: '实战触发隐藏宿命联动特效与专属金色诗句战报',
  },
  {
    id: 'secret_qi_monster',
    category: '野生破格',
    title: '炼气极境 · 凡胎逆仙',
    rumor: '坊间传闻，有散修压在炼气境不肯筑基，硬生生将凡胎修到了数百层……',
    discoveryText: '你在炼气境压境不破直冲两百级，连巡山金丹老祖都看走了眼！',
    rewardNote: '解封【炼气老怪】双界奇闻，渡劫引雷时压境底蕴额外削弱天雷压迫',
  },
] as const;

export const SECRET_DISCOVERY_MAP = new Map<SecretDiscoveryId, SecretDiscoveryDef>(
  SECRET_DISCOVERIES.map((s) => [s.id, s]),
);

// ─── 元婴叛逃奇遇快照 ──────────────────────────────────────────────────────────

export interface RogueAvatarEncounter {
  id: string;
  realmId: string;
  realmName: string;
  aspectId?: string;
  aspectName: string;
  form: NatalArtifactForm;
  stolenBlessings: string[];
  stolenGold: number;
  stolenSeals: number;
  tauntLine: string;
}

export interface DaoOpenState {
  chosenBranches: DaoBranchId[];
  earlyUnlocks: string[];
  discoveredSecrets: SecretDiscoveryId[];
  bossKeyStealthSec?: number;
  bossKeySilentTaps?: number;
  bossKeyBuffReady?: boolean;
  smuggledBlessings?: string[];
  activeSmuggledBlessing?: string;
  rogueAvatar?: RogueAvatarEncounter;
  pendingLawReward?: boolean;
  recentSecretToast?: string;
}

const VALID_BRANCHES = new Set<string>(DAO_BRANCHES.map((b) => b.id));
const VALID_SECRETS = new Set<string>(SECRET_DISCOVERIES.map((s) => s.id));

export function normalizeDaoOpen(raw: unknown): DaoOpenState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { chosenBranches: [], earlyUnlocks: [], discoveredSecrets: [] };
  }
  const o = raw as Partial<DaoOpenState>;
  const chosenBranches = Array.isArray(o.chosenBranches)
    ? [...new Set(o.chosenBranches.filter((b): b is DaoBranchId => typeof b === 'string' && VALID_BRANCHES.has(b)))]
    : [];
  const earlyUnlocks = Array.isArray(o.earlyUnlocks)
    ? [...new Set(o.earlyUnlocks.filter((x): x is string => typeof x === 'string' && x.length > 0))]
    : [];
  const discoveredSecrets = Array.isArray(o.discoveredSecrets)
    ? [...new Set(o.discoveredSecrets.filter((s): s is SecretDiscoveryId => typeof s === 'string' && VALID_SECRETS.has(s)))]
    : [];
  const smuggledBlessings = Array.isArray(o.smuggledBlessings)
    ? o.smuggledBlessings
        .filter((x): x is string => typeof x === 'string' && EXPEDITION_BLESSING_MAP.has(x))
        .slice(-3)
    : undefined;
  const activeSmuggledBlessing =
    typeof o.activeSmuggledBlessing === 'string' && smuggledBlessings?.includes(o.activeSmuggledBlessing)
      ? o.activeSmuggledBlessing
      : undefined;
  const rawRogue = o.rogueAvatar as Partial<RogueAvatarEncounter> | undefined;
  const validRogue: RogueAvatarEncounter | undefined =
    rawRogue &&
    typeof rawRogue === 'object' &&
    typeof rawRogue.id === 'string' &&
    typeof rawRogue.realmId === 'string' &&
    typeof rawRogue.realmName === 'string' &&
    typeof rawRogue.aspectName === 'string' &&
    Array.isArray(rawRogue.stolenBlessings) &&
    Number.isFinite(rawRogue.stolenGold) &&
    Number.isFinite(rawRogue.stolenSeals)
      ? {
          id: rawRogue.id,
          realmId: rawRogue.realmId,
          realmName: rawRogue.realmName,
          aspectId: typeof rawRogue.aspectId === 'string' ? rawRogue.aspectId : undefined,
          aspectName: rawRogue.aspectName,
          form:
            rawRogue.form === 'sword' ||
            rawRogue.form === 'cauldron' ||
            rawRogue.form === 'mirror' ||
            rawRogue.form === 'seal'
              ? rawRogue.form
              : 'sword',
          stolenBlessings: rawRogue.stolenBlessings.filter(
            (b): b is string => typeof b === 'string' && EXPEDITION_BLESSING_MAP.has(b),
          ),
          stolenGold: Math.max(0, Math.floor(rawRogue.stolenGold!)),
          stolenSeals: Math.max(0, Math.floor(rawRogue.stolenSeals!)),
          tauntLine: typeof rawRogue.tauntLine === 'string' ? rawRogue.tauntLine : '「此宝与我更有缘！」',
        }
      : undefined;
  return {
    chosenBranches,
    earlyUnlocks,
    discoveredSecrets,
    ...(typeof o.bossKeyStealthSec === 'number' && o.bossKeyStealthSec > 0
      ? { bossKeyStealthSec: Math.floor(o.bossKeyStealthSec) }
      : {}),
    ...(typeof o.bossKeySilentTaps === 'number' && o.bossKeySilentTaps > 0
      ? { bossKeySilentTaps: Math.floor(o.bossKeySilentTaps) }
      : {}),
    ...(o.bossKeyBuffReady ? { bossKeyBuffReady: true } : {}),
    ...(smuggledBlessings?.length ? { smuggledBlessings } : {}),
    ...(activeSmuggledBlessing ? { activeSmuggledBlessing } : {}),
    ...(validRogue ? { rogueAvatar: validRogue } : {}),
    ...(o.pendingLawReward ? { pendingLawReward: true } : {}),
    ...(typeof o.recentSecretToast === 'string' && o.recentSecretToast ? { recentSecretToast: o.recentSecretToast } : {}),
  };
}

export function normalizeRealmGrades(raw: unknown): Partial<Record<number, RealmGrade>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Partial<Record<number, RealmGrade>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const order = Number(k);
    if (Number.isInteger(order) && order >= 1 && order <= 10 && (v === 'mortal' || v === 'earth' || v === 'heaven')) {
      out[order] = v;
    }
  }
  return out;
}

/**
 * 推算玩家实际已开启的大道枝干：
 * - 新档（已初始化 state.daoOpen）：严格只认玩家亲手在星盘点亮的 open.chosenBranches，绝不被秘境掉落/奇遇副产品抢占主修槽！
 * - 老档兼容（state.daoOpen == null）：按既有资产（法阵/法相/心魔/赋予/4重破劫）无损保底反推，绝不锁回老玩家！
 */
export function effectiveChosenBranches(state: PlayerState): DaoBranchId[] {
  if (state.daoOpen != null) {
    return normalizeDaoOpen(state.daoOpen).chosenBranches;
  }
  const set = new Set<DaoBranchId>();
  const cleared = Math.max(0, state.chapterCleared ?? 0);
  if ((state.customLaws?.length ?? 0) > 0 || (state.activeLaws?.length ?? 0) > 0) set.add('causal');
  if (Object.keys(state.soulAspects?.owned ?? {}).length > 0) set.add('aspect');
  if ((state.karma?.demonClears ?? 0) > 0 || Object.values(state.expeditionMeta?.highestClearedTierByRealm ?? {}).some((v) => v >= 1)) {
    set.add('demon');
  }
  if (state.twin?.hasTwin || (state.twin?.learned?.length ?? 0) > 0 || (state.daoCodex?.discoveredResonances?.length ?? 0) > 0) {
    set.add('artifact');
  }
  if (cleared >= 4) {
    set.add('causal');
    set.add('aspect');
    set.add('demon');
    set.add('artifact');
  }
  return [...set];
}

/** 当前待拍板的大道道果数（破入筑基境获首枚道果；此后每升大境或渡高阶天劫再增 1 枚，绝不在炼气期 Lv.13 提前引爆！） */
export function availableBranchPoints(state: PlayerState): number {
  if (getProgressionBand(state) < 3) return 0;
  const cleared = Math.max(0, state.chapterCleared ?? 0);
  let maxTier = 0;
  for (const raw of Object.values(state.roster ?? {})) {
    if (raw?.owned) maxTier = Math.max(maxTier, Math.floor(raw.breakthroughTier ?? 0));
  }
  const eff = effectiveChosenBranches(state);
  if (eff.length >= DAO_BRANCHES.length) return 0;
  const earned = Math.min(DAO_BRANCHES.length, Math.max(1, maxTier, Math.max(0, cleared - 1)));
  const explicitSpent = state.daoOpen != null ? normalizeDaoOpen(state.daoOpen).chosenBranches.length : 0;
  return Math.max(0, Math.min(DAO_BRANCHES.length - eff.length, earned - explicitSpent));
}

/** 前两枝为【主修道果】，享跨系统生态联动 */
export function primaryDaoBranches(state: PlayerState): DaoBranchId[] {
  return effectiveChosenBranches(state).slice(0, 2);
}

export function hasDaoBranch(state: PlayerState, branch: DaoBranchId): boolean {
  return effectiveChosenBranches(state).includes(branch);
}

export function isPrimaryDaoBranch(state: PlayerState, branch: DaoBranchId): boolean {
  return primaryDaoBranches(state).includes(branch);
}

export function chooseDaoBranch(
  state: PlayerState,
  branchId: DaoBranchId,
): { ok: boolean; state: PlayerState; message: string } {
  const def = DAO_BRANCH_MAP.get(branchId);
  if (!def) return { ok: false, state, message: '未知天道枝干。' };
  const current = effectiveChosenBranches(state);
  if (current.includes(branchId)) {
    return { ok: false, state, message: `【${def.name}】已经解封。` };
  }
  if (availableBranchPoints(state) <= 0) {
    return { ok: false, state, message: '暂无可用大道道果，请先破入筑基境（Lv.40）或继续破境飞升。' };
  }
  const open = normalizeDaoOpen(state.daoOpen);
  // 仅写入玩家亲手点选的枝干，避免老档推导值吃掉后续道果；
  // 同时若原本是未初始化 daoOpen 的老档，把老档已拥有的旧枝干转存进 earlyUnlocks，确保绝不倒退锁回！
  const baseChosen = state.daoOpen != null ? open.chosenBranches : [];
  const preservedEarly = [...open.earlyUnlocks];
  if (state.daoOpen == null) {
    for (const legacyBranch of current) {
      if (legacyBranch === 'causal') preservedEarly.push('causal_slot');
      else if (legacyBranch === 'aspect') preservedEarly.push('aspect_early');
      else if (legacyBranch === 'demon') preservedEarly.push('karma_rift', 'demon_slot');
      else if (legacyBranch === 'artifact') preservedEarly.push('twin_early');
    }
  }
  const nextChosen = [...new Set([...baseChosen, branchId])];
  const isPrimary = nextChosen.length <= 2;
  let next: PlayerState = {
    ...state,
    daoOpen: {
      ...open,
      chosenBranches: nextChosen,
      earlyUnlocks: [...new Set(preservedEarly)],
    },
  };
  // 择「万物器灵道」或「劫海魔修道」且尚无万物赋予道韵时，直赠基础双生与回春种子，确保择道即用绝不锁死新手第 8 步！
  if ((branchId === 'demon' || branchId === 'artifact') && !next.twin?.hasTwin) {
    next = {
      ...next,
      twin: {
        ...(next.twin ?? { hasTwin: true, learned: [], arts: [] }),
        hasTwin: true,
        learned: [...new Set([...(next.twin?.learned ?? []), 'regen' as const])],
      },
    };
  }
  // 择「劫海魔修道」顺势引动初阶劫气（+35），让玩家立见劫盘蓄势并可快速冲刺心魔劫
  if (branchId === 'demon') {
    const curKarma = next.karma ?? { heat: 0, demonClears: 0, lucidRunsLeft: 0, demonClearsToday: 0, demonDay: '' };
    if (curKarma.heat < 35) {
      next = {
        ...next,
        karma: { ...curKarma, heat: 35 },
      };
    }
  }
  return {
    ok: true,
    state: next,
    message: `✦ 择道成功！解封【${def.name}】${isPrimary ? `（入驻主修道果 · ${def.primaryBonus}）` : ''}！`,
  };
}

export function preserveLegacyDaoOpen(state: PlayerState): DaoOpenState {
  if (state.daoOpen != null) return normalizeDaoOpen(state.daoOpen);
  const inferred = effectiveChosenBranches(state);
  if ((state.chapterCleared ?? 0) >= 4) {
    return {
      chosenBranches: inferred,
      earlyUnlocks: [],
      discoveredSecrets: [],
    };
  }
  const preservedEarly: string[] = [];
  for (const legacyBranch of inferred) {
    if (legacyBranch === 'causal') preservedEarly.push('causal_slot');
    else if (legacyBranch === 'aspect') preservedEarly.push('aspect_early');
    else if (legacyBranch === 'demon') preservedEarly.push('karma_rift', 'demon_slot');
    else if (legacyBranch === 'artifact') preservedEarly.push('twin_early');
  }
  return {
    chosenBranches: [],
    earlyUnlocks: [...new Set(preservedEarly)],
    discoveredSecrets: [],
  };
}

export function grantSecretDiscovery(
  state: PlayerState,
  secretId: SecretDiscoveryId,
  opts: { earlyUnlock?: string; bonusGold?: number; bonusFate?: number; bonusSeals?: number } = {},
): { state: PlayerState; newlyDiscovered: boolean; message?: string } {
  const def = SECRET_DISCOVERIES.find((s) => s.id === secretId);
  if (!def) return { state, newlyDiscovered: false };
  const open = preserveLegacyDaoOpen(state);
  const already = open.discoveredSecrets.includes(secretId);
  const nextEarly = opts.earlyUnlock
    ? [...new Set([...open.earlyUnlocks, opts.earlyUnlock])]
    : open.earlyUnlocks;
  if (already && (!opts.earlyUnlock || open.earlyUnlocks.includes(opts.earlyUnlock))) {
    return { state, newlyDiscovered: false };
  }
  let next: PlayerState = {
    ...state,
    daoOpen: {
      ...open,
      earlyUnlocks: nextEarly,
      discoveredSecrets: already ? open.discoveredSecrets : [...open.discoveredSecrets, secretId],
      recentSecretToast: already ? open.recentSecretToast : `✦ 天机秘闻觉醒【${def.title}】：${def.rewardNote}`,
    },
  };
  if (!already) {
    const gains = [
      ...(opts.bonusGold ? [{ itemId: 'gold', count: opts.bonusGold }] : []),
      ...(opts.bonusFate ? [{ itemId: 'ticket', count: Math.max(1, Math.round(opts.bonusFate / 60)) }] : []),
    ];
    if (gains.length) {
      const tx = transactItems(next, { gain: gains });
      if (tx.ok) next = tx.state;
    }
    if (opts.bonusSeals) next = grantDaoSeals(next, opts.bonusSeals);
  }
  return {
    state: next,
    newlyDiscovered: !already,
    message: already ? undefined : `✦ 触发隐藏天机【${def.title}】！${def.rewardNote}`,
  };
}

export function clearSecretToast(state: PlayerState): PlayerState {
  if (!state.daoOpen?.recentSecretToast) return state;
  return { ...state, daoOpen: { ...normalizeDaoOpen(state.daoOpen), recentSecretToast: undefined } };
}

/**
 * 压境夯基渡劫减压：当前主角压境超门槛 +50/+100/+150 级时，削弱 1~3 纹天雷压迫（最高 -15%），
 * 让「压境不破」在冲击地品/天品无暇道基时拥有真实独享收益！
 */
export function overLevelThunderRelief(state: PlayerState): number {
  const hero = state.roster?.hero;
  if (!hero) return 0;
  const over = overLevelCount(hero.level ?? 1, hero.breakthroughTier ?? 0);
  if (over >= 150) return 0.15;
  if (over >= 100) return 0.12;
  if (over >= 50) return 0.06;
  return 0;
}

/** 检查并自动觉醒压境隐藏天机（如炼气期压至 Lv.200+ 触发【炼气极境 · 凡胎逆仙】） */
export function checkOverLevelSecrets(state: PlayerState): PlayerState {
  const hero = state.roster?.hero;
  if (!hero) return state;
  if ((hero.breakthroughTier ?? 0) === 0 && (hero.level ?? 1) >= 200) {
    const res = grantSecretDiscovery(state, 'secret_qi_monster', { bonusSeals: 10 });
    return res.state;
  }
  return state;
}

export function getRealmGrade(state: PlayerState, order: number): RealmGrade | undefined {
  return normalizeRealmGrades(state.realmGrades)[order];
}

export interface DaoFoundationSummary {
  mortalCount: number;
  earthCount: number;
  heavenCount: number;
  /** 全队外层底蕴攻血加成百分比（如 0.18 = +18%） */
  atkHpBonusPct: number;
  /** 地品及以上解锁【雷纹超频印】（第 1 法阵槽免疫连携衰减） */
  hasOverclockSeal: boolean;
  /** 天品无暇道基撬开规则总线深度 3 → 4，第 4 段 125% 暴走！ */
  maxChainDepth: 3 | 4;
  overdrive4: boolean;
}

export function daoFoundationSummary(state: PlayerState): DaoFoundationSummary {
  const grades = normalizeRealmGrades(state.realmGrades);
  let mortalCount = 0;
  let earthCount = 0;
  let heavenCount = 0;
  for (const g of Object.values(grades)) {
    if (g === 'heaven') heavenCount += 1;
    else if (g === 'earth') earthCount += 1;
    else if (g === 'mortal') mortalCount += 1;
  }
  const rogueBonus = normalizeDaoOpen(state.daoOpen).discoveredSecrets.includes('secret_rogue_avatar') ? 0.05 : 0;
  // 0 雷纹凡品保持原版基准数值平衡；引 1~3 纹雷劫证地/天品方可额外铸就底蕴（地+4% / 天+8%）
  const atkHpBonusPct = Number((earthCount * 0.04 + heavenCount * 0.08 + rogueBonus).toFixed(3));
  const hasOverclockSeal = earthCount > 0 || heavenCount > 0;
  const maxChainDepth: 3 | 4 = heavenCount > 0 ? 4 : 3;
  return {
    mortalCount,
    earthCount,
    heavenCount,
    atkHpBonusPct,
    hasOverclockSeal,
    maxChainDepth,
    overdrive4: heavenCount > 0,
  };
}

/** 破劫胜利结算道基品阶（支持 0 体力重渡旧劫补证升级，只升不降！） */
export function settleTribulationGrade(
  state: PlayerState,
  order: number,
  thunderMarks: number,
): { state: PlayerState; grade: RealmGrade; upgraded: boolean; line?: string } {
  const spec = thunderSpecForMarks(thunderMarks);
  const grades = normalizeRealmGrades(state.realmGrades);
  const prev = grades[order];
  const prevRank = prev ? GRADE_RANK[prev] : 0;
  const nextRank = GRADE_RANK[spec.grade];
  if (nextRank <= prevRank) {
    return { state, grade: prev ?? spec.grade, upgraded: false };
  }

  let next: PlayerState = {
    ...state,
    realmGrades: { ...grades, [order]: spec.grade },
  };
  const open = preserveLegacyDaoOpen(next);
  const needLawReward = spec.grade !== 'mortal' && (next.activeLaws?.length ?? 0) < 2;
  if (needLawReward) {
    next = { ...next, daoOpen: { ...open, pendingLawReward: true } };
  }

  // 引 1~3 纹雷劫证地/天品道基时额外赐予修为/整张寻访帖/悟道印（0纹凡品保持原版基准平衡）
  const gradeXiuwei = spec.grade === 'heaven' ? 160 : spec.grade === 'earth' ? 80 : 0;
  const ticketBonus = spec.grade === 'heaven' ? 2 : spec.grade === 'earth' ? 1 : 0;
  const sealBonus = spec.grade === 'heaven' ? 12 : spec.grade === 'earth' ? 6 : 0;
  const gains = [
    ...(gradeXiuwei > 0 ? [{ itemId: 'xiuwei', count: gradeXiuwei }] : []),
    ...(ticketBonus > 0 ? [{ itemId: 'ticket', count: ticketBonus }] : []),
  ];
  if (gains.length > 0) {
    const tx = transactItems(next, { gain: gains });
    if (tx.ok) next = tx.state;
  }
  if (sealBonus > 0) next = grantDaoSeals(next, sealBonus);

  const label = gradeLabelForOrder(order, spec.grade);
  const extra =
    spec.grade === 'heaven'
      ? '【因果回路已撬开至 4 段暴走 · 125%】'
      : spec.grade === 'earth'
        ? '【已获雷纹超频印 & 破境逆天改命资格】'
        : '';
  const bonusParts = [
    ...(gradeXiuwei > 0 ? [`修为 +${gradeXiuwei}`] : []),
    ...(ticketBonus > 0 ? [`寻访帖 +${ticketBonus}`] : []),
    ...(sealBonus > 0 ? [`悟道印 +${sealBonus}`] : []),
  ];
  const bonusStr = bonusParts.length > 0 ? `（${bonusParts.join(' · ')}）` : '';
  return {
    state: next,
    grade: spec.grade,
    upgraded: true,
    line: `✦ 证得第 ${order} 重【${label}】${prev ? '（重渡补证晋升！）' : ''}！${extra}${bonusStr}`,
  };
}

export function addSmuggledBlessing(state: PlayerState, blessingId: string): PlayerState {
  if (!EXPEDITION_BLESSING_MAP.has(blessingId)) return state;
  const open = preserveLegacyDaoOpen(state);
  const list = [...(open.smuggledBlessings ?? []), blessingId].slice(-3);
  const prevActive = open.activeSmuggledBlessing;
  const nextActive = prevActive && list.includes(prevActive) ? prevActive : list[0];
  return {
    ...state,
    daoOpen: {
      ...open,
      smuggledBlessings: list,
      activeSmuggledBlessing: nextActive,
    },
  };
}

export function setActiveSmuggledBlessing(state: PlayerState, blessingId?: string): PlayerState {
  const open = preserveLegacyDaoOpen(state);
  const list = open.smuggledBlessings ?? [];
  const nextActive = blessingId && list.includes(blessingId) ? blessingId : undefined;
  return {
    ...state,
    daoOpen: { ...open, activeSmuggledBlessing: nextActive },
  };
}

export function consumeActiveSmuggledBlessing(state: PlayerState): { state: PlayerState; consumed?: string } {
  const open = preserveLegacyDaoOpen(state);
  const active = open.activeSmuggledBlessing;
  if (!active) return { state };
  const list = [...(open.smuggledBlessings ?? [])];
  const idx = list.indexOf(active);
  if (idx < 0) return { state };
  list.splice(idx, 1);
  return {
    consumed: active,
    state: {
      ...state,
      daoOpen: {
        ...open,
        smuggledBlessings: list.length ? list : undefined,
        activeSmuggledBlessing: list[0],
      },
    },
  };
}
