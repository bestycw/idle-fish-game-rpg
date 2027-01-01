import { MAX_PARTY_SIZE, type PlayerState } from '../shared/types.js';
import { displayStat } from '../shared/statScale.js';
import type { RecoveryAction } from './battleRecovery.js';
import { breakthroughLabel, getProgress, isOwned } from './growth.js';
import { getTemplate } from './templates.js';
import { normalizeFormation } from '../formation/formation.js';
import { worldRegionOpen, WORLD_REGIONS } from '../chapter/world.js';
import { isContentUnlocked } from '../chapter/progress.js';
import { unlockAtChapterCleared } from '../chapter/powerSpine.js';
import { GEAR_DUNGEON_DEFS } from '../dungeon/gearDungeons.js';
import { getDungeon } from '../dungeon/defs.js';
import { getTowerFloor, xiuweiForFloor } from '../dungeon/tower.js';
import { tGearDungeonLootLine, tGearDungeonName } from '../dungeon/gearDungeonLocale.js';
import { deployedHasT3 } from '../equipment/loadout.js';
import { getStaminaView } from '../stamina/stamina.js';
import { resolveWorldPreset } from '../items/registry.js';
import { previewRecruitTraining } from './recruitTraining.js';
import { previewCultivationStep } from './cultivationPreview.js';
import { partnerOverview } from './partnerOverview.js';
import { gearDungeonGrowthReadout } from '../dungeon/gearGrowth.js';

/** 回访按所选地区提供普通来源，不因后期已开地狱档而跳到高难本。 */
export function regionalGearRoute(state: PlayerState, order: number): RecoveryAction | null {
  if (!Number.isInteger(order) || !worldRegionOpen(state, order)) return null;
  const candidates = GEAR_DUNGEON_DEFS.filter(def => def.tier === 'normal'
    && isContentUnlocked(state, 'dungeon', def.id)
    && (unlockAtChapterCleared('dungeon', def.id) ?? Infinity) < order);
  const preferred = ({ 1: 'gear_break_wall', 2: 'gear_raider_trail', 3: 'gear_arrow_lane', 4: 'gear_shield_vault' } as Record<number, string>)[order];
  const source = candidates.find(def => def.id === preferred) ?? [...candidates].sort((a, b) =>
    (unlockAtChapterCleared('dungeon', b.id) ?? 0) - (unlockAtChapterCleared('dungeon', a.id) ?? 0))[0];
  if (!source) return null;
  const cost = getDungeon(source.id).staminaCost, stamina = getStaminaView(state).current;
  return { kind: 'gear', dungeonId: source.id, title: tGearDungeonName(source.id, resolveWorldPreset(state)),
    button: '查看副本', cost,
    detail: `${tGearDungeonLootLine(source.id, resolveWorldPreset(state))} · ${stamina < cost ? `体力不足（${stamina}/${cost}）` : `体力 ${cost}`} · 随机掉落，不保证换装。` };
}

/** 大境落后主角且可支付时提示追赶破境；只读，费用与面板来自原训练预览。 */
export function recruitCatchUpAction(state: PlayerState, templateId: string): RecoveryAction | null {
  const template = getTemplate(templateId);
  if (!template || template.isHero || !isOwned(state, templateId)) return null;
  const hero = getProgress(state, 'hero');
  const member = getProgress(state, templateId);
  if (
    hero.breakthroughTier < member.breakthroughTier ||
    (hero.breakthroughTier === member.breakthroughTier &&
      (hero.cultivationNodes ?? 0) <= (member.cultivationNodes ?? 0))
  ) return null;
  const preview = previewRecruitTraining(state, templateId);
  if (!preview.ready) return null;
  const overview = partnerOverview(state, templateId)!;
  const progression = `道脉共鸣 Lv${overview.progress.level} · 修炼 ${breakthroughLabel(overview.progress.breakthroughTier)}${overview.progress.cultivationNodes ?? 0}重 → ${breakthroughLabel(preview.tier)}${preview.nodes}重`;
  return { kind: 'character', targetId: templateId, title: `${template.name} · 可追赶训练`,
    button: '查看培养', cost: preview.cost,
    detail: `消耗 ${preview.cost} 修为 · ${progression} · ${overview.statRows.map(row =>
      `${row.label} +${displayStat(row.after) - displayStat(row.before)}`).join(' · ')}` };
}

/** 当前地区与资产的行动摘要；不是最优配队、不预测胜率、不自动消费。 */
export function regionalGrowthPlan(state: PlayerState, order: number) {
  if (!WORLD_REGIONS.some(region => region.order === order) || !worldRegionOpen(state, order)) return null;
  const members = Object.keys(normalizeFormation(state.formation)).filter(id => isOwned(state, id));
  const catchUp = members.map(id => recruitCatchUpAction(state, id)).find(action => action != null);
  let growth = catchUp ?? null;
  if (!growth) {
    const member = members.find(id => previewCultivationStep(state, id).ready);
    if (member) {
      const preview = previewCultivationStep(state, member);
      growth = { kind: 'character', targetId: member, title: `${getTemplate(member)!.name} · 可${preview.action === 'breakthrough' ? '破境' : '修炼'}`,
        button: '查看培养', cost: preview.cost,
        detail: `消耗 ${preview.cost} 修为 · ${preview.stats.filter(row => ['atk', 'maxHp'].includes(row.key))
          .map(row => `${row.label} +${displayStat(row.after) - displayStat(row.before)}`).join(' · ')}` };
    }
  }
  if (!growth && members.length < MAX_PARTY_SIZE) {
    const bench = Object.keys(state.roster).find(id => isOwned(state, id) && !members.includes(id) && !getTemplate(id)?.isHero);
    const overview = bench ? partnerOverview(state, bench) : null;
    if (overview) growth = { kind: 'character', targetId: bench, title: `候补 · ${overview.template.name}`,
      button: '查看伙伴', detail: `Lv${overview.progress.level} · 出战 ${members.length}/${MAX_PARTY_SIZE} · ${overview.tools.slice(0, 2).map(tool => tool.label).join(' / ') || '可查看技能和配装'}；是否上阵由你选择。` };
  }
  const floor = getTowerFloor(state), cost = getDungeon('tower').staminaCost;
  const stamina = getStaminaView(state).current;
  const reward = Math.round(xiuweiForFloor(floor) * (deployedHasT3(state, 'fx_tower_xp') ? 1.1 : 1));
  const tower: RecoveryAction | null = isContentUnlocked(state, 'dungeon', 'tower') ? {
    kind: 'tower', title: `修炼塔 · 第${floor}层`, button: '查看修炼塔', cost,
    detail: `胜利修为 +${reward} · ${stamina < cost ? `体力不足（${stamina}/${cost}）` : `体力 ${cost}`} · 用于培养与追赶。`,
  } : null;
  const hardReadout = order === 4 && isContentUnlocked(state, 'dungeon', 'gear_wall_hard')
    ? gearDungeonGrowthReadout(state, 'gear_wall_hard') : null;
  const hard: RecoveryAction | null = hardReadout ? {
    kind: 'gear', dungeonId: hardReadout.id, title: `困难尝试 · ${tGearDungeonName(hardReadout.id, resolveWorldPreset(state))}`,
    button: '查看困难', cost: hardReadout.stamina,
    detail: `装等 ${hardReadout.itemLevel} · 需${hardReadout.wearLabel} · 经验 ${hardReadout.experience[0]}/人 · 体力 ${hardReadout.stamina}；不是必经门票。`,
  } : null;
  return { growth, gear: regionalGearRoute(state, order), tower, hard,
    tickets: state.currencies.ticket ?? 0, xiuwei: state.currencies.xiuwei ?? 0 };
}
