import {
  ACT_CEREMONY_SPECS,
  CULTIVATION_NODES_PER_TIER,
  DAO_BRANCHES,
  NATAL_ARTIFACT_FORM_MAP,
  SECRET_DISCOVERIES,
  ascensionOrderRealmGate,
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
  displayPartyPower,
  formatMainPct,
  formatPower,
  getCaveMarketStock,
  getGameProgression,
  getIdleDojoView,
  getItemCount,
  getKarmaView,
  getNoviceGuideView,
  getProgress,
  getProgressionMilestoneView,
  getRealmGrade,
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
  previewPillLevelUp,
  realmStartLevel,
  resolveArtifactTemperament,
  totalTreasureCount,
  tryBreakthrough,
  tryCultivateNode,
  tryInfuseXiuweiToLevel,
  xiuweiInfuseCost,
  worldFrontier,
  type DaoBranchId,
  type GameAct,
  type NoviceGuideTarget,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { NatalArtifactArt } from '@/components/game/InkArt';
import { playSfx } from '@/lib/sfx';

const REALM_SCROLL_TIERS: readonly { order: number; name: string }[] = [
  { order: 1, name: '一重·炼气初境' },
  { order: 2, name: '二重·炼气后期' },
  { order: 3, name: '三重·筑基境' },
  { order: 4, name: '四重·开光境' },
  { order: 5, name: '五重·辟谷境' },
  { order: 6, name: '六重·金丹境' },
  { order: 7, name: '七重·元婴初境' },
  { order: 8, name: '八重·元婴后期' },
  { order: 9, name: '九重·元婴圆满' },
  { order: 10, name: '十重·化神境' },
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
    unlockTitle: '洞府初开 · 引气入体',
    unlockDetail: '首探启洞府摸鱼道场、装备强化与道友寻访；炼气 4 重（Lv.10）启初阶坊市与第一劫（启卷二「油火丹窟」）；十重圆满且满 Lv.40 破入筑基。',
    echo: '初引灵气入体，工位方寸之间已悄然生变。',
  },
  {
    tier: 1,
    label: '筑基',
    minLevel: 40,
    unlockTitle: '本命法宝 · 天道四枝 · 修炼塔',
    unlockDetail: 'Lv.40 破入筑基解锁本命法宝（凡器）、天道四枝星盘、秘境灵枢、定向神锻、修炼塔、煞阶、初阶地珍与高阶摸鱼加码，第三劫（需先渡前两劫）同步启封。',
    echo: '筑就道基，杂务纷扰已难乱你分毫心神。',
  },
  {
    tier: 2,
    label: '开光',
    minLevel: 120,
    unlockTitle: '灵宝四态 · 洗炼祈愿 · 中段三卷',
    unlockDetail: 'Lv.120 破入开光（或渡第四劫）解封本命法宝四态四脉、词缀洗炼、流派祈愿、雷纹渡劫、道藏进阶积木，以及「落鸦绝壁」「血煞古陵」「镜花幻界」与中阶玄珍。',
    echo: '灵目初开，利害局势一眼洞穿。',
  },
  {
    tier: 3,
    label: '辟谷',
    minLevel: 240,
    unlockTitle: '摸鱼灵脉 24 时辰扩容',
    unlockDetail: 'Lv.240 破入辟谷使摸鱼道场离线蓄满上限由 12 时辰扩至 24 时辰，整日离线收益颗粒归仓。',
    echo: '不再为琐碎内耗牵绊，行止皆由己定。',
  },
  {
    tier: 4,
    label: '金丹',
    minLevel: 400,
    unlockTitle: '坊市双奇珍 · 传说天宝产线',
    unlockDetail: 'Lv.400 破入金丹每日坊市必刷双奇珍黑货与传说天宝，洞府与秘境同步产出大培元丹助道脉长进。',
    echo: '一粒金丹吞入腹，尘世与仙途皆得从容。',
  },
  {
    tier: 5,
    label: '元婴',
    minLevel: 600,
    unlockTitle: '元婴出窍 · 万法归墟启封',
    unlockDetail: 'Lv.600 破入元婴可遣元婴携法相云游巡山，并踏足八层深渊「万法归墟」夺取高阶传说器纹。',
    echo: '身在工位稳如松，元婴早已神游万里山海。',
  },
  {
    tier: 6,
    label: '化神',
    minLevel: 860,
    unlockTitle: '化神通玄 · 延展大罗极境',
    unlockDetail: 'Lv.860 破入化神神念通达大罗体系，其后炼虚、合体至大罗延展至 Lv.6200 → ∞ 永无封顶。',
    echo: '神念所至皆为道场，万物法则尽收掌中。',
  },
];

function CultivationOrbitSvg({
  realmName,
  nodes,
  unlockedNodes,
  overLevels,
  canAdvance,
  pulseFlash,
  onClick,
}: {
  realmName: string;
  nodes: number;
  unlockedNodes: number;
  overLevels: number;
  canAdvance: boolean;
  pulseFlash?: boolean;
  onClick?: () => void;
}) {
  const r = 43;
  const full = nodes >= CULTIVATION_NODES_PER_TIER;
  return (
    <button
      type="button"
      onClick={onClick}
      title={canAdvance ? '点击立即周天吐纳/破境进阶' : '查看主角经脉与境界详情'}
      className={`group relative flex h-28 w-28 shrink-0 cursor-pointer items-center justify-center rounded-full transition hover:scale-[1.03] sm:h-32 sm:w-32 ${
        pulseFlash ? 'ring-2 ring-amber-300/80 shadow-[0_0_28px_rgba(251,191,36,0.55)]' : ''
      }`}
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
          r="32"
          fill="rgba(9,18,22,0.82)"
          stroke={overLevels > 0 || canAdvance ? 'rgba(245,196,104,0.78)' : 'rgba(214,178,114,0.28)'}
          strokeWidth={canAdvance ? '1.4' : '1.1'}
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
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
        <strong className="font-display text-base font-bold leading-none tracking-[0.08em] text-amber-100 sm:text-lg">
          {realmName}
        </strong>
        <span className="mt-0.5 font-mono text-[9.5px] leading-tight text-amber-300/85">
          {overLevels > 0
            ? `压境 +${overLevels}`
            : full
              ? '十脉圆满'
              : nodes > 0
                ? `${nodes}/${CULTIVATION_NODES_PER_TIER} 重`
                : '初境'}
        </span>
        <span className={`mt-0.5 text-[8.5px] leading-none ${canAdvance ? 'text-amber-200/95' : 'text-stone-400/80'}`}>
          {canAdvance ? '可进阶' : '经脉 ›'}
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
  onSuppressActCeremony,
  pushNotice,
}: {
  player: PlayerState;
  setPlayer: Dispatch<SetStateAction<PlayerState>>;
  onNavigate: (target: NoviceGuideTarget) => void;
  onOpenCharacter: (id: string, initialTab?: 'stats' | 'realm' | 'skill' | 'gear') => void;
  onOpenFormation: () => void;
  onSuppressActCeremony?: (act: GameAct) => void;
  pushNotice: (msg: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [realmMapOpen, setRealmMapOpen] = useState(false);
  const [scrollOpen, setScrollOpen] = useState(false);
  const [secretsOpen, setSecretsOpen] = useState(false);
  const [inspectedTier, setInspectedTier] = useState<number | null>(null);
  const initialHeroProg = getProgress(player, 'hero');
  const [upgradeMode, setUpgradeMode] = useState<1 | 10 | 'max'>(() =>
    initialHeroProg.breakthroughTier >= 1 || initialHeroProg.level >= realmStartLevel(1) ? 10 : 1,
  );
  const [powerGainFlash, setPowerGainFlash] = useState<number | null>(null);
  const [ceremonyBanner, setCeremonyBanner] = useState<{ title: string; detail: string } | null>(null);
  const prevPowerRef = useRef<number | null>(null);
  const ceremonyTimerRef = useRef<number | null>(null);

  const triggerCeremonyBanner = (title: string, detail: string) => {
    setCeremonyBanner({ title, detail });
    if (ceremonyTimerRef.current != null) window.clearTimeout(ceremonyTimerRef.current);
    ceremonyTimerRef.current = window.setTimeout(() => {
      ceremonyTimerRef.current = null;
      setCeremonyBanner(null);
    }, 2800);
  };

  useEffect(() => () => {
    if (ceremonyTimerRef.current != null) window.clearTimeout(ceremonyTimerRef.current);
  }, []);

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
  const nextLayerNum = Math.min(nodes + 1, CULTIVATION_NODES_PER_TIER);
  const nextLayerLabel = `${nextLayerNum} 重`;
  const nodeLevelMet = !nodesFull && heroProg.level >= nextNodeMinLv;
  const canCultivateNode = nodeLevelMet && xiuwei >= nextNodeCost;
  const meetsBreakLevel = nodesFull && heroProg.level >= minLv && !atMaxRealm;
  const canBreak = meetsBreakLevel && xiuwei >= breakCost;
  const maxAffordLevels = maxAffordablePillLevels(player, 'hero');
  const showBatchSelector = maxAffordLevels >= 2;
  const effectiveUpgradeMode = showBatchSelector ? upgradeMode : 1;
  const wantSteps =
    effectiveUpgradeMode === 'max'
      ? Math.max(1, maxAffordLevels)
      : effectiveUpgradeMode === 10
        ? Math.max(1, maxAffordLevels > 0 ? Math.min(10, maxAffordLevels) : 10)
        : 1;
  const pillStep = previewPillLevelUp(player, 'hero', wantSteps);
  const infuseCost = xiuweiInfuseCost(heroProg.breakthroughTier, nodes);
  // 与 game-core tryInfuseXiuweiToLevel 100% 同源：十脉圆满但等级尚未满 Lv.40（如 Lv.38~39）仍可化修为冲刺筑基！
  const canInfuseXiuwei = !nodeLevelMet && !meetsBreakLevel && !atMaxRealm && xiuwei >= infuseCost;
  const totalExpPills =
    getItemCount(player, 'exp_pill_1') +
    getItemCount(player, 'exp_pill_2') +
    getItemCount(player, 'exp_pill_3') +
    getItemCount(player, 'exp_pill_4');
  const power = displayPartyPower(player);
  const previewLevelSteps = pillStep.ready
    ? Math.max(1, effectiveUpgradeMode === 'max' && maxAffordLevels > 0 ? maxAffordLevels : wantSteps)
    : 1;
  const nextLvPowerDelta = (() => {
    const simPlayer: PlayerState = {
      ...player,
      roster: { ...player.roster, hero: { ...heroProg, level: heroProg.level + previewLevelSteps } },
    };
    return Math.max(0, displayPartyPower(simPlayer) - power);
  })();
  const nextLvDeltaLabel =
    previewLevelSteps > 1 ? `升${previewLevelSteps}级战力` : '下级战力';
  const cultivatePowerDelta = (() => {
    const richSim: PlayerState = {
      ...player,
      currencies: { ...player.currencies, xiuwei: Math.max(player.currencies?.xiuwei ?? 0, 999_999) },
    };
    if (meetsBreakLevel) {
      const sim = tryBreakthrough(richSim, 'hero');
      if (sim.ok) return Math.max(0, displayPartyPower(sim.state) - power);
      return 0;
    }
    if (nodeLevelMet) {
      const sim = tryCultivateNode(richSim, 'hero');
      if (sim.ok) return Math.max(0, displayPartyPower(sim.state) - power);
      return 0;
    }
    return 0;
  })();
  const nodePowerDelta = nodeLevelMet || meetsBreakLevel ? cultivatePowerDelta : nextLvPowerDelta;
  const nodePctHint = !nodesFull ? formatMainPct(cultivationNodeMainPct(heroProg.breakthroughTier)) : null;
  const showDaoScroll =
    progression.availableBranchPoints <= 0 &&
    (progression.act >= 3 || progression.chosenBranches.length > 0);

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
  const availableGachaPulls = player.currencies?.ticket ?? 0;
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

  const dojo = getIdleDojoView(player, now);
  const discountPillOffer = progression.features.caveMarket
    ? getCaveMarketStock(player).offers.find((o) => o.id === 'offer_plugin_destiny_pack_daily')
    : undefined;
  const showBand2MarketCallout =
    progression.features.caveMarket &&
    !progression.features.natalArtifact &&
    Boolean(discountPillOffer && discountPillOffer.remaining > 0);
  const latestAnecdote = dojo.recentAnecdotes.length > 0 ? dojo.recentAnecdotes[dojo.recentAnecdotes.length - 1] : null;
  const artifact = normalizeNatalArtifact(player.natalArtifact);
  const artifactForm = artifact ? NATAL_ARTIFACT_FORM_MAP.get(artifact.form ?? 'sword') : null;
  const artifactTemp = artifact ? resolveArtifactTemperament(normalizeAffinities(artifact.affinities)) : null;
  const treasureCount = totalTreasureCount(player);
  const karma = getKarmaView(player);
  const frontier = worldFrontier(player);
  const maxTeamTier = progression.cultivation.maxTier;

  const [breakthroughModal, setBreakthroughModal] = useState<{
    fromRealm: string;
    toRealm: string;
    powerBefore: number;
    powerAfter: number;
    note: string;
    unlocks?: readonly { name: string; tag: string }[];
    ctaLabel?: string;
  } | null>(null);
  const realmMapRef = useRef<HTMLElement | null>(null);

  const onBreakthrough = () => {
    const powerBefore = power;
    const fromRealm = realmName;
    const res = tryBreakthrough(player, 'hero');
    if (res.ok) {
      const withSec = checkOverLevelSecrets(res.state);
      const ms = grantCrossedMilestones(player, withSec);
      const toTier = getProgress(ms.state, 'hero').breakthroughTier;
      const toRealm = breakthroughLabel(toTier);
      const powerAfter = displayPartyPower(ms.state);
      const nextAct = getGameProgression(ms.state).act;
      const mergesAct3 = toTier === 1 && nextAct >= 3;
      if (mergesAct3) {
        onSuppressActCeremony?.(3);
      }
      setPlayer(ms.state);
      playSfx('win');
      setBreakthroughModal({
        fromRealm,
        toRealm,
        powerBefore,
        powerAfter,
        note: ms.note || res.message,
        unlocks: mergesAct3 ? ACT_CEREMONY_SPECS[3].unlocks : undefined,
        ctaLabel: mergesAct3 ? '收摄灵气 · 择道筑基 →' : undefined,
      });
      pushNotice(ms.note ? `${res.message} · ${ms.note}` : res.message);
      return;
    }
    playSfx('click');
    pushNotice(res.message);
  };

  const onCultivateNode = () => {
    const beforePow = power;
    const res = tryCultivateNode(player, 'hero');
    if (res.ok) {
      const afterPow = displayPartyPower(res.state);
      const gain = Math.max(0, afterPow - beforePow);
      setPlayer(res.state);
      playSfx('win');
      // 突破成功仅展示高光金色仪式横幅，不再叠弹黑底常规 Toast 造成双条冲突！
      triggerCeremonyBanner(
        `✦ 经脉贯通 · ${realmName} ${nextLayerLabel}`,
        gain > 0 ? `周天灵流灌体，全队战力跃升 +${formatPower(gain)}！` : res.message,
      );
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

  const onInfuseXiuwei = () => {
    const res = tryInfuseXiuweiToLevel(player, 'hero');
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
      const def = DAO_BRANCHES.find((b) => b.id === branchId);
      setPlayer(res.state);
      playSfx('win');
      triggerCeremonyBanner(
        `✦ 天道定契 · 【${def?.name ?? branchId}】启封`,
        def ? `${def.unlocksSummary} · ${def.primaryBonus}` : res.message,
      );
      return;
    }
    playSfx('click');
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
        sub: `当前体力 ${player.stamina}/100 · 可随时挑战第 ${frontier} 劫破劫飞升`,
        cta: '踏入秘境行 →',
        target: 'trials:expedition' as NoviceGuideTarget,
      };
    }
    return {
      eyebrow: '0 体力验构筑',
      title: `破劫飞升 · 第 ${frontier} 劫待渡`,
      sub: '不耗体力随时迎战，破劫永久抬升摸鱼道场与秘境产出倍率',
      cta: '前往破劫飞升 →',
      target: 'trials:ascension' as NoviceGuideTarget,
    };
  })();

  const curStep = guide.currentStep;
  const showFullDojoBanner = progression.tabs.workshop && dojo.active && dojo.readyHours >= dojo.capHours;
  const guidePointsToFirstTrib = Boolean(curStep && !curStep.ready && curStep.target === 'trials:ascension');
  const readyForFirstTribulation =
    heroProg.breakthroughTier === 0 &&
    heroProg.level >= 20 &&
    (player.chapterCleared ?? 0) === 0 &&
    progression.features.ascension &&
    !guidePointsToFirstTrib;

  return (
    <div className="mx-auto max-w-4xl space-y-5 py-0.5 pb-14 sm:space-y-6 sm:pb-16">
      {showFullDojoBanner ? (
        <div className="reveal-up flex items-center justify-between gap-2 rounded-xl border border-amber-400/55 bg-gradient-to-r from-amber-500/18 via-[#192018]/90 to-[#0e1a20]/90 px-3 py-2 text-xs shadow-[0_0_18px_rgba(245,158,11,0.2)]">
          <div className="min-w-0 flex-1 whitespace-nowrap overflow-hidden text-ellipsis text-amber-100">
            <strong className="font-display text-amber-200">✦ 灵脉满仓</strong>
            <span className="ml-1.5 font-mono text-[11px] text-amber-100/90">
              {dojo.readyHours}h · 丹×{dojo.pendingYield.expPills}
              {progression.features.expeditionTalents && dojo.pendingYield.daoSeals > 0
                ? ` 悟道印+${dojo.pendingYield.daoSeals}`
                : ` 灵石+${dojo.pendingYield.gold}`}
            </span>
          </div>
          <button
            type="button"
            onClick={onQuickCollectDojo}
            className="btn-gilt min-h-[36px] shrink-0 px-3 py-1 text-xs font-semibold"
          >
            一键收取
          </button>
        </div>
      ) : null}
      {/* ═══════════════════════════════════════════════════════════════════════
       * 一、周天修炼台（极简三行：经脉圆盘 + 核心状态 + 固定槽位操作；突破捷报独立成行不压卡片边框）
       * ═══════════════════════════════════════════════════════════════════════ */}
      {ceremonyBanner ? (
        <div
          role="status"
          className="reveal-up flex items-center justify-center gap-2 rounded-xl border border-amber-300/65 bg-gradient-to-r from-[#1f1608]/95 via-[#2a1d0b]/98 to-[#1f1608]/95 px-3.5 py-2 text-center text-[11px] leading-snug shadow-[0_6px_24px_rgba(245,158,11,0.32)] sm:text-xs"
        >
          <strong className="shrink-0 font-display text-amber-200">{ceremonyBanner.title}</strong>
          <span className="min-w-0 truncate text-stone-200">{ceremonyBanner.detail}</span>
        </div>
      ) : null}
      <section className="folio-frame reveal-up relative px-4 py-5 sm:px-6 sm:py-6">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6">
          <CultivationOrbitSvg
            realmName={realmName}
            nodes={nodes}
            unlockedNodes={unlockedNodes}
            overLevels={overLevels}
            canAdvance={canBreak || canCultivateNode}
            pulseFlash={Boolean(ceremonyBanner)}
            onClick={() => {
              if (canBreak) onBreakthrough();
              else if (canCultivateNode) onCultivateNode();
              else onOpenCharacter('hero', 'realm');
            }}
          />

          <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <h2 className="font-display text-xl font-bold tracking-[0.1em] text-amber-100 sm:text-2xl">
                  {atMaxRealm
                    ? `${realmName}极境`
                    : overLevels > 0 && nextRealmName && nodesFull
                      ? `${realmName}压境 · Lv.${heroProg.level}`
                      : meetsBreakLevel && nextRealmName
                        ? `破境在即 · 入${nextRealmName}`
                        : nodeLevelMet
                          ? `冲破 ${realmName} ${nextLayerLabel}`
                          : nodesFull && nextRealmName
                            ? `${realmName}十脉圆满`
                            : `${realmName}${nodes > 0 ? ` ${nodes} 重` : '初境'}`}
                </h2>
                {savedFoundationPct > 0 ? (
                  <span className="rounded border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-200/90">
                    底蕴 +{savedFoundationPct}%
                  </span>
                ) : null}
                {powerGainFlash && !ceremonyBanner ? (
                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                    战力 +{formatPower(powerGainFlash)}
                  </span>
                ) : null}
              </div>

              <p className="font-mono text-xs text-stone-300/90">
                {overLevels > 0 && nextRealmName && nodesFull ? (
                  <span className="text-amber-200/90">
                    破境保留 Lv.{heroProg.level} · 额外凝底蕴 +{pendingFoundationPct}%
                  </span>
                ) : meetsBreakLevel && nextRealmName ? (
                  <span className="text-amber-200/90">
                    破入{nextRealmName}保留当前等级
                    {nodePowerDelta > 0 ? ` · 战力 +${formatPower(nodePowerDelta)}` : ''}
                  </span>
                ) : nodeLevelMet ? (
                  <span>
                    <span className="text-amber-200/95">{nodePctHint}</span>
                    {nodePowerDelta > 0 ? (
                      <span className="ml-2 text-amber-200">战力 +{formatPower(nodePowerDelta)}</span>
                    ) : null}
                  </span>
                ) : !nodesFull ? (
                  <span>
                    <span className="text-stone-400">Lv.{nextNodeMinLv} 启 {nextLayerLabel}</span>
                    {nextLvPowerDelta > 0 ? (
                      <span className="ml-2.5 text-amber-200/90">{nextLvDeltaLabel} +{formatPower(nextLvPowerDelta)}</span>
                    ) : null}
                  </span>
                ) : nextRealmName ? (
                  <span>
                    <span className="text-stone-400">Lv.{minLv} 破入{nextRealmName}</span>
                    {nextLvPowerDelta > 0 ? (
                      <span className="ml-2.5 text-amber-200/90">{nextLvDeltaLabel} +{formatPower(nextLvPowerDelta)}</span>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-stone-400">
                    大罗无境 · 等级无限递增
                    {nextLvPowerDelta > 0 ? ` · ${nextLvDeltaLabel} +${formatPower(nextLvPowerDelta)}` : ''}
                  </span>
                )}
              </p>
            </div>

            {/* 稳定清晰操作栏：主境突破/吐纳固定首位 + 服丹显式标单次耗丹 + 化修为永不凭空消失（一键披挂独立成条不抢槽） */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 sm:justify-start">
              {(() => {
                const primaryKind:
                  | 'break'
                  | 'cultivate'
                  | 'tribulation'
                  | 'pill'
                  | 'infuse'
                  | 'wait_cultivate' = canBreak
                  ? 'break'
                  : canCultivateNode
                    ? 'cultivate'
                    : readyForFirstTribulation && !canBreak
                      ? 'tribulation'
                      : pillStep.ready
                        ? 'pill'
                        : canInfuseXiuwei
                          ? 'infuse'
                          : 'wait_cultivate';

                const pillNeed = Math.max(1, pillStep.pillsNeeded || 1);
                const pillCostTag = pillStep.ready
                  ? `(耗${pillNeed}丹 · 余${totalExpPills})`
                  : `(需${pillNeed}丹 · 余${totalExpPills})`;
                const renderPillControl = (isPrimary: boolean) =>
                  showBatchSelector ? (
                    <div className="inline-flex items-center overflow-hidden rounded-full border border-emerald-400/30 bg-white/[0.03]">
                      <button
                        type="button"
                        data-guide-id="guide-char-level"
                        disabled={!pillStep.ready}
                        onClick={onLevelUp}
                        className={
                          pillStep.ready
                            ? isPrimary
                              ? 'btn-gilt min-h-[38px] rounded-none border-0 px-4 py-1.5 text-xs font-semibold'
                              : 'btn-jade min-h-[38px] rounded-none border-0 px-3.5 py-1.5 text-xs font-medium'
                            : 'min-h-[38px] cursor-not-allowed px-3.5 py-1.5 text-xs text-stone-400'
                        }
                        title={pillStep.costLine}
                      >
                        服丹 +{pillStep.actualLevels} 级 {pillCostTag}
                      </button>
                      <div className="flex items-center border-l border-white/[0.1] px-1 text-[11px] font-mono">
                        {([1, 10, 'max'] as const).map((mode) => (
                          <button
                            key={String(mode)}
                            type="button"
                            onClick={() => setUpgradeMode(mode)}
                            className={`min-h-[36px] min-w-[34px] rounded px-2 py-1 transition ${
                              effectiveUpgradeMode === mode
                                ? 'bg-amber-400/20 font-semibold text-amber-200'
                                : 'text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            {mode === 'max' ? '满' : `×${mode}`}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-guide-id="guide-char-level"
                      disabled={!pillStep.ready}
                      onClick={onLevelUp}
                      className={
                        pillStep.ready
                          ? isPrimary
                            ? 'btn-gilt min-h-[38px] px-4 py-1.5 text-xs font-semibold'
                            : 'btn-jade min-h-[38px] px-3.5 py-1.5 text-xs font-medium'
                          : 'btn-subtle min-h-[38px] cursor-not-allowed px-3.5 py-1.5 text-xs text-stone-300 opacity-80'
                      }
                      title={pillStep.costLine}
                    >
                      {pillStep.ready
                        ? `服丹 +${pillStep.actualLevels} 级 ${pillCostTag}`
                        : `服丹 +1 级 ${pillCostTag}`}
                    </button>
                  );

                const primaryBtn =
                  primaryKind === 'break' && nextRealmName ? (
                    <button
                      type="button"
                      data-guide-id="guide-char-grow"
                      onClick={onBreakthrough}
                      className="btn-gilt min-h-[38px] px-4 py-1.5 text-xs font-semibold"
                      title={`破入${nextRealmName}需 ${breakCost} 修为（持有 ${xiuwei}）`}
                    >
                      ✦ 破入{nextRealmName} (耗{breakCost}修为)
                    </button>
                  ) : primaryKind === 'cultivate' ? (
                    <button
                      type="button"
                      data-guide-id="guide-char-grow"
                      onClick={onCultivateNode}
                      className="btn-gilt min-h-[38px] px-4 py-1.5 text-xs font-semibold"
                      title={`消耗 ${nextNodeCost} 修为点亮 ${realmName} ${nextLayerLabel}（${nodePctHint} · 持有 ${xiuwei}）`}
                    >
                      ✦ 周天吐纳 · 冲 {realmName} {nextLayerLabel} (耗{nextNodeCost}修为)
                    </button>
                  ) : primaryKind === 'tribulation' ? (
                    <button
                      type="button"
                      onClick={() => {
                        playSfx('click');
                        onNavigate('trials:ascension');
                      }}
                      className="btn-seal min-h-[38px] px-4 py-1.5 text-xs font-semibold"
                    >
                      ✦ 渡第一劫 · 问心 →
                    </button>
                  ) : primaryKind === 'pill' ? (
                    renderPillControl(true)
                  ) : primaryKind === 'infuse' ? (
                    <button
                      type="button"
                      onClick={onInfuseXiuwei}
                      className="btn-gilt min-h-[38px] px-4 py-1.5 text-xs font-semibold"
                      title={`以盈余修为凝气淬体升 1 级（持有 ${xiuwei} 修为）`}
                    >
                      ✦ 化修为淬体 +1 级 (耗{infuseCost}修为)
                    </button>
                  ) : !nodesFull ? (
                    <button
                      type="button"
                      data-guide-id="guide-char-grow"
                      disabled
                      className="btn-subtle min-h-[38px] px-3.5 py-1.5 text-xs text-stone-300 opacity-80"
                    >
                      {nodeLevelMet
                        ? `周天吐纳 · 差 ${Math.max(0, nextNodeCost - xiuwei)} 修为`
                        : `周天吐纳 · 待 Lv.${nextNodeMinLv} 启 ${nextLayerLabel}`}
                    </button>
                  ) : nextRealmName ? (
                    <button
                      type="button"
                      data-guide-id="guide-char-grow"
                      disabled
                      className="btn-subtle min-h-[38px] cursor-not-allowed px-3.5 py-1.5 text-xs text-stone-200"
                    >
                      {meetsBreakLevel
                        ? `破入${nextRealmName}（修为 ${xiuwei}/${breakCost} · 缺 ${Math.max(0, breakCost - xiuwei)}）`
                        : `破入${nextRealmName} · 待 Lv.${minLv}`}
                    </button>
                  ) : null;

                // 境界破境待修为引导钮：哪怕当前持有培元丹使主钮切为「服丹」，主庭仍常驻禁用态「破入筑基（修为 X/Y · 缺 Z）」绝不蒸发！
                const showBreakShortfallBtn =
                  meetsBreakLevel && !canBreak && Boolean(nextRealmName) && primaryKind !== 'wait_cultivate';
                // 0 丹时仍保持禁用透明可见「服丹 +1 级 (需X丹 · 余0)」，绝不凭空消失！
                const showSecondaryPill = primaryKind !== 'pill';
                // 化修为独立稳定展示（含 Lv.38~39 十脉圆满冲 Lv.40 筑基）：修为够可直接点，不足亦透明标明差几修为！
                const infuseShort = Math.max(0, infuseCost - xiuwei);
                const showSecondaryInfuse =
                  primaryKind !== 'infuse' &&
                  !canBreak &&
                  !canCultivateNode &&
                  !meetsBreakLevel &&
                  !atMaxRealm &&
                  (canInfuseXiuwei || (!nodeLevelMet && infuseShort > 0 && infuseShort <= infuseCost));

                return (
                  <>
                    {primaryBtn}
                    {showBreakShortfallBtn && nextRealmName ? (
                      <button
                        type="button"
                        data-guide-id="guide-char-grow"
                        disabled
                        className="btn-subtle min-h-[38px] cursor-not-allowed border-amber-400/30 bg-amber-500/[0.06] px-3.5 py-1.5 text-xs text-amber-100"
                        title={`已达破入${nextRealmName}等级，积攒至 ${breakCost} 修为即可一键破境`}
                      >
                        破入{nextRealmName}（修为 {xiuwei}/{breakCost} · 缺 {Math.max(0, breakCost - xiuwei)}）
                      </button>
                    ) : null}
                    {showSecondaryPill ? renderPillControl(false) : null}
                    {showSecondaryInfuse ? (
                      <button
                        type="button"
                        disabled={!canInfuseXiuwei}
                        onClick={onInfuseXiuwei}
                        className={
                          canInfuseXiuwei
                            ? 'btn-subtle min-h-[38px] px-3.5 py-1.5 text-xs text-amber-200/95'
                            : 'btn-subtle min-h-[38px] cursor-not-allowed px-3.5 py-1.5 text-xs text-stone-300'
                        }
                        title={`以修为凝气淬体升 1 级（需 ${infuseCost} 修为，当前持有 ${xiuwei}）`}
                      >
                        {canInfuseXiuwei
                          ? `化修为 +1 级 (耗${infuseCost}修为)`
                          : `化修为 +1 级 (差${infuseShort}修为)`}
                      </button>
                    ) : null}
                    {primaryKind !== 'tribulation' && readyForFirstTribulation ? (
                      <button
                        type="button"
                        onClick={() => {
                          playSfx('click');
                          onNavigate('trials:ascension');
                        }}
                        className="btn-subtle min-h-[38px] px-3.5 py-1.5 text-xs text-amber-200"
                      >
                        渡第一劫 · 问心 →
                      </button>
                    ) : null}
                  </>
                );
              })()}
            </div>
            {autoEquipCount > 0 && autoEquipDelta > 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1 sm:justify-start">
                <button
                  type="button"
                  onClick={onQuickAutoEquip}
                  className="btn-jade btn-jade--gold min-h-[36px] px-3.5 py-1 text-xs"
                >
                  ✦ 一键全队披挂 {autoEquipCount} 件 (+{formatPower(autoEquipDelta)})
                </button>
              </div>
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
                大道道果 ×{progression.availableBranchPoints} · 请择定下一条主修路线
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
                className="btn-seal min-h-[38px] shrink-0 px-5 py-2 text-xs sm:text-sm"
              >
                收下机缘礼赏 →
              </button>
            ) : curStep.target === 'home' ? (
              <p className="shrink-0 text-[11px] text-amber-200/75 sm:text-right">
                在上方修炼台操作即可达成
              </p>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  onNavigate(curStep.target);
                }}
                className="btn-seal min-h-[38px] shrink-0 px-5 py-2 text-xs sm:text-sm"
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

      {/* Band 2 炼气 4 重初阶坊市货栈轻量揭幕引导条：未购每日 82 折丹匣时显 1 键直达，买完即自动隐退零常驻膨胀 */}
      {showBand2MarketCallout && discountPillOffer ? (
        <div
          data-callout="band2-market-deal"
          className="reveal-up flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/45 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded border border-amber-300/60 bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                82折特惠
              </span>
              <strong className="font-display text-amber-100">初阶坊市货栈已启封</strong>
            </div>
            <p className="text-[11px] text-stone-300">
              今日限购「{discountPillOffer.title}」仅 {discountPillOffer.goldCost} 灵石，省石囤丹冲筑基！
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              playSfx('click');
              onNavigate('workshop:market');
            }}
            className="btn-gilt min-h-[38px] shrink-0 px-3.5 py-1.5 text-xs font-semibold"
          >
            直达坊市货栈 →
          </button>
        </div>
      ) : null}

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

      {/* 洞府灵脉回流快捷条：蓄满 ≥15 分钟（或已产丹/悟道印）才浮出，告别 +1灵石/+1修为 抠搜感！ */}
      {progression.features.idleDojo &&
      dojo.active &&
      dojo.canCollect &&
      (dojo.readyMinutes >= 15 || dojo.pendingYield.expPills > 0 || dojo.pendingYield.daoSeals > 0) &&
      !showFullDojoBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-400/55 bg-white/[0.025] px-3.5 py-2 text-xs">
          <span className="text-stone-300">
            灵脉已蓄{' '}
            <b className="font-mono text-amber-200">
              {dojo.readyMinutes >= 60
                ? `${Math.floor(dojo.readyMinutes / 60)}小时${dojo.readyMinutes % 60 > 0 ? `${dojo.readyMinutes % 60}分` : ''}`
                : `${dojo.readyMinutes}分钟`}
            </b>
            <span className="ml-2 font-mono text-[11px] text-stone-400">
              灵石 +{dojo.pendingYield.gold} · 修为 +{dojo.pendingYield.xiuwei}
              {dojo.pendingYield.daoSeals > 0 ? ` · 印 +${dojo.pendingYield.daoSeals}` : ''}
            </span>
          </span>
          <button
            type="button"
            onClick={onQuickCollectDojo}
            className="btn-jade btn-jade--gold min-h-[36px] shrink-0 px-3 py-1 text-[11px]"
          >
            一键收取
          </button>
        </div>
      ) : null}

      {/* 近日奇闻手记（水墨朱印手记条：增强职场修仙情绪触点） */}
      {latestAnecdote ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-400/20 bg-gradient-to-r from-amber-500/[0.06] via-white/[0.02] to-transparent px-3.5 py-2.5 text-xs leading-relaxed text-stone-200/90">
          <span className="vermilion-seal mt-0.5 h-5 w-5 shrink-0 rounded text-[10px]" aria-hidden="true">记</span>
          <p className="min-w-0 flex-1">
            <span className="mr-1.5 font-mono text-[10px] tracking-wider text-amber-300/85">近日手记</span>
            {latestAnecdote.replace(/\s*[（(]修为\s*\+[^）)]*[）)]\s*$/, '')}
          </p>
        </div>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════════
       * 三、极简底栏（九宫阵盘 / 境界脉络折叠抽屉 / 已解锁的天道长卷·秘闻·本命法宝）
       * ═══════════════════════════════════════════════════════════════════════ */}
      <footer className="flex flex-wrap items-center justify-start gap-2 border-t border-white/[0.06] pt-3 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenFormation}
            className="btn-subtle min-h-[36px] px-3 py-1 text-[11px]"
          >
            九宫阵盘 ({deployedIds.length}人) ›
          </button>
          {progression.features.gacha &&
          availableGachaPulls >= 1 &&
          !(curStep && !curStep.ready && curStep.target === 'gacha') ? (
            <button
              type="button"
              onClick={() => onNavigate('gacha')}
              className="btn-jade btn-jade--gold min-h-[36px] px-3 py-1 text-[11px]"
            >
              ✦ 寻访道友 · 帖×{availableGachaPulls} ›
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              const nextOpen = !realmMapOpen;
              setRealmMapOpen(nextOpen);
              setScrollOpen(false);
              setSecretsOpen(false);
              if (nextOpen) {
                window.setTimeout(() => {
                  realmMapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 60);
              }
            }}
            className="btn-subtle min-h-[36px] px-3 py-1 text-[11px]"
          >
            境界脉络 {realmMapOpen ? '▴' : '▾'}
          </button>
          {showDaoScroll ? (
            <button
              type="button"
              onClick={() => {
                setScrollOpen((v) => !v);
                setRealmMapOpen(false);
                setSecretsOpen(false);
              }}
              className="btn-subtle px-2.5 py-1 text-[11px]"
            >
              天道长卷 ({progression.chosenBranches.length}/4) {scrollOpen ? '▴' : '▾'}
            </button>
          ) : null}
          {progression.discoveredSecrets.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSecretsOpen((v) => !v);
                setRealmMapOpen(false);
                setScrollOpen(false);
              }}
              className="btn-subtle px-2.5 py-1 text-[11px]"
            >
              天机秘闻 ({progression.discoveredSecrets.length}/{SECRET_DISCOVERIES.length}) {secretsOpen ? '▴' : '▾'}
            </button>
          ) : null}
          {progression.foundation.maxChainDepth > 3 ? (
            <span className="meta-pill meta-pill--gold">天品 4段破限</span>
          ) : progression.foundation.hasOverclockSeal ? (
            <span className="meta-pill">地品超频印</span>
          ) : null}
        </div>

        {progression.features.natalArtifact &&
        !(curStep && !curStep.ready && curStep.target === 'workshop:artifact' && !artifact) ? (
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

      {realmMapOpen ? (
        <section ref={realmMapRef} className="xuan-scroll-panel reveal-up space-y-3 rounded-xl p-4 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              <strong className="block whitespace-nowrap font-display text-sm text-amber-100">仙途境界脉络</strong>
              {progression.nextRealmUnlock ? (
                <p className="text-[11px] leading-snug text-stone-400">
                  下阶：<span className="text-stone-200">{progression.nextRealmUnlock.requirementLabel}</span> → {progression.nextRealmUnlock.unlockSummary}
                </p>
              ) : null}
            </div>
            <button type="button" onClick={() => setRealmMapOpen(false)} className="min-h-[32px] shrink-0 whitespace-nowrap px-1.5 text-stone-400 hover:text-stone-200">
              收起 ×
            </button>
          </div>

          <div className="pt-1">
            <div className="relative grid grid-cols-4 gap-x-1 gap-y-3 sm:grid-cols-7">
              <div
                className="pointer-events-none absolute left-[7%] right-[7%] top-[13px] hidden h-px bg-white/[0.1] sm:block"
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
                              ? 'text-stone-200 group-hover:text-amber-100'
                              : 'text-stone-300 group-hover:text-stone-100'
                      }`}
                    >
                      {m.label}
                    </span>
                    <span className="font-mono text-[10px] leading-none text-stone-400">
                      {passed ? '已越' : current ? `${progression.cultivation.maxNodes}/10` : `≥Lv.${m.minLevel}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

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
                      {m.tier === 0 ? '起点境界 · Lv.40 可破筑基' : `入境门槛 Lv.${m.minLevel} · 压境不设上限`}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-300/90">{m.unlockDetail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedTier(null)}
                  className="shrink-0 whitespace-nowrap text-[11px] text-stone-500 hover:text-stone-200"
                >
                  收起 ×
                </button>
              </div>
            );
          })() : null}
        </section>
      ) : null}

      {scrollOpen ? (
        <section className="xuan-scroll-panel reveal-up space-y-3 rounded-xl p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <strong className="font-display text-sm text-amber-100">天道破境长卷 · 四枝与十重道基</strong>
            <button type="button" onClick={() => setScrollOpen(false)} className="shrink-0 whitespace-nowrap text-stone-400 hover:text-stone-200">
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
              const gate = ascensionOrderRealmGate(player, t.order);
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
                      pushNotice('升至 Lv.10 冲破【炼气 4 重】（或再探 1 趟秘境）后开启破劫飞升。');
                    }
                  }}
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] transition ${
                    g === 'heaven'
                      ? 'border-amber-300/70 bg-amber-500/20 text-amber-100'
                      : g === 'earth'
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                        : cleared
                          ? 'border-white/15 bg-white/[0.06] text-stone-200'
                          : 'border-white/12 bg-black/20 text-stone-300'
                  }`}
                >
                  {gate.scrollLabel}
                  {g ? `·${gradeLabelForOrder(t.order, g).slice(0, 2)}` : cleared ? '·✓' : ''}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {secretsOpen && progression.discoveredSecrets.length > 0 ? (
        <section className="xuan-scroll-panel reveal-up space-y-2.5 rounded-xl p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <strong className="font-display text-sm text-amber-100">✦ 天机秘闻录（无指引自悟隐秘）</strong>
            <button type="button" onClick={() => setSecretsOpen(false)} className="shrink-0 whitespace-nowrap text-stone-400 hover:text-stone-200">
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

      {breakthroughModal ? (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/84 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="大境破境仪式"
          onClick={() => setBreakthroughModal(null)}
        >
          <section
            style={{ maxWidth: '26rem' }}
            onClick={(e) => e.stopPropagation()}
            className="reveal-up w-full space-y-4 rounded-2xl border border-amber-300/60 bg-gradient-to-b from-amber-500/20 via-[#101c22]/98 to-[#091217]/98 p-6 text-center shadow-[0_0_64px_rgba(245,158,11,0.34)]"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-300/80 bg-amber-500/20 font-display text-2xl font-bold text-amber-100 shadow-[0_0_28px_rgba(245,158,11,0.45)]">
              破
            </div>
            <p className="font-mono text-[11px] tracking-[0.26em] text-amber-300">✦ 大境功成 · 脱胎换骨 ✦</p>
            <h3 className="font-display text-2xl font-bold tracking-[0.14em] text-amber-100">
              {breakthroughModal.fromRealm} → {breakthroughModal.toRealm}
            </h3>
            <div className="rounded-xl border border-amber-400/30 bg-black/30 px-4 py-3">
              <div className="text-[11px] text-stone-400">全队仙道战力跃升</div>
              <div className="mt-1 flex items-center justify-center gap-2 font-mono text-base font-bold text-amber-200">
                <span className="text-stone-400">{formatPower(breakthroughModal.powerBefore)}</span>
                <span className="text-amber-400">→</span>
                <span className="text-lg text-amber-100">{formatPower(breakthroughModal.powerAfter)}</span>
                {breakthroughModal.powerAfter > breakthroughModal.powerBefore ? (
                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-xs text-amber-200">
                    +{formatPower(breakthroughModal.powerAfter - breakthroughModal.powerBefore)}
                  </span>
                ) : null}
              </div>
            </div>
            <p className="text-xs leading-relaxed text-stone-300/90">{breakthroughModal.note}</p>
            {breakthroughModal.unlocks && breakthroughModal.unlocks.length > 0 ? (
              <div className="space-y-1.5 rounded-xl border border-amber-400/25 bg-black/35 px-3.5 py-2.5 text-left">
                <div className="font-mono text-[10px] tracking-[0.2em] text-amber-300/90">
                  ✦ {breakthroughModal.toRealm}新启 · 大道初分
                </div>
                {breakthroughModal.unlocks.map((u) => (
                  <div key={u.name} className="flex flex-col gap-0.5 border-t border-white/[0.06] pt-1.5 first:border-t-0 first:pt-0">
                    <strong className="font-display text-xs text-amber-100">{u.name}</strong>
                    <span className="text-[11px] leading-snug text-stone-300/90">{u.tag}</span>
                  </div>
                ))}
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setBreakthroughModal(null)}
              className="btn-gilt min-h-[42px] w-full text-sm font-semibold"
            >
              {breakthroughModal.ctaLabel ?? '收摄灵气 · 继赴仙途 →'}
            </button>
          </section>
        </div>
      ) : null}
    </div>
  );
}
