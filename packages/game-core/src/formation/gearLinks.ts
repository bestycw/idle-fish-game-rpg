import { getProgress, skillWithGrowth } from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import { skillAction } from '../combat/skillAction.js';
import { equipItem } from '../equipment/equipment.js';
import { loadoutT3Ids } from '../equipment/loadout.js';
import { listEquipmentSkillModifiers } from '../equipment/morphs.js';
import { getT3Def } from '../equipment/catalog/t3.js';
import type { GridSlot, PlayerState } from '../shared/types.js';
import { adjacentSlots, ALL_SLOTS, colOf, rowOf } from './grid.js';
import { normalizeFormation } from './formation.js';
import { classicBindings, VARIANTS } from '../traits/twin.js';
import { artOn } from '../traits/shadows.js';

const links = ['fx_shield_link', 'fx_front_guard', 'fx_qi_share', 'fx_bleed_burst', 'fx_cleanse_qi', 'fx_heal_cleanse'];

/** 不创建战斗单位，不消耗 UID 或随机数。条件变招只代表可能具备该手段。 */
function members(state: PlayerState) {
  return Object.entries(normalizeFormation(state.formation)).flatMap(([id, slot]) => {
    const template = getTemplate(id);
    if (!slot || !template) return [];
    const skill = skillWithGrowth(template, getProgress(state, id), { extraModifiers: listEquipmentSkillModifiers(state, id) });
    const action = skillAction(skill);
    const modes = skill.softModes ?? [];
    const effects = new Set([...(skill.effects ?? []), ...modes.flatMap(mode => mode.then.effectPatches ?? [])].map(e => e.kind));
    const statuses = [...skill.applyStatus, ...modes.flatMap(mode => mode.then.statusPatches ?? [])];
    const gear = new Set(loadoutT3Ids(state, id));
    return [{ id, slot, name: template.name, gear, action,
      teamShield: effects.has('team_shield'),
      selfShield: action === 'shield' || effects.has('self_shield') || gear.has('fx_start_shield') || gear.has('fx_hit_shield'),
      bleed: gear.has('fx_crit_bleed') || (action === 'hit' && statuses.some(s => s.statusId === 'bleed')),
      cleanse: effects.has('team_cleanse') || effects.has('cleanse_self') || gear.has('fx_self_cleanse')
        || (action === 'heal' && (effects.has('cleanse') || gear.has('fx_heal_cleanse')))
        || (action === 'shield' && effects.has('cleanse')),
    }];
  });
}

type Party = ReturnType<typeof members>;
/** 借影会填满所有空位，只有同列仍有空位才有可被打散的影子。 */
function arrowLink(state: PlayerState, party: Party, owner: Party[number], shadowsEnabled=true) {
  const weaponId = state.characterEquip?.[owner.id]?.weapon;
  const item = weaponId && state.inventory.find(i=>i.id===weaponId);
  if (!item || item.ruleId!=='return_arrow') return;
  const slots = ALL_SLOTS.filter(s=>s!==owner.slot && colOf(s)===colOf(owner.slot));
  const mates = party.filter(m=>slots.includes(m.slot));
  const names = mates.map(m=>m.name).join('、');
  const line = (title:string, text:string, ready=true) =>
    ({owner:owner.id, effect:'return_arrow', title, text, ready, slots});
  if (item.arrowVariant === 'mender') {
    const healer = [owner, ...mates].find(m => m.action === 'heal' && artOn(state,m.id)!=='spring' &&
      !(artOn(state,m.id)==='poison' && m.gear.has('fx_heal_cleanse')));
    if (healer) return { owner: owner.id, effect: 'overheal_flow', title: '逆流', ready: true,
      slots: healer.id === owner.id ? [] : [healer.slot],
      text: `${healer.name}主动治疗后的溢疗可转为灵伤，每回合一次。` };
  }
  if (shadowsEnabled && item.arrowVariant==='requiem' && party.some(m=>state.twin?.arts?.some(a=>(a.key==='borrow' || a.key==='lastShot') && a.id===m.id))) {
    const empty = slots.filter(s=>!mates.some(m=>m.slot===s));
    if (empty.length) return line('葬影',`${empty.join('、')}号影被打散，${owner.name}反击。`);
  }
  if (!mates.length) return line(item.arrowVariant==='shadow'?'借盾':'应弦',
    `把队友放到${slots.join('或')}号，与${owner.name}同列。`,false);
  if (item.arrowVariant==='shadow') return line('借盾',`${names}破敌盾，${owner.name}追射。`);
  if (item.arrowVariant==='requiem') return line('殉爆',`${names}被击倒，${owner.name}反击。`);
  return line('应弦',`${names}盾破，${owner.name}回射。`);
}

function describe(party: Party, owner: Party[number], effect: string, alternative?: string) {
  const { name, slot } = owner;
  const line = (text: string, ready = false, slots: GridSlot[] = []) => ({
    owner: owner.id, effect, title: getT3Def(effect)!.name, text, ready, slots,
  });
  if (effect === 'fx_bleed_burst') {
    if (owner.action !== 'hit') return line(`${name}的技能不攻击敌人，换给输出伙伴。`);
    const source = party.find(m => m !== owner && m.bleed) ?? (owner.bleed ? owner : null);
    if (!source) return line('缺流血来源，可配流血技能或暴击附流血的队友。');
    return line(`${source.name}可叠流血；${name}用技能打中同一目标，满两层可引爆。`, true);
  }
  if (effect === 'fx_cleanse_qi') {
    if (owner.cleanse) return line(`${name}净化成功，可为被净化者回最多 4 气。`, true);
    return line(`${name}不能净化，${alternative ? `可试给${alternative}` : '需要净化技能或自净器纹'}。`);
  }
  if (effect === 'fx_heal_cleanse') {
    if (owner.action === 'heal') return line(`${name}治疗时有 25% 概率清除一个负面状态。`, true);
    return line(`${name}没有治疗技能，${alternative ? `可试给${alternative}` : '换给治疗伙伴'}。`);
  }
  const near = adjacentSlots(slot);
  if (effect === 'fx_front_guard' && rowOf(slot) !== 'front') return line(`${name}须站前排，才能保护正后方的中排队友。`);
  const slots = effect === 'fx_front_guard' ? near.filter(s => rowOf(s) === 'mid') : near;
  const neighbors = party.filter(m => slots.includes(m.slot));
  const targets = neighbors.map(m => m.name).join('、');
  const move = `把队友放到${slots.join('、')}号位${slots.length > 1 ? '之一' : ''}`;
  if (effect === 'fx_front_guard') return targets ? line(`${name}可替${targets}分担 10% 伤害。`, true, slots)
    : line(`${move}，${name}才能分担伤害。`, false, slots);
  if (effect === 'fx_qi_share') return targets ? line(`${name}放技能后，25% 概率给${targets}${neighbors.length > 1 ? '中的一人' : ''}回最多 4 气。`, true, slots)
    : line(`${name}身旁无人，${move}才能接气。`, false, slots);
  const source = owner.selfShield ? owner : party.find(m => m.teamShield);
  if (!source) return line(`${name}缺起始护盾，可配先手结界或全队护盾技能。`);
  const shield = source === owner ? `${name}可自带盾` : `${source.name}可给${name}套盾`;
  return targets ? line(`${shield}，盾破且存活时给${targets}补盾。`, true, slots)
    : line(`${shield}，${move}才能接盾。`, false, slots);
}

/** 只在玩家检视某一件时试穿，使用完整的队友装备和换装后的套装效果。 */
export function gearLinkPreview(state: PlayerState, id: string, itemId: string) {
  const item = state.inventory.find(i => i.id === itemId);
  if (!item || !state.formation[id] || !getProgress(state, id).owned) return null;
  const next = equipItem(state, itemId, id);
  if (next === state) return null;
  const party = members(next);
  const owner = party.find(m => m.id === id);
  if (!owner) return null;
  if (item.ruleId==='return_arrow') return arrowLink(next,party,owner) ?? null;
  const binding = classicBindings(state).find(b=>b.kind==='chest' && b.id===state.characterEquip?.[id]?.chest);
  if (binding?.kind === 'chest' && item.slot === 'chest' &&
      state.characterEquip?.[id]?.chest === binding.id &&
      next.characterEquip?.[id]?.chest !== binding.id) {
    const name = binding.trait ? VARIANTS[binding.trait].name : '护邻';
    return {
      owner: id, effect: binding.trait ?? 'twin_guard', title: binding.trait ? name : '双生护邻', ready: false, slots: [],
      text: `换下绑定胸甲后，${owner.name}的${name}将暂停。可在布阵里重新绑定。`,
    };
  }
  if (state.twin?.learned?.includes('regen') && owner.action === 'heal') {
    const wasReady = loadoutT3Ids(state, id).includes('fx_heal_cleanse');
    const ready = owner.gear.has('fx_heal_cleanse');
    const chosen = artOn(state,id)==='poison';
    if (wasReady !== ready && (chosen || ready)) {
      return { owner: id, effect: 'poison_medic', title: '毒医', ready, slots: [],
        text: !ready ? `${owner.name}失去净疗，恢复普通再生。重新装备净疗可恢复毒医。`
          : `${owner.name}获得净疗，${chosen ? '自动恢复毒医' : '可在布阵的再生中切换毒医'}。` };
    }
  }
  const direct = item.effectAffixId;
  if (direct && links.includes(direct)) {
    const line = describe(party, owner, direct);
    // 候补也要真试穿：清流可能正好替换掉对方唯一的净疗，或拆掉济世四件套。
    if (!line.ready && (direct === 'fx_cleanse_qi' || direct === 'fx_heal_cleanse')) {
      for (const other of party) {
        if (other.id === id || !getProgress(state, other.id).owned) continue;
        const swapped = equipItem(state, itemId, other.id);
        if (swapped === state) continue;
        const alternative = members(swapped).find(m => m.id === other.id);
        if (alternative && (direct === 'fx_cleanse_qi' ? alternative.cleanse : alternative.action === 'heal')) {
          return describe(party, owner, direct, other.name);
        }
      }
    }
    return line;
  }
  const before = members(state);
  for (const m of party) {
    const previous = before.find(p => p.id === m.id)!;
    for (const effect of links) {
      if (!m.gear.has(effect)) continue;
      const after = describe(party, m, effect);
      if (!previous.gear.has(effect) || after.ready !== describe(before, previous, effect).ready) return after;
    }
  }
  return null;
}

export function formationGearLink(state: PlayerState, selectedId: string | null = null, shadowsEnabled=true) {
  const party = members(state);
  const candidates = party.flatMap(m => {
    const arrow = arrowLink(state,party,m,shadowsEnabled);
    const other = links.filter(effect => effect !== 'fx_heal_cleanse' && m.gear.has(effect))
      .map(effect => describe(party, m, effect));
    return arrow ? [arrow, ...other] : other;
  });
  const selected = party.find(m => m.id === selectedId);
  const reverse = selected?.action === 'heal'
    ? candidates.find(c => c.effect === 'overheal_flow' && c.ready && c.slots.includes(selected.slot))
    : undefined;
  return candidates.find(c => c.owner === selectedId) ?? reverse ?? candidates.find(c => c.slots.length && !c.ready)
    ?? candidates[0] ?? null;
}

/** 只预选会新获得净疗的上阵治疗者。仍需玩家点击穿戴，不动当前阵容。 */
export function medicWearerHint(player: PlayerState, item: PlayerState['inventory'][number]) {
  if (!player.twin?.learned?.includes('regen') ||
      (item.effectAffixId !== 'fx_heal_cleanse' && item.setId !== 'set_jishi')) return;
  return Object.keys(player.formation).find(id => {
    const link = gearLinkPreview(player, id, item.id);
    return link?.effect === 'poison_medic' && link.ready;
  });
}
