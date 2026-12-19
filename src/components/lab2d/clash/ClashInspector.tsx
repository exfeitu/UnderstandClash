import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Code2,
  Database,
  Filter,
  ListOrdered,
  PauseCircle,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { KnowledgeTopicId } from '../../../knowledge/networkKnowledge';
import type {
  ClashConfig,
  ClashConnectionRecord,
  ClashRuleItem,
  ClashSimulationResult,
  FakeIpRecord,
  RouteEntry,
} from '../../../simulation/types';
import { TONE_STYLES } from '../../shared/toneStyles';

type InspectorTab = 'connections' | 'dns' | 'rules' | 'routes';

interface ClashInspectorProps {
  config: ClashConfig;
  routes: RouteEntry[];
  rules: ClashRuleItem[];
  connections: ClashConnectionRecord[];
  fakeIpRecords: FakeIpRecord[];
  simulation: ClashSimulationResult | null;
  currentStep: number;
  onSelectStep: (stepIndex: number) => void;
  onClearHistory: () => void;
  onInspectRoute: (route: RouteEntry) => void;
  onInspectTopic: (topicId: KnowledgeTopicId, tab?: 'beginner' | 'code') => void;
  activeTab?: InspectorTab;
  onTabChange?: (tab: InspectorTab) => void;
}

export function ClashInspector({
  config,
  routes,
  rules,
  connections,
  fakeIpRecords,
  simulation,
  currentStep,
  onSelectStep,
  onClearHistory,
  onInspectRoute,
  onInspectTopic,
  activeTab: controlledTab,
  onTabChange,
}: ClashInspectorProps) {
  const [localTab, setLocalTab] = useState<InspectorTab>('connections');
  const activeTab = controlledTab ?? localTab;
  const setActiveTab = onTabChange ?? setLocalTab;

  const visibleHops = simulation ? simulation.hops.slice(0, currentStep + 1) : [];
  const activeHop = visibleHops.at(-1) ?? null;

  const matchedRouteId =
    activeHop?.matchedRouteId ??
    [...visibleHops].reverse().find((h) => h.matchedRouteId)?.matchedRouteId ??
    null;

  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLogItemRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const container = logContainerRef.current;
    const item = activeLogItemRef.current;
    if (!container || !item) return;
    const itemTop = item.offsetTop;
    const itemBottom = itemTop + item.offsetHeight;
    if (itemBottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = itemBottom - container.clientHeight + 8;
    } else if (itemTop < container.scrollTop) {
      container.scrollTop = Math.max(0, itemTop - 8);
    }
  }, [currentStep, simulation?.scenarioId]);

  const latestRuleStates =
    [...visibleHops].reverse().find((h) => h.ruleStates && h.ruleStates.length > 0)?.ruleStates ??
    null;

  return (
    <section
      aria-label="Clash 核心底层透视面板"
      className="grid grid-cols-1 gap-4 lg:grid-cols-12"
    >
      {/* Left 8 cols: Tabbed MetaCubeXD-style Inspector */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-8">
        {/* Sub-Tabs Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 sm:px-4">
          <div role="tablist" aria-label="Clash 透视视图" className="flex flex-wrap items-center gap-1">
            <TabButton
              active={activeTab === 'connections'}
              onClick={() => setActiveTab('connections')}
              icon={<Activity className="h-3.5 w-3.5" />}
              label={`实时连接 (${connections.length})`}
            />
            <TabButton
              active={activeTab === 'dns'}
              onClick={() => setActiveTab('dns')}
              icon={<Database className="h-3.5 w-3.5" />}
              label={`DNS 与 Fake-IP 映射表 (${fakeIpRecords.length})`}
            />
            <TabButton
              active={activeTab === 'rules'}
              onClick={() => setActiveTab('rules')}
              icon={<Filter className="h-3.5 w-3.5" />}
              label={`规则瀑布流 (${rules.length})`}
            />
            <TabButton
              active={activeTab === 'routes'}
              onClick={() => setActiveTab('routes')}
              icon={<Terminal className="h-3.5 w-3.5" />}
              label={`系统路由表 (${routes.length})`}
            />
          </div>

          {(connections.length > 0 || fakeIpRecords.length > 0) && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              清空记录
            </button>
          )}
        </div>

        {/* Tab 1: Connections */}
        {activeTab === 'connections' && (
          <div className="overflow-x-auto">
            {connections.length > 0 ? (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600">
                    <th className="px-4 py-2.5">时间</th>
                    <th className="px-3 py-2.5">源进程</th>
                    <th className="px-3 py-2.5">目标 Host / IP</th>
                    <th className="px-3 py-2.5">入站方式</th>
                    <th className="px-3 py-2.5">命中规则 Rule</th>
                    <th className="px-3 py-2.5">出站链路</th>
                    <th className="px-4 py-2.5">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {connections.map((conn, idx) => {
                    const style = TONE_STYLES[conn.tone];
                    return (
                      <tr
                        key={conn.id}
                        className={
                          idx === 0
                            ? 'bg-sky-50/60 text-slate-900'
                            : 'text-slate-700 hover:bg-slate-50'
                        }
                      >
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">
                          {conn.timestamp}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-900">
                          {conn.process}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-900">
                          {conn.host}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                          {conn.inbound}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-violet-700">
                          {conn.rule}
                        </td>
                        <td className={`whitespace-nowrap px-3 py-2.5 font-sans font-medium ${style.text}`}>
                          {conn.chain}
                        </td>
                        <td className={`whitespace-nowrap px-4 py-2.5 font-sans font-medium ${style.text}`}>
                          {conn.status}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="flex h-44 flex-col items-center justify-center px-6 text-center text-xs text-slate-500">
                <p>暂无连接记录。点击左侧测试发包按钮后，此处将像 Clash WebUI 一样实时记录每一条连接链路。</p>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: DNS & Fake-IP Memory Map */}
        {activeTab === 'dns' && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
              <div className="space-y-0.5">
                <span className="text-slate-700">
                  当前 DNS 模式：
                  <strong className="ml-1 font-mono text-sky-700">
                    {config.dnsMode === 'fake_ip' ? 'Fake-IP (198.18.0.0/16)' : 'Real-IP (传统模式)'}
                  </strong>
                </span>
                <p className="text-[11px] text-slate-500">
                  {config.dnsMode === 'fake_ip'
                    ? '秒回假 IP 并记入内存小本本，出站时还原为真实域名发给代理节点'
                    : '每次请求需先向上游 223.5.5.5 解析真实 IP，延迟更高且可能发生 DNS 污染'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onInspectTopic('fakeip-principle', 'beginner')}
                  className="inline-flex items-center gap-1 rounded border border-sky-200 bg-white px-2 py-1 text-[11px] font-medium text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50"
                >
                  <BookOpen className="h-3 w-3" aria-hidden="true" />
                  Fake-IP 白话原理
                </button>
                <button
                  type="button"
                  onClick={() => onInspectTopic('fakeip-principle', 'code')}
                  className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-medium text-violet-700 transition-colors hover:border-violet-300 hover:bg-violet-100"
                >
                  <Code2 className="h-3 w-3" aria-hidden="true" />
                  看 pool.go 源码
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              {fakeIpRecords.length > 0 ? (
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600">
                      <th className="px-4 py-2.5">分配 IP (Fake / Real)</th>
                      <th className="px-3 py-2.5">映射域名</th>
                      <th className="px-3 py-2.5">模式</th>
                      <th className="px-3 py-2.5">上游解析状态</th>
                      <th className="px-3 py-2.5">TTL</th>
                      <th className="px-4 py-2.5">更新时间</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {fakeIpRecords.map((rec, idx) => {
                      const isLeak = rec.upstreamStatus.includes('泄露');
                      return (
                        <tr
                          key={`${rec.domain}-${rec.updatedAt}-${idx}`}
                          className={
                            isLeak
                              ? 'bg-rose-50 text-rose-900'
                              : idx === 0
                                ? 'bg-violet-50/70 text-slate-900'
                                : 'text-slate-700'
                          }
                        >
                          <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-violet-700">
                            {rec.fakeIp}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-slate-900">
                            {rec.domain}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-sky-700">
                            {rec.mode}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-sans">
                            {rec.upstreamStatus}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                            {rec.ttl}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">
                            {rec.updatedAt}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="flex h-44 items-center justify-center px-6 text-center text-xs text-slate-500">
                  Fake-IP 内存小本本当前为空。发送 Chrome 访问 google.com 或 bilibili.com 即可查看实时 DNS 映射记录。
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Rule Waterfall */}
        {activeTab === 'rules' && (
          <div className="divide-y divide-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                <span>Clash 规则严格按“从上到下瀑布流”逐条匹配，命中即停止。</span>
                {config.geoipBeforeDomain && !config.geoipNoResolve && (
                  <span className="font-medium text-rose-700">
                    当前配置存在 GEOIP 置顶无 no-resolve 陷阱
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onInspectTopic('clash-rules', 'code')}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-medium text-violet-700 transition-colors hover:border-violet-300 hover:bg-violet-100"
              >
                <Code2 className="h-3 w-3" aria-hidden="true" />
                看 tunnel.go 匹配源码
              </button>
            </div>
            {rules.map((rule, index) => {
              const evalState = latestRuleStates?.find((s) => s.ruleId === rule.id);
              const status = evalState?.status ?? 'pending';
              const isGeoIpRule = rule.expression.startsWith('GEOIP');

              const rowBg =
                status === 'matched'
                  ? 'bg-emerald-50 text-emerald-950'
                  : status === 'paused_dns'
                    ? 'bg-rose-50 text-rose-950 animate-route-flash-danger'
                    : status === 'skipped'
                      ? 'bg-slate-50/70 text-slate-400'
                      : 'text-slate-700';

              return (
                <div
                  key={rule.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors ${rowBg}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-5 shrink-0 font-mono text-[11px] text-slate-400">
                      {index + 1}.
                    </span>
                    <div className="min-w-0">
                      <p className="font-mono font-medium text-slate-900">{rule.expression}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {evalState ? evalState.detail : rule.note}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                    {status === 'paused_dns' && (
                      <span className="inline-flex items-center gap-1 font-sans font-semibold text-rose-700">
                        <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        暂停并查上游 DNS
                      </span>
                    )}
                    {status === 'matched' && (
                      <span className="inline-flex items-center gap-1 font-sans font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        已命中
                      </span>
                    )}
                    {status === 'skipped' && (
                      <span className="font-sans text-slate-400">已跳过</span>
                    )}
                    {status === 'pending' && (
                      <span className="font-sans text-slate-500">
                        {rule.policy === 'PROXY' ? '出站: PROXY' : '出站: DIRECT'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onInspectTopic(
                          isGeoIpRule ? 'geoip-no-resolve-trap' : 'clash-rules',
                          isGeoIpRule ? 'code' : 'beginner'
                        )
                      }
                      aria-label={`查看规则 ${rule.expression} 的原理与源码`}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-sans text-[11px] font-medium text-sky-700 transition-colors hover:border-sky-300 hover:bg-sky-50"
                    >
                      {isGeoIpRule ? (
                        <>
                          <Code2 className="h-3 w-3 text-violet-600" aria-hidden="true" />
                          看 ShouldResolveIP 源码
                        </>
                      ) : (
                        <>
                          <BookOpen className="h-3 w-3" aria-hidden="true" />
                          原理
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 4: System route print Table */}
        {activeTab === 'routes' && (
          <div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600">
                    <th className="px-4 py-2.5">网络目标</th>
                    <th className="px-3 py-2.5">网络掩码</th>
                    <th className="px-3 py-2.5">网关</th>
                    <th className="px-3 py-2.5">接口</th>
                    <th className="px-3 py-2.5 text-right">跃点数</th>
                    <th className="px-3 py-2.5">来源</th>
                    <th className="px-4 py-2.5 text-right">解析</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {routes.map((route) => {
                    const isMatched = matchedRouteId === route.id;
                    const cls = isMatched
                      ? route.isTunInjected
                        ? 'bg-violet-50 text-violet-950 animate-route-flash-violet'
                        : 'bg-sky-50 text-sky-950 animate-route-flash'
                      : route.isTunInjected
                        ? 'bg-violet-50/45 text-violet-900 hover:bg-violet-50'
                        : 'text-slate-700 hover:bg-slate-50';

                    return (
                      <tr
                        key={route.id}
                        data-route-id={route.id}
                        data-matched={isMatched ? 'true' : 'false'}
                        onClick={() => onInspectRoute(route)}
                        className={`cursor-pointer transition-colors ${cls}`}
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
                        <td className="whitespace-nowrap px-3 py-2.5">{route.gateway}</td>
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
                            <span className="inline-flex items-center gap-1 font-semibold text-violet-700">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              当前命中
                            </span>
                          ) : route.isTunInjected ? (
                            <span className="font-medium text-violet-700">{route.source}</span>
                          ) : (
                            <span className="text-slate-500">{route.source}</span>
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
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs leading-relaxed text-slate-600">
              <div className="min-w-0 flex-1">
                {config.inboundMode === 'tun' ? (
                  <p>
                    <strong className="text-violet-700">TUN 路由劫持原理：</strong>
                    Clash 不直接删除物理网卡的 <code className="font-mono text-slate-900">0.0.0.0/0</code>，而是巧妙地插入{' '}
                    <code className="font-mono text-violet-700">0.0.0.0/1</code> 与{' '}
                    <code className="font-mono text-violet-700">128.0.0.0/1</code> 两条路由。它们合起来覆盖全部 IPv4 地址，且前缀长度{' '}
                    <code className="font-mono text-violet-700">/1 &gt; /0</code>，依据最长前缀匹配原则直接接管全局所有进程流量！
                  </p>
                ) : (
                  <p>
                    <strong className="text-amber-800">系统代理模式：</strong>
                    操作系统路由表未被修改（无 <code className="font-mono text-slate-900">0.0.0.0/1</code> 劫持记录），只有主动读取系统代理的浏览器会走{' '}
                    <code className="font-mono text-slate-900">:7890</code>，游戏和命令行程序会直接走物理网卡绕过 Clash。
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onInspectTopic('tun-split-route', 'code')}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-medium text-violet-700 transition-colors hover:border-violet-300 hover:bg-violet-100"
              >
                <Code2 className="h-3 w-3" aria-hidden="true" />
                看 auto_route.go 源码
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right 4 cols: Step-by-step Trace Log */}
      <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-4">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <ListOrdered className="h-4 w-4 text-violet-600" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">逐跳原理讲解日志</h3>
          </div>
          {simulation && (
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {currentStep + 1}/{simulation.hops.length}
            </span>
          )}
        </div>

        <div
          ref={logContainerRef}
          className="relative max-h-[340px] flex-1 divide-y divide-slate-100 overflow-y-auto"
        >
          {simulation ? (
            simulation.hops.map((hop) => {
              const isReached = hop.stepIndex <= currentStep;
              const isCurrent = hop.stepIndex === currentStep;
              const style = TONE_STYLES[hop.tone];

              return (
                <button
                  key={hop.stepIndex}
                  ref={isCurrent ? activeLogItemRef : undefined}
                  type="button"
                  onClick={() => onSelectStep(hop.stepIndex)}
                  className={`block w-full px-4 py-2.5 text-left transition-colors ${
                    isCurrent
                      ? 'bg-violet-50/75'
                      : isReached
                        ? 'hover:bg-slate-50'
                        : 'opacity-50 hover:opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${isReached ? style.text : 'text-slate-500'}`}>
                      {hop.phase}
                    </span>
                    {hop.isDnsLeakEdge && (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-slate-900">{hop.title}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    {hop.explanation}
                  </p>
                </button>
              );
            })
          ) : (
            <div className="flex h-44 items-center justify-center px-6 text-center text-xs text-slate-500">
              点击左侧发包按钮，逐跳透视入站拦截 → DNS 映射 → 规则瀑布流 → 防环路物理网卡出站全流程。
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

interface TabButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}

function TabButton({ active, onClick, icon, label }: TabButtonProps) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
        active
          ? 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
    </button>
  );
}
