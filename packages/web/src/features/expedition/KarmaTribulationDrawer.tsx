import {
  CORRUPTED_DEMON_PART_MAP,
  EXPEDITION_BLESSING_MAP,
  HEART_DEMON_REWARDS,
  HEAVENLY_TREASURE_MAP,
  KARMA_DEMON_THRESHOLD,
  KARMA_MAX_HEAT,
  KARMA_PACIFY_DROP,
  KARMA_PACIFY_GOLD,
  KARMA_STOKE_GAIN,
  KARMA_TIERS,
  MAX_DAO_HEART_CLEARS,
  challengeHeartDemon,
  claimStrippedDemonPart,
  getGameProgression,
  getKarmaView,
  inspectLivingDemonCounter,
  normalizeDaoOpen,
  pacifyKarmaHeat,
  setActiveSmuggledBlessing,
  stokeKarmaHeat,
  type BattleState,
  type CorruptedDemonPartId,
  type PlayerState,
} from '@moyu/game-core';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { playSfx } from '@/lib/sfx';
import { InfoTip } from '@/components/game/InfoTip';
import { ExpeditionMiniBattleModal } from './ExpeditionMiniBattleModal';

export function KarmaTribulationDrawer({
  player,
  setPlayer,
  pushNotice,
  onClose,
}: {
  player: PlayerState;
  setPlayer: Dispatch<SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
  onClose: () => void;
}) {
  const [demonBattle, setDemonBattle] = useState<{ battle: BattleState; title: string } | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [claimedPartName, setClaimedPartName] = useState<string | null>(null);

  useDialogKeyboard(!replayOpen, onClose);

  const view = getKarmaView(player);
  const { state, tier, demonReady, nextAffix } = view;
  const daoOpen = normalizeDaoOpen(player.daoOpen);
  const smuggledList = daoOpen.smuggledBlessings ?? [];
  const activeSmuggled = daoOpen.activeSmuggledBlessing;
  const counterLaw = inspectLivingDemonCounter(player);
  const pendingStrips = state.pendingStripChoices ?? [];
  const pct = Math.min(100, Math.round((state.heat / KARMA_MAX_HEAT) * 100));

  const onClaimStrip = (partId: CorruptedDemonPartId) => {
    const res = claimStrippedDemonPart(player, partId);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('win');
      setClaimedPartName(CORRUPTED_DEMON_PART_MAP.get(partId)?.name ?? '魔化零件');
    }
    pushNotice(res.message);
  };

  const onStoke = () => {
    const res = stokeKarmaHeat(player);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const onPacify = () => {
    const res = pacifyKarmaHeat(player);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const onChallengeDemon = () => {
    const res = challengeHeartDemon(player);
    if (res.ok) {
      setPlayer(res.state);
      playSfx(res.won ? 'win' : 'crit');
      if (res.battle) {
        setDemonBattle({
          battle: res.battle,
          title: `活体心魔劫 · 第${state.demonClears + 1}重（${res.affix?.name ?? nextAffix.name}）`,
        });
        setReplayOpen(true);
      }
    }
    pushNotice(res.message);
  };

  const last = state.lastDemonRecord;
  const lastTreasureName = last?.treasureId ? HEAVENLY_TREASURE_MAP.get(last.treasureId)?.name : undefined;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="天机劫盘 · 心魔劫"
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="folio-frame reveal-up max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-[#0f171d] p-4 shadow-2xl sm:p-6 space-y-4"
          onClick={(e) => e.stopPropagation()}
        >
          {/* 卷首 */}
          <header className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-bold tracking-[0.1em] text-amber-100">
                  天机劫盘 · 心魔劫
                </h2>
                <InfoTip
                  iconOnly
                  title="天机劫气与心魔劫"
                  body="秘境凯旋与加码深入会抬升劫气，折戟自动回落 -18。高劫气大幅提升秘境收益与天材地宝掉率；劫气 ≥ 90 可 0 体力直面当前阵容镜像心魔，斩魔后劫气归零并永久涨道心。"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-200/85">
                <span>
                  永久道心 <b className="font-mono">{state.demonClears}/{MAX_DAO_HEART_CLEARS}</b> 重
                </span>
                {view.daoHeartStatBonusPct > 0 ? (
                  <span className="font-mono text-emerald-300">
                    全队 +{view.daoHeartStatBonusPct}% · 摸鱼道场 +{view.daoHeartDojoBonusPct}%
                  </span>
                ) : null}
                {state.lucidRunsLeft > 0 ? (
                  <InfoTip
                    label={`✦ 道心通明 ×${state.lucidRunsLeft}`}
                    title="道心通明"
                    tone="emerald"
                    body="下趟秘境开局全队 +20 灵气、+12% 护盾，并赠 +1 次免费洗签。"
                  />
                ) : null}
              </div>
            </div>
            <button type="button" onClick={onClose} className="btn-subtle px-3 py-1 text-xs">
              关闭
            </button>
          </header>

          {/* 1. 天机劫气气压条 + 四档悬浮/点击印点 */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <strong className="font-display text-base text-amber-100">{tier.label}</strong>
                <span className="font-mono text-sm font-bold text-rose-300">
                  {state.heat}/{KARMA_MAX_HEAT}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                {KARMA_TIERS.map((t) => {
                  const active = t.id === tier.id;
                  return (
                    <InfoTip
                      key={t.id}
                      label={
                        <span className={active ? 'font-bold text-amber-200' : 'text-stone-400'}>
                          {t.label}·{t.minHeat}+
                        </span>
                      }
                      title={`${t.label}（劫气 ${t.minHeat}+）`}
                      tone={t.id === 'tribulation' ? 'rose' : active ? 'amber' : 'stone'}
                      body={t.blurb}
                      meta={
                        t.lootBonus > 0
                          ? `收益 +${Math.round(t.lootBonus * 100)}% · 奇珍掉率 +${Math.round(t.treasureChanceBonus * 100)}%`
                          : '平稳无额外增压'
                      }
                    />
                  );
                })}
              </div>
            </div>

            <div className="h-2 overflow-hidden rounded-full bg-black/50 ring-1 ring-white/10">
              <div
                className={`h-full rounded-full transition-all ${
                  demonReady ? 'bg-rose-400/85' : 'bg-amber-300/80'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>

            {/* 双向风控按钮：主动引劫 / 焚香镇劫 */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={state.heat >= KARMA_MAX_HEAT}
                onClick={onStoke}
                className="btn-jade btn-jade--gold px-3.5 py-1.5 text-xs"
              >
                ✦ 观星引劫 (+{KARMA_STOKE_GAIN})
              </button>
              <button
                type="button"
                disabled={!view.canPacify}
                onClick={onPacify}
                className="btn-jade px-3.5 py-1.5 text-xs"
              >
                静心焚香 (-{KARMA_PACIFY_DROP} · {KARMA_PACIFY_GOLD}灵石)
              </button>
            </div>
          </section>

          {/* 2. 心魔劫（镜像反演 BOSS）决战区 */}
          <section className="space-y-3 border-t border-white/[0.08] pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="font-display text-base text-amber-100">
                  心魔劫 · 第 {state.demonClears + 1} 重
                </strong>
                <InfoTip
                  label={`执念 · ${nextAffix.name}`}
                  title={`心魔执念 · ${nextAffix.name}`}
                  tone="rose"
                  body={
                    <div className="space-y-1.5">
                      <p>{nextAffix.blurb}</p>
                      <p className="text-amber-200">✦ 破局：{nextAffix.counterHint}</p>
                    </div>
                  }
                  meta="照见当前出战阵容凝形 · 0 体力随时可战"
                />
                <InfoTip
                  label={`✦ ${counterLaw.name}`}
                  title={`活体心魔反演 · 识破你的【${counterLaw.detectedStyle}】`}
                  tone="amber"
                  body={
                    <div className="space-y-1.5">
                      <p>{counterLaw.blurb}</p>
                      <p className="text-emerald-200">✦ 切形破局：{counterLaw.switchFormTip}</p>
                    </div>
                  }
                />
              </div>
              <span className="font-mono text-[11px] text-emerald-300">0 体力 · 斩后劫气归零</span>
            </div>

            {/* 活体心魔反演明文挑衅（直接外显核心策略乐趣，不再埋进 ? 悬浮） */}
            <div className="rounded-lg border border-rose-500/30 bg-rose-950/25 px-3 py-2 text-[11px] leading-relaxed">
              <div className="flex flex-wrap items-center gap-1.5 font-medium text-rose-200">
                <span>✦ 活体心魔识破你的【{counterLaw.detectedStyle}】</span>
                <span className="text-amber-300">→ 演化「{counterLaw.name}」</span>
              </div>
              <p className="mt-0.5 text-stone-300/90">{counterLaw.blurb}</p>
              <p className="mt-0.5 text-emerald-300/90">✦ 破局思路：{counterLaw.switchFormTip}</p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="meta-pill meta-pill--gold">奇珍 ×1</span>
              <span className="meta-pill">道心 +1重</span>
              <span className="meta-pill font-mono">悟道印 +{HEART_DEMON_REWARDS.daoSeals}</span>
              <span className="meta-pill font-mono">寻访缘分 +{HEART_DEMON_REWARDS.fateToken}</span>
              <span className="meta-pill font-mono">灵石 +{HEART_DEMON_REWARDS.gold}</span>
              <InfoTip
                label="道心通明"
                title="斩魔顺风祝福 · 道心通明"
                tone="stone"
                body="下趟秘境开局全队 +20 灵气、+12% 护盾，并额外获 1 次免费洗签。"
              />
            </div>

            {smuggledList.length > 0 ? (
              <div className="space-y-1.5 rounded-lg border border-amber-400/35 bg-amber-500/[0.07] px-3 py-2 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <strong className="text-amber-200">✦ 元婴走私秘宝残韵（跨界加持本场心魔劫）</strong>
                  <span className="text-[10px] text-stone-400">战后消耗 1 枚</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {smuggledList.map((bid, idx) => {
                    const def = EXPEDITION_BLESSING_MAP.get(bid);
                    const picked = activeSmuggled === bid;
                    return (
                      <button
                        key={`${bid}-${idx}`}
                        type="button"
                        onClick={() => {
                          setPlayer((p) => setActiveSmuggledBlessing(p, picked ? undefined : bid));
                          playSfx('click');
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] transition ${
                          picked
                            ? 'border-amber-400/80 bg-amber-500/20 font-medium text-amber-100'
                            : 'border-white/15 bg-black/25 text-stone-300 hover:border-amber-400/45'
                        }`}
                        title={def?.blurb}
                      >
                        {picked ? '✦ 已携入 · ' : ''}{def?.name ?? bid}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 斩破活体心魔后：现场 3 选 1 剥离原卡池买不到的【魔化破格零件】进《道藏》！ */}
            {pendingStrips.length > 0 ? (
              <div className="space-y-2 rounded-xl border border-rose-400/45 bg-rose-950/30 p-3">
                <div className="flex items-center justify-between text-xs">
                  <strong className="font-display text-rose-100">
                    ✦ 心魔伏诛 · 现场剥离 1 枚魔化破格零件进《道藏》
                  </strong>
                  <span className="font-mono text-[10px] text-amber-300">上限 4 枚·已装配受保护</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {pendingStrips.map((pid) => {
                    const def = CORRUPTED_DEMON_PART_MAP.get(pid);
                    if (!def) return null;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => onClaimStrip(pid)}
                        className="cursor-pointer rounded-lg border border-rose-400/45 bg-black/35 p-2.5 text-left transition hover:border-amber-300 hover:bg-rose-500/15"
                      >
                        <div className="font-display text-xs font-bold text-amber-100">{def.name}</div>
                        <div className="mt-0.5 text-[10px] text-rose-300/90">{def.tag}</div>
                        <p className="mt-1 text-[10px] text-stone-300/90">{def.blurb}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : claimedPartName ? (
              <div className="space-y-2 rounded-xl border border-amber-400/55 bg-amber-500/12 px-3.5 py-2.5 text-xs">
                <p className="text-amber-100">
                  ✦ 已剥离魔化零件 <b>【{claimedPartName}】</b>
                  {getGameProgression(player).tabs.codex
                    ? '，立刻装入《道藏》因果法阵试刀！'
                    : '（已妥善存封！前往仙途点亮【因果阵道】解锁《道藏》即可装配）'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(new CustomEvent('moyu:open-codex'));
                    }}
                    className="btn-gilt shrink-0 px-3.5 py-1.5 text-xs font-semibold"
                  >
                    {getGameProgression(player).tabs.codex
                      ? '✦ 立刻前往《道藏》装配验威力 →'
                      : '✦ 前往仙途点亮【因果阵道】→'}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="btn-jade shrink-0 px-3 py-1.5 text-xs"
                  >
                    ✦ 趁道心通明 · 返回秘境 →
                  </button>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] text-stone-400">
                {demonReady ? '心魔已凝形，可随时入阵斩魔' : `还差 ${KARMA_DEMON_THRESHOLD - state.heat} 点劫气现世`}
              </span>
              <button
                type="button"
                disabled={!demonReady}
                onClick={onChallengeDemon}
                className="btn-seal px-5 py-2 text-xs sm:text-sm"
              >
                {demonReady ? '✦ 0体力斩魔证道' : `需劫气 ≥ ${KARMA_DEMON_THRESHOLD}`}
              </button>
            </div>
          </section>

          {/* 3. 最近一次心魔劫战绩 + 回放入口 */}
          {last ? (
            <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3.5 py-2.5 text-xs">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className={last.won ? 'text-emerald-300' : 'text-rose-300'}>
                    {last.won ? '✦ 上次斩魔成功' : '上次心魔暂胜'} · {last.affixName}
                  </strong>
                  <span className="font-mono text-[11px] text-stone-400">
                    {last.turns}回合 · 因果占比 {last.ruleSharePct}%
                  </span>
                  {lastTreasureName ? (
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-200">
                      得【{lastTreasureName}】
                    </span>
                  ) : null}
                </div>
                <p className="text-[11px] text-stone-300/85">{last.rewardNote}</p>
              </div>
              {demonBattle ? (
                <button
                  type="button"
                  onClick={() => setReplayOpen(true)}
                  className="btn-jade btn-jade--gold shrink-0 px-3 py-1 text-[11px]"
                >
                  ▶ 回放斩魔战报
                </button>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>

      {replayOpen && demonBattle ? (
        <ExpeditionMiniBattleModal
          battle={demonBattle.battle}
          title={demonBattle.title}
          continueLabel={
            demonBattle.battle.status === 'won'
              ? '返回劫盘 · 剥离魔化零件 →'
              : '返回劫盘 · 调整破局 →'
          }
          onClose={() => setReplayOpen(false)}
        />
      ) : null}
    </>
  );
}
