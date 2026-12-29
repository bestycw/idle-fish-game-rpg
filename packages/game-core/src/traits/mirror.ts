import type { BattleSession, BattleState, Equipment, GridSlot, PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { namedGearFor, recordNamedLoot } from '../equipment/sourceLoot.js';
import { TWIN, knowsTwin } from './twin.js';
import { artOn } from './shadows.js';

export const MIRROR_CHANCE = .4;
export const MIRROR_BOOST = 70;
export type MirrorOffer = { originalId: string; alternative: Equipment };

export function rememberMirror(player: PlayerState, enabled: boolean): PlayerState {
  if (!knowsTwin(player) || player.battleSession?.phase === 'running' || player.battleSession?.repeatRemaining) return player;
  const twin = { ...player.twin };
  if (enabled) twin.mirrorPreferred = true;
  else delete twin.mirrorPreferred;
  return { ...player, twin };
}

/** 只借用本次猎装的特性位。不写永久绑定，不占掉落或行动的随机序列。 */
export function prepareMirror(player: PlayerState, battle: BattleState) {
  // 战败不推进奖励种子，单独改变下次入境的镜像判定。
  const salt = Math.imul(player.twin?.mirrorLosses ?? 0, 0x9e3779b9);
  if (createRng((player.seed + player.wins * 997) ^ 0x245db81f ^ salt).next() >= MIRROR_CHANCE) {
    battle.log.push('双生入境 · 此战未见镜像。');
    return;
  }
  const foes = battle.enemy.units;
  const slot = ([5, 4, 6, 8, 7, 9, 2, 1, 3] as GridSlot[]).find(n => !foes.some(u => u.slot === n));
  if (!slot || !foes.length) return;
  const source = foes[0]!;
  const image = { ...structuredClone(source), uid: `mirror:${source.uid}`, name: '镜像盾卫',
    slot, shield: 0 };
  foes.push(image);
  for (const unit of foes) {
    unit.hp = Math.round(unit.hp * (100 + MIRROR_BOOST) / 100);
    unit.maxHp = Math.round(unit.maxHp * (100 + MIRROR_BOOST) / 100);
    unit.atk = Math.round(unit.atk * (100 + MIRROR_BOOST) / 100);
  }
  battle.mirrorUid = image.uid;
  battle.log.push(`双生入境 · ${slot}号位出现镜像盾卫，敌方攻血 +${MIRROR_BOOST}%，胜后首件可二选一。`);
}

export function validMirror(session: BattleSession) {
  const { mirror, mirrorOffers, battle, dungeonId } = session;
  if (mirror === undefined) return battle.mirrorUid === undefined && mirrorOffers === undefined && session.mirrorSwaps === undefined;
  return mirror === true && session.source === 'dungeon' && dungeonId === TWIN.source &&
    !session.scavenge && (session.staminaSpent ?? 0) > 0 && ((!battle.twin && !battle.twins) || battle.shadowRules) && !battle.variant && !battle.wild &&
    (battle.mirrorUid === undefined || battle.enemy.units.some(u => u.uid === battle.mirrorUid));
}

/** 默认保留原件。只允许在本批结算时一次换一件，不能用已经穿戴、锁定或消耗的原件换取镜像。 */
export function mirrorOriginal(player: PlayerState, offer: MirrorOffer) {
  const session = player.battleSession;
  if (!session?.mirror || session.phase !== 'settled' || session.repeatRemaining ||
    !session.mirrorOffers?.includes(offer) ||
    !(session.huntBatch?.itemIds.includes(offer.originalId) || session.settlement?.equipment?.id === offer.originalId) ||
    artOn(player,offer.originalId) ||
    Object.values(player.characterEquip ?? {}).some(slots => Object.values(slots ?? {}).includes(offer.originalId)) ||
    player.inventory.some(e => e.id === offer.alternative.id)) return;
  return player.inventory.find(e => e.id === offer.originalId && !e.favorite && !e.enhanceLevel);
}

export function swapMirror(player: PlayerState, originalId: string): PlayerState {
  const session = player.battleSession;
  const offer = session?.mirrorOffers?.find(o => o.originalId === originalId);
  if (!session?.settlement || !offer) return player;
  const original = mirrorOriginal(player, offer);
  if (!original) return player;
  const replacement = structuredClone(offer.alternative);
  const originalDef = original.firstNamedDrop && namedGearFor(original);
  const inventory = player.inventory.map(e => e.id === originalId ? replacement : e);
  // 原件若是本批首次收录的器纹，首获标记转给下一件实际留下的同名装备。
  const known = new Set(player.discoveredNamedGearIds);
  if (originalDef) {
    known.delete(originalDef.id);
    const kept = inventory.findIndex(e => e !== replacement && namedGearFor(e)?.id === originalDef.id);
    if (kept >= 0) {
      inventory[kept] = { ...inventory[kept]!, firstNamedDrop: true };
      known.add(originalDef.id);
    }
  }
  const discoveredNamedGearIds = recordNamedLoot({ ...player, discoveredNamedGearIds: [...known] }, [replacement]);
  const batch = session.huntBatch;
  const settlement = session.settlement;
  return { ...player, inventory, discoveredNamedGearIds, battleSession: {
    ...session, mirrorSwaps: (session.mirrorSwaps ?? 0) + 1,
    mirrorOffers: session.mirrorOffers!.filter(o => o.originalId !== originalId),
    settlement: settlement.equipment?.id === originalId ? { ...settlement, equipment: replacement } : settlement,
    huntBatch: batch && { ...batch, itemIds: batch.itemIds.map(id => id === originalId ? replacement.id : id) },
  } };
}
