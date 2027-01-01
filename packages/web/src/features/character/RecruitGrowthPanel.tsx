import { breakthroughLabel, convertMaxStarShards, getProgress, getTemplate, partnerOverview, previewMaxStarConversion, previewRecruitTraining, recruitTrainingBatch, trainRecruit, RECRUIT_TRAINING_CULTIVATION_RATE, RECRUIT_TRAINING_EXP_RATE, type PlayerState } from '@moyu/game-core';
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
  const batch = training.ready && !template.isHero ? recruitTrainingBatch(player, templateId) : null;
  const conversion = previewMaxStarConversion(player, templateId);
  const overview = partnerOverview(player, templateId)!;
  const hasAction = (!template.isHero && training.ready) || conversion.ready || Boolean(feedback);
  if (!hasAction) return null;
  const act = (kind: 'train' | 'convert') => {
    const result = kind === 'train' ? trainRecruit(player, templateId) : convertMaxStarShards(player, templateId);
    if (result.ok) {
      setPlayer(result.state);
      setFeedback(kind === 'train'
        ? `训练完成 · ${overview.statRows.map(row => `${row.label} ${row.before}→${row.after}`).join(' · ')}`
        : result.message);
    }
    onNotice(result.message);
  };
  return <section className="recruit-growth-panel partner-training-panel" aria-label="伙伴成长衔接">
    {!template.isHero ? <div className="recruit-growth-row">
      <div><strong>追赶训练 <span>Lv{progress.level}→{training.level}</span></strong><small>{breakthroughLabel(progress.breakthroughTier)} {progress.cultivationNodes ?? 0}/10 → {breakthroughLabel(training.tier)} {training.nodes}/10</small></div>
      <button type="button" disabled={!training.ready} onClick={() => act('train')}>训练 · {training.cost}修为</button>
      <button type="button" className="partner-training-explain" aria-label="训练说明" aria-expanded={showRules} onClick={() => setShowRules(value => !value)}>{showRules ? '收起' : '说明'}</button>
    </div> : null}
    {!template.isHero ? <div className="partner-training-stats" aria-label="训练属性预览">{overview.statRows.map(row => <div key={row.key}><span>{row.label}</span><strong>{row.before}<i>→</i>{row.after}</strong><small>{row.after > row.before ? `+${row.after - row.before}` : '不变'}</small></div>)}</div> : null}
    {batch && batch.steps > 1 ? <div className="recruit-growth-row batch-training">
      <small>连训 {batch.steps} 次 → Lv{batch.progress.level} · {breakthroughLabel(batch.progress.breakthroughTier)} {batch.progress.cultivationNodes}/10</small>
      <button type="button" onClick={() => {
        setPlayer(batch.state);
        const text = `${template.name}连训 ${batch.steps} 次 · Lv${progress.level} → Lv${batch.progress.level} · 修为 −${batch.cost}`;
        setFeedback(text);
        onNotice(text);
      }}>连训 · {batch.cost}修为</button>
    </div> : null}
    {!template.isHero ? <p>{training.blockedReason ?? '属性预览为单次训练，含当前装备，不含连锁及战斗条件。'}</p> : null}
    {!template.isHero && showRules ? <div className="partner-training-rules" role="region" aria-label="训练规则与费用"><p>经验差额按原需求的{Math.round(RECRUIT_TRAINING_EXP_RATE * 100)}%、修炼按原价的{Math.round(RECRUIT_TRAINING_CULTIVATION_RATE * 100)}%折算修为，合计向上取整。</p><p>每次最多三级、两步修炼。等级最多到主角等级减一，修炼落后主角至少两步；不复制星级、分支或装备。</p></div> : null}
    {feedback ? <p className="partner-training-feedback" role="status">{feedback}</p> : null}
    {conversion.ready ? <div className="recruit-growth-row"><small>满星剩余 {conversion.shards} 碎片 → {conversion.amount} 命缘币</small><button type="button" onClick={() => act('convert')}>转换碎片</button></div> : null}
  </section>;
}
