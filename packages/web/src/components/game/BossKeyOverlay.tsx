/**
 * 摸鱼老板键（Alt+B）：一键伪装为极简研发技术文档页，不中断后台挂机与状态。
 */
export function BossKeyOverlay({
  statusSummary,
  onExit,
}: {
  statusSummary: string;
  onExit: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] overflow-y-auto bg-white text-slate-800 dark:bg-slate-950 dark:text-slate-200"
      role="dialog"
      aria-label="技术文档视图"
    >
      <div className="mx-auto max-w-4xl px-6 py-8 font-sans">
        <header className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <p className="font-mono text-xs text-slate-400">docs/architecture/q4-service-gateway-rfc.md</p>
            <h1 className="mt-1 text-xl font-semibold">Q4 服务网关幂等性与状态同步设计评审 v2.4</h1>
          </div>
          <button
            type="button"
            onClick={onExit}
            title="返回（快捷键 Alt+B）"
            className="rounded border border-slate-200 px-2 py-1 font-mono text-[11px] text-slate-400 hover:text-slate-600 dark:border-slate-800"
          >
            rev.2409 · Alt+B
          </button>
        </header>

        <article className="mt-6 space-y-5 text-sm leading-relaxed">
          <section>
            <h2 className="text-base font-semibold">1. 背景与目标</h2>
            <p className="mt-2 text-slate-600 dark:text-slate-300">
              针对高并发短会话场景下的幂等扣减与快照一致性问题，本文档约定统一事务账本（Ledger）前置校验规范，
              确保所有多资源原子扣费在任一项不足时整体回滚，不出现部分扣减或负余额漂移。
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold">2. 核心接口约定</h2>
            <div className="mt-2 overflow-x-auto rounded border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left font-mono text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900">
                  <tr>
                    <th className="px-3 py-2">Endpoint</th>
                    <th className="px-3 py-2">Method</th>
                    <th className="px-3 py-2">Idempotency</th>
                    <th className="px-3 py-2">Timeout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  <tr>
                    <td className="px-3 py-2">/api/v2/ledger/transact</td>
                    <td className="px-3 py-2">POST</td>
                    <td className="px-3 py-2">X-Request-Id (24h)</td>
                    <td className="px-3 py-2">800ms</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2">/api/v2/session/checkpoint</td>
                    <td className="px-3 py-2">PUT</td>
                    <td className="px-3 py-2">monotonic seq</td>
                    <td className="px-3 py-2">500ms</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2">/api/v2/rule-bus/dispatch</td>
                    <td className="px-3 py-2">POST</td>
                    <td className="px-3 py-2">depth &le; 3</td>
                    <td className="px-3 py-2">300ms</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-base font-semibold">3. 容灾与双槽回滚策略</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-300">
              <li>本地主写槽与 IndexedDB 异步镜像槽（current / backup）保持双副本隔离。</li>
              <li>状态机单步更新不在高频 tick 中执行同步序列化，改为事件边界与页面卸载时落盘。</li>
              <li>回归门禁包含 10,000 次随机链式压测与 30 日经济稳态仿真验证。</li>
            </ul>
          </section>
        </article>

        <footer className="mt-10 flex items-center justify-between border-t border-slate-200 pt-3 font-mono text-[11px] text-slate-400 dark:border-slate-800">
          <span>status: healthy · {statusSummary}</span>
          <span>按 Alt+B 或点击右上角版本号切回工作台</span>
        </footer>
      </div>
    </div>
  );
}
