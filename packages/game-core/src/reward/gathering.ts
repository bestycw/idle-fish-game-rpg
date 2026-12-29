import { grantItems } from '../items/grants.js';
import type { PlayerState } from '../shared/types.js';

export const GATHER_HOUR = 3_600_000;
export const GATHER_CAP = 12;
export const GATHER_MILESTONES = [12, 24, 48] as const;
export const HERB_ID = 'mat_herb_mist';

export const GATHER_ROUTES = [
  { id: 'balanced', name: '山野巡采', hint: '灵草、淬灵石与碎片兼顾' },
  { id: 'herbs', name: '灵圃寻药', hint: '灵草为主，培养替补伙伴' },
  { id: 'ore', name: '深山探矿', hint: '淬灵石为主，强化与洗练' },
  { id: 'salvage', name: '古战场拾荒', hint: '装备碎片为主，定向补件' },
] as const;
export type GatherRoute = typeof GATHER_ROUTES[number]['id'];
export type Gathering = { since: number; hours: number; route?: GatherRoute; pendingRoute?: GatherRoute };
const validRoute = (value: unknown): value is GatherRoute => GATHER_ROUTES.some(route => route.id === value);

/** 仅保存上次结清的时间边界与累计有效工时，不保存可领取的资源副本。 */
export function normalizeGathering(value?: Gathering): Gathering | undefined {
  if (!value || !Number.isSafeInteger(value.since) || value.since <= 0 ||
    !Number.isSafeInteger(value.hours) || value.hours < 0 || value.hours > Math.floor(value.since / GATHER_HOUR)) return;
  return { since: value.since, hours: value.hours,
    ...(validRoute(value.route) && value.route !== 'balanced' ? { route: value.route } : {}),
    ...(validRoute(value.pendingRoute) ? { pendingRoute: value.pendingRoute } : {}) };
}

// 用累计产出之差核账：跨门槛、分次领与合并领一致，不回溯加成。
function totals(hours: number, route: GatherRoute = 'balanced') {
  if (route === 'herbs') return { herbs: 2 * hours + Math.floor(Math.max(0, hours - GATHER_MILESTONES[0]) / 4),
    stones: Math.floor(hours / 12), fragments: 0 };
  if (route === 'ore') return { herbs: Math.floor(hours / 3), stones: Math.floor(hours / 2) +
    Math.floor(Math.max(0, hours - GATHER_MILESTONES[2]) / 6), fragments: 0 };
  if (route === 'salvage') return { herbs: Math.floor(hours / 4), stones: Math.floor(hours / 12), fragments: Math.floor(hours / 2) };
  return {
    herbs: hours + Math.floor(Math.max(0, hours - GATHER_MILESTONES[0]) / 4),
    stones: Math.floor(hours / 4) + Math.floor(Math.max(0, hours - GATHER_MILESTONES[2]) / 12),
    fragments: Math.floor(hours / 6),
  };
}

export function gatheringRouteYield(route: GatherRoute, hours = 0) {
  if (!validRoute(route) || !Number.isSafeInteger(hours) || hours < 0) return { herbs: 0, stones: 0, fragments: 0 };
  const before = totals(hours, route), after = totals(hours + GATHER_CAP, route);
  return { herbs: after.herbs - before.herbs, stones: after.stones - before.stones, fragments: after.fragments - before.fragments };
}

export function gatheringView(player: PlayerState, now = Date.now()) {
  const job = normalizeGathering(player.gathering);
  const hours = job?.hours ?? 0;
  const blocked = !Number.isSafeInteger(now) || now <= 0 || !!job && now < job.since;
  const elapsed = job && !blocked ? now - job.since : 0;
  const ready = Math.min(GATHER_CAP, Math.floor(elapsed / GATHER_HOUR));
  const full = ready === GATHER_CAP;
  const route = job?.route ?? 'balanced';
  const before = totals(hours, route), after = totals(hours + ready, route);
  return {
    active: !!job, blocked, full, hours, ready, route, pendingRoute: job?.pendingRoute,
    nextMs: full || blocked || !job ? 0 : GATHER_HOUR - elapsed % GATHER_HOUR,
    herbs: after.herbs - before.herbs, stones: after.stones - before.stones,
    fragments: after.fragments - before.fragments,
  };
}

/** 切换只安排下一轮，当前已累计的产出始终按旧路线结算。再次选择可改回。 */
export function chooseGatheringRoute(player: PlayerState, route: GatherRoute, now = Date.now()): PlayerState {
  if (!validRoute(route) || player.battleSession || gatheringView(player, now).blocked) return player;
  const started = player.gathering ? player : startGathering(player, now);
  const job = normalizeGathering(started.gathering);
  if (!job) return player;
  if (!player.gathering) return { ...started, gathering: { ...job, ...(route !== 'balanced' ? { route } : {}) } };
  if ((job.pendingRoute ?? job.route ?? 'balanced') === route) return player;
  const { pendingRoute: _old, ...current } = job;
  return { ...player, gathering: { ...current, ...(route !== (job.route ?? 'balanced') ? { pendingRoute: route } : {}) } };
}

export function startGathering(player: PlayerState, now = Date.now()): PlayerState {
  if (player.battleSession || player.gathering || gatheringView(player, now).blocked) return player;
  return { ...player, gathering: { since: now, hours: 0 } };
}

export function collectGathering(player: PlayerState, now = Date.now()): PlayerState {
  const job = player.gathering;
  if (!job || player.battleSession) return player;
  const view = gatheringView(player, now);
  if (!view.ready) return player;
  const result = grantItems(player, [
    { itemId: HERB_ID, count: view.herbs },
    { itemId: 'enhance_stone', count: view.stones },
    { itemId: 'equipment_fragments', count: view.fragments },
  ]);
  if (!result.ok || ![result.state.materials?.[HERB_ID], result.state.enhanceStones ?? 0,
    result.state.equipmentFragments ?? 0].every(Number.isSafeInteger)) return player;
  return { ...result.state, gathering: {
    since: view.full ? now : job.since + view.ready * GATHER_HOUR,
    hours: job.hours + view.ready,
    ...((view.pendingRoute ?? view.route) !== 'balanced' ? { route: view.pendingRoute ?? view.route } : {}),
  } };
}
