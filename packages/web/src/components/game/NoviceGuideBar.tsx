import {
  claimNoviceGuideStep,
  getNoviceGuideView,
  type NoviceGuideStepId,
  type NoviceGuideTarget,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { playSfx } from '@/lib/sfx';

const STEP_BEACON_META: Record<
  NoviceGuideStepId,
  { anchorIds: readonly string[]; callouts: Record<string, string>; shortGoal: string }
> = {
  guide_1_dojo: {
    anchorIds: ['guide-dojo-rest'],
    callouts: { 'guide-dojo-rest': '点这里 · 免费领启动修为与经验丹' },
    shortGoal: '点「带薪小憩」或「开启吐纳」',
  },
  guide_2_artifact: {
    anchorIds: ['guide-artifact-awaken'],
    callouts: { 'guide-artifact-awaken': '点这里 · 免费铸就本命法宝' },
    shortGoal: '点击「滴血认主」铸就法宝',
  },
  guide_3_grow: {
    anchorIds: ['guide-char-grow', 'guide-char-level', 'guide-char-first'],
    callouts: {
      'guide-char-grow': '点这里 · 耗修为修炼一层',
      'guide-char-level': '点这里 · 服经验丹升 1 级',
      'guide-char-first': '点主角进详情 · 顶部即可修炼/升级',
    },
    shortGoal: '在道友详情点「修炼」或「升 1 级」',
  },
  guide_4_expedition: {
    anchorIds: ['guide-expedition-enter'],
    callouts: { 'guide-expedition-enter': '点这里 · 踏入盾鸣古廊打首战' },
    shortGoal: '踏入「盾鸣古廊」推进 1 层',
  },
  guide_5_causal: {
    anchorIds: ['guide-codex-law'],
    callouts: { 'guide-codex-law': '点这里 · 装配首条因果法阵' },
    shortGoal: '在《道藏》装配 1 条因果法阵',
  },
  guide_6_aspect: {
    anchorIds: ['guide-gacha-aspect'],
    callouts: { 'guide-gacha-aspect': '唤醒名宿残魂 · 到道友页附体' },
    shortGoal: '唤醒并附体 1 尊名宿法相',
  },
  guide_7_ascension: {
    anchorIds: ['guide-ascension-go'],
    callouts: { 'guide-ascension-go': '点这里 · 突破第 1 重雷劫' },
    shortGoal: '突破第 1 重破劫（赠血煞魔珠）',
  },
  guide_8_treasure: {
    anchorIds: ['guide-treasure-infuse'],
    callouts: { 'guide-treasure-infuse': '点「祭炼法宝」· 永久解锁神通' },
    shortGoal: '祭炼天材地宝或喂法宝至 Lv.5',
  },
};

/**
 * 网游级「仙途引路」强牵引引导系统：
 * 1) 顶部极简任务追踪带：始终只突出当前 1 件事 + 一键跳转 + 红印领奖
 * 2) 实景呼吸光圈 + 浮动指向气泡：跳到目标页后，直接锁定当前该点的具体按钮并给出一句动作提示
 * 3) 8 步走完自动功成身退消失，也可随时收起/展开总览
 */
export function NoviceGuideBar({
  player,
  setPlayer,
  onNavigate,
  pushNotice,
}: {
  player: PlayerState;
  setPlayer: Dispatch<SetStateAction<PlayerState>>;
  onNavigate: (target: NoviceGuideTarget) => void;
  pushNotice: (msg: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [beacon, setBeacon] = useState<{ rect: DOMRect; callout: string } | null>(null);

  const view = getNoviceGuideView(player);
  const cur = view.currentStep;
  const beaconMeta = cur ? STEP_BEACON_META[cur.id] : null;
  const beaconKey =
    !view.completedAll && cur && !cur.ready && !expanded && !minimized ? cur.id : null;

  useEffect(() => {
    const clearPrev = () => {
      document.querySelectorAll('[data-guide-active="true"]').forEach((el) => {
        el.removeAttribute('data-guide-active');
      });
    };

    if (!beaconKey) {
      clearPrev();
      setBeacon(null);
      return;
    }

    const meta = STEP_BEACON_META[beaconKey];
    const syncTarget = () => {
      clearPrev();
      let matchedEl: HTMLElement | null = null;
      let matchedId: string | null = null;
      for (const id of meta.anchorIds) {
        const el = document.querySelector<HTMLElement>(`[data-guide-id="${id}"]`);
        if (!el) continue;
        if (el instanceof HTMLButtonElement && el.disabled) continue;
        const rect = el.getBoundingClientRect();
        const visible =
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 48 &&
          rect.top < window.innerHeight - 40;
        if (visible) {
          matchedEl = el;
          matchedId = id;
          break;
        }
      }
      if (!matchedEl || !matchedId) {
        setBeacon(null);
        return;
      }
      matchedEl.setAttribute('data-guide-active', 'true');
      setBeacon({
        rect: matchedEl.getBoundingClientRect(),
        callout: meta.callouts[matchedId] ?? meta.shortGoal,
      });
    };

    syncTarget();
    const obs = new MutationObserver(() => syncTarget());
    obs.observe(document.body, { childList: true, subtree: true, attributes: false });
    window.addEventListener('scroll', syncTarget, true);
    window.addEventListener('resize', syncTarget);
    const timer = window.setInterval(syncTarget, 450);

    return () => {
      obs.disconnect();
      window.removeEventListener('scroll', syncTarget, true);
      window.removeEventListener('resize', syncTarget);
      window.clearInterval(timer);
      clearPrev();
    };
  }, [beaconKey]);

  if (view.completedAll || !cur) return null;

  const handleClaim = (id: NoviceGuideStepId) => {
    const res = claimNoviceGuideStep(player, id);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('win');
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  if (minimized) {
    return (
      <div className="flex items-center justify-end border-b border-white/[0.06] bg-[#0e1b20]/85 px-3 py-1 text-[11px]">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="inline-flex items-center gap-1.5 text-amber-200/90 hover:text-amber-100"
        >
          <span>✦ 仙途引路 {view.claimedCount}/{view.totalCount}</span>
          {view.readyCount > 0 ? (
            <span className="vermilion-seal rounded px-1.5 py-0.5 text-[10px]">
              {view.readyCount}可领
            </span>
          ) : null}
          <span className="opacity-70">展开 ▾</span>
        </button>
      </div>
    );
  }

  const pct = Math.round((view.claimedCount / view.totalCount) * 100);
  const onTargetScreen = Boolean(beacon);

  return (
    <>
      <div className="relative z-30 border-b border-amber-400/25 bg-gradient-to-r from-[#14242b]/96 via-[#192931]/96 to-[#121f25]/96">
        {/* 细进度流金丝线 */}
        <div className="h-[2px] w-full bg-white/[0.05]">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* 单行极简任务追踪条 */}
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-1.5 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                cur.ready
                  ? 'vermilion-seal animate-pulse'
                  : 'border border-amber-400/50 bg-amber-500/18 text-amber-200'
              }`}
            >
              {cur.ready ? '✦ 可领' : `任务 ${cur.order}/${view.totalCount}`}
            </span>
            <strong className="shrink-0 font-display text-xs text-amber-100 sm:text-sm">
              {cur.title}
            </strong>
            <span className="min-w-0 truncate text-[11px] text-stone-300/90">
              {cur.ready
                ? `已达成 · 领 ${cur.rewardLabel}`
                : beaconMeta?.shortGoal ?? cur.actionHint}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {cur.ready ? (
              <button
                type="button"
                onClick={() => handleClaim(cur.id)}
                className="btn-seal guide-beacon-btn px-3 py-1 text-[11px] sm:px-3.5 sm:text-xs"
              >
                ✦ 领奖
              </button>
            ) : !onTargetScreen ? (
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setExpanded(false);
                  onNavigate(cur.target);
                }}
                className="btn-gilt guide-beacon-btn px-2.5 py-1 text-[11px] sm:px-3 sm:text-xs"
              >
                {cur.targetLabel} →
              </button>
            ) : (
              <span className="hidden rounded border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200 sm:inline">
                👇 见下方高亮
              </span>
            )}
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              className="btn-subtle px-2 py-1 text-[11px]"
              title="查看八步入道全路线"
            >
              <span className="hidden sm:inline">总览 </span>
              <span>{expanded ? '▲' : '▾'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                setMinimized(true);
              }}
              className="hidden px-1 text-[11px] text-stone-400 hover:text-stone-200 sm:inline"
              aria-label="暂时收起引路条"
              title="暂时收起"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 展开：八步路线总览 */}
        {expanded ? (
          <div className="absolute inset-x-0 top-full z-40 border-b border-amber-400/25 bg-[#0d191e]/98 shadow-2xl backdrop-blur-md">
            <div className="mx-auto max-w-6xl space-y-2.5 px-3 py-3 sm:px-5 sm:py-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <strong className="font-display text-sm text-amber-100">仙途引路 · 八步入道</strong>
                  <span className="font-mono text-[11px] text-amber-300/85">
                    {view.claimedCount}/{view.totalCount}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="btn-subtle px-2.5 py-0.5 text-[11px]"
                >
                  收起
                </button>
              </div>

              <div className="divide-y divide-white/[0.06] border-y border-white/[0.07] max-h-[60vh] overflow-y-auto lg:grid lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
                {view.steps.map((step) => {
                  const isFocus = step.id === cur.id;
                  return (
                    <div
                      key={step.id}
                      className={`flex items-center justify-between gap-3 py-2.5 text-xs lg:border-b lg:border-white/[0.06] ${
                        step.claimed
                          ? 'opacity-55'
                          : isFocus
                            ? 'border-l-2 border-l-amber-400 pl-2.5'
                            : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <strong className="font-display text-xs text-amber-100">
                            {step.claimed ? '✓ ' : `${step.order}. `}
                            {step.title}
                          </strong>
                          <span className="truncate text-[10px] text-amber-200/80">
                            {step.rewardLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-stone-400">
                          {STEP_BEACON_META[step.id].shortGoal}
                        </p>
                      </div>
                      {step.claimed ? (
                        <span className="shrink-0 text-[10px] text-emerald-300">已领</span>
                      ) : step.ready ? (
                        <button
                          type="button"
                          onClick={() => handleClaim(step.id)}
                          className="btn-seal shrink-0 px-2.5 py-0.5 text-[10px]"
                        >
                          领奖
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            playSfx('click');
                            setExpanded(false);
                            onNavigate(step.target);
                          }}
                          className="btn-jade shrink-0 px-2.5 py-0.5 text-[10px]"
                        >
                          前往 →
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* 实景按钮浮动指向气泡（锁定目标按钮，像网游新手指引一样直指该点哪！） */}
      {beacon
        ? createPortal(
            <div
              className="guide-float-tip pointer-events-none fixed z-[60]"
              style={{
                left: Math.max(
                  12,
                  Math.min(
                    window.innerWidth - 220,
                    beacon.rect.left + beacon.rect.width / 2 - 104,
                  ),
                ),
                top: beacon.rect.top > 108 ? beacon.rect.top - 40 : beacon.rect.bottom + 10,
              }}
            >
              <div className="flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-[#12232b]/95 px-3 py-1 text-[11px] font-semibold text-amber-100 shadow-[0_8px_24px_rgba(245,158,11,0.38)] backdrop-blur-md">
                <span className="text-amber-300">{beacon.rect.top > 108 ? '👇' : '👆'}</span>
                <span className="whitespace-nowrap">{beacon.callout}</span>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
