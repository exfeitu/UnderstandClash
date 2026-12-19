import { useState } from 'react';
import { Cable, Plus, RotateCcw, Router, Shield, Trash2 } from 'lucide-react';
import { type CableMedium, type CustomTopologyState, type DeviceRuntimeConfig } from '../../../simulation/networkSandbox';
import { type Device3DId, type Device3DSpec } from '../../../simulation/packetLifecycle3d';

const MEDIUM_LABELS: Record<CableMedium, string> = {
  wifi: 'Wi-Fi 6 无线',
  ethernet: 'Cat6 千兆网线',
  fiber: '单模光纤',
  submarine: '跨洋海底光缆',
};

interface TopologyBuilderPanelProps {
  topology: CustomTopologyState;
  allDevices: Record<string, Device3DSpec>;
  sourceDeviceId: Device3DId;
  onChangeSourceDevice: (id: Device3DId) => void;
  onAddCustomDevice: (kind: 'host' | 'switch' | 'router' | 'firewall') => void;
  onRemoveCustomDevice: (id: string) => void;
  onAddCable: (from: string, to: string, medium: CableMedium) => void;
  onRemoveCable: (cableId: string) => void;
  onUpdateDeviceConfig: (deviceId: string, patch: Partial<DeviceRuntimeConfig>) => void;
  onResetTopology: () => void;
  onFocusDevice: (id: Device3DId) => void;
}

export function TopologyBuilderPanel({
  topology,
  allDevices,
  sourceDeviceId,
  onChangeSourceDevice,
  onAddCustomDevice,
  onRemoveCustomDevice,
  onAddCable,
  onRemoveCable,
  onUpdateDeviceConfig,
  onResetTopology,
  onFocusDevice,
}: TopologyBuilderPanelProps) {
  const deviceList = Object.values(allDevices);
  const [wireFrom, setWireFrom] = useState<string>('pc-host');
  const [wireTo, setWireTo] = useState<string>('home-router');
  const [wireMedium, setWireMedium] = useState<CableMedium>('ethernet');
  const [configDeviceId, setConfigDeviceId] = useState<string>('home-router');

  const selectedConfigDev = allDevices[configDeviceId] ?? allDevices['home-router'];
  const selectedCfg = topology.deviceConfigs[selectedConfigDev.id] ?? { ipAddress: '' };

  return (
    <div className="divide-y divide-slate-200">
      {/* Section 1: Add Hardware Devices */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900">新增 3D 硬件设备</span>
          <button
            type="button"
            onClick={onResetTopology}
            className="inline-flex items-center gap-1 text-xs text-slate-500 transition-colors hover:text-slate-900"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>恢复默认拓扑</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onAddCustomDevice('host')}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900"
          >
            <Plus className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            <span>电脑</span>
          </button>
          <button
            type="button"
            onClick={() => onAddCustomDevice('switch')}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 transition-colors hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-900"
          >
            <Plus className="h-3.5 w-3.5 text-cyan-600" aria-hidden="true" />
            <span>交换机</span>
          </button>
          <button
            type="button"
            onClick={() => onAddCustomDevice('firewall')}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-900"
          >
            <Shield className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
            <span>防火墙</span>
          </button>
          <button
            type="button"
            onClick={() => onAddCustomDevice('router')}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
          >
            <Plus className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>路由器</span>
          </button>
        </div>
      </div>

      {/* Section 2: Physical Wiring Manager */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Cable className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            <span>物理接线与拆线</span>
          </div>
          <span className="font-mono text-[11px] text-slate-500">
            {topology.cables.length} 条链路
          </span>
        </div>

        <div className="space-y-1.5 rounded-md bg-slate-50 p-2.5">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
            <select
              aria-label="接线起点设备"
              value={wireFrom}
              onChange={(e) => setWireFrom(e.target.value)}
              className="h-8 min-w-0 rounded border border-slate-200 bg-white px-2 text-xs text-slate-800"
            >
              {deviceList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortLabel}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-400">⇄</span>
            <select
              aria-label="接线终点设备"
              value={wireTo}
              onChange={(e) => setWireTo(e.target.value)}
              className="h-8 min-w-0 rounded border border-slate-200 bg-white px-2 text-xs text-slate-800"
            >
              {deviceList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortLabel}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="物理线缆类型"
              value={wireMedium}
              onChange={(e) => setWireMedium(e.target.value as CableMedium)}
              className="h-8 flex-1 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700"
            >
              <option value="wifi">Wi-Fi 6 无线</option>
              <option value="ethernet">Cat6 千兆网线</option>
              <option value="fiber">单模光纤</option>
              <option value="submarine">跨洋海底光缆</option>
            </select>
            <button
              type="button"
              disabled={wireFrom === wireTo}
              onClick={() => onAddCable(wireFrom, wireTo, wireMedium)}
              className="inline-flex h-8 items-center gap-1 rounded bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>接入</span>
            </button>
          </div>
        </div>

        <div className="max-h-[190px] divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 bg-white">
          {topology.cables.map((c) => {
            const fromName = allDevices[c.from]?.shortLabel ?? c.from;
            const toName = allDevices[c.to]?.shortLabel ?? c.to;
            return (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-800">
                    {fromName} ⇄ {toName}
                  </div>
                  <div className="text-[11px] text-slate-500">{MEDIUM_LABELS[c.medium]}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveCable(c.id)}
                  className="shrink-0 rounded px-2 py-1 text-[11px] font-medium text-rose-600 transition-colors hover:bg-rose-50"
                >
                  拔线
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Device Parameter Configuration */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Router className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            <span>设备参数配置</span>
          </div>
          <button
            type="button"
            onClick={() => onFocusDevice(selectedConfigDev.id)}
            className="text-xs font-medium text-sky-700 hover:underline"
          >
            3D 定位
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="选择要配置的设备"
            value={selectedConfigDev.id}
            onChange={(e) => setConfigDeviceId(e.target.value)}
            className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-900"
          >
            {deviceList.map((d) => (
              <option key={d.id} value={d.id}>
                {d.shortLabel} ({d.maxLayer})
              </option>
            ))}
          </select>
          {selectedConfigDev.id.startsWith('custom-') && (
            <button
              type="button"
              onClick={() => {
                onRemoveCustomDevice(selectedConfigDev.id);
                setConfigDeviceId('home-router');
              }}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>删除</span>
            </button>
          )}
        </div>

        <div className="space-y-2 text-xs">
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-600">设备 IP</span>
            <input
              type="text"
              value={selectedCfg.ipAddress ?? ''}
              onChange={(e) =>
                onUpdateDeviceConfig(selectedConfigDev.id, { ipAddress: e.target.value })
              }
              className="h-8 w-40 rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </label>

          {(selectedConfigDev.category === 'router' || selectedConfigDev.id === 'home-router') && (
            <>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-600">WAN 上行 IP</span>
                <input
                  type="text"
                  value={selectedCfg.wanIp ?? ''}
                  onChange={(e) =>
                    onUpdateDeviceConfig(selectedConfigDev.id, { wanIp: e.target.value })
                  }
                  className="h-8 w-40 rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </label>
              <label className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-slate-700">开启 SNAT 源地址转换</span>
                <input
                  type="checkbox"
                  checked={selectedCfg.snatEnabled !== false}
                  onChange={(e) =>
                    onUpdateDeviceConfig(selectedConfigDev.id, { snatEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-600"
                />
              </label>
            </>
          )}

          {selectedConfigDev.category === 'switch' && (
            <label className="flex items-center justify-between gap-2">
              <span className="text-slate-600">VLAN ID</span>
              <input
                type="number"
                min={1}
                max={4094}
                value={selectedCfg.vlanId ?? 10}
                onChange={(e) =>
                  onUpdateDeviceConfig(selectedConfigDev.id, {
                    vlanId: Math.max(1, Number(e.target.value) || 1),
                  })
                }
                className="h-8 w-24 rounded-md border border-slate-200 bg-white px-2 font-mono text-xs text-slate-900"
              />
            </label>
          )}

          {selectedConfigDev.category === 'firewall' && (
            <div className="space-y-1.5 rounded-md border border-rose-200/80 bg-rose-50/60 p-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 font-medium text-rose-900">
                  <Shield className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                  <span>L4 状态防火墙策略</span>
                </span>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    selectedCfg.firewallAction === 'DENY' ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {selectedCfg.firewallAction === 'DENY' ? 'DENY · 拦截丢包' : 'ALLOW · 放行检测'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDeviceConfig(selectedConfigDev.id, { firewallAction: 'ALLOW' })
                  }
                  className={`h-8 rounded-md text-xs font-medium transition-colors ${
                    selectedCfg.firewallAction !== 'DENY'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  放行 (ALLOW)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDeviceConfig(selectedConfigDev.id, { firewallAction: 'DENY' })
                  }
                  className={`h-8 rounded-md text-xs font-medium transition-colors ${
                    selectedCfg.firewallAction === 'DENY'
                      ? 'bg-rose-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700'
                  }`}
                >
                  拦截 (DROP)
                </button>
              </div>
            </div>
          )}

          {selectedConfigDev.id === 'cdn-edge' && (
            <label className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-slate-700">CDN 边缘缓存命中 (HIT)</span>
              <input
                type="checkbox"
                checked={selectedCfg.cdnCacheHit !== false}
                onChange={(e) =>
                  onUpdateDeviceConfig(selectedConfigDev.id, { cdnCacheHit: e.target.checked })
                }
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
          )}

          {selectedConfigDev.category === 'host' && (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-slate-600">发包源电脑</span>
              <button
                type="button"
                onClick={() => onChangeSourceDevice(selectedConfigDev.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  sourceDeviceId === selectedConfigDev.id
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {sourceDeviceId === selectedConfigDev.id ? '当前主控' : '设为发包源'}
              </button>
            </div>
          )}

          <p className="border-t border-slate-100 pt-2 text-[11px] leading-relaxed text-slate-500">
            {selectedConfigDev.unpackedBoundaryNote}
          </p>
        </div>
      </div>
    </div>
  );
}
