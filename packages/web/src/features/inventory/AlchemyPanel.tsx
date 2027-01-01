import { useState } from 'react';
import {
  ADVANCED_PILL_ID, BREW_PILL_ID, HERB_ID, brewPills, brewPreview,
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
  const brew = (amount: number) => {
    const result = brewPills(player, amount, recipe);
    if (!result.ok) return pushNotice('材料不足或正在战斗。');
    setPlayer(result.state);
    pushNotice(`已炼成 ${pill} ×${amount}，可回【仙途】一键服丹共鸣全队！`);
  };
  return <section className="alchemy-bench" aria-label="丹炉炼制">
    {unlocked ? <nav className="stage-subnav" aria-label="选择丹方">
      {[BREW_PILL_ID, ADVANCED_PILL_ID].map(id => <button type="button" key={id} aria-pressed={id === recipe}
        onClick={() => setAdvanced(id === ADVANCED_PILL_ID)}>{tItem(id, preset)}</button>)}
    </nav> : null}
    <div className="alchemy-workspace">
    <div className="alchemy-growth">
    <header className="stage-workbench-title">
      <ResourceArt itemId={recipe} preset={preset} />
      <div><p>炼丹备药 · 现有 {stock} 份</p><h3>{pill}</h3></div>
    </header>
    <dl className="alchemy-formula" aria-label="丹药配方成本">
      <div><dt>原料</dt><dd><ResourceArt itemId={HERB_ID} preset={preset} fallback={<Sprout className="resource-art" aria-hidden="true" />} />{herb} <b>×{unitCost}</b></dd></div>
      <span aria-hidden="true">→</span><div><dt>每份效果</dt><dd>道脉经验 <b>+{exp}</b>{recipe === ADVANCED_PILL_ID ? '（单草+20%）' : ''}</dd></div>
    </dl>
    <div className="brew-stock"><strong>{herb} ×{herbs}</strong><button type="button" className="stage-text-link" onClick={onGear}>秘境探索获取 ›</button></div>
    <div className="brew-actions">
      {count <= 1 ? (
        <button type="button" className="col-span-2 w-full whitespace-nowrap" disabled={!count || !!player.battleSession} onClick={() => brew(1)}>
          {count === 1 ? `炼制 1 份 · ${unitCost}草` : `还差 ${Math.max(0, unitCost - herbs)} 份原料`}
        </button>
      ) : (
        <>
          <button type="button" className="whitespace-nowrap" disabled={!count || !!player.battleSession} onClick={() => brew(1)}>炼制 1 份 · {unitCost}草</button>
          <button type="button" className="whitespace-nowrap" disabled={!count || !!player.battleSession} onClick={() => brew(count)}>
            全部炼制 {count} 份 · {cost}草
          </button>
        </>
      )}
    </div>
    <p className="stage-help">道脉共鸣自动同步全队等级，炼成培元丹后在<span className="whitespace-nowrap">【仙途】</span>一键服用即可全员同升。</p>
    </div>
    {player.weaponSpirit ? <section className="mirror-bait-recipe" aria-label="镜饵配方">
      <header><div><p>探索配方 · 秘境奇物</p><strong>镜饵</strong></div>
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
