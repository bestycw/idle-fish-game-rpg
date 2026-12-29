import { useState, type Dispatch, type SetStateAction } from 'react';
import { mirrorOriginal, swapMirror, resolveWorldPreset, itemPower, tRarityEquip, FIELDS, activeField, availableField, toggleField,
  huntMutation, huntMutationReward, getAdvancedGear, type HuntMutationId, type PlayerState } from '@moyu/game-core';
import { EquipmentArt } from './EquipmentArt';
import { equipmentDisplayName } from '@/lib/equipmentRarity';
import { EquipTooltip } from '@/features/inventory/EquipTooltip';
import { Sprout, Hexagon } from 'lucide-react';

export function FieldSwitch({player,id,setPlayer}:{
  player:PlayerState; id:string; setPlayer:Dispatch<SetStateAction<PlayerState>>;
}) {
  const key=availableField(player,id);
  if (!key) return null;
  const field=FIELDS[key];
  const active=!!activeField(player,id);
  const Mark=key==='regen'?Sprout:Hexagon;
  return <button type="button" className="mirror-switch" aria-pressed={active}
    onClick={()=>setPlayer(p=>toggleField(p,id))}>
    <strong><Mark className="inline" size={14} aria-hidden/> {field.name}</strong>
    <span>{field.risk} · 替代异种<br/>{field.reward}</span>
    <b>{active?'关闭':'开启'}</b>
  </button>;
}

export function MirrorSwitch({ active, onChange }: { active: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" className="mirror-switch" aria-pressed={active} onClick={() => onChange(!active)}>
    <strong>◈ 镜界</strong><span>敌方满阵影卫 · 首件二选一<br />替代自然异种 · 保留己方赋予</span>
    <b>{active ? '关闭' : '开启'}</b>
  </button>;
}

export function HuntMutationSwitch({ id, active, retry, onChange }: {
  id: HuntMutationId; active: boolean; retry: boolean; onChange: (on: boolean) => void;
}) {
  const rule = huntMutation(id);
  if (!rule) return null;
  const reward = huntMutationReward(id);
  const gear = reward && getAdvancedGear(reward.id);
  return <button type="button" className="mirror-switch" aria-label={rule.name} aria-pressed={active}
    onClick={() => onChange(!active)}>
    <strong><Sprout className="inline" size={14} aria-hidden /> {rule.name}</strong>
    <span>{retry ? '原敌阵已保留' : '主医溢疗转盾'}
      {gear && reward ? ` · 首件 ${Math.round(reward.chance*100)}% 为${gear.name.split('·').at(-1)}` : retry ? '' : ' · 基础掉落不变'}</span>
    <b>{active ? '关闭' : '开启'}</b>
  </button>;
}

export function MirrorLoot({ player, setPlayer }: { player: PlayerState; setPlayer: Dispatch<SetStateAction<PlayerState>> }) {
  const [changed, setChanged] = useState('');
  const session = player.battleSession;
  if (!session?.mirror || session.repeatRemaining) return null;
  const options = session.mirrorOffers?.flatMap(o => {
    const original = mirrorOriginal(player, o);
    return original ? [{ original, alternative: o.alternative }] : [];
  }) ?? [];
  if (!options.length) return <p className="mirror-receipt" role="status">
    {changed ? `已换入 ${changed}` : session.mirrorOffers?.length ? '原件已使用，不能调换' : session.mirrorSwaps ? `已换 ${session.mirrorSwaps} 件镜像`
      : session.battle.status === 'lost' ? '镜界未取胜' : '本次未遇镜像'}
  </p>;
  return <details className="mirror-loot">
    <summary><strong>◈ 镜像可换 {options.length} 件</strong><span>穿戴前查看 ›</span></summary>
    {changed && <p role="status">已换入 {changed}</p>}
    <p>不换则保留原件，穿戴后不可调换。</p>
    {options.map(({ original, alternative }) => <div className="mirror-pair" key={original.id}>
      {[original, alternative].map((item, i) => <details key={item.id}>
        <summary><EquipmentArt itemName={item.name} slot={item.slot} preset={resolveWorldPreset(player)} />
          <span>{i ? '镜像' : '入袋'} · {tRarityEquip(item.rarity)} · {itemPower(item)} 分</span>
          <b>{equipmentDisplayName(item)} ›</b></summary>
        <EquipTooltip item={item} />
      </details>)}
      <button type="button" onClick={() => {
        const next = swapMirror(player, original.id);
        if (next === player) return;
        setPlayer(next);
        setChanged(equipmentDisplayName(alternative));
      }}>用原件换镜像 · 不可撤回</button>
    </div>)}
  </details>;
}
