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
  normalizeCustomLaws,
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
import { useMemo, useState } from 'react';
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

  const handleSpar = (targetId: DummyTargetId = dummyId) => {
    setDummyId(targetId);
    if (sparResult && sparResult.dummy.id === targetId) {
      setPrevSparDmg(sparResult.telemetry.totalDamage);
    } else {
      setPrevSparDmg(null);
    }
    const res = runDummySparring(player, targetId);
    setSparResult(res);
    playSfx(res.telemetry.won ? 'win' : 'crit');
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-bold text-amber-100">因果符文电路</h3>
            <span className="font-mono text-[11px] text-amber-200/75">
              {customLaws.length}/{slotCap} 回路 · {graph.edges.length} 条流光接力
            </span>
            {foundation.maxChainDepth > 3 ? (
              <span className="rounded-full bg-amber-400/25 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-100 ring-1 ring-amber-300/50">
                ⚡ 天品 4段 125%
              </span>
            ) : foundation.hasOverclockSeal ? (
              <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-[10px] text-emerald-200">
                ✦ 1槽免衰减
              </span>
            ) : null}
            {graph.topologyHands.map((hid) => {
              const def = TOPOLOGY_HAND_DEFS[hid];
              return (
                <InfoTip
                  key={hid}
                  tone="amber"
                  label={<span className="font-semibold">☯ {def.name}</span>}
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
                  className={`relative rounded-xl px-3.5 py-3 transition ${
                    locked
                      ? 'bg-white/[0.02] opacity-50'
                      : law
                        ? isLinkedOut
                          ? 'border-l-2 border-l-emerald-400 bg-gradient-to-r from-emerald-950/35 via-[#12262b]/90 to-[#0e1f24]/70 shadow-[0_6px_22px_-12px_rgba(16,185,129,0.35)]'
                          : 'border-l-2 border-l-amber-400/75 bg-gradient-to-r from-amber-950/20 via-[#12252a]/85 to-[#0e1f24]/70'
                        : 'border border-dashed border-white/15 bg-black/15'
                  }`}
                >
                  {locked ? (
                    <div className="flex items-center justify-between text-xs text-stone-400">
                      <span className="font-mono">回路 0{idx + 1} · 未解锁</span>
                      <span>破劫 1 重或胜 3 场开放</span>
                    </div>
                  ) : !law ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-stone-400">回路 0{idx + 1} · 空置管道</span>
                      <button
                        type="button"
                        onClick={() => applyPart(idx, { cause: 'on_crit', effect: 'strike_spirit', modifier: 'none' })}
                        className="btn-jade btn-jade--gold px-3 py-1 text-xs"
                      >
                        + 接入新符文管道
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {/* 管道编号印记 */}
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-400/55 bg-amber-500/15 font-mono text-[11px] font-bold text-amber-200">
                        {idx + 1}
                      </span>

                      {/* 符文节点 ①：【因】 */}
                      <button
                        type="button"
                        onClick={() =>
                          setPicker(isPickerHere && picker?.part === 'cause' ? null : { slot: idx, part: 'cause' })
                        }
                        className={`group inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition ${
                          isPickerHere && picker?.part === 'cause'
                            ? 'border-sky-300 bg-sky-500/30 text-white'
                            : 'border-sky-400/55 bg-sky-500/15 text-sky-100 hover:bg-sky-500/25'
                        }`}
                      >
                        <span className="text-[10px] text-sky-300/90">因</span>
                        <strong className="font-display text-sm">{causeDef?.name}</strong>
                        <span className="text-[10px] opacity-65">▾</span>
                      </button>

                      {/* 能量流光箭头 SVG */}
                      <svg viewBox="0 0 34 14" className="h-3.5 w-8 shrink-0" aria-hidden="true">
                        <line x1="2" y1="7" x2="26" y2="7" stroke="#f59e0b" strokeWidth="1.8" strokeDasharray="3 2" />
                        <polygon points="25,3 33,7 25,11" fill="#fbbf24" />
                      </svg>

                      {/* 符文节点 ②：【果】 */}
                      <button
                        type="button"
                        onClick={() =>
                          setPicker(isPickerHere && picker?.part === 'effect' ? null : { slot: idx, part: 'effect' })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition ${
                          isPickerHere && picker?.part === 'effect'
                            ? 'border-amber-300 bg-amber-500/35 text-white'
                            : 'border-amber-400/60 bg-amber-500/18 text-amber-100 hover:bg-amber-500/28'
                        }`}
                      >
                        <span className="text-[10px] text-amber-300/90">果</span>
                        <strong className="font-display text-sm">{effectDef?.name}</strong>
                        <span className="text-[10px] opacity-65">▾</span>
                      </button>

                      {/* 能量流光箭头 SVG */}
                      <svg viewBox="0 0 24 14" className="h-3.5 w-6 shrink-0" aria-hidden="true">
                        <line x1="2" y1="7" x2="18" y2="7" stroke="#fb7185" strokeWidth="1.5" />
                        <polygon points="16,4 22,7 16,10" fill="#fb7185" />
                      </svg>

                      {/* 符文节点 ③：【律】 */}
                      <button
                        type="button"
                        onClick={() =>
                          setPicker(isPickerHere && picker?.part === 'modifier' ? null : { slot: idx, part: 'modifier' })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition ${
                          isPickerHere && picker?.part === 'modifier'
                            ? 'border-rose-300 bg-rose-500/30 text-white'
                            : 'border-rose-400/45 bg-rose-500/14 text-rose-100 hover:bg-rose-500/24'
                        }`}
                      >
                        <span className="text-[10px] text-rose-300/90">律</span>
                        <strong className="font-display text-sm">{modDef?.name}</strong>
                        <span className="text-[10px] opacity-65">▾</span>
                      </button>

                      {/* 产出信号芯片 + 拆除 */}
                      <div className="ml-auto flex flex-wrap items-center gap-1.5">
                        {(effectDef?.emits ?? []).slice(0, 2).map((ev) => (
                          <span
                            key={ev}
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                              outEdges.some((e) => e.viaEvent === ev)
                                ? 'border-emerald-400/65 bg-emerald-500/20 text-emerald-200'
                                : 'border-white/12 bg-black/30 text-stone-400'
                            }`}
                          >
                            {outEdges.some((e) => e.viaEvent === ev) ? '⚡ 已接通·' : '产·'}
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
                          className="rounded px-1.5 py-0.5 text-[11px] text-stone-400 hover:bg-white/8 hover:text-rose-300"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 原地弹出的轻量零件选择抽屉（只显示当前点选的那 1 类零件） */}
                  {isPickerHere && picker ? (
                    <div className="mt-3 border-t border-white/10 pt-3">
                      <div className="mb-2 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-amber-200">
                          {picker.part === 'cause'
                            ? '替换【因 · 触发条件】'
                            : picker.part === 'effect'
                              ? '替换【果 · 执行动作】（带「产→」的动作可串联下一条管道）'
                              : '替换【律 · 形态改写】'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPicker(null)}
                          className="text-stone-400 hover:text-stone-200"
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
                                  className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                                    active
                                      ? 'border-sky-400 bg-sky-500/25 text-white'
                                      : isCorrupted
                                        ? 'border-rose-400/60 bg-rose-950/35 text-rose-100 hover:border-rose-300'
                                        : unlocked
                                          ? 'border-white/10 bg-black/35 text-stone-200 hover:border-sky-400/50'
                                          : 'border-white/5 bg-black/15 text-stone-500 opacity-50'
                                  }`}
                                >
                                  <div className="font-semibold">
                                    {isCorrupted ? `🔥 ${c.name}（魔化）` : c.name}
                                  </div>
                                  <div className="mt-0.5 text-[10px] opacity-80">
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
                                    className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                                      active
                                        ? 'border-amber-400 bg-amber-500/25 text-white'
                                        : unlocked
                                          ? 'border-white/10 bg-black/35 text-stone-200 hover:border-amber-400/50'
                                          : 'border-white/5 bg-black/15 text-stone-500 opacity-50'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1 font-semibold">
                                      <span>{e.name}</span>
                                      {unlocked && emitText ? (
                                        <span className="rounded bg-emerald-500/18 px-1 text-[9px] text-emerald-200">
                                          产→{emitText}
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="mt-0.5 text-[10px] opacity-80">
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
                                    className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                                      active
                                        ? 'border-rose-400 bg-rose-500/25 text-white'
                                        : isCorrupted
                                          ? 'border-rose-400/60 bg-rose-950/35 text-rose-100 hover:border-rose-300'
                                          : unlocked
                                            ? 'border-white/10 bg-black/35 text-stone-200 hover:border-rose-400/50'
                                            : 'border-white/5 bg-black/15 text-stone-500 opacity-50'
                                    }`}
                                  >
                                    <div className="font-semibold">
                                      {isCorrupted ? `🔥 ${m.name}（魔化）` : m.name}
                                    </div>
                                    <div className="mt-0.5 text-[10px] opacity-80">
                                      {unlocked ? m.blurb : m.unlockHint}
                                    </div>
                                  </button>
                                );
                              })}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* 如果本管道与下一条管道直接接通，中间亮起 SVG 垂直流光连接器 */}
                {outEdges.some((e) => e.toId === `law:${idx + 1}`) ? (
                  <div className="flex items-center justify-center gap-2 py-0.5 text-[11px] text-emerald-300">
                    <svg viewBox="0 0 24 20" className="h-4 w-5" aria-hidden="true">
                      <line x1="12" y1="0" x2="12" y2="14" stroke="#34d399" strokeWidth="2" strokeDasharray="3 2" />
                      <polygon points="7,12 12,19 17,12" fill="#34d399" />
                    </svg>
                    <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px]">
                      ⚡ 流光接力 · 产出【
                      {outEdges.find((e) => e.toId === `law:${idx + 1}`)?.viaLabel}】自动引爆回路 {idx + 2}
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
              <span
                key={`${e.fromId}-${e.toId}-${i}`}
                className="rounded-md border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-emerald-200"
              >
                {e.fromLabel.split(' ')[0]} ──{e.viaLabel}──▶ {e.toLabel}
              </span>
            ))}
          </div>
        ) : null}
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════════
       * 下半：带真实血条/护盾条的可视化试剑木桩 + 一键实况战盘回放
       * ═══════════════════════════════════════════════════════════════════════════ */}
      <section id="codex-sparring-bench" className="xuan-scroll-panel scroll-mt-3 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <strong className="font-display text-base text-amber-100">⚡ 演武试剑木桩</strong>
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
          <div className="space-y-3 border-t border-white/10 pt-3 text-xs">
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
                        ? 'border-emerald-400/40 bg-emerald-950/30'
                        : 'border-white/12 bg-black/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <strong className="truncate text-stone-100">{foe.name}</strong>
                      <span className={foe.dead ? 'font-bold text-emerald-300' : 'font-mono text-amber-200'}>
                        {foe.dead ? '击破' : `${hpPct}%`}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full transition-all ${foe.dead ? 'bg-emerald-400/40' : 'bg-rose-400'}`}
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                    {shieldPct > 0 ? (
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/8">
                        <div className="h-full rounded-full bg-sky-400" style={{ width: `${shieldPct}%` }} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* 核心遥测条 + 回放实况按钮 */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/25 px-3 py-2">
              <div className="flex flex-wrap items-center gap-4 font-mono">
                <span>
                  总伤 <b className="text-base text-amber-200">{sparResult.telemetry.totalDamage.toLocaleString()}</b>
                  {prevSparDmg != null && prevSparDmg > 0 ? (
                    <span
                      className={`ml-1 text-[11px] ${
                        sparResult.telemetry.totalDamage >= prevSparDmg ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {sparResult.telemetry.totalDamage >= prevSparDmg ? '↑' : '↓'}
                      {Math.abs(Math.round(((sparResult.telemetry.totalDamage - prevSparDmg) / prevSparDmg) * 100))}%
                    </span>
                  ) : null}
                </span>
                <span>
                  因果占比 <b className="text-emerald-300">{sparResult.telemetry.ruleDamageSharePct}%</b>
                </span>
                <span>
                  最高 <b className="text-sky-300">{sparResult.telemetry.maxChainDepth} 段</b>（{sparResult.telemetry.chainEvents} 次）
                </span>
                <span className="text-stone-300">
                  {sparResult.telemetry.won ? `胜 · ${sparResult.telemetry.turns}回合` : `${sparResult.telemetry.turns}回合测伤`}
                </span>
              </div>
              {onOpenReplay ? (
                <button
                  type="button"
                  onClick={() => onOpenReplay(sparResult.battle, `试剑演武 · ${sparResult.dummy.name}`)}
                  className="btn-jade btn-jade--gold px-3.5 py-1 text-xs"
                >
                  ▶ 回放九宫实况
                </button>
              ) : null}
            </div>

            {sparResult.telemetry.ruleTriggers.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {sparResult.telemetry.ruleTriggers.slice(0, 6).map((tr) => (
                  <span
                    key={tr.name}
                    className="rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] text-emerald-200"
                  >
                    {tr.name} ×{tr.count}
                    {tr.totalAmount > 0 ? ` (${tr.totalAmount})` : ''}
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
