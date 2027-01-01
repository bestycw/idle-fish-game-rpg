import { breakthroughLabel, convertMaxStarShards, displayStat, formatStat, getProgress, getTemplate, isScaledStatKey, partnerOverview, previewMaxStarConversion, previewRecruitTraining, recruitTrainingBatch, trainRecruit, RECRUIT_TRAINING_CULTIVATION_RATE, type PlayerState } from '@moyu/game-core';
import { useState } from 'react';

export function RecruitGrowthPanel({ player, templateId, setPlayer, onNotice, onFormation: _onFormation }: {
  player: PlayerState; templateId: string;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onNotice: (message: string) => void; onFormation?: () => void;
}) {
  const template = getTemplate(templateId);
  const progress = getProgress(player, templateId);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  if (!template || !progress.owned) return null;
  const training = previewRecruitTraining(player, templateId);
  const canTrain = !template.isHero && training.ready && training.cost > 0;
  const batch = canTrain ? recruitTrainingBatch(player, templateId) : null;
  const conversion = previewMaxStarConversion(player, templateId);
  const overview = partnerOverview(player, templateId)!;
  const hasAction = canTrain || conversion.ready;
  if (!hasAction) {
    return feedback ? (
      <section className="recruit-growth-panel partner-training-panel" aria-label="伙伴成长衔接">
        <p className="partner-training-feedback" role="status">{feedback}</p>
      </section>
    ) : null;
  }
  const act = (kind: 'train' | 'convert') => {
    const result = kind === 'train' ? trainRecruit(player, templateId) : convertMaxStarShards(player, templateId);
    if (result.ok) {
      setPlayer(result.state);
      setFeedback(kind === 'train'
        ? `修为追赶完成 · ${overview.statRows.map(row => {
            const b = isScaledStatKey(row.key) ? formatStat(row.before) : String(row.before);
            const a = isScaledStatKey(row.key) ? formatStat(row.after) : String(row.after);
            return `${row.label} ${b}→${a}`;
          }).join(' · ')}`
        : result.message);
    }
    onNotice(result.message);
  };
  return <section className="recruit-growth-panel partner-training-panel" aria-label="伙伴成长衔接">
    {canTrain ? <div className="recruit-growth-row">
      <div><strong>折价追赶吐纳 <span>{training.level > progress.level ? `Lv.${progress.level}→${training.level}` : `Lv.${progress.level}`}</span></strong><small>{breakthroughLabel(progress.breakthroughTier)} {progress.cultivationNodes ?? 0}/10重 → {breakthroughLabel(training.tier)} {training.nodes}/10重（35% 折价）</small></div>
      <button type="button" onClick={() => act('train')}>一键追赶 · {training.cost}修为</button>
      <button type="button" className="partner-training-explain" aria-label="追赶说明" aria-expanded={showRules} onClick={() => setShowRules(value => !value)}>{showRules ? '收起' : '说明'}</button>
    </div> : null}
    {canTrain ? <div className="partner-training-stats" aria-label="训练属性预览">{overview.statRows.map(row => {
      const scaled = isScaledStatKey(row.key);
      const bVal = scaled ? displayStat(row.before) : row.before;
      const aVal = scaled ? displayStat(row.after) : row.after;
      return <div key={row.key}><span>{row.label}</span><strong>{bVal}<i>→</i>{aVal}</strong><small>{aVal > bVal ? `+${aVal - bVal}` : '不变'}</small></div>;
    })}</div> : null}
    {batch && batch.steps > 1 ? <div className="recruit-growth-row batch-training">
      <small>连追 {batch.steps} 境 → Lv{batch.progress.level} · {breakthroughLabel(batch.progress.breakthroughTier)} {batch.progress.cultivationNodes}/10</small>
      <button type="button" onClick={() => {
        setPlayer(batch.state);
        const text = `${template.name}连追 ${batch.steps} 境 · 修为 −${batch.cost}`;
        setFeedback(text);
        onNotice(text);
      }}>一键全追 · {batch.cost}修为</button>
    </div> : null}
    {canTrain && showRules ? <div className="partner-training-rules" role="region" aria-label="追赶规则与费用"><p>等级已随道脉共鸣自动同步主角；当主角经脉重数或大境领先时，落后道友可按原修为消耗的{Math.round(RECRUIT_TRAINING_CULTIVATION_RATE * 100)}%折价一键追赶至主角同境同重。</p><p>不复制星级、分支或装备，原溢出经验完整保留。</p></div> : null}
    {feedback ? <p className="partner-training-feedback" role="status">{feedback}</p> : null}
    {conversion.ready ? <div className="recruit-growth-row"><small>满星剩余 {conversion.shards} 碎片 → {conversion.amount} 命缘币</small><button type="button" onClick={() => act('convert')}>转换碎片</button></div> : null}
  </section>;
}
