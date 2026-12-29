import type { BattleState, EquipSlot, PlayerState } from '../shared/types.js';

export type HookDisposer = () => void;

export interface SaveMigrateHookMeta {
  loadedVersion: number;
}

export interface BattleCreateHookContext {
  encounterId: string;
  seed: number;
}

export interface BattleSettledHookContext {
  before: PlayerState;
  after: PlayerState;
  battle: BattleState;
}

export interface EconomyTransactHookContext {
  before: PlayerState;
  after: PlayerState;
  cost: readonly { itemId: string; count: number }[];
  gain: readonly { itemId: string; count: number }[];
}

export interface ExpeditionHookContext {
  stage: 'start' | 'node' | 'finish';
  state: PlayerState;
  realmId: string;
  outcome?: 'cleared' | 'retreated' | 'defeated';
}

export interface DynamicMarketOffer {
  id: string;
  kind: 'item' | 'aspect_shard' | 'equipment';
  title: string;
  subtitle: string;
  goldCost: number;
  maxStock: number;
  itemId?: string;
  itemCount?: number;
  aspectId?: string;
  equipSlot?: EquipSlot;
  equipLevel?: number;
}

export interface CaveMarketProviderContext {
  day: string;
  refreshCount: number;
}

export type SaveMigrateHook = (state: PlayerState, meta: SaveMigrateHookMeta) => PlayerState;
export type BattleCreateHook = (state: BattleState, ctx: BattleCreateHookContext) => void;
export type BattleSettledHook = (ctx: BattleSettledHookContext) => PlayerState;
export type EconomyTransactHook = (ctx: EconomyTransactHookContext) => void;
export type ExpeditionEventHook = (ctx: ExpeditionHookContext) => PlayerState;
export type CaveMarketOfferProvider = (
  state: PlayerState,
  ctx: CaveMarketProviderContext,
) => DynamicMarketOffer[];

interface HookEntry<Fn> {
  id: string;
  priority: number;
  fn: Fn;
}

function insertOrdered<Fn>(list: HookEntry<Fn>[], entry: HookEntry<Fn>): HookDisposer {
  const existing = list.findIndex((e) => e.id === entry.id);
  if (existing >= 0) list[existing] = entry;
  else list.push(entry);
  list.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  return () => {
    const idx = list.findIndex((e) => e.id === entry.id);
    if (idx >= 0) list.splice(idx, 1);
  };
}

const saveMigrateHooks: HookEntry<SaveMigrateHook>[] = [];
const battleCreateHooks: HookEntry<BattleCreateHook>[] = [];
const battleSettledHooks: HookEntry<BattleSettledHook>[] = [];
const economyTransactHooks: HookEntry<EconomyTransactHook>[] = [];
const expeditionEventHooks: HookEntry<ExpeditionEventHook>[] = [];
const caveMarketOfferProviders: HookEntry<CaveMarketOfferProvider>[] = [];

export function addSaveMigrateHook(id: string, fn: SaveMigrateHook, priority = 100): HookDisposer {
  return insertOrdered(saveMigrateHooks, { id, priority, fn });
}

export function addBattleCreateHook(id: string, fn: BattleCreateHook, priority = 100): HookDisposer {
  return insertOrdered(battleCreateHooks, { id, priority, fn });
}

export function addBattleSettledHook(id: string, fn: BattleSettledHook, priority = 100): HookDisposer {
  return insertOrdered(battleSettledHooks, { id, priority, fn });
}

export function addEconomyTransactHook(id: string, fn: EconomyTransactHook, priority = 100): HookDisposer {
  return insertOrdered(economyTransactHooks, { id, priority, fn });
}

export function addExpeditionEventHook(id: string, fn: ExpeditionEventHook, priority = 100): HookDisposer {
  return insertOrdered(expeditionEventHooks, { id, priority, fn });
}

export function addCaveMarketOfferProvider(
  id: string,
  fn: CaveMarketOfferProvider,
  priority = 100,
): HookDisposer {
  return insertOrdered(caveMarketOfferProviders, { id, priority, fn });
}

/**
 * 所有生命周期钩子均做异常隔离（单插件报错绝不阻断核心主循环）。
 */
export function runSaveMigrateHooks(state: PlayerState, meta: SaveMigrateHookMeta): PlayerState {
  let next = state;
  for (const entry of [...saveMigrateHooks]) {
    try {
      const candidate = entry.fn(next, meta);
      if (candidate && typeof candidate === 'object') next = candidate;
    } catch {
      // isolate plugin hook failure
    }
  }
  return next;
}

export function runBattleCreateHooks(state: BattleState, ctx: BattleCreateHookContext): void {
  for (const entry of [...battleCreateHooks]) {
    try {
      entry.fn(state, ctx);
    } catch {
      // isolate plugin hook failure
    }
  }
}

export function runBattleSettledHooks(ctx: BattleSettledHookContext): PlayerState {
  let current = ctx.after;
  for (const entry of [...battleSettledHooks]) {
    try {
      const candidate = entry.fn({ ...ctx, after: current });
      if (candidate && typeof candidate === 'object') current = candidate;
    } catch {
      // isolate plugin hook failure
    }
  }
  return current;
}

export function runEconomyTransactHooks(ctx: EconomyTransactHookContext): void {
  for (const entry of [...economyTransactHooks]) {
    try {
      entry.fn(ctx);
    } catch {
      // isolate plugin hook failure
    }
  }
}

export function runExpeditionEventHooks(ctx: ExpeditionHookContext): PlayerState {
  let current = ctx.state;
  for (const entry of [...expeditionEventHooks]) {
    try {
      const candidate = entry.fn({ ...ctx, state: current });
      if (candidate && typeof candidate === 'object') current = candidate;
    } catch {
      // isolate plugin hook failure
    }
  }
  return current;
}

export function runCaveMarketOfferProviders(
  state: PlayerState,
  ctx: CaveMarketProviderContext,
): DynamicMarketOffer[] {
  const out: DynamicMarketOffer[] = [];
  for (const entry of [...caveMarketOfferProviders]) {
    try {
      const extra = entry.fn(state, ctx);
      if (Array.isArray(extra)) out.push(...extra);
    } catch {
      // isolate plugin hook failure
    }
  }
  return out;
}

export function getLifecycleHookCounts() {
  return {
    saveMigrate: saveMigrateHooks.length,
    battleCreate: battleCreateHooks.length,
    battleSettled: battleSettledHooks.length,
    economyTransact: economyTransactHooks.length,
    expeditionEvent: expeditionEventHooks.length,
    caveMarketProviders: caveMarketOfferProviders.length,
  };
}
