import { cn } from '@/lib/utils';

const TEN_ORDINAL = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'] as const;

export function GachaCardBack({
  legendaryHint = false,
  compact = false,
  variant = 'default',
  index,
}: {
  legendaryHint?: boolean;
  compact?: boolean;
  /** 十连：墨金卷宗背 */
  variant?: 'default' | 'ten';
  /** 十连序号 0–9 */
  index?: number;
}) {
  const ten = variant === 'ten';
  const ordinal = index != null && index >= 0 && index < 10 ? TEN_ORDINAL[index] : null;

  return (
    <div
      className={cn(
        'gr-card-back',
        ten && 'gr-card-back-ten',
        compact && !ten && 'gr-card-back-compact',
        legendaryHint && 'gr-card-back-leg',
      )}
    >
      {ten ? (
        <>
          <span className="gr-card-back-ten-bracket gr-card-back-ten-bracket-tl" aria-hidden />
          <span className="gr-card-back-ten-bracket gr-card-back-ten-bracket-br" aria-hidden />
          <div className="gr-card-back-ten-river" aria-hidden />
          <div className="gr-card-back-seal" aria-hidden>
            <span className="gr-card-back-seal-inner">卷</span>
          </div>
          {ordinal ? <span className="gr-card-back-ten-idx">第{ordinal}卷</span> : null}
        </>
      ) : (
        <>
          <span className={cn('gr-card-back-mark', compact && 'text-xl')}>卷</span>
          {!compact ? <span className="gr-card-back-sub">长河</span> : null}
        </>
      )}
    </div>
  );
}
