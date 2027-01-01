import type { BattleState, PlayerState } from '../shared/types.js';
import { displayStat } from '../shared/statScale.js';
import { summarizeBattle } from '../combat/battleSummary.js';
import { formationTacticalHints } from '../formation/tacticalHints.js';
import { discipleDefeatHint } from '../traits/shadows.js';
import { normalizeFormation } from '../formation/formation.js';
import { rowLabel, rowOf } from '../formation/grid.js';
import { deriveGrowthStats, getProgress, isOwned } from './growth.js';
import { getTemplate } from './templates.js';
import { previewCultivationStep } from './cultivationPreview.js';
import { previewRecruitTraining } from './recruitTraining.js';
import { levelUpWithExpPills, previewPillLevelUp } from '../reward/expPills.js';
import { getStaminaView } from '../stamina/stamina.js';
import { isContentUnlocked } from '../chapter/progress.js';
import { getDungeon } from '../dungeon/defs.js';
import { getTowerFloor, xiuweiForFloor } from '../dungeon/tower.js';
import { GEAR_DUNGEON_DEFS } from '../dungeon/gearDungeons.js';
import { deployedHasT3 } from '../equipment/loadout.js';
import { tItem } from '../items/locale.js';
import { resolveWorldPreset } from '../items/registry.js';
import { recruitCatchUpAction, regionalGearRoute } from './regionalGrowth.js';
import { worldView } from '../chapter/world.js';
import { dangerEntryAdvice, isDangerEntryBoss } from './dangerEntry.js';

export type RecoveryActionKind = 'character' | 'formation' | 'tower' | 'gacha' | 'gear';
export interface RecoveryAction {
  kind: RecoveryActionKind;
  title: string;
  detail: string;
  button: string;
  targetId?: string;
  dungeonId?: string;
  cost?: number;
}
export interface BattleRecovery {
  firstDown: { uid: string; name: string; slot: number; turn: number } | null;
  fact: string;
  turns: number;
  enemyHpPercent: number;
  actions: RecoveryAction[];
  gearRoute: RecoveryAction | null;
  dangerNote?: string;
}

/** 当前资产只读建议，战败原因只引用已记录事实；不模拟胜率、不消费资源。 */
export function battleRecovery(player: PlayerState, battle: BattleState): BattleRecovery | null {
  if (battle.status !== 'lost') return null;
  const summary = summarizeBattle(battle);
  const firstDown = summary.firstDown;
  const formation = normalizeFormation(player.formation);
  const units = battle.player.units.filter(unit => formation[unit.templateId] != null && isOwned(player, unit.templateId));
  const session = player.battleSession;
  const isEntry = session?.phase === 'settled' && session.source === 'chapter' && session.battle.status === 'lost' &&
    session.battle.encounterId === battle.encounterId && isDangerEntryBoss(session.regionChallenge);
  const advice = isEntry ? dangerEntryAdvice(player, session.battle) : null;
  const entry = advice?.row ? advice : null;
  const prioritized = [...units].sort((a, b) => Number(b.uid === firstDown?.uid) - Number(a.uid === firstDown?.uid));
  const actions: RecoveryAction[] = [];
  const deltaLine = (before: { atk: number; maxHp: number }, after: { atk: number; maxHp: number }) =>
    `攻击 +${displayStat(after.atk) - displayStat(before.atk)} · 生命 +${displayStat(after.maxHp) - displayStat(before.maxHp)}`;
  const catchUp = prioritized.map(unit => recruitCatchUpAction(player, unit.templateId)).find(action => action != null);
  if (catchUp) actions.push(catchUp);
  for (const unit of catchUp ? [] : prioritized) {
    const template = getTemplate(unit.templateId);
    if (!template) continue;
    const progress = getProgress(player, unit.templateId);
    const cultivation = previewCultivationStep(player, unit.templateId);
    if (cultivation.ready) {
      const atk = cultivation.stats.find(row => row.key === 'atk')!;
      const hp = cultivation.stats.find(row => row.key === 'maxHp')!;
      actions.push({ kind: 'character', targetId: unit.templateId, title: `${unit.name} · 可${cultivation.action === 'breakthrough' ? '破境' : '修炼'}`,
        cost: cultivation.cost, button: '查看培养',
        detail: `消耗 ${cultivation.cost} 修为 · 攻击 +${displayStat(atk.after) - displayStat(atk.before)} · 生命 +${displayStat(hp.after) - displayStat(hp.before)}` });
      break;
    }
    if (previewPillLevelUp(player, unit.templateId, 1).ready) {
      const upgraded = levelUpWithExpPills(player, unit.templateId, 1);
      if (upgraded.ok) {
        const after = getProgress(upgraded.state, unit.templateId);
        const pills = Object.values(upgraded.pillsUsed).reduce((sum, count) => sum + count, 0);
        const costs = Object.entries(upgraded.pillsUsed).map(([id, count]) => `${tItem(id, resolveWorldPreset(player))}×${count}`).join('、');
        actions.push({ kind: 'character', targetId: unit.templateId, title: `${unit.name} · 有培元丹可升级`, button: '查看培养',
          cost: pills, detail: `服用 ${costs} · Lv${progress.level} → Lv${after.level} · ${deltaLine(deriveGrowthStats(template, progress), deriveGrowthStats(template, after))}` });
        break;
      }
    }
    const training = previewRecruitTraining(player, unit.templateId);
    if (training.ready) {
      const after = { ...progress, level: training.level, breakthroughTier: training.tier, cultivationNodes: training.nodes };
      actions.push({ kind: 'character', targetId: unit.templateId, title: `${unit.name} · 可追赶训练`, cost: training.cost, button: '查看培养',
        detail: `消耗 ${training.cost} 修为 · ${deltaLine(deriveGrowthStats(template, progress), deriveGrowthStats(template, after))}` });
      break;
    }
  }
  const noCast = units.filter(unit => unit.skillCastCount === 0 && (unit.dead || unit.hp <= 0));
  const bossAdvice = discipleDefeatHint(battle);
  const formationAction: RecoveryAction = { kind: 'formation', title: entry?.exposed.length ? '先检查受压站位' : '调整对位与保护', button: '调整布阵',
    detail: bossAdvice ?? entry?.positioning ?? formationTacticalHints(battle, firstDown?.uid)[1] ?? battle.mixed?.prepHint ??
      '索敌优先同号格，再找同列；后排不一定安全，换列也会改变被谁攻击。' };
  if (bossAdvice || entry?.exposed.length || (!entry && noCast.length >= 2)) actions.unshift(formationAction);
  else actions.push(formationAction);
  if (entry?.candidate) actions.splice(1, 0, { kind: 'character', targetId: entry.candidate.id,
    title: `可补位 · ${entry.candidate.name}`, detail: entry.roster, button: '查看候补' });
  const tickets = player.currencies?.ticket ?? 0;
  const stamina = getStaminaView(player).current;
  const gear = GEAR_DUNGEON_DEFS.find(def => isContentUnlocked(player, 'dungeon', def.id));
  const gearCost = gear ? getDungeon(gear.id).staminaCost : 0;
  const gearRoute: RecoveryAction | null = regionalGearRoute(player,
    player.battleSession?.regionChallenge?.regionOrder ?? worldView(player).selectedRegion) ?? (gear ? {
    kind: 'gear', title: '探索积累灵器与经验', button: '前往秘境历练', cost: gearCost,
    dungeonId: gear.id,
    detail: `已开放来源 · ${stamina < gearCost ? `体力不足（${stamina}/${gearCost}）` : `体力 ${gearCost}`} · 装备随机，不保证替换当前装。`,
  } : null);
  if (tickets > 0) {
    actions.push({ kind: 'gacha', title: '现有寻访帖可用', button: '去寻访',
      detail: `${tickets}张可用 · 招募增加搭配选择，随机收获，不保证解决本场。` });
  } else if (isContentUnlocked(player, 'dungeon', 'tower') && battle.towerFloor == null) {
    const floor = getTowerFloor(player), cost = getDungeon('tower').staminaCost;
    const reward = Math.round(xiuweiForFloor(floor) * (deployedHasT3(player, 'fx_tower_xp') ? 1.1 : 1));
    actions.push({ kind: 'tower', title: '去修炼塔积累修为', button: '查看修炼塔', cost,
      detail: `第${floor}层胜利修为 +${reward} · ${stamina < cost ? `体力不足（${stamina}/${cost}）` : `体力 ${cost}`}` });
  } else if (gearRoute) actions.push(gearRoute);
  const totalHp = battle.enemy.units.reduce((sum, unit) => sum + Math.max(0, unit.maxHp), 0);
  const hp = battle.enemy.units.reduce((sum, unit) => sum + (unit.dead ? 0 : Math.max(0, unit.hp)), 0);
  const downUnit = firstDown ? battle.player.units.find(unit => unit.uid === firstDown.uid) : null;
  const dangerNote = entry?.row ? [
    downUnit && rowOf(downUnit.slot) === entry.row
      ? `首位退场的成员当时在受压${rowLabel(entry.row)}，可先检查这个站位。`
      : `本场受压位置：${rowLabel(entry.row)}。`,
    '险境是可选回访挑战，不影响探索下一地区。',
  ].join(' ') : undefined;
  return {
    firstDown,
    fact: [firstDown ? `${firstDown.name}在第${firstDown.turn}回合（${firstDown.slot}号位）首先退场。`
      : '战报未记录明确的首位退场成员；可查看本场复盘。',
      noCast.length ? `${noCast.map(unit => unit.name).join('、')}本场未放出技能。` : ''].join(''),
    turns: battle.turn, enemyHpPercent: totalHp > 0 ? Math.min(100, Math.round(hp / totalHp * 100)) : 0,
    actions: actions.slice(0, 3), gearRoute, dangerNote,
  };
}
