import {
  PC_SOFTWARE_MODULES,
  type Device3DSpec,
  type LifecycleStage3D,
} from '../../../simulation/packetLifecycle3d';
import { PC_HARDWARE_COMPONENTS } from '../workbenchConfig';

interface DeviceHardwarePanelProps {
  inspectedDevice: Device3DSpec;
  currentStage: LifecycleStage3D;
  onOpenBytesTab: () => void;
  onOpenKernelTab?: () => void;
}

export function DeviceHardwarePanel({
  inspectedDevice,
  currentStage,
  onOpenBytesTab,
  onOpenKernelTab,
}: DeviceHardwarePanelProps) {
  return (
    <div className="divide-y divide-slate-200">
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{inspectedDevice.name}</h3>
            <p className="font-mono text-[11px] text-slate-500">
              {inspectedDevice.ipLabel} · {inspectedDevice.layerCapabilityBadge}
            </p>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-slate-600">
          {inspectedDevice.unpackedBoundaryNote}
        </p>

        <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
          {[...inspectedDevice.supportedLayers].reverse().map((layerSpec) => {
            const activeHere =
              currentStage.deviceId === inspectedDevice.id &&
              currentStage.activeLayer === layerSpec.layer;
            return (
              <div
                key={layerSpec.layer}
                className={`px-3 py-2 ${activeHere ? 'bg-sky-50/90' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: layerSpec.accentHex }}
                      aria-hidden="true"
                    />
                    <span className="font-mono text-[11px] font-semibold text-slate-600">
                      {layerSpec.code}
                    </span>
                    <span className="text-xs font-semibold text-slate-900">{layerSpec.title}</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">
                    {layerSpec.packetAction}
                  </span>
                </div>
                <p className="mt-1 pl-4 text-[11px] leading-relaxed text-slate-600">
                  {layerSpec.roleInDevice}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {inspectedDevice.category === 'host' ? (
        <>
          <div className="space-y-2 p-3.5">
            <h4 className="text-xs font-semibold text-slate-900">
              机箱内部物理硬件（底层 L1 实景建模）
            </h4>
            <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
              {PC_HARDWARE_COMPONENTS.map((hw) => (
                <div key={hw.name} className="px-2.5 py-2">
                  <div className="text-xs font-medium text-slate-900">{hw.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{hw.spec}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 p-3.5">
            <h4 className="text-xs font-semibold text-slate-900">
              运行软件与虚拟网卡（3D 模块联动）
            </h4>
            <div className="grid grid-cols-2 gap-1.5">
              {Object.values(PC_SOFTWARE_MODULES).map((sw) => {
                const activeSw =
                  currentStage.deviceId === inspectedDevice.id &&
                  currentStage.activeSoftware === sw.id;
                return (
                  <div
                    key={sw.id}
                    className={`rounded-md border px-2.5 py-1.5 ${
                      activeSw
                        ? 'border-indigo-400 bg-indigo-50/70'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-900">{sw.label}</span>
                      <span className="font-mono text-[10px] text-slate-500">{sw.layer}</span>
                    </div>
                    <div className="text-[10px] text-slate-500">{sw.subtitle}</div>
                  </div>
                );
              })}
            </div>
            {onOpenKernelTab && (
              <button
                type="button"
                onClick={onOpenKernelTab}
                className="mt-2 w-full rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100"
              >
                打开单机「内核态 ↔ 用户态」穿越剖面图
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="space-y-2.5 p-3.5">
          <h4 className="text-xs font-semibold text-slate-900">当前跳详细说明</h4>
          <p className="text-xs leading-relaxed text-slate-600">{currentStage.detail}</p>
          <button
            type="button"
            onClick={onOpenBytesTab}
            className="w-full rounded-md bg-sky-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700"
          >
            查看当前帧完整字节剖析
          </button>
        </div>
      )}
    </div>
  );
}
