import {
  CORE_EQUIP_SLOTS, SLOT_NAMES, SET_DEFS, listUnlockedGearDungeons,
  equipItem, medicWearerHint, equipmentFitPreview, setForgePlan,
  SIGNATURE_GEAR, signatureDescription, signatureGearForDungeon, forgeSourceEquipment,
  forgeMasterEquipment, MASTER_FORGE_TIERS, listMasterForgeT3ForSlot, tierForLevel, type MasterForgeTier,
  SIGNATURE_FORGE_COST, SET_FORGE_COST, tGearDungeonName, resolveWorldPreset, type Equipment, type EquipSlot, type PlayerState,
} from '@moyu/game-core';
import { useState } from 'react';
import { EquipmentArt } from '@/components/game/EquipmentArt';
import { ResourceArt } from '@/components/game/ItemArt';
import { EquipmentRarityBadge } from '@/components/game/EquipmentRarityBadge';
import { equipmentDisplayName, equipmentRarityStyle } from '@/lib/equipmentRarity';
import { EquipmentFitPanel } from '@/components/game/EquipmentFitPanel';
import { unitDisplayName } from '@/lib/unitName';
import { equipmentWearReason } from '@/lib/equipmentComparison';

const FORGE_CATEGORY_LABELS: Record<string, string> = {
  gear_break_wall: '破军攻装',
  gear_shield_vault: '铁壁防装',
  gear_oil_well: '济世辅助',
  gear_arrow_lane: '穿云暴击',
  gear_raider_trail: '锁心控场',
  gear_spirit_gate: '灵脉通玄',
};

function forgeSourceLabel(dungeonId: string, preset: ReturnType<typeof resolveWorldPreset>): string {
  return FORGE_CATEGORY_LABELS[dungeonId] ?? tGearDungeonName(dungeonId, preset);
}

function craftableBasicSignatures(source: string) {
  return signatureGearForDungeon(source).filter((def) =>
    SIGNATURE_GEAR.some((sig) => sig.id === def.id && sig.dungeonId === source),
  );
}

function defaultTarget(source: string): string {
  return craftableBasicSignatures(source)[0]?.id ?? SET_DEFS[0]?.id ?? '';
}

/** 工坊只决定制作成品，不设置或改变任何战斗掉落目标。 */
export function EquipmentForgePanel({ player, setPlayer, pushNotice }: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (message: string) => void;
}) {
  const preset = resolveWorldPreset(player);
  const sources = listUnlockedGearDungeons(player).filter(def => def.tier === 'normal');
  const [draftSource, setSource] = useState(sources[0]?.id ?? '');
  const heroProg = player.roster.hero;
  const heroTier = heroProg?.breakthroughTier ?? 0;
  const effectiveTier = Math.max(heroTier, tierForLevel(heroProg?.level ?? 1));
  const hideLowBasicForge = effectiveTier >= 2;
  const [rawForgeMode, setForgeMode] = useState<'basic' | 'master'>('master');
  const forgeMode: 'basic' | 'master' = hideLowBasicForge ? 'master' : rawForgeMode;
  const [masterTier, setMasterTier] = useState<MasterForgeTier>('epic');
  const [masterSlot, setMasterSlot] = useState<EquipSlot>('weapon');
  const [desiredT3, setDesiredT3] = useState<string>('');
  const [desiredSetId, setDesiredSetId] = useState<string>('');
  const source = sources.some(def => def.id === draftSource) ? draftSource : sources[0]?.id ?? '';
  const [slot, setSlot] = useState<EquipSlot>('weapon');
  const [draftTarget, setTarget] = useState(() => defaultTarget(source));
  const signatures = craftableBasicSignatures(source);
  const target = signatures.some(def => def.id === draftTarget) || SET_DEFS.some(def => def.id === draftTarget)
    ? draftTarget : defaultTarget(source);
  const [craftedId, setCraftedId] = useState<string>();
  const craftedItem = player.inventory.find(item => item.id === craftedId);
  const signature = SIGNATURE_GEAR.find(def => def.id === target && def.dungeonId === source);
  const set = SET_DEFS.find(def => def.id === target);
  const collected = new Map<string, Set<EquipSlot>>();
  for (const item of player.inventory) {
    if (!item.setId) continue;
    const slots = collected.get(item.setId) ?? new Set<EquipSlot>();
    slots.add(item.slot);
    collected.set(item.setId, slots);
  }
  const owned = collected.get(target);
  const party = Object.keys(player.formation).filter(id => player.roster[id]?.owned);
  const [draftRecipient, setRecipient] = useState(party[0] ?? 'hero');
  const recipient = party.includes(draftRecipient) ? draftRecipient : party[0] ?? 'hero';
  const plan = set ? setForgePlan(player, recipient, set.id) : undefined;
  const selectedSlot = plan?.slots.find(row => row.slot === slot);
  const cost = signature ? SIGNATURE_FORGE_COST : SET_FORGE_COST;
  const fragments = player.equipmentFragments ?? 0;
  const reason = player.battleSession ? '请先完成战斗与结算。' : !signature && !set ? '请选择可制作的套装或来源特色件。'
    : fragments < cost ? `差 ${cost - fragments} 碎片 · 探秘境、吐纳或分解闲置装备均可获得碎片。` : '';
  const masterCfg = MASTER_FORGE_TIERS[masterTier];
  const masterRealmMet = effectiveTier >= masterCfg.minRealmTier || (player.chapterCleared ?? 0) >= masterCfg.minRealmTier;
  const masterT3Pool = listMasterForgeT3ForSlot(masterSlot, masterTier);
  const canMasterForge =
    masterRealmMet &&
    fragments >= masterCfg.fragments &&
    player.gold >= masterCfg.gold &&
    !player.battleSession;
  if (!sources.length && forgeMode === 'basic') return <p className="stage-empty">当前还没有开放的锻造来源。</p>;
  return <section className="equipment-forge-panel">
    <header>
      <div className="flex flex-wrap items-center gap-2">
        {!hideLowBasicForge ? (
          <button
            type="button"
            onClick={() => setForgeMode('basic')}
            className={forgeMode === 'basic' ? 'btn-jade btn-jade--gold px-2.5 py-1 text-xs' : 'btn-subtle px-2.5 py-1 text-xs'}
          >
            精良补缺
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setForgeMode('master')}
          className={forgeMode === 'master' ? 'btn-jade btn-jade--gold px-2.5 py-1 text-xs' : 'btn-subtle px-2.5 py-1 text-xs'}
        >
          ✦ 高阶神锻（史诗/传说）
        </button>
      </div>
      <span className="resource-with-label"><ResourceArt itemId="equipment_fragments" preset={preset} />碎片 {fragments} · 灵石 {player.gold}</span>
    </header>
    {forgeMode === 'master' ? (
      <div className="space-y-3 rounded-lg border border-amber-400/25 bg-black/25 p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            {(['epic', 'legendary'] as const).map((tierKey) => (
              <button
                key={tierKey}
                type="button"
                onClick={() => setMasterTier(tierKey)}
                className={masterTier === tierKey ? 'btn-jade btn-jade--gold px-3 py-1.5 text-xs' : 'btn-subtle px-3 py-1.5 text-xs'}
              >
                {MASTER_FORGE_TIERS[tierKey].label}（{MASTER_FORGE_TIERS[tierKey].fragments}碎+{MASTER_FORGE_TIERS[tierKey].gold}石）
              </button>
            ))}
          </div>
          <span className="font-mono text-[11px] text-amber-200/85">按当前最高可穿戴品阶出器</span>
        </div>
        <div className="space-y-1.5">
          <p className="text-[11px] text-stone-400">选择 6 核心部位</p>
          <div className="flex flex-wrap gap-1.5">
            {CORE_EQUIP_SLOTS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => { setMasterSlot(s); setDesiredT3(''); }}
                className={masterSlot === s ? 'btn-jade px-3 py-1 text-xs' : 'btn-subtle px-3 py-1 text-xs'}
              >
                {SLOT_NAMES[s]}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <p className="text-[11px] text-stone-400">定向套装（选填 · 默认随机）</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setDesiredSetId('')}
              className={desiredSetId === '' ? 'btn-jade min-h-[34px] px-2.5 py-1 text-xs' : 'btn-subtle min-h-[34px] px-2.5 py-1 text-xs'}
            >
              随机套装
            </button>
            {SET_DEFS.map((s) => (
              <button
                key={s.id}
                type="button"
                title={s.bonuses.map((b) => `${b.pieces}件：${b.label}`).join(' · ')}
                onClick={() => setDesiredSetId(s.id)}
                className={desiredSetId === s.id ? 'btn-jade btn-jade--gold min-h-[34px] px-2.5 py-1 text-xs' : 'btn-subtle min-h-[34px] px-2.5 py-1 text-xs'}
              >
                {s.name}套
              </button>
            ))}
          </div>
          {desiredSetId ? (() => {
            const setDef = SET_DEFS.find((s) => s.id === desiredSetId);
            return setDef ? (
              <p className="text-[11px] text-emerald-200/85">
                {setDef.name}套装：{setDef.bonuses.map((b) => (b.label.startsWith(`${b.pieces}件`) ? b.label : `${b.pieces}件 ${b.label}`)).join(' ｜ ')}
              </p>
            ) : null;
          })() : null}
        </div>
        {masterT3Pool.length > 0 ? (
          <label className="block space-y-1">
            <span className="text-[11px] text-stone-400">心愿器纹（选填 · 默认随机）</span>
            <select
              value={desiredT3}
              onChange={(e) => setDesiredT3(e.target.value)}
              className="w-full max-w-xl rounded border border-white/15 bg-[#0e1e23] px-2.5 py-2 text-xs text-stone-100"
            >
              <option value="">随机器纹</option>
              {masterT3Pool.map((t3) => (
                <option key={t3.id} value={t3.id}>{t3.name} — {t3.description}</option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
          <span className="font-mono text-[11px] text-stone-300">
            {masterRealmMet
              ? `消耗：器胚碎片 ${masterCfg.fragments} · 灵石 ${masterCfg.gold}`
              : `境界门禁：需渡过【${masterTier === 'legendary' ? '第二劫' : '第一劫'}】或达${masterTier === 'legendary' ? '开光境（Lv.120）' : '筑基境（Lv.40）'}方可启炉`}
          </span>
          <button
            type="button"
            disabled={!canMasterForge}
            onClick={() => {
              const res = forgeMasterEquipment(
                player,
                masterSlot,
                masterTier,
                desiredT3 || undefined,
                desiredSetId || undefined,
              );
              if (res.ok) {
                setPlayer(res.state);
                if (res.item) setCraftedId(res.item.id);
              }
              pushNotice(res.message);
            }}
            className={
              canMasterForge
                ? 'btn-gilt min-h-[36px] px-4 py-2 text-xs font-semibold'
                : 'min-h-[36px] cursor-not-allowed rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2 text-xs text-stone-500'
            }
          >
            {!masterRealmMet
              ? `待${masterTier === 'legendary' ? '第二劫' : '第一劫'}启炉`
              : fragments < masterCfg.fragments || player.gold < masterCfg.gold
                ? `差 ${[
                    fragments < masterCfg.fragments ? `${masterCfg.fragments - fragments} 器胚碎片` : '',
                    player.gold < masterCfg.gold ? `${masterCfg.gold - player.gold} 灵石` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}`
                : `✦ 立即${masterCfg.label}`}
          </button>
        </div>
        {craftedItem ? <ForgeResult key={`${craftedItem.id}-${recipient}`} player={player} item={craftedItem} setPlayer={setPlayer} preferredTarget={recipient} /> : null}
      </div>
    ) : (
    <div className="forge-workspace">
    <div className="forge-catalog">
    <div className="forge-catalog-heading"><strong>配方目录</strong><span>来源特色 · 套装补缺</span></div>
    <div className="forge-recipe-browser">
      <div className="forge-source-tabs" aria-label="锻造分类">{sources.map(def => <button type="button" key={def.id}
        aria-pressed={source === def.id} onClick={() => { setSource(def.id); setTarget(defaultTarget(def.id)); setCraftedId(undefined); }}>{forgeSourceLabel(def.id, preset)}</button>)}</div>
      <div className="forge-recipe-grid" aria-label="锻造配方">
        {signatures.map(def => <button type="button" key={def.id} aria-pressed={target === def.id} onClick={() => { setTarget(def.id); setCraftedId(undefined); }}>
          <EquipmentArt slot={def.slot} preset={preset} itemName={def.name} /><strong>{def.name}</strong><small>固定特技 · {SIGNATURE_FORGE_COST}碎片</small></button>)}
        {SET_DEFS.map(def => <button type="button" key={def.id} aria-pressed={target === def.id} onClick={() => {
          setTarget(def.id);
          setCraftedId(undefined);
          setSlot(setForgePlan(player, recipient, def.id)?.suggestedSlot ?? 'weapon');
        }}>
          <EquipmentArt slot="chest" preset={preset} /><strong>{def.name}套装</strong><small>本人穿戴 {setForgePlan(player, recipient, def.id)?.count ?? 0} 件 · {SET_FORGE_COST}碎片</small></button>)}
      </div>
    </div>
    </div>
    <div className="forge-outcome" aria-label="锻造成品预览">
    <header className="forge-outcome-heading">
      <div className="forge-outcome-icon"><EquipmentArt slot={signature?.slot ?? slot} preset={preset} itemName={signature?.name} size="detail" /></div>
      <div><span>{craftedItem ? '成品已入囊' : '成品预览 · 未制作'}</span><h3>{signature?.name ?? `${set?.name ?? ''} · ${SLOT_NAMES[slot]}`}</h3>
        <p><EquipmentRarityBadge rarity="uncommon" /> <span>{SLOT_NAMES[signature?.slot ?? slot]} · 副属性随机</span></p></div>
    </header>
    <label className="forge-recipient">为谁补缺<select aria-label="锻造补缺角色" value={recipient} onChange={event => {
      setRecipient(event.target.value); setCraftedId(undefined);
      if (set) setSlot(setForgePlan(player, event.target.value, set.id)?.suggestedSlot ?? 'weapon');
    }}>{party.map(id => <option key={id} value={id}>{unitDisplayName(player, id)}</option>)}</select></label>
      {set ? <p className="forge-slot-legend">部位选择 <span>✓ 已穿 · 囊 行囊可用</span></p> : null}
      <div className="forge-slot-grid" aria-label="锻造槽位">{(signature ? [signature.slot] : CORE_EQUIP_SLOTS).map(id =>
        <button type="button" key={id} aria-pressed={(signature?.slot ?? slot) === id} disabled={Boolean(signature)}
          className={signature ? 'cursor-default opacity-80' : undefined}
          onClick={() => { setSlot(id); setCraftedId(undefined); }}>{SLOT_NAMES[id]}{signature ? ' · 固定'
            : plan?.slots.find(row => row.slot === id)?.equipped ? <span aria-hidden="true"> ✓</span>
            : plan?.slots.find(row => row.slot === id)?.availableId ? <span aria-hidden="true"> 囊</span> : null}</button>)}</div>
    <p className="forge-outcome-effect">{signature ? `${signature.hint} ${signatureDescription(signature.id)}`
      : set ? `${set.blurb}：${set.bonuses.map(bonus => bonus.label).join(' / ')}` : ''}</p>
    {plan && selectedSlot ? <div className="forge-set-plan" aria-label="本人套装补缺预览">
      <strong>{unitDisplayName(player, recipient)} · {set!.name} {plan.count} → {selectedSlot.countAfter} 件</strong>
      <p>{selectedSlot.equipped ? '这个部位已穿同套装，再做不会增加件数。'
        : selectedSlot.gainedBonuses.length ? `穿上后激活 ${selectedSlot.gainedBonuses.join('、')}` : '尚未跨过套装门槛；2件、4件分别生效。'}</p>
      {selectedSlot.lostBonuses.length ? <p className="forge-loss">替换将失去 {selectedSlot.lostBonuses.join('、')}</p> : null}
      {selectedSlot.availableId ? <button type="button" className="stage-text-link" onClick={() => setCraftedId(selectedSlot.availableId)}>行囊已有此部位 · 查看比较</button> : null}
    </div> : null}
    <p className="equipment-forge-rules">{set && owned?.has(slot) && !selectedSlot?.equipped && !selectedSlot?.availableId
      ? '该部位已有队友穿戴或暂不能穿戴，未计入可用行囊。' : '精良成品，副属性随机；换装可能损失面板或器纹，不改变秘境掉落。'}</p>
    <div className="forge-cost-line"><span>本次消耗</span><b>器胚碎片 {cost}</b><small>持有 {fragments}</small></div>
    <div className="equipment-forge-actions"><button type="button" disabled={Boolean(reason)}
      className={reason ? '!border-white/10 !bg-white/[0.03] !text-stone-500 cursor-not-allowed min-h-[36px]' : 'min-h-[36px]'}
      onClick={() => {
      const result = forgeSourceEquipment(player, source, signature?.slot ?? slot,
        signature ? { signatureId: signature.id } : set ? { setId: set.id } : {});
      setPlayer(result.state);
      pushNotice(result.message);
      if (result.ok && result.item) setCraftedId(result.item.id);
    }}>{reason
      ? fragments < cost
        ? `器胚碎片不足（差 ${cost - fragments}）`
        : reason
      : `锻造 · ${cost} 器胚碎片`}</button></div>
    {reason ? <p role="status" className="equipment-forge-rules">{reason}</p> : null}
    {craftedItem && <ForgeResult key={`${craftedItem.id}-${recipient}`} player={player} item={craftedItem} setPlayer={setPlayer} preferredTarget={recipient} />}
    </div>
    </div>
    )}
  </section>;
}

function ForgeResult({ player, item, setPlayer, preferredTarget }: { player: PlayerState; item: Equipment;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>; preferredTarget: string }) {
  const party = Object.keys(player.formation);
  const [member, setMember] = useState(() => party.includes(preferredTarget) ? preferredTarget : medicWearerHint(player, item) ?? party.find(id =>
    equipmentFitPreview(player, id, item.id)?.safeReferenceUpgrade) ?? party[0]);
  const worn = party.find(id => player.characterEquip?.[id]?.[item.slot] === item.id);
  const blocked = member && equipmentWearReason(player, item, member);
  return <div className="forge-ready">
    <div className="stage-forge-result equip-rarity-surface" style={equipmentRarityStyle(item.rarity)} data-rarity={item.rarity} role="status">
      <EquipmentArt slot={item.slot} preset={resolveWorldPreset(player)} itemName={item.name} size="detail" className="equip-rarity-art" />
      <div><EquipmentRarityBadge rarity={item.rarity} /><p>成品比较 · {equipmentDisplayName(item)}<small>{worn ? `${unitDisplayName(player, worn)}已穿戴` : '已存入行囊 · 比较后再决定是否装备'}</small></p></div>
    </div>
    {!worn && member && <>
      <EquipmentFitPanel player={player} item={item} target={member} />
      <div className="forge-wear">
        <select aria-label="成品比较角色" value={member} onChange={e => setMember(e.target.value)}>
          {party.map(id => <option key={id} value={id}>{unitDisplayName(player, id)}</option>)}
        </select>
        <button type="button" disabled={!!blocked} onClick={() => setPlayer(p =>
          equipmentWearReason(p, item, member) ? p : equipItem(p, item.id, member))}>
          {blocked || `装备给${unitDisplayName(player, member)}`}
        </button>
      </div>
    </>}
  </div>;
}
