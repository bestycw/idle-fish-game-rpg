import { buildDirectionsForPartner, comparePartnerSwap, getTemplate, MAX_PARTY_SIZE, partnerOverview, partyToolCoverage, RARITY_LABELS, roleLabel, summarizeGachaReceipts, targetPatternLabel, type GachaPullItem, type PlayerState } from '@moyu/game-core';
import { rarityNameTone } from '@/lib/tones';
import { InkPortrait } from '@/components/game/InkArt';
import { useMemo, useState } from 'react';
import { PartnerBuildHint } from '../character/PartnerBuildHint';

export function GachaReceiptPanel({ player, items, onOpen, onDeploy, onFormation, setPlayer, pushNotice }: {
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (message: string) => void;
  onDeploy: (id: string) => void;
  onFormation: () => void;
  player: PlayerState; items: GachaPullItem[]; onOpen: (id: string) => void;
}) {
  const [swapTargets, setSwapTargets] = useState<Record<string, string>>({});
  const receipts = useMemo(() => summarizeGachaReceipts(items), [items]);
  const currentTools = new Set(partyToolCoverage(player).map(tool => tool.label));
  const newCount = items.filter(item => item.kind === 'new').length;
  const dust = receipts.reduce((sum, receipt) => sum + receipt.stardust, 0);
  const goldReturned = receipts.reduce((sum, receipt) => sum + (receipt.gold ?? 0), 0);
  const ticketsReturned = receipts.reduce((sum, receipt) => sum + (receipt.tickets ?? 0), 0);
  const shards = receipts.reduce((sum, receipt) => sum + receipt.shards, 0);
  return <section className="partner-receipt-panel" aria-label="寻访收获与用途">
    <header><div><span className="partner-eyebrow">寻访卷宗</span><h3>上次收获</h3></div><small>{items.length} 次寻访 · {receipts.length} 名道友</small></header>
    <div className="partner-receipt-total">
      <span>新识 <b>{newCount}</b></span>
      <span>重复 <b>{items.length - newCount}</b></span>
      {shards > 0 ? <span>碎片 <b>+{shards}</b></span> : null}
      {goldReturned > 0 ? <span>灵石返礼 <b>+{goldReturned}</b></span> : null}
      {ticketsReturned > 0 ? <span>寻访帖返礼 <b>+{ticketsReturned}</b></span> : null}
      {dust > 0 && goldReturned === 0 && ticketsReturned === 0 ? <span>满星返礼 <b>已入账</b></span> : null}
    </div>
    <div className={receipts.length === 1 ? 'partner-receipt-list !grid-cols-1' : 'partner-receipt-list'}>
      {receipts.map(receipt => {
        const summary = partnerOverview(player, receipt.templateId);
        const template = getTemplate(receipt.templateId);
        if (!summary || !template) return null;
        const added = summary.tools.filter(tool => !currentTools.has(tool.label));
        const builds = buildDirectionsForPartner(player, receipt.templateId);
        const fieldIds = Object.keys(player.formation).filter(id => id !== 'hero' && id !== receipt.templateId);
        const selectedTarget = swapTargets[receipt.templateId] && fieldIds.includes(swapTargets[receipt.templateId])
          ? swapTargets[receipt.templateId]! : fieldIds[0];
        const swap = selectedTarget ? comparePartnerSwap(player, receipt.templateId, selectedTarget) : null;
        return <article className="partner-receipt" key={receipt.templateId} data-rarity={receipt.rarity}>
          <div className="partner-receipt-top">
            <InkPortrait
              id={receipt.templateId}
              fallbackGlyph={receipt.name.slice(0, 1)}
              highlight={receipt.rarity === 'legendary'}
              transparentFallback
              className="h-11 w-11 shrink-0 rounded-lg border border-white/15 bg-[#101c22]"
              glyphClassName={rarityNameTone(receipt.rarity)}
            />
            <div className="partner-receipt-name"><h4 className={rarityNameTone(receipt.rarity)}>{receipt.name}<span>{RARITY_LABELS[receipt.rarity]}</span></h4><small>{roleLabel(template.role)} · Lv{summary.progress.level} · ★{summary.progress.star}</small></div>
            {summary.onField ? <strong>已上阵 · {player.formation[receipt.templateId]}号位</strong>
              : Object.keys(player.formation).length < MAX_PARTY_SIZE
                ? <button type="button" className="stage-primary" onClick={() => onDeploy(receipt.templateId)}>上阵 · {receipt.name}</button>
                : <button type="button" className="partner-link-button" onClick={onFormation}>布阵详情 ›</button>}
          </div>
          <p className="partner-skill-line"><strong>{summary.skill.name}</strong><span>{targetPatternLabel(summary.skill.targetPattern)} · 耗气{summary.skill.qiCost}</span></p>
          <div className="partner-tool-list">{summary.tools.map(tool => <span key={tool.label} className="partner-tool">{tool.label}{tool.conditional ? '·条件' : tool.source === 'gear' ? '·装' : ''}</span>)}</div>
          {!summary.onField && Object.keys(player.formation).length >= MAX_PARTY_SIZE && fieldIds.length > 0 && <details className="partner-build-hint">
            <summary><span>五人换位对比</span><strong>看能力变化</strong><small>装备不自动转移</small></summary>
            <div>
              <label className="flex items-center gap-2 text-xs">
                替下
                <select aria-label={`选择由谁让位给${receipt.name}`} value={selectedTarget}
                  onChange={event => setSwapTargets(current => ({ ...current, [receipt.templateId]: event.target.value }))}>
                  {fieldIds.map(id => <option key={id} value={id}>{getTemplate(id)?.name ?? id}</option>)}
                </select>
              </label>
              {swap && <p>
                {swap.replacedName} · {swap.slot}号位 → {swap.incomingName}
                {swap.gained.length ? `；新增 ${swap.gained.join('、')}` : '；无新增能力标签'}
                {swap.lost.length ? `；失去 ${swap.lost.join('、')}` : '；不失去现有能力标签'}
                {swap.outgoingGearCount ? `。${swap.replacedName}仍保留自己的${swap.outgoingGearCount}件装备` : ''}
              </p>}
              {swap && <button type="button" className="partner-link-button"
                disabled={Boolean(player.battleSession)}
                onClick={() => {
                  setPlayer(swap.state);
                  pushNotice(`${swap.incomingName}已进入${swap.slot}号位；原伙伴装备保留在原角色身上。`);
                }}>按此对比替换阵位 ›</button>}
            </div>
          </details>}
          <div className="partner-receipt-use">
            <span className={`partner-receipt-kind ${receipt.isNew ? 'is-new' : ''}`}>{receipt.isNew ? '新道友' : '重复'}{receipt.copies > 1 ? ` ×${receipt.copies}` : ''}</span>{' '}
            <small>{added.length ? `当前队伍未携带：${added.map(tool => tool.label).join('、')}` : summary.onField ? '已在阵中，可继续培养与调整打法' : '队伍已有同类手段，可比较技能与配装'}</small>
          </div>
          <PartnerBuildHint rows={builds} label="搭配线索" />
          <footer><span>{(() => {
            const bits: string[] = [];
            if (receipt.shards > 0) bits.push(`碎片 +${receipt.shards}`);
            if ((receipt.gold ?? 0) > 0) bits.push(`灵石 +${receipt.gold}`);
            if ((receipt.tickets ?? 0) > 0) bits.push(`寻访帖 +${receipt.tickets}`);
            if (bits.length === 0 && receipt.stardust > 0) bits.push('满星返礼');
            return bits.length > 0 ? bits.join(' · ') : `装备 ${summary.gearCount}/6 · ${summary.training.ready ? '可追赶训练' : '自由培养'}`;
          })()}</span>
            <button type="button" className="partner-link-button" onClick={() => onOpen(receipt.templateId)}>培养配装 →</button></footer>
        </article>;
      })}
    </div>
  </section>;
}
