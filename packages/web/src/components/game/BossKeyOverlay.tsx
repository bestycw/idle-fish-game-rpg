import { useEffect, useRef, useState } from 'react';

/**
 * 摸鱼老板键（Alt+B）：一键伪装为极简研发技术文档页，不中断后台挂机与状态。
 * 隐秘①：界面完全不作游戏提示——停留 ≥20 秒切回暗蓄【暗度陈仓】；
 * 点击接口表 Timeout 列可在老板眼皮底下静默吐纳、压降劫气、收悟道印（日限 3 次）。
 */
export function BossKeyOverlay({
  statusSummary,
  onSilentAction,
  onExit,
}: {
  statusSummary: string;
  onSilentAction?: (action: 'cultivate' | 'pacify' | 'seal') => string | void;
  onExit: (elapsedSec: number) => void;
}) {
  const openedAtRef = useRef<number>(Date.now());
  const [diagStatus, setDiagStatus] = useState<string>('healthy');

  useEffect(() => {
    openedAtRef.current = Date.now();
  }, []);

  const triggerRow = (action: 'cultivate' | 'pacify' | 'seal') => {
    const res = onSilentAction?.(action);
    if (res) setDiagStatus(res);
  };

  const handleClose = () => {
    const elapsedSec = Math.max(0, Math.floor((Date.now() - openedAtRef.current) / 1000));
    onExit(elapsedSec);
  };

  return (
    <div
      className="fixed inset-0 z-[9999] overflow-y-auto !bg-white !text-slate-800"
      style={{
        backgroundColor: '#ffffff',
        color: '#1e293b',
        ['--foreground' as string]: '#1e293b',
        ['--muted-foreground' as string]: '#64748b',
      }}
      role="dialog"
      aria-label="技术文档视图"
    >
      <div className="mx-auto max-w-4xl px-4 py-6 font-sans !text-slate-800 sm:px-6 sm:py-8">
        <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-4">
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-xs !text-slate-500">docs/architecture/q4-service-gateway-rfc.md</p>
            <h1 className="mt-1 text-lg font-semibold !text-slate-900 sm:text-xl">Q4 服务网关幂等性与状态同步设计评审 v2.4</h1>
          </div>
          <button
            type="button"
            onClick={handleClose}
            title="返回（快捷键 Alt+B / Option+B）"
            className="shrink-0 rounded border border-slate-300 px-2.5 py-1.5 font-mono text-[11px] !text-slate-700 hover:!text-slate-900"
          >
            rev.2409
          </button>
        </header>

        <article className="mt-5 space-y-5 text-sm leading-relaxed !text-slate-700 sm:mt-6">
          <section>
            <h2 className="text-base font-semibold !text-slate-900">1. 背景与目标</h2>
            <p className="mt-2 !text-slate-700">
              针对高并发短会话场景下的幂等扣减与快照一致性问题，本文档约定统一事务账本（Ledger）前置校验规范，
              确保所有多资源原子扣费在任一项不足时整体回滚，不出现部分扣减或负余额漂移。
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold !text-slate-900">2. 核心接口约定</h2>
            <div className="mt-2 overflow-x-auto rounded border border-slate-200">
              <table className="w-full text-left font-mono text-[11px] !text-slate-800 sm:text-xs">
                <thead className="bg-slate-100 !text-slate-900">
                  <tr>
                    <th className="whitespace-nowrap px-2 py-2 font-semibold sm:px-3">Endpoint</th>
                    <th className="hidden whitespace-nowrap px-2 py-2 font-semibold sm:table-cell sm:px-3">Method</th>
                    <th className="whitespace-nowrap px-2 py-2 font-semibold sm:px-3">Idempotency</th>
                    <th className="whitespace-nowrap px-2 py-2 text-right font-semibold sm:px-3 sm:text-left">Timeout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white !text-slate-800">
                  <tr>
                    <td className="max-w-[148px] truncate whitespace-nowrap px-2 py-2 sm:max-w-none sm:px-3">/api/v2/ledger/transact</td>
                    <td className="hidden whitespace-nowrap px-2 py-2 sm:table-cell sm:px-3">POST</td>
                    <td className="whitespace-nowrap px-2 py-2 sm:px-3">X-Req-Id</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right sm:px-3 sm:text-left">
                      <button
                        type="button"
                        onClick={() => triggerRow('cultivate')}
                        title="SLA probe: click to ping"
                        className="min-h-[30px] cursor-pointer px-1 font-mono !text-slate-800 underline decoration-dotted decoration-slate-300 underline-offset-4 transition hover:!text-slate-950"
                      >
                        800ms
                      </button>
                    </td>
                  </tr>
                  <tr>
                    <td className="max-w-[148px] truncate whitespace-nowrap px-2 py-2 sm:max-w-none sm:px-3">/api/v2/session/checkpoint</td>
                    <td className="hidden whitespace-nowrap px-2 py-2 sm:table-cell sm:px-3">PUT</td>
                    <td className="whitespace-nowrap px-2 py-2 sm:px-3">monotonic seq</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right sm:px-3 sm:text-left">
                      <button
                        type="button"
                        onClick={() => triggerRow('pacify')}
                        title="SLA probe: click to ping"
                        className="min-h-[30px] cursor-pointer px-1 font-mono !text-slate-800 underline decoration-dotted decoration-slate-300 underline-offset-4 transition hover:!text-slate-950"
                      >
                        500ms
                      </button>
                    </td>
                  </tr>
                  <tr>
                    <td className="max-w-[148px] truncate whitespace-nowrap px-2 py-2 sm:max-w-none sm:px-3">/api/v2/rule-bus/dispatch</td>
                    <td className="hidden whitespace-nowrap px-2 py-2 sm:table-cell sm:px-3">POST</td>
                    <td className="whitespace-nowrap px-2 py-2 sm:px-3">depth &le; 4</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right sm:px-3 sm:text-left">
                      <button
                        type="button"
                        onClick={() => triggerRow('seal')}
                        title="SLA probe: click to ping"
                        className="min-h-[30px] cursor-pointer px-1 font-mono !text-slate-800 underline decoration-dotted decoration-slate-300 underline-offset-4 transition hover:!text-slate-950"
                      >
                        300ms
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-base font-semibold !text-slate-900">3. 容灾与双槽回滚策略</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 !text-slate-700">
              <li>本地主写槽与 IndexedDB 异步镜像槽（current / backup）保持双副本隔离。</li>
              <li>状态机单步更新不在高频 tick 中执行同步序列化，改为事件边界与页面卸载时落盘。</li>
              <li>回归门禁包含 10,000 次随机链式压测与 30 日经济稳态仿真验证。</li>
            </ul>
          </section>
        </article>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 font-mono text-[11px] !text-slate-500 sm:mt-10">
          <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="whitespace-nowrap">status: {diagStatus}</span>
            {statusSummary
              .replace(/(\d+(?:\.\d+)?)万/g, '$1w')
              .replace(/(\d+(?:\.\d+)?)亿/g, '$1e')
              .split(' · ')
              .map((seg, idx) => (
                <span key={idx} className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] !text-slate-600">
                  {seg}
                </span>
              ))}
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[38px] shrink-0 rounded border border-slate-200 px-3 py-1.5 font-mono text-xs !text-slate-600 hover:bg-slate-100 hover:!text-slate-900"
            title="退出技术文档视图 (Alt+B)"
          >
            rev.2409 · close
          </button>
        </footer>
      </div>
    </div>
  );
}
