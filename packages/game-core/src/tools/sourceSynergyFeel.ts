/** 控制试战：同等级/底子/站位，只开关特技；不是自然成长或玩家胜率。 */
import {
  getTemplate, createUnitFromTemplate, createBattle, runAutoBattle, ENCOUNTERS, summarizeBattle,
  type UnitRuntime,
} from '../index.js';

const scenes = [
  { name: '破盾回气/叠盾', effect: 'fx_shield_qi', actor: 'hero', encounter: 'boss_shield_stack' },
  { name: '破盾回气/无盾', effect: 'fx_shield_qi', actor: 'hero', encounter: 'gate_skirmish' },
  { name: '暴击流血/伏弓', effect: 'fx_crit_bleed', actor: 'huangzhong', encounter: 'boss_archers' },
  { name: '邻位溅射/伏弓', effect: 'fx_splash', actor: 'huangzhong', encounter: 'boss_archers' },
  { name: '邻位溅射/孤立首领', effect: 'fx_splash', actor: 'huangzhong', encounter: 'boss_archers', solo: true },
  { name: '净疗/已有净化治疗', effect: 'fx_heal_cleanse', actor: 'huatuo', encounter: 'boss_raiders', debuff: true },
  { name: '净疗/无净化治疗', effect: 'fx_heal_cleanse', actor: 'hexiangu', healer: 'hexiangu', encounter: 'boss_raiders', debuff: true },
  { name: '净疗/无净化治疗且无负面', effect: 'fx_heal_cleanse', actor: 'hexiangu', healer: 'hexiangu', encounter: 'gate_skirmish', noDebuff: true },
  { name: '净疗/无负面', effect: 'fx_heal_cleanse', actor: 'huatuo', encounter: 'gate_skirmish', noDebuff: true },
  { name: '邻位回气/相邻', effect: 'fx_qi_share', actor: 'hero', encounter: 'boss_archers' },
  { name: '邻位回气/分散', effect: 'fx_qi_share', actor: 'hero', encounter: 'boss_archers', separated: true },
  { name: '邻位回气/叠盾持续战', effect: 'fx_qi_share', actor: 'hero', encounter: 'boss_shield_stack' },
  { name: '邻位回气/叠盾持续战分散', effect: 'fx_qi_share', actor: 'hero', encounter: 'boss_shield_stack', separated: true },
  { name: '禁疗/油火', effect: 'fx_skill_heal_block', actor: 'hero', encounter: 'boss_oil' },
  { name: '禁疗/中排双医', effect: 'fx_skill_heal_block', actor: 'hero', encounter: 'boss_oil_furnace' },
  { name: '禁疗/无治疗', effect: 'fx_skill_heal_block', actor: 'hero', encounter: 'gate_skirmish' },
  { name: '驱散/抗性叠盾', effect: 'fx_purge_hit', actor: 'hero', encounter: 'boss_shield_stack' },
  { name: '受击护盾/速攻', effect: 'fx_hit_shield', actor: 'xuchu', encounter: 'boss_raiders' },
  { name: '击杀回气/油火', effect: 'fx_soul_rip', actor: 'huangzhong', encounter: 'boss_oil' },
];
const round = (n: number) => Number(n.toFixed(2));
type Outcome = { 结果: string; 回合: number; 我方伤害: number; 敌方有效治疗: number;
  技能次数: number; 特技触发: number; 回气记录: number; 净化: number };
const rows = [];
for (const scene of scenes) {
  const samples: { seed: number; 无特技: Outcome; 有特技: Outcome }[] = [];
  for (let seed = 0; seed < 16; seed++) {
    const run = (effect: boolean) => {
      const slots = scene.separated ? [5, 1, 3, 7] : [2, 1, 8, 7];
      const units = ['hero', 'xuchu', 'huangzhong', scene.healer ?? 'huatuo'].map((id, i) => {
        const unit = createUnitFromTemplate(getTemplate(id)!, slots[i] as UnitRuntime['slot'],
          { templateId: id, owned: true, level: 12, exp: 0, star: 0, breakthroughTier: 1, cultivationNodes: 4, cardShards: 0 });
        // 两边固定同一装备预算，不额外改变有特技一侧的基础值。
        unit.atk += 16; unit.def += 8; unit.res += 8; unit.maxHp += 120; unit.hp = unit.maxHp;
        if (id === 'huangzhong') unit.critRating = 120;
        if (id === scene.actor && effect) unit.effectAffixIds = [scene.effect];
        return unit;
      });
      const battle = createBattle(units, 1009 + seed * 991, ENCOUNTERS.findIndex(e => e.id === scene.encounter), { pressure: 1 });
      if (scene.noDebuff) for (const unit of battle.enemy.units) {
        unit.skill = { ...unit.skill, applyStatus: [], effects: [], softModes: [], followUp: undefined };
      }
      if (scene.solo) battle.enemy.units = battle.enemy.units.filter(unit => unit.rank === 'boss').slice(0, 1);
      if (scene.debuff) {
        const tank = battle.player.units.find(unit => unit.templateId === 'xuchu')!;
        tank.hp = Math.round(tank.maxHp * .4);
        tank.statuses.push({ statusId: 'bleed', remaining: 4, value: .03, layers: 1 });
      }
      const final = runAutoBattle(battle, 1009 + seed * 991);
      const summary = summarizeBattle(final);
      const enemies = new Set(final.enemy.units.map(u => u.name));
      const healing = final.events.filter(e => e.code === 'heal' && enemies.has(String(e.payload.actor)))
        .reduce((sum, e) => sum + Number(e.payload.actualAmount ?? e.payload.amount ?? 0), 0);
      return { 结果: final.status, 回合: final.turn, 我方伤害: summary.totalDamage, 敌方有效治疗: healing,
        技能次数: summary.totalSkills, 特技触发: summary.equipmentProcs.filter(p => p.effectId === scene.effect).reduce((sum, p) => sum + p.count, 0),
        回气记录: summary.rows.reduce((sum, row) => sum + row.extraQi, 0), 净化: summary.rows.reduce((sum, row) => sum + row.cleanses, 0) };
    };
    samples.push({ seed, 无特技: run(false), 有特技: run(true) });
  }
  const aggregate = (key: '无特技' | '有特技') => ({
    胜场: samples.filter(row => row[key].结果 === 'won').length,
    平均回合: round(samples.reduce((sum, row) => sum + row[key].回合, 0) / samples.length),
    平均伤害: round(samples.reduce((sum, row) => sum + row[key].我方伤害, 0) / samples.length),
    平均敌方有效治疗: round(samples.reduce((sum, row) => sum + row[key].敌方有效治疗, 0) / samples.length),
    平均技能: round(samples.reduce((sum, row) => sum + row[key].技能次数, 0) / samples.length),
    平均特技触发: round(samples.reduce((sum, row) => sum + row[key].特技触发, 0) / samples.length),
    平均记录回气: round(samples.reduce((sum, row) => sum + row[key].回气记录, 0) / samples.length),
    平均净化: round(samples.reduce((sum, row) => sum + row[key].净化, 0) / samples.length),
  });
  rows.push({ 场景: scene.name, 配置: scene, 无特技: aggregate('无特技'), 有特技: aggregate('有特技'), 原始: samples });
}
console.log(JSON.stringify({ 类型: '16种子/场景的控制试战；等级12、境界1、固定装备预算；不是玩家胜率或自然解锁证明',
  固定预算: { 等级: 12, 境界: 1, 本境修炼层: 4, 装备模拟加成: { 攻击: 16, 防御: 8, 灵防: 8, 生命: 120 }, 黄忠暴击等级: 120 },
  注意: '开关随机特技也会改变后续战斗随机流；不能仅凭总胜场推断机制因果。结合明确触发及对症/不对症对照。', 场景: rows }, null, 2));
