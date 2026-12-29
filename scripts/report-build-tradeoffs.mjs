import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';
import { journey } from './report-m2-journey.mjs';
import { fight, makePlayer, opening, withArrow } from './report-m2-integration.mjs';

export const sources = ['gear_break_wall', 'gear_arrow_lane', 'gear_oil_well'];
const growthSources = [...sources, 'gear_wall_hard', 'gear_arrow_hard', 'gear_oil_furnace'];
const routes = [
  { id: 'base', label: '基础应弦', variant: undefined },
  { id: 'shadow', label: '千影借盾', variant: 'shadow' },
  { id: 'mender', label: '渡生逆流', variant: 'mender' },
  { id: 'requiem', label: '殉爆反击', variant: 'requiem' },
];

/** 诊断副本，不是合法养成操作。每支只移除一种来源，绝不结算或回写存档。 */
export function ablate(player, kind) {
  const p = structuredClone(player);
  if (kind === 'gear') p.characterEquip = {};
  else if (kind === 'arrow') {
    for (const item of p.inventory) {
      delete item.ruleId;
      delete item.arrowVariant;
    }
  }
  else if (kind === 'growth') {
    for (const id of Object.keys(p.formation)) {
      p.roster[id] = { ...g.defaultProgress(id, p), owned: true };
    }
  } else if (kind === 'recruits') {
    // 战斗会推进 seed，开局伙伴必须读取持久化身份，不能用当前种子重新抽。
    p.formation = g.defaultFormation(p.starterCompanionId);
  } else assert.equal(kind, 'full');
  return p;
}

function summary(rows) {
  return {
    场次: rows.length, 胜场: rows.filter(r => r.won).length,
    平均回合: rows.length ? +(rows.reduce((n, r) => n + r.turns, 0) / rows.length).toFixed(2) : null,
    规则触发场次: rows.filter(r => r.arrows || r.reverse).length,
    逆流次数: rows.reduce((n, r) => n + r.reverse, 0),
  };
}

/** 检查点可能刚耗完体力。只在诊断副本模拟恢复，不改战斗能力或自然主档。 */
function probe(player, source) {
  const missing = Math.max(0, g.staminaCostForDungeon(source) - g.getStaminaView(player).current);
  const ready = missing ? g.syncStamina(player, player.staminaUpdatedAt + missing * g.STAMINA_REGEN_MS) : player;
  return fight(ready, source);
}

/** 同人数、同伙伴、同等级、同底材、同位置、同敌阵，只换同一个持有者的一种规则。 */
export function fixedComparison(samples = 100) {
  return sources.map(source => {
    const rows = Array.from({ length: samples }, (_, index) => {
      const p = makePlayer(17000 + index * 997, { hero: 2, tieguaili: 5, huangzhong: 8 });
      p.encounterIndex = index % 3;
      const control = opening(p, source).state.battleSession.battle;
      const variants = Object.fromEntries(routes.map(route => {
        const changed = withArrow(p, 'huangzhong', route.variant);
        const initial = opening(changed, source).state.battleSession.battle;
        assert.deepEqual(initial.enemy, control.enemy, '规则不能改变对照敌阵');
        return [route.id, fight(changed, source)];
      }));
      return { seed: p.seed, variants };
    });
    return {
      副本: source,
      构筑: routes.map(route => ({ 名称: route.label, ...summary(rows.map(r => r.variants[route.id])) })),
      两两对照: routes.flatMap((a, i) => routes.slice(i + 1).map(b => ({
        甲: a.label, 乙: b.label,
        甲赢乙输: rows.filter(r => r.variants[a.id].won && !r.variants[b.id].won).map(r => r.seed),
        乙赢甲输: rows.filter(r => r.variants[b.id].won && !r.variants[a.id].won).map(r => r.seed),
        同胜甲更快: rows.filter(r => r.variants[a.id].won && r.variants[b.id].won &&
          r.variants[a.id].turns < r.variants[b.id].turns).length,
        同胜乙更快: rows.filter(r => r.variants[a.id].won && r.variants[b.id].won &&
          r.variants[b.id].turns < r.variants[a.id].turns).length,
      }))),
    };
  });
}

export function growthComparison(samples = 100, limit = 100) {
  const buckets = new Map(), examples = [];
  for (let index = 0; index < samples; index++) {
    const seed = 7 + index * 997;
    journey(seed, limit, undefined, (player, run) => {
      const saved = structuredClone(player);
      const initial = g.skipPrologueToMainline(g.createInitialPlayer(seed));
      const members = Object.keys(player.formation);
      const dimensions = { seed, run, 人数: members.length,
        平均等级: +(members.reduce((n, id) => n + player.roster[id].level, 0) / members.length).toFixed(2),
        装备数: members.reduce((n, id) => n + Object.values(player.characterEquip[id] ?? {}).filter(Boolean).length, 0),
        已获规则件: player.inventory.filter(i => i.ruleId).length };
      if (index < 3) examples.push(dimensions);
      for (const source of growthSources) {
        if (!g.isContentUnlocked(player, 'dungeon', source)) continue;
        const key = `${run}:${source}`;
        if (!buckets.has(key)) buckets.set(key, { 场次: run, 副本: source, rows: [], ...Object.fromEntries(
          ['full', 'gear', 'arrow', 'growth', 'recruits'].map(kind => [kind, []])) });
        const bucket = buckets.get(key);
        bucket.rows.push(dimensions);
        for (const kind of ['full', 'gear', 'arrow', 'growth', 'recruits']) {
          const p = ablate(player, kind);
          // 保留真实开局两人的当前装备与培养，只撤去后来上阵的成员。
          if (kind === 'recruits') assert.deepEqual(p.formation, initial.formation);
          bucket[kind].push(probe(p, source));
        }
      }
      assert.deepEqual(player, saved, '诊断和开战不得改变自然成长快照');
    });
  }
  return {
    汇总: [...buckets.values()].map(bucket => ({
      场次: bucket.场次, 副本: bucket.副本, 自然开放档数: bucket.rows.length,
      平均人数: +(bucket.rows.reduce((n, r) => n + r.人数, 0) / bucket.rows.length).toFixed(2),
      平均等级: +(bucket.rows.reduce((n, r) => n + r.平均等级, 0) / bucket.rows.length).toFixed(2),
      平均装备数: +(bucket.rows.reduce((n, r) => n + r.装备数, 0) / bucket.rows.length).toFixed(2),
      完整快照: summary(bucket.full), 移除装备: summary(bucket.gear),
      仅移除应弦与变异: summary(bucket.arrow),
      重置上阵培养: summary(bucket.growth), 仅留开局伙伴: summary(bucket.recruits),
    })).sort((a, b) => a.场次 - b.场次 || growthSources.indexOf(a.副本) - growthSources.indexOf(b.副本)),
    快照样例: examples,
  };
}

export function tradeoffReport(samples = 100, limit = 100) {
  return {
    口径: '规则实验手动配置相同三人五级档，所有规则给黄忠，不指定不同伙伴或追加分身。成长实验来自真实新档10/30/100场后的独立快照，每图只打一场，不结算、不回写。移除来源仅用于诊断，不能作为真人玩法或各成长来源贡献百分比。普通速刷可以被养成碾压，本报告不据此自动提高敌人强度。',
    固定构筑: fixedComparison(samples), 自然成长: growthComparison(samples, limit),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = tradeoffReport(Number(process.argv[2] ?? 100), Number(process.argv[3] ?? 100));
  if (process.argv[4]) await writeFile(process.argv[4], JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}
