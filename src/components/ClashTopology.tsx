import {
  AlertTriangle,
  CheckCircle2,
  Chrome,
  Cpu,
  Database,
  Filter,
  Gamepad2,
  Globe,
  Info,
  Layers,
  Network,
  Radio,
  Server,
  ShieldAlert,
  Smartphone,
  Workflow,
} from 'lucide-react';
import type { KnowledgeTopicId } from '../knowledge/networkKnowledge';
import type {
  ClashConfig,
  ClashNodeId,
  ClashSimulationResult,
  TrafficTone,
} from '../simulation/types';
import { TONE_STYLES } from './toneStyles';

interface ClashTopologyProps {
  config: ClashConfig;
  simulation: ClashSimulationResult | null;
  currentStep: number;
  selectedTopicId: KnowledgeTopicId | null;
  onInspectTopic: (topicId: KnowledgeTopicId, tab?: 'beginner' | 'code') => void;
}

interface NodePos {
  x: number;
  y: number;
  w: number;
}

const CLASH_NODE_POS: Record<ClashNodeId, NodePos> = {
  chrome: { x: 96, y: 105, w: 146 },
  game: { x: 96, y: 270, w: 146 },
  'lan-device': { x: 96, y: 445, w: 146 },
  'os-stack': { x: 292, y: 220, w: 150 },
  'tun-nic': { x: 292, y: 375, w: 150 },
  'clash-inbound': { x: 520, y: 112, w: 162 },
  'clash-dns': { x: 520, y: 245, w: 162 },
  'clash-rules': { x: 520, y: 378, w: 162 },
  'upstream-dns': { x: 748, y: 118, w: 148 },
  'phys-nic': { x: 748, y: 378, w: 148 },
  'proxy-server': { x: 920, y: 225, w: 138 },
  'direct-target': { x: 920, y: 430, w: 138 },
};

function buildClashEdgePath(
  fromId: ClashNodeId,
  toId: ClashNodeId,
  isAntiLoop = false
): string {
  const a = CLASH_NODE_POS[fromId];
  const b = CLASH_NODE_POS[toId];

  // Dedicated high-clarity arc for anti-loop bypass (Rules -> Physical NIC skipping TUN)
  if (isAntiLoop && fromId === 'clash-rules' && toId === 'phys-nic') {
    return `M ${a.x + 76} ${a.y} Q ${(a.x + b.x) / 2} ${a.y + 72}, ${b.x - 70} ${b.y}`;
  }

  // LAN device directly curving along bottom to physical NIC
  if (fromId === 'lan-device' && toId === 'phys-nic') {
    return `M ${a.x + 68} ${a.y + 8} C 280 510, 560 510, ${b.x - 20} ${b.y + 34}`;
  }

  // Physical NIC back to Inbound (for LAN device entering :7890)
  if (fromId === 'phys-nic' && toId === 'clash-inbound') {
    return `M ${a.x - 30} ${a.y - 32} C 680 245, 645 140, ${b.x + 76} ${b.y + 8}`;
  }

  // Chrome direct to Clash DNS or Upstream DNS
  if (fromId === 'chrome' && toId === 'upstream-dns') {
    return `M ${a.x + 66} ${a.y - 16} C 310 24, 560 24, ${b.x - 50} ${b.y - 26}`;
  }

  // Rules -> Upstream DNS (DNS leak trap)
  if (fromId === 'clash-rules' && toId === 'upstream-dns') {
    return `M ${a.x + 76} ${a.y - 18} C 645 310, 650 170, ${b.x - 68} ${b.y + 10}`;
  }

  // Upstream DNS -> Rules return
  if (fromId === 'upstream-dns' && toId === 'clash-rules') {
    return `M ${a.x - 68} ${a.y + 18} C 668 185, 668 325, ${b.x + 76} ${b.y - 10}`;
  }

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dy) < 25) {
    return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  }
  const cx1 = a.x + dx * 0.45;
  const cy1 = a.y;
  const cx2 = a.x + dx * 0.55;
  const cy2 = b.y;
  return `M ${a.x} ${a.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${b.x} ${b.y}`;
}

export function ClashTopology({
  config,
  simulation,
  currentStep,
  selectedTopicId,
  onInspectTopic,
}: ClashTopologyProps) {
  const visibleHops = simulation ? simulation.hops.slice(0, currentStep + 1) : [];
  const activeHop = visibleHops.at(-1) ?? null;

  const visitedNodes = new Set<ClashNodeId>(visibleHops.map((h) => h.nodeId));
  const activeEdges = visibleHops
    .filter((h) => h.edgeFrom && h.edgeTo)
    .map((h) => ({
      from: h.edgeFrom!,
      to: h.edgeTo!,
      tone: h.tone,
      isCurrent: activeHop?.stepIndex === h.stepIndex,
      isAntiLoop: Boolean(h.isAntiLoopEdge),
      isDnsLeak: Boolean(h.isDnsLeakEdge),
    }));

  const isTun = config.inboundMode === 'tun';
  const showAntiLoopCallout = visibleHops.some((h) => h.showAntiLoopCallout);
  const showDnsLeakEdge = visibleHops.some((h) => h.isDnsLeakEdge);

  const staticEdges: Array<{
    from: ClashNodeId;
    to: ClashNodeId;
    dashed?: boolean;
    dim?: boolean;
  }> = [
    { from: 'chrome', to: 'os-stack', dim: !isTun },
    { from: 'chrome', to: 'clash-inbound', dashed: isTun, dim: isTun },
    { from: 'game', to: 'os-stack' },
    { from: 'os-stack', to: 'tun-nic', dashed: !isTun, dim: !isTun },
    { from: 'tun-nic', to: 'clash-inbound', dashed: !isTun, dim: !isTun },
    { from: 'os-stack', to: 'phys-nic', dashed: true, dim: isTun },
    { from: 'clash-inbound', to: 'clash-dns' },
    { from: 'clash-dns', to: 'clash-rules' },
    { from: 'clash-dns', to: 'upstream-dns', dashed: true },
    { from: 'phys-nic', to: 'proxy-server' },
    { from: 'phys-nic', to: 'direct-target' },
    { from: 'lan-device', to: 'phys-nic', dashed: !config.allowLan, dim: !config.allowLan },
  ];

  const getNodeStyle = (nodeId: ClashNodeId, dimmed = false) => {
    const isCurrent = activeHop?.nodeId === nodeId;
    const isVisited = visitedNodes.has(nodeId);
    const tone: TrafficTone | undefined = isCurrent
      ? activeHop?.tone
      : visibleHops.find((h) => h.nodeId === nodeId)?.tone;

    if (isCurrent && tone) {
      const s = TONE_STYLES[tone];
      return `${s.border} ${s.surface} ring-1 ring-inset ring-white/15 shadow-lg`;
    }
    if (isVisited && tone) {
      const s = TONE_STYLES[tone];
      return `${s.border} bg-[#131C31]`;
    }
    if (dimmed) {
      return 'border-slate-800/80 bg-[#0D1320]/70 opacity-50';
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
            Clash (Mihomo) 软路由全链路透视画布
          </h2>
          <p className="text-xs text-slate-400">
            点击任意模块、虚线“防死循环”标注，随时查看大白话讲解与 Clash Go 源码实现
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-xs bg-violet-400" aria-hidden="true" />
            代理加密隧道
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-xs bg-emerald-400" aria-hidden="true" />
            DIRECT 直连
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-xs bg-rose-400" aria-hidden="true" />
            DNS 泄露 / 绕过 / 拒绝
          </span>
        </div>
      </div>

      {/* Contextual Alert */}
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
                  : 'border-violet-500/45 bg-violet-950/30 text-violet-100'
          }`}
        >
          {simulation.alert.severity === 'danger' ? (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          ) : simulation.alert.severity === 'warn' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          ) : simulation.alert.severity === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{simulation.alert.title}</p>
            <p className="mt-0.5 leading-relaxed opacity-90">{simulation.alert.message}</p>
          </div>
        </div>
      )}

      {/* Stage Canvas */}
      <div className="overflow-x-auto rounded-lg border border-slate-800/80 bg-[#080D18]">
        <div
          data-testid="clash-topology"
          className="relative mx-auto min-w-[820px] aspect-[1000/530]"
          style={{
            backgroundImage:
              'radial-gradient(rgba(148, 163, 184, 0.11) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          {/* Clash Core Bounding Box */}
          <div
            className="pointer-events-none absolute rounded-xl border border-dashed border-violet-500/35 bg-violet-950/12"
            style={{ left: '42.4%', top: '7%', width: '19.2%', height: '77%' }}
          >
            <div className="px-2.5 py-1.5 text-center text-[11px] font-medium text-violet-300">
              Clash (Mihomo) 核心
            </div>
          </div>

          {/* OS Kernel Stack Bounding Box */}
          <div
            className="pointer-events-none absolute rounded-xl border border-dashed border-slate-700/75 bg-slate-900/25"
            style={{ left: '20.5%', top: '28%', width: '17.4%', height: '56%' }}
          >
            <div className="px-2 py-1.5 text-center text-[10px] font-medium text-slate-400">
              操作系统内核层
            </div>
          </div>

          {/* SVG Links + Animated Packets */}
          <svg
            viewBox="0 0 1000 530"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <filter id="packetGlowClash" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Static Connections */}
            {staticEdges.map((edge) => {
              const d = buildClashEdgePath(edge.from, edge.to);
              return (
                <path
                  key={`${edge.from}-${edge.to}`}
                  d={d}
                  fill="none"
                  stroke={edge.dim ? 'rgba(71, 85, 105, 0.25)' : 'rgba(100, 116, 139, 0.38)'}
                  strokeWidth={1.75}
                  strokeDasharray={edge.dashed ? '5 5' : undefined}
                />
              );
            })}

            {/* Always show subtle anti-loop dashed guide line between Rules and Physical NIC */}
            <path
              d={buildClashEdgePath('clash-rules', 'phys-nic', true)}
              fill="none"
              stroke={
                showAntiLoopCallout
                  ? 'rgba(167, 139, 250, 0.85)'
                  : 'rgba(148, 163, 184, 0.35)'
              }
              strokeWidth={showAntiLoopCallout ? 2.5 : 1.5}
              strokeDasharray="6 5"
              className={showAntiLoopCallout ? 'animate-dash-flow' : undefined}
            />

            {/* Active Animated Simulation Edges */}
            {activeEdges.map((edge, idx) => {
              const d = buildClashEdgePath(edge.from, edge.to, edge.isAntiLoop);
              const style = TONE_STYLES[edge.tone];
              const pathId = `clash-edge-${idx}-${edge.from}-${edge.to}`;
              return (
                <g key={pathId}>
                  <path
                    id={pathId}
                    d={d}
                    fill="none"
                    stroke={style.stroke}
                    strokeWidth={edge.isCurrent ? 3.5 : 2.5}
                    strokeOpacity={edge.isCurrent ? 1 : 0.7}
                    strokeDasharray={edge.isAntiLoop || edge.isDnsLeak ? '8 5' : '10 6'}
                    className="animate-dash-flow"
                  />
                  {edge.isCurrent && (
                    <circle r="6.5" fill={style.stroke} filter="url(#packetGlowClash)">
                      <animateMotion dur="1.15s" repeatCount="indefinite" path={d} />
                    </circle>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Clickable Anti-Loop Annotation Button */}
          <button
            type="button"
            onClick={() => onInspectTopic('anti-loop-principle', 'code')}
            aria-label="查看防死循环 Socket 绑定物理网卡的原理与源码"
            className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 cursor-pointer whitespace-nowrap rounded-md border px-2.5 py-1 text-[10.5px] font-semibold transition-all hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-violet-400 ${
              showAntiLoopCallout
                ? 'border-violet-400/85 bg-[#1E1438] text-violet-200 shadow-md'
                : 'border-slate-600/70 bg-[#0E1525] text-slate-300 hover:border-violet-400/70 hover:text-violet-200'
            }`}
            style={{ left: '63.6%', top: '84.5%' }}
          >
            Socket 绑定物理网卡 / 跳过 TUN 路由，防死循环 · 看源码
          </button>

          {/* Clickable DNS Leak Callout Button */}
          {showDnsLeakEdge && (
            <button
              type="button"
              onClick={() => onInspectTopic('geoip-no-resolve-trap', 'code')}
              aria-label="查看 GEOIP 未加 no-resolve 导致 DNS 泄露的原理与源码"
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2 cursor-pointer whitespace-nowrap rounded-md border border-rose-400/85 bg-[#2C111B] px-2.5 py-1 text-[10px] font-semibold text-rose-200 shadow-md transition-transform hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-rose-400"
              style={{ left: '74.8%', top: '8.8%' }}
            >
              ⚠ 暂停匹配 · 查上游 DNS (点我看源码)
            </button>
          )}

          {/* Nodes */}
          <ClashNodeCard
            pos={CLASH_NODE_POS.chrome}
            className={getNodeStyle('chrome')}
            selected={selectedTopicId === 'chrome'}
            onClick={() => onInspectTopic('chrome')}
            icon={<Chrome className="h-3.5 w-3.5 text-sky-400" />}
            title="Chrome 浏览器"
            subtitle="支持系统代理"
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS.game}
            className={getNodeStyle('game')}
            selected={selectedTopicId === 'game'}
            onClick={() => onInspectTopic('game')}
            icon={<Gamepad2 className="h-3.5 w-3.5 text-amber-300" />}
            title="Game.exe 终端"
            subtitle="不读取系统代理"
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['lan-device']}
            className={getNodeStyle('lan-device')}
            selected={selectedTopicId === 'lan-device'}
            onClick={() => onInspectTopic('lan-device')}
            icon={<Smartphone className="h-3.5 w-3.5 text-emerald-300" />}
            title="内网其他设备"
            subtitle="192.168.50.25"
            meta={config.allowLan ? 'Allow LAN: 放行' : 'Allow LAN: 关闭'}
            metaTone={config.allowLan ? 'safe' : 'muted'}
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['os-stack']}
            className={getNodeStyle('os-stack')}
            selected={selectedTopicId === 'os-stack'}
            onClick={() => onInspectTopic('os-stack')}
            icon={<Cpu className="h-3.5 w-3.5 text-indigo-300" />}
            title="系统路由表"
            subtitle={isTun ? '0/1 & 128/1 → TUN' : '仅 0.0.0.0/0 物理口'}
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['tun-nic']}
            className={getNodeStyle('tun-nic', !isTun)}
            selected={selectedTopicId === 'tun-nic'}
            onClick={() => onInspectTopic('tun-nic')}
            icon={<Layers className="h-3.5 w-3.5 text-violet-300" />}
            title="Clash-TUN 网卡"
            subtitle={isTun ? '198.18.0.1 · 已接管' : '未启用 (系统代理)'}
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['clash-inbound']}
            className={getNodeStyle('clash-inbound')}
            selected={selectedTopicId === 'clash-inbound'}
            onClick={() => onInspectTopic('clash-inbound')}
            icon={<Workflow className="h-3.5 w-3.5 text-violet-300" />}
            title="Inbound 入站"
            subtitle={
              config.allowLan
                ? isTun
                  ? 'TUN + 0.0.0.0:7890'
                  : '0.0.0.0:7890'
                : isTun
                  ? 'TUN + 127.0.0.1:7890'
                  : '127.0.0.1:7890'
            }
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['clash-dns']}
            className={getNodeStyle('clash-dns')}
            selected={selectedTopicId === 'clash-dns'}
            onClick={() => onInspectTopic('clash-dns')}
            icon={<Database className="h-3.5 w-3.5 text-sky-300" />}
            title="DNS 引擎"
            subtitle={
              config.dnsMode === 'fake_ip'
                ? 'Fake-IP 198.18.0.0/16'
                : 'Real-IP 传统解析'
            }
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['clash-rules']}
            className={getNodeStyle('clash-rules')}
            selected={selectedTopicId === 'clash-rules'}
            onClick={() => onInspectTopic('clash-rules')}
            icon={<Filter className="h-3.5 w-3.5 text-violet-300" />}
            title="规则瀑布流"
            subtitle={
              config.geoipBeforeDomain
                ? config.geoipNoResolve
                  ? 'GEOIP 置顶 (no-resolve)'
                  : '⚠ GEOIP 置顶无防解析'
                : '域名规则优先 (推荐)'
            }
            metaTone={config.geoipBeforeDomain && !config.geoipNoResolve ? 'danger' : 'safe'}
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['upstream-dns']}
            className={getNodeStyle('upstream-dns')}
            selected={selectedTopicId === 'upstream-dns'}
            onClick={() => onInspectTopic('upstream-dns')}
            icon={<Radio className="h-3.5 w-3.5 text-amber-300" />}
            title="本地上游 DNS"
            subtitle="223.5.5.5 (ISP)"
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['phys-nic']}
            className={getNodeStyle('phys-nic')}
            selected={selectedTopicId === 'phys-nic'}
            onClick={() => onInspectTopic('phys-nic')}
            icon={<Network className="h-3.5 w-3.5 text-emerald-400" />}
            title="物理网卡"
            subtitle="Wi-Fi 192.168.1.105"
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['proxy-server']}
            className={getNodeStyle('proxy-server')}
            selected={selectedTopicId === 'proxy-server'}
            onClick={() => onInspectTopic('proxy-server')}
            icon={<Server className="h-3.5 w-3.5 text-violet-300" />}
            title="海外代理节点"
            subtitle="加密隧道 → 外网"
          />

          <ClashNodeCard
            pos={CLASH_NODE_POS['direct-target']}
            className={getNodeStyle('direct-target')}
            selected={selectedTopicId === 'direct-target'}
            onClick={() => onInspectTopic('direct-target')}
            icon={<Globe className="h-3.5 w-3.5 text-emerald-300" />}
            title="直连目标"
            subtitle="bilibili / 8.8.8.8"
          />

          {/* Floating Active Packet Callout */}
          {activeHop && (
            <div
              className={`pointer-events-none absolute z-20 -translate-x-1/2 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium whitespace-nowrap shadow-lg ${
                TONE_STYLES[activeHop.tone].border
              } bg-[#0B1222]/95 ${TONE_STYLES[activeHop.tone].text}`}
              style={{
                left: `${Math.min(Math.max(CLASH_NODE_POS[activeHop.nodeId].x / 10, 15), 83)}%`,
                top: `${
                  CLASH_NODE_POS[activeHop.nodeId].y < 140
                    ? (CLASH_NODE_POS[activeHop.nodeId].y + 46) / 5.3
                    : (CLASH_NODE_POS[activeHop.nodeId].y - 52) / 5.3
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

interface ClashNodeCardProps {
  pos: NodePos;
  className: string;
  selected?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  meta?: string;
  metaTone?: 'safe' | 'danger' | 'muted';
}

function ClashNodeCard({
  pos,
  className,
  selected,
  onClick,
  icon,
  title,
  subtitle,
  meta,
  metaTone,
}: ClashNodeCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`查看节点“${title}”的原理与源码`}
      className={`group absolute z-10 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-lg border px-2.5 py-2 text-left transition-all duration-150 hover:z-20 hover:border-violet-400/80 hover:shadow-lg focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-violet-400 ${className} ${
        selected ? 'ring-2 ring-violet-400' : ''
      }`}
      style={{
        left: `${(pos.x / 1000) * 100}%`,
        top: `${(pos.y / 530) * 100}%`,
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
      <div
        className={`mt-1 truncate font-mono text-[10px] ${
          metaTone === 'danger' ? 'text-rose-300' : 'text-slate-400'
        }`}
      >
        {subtitle}
      </div>
      {meta && (
        <div
          className={`mt-0.5 truncate font-mono text-[10px] ${
            metaTone === 'safe' ? 'text-emerald-300' : 'text-slate-500'
          }`}
        >
          {meta}
        </div>
      )}
    </button>
  );
}
