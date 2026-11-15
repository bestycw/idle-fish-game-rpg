import { skillDisplayFor, type PlayerState } from '@moyu/game-core';
import { LinkedCopy } from '../shared/TermGloss';

/** 召唤/卡池用 · 招牌技说明（与伙伴页 SkillManual 同源数据） */
export function GachaSkillPanel({
  templateId,
  player,
  preview,
  variant = 'default',
}: {
  templateId: string;
  player: PlayerState;
  /** 未获得伙伴也展示 1 星预览 */
  preview?: boolean;
  /** 寻访揭晓：墨底高对比 */
  variant?: 'default' | 'reveal';
}) {
  const reveal = variant === 'reveal';
  const skill = skillDisplayFor(templateId, player);
  if (!skill) {
    return (
      <p className="px-1 py-3 text-center text-xs text-muted-foreground">
        暂无技能数据
      </p>
    );
  }

  const meta = [skill.targetPattern, skill.damageSchool === 'spirit' ? '灵系' : '力系']
    .filter(Boolean)
    .join(' · ');

  return (
    <div className={reveal ? 'gacha-skill-panel' : 'w-full text-left'}>
      <div className={reveal ? 'gacha-skill-head' : 'border-b border-border/40 px-3 py-2'}>
        <div className="flex items-baseline justify-between gap-2">
          <h4 className={reveal ? 'gacha-skill-title' : 'font-display text-base text-primary'}>
            {skill.name}
          </h4>
          <span className={reveal ? 'gacha-skill-qi' : 'shrink-0 font-mono text-[10px] text-muted-foreground'}>
            气 {skill.qiCost}
            {preview ? ' · 预览' : ''}
          </span>
        </div>
        {meta ? (
          <p className={reveal ? 'gacha-skill-meta' : 'mt-0.5 text-[10px] text-muted-foreground'}>{meta}</p>
        ) : null}
      </div>
      <div className={reveal ? 'gacha-skill-body' : 'space-y-2 px-3 py-2.5'}>
        {skill.blurb ? (
          <p className={reveal ? 'gacha-skill-blurb' : 'text-[11px] leading-relaxed text-muted-foreground'}>
            {skill.blurb}
          </p>
        ) : null}
        <p className={reveal ? 'gacha-skill-rules' : 'text-[12px] leading-[1.65] text-foreground/92'}>
          <LinkedCopy text={skill.rulesLine} />
        </p>
        <p className={reveal ? 'gacha-skill-preview' : 'font-mono text-[10px] text-primary/85'}>
          {skill.previewLabel}约 {skill.previewAmount}
          <span className={reveal ? 'gacha-skill-coeff' : 'text-muted-foreground'}>（{skill.coeffLine}）</span>
        </p>
      </div>
    </div>
  );
}
