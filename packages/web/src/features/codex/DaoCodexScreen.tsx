import {
  ARTS,
  DAO_RESONANCES,
  ENLIGHTENMENT_TRIALS,
  LAW_CONVERTERS,
  MECHANISM_TAG_MAP,
  MECHANISM_TAGS,
  SOUL_ASPECT_RANK_LABELS,
  SOUL_ASPECT_REGISTRY,
  applyBuildShareCode,
  artOn,
  buildCausalGraph,
  daoFoundationSummary,
  decodeBuildShareCode,
  encodeBuildShareCode,
  getDaoSealBalance,
  getGameProgression,
  getLegendTagDef,
  getSignatureAspectOverdrive,
  hasTrait,
  isAspectAlignedWithMechanisms,
  isEnlightenmentLearned,
  listBuildingBlocks,
  normalizeCustomLaws,
  normalizeDaoCodex,
  normalizeSoulAspects,
  normalizeWishlistMechanisms,
  previewPartyForTraits,
  previewUnitResonances,
  revealDaoClue,
  toggleActiveLaw,
  toggleWishlistMechanism,
  unlockedLawSlotCount,
  type Art,
  type BattleState,
  type BlockRole,
  type LegendTagId,
  type MechanismTagId,
  type PlayerState,
  type SharedBuildPayload,
  type TraitFamily,
} from '@moyu/game-core';
import { Fragment, useMemo, useState } from 'react';
import { playSfx } from '@/lib/sfx';
import { MechanismSymbol, type MechanismSymbolKind } from '@/components/game/DaoSymbols';
import { TwinPanel } from '@/components/game/TwinPanel';
import { InfoTip } from '@/components/game/InfoTip';
import { rarityNameTone } from '@/lib/tones';
import { useUiPlugins } from '@/plugins/uiPlugins';
import { ExpeditionMiniBattleModal } from '../expedition/ExpeditionMiniBattleModal';
import { QuickFormationDrawer } from '../expedition/QuickFormationDrawer';
import { CausalCircuitBoard } from './CausalCircuitBoard';
import { DaoConstellationMap } from './DaoConstellationMap';

const EXTRA_TRAIT_LABELS: Record<string, string> = {
  twin: '双生',
  mend: '胸甲·再生',
  relay: '胸甲·连锁',
};

const FAMILY_BADGE: Record<TraitFamily, { label: string; cls: string }> = {
  twin: { label: '影系', cls: 'border-white/15 bg-white/[0.04] text-stone-300' },
  regen: { label: '生系', cls: 'border-white/15 bg-white/[0.04] text-stone-300' },
  chain: { label: '雷系', cls: 'border-amber-400/30 bg-amber-500/10 text-amber-200' },
};

const ROLE_BADGE: Record<BlockRole, { label: string; cls: string }> = {
  engine: { label: '造因', cls: 'border-white/15 bg-white/[0.04] text-stone-300' },
  converter: { label: '转化', cls: 'border-amber-400/30 bg-amber-500/10 text-amber-200' },
  payoff: { label: '引爆', cls: 'border-amber-400/40 bg-amber-500/14 text-amber-100' },
};

const KIND_LABEL: Record<'law' | 'set' | 't3' | 'art' | 'aspect', string> = {
  law: '范式参考',
  set: '装备套装',
  t3: '核心器纹',
  art: '万物赋予',
  aspect: '名宿法相',
};

function traitLabel(key: string): string {
  if (EXTRA_TRAIT_LABELS[key]) return EXTRA_TRAIT_LABELS[key];
  const def = ARTS[key as Art['key']];
  return def ? def.name : key;
}

function renderClueText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={idx} className="font-semibold text-amber-200">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    ),
  );
}

export function DaoCodexScreen({
  player,
  setPlayer,
  pushNotice,
  onGoExpedition,
  onGoGacha,
}: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
  onGoExpedition: () => void;
  onGoGacha: () => void;
}) {
  const [tab, setTab] = useState<'forge' | 'blocks' | 'archive'>('forge');
  const [replay, setReplay] = useState<{ battle: BattleState; title: string } | null>(null);
  const [formationOpen, setFormationOpen] = useState(false);

  const [blocksView, setBlocksView] = useState<'catalog' | 'resonances' | 'aspects'>('catalog');
  const [mechFilter, setMechFilter] = useState<'all' | MechanismTagId>('all');
  const [selectedResId, setSelectedResId] = useState<string | null>(null);
  const [aspectFilter, setAspectFilter] = useState<'all' | 'wishlist' | 'signature' | 'owned' | 'morph'>('all');
  const [aspectSearch, setAspectSearch] = useState('');
  const [importCode, setImportCode] = useState('');
  const [parsedPreview, setParsedPreview] = useState<string | null>(null);
  const [parsedPayload, setParsedPayload] = useState<SharedBuildPayload | null>(null);
  const uiPlugins = useUiPlugins();

  const codex = useMemo(() => normalizeDaoCodex(player.daoCodex), [player.daoCodex]);
  const daoSeals = useMemo(() => getDaoSealBalance(player), [player]);
  const aspects = useMemo(() => normalizeSoulAspects(player), [player]);
  const progression = useMemo(() => getGameProgression(player), [player]);
  const shareCode = useMemo(() => encodeBuildShareCode(player), [player]);
  const customLaws = useMemo(() => normalizeCustomLaws(player.customLaws), [player.customLaws]);
  const foundation = useMemo(() => daoFoundationSummary(player), [player]);
  const activeLaws = player.activeLaws ?? [];
  const slotCap = useMemo(() => unlockedLawSlotCount(player), [player]);
  const causalGraph = useMemo(() => buildCausalGraph(player), [player]);
  const wishlist = useMemo(() => normalizeWishlistMechanisms(player.wishlistMechanisms), [player.wishlistMechanisms]);
  const canAssignArts = useMemo(() => hasTrait(player), [player]);

  const discoveredSet = useMemo(() => new Set(codex.discoveredResonances), [codex.discoveredResonances]);
  const activeResonanceIds = useMemo(() => {
    const set = new Set<string>();
    const party = previewPartyForTraits(player);
    for (const unit of party) {
      const equipped: Art['key'][] = [];
      const uArt = artOn(player, unit.templateId);
      if (uArt) equipped.push(uArt);
      const gearSlots = player.characterEquip?.[unit.templateId];
      for (const s of ['weapon', 'chest'] as const) {
        const eqId = gearSlots?.[s];
        const eqArt = eqId ? artOn(player, eqId) : undefined;
        if (eqArt) equipped.push(eqArt);
      }
      for (const r of previewUnitResonances(equipped, unit, party)) {
        if (!r.missing) set.add(r.id);
      }
    }
    return set;
  }, [player]);
  const revealedSet = useMemo(() => new Set(codex.revealedClues), [codex.revealedClues]);
  const ownedAspectCount = Object.keys(aspects.owned).length;
  const signatureTotal = useMemo(
    () => SOUL_ASPECT_REGISTRY.filter((d) => Boolean(getSignatureAspectOverdrive(d.id))).length,
    [],
  );

  // 百科仅展示当前已解锁大道体系下的真意条目（彻底消除未择法相/魔修/万物道时的跨体系剧透！）
  const showArtifactBranch = canAssignArts || progression.chosenBranches.includes('artifact');
  const blocks = useMemo(
    () =>
      listBuildingBlocks(mechFilter === 'all' ? undefined : mechFilter).filter((b) => {
        if (b.kind === 'law') return false;
        if (b.kind === 'aspect' && !progression.features.soulAspects) return false;
        if (b.kind === 'art' && !showArtifactBranch) return false;
        if (!progression.features.demonInfuse && b.sourceNote?.includes('炼魔')) return false;
        return true;
      }),
    [mechFilter, progression.features.soulAspects, progression.features.demonInfuse, showArtifactBranch],
  );

  const focusedResonance = useMemo(() => {
    if (selectedResId) {
      return DAO_RESONANCES.find((r) => r.id === selectedResId) ?? DAO_RESONANCES[0];
    }
    const firstKnown = DAO_RESONANCES.find((r) => discoveredSet.has(r.id));
    return firstKnown ?? DAO_RESONANCES[2] ?? DAO_RESONANCES[0];
  }, [selectedResId, discoveredSet]);

  const filteredAspects = useMemo(() => {
    const q = aspectSearch.trim();
    return SOUL_ASPECT_REGISTRY.filter((def) => {
      if (aspectFilter === 'wishlist' && !isAspectAlignedWithMechanisms(def.id, wishlist)) return false;
      if (aspectFilter === 'signature' && !getSignatureAspectOverdrive(def.id)) return false;
      if (aspectFilter === 'owned' && !aspects.owned[def.id]) return false;
      if (aspectFilter === 'morph' && !def.morphId) return false;
      if (!q) return true;
      return (
        def.name.includes(q) ||
        def.archetypeLabel.includes(q) ||
        def.legendTags.some((t) => (getLegendTagDef(t as LegendTagId)?.label ?? '').includes(q))
      );
    });
  }, [aspectFilter, aspectSearch, aspects.owned, wishlist]);

  const handleToggleWishlist = (id: MechanismTagId) => {
    const res = toggleWishlistMechanism(player, id);
    setPlayer(res.state);
    pushNotice(res.message);
  };

  const handleRevealClue = (id: string) => {
    const res = revealDaoClue(player, id);
    if (res.ok) setPlayer(res.state);
    pushNotice(res.message);
  };

  const handleCopyBuild = async () => {
    try {
      await navigator.clipboard.writeText(shareCode);
      pushNotice('流派法阵码已复制到剪贴板！');
    } catch {
      pushNotice('请手动选中下方流派法阵码复制。');
    }
  };

  const handleDecode = () => {
    const res = decodeBuildShareCode(importCode);
    setParsedPreview(res.ok ? res.summary ?? res.message : null);
    setParsedPayload(res.ok && res.payload ? res.payload : null);
    pushNotice(res.message);
  };

  const handleApplyDecodedBuild = () => {
    if (!parsedPayload) return;
    const res = applyBuildShareCode(player, parsedPayload);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('win');
    } else {
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const focusedKnown = focusedResonance ? discoveredSet.has(focusedResonance.id) : false;
  const focusedRevealed = focusedResonance ? focusedKnown || revealedSet.has(focusedResonance.id) : false;

  const artifactOnly = showArtifactBranch && !progression.features.causalForge;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-1 sm:p-2">
      {/* 极简 3 页首：按已择大道动态展示主标题（主修万物器灵道时首屏直推万物赋予台，绝不用未选分支泼冷水！） */}
      <header className="space-y-3 border-b border-white/10 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-xl font-bold tracking-wide text-amber-100">
              {artifactOnly ? '《道藏》万物赋予台' : '《道藏》因果法阵'}
            </h2>
            <InfoTip
              iconOnly
              title={artifactOnly ? '《道藏》万物赋予台' : '《道藏》自编因果法阵'}
              body={
                artifactOnly
                  ? '给人物、武器、胸甲三槽铭刻法则道韵，在实战中自动触发三才共鸣；后续择选【因果阵道】后将同步解封自编因果回路。'
                  : '自由拼装【因 × 果 × 律】因果法阵，让一记动作引动的道韵自动触发下一重法阵，织出永动连携并在下方演武桩 0 体力瞬测。'
              }
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-muted-foreground">
            {progression.features.causalForge ? (
              <>
                <span>法阵 <b className="text-stone-100">{customLaws.length}/{slotCap}</b></span>
                <span>阵法连携 <b className="text-stone-100">{causalGraph.edges.length}</b></span>
              </>
            ) : null}
            {showArtifactBranch ? (
              <span>
                共鸣{' '}
                <b className="text-stone-100">
                  {codex.discoveredResonances.length}/{DAO_RESONANCES.length}
                </b>
                {activeResonanceIds.size > 0 ? (
                  <span className="ml-1 text-emerald-300">（阵上激活 {activeResonanceIds.size}）</span>
                ) : null}
              </span>
            ) : null}
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1 border-t border-white/6 pt-1" aria-label="道藏分类">
          {(
            [
              ['forge', artifactOnly ? '万物赋予台' : '自编因果法阵'],
              ['blocks', `大道万象谱 (${blocks.length})`],
              ['archive', '证道流派'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-2 text-xs font-medium transition ${
                tab === key
                  ? 'border-b-2 border-amber-400 text-amber-100'
                  : 'border-b-2 border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={onGoExpedition}
            className="ml-auto text-xs text-amber-300/90 hover:text-amber-200 hover:underline"
          >
            去秘境验阵 →
          </button>
        </nav>
      </header>

      {/* ═══════════════════════════════════════════════════════════════════════════
       * 页 1：可视化发光符文电路【因 × 果 × 律】+ 带血条演武木桩 + 万物赋予台
       * ═══════════════════════════════════════════════════════════════════════════ */}
      {tab === 'forge' ? (
        <div className="space-y-5">
          {foundation.hasOverclockSeal || activeLaws.length > 0 ? (
            <section className="space-y-2 rounded-xl border border-amber-400/25 bg-amber-500/[0.04] px-3.5 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <strong className="font-display text-sm text-amber-100">✦ 破境 · 逆天改命</strong>
                  <span className="font-mono text-[11px] text-amber-300/90">
                    已铭刻 {activeLaws.length}/2
                  </span>
                  <InfoTip
                    iconOnly
                    title="破境逆天改命（规则改写器）"
                    body="任选最多 2 条逆天改写器随时免费切换，与下方自编因果法阵同享一条因果回路，切换后可直接在木桩 0 体力演武验威力。"
                  />
                </div>
                {foundation.maxChainDepth > 3 ? (
                  <span className="meta-pill meta-pill--gold">天品破限 · 4段 125%</span>
                ) : (
                  <span className="meta-pill">地品超频印生效</span>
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
                      className="btn-tablet px-2.5 py-1 text-[11px]"
                    >
                      <span>{picked ? `✓ ${law.name}` : law.name}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {progression.features.causalForge ? (
            <CausalCircuitBoard
              player={player}
              setPlayer={setPlayer}
              pushNotice={pushNotice}
              onOpenReplay={(battle, title) => setReplay({ battle, title })}
              onOpenFormation={() => setFormationOpen(true)}
            />
          ) : null}

          {/* D. 万物赋予台（主修万物器灵道时直置首屏核心；双修时紧跟因果法阵下方） */}
          {progression.features.twinForge && (progression.chosenBranches.includes('artifact') || canAssignArts) ? (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-base font-bold text-amber-100">万物赋予台</h3>
                  <InfoTip
                    iconOnly
                    title="万物赋予台"
                    body="给人物、武器、胸甲三槽贴附法则道韵，触发隐藏三才共鸣并在实战中自动联动。"
                  />
                </div>
              </div>
              {canAssignArts ? (
                <TwinPanel player={player} setPlayer={setPlayer} defaultOpen hideEmbeddedCodex />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] py-3 text-xs">
                  <span className="text-stone-300">通关 1 局秘境后开放人物·武器·胸甲三槽赋予</span>
                  <button
                    type="button"
                    onClick={onGoExpedition}
                    className="btn-jade btn-jade--gold px-3 py-1 text-xs"
                  >
                    去秘境悟道 →
                  </button>
                </div>
              )}
            </section>
          ) : null}

          {!progression.features.causalForge ? (
            <details className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-2.5 text-xs text-stone-400">
              <summary className="cursor-pointer select-none font-display text-stone-300">
                ▸ 后续大道预告 · 自编因果法阵（下次破劫择选【因果阵道】解封）
              </summary>
              <p className="mt-1.5 leading-relaxed text-stone-400">
                当前主修【万物器灵道】，上方「万物赋予台」即可铭刻人物、武器与胸甲三槽道韵；下次渡劫获大道道果后择选【因果阵道】，将同步开放自编因果法阵与木桩演武。
              </p>
            </details>
          ) : null}
        </div>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════════════
       * 页 2：积木百科 —— 按 6 大机制筛选装备套装 / 器纹 / 赋予 / 法相 + 星盘
       * ═══════════════════════════════════════════════════════════════════════════ */}
      {tab === 'blocks' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['catalog', '按流派查真意'],
                  ...(showArtifactBranch
                    ? ([['resonances', `三才隐藏共鸣 (${codex.discoveredResonances.length}/${DAO_RESONANCES.length})`]] as const)
                    : []),
                  ...(progression.features.soulAspects
                    ? ([['aspects', `名宿法相全录 (${ownedAspectCount}/${SOUL_ASPECT_REGISTRY.length})`]] as const)
                    : []),
                ] as const
              ).map(([vk, vl]) => (
                <button
                  key={vk}
                  type="button"
                  onClick={() => setBlocksView(vk)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    blocksView === vk
                      ? 'border-amber-400/75 bg-amber-500/22 text-amber-100'
                      : 'border-white/12 bg-black/25 text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {vl}
                </button>
              ))}
            </div>
            {blocksView === 'aspects' ? (
              <button
                type="button"
                onClick={onGoGacha}
                className="rounded-md border border-rose-400/45 bg-rose-500/15 px-2.5 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
              >
                前往唤醒法相 →
              </button>
            ) : null}
          </div>

          {blocksView === 'catalog' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setMechFilter('all')}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      mechFilter === 'all'
                        ? 'border-amber-400/75 bg-amber-500/25 text-amber-100'
                        : 'border-white/10 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    全部真意
                  </button>
                  {MECHANISM_TAGS.map((tag) => {
                    const sym: MechanismSymbolKind =
                      tag.id === 'burst'
                        ? 'crit'
                        : tag.id === 'dot'
                          ? 'bleed'
                          : tag.id === 'heal_dmg'
                            ? 'heal'
                            : tag.id === 'shield'
                              ? 'shield'
                              : tag.id === 'shadow'
                                ? 'shadow'
                                : 'thunder';
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => setMechFilter(tag.id)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          mechFilter === tag.id
                            ? 'border-amber-400/75 bg-amber-500/25 text-amber-100'
                            : 'border-white/10 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <MechanismSymbol kind={sym} size={11} className="opacity-80" />
                        {tag.name}
                      </button>
                    );
                  })}
                </div>
                {mechFilter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => handleToggleWishlist(mechFilter)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                      wishlist.includes(mechFilter)
                        ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                        : 'border-amber-400/40 text-amber-200 hover:bg-amber-500/15'
                    }`}
                  >
                    {wishlist.includes(mechFilter) ? '★ 已设为心愿方向' : '☆ 设为秘境/坊市心愿'}
                  </button>
                ) : null}
              </div>

              <div className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
                {blocks.map((item) => {
                  const roleMeta = ROLE_BADGE[item.role];
                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="font-display text-sm text-amber-100">{item.name}</strong>
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${roleMeta.cls}`}>
                            {roleMeta.label}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {KIND_LABEL[item.kind]} · {item.sub}
                          </span>
                        </div>
                        <p className="text-[11px] leading-snug text-stone-300/85">{item.blurb}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        {item.tags.map((t) => (
                          <span key={t} className="rounded bg-white/8 px-1.5 py-0.5 text-stone-300">
                            {MECHANISM_TAG_MAP.get(t)?.short ?? t}
                          </span>
                        ))}
                        {item.sourceNote ? (
                          <span className="text-amber-300/80">{item.sourceNote}</span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : blocksView === 'resonances' ? (
            <div className="space-y-4">
              <section className="gilded-altar rounded-xl p-4 sm:p-5">
                <div className="grid items-center gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
                  <DaoConstellationMap
                    resonances={DAO_RESONANCES}
                    discoveredSet={discoveredSet}
                    selectedId={focusedResonance?.id ?? null}
                    onSelect={(id) => setSelectedResId(id)}
                  />
                  {focusedResonance ? (
                    <div className="space-y-3 border-t border-white/10 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] text-amber-300/80">
                            {focusedResonance.needs.map(traitLabel).join(' + ')}
                          </span>
                          <h3 className="mt-1 font-display text-xl font-bold text-amber-100">
                            {focusedKnown ? `✦ ${focusedResonance.name}` : '？？？（待实证）'}
                          </h3>
                        </div>
                        <span className="rounded bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] text-amber-200 ring-1 ring-amber-400/35">
                          悟道印 {daoSeals}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-stone-300">
                        {renderClueText(focusedResonance.clue)}
                      </p>
                      {focusedKnown ? (
                        <div className="border-l-2 border-emerald-400/70 pl-3 text-xs text-emerald-100">
                          {focusedResonance.blurb}
                        </div>
                      ) : null}
                      {focusedRevealed ? (
                        <div className="border-l-2 border-amber-400/70 pl-3 text-xs text-amber-100">
                          配方：{focusedResonance.plainHint}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={daoSeals < 2}
                          onClick={() => handleRevealClue(focusedResonance.id)}
                          className="btn-jade btn-jade--gold px-3.5 py-1.5 text-xs"
                        >
                          耗 2 悟道印推演配方
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              </section>

              <div className="grid gap-2 sm:grid-cols-2">
                {DAO_RESONANCES.map((res) => {
                  const known = discoveredSet.has(res.id);
                  const selected = focusedResonance?.id === res.id;
                  return (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => setSelectedResId(res.id)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                        selected
                          ? 'border-amber-400/70 bg-amber-500/12'
                          : known
                            ? 'border-emerald-400/35 bg-emerald-950/25 hover:border-emerald-400/60'
                            : 'border-white/[0.08] bg-white/[0.02] hover:border-amber-400/40'
                      }`}
                    >
                      <strong className="truncate font-display text-sm text-amber-100">
                        {known ? `✦ ${res.name}` : `？？？ · ${res.needs.map(traitLabel).join(' + ')}`}
                      </strong>
                      <div className="flex shrink-0 gap-1">
                        {[...new Set(res.families)].map((fam) => (
                          <span key={fam} className={`rounded border px-1.5 py-0.5 text-[10px] ${FAMILY_BADGE[fam].cls}`}>
                            {FAMILY_BADGE[fam].label}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {(
                    [
                      ['all', `全部 (${SOUL_ASPECT_REGISTRY.length})`],
                      ...(wishlist.length > 0 ? [['wishlist', '★ 契合心愿'] as const] : []),
                      ['signature', `本命绝学 (${signatureTotal})`],
                      ['owned', `已唤醒 (${ownedAspectCount})`],
                      ['morph', '古器形胚 (8)'],
                    ] as const
                  ).map(([ak, al]) => (
                    <button
                      key={ak}
                      type="button"
                      onClick={() => setAspectFilter(ak)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        aspectFilter === ak
                          ? 'border-amber-400/75 bg-amber-500/25 text-amber-100'
                          : 'border-white/10 text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {al}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={aspectSearch}
                  onChange={(e) => setAspectSearch(e.target.value)}
                  placeholder="搜名宿 / 羁绊 / 派系…"
                  className="w-44 rounded-md border border-border bg-black/30 px-2.5 py-1 text-xs text-foreground"
                />
              </div>

              <div className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
                {filteredAspects.map((def) => {
                  const entry = aspects.owned[def.id];
                  const sig = getSignatureAspectOverdrive(def.id);
                  const wishMatch = isAspectAlignedWithMechanisms(def.id, wishlist);
                  return (
                    <div
                      key={def.id}
                      className={`flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs ${
                        entry ? '' : 'opacity-75'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="surname-seal h-7 w-7 shrink-0 text-xs" aria-hidden="true">
                          {def.name.slice(0, 1)}
                        </span>
                        <InfoTip
                          label={
                            <strong className={`font-display text-sm ${rarityNameTone(def.rarity)}`}>
                              {def.name}
                            </strong>
                          }
                          title={`${def.name} · ${def.archetypeLabel}`}
                          body={
                            <div className="space-y-1.5">
                              <p>{def.rankCopy[(entry?.rank ?? 1) - 1]}</p>
                              {sig ? (
                                <p className="text-amber-200">★ 本命绝学 · {sig.title}：{sig.blurb}</p>
                              ) : null}
                            </div>
                          }
                          meta={entry ? `当前阶位：${SOUL_ASPECT_RANK_LABELS[entry.rank]}` : '尚未唤醒 · 寻访名宿法相池可获'}
                        />
                        <span className="text-[11px] text-muted-foreground">{def.archetypeLabel}</span>
                        {sig ? (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                            ★ {sig.title}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {wishMatch ? (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                            ★ 心愿
                          </span>
                        ) : null}
                        {def.legendTags.map((tag) => (
                          <span key={tag} className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-amber-200/85">
                            {getLegendTagDef(tag as LegendTagId)?.label ?? tag}
                          </span>
                        ))}
                        <span className="font-mono text-[10px] text-stone-300">
                          {entry ? SOUL_ASPECT_RANK_LABELS[entry.rank] : '未醒'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* ═══════════════════════════════════════════════════════════════════════════
       * 页 3：证道与构筑码
       * ═══════════════════════════════════════════════════════════════════════════ */}
      {tab === 'archive' ? (
        <div className="space-y-5">
          {showArtifactBranch ? (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-base font-bold text-amber-100">六大实战启迪</h3>
                <span className="text-[11px] text-stone-400">实战打出对应打法即可悟得赋予法则</span>
              </div>
              <span className="font-mono text-xs text-amber-200/85">悟道印 {daoSeals}</span>
            </div>
            <div className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
              {ENLIGHTENMENT_TRIALS.map((trial) => {
                const isLearned = isEnlightenmentLearned(player, trial.id);
                const isRevealed = isLearned || revealedSet.has(trial.id);
                return (
                  <div
                    key={trial.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="font-display text-sm text-amber-100">{trial.title}</strong>
                        <span className="vermilion-seal rounded px-1.5 py-0.5 text-[10px]">
                          悟·{traitLabel(trial.targetKey)}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-300/90">
                        {isRevealed ? trial.plainHint : renderClueText(trial.poeticClue)}
                      </p>
                    </div>
                    {isLearned ? (
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        ✓ 已证道
                      </span>
                    ) : !isRevealed ? (
                      <button
                        type="button"
                        disabled={daoSeals < 2}
                        onClick={() => handleRevealClue(trial.id)}
                        className="btn-jade btn-jade--gold min-h-[32px] shrink-0 px-2.5 py-1 text-[11px]"
                      >
                        2 悟道印点破
                      </button>
                    ) : (
                      <span className="text-[10px] text-emerald-300">已点破</span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
          ) : null}

          <section className="grid gap-4 sm:grid-cols-2">
            <div className="xuan-scroll-panel rounded-xl p-4 space-y-2.5">
              <h3 className="font-display text-base font-bold text-amber-100">导出自创流派法阵码</h3>
              <p className="text-xs leading-relaxed text-stone-300/85">
                将当前自编因果法阵与九宫阵型打包为玉简密文，可一键分享给道友切磋验阵。
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={handleCopyBuild} className="stage-primary text-xs">
                  ✦ 一键复制流派法阵码
                </button>
              </div>
              <details className="text-[11px] text-stone-400">
                <summary className="cursor-pointer py-1 hover:text-amber-200">展开查看玉简密文</summary>
                <textarea
                  readOnly
                  value={shareCode}
                  rows={3}
                  className="mt-1.5 w-full rounded-md border border-border bg-black/30 p-2 font-mono text-[10px] text-amber-100/85"
                />
              </details>
            </div>
            <div className="xuan-scroll-panel rounded-xl p-4 space-y-2.5">
              <h3 className="font-display text-base font-bold text-amber-100">导入他人流派法阵码</h3>
              <textarea
                value={importCode}
                onChange={(e) => setImportCode(e.target.value)}
                placeholder="粘贴道友分享的玉简法阵码…"
                rows={3}
                className="w-full rounded-md border border-border bg-black/30 p-2 font-mono text-[11px] text-foreground"
              />
              <button
                type="button"
                disabled={!importCode.trim()}
                onClick={handleDecode}
                className="min-h-[34px] rounded-md border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-100 disabled:opacity-40"
              >
                解析法阵
              </button>
              {parsedPreview ? (
                <div className="space-y-2 rounded-md border border-emerald-400/40 bg-emerald-500/15 p-2.5 text-xs text-emerald-200">
                  <p className="leading-relaxed">{parsedPreview}</p>
                  {parsedPayload ? (
                    <button
                      type="button"
                      onClick={handleApplyDecodedBuild}
                      className="btn-gilt min-h-[34px] px-3 py-1.5 text-xs font-semibold"
                    >
                      ✦ 一键套用法阵
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>

          {uiPlugins.codexTabs.map((extraTab) => (
            <section key={extraTab.id} className="space-y-2">
              <h3 className="font-display text-base font-bold text-amber-100">{extraTab.label}</h3>
              {extraTab.render({ player, pushNotice })}
            </section>
          ))}
        </div>
      ) : null}

      {replay ? (
        <ExpeditionMiniBattleModal
          battle={replay.battle}
          title={replay.title}
          continueLabel="完成演武 · 返回道藏"
          onClose={() => setReplay(null)}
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
    </div>
  );
}
