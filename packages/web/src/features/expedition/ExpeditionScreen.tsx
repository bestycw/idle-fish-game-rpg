import {
  applySafePartyAutoEquip,
  ascensionLootMultiplier,
  availableDemonInfusions,
  BLESSING_TIER_META,
  buildGrowthCompass,
  buyExpeditionMerchantOffer,
  canDispatchAvatar,
  cancelUntouchedExpedition,
  CHARM_ITEM_ID,
  chooseExpeditionNode,
  clearFinishedExpedition,
  computeActiveSynergies,
  decideExpeditionRetreat,
  displayPartyPower,
  displayStat,
  equipItem,
  feedEquipmentToArtifact,
  formatAffixLine,
  formatBlessingBlurb,
  formatPower,
  formatStat,
  dispatchAvatarRoam,
  fightRogueAvatar,
  HEAVENLY_TREASURE_MAP,
  EXPEDITION_BLESSING_MAP,
  EXPEDITION_ECONOMY_CONFIG,
  EXPEDITION_PRAYER_COST,
  EXPEDITION_PRAYER_TAGS,
  EXPEDITION_REALMS,
  EXPEDITION_TALENTS,
  FREE_EXPLORE_DAILY_REWARD_LIMIT,
  analyzePlayerBuild,
  getArtMechanisms,
  getDaoSealBalance,
  getExpeditionRealm,
  getExpeditionRerollPreview,
  getExpeditionTalentLevel,
  getFreeExploreRewardsRemaining,
  getGameProgression,
  getItemCount,
  getKarmaView,
  getRealmLaw,
  getRealmLootPreview,
  getRealmMechanisms,
  getShaTierSpec,
  getStaminaView,
  isMaidenExpeditionEligible,
  isNamedGear,
  leaveExpeditionMerchant,
  listIdleAspectsForAvatar,
  MAX_SHA_TIER,
  maxInfusionsForRealm,
  NATAL_ARTIFACT_FORMS,
  normalizeDaoOpen,
  normalizeExpeditionMeta,
  normalizeSoulAspects,
  pickExpeditionBlessing,
  planPartyAutoEquip,
  previewDemonBoss,
  RATIONS_ITEM_ID,
  rerollExpeditionBlessings,
  resolveExpeditionEvent,
  resolveExpeditionTreasureDropSpec,
  resolveWorldPreset,
  setActiveSmuggledBlessing,
  SOUL_ASPECT_REGISTRY,
  startExpedition,
  swapExpeditionReserve,
  talentUpgradeCost,
  TEA_ITEM_ID,
  unlockedShaTierForRealm,
  useExpeditionConsumable,
  wornItemIds,
  type Art,
  type BattleState,
  type BlessingPoolTier,
  type BlessingTag,
  type ExpeditionMode,
  type ExpeditionNodeKind,
  type ExpeditionRealmId,
  type NatalArtifactForm,
  type NoviceGuideTarget,
  type PlayerState,
  type RecoveryAction,
} from '@moyu/game-core';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { EquipmentArt } from '@/components/game/EquipmentArt';
import { InfoTip } from '@/components/game/InfoTip';
import { preloadInkPortraits, RealmBackdropArt } from '@/components/game/InkArt';
import { equipmentDisplayName } from '@/lib/equipmentRarity';
import { playSfx } from '@/lib/sfx';
import { unitDisplayName } from '@/lib/unitName';
import { DemonForgeAltarSvg, NodeSigilSvg, RealmEmblemSvg } from './ExpeditionArt';
import { ExpeditionMiniBattleModal } from './ExpeditionMiniBattleModal';
import { ExpeditionStarMap } from './ExpeditionStarMap';
import { ExpeditionTalentDrawer } from './ExpeditionTalentDrawer';
import { KarmaTribulationDrawer } from './KarmaTribulationDrawer';
import { QuickCircuitDrawer } from './QuickCircuitDrawer';
import { QuickFormationDrawer } from './QuickFormationDrawer';

const CN_NUM = ['', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
const RANK_NUM = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ'];

const TIER_CARD_STYLE: Record<
  BlessingPoolTier,
  { row: string; stripe: string; badge: string; title: string }
> = {
  mortal: {
    row: 'clickable-card border-stone-500/35 bg-stone-900/50',
    stripe: 'bg-stone-400/65',
    badge: 'bg-stone-600/35 text-stone-200 border border-stone-400/30',
    title: 'text-stone-100',
  },
  spirit: {
    row: 'clickable-card border-emerald-400/40 bg-gradient-to-b from-emerald-950/45 via-[#101e1c]/90 to-[#0c161a]/95',
    stripe: 'bg-emerald-400/90',
    badge: 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/45 font-medium',
    title: 'text-emerald-100',
  },
  mystic: {
    row: 'clickable-card border-sky-400/45 bg-gradient-to-b from-sky-950/50 via-[#0f1d28]/92 to-[#0b151c]/95 shadow-[0_0_16px_-6px_rgba(56,189,248,0.28)]',
    stripe: 'bg-sky-400',
    badge: 'bg-sky-500/22 text-sky-100 border border-sky-400/50 font-medium',
    title: 'text-sky-100',
  },
  earth: {
    row: 'clickable-card border-violet-400/55 bg-gradient-to-b from-violet-950/55 via-[#1b152a]/92 to-[#0e141c]/95 shadow-[0_0_20px_-6px_rgba(167,139,250,0.34)]',
    stripe: 'bg-violet-400',
    badge: 'bg-violet-500/28 text-violet-100 border border-violet-300/55 font-semibold',
    title: 'text-violet-100',
  },
  immortal: {
    row: 'clickable-card border-amber-400/65 bg-gradient-to-b from-amber-950/55 via-[#221b12]/94 to-[#10151a]/96 shadow-[0_0_24px_-4px_rgba(251,191,36,0.38)]',
    stripe: 'bg-amber-300',
    badge: 'bg-amber-400/25 text-amber-100 border border-amber-300/60 font-semibold',
    title: 'text-amber-100',
  },
  primordial: {
    row: 'clickable-card border-rose-400/75 bg-gradient-to-b from-[#32121f]/95 via-[#211322]/95 to-[#14141c]/95 ring-1 ring-rose-400/80 shadow-[0_0_26px_-4px_rgba(244,63,94,0.5)]',
    stripe: 'bg-gradient-to-b from-rose-300 via-fuchsia-400 to-rose-600',
    badge: 'bg-rose-600/45 text-rose-100 font-semibold ring-1 ring-rose-300/60',
    title: 'text-rose-200',
  },
};

const NODE_STYLE: Record<
  ExpeditionNodeKind,
  { label: string; actionText: string; summaryTag: string; stripe: string; pill: string }
> = {
  skirmish: { label: '常规战斗', actionText: '进入战斗 →', summaryTag: '灵石与碎片', stripe: 'bg-white/15', pill: 'meta-pill' },
  elite: { label: '精英强敌', actionText: '迎战精英 →', summaryTag: '胜后三选一秘宝', stripe: 'bg-amber-400/55', pill: 'meta-pill meta-pill--gold' },
  stele: { label: '奇遇事件', actionText: '查看抉择 →', summaryTag: '二选一机缘', stripe: 'bg-amber-300/45', pill: 'meta-pill' },
  anomaly: { label: '异象挑战', actionText: '踏入异象 →', summaryTag: '高倍率 + 秘宝', stripe: 'bg-amber-400/75', pill: 'meta-pill meta-pill--gold' },
  campfire: { label: '营火休整', actionText: '进入休整 →', summaryTag: '回血或加气', stripe: 'bg-white/25', pill: 'meta-pill' },
  merchant: { label: '行脚商', actionText: '浏览商铺 →', summaryTag: '灵石购秘宝', stripe: 'bg-amber-300/40', pill: 'meta-pill' },
  retreat: { label: '古传送阵', actionText: '选择进退 →', summaryTag: '可撤离或加码', stripe: 'bg-white/30', pill: 'meta-pill' },
  boss: { label: '关底魔主', actionText: '决战魔主 →', summaryTag: '通关满载收官', stripe: 'bg-rose-400/75', pill: 'seal-tag' },
};

function enemyTacticalTag(encounterId?: string): string | null {
  if (!encounterId) return null;
  if (/wall|shield/.test(encounterId)) return '前排重盾';
  if (/archer/.test(encounterId)) return '切后伏弓';
  if (/oil/.test(encounterId)) return '回血续航';
  if (/raider/.test(encounterId)) return '速攻突袭';
  if (/chaos/.test(encounterId)) return '异常扰乱';
  if (/warden/.test(encounterId)) return '霸体强攻';
  return null;
}

export function ExpeditionScreen({
  player,
  setPlayer,
  pushNotice,
  onClearNotice,
  onOpenFormation,
  onOpenCharacter,
  onNavigate,
}: {
  player: PlayerState;
  setPlayer: Dispatch<SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
  onClearNotice?: () => void;
  onOpenFormation?: () => void;
  onOpenCharacter?: (id: string) => void;
  onNavigate?: (target: NoviceGuideTarget) => void;
}) {
  const [selectedRealm, setSelectedRealm] = useState<ExpeditionRealmId>('realm_shield_corridor');
  const progression = getGameProgression(player);
  const [shaTierByRealm, setShaTierByRealm] = useState<Partial<Record<ExpeditionRealmId, number>>>({});
  const [focusTag, setFocusTag] = useState<Exclude<BlessingTag, '贪婪'> | undefined>(undefined);
  const [mode, setMode] = useState<ExpeditionMode>('empowered');
  const [infusions, setInfusions] = useState<Art['key'][]>([]);
  const [useCharm, setUseCharm] = useState(false);
  const [roamAspectId, setRoamAspectId] = useState<string>('');
  const [roamOffForm, setRoamOffForm] = useState<NatalArtifactForm>('mirror');
  const [swapPick, setSwapPick] = useState<string | null>(null);
  const [formationOpen, setFormationOpen] = useState(false);
  const [talentOpen, setTalentOpen] = useState(false);
  const [karmaOpen, setKarmaOpen] = useState(false);
  const [circuitOpen, setCircuitOpen] = useState(false);
  const [liveWatchMode, setLiveWatchMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('moyu_exp_live_v1');
      if (saved === '0') return false;
      if (saved === '1') return true;
    } catch {
      // 忽略存储限制
    }
    return true;
  });
  const setLiveWatchPref = (next: boolean) => {
    setLiveWatchMode(next);
    try {
      window.localStorage.setItem('moyu_exp_live_v1', next ? '1' : '0');
    } catch {
      // 忽略存储限制
    }
  };
  const [lastBattle, setLastBattle] = useState<{
    battle: BattleState;
    title: string;
    lootSummary?: string;
    deferredNotice?: string;
    pendingState?: PlayerState;
  } | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [retreatConfirmOpen, setRetreatConfirmOpen] = useState(false);
  const [gambleRitual, setGambleRitual] = useState<{
    phase: 'rolling' | 'revealed';
    optionLabel: string;
    won: boolean;
    message: string;
    pendingResult: { ok: boolean; state: PlayerState; message: string; battle?: BattleState };
  } | null>(null);
  const gambleTimerRef = useRef<number | null>(null);
  const [portalStamp, setPortalStamp] = useState<{ mult: string } | null>(null);
  const portalTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (portalTimerRef.current) window.clearTimeout(portalTimerRef.current);
    };
  }, []);

  const run = player.expeditionRun;

  useEffect(() => {
    const ids = new Set<string>(Object.keys(player.formation ?? {}));
    if (run) {
      for (const id of Object.keys(run.formation ?? {})) ids.add(id);
      for (const id of run.reserves ?? []) ids.add(id);
    }
    ids.add('hero');
    preloadInkPortraits([...ids]);
  }, [player.formation, run?.formation, run?.reserves]);

  useEffect(() => {
    if (run?.phase === 'finished') {
      const scroller = document.querySelector('.app-main-scroll');
      if (scroller) scroller.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [run?.phase]);

  useEffect(() => {
    return () => {
      if (gambleTimerRef.current != null) window.clearTimeout(gambleTimerRef.current);
    };
  }, []);
  const meta = normalizeExpeditionMeta(player.expeditionMeta);
  const daoSeals = getDaoSealBalance(player);
  const ascMult = ascensionLootMultiplier(player);
  const karma = getKarmaView(player);
  const canUpgradeAnyTalent = EXPEDITION_TALENTS.some((t) => {
    const lv = meta.talents[t.id] ?? 0;
    return lv < t.maxLevel && daoSeals >= talentUpgradeCost(t, lv);
  });
  const stamina = getStaminaView(player);
  const rationsCount = getItemCount(player, RATIONS_ITEM_ID);
  const charmCount = getItemCount(player, CHARM_ITEM_ID);
  const teaCount = getItemCount(player, TEA_ITEM_ID);
  const demonOptions = availableDemonInfusions(player);
  const build = analyzePlayerBuild(player);
  const targetMechanisms = build.wishlist.length > 0 ? build.wishlist : build.topMechanisms.slice(0, 2);

  const applyResult = (res: { ok: boolean; state: PlayerState; message: string; battle?: BattleState }) => {
    if (res.state !== player) {
      setPlayer(res.state);
      playSfx(res.state.expeditionRun?.outcome === 'cleared' ? 'win' : res.ok ? 'coin' : 'click');
    }
    if (res.state.expeditionRun?.phase === 'finished') {
      onClearNotice?.();
    }
    if (res.battle) {
      const summary = res.state.expeditionRun?.lastBattleSummary;
      const title = summary?.title ?? '秘境战况';
      const delta = summary?.lootDelta;
      const lootParts: string[] = [];
      if (delta) {
        if (delta.gold > 0) lootParts.push(`灵石 +${delta.gold}`);
        if (progression.features.gearForge && delta.fragments > 0) lootParts.push(`器胚碎片 +${delta.fragments}`);
        if (delta.enhanceStones > 0) lootParts.push(`淬灵石 +${delta.enhanceStones}`);
        if (delta.equipmentNames.length > 0) lootParts.push(`装备【${delta.equipmentNames.join('、')}】`);
        if (delta.treasureNames && delta.treasureNames.length > 0) {
          lootParts.push(`奇珍【${delta.treasureNames.join('、')}】`);
        }
      }
      const lootSummary =
        lootParts.length > 0
          ? `本战斩获：${lootParts.join(' · ')}`
          : res.message;
      setLastBattle({ battle: res.battle, title, lootSummary });
      if (liveWatchMode) setReplayOpen(true);
    }
    // 过场切换类提示（已直接翻到新节点/选秘宝/战斗界面）立即清掉上一层残留旧提示，杜绝第 2 层仍悬着第 1 层文案
    const isRedundantTransition =
      res.ok &&
      /^(已踏入【|抵达【|已遇行脚商|辞别行脚商|继续深入第|踏入古传送阵)/.test(res.message);
    if (isRedundantTransition || (res.battle && liveWatchMode)) {
      onClearNotice?.();
    }
    if (
      res.message &&
      !isRedundantTransition &&
      !(res.battle && liveWatchMode) &&
      res.state.expeditionRun?.phase !== 'finished'
    ) {
      pushNotice(res.message);
    }
  };

  /* ═══════════════════════════════════════════════════════════════════════════
   * 状态 A：秘境大厅 —— 第一性原理「零滚屏双栏指挥台」
   * 左栏：2×2 精炼绘卷卡（3秒扫读择卷）
   * 右栏：常驻视野的「炼魔鼎炉 + 模式切换 + 踏入主按钮」（零滚屏直接开打）
   * ═══════════════════════════════════════════════════════════════════════════ */
  if (!run) {
    const progression = getGameProgression(player);
    const filteredRealms = EXPEDITION_REALMS.filter((r) => progression.unlockedRealmIds.includes(r.id));
    const visibleRealms = filteredRealms.length ? filteredRealms : EXPEDITION_REALMS.slice(0, 1);
    const activeRealm =
      visibleRealms.find((r) => r.id === selectedRealm) ?? visibleRealms[0]!;
    const activeRealmId = activeRealm.id;
    const realmLaw = getRealmLaw(activeRealmId);
    const maxUnlockedSha = unlockedShaTierForRealm(player, activeRealmId);
    const selectedSha = progression.features.expeditionSha
      ? Math.min(maxUnlockedSha, shaTierByRealm[activeRealmId] ?? maxUnlockedSha)
      : 0;
    const shaSpec = getShaTierSpec(selectedSha);
    const clearedTierForSelected = meta.highestClearedTierByRealm[activeRealmId];
    const baseInfusionCap = maxInfusionsForRealm(activeRealmId);
    const effectiveInfusionCap = !progression.features.demonInfuse
      ? 0
      : !progression.chosenBranches.includes('demon') && progression.earlyUnlocks.includes('demon_slot')
        ? Math.min(1, baseInfusionCap)
        : baseInfusionCap;
    const activeInfusions = infusions.slice(0, effectiveInfusionCap);
    const boss = previewDemonBoss(activeRealmId, activeInfusions);
    const isMaidenEligible = isMaidenExpeditionEligible(player);
    const canEnter =
      isMaidenEligible ||
      !(mode === 'empowered' && stamina.current < EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost);
    const enterRealm = (realmId: ExpeditionRealmId) => {
      if (!canEnter) return;
      const capForRealm = !progression.features.demonInfuse
        ? 0
        : !progression.chosenBranches.includes('demon') && progression.earlyUnlocks.includes('demon_slot')
          ? Math.min(1, maxInfusionsForRealm(realmId))
          : maxInfusionsForRealm(realmId);
      const capped = infusions.slice(0, capForRealm);
      const maxSha = unlockedShaTierForRealm(player, realmId);
      const tier = progression.features.expeditionSha
        ? Math.min(maxSha, shaTierByRealm[realmId] ?? maxSha)
        : 0;
      applyResult(
        startExpedition(player, realmId, {
          mode,
          shaTier: tier,
          focusTag: daoSeals >= EXPEDITION_PRAYER_COST ? focusTag : undefined,
          demonInfusions: capped,
          useCharm,
          maidenRun: isMaidenEligible ? true : undefined,
        }),
      );
    };
    const toggleInfusion = (id: Art['key']) => {
      setInfusions((cur) => {
        if (cur.includes(id)) return cur.filter((x) => x !== id);
        if (cur.length >= effectiveInfusionCap) return cur;
        return [...cur, id];
      });
    };

    const daoOpen = normalizeDaoOpen(player.daoOpen);
    const avatarReady = canDispatchAvatar(player, activeRealmId);
    const idleAspects = listIdleAspectsForAvatar(player);
    const mountedHeroAspectId = normalizeSoulAspects(player).mounted.hero;
    const mountedHeroAspectDef = mountedHeroAspectId
      ? SOUL_ASPECT_REGISTRY.find((a) => a.id === mountedHeroAspectId)
      : undefined;
    const roamAspectOptions = [
      ...(mountedHeroAspectDef ? [mountedHeroAspectDef] : []),
      ...idleAspects.filter((a) => a.id !== mountedHeroAspectDef?.id),
    ];
    const effectiveRoamAspectId =
      roamAspectOptions.some((a) => a.id === roamAspectId)
        ? roamAspectId
        : (mountedHeroAspectDef?.id ?? idleAspects[0]?.id ?? '');
    const realmMatchesBuild = getRealmMechanisms(activeRealmId).some((m) => targetMechanisms.includes(m));
    const selectRealm = (realmId: ExpeditionRealmId) => {
      setSelectedRealm(realmId);
      const nextCap = !progression.features.demonInfuse
        ? 0
        : !progression.chosenBranches.includes('demon') && progression.earlyUnlocks.includes('demon_slot')
          ? Math.min(1, maxInfusionsForRealm(realmId))
          : maxInfusionsForRealm(realmId);
      setInfusions((cur) => cur.slice(0, nextCap));
    };
    const handleAvatarRoam = () => {
      const res = dispatchAvatarRoam(player, {
        realmId: activeRealm.id,
        aspectId: effectiveRoamAspectId || undefined,
        form: roamOffForm,
      });
      if (res.ok) {
        setPlayer(res.state);
        playSfx(res.rogueTriggered ? 'crit' : 'win');
      } else {
        playSfx('click');
      }
      pushNotice(res.message);
    };
    const handleFightRogue = () => {
      const res = fightRogueAvatar(player);
      if (res.ok) {
        playSfx(res.won ? 'win' : 'crit');
        if (res.battle) {
          onClearNotice?.();
          setLastBattle({
            battle: res.battle,
            title: '✦ 本体擒逆徒 · 叛逃元婴',
            lootSummary: res.message,
            deferredNotice: res.message,
            pendingState: res.state,
          });
          setReplayOpen(true);
          return;
        }
        setPlayer(res.state);
      }
      pushNotice(res.message);
    };

    return (
      <>
        {/* 方案 A：「一卷一世界」古籍翻卷单屏式
         * - 手机端：顶部玉简横滑书签 + 中央一整页当前秘境卷宗 + 底部拇指朱砂启程印（零滚屏！）
         * - 桌面端：左侧线装目录 + 右侧展卷正文
         */}
        <section className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[232px_minmax(0,1fr)]">
          {/* 移动端：顶部横滑玉简书签（一键翻卷） */}
          <nav
            className="no-scrollbar -mx-1 flex min-w-0 items-center gap-1.5 overflow-x-auto px-1 pb-0.5 lg:hidden"
            aria-label="山海秘境书签"
          >
            {visibleRealms.map((r) => {
              const active = r.id === activeRealmId;
              const match = getRealmMechanisms(r.id).some((m) => targetMechanisms.includes(m));
              const abyss = r.id === 'realm_void_abyss';
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectRealm(r.id)}
                  className={`btn-tablet min-h-[34px] shrink-0 px-3 py-1.5 text-xs ${abyss ? 'btn-tablet--crimson' : ''}`}
                >
                  <span className="font-display">{r.name}</span>
                  {match ? <span className="text-[10px] text-amber-300" title="契合当前构筑">✦</span> : null}
                </button>
              );
            })}
            {EXPEDITION_REALMS.filter((r) => !visibleRealms.some((v) => v.id === r.id))
              .slice(0, 2)
              .map((lockedR) => {
                const unlockHint =
                  lockedR.id === 'realm_oil_cavern'
                    ? '渡过第一劫或筑基启封'
                    : lockedR.id === 'realm_raven_cliff' ||
                        lockedR.id === 'realm_blood_tomb' ||
                        lockedR.id === 'realm_mirror_realm'
                      ? '破入开光境（Lv.120）启封'
                      : '破入元婴境（Lv.600）启封';
                return (
                  <button
                    key={lockedR.id}
                    type="button"
                    onClick={() => pushNotice(`【${lockedR.name}】尚未启封：${unlockHint}`)}
                    className="btn-tablet min-h-[36px] shrink-0 px-2.5 py-1.5 text-xs opacity-75"
                  >
                    <span className="font-mono text-[10px] text-stone-300">未启</span>
                    <span className="font-display text-stone-200">{lockedR.name}</span>
                  </button>
                );
              })}
          </nav>

          {/* 桌面端：左侧线装卷目 */}
          <aside className="hidden lg:block lg:border-r lg:border-white/[0.07] lg:pr-4">
            <div className="mb-2 flex items-baseline justify-between px-1">
              <span className="font-display text-sm font-bold tracking-wider text-amber-200/90">山海秘境录</span>
              <span className="font-mono text-[10px] text-muted-foreground">{visibleRealms.length}/{EXPEDITION_REALMS.length} 卷</span>
            </div>
            <nav className="divide-y divide-white/[0.06]" aria-label="山海秘境目录">
              {visibleRealms.map((r, idx) => {
                const active = r.id === activeRealmId;
                const match = getRealmMechanisms(r.id).some((m) => targetMechanisms.includes(m));
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectRealm(r.id)}
                    onDoubleClick={() => {
                      selectRealm(r.id);
                      enterRealm(r.id);
                    }}
                    className={`group flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-3 text-left transition ${
                      active
                        ? 'border-l-2 border-l-amber-400 bg-amber-500/[0.08] text-amber-100'
                        : 'border-l-2 border-l-transparent text-stone-300 hover:bg-white/[0.03] hover:text-stone-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-[11px] text-stone-500">{CN_NUM[idx + 1] ?? idx + 1}</span>
                        <strong className="truncate font-display text-sm font-semibold">{r.name}</strong>
                        {match ? <span className="text-[10px] text-amber-300" title="契合构筑">★</span> : null}
                      </div>
                      <p className="mt-0.5 truncate pl-4 text-[11px] text-muted-foreground">{r.subtitle}</p>
                    </div>
                    <span
                      className={`shrink-0 font-display text-[11px] ${
                        active ? 'text-amber-200' : 'text-stone-500'
                      }`}
                    >
                      {CN_NUM[r.depth] ?? r.depth}层
                    </span>
                  </button>
                );
              })}
              {EXPEDITION_REALMS.filter((r) => !visibleRealms.some((v) => v.id === r.id))
                .slice(0, 2)
                .map((lockedR) => {
                  const unlockHint =
                    lockedR.id === 'realm_oil_cavern'
                      ? '渡过第一劫或筑基启封'
                      : lockedR.id === 'realm_raven_cliff' ||
                          lockedR.id === 'realm_blood_tomb' ||
                          lockedR.id === 'realm_mirror_realm'
                        ? '破入开光境（Lv.120）启封'
                        : '破入元婴境（Lv.600）启封';
                  return (
                    <div
                      key={lockedR.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2.5 text-left opacity-75"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] text-stone-400">未启</span>
                          <strong className="truncate font-display text-xs font-medium text-stone-200">{lockedR.name}</strong>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-stone-300/85">{unlockHint}</p>
                      </div>
                      <span className="shrink-0 font-display text-[10px] text-stone-400">{CN_NUM[lockedR.depth] ?? lockedR.depth}层</span>
                    </div>
                  );
                })}
            </nav>
          </aside>

          {/* 中央展卷正文：一页古籍卷宗（玄墨水墨山水暗底 + 魔主谶言 + 献祭养魔 + 拇指启程区） */}
          <article
            key={activeRealm.id}
            className="folio-frame reveal-up relative overflow-hidden px-3.5 py-3 sm:px-6 sm:py-5"
          >
            <RealmBackdropArt realmId={activeRealm.id} />
            <div className="relative z-10 space-y-2.5 sm:space-y-4">
            {/* 卷首：地名、意境图腾与古卷题记 */}
            <header className="space-y-1.5 sm:space-y-2">
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 space-y-0.5 sm:space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] tracking-wide text-stone-400">
                    <span>{CN_NUM[activeRealm.depth] ?? activeRealm.depth}层秘境</span>
                    <span className="opacity-40">·</span>
                    <span>{activeRealm.subtitle}</span>
                    {realmMatchesBuild ? (
                      <span className="meta-pill meta-pill--gold">★ 契合当前构筑</span>
                    ) : null}
                  </div>
                  <h2 className="font-display text-xl font-bold tracking-[0.12em] text-amber-100 sm:text-3xl">
                    {activeRealm.name}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                    {realmLaw ? (
                      <InfoTip
                        tone="sky"
                        label={<strong className="font-display">{realmLaw.name}</strong>}
                        title={`场地天道 · ${realmLaw.name}`}
                        body={realmLaw.blurb}
                        meta={activeRealm.themeBlurb}
                      />
                    ) : null}
                    {progression.features.expeditionSha ? (
                      <InfoTip
                        tone="amber"
                        label={`煞阶·${shaSpec.label}`}
                        title={`秘境煞阶 · ${shaSpec.label}`}
                        body={shaSpec.affixHint}
                        meta="通关当前煞阶自动解锁下一煞阶"
                      />
                    ) : null}
                  </div>
                </div>
                <div className="shrink-0 scale-90 origin-top-right opacity-90 sm:scale-100">
                  <RealmEmblemSvg realmId={activeRealm.id} active />
                </div>
              </div>
            </header>

            {/* 隐秘⑤：若外派元婴叛逃，在卷首弹出紧急擒逆徒横幅！ */}
            {daoOpen.rogueAvatar ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/65 bg-rose-950/45 px-3.5 py-2.5 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <strong className="font-display text-rose-200">
                    ✦ 飞剑急报 · 你的元婴化身（{daoOpen.rogueAvatar.aspectName}）携宝叛逃！
                  </strong>
                  <p className="text-[11px] italic text-rose-100/85">{daoOpen.rogueAvatar.tauntLine}</p>
                </div>
                <button
                  type="button"
                  onClick={handleFightRogue}
                  className="btn-seal shrink-0 cursor-pointer px-4 py-1.5 text-xs"
                >
                  ✦ 0体力本体擒逆徒 →
                </button>
              </div>
            ) : null}

            {/* 煞阶攀登选择器（选劫海魔修道后揭幕） */}
            {progression.features.expeditionSha ? (
              <section className="space-y-1 border-t border-white/[0.06] pt-2.5 sm:space-y-1.5 sm:pt-3">
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {Array.from({ length: Math.min(MAX_SHA_TIER, maxUnlockedSha + 1) + 1 }).map((_, tier) => {
                    const locked = tier > maxUnlockedSha;
                    const active = tier === selectedSha;
                    const conquered = clearedTierForSelected != null && tier <= clearedTierForSelected;
                    const spec = getShaTierSpec(tier);
                    return (
                      <button
                        key={tier}
                        type="button"
                        disabled={locked}
                        aria-pressed={active}
                        onClick={() => setShaTierByRealm((prev) => ({ ...prev, [activeRealmId]: tier }))}
                        className={`btn-tablet shrink-0 px-2.5 py-0.5 text-[11px] sm:py-1 ${
                          tier > 0 ? 'btn-tablet--crimson' : ''
                        }`}
                      >
                        <span>{locked ? `未启 · ${spec.label}` : spec.label}</span>
                        {conquered ? <span className="text-[10px] text-emerald-300">✓</span> : null}
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* 卷中：守关魔主与献祭养魔（彻底融入卷宗正文，不再另找下方/右侧） */}
            <section className="space-y-2 border-t border-amber-400/12 pt-2.5 sm:space-y-3 sm:pt-3.5">
              <div className="flex items-center gap-2.5 sm:gap-3">
                {(() => {
                  const shaSpecNow = getShaTierSpec(selectedSha);
                  const totalBossPressure = Number((boss.pressureMultiplier * (1 + shaSpecNow.pressureBonus)).toFixed(2));
                  return (
                    <>
                      {effectiveInfusionCap > 0 || selectedSha > 0 ? (
                        <div className="hidden shrink-0 sm:block">
                          <DemonForgeAltarSvg
                            infusedCount={activeInfusions.length}
                            maxCap={Math.max(1, effectiveInfusionCap)}
                            pressureMultiplier={totalBossPressure}
                            relicBonusChance={boss.relicBonusChance}
                          />
                        </div>
                      ) : null}
                      <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-1">
                          <strong className="font-display text-sm font-bold text-amber-100 sm:text-base">
                            {boss.title}
                            {selectedSha > 0 ? <span className="ml-1.5 font-mono text-xs text-rose-300">· {shaSpecNow.label}</span> : null}
                          </strong>
                          {selectedSha > 0 || effectiveInfusionCap > 0 ? (
                            <span className="font-mono text-[11px] text-amber-300/85">
                              {selectedSha > 0 ? `敌压 ×${totalBossPressure.toFixed(2)} · 战利 ×${(1 + shaSpecNow.lootMultiplierBonus).toFixed(2)} · 印+${shaSpecNow.sealBonus}` : ''}
                              {selectedSha > 0 && effectiveInfusionCap > 0 ? ' · ' : ''}
                              {effectiveInfusionCap > 0 ? `养魔 ${activeInfusions.length}/${effectiveInfusionCap}${boss.relicBonusChance > 0 ? ` · 奇物+${Math.round(boss.relicBonusChance * 100)}%` : ''}` : ''}
                            </span>
                          ) : null}
                        </div>
                        <div className="space-y-0.5 text-[11px] text-stone-300/85">
                          {boss.threats.slice(0, 1).map((line, i) => (
                            <p key={i} className="line-clamp-1">
                              {selectedSha > 0
                                ? `${shaSpecNow.label}：敌军攻防血跃升（×${totalBossPressure.toFixed(2)}），通关掉落倍率 ×${(1 + shaSpecNow.lootMultiplierBonus).toFixed(2)} 并解锁下一煞阶。`
                                : line}
                            </p>
                          ))}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* 献祭道韵养魔（需已启【劫海魔修道】或炼魔残槽，且已领悟道韵） */}
              {effectiveInfusionCap > 0 && demonOptions.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <span>炼魔养主</span>
                      <InfoTip
                        iconOnly
                        title="炼魔台养魔"
                        body="战前把已领悟的道韵喂给终层魔主：魔主会变强，但通关额外抬高装备、奇物与天材地宝掉率。"
                      />
                    </span>
                    {activeInfusions.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setInfusions([])}
                        className="text-amber-300/85 hover:text-amber-200 hover:underline"
                      >
                        清空
                      </button>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {demonOptions.map((opt) => {
                      const picked = activeInfusions.includes(opt.id);
                      const mechRec = getArtMechanisms(opt.id).some((m) => targetMechanisms.includes(m));
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={picked}
                          onClick={() => toggleInfusion(opt.id)}
                          className={`btn-tablet btn-tablet--crimson px-2.5 py-1 text-xs ${
                            mechRec && !picked ? '!border-amber-400/45 !text-amber-100' : ''
                          }`}
                        >
                          {picked ? '◈ ' : '+ '}{opt.name}{mechRec && !picked ? '✦' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* 悟道祈愿（第三幕纯净揭幕，桌面与手机双端平权开放） */}
              {progression.features.expeditionPrayer ? (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    <span>流派祈愿</span>
                    <InfoTip
                      iconOnly
                      title="悟道祈愿"
                      body={`消耗 ${EXPEDITION_PRAYER_COST} 悟道印，使本局该流派秘宝在三选一中的出现权重提升至 ×2.2。`}
                    />
                  </span>
                  {EXPEDITION_PRAYER_TAGS.map((tag) => {
                    const picked = focusTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={picked}
                        disabled={!picked && daoSeals < EXPEDITION_PRAYER_COST}
                        onClick={() => setFocusTag(picked ? undefined : tag)}
                        className="btn-tablet px-2 py-0.5 text-[11px]"
                      >
                        {picked ? `✦ ${tag}` : tag}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* 本卷专属秘藏预览（六卷 1 对 1 套装与命名神装池，给玩家明确刷宝目标！） */}
              {(() => {
                const lootPreview = getRealmLootPreview(activeRealm.id);
                const discoveredSet = new Set(player.discoveredNamedGearIds ?? []);
                const sigPity = meta.signaturePityByRealm?.[activeRealm.id] ?? 0;
                return (
                  <div className="rounded-xl border border-amber-400/18 bg-white/[0.025] px-3 py-2 text-[11px] space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-medium text-amber-200/95">
                        ✦ 本卷套装 · {lootPreview.setName}
                      </span>
                      <span className="font-mono text-[10px] text-stone-400">
                        三探必现本卷专属神装 ({sigPity}/3)
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {lootPreview.signatureItems.map((sig) => {
                        const got = discoveredSet.has(sig.id);
                        return (
                          <span
                            key={sig.id}
                            title={sig.hint}
                            className={`rounded border px-1.5 py-0.5 text-[10px] ${
                              got
                                ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                                : 'border-amber-400/25 bg-amber-500/[0.07] text-amber-100/90'
                            }`}
                          >
                            {sig.name}{got ? ' ✓' : ''}
                          </span>
                        );
                      })}
                      {!lootPreview.signatureItems.length ? (
                        <span className="text-[10px] text-stone-300">{lootPreview.setSummary}</span>
                      ) : null}
                    </div>
                  </div>
                );
              })()}

              {/* 掉落预期与引魔香（统一宣纸白数值，实时响应 0体探索 与 满额模式） */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400">
                {mode === 'free_explore' && !isMaidenEligible ? (() => {
                  const freeLeft = getFreeExploreRewardsRemaining(player);
                  return (
                    <span>
                      <b className="font-medium text-emerald-300">0 体力探索</b> · 今日轻量赏金余{' '}
                      <b className="font-mono text-stone-100">{freeLeft}/{FREE_EXPLORE_DAILY_REWARD_LIMIT}</b>
                      {freeLeft > 0
                        ? '（35% 灵石/淬灵材 · 不产修为/培元丹/赠帖进度）'
                        : '（已领满 · 无限 0 产试阵演练）'}
                    </span>
                  );
                })() : (() => {
                  const shaLootMult = 1 + shaSpec.lootMultiplierBonus;
                  const estGold = Math.round(activeRealm.baseGoldPerDepth * shaLootMult);
                  const estFrags = Math.max(activeRealm.baseFragmentsPerDepth, Math.round(activeRealm.baseFragmentsPerDepth * shaLootMult));
                  const treasureSpec = resolveExpeditionTreasureDropSpec(player, activeRealm.id, selectedSha, {
                    demonInfusions: infusions.length,
                    charmActive: useCharm,
                    karmaBonus: karma.tier.treasureChanceBonus,
                    karmaHigh: karma.tier.id === 'tribulation',
                  });
                  return (
                  <span>
                    每层 灵石 <b className="font-mono text-stone-100">{estGold}+</b>
                    {progression.features.gearForge ? (
                      <> · 器胚碎片 <b className="font-mono text-stone-100">{estFrags}+</b></>
                    ) : (
                      <> · 培元丹 / 装备直掉</>
                    )}
                    {progression.features.natalArtifact ? (
                      treasureSpec.eligible ? (
                        <span className="font-mono text-amber-200/95">
                          {' '}· 奇珍：{treasureSpec.label} {Math.round(treasureSpec.chance * 100)}%
                        </span>
                      ) : (
                        <span className="text-stone-400" title={treasureSpec.lockReason}>
                          {' '}· 奇珍：{treasureSpec.label}
                        </span>
                      )
                    ) : null}
                    {selectedSha > 0 ? (
                      <span className="font-mono text-amber-300/90">
                        {' '}· {shaSpec.label} ×{shaLootMult.toFixed(2)}
                      </span>
                    ) : null}
                    {ascMult > 1 ? (
                      <span className="font-mono text-stone-300"> · 破劫 ×{ascMult.toFixed(1)}</span>
                    ) : null}
                    {karma.tier.lootBonus > 0 ? (
                      <span className="font-mono text-amber-300">
                        {' '}· 劫势 +{Math.round(karma.tier.lootBonus * 100)}%
                      </span>
                    ) : null}
                  </span>
                  );
                })()}
                {charmCount > 0 ? (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-stone-200 hover:text-amber-200">
                    <input type="checkbox" checked={useCharm} onChange={(e) => setUseCharm(e.target.checked)} />
                    <span>燃引魔香 +25% ({charmCount})</span>
                  </label>
                ) : null}
              </div>

              {(daoOpen.smuggledBlessings?.length ?? 0) > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/[0.06] px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-amber-200">✦ 元婴走私残韵（破劫/心魔战显灵）：</span>
                  {(daoOpen.smuggledBlessings ?? []).map((bid, idx) => {
                    const def = EXPEDITION_BLESSING_MAP.get(bid);
                    const picked = daoOpen.activeSmuggledBlessing === bid;
                    return (
                      <button
                        key={`${bid}-${idx}`}
                        type="button"
                        onClick={() => {
                          setPlayer((p) => setActiveSmuggledBlessing(p, picked ? undefined : bid));
                          playSfx('click');
                        }}
                        title={def?.blurb}
                        className={`rounded border px-2 py-0.5 text-[10px] transition ${
                          picked
                            ? 'border-amber-400/75 bg-amber-500/20 font-medium text-amber-100'
                            : 'border-white/15 bg-black/25 text-stone-300 hover:border-amber-400/45'
                        }`}
                      >
                        {picked ? '✦ ' : ''}{def?.name ?? bid}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {progression.features.karmaTribulation && (karma.demonReady || karma.state.lucidRunsLeft > 0) ? (
                <div className="hidden flex-wrap items-center justify-between gap-2 border-l-2 border-amber-400/55 bg-white/[0.03] px-3 py-2 text-[11px] sm:flex">
                  {karma.demonReady ? (
                    <span className="text-stone-200">
                      心魔临凡（劫气 {karma.state.heat}）· 0 体力直面【{karma.nextAffix.name}】斩魔必掉天材地宝
                    </span>
                  ) : (
                    <span className="text-stone-200">
                      道心通明加持（余 {karma.state.lucidRunsLeft} 局）：下趟开局 +20 气 +12% 护盾 +1 免费洗签
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setKarmaOpen(true)}
                    className="btn-subtle shrink-0 px-2.5 py-1 text-[11px] text-amber-200"
                  >
                    {karma.demonReady ? '渡心魔劫 →' : '看天机劫盘 →'}
                  </button>
                </div>
              ) : null}
            </section>

            {/* 卷尾：统一材质次级功能钮 + 全屏唯一朱砂启程主印 */}
            <footer className="flex flex-col gap-2.5 border-t border-white/[0.08] pb-24 pt-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:pb-0 sm:pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:justify-start">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setFormationOpen(true)}
                    className="btn-jade min-h-[36px] px-2.5 py-1.5 text-xs sm:px-3"
                  >
                    <span>❖ 九宫阵盘</span>
                  </button>
                  {progression.features.expeditionTalents ? (
                    <button
                      type="button"
                      onClick={() => setTalentOpen(true)}
                      className="btn-jade min-h-[36px] px-2.5 py-1.5 text-xs sm:px-3"
                    >
                      <span>秘境灵枢</span>
                      <span className="font-mono text-[10px] text-stone-400">{daoSeals}印</span>
                      {canUpgradeAnyTalent ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-label="可点亮天赋" />
                      ) : null}
                    </button>
                  ) : null}
                  {progression.features.karmaTribulation ? (
                    <button
                      type="button"
                      onClick={() => setKarmaOpen(true)}
                      className={`btn-jade min-h-[36px] px-2.5 py-1.5 text-xs sm:px-3 ${
                        karma.demonReady ? 'btn-jade--gold' : ''
                      }`}
                    >
                      <span>天机劫盘</span>
                      <span className="font-mono text-[10px] text-stone-400">{karma.state.heat}</span>
                      {karma.demonReady ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-label="可渡心魔劫" />
                      ) : null}
                    </button>
                  ) : null}
                  {progression.features.avatarRoam && avatarReady && !daoOpen.rogueAvatar ? (
                    <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1">
                      {roamAspectOptions.length > 0 ? (
                        <select
                          aria-label="元婴云游法相"
                          value={effectiveRoamAspectId}
                          onChange={(e) => setRoamAspectId(e.target.value)}
                          className="rounded border border-white/10 bg-[#0d1920] px-1.5 py-1 text-[11px] text-amber-100 outline-none"
                        >
                          {roamAspectOptions.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.id === mountedHeroAspectId ? `★ ${a.name}（主挂载）` : a.name}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      <select
                        aria-label="元婴云游副器型"
                        value={roamOffForm}
                        onChange={(e) => setRoamOffForm(e.target.value as NatalArtifactForm)}
                        className="rounded border border-white/10 bg-[#0d1920] px-1.5 py-1 text-[11px] text-stone-200 outline-none"
                      >
                        {NATAL_ARTIFACT_FORMS.map((f) => (
                          <option key={f.id} value={f.id}>
                            副器·{f.shortLabel}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={stamina.current < 10}
                        onClick={handleAvatarRoam}
                        title="遣元婴携所选法相与副器型云游已通秘境，10体真演算结算 85% 基础收益并定向带回奇珍残韵！"
                        className="btn-jade btn-jade--gold px-2.5 py-1 text-xs"
                      >
                        <span>元婴云游 (10体)</span>
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="jade-segment text-[11px]" role="group" aria-label="秘境体力模式">
                  <button
                    type="button"
                    aria-pressed={mode === 'empowered'}
                    onClick={() => setMode('empowered')}
                    className="min-h-[34px]"
                  >
                    {EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost}体力·满额
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === 'free_explore'}
                    onClick={() => setMode('free_explore')}
                    className="is-emerald min-h-[34px]"
                  >
                    0体力·探索
                  </button>
                </div>
              </div>

              {!canEnter && mode === 'empowered' && !isMaidenEligible && stamina.current < EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('free_explore');
                    pushNotice('已切至「0体力·探索」模式，可零消耗继续探索参悟道韵！');
                  }}
                  className="btn-jade btn-jade--gold w-full shrink-0 cursor-pointer whitespace-nowrap px-5 py-2.5 text-sm sm:w-auto sm:py-3"
                >
                  <span>体力不足 ({stamina.current}/{EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost}) · 切至 0体探索 →</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-guide-id="guide-expedition-enter"
                  disabled={!canEnter}
                  onClick={() => enterRealm(activeRealm.id)}
                  className="btn-seal w-full shrink-0 cursor-pointer whitespace-nowrap px-5 py-2.5 text-sm sm:w-auto sm:py-3"
                >
                  <span>
                    踏入{activeRealm.name}
                    {selectedSha > 0 ? ` · ${shaSpec.label}` : ''}
                  </span>
                  <span className="ml-1.5 font-body text-xs font-normal opacity-85">
                    · {isMaidenEligible ? '首探免费' : mode === 'empowered' ? `${EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost}体` : '0体'} →
                  </span>
                </button>
              )}
            </footer>
            </div>
          </article>
        </section>

        {formationOpen ? (
          <QuickFormationDrawer
            player={player}
            setPlayer={setPlayer}
            pushNotice={pushNotice}
            onClose={() => setFormationOpen(false)}
          />
        ) : null}

        {talentOpen ? (
          <ExpeditionTalentDrawer
            player={player}
            setPlayer={setPlayer}
            pushNotice={pushNotice}
            onClose={() => setTalentOpen(false)}
          />
        ) : null}

        {karmaOpen ? (
          <KarmaTribulationDrawer
            player={player}
            setPlayer={setPlayer}
            pushNotice={pushNotice}
            onClose={() => setKarmaOpen(false)}
          />
        ) : null}

        {replayOpen && lastBattle ? (
          <ExpeditionMiniBattleModal
            battle={lastBattle.battle}
            title={lastBattle.title}
            lootSummary={lastBattle.lootSummary}
            heroName={unitDisplayName(player, 'hero')}
            continueLabel="收下没收神物 · 返回秘境 →"
            onClose={() => {
              const msg = lastBattle.deferredNotice;
              const nextState = lastBattle.pendingState;
              setReplayOpen(false);
              if (nextState) setPlayer(nextState);
              if (msg) pushNotice(msg);
            }}
          />
        ) : null}
      </>
    );
  }

  /* ═══════════════════════════════════════════════════════════════════════════
   * 状态 C：秘境归卷结算 —— 独立仪式卷宗（清场去噪，不再嵌在局内星图与血条中间）
   * ═══════════════════════════════════════════════════════════════════════════ */
  const realm = getExpeditionRealm(run.realmId)!;

  if (run.phase === 'finished') {
    const isCleared = run.outcome === 'cleared';
    const isRetreated = run.outcome === 'retreated';
    const isDefeated = run.outcome === 'defeated';
    const sealText = isCleared ? '凯' : isRetreated ? '归' : '退';
    const titleText = isCleared ? '满载凯旋' : isRetreated ? '平安撤离' : '折戟保底';
    const payoutLine = run.history[run.history.length - 1] ?? '';
    // 后端在战败时已将 run.bag.equipment 精简为保底抢回的 1 件最高品质装备
    const keptEquip = run.bag.equipment;
    const keptTreasures = isDefeated ? [] : (run.bag.treasures ?? []);
    const prog = getGameProgression(player);

    // 全队两轨智能换装规划（安全直换轨 vs 构筑抉择轨）
    const beforeEquipPower = displayPartyPower(player);
    const equipPlan = planPartyAutoEquip(player);
    const safeCount = equipPlan.safeSwaps.length;
    const equipPowerDelta = equipPlan.totalSafePowerDelta;
    const highlightCards = [
      ...equipPlan.safeSwaps.slice(0, 2),
      ...equipPlan.buildChoices.slice(0, 2),
    ].slice(0, 3);

    // 闲置白/绿汰换装一键喂给本命法宝（同时返还 50% 装备碎片）
    const wornSet = wornItemIds(player);
    const fodderIds =
      prog.features.natalArtifact && player.natalArtifact
        ? player.inventory
            .filter(
              (e) =>
                !wornSet.has(e.id) &&
                !e.favorite &&
                !isNamedGear(e) &&
                !e.effectAffixId &&
                (e.rarity === 'common' || e.rarity === 'uncommon'),
            )
            .map((e) => e.id)
        : [];

    const handleOneClickEquip = () => {
      const applied = applySafePartyAutoEquip(player);
      if (applied.changed <= 0) return;
      const afterP = displayPartyPower(applied.state);
      setPlayer(applied.state);
      playSfx('win');
      pushNotice(
        `✦ 已为全队一键披挂 ${applied.changed} 件更强装备！战力 ${formatPower(beforeEquipPower)} → ${formatPower(afterP)} (+${formatPower(Math.max(0, afterP - beforeEquipPower))})`,
      );
    };

    const handleSingleSwap = (templateId: string, itemId: string, heroName: string, itemName: string) => {
      const targetItem = player.inventory.find((e) => e.id === itemId);
      const displacedId = targetItem ? player.characterEquip?.[templateId]?.[targetItem.slot] : undefined;
      let next = equipItem(player, itemId, templateId);
      let handDownNote = '';
      if (displacedId && displacedId !== itemId) {
        const handed = applySafePartyAutoEquip(next, new Set([displacedId]));
        if (handed.changed > 0) {
          next = handed.state;
          handDownNote = '，换下旧装已自动顺延披挂给空槽队友';
        }
      }
      setPlayer(next);
      playSfx('coin');
      pushNotice(`✦ 已为 ${heroName} 换上【${itemName}】${handDownNote}！`);
    };

    const handleFeedFodder = () => {
      if (!fodderIds.length) return;
      const res = feedEquipmentToArtifact(player, fodderIds);
      if (res.ok) {
        setPlayer(res.state);
        playSfx('coin');
        pushNotice(
          `✦ 已将 ${fodderIds.length} 件白/绿闲置装喂入本命法宝（灵韵 +${res.expGained}${res.fragmentsRefunded > 0 ? ` · 返还器胚碎片 +${res.fragmentsRefunded}` : ''}）！`,
        );
      } else {
        pushNotice(res.message);
      }
    };

    const compass = isDefeated ? buildGrowthCompass(player, lastBattle?.battle) : null;
    const handleCompassAction = (act: RecoveryAction) => {
      if (act.inlineAction === 'auto_equip_safe' || act.kind === 'auto_equip') {
        handleOneClickEquip();
        return;
      }
      setLastBattle(null);
      setReplayOpen(false);
      setPlayer((p) => clearFinishedExpedition(p));
      if (act.kind === 'formation') {
        onOpenFormation?.();
      } else if (act.kind === 'gacha') {
        onNavigate?.('gacha');
      } else if (act.kind === 'character' && act.targetId) {
        if (
          act.targetId === 'hero' &&
          (act.button.includes('服丹') || act.button.includes('修炼') || act.title.includes('仙途'))
        ) {
          onNavigate?.('home');
        } else {
          onOpenCharacter?.(act.targetId);
        }
      } else if (act.kind === 'workshop') {
        onNavigate?.('workshop:dojo');
      }
    };

    return (
      <>
        <article
          className={`reveal-up mx-auto max-w-2xl rounded-2xl px-4 py-4 sm:px-6 sm:py-5 space-y-4 ${
            isCleared
              ? 'bg-gradient-to-b from-amber-500/[0.12] via-[#13252a]/92 to-[#0e1c21]/95 ring-1 ring-amber-400/25'
              : isRetreated
                ? 'bg-gradient-to-b from-emerald-500/[0.1] via-[#13252a]/92 to-[#0e1c21]/95 ring-1 ring-emerald-400/22'
                : 'bg-gradient-to-b from-rose-950/35 via-[#132227]/92 to-[#0e1b20]/95 ring-1 ring-rose-400/20'
          }`}
        >
          {/* 卷首：印章 + 结局大字 + 秘境进度 */}
          <header className="flex items-center gap-3">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-lg font-bold shadow ${
                isCleared
                  ? 'vermilion-seal'
                  : isRetreated
                    ? 'border border-emerald-400/55 bg-emerald-900/60 text-emerald-100'
                    : 'border border-rose-400/45 bg-rose-950/70 text-rose-200'
              }`}
              aria-hidden="true"
            >
              {sealText}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-amber-300/80">
                <span>{realm.name}</span>
                <span className="opacity-40">·</span>
                <span>第 {run.depth}/{run.maxDepth} 层</span>
                <span className="opacity-40">·</span>
                <span className="font-mono">倍率 ×{run.riskMultiplier.toFixed(2)}</span>
              </div>
              <h2 className="mt-0.5 font-display text-xl font-bold tracking-[0.14em] text-amber-100 sm:text-2xl">
                {titleText}
              </h2>
            </div>
          </header>

          {/* 实得收获账簿（全趟次统一 2×2 四格核心收益 + 折叠其余材料，彻底杜绝首屏腰斩！） */}
          <section className="space-y-3 border-t border-white/[0.08] pb-24 pt-3 text-xs sm:pb-4">
            <div className="space-y-2">
              <div className="text-[11px] text-muted-foreground">本趟收获（已自动收入行囊）</div>
              {(() => {
                const rawTokens = payoutLine
                  .replace(/^[^：:]+[：:]/, '')
                  .split(/[，,、；;]/)
                  .map((s) => s.trim())
                  .filter(Boolean);
                const chips: { label: string; value: string; highlight?: boolean }[] = [];
                const extraNotes: string[] = [];
                const treasureNameSet = new Set(
                  [...HEAVENLY_TREASURE_MAP.values()].map((t) => t.name),
                );
                for (const tok of rawTokens) {
                  const m = tok.match(/^(.+?)\s*([+×]\s*\d+(?:\.\d+)?)$/);
                  if (m) {
                    const num = Number(m[2]!.replace(/[+×\s]/g, ''));
                    if (num <= 0) continue;
                    const lbl = m[1]!.trim();
                    chips.push({
                      label: lbl,
                      value: m[2]!.replace(/\s+/g, ''),
                      highlight:
                        /寻访|悟道|培元丹|经验/.test(lbl) ||
                        (lbl === '装备' && keptEquip.some((e) => e.rarity === 'legendary' || e.rarity === 'epic')),
                    });
                  } else if (
                    !/天机劫气|解锁【|^天材地宝[：:]|^唤醒名宿法相/.test(tok) &&
                    !treasureNameSet.has(tok)
                  ) {
                    extraNotes.push(tok);
                  }
                }
                // 全趟次统一 2×2 精简 4 格主收益 + 其余材料折叠，保证手机 390×844 一屏看完收获与高光换装！
                const primaryChips = chips
                  .filter((c) => /灵石|修为|经验|培元丹|装备|寻访/.test(c.label))
                  .slice(0, 4);
                const shownPrimary = primaryChips.length ? primaryChips : chips.slice(0, 4);
                // 悟道印已在下方独立金色横幅完整展示，装备在下方「本趟所获装备」独立展示，均不在折叠区重复复读
                const secondaryChips = chips.filter(
                  (c) => !shownPrimary.includes(c) && !/悟道印/.test(c.label) && c.label !== '装备',
                );
                // 仅在真实首通本卷（run.firstRealmCleared === true）时展示「首通礼赏」金色横幅，杜绝重复通关误报首通
                const isGenuineFirstClear = run.firstRealmCleared === true;
                const firstClearParts = isGenuineFirstClear
                  ? extraNotes.filter((n) => /首通|寻访帖|可去道友·寻访/.test(n))
                  : [];
                const firstClearText = firstClearParts
                  .map((s) => s.replace(/^[✦\s]+/, ''))
                  .join('，');
                const otherNotes = extraNotes.filter((n) => !firstClearParts.includes(n));
                return chips.length > 0 ? (
                  <>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {shownPrimary.map((c, idx) => (
                        <div
                          key={`${c.label}-${idx}`}
                          className={`rounded-lg border px-2.5 py-1.5 ${
                            c.highlight
                              ? 'border-amber-400/30 bg-amber-500/[0.07]'
                              : 'border-white/[0.07] bg-white/[0.025]'
                          }`}
                        >
                          <div className="truncate text-[10px] text-stone-400">{c.label}</div>
                          <div className={`font-mono text-sm font-semibold tabular-nums ${c.highlight ? 'text-amber-200' : 'text-stone-100'}`}>
                            {c.value}
                          </div>
                        </div>
                      ))}
                    </div>
                    {secondaryChips.length > 0 ? (
                      <details className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5 text-[11px] text-stone-400">
                        <summary className="cursor-pointer select-none hover:text-amber-200">
                          其余材料（{secondaryChips.length} 项）▾
                        </summary>
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-stone-300">
                          {secondaryChips.map((c, idx) => (
                            <span key={`${c.label}-${idx}`}>
                              {c.label} <b className="text-stone-100">{c.value}</b>
                            </span>
                          ))}
                        </div>
                      </details>
                    ) : null}
                    {firstClearText ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/45 bg-amber-500/12 px-3 py-2 text-xs font-medium text-amber-100">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="shrink-0 rounded bg-amber-400/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                            首通礼赏
                          </span>
                          <span className="min-w-0 flex-1">{firstClearText}</span>
                        </div>
                        {onNavigate && /法相/.test(firstClearText) ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPlayer(clearFinishedExpedition(player));
                              onNavigate('characters');
                            }}
                            className="btn-jade btn-jade--gold min-h-[36px] shrink-0 whitespace-nowrap px-3 py-1 text-[11px]"
                          >
                            去附体法相 →
                          </button>
                        ) : onNavigate && /寻访/.test(firstClearText) && !run.maidenFree ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPlayer(clearFinishedExpedition(player));
                              onNavigate('gacha');
                            }}
                            className="btn-jade btn-jade--gold min-h-[36px] shrink-0 whitespace-nowrap px-3 py-1 text-[11px]"
                          >
                            前往寻访 →
                          </button>
                        ) : onNavigate && /奇珍|法宝/.test(firstClearText) && prog.features.natalArtifact ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPlayer(clearFinishedExpedition(player));
                              onNavigate('workshop:artifact');
                            }}
                            className="btn-jade btn-jade--gold min-h-[36px] shrink-0 whitespace-nowrap px-3 py-1 text-[11px]"
                          >
                            处置奇珍 →
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                    {otherNotes.length > 0 ? (
                      <p className="text-[11px] leading-relaxed text-amber-100/90">
                        {otherNotes.join(' · ')}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="text-sm leading-relaxed text-amber-100/95">
                    {payoutLine || `灵石 +${run.bag.gold} · 器胚碎片 +${run.bag.fragments}`}
                  </p>
                );
              })()}
            </div>

            {/* 所获器物 + 高光对比换装卡 + 内联一键全队披挂/喂法宝 */}
            {keptEquip.length > 0 || highlightCards.length > 0 ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    {isDefeated
                      ? `✦ 折戟抢回保底装备（${keptEquip.length} 件）`
                      : `本趟所获装备（${keptEquip.length} 件）`}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {safeCount > 0 && equipPowerDelta > 0 ? (() => {
                      const runDropIds = new Set(keptEquip.map((e) => e.id));
                      const bagSwapCount = equipPlan.safeSwaps.filter((s) => !runDropIds.has(s.item.id)).length;
                      return (
                      <button
                        type="button"
                        onClick={handleOneClickEquip}
                        className="btn-gilt min-h-[34px] cursor-pointer px-3 py-1 text-[11px] font-semibold"
                      >
                        ✦ 一键全队披挂 ({safeCount}件{bagSwapCount > 0 ? `·含行囊${bagSwapCount}` : ''} · +{formatPower(equipPowerDelta)})
                      </button>
                      );
                    })() : null}
                    {fodderIds.length > 0 ? (
                      <button
                        type="button"
                        onClick={handleFeedFodder}
                        className="btn-subtle min-h-[34px] cursor-pointer px-2.5 py-1 text-[11px] text-amber-200/90"
                      >
                        白/绿装喂法宝 ({fodderIds.length}件·返碎片)
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* 2~3 张高光替换 / 构筑抉择卡（严格对齐真实品阶色与 10× 统一展示口径！） */}
                {highlightCards.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {highlightCards.map((rec) => {
                      const rar = rec.item.rarity;
                      const isChoice = rec.category === 'build_choice';
                      const runDropIds = new Set(keptEquip.map((e) => e.id));
                      const isFromBag = !runDropIds.has(rec.item.id);
                      const cardTone =
                        rar === 'legendary'
                          ? 'border-amber-400/75 bg-gradient-to-r from-amber-500/20 via-[#1a150b]/90 to-[#0e171c]/95 shadow-[0_0_18px_rgba(245,158,11,0.24)]'
                          : rar === 'epic'
                            ? 'border-violet-400/55 bg-gradient-to-r from-violet-500/18 via-[#171222]/90 to-[#0e171c]/95'
                            : rar === 'rare'
                              ? 'border-sky-400/45 bg-gradient-to-r from-sky-500/14 via-[#0f1c26]/90 to-[#0e171c]/95'
                              : rar === 'uncommon'
                                ? 'border-emerald-400/40 bg-emerald-950/25'
                                : 'border-white/15 bg-white/[0.03]';
                      const titleTone =
                        rar === 'legendary'
                          ? 'text-amber-100'
                          : rar === 'epic'
                            ? 'text-violet-100'
                            : rar === 'rare'
                              ? 'text-sky-100'
                              : rar === 'uncommon'
                                ? 'text-emerald-100'
                                : 'text-stone-200';
                      return (
                        <div
                          key={`${rec.templateId}-${rec.item.id}`}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 ${cardTone}`}
                        >
                          <EquipmentArt
                            slot={rec.slot}
                            preset={resolveWorldPreset(player)}
                            itemName={rec.item.name}
                            className="h-9 w-9 shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="rounded bg-white/10 px-1.5 py-px text-[10px] text-stone-200">
                                {rec.heroName}·{rec.slotLabel}
                              </span>
                              {isFromBag ? (
                                <span className="rounded bg-amber-500/15 px-1 py-px text-[9px] text-amber-200/85">行囊旧存</span>
                              ) : null}
                              <strong className={`truncate font-display text-xs ${titleTone}`}>
                                {rec.displayName}
                              </strong>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-stone-300">
                              {rec.statDiffs.length > 0 ? (
                                <span className="text-[9px] text-stone-400">换装净增</span>
                              ) : null}
                              {rec.statDiffs.map((d) => (
                                <span
                                  key={d.label}
                                  className={d.tagOnly ? 'text-amber-200' : d.delta > 0 ? 'text-emerald-300' : 'text-rose-300'}
                                >
                                  {d.tagOnly ? `✦ ${d.label}` : `${d.label}${d.delta > 0 ? `+${d.delta}` : d.delta}`}
                                </span>
                              ))}
                              {rec.displayPowerDelta > 0 ? (
                                <span className="font-semibold text-amber-200">+{formatPower(rec.displayPowerDelta)}</span>
                              ) : null}
                            </div>
                            {rec.activatedSetLabel ? (
                              <p className="text-[10px] font-medium text-amber-200">✦ {rec.activatedSetLabel}</p>
                            ) : rec.tradeoffReason ? (
                              <p className="text-[10px] text-amber-300/85">⚖ {rec.tradeoffReason}</p>
                            ) : null}
                          </div>
                          {isChoice ? (
                            <button
                              type="button"
                              onClick={() => handleSingleSwap(rec.templateId, rec.item.id, rec.heroName, rec.displayName)}
                              className="btn-jade btn-jade--gold min-h-[32px] shrink-0 px-2.5 py-1 text-[10px]"
                            >
                              换给{rec.heroName.slice(0, 3)}
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {/* 其余未展入上方高光卡的本趟掉落装备胶囊预览（杜绝同件装备上下重复陈列两遍！） */}
                {(() => {
                  const shownCardIds = new Set(highlightCards.map((c) => c.item.id));
                  const restDrops = keptEquip.filter((e) => !shownCardIds.has(e.id));
                  if (!restDrops.length) return null;
                  return (
                  <div className="flex flex-wrap gap-1.5">
                    {restDrops.map((eq) => {
                      const named = isNamedGear(eq);
                      const statPreview = Object.entries(eq.baseStats)
                        .filter(([, v]) => Number(v) > 0)
                        .slice(0, 1)
                        .map(([k, v]) => `${k === 'atk' ? '攻' : k === 'def' ? '防' : k === 'res' ? '抗' : k === 'maxHp' ? '血' : '速'}+${k === 'spd' ? Math.round(Number(v)) : displayStat(Number(v))}`)
                        .join('');
                      return (
                        <span
                          key={eq.id}
                          title={eq.affixes.map((a) => `${a.name}${formatAffixLine(a).valueText}`).join(' · ')}
                          className={`loot-pill loot-pill--${eq.rarity}`}
                        >
                          {named ? '✦ ' : ''}{equipmentDisplayName(eq)}{statPreview ? ` (${statPreview})` : ''}
                        </span>
                      );
                    })}
                  </div>
                  );
                })()}
              </div>
            ) : null}

            {/* 秘境折戟：内嵌「3 秒破局罗盘」Top-3 高性价比提战动作（上方已有「一键全队披挂」时自动去重） */}
            {isDefeated && compass ? (() => {
              const topHasAutoEquip = (keptEquip.length > 0 || highlightCards.length > 0) && safeCount > 0 && equipPowerDelta > 0;
              const visibleCompassActions = topHasAutoEquip
                ? compass.actions.filter((a) => a.kind !== 'auto_equip' && a.inlineAction !== 'auto_equip_safe')
                : compass.actions;
              if (!visibleCompassActions.length) return null;
              return (
              <div className="space-y-2 rounded-xl border border-amber-400/35 bg-amber-500/[0.06] p-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="font-display text-xs text-amber-200">✦ 破局罗盘 · {compass.headline}</strong>
                </div>
                <div className="space-y-1.5">
                  {visibleCompassActions.map((act, i) => (
                    <div
                      key={`${act.kind}-${i}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-black/25 px-2.5 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-stone-100">{act.title}</div>
                        <p className="text-[10px] text-stone-400">{act.detail}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCompassAction(act)}
                        className="btn-jade btn-jade--gold min-h-[34px] shrink-0 whitespace-nowrap px-2.5 py-1 text-[11px]"
                      >
                        {act.button}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              );
            })() : null}

            {(() => {
              const bothLockedEarly =
                keptTreasures.length > 0 &&
                Boolean(run.earnedSeals) &&
                !prog.features.natalArtifact &&
                !prog.features.expeditionTalents;
              if (bothLockedEarly) {
                return (
                  <p className="border-l-2 border-amber-400 pl-2.5 text-xs font-medium text-amber-200">
                    ✦ 已收存奇珍（{keptTreasures.map((id) => HEAVENLY_TREASURE_MAP.get(id)?.name ?? id).join('、')}）与悟道印 +{run.earnedSeals}，后续破境即启封
                  </p>
                );
              }
              return (
                <>
                  {keptTreasures.length > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-400 pl-2.5 text-xs font-semibold text-amber-200">
                      <span className="min-w-0 flex-1">
                        ✦ 喜获奇珍：{keptTreasures.map((id) => HEAVENLY_TREASURE_MAP.get(id)?.name ?? id).join('、')}
                        {!prog.features.natalArtifact ? '（已妥善存封，静候破境启封）' : ''}
                      </span>
                      {prog.features.natalArtifact && onNavigate ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPlayer(clearFinishedExpedition(player));
                            onNavigate('workshop:artifact');
                          }}
                          className="btn-jade btn-jade--gold shrink-0 whitespace-nowrap px-2.5 py-1 text-[11px]"
                        >
                          赴洞府三选一处置 →
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  {run.earnedSeals ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-400/80 pl-2.5 text-xs font-medium text-amber-200">
                      <span className="min-w-0 flex-1">
                        ✦ 永久获得：悟道印 +{run.earnedSeals}
                        {!prog.features.expeditionTalents ? '（已妥善存封，后续悟道可用）' : ''}
                      </span>
                      {prog.features.expeditionTalents ? (
                        <button
                          type="button"
                          onClick={() => setTalentOpen(true)}
                          className="btn-subtle shrink-0 whitespace-nowrap px-2.5 py-1 text-[11px] text-amber-200"
                        >
                          秘境灵枢永久强化 →
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </>
              );
            })()}

            {run.karmaDelta && prog.features.karmaTribulation ? (
              <p className="border-l-2 border-rose-400/75 pl-2.5 text-xs font-medium text-rose-200">
                ☯ 天机劫气 {run.karmaDelta > 0 ? `+${run.karmaDelta}` : run.karmaDelta} → 当前 {karma.state.heat}/100（{karma.tier.label}）
                {karma.demonReady ? ' · 心魔劫已现世，返大厅可 0 体力斩魔！' : ''}
              </p>
            ) : null}

            {run.unlockedNextShaTier != null && prog.features.expeditionSha ? (
              <p className="border-l-2 border-rose-400/80 pl-2.5 text-xs font-semibold text-rose-200">
                ✦ 解锁更高难度：{realm.name} · 【{getShaTierSpec(run.unlockedNextShaTier).label}】！
              </p>
            ) : null}

            {run.bag.discoveredResonances.length > 0 && prog.tabs.codex ? (
              <p className="border-l-2 border-amber-400/70 pl-2.5 text-xs font-medium text-amber-200">
                ✦ 新收录《道藏》三才共鸣 {run.bag.discoveredResonances.length} 项
              </p>
            ) : null}

            {run.bag.enlightenedLabels.length > 0 &&
            (prog.features.twinForge || prog.tabs.codex) ? (
              <p className="border-l-2 border-emerald-400/70 pl-2.5 text-xs font-medium text-emerald-300">
                ✦ 战场证道新悟：{run.bag.enlightenedLabels.join('、')}
              </p>
            ) : null}

            {run.lastBattleSummary ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-3 py-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium text-stone-200">
                    终战：{run.lastBattleSummary.title}
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {run.lastBattleSummary.turns}回合
                    {run.lastBattleSummary.totalDamage != null ? ` · 总伤 ${formatStat(run.lastBattleSummary.totalDamage)}` : ''}
                    {run.lastBattleSummary.ruleDamageSharePct != null ? ` · 因果 ${run.lastBattleSummary.ruleDamageSharePct}%` : ''}
                  </div>
                </div>
                {lastBattle ? (
                  <button
                    type="button"
                    onClick={() => setReplayOpen(true)}
                    className="btn-jade btn-jade--gold min-h-[36px] px-3.5 py-1.5 text-xs"
                  >
                    ▶ 回放终战
                  </button>
                ) : null}
              </div>
            ) : null}

            <details className="pb-4 text-[11px] text-muted-foreground sm:pb-1">
              <summary className="cursor-pointer py-1 hover:text-amber-200">
                查看本趟秘境行程（{run.history.length} 步）
              </summary>
              <div className="mt-1.5 space-y-1 border-l border-white/10 pl-3 text-stone-300/90">
                {run.history.map((line, i) => (
                  <p key={i}>· {line}</p>
                ))}
              </div>
            </details>
          </section>

          {/* 卷尾：紧凑单行 52px 吸底栏（首探隐藏「再探此卷」确保必经 Act 2 洞府初开揭幕仪式！） */}
          <footer className="sticky -bottom-8 z-20 -mx-4 flex min-h-[52px] items-center justify-end gap-2 border-t border-white/[0.1] bg-[#0e1c21] px-4 py-2 shadow-[0_-8px_20px_rgba(7,14,18,0.85)] sm:bottom-0 sm:-mx-6 sm:bg-[#0e1c21]/95 sm:px-6 sm:pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:shadow-none">
            {!run.maidenFree ? (
              <button
                type="button"
                className="btn-jade btn-jade--gold min-h-[38px] flex-1 cursor-pointer whitespace-nowrap px-3 py-2 text-xs font-semibold sm:flex-none sm:px-4"
                onClick={() => {
                  const cleared = clearFinishedExpedition(player);
                  const cost = EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost;
                  const nextMode: ExpeditionMode =
                    getStaminaView(cleared).current >= cost ? 'empowered' : 'free_explore';
                  const nextSha = run.shaTier ?? 0;
                  const started = startExpedition(cleared, run.realmId, {
                    mode: nextMode,
                    shaTier: nextSha,
                  });
                  setLastBattle(null);
                  setReplayOpen(false);
                  if (started.ok) {
                    setPlayer(started.state);
                    playSfx('coin');
                  } else {
                    setPlayer(cleared);
                    pushNotice(started.message);
                  }
                }}
              >
                {stamina.current >= EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost
                  ? `再探此卷 (${EXPEDITION_ECONOMY_CONFIG.empoweredStaminaCost}体)`
                  : '再探此卷 (0体)'}
              </button>
            ) : null}
            <button
              type="button"
              className="btn-seal min-h-[38px] flex-1 cursor-pointer whitespace-nowrap px-4 py-2 text-xs font-semibold sm:flex-none sm:min-w-[180px] sm:px-5 sm:text-sm"
              onClick={() => {
                setLastBattle(null);
                setReplayOpen(false);
                setPlayer((p) => clearFinishedExpedition(p));
              }}
            >
              收好战利品 · 归卷 →
            </button>
          </footer>
        </article>

        {replayOpen && lastBattle ? (
          <ExpeditionMiniBattleModal
            battle={lastBattle.battle}
            title={lastBattle.title}
            lootSummary={lastBattle.lootSummary}
            heroName={unitDisplayName(player, 'hero')}
            defaultSpeed={run.maidenFree ? 1 : undefined}
            continueLabel={isCleared ? '查看最终收获 →' : '查看本趟结算 →'}
            onClose={() => setReplayOpen(false)}
          />
        ) : null}

        {talentOpen ? (
          <ExpeditionTalentDrawer
            player={player}
            setPlayer={setPlayer}
            pushNotice={pushNotice}
            onClose={() => setTalentOpen(false)}
          />
        ) : null}

        {karmaOpen ? (
          <KarmaTribulationDrawer
            player={player}
            setPlayer={setPlayer}
            pushNotice={pushNotice}
            onClose={() => setKarmaOpen(false)}
          />
        ) : null}
      </>
    );
  }

  /* ═══════════════════════════════════════════════════════════════════════════
   * 状态 B：秘境局内 —— 「山海分支星图 + 单手竹签」桌游桌面
   * ═══════════════════════════════════════════════════════════════════════════ */
  const deployedIds = Object.keys(run.formation).sort((a, b) => (run.formation[a] ?? 9) - (run.formation[b] ?? 9));
  const isUntouchedPhase =
    run.phase === 'choosing' || (run.phase === 'blessing_pick' && Boolean(run.pendingDraftIsOpening));
  const canRefundBack = run.depth === 1 && isUntouchedPhase && run.history.length <= 1;
  const runRealmLaw = getRealmLaw(run.realmId);
  const runShaTier = run.shaTier ?? 0;
  const runSynergies = computeActiveSynergies(run.blessings);
  const hasCampfireForge = getExpeditionTalentLevel(player, 'talent_campfire_forge') > 0;
  const hasThirdReserve = getExpeditionTalentLevel(player, 'talent_third_reserve') > 0;

  const isMaidenFirstFloor = Boolean(run.maidenFree && run.depth === 1);
  const autoOpeningBlessingDef =
    isMaidenFirstFloor && run.blessings.length > 0
      ? EXPEDITION_BLESSING_MAP.get(run.blessings[0]!)
      : undefined;

  return (
    <section className="space-y-4 pb-24 sm:pb-16">
      {/* 1. 无框山海画布顶栏 + 悬浮星图（首探第 1 层隐藏进阶控件，兑现 3 秒看懂、2 步出剑！） */}
      <header className="reveal-up space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (canRefundBack) {
                  applyResult(cancelUntouchedExpedition(player));
                } else {
                  setRetreatConfirmOpen(true);
                }
              }}
              className="btn-subtle min-h-[36px] px-3 py-1.5 text-xs"
            >
              {canRefundBack ? '← 返回选卷' : '← 提前撤退'}
            </button>
            <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="vermilion-seal h-6 w-6 shrink-0 rounded text-[11px]" aria-hidden="true">
                {CN_NUM[run.depth] ?? run.depth}
              </span>
              <strong className="font-display text-base font-bold text-stone-100">{realm.name}</strong>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              {runShaTier > 0 ? (
                <span className="meta-pill meta-pill--gold">{getShaTierSpec(runShaTier).label}</span>
              ) : null}
              {!isMaidenFirstFloor && runRealmLaw ? (
                <InfoTip
                  label={runRealmLaw.shortTag}
                  title={`本卷天道 · ${runRealmLaw.shortTag}`}
                  tone="stone"
                  body={runRealmLaw.blurb}
                />
              ) : null}
              {run.focusTag ? (
                <span className="meta-pill">祈愿·{run.focusTag}</span>
              ) : null}
              <span className="text-xs text-muted-foreground">
                第 {run.depth}/{run.maxDepth} 层
                {!isMaidenFirstFloor ? (
                  <> · 倍率 <b className="font-mono text-stone-100">×{run.riskMultiplier.toFixed(2)}</b></>
                ) : null}
              </span>
            </div>
          </div>

          {!isMaidenFirstFloor ? (
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="text-[11px] text-stone-300">
                暂存 灵石 <b className="font-mono text-amber-300">{run.bag.gold}</b>
                {progression.features.gearForge ? (
                  <> · 器胚碎片 <b className="font-mono">{run.bag.fragments}</b></>
                ) : null}{' '}
                · 装备 <b className="font-mono">{run.bag.equipment.length}</b>
              </span>
              <div className="jade-segment text-[11px]" role="group" aria-label="战况演播模式">
                <button
                  type="button"
                  aria-pressed={liveWatchMode}
                  onClick={() => setLiveWatchPref(true)}
                  className="min-h-[36px]"
                >
                  实况
                </button>
                <button
                  type="button"
                  aria-pressed={!liveWatchMode}
                  onClick={() => setLiveWatchPref(false)}
                  className="min-h-[36px]"
                >
                  瞬算
                </button>
              </div>
              <button
                type="button"
                onClick={() => setFormationOpen(true)}
                className="btn-jade min-h-[36px] px-2.5 py-1 text-[11px]"
              >
                ❖ 阵盘
              </button>
            </div>
          ) : autoOpeningBlessingDef ? (
            <span className="meta-pill meta-pill--gold text-[11px]">
              ✦ 开局获赐：{autoOpeningBlessingDef.name}
            </span>
          ) : null}
        </div>

        {!isMaidenFirstFloor ? (
          <ExpeditionStarMap
            depth={run.depth}
            maxDepth={run.maxDepth}
            choices={run.phase === 'choosing' ? run.currentChoices : []}
            canClickChoices={run.phase === 'choosing'}
            onPickNode={(nodeId) => applyResult(chooseExpeditionNode(player, nodeId))}
          />
        ) : null}
      </header>

      {/* 2. 主交互焦点区：首探第 1 层单卡直击首战，后续层展露三列迷雾命签 */}
      {run.phase === 'choosing' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="font-display text-sm font-bold text-amber-100 sm:text-base">
              {isMaidenFirstFloor
                ? '首探初锋 · 点击即刻开战'
                : run.currentChoices.length === 1 && run.currentChoices[0]?.kind === 'boss'
                  ? `第 ${CN_NUM[run.depth] ?? run.depth} 层 · 守关魔主现身`
                  : `第 ${CN_NUM[run.depth] ?? run.depth} 层迷雾岔路 · 择签前行`}
            </strong>
            {teaCount >= 1 && run.currentChoices.length > 1 ? (
              <button
                type="button"
                onClick={() => applyResult(useExpeditionConsumable(player, TEA_ITEM_ID))}
                className="btn-jade btn-jade--gold px-3 py-1 text-[11px]"
              >
                饮悟道茶 · 重窥（余 {teaCount}）
              </button>
            ) : null}
          </div>
          <div
            className={
              run.currentChoices.length === 1
                ? 'mx-auto grid max-w-md grid-cols-1 gap-2 sm:gap-3'
                : 'grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3'
            }
          >
            {run.currentChoices.map((node, idx) => {
              const style = NODE_STYLE[node.kind];
              const optCount = node.eventOptions?.length ?? 0;
              const dynamicTag =
                node.kind === 'stele' && optCount >= 2
                  ? `${optCount === 2 ? '二' : optCount === 3 ? '三' : optCount}选一机缘`
                  : node.kind === 'skirmish' && !progression.features.gearForge
                    ? '灵石与装备'
                    : style.summaryTag;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => applyResult(chooseExpeditionNode(player, node.id))}
                  style={{ animationDelay: `${idx * 35}ms` }}
                  className="clickable-card omen-card reveal-up flex w-full items-stretch overflow-hidden rounded-xl p-0 text-left sm:flex-col"
                >
                  <div className={`w-1 shrink-0 sm:h-1 sm:w-full ${style.stripe}`} />
                  <div className="flex flex-1 items-center justify-between gap-2.5 px-3 py-2.5 sm:flex-col sm:items-stretch sm:justify-between sm:p-4">
                    <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:flex-col sm:gap-2">
                      <div className="flex items-center gap-2 sm:w-full sm:justify-between">
                        <NodeSigilSvg kind={node.kind} />
                        <span className={`${style.pill} sm:ml-auto`}>{style.label}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="font-display text-sm text-stone-100 sm:text-base">{node.title}</strong>
                          <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-amber-200/85">{dynamicTag}</span>
                          {enemyTacticalTag(node.encounterId) ? (
                            <span className="rounded border border-rose-400/30 bg-rose-500/12 px-1.5 py-0.5 text-[10px] text-rose-200">
                              {enemyTacticalTag(node.encounterId)}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                          {node.hint}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-xs font-medium text-amber-300/90 sm:mt-3 sm:border-t sm:border-white/[0.08] sm:pt-2.5 sm:text-right">
                      <span className="sm:hidden">{node.kind === 'boss' ? '决战魔主 →' : '→'}</span>
                      <span className="hidden sm:inline">{style.actionText}</span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {run.phase === 'event' && run.activeNode && (
        <div className="xuan-scroll-panel rounded-xl border-amber-400/45 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <NodeSigilSvg kind={run.activeNode.kind} />
              <div>
                <strong className="font-display text-base font-bold text-amber-200">{run.activeNode.title}</strong>
                <p className="text-xs text-muted-foreground">{run.activeNode.hint}</p>
              </div>
            </div>
            {run.activeNode.kind === 'campfire' ? (
              hasCampfireForge ? (
                <button
                  type="button"
                  onClick={() => setCircuitOpen(true)}
                  className="rounded-full bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-100 ring-1 ring-amber-400/55 transition hover:bg-amber-500/30"
                >
                  ✦ 临阵调法（改因果法阵）
                </button>
              ) : (
                <span className="text-[11px] text-stone-400">灵枢点亮「营火悟阵」可临阵改法阵</span>
              )
            ) : null}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(() => {
              const avgHpRatio =
                deployedIds.length > 0
                  ? deployedIds.reduce((sum, id) => sum + (run.hpRatios[id] ?? 1), 0) / deployedIds.length
                  : 1;
              return (run.activeNode.eventOptions ?? []).map((opt) => {
                const isChain = opt.effect === 'chain_foreshadow' || opt.effect === 'chain_payoff';
                const isGamble = opt.effect === 'gamble_blessing';
                const isWastedHeal =
                  avgHpRatio >= 0.96 &&
                  (opt.effect === 'camp_heal' || (/回血|休整疗伤|营火回血/.test(opt.label) && !/气|悟道|秘宝/.test(opt.label)));
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (isGamble) {
                        const res = resolveExpeditionEvent(player, opt.id);
                        const won = !/反噬|落空|失血|失败/.test(res.message);
                        playSfx('click');
                        setGambleRitual({
                          phase: 'rolling',
                          optionLabel: opt.label,
                          won,
                          message: res.message,
                          pendingResult: res,
                        });
                        if (gambleTimerRef.current != null) window.clearTimeout(gambleTimerRef.current);
                        gambleTimerRef.current = window.setTimeout(() => {
                          playSfx(won ? 'win' : 'crit');
                          setGambleRitual((cur) => (cur ? { ...cur, phase: 'revealed' } : null));
                        }, 780);
                        return;
                      }
                      applyResult(resolveExpeditionEvent(player, opt.id));
                    }}
                    className={`omen-card rounded-lg border p-3.5 text-left transition ${
                      isChain
                        ? 'border-amber-400/70 bg-gradient-to-br from-rose-500/18 via-amber-500/12 to-black/35 hover:border-amber-300'
                        : isWastedHeal
                          ? 'border-white/10 bg-black/20 opacity-75 hover:border-white/25'
                          : 'border-border bg-black/30 hover:border-amber-400/70 hover:bg-amber-500/12'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className={`text-xs font-semibold ${isWastedHeal ? 'text-stone-300' : 'text-amber-100'}`}>
                        {opt.label}
                      </span>
                      {isChain ? (
                        <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                          {opt.effect === 'chain_payoff' ? '✦ 暗线收束' : '✦ 机缘暗线'}
                        </span>
                      ) : isWastedHeal ? (
                        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-stone-400">
                          全队已满血
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{opt.blurb}</div>
                  </button>
                );
              });
            })()}
          </div>
        </div>
      )}

      {run.phase === 'merchant' && run.activeNode && (() => {
        const availableGold = player.gold + run.bag.gold;
        return (
        <div className="xuan-scroll-panel rounded-xl border-amber-400/45 p-4 pb-20 space-y-3 sm:pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <strong className="font-display text-base font-bold text-amber-200">
                秘境行脚商 · 可用灵石 {availableGold}
              </strong>
              <div className="text-[11px] text-stone-400">
                优先花本趟暂存（{run.bag.gold}），不足再扣库藏（{player.gold}）
              </div>
            </div>
            <button
              type="button"
              className="btn-jade btn-jade--gold shrink-0 px-4 py-2 text-xs font-semibold"
              onClick={() => applyResult(leaveExpeditionMerchant(player))}
            >
              辞别行脚商 · 深入第 {run.depth + 1} 层 →
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {(run.activeNode.merchantOffers ?? []).map((offer) => {
              const bDef = offer.kind === 'blessing' ? EXPEDITION_BLESSING_MAP.get(offer.refId) : undefined;
              const isOwnedNow = Boolean(bDef && run.blessings.includes(offer.refId));
              const ownedRank = !offer.sold && isOwnedNow ? (run.blessingStacks?.[offer.refId] ?? 1) : 0;
              const nextRank = bDef ? Math.min(bDef.maxRank ?? 3, ownedRank + 1) : 1;
              const prevSyns = new Set(runSynergies.map((s) => s.id));
              const completesSyn =
                !offer.sold && bDef && !isOwnedNow
                  ? computeActiveSynergies([...run.blessings, offer.refId]).find((s) => !prevSyns.has(s.id))
                  : undefined;
              const displayBlurb =
                offer.sold && bDef
                  ? formatBlessingBlurb(bDef, run.blessingStacks?.[offer.refId] ?? 1)
                  : bDef && ownedRank > 0
                    ? formatBlessingBlurb(bDef, nextRank)
                    : offer.blurb;
              const cantAfford = !offer.sold && availableGold < offer.costGold;
              const deficitGold = Math.max(0, offer.costGold - availableGold);
              return (
              <button
                key={offer.id}
                type="button"
                disabled={offer.sold || cantAfford}
                onClick={() => applyResult(buyExpeditionMerchantOffer(player, offer.id))}
                className={`omen-card rounded-lg border p-3.5 text-left transition ${
                  offer.sold
                    ? 'border-white/10 bg-black/20 opacity-50 cursor-default'
                    : cantAfford
                      ? 'border-white/10 bg-black/20 opacity-65 cursor-not-allowed'
                      : completesSyn
                        ? 'border-amber-300/70 bg-black/30 ring-1 ring-amber-400/45 hover:border-amber-300'
                        : 'border-border bg-black/30 hover:border-amber-400/65'
                }`}
              >
                <div className="flex justify-between gap-2 text-xs font-semibold text-foreground">
                  <span className="flex flex-wrap items-center gap-1">
                    <span className={cantAfford ? 'text-stone-400' : ''}>{offer.label}</span>
                    {bDef ? <span className="meta-pill text-[9px]">{bDef.tag}</span> : null}
                    {!offer.sold && ownedRank > 0 ? (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-px font-mono text-[10px] font-semibold text-emerald-300">
                        ↑ 升至{RANK_NUM[nextRank] ?? nextRank}重
                      </span>
                    ) : null}
                  </span>
                  <span className={`shrink-0 whitespace-nowrap font-mono ${offer.sold ? 'text-emerald-300/80' : cantAfford ? 'text-rose-300' : 'text-amber-300'}`}>
                    {offer.sold ? '✓ 已购' : cantAfford ? `缺 ${deficitGold} 灵石` : `${offer.costGold} 灵石`}
                  </span>
                </div>
                {completesSyn && !cantAfford ? (
                  <p className="mt-1 rounded border border-amber-400/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                    ✦ 羁绊成型：【{completesSyn.name}】
                  </p>
                ) : null}
                <p className="mt-1 text-[11px] text-muted-foreground">{displayBlurb}</p>
              </button>
              );
            })}
          </div>
        </div>
        );
      })()}

      {run.phase === 'retreat_choice' && (
        <div className="xuan-scroll-panel rounded-xl border-cyan-400/45 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="font-display text-base font-bold text-amber-100">古传送阵 · 进退抉择</strong>
            <span className="font-mono text-xs text-stone-300">
              倍率 ×{run.riskMultiplier.toFixed(2)} · 灵石 {run.bag.gold} · 装 {run.bag.equipment.length}
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => applyResult(decideExpeditionRetreat(player, 'retreat'))}
              className="clickable-card omen-card flex flex-col justify-between rounded-lg p-3.5 text-left"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-xs text-stone-100">见好就收 · 平安撤离</strong>
                  <span className="rounded bg-emerald-500/18 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200">零风险</span>
                </div>
                <p className="mt-1.5 text-[11px] text-stone-300">
                  100% 稳拿当前暂存（灵石 {run.bag.gold}{progression.features.gearForge ? ` · 器胚碎片 ${run.bag.fragments}` : ''} · 装备 {run.bag.equipment.length} 件）
                </p>
              </div>
              <p className="mt-2 font-mono text-[10px] text-stone-400">当前倍率 ×{run.riskMultiplier.toFixed(2)} · 立刻结算归卷</p>
            </button>
            <button
              type="button"
              onClick={() => {
                const res = decideExpeditionRetreat(player, 'push_deeper');
                if (res.ok) {
                  const nextMult = (run.riskMultiplier * 1.4).toFixed(2);
                  setPlayer(res.state);
                  playSfx('win');
                  onClearNotice?.();
                  setPortalStamp({ mult: nextMult });
                  if (portalTimerRef.current) window.clearTimeout(portalTimerRef.current);
                  portalTimerRef.current = window.setTimeout(() => {
                    setPortalStamp(null);
                  }, 520);
                  pushNotice(`✦ 定契加码！倍率跃升至 ×${nextMult}，直闯关底魔主！`);
                } else {
                  pushNotice(res.message);
                }
              }}
              className="clickable-card omen-card flex flex-col justify-between rounded-lg border-amber-400/35 p-3.5 text-left"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-xs text-amber-200">加码深入 · 冲关底魔主</strong>
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">倍率 +40%</span>
                </div>
                <p className="mt-1.5 text-[11px] text-stone-300">
                  {resolveExpeditionTreasureDropSpec(player, run.realmId, run.shaTier ?? 0).eligible
                    ? `倍率跃升至 ×${(run.riskMultiplier * 1.4).toFixed(2)}，通关必夺魔主高阶装备与奇珍`
                    : `倍率跃升至 ×${(run.riskMultiplier * 1.4).toFixed(2)}，通关必夺魔主精良装备与丰厚灵石`}
                </p>
              </div>
              <p className="mt-2 font-mono text-[10px] text-amber-300/80">风险提示：战败仅保底 40% 基础材 + 1 件最高品质装备</p>
            </button>
          </div>
        </div>
      )}

      {run.phase === 'blessing_pick' && run.pendingBlessingChoices && run.pendingBlessingChoices.length > 0 && (
        <div className="reveal-up space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-display text-sm font-bold text-amber-100 sm:text-base">
                {run.pendingDraftIsOpening ? '✦ 开局秘宝 · 择一' : '✦ 胜战秘宝 · 择一'}
              </strong>
              {run.pendingPoolOdds ? (
                <InfoTip
                  tone="stone"
                  label={run.maidenFree ? '秘宝品阶' : '六阶气运池'}
                  title={run.maidenFree ? '初探秘宝品阶说明' : '六阶天道秘宝气运金字塔'}
                  body={
                    <div className="space-y-1.5">
                      <p className="text-stone-300">
                        {run.maidenFree
                          ? '初探以凡/灵/玄三阶秘宝筑底，同名叠重（Ⅰ→Ⅲ），同系 2 条即可激活羁绊；后续深入更深秘境将解锁地/仙/鸿蒙神物。'
                          : '前层以凡/灵/玄筑底，随层数深入、煞阶、养魔与气运天赋抬升地/仙/鸿蒙出率；同名叠重（Ⅰ→Ⅲ），同系 2 条激活羁绊。'}
                      </p>
                      <div className="grid grid-cols-3 gap-1.5 pt-1 font-mono text-[11px]">
                        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-stone-400" />凡品 <b className="text-stone-300">{run.pendingPoolOdds.mortal}%</b></span>
                        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-400" />灵品 <b className="text-emerald-200">{run.pendingPoolOdds.spirit}%</b></span>
                        <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-sky-400" />玄品 <b className="text-sky-200">{run.pendingPoolOdds.mystic ?? 0}%</b></span>
                        {!run.maidenFree ? (
                          <>
                            <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-violet-400" />地品 <b className="text-violet-200">{run.pendingPoolOdds.earth ?? 0}%</b></span>
                            <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-300" />仙品 <b className="text-amber-300">{run.pendingPoolOdds.immortal}%</b></span>
                            <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-rose-400" />鸿蒙 <b className="text-rose-300">{run.pendingPoolOdds.primordial}%</b></span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  }
                />
              ) : null}
            </div>
            {(() => {
              const reroll = getExpeditionRerollPreview(run);
              const disabled = reroll.exhausted || (reroll.freeLeft <= 0 && player.gold < reroll.nextGoldCost);
              if (run.maidenFree && disabled) return null;
              return (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => applyResult(rerollExpeditionBlessings(player))}
                  className={
                    disabled
                      ? 'btn-subtle shrink-0 px-3 py-1 text-[11px] opacity-55'
                      : 'btn-jade btn-jade--gold shrink-0 px-3 py-1 text-[11px]'
                  }
                  title="优先用免费洗签；付费洗签按 35 → 70 → 140 灵石递增，每轮最多 3 次"
                >
                  <span>↻ 洗签</span>
                  <span className="font-mono text-[10px] text-amber-300">
                    {reroll.freeLeft > 0
                      ? `免费 余${reroll.freeLeft}`
                      : reroll.exhausted
                        ? `已满 ${reroll.maxPaid}/${reroll.maxPaid}`
                        : `${reroll.nextGoldCost}石 (${reroll.usedPaid}/${reroll.maxPaid})`}
                  </span>
                </button>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
            {run.pendingBlessingChoices.map((bid, idx) => {
              const def = EXPEDITION_BLESSING_MAP.get(bid);
              if (!def) return null;
              const tierStyle = TIER_CARD_STYLE[def.poolTier];
              const tierLabel = BLESSING_TIER_META[def.poolTier].label;
              const curRank = run.blessings.includes(bid) ? (run.blessingStacks?.[bid] ?? 1) : 0;
              const nextRank = Math.min(def.maxRank ?? 3, curRank + 1);
              const prevSyns = new Set(runSynergies.map((s) => s.id));
              const completesSyn =
                curRank === 0
                  ? computeActiveSynergies([...run.blessings, bid]).find((s) => !prevSyns.has(s.id))
                  : undefined;

              return (
                <button
                  key={bid}
                  type="button"
                  aria-label={`择取此秘宝：${def.name}`}
                  onClick={() => applyResult(pickExpeditionBlessing(player, bid))}
                  style={{ animationDelay: `${idx * 35}ms` }}
                  className={`omen-card reveal-up flex h-full w-full items-stretch overflow-hidden rounded-xl p-0 text-left sm:flex-col ${tierStyle.row}`}
                >
                  <div className={`w-1 shrink-0 sm:h-1 sm:w-full ${tierStyle.stripe}`} />
                  <div className="flex flex-1 items-center justify-between gap-2.5 px-3 py-2.5 sm:flex-col sm:items-stretch sm:justify-between sm:p-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] leading-tight ${tierStyle.badge}`}>
                          {def.poolTier === 'primordial' ? '禁 · ' : ''}{tierLabel}
                        </span>
                        <span className="meta-pill text-[10px]">{def.tag}</span>
                        {completesSyn ? (
                          <span className="rounded border border-amber-300/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                            ✦ {completesSyn.name.includes('羁绊') ? completesSyn.name : `羁绊·${completesSyn.name}`}
                          </span>
                        ) : null}
                        {def.isPact ? (
                          <span className="seal-tag px-1.5 py-0 text-[10px]">魔契</span>
                        ) : null}
                      </div>
                      <strong className={`block font-display text-sm sm:text-base ${tierStyle.title}`}>
                        {def.name}
                      </strong>
                      {curRank > 0 ? (
                        <div className="font-mono text-[10px] font-semibold text-emerald-300">
                          ↑ 升至{RANK_NUM[nextRank] ?? nextRank}重
                        </div>
                      ) : null}
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-stone-300/90 sm:line-clamp-4">
                        {formatBlessingBlurb(def, nextRank)}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-amber-300/90 sm:mt-3 sm:border-t sm:border-white/[0.08] sm:pt-2.5 sm:text-right">
                      {curRank > 0 ? '升重领悟 →' : '择此秘宝 →'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 本局已激活羁绊 + 已得四阶秘宝 + 连锁暗线标记（首探第 1 层顶栏已显「开局获赐」，此处不重复渲染） */}
      {!isMaidenFirstFloor && (runSynergies.length > 0 || run.blessings.length > 0 || (run.chainFlags?.length ?? 0) > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {runSynergies.map((syn) => (
            <span
              key={syn.id}
              className="inline-flex items-center rounded-full border border-emerald-400/55 bg-emerald-950/65 px-2.5 py-0.5 shadow-[0_0_12px_rgba(16,185,129,0.22)]"
            >
              <InfoTip
                label={<strong className="font-semibold text-emerald-200">✦ {syn.name}</strong>}
                title={`已激活羁绊 · ${syn.name}`}
                tone="emerald"
                body={syn.blurb}
              />
            </span>
          ))}
          {run.blessings.map((bid) => {
            const def = EXPEDITION_BLESSING_MAP.get(bid);
            const rank = run.blessingStacks?.[bid] ?? 1;
            const tone =
              def?.poolTier === 'primordial'
                ? 'rose'
                : def?.poolTier === 'immortal' || def?.poolTier === 'earth'
                  ? 'amber'
                  : def?.poolTier === 'mystic'
                    ? 'emerald'
                    : def?.poolTier === 'spirit'
                      ? 'sky'
                      : 'stone';
            return (
              <InfoTip
                key={bid}
                label={`✦ ${def?.name ?? bid}${rank > 1 ? `·${RANK_NUM[rank] ?? rank}重` : ''}`}
                title={`${def?.name ?? bid}${rank > 1 ? `（${RANK_NUM[rank] ?? rank}重）` : ''}`}
                tone={tone}
                body={def ? formatBlessingBlurb(def, rank) : ''}
                meta={def ? `${BLESSING_TIER_META[def.poolTier].label} · ${def.tag}` : undefined}
              />
            );
          })}
          {(run.chainFlags?.length ?? 0) > 0 ? (
            <InfoTip
              label={`✦ 暗线 ×${run.chainFlags!.length}`}
              title="奇遇连锁暗线"
              tone="rose"
              body="深入第 4 层后遇到古碑或奇遇节点必定收束，直赠仙品或鸿蒙神物。"
            />
          ) : null}
        </div>
      )}

      {/* 3. 底部轻量队伍状态条（移除冗余的「上战大捷」卡片，战报统一收进页底折叠「最近战况」） */}
      <div className="border-t border-white/8 pt-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-amber-100/90">
            出战主力{run.reserves.length > 0 ? (swapPick ? '（点击下方候补换上）' : '（点主力可轮换候补）') : ''}
          </span>
          {(() => {
            const needsHeal = [...deployedIds, ...run.reserves].some(
              (id) => Math.round((run.hpRatios[id] ?? 1) * 100) < 100,
            );
            if (!needsHeal) return null;
            return (
              <button
                type="button"
                disabled={rationsCount < 1}
                onClick={() => applyResult(useExpeditionConsumable(player, RATIONS_ITEM_ID))}
                title="消耗 1 颗调息丹回复全队 35% 生命"
                className="btn-jade min-h-[34px] px-3 py-1 text-[11px] disabled:opacity-50"
              >
                {rationsCount >= 1 && !needsHeal
                  ? `全队满血（调息丹余 ${rationsCount}）`
                  : `服调息丹 +35%血（余 ${rationsCount}）`}
              </button>
            );
          })()}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {deployedIds.map((id) => {
            const ratio = Math.round((run.hpRatios[id] ?? 1) * 100);
            const picked = swapPick === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSwapPick(picked ? null : id)}
                className={`rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                  picked
                    ? 'bg-amber-500/18 ring-1 ring-amber-400/60'
                    : 'bg-white/[0.03] hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex justify-between">
                  <b className="text-foreground">{unitDisplayName(player, id)}</b>
                  <span className={ratio < 40 ? 'font-mono font-bold text-rose-300' : 'font-mono font-semibold text-emerald-300'}>
                    {ratio}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-white/10">
                  <div
                    className={`h-1.5 rounded-full transition-all ${ratio < 40 ? 'bg-rose-400' : 'bg-emerald-400'}`}
                    style={{ width: `${ratio}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {run.reserves.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] text-muted-foreground">
              候补（每层自回 {hasThirdReserve ? 35 : 25}%）：
            </span>
            {run.reserves.map((rid) => {
              const ratio = Math.round((run.hpRatios[rid] ?? 1) * 100);
              return (
                <button
                  key={rid}
                  type="button"
                  disabled={!swapPick}
                  onClick={() => {
                    if (!swapPick) return;
                    applyResult(swapExpeditionReserve(player, swapPick, rid));
                    setSwapPick(null);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                    swapPick
                      ? 'border-amber-400/65 bg-amber-500/20 font-medium text-amber-100 hover:bg-amber-500/30'
                      : 'border-border bg-black/25 text-muted-foreground opacity-80'
                  }`}
                >
                  {unitDisplayName(player, rid)}（{ratio}%）{swapPick ? ' ← 换上' : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 可折叠行程与最近战况（合并原「上战大捷」的连携高光与回放入口，零重复占位；手机单行防折行与底栏避让） */}
      <div className="grid grid-cols-1 gap-2 text-xs sm:flex sm:flex-wrap">
        {run.lastBattleSummary && (
          <details className="xuan-scroll-panel min-w-0 flex-1 rounded-lg p-2.5 text-foreground">
            <summary className="cursor-pointer truncate font-medium">
              最近战况：{run.lastBattleSummary.title}（{run.lastBattleSummary.won ? '胜' : '败'} · {run.lastBattleSummary.turns}回合
              {run.lastBattleSummary.ruleDamageSharePct != null ? ` · 因果 ${run.lastBattleSummary.ruleDamageSharePct}%` : ''}
              {run.lastBattleSummary.maxChainDepth ? ` · ${run.lastBattleSummary.maxChainDepth}段连携` : ''}
              {run.lastBattleSummary.resonances.length ? ` · ✦${run.lastBattleSummary.resonances.join('/')}` : ''}）
            </summary>
            <div className="mt-2 space-y-1.5 text-[11px] text-muted-foreground">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {run.lastBattleSummary.totalDamage != null ? (
                    <span className="font-mono text-stone-300">总伤 {formatStat(run.lastBattleSummary.totalDamage)}</span>
                  ) : null}
                  {(run.lastBattleSummary.topTriggers ?? []).map((t) => (
                    <span
                      key={t.name}
                      className="rounded-full border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[10px] text-amber-200"
                    >
                      {t.name} ×{t.count}
                    </span>
                  ))}
                </div>
                {lastBattle ? (
                  <button
                    type="button"
                    onClick={() => setReplayOpen(true)}
                    className="btn-jade btn-jade--gold px-2.5 py-0.5 text-[11px]"
                  >
                    ▶ 回放九宫实况
                  </button>
                ) : null}
              </div>
              {(run.lastBattleSummary.highlightLines ?? []).length > 0 ? (
                <div className="space-y-0.5 border-l border-amber-400/30 pl-2 text-stone-300">
                  {run.lastBattleSummary.highlightLines!.map((line, i) => (
                    <p key={i}>• {line}</p>
                  ))}
                </div>
              ) : null}
              <div className="space-y-0.5">
                {run.lastBattleSummary.logTail.map((line, i) => <p key={i}>{line}</p>)}
              </div>
            </div>
          </details>
        )}
        <details className="xuan-scroll-panel flex-1 rounded-lg p-2.5 text-foreground">
          <summary className="cursor-pointer font-medium">秘境行程（{run.history.length} 步）</summary>
          <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
            {run.history.map((line, i) => <p key={i}>• {line}</p>)}
          </div>
        </details>
      </div>

      {gambleRitual ? (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-[#060d11]/88 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="残血豪赌台掷签仪式"
        >
          <div
            style={{ maxWidth: '25rem' }}
            className={`mx-auto w-full rounded-2xl border p-5 text-center shadow-2xl transition-all duration-300 ${
              gambleRitual.phase === 'rolling'
                ? 'border-amber-400/60 bg-[#101c22] shadow-[0_0_38px_rgba(245,158,11,0.28)]'
                : gambleRitual.won
                  ? 'border-amber-300/85 bg-gradient-to-b from-amber-500/25 via-[#161e1d] to-[#0c161b] shadow-[0_0_48px_rgba(245,158,11,0.45)]'
                  : 'border-rose-500/75 bg-gradient-to-b from-rose-950/75 via-[#1c1116] to-[#0d1418] shadow-[0_0_42px_rgba(225,29,72,0.42)]'
            }`}
          >
            {gambleRitual.phase === 'rolling' ? (
              <div className="space-y-3 py-3">
                <div className="mx-auto flex h-16 w-16 animate-bounce items-center justify-center rounded-2xl border border-amber-400/60 bg-amber-500/15 font-display text-3xl text-amber-200 shadow-[0_0_24px_rgba(245,158,11,0.32)]">
                  签
                </div>
                <p className="font-mono text-[11px] tracking-[0.26em] text-amber-300/85">天命掷签 · 判吉凶</p>
                <strong className="block font-display text-lg text-amber-100">押血落签，静待天意揭晓…</strong>
                <p className="text-[11px] text-stone-400">{gambleRitual.optionLabel}</p>
              </div>
            ) : (
              <div className="reveal-up space-y-3.5 py-2">
                <div
                  className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border font-display text-3xl font-bold ${
                    gambleRitual.won
                      ? 'border-amber-300 bg-amber-500/25 text-amber-100 shadow-[0_0_28px_rgba(245,158,11,0.45)]'
                      : 'border-rose-400 bg-rose-600/25 text-rose-100 shadow-[0_0_28px_rgba(225,29,72,0.45)]'
                  }`}
                >
                  {gambleRitual.won ? '吉' : '凶'}
                </div>
                <p className={`font-mono text-[11px] tracking-[0.24em] ${gambleRitual.won ? 'text-amber-300' : 'text-rose-300'}`}>
                  {gambleRitual.won ? '✦ 鸿运当头 · 豪赌大胜 ✦' : '☠ 血契反噬 · 险中求生'}
                </p>
                <p className="text-sm leading-relaxed text-stone-100">{gambleRitual.message}</p>
                <button
                  type="button"
                  onClick={() => {
                    const res = gambleRitual.pendingResult;
                    setGambleRitual(null);
                    applyResult(res);
                  }}
                  className={`${gambleRitual.won ? 'btn-gilt' : 'btn-seal'} min-h-[42px] w-full text-sm font-semibold`}
                >
                  {gambleRitual.won ? '收下秘宝 · 继续前行 →' : '咬牙稳住 · 继续前行 →'}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {replayOpen && lastBattle ? (
        <ExpeditionMiniBattleModal
          battle={lastBattle.battle}
          title={lastBattle.title}
          lootSummary={lastBattle.lootSummary}
          heroName={unitDisplayName(player, 'hero')}
          defaultSpeed={run.maidenFree ? 1 : undefined}
          continueLabel={
            run.phase === 'blessing_pick'
              ? '收下战利品 · 择取秘宝 →'
              : '收下战利品 · 继续前行 →'
          }
          onClose={() => setReplayOpen(false)}
        />
      ) : null}

      {formationOpen ? (
        <QuickFormationDrawer
          player={player}
          setPlayer={setPlayer}
          pushNotice={pushNotice}
          onClose={() => setFormationOpen(false)}
        />
      ) : null}

      {circuitOpen ? (
        <QuickCircuitDrawer
          player={player}
          setPlayer={setPlayer}
          pushNotice={pushNotice}
          onClose={() => setCircuitOpen(false)}
        />
      ) : null}

      {talentOpen ? (
        <ExpeditionTalentDrawer
          player={player}
          setPlayer={setPlayer}
          pushNotice={pushNotice}
          onClose={() => setTalentOpen(false)}
        />
      ) : null}

      {portalStamp ? (
        <div
          className="pointer-events-none fixed inset-0 z-[115] flex items-center justify-center bg-black/30 backdrop-blur-[1px]"
          aria-hidden="true"
        >
          <div className="reveal-up flex flex-col items-center gap-2 rounded-2xl border border-amber-400/60 bg-[#10181f]/95 px-8 py-6 text-center shadow-[0_0_48px_rgba(245,158,11,0.38)]">
            <span className="vermilion-seal h-14 w-14 rounded-xl text-2xl font-bold shadow-[0_0_24px_rgba(225,29,72,0.45)]">
              契
            </span>
            <strong className="font-display text-lg tracking-[0.18em] text-amber-200">
              定契加码 · 直闯魔主
            </strong>
            <span className="font-mono text-sm font-bold text-amber-300">
              收益倍率跃升 ×{portalStamp.mult}
            </span>
          </div>
        </div>
      ) : null}

      {retreatConfirmOpen ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={() => setRetreatConfirmOpen(false)}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-label="确认平安撤离"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '24rem' }}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-amber-400/30 bg-[#101c22] p-5 text-left shadow-2xl"
          >
            <header className="space-y-1">
              <h3 className="font-display text-lg font-bold text-amber-100">确认见好就收 · 平安撤离？</h3>
              <p className="text-xs leading-relaxed text-stone-300">
                当前位于【{realm.name}】第 {run.depth}/{run.maxDepth} 层。撤离将全额带走本趟已暂存收获并提前结束本趟探境，已投入体力不退还。
              </p>
            </header>
            <div className="flex flex-wrap gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 font-mono text-[11px] text-stone-200">
              <span>暂存 灵石 {run.bag.gold}</span>
              {progression.features.gearForge ? <span>· 器胚碎片 {run.bag.fragments}</span> : null}
              <span>· 装备 {run.bag.equipment.length}件</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRetreatConfirmOpen(false)}
                className="btn-jade py-2 text-xs"
              >
                继续探索
              </button>
              <button
                type="button"
                onClick={() => {
                  setRetreatConfirmOpen(false);
                  applyResult(decideExpeditionRetreat(player, 'retreat'));
                }}
                className="btn-seal py-2 text-xs"
              >
                确认撤离结算
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
