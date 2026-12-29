import type { GridSlot } from '../shared/types.js';
import type { EncounterDef, EnemySpec } from './encounters.js';

// 格子引用原遭遇中的兵种；额外兵种从其他基础遭遇借用，不继承首领阶位。
const troops = {
  bow: ['archers', 7], blade: ['raiders', 9], mage: ['spirit_wall', 8],
  slow: ['raiders', 4], striker: ['wall', 3],
} as const;
type Deployment = [from: GridSlot | keyof typeof troops, to: GridSlot, skill?: string, tuning?: Partial<Pick<EnemySpec, 'def'>>];
type Tactic = [suffix: string, name: string, hint: string, hp: number, atk: number, units: Deployment[]];
const ranks: Record<string, [string, Tactic, Tactic]> = {
  hunt_wall_patrol: ['双盾巡廊',
    ['wings', '夹弓阵', '两翼持盾，8号弓手射后排。可用同号输出先拆弓手。', .8, .78,
      [[1,1],[3,3],['bow',8,'mob_volley']]],
    ['spear', '冲车阵', '2号贯穿整列，5号迟滞。把脆皮移出中列。', .82, .94,
      [[1,2,'mob_lance'],[3,4],['slow',5],['striker',6,'mob_sweep']]],
  ],
  boss_archers: ['双弓伏射',
    ['fan', '雁翎阵', '7号落羽扫后排，9号追命补刀。分排站，先切弓首。', 1.18, 1.02,
      [[2,2],[8,7,'mob_volley'],[9,9,'mob_reap']]],
    ['line', '穿云阵', '两翼贯阵，中间弓首穿杨。避免输出和治疗同列。', .88, .78,
      [[1,1],[2,3],[8,8],[9,7,'mob_lance'],['bow',9,'mob_lance']]],
  ],
  boss_raiders: ['双翼奇袭',
    ['hunt', '猎残阵', '4号点穴，双刃追击血量比例最低者。带治疗护住残血。', 1.2, 1.04,
      [[5,4],[1,7,'mob_reap'],[9,8,'mob_reap']]],
    ['net', '绊马阵', '中排迟滞、催眠，2号横扫前排。可用净化或分排。', .83, .83,
      [[5,5,'mob_sleep'],[1,2,'mob_sweep'],[3,7],[9,9],['slow',6]]],
  ],
  boss_oil: ['双医守井',
    ['ember', '孤灯阵', '医魁独守7号，前排横扫。输出对位7号，先断治疗。', 1.12, 1.04,
      [[2,2,'mob_sweep'],[5,6],[8,7]]],
    ['smoke', '药烟阵', '双医分守4、9号，5号封脉。对位拆医，别只靠回血。', .9, .86,
      [[2,1],[5,3],[8,4],[9,9],['mage',5,'mob_heal_block']]],
  ],
  boss_oil_furnace: ['炉心双医',
    ['fire', '灼心阵', '5号单医，后卫追命。用禁疗压住前排或直接点杀5号。', 1.14, 1.06,
      [[2,1],[5,5],[8,9,'mob_reap']]],
    ['spark', '飞火阵', '双医在4、6号，8号星裂打十字。避开密集站位。', .84, .81,
      [[2,2],[5,4],[6,6],[8,7],['mage',8,'mob_star']]],
  ],
  boss_shield_stack: ['三重金盾',
    ['ram', '双壁阵', '2号贯阵、8号反复叠盾。错列避开贯阵，再拆后盾。', 1.22, 1.02,
      [[1,2,'mob_lance'],[5,8]]],
    ['guard', '护弩阵', '双盾掩护7、9号弓手。先切后排，防追命收割。', .92, .78,
      [[1,1],[5,3],['bow',7,'mob_reap'],['bow',9]]],
  ],
  boss_spirit_wall: ['灵壁锁关',
    ['nova', '碎星阵', '5号星裂打十字，3号铁壁拖回合。错开相邻格，留灵伤或破甲清右卫。', .96, 1.02,
      [[1,1],[5,3,undefined,{def:44}],[8,5,'mob_star']]],
    ['pin', '锁灵阵', '双翼灵矢，中路贯阵。分列站，优先对位7、9号。', .85, .8,
      [[1,1],[3,3],[5,2,'mob_lance'],[8,7],['mage',9]]],
  ],
  boss_wall: ['铁壁阵',
    ['hammer', '重锤阵', '单卫镇压，首领横扫。前排少站人，带净化或护盾。', 1.25, 1.22,
      [[1,2,'mob_boss_slam'],[5,5,'mob_sweep']]],
    ['arrow', '盾矢阵', '3号贯阵，后弓落羽。脆皮避开右列和后排。', .84, .81,
      [[1,1],[3,3,'mob_lance'],[5,5],['bow',8,'mob_volley']]],
  ],
  boss_chaos_rite: ['乱心祭阵',
    ['dream', '梦魇阵', '首领扰乱前排，侧翼催眠、追命。先拆9号收割手。', 1.13, 1.02,
      [[5,8],[7,4],[9,9,'mob_reap']]],
    ['hex', '咒火阵', '5号星裂、两侧封脉和催眠。分散站位，带净化。', .84, .82,
      [[2,2],[5,5,'mob_star'],[7,4],[9,8],['mage',6,'mob_heal_block']]],
  ],
  boss_warden: ['镇狱阵',
    ['duel', '断魂阵', '正中镇压，后卫追命。保护残血，先拆8号。', 1.2, 1.08,
      [[5,2],[7,8,'mob_reap']]],
    ['bars', '囚笼阵', '两翼贯阵，后卫封脉。错列站，先处理9号封脉。', .85, .83,
      [[5,5],[7,1,'mob_lance'],[9,9],['blade',3,'mob_lance']]],
  ],
};

/** 只追加，不重排原始遭遇。以原遭遇为解锁/掉落单位，以独立阵名记录实战和重试。 */
export function expandEnemyRanks(base: EncounterDef[]): EncounterDef[] {
  const byId = new Map(base.map(e => [e.id, e]));
  function troop(id: string, slot: GridSlot): EnemySpec {
    const spec = byId.get(id)?.enemies.find(u => u.slot === slot);
    if (!spec) throw new Error(`敌阵缺少兵种：${id} / ${slot}`);
    return spec;
  }
  return Object.entries(ranks).flatMap(([id, [name, ...tactics]]) => {
    const original = byId.get(id)!;
    original.formationName = name;
    return tactics.map(([suffix, label, hint, hp, atk, units]) => ({
      id: `${id}_${suffix}`, formationOf: id, formationName: label, name: label, prepHint: hint,
      maxTurns: original.maxTurns,
      enemies: units.map(([from, slot, skill, tuning]) => {
        const src = typeof from === 'number' ? troop(id, from) : troop(troops[from][0], troops[from][1]);
        const name = from === 'striker' ? '冲车侧卫' :
          id === 'hunt_wall_patrol' && from === 1 ? '巡廊盾长' :
          id === 'hunt_wall_patrol' && from === 3 ? '巡廊盾卫' : src.name;
        return { ...src, ...tuning, name, slot, skillId: skill ?? src.skillId, maxHp: Math.round(src.maxHp * hp),
          atk: Math.round(src.atk * atk), startShield: src.startShield && Math.round(src.startShield * hp) };
      }),
    }));
  });
}
