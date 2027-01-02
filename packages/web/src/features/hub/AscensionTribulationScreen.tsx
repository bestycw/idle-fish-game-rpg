import {
  EXPEDITION_BLESSING_MAP,
  THUNDER_MARK_SPECS,
  WORLD_REGIONS,
  ascensionOrderRealmGate,
  chapterFirstClearReward,
  daoFoundationSummary,
  displayPartyPower,
  formatFirstClearRewardLine,
  formatPower,
  formatStat,
  getDailyTrialSpec,
  getEncounterModifier,
  getGameProgression,
  getRealmGrade,
  getTribulationMechanic,
  gradeLabelForOrder,
  hasClaimedChapterFirstClear,
  listRegionChallenges,
  normalizeDaoOpen,
  normalizeFormation,
  overLevelThunderRelief,
  regionChallengeDetails,
  resolveThunderMarkMultipliers,
  runDailyTrial,
  selectWorldRegion,
  setActiveSmuggledBlessing,
  thunderSpecForMarks,
  worldFrontier,
  worldRegionOpen,
  worldView,
  type BattleTelemetry,
  type PlayerState,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { playSfx } from '@/lib/sfx';
import { InfoTip } from '@/components/game/InfoTip';
import { ExpeditionMiniBattleModal } from '@/features/expedition/ExpeditionMiniBattleModal';

interface TribulationMeta {
  order: number;
  realmTitle: string;
  tierLabel: string;
  mortalEcho: string;
}

const TRIBULATION_LADDER: readonly TribulationMeta[] = [
  {
    order: 1,
    realmTitle: '第一劫 · 问心',
    tierLabel: '第一劫',
    mortalEcho: '不再被无效会议牵着鼻子走，下班前第一次准点合上电脑。',
  },
  {
    order: 2,
    realmTitle: '第二劫 · 破障 (Lv.24)',
    tierLabel: '第二劫',
    mortalEcho: '面对甩锅需求一眼看穿症结，三句话定住全场节奏。',
  },
  {
    order: 3,
    realmTitle: '第三劫 · 试锋 (筑基 Lv.40)',
    tierLabel: '第三劫',
    mortalEcho: '核心方案一次过审，开始真正掌握自己的时间主权。',
  },
  {
    order: 4,
    realmTitle: '第四劫 · 凝魂 (开光 Lv.120)',
    tierLabel: '第四劫',
    mortalEcho: '副业与灵石双丰收，账户数字第一次带来踏实松弛感。',
  },
  {
    order: 5,
    realmTitle: '第五劫 · 渡尘 (辟谷 Lv.240)',
    tierLabel: '第五劫',
    mortalEcho: '告别精神内耗，面对不合理加班拥有随时说“不”的底气。',
  },
  {
    order: 6,
    realmTitle: '第六劫 · 明镜 (金丹 Lv.400)',
    tierLabel: '第六劫',
    mortalEcho: '看透职场博弈表象，把精力只留给真正值得的人与事。',
  },
  {
    order: 7,
    realmTitle: '第七劫 · 踏罡 (元婴 Lv.600)',
    tierLabel: '第七劫',
    mortalEcho: '工位不再是谋生牢笼，而是随手调度的日常试炼场。',
  },
  {
    order: 8,
    realmTitle: '第八劫 · 归元 (元婴 Lv.720)',
    tierLabel: '第八劫',
    mortalEcho: '作息与心境高度自洽，精力充沛到同事怀疑你偷偷换了人生。',
  },
  {
    order: 9,
    realmTitle: '第九劫 · 问道 (元婴 Lv.800)',
    tierLabel: '第九劫',
    mortalEcho: '彻底掌控生活节奏，在喧嚣城市里辟出一方安静道场。',
  },
  {
    order: 10,
    realmTitle: '第十劫 · 劫域门 (化神 Lv.860)',
    tierLabel: '第十劫',
    mortalEcho: '工位没变，你已彻底活在另一层维度。',
  },
];

export function AscensionTribulationScreen({
  player,
  setPlayer,
  onChallenge,
  onReality: _onReality,
  onFormation,
  pushNotice,
}: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onChallenge: (challengeId: string, thunderMarks?: 0 | 1 | 2 | 3) => void;
  onReality?: () => void;
  onFormation?: () => void;
  pushNotice: (msg: string) => void;
}) {
  const view = worldView(player);
  const progression = getGameProgression(player);
  const canThunderMarks = progression.features.ascensionThunderMarks;
  const frontier = worldFrontier(player);
  const [selectedOrder, setSelectedOrder] = useState<number>(frontier);
  const [mobileShowAllTiers, setMobileShowAllTiers] = useState(false);
  const [thunderMarks, setThunderMarks] = useState<0 | 1 | 2 | 3>(0);
  const activeMarks: 0 | 1 | 2 | 3 = canThunderMarks ? thunderMarks : 0;
  const [dailyLast, setDailyLast] = useState<BattleTelemetry | null>(null);
  const [dailyReplay, setDailyReplay] = useState<{
    battle: ReturnType<typeof runDailyTrial>['battle'];
    title: string;
    summary: string;
  } | null>(null);
  const dailySpec = useMemo(() => getDailyTrialSpec(), []);
  const tribMechanic = useMemo(() => getTribulationMechanic(selectedOrder), [selectedOrder]);
  const todayBest = player.dailyTrialBest?.day === dailySpec.day ? player.dailyTrialBest : null;
  const foundation = useMemo(() => daoFoundationSummary(player), [player]);
  const daoOpen = useMemo(() => normalizeDaoOpen(player.daoOpen), [player.daoOpen]);
  const earnedGrade = getRealmGrade(player, selectedOrder);
  const selectedThunder = thunderSpecForMarks(activeMarks);
  const overRelief = useMemo(() => overLevelThunderRelief(player), [player]);
  const effectiveThunderMult = useMemo(
    () => resolveThunderMarkMultipliers(activeMarks, overRelief),
    [activeMarks, overRelief],
  );
  const activeLaws = player.activeLaws ?? [];

  const clearedSet = useMemo(() => new Set(view.clearedRegions), [view.clearedRegions]);
  const currentMeta =
    TRIBULATION_LADDER.find((m) => m.order === selectedOrder) ?? TRIBULATION_LADDER[0];
  const currentRegion =
    WORLD_REGIONS.find((r) => r.order === selectedOrder) ?? WORLD_REGIONS[0];
  const isOpen = worldRegionOpen(player, selectedOrder);
  const realmGate = ascensionOrderRealmGate(player, selectedOrder);
  const canAttemptOrder = isOpen && realmGate.unlocked;
  const isCleared = clearedSet.has(selectedOrder);
  const partyPower = useMemo(() => displayPartyPower(player), [player]);
  const deployedCount = useMemo(() => Object.keys(normalizeFormation(player.formation)).length, [player.formation]);

  const bossChoice = useMemo(() => {
    const list = listRegionChallenges(player, selectedOrder, 0);
    return list.find((c) => c.finale) ?? list[0] ?? null;
  }, [player, selectedOrder]);

  const bossDetail = useMemo(
    () => (bossChoice ? regionChallengeDetails(player, { ...bossChoice, thunderMarks: activeMarks }) : null),
    [player, bossChoice, activeMarks],
  );

  const modifiers = useMemo(
    () =>
      (bossDetail?.environmentIds ?? [])
        .map((id) => getEncounterModifier(id)?.label)
        .filter((x): x is string => Boolean(x)),
    [bossDetail],
  );

  const firstClearPack =
    !isCleared && !hasClaimedChapterFirstClear(player, selectedOrder)
      ? chapterFirstClearReward(selectedOrder)
      : null;

  const latestEcho = useMemo(() => {
    const highestCleared = Math.max(0, ...view.clearedRegions);
    return TRIBULATION_LADDER.find((m) => m.order === highestCleared) ?? null;
  }, [view.clearedRegions]);

  const handleChallengeBoss = () => {
    if (!isOpen || !bossChoice) {
      pushNotice('请先渡过前一重天劫，方可迎战此关守劫大妖。');
      return;
    }
    if (!realmGate.unlocked) {
      pushNotice(`此重天劫需先修至【${realmGate.requiredLabel}】，方可破障引劫！`);
      return;
    }
    const next = selectWorldRegion(player, selectedOrder, 0);
    if (next) setPlayer(next);
    playSfx('click');
    onChallenge(bossChoice.id, activeMarks);
  };

  const handleRunDailyTrial = () => {
    const res = runDailyTrial(player, dailySpec.day);
    if (res.state !== player) setPlayer(res.state);
    setDailyLast(res.telemetry);
    setDailyReplay({
      battle: res.battle,
      title: `每日天劫 · ${dailySpec.title}`,
      summary: res.message,
    });
    playSfx('click');
  };

  return (
    <section className="grid grid-cols-1 items-start gap-2.5 sm:gap-4 lg:grid-cols-[296px_minmax(0,1fr)]">
      {/* 移动端：顶部天阶玉简书签（与桌面端对齐默认折叠远期 3~10 劫，零横滑截切与远期剧透！） */}
      <div className="min-w-0 space-y-1 lg:hidden">
        <div className="flex items-baseline justify-between px-0.5 text-xs">
          <span className="font-display font-bold text-amber-200/90">十劫飞升天阶</span>
          <span className="font-mono text-[11px] text-muted-foreground">
            已渡 {view.clearedRegions.length}/10 劫
          </span>
        </div>
        {(() => {
          const visibleMax = Math.min(10, Math.max(frontier + 1, selectedOrder));
          const shownTiers = mobileShowAllTiers
            ? TRIBULATION_LADDER
            : TRIBULATION_LADDER.filter((t) => t.order <= visibleMax);
          const hiddenCount = TRIBULATION_LADDER.length - shownTiers.length;
          return (
            <nav className="no-scrollbar -mx-1 flex flex-wrap items-center gap-1.5 px-1 pb-0.5" aria-label="十重破劫天阶书签">
              {shownTiers.map((tier) => {
                const cleared = clearedSet.has(tier.order);
                const open = worldRegionOpen(player, tier.order);
                const isFrontier = tier.order === frontier && !cleared;
                const active = tier.order === selectedOrder;
                return (
                  <button
                    key={tier.order}
                    type="button"
                    data-ascension-tier={tier.order}
                    aria-pressed={active}
                    onClick={() => setSelectedOrder(tier.order)}
                    className={`btn-tablet min-h-[36px] shrink-0 px-3 py-1.5 text-xs ${
                      isFrontier ? 'btn-tablet--crimson' : ''
                    } ${!open && !active ? 'border-white/15 bg-white/[0.03] text-stone-300' : ''}`}
                  >
                    <span className="font-display">{tier.tierLabel}</span>
                    {cleared ? (
                      <span className="text-[10px] text-emerald-300">✓</span>
                    ) : isFrontier ? (
                      <span className="text-[10px] text-amber-300">✦</span>
                    ) : null}
                  </button>
                );
              })}
              {hiddenCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setMobileShowAllTiers(true)}
                  className="btn-subtle min-h-[36px] shrink-0 px-2.5 py-1.5 text-[11px] text-stone-300"
                >
                  后续({visibleMax + 1}~10劫) ▾
                </button>
              ) : visibleMax < 10 ? (
                <button
                  type="button"
                  onClick={() => setMobileShowAllTiers(false)}
                  className="btn-subtle min-h-[36px] shrink-0 px-2.5 py-1.5 text-[11px] text-stone-300"
                >
                  收起远期 ▴
                </button>
              ) : null}
            </nav>
          );
        })()}
      </div>

      {/* 桌面端：左侧线装十重天阶目录 */}
      <aside className="hidden lg:block lg:border-r lg:border-white/[0.07] lg:pr-4">
        <div className="mb-2 flex items-baseline justify-between px-1">
          <h2 className="font-display text-sm font-bold tracking-wider text-amber-200/90">十劫飞升天阶</h2>
          <span className="font-mono text-[11px] text-muted-foreground">
            已渡 {view.clearedRegions.length}/10 劫
          </span>
        </div>

        <nav className="divide-y divide-white/[0.06]" aria-label="十重破劫天阶目录">
          {(() => {
            const visibleMax = Math.min(10, Math.max(frontier + 1, selectedOrder));
            const primaryTiers = TRIBULATION_LADDER.filter((t) => t.order <= visibleMax);
            const futureTiers = TRIBULATION_LADDER.filter((t) => t.order > visibleMax);
            const renderTierBtn = (tier: TribulationMeta) => {
              const tierGate = ascensionOrderRealmGate(player, tier.order);
              const cleared = clearedSet.has(tier.order);
              const open = worldRegionOpen(player, tier.order);
              const isFrontier = tier.order === frontier && !cleared;
              const active = tier.order === selectedOrder;
              const region = WORLD_REGIONS.find((r) => r.order === tier.order);
              return (
                <button
                  key={tier.order}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedOrder(tier.order)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-2.5 text-left text-xs transition ${
                    active
                      ? 'border-l-2 border-l-amber-400 bg-amber-500/[0.08] text-amber-100'
                      : cleared
                        ? 'border-l-2 border-l-transparent text-stone-200 hover:bg-white/[0.03]'
                        : isFrontier
                          ? 'border-l-2 border-l-amber-400/35 text-stone-100 hover:bg-white/[0.04]'
                          : 'border-l-2 border-l-transparent text-stone-300 hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-semibold ${
                        cleared
                          ? 'bg-white/[0.06] text-stone-300'
                          : isFrontier
                            ? 'border border-amber-400/50 bg-amber-500/15 text-amber-200'
                            : 'bg-white/[0.06] text-stone-300'
                      }`}
                    >
                      {cleared ? '✓' : tier.order}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-medium">{tierGate.realmTitle}</div>
                      <div className="truncate text-[10px] text-stone-400">
                        {region?.name} · {region?.theme}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px]">
                    {cleared ? (
                      <span className="text-stone-400">已破</span>
                    ) : isFrontier ? (
                      <span className="font-semibold text-amber-300">当前</span>
                    ) : open ? (
                      <span className="text-stone-300">可战</span>
                    ) : (
                      <span className="text-stone-400">未启</span>
                    )}
                  </span>
                </button>
              );
            };
            return (
              <>
                {primaryTiers.map(renderTierBtn)}
                {futureTiers.length > 0 ? (
                  <details className="pt-1.5">
                    <summary className="cursor-pointer px-2.5 py-2 text-[11px] text-stone-400 hover:text-amber-200">
                      展开后续天劫（第 {futureTiers[0]!.order}~10 劫）
                    </summary>
                    <div className="divide-y divide-white/[0.06]">
                      {futureTiers.map(renderTierBtn)}
                    </div>
                  </details>
                ) : null}
              </>
            );
          })()}
        </nav>
      </aside>

      {/* 主舞台：玄墨渡劫卷宗（手机首屏直接露出迎战大印！） + 每日同种天劫 + 双界人间录 */}
      <div className="min-w-0 space-y-3 sm:space-y-4">
        <article
          key={selectedOrder}
          className="folio-frame reveal-up px-3.5 py-3 sm:px-6 sm:py-5 space-y-2.5 sm:space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <span className="vermilion-seal h-9 w-9 shrink-0 rounded-lg text-sm sm:h-10 sm:w-10 sm:text-base" aria-hidden="true">
                劫
              </span>
              <div>
                <div className="text-[10px] font-mono text-stone-400 sm:text-[11px]">
                  {realmGate.tierLabel} · {currentRegion.name} · 免费验构筑
                </div>
                <h3 className="font-display text-lg font-bold tracking-wide text-stone-100 sm:text-2xl">
                  {realmGate.realmTitle}
                </h3>
              </div>
            </div>
            <span className={`meta-pill ${isOpen && !isCleared ? 'meta-pill--gold' : ''}`}>
              {isCleared ? '已渡此劫' : isOpen ? '待破劫' : '未开放'}
            </span>
          </div>

          {/* 守劫大妖与破劫收益：静/动彻底分明（词缀为无框纯展示，绝不冒充按钮） */}
          <div className="space-y-1.5 border-y border-white/[0.08] py-2 text-xs sm:space-y-2.5 sm:py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="font-display text-sm text-stone-100 sm:text-base">
                  守劫大妖 · {bossChoice?.title ?? '劫域首领'}
                </strong>
                <InfoTip
                  label={`劫主 · ${tribMechanic.affixTitle}`}
                  title={`${bossChoice?.title ?? '守劫大妖'} · ${tribMechanic.affixTitle}`}
                  tone="stone"
                  body={
                    <div className="space-y-1.5">
                      {bossChoice?.hint ? <p>{bossChoice.hint}</p> : null}
                      <p className="text-stone-200">机制：{tribMechanic.affixRule}</p>
                      <p className="text-amber-200">破局：{tribMechanic.counterTip}</p>
                    </div>
                  }
                  meta={`主题 · ${currentRegion.theme}`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {modifiers.map((m) => (
                  <span key={m} className="meta-pill">
                    {m}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 text-[11px] text-stone-300/90">
              {realmGate.recommendedPower ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
                  <span className={partyPower >= realmGate.recommendedPower ? 'text-emerald-300' : 'text-amber-200'}>
                    推荐战力 {formatPower(realmGate.recommendedPower)}+（当前 {formatPower(partyPower)}）
                  </span>
                  {realmGate.recommendedPartySize ? (
                    <span className={deployedCount >= realmGate.recommendedPartySize ? 'text-emerald-300' : 'text-amber-200'}>
                      建议 {realmGate.recommendedPartySize} 人满阵（当前 {deployedCount} 人）
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  <b className="font-medium text-stone-200">{firstClearPack ? '首渡证道礼：' : isCleared ? '✓ 已领证道礼' : '境界收益：'}</b>
                  {firstClearPack
                    ? formatFirstClearRewardLine(firstClearPack)
                    : isCleared
                      ? '可随时免费重战验招'
                      : '永久抬升装备品阶与灵脉产率'}
                </span>
                {!isCleared && selectedOrder === 1 ? (
                  <span className="text-amber-300/95">✦ 首通启封卷二「油火丹窟」</span>
                ) : !isCleared && selectedOrder >= 3 && selectedOrder <= 5 ? (
                  <span className="text-amber-300/95">✦ 首通赠大道道果 +1</span>
                ) : null}
              </div>
              {isCleared ? (
                <p className="text-[11px] text-amber-200/80">人间回响：「{currentMeta.mortalEcho}」</p>
              ) : null}
            </div>
          </div>

          {/* 天劫雷纹加码（开光境 / 破劫二重起解锁；之前保持 0 纹纯净渡劫零复杂度干扰！） */}
          {canThunderMarks || (daoOpen.smuggledBlessings?.length ?? 0) > 0 ? (
            <div className="space-y-1.5 border-b border-white/[0.08] pb-2.5 text-xs sm:space-y-2.5 sm:pb-3.5">
              {canThunderMarks ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-display text-xs text-stone-100">天劫雷纹加码</strong>
                      {earnedGrade ? (
                        <span className={`meta-pill ${earnedGrade === 'heaven' ? 'meta-pill--gold' : ''}`}>
                          已证 · {gradeLabelForOrder(selectedOrder, earnedGrade)}
                        </span>
                      ) : null}
                      <InfoTip
                        iconOnly
                        title="天劫雷纹与凡/地/天品道基"
                        body="0纹轻松过劫拿大道道果；1~2纹证地品解锁【雷纹超频印（法阵1槽免衰减）】与【破境逆天改命】；3纹证天品无暇道基永久撬开因果回路【4段连携·125%暴走】！已通旧劫随时 0 体力重渡补证。"
                      />
                    </div>
                    <span className="font-mono text-[11px] text-stone-300">
                      {selectedThunder.gradeTitle} · 敌压 ×{effectiveThunderMult.pressureMult.toFixed(2)}
                      {activeMarks > 0 ? `（血×${effectiveThunderMult.hpMult.toFixed(2)}·攻×${effectiveThunderMult.atkMult.toFixed(2)}）` : ''}
                    </span>
                  </div>
                  <div className="jade-segment flex-wrap text-[11px]" role="group" aria-label="天劫雷纹档位">
                    {THUNDER_MARK_SPECS.map((sp) => {
                      const active = activeMarks === sp.marks;
                      return (
                        <button
                          key={sp.marks}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setThunderMarks(sp.marks)}
                        >
                          {sp.marks === 0 ? '0纹·顺天' : sp.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-stone-400">
                    {activeMarks === 0
                      ? '0纹·顺天渡劫：标准敌压（血×1.00 · 攻×1.00），稳拿首通大道道果与秘境解封。'
                      : `${selectedThunder.gradeTitle}：当前实算敌压（血×${effectiveThunderMult.hpMult.toFixed(2)} · 攻×${effectiveThunderMult.atkMult.toFixed(2)}${activeMarks === 3 && selectedOrder >= 4 ? ' · 雷劫金身需法阵连携破阵' : ''}）${overRelief > 0 ? ` · 压境减压已抵消 ${Math.round(overRelief * 100)}%` : ''}。`}
                  </p>
                </>
              ) : null}

              {/* 若身上藏有元婴携回的秘宝残韵，用统一暖金勾选键携带 */}
              {(daoOpen.smuggledBlessings?.length ?? 0) > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                  <span className="text-stone-400">携入秘宝残韵：</span>
                  {(daoOpen.smuggledBlessings ?? []).map((bid, idx) => {
                    const active = daoOpen.activeSmuggledBlessing === bid;
                    const bName = EXPEDITION_BLESSING_MAP.get(bid)?.name ?? '秘境秘宝残韵';
                    return (
                      <button
                        key={`${bid}_${idx}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPlayer((p) => setActiveSmuggledBlessing(p, active ? undefined : bid))}
                        className="btn-tablet px-2.5 py-0.5 text-[11px]"
                      >
                        {active ? `✓ 已携 · ${bName}` : `+ 携入 · ${bName}`}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* 破劫出战按钮（桌面均衡、手机全宽拇指热区！） */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5 sm:gap-2.5 sm:pt-1">
            {onFormation ? (
              <button
                type="button"
                onClick={onFormation}
                className="btn-jade min-h-[38px] shrink-0 px-3 py-2 text-xs sm:px-3.5 sm:py-2.5"
              >
                ❖ 九宫阵盘
              </button>
            ) : null}
            <button
              type="button"
              data-guide-id="guide-ascension-go"
              disabled={!canAttemptOrder || !bossChoice}
              onClick={handleChallengeBoss}
              className="btn-seal min-h-[38px] flex-1 cursor-pointer whitespace-nowrap px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:!border-white/15 disabled:!bg-[#241b1b] disabled:!text-stone-200 disabled:!shadow-none disabled:opacity-100 sm:flex-initial sm:min-w-[260px] sm:px-6 sm:py-3 sm:text-sm"
            >
              {!isOpen
                ? '需先渡过前一重天劫'
                : !realmGate.unlocked
                  ? `需达 ${realmGate.requiredLabel} 开启`
                  : isCleared
                    ? activeMarks > 0
                      ? `0 体力重渡补证 · ${selectedThunder.label} →`
                      : '0 体力重战验构筑 →'
                    : activeMarks > 0
                      ? `引 ${activeMarks} 纹天雷 · 冲${selectedThunder.gradeTitle} →`
                      : `免费迎战 · 渡${currentMeta.tierLabel} →`}
            </button>
          </div>
        </article>

        {/* 地品及以上解锁：统一引导至《道藏》铭刻破境·逆天改命（单源管理，避免双屏重复按钮） */}
        {foundation.hasOverclockSeal || activeLaws.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-display text-xs text-amber-100">✦ 破境 · 逆天改命</strong>
              <span className="font-mono text-[11px] text-amber-300/90">
                已铭刻 {activeLaws.length}/2
              </span>
              {foundation.maxChainDepth > 3 ? (
                <span className="meta-pill meta-pill--gold">天品破限 · 4段 125%</span>
              ) : (
                <span className="meta-pill">地品超频印生效</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('moyu:open-codex'))}
              className="text-[11px] text-amber-300/90 hover:text-amber-200 hover:underline"
            >
              前往《道藏》调律与演武 ›
            </button>
          </div>
        ) : null}

        {/* 每日同种天劫试炼（Daily Seed · 单行极简条） */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <strong className="font-display text-sm text-stone-100">
              每日天劫 · {dailySpec.title}
            </strong>
            <InfoTip
              label={dailySpec.affixName}
              title={`每日同种天劫 · ${dailySpec.affixName}`}
              body={dailySpec.affixBlurb}
              meta={`${dailySpec.day} · 0 体力不限次验构筑`}
            />
            {todayBest ? (
              <span className="font-mono text-[11px] text-stone-300">
                {todayBest.won ? `${todayBest.bestTurns}回合破` : '待破'} · 因果 {formatStat(todayBest.bestRuleDamage)}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleRunDailyTrial}
            className="btn-jade min-h-[36px] shrink-0 px-3.5 py-1.5 text-xs"
          >
            0 体力迎战 →
          </button>
          {dailyLast && dailyLast.ruleTriggers.length > 0 ? (
            <div className="flex w-full flex-wrap gap-1.5 pt-0.5">
              {dailyLast.ruleTriggers.slice(0, 4).map((t) => (
                <span key={t.name} className="meta-pill">
                  {t.name} ×{t.count}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {/* 双界人间录（单句诗意引文；移除冗余摸鱼道场跨模块导流条） */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3 text-xs">
          <p className="min-w-0 flex-1 italic text-stone-400">
            「{latestEcho ? latestEcho.mortalEcho : '工位没变，你有了另一种活法。'}」
          </p>
        </div>
      </div>
      {dailyReplay ? (
        <ExpeditionMiniBattleModal
          battle={dailyReplay.battle}
          title={dailyReplay.title}
          lootSummary={dailyReplay.summary}
          continueLabel="收下今日战绩 →"
          heroName={player.narrative?.heroName}
          defeatHints={
            dailyReplay.battle.status !== 'won'
              ? [
                  `今日词条【${dailySpec.affixName}】：${dailySpec.affixBlurb}`,
                  progression.tabs.codex && dailyLast && dailyLast.ruleDamageSharePct < 20
                    ? '本场因果规则伤占比偏低，建议在《道藏》装载破盾/溢疗/异常引爆回路。'
                    : '可调整九宫前排护卫替后排分摊伤害、强化主力灵器或升级本命法宝后再试。',
                ]
              : undefined
          }
          onClose={() => {
            const msg = dailyReplay.summary;
            setDailyReplay(null);
            if (msg) pushNotice(msg);
          }}
        />
      ) : null}
    </section>
  );
}
