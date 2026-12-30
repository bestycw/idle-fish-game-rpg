import {
  CULTIVATION_NODES_PER_TIER,
  NATAL_ARTIFACT_FORM_MAP,
  breakthroughCost,
  breakthroughLabel,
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
  levelCapForTier,
  levelUpWithExpPills,
  normalizeAffinities,
  normalizeFormation,
  normalizeNatalArtifact,
  partnerOverview,
  previewPillLevelUp,
  quickIdleDojo,
  resolveArtifactTemperament,
  startIdleDojo,
  totalTreasureCount,
  tryBreakthrough,
  tryCultivateNode,
  worldFrontier,
  type GameAct,
  type NoviceGuideTarget,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { InfoTip } from '@/components/game/InfoTip';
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

const ACT_DOTS: readonly { act: GameAct; label: string }[] = [
  { act: 1, label: '一·初入仙途' },
  { act: 2, label: '二·辟府铸宝' },
  { act: 3, label: '三·悟道编阵' },
  { act: 4, label: '四·万法归宗' },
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

  const onDojoQuick = () => {
    const res = quickIdleDojo(player, Date.now());
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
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
              <span className="font-mono text-xs text-amber-200/85">
                战力 <b className="text-amber-100">{power}</b>
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                Lv{heroProg.level}/{levelCap} · 修为 <b className="text-stone-200">{xiuwei}</b>
              </span>
            </div>

            <div>
              <h2 className="font-display text-2xl font-bold tracking-[0.12em] text-amber-100 sm:text-3xl">
                {heroName}
              </h2>
              <p className="mt-1 text-xs italic text-stone-300/85">
                「{echoQuote}」
              </p>
            </div>

            {/* 原地一步修炼/升级/调阵（不切页即可变强！） */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 sm:justify-start">
              <button
                type="button"
                data-guide-id="guide-char-grow"
                disabled={!canCultOrBreak}
                onClick={onCultivateOrBreak}
                className={
                  canCultOrBreak
                    ? 'btn-gilt cursor-pointer px-3.5 py-1.5 text-xs'
                    : 'btn-subtle px-3.5 py-1.5 text-xs opacity-50'
                }
              >
                {nodesFull ? `🔥 破境 (${cultCost}修为)` : `✦ 吐纳修炼 (${cultCost}修为)`}
              </button>
              <button
                type="button"
                data-guide-id="guide-char-level"
                disabled={!pill1.ready}
                onClick={onLevelUp}
                className={
                  pill1.ready
                    ? 'btn-jade btn-jade--gold cursor-pointer px-3 py-1.5 text-xs'
                    : 'btn-subtle px-3 py-1.5 text-xs opacity-50'
                }
                title={pill1.costLine}
              >
                ↑ 升 1 级
              </button>
              <button
                type="button"
                onClick={onOpenFormation}
                className="btn-jade px-3 py-1.5 text-xs"
              >
                ❖ 九宫阵盘
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
       * 二、唯一焦点「天命主印」（当前最值得做的 1 件事）
       * ═══════════════════════════════════════════════════════════════════════ */}
      {curStep ? (
        <section
          className={`folio-frame reveal-up px-4 py-3.5 sm:px-5 sm:py-4 ${
            curStep.ready ? 'folio-frame--crimson' : ''
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-amber-300">
                  仙途第 {curStep.order}/{guide.totalCount} 步
                </span>
                <strong className="font-display text-base font-bold text-amber-100">
                  {curStep.title}
                </strong>
                <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200">
                  赠 {curStep.rewardLabel}
                </span>
              </div>
              <p className="text-xs text-stone-300/90">{curStep.actionHint}</p>
            </div>

            {curStep.ready ? (
              <button
                type="button"
                onClick={onClaimGuide}
                className="btn-seal shrink-0 cursor-pointer px-5 py-2 text-xs sm:text-sm"
              >
                ✦ 领取天命奖励 →
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  onNavigate(curStep.target);
                }}
                className="btn-seal shrink-0 cursor-pointer px-5 py-2 text-xs sm:text-sm"
              >
                {curStep.targetLabel} →
              </button>
            )}
          </div>
        </section>
      ) : (
        <section
          className={`folio-frame reveal-up px-4 py-3.5 sm:px-5 sm:py-4 ${
            endgameCallout.crimson ? 'folio-frame--crimson' : ''
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-0.5">
              <span className="text-[11px] font-medium text-amber-300/85">
                {endgameCallout.eyebrow}
              </span>
              <h3 className="font-display text-base font-bold text-amber-100">
                {endgameCallout.title}
              </h3>
              <p className="text-xs text-stone-300/85">{endgameCallout.sub}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                playSfx('click');
                onNavigate(endgameCallout.target);
              }}
              className="btn-seal shrink-0 cursor-pointer px-5 py-2 text-xs sm:text-sm"
            >
              {endgameCallout.cta}
            </button>
          </div>
        </section>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
       * 三、双界灵脉（第二幕起自动现身 · 首页一键收菜，告别翻二级菜单）
       * ═══════════════════════════════════════════════════════════════════════ */}
      {progression.features.idleDojo ? (
        <section className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4 text-xs">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-display text-sm text-amber-100">双界摸鱼灵脉</strong>
              <span className="font-mono text-[11px] text-emerald-300">
                {dojo.active ? `吐纳中 · ×${dojo.effectiveMultiplier.toFixed(2)}` : '待接通'}
              </span>
              <InfoTip
                iconOnly
                title="双界摸鱼灵脉"
                body="离线或切老板键期间持续积蓄灵石、修为与悟道印，随破劫飞升重数与道心阶位永久放大倍率。"
              />
            </div>
            <div className="font-mono text-[11px] text-stone-300/90">
              {dojo.readyHours > 0 ? (
                <>
                  可收 灵石 <b className="text-amber-200">+{dojo.pendingYield.gold}</b> · 修为{' '}
                  <b className="text-emerald-300">+{dojo.pendingYield.xiuwei}</b>
                  {dojo.pendingYield.daoSeals > 0 ? ` · 悟道印 +${dojo.pendingYield.daoSeals}` : ''}
                </>
              ) : dojo.active ? (
                `每时辰产 灵石 +${dojo.hourlyYield.gold} · 修为 +${dojo.hourlyYield.xiuwei}（距下轮 ${Math.max(1, Math.ceil(dojo.nextMs / 60_000))} 分钟）`
              ) : (
                '点击右侧接通灵脉，上班离线也能稳涨修为与灵石'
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
                  ? 'btn-gilt cursor-pointer px-3.5 py-1.5 text-xs'
                  : 'btn-subtle px-3.5 py-1.5 text-xs opacity-55'
              }
            >
              {!dojo.active ? '开启灵脉吐纳' : dojo.readyHours > 0 ? '✦ 收取灵脉' : '灵气蓄积中'}
            </button>
            <button
              type="button"
              data-guide-id="guide-dojo-rest"
              disabled={dojo.quickLeft <= 0}
              onClick={onDojoQuick}
              className="btn-jade btn-jade--gold px-3 py-1.5 text-xs"
            >
              带薪小憩 ({dojo.quickLeft}/{dojo.quickLimit})
            </button>
          </div>
        </section>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════════
       * 四、出战阵容 × 本命法宝（无框实景陈列）
       * ═══════════════════════════════════════════════════════════════════════ */}
      <section className="space-y-3 border-t border-white/[0.08] pt-4">
        <div className="flex items-center justify-between text-xs">
          <strong className="font-display text-sm text-amber-100">随战道友</strong>
          {progression.features.natalArtifact ? (
            <button
              type="button"
              onClick={() => onNavigate('workshop:artifact')}
              className="inline-flex items-center gap-1.5 text-xs text-amber-200/90 hover:text-amber-100 hover:underline"
            >
              {artifact && artifactForm ? (
                <>
                  <span>本命·{artifactForm.shortLabel}</span>
                  <span className="font-mono text-[11px] text-amber-300">Lv.{artifact.level}</span>
                  {artifactTemp ? <span className="text-[10px] text-emerald-300">· {artifactTemp.name}</span> : null}
                </>
              ) : (
                <span className="font-semibold text-amber-300">✦ 本命器胚待滴血认主 →</span>
              )}
            </button>
          ) : null}
        </div>

        <div className="no-scrollbar flex items-stretch gap-2 overflow-x-auto pb-0.5 sm:grid sm:grid-cols-5 sm:gap-0 sm:divide-x sm:divide-white/[0.07]">
          {squad.map((m) => {
            const mounted = progression.features.soulAspects
              ? getMountedSoulAspect(player, m.template.id)
              : null;
            return (
              <button
                key={m.template.id}
                type="button"
                onClick={() => onOpenCharacter(m.template.id)}
                className="group flex min-w-[126px] shrink-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.04] sm:min-w-0 sm:rounded-none sm:px-3"
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-amber-400/30 bg-[#112025] font-display text-base group-hover:border-amber-400/60 ${rarityNameTone(
                    m.template.rarity,
                  )}`}
                >
                  {m.template.name.slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-xs text-amber-100">{m.template.name}</strong>
                  <span className="block truncate font-mono text-[10px] text-muted-foreground">
                    {mounted ? mounted.def.shortTitle : `Lv${m.progress.level} · ★${m.progress.star}`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
       * 五、四幕揭幕脉络（第 4 幕全开后自动功成身退）
       * ═══════════════════════════════════════════════════════════════════════ */}
      {progression.act < 4 ? (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            {ACT_DOTS.map((dot) => {
              const reached = progression.act >= dot.act;
              const current = progression.act === dot.act;
              return (
                <span
                  key={dot.act}
                  className={
                    current
                      ? 'font-semibold text-amber-200'
                      : reached
                        ? 'text-emerald-300/80'
                        : 'text-stone-500'
                  }
                >
                  {reached && !current ? '✓ ' : current ? '✦ ' : '· '}
                  {dot.label}
                </span>
              );
            })}
          </div>
          {progression.nextActHint ? (
            <span className="text-stone-400">下一幕：{progression.nextActHint}</span>
          ) : null}
        </footer>
      ) : null}
    </div>
  );
}
