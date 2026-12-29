/** 中期固定目标对照。按盾鸣廊胜利经验计算，不模拟战斗胜率、恢复体力或其他掉落。 */
import assert from 'node:assert/strict';
import * as core from '../packages/game-core/dist/index.js';

const id = 'zhangfei';
const base = core.createInitialPlayer(37);
base.roster.hero = {...base.roster.hero, level:9, cultivationNodes:8};
base.roster[id] = {...base.roster[id], owned:true};
base.currencies.xiuwei = 400;
const [min, max] = core.getLootTable(core.getGearDungeon('gear_break_wall').lootTableId).characterExp;
assert.equal(min,max);
const need = core.expSumForLevelSpan(1,7);
let party = core.autoDeployCompanion(base,id), wins = 0;
assert.ok(party.formation[id]);
while (party.roster[id].level < 8 && wins <= Math.ceil(need/min)) {
  party = core.grantDeployedBattleExp(party,min).state;
  wins++;
}
assert.equal(party.roster[id].level,8);
console.log('固定目标 Lv8，纯上阵胜场',wins,'总经验需求',need,'纯阅历散所需草',Math.ceil(need/core.brewPreview(base).exp)*core.HERBS_PER_PILL);

const now = Date.UTC(2026,11,15);
const first = core.collectGathering(core.startGathering(base,now), now+12*core.GATHER_HOUR);
const second = core.collectGathering(first,now+24*core.GATHER_HOUR);
const advanced = core.brewPills(second,1,core.ADVANCED_PILL_ID);
assert.ok(advanced.ok);
const branches = [['不采集',base],['收取两次，未使用',second],['服用 1 份历练丹',core.takeAdvancedPill(advanced.state,id)]];
console.table(branches.map(([路径, player]) => {
  const batch = core.recruitTrainingBatch(player,id);
  assert.equal(batch.progress.level,8);
  const extra = core.previewRecruitTraining(batch.state,id);
  const final = extra.ready ? core.trainRecruit(batch.state,id).state : batch.state;
  assert.deepEqual(final.roster[id],core.recruitTrainingBatch(base,id).progress);
  return {路径, 连训次数:batch.steps, 等级:batch.progress.level, 层数:batch.progress.cultivationNodes,
    修为:batch.cost, 补足六层:extra.cost, 同档修为:base.currencies.xiuwei-final.currencies.xiuwei};
}));
