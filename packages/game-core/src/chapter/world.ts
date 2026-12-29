import { CHAPTERS, getChapterByOrder, type ContentUnlock } from './defs.js';
import type { PlayerState } from '../shared/types.js';

export const REGION_DANGER_MAX = 5;
export const REGION_DANGER_STAMINA = 8;
export interface WorldProgress {
  schema: 1;
  selectedRegion: number;
  selectedDanger: number;
  clearedRegions: number[];
  dangerClears: Record<string, number>;
  recentEvents: { id: string; region: number; text: string }[];
}

const REGIONS = [
  ['界域关隘', '前排与后排保护', ['boss_archers', 'boss_wall', 'boss_shield_stack']],
  ['迷瘴林', '控制与持续消耗', ['boss_chaos_rite', 'boss_raiders', 'boss_oil']],
  ['试剑台', '破甲与集火', ['boss_wall', 'boss_spirit_wall', 'boss_archers']],
  ['灵石营', '治疗与护盾压制', ['boss_oil_furnace', 'boss_shield_stack', 'boss_warden']],
  ['劫灰原', '速攻与灵伤', ['boss_raiders', 'boss_spirit_wall', 'boss_oil']],
  ['歇马驿', '双医与后排突袭', ['boss_oil_furnace', 'boss_archers', 'boss_raiders']],
  ['二重天阙', '群控与驱散', ['boss_chaos_rite', 'boss_warden', 'boss_shield_stack']],
  ['内层回廊', '叠盾与灵阵', ['boss_shield_stack', 'boss_spirit_wall', 'boss_wall']],
  ['传功殿', '混合输出与队伍续航', ['boss_warden', 'boss_oil_furnace', 'boss_chaos_rite']],
  ['劫域门', '多种解法的综合挑战', ['boss_warden', 'boss_shield_stack', 'boss_spirit_wall']],
] as const;

/** 地区开放定义与剧情阅读分离；旧节点只作为首批遭遇/解锁底稿。 */
export const WORLD_REGIONS = REGIONS.map(([name, theme, dangerBosses], index) => {
  const order = index + 1;
  const content = getChapterByOrder(order)!;
  return { order, name, theme, dangerBosses: [...dangerBosses], prerequisite: index || null,
    backgroundNodeId: content.nodes[0]!.id, unlocks: content.unlocksOnClear as readonly ContentUnlock[] };
});

function legacyClears(state: Pick<PlayerState, 'chapterCleared'>) {
  const n = Number.isFinite(state.chapterCleared) ? Math.max(0, Math.floor(state.chapterCleared)) : 0;
  return WORLD_REGIONS.filter(region => region.order <= n).map(region => region.order);
}
function fallbackWorld(state: Pick<PlayerState, 'chapterCleared'>): WorldProgress {
  const clearedRegions = legacyClears(state);
  return { schema: 1, selectedRegion: Math.min(WORLD_REGIONS.length, clearedRegions.length + 1),
    selectedDanger: 0, clearedRegions, dangerClears: {}, recentEvents: [] };
}
export function normalizeWorldProgress(raw: unknown, state: Pick<PlayerState, 'chapterCleared'>): WorldProgress {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallbackWorld(state);
  const value = raw as Partial<WorldProgress>;
  if (value.schema !== 1 || !Array.isArray(value.clearedRegions)) return fallbackWorld(state);
  const clearedRegions = [...new Set(value.clearedRegions.filter(order => Number.isInteger(order) && WORLD_REGIONS.some(region => region.order === order)))].sort((a, b) => a - b);
  const dangerClears: Record<string, number> = {};
  if (value.dangerClears && typeof value.dangerClears === 'object' && !Array.isArray(value.dangerClears)) {
    for (const region of clearedRegions) {
      const level = value.dangerClears[region];
      if (Number.isInteger(level) && level >= 0 && level <= REGION_DANGER_MAX) dangerClears[region] = level;
    }
  }
  const isOpen = (order: number) => {
    const region = WORLD_REGIONS.find(region => region.order === order);
    return !!region && (region.prerequisite == null || clearedRegions.includes(region.prerequisite));
  };
  const frontier = WORLD_REGIONS.find(region => !clearedRegions.includes(region.order) && isOpen(region.order))?.order ?? WORLD_REGIONS.length;
  const selectedRegion = Number.isInteger(value.selectedRegion) && isOpen(value.selectedRegion!) ? value.selectedRegion! : frontier;
  const selectedDanger = Number.isInteger(value.selectedDanger) && value.selectedDanger! >= 0 &&
    value.selectedDanger! <= Math.min(REGION_DANGER_MAX, (dangerClears[selectedRegion] ?? 0) + 1) &&
    (value.selectedDanger === 0 || clearedRegions.includes(selectedRegion)) ? value.selectedDanger! : 0;
  const recentEvents = Array.isArray(value.recentEvents) ? value.recentEvents.filter(event =>
    event && typeof event.id === 'string' && typeof event.text === 'string' && Number.isInteger(event.region) &&
    WORLD_REGIONS.some(region => region.order === event.region)).slice(-12).map(event => ({
      id: event.id.slice(0, 100), region: event.region, text: event.text.slice(0, 300),
    })) : [];
  return { schema: 1, selectedRegion, selectedDanger, clearedRegions, dangerClears, recentEvents };
}
export function worldView(state: PlayerState): WorldProgress {
  return normalizeWorldProgress(state.worldProgress, state);
}
export function worldRegionOpen(state: PlayerState, order: number): boolean {
  const region = WORLD_REGIONS.find(region => region.order === order);
  return !!region && (region.prerequisite == null || worldView(state).clearedRegions.includes(region.prerequisite));
}
export function worldFrontier(state: PlayerState): number {
  const view = worldView(state);
  return WORLD_REGIONS.find(region => worldRegionOpen(state, region.order) && !view.clearedRegions.includes(region.order))?.order ?? WORLD_REGIONS.length;
}
export function worldDifficultyOpen(state: PlayerState, order: number, danger: number): boolean {
  if (!Number.isInteger(danger) || danger < 0 || danger > REGION_DANGER_MAX || !worldRegionOpen(state, order)) return false;
  const view = worldView(state);
  return danger === 0 || view.clearedRegions.includes(order) && danger <= (view.dangerClears[order] ?? 0) + 1;
}
export function selectWorldRegion(state: PlayerState, order: number, danger = 0): PlayerState | null {
  if (state.battleSession?.phase === 'running' || !worldDifficultyOpen(state, order, danger)) return null;
  return { ...state, regionChallenge: undefined, worldProgress: { ...worldView(state), selectedRegion: order, selectedDanger: danger } };
}
/** 兼容投影，不参与新世界的开放判断。 */
export function contiguousRegionClears(clearedRegions: readonly number[]): number {
  let order = 0;
  while (clearedRegions.includes(order + 1) && order < CHAPTERS.length) order++;
  return order;
}
export function adventureProgressLabel(state: PlayerState): string {
  const view = worldView(state);
  const region = WORLD_REGIONS.find(region => region.order === view.selectedRegion)!;
  return `${region.name} · 已通地区 ${view.clearedRegions.length}/${WORLD_REGIONS.length}${view.selectedDanger ? ` · 险境${view.selectedDanger}` : ''}`;
}
