import { useState, type Dispatch, type SetStateAction } from 'react';
import { artOn, ARTS, setArt, keepCurrentTrait, medicDiscovery, POISON_MEDIC, getTemplate,
  type PlayerState, type Art } from '@moyu/game-core';
import './twin.css';

type Props = { player: PlayerState; setPlayer: Dispatch<SetStateAction<PlayerState>>; member?: string };

/** 只在满足条件的页面内提供一次选择，不打断操作，不在预览时换绑。 */
export function MedicChoice({ player, setPlayer, member }: Props) {
  const [change, setChange] = useState<{ id: string; before?: Art['key'] }>();
  if (change && artOn(player,change.id)==='poison' && (!member || member === change.id)) {
    return <aside className="medic-choice" role="status">
      <strong>{getTemplate(change.id)?.name} · 毒医已启用</strong>
      <button type="button" onClick={() => {
        setPlayer(p => setArt(p, change.id, change.before));
        setChange(undefined);
      }}>撤销</button>
    </aside>;
  }
  const options = medicDiscovery(player).filter(u => !member || u.templateId === member);
  if (!options.length) return null;
  const current = options.length===1 && artOn(player,options[0]?.templateId);
  const active = current && ARTS[current].name;
  return <aside className="medic-choice" aria-label="发现毒医">
    <strong>◆ 发现毒医</strong><span>再生 × 净疗</span>
    <p>赋予生效时，首次有效治疗使血量最高的敌人中毒，每动扣 {POISON_MEDIC.percent}% 生命上限，持续 {POISON_MEDIC.duration} 动。</p>
    <p>仅替换{active ? `${options[0]!.name}的${active}` : '所选伙伴的人物招式'}，不影响装备和队友。</p>
    <div>{options.map(u => <button type="button" key={u.templateId} onClick={() => {
      setChange({ id: u.templateId, before: artOn(player,u.templateId) });
      setPlayer(p => setArt(p,u.templateId,'poison'));
    }}>{u.name}启用毒医</button>)}
    <button type="button" onClick={() => setPlayer(keepCurrentTrait)}>{active ? `保留${active}` : '暂不启用'}</button></div>
  </aside>;
}
