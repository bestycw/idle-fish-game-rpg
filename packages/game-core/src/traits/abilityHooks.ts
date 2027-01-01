import type { BattleState, UnitRuntime } from '../shared/types.js';
import { isLiving } from '../combat/lifecycle.js';
import { colOf, isAdjacent } from '../formation/grid.js';
import { formatStat } from '../shared/statScale.js';
import type { CombatRules } from './combatRules.js';

type Unit = UnitRuntime;
type Context = { state: BattleState; owner: Unit };
export type Strike = {
  target: Unit; percent: number; report: string; source: string;
  count?: number; minimum?: number; lesson?: string; sources?: string[];
};
export type Retaliation = { percent: number; minimum: number; names: string[]; source?:string; lesson?: string; sources?:string[] };

/** 钩子只驻留在定义表中。跨步状态由单位快照持有；攻击交给战斗引擎统一结算。 */
export interface AbilityHooks extends CombatRules {
  bind?: (unit: Unit) => void;
  onSpawn?: (shade: Unit) => void;
  onVanish?: (ctx: Context & {shade: Unit}) => void;
  onIntercept?: (ctx: Context & {shade: Unit; saved: Unit}) => void;
  guard?: (owner: Unit, target: Unit) => { hp:number; source:string; name:string } | undefined;
  onShadowKill?: (ctx: Context & {shade: Unit; killer: Unit; shot: Retaliation}) => void;
  onRoundEnd?: (ctx: Context & {allies: Unit[]; foes: Unit[]}) => Strike | undefined;
  oncePerTeam?: boolean;
  onKill?: (ctx: Context & {recall: () => boolean}) => void;
  onHeal?: (ctx: Context & {recall: () => boolean}) => void;
  copyDamage?: number;
}

export const grantFlag = (...flags: string[]) => (unit: Unit) => {
  const values = unit.t3State ??= {};
  for (const key of flags) values[key] = true;
};

export const protectAdjacent = (percent:number,source:string,name:string): AbilityHooks['guard'] => (owner,target) => {
  if (isLiving(owner) && isAdjacent(owner.slot,target.slot)) {
    return {hp:Math.max(1,Math.floor(target.maxHp*percent/100)),source,name};
  }
};

export function shadowShield(percent:number,source:string,name:string): AbilityHooks {
  const shield: NonNullable<AbilityHooks['onIntercept']> = ({state,owner,shade,saved}) => {
    const amount = Math.max(1,Math.floor(shade.maxHp * percent / 100));
    saved.shield += amount;
    const artReport = `${owner.name}【${name}】${saved.name}护盾 +${formatStat(amount)}`;
    state.log.push(artReport);
    state.events.push({turn:state.turn,code:'shield_gain',payload:{actor:owner.name,actorUid:owner.uid,
      source,targetUid:saved.uid,target:saved.name,amount,artReport}});
  };
  const key=`${source}ShieldTurn`;
  return {
    onIntercept:shield,
    onShadowKill({state,owner,shade}) {
      if (!isLiving(owner) || owner.t3State?.[key]===state.turn) return;
      (owner.t3State ??= {})[key]=state.turn;
      shield({state,owner,shade,saved:owner});
    },
  };
}

export const returnShield: AbilityHooks['onVanish'] = ({state,owner,shade}) => {
  if (!isLiving(owner) || !shade.shield) return;
  owner.shield += shade.shield;
  const text=`影匣 · ${owner.name}收回 ${formatStat(shade.shield)} 护盾`;
  state.log.push(text);
  state.events.push({turn:state.turn,code:'follow_up',payload:{actor:owner.name,actorUid:owner.uid,source:'shadow',text}});
};

export const retaliate = (source:string, name:string, percent:number, teachable=false): AbilityHooks['onShadowKill'] =>
  ({state,owner,shot}) => {
    shot.source ??= source;
    (shot.sources ??= []).push(source);
    shot.names.push(name);
    shot.percent += percent;
    if (teachable && state.player.units.includes(owner)) shot.lesson = source;
  };

export const fallenVolley = (percent:number): AbilityHooks['onRoundEnd'] =>
  ({state,owner,allies,foes}) => {
    const count=allies.filter(u=>u.dead && u.shadeOf && !u.weaponSpiritOf && u.t3State?.fallenTurn===state.turn).length;
    if (!count) return;
    const target=foes.filter(u=>!u.shadeOf && isLiving(u)).sort((a,b)=>a.hp-b.hp || a.slot-b.slot)[0];
    if (!target) return;
    return {target,percent:count*percent,count,source:'volley',report:`${owner.name}【万魂归阵】${count} 影齐射${target.name}`};
  };

/** 每轮只取一名暴露分身最多的主人。同列任意存活本体都能镇守。 */
export function exposedShadows(foes: Unit[]) {
  const bodies = foes.filter(u => !u.shadeOf && isLiving(u));
  const guarded = new Set(bodies.map(u => colOf(u.slot)));
  const counts = new Map<string,number>();
  for (const shade of foes) {
    if (!shade.shadeOf || shade.weaponSpiritOf || !isLiving(shade) || guarded.has(colOf(shade.slot))) continue;
    counts.set(shade.shadeOf,(counts.get(shade.shadeOf) ?? 0) + 1);
  }
  const target = bodies.filter(u => counts.has(u.uid)).sort((a,b) =>
    counts.get(b.uid)! - counts.get(a.uid)! || a.slot - b.slot)[0];
  if (target) return {target,count:counts.get(target.uid)!};
}

export function shadowBacklash(rate: number) {
  return {
    hint:`轮末噬影：无本体的列，每影反噬主人 ${rate}% 最大生命，只打暴露最多者。`,
    bind:grantFlag('shadowBacklash'),
    preview(foes: Unit[]) {
      const risk = exposedShadows(foes);
      if (risk) return {name:risk.target.name, count:risk.count, percent:risk.count*rate};
    },
    onRoundEnd({owner,foes}) {
      if (!owner.t3State?.shadowBacklash) return;
      const exposed = exposedShadows(foes);
      if (!exposed) return;
      const {target,count} = exposed;
      return {source:'shadowBacklash',target,count,percent:0,minimum:Math.floor(target.maxHp*count*rate/100),
        report:`${owner.name}【噬影】${count} 影反噬${target.name}`};
    },
  } satisfies AbilityHooks & {hint:string; preview: (foes:Unit[])=>{name:string;count:number;percent:number}|undefined};
}

/** 同一攻击者连续破影才加压。计数跟随目标，按回合自然失效。 */
export function consecutiveBreaks(first: number, repeat: number) {
  return {
    hint:`破影反击 ${first}%，同人同轮再破 ${repeat}%。`,
    onShadowKill({state,killer,shot}) {
      const flags=killer.t3State ??= {};
      const chained=flags.brokenShadowTurn===state.turn;
      flags.brokenShadowTurn=state.turn;
      shot.minimum=Math.max(shot.minimum,Math.floor(killer.maxHp*(chained ? repeat : first)/100));
      if (chained) shot.names.push('连破');
    },
  } satisfies AbilityHooks & {hint:string};
}
