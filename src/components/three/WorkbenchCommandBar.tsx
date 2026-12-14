import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Globe,
  Maximize2,
  Pause,
  Play,
} from 'lucide-react';
import { getDeviceSpaceId, type GlobeSpaceId, type GlobeSpaceSpec } from '../../simulation/globeSpaces';
import type {
  Device3DId,
  LifecycleStage3D,
  MultiOverlayTarget,
  Scenario3DId,
} from '../../simulation/packetLifecycle3d';
import { findScenarioGroup, GOLDEN_SCENARIO_GROUPS } from './workbenchConfig';

interface WorkbenchCommandBarProps {
  scenarioId: Scenario3DId;
  onSelectScenario: (id: Scenario3DId) => void;
  clampedStageIndex: number;
  totalStages: number;
  currentStage: LifecycleStage3D;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onStepToStage: (idx: number) => void;
  speed: number;
  onCycleSpeed: () => void;
  activeSpaceId: GlobeSpaceId | null;
  focusedDeviceId: Device3DId | null;
  sourceDeviceId: Device3DId;
  currentPacketSpaceId: GlobeSpaceId;
  currentPacketSpace: GlobeSpaceSpec;
  onUnfocusDevice: () => void;
  onExpandSourceDevice: () => void;
  onFlyToOverview: () => void;
  onEnterSpace: (spaceId: GlobeSpaceId) => void;
  multiOverlayTarget: MultiOverlayTarget;
  onChangeMultiOverlayTarget: (target: MultiOverlayTarget) => void;
  tailscaleDerpFallback: boolean;
  onToggleTailscaleDerp: () => void;
  clashBypassOverlays: boolean;
  onToggleClashBypass: () => void;
  tunEnabled: boolean;
  onToggleTun: () => void;
  sourceApp: 'antigravity' | 'chrome';
  onChangeSourceApp: (app: 'antigravity' | 'chrome') => void;
}

export function WorkbenchCommandBar({
  scenarioId,
  onSelectScenario,
  clampedStageIndex,
  totalStages,
  currentStage,
  isPlaying,
  onTogglePlay,
  onStepToStage,
  speed,
  onCycleSpeed,
  activeSpaceId,
  focusedDeviceId,
  sourceDeviceId,
  currentPacketSpaceId,
  currentPacketSpace,
  onUnfocusDevice,
  onExpandSourceDevice,
  onFlyToOverview,
  onEnterSpace,
  multiOverlayTarget,
  onChangeMultiOverlayTarget,
  tailscaleDerpFallback,
  onToggleTailscaleDerp,
  clashBypassOverlays,
  onToggleClashBypass,
  tunEnabled,
  onToggleTun,
  sourceApp,
  onChangeSourceApp,
}: WorkbenchCommandBarProps) {
  const activeGroup = findScenarioGroup(scenarioId);
  const hasSubs = Boolean(activeGroup.subScenarios && activeGroup.subScenarios.length > 1);
  const isClashLab = scenarioId === 'jp_us_gemini_tun' || scenarioId === 'clash_bili_direct';
  const isOverlayLab =
    scenarioId === 'multi_overlay_all_on' ||
    scenarioId === 'tailscale_mesh_p2p' ||
    scenarioId === 'ngrok_reverse_tunnel';

  return (
    <>
      {/* Row 1: Compact Single-Line Workbench Command Strip (7 Progressive Core Scenarios) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 sm:px-5">
        <div
          className="flex max-w-full items-center gap-0.5 overflow-x-auto"
          role="tablist"
          aria-label="核心网络链路场景"
        >
          {GOLDEN_SCENARIO_GROUPS.map((group) => {
            const active =
              group.defaultScenario === scenarioId ||
              Boolean(group.subScenarios?.some((sub) => sub.id === scenarioId));
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (!active) {
                    onSelectScenario(group.defaultScenario);
                  }
                }}
                className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                  active
                    ? 'bg-slate-900 font-medium text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {group.label}
              </button>
            );
          })}
        </div>

        {/* Playback + Focus + Room Navigation Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => onStepToStage(Math.max(0, clampedStageIndex - 1))}
              aria-label="上一步"
              title="上一步 (←)"
              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-white hover:text-slate-950"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors ${
                isPlaying
                  ? 'bg-amber-500 text-white hover:bg-amber-600'
                  : 'bg-sky-600 text-white hover:bg-sky-700'
              }`}
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? '停止演示' : '自动演示'}</span>
            </button>
            <button
              type="button"
              onClick={() => onStepToStage(Math.min(totalStages - 1, clampedStageIndex + 1))}
              aria-label="下一步"
              title="下一步 (→)"
              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-white hover:text-slate-950"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onCycleSpeed}
            title="切换自动演示倍速"
            className="h-8 rounded-md border border-slate-200 bg-white px-2 font-mono text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            {speed}x
          </button>

          {activeSpaceId ? (
            <div className="flex items-center gap-1.5">
              {focusedDeviceId ? (
                <button
                  type="button"
                  onClick={onUnfocusDevice}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>返回房间</span>
                </button>
              ) : activeSpaceId === getDeviceSpaceId(sourceDeviceId) ? (
                <button
                  type="button"
                  onClick={onExpandSourceDevice}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                  <span>展开电脑</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onFlyToOverview}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 text-xs font-medium text-sky-800 transition-colors hover:bg-sky-100"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>返回地球仪</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onEnterSpace(currentPacketSpaceId)}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950"
            >
              <DoorOpen className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
              <span>进入{currentPacketSpace.shortLabel}</span>
            </button>
          )}
        </div>
      </div>

      {/* Contextual Sub-Scenario & Overlay Lab Strip */}
      {(hasSubs || isOverlayLab) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-1.5 text-xs sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            {hasSubs && activeGroup.subScenarios ? (
              <>
                <span className="text-[11px] font-medium text-slate-500">对比切换:</span>
                {activeGroup.subScenarios.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onSelectScenario(sub.id)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      scenarioId === sub.id
                        ? 'bg-sky-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </>
            ) : scenarioId === 'multi_overlay_all_on' ? (
              <>
                <span className="text-[11px] font-medium text-slate-500">同时全开目标:</span>
                {(
                  [
                    { id: 'lan-nas', label: '内网 NAS (/24)' },
                    { id: 'tailscale', label: 'Tailscale (/10)' },
                    { id: 'public-gemini', label: '公网 Gemini (/1)' },
                    { id: 'ngrok', label: 'ngrok 回流 (L7)' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeMultiOverlayTarget(item.id)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      multiOverlayTarget === item.id
                        ? 'bg-sky-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </>
            ) : (
              <span className="text-[11px] font-medium text-slate-600">
                Tailscale (tailscale0 · 100.64.0.0/10) 穿透与共存实验
              </span>
            )}
          </div>

          {isClashLab && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleTun}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  tunEnabled
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                }`}
              >
                {tunEnabled ? 'Clash 入站: TUN 虚拟网卡 (已开启)' : 'Clash 入站: 系统代理 :7890 (未开 TUN)'}
              </button>
              <button
                type="button"
                onClick={() => onChangeSourceApp(sourceApp === 'chrome' ? 'antigravity' : 'chrome')}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100"
              >
                发起端: {sourceApp === 'chrome' ? 'Chrome 浏览器' : 'Antigravity 软件'}
              </button>
            </div>
          )}

          {isOverlayLab && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(scenarioId === 'tailscale_mesh_p2p' ||
                (scenarioId === 'multi_overlay_all_on' && multiOverlayTarget === 'tailscale')) && (
                <button
                  type="button"
                  onClick={onToggleTailscaleDerp}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    tailscaleDerpFallback
                      ? 'border-violet-300 bg-violet-50 text-violet-900'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  {tailscaleDerpFallback ? 'NAT: 对称型 → DERP 中继' : 'NAT: STUN P2P 打洞直连'}
                </button>
              )}

              <button
                type="button"
                onClick={onToggleClashBypass}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  clashBypassOverlays
                    ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    : 'border-rose-300 bg-rose-50 font-semibold text-rose-800'
                }`}
              >
                {clashBypassOverlays
                  ? 'Clash 策略: 放行叠加层 (推荐)'
                  : '⚠️ Clash 误劫持冲突 (二次套娃)'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Row 2: Quiet 1-Line Live Spatial Telemetry Strip */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 border-b border-slate-200 bg-[#FAFBFD] text-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="flex items-baseline gap-2 px-3 py-1 sm:gap-2.5 sm:px-5 sm:py-1.5">
          <span className="shrink-0 text-[11px] font-medium text-slate-500">位置</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="truncate font-semibold text-slate-900">{currentStage.whereNow}</span>
              <span className="shrink-0 font-mono text-[11px] text-slate-500">
                {String(clampedStageIndex + 1).padStart(2, '0')}/
                {String(totalStages).padStart(2, '0')}
              </span>
            </div>
            <div className="hidden truncate text-[11px] text-slate-500 sm:block">
              {currentStage.encapsulationAction}
            </div>
          </div>
        </div>

        <div className="flex items-baseline gap-2 px-3 py-1 sm:gap-2.5 sm:px-4 sm:py-1.5">
          <span className="shrink-0 text-[11px] font-medium text-slate-500">操作</span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold text-slate-900">{currentStage.operator}</div>
            <div className="truncate font-mono text-[11px] text-slate-500">
              {currentStage.shells.l3
                ? `${currentStage.frame.draft.srcIp} → ${currentStage.frame.draft.dstIp} · TTL=${currentStage.frame.draft.ttl}`
                : currentStage.shells.l4
                  ? `${currentStage.frame.draft.protocol} :${currentStage.frame.draft.srcPort} → :${currentStage.frame.draft.dstPort} · 尚未封装 L3 IP 头`
                  : clampedStageIndex > 0
                    ? `已逐层剥离 L2/L3/L4 外壳 · 纯 L7 载荷交付 (${currentStage.frame.draft.domain})`
                    : `仅 L7 载荷 (${currentStage.frame.draft.domain}) · 尚未封装 L4 TCP / L3 IP 头`}
            </div>
          </div>
        </div>

        <div
          className={`flex items-baseline gap-2 px-3 py-1 sm:gap-2.5 sm:px-4 sm:py-1.5 ${
            currentStage.dropped ? 'bg-rose-50/80' : ''
          }`}
        >
          <span
            className={`shrink-0 text-[11px] font-medium ${
              currentStage.dropped ? 'text-rose-700' : 'text-slate-500'
            }`}
          >
            去向
          </span>
          <div className="min-w-0 flex-1">
            <div
              className={`truncate font-semibold ${
                currentStage.dropped ? 'text-rose-900' : 'text-slate-900'
              }`}
            >
              {currentStage.nextDestination}
            </div>
            <div className="hidden items-center gap-1 text-[11px] text-slate-500 sm:flex">
              {currentStage.dropped ? (
                <AlertTriangle className="h-3 w-3 shrink-0 text-rose-600" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" aria-hidden="true" />
              )}
              <span className="truncate">{currentStage.title}</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
