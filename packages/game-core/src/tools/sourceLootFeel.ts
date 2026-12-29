/** 可复现的奖励路径统计，不进入战斗、不读写玩家存档。 */
import { createInitialPlayer, loadOrCreatePlayer } from '../save/player.js';
import { grantDungeonReward } from '../dungeon/lootTables.js';
import { getSourceDropProfile, SIGNATURE_GEAR } from '../equipment/sourceLoot.js';

const sources = ['gear_break_wall', 'gear_arrow_lane', 'gear_raider_trail', 'gear_spirit_gate', 'gear_oil_well', 'gear_shield_vault'];
const base = loadOrCreatePlayer({ load: () => createInitialPlayer(713), save: () => {}, clear: () => {} });
const trials = 2000;
const pct = (count: number, total: number) => Number((count / Math.max(1, total) * 100).toFixed(2));

for (const source of sources) {
  const profile = getSourceDropProfile(source)!;
  const names = new Set(SIGNATURE_GEAR.filter(def => def.dungeonId === source).map(def => def.name as string));
  const slots = new Set<string>();
  let items = 0, signature = 0, preferred = 0;
  for (let i = 0; i < trials; i++) {
    const result = grantDungeonReward({ ...base, seed: 1009 + i * 7919 }, source);
    for (const item of [result.loot, ...result.bonusLoot]) {
      if (!item) continue;
      items++;
      slots.add(item.slot);
      if (names.has(item.name)) signature++;
      if (profile.preferredSlots.includes(item.slot)) preferred++;
    }
  }
  console.log(JSON.stringify({
    来源: source, 胜利结算样本: trials, 装备件数: items,
    来源特色比例: pct(signature, items), 偏好槽位比例: pct(preferred, items), 出现槽位数: slots.size,
  }));
}

let sessionsWithSignature = 0, sessionsWithBoth = 0, allEquipment = 0;
const sessions = 300;
const wallNames = new Set(SIGNATURE_GEAR.filter(def => def.dungeonId === 'gear_break_wall').map(def => def.name as string));
for (let i = 0; i < sessions; i++) {
  let state = { ...base, seed: 9183 + i * 997 };
  const obtained = new Set<string>();
  for (let victory = 0; victory < 10; victory++) {
    const result = grantDungeonReward(state, 'gear_break_wall');
    state = result.state;
    for (const item of [result.loot, ...result.bonusLoot]) {
      if (!item) continue;
      allEquipment++;
      if (wallNames.has(item.name)) obtained.add(item.name);
    }
  }
  if (obtained.size > 0) sessionsWithSignature++;
  if (obtained.size > 1) sessionsWithBoth++;
}
console.log(JSON.stringify({
  奖励模拟: '不同种子，首本前十场胜利；不含战斗与战败',
  会话数: sessions, 至少一件特色的会话: sessionsWithSignature,
  至少一件特色比例: pct(sessionsWithSignature, sessions),
  两种特色均获得的会话: sessionsWithBoth,
  平均装备件数: Number((allEquipment / sessions).toFixed(2)),
}));
