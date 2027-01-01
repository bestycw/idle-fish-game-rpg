import type { BattleState, PlayerState, UnitRuntime, GridSlot, Equipment } from '../shared/types.js';
import { ALL_SLOTS, ALLY_BATTLE_ROWS, colOf, rowRank } from '../formation/grid.js';
import { consecutiveBreaks, fallenVolley, grantFlag, protectAdjacent, retaliate, returnShield, shadowBacklash,
  shadowShield, type AbilityHooks, type Strike, type Retaliation } from './abilityHooks.js';
import { createRng } from '../shared/rng.js';
import { previewPartyForTraits } from '../formation/formation.js';
import type { ActiveTwin, TwinBinding } from './twin.js';
import { skillAction } from '../combat/skillAction.js';
import { convertOverflow, finishRelay, hpWasLost, onceWhileReady, qiPerJump, recoverOnce, relayOnce, shareHealing, shareRecovery, shieldWasLost,
  spreadDamage, delayedRecovery, waitForHeal } from './combatRules.js';
import { findUnitResonances } from './daoResonances.js';
import { applyNatalArtifactOnStart } from '../equipment/natalArtifact.js';
import { daoFoundationSummary, normalizeDaoOpen } from '../chapter/daoOpen.js';
import { applyExpeditionBlessingsOnStart } from '../expedition/blessings.js';
import { formatStat } from '../shared/statScale.js';

/** 隐秘⑥：华夏名宿未标注宿命暗线（同队挂载特定历史宿命双法相时自动唤醒！） */
export interface HiddenAspectDuoDef {
  id: string;
  pair: readonly [string, string];
  title: string;
  verse: string;
  effectKind: 'qi_burst' | 'shield_flame' | 'crit_pierce' | 'lifesteal_mend';
}

export const HIDDEN_ASPECT_DUOS: readonly HiddenAspectDuoDef[] = [
  {
    id: 'duo_zhuolu',
    pair: ['aspect_huangdi', 'aspect_chiyou'],
    title: '涿鹿争锋',
    verse: '「轩辕起玄风，兵主裂云霓——上古宿敌同阵，杀意化盾破甲！」',
    effectKind: 'crit_pierce',
  },
  {
    id: 'duo_buzhou',
    pair: ['aspect_zhurongshi', 'aspect_gonggong'],
    title: '水火不周',
    verse: '「怒触不周山，赤火映玄溟——水火相激，全队开局护盾与暴伤暴涨！」',
    effectKind: 'shield_flame',
  },
  {
    id: 'duo_baxian',
    pair: ['aspect_lvdongbin', 'aspect_tieguaili'],
    title: '八仙渡海',
    verse: '「剑啸蓬莱客，葫芦济世心——八仙同游，全队开局先手灵气大涨！」',
    effectKind: 'qi_burst',
  },
  {
    id: 'duo_qinglian',
    pair: ['aspect_libai', 'aspect_yuenv'],
    title: '青莲越剑',
    verse: '「十步杀一人，白猿授神剑——诗剑双绝，暴击穿透惊动九霄！」',
    effectKind: 'crit_pierce',
  },
  {
    id: 'duo_hanchu',
    pair: ['aspect_hanxin', 'aspect_zhangliang'],
    title: '汉初双璧',
    verse: '「运筹帷幄中，多多益善兵——国士无双，全队速度灵气先拔头筹！」',
    effectKind: 'qi_burst',
  },
  {
    id: 'duo_guicai',
    pair: ['aspect_caocao', 'aspect_guojia'],
    title: '鬼才奉孝',
    verse: '「天生郭奉孝，豪杰冠群英——遗计定乾坤，全队终伤与回气飙升！」',
    effectKind: 'qi_burst',
  },
  {
    id: 'duo_cike',
    pair: ['aspect_jingke', 'aspect_nieyinniang'],
    title: '图穷匕见',
    verse: '「风萧易水寒，匣底藏双刃——暗影刺客并肩，暴伤吸血破血封喉！」',
    effectKind: 'lifesteal_mend',
  },
  {
    id: 'duo_sanhuang',
    pair: ['aspect_fuxi', 'aspect_shennong'],
    title: '三皇济世',
    verse: '「八卦演天机，百草活苍生——三皇同佑，开战厚盾回生生生不息！」',
    effectKind: 'lifesteal_mend',
  },
] as const;

export function detectActiveHiddenAspectDuos(p: PlayerState, units: readonly UnitRuntime[]): HiddenAspectDuoDef[] {
  const mountedIds = new Set<string>();
  const mountedMap = p.soulAspects?.mounted ?? {};
  for (const u of units) {
    if (u.shadeOf) continue;
    const aid = u.soulAspect?.id ?? mountedMap[u.templateId];
    if (aid) mountedIds.add(aid);
  }
  return HIDDEN_ASPECT_DUOS.filter((d) => mountedIds.has(d.pair[0]) && mountedIds.has(d.pair[1]));
}

type Ability = {name:string; hint:string; hooks?:AbilityHooks};
type ArtDefinition = Ability & {
  slot:'person'|'weapon'|'chest'; trait:'twin'|'regen'|'chain';
  summons?:boolean; twist?:boolean; linked?:true;
  teach?:{order:number; trigger:string; unlock:string; title:string; training?:'own'|'any'; fullRanks?:boolean; threat?:string};
};
export const ARTS = {
  lastShot: { trait: 'twin', slot: 'person', name: '殉影', hint: '借影跟攻降至 15%，分身被击杀时以本体 60% 攻击反击凶手。',
    summons:true, twist:true, hooks:{copyDamage:.15,onShadowKill:retaliate('lastShot','殉影',60,true)},
    teach:{order:3,trigger:'殉影分身被击杀反击',unlock:'再度领悟双生，有机会习得殉影。',title:'送葬侯',training:'own',threat:'破影遭反击，集火本体逼替死。'} },
  torrent: { trait: 'regen', slot: 'person', name: '逆流', hint: '放弃半血自救，主动溢疗全额转灵伤，上限为攻击的 150%。',twist:true,
    hooks:{bind:grantFlag('torrent'),onOverflow:convertOverflow('spirit',1,1.5,'overheal_flow','逆流')} },
  circuit: { trait: 'chain', slot: 'person', name: '回路', hint: '首次直击扣血，沿邻格跳伤 40%、20%，每跳回气 10，末跳结算。',twist:true,
    hooks:{bind:grantFlag('circuit','spark'),onDirectHit:onceWhileReady('spark',spreadDamage({
      source:'spark',name:'回路',base:c=>c.loss,range:'adjacent',rates:[.4,.2],after:qiPerJump(10,'circuit','回路')}),hpWasLost)} },
  spring: { trait: 'regen', slot: 'person', name: '回春', hint: '主动溢疗的 60% 转为自身护盾，最多等于攻击力，替代逆流。',
    hooks:{bind:grantFlag('spring'),onOverflow:convertOverflow('shield',.6,1,'spring','回春')} },
  returnSoul: { trait: 'regen', slot: 'chest', name: '返魂', hint: '首次倒下后，队友施放治疗可使你以 35% 生命复起。',
    hooks:{bind:grantFlag('returnSoul'),...waitForHeal('returnSoul','返魂',.35)} },
  spark: { trait: 'chain', slot: 'person', name: '引雷', hint: '首次直击扣血，沿邻格最多跳两次，依次造成 60%、30% 伤害。',
    hooks:{bind:grantFlag('spark'),onDirectHit:onceWhileReady('spark',spreadDamage({
      source:'spark',name:'引雷',base:c=>c.loss,range:'adjacent',rates:[.6,.3]}),hpWasLost)} },
  conduct: { trait: 'chain', slot: 'weapon', name: '引线', hint: '首次击破敌盾，将本击削盾量的 70% 传给相邻一敌。',
    hooks:{bind:grantFlag('conduct'),onShieldBreak:onceWhileReady('conduct',spreadDamage({
      source:'conduct',name:'引线',base:c=>c.absorbed,range:'adjacent',rates:[.7]}),shieldWasLost)} },
  flow: { trait: 'chain', slot: 'chest', name: '导流', hint: '受到主动治疗，额外为同排血量比例最低的队友恢复实疗量的 35%。',
    hooks:{bind:grantFlag('flow'),onHealReceived:shareHealing(.35,'flow','导流')} },
  borrow: { trait: 'twin', slot: 'person', name: '借影', hint: '空位化影，随本体打出四分之一伤害或治疗。',summons:true,
    teach:{order:1,trigger:'借影召出分身',unlock:'先领悟双生，可继续教招。',title:'千面侯',fullRanks:true} },
  raise: { trait: 'regen', slot: 'weapon', name: '还阳', hint: '击杀时召回最近消散的己方影，每战一次。',
    hooks:{bind:u=>{u.shadowRaise=true;},onKill:({owner,recall})=>{if(owner.shadowRaise && recall()) owner.shadowRaise=false;}},
    teach:{order:2,trigger:'还阳击杀召回分身',unlock:'先领悟再生，可继续教招。',title:'还魂侯',training:'any',threat:'击杀可复影。'} },
  reflect: { trait: 'twin', slot: 'weapon', name: '倒影', hint: '首次直接伤害或治疗技能从对称格再打一次。',hooks:{bind:u=>{u.reflection=true;}} },
  guard: { trait: 'twin', slot: 'chest', name: '替身', hint: '每次濒死消耗一道己方影，保留一点生命。',hooks:{bind:u=>{u.shadowGuard=true;}} },
  pursuit: { linked:true, trait: 'twin', slot: 'person', name: '追击', hint: '首次普攻击伤存活敌人，追加等量伤害。' },
  protect: { linked:true, trait: 'twin', slot: 'chest', name: '护邻', hint: '开场给队友加盾，替挡一次致命伤并压住下一动流血。' },
  regen: { linked:true, trait: 'regen', slot: 'person', name: '再生', hint: '首次受伤至半血回 18% 生命。主动溢疗的 60% 转灵伤，上限为攻击力。',
    hooks:{onLinkedHurt:recoverOnce(.18,.5),onOverflow:convertOverflow('spirit',.6,1,'overheal_flow','逆流',false)} },
  mend: { linked:true, trait: 'regen', slot: 'chest', name: '再生', hint: '穿戴者首次受伤，恢复 10% 生命上限。',hooks:{onLinkedHurt:recoverOnce(.1)} },
  poison: { linked:true, trait: 'regen', slot: 'person', name: '毒医', hint: '首次有效治疗后对血量最高的敌人施毒，持续两动。' },
  chain: { linked:true, trait: 'chain', slot: 'person', name: '连锁', hint: '首次普攻扣血，向另一名敌人传导 70% 伤害。',hooks:{onLinkedDamage:relayOnce(false,.7)} },
  relay: { linked:true, trait: 'chain', slot: 'chest', name: '连锁', hint: '首次技能扣血，向另一名敌人传导 50% 伤害。',hooks:{onLinkedDamage:relayOnce(true,.5)} },
} as const satisfies Record<string,ArtDefinition>;
export type Art = { key: keyof typeof ARTS; id: string };
const artPairs = [
  {id:'sharedRoot', name:'同根', needs:['regen','mend'], hint:'半血自救时，同排血量比例最低的队友等量回血',
    hooks:{onLinkedHurt:shareRecovery}},
  {id:'twinBolt', name:'合雷', needs:['chain','relay'], hint:'两次传导后，追击剩余生命最低的敌人一次，伤害等于攻击力',
    hooks:{onLinkedDamage:finishRelay}},
] as const satisfies readonly {id:string; name:string; needs:readonly Art['key'][]; hint:string; hooks:AbilityHooks}[];

export function artPair(keys: readonly Art['key'][]) {
  return artPairs.find(pair=>pair.needs.every(k=>keys.includes(k)));
}

export function previewArtPair(keys: readonly Art['key'][], unit:UnitRuntime, party:UnitRuntime[]) {
  const pair=artPair(keys);
  if (!pair) return;
  const missing = pair.id==='sharedRoot' && !party.some(u=>u.uid!==unit.uid && !u.shadeOf && rowRank(u.slot)===rowRank(unit.slot))
    ? '需同排队友' : pair.id==='twinBolt' && skillAction(unit.skill)!=='hit' ? '需伤害技能' : undefined;
  return {name:pair.name, hint:missing ?? pair.hint, missing};
}

/** 只在开战时确定组合。在途旧档没有标记，维持原结算。 */
export function pairedHooks(owner:UnitRuntime): AbilityHooks | undefined {
  const id = owner.t3State?.artPair;
  if (!id || owner.shadeOf) return;
  const pair=artPair(owner.traitArts ?? []);
  return pair?.id===id ? pair.hooks : undefined;
}
type KeysWith<K extends string> = { [P in Art['key']]: K extends keyof typeof ARTS[P] ? P : never }[Art['key']];
export type Twist = KeysWith<'twist'>;
export type Lesson = KeysWith<'teach'>;
export type LinkedArt = KeysWith<'linked'>;
export function isLinkedArt(key: Art['key']): key is LinkedArt {
  return definition(key)?.linked === true;
}
const artKeys=Object.keys(ARTS) as Art['key'][];
const definition=(key:Art['key']):ArtDefinition=>ARTS[key];
export const twists=artKeys.filter((k):k is Twist=>!!definition(k).twist);
export const lessonInfo=(key:Lesson):NonNullable<ArtDefinition['teach']>=>ARTS[key].teach;
export const lessons=artKeys.filter((k):k is Lesson=>!!definition(k).teach).sort((a,b)=>lessonInfo(a).order-lessonInfo(b).order);
const isLesson = (value: unknown): value is Lesson => lessons.some(s => s === value);
export type Disciple = { skills: Lesson[]; wins: number; observed?: Lesson };
export const MAX_LESSONS=3;
export function validTraitArts(value:unknown) {
  return value===undefined || Array.isArray(value) && value.length<=MAX_LESSONS &&
    value.every(key=>typeof key==='string' && Object.hasOwn(ARTS,key)) && new Set(value).size===value.length;
}
export function isTwist(key: unknown): key is Twist {
  return twists.some(k => k === key);
}
export function validTwists(value: unknown): value is Twist[] {
  return Array.isArray(value) && value.length <= twists.length && value.every(isTwist) && new Set(value).size === value.length;
}
export function knowsBase(p: PlayerState, trait: typeof ARTS[Art['key']]['trait']) {
  return !!p.twin && (trait === 'twin' ? p.twin.hasTwin !== false : !!p.twin.learned?.includes(trait));
}
export function supportsArt(unit: Pick<UnitRuntime,'skill'|'effectAffixIds'>, key: Art['key']) {
  if (key === 'torrent' || key === 'spring') return skillAction(unit.skill) === 'heal';
  return key !== 'poison' || canPracticePoisonMedicine(unit);
}
export function canPracticePoisonMedicine(unit: Pick<UnitRuntime, 'skill' | 'effectAffixIds'>) {
  return skillAction(unit.skill) === 'heal' && !!unit.effectAffixIds?.includes('fx_heal_cleanse');
}
export const LEGACIES = {
  box: { needs:['borrow'], name: '影匣', hint: '影子自带自身生命上限 25% 的护盾，消散时余盾归还本体。',
    hooks:{onSpawn:shade=>{shade.shield+=Math.max(1,Math.floor(shade.maxHp*.25));},onVanish:returnShield} },
  bone: { needs:['raise'], name: '回魂骨', hint: '首次施放治疗时召回最近消散的己方影。',
    hooks:{onHeal:({owner,recall})=>{if(!owner.t3State?.boneUsed && recall()) grantFlag('boneUsed')(owner);}} },
  soul: { needs:['borrow','raise'], name: '借尸还魂', hint: '相邻队友濒死时，消耗一道己方影替死，保留 30% 生命。',hooks:{guard:protectAdjacent(30,'soul','借尸还魂')} },
  arrow: { needs:['lastShot'], name:'送葬箭', hint:'自身分身被击杀时，向凶手射出攻击力 35% 的遗箭。与殉影合为一箭。',hooks:{onShadowKill:retaliate('arrow','送葬箭',35)} },
  burial: { needs:['borrow','lastShot'], name:'影葬', hint:'自身分身替死时为获救者加盾；每轮首个被敌人击杀的分身为本体加盾。盾量为分身生命上限的 50%。',hooks:shadowShield(50,'burial','影葬') },
  volley: { needs:['borrow','raise','lastShot'], name:'万魂归阵', hint:'回合末，己方本轮被击杀且未复起的分身齐射血量最低的敌方本体。每影造成穿戴者 40% 攻击的伤害，全队不叠加。',hooks:{oncePerTeam:true,onRoundEnd:fallenVolley(40)} },
} as const satisfies Record<string,Ability & {needs:readonly Lesson[]}>;
export type Legacy = keyof typeof LEGACIES;

const breaks = consecutiveBreaks(22,42);
const backlash = shadowBacklash(3);
const formations: {needs:Lesson[]; title:string; effect?:AbilityHooks & {hint:string;preview?:typeof backlash.preview}}[] = [
  {needs:['borrow','raise','lastShot'],title:'万魂侯',effect:{
    ...breaks,...backlash,hint:`${backlash.hint}${breaks.hint}`}},
  {needs:['borrow','raise'],title:'不死千面侯'},
  {needs:['borrow','lastShot'],title:'葬影侯'},
  {needs:['raise','lastShot'],title:'还魂箭侯'},
];
const formationFor=(keys:readonly string[])=>formations.find(f=>f.needs.every(k=>keys.includes(k)));

const wildRoot = delayedRecovery('wildArt','regen','rooted',.5,.2,'wildRoot','生根');
const spreadWildChain = spreadDamage({source:'wildChain',name:'雷兽',base:c=>c.loss+c.absorbed,range:'column',rates:[.5]});
const wildChain: AbilityHooks = {
  onDirectHit: ctx => {
    if (!ctx.owner.t3State || ctx.loss + ctx.absorbed <= 0) return;
    delete ctx.owner.t3State.wildArt;
    spreadWildChain(ctx);
  },
};

export function linkedHooks(link: ActiveTwin) {
  const key = link.artKey ?? legacyArt({...link,id:link.actorUid})?.key;
  return key && definition(key)?.hooks;
}

export function overflowRule(healer:UnitRuntime, allies:UnitRuntime[], link?: ActiveTwin) {
  if (link?.kind === 'person' && link.poisonMedic) return;
  const conversion = hooks(healer).find(h=>h.onOverflow)?.onOverflow;
  if (conversion) return conversion;
  if ((link && linkedHooks(link)?.onOverflow) || allies.some(u=>alive(u) && !u.shadeOf &&
    u.ruleId==='return_arrow' && u.arrowVariant==='mender' && colOf(u.slot)===colOf(healer.slot))) {
    return ARTS.regen.hooks.onOverflow;
  }
}

/** 同一时机按招式、传承、组合顺序处理。旧快照仍沿用原标记。 */
export function hooks(unit:UnitRuntime):AbilityHooks[] {
  if (unit.shadeOf) return [];
  const keys=unit.traitArts ?? [];
  const result:AbilityHooks[]=[];
  for (const key of keys) {
    const hook=definition(key)?.hooks;
    if (hook) result.push(hook);
  }
  const flags = unit.t3State;
  if (!unit.traitArts && flags) {
    if (flags.spark) result.push(flags.circuit ? ARTS.circuit.hooks : ARTS.spark.hooks);
    if (flags.conduct) result.push(ARTS.conduct.hooks);
    if (flags.spring) result.push(ARTS.spring.hooks);
    if (flags.torrent) result.push(ARTS.torrent.hooks);
    if (flags.flow) result.push(ARTS.flow.hooks);
    if (flags.returnSoul) result.push(ARTS.returnSoul.hooks);
  }
  if (flags?.wildArt === 'chain') result.push(wildChain);
  if (flags?.wildArt === 'regen' || flags?.wildArt === 'rooted') result.push(wildRoot);
  if (unit.shadowRaise && !keys.includes('raise')) result.push(ARTS.raise.hooks);
  if (unit.t3State?.lastShot && !keys.includes('lastShot')) result.push(ARTS.lastShot.hooks);
  if (unit.inheritance && LEGACIES[unit.inheritance]?.hooks) result.push(LEGACIES[unit.inheritance].hooks);
  if (unit.t3State?.disciple) {
    const effect=formationFor(keys)?.effect;
    if (effect) result.push(effect);
  }
  return result;
}

export function copyDamageRate(unit:UnitRuntime) {
  return hooks(unit).find(h=>h.copyDamage!==undefined)?.copyDamage ?? .25;
}

export function onShadowDefeat(state:BattleState,shade:UnitRuntime,killer:UnitRuntime):(Strike & {owner:UnitRuntime})|undefined {
  const ours=state.player.units.includes(shade);
  if (shade.weaponSpiritOf || !(ours ? state.enemy : state.player).units.includes(killer)) return;
  const owner=(ours ? state.player : state.enemy).units.find(u=>u.uid===shade.shadeOf);
  if (!owner) return;
  if (ours) shade.t3State={...shade.t3State,fallenTurn:state.turn};
  if (!alive(killer)) return;
  const shot:Retaliation={percent:0,minimum:0,names:[]};
  for (const h of hooks(owner)) h.onShadowKill?.({state,owner,shade,killer,shot});
  const {percent,minimum,names,lesson,source}=shot;
  if (!percent || !source) return;
  return {owner,target:killer,percent,minimum,source,lesson,sources:shot.sources,
    report:`${owner.name}【${names.join('·')}】${shade.name}消散，遗箭`};
}

export function runRoundEnd(state:BattleState, strike:(owner:UnitRuntime,hit:Strike)=>void) {
  let fired=false;
  for (const [allies,foes] of [[state.player.units,state.enemy.units],[state.enemy.units,state.player.units]] as const) {
    const used=new Set<AbilityHooks>();
    for (const owner of allies.filter(u=>!u.shadeOf).sort((a,b)=>a.slot-b.slot)) {
      if (!alive(owner)) continue;
      for (const h of hooks(owner)) {
        if (!h.onRoundEnd || used.has(h)) continue;
        const hit=h.onRoundEnd({state,owner,allies,foes});
        if (!hit) continue;
        if (h.oncePerTeam) used.add(h);
        strike(owner,hit);
        fired=true;
      }
    }
  }
  return fired;
}
export function knowsArt(p: PlayerState, key: Art['key']) {
  if (!p.twin || !Object.hasOwn(ARTS,key)) return false;
  return knowsBase(p,ARTS[key].trait) && (!isTwist(key) || !!p.twin.twists?.includes(key));
}
/** 单槽旧档只在读取时转换。旧档同对象冲突时沿用原先的旧招优先级。 */
export function legacyArt(b: TwinBinding): Art | undefined {
  if (!b || !['person','chest'].includes(b.kind) || typeof b.id !== 'string') return;
  if (b.poisonMedic !== undefined) {
    if (b.poisonMedic === true && b.kind === 'person' && b.trait === 'regen') return {key:'poison',id:b.id};
    return;
  }
  const person = b.kind === 'person';
  if (b.trait === undefined) return {key:person?'pursuit':'protect',id:b.id};
  if (b.trait === 'regen') return {key:person?'regen':'mend',id:b.id};
  if (b.trait === 'chain') return {key:person?'chain':'relay',id:b.id};
}
export function assignedArts(p: PlayerState): Art[] {
  const list = Array.isArray(p.twin?.arts) ? p.twin.arts : [];
  const old = p.twin?.binding && legacyArt(p.twin.binding);
  return old ? normalizeArts(p,[old,...list]) : list;
}
export function artOn(p:PlayerState, id?:string) {
  return id ? assignedArts(p).find(a=>a.id===id)?.key : undefined;
}
export function normalizeArts(p: PlayerState, entries?: Art[]) {
  const seen = new Set<string>();
  return (Array.isArray(entries) ? entries : []).filter(a => {
    if (!a || typeof a.key !== 'string' || typeof a.id !== 'string' || !knowsArt(p,a.key)) return false;
    const slot = ARTS[a.key].slot;
    if (slot === 'person' ? !p.roster[a.id]?.owned : !p.inventory.some(i => i.id === a.id && i.slot === slot)) return false;
    if (seen.has(a.id)) return false;
    seen.add(a.id);
    return true;
  }).map(({key,id})=>({key,id}));
}
function busy(p: PlayerState) { return p.battleSession?.phase === 'running' || !!p.battleSession?.repeatRemaining; }
export function setArt(p: PlayerState, id: string, key?: Art['key']): PlayerState {
  if (!p.twin || busy(p)) return p;
  if (key !== undefined && !normalizeArts(p,[{key,id}]).length) return p;
  const twin = { ...p.twin };
  const list = assignedArts(p).filter(a => a.id !== id);
  if (key) {
    const slot = ARTS[key].slot;
    if (!Object.keys(p.formation).some(owner => p.formation[owner] &&
        (slot === 'person' ? owner === id : p.characterEquip?.[owner]?.[slot] === id))) return p;
    if (slot==='person' && !previewPartyForTraits(p).some(u=>u.templateId===id && supportsArt(u,key))) return p;
    if (key === 'poison') twin.medicSeen = true;
    list.push({key,id});
  }
  delete twin.binding;
  if (list.length) twin.arts = list;
  else delete twin.arts;
  return {...p,twin};
}
export function validDisciple(d?: Disciple): d is Disciple {
  return !!d && Array.isArray(d.skills) && d.skills.length >= 1 && d.skills.length <= MAX_LESSONS &&
    d.skills.every(isLesson) && new Set(d.skills).size === d.skills.length &&
    Number.isInteger(d.wins) && d.wins >= 0 && d.wins <= 5 &&
    (d.skills.length < MAX_LESSONS || d.wins === 0) &&
    (d.observed === undefined || isLesson(d.observed) && !d.skills.includes(d.observed) && d.wins > 0 && d.wins < 5);
}
export function teach(p: PlayerState, lesson?: Lesson): PlayerState {
  if (busy(p) || !p.twin || (lesson !== undefined && (p.twin.disciple || !isLesson(lesson) || !knowsArt(p,lesson)))) return p;
  return {...p,twin:{...p.twin,disciple:lesson ? {skills:[lesson],wins:0} : undefined}};
}
export function legacyPool(d: Disciple): Legacy[] {
  return (Object.keys(LEGACIES) as Legacy[]).filter(k=>LEGACIES[k].needs.every(s=>d.skills.includes(s)));
}
export const legacyChance = (d: Disciple) => d.skills.length === 3 ? .6 : d.skills.length === 2 ? .35 : .05;
export function discipleName(d: Disciple) {
  return formationFor(d.skills)?.title ?? lessonInfo(d.skills[0]!).title;
}
export function discipleExposure(player: PlayerState) {
  const d = player.twin?.disciple;
  const preview = d && formationFor(d.skills)?.effect?.preview;
  if (!preview) return;
  const party = previewPartyForTraits(player);
  placeWeaponSpirit(player, party);
  const {cells} = shadowFormation(player,party);
  if (!cells.length) return;
  spawn(party,cells);
  return preview(party) ?? {name:'',count:0,percent:0};
}

export function discipleDefeatHint(state: BattleState) {
  if (!state.events.some(e=>e.payload.source==='shadowBacklash')) return;
  return '万魂侯·噬影：让伙伴分守不同纵列，或把借影、殉影换成追击。';
}
export function discipleHint(d:Disciple,mirror:boolean) {
  const info=d.skills.map(lessonInfo);
  const ranks=mirror || info.some(s=>s.fullRanks);
  const effect=formationFor(d.skills)?.effect;
  return (ranks?'满阵影卫替死。':'一名影卫替死。') + (effect?.hint ??
    (info.map(s=>s.threat).join('') || '群攻先清影。'));
}
export function rollLegacy(d: Disciple, seed: number, wins: number) {
  const rng = createRng(seed ^ Math.imul(wins,997) ^ 0x567acb91);
  return rng.next() < legacyChance(d) ? rng.pick(legacyPool(d)) : undefined;
}
export function observe(p: PlayerState, battle: BattleState): PlayerState {
  const d = p.twin?.disciple;
  if (!d || d.skills.length >= MAX_LESSONS) return p;
  const observed = d.observed ?? battle.events.map(e => e.payload.lesson).find((s): s is Lesson =>
    isLesson(s) && !d.skills.includes(s) && knowsArt(p,s));
  const wins = Math.min(5,d.wins + 1);
  if (wins===d.wins && !observed) return p;
  const disciple = wins === 5 && observed ? { skills:[...d.skills,observed],wins:0 } : { ...d,wins,observed };
  return {...p,twin:{...p.twin,disciple}};
}
export function prepareLesson(b:BattleState,d:Disciple) {
  if (d.observed || d.skills.length>=MAX_LESSONS || b.enemy.units.some(u=>u.weaponSpiritOf) ||
      b.events.some(e=>isLesson(e.payload.lesson) && !d.skills.includes(e.payload.lesson))) return;
  const party=b.player.units;
  const trainees=party.flatMap(u=>(u.traitArts ?? []).filter(isLesson).filter(k=>!d.skills.includes(k))
    .map(k=>({owner:u.uid,training:lessonInfo(k).training})));
  const shades=party.filter(u=>u.shadeOf && !u.weaponSpiritOf);
  const target=shades.find(s=>trainees.some(t=>t.training==='own' && t.owner===s.shadeOf)) ??
    (trainees.some(t=>t.training==='any') ? shades[0] : undefined);
  if (target) grantFlag('trainingTarget')(target);
}
const alive = (u: UnitRuntime) => !u.dead && u.hp > 0;
const distance = (a: GridSlot,b: GridSlot) => Math.abs(colOf(a)-colOf(b))+Math.abs(rowRank(a)-rowRank(b));
export function shadowSlots(units: UnitRuntime[], owners: UnitRuntime[], limit = 8) {
  const free = ALL_SLOTS.filter(s => !units.some(u => u.slot === s));
  const ordered = [...owners].sort((a,b) => a.slot-b.slot);
  const result: {owner: UnitRuntime; slot: GridSlot}[] = [];
  while (free.length && ordered.length && result.length < limit) {
    const owner = ordered[result.length % ordered.length]!;
    free.sort((a,b) => distance(a,owner.slot)-distance(b,owner.slot) || a-b);
    result.push({owner,slot:free.shift()!});
  }
  return result;
}
function spawn(units: UnitRuntime[], cells: ReturnType<typeof shadowSlots>) {
  for (const {owner,slot} of cells) {
    const hp = Math.max(1,Math.floor(owner.maxHp*.2));
    const shade:UnitRuntime={ ...owner, slot, traitArts:undefined, ruleId:undefined, arrowVariant:undefined, uid:`shade:${owner.uid}:${slot}`, shadeOf:owner.uid, templateId:'shade',
      name:`${owner.name.slice(0,2)}·影${slot}`, hp,maxHp:hp, isHero:false, shield:0, qi:0, statuses:[],
      skill:{...owner.skill,tags:[],effects:[],applyStatus:[]},effectAffixIds:[],effectRolls:{},conditionAffixes:[],
      shadowGuard:false,shadowRaise:false,reflection:false,inheritance:undefined,t3State:{},secondWind:false,
      counterFollow:false,linkHeal:false,qiOnHit:0,block:0,dodge:0 };
    for (const h of hooks(owner)) h.onSpawn?.(shade);
    units.push(shade);
  }
}
export function shadowEvent(b: BattleState, actor: UnitRuntime, text: string, extra: Record<string,unknown> = {}) {
  b.log.push(text);
  b.events.push({turn:b.turn,code:'follow_up',payload:{actor:actor.name,actorUid:actor.uid,source:'shadow',text,...extra}});
}
/**
 * 统一战前外层道韵钩子（破劫飞升 / 修炼塔 / 秘境 / 心魔 / 猎装 / 木桩 全部共享）：
 * 注入永久道心、凡/地/天品道基（超频印与 4 段破限）、老板键暗度陈仓、双界四轴、华夏宿命暗线、元婴走私神物与本命法宝！
 */
export function applyOuterDaoHooksOnBattle(
  p: PlayerState,
  b: BattleState,
  opts?: { allowSmuggledBlessing?: boolean },
): void {
  const leader = b.player.units.find((u) => !u.shadeOf);
  if (leader?.t3State?.outerDaoHooksApplied) return;
  if (leader) (leader.t3State ??= {}).outerDaoHooksApplied = 1;

  // 永久道心境界（斩破心魔劫重数）+ 破劫道基品阶（凡/地/天品无暇外层底蕴）
  const demonClears = Math.min(10, Math.max(0, Math.floor(p.karma?.demonClears ?? 0)));
  const foundation = daoFoundationSummary(p);
  const totalOuterScale = 1 + demonClears * 0.02 + foundation.atkHpBonusPct;
  if (totalOuterScale > 1.0001) {
    for (const u of b.player.units) {
      if (u.shadeOf) continue;
      u.atk = Math.max(1, Math.round(u.atk * totalOuterScale));
      u.maxHp = Math.max(1, Math.round(u.maxHp * totalOuterScale));
      u.hp = Math.min(u.maxHp, Math.round(u.hp * totalOuterScale));
    }
  }
  if (foundation.hasOverclockSeal) b.playerOverclockSlot0 = true;
  if (foundation.maxChainDepth > 3) {
    b.playerMaxChainDepth = 4;
    b.playerOverdrive4 = true;
    b.log.push('✦ 【天品无暇道基 · 规则破限】连携上限撬开至 4 段，第 4 段暴走 125%！');
  } else if (foundation.hasOverclockSeal) {
    b.log.push('✦ 【地品雷纹超频印】第 1 法阵槽免疫连携衰减！');
  }

  // 隐秘①：老板键【暗度陈仓】隐匿增幅
  const daoOpen = normalizeDaoOpen(p.daoOpen);
  if (daoOpen.bossKeyBuffReady) {
    for (const u of b.player.units) {
      if (u.shadeOf) continue;
      u.shield += Math.max(1, Math.floor(u.maxHp * 0.16));
      u.qi = Math.min(u.maxQi, u.qi + 12);
    }
    b.log.push('✦ 【暗度陈仓】假文档隐匿灵韵护体：全队开局获 16% 护盾与 +12 灵气！');
  }

  // 双界四轴反哺异界（盘活 parallelWorldAxes 的班味与骨气）
  const pwAxes = p.narrative?.parallelWorldAxes;
  if (pwAxes) {
    if ((pwAxes.officeGrind ?? 0) >= 60) {
      for (const u of b.player.units) {
        if (u.shadeOf) continue;
        u.qi = Math.min(u.maxQi, u.qi + 18);
        u.critDmgRating += 200;
        u.hp = Math.max(1, Math.floor(u.hp * 0.97));
      }
      b.log.push('✦ 【双界共鸣·怨气入魔】现实高班味化作异界狂气：全队 +18 气、暴伤 +200（自损 3% 血）！');
    } else if ((pwAxes.grit ?? 0) >= 45) {
      for (const u of b.player.units) {
        if (u.shadeOf) continue;
        u.shield += Math.max(1, Math.floor(u.maxHp * 0.1));
        u.penRating += 140;
      }
      b.log.push('✦ 【双界共鸣·准点合盖】现实高骨气稳固道心：全队开局 10% 护盾与穿透 +140！');
    }
  }

  // 隐秘⑥：华夏名宿未标注宿命暗线
  const activeDuos = detectActiveHiddenAspectDuos(p, b.player.units);
  for (const duo of activeDuos) {
    b.log.push(`✦ 宿命暗线觉醒【${duo.title}】${duo.verse}`);
    for (const u of b.player.units) {
      if (u.shadeOf) continue;
      if (duo.effectKind === 'qi_burst') {
        u.qi = Math.min(u.maxQi, u.qi + 18);
        u.spd = Math.round(u.spd * 1.08);
      } else if (duo.effectKind === 'shield_flame') {
        u.shield += Math.max(1, Math.floor(u.maxHp * 0.14));
        u.critDmgRating += 160;
      } else if (duo.effectKind === 'crit_pierce') {
        u.critRating += 140;
        u.penRating += 180;
      } else if (duo.effectKind === 'lifesteal_mend') {
        u.lifesteal = Math.min(0.6, u.lifesteal + 0.12);
        u.shield += Math.max(1, Math.floor(u.maxHp * 0.1));
      }
    }
  }

  // 元婴出窍携回的肉鸽秘宝残韵：在破劫飞升（带 regionChallenge 且 finale）或活体心魔劫等显式外战中跨界发威！
  if (
    !b.expeditionRealmLawId &&
    daoOpen.activeSmuggledBlessing &&
    (p.regionChallenge?.finale || opts?.allowSmuggledBlessing)
  ) {
    applyExpeditionBlessingsOnStart(b, [daoOpen.activeSmuggledBlessing]);
    b.log.push(
      opts?.allowSmuggledBlessing
        ? '✦ 【元婴神物显灵】秘境天道秘宝残韵跨界加持本场心魔劫！'
        : '✦ 【元婴神物显灵】秘境天道秘宝残韵跨界加持本场天劫！',
    );
  }

  applyNatalArtifactOnStart(p, b);
}

export function prepareShadows(
  p: PlayerState,
  b: BattleState,
  mirror = false,
  d?: Disciple,
  opts?: { allowSmuggledBlessing?: boolean },
) {
  b.shadowRules = 3;
  prepareWeaponSpirit(p, b);
  applyOuterDaoHooksOnBattle(p, b, opts);
  const { owners, cells, ranked } = shadowFormation(p, b.player.units);
  const arts = assignedArts(p);
  for (const unit of b.player.units) {
    if (unit.shadeOf) continue;
    const gear = p.characterEquip?.[unit.templateId];
    const relic = p.inventory.find(i=>i.id===gear?.chest)?.inheritance;
    if (relic) unit.inheritance=relic;
    const keys=arts.filter(({key,id})=>{
      const slot = ARTS[key].slot;
      return id === (slot === 'person' ? unit.templateId : gear?.[slot]);
    }).map(a=>a.key);
    if (keys.length) unit.traitArts=keys;
    const resonances = findUnitResonances(keys);
    if (resonances.length) (unit.t3State ??= {}).daoResonances = resonances.map(r => r.id).join(',');
    const pair=artPair(keys);
    if (pair) (unit.t3State ??= {}).artPair=pair.id;
    for (const h of hooks(unit)) h.bind?.(unit);
  }
  spawn(b.player.units,cells);
  for(const u of owners) {
    const slots=b.player.units.filter(x=>x.shadeOf===u.uid && !x.weaponSpiritOf).map(x=>x.slot);
    if (slots.length) {
      const summon=u.traitArts!.find(k=>definition(k).summons)!;
      shadowEvent(b,u,`${u.name}${ARTS[summon].name} · ${slots.length} 影随行${ranked===u?' · 夺盾阵成':''}`,
        {lesson:definition(summon).teach?.fullRanks ? summon : undefined,
          ...(u.inheritance && 'onSpawn' in LEGACIES[u.inheritance].hooks && {art:u.inheritance})});
    }
  }
  const foes=b.enemy.units, boss=b.mixed ? foes.find(u=>u.slot===b.mixed!.leader) : foes[0];
  if (!boss || !(mirror || d || b.wild?.id==='twin')) return;
  if (d) {
    boss.name=discipleName(d);
    boss.traitArts=[...d.skills];
    grantFlag('disciple')(boss);
    for (const h of hooks(boss)) h.bind?.(boss);
  }
  if (foes.length===9) foes.splice(foes.indexOf(foes.filter(u=>u!==boss).sort((a,c)=>c.slot-a.slot)[0]!),1);
  const borrow=mirror || d?.skills.some(k=>lessonInfo(k).fullRanks);
  boss.shadowGuard=true;
  spawn(foes,shadowSlots(foes,[boss],borrow ? 8 : 1));
  if (mirror) b.mirrorUid=foes.find(u=>u.shadeOf===boss.uid)?.uid;
  shadowEvent(b,boss,`${boss.name}召出 ${foes.filter(u=>u.shadeOf && !u.weaponSpiritOf).length} 影卫。${d?discipleHint(d,mirror):'影可替死。'}`);
}
export function vanish(b: BattleState,units:UnitRuntime[],shade:UnitRuntime) {
  shade.dead=true;shade.hp=0;
  const owner=units.find(u=>u.uid===shade.shadeOf);
  if (owner && !shade.weaponSpiritOf) for (const h of hooks(owner)) h.onVanish?.({state:b,owner,shade});
  shade.shield=0;
  b.events.push({code:'unit_down',turn:b.turn,payload:{target:shade.name,targetUid:shade.uid}});
}
function shadowGuard(allies:UnitRuntime[],target:UnitRuntime) {
  if (target.shadowGuard) return {owner:target,hp:1,source:'guard',name:'替身'};
  for (const owner of allies) for (const hook of hooks(owner)) {
    const guard=hook.guard?.(owner,target);
    if (guard) return {owner,...guard};
  }
}
export function saveByShadow(b:BattleState,u:UnitRuntime) {
  if (u.shadeOf) return false;
  const allies=b.player.units.includes(u)?b.player.units:b.enemy.units;
  const shade=allies.find(x=>x.shadeOf&&!x.weaponSpiritOf&&alive(x));
  if(!shade) return false;
  const guard=shadowGuard(allies,u);
  if (!guard) return false;
  u.hp=guard.hp;u.dead=false;
  vanish(b,allies,shade);
  shadowEvent(b,guard.owner,`${guard.name} · ${shade.name}替${u.name}挡下致命伤，保留 ${formatStat(u.hp)} 生命`,{targetUid:u.uid,art:guard.source,retainedHp:u.hp});
  const owner=allies.find(x=>x.uid===shade.shadeOf);
  if (owner) for (const h of hooks(owner)) h.onIntercept?.({state:b,owner,shade,saved:u});
  return true;
}
export function spawnSingleShade(units: UnitRuntime[], owner: UnitRuntime): UnitRuntime | undefined {
  const cells = shadowSlots(units, [owner], 1);
  if (!cells.length) return undefined;
  const before = units.length;
  spawn(units, cells);
  return units[before];
}

export function raiseShadow(b:BattleState,u:UnitRuntime,heal=false): UnitRuntime | undefined {
  if (!alive(u)) return undefined;
  let recalled: UnitRuntime | undefined;
  for (const h of hooks(u)) h[heal?'onHeal':'onKill']?.({state:b,owner:u,recall:()=>{
    const found = recallShadow(b,u,heal);
    if (found) recalled = found;
    return Boolean(found);
  }});
  return recalled;
}
function recallShadow(b:BattleState,u:UnitRuntime,heal:boolean): UnitRuntime | undefined {
  const allies=b.player.units.includes(u)?b.player.units:b.enemy.units;
  const dead=allies.filter(x=>x.shadeOf&&!x.weaponSpiritOf&&x.dead);
  if(!dead.length) return undefined;
  for(let i=b.events.length-1;i>=0;i--) {
    const e=b.events[i]!;
    if(e.code!=='unit_down') continue;
    const shade=dead.find(x=>x.uid===e.payload.targetUid);
    if(!shade) continue;
    shade.hp=shade.maxHp;shade.dead=false;shade.statuses=[];
    if (shade.t3State) delete shade.t3State.fallenTurn;
    shadowEvent(b,u,`${u.name}【${heal?'回魂骨':'还阳'}】召回${shade.name}`,{
      art:heal?'bone':'raise',targetUid:shade.uid,...(!heal && allies===b.player.units ? {lesson:'raise'}:{})});
    return shade;
  }
  return undefined;
}

/** 按出战本体数定门槛，阵亡不改变规则。只传入同一人的存活分身格。 */
export function shadowRankPower(slots: GridSlot[], party: UnitRuntime[], version: BattleState['shadowRules']) {
  if (!version || version === 1 || slots.length < 3) return 0;
  const rows = fullShadowRows(slots).length;
  if (rows >= 2) return slots.length;
  return rows === 1 && version === 3 && singleShadowRow(party) ? 1 : 0;
}

function fullShadowRows(slots: GridSlot[]) {
  return ALLY_BATTLE_ROWS.filter(row => row.slots.every(slot => slots.includes(slot)));
}

function singleShadowRow(party: UnitRuntime[]) {
  return party.filter(u => !u.shadeOf && !u.weaponSpiritOf).length >= 4;
}

export function hasShadowRanks(slots: GridSlot[]) {
  return shadowRankPower(slots, [], 2) > 0;
}

export function shadowFormation(p: PlayerState, party: UnitRuntime[]) {
  const arts = assignedArts(p);
  const owners = party.filter(unit => !unit.shadeOf && arts.some(a => definition(a.key).summons && a.id === unit.templateId));
  // 战前预览同样先为剑灵留位，不能改动调用方的队伍。
  const occupied = [...party];
  placeWeaponSpirit(p, occupied);
  const spirit = occupied.find(u => u.weaponSpiritOf);
  const cells = shadowSlots(occupied, owners);
  const slotsOf = (u: UnitRuntime) => cells.filter(c => c.owner === u).map(c => c.slot);
  const ranked = owners.find(u => shadowRankPower(slotsOf(u), party, 3));
  const rankedRows = ranked ? fullShadowRows(slotsOf(ranked)) : [];
  return { owners, cells, ranked, rankedRows, spirit, singleRow: singleShadowRow(party) };
}

/** 仅在正式猎装快照中把背包武器化形成一格剑灵，武器不能同时穿戴。 */
export function prepareWeaponSpirit(p: PlayerState, b: BattleState) {
  placeWeaponSpirit(p,b.player.units,b);
}
function placeWeaponSpirit(p: PlayerState, party: UnitRuntime[], b?: BattleState) {
  const config = p.weaponSpirit;
  if (!config) return;
  const owner = party.find(unit => unit.templateId === config.ownerId);
  const item = p.inventory.find(entry => entry.id === config.itemId && entry.slot === 'weapon');
  const equipped = Object.values(p.characterEquip ?? {}).some(slots => slots.weapon === config.itemId);
  if (!owner || !item || equipped || party.some(unit => unit.weaponSpiritOf)) return;
  addWeaponSpirit(party, owner, item, 'weapon-spirit', `${item.name}·剑灵`, b);
}

/** 镜饵使用的敌方同规则剑灵。只读背包武器，不会拿走玩家装备。 */
export function prepareEnemyWeaponSpirit(p: PlayerState, b: BattleState) {
  const config = p.mirrorBait;
  if (!config || b.enemy.units.some(unit => unit.weaponSpiritOf)) return;
  const item = p.inventory.find(entry => entry.id === config.itemId && entry.slot === 'weapon');
  const owner = b.enemy.units.filter(unit => !unit.shadeOf).sort((a, c) =>
    rowRank(a.slot) - rowRank(c.slot) || a.slot - c.slot)[0];
  if (!owner || !item) return;
  addWeaponSpirit(b.enemy.units, owner, item, 'mirror-spirit', `镜铸·${item.name}`, b);
}

function addWeaponSpirit(
  units: UnitRuntime[],
  owner: UnitRuntime,
  item: Equipment,
  prefix: string,
  name: string,
  b?: BattleState,
) {
  const used = new Set(units.map(unit => unit.slot));
  const available = ALL_SLOTS.filter(slot => !used.has(slot));
  const slot = available.sort((a, c) =>
    distance(a, owner.slot) - distance(c, owner.slot) || a - c)[0];
  if (slot == null) return;
  const atk = Math.max(1, Math.round((item.baseStats.atk ?? owner.atk) * 0.4));
  const hp = Math.max(1, Math.round(owner.maxHp * 0.2));
  units.push({
    ...owner, uid: `${prefix}:${item.id}:${owner.uid}`, templateId: 'weapon_spirit',
    name, slot, shadeOf: owner.uid, weaponSpiritOf: owner.uid,
    isHero: false, atk, maxHp: hp, hp, shield: 0, qi: 0, maxQi: 0,
    statuses: [], dead: false, skillCastCount: 0, effectAffixIds: [],
    effectRolls: {}, conditionAffixes: [], inheritance: undefined,
    counter: 0, resilience: 0, dodge: 0, lifesteal: 0, critResist: 0, block: 0,
    echo: 0, thorns: 0, steal: 0, finalDmgBonus: 0,
  });
  if (b) shadowEvent(b, owner, `${name}占据${slot}号位；${owner.name}施放伤害技能时补攻一次。`,
    { source: 'weapon_spirit', target: item.name, targetUid: `${prefix}:${item.id}:${owner.uid}` });
}
