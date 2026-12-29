/** 独立开发验收入口，未被 App 导入，不读写 localStorage。 */
import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { createInitialPlayer, createRng, generateEquipment, EMPTY_SETTLEMENT, type EquipSlot } from '@moyu/game-core';
import { EquipBagCell } from '@/features/inventory/EquipBagCell';
import { EquipTooltip } from '@/features/inventory/EquipTooltip';
import { CharacterSheet } from '@/features/character/CharacterScreens';
import { LootStage } from '@/features/result/LootStage';
import { LootPreviewStrip } from '@/components/game/LootPreviewStrip';
import { EquipmentRarityBadge } from '@/components/game/EquipmentRarityBadge';
import { EquipmentForgePanel } from '@/features/inventory/EquipmentForgePanel';
import { EQUIPMENT_RARITIES } from '@/lib/equipmentRarity';
import '@/index.css';
import '@/console.css';
import '@/game-stage.css';
import '@/equipment-rarity.css';

const examples = EQUIPMENT_RARITIES.map((rarity, index) => ({
  ...generateEquipment(createRng(803 + index), 'weapon', { rarity, itemLevel: 1 }),
  id: `audit-${rarity}`,
}));
const bodySlots: EquipSlot[] = ['head', 'chest', 'hands', 'legs', 'feet'];
const bodyExamples = EQUIPMENT_RARITIES.map((rarity, index) => ({
  ...generateEquipment(createRng(903 + index), bodySlots[index], { rarity, itemLevel: 1 }),
  id: `audit-body-${rarity}`,
}));
const initial = createInitialPlayer(703);
initial.inventory = [...examples, ...bodyExamples];
initial.characterEquip = { hero: Object.fromEntries(bodyExamples.map(item => [item.slot, item.id])) };
initial.equipmentFragments = 32;
bodyExamples[0].name = '普通人的冠';
const settlement = { ...EMPTY_SETTLEMENT, equipment: examples[0], bonusEquipment: examples.slice(1) };

function RarityCheck() {
  const [player, setPlayer] = useState(initial);
  const [selected, setSelected] = useState(examples[0]);
  const [message, setMessage] = useState('');
  return <main className="equipment-audit">
    <header><h1>装备品级验收</h1><p>开发测试 · 不连接玩家存档 · 不发放正式奖励</p></header>
    <section aria-label="五档装备状态"><h2>行囊：普通 / 选中 / 新获得 / 已穿戴</h2>
      <div className="audit-cell-grid">{examples.map(item => <div key={item.id}><EquipmentRarityBadge rarity={item.rarity} />
        <div className="audit-cell"><EquipBagCell item={item} onSelect={() => setSelected(item)} /></div>
        <div className="audit-cell"><EquipBagCell item={item} selected onSelect={() => setSelected(item)} /></div>
        <div className="audit-cell"><EquipBagCell item={item} unseen onSelect={() => setSelected(item)} /></div>
        <div className="audit-cell"><EquipBagCell item={item} worn onSelect={() => setSelected(item)} /></div>
      </div>)}</div>
      <div className="audit-tooltip"><EquipTooltip item={selected} /></div>
    </section>
    <section className="stage-dungeon-detail" aria-label="五档掉落预览"><h2>随机掉落：框色表示上限</h2>
      <LootPreviewStrip preset="xianxia" tiles={EQUIPMENT_RARITIES.map((rarityFrame, equipSlot) => ({
        kind: 'equip_random', equipSlot, rarityFrame, dropChance: .2, showSetDot: false, showT3Dot: false,
      }))} />
    </section>
    <section aria-label="五档角色装备槽"><h2>角色装备槽：五档混搭</h2><div className="audit-character">
      <CharacterSheet player={player} templateId="hero" setPlayer={setPlayer} onBack={() => setMessage('验收页不进行导航')} onNotice={setMessage} />
    </div></section>
    <section aria-label="五档结算"><h2>多件掉落选择与检视</h2>
      <LootStage player={player} settlement={settlement} setPlayer={setPlayer} />
    </section>
    <section aria-label="锻造结果验收"><h2>工坊：成品品级</h2>
      <EquipmentForgePanel player={player} setPlayer={setPlayer} pushNotice={setMessage} />
    </section>
    {message ? <p role="status">{message}</p> : null}
  </main>;
}

createRoot(document.getElementById('root')!).render(<RarityCheck />);
