import {
  GEAR_TIER_LABELS, buildGearLineCatalog, resolveWorldPreset, canScavenge, displayPartyPower, formatPower,
  signatureGearForDungeon, signatureDescription, naturalSignatureChance, getSourceDropProfile, SLOT_NAMES,
  type DungeonId, type GearDungeonTier, type PlayerState,
  maxRarityForGearTier,
  gearDungeonTactics,
  gearDungeonChoiceBrief,
  ENCOUNTERS, pickUnlockedEncounterIndex, huntOpening, RETURN_ARROW,
  huntMutation, huntMutationForDungeon, readHuntRetry, type HuntMutationId,
  getAdvancedGear, huntMutationReward,
  DISCOVERY, WILD, localWild, knowsTwin, rememberMirror, availableField, activeField, FIELDS,
  gearDungeonGrowthReadout,
  getStaminaView, huntClue, tGearDungeonLootLine, tRarityEquip, TWIN,
} from '@moyu/game-core';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Shield, BowArrow, Trees, Landmark, Flame, ShieldPlus, Wind, Swords, LockKeyhole, ChevronLeft, ChevronRight } from 'lucide-react';
import { LootPreviewStrip } from '@/components/game/LootPreviewStrip';
import { EquipmentArt } from '@/components/game/EquipmentArt';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { cn } from '@/lib/utils';
import { EquipmentRarityBadge } from '@/components/game/EquipmentRarityBadge';
import { equipmentRarityStyle } from '@/lib/equipmentRarity';
import { unitDisplayName } from '@/lib/unitName';
import { GearGrowthPanel } from './GearGrowthPanel';
import { ScavengeInfo } from '@/components/game/ScavengeInfo';
import { MirrorSwitch, FieldSwitch, HuntMutationSwitch } from '@/components/game/MirrorHunt';
import { MasterPanel } from '@/components/game/MasterPanel';

const marks: Record<string, typeof Shield> = {
  line_wall: Shield, line_archer: BowArrow, line_raider: Trees, line_spirit: Landmark,
  line_oil: Flame, line_shield: ShieldPlus, line_chaos: Wind, line_warden: Swords,
};

export type StartHunt = (id: DungeonId, count: number, scavenge: boolean, mirror?: boolean, challenge?: true, mutation?: HuntMutationId) => void;
export type EnterHunt = (id: DungeonId, mirror?: boolean, mutation?: HuntMutationId) => void;
type Props = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  recommendedPower: number;
  deployedPower: number;
  onEnter: EnterHunt;
  onHunt: StartHunt;
  children?: ReactNode;
  className?: string;
  initialDungeonId?: string;
};

export function GearDungeonBrowser({ player, setPlayer, recommendedPower, deployedPower: _deployedPower, onEnter, onHunt, children, className, initialDungeonId }: Props) {
  const preset = resolveWorldPreset(player);
  const lines = useMemo(() => buildGearLineCatalog(player, preset), [player, preset]);
  const [lineId, setLineId] = useState(() => lines.find(line => line.tiers.some(tier => tier.dungeonId === initialDungeonId))?.lineId ?? '');
  const [tier, setTier] = useState<GearDungeonTier>(() => lines.flatMap(line => line.tiers)
    .find(tier => tier.dungeonId === initialDungeonId)?.tier ?? 'normal');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'open'>('all');
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [mutationSelection, setMutationSelection] = useState<HuntMutationId>();
  useDialogKeyboard(Boolean(inspectingId), () => setInspectingId(null));
  const visible = lines.filter(line => (filter === 'all' || line.tiers.some(slot => slot.unlocked))
    && `${line.lineName} ${line.tiers.map(slot => slot.view.name).join(' ')}`.includes(search.trim()));
  const active = visible.find(line => line.lineId === lineId) ?? visible[0];
  const slot = active?.tiers.find(slot => slot.tier === tier) ?? active?.tiers[0];
  const selected = slot?.view;
  const scavenge = !!slot && canScavenge(player, slot.dungeonId);
  const normalSlot = active?.tiers.find(slot => slot.tier === 'normal');
  const signatures = signatureGearForDungeon(slot?.dungeonId ?? '');
  const inspecting = signatures.find(def => def.id === inspectingId);
  /** 来源件卡片的品级：普通档固定精良；困难专属固定稀有；其余显示该档品级上限。 */
  const signatureRarity = (def: { hardExclusive: boolean }) => slot?.tier === 'normal' ? 'uncommon' as const : def.hardExclusive ? 'rare' as const : maxRarityForGearTier(slot?.tier ?? 'normal');
  const previewRarity = inspecting ? signatureRarity(inspecting) : maxRarityForGearTier(slot?.tier ?? 'normal');
  const profile = getSourceDropProfile(slot?.dungeonId ?? '');
  const tactics = gearDungeonTactics(slot?.dungeonId ?? '');
  const choiceBrief = gearDungeonChoiceBrief(player, slot?.dungeonId ?? '');
  const growth = gearDungeonGrowthReadout(player, slot?.dungeonId ?? '');
  const poolChance = naturalSignatureChance(slot?.dungeonId ?? '');
  const inspectingChance = inspecting?.chance ?? 0;
  const percentage = (chance: number) => Math.round(chance * 10000) / 100;
  const rec = selected ? selected.playerTargetPower > 0 ? selected.playerTargetPower
    : Math.round(recommendedPower * selected.pressure) : 0;
  const rail = useRef<HTMLElement>(null);
  const index = visible.indexOf(active);
  function choose(i: number) {
    const line = visible[i];
    if (!line || line === active) return;
    setLineId(line.lineId);
    setTier(line.tiers.find(t => t.unlocked)?.tier ?? line.tiers[0].tier);
    setMutationSelection(undefined);
  }
  useLayoutEffect(() => {
    const nav = rail.current;
    const current = nav?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!nav || !current) return;
    const center = () => { nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2; };
    const observer = new ResizeObserver(center);
    observer.observe(nav);
    center();
    return () => observer.disconnect();
  }, [active?.lineId, index, visible.length]);
  const clue = selected?.unlocked && !scavenge ? huntClue(player, selected.id) : undefined;
  const canMirror = Boolean(knowsTwin(player) && selected?.unlocked && selected.id === TWIN.source && !scavenge);
  const mirror = canMirror && !!player.twin?.mirrorPreferred;
  const mutationOption = selected?.unlocked ? huntMutationForDungeon(selected.id) : undefined;
  const mutationRetry = mutationOption && Boolean(readHuntRetry(player, selected!.id, mutationOption));
  const mutation = mutationOption && mutationOption === mutationSelection ? mutationOption : undefined;
  const mutationReward = huntMutationReward(mutation);
  const mutationGear = mutationReward && getAdvancedGear(mutationReward.id);
  const salvage = scavenge && !mutation;
  const opening = selected?.unlocked ? huntOpening(player, selected.id, {mirror,scavenge:salvage,huntMutation:mutation}) : undefined;
  const mixed = opening?.mixed;
  const next = mixed ?? (selected?.unlocked
    ? ENCOUNTERS[opening?.retryIndex ?? pickUnlockedEncounterIndex(player, selected.id, player.encounterIndex)] : undefined);
  const local = selected && localWild(selected.id);
  const wild = selected?.unlocked && selected.tier === 'normal' && !scavenge && !mutation;
  const field = wild && activeField(player,selected.id);
  const mode = mutation ? huntMutation(mutation)?.name : field ? FIELDS[field].name : mirror ? '镜界' : '';
  const rolls = selected?.lootPreview.filter(tile => tile.kind === 'equip_random') ?? [];
  const minimum = rolls.filter(roll => roll.dropChance >= 1).length;
  const names = selected?.name.split('·') ?? [];
  const stamina = getStaminaView(player);
  const count = salvage ? 5 : selected ? Math.min(5, Math.floor(stamina.current / selected.staminaCost)) : 0;
  const party = Object.keys(player.formation).sort((a,b) => player.formation[a]! - player.formation[b]!);
  const direction = selected && tGearDungeonLootLine(selected.id, preset);
  return <div className={cn('night-pass night-browser', className)} aria-label="猎装秘境">
    <div className="night-scroll">
    {selected && <header className="night-view">
      <small>{names.length > 1 ? names[0] : '猎装秘境'}　/　{GEAR_TIER_LABELS[selected.tier]}
        {next?.formationName && <span className="night-next-rank">下场 · {next.formationName} {next.enemies.length}人{mirror && ` + ${9-next.enemies.length}影`}</span>}
      </small>
      <h2>{names.at(-1)}</h2>
      <p>{!selected.unlocked ? selected.unlockHint : mutation ? mixed?.prepHint ?? huntMutation(mutation)?.counter : salvage ? '拾遗只掉装备，不消耗体力。' :
        mixed?.archer ? `${mixed.archer}号弓手 · 同列破盾会回射，武器可能带应弦` : mixed?.prepHint ?? clue ?? tactics?.problem ?? selected.blurb.split(/[。；]/)[0]}</p>
    </header>}
    <section className="night-route" aria-label="副本列表">
      <button type="button" aria-label="上一处副本" disabled={index <= 0} onClick={() => choose(index-1)}><ChevronLeft /></button>
      <nav ref={rail} aria-label="秘境路线">{visible.map((line, i) => {
        const opened = line.tiers.some(slot => slot.unlocked);
        const Mark = marks[line.lineId] ?? Swords;
        const label = preset === 'xianxia' && line.lineId === 'line_wall' ? '盾鸣廊' : line.lineName;
        return <button type="button" key={line.lineId} className={cn('stage-dungeon-row', !opened && 'locked')}
          aria-pressed={active?.lineId === line.lineId} onClick={() => choose(i)}>
          <span className="night-mark"><Mark size={20} strokeWidth={1.6} aria-hidden />{!opened && <LockKeyhole size={13} aria-label="未开放" />}</span>
          {label !== line.lineName && <span className="sr-only">{line.lineName}·</span>}{label}
        </button>;
      })}</nav>
      <button type="button" aria-label="下一处副本" disabled={index < 0 || index === visible.length-1} onClick={() => choose(index+1)}><ChevronRight /></button>
    </section>
      {!visible.length ? <p className="stage-empty">没有匹配副本。<button type="button" onClick={() => { setSearch(''); setFilter('all'); }}>清除筛选</button></p> : null}
    {active && slot && selected && <section className="stage-dungeon-detail" aria-label="副本详情">
      <div className="stage-difficulty-tabs" role="tablist" aria-label="难度">{active.tiers.map(offer =>
        <button key={offer.tier} type="button" role="tab" aria-selected={slot.tier === offer.tier} onClick={() => { setTier(offer.tier); setMutationSelection(undefined); }}>
          {GEAR_TIER_LABELS[offer.tier]}{!offer.unlocked ? ' ·锁' : ''}</button>)}</div>
      {wild && !canMirror && (availableField(player,selected.id)
        ? <FieldSwitch player={player} setPlayer={setPlayer} id={selected.id}/>
        : <p className="night-clue"><strong>异种 {percentage(DISCOVERY.encounter)}%</strong>　{local ? `${WILD[local].enemy}较常见` : '三种随机出没'} · 可悟特性</p>)}
      {canMirror && <MirrorSwitch active={mirror} onChange={on => setPlayer(p => rememberMirror(p, on))} />}
      {mutationOption && (!scavenge || mutationRetry || mutation) && <HuntMutationSwitch id={mutationOption} active={!!mutation}
        retry={!!mutationRetry} onChange={on => setMutationSelection(on ? mutationOption : undefined)} />}
      {selected.unlocked && selected.id === TWIN.source && <MasterPanel player={player} setPlayer={setPlayer} cost={selected.staminaCost}
        mirror={mirror} tired={scavenge} challenge={()=>onHunt(selected.id,1,false,mirror,true)} />}
      {salvage && <ScavengeInfo player={player} />}
      {choiceBrief && selected.unlocked && <dl className="night-purpose" aria-label="刷本取舍">
        <div><dt>可能出</dt><dd>{choiceBrief.reward}</dd></div>
        {!salvage && !mutation && <div><dt>本队手段</dt><dd>{choiceBrief.advice}</dd></div>}
      </dl>}
      <div className="night-crew">
        <strong>出战</strong><div>{party.map(id => <span key={id}>{unitDisplayName(player, id)} <small>Lv.{player.roster[id]?.level ?? 1}</small></span>)}</div>
        <button type="button" disabled={!selected.unlocked} onClick={() => onEnter(slot.dungeonId, mirror, mutation)}>{salvage ? '拾遗布阵' : '布阵'} ›</button>
      </div>
      <details className="night-drops" key={slot.dungeonId}>
        <summary>
          <span className="night-heading"><b>可能掉落</b><span>概率与装备详情 ›</span></span>
          <span className="night-preview">
            {profile?.preferredSlots.slice(0, 3).map(part => <i key={part}><EquipmentArt slot={part} preset={preset} /></i>)}
            <span>{salvage ? '拾遗 · 仅装备' : `随机 ${minimum === rolls.length ? minimum : `${minimum}–${rolls.length}`} 件 · 最高${tRarityEquip(previewRarity)}`}
              <small>{direction}</small></span>
          </span>
        </summary>
        <div className="night-info">
      {mixed?.archer && <p>首把掉落武器有 {percentage(RETURN_ARROW.chance)}% 继承应弦。分身打弓手偏千影、暴击偏惊鸿、治疗偏渡生、减员偏殉爆。</p>}
      {mutationReward && mutationGear && <p><b>{mutationGear.name}</b> · 出装备时首件有 {percentage(mutationReward.chance)}% 被替换，不增加件数。{mutationGear.hint}</p>}
      {field && <p>{FIELDS[field].reward}，不增加装备件数。关闭后恢复自然异种。</p>}
      {wild && !field && <p>{mirror ? '击败镜像 · 两件候选共享异纹' :
        `异种遇率 ${percentage(DISCOVERY.encounter)}%${local ? `，其中 ${percentage(DISCOVERY.local)}% 为${WILD[local].enemy}` : ''}。击败后 ${percentage(DISCOVERY.learn)}% 领悟，已学则悟变招，已学系集齐后加掷一次异纹`} · {percentage(DISCOVERY.gear)}% 首件附异纹 · {percentage(DISCOVERY.relic)}% 折叠空间石（仅一次）</p>}
      <GearGrowthPanel player={player} dungeonId={slot.dungeonId} dungeonIds={active.tiers.map(offer => offer.dungeonId)} />
      <div className="stage-enemy-preview"><span>敌情</span><p>{selected.blurb}</p>
        <div>{selected.encounters.map(enc => <span className={enc.isBoss ? 'boss' : ''} key={enc.id}>{enc.label}</span>)}</div></div>
      {tactics ? <section className="stage-source-tactics" aria-label="副本应对">
        <p><span>核心问题</span>{tactics.problem}</p>
        <div><span>可尝试</span>{tactics.approaches.map(approach => <b key={approach}>{approach}</b>)}</div>
      </section> : null}
      {!salvage && <LootPreviewStrip tiles={selected.lootPreview} preset={preset} rarityMix={selected.lootRarityMix}
        extraLabel={signatures.length ? `${percentage(poolChance)}%/件进入特色池${signatures.some(def => def.advanced) ? ' · 含高阶器纹' : ''}${signatures.some(def => def.hardExclusive) ? ' · 含困难专属' : ''}${slot.tier !== 'normal' && !signatures.some(def => def.advanced) ? ' · 品级随机' : ''}` : undefined}
        extra={signatures.length ? signatures.map(def =>
          <button type="button" key={def.id} aria-label={`检视来源装备${def.name}`}
            className="stage-signature-tile equip-rarity-surface"
            style={equipmentRarityStyle(signatureRarity(def))} data-rarity={signatureRarity(def)}
            aria-haspopup="dialog" onClick={() => setInspectingId(def.id)}>
            <EquipmentRarityBadge rarity={signatureRarity(def)} short /><EquipmentArt slot={def.slot} preset={preset} itemName={def.name} className="equip-rarity-art" />
            <span className="stage-signature-probability">{percentage(def.chance)}%</span>
            {def.advanced ? <span className="equipment-advanced-tag">高阶</span> : null}
            {def.hardExclusive ? <span className="equipment-advanced-tag">困难</span> : null}
            <span className="equip-signature-name">{def.name.split('·')[1]}</span>
          </button>) : undefined} />}
      <p className="stage-loot-direction">来源倾向：{profile?.label ?? '全槽位随机'}。仍可能掉落其他槽位和套装。</p>
        </div>
      </details>
      {(() => {
        const displayPow = displayPartyPower(player);
        // 锚定全17座猎装本真实战斗强度与玩家仙道战力通关阈值（严格静态映射，只由副本 rec 决定，且与难易判定完全同源）
        const CURVE: readonly [number, number][] = [
          [700, 1200],
          [1250, 4000],
          [3500, 18_000],
          [5150, 42_000],
          [8500, 110_000],
          [12100, 210_000],
          [17700, 320_000],
          [26000, 680_000],
        ];
        const mapStaticDisplayPower = (raw: number): number => {
          if (raw <= 0) return 0;
          if (raw <= CURVE[0]![0]) return Math.round((raw / CURVE[0]![0]) * CURVE[0]![1]);
          for (let i = 1; i < CURVE.length; i += 1) {
            const [r0, d0] = CURVE[i - 1]!;
            const [r1, d1] = CURVE[i]!;
            if (raw <= r1) {
              const t = (raw - r0) / (r1 - r0);
              return Math.round(d0 * Math.pow(d1 / d0, t));
            }
          }
          const [rl, dl] = CURVE[CURVE.length - 1]!;
          return Math.round(dl * Math.pow(raw / rl, 1.4));
        };
        const staticRec = mapStaticDisplayPower(rec);
        const ratio = staticRec > 0 ? displayPow / staticRec : 2;
        const verdict =
          ratio >= 1.15
            ? { label: '碾压', cls: 'border-emerald-400/40 bg-emerald-950/50 text-emerald-200' }
            : ratio >= 0.85
              ? { label: '稳妥', cls: 'border-sky-400/40 bg-sky-950/50 text-sky-200' }
              : ratio >= 0.55
                ? { label: '势均', cls: 'border-amber-400/40 bg-amber-950/50 text-amber-200' }
                : ratio >= 0.3
                  ? { label: '险峻', cls: 'border-orange-400/45 bg-orange-950/50 text-orange-200' }
                  : { label: '极危', cls: 'border-rose-400/45 bg-rose-950/50 text-rose-200' };
        return (
          <p className="night-power">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>战力 {formatPower(displayPow)}</span>
              {staticRec > 0 ? (
                <span className="font-mono text-[11px] text-stone-400">
                  · 推荐 {formatPower(staticRec)}
                </span>
              ) : null}
              <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${verdict.cls}`}>
                {verdict.label}
              </span>
            </span>
            <span className="shrink-0">{index + 1} / {visible.length} 处</span>
          </p>
        );
      })()}
      {children}
    </section>}
    <div className="stage-directory-tools">
      <input type="search" aria-label="搜索副本" placeholder="搜索副本…" value={search} onChange={event => setSearch(event.target.value)} />
      <select aria-label="副本开放筛选" value={filter} onChange={event => setFilter(event.target.value as 'all' | 'open')}><option value="all">全部</option><option value="open">已开放</option></select>
    </div>
    </div>
    {selected && <footer className="night-actions relative before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-gradient-to-t before:from-[#081318] before:to-transparent">
      {!selected.unlocked ? <span>{selected.unlockHint}</span> : <>
        <button type="button" disabled={!count || !party.length} className={count === 1 ? 'night-primary' : ''}
          onClick={() => onHunt(selected.id, 1, salvage, mirror, undefined, mutation)}>
          {mode && `${mode} · `}
          {!party.length ? '请先布阵' : !count ? '体力不足' : salvage ? '拾遗 · 0体力' : `单刷 · ${selected.staminaCost}体力`}</button>
        {count >= 2 && <button className="night-primary" type="button" disabled={!party.length}
          onClick={() => onHunt(selected.id, count, salvage, mirror, undefined, mutation)}>{salvage ? '拾遗' : `${mode ?? ''}连刷`} {count} 场　<small>{salvage ? 0 : count * selected.staminaCost} 体力</small></button>}
      </>}
    </footer>}
    {inspecting ? <div className="battle-log-backdrop" role="presentation" onClick={() => setInspectingId(null)}>
      <section className="stage-signature-dialog" style={equipmentRarityStyle(previewRarity)} role="dialog" aria-modal="true" aria-label={inspecting.name} onClick={event => event.stopPropagation()}>
        <header><h3>{inspecting.name}</h3><button type="button" onClick={() => setInspectingId(null)}>关闭</button></header>
        <EquipmentArt slot={inspecting.slot} preset={preset} itemName={inspecting.name} size="detail" className="equip-rarity-art" /><p><EquipmentRarityBadge rarity={previewRarity} /> {inspecting.hardExclusive ? '固定稀有' : slot?.tier === 'normal' ? '固定精良' : '品级上限，非必出'} · {SLOT_NAMES[inspecting.slot]}</p>
        {growth ? <p className="gear-wear-facts">装等 {growth.itemLevel} · 需{growth.wearLabel} · 出战 {growth.eligibleCount}/{growth.partyCount} 满足境界</p> : null}
        {inspecting.advanced ? <p className="equipment-advanced-tag">高阶器纹 · 来源限定</p> : null}
        {inspecting.hardExclusive ? <p className="equipment-advanced-tag">困难专属 · 仅本困难档掉落</p> : null}
        <p>{signatureDescription(inspecting.id)}</p><p className="stage-help">{inspecting.hint}</p>
        <p className="stage-help">当前难度自然随机掉落：特色池合计 {percentage(poolChance)}%，本件约 {percentage(inspectingChance)}%/件。固定特技，{inspecting.hardExclusive ? '固定稀有' : slot?.tier === 'normal' ? '固定精良' : '品级使用当前难度池'}；基础值与词缀按来源装等生成，不保证满词缀。</p>
        <p className="stage-help">{inspecting.hardExclusive ? '仅从本副本的困难档随机获得，普通、地狱和秘境不掉落；通用重铸和定向锻造不能获取。需要搭配伙伴、其他装备和站位，不是无条件更强。'
          : inspecting.advanced ? '仅从对应高阶来源随机获得，通用重铸和低级定向锻造不能获取或替换此器纹；需要搭配伙伴、其他装备和站位，不是无条件更强。'
          : normalSlot?.unlocked ? '也可在工坊用碎片制作精良过渡件；制作不设置掉落目标，不改变副本基础掉落池。' : '来源尚未开放，需先满足地区解锁条件。'}</p>
      </section>
    </div> : null}
  </div>;
}
