import {
  ArrowLeft,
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
import { GOLDEN_SCENARIO_GROUPS } from './workbenchConfig';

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
  const isClashLab = scenarioId === 'jp_us_gemini_tun' || scenarioId === 'clash_bili_direct';
  const isOverlayLab =
    scenarioId === 'multi_overlay_all_on' ||
    scenarioId === 'tailscale_mesh_p2p' ||
    scenarioId === 'ngrok_reverse_tunnel';

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 bg-[#FAFBFD] px-3 py-1.5 sm:px-5">
      {/* Left: Single unified Scenario selector + 1-2 quiet contextual switches */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="workbench-scenario-select">
          选择实验场景
        </label>
        <select
          id="workbench-scenario-select"
          aria-label="选择实验场景"
          value={scenarioId}
          onChange={(e) => onSelectScenario(e.target.value as Scenario3DId)}
          className="h-8 max-w-[260px] cursor-pointer truncate rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 transition-colors hover:border-slate-300 focus:border-sky-500 focus:outline-none sm:max-w-[300px]"
        >
          {GOLDEN_SCENARIO_GROUPS.map((group) =>
            group.subScenarios && group.subScenarios.length > 1 ? (
              <optgroup key={group.id} label={group.label}>
                {group.subScenarios.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {group.label} · {sub.label}
                  </option>
                ))}
              </optgroup>
            ) : (
              <option key={group.id} value={group.defaultScenario}>
                {group.label}
              </option>
            )
          )}
        </select>

        {isClashLab && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleTun}
              title="切换 Clash 入站方式：系统代理 :7890 或 TUN 虚拟网卡"
              className={`h-8 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors ${
                tunEnabled
                  ? 'border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-100/70'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tunEnabled ? '入站: TUN 网卡' : '入站: 系统代理 :7890'}
            </button>
            <button
              type="button"
              onClick={() => onChangeSourceApp(sourceApp === 'chrome' ? 'antigravity' : 'chrome')}
              title="切换发起流量的本机应用"
              className="h-8 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              应用: {sourceApp === 'chrome' ? 'Chrome' : 'Antigravity'}
            </button>
          </div>
        )}

        {isOverlayLab && (
          <div className="flex flex-wrap items-center gap-1.5">
            {scenarioId === 'multi_overlay_all_on' && (
              <select
                aria-label="全开冲突目标"
                value={multiOverlayTarget}
                onChange={(e) => onChangeMultiOverlayTarget(e.target.value as MultiOverlayTarget)}
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-sky-500 focus:outline-none"
              >
                <option value="lan-nas">目标: 内网 NAS (/24)</option>
                <option value="tailscale">目标: Tailscale (/10)</option>
                <option value="public-gemini">目标: 公网 Gemini (/1)</option>
                <option value="ngrok">目标: ngrok 回流 (L7)</option>
              </select>
            )}

            {(scenarioId === 'tailscale_mesh_p2p' ||
              (scenarioId === 'multi_overlay_all_on' && multiOverlayTarget === 'tailscale')) && (
              <button
                type="button"
                onClick={onToggleTailscaleDerp}
                className="h-8 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                {tailscaleDerpFallback ? 'NAT: DERP 中继' : 'NAT: P2P 直连'}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleClashBypass}
              className={`h-8 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors ${
                clashBypassOverlays
                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  : 'border-rose-300 bg-rose-50 text-rose-800'
              }`}
            >
              {clashBypassOverlays ? 'Clash 放行叠加层' : 'Clash 误劫持冲突'}
            </button>
          </div>
        )}
      </div>

      {/* Right: Calm Playback Cluster + Primary Spatial Navigation CTA */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white p-0.5">
          <button
            type="button"
            onClick={() => onStepToStage(Math.max(0, clampedStageIndex - 1))}
            disabled={clampedStageIndex <= 0}
            aria-label="上一步"
            title="上一步 (←)"
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors ${
              isPlaying
                ? 'bg-amber-500 text-white hover:bg-amber-600'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{isPlaying ? '暂停' : '自动演示'}</span>
          </button>
          <button
            type="button"
            onClick={() => onStepToStage(Math.min(totalStages - 1, clampedStageIndex + 1))}
            disabled={clampedStageIndex >= totalStages - 1}
            aria-label="下一步"
            title="下一步 (→)"
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="px-2 font-mono text-[11px] tabular-nums text-slate-500">
            {clampedStageIndex + 1}/{totalStages}
          </span>
        </div>

        <button
          type="button"
          onClick={onCycleSpeed}
          title="切换演示倍速"
          className="h-8 rounded-md border border-slate-200 bg-white px-2 font-mono text-[11px] font-medium tabular-nums text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
        >
          {speed}x
        </button>

        {activeSpaceId ? (
          <div className="flex items-center gap-1.5">
            {focusedDeviceId ? (
              <button
                type="button"
                onClick={onUnfocusDevice}
                className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>返回房间</span>
              </button>
            ) : activeSpaceId === getDeviceSpaceId(sourceDeviceId) ? (
              <button
                type="button"
                onClick={onExpandSourceDevice}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md bg-sky-600 px-3 text-xs font-medium text-white transition-colors hover:bg-sky-700"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>展开电脑</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onFlyToOverview}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
            >
              <Globe className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>地球仪</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onEnterSpace(currentPacketSpaceId)}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md bg-sky-600 px-3 text-xs font-medium text-white transition-colors hover:bg-sky-700"
          >
            <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>进入{currentPacketSpace.shortLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}
