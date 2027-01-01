import {
  SLOT_NAMES,
  LEGACIES, RETURN_ARROW, arrowName, ARROW_VARIANTS,
  bagCellSignature,
  describeSetOnItem,
  formatAffixLine,
  formatConditionLine,
  formatGemLine,
  formatPower,
  itemPower,
  getT3Def,
  listBaseStatLines,
  listEffectAffixLines,
  type Equipment,
  type RollQuality,
  type WorldPreset,
  equipmentSignatureRoll,
} from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { equipmentDisplayName, equipmentRarityStyle } from '@/lib/equipmentRarity';
import { EquipmentRarityBadge } from '@/components/game/EquipmentRarityBadge';
import { EquipmentArt } from '@/components/game/EquipmentArt';

type EquipTooltipProps = {
  item: Equipment;
  compact?: boolean;
  setPieceCount?: number;
  className?: string;
  preset?: WorldPreset;
  /** 与角色六核玄器位统一的仙道战力换算倍率 */
  powerScale?: number;
};

function DiamondMark() {
  return (
    <span
      className="mt-[0.4em] size-1.5 shrink-0 rotate-45 bg-current opacity-45"
      aria-hidden
    />
  );
}

function qualityClass(quality: RollQuality): string {
  if (quality === 'max') return 'text-primary';
  if (quality === 'min') return 'text-muted-foreground';
  return 'text-foreground/90';
}

function AffixRow({
  affix,
  tone,
  compact,
}: {
  affix: Equipment['affixes'][number];
  tone?: string;
  compact?: boolean;
}) {
  const formatted = formatAffixLine(affix);
  return (
    <div
      className={cn(
        'flex items-start gap-1.5 leading-snug',
        compact ? 'text-[10px]' : 'text-[11px]',
        tone ?? qualityClass(formatted.rollQuality),
      )}
    >
      <DiamondMark />
      <p className="min-w-0 flex-1">
        <span className="tabular-nums">{formatted.valueText}</span>
        {' '}
        {formatted.sentence}
        {' '}
        <span className="font-mono text-[0.92em] text-muted-foreground">
          {formatted.rangeText}
        </span>
      </p>
    </div>
  );
}

/** 暗黑式装备读条：底子 / 随机词 / 效果词 / 孔 / 套装分层。 */
export function EquipTooltip({
  item,
  compact = false,
  setPieceCount,
  className,
  preset,
  powerScale,
}: EquipTooltipProps) {
  const baseRows = listBaseStatLines(item);
  const effects = listEffectAffixLines(item);
  const gemLine = item.gemId ? formatGemLine(item.gemId) : undefined;
  const setInfo = describeSetOnItem(item, setPieceCount);
  const rareAffixes = item.rareAffixes ?? [];
  const signatureRoll = equipmentSignatureRoll(item);
  const signature = bagCellSignature(item);
  const showSignature = Boolean(signature) && !item.name.includes(signature);

  return (
    <div className={cn('equip-tooltip-body max-w-full overflow-hidden text-left', compact && 'equip-tooltip-compact', className)}
      data-rarity={item.rarity} style={equipmentRarityStyle(item.rarity)}>
      <header className="equip-inspect-heading">
        <div className="equip-inspect-icon"><EquipmentArt slot={item.slot} preset={preset} itemName={item.name} /></div>
        <div className="equip-inspect-identity">
        <strong
          className={cn(
            'min-w-0 break-words font-display tracking-wide',
            compact ? 'text-xs' : 'text-sm',
            'equip-tooltip-title equip-rarity-name',
          )}
        >
          {item.enhanceLevel > 0 ? `+${item.enhanceLevel} ` : ''}
          {equipmentDisplayName(item)}
          {showSignature ? ` · ${signature}` : ''}
        </strong>
      <div className="equip-tooltip-tier">
        <EquipmentRarityBadge rarity={item.rarity} />
        <span>{SLOT_NAMES[item.slot] ?? item.slot}</span>
        <span>装等 {item.itemLevel ?? 1}</span>
      </div>
        </div>
        {(() => {
          const rawPow = itemPower(item);
          const scaled = powerScale && powerScale > 1 ? Math.round(rawPow * powerScale) : rawPow;
          const label = powerScale && powerScale > 1 ? formatPower(scaled) : String(rawPow);
          return (
            <div className="equip-inspect-power">
              <b>{label}</b>
              <span>{powerScale && powerScale > 1 ? '仙道战力' : '战力'}</span>
            </div>
          );
        })()}
      </header>
      <div className="equip-inspect-marks">
        {item.firstNamedDrop ? <span className="loot-chase-tag">首次寻得</span> : null}
        {signatureRoll?.quality ? <span className="loot-roll-tag">{signatureRoll.quality}器纹</span> : null}
        {item.effectAffixId && getT3Def(item.effectAffixId)?.sourceOnly ? <span className="equipment-advanced-tag">高阶器纹</span> : null}
      </div>
      {item.scavenged && <p className="stage-help">拾遗装备 · 可正常穿戴，分解仅返还部分强化投入。</p>}
      {baseRows.length > 0 ? (
        <section className="equip-inspect-section" aria-label="基础属性">
          <h4>基础属性</h4>
          <dl className="equip-inspect-stats">
            {baseRows.map((row, idx) => (
              <div key={`${row.stat}-${idx}`}>
                <dt>{row.sentence}</dt>
                <dd>{row.displayed}
                {row.enhanceDelta > 0 ? (
                  <small>
                    (+{row.enhanceDelta})
                  </small>
                ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {item.inheritance && LEGACIES[item.inheritance] ? <section className="equip-inspect-section equip-inspect-feature">
        <h4>传承</h4><strong>{LEGACIES[item.inheritance].name}</strong><p>{LEGACIES[item.inheritance].hint}</p>
      </section> : null}
      {item.ruleId === 'return_arrow' ? <section className="equip-inspect-section equip-inspect-feature">
        <h4>规则</h4><strong>{arrowName(item.arrowVariant)}</strong>
        <p>{item.arrowVariant && ARROW_VARIANTS[item.arrowVariant]?.hint}{RETURN_ARROW.hint}</p>
      </section> : null}
      {effects.length > 0 ? (
        <section className="equip-inspect-section equip-inspect-feature" aria-label="器纹效果">
          <h4>器纹</h4>
          {effects.map((fx, idx) => (
            <div key={`${fx.name}-${idx}`}>
              <strong>{fx.name}</strong>
              <p className="equip-effect-description">{fx.description}</p>
              {signatureRoll?.rolled ? <small className="loot-roll-range">
                范围 {signatureRoll.min}–{signatureRoll.max}{signatureRoll.unit}
              </small> : null}
            </div>
          ))}
        </section>
      ) : null}
      {item.affixes.length > 0 ? (
        <section className="equip-inspect-section" aria-label="随机词缀">
          <h4>随机词缀</h4>
          <div className="space-y-0.5">
            {item.affixes.map((a, idx) => (
              <AffixRow key={`${a.defId}-${idx}`} affix={a} compact={compact} />
            ))}
          </div>
        </section>
      ) : null}

      {(item.conditions ?? []).length > 0 ? (
        <section className="equip-inspect-section" aria-label="条件词缀">
          <h4>条件词缀</h4>
          <div className="space-y-0.5">
            {(item.conditions ?? []).map((c, idx) => {
              const formatted = formatConditionLine(c);
              return (
                <div
                  key={`${c.defId}-${idx}`}
                  className={cn(
                    'equip-condition-row flex items-start gap-1.5 leading-snug text-violet-300/95',
                    compact ? 'text-[10px]' : 'text-[11px]',
                  )}
                >
                  <DiamondMark />
                  <p className="min-w-0 flex-1">
                    <span className="font-semibold text-violet-200">条件 · </span>
                    <span className="tabular-nums">{formatted.valueText}</span>
                    {' '}
                    {formatted.sentence}
                    {' '}
                    <span className="font-mono text-[0.92em] text-stone-400">
                      {formatted.rangeText}
                    </span>
                    {c.extreme ? (
                      <span className="ml-1 text-amber-300">极</span>
                    ) : null}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {rareAffixes.length > 0 ? (
        <section className="equip-inspect-section equip-inspect-rare" aria-label="稀有词缀">
          <h4>稀有词缀</h4>
          <div className="space-y-0.5">
            {rareAffixes.map((a, idx) => (
              <AffixRow
                key={`rare-${a.defId}-${idx}`}
                affix={a}
                compact={compact}
                tone="text-amber-300/95"
              />
            ))}
          </div>
        </section>
      ) : null}

      {gemLine ? (
        <section className="equip-inspect-section">
          <h4>镶嵌</h4>
          <p
            className={cn(
              'text-sky-300/90',
              compact ? 'text-[10px]' : 'text-[11px]',
            )}
          >
            {gemLine}
          </p>
        </section>
      ) : null}

      {setInfo ? (
        <section className="equip-inspect-section equip-inspect-set">
          <h4>套装</h4>
          <div className="space-y-0.5">
            <p
              className={cn(
                'font-medium text-primary',
                compact ? 'text-[10px]' : 'text-[11px]',
              )}
            >
              {setInfo.name}
              {setPieceCount != null ? (
                <span className="ml-1.5 font-mono text-[10px] font-normal text-primary/70">
                  {Math.min(setInfo.count, 4)}/4
                </span>
              ) : null}
            </p>
            {!compact ? (
              <p className="text-[10px] text-muted-foreground">{setInfo.blurb}</p>
            ) : null}
            {setInfo.bonuses.map((b, idx) => (
              <p
                key={`${b.pieces}-${idx}`}
                className={cn(
                  compact ? 'text-[10px]' : 'text-[11px]',
                  b.active ? 'text-primary/90' : 'text-muted-foreground/70',
                )}
              >
                {b.label}
              </p>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
