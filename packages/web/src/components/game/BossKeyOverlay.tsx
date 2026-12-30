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
      className="fixed inset-0 z-[100] overflow-y-auto !bg-white !text-slate-800"
      style={{
        backgroundColor: '#ffffff',
        color: '#1e293b',
        ['--foreground' as string]: '#1e293b',
        ['--muted-foreground' as string]: '#64748b',
      }}
      role="dialog"
      aria-label="技术文档视图"
    >
      <div className="mx-auto max-w-4xl px-6 py-8 font-sans !text-slate-800">
        <header className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <p className="font-mono text-xs !text-slate-500">docs/architecture/q4-service-gateway-rfc.md</p>
            <h1 className="mt-1 text-xl font-semibold !text-slate-900">Q4 服务网关幂等性与状态同步设计评审 v2.4</h1>
          </div>
          <button
            type="button"
            onClick={handleClose}
            title="返回（快捷键 Alt+B）"
            className="rounded border border-slate-300 px-2 py-1 font-mono text-[11px] !text-slate-600 hover:!text-slate-900"
          >
            rev.2409 · Alt+B
          </button>
        </header>

        <article className="mt-6 space-y-5 text-sm leading-relaxed !text-slate-700">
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
              <table className="w-full text-left font-mono text-xs !text-slate-800">
                <thead className="bg-slate-100 !text-slate-900">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Endpoint</th>
                    <th className="px-3 py-2 font-semibold">Method</th>
                    <th className="px-3 py-2 font-semibold">Idempotency</th>
                    <th className="px-3 py-2 font-semibold">Timeout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white !text-slate-800">
                  <tr>
                    <td className="px-3 py-2">/api/v2/ledger/transact</td>
                    <td className="px-3 py-2">POST</td>
                    <td className="px-3 py-2">X-Request-Id (24h)</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => triggerRow('cultivate')}
                        className="cursor-text font-mono !text-slate-800 transition hover:!text-slate-500"
                      >
                        800ms
                      </button>
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2">/api/v2/session/checkpoint</td>
                    <td className="px-3 py-2">PUT</td>
                    <td className="px-3 py-2">monotonic seq</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => triggerRow('pacify')}
                        className="cursor-text font-mono !text-slate-800 transition hover:!text-slate-500"
                      >
                        500ms
                      </button>
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2">/api/v2/rule-bus/dispatch</td>
                    <td className="px-3 py-2">POST</td>
                    <td className="px-3 py-2">depth &le; 4</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => triggerRow('seal')}
                        className="cursor-text font-mono !text-slate-800 transition hover:!text-slate-500"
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

        <footer className="mt-10 flex items-center justify-between border-t border-slate-200 pt-3 font-mono text-[11px] !text-slate-500">
          <span>status: {diagStatus} · {statusSummary}</span>
          <span>按 Alt+B 或点击右上角版本号切回工作台</span>
        </footer>
      </div>
    </div>
  );
}
