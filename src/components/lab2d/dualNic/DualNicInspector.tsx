import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Code2,
  ListOrdered,
  Terminal,
} from 'lucide-react';
import type { KnowledgeTopicId } from '../../../knowledge/networkKnowledge';
import type { DualNicSimulationResult, RouteEntry } from '../../../simulation/types';
import { TONE_STYLES } from '../../shared/toneStyles';

interface DualNicInspectorProps {
  routes: RouteEntry[];
  simulation: DualNicSimulationResult | null;
  currentStep: number;
  onSelectStep: (stepIndex: number) => void;
  onInspectRoute: (route: RouteEntry) => void;
  onInspectTopic: (topicId: KnowledgeTopicId, tab?: 'beginner' | 'code') => void;
}

export function DualNicInspector({
  routes,
  simulation,
  currentStep,
  onSelectStep,
  onInspectRoute,
  onInspectTopic,
}: DualNicInspectorProps) {
  const visibleHops = simulation ? simulation.hops.slice(0, currentStep + 1) : [];
  const activeHop = visibleHops.at(-1) ?? null;

  const matchedRouteId =
    activeHop?.matchedRouteId ??
    [...visibleHops].reverse().find((h) => h.matchedRouteId)?.matchedRouteId ??
    null;

  const lpmText =
    activeHop?.lpmDetail ??
    (simulation && currentStep >= 1 ? simulation.lpmExplanation : null);

  const highlightTone = activeHop?.tone ?? simulation?.overallTone ?? 'wan';

  return (
    <section
      aria-label="双网卡底层透视面板"
      className="grid grid-cols-1 gap-4 lg:grid-cols-12"
    >
      {/* Left 7 cols: Windows route print Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-sky-600" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              Windows 实时路由表 (route print -4)
            </h3>
          </div>
          <span className="font-mono text-xs text-slate-500">
            活动路由 {routes.length} 条 · 点击任意行拆解含义
          </span>
        </div>

        {/* Route Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600">
                <th className="px-4 py-2.5">网络目标</th>
                <th className="px-3 py-2.5">网络掩码</th>
                <th className="px-3 py-2.5">网关</th>
                <th className="px-3 py-2.5">接口</th>
                <th className="px-3 py-2.5 text-right">跃点数</th>
                <th className="px-3 py-2.5">备注</th>
                <th className="px-4 py-2.5 text-right">解析</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {routes.map((route) => {
                const isMatched = matchedRouteId === route.id;
                const flashCls = isMatched
                  ? route.isDangerous || highlightTone === 'danger'
                    ? 'bg-rose-50 text-rose-950 animate-route-flash-danger'
                    : highlightTone === 'lan'
                      ? 'bg-emerald-50 text-emerald-950 animate-route-flash-emerald'
                      : 'bg-sky-50 text-sky-950 animate-route-flash'
                  : route.isDangerous
                    ? 'bg-rose-50/45 text-rose-900 hover:bg-rose-50'
                    : 'text-slate-700 hover:bg-slate-50';

                return (
                  <tr
                    key={route.id}
                    data-route-id={route.id}
                    data-matched={isMatched ? 'true' : 'false'}
                    onClick={() => onInspectRoute(route)}
                    className={`cursor-pointer transition-colors duration-150 ${flashCls}`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-900">
                      {route.destination}
                      <span className="ml-1 text-[11px] text-slate-500">
                        /{route.prefixLength}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                      {route.netmask}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {route.gateway}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span>{route.interfaceIp}</span>
                      <span className="ml-1.5 text-[11px] text-slate-500">
                        {route.interfaceLabel}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                      {route.metric}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-sans text-[11px]">
                      {isMatched ? (
                        <span className="inline-flex items-center gap-1 font-semibold">
                          {route.isDangerous || highlightTone === 'danger' ? (
                            <AlertTriangle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          )}
                          当前命中
                        </span>
                      ) : (
                        <span
                          className={
                            route.isDangerous
                              ? 'text-rose-700 font-medium'
                              : route.isPersistent
                                ? 'text-emerald-700 font-medium'
                                : 'text-slate-500'
                          }
                        >
                          {route.source}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-sans">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectRoute(route);
                        }}
                        aria-label={`拆解路由 ${route.destination}/${route.prefixLength}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50"
                      >
                        <BookOpen className="h-3 w-3" aria-hidden="true" />
                        拆解
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Longest Prefix Match Callout */}
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-800">
              最长前缀匹配 (Longest Prefix Match) 解析
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onInspectTopic('lpm-principle', 'beginner')}
                className="inline-flex items-center gap-1 rounded border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50"
              >
                <BookOpen className="h-3 w-3" aria-hidden="true" />
                小白看懂 LPM
              </button>
              <button
                type="button"
                onClick={() => onInspectTopic('lpm-principle', 'code')}
                className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700 transition-colors hover:border-violet-300 hover:bg-violet-100"
              >
                <Code2 className="h-3 w-3" aria-hidden="true" />
                看内核查找源码
              </button>
            </div>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {lpmText ??
              '点击上方发包测试按钮后，系统会对比所有匹配目标 IP 的路由条目：先选子网前缀最长的条目（例如 /24 优于 /0），前缀相同时再选跃点数 (Metric) 最小的条目。'}
          </p>
        </div>
      </div>

      {/* Right 5 cols: Hop-by-hop Trace Log */}
      <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-5">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <ListOrdered className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">逐跳原理讲解日志</h3>
          </div>
          {simulation && (
            <span className="text-xs text-slate-500">
              共 {simulation.hops.length} 跳
            </span>
          )}
        </div>

        <div className="max-h-[340px] flex-1 divide-y divide-slate-100 overflow-y-auto">
          {simulation ? (
            simulation.hops.map((hop) => {
              const isReached = hop.stepIndex <= currentStep;
              const isCurrent = hop.stepIndex === currentStep;
              const style = TONE_STYLES[hop.tone];

              return (
                <button
                  key={hop.stepIndex}
                  type="button"
                  onClick={() => onSelectStep(hop.stepIndex)}
                  className={`block w-full px-4 py-2.5 text-left transition-colors ${
                    isCurrent
                      ? 'bg-sky-50/75'
                      : isReached
                        ? 'bg-transparent hover:bg-slate-50'
                        : 'opacity-50 hover:bg-slate-50 hover:opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${isReached ? style.text : 'text-slate-500'}`}>
                      {hop.phase} · {hop.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400">
                      #{hop.stepIndex + 1}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {hop.explanation}
                  </p>
                </button>
              );
            })
          ) : (
            <div className="flex h-48 items-center justify-center px-6 text-center text-xs text-slate-500">
              尚未发射测试数据包。点击左侧任意预设场景按钮开始逐跳追踪。
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
