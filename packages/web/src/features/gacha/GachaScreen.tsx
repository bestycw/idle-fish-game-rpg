import {
  GACHA_TICKET_COST,
  GACHA_LEGENDARY_PITY,
  primaryFreeTicketFocus,
  pullGacha,
  resolveWorldPreset,
  shouldForceCh1TeachRare,
  tItem,
  type GachaPullItem,
  type PlayerState,
} from '@moyu/game-core';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { TicketObtainRoutesModal } from '@/components/game/TicketObtainRoutesModal';
import { GachaPoolPreviewModal } from './GachaPoolPreviewModal';
import { GachaSimpleReveal } from './GachaSimpleReveal';
import { GachaResultStrip } from './GachaRevealCeremony';

type GachaScreenProps = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onBack: () => void;
  pushNotice: (msg: string) => void;
};

function parseDeployHint(message: string): string | undefined {
  const m = message.match(/已自动上阵[^。]+/);
  return m?.[0];
}

export function GachaScreen({ player, setPlayer, onBack: _onBack, pushNotice }: GachaScreenProps) {
  void _onBack;
  const [revealItems, setRevealItems] = useState<GachaPullItem[]>([]);
  const [lastItems, setLastItems] = useState<GachaPullItem[]>([]);
  const [deployHint, setDeployHint] = useState<string | undefined>();
  const [routesOpen, setRoutesOpen] = useState(false);
  const [poolOpen, setPoolOpen] = useState(false);

  const preset = resolveWorldPreset(player);
  const ticketName = tItem('ticket', preset);
  const tickets = player.currencies?.ticket ?? 0;
  const teachPull = shouldForceCh1TeachRare(player);
  const revealing = revealItems.length > 0;
  const ticketFocus = primaryFreeTicketFocus(player, ticketName);
  const pityLeft = Math.max(0, GACHA_LEGENDARY_PITY - (player.gachaLegendaryPity ?? 0));

  const startPull = (times: number) => {
    if (revealing) return;
    const result = pullGacha(player, times);
    if (!result.ok) {
      pushNotice(result.message);
      return;
    }
    setDeployHint(parseDeployHint(result.message));
    setPlayer(result.state);
    setRevealItems(result.items);
  };

  const finishReveal = () => {
    setLastItems(revealItems);
    setRevealItems([]);
    setDeployHint(undefined);
  };

  return (
    <>
      <div className="mx-auto flex h-full min-h-0 w-full max-w-lg flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5">
          <div className="min-w-0">
            <h2 className="font-display text-lg leading-tight">寻访</h2>
            <p className="text-[11px] text-muted-foreground">
              {ticketName} {tickets} · 绝品 1% · 保底 {pityLeft}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPoolOpen(true)}
            className="shrink-0 rounded-md border border-border/70 px-2.5 py-1 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-primary"
          >
            卷宗
          </button>
        </header>

        <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-4 py-6">
          {teachPull && !revealing ? (
            <span className="rounded-md border border-teal-500/40 bg-teal-950/40 px-2 py-0.5 text-[11px] text-teal-200">
              教学必出良品
            </span>
          ) : null}
          {lastItems.length > 0 && !revealing ? (
            <div className="w-full">
              <p className="mb-2 text-center text-[11px] text-muted-foreground">上次收获</p>
              <GachaResultStrip items={lastItems} />
            </div>
          ) : (
            <p className="text-center text-sm text-muted-foreground">投卷招募伙伴入阵</p>
          )}
        </main>

        <footer className="shrink-0 space-y-2 border-t border-border/60 p-3 pb-1">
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
              disabled={revealing || tickets < 1}
              onClick={() => startPull(1)}
              className={cn(
                'rounded-lg border border-primary/40 bg-primary/15 py-2.5 text-sm font-medium text-primary hover:bg-primary/25 disabled:opacity-40',
                teachPull && 'border-teal-400/50',
              )}
            >
              {teachPull ? '教学寻访' : '寻访 ×1'}
              <span className="mt-0.5 block text-[10px] font-normal opacity-80">
                {GACHA_TICKET_COST} {ticketName}
              </span>
            </button>
            <button
              type="button"
              disabled={revealing || tickets < 10}
              onClick={() => startPull(10)}
              className="rounded-lg border border-border/70 bg-card/60 py-2.5 text-sm font-medium hover:border-primary/35 disabled:opacity-40"
            >
              十连
              <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">
                {GACHA_TICKET_COST * 10} {ticketName}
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
