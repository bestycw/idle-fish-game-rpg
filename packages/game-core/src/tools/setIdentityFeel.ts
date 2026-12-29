import { readFileSync } from 'node:fs';
import type { EquipSlot, PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { generateEquipment } from '../equipment/generate.js';
import { listRegionChallenges, selectRegionChallenge } from '../chapter/region.js';
import { buildRegionBattle } from '../chapter/regionBattle.js';
import { runAutoBattle } from '../combat/combat.js';
import { characterPower } from '../equipment/power.js';
import { loadoutT3Ids } from '../equipment/loadout.js';

const SLOTS: EquipSlot[] = ['weapon', 'chest', 'hands', 'feet'];

function dress(base: PlayerState, mode: 'set' | 'loose', rarity: 'uncommon' | 'rare' = 'rare') {
  const items = SLOTS.map(slot => {
    // 两组使用相同种子：装备本身完全相同，唯一区别是是否带套装标记。
    const item = generateEquipment(createRng(700 + SLOTS.indexOf(slot)), slot, {
      rarity, itemLevel: 19, setIdChance: 0,
    });
    return mode === 'set' ? { ...item, setId: 'set_pojun' } : item;
  });
  return { ...base, inventory: [...base.inventory.filter(item => !SLOTS.includes(item.slot) || !Object.values(base.characterEquip?.hero ?? {}).includes(item.id)), ...items],
    characterEquip: { ...base.characterEquip, hero: { ...base.characterEquip?.hero, ...Object.fromEntries(items.map(item => [item.slot, item.id])) } } };
}

function fight(state: PlayerState, region: number, seeds: number, danger = 0) {
  let wins = 0, turns = 0;
  // 险境档位只用于构造对照敌人，两组使用完全相同的开放记录。
  const ready = danger ? { ...state, worldProgress: { ...state.worldProgress!, dangerClears: { ...state.worldProgress!.dangerClears, [region]: Math.max(4, danger - 1) } } } : state;
  for (let seed = 1; seed <= seeds; seed++) {
    const boss = listRegionChallenges(ready, region, danger).find(choice => choice.finale)!;
    const battle = buildRegionBattle({ ...selectRegionChallenge(ready, boss.id)!, seed })!;
    const final = runAutoBattle(battle, seed);
    if (final.status === 'won') { wins++; turns += final.turn; }
    }
  return { 胜场: wins, 样本: seeds, 胜率: +(wins / seeds).toFixed(3), 胜局平均回合: wins ? +(turns / wins).toFixed(1) : null };
}

export function setIdentityFeelReport() {
  const records = JSON.parse(readFileSync(new URL('../../../../docs/verification/2026-12-07-hard-entry/baseline-players.json', import.meta.url), 'utf8'));
  const scenarios: [string, number, number][] = [['第二地区险境2', 2, 2], ['第一地区险境3', 1, 3]];
  const rows = [0, 3, 6].map(index => {
    const base = structuredClone(records[index].player) as PlayerState;
    const sameSet = dress(base, 'set', 'rare'), sameLoose = dress(base, 'loose', 'rare');
    const lowSet = dress(base, 'set', 'uncommon');
    return { 种子: records[index].seed, 已通地区: base.chapterCleared,
      战力: { 良品套装: characterPower(sameSet, 'hero'), 良品散件: characterPower(sameLoose, 'hero') },
      套装器纹: loadoutT3Ids(sameSet, 'hero'), 散件器纹: loadoutT3Ids(sameLoose, 'hero'),
      对照: scenarios.map(([名称, region, danger]) => ({
        场景: 名称,
        同为良品: { 四件套: fight(sameSet, region, 200, danger), 散件: fight(sameLoose, region, 200, danger) },
        套装低一档: { 精良四件套: fight(lowSet, region, 200, danger), 良品散件: fight(sameLoose, region, 200, danger) },
      })) };
  });
  return {
    说明: '三份真实资源存档，同一队伍与敌人、相同种子区间，真实引擎自动战斗。只替换主角武器、胸甲、手套、靴子四个槽位（装等19）。同品质对照：两组装备由相同种子生成，唯一区别是是否带破军套装标记。低一档对照：套装件为精良、散件为良品。险境档位仅用于构造对照敌人。不是自然掉落、玩家胜率或留存证据。',
    样本: rows,
  };
}

if (process.argv[1]?.endsWith('/setIdentityFeel.js')) console.log(JSON.stringify(setIdentityFeelReport(), null, 2));
