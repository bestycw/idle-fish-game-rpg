import {
  ALL_SLOTS,
  BREW_PILL_ID,
  CULTIVATION_NODES_PER_TIER,
  MAX_PARTY_SIZE,
  UNIT_TEMPLATES,
  adventureProgressLabel,
  applySafePartyAutoEquip,
  breakthroughLabel,
  brewPreview,
  chooseOpeningTechnique,
  claimNoviceGuideStep,
  clearBattleSession,
  clearFinishedExpedition,
  clearParallelMainlineDefeatRipple,
  clearSecretToast,
  displayCharacterPower,
  displayPartyPower,
  formatPower,
  formatChapterBattleWaveProgress,
  getCaveMarketStock,
  getDungeon,
  getGameProgression,
  getIdleDojoView,
  getNoviceGuideView,
  getProgress,
  isContentUnlocked,
  isGearDungeonId,
  isOwned,
  needsPrologue,
  normalizeFormation,
  OPENING_TECHNIQUES,
  overLevelCount,
  pendingChapterBattleWaves,
  performBossKeySilentAction,
  placeUnit,
  previewCultivationStep,
  recordBossKeyStealth,
  resolveWorldPreset,
  startExpedition,
  tGearDungeonName,
  totalTreasureCount,
  type GachaPullItem,
  type GameAct,
  type NoviceGuideTarget,
  type PlayerState,
  type RecoveryAction,
} from '@moyu/game-core';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ActUnlockCeremonyModal } from '@/components/game/ActUnlockCeremonyModal';
import { BottomNav, type NavTab, type PrimaryNavTab } from '@/components/game/BottomNav';
import { GameShell } from '@/components/game/GameShell';
import { ObtainOverlay } from '@/components/game/ObtainOverlay';
import { MobileResourceStrip, StatusBar } from '@/components/game/StatusBar';
import { BattlePrepScreen } from './features/battle/BattlePrepScreen';
import type { PartnerRosterFilters } from './features/character/PartnerRosterScreen';
import { HomeSanctuaryScreen } from './features/home/HomeSanctuaryScreen';
import { TrialsScreen, type TrialsCategory } from './features/hub/TrialsScreen';
import { webPlatformAdapter } from './adapters/platform';
import { playSfx, setSfxSuppressed } from './lib/sfx';
import { unitDisplayName } from './lib/unitName';
import { useToastNotifications } from './hooks/useToastNotifications';
import { bootstrapSession, usePlayerPersistence } from './hooks/usePlayerPersistence';
import { useBattleController } from './hooks/useBattleController';

const PrologueScreen = lazy(() =>
  import('./features/hub/PrologueScreen').then((m) => ({ default: m.PrologueScreen })),
);
const BattleScreen = lazy(() =>
  import('./features/battle/BattleScreen').then((m) => ({ default: m.BattleScreen })),
);
const ResultScreen = lazy(() =>
  import('./features/result/ResultScreen').then((m) => ({ default: m.ResultScreen })),
);
const SettingsModal = lazy(() =>
  import('./components/game/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const BossKeyOverlay = lazy(() =>
  import('./components/game/BossKeyOverlay').then((m) => ({ default: m.BossKeyOverlay })),
);
const PartnerRosterScreen = lazy(() =>
  import('./features/character/PartnerRosterScreen').then((m) => ({ default: m.PartnerRosterScreen })),
);
const CharacterStage = lazy(() =>
  import('./features/character/CharacterStage').then((m) => ({ default: m.CharacterStage })),
);
const FormationScreen = lazy(() =>
  import('./features/character/FormationScreen').then((m) => ({ default: m.FormationScreen })),
);
const GachaScreen = lazy(() =>
  import('./features/gacha/GachaScreen').then((m) => ({ default: m.GachaScreen })),
);
const InventoryPanel = lazy(() =>
  import('./features/inventory/InventoryPanel').then((m) => ({ default: m.InventoryPanel })),
);
const WorkshopScreen = lazy(() =>
  import('./features/inventory/WorkshopScreen').then((m) => ({ default: m.WorkshopScreen })),
);
const DaoCodexScreen = lazy(() =>
  import('./features/codex/DaoCodexScreen').then((m) => ({ default: m.DaoCodexScreen })),
);

type Screen =
  | 'prologue'
  | 'home'
  | 'trials'
  | 'workshop'
  | 'codex'
  | 'battle_prep'
  | 'battle'
  | 'result'
  | 'characters'
  | 'character'
  | 'formation'
  | 'gacha'
  | 'bag';

function screenToTab(screen: Screen): NavTab {
  if (screen === 'home') return 'home';
  if (screen === 'codex') return 'codex';
  if (screen === 'workshop') return 'workshop';
  if (screen === 'trials') return 'trials';
  if (screen === 'gacha') return 'gacha';
  if (screen === 'characters' || screen === 'character' || screen === 'formation') return 'characters';
  if (screen === 'bag') return 'bag';
  return 'home';
}

const SEEN_ACT_STORAGE_KEY = 'moyu_seen_act_v1';

function readInitialSeenAct(initialAct: GameAct): GameAct {
  try {
    const raw = window.localStorage.getItem(SEEN_ACT_STORAGE_KEY);
    if (raw == null) {
      window.localStorage.setItem(SEEN_ACT_STORAGE_KEY, String(initialAct));
      return initialAct;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 4) {
      return parsed as GameAct;
    }
    return initialAct;
  } catch {
    return initialAct;
  }
}

function writeSeenAct(act: GameAct): void {
  try {
    window.localStorage.setItem(SEEN_ACT_STORAGE_KEY, String(act));
  } catch {
    // 忽略隐私模式存储限制
  }
}

function TabLoadingSkeleton({ label }: { label: string }) {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 p-2 animate-pulse" aria-busy="true">
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
        <div className="h-6 w-36 rounded bg-white/[0.06]" />
        <span className="font-mono text-[11px] text-stone-400">{label}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="h-28 rounded-xl border border-white/[0.06] bg-white/[0.03]" />
        <div className="h-28 rounded-xl border border-white/[0.06] bg-white/[0.03]" />
      </div>
      <div className="h-44 rounded-xl border border-white/[0.05] bg-white/[0.02]" />
    </div>
  );
}

const sessionBoot = bootstrapSession();

export default function App() {
  const [trialsCategory, setTrialsCategory] = useState<TrialsCategory>(
    sessionBoot.player.battleSession?.dungeonId === 'tower' ? 'tower' : 'expedition',
  );
  const [workshopTab, setWorkshopTab] = useState<'market' | 'dojo' | 'artifact' | 'gear'>('dojo');
  const [dojoAlchemySeq, setDojoAlchemySeq] = useState(0);
  const [sourceRequest, setSourceRequest] = useState<{ id?: string; sequence: number }>({
    id: sessionBoot.player.battleSession?.dungeonId,
    sequence: 0,
  });
  const [screen, setScreen] = useState<Screen>(sessionBoot.screen);
  const [selectedId, setSelectedId] = useState<string | null>('hero');
  const [characterInitialTab, setCharacterInitialTab] = useState<'stats' | 'realm' | 'skill' | 'gear'>('gear');
  const [lastGachaItems, setLastGachaItems] = useState<GachaPullItem[]>([]);
  const [partnerFilters, setPartnerFilters] = useState<PartnerRosterFilters>({
    owned: 'owned',
    query: '',
    role: 'all',
    rarity: 'all',
  });
  const [characterBack, setCharacterBack] = useState<'home' | 'characters' | 'formation' | 'trials' | 'gacha'>(
    'characters',
  );
  const [formationBack, setFormationBack] = useState<'home' | 'characters' | 'battle_prep' | 'trials' | 'character' | 'gacha'>(
    'characters',
  );
  const formationCharacterReturnRef = useRef<{ templateId: string; back: typeof characterBack } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [prologueReplayMode, setPrologueReplayMode] = useState(false);
  const initialBossKey =
    typeof window !== 'undefined' && window.sessionStorage.getItem('moyu:boss-key') === '1';
  const [bossKeyActive, setBossKeyActive] = useState(initialBossKey);
  const bossKeyActiveRef = useRef(initialBossKey);
  const bossKeyOpenedAtRef = useRef(initialBossKey ? Date.now() : 0);
  const savedFaviconHrefRef = useRef<string | null>(null);
  const [ceremonyAct, setCeremonyAct] = useState<GameAct | null>(null);
  const seenActRef = useRef<GameAct>(readInitialSeenAct(getGameProgression(sessionBoot.player).act));
  const stopPlaybackRef = useRef<() => void>(() => undefined);
  const resetBattleRef = useRef<() => void>(() => undefined);
  const noticeFnRef = useRef<(msg: string) => void>(() => undefined);

  const persistence = usePlayerPersistence(sessionBoot, {
    onStorageFailure: () => stopPlaybackRef.current(),
    onNotice: (msg) => noticeFnRef.current(msg),
    onAfterImport: (fresh) => {
      resetBattleRef.current();
      const act = getGameProgression(fresh).act;
      seenActRef.current = act;
      writeSeenAct(act);
      setCeremonyAct(null);
      setScreen('home');
    },
    onAfterReset: (fresh) => {
      resetBattleRef.current();
      seenActRef.current = 1;
      writeSeenAct(1);
      setCeremonyAct(null);
      setScreen(needsPrologue(fresh) ? 'prologue' : 'home');
    },
  });
  const {
    player,
    setPlayer,
    playerRef,
    storageError,
    storageUnreadableRef,
    pendingWriteRef,
    savePlayerNow,
    retryPendingSave,
    importSaveJson,
    resetSave,
  } = persistence;

  const { notice, notices, obtainLines, dismissNotice, dismissObtain, pushNotice, pushObtain, pushObtainSettlement } =
    useToastNotifications(playerRef);
  noticeFnRef.current = pushNotice;

  const battleCtrl = useBattleController<Screen>({
    initialPlayer: sessionBoot.player,
    playerRef,
    pendingWriteRef,
    setPlayer,
    savePlayerNow,
    setScreen,
    setTrialsCategory,
    setSourceRequest,
    pushNotice,
    dismissNotice,
    pushObtainSettlement,
  });
  stopPlaybackRef.current = battleCtrl.stopPlayback;
  resetBattleRef.current = battleCtrl.resetBattleRuntime;

  // 立即静默预热主要分页 chunk，消除首次切页的短暂 Suspense 停顿
  useEffect(() => {
    void Promise.allSettled([
      import('./features/expedition/ExpeditionScreen'),
      import('./features/character/PartnerRosterScreen'),
      import('./features/character/CharacterStage'),
      import('./features/character/FormationScreen'),
      import('./features/inventory/WorkshopScreen'),
      import('./features/codex/DaoCodexScreen'),
      import('./features/inventory/InventoryPanel'),
      import('./features/gacha/GachaScreen'),
    ]);
  }, []);

  const progression = useMemo(() => getGameProgression(player), [player]);
  const prevCaveMarketRef = useRef(progression.features.caveMarket);
  const autoFocusedMarketRef = useRef(Boolean(player.caveMarket));
  const homeNavBadge = useMemo(() => {
    if (player.expeditionRun?.maidenFree && player.expeditionRun.phase !== 'finished') return false;
    const cultReady = previewCultivationStep(player, 'hero').ready;
    const branchReady = progression.availableBranchPoints > 0;
    return cultReady || branchReady;
  }, [player, progression.availableBranchPoints]);
  const trialsNavBadge = useMemo(() => {
    return Boolean(player.expeditionRun && player.expeditionRun.phase !== 'finished');
  }, [player.expeditionRun]);
  const dojoNavBadge = useMemo(() => {
    if (!progression.tabs.workshop) return false;
    const view = getIdleDojoView(player);
    // 新开洞府未启灵脉、首次解锁且带薪摸鱼未尝鲜、灵脉蓄满 ≥4 小时、坊市有未购可负担的 82 折丹匣、尚未铸本命或行囊有新奇珍时亮标
    const dojoSub =
      progression.features.idleDojo &&
      (!view.active || view.readyHours >= 4 || (!player.idleDojo?.quickDay && view.quickLeft > 0));
    const marketSub =
      progression.features.caveMarket &&
      getCaveMarketStock(player).offers.some(
        (o) => o.id === 'offer_plugin_destiny_pack_daily' && o.remaining > 0 && player.gold >= o.goldCost,
      );
    const artifactSub =
      progression.features.natalArtifact &&
      (!player.natalArtifact || totalTreasureCount(player) > 0);
    return dojoSub || marketSub || artifactSub;
  }, [player, progression.tabs.workshop, progression.features.idleDojo, progression.features.caveMarket, progression.features.natalArtifact]);
  const codexNavBadge = useMemo(() => {
    if (!progression.tabs.codex) return false;
    const activeCircuits = (player.customLaws ?? []).filter((l) => l && l.enabled !== false).length;
    return activeCircuits === 0;
  }, [player.customLaws, progression.tabs.codex]);
  const gachaNavBadge = useMemo(() => {
    if (!progression.features.gacha) return false;
    const hasTickets = (player.currencies?.ticket ?? 0) >= 1;
    const aspects = player.soulAspects;
    const hasUnmountedAspect =
      progression.features.soulAspects &&
      Boolean(aspects) &&
      Object.keys(aspects?.owned ?? {}).length > 0 &&
      Object.keys(aspects?.mounted ?? {}).length === 0;
    return hasTickets || hasUnmountedAspect;
  }, [player.currencies?.ticket, player.soulAspects, progression.features.gacha, progression.features.soulAspects]);
  const visiblePrimaryTabs = useMemo<PrimaryNavTab[]>(() => {
    const order: PrimaryNavTab[] = ['home', 'trials', 'characters', 'workshop', 'codex'];
    return order.filter((t) => progression.tabs[t]);
  }, [progression.tabs]);

  // 隐秘天机首次触发自动浮现暗金诏书提示并消费
  useEffect(() => {
    const toast = player.daoOpen?.recentSecretToast;
    if (!toast) return;
    pushNotice(toast);
    playSfx('unlock');
    setPlayer((p) => clearSecretToast(p));
  }, [player.daoOpen?.recentSecretToast]);

  // 达成仙途里程碑时自动静默入袋并飘喜报（严禁在秘境探索、战局动画或结算卷尚未收卷时打断！）
  useEffect(() => {
    if (screen === 'prologue' || screen === 'battle' || screen === 'battle_prep' || screen === 'result') return;
    if (player.expeditionRun) return;
    const guideView = getNoviceGuideView(player);
    const readyStep = guideView.steps.find((s) => s.ready);
    if (!readyStep) return;
    const claimed = claimNoviceGuideStep(player, readyStep.id);
    if (claimed.ok) {
      setPlayer(claimed.state);
      playSfx('coin');
      pushNotice(`✦ 机缘达成【${readyStep.title}】· 已自动入囊：${readyStep.rewardLabel}`);
    }
  }, [player, screen]);

  // 切换主界面/进入结算页时自动清理残留 toast；进入战前或实况交锋时同步清理浮动收获条防止压盖战盘
  useEffect(() => {
    dismissNotice();
    if (screen === 'battle' || screen === 'battle_prep') {
      dismissObtain();
    }
  }, [screen, dismissNotice, dismissObtain]);

  // 炼气 4 重（Lv.10）首次启封初阶坊市货栈：静默切好默认落点「坊市货栈」，并飘单条揭幕喜报避免自然动线断链
  useEffect(() => {
    const opened = progression.features.caveMarket;
    if (opened && !prevCaveMarketRef.current) {
      prevCaveMarketRef.current = true;
      if (!player.caveMarket) {
        autoFocusedMarketRef.current = false;
        setWorkshopTab('market');
      }
      if (screen !== 'prologue' && screen !== 'battle' && screen !== 'battle_prep' && !player.expeditionRun) {
        pushNotice('✦ 炼气四重功成！洞府【初阶坊市货栈】已启封，今日 82 折特惠培元丹匣限时上架！');
      }
    } else if (!opened) {
      prevCaveMarketRef.current = false;
      autoFocusedMarketRef.current = false;
    }
  }, [progression.features.caveMarket, player.caveMarket, screen, player.expeditionRun]);

  // Band 2 初阶坊市首次进入洞府自动落点「坊市货栈」，避免滞留旧「摸鱼道场」错失 82 折丹匣
  useEffect(() => {
    if (
      screen === 'workshop' &&
      progression.features.caveMarket &&
      !player.caveMarket &&
      !autoFocusedMarketRef.current
    ) {
      autoFocusedMarketRef.current = true;
      setWorkshopTab('market');
    }
  }, [screen, progression.features.caveMarket, player.caveMarket]);

  // 跨幕自动触发「新幕揭幕」玉简仪式（严禁在秘境行进中、秘境终战动画、结算卷或刚直跳寻访页时弹窗打断！）
  useEffect(() => {
    if (screen === 'prologue' || screen === 'battle' || screen === 'battle_prep' || screen === 'result' || screen === 'gacha') return;
    if (player.expeditionRun) return;
    if (progression.act > seenActRef.current) {
      const nextAct = progression.act;
      seenActRef.current = nextAct;
      writeSeenAct(nextAct);
      setCeremonyAct(nextAct);
      playSfx('unlock');
    }
  }, [progression.act, screen, player.expeditionRun]);

  const applyBossKeyChrome = (active: boolean) => {
    if (typeof document === 'undefined') return;
    if (active) {
      document.title = 'Q4 服务网关幂等性与状态同步设计评审 v2.4 - Docs';
      const iconEl = document.querySelector<HTMLLinkElement>('link[rel*="icon"]');
      if (iconEl) {
        if (savedFaviconHrefRef.current == null) savedFaviconHrefRef.current = iconEl.href;
        iconEl.href =
          'data:image/svg+xml,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#475569"/><path d="M9 9h14v3H9zm0 6h14v2.5H9zm0 5.5h9V23H9z" fill="#f8fafc"/></svg>',
          );
      }
    } else {
      document.title = '摸鱼修仙';
      const iconEl = document.querySelector<HTMLLinkElement>('link[rel*="icon"]');
      if (iconEl && savedFaviconHrefRef.current) {
        iconEl.href = savedFaviconHrefRef.current;
      }
    }
  };

  useEffect(() => {
    if (initialBossKey) {
      setSfxSuppressed(true);
      applyBossKeyChrome(true);
      window.dispatchEvent(new CustomEvent('moyu:boss-key-state', { detail: { active: true } }));
    }
  }, []);

  const openBossKey = () => {
    bossKeyOpenedAtRef.current = Date.now();
    bossKeyActiveRef.current = true;
    try {
      window.sessionStorage.setItem('moyu:boss-key', '1');
    } catch {
      /* ignore */
    }
    setSfxSuppressed(true);
    battleCtrl.stopPlayback();
    applyBossKeyChrome(true);
    window.dispatchEvent(new CustomEvent('moyu:boss-key-state', { detail: { active: true } }));
    setBossKeyActive(true);
  };

  const closeBossKey = () => {
    const elapsedSec =
      bossKeyOpenedAtRef.current > 0
        ? Math.max(0, Math.floor((Date.now() - bossKeyOpenedAtRef.current) / 1000))
        : 0;
    bossKeyOpenedAtRef.current = 0;
    bossKeyActiveRef.current = false;
    try {
      window.sessionStorage.removeItem('moyu:boss-key');
    } catch {
      /* ignore */
    }
    setSfxSuppressed(false);
    applyBossKeyChrome(false);
    window.dispatchEvent(new CustomEvent('moyu:boss-key-state', { detail: { active: false } }));
    setBossKeyActive(false);
    const res = recordBossKeyStealth(playerRef.current, elapsedSec);
    if (res.triggered) {
      savePlayerNow(clearSecretToast(res.state));
      if (res.message) pushNotice(res.message);
    }
  };

  useEffect(() => {
    const onGlobalBossKey = () => {
      if (bossKeyActiveRef.current) closeBossKey();
      else openBossKey();
    };
    const onOpenCharEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ templateId?: string }>).detail;
      if (detail?.templateId) {
        setSelectedId(detail.templateId);
        setCharacterBack('trials');
        setScreen('character');
      }
    };
    const onOpenCodexEvent = () => {
      const prog = getGameProgression(playerRef.current);
      if (prog.tabs.codex) setScreen('codex');
      else setScreen('home');
    };
    window.addEventListener('moyu:boss-key', onGlobalBossKey);
    window.addEventListener('moyu:open-character', onOpenCharEvent);
    window.addEventListener('moyu:open-codex', onOpenCodexEvent);
    return () => {
      window.removeEventListener('moyu:boss-key', onGlobalBossKey);
      window.removeEventListener('moyu:open-character', onOpenCharEvent);
      window.removeEventListener('moyu:open-codex', onOpenCodexEvent);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // 兼容 Windows/Linux Alt+B 以及 macOS Option+B（macOS 会输出 e.key === '∫'，e.code 恒为 'KeyB'）
      if (e.altKey && (e.code === 'KeyB' || e.key === 'b' || e.key === 'B' || e.key === '∫')) {
        e.preventDefault();
        if (bossKeyActiveRef.current) closeBossKey();
        else openBossKey();
        return;
      }
      if (e.key === 'Escape') {
        setSettingsOpen(false);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (screen === 'prologue' || screen === 'battle' || screen === 'battle_prep' || screen === 'result') return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < visiblePrimaryTabs.length) {
        dismissNotice();
        setScreen(visiblePrimaryTabs[idx]!);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, visiblePrimaryTabs]);

  const openCharacter = (
    templateId: string,
    back: 'home' | 'characters' | 'formation' | 'trials' | 'gacha' = 'characters',
    initialTab: 'stats' | 'realm' | 'skill' | 'gear' = 'gear',
  ) => {
    dismissNotice();
    setSelectedId(templateId);
    setCharacterInitialTab(initialTab);
    setCharacterBack(back);
    setScreen('character');
  };

  const openFormation = (
    back: 'home' | 'characters' | 'battle_prep' | 'trials' | 'character' | 'gacha' = 'characters',
  ) => {
    dismissNotice();
    if (back === 'character' && characterBack === 'formation') {
      setScreen('formation');
      return;
    }
    formationCharacterReturnRef.current =
      back === 'character' && selectedId ? { templateId: selectedId, back: characterBack } : null;
    setFormationBack(back);
    setScreen('formation');
  };

  const openExpeditions = () => {
    battleCtrl.stopPlayback();
    if (
      playerRef.current.battleSession?.phase === 'settled' &&
      !savePlayerNow(clearBattleSession(playerRef.current))
    ) {
      return;
    }
    setTrialsCategory('expedition');
    setScreen('trials');
  };

  const openDojo = () => {
    const prog = getGameProgression(playerRef.current);
    if (!prog.tabs.workshop || !prog.features.idleDojo) {
      setScreen('home');
      pushNotice('完成首趟秘境（或升至 Lv.10 炼气 3 重）后开启洞府摸鱼道场。');
      return;
    }
    setWorkshopTab('dojo');
    setScreen('workshop');
  };

  const handleGuideNavigate = (target: NoviceGuideTarget) => {
    battleCtrl.stopPlayback();
    dismissNotice();
    const prog = getGameProgression(playerRef.current);
    if (target === 'home') {
      setScreen('home');
    } else if (target === 'workshop:market') {
      if (prog.tabs.workshop && prog.features.caveMarket) {
        autoFocusedMarketRef.current = true;
        setWorkshopTab('market');
        setScreen('workshop');
      } else {
        setScreen('home');
        pushNotice('升至炼气 4 重（Lv.10）或累计 3 胜后开启初阶坊市货栈。');
      }
    } else if (target === 'workshop:dojo') {
      if (prog.tabs.workshop && prog.features.idleDojo) {
        if (brewPreview(playerRef.current, BREW_PILL_ID).count > 0) {
          setDojoAlchemySeq((s) => s + 1);
        }
        setWorkshopTab('dojo');
        setScreen('workshop');
      } else {
        setTrialsCategory('expedition');
        setScreen('trials');
        pushNotice('先完成首趟秘境（或升至 Lv.6 炼气 3 重）开启洞府摸鱼道场。');
      }
    } else if (target === 'workshop:artifact') {
      if (prog.tabs.workshop && prog.features.natalArtifact) {
        setWorkshopTab('artifact');
        setScreen('workshop');
      } else {
        setScreen('home');
        pushNotice('破入筑基境（Lv.40）后启封本命法宝。');
      }
    } else if (target === 'characters') {
      setScreen('characters');
    } else if (target === 'trials:expedition') {
      setTrialsCategory('expedition');
      setScreen('trials');
    } else if (target === 'trials:ascension') {
      if (prog.features.ascension) {
        setTrialsCategory('ascension');
        setScreen('trials');
      } else {
        setTrialsCategory('expedition');
        setScreen('trials');
        pushNotice('升至炼气 4 重（Lv.10+）或再探 1 趟秘境后启封破劫飞升。');
      }
    } else if (target === 'codex') {
      if (prog.tabs.codex) {
        setScreen('codex');
      } else {
        setScreen('home');
        pushNotice('请先在仙途择道点亮【因果阵道】或【万物器灵道】，再开启《道藏》。');
      }
    } else if (target === 'gacha') {
      if (prog.features.gacha) {
        setScreen('gacha');
      } else {
        setScreen('characters');
        pushNotice('完成首趟秘境（或升至 Lv.6 炼气 3 重）后开启道友寻访。');
      }
    }
  };

  const handleStartFirstExpedition = (fresh: PlayerState) => {
    const started = startExpedition(fresh, 'realm_shield_corridor', { maidenRun: true });
    const nextState = started.ok ? started.state : fresh;
    savePlayerNow(nextState);
    setTrialsCategory('expedition');
    setScreen('trials');
    playSfx('unlock');
    if (!started.ok) pushNotice('已踏入【盾鸣古廊】，开启首战！');
  };

  const openGrowthAction = (action: RecoveryAction, back: 'trials') => {
    const current = playerRef.current;
    if (current.battleSession?.phase === 'running') {
      pushNotice('当前战斗尚未结束，请先继续战斗。');
      return;
    }
    if (action.kind === 'character' && (!action.targetId || !current.roster[action.targetId]?.owned)) {
      pushNotice('该伙伴当前不可培养，请重新查看队伍。');
      return;
    }
    if (action.kind === 'gear' && action.dungeonId && !isContentUnlocked(current, 'dungeon', action.dungeonId)) {
      pushNotice('该来源尚未开放，请重新查看地区。');
      return;
    }
    if (action.kind === 'auto_equip') {
      const res = applySafePartyAutoEquip(current);
      if (res.changed > 0 && savePlayerNow(res.state)) {
        playSfx('win');
        pushNotice(`✦ 已为全队一键披挂 ${res.changed} 件更强灵器，战力 +${formatPower(res.plan.totalSafePowerDelta)}！`);
      } else {
        pushNotice('当前出战灵器已是最优配置。');
      }
      return;
    }
    if (action.kind === 'formation' && (action.title.includes('阵容未满员') || action.button.includes('补满阵容'))) {
      const form = normalizeFormation(current.formation);
      const deployedSet = new Set(Object.keys(form));
      const freeSlots = ALL_SLOTS.filter((s) => !Object.values(form).includes(s));
      const idleOwned = UNIT_TEMPLATES.filter((t) => isOwned(current, t.id) && !deployedSet.has(t.id)).sort(
        (a, b) => displayCharacterPower(current, b.id) - displayCharacterPower(current, a.id),
      );
      const needCount = Math.min(MAX_PARTY_SIZE - deployedSet.size, freeSlots.length, idleOwned.length);
      if (needCount > 0) {
        const beforePow = displayPartyPower(current);
        let filled = current;
        const addedNames: string[] = [];
        for (let i = 0; i < needCount; i += 1) {
          const tpl = idleOwned[i]!;
          const prefSlot = freeSlots.includes(tpl.preferredSlot) ? tpl.preferredSlot : freeSlots[0]!;
          freeSlots.splice(freeSlots.indexOf(prefSlot), 1);
          filled = placeUnit(filled, tpl.id, prefSlot);
          addedNames.push(tpl.name);
        }
        const equipped = applySafePartyAutoEquip(filled);
        const finalState = equipped.changed > 0 ? equipped.state : filled;
        const afterPow = displayPartyPower(finalState);
        if (savePlayerNow(finalState)) {
          playSfx('win');
          pushNotice(
            `✦ 已一键补满 ${Object.keys(normalizeFormation(finalState.formation)).length}/${MAX_PARTY_SIZE} 主力阵容（编入 ${addedNames.join('、')}，战力 +${formatPower(Math.max(0, afterPow - beforePow))}）！`,
          );
        }
        return;
      }
    }
    battleCtrl.stopPlayback();
    if (!savePlayerNow(clearBattleSession(clearParallelMainlineDefeatRipple(current)))) return;
    const prog = getGameProgression(playerRef.current);
    if (action.kind === 'character') {
      if (
        action.targetId === 'hero' &&
        (action.button.includes('服丹') || action.button.includes('修炼') || action.title.includes('仙途'))
      ) {
        setScreen('home');
      } else {
        openCharacter(action.targetId!, back);
      }
    } else if (action.kind === 'formation') openFormation(back);
    else if (action.kind === 'gacha') {
      if (prog.features.gacha) setScreen('gacha');
      else setScreen('characters');
    } else if (action.kind === 'workshop') {
      if (prog.tabs.workshop) {
        setWorkshopTab('gear');
        setScreen('workshop');
      } else {
        setScreen('home');
      }
    } else if (action.kind === 'tower') {
      setTrialsCategory(prog.features.tower || prog.features.dungeonsTower ? 'tower' : 'expedition');
      setScreen('trials');
    } else {
      setTrialsCategory('expedition');
      setScreen('trials');
    }
  };

  const handleBackToHub = () => {
    battleCtrl.stopPlayback();
    const towerRun = playerRef.current.battleSession?.dungeonId === 'tower';
    const wasChapter = battleCtrl.battleSourceRef.current === 'chapter';
    if (!savePlayerNow(clearBattleSession(clearParallelMainlineDefeatRipple(playerRef.current)))) return;
    if (towerRun) setTrialsCategory('tower');
    else if (wasChapter) setTrialsCategory('ascension');
    setScreen('trials');
  };

  const chapterPendingWaves =
    battleCtrl.battleSourceRef.current === 'chapter' && !battleCtrl.regionChallengeIdRef.current
      ? pendingChapterBattleWaves(player)
      : null;
  const dungeonName =
    battleCtrl.battleSourceRef.current === 'chapter'
      ? chapterPendingWaves
        ? `主线 · ${formatChapterBattleWaveProgress(chapterPendingWaves)}`
        : player.battleSession?.regionChallenge?.finale
          ? `破劫飞升 · 第 ${player.battleSession.regionChallenge.regionOrder} 劫`
          : '山海试炼'
      : isGearDungeonId(battleCtrl.activeDungeonId)
        ? tGearDungeonName(battleCtrl.activeDungeonId, resolveWorldPreset(player))
        : getDungeon(battleCtrl.activeDungeonId).name ?? battleCtrl.activeDungeonId;
  const chapterBetweenWaves =
    battleCtrl.battle?.status === 'won' &&
    battleCtrl.battleSourceRef.current === 'chapter' &&
    !player.regionChallenge &&
    chapterPendingWaves?.waveTotal !== 1 &&
    (player.chapterBattleWaveIndex ?? 0) > 0;
  const chapterNextBattleHint =
    chapterBetweenWaves && chapterPendingWaves
      ? formatChapterBattleWaveProgress(chapterPendingWaves)
      : null;

  const subtitle =
    screen === 'prologue' ? '跨维入职'
      : screen === 'battle_prep' ? '战前'
        : screen === 'formation' ? '布阵'
          : screen === 'bag' ? '背包'
            : undefined;

  const combatFocus = screen === 'battle_prep' || screen === 'battle' || screen === 'result';
  const showDock = screen !== 'prologue' && !combatFocus;
  const scrollMain =
    screen === 'home' ||
    screen === 'trials' ||
    screen === 'workshop' ||
    screen === 'codex' ||
    screen === 'gacha' ||
    screen === 'characters' ||
    screen === 'bag' ||
    screen === 'character';

  const onNav = (tab: NavTab) => {
    battleCtrl.stopPlayback();
    dismissNotice();
    playSfx('click');
    webPlatformAdapter.trackEvent('nav_tab', { tab });
    if (tab !== 'trials' && playerRef.current.expeditionRun?.phase === 'finished') {
      setPlayer((p) => clearFinishedExpedition(p));
    }
    const prog = getGameProgression(playerRef.current);
    if (tab === 'home') setScreen('home');
    else if (tab === 'trials') setScreen('trials');
    else if (tab === 'codex') setScreen(prog.tabs.codex ? 'codex' : 'home');
    else if (tab === 'workshop') setScreen(prog.tabs.workshop ? 'workshop' : 'home');
    else if (tab === 'gacha') setScreen(prog.features.gacha ? 'gacha' : 'characters');
    else if (tab === 'characters') setScreen('characters');
    else setScreen('bag');
  };

  const heroDisplayName = player.narrative?.heroName?.trim() || '云行者';
  const heroProgress = getProgress(player, 'hero');
  const heroTier = heroProgress.breakthroughTier ?? 0;
  const heroNodes = Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, heroProgress.cultivationNodes ?? 0));
  const heroBaseRealm = breakthroughLabel(heroTier);
  const heroRealmLabel =
    heroNodes >= CULTIVATION_NODES_PER_TIER
      ? `${heroBaseRealm}圆满`
      : heroNodes > 0
        ? `${heroBaseRealm}${heroNodes}重`
        : `${heroBaseRealm}初境`;
  const heroLevel = Math.max(1, heroProgress.level ?? 1);
  const heroPressingRealm = overLevelCount(heroLevel, heroTier) > 0;

  return (
    <GameShell
      playerName={heroDisplayName}
      playerRealm={heroRealmLabel}
      playerLevel={heroLevel}
      pressingRealm={heroPressingRealm}
      onOpenProfile={showDock ? () => openCharacter('hero', screen === 'home' ? 'home' : 'trials') : undefined}
      onBag={showDock ? () => { dismissNotice(); setScreen('bag'); } : undefined}
      pageName={
        screen === 'prologue'
          ? undefined
          : (
              {
                home: '仙途',
                trials: '秘境',
                workshop: '洞府',
                codex: '道藏',
                characters: '道友',
                character: '角色装备',
                formation: '布阵',
                gacha: '寻访',
                bag: '行囊',
                battle_prep: '战前整备',
                battle: '交锋',
                result: '挑战结算',
              } as Partial<Record<Screen, string>>
            )[screen]
      }
      scrollMain={scrollMain}
      subtitle={subtitle}
      layout={screen === 'characters' || screen === 'home' ? 'home' : 'focus'}
      hideBrand={screen === 'prologue' || combatFocus}
      notice={screen === 'result' || screen === 'battle' ? null : notice}
      notices={screen === 'result' || screen === 'battle' ? [] : notices}
      toastLiftMobile={screen === 'gacha' || screen === 'result' || player.expeditionRun?.phase === 'finished'}
      onDismissNotice={dismissNotice}
      dock={
        showDock ? (
          <BottomNav
            active={screenToTab(screen)}
            onChange={onNav}
            unlockedTabs={progression.tabs}
            badges={{
              home: homeNavBadge,
              trials: trialsNavBadge,
              workshop: dojoNavBadge,
              characters: gachaNavBadge,
              codex: codexNavBadge,
            }}
          />
        ) : undefined
      }
      className={combatFocus ? 'pt-2 sm:pt-2' : undefined}
      status={
        screen === 'prologue' ||
        screen === 'battle' ||
        screen === 'result' ||
        (screen === 'battle_prep' &&
          battleCtrl.battlePrep?.kind === 'dungeon' &&
          isGearDungeonId(battleCtrl.battlePrep.dungeonId)) ? null : (
          <StatusBar
            player={player}
            chapterLabel={adventureProgressLabel(player)}
            compact={combatFocus}
            onBossKey={combatFocus ? undefined : openBossKey}
            onSettings={combatFocus ? undefined : () => setSettingsOpen(true)}
            onOpenAscension={
              combatFocus
                ? undefined
                : () => {
                    setTrialsCategory('ascension');
                    setScreen('trials');
                  }
            }
          />
        )
      }
      subStatus={
        screen === 'prologue' ||
        screen === 'battle' ||
        screen === 'result' ||
        combatFocus ? null : (
          <MobileResourceStrip player={player} />
        )
      }
    >
      {screen === 'prologue' ? (
        <Suspense fallback={<div className="p-6 text-center text-sm text-muted-foreground">正在开启序章…</div>}>
          <PrologueScreen
            player={player}
            initialFullPrologue={prologueReplayMode}
            onStartFirstExpedition={(fresh) => {
              setPrologueReplayMode(false);
              handleStartFirstExpedition(fresh);
            }}
            setPlayer={setPlayer}
            onComplete={() => {
              setPrologueReplayMode(false);
              setScreen('home');
            }}
          />
        </Suspense>
      ) : null}

      {screen === 'home' ? (
        <HomeSanctuaryScreen
          player={player}
          setPlayer={setPlayer}
          onNavigate={handleGuideNavigate}
          onOpenCharacter={(id, initialTab) => openCharacter(id, 'home', initialTab)}
          onOpenFormation={() => openFormation('home')}
          onSuppressActCeremony={(act) => {
            if (act > seenActRef.current) {
              seenActRef.current = act;
              writeSeenAct(act);
            }
            setCeremonyAct((cur) => (cur === act ? null : cur));
          }}
          pushNotice={pushNotice}
        />
      ) : null}

      {screen !== 'prologue' ? (
        <div hidden={screen !== 'trials'} className={`stage-persistent-trials ${screen === 'trials' ? 'is-active' : ''}`}>
          <TrialsScreen
            player={player}
            setPlayer={setPlayer}
            category={trialsCategory}
            onCategory={(next) => {
              dismissNotice();
              setTrialsCategory(next);
            }}
            sourceRequest={sourceRequest}
            onNavigate={handleGuideNavigate}
            onEnter={(id, mirror, mutation) => battleCtrl.openDungeonPrep(id, 'trials', mirror, undefined, mutation)}
            onHunt={(id, count, free, mirror, challenge, mutation) =>
              battleCtrl.startHunt(id, count, free, 'trials', mirror, challenge, mutation)
            }
            onChallenge={battleCtrl.openChapterPrep}
            onOpeningTechnique={(key) => {
              const next = chooseOpeningTechnique(playerRef.current, key);
              if (!next || !savePlayerNow(next)) return;
              setSourceRequest((prev) => ({ id: OPENING_TECHNIQUES[key].target, sequence: prev.sequence + 1 }));
              pushNotice(`${unitDisplayName(playerRef.current, 'hero')}已装备${OPENING_TECHNIQUES[key].name}，可在当前副本试招。`);
            }}
            onFormation={() => openFormation('trials')}
            onCharacter={(id) => openCharacter(id, 'trials')}
            onReality={openDojo}
            pushNotice={pushNotice}
            onClearNotice={dismissNotice}
            pushObtain={pushObtain}
          />
        </div>
      ) : null}

      {screen === 'workshop' ? (
        <Suspense fallback={<TabLoadingSkeleton label="正在开启洞府…" />}>
          <WorkshopScreen
            player={player}
            setPlayer={setPlayer}
            tab={workshopTab}
            onTab={(next) => {
              dismissNotice();
              setWorkshopTab(next);
            }}
            openAlchemySeq={dojoAlchemySeq}
            pushNotice={pushNotice}
            onClearNotice={dismissNotice}
            onGear={openExpeditions}
            onBag={() => setScreen('bag')}
          />
        </Suspense>
      ) : null}

      {screen === 'codex' ? (
        <Suspense fallback={<TabLoadingSkeleton label="正在翻阅《道藏》…" />}>
          <DaoCodexScreen
            player={player}
            setPlayer={setPlayer}
            pushNotice={pushNotice}
            onGoExpedition={() => {
              setTrialsCategory('expedition');
              setScreen('trials');
            }}
            onGoGacha={() => {
              if (progression.features.gacha) setScreen('gacha');
              else setScreen('characters');
            }}
          />
        </Suspense>
      ) : null}

      {screen === 'battle_prep' && battleCtrl.battlePrep && (
        <BattlePrepScreen
          player={player}
          setPlayer={setPlayer}
          config={battleCtrl.battlePrep}
          pushNotice={pushNotice}
          onBack={() => {
            battleCtrl.setBattlePrep(null);
            setScreen(battleCtrl.prepReturnScreenRef.current);
          }}
          onConfirmStart={(initial, scavenge, mirror, mirrorBait) =>
            battleCtrl.commitBattleStart(initial, { ...battleCtrl.battlePrep!, mirror, mirrorBait }, 0, scavenge, false, mirrorBait)
          }
        />
      )}

      {screen === 'battle' && battleCtrl.battle && (
        <Suspense fallback={<div className="p-6 text-center text-sm text-muted-foreground">正在展开战场…</div>}>
          <BattleScreen
            battle={battleCtrl.battle}
            playing={battleCtrl.playing}
            speed={battleCtrl.battleSpeed}
            onSpeed={battleCtrl.setBattlePlaybackSpeed}
            onTogglePlayback={() => (battleCtrl.playing ? battleCtrl.stopPlayback() : battleCtrl.startPlayback())}
            repeatRemaining={player.battleSession?.repeatRemaining ?? 0}
            onStopBatch={battleCtrl.stopBatch}
            onSkip={() => battleCtrl.skipBattleToResult()}
            onSkipBatch={() => battleCtrl.skipBattleToResult(true)}
          />
        </Suspense>
      )}

      {screen === 'result' && battleCtrl.battle && (
        <Suspense fallback={<div className="p-6 text-center text-sm text-muted-foreground">正在整理战报…</div>}>
          <ResultScreen
            key={player.battleSession?.id}
            autoContinuing={battleCtrl.autoContinuing}
            player={player}
            battle={battleCtrl.battle}
            settlement={battleCtrl.lastSettlement}
            dungeonName={dungeonName}
            battleSource={battleCtrl.battleSourceRef.current}
            chapterNextBattleHint={chapterNextBattleHint}
            setPlayer={setPlayer}
            onRestartBattle={battleCtrl.restartBattlePrep}
            onRepeatBattle={(scavenge) => battleCtrl.repeatDungeonBattle(0, scavenge)}
            onStartBatch={(count, scavenge) => battleCtrl.repeatDungeonBattle(count - 1, scavenge)}
            onContinueBatch={() =>
              battleCtrl.repeatDungeonBattle(
                Math.max(0, (playerRef.current.battleSession?.repeatRemaining ?? 1) - 1),
                playerRef.current.battleSession?.scavenge,
              )
            }
            onStopBatch={battleCtrl.stopBatch}
            repeatRemaining={player.battleSession?.repeatRemaining ?? 0}
            actionNotice={notice}
            onBackToHub={handleBackToHub}
            onGoGacha={(updated) => {
              if (savePlayerNow(clearBattleSession(updated ?? playerRef.current))) {
                setScreen(getGameProgression(playerRef.current).features.gacha ? 'gacha' : 'characters');
              }
            }}
            onGoGear={(updated) => {
              if (updated && !savePlayerNow(clearBattleSession(updated))) return;
              openExpeditions();
            }}
            onCultivate={() => {
              if (savePlayerNow(clearBattleSession(playerRef.current))) setScreen('home');
            }}
            onRecoverAction={(action) => {
              if (action.kind === 'formation' && playerRef.current.battleSession?.challenge) {
                battleCtrl.restartBattlePrep();
                return;
              }
              openGrowthAction(action, 'trials');
            }}
          />
        </Suspense>
      )}

      {screen === 'gacha' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <Suspense fallback={<TabLoadingSkeleton label="正在开启寻访…" />}>
            <GachaScreen
              player={player}
              setPlayer={setPlayer}
              onBack={() => setScreen('characters')}
              pushNotice={pushNotice}
              onOpenCharacter={(id) => openCharacter(id, 'gacha')}
              onTrials={() => {
                setTrialsCategory('expedition');
                setScreen('trials');
              }}
              lastItems={lastGachaItems}
              setLastItems={setLastGachaItems}
              onFormation={() => openFormation('gacha')}
            />
          </Suspense>
        </div>
      )}

      {screen === 'bag' && (
        <Suspense fallback={<TabLoadingSkeleton label="正在打开行囊…" />}>
          <InventoryPanel
            player={player}
            onOpenGear={openExpeditions}
            onOpenWorkshop={progression.tabs.workshop ? () => setScreen('workshop') : undefined}
            onOpenDojo={progression.features.idleDojo ? openDojo : undefined}
            setPlayer={setPlayer}
            onBack={() => setScreen('trials')}
            pushNotice={pushNotice}
          />
        </Suspense>
      )}

      {screen === 'characters' && (
        <Suspense fallback={<TabLoadingSkeleton label="正在展开名册…" />}>
          <PartnerRosterScreen
            player={player}
            onOpen={(id) => openCharacter(id, 'characters')}
            onOpenFormation={() => openFormation('characters')}
            onGoGacha={progression.features.gacha ? () => setScreen('gacha') : undefined}
            filters={partnerFilters}
            setFilters={setPartnerFilters}
          />
        </Suspense>
      )}

      {screen === 'formation' && (
        <Suspense fallback={<TabLoadingSkeleton label="正在展开布阵…" />}>
          <FormationScreen
            player={player}
            setPlayer={setPlayer}
            onBack={() => {
              const origin = formationCharacterReturnRef.current;
              if (formationBack === 'character' && origin) {
                setSelectedId(origin.templateId);
                setCharacterBack(origin.back);
                formationCharacterReturnRef.current = null;
              }
              setScreen(formationBack);
            }}
            onOpenCharacter={(id) => openCharacter(id, 'formation')}
            pushNotice={pushNotice}
          />
        </Suspense>
      )}

      {screen === 'character' && selectedId && (
        <Suspense fallback={<TabLoadingSkeleton label="正在加载角色详情…" />}>
          <CharacterStage
            player={player}
            templateId={selectedId}
            initialTab={characterInitialTab}
            setPlayer={setPlayer}
            onBack={() => setScreen(characterBack)}
            onSelect={(id) => {
              setCharacterInitialTab('gear');
              setSelectedId(id);
            }}
            onNotice={pushNotice}
            onGoGacha={progression.features.gacha ? () => setScreen('gacha') : undefined}
            onFormation={() => openFormation('character')}
          />
        </Suspense>
      )}

      {storageError ? (
        <div className="battle-log-backdrop">
          <section className="battle-log-dialog" role="alertdialog" aria-modal="true" aria-labelledby="battle-save-error">
            <header>
              <h2 id="battle-save-error">暂时无法保存</h2>
            </header>
            <p className="p-4 text-sm">
              {storageUnreadableRef.current
                ? '暂时无法读取原存档。当前只显示临时页面，不会保存或覆盖旧进度。请恢复浏览器存储权限后重试，系统会先读取原档。不要清空存档。'
                : '当前操作已暂停。浏览器可能禁止存储或空间不足，请恢复存储后重试。不要清空存档；待保存的进度、战斗或结算仍保留在当前页面。'}
            </p>
            <button className="stage-primary m-4" type="button" onClick={retryPendingSave}>
              重试保存并恢复
            </button>
          </section>
        </div>
      ) : null}

      {ceremonyAct ? (
        <ActUnlockCeremonyModal
          act={ceremonyAct}
          onGo={(target) => {
            setCeremonyAct(null);
            handleGuideNavigate(target);
          }}
          onClose={() => setCeremonyAct(null)}
        />
      ) : null}
      {obtainLines?.length &&
      screen !== 'battle' &&
      screen !== 'battle_prep' &&
      !(screen === 'result' && battleCtrl.battleSourceRef.current === 'chapter' && Boolean(player.battleSession?.regionChallenge?.finale)) ? (
        <ObtainOverlay lines={obtainLines} />
      ) : null}
      {settingsOpen ? (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            player={player}
            battleSpeed={battleCtrl.battleSpeed}
            onChangeSpeed={battleCtrl.setBattlePlaybackSpeed}
            onRenameHero={(name) => {
              const trimmed = name.trim();
              setPlayer((p) => ({
                ...p,
                narrative: {
                  ...(p.narrative ?? { phase: 'mainline' as const }),
                  heroName: trimmed || undefined,
                },
              }));
            }}
            onClose={() => setSettingsOpen(false)}
            onToggleBossKey={openBossKey}
            onReplayPrologue={() => {
              setSettingsOpen(false);
              setPrologueReplayMode(true);
              setScreen('prologue');
            }}
            onImportSave={importSaveJson}
            onResetSave={resetSave}
            pushNotice={pushNotice}
          />
        </Suspense>
      ) : null}
      {bossKeyActive ? (
        <Suspense fallback={null}>
          <BossKeyOverlay
            statusSummary={`p99: 14ms · nodes: ${formatPower(displayPartyPower(player))} · ok: ${player.wins ?? 0} · seq: ${player.gold}`}
            onSilentAction={(action) => {
              const res = performBossKeySilentAction(playerRef.current, action, Date.now());
              if (res.ok) savePlayerNow(res.state);
              return res.statusText;
            }}
            onExit={closeBossKey}
          />
        </Suspense>
      ) : null}
    </GameShell>
  );
}
