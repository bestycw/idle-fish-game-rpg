import {
  ARRIVAL_BY_PRESET,
  companionBindingBeat,
  completeNarrativeOnboarding,
  defaultNarrativePreferences,
  PROLOGUE_BEATS,
  PROLOGUE_SKIP_DEFAULT_PRESET,
  resolveStarterCompanionId,
  skipPrologueToMainline,
  starterCompanionDisplayName,
  whyHistoryBeat,
  type PlayerState,
  type PrologueBeat,
  type PrologueLine,
  type PrologueMood,
  type WorldPreset,
} from '@moyu/game-core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { PrologueLineView } from './prologue/PrologueLineView';
import {
  PrologueTransitionOverlay,
  type PrologueTransitionKind,
} from './prologue/PrologueTransitionOverlay';
import { PrologueGeneratingPlot } from './prologue/PrologueGeneratingPlot';
import { PrologueHeroNameStep } from './prologue/PrologueHeroNameStep';
import {
  ProloguePreferencesStep,
  type PrologueNarrativeProfile,
} from './prologue/ProloguePreferencesStep';
import { usePrologueReveal } from './prologue/usePrologueReveal';

const TRANSITION_MS: Record<PrologueTransitionKind, number> = {
  'flash-white': 520,
  'flash-glitch': 580,
  'fade-void': 720,
};

const STEP_WORLD = 6;
const STEP_ARRIVAL = 8;
const STEP_P10 = 9;
const STEP_HERO_NAME = 10;
const STEP_PREFERENCES = 11;
const STEP_GENERATING = 12;
const STEP_DONE = 13;

const PLOT_GEN_MS = 650;

type PrologueScreenProps = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onComplete: () => void;
  onStartFirstExpedition: (fresh: PlayerState) => void;
};

export function PrologueScreen({ player, setPlayer, onComplete, onStartFirstExpedition }: PrologueScreenProps) {
  const [readFullPrologue, setReadFullPrologue] = useState(false);
  /** V25 极速 3 拍双界摸鱼开场：null=落地页，0/1/2=3 拍极速入界 */
  const [quickIntroBeat, setQuickIntroBeat] = useState<number | null>(null);
  const [quickName, setQuickName] = useState('');
  const companionId = resolveStarterCompanionId(player.seed, player.starterCompanionId);
  const companionName = starterCompanionDisplayName(companionId);
  const [step, setStep] = useState(0);
  /** 当前仅开放仙侠线；位面三选一暂屏蔽，后续再接千人千面 Skill */
  const [preset, setPreset] = useState<WorldPreset | null>(PROLOGUE_SKIP_DEFAULT_PRESET);
  const [heroName, setHeroName] = useState('');
  const [narrativeProfile, setNarrativeProfile] = useState<PrologueNarrativeProfile | null>(null);
  const [transition, setTransition] = useState<PrologueTransitionKind | null>(null);

  useEffect(() => {
    if (step !== STEP_WORLD) return;
    setPreset(PROLOGUE_SKIP_DEFAULT_PRESET);
    setStep(STEP_WORLD + 1);
  }, [step]);

  const progressLabel = useMemo(() => {
    const total = 9;
    if (step < STEP_WORLD) return `序章 · ${step + 1} / ${total}`;
    if (step === STEP_WORLD + 1) return `序章 · 7 / ${total} · 道友绑定`;
    if (step === STEP_ARRIVAL) return `序章 · 8 / ${total} · 初临异界`;
    if (step === STEP_P10) return `序章终幕 · 9 / ${total} · 宿命答疑`;
    if (step === STEP_HERO_NAME) return '序章终幕 · 立道号';
    if (step === STEP_PREFERENCES) return '序章终幕 · 定锚';
    if (step === STEP_GENERATING) return '编织卷一';
    return '';
  }, [step]);

  const advancePlain = useCallback(() => {
    setStep((s) => Math.min(s + 1, STEP_DONE));
  }, []);

  const advanceFromBeat = useCallback(
    (beat: PrologueBeat) => {
      if (transition) return;
      if (beat.transitionOut) {
        setTransition(beat.transitionOut);
        window.setTimeout(() => {
          setTransition(null);
          advancePlain();
        }, TRANSITION_MS[beat.transitionOut!]);
        return;
      }
      advancePlain();
    },
    [advancePlain, transition],
  );

  useEffect(() => {
    if (step !== STEP_GENERATING || !preset || !narrativeProfile || !heroName) return;
    const world = preset;
    const prefs = narrativeProfile.preferences;
    const t = window.setTimeout(() => {
      setPlayer((p) =>
        completeNarrativeOnboarding(p, world, {
          heroName,
          preferences: prefs,
        }),
      );
      onComplete();
    }, PLOT_GEN_MS);
    return () => window.clearTimeout(t);
  }, [step, preset, narrativeProfile, heroName, onComplete, setPlayer]);

  const finalizeQuickStart = (): PlayerState => {
    const base = skipPrologueToMainline(player);
    const resolvedName = quickName.trim() || '云行者';
    return {
      ...base,
      narrative: {
        ...(base.narrative ?? { phase: 'mainline' as const }),
        heroName: resolvedName,
      },
    };
  };

  const skipAll = () => {
    setPlayer(finalizeQuickStart());
    onComplete();
  };

  const transitionLayer = transition ? <PrologueTransitionOverlay kind={transition} /> : null;

  if (!readFullPrologue) {
    if (quickIntroBeat != null) {
      const quickBeats = [
        {
          badge: '双界入场 · 1 / 3 · 凌晨工位',
          title: '23:58 · 需求评审会还没散场',
          lines: [
            '群里又弹出一条 @所有人：「明早九点前把方案改完」。',
            '你揉了揉发酸的眉心，电脑屏幕却在下一秒骤然蓝屏，一道古青色剑芒破屏而出——',
          ],
          cta: '屏息凝神 →',
        },
        {
          badge: '双界入场 · 2 / 3 · 剑芒裂空',
          title: '工位没变，你踏入了山海劫域',
          lines: [
            '现实里一小时，异界已是一场周天吐纳。',
            '抬头望去，一座玄铁古廊已在写字楼窗外铺开——古今名宿【' + companionName + '】正负剑相候。',
          ],
          cta: '迎上前去 →',
        },
        {
          badge: '双界入场 · 3 / 3 · 执剑同行',
          title: `${quickName.trim() || '云行者'} × ${companionName} · 首战将启`,
          lines: [
            '「工位是你的洞府，摸鱼即是吐纳。」',
            '先择一道开局秘宝，亲手打穿玄铁古廊第一战——战利品、洞府灵脉与带薪摸鱼皆在身后展开！',
          ],
          cta: '✦ 执剑入界 · 开启首战 →',
        },
      ] as const;
      const cur = quickBeats[Math.min(quickIntroBeat, quickBeats.length - 1)]!;
      const isLast = quickIntroBeat >= quickBeats.length - 1;
      return (
        <section className="mx-auto flex min-h-[72vh] w-full max-w-lg flex-col items-center justify-center px-4 py-8 text-center">
          <div key={quickIntroBeat} className="folio-frame reveal-up relative w-full overflow-hidden space-y-5 px-6 py-8 sm:px-8 sm:py-10">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono tracking-[0.18em] text-amber-300/85">{cur.badge}</span>
              <button
                type="button"
                onClick={() => onStartFirstExpedition(finalizeQuickStart())}
                className="min-h-[34px] rounded-lg px-2.5 py-1 text-stone-400 transition hover:bg-white/[0.05] hover:text-stone-100"
              >
                跳过 →
              </button>
            </div>
            <div className="space-y-3 py-2 text-left sm:text-center">
              <h2 className="font-display text-xl font-bold tracking-wide text-amber-100 sm:text-2xl">
                {cur.title}
              </h2>
              <div className="space-y-2 text-sm leading-relaxed text-stone-200/95">
                {cur.lines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-center gap-1.5 pt-1" aria-hidden="true">
              {quickBeats.map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all ${
                    i === quickIntroBeat ? 'w-6 bg-amber-300' : i < quickIntroBeat ? 'w-2 bg-amber-300/45' : 'w-2 bg-white/15'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              className="btn-seal w-full py-3 text-sm"
              onClick={() => {
                if (isLast) onStartFirstExpedition(finalizeQuickStart());
                else setQuickIntroBeat(quickIntroBeat + 1);
              }}
            >
              {cur.cta}
            </button>
          </div>
        </section>
      );
    }

    return (
      <section className="mx-auto flex min-h-[72vh] w-full max-w-lg flex-col items-center justify-center px-4 py-8 text-center">
        <div className="folio-frame reveal-up relative w-full overflow-hidden space-y-6 px-6 py-8 sm:px-8 sm:py-10">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_90%_55%_at_50%_0%,rgba(226,185,108,0.12),transparent_62%)]"
            aria-hidden="true"
          />
          <div className="relative z-10 space-y-2.5">
            <span className="vermilion-seal mx-auto h-10 w-10 rounded-lg text-lg" aria-hidden="true">
              仙
            </span>
            <p className="font-mono text-[11px] tracking-[0.26em] text-amber-300/80">
              摸鱼修仙 · 双界独行
            </p>
            <h2 className="font-display text-[18px] font-bold tracking-[0.06em] text-stone-100 sm:text-2xl">
              工位没变，你有了另一种活法。
            </h2>
            <p className="text-xs leading-relaxed text-stone-300/90">
              午夜电脑蓝屏的一瞬，玄铁古廊已在眼前展开——古今名宿神魂应召同行。
              <br />
              你与初始道友【{companionName}】并肩而立，10 秒入界，亲手打响第一战。
            </p>
          </div>

          <div className="relative z-10 flex w-full items-center gap-2 rounded-lg border border-amber-400/40 bg-[#0b171c] px-3.5 py-1.5 focus-within:border-amber-300/80">
            <span className="shrink-0 text-xs text-stone-400">道号</span>
            <input
              type="text"
              maxLength={12}
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="默认：云行者（最多 12 字）"
              aria-label="修士道号"
              className="min-h-[34px] w-full appearance-none !border-0 !bg-transparent py-1 text-center font-display text-sm text-stone-100 !shadow-none placeholder:text-stone-500 focus:outline-none focus:ring-0"
            />
          </div>

          <div className="relative z-10 space-y-2.5 pt-1">
            <button
              type="button"
              className="btn-seal w-full py-3 text-sm"
              onClick={() => setQuickIntroBeat(0)}
            >
              提剑入界 · 开启首战 →
            </button>
            <button
              type="button"
              className="btn-jade w-full py-2.5 text-xs"
              onClick={() => setReadFullPrologue(true)}
            >
              细读完整双界序章（9 幕职场修仙剧情）
            </button>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 pt-0.5 text-xs">
              <button
                type="button"
                className="min-h-[34px] rounded-lg px-3 py-1.5 text-stone-400 transition hover:bg-white/[0.04] hover:text-stone-200"
                onClick={() => onStartFirstExpedition(finalizeQuickStart())}
              >
                跳过开场 · 直入首战
              </button>
              <button
                type="button"
                className="min-h-[34px] rounded-lg px-3 py-1.5 text-stone-400 transition hover:bg-white/[0.04] hover:text-stone-200"
                onClick={skipAll}
              >
                直入仙途主庭
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (step < STEP_WORLD) {
    const beat = PROLOGUE_BEATS[step];
    return (
      <>
        {transitionLayer}
        <ScriptBeat
          progressLabel={progressLabel}
          beat={beat}
          stepKey={`beat-${beat.id}`}
          onSkip={skipAll}
          continueLabel={beat.continueLabel ?? '继续'}
          onContinue={() => advanceFromBeat(beat)}
        />
      </>
    );
  }

  const world = preset ?? PROLOGUE_SKIP_DEFAULT_PRESET;

  if (step === STEP_WORLD + 1) {
    const beat = companionBindingBeat(companionName);
    return (
      <ScriptBeat
        progressLabel={progressLabel}
        beat={beat}
        stepKey={`beat-${beat.id}-${world}-${companionId}`}
        onSkip={skipAll}
        continueLabel="行，入队"
        onContinue={advancePlain}
      />
    );
  }

  if (step === STEP_ARRIVAL) {
    const arrival = ARRIVAL_BY_PRESET[world];
    return (
      <ScriptBeat
        progressLabel={progressLabel}
        beat={{
          id: 'p08',
          title: arrival.place,
          hook: arrival.hook,
          mood: arrival.mood,
          lines: arrival.lines,
        }}
        stepKey={`arrival-${world}`}
        onSkip={skipAll}
        continueLabel="继续"
        onContinue={advancePlain}
      />
    );
  }

  if (step === STEP_ARRIVAL + 1) {
    const beat = whyHistoryBeat(companionName);
    return (
      <ScriptBeat
        progressLabel={progressLabel}
        beat={beat}
        stepKey={`beat-${beat.id}-final-${companionId}`}
        onSkip={skipAll}
        continueLabel={beat.continueLabel ?? '提剑入界'}
        onContinue={() => {
          // 无论开屏是否改过道号，直接沿用开屏道号（默认云行者）不再二次弹窗重复索要道号！
          setHeroName(quickName.trim() || '云行者');
          setNarrativeProfile({ preferences: defaultNarrativePreferences(world) });
          setStep(STEP_GENERATING);
        }}
        footer={
          <p className="mt-2 text-center font-mono text-[11px] text-amber-300/75">
            ✦ 山海劫域 · 命格已定 ✦
          </p>
        }
      />
    );
  }

  if (step === STEP_HERO_NAME) {
    return (
      <>
        {transitionLayer}
        <PrologueFrame
          mood="void"
          progressLabel={progressLabel}
          onSkip={skipAll}
          title=""
          hideContinue
          hideSkip
        >
          <PrologueHeroNameStep
            initialName={quickName || heroName}
            onContinue={(name) => {
              setHeroName(name);
              setNarrativeProfile({ preferences: defaultNarrativePreferences(world) });
              setStep(STEP_GENERATING);
            }}
          />
        </PrologueFrame>
      </>
    );
  }

  if (step === STEP_PREFERENCES) {
    return (
      <>
        {transitionLayer}
        <PrologueFrame
          mood="void"
          progressLabel={progressLabel}
          onSkip={skipAll}
          title="叙事定参"
          hideContinue
        >
          <ProloguePreferencesStep
            heroName={heroName}
            worldPreset={preset ?? PROLOGUE_SKIP_DEFAULT_PRESET}
            onConfirm={(profile) => {
              setNarrativeProfile(profile);
              setStep(STEP_GENERATING);
            }}
          />
        </PrologueFrame>
      </>
    );
  }

  if (step === STEP_GENERATING) {
    return (
      <>
        {transitionLayer}
        <PrologueFrame
          mood="glitch"
          progressLabel={progressLabel}
          onSkip={skipAll}
          title="编织卷一主线"
          hideContinue
        >
          <PrologueGeneratingPlot heroName={heroName} />
        </PrologueFrame>
      </>
    );
  }

  return null;
}

function ScriptBeat({
  beat,
  stepKey,
  progressLabel,
  onSkip,
  continueLabel,
  onContinue,
  footer,
}: {
  beat: PrologueBeat;
  stepKey: string;
  progressLabel: string;
  onSkip: () => void;
  continueLabel: string;
  onContinue: () => void;
  footer?: React.ReactNode;
}) {
  const { revealed, revealAll, complete } = usePrologueReveal(
    beat.lines.length,
    stepKey,
    beat.revealMs,
  );

  const onTapBody = () => {
    if (!complete) revealAll();
  };

  return (
    <PrologueFrame
      mood={beat.mood}
      stepKey={stepKey}
      progressLabel={progressLabel}
      onSkip={onSkip}
      title={beat.title}
      hook={beat.hook}
      hideContinue={!complete}
      continueLabel={continueLabel}
      onContinue={onContinue}
      onTapBody={onTapBody}
      tapHint={complete ? undefined : '点击文稿 · 一次性显示本页'}
    >
      <PrologueScript lines={beat.lines} revealed={revealed} pageInstant={complete} />
      {footer}
    </PrologueFrame>
  );
}

function PrologueScript({
  lines,
  revealed,
  pageInstant,
}: {
  lines: PrologueLine[];
  revealed: number;
  pageInstant: boolean;
}) {
  const typingIndex = pageInstant ? -1 : revealed - 1;
  return (
    <div className="space-y-3">
      {lines.map((line, i) => (
        <PrologueLineView
          key={`${line.kind}-${i}-${line.text.slice(0, 12)}`}
          line={line}
          visible={i < revealed}
          index={i}
          emphasisTyping={i === typingIndex && line.kind === 'emphasis'}
          pageInstant={pageInstant}
        />
      ))}
    </div>
  );
}

function PrologueFrame({
  title,
  hook,
  mood,
  stepKey,
  progressLabel,
  children,
  continueLabel,
  onContinue,
  onSkip,
  hideContinue,
  hideSkip,
  onTapBody,
  tapHint,
}: {
  title: string;
  hook?: string;
  mood?: PrologueMood;
  stepKey?: string;
  progressLabel: string;
  children: React.ReactNode;
  continueLabel?: string;
  onContinue?: () => void;
  onSkip: () => void;
  hideContinue?: boolean;
  hideSkip?: boolean;
  onTapBody?: () => void;
  tapHint?: string;
}) {
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="font-mono text-[10px] tracking-[0.14em] text-amber-300/85">{progressLabel}</p>
        {!hideSkip ? (
          <button
            type="button"
            onClick={onSkip}
            className="min-h-[32px] shrink-0 rounded px-2.5 py-1 font-mono text-[11px] text-stone-300 hover:bg-white/[0.04] hover:text-foreground"
          >
            跳过序章
          </button>
        ) : null}
      </div>

      <article
        key={stepKey}
        className={cn(
          'prologue-frame prologue-page-enter relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border px-4 py-4 sm:px-5 sm:py-5',
          mood === 'office' && 'prologue-mood-office border-slate-500/30',
          mood === 'glitch' && 'prologue-mood-glitch border-fuchsia-400/40',
          mood === 'void' && 'prologue-mood-void border-indigo-400/35',
          (mood === 'world' || !mood) && 'prologue-mood-world border-amber-500/30',
        )}
      >
        {mood === 'glitch' ? (
          <div className="prologue-scanlines pointer-events-none absolute inset-0 rounded-xl opacity-[0.35]" aria-hidden />
        ) : null}
        {mood === 'void' ? (
          <div className="prologue-void-vignette pointer-events-none absolute inset-0 rounded-xl" aria-hidden />
        ) : null}
        {hook ? (
          <p className="prologue-hook relative z-[1] border-l-2 border-primary/50 pl-3 font-display text-sm leading-snug text-primary/95 sm:text-base">
            {hook}
          </p>
        ) : null}
        {title ? (
          <h2
            className={cn(
              'prologue-chapter-title relative z-[1] font-display text-xl tracking-wide text-foreground sm:text-2xl',
              hook ? 'mt-3' : undefined,
            )}
          >
            {title}
          </h2>
        ) : null}

        <div
          role={onTapBody ? 'button' : undefined}
          tabIndex={onTapBody ? 0 : undefined}
          onClick={onTapBody}
          onKeyDown={
            onTapBody
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onTapBody();
                  }
                }
              : undefined
          }
          className={cn(
            'prologue-scroll relative z-[1] min-h-0 flex-1 overflow-y-auto overscroll-contain text-left outline-none',
            title || hook ? 'mt-4' : 'flex flex-col justify-center',
          )}
        >
          {children}
        </div>

        {tapHint ? (
          <p className="mt-2 text-center font-mono text-[9px] tracking-widest text-muted-foreground/80 animate-pulse">
            {tapHint}
          </p>
        ) : null}

        {!hideContinue ? (
          <button
            type="button"
            onClick={onContinue}
            className="prologue-continue-in mt-3 w-full rounded-xl bg-primary py-3 text-center text-sm font-medium text-primary-foreground shadow-lg shadow-primary/25 hover:brightness-110"
          >
            {continueLabel}
          </button>
        ) : null}
      </article>
    </div>
  );
}
