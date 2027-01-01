import type { BattleState, Equipment, PlayerState } from '../shared/types.js';
import { isLiving, reviveUnit } from '../combat/lifecycle.js';
import { ALL_SLOTS, rowRank } from '../formation/grid.js';
import { createRng } from '../shared/rng.js';
import { getLootTable } from '../dungeon/lootTables.js';
import { getGearDungeon } from '../dungeon/gearDungeons.js';
import { rerollWeakest, pickWeightedSetId } from '../equipment/generate.js';
import { namedGearFor } from '../equipment/sourceLoot.js';
import { composeEquipmentName } from '../equipment/composeName.js';
import { VARIANTS, variantIds, type Variant } from './twin.js';
import { formatStat } from '../shared/statScale.js';

export const FIELDS = {
  regen: { name:'归墟', risk:'主将半血复起一次', reward:'首件最低随机词重掷取高' },
  chain: { name:'蜂巢', risk:'破前排后增援一人', reward:'首件散装追加一次套装判定' },
};
export function availableField(p:PlayerState, id:string) {
  return variantIds.find(k=>VARIANTS[k].source===id && p.twin?.learned?.includes(k));
}
export function activeField(p:PlayerState,id:string) {
  const key=availableField(p,id);
  return key && p.twin?.fields?.includes(key) ? key : undefined;
}
export function toggleField(p:PlayerState, id:string):PlayerState {
  const key=availableField(p,id);
  if (!key || p.battleSession?.phase==='running' || p.battleSession?.repeatRemaining) return p;
  const fields = new Set(p.twin?.fields);
  if (fields.has(key)) fields.delete(key); else fields.add(key);
  return {...p,twin:{...p.twin,fields:[...fields]}};
}

export type HuntField = { key:Variant; leader:string; front:number; triggered?:true };
export function prepareField(b:BattleState,key:Variant) {
  const foes=b.enemy.units;
  const leader=b.mixed ? foes.find(u=>u.slot===b.mixed!.leader) : foes.find(u=>u.rank==='boss') ?? foes[0];
  if (!leader) return;
  b.field={key,leader:leader.uid,front:Math.min(...foes.map(u=>rowRank(u.slot)))};
  b.log.push(`${FIELDS[key].name} · ${FIELDS[key].risk}`);
}

/** 在行动结束、检查胜负之前处理，群攻清场也不能跳过第二阶段。 */
export function advanceField(b:BattleState) {
  const field=b.field;
  if (!field || field.triggered) return;
  const foes=b.enemy.units;
  const leader=foes.find(u=>u.uid===field.leader);
  if (!leader) return;
  let text:string;
  if (field.key==='regen') {
    if (isLiving(leader)) return;
    reviveUnit(leader,.5);
    leader.shield=0;
    text=`归墟 · ${leader.name}复起，生命 ${formatStat(leader.hp)}`;
    b.events.push({turn:b.turn,code:'unit_revive',payload:{source:'field',reason:'归墟',
      target:leader.name,targetUid:leader.uid,amount:leader.hp}});
  } else {
    if (foes.some(u=>rowRank(u.slot)===field.front && isLiving(u))) return;
    const slot=ALL_SLOTS.find(s=>!foes.some(u=>u.slot===s));
    if (!slot) return;
    const hp=Math.max(1,Math.floor(leader.maxHp*.6));
    const reinforcement={...structuredClone(leader),uid:`hive:${leader.uid}`,slot,name:'蜂巢援卫',
      hp,maxHp:hp,dead:false,shield:0,qi:20,statuses:[],t3State:{},ccDr:{},statusApplyCounts:{},
      ruleId:undefined,skillCastCount:0,focusStreak:0,lastSkillTargetUid:undefined,recentDamageTaken:0};
    foes.push(reinforcement);
    text=`蜂巢 · 援卫进入 ${slot} 号位`;
    b.events.push({turn:b.turn,code:'follow_up',payload:{source:'field',actor:leader.name,
      actorUid:leader.uid,target:reinforcement.name,targetUid:reinforcement.uid,text}});
  }
  b.field={...field,triggered:true};
  b.log.push(text);
}

/** 独立随机流，只修改尚未入账的首件副本掉落。 */
export function improveFieldDrop(item:Equipment, key:Variant, seed:number) {
  const rng=createRng(seed ^ 0x13e9b42c);
  if (key==='regen') return rerollWeakest(item,rng);
  if (item.setId) return false;
  const table=getLootTable(getGearDungeon(VARIANTS.chain.source)!.lootTableId);
  if (rng.next()>=table.setIdChance) return false;
  const setId=pickWeightedSetId(rng,table.setIdWeights);
  if (!setId) return false;
  item.setId=setId;
  if (!namedGearFor(item)) item.name=composeEquipmentName(item);
  return true;
}
