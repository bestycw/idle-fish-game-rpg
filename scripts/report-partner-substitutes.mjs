import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';
import { opening, readBattle } from './report-m2-integration.mjs';
import { journey } from './report-m2-journey.mjs';

export const cases = [
  { id: 'single_heal', name: '单体治疗承接逆流', low: 'tieguaili', high: 'huatuo', rule: 'mender' },
  { id: 'group_heal', name: '群体治疗承接逆流', low: 'sanshengmu', high: 'change', rule: 'mender' },
  { id: 'bleed', name: '流血接血潮', low: 'chenxiang', high: 'lvdongbin', effect: 'fx_bleed_burst' },
  { id: 'shadow', name: '同列破盾接千影', low: 'chenxiang', high: 'lvdongbin', rule: 'shadow' },
  { id: 'block', name: '攻击器纹提供禁疗', low: 'chenxiang', high: 'xishi', effect: 'fx_skill_heal_block' },
];
export const sources = ['gear_break_wall', 'gear_arrow_lane', 'gear_oil_well'];

/** 固定实验档。所有装备从同种子生成，伙伴等级经验相同，未计招募成本。 */
export function makeFixture(seed, candidate, spec, enabled = true) {
  let p = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p = { ...p, seed, huntSeeds: g.huntSeeds(seed), chapterCleared: 4, twin: undefined,
    formation: { hero: 2, [candidate]: 5, huangzhong: 8 }, inventory: [], characterEquip: {}, roster: {} };
  for (const id of Object.keys(p.formation)) {
    p.roster[id] = { ...g.defaultProgress(id), owned: true, level: 5 };
    for (const slot of ['weapon', 'trinket1']) {
      const item = { ...g.generateEquipment(g.createRng(slot === 'weapon' ? 735 : 736), slot,
        { rarity: 'rare', itemLevel: 1 }), id: `${id}-${slot}` };
      delete item.effectAffixId;
      delete item.ruleId;
      delete item.arrowVariant;
      if (enabled && spec.rule && id === 'huangzhong' && slot === 'weapon') {
        item.ruleId = 'return_arrow'; item.arrowVariant = spec.rule;
      }
      if (enabled && spec.effect && id === (spec.id === 'bleed' ? 'hero' : candidate) && slot === 'trinket1') {
        item.effectAffixId = spec.effect;
      }
      p = g.equipItem({ ...p, inventory: [...p.inventory, item] }, item.id, id);
      assert.equal(p.characterEquip[id][slot], item.id);
    }
  }
  return p;
}

export function inspectBattle(battle, candidate) {
  const read = readBattle(battle);
  const friendly = new Set(battle.player.units.map(u => u.uid));
  const hostile = new Set(battle.enemy.units.map(u => u.uid));
  const own = battle.events.filter(e => friendly.has(e.payload.actorUid));
  const actor = battle.player.units.find(u => u.templateId === candidate);
  const effects = id => own.filter(e => e.code === 'equipment_proc' && e.payload.effectId === id).length;
  return { ...read, borrow: own.filter(e => e.code === 'follow_up' && e.payload.cause === 'borrow').length,
    burst: effects('fx_bleed_burst'), block: own.filter(e => e.code === 'status_apply' &&
      hostile.has(e.payload.targetUid) && e.payload.status === '禁疗').length,
    candidateHeals: own.filter(e => e.code === 'heal' && e.payload.source === 'direct_heal' && e.payload.actorUid === actor?.uid).length,
    enemyId: battle.encounterId };
}

function battleFor(player, source, candidate) {
  const ready = structuredClone(player);
  const missing = Math.max(0, g.staminaCostForDungeon(source) - g.getStaminaView(ready).current);
  const rested = missing ? g.syncStamina(ready, ready.staminaUpdatedAt + missing * g.STAMINA_REGEN_MS) : ready;
  const { battleSession: session } = opening(rested, source).state;
  return inspectBattle(g.runAutoBattle(session.battle, session.seed), candidate);
}

const triggered = r => r.reverse + r.borrow + r.burst + r.block > 0;
function summary(rows) {
  const sum = key => rows.reduce((n, row) => n + row[key], 0);
  return { 场次: rows.length, 胜场: rows.filter(r => r.won).length,
    平均回合: rows.length ? +(sum('turns') / rows.length).toFixed(2) : null,
    触发场次: rows.filter(triggered).length, 逆流次数: sum('reverse'), 借盾次数: sum('borrow'),
    血潮次数: sum('burst'), 敌方禁疗施加次数: sum('block'), 主动治疗事件: sum('candidateHeals') };
}
function compare(a, b) {
  return { 甲赢乙输: a.filter((r, i) => r.won && !b[i].won).length,
    乙赢甲输: b.filter((r, i) => r.won && !a[i].won).length,
    同胜甲更快: a.filter((r, i) => r.won && b[i].won && r.turns < b[i].turns).length,
    同胜乙更快: b.filter((r, i) => r.won && a[i].won && r.turns < a[i].turns).length };
}

export function fixedReport(samples = 100) {
  const result = [];
  for (const spec of cases) for (const source of sources) {
    const groups = { low: [], lowControl: [], high: [], highControl: [] };
    for (let i = 0; i < samples; i++) {
      let enemy;
      for (const [key, candidate, enabled] of [['low', spec.low, true], ['lowControl', spec.low, false],
        ['high', spec.high, true], ['highControl', spec.high, false]]) {
        const p = makeFixture(17000 + i * 997, candidate, spec, enabled);
        p.encounterIndex = i % 3;
        const initial = opening(p, source).state.battleSession.battle;
        if (enemy) assert.deepEqual(initial.enemy, enemy, '四组敌阵必须完全相同');
        else enemy = initial.enemy;
        groups[key].push(battleFor(p, source, candidate));
      }
    }
    result.push({ 方向: spec.name, 副本: source,
      普通伙伴: g.getTemplate(spec.low).name, 高品伙伴: g.getTemplate(spec.high).name,
      单人等级经验投入: g.expSumForLevelSpan(1, 4),
      普通: summary(groups.low), 普通移除规则: summary(groups.lowControl),
      高品: summary(groups.high), 高品移除规则: summary(groups.highControl),
      普通对高品: compare(groups.low, groups.high),
      普通规则对原装: compare(groups.low, groups.lowControl),
      高品规则对原装: compare(groups.high, groups.highControl) });
  }
  return result;
}

/** 仅替换已拥有的休整伙伴。保留自身成长，训练按同一当前余额支付，装备显式转交。 */
export function substituteOwned(player, outgoing, incoming, { train = true } = {}) {
  if (!g.isOwned(player, incoming) || player.formation[outgoing] == null || player.formation[incoming] != null) return;
  const trained = train ? g.trainRecruit(player, incoming) : undefined;
  let p = trained?.ok ? trained.state : structuredClone(player);
  const items = Object.values(player.characterEquip[outgoing] ?? {}).filter(Boolean);
  if (items.some(id => {
    const item = p.inventory.find(item => item.id === id);
    return !item || !g.canWearEquipment(item, g.getProgress(p, incoming).breakthroughTier);
  })) return;
  const formation = { ...p.formation }, slot = formation[outgoing];
  delete formation[outgoing]; formation[incoming] = slot;
  p = { ...p, formation };
  for (const slot of g.EQUIP_SLOTS) p = g.unequipSlot(p, slot, incoming);
  for (const itemId of items) {
    const item = p.inventory.find(item => item.id === itemId);
    p = g.unequipSlot(p, item.slot, outgoing);
    p = g.equipItem(p, itemId, incoming);
    assert.equal(p.characterEquip[incoming][item.slot], itemId, '必须实际卸下并转交，不能静默漏装');
  }
  return { player: p, cost: player.currencies.xiuwei - p.currencies.xiuwei,
    transferred: Object.values(p.characterEquip[incoming] ?? {}).filter(Boolean).length };
}

export function naturalReport(samples = 100, limit = 100) {
  const buckets = new Map();
  for (let i = 0; i < samples; i++) {
    journey(7 + i * 997, limit, undefined, (p, checkpoint) => {
      const saved = structuredClone(p);
      const key = checkpoint;
      if (!buckets.has(key)) buckets.set(key, { 检查点: checkpoint, 档数: 0, 已有普通治疗档数: 0,
        渡生已获得档数: 0, 当前逆流条件齐备档数: 0, 可替换组合数: 0, 替代培养修为合计: 0, pairs: [] });
      const bucket = buckets.get(key); bucket.档数++;
      const lows = ['tieguaili', 'sanshengmu'].filter(id => g.isOwned(p, id));
      bucket.已有普通治疗档数 += Number(lows.length > 0);
      bucket.渡生已获得档数 += Number(p.inventory.some(e => e.ruleId === 'return_arrow' && e.arrowVariant === 'mender'));
      bucket.当前逆流条件齐备档数 += Number(g.partyBuildDirections(p).some(r => r.id === 'overheal' && r.ready));
      const healers = Object.keys(p.formation).filter(id => !lows.includes(id) &&
        g.partnerOverview(p, id)?.tools.some(tool => tool.label === '治疗'));
      for (const outgoing of healers) for (const incoming of lows) {
        const changed = substituteOwned(p, outgoing, incoming);
        if (!changed) continue;
        bucket.可替换组合数++;
        bucket.替代培养修为合计 += changed.cost;
        for (const source of ['gear_wall_hard', 'gear_arrow_hard', 'gear_oil_furnace']) {
          if (!g.isContentUnlocked(p, 'dungeon', source)) continue;
          const base = battleFor(p, source, outgoing), after = battleFor(changed.player, source, incoming);
          assert.equal(base.enemyId, after.enemyId);
          bucket.pairs.push({ source, base, after, cost: changed.cost });
        }
      }
      assert.deepEqual(p, saved, '替代实验不能回写成长主档');
    });
    if ((i + 1) % 10 === 0) console.error(`伙伴替代自然档 ${i + 1}/${samples}`);
  }
  return [...buckets.values()].map(({ pairs, ...row }) => ({ ...row,
    实际困难对照场次: pairs.length,
    原阵: summary(pairs.map(r => r.base)), 普通替代: summary(pairs.map(r => r.after)),
    替代对原阵: compare(pairs.map(r => r.after), pairs.map(r => r.base)) }));
}

export function partnerReport(samples = 100, limit = 100) {
  return { 口径: '固定实验四组同敌阵、同底材、同等级经验，零星级零修炼。手动拥有伙伴装备，不含招募成本，不能代表自然开荒。自然档仅替换真实已有休整治疗伙伴，保留自身成长，在当前余额内尝试追赶训练，转交原装备；双方实际花费可以不同，不称严格等投入。恢复体力只用于独立战斗分支，无结算无回写。触发不等于胜利，未触发不等于永久无用。',
    固定实验: fixedReport(samples), 自然档: naturalReport(samples, limit) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = partnerReport(Number(process.argv[2] ?? 100), Number(process.argv[3] ?? 100));
  if (process.argv[4]) {
    await mkdir(dirname(process.argv[4]), { recursive: true });
    await writeFile(process.argv[4], JSON.stringify(report, null, 2) + '\n');
  }
  console.log(JSON.stringify(report, null, 2));
}
