import {
  AlertTriangle,
  AppWindow,
  CheckCircle2,
  Cpu,
  Globe,
  HardDrive,
  Info,
  Network,
  Router,
  Server,
  ShieldAlert,
  Wifi,
  WifiOff,
  Cable,
} from 'lucide-react';
import type { KnowledgeTopicId } from '../knowledge/networkKnowledge';
import type {
  DualNicConfig,
  DualNicNodeId,
  DualNicSimulationResult,
  TrafficTone,
} from '../simulation/types';
import { TONE_STYLES } from './toneStyles';

interface DualNicTopologyProps {
  config: DualNicConfig;
  simulation: DualNicSimulationResult | null;
  currentStep: number;
  selectedTopicId: KnowledgeTopicId | null;
  onInspectTopic: (topicId: KnowledgeTopicId, tab?: 'beginner' | 'code') => void;
}

interface NodePos {
  x: number;
  y: number;
  w: number;
}

const NODE_POS: Record<DualNicNodeId, NodePos> = {
  app: { x: 102, y: 262, w: 132 },
  'route-engine': { x: 262, y: 262, w: 148 },
  'nic-wifi': { x: 422, y: 128, w: 146 },
  'nic-eth': { x: 422, y: 392, w: 146 },
  internet: { x: 760, y: 112, w: 176 },
  switch: { x: 604, y: 392, w: 136 },
  nas: { x: 808, y: 274, w: 148 },
  router: { x: 756, y: 444, w: 136 },
  subnet: { x: 920, y: 444, w: 132 },
};

interface StaticEdge {
  from: DualNicNodeId;
  to: DualNicNodeId;
  dashed?: boolean;
  disabled?: boolean;
}

function buildEdgePath(fromId: DualNicNodeId, toId: DualNicNodeId): string {
  const a = NODE_POS[fromId];
  const b = NODE_POS[toId];
  const dx = b.x - a.x;
  const dy = b.y - a.y;

  // Smooth horizontal-first Bezier curve
  if (Math.abs(dy) < 25) {
    return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  }
  const cx1 = a.x + dx * 0.45;
  const cy1 = a.y;
  const cx2 = a.x + dx * 0.55;
  const cy2 = b.y;
  return `M ${a.x} ${a.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${b.x} ${b.y}`;
}

export function DualNicTopology({
  config,
  simulation,
  currentStep,
  selectedTopicId,
  onInspectTopic,
}: DualNicTopologyProps) {
  const visibleHops = simulation ? simulation.hops.slice(0, currentStep + 1) : [];
  const activeHop = visibleHops.at(-1) ?? null;

  const visitedNodes = new Set<DualNicNodeId>(visibleHops.map((h) => h.nodeId));
  const activeEdges = visibleHops
    .filter((h) => h.edgeFrom && h.edgeTo)
    .map((h) => ({
      from: h.edgeFrom!,
      to: h.edgeTo!,
      tone: h.tone,
      isCurrent: activeHop?.stepIndex === h.stepIndex,
      label: h.packetLabel,
    }));

  const staticEdges: StaticEdge[] = [
    { from: 'app', to: 'route-engine' },
    { from: 'route-engine', to: 'nic-wifi', disabled: !config.wifiEnabled },
    { from: 'route-engine', to: 'nic-eth' },
    { from: 'nic-wifi', to: 'internet', disabled: !config.wifiEnabled, dashed: !config.wifiEnabled },
    { from: 'nic-eth', to: 'switch' },
    { from: 'switch', to: 'nas' },
    { from: 'switch', to: 'router' },
    { from: 'router', to: 'subnet' },
  ];

  const getNodeStyle = (nodeId: DualNicNodeId, isOffline = false) => {
    const isCurrent = activeHop?.nodeId === nodeId;
    const isVisited = visitedNodes.has(nodeId);
    const tone: TrafficTone | undefined = isCurrent
      ? activeHop?.tone
      : visibleHops.find((h) => h.nodeId === nodeId)?.tone;

    if (isCurrent && tone) {
      const s = TONE_STYLES[tone];
      return `${s.border} ${s.surface} shadow-[0_0_24px_-4px_var(--glow)] ring-1 ring-inset ring-white/15`;
    }
    if (isVisited && tone) {
      const s = TONE_STYLES[tone];
      return `${s.border} bg-[#121B2E]`;
    }
    if (isOffline) {
      return 'border-rose-500/35 bg-[#161018]/90 opacity-75';
    }
    return 'border-slate-700/80 bg-[#11192B]/95';
  };

  const showAlert =
    simulation?.alert &&
    (currentStep >= simulation.hops.length - 1 || simulation.alert.severity === 'danger');

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0B111E] p-4">
      {/* Header + Legend */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            物理双网卡实时拓扑画布
          </h2>
          <p className="text-xs text-slate-400">
            点击图中任意设备或网卡卡片，随时查看大白话原理与底层机制
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-xs bg-sky-400" aria-hidden="true" />
            安全外网
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-xs bg-emerald-400" aria-hidden="true" />
            纯净内网
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-xs bg-rose-400" aria-hidden="true" />
            泄漏 / 拦截警告
          </span>
        </div>
      </div>

      {/* Alert Banner when triggered */}
      {showAlert && simulation?.alert && (
        <div
          role="alert"
          className={`mb-3 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
            simulation.alert.severity === 'danger'
              ? 'border-rose-500/50 bg-rose-950/40 text-rose-100'
              : simulation.alert.severity === 'warn'
                ? 'border-amber-500/45 bg-amber-950/35 text-amber-100'
                : simulation.alert.severity === 'success'
                  ? 'border-emerald-500/45 bg-emerald-950/30 text-emerald-100'
                  : 'border-sky-500/45 bg-sky-950/30 text-sky-100'
          }`}
        >
          {simulation.alert.severity === 'danger' ? (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          ) : simulation.alert.severity === 'warn' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          ) : simulation.alert.severity === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{simulation.alert.title}</p>
            <p className="mt-0.5 leading-relaxed opacity-90">{simulation.alert.message}</p>
          </div>
        </div>
      )}

      {/* Responsive Scrollable Stage */}
      <div className="overflow-x-auto rounded-lg border border-slate-800/80 bg-[#080D18]">
        <div
          data-testid="dual-nic-topology"
          className="relative mx-auto min-w-[780px] aspect-[1000/510]"
          style={{
            backgroundImage:
              'radial-gradient(rgba(148, 163, 184, 0.11) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          {/* Laptop Boundary Container */}
          <div
            className="pointer-events-none absolute rounded-xl border border-dashed border-slate-700/80 bg-[#0D1526]/45"
            style={{ left: '2.2%', top: '5%', width: '48.8%', height: '90%' }}
          >
            <div className="flex items-center justify-between px-3 py-2 text-[11px] text-slate-400">
              <span className="font-medium text-slate-300">笔记本电脑 (Windows 双网卡主机)</span>
              <span className="font-mono text-[10px] text-slate-400">
                {config.icsEnabled ? 'ICS/网桥：已打通转发' : 'IP 转发：默认隔离'}
              </span>
            </div>
          </div>

          {/* Pure LAN Boundary Container */}
          <div
            className="pointer-events-none absolute rounded-xl border border-dashed border-emerald-500/25 bg-emerald-950/10"
            style={{ left: '53%', top: '38%', width: '45.6%', height: '57%' }}
          >
            <div className="flex items-center justify-between px-3 py-1.5 text-[11px]">
              <span className="font-medium text-emerald-300/90">家庭纯净内网隔离区</span>
              <span className="font-mono text-[10px] text-emerald-400/75">
                192.168.50.0/24 · 子网 10.0.0.0/24
              </span>
            </div>
          </div>

          {/* SVG Links & Animated Packet Layer */}
          <svg
            viewBox="0 0 1000 510"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <filter id="packetGlowDual" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Static Base Links */}
            {staticEdges.map((edge) => {
              const d = buildEdgePath(edge.from, edge.to);
              return (
                <path
                  key={`${edge.from}-${edge.to}`}
                  d={d}
                  fill="none"
                  stroke={edge.disabled ? 'rgba(244, 63, 94, 0.28)' : 'rgba(100, 116, 139, 0.35)'}
                  strokeWidth={edge.disabled ? 1.5 : 2}
                  strokeDasharray={edge.dashed ? '6 6' : undefined}
                />
              );
            })}

            {/* Disconnected X mark on Wi-Fi link */}
            {!config.wifiEnabled && (
              <g transform="translate(585, 122)">
                <rect
                  x="-34"
                  y="-12"
                  width="68"
                  height="24"
                  rx="6"
                  fill="#27111A"
                  stroke="rgba(248, 113, 113, 0.55)"
                  strokeWidth="1"
                />
                <text
                  x="0"
                  y="4"
                  textAnchor="middle"
                  fill="#FDA4AF"
                  fontSize="11"
                  fontFamily="var(--font-sans)"
                  fontWeight="600"
                >
                  Wi-Fi 断开
                </text>
              </g>
            )}

            {/* ICS Bridge Indicator between Wi-Fi and Eth */}
            {config.icsEnabled && (
              <g>
                <path
                  d="M 424 166 L 424 348"
                  fill="none"
                  stroke="rgba(248, 113, 113, 0.55)"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                  className="animate-dash-flow"
                />
                <rect
                  x="384"
                  y="246"
                  width="80"
                  height="22"
                  rx="4"
                  fill="#2A1219"
                  stroke="rgba(248, 113, 113, 0.6)"
                />
                <text
                  x="424"
                  y="261"
                  textAnchor="middle"
                  fill="#FCA5A5"
                  fontSize="10"
                  fontWeight="600"
                >
                  ICS / 网桥互通
                </text>
              </g>
            )}

            {/* Active Simulation Edges */}
            {activeEdges.map((edge, idx) => {
              const d = buildEdgePath(edge.from, edge.to);
              const style = TONE_STYLES[edge.tone];
              const pathId = `dual-active-path-${idx}-${edge.from}-${edge.to}`;
              return (
                <g key={pathId}>
                  <path
                    id={pathId}
                    d={d}
                    fill="none"
                    stroke={style.stroke}
                    strokeWidth={edge.isCurrent ? 3.5 : 2.5}
                    strokeOpacity={edge.isCurrent ? 1 : 0.65}
                    strokeDasharray="10 6"
                    className="animate-dash-flow"
                  />
                  {edge.isCurrent && (
                    <circle
                      r="6.5"
                      fill={style.stroke}
                      filter="url(#packetGlowDual)"
                    >
                      <animateMotion dur="1.1s" repeatCount="indefinite" path={d} />
                    </circle>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Node Cards */}
          {/* 1. App */}
          <TopologyCard
            pos={NODE_POS.app}
            className={getNodeStyle('app')}
            selected={selectedTopicId === 'app'}
            onClick={() => onInspectTopic('app')}
            icon={<AppWindow className="h-3.5 w-3.5 text-sky-300" />}
            title="应用程序"
            subtitle="浏览器 / SSH"
          />

          {/* 2. Windows Route Engine */}
          <TopologyCard
            pos={NODE_POS['route-engine']}
            className={getNodeStyle('route-engine')}
            selected={selectedTopicId === 'route-engine'}
            onClick={() => onInspectTopic('route-engine')}
            icon={<Cpu className="h-3.5 w-3.5 text-indigo-300" />}
            title="Windows 路由表"
            subtitle="最长前缀匹配 LPM"
          />

          {/* 3. Wi-Fi NIC */}
          <TopologyCard
            pos={NODE_POS['nic-wifi']}
            className={getNodeStyle('nic-wifi', !config.wifiEnabled)}
            selected={selectedTopicId === 'nic-wifi'}
            onClick={() => onInspectTopic('nic-wifi')}
            icon={
              config.wifiEnabled ? (
                <Wifi className="h-3.5 w-3.5 text-sky-400" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-rose-400" />
              )
            }
            title="无线网卡 Wi-Fi"
            subtitle={config.wifiEnabled ? '192.168.1.105' : '已断开连接'}
            meta={config.wifiEnabled ? 'GW .1.1 · M:25' : '无默认路由'}
          />

          {/* 4. Ethernet NIC */}
          <TopologyCard
            pos={NODE_POS['nic-eth']}
            className={getNodeStyle('nic-eth')}
            selected={selectedTopicId === 'nic-eth'}
            onClick={() => onInspectTopic('nic-eth')}
            icon={<Cable className="h-3.5 w-3.5 text-emerald-400" />}
            title="有线网卡 Eth"
            subtitle="192.168.50.100"
            meta={
              config.ethGatewayEnabled
                ? '⚠ 含默认网关 .50.1'
                : '默认网关：已留空'
            }
            metaTone={config.ethGatewayEnabled ? 'danger' : 'safe'}
          />

          {/* 5. Internet */}
          <TopologyCard
            pos={NODE_POS.internet}
            className={getNodeStyle('internet')}
            selected={selectedTopicId === 'internet'}
            onClick={() => onInspectTopic('internet')}
            icon={<Globe className="h-3.5 w-3.5 text-sky-400" />}
            title="互联网 (公网)"
            subtitle="baidu.com · 110.242.68.66"
          />

          {/* 6. Home Switch */}
          <TopologyCard
            pos={NODE_POS.switch}
            className={getNodeStyle('switch')}
            selected={selectedTopicId === 'switch'}
            onClick={() => onInspectTopic('switch')}
            icon={<Network className="h-3.5 w-3.5 text-emerald-400" />}
            title="内网交换机"
            subtitle="192.168.50.0/24"
          />

          {/* 7. NAS */}
          <TopologyCard
            pos={NODE_POS.nas}
            className={getNodeStyle('nas')}
            selected={selectedTopicId === 'nas'}
            onClick={() => onInspectTopic('nas')}
            icon={<HardDrive className="h-3.5 w-3.5 text-emerald-300" />}
            title="家庭 NAS"
            subtitle="192.168.50.10"
          />

          {/* 8. LAN Router */}
          <TopologyCard
            pos={NODE_POS.router}
            className={getNodeStyle('router')}
            selected={selectedTopicId === 'router'}
            onClick={() => onInspectTopic('router')}
            icon={<Router className="h-3.5 w-3.5 text-emerald-300" />}
            title="内网路由器"
            subtitle="192.168.50.1"
          />

          {/* 9. Subnet Server */}
          <TopologyCard
            pos={NODE_POS.subnet}
            className={getNodeStyle('subnet')}
            selected={selectedTopicId === 'subnet'}
            onClick={() => onInspectTopic('subnet')}
            icon={<Server className="h-3.5 w-3.5 text-teal-300" />}
            title="实验室子网"
            subtitle="10.0.0.5"
          />

          {/* Active Packet Callout Chip floating near active node */}
          {activeHop && (
            <div
              className={`pointer-events-none absolute z-20 -translate-x-1/2 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium whitespace-nowrap shadow-lg ${
                TONE_STYLES[activeHop.tone].border
              } bg-[#0B1222]/95 ${TONE_STYLES[activeHop.tone].text}`}
              style={{
                left: `${Math.min(Math.max(NODE_POS[activeHop.nodeId].x / 10, 14), 84)}%`,
                top: `${
                  NODE_POS[activeHop.nodeId].y < 150
                    ? (NODE_POS[activeHop.nodeId].y + 52) / 5.1
                    : (NODE_POS[activeHop.nodeId].y - 54) / 5.1
                }%`,
              }}
            >
              {activeHop.packetLabel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface TopologyCardProps {
  pos: NodePos;
  className: string;
  selected?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  meta?: string;
  metaTone?: 'safe' | 'danger';
}

function TopologyCard({
  pos,
  className,
  selected,
  onClick,
  icon,
  title,
  subtitle,
  meta,
  metaTone,
}: TopologyCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`查看节点“${title}”的详细原理`}
      className={`group absolute z-10 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-lg border px-2.5 py-2 text-left transition-all duration-150 hover:z-20 hover:border-sky-400/80 hover:shadow-lg focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-sky-400 ${className} ${
        selected ? 'ring-2 ring-sky-400' : ''
      }`}
      style={{
        left: `${(pos.x / 1000) * 100}%`,
        top: `${(pos.y / 510) * 100}%`,
        width: `${(pos.w / 1000) * 100}%`,
        minWidth: '112px',
      }}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0" aria-hidden="true">
            {icon}
          </span>
          <span className="whitespace-nowrap text-[11.5px] font-semibold text-slate-100">
            {title}
          </span>
        </div>
        <span className="shrink-0 text-[9px] text-slate-500 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          原理
        </span>
      </div>
      <div className="mt-1 truncate font-mono text-[10px] text-slate-400">{subtitle}</div>
      {meta && (
        <div
          className={`mt-0.5 truncate font-mono text-[10px] font-medium ${
            metaTone === 'danger' ? 'text-rose-300' : 'text-emerald-300/90'
          }`}
        >
          {meta}
        </div>
      )}
    </button>
  );
}
