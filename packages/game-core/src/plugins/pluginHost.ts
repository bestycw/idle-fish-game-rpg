import type { SkillEffectKind } from '../shared/types.js';
import {
  listBusRules,
  registerBusRule,
  unregisterBusRule,
  type CombatBusRule,
} from '../combat/ruleBus.js';
import {
  registerSkillEffect,
  unregisterSkillEffect,
  type SkillEffectHandler,
} from '../combat/effectRegistry.js';
import {
  registerStatusTick,
  unregisterStatusTick,
  type StatusTickHandler,
  type StatusTickKind,
} from '../combat/tickRegistry.js';
import { registerT3, unregisterT3, type T3Def } from '../equipment/catalog/t3.js';
import {
  EXPEDITION_REALMS,
  registerExpeditionRealm,
  unregisterExpeditionRealm,
  type ExpeditionRealmDef,
} from '../expedition/realms.js';
import {
  EXPEDITION_BLESSINGS,
  registerExpeditionBlessing,
  unregisterExpeditionBlessing,
  type ExpeditionBlessingDef,
  type ExpeditionBlessingInput,
} from '../expedition/blessings.js';
import {
  SOUL_ASPECT_REGISTRY,
  registerSoulAspect,
  unregisterSoulAspect,
  type SoulAspectDef,
} from '../character/soulAspects.js';
import {
  SIGNATURE_ASPECT_OVERDRIVES,
  registerSignatureAspectOverdrive,
  unregisterSignatureAspectOverdrive,
  type SignatureAspectOverdriveDef,
} from '../character/signatureAspects.js';
import {
  addBattleCreateHook,
  addBattleSettledHook,
  addCaveMarketOfferProvider,
  addEconomyTransactHook,
  addExpeditionEventHook,
  addSaveMigrateHook,
  getLifecycleHookCounts,
  type BattleCreateHook,
  type BattleSettledHook,
  type CaveMarketOfferProvider,
  type EconomyTransactHook,
  type ExpeditionEventHook,
  type HookDisposer,
  type SaveMigrateHook,
} from './lifecycleHooks.js';

export interface PluginContext {
  readonly pluginId: string;
  registerBusRule: (rule: CombatBusRule) => void;
  registerSkillEffect: (kind: SkillEffectKind, handler: SkillEffectHandler) => void;
  registerStatusTick: (kind: StatusTickKind, handler: StatusTickHandler) => void;
  registerT3: (def: T3Def) => void;
  registerExpeditionRealm: (def: ExpeditionRealmDef) => void;
  registerExpeditionBlessing: (def: ExpeditionBlessingInput) => void;
  registerSoulAspect: (def: SoulAspectDef, overdrive?: SignatureAspectOverdriveDef) => void;
  onSaveMigrate: (hook: SaveMigrateHook, priority?: number) => void;
  onBattleCreate: (hook: BattleCreateHook, priority?: number) => void;
  onBattleSettled: (hook: BattleSettledHook, priority?: number) => void;
  onEconomyTransact: (hook: EconomyTransactHook, priority?: number) => void;
  onExpeditionEvent: (hook: ExpeditionEventHook, priority?: number) => void;
  registerCaveMarketOfferProvider: (provider: CaveMarketOfferProvider, priority?: number) => void;
}

export interface GamePlugin {
  id: string;
  name: string;
  version: string;
  description?: string;
  builtin?: boolean;
  dependencies?: readonly string[];
  setup: (ctx: PluginContext) => void | (() => void);
}

export interface InstalledPluginMeta {
  id: string;
  name: string;
  version: string;
  description?: string;
  builtin: boolean;
  dependencies: readonly string[];
  registrations: number;
  installedAt: number;
}

interface InstalledRecord {
  plugin: GamePlugin;
  meta: InstalledPluginMeta;
  disposers: HookDisposer[];
}

const installed = new Map<string, InstalledRecord>();

export function isPluginInstalled(pluginId: string): boolean {
  return installed.has(pluginId);
}

export function listInstalledPlugins(): InstalledPluginMeta[] {
  return [...installed.values()].map((r) => ({ ...r.meta }));
}

/**
 * 安装游戏插件：
 * - 自动校验依赖插件是否已就绪；
 * - 记录该插件注册的所有规则、内容与生命周期钩子，卸载时 100% 干净回滚；
 * - 同 ID 重复安装会先安全卸载旧版再装新版（支持热重载/测试隔离）。
 */
export function registerPlugin(plugin: GamePlugin): { ok: boolean; message: string } {
  if (!plugin?.id || typeof plugin.setup !== 'function') {
    return { ok: false, message: '非法插件定义：缺少 id 或 setup 函数。' };
  }
  const missingDeps = (plugin.dependencies ?? []).filter((dep) => !installed.has(dep));
  if (missingDeps.length > 0) {
    return { ok: false, message: `插件【${plugin.id}】缺少前置依赖：${missingDeps.join('、')}` };
  }
  if (installed.has(plugin.id)) {
    unregisterPlugin(plugin.id);
  }

  const disposers: HookDisposer[] = [];
  let seq = 0;
  const hookId = (prefix: string) => `${plugin.id}:${prefix}:${++seq}`;

  const ctx: PluginContext = {
    pluginId: plugin.id,
    registerBusRule(rule) {
      registerBusRule(rule);
      disposers.push(() => {
        unregisterBusRule(rule.id);
      });
    },
    registerSkillEffect(kind, handler) {
      registerSkillEffect(kind, handler);
      disposers.push(() => {
        unregisterSkillEffect(kind);
      });
    },
    registerStatusTick(kind, handler) {
      registerStatusTick(kind, handler);
      disposers.push(() => {
        unregisterStatusTick(kind);
      });
    },
    registerT3(def) {
      registerT3(def);
      disposers.push(() => {
        unregisterT3(def.id);
      });
    },
    registerExpeditionRealm(def) {
      registerExpeditionRealm(def);
      disposers.push(() => {
        unregisterExpeditionRealm(def.id);
      });
    },
    registerExpeditionBlessing(def) {
      registerExpeditionBlessing(def);
      disposers.push(() => {
        unregisterExpeditionBlessing(def.id);
      });
    },
    registerSoulAspect(def, overdrive) {
      registerSoulAspect(def);
      disposers.push(() => {
        unregisterSoulAspect(def.id);
      });
      if (overdrive) {
        registerSignatureAspectOverdrive(overdrive);
        disposers.push(() => {
          unregisterSignatureAspectOverdrive(overdrive.aspectId);
        });
      }
    },
    onSaveMigrate(hook, priority) {
      disposers.push(addSaveMigrateHook(hookId('save_migrate'), hook, priority));
    },
    onBattleCreate(hook, priority) {
      disposers.push(addBattleCreateHook(hookId('battle_create'), hook, priority));
    },
    onBattleSettled(hook, priority) {
      disposers.push(addBattleSettledHook(hookId('battle_settled'), hook, priority));
    },
    onEconomyTransact(hook, priority) {
      disposers.push(addEconomyTransactHook(hookId('economy_tx'), hook, priority));
    },
    onExpeditionEvent(hook, priority) {
      disposers.push(addExpeditionEventHook(hookId('expedition'), hook, priority));
    },
    registerCaveMarketOfferProvider(provider, priority) {
      disposers.push(addCaveMarketOfferProvider(hookId('market'), provider, priority));
    },
  };

  try {
    const customCleanup = plugin.setup(ctx);
    if (typeof customCleanup === 'function') {
      disposers.push(customCleanup);
    }
  } catch (err) {
    // 安装中途异常时自动回滚已注册项，保证引擎无半残状态
    for (let i = disposers.length - 1; i >= 0; i -= 1) {
      try {
        disposers[i]!();
      } catch {
        // ignore rollback error
      }
    }
    return {
      ok: false,
      message: `插件【${plugin.id}】初始化失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }

  installed.set(plugin.id, {
    plugin,
    meta: {
      id: plugin.id,
      name: plugin.name,
      version: plugin.version,
      description: plugin.description,
      builtin: Boolean(plugin.builtin),
      dependencies: [...(plugin.dependencies ?? [])],
      registrations: disposers.length,
      installedAt: Date.now(),
    },
    disposers,
  });

  return { ok: true, message: `已安装插件【${plugin.name} v${plugin.version}】。` };
}

/** 卸载插件并反向回收该插件注册的全部规则、内容与钩子（若被其他插件依赖则阻止卸载）。 */
export function unregisterPlugin(pluginId: string): { ok: boolean; message: string } {
  const record = installed.get(pluginId);
  if (!record) return { ok: false, message: `未安装插件：${pluginId}` };
  const dependents = [...installed.values()]
    .filter((r) => r.meta.id !== pluginId && r.meta.dependencies.includes(pluginId))
    .map((r) => r.meta.id);
  if (dependents.length > 0) {
    return { ok: false, message: `无法卸载【${pluginId}】，仍被依赖：${dependents.join('、')}` };
  }
  for (let i = record.disposers.length - 1; i >= 0; i -= 1) {
    try {
      record.disposers[i]!();
    } catch {
      // ignore teardown errors
    }
  }
  installed.delete(pluginId);
  return { ok: true, message: `已卸载插件【${record.meta.name}】。` };
}

/** 清理全部非内置自定义插件（供测试隔离或重置环境使用）。 */
export function resetCustomPlugins(): void {
  const customIds = [...installed.values()]
    .filter((r) => !r.meta.builtin)
    .map((r) => r.meta.id)
    .reverse();
  for (const id of customIds) {
    unregisterPlugin(id);
  }
}

export function inspectPluginDiagnostics() {
  return {
    plugins: listInstalledPlugins(),
    hooks: getLifecycleHookCounts(),
    registries: {
      busRules: listBusRules().length,
      expeditionRealms: EXPEDITION_REALMS.length,
      expeditionBlessings: EXPEDITION_BLESSINGS.length,
      soulAspects: SOUL_ASPECT_REGISTRY.length,
      signatureOverdrives: SIGNATURE_ASPECT_OVERDRIVES.length,
    },
  };
}
