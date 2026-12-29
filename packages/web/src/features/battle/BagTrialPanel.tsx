import { useMemo, useState } from 'react';
import {
  ARTS, BAG_TRIAL_LIMIT, LEGACIES, arrowName, artOn, equipItem, equipmentDisplayName, getTemplate, getT3Def, trialBagEquipment,
  bagTrialEffect, bagTrialGroup, resolveWorldPreset, type Equipment, type BagTrialResult, type HuntMutationId, type PlayerState,
} from '@moyu/game-core';
import { EquipmentArt } from '@/components/game/EquipmentArt';

const effectName = (item: Equipment) => item.inheritance
  ? LEGACIES[item.inheritance].name : item.ruleId === 'return_arrow'
    ? arrowName(item.arrowVariant) : getT3Def(item.effectAffixId ?? '')?.name ?? '器纹';

function TrialScore({label, score}: {label:string; score:BagTrialResult['before']}) {
  return <span>{label} · {score.won ? `存活 ${score.alive} 人` : `敌余血 ${score.enemyHpPercent}%`}
    <b>{score.won ? '胜' : score.timeout ? '超时' : '负'} · {score.turns} 回合</b>
  </span>;
}

type Props = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  dungeonId: string;
  encounterIndex: number;
  mutation?: HuntMutationId;
  pushNotice: (message: string) => void;
};

/** 自然回体力不影响战斗，其他状态更新后重新试配。 */
function trialContext(player: PlayerState) {
  const { stamina: _stamina, staminaUpdatedAt: _time, ...context } = player;
  return JSON.stringify(context);
}

export function BagTrialPanel({ player, setPlayer, dungeonId, encounterIndex, mutation, pushNotice }: Props) {
  const context = useMemo(() => trialContext(player), [player]);
  const [snapshot, setSnapshot] = useState<{
    context: string; dungeonId: string; encounterIndex: number; mutation?: HuntMutationId; result: BagTrialResult;
  }>();
  const result = snapshot?.context === context && snapshot.dungeonId === dungeonId &&
    snapshot.encounterIndex === encounterIndex && snapshot.mutation === mutation ? snapshot.result : undefined;
  const candidates = player.inventory.filter(i=>bagTrialGroup(i,dungeonId,mutation));
  const best = result?.rows.find(row => row.verdict.favorable);
  const item = best && player.inventory.find(entry => entry.id === best.itemId);
  const oldArt = best && item && artOn(player,player.characterEquip?.[best.target]?.[item.slot]);
  const newArt = item && artOn(player,item.id);
  const signatures = new Set(candidates.map(item => item.inheritance ? '传承胸甲' :
    item.ruleId === 'return_arrow' ? '应弦武器' : effectName(item)));
  if (!signatures.size) return null;
  const title = signatures.size > 1 ? '对症装备' : [...signatures][0];
  return <section className="night-bag-trial" aria-label="行囊试配">
    <header><span>{title}
      <small>当前敌阵 · 0 体力</small></span>
      <button type="button" onClick={() => {
        const next = trialBagEquipment(player, dungeonId, encounterIndex, mutation);
        if (next) setSnapshot({ context, dungeonId, encounterIndex, mutation, result: next });
        else pushNotice('敌阵或队伍已变化，请重新进入布阵。');
      }}>{result ? '重新试配' : '试配行囊'}</button></header>
    {result && <div className="night-bag-result" role="status">
      <p className="night-bag-verdict" data-favorable={!!best}>
        {best ? best.verdict.label : result.eligible ? '本场保留原装' : '暂无空闲且可穿戴的装备'}
      </p>
      {best && item && <>
        <div className="night-trial-item">
          <EquipmentArt slot={item.slot} itemName={item.name} preset={resolveWorldPreset(player)}/>
          <div><strong>{getTemplate(best.target)?.name} · {effectName(item)}</strong>
            <small>{equipmentDisplayName(item)} · 参考分 {best.powerDelta > 0 ? '+' : ''}{best.powerDelta}</small>
          </div>
        </div>
        <p>{best.triggers ? `${effectName(item)}触发 ${best.triggers} 次` : '本场特效未触发，收益来自换装'}</p>
        {oldArt && oldArt !== newArt && <p>原装备的{ARTS[oldArt].name}不会随换装转移。</p>}
        <div className="night-bag-scores">
          <TrialScore label="原装" score={result.before}/>
          <i>→</i>
          <TrialScore label="试配" score={best.after}/>
        </div>
        <button type="button" className="night-bag-equip" onClick={() => {
          setPlayer(current => trialContext(current) === snapshot?.context ? equipItem(current, best.itemId, best.target) : current);
          pushNotice(`已确认试配方案，${getTemplate(best.target)?.name}换上${equipmentDisplayName(item)}。`);
        }}>确认穿戴给{getTemplate(best.target)?.name}</button>
      </>}
      <small className="night-bag-scope">仅当前敌阵 · 不换人换位 · 不保证五连结果</small>
      {result.rows.length > 0 && <details>
        <summary>搭配对照 {result.evaluated}/{result.eligible}{result.eligible > BAG_TRIAL_LIMIT ? ` · 本次上限 ${BAG_TRIAL_LIMIT}` : ''}</summary>
        {item?.inheritance && <p>{effectName(item)} · {LEGACIES[item.inheritance].hint}</p>}
        {item && bagTrialEffect(item, dungeonId, mutation) && <p>{bagTrialEffect(item, dungeonId, mutation)?.hint}</p>}
        {result.rows.map(row => {
          const gear = player.inventory.find(entry => entry.id === row.itemId)!;
          return <p key={`${row.target}:${row.itemId}`} data-favorable={row.verdict.favorable}>
            <span>{getTemplate(row.target)?.name} · {effectName(gear)} · {equipmentDisplayName(gear)}</span>
            <small>{row.verdict.label} · {row.after.turns} 回合 · 存活 {row.after.alive} 人 · 触发 {row.triggers} 次</small>
          </p>;
        })}
      </details>}
    </div>}
  </section>;
}
