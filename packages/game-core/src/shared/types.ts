import type { BattleSettlement } from '../reward/battleSettlement.js';

export type Row = 'front' | 'mid' | 'back';

export type Role =
  | 'flex'
  | 'tank'
  | 'st_burst'
  | 'aoe_dps'
  | 'st_ctrl'
  | 'aoe_ctrl'
  | 'group_amp'
  | 'st_heal'
  | 'aoe_heal';

export type Job =
  | 'vanguard'
  | 'assassin'
  | 'ranger'
  | 'mage'
  | 'warlock'
  | 'support'
  | 'healer'
  | 'adept';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** 伙伴与法相稀有度统一显示名（与装备五档普通/精良/稀有/史诗/传说保持一致） */
export const RARITY_LABELS: Record<Rarity, string> = {
  common: '普通',
  uncommon: '精良',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说',
};

export type EquipSlot =
  | 'weapon'
  | 'offhand'
  | 'head'
  | 'chest'
  | 'hands'
  | 'feet'
  | 'legs'
  | 'neck'
  | 'ring1'
  | 'ring2'
  | 'trinket1'
  | 'trinket2';

/** 正常阵容出战上限（九宫最多 9 格，V1 上限 5） */
export const MAX_PARTY_SIZE = 5;

/** 12 装备槽位列表 */
export const EQUIP_SLOTS: EquipSlot[] = [
  'weapon', 'offhand', 'head', 'chest', 'hands',
  'feet', 'legs', 'neck', 'ring1', 'ring2', 'trinket1', 'trinket2',
];

/** 战中可选行动：普攻 + 招牌技能（无通用防御；承伤由坦克技能/站位负责） */
export type ActionKind = 'attack' | 'skill';

/** 力系 / 灵系（仙剑向双轴；显示名随皮） */
export type DamageSchool = 'phys' | 'spirit';

/**
 * 九宫目标形状 id（数据驱动，可扩展）。
 * 内置见 targeting 注册表；新形状用 `registerTargetPattern`，不必改战斗主循环。
 */
export type TargetPattern = string;

/**
 * 单体伤害焦点策略 id（数据驱动）。
 * 内置：`lane`（默认对位）| `lowest_hp` | `front_row` | `backline` | `random`
 * 可用 `registerFocusPolicy` 注册新 id，无需改战斗主循环。
 */
export type FocusPolicyId = string;

export type StatusId = string;

/** 敌方抗控分级；玩家单位固定 normal */
export type UnitRank = 'normal' | 'elite' | 'boss';

export interface CcDrEntry {
  /** 本窗口内已成功挂上次数 */
  applications: number;
  /** 目标再行动几次后窗口结束 */
  actsLeft: number;
}

/** 非状态类效果 kind（字符串可扩；内置见下） */
export type SkillEffectKind = string;

export interface SkillEffect {
  kind: SkillEffectKind;
  multiplier?: number;
  value?: number;
  /** 触发率 0～1；省略或 1 = 必发。自己掷骰，不吃精通/幸运。 */
  chance?: number;
}

export interface FollowUpDef {
  chance: number;
  multiplier?: number;
  targetPattern?: TargetPattern;
}

export interface ApplyStatusDef {
  statusId: StatusId;
  chance?: number;
  duration?: number;
  value?: number;
  layers?: number;
}

/** 软模式：同一 skillId 随战场条件变招（见 legendary-signature-kit） */
export type SoftModeWhen =
  | { kind: 'target_has_status'; statusId: StatusId }
  | { kind: 'target_under_cc' }
  | { kind: 'self_hp_below'; value: number }
  | { kind: 'target_hp_below'; value: number }
  | { kind: 'first_cast' }
  | { kind: 'target_has_shield' }
  | { kind: 'target_isolated' }
  | { kind: 'ally_downed' };

export interface SoftModeThen {
  multiplierDelta?: number;
  effectPatches?: SkillEffect[];
  statusPatches?: ApplyStatusDef[];
  followUp?: FollowUpDef;
  /** 等价追加 revive_ally 效果 */
  reviveAlly?: { hpRatio: number };
}

export interface SoftModeDef {
  when: SoftModeWhen;
  then: SoftModeThen;
  /** 玩家一句，如「猎印目标：斩杀加重」 */
  copy: string;
}

export interface SkillDef {
  id: string;
  name: string;
  nameKey?: string;
  blurb?: string;
  targetPattern: TargetPattern;
  tags: string[];
  multiplier: number;
  qiCost: number;
  applyStatus: ApplyStatusDef[];
  effects?: SkillEffect[];
  followUp?: FollowUpDef;
  /** 出手时按条件叠加的变招包；不改技能栏 */
  softModes?: SoftModeDef[];
  focusPolicy?: FocusPolicyId;
  damageSchool?: DamageSchool;
  aiWeight: number;
}

/** 九宫格：1–3 前排，4–6 中排，7–9 后排（左→右） */
export type GridSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type StatKey =
  | 'atk'
  | 'def'
  | 'res'
  | 'maxHp'
  | 'spd'
  | 'critRating'
  | 'critDmgRating'
  | 'penRating'
  | 'masteryRating'
  | 'tenacityRating'
  | 'fortuneRating'
  | 'dodge'
  | 'lifesteal'
  | 'critResist'
  | 'block'
  | 'counter'
  | 'resilience'
  | 'echo'
  | 'thorns'
  | 'steal'
  | 'qiSiphon'
  | 'qiRefund';

export interface AffixDef {
  id: string;
  name: string;
  stat: StatKey;
  min: number;
  max: number;
  /** 权重层：high=10, mid=6, low=3, verylow=1 */
  weight: number;
}

export interface AffixInstance {
  defId: string;
  name: string;
  stat: StatKey;
  value: number;
  /** 生成时的有效范围，与value使用相同单位；旧装备可缺省。 */
  min?: number;
  max?: number;
}

export type ConditionId =
  | 'skill_power'
  | 'basic_attack'
  | 'vs_front'
  | 'vs_back'
  | 'vs_healthy'
  | 'vs_wounded'
  | 'vs_status'
  | 'while_shielded'
  | 'dmg_taken_reduce'
  | 'dmg_taken_from_back'
  | 'momentum'
  | 'dull';

export interface ConditionAffix {
  defId: ConditionId;
  name: string;
  /** 0.08 = 8% */
  value: number;
  min: number;
  max: number;
  extreme?: boolean;
}

export interface Equipment {
  inheritance?: import('../traits/shadows.js').Legacy;
  /** 由敌方能力掉落的可携带规则（如应弦）。 */
  ruleId?: 'return_arrow';
  ruleSource?: string;
  /** 应弦变异；缺省即基础应弦，旧存档自动兼容。 */
  arrowVariant?: import('../dungeon/mixedHunt.js').ArrowVariant;
  /** 拾遗装备可正常使用，分解不产基础资源。 */
  scavenged?: true;
  /** 玩家收藏保护；不允许分解或作为封存源销毁。 */
  favorite?: boolean;
  id: string;
  name: string;
  slot: EquipSlot;
  rarity: Rarity;
  /** 装等：只抬底子 */
  itemLevel: number;
  /** 基础属性（固定，按槽位+品级+装等） */
  baseStats: Partial<Record<'atk' | 'def' | 'res' | 'maxHp' | 'spd', number>>;
  /** 随机词缀 */
  affixes: AffixInstance[];
  /** 条件词 0–2 */
  conditions?: ConditionAffix[];
  /** 稀有词缀（纯概率） */
  rareAffixes?: AffixInstance[];
  /** T3，最多 1 */
  effectAffixId?: string;
  /** 部分命名器纹的实掷值；旧装备沿用基础值。 */
  effectRoll?: number;
  /** 本档首次掉落此命名装备。 */
  firstNamedDrop?: true;
  setId?: string;
  socketCount: 0 | 1;
  gemId?: string;
  enhanceLevel: number;
  /** 锁定可洗的随机行下标；未选则第一次洗时选定 */
  rerollAffixIndex?: number;
  /** 锁定可洗的条件行下标 */
  rerollConditionIndex?: number;
}

export interface StatusInstance {
  statusId: StatusId;
  value?: number;
  layers?: number;
  remaining: number;
  /** 嘲讽/义护：施加者 uid */
  sourceUid?: string;
}

export interface UnitTemplate {
  id: string;
  name: string;
  role: Role;
  job: Job;
  rarity: Rarity;
  preferredSlot: GridSlot;
  isHero?: boolean;
  damageSchool: DamageSchool;
  baseAtk: number;
  baseDef: number;
  baseRes: number;
  baseMaxHp: number;
  baseSpd: number;
  critRating: number;
  critDmgRating: number;
  penRating: number;
  masteryRating: number;
  tenacityRating: number;
  fortuneRating: number;
  maxQi: number;
  dodge?: number;
  lifesteal?: number;
  critResist?: number;
  block?: number;
  skillId: string;
  focusPolicy?: FocusPolicyId;
}

export interface UnitRuntime {
  /** 只保存招式标识，不保存钩子函数。 */
  traitArts?: import('../traits/shadows.js').Art['key'][];
  /** 挂载的名宿法相 / 古器残魂运行时快照（参与 CombatRuleBus 与绝品羁绊）。 */
  soulAspect?: import('../character/soulAspects.js').UnitSoulAspectRuntime;
  /** 炼器化形的武器剑灵，绑定触发者但不参与普通行动。 */
  weaponSpiritOf?: string;
  ruleId?: Equipment['ruleId'];
  arrowVariant?: Equipment['arrowVariant'];
  shadeOf?: string;
  shadowGuard?: boolean;
  shadowRaise?: boolean;
  reflection?: boolean;
  inheritance?: import('../traits/shadows.js').Legacy;
  uid: string;
  templateId: string;
  name: string;
  role: Role;
  job: Job;
  slot: GridSlot;
  isHero: boolean;
  dead: boolean;
  damageSchool: DamageSchool;
  atk: number;
  def: number;
  res: number;
  maxHp: number;
  hp: number;
  spd: number;
  critRating: number;
  critDmgRating: number;
  penRating: number;
  masteryRating: number;
  tenacityRating: number;
  fortuneRating: number;
  dodge: number;
  lifesteal: number;
  critResist: number;
  block: number;
  counter: number;
  resilience: number;
  /** 涅槃：致死后按该比例起身，本场 1 次；未点星则为 undefined */
  nirvanaHpRatio?: number;
  echo: number;
  thorns: number;
  steal: number;
  finalDmgBonus: number;
  qi: number;
  maxQi: number;
  skill: SkillDef;
  shield: number;
  /** 驱散只削该比例的盾（叠盾题）；缺省 1=整层驱散 */
  shieldPurgeFactor?: number;
  statuses: StatusInstance[];
  rank: UnitRank;
  ccDr: Partial<Record<string, CcDrEntry>>;
  statusApplyCounts: Record<string, number>;
  skillCastCount?: number;
  focusPolicy?: FocusPolicyId;
  /** T3 效果词缀 ID 列表（来自装备） */
  effectAffixIds?: string[];
  effectRolls?: Partial<Record<string, number>>;
  /** 进战条件词（乘区） */
  conditionAffixes?: ConditionAffix[];
  /** 锁息：行动削气，全身帽 6 */
  qiSiphon: number;
  /** 回元：大招后回气，全身帽 6 */
  qiRefund: number;
  /** T3 / 词缀本场状态（死亡保命、收势、每回合一次等） */
  t3State?: Record<string, number | boolean | string>;
  lastSkillTargetUid?: string;
  /** 连续技能打同一目标的层数（一鼓作气） */
  focusStreak?: number;
  /** 近期承伤，供以伤回血 */
  recentDamageTaken?: number;
  startQiBonus?: number;
  qiOnHit?: number;
  basicQiBonus?: number;
  secondWind?: boolean;
  counterFollow?: boolean;
  linkHeal?: boolean;
}

export interface BattleSide {
  units: UnitRuntime[];
}

export type BattleEventCode =
  | 'turn_start'
  | 'action'
  | 'hit'
  | 'crit'
  | 'resist'
  | 'status_apply'
  | 'status_block'
  | 'status_remove'
  | 'unit_down'
  | 'unit_revive'
  | 'block'
  | 'dodge'
  | 'heal'
  | 'heal_denied'
  | 'shield_gain'
  | 'qi_gain'
  | 'follow_up'
  | 'effect_miss'
  | 'equipment_proc'
  | 'battle_end';

export interface BattleEvent {
  code: BattleEventCode;
  turn: number;
  payload: Record<string, unknown>;
}

export interface BattleState {
  /** 缺失表示更新前的战中快照，沿用原受疗、控时和穿透规则。 */
  attributeSeed?: number;
  field?: import('../traits/fields.js').HuntField;
  mixed?: import('../dungeon/mixedHunt.js').MixedHunt;
  /** 正式猎装的 5 人敌阵参数；旧快照缺失时保持原敌阵。 */
  enemySquad?: { tier: import('../dungeon/gearDungeons.js').GearDungeonTier; budget?: number };
  /** 1 无夺盾，2 双排夺盾，3 另支持四、五人单排夺盾。 */
  shadowRules?: 1 | 2 | 3;
  wild?: { id: import('../traits/discovery.js').WildId; enemyUid: string; seed: number };
  twin?: import('../traits/twin.js').TwinBattle;
  /** 多个触发位时替代 twin，二者互斥。 */
  twins?: import('../traits/twin.js').ActiveTwin[];
  mirrorUid?: string;
  variant?: { id: import('../traits/twin.js').Variant; enemyUid: string };
  turn: number;
  player: BattleSide;
  enemy: BattleSide;
  events: BattleEvent[];
  log: string[];
  status: 'ongoing' | 'won' | 'lost';
  actedUids: string[];
  awaitingHeroAction: boolean;
  pendingHeroUid: string | null;
  encounterId: string;
  /** 世界观/渡劫自定义遭遇显示名（供战盘标题优先展示） */
  encounterDisplayName?: string;
  /** 本场允许的最大回合数（整轮） */
  maxTurns: number;
  defeatHint: string | null;
  /** E1 遭遇词缀 id（本场规则修饰） */
  encounterModifierIds?: string[];
  /** E2 阵位共鸣 id（开战布阵判定） */
  formationResonanceIds?: string[];
  /** 塔战斗快照所属层，与会话结算层一致。 */
  towerFloor?: number;
  /** 本场秘境行生效的临时法则祝福 ID 列表 */
  expeditionBlessings?: string[];
  /** 本场秘境祝福升重层数（1~3 重） */
  expeditionBlessingStacks?: Record<string, number>;
  /** 本场秘境激活的同系羁绊 ID 列表 */
  expeditionSynergies?: string[];
  /** 本场秘境专属场地天道法则（对应 ExpeditionRealmId） */
  expeditionRealmLawId?: string;
  /** 本场破劫飞升对应的重数（1~10），用于规则总线挂载十重专属劫主反制机制 */
  tribulationOrder?: number;
  /** 本场破劫飞升的雷纹数（0~3），用于高纹雷劫反制白板队与法则增幅 */
  tribulationThunderMarks?: number;
  /** 本场己方出战的本命法宝运行时快照 */
  natalArtifact?: import('../equipment/natalArtifact.js').BattleNatalArtifact;
  /** 本场玩家方规则总线连携深度上限（默认 3；天品无暇道基或 ∞ 双环过载可撬开至 4） */
  playerMaxChainDepth?: number;
  /** 天品无暇道基解锁：第 4 段连携暴走至 125% */
  playerOverdrive4?: boolean;
  /** 地品及以上雷纹超频印：第 1 法阵槽免疫连携衰减 */
  playerOverclockSlot0?: boolean;
  /** 本场生效的隐藏拓扑牌型标识（太极闭环 / 双环过载 / 三脉贯通 / 一剑破万法 / 天衣无缝） */
  topologyHands?: string[];
  /** 每日天劫 / 活体心魔劫首回合防 1T 秒杀护盾（杜绝超模因果连携 1 回合 FTK 绕过Boss机制） */
  antiFtkTurn1?: boolean;
  /** 开战瞬间的敌我生命/护盾/灵气快照（供战盘逐帧重演精准还原开局盾与残血，绝不丢盾丢状态） */
  initialUnitsSnapshot?: {
    player: { uid: string; hp: number; maxHp: number; shield: number; qi: number }[];
    enemy: { uid: string; hp: number; maxHp: number; shield: number; qi: number }[];
  };
}

export interface CharacterProgress {
  templateId: string;
  level: number;
  exp: number;
  breakthroughTier: number;
  cultivationNodes?: number;
  /** 压境夯基破境后永久沉淀的底蕴比例（如 0.035 = +3.5%，累计硬封顶 0.30） */
  foundationPct?: number;
  star: number;
  owned: boolean;
  cardShards: number;
  starBranch?: Record<number, string>;
}

export type HuntRetry = {
  encounterId: string;
  modifiers: string[];
  wild: Pick<NonNullable<BattleState['wild']>, 'id' | 'seed'> | null;
  generated?: import('../dungeon/mixedHunt.js').GeneratedHunt;
};

/** 账号级货币 */
export interface PlayerCurrencies {
  xiuwei: number;
  stardust: number;
  ticket: number;
  [currencyId: string]: number;
}

export interface PlayerState {
  /** 已化形武器配置。物品仍保留在背包，装备与化形互斥。 */
  weaponSpirit?: { itemId: string; ownerId: string };
  /** 炼丹制成的一次性镜饵，下一场普通猎装可让敌方带同规则剑灵。 */
  mirrorBait?: { itemId: string };
  huntSeeds?: Record<string, number>;
  /** 旧档只有异种记录；新档同时锁定本图敌阵与遭遇词缀。 */
  huntRetries?: Record<string, HuntRetry | BattleState['wild'] | null>;
  /** 仅计普通耗体猎装。场次用于冻结独立随机序列；首次保护不跨档。 */
  discovery?: { attempts: number; wins: number; met?: true };
  /** 《道藏》：已触发收录的隐藏共鸣、已展开二级线索与心境值。 */
  daoCodex?: import('../traits/enlightenment.js').DaoCodexState;
  /** 进行中或刚结束的短局秘境行快照。 */
  expeditionRun?: import('../expedition/expedition.js').ExpeditionRun;
  /** 秘境行 2.0 局外永久成长：秘境灵印、各卷最高煞阶征服记录、秘境灵枢天赋。 */
  expeditionMeta?: import('../expedition/realms.js').ExpeditionMetaState;
  /** 名宿法相库（零养成成本附体、1–3阶、与本体共鸣羁绊）。 */
  soulAspects?: import('../character/soulAspects.js').SoulAspectState;
  /** 洞府坊市当日刷新与限购记录。 */
  caveMarket?: import('../economy/caveMarket.js').CaveMarketState;
  /** 仙途三步冷启动礼引已领取记录。 */
  onboardingClaims?: string[];
  /** 累计手动服用培元丹次数（用于精准判定新手第 2 步「厉兵秣马」服丹升级完成）。 */
  expPillsUsed?: number;
  /** V22.1 G5：已领取的首次大境破境里程碑（1=筑基 … 16=大罗）。 */
  claimedRealmMilestones?: number[];
  /** V22.1 G5：已领取的整百级里程碑（100, 200, 300 …）。 */
  claimedLevelMilestones?: number[];
  /** 玩家选定的构筑方向（旧字段兼容保留）。 */
  activeDaoSchool?: import('../traits/daoSchools.js').DaoSchoolId;
  /** 玩家自由装载的逆天法则改写器（旧版兼容）。 */
  activeLaws?: import('../traits/buildSandbox.js').LawConverterId[];
  /** 零枚举自编因果法阵（玩家自由拼装【因 × 果 × 律】，最多 3 条）。 */
  customLaws?: import('../traits/causalForge.js').CustomLawRule[];
  /** 玩家在秘境/坊市/图谱自选高亮的心愿机制标签（最多 2 个，纯辅助指引）。 */
  wishlistMechanisms?: import('../traits/buildSandbox.js').MechanismTagId[];
  /** 每日同种天劫试炼最佳纪录。 */
  dailyTrialBest?: import('../traits/endgameTrials.js').DailyTrialBestRecord;
  twin?: {
    arts?: import('../traits/shadows.js').Art[];
    twists?: import('../traits/shadows.js').Twist[];
    disciple?: import('../traits/shadows.js').Disciple;
    /** 旧档有 twin 对象即已领悟双生；新档可只持有其他特性或奇物。 */
    hasTwin?: boolean;
    /** 仅兼容旧档，读取后迁入 arts。 */
    binding?: import('../traits/twin.js').TwinBinding;
    learned?: import('../traits/twin.js').Variant[];
    foldStone?: 'stored' | 'active';
    mirrorLosses?: number;
    mirrorPreferred?: true;
    fields?: import('../traits/twin.js').Variant[];
    medicSeen?: true;
  };
  worldProgress?: import('../chapter/world.js').WorldProgress;
  teamPresets?: TeamPreset[];
  /** 单场运行记录与奖励同档保存；不会按离线时长补发战利品。 */
  battleSession?: BattleSession;
  /** 最近一次胜利的普通猎装来源；仅用于快捷入口。 */
  lastHuntId?: string;
  /** 仙侠猎装的回响记录。盾鸣廊由 twin 单独判定。 */
  seenHuntStories?: string[];
  /** 普通猎装共用的拾遗未出货胜场；常规挑战不消耗。 */
  scavengeMisses?: number;
  equipmentFragments?: number;
  /** @deprecated 仅用于识别旧档；加载时丢弃，掉落生成不读取。 */
  lootPursuit?: { dungeonId: string; slot?: EquipSlot; signatureId?: string; setId?: string };
  realityGrowth?: {
    milestones: string[];
    progress: number;
    facilities: ('desk' | 'shelf')[];
    timeChances: number;
    victoryRemainder: number;
    victoryCount: number;
    lastVictoryKey?: string;
    preparation?: { kind: 'study'; targetId: string } | { kind: 'organize'; slot: EquipSlot };
    comparison?: { slot: EquipSlot; itemIds: string[] };
    recentLinks: string[];
  };
  version: number;
  gold: number;
  /** 开荒器纹二选一，领用后即使卸下或分解也不会再次发放。 */
  openingTechnique?: 'purge' | 'antiheal';
  inventory: Equipment[];
  /** 旧共享衣柜字段。读档后恒空；穿戴只认 characterEquip。 */
  equipped: Partial<Record<EquipSlot, string>>;
  formation: Partial<Record<string, GridSlot>>;
  heroManual: boolean;
  wins: number;
  seed: number;
  encounterIndex: number;
  currencies: PlayerCurrencies;
  roster: Record<string, CharacterProgress>;
  towerFloor: number;
  gachaPity: number;
  /** 付体力战斗胜利积累的招募进展，满60点换券，保留余数。 */
  recruitChallengeProgress?: number;
  /** 连续未出绝品计数（达 GACHA_LEGENDARY_PITY 必出绝） */
  gachaLegendaryPity?: number;
  stamina: number;
  staminaUpdatedAt: number;
  chapterCleared: number;
  chapterNodeIndex: number;
  /** 已领取首通包的章 order 列表 */
  chapterFirstClearClaimed?: number[];
  /** 当前 battle 节点内波次（0-based）；败场或换节点时归零 */
  chapterBattleWaveIndex?: number;
  /** 区域自由挑战；原章节/波次字段保留以兼容已有存档。 */
  regionChallenge?: { regionOrder: number; nodeId: string; waveIndex: number; finale: boolean; dangerLevel?: number; encounterId?: string; thunderMarks?: 0 | 1 | 2 | 3 };
  /** 破劫各重已证得的道基品阶（凡品 / 地品 / 天品无暇，支持 0 体力重渡补证） */
  realmGrades?: Partial<Record<number, import('../chapter/daoOpen.js').RealmGrade>>;
  /** 开放修仙外挂状态：破境择道四枝、野生机缘偷跑、六大隐藏秘闻、老板键暗度陈仓、走私秘宝与叛逃元婴 */
  daoOpen?: import('../chapter/daoOpen.js').DaoOpenState;
  lastDailyClaimDay?: string;
  stardustExchangeDay?: string;
  stardustExchangesToday?: number;
  starBranchRespecDay?: string;
  starBranchRespecToday?: number;
  /** 修炼塔每日复修日期与已复修次数（日限 3 次，防无尽塔无限印级） */
  towerRevisitDay?: string;
  towerRevisitCount?: number;
  /** 每日修为化气日期与当日已化气总量（500内 100% / 500~1500 65% / 超 1500 35% 柔和递减） */
  xiuweiChannelDay?: string;
  xiuweiChanneledToday?: number;
  /** 每角色独立装备：{ templateId: { slotId: equipmentId } } */
  characterEquip?: Record<string, Partial<Record<EquipSlot, string>>>;
  /** T4 形态石绑角色：{ templateId: morphId } */
  characterMorphs?: Record<string, string>;
  /** T4 形态石背包 */
  morphStones?: string[];
  /** 强化石数量 */
  enhanceStones?: number;
  gathering?: import('../reward/gathering.js').Gathering;
  idleDojo?: import('../economy/idleDojo.js').IdleDojoState;
  /** 全队唯一成长载具：本命法宝（吞噬闲置装进阶，永久解锁奇珍神通随时切换） */
  natalArtifact?: import('../equipment/natalArtifact.js').NatalArtifactState;
  /** 8 种天材地宝奇珍背包（一物三用：祭炼法宝 / 吞服证道 / 坊市寄拍） */
  treasures?: Partial<Record<import('../equipment/natalArtifact.js').TreasureId, number>>;
  /** 天机劫气（0~100 跨局因果气压表）与心魔劫永久道心重数 */
  karma?: import('../expedition/karmaTribulation.js').KarmaTribulationState;
  pendingReroll?: import('../equipment/reroll.js').PendingReroll;
  /** 宝石背包 */
  gems?: { gemId: string; count: number }[];
  /** 今日已挖矿次数 */
  mineCountToday?: number;
  /** 挖矿计数日 */
  mineDay?: string;
  /** 灵矿与秘矿共用一次首采保底，不随日期或库存重置。 */
  spiritOreDiscoveryClaimed?: boolean;
  /** VIP 额外挖矿上限 */
  mineExtraLimit?: number;
  /** 洗练尘 */
  rerollDust?: number;
  /** 堆叠材料袋（炼药/锻造预留；与 Item Registry 对齐） */
  materials?: Record<string, number>;
  /** 点开检视过的装备 id；不在此列的格子打「新」 */
  seenItemIds?: string[];
  /** 已拥有过的命名装备 ID，用于标记首次入袋。 */
  discoveredNamedGearIds?: string[];
  /** 封存印（一条条件） */
  sealStamp?: {
    condition: ConditionAffix;
    sourceSlot: EquipSlot;
    wearTier: number;
    sourceRarity: Rarity;
  };
  /** 序章 / 世界选择 / 主线叙事进度 */
  narrative?: PlayerNarrativeState;
  /** 开局随机珍品伙伴 templateId（序章绑定点名；与 seed 一起决定） */
  starterCompanionId?: string;
  /** 主线教学 / 引导标记 */
  tutorialFlags?: {
    ch1EliteTicketGranted?: boolean;
    /** 结算页应弹出嘲讽→发券对话 */
    ch1EliteDialoguePending?: boolean;
    /** 已看过发券对话（之后不再弹长对话） */
    ch1EliteDialogueSeen?: boolean;
    /** 第二章碰壁：引导猎装对话待弹 */
    ch2GearGuidePending?: boolean;
    /** 已看过猎装引导 */
    ch2GearGuideSeen?: boolean;
  };
  /** 结算/Hub 一次性系统台词（读后清除） */
  pendingTutorialLine?: string;
}

export interface BattleSession {
  ruleTrials?: import('../session/ruleTrial.js').RuleTrial[];
  challenge?: true;
  master?: import('../traits/shadows.js').Disciple;
  schema: 1;
  id: string;
  phase: 'running' | 'settled';
  source: 'chapter' | 'dungeon';
  dungeonId: string;
  returnTo: 'hub' | 'trials' | 'gear_dungeons';
  seed: number;
  lootSeed?: number;
  /** 本次正式开战实际扣除的体力；旧会话未记录时不补发招募进展。 */
  staminaSpent?: number;
  /** 仅显式选择拾遗时记录。旧会话无标记，仍按原规则结算。 */
  scavenge?: true;
  mirror?: true;
  mirrorBait?: true;
  huntMutation?: import('../dungeon/huntMutation.js').HuntMutationId;
  mirrorOffers?: import('../traits/mirror.js').MirrorOffer[];
  mirrorSwaps?: number;
  regionChallenge?: PlayerState['regionChallenge'];
  battle: BattleState;
  settlement?: BattleSettlement;
  /** 本场结束后尚待挑战的场数；刷新后不擅自继续。 */
  repeatRemaining?: number;
  huntBatch?: import('../session/huntReceipt.js').HuntBatch;
  towerFloor?: number;
}

export interface TeamPreset {
  id: 1 | 2 | 3;
  name: string;
  formation: PlayerState['formation'];
  characterEquip: NonNullable<PlayerState['characterEquip']>;
}

export type WorldPreset = 'wuxia' | 'xianxia' | 'cyberpunk';

export type NarrativePhase = 'prologue' | 'mainline';

/** @deprecated 旧序章三选一；新档用 NarrativeDrive */
export type StoryThrust = 'thrust_sync' | 'thrust_break' | 'thrust_roster';

/** @deprecated 用 NovelFrameId + NarrativeControlPoints */
export type NarrativeDrive = 'drive_close' | 'drive_stand' | 'drive_square';

/** @deprecated 用 NarrativeHeroEdge */
export type NarrativeVoice = 'voice_banter' | 'voice_stoic' | 'voice_warm';

/** 内置小说类型 id · 见 novelFrames.zh */
export type NovelFrameId =
  | 'wuxia_escort'
  | 'wuxia_wanderer'
  | 'wuxia_sect_case'
  | 'wuxia_board_game'
  | 'wuxia_river_shed'
  | 'wuxia_forged_case'
  | 'wuxia_snow_letter'
  | 'wuxia_medicine_oath'
  | 'xianxia_trialheart'
  | 'xianxia_guardtown'
  | 'xianxia_swordhall'
  | 'xianxia_seat_fight'
  | 'xianxia_alchemy_oath'
  | 'xianxia_beast_register'
  | 'xianxia_cloud_convoy'
  | 'xianxia_mirror_trial'
  | 'cyber_runner'
  | 'cyber_team_contract'
  | 'cyber_dead_protocol'
  | 'cyber_pit_fame'
  | 'cyber_memory_pawn'
  | 'cyber_rail_commune'
  | 'cyber_synthetic_faces'
  | 'cyber_neon_sermon';

export type NarrativeBondLine = 'bond_solo' | 'bond_slow' | 'bond_warm';
export type NarrativeFortuneArc = 'fortune_uphill' | 'fortune_even' | 'fortune_roller';
export type NarrativeHeroEdge = 'edge_banter' | 'edge_stoic' | 'edge_warm';
/** 叙事镜头：句子更贴哪类画面（战斗/人情/谜团仍都会出现） */
export type NarrativeLens = 'lens_blade' | 'lens_bond' | 'lens_riddle';
/** 局内压力质感：这一局「赌的是什么」 */
export type NarrativePressureTone = 'pressure_life' | 'pressure_honor' | 'pressure_hush';

export interface NarrativeControlPoints {
  bondLine: NarrativeBondLine;
  fortuneArc: NarrativeFortuneArc;
  heroEdge: NarrativeHeroEdge;
  narrativeLens: NarrativeLens;
  pressureTone: NarrativePressureTone;
}

/** 主线章 id（平行评定用，与 Spine ch1–ch10 对齐） */
export type ParallelChapterId =
  | 'ch1'
  | 'ch2'
  | 'ch3'
  | 'ch4'
  | 'ch5'
  | 'ch6'
  | 'ch7'
  | 'ch8'
  | 'ch9'
  | 'ch10';

/** 章后原世界评定档（1 最低 · 3 最高） */
export type ParallelTier = 1 | 2 | 3;

/** 每 2 章一弧（十章 → arc1…arc5） */
export type ParallelArcId = 'arc1' | 'arc2' | 'arc3' | 'arc4' | 'arc5';

/** 平行原世界四轴（0–100，弧末更新；显示名见 parallelAxisLabels.zh） */
export interface ParallelWorldAxes {
  /** 硬气：敢拒、敢关屏、边界 */
  grit: number;
  /** 班味：职场压制（越低越好） */
  officeGrind: number;
  /** 后援：名册/投影带来的底气 */
  backup: number;
  /** 同频：与异世界进度耦合 */
  resonance: number;
}

/** 平行人生阶段（单调前进，Skill 润色具体情节） */
export type ParallelCareerBeat =
  | 'endure'
  | 'micro_rebel'
  | 'boundary'
  | 'side_hustle'
  | 'quit_or_boss';

/** 弧末推演快照（Skill 可替换四块正文，不得改轴与 tier 规则） */
export interface ParallelArcReportSnapshot {
  arcId: ParallelArcId;
  tier: ParallelTier;
  axes: ParallelWorldAxes;
  careerBeat: ParallelCareerBeat;
  skinStatus: SkinGenerationStatus;
  generatedAt: number;
  workstation: string;
  pressure: string;
  syncNote: string;
  nextHint: string;
}

export interface PlayerNarrativeState {
  phase: NarrativePhase;
  worldPreset?: WorldPreset;
  /** 平行原世界同步分 0–100（章末更新，展示用） */
  parallelSyncScore?: number;
  /** 四轴当前值 */
  parallelWorldAxes?: ParallelWorldAxes;
  /** 平行人生阶段 */
  parallelCareerBeat?: ParallelCareerBeat;
  /** 各弧末评定档 */
  parallelTierByArc?: Partial<Record<ParallelArcId, ParallelTier>>;
  /** 弧末推演文案（stub 或 Skill 缓存） */
  parallelArcReports?: Partial<Record<ParallelArcId, ParallelArcReportSnapshot>>;
  /** @deprecated 改 parallelTierByArc */
  parallelTierByChapter?: Partial<Record<ParallelChapterId, ParallelTier>>;
  /** 已展示推演的最大弧序 0–5 */
  parallelReportSeenUpToArc?: number;
  /** 主线战败后一行原世界反噬（结算/Hub 展示后清除） */
  parallelMainlineDefeatRipple?: string;
  /** 奇数章通关后 Hub 一行轻提示（下一段偶数章结算前保持） */
  parallelOddChapterRipple?: string;
  /** @deprecated */
  parallelReportSeenUpTo?: number;
  /** Hub 展示称号（flavor） */
  parallelFlavorTitle?: string;
  /** 玩家输入的主角称呼（Skin 用；战斗 id 仍为 hero） */
  heroName?: string;
  /** 序章末偏好问卷 */
  preferences?: NarrativePreferences;
  /** @deprecated 无自由输入定锚；Skill 读 novelFrame + control */
  playerPitch?: string;
  /** @deprecated 用 preferences */
  storyThrust?: StoryThrust;
  /** 十章槽位 + 生成状态（Skill 填充 overlay） */
  mainPlot?: MainPlotOutline;
  skinGenerationStatus?: SkinGenerationStatus;
  /** 节点 Skin · key = nodeId（如 ch1_n2） */
  overlay?: NarrativeOverlay;
  /** Phase A · bible 指纹 */
  bibleId?: string;
  /** Phase A · Skill 或 official 加载 */
  novelBible?: NovelBible;
  /** 批量 Skin 已写入 overlay 的最大章序（1–10） */
  skinChapterReady?: number;
  /** 续卷用滚动摘要 */
  manuscriptSummary?: string;
  /** 当前卷 id */
  volumeId?: 'vol1' | 'vol2';
}

export type SkinGenerationStatus = 'pending_skill' | 'stub' | 'ready';

export type WorldTextureId =
  | 'tex_wuxia_jianghu'
  | 'tex_wuxia_sect'
  | 'tex_wuxia_court'
  | 'tex_xianxia_mortal'
  | 'tex_xianxia_sect'
  | 'tex_xianxia_tribulation'
  | 'tex_cyber_street'
  | 'tex_cyber_corp'
  | 'tex_cyber_deadnet';

export type StoryMotifId = 'motif_escort' | 'motif_vindicate' | 'motif_rise' | 'motif_mystery';

export interface NarrativeVector {
  worldTexture: WorldTextureId;
  storyMotifs: StoryMotifId[];
}

export interface NarrativePreferences {
  /** 定参向量（主入口；不选则用 defaultNarrativePreferences） */
  vector: NarrativeVector;
  /** Skill official 包 / 风格 preset（可选；默认按 preset 首项） */
  novelFrameId?: NovelFrameId;
  /** 曲线控制点：感情 / 运势 / 口吻 */
  control: NarrativeControlPoints;
  tone: 'witty' | 'earnest';
  pace: 'slow_burn' | 'fast';
}

export interface MainPlotChapterOutline {
  order: number;
  title: string;
  blurb: string;
  fillStatus?: 'placeholder' | 'filled';
}

export interface MainPlotOutline {
  worldPreset: WorldPreset;
  heroName: string;
  preferences: NarrativePreferences;
  playerPitch?: string;
  skinStatus: SkinGenerationStatus;
  logline: string;
  chapters: MainPlotChapterOutline[];
  generatedAt: number;
}

/** 主线 story 节点对话行（speaker 为显示名；主角可用 {{heroName}}） */
export interface NarrativeDialogueLine {
  speaker: string;
  text: string;
}

/** 玩家选项（不改 Spine；选后插入主角 reply 再继续） */
export interface NarrativeDialogueChoiceOption {
  label: string;
  reply: string;
}

/** 有序对话 beat：台词或分支选项 */
export type NarrativeDialogueBeat =
  | { kind: 'line'; speaker: string; text: string }
  | {
      kind: 'choice';
      /** 选项前情境句（speaker 空则用上一条 NPC 名） */
      prompt: string;
      speaker?: string;
      options: NarrativeDialogueChoiceOption[];
    };

/** 单节点 display copy（overlay 片段） */
export interface NarrativeNodeSkinCopy {
  title?: string;
  place?: string;
  blurb?: string;
  /** 兼容旧包；与 dialogueBeats 二选一优先 beats */
  dialogue?: NarrativeDialogueLine[];
  /** 含 choice 时 Hub 展示选项（2–3 个） */
  dialogueBeats?: NarrativeDialogueBeat[];
}

/** 城镇 / 事发地点 / 剧情 NPC 显示名（Spine id 不变） */
export interface WorldSkinNames {
  towns?: Partial<Record<string, string>>;
  locations?: Partial<Record<string, string>>;
  npcs?: Partial<Record<string, string>>;
  /** 身份称谓 · 副标题；对话 speaker 用人名 `npcs` */
  npcEpithets?: Partial<Record<string, string>>;
}

/** 战斗 HUD/战前显示皮（Spine encounterId + 敌人下标不变） */
export interface BattleDisplaySkin {
  encounterTitles?: Partial<Record<string, string>>;
  enemyUnitNames?: Partial<Record<string, Partial<Record<number, string>>>>;
}

export interface NarrativeOverlay {
  nodes: Record<string, NarrativeNodeSkinCopy>;
  worldSkinNames?: WorldSkinNames;
  /** Skill 可选填充：覆盖 preset 遭遇标题 / 敌人名牌，不改 encounters 表 */
  battleDisplay?: BattleDisplaySkin;
}

/** 书级 Skin 真源（Phase A） */
export interface NovelBible {
  id: string;
  preset: WorldPreset;
  heroRole: string;
  worldDisplayName: string;
  lexicon: string[];
  forbidden: string[];
  rosterRule: string;
  chapterThesis: string[];
  worldSkinNames?: WorldSkinNames;
}

export interface SaveAdapter {
  load(): PlayerState | null;
  save(state: PlayerState): void;
  clear(): void;
}

export interface Rng {
  next(): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
}

export interface StepOptions {
  heroManual?: boolean;
  heroAction?: ActionKind;
}
