/** 固定胜场的奖励对照，不等同于实际通关率。分解只在副本快照上估算，不改变下一场。 */
import assert from 'node:assert/strict';
import * as core from '../packages/game-core/dist/index.js';

const samples = 100;
// 装备 ID 包含进程级序号，分解掷骰又读取 ID 长度。同一档前十胜必须共用同一次生成结果。
const checkpoints = [];
for (const [id, limited] of [['gear_break_wall', false], ['gear_break_wall', true], ['gear_wall_hard', false]]) {
  const rows = {};
  for (let i = 0; i < samples; i++) {
    let state = limited ? checkpoints[i].state : core.createInitialPlayer(7 + i * 997);
    const totals = limited ? {...checkpoints[i].totals} : { 装备:0, 特色:0, 蓝装:0, 经验每人:0, 通关灵石:0, 分解灵石:0, 分解石:0, 碎片:0, 寻访帖:0 };
    function record(win) {
      const row = rows[win] ??= {};
      for (const [key, amount] of Object.entries(totals)) row[key] = (row[key] ?? 0) + amount;
      const loose = core.cleanupCandidates(state);
      const defaults = loose.filter(r => r.redundant);
      const fragments = rows => core.previewCleanup(state, rows.map(r => r.item.id))?.fragments ?? 0;
      const earned = state.equipmentFragments ?? 0;
      const auto = earned + fragments(defaults);
      const manual = earned + fragments(loose);
      const bag = { 散件: loose.length, 预选: defaults.length, 固定碎片: earned, 加预选碎片: auto, 加全选碎片: manual,
        预选够套装占比: Number(auto >= core.SET_FORGE_COST), 全选够套装占比: Number(manual >= core.SET_FORGE_COST) };
      for (const [key, amount] of Object.entries(bag)) row[key] = (row[key] ?? 0) + amount;
    }
    if (limited) record(10);
    for (let win = limited ? 11 : 1; win <= 100; win++) {
      const free = limited;
      const result = core.grantDungeonReward(state, id, free);
      const spent = free ? 0 : core.staminaCostForDungeon(id);
      state = core.grantRecruitChallengeProgress(result.state, spent).state;
      if (spent > 0) state = core.grantHuntSupplies(state);
      totals.经验每人 += result.characterExpPerMember;
      totals.通关灵石 = state.gold;
      totals.寻访帖 = state.currencies.ticket;
      for (const item of [result.loot, ...result.bonusLoot]) {
        if (!item) continue;
        const reward = core.tryDisassemble(state, item.id).reward;
        totals.装备++;
        totals.特色 += Number(core.isNamedGear(item));
        totals.蓝装 += Number(item.rarity === 'rare');
        totals.分解灵石 += reward.gold;
        totals.分解石 += reward.stones;
        totals.碎片 += reward.fragments;
        if (free) {
          assert.ok(item.scavenged);
          assert.equal(reward.gold + reward.fragments + reward.stones, 0);
          assert.ok(['common', 'uncommon'].includes(item.rarity));
        }
      }
      if (win === 10 && id === 'gear_break_wall') checkpoints.push({state, totals:{...totals}});
      if ([10,30,100].includes(win)) record(win);
    }
  }
  for (const row of Object.values(rows)) for (const key in row) row[key] /= samples;
  console.log(id, limited ? '前10胜常规，其余拾遗' : '全部常规，假设体力充足');
  console.table(rows);
}
