import { useState } from 'react';
import {
  ADVANCED_PILL_ID, BREW_PILL_ID, HERB_ID, HERBS_PER_WIN, brewPills, brewPreview, brewAndTakeAdvanced,
  getTemplate, pillStepPreview, resolveWorldPreset, takePillStep, tItem, type PlayerState,
  brewMirrorBait, MIRROR_BAIT_HERB_ID, MIRROR_BAIT_HERB_COST,
  MIRROR_BAIT_BONUS_DROP_CHANCE,
} from '@moyu/game-core';
import { ResourceArt } from '@/components/game/ItemArt';
import { Sprout } from 'lucide-react';

type Props = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (message: string) => void;
};

export function PillStep({ player, setPlayer, pushNotice, id, compact }: Props & { id: string; compact?: boolean }) {
  const plan = pillStepPreview(player, id);
  if (!plan || (compact && plan.missing)) return null;
  const preset = resolveWorldPreset(player);
  const herb = tItem(HERB_ID, preset);
  const cost = [plan.pills ? `${tItem(BREW_PILL_ID, preset)} ×${plan.pills}` : '', plan.cost ? `${herb} ×${plan.cost}` : ''].filter(Boolean).join(' + ');
  return <div className="pill-step">
    <span>{plan.missing ? `还差 ${herb} ×${plan.missing}` : cost}</span>
    <button type="button" disabled={!!plan.missing} onClick={() => {
      const result = takePillStep(player, id);
      if (!result.ok) return pushNotice('材料或等级已变化，请重新查看。');
      setPlayer(result.state);
      pushNotice(`${getTemplate(id)?.name} 升至 Lv${result.state.roster[id]!.level} · 消耗${cost}`);
    }}>{preset === 'cyberpunk' ? '使用' : plan.brew ? '炼服' : '服用'} · 升至 Lv{plan.level + 1}</button>
  </div>;
}

export function AlchemyPanel({ onGear, ...props }: Props & { onGear: () => void }) {
  const { player, setPlayer, pushNotice } = props;
  const preset = resolveWorldPreset(player);
  const [advanced, setAdvanced] = useState(false);
  const unlocked = brewPreview(player, ADVANCED_PILL_ID).unlocked;
  const recipe = advanced && unlocked ? ADVANCED_PILL_ID : BREW_PILL_ID;
  const pill = tItem(recipe, preset), herb = tItem(HERB_ID, preset);
  const { herbs, stock, count, exp, cost, unitCost } = brewPreview(player, recipe);
  const mistHerbs = player.materials?.[MIRROR_BAIT_HERB_ID] ?? 0;
  const canMirrorBait = Boolean(player.weaponSpirit && !player.mirrorBait &&
    mistHerbs >= MIRROR_BAIT_HERB_COST);
  const owned = Object.keys(player.roster).filter(id => player.roster[id]?.owned)
    .sort((a, b) => player.roster[a]!.level - player.roster[b]!.level);
  const [target, setTarget] = useState(() => owned.find(id => id !== 'hero') ?? 'hero');
  const brew = (amount: number) => {
    const result = brewPills(player, amount, recipe);
    if (!result.ok) return pushNotice('材料不足或正在战斗。');
    setPlayer(result.state);
    pushNotice(`${pill} +${amount} · 已存入工坊`);
  };
  return <section className="alchemy-bench" aria-label="经验配方">
    {unlocked ? <nav className="stage-subnav" aria-label="选择配方">
      {[BREW_PILL_ID, ADVANCED_PILL_ID].map(id => <button type="button" key={id} aria-pressed={id === recipe}
        onClick={() => setAdvanced(id === ADVANCED_PILL_ID)}>{tItem(id, preset)}</button>)}
    </nav> : null}
    <div className="alchemy-workspace">
    <div className="alchemy-growth">
    <header className="stage-workbench-title">
      <ResourceArt itemId={recipe} preset={preset} />
      <div><p>经验配方 · 现有 {stock} 份</p><h3>{pill}</h3></div>
    </header>
    <dl className="alchemy-formula" aria-label="丹药配方成本">
      <div><dt>原料</dt><dd><ResourceArt itemId={HERB_ID} preset={preset} fallback={<Sprout className="resource-art" aria-hidden="true" />} />{herb} <b>×{unitCost}</b></dd></div>
      <span aria-hidden="true">→</span><div><dt>每份效果</dt><dd>经验 <b>+{exp}</b></dd></div>
    </dl>
    <div className="brew-stock"><strong>{herb} ×{herbs}</strong><button type="button" className="stage-text-link" onClick={onGear}>猎装每胜 +{HERBS_PER_WIN} ›</button></div>
    <label>伙伴追赶<select aria-label="选择服用角色" value={target} onChange={event => setTarget(event.target.value)}>
      {owned.map(id => <option key={id} value={id}>{getTemplate(id)?.name} · Lv{player.roster[id]!.level}</option>)}
    </select></label>
    {!pillStepPreview(player, target) ? <p className="stage-help">已达当前等级上限，需先破境。</p>
      : recipe === ADVANCED_PILL_ID ? <div className="pill-step"><span>{stock ? `${pill} ×${stock}` : count ? `消耗${herb} ×${unitCost}` : `还差${herb} ×${unitCost - herbs}`}</span>
        <button type="button" disabled={!stock && !count} onClick={() => {
          const result = brewAndTakeAdvanced(player, target);
          if (result === player) return;
          setPlayer(result);
          pushNotice(`${getTemplate(target)?.name} 经验 +${exp} · Lv${result.roster[target]!.level}`);
        }}>{stock ? '使用' : preset === 'cyberpunk' ? '合成并使用' : '炼服'} 1 份 · 经验 +{exp}</button></div>
      : <><PillStep {...props} id={target} />
        <p className="stage-help">先用库存，只补足升一级所需的{pill}，不动高阶存货。</p></>}
    <details className="brew-reserve"><summary>批量备药 · 可制作 {count} 份</summary>
      <p className="stage-help">各配方共用{herb}，制作后无法还原。按需炼服无需提前备药。</p>
      <div className="brew-actions">
        <button type="button" disabled={!count || !!player.battleSession} onClick={() => brew(1)}>制作 1 份</button>
        <button type="button" disabled={!count || !!player.battleSession} onClick={() => brew(count)}>
          {count ? `全部制作 ${count} 份 · 用 ${cost}` : `还差 ${unitCost - herbs} 份原料`}
        </button>
      </div>
    </details>
    </div>
    {player.weaponSpirit ? <section className="mirror-bait-recipe" aria-label="镜饵配方">
      <header><div><p>探索配方 · 普通猎装单场</p><strong>镜饵</strong></div>
        <span>{player.mirrorBait ? '已备好下一场' : `灵草 ${mistHerbs}/${MIRROR_BAIT_HERB_COST}`}</span></header>
      <div className="mirror-bait-outcome"><ResourceArt itemId={MIRROR_BAIT_HERB_ID} preset={preset} fallback={<Sprout className="resource-art" aria-hidden="true" />} />
        <span>灵草 ×{MIRROR_BAIT_HERB_COST}<small>复用当前影铸</small></span><i aria-hidden="true">→</i>
        <div><strong>{(MIRROR_BAIT_BONUS_DROP_CHANCE * 100).toFixed(0)}%</strong><small>胜利额外装备判定</small></div></div>
      <p>敌方加入一具镜铸剑灵。开战消耗，战败不返还，不保证出货。</p>
      <button type="button" disabled={!canMirrorBait || !!player.battleSession} onClick={() => {
        const result = brewMirrorBait(player);
        if (!result.ok) return pushNotice(result.message);
        setPlayer(result.state);
        pushNotice(result.message);
      }}>{player.mirrorBait ? '镜饵已准备' : `炼制镜饵 · 灵草×${MIRROR_BAIT_HERB_COST}`}</button>
    </section> : null}
    </div>
  </section>;
}
