import { gearDungeonBattlePressure } from '../chapter/powerSpine.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { equipItem } from '../equipment/equipment.js';
import { equipmentFitPreview } from '../equipment/fitPreview.js';
import { buildPlayerParty, placeUnit } from '../formation/formation.js';
import { ALL_SLOTS, colOf, rowOf } from '../formation/grid.js';
import { formatStat } from '../shared/statScale.js';
import type { BattleSession, BattleState, Equipment, PlayerState } from '../shared/types.js';
import { prepareHuntTraits } from './huntOpening.js';

/** 仅保存这件掉落对应的战前队伍和穿戴，不复制整份背包或战报。 */
export type RuleTrial = Pick<PlayerState,'formation'|'roster'|'characterEquip'|'twin'|'inventory'|'seed'|'wins'|'weaponSpirit'> & {
  mixed: NonNullable<BattleState['mixed']>;
  enemySquad?: BattleState['enemySquad'];
  wild: BattleState['wild'] | null;
  modifiers: string[];
  itemId: string;
};

export function captureTrial(p: PlayerState, session: BattleSession, item: Equipment): RuleTrial {
  const ids = Object.keys(p.formation);
  const characterEquip = Object.fromEntries(ids.map(id => [id,p.characterEquip?.[id] ?? {}]));
  const worn = new Set(Object.values(characterEquip).flatMap(slots => Object.values(slots)));
  if (p.weaponSpirit) worn.add(p.weaponSpirit.itemId);
  return structuredClone({
    itemId: item.id, seed:p.seed, wins:p.wins, twin:p.twin, formation:p.formation, characterEquip, weaponSpirit:p.weaponSpirit,
    roster:Object.fromEntries(ids.map(id => [id,p.roster[id]!])),
    inventory:[...p.inventory.filter(i => worn.has(i.id)),item],
    mixed:session.battle.mixed!, wild:session.battle.wild ?? null,
    enemySquad:session.battle.enemySquad,
    modifiers:session.battle.encounterModifierIds ?? [],
  });
}

/** 只运行战斗，不进入扣费、奖励或存档入口。即便五连期间升级，也使用掉落当局的等级。 */
export function tryRuleItem(player: PlayerState, itemId: string, target: string) {
  const session = player.battleSession;
  if (session?.phase !== 'settled') return;
  const shot = session.ruleTrials?.find(row => row.itemId === itemId);
  if (!shot?.formation[target] || !shot.roster[target]?.owned) return;
  const {mixed, enemySquad, wild, modifiers, ...party} = shot;
  const id = mixed.dungeonId;
  const before = { ...player, ...party, twin:shot.twin, weaponSpirit:shot.weaponSpirit, battleSession:undefined, huntRetries:{[id]:wild} };
  const after = equipItem(before,itemId,target);
  if (after === before) return;
  const powerDelta = equipmentFitPreview(before, target, itemId)?.powerDelta ?? 0;
  function run(p: PlayerState) {
    const b = createBattle(buildPlayerParty(p),p.seed+p.wins,0,{
      mixed, pressure:gearDungeonBattlePressure(id), encounterModifierIds:modifiers,
      enemySquadTier:enemySquad?.tier, enemySquadBudget:enemySquad?.budget,
    });
    prepareHuntTraits(p,b,id);
    const end = runAutoBattle(b,p.seed);
    const holder = end.player.units.find(u => u.templateId === target)!;
    const arrows = end.events.filter(e => e.payload.source === 'return_arrow' && e.payload.actorUid === holder.uid);
    const friendly = new Set(end.player.units.map(u => u.uid));
    const flows = end.events.filter(e => e.code === 'follow_up' &&
      e.payload.source === 'overheal_flow' && friendly.has(String(e.payload.actorUid)));
    return { won:end.status === 'won', turns:end.turn, shots:arrows.length,
      damage:arrows.reduce((n,e)=>n+Number(e.payload.amount),0),
      flows: flows.length, flowDamage: flows.reduce((n,e) => n + Number(e.payload.amount ?? 0), 0),
      extra:arrows.map(({payload:p})=>p.cause==='borrow' ? `${p.owner}破盾 · 借盾追射 ${formatStat(Number(p.amount ?? 0))}`
        : p.cause==='shade' ? `${p.owner}消散 · 葬影 ${formatStat(Number(p.amount ?? 0))}` : p.extra).filter(Boolean).join('、') };
  }
  const original = run(before);
  const worn = run(after);
  // 只挪动试穿者，不换队友、不补盾；同排优先，最多试九宫中剩下的空格。
  const from = shot.formation[target];
  const mates = Object.entries(shot.formation).flatMap(([key,slot]) => key !== target && slot ? [slot] : []);
  const candidates = ALL_SLOTS.filter(slot => slot !== from && !mates.includes(slot) &&
    mates.some(mate => colOf(mate) === colOf(slot)));
  if (!worn.shots) {
    candidates.sort((a,b) => Number(rowOf(b) === rowOf(from)) - Number(rowOf(a) === rowOf(from)));
    for (const slot of candidates) {
      const moved = run(placeUnit(after,target,slot));
      if (moved.won && moved.shots > 0) {
        // 同格原装对照，避免把单纯换位的收益归给新武器。
        const control = run(placeUnit(before,target,slot));
        return { before:original, after:worn, powerDelta, move:{ from, slot, ...moved, control } };
      }
    }
  }
  return { before:original, after:worn, powerDelta, move:undefined };
}

export type RuleTrialResult = NonNullable<ReturnType<typeof tryRuleItem>>;

/** 先比较胜负，再比较双方都获胜时的回合数。触发次数不充当推荐分。 */
type TrialOutcome = { won: boolean; turns: number; alive?: number };
export function compareRuleTrial(before: TrialOutcome, after: TrialOutcome) {
  if (!before.won && after.won) return { kind: 'flip', favorable: true, label: '本场可翻盘' } as const;
  if (before.won && !after.won) return { kind: 'loss', favorable: false, label: '原装能赢，试穿会败' } as const;
  if (!after.won) return { kind: 'unresolved', favorable: false, label: '本场仍未打过' } as const;
  const saved = before.turns - after.turns;
  if (saved > 0) return { kind: 'faster', favorable: true, label: `提前 ${saved} 回合获胜` } as const;
  if (saved < 0) return { kind: 'slower', favorable: false, label: `多用 ${-saved} 回合获胜` } as const;
  if (before.alive !== undefined && after.alive !== undefined && after.alive !== before.alive) {
    const diff=after.alive-before.alive;
    return {kind:diff>0?'safer':'riskier',favorable:diff>0,
      label:`同回合胜 · ${diff>0?'少':'多'}倒下 ${Math.abs(diff)} 人`} as const;
  }
  return { kind: 'same', favorable: false, label: '同回合获胜，未见加速' } as const;
}

/** 玩家主动点击后才试穿当场的伙伴，不自动穿戴，也不预测后续敌阵。 */
export function listRuleItemTrials(player: PlayerState, itemId: string) {
  const shot = player.battleSession?.ruleTrials?.find(row => row.itemId === itemId);
  if (!shot) return [];
  return Object.keys(shot.formation).flatMap(target => {
    const trial = tryRuleItem(player, itemId, target);
    if (!trial) return [];
    return [{ target, trial, verdict: compareRuleTrial(trial.before, trial.after),
      moveVerdict: trial.move ? compareRuleTrial(trial.move.control, trial.move) : undefined }];
  });
}
