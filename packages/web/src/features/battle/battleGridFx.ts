import { formatStat, type BattleEvent, type BattleState, type GridSlot } from '@moyu/game-core';

export type BattleCellFxKind =
  | 'hit'
  | 'crit'
  | 'heal'
  | 'block'
  | 'dodge'
  | 'down'
  | 'cast'
  | 'shield';

export type BattleCellFx = {
  kind: BattleCellFxKind;
};

export type BattleCellFloatKind = 'damage' | 'heal' | 'miss' | 'block' | 'crit';

export type BattleCellFloat = {
  id: string;
  slot: GridSlot;
  side: 'ally' | 'enemy';
  text: string;
  kind: BattleCellFloatKind;
};

export function battleCellKey(side: 'ally' | 'enemy', slot: GridSlot): string {
  return `${side}:${slot}`;
}

function normalizeName(name: string): string {
  return name.replace(/^主角·/, '').trim();
}

function findUnitLoc(
  battle: BattleState,
  uid: unknown,
  displayName: string,
): { slot: GridSlot; side: 'ally' | 'enemy' } | null {
  if (typeof uid === 'string' && uid) {
    for (const u of battle.player.units) {
      if (u.uid === uid) return { slot: u.slot, side: 'ally' };
    }
    for (const u of battle.enemy.units) {
      if (u.uid === uid) return { slot: u.slot, side: 'enemy' };
    }
  }
  const needle = normalizeName(displayName);
  if (!needle) return null;
  for (const u of battle.player.units) {
    if (!u.dead && u.hp > 0 && (normalizeName(u.name) === needle || u.name === displayName)) {
      return { slot: u.slot, side: 'ally' };
    }
  }
  for (const u of battle.enemy.units) {
    if (!u.dead && u.hp > 0 && (normalizeName(u.name) === needle || u.name === displayName)) {
      return { slot: u.slot, side: 'enemy' };
    }
  }
  for (const u of battle.player.units) {
    if (normalizeName(u.name) === needle || u.name === displayName) {
      return { slot: u.slot, side: 'ally' };
    }
  }
  for (const u of battle.enemy.units) {
    if (normalizeName(u.name) === needle || u.name === displayName) {
      return { slot: u.slot, side: 'enemy' };
    }
  }
  return null;
}

function setFx(
  fx: Record<string, BattleCellFx>,
  side: 'ally' | 'enemy',
  slot: GridSlot,
  kind: BattleCellFxKind,
) {
  fx[battleCellKey(side, slot)] = { kind };
}

export function fxFromNewEvents(
  events: BattleEvent[],
  battle: BattleState,
): { fx: Record<string, BattleCellFx>; floats: BattleCellFloat[]; hasStateEvent: boolean } {
  let fx: Record<string, BattleCellFx> = {};
  const floats: BattleCellFloat[] = [];
  let seq = 0;
  let hasStateEvent = false;

  for (const ev of events) {
    const p = ev.payload;
    const idBase = `${ev.turn}-${ev.code}-${seq}`;

    switch (ev.code) {
      case 'action': {
        hasStateEvent = true;
        fx = {};
        const actor = String(p.actor ?? '');
        const loc = findUnitLoc(battle, p.actorUid, actor);
        if (loc) setFx(fx, loc.side, loc.slot, 'cast');
        break;
      }
      case 'hit':
      case 'follow_up': {
        hasStateEvent = true;
        fx = {};
        const target = String(p.target ?? '');
        const loc = findUnitLoc(battle, p.targetUid, target);
        if (loc) {
          setFx(fx, loc.side, loc.slot, 'hit');
          floats.push({
            id: `${idBase}-dmg`,
            slot: loc.slot,
            side: loc.side,
            text: `-${formatStat(Number(p.amount ?? 0))}`,
            kind: 'damage',
          });
        }
        const actor = String(p.actor ?? '');
        const actorLoc = findUnitLoc(battle, p.actorUid, actor);
        if (actorLoc && (!loc || actorLoc.side !== loc.side || actorLoc.slot !== loc.slot)) {
          setFx(fx, actorLoc.side, actorLoc.slot, 'cast');
        }
        seq += 1;
        break;
      }
      case 'crit': {
        hasStateEvent = true;
        fx = {};
        const target = String(p.target ?? '');
        const loc = findUnitLoc(battle, p.targetUid, target);
        if (loc) {
          setFx(fx, loc.side, loc.slot, 'crit');
          floats.push({
            id: `${idBase}-crit`,
            slot: loc.slot,
            side: loc.side,
            text: `-${formatStat(Number(p.amount ?? 0))}`,
            kind: 'crit',
          });
        }
        const actor = String(p.actor ?? '');
        const actorLoc = findUnitLoc(battle, p.actorUid, actor);
        if (actorLoc && (!loc || actorLoc.side !== loc.side || actorLoc.slot !== loc.slot)) {
          setFx(fx, actorLoc.side, actorLoc.slot, 'cast');
        }
        seq += 1;
        break;
      }
      case 'heal': {
        hasStateEvent = true;
        fx = {};
        const target = String(p.target ?? '');
        const loc = findUnitLoc(battle, p.targetUid, target);
        if (loc) {
          setFx(fx, loc.side, loc.slot, 'heal');
          floats.push({
            id: `${idBase}-heal`,
            slot: loc.slot,
            side: loc.side,
            text: `+${formatStat(Number(p.amount ?? 0))}`,
            kind: 'heal',
          });
        }
        const actor = String(p.actor ?? '');
        const actorLoc = findUnitLoc(battle, p.actorUid, actor);
        if (actorLoc && (!loc || actorLoc.side !== loc.side || actorLoc.slot !== loc.slot)) {
          setFx(fx, actorLoc.side, actorLoc.slot, 'cast');
        }
        seq += 1;
        break;
      }
      case 'shield_gain': {
        hasStateEvent = true;
        fx = {};
        const target = String(p.target ?? p.actor ?? '');
        const loc = findUnitLoc(battle, p.targetUid ?? p.actorUid, target);
        if (loc) {
          setFx(fx, loc.side, loc.slot, 'shield');
          floats.push({
            id: `${idBase}-shield`,
            slot: loc.slot,
            side: loc.side,
            text: `盾+${formatStat(Number(p.amount ?? 0))}`,
            kind: 'heal',
          });
        }
        seq += 1;
        break;
      }
      case 'block': {
        hasStateEvent = true;
        fx = {};
        const target = String(p.target ?? '');
        const loc = findUnitLoc(battle, p.targetUid, target);
        if (loc) {
          setFx(fx, loc.side, loc.slot, 'block');
          floats.push({
            id: `${idBase}-block`,
            slot: loc.slot,
            side: loc.side,
            text: Number(p.amount ?? 0) > 0 ? `格挡 -${formatStat(Number(p.amount ?? 0))}` : '格挡',
            kind: 'block',
          });
        }
        seq += 1;
        break;
      }
      case 'dodge': {
        hasStateEvent = true;
        fx = {};
        const target = String(p.target ?? '');
        const loc = findUnitLoc(battle, p.targetUid, target);
        if (loc) {
          setFx(fx, loc.side, loc.slot, 'dodge');
          floats.push({
            id: `${idBase}-dodge`,
            slot: loc.slot,
            side: loc.side,
            text: '闪避',
            kind: 'miss',
          });
        }
        seq += 1;
        break;
      }
      case 'unit_down': {
        hasStateEvent = true;
        fx = {};
        const target = String(p.target ?? '');
        const loc = findUnitLoc(battle, p.targetUid, target);
        if (loc) setFx(fx, loc.side, loc.slot, 'down');
        seq += 1;
        break;
      }
      case 'unit_revive': {
        hasStateEvent = true;
        fx = {};
        const target = String(p.target ?? '');
        const loc = findUnitLoc(battle, p.targetUid, target);
        if (loc) {
          setFx(fx, loc.side, loc.slot, 'heal');
          floats.push({
            id: `${idBase}-revive`,
            slot: loc.slot,
            side: loc.side,
            text: `复苏 +${formatStat(Number(p.amount ?? 0))}`,
            kind: 'heal',
          });
        }
        seq += 1;
        break;
      }
      case 'status_apply':
      case 'status_remove':
      case 'battle_end': {
        hasStateEvent = true;
        fx = {};
        break;
      }
      default:
        break;
    }
  }

  return { fx, floats, hasStateEvent };
}
