import { Fragment, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  ARTS, WILD, artOn, assignedArts, canPracticePoisonMedicine, foldChange, hasTrait, knowsArt,
  previewUnitResonances, DAO_RESONANCES, ENLIGHTENMENT_TRIALS, normalizeDaoCodex, revealDaoClue,
  CLUE_REVEAL_MINDSET_COST, knowsBase,
  knowsTwin, previewPartyForTraits, setArt, toggleFoldStone, twinAssist, twinNeighbor, twinShield, rowOf,
  supportsArt, isTwist, twists, type Twist, type Art, type PlayerState, type Variant, type WildId,
} from '@moyu/game-core';
import './twin.css';

type Props = {
  player: PlayerState;
  setPlayer: Dispatch<SetStateAction<PlayerState>>;
  learned?: boolean;
  discovery?: Variant;
  discoveries?: WildId[];
  newTwists?: Twist[];
  report?: string;
  echo?: string;
  defaultOpen?: boolean;
  hideEmbeddedCodex?: boolean;
};
const slots = ['person', 'weapon', 'chest'] as const;
const labels = { person: '人物', weapon: '武器', chest: '胸甲' };
const keys = Object.keys(ARTS) as Art['key'][];

export function TwinPanel({
  player,
  setPlayer,
  learned,
  discovery,
  discoveries,
  newTwists = [],
  report,
  echo,
  defaultOpen = false,
  hideEmbeddedCodex = false,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [codexOpen, setCodexOpen] = useState(false);
  const [focus, setFocus] = useState<string>();
  const party = useMemo(() => player.twin ? previewPartyForTraits(player) : [], [player]);
  const codex = useMemo(() => normalizeDaoCodex(player.daoCodex), [player.daoCodex]);
  if (!player.twin || !hasTrait(player)) return null;
  const folded = player.twin.foldStone === 'active';
  const swap = foldChange(player);
  const fresh = discoveries?.length ? discoveries : discovery ? [discovery] : learned ? ['twin' as const] : [];
  const first = newTwists[0];
  const title = first ? `新变招 · ${WILD[ARTS[first].trait].name}·${ARTS[first].name}${newTwists.length>1 ? ` 等${newTwists.length}招` : ''}`
    : fresh.length ? `首次领悟 · ${fresh.map(id=>WILD[id].name).join('、')}` : '赋予';
  const arts = assignedArts(player);
  const rows = party.map(unit => ({
    unit,
    cells: slots.map(slot => {
      const id = slot === 'person' ? unit.templateId : player.characterEquip?.[unit.templateId]?.[slot];
      const current = artOn(player,id);
      const options = keys.filter(k=>ARTS[k].slot === slot && knowsArt(player,k) &&
        (current===k || supportsArt(unit,k))).sort((a,b)=>Number(b===first)-Number(a===first));
      return {id, slot, current, options};
    }),
  }));
  const cells = rows.flatMap(r=>r.cells);
  const activePicker = focus ? cells.find(c=>c.id===focus) : undefined;
  const active = cells.filter(c=>c.current);
  const paused = arts.length - active.length;
  const summary = arts.length ? `出战 ${active.length} 处${paused ? ` · 暂停 ${paused}` : ''}` : '人物、武器、胸甲';
  const lines = report?.split('\n') ?? [];
  return <section className="twin-panel" aria-label="万物特性" data-new={newTwists.length || fresh.length || undefined}>
    <button type="button" className="twin-head" aria-expanded={open} onClick={() => setOpen(v=>!v)}>
      <strong>{title}</strong>
      {!first && !fresh.length && <span>{summary}</span>}
      <b>{open ? '收起' : first || fresh.length ? '选择赋予对象 ›' : arts.length ? '调整 ›' : '试一试 ›'}</b>
    </button>
    {!open && !report && swap && <button className="fold-preview" type="button" onClick={()=>setPlayer(toggleFoldStone)}>
      <span>{swap.text}</span><b>{swap.active ? '收起折阵' : '开启折阵'}</b>
    </button>}
    {lines.length === 1 && <p className="twin-report">{report}</p>}
    {lines.length > 1 && <details className="twin-report"><summary>{lines[0]} · 共 {lines.length} 项</summary>
      {lines.slice(1).map((text,i)=><p key={i}>{text}</p>)}</details>}
    {open && <div className="twin-choices" onKeyDown={e=>{ if (e.key==='Escape') setOpen(false); }}>
      {learned && echo && <p>{echo}</p>}
      {first && fresh.length>0 && <p>首次领悟 · {fresh.map(id=>WILD[id].name).join('、')}</p>}
      {newTwists.filter(key=>!activePicker?.options.includes(key)).map(key=>
        <p className="twist-reveal" key={key}><b>{ARTS[key].name}</b> · {ARTS[key].hint}</p>)}
      {knowsArt(player,'torrent') && !party.some(u=>supportsArt(u,'torrent')) && <p>逆流已收录，需上阵治疗伙伴。</p>}
      <p>每格一招 · 可随时换招 · 变招 {player.twin.twists?.length ?? 0}/{twists.length}</p>
      <div className="art-grid art-labels"><span>出战</span>{slots.map(s=><span key={s}>{labels[s]}</span>)}</div>
      {rows.map(({unit,cells})=>{
        const selected = cells.find(c=>c.id && c.id===focus);
        const neighbor = twinNeighbor(party,unit,folded);
        const helper = twinAssist(party,unit,folded);
        const canPoison = canPracticePoisonMedicine(unit);
        const equipped = cells.flatMap(c=>c.current ? [c.current] : []);
        const pairs = previewUnitResonances(equipped, unit, party);
        return <Fragment key={unit.uid}>
          <div className="art-grid">
            <strong>{unit.name}{pairs.map(pair => <small key={pair.id} className="art-pair" data-paused={!!pair.missing}>
              {pair.missing ?? `⚡${pair.name}`}</small>)}</strong>
            {cells.map(({id,slot,current,options})=>{
              const label = !id ? '未穿戴' : current ? ARTS[current].name : !options.length ? '未领悟' : '＋';
              const fallback = current==='poison' && !canPoison;
              return <button type="button" key={slot} disabled={!id || !options.length}
                aria-label={`${unit.name}${labels[slot]} · ${label}`} aria-expanded={!!id && id===focus}
                data-assigned={current || undefined} onClick={()=>setFocus(id===focus ? undefined : id)}>
                {label}{fallback && <small>暂用再生</small>}
              </button>;
            })}
          </div>
          {selected?.id && <div className="art-picker" role="group" aria-label={`${unit.name}${labels[selected.slot]}招式`}>
            {selected.options.map(key=>{
              const art = ARTS[key];
              const on = selected.current===key;
              const combos = previewUnitResonances([...equipped.filter(k=>ARTS[k].slot!==selected.slot),key], unit, party);
              const synergy = key==='protect' ? neighbor ? `护${neighbor.name} +${twinShield(neighbor,unit)}盾` : '未配对'
                : key==='pursuit' ? helper ? `${helper.name}合击` : '无合击'
                : key==='flow' && !party.some(u=>u!==unit && rowOf(u.slot)===rowOf(unit.slot)) ? '同排暂无队友'
                : key==='returnSoul' && !party.some(u=>u!==unit && u.skill.tags.includes('heal')) ? '缺治疗队友'
                : key==='poison' && !canPoison ? '缺净疗，暂用再生' : '';
              return <button key={key} type="button" aria-pressed={on} data-twist={isTwist(key) || undefined}
                aria-label={`${unit.name}${labels[selected.slot]}${on?'解除':'赋予'}${art.name}`}
                onClick={()=>{
                  setPlayer(p=>setArt(p,selected.id!,on ? undefined : key));
                  setFocus(undefined);
                }}>
                <b>{art.name}<small>{WILD[art.trait].name===art.name?'':WILD[art.trait].name}</small></b>
                <span>{art.hint}{synergy && <em> {synergy}</em>}
                  {combos.map(combo => <em key={combo.id} className="art-pair"> ⚡{combo.name} · {combo.hint}</em>)}
                </span><strong>{on?'解除':'赋予'}</strong>
              </button>;
            })}
            {selected.slot==='person' && knowsArt(player,'poison') && !canPoison && unit.skill.tags.includes('heal') &&
              <p>装备「净疗」后可转毒医。</p>}
          </div>}
        </Fragment>;
      })}
      {knowsTwin(player) && player.twin.foldStone &&
        <button className="fold-control" type="button" aria-pressed={folded} onClick={()=>setPlayer(toggleFoldStone)}>
          <b>折阵 · {folded?'开':'关'}</b><span>追击与护邻 · {folded?'同列前后排':'上下左右'}</span>
        </button>}
      {!hideEmbeddedCodex && <div className="mt-2 border-t border-white/10 pt-2">
        <button type="button" className="fold-control" aria-expanded={codexOpen} onClick={() => setCodexOpen(v => !v)}>
          <b>道藏 · 隐藏共鸣 {codex.discoveredResonances.length}/{DAO_RESONANCES.length}</b>
          <span>心境值 {codex.mindset} · {codexOpen ? '收起' : '查看线索 ›'}</span>
        </button>
        {codexOpen && (
          <div className="mt-2 space-y-2 text-xs">
            <p className="text-muted-foreground">实战触发任意双槽/跨系组合即收录进《道藏》；消耗 {CLUE_REVEAL_MINDSET_COST} 心境值可展开直白配方。</p>
            <div className="space-y-1">
              <strong>战场证道线索</strong>
              {ENLIGHTENMENT_TRIALS.map(trial => {
                const done = trial.targetKind === 'base'
                  ? knowsBase(player, trial.targetKey as 'twin' | Variant)
                  : Boolean(player.twin?.twists?.includes(trial.targetKey as Twist));
                const revealed = done || codex.revealedClues.includes(trial.id);
                return (
                  <div key={trial.id} className="rounded border border-white/10 bg-black/20 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <b>{done ? `✓ ${trial.title}` : `◇ ${trial.title}`}</b>
                      {!revealed && (
                        <button type="button" disabled={codex.mindset < CLUE_REVEAL_MINDSET_COST}
                          className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] text-amber-300 disabled:opacity-40"
                          onClick={() => setPlayer(p => revealDaoClue(p, trial.id).state)}>
                          耗{CLUE_REVEAL_MINDSET_COST}心境看条件
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 text-muted-foreground">{trial.poeticClue.replace(/\*\*/g, '')}</p>
                    {revealed && <p className="mt-0.5 text-amber-200/90">条件：{trial.plainHint}</p>}
                  </div>
                );
              })}
            </div>
            <div className="space-y-1">
              <strong>道韵隐藏共鸣谱（{codex.discoveredResonances.length}/{DAO_RESONANCES.length}）</strong>
              {DAO_RESONANCES.map(res => {
                const known = codex.discoveredResonances.includes(res.id);
                const revealed = known || codex.revealedClues.includes(res.id);
                return (
                  <div key={res.id} className="rounded border border-white/10 bg-black/20 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <b>{known ? `⚡ ${res.name}` : '???（未收录共鸣）'}</b>
                      {!revealed && (
                        <button type="button" disabled={codex.mindset < CLUE_REVEAL_MINDSET_COST}
                          className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] text-amber-300 disabled:opacity-40"
                          onClick={() => setPlayer(p => revealDaoClue(p, res.id).state)}>
                          耗{CLUE_REVEAL_MINDSET_COST}心境揭秘
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 text-muted-foreground">{known ? res.blurb : res.clue.replace(/\*\*/g, '')}</p>
                    {revealed && <p className="mt-0.5 text-amber-200/90">配方：{res.plainHint}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>}
    </div>}
  </section>;
}
