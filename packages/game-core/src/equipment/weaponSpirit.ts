import type { Equipment, PlayerState } from '../shared/types.js';

export const SPIRIT_ORE_ID = 'mat_ore_spirit';
export const SPIRIT_ORE_COST = 1;
export const MIRROR_BAIT_HERB_ID = 'mat_herb_mist';
export const MIRROR_BAIT_HERB_COST = 2;

/** 旧版影铸用完最后一块矿时会留下数量为 0 的材料记录。 */
export function hasDiscoveredSpiritOre(state: PlayerState): boolean {
  return state.spiritOreDiscoveryClaimed === true || state.materials?.[SPIRIT_ORE_ID] != null ||
    Boolean(state.weaponSpirit || state.mirrorBait);
}

/** 影铸配置与已炼镜饵都会依赖原武器，任何销毁入口都应保护它。 */
export function isWeaponSpiritSource(state: PlayerState, itemId: string): boolean {
  return state.weaponSpirit?.itemId === itemId || state.mirrorBait?.itemId === itemId;
}

/** 读档和内容迁移后清掉指向已失效武器或不存在绑定者的配置。 */
export function normalizeWeaponSpiritLinks(state: PlayerState): PlayerState {
  const isWeapon = (itemId: string) => state.inventory.some(item => item.id === itemId && item.slot === 'weapon');
  const weaponSpirit = state.weaponSpirit && isWeapon(state.weaponSpirit.itemId) &&
    state.roster?.[state.weaponSpirit.ownerId]?.owned
    ? state.weaponSpirit : undefined;
  const mirrorBait = state.mirrorBait && isWeapon(state.mirrorBait.itemId) ? state.mirrorBait : undefined;
  return { ...state, weaponSpirit, mirrorBait };
}

export function weaponSpiritCandidates(state: PlayerState): Equipment[] {
  const worn = new Set(Object.values(state.characterEquip ?? {}).flatMap(slots => Object.values(slots)));
  return state.inventory.filter(item => item.slot === 'weapon' && !worn.has(item.id) &&
    !isWeaponSpiritSource(state, item.id) &&
    !item.favorite && !item.inheritance && !state.twin?.arts?.some(art => art.id === item.id));
}

export function forgeWeaponSpirit(state: PlayerState, itemId: string, ownerId: string): {
  ok: boolean; state: PlayerState; message: string;
} {
  const item = weaponSpiritCandidates(state).find(candidate => candidate.id === itemId);
  const deployed = state.formation[ownerId] != null && !!state.roster[ownerId]?.owned;
  const ore = state.materials?.[SPIRIT_ORE_ID] ?? 0;
  if (state.battleSession || !item || !deployed || !Number.isSafeInteger(ore) || ore < SPIRIT_ORE_COST) {
    return { ok: false as const, state, message: '需要一把未穿戴武器、已上阵伙伴和1块留影矿。' };
  }
  return {
    ok: true as const,
    state: {
      ...state,
      spiritOreDiscoveryClaimed: true,
      weaponSpirit: { itemId, ownerId },
      materials: { ...state.materials, [SPIRIT_ORE_ID]: ore - SPIRIT_ORE_COST },
    },
    message: `${item.name}已化为剑灵，绑定${ownerId}。`,
  };
}

export function dismissWeaponSpirit(state: PlayerState): PlayerState {
  if (state.battleSession || !state.weaponSpirit) return state;
  const { weaponSpirit: _removed, ...next } = state;
  return next;
}

/** 保留同一件影铸武器时可免费更换绑定者。 */
export function rebindWeaponSpirit(state: PlayerState, ownerId: string): {
  ok: boolean; state: PlayerState; message: string;
} {
  const config = state.weaponSpirit;
  const source = config && state.inventory.find(item => item.id === config.itemId && item.slot === 'weapon');
  if (state.battleSession || !config || !source || !state.roster?.[ownerId]?.owned || state.formation[ownerId] == null) {
    return { ok: false, state, message: '需要影铸武器和已上阵伙伴，战斗中不能更换绑定。' };
  }
  if (config.ownerId === ownerId) return { ok: true, state, message: '绑定者未变化。' };
  return {
    ok: true,
    state: { ...state, weaponSpirit: { ...config, ownerId } },
    message: `已将${source.name}·剑灵改绑给${ownerId}。`,
  };
}

/**
 * 炼丹侧的唯一探索配方。它复用当前影铸武器的“同规则剑灵”，
 * 只影响下一场普通猎装，避免再开一套敌情编辑器。
 */
export function brewMirrorBait(state: PlayerState): {
  ok: boolean; state: PlayerState; message: string;
} {
  const source = state.weaponSpirit?.itemId
    ? state.inventory.find(item => item.id === state.weaponSpirit!.itemId && item.slot === 'weapon')
    : undefined;
  const herbs = state.materials?.[MIRROR_BAIT_HERB_ID] ?? 0;
  if (state.battleSession || state.mirrorBait || !source || herbs < MIRROR_BAIT_HERB_COST) {
    return { ok: false, state, message: '需要先有影铸武器，并准备2株灵草。' };
  }
  const materials = { ...state.materials };
  materials[MIRROR_BAIT_HERB_ID] = herbs - MIRROR_BAIT_HERB_COST;
  if (!materials[MIRROR_BAIT_HERB_ID]) delete materials[MIRROR_BAIT_HERB_ID];
  return {
    ok: true,
    state: { ...state, materials, mirrorBait: { itemId: source.id } },
    message: `镜饵已炼成：复用${source.name}的影铸，不再消耗留影矿。`,
  };
}

export function clearMirrorBait(state: PlayerState): PlayerState {
  if (!state.mirrorBait) return state;
  const { mirrorBait: _removed, ...next } = state;
  return next;
}
