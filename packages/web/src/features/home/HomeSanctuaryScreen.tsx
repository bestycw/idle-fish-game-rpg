import {
  CULTIVATION_NODES_PER_TIER,
  DAO_BRANCHES,
  NATAL_ARTIFACT_FORM_MAP,
  SECRET_DISCOVERIES,
  autoEquipBest,
  breakthroughCost,
  breakthroughLabel,
  chooseDaoBranch,
  claimNoviceGuideStep,
  collectIdleDojo,
  cultivationNodeCost,
  deployedPartyPower,
  getGameProgression,
  getIdleDojoView,
  getKarmaView,
  getNoviceGuideView,
  getProgress,
  getRealmGrade,
  gradeLabelForOrder,
  isMaxRealm,
  levelCapForTier,
  levelUpWithExpPills,
  nextBreakthroughLabel,
  normalizeAffinities,
  normalizeFormation,
  normalizeNatalArtifact,
  previewCultivationStep,
  previewPillLevelUp,
  resolveArtifactTemperament,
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
  { order: 1, name: '一重·问心' },
  { order: 2, name: '二重·破障' },
  { order: 3, name: '三重·试锋' },
  { order: 4, name: '四重·金丹' },
  { order: 5, name: '五重·元婴' },
  { order: 6, name: '六重·化神' },
  { order: 7, name: '七重·炼虚' },
  { order: 8, name: '八重·合体' },
  { order: 9, name: '九重·大乘' },
  { order: 10, name: '十重·飞升' },
];

interface RealmJourneyMilestone {
  tier: number;
  label: string;
  levelCap: number;
  unlockTitle: string;
  unlockDetail: string;
  echo: string;
}

const REALM_JOURNEY_MILESTONES: readonly RealmJourneyMilestone[] = [
  {
    tier: 0,
    label: '炼气',
    levelCap: 20,
    unlockTitle: '洞府初开 · 法宝定锚',
    unlockDetail: '炼气 3 层启洞府灵脉、装备强化与核心寻访；炼气 6 层（或 Lv.5）启本命法宝、坊市货栈、秘境灵枢与破劫飞升。',
    echo: '初引灵气入体，工位方寸之间已悄然生变。',
  },
  {
    tier: 1,
    label: '筑基',
    levelCap: 24,
    unlockTitle: '定向锻造 · 修炼塔 · 中段秘境',
    unlockDetail: '解锁装备定向锻造、修炼塔、带薪摸鱼连押加码，以及「油火丹窟」「落鸦绝壁」两卷秘境。',
    echo: '筑就道基，杂务纷扰已难乱你分毫心神。',
  },
  {
    tier: 2,
    label: '开光',
    levelCap: 28,
    unlockTitle: '词缀洗练 · 雷纹渡劫 · 古陵幻界',
    unlockDetail: '解锁词缀洗练、秘境流派祈愿、天劫 1~3 纹雷劫补证，以及「血煞古陵」「镜花幻界」。',
    echo: '灵目初开，利害局势一眼洞穿。',
  },
  {
    tier: 3,
    label: '辟谷',
    levelCap: 32,
    unlockTitle: '摸鱼灵脉 24 时辰扩容',
    unlockDetail: '洞府摸鱼道场离线蓄满上限由 12 时辰扩至 24 时辰，整日离线收益颗粒归仓。',
    echo: '不再为琐碎内耗牵绊，行止皆由己定。',
  },
  {
    tier: 4,
    label: '金丹',
    levelCap: 36,
    unlockTitle: '坊市双奇珍 · 大培元丹产线',
    unlockDetail: '云游坊市每日必刷双奇珍黑货，洞府与高阶秘境稳定产出大培元丹助全队冲级。',
    echo: '一粒金丹吞入腹，尘世与仙途皆得从容。',
  },
  {
    tier: 5,
    label: '元婴',
    levelCap: 40,
    unlockTitle: '元婴出窍 · 身外化身云游',
    unlockDetail: '已通秘境可遣元婴携闲置名宿法相 10 体力秒结巡游，偶获秘宝残韵乃至逆徒叛逃奇遇。',
    echo: '身在工位稳如松，元婴早已神游万里山海。',
  },
  {
    tier: 6,
    label: '化神',
    levelCap: 46,
    unlockTitle: '万法归墟 · 八层深渊',
    unlockDetail: '彻底踏足八层深渊「万法归墟」，四法炼魔与天品无暇道基共振终局。',
    echo: '神念所至皆为道场，万物法则尽收掌中。',
  },
];

function CultivationOrbitSvg({
  realmName,
  nodes,
  canAdvance,
  onClick,
}: {
  realmName: string;
  nodes: number;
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
            <stop offset="0%" stopColor={full ? 'rgba(245,196,104,0.28)' : 'rgba(226,182,104,0.18)'} />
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
          stroke={canAdvance ? 'rgba(245,196,104,0.7)' : 'rgba(214,178,114,0.28)'}
          strokeWidth="1.2"
          className="transition group-hover:stroke-amber-300/80"
        />
        {Array.from({ length: CULTIVATION_NODES_PER_TIER }, (_, i) => {
          const angle = (i / CULTIVATION_NODES_PER_TIER) * Math.PI * 2 - Math.PI / 2;
          const cx = 55 + Math.cos(angle) * r;
          const cy = 55 + Math.sin(angle) * r;
          const lit = i < nodes;
          const next = i === nodes && canAdvance;
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={lit ? 3.5 : next ? 3.2 : 2.1}
              fill={lit ? '#fbbf24' : next ? '#fde68a' : 'rgba(255,255,255,0.16)'}
              stroke={lit || next ? 'rgba(254,243,199,0.7)' : 'none'}
              strokeWidth={lit || next ? '0.8' : '0'}
            />
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <strong className="font-display text-lg font-bold tracking-[0.12em] text-amber-100 sm:text-xl">
          {realmName}
        </strong>
        <span className="mt-0.5 font-mono text-[10px] text-amber-300/85">
          {full ? '十脉圆满' : `${nodes}/${CULTIVATION_NODES_PER_TIER} 层`}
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
  const [powerGainFlash, setPowerGainFlash] = useState<number | null>(null);
  const prevPowerRef = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const progression = getGameProgression(player);
  const guide = getNoviceGuideView(player);
  const heroProg = getProgress(player, 'hero');
  const realmName = breakthroughLabel(heroProg.breakthroughTier);
  const nextRealmName = nextBreakthroughLabel(heroProg.breakthroughTier);
  const levelCap = levelCapForTier(heroProg.breakthroughTier);
  const nextLevelCap = nextRealmName ? levelCapForTier(heroProg.breakthroughTier + 1) : levelCap;
  const nodes = heroProg.cultivationNodes ?? 0;
  const nodesFull = nodes >= CULTIVATION_NODES_PER_TIER;
  const atMaxRealm = nodesFull && isMaxRealm(heroProg.breakthroughTier);
  const xiuwei = player.currencies?.xiuwei ?? 0;
  const cultCost = atMaxRealm
    ? 0
    : nodesFull
      ? breakthroughCost(heroProg.breakthroughTier)
      : cultivationNodeCost(heroProg.breakthroughTier, nodes);
  const canCultOrBreak = !atMaxRealm && xiuwei >= cultCost;
  const stepPreview = previewCultivationStep(player, 'hero');
  const statDeltas = stepPreview.stats
    .map((s) => ({ label: s.label, delta: s.after - s.before }))
    .filter((d) => d.delta > 0);
  const pill1 = previewPillLevelUp(player, 'hero', 1);
  const power = deployedPartyPower(player);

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
  const autoEquipDelta = autoEquipCount > 0 ? Math.max(0, deployedPartyPower(autoEquipState) - power) : 0;
  const onQuickAutoEquip = () => {
    if (autoEquipCount <= 0) return;
    setPlayer(autoEquipState);
    playSfx('win');
    pushNotice(`✦ 已为全队一键披挂 ${autoEquipCount} 件灵器，战力 +${autoEquipDelta}！`);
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

  const onCultivateOrBreak = () => {
    const res = nodesFull ? tryBreakthrough(player, 'hero') : tryCultivateNode(player, 'hero');
    if (res.ok) {
      setPlayer(res.state);
      playSfx(nodesFull ? 'win' : 'coin');
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const onLevelUp = () => {
    const res = levelUpWithExpPills(player, 'hero', 1);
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
      sub: '不耗体力随时迎战，破劫永久抬升摸鱼台与秘境产出倍率',
      cta: '前往破劫飞升 →',
      target: 'trials:ascension' as NoviceGuideTarget,
    };
  })();

  const curStep = guide.currentStep;

  return (
    <div className="mx-auto max-w-4xl space-y-5 py-0.5 sm:space-y-6">
      {/* ═══════════════════════════════════════════════════════════════════════
       * 一、周天修炼台（不复读顶栏姓名与等级，直给本步修炼收益与实时破境手感）
       * ═══════════════════════════════════════════════════════════════════════ */}
      <section className="folio-frame reveal-up px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6">
          <CultivationOrbitSvg
            realmName={realmName}
            nodes={nodes}
            canAdvance={canCultOrBreak}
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
                    ? '已登极境'
                    : nodesFull && nextRealmName
                      ? `十脉已满 · 可破入${nextRealmName}`
                      : `周天第 ${nodes + 1}/${CULTIVATION_NODES_PER_TIER} 层`}
                </span>
                {powerGainFlash ? (
                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                    战力 +{powerGainFlash}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={onOpenFormation}
                className="text-[11px] text-stone-400 transition hover:text-amber-200"
              >
                出战 {deployedIds.length} 人 · 九宫阵盘 ›
              </button>
            </div>

            <div>
              <h2 className="font-display text-xl font-bold tracking-[0.1em] text-amber-100 sm:text-2xl">
                {atMaxRealm
                  ? `${realmName}大圆满`
                  : nodesFull && nextRealmName
                    ? `破境 · 踏入${nextRealmName}`
                    : `周天吐纳 · ${realmName}${nodes + 1}层`}
              </h2>
              <p className="mt-1 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 font-mono text-xs text-stone-300/90 sm:justify-start">
                {nodesFull && nextRealmName ? (
                  <span className="text-amber-200/90">等级上限 {levelCap} → {nextLevelCap}</span>
                ) : null}
                {statDeltas.length > 0 ? (
                  statDeltas.map((d) => (
                    <span key={d.label}>
                      <span className="font-sans text-stone-400">{d.label}</span>{' '}
                      <b className="text-stone-100">+{d.delta}</b>
                    </span>
                  ))
                ) : (
                  <span className="font-sans italic text-stone-400">「{echoQuote}」</span>
                )}
              </p>
            </div>

            {/* 核心个人修炼操作：极简两键（有更好装备才浮出一键披挂） */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 sm:justify-start">
              {!atMaxRealm ? (
                <button
                  type="button"
                  data-guide-id="guide-char-grow"
                  disabled={!canCultOrBreak}
                  onClick={onCultivateOrBreak}
                  className={
                    canCultOrBreak
                      ? 'btn-jade btn-jade--gold px-4 py-1.5 text-xs'
                      : 'btn-subtle px-4 py-1.5 text-xs'
                  }
                >
                  {nodesFull && nextRealmName
                    ? `破入${nextRealmName} (${cultCost}修为)`
                    : `吐纳修炼 (${cultCost}修为)`}
                </button>
              ) : null}
              <button
                type="button"
                data-guide-id="guide-char-level"
                disabled={!pill1.ready}
                onClick={onLevelUp}
                className={
                  pill1.ready
                    ? 'btn-jade px-3.5 py-1.5 text-xs'
                    : 'btn-subtle px-3.5 py-1.5 text-xs'
                }
                title={pill1.costLine}
              >
                ↑ 升 1 级
              </button>
              {autoEquipCount > 0 && autoEquipDelta > 0 ? (
                <button
                  type="button"
                  onClick={onQuickAutoEquip}
                  className="btn-gilt px-3.5 py-1.5 text-xs"
                >
                  一键披挂 (+{autoEquipDelta}战力)
                </button>
              ) : null}
            </div>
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
            ) : (
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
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

      {/* 洞府灵脉仅在「确有可收时辰」时露出一行极轻快捷收，绝不与洞府重复铺大块！ */}
      {progression.features.idleDojo && dojo.active && dojo.readyHours > 0 ? (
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
          <strong className="font-display text-sm text-stone-100">仙途境界脉络</strong>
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

        {/* 水平连贯境界灵脉线（去方块去问号 · 点任意境看解封与人间回响） */}
        <div className="no-scrollbar relative overflow-x-auto pb-1 sm:overflow-visible">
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
                          ? '下阶'
                          : `Lv.${m.levelCap}`}
                  </span>
                </button>
              );
            })}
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
                  <span className="font-mono text-[10px] text-stone-400">等级上限 Lv.{m.levelCap}</span>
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
                      pushNotice('修炼至【炼气 6 层】（或升至 Lv.5 / 再探 1 趟秘境）后开启破劫飞升。');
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
