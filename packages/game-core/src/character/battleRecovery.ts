import type { BattleState, PlayerState } from '../shared/types.js';
import { displayStat } from '../shared/statScale.js';
import { formatPower } from '../equipment/power.js';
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
import { deployedHasT3 } from '../equipment/loadout.js';
import { planPartyAutoEquip } from '../equipment/equipment.js';
import { getItemCount } from '../items/ledger.js';
import { tItem } from '../items/locale.js';
import { resolveWorldPreset } from '../items/registry.js';
import { recruitCatchUpAction, regionalGearRoute } from './regionalGrowth.js';
import { worldView } from '../chapter/world.js';
import { dangerEntryAdvice, isDangerEntryBoss } from './dangerEntry.js';
import { getGameProgression } from '../chapter/progressiveDisclosure.js';
import { EXPEDITION_TALENTS, normalizeExpeditionMeta, talentUpgradeCost } from '../expedition/realms.js';
import { normalizeDaoCodex } from '../traits/enlightenment.js';

export type RecoveryActionKind = 'character' | 'formation' | 'tower' | 'gacha' | 'gear' | 'auto_equip' | 'workshop' | 'expedition';
export interface RecoveryAction {
  kind: RecoveryActionKind;
  title: string;
  detail: string;
  button: string;
  targetId?: string;
  dungeonId?: string;
  cost?: number;
  /** 可选：标记前端直接触发一键换装等内联动作 */
  inlineAction?: 'auto_equip_safe';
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
      '索敌严格按同列由前向后阻挡，前排肉盾还能替同列后排分摊 35% 穿透伤，调换前后与分列往往立竿见影。' };
  if (bossAdvice || entry?.exposed.length || (!entry && noCast.length >= 2)) actions.unshift(formationAction);
  else actions.push(formationAction);
  if (entry?.candidate) actions.splice(1, 0, { kind: 'character', targetId: entry.candidate.id,
    title: `可补位 · ${entry.candidate.name}`, detail: entry.roster, button: '查看候补' });
  const tickets = player.currencies?.ticket ?? 0;
  const fateTokens = getItemCount(player, 'fate_token');
  const totalPulls = tickets + Math.floor(fateTokens / 100);
  const stamina = getStaminaView(player).current;
  const ownedBenchIds = Object.entries(player.roster ?? {})
    .filter(([id, row]) => row.owned && Boolean(getTemplate(id)) && formation[id] == null)
    .map(([id]) => id);
  const deployedCount = Object.keys(formation).filter((id) => isOwned(player, id)).length;
  const underDeployedTop = deployedCount < 5 && ownedBenchIds.length > 0 && (deployedCount <= 1 || !catchUp);
  if (deployedCount < 5 && ownedBenchIds.length > 0) {
    const sampleNames = ownedBenchIds
      .slice(0, 3)
      .map((id) => getTemplate(id)?.name ?? id)
      .join('、');
    const underAct: RecoveryAction = {
      kind: 'formation',
      title: `阵容未满员（当前 ${deployedCount}/5 · 席下闲置 ${ownedBenchIds.length} 位道友）`,
      button: '立即补满阵容',
      detail: `九宫阵尚有 ${5 - deployedCount} 处空位，可立即将【${sampleNames}】编入主力大幅补足承伤与输出！`,
    };
    if (underDeployedTop) actions.unshift(underAct);
    else actions.splice(1, 0, underAct);
  }
  const equipPlan = planPartyAutoEquip(player);
  if (equipPlan.safeSwaps.length > 0) {
    actions.splice(underDeployedTop ? 1 : catchUp ? 1 : 0, 0, {
      kind: 'auto_equip',
      inlineAction: 'auto_equip_safe',
      title: `背包有 ${equipPlan.safeSwaps.length} 件更强装备未穿戴`,
      button: '一键全队披挂',
      detail: `直接换装预计全队战力 +${formatPower(equipPlan.totalSafePowerDelta)}（保留已生效套装与特技）。`,
    });
  }
  const gearRoute: RecoveryAction | null = regionalGearRoute(player,
    player.battleSession?.regionChallenge?.regionOrder ?? worldView(player).selectedRegion) ?? {
    kind: 'expedition',
    title: '秘境刷装积累灵器与修为',
    button: '前往秘境行',
    detail: `当前体力 ${stamina} · 刷取更高品阶套装、专属神装与培元丹。`,
  };
  if (totalPulls > 0) {
    const readyTickets = tickets + Math.floor(fateTokens / 100);
    actions.push({
      kind: 'gacha',
      title: `可立即寻访 ${totalPulls} 次`,
      button: '去寻访道友',
      detail: `${readyTickets}张寻访帖可用 · 扩充主力阵容或升星突破。`,
    });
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
      : '此役交锋激烈，可先查看本场复盘，再调整站位与配装重战。',
      noCast.length ? `${noCast.map(unit => unit.name).join('、')}本场未放出技能。` : ''].join(''),
    turns: battle.turn, enemyHpPercent: totalHp > 0 ? Math.min(100, Math.round(hp / totalHp * 100)) : 0,
    actions: actions.slice(0, 3), gearRoute, dangerNote,
  };
}

export interface GrowthCompassView {
  headline: string;
  actions: RecoveryAction[];
}

/**
 * 通用「3 秒破局罗盘」：无论在秘境折戟、破劫卡关还是日常瓶颈，都直接返回 Top 3 最高性价比提战动作。
 * 绝不输出废弃「猎装副本」死链，全部指向当前真实可用的一键换装、布阵、寻访、吐纳/服丹、强化与秘境。
 */
export function buildGrowthCompass(player: PlayerState, battle?: BattleState): GrowthCompassView {
  const actions: RecoveryAction[] = [];
  const prog = getGameProgression(player);
  const formation = normalizeFormation(player.formation);
  const deployedIds = Object.keys(formation).filter((id) => isOwned(player, id));
  const ownedIds = Object.entries(player.roster ?? {})
    .filter(([, row]) => row.owned && Boolean(getTemplate(row.templateId)))
    .map(([id]) => id);

  // 1. 背包内联一键换装（最高即时 ROI）
  const equipPlan = planPartyAutoEquip(player);
  if (equipPlan.safeSwaps.length > 0) {
    const top = equipPlan.safeSwaps[0]!;
    actions.push({
      kind: 'auto_equip',
      inlineAction: 'auto_equip_safe',
      title: `背包有 ${equipPlan.safeSwaps.length} 件更强灵器可披挂`,
      detail: `首推【${top.displayName}】给${top.heroName}，一键全队换装战力 +${formatPower(equipPlan.totalSafePowerDelta)}！`,
      button: '✦ 一键全队披挂',
    });
  }

  // 2. 九宫阵空位补员 / 前排抗伤诊断
  const hasFront = deployedIds.some((id) => {
    const slot = formation[id];
    return slot != null && rowOf(slot) === 'front';
  });
  const spareRoster = ownedIds.filter((id) => !deployedIds.includes(id));
  if (deployedIds.length < 5 && spareRoster.length > 0) {
    const spareName = getTemplate(spareRoster[0]!)?.name ?? spareRoster[0]!;
    actions.push({
      kind: 'formation',
      title: `九宫阵仍有 ${5 - deployedIds.length} 处空位未满编`,
      detail: `可将备战名宿【${spareName}】编入九宫阵，立刻补足承伤与输出火力！`,
      button: '去补阵上人',
    });
  } else if (deployedIds.length >= 2 && !hasFront) {
    actions.push({
      kind: 'formation',
      title: '前排空虚 · 脆弱后排正遭正面直击',
      detail: '九宫索敌按同列由前向后阻挡，把肉盾/主角移至 1~3 号前排可额外减伤并替同列分摊 35% 穿透伤！',
      button: '调整九宫布阵',
    });
  } else if (battle?.status === 'lost') {
    const rec = battleRecovery(player, battle);
    const formAct = rec?.actions.find((a) => a.kind === 'formation');
    if (formAct) actions.push(formAct);
  }

  // 3. 寻访扩编（统一使用寻访帖）
  if (prog.features.gacha) {
    const tickets = player.currencies?.ticket ?? 0;
    const fateProgress = Math.max(0, Math.floor(player.currencies?.fateToken ?? 0)) % 100;
    if (tickets > 0) {
      actions.push({
        kind: 'gacha',
        title: `可立刻寻访 ${tickets} 次邀新名宿`,
        detail: `持有寻访帖 ×${tickets}${fateProgress > 0 ? `（寻访缘分 ${fateProgress}/100）` : ''} · 扩充 5 人阵容或激活宿命羁绊！`,
        button: '前往寻访',
      });
    }
  }

  // 4. 周天吐纳 / 破境 / 培元丹升级
  const orderedHeroes = [...deployedIds].sort((a, b) => (a === 'hero' ? -1 : b === 'hero' ? 1 : 0));
  for (const id of orderedHeroes) {
    const tpl = getTemplate(id);
    if (!tpl) continue;
    const name = id === 'hero' ? (player.narrative?.heroName?.trim() || tpl.name) : tpl.name;
    const cult = previewCultivationStep(player, id);
    if (cult.ready) {
      actions.push({
        kind: 'character',
        targetId: id,
        title: `${name} 可立刻${cult.action === 'breakthrough' ? '破境飞升' : '周天吐纳'}`,
        detail: `消耗 ${cult.cost} 修为立刻抬升攻防血上限，破境还将带来全属性大跃迁！`,
        button: '去修炼突破',
      });
      break;
    }
    if (previewPillLevelUp(player, id, 1).ready) {
      actions.push({
        kind: 'character',
        targetId: id,
        title: `${name} 有培元丹可直接升级`,
        detail: '服用背包内培元丹立涨属性，逼近下一次破境门槛！',
        button: '去服丹升级',
      });
      break;
    }
  }

  // 5. 洞府装备淬灵强化
  if (prog.features.gearEnhance) {
    const stones = getItemCount(player, 'enhance_stone');
    if (stones >= 3 && (player.gold ?? 0) >= 30) {
      actions.push({
        kind: 'workshop',
        title: `洞府可淬灵强化装备（淬灵石 ×${stones}）`,
        detail: '强化武器与防具可直接放大主属性白字，且受全队战力曲线加成。',
        button: '去洞府淬灵',
      });
    }
  }

  // 6. 秘境灵枢天赋
  if (prog.features.expeditionTalents) {
    const meta = normalizeExpeditionMeta(player.expeditionMeta);
    const totalSeals = meta.seals + normalizeDaoCodex(player.daoCodex).mindset;
    const affordable = EXPEDITION_TALENTS.find((t) => {
      const lv = meta.talents[t.id] ?? 0;
      return lv < t.maxLevel && totalSeals >= talentUpgradeCost(t, lv);
    });
    if (affordable) {
      actions.push({
        kind: 'expedition',
        title: `悟道印充足（${totalSeals}）可点亮灵枢【${affordable.name}】`,
        detail: '永久强化全秘境气运、洗签或候补续航，滚雪球破局更稳。',
        button: '点亮灵枢',
      });
    }
  }

  // 兜底：刷秘境
  if (actions.length < 3) {
    actions.push({
      kind: 'expedition',
      title: '再探适配秘境刷取高品套装与神装',
      detail: '击败精英与魔主必出本卷专属套装，连刷 3 趟保底本卷命名器纹神装！',
      button: '重整再探',
    });
  }

  const headline = battle?.status === 'lost'
    ? '先做这 3 步之一，马上反杀破局：'
    : '当前最高性价比提战路线：';

  return { headline, actions: actions.slice(0, 3) };
}
