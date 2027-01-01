import {
  ASPECT_PULL_FATE_COST,
  CORE_BODY_IDS,
  CORE_LEGENDARY_PITY,
  CORE_PULL_FATE_COST,
  GACHA_TICKET_COST,
  SOUL_ASPECT_REGISTRY,
  autoDeployCompanion,
  characterIntro,
  exchangeLegacyToFateTokens,
  GACHA_LEGENDARY_PITY,
  getGameProgression,
  getItemCount,
  getSkill,
  getTemplate,
  isOwned,
  normalizeSoulAspects,
  primaryFreeTicketFocus,
  pullCoreBodies,
  pullGacha,
  pullSoulAspects,
  resolveWorldPreset,
  riverEraForTemplate,
  roleLabel,
  shouldForceCh1TeachRare,
  tItem,
  type AspectPullItem,
  type GachaPullItem,
  type PlayerState,
  recruitProgress,
  RECRUIT_PROGRESS_PER_TICKET,
} from '@moyu/game-core';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { TicketObtainRoutesModal } from '@/components/game/TicketObtainRoutesModal';
import { ResourceArt } from '@/components/game/ItemArt';
import { InfoTip } from '@/components/game/InfoTip';
import { InkPortrait } from '@/components/game/InkArt';
import { GachaPoolPreviewModal } from './GachaPoolPreviewModal';
import { GachaSimpleReveal } from './GachaSimpleReveal';
import { GachaReceiptPanel } from './GachaReceiptPanel';
import { PartyReadinessStrip } from '../character/PartyReadinessStrip';

type GachaScreenProps = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onBack: () => void;
  pushNotice: (msg: string) => void;
  onOpenCharacter: (id: string) => void;
  onTrials: () => void;
  lastItems: GachaPullItem[];
  setLastItems: React.Dispatch<React.SetStateAction<GachaPullItem[]>>;
  onFormation: () => void;
};

function parseDeployHint(message: string): string | undefined {
  const m = message.match(/已自动上阵[^。]+/);
  return m?.[0];
}

export function GachaScreen({ player, setPlayer, onBack, pushNotice, onOpenCharacter, onTrials, lastItems, setLastItems, onFormation }: GachaScreenProps) {
  const progression = getGameProgression(player);
  const canAspectBanner = progression.features.gachaAspect;
  const teachPull = shouldForceCh1TeachRare(player);
  const [rawBanner, setBanner] = useState<'core' | 'aspect'>('core');
  const banner: 'core' | 'aspect' = rawBanner === 'aspect' && !canAspectBanner ? 'core' : rawBanner;
  const [revealItems, setRevealItems] = useState<GachaPullItem[]>([]);
  const [revealAspectItems, setRevealAspectItems] = useState<AspectPullItem[]>([]);
  const [lastAspectItems, setLastAspectItems] = useState<AspectPullItem[]>([]);
  const [mobilePartyOpen, setMobilePartyOpen] = useState(false);
  const [deployHint, setDeployHint] = useState<string | undefined>();
  const [routesOpen, setRoutesOpen] = useState(false);
  const [poolOpen, setPoolOpen] = useState(false);
  const [showcaseIdx, setShowcaseIdx] = useState(0);

  const preset = resolveWorldPreset(player);
  const ticketName = tItem('ticket', preset);
  const tickets = player.currencies?.ticket ?? 0;
  const fateTokens = getItemCount(player, 'fate_token');
  const ownedAspectCount = Object.keys(normalizeSoulAspects(player).owned).length;
  const revealing = revealItems.length > 0 || revealAspectItems.length > 0;
  const ticketFocus = primaryFreeTicketFocus(player, ticketName);
  const pityLeft = Math.max(
    0,
    (banner === 'core' ? CORE_LEGENDARY_PITY : GACHA_LEGENDARY_PITY) - (player.gachaLegendaryPity ?? 0),
  );
  const featuredCoreIds = ['wukong', 'zhugeliang', 'zhaoyun', 'lvbu', 'huatuo', 'guanyu'].filter((id) =>
    (CORE_BODY_IDS as readonly string[]).includes(id) && Boolean(getTemplate(id)),
  );
  const featuredAspectList = SOUL_ASPECT_REGISTRY.filter((a) => a.rarity === 'legendary').slice(0, 6);
  const activeCoreShowcase = getTemplate(featuredCoreIds[showcaseIdx % Math.max(1, featuredCoreIds.length)] ?? 'wukong');
  const activeAspectShowcase = featuredAspectList[showcaseIdx % Math.max(1, featuredAspectList.length)] ?? SOUL_ASPECT_REGISTRY[0];

  const startPull = (times: number) => {
    if (revealing) return;
    if (teachPull) {
      const result = pullGacha(player, times);
      if (!result.ok) {
        pushNotice(result.message);
        return;
      }
      setDeployHint(parseDeployHint(result.message));
      setPlayer(result.state);
      setRevealItems(result.items);
      return;
    }
    if (banner === 'core') {
      const payWith = tickets >= times ? 'ticket' : 'fate_token';
      const result = pullCoreBodies(player, times, payWith);
      if (!result.ok) {
        pushNotice(result.message);
        return;
      }
      setPlayer(result.state);
      setRevealItems(result.items);
      return;
    }
    const payWith = tickets >= times ? 'ticket' : 'fate_token';
    const result = pullSoulAspects(player, times, payWith);
    if (!result.ok) {
      pushNotice(result.message);
      return;
    }
    setPlayer(result.state);
    setLastAspectItems(result.items);
    setRevealAspectItems(result.items);
  };

  const convertToFate = (source: 'ticket' | 'stardust', amount: number) => {
    const res = exchangeLegacyToFateTokens(player, source, amount);
    if (res.ok) setPlayer(res.state);
    pushNotice(res.message);
  };

  const finishReveal = () => {
    setLastItems(revealItems);
    setRevealItems([]);
    setDeployHint(undefined);
  };

  return (
    <>
      <div className="partner-recruit-screen">
        <header className="partner-page-header">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="btn-subtle px-2.5 py-1 text-xs"
            >
              ← 返回
            </button>
            <h2>寻访</h2>
            <InfoTip
              iconOnly
              title="寻访卡池说明"
              body={
                canAspectBanner
                  ? '「名宿寻访」35 位各具独门机制的历代名宿道友；「名宿法相」72 尊古圣英灵零养成随时附体并激活传说羁绊；重复自动升星，满星化作命缘币。'
                  : '「名宿寻访」35 位各具独门机制的历代名宿道友，重复自动升星，满星化作命缘币。破境择选【诸圣法相道】后将再启名宿法相池。'
              }
            />
          </div>
          <div className="partner-recruit-wallet">
            <span className="resource-with-label"><ResourceArt itemId="ticket" preset={preset} />{ticketName} <b>{tickets}</b></span>
            <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-xs">命缘币 <b>{fateTokens}</b></span>
            <span>{banner === 'aspect' ? `法相 ${ownedAspectCount}/${SOUL_ASPECT_REGISTRY.length}` : banner === 'core' ? `传说3.5% · 保底${pityLeft}` : `传说1% · 保底${pityLeft}`}</span>
          </div>
          <button
            type="button"
            onClick={() => setPoolOpen(true)}
            className="partner-link-button"
          >
            卷宗
          </button>
        </header>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          {([
            ['core', '名宿寻访', true],
            ['aspect', '名宿法相', canAspectBanner],
          ] as const)
            .filter(([, , visible]) => visible)
            .map(([key, label]) => (
            <button
              key={key}
              type="button"
              data-guide-id={key === 'aspect' ? 'guide-gacha-aspect' : undefined}
              onClick={() => setBanner(key)}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                banner === key
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border/70 bg-card/50 text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <main className="partner-recruit-layout min-w-0" key={lastItems.length ? `result-${player.gachaPity}-${lastItems.map(item => item.templateId).join('-')}` : 'start'}>
          <aside className="partner-recruit-strategy min-w-0 w-full">
          <section className="recruit-challenge-panel !space-y-2">
            <header className="flex items-center justify-between gap-2 text-xs">
              <strong>历练赠帖</strong>
              <span className="font-mono font-semibold text-amber-200">
                {recruitProgress(player)}/{RECRUIT_PROGRESS_PER_TICKET}
              </span>
            </header>
            <div role="progressbar" aria-label="历练赠帖进度" aria-valuemin={0} aria-valuemax={RECRUIT_PROGRESS_PER_TICKET} aria-valuenow={recruitProgress(player)} className="recruit-challenge-bar"><span style={{ width: `${recruitProgress(player) / RECRUIT_PROGRESS_PER_TICKET * 100}%` }} /></div>
            <div className="recruit-growth-row flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <small className="text-stone-400">秘境胜场积累 · 满60点赠1帖</small>
              <button type="button" onClick={onTrials} className="btn-subtle !min-h-0 shrink-0 px-2.5 py-1 text-[11px] !text-amber-200">
                去秘境 →
              </button>
            </div>
          </section>
          <div className="hidden sm:block">
            <PartyReadinessStrip player={player} onOpen={onOpenCharacter} onFormation={onFormation} narrow />
          </div>
          <div className="sm:hidden">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-xs">
              <button
                type="button"
                onClick={() => setMobilePartyOpen((v) => !v)}
                className="flex min-w-0 items-center gap-1.5 text-left font-medium text-stone-200"
              >
                <span>出战主力 {Object.keys(player.formation).length}/5</span>
                <span className="font-mono text-[10px] text-amber-300/85">
                  {mobilePartyOpen ? '收起 ▲' : '展开 ▼'}
                </span>
              </button>
              <button
                type="button"
                onClick={onFormation}
                className="btn-subtle shrink-0 px-2.5 py-1 text-[11px] text-amber-200"
              >
                调整阵容 →
              </button>
            </div>
            {mobilePartyOpen ? (
              <div className="mt-2">
                <PartyReadinessStrip player={player} onOpen={onOpenCharacter} onFormation={onFormation} narrow hideHeader />
              </div>
            ) : null}
          </div>
          {teachPull && !revealing ? (
            <span className="inline-block rounded-md border border-emerald-400/45 bg-emerald-950/55 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
              教学必出稀有道友
            </span>
          ) : null}
          </aside>
          <div className="partner-recruit-receipts min-w-0">
          {banner === 'aspect' && lastAspectItems.length > 0 ? (
            <section className="partner-receipt-panel" aria-label="法相唤醒记录">
              <header><div><h3>法相唤醒收获</h3></div><small>已醒 {ownedAspectCount}/{SOUL_ASPECT_REGISTRY.length}</small></header>
              <div className="space-y-1.5">
                {lastAspectItems.map((it, idx) => (
                  <div key={`${it.aspectId}-${idx}`} className="flex items-center justify-between rounded border border-border/70 bg-card/60 px-3 py-2 text-xs">
                    <div>
                      <strong>{it.name}</strong>
                      <span className="ml-2 text-[11px] text-muted-foreground">{it.archetypeLabel}</span>
                    </div>
                    <span className="text-[11px] font-medium text-primary">
                      {it.kind === 'new' ? '新唤醒·初显' : it.kind === 'max_refund' ? `证道返 ${it.fateTokenGained} 命缘币` : '残魂 +1'}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ) : lastItems.length > 0 && !revealing ? (
            <GachaReceiptPanel player={player} items={lastItems} onOpen={onOpenCharacter} onFormation={onFormation}
              setPlayer={setPlayer} pushNotice={pushNotice}
              onDeploy={id => setPlayer(current => autoDeployCompanion(current, id))} />
          ) : banner === 'aspect' && activeAspectShowcase ? (
            <section
              className="folio-frame reveal-up relative overflow-hidden rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/[0.12] via-[#132229]/95 to-[#0b1419]/98 p-4 sm:p-5"
              aria-label="当期传说诸圣法相海报"
            >
              <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
                <div className="relative shrink-0">
                  <InkPortrait
                    id={activeAspectShowcase.id}
                    fallbackGlyph={activeAspectShowcase.name.slice(0, 1)}
                    alt={activeAspectShowcase.name}
                    highlight
                    transparentFallback
                    className="h-28 w-28 sm:h-36 sm:w-36"
                  />
                  <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-amber-300/60 bg-[#1a1308]/95 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 shadow">
                    ✦ 传说英灵法相
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                      {activeAspectShowcase.shortTitle}
                    </span>
                    <span className="font-mono text-[10px] text-stone-400">
                      已醒 {ownedAspectCount}/{SOUL_ASPECT_REGISTRY.length}
                    </span>
                  </div>
                  <h3 className="font-display text-2xl font-bold tracking-[0.14em] text-amber-100">
                    {activeAspectShowcase.name}
                  </h3>
                  <p className="text-xs italic text-amber-100/80">「{activeAspectShowcase.lore}」</p>
                  <p className="text-xs leading-relaxed text-stone-300/95">
                    {activeAspectShowcase.rankCopy[0]}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 sm:justify-start">
                    {featuredAspectList.map((a, idx) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setShowcaseIdx(idx)}
                        className={cn(
                          'rounded-full border px-2.5 py-0.5 text-[11px] transition',
                          a.id === activeAspectShowcase.id
                            ? 'border-amber-400/75 bg-amber-500/20 font-medium text-amber-100'
                            : 'border-white/10 bg-white/[0.03] text-stone-400 hover:text-stone-200',
                        )}
                      >
                        {a.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          ) : activeCoreShowcase ? (() => {
            const skill = getSkill(activeCoreShowcase.skillId);
            const alreadyOwned = isOwned(player, activeCoreShowcase.id);
            return (
              <section
                className="folio-frame reveal-up relative overflow-hidden rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/[0.12] via-[#13232a]/95 to-[#0b151a]/98 p-4 sm:p-5"
                aria-label="当期传说名宿海报"
              >
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
                  <div className="relative shrink-0">
                    <InkPortrait
                      id={activeCoreShowcase.id}
                      fallbackGlyph={activeCoreShowcase.name.slice(0, 1)}
                      alt={activeCoreShowcase.name}
                      highlight
                      className="h-28 w-28 rounded-xl border border-amber-400/55 shadow-[0_0_28px_rgba(245,158,11,0.24)] sm:h-36 sm:w-36"
                    />
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-amber-300/65 bg-[#1b1307]/95 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 shadow">
                      ✦ 传说名宿 · {roleLabel(activeCoreShowcase.role)}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] sm:justify-start">
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-amber-200">
                        {riverEraForTemplate(activeCoreShowcase.id)}
                      </span>
                      <span className="font-mono text-stone-400">
                        35 位历代名宿 · 前几抽必出新道友
                      </span>
                      {alreadyOwned ? (
                        <button
                          type="button"
                          onClick={() => onOpenCharacter(activeCoreShowcase.id)}
                          className="rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-500/25"
                        >
                          已入阵 · 查看 →
                        </button>
                      ) : null}
                    </div>
                    <h3 className="font-display text-2xl font-bold tracking-[0.14em] text-amber-100 sm:text-3xl">
                      {activeCoreShowcase.name}
                    </h3>
                    <p className="text-xs italic text-amber-100/80">
                      「{characterIntro(activeCoreShowcase.id)}」
                    </p>
                    <div className="rounded-lg border border-white/[0.08] bg-black/25 px-3 py-2 text-left text-xs">
                      <span className="font-semibold text-amber-200">招牌绝学 · {skill.name}</span>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-stone-300/90">
                        {skill.blurb || '释放独门秘术扭转九宫战局。'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5 sm:justify-start">
                      {featuredCoreIds.map((fid, idx) => {
                        const tpl = getTemplate(fid);
                        if (!tpl) return null;
                        const active = fid === activeCoreShowcase.id;
                        return (
                          <button
                            key={fid}
                            type="button"
                            onClick={() => setShowcaseIdx(idx)}
                            className={cn(
                              'rounded-full border px-2.5 py-0.5 text-[11px] transition',
                              active
                                ? 'border-amber-400/75 bg-amber-500/20 font-medium text-amber-100'
                                : 'border-white/10 bg-white/[0.03] text-stone-400 hover:text-stone-200',
                            )}
                          >
                            {tpl.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            );
          })() : null}
          </div>
        </main>

        <footer className="partner-recruit-actions sticky -bottom-8 z-20 rounded-t-xl border-t border-white/[0.08] bg-[#0e2026] px-2.5 pb-4 pt-2.5 shadow-[0_-8px_20px_rgba(7,14,18,0.85)] sm:bottom-0 sm:rounded-none sm:border-t-0 sm:px-0 sm:pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:shadow-none">
          {!revealing && (ticketFocus || tickets > 0) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              {ticketFocus ? (
                <button
                  type="button"
                  onClick={() => setRoutesOpen(true)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-foreground"
                >
                  <span className="min-w-0 truncate">下一张{ticketName} · {ticketFocus.headline}</span>
                  <span className="shrink-0 text-primary">途径</span>
                </button>
              ) : <span />}
              {tickets > 0 ? (
                <details className="shrink-0 text-right">
                  <summary className="cursor-pointer list-none text-[10px] text-stone-500 hover:text-amber-300 [&::-webkit-details-marker]:hidden">
                    拆帖换命缘币 ▾
                  </summary>
                  <div className="mt-1">
                    <button
                      type="button"
                      onClick={() => convertToFate('ticket', 1)}
                      className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200 hover:bg-amber-500/20"
                    >
                      确认拆 1 {ticketName} → 100 命缘币
                    </button>
                  </div>
                </details>
              ) : null}
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-guide-id="guide-gacha-pull"
              disabled={
                revealing ||
                (teachPull
                  ? tickets < 1
                  : banner === 'core'
                    ? fateTokens < CORE_PULL_FATE_COST && tickets < 1
                    : fateTokens < ASPECT_PULL_FATE_COST && tickets < 1)
              }
              onClick={() => startPull(1)}
              className={cn(
                'btn-seal min-h-[48px] rounded-xl py-2.5 text-sm font-semibold disabled:opacity-40',
                teachPull && 'ring-1 ring-amber-300/60',
              )}
            >
              {teachPull ? '✦ 教学寻访 ×1' : banner === 'aspect' ? '✦ 唤醒法相 ×1' : '✦ 寻访名宿 ×1'}
              <span className="mt-0.5 block text-[10px] font-normal opacity-90">
                {teachPull
                  ? `${GACHA_TICKET_COST} ${ticketName}`
                  : banner === 'core'
                    ? `1 ${ticketName} / ${CORE_PULL_FATE_COST} 命缘币`
                    : `1 ${ticketName} / ${ASPECT_PULL_FATE_COST} 命缘币`}
              </span>
            </button>
            {(() => {
              const tenDisabled =
                revealing ||
                (teachPull
                  ? tickets < 10
                  : banner === 'core'
                    ? fateTokens < CORE_PULL_FATE_COST * 10 && tickets < 10
                    : fateTokens < ASPECT_PULL_FATE_COST * 10 && tickets < 10);
              return (
                <button
                  type="button"
                  disabled={tenDisabled}
                  onClick={() => startPull(10)}
                  className={cn(
                    'min-h-[48px] rounded-xl py-2.5 text-sm font-semibold transition',
                    tenDisabled
                      ? 'cursor-not-allowed border border-white/12 bg-white/[0.04] text-stone-300/80'
                      : 'btn-gilt',
                  )}
                >
                  ✦ 十连寻访
                  <span className="mt-0.5 block text-[10px] font-normal opacity-85">
                    {teachPull
                      ? `${GACHA_TICKET_COST * 10} ${ticketName}`
                      : banner === 'core'
                        ? `10 ${ticketName} / ${CORE_PULL_FATE_COST * 10} 命缘币`
                        : `10 ${ticketName} / ${ASPECT_PULL_FATE_COST * 10} 命缘币`}
                  </span>
                </button>
              );
            })()}
          </div>
        </footer>

        <TicketObtainRoutesModal player={player} open={routesOpen} onClose={() => setRoutesOpen(false)} />
        <GachaPoolPreviewModal player={player} banner={banner} open={poolOpen} onClose={() => setPoolOpen(false)} />
      </div>

      {revealItems.length > 0 ? (
        <GachaSimpleReveal
          player={player}
          items={revealItems}
          deployHint={deployHint}
          onDeployAndDone={(templateId, name) => {
            setPlayer((current) => autoDeployCompanion(current, templateId));
            pushNotice(`✦ ${name} 已立即列阵出战！`);
            finishReveal();
          }}
          onDone={finishReveal}
        />
      ) : null}

      {revealAspectItems.length > 0 ? (() => {
        const hasLegendary = revealAspectItems.some(
          (it) => SOUL_ASPECT_REGISTRY.find((a) => a.id === it.aspectId)?.rarity === 'legendary',
        );
        const canRepeatAspectTen = tickets >= 10 || fateTokens >= ASPECT_PULL_FATE_COST * 10;
        const handleRepeatAspectTen = () => {
          const payWith = tickets >= 10 ? 'ticket' : 'fate_token';
          const result = pullSoulAspects(player, 10, payWith);
          if (!result.ok) {
            pushNotice(result.message);
            return;
          }
          setPlayer(result.state);
          setLastAspectItems(result.items);
          setRevealAspectItems(result.items);
        };
        return (
          <div
            className="fixed inset-0 z-[60] flex flex-col bg-[#081217]/95 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-label="名宿法相唤醒结果"
          >
            <header className="shrink-0 border-b border-amber-400/20 px-4 py-3 text-center">
              <p className="font-mono text-[10px] tracking-[0.26em] text-amber-300/85">
                {hasLegendary ? '✦ 金光破霄 · 传说名宿降世 ✦' : '✦ 诸圣法相 · 唤醒揭晓 ✦'}
              </p>
              <h2 className="mt-0.5 font-display text-lg font-bold text-amber-100">
                共唤醒 {revealAspectItems.length} 道法相残韵
              </h2>
            </header>
            <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-3 py-4">
              <div
                key={`aspect-batch-${revealAspectItems.map((i) => i.aspectId).join('-')}`}
                className={
                  revealAspectItems.length === 1
                    ? 'mx-auto my-auto w-full max-w-[200px]'
                    : 'mx-auto my-auto grid w-full max-w-4xl grid-cols-2 gap-2.5 sm:grid-cols-5'
                }
              >
                {revealAspectItems.map((it, idx) => {
                  const def = SOUL_ASPECT_REGISTRY.find((a) => a.id === it.aspectId);
                  const isGold = def?.rarity === 'legendary';
                  const isPurple = def?.rarity === 'epic';
                  return (
                    <div
                      key={`${it.aspectId}-${idx}`}
                      style={{
                        animationDelay: `${idx * 65 + (isGold ? 90 : 0)}ms`,
                        animationFillMode: 'both',
                      }}
                      className={cn(
                        'reveal-up flex flex-col items-center rounded-xl border bg-[#0e1b22]/92 p-2.5 text-center',
                        isGold
                          ? 'border-amber-300/85 ring-1 ring-amber-400/50 shadow-[0_0_28px_rgba(245,158,11,0.42)]'
                          : isPurple
                            ? 'border-violet-400/55 shadow-[0_0_16px_rgba(167,139,250,0.2)]'
                            : 'border-white/15',
                      )}
                    >
                      <div className="mb-1.5 flex w-full items-center justify-between text-[10px]">
                        <span
                          className={cn(
                            'rounded px-1.5 py-px font-medium',
                            isGold
                              ? 'bg-amber-500/25 text-amber-200'
                              : isPurple
                                ? 'bg-violet-500/25 text-violet-200'
                                : 'bg-sky-500/20 text-sky-200',
                          )}
                        >
                          {isGold ? '✦ 传说' : isPurple ? '史诗' : '稀有'}
                        </span>
                        <span className="font-mono text-amber-300/90">
                          {it.kind === 'new' ? '新唤醒' : it.kind === 'max_refund' ? `+${it.fateTokenGained}币` : '残魂+1'}
                        </span>
                      </div>
                      <InkPortrait
                        id={it.aspectId}
                        fallbackGlyph={it.name.replace(/^古器·/, '').slice(0, 1)}
                        alt={it.name}
                        highlight={Boolean(isGold)}
                        transparentFallback
                        className="h-24 w-24 sm:h-28 sm:w-28"
                      />
                      <strong className="mt-2 line-clamp-1 font-display text-xs font-bold text-amber-100">
                        {it.name}
                      </strong>
                      <span className="mt-0.5 line-clamp-1 text-[10px] text-stone-400">
                        {it.archetypeLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            <footer className="flex shrink-0 flex-wrap items-center justify-center gap-2.5 border-t border-white/10 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {revealAspectItems.length === 10 ? (
                <button
                  type="button"
                  disabled={!canRepeatAspectTen}
                  onClick={handleRepeatAspectTen}
                  className="btn-jade btn-jade--gold px-5 py-2.5 text-sm font-semibold disabled:opacity-40"
                >
                  再来十连
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setRevealAspectItems([])}
                className="btn-gilt w-full max-w-xs py-2.5 text-sm font-semibold"
              >
                收下法相
              </button>
            </footer>
          </div>
        );
      })() : null}
    </>
  );
}
