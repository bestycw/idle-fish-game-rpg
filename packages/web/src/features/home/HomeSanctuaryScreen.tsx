import {
  CULTIVATION_NODES_PER_TIER,
  DAO_BRANCHES,
  NATAL_ARTIFACT_FORM_MAP,
  SECRET_DISCOVERIES,
  autoEquipBest,
  breakthroughCost,
  breakthroughLabel,
  cashOutMoyuGamble,
  chooseDaoBranch,
  claimNoviceGuideStep,
  collectIdleDojo,
  cultivationNodeCost,
  deployedPartyPower,
  getGameProgression,
  getIdleDojoView,
  getKarmaView,
  getMountedSoulAspect,
  getNoviceGuideView,
  getProgress,
  getRealmGrade,
  gradeLabelForOrder,
  levelCapForTier,
  levelUpWithExpPills,
  normalizeAffinities,
  normalizeFormation,
  normalizeNatalArtifact,
  partnerOverview,
  previewPillLevelUp,
  pushMoyuGamble,
  quickIdleDojo,
  resolveArtifactTemperament,
  startIdleDojo,
  totalTreasureCount,
  tryBreakthrough,
  tryCultivateNode,
  worldFrontier,
  type DaoBranchId,
  type NoviceGuideTarget,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { InfoTip } from '@/components/game/InfoTip';
import { InkPortrait, NatalArtifactArt } from '@/components/game/InkArt';
import { playSfx } from '@/lib/sfx';
import { rarityNameTone } from '@/lib/tones';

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

function CultivationOrbitSvg({
  realmName,
  nodes,
  canAdvance,
}: {
  realmName: string;
  nodes: number;
  canAdvance: boolean;
}) {
  const r = 42;
  return (
    <div className="relative flex h-28 w-28 shrink-0 items-center justify-center sm:h-32 sm:w-32">
      <svg viewBox="0 0 110 110" className="h-full w-full" aria-hidden="true">
        <defs>
          <radialGradient id="sanctuary-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(226,182,104,0.2)" />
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
          fill="rgba(9,18,22,0.72)"
          stroke={canAdvance ? 'rgba(245,196,104,0.65)' : 'rgba(214,178,114,0.28)'}
          strokeWidth="1.2"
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
        <span className="mt-0.5 font-mono text-[10px] text-amber-300/80">
          {nodes}/{CULTIVATION_NODES_PER_TIER} 层
        </span>
      </div>
    </div>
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
  const [powerGainFlash, setPowerGainFlash] = useState<number | null>(null);
  const prevPowerRef = useRef<number | null>(null);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const progression = getGameProgression(player);
  const guide = getNoviceGuideView(player);
  const heroProg = getProgress(player, 'hero');
  const heroName = player.narrative?.heroName?.trim() || '云行者';
  const realmName = breakthroughLabel(heroProg.breakthroughTier);
  const levelCap = levelCapForTier(heroProg.breakthroughTier);
  const nodes = heroProg.cultivationNodes ?? 0;
  const nodesFull = nodes >= CULTIVATION_NODES_PER_TIER;
  const xiuwei = player.currencies?.xiuwei ?? 0;
  const cultCost = nodesFull
    ? breakthroughCost(heroProg.breakthroughTier)
    : cultivationNodeCost(heroProg.breakthroughTier, nodes);
  const canCultOrBreak = xiuwei >= cultCost;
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

  // 检测背包是否有更强装备可一键换装，直接把「打宝→变强」的爽感呈现在主庭！
  let autoEquipState = player;
  let autoEquipCount = 0;
  for (const uid of Object.keys(normalizeFormation(player.formation))) {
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
    pushNotice(`✦ 已为全队一键换装 ${autoEquipCount} 件灵器，战力 +${autoEquipDelta}！`);
  };
  const clearedIdx = Math.min(MORTAL_ECHO_BY_CLEARED.length - 1, Math.max(0, player.chapterCleared ?? 0));
  const echoQuote = MORTAL_ECHO_BY_CLEARED[clearedIdx];

  const dojo = getIdleDojoView(player, now);
  const artifact = normalizeNatalArtifact(player.natalArtifact);
  const artifactForm = artifact ? NATAL_ARTIFACT_FORM_MAP.get(artifact.form ?? 'sword') : null;
  const artifactTemp = artifact ? resolveArtifactTemperament(normalizeAffinities(artifact.affinities)) : null;
  const treasureCount = totalTreasureCount(player);
  const karma = getKarmaView(player);
  const frontier = worldFrontier(player);

  const squad = Object.keys(normalizeFormation(player.formation))
    .map((id) => partnerOverview(player, id))
    .filter((row): row is NonNullable<typeof row> => Boolean(row?.owned));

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

  const onDojoCollect = () => {
    if (!dojo.active) {
      setPlayer((p) => startIdleDojo(p, Date.now()));
      playSfx('coin');
      pushNotice('双界灵脉已接通，摸鱼期间将持续累积灵石、修为与悟道印！');
      return;
    }
    const res = collectIdleDojo(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const gambleStreak = progression.features.moyuGamble ? (player.idleDojo?.gambleStreak ?? 0) : 0;

  const onDojoQuick = () => {
    const res = progression.features.moyuGamble
      ? pushMoyuGamble(player, Date.now())
      : quickIdleDojo(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      playSfx('bust' in res && res.bust ? 'crit' : 'win');
    }
    pushNotice(res.message);
  };

  const onDojoCashOut = () => {
    const res = cashOutMoyuGamble(player, Date.now());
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

  // 动态决定中后期（8步引路全部完成后）的唯一焦点建议
  const endgameCallout = (() => {
    if (progression.features.karmaTribulation && karma.demonReady) {
      return {
        eyebrow: '天机示警 · 0 体力斩魔',
        title: `心魔劫临凡 · 执念【${karma.nextAffix.name}】`,
        sub: '斩破镜像心魔必掉天材地宝并永久提升全队道心',
        cta: '前往斩魔证道 →',
        target: 'trials:expedition' as NoviceGuideTarget,
        crimson: true,
      };
    }
    if (treasureCount > 0) {
      return {
        eyebrow: '洞府奇珍待祭',
        title: `行囊藏有 ${treasureCount} 件天材地宝`,
        sub: '可祭炼入本命法宝解锁常驻神通，或顿悟/拍卖三选一',
        cta: '前往洞府祭炼 →',
        target: 'workshop:artifact' as NoviceGuideTarget,
        crimson: false,
      };
    }
    if ((player.stamina ?? 0) >= 15) {
      return {
        eyebrow: '灵气充沛 · 宜入秘境',
        title: '踏入山海秘境行，博取高阶装备与奇珍',
        sub: `当前体力 ${player.stamina}/100 · 可随时挑战第 ${frontier} 重破劫飞升`,
        cta: '踏入秘境行 →',
        target: 'trials:expedition' as NoviceGuideTarget,
        crimson: false,
      };
    }
    return {
      eyebrow: '0 体力验构筑',
      title: `破劫飞升 · 第 ${frontier} 重天劫待破`,
      sub: '不耗体力随时迎战，破劫永久抬升摸鱼台与秘境产出倍率',
      cta: '前往破劫飞升 →',
      target: 'trials:ascension' as NoviceGuideTarget,
      crimson: false,
    };
  })();

  const curStep = guide.currentStep;

  return (
    <div className="mx-auto max-w-4xl space-y-5 py-0.5 sm:space-y-6">
      {/* ═══════════════════════════════════════════════════════════════════════
       * 一、中央境界修为仪（玄墨宣纸主庭 · 活的修仙画卷）
       * ═══════════════════════════════════════════════════════════════════════ */}
      <section className="folio-frame reveal-up px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6">
          <CultivationOrbitSvg
            realmName={realmName}
            nodes={nodes}
            canAdvance={canCultOrBreak}
          />

          <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <span className="seal-tag px-2 py-0.5 text-[10px]">
                {progression.actBadge} · {progression.actTitle}
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                Lv{heroProg.level}/{levelCap}
              </span>
              {powerGainFlash ? (
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                  战力 +{powerGainFlash}
                </span>
              ) : null}
            </div>

            <div>
              <h2 className="font-display text-2xl font-bold tracking-[0.12em] text-amber-100 sm:text-3xl">
                {heroName}
              </h2>
              <p className="mt-1 text-xs italic text-stone-300/85">
                「{echoQuote}」
              </p>
            </div>

            {/* 原地一步修炼/升级/调阵（统一次级实体按钮，绝不抢下方唯一朱砂主印焦点） */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 sm:justify-start">
              <button
                type="button"
                data-guide-id="guide-char-grow"
                disabled={!canCultOrBreak}
                onClick={onCultivateOrBreak}
                className={
                  canCultOrBreak
                    ? 'btn-jade btn-jade--gold px-3.5 py-1.5 text-xs'
                    : 'btn-subtle px-3.5 py-1.5 text-xs'
                }
              >
                {nodesFull ? `破境突破 (${cultCost}修为)` : `吐纳修炼 (${cultCost}修为)`}
              </button>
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
              <button
                type="button"
                onClick={onOpenFormation}
                className="btn-jade px-3.5 py-1.5 text-xs"
              >
                ❖ 九宫阵盘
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

            {/* 下阶天机预告：克制单行淡墨，清晰锚定境界突破价值 */}
            {progression.nextRealmUnlock ? (
              <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[11px] text-stone-400 sm:justify-start">
                <span className="text-amber-300/80">下阶天机</span>
                <span className="text-stone-200">{progression.nextRealmUnlock.requirementLabel}</span>
                <span>→ 启 {progression.nextRealmUnlock.unlockSummary}</span>
                {progression.nextRealmUnlock.readyToBreak ? (
                  <span className="text-amber-300">✦ 修为已足</span>
                ) : null}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
       * 一·补、破境择道星盘（有待拍板的【大道道果】时自动浮现，拍完即隐零杂音！）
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
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════════
       * 二、当前仙途机缘（无 1/8 表格感 · 唯一焦点朱砂按钮，达成自动发奖！）
       * ═══════════════════════════════════════════════════════════════════════ */}
      {curStep ? (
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
                <span className="meta-pill">机缘礼赏：{curStep.rewardLabel}</span>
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

      {/* ═══════════════════════════════════════════════════════════════════════
       * 三、双界灵脉（次级常驻行：统一宣纸白数字 + 统一次级实体钮，不抢主印焦）
       * ═══════════════════════════════════════════════════════════════════════ */}
      {progression.features.idleDojo ? (
        <section className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4 text-xs">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-display text-sm text-stone-100">双界摸鱼灵脉</strong>
              <span className="font-mono text-[11px] text-stone-400">
                {dojo.active ? `吐纳中 · ×${dojo.effectiveMultiplier.toFixed(2)}` : '待接通'}
              </span>
              <InfoTip
                iconOnly
                title="双界摸鱼灵脉"
                body="离线或切老板键期间持续积蓄灵石、修为与悟道印，随破劫飞升重数与道心阶位永久放大倍率。"
              />
            </div>
            <div className="font-mono text-[11px] text-stone-400">
              {dojo.readyHours > 0 ? (
                <>
                  可收 灵石 <b className="text-stone-100">+{dojo.pendingYield.gold}</b> · 修为{' '}
                  <b className="text-stone-100">+{dojo.pendingYield.xiuwei}</b>
                  {dojo.pendingYield.daoSeals > 0 ? ` · 悟道印 +${dojo.pendingYield.daoSeals}` : ''}
                </>
              ) : dojo.active ? (
                `每时辰产 灵石 +${dojo.hourlyYield.gold} · 修为 +${dojo.hourlyYield.xiuwei}（距下轮 ${Math.max(1, Math.ceil(dojo.nextMs / 60_000))} 分钟）`
              ) : (
                '点击右侧开启灵脉，上班离线也能稳涨修为与灵石'
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={dojo.active && dojo.readyHours <= 0}
              onClick={onDojoCollect}
              className={
                !dojo.active || dojo.readyHours > 0
                  ? 'btn-jade btn-jade--gold px-3.5 py-1.5 text-xs'
                  : 'btn-subtle px-3.5 py-1.5 text-xs'
              }
            >
              {!dojo.active ? '开启灵脉吐纳' : dojo.readyHours > 0 ? '收取灵脉' : '灵气蓄积中'}
            </button>
            {gambleStreak === 0 ? (
              <button
                type="button"
                data-guide-id="guide-dojo-rest"
                disabled={dojo.quickLeft <= 0}
                onClick={onDojoQuick}
                className="btn-jade px-3.5 py-1.5 text-xs"
              >
                带薪摸鱼 ({dojo.quickLeft}/{dojo.quickLimit})
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onDojoCashOut}
                  className="btn-jade px-3 py-1.5 text-xs"
                >
                  {gambleStreak === 2 ? '稳收 ×1.8 (+2印)' : '稳收 ×1.0 (-10劫)'}
                </button>
                <button
                  type="button"
                  onClick={onDojoQuick}
                  className="btn-jade btn-jade--gold px-3 py-1.5 text-xs"
                >
                  {gambleStreak === 1 ? '再摸 ×1.8 (+20劫)' : '孤注 ×3.0+奇珍'}
                </button>
              </>
            )}
          </div>
        </section>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════════
       * 四、出战阵容 × 本命法宝（明确可点击实体卡 + 右箭头提示）
       * ═══════════════════════════════════════════════════════════════════════ */}
      <section className="space-y-3 border-t border-white/[0.08] pt-4">
        <div className="flex items-center justify-between text-xs">
          <strong className="font-display text-sm text-stone-100">随战道友</strong>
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
                    className="h-5 w-5 rounded border-amber-300/35"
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
        </div>

        <div className="no-scrollbar flex items-stretch gap-2 overflow-x-auto pb-0.5 sm:grid sm:grid-cols-5 sm:gap-2">
          {squad.map((m) => {
            const mounted = progression.features.soulAspects
              ? getMountedSoulAspect(player, m.template.id)
              : null;
            return (
              <button
                key={m.template.id}
                type="button"
                onClick={() => onOpenCharacter(m.template.id)}
                className="clickable-card group flex min-w-[136px] shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left sm:min-w-0"
              >
                <InkPortrait
                  id={m.template.id}
                  fallbackGlyph={m.template.name.slice(0, 1)}
                  highlight={Boolean(mounted)}
                  className="h-9 w-9 group-hover:border-amber-400/55"
                  glyphClassName={`text-sm ${rarityNameTone(m.template.rarity)}`}
                />
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-xs text-stone-100 group-hover:text-amber-100">
                    {m.template.name}
                  </strong>
                  <span className="block truncate font-mono text-[10px] text-stone-400">
                    {mounted ? mounted.def.shortTitle : `Lv${m.progress.level} · ★${m.progress.star}`}
                  </span>
                </div>
                <span className="text-xs text-stone-500 transition group-hover:text-amber-300">›</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
       * 五、天道破境长卷 & 隐藏天机秘闻录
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
        {progression.nextActHint ? (
          <span className="text-stone-400">{progression.nextActHint}</span>
        ) : null}
      </footer>

      {scrollOpen ? (
        <section className="xuan-scroll-panel reveal-up space-y-3 rounded-xl p-4 text-xs">
          <div className="flex items-center justify-between">
            <strong className="font-display text-sm text-amber-100">📜 天道破境长卷 · 四枝与十重道基</strong>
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
                    <strong className="font-display text-xs text-amber-100">
                      {found ? `✦ ${s.title}` : `🔒 ${s.category} · 未破天机`}
                    </strong>
                    <span className="font-mono text-[10px] text-amber-300/80">{s.category}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-stone-300/90">
                    {found ? s.rewardNote : s.rumor}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
