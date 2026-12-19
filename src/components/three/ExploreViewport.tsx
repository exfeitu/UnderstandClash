import { DoorOpen, Globe, Minimize2 } from 'lucide-react';
import { getDeviceSpaceId, GLOBE_SPACES } from '../../simulation/globeSpaces';
import type { DockTab } from './workbenchConfig';
import type { IsoLayerCode } from '../../simulation/lifecycle3d/inspection/isoLayerView';
import type { SceneActions, SceneRefs, SceneView } from './scene/useSceneRefs';
import type { ViewportNavigation } from './viewport/useViewportNavigation';
import { useSceneRuntime } from './scene/useSceneRuntime';
import { useSceneGeometry } from './scene/useSceneGeometry';
import { ViewportGizmo } from './viewport/ViewportGizmo';
import { IsoPacketStripOverlay } from './panels/IsoPacketStripOverlay';

interface Props {
  refs: SceneRefs;
  view: SceneView;
  actions: SceneActions;
  navigation: ViewportNavigation;
  dockTab: DockTab;
  inspectorOpen: boolean;
  webglError: string | null;
  selectedIsoLayer: IsoLayerCode | null;
  onLearn: () => void;
  onOpen2DLabs?: () => void;
}

export default function ExploreViewport({ refs, view, actions, navigation, dockTab, inspectorOpen, webglError, selectedIsoLayer, onLearn, onOpen2DLabs }: Props) {
  useSceneRuntime(refs, actions, navigation);
  useSceneGeometry(refs, view);
  const { plan, clampedStageIndex, allDevices, focusedDeviceId, activeSpaceId, isoSnapshot } = view;
  const { setDockTab, setSelectedIsoLayer, setInspectorOpen } = actions;
  const { flyToOverview, unfocusDevice, enterSpace, handleGizmoSnapAxis, handleGizmoOrbitDrag,
    handleGizmoPanDrag, handleGizmoZoomDrag, handleGizmoResetView } = navigation;
  const currentStage = plan.stages[clampedStageIndex];
  const currentPacketSpaceId = getDeviceSpaceId(currentStage.deviceId);
  const currentPacketSpace = GLOBE_SPACES[currentPacketSpaceId];
  const activeSpace = activeSpaceId ? GLOBE_SPACES[activeSpaceId] : null;
  const inspectedDevice = allDevices[focusedDeviceId ?? currentStage.deviceId] ?? allDevices[currentStage.deviceId];
  return (
    <div className="relative min-w-0 flex-1 overflow-hidden">
      <div ref={refs.mountRef} className="h-full w-full" />
      {webglError && <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-white p-5 text-sm">
        {webglError}<button className="text-blue-700" onClick={onOpen2DLabs}>打开 2D 抓包台</button>
      </div>}

      {!activeSpaceId && !webglError && (
        <div ref={refs.locationRef} hidden aria-hidden="true" className="pointer-events-none absolute z-[5]">
          <div style={{ transform: 'translateX(var(--offset))' }}
            className="absolute bottom-7 w-max max-w-[190px] rounded-lg border border-sky-200 bg-white/95 px-3 py-1.5 text-xs shadow-md max-sm:bottom-4 max-sm:max-w-32 max-sm:px-2 max-sm:py-1">
            <div className="font-semibold text-sky-800">{currentPacketSpace.shortLabel}</div>
            <div className="hidden text-[13px] font-medium text-slate-900 sm:block">{allDevices[currentStage.deviceId]?.shortLabel} · {currentStage.activeLayer}</div>
          </div>
          <div className="absolute bottom-0 h-7 w-px bg-sky-600 max-sm:h-4" />
          <div className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-sky-600 ring-4 ring-sky-500/25" />
        </div>
      )}

      <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2">
        {activeSpace ? (
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white/88 px-2.5 py-1 text-xs backdrop-blur-md">
            <button
              type="button"
              onClick={flyToOverview}
              className="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-slate-950"
            >
              <Globe className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>地球仪</span>
            </button>
            <span className="text-slate-300">/</span>
            {focusedDeviceId ? (
              <>
                <button
                  type="button"
                  onClick={unfocusDevice}
                  className="font-medium text-slate-600 transition-colors hover:text-slate-950"
                >
                  {activeSpace.shortLabel}
                </button>
                <span className="text-slate-300">/</span>
                <span className="font-semibold text-slate-900">
                  {inspectedDevice.shortLabel}
                </span>
              </>
            ) : (
              <span className="font-semibold text-slate-900">{activeSpace.shortLabel}</span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white/88 px-2.5 py-1 text-xs backdrop-blur-md">
            <Globe className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
            <button type="button" className="inline-flex items-center gap-1 py-1 font-medium text-slate-800 hover:text-sky-700"
              onClick={onLearn}>
              <Minimize2 size={14} />返回学习
            </button>
          </div>
        )}

        {activeSpaceId && activeSpaceId !== currentPacketSpaceId && (
          <button
            type="button"
            onClick={() => enterSpace(currentPacketSpaceId)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50/95 px-2.5 py-1 text-xs font-medium text-sky-900 backdrop-blur-md transition-colors hover:bg-sky-100"
          >
            <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>前往「{currentPacketSpace.shortLabel}」</span>
          </button>
        )}
      </div>

      {/* Blender-Style Top-Right XYZ Orientation Gizmo & Hold-to-Pan / Zoom / Reset Controls */}
      <ViewportGizmo
        ref={refs.gizmoRef}
        onSnapAxis={handleGizmoSnapAxis}
        onOrbitDrag={handleGizmoOrbitDrag}
        onPanDrag={handleGizmoPanDrag}
        onZoomDrag={handleGizmoZoomDrag}
        onResetView={handleGizmoResetView}
      />

      <IsoPacketStripOverlay
        snapshot={isoSnapshot}
        selectedIsoLayer={dockTab === 'iso' ? selectedIsoLayer : null}
        isoPanelOpen={inspectorOpen && dockTab === 'iso'}
        onSelectLayer={(code) => {
          setSelectedIsoLayer(code);
          setDockTab('iso');
          setInspectorOpen(true);
        }}
        onOpenIsoPanel={() => {
          setDockTab('iso');
          setInspectorOpen(true);
        }}
        spatialHint={
          activeSpaceId
            ? '左键按住移动画面 · 中键按住旋转 · 滚轮缩放 · 点击设备或数据包展开 · Esc 返回'
            : '左键按住移动画面 · 中键按住旋转 · 滚轮缩放 · 点击建筑进入房间/楼道 · 点击下方 OSI 层查看封装'
        }
      />
    </div>
  );
}
