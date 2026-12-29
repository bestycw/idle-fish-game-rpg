import type { Dispatch, SetStateAction } from 'react';
import { ARTS, LEGACIES, lessons, MAX_LESSONS, lessonInfo, discipleExposure, discipleHint, discipleName, teach, knowsArt, legacyPool, legacyChance, type PlayerState } from '@moyu/game-core';
import './twin.css';

export function MasterPanel({player,setPlayer,mirror,cost,tired,challenge}: {
  player:PlayerState;setPlayer:Dispatch<SetStateAction<PlayerState>>;mirror:boolean;cost:number;tired:boolean;challenge:()=>void;
}) {
  const choices = lessons.filter(s=>knowsArt(player,s));
  const boss=player.twin?.disciple;
  if (!choices.length) return null;
  const full=boss?.skills.length===MAX_LESSONS;
  const exposure=discipleExposure(player);
  const next=choices.filter(s=>!boss?.skills.includes(s));
  const pool=boss ? legacyPool(boss) : [];
  const chance=boss ? legacyChance(boss)*100 : 0;
  const each=pool.length ? chance/pool.length : 0;
  const firstMissing=lessons.find(s=>!choices.includes(s));
  return <details className="master-scroll">
    <summary><strong>{boss?discipleName(boss):'教给首领'}</strong>
      <span>{boss ? boss.skills.map(s=>ARTS[s].name).join(' · ') : '养出传承胸甲'}{boss && !full && `　${boss.wins}/5`}</span></summary>
    {!boss ? <>
      <p>教一招即可挑战。每五胜学走首个新招，最多三招。</p>
      <div>{choices.map(s=><button type="button" key={s} onClick={()=>setPlayer(p=>teach(p,s))}>教{ARTS[s].name}</button>)}</div>
    </> : <>
      {!full && <p>{boss.observed ? `已见${ARTS[boss.observed].name}，再胜 ${5-boss.wins} 场学会` :
        next.length ? `${boss.wins===5?'下一胜亮招即学':'可学'}：${next.map(s=>lessonInfo(s).trigger).join(' / ')}` :
        firstMissing && lessonInfo(firstMissing).unlock}</p>}
      {!full && !boss.observed && next.some(s=>lessonInfo(s).training) && <p>放养试招 · 带上待学的{next.filter(s=>lessonInfo(s).training).map(s=>ARTS[s].name).join('或')}，开场可击破一道分身。</p>}
      <p>{mirror?'镜界 · ':''}{discipleHint(boss,mirror)}</p>
      {exposure && <p className="master-exposure" data-exposed={exposure.count>0}>
        {exposure.count ? `当前阵型 · ${exposure.name} ${exposure.count} 影暴露，预计反噬 ${exposure.percent}%` : '当前阵型 · 分身无噬影风险'}
      </p>}
      <details className="master-loot">
        <summary>传承 {chance}% · {pool.length} 款{pool.length>1 && `，每款${Number.isInteger(each)?each:`约 ${each.toFixed(1)}`}%`}</summary>
        {pool.map(k=><p key={k}><strong>{LEGACIES[k].name}</strong>　{LEGACIES[k].hint}</p>)}
      </details>
      <div><button type="button" disabled={tired} onClick={challenge}>{tired?'体力不足':`挑战首领 · ${cost}体力`}</button>
      <details><summary>放生</summary><button type="button" onClick={()=>setPlayer(p=>teach(p))}>清空招式与进度</button></details></div>
    </>}
  </details>;
}
