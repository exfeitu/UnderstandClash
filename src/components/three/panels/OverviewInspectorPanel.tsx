import { useLayoutEffect, useRef } from 'react';
import { Building2, RotateCcw } from 'lucide-react';
import {
  getDevicesInSpace,
  GLOBE_SPACE_LIST,
  type GlobeSpaceId,
  type GlobeSpaceSpec,
} from '../../../simulation/globeSpaces';
import type {
  Device3DId,
  Device3DSpec,
  LifecycleStage3D,
} from '../../../simulation/packetLifecycle3d';

interface OverviewInspectorPanelProps {
  stages: LifecycleStage3D[];
  clampedStageIndex: number;
  currentStage: LifecycleStage3D;
  allDevices: Record<string, Device3DSpec>;
  deviceList: Device3DSpec[];
  activeSpaceId: GlobeSpaceId | null;
  activeSpace: GlobeSpaceSpec | null;
  activeSpaceDevices: Device3DSpec[];
  currentPacketSpaceId: GlobeSpaceId;
  focusedDeviceId: Device3DId | null;
  onReplayFromStart: () => void;
  onStepToStage: (idx: number) => void;
  onFlyToOverview: () => void;
  onEnterSpace: (spaceId: GlobeSpaceId) => void;
  onFocusDevice: (deviceId: Device3DId) => void;
}

export function OverviewInspectorPanel({
  stages,
  clampedStageIndex,
  currentStage,
  allDevices,
  deviceList,
  activeSpaceId,
  activeSpace,
  activeSpaceDevices,
  currentPacketSpaceId,
  focusedDeviceId,
  onReplayFromStart,
  onStepToStage,
  onFlyToOverview,
  onEnterSpace,
  onFocusDevice,
}: OverviewInspectorPanelProps) {
  const activeRow = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    activeRow.current?.scrollIntoView({block: 'nearest'});
  }, [clampedStageIndex]);
  return (
    <div className="divide-y divide-slate-200">
      {/* Hop Timeline */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900">
            逐跳追踪 ({stages.length} 跳)
          </span>
          <button
            type="button"
            onClick={onReplayFromStart}
            className="inline-flex items-center gap-1 text-xs text-slate-600 transition-colors hover:text-slate-950"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>从头演示</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
          {stages.map((st, idx) => {
            const active = idx === clampedStageIndex;
            const devName = allDevices[st.deviceId]?.shortLabel ?? st.deviceId;
            return (
              <button
                key={st.id}
                ref={active ? activeRow : null}
                type="button"
                onClick={() => onStepToStage(idx)}
                className={`flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors ${
                  st.dropped
                    ? active
                      ? 'bg-rose-600 text-white'
                      : 'bg-rose-50/70 text-rose-900 hover:bg-rose-50'
                    : active
                      ? 'bg-sky-50 text-sky-950'
                      : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`w-5 shrink-0 font-mono text-[11px] font-semibold ${
                      st.dropped && active
                        ? 'text-rose-100'
                        : active
                          ? 'text-sky-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium">{devName}</div>
                    <div
                      className={`truncate text-[11px] ${
                        st.dropped && active ? 'text-rose-100' : 'text-slate-500'
                      }`}
                    >
                      {st.encapsulationAction}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 font-mono text-[10px] font-semibold ${
                    st.dropped && active
                      ? 'text-white'
                      : active
                        ? 'text-sky-700'
                        : 'text-slate-400'
                  }`}
                >
                  {st.activeLayer}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Macro Globe Architectural Spaces (Buildings / Rooms / Corridors) */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Building2 className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            地球仪房间与楼道 ({GLOBE_SPACE_LIST.length} 处)
          </span>
          {activeSpaceId ? (
            <button
              type="button"
              onClick={onFlyToOverview}
              className="text-[11px] font-medium text-sky-700 hover:underline"
            >
              返回地球仪
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">点进内部看设备</span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {GLOBE_SPACE_LIST.map((sp) => {
            const count = getDevicesInSpace(sp.id, allDevices).length;
            const isInside = activeSpaceId === sp.id;
            const hasPacket = currentPacketSpaceId === sp.id;
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() => onEnterSpace(sp.id)}
                className={`rounded-md border px-2.5 py-2 text-left transition-colors ${
                  isInside
                    ? 'border-sky-500 bg-sky-50/90'
                    : hasPacket
                      ? 'border-emerald-300 bg-emerald-50/50 hover:border-emerald-400'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-medium text-slate-900">
                    {sp.shortLabel}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-slate-500">
                    {count}台
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-slate-500">
                  <span className="truncate">{sp.spaceTypeLabel}</span>
                  {hasPacket && (
                    <span className="shrink-0 font-medium text-emerald-700">包在此处</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Devices List (Scoped to Active Room when inside; or jump-to-room from Globe) */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900">
            {activeSpace
              ? `「${activeSpace.shortLabel}」室内设备 (${activeSpaceDevices.length} 台)`
              : `全部室内设备 (${deviceList.length} 台)`}
          </span>
          <span className="text-[11px] text-slate-500">
            {activeSpace ? '点击展开硬件分层' : '点击进房间查看'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(activeSpace ? activeSpaceDevices : deviceList).map((dev) => {
            const isHere = currentStage.deviceId === dev.id;
            const isFocused = focusedDeviceId === dev.id;
            return (
              <button
                key={dev.id}
                type="button"
                onClick={() => onFocusDevice(dev.id)}
                className={`rounded-md border px-2.5 py-2 text-left transition-colors ${
                  isFocused
                    ? 'border-sky-500 bg-sky-50/80'
                    : isHere
                      ? 'border-emerald-300 bg-emerald-50/50'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-medium text-slate-900">
                    {dev.shortLabel}
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[10px] font-semibold ${
                      dev.maxLayer === 'L2'
                        ? 'text-cyan-700'
                        : dev.maxLayer === 'L3'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {dev.maxLayer}
                  </span>
                </div>
                <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                  {dev.ipLabel}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
