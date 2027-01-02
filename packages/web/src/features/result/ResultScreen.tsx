import {
  EMPTY_SETTLEMENT,
  battleRecovery,
  encodeBuildShareCode,
  extractBattleTelemetry,
  getGameProgression,
  realityView,
  hasOwnedRareCompanion,
  isDangerEntryBoss,
  markCh2GearGuideSeen,
  resolveWorldPreset,
  tItem,
  huntBattleReadout,
  huntMutation, huntMutationReadout,
  summarizeBattle,
  twinReport, FIELDS,
  TWIN, huntEcho, isGearDungeonId, getGearDungeon, foldChange, toggleFoldStone, knowsTwin, WILD,
  huntReceipt, staminaCostForDungeon, getStaminaView, equipHuntBatch, displayPartyPower, formatPower, formatStat, canScavenge, canRehearseHunt,
  type BattleSettlement,
  type BattleState,
  type PlayerState,
  type RecoveryAction,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { BattleLog } from '../shared/battleLog';
import { cn } from '@/lib/utils';
import {
  settlementShowsRewardBlock,
} from './BattleSettlementPanel';
import { Ch2GearGuideDialogue } from './Ch2GearGuideDialogue';
import { RealityEquipmentSummary } from '../inventory/RealityEquipmentSummary';
import { LootStage } from './LootStage';
import { BattleLinkHighlight, BattleSummaryPanel } from '../battle/BattleSummaryPanel';
import { RegionUnlockPanel } from './RegionUnlockPanel';
import { BattleRecoveryPanel } from './BattleRecoveryPanel';
import { ScavengeInfo } from '@/components/game/ScavengeInfo';
import { TwinPanel } from '@/components/game/TwinPanel';
import { MedicChoice } from '@/components/game/MedicChoice';
import { LEGACIES, ARTS } from '@moyu/game-core';

const MORTAL_ECHO_BY_ORDER: readonly string[] = [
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

type ResultScreenProps = {
  player: PlayerState;
  battle: BattleState;
  settlement?: BattleSettlement;
  dungeonName: string;
  battleSource?: 'dungeon' | 'chapter';
  chapterNextBattleHint?: string | null;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onRestartBattle: () => void;
  onRepeatBattle?: (scavenge: boolean) => void;
  actionNotice?: string | null;
  repeatRemaining?: number;
  autoContinuing?: boolean;
  onStartBatch?: (count: number, scavenge: boolean) => void;
  onContinueBatch?: () => void;
  onStopBatch?: () => void;
  onBackToHub: () => void;
  onGoGacha?: (updated?: PlayerState) => void;
  onGoGear?: (updated?: PlayerState) => void;
  onCultivate?: () => void;
  onRecoverAction?: (action: RecoveryAction) => void;
};

export function ResultScreen({
  player,
  battle,
  settlement = EMPTY_SETTLEMENT,
  dungeonName,
  battleSource = 'dungeon',
  chapterNextBattleHint,
  setPlayer,
  onRestartBattle,
  onRepeatBattle,
  actionNotice,
  repeatRemaining = 0,
  autoContinuing = false,
  onStartBatch,
  onContinueBatch,
  onStopBatch,
  onBackToHub,
  onGoGacha,
  onGoGear,
  onCultivate,
  onRecoverAction,
}: ResultScreenProps) {
  const won = battle.status === 'won';
  const progression = getGameProgression(player);
  const summary = useMemo(() => summarizeBattle(battle), [battle]);
  const telemetry = useMemo(() => extractBattleTelemetry(battle), [battle]);
  const [edictCopied, setEdictCopied] = useState(false);
  const rawRecovery = onRecoverAction ? battleRecovery(player, battle) : null;
  const isRecoveryActionAllowed = (action: RecoveryAction) => {
    if (action.kind === 'tower') return progression.features.tower || progression.features.dungeonsTower;
    if (action.kind === 'gear') return progression.features.dungeonsTower;
    if (action.kind === 'gacha') return progression.features.gacha;
    return true;
  };
  const recovery = rawRecovery
    ? {
        ...rawRecovery,
        actions: rawRecovery.actions.filter(isRecoveryActionAllowed),
        gearRoute: rawRecovery.gearRoute && isRecoveryActionAllowed(rawRecovery.gearRoute) ? rawRecovery.gearRoute : null,
      }
    : null;
  const session = player.battleSession;
  const sourceId = session?.dungeonId ?? '';
  const mutation = huntMutation(session?.huntMutation);
  const mutationResult = session?.huntMutation && huntMutationReadout(battle, session.huntMutation);
  const retryHint = !won && session?.source === 'dungeon' && recovery && canRehearseHunt(player,battle,sourceId,session)
    ? mutation?.counter ?? recovery.actions.find(action => action.kind === 'formation')?.detail ?? '调整阵容后，先免费试打这一阵。' : undefined;
  const retryFree = retryHint && !mutation && canScavenge(player,sourceId);
  const dangerEntry = battleSource === 'chapter' && isDangerEntryBoss(player.battleSession?.regionChallenge);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const canViewRealityFeedback = won && battleSource === 'dungeon' && Boolean(realityView(player).comparison);
  const [logOpen, setLogOpen] = useState(false);
  const [equipped, setEquipped] = useState<{ count: number; gain: number }>();
  const [gearGuideOpen, setGearGuideOpen] = useState(
    () =>
      !won &&
      !retryHint &&
      Boolean(player.tutorialFlags?.ch2GearGuidePending),
  );
  const showTeachGacha =
    !won &&
    !gearGuideOpen &&
    Boolean(player.tutorialFlags?.ch1EliteTicketGranted) &&
    !hasOwnedRareCompanion(player) &&
    Boolean(onGoGacha);
  const showGearCta =
    !won &&
    !gearGuideOpen &&
    Boolean(player.tutorialFlags?.ch2GearGuideSeen) &&
    Boolean(onGoGear);
  const chapterMidWave =
    battleSource === 'chapter' && won && Boolean(chapterNextBattleHint);
  const dungeonCleared = battleSource === 'dungeon' && won;
  const towerRun = player.battleSession?.dungeonId === 'tower';
  const restartLabel = chapterMidWave
    ? '下一场战斗'
    : dungeonCleared
      ? '再刷一把'
      : won
        ? player.battleSession?.regionChallenge ? '再战此遭遇' : '继续冒险'
        : battleSource === 'chapter'
          ? '重打本场'
          : retryHint ? retryFree ? '去拾遗 · 0体力' : '布阵试一试' : '重整再战';

  const receipt = huntReceipt(player);
  const rewards = receipt ?? player.battleSession?.settlement ?? settlement;
  const twin = twinReport(battle);
  const fold = rewards.foundFoldStone && foldChange(player);
  const night = battleSource === 'dungeon' && isGearDungeonId(sourceId);
  const showRewardBlock = (won || !!receipt) && settlementShowsRewardBlock(rewards);
  const huntClear = dungeonCleared && !towerRun;
  const batch = player.battleSession?.huntBatch;
  const wasFree = Boolean(player.battleSession?.scavenge);
  const echo = night && !repeatRemaining && !wasFree && (rewards.learnedTwin || rewards.huntStoryId === sourceId)
    ? huntEcho(player, sourceId) : undefined;
  const outfit = useMemo(() => equipHuntBatch(player), [player]);
  const staminaHaveNow = getStaminaView(player).current;
  const price = dungeonCleared ? staminaCostForDungeon(player.battleSession!.dungeonId) : 0;
  const affordable = price > 0 ? Math.floor(staminaHaveNow / price) : 5;
  const scavenge = huntClear && !mutation && canScavenge(player, player.battleSession!.dungeonId);
  const batchSize = scavenge ? 5 : Math.min(5, affordable);
  const towerLowStamina = towerRun && won && price > 0 && staminaHaveNow < price;
  const mirror = player.battleSession?.mirror && !scavenge;
  const mode = mutation?.name ?? (battle.field ? FIELDS[battle.field.key].name : mirror ? '镜界' : '');
  const repeatLabel = scavenge ? '拾遗 · 0体力' : wasFree && huntClear ? `常规历练 · ${price}体力` : mode && huntClear ? `再战${mode}` : restartLabel;
  const fromHub = player.battleSession?.returnTo === 'hub';
  const worldPreset = resolveWorldPreset(player);
  const hunt = battleSource === 'dungeon' ? huntBattleReadout(battle, player.battleSession?.dungeonId ?? '') : null;
  const ticketName = tItem('ticket', worldPreset);

  const closeGearGuide = (goGear: boolean) => {
    setGearGuideOpen(false);
    const next = markCh2GearGuideSeen(player);
    if (goGear) onGoGear?.(next);
    else setPlayer(next);
  };

  useDialogKeyboard(logOpen, () => setLogOpen(false));

  const isAscensionFinale = battleSource === 'chapter' && Boolean(player.battleSession?.regionChallenge?.finale);
  const isAscensionVictory = isAscensionFinale && won;
  const hideAscensionRepeatNoise =
    isAscensionVictory &&
    !settlement.firstClearChapter &&
    !rewards.ticket &&
    !rewards.equipment &&
    rewards.bonusEquipment.length === 0 &&
    rewards.materialDrops.length === 0;
  const showSecondaryRestart =
    chapterMidWave ||
    !won ||
    dungeonCleared ||
    (Boolean(player.battleSession?.regionChallenge) && !isAscensionFinale);

  if (autoContinuing && repeatRemaining > 0) {
    return <div className="result-stage hunt-intermission" role="status">
      <p>{dungeonName}</p><strong>{batch ? `${wasFree ? '拾遗' : '连刷'} · 已胜 ${batch.wins} 场` : '本场胜利'}</strong>
      <p>{batch ? `已入袋 ${batch.itemIds.length} 件装备 · ` : ''}余 {repeatRemaining} 场</p>
      <button type="button" className="stage-ghost" onClick={onStopBatch}>停止连刷</button>
    </div>;
  }

  const compact = night && won;
  const gain = outfit.changed ? displayPartyPower(outfit.state) - displayPartyPower(player) : 0;
  const autoEquip = compact && outfit.changed > 0 ? (
    <button type="button" className="loot-outfit" onClick={() => {
      setPlayer(p => equipHuntBatch(p).state);
      setEquipped({ count: outfit.changed, gain });
    }}>
      <span>{batch ? '本批配装' : '一键配装'} {outfit.changed} 件</span>
      <b>全队战力 +{formatPower(gain)}</b>
    </button>
  ) : equipped ? <p className="loot-equipped" role="status">已换上 {equipped.count} 件 · 全队战力 +{formatPower(equipped.gain)}</p> : null;
  const loot = showRewardBlock ? <div className="stage-result-rewards">
    <LootStage settlement={rewards} player={player} setPlayer={setPlayer}
      suggestedGear={compact ? outfit.state.characterEquip : undefined}
      outfitAction={autoEquip}
      onRecruit={compact && onGoGacha ? () => onGoGacha() : undefined}
      onTrySource={onRecoverAction ? dungeonId => onRecoverAction({ kind: 'gear', dungeonId, title: '', button: '', detail: '' }) : undefined} />
  </div> : won && !wasFree ? <p className="stage-empty">本战无额外掉落</p> : null;

  const report = <>
    <BattleLinkHighlight summary={summary} batch={Boolean(batch)} />
    {battle.events.filter(e => e.payload.source === 'return_arrow').map(({payload:p},i) =>
      <p key={i} className="night-clue">{p.report ? String(p.report) : <>{String(p.owner)}盾破 · {String(p.actor)}应弦回射{String(p.target)} {formatStat(Number(p.amount ?? 0))}</>}</p>)}
    {hunt && (!retryHint || hunt.notices.length > 0) && <section className="hunt-readout" aria-label="本场打法反馈">
      <strong>本场 · {hunt.label}</strong>
      {hunt.notices.map(message => <p key={message}>{message}</p>)}
      {hunt.next && !retryHint && <><p>{hunt.next}</p><button type="button" className="stage-text-link" onClick={onRestartBattle}>回备战调整对位 ›</button></>}
    </section>}
    {batch && <p className="stage-help">复盘与战报仅显示最后一战</p>}
    <BattleSummaryPanel summary={summary} />
  </>;
  const batchButton = batchSize >= 2 && onStartBatch ? <button type="button" onClick={() => onStartBatch(batchSize, scavenge)}>
    {scavenge ? '拾遗' : `${mode}连刷`} {batchSize} 场</button> : null;

  return (
    <div className={cn('result-stage relative flex min-h-0 w-full flex-1 flex-col overflow-hidden', huntClear && 'hunt-result', night && 'night-pass night-result')}>
      {comparisonOpen ? <RealityEquipmentSummary player={player} setPlayer={setPlayer}
        onClose={() => setComparisonOpen(false)} /> : null}
      {!dangerEntry && gearGuideOpen && onGoGear ? (
        <Ch2GearGuideDialogue
          onGoGear={() => closeGearGuide(true)}
          onDismiss={() => closeGearGuide(false)}
        />
      ) : null}
      <div
        className="pointer-events-none absolute inset-0 result-stage-vignette"
        aria-hidden
      />
      <div
        className={cn(
          'pointer-events-none absolute inset-x-0 top-0 h-[min(52vh,28rem)]',
          won
            ? 'bg-[radial-gradient(ellipse_90%_70%_at_50%_0%,rgba(226,160,74,0.16),transparent_72%)]'
            : 'bg-[radial-gradient(ellipse_90%_60%_at_50%_0%,rgba(248,113,113,0.08),transparent_70%)]',
        )}
        aria-hidden
      />

      <div className={cn('relative z-[1] flex min-h-0 flex-1 flex-col px-2 pt-2 sm:px-4 sm:pt-3', (compact || retryHint) && 'hunt-receipt')}>
        <div className="flex shrink-0 items-center justify-end gap-2 px-1 pb-1">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('moyu:boss-key'))}
            aria-label="摸鱼老板键伪装"
            title="摸鱼老板键（快捷键 Alt+B / Option+B）"
            className="btn-subtle min-h-[32px] px-2.5 py-1 text-[11px] text-stone-300"
          >
            伪装
          </button>
        </div>
        <div className="stage-result-scroll mx-auto w-full max-w-3xl space-y-3 py-2">
          {retryHint && recovery ? <section className="night-setback">
            <header><h2>惜败</h2><span>{battle.mixed ? `${dungeonName} · ${battle.mixed.name}` : mutation ? `${dungeonName} · ${mutation.name}` : dungeonName}</span></header>
            <p>第 {recovery.turns} 回合 · 敌方剩余血量 {recovery.enemyHpPercent}%</p>
            <p>{recovery.fact}</p>
            <strong>{retryHint}</strong>
            <small>{retryFree ? '体力不足，拾遗另有敌阵。恢复体力后可再试此阵。' : '敌阵已保留 · 换位后可免费试阵'}</small>
            {onRecoverAction && <details className="night-recover">
              <summary>其他提升途径</summary>
              {[...recovery.actions, recovery.gearRoute].map((action, index, all) =>
                action && action.kind !== 'formation' && all.indexOf(action) === index &&
                <div key={action.kind}><span>{action.title} · {action.detail}</span>
                  <button type="button" onClick={() => onRecoverAction(action)}>{action.button} ›</button></div>)}
            </details>}
          </section> : compact ? <header className="night-win"><h2>大捷</h2><p>{dungeonName}{wasFree && ' · 拾遗'}{batch && ` · ${batch.wins} 胜`}</p>
            <button type="button" onClick={() => setLogOpen(true)}>{batch ? '末场战报' : '本场战报'} ›</button></header>
            : <p className="text-xs tracking-[0.25em] text-muted-foreground/90">{dungeonName}</p>}

          {compact && !batch && <BattleLinkHighlight summary={summary} batch={false} trialOnly />}
          {won && mutationResult && <p className="night-clue" aria-label={`${mutation?.name}战果`}>
            {batch ? '末战' : '本场'} · {mutationResult.target.slot}号主医 ·
            {mutationResult.shields ? `转盾 ${mutationResult.shields} 次（${formatStat(mutationResult.amount)} 点）` : '未转盾'}
            {mutationResult.denied > 0 && ` · ${mutationResult.denied} 次治疗被禁疗拦下`}
          </p>}
          {!!summary.shadow.count && <div className="shade-strip" data-ranked={summary.shadow.shattered > 0} aria-label="影阵战果">
            <b>{batch ? '末战 · ' : ''}{summary.shadow.shattered ? '夺盾阵' : `${summary.shadow.count} 影`}</b>
            <span>{[
              summary.shadow.shattered && `夺盾 ${formatStat(summary.shadow.shattered)}`,
              summary.shadow.damage && `含盾伤害 ${formatStat(summary.shadow.damage)}`,
              summary.shadow.healing && `治疗 ${formatStat(summary.shadow.healing)}`,
              summary.shadow.saves && `替死 ${summary.shadow.saves} 次`,
              summary.shadow.raised && `复影 ${summary.shadow.raised} 次`,
            ].filter(Boolean).join(' · ') || '未触发追击或治疗'}</span>
          </div>}
          {/* 卷首：破劫飞升专属金旨天书（居中收束无空洞 + 朱砂印 + 人间回响金句 + 渡劫喜报一键复制） */}
          {!retryHint && (!night || !won) && <div className="result-victory-seal">
            {won && battleSource === 'chapter' && player.battleSession?.regionChallenge?.finale ? (() => {
              const rc = player.battleSession.regionChallenge;
              const order = rc.regionOrder;
              const marks = rc.thunderMarks ?? 0;
              const heroName = player.narrative?.heroName?.trim() || '云行者';
              const gradeTitle =
                marks === 3
                  ? '天品 · 无暇道基证成！'
                  : marks === 2
                    ? '地品 · 真元道基证成！'
                    : marks === 1
                      ? '地品 · 紫雷道基证成！'
                      : `破劫大捷 · 第 ${order} 劫功成`;
              const echoText = MORTAL_ECHO_BY_ORDER[Math.min(MORTAL_ECHO_BY_ORDER.length - 1, Math.max(0, order))];
              const edictTotalDamage = formatStat(summary.totalDamage);
              const copyShare = async () => {
                const code = encodeBuildShareCode(player);
                const text = `【摸鱼修仙 · 破劫喜报】${heroName}渡过第 ${order} 劫天劫（${marks}纹雷劫），${gradeTitle} ${telemetry.turns}回合总伤 ${edictTotalDamage}（因果 ${telemetry.ruleDamageSharePct}%）。「${echoText}」构筑码：${code}`;
                try {
                  await navigator.clipboard.writeText(text);
                  setEdictCopied(true);
                  window.setTimeout(() => setEdictCopied(false), 2400);
                } catch {
                  setEdictCopied(false);
                }
              };
              return (
                <div className="mx-auto my-2 w-full max-w-2xl rounded-2xl border border-amber-400/60 bg-gradient-to-b from-amber-500/20 via-[#14232a]/96 to-[#0b151a]/98 px-5 py-5 text-center shadow-[0_0_40px_rgba(245,158,11,0.22)] sm:px-7 sm:py-6">
                  <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-lg border border-amber-300/65 bg-gradient-to-b from-rose-800/90 to-rose-950/95 font-display text-lg font-bold text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.3)]">
                    证
                  </div>
                  <p className="font-mono text-[11px] tracking-[0.26em] text-amber-300/95">
                    {hideAscensionRepeatNoise ? '✦ 0 体力验阵 · 演武复盘 ✦' : '✦ 破劫证道 · 颁旨 ✦'}
                  </p>
                  <h2 className="mt-1.5 font-display text-2xl font-bold tracking-[0.14em] text-amber-100 sm:text-3xl">
                    {hideAscensionRepeatNoise ? `重验第 ${order} 劫 · 圆满功成` : gradeTitle}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-stone-300">
                    {hideAscensionRepeatNoise
                      ? '本劫此前已证道，本次 0 体力重战不重复发放灵石与修为，可对照下方战损与因果占比调优法阵。'
                      : marks === 3
                        ? '三纹九霄天雷渡尽，永久加持《道藏》四段因果暴走与双界道场收益！'
                        : '天劫已破，洞府摸鱼道场倍率与秘境收益同步攀升！'}
                  </p>
                  {settlement.firstClearChapter && order >= 3 && order <= 5 && progression.act >= 3 ? (
                    <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-amber-300/65 bg-amber-500/20 px-3.5 py-1 text-xs font-semibold text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.3)]">
                      <span>✦ 首通证道赐礼：大道道果 +1（回仙途点亮天道四枝）</span>
                    </div>
                  ) : settlement.firstClearChapter && order === 1 ? (
                    <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-amber-300/65 bg-amber-500/20 px-3.5 py-1 text-xs font-semibold text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.3)]">
                      <span>✦ 首通证道赐礼：启封卷二「油火丹窟」与筑基冲刺重赏！</span>
                    </div>
                  ) : settlement.firstClearChapter && order === 2 ? (
                    <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-amber-300/65 bg-amber-500/20 px-3.5 py-1 text-xs font-semibold text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.3)]">
                      <span>✦ 首通证道赐礼：洞府灵脉产率永久跃升！</span>
                    </div>
                  ) : null}
                  <blockquote className="mx-auto mt-4 max-w-lg rounded-xl border border-amber-400/25 bg-black/30 px-4 py-3 text-left">
                    <span className="block font-mono text-[10px] tracking-[0.18em] text-amber-300/80">
                      人间回响 · 第 {order} 劫
                    </span>
                    <p className="mt-1 font-display text-sm italic leading-relaxed text-amber-50/95">
                      「{echoText}」
                    </p>
                  </blockquote>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2 font-mono text-[11px]">
                    <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-0.5 text-stone-200">
                      {telemetry.turns} 回合
                    </span>
                    <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-0.5 text-amber-200">
                      总伤 {edictTotalDamage}
                    </span>
                    <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-0.5 text-emerald-200">
                      因果占比 {telemetry.ruleDamageSharePct}%
                    </span>
                    <button
                      type="button"
                      onClick={copyShare}
                      className="rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-0.5 font-sans text-[11px] font-medium text-amber-100 transition hover:bg-amber-500/25"
                    >
                      {edictCopied ? '✓ 已复制渡劫喜报' : '✦ 复制渡劫喜报'}
                    </button>
                  </div>
                </div>
              );
            })() : won ? (
              <>
                <p className="stage-result-title">
                  {receipt ? `${wasFree ? '拾遗' : '连刷'} ${batch!.wins} 胜 · ${batch!.itemIds.length} 件入袋`
                    : wasFree ? rewards.equipment ? '拾遗 · 装备入袋' : '拾遗 · 本场未出装备' : '战利品入袋'}
                </p>
              </>
            ) : recovery ? (
              <div className="battle-defeat-heading">
                <span className="battle-defeat-mark" aria-hidden>败</span>
                <div><h2>本场未突破</h2><p>阵容与成长仍有调整空间</p></div>
                <span>第{recovery.turns}回合<br />敌方剩余血量 {recovery.enemyHpPercent}%</span>
              </div>
            ) : (
              <>
                <p className="text-center font-display text-5xl tracking-[0.28em] text-foreground/90 sm:text-6xl">
                  战败
                </p>
                <p className="mt-8 max-w-sm text-center text-sm leading-relaxed text-muted-foreground">
                  {gearGuideOpen
                    ? '先回洞府整备灵器……'
                    : player.tutorialFlags?.ch1EliteTicketGranted &&
                        !hasOwnedRareCompanion(player)
                      ? `${ticketName}已备妥，可先赴寻访邀道友助阵，再回来破此一劫。`
                      : player.tutorialFlags?.ch2GearGuideSeen
                        ? '可先赴秘境历练、吐纳升境或调阵换位，再回来破劫。'
                        : '阵脚已散。需要时可翻开战报，细究克敌之策。'}
                </p>
              </>
            )}
          </div>}
          {player.battleSession?.master ? <div className="night-reveal" role="status">
            {won ? rewards.equipment?.inheritance ? <div>
              <strong>传承 · {LEGACIES[rewards.equipment.inheritance].name}</strong>　{rewards.equipment.name}
              <p>{LEGACIES[rewards.equipment.inheritance].hint}</p>
            </div> : '首领伏诛 · 本次未出传承，可重新教招' : '首领仍在盾鸣廊 · 调整队伍后可再挑战'}
          </div> : sourceId===TWIN.source && !repeatRemaining && !wasFree && player.twin?.disciple && <p className="night-clue">
            放养 · {player.twin.disciple.skills.map(s=>ARTS[s].name).join('、')} · {player.twin.disciple.skills.length===3?'三招已成':
              player.twin.disciple.skills.length===2 && !player.twin.disciple.wins?'双招已成':`${player.twin.disciple.wins}/5 胜`}
            {player.twin.disciple.observed && ` · 已见${ARTS[player.twin.disciple.observed].name}`}
          </p>}
          {compact && loot}
          {compact && wasFree && !showRewardBlock && <p className="stage-empty">这次拾遗未掉落装备</p>}
          {battle.field && !repeatRemaining && <p className="night-clue">{FIELDS[battle.field.key].name} · {rewards.fieldUpgrades
            ? `${battle.field.key==='regen'?'词缀提升':'追加套装'} ${rewards.fieldUpgrades} 件`
            : battle.status==='won' ? '首件保留原样' : '本场未通关'}</p>}
          {echo && !battle.field && sourceId !== TWIN.source && !rewards.learnedVariant && !rewards.learnedTwin && !rewards.learnedTwists?.length && <p className="night-clue">{echo}</p>}
          {!repeatRemaining && rewards.wildId && !rewards.learnedTwin && !rewards.learnedVariant &&
            !(rewards.wildId === 'twin' ? knowsTwin(player) : player.twin?.learned?.includes(rewards.wildId)) &&
            <p className="night-clue">击败{WILD[rewards.wildId].enemy} · 本次未领悟</p>}
          {!repeatRemaining && rewards.foundFoldStone && <div className="night-reveal" role="status">
            <div><strong>奇物入手 · 折叠空间石</strong>
              {!knowsTwin(player) ? <p>已收好 · 领悟双生后可开启折阵。</p> : fold ? <button type="button" className="stage-text-link" onClick={() => setPlayer(toggleFoldStone)}>
                {fold.text} · {fold.active ? '收起折阵' : '开启折阵'} ›</button>
                : <p>{player.twin?.foldStone === 'active' ? '已开启折阵' : '布阵 → 赋予 → 折阵'} · 让同列前后排接应。</p>}</div>
          </div>}
          {night && getGearDungeon(sourceId)?.tier === 'normal' && !repeatRemaining && !wasFree && !player.battleSession?.mirror &&
            <MedicChoice key={`medic-${player.battleSession?.id ?? 'none'}`} player={player} setPlayer={setPlayer} />}
          {!repeatRemaining && progression.features.twinForge && (rewards.learnedTwin || rewards.learnedVariant || !!rewards.learnedTwists?.length || twin) && <TwinPanel key={`twin-${player.battleSession?.id ?? 'none'}`}
            player={player} setPlayer={setPlayer} learned={rewards.learnedTwin}
            discovery={rewards.learnedVariant}
            discoveries={rewards.learnedTraits}
            newTwists={rewards.learnedTwists}
            echo={rewards.learnedTwin && sourceId === TWIN.source ? echo : undefined}
            report={twin && `${batch ? '末战' : '本场'} · ${twin}`} />}
          {!compact && (night || huntClear) && loot}
          {receipt && !won ? <p>此前 {batch!.wins} 胜的收获已入袋，以下为最后一战。</p> : null}
          {recovery && onRecoverAction && !retryHint ? <BattleRecoveryPanel recovery={recovery} onAction={onRecoverAction} /> : null}
          {!compact && report}
          {compact && canViewRealityFeedback && <div className="result-tools">
            <button type="button" onClick={() => setComparisonOpen(true)}>查看主角现实反馈 ›</button>
          </div>}
          {towerRun ? <section className="stage-tower-result" aria-label="塔层结果">
            <div>
              <strong>第 {player.battleSession?.towerFloor} 层 · {won ? '已突破' : '未突破'}</strong>
              <p>
                {won ? '下一层开放；已通层可以复修补给。' : '层数保留。可调整布阵，或复修已通层取得修为。'}
                <span className="ml-2 inline-block whitespace-nowrap font-mono text-[11px] text-amber-200/90">
                  当前体力 {staminaHaveNow}/100{price > 0 ? `（每层 ${price} 体）` : ''}
                </span>
              </p>
            </div>
            {onCultivate ? <button type="button" className="stage-ghost" onClick={onCultivate}>查看道友培养 ›</button> : null}
          </section> : null}
          {won && settlement.firstClearChapter && !isAscensionFinale ? <RegionUnlockPanel player={player}
            order={settlement.firstClearChapter.order}
            onView={onGoGear ? () => onGoGear() : undefined} /> : null}

          {chapterMidWave ? (
            <p className="mt-8 text-center text-sm text-muted-foreground">
              本节尚有后续交战
            </p>
          ) : null}
          {chapterMidWave && chapterNextBattleHint ? (
            <p className="mt-2 text-center text-xs tracking-wide text-primary/80">
              {chapterNextBattleHint}
            </p>
          ) : null}

          {!night && !huntClear && !hideAscensionRepeatNoise ? loot : null}
        </div>

        <footer className="pass-footer shrink-0">
          <div className="mx-auto w-full max-w-2xl space-y-2.5">
          {actionNotice ? <p className="stage-action-result" role="status">{actionNotice}</p> : null}
          {huntClear && !compact && rewards.ticket > 0 && onGoGacha && <div className="hunt-upgrades">
            <button type="button" className="hunt-ticket" onClick={() => onGoGacha()}>{ticketName} +{rewards.ticket} · 去寻访 ›</button>
          </div>}
          {scavenge && !repeatRemaining && <ScavengeInfo player={player} />}
          {dungeonCleared ? <div className="stage-repeat-controls">
            {repeatRemaining > 0 ? <>
              <span>待刷 {repeatRemaining} 场 · {wasFree ? '拾遗 0体力' : `每场 ${price} 体力`}</span>
              <button type="button" onClick={onContinueBatch}>继续连刷</button>
              <button type="button" onClick={onStopBatch}>停止连刷</button>
            </> : !compact && batchButton}
            {!repeatRemaining && price > 0 ? (
              <span>
                {scavenge
                  ? '0 体力 · 不计寻访'
                  : `当前体力 ${staminaHaveNow}/100 · 每场 ${price} 体${affordable > 0 ? `（可续 ${affordable} 场）` : '（体力不足）'}`}
              </span>
            ) : null}
            {compact && <button type="button" className="loot-formation" onClick={onRestartBattle}>调整队伍再战 ›</button>}
          </div> : null}
          {showTeachGacha && !recovery ? (
            <button
              type="button"
              onClick={() => onGoGacha?.()}
              className="w-full rounded-2xl bg-teal-600/90 py-4 text-sm font-medium text-white shadow-[0_8px_28px_rgba(13,148,136,0.28)] transition hover:brightness-110"
            >
              {`去寻访（教学${ticketName}已到账）`}
            </button>
          ) : null}
          {showGearCta && !recovery ? (
            <button
              type="button"
              onClick={() => onGoGear?.()}
              className="w-full rounded-2xl bg-amber-600/90 py-4 text-sm font-medium text-white shadow-[0_8px_28px_rgba(217,119,6,0.28)] transition hover:brightness-110"
            >
              去秘境历练
            </button>
          ) : null}
          <div
            className={cn(
              'mx-auto grid w-full max-w-xl gap-3',
              isAscensionVictory
                ? '!flex !justify-center'
                : compact && !repeatRemaining && batchButton
                  ? 'grid-cols-3'
                  : showSecondaryRestart
                    ? 'grid-cols-2'
                    : 'grid-cols-1',
            )}
          >
            {showSecondaryRestart ? (
              <button
                type="button"
                onClick={dungeonCleared && onRepeatBattle ? () => onRepeatBattle(scavenge) : onRestartBattle}
                disabled={((huntClear && !scavenge) || towerLowStamina) && affordable < 1}
                className={cn(
                  towerRun && won && !towerLowStamina
                    ? 'gold rounded-xl py-3.5 text-sm font-semibold transition hover:brightness-110'
                    : retryHint
                      ? 'gold'
                      : huntClear
                        ? 'stage-primary gold'
                        : !won && isAscensionFinale
                          ? 'gold rounded-xl py-3.5 text-sm font-semibold transition hover:brightness-110'
                          : 'rounded-xl border border-border/60 bg-card/30 py-3.5 text-sm font-medium text-foreground/85 backdrop-blur-sm transition hover:bg-card/50',
                  (((huntClear && !scavenge) || towerLowStamina) && affordable < 1) && 'cursor-not-allowed opacity-45',
                )}
              >
                {towerLowStamina
                  ? `体力不足（${staminaHaveNow}/${price}）`
                  : towerRun && won
                    ? `原阵冲下一层（${price}体）`
                    : repeatLabel}
              </button>
            ) : null}
            {compact && !repeatRemaining && batchButton}
            <button
              type="button"
              onClick={
                isAscensionFinale && won && !hideAscensionRepeatNoise && onCultivate
                  ? onCultivate
                  : onBackToHub
              }
              aria-label={compact && !fromHub ? '收下 · 返回秘境' : undefined}
              className={cn(
                'min-h-[42px] rounded-xl py-3.5 text-sm font-medium transition',
                isAscensionFinale && won
                  ? 'gold w-full max-w-md py-3.5 text-base font-bold tracking-wider shadow-[0_8px_32px_rgba(226,160,74,0.34)]'
                  : (towerRun && won && !towerLowStamina) || (!won && isAscensionFinale)
                    ? 'border border-border/65 bg-card/35 text-foreground/90 hover:bg-card/55'
                    : showSecondaryRestart
                      ? 'gold'
                      : 'gold py-4 text-base shadow-[0_8px_32px_rgba(226,160,74,0.22)] hover:brightness-110',
              )}
            >
              {towerRun
                ? '返回修炼塔'
                : chapterMidWave
                  ? '稍后继续'
                  : isAscensionFinale
                    ? won
                      ? hideAscensionRepeatNoise
                        ? '完成复盘 · 返回破劫天阶'
                        : '✦ 收下证道奖 · 归入仙途'
                      : '暂避锋芒 · 归去整备'
                    : battleSource === 'dungeon' && !fromHub
                      ? compact || retryHint
                        ? '返回秘境'
                        : '收下 · 返回秘境'
                      : '返回仙途'}
            </button>
          </div>
          {!compact && (
            <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
              {dungeonCleared ? (
                <button
                  type="button"
                  className="stage-text-link inline-flex min-h-[36px] items-center justify-center px-3 py-1 text-xs"
                  onClick={onRestartBattle}
                >
                  ❖ 九宫阵盘再战 ›
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setLogOpen(true)}
                className="inline-flex min-h-[36px] items-center justify-center rounded-lg px-4 py-1.5 text-center text-xs tracking-[0.2em] text-muted-foreground/80 transition hover:bg-white/[0.04] hover:text-foreground/80"
              >
                本场战报
              </button>
              {canViewRealityFeedback ? (
                <button
                  type="button"
                  className="stage-text-link inline-flex min-h-[36px] items-center justify-center px-3 py-1 text-xs"
                  onClick={() => setComparisonOpen(true)}
                >
                  查看主角现实反馈 ›
                </button>
              ) : null}
            </div>
          )}
          </div>
        </footer>
      </div>

      {logOpen ? (
        <div
          className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/55 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-label="本场战报"
          onClick={() => setLogOpen(false)}
        >
          <div
            className="result-log-sheet mx-auto flex max-h-[min(78vh,32rem)] w-full max-w-lg flex-col rounded-t-3xl border border-border/50 bg-card shadow-[0_-16px_64px_rgba(0,0,0,0.5)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/40 px-5 py-4">
              <span className="font-display text-sm tracking-[0.2em] text-foreground/90">{batch ? '末场战报' : '本场战报'}</span>
              <button
                type="button"
                className="rounded-lg px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setLogOpen(false)}
              >
                收起
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
              {compact && <div className="loot-report">{report}</div>}
              <BattleLog battle={battle} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
