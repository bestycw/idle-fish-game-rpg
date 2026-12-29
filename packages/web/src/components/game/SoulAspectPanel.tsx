import {
  ASPECT_UPGRADE_COST,
  DESTINY_DUOS,
  DESTINY_DUOS_PLUGIN,
  SOUL_ASPECT_RANK_LABELS,
  getItemCount,
  getLegendTagDef,
  getMountedSoulAspect,
  getSignatureAspectOverdrive,
  getSoulAspectDef,
  isCoreBodyId,
  isPluginInstalled,
  mountSoulAspect,
  normalizeSoulAspects,
  reclaimExpandBodiesToAspects,
  resolveActiveLegendTags,
  unmountSoulAspect,
  upgradeSoulAspect,
  type LegendTagId,
  type PlayerState,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { rarityNameTone } from '@/lib/tones';
import { playSfx } from '@/lib/sfx';
import { InfoTip } from '@/components/game/InfoTip';

function tagLabel(id: string): string {
  return getLegendTagDef(id as LegendTagId)?.label ?? id;
}

function findDestinyDuo(bodyId: string, aspectId: string) {
  if (!isPluginInstalled(DESTINY_DUOS_PLUGIN.id)) return null;
  return DESTINY_DUOS.find((d) => d.bodyId === bodyId && d.aspectId === aspectId) ?? null;
}

function previewBondGain(
  player: PlayerState,
  templateId: string,
  candidateAspectId: string,
): string | null {
  const deployed = Object.keys(player.formation ?? {});
  if (!deployed.includes(templateId)) return null;
  const normalized = normalizeSoulAspects(player);
  const currentTags: string[] = [];
  for (const tid of deployed) {
    const aid = normalized.mounted[tid];
    if (!aid) continue;
    const def = getSoulAspectDef(aid);
    if (def) currentTags.push(...def.legendTags);
  }
  const before = resolveActiveLegendTags(deployed, currentTags);
  const beforeMap = new Map(before.map((b) => [b.def.id, b.count]));

  const nextMounted = { ...normalized.mounted };
  for (const [k, v] of Object.entries(nextMounted)) {
    if (v === candidateAspectId && k !== templateId) delete nextMounted[k];
  }
  nextMounted[templateId] = candidateAspectId;
  const nextTags: string[] = [];
  for (const tid of deployed) {
    const aid = nextMounted[tid];
    if (!aid) continue;
    const def = getSoulAspectDef(aid);
    if (def) nextTags.push(...def.legendTags);
  }
  const after = resolveActiveLegendTags(deployed, nextTags);
  const upgraded = after.find((b) => (beforeMap.get(b.def.id) ?? 0) < b.count);
  if (!upgraded) return null;
  return `激活 ${upgraded.def.label}×${upgraded.count}·${upgraded.tier.log}`;
}

export function SoulAspectPanel({
  player,
  templateId,
  setPlayer,
  onNotice,
  onGoGacha,
}: {
  player: PlayerState;
  templateId: string;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onNotice: (msg: string) => void;
  onGoGacha?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const normalized = useMemo(() => normalizeSoulAspects(player), [player]);
  const mounted = getMountedSoulAspect({ ...player, soulAspects: normalized }, templateId);
  const ownedIds = Object.keys(normalized.owned);
  const fateTokens = getItemCount(player, 'fate_token');

  const reclaimableCount = useMemo(
    () =>
      Object.entries(player.roster ?? {}).filter(
        ([tid, prog]) =>
          prog?.owned &&
          !isCoreBodyId(tid) &&
          ((prog.level ?? 1) > 1 || (prog.star ?? 0) > 0 || (prog.cultivationNodes ?? 0) > 0),
      ).length,
    [player.roster],
  );

  const sortedOwnedIds = useMemo(() => {
    return [...ownedIds].sort((a, b) => {
      const duoA = findDestinyDuo(templateId, a) ? 1 : 0;
      const duoB = findDestinyDuo(templateId, b) ? 1 : 0;
      if (duoA !== duoB) return duoB - duoA;
      const sigA = getSignatureAspectOverdrive(a) ? 1 : 0;
      const sigB = getSignatureAspectOverdrive(b) ? 1 : 0;
      return sigB - sigA;
    });
  }, [ownedIds, templateId]);

  const handleMount = (aspectId: string) => {
    const res = mountSoulAspect(player, templateId, aspectId);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('unlock');
    }
    onNotice(res.message);
  };

  const handleUnmount = () => {
    const res = unmountSoulAspect(player, templateId);
    if (res.ok) setPlayer(res.state);
    onNotice(res.message);
  };

  const handleUpgrade = (aspectId: string, pay: 'shards' | 'fate_token') => {
    const res = upgradeSoulAspect(player, aspectId, pay);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('unlock');
    }
    onNotice(res.message);
  };

  const handleReclaim = () => {
    const res = reclaimExpandBodiesToAspects(player);
    if (res.ok) setPlayer(res.state);
    onNotice(res.message);
  };

  const mountedEntry = mounted ? normalized.owned[mounted.def.id] : undefined;
  const nextUpgradeCost =
    mounted && mounted.rank < 3 ? ASPECT_UPGRADE_COST[mounted.rank as 1 | 2] : null;
  const activeDuo = mounted ? findDestinyDuo(templateId, mounted.def.id) : null;
  const activeSig = mounted ? getSignatureAspectOverdrive(mounted.def.id) : null;

  return (
    <section className="stage-surface">
      <header className="stage-panel-heading">
        <div className="flex items-center gap-1.5">
          <strong>名宿法相神龛</strong>
          <InfoTip
            iconOnly
            title="名宿法相附体"
            body="法相零养成成本，随时可为任意道友附体或切换；附体后直接继承该名宿的阶位效果、本命绝学与绝品羁绊。"
          />
        </div>
        <span>已醒 {ownedIds.length} 尊</span>
      </header>

      {mounted ? (
        <div className={`gilded-altar rounded-xl p-3 space-y-2.5 text-xs ${activeDuo ? 'gilded-altar--crimson' : ''}`}>
          <div className="flex items-start gap-2.5">
            <span className="surname-seal surname-seal--dark h-10 w-10 shrink-0 text-lg" aria-hidden="true">
              {mounted.def.name.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <InfoTip
                  label={<strong className="truncate font-display text-sm text-amber-200">{mounted.def.name}</strong>}
                  title={`${mounted.def.name} · ${SOUL_ASPECT_RANK_LABELS[mounted.rank]}`}
                  body={mounted.def.rankCopy[mounted.rank - 1]}
                  meta={mounted.def.archetypeLabel}
                />
                <span className="shrink-0 rounded border border-amber-400/40 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-100">
                  {SOUL_ASPECT_RANK_LABELS[mounted.rank]}
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[10px] text-stone-300">
                <span>{mounted.def.archetypeLabel}</span>
                <span className="flex gap-1" aria-label="法相阶位">
                  {[1, 2, 3].map((r) => (
                    <span
                      key={r}
                      className={`h-1.5 w-1.5 rounded-full ${
                        mounted.rank >= r ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.8)]' : 'bg-white/20'
                      }`}
                    />
                  ))}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {activeSig ? (
              <InfoTip
                label={`★ 绝学 · ${activeSig.title}`}
                title={`本命绝学 · ${activeSig.title}`}
                tone="amber"
                body={activeSig.blurb}
              />
            ) : null}
            {activeDuo ? (
              <InfoTip
                label={`⚡ 宿命合击 · ${activeDuo.title}`}
                title={`宿命合击 · ${activeDuo.title}`}
                tone="rose"
                body={activeDuo.blurb}
              />
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1">
            {mounted.def.legendTags.map((tag) => (
              <span
                key={tag}
                className="rounded border border-amber-400/30 bg-black/30 px-1.5 py-0.5 text-[10px] text-amber-200"
              >
                {tagLabel(tag)}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
            {nextUpgradeCost ? (
              <>
                <button
                  type="button"
                  disabled={(mountedEntry?.shards ?? 0) < nextUpgradeCost.shards}
                  onClick={() => handleUpgrade(mounted.def.id, 'shards')}
                  className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-100 hover:bg-amber-500/25 disabled:opacity-35"
                >
                  残魂升阶 ({mountedEntry?.shards ?? 0}/{nextUpgradeCost.shards})
                </button>
                <button
                  type="button"
                  disabled={fateTokens < nextUpgradeCost.fateToken}
                  onClick={() => handleUpgrade(mounted.def.id, 'fate_token')}
                  className="rounded border border-amber-300/50 bg-amber-400/20 px-2 py-0.5 text-[10px] font-medium text-amber-100 hover:bg-amber-400/30 disabled:opacity-35"
                >
                  {nextUpgradeCost.fateToken} 命缘币升阶
                </button>
              </>
            ) : (
              <span className="text-[10px] font-medium text-emerald-300">✦ 证道满阶</span>
            )}
            <button
              type="button"
              onClick={handleUnmount}
              className="ml-auto rounded border border-white/20 bg-black/30 px-2 py-0.5 text-[10px] text-stone-300 hover:border-white/40 hover:text-white"
            >
              卸下
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-amber-400/30 bg-black/20 px-3 py-2.5 text-center text-xs text-muted-foreground">
          神龛尚虚 · 可零成本附体法相
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="rounded-md border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25"
        >
          {expanded ? '收起法相库' : ownedIds.length > 0 ? '切换 / 附体法相' : '查看法相库'}
        </button>
        {onGoGacha ? (
          <button
            type="button"
            onClick={onGoGacha}
            className="text-[11px] font-medium text-amber-300 underline hover:text-amber-100"
          >
            去唤醒新法相 →
          </button>
        ) : null}
      </div>

      {reclaimableCount > 0 ? (
        <div className="mt-2 rounded-md border border-amber-400/35 bg-amber-500/12 p-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-amber-100">检测到 {reclaimableCount} 位非核心扩展角色含历史培养投入</span>
            <button
              type="button"
              onClick={handleReclaim}
              className="shrink-0 rounded border border-amber-400/50 bg-amber-500/25 px-2 py-0.5 font-medium text-amber-100"
            >
              一键归元返还
            </button>
          </div>
        </div>
      ) : null}

      {expanded ? (
        <div className="mt-2.5 max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {sortedOwnedIds.length === 0 ? (
            <p className="stage-empty">暂无已唤醒的法相，可前往「寻访 → 名宿法相」唤醒。</p>
          ) : (
            sortedOwnedIds.map((aspectId) => {
              const def = getSoulAspectDef(aspectId);
              const entry = normalized.owned[aspectId];
              if (!def || !entry) return null;
              const isHere = mounted?.def.id === aspectId;
              const holderId = Object.entries(normalized.mounted).find(([, v]) => v === aspectId)?.[0];
              const bondGain = isHere ? null : previewBondGain(player, templateId, aspectId);
              const duoMatch = findDestinyDuo(templateId, aspectId);
              return (
                <div
                  key={aspectId}
                  className={`rounded-lg border p-2 text-[11px] ${
                    duoMatch
                      ? 'border-rose-400/55 bg-rose-500/15'
                      : 'border-border/80 bg-black/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <InfoTip
                      label={
                        <strong className={rarityNameTone(def.rarity)}>
                          {def.shortTitle} · {SOUL_ASPECT_RANK_LABELS[entry.rank]}
                        </strong>
                      }
                      title={`${def.name} · ${SOUL_ASPECT_RANK_LABELS[entry.rank]}`}
                      body={def.rankCopy[entry.rank - 1]}
                      meta={def.archetypeLabel}
                    />
                    <button
                      type="button"
                      disabled={isHere}
                      onClick={() => handleMount(aspectId)}
                      className="rounded border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-100 hover:bg-amber-500/25 disabled:opacity-45"
                    >
                      {isHere ? '已附体' : holderId ? '转附' : '附体'}
                    </button>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    {duoMatch ? (
                      <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-medium text-rose-50">
                        ⚡ 触发宿命合击·{duoMatch.title}
                      </span>
                    ) : null}
                    {def.legendTags.map((tag) => (
                      <span key={tag} className="rounded bg-black/35 px-1 py-0.5 text-[10px] text-stone-300">
                        {tagLabel(tag)}
                      </span>
                    ))}
                    {bondGain ? (
                      <span className="rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                        ✦ {bondGain}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : null}
    </section>
  );
}
