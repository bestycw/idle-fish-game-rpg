import type { AffixInstance, BattleState, Equipment, PlayerState } from '../shared/types.js';
import type { BattleSettlement } from '../reward/battleSettlement.js';
import { createRng } from '../shared/rng.js';
import { hasTrait, knowsTwin, TWIN, VARIANTS, type Variant } from './twin.js';
import { ARTS, knowsBase, twists } from './shadows.js';

export const DISCOVERY = {
  encounter: .15, learn: .5, gear: .2, relic: .03,
  firstEncounter: 5, firstLearn: 10, local: .6,
} as const;
export const VARIANT_CHANCE = DISCOVERY.encounter;
export const WILD = {
  twin: { source: TWIN.source, name: '双生', enemy: '双生守卫', stat: 'echo', label: '回响', min: 2, max: 5 },
  regen: { ...VARIANTS.regen, stat: 'lifesteal', label: '吸血', min: 2, max: 5 },
  chain: { ...VARIANTS.chain, stat: 'qiRefund', label: '回元', min: 1, max: 2 },
} as const;
export type WildId = 'twin' | Variant;
export const wildIds = Object.keys(WILD) as WildId[];
export const wildTactics = {
  twin: '影卫替死，先清影卫',
  regen: '半血生根，下次行动回复 20% 生命，禁疗或控制可打断',
  chain: '首击传伤同列，分列站位可断链',
};
export function localWild(dungeonId: string) {
  return wildIds.find(id => WILD[id].source === dungeonId);
}
export function normalizeDiscovery(value: PlayerState['discovery']) {
  if (!value || !Number.isSafeInteger(value.attempts) || value.attempts < 0 ||
      !Number.isSafeInteger(value.wins) || value.wins < 0 || value.wins > value.attempts) return;
  return { attempts: value.attempts, wins: value.wins, ...(value.met === true && { met: true as const }) };
}

/** 与行动、掉落和镜像抽取分流。只在发起一次新挑战时判定，战中刷新复用快照。 */
export function wildEncounter(player: PlayerState, dungeonId: string) {
  const { attempts, wins, met } = player.discovery ?? { attempts: 0, wins: 0 };
  const rng = createRng(player.seed ^ Math.imul(attempts, 0x9e3779b9) ^ Math.imul(player.wins, 997) ^ 0x9f4b712d);
  const force = !hasTrait(player) && ((!met && attempts >= DISCOVERY.firstEncounter - 1) || wins >= DISCOVERY.firstLearn - 1);
  if (rng.next() >= DISCOVERY.encounter && !force) return;
  const local = localWild(dungeonId);
  const id = local && rng.next() < DISCOVERY.local ? local : rng.pick(wildIds.filter(x => x !== local));
  return { id, seed: rng.int(0, 0xffffffff) };
}

export function prepareWild(player: PlayerState, battle: BattleState, dungeonId: string, useRetry = true) {
  const enemy = battle.mixed ? battle.enemy.units.find(u => u.slot === battle.mixed!.leader) : battle.enemy.units[0];
  const entry = useRetry ? player.huntRetries?.[dungeonId] : undefined;
  const retry = entry && 'encounterId' in entry ? entry.wild : entry;
  const wild = retry === undefined ? wildEncounter(player, dungeonId) : retry;
  if (!wild || !enemy) return;
  battle.wild = { ...wild, enemyUid: enemy.uid };
  const def = WILD[wild.id];
  if (wild.id !== 'twin') enemy.t3State = {...enemy.t3State, wildArt:wild.id};
  enemy.name = `${def.name}·${enemy.name}`;
  battle.log.push(`异种现身 · ${def.enemy}：${wildTactics[wild.id]}。`);
}

export function wildRewards(seed: number) {
  const rng = createRng(seed);
  return { learn: rng.next() < DISCOVERY.learn, gear: rng.next() < DISCOVERY.gear,
    relic: rng.next() < DISCOVERY.relic, roll: rng.next() };
}

/** 附加一条不可洗的稀有词，不覆盖原有套装/器纹，也不额外发一件。 */
export function imprint(item: Equipment, id: WildId, roll: number): Equipment {
  const def = WILD[id];
  const scale = def.stat === 'qiRefund' ? 1 : 100;
  const line: AffixInstance = { defId: `wild_${id}`, name: `${def.name}·${def.label}`, stat: def.stat,
    value: (def.min + Math.floor(roll * (def.max - def.min + 1))) / scale,
    min: def.min / scale, max: def.max / scale };
  return { ...item, rareAffixes: [line, ...item.rareAffixes ?? []] };
}

export function wildAffix(item: Equipment) {
  return item.rareAffixes?.find(a => a.defId?.startsWith('wild_'));
}

/** 镜像只参与装备和奇物判定，不推进首遇/首悟。旧版在途遭遇保留当时承诺的必学。 */
export function settleWild(player: PlayerState, battle: BattleState, won: boolean, receipt: BattleSettlement,
  mirror?: ReturnType<typeof wildRewards>) {
  const legacy = battle.twin?.kind === 'discover' ? 'twin' : battle.variant?.id;
  const id = mirror ? 'twin' : battle.wild?.id ?? legacy;
  const progress = player.discovery ?? { attempts: 0, wins: 0 };
  const discovery = { attempts: progress.attempts + 1, wins: progress.wins + Number(won),
    ...((progress.met || id) && { met: true as const }) };
  const state: PlayerState = mirror ? { ...player } : { ...player, discovery };
  if (!won || !id) return { state, receipt };
  const reward = mirror ?? (battle.wild && wildRewards(battle.wild.seed));
  const known = id === 'twin' ? knowsTwin(state) : state.twin?.learned?.includes(id);
  const guarantee = !hasTrait(state) && discovery.wins >= DISCOVERY.firstLearn;
  receipt = { ...receipt, ...(!mirror && { wildId: id }) };
  if (!mirror && !known && (!reward || reward.learn || guarantee)) {
    const twin = state.twin ?? { hasTwin: false };
    if (id === 'twin') {
      state.twin = { ...twin, hasTwin: true };
      receipt.learnedTwin = true;
    } else {
      state.twin = { ...twin, learned: [...twin.learned ?? [], id] };
      receipt.learnedVariant = id;
    }
  }
  let imprintRoll = reward?.gear ? reward.roll : undefined;
  if (!mirror && known && battle.wild && reward?.learn) {
    // 额外抽取使用独立序列，保留旧异纹、奇物和底材的随机结果。
    const rng = createRng(battle.wild.seed ^ 0x4cb257ab);
    const pool = twists.filter(k => knowsBase(state, ARTS[k].trait) && !state.twin?.twists?.includes(k));
    if (pool.length) {
      const key = pool.find(k => ARTS[k].trait === id) ?? rng.pick(pool);
      state.twin = {...state.twin, twists:[...state.twin?.twists ?? [], key]};
      receipt.learnedTwists = [key];
    } else if (rng.next() < DISCOVERY.gear) {
      imprintRoll = Math.max(imprintRoll ?? 0, rng.next());
    }
  }
  if (imprintRoll !== undefined && receipt.equipment) {
    const item = imprint(receipt.equipment, id, imprintRoll);
    state.inventory = state.inventory.map(entry => entry.id === item.id ? item : entry);
    receipt.equipment = item;
  }
  if (reward?.relic && !state.twin?.foldStone) {
    state.twin = { ...state.twin ?? { hasTwin: false }, foldStone: 'stored' };
    receipt.foundFoldStone = true;
  }
  return { state, receipt };
}
