import { getProgress, isOwned, skillWithGrowth } from './growth.js';
import { artOn } from '../traits/shadows.js';
import { getTemplate } from './templates.js';
import { listEquipmentSkillModifiers } from '../equipment/morphs.js';
import { characterLoadout, loadoutT3Ids, wornItemIds } from '../equipment/loadout.js';
import { canWearEquipment } from '../equipment/wear.js';
import { normalizeFormation } from '../formation/formation.js';
import { colOf } from '../formation/grid.js';
import { skillAction } from '../combat/skillAction.js';
import type { PlayerState } from '../shared/types.js';

export type BuildDirectionId = 'overheal' | 'shield_chase' | 'bleed_burst' | 'anti_heal';
export interface BuildDirection {
  id: BuildDirectionId;
  label: string;
  text: string;
  /** 仅表示当前装备、技能和站位条件齐备，仍需战中满足触发条件。 */
  ready: boolean;
}

function member(state: PlayerState, id: string) {
  const template = getTemplate(id);
  if (!template || !isOwned(state, id)) return;
  const progress = getProgress(state, id);
  const skill = skillWithGrowth(template, progress, { extraModifiers: listEquipmentSkillModifiers(state, id) });
  const gear = new Set(loadoutT3Ids(state, id));
  const action = skillAction(skill);
  const statuses = [...skill.applyStatus, ...(skill.softModes ?? []).flatMap(mode => mode.then.statusPatches ?? [])];
  const effects = [...(skill.effects ?? []), ...(skill.softModes ?? []).flatMap(mode => mode.then.effectPatches ?? [])];
  const art = artOn(state,id);
  const regen = art === 'regen' || art === 'poison' || art === 'torrent';
  const poison = art === 'poison' && state.twin?.learned?.includes('regen') &&
    action === 'heal' && gear.has('fx_heal_cleanse');
  const weapon = characterLoadout(state, id).find(item => item.slot === 'weapon');
  return { id, name: template.name, slot: normalizeFormation(state.formation)[id], progress, action, gear,
    healer: action === 'heal' && !poison && art!=='spring',
    regen: regen && !poison, torrent: art === 'torrent',
    arrow: weapon?.ruleId === 'return_arrow' ? weapon.arrowVariant : undefined,
    bleed: gear.has('fx_crit_bleed') || action === 'hit' && statuses.some(status => status.statusId === 'bleed'),
    burst: action === 'hit' && gear.has('fx_bleed_burst'),
    block: action === 'hit' && (gear.has('fx_skill_heal_block') || statuses.some(status => status.statusId === 'heal_block')),
    cleanse: effects.some(effect => effect.kind === 'team_cleanse' || effect.kind === 'cleanse_self' ||
      (action === 'heal' || action === 'shield') && effect.kind === 'cleanse') ||
      gear.has('fx_self_cleanse') || action === 'heal' && gear.has('fx_heal_cleanse'),
  };
}
type Member = NonNullable<ReturnType<typeof member>>;

function context(state: PlayerState) {
  return Object.keys(normalizeFormation(state.formation)).flatMap(id => {
    const row = member(state, id);
    return row ? [row] : [];
  });
}
function sameColumn(a: Member, b: Member) {
  return a.slot != null && b.slot != null && colOf(a.slot) === colOf(b.slot);
}

/** 从真实配对生成摘要。构筑和应对手段分开措辞，软条件始终保留在文案中。 */
function activeLinks(party: Member[]) {
  const links: (BuildDirection & { members: string[] })[] = [];
  for (const healer of party.filter(row => row.healer)) {
    const holder = healer.torrent ? undefined : party.find(row => row.arrow === 'mender' && sameColumn(row, healer));
    if (holder || healer.regen) links.push({ id: 'overheal', label: '逆流', ready: true,
      members: holder ? [healer.id, holder.id] : [healer.id],
      text: `${healer.name}${holder ? holder.id === healer.id ? '持渡生' : `与${holder.name}同列` : healer.torrent ? '赋予逆流' : '获人物再生'}，主动溢疗可转灵伤，禁疗目标不计。` });
  }
  for (const holder of party.filter(row => row.arrow === 'shadow')) {
    const ally = party.find(row => row.id !== holder.id && sameColumn(row, holder));
    if (ally) links.push({ id: 'shield_chase', label: '借盾追射', ready: true, members: [holder.id, ally.id],
      text: `${ally.name}破敌盾后，${holder.name}追射；敌人无盾时不触发。` });
  }
  for (const holder of party.filter(row => row.burst)) {
    const source = party.find(row => row.bleed);
    if (source) links.push({ id: 'bleed_burst', label: '流血引爆', ready: true, members: [holder.id, source.id],
      text: `${source.name}可叠流血，${holder.name}技能命中同一目标满两层时引爆。` });
  }
  for (const row of party) {
    if (row.block) links.push({ id: 'anti_heal', label: '禁疗手段', ready: true, members: [row.id],
      text: `${row.name}可施加禁疗，仍须命中目标并满足技能或概率条件。` });
    else if (row.cleanse) links.push({ id: 'anti_heal', label: '净化手段', ready: true, members: [row.id],
      text: `${row.name}可净化友方异常，能否解除封脉取决于技能目标与时机。` });
  }
  return links;
}
function compact(rows: BuildDirection[]) {
  // 装备联动排在单项手段前，避免净化标签挤掉尚待穿戴的渡生线索。
  return rows.filter((row, i) => rows.findIndex(other => other.id === row.id) === i)
    .sort((a, b) => Number(a.id === 'anti_heal') - Number(b.id === 'anti_heal')).slice(0, 2)
    .map(({ id, label, text, ready }) => ({ id, label, text, ready }));
}

/** 当前可接配对，只读、不耗 UID，不用显示名称猜测规则，也不假定战中必定触发。 */
export function partyBuildDirections(state: PlayerState): BuildDirection[] {
  return compact(activeLinks(context(state)));
}

/** 抽卡伙伴尚未上阵、同列不满足或未穿装备时，不标记就位，不搜索或更换阵容。 */
export function buildDirectionsForPartner(state: PlayerState, id: string): BuildDirection[] {
  const candidate = member(state, id);
  if (!candidate) return [];
  const party = context(state);
  const active = activeLinks(party).filter(row => row.members.includes(id));
  const taken = wornItemIds(state);
  const mender = state.inventory.some(item => item.slot === 'weapon' && item.ruleId === 'return_arrow' &&
    item.arrowVariant === 'mender' && !taken.has(item.id) && canWearEquipment(item, candidate.progress.breakthroughTier));
  const directions: BuildDirection[] = [...active];
  if (candidate.healer && !directions.some(row => row.id === 'overheal')) {
    const equipped = candidate.arrow === 'mender' ? candidate : party.find(row => row.arrow === 'mender');
    if (equipped || mender || candidate.regen) directions.push({ id: 'overheal', label: '逆流', ready: false,
      text: candidate.torrent ? `${candidate.name}已赋予逆流，上阵后主动溢疗可转伤。`
        : equipped ? equipped.id === id ? `${candidate.name}已持渡生，需上阵后主动溢疗才可转伤。`
        : `${candidate.name}需上阵并与${equipped.name}同列，溢疗才可转伤。`
        : mender ? '行囊已有渡生，可给治疗者穿戴。主动溢疗可转伤，禁疗目标不计。'
        : `${candidate.name}需上阵，人物再生可将主动溢疗转成灵伤。` });
  }
  const shadow = candidate.arrow === 'shadow' ? candidate : party.find(row => row.arrow === 'shadow' && row.id !== id);
  if (shadow && !directions.some(row => row.id === 'shield_chase')) directions.push({
    id: 'shield_chase', label: '借盾追射', ready: false,
    text: shadow.id === id ? `${candidate.name}已持千影，需与另一名伙伴同列；伙伴破敌盾后才能接追射。`
      : `${candidate.name}需上阵并与${shadow.name}同列；破敌盾后才能接追射。` });
  const source = party.find(row => row.bleed);
  const burst = party.find(row => row.burst);
  if ((candidate.bleed && burst || candidate.burst && source) && !directions.some(row => row.id === 'bleed_burst')) {
    directions.push({ id: 'bleed_burst', label: '流血引爆', ready: false,
      text: `${candidate.name}上阵后可接${candidate.bleed ? burst!.name : source!.name}；须叠两层流血并命中同一目标。` });
  }
  if (!directions.some(row => row.id === 'anti_heal') && (candidate.block || candidate.cleanse)) {
    directions.push({ id: 'anti_heal', label: candidate.block ? '禁疗手段' : '净化手段', ready: false,
      text: candidate.block ? `${candidate.name}上阵可提供禁疗，仍需满足命中与技能条件。`
        : `${candidate.name}上阵可净化友方异常，目标与时机取决于技能。` });
  }
  return compact(directions);
}
