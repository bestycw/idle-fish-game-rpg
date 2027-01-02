import {
  ARTIFACT_AFFINITIES,
  HEAVENLY_TREASURES,
  HEAVENLY_TREASURE_MAP,
  NATAL_ARTIFACT_FORM_MAP,
  NATAL_ARTIFACT_FORMS,
  NATAL_ARTIFACT_MAX_LEVEL,
  NATAL_ARTIFACT_TIERS,
  SPIRIT_ORE_ID,
  TREASURE_CONSUME_SEALS,
  TREASURE_CONSUME_XIUWEI,
  absorbLegacySpiritOre,
  affinityScaleBonus,
  artifactFeedableByAffinity,
  artifactFeedableEquipment,
  artifactPowerSlotCount,
  awakenNatalArtifact,
  emptyAffinities,
  equipmentFeedExp,
  expForArtifactLevel,
  feedEquipmentToArtifact,
  feedGearMatsToArtifact,
  getNatalArtifactTier,
  getTreasureAuctionReward,
  listOwnedTreasures,
  normalizeNatalArtifact,
  rebindNatalArtifact,
  renameNatalArtifact,
  resolveArtifactTemperament,
  resolveNatalArtifactStage,
  switchArtifactForm,
  toggleArtifactPower,
  useHeavenlyTreasure,
  type ArtifactAffinityKey,
  type HeavenlyTreasureDef,
  type NatalArtifactForm,
  type PlayerState,
  type TreasureId,
  type TreasureUseMode,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { VeinSymbol } from '@/components/game/DaoSymbols';
import { InfoTip } from '@/components/game/InfoTip';
import { NatalArtifactArt } from '@/components/game/InkArt';
import { playSfx } from '@/lib/sfx';
import { unitDisplayName } from '@/lib/unitName';

const TIER_SEAL_CLS: Record<string, string> = {
  mortal: 'border border-white/15 bg-[#152027] text-stone-300',
  spirit: 'border border-amber-300/35 bg-[#172229] text-amber-100',
  immortal: 'border border-amber-300/55 bg-[#1c262b] text-amber-200',
  primordial: 'border border-amber-300/75 bg-[#232524] text-amber-100',
};

const VEIN_FEED_LABEL: Record<'all' | ArtifactAffinityKey, string> = {
  all: '全脉',
  feng: '兵刃·锋芒',
  gang: '甲胄·罡壁',
  ling: '饰品·灵枢',
  sha: '器纹·煞蚀',
};

function treasureConsumeReward(def: HeavenlyTreasureDef) {
  const mult = def.rarity === 'legendary' ? 1.35 : 1;
  return {
    xiuwei: Math.round(TREASURE_CONSUME_XIUWEI * mult),
    seals: Math.round(TREASURE_CONSUME_SEALS * mult),
  };
}

function treasureAuctionReward(def: HeavenlyTreasureDef) {
  return getTreasureAuctionReward(def);
}

export function NatalArtifactPanel({
  player,
  setPlayer,
  pushNotice,
}: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (msg: string) => void;
}) {
  const art = useMemo(() => normalizeNatalArtifact(player.natalArtifact), [player.natalArtifact]);
  const deployed = useMemo(
    () => Object.keys(player.formation).filter((id) => player.roster[id]?.owned),
    [player.formation, player.roster],
  );
  const ownedTreasures = useMemo(() => listOwnedTreasures(player), [player]);
  const ownedIds = useMemo(() => new Set(ownedTreasures.map((t) => t.def.id)), [ownedTreasures]);
  const legacyOre = player.materials?.[SPIRIT_ORE_ID] ?? 0;

  const [awakenOwner, setAwakenOwner] = useState(deployed[0] ?? 'hero');
  const [awakenForm, setAwakenForm] = useState<NatalArtifactForm>('sword');
  const [awakenName, setAwakenName] = useState('青竹本命剑');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [feedFocus, setFeedFocus] = useState<'all' | ArtifactAffinityKey>('all');
  const [awakenCeremony, setAwakenCeremony] = useState<{ name: string; formLabel: string } | null>(null);

  const feedPool = useMemo(
    () => (feedFocus === 'all' ? artifactFeedableEquipment(player) : artifactFeedableByAffinity(player, feedFocus)),
    [player, feedFocus],
  );
  const feedPoolExp = useMemo(() => feedPool.reduce((s, e) => s + equipmentFeedExp(e), 0), [feedPool]);

  const handleAwaken = () => {
    const res = awakenNatalArtifact(player, awakenOwner, awakenName, awakenForm);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('win');
      const formDef = NATAL_ARTIFACT_FORM_MAP.get(awakenForm);
      setAwakenCeremony({
        name: res.state.natalArtifact?.name || awakenName,
        formLabel: formDef ? `${formDef.shortLabel} · ${formDef.triggerHint}` : '本命法宝',
      });
    }
    pushNotice(res.message);
  };

  const handleSwitchForm = (form: NatalArtifactForm) => {
    const res = switchArtifactForm(player, form);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const handleRebind = (ownerId: string) => {
    const res = rebindNatalArtifact(player, ownerId);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const handleSaveName = () => {
    const res = renameNatalArtifact(player, draftName);
    if (res.ok) {
      setPlayer(res.state);
      setEditingName(false);
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const handleFeedEquip = () => {
    const res = feedEquipmentToArtifact(
      player,
      feedPool.map((i) => i.id),
    );
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const handleFeedStones = () => {
    const res = feedGearMatsToArtifact(player, 5, feedFocus === 'all' ? undefined : feedFocus);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const handleAbsorbOre = () => {
    const res = absorbLegacySpiritOre(player);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const handleUseTreasure = (id: TreasureId, mode: TreasureUseMode) => {
    const res = useHeavenlyTreasure(player, id, mode);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('coin');
    }
    pushNotice(res.message);
  };

  const handleTogglePower = (id: TreasureId) => {
    const res = toggleArtifactPower(player, id);
    if (res.ok) {
      setPlayer(res.state);
      playSfx('click');
    }
    pushNotice(res.message);
  };

  const tier = art ? getNatalArtifactTier(art.level) : null;
  const activeForm = NATAL_ARTIFACT_FORM_MAP.get(art?.form ?? 'sword') ?? NATAL_ARTIFACT_FORMS[0]!;
  const affinities = art?.affinities ?? emptyAffinities();
  const temperament = resolveArtifactTemperament(affinities);
  const maxAffinity = Math.max(200, affinities.feng, affinities.gang, affinities.ling, affinities.sha);
  const needExp = art ? expForArtifactLevel(art.level) : 0;
  const ladderPct = art
    ? Math.min(100, Math.max(4, Math.round(((art.level - 1) / Math.max(1, NATAL_ARTIFACT_MAX_LEVEL - 1)) * 100)))
    : 0;
  const slotCap = art ? artifactPowerSlotCount(art.level, player) : 0;
  const sealCls = tier ? TIER_SEAL_CLS[tier.id] ?? TIER_SEAL_CLS.mortal! : TIER_SEAL_CLS.mortal!;
  const stones = player.enhanceStones ?? 0;

  return (
    <div className="space-y-6">
      {/* ═══ 上卷：本命法宝灵坛（所有长规则收进点击浮窗，主屏干净留白） ═══ */}
      {!art ? (
        <section className="folio-frame space-y-4 rounded-2xl p-4 sm:p-6">
          <header className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <NatalArtifactArt
                form={awakenForm}
                fallbackChar={NATAL_ARTIFACT_FORM_MAP.get(awakenForm)?.sealChar ?? '剑'}
                className="h-16 w-16 sm:h-20 sm:w-20"
              />
              <div>
                <h3 className="font-display text-xl font-bold tracking-[0.08em] text-amber-100">
                  铸就本命法宝
                </h3>
                <p className="mt-0.5 text-xs text-stone-300">全队唯一 · 择一初铸器型 · 升至灵宝（Lv.10）后四态随心化形</p>
              </div>
            </div>
            <InfoTip
              iconOnly
              title="本命法宝机制"
              body="只养一套共享等级（零增肝），随时免费在剑/鼎/镜/印四态间切换；吞噬不同部位装备会滋养对应器灵脉络并孕育专属器灵品格。"
            />
          </header>

          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap">
              {NATAL_ARTIFACT_FORMS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={awakenForm === f.id}
                  onClick={() => {
                    setAwakenForm(f.id);
                    setAwakenName(
                      f.id === 'sword'
                        ? '青竹本命剑'
                        : f.id === 'cauldron'
                          ? '乾坤青莲鼎'
                          : f.id === 'mirror'
                            ? '太虚照神镜'
                            : '翻天镇岳印',
                    );
                  }}
                  className="btn-tablet whitespace-nowrap px-2.5 py-1.5 text-xs"
                >
                  {f.sealChar} · {f.shortLabel}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-amber-200/85">
              {NATAL_ARTIFACT_FORM_MAP.get(awakenForm)?.triggerHint} · {NATAL_ARTIFACT_FORM_MAP.get(awakenForm)?.synergyHint}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="block text-[11px] text-muted-foreground">法宝名号</span>
              <input
                type="text"
                maxLength={14}
                value={awakenName}
                onChange={(e) => setAwakenName(e.target.value)}
                placeholder="青竹本命剑"
                className="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-amber-100 outline-none focus:border-amber-400/60"
              />
            </label>
            <div className="space-y-1 text-xs">
              <span className="block text-[11px] text-muted-foreground">随战认主</span>
              <div className="flex flex-wrap gap-1.5">
                {(deployed.length ? deployed : ['hero']).map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={awakenOwner === id}
                    onClick={() => setAwakenOwner(id)}
                    className="btn-tablet min-h-[36px] px-3 py-1 text-xs"
                  >
                    {unitDisplayName(player, id)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end border-t border-white/[0.08] pt-3">
            <button
              type="button"
              data-guide-id="guide-artifact-awaken"
              onClick={handleAwaken}
              className="btn-seal px-6 py-2.5 text-sm"
            >
              滴血认主 · 免费铸就
            </button>
          </div>
        </section>
      ) : (
        <section className="folio-frame space-y-4 rounded-2xl p-4 sm:p-6">
          {/* 1. 顶部：器型真印水墨器物画 + 名号 + 认主 */}
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <NatalArtifactArt
                form={activeForm.id}
                fallbackChar={activeForm.sealChar}
                className={`h-16 w-16 sm:h-20 sm:w-20 ${sealCls}`}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {editingName ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={14}
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="w-36 rounded border border-amber-400/50 bg-black/40 px-2 py-0.5 text-sm text-amber-100 outline-none"
                      />
                      <button type="button" onClick={handleSaveName} className="btn-gilt px-2.5 py-0.5 text-xs">
                        定名
                      </button>
                      <button type="button" onClick={() => setEditingName(false)} className="btn-subtle px-2 py-0.5 text-xs">
                        取消
                      </button>
                    </div>
                  ) : (
                    <>
                      <h3 className="truncate font-display text-xl font-bold tracking-[0.06em] text-amber-100">
                        {art.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftName(art.name);
                          setEditingName(true);
                        }}
                        className="text-[11px] text-stone-400 hover:text-amber-200"
                        aria-label="修改法宝名号"
                      >
                        ✎
                      </button>
                    </>
                  )}
                  <span className="seal-tag">{tier!.label}</span>
                  <span className="font-mono text-xs font-semibold text-amber-300">
                    Lv.{art.level}/{NATAL_ARTIFACT_MAX_LEVEL}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-amber-200/85" title={`${activeForm.blurb}（${activeForm.synergyHint}）`}>
                  <span>{activeForm.name} · {activeForm.triggerHint}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-muted-foreground">认主：</span>
              {(deployed.length ? deployed : ['hero']).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={art.ownerId === id}
                  onClick={() => handleRebind(id)}
                  className="btn-tablet min-h-[36px] px-3 py-1 text-[11px]"
                >
                  {unitDisplayName(player, id)}
                </button>
              ))}
            </div>
          </header>

          {/* 2. 四态切换（Lv.10 灵宝解封）+ 灵蕴条（极简干净） */}
          {(() => {
            const artStage = resolveNatalArtifactStage(art.level, player);
            return (
              <>
                <div className="space-y-3 border-t border-white/[0.08] pt-3">
                  <div className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center sm:justify-between">
                    {artStage.canSwitchForms ? (
                      <div className="col-span-4 grid grid-cols-4 gap-1.5 sm:flex sm:items-center">
                        {NATAL_ARTIFACT_FORMS.map((f) => {
                          const on = activeForm.id === f.id;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              aria-pressed={on}
                              onClick={() => handleSwitchForm(f.id)}
                              className="btn-tablet min-h-[36px] whitespace-nowrap px-2.5 py-1 text-[11px] sm:text-xs"
                            >
                              {on ? '✦ ' : ''}
                              {f.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="col-span-4 text-[11px] text-stone-300 sm:col-auto">
                        ✦ 凡器初成 · 升至 <b className="font-mono text-amber-200">Lv.10 灵宝</b>（或破入开光境）解封「一宝四态切换」与「器灵四脉」
                      </span>
                    )}
                    <span className="col-span-4 font-mono text-[11px] text-amber-200/85 sm:col-auto">
                      攻+{Math.round((0.03 + art.level * 0.014 + affinityScaleBonus(affinities.feng) * 0.55) * 100)}% ·
                      血+{Math.round((0.02 + art.level * 0.01 + affinityScaleBonus(affinities.gang) * 0.65) * 100)}% ·
                      {needExp <= 0 ? ' 满级' : ` 蕴 ${art.exp}/${needExp}`}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="h-2 overflow-hidden rounded-full bg-black/45 ring-1 ring-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-600 via-amber-400 to-yellow-200 transition-all"
                        style={{ width: `${ladderPct}%` }}
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-1 text-[10px] sm:flex sm:items-center sm:justify-between sm:text-[11px]">
                      {NATAL_ARTIFACT_TIERS.map((t) => {
                        const reached = art.level >= t.minLevel;
                        const shortName = t.id === 'primordial' ? '鸿蒙' : t.label;
                        return (
                          <span
                            key={t.id}
                            title={`${t.label}（Lv.${t.minLevel}）：${t.blurb}`}
                            className={`inline-flex items-center gap-1 whitespace-nowrap ${reached ? 'text-amber-200' : 'text-stone-400'}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${reached ? 'bg-amber-400' : 'bg-stone-600'}`} />
                            <strong className="font-display font-semibold sm:hidden">{shortName}</strong>
                            <strong className="hidden font-display font-semibold sm:inline">{t.label}</strong>
                            <span className="font-mono text-[9px] opacity-80">Lv.{t.minLevel}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 3. 喂养升级 & 器灵四脉（凡器阶段只展示简洁一键喂装/注灵石；Lv.10 灵宝起展开四脉塑灵与定向投喂！） */}
                <div className="space-y-3 border-t border-white/[0.08] pt-3.5">
                  {artStage.canShapeVeins ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <strong className="font-display text-sm text-stone-100">器灵四脉</strong>
                          <span className="seal-tag" title={`${temperament.blurb}（吞噬不同部位装备或定向注灵石即可重塑品格）`}>
                            {temperament.name}
                          </span>
                        </div>
                        <span className="text-[10px] text-stone-400">吞噬不同部位装备可滋养对应器灵脉络</span>
                      </div>

                      <div className="grid grid-cols-2 gap-x-5 gap-y-2.5 sm:grid-cols-4">
                        {ARTIFACT_AFFINITIES.map((a) => {
                          const val = affinities[a.key];
                          const pct = Math.min(100, Math.round((val / maxAffinity) * 100));
                          const bonusPct = Math.round(affinityScaleBonus(val) * 100);
                          const isDom = temperament.dominant === a.key || temperament.dominant === 'balanced';
                          return (
                            <div key={a.key} className="space-y-1" title={`${a.name}：${a.statBlurb}（来源：${a.feedSources}）`}>
                              <div className="flex items-baseline justify-between gap-1 text-[11px]">
                                <strong className={`inline-flex items-center gap-1 font-display ${isDom ? 'text-amber-200' : 'text-stone-300'}`}>
                                  <VeinSymbol vein={a.key} size={12} className={isDom ? 'text-amber-300' : 'text-stone-400'} />
                                  {a.name}
                                </strong>
                                <span className="shrink-0 whitespace-nowrap pr-0.5 font-mono text-[10px] text-stone-300">
                                  {val}
                                  {bonusPct > 0 ? (
                                    <small className={`ml-0.5 ${isDom ? 'text-amber-300' : 'text-stone-400'}`}>
                                      +{bonusPct}%
                                    </small>
                                  ) : null}
                                </span>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    isDom ? 'bg-amber-300/85' : 'bg-stone-400/50'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                        <span className="shrink-0 text-muted-foreground">投喂：</span>
                        {(['all', 'feng', 'gang', 'ling', 'sha'] as const).map((key) => (
                          <button
                            key={key}
                            type="button"
                            aria-pressed={feedFocus === key}
                            onClick={() => setFeedFocus(key)}
                            className="btn-tablet shrink-0 whitespace-nowrap px-2.5 py-0.5 text-[11px]"
                          >
                            {VEIN_FEED_LABEL[key]}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center justify-between text-xs">
                      <strong className="font-display text-sm text-stone-100">温养升级</strong>
                      <span className="text-[10px] text-stone-400">吞噬闲置装或注淬灵石即可提升法宝等级</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
                    <button
                      type="button"
                      disabled={feedPool.length === 0}
                      onClick={handleFeedEquip}
                      className="btn-gilt min-h-[36px] whitespace-nowrap px-3.5 py-1.5 text-xs"
                    >
                      吞噬{!artStage.canShapeVeins || feedFocus === 'all' ? '闲置装' : VEIN_FEED_LABEL[feedFocus]} ({feedPool.length}件 · +{feedPoolExp}蕴)
                    </button>
                    <button
                      type="button"
                      disabled={stones < 5}
                      onClick={handleFeedStones}
                      className="btn-jade min-h-[36px] whitespace-nowrap px-3.5 py-1.5 text-xs"
                    >
                      淬灵石 ×5 注入 (余{stones})
                    </button>
                    {legacyOre > 0 ? (
                      <button
                        type="button"
                        onClick={handleAbsorbOre}
                        className="btn-jade btn-jade--gold min-h-[36px] whitespace-nowrap px-3.5 py-1.5 text-xs"
                      >
                        ✦ 炼化留影矿 ×{legacyOre}（+灵蕴）
                      </button>
                    ) : null}
                  </div>
                </div>
              </>
            );
          })()}

          {/* 4. 奇珍神通槽（极简单行，点击神通名浮出详细机制） */}
          <div className="space-y-2 border-t border-white/[0.08] pt-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <strong className="font-display text-sm text-amber-100">
                  {slotCap > 0 ? `奇珍神通 (${art.equippedPowers.length}/${slotCap})` : '奇珍神通 · 10级启封神通槽'}
                </strong>
                <InfoTip
                  iconOnly
                  title="奇珍神通槽"
                  body="祭炼天材地宝即可永久解锁对应神通并随时免费切换；铸就 Lv.1 即开第 1 槽，Lv.20、主修【万物器灵道】或参透【混沌道胎】解封双槽，出手信号直连《道藏》自编因果法阵。"
                />
              </div>
              <span className="font-mono text-[11px] text-stone-400">
                已解 {art.unlockedPowers.length}/{HEAVENLY_TREASURES.length}
              </span>
            </div>

            {art.unlockedPowers.length > 0 ? (
              <div className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
                {art.unlockedPowers.map((pid) => {
                  const def = HEAVENLY_TREASURE_MAP.get(pid);
                  if (!def) return null;
                  const equipped = art.equippedPowers.includes(pid);
                  return (
                    <div
                      key={pid}
                      className={`flex items-center justify-between gap-2 py-2.5 text-xs transition ${
                        equipped ? 'border-l-2 border-l-amber-400 bg-amber-500/[0.06] pl-3 -ml-0.5' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <strong className="truncate font-display text-sm text-amber-100">
                            {equipped ? '✦ ' : ''}
                            {def.powerName}
                          </strong>
                          <span className="meta-pill shrink-0">{def.emitsHint}</span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-stone-300/90" title={def.powerBlurb}>
                          {def.powerBlurb}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-pressed={equipped}
                        onClick={() => handleTogglePower(pid)}
                        className={`min-h-[36px] shrink-0 whitespace-nowrap px-3 py-1 text-[11px] ${
                          equipped ? 'btn-jade btn-jade--gold' : 'btn-subtle'
                        }`}
                      >
                        {equipped ? '已装 · 卸' : slotCap === 0 ? '待10级' : '装配'}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-1.5 text-[11px] text-stone-400">
                暂无已解锁神通 · 祭炼下方天材地宝点亮
              </p>
            )}
          </div>
        </section>
      )}

      {/* ═══ 下卷：天材地宝 · 奇珍匣（简洁单行账簿 + 点击弹浮窗） ═══ */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-base font-bold text-amber-100">
              天材地宝 · 奇珍匣 ({ownedTreasures.reduce((s, t) => s + t.count, 0)})
            </h3>
            <InfoTip
              iconOnly
              title="天材地宝 · 三阶梯队 × 一物三用"
              body="初阶地珍（破入筑基后 · 卷二油火丹窟 / 一煞秘境 / 坊市稀珍起）、中阶玄珍（二煞 / 卷三+ / 心魔劫）、传说天宝（三煞+ / 金丹坊市 / 万法归墟 / 元婴云游）。每枚均可自由三选一：祭炼开神通、吞服换修为悟道印、或寄拍变现。"
              meta="梯度产出：破入筑基后起产初阶地珍 · 绝不抢占前期节奏"
            />
          </div>
          <span className="text-[10px] text-stone-400">点奇珍名查神通</span>
        </div>

        {ownedTreasures.length > 0 ? (
          <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {ownedTreasures.map(({ def, count }, idx) => {
              const unlocked = art?.unlockedPowers.includes(def.id) ?? false;
              const daoReward = treasureConsumeReward(def);
              const marketReward = treasureAuctionReward(def);
              const isLeg = def.rarity === 'legendary';
              const biasText = ARTIFACT_AFFINITIES.filter((a) => (def.affinityBias[a.key] ?? 0) > 0)
                .map((a) => `${a.shortName}+${def.affinityBias[a.key]}`)
                .join('·');
              return (
                <div
                  key={def.id}
                  className={`flex flex-col gap-2.5 py-3 text-xs lg:flex-row lg:items-center lg:justify-between lg:gap-4 ${
                    isLeg ? 'border-l-2 border-l-amber-400/80 bg-amber-500/[0.04] pl-3' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className={`font-display text-sm ${isLeg ? 'text-amber-200' : 'text-stone-100'}`}>
                        {def.name}
                      </strong>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          def.tier === 3
                            ? 'border border-amber-400/50 bg-amber-500/20 text-amber-200'
                            : def.tier === 2
                              ? 'border border-violet-400/40 bg-violet-500/15 text-violet-200'
                              : 'border border-emerald-400/35 bg-emerald-500/12 text-emerald-200'
                        }`}
                      >
                        {def.tierLabel}
                      </span>
                      <span className="meta-pill">{def.schoolTag}系</span>
                      <span className="font-mono text-xs font-semibold text-stone-100">×{count}</span>
                      <span className="text-[11px] text-amber-200/90">{def.powerName}</span>
                      {unlocked ? <span className="text-[10px] text-stone-400">已融</span> : null}
                    </div>
                    <p className="text-[11px] text-stone-400" title={`祭炼脉络：${biasText} · 信号：${def.emitsHint}`}>
                      {def.powerBlurb}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!art}
                      title={!art ? '请先在上方铸就本命法宝后再祭炼奇珍' : undefined}
                      data-guide-id={idx === 0 ? 'guide-treasure-infuse' : undefined}
                      onClick={() => handleUseTreasure(def.id, 'infuse_artifact')}
                      className={`btn-gilt px-3 py-1.5 text-[11px] ${!art ? 'cursor-not-allowed opacity-45' : ''}`}
                    >
                      {!art ? '先铸法宝' : `祭炼 (+${def.artifactExp}${unlocked ? '蕴' : '·解锁'})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUseTreasure(def.id, 'consume_dao')}
                      className="btn-jade px-2.5 py-1.5 text-[11px]"
                    >
                      吞服 (修+{daoReward.xiuwei}·印+{daoReward.seals})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUseTreasure(def.id, 'auction_market')}
                      className="btn-jade px-2.5 py-1.5 text-[11px]"
                    >
                      寄拍 (石+{marketReward.gold}·印+{marketReward.daoSeals})
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="border-y border-white/[0.08] py-3 text-xs text-stone-400">
            奇珍匣暂无存货（破入筑基后 · 卷二油火丹窟 / 一煞秘境 / 坊市稀珍起产初阶地珍；二煞 / 卷三+ / 心魔劫产中阶玄珍；三煞+ / 金丹坊市 / 万法归墟产传说天宝）
          </p>
        )}

        <details className="pt-0.5 text-xs">
          <summary className="cursor-pointer select-none py-1 font-medium text-stone-400 hover:text-amber-200">
            八大奇珍图鉴 ({art?.unlockedPowers.length ?? 0}/{HEAVENLY_TREASURES.length})
          </summary>
          <div className="mt-2 flex flex-wrap gap-2 border-y border-white/[0.07] py-2.5">
            {HEAVENLY_TREASURES.map((def) => {
              const unlocked = art?.unlockedPowers.includes(def.id) ?? false;
              const held = ownedIds.has(def.id);
              return (
                <InfoTip
                  key={def.id}
                  tone={unlocked ? 'amber' : held ? 'emerald' : 'stone'}
                  label={
                    <span className="text-xs">
                      {unlocked ? '✦ ' : ''}
                      {def.name}
                      <span className="ml-1 font-mono text-[10px] opacity-70">{def.tierLabel.slice(0, 2)}</span>
                    </span>
                  }
                  title={`${def.name}（${def.tierLabel}）· ${def.powerName}`}
                  body={def.powerBlurb}
                  meta={`${def.schoolTag}系 · ${def.emitsHint} · 产出：${def.unlockStageLabel}`}
                />
              );
            })}
          </div>
        </details>
      </section>

      {awakenCeremony ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="本命法宝认主仪式"
          onClick={() => setAwakenCeremony(null)}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '24rem' }}
            className="reveal-up relative w-full overflow-hidden rounded-2xl border border-amber-400/65 bg-gradient-to-b from-[#23190b]/98 via-[#101c22]/98 to-[#081116]/98 px-6 py-7 text-center shadow-[0_0_64px_rgba(245,158,11,0.38)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-10 -z-0 h-44 w-44 -translate-x-1/2 rounded-full bg-amber-400/20 blur-2xl"
            />
            <p className="relative font-mono text-[11px] tracking-[0.28em] text-amber-300">✦ 滴血认主 · 器灵初醒 ✦</p>
            <div className="relative mx-auto my-4 flex h-24 w-24 items-center justify-center rounded-full border border-amber-300/60 bg-amber-500/12 shadow-[0_0_32px_rgba(245,158,11,0.35)]">
              <NatalArtifactArt
                form={art?.form ?? awakenForm}
                fallbackChar={activeForm.sealChar}
                className="h-16 w-16"
              />
            </div>
            <h3 className="relative font-display text-2xl font-bold tracking-wider text-amber-100">
              {awakenCeremony.name}
            </h3>
            <p className="relative mt-1 text-xs text-amber-200/85">{awakenCeremony.formLabel}</p>
            <p className="relative mt-2.5 text-xs leading-relaxed text-stone-300">
              本命法宝已与血脉相连，战时自动御灵随战，后续可吞噬闲置灵器或祭炼奇珍蜕变神通！
            </p>
            <button
              type="button"
              onClick={() => setAwakenCeremony(null)}
              className="btn-gilt relative mt-5 w-full py-2.5 text-sm font-semibold"
            >
              ✦ 收入丹田 · 温养法宝
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
