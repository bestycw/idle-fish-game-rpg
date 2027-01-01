import type { BattleState, PlayerState, UnitRuntime } from '../shared/types.js';
import { adjacentSlots } from '../formation/grid.js';
import { formatStat } from '../shared/statScale.js';
import { previewPartyForTraits } from '../formation/formation.js';
import { isLinkedArt, type LinkedArt } from './shadows.js';
import { ARTS, assignedArts, canPracticePoisonMedicine, legacyArt, normalizeArts, setArt, validDisciple, knowsArt, knowsBase, twists } from './shadows.js';
export { canPracticePoisonMedicine } from './shadows.js';

export const TWIN = { source: 'gear_break_wall', pursuitPercent: 100, shieldPercent: 8, assistPercent: 60 } as const;
export const VARIANTS = {
  regen: { source: 'gear_raider_trail', name: '再生', enemy: '再生古木', clue: '林中断枝一夜抽芽。',
    person: '首次受伤后生命不高于一半，恢复 18% 生命上限', chest: '穿戴者首次受伤，恢复 10% 生命上限' },
  chain: { source: 'gear_arrow_lane', name: '连锁', enemy: '连锁雷兽', clue: '一箭落地，两处雷响。',
    person: '普攻扣血后向另一名敌人传导 70% 伤害', chest: '穿戴者技能扣血后向另一名敌人传导 50% 伤害' },
} as const;
export type Variant = keyof typeof VARIANTS;
export const variantIds = Object.keys(VARIANTS) as Variant[];
export function knowsTwin(player: PlayerState) {
  return !!player.twin && player.twin.hasTwin !== false;
}
export function hasTrait(player: PlayerState) {
  return knowsTwin(player) || !!player.twin?.learned?.length;
}
export const POISON_MEDIC = { duration: 2, percent: 2.5 } as const;
export type TwinBinding = { kind: 'person' | 'chest'; id: string; trait?: Variant; poisonMedic?: true };
export type TwinBattle = { kind: 'discover'; enemyUid: string } |
  ({artKey?:LinkedArt} & ({ kind: 'person'; actorUid: string; amount?: number; targetUid?: string; trait?: Variant;
    assistUid?: string; folded?: true; poisonMedic?: true } |
   { kind: 'chest'; actorUid: string; amount?: number; targetUid?: string; trait?: Variant;
    folded?: true; guardUsed?: true; guardBleed?: 'ready' | 'pending' }));

export function normalizeTwin(player: PlayerState, saved: PlayerState['twin']): PlayerState['twin'] {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return;
  const learned = variantIds.filter(id => Array.isArray(saved.learned) && saved.learned.includes(id));
  const knowledge: NonNullable<PlayerState['twin']> = learned.length ? { learned } : {};
  const fields=learned.filter(k=>Array.isArray(saved.fields) && saved.fields.includes(k));
  if (fields.length) knowledge.fields=fields;
  if (typeof saved.hasTwin === 'boolean') knowledge.hasTwin = saved.hasTwin;
  if (saved.foldStone === 'active' || saved.foldStone === 'stored') knowledge.foldStone = saved.hasTwin === false ? 'stored' : saved.foldStone;
  if (saved.mirrorPreferred === true && saved.hasTwin !== false) knowledge.mirrorPreferred = true;
  if (saved.medicSeen === true || saved.binding?.poisonMedic === true) knowledge.medicSeen = true;
  if (saved.mirrorLosses && Number.isSafeInteger(saved.mirrorLosses) && saved.mirrorLosses > 0) {
    knowledge.mirrorLosses = saved.mirrorLosses >>> 0;
  }
  const current = {...player,twin:knowledge};
  const unlocked = twists.filter(k=>Array.isArray(saved.twists) && saved.twists.includes(k) && knowsBase(current,ARTS[k].trait));
  if (unlocked.length) knowledge.twists=unlocked;
  if (validDisciple(saved.disciple) && saved.disciple.skills.every(s=>knowsArt(current,s))) {
    const d = saved.disciple;
    knowledge.disciple = d.observed && !knowsArt(current,d.observed) ? {skills:d.skills,wins:d.wins} : d;
  }
  const old = saved.binding && legacyArt(saved.binding);
  const arts = normalizeArts(current,[...(old ? [old] : []), ...(Array.isArray(saved.arts) ? saved.arts : [])]);
  if (arts.length) knowledge.arts=arts;
  if (arts.some(a=>a.key==='poison')) knowledge.medicSeen = true;
  return knowledge;
}

/** 将统一赋予表投影到追击、护邻等老战斗钩子，不另存一份配置。 */
export function classicBindings(player: PlayerState): TwinBinding[] {
  return assignedArts(player).flatMap(({key,id}): TwinBinding[] => {
    const { slot, trait } = ARTS[key];
    if (slot === 'weapon' || !isLinkedArt(key)) return [];
    return [{kind:slot,id,...(trait !== 'twin' && {trait}),...(key === 'poison' && {poisonMedic:true})}];
  });
}

export function twinHolder(player: PlayerState, binding: TwinBinding) {
  return Object.keys(player.formation).find(id => binding.kind === 'person' ? id === binding.id
    : player.characterEquip?.[id]?.chest === binding.id);
}

export function bindTwin(player: PlayerState, binding?: TwinBinding): PlayerState {
  if (binding) {
    const art = legacyArt(binding);
    return art ? setArt(player,art.id,art.key) : player;
  }
  const list = classicBindings(player);
  return list.length === 1 ? setArt(player,list[0]!.id) : player;
}

/** 只在玩家可以立即选择时提示。忽略提示不替换当前配置。 */
export function medicDiscovery(player: PlayerState) {
  if (!player.twin?.learned?.includes('regen') || player.twin.medicSeen || assignedArts(player).some(a=>a.key==='poison') ||
      player.battleSession?.phase === 'running' || player.battleSession?.repeatRemaining) return [];
  return previewPartyForTraits(player).filter(canPracticePoisonMedicine);
}

export function keepCurrentTrait(player: PlayerState): PlayerState {
  if (!player.twin || !medicDiscovery(player).length) return player;
  return { ...player, twin: { ...player.twin, medicSeen: true } };
}

export function toggleFoldStone(player: PlayerState): PlayerState {
  const twin = player.twin;
  if (!knowsTwin(player) || !twin?.foldStone || player.battleSession?.phase === 'running' || player.battleSession?.repeatRemaining) return player;
  return { ...player, twin: { ...twin, foldStone: twin.foldStone === 'active' ? 'stored' : 'active' } };
}

/** 折阵仅改变双生选位；不修改通用邻接、敌方寻敌或装备羁绊。 */
export function twinSlots(actor: UnitRuntime, folded: boolean): number[] {
  if (!folded) return adjacentSlots(actor.slot);
  return actor.slot <= 3 ? [actor.slot + 6] : actor.slot >= 7 ? [actor.slot - 6] : [];
}

export function twinNeighbor(units: UnitRuntime[], actor: UnitRuntime, folded = false) {
  const slots = twinSlots(actor, folded);
  return units.filter(u => slots.includes(u.slot) && !u.dead && u.hp > 0)
    .sort((a, b) => a.maxHp - b.maxHp || a.slot - b.slot)[0];
}

export function twinAssist(units: UnitRuntime[], actor: UnitRuntime, folded: boolean) {
  const slots = twinSlots(actor, folded);
  return units.filter(u => slots.includes(u.slot) && !u.dead && u.hp > 0 && u.skill.tags.includes('pierce'))
    .sort((a, b) => b.atk - a.atk || a.slot - b.slot)[0];
}

export function twinShield(ally: UnitRuntime, holder?: UnitRuntime) {
  const guard = holder?.skill.tags.includes('guard');
  return Math.floor(ally.maxHp * TWIN.shieldPercent * (guard ? 2 : 1) / 100);
}

/** 用实战配对规则解释折阵的取舍。只有实际对象变化时才给出快捷操作。 */
export function foldChange(player: PlayerState) {
  if (!player.twin?.foldStone) return;
  const bindings = classicBindings(player).filter(b=>!b.trait && twinHolder(player,b));
  if (bindings.length !== 1) return;
  const binding = bindings[0]!;
  const party = previewPartyForTraits(player);
  const holder = twinHolder(player, binding);
  const actor = party.find(unit => unit.templateId === holder);
  if (!actor) return;
  const match = binding.kind === 'person' ? twinAssist : twinNeighbor;
  const active = player.twin.foldStone === 'active';
  const before = match(party, actor, active);
  const after = match(party, actor, !active);
  if (before === after || !after) return;
  const role = binding.kind === 'person' ? '合击' : '保护';
  return { active, text: `${actor.name} · ${role}对象 ${before?.name ?? '无'} → ${after.name}` };
}

/** 自身赋予与野生异种独立，战后新领悟不追溯触发。 */
export function prepareTwin(player: PlayerState, battle: BattleState) {
  const arts = assignedArts(player);
  const links: ActiveTwin[] = [];
  // 同一目标有多个守护者时按格号接力；同一人先判半血再生，再判胸甲。
  for (const actor of [...battle.player.units].sort((a,b)=>a.slot-b.slot)) {
    for (const id of [actor.templateId,player.characterEquip?.[actor.templateId]?.chest]) {
      const art = arts.find(a=>a.id===id);
      if (art && isLinkedArt(art.key)) links.push(prepareLinkedArt(player,battle,actor,art.key));
    }
  }
  if (links.length === 1) battle.twin = links[0];
  else if (links.length) battle.twins = links;
}

export type ActiveTwin = Exclude<TwinBattle,{kind:'discover'}>;
export function battleLinks(battle:BattleState): ActiveTwin[] {
  return battle.twins ?? (battle.twin && battle.twin.kind !== 'discover' ? [battle.twin] : []);
}

function prepareLinkedArt(player:PlayerState, battle:BattleState, actor:UnitRuntime, artKey:LinkedArt): ActiveTwin {
  if (artKey==='poison') {
    if (canPracticePoisonMedicine(actor)) {
      battle.log.push(`${actor.name}转为毒医，首次有效治疗后施毒，暂停自身再生。`);
      return { artKey, kind: 'person', trait: 'regen', actorUid: actor.uid, poisonMedic: true };
    }
    battle.log.push(`${actor.name}未满足毒医条件，本场使用普通再生。`);
    artKey='regen';
  }
  const {slot,trait} = ARTS[artKey];
  const twin: ActiveTwin = {artKey, kind:slot,actorUid:actor.uid,...(trait!=='twin' && {trait})};
  if (trait!=='twin') return twin;
  const folded = player.twin?.foldStone === 'active';
  if (folded) twin.folded = true;
  if (slot === 'person') {
    const helper = twinAssist(battle.player.units, actor, folded);
    return helper ? { ...twin, kind: 'person', assistUid: helper.uid } : twin;
  }
  const ally = twinNeighbor(battle.player.units, actor, folded);
  if (!ally) return twin;
  const amount = twinShield(ally, actor);
  ally.shield += amount;
  battle.events.push({ turn: battle.turn, code: 'shield_gain', payload: {
    actor: actor.name, actorUid: actor.uid, target: ally.name, targetUid: ally.uid, amount, source: 'twin' } });
  battle.log.push(`${actor.name}【双生】为${ally.name}施加 ${formatStat(amount)} 护盾。`);
  return { ...twin, kind: 'chest', amount, targetUid: ally.uid, guardBleed: 'ready' };
}

export function twinReport(battle: BattleState) {
  const priority = (link: ActiveTwin) => link.kind==='chest' && link.guardUsed ? Infinity :
    link.kind==='person' && link.poisonMedic && link.targetUid ? 1 : link.amount ?? 0;
  const links = [...battleLinks(battle)].sort((a,b)=>priority(b)-priority(a));
  const reports = battle.events.filter(e=>typeof e.payload.artReport==='string');
  return [...reports.filter(e=>e.code!=='effect_miss').map(e=>e.payload.artReport),
    ...links.map(link=>linkReport(battle,link)), ...reports.filter(e=>e.code==='effect_miss').map(e=>e.payload.artReport)]
    .filter(Boolean).join('\n') || undefined;
}

function linkReport(battle: BattleState, twin: ActiveTwin) {
  const actor = battle.player.units.find(u => u.uid === twin.actorUid);
  if (!actor) return;
  if (twin.kind === 'person' && twin.poisonMedic) {
    if (!twin.targetUid) return `${actor.name} · 毒医未施毒，需技能实际回血`;
    const target = battle.enemy.units.find(u => u.uid === twin.targetUid);
    const damage = battle.events.filter(e => e.payload.source === 'medic_poison' && e.payload.actorUid === actor.uid)
      .reduce((sum, e) => sum + Number(e.payload.amount), 0);
    return `${actor.name} · 毒医对${target?.name ?? '敌人'}施毒，实际扣血 ${formatStat(damage)}`;
  }
  const label = actor.name + (twin.kind === 'chest' ? '胸甲' : '');
  if (twin.trait === 'regen') return twin.amount ? `${label}再生，恢复 ${formatStat(twin.amount)} 生命` : `${label}未触发再生`;
  if (twin.trait === 'chain') {
    const hit = battle.events.find(e => e.payload.source === 'chain' && e.payload.actorUid === actor.uid &&
      (!e.payload.artSlot || e.payload.artSlot === twin.kind));
    return hit ? `${label}连锁，传导伤害 ${formatStat(Number(hit.payload.amount ?? 0))}（含破盾 ${formatStat(Number(hit.payload.absorbed ?? 0))}）` : `${label}未触发连锁`;
  }
  const prefix = twin.folded ? '折阵 · ' : '';
  if (twin.kind === 'person') {
    const assist = battle.events.find(e => e.payload.source === 'twin_assist' && e.payload.owner === actor.name)?.payload;
    const report = twin.amount ? `${actor.name}追击，额外扣血 ${formatStat(twin.amount)}` : `${actor.name}未能普攻击伤仍存活的敌人`;
    return prefix + report + (assist ? ` · ${assist.actor}合击 ${formatStat(Number(assist.amount ?? 0))}` : '');
  }
  const ally = battle.player.units.find(u => u.uid === twin.targetUid);
  const guard = twin.guardUsed ? ` · 替${ally?.name ?? '队友'}挡下致命一击` : '';
  const stoppedBleed = twin.guardUsed && battle.events.some(e => e.payload.source === 'twin_stop_bleed' && e.payload.actorUid === twin.targetUid) ? ' · 压住一次流血' : '';
  return prefix + (ally ? `${actor.name}为${ally.name}施加 ${formatStat(twin.amount ?? 0)} 护盾${guard}${stoppedBleed}` :
    twin.folded ? '同列前后排未配对，未加盾' : `${actor.name}上下左右没有队友，未加盾`);
}
