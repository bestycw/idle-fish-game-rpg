import {
  displayCharacterPower,
  displayStat,
  equipmentFitPreview,
  formatPower,
  gearLinkPreview,
  isScaledStatKey,
  previewLoadout,
  type Equipment,
  type PlayerState,
} from '@moyu/game-core';
import { useMemo } from 'react';

const value = (number: number, percent: boolean, scaled = false) =>
  percent
    ? `${Math.round(number * 10000) / 100}%`
    : `${scaled ? displayStat(number) : Math.round(number * 100) / 100}`;

type FitProps = { player: PlayerState; item: Equipment; target: string };

export function GearLinkLine({ player, item, target, fallback }: FitProps & { fallback?: React.ReactNode }) {
  const link = useMemo(() => gearLinkPreview(player, target, item.id), [player, target, item.id]);
  return link ? <p className="gear-link-line" data-ready={link.ready} aria-label="试穿联动">
    <b>{link.title}</b>{link.text}
  </p> : fallback ?? null;
}

export function EquipmentFitPanel({ player, item, target, linkShown }: FitProps & { linkShown?: boolean }) {
  const fit = useMemo(() => equipmentFitPreview(player, target, item.id), [player, target, item.id]);
  const scaledDelta = useMemo(() => {
    const before = displayCharacterPower(player, target);
    const after = displayCharacterPower(previewLoadout(player, target, { [item.slot]: item.id }), target);
    return after - before;
  }, [player, target, item.id, item.slot]);
  if (!fit || fit.blocked) return null;
  const deltaSign = scaledDelta > 0 ? '+' : scaledDelta < 0 ? '-' : '';
  const deltaText = scaledDelta === 0 ? '±0' : `${deltaSign}${formatPower(Math.abs(scaledDelta))}`;
  const ordered = [...fit.rows].sort((a, b) => Number(b.wastedGain) - Number(a.wastedGain));
  const visible = ordered.slice(0, 3);
  const row = (entry: typeof ordered[number]) => {
    const scaled = !entry.percent && isScaledStatKey(entry.key);
    return <div className="equipment-fit-stat" key={entry.key}>
      <span>{entry.label}{entry.wastedGain ? <small>增量已溢出</small> : entry.capped ? <small>达到上限</small> : null}</span>
      <span>{value(entry.effectiveBefore, entry.percent, scaled)}<i>→</i><b>{value(entry.effectiveAfter, entry.percent, scaled)}</b></span>
      <em data-direction={entry.delta > 0 ? 'up' : entry.delta < 0 ? 'down' : 'flat'}>
        {entry.wastedGain ? '不再增加' : `${entry.delta > 0 ? '+' : ''}${value(entry.delta, entry.percent, scaled)}`}
      </em>
    </div>;
  };
  return <section className="equipment-fit-panel" aria-label={`给${fit.name}后的装备变化`}>
    <header><strong>给{fit.name}后 <small>{fit.role}</small></strong>
      <span>仙道战力 {deltaText}</span></header>
    {!linkShown && <GearLinkLine player={player} item={item} target={target} />}
    {visible.length ? <div>{visible.map(row)}</div> : <p>{fit.alreadyWorn ? '当前已穿戴此件。' : '常驻面板没有变化，请检查器纹和触发条件。'}</p>}
    {fit.gainedSets.length || fit.lostSets.length || fit.gainedEffects.length || fit.lostEffects.length ? <div className="equipment-fit-build" aria-label="套装与器纹变化">
      {fit.gainedSets.map(set => <p className="is-gained" key={set.id}>激活 {set.label}</p>)}
      {fit.lostSets.map(set => <p className="is-lost" key={set.id}>失去 {set.label}</p>)}
      {fit.gainedEffects.map(effect => <p className="is-gained" key={effect.id}>新增{effect.advanced ? '高阶' : effect.scope === 'out_of_combat' ? '场外' : ''}器纹 · {effect.name}</p>)}
      {fit.lostEffects.map(effect => <p className="is-lost" key={effect.id}>失去器纹 · {effect.name}</p>)}
    </div> : null}
    <details><summary>职能、触发条件与全部变化</summary>
      <p>{fit.roleHint}</p>
      {ordered.slice(3).map(row)}
      {fit.rows.filter(entry => entry.key.endsWith('Rating')).map(entry => <p key={entry.key}>
        {entry.label}评级 {entry.before}→{entry.after}，折算 {value(entry.effectiveBefore, true)}→{value(entry.effectiveAfter, true)}。
      </p>)}
      {fit.notes.map(note => <p key={note}>{note}</p>)}
      <p>包含当前成长与整身装备、套装；不含站位、临时状态及强化连锁。不预测伤害或胜率。</p>
    </details>
  </section>;
}
