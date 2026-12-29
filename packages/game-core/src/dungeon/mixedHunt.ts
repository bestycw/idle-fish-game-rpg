import { ALL_SLOTS } from '../formation/grid.js';
import { createRng } from '../shared/rng.js';
import type { GridSlot, PlayerState } from '../shared/types.js';
import { ENCOUNTERS, type EncounterDef, type EnemySpec } from './encounters.js';
import { SKILLS } from '../character/skills.js';
import { generateHuntRoster } from './huntRoster.js';
import { HUNT_ROSTERS } from './huntRosterCatalog.js';
import type { HuntMutationId } from './huntMutation.js';

const routes = {
  gear_break_wall: { base: 'hunt_wall_patrol', salt: 0x2aed5501, budget: 8, hp: 620, atk: 36 },
  gear_arrow_lane: { base: 'boss_archers', salt: 0x4abf3693, budget: 10, hp: 730, atk: 69 },
};
export const RETURN_ARROW = {
  name: '应弦', chance: .35,
  hint: '开场给同列最靠前的队友补盾（生命上限 3%，已有盾不叠加）。同列队友首次破盾时，向破盾者回射自身攻击等量伤害。',
} as const;

export const ARROW_VARIANTS = {
  shadow: { name:'千影', hint:'同列队友破敌盾，借盾追射 70% 攻击，每战一次。常规回射时，每道活影跟射 35%，最多三箭。' },
  swift: { name:'惊鸿', hint:'回射按自身暴击率判定，暴击造成 150% 伤害并追加一箭（攻击的 50%）。' },
  mender: { name:'渡生', hint:'回射伤害的 50% 治疗生命比例最低的友方，禁疗有效。' },
  requiem: { name:'殉爆', hint:'同列队友被击倒，向击杀者反击 150% 攻击；同列分身被打散则反击 75%。各限一次，替死不算。' },
} as const;
export type ArrowVariant = keyof typeof ARROW_VARIANTS;
export function arrowName(id?: ArrowVariant) {
  return id && ARROW_VARIANTS[id] ? '应弦·'+ARROW_VARIANTS[id].name : RETURN_ARROW.name;
}

/** 只看弓手倒下前的战况。独立抽取，不改变基础掉落；倾向增加两份权重，已有款降权。 */
export function rollArrowVariant(seed:number, battle:import('../shared/types.js').BattleState, owned:PlayerState['inventory']) {
  const archer = battle.enemy.units.find(u => !u.shadeOf && u.slot === battle.mixed?.archer && u.ruleId === 'return_arrow');
  if (!archer) return;
  const allies = new Set(battle.player.units.map(u=>u.uid));
  const bias = new Set<ArrowVariant>();
  for (const {code,payload:p} of battle.events) {
    if (code==='unit_down' && p.targetUid===archer.uid) break;
    if (code==='unit_down' && allies.has(String(p.targetUid)) && !String(p.targetUid).startsWith('shade:')) bias.add('requiem');
    if (!allies.has(String(p.actorUid))) continue;
    if (code==='heal' && Number(p.amount)>0) bias.add('mender');
    if (p.targetUid!==archer.uid) continue;
    if (code==='crit') bias.add('swift');
    if (p.source==='shadow' && String(p.actorUid).startsWith('shade:') && Number(p.amount)>0) bias.add('shadow');
  }
  const seen = new Set(owned.filter(i=>i.ruleId==='return_arrow').map(i=>i.arrowVariant));
  const pool = (Object.keys(ARROW_VARIANTS) as ArrowVariant[]).flatMap(id=>
    Array<ArrowVariant>((bias.has(id)?3:1)*(seen.has(id)?1:2)).fill(id));
  return createRng(seed ^ 0x7feb352d).pick(pool);
}
type MixedBase = EncounterDef & { dungeonId: string; seed: number; leader: GridSlot; archer?: GridSlot };
export type GeneratedHunt = MixedBase & { version: 2; tactic: string; partner: GridSlot };
export type MixedHunt = (MixedBase & { version: 1 }) | GeneratedHunt;

export function huntRosterKey(id: string, mutation?: HuntMutationId) {
  return mutation ? `${id}:${mutation}` : id;
}

export function huntRosterSeed(p: Pick<PlayerState, 'seed' | 'huntSeeds'>, id: string, mutation?: HuntMutationId) {
  const config = HUNT_ROSTERS.find(row => row.dungeonId === id && row.mutation === mutation);
  return config && (p.huntSeeds?.[huntRosterKey(id, mutation)] ?? (p.seed ^ config.salt) >>> 0);
}

export function generatedHunt(p: Pick<PlayerState, 'seed' | 'huntSeeds'>, id: string, mutation?: HuntMutationId) {
  const config = HUNT_ROSTERS.find(row => row.dungeonId === id && row.mutation === mutation);
  return config && generateHuntRoster(config, huntRosterSeed(p,id,mutation)!, ENCOUNTERS);
}

export function validGeneratedHunt(value: unknown, dungeonId: string): value is GeneratedHunt {
  const row = value as Partial<GeneratedHunt> | null | undefined;
  const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!row || row.version !== 2 || row.dungeonId !== dungeonId || !Number.isSafeInteger(row.seed) ||
    row.seed! < 0 || row.seed! > 0xffffffff || typeof row.id !== 'string' ||
    typeof row.tactic !== 'string' || typeof row.name !== 'string' || typeof row.prepHint !== 'string' ||
    (row.maxTurns !== undefined && (!Number.isSafeInteger(row.maxTurns) || row.maxTurns < 1)) ||
    !Array.isArray(row.enemies) || row.enemies.length < 2 || row.enemies.length > 5) return false;
  const slots = new Set(row.enemies.map(unit => unit?.slot));
  return row.enemies.every(unit => unit && ALL_SLOTS.includes(unit.slot) && typeof unit.name === 'string' &&
    typeof unit.role === 'string' && typeof unit.job === 'string' && Object.hasOwn(SKILLS, unit.skillId) &&
    [unit.atk, unit.maxHp, unit.def, unit.res, unit.spd].every(finite) && unit.atk > 0 && unit.maxHp > 0 &&
    (unit.startShield === undefined || finite(unit.startShield) && unit.startShield >= 0)) &&
    slots.size === row.enemies.length && slots.has(row.leader!) && slots.has(row.partner!) &&
    row.leader !== row.partner && (row.archer === undefined || row.archer === row.leader);
}

/** v1 仍按原种子重建；v2 直接比较实际编成，避免相同种子掩盖阵容更换。 */
export function sameMixedHunt(actual?: MixedHunt, expected?: MixedHunt) {
  return !!actual && !!expected && actual.version === expected.version && actual.dungeonId === expected.dungeonId &&
    actual.seed === expected.seed && actual.id === expected.id && actual.archer === expected.archer &&
    (actual.version === 1 || JSON.stringify(actual) === JSON.stringify(expected));
}

export function huntSeeds(seed: number, saved?: PlayerState['huntSeeds']) {
  const salts = new Map([
    ...Object.entries(routes).map(([id, route]) => [id, route.salt] as const),
    ...HUNT_ROSTERS.map(route => [huntRosterKey(route.dungeonId, route.mutation), route.salt] as const),
  ]);
  return Object.fromEntries(Array.from(salts, ([id, salt]) =>
    [id, Number.isSafeInteger(saved?.[id]) ? saved![id]! >>> 0 : (seed ^ salt) >>> 0]));
}

/** 保留旧版混编，供旧重试、特殊模式、回退及历史对照使用。 */
export function mixedHunt(p: PlayerState, id: string, enabled = true): MixedHunt | undefined {
  if (!enabled || !Object.hasOwn(routes, id)) return;
  const route = routes[id as keyof typeof routes];
  const seed = p.huntSeeds?.[id] ?? huntSeeds(p.seed)[id]!;
  const rng = createRng(seed);
  const base = ENCOUNTERS.find(e => e.id === route.base)!;
  const wall = ENCOUNTERS.find(e => e.id === 'hunt_wall_patrol')!.enemies;
  const lane = ENCOUNTERS.find(e => e.id === 'boss_archers')!.enemies;
  const home = id === 'gear_break_wall';
  const leader = home ? wall[0]! : lane[2]!;
  const guards = [wall[1]!, lane[0]!, lane[1]!];
  const bow = lane[3]!;
  // 每次出手占预算；重盾、群攻和回射各多占一份。两图只借现有盾兵与射手。
  let budget = route.budget + rng.int(-1, 1);
  const enemies: EnemySpec[] = [];
  const free = [...ALL_SLOTS];
  function deploy(src: EnemySpec, preferred?: GridSlot) {
    const ranged = src.job === 'ranger';
    const row = free.filter(s => ranged ? s >= 7 : s <= 3);
    const slot = preferred ?? rng.pick(row.length ? row : free.filter(s => s >= 4 && s <= 6));
    free.splice(free.indexOf(slot), 1);
    const skillId = ranged ? rng.pick(['mob_arrow','mob_reap','mob_volley','mob_lance'])
      : rng.pick(['mob_smash','mob_guard','mob_sweep']);
    const unit = { ...src, slot, skillId };
    enemies.push(unit);
    budget -= 2 + Number(!!src.startShield || ['mob_sweep','mob_volley','mob_lance'].includes(skillId));
    return unit;
  }
  const captain = deploy(leader);
  const linked = rng.next() < .4;
  let archer: GridSlot | undefined;
  if (linked) {
    const mate = deploy(home ? bow : wall[1]!, (captain.slot + (home ? 6 : -6)) as GridSlot);
    archer = home ? mate.slot : captain.slot;
    budget--;
  } else deploy(home ? rng.pick([...guards, bow]) : rng.pick(guards));
  while (budget >= 2 && enemies.length < 5) {
    const ranged = enemies.filter(u => u.job === 'ranger').length;
    const addBow = ranged < (home ? 2 : 3) && rng.next() < (home ? .4 : .72);
    deploy(addBow ? bow : rng.pick(guards));
  }
  const hp = route.hp / enemies.reduce((n,u) => n + u.maxHp + (u.startShield ?? 0), 0);
  // 小队里重复覆盖同一列/排会叠加爆发，给重复的群攻留出伤害预算。
  const duplicateArea = enemies.some((u,i) => ['mob_volley','mob_lance','mob_sweep'].includes(u.skillId) &&
    enemies.slice(0,i).some(other => other.skillId === u.skillId));
  const atk = route.atk * (duplicateArea ? .9 : 1) / enemies.reduce((n,u) => n + u.atk, 0);
  for (const u of enemies) {
    u.maxHp = Math.round(u.maxHp * hp);
    if (u.startShield) u.startShield = Math.round(u.startShield * hp);
    u.atk = Math.round(u.atk * Math.min(1.18, atk));
    if (u === captain && home) u.name = '巡廊盾长';
    else if (u !== captain) u.name = u.slot === archer ? '应弦弓手' :
      `${u.job === 'ranger' ? '落鸦弓' : u.startShield ? '巡廊盾' : '挡箭卫'}·${u.slot}`;
  }
  const danger = enemies.find(u => ['mob_sweep','mob_volley','mob_lance','mob_reap'].includes(u.skillId));
  const tactic = danger && ({mob_sweep:'横扫前排',mob_volley:'落羽扫后排',mob_lance:'贯穿整列',mob_reap:'追击残血'} as Record<string,string>)[danger.skillId];
  const name = archer ? '应弦阵' : home ? '盾廊守军' : '落鸦伏兵';
  return { version: 1, dungeonId: id, seed, id: base.id, leader: captain.slot, archer,
    name, formationName: name, maxTurns: base.maxTurns, enemies: enemies.sort((a,b) => a.slot-b.slot),
    prepHint: archer ? `${archer}号应弦 · 同列队友首次破盾会回射，先击倒弓手可阻止。`
      : danger && tactic ? `${danger.slot}号${tactic}，可同号对位先击破。` :
        home ? `${captain.slot}号盾长自带护盾，可用驱散破盾。` : `${captain.slot}号弓首藏在后排，可同号对位。` };
}
