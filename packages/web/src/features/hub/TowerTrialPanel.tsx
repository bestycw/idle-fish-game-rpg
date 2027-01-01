import {
  getStaminaView, getTowerFloor, isContentUnlocked, towerStage, towerRevisitReward, revisitTower,
  getTowerRevisitRemaining, TOWER_MAX_REVISIT_PER_DAY,
  TOWER_MILESTONE_FATE_TOKENS, type PlayerState,
  getEncounterModifier,
} from '@moyu/game-core';

export function TowerTrialPanel({ player, setPlayer, onChallenge, onCharacter, pushNotice, pushObtain }: {
  player: PlayerState; setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onChallenge: () => void; onCharacter: (id: string) => void; pushNotice: (message: string) => void;
  pushObtain: (before: PlayerState, after: PlayerState) => void;
}) {
  const floor = getTowerFloor(player), stage = towerStage(floor), stamina = getStaminaView(player);
  const open = isContentUnlocked(player, 'dungeon', 'tower');
  const highest = floor - 1;
  const milestone = Math.ceil(floor / 5) * 5;
  const revisitLeft = getTowerRevisitRemaining(player);
  return <section className="stage-surface tower-trial" aria-label="修炼塔挑战">
    <header className="stage-panel-heading"><strong>{floor > 30 ? '无尽天劫塔' : '修炼塔'}</strong><span>最高已通 {highest} 层 · 当前 {floor} 层</span></header>
    <div className="tower-trial-layout">
      <nav className="tower-floor-directory" aria-label="塔层进度">
        {Array.from({ length: 7 }, (_, i) => Math.max(1, floor - 2) + i).map(n => {
          const entry = towerStage(n);
          return <div key={n} className={n === floor ? 'current' : n < floor ? 'cleared' : ''}>
            <b>{String(n).padStart(2, '0')}</b><span>{entry.title}</span><small>{n < floor ? '已通' : n === floor ? '当前' : entry.milestone ? '守关' : '待挑战'}</small>
          </div>;
        })}
      </nav>
      <div className="tower-current-stage">
        <header><span>{stage.milestone ? '五层守关' : '逐层试炼'}</span><h3>第 {floor} 层 · {stage.title}</h3></header>
        <div className="tower-enemy-mechanic"><span>守敌机制</span><p>{stage.hint}</p></div>
        {stage.modifierIds.length ? <p className="stage-help">本层固定环境：{stage.modifierIds.map(id => getEncounterModifier(id)?.label).join(' · ')}</p> : null}
        <dl className="stage-facts"><div><dt>消耗</dt><dd>体力 5</dd></div><div><dt>通层修为</dt><dd>基础 +{stage.xiuwei}</dd></div>
          <div><dt>{stage.milestone ? '本层首通' : `第${milestone}层首通`}</dt><dd>命缘币 +{TOWER_MILESTONE_FATE_TOKENS} · 培元丹 ×2</dd></div></dl>
        <p className="stage-help">
          {floor > 30
            ? '已踏入 30 层之上的无尽天劫域：敌势随层数持续攀升，通层兼得丰厚修为与道脉经验。'
            : '真实布阵战斗。胜利升层，失败不发奖；30 层之上开启无尽天劫，刷宝请去秘境与副本。'}
        </p>
        <button type="button" className="stage-primary" disabled={!open || stamina.current < 5} onClick={onChallenge}>
          {!open ? '尚未开放' : stamina.current < 5 ? '体力不足' : `挑战第${floor}层 →`}</button>
        <div className="tower-revisit">
          <div><strong>已通层复修（今日余 {revisitLeft}/{TOWER_MAX_REVISIT_PER_DAY}）</strong><p>{highest ? `第${highest}层 · 体力5换修为${towerRevisitReward(player)}，不升层、不重复首通命缘币` : '击败第一层后开放；卡关时也能继续积累修为'}</p></div>
          <button type="button" className="stage-ghost" disabled={!highest || stamina.current < 5 || revisitLeft <= 0} onClick={() => {
            const result = revisitTower(player);
            if (result.ok) { setPlayer(result.state); pushObtain(player, result.state); }
            pushNotice(result.message);
          }}>{revisitLeft > 0 ? '复修补给' : '今日已满'}</button>
        </div>
        <button type="button" className="stage-text-link" onClick={() => onCharacter('hero')}>修为 {player.currencies.xiuwei} · 查看道友培养 ›</button>
      </div>
    </div>
  </section>;
}
