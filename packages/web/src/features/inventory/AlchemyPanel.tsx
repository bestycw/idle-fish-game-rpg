import {
  BREW_PILL_ID,
  brewPills,
  brewPreview,
  resolveWorldPreset,
  tItem,
  type PlayerState,
} from '@moyu/game-core';
import { ResourceArt } from '@/components/game/ItemArt';

type Props = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (message: string) => void;
};

/** V26：仅保留老档旧灵草一键清仓折算培元丹，彻底拆除废弃镜饵与旧版变更公告牌 */
export function AlchemyPanel({ onGear, ...props }: Props & { onGear: () => void }) {
  const { player, setPlayer, pushNotice } = props;
  const preset = resolveWorldPreset(player);
  const recipe = BREW_PILL_ID;
  const pill = tItem(recipe, preset);
  const { herbs, stock, count, unitCost } = brewPreview(player, recipe);
  const brew = (amount: number) => {
    const result = brewPills(player, amount, recipe);
    if (!result.ok) return pushNotice('材料不足或正在战斗。');
    setPlayer(result.state);
    pushNotice(`已炼成 ${pill} ×${amount}，可回【仙途】一键服丹共鸣全队！`);
  };
  if (herbs < unitCost) {
    return (
      <section className="alchemy-bench" aria-label="当境培元丹">
        <div className="space-y-2 text-xs text-stone-300">
          <div className="flex items-center gap-2.5">
            <ResourceArt itemId={recipe} preset={preset} />
            <div>
              <p className="text-[11px] text-stone-400">当前库存 {stock} 颗</p>
              <h3 className="font-display text-sm font-semibold text-amber-100">当境培元丹</h3>
            </div>
          </div>
          <button type="button" className="stage-text-link" onClick={onGear}>
            前往山海秘境获取培元丹 ›
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="alchemy-bench" aria-label="旧灵草一键炼丹">
      <div className="alchemy-workspace">
        <div className="alchemy-growth">
          <header className="stage-workbench-title">
            <ResourceArt itemId={recipe} preset={preset} />
            <div>
              <p>老档旧草清仓 · 库存 {stock} 颗</p>
              <h3>当境培元丹</h3>
            </div>
          </header>
          <p className="stage-help">存量旧灵草 ×{herbs} 可一键无损炼成 {pill}。</p>
          <div className="brew-actions">
            <button
              type="button"
              className="col-span-2 w-full whitespace-nowrap"
              disabled={!count || !!player.battleSession}
              onClick={() => brew(count)}
            >
              一键炼成 · {pill} ×{count}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
