import {
  SLOT_NAMES, characterPower, displayCharacterPower, displayStat, equipItem, formatStat, isScaledStatKey, placeUnit, getTemplate, toggleEquipmentFavorite, equipmentFitPreview, getT3Def, itemBonuses, medicWearerHint,
  settlementGrantRows, tItem, resolveWorldPreset, type BattleSettlement, type PlayerState,
  buildPlayerParty, canTriggerHuntEffect, huntPracticeTarget, isContentUnlocked, tGearDungeonName,
  equipmentSignatureRoll, listEffectAffixLines, formatAffixLine, wildAffix, type Equipment, tryRuleItem, listRuleItemTrials, compareRuleTrial, RETURN_ARROW, arrowName, ARROW_VARIANTS,
} from '@moyu/game-core';
import { useEffect, useRef, useState } from 'react';
import { EquipTooltip } from '../inventory/EquipTooltip';
import { EquipmentArt } from '@/components/game/EquipmentArt';
import { ResourceArt } from '@/components/game/ItemArt';
import { equipmentDisplayName, equipmentRarityLabel, equipmentRarityStyle } from '@/lib/equipmentRarity';
import { EquipmentRarityBadge } from '@/components/game/EquipmentRarityBadge';
import { equipmentDeltaRows, equipmentWearReason } from '@/lib/equipmentComparison';
import { EquipmentFitPanel, GearLinkLine } from '@/components/game/EquipmentFitPanel';

function LootStats({ item }: { item: Equipment }) {
  if (item.ruleId === 'return_arrow') return <span className="pass-loot-stats"><b>{arrowName(item.arrowVariant)}</b></span>;
  const mark = wildAffix(item);
  if (mark) return <span className="pass-loot-stats"><b>{mark.name}</b><span className="whitespace-nowrap">{formatAffixLine(mark).valueText.replace('.0%', '%')}</span></span>;
  const roll = equipmentSignatureRoll(item);
  const affixes = [...(item.rareAffixes ?? []), ...item.affixes];
  const best = affixes.find(a => a.max != null && a.min != null && a.max > a.min && a.value === a.max);
  const affix = best ?? affixes[0];
  const label = affix ? affix.name + formatAffixLine(affix).valueText : '';
  const base = Object.entries(itemBonuses(item)).find(([, value]) => value);
  const basic = base ? ({ atk: '攻', def: '防', maxHp: '命', res: '灵防', spd: '速' } as Record<string, string>)[base[0]] : '';
  if (roll) return <span className="pass-loot-stats">{roll.label} {roll.value}{roll.unit}</span>;
  const primary = basic && base
    ? basic + '+' + (isScaledStatKey(base[0]) ? displayStat(base[1]) : base[1])
    : SLOT_NAMES[item.slot];
  return <span className="pass-loot-stats">{best && <b>满</b>}{label || primary}</span>;
}

/** 奖励在战斗结束时已经到账；此处只检视与穿戴，不再次发奖。 */
export function LootStage({ player, settlement, setPlayer, onTrySource, outfitAction, suggestedGear, onRecruit }: {
  player: PlayerState;
  settlement: BattleSettlement;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onTrySource?: (dungeonId: string) => void;
  outfitAction?: React.ReactNode;
  suggestedGear?: PlayerState['characterEquip'];
  onRecruit?: () => void;
}) {
  const preset = resolveWorldPreset(player);
  const items = settlement.equipment ? [settlement.equipment, ...settlement.bonusEquipment] : settlement.bonusEquipment;
  const [selectedId, setSelectedId] = useState<string>();
  const [target, setTarget] = useState('hero');
  const [feedback, setFeedback] = useState('');
  const [trial, setTrial] = useState<ReturnType<typeof tryRuleItem>>();
  const [trials, setTrials] = useState<ReturnType<typeof listRuleItemTrials>>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const index = items.findIndex(entry => entry.id === selectedId);
  const selected = items[index];
  const ownerOf = (gear: PlayerState['characterEquip'], entry: Equipment) =>
    Object.keys(gear ?? {}).find(id => player.roster[id]?.owned && gear?.[id]?.[entry.slot] === entry.id);
  const inspect = (entry: Equipment) => {
    setTrial(undefined);
    setTrials([]);
    setSelectedId(entry.id);
    setTarget(ownerOf(player.characterEquip, entry) ?? medicWearerHint(player, entry) ?? ownerOf(suggestedGear, entry) ?? target);
    setFeedback('');
  };
  useEffect(() => {
    const sheet = dialog.current;
    if (!sheet) return;
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
  }, [selected?.id]);
  const item = selected ? player.inventory.find(entry => entry.id === selected.id) ?? selected : undefined;
  const owned = Object.entries(player.roster).filter(([, progress]) => progress.owned);
  const grants = settlementGrantRows(settlement);
  const exp = settlement.partyExpRows ?? [];
  const equalExp = exp.length > 0 && exp.every(row => row.expGained === exp[0].expGained);
  const levels = exp.filter(row => row.leveledUp);
  const currentId = item ? player.characterEquip?.[target]?.[item.slot] : undefined;
  const current = player.inventory.find(entry => entry.id === currentId);
  const trialParty = player.battleSession?.ruleTrials?.find(row => row.itemId === item?.id)?.formation;
  const originalVerdict = trial && compareRuleTrial(trial.before, trial.after);
  const move = trial?.move && !originalVerdict?.favorable &&
    compareRuleTrial(trial.move.control, trial.move).favorable &&
    compareRuleTrial(trial.before, trial.move).favorable ? trial.move : undefined;
  const control = move?.control ?? trial?.before;
  const result = move ?? trial?.after;
  const verdict = control && result ? compareRuleTrial(control, result) : undefined;
  const changes = item ? equipmentDeltaRows(item, current) : [];
  const blocked = item ? equipmentWearReason(player, item, target) : '';
  const fit = item && !blocked ? equipmentFitPreview(player, target, item.id) : null;
  const effect = item?.effectAffixId ? getT3Def(item.effectAffixId) : undefined;
  const roll = item && equipmentSignatureRoll(item);
  const wornRoll = current && current.id !== item?.id && current.effectAffixId === item?.effectAffixId ? equipmentSignatureRoll(current) : undefined;
  const peers = item && roll ? items.filter(other => other.id !== item.id && other.name === item.name)
    .map(other => equipmentSignatureRoll(other)?.value ?? 0).filter(Boolean) : [];
  const practice = huntPracticeTarget(item?.effectAffixId);
  const canPractice = practice && onTrySource && isContentUnlocked(player, 'dungeon', practice);
  const effectId = item?.effectAffixId;
  const eligible = canPractice && item && effectId ? buildPlayerParty(player)
    .filter(unit => canTriggerHuntEffect(unit, effectId) && !equipmentWearReason(player, item, unit.templateId))
    .map(unit => unit.name) : [];
  return <section className="stage-loot-result" aria-label="战斗收获">
    {items.length ? <><header className="loot-heading"><strong>装备入袋 · {items.length} 件</strong><span>点装备比较</span></header>
    <div className="stage-loot-select pass-loot-grid" aria-label="本批掉落 · 选择装备查看">
      {items.map(entry => {
        const quality = equipmentSignatureRoll(entry)?.quality;
        const name = equipmentDisplayName(entry);
        const rarity = equipmentRarityLabel(entry.rarity);
        const wearer = ownerOf(player.characterEquip, entry);
        const suggested = !wearer && ownerOf(suggestedGear, entry);
        const favorite = player.inventory.find(e => e.id === entry.id)?.favorite;
        return <button type="button" key={entry.id} aria-haspopup="dialog"
        data-rarity={entry.rarity} style={equipmentRarityStyle(entry.rarity)}
        className="equip-rarity-surface" onClick={() => inspect(entry)}>
        <EquipmentArt slot={entry.slot} preset={preset} itemName={entry.name} className="equip-rarity-art" />
        <span className="equip-loot-name equip-rarity-name">{name}</span>
        <small>{wearer ? `${getTemplate(wearer)?.name}已穿戴` : <>
          {suggested && <b className="loot-up" aria-label={`推荐给${getTemplate(suggested)?.name}`}>↑</b>}
          {favorite && <b className="loot-star" aria-label="已收藏">★</b>}
          <LootStats item={entry} />
        </>}</small>
        {(entry.firstNamedDrop || quality) && <span className="loot-roll-badges">
          {entry.firstNamedDrop && <i>首获</i>}{quality && <i>{quality}</i>}
        </span>}
        {!name.includes(rarity) && <span className="loot-grade">{rarity}</span>}
      </button>})}
    </div>{outfitAction}</> : null}
    {item && <dialog ref={dialog} className="loot-sheet" aria-label="装备比较" onClose={() => setSelectedId(undefined)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <header><button type="button" onClick={() => dialog.current?.close()}>‹ 返回收获</button>
        {items.length > 1 && <nav aria-label="切换掉落">
          <button type="button" aria-label="上一件" disabled={index === 0} onClick={() => inspect(items[index - 1])}>‹</button>
          {index + 1} / {items.length}
          <button type="button" aria-label="下一件" disabled={index === items.length - 1} onClick={() => inspect(items[index + 1])}>›</button>
        </nav>}
      </header>
      <div className="stage-loot-showcase">
      <div className="stage-loot-focus equip-rarity-name" style={equipmentRarityStyle(item.rarity)} data-rarity={item.rarity} key={item.id}>
        <span><EquipmentRarityBadge rarity={item.rarity} /> · {SLOT_NAMES[item.slot]}</span>
        <div className="stage-loot-ring" aria-hidden="true" /><EquipmentArt slot={item.slot} preset={preset} itemName={item.name} size="detail" className="equip-rarity-art" /><h3>{equipmentDisplayName(item)}</h3><p>品阶 {item.itemLevel} · 强化 +{item.enhanceLevel}</p>
      </div>
      <div className="stage-loot-detail">
        <div className="stage-loot-compare"><label>比较角色<select aria-label="掉落比较角色" value={target} onChange={event => { setTarget(event.target.value); setFeedback(''); setTrial(undefined); setTrials([]); }}>
          {owned.map(([id]) => <option key={id} value={id}>{getTemplate(id)?.name ?? id}</option>)}</select></label>
          <p>{currentId === item.id ? '当前已穿戴' : current ? `替换 ${equipmentDisplayName(current)}` : '同槽未装备'}{fit && !fit.alreadyWorn ? <strong className={fit.powerDelta > 0 ? 'stage-positive' : fit.powerDelta < 0 ? 'stage-negative' : ''}> · 个人参考分 {fit.powerDelta > 0 ? '+' : ''}{fit.powerDelta}</strong> : null}</p>
          {fit?.gainedSets.map(set => <p className="stage-positive" key={set.id}>激活 {set.label}</p>)}
          {fit?.lostSets.map(set => <p className="stage-negative" key={set.id}>失去 {set.label}</p>)}
          {fit?.lostEffects.map(old => <p className="stage-negative" key={old.id}>失去器纹 · {old.name}</p>)}
          {current?.ruleId && !item.ruleId && <p className="stage-negative">失去应弦 · 同列破盾回射</p>}
          {item.ruleId === 'return_arrow' && <div className="arrow-trial">
            <strong>{arrowName(item.arrowVariant)} · {item.ruleSource && tGearDungeonName(item.ruleSource,preset)}</strong>
            {current?.arrowVariant && current.arrowVariant!==item.arrowVariant && <p className="stage-negative">换下 {arrowName(current.arrowVariant)}</p>}
            {!trial && <p className="rule-trial-hint">面板分不能代替实战，试穿看看谁用得上。</p>}
            {trialParty && <button type="button" className="rule-trial-start" onClick={() => {
              const rows = listRuleItemTrials(player, item.id);
              const available = rows.filter(row => !equipmentWearReason(player, item, row.target));
              const preferred = available.find(row => row.target === target && row.verdict.favorable)
                ?? available.find(row => row.verdict.favorable)
                ?? available.find(row => row.moveVerdict?.favorable && row.trial.move &&
                  compareRuleTrial(row.trial.before, row.trial.move).favorable)
                ?? rows.find(row => row.target === target) ?? rows[0];
              setTrials(rows);
              setTrial(preferred?.trial);
              if (preferred) setTarget(preferred.target);
            }}>{trial ? '重新试穿' : '试穿上阵伙伴'} · 0 体力 ›</button>}
            {trial && result && control && verdict && <div className="rule-trial-result" data-kind={verdict.kind} role="status">
              <strong>{getTemplate(target)?.name} · {verdict.label}</strong>
              {move && <p>换到 {move.slot} 号后，对比同格原装与新装</p>}
              <div className="rule-trial-score">
                <span>原装 <b>{control.won ? '胜' : '负'}</b> · {control.turns} 回合</span>
                <i aria-hidden="true">→</i>
                <span>试穿 <b>{result.won ? '胜' : '负'}</b> · {result.turns} 回合</span>
              </div>
              <p>{result.shots ? `应弦 ${result.shots} 次 · 伤害 ${formatStat(result.damage)}` : '本场未触发应弦'}
                {result.flows > 0 && ` · 队伍逆流 ${result.flows} 次 · 灵伤 ${formatStat(result.flowDamage)}`}</p>
              {!verdict.favorable && <small>可保留原装；本场触发不代表下场更强。</small>}
              <small>掉落当场模拟 · 不扣体力、不发奖励</small>
            </div>}
            <details className="rule-trial-details"><summary>{trials.length ? `伙伴对照 ${trials.length} 人 · 规则详情` : '规则与触发条件'}</summary>
              {trials.length > 0 && <div className="rule-trial-recipients" aria-label="试穿伙伴对照">
                {trials.map(row => <button type="button" key={row.target} aria-pressed={target === row.target}
                  onClick={() => { setTarget(row.target); setTrial(row.trial); setFeedback(''); }}>
                  <b>{getTemplate(row.target)?.name}</b><span>{row.verdict.label}</span>
                </button>)}
              </div>}
              {trial && <p>当场个人面板分 {trial.powerDelta > 0 ? '+' : ''}{trial.powerDelta}；回合对照才是本场结果。</p>}
              {result?.extra && <p>{result.extra}</p>}
              {move && <p>原位试穿 {trial?.after.won ? '胜' : '负'} · {trial?.after.turns} 回合；上方比较同时调整了站位，仍需手动应用。</p>}
              {item.arrowVariant && <p>{ARROW_VARIANTS[item.arrowVariant]?.hint}</p>}
              <p>{RETURN_ARROW.hint}</p>
            </details>
            {move && !blocked && player.formation[target] === move.from && !Object.values(player.formation).includes(move.slot) &&
              <button type="button" className="arrow-apply" onClick={() => {
                const equipped = currentId === item.id ? player : equipItem(player,item.id,target);
                if (equipped.characterEquip?.[target]?.weapon !== item.id) return;
                const moved = placeUnit(equipped,target,move.slot);
                if (moved.formation[target] !== move.slot) return;
                setPlayer(moved);
                setTrial(undefined);
                setFeedback(`${getTemplate(target)?.name}已装备应弦，移到 ${move.slot} 号位。`);
              }}>{currentId === item.id ? '移到' : '装备并换到'} {move.slot} 号位 ›</button>}
          </div>}
          <div className="loot-equip-actions">
          <button type="button" className="stage-text-link" aria-pressed={Boolean(item.favorite)}
            onClick={() => setPlayer(previous => toggleEquipmentFavorite(previous, item.id))}>
            {item.favorite ? '★ 取消收藏' : '☆ 收藏保护'}
          </button>
          <button type="button" className="stage-primary" disabled={Boolean(blocked) || currentId === item.id} onClick={() => {
            const next = equipItem(player, item.id, target);
            const message = next === player ? '未能装备，请检查条件。' : `已为${getTemplate(target)?.name ?? target}装备${equipmentDisplayName(item)}。`;
            setPlayer(next); setFeedback(message);
          }}>{currentId === item.id ? '已穿戴' : blocked || `装备给${getTemplate(target)?.name ?? target}`}</button>
          </div>
          {feedback ? <p className="stage-action-result" role="status">{feedback}</p> : null}
          {effect && <p className="loot-effect" aria-label="器纹实值">
            {item.firstNamedDrop && <b>首获 · </b>}<strong>{effect.name}</strong> · {listEffectAffixLines(item)[0]?.description}
            {roll?.rolled && <span>〔{roll.min}–{roll.max}〕{roll.quality}</span>}
            {roll && (wornRoll || peers.length > 0) ? <small className="roll-compare">
              {wornRoll && '身上 ' + wornRoll.value + roll.unit + ' → ' + roll.value + roll.unit}
              {peers.length > 0 && ' 同批另有 ' + peers.join('、') + roll.unit}
            </small> : null}
          </p>}
          {!(trial && item.ruleId) && <GearLinkLine player={player} item={item} target={target} />}
          <details key={item.id} className="loot-inspection"><summary>属性与换装详情</summary>
            <EquipTooltip
              item={item}
              preset={preset}
              powerScale={displayCharacterPower(player, target) / Math.max(1, characterPower(player, target))}
            />
            <EquipmentFitPanel player={player} item={item} target={target} linkShown />
            <div>单件差值：{changes.map(row => <span key={row.key} className={row.delta > 0 ? 'stage-positive' : 'stage-negative'}>{row.label} {row.text}　</span>)}</div>
          </details>
        </div>
        {canPractice ? <aside className="hunt-readout" aria-label="器纹试招">
          <strong>试招 · {tGearDungeonName(practice, preset)}</strong>
          <p>{eligible.length ? `当前出战可触发：${eligible.join('、')}。还需满足器纹条件。` : '当前出战没有合适的佩戴者，可先调整阵容。'}</p>
          <button type="button" className="stage-text-link" onClick={() => onTrySource(practice)}>查看试招副本 ›</button>
        </aside> : null}
      </div>
    </div></dialog>}
    {grants.length > 0 && <div className="stage-loot-earnings">{grants.map((grant, i) => {
      const label = <><ResourceArt itemId={grant.itemId} preset={preset} />{tItem(grant.itemId, preset)} <b>+{grant.amount}</b></>;
      return grant.itemId === 'ticket' && onRecruit
        ? <button key={grant.itemId} type="button" className="resource-with-label loot-recruit" onClick={onRecruit}
            aria-label={`${tItem(grant.itemId, preset)} +${grant.amount} · 去寻访`}>{label} ›</button>
        : <span key={`${grant.itemId}-${i}`} className="resource-with-label">{label}</span>;
    })}</div>}
    {settlement.firstClearChapter && !player.battleSession?.regionChallenge?.finale ? <p className="stage-action-result">区域首通 · {settlement.firstClearChapter.name.replace(/^第[一二三四五六七八九十\d]+章\s*[·・]\s*/, '')}</p> : null}
    {exp.length > 0 && <details className="loot-experience">
      <summary>{equalExp ? `全队经验 +${exp[0].expGained}` : '上阵全队经验'}
        {levels.map(row => <b key={row.templateId}>{row.name} ↑ Lv.{row.levelAfter}</b>)}
      </summary>
      {exp.map(row => <div key={row.templateId}><span>{row.name} Lv.{row.levelAfter}</span>
        <span>+{row.expGained}</span><span>{row.expToNext > 0 ? `${row.expAfter} / ${row.expToNext}` : '已满级'}</span></div>)}
    </details>}
  </section>;
}
