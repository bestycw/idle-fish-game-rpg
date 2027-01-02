import {
  CORE_EQUIP_SLOTS, ENHANCE_MAX, ENHANCE_INHERIT_GOLD, SLOT_NAMES, displayPartyPower, displayStat, formatAffixLine, formatPower, getSetDef, getT3Def, isScaledStatKey, itemBonuses, isItemWorn, inheritEnhance, previewEnhanceTo, tryEnhanceTo,
  tItem, resolveWorldPreset, type PlayerState, type Rarity,
} from '@moyu/game-core';
import { playSfx } from '@/lib/sfx';
import { useState } from 'react';
import { EquipmentArt } from '@/components/game/EquipmentArt';
import { ResourceArt } from '@/components/game/ItemArt';
import { EquipmentRarityBadge } from '@/components/game/EquipmentRarityBadge';
import { equipmentDisplayName, equipmentRarityStyle } from '@/lib/equipmentRarity';
import { unitDisplayName } from '@/lib/unitName';

const RARITY_ORDER: Record<Rarity, number> = {
  legendary: 5,
  epic: 4,
  rare: 3,
  uncommon: 2,
  common: 1,
};

function wearerNameForItem(player: PlayerState, itemId: string): string | null {
  for (const [tid, slots] of Object.entries(player.characterEquip ?? {})) {
    if (Object.values(slots ?? {}).includes(itemId)) {
      return unitDisplayName(player, tid);
    }
  }
  return null;
}

export function EnhanceWorkbench({ player, setPlayer, pushNotice }: {
  player: PlayerState; setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>; pushNotice: (message: string) => void;
}) {
  const preset = resolveWorldPreset(player);
  const goldName = tItem('gold', preset), stoneName = tItem('enhance_stone', preset);
  const [selectedId, setSelectedId] = useState('');
  const [mode, setMode] = useState<'enhance' | 'inherit'>('enhance');
  const [targetId, setTargetId] = useState('');
  const [flashTick, setFlashTick] = useState(0);
  const items = player.inventory
    .filter((item) => CORE_EQUIP_SLOTS.includes(item.slot))
    .sort((a, b) => {
      // 优先置顶「当前已穿戴」器物，彻底杜绝默认选中未穿戴行囊装误花淬灵石却战力 +0！
      const wornDiff = Number(isItemWorn(player, b.id)) - Number(isItemWorn(player, a.id));
      if (wornDiff !== 0) return wornDiff;
      const rarityDiff = (RARITY_ORDER[b.rarity] ?? 0) - (RARITY_ORDER[a.rarity] ?? 0);
      if (rarityDiff !== 0) return rarityDiff;
      return (b.itemLevel ?? 1) - (a.itemLevel ?? 1) || b.enhanceLevel - a.enhanceLevel;
    });
  const selected = items.find(item => item.id === selectedId) ?? items[0];
  if (!selected) return <p className="stage-empty">暂无装备。先去山海秘境收获第一件装备。</p>;
  const targets = items.filter(item => item.slot === selected.slot && item.id !== selected.id && item.enhanceLevel < selected.enhanceLevel);
  const target = targets.find(item => item.id === targetId) ?? targets[0];
  const milestone = Math.min(ENHANCE_MAX, (Math.floor(selected.enhanceLevel / 5) + 1) * 5);
  const once = previewEnhanceTo(player, selected.id, selected.enhanceLevel + 1);
  const batch = previewEnhanceTo(player, selected.id, milestone);
  const beforeItem = mode === 'inherit' ? target : selected;
  const afterItem = beforeItem ? { ...beforeItem, enhanceLevel: mode === 'inherit' ? selected.enhanceLevel : milestone } : undefined;
  const before = beforeItem ? itemBonuses(beforeItem) : null;
  const after = afterItem ? itemBonuses(afterItem) : null;
  const rows = (['atk', 'def', 'res', 'maxHp', 'spd'] as const).filter(key => before && after && (before[key] || after[key]));
  const labels = { atk: '攻击', def: '防御', res: '灵防', maxHp: '生命', spd: '身法' };
  const upgrade = (level: number) => setPlayer(state => {
    const beforePwr = displayPartyPower(state);
    const result = tryEnhanceTo(state, selected.id, level);
    if (result.ok) {
      playSfx('win');
      setFlashTick((n) => n + 1);
      const deltaPwr = Math.max(0, displayPartyPower(result.state) - beforePwr);
      pushNotice(deltaPwr > 0 ? `✦ ${result.message} 全队战力 +${formatPower(deltaPwr)}！` : `✦ ${result.message}`);
    } else {
      pushNotice(result.message);
    }
    return result.state;
  });
  const isMaxed = selected.enhanceLevel >= ENHANCE_MAX;
  const stonesOwned = player.enhanceStones ?? 0;
  const goldShortOnce = !once.ready ? Math.max(0, once.gold - player.gold) : 0;
  const stoneShortOnce = !once.ready ? Math.max(0, once.stones - stonesOwned) : 0;
  const goldShortBatch = !batch.ready ? Math.max(0, batch.gold - player.gold) : 0;
  const stoneShortBatch = !batch.ready ? Math.max(0, batch.stones - stonesOwned) : 0;
  const inheritReason = selected.enhanceLevel <= 0 ? '来源尚未强化。' : !target ? '没有强化更低的同槽位目标。' : player.gold < ENHANCE_INHERIT_GOLD ? `还缺继承费用：${goldName}${ENHANCE_INHERIT_GOLD}。` : '';
  return <section className="enhance-workbench" aria-label="装备强化工作台">
    <aside className="enhance-directory">
      <header><strong>装备目录</strong><span>{items.length} 件</span></header>
      <div>{items.map(item => <button type="button" key={item.id} aria-pressed={item.id === selected.id}
        data-equip-id={item.id}
        aria-label={`加工${equipmentDisplayName(item)}`} style={equipmentRarityStyle(item.rarity)}
        onClick={() => { setSelectedId(item.id); setTargetId(''); }}>
        <EquipmentArt slot={item.slot} preset={preset} itemName={item.name} /><span><b>{equipmentDisplayName(item)}</b><small>{SLOT_NAMES[item.slot]} · {wearerNameForItem(player, item.id) ?? (isItemWorn(player, item.id) ? '已穿戴' : '行囊')}</small></span>
        <i>+{item.enhanceLevel}</i>
      </button>)}</div>
    </aside>
    <div className="enhance-anvil">
      <nav className="stage-subnav" aria-label="加工方式">
        <button type="button" aria-pressed={mode === 'enhance'} onClick={() => setMode('enhance')}>强化</button>
        <button type="button" aria-pressed={mode === 'inherit'} onClick={() => setMode('inherit')}>继承</button>
      </nav>
      <div
        key={`anvil-${selected.id}-${flashTick}`}
        className={`enhance-art equip-rarity-surface transition-all ${flashTick > 0 ? 'reveal-up ring-2 ring-amber-400/75 shadow-[0_0_24px_rgba(245,158,11,0.35)]' : ''}`}
        style={equipmentRarityStyle(selected.rarity)}
      >
        <EquipmentArt slot={selected.slot} preset={preset} itemName={selected.name} size="detail" /><div><EquipmentRarityBadge rarity={selected.rarity} />
          <h3>{equipmentDisplayName(selected)}</h3><p>{SLOT_NAMES[selected.slot]} · 当前强化 <b>+{selected.enhanceLevel}</b></p></div>
      </div>
      <div className="enhance-milestones" aria-label="强化进度">{[0, 5, 10, 15].map(level =>
        <span key={level} className={selected.enhanceLevel >= level ? 'complete' : ''}>+{level}</span>)}</div>
      {mode === 'inherit' ? <div className="enhance-targets"><strong>选择继承目标 · 同槽位</strong>
        {targets.length ? <div>{targets.map(item => <button type="button" key={item.id} aria-pressed={item.id === target?.id}
          data-equip-id={item.id}
          onClick={() => setTargetId(item.id)}>{equipmentDisplayName(item)} <small className="text-stone-400">({wearerNameForItem(player, item.id) ?? '行囊'})</small> <b>+{item.enhanceLevel}</b></button>)}</div>
          : <p className="stage-help">请先选择已强化（≥+1）的同槽位源装备。</p>}</div> : null}
      {mode === 'enhance' && isMaxed ? (
        <section
          aria-label="强化满级印章"
          className="rounded-xl border border-amber-400/55 bg-gradient-to-br from-amber-500/18 via-[#192329]/95 to-[#0f191f]/98 px-4 py-4 text-center space-y-2.5 shadow-[0_0_24px_rgba(245,158,11,0.16)]"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-500/20 px-3 py-0.5 font-mono text-[11px] font-bold text-amber-200">
            ✦ 已臻化境 · 满级 +{ENHANCE_MAX}
          </div>
          <p className="text-xs text-stone-200">
            此装备基础属性已淬炼至极境。后续获得更高品阶同槽位装备时，可无损转移全部强化等级。
          </p>
          <button
            type="button"
            onClick={() => setMode('inherit')}
            className="btn-jade btn-jade--gold px-4 py-1.5 text-xs font-semibold"
          >
            前往强化继承 →
          </button>
        </section>
      ) : before && after ? <section className="enhance-preview" aria-label="加工属性预览">
        <header><strong>{mode === 'inherit' ? '目标继承后' : `强化至 +${milestone} 后`}</strong><span>阶段目标 · 保留原有词缀</span></header>
        <div>{rows.map(key => {
          const bVal = isScaledStatKey(key) ? displayStat(before[key]) : before[key];
          const aVal = isScaledStatKey(key) ? displayStat(after[key]) : after[key];
          const isBase = Boolean(beforeItem && key in beforeItem.baseStats && (beforeItem.baseStats[key] ?? 0) > 0);
          return <p key={key} data-upgrade-stat={key}><span>{labels[key]}</span><b>{bVal}</b><i>→</i>
            <b>{aVal}</b><small>{aVal > bVal ? `+${aVal - bVal}` : isBase ? '取整后不变' : '词缀不变'}</small></p>;
        })}</div>
        {selected.setId || selected.effectAffixId || selected.affixes.length > 0 ? (
          <div className="mt-2 space-y-1 border-t border-white/[0.08] pt-2 text-[11px] text-stone-300">
            {selected.setId ? (
              <div className="text-emerald-200/90">套装：{getSetDef(selected.setId)?.name ?? selected.setId}</div>
            ) : null}
            {selected.effectAffixId ? (
              <div className="text-amber-200">
                ✦ 特技·{getT3Def(selected.effectAffixId)?.name ?? selected.effectAffixId}：{getT3Def(selected.effectAffixId)?.description}
              </div>
            ) : null}
            {selected.affixes.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 text-[10px] text-stone-400">
                {selected.affixes.map((af, i) => (
                  <span key={`${af.defId}-${i}`} className="rounded bg-white/[0.05] px-1.5 py-0.5">
                    {formatAffixLine(af).line}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </section> : null}
      {mode === 'enhance' && !isMaxed ? <div className="enhance-actions">
        <button
          type="button"
          className={batch.ready ? 'stage-primary' : 'stage-ghost !border-rose-400/45 !bg-[#1a2228]/90 !text-stone-200 cursor-not-allowed'}
          disabled={!batch.ready}
          onClick={() => upgrade(milestone)}
        >
          <span>强化至 +{milestone}</span>
          <small className="resource-with-label !flex-wrap !whitespace-normal">
            <span className={goldShortBatch > 0 ? 'font-semibold text-rose-300' : ''}>
              {batch.gold}{goldName}
            </span>
            {' · '}
            <ResourceArt itemId="enhance_stone" preset={preset} />
            <span className={stoneShortBatch > 0 ? 'font-semibold text-rose-300' : ''}>
              {batch.stones}{stoneName}
            </span>
          </small>
        </button>
        <button
          type="button"
          className={once.ready ? (batch.ready ? 'stage-ghost' : 'stage-primary') : 'stage-ghost !border-rose-400/45 !bg-[#1a2228]/90 !text-stone-200 cursor-not-allowed'}
          disabled={!once.ready}
          onClick={() => upgrade(selected.enhanceLevel + 1)}
        >
          <span>强化一次</span>
          <small className="resource-with-label !flex-wrap !whitespace-normal">
            <span className={goldShortOnce > 0 ? 'font-semibold text-rose-300' : ''}>
              {once.gold}{goldName}
            </span>
            {' · '}
            <ResourceArt itemId="enhance_stone" preset={preset} />
            <span className={stoneShortOnce > 0 ? 'font-semibold text-rose-300' : ''}>
              {once.stones}{stoneName}
            </span>
          </small>
        </button>
        {!once.ready ? (
          <p role="status" className="text-rose-200/95">
            {`单次缺口：${[
              goldShortOnce > 0 ? `${goldName}缺 ${goldShortOnce}` : '',
              stoneShortOnce > 0 ? `${stoneName}缺 ${stoneShortOnce}` : '',
            ].filter(Boolean).join(' · ') || once.reason}`}
            {!batch.ready && (goldShortBatch !== goldShortOnce || stoneShortBatch !== stoneShortOnce)
              ? ` ｜ 冲 +${milestone} 缺：${[
                  goldShortBatch > 0 ? `${goldName}${goldShortBatch}` : '',
                  stoneShortBatch > 0 ? `${stoneName}${stoneShortBatch}` : '',
                ].filter(Boolean).join(' · ')}`
              : ''}
          </p>
        ) : !batch.ready ? (
          <p role="status" className="text-amber-200/90">
            冲 +{milestone} 还差 {[
              goldShortBatch > 0 ? `${goldShortBatch} ${goldName}` : '',
              stoneShortBatch > 0 ? `${stoneShortBatch} ${stoneName}` : '',
            ].filter(Boolean).join(' · ')}（可先点「强化一次」）
          </p>
        ) : (
          <p>
            100%成功 · 当前基础属性 +{selected.enhanceLevel * 12}%（每级 +12%{milestone > selected.enhanceLevel ? `，+${milestone} 达 +${milestone * 12}%` : ''}）· 词缀保持不变
          </p>
        )}
      </div> : mode === 'inherit' ? <div className="enhance-actions">
        <button type="button" className={inheritReason ? 'stage-ghost !border-white/15 !text-stone-300/80 cursor-not-allowed' : 'stage-primary'} disabled={Boolean(inheritReason)} onClick={() => target && setPlayer(state => {
          const result = inheritEnhance(state, selected.id, target.id);
          pushNotice(result.message); return result.state;
        })}>继承强化 <small>{goldName}{ENHANCE_INHERIT_GOLD} · 不销毁装备</small></button>
        {targets.length > 0 || !inheritReason ? (
          <p role="status">{inheritReason || `来源回到+0，目标变为+${selected.enhanceLevel}。不覆盖更高强化，仅转移强化等级，保留原有词缀。`}</p>
        ) : null}
      </div> : null}
    </div>
  </section>;
}
