import {
  CULTIVATION_NODES_PER_TIER,
  DAO_BRANCHES,
  NATAL_ARTIFACT_FORM_MAP,
  SECRET_DISCOVERIES,
  autoEquipBest,
  breakthroughCost,
  breakthroughLabel,
  checkOverLevelSecrets,
  chooseDaoBranch,
  claimNoviceGuideStep,
  claimProgressionMilestones,
  collectIdleDojo,
  cultivationNodeCost,
  cultivationNodeMainPct,
  cultivationNodeMinLevel,
  deriveGrowthStats,
  displayPartyPower,
  displayStat,
  formatMainPct,
  formatPower,
  getGameProgression,
  getIdleDojoView,
  getKarmaView,
  getNoviceGuideView,
  getProgress,
  getProgressionMilestoneView,
  getRealmGrade,
  getTemplate,
  gradeLabelForOrder,
  grantCrossedMilestones,
  isMaxRealm,
  levelUpWithExpPills,
  maxAffordablePillLevels,
  maxUnlockedCultivationNodes,
  minBreakthroughLevel,
  nextBreakthroughLabel,
  normalizeAffinities,
  normalizeFormation,
  normalizeNatalArtifact,
  overLevelCount,
  overLevelFoundationGain,
  previewCultivationStep,
  previewPillLevelUp,
  resolveArtifactTemperament,
  sumEquipmentBonuses,
  totalTreasureCount,
  tryBreakthrough,
  tryCultivateNode,
  worldFrontier,
  type DaoBranchId,
  type NoviceGuideTarget,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { NatalArtifactArt } from '@/components/game/InkArt';
import { playSfx } from '@/lib/sfx';

const MORTAL_ECHO_BY_CLEARED: readonly string[] = [
  '工位没变，你有了另一种活法。',
  '不再被无效会议牵着鼻子走，下班前第一次准点合上电脑。',
  '面对甩锅需求一眼看穿症结，三句话定住全场节奏。',
  '核心方案一次过审，开始真正掌握自己的时间主权。',
  '副业与灵石双丰收，账户数字第一次带来踏实松弛感。',
  '告别精神内耗，面对不合理加班拥有随时说“不”的底气。',
  '看透职场博弈表象，把精力只留给真正值得的人与事。',
  '工位不再是谋生牢笼，而是随手调度的日常试炼场。',
  '作息与心境高度自洽，精力充沛到同事怀疑你偷偷换了人生。',
  '彻底掌控生活节奏，在喧嚣城市里辟出一方安静道场。',
  '工位没变，你已彻底活在另一层维度。',
];

const REALM_SCROLL_TIERS: readonly { order: number; name: string }[] = [
  { order: 1, name: '一重·炼气' },
  { order: 2, name: '二重·筑基' },
  { order: 3, name: '三重·开光' },
  { order: 4, name: '四重·辟谷' },
  { order: 5, name: '五重·金丹' },
  { order: 6, name: '六重·元婴' },
  { order: 7, name: '七重·化神' },
  { order: 8, name: '八重·炼虚' },
  { order: 9, name: '九重·合体' },
  { order: 10, name: '十重·飞升' },
];

interface RealmJourneyMilestone {
  tier: number;
  label: string;
  minLevel: number;
  unlockTitle: string;
  unlockDetail: string;
  echo: string;
}

const REALM_JOURNEY_MILESTONES: readonly RealmJourneyMilestone[] = [
  {
    tier: 0,
    label: '炼气',
    minLevel: 1,
    unlockTitle: '洞府初开 · 千级起步',
    unlockDetail: 'Lv.1/5/10/18/28/40/55/70/85/95 逐重启脉炼气十重（服丹/实战冲等级，修为周天吐纳冲重爆战力）。Lv.10 或首探启洞府与寻访；炼气 4 重或再探 1 趟启本命法宝、坊市与破劫飞升；十重圆满且满 Lv.100 破入筑基，亦可压境无限升级。',
    echo: '初引灵气入体，工位方寸之间已悄然生变。',
  },
  {
    tier: 1,
    label: '筑基',
    minLevel: 100,
    unlockTitle: '定向锻造 · 修炼塔 · 中段秘境',
    unlockDetail: 'Lv.100 破入筑基（或压境达 Lv.100）解锁定向锻造、修炼塔、摸鱼加码，以及「油火丹窟」「落鸦绝壁」两卷秘境。',
    echo: '筑就道基，杂务纷扰已难乱你分毫心神。',
  },
  {
    tier: 2,
    label: '开光',
    minLevel: 200,
    unlockTitle: '词缀洗练 · 雷纹渡劫 · 古陵幻界',
    unlockDetail: 'Lv.200 破入开光（或压境达 Lv.200）解锁词缀洗练、流派祈愿、天劫 1~3 纹雷劫补证，以及「血煞古陵」「镜花幻界」。',
    echo: '灵目初开，利害局势一眼洞穿。',
  },
  {
    tier: 3,
    label: '辟谷',
    minLevel: 320,
    unlockTitle: '摸鱼灵脉 24 时辰扩容',
    unlockDetail: 'Lv.320 破入辟谷（或压境达 Lv.320）使摸鱼道场离线蓄满上限由 12 时辰扩至 24 时辰，整日离线收益颗粒归仓。',
    echo: '不再为琐碎内耗牵绊，行止皆由己定。',
  },
  {
    tier: 4,
    label: '金丹',
    minLevel: 460,
    unlockTitle: '坊市双奇珍 · 高阶培元产线',
    unlockDetail: 'Lv.460 破入金丹（或压境达 Lv.460）每日坊市必刷双奇珍黑货，洞府与秘境同步产出大培元丹助道脉长进。',
    echo: '一粒金丹吞入腹，尘世与仙途皆得从容。',
  },
  {
    tier: 5,
    label: '元婴',
    minLevel: 640,
    unlockTitle: '元婴出窍 · 身外化身云游',
    unlockDetail: 'Lv.640 破入元婴（或压境达 Lv.640）可遣元婴携闲置名宿法相 10 体力秒结巡游，偶获秘宝残韵乃至逆徒叛逃奇遇。',
    echo: '身在工位稳如松，元婴早已神游万里山海。',
  },
  {
    tier: 6,
    label: '化神',
    minLevel: 860,
    unlockTitle: '万法归墟 · 延展大罗极境',
    unlockDetail: 'Lv.860 破入化神（或压境达 Lv.860）踏足八层深渊「万法归墟」，其后炼虚至大罗延展至 Lv.6200 → ∞ 永无封顶。',
    echo: '神念所至皆为道场，万物法则尽收掌中。',
  },
];

const LAYER_ZH = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'] as const;

function CultivationOrbitSvg({
  realmName,
  nodes,
  unlockedNodes,
  overLevels,
  canAdvance,
  onClick,
}: {
  realmName: string;
  nodes: number;
  unlockedNodes: number;
  overLevels: number;
  canAdvance: boolean;
  onClick?: () => void;
}) {
  const r = 42;
  const full = nodes >= CULTIVATION_NODES_PER_TIER;
  return (
    <button
      type="button"
      onClick={onClick}
      title="查看主角经脉与属性详情"
      className="group relative flex h-28 w-28 shrink-0 cursor-pointer items-center justify-center rounded-full transition hover:scale-[1.03] sm:h-32 sm:w-32"
    >
      <svg viewBox="0 0 110 110" className="h-full w-full" aria-hidden="true">
        <defs>
          <radialGradient id="sanctuary-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={overLevels > 0 || full || canAdvance ? 'rgba(245,196,104,0.32)' : 'rgba(226,182,104,0.16)'} />
            <stop offset="70%" stopColor="rgba(45,104,96,0.08)" />
            <stop offset="100%" stopColor="transparent" />
          </radialGradient>
        </defs>
        <circle cx="55" cy="55" r="50" fill="url(#sanctuary-glow)" />
        <circle
          cx="55"
          cy="55"
          r={r}
          fill="none"
          stroke="rgba(226,182,104,0.22)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <circle
          cx="55"
          cy="55"
          r="29"
          fill="rgba(9,18,22,0.78)"
          stroke={overLevels > 0 || canAdvance ? 'rgba(245,196,104,0.78)' : 'rgba(214,178,114,0.28)'}
          strokeWidth={canAdvance ? '1.5' : '1.2'}
          className="transition group-hover:stroke-amber-300/80"
        />
        {Array.from({ length: CULTIVATION_NODES_PER_TIER }, (_, i) => {
          const angle = (i / CULTIVATION_NODES_PER_TIER) * Math.PI * 2 - Math.PI / 2;
          const cx = 55 + Math.cos(angle) * r;
          const cy = 55 + Math.sin(angle) * r;
          const lit = i < nodes;
          const nextReady = i === nodes && i < unlockedNodes;
          const unlockedLater = i > nodes && i < unlockedNodes;
          return (
            <g key={i}>
              {nextReady && canAdvance ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={6.4}
                  fill="rgba(251,191,36,0.22)"
                  stroke="rgba(253,230,138,0.65)"
                  strokeWidth="0.7"
                />
              ) : null}
              <circle
                cx={cx}
                cy={cy}
                r={lit ? 3.6 : nextReady ? 3.5 : unlockedLater ? 2.6 : 2.0}
                fill={
                  lit
                    ? '#fbbf24'
                    : nextReady
                      ? '#fde68a'
                      : unlockedLater
                        ? 'rgba(253,230,138,0.45)'
                        : 'rgba(255,255,255,0.14)'
                }
                stroke={lit || nextReady ? 'rgba(254,243,199,0.75)' : 'none'}
                strokeWidth={lit || nextReady ? '0.8' : '0'}
              />
            </g>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <strong className="font-display text-lg font-bold tracking-[0.12em] text-amber-100 sm:text-xl">
          {realmName}
        </strong>
        <span className="mt-0.5 font-mono text-[10px] text-amber-300/85">
          {overLevels > 0
            ? `压境 +${overLevels}`
            : full
              ? '十脉圆满'
              : nodes > 0
                ? `${nodes}/${CULTIVATION_NODES_PER_TIER} 重`
                : '初境'}
        </span>
      </div>
    </button>
  );
}

export function HomeSanctuaryScreen({
  player,
  setPlayer,
  onNavigate,
  onOpenCharacter,
  onOpenFormation,
  pushNotice,
}: {
  player: PlayerState;
  setPlayer: Dispatch<SetStateAction<PlayerState>>;
  onNavigate: (target: NoviceGuideTarget) => void;
  onOpenCharacter: (id: string) => void;
  onOpenFormation: () => void;
  pushNotice: (msg: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [scrollOpen, setScrollOpen] = useState(false);
  const [secretsOpen, setSecretsOpen] = useState(false);
  const [inspectedTier, setInspectedTier] = useState<number | null>(null);
  const [upgradeMode, setUpgradeMode] = useState<1 | 10 | 'max'>(1);
  const [powerGainFlash, setPowerGainFlash] = useState<number | null>(null);
  const prevPowerRef = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const progression = getGameProgression(player);
  const milestoneView = getProgressionMilestoneView(player);
  const guide = getNoviceGuideView(player);
  const heroProg = getProgress(player, 'hero');
  const realmName = breakthroughLabel(heroProg.breakthroughTier);
  const nextRealmName = nextBreakthroughLabel(heroProg.breakthroughTier);
  const minLv = minBreakthroughLevel(heroProg.breakthroughTier);
  const overLevels = overLevelCount(heroProg.level, heroProg.breakthroughTier);
  const pendingFoundationPct = Math.round(overLevelFoundationGain(heroProg.level, heroProg.breakthroughTier) * 1000) / 10;
  const savedFoundationPct = Math.round((heroProg.foundationPct ?? 0) * 1000) / 10;
  const nodes = heroProg.cultivationNodes ?? 0;
  const unlockedNodes = maxUnlockedCultivationNodes(heroProg.level, heroProg.breakthroughTier);
  const nodesFull = nodes >= CULTIVATION_NODES_PER_TIER;
  const atMaxRealm = nodesFull && isMaxRealm(heroProg.breakthroughTier);
  const xiuwei = player.currencies?.xiuwei ?? 0;
  const breakCost = breakthroughCost(heroProg.breakthroughTier);
  const nextNodeMinLv = !nodesFull ? cultivationNodeMinLevel(heroProg.breakthroughTier, nodes) : minLv;
  const nextNodeCost = !nodesFull ? cultivationNodeCost(heroProg.breakthroughTier, nodes) : breakCost;
  const nextLayerZh = LAYER_ZH[Math.min(nodes, LAYER_ZH.length - 1)] ?? '一';
  const nodeLevelMet = !nodesFull && heroProg.level >= nextNodeMinLv;
  const canCultivateNode = nodeLevelMet && xiuwei >= nextNodeCost;
  const meetsBreakLevel = nodesFull && heroProg.level >= minLv && !atMaxRealm;
  const canBreak = meetsBreakLevel && xiuwei >= breakCost;
  const cultivateTakesFocus = canCultivateNode || canBreak;
  const maxAffordLevels = maxAffordablePillLevels(player, 'hero');
  const wantSteps = upgradeMode === 'max' ? Math.max(1, maxAffordLevels) : upgradeMode;
  const pillStep = previewPillLevelUp(player, 'hero', wantSteps);
  const stepPreview = previewCultivationStep(player, 'hero');
  const power = displayPartyPower(player);
  const nextLvDeltas = (() => {
    const previewSteps = pillStep.ready ? Math.max(1, upgradeMode === 'max' && maxAffordLevels > 0 ? maxAffordLevels : wantSteps) : 1;
    const tpl = getTemplate('hero');
    if (!tpl) return { stats: [] as { label: string; delta: number }[], powerDelta: 0 };
    const beforeStats = deriveGrowthStats(tpl, heroProg);
    const nextProg = { ...heroProg, level: heroProg.level + previewSteps };
    const afterStats = deriveGrowthStats(tpl, nextProg);
    const bonus = sumEquipmentBonuses(player, 'hero');
    const fields = [
      ['atk', '攻击'],
      ['def', '防御'],
      ['res', '灵防'],
      ['maxHp', '生命'],
    ] as const;
    const stats = fields
      .map(([k, label]) => ({
        label,
        delta: displayStat(afterStats[k] + bonus[k]) - displayStat(beforeStats[k] + bonus[k]),
      }))
      .filter((d) => d.delta > 0);
    const simPlayer: PlayerState = {
      ...player,
      roster: { ...player.roster, hero: nextProg },
    };
    return { stats, powerDelta: Math.max(0, displayPartyPower(simPlayer) - power) };
  })();
  const showingCultivatePreview = nodeLevelMet || meetsBreakLevel;
  const statDeltas = showingCultivatePreview
    ? stepPreview.stats
        .map((s) => ({ label: s.label, delta: displayStat(s.after) - displayStat(s.before) }))
        .filter((d) => d.delta > 0)
    : nextLvDeltas.stats;
  const cultivatePowerDelta = (() => {
    if (meetsBreakLevel) {
      return Math.max(
        0,
        displayPartyPower({
          ...player,
          roster: {
            ...player.roster,
            hero: {
              ...heroProg,
              breakthroughTier: heroProg.breakthroughTier + 1,
              cultivationNodes: 0,
            },
          },
        }) - power,
      );
    }
    if (nodeLevelMet) {
      return Math.max(
        0,
        displayPartyPower({
          ...player,
          roster: {
            ...player.roster,
            hero: {
              ...heroProg,
              cultivationNodes: Math.min(CULTIVATION_NODES_PER_TIER, nodes + 1),
            },
          },
        }) - power,
      );
    }
    return 0;
  })();
  const nodePowerDelta = showingCultivatePreview ? cultivatePowerDelta : nextLvDeltas.powerDelta;
  const nodePctHint = !nodesFull ? formatMainPct(cultivationNodeMainPct(heroProg.breakthroughTier)) : null;

  useEffect(() => {
    if (prevPowerRef.current != null && power > prevPowerRef.current) {
      const diff = power - prevPowerRef.current;
      setPowerGainFlash(diff);
      const t = window.setTimeout(() => setPowerGainFlash(null), 2600);
      prevPowerRef.current = power;
      return () => window.clearTimeout(t);
    }
    prevPowerRef.current = power;
  }, [power]);

  // 检测背包是否有更强装备可一键换装（仅在确实有战力提升时才展示按钮）
  let autoEquipState = player;
  let autoEquipCount = 0;
  const deployedIds = Object.keys(normalizeFormation(player.formation));
  for (const uid of deployedIds) {
    const r = autoEquipBest(autoEquipState, uid);
    if (r.changed > 0) {
      autoEquipState = r.state;
      autoEquipCount += r.changed;
    }
  }
  const autoEquipDelta = autoEquipCount > 0 ? Math.max(0, displayPartyPower(autoEquipState) - power) : 0;
  const onQuickAutoEquip = () => {
    if (autoEquipCount <= 0) return;
    setPlayer(autoEquipState);
    playSfx('win');
    pushNotice(`✦ 已为全队一键披挂 ${autoEquipCount} 件灵器，战力 +${formatPower(autoEquipDelta)}！`);
  };

  const clearedIdx = Math.min(MORTAL_ECHO_BY_CLEARED.length - 1, Math.max(0, player.chapterCleared ?? 0));
  const echoQuote = MORTAL_ECHO_BY_CLEARED[clearedIdx];

  const dojo = getIdleDojoView(player, now);
  const latestAnecdote = dojo.recentAnecdotes.length > 0 ? dojo.recentAnecdotes[dojo.recentAnecdotes.length - 1] : null;
  const artifact = normalizeNatalArtifact(player.natalArtifact);
  const artifactForm = artifact ? NATAL_ARTIFACT_FORM_MAP.get(artifact.form ?? 'sword') : null;
  const artifactTemp = artifact ? resolveArtifactTemperament(normalizeAffinities(artifact.affinities)) : null;
  const treasureCount = totalTreasureCount(player);
  const karma = getKarmaView(player);
  const frontier = worldFrontier(player);
  const maxTeamTier = progression.cultivation.maxTier;

  const onBreakthrough = () => {
    const res = tryBreakthrough(player, 'hero');
    if (res.ok) {
      const withSec = checkOverLevelSecrets(res.state);
      const ms = grantCrossedMilestones(player, withSec);
      setPlayer(ms.state);
      playSfx('win');
      pushNotice(ms.note ? `${res.message} · ${ms.note}` : res.message);
      return;
    }
    playSfx('click');
    pushNotice(res.message);
  };

  const onCultivateNode = () => {
    const res = tryCultivateNode(player, 'hero');
    if (res.ok) {
      setPlayer(res.state);
      playSfx('win');
      pushNotice(res.message);
      return;
    }
    playSfx('click');
    pushNotice(res.message);
  };

  const onClaimMilestones = () => {
    const res = claimProgressionMilestones(player);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('win');
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const onLevelUp = () => {
    const res = levelUpWithExpPills(player, 'hero', wantSteps);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const onClaimGuide = () => {
    const cur = guide.currentStep;
    if (!cur) return;
    const res = claimNoviceGuideStep(player, cur.id);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('win');
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const onQuickCollectDojo = () => {
    const res = collectIdleDojo(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const onChooseBranch = (branchId: DaoBranchId) => {
    const res = chooseDaoBranch(player, branchId);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('win');
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  // 中后期唯一焦点建议
  const endgameCallout = (() => {
    if (progression.features.karmaTribulation && karma.demonReady) {
      return {
        eyebrow: '天机示警 · 0 体力斩魔',
        title: `心魔劫临凡 · 执念【${karma.nextAffix.name}】`,
        sub: '斩破镜像心魔必掉天材地宝并永久提升全队道心',
        cta: '前往斩魔证道 →',
        target: 'trials:expedition' as NoviceGuideTarget,
      };
    }
    if (treasureCount > 0 && progression.features.natalArtifact) {
      return {
        eyebrow: '洞府奇珍待祭',
        title: `行囊藏有 ${treasureCount} 件天材地宝`,
        sub: '可祭炼入本命法宝解锁常驻神通，或顿悟/拍卖三选一',
        cta: '前往洞府祭炼 →',
        target: 'workshop:artifact' as NoviceGuideTarget,
      };
    }
    if ((player.stamina ?? 0) >= 15) {
      return {
        eyebrow: '灵气充沛 · 宜入秘境',
        title: '踏入山海秘境行，博取高阶装备与奇珍',
        sub: `当前体力 ${player.stamina}/100 · 可随时挑战第 ${frontier} 重破劫飞升`,
        cta: '踏入秘境行 →',
        target: 'trials:expedition' as NoviceGuideTarget,
      };
    }
    return {
      eyebrow: '0 体力验构筑',
      title: `破劫飞升 · 第 ${frontier} 重天劫待破`,
      sub: '不耗体力随时迎战，破劫永久抬升摸鱼道场与秘境产出倍率',
      cta: '前往破劫飞升 →',
      target: 'trials:ascension' as NoviceGuideTarget,
    };
  })();

  const curStep = guide.currentStep;
  const showFullDojoBanner = progression.tabs.workshop && dojo.active && dojo.readyHours >= dojo.capHours;
  const readyForFirstTribulation =
    heroProg.breakthroughTier === 0 &&
    heroProg.level >= 20 &&
    (player.chapterCleared ?? 0) === 0 &&
    progression.features.ascension;

  return (
    <div className="mx-auto max-w-4xl space-y-5 py-0.5 sm:space-y-6">
      {showFullDojoBanner ? (
        <div className="reveal-up flex items-center justify-between gap-2 rounded-xl border border-amber-400/55 bg-gradient-to-r from-amber-500/18 via-[#192018]/90 to-[#0e1a20]/90 px-3 py-2 text-xs shadow-[0_0_18px_rgba(245,158,11,0.2)]">
          <div className="min-w-0 flex-1 whitespace-nowrap overflow-hidden text-ellipsis text-amber-100">
            <strong className="font-display text-amber-200">✦ 灵脉满仓</strong>
            <span className="ml-1.5 font-mono text-[11px] text-amber-100/90">
              {dojo.readyHours}h · 丹×{dojo.pendingYield.expPills} 印+{dojo.pendingYield.daoSeals}
            </span>
          </div>
          <button
            type="button"
            onClick={onQuickCollectDojo}
            className="btn-gilt shrink-0 px-3 py-1 text-xs font-semibold"
          >
            一键收取
          </button>
        </div>
      ) : null}
      {/* ═══════════════════════════════════════════════════════════════════════
       * 一、周天修炼台（不复读顶栏姓名与等级，直给本步修炼收益与实时破境手感）
       * ═══════════════════════════════════════════════════════════════════════ */}
      <section className="folio-frame reveal-up px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6">
          <CultivationOrbitSvg
            realmName={realmName}
            nodes={nodes}
            unlockedNodes={unlockedNodes}
            overLevels={overLevels}
            canAdvance={canBreak || canCultivateNode}
            onClick={() => onOpenCharacter('hero')}
          />

          <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-between">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <span className="seal-tag px-2 py-0.5 text-[10px]">
                  {progression.actBadge} · {progression.actTitle}
                </span>
                <span className="font-mono text-[11px] text-stone-400">
                  {atMaxRealm
                    ? `大罗无境 · Lv.${heroProg.level} → ∞`
                    : overLevels > 0 && nextRealmName && nodesFull
                      ? `压境夯基 +${overLevels} · 可随时破入${nextRealmName}`
                      : meetsBreakLevel && nextRealmName
                        ? `十脉圆满 · 已达 Lv.${minLv} 破境线`
                        : nodeLevelMet
                          ? `✦ 已达 Lv.${nextNodeMinLv} 启脉线 · 可冲${realmName}${nextLayerZh}重（${nodePctHint}）`
                          : !nodesFull
                            ? `下一脉：Lv.${nextNodeMinLv} 启${realmName}${nextLayerZh}重（差 ${Math.max(0, nextNodeMinLv - heroProg.level)} 级）`
                            : readyForFirstTribulation
                              ? `十脉圆满 · 0体可渡一重问心劫（Lv.${minLv}破筑基）`
                              : `十脉圆满 · 升至 Lv.${minLv} 破入${nextRealmName ?? '极境'}`}
                </span>
                {savedFoundationPct > 0 ? (
                  <span className="rounded border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-200/90">
                    道基底蕴 +{savedFoundationPct}%
                  </span>
                ) : null}
                {powerGainFlash ? (
                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                    战力 +{formatPower(powerGainFlash)}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={onOpenFormation}
                className="inline-flex min-h-[32px] items-center rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-stone-300 transition hover:border-amber-400/40 hover:text-amber-200"
              >
                出战 {deployedIds.length} 人 · 九宫阵盘 ›
              </button>
            </div>

            <div>
              <h2 className="font-display text-xl font-bold tracking-[0.1em] text-amber-100 sm:text-2xl">
                {atMaxRealm
                  ? `${realmName}极境 · 无限进境`
                  : overLevels > 0 && nextRealmName && nodesFull
                    ? `${realmName}压境 · Lv.${heroProg.level}`
                    : meetsBreakLevel && nextRealmName
                      ? `破境在即 · 踏入${nextRealmName}`
                      : nodeLevelMet
                        ? `气海圆满 · 冲破${realmName}${nextLayerZh}重`
                        : nodesFull && nextRealmName
                          ? `${realmName}十脉圆满 · 蓄势破${nextRealmName}`
                          : `道脉精进 · ${realmName}${nodes > 0 ? `${nodes}重` : '初境'}`}
              </h2>
              <p className="mt-1 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 font-mono text-xs text-stone-300/90 sm:justify-start">
                {overLevels > 0 && nextRealmName && nodesFull ? (
                  <span className="text-amber-200/90">
                    破境保留 Lv.{heroProg.level} · 额外凝底蕴 +{pendingFoundationPct}%（亦可继续服丹压境）
                  </span>
                ) : meetsBreakLevel && nextRealmName ? (
                  <span className="text-amber-200/90">
                    破入{nextRealmName}保留当前等级，也可先继续服丹压境无限升级
                  </span>
                ) : statDeltas.length > 0 ? (
                  <>
                    <span className="font-sans text-[11px] text-amber-300/80">
                      {nodeLevelMet ? `亮${nextLayerZh}重：` : '下步升级：'}
                    </span>
                    {statDeltas.map((d) => (
                      <span key={d.label}>
                        <span className="font-sans text-stone-400">{d.label}</span>{' '}
                        <b className="text-stone-100">+{d.delta.toLocaleString('zh-CN')}</b>
                      </span>
                    ))}
                    {nodePowerDelta > 0 ? (
                      <span className="text-amber-200">
                        <span className="font-sans text-amber-300/80">仙道战力</span>{' '}
                        <b>+{formatPower(nodePowerDelta)}</b>
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="font-sans italic text-stone-400">「{echoQuote}」</span>
                )}
              </p>
            </div>

            {/* 流派 1 双节拍操作栏：修为周天吐纳专司冲重与破境；培元丹专司全队共鸣升级（视觉焦点自动切换，绝不撞车） */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 sm:justify-start">
              {!nodesFull ? (
                <button
                  type="button"
                  data-guide-id="guide-char-grow"
                  disabled={!canCultivateNode}
                  onClick={onCultivateNode}
                  className={
                    canCultivateNode
                      ? 'btn-gilt px-4 py-1.5 text-xs font-semibold'
                      : nodeLevelMet
                        ? 'btn-subtle px-3.5 py-1.5 text-xs text-stone-400'
                        : 'btn-subtle px-3 py-1.5 text-xs text-stone-500 opacity-70'
                  }
                  title={
                    nodeLevelMet
                      ? `消耗 ${nextNodeCost} 修为点亮${realmName}${nextLayerZh}重（${nodePctHint}）`
                      : `需先升至 Lv.${nextNodeMinLv} 启脉（当前 Lv.${heroProg.level}）`
                  }
                >
                  {nodeLevelMet
                    ? `✦ 周天吐纳 · 冲${realmName}${nextLayerZh}重 (${nextNodeCost}修为)`
                    : `周天吐纳 · 待 Lv.${nextNodeMinLv} 启${nextLayerZh}重`}
                </button>
              ) : nextRealmName ? (
                <button
                  type="button"
                  data-guide-id="guide-char-grow"
                  disabled={!canBreak}
                  onClick={onBreakthrough}
                  className={
                    canBreak
                      ? 'btn-gilt px-4 py-1.5 text-xs font-semibold'
                      : 'btn-subtle px-3.5 py-1.5 text-xs text-stone-400'
                  }
                >
                  {meetsBreakLevel
                    ? `✦ 破入${nextRealmName} (${breakCost}修为)`
                    : `破入${nextRealmName} · 待 Lv.${minLv}`}
                </button>
              ) : null}

              <div className="inline-flex items-center overflow-hidden rounded-full border border-emerald-400/30 bg-white/[0.03]">
                <button
                  type="button"
                  data-guide-id="guide-char-level"
                  disabled={!pillStep.ready}
                  onClick={onLevelUp}
                  className={
                    pillStep.ready
                      ? cultivateTakesFocus
                        ? 'btn-jade rounded-none border-0 px-3.5 py-1.5 text-xs font-medium'
                        : 'btn-jade btn-jade--gold rounded-none border-0 px-3.5 py-1.5 text-xs font-semibold'
                      : 'cursor-not-allowed px-3.5 py-1.5 text-xs text-stone-500'
                  }
                  title={pillStep.costLine}
                >
                  服丹升 {upgradeMode === 'max' && maxAffordLevels > 0 ? maxAffordLevels : wantSteps} 级
                </button>
                <div className="flex items-center border-l border-white/[0.1] px-1 text-[11px] font-mono">
                  {([1, 10, 'max'] as const).map((mode) => (
                    <button
                      key={String(mode)}
                      type="button"
                      onClick={() => setUpgradeMode(mode)}
                      className={`min-h-[30px] min-w-[28px] rounded px-2 py-1 transition ${
                        upgradeMode === mode
                          ? 'bg-amber-400/20 font-semibold text-amber-200'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {mode === 'max' ? '满' : `×${mode}`}
                    </button>
                  ))}
                </div>
              </div>

              {readyForFirstTribulation && !canBreak ? (
                <button
                  type="button"
                  onClick={() => {
                    playSfx('click');
                    onNavigate('trials:ascension');
                  }}
                  className="btn-seal px-4 py-1.5 text-xs font-semibold"
                >
                  ✦ 渡一重 · 问心劫 →
                </button>
              ) : null}

              {autoEquipCount > 0 && autoEquipDelta > 0 ? (
                <button
                  type="button"
                  onClick={onQuickAutoEquip}
                  className={
                    cultivateTakesFocus
                      ? 'btn-subtle px-3 py-1.5 text-xs text-amber-200/90'
                      : 'btn-jade px-3.5 py-1.5 text-xs'
                  }
                >
                  一键披挂 (+{formatPower(autoEquipDelta)}战力)
                </button>
              ) : null}
            </div>
            {!canCultivateNode && !canBreak && !pillStep.ready ? (
              <p className="text-center font-mono text-[10px] text-stone-400 sm:text-left">
                {!nodesFull && !nodeLevelMet
                  ? `距${realmName}${nextLayerZh}重启脉还差 ${Math.max(1, nextNodeMinLv - heroProg.level)} 级（${pillStep.costLine}）· 探秘境或收洞府灵脉获取培元丹`
                  : !nodesFull && nodeLevelMet
                    ? `已达 Lv.${nextNodeMinLv} 启脉线 · 冲${realmName}${nextLayerZh}重需 ${nextNodeCost} 修为（持有 ${xiuwei}）`
                    : nodesFull && nextRealmName && !meetsBreakLevel
                      ? `十脉已圆满 · 距破入${nextRealmName}还差 ${Math.max(1, minLv - heroProg.level)} 级（${pillStep.costLine}）`
                      : nextRealmName
                        ? `破入${nextRealmName}需 ${breakCost} 修为（持有 ${xiuwei}）· 探秘境或收洞府灵脉获取`
                        : `${pillStep.costLine} · 探秘境或收洞府灵脉获取培元丹`}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
       * 二、唯一行动焦点（有道果时显择道星盘；平时显当前机缘主印；仅可收菜时浮细线快捷收）
       * ═══════════════════════════════════════════════════════════════════════ */}
      {progression.availableBranchPoints > 0 ? (
        <section className="folio-frame reveal-up space-y-3 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[11px] font-medium text-amber-300/90">
                天道道果 ×{progression.availableBranchPoints} · 请择定下一条主修路线
              </div>
              <h3 className="font-display text-lg font-bold text-stone-100">
                破境择道 · 四枝星盘
              </h3>
            </div>
            <span className="text-[11px] text-stone-400">
              前 2 枝自动成为主修享专属特权
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {DAO_BRANCHES.map((branch) => {
              const unlocked = progression.chosenBranches.includes(branch.id);
              const isPrimary = progression.primaryBranches.includes(branch.id);
              return (
                <button
                  key={branch.id}
                  type="button"
                  disabled={unlocked}
                  onClick={() => onChooseBranch(branch.id)}
                  className={`flex items-start gap-3 rounded-lg p-3 text-left transition ${
                    unlocked
                      ? 'border border-white/[0.08] bg-white/[0.02] opacity-55'
                      : 'clickable-card'
                  }`}
                >
                  <span className="vermilion-seal h-9 w-9 shrink-0 rounded-md text-sm">
                    {branch.sealChar}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="font-display text-sm text-stone-100">
                        {branch.name}
                      </strong>
                      <span className="font-mono text-[11px] text-amber-300">
                        {unlocked ? (isPrimary ? '✓ 主修' : '✓ 已启') : '点亮 →'}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-300/85">{branch.unlocksSummary}</p>
                    <p className="text-[10px] text-stone-400">{branch.primaryBonus}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : curStep ? (
        <section className="folio-frame reveal-up px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-amber-300/85">
                  当前机缘
                </span>
                <strong className="font-display text-base font-bold text-stone-100">
                  {curStep.title}
                </strong>
                <span className="meta-pill">礼赏：{curStep.rewardLabel}</span>
              </div>
              <p className="text-xs text-stone-400">{curStep.actionHint}</p>
            </div>

            {curStep.ready ? (
              <button
                type="button"
                onClick={onClaimGuide}
                className="btn-seal shrink-0 px-5 py-2 text-xs sm:text-sm"
              >
                收下机缘礼赏 →
              </button>
            ) : curStep.target === 'home' &&
              (curStep.id === 'guide_3_grow' || curStep.id === 'guide_2_artifact' || curStep.id === 'guide_7_ascension') &&
              (canCultivateNode || pillStep.ready) ? (
              <button
                type="button"
                onClick={() => {
                  if (canCultivateNode) onCultivateNode();
                  else onLevelUp();
                  document.querySelector('.game-stage-main')?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="btn-seal shrink-0 px-5 py-2 text-xs sm:text-sm"
              >
                {canCultivateNode
                  ? `立刻周天吐纳冲${realmName}${nextLayerZh}重 →`
                  : `立刻服丹升 ${upgradeMode === 'max' && maxAffordLevels > 0 ? maxAffordLevels : wantSteps} 级 →`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  if (curStep.target === 'home') {
                    document.querySelector('.game-stage-main')?.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                  onNavigate(curStep.target);
                }}
                className="btn-seal shrink-0 px-5 py-2 text-xs sm:text-sm"
              >
                {curStep.targetLabel} →
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="folio-frame reveal-up px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-0.5">
              <span className="text-[11px] text-amber-300/85">
                {endgameCallout.eyebrow}
              </span>
              <h3 className="font-display text-base font-bold text-stone-100">
                {endgameCallout.title}
              </h3>
              <p className="text-xs text-stone-400">{endgameCallout.sub}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                onNavigate(endgameCallout.target);
              }}
              className="btn-seal shrink-0 px-5 py-2 text-xs sm:text-sm"
            >
              {endgameCallout.cta}
            </button>
          </div>
        </section>
      )}

      {/* 历史/已达成的破境与百级天道里程碑（仅当确有待领项时浮出一行轻盈金条，绝不占常驻空间） */}
      {milestoneView.pendingCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-400/70 bg-amber-400/[0.05] px-3.5 py-2 text-xs">
          <span className="text-amber-100/95">
            ✦ 天道里程碑可领 <b className="font-mono text-amber-200">{milestoneView.pendingCount}</b> 项
            <span className="ml-2 text-[11px] text-stone-300/85">
              {[
                ...milestoneView.pendingRealmTiers.slice(0, 2).map((t) => `首破${breakthroughLabel(t)}`),
                ...milestoneView.pendingLevels.slice(0, 2).map((lv) => `Lv.${lv}`),
              ].join(' · ')}
            </span>
          </span>
          <button
            type="button"
            onClick={onClaimMilestones}
            className="btn-jade btn-jade--gold shrink-0 px-3 py-1 text-[11px]"
          >
            一键领取礼赏
          </button>
        </div>
      ) : null}

      {/* 洞府灵脉仅在「确有可收时辰且未触发顶部满仓横幅」时露出一行极轻快捷收，绝不重复！ */}
      {progression.features.idleDojo && dojo.active && dojo.readyHours > 0 && !showFullDojoBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-400/55 bg-white/[0.025] px-3.5 py-2 text-xs">
          <span className="text-stone-300">
            洞府灵脉已蓄 <b className="font-mono text-amber-200">{dojo.readyHours}/{dojo.capHours}</b> 时辰
            <span className="ml-2 font-mono text-[11px] text-stone-400">
              灵石 +{dojo.pendingYield.gold} · 修为 +{dojo.pendingYield.xiuwei}
              {dojo.pendingYield.daoSeals > 0 ? ` · 印 +${dojo.pendingYield.daoSeals}` : ''}
            </span>
          </span>
          <button
            type="button"
            onClick={onQuickCollectDojo}
            className="btn-jade btn-jade--gold shrink-0 px-3 py-1 text-[11px]"
          >
            一键收取
          </button>
        </div>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════════
       * 三、仙途境界脉络 × 双界修仙手记（整合下阶天机 + 境界阶梯 + 东方文字手记）
       * ═══════════════════════════════════════════════════════════════════════ */}
      <section className="space-y-3 border-t border-white/[0.08] pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
          <div className="flex items-center gap-2">
            <strong className="font-display text-sm text-stone-100">仙途境界脉络</strong>
            <span className="font-mono text-[10px] text-amber-300/75 sm:hidden">← 横滑查七境 →</span>
          </div>
          {progression.nextRealmUnlock ? (
            <span className="text-[11px] text-stone-400">
              <span className="text-amber-300/85">下阶天机</span>{' '}
              <span className="text-stone-200">{progression.nextRealmUnlock.requirementLabel}</span>
              <span> → 启 {progression.nextRealmUnlock.unlockSummary}</span>
              {progression.nextRealmUnlock.readyToBreak ? (
                <span className="ml-1.5 text-amber-300">✦ 修为已足</span>
              ) : null}
            </span>
          ) : (
            <span className="text-[11px] text-stone-500">诸境天阶已尽数启封</span>
          )}
        </div>

        {/* 水平连贯境界灵脉线（去方块去问号 · 移动端右缘渐隐提示可横滑 · 点任意境看解封与人间回响） */}
        <div className="relative">
          <div
            className="pointer-events-none absolute inset-y-0 right-0 z-20 w-8 bg-gradient-to-l from-[#0d171c] to-transparent sm:hidden"
            aria-hidden="true"
          />
          <div className="no-scrollbar relative overflow-x-auto pb-1 pr-6 sm:overflow-visible sm:pr-0">
          <div className="relative grid min-w-[460px] grid-cols-7 items-start pt-1 sm:min-w-0">
            {/* 贯穿七境的细淡灵脉线 */}
            <div
              className="pointer-events-none absolute left-[7%] right-[7%] top-[13px] h-px bg-white/[0.1]"
              aria-hidden="true"
            />
            {REALM_JOURNEY_MILESTONES.map((m) => {
              const passed = maxTeamTier > m.tier;
              const current = maxTeamTier === m.tier;
              const isNext = maxTeamTier + 1 === m.tier;
              const selected = inspectedTier === m.tier;
              return (
                <button
                  key={m.tier}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setInspectedTier((cur) => (cur === m.tier ? null : m.tier))}
                  className="group relative flex cursor-pointer flex-col items-center gap-1 px-1 text-center transition"
                >
                  <span
                    className={`relative z-10 flex h-5 w-5 items-center justify-center rounded-full transition ${
                      current
                        ? 'bg-[#121f24] ring-2 ring-amber-400/80 shadow-[0_0_12px_rgba(251,191,36,0.35)]'
                        : passed
                          ? 'bg-[#121f24] ring-1 ring-amber-300/45'
                          : isNext
                            ? 'bg-[#121f24] ring-1 ring-amber-300/35 group-hover:ring-amber-300/70'
                            : 'bg-[#121f24] ring-1 ring-white/15 group-hover:ring-white/35'
                    }`}
                  >
                    <span
                      className={`rounded-full ${
                        current
                          ? 'h-2 w-2 bg-amber-300'
                          : passed
                            ? 'h-1.5 w-1.5 bg-amber-300/70'
                            : isNext
                              ? 'h-1.5 w-1.5 bg-amber-200/40'
                              : 'h-1 w-1 bg-stone-600'
                      }`}
                    />
                  </span>
                  <span
                    className={`font-display text-xs transition ${
                      current || selected
                        ? 'font-bold text-amber-100'
                        : passed
                          ? 'text-stone-200 group-hover:text-amber-100'
                          : isNext
                            ? 'text-stone-300 group-hover:text-amber-100'
                            : 'text-stone-500 group-hover:text-stone-300'
                    }`}
                  >
                    {m.label}
                  </span>
                  <span className="font-mono text-[10px] leading-none text-stone-500">
                    {passed
                      ? '已越'
                      : current
                        ? `${progression.cultivation.maxNodes}/10`
                        : isNext
                          ? `≥Lv.${m.minLevel}`
                          : `≥Lv.${m.minLevel}`}
                  </span>
                </button>
              );
            })}
          </div>
          </div>
        </div>

        {/* 选中境界时的静谧玉简详注（不点时隐藏，零杂音） */}
        {inspectedTier != null ? (() => {
          const m = REALM_JOURNEY_MILESTONES.find((x) => x.tier === inspectedTier);
          if (!m) return null;
          return (
            <div className="reveal-up flex flex-wrap items-baseline justify-between gap-2 border-l-2 border-amber-400/50 bg-white/[0.025] px-3 py-2 text-xs">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="font-display text-amber-100">
                    {m.label}境 · {m.unlockTitle}
                  </strong>
                  <span className="font-mono text-[10px] text-stone-400">
                    {m.tier === 0 ? '起点境界 · Lv.100 可破筑基' : `入境门槛 Lv.${m.minLevel} · 压境不设上限`}
                  </span>
                </div>
                <p className="text-[11px] text-stone-300/90">{m.unlockDetail}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedTier(null)}
                className="text-[11px] text-stone-500 hover:text-stone-200"
              >
                收起 ×
              </button>
            </div>
          );
        })() : null}

        {/* 双界修仙手记（淡墨左竖线 · 保留文字修仙的呼吸与叙事余韵） */}
        <div className="space-y-1 border-l border-amber-400/30 pl-3 text-xs leading-relaxed">
          <p className="italic text-stone-300/90">「{echoQuote}」</p>
          {latestAnecdote ? (
            <p className="text-[11px] text-stone-400">近日手记 · {latestAnecdote}</p>
          ) : null}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
       * 四、轻盈底栏：天道破境长卷 / 天机秘闻录 / 本命法宝快捷入口
       * ═══════════════════════════════════════════════════════════════════════ */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setScrollOpen((v) => !v);
              setSecretsOpen(false);
            }}
            className="btn-subtle px-2.5 py-1 text-[11px]"
          >
            天道破境长卷 ({progression.chosenBranches.length}/4) {scrollOpen ? '▴' : '▾'}
          </button>
          {progression.discoveredSecrets.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSecretsOpen((v) => !v);
                setScrollOpen(false);
              }}
              className="btn-subtle px-2.5 py-1 text-[11px]"
            >
              天机秘闻录 ({progression.discoveredSecrets.length}/{SECRET_DISCOVERIES.length}) {secretsOpen ? '▴' : '▾'}
            </button>
          ) : null}
          {progression.foundation.maxChainDepth > 3 ? (
            <span className="meta-pill meta-pill--gold">天品 4段破限</span>
          ) : progression.foundation.hasOverclockSeal ? (
            <span className="meta-pill">地品超频印</span>
          ) : null}
        </div>

        {progression.features.natalArtifact ? (
          <button
            type="button"
            onClick={() => onNavigate('workshop:artifact')}
            className="btn-subtle px-2.5 py-1 text-[11px]"
          >
            {artifact && artifactForm ? (
              <>
                <NatalArtifactArt
                  form={artifactForm.id}
                  fallbackChar={artifactForm.sealChar}
                  className="h-4 w-4 rounded border-amber-300/35"
                />
                <span>本命·{artifactForm.shortLabel}</span>
                <span className="font-mono text-amber-200">Lv.{artifact.level}</span>
                {artifactTemp ? <span className="text-stone-400">· {artifactTemp.name}</span> : null}
                <span className="text-amber-300/80">›</span>
              </>
            ) : (
              <span className="text-amber-200">本命器胚待认主 ›</span>
            )}
          </button>
        ) : null}
      </footer>

      {scrollOpen ? (
        <section className="xuan-scroll-panel reveal-up space-y-3 rounded-xl p-4 text-xs">
          <div className="flex items-center justify-between">
            <strong className="font-display text-sm text-amber-100">天道破境长卷 · 四枝与十重道基</strong>
            <button type="button" onClick={() => setScrollOpen(false)} className="text-stone-400 hover:text-stone-200">
              收起 ×
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            {DAO_BRANCHES.map((b) => {
              const on = progression.chosenBranches.includes(b.id);
              const pri = progression.primaryBranches.includes(b.id);
              return (
                <div
                  key={b.id}
                  className={`rounded-lg border px-2.5 py-2 ${
                    on ? 'border-emerald-400/35 bg-emerald-950/20' : 'border-white/10 bg-black/20 opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <strong className="font-display text-amber-100">{b.name}</strong>
                    <span className="font-mono text-[10px] text-amber-300">
                      {on ? (pri ? '主修' : '已通') : '未择'}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-stone-300/85">{b.tag}</p>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {REALM_SCROLL_TIERS.map((t) => {
              const g = getRealmGrade(player, t.order);
              const cleared = (player.chapterCleared ?? 0) >= t.order;
              return (
                <button
                  key={t.order}
                  type="button"
                  onClick={() => {
                    if (progression.features.ascension) {
                      onNavigate('trials:ascension');
                    } else {
                      pushNotice('升至 Lv.18 冲破【炼气 4 重】（或再探 1 趟秘境）后开启破劫飞升。');
                    }
                  }}
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] transition ${
                    g === 'heaven'
                      ? 'border-amber-300/70 bg-amber-500/20 text-amber-100'
                      : g === 'earth'
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                        : cleared
                          ? 'border-white/15 bg-white/[0.06] text-stone-200'
                          : 'border-white/8 bg-black/20 text-stone-500'
                  }`}
                >
                  {t.name}
                  {g ? `·${gradeLabelForOrder(t.order, g).slice(0, 2)}` : cleared ? '·✓' : ''}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {secretsOpen && progression.discoveredSecrets.length > 0 ? (
        <section className="xuan-scroll-panel reveal-up space-y-2.5 rounded-xl p-4 text-xs">
          <div className="flex items-center justify-between">
            <strong className="font-display text-sm text-amber-100">✦ 天机秘闻录（无指引自悟隐秘）</strong>
            <button type="button" onClick={() => setSecretsOpen(false)} className="text-stone-400 hover:text-stone-200">
              收起 ×
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {SECRET_DISCOVERIES.map((s) => {
              const found = progression.discoveredSecrets.includes(s.id);
              return (
                <div
                  key={s.id}
                  className={`rounded-lg border px-3 py-2 ${
                    found
                      ? 'border-amber-400/40 bg-amber-500/[0.07]'
                      : 'border-white/[0.06] bg-black/20 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="font-display text-amber-100">
                      {found ? s.title : '？？？ · 未解传闻'}
                    </strong>
                    <span className="font-mono text-[10px] text-amber-300/80">{s.category}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-stone-300/85">
                    {found ? s.discoveryText : s.rumor}
                  </p>
                  {found ? (
                    <p className="mt-1 text-[10px] text-emerald-300/85">✦ {s.rewardNote}</p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
