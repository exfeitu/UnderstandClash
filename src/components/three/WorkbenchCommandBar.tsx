import { BookOpen, Compass, DoorOpen, FlaskConical, Globe } from 'lucide-react';
import type { WorkbenchMode } from './workbenchConfig';
import type {
  MultiOverlayTarget,
  Scenario3DId,
} from '../../simulation/packetLifecycle3d';
import { GOLDEN_SCENARIO_GROUPS } from './workbenchConfig';

interface WorkbenchCommandBarProps {
  scenarioId: Scenario3DId;
  onSelectScenario: (id: Scenario3DId) => void;
  mode: WorkbenchMode;
  onMode: (mode: WorkbenchMode) => void;
  location: string;
  onLocation: () => void;
  onEnter: () => void;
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
  mode, onMode, location, onLocation, onEnter,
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
    <div className="border-b border-slate-200 bg-white">
      <div className="journey-width flex flex-wrap items-center gap-3 py-2">
        <div className="mode-picker" role="group" aria-label="工作模式">
          {([['learn', '学习', BookOpen], ['explore', '探索', Compass], ['lab', '实验', FlaskConical]] as const)
            .map(([id, label, Icon]) =>
              <button key={id} aria-pressed={mode === id} onClick={() => onMode(id)}><Icon size={16}/>{label}</button>
            )}
        </div>
        <div className="h-5 w-px bg-slate-200"/>
        <label className="sr-only" htmlFor="workbench-scenario-select">
          选择实验场景
        </label>
        <select
          id="workbench-scenario-select"
          aria-label="选择实验场景"
          value={scenarioId}
          onChange={(e) => onSelectScenario(e.target.value as Scenario3DId)}
          className="h-9 max-w-full sm:max-w-[230px] cursor-pointer truncate rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 transition-colors hover:border-slate-300 focus:border-sky-500 focus:outline-none"
        >
          {GOLDEN_SCENARIO_GROUPS.map((group) =>
            group.subScenarios && group.subScenarios.length > 1 ? (
              <optgroup key={group.id} label={group.label}>
                {group.subScenarios.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.label}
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
              {tunEnabled ? 'TUN 网卡' : '系统代理 :7890'}
            </button>
            <button
              type="button"
              onClick={() => onChangeSourceApp(sourceApp === 'chrome' ? 'antigravity' : 'chrome')}
              title="切换发起流量的本机应用"
              className="h-8 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              应用 · {sourceApp === 'chrome' ? 'Chrome' : 'Antigravity'}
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
        <button onClick={mode === 'explore' ? onEnter : onLocation}
          className="ml-auto flex items-center gap-2 whitespace-nowrap text-[13px] font-medium text-blue-700 hover:text-blue-900">
          {mode === 'explore' ? <><DoorOpen size={16}/>进入{location}</> : <><Globe size={16}/>查看地理位置</>}
        </button>
      </div>
    </div>
  );
}
