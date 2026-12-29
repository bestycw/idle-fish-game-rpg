import {
  DESTINY_DUOS,
  DESTINY_DUOS_PLUGIN,
  getSoulAspectDef,
  getTemplate,
  inspectPluginDiagnostics,
  isPluginInstalled,
  registerPlugin,
  unregisterPlugin,
  type BattleState,
  type PlayerState,
} from '@moyu/game-core';
import { useSyncExternalStore, type ReactNode } from 'react';
import { InfoTip } from '@/components/game/InfoTip';

export interface UiSettingsSectionContribution {
  id: string;
  title: string;
  order?: number;
  render: (ctx: {
    player: PlayerState;
    pushNotice: (msg: string) => void;
    refreshUi: () => void;
  }) => ReactNode;
}

export interface UiCodexTabContribution {
  id: string;
  label: string;
  order?: number;
  render: (ctx: {
    player: PlayerState;
    pushNotice: (msg: string) => void;
  }) => ReactNode;
}

export interface UiBattleBadgeContribution {
  id: string;
  render: (battle: BattleState) => ReactNode;
}

export interface WebUiPlugin {
  id: string;
  name: string;
  version: string;
  settingsSections?: UiSettingsSectionContribution[];
  codexTabs?: UiCodexTabContribution[];
  battleBadges?: UiBattleBadgeContribution[];
}

interface UiPluginSnapshot {
  plugins: WebUiPlugin[];
  settingsSections: UiSettingsSectionContribution[];
  codexTabs: UiCodexTabContribution[];
  battleBadges: UiBattleBadgeContribution[];
  rev: number;
}

const uiPlugins = new Map<string, WebUiPlugin>();
const listeners = new Set<() => void>();
let rev = 0;

function computeSnapshot(): UiPluginSnapshot {
  const plugins = [...uiPlugins.values()];
  const settingsSections = plugins
    .flatMap((p) => p.settingsSections ?? [])
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id));
  const codexTabs = plugins
    .flatMap((p) => p.codexTabs ?? [])
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id));
  const battleBadges = plugins.flatMap((p) => p.battleBadges ?? []);
  return { plugins, settingsSections, codexTabs, battleBadges, rev };
}

let cachedSnapshot = computeSnapshot();

function notify(): void {
  rev += 1;
  cachedSnapshot = computeSnapshot();
  for (const fn of listeners) fn();
}

export function registerUiPlugin(plugin: WebUiPlugin): () => void {
  uiPlugins.set(plugin.id, plugin);
  notify();
  return () => {
    unregisterUiPlugin(plugin.id);
  };
}

export function unregisterUiPlugin(pluginId: string): boolean {
  const ok = uiPlugins.delete(pluginId);
  if (ok) notify();
  return ok;
}

export function useUiPlugins(): UiPluginSnapshot {
  return useSyncExternalStore(
    (onStoreChange) => {
      listeners.add(onStoreChange);
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    () => cachedSnapshot,
  );
}

// ─── 内置 UI 插件：插件诊断面板 + 宿命合击图鉴页签 ──────────────────────────────────

registerUiPlugin({
  id: 'ui_builtin_diagnostics',
  name: '核心插件与钩子诊断',
  version: '1.0.0',
  settingsSections: [
    {
      id: 'sec_plugin_diagnostics',
      title: '插件与扩展钩子诊断',
      order: 80,
      render({ pushNotice, refreshUi }) {
        const diag = inspectPluginDiagnostics();
        const duoEnabled = isPluginInstalled(DESTINY_DUOS_PLUGIN.id);
        return (
          <details className="rounded-lg border border-border/60 px-2.5 py-2 text-xs">
            <summary className="flex cursor-pointer items-center justify-between gap-2 font-medium text-stone-300 hover:text-amber-200">
              <span>扩展插件与诊断</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                规则 {diag.registries.busRules} · 法相 {diag.registries.soulAspects} · {duoEnabled ? '合击已启' : '合击停用'}
              </span>
            </summary>
            <div className="mt-2.5 space-y-2 border-t border-white/[0.06] pt-2">
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px] text-muted-foreground">
                <span className="rounded bg-muted px-1.5 py-0.5">开战钩子 {diag.hooks.battleCreate}</span>
                <span className="rounded bg-muted px-1.5 py-0.5">存档迁移 {diag.hooks.saveMigrate}</span>
                <span className="rounded bg-muted px-1.5 py-0.5">经济审计 {diag.hooks.economyTransact}</span>
                <span className="rounded bg-muted px-1.5 py-0.5">坊市货源 {diag.hooks.caveMarketProviders}</span>
              </div>
              <div className="flex items-center justify-between rounded border border-border/60 bg-background/60 px-2 py-1.5">
                <div>
                  <span className="font-medium">{DESTINY_DUOS_PLUGIN.name}</span>
                  <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                    v{DESTINY_DUOS_PLUGIN.version}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const res = duoEnabled
                      ? unregisterPlugin(DESTINY_DUOS_PLUGIN.id)
                      : registerPlugin(DESTINY_DUOS_PLUGIN);
                    refreshUi();
                    pushNotice(res.message);
                  }}
                  className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                    duoEnabled
                      ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200'
                      : 'border-border text-muted-foreground'
                  }`}
                >
                  {duoEnabled ? '已启用' : '已停用'}
                </button>
              </div>
            </div>
          </details>
        );
      },
    },
  ],
  codexTabs: [
    {
      id: 'tab_destiny_duos',
      label: `宿命合击 (${DESTINY_DUOS.length})`,
      order: 60,
      render() {
        const active = isPluginInstalled(DESTINY_DUOS_PLUGIN.id);
        return (
          <section className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
            {DESTINY_DUOS.map((duo) => {
              const pair = `${getTemplate(duo.bodyId)?.name ?? duo.bodyId} + ${getSoulAspectDef(duo.aspectId)?.name ?? duo.aspectId}`;
              return (
                <div
                  key={duo.id}
                  className={`flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs ${active ? '' : 'opacity-50'}`}
                >
                  <InfoTip
                    label={<strong className="font-display text-sm text-amber-200">✦ {duo.title}</strong>}
                    title={`宿命合击 · ${duo.title}`}
                    tone="rose"
                    body={duo.blurb}
                    meta={`触发组合：${pair}${active ? '' : '（插件未启用）'}`}
                  />
                  <span className="rounded bg-white/[0.06] px-2 py-0.5 text-[11px] text-amber-200/90">
                    {pair}
                  </span>
                </div>
              );
            })}
          </section>
        );
      },
    },
  ],
});
