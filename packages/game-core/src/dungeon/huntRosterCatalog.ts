import type { HuntRosterConfig, RosterMember } from './huntRoster.js';
import type { HuntMutationId } from './huntMutation.js';

const laneMembers: readonly RosterMember[] = [
  { id: 'lane_lead', limit: 1, source: { encounter: 'boss_archers', slot: 8 }, name: '落鸦弓首', tags: ['shooter'], rows: ['back'],
    weight: 2, moves: [{ id: 'mob_arrow', grade: 'direct', cost: 0 },
      { id: 'mob_lance', grade: 'column', cost: 1, pressure: 2 },
      { id: 'mob_volley', grade: 'rear', cost: 1, pressure: 2 }] },
  { id: 'lane_flank', source: { encounter: 'boss_archers', slot: 9 }, name: '落鸦弩手', tags: ['flank'], rows: ['mid','back'],
    weight: 2, moves: [{ id: 'mob_arrow', grade: 'direct', cost: 0 }, { id: 'mob_reap', grade: 'pursuit', cost: 1, pressure: 1 }] },
  { id: 'lane_guard', source: { encounter: 'boss_archers', slot: 1 }, name: '挡箭卫', tags: ['front'], rows: ['front'],
    weight: 3, moves: [{ id: 'mob_smash', grade: 'direct', cost: 0 }, { id: 'mob_guard', grade: 'guard', cost: 1, pressure: 1 }] },
  { id: 'wall_escort', source: { encounter: 'hunt_wall_patrol', slot: 3 }, name: '巡廊盾卫', tags: ['front', 'shield'], rows: ['front'],
    shield: 70, weight: 2, moves: [{ id: 'mob_smash', grade: 'direct', cost: 0 }, { id: 'mob_sweep', grade: 'front', cost: 1, pressure: 2 }] },
];

const medic: RosterMember = {
  id: 'oil_medic', limit: 1, source: { encounter: 'boss_oil', slot: 8 },
  name: '油火医士', tags: ['medic'], rows: ['back'], weight: 1, notice: '会救残血同伴',
  moves: [{ id: 'mob_mend', grade: 'heal', cost: 2, early: 1, pressure: 3 }],
};
const cutter: RosterMember = {
  id: 'oil_cutter', source: { encounter: 'boss_oil', slot: 5 }, name: '泼油刀手',
  tags: ['cutter'], rows: ['mid', 'back'], weight: 3,
  moves: [{ id: 'mob_arrow', grade: 'direct', cost: 0 }, { id: 'mob_reap', grade: 'pursuit', cost: 1, pressure: 1 }],
};
const rampart: RosterMember = {
  id: 'wall_stack', limit: 1, source: { encounter: 'boss_shield_stack', slot: 5 }, name: '盾心统领',
  tags: ['stack'], rows: ['mid'], weight: 2, shield: 140,
  moves: [{ id: 'mob_stack_shield', grade: 'renew', cost: 2, pressure: 2 }],
};
const wallGuard: RosterMember = {
  id: 'wall_guard', source: { encounter: 'boss_wall', slot: 1 }, name: '铁壁盾卫',
  tags: ['guard'], rows: ['front'], weight: 4, shield: 65,
  moves: [{ id: 'mob_smash', grade: 'direct', cost: 0 }, { id: 'mob_guard', grade: 'guard', cost: 1, pressure: 1 }],
};
const wallBow: RosterMember = {
  id: 'wall_bow', limit: 1, source: { encounter: 'boss_archers', slot: 8 },
  name: '墙后弩手', tags: ['bow'], rows: ['back'], weight: 2,
  moves: [{ id: 'mob_lance', grade: 'column', cost: 1, pressure: 2 }],
};
const oilGuard: RosterMember = {
  id: 'oil_guard', source: { encounter: 'boss_oil', slot: 2 }, name: '油罐重卫',
  tags: ['guard'], rows: ['front'], weight: 3,
  moves: [{ id: 'mob_smash', grade: 'direct', cost: 0 }],
};

/** 新副本只登记兵种与配合，不给编队函数增加地图分支。 */
export const HUNT_ROSTERS: readonly (HuntRosterConfig & { salt: number; mutation?: HuntMutationId })[] = [{
  dungeonId: 'gear_arrow_lane', base: 'boss_archers', members: laneMembers,
  salt: 0x4abf3693,
  size: [2, 5], budget: [6, 13], maxEarly: 6, maxPressure: 4, hp: [420, 125], attack: [32, 12],
  tactics: [
    { id: 'guarded_return', name: '应弦阵', weight: 4, lead: { tag: 'shooter', move: 'direct' },
      // 回射本身额外插入行动，不能沿用无回射阵的整队攻击预算。
      partner: { tag: 'shield', move: 'direct', column: 'same' }, reaction: 'return_arrow', pressure: 1, attackScale: .76,
      counter: '同列队友破盾时回射；先击倒弓手可阻止。' },
    { id: 'piercing_line', name: '穿云阵', weight: 3, lead: { tag: 'shooter', move: 'column' },
      partner: { tag: 'front', move: 'direct' }, counter: '贯阵打整列；输出和保护者不要挤在一列。' },
    { id: 'rear_volley', name: '落羽阵', weight: 3, lead: { tag: 'shooter', move: 'rear' },
      partner: { tag: 'front', move: 'direct' }, counter: '落羽优先扫后排；别把脆皮集中在一排，或对位先拆。' },
  ],
}, {
  dungeonId: 'gear_wall_hard', base: 'boss_wall', members: [rampart, wallGuard, wallBow, medic, cutter],
  salt: 0x9c2f3b85,
  size: [2, 5], budget: [8, 16], maxEarly: 6, maxPressure: 6, hp: [120, 56], attack: [22, 8],
  tactics: [
    { id: 'renewing_core', name: '聚盾阵', weight: 3, lead: { tag: 'stack', move: 'renew' },
      partner: { tag: 'guard', move: 'direct', column: 'same' },
      counter: '蓄气后主动自补盾；可同列截盾，或抢在蓄满前击倒。' },
    { id: 'shielded_fire', name: '盾后射阵', weight: 3, attackScale: .82, lead: { tag: 'bow', move: 'column' },
      partner: { tag: 'guard', move: 'direct', column: 'same' },
      counter: '{partner}挡刀，弩手贯穿整列；可错列散开或对位切后排。' },
  ],
}, {
  dungeonId: 'gear_oil_well', base: 'boss_oil', members: [medic, oilGuard, cutter],
  salt: 0x636535ab,
  size: [2, 5], budget: [6, 13], maxEarly: 6, maxPressure: 5, hp: [650, 132], attack: [75, 16],
  tactics: [
    { id: 'mend_guard', name: '重卫续命阵', weight: 3, lead: { tag: 'medic', move: 'heal' },
      partner: { tag: 'guard', column: 'same' },
      counter: '有{partner}挡刀；先切主医，或禁疗压住受疗者。' },
    { id: 'mend_cutter', name: '刀医追猎阵', weight: 3, lead: { tag: 'medic', move: 'heal' },
      partner: { tag: 'cutter', move: 'pursuit' },
      counter: '医士救残血，{partner}追残血；可先点掉刀手。' },
  ],
}, {
  dungeonId: 'gear_oil_furnace', base: 'boss_oil_furnace',
  members: [{ ...medic, rows: ['mid','back'] }, { ...oilGuard, limit: 1 }, cutter],
  salt: 0x519485cd, mutation: 'oil_spring_deep',
  size: [3, 5], budget: [9, 14], maxEarly: 6, maxPressure: 5, hp: [420, 105], attack: [78, 12],
  tactics: [
    { id: 'deep_guard', name: '炉心续命阵', weight: 3, lead: { tag: 'medic', move: 'heal' },
      partner: { tag: 'guard', column: 'same' }, pressure: 1,
      counter: '主医溢疗转盾，{partner}护阵；可对位切医或驱散新盾。' },
    { id: 'deep_cutter', name: '炉火追猎阵', weight: 2, lead: { tag: 'medic', move: 'heal' },
      partner: { tag: 'cutter', move: 'pursuit' }, pressure: 1,
      counter: '主医溢疗转盾，{partner}追残；可对位切医或驱散新盾。' },
  ],
}];
