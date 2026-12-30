import {
  EXPEDITION_BLESSING_MAP,
  LAW_CONVERTERS,
  THUNDER_MARK_SPECS,
  WORLD_REGIONS,
  chapterFirstClearReward,
  daoFoundationSummary,
  formatFirstClearRewardLine,
  getDailyTrialSpec,
  getDojoRealmTier,
  getEncounterModifier,
  getRealmGrade,
  getTribulationMechanic,
  gradeLabelForOrder,
  hasClaimedChapterFirstClear,
  listRegionChallenges,
  normalizeDaoOpen,
  regionChallengeDetails,
  resolveWorldPreset,
  runDailyTrial,
  selectWorldRegion,
  setActiveSmuggledBlessing,
  tGearDungeonName,
  thunderSpecForMarks,
  toggleActiveLaw,
  worldFrontier,
  worldRegionOpen,
  worldView,
  type BattleTelemetry,
  type PlayerState,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { playSfx } from '@/lib/sfx';
import { InfoTip } from '@/components/game/InfoTip';

interface TribulationMeta {
  order: number;
  realmTitle: string;
  tierLabel: string;
  mortalEcho: string;
}

const TRIBULATION_LADDER: readonly TribulationMeta[] = [
  {
    order: 1,
    realmTitle: '炼气 · 问心劫',
    tierLabel: '一重',
    mortalEcho: '不再被无效会议牵着鼻子走，下班前第一次准点合上电脑。',
  },
  {
    order: 2,
    realmTitle: '筑基 · 破障劫',
    tierLabel: '二重',
    mortalEcho: '面对甩锅需求一眼看穿症结，三句话定住全场节奏。',
  },
  {
    order: 3,
    realmTitle: '结丹 · 试锋劫',
    tierLabel: '三重',
    mortalEcho: '核心方案一次过审，开始真正掌握自己的时间主权。',
  },
  {
    order: 4,
    realmTitle: '金丹 · 凝魂劫',
    tierLabel: '四重',
    mortalEcho: '副业与灵石双丰收，账户数字第一次带来踏实松弛感。',
  },
  {
    order: 5,
    realmTitle: '元婴 · 渡尘劫',
    tierLabel: '五重',
    mortalEcho: '告别精神内耗，面对不合理加班拥有随时说“不”的底气。',
  },
  {
    order: 6,
    realmTitle: '化神 · 明镜劫',
    tierLabel: '六重',
    mortalEcho: '看透职场博弈表象，把精力只留给真正值得的人与事。',
  },
  {
    order: 7,
    realmTitle: '炼虚 · 踏罡劫',
    tierLabel: '七重',
    mortalEcho: '工位不再是谋生牢笼，而是随手调度的日常试炼场。',
  },
  {
    order: 8,
    realmTitle: '合体 · 归元劫',
    tierLabel: '八重',
    mortalEcho: '作息与心境高度自洽，精力充沛到同事怀疑你偷偷换了人生。',
  },
  {
    order: 9,
    realmTitle: '大乘 · 问道劫',
    tierLabel: '九重',
    mortalEcho: '彻底掌控生活节奏，在喧嚣城市里辟出一方安静道场。',
  },
  {
    order: 10,
    realmTitle: '飞升 · 劫域门',
    tierLabel: '十重',
    mortalEcho: '工位没变，你已彻底活在另一层维度。',
  },
];

export function AscensionTribulationScreen({
  player,
  setPlayer,
  onChallenge,
  onReality,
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
  const frontier = worldFrontier(player);
  const [selectedOrder, setSelectedOrder] = useState<number>(frontier);
  const [thunderMarks, setThunderMarks] = useState<0 | 1 | 2 | 3>(0);
  const [dailyLast, setDailyLast] = useState<BattleTelemetry | null>(null);
  const preset = resolveWorldPreset(player);
  const dojoTier = getDojoRealmTier(player);
  const dailySpec = useMemo(() => getDailyTrialSpec(), []);
  const tribMechanic = useMemo(() => getTribulationMechanic(selectedOrder), [selectedOrder]);
  const todayBest = player.dailyTrialBest?.day === dailySpec.day ? player.dailyTrialBest : null;
  const foundation = useMemo(() => daoFoundationSummary(player), [player]);
  const daoOpen = useMemo(() => normalizeDaoOpen(player.daoOpen), [player.daoOpen]);
  const earnedGrade = getRealmGrade(player, selectedOrder);
  const selectedThunder = thunderSpecForMarks(thunderMarks);
  const activeLaws = player.activeLaws ?? [];

  const clearedSet = useMemo(() => new Set(view.clearedRegions), [view.clearedRegions]);
  const currentMeta =
    TRIBULATION_LADDER.find((m) => m.order === selectedOrder) ?? TRIBULATION_LADDER[0];
  const currentRegion =
    WORLD_REGIONS.find((r) => r.order === selectedOrder) ?? WORLD_REGIONS[0];
  const isOpen = worldRegionOpen(player, selectedOrder);
  const isCleared = clearedSet.has(selectedOrder);

  const bossChoice = useMemo(() => {
    const list = listRegionChallenges(player, selectedOrder, 0);
    return list.find((c) => c.finale) ?? list[0] ?? null;
  }, [player, selectedOrder]);

  const bossDetail = useMemo(
    () => (bossChoice ? regionChallengeDetails(player, { ...bossChoice, thunderMarks }) : null),
    [player, bossChoice, thunderMarks],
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

  const unlockedDungeons = currentRegion.unlocks
    .filter((u) => u.kind === 'dungeon')
    .map((u) => tGearDungeonName(u.id, preset));

  const latestEcho = useMemo(() => {
    const highestCleared = Math.max(0, ...view.clearedRegions);
    return TRIBULATION_LADDER.find((m) => m.order === highestCleared) ?? null;
  }, [view.clearedRegions]);

  const handleChallengeBoss = () => {
    if (!isOpen || !bossChoice) {
      pushNotice('请先渡过前一重天劫，方可迎战此关守劫大妖。');
      return;
    }
    const next = selectWorldRegion(player, selectedOrder, 0);
    if (next) setPlayer(next);
    playSfx('click');
    onChallenge(bossChoice.id, thunderMarks);
  };

  const handleRunDailyTrial = () => {
    const res = runDailyTrial(player, dailySpec.day);
    if (res.state !== player) setPlayer(res.state);
    setDailyLast(res.telemetry);
    playSfx(res.telemetry.won ? 'win' : 'click');
    pushNotice(res.message);
  };

  return (
    <section className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
      {/* 移动端：顶部横滑十重天阶玉简书签（一排收拢，绝不把渡劫按钮挤到屏底！） */}
      <div className="min-w-0 space-y-1.5 lg:hidden">
        <div className="flex items-baseline justify-between px-0.5 text-xs">
          <span className="font-display font-bold text-amber-200/90">十重破劫天阶</span>
          <span className="font-mono text-[11px] text-muted-foreground">
            已破 {view.clearedRegions.length}/10 重
          </span>
        </div>
        <nav className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5" aria-label="十重破劫天阶书签">
          {TRIBULATION_LADDER.map((tier) => {
            const cleared = clearedSet.has(tier.order);
            const open = worldRegionOpen(player, tier.order);
            const isFrontier = tier.order === frontier && !cleared;
            const active = tier.order === selectedOrder;
            return (
              <button
                key={tier.order}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedOrder(tier.order)}
                className={`btn-tablet shrink-0 px-3 py-1.5 text-xs ${
                  isFrontier ? 'btn-tablet--crimson' : ''
                } ${!open && !active ? 'opacity-55' : ''}`}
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
        </nav>
      </div>

      {/* 桌面端：左侧线装十重天阶目录 */}
      <aside className="hidden lg:block lg:border-r lg:border-white/[0.07] lg:pr-4">
        <div className="mb-2 flex items-baseline justify-between px-1">
          <h2 className="font-display text-sm font-bold tracking-wider text-amber-200/90">十重破劫天阶</h2>
          <span className="font-mono text-[11px] text-muted-foreground">
            已破 {view.clearedRegions.length}/10
          </span>
        </div>

        <nav className="divide-y divide-white/[0.06]" aria-label="十重破劫天阶目录">
          {TRIBULATION_LADDER.map((tier) => {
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
                className={`flex w-full items-center justify-between gap-2 px-2.5 py-2.5 text-left text-xs transition ${
                  active
                    ? isFrontier
                      ? 'border-l-2 border-l-rose-400 bg-rose-500/[0.1] text-rose-100'
                      : 'border-l-2 border-l-amber-400 bg-amber-500/[0.09] text-amber-100'
                    : isFrontier
                      ? 'border-l-2 border-l-rose-400/50 bg-rose-950/20 text-amber-100 hover:bg-rose-950/35'
                      : cleared
                        ? 'border-l-2 border-l-transparent text-foreground hover:bg-white/[0.03]'
                        : 'border-l-2 border-l-transparent text-muted-foreground opacity-60 hover:opacity-85'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-display text-[10px] font-bold ${
                      cleared
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : isFrontier
                          ? 'vermilion-seal'
                          : 'bg-black/35 text-muted-foreground'
                    }`}
                  >
                    {cleared ? '✓' : tier.order}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-medium">{tier.realmTitle}</div>
                    <div className="truncate text-[10px] text-muted-foreground">
                      {region?.name} · {region?.theme}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-[10px]">
                  {cleared ? (
                    <span className="text-emerald-300">已破</span>
                  ) : isFrontier ? (
                    <span className="font-semibold text-amber-300">✦ 当前</span>
                  ) : open ? (
                    <span className="text-amber-200">可战</span>
                  ) : (
                    <span>未启</span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* 主舞台：玄墨渡劫卷宗（手机首屏直接露出迎战大印！） + 每日同种天劫 + 双界人间录 */}
      <div className="min-w-0 space-y-4">
        <article
          key={selectedOrder}
          className={`folio-frame reveal-up px-4 py-4 sm:px-6 sm:py-5 space-y-4 ${
            !isCleared && isOpen ? 'folio-frame--crimson' : ''
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="flex items-center gap-3">
              <span className="vermilion-seal h-10 w-10 shrink-0 rounded-lg text-base" aria-hidden="true">
                劫
              </span>
              <div>
                <div className="text-[11px] font-mono text-amber-300/85">
                  第{currentMeta.tierLabel}境界 · {currentRegion.name} · 0 体力验构筑
                </div>
                <h3 className="font-display text-xl font-bold tracking-wide text-amber-100 sm:text-2xl">
                  {currentMeta.realmTitle}
                </h3>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                isCleared
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : isOpen
                    ? 'bg-rose-500/22 text-rose-200'
                    : 'bg-white/10 text-stone-400'
              }`}
            >
              {isCleared ? '已渡此劫' : isOpen ? '待破劫' : '未开放'}
            </span>
          </div>

          {/* 守劫大妖与破劫收益：极简印签 + 点击/悬浮玉简查看机制 */}
          <div className="space-y-2.5 border-y border-white/[0.08] py-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="font-display text-sm text-amber-200 sm:text-base">
                  守劫大妖 · {bossChoice?.title ?? '劫域首领'}
                </strong>
                <InfoTip
                  label={`劫主 · ${tribMechanic.affixTitle}`}
                  title={`${bossChoice?.title ?? '守劫大妖'} · ${tribMechanic.affixTitle}`}
                  tone="rose"
                  body={
                    <div className="space-y-1.5">
                      {bossChoice?.hint ? <p>{bossChoice.hint}</p> : null}
                      <p className="text-rose-200">机制：{tribMechanic.affixRule}</p>
                      <p className="text-amber-200">✦ 破局：{tribMechanic.counterTip}</p>
                    </div>
                  }
                  meta={`主题 · ${currentRegion.theme}`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {modifiers.map((m) => (
                  <span
                    key={m}
                    className="rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] text-amber-200"
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-stone-300">
              <InfoTip
                label={firstClearPack ? '✦ 首通大包' : isCleared ? '✓ 已领首通' : '境界收益'}
                title="首通与境界收益"
                tone="amber"
                body={
                  <div className="space-y-1">
                    <p>
                      {firstClearPack
                        ? formatFirstClearRewardLine(firstClearPack)
                        : isCleared
                          ? '已领首通大包，可随时 0 体力重战验招。'
                          : '通关后永久抬升装等、摸鱼台产率与秘境深度。'}
                    </p>
                    {unlockedDungeons.length > 0 ? (
                      <p className="text-emerald-300">解锁高阶猎装：{unlockedDungeons.join(' / ')}</p>
                    ) : null}
                  </div>
                }
              />
              {unlockedDungeons.length > 0 ? (
                <span className="text-emerald-300/90">解锁 · {unlockedDungeons.join(' / ')}</span>
              ) : null}
              <InfoTip
                label={isCleared ? '人间回响' : '待启人间回响'}
                title={`${currentMeta.realmTitle} · 人间回响`}
                tone="stone"
                body={
                  isCleared
                    ? `「${currentMeta.mortalEcho}」`
                    : '破劫后解锁本重境界对应的现实工位逆袭记录。'
                }
              />
            </div>
          </div>

          {/* 天劫雷纹加码（0~3纹自选冲凡/地/天品道基，0体力随时重渡补证！） */}
          <div className="space-y-2 border-b border-white/[0.08] pb-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="font-display text-xs text-amber-200">⚡ 天劫雷纹加码</strong>
                {earnedGrade ? (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      earnedGrade === 'heaven'
                        ? 'bg-amber-400/25 text-amber-200 ring-1 ring-amber-300/50'
                        : earnedGrade === 'earth'
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'bg-white/10 text-stone-300'
                    }`}
                  >
                    已证 · {gradeLabelForOrder(selectedOrder, earnedGrade)}
                  </span>
                ) : null}
                <InfoTip
                  iconOnly
                  title="天劫雷纹与凡/地/天品道基"
                  body="0纹轻松过劫拿大道道果；1~2纹证地品解锁【雷纹超频印（法阵1槽免衰减）】与【破境逆天改命】；3纹证天品无暇道基永久撬开规则总线【4段连携·125%暴走】！已通旧劫随时 0 体力重渡补证。"
                />
              </div>
              <span className="font-mono text-[11px] text-amber-200/85">
                {selectedThunder.gradeTitle} · 敌压 ×{selectedThunder.pressureMult.toFixed(2)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {THUNDER_MARK_SPECS.map((sp) => {
                const active = thunderMarks === sp.marks;
                return (
                  <button
                    key={sp.marks}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setThunderMarks(sp.marks)}
                    className={`btn-tablet px-2.5 py-1 text-[11px] ${
                      sp.marks === 3 ? 'btn-tablet--crimson' : ''
                    }`}
                  >
                    <span>{sp.marks === 0 ? '0纹·顺天' : sp.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-stone-300/85">{selectedThunder.rewardSummary}</p>

            {/* 若身上藏有元婴走私的肉鸽秘宝，可一键勾选携入天劫战！ */}
            {(daoOpen.smuggledBlessings?.length ?? 0) > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                <span className="text-violet-200/90">元婴走私神物：</span>
                {(daoOpen.smuggledBlessings ?? []).map((bid, idx) => {
                  const active = daoOpen.activeSmuggledBlessing === bid;
                  const bName = EXPEDITION_BLESSING_MAP.get(bid)?.name ?? '秘境秘宝残韵';
                  return (
                    <button
                      key={`${bid}_${idx}`}
                      type="button"
                      onClick={() => setPlayer((p) => setActiveSmuggledBlessing(p, active ? undefined : bid))}
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] transition ${
                        active
                          ? 'border-violet-300 bg-violet-500/25 text-violet-100'
                          : 'border-white/15 bg-black/25 text-stone-300 hover:border-violet-400/50'
                      }`}
                    >
                      {active ? `✦ 已携 · ${bName}` : `携入 · ${bName}`}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* 破劫出战按钮（桌面均衡、手机全宽拇指热区！） */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            {onFormation ? (
              <button
                type="button"
                onClick={onFormation}
                className="btn-jade shrink-0 px-3.5 py-2.5 text-xs"
              >
                ❖ 九宫阵盘
              </button>
            ) : null}
            <button
              type="button"
              data-guide-id="guide-ascension-go"
              disabled={!isOpen || !bossChoice}
              onClick={handleChallengeBoss}
              className="btn-seal flex-1 cursor-pointer px-6 py-2.5 text-sm sm:flex-initial sm:min-w-[260px] sm:py-3"
            >
              {!isOpen
                ? '需先渡过前一重天劫'
                : isCleared
                  ? thunderMarks > 0
                    ? `0 体力重渡补证 · ${selectedThunder.label} →`
                    : '0 体力重战验构筑 →'
                  : thunderMarks > 0
                    ? `引 ${thunderMarks} 纹天雷 · 冲${selectedThunder.gradeTitle} →`
                    : `免费迎战 · 渡${currentMeta.tierLabel}天劫 →`}
            </button>
          </div>
        </article>

        {/* 地品及以上解锁：破境逆天改命（盘活沉睡的 6 大 LAW_CONVERTERS，最多任选 2 条免费切！） */}
        {foundation.hasOverclockSeal || activeLaws.length > 0 ? (
          <section className="space-y-2 border-t border-white/[0.08] pt-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <strong className="font-display text-sm text-amber-100">✦ 破境 · 逆天改命</strong>
                <span className="font-mono text-[11px] text-amber-300/90">
                  已铭刻 {activeLaws.length}/2
                </span>
                <InfoTip
                  iconOnly
                  title="破境逆天改命"
                  body="证得地品/天品道基后开启！任选最多 2 条逆天改写器随时免费切换，与《道藏》因果电路同享规则总线。"
                />
              </div>
              {foundation.maxChainDepth > 3 ? (
                <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-[10px] text-amber-200">
                  天品破限 · 4段 125%
                </span>
              ) : (
                <span className="font-mono text-[10px] text-emerald-300">地品超频印生效中</span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LAW_CONVERTERS.map((law) => {
                const picked = activeLaws.includes(law.id);
                return (
                  <button
                    key={law.id}
                    type="button"
                    aria-pressed={picked}
                    onClick={() => {
                      const res = toggleActiveLaw(player, law.id);
                      if (res.ok) {
                        setPlayer({
                          ...res.state,
                          daoOpen: res.state.daoOpen
                            ? { ...res.state.daoOpen, pendingLawReward: false }
                            : res.state.daoOpen,
                        });
                        playSfx('coin');
                      }
                      pushNotice(res.message);
                    }}
                    title={law.detail}
                    className={`btn-tablet px-2.5 py-1 text-[11px] ${
                      picked ? 'btn-tablet--crimson' : ''
                    }`}
                  >
                    <span>{picked ? `✦ ${law.name}` : law.name}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* 每日同种天劫试炼（Daily Seed · 单行极简条） */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <strong className="font-display text-sm text-amber-100">
              ⚡ 每日天劫 · {dailySpec.title}
            </strong>
            <InfoTip
              label={dailySpec.affixName}
              title={`每日同种天劫 · ${dailySpec.affixName}`}
              body={dailySpec.affixBlurb}
              meta={`${dailySpec.day} · 0 体力不限次验构筑`}
            />
            {todayBest ? (
              <span className="font-mono text-[11px] text-emerald-200">
                {todayBest.won ? `${todayBest.bestTurns}回合破` : '待破'} · 因果 {todayBest.bestRuleDamage.toLocaleString()}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleRunDailyTrial}
            className="btn-jade btn-jade--gold shrink-0 px-3.5 py-1.5 text-xs"
          >
            0 体力冲榜 →
          </button>
          {dailyLast && dailyLast.ruleTriggers.length > 0 ? (
            <div className="flex w-full flex-wrap gap-1 pt-0.5">
              {dailyLast.ruleTriggers.slice(0, 4).map((t) => (
                <span key={t.name} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-amber-200">
                  {t.name} ×{t.count}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {/* 双界人间录（单句诗意引文） */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3 text-xs">
          <p className="min-w-0 flex-1 italic text-stone-300/85">
            「{latestEcho ? latestEcho.mortalEcho : '工位没变，你有了另一种活法。'}」
          </p>
          {onReality ? (
            <button
              type="button"
              onClick={onReality}
              className="btn-jade btn-jade--gold shrink-0 px-3 py-1 text-xs"
            >
              双界摸鱼台（×{dojoTier.multiplier.toFixed(2)}）→
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
