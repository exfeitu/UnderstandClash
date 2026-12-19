import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Link2,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  buildKernelCrossingPlan,
  KERNEL_MODE_META,
  KERNEL_NODES,
  type CrossingTone,
  type KernelCrossingModeId,
  type KernelCrossingOptions,
  type KernelCrossingPlan,
  type KernelCrossingStep,
  type KernelNodeId,
} from '../../../simulation/kernelCrossingEngine';
import type { MultiOverlayTarget } from '../../../simulation/lifecycle3d/types';

interface KernelCrossingPanelProps {
  options: KernelCrossingOptions;
  isSyncedTo3D: boolean;
  syncedStepIndex: number;
  isPacketInsideHost: boolean;
  onChangeOptions: (patch: Partial<KernelCrossingOptions>) => void;
  onResyncTo3D: () => void;
}

const SYSCALL_Y = 176;

const TONE_HEX: Record<CrossingTone, string> = {
  sky: '#0284c7',
  indigo: '#4f46e5',
  emerald: '#059669',
  amber: '#d97706',
  rose: '#e11d48',
  teal: '#0d9488',
};

const TONE_SOFT_BG: Record<CrossingTone, string> = {
  sky: 'bg-sky-50 text-sky-800 border-sky-200',
  indigo: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  rose: 'bg-rose-50 text-rose-800 border-rose-200',
  teal: 'bg-teal-50 text-teal-800 border-teal-200',
};

/**
 * Computes clean anchor points and smooth SVG Bezier paths between two kernel/user nodes,
 * offsetting left/right ports on U-turn nodes (clash, tailscale, ngrok) so upward and downward
 * crossings never overlap.
 */
function buildStepCurve(step: KernelCrossingStep): {
  d: string;
  midX: number;
  midY: number;
  crossX: number | null;
} {
  const src = KERNEL_NODES[step.from];
  const dst = KERNEL_NODES[step.to];

  let x1 = src.x;
  let y1 = src.y;
  let x2 = dst.x;
  let y2 = dst.y;

  // Offset ports on nodes that both receive upward traffic and emit downward traffic
  const getBottomPortX = (id: KernelNodeId, role: 'in' | 'out') => {
    const n = KERNEL_NODES[id];
    if (id === 'clash') return role === 'in' ? n.x - 34 : n.x + 34;
    if (id === 'tailscale') return role === 'in' ? n.x - 36 : n.x + 36;
    if (id === 'ngrok') return role === 'in' ? n.x - 24 : n.x + 24;
    if (id === 'app' && step.plane === 'control') return n.x + 38;
    return n.x;
  };

  if (step.crossesBoundary && step.direction === 'down') {
    x1 = getBottomPortX(step.from, 'out');
    y1 = src.y + src.h / 2;
    x2 = dst.x;
    y2 = dst.y - dst.h / 2;
    // Slightly shift target entry when Clash/Tailscale returns to k_route vs k_utun
    if (step.from === 'clash' && step.to === 'k_route') {
      x2 = dst.x - 30;
    } else if (step.from === 'tailscale' && step.to === 'k_route') {
      x2 = dst.x + 92;
    } else if (step.from === 'app' && step.to === 'k_socket' && step.plane === 'control') {
      x2 = dst.x + 38;
    }
    const c1y = y1 + (y2 - y1) * 0.48;
    const c2y = y2 - (y2 - y1) * 0.48;
    const d = `M ${x1} ${y1} C ${x1} ${c1y}, ${x2} ${c2y}, ${x2} ${y2}`;
    const tCross = (SYSCALL_Y - y1) / Math.max(1, y2 - y1);
    const crossX = x1 + (x2 - x1) * Math.min(0.95, Math.max(0.05, tCross));
    return { d, midX: (x1 + x2) / 2, midY: (y1 + y2) / 2, crossX };
  }

  if (step.crossesBoundary && step.direction === 'up') {
    x1 = src.x;
    y1 = src.y - src.h / 2;
    x2 = getBottomPortX(step.to, 'in');
    y2 = dst.y + dst.h / 2;
    if (step.from === 'k_utun' && step.to === 'clash') {
      x1 = src.x + 12;
    } else if (step.from === 'k_tailscale0' && step.to === 'tailscale') {
      x1 = src.x - 18;
    } else if (step.from === 'k_socket' && step.to === 'clash' && step.plane === 'control') {
      x1 = src.x + 42;
      x2 = dst.x - 56;
    } else if (step.from === 'k_route' && step.to === 'ngrok') {
      x1 = src.x + 86;
    }
    const c1y = y1 - (y1 - y2) * 0.45;
    const c2y = y2 + (y1 - y2) * 0.45;
    const d = `M ${x1} ${y1} C ${x1} ${c1y}, ${x2} ${c2y}, ${x2} ${y2}`;
    const tCross = (SYSCALL_Y - y1) / Math.min(-1, y2 - y1);
    const crossX = x1 + (x2 - x1) * Math.min(0.95, Math.max(0.05, tCross));
    return { d, midX: (x1 + x2) / 2, midY: (y1 + y2) / 2, crossX };
  }

  // Internal kernel/hardware hops
  const dx = dst.x - src.x;
  const dy = dst.y - src.y;
  if (Math.abs(dy) < 28) {
    // Horizontal link on same row
    x1 = dx >= 0 ? src.x + src.w / 2 : src.x - src.w / 2;
    x2 = dx >= 0 ? dst.x - dst.w / 2 : dst.x + dst.w / 2;
    y1 = src.y;
    y2 = dst.y;
    // If jumping over k_route (k_socket -> k_lo), arch cleanly above row
    if (step.from === 'k_socket' && step.to === 'k_lo') {
      y1 = src.y - 12;
      y2 = dst.y - 12;
      const archY = src.y - 46;
      const d = `M ${x1} ${y1} Q ${(x1 + x2) / 2} ${archY}, ${x2} ${y2}`;
      return { d, midX: (x1 + x2) / 2, midY: archY + 12, crossX: null };
    }
    const d = `M ${x1} ${y1} L ${x2} ${y2}`;
    return { d, midX: (x1 + x2) / 2, midY: (y1 + y2) / 2, crossX: null };
  }

  // Vertical or diagonal internal link
  if (dy > 0) {
    y1 = src.y + src.h / 2;
    y2 = dst.y - dst.h / 2;
  } else {
    y1 = src.y - src.h / 2;
    y2 = dst.y + dst.h / 2;
  }
  const c1y = y1 + (y2 - y1) * 0.45;
  const c2y = y2 - (y2 - y1) * 0.45;
  const d = `M ${x1} ${y1} C ${x1} ${c1y}, ${x2} ${c2y}, ${x2} ${y2}`;
  return { d, midX: (x1 + x2) / 2, midY: (y1 + y2) / 2, crossX: null };
}

interface CutawaySvgProps {
  plan: KernelCrossingPlan;
  activeStepIndex: number;
  options: KernelCrossingOptions;
  compact: boolean;
  onSelectStep: (idx: number) => void;
}

function KernelCutawaySvg({
  plan,
  activeStepIndex,
  options,
  compact,
  onSelectStep,
}: CutawaySvgProps) {
  const activeStep = plan.steps[activeStepIndex] ?? plan.steps[0];
  const activeNodeSet = useMemo(() => new Set(plan.activeNodes), [plan.activeNodes]);

  // Determine whether Fake-IP ledger has been written or read up to activeStepIndex
  const ledgerState = useMemo(() => {
    if (!plan.fakeIpLedger) return null;
    let written = false;
    let read = false;
    for (let i = 0; i <= activeStepIndex; i++) {
      const st = plan.steps[i];
      if (st?.writesFakeIpLedger) written = true;
      if (st?.readsFakeIpLedger) read = true;
    }
    return {
      ...plan.fakeIpLedger,
      written,
      read,
    };
  }, [plan, activeStepIndex]);

  // Precompute crossing sequence numbers for data plane steps
  const stepGeometries = useMemo(() => {
    let dataNum = 0;
    return plan.steps.map((step) => {
      const geo = buildStepCurve(step);
      let crossingBadge: string | null = null;
      if (step.crossesBoundary) {
        if (step.plane === 'control') {
          crossingBadge = 'DNS';
        } else {
          dataNum += 1;
          crossingBadge = step.isLoopHop ? '∞' : `${dataNum}`;
        }
      }
      return { step, geo, crossingBadge };
    });
  }, [plan.steps]);

  const nodeList = Object.values(KERNEL_NODES);

  return (
    <svg
      viewBox="0 0 920 500"
      className="h-auto w-full select-none"
      role="img"
      aria-label={`单机内核态与用户态穿越剖面图：${plan.modeTitle}`}
      data-testid="kernel-cutaway-svg"
    >
      <defs>
        {(['sky', 'indigo', 'emerald', 'amber', 'rose', 'teal'] as CrossingTone[]).map((tone) => (
          <marker
            key={tone}
            id={`kc-arrow-${tone}`}
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={TONE_HEX[tone]} />
          </marker>
        ))}
        <marker
          id="kc-arrow-muted"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#cbd5e1" />
        </marker>
      </defs>

      {/* Stratum 1: User Space */}
      <rect x="8" y="10" width="904" height="148" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
      <text x="22" y="42" fontSize="12" fontWeight="700" fill="#0f172a">
        用户态
      </text>
      <text x="22" y="58" fontSize="10" fontWeight="500" fill="#64748b">
        User Space
      </text>
      <text x="22" y="76" fontSize="9.5" fill="#94a3b8">
        进程独立沙箱
      </text>
      <text x="22" y="90" fontSize="9.5" fill="#94a3b8">
        不能直触网卡
      </text>

      {/* Red Syscall / FD Boundary */}
      <line
        x1="8"
        y1={SYSCALL_Y}
        x2="912"
        y2={SYSCALL_Y}
        stroke="#e11d48"
        strokeWidth="1.6"
        strokeDasharray="7 5"
      />
      <rect x="14" y={SYSCALL_Y - 10} width="114" height="20" rx="4" fill="#fff1f2" stroke="#fecdd3" strokeWidth="1" />
      <text x="71" y={SYSCALL_Y + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#be123c">
        系统调用 / FD 边界
      </text>
      <text x="281" y={SYSCALL_Y + 12} textAnchor="middle" fontSize="8.8" fill="#9f1239" opacity="0.72">
        Socket FD
      </text>
      <text x="356" y={SYSCALL_Y + 12} textAnchor="middle" fontSize="8.8" fill="#9f1239" opacity="0.72">
        /dev/net/tun
      </text>
      <text x="642" y={SYSCALL_Y + 12} textAnchor="middle" fontSize="8.8" fill="#9f1239" opacity="0.72">
        WireGuard / TLS
      </text>
      <text x="872" y={SYSCALL_Y + 12} textAnchor="middle" fontSize="8.8" fill="#9f1239" opacity="0.72">
        Loopback lo
      </text>

      {/* Stratum 2: Kernel Space */}
      <rect x="8" y="194" width="904" height="196" rx="10" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="1" />
      <text x="22" y="226" fontSize="12" fontWeight="700" fill="#0f172a">
        内核态
      </text>
      <text x="22" y="242" fontSize="10" fontWeight="500" fill="#64748b">
        Kernel Space
      </text>
      <text x="22" y="260" fontSize="9.5" fill="#94a3b8">
        协议栈 · 路由表
      </text>
      <text x="22" y="274" fontSize="9.5" fill="#94a3b8">
        虚拟网卡队列
      </text>

      {/* Stratum 3: Hardware NICs */}
      <rect x="8" y="404" width="904" height="86" rx="10" fill="#f1f5f9" stroke="#e2e8f0" strokeWidth="1" />
      <text x="22" y="438" fontSize="12" fontWeight="700" fill="#0f172a">
        物理硬件
      </text>
      <text x="22" y="454" fontSize="10" fontWeight="500" fill="#64748b">
        Hardware NIC
      </text>
      <text x="22" y="472" fontSize="9.5" fill="#94a3b8">
        L1/L2 物理发射
      </text>

      {/* Routing Loop Crimson Vortex Highlight (when antiLoopEnabled === false) */}
      {plan.hasRoutingLoop && (
        <g data-testid="routing-loop-vortex">
          <ellipse
            cx="355"
            cy="218"
            rx="118"
            ry="152"
            fill="rgba(225, 29, 72, 0.05)"
            stroke="#e11d48"
            strokeWidth="2"
            strokeDasharray="8 6"
          />
          <rect
            x="284"
            y="18"
            width="142"
            height="20"
            rx="4"
            fill="#e11d48"
          />
          <text x="355" y="31.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff">
            死循环漩涡 · 无限重进 TUN
          </text>
        </g>
      )}

      {/* Nodes */}
      {nodeList.map((node) => {
        const usedInPlan = activeNodeSet.has(node.id);
        const isCurrentSrc = activeStep?.from === node.id;
        const isCurrentDst = activeStep?.to === node.id;
        const isHighlighted = isCurrentSrc || isCurrentDst;

        let title = node.title;
        let subtitle = node.subtitle;
        if (node.id === 'app' && options.mode === 'system_proxy' && !options.appHonorsSystemProxy) {
          title = '终端 CLI / 游戏';
          subtitle = '忽略系统代理直连';
        }

        const strokeColor = isCurrentDst
          ? TONE_HEX[activeStep.tone]
          : isCurrentSrc
            ? '#0f172a'
            : usedInPlan
              ? '#94a3b8'
              : '#e2e8f0';
        const strokeW = isHighlighted ? 2.2 : 1.1;
        const fill = isCurrentDst
          ? '#f8fafc'
          : usedInPlan
            ? '#ffffff'
            : '#f8fafc';
        const opacity = usedInPlan || isHighlighted ? 1 : 0.45;

        return (
          <g key={node.id} opacity={opacity}>
            <rect
              x={node.x - node.w / 2}
              y={node.y - node.h / 2}
              width={node.w}
              height={node.h}
              rx="8"
              fill={fill}
              stroke={strokeColor}
              strokeWidth={strokeW}
            />
            <text
              x={node.x}
              y={node.y - (node.id === 'clash' && ledgerState ? 12 : 4)}
              textAnchor="middle"
              fontSize="12"
              fontWeight="700"
              fill="#0f172a"
            >
              {title}
            </text>
            <text
              x={node.x}
              y={node.y + (node.id === 'clash' && ledgerState ? 4 : 14)}
              textAnchor="middle"
              fontSize="10"
              fill="#475569"
            >
              {subtitle}
            </text>

            {/* Embedded Fake-IP Ledger Inside Clash User-Space Process */}
            {node.id === 'clash' && ledgerState && (
              <g>
                <rect
                  x={node.x - node.w / 2 + 8}
                  y={node.y + 11}
                  width={node.w - 16}
                  height="19"
                  rx="4"
                  fill={
                    ledgerState.read
                      ? '#eef2ff'
                      : ledgerState.written
                        ? '#f0fdfa'
                        : '#f8fafc'
                  }
                  stroke={
                    ledgerState.read
                      ? '#6366f1'
                      : ledgerState.written
                        ? '#0d9488'
                        : '#cbd5e1'
                  }
                  strokeWidth="1"
                />
                <text
                  x={node.x}
                  y={node.y + 23.5}
                  textAnchor="middle"
                  fontSize="9.2"
                  fontWeight="600"
                  fill={ledgerState.read ? '#3730a3' : ledgerState.written ? '#0f766e' : '#64748b'}
                >
                  账本 {ledgerState.fakeIp} ⇄ gemini
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Trajectories & Boundary Crossing Waypoints */}
      {stepGeometries.map(({ step, geo, crossingBadge }, idx) => {
        const isActive = idx === activeStepIndex;
        const isPast = idx < activeStepIndex;
        const isControl = step.plane === 'control';
        const strokeColor = isActive || isPast ? TONE_HEX[step.tone] : '#cbd5e1';
        const strokeW = isActive ? 3.5 : isPast ? 2.2 : 1.5;

        return (
          <g
            key={step.id}
            onClick={() => onSelectStep(idx)}
            className="cursor-pointer"
          >
            {/* Invisible hit area for easy clicking */}
            <path d={geo.d} fill="none" stroke="transparent" strokeWidth="14" />

            {/* Soft active glow */}
            {isActive && (
              <path
                d={geo.d}
                fill="none"
                stroke={TONE_HEX[step.tone]}
                strokeWidth="7.5"
                strokeOpacity="0.18"
                strokeLinecap="round"
              />
            )}

            {/* Main path */}
            <path
              d={geo.d}
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeW}
              strokeDasharray={isControl ? '6 4' : step.isLoopHop ? '7 4' : undefined}
              strokeLinecap="round"
              markerEnd={isActive || isPast ? `url(#kc-arrow-${step.tone})` : 'url(#kc-arrow-muted)'}
            />

            {/* Boundary crossing waypoint badge right on red Syscall line */}
            {step.crossesBoundary && geo.crossX !== null && crossingBadge && (
              <g transform={`translate(${geo.crossX}, ${SYSCALL_Y})`}>
                <circle
                  r={crossingBadge === 'DNS' ? 13 : 11}
                  fill={isActive ? TONE_HEX[step.tone] : '#ffffff'}
                  stroke={isActive || isPast ? TONE_HEX[step.tone] : '#94a3b8'}
                  strokeWidth={isActive ? 2 : 1.5}
                />
                <text
                  y="3.5"
                  textAnchor="middle"
                  fontSize={crossingBadge === 'DNS' ? '8.5' : '10'}
                  fontWeight="700"
                  fill={isActive ? '#ffffff' : isPast ? TONE_HEX[step.tone] : '#64748b'}
                >
                  {crossingBadge}
                </text>
              </g>
            )}

            {/* Active step concise callout at curve midpoint (full mode only so compact stays uncluttered) */}
            {!compact && isActive && (() => {
              let calloutY = geo.midY - 12;
              if (step.crossesBoundary && Math.abs(calloutY - SYSCALL_Y) < 24) {
                calloutY = step.direction === 'down' ? SYSCALL_Y - 26 : SYSCALL_Y + 28;
              }
              return (
                <g transform={`translate(${Math.min(820, Math.max(120, geo.midX))}, ${calloutY})`}>
                  <rect
                    x="-74"
                    y="-12"
                    width="148"
                    height="20"
                    rx="4"
                    fill="#0f172a"
                    fillOpacity="0.92"
                  />
                  <text y="1.5" textAnchor="middle" fontSize="9.5" fontWeight="600" fill="#ffffff">
                    {step.gateLabel.length > 18 ? `${step.gateLabel.slice(0, 18)}…` : step.gateLabel}
                  </text>
                </g>
              );
            })()}
          </g>
        );
      })}
    </svg>
  );
}

export function KernelCrossingPanel({
  options,
  isSyncedTo3D,
  syncedStepIndex,
  isPacketInsideHost,
  onChangeOptions,
  onResyncTo3D,
}: KernelCrossingPanelProps) {
  const plan = useMemo(() => buildKernelCrossingPlan(options), [options]);

  const [manualStepIndex, setManualStepIndex] = useState<number>(0);
  const [userSteppedManually, setUserSteppedManually] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [modalOpen, setModalOpen] = useState<boolean>(false);

  // Reset manual step when plan changes length/mode
  useEffect(() => {
    setManualStepIndex((prev) => Math.min(prev, Math.max(0, plan.steps.length - 1)));
  }, [plan.steps.length]);

  // If synced to 3D and not manually playing, follow 3D host step
  const activeStepIndex = useMemo(() => {
    const raw = isSyncedTo3D && !userSteppedManually && !isPlaying ? syncedStepIndex : manualStepIndex;
    return Math.max(0, Math.min(plan.steps.length - 1, raw));
  }, [isSyncedTo3D, userSteppedManually, isPlaying, syncedStepIndex, manualStepIndex, plan.steps.length]);

  const activeStep = plan.steps[activeStepIndex] ?? plan.steps[0];

  // Step auto-playback inside the cutaway
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setManualStepIndex((prev) => (prev + 1) % plan.steps.length);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isPlaying, plan.steps.length]);

  // Esc closes expanded modal
  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const handleSelectStep = (idx: number) => {
    setUserSteppedManually(true);
    setIsPlaying(false);
    setManualStepIndex(Math.max(0, Math.min(plan.steps.length - 1, idx)));
  };

  const handleModeSelect = (mode: KernelCrossingModeId) => {
    setUserSteppedManually(true);
    setIsPlaying(false);
    setManualStepIndex(0);
    onChangeOptions({ mode });
  };

  const handleToggleAntiLoop = () => {
    setUserSteppedManually(true);
    setIsPlaying(false);
    const nextAntiLoop = !options.antiLoopEnabled;
    onChangeOptions({ antiLoopEnabled: nextAntiLoop });
    // Jump directly to the dramatic loop step when turning anti-loop OFF so user immediately sees it
    if (!nextAntiLoop) {
      const nextPlan = buildKernelCrossingPlan({ ...options, antiLoopEnabled: false });
      setManualStepIndex(Math.max(0, nextPlan.steps.length - 1));
    }
  };

  const showAntiLoopSwitch =
    options.mode === 'clash_tun' ||
    (options.mode === 'all_on_conflict' &&
      (options.overlayTarget === 'public-gemini' || !options.clashBypassOverlays));

  const mtuPercent = Math.min(
    100,
    Math.round((activeStep.skBuff.packetBytes / activeStep.skBuff.mtuLimit) * 100)
  );
  const mtuExceeded = activeStep.skBuff.packetBytes > activeStep.skBuff.mtuLimit;

  const renderControlsBar = (isWide: boolean) => (
    <div className="space-y-2.5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
          role="tablist"
          aria-label="单机穿越模式切换"
        >
          {KERNEL_MODE_META.map((m) => {
            const active = options.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleModeSelect(m.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isWide ? m.label : m.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {!isSyncedTo3D || userSteppedManually ? (
            <button
              type="button"
              onClick={() => {
                setUserSteppedManually(false);
                setIsPlaying(false);
                onResyncTo3D();
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              <Link2 className="h-3.5 w-3.5 text-sky-600" />
              <span>恢复同步 3D</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">
              {isPacketInsideHost ? '已随 3D 主机步骤同步' : '包已离机 · 显示最终出站'}
            </span>
          )}

          {!isWide && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Maximize2 className="h-3.5 w-3.5 text-sky-600" />
              <span>放大宽屏剖面</span>
            </button>
          )}
        </div>
      </div>

      {/* Contextual Experiment Switches (Break-It Anti-Loop, Fake-IP, Proxy Honor, Overlay Target) */}
      <div className="flex flex-wrap items-center gap-2 border-y border-slate-100 py-2">
        {showAntiLoopSwitch && (
          <button
            type="button"
            onClick={handleToggleAntiLoop}
            data-testid="toggle-antiloop-btn"
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              options.antiLoopEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : 'border-rose-300 bg-rose-600 text-white hover:bg-rose-700'
            }`}
          >
            {options.antiLoopEnabled ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5" />
            )}
            <span>
              {options.antiLoopEnabled
                ? '防环路标记：已开启（点此拔掉测试死循环）'
                : '防环路标记已拔掉：路由死循环爆发中！（点此恢复）'}
            </span>
          </button>
        )}

        {(options.mode === 'clash_tun' ||
          (options.mode === 'all_on_conflict' && options.overlayTarget === 'public-gemini')) && (
          <button
            type="button"
            onClick={() => {
              setUserSteppedManually(true);
              setManualStepIndex(0);
              onChangeOptions({ fakeIpEnabled: !options.fakeIpEnabled });
            }}
            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              options.fakeIpEnabled
                ? 'border-teal-200 bg-teal-50 text-teal-800'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
          >
            控制面 DNS Fake-IP：{options.fakeIpEnabled ? '开启（虚线写账本）' : '关闭'}
          </button>
        )}

        {options.mode === 'direct' && (
          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => {
                setUserSteppedManually(true);
                setManualStepIndex(0);
                onChangeOptions({ directLanTarget: false });
              }}
              className={`rounded px-2 py-1 text-xs font-medium ${
                !options.directLanTarget ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Wi-Fi 公网 (/0)
            </button>
            <button
              type="button"
              onClick={() => {
                setUserSteppedManually(true);
                setManualStepIndex(0);
                onChangeOptions({ directLanTarget: true });
              }}
              className={`rounded px-2 py-1 text-xs font-medium ${
                options.directLanTarget ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              有线内网 NAS (/24)
            </button>
          </div>
        )}

        {options.mode === 'system_proxy' && (
          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => {
                setUserSteppedManually(true);
                setManualStepIndex(0);
                onChangeOptions({ appHonorsSystemProxy: true });
              }}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                options.appHonorsSystemProxy ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              浏览器（遵守系统代理）
            </button>
            <button
              type="button"
              onClick={() => {
                setUserSteppedManually(true);
                setManualStepIndex(0);
                onChangeOptions({ appHonorsSystemProxy: false });
              }}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                !options.appHonorsSystemProxy ? 'bg-amber-600 text-white' : 'text-slate-600'
              }`}
            >
              终端/游戏（忽略代理直连漏出）
            </button>
          </div>
        )}

        {options.mode === 'all_on_conflict' && (
          <>
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5">
              {(
                [
                  { id: 'lan-nas', label: '内网 NAS (/24)' },
                  { id: 'tailscale', label: 'Tailscale (/10)' },
                  { id: 'public-gemini', label: '公网 Gemini (/1)' },
                ] as Array<{ id: MultiOverlayTarget; label: string }>
              ).map((item) => {
                const active = options.overlayTarget === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setUserSteppedManually(true);
                      setManualStepIndex(0);
                      onChangeOptions({ overlayTarget: item.id });
                    }}
                    className={`rounded px-2 py-1 text-xs font-medium ${
                      active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {options.overlayTarget === 'tailscale' && (
              <button
                type="button"
                onClick={() => {
                  setUserSteppedManually(true);
                  const nextBypass = !options.clashBypassOverlays;
                  onChangeOptions({ clashBypassOverlays: nextBypass });
                  setManualStepIndex(0);
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  options.clashBypassOverlays
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
                }`}
              >
                {options.clashBypassOverlays
                  ? 'Clash 策略：放行 Tailscale（3 次跨态）'
                  : 'Clash 策略：误劫持 WireGuard！（5 次跨态 · MTU 膨胀）'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );

  const renderSkBuffStrip = () => (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-slate-900">内核 sk_buff 随身元数据</span>
          <span className="text-slate-400">·</span>
          <span className="text-slate-600">
            步骤 {String(activeStepIndex + 1).padStart(2, '0')}/{String(plan.steps.length).padStart(2, '0')}
          </span>
          <span className="text-slate-400">·</span>
          <span className="font-medium text-slate-700">
            {activeStep.plane === 'control' ? '控制面 (DNS)' : '数据面 (TCP/UDP)'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleSelectStep(Math.max(0, activeStepIndex - 1))}
            aria-label="剖面上一步"
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:text-slate-900"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setUserSteppedManually(true);
              setIsPlaying((p) => !p);
            }}
            className="inline-flex h-6 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:text-slate-900"
          >
            {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{isPlaying ? '暂停' : '步进演示'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectStep((activeStepIndex + 1) % plan.steps.length)}
            aria-label="剖面下一步"
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:text-slate-900"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Active Step Explanation */}
      <div className="mt-2">
        <div className="text-xs font-semibold text-slate-900">{activeStep.title}</div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{activeStep.detail}</p>
      </div>

      {/* 4 Clean Unboxed sk_buff Fields */}
      <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-200/70 pt-2.5 text-[11px]">
        <div>
          <div className="text-[10px] text-slate-400">出 / 入接口 (in_if → out_if)</div>
          <div className="mt-0.5 font-mono font-semibold text-slate-900">
            {activeStep.skBuff.inIf} → {activeStep.skBuff.outIf}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-400">防环路通行证 (fwmark / bound_if)</div>
          <div
            className={`mt-0.5 font-mono font-semibold ${
              activeStep.skBuff.markSafe ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {activeStep.skBuff.markLabel}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-400">载荷形态 (sk_buff payload)</div>
          <div className="mt-0.5 font-medium text-slate-800">{activeStep.skBuff.payloadState}</div>
        </div>
        <div>
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>包长 / MTU 阈值</span>
            <span className={`font-mono font-semibold ${mtuExceeded ? 'text-rose-700' : 'text-slate-700'}`}>
              {activeStep.skBuff.packetBytes}B / {activeStep.skBuff.mtuLimit}B
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full transition-all ${
                mtuExceeded ? 'bg-rose-600' : mtuPercent > 90 ? 'bg-amber-500' : 'bg-sky-600'
              }`}
              style={{ width: `${mtuPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Crossing Telemetry Line */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200/70 pt-2 text-[11px] text-slate-600">
        <span>
          数据面跨态：<strong className="font-mono text-slate-900">{plan.totalDataCrossings} 次</strong>
        </span>
        <span className="text-slate-300">·</span>
        <span>
          轨迹形态：<strong className="text-slate-900">{plan.trajectoryShapeLabel}</strong>
        </span>
        {plan.totalControlCrossings > 0 && (
          <>
            <span className="text-slate-300">·</span>
            <span>
              DNS 控制面：<strong className="font-mono text-teal-700">{plan.totalControlCrossings} 次</strong>
            </span>
          </>
        )}
      </div>
    </div>
  );

  const renderVerdictAndRoutes = () => (
    <div className="space-y-3">
      {/* Verdict Callout */}
      <div className={`rounded-lg border p-3 text-xs ${TONE_SOFT_BG[plan.verdictTone]}`}>
        <div className="flex items-center gap-1.5 font-semibold">
          {plan.hasRoutingLoop || plan.mtuWarning ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{plan.verdictTitle}</span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed opacity-90">{plan.verdictDetail}</p>
      </div>

      {/* Live Kernel FIB / Policy Routing Table */}
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900">当前内核路由与策略表（按优先级）</span>
          <span className="text-[11px] text-slate-400">LPM 最长前缀匹配</span>
        </div>
        <div className="mt-2 divide-y divide-slate-100">
          {plan.routeTable.map((row) => (
            <div
              key={`${row.prefix}-${row.outIf}`}
              className={`flex items-center justify-between gap-2 py-1.5 text-[11px] ${
                row.status === 'loop_trap'
                  ? 'text-rose-700 font-semibold'
                  : row.status === 'matched' || row.status === 'bypassed'
                    ? 'text-slate-900 font-medium'
                    : 'text-slate-400'
              }`}
            >
              <div className="min-w-0">
                <span className="font-mono">{row.prefix}</span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span>{row.owner}</span>
              </div>
              <span className="shrink-0 font-mono text-[10.5px]">
                {row.status === 'loop_trap'
                  ? `陷阱 → ${row.outIf}`
                  : row.status === 'bypassed'
                    ? `放行 → ${row.outIf}`
                    : row.status === 'matched'
                      ? `命中 → ${row.outIf}`
                      : row.outIf}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Clickable Step Sequence */}
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900">
            单机穿越步骤（共 {plan.steps.length} 步）
          </span>
          <button
            type="button"
            onClick={() => handleSelectStep(0)}
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
          >
            <RotateCcw className="h-3 w-3" />
            <span>重置</span>
          </button>
        </div>
        <div className="mt-2 space-y-1">
          {plan.steps.map((st, idx) => {
            const active = idx === activeStepIndex;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => handleSelectStep(idx)}
                className={`flex w-full items-start justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[11px] transition-colors ${
                  active
                    ? 'bg-sky-50 text-slate-950 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2">
                  <span className="font-mono text-[10px] text-slate-400">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate">{st.title}</div>
                    <div className="text-[10px] text-slate-400">
                      {st.gateLabel}
                      {st.crossesBoundary ? ' · 跨态穿越' : ''}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 font-mono text-[10px] ${
                    st.isLoopHop
                      ? 'text-rose-600 font-bold'
                      : st.plane === 'control'
                        ? 'text-teal-700'
                        : 'text-slate-500'
                  }`}
                >
                  {st.plane === 'control' ? 'DNS' : st.direction === 'up' ? '↑上穿' : st.direction === 'down' ? '↓下穿' : '内核'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* DOCKED INSPECTOR VIEW */}
      <div className="space-y-3 p-3.5">
        {renderControlsBar(false)}

        {/* Interactive SVG Cutaway */}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white p-2">
          <KernelCutawaySvg
            plan={plan}
            activeStepIndex={activeStepIndex}
            options={options}
            compact
            onSelectStep={handleSelectStep}
          />
        </div>

        {renderSkBuffStrip()}
        {renderVerdictAndRoutes()}
      </div>

      {/* EXPANDED WIDE WORKSPACE MODAL */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="单机内核态与用户态穿越剖面工作台"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="flex max-h-[92vh] w-full max-w-[1260px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-[#F8FAFC] shadow-2xl">
            {/* Modal Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  单机「内核态 ↔ 用户态」穿越剖面工作台
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {plan.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="关闭内核剖面全屏窗口"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Controls */}
            <div className="shrink-0 border-b border-slate-200 bg-white px-5 py-2.5">
              {renderControlsBar(true)}
            </div>

            {/* Modal Body: Left Hero SVG + Right Live Inspector */}
            <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-8">
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-800">{plan.modeTitle}</span>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-teal-600" />
                        控制面 (DNS Fake-IP)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block h-0.5 w-4 bg-indigo-600" />
                        数据面 (TCP/UDP)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-rose-600" />
                        系统调用红线
                      </span>
                    </div>
                  </div>
                  <KernelCutawaySvg
                    plan={plan}
                    activeStepIndex={activeStepIndex}
                    options={options}
                    compact={false}
                    onSelectStep={handleSelectStep}
                  />
                </div>

                {renderSkBuffStrip()}
              </div>

              <div className="lg:col-span-4">{renderVerdictAndRoutes()}</div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
