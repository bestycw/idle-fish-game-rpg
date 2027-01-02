import {
  BREW_PILL_ID, HERB_ID, brewPills, brewPreview,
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
  const recipe = BREW_PILL_ID;
  const pill = tItem(recipe, preset);
  const { herbs, stock, count, unitCost } = brewPreview(player, recipe);
  const mistHerbs = player.materials?.[MIRROR_BAIT_HERB_ID] ?? 0;
  const canMirrorBait = Boolean(player.weaponSpirit && !player.mirrorBait &&
    mistHerbs >= MIRROR_BAIT_HERB_COST);
  const brew = (amount: number) => {
    const result = brewPills(player, amount, recipe);
    if (!result.ok) return pushNotice('材料不足或正在战斗。');
    setPlayer(result.state);
    pushNotice(`已炼成 ${pill} ×${amount}，可回【仙途】一键服丹共鸣全队！`);
  };
  const hasLegacyHerbs = herbs >= unitCost;
  return <section className="alchemy-bench" aria-label="洞府丹炉">
    <div className="alchemy-workspace">
    <div className="alchemy-growth">
    <header className="stage-workbench-title">
      <ResourceArt itemId={recipe} preset={preset} />
      <div><p>直出丹房 · 当前库存 {stock} 颗</p><h3>当境培元丹</h3></div>
    </header>
    {hasLegacyHerbs ? (
      <>
        <p className="stage-help">检测到老档存量旧灵草 ×{herbs}，可一键无损炼成 {pill}（清仓后无需再采草中转）。</p>
        <div className="brew-actions">
          <button type="button" className="col-span-2 w-full whitespace-nowrap" disabled={!count || !!player.battleSession} onClick={() => brew(count)}>
            一键清仓炼丹 · 产 {pill} ×{count}
          </button>
        </div>
      </>
    ) : (
      <div className="space-y-2 text-xs text-stone-300/90">
        <p>双界摸鱼台已升级为<b className="text-amber-200">每 3 小时直接产出当境培元丹</b>，秘境通关亦直掉培元丹，告别繁琐灵草中转。</p>
        <p className="text-[11px] text-stone-400">道脉共鸣自动同步全队等级：备足丹药后在【仙途】一键服丹，全员同步升级。</p>
        <button type="button" className="stage-text-link" onClick={onGear}>前往山海秘境获取更多培元丹 ›</button>
      </div>
    )}
    </div>
    {player.weaponSpirit && mistHerbs > 0 ? <section className="mirror-bait-recipe" aria-label="镜饵配方">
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
