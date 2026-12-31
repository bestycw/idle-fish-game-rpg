import {
  ASPECT_PULL_FATE_COST,
  CORE_LEGENDARY_PITY,
  CORE_PULL_FATE_COST,
  GACHA_TICKET_COST,
  SOUL_ASPECT_REGISTRY,
  autoDeployCompanion,
  exchangeLegacyToFateTokens,
  GACHA_LEGENDARY_PITY,
  getGameProgression,
  getItemCount,
  normalizeSoulAspects,
  primaryFreeTicketFocus,
  pullCoreBodies,
  pullGacha,
  pullSoulAspects,
  resolveWorldPreset,
  shouldForceCh1TeachRare,
  tItem,
  type AspectPullItem,
  type GachaPullItem,
  type PlayerState,
  recruitProgress,
  RECRUIT_PROGRESS_PER_TICKET,
  partnerOverview,
  UNIT_TEMPLATES,
} from '@moyu/game-core';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { TicketObtainRoutesModal } from '@/components/game/TicketObtainRoutesModal';
import { ResourceArt } from '@/components/game/ItemArt';
import { InfoTip } from '@/components/game/InfoTip';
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
  const [rawBanner, setBanner] = useState<'classic' | 'core' | 'aspect'>(teachPull ? 'classic' : 'core');
  const banner: 'classic' | 'core' | 'aspect' = rawBanner === 'aspect' && !canAspectBanner ? 'core' : rawBanner;
  const [revealItems, setRevealItems] = useState<GachaPullItem[]>([]);
  const [lastAspectItems, setLastAspectItems] = useState<AspectPullItem[]>([]);
  const [deployHint, setDeployHint] = useState<string | undefined>();
  const [routesOpen, setRoutesOpen] = useState(false);
  const [poolOpen, setPoolOpen] = useState(false);

  const preset = resolveWorldPreset(player);
  const ticketName = tItem('ticket', preset);
  const tickets = player.currencies?.ticket ?? 0;
  const fateTokens = getItemCount(player, 'fate_token');
  const stardust = player.currencies?.stardust ?? 0;
  const ownedAspectCount = Object.keys(normalizeSoulAspects(player).owned).length;
  const revealing = revealItems.length > 0;
  const ticketFocus = primaryFreeTicketFocus(player, ticketName);
  const pityLeft = Math.max(
    0,
    (banner === 'core' ? CORE_LEGENDARY_PITY : GACHA_LEGENDARY_PITY) - (player.gachaLegendaryPity ?? 0),
  );
  const ownedPartners = UNIT_TEMPLATES.filter(template => !template.isHero && player.roster[template.id]?.owned).slice(0, 5);

  const startPull = (times: number) => {
    if (revealing) return;
    if (banner === 'classic' || teachPull) {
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
      const payWith = fateTokens >= CORE_PULL_FATE_COST * times ? 'fate_token' : 'ticket';
      const result = pullCoreBodies(player, times, payWith);
      if (!result.ok) {
        pushNotice(result.message);
        return;
      }
      setPlayer(result.state);
      setRevealItems(result.items);
      return;
    }
    const payWith = fateTokens >= ASPECT_PULL_FATE_COST * times ? 'fate_token' : 'ticket';
    const result = pullSoulAspects(player, times, payWith);
    if (!result.ok) {
      pushNotice(result.message);
      return;
    }
    setPlayer(result.state);
    setLastAspectItems(result.items);
    pushNotice(result.message);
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
                  ? '「核心本体」35 位深做角色零白板；「名宿法相」72 尊古圣英灵零养成随时附体并激活绝品羁绊；重复自动升星，满星转星尘/命缘币。'
                  : '「核心本体」35 位深做道友零白板，重复自动升星，满星转星尘/命缘币。破境择选【诸圣法相道】后将再启名宿法相池。'
              }
            />
          </div>
          <div className="partner-recruit-wallet">
            <span className="resource-with-label"><ResourceArt itemId="ticket" preset={preset} />{ticketName} <b>{tickets}</b></span>
            <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-xs">命缘币 <b>{fateTokens}</b></span>
            <span>{banner === 'aspect' ? `法相 ${ownedAspectCount}/${SOUL_ASPECT_REGISTRY.length}` : banner === 'core' ? `绝品3.5% · 保底${pityLeft}` : `绝品1% · 保底${pityLeft}`}</span>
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
            ['core', '核心本体', true],
            ['aspect', '名宿法相', canAspectBanner],
            ['classic', '经典全池', true],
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
          {tickets > 0 ? (
            <button
              type="button"
              onClick={() => convertToFate('ticket', 1)}
              className="ml-auto rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-800 hover:bg-amber-500/20 dark:text-amber-200"
            >
              1 {ticketName} → 100 命缘币
            </button>
          ) : null}
          {stardust >= 20 ? (
            <button
              type="button"
              onClick={() => convertToFate('stardust', 20)}
              className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-800 hover:bg-amber-500/20 dark:text-amber-200"
            >
              20 星尘 → 20 命缘币
            </button>
          ) : null}
        </div>

        <main className="partner-recruit-layout min-w-0" key={lastItems.length ? `result-${player.gachaPity}-${lastItems.map(item => item.templateId).join('-')}` : 'start'}>
          <aside className="partner-recruit-strategy min-w-0 w-full">
          <section className="recruit-challenge-panel !space-y-2">
            <header className="flex items-center justify-between gap-2 text-xs">
              <strong>挑战招募</strong>
              <span className="font-mono font-semibold text-amber-200">
                {recruitProgress(player)}/{RECRUIT_PROGRESS_PER_TICKET}
              </span>
            </header>
            <div role="progressbar" aria-label="挑战招募进度" aria-valuemin={0} aria-valuemax={RECRUIT_PROGRESS_PER_TICKET} aria-valuenow={recruitProgress(player)} className="recruit-challenge-bar"><span style={{ width: `${recruitProgress(player) / RECRUIT_PROGRESS_PER_TICKET * 100}%` }} /></div>
            <div className="recruit-growth-row flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <small className="text-stone-400">付体力胜场积累 · 满60点得1帖</small>
              <button type="button" onClick={onTrials} className="btn-subtle !min-h-0 shrink-0 px-2.5 py-1 text-[11px] !text-amber-200">
                去历练 →
              </button>
            </div>
          </section>
          <PartyReadinessStrip player={player} onOpen={onOpenCharacter} onFormation={onFormation} narrow />
          {teachPull && !revealing ? (
            <span className="rounded-md border border-teal-500/40 bg-teal-100/40 px-2 py-0.5 text-[11px] text-teal-800">
              教学必出良品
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
          ) : (
            <section className="partner-receipt-panel" aria-label="已有伙伴培养">
              <header><div><h3>已有伙伴</h3></div><small>{ownedPartners.length} 名</small></header>
              <div className="partner-owned-preview">{ownedPartners.map(template => {
                const summary = partnerOverview(player, template.id)!;
                return <button type="button" key={template.id} onClick={() => onOpenCharacter(template.id)}><strong>{template.name}<small>Lv{summary.progress.level} · {summary.skill.name}</small></strong><span>{summary.canStarUp ? '可升星' : summary.training.ready ? '可训练' : '配装'} →</span></button>;
              })}</div>
            </section>
          )}
          </div>
        </main>

        <footer className="partner-recruit-actions">
          {!revealing && ticketFocus ? (
            <button
              type="button"
              onClick={() => setRoutesOpen(true)}
              className="flex w-full items-center justify-between text-left text-[11px] text-muted-foreground"
            >
              <span className="min-w-0 truncate">下一张{ticketName} · {ticketFocus.headline}</span>
              <span className="shrink-0 text-primary">途径</span>
            </button>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={
                revealing ||
                (banner === 'classic' || teachPull
                  ? tickets < 1
                  : banner === 'core'
                    ? fateTokens < CORE_PULL_FATE_COST && tickets < 1
                    : fateTokens < ASPECT_PULL_FATE_COST && tickets < 1)
              }
              onClick={() => startPull(1)}
              className={cn(
                'rounded-lg border border-primary/40 bg-primary/15 py-2.5 text-sm font-medium text-primary hover:bg-primary/25 disabled:opacity-40',
                teachPull && 'border-teal-400/50',
              )}
            >
              {teachPull ? '教学寻访' : banner === 'aspect' ? '唤醒法相 ×1' : banner === 'core' ? '核心寻访 ×1' : '寻访 ×1'}
              <span className="mt-0.5 block text-[10px] font-normal opacity-80">
                {banner === 'classic' || teachPull
                  ? `${GACHA_TICKET_COST} ${ticketName}`
                  : banner === 'core'
                    ? `${CORE_PULL_FATE_COST} 命缘币 / 1 ${ticketName}`
                    : `${ASPECT_PULL_FATE_COST} 命缘币 / 1 ${ticketName}`}
              </span>
            </button>
            <button
              type="button"
              disabled={
                revealing ||
                (banner === 'classic' || teachPull
                  ? tickets < 10
                  : banner === 'core'
                    ? fateTokens < CORE_PULL_FATE_COST * 10 && tickets < 10
                    : fateTokens < ASPECT_PULL_FATE_COST * 10 && tickets < 10)
              }
              onClick={() => startPull(10)}
              className="rounded-lg border border-border/70 bg-card/60 py-2.5 text-sm font-medium hover:border-primary/35 disabled:opacity-40"
            >
              十连
              <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">
                {banner === 'classic' || teachPull
                  ? `${GACHA_TICKET_COST * 10} ${ticketName}`
                  : banner === 'core'
                    ? `${CORE_PULL_FATE_COST * 10} 命缘币 / 10 ${ticketName}`
                    : `${ASPECT_PULL_FATE_COST * 10} 命缘币 / 10 ${ticketName}`}
              </span>
            </button>
          </div>
        </footer>

        <TicketObtainRoutesModal player={player} open={routesOpen} onClose={() => setRoutesOpen(false)} />
        <GachaPoolPreviewModal player={player} open={poolOpen} onClose={() => setPoolOpen(false)} />
      </div>

      {revealing ? (
        <GachaSimpleReveal items={revealItems} deployHint={deployHint} onDone={finishReveal} />
      ) : null}
    </>
  );
}
