import { getLineForGearDungeonId } from './gearDungeonLines.js';
import { artOn, canPracticePoisonMedicine } from '../traits/shadows.js';
import { previewPartyForTraits } from '../formation/formation.js';
import { colOf } from '../formation/grid.js';
import { skillAction } from '../combat/skillAction.js';
import { signatureGearForDungeon, getSourceDropProfile } from '../equipment/sourceLoot.js';
import type { PlayerState } from '../shared/types.js';

const TACTICS: Record<string, { problem: string; approaches: string[] }> = {
  line_wall: { problem: '护甲与护盾拖慢输出', approaches: ['破甲/破盾', '持续输出与保护'] },
  line_archer: { problem: '箭手压制脆弱成员', approaches: ['对位点杀', '分散站位/保护'] },
  line_raider: { problem: '速攻与异常压制阵脚', approaches: ['控场/净化', '优先处理输出点'] },
  line_spirit: { problem: '不同敌人的护甲与灵防差异', approaches: ['选择攻击类型与目标', '破甲/持续输出'] },
  line_oil: { problem: '医士持续治疗守军', approaches: ['禁疗/沉默', '对位点杀医士'] },
  line_shield: { problem: '反复开盾与抗驱散', approaches: ['破盾/部分驱散', '持续输出与保护'] },
  line_chaos: { problem: '控制与异常压力', approaches: ['净化/自净', '点杀控制来源'] },
  line_warden: { problem: '多机制首领检验构筑', approaches: ['检查队伍短板', '按本场敌情换装换位'] },
};
export function gearDungeonTactics(id: string) {
  const line = getLineForGearDungeonId(id);
  return line ? TACTICS[line.id] : undefined;
}

export interface GearDungeonBuildBrief {
  identity: string;
  danger: string;
  objective: string;
  builds: string[];
}

const BUILD_BRIEFS: Record<string, GearDungeonBuildBrief> = {
  line_wall: {
    identity: '盾墙主场',
    danger: '护盾、护甲会拖长战斗，破盾时机决定回射是否成立。',
    objective: '拆敌盾可接千影追射，队友盾破可接应弦回射，两种触发要分清。',
    builds: ['破盾输出', '同列供盾', '持续输出与保护'],
  },
  line_archer: {
    identity: '后排压制',
    danger: '弓手可能扫后排或贯穿一列，需按下场敌招决定站位。',
    objective: '分散后排压力，或用点杀尽快让弓首失去行动。',
    builds: ['后排点杀', '分列站位', '借盾／葬影'],
  },
  line_oil: {
    identity: '治疗争夺',
    danger: '医士持续治疗守军，药烟阵的封脉会压制己方续航。',
    objective: '先处理治疗来源，再决定治疗是续航还是转成输出。',
    builds: ['禁疗点杀', '对位拆医', '治疗＋渡生'],
  },
};

/** 副本身份、敌方问题和玩家构筑目标共用一份数据，供副本页与战前页复用。 */
export function gearDungeonBuildBrief(id: string): GearDungeonBuildBrief | undefined {
  const line = getLineForGearDungeonId(id);
  return line ? BUILD_BRIEFS[line.id] : undefined;
}

/** 已有手段提示，不预测胜率，不消耗随机数，也不要求玩家获取指定伙伴。 */
export function gearDungeonChoiceBrief(state: PlayerState, id: string) {
  const line = getLineForGearDungeonId(id);
  if (!line || !BUILD_BRIEFS[line.id]) return;
  const party = previewPartyForTraits(state);
  const drops = signatureGearForDungeon(id);
  const highlighted = [...drops].sort((a, b) =>
    Number(b.hardExclusive) - Number(a.hardExclusive) || Number(b.advanced) - Number(a.advanced));
  const names = highlighted.slice(0, 2).map(item => item.name.split('·').at(-1));
  const reward = names.length ? `${names.join(' / ')}${drops.length > 2 ? ` 等${drops.length}种` : ''}`
    : getSourceDropProfile(id)?.label ?? '随机装备';
  const healers = party.filter(unit => skillAction(unit.skill) === 'heal' &&
    !(artOn(state,unit.templateId)==='poison' && canPracticePoisonMedicine(unit)));
  const flowHealers = healers.filter(unit=>artOn(state,unit.templateId)!=='spring');
  const mender = party.find(unit => unit.arrowVariant === 'mender' && flowHealers.some(healer =>
    colOf(healer.slot) === colOf(unit.slot)));
  const purifier = party.find(unit => unit.skill.effects?.some(effect => effect.kind === 'purge') ||
    unit.effectAffixIds?.includes('fx_purge_hit'));
  const blocker = party.find(unit => (skillAction(unit.skill) === 'hit' &&
    unit.skill.applyStatus.some(status => status.statusId === 'heal_block')) ||
    (skillAction(unit.skill) === 'hit' && unit.effectAffixIds?.includes('fx_skill_heal_block')));
  const heroAlias = state.narrative?.heroName?.trim() || '云行者';
  const displayUnitName = (unit: { templateId: string; name: string }) =>
    unit.templateId === 'hero' ? heroAlias : unit.name;
  let advice: string;
  if (!party.length) advice = '请先上阵伙伴。';
  else if (line.id === 'line_wall') advice = purifier
    ? `${displayUnitName(purifier)}可拆盾，千影追射仍需同列队友。`
    : '本队缺拆盾手段，可用持续输出。应弦回射还需同列队友盾破。';
  else if (line.id === 'line_archer') advice = '先看下场弓手扫排还是贯穿，再决定分排或分列。同列联动也有承伤风险。';
  else advice = blocker ? `${displayUnitName(blocker)}可禁疗，对位医士可减少治疗。`
    : mender ? `${displayUnitName(flowHealers.find(healer => colOf(healer.slot) === colOf(mender.slot))!)}与渡生同列，可转溢疗。禁疗会阻断。`
    : healers.length ? `${healers.map(displayUnitName).join('、')}可续航，本队暂无同列渡生逆流。`
    : '本队没有主动治疗，可先对位医士点杀，无需等待治疗伙伴。';
  return { reward, advice };
}
