import {
  CAUSAL_CAUSES,
  CAUSAL_CAUSE_MAP,
  CAUSAL_EFFECTS,
  CAUSAL_EFFECT_MAP,
  CAUSAL_MODIFIERS,
  CAUSAL_MODIFIER_MAP,
  CORRUPTED_CAUSE_DEFS,
  CORRUPTED_MODIFIER_DEFS,
  DUMMY_TARGETS,
  TOPOLOGY_HAND_DEFS,
  buildCausalGraph,
  daoFoundationSummary,
  formatStat,
  normalizeCustomLaws,
  recordWitnessedResonances,
  removeCustomLawAtSlot,
  runDummySparring,
  setCustomLawAtSlot,
  unlockedLawSlotCount,
  type BattleState,
  type CausalCauseId,
  type CausalEffectId,
  type CausalModifierId,
  type DummySparringResult,
  type DummyTargetId,
  type PlayerState,
} from '@moyu/game-core';
import { useMemo, useRef, useState } from 'react';
import { playSfx } from '@/lib/sfx';
import { InfoTip } from '@/components/game/InfoTip';

type PickerState = {
  slot: number;
  part: 'cause' | 'effect' | 'modifier';
} | null;

export function CausalCircuitBoard({
  player,
  setPlayer,
  pushNotice,
  onOpenReplay,
  onOpenFormation,
}: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
  onOpenReplay?: (battle: BattleState, title: string) => void;
  onOpenFormation?: () => void;
}) {
  const [picker, setPicker] = useState<PickerState>(null);
  const [dummyId, setDummyId] = useState<DummyTargetId>('shield_wall');
  const [sparResult, setSparResult] = useState<DummySparringResult | null>(null);
  const [prevSparDmg, setPrevSparDmg] = useState<number | null>(null);
  const sparResultRef = useRef<HTMLDivElement | null>(null);

  const customLaws = useMemo(() => normalizeCustomLaws(player.customLaws), [player.customLaws]);
  const slotCap = useMemo(() => unlockedLawSlotCount(player), [player]);
  const graph = useMemo(() => buildCausalGraph(player), [player]);
  const foundation = useMemo(() => daoFoundationSummary(player), [player]);
  const unlockedCorruptedCauses = useMemo(
    () => CORRUPTED_CAUSE_DEFS.filter((c) => c.isUnlocked(player)),
    [player],
  );
  const unlockedCorruptedMods = useMemo(
    () => CORRUPTED_MODIFIER_DEFS.filter((m) => m.isUnlocked(player)),
    [player],
  );

  const applyPart = (
    slotIdx: number,
    patch: Partial<{ cause: CausalCauseId; effect: CausalEffectId; modifier: CausalModifierId }>,
  ) => {
    const existing = customLaws[slotIdx];
    const nextCause = patch.cause ?? existing?.cause ?? 'on_crit';
    const nextEffect = patch.effect ?? existing?.effect ?? 'heal_party';
    const nextMod = patch.modifier ?? existing?.modifier ?? 'none';
    const res = setCustomLawAtSlot(player, slotIdx, {
      cause: nextCause,
      effect: nextEffect,
      modifier: nextMod,
      enabled: true,
    });
    if (res.ok) {
      setPlayer(res.state);
      playSfx('click');
    } else {
      pushNotice(res.message);
    }
    setPicker(null);
  };

  const handleLoadStarter = () => {
    let next = setCustomLawAtSlot(player, 0, { cause: 'on_crit', effect: 'heal_party', modifier: 'none' }).state;
    next = setCustomLawAtSlot(next, 1, { cause: 'on_overheal', effect: 'apply_bleed', modifier: 'cross' }).state;
    setPlayer(next);
    playSfx('coin');
    pushNotice('已点亮启蒙回路【暴击→全队回血 ══▶ 溢疗→十字叠流血】，点任意符文可随手改写！');
  };

  const unmountedDemonPart = useMemo(() => {
    const usedCauses = new Set(customLaws.map((l) => l.cause));
    const usedMods = new Set(customLaws.map((l) => l.modifier));
    const unmountedCause = unlockedCorruptedCauses.find((c) => !usedCauses.has(c.id));
    if (unmountedCause) return { kind: 'cause' as const, id: unmountedCause.id, name: unmountedCause.name, blurb: unmountedCause.blurb };
    const unmountedMod = unlockedCorruptedMods.find((m) => !usedMods.has(m.id));
    if (unmountedMod) return { kind: 'modifier' as const, id: unmountedMod.id, name: unmountedMod.name, blurb: unmountedMod.blurb };
    return null;
  }, [customLaws, unlockedCorruptedCauses, unlockedCorruptedMods]);

  const handleSparWithState = (targetPlayer: PlayerState, targetId: DummyTargetId = dummyId) => {
    setDummyId(targetId);
    if (sparResult && sparResult.dummy.id === targetId) {
      setPrevSparDmg(sparResult.telemetry.totalDamage);
    } else {
      setPrevSparDmg(null);
    }
    const res = runDummySparring(targetPlayer, targetId);
    setSparResult(res);
    requestAnimationFrame(() => {
      sparResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    const witnessed = recordWitnessedResonances(targetPlayer, res.battle);
    if (witnessed.newlyDiscovered.length > 0) {
      setPlayer(witnessed.state);
      pushNotice(`✦ 演武实证收录《道藏》共鸣 ×${witnessed.newlyDiscovered.length}！`);
    }
    playSfx(res.telemetry.won ? 'win' : 'crit');
  };

  const handleSpar = (targetId: DummyTargetId = dummyId) => {
    handleSparWithState(player, targetId);
  };

  const handleQuickMountDemonPart = () => {
    if (!unmountedDemonPart) return;
    const targetSlot = customLaws.length < slotCap ? customLaws.length : 0;
    const existing = customLaws[targetSlot];
    const nextSpec =
      unmountedDemonPart.kind === 'cause'
        ? {
            cause: unmountedDemonPart.id as CausalCauseId,
            effect: existing?.effect ?? ('strike_spirit' as CausalEffectId),
            modifier: existing?.modifier ?? ('none' as CausalModifierId),
            enabled: true,
          }
        : {
            cause: existing?.cause ?? ('on_crit' as CausalCauseId),
            effect: existing?.effect ?? ('strike_spirit' as CausalEffectId),
            modifier: unmountedDemonPart.id as CausalModifierId,
            enabled: true,
          };
    const res = setCustomLawAtSlot(player, targetSlot, nextSpec);
    if (res.ok) {
      setPlayer(res.state);
      pushNotice(`✦ 已将魔化破格零件【${unmountedDemonPart.name}】一键装入第 ${targetSlot + 1} 号管道并即刻演武验刀！`);
      handleSparWithState(res.state, dummyId);
      document.getElementById('codex-sparring-bench')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      pushNotice(res.message);
    }
  };

  // 找出每个法阵槽向外连出的因果边（用于在两条管道之间绘制流光接力桥）
  const edgesByFrom = useMemo(() => {
    const map = new Map<string, typeof graph.edges>();
    for (const e of graph.edges) {
      const list = map.get(e.fromId) ?? [];
      list.push(e);
      map.set(e.fromId, list);
    }
    return map;
  }, [graph.edges]);

  const externalConnected = useMemo(
    () => graph.edges.filter((e) => !e.toId.startsWith('law:') || !e.fromId.startsWith('law:')),
    [graph.edges],
  );

  return (
    <div className="space-y-4">
      {/* ═══════════════════════════════════════════════════════════════════════════
       * 上半：可视化 SVG 发光符文电路（去外层套娃框，管道直接浮在画布上）
       * ═══════════════════════════════════════════════════════════════════════════ */}
      <section className="space-y-3">
        {unmountedDemonPart ? (
          <div className="reveal-up flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-rose-400/55 bg-gradient-to-r from-rose-950/65 via-[#1d1216]/90 to-amber-950/40 px-3.5 py-2.5 text-xs shadow-[0_0_20px_rgba(225,29,72,0.2)]">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-rose-500/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-200">
                  待装配魔化零件
                </span>
                <strong className="font-display text-sm text-amber-100">【{unmountedDemonPart.name}】</strong>
              </div>
              <p className="text-[11px] text-stone-300/90">{unmountedDemonPart.blurb}</p>
            </div>
            <button
              type="button"
              onClick={handleQuickMountDemonPart}
              className="btn-gilt shrink-0 px-3.5 py-1.5 text-xs font-semibold"
            >
              ✦ 一键装入管道并试剑 →
            </button>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-bold text-stone-100">因果法阵图</h3>
            <span className="font-mono text-[11px] text-stone-400">
              {customLaws.length}/{slotCap} 回路 · {graph.edges.length} 条接力
            </span>
            {foundation.maxChainDepth > 3 ? (
              <span className="meta-pill meta-pill--gold">天品 4段 125%</span>
            ) : foundation.hasOverclockSeal ? (
              <span className="meta-pill">1槽免衰减</span>
            ) : null}
            {graph.topologyHands.map((hid) => {
              const def = TOPOLOGY_HAND_DEFS[hid];
              return (
                <InfoTip
                  key={hid}
                  tone="amber"
                  label={<span className="font-medium">{def.name}</span>}
                  title={`隐藏拓扑共鸣 · ${def.name}（${def.tag}）`}
                  body={def.blurb}
                />
              );
            })}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                handleSpar(dummyId);
                document.getElementById('codex-sparring-bench')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              }}
              className="btn-jade btn-jade--gold px-2.5 py-1 text-[11px] lg:!hidden"
            >
              ✦ 试剑
            </button>
            {onOpenFormation ? (
              <button
                type="button"
                onClick={onOpenFormation}
                className="btn-jade px-3 py-1 text-[11px]"
              >
                ❖ 九宫阵盘
              </button>
            ) : null}
            {customLaws.length === 0 ? (
              <button
                type="button"
                data-guide-id="guide-codex-law"
                onClick={handleLoadStarter}
                className="btn-seal px-3 py-1 text-xs"
              >
                ✦ 载入启蒙双回路
              </button>
            ) : null}
          </div>
        </div>

        {/* 三条横向符文管道 + 管道间 SVG 能量桥 */}
        <div className="space-y-2.5">
          {Array.from({ length: 3 }, (_, idx) => {
            const locked = idx >= slotCap;
            const law = customLaws[idx];
            const causeDef = law ? CAUSAL_CAUSE_MAP.get(law.cause) : undefined;
            const effectDef = law ? CAUSAL_EFFECT_MAP.get(law.effect) : undefined;
            const modDef = law ? CAUSAL_MODIFIER_MAP.get(law.modifier) : undefined;
            const outEdges = edgesByFrom.get(`law:${idx}`) ?? [];
            const isLinkedOut = outEdges.length > 0;
            const isPickerHere = picker?.slot === idx;

            return (
              <div key={idx} className="space-y-1.5">
                <div
                  className={`relative rounded-xl border px-3.5 py-3 transition ${
                    locked
                      ? 'border-white/[0.05] bg-white/[0.015] opacity-45'
                      : law
                        ? isLinkedOut
                          ? 'border-white/[0.08] border-l-2 border-l-amber-300/80 bg-[#121c22]'
                          : 'border-white/[0.08] border-l-2 border-l-white/20 bg-[#11191f]'
                        : 'border-dashed border-white/15 bg-black/15'
                  }`}
                >
                  {locked ? (
                    <div className="flex items-center justify-between text-xs text-stone-400">
                      <span className="font-mono">回路 0{idx + 1} · 未解锁</span>
                      <span>破劫 1 重或胜 3 场开放</span>
                    </div>
                  ) : !law ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-stone-400">阵眼 0{idx + 1} · 未启灵脉</span>
                      <button
                        type="button"
                        onClick={() =>
                          applyPart(
                            idx,
                            unmountedDemonPart
                              ? unmountedDemonPart.kind === 'cause'
                                ? {
                                    cause: unmountedDemonPart.id as CausalCauseId,
                                    effect: 'strike_spirit',
                                    modifier: 'none',
                                  }
                                : {
                                    cause: 'on_crit',
                                    effect: 'strike_spirit',
                                    modifier: unmountedDemonPart.id as CausalModifierId,
                                  }
                              : { cause: 'on_crit', effect: 'strike_spirit', modifier: 'none' },
                          )
                        }
                        className="btn-jade px-3 py-1 text-xs"
                      >
                        {unmountedDemonPart ? `+ 铭刻法阵（预装${unmountedDemonPart.name}）` : '+ 铭刻新因果阵'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {/* 管道编号印记 */}
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/12 bg-white/[0.04] font-mono text-[11px] font-semibold text-stone-300">
                        {idx + 1}
                      </span>

                      {/* 符文节点 ①：【因】（统一玄墨暖金可点选择器，去蓝/黄/红三色杂音） */}
                      <button
                        type="button"
                        onClick={() =>
                          setPicker(isPickerHere && picker?.part === 'cause' ? null : { slot: idx, part: 'cause' })
                        }
                        className={`btn-jade px-2.5 py-1.5 text-xs ${
                          isPickerHere && picker?.part === 'cause' ? 'btn-jade--gold !border-amber-300/80' : ''
                        }`}
                      >
                        <span className="text-[10px] text-amber-300/75">因</span>
                        <strong className="font-display text-sm text-stone-100">{causeDef?.name}</strong>
                        <span className="text-[10px] text-stone-400">▾</span>
                      </button>

                      {/* 统一柔和暖金箭头 SVG */}
                      <svg viewBox="0 0 28 14" className="h-3.5 w-7 shrink-0" aria-hidden="true">
                        <line x1="2" y1="7" x2="20" y2="7" stroke="rgba(226,188,118,0.55)" strokeWidth="1.5" strokeDasharray="3 2" />
                        <polygon points="19,3.5 26,7 19,10.5" fill="rgba(226,188,118,0.8)" />
                      </svg>

                      {/* 符文节点 ②：【果】 */}
                      <button
                        type="button"
                        onClick={() =>
                          setPicker(isPickerHere && picker?.part === 'effect' ? null : { slot: idx, part: 'effect' })
                        }
                        className={`btn-jade px-2.5 py-1.5 text-xs ${
                          isPickerHere && picker?.part === 'effect' ? 'btn-jade--gold !border-amber-300/80' : ''
                        }`}
                      >
                        <span className="text-[10px] text-amber-300/75">果</span>
                        <strong className="font-display text-sm text-stone-100">{effectDef?.name}</strong>
                        <span className="text-[10px] text-stone-400">▾</span>
                      </button>

                      {/* 统一柔和暖金箭头 SVG */}
                      <svg viewBox="0 0 22 14" className="h-3.5 w-5 shrink-0" aria-hidden="true">
                        <line x1="2" y1="7" x2="15" y2="7" stroke="rgba(226,188,118,0.45)" strokeWidth="1.4" />
                        <polygon points="14,4 20,7 14,10" fill="rgba(226,188,118,0.7)" />
                      </svg>

                      {/* 符文节点 ③：【律】 */}
                      <button
                        type="button"
                        onClick={() =>
                          setPicker(isPickerHere && picker?.part === 'modifier' ? null : { slot: idx, part: 'modifier' })
                        }
                        className={`btn-jade px-2.5 py-1.5 text-xs ${
                          isPickerHere && picker?.part === 'modifier' ? 'btn-jade--gold !border-amber-300/80' : ''
                        }`}
                      >
                        <span className="text-[10px] text-amber-300/75">律</span>
                        <strong className="font-display text-sm text-stone-100">{modDef?.name}</strong>
                        <span className="text-[10px] text-stone-400">▾</span>
                      </button>

                      {/* 产出信号芯片（静态不可点，统一 .meta-pill 绝不冒充按钮） + 拆除 */}
                      <div className="ml-auto flex flex-wrap items-center gap-1.5">
                        {(effectDef?.emits ?? []).slice(0, 2).map((ev) => (
                          <span
                            key={ev}
                            className={outEdges.some((e) => e.viaEvent === ev) ? 'meta-pill meta-pill--gold' : 'meta-pill'}
                          >
                            {outEdges.some((e) => e.viaEvent === ev) ? '接通 · ' : '产 · '}
                            {CAUSAL_CAUSE_MAP.get(ev)?.eventLabel ?? ev}
                          </span>
                        ))}
                        <button
                          type="button"
                          title="拆除该管道"
                          onClick={() => {
                            const res = removeCustomLawAtSlot(player, idx);
                            if (res.ok) setPlayer(res.state);
                            setPicker(null);
                          }}
                          className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-stone-500 transition hover:bg-white/8 hover:text-stone-200"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 原地弹出的轻量零件选择抽屉（统一暖金高亮 + 明确可点边界） */}
                  {isPickerHere && picker ? (
                    <div className="mt-3 border-t border-white/10 pt-3">
                      <div className="mb-2 flex items-center justify-between text-[11px]">
                        <span className="font-medium text-amber-200">
                          {picker.part === 'cause'
                            ? '替换【因 · 触发条件】'
                            : picker.part === 'effect'
                              ? '替换【果 · 执行动作】（带「产→」可串联下一回路）'
                              : '替换【律 · 形态改写】'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPicker(null)}
                          className="btn-subtle px-2 py-0.5 text-[10px]"
                        >
                          收起 ×
                        </button>
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-3">
                        {picker.part === 'cause'
                          ? [...CAUSAL_CAUSES, ...unlockedCorruptedCauses].map((c) => {
                              const unlocked = c.isUnlocked(player);
                              const active = law?.cause === c.id;
                              const isCorrupted = c.id === 'on_enemy_surge';
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  disabled={!unlocked}
                                  onClick={() => applyPart(idx, { cause: c.id })}
                                  className={`rounded-lg px-2.5 py-2 text-left text-xs transition ${
                                    active
                                      ? 'border border-amber-300/80 bg-amber-500/15 text-amber-100'
                                      : unlocked
                                        ? 'clickable-card text-stone-200'
                                        : 'border border-white/5 bg-black/20 text-stone-500 opacity-45'
                                  }`}
                                >
                                  <div className="font-semibold">
                                    {isCorrupted ? `${c.name} · 魔化` : c.name}
                                  </div>
                                  <div className="mt-0.5 text-[10px] text-stone-400">
                                    {unlocked ? c.blurb : c.unlockHint}
                                  </div>
                                </button>
                              );
                            })
                          : picker.part === 'effect'
                            ? CAUSAL_EFFECTS.map((e) => {
                                const unlocked = e.isUnlocked(player);
                                const active = law?.effect === e.id;
                                const emitText = e.emits[0] ? CAUSAL_CAUSE_MAP.get(e.emits[0])?.eventLabel : null;
                                return (
                                  <button
                                    key={e.id}
                                    type="button"
                                    disabled={!unlocked}
                                    onClick={() => applyPart(idx, { effect: e.id })}
                                    className={`rounded-lg px-2.5 py-2 text-left text-xs transition ${
                                      active
                                        ? 'border border-amber-300/80 bg-amber-500/15 text-amber-100'
                                        : unlocked
                                          ? 'clickable-card text-stone-200'
                                          : 'border border-white/5 bg-black/20 text-stone-500 opacity-45'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1 font-semibold">
                                      <span>{e.name}</span>
                                      {unlocked && emitText ? (
                                        <span className="meta-pill meta-pill--gold text-[9px]">
                                          产→{emitText}
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="mt-0.5 text-[10px] text-stone-400">
                                      {unlocked ? e.blurb : e.unlockHint}
                                    </div>
                                  </button>
                                );
                              })
                            : [...CAUSAL_MODIFIERS, ...unlockedCorruptedMods].map((m) => {
                                const unlocked = m.isUnlocked(player);
                                const active = law?.modifier === m.id;
                                const isCorrupted = m.id === 'corrupted_shatter' || m.id === 'reverse_cause';
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    disabled={!unlocked}
                                    onClick={() => applyPart(idx, { modifier: m.id })}
                                    className={`rounded-lg px-2.5 py-2 text-left text-xs transition ${
                                      active
                                        ? 'border border-amber-300/80 bg-amber-500/15 text-amber-100'
                                        : unlocked
                                          ? 'clickable-card text-stone-200'
                                          : 'border border-white/5 bg-black/20 text-stone-500 opacity-45'
                                    }`}
                                  >
                                    <div className="font-semibold">
                                      {isCorrupted ? `${m.name} · 魔化` : m.name}
                                    </div>
                                    <div className="mt-0.5 text-[10px] text-stone-400">
                                      {unlocked ? m.blurb : m.unlockHint}
                                    </div>
                                  </button>
                                );
                              })}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* 如果本管道与下一条管道直接接通，统一柔和暖金流光连接桥 */}
                {outEdges.some((e) => e.toId === `law:${idx + 1}`) ? (
                  <div className="flex items-center justify-center gap-2 py-0.5 text-[11px] text-amber-200/85">
                    <svg viewBox="0 0 24 20" className="h-4 w-5" aria-hidden="true">
                      <line x1="12" y1="0" x2="12" y2="14" stroke="rgba(226,188,118,0.65)" strokeWidth="1.8" strokeDasharray="3 2" />
                      <polygon points="7,12 12,19 17,12" fill="rgba(226,188,118,0.85)" />
                    </svg>
                    <span className="meta-pill meta-pill--gold font-mono text-[10px]">
                      接力 · 产出【{outEdges.find((e) => e.toId === `law:${idx + 1}`)?.viaLabel}】→ 触发回路 {idx + 2}
                    </span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* 跨系统连线摘要（法阵 ↔ 装备器纹 / 万物赋予 / 名宿法相） */}
        {externalConnected.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2.5 text-[11px]">
            <span className="text-muted-foreground">跨系统咬合：</span>
            {externalConnected.slice(0, 4).map((e, i) => (
              <span key={`${e.fromId}-${e.toId}-${i}`} className="meta-pill">
                {e.fromLabel.split(' ')[0]} ──{e.viaLabel}──▶ {e.toLabel}
              </span>
            ))}
          </div>
        ) : null}
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════════
       * 下半：带真实血条/护盾条的可视化试剑木桩 + 一键实况战盘回放
       * ═══════════════════════════════════════════════════════════════════════════ */}
      <section id="codex-sparring-bench" className="xuan-scroll-panel scroll-mt-3 rounded-xl p-4 pb-24 space-y-3 sm:pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <strong className="font-display text-base text-amber-100">✦ 演武试剑木桩</strong>
            <InfoTip
              iconOnly
              title="演武试剑木桩"
              body="0 体力瞬测当前阵容与因果法阵：点击任意木桩 1 秒看血条击破进度、因果伤害占比与各法阵触发次数，支持九宫实况回放。"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {DUMMY_TARGETS.map((d) => (
              <button
                key={d.id}
                type="button"
                aria-pressed={dummyId === d.id}
                onClick={() => handleSpar(d.id)}
                className="btn-tablet px-2.5 py-1 text-[11px]"
              >
                {d.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleSpar(dummyId)}
              className="btn-seal px-4 py-1 text-xs"
            >
              立刻演武 →
            </button>
          </div>
        </div>

        {sparResult ? (
          <div ref={sparResultRef} className="space-y-3 border-t border-white/10 pt-3 text-xs">
            {/* 木桩靶位真实血条/护盾残余可视化 */}
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {sparResult.battle.enemy.units.map((foe) => {
                const hpPct = foe.maxHp > 0 ? Math.max(0, Math.round((foe.hp / foe.maxHp) * 100)) : 0;
                const shieldPct = foe.maxHp > 0 ? Math.min(100, Math.round((foe.shield / foe.maxHp) * 100)) : 0;
                return (
                  <div
                    key={foe.uid}
                    className={`rounded-lg border px-2.5 py-2 ${
                      foe.dead
                        ? 'border-white/[0.06] bg-white/[0.02] opacity-70'
                        : 'border-white/10 bg-black/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <strong className="truncate text-stone-200">{foe.name}</strong>
                      <span className={foe.dead ? 'font-mono text-amber-300' : 'font-mono text-stone-300'}>
                        {foe.dead ? '击破' : `${hpPct}%`}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all ${foe.dead ? 'bg-amber-300/30' : 'bg-amber-300/80'}`}
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                    {shieldPct > 0 ? (
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/8">
                        <div className="h-full rounded-full bg-stone-300/70" style={{ width: `${shieldPct}%` }} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* 核心遥测条 + 回放实况按钮 */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-black/25 px-3 py-2">
              <div className="flex flex-wrap items-center gap-4 font-mono text-stone-400">
                <span>
                  总伤 <b className="text-base text-amber-200">{formatStat(sparResult.telemetry.totalDamage)}</b>
                  {prevSparDmg != null && prevSparDmg > 0 ? (
                    <span className="ml-1 text-[11px] text-stone-300">
                      {sparResult.telemetry.totalDamage >= prevSparDmg ? '↑' : '↓'}
                      {Math.abs(Math.round(((sparResult.telemetry.totalDamage - prevSparDmg) / prevSparDmg) * 100))}%
                    </span>
                  ) : null}
                </span>
                <span>
                  因果占比 <b className="text-stone-100">{sparResult.telemetry.ruleDamageSharePct}%</b>
                </span>
                <span>
                  最高 <b className="text-stone-100">{sparResult.telemetry.maxChainDepth} 段</b>（{sparResult.telemetry.chainEvents} 次）
                </span>
                <span className="text-stone-300">
                  {sparResult.telemetry.won ? `胜 · ${sparResult.telemetry.turns}回合` : `${sparResult.telemetry.turns}回合测伤`}
                </span>
              </div>
              {onOpenReplay ? (
                <button
                  type="button"
                  onClick={() => onOpenReplay(sparResult.battle, `试剑演武 · ${sparResult.dummy.name}`)}
                  className="btn-jade px-3.5 py-1 text-xs"
                >
                  ▶ 回放九宫实况
                </button>
              ) : null}
            </div>

            {sparResult.telemetry.ruleTriggers.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {sparResult.telemetry.ruleTriggers.slice(0, 6).map((tr) => (
                  <span key={tr.name} className="meta-pill">
                    {tr.name} ×{tr.count}
                    {tr.totalAmount > 0
                      ? tr.unitKind === 'qi'
                        ? ` (${Math.round(tr.totalAmount)}气)`
                        : ` (${formatStat(tr.totalAmount)})`
                      : ''}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
