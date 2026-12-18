import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DoorOpen,
  Globe,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  PinOff,
} from 'lucide-react';
import type { TcpFlagSet } from '../simulation/packetEngine';
import {
  build3DPacketLifecycle,
  DEVICES_3D,
  getByteProvenanceList,
  SCENARIOS_3D,
  type Device3DId,
  type Device3DSpec,
  type MultiOverlayTarget,
  type PacketIntervention,
  type Scenario3DId,
} from '../simulation/packetLifecycle3d';
import {
  createCustomDeviceSpec,
  createDefaultTopologyState,
  DEFAULT_PC_CLASH_RULES,
  executePcTerminalCommand,
  findFamousWebsite,
  type CableMedium,
  type ClashRuleAction,
  type CustomTopologyState,
  type DeviceRuntimeConfig,
  type FamousWebsiteSpec,
  type PcClashRuleItem,
} from '../simulation/networkSandbox';
import type { ClashConfig, DualNicConfig } from '../simulation/types';
import { sampleGlobeArcPoint } from '../simulation/globeMath';
import {
  getDeviceInteriorPos,
  getDeviceSpaceId,
  getDevicesInSpace,
  getInteriorDeviceFocusCamera,
  getInteriorStageWorldPos,
  getInterSpaceLinks,
  getSpaceGlobeWorldPos,
  GLOBE_SPACE_LIST,
  GLOBE_SPACES,
  type GlobeSpaceId,
} from '../simulation/globeSpaces';
import {
  buildExpandableDeviceRig,
  buildMatryoshkaPacket,
  createContactShadowTexture,
  detectSoftwareWebGL,
  toneToHex,
  type ExpandableDeviceRig,
  type MatryoshkaPacketRig,
} from './three/sceneBuilders';
import { buildEarthGlobeRig } from './three/earthGlobeBuilder';
import {
  buildGlobeBuildingRig,
  buildInteriorRoomRig,
  type GlobeBuildingRig,
  type RoomExternalPortalInfo,
} from './three/globeSpacesBuilder';
import {
  ByteProvenanceDissectorPanel,
  PcDesktopPanel,
  TopologyBuilderPanel,
  type TerminalEntry,
} from './three/SandboxDockPanels';
import { ViewportGizmo, type ViewportGizmoHandle } from './three/ViewportGizmo';
import {
  computeAxisSnapCameraPos,
  computeFreeTumbleOrbit,
  computeOrbitDeltaPos,
  computeScreenSpacePanDelta,
} from '../simulation/viewportGizmoMath';
import {
  getPrimaryRailForDock,
  LAYOUT_PREFS_KEY,
  loadWorkbenchPrefs,
  MEDIUM_COLORS,
  OVERVIEW_CAM,
  PRIMARY_RAIL_ITEMS,
  WORKBENCH_TABS,
  type DockTab,
  type PrimaryRailItem,
  type SavedWorkbenchPrefs,
} from './three/workbenchConfig';
import { WorkbenchCommandBar } from './three/WorkbenchCommandBar';
import { OverviewInspectorPanel } from './three/OverviewInspectorPanel';
import { DeviceHardwarePanel } from './three/DeviceHardwarePanel';
import { KernelCrossingPanel } from './three/KernelCrossingPanel';
import { IsoPacketStripOverlay } from './three/IsoPacketStripOverlay';
import { IsoLayerInspectorPanel } from './three/IsoLayerInspectorPanel';
import {
  buildIsoPacketSnapshot,
  type IsoLayerCode,
} from '../simulation/lifecycle3d/isoLayerView';
import { buildHopActionStory } from '../simulation/lifecycle3d/hopActionStory';
import {
  buildKernelCrossingPlan,
  deriveKernelOptionsFrom3D,
  map3DStageToKernelStepIndex,
  type KernelCrossingOptions,
} from '../simulation/kernelCrossingEngine';

interface PacketLifecycle3DProps {
  dualConfig: DualNicConfig;
  clashConfig: ClashConfig;
  onOpen2DLabs?: () => void;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

export function PacketLifecycle3D({
  dualConfig,
  clashConfig,
  onOpen2DLabs,
}: PacketLifecycle3DProps) {
  const [scenarioId, setScenarioId] = useState<Scenario3DId>('jp_us_gemini_tun');
  const [intervention, setIntervention] = useState<PacketIntervention>(
    () => ({ ...SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention })
  );

  // Real-world Sandbox State: Custom Topology + Clash Rules + TUN/Fake-IP/CDN + Active PC + CLI Terminal
  const [topology, setTopology] = useState<CustomTopologyState>(() => createDefaultTopologyState());
  const [clashRules, setClashRules] = useState<PcClashRuleItem[]>(() => [...DEFAULT_PC_CLASH_RULES]);
  const [sourceDeviceId, setSourceDeviceId] = useState<Device3DId>('pc-host');
  const [tunEnabled, setTunEnabled] = useState<boolean>(clashConfig.inboundMode === 'tun');
  const [fakeIpEnabled, setFakeIpEnabled] = useState<boolean>(clashConfig.dnsMode === 'fake_ip');
  const [cdnCacheHit, setCdnCacheHit] = useState<boolean>(true);
  const [tailscaleEnabled, setTailscaleEnabled] = useState<boolean>(true);
  const [tailscaleDerpFallback, setTailscaleDerpFallback] = useState<boolean>(false);
  const [ngrokEnabled] = useState<boolean>(true);
  const [clashBypassOverlays, setClashBypassOverlays] = useState<boolean>(true);
  const [multiOverlayTarget, setMultiOverlayTarget] = useState<MultiOverlayTarget>('tailscale');
  const [terminalHistory, setTerminalHistory] = useState<TerminalEntry[]>([
    {
      id: 1,
      command: 'help',
      output: [
        '欢迎进入东京电脑真实网络终端！输入 ping / traceroute / nslookup / curl -I / ipconfig / route print / tailscale status / ngrok status / arp -a，输出与 3D 实时接线、Clash、Tailscale 与 ngrok 状态 100% 同步。',
      ],
    },
  ]);

  const [stageIndex, setStageIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  // Two-level Spatial Navigation: null = Macro Earth Globe (buildings/rooms only); spaceId = Interior Room/Corridor
  const [activeSpaceId, setActiveSpaceId] = useState<GlobeSpaceId | null>(null);
  const [focusedDeviceId, setFocusedDeviceId] = useState<Device3DId | null>(null);

  // Adaptive Workbench Layout State (persisted to localStorage)
  const initialPrefs = useMemo(() => loadWorkbenchPrefs(), []);
  const [dockTab, setDockTab] = useState<DockTab>(initialPrefs.dockTab);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(initialPrefs.inspectorOpen);
  const [inspectorPinned, setInspectorPinned] = useState<boolean>(initialPrefs.inspectorPinned);

  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [selectedIsoLayer, setSelectedIsoLayer] = useState<IsoLayerCode | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Single-Host Kernel <-> User Space Cutaway state (auto-synced to 3D unless user explores overrides)
  const [kernelAntiLoopEnabled, setKernelAntiLoopEnabled] = useState<boolean>(true);
  const [kernelHonorsSystemProxy, setKernelHonorsSystemProxy] = useState<boolean>(true);
  const [kernelManualOverrides, setKernelManualOverrides] =
    useState<Partial<KernelCrossingOptions> | null>(null);

  useEffect(() => {
    try {
      const payload: SavedWorkbenchPrefs = { dockTab, inspectorOpen, inspectorPinned };
      window.localStorage.setItem(LAYOUT_PREFS_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [dockTab, inspectorOpen, inspectorPinned]);

  const allDevices = useMemo<Record<string, Device3DSpec>>(() => {
    const map: Record<string, Device3DSpec> = { ...DEVICES_3D };
    for (const d of topology.customDevices) {
      map[d.id] = d;
    }
    return map;
  }, [topology.customDevices]);

  const plan = useMemo(
    () =>
      build3DPacketLifecycle(scenarioId, intervention, dualConfig, clashConfig, {
        topology,
        clashRules,
        sourceDeviceId,
        cdnCacheHit,
        tunEnabled,
        fakeIpEnabled,
        tailscaleDerpFallback,
        clashBypassOverlays,
        multiOverlayTarget,
      }),
    [
      scenarioId,
      intervention,
      dualConfig,
      clashConfig,
      topology,
      clashRules,
      sourceDeviceId,
      cdnCacheHit,
      tunEnabled,
      fakeIpEnabled,
      tailscaleDerpFallback,
      clashBypassOverlays,
      multiOverlayTarget,
    ]
  );

  const clampedStageIndex = Math.min(stageIndex, Math.max(0, plan.stages.length - 1));
  const currentStage = plan.stages[clampedStageIndex] ?? plan.stages[0];
  const previousStage = clampedStageIndex > 0 ? plan.stages[clampedStageIndex - 1] : null;

  const byteProvenance = useMemo(
    () => getByteProvenanceList(currentStage, intervention.sourceApp),
    [currentStage, intervention.sourceApp]
  );

  const hopStory = useMemo(
    () =>
      buildHopActionStory(
        currentStage,
        previousStage,
        allDevices[currentStage.deviceId],
        byteProvenance,
        intervention.sourceApp
      ),
    [allDevices, byteProvenance, currentStage, intervention.sourceApp, previousStage]
  );

  const isoSnapshot = useMemo(() => {
    const dev = allDevices[currentStage.deviceId] ?? DEVICES_3D['pc-host'];
    const nextSt = plan.stages[Math.min(clampedStageIndex + 1, plan.stages.length - 1)];
    const cable = topology.cables.find(
      (c) =>
        (previousStage &&
          ((c.from === previousStage.deviceId && c.to === currentStage.deviceId) ||
            (c.to === previousStage.deviceId && c.from === currentStage.deviceId))) ||
        (nextSt &&
          ((c.from === currentStage.deviceId && c.to === nextSt.deviceId) ||
            (c.to === currentStage.deviceId && c.from === nextSt.deviceId)))
    );
    return buildIsoPacketSnapshot(
      currentStage,
      previousStage,
      dev,
      intervention.sourceApp,
      cable?.medium
    );
  }, [
    allDevices,
    currentStage,
    previousStage,
    plan.stages,
    clampedStageIndex,
    topology.cables,
    intervention.sourceApp,
  ]);

  const inspectedDevice = allDevices[focusedDeviceId ?? currentStage.deviceId] ?? DEVICES_3D['pc-host'];
  const currentPacketSpaceId = getDeviceSpaceId(currentStage.deviceId);
  const currentPacketSpace = GLOBE_SPACES[currentPacketSpaceId];
  const activeSpace = activeSpaceId ? GLOBE_SPACES[activeSpaceId] : null;

  const kernelOptions = useMemo<KernelCrossingOptions>(() => {
    const derived = deriveKernelOptionsFrom3D({
      scenarioId,
      tunEnabled,
      fakeIpEnabled,
      multiOverlayTarget,
      clashBypassOverlays,
      antiLoopEnabled: kernelAntiLoopEnabled,
      appHonorsSystemProxy: kernelHonorsSystemProxy,
    });
    return kernelManualOverrides ? { ...derived, ...kernelManualOverrides } : derived;
  }, [
    scenarioId,
    tunEnabled,
    fakeIpEnabled,
    multiOverlayTarget,
    clashBypassOverlays,
    kernelAntiLoopEnabled,
    kernelHonorsSystemProxy,
    kernelManualOverrides,
  ]);

  const syncedKernelStepIndex = useMemo(() => {
    const kPlan = buildKernelCrossingPlan(kernelOptions);
    const isHost = currentStage.deviceId === sourceDeviceId || currentStage.deviceId === 'pc-host';
    return map3DStageToKernelStepIndex(kPlan, clampedStageIndex, isHost);
  }, [kernelOptions, currentStage.deviceId, sourceDeviceId, clampedStageIndex]);

  const handleUpdateKernelOptions = useCallback((patch: Partial<KernelCrossingOptions>) => {
    if (typeof patch.antiLoopEnabled === 'boolean') {
      setKernelAntiLoopEnabled(patch.antiLoopEnabled);
    }
    if (typeof patch.appHonorsSystemProxy === 'boolean') {
      setKernelHonorsSystemProxy(patch.appHonorsSystemProxy);
    }
    setKernelManualOverrides((prev) => ({ ...(prev ?? {}), ...patch }));
  }, []);

  // Refs synced to animation loop
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const gizmoRef = useRef<ViewportGizmoHandle | null>(null);

  // Level 1 (Macro Earth Globe) scene containers
  const globeRootRef = useRef<THREE.Group | null>(null);
  const buildingsGroupRef = useRef<THREE.Group | null>(null);
  const globeCablesGroupRef = useRef<THREE.Group | null>(null);
  const buildingRigsRef = useRef<Record<string, GlobeBuildingRig>>({});

  // Level 2 (Micro Interior Room / Corridor) scene containers
  const interiorRootRef = useRef<THREE.Group | null>(null);
  const interiorRoomHolderRef = useRef<THREE.Group | null>(null);
  const interiorDevicesGroupRef = useRef<THREE.Group | null>(null);
  const interiorCablesGroupRef = useRef<THREE.Group | null>(null);
  const interiorRoomDisposeRef = useRef<(() => void) | null>(null);
  const externalPortalsRef = useRef<Map<GlobeSpaceId, RoomExternalPortalInfo>>(new Map());
  const deviceRigsRef = useRef<Record<string, ExpandableDeviceRig>>({});
  const expandAmountRef = useRef<Record<string, number>>({});

  const shadowTexRef = useRef<THREE.CanvasTexture | null>(null);
  const maxAnisotropyRef = useRef<number>(4);
  const isSoftGlRef = useRef<boolean>(false);

  const planRef = useRef(plan);
  planRef.current = plan;
  const allDevicesRef = useRef(allDevices);
  allDevicesRef.current = allDevices;
  const stageIndexRef = useRef(clampedStageIndex);
  stageIndexRef.current = clampedStageIndex;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const activeSpaceRef = useRef<GlobeSpaceId | null>(activeSpaceId);
  activeSpaceRef.current = activeSpaceId;
  const focusedDeviceRef = useRef<Device3DId | null>(focusedDeviceId);
  focusedDeviceRef.current = focusedDeviceId;
  const hoveredDeviceRef = useRef<Device3DId | null>(null);
  const hoveredSpaceRef = useRef<GlobeSpaceId | null>(null);
  const intervenedRef = useRef(plan.intervened);
  intervenedRef.current = plan.intervened;
  const isoSnapshotRef = useRef(isoSnapshot);
  isoSnapshotRef.current = isoSnapshot;

  const cameraGoalPosRef = useRef<THREE.Vector3>(new THREE.Vector3(...OVERVIEW_CAM.pos));
  const cameraGoalTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(...OVERVIEW_CAM.target));
  const cameraGoalUpRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 1, 0));
  const cameraTransitioningRef = useRef<boolean>(false);
  const packetProgressRef = useRef<number>(0);
  const packetRigRef = useRef<MatryoshkaPacketRig | null>(null);
  const manualFromPosRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const manualGlideTRef = useRef<number>(1);

  const stepToStage = useCallback((nextIdx: number) => {
    setIsPlaying(false);
    packetProgressRef.current = 0;
    if (packetRigRef.current && packetRigRef.current.group.visible) {
      manualFromPosRef.current.copy(packetRigRef.current.group.position);
      manualGlideTRef.current = 0;
    } else {
      manualGlideTRef.current = 1;
    }
    setSelectedIsoLayer(null);
    setSelectedFieldId(null);
    setStageIndex(nextIdx);
  }, []);

  // --- Two-Level Camera & Space Navigation Helpers ---
  const flyToOverview = useCallback(() => {
    const wasInRoom = activeSpaceRef.current !== null;
    setActiveSpaceId(null);
    setFocusedDeviceId(null);
    setDockTab((prev) => (prev === 'device' ? 'overview' : prev));
    hoveredDeviceRef.current = null;
    manualGlideTRef.current = 1;
    if (wasInRoom && cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(
        OVERVIEW_CAM.pos[0] * 1.12,
        OVERVIEW_CAM.pos[1] * 1.12,
        OVERVIEW_CAM.pos[2] * 1.12
      );
      controlsRef.current.target.set(...OVERVIEW_CAM.target);
    }
    cameraGoalPosRef.current.set(...OVERVIEW_CAM.pos);
    cameraGoalTargetRef.current.set(...OVERVIEW_CAM.target);
    cameraGoalUpRef.current.set(0, 1, 0);
    cameraTransitioningRef.current = true;
  }, []);

  const enterSpace = useCallback((spaceId: GlobeSpaceId) => {
    const space = GLOBE_SPACES[spaceId];
    if (!space) return;
    const switchedContext = activeSpaceRef.current !== spaceId;
    setActiveSpaceId(spaceId);
    setFocusedDeviceId(null);
    setDockTab((prev) => (prev === 'device' ? 'overview' : prev));
    hoveredSpaceRef.current = null;
    manualGlideTRef.current = 1;

    if (switchedContext && cameraRef.current && controlsRef.current) {
      cameraRef.current.up.set(0, 1, 0);
      cameraRef.current.position.set(
        space.interiorCamPos[0] * 1.16,
        space.interiorCamPos[1] * 1.16,
        space.interiorCamPos[2] * 1.16
      );
      controlsRef.current.target.set(...space.interiorCamTarget);
    }
    cameraGoalPosRef.current.set(...space.interiorCamPos);
    cameraGoalTargetRef.current.set(...space.interiorCamTarget);
    cameraGoalUpRef.current.set(0, 1, 0);
    cameraTransitioningRef.current = true;
  }, []);

  const unfocusDevice = useCallback(() => {
    const spId = activeSpaceRef.current;
    setFocusedDeviceId(null);
    if (spId) {
      const space = GLOBE_SPACES[spId];
      cameraGoalPosRef.current.set(...space.interiorCamPos);
      cameraGoalTargetRef.current.set(...space.interiorCamTarget);
      cameraGoalUpRef.current.set(0, 1, 0);
      cameraTransitioningRef.current = true;
    } else {
      flyToOverview();
    }
  }, [flyToOverview]);

  const flyIntoDevice = useCallback((devId: Device3DId) => {
    const spec = allDevicesRef.current[devId];
    if (!spec) return;
    const targetSpaceId = getDeviceSpaceId(devId);
    const switchingSpace = activeSpaceRef.current !== targetSpaceId;

    setActiveSpaceId(targetSpaceId);
    setFocusedDeviceId(devId);
    hoveredSpaceRef.current = null;
    manualGlideTRef.current = 1;

    const focus = getInteriorDeviceFocusCamera(spec, allDevicesRef.current);
    if (switchingSpace && cameraRef.current && controlsRef.current) {
      const space = GLOBE_SPACES[targetSpaceId];
      cameraRef.current.up.set(0, 1, 0);
      cameraRef.current.position.set(...space.interiorCamPos);
      controlsRef.current.target.set(...space.interiorCamTarget);
    }
    cameraGoalPosRef.current.set(...focus.pos);
    cameraGoalTargetRef.current.set(...focus.target);
    cameraGoalUpRef.current.set(0, 1, 0);
    cameraTransitioningRef.current = true;
  }, []);

  // Blender-style Viewport Gizmo Handlers (XYZ axis snap, 360° free tumble on globe, hold-to-pan, hold-to-zoom, reset)
  const handleGizmoSnapAxis = useCallback((axisDir: [number, number, number]) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const nextPos = computeAxisSnapCameraPos(
      [ctrl.target.x, ctrl.target.y, ctrl.target.z],
      [cam.position.x, cam.position.y, cam.position.z],
      axisDir
    );
    cameraGoalPosRef.current.set(nextPos[0], nextPos[1], nextPos[2]);
    cameraGoalTargetRef.current.copy(ctrl.target);
    cameraGoalUpRef.current.set(0, 1, 0);
    cameraTransitioningRef.current = true;
  }, []);

  const handleGizmoOrbitDrag = useCallback((dx: number, dy: number) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    cameraTransitioningRef.current = false;
    if (activeSpaceRef.current === null) {
      // Unconstrained 360° quaternion free tumble on Earth Globe (can spin past South/North pole forever!)
      const next = computeFreeTumbleOrbit(
        [ctrl.target.x, ctrl.target.y, ctrl.target.z],
        [cam.position.x, cam.position.y, cam.position.z],
        [cam.up.x, cam.up.y, cam.up.z],
        dx,
        dy,
        0.01
      );
      cam.position.set(next.pos[0], next.pos[1], next.pos[2]);
      cam.up.set(next.up[0], next.up[1], next.up[2]);
      cam.lookAt(ctrl.target);
    } else {
      const nextPos = computeOrbitDeltaPos(
        [ctrl.target.x, ctrl.target.y, ctrl.target.z],
        [cam.position.x, cam.position.y, cam.position.z],
        dx,
        dy,
        ctrl.minPolarAngle,
        ctrl.maxPolarAngle
      );
      cam.position.set(nextPos[0], nextPos[1], nextPos[2]);
      ctrl.update();
    }
  }, []);

  const handleGizmoPanDrag = useCallback((dx: number, dy: number) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const container = mountRef.current;
    if (!cam || !ctrl || !container) return;
    cameraTransitioningRef.current = false;
    cam.updateMatrixWorld();
    const m = cam.matrixWorld.elements;
    const right: [number, number, number] = [m[0], m[1], m[2]];
    const up: [number, number, number] = [m[4], m[5], m[6]];
    const dist = cam.position.distanceTo(ctrl.target);
    const delta = computeScreenSpacePanDelta(
      dx,
      dy,
      right,
      up,
      dist,
      cam.fov,
      Math.max(container.clientHeight, 1)
    );
    cam.position.x += delta[0];
    cam.position.y += delta[1];
    cam.position.z += delta[2];
    ctrl.target.x += delta[0];
    ctrl.target.y += delta[1];
    ctrl.target.z += delta[2];
    if (activeSpaceRef.current !== null) {
      ctrl.update();
    } else {
      cam.lookAt(ctrl.target);
    }
  }, []);

  const handleGizmoZoomDrag = useCallback((dy: number) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    cameraTransitioningRef.current = false;
    const ox = cam.position.x - ctrl.target.x;
    const oy = cam.position.y - ctrl.target.y;
    const oz = cam.position.z - ctrl.target.z;
    const curDist = Math.max(1e-3, Math.hypot(ox, oy, oz));
    const scale = Math.exp(dy * 0.0085);
    const nextDist = Math.min(ctrl.maxDistance, Math.max(ctrl.minDistance, curDist * scale));
    const ratio = nextDist / curDist;
    cam.position.set(
      ctrl.target.x + ox * ratio,
      ctrl.target.y + oy * ratio,
      ctrl.target.z + oz * ratio
    );
    if (activeSpaceRef.current !== null) {
      ctrl.update();
    } else {
      cam.lookAt(ctrl.target);
    }
  }, []);

  const handleGizmoResetView = useCallback(() => {
    const spId = activeSpaceRef.current;
    const devId = focusedDeviceRef.current;
    cameraGoalUpRef.current.set(0, 1, 0);
    if (devId && allDevicesRef.current[devId]) {
      const focus = getInteriorDeviceFocusCamera(allDevicesRef.current[devId], allDevicesRef.current);
      cameraGoalPosRef.current.set(...focus.pos);
      cameraGoalTargetRef.current.set(...focus.target);
      cameraTransitioningRef.current = true;
    } else if (spId) {
      const space = GLOBE_SPACES[spId];
      cameraGoalPosRef.current.set(...space.interiorCamPos);
      cameraGoalTargetRef.current.set(...space.interiorCamTarget);
      cameraTransitioningRef.current = true;
    } else {
      cameraGoalPosRef.current.set(...OVERVIEW_CAM.pos);
      cameraGoalTargetRef.current.set(...OVERVIEW_CAM.target);
      cameraTransitioningRef.current = true;
    }
  }, []);

  // Keyboard navigation: Escape steps back cleanly (Device -> Room -> Earth Globe); Left/Right step hops
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inEditable) return;

      if (e.key === 'Escape') {
        if (window.innerWidth >= 1024 && inspectorOpen && !inspectorPinned) {
          setInspectorOpen(false);
        } else if (focusedDeviceId) {
          unfocusDevice();
        } else if (activeSpaceId) {
          flyToOverview();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepToStage(Math.max(0, stageIndexRef.current - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepToStage(Math.min(planRef.current.stages.length - 1, stageIndexRef.current + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectorOpen, inspectorPinned, focusedDeviceId, activeSpaceId, unfocusDevice, flyToOverview, stepToStage]);

  // --- Scenario / Website / Intervention / Sandbox Handlers ---
  const handleSelectScenario = useCallback((nextId: Scenario3DId) => {
    setScenarioId(nextId);
    setIntervention({ ...SCENARIOS_3D[nextId].defaultIntervention });
    setStageIndex(0);
    packetProgressRef.current = 0;
    manualGlideTRef.current = 1;
    setSelectedFieldId(null);
  }, []);

  const handleVisitWebsite = useCallback(
    (site: FamousWebsiteSpec) => {
      const targetScenario: Scenario3DId = site.isLan
        ? 'dual_nas_lan'
        : site.domain === 'bilibili.com'
          ? 'clash_bili_direct'
          : 'jp_us_gemini_tun';
      setScenarioId(targetScenario);
      setIntervention((prev) => ({
        ...SCENARIOS_3D[targetScenario].defaultIntervention,
        sourceApp: prev.sourceApp,
        domain: site.domain,
        dstIp: site.isLan
          ? '192.168.50.10'
          : tunEnabled && fakeIpEnabled
            ? '198.18.0.11'
            : site.originIp,
        dstPort: site.port,
        protocol: site.protocol,
      }));
      setStageIndex(0);
      packetProgressRef.current = 0;
      manualGlideTRef.current = 1;
      setSelectedFieldId(null);
    },
    [tunEnabled, fakeIpEnabled]
  );

  const handleUpdateIntervention = useCallback((patch: Partial<PacketIntervention>) => {
    setIntervention((prev) => ({ ...prev, ...patch }));
    setStageIndex(0);
    packetProgressRef.current = 0;
  }, []);

  const handleToggleTcpFlag = useCallback((flag: keyof TcpFlagSet) => {
    setIntervention((prev) => ({
      ...prev,
      tcpFlags: { ...prev.tcpFlags, [flag]: !prev.tcpFlags[flag] },
    }));
    setStageIndex(0);
    packetProgressRef.current = 0;
  }, []);

  const handleResetIntervention = useCallback(() => {
    setIntervention({ ...SCENARIOS_3D[scenarioId].defaultIntervention });
    setStageIndex(0);
    packetProgressRef.current = 0;
  }, [scenarioId]);

  const handleChangeRuleAction = useCallback((ruleId: string, action: ClashRuleAction) => {
    setClashRules((prev) => prev.map((r) => (r.id === ruleId ? { ...r, action } : r)));
    setStageIndex(0);
    packetProgressRef.current = 0;
  }, []);

  const handleAddClashRule = useCallback((domain: string, action: ClashRuleAction) => {
    setClashRules((prev) => [
      { id: `custom-${Date.now()}`, domain, action, note: `自定义规则 → ${action}` },
      ...prev.filter((r) => r.domain.toLowerCase() !== domain.toLowerCase()),
    ]);
    setStageIndex(0);
    packetProgressRef.current = 0;
  }, []);

  const handleDeleteClashRule = useCallback((ruleId: string) => {
    setClashRules((prev) => prev.filter((r) => r.id !== ruleId));
  }, []);

  const handleAddCustomDevice = useCallback((kind: 'host' | 'switch' | 'router' | 'firewall') => {
    setTopology((prev) => {
      const map: Record<string, Device3DSpec> = { ...DEVICES_3D };
      for (const d of prev.customDevices) map[d.id] = d;
      const { spec, defaultConfig, autoConnectTo } = createCustomDeviceSpec(kind, map);
      const newCableId = `c-${spec.id}-${autoConnectTo}-${Date.now()}`;
      return {
        customDevices: [...prev.customDevices, spec],
        cables: [
          ...prev.cables,
          { id: newCableId, from: spec.id, to: autoConnectTo, medium: 'ethernet' },
        ],
        deviceConfigs: { ...prev.deviceConfigs, [spec.id]: defaultConfig },
      };
    });
  }, []);

  const handleRemoveCustomDevice = useCallback(
    (id: string) => {
      setTopology((prev) => ({
        customDevices: prev.customDevices.filter((d) => d.id !== id),
        cables: prev.cables.filter((c) => c.from !== id && c.to !== id),
        deviceConfigs: Object.fromEntries(
          Object.entries(prev.deviceConfigs).filter(([k]) => k !== id)
        ),
      }));
      if (sourceDeviceId === id) setSourceDeviceId('pc-host');
      if (focusedDeviceId === id) flyToOverview();
    },
    [sourceDeviceId, focusedDeviceId, flyToOverview]
  );

  const handleAddCable = useCallback((from: string, to: string, medium: CableMedium) => {
    if (from === to) return;
    setTopology((prev) => {
      const exists = prev.cables.some(
        (c) => (c.from === from && c.to === to) || (c.from === to && c.to === from)
      );
      if (exists) return prev;
      return {
        ...prev,
        cables: [...prev.cables, { id: `c-${from}-${to}-${Date.now()}`, from, to, medium }],
      };
    });
    setStageIndex(0);
    packetProgressRef.current = 0;
  }, []);

  const handleRemoveCable = useCallback((cableId: string) => {
    setTopology((prev) => ({
      ...prev,
      cables: prev.cables.filter((c) => c.id !== cableId),
    }));
    setStageIndex(0);
    packetProgressRef.current = 0;
  }, []);

  const handleUpdateDeviceConfig = useCallback(
    (deviceId: string, patch: Partial<DeviceRuntimeConfig>) => {
      setTopology((prev) => ({
        ...prev,
        deviceConfigs: {
          ...prev.deviceConfigs,
          [deviceId]: { ...(prev.deviceConfigs[deviceId] ?? { ipAddress: '' }), ...patch },
        },
      }));
      if (deviceId === 'cdn-edge' && typeof patch.cdnCacheHit === 'boolean') {
        setCdnCacheHit(patch.cdnCacheHit);
      }
      setStageIndex(0);
      packetProgressRef.current = 0;
    },
    []
  );

  const handleResetTopology = useCallback(() => {
    setTopology(createDefaultTopologyState());
    setSourceDeviceId('pc-host');
    setCdnCacheHit(true);
    flyToOverview();
    setStageIndex(0);
    packetProgressRef.current = 0;
  }, [flyToOverview]);

  const handleRunCommand = useCallback(
    (rawCmd: string) => {
      const srcIp = topology.deviceConfigs[sourceDeviceId]?.ipAddress || '192.168.1.105';
      const result = executePcTerminalCommand(rawCmd, {
        sourceDeviceId,
        sourceIp: srcIp,
        tunEnabled,
        fakeIpEnabled,
        cdnCacheHit,
        tailscaleEnabled,
        tailscaleDerpFallback,
        ngrokEnabled,
        clashBypassOverlays,
        clashRules,
        topology,
        allDevices,
      });

      if (result.clear) {
        setTerminalHistory([]);
        return;
      }

      setTerminalHistory((prev) => [
        ...prev.slice(-14),
        { id: Date.now() + Math.random(), command: rawCmd, output: result.lines },
      ]);

      if (result.triggerDns && result.triggerDomain) {
        setScenarioId('dns_query_flow');
        setIntervention({
          ...SCENARIOS_3D.dns_query_flow.defaultIntervention,
          domain: result.triggerDomain,
        });
        setStageIndex(0);
        packetProgressRef.current = 0;
        manualGlideTRef.current = 1;
      } else if (result.triggerDomain) {
        const site = findFamousWebsite(result.triggerDomain);
        if (site) {
          handleVisitWebsite(site);
        } else {
          setIntervention((prev) => ({ ...prev, domain: result.triggerDomain! }));
          setStageIndex(0);
          packetProgressRef.current = 0;
          manualGlideTRef.current = 1;
        }
      }
    },
    [
      topology,
      sourceDeviceId,
      tunEnabled,
      fakeIpEnabled,
      cdnCacheHit,
      tailscaleEnabled,
      tailscaleDerpFallback,
      ngrokEnabled,
      clashBypassOverlays,
      clashRules,
      allDevices,
      handleVisitWebsite,
    ]
  );

  // --- THREE.JS SCENE BOOTSTRAP ---
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftGl = detectSoftwareWebGL();
    isSoftGlRef.current = isSoftGl;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftGl,
        powerPreference: isSoftGl ? 'default' : 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('当前浏览器环境未启用 WebGL 3D 渲染，请切换到 2D 抓包台体验。');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftGl ? 1.5 : 2));
    renderer.setSize(container.clientWidth, Math.max(container.clientHeight, 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D 渲染上下文已暂停，正在等待恢复或请切换 2D 抓包台。');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    maxAnisotropyRef.current = maxAnisotropy;

    // Bright Luminous Optical Lab Globe Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf2f6fc);
    scene.fog = new THREE.FogExp2(0xf2f6fc, 0.0012);
    sceneRef.current = scene;

    // Studio Reflection Environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(
      38,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      240
    );
    camera.position.set(...OVERVIEW_CAM.pos);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.rotateSpeed = 0.85;
    controls.panSpeed = 1.05;
    controls.zoomSpeed = 1.08;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    controls.target.set(...OVERVIEW_CAM.target);
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI - 0.12;
    controls.minDistance = 22;
    controls.maxDistance = 88;
    // Disabled on Macro Earth Globe so unconstrained 360° quaternion tumbling never clamps at poles;
    // re-enabled automatically when entering any Interior Room!
    controls.enabled = activeSpaceRef.current !== null;
    controlsRef.current = controls;
    camera.lookAt(controls.target);

    const onControlStart = () => {
      cameraTransitioningRef.current = false;
    };
    controls.addEventListener('start', onControlStart);

    // Bright High-Key Studio Lighting Rig tuned for BOTH 3D Earth Globe & Interior Rooms
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xbae6fd, 1.45);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.68);
    keyLight.position.set(-28, 34, 24);
    if (!isSoftGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.left = -26;
      keyLight.shadow.camera.right = 26;
      keyLight.shadow.camera.top = 26;
      keyLight.shadow.camera.bottom = -26;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.82);
    rimLight.position.set(28, 18, -22);
    scene.add(rimLight);

    // LEVEL 1: Macro Earth Globe Root (Earth Sphere + 6 Architectural Buildings/Rooms + Inter-Building Arcs)
    const globeRoot = new THREE.Group();
    globeRootRef.current = globeRoot;
    scene.add(globeRoot);

    const globeRig = buildEarthGlobeRig(maxAnisotropy);
    globeRoot.add(globeRig.group);

    const buildingsGroup = new THREE.Group();
    buildingsGroupRef.current = buildingsGroup;
    globeRoot.add(buildingsGroup);

    const globeCablesGroup = new THREE.Group();
    globeCablesGroupRef.current = globeCablesGroup;
    globeRoot.add(globeCablesGroup);

    // LEVEL 2: Micro Interior Room / Corridor Root (Cutaway Room Architecture + Full-Scale Devices + Room Cables)
    const interiorRoot = new THREE.Group();
    interiorRoot.visible = false;
    interiorRootRef.current = interiorRoot;
    scene.add(interiorRoot);

    const interiorRoomHolder = new THREE.Group();
    interiorRoomHolderRef.current = interiorRoomHolder;
    interiorRoot.add(interiorRoomHolder);

    const interiorDevicesGroup = new THREE.Group();
    interiorDevicesGroupRef.current = interiorDevicesGroup;
    interiorRoot.add(interiorDevicesGroup);

    const interiorCablesGroup = new THREE.Group();
    interiorCablesGroupRef.current = interiorCablesGroup;
    interiorRoot.add(interiorCablesGroup);

    const shadowTex = createContactShadowTexture();
    shadowTexRef.current = shadowTex;

    // Build Hero Matryoshka 3D Packet
    const packetRig = buildMatryoshkaPacket();
    packetRig.group.scale.setScalar(0.54);
    packetRigRef.current = packetRig;
    scene.add(packetRig.group);

    // Layer-1 Raycasting: Macro Globe clicks Buildings/Rooms -> enters Interior; Interior clicks Devices -> opens hardware
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const getHitProxyList = (): THREE.Object3D[] => {
      const list: THREE.Object3D[] =
        activeSpaceRef.current === null
          ? Object.values(buildingRigsRef.current).map((r) => r.hitProxy)
          : Object.values(deviceRigsRef.current).map((r) => r.hitProxy);
      if (packetRigRef.current && packetRigRef.current.group.visible) {
        list.push(packetRigRef.current.hitProxy);
      }
      return list;
    };

    let isPointerDragging = false;
    let globeDragMode: 'none' | 'pan' | 'tumble' = 'none';
    let lastGlobeX = 0;
    let lastGlobeY = 0;
    let activeGlobePointerId: number | null = null;

    const onPointerMove = (e: PointerEvent) => {
      // Unconstrained 360° Earth Globe dragging (Left = Pan, Middle/Right = Infinite Free-Tumble Orbit)
      if (activeSpaceRef.current === null && globeDragMode !== 'none') {
        if (activeGlobePointerId !== null && e.pointerId !== activeGlobePointerId) return;
        const dx = e.clientX - lastGlobeX;
        const dy = e.clientY - lastGlobeY;
        lastGlobeX = e.clientX;
        lastGlobeY = e.clientY;
        if (dx === 0 && dy === 0) return;

        if (globeDragMode === 'tumble') {
          const next = computeFreeTumbleOrbit(
            [controls.target.x, controls.target.y, controls.target.z],
            [camera.position.x, camera.position.y, camera.position.z],
            [camera.up.x, camera.up.y, camera.up.z],
            dx,
            dy,
            0.0075
          );
          camera.position.set(next.pos[0], next.pos[1], next.pos[2]);
          camera.up.set(next.up[0], next.up[1], next.up[2]);
          camera.lookAt(controls.target);
        } else if (globeDragMode === 'pan') {
          camera.updateMatrixWorld();
          const m = camera.matrixWorld.elements;
          const right: [number, number, number] = [m[0], m[1], m[2]];
          const up: [number, number, number] = [m[4], m[5], m[6]];
          const dist = camera.position.distanceTo(controls.target);
          const delta = computeScreenSpacePanDelta(
            dx,
            dy,
            right,
            up,
            dist,
            camera.fov,
            Math.max(container.clientHeight, 1)
          );
          camera.position.x += delta[0];
          camera.position.y += delta[1];
          camera.position.z += delta[2];
          controls.target.x += delta[0];
          controls.target.y += delta[1];
          controls.target.z += delta[2];
          camera.lookAt(controls.target);
        }
        return;
      }

      if (isPointerDragging) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(getHitProxyList(), false);
      const first = hits[0]?.object;
      if (first?.userData?.spaceId) {
        hoveredSpaceRef.current = first.userData.spaceId as GlobeSpaceId;
        hoveredDeviceRef.current = null;
        renderer.domElement.style.cursor = 'pointer';
      } else if (first?.userData?.deviceId) {
        hoveredDeviceRef.current = first.userData.deviceId as Device3DId;
        hoveredSpaceRef.current = null;
        renderer.domElement.style.cursor = 'pointer';
      } else if (first?.userData?.isPacket) {
        hoveredDeviceRef.current = null;
        hoveredSpaceRef.current = null;
        renderer.domElement.style.cursor = 'pointer';
      } else {
        hoveredDeviceRef.current = null;
        hoveredSpaceRef.current = null;
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      lastGlobeX = e.clientX;
      lastGlobeY = e.clientY;
      isPointerDragging = true;
      cameraTransitioningRef.current = false;
      if (e.button === 1) {
        e.preventDefault();
      }
      if (activeSpaceRef.current === null) {
        if (e.button === 1 || e.button === 2) {
          globeDragMode = 'tumble';
        } else if (e.button === 0) {
          globeDragMode = e.pointerType === 'touch' ? 'tumble' : 'pan';
        }
        activeGlobePointerId = e.pointerId;
        try {
          renderer.domElement.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore
        }
      }
      renderer.domElement.style.cursor = 'grabbing';
    };

    const onWheel = (e: WheelEvent) => {
      if (activeSpaceRef.current !== null) return;
      e.preventDefault();
      cameraTransitioningRef.current = false;
      const ox = camera.position.x - controls.target.x;
      const oy = camera.position.y - controls.target.y;
      const oz = camera.position.z - controls.target.z;
      const curDist = Math.max(1e-3, Math.hypot(ox, oy, oz));
      const scale = Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0014);
      const nextDist = Math.min(controls.maxDistance, Math.max(controls.minDistance, curDist * scale));
      const ratio = nextDist / curDist;
      camera.position.set(
        controls.target.x + ox * ratio,
        controls.target.y + oy * ratio,
        controls.target.z + oz * ratio
      );
      camera.lookAt(controls.target);
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onMouseDown = (e: MouseEvent) => {
      // Prevent browser native middle-click auto-scroll cursor so middle-drag rotates smoothly
      if (e.button === 1) {
        e.preventDefault();
      }
    };

    const onAuxClick = (e: MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      isPointerDragging = false;
      globeDragMode = 'none';
      if (activeGlobePointerId !== null) {
        try {
          if (renderer.domElement.hasPointerCapture?.(activeGlobePointerId)) {
            renderer.domElement.releasePointerCapture(activeGlobePointerId);
          }
        } catch {
          // Ignore
        }
        activeGlobePointerId = null;
      }
      renderer.domElement.style.cursor = 'grab';
      // Only primary left-click opens buildings/devices; middle/right drag never triggers selection
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(getHitProxyList(), false);
      const first = hits[0]?.object;
      if (first?.userData?.isPacket) {
        setIsPlaying(false);
        setInspectorOpen(true);
        setSelectedIsoLayer(null);
        setDockTab('iso');
      } else if (first?.userData?.spaceId) {
        enterSpace(first.userData.spaceId as GlobeSpaceId);
      } else if (first?.userData?.deviceId) {
        const devId = first.userData.deviceId as Device3DId;
        flyIntoDevice(devId);
        setInspectorOpen(true);
        setDockTab('device');
      }
    };

    const onPointerCancel = () => {
      isPointerDragging = false;
      globeDragMode = 'none';
      activeGlobePointerId = null;
      renderer.domElement.style.cursor = 'grab';
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('mousedown', onMouseDown);
    renderer.domElement.addEventListener('auxclick', onAuxClick);

    const syncRendererSize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      if (w < 10 || h < 10) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    };

    const resizeObserver = new ResizeObserver(syncRendererSize);
    resizeObserver.observe(container);
    window.addEventListener('resize', syncRendererSize);

    // High-Precision `performance.now()` Animation Loop (paced with afterDraw on software WebGL)
    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let prevTime = performance.now();
    const tmpPos = new THREE.Vector3();
    const tmpNormal = new THREE.Vector3();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(cb, 75);
        }
      };
      timerId = window.setTimeout(poll, 6);
    };

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftGl) {
        afterDraw(() => {
          if (!disposed) animate(performance.now());
        });
      } else {
        rafId = requestAnimationFrame(animate);
      }
    };

    const animate = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const curPlan = planRef.current;
      const devMap = allDevicesRef.current;
      const curIdx = Math.min(stageIndexRef.current, Math.max(0, curPlan.stages.length - 1));
      const curStage = curPlan.stages[curIdx];
      const nextStage = curPlan.stages[Math.min(curIdx + 1, curPlan.stages.length - 1)];
      const curSpaceId = activeSpaceRef.current;
      const packetSpaceId = curStage ? getDeviceSpaceId(curStage.deviceId) : 'tokyo-apartment';

      // Update Macro Globe Buildings highlight state
      if (curSpaceId === null) {
        for (const [spId, bRig] of Object.entries(buildingRigsRef.current)) {
          bRig.updateVisualState(packetSpaceId === spId, hoveredSpaceRef.current === spId);
        }
      } else {
        // Update Micro Interior Room Devices expand/highlight state
        for (const [id, rig] of Object.entries(deviceRigsRef.current)) {
          const targetExpand = focusedDeviceRef.current === id ? 1.0 : 0.0;
          const curr = expandAmountRef.current[id] ?? 0;
          const nextVal = THREE.MathUtils.lerp(curr, targetExpand, Math.min(1, dt * 6.5));
          expandAmountRef.current[id] =
            Math.abs(nextVal - targetExpand) < 0.003 ? targetExpand : nextVal;

          const isPacketHere = curStage?.deviceId === id;
          const suppressLabel = Boolean(focusedDeviceRef.current);
          rig.updateVisualState(
            expandAmountRef.current[id],
            isPacketHere ? curStage.activeLayer : null,
            isPacketHere,
            focusedDeviceRef.current === id,
            hoveredDeviceRef.current === id,
            isPacketHere ? curStage.activeSoftware : undefined,
            suppressLabel
          );
        }
      }

      // Advance autoplay ONLY when user explicitly starts Auto-Demo
      if (isPlayingRef.current && curPlan.stages.length > 1) {
        const isLast = curIdx >= curPlan.stages.length - 1;
        packetProgressRef.current += dt * (isLast ? 0.42 : 0.68) * speedRef.current;
        if (packetProgressRef.current >= 1) {
          packetProgressRef.current = 0;
          if (isLast) {
            setStageIndex(0);
          } else {
            setStageIndex((idx) => Math.min(idx + 1, curPlan.stages.length - 1));
          }
        }
      } else {
        packetProgressRef.current = 0;
      }

      // Update 3D Matryoshka Packet position for either Macro Globe OR Active Interior Room
      if (curStage && packetRigRef.current) {
        const pRig = packetRigRef.current;
        const snap = isoSnapshotRef.current;

        if (curSpaceId === null) {
          // LEVEL 1: Packet hovers over buildings & arcs across Earth Globe
          pRig.group.visible = true;
          pRig.group.scale.setScalar(0.54);
          pRig.calloutSprite.visible = false;

          const spA = getDeviceSpaceId(curStage.deviceId);
          const spB = getDeviceSpaceId(nextStage.deviceId);
          const posA = getSpaceGlobeWorldPos(spA, GLOBE_SPACES[spA].globePacketHeight);
          const posB = getSpaceGlobeWorldPos(spB, GLOBE_SPACES[spB].globePacketHeight);

          if (isPlayingRef.current) {
            const t =
              curIdx < curPlan.stages.length - 1
                ? THREE.MathUtils.smoothstep(packetProgressRef.current, 0.14, 0.92)
                : 0;
            if (spA !== spB && t > 0) {
              const dist = Math.hypot(posB[0] - posA[0], posB[1] - posA[1], posB[2] - posA[2]);
              const arcLift = Math.min(3.3, Math.max(1.1, dist * 0.22));
              const arcPt = sampleGlobeArcPoint(posA, posB, t, arcLift);
              tmpPos.set(arcPt[0], arcPt[1], arcPt[2]);
            } else {
              tmpPos.set(posA[0], posA[1], posA[2]);
            }
          } else if (manualGlideTRef.current < 1) {
            manualGlideTRef.current = Math.min(1, manualGlideTRef.current + dt * 2.5);
            const gt = THREE.MathUtils.smoothstep(manualGlideTRef.current, 0, 1);
            const fromTuple: [number, number, number] = [
              manualFromPosRef.current.x,
              manualFromPosRef.current.y,
              manualFromPosRef.current.z,
            ];
            const dist = Math.hypot(
              posA[0] - fromTuple[0],
              posA[1] - fromTuple[1],
              posA[2] - fromTuple[2]
            );
            if (dist > 2.2) {
              const arcPt = sampleGlobeArcPoint(fromTuple, posA, gt, Math.min(3.0, dist * 0.2));
              tmpPos.set(arcPt[0], arcPt[1], arcPt[2]);
            } else {
              tmpPos.set(
                fromTuple[0] + (posA[0] - fromTuple[0]) * gt,
                fromTuple[1] + (posA[1] - fromTuple[1]) * gt,
                fromTuple[2] + (posA[2] - fromTuple[2]) * gt
              );
            }
          } else {
            tmpPos.set(posA[0], posA[1], posA[2]);
          }

          tmpNormal.copy(tmpPos).normalize();
          const bob = 0.2 + Math.sin(now * 0.0036) * 0.06;
          pRig.group.position.copy(tmpPos).addScaledVector(tmpNormal, bob);
        } else {
          // LEVEL 2: Inside an architectural room/corridor
          const isPacketInThisRoom = packetSpaceId === curSpaceId;
          pRig.group.visible = isPacketInThisRoom;
          // Keep expanded device interior clean (active layer & bytes live in the bottom dock & inspector)
          pRig.calloutSprite.visible = false;
          if (isPacketInThisRoom) {
            pRig.group.scale.setScalar(1.02);
            const expA = expandAmountRef.current[curStage.deviceId] ?? 0;
            const posA = getInteriorStageWorldPos(curStage, expA, devMap);
            const nextSp = getDeviceSpaceId(nextStage.deviceId);
            const posB =
              nextSp === curSpaceId
                ? getInteriorStageWorldPos(
                    nextStage,
                    expandAmountRef.current[nextStage.deviceId] ?? 0,
                    devMap
                  )
                : externalPortalsRef.current.get(nextSp)?.pos ?? posA;

            if (isPlayingRef.current) {
              const t =
                curIdx < curPlan.stages.length - 1
                  ? THREE.MathUtils.smoothstep(packetProgressRef.current, 0.14, 0.92)
                  : 0;
              const arch = curStage.deviceId !== nextStage.deviceId ? 0.65 * 4 * t * (1 - t) : 0;
              tmpPos.set(
                posA[0] + (posB[0] - posA[0]) * t,
                posA[1] + (posB[1] - posA[1]) * t + arch,
                posA[2] + (posB[2] - posA[2]) * t
              );
            } else if (manualGlideTRef.current < 1) {
              manualGlideTRef.current = Math.min(1, manualGlideTRef.current + dt * 2.8);
              const gt = THREE.MathUtils.smoothstep(manualGlideTRef.current, 0, 1);
              const arch = 0.45 * 4 * gt * (1 - gt);
              tmpPos.set(
                manualFromPosRef.current.x + (posA[0] - manualFromPosRef.current.x) * gt,
                manualFromPosRef.current.y + (posA[1] - manualFromPosRef.current.y) * gt + arch,
                manualFromPosRef.current.z + (posA[2] - manualFromPosRef.current.z) * gt
              );
            } else {
              tmpPos.set(posA[0], posA[1], posA[2]);
            }

            const bob = 0.14 + Math.sin(now * 0.0036) * 0.045;
            pRig.group.position.set(tmpPos.x, tmpPos.y + bob, tmpPos.z);
          }
        }

        if (pRig.group.visible) {
          const l1Layer = snap.layers[6];
          pRig.coreL7.visible = curStage.shells.l7;
          pRig.shellL4.visible = curStage.shells.l4;
          pRig.shellL3.visible = curStage.shells.l3;
          pRig.shellL2.visible = curStage.shells.l2;
          pRig.shellL1.visible = Boolean(l1Layer?.present);
          pRig.interceptRing.visible =
            !isPlayingRef.current || intervenedRef.current || Boolean(curStage.dropped);

          // Active ISO layer subtle 3D breathing pulse so users immediately see which shell is being processed
          const pulse = 1 + 0.08 * Math.sin(now * 0.0075);
          pRig.coreL7.scale.setScalar(curStage.activeLayer === 'L7' ? pulse * 1.12 : 1);
          pRig.shellL4.scale.setScalar(curStage.activeLayer === 'L4' ? pulse * 1.08 : 1);
          pRig.shellL3.scale.setScalar(curStage.activeLayer === 'L3' ? pulse * 1.07 : 1);
          pRig.shellL2.scale.setScalar(curStage.activeLayer === 'L2' ? pulse * 1.06 : 1);
          pRig.shellL1.scale.setScalar(curStage.activeLayer === 'L1' ? pulse * 1.07 : 1);

          const toneHex = toneToHex(curStage.tone);
          pRig.shellL3Mat.color.setHex(curStage.dropped ? 0xe11d48 : 0x0284c7);
          pRig.shellL3Mat.emissive.setHex(curStage.dropped ? 0xe11d48 : 0x0066ff);
          pRig.coreL7.rotation.y += dt * 1.1;
          pRig.shellL4.rotation.y -= dt * 0.7;
          pRig.shellL2.rotation.y += dt * 0.35;
          pRig.shellL1.rotation.y -= dt * 1.25;
          pRig.interceptRing.rotation.z += dt * 0.9;

          if (pRig.calloutSprite.visible) {
            const hexStr = `#${toneHex.toString(16).padStart(6, '0')}`;
            const topDiff = snap.diffsFromPrev[0];
            const subDetail = topDiff
              ? `${snap.totalWireBytes}B · ${topDiff.layer} ${topDiff.fieldLabel}: ${topDiff.before}→${topDiff.after}`
              : `${snap.totalWireBytes}B (${snap.totalWireBits}b) · ${snap.flowDirectionLabel}`;
            const badges = snap.wireSegments
              .filter((seg) => seg.id !== 'FCS')
              .map((seg) => ({
                shortLabel: seg.shortLabel,
                state: (seg.isDropped
                  ? 'dropped'
                  : seg.isActive
                    ? 'active'
                    : seg.isChanged
                      ? 'changed'
                      : seg.isTunSkip
                        ? 'tunSkip'
                        : !seg.present
                          ? 'absent'
                          : seg.isSealed
                            ? 'sealed'
                            : 'present') as
                  | 'active'
                  | 'changed'
                  | 'present'
                  | 'sealed'
                  | 'absent'
                  | 'dropped'
                  | 'tunSkip',
                accentHex: seg.accentHex,
              }));
            pRig.updateCallout(snap.activePduHeadline, subDetail, badges, hexStr);
          }
        }
      }

      if (cameraTransitioningRef.current) {
        const lerpAlpha = Math.min(1, dt * 5.2);
        camera.position.lerp(cameraGoalPosRef.current, lerpAlpha);
        controls.target.lerp(cameraGoalTargetRef.current, lerpAlpha);
        camera.up.lerp(cameraGoalUpRef.current, lerpAlpha);
        if (camera.up.lengthSq() < 1e-4) {
          camera.up.set(0, 1, 0);
        } else {
          camera.up.normalize();
        }
        if (
          camera.position.distanceTo(cameraGoalPosRef.current) < 0.08 &&
          controls.target.distanceTo(cameraGoalTargetRef.current) < 0.08 &&
          camera.up.distanceTo(cameraGoalUpRef.current) < 0.02
        ) {
          camera.up.copy(cameraGoalUpRef.current);
          cameraTransitioningRef.current = false;
        }
      }

      if (curSpaceId !== null) {
        controls.update();
      } else {
        camera.lookAt(controls.target);
      }
      gizmoRef.current?.syncCameraQuaternion(
        camera.quaternion.x,
        camera.quaternion.y,
        camera.quaternion.z,
        camera.quaternion.w
      );
      renderer.render(scene, camera);
      scheduleNext();
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', syncRendererSize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('auxclick', onAuxClick);
      if (interiorRoomDisposeRef.current) {
        interiorRoomDisposeRef.current();
        interiorRoomDisposeRef.current = null;
      }
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      globeRig.dispose();
      shadowTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [enterSpace, flyIntoDevice]);

  // --- RECONCILE LEVEL 1: ARCHITECTURAL BUILDINGS / ROOMS ON EARTH GLOBE ---
  useEffect(() => {
    const buildingsGroup = buildingsGroupRef.current;
    if (!buildingsGroup) return;

    while (buildingsGroup.children.length > 0) {
      const child = buildingsGroup.children[0];
      buildingsGroup.remove(child);
      disposeObject3D(child);
    }
    buildingRigsRef.current = {};

    for (const space of GLOBE_SPACE_LIST) {
      const count = getDevicesInSpace(space.id, allDevices).length;
      const bRig = buildGlobeBuildingRig(space, count, isSoftGlRef.current);
      buildingRigsRef.current[space.id] = bRig;
      buildingsGroup.add(bRig.group);
    }
  }, [allDevices]);

  // --- RECONCILE LEVEL 1: GREAT-CIRCLE INTER-BUILDING CABLES ON EARTH GLOBE ---
  useEffect(() => {
    const globeCablesGroup = globeCablesGroupRef.current;
    if (!globeCablesGroup) return;

    while (globeCablesGroup.children.length > 0) {
      const child = globeCablesGroup.children[0];
      globeCablesGroup.remove(child);
      disposeObject3D(child);
    }

    const spaceLinks = getInterSpaceLinks(topology.cables, plan.activeLinks);
    for (const link of spaceLinks) {
      const pA = getSpaceGlobeWorldPos(link.fromSpace, 0.24);
      const pB = getSpaceGlobeWorldPos(link.toSpace, 0.24);
      const arcLift = link.medium === 'submarine' ? 2.45 : 0.72;
      const samples = link.medium === 'submarine' ? 36 : 22;

      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= samples; i++) {
        const pt = sampleGlobeArcPoint(pA, pB, i / samples, arcLift);
        pts.push(new THREE.Vector3(pt[0], pt[1], pt[2]));
      }
      const curve = new THREE.CatmullRomCurve3(pts);

      const isActive = link.activeTone !== undefined;
      const baseColor = link.activeTone ? toneToHex(link.activeTone) : MEDIUM_COLORS[link.medium];
      const radius = isActive
        ? link.medium === 'submarine'
          ? 0.078
          : 0.056
        : link.medium === 'submarine'
          ? 0.044
          : 0.034;

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, samples, radius, 8, false),
        new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: isActive ? 0.95 : 0.22,
          roughness: 0.25,
          metalness: 0.45,
          transparent: false,
          opacity: 0.96,
        })
      );
      globeCablesGroup.add(tube);
    }
  }, [topology.cables, plan.activeLinks]);

  // --- RECONCILE LEVEL 2A: ACTIVE ARCHITECTURAL ROOM INTERIOR + FULL-SCALE DEVICES ---
  useEffect(() => {
    const globeRoot = globeRootRef.current;
    const interiorRoot = interiorRootRef.current;
    const roomHolder = interiorRoomHolderRef.current;
    const devicesGroup = interiorDevicesGroupRef.current;
    const controls = controlsRef.current;
    const shadowTex = shadowTexRef.current;

    if (!globeRoot || !interiorRoot || !roomHolder || !devicesGroup || !shadowTex) {
      return;
    }

    const inRoom = activeSpaceId !== null;
    globeRoot.visible = !inRoom;
    interiorRoot.visible = inRoom;

    if (controls) {
      controls.enabled = inRoom;
      if (inRoom) {
        if (cameraRef.current) cameraRef.current.up.set(0, 1, 0);
        controls.minPolarAngle = 0.14;
        controls.maxPolarAngle = Math.PI * 0.46;
        controls.minDistance = 4.2;
        controls.maxDistance = 30;
      } else {
        controls.minPolarAngle = 0.12;
        controls.maxPolarAngle = Math.PI - 0.12;
        controls.minDistance = 22;
        controls.maxDistance = 88;
      }
    }

    if (interiorRoomDisposeRef.current) {
      interiorRoomDisposeRef.current();
      interiorRoomDisposeRef.current = null;
    }
    while (roomHolder.children.length > 0) {
      roomHolder.remove(roomHolder.children[0]);
    }
    while (devicesGroup.children.length > 0) {
      const child = devicesGroup.children[0];
      devicesGroup.remove(child);
      disposeObject3D(child);
    }
    deviceRigsRef.current = {};
    expandAmountRef.current = {};
    externalPortalsRef.current = new Map();

    if (!activeSpaceId) return;

    const spaceSpec = GLOBE_SPACES[activeSpaceId];
    const roomDevices = getDevicesInSpace(activeSpaceId, allDevices);

    const neighborSet = new Set<GlobeSpaceId>();
    for (const c of topology.cables) {
      const sA = getDeviceSpaceId(c.from);
      const sB = getDeviceSpaceId(c.to);
      if (sA === activeSpaceId && sB !== activeSpaceId) neighborSet.add(sB);
      if (sB === activeSpaceId && sA !== activeSpaceId) neighborSet.add(sA);
    }

    const roomRig = buildInteriorRoomRig(
      spaceSpec,
      Array.from(neighborSet),
      isSoftGlRef.current,
      maxAnisotropyRef.current
    );
    roomHolder.add(roomRig.group);
    interiorRoomDisposeRef.current = roomRig.dispose;
    externalPortalsRef.current = roomRig.externalPortals;

    for (const spec of roomDevices) {
      const rig = buildExpandableDeviceRig(
        spec,
        isSoftGlRef.current,
        maxAnisotropyRef.current,
        shadowTex
      );
      const [ix, iz] = getDeviceInteriorPos(spec.id, allDevices);
      rig.group.position.set(ix, 0, iz);
      rig.group.quaternion.identity();
      rig.group.scale.setScalar(1.0);
      deviceRigsRef.current[spec.id] = rig;
      expandAmountRef.current[spec.id] = focusedDeviceRef.current === spec.id ? 1.0 : 0.0;
      devicesGroup.add(rig.group);
    }
  }, [activeSpaceId, allDevices, topology.cables]);

  // --- RECONCILE LEVEL 2B: INTRA-ROOM & WALL-PORTAL CABLES (no room/device rebuild on link highlight) ---
  useEffect(() => {
    const cablesGroup = interiorCablesGroupRef.current;
    if (!cablesGroup) return;

    while (cablesGroup.children.length > 0) {
      const child = cablesGroup.children[0];
      cablesGroup.remove(child);
      disposeObject3D(child);
    }

    if (!activeSpaceId) return;

    const activePairTone = new Map<string, number>();
    for (const link of plan.activeLinks) {
      const hex = toneToHex(link.tone);
      activePairTone.set(`${link.from}->${link.to}`, hex);
      activePairTone.set(`${link.to}->${link.from}`, hex);
    }

    for (const cable of topology.cables) {
      if (!allDevices[cable.from] || !allDevices[cable.to]) continue;
      const sA = getDeviceSpaceId(cable.from);
      const sB = getDeviceSpaceId(cable.to);
      if (sA !== activeSpaceId && sB !== activeSpaceId) continue;

      let pA: [number, number, number];
      let pB: [number, number, number];

      if (sA === activeSpaceId && sB === activeSpaceId) {
        const [xA, zA] = getDeviceInteriorPos(cable.from, allDevices);
        const [xB, zB] = getDeviceInteriorPos(cable.to, allDevices);
        pA = [xA, 0.36, zA];
        pB = [xB, 0.36, zB];
      } else {
        const localDev = sA === activeSpaceId ? cable.from : cable.to;
        const neighborSpace = sA === activeSpaceId ? sB : sA;
        const [lx, lz] = getDeviceInteriorPos(localDev, allDevices);
        const portal = externalPortalsRef.current.get(neighborSpace);
        if (!portal) continue;
        pA = [lx, 0.36, lz];
        pB = portal.pos;
      }

      const midY = cable.medium === 'wifi' ? 1.35 : Math.max(pA[1], pB[1]) + 0.14;
      const mid = new THREE.Vector3((pA[0] + pB[0]) / 2, midY, (pA[2] + pB[2]) / 2);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(...pA),
        mid,
        new THREE.Vector3(...pB)
      );

      const activeHex = activePairTone.get(`${cable.from}->${cable.to}`);
      const isActive = activeHex !== undefined;
      const baseColor = activeHex ?? MEDIUM_COLORS[cable.medium];
      const radius = isActive ? 0.062 : cable.medium === 'wifi' ? 0.03 : 0.04;

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, radius, 8, false),
        new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: isActive ? 0.92 : 0.16,
          roughness: 0.28,
          metalness: 0.42,
          transparent: cable.medium === 'wifi' && !isActive,
          opacity: cable.medium === 'wifi' && !isActive ? 0.58 : 0.96,
        })
      );
      cablesGroup.add(tube);
    }

    // Draw 3D glowing intra-host trajectory ribbon + directional arrows when zoomed into a host PC
    // so users directly see Connection 1 descending to lo0/TUN, turning UP to Clash, and Connection 2 descending to NIC!
    if (
      focusedDeviceId &&
      allDevices[focusedDeviceId]?.category === 'host' &&
      getDeviceSpaceId(focusedDeviceId) === activeSpaceId
    ) {
      const hostStages = plan.stages.filter((s) => s.deviceId === focusedDeviceId);
      if (hostStages.length >= 2) {
        const upVec = new THREE.Vector3(0, 1, 0);
        // Project the W-curve ribbon slightly proud of the front glass (+Z) so it never hides behind shelf plates
        const getTrailPoint = (st: (typeof hostStages)[number]) => {
          const [wx, wy, wz] = getInteriorStageWorldPos(st, 1.0, allDevices);
          const xSpread =
            st.hostRelaySide === 'inbound_down'
              ? -0.35
              : st.hostRelaySide === 'inbound_up'
                ? 0.08
                : st.hostRelaySide === 'outbound_down'
                  ? 0.42
                  : 0;
          return new THREE.Vector3(wx + xSpread, wy, wz + 0.86);
        };

        for (let i = 0; i < hostStages.length; i++) {
          const stA = hostStages[i];
          const pA = getTrailPoint(stA);
          const isReached = stA.index <= clampedStageIndex;
          const isCurrent = stA.index === clampedStageIndex;
          const isUTurnStart = stA.id === 'pc-l3-route' && hostStages[i + 1]?.id === 'pc-clash-inbound-l4';
          const dotColor = isUTurnStart
            ? 0xf59e0b
            : stA.connectionLeg === 2
              ? 0x7c3aed
              : stA.connectionLeg === 1
                ? 0x0284c7
                : 0x059669;

          const nodeDot = new THREE.Mesh(
            new THREE.SphereGeometry(isCurrent ? 0.165 : 0.105, 14, 14),
            new THREE.MeshStandardMaterial({
              color: dotColor,
              emissive: dotColor,
              emissiveIntensity: isCurrent ? 2.1 : isReached ? 1.05 : 0.4,
              roughness: 0.25,
              transparent: !isReached,
              opacity: isReached ? 0.98 : 0.62,
            })
          );
          nodeDot.position.copy(pA);
          nodeDot.renderOrder = 26;
          cablesGroup.add(nodeDot);

          if (isCurrent) {
            const haloRing = new THREE.Mesh(
              new THREE.TorusGeometry(0.24, 0.032, 10, 24),
              new THREE.MeshBasicMaterial({
                color: dotColor,
                transparent: true,
                opacity: 0.9,
              })
            );
            haloRing.position.copy(pA);
            haloRing.renderOrder = 27;
            cablesGroup.add(haloRing);
          }

          if (i < hostStages.length - 1) {
            const stB = hostStages[i + 1];
            const pB = getTrailPoint(stB);
            const dist = pA.distanceTo(pB);
            if (dist < 0.04) continue;

            const isUTurnSeg = stA.id === 'pc-l3-route' && stB.id === 'pc-clash-inbound-l4';
            const isHandoff = stA.connectionLeg === 1 && stB.connectionLeg === 2;
            const segColor = isUTurnSeg
              ? 0xf59e0b
              : isHandoff
                ? 0x059669
                : stB.connectionLeg === 2
                  ? 0x7c3aed
                  : 0x0284c7;
            const segCompleted = stB.index <= clampedStageIndex;

            // Pronounced front-outward U-turn arc from L3 -> L4 so the upward bounce reads unmistakably in 3D
            const mid = pA.clone().lerp(pB, 0.5);
            if (isUTurnSeg) {
              mid.z += 0.55;
              mid.y -= 0.42;
            } else if (isHandoff) {
              mid.y += 0.28;
              mid.z += 0.16;
            }
            const segCurve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
            const segTube = new THREE.Mesh(
              new THREE.TubeGeometry(
                segCurve,
                22,
                isUTurnSeg ? 0.068 : segCompleted ? 0.056 : 0.038,
                10,
                false
              ),
              new THREE.MeshStandardMaterial({
                color: segColor,
                emissive: segColor,
                emissiveIntensity: isUTurnSeg ? 1.55 : segCompleted ? 1.25 : 0.42,
                roughness: 0.26,
                transparent: !segCompleted && !isUTurnSeg,
                opacity: segCompleted || isUTurnSeg ? 0.98 : 0.6,
              })
            );
            segTube.renderOrder = 25;
            cablesGroup.add(segTube);

            // Bold directional arrowhead cone along the midpoint tangent
            const arrowT = isUTurnSeg ? 0.62 : 0.54;
            const arrowPos = segCurve.getPoint(arrowT);
            const tangent = segCurve.getTangent(arrowT).normalize();
            const cone = new THREE.Mesh(
              new THREE.ConeGeometry(isUTurnSeg ? 0.16 : 0.13, isUTurnSeg ? 0.36 : 0.29, 12),
              new THREE.MeshStandardMaterial({
                color: segColor,
                emissive: segColor,
                emissiveIntensity: isUTurnSeg ? 1.7 : segCompleted ? 1.4 : 0.5,
                transparent: !segCompleted && !isUTurnSeg,
                opacity: segCompleted || isUTurnSeg ? 1.0 : 0.68,
              })
            );
            cone.position.copy(arrowPos);
            cone.quaternion.setFromUnitVectors(upVec, tangent);
            cone.renderOrder = 26;
            cablesGroup.add(cone);
          }
        }
      }
    }
  }, [activeSpaceId, allDevices, topology.cables, plan.activeLinks, plan.stages, focusedDeviceId, clampedStageIndex]);

  const deviceList = useMemo(() => Object.values(allDevices), [allDevices]);
  const activeSpaceDevices = useMemo(
    () => (activeSpaceId ? getDevicesInSpace(activeSpaceId, allDevices) : []),
    [activeSpaceId, allDevices]
  );
  const activePrimaryRail = getPrimaryRailForDock(dockTab);

  const handlePrimaryRailClick = (group: PrimaryRailItem) => {
    const isSameGroup = group.dockTabs.includes(dockTab);
    if (inspectorOpen && isSameGroup) {
      setInspectorOpen(false);
    } else {
      if (!isSameGroup) {
        setDockTab(group.defaultDock);
      }
      setInspectorOpen(true);
    }
  };

  return (
    <section className="flex flex-col bg-[#F5F7FA] lg:h-[calc(100vh-45px)] lg:overflow-hidden">
      <WorkbenchCommandBar
        scenarioId={scenarioId}
        onSelectScenario={handleSelectScenario}
        clampedStageIndex={clampedStageIndex}
        totalStages={plan.stages.length}
        currentStage={currentStage}
        isPlaying={isPlaying}
        onTogglePlay={() => {
          setIsPlaying((prev) => {
            const next = !prev;
            if (!next) {
              packetProgressRef.current = 0;
              manualGlideTRef.current = 1;
            }
            return next;
          });
        }}
        onStepToStage={stepToStage}
        speed={speed}
        onCycleSpeed={() => setSpeed((s) => (s === 1 ? 1.8 : s === 1.8 ? 0.55 : 1))}
        activeSpaceId={activeSpaceId}
        focusedDeviceId={focusedDeviceId}
        sourceDeviceId={sourceDeviceId}
        currentPacketSpaceId={currentPacketSpaceId}
        currentPacketSpace={currentPacketSpace}
        onUnfocusDevice={unfocusDevice}
        onExpandSourceDevice={() => {
          flyIntoDevice(sourceDeviceId);
          setInspectorOpen(true);
          setDockTab('device');
        }}
        onFlyToOverview={flyToOverview}
        onEnterSpace={enterSpace}
        multiOverlayTarget={multiOverlayTarget}
        onChangeMultiOverlayTarget={(target) => {
          setMultiOverlayTarget(target);
          setStageIndex(0);
          packetProgressRef.current = 0;
        }}
        tailscaleDerpFallback={tailscaleDerpFallback}
        onToggleTailscaleDerp={() => {
          setTailscaleDerpFallback((v) => !v);
          setStageIndex(0);
          packetProgressRef.current = 0;
        }}
        clashBypassOverlays={clashBypassOverlays}
        onToggleClashBypass={() => {
          setClashBypassOverlays((v) => !v);
          if (!tunEnabled) setTunEnabled(true);
          setStageIndex(0);
          packetProgressRef.current = 0;
        }}
        tunEnabled={tunEnabled}
        onToggleTun={() => {
          setTunEnabled((v) => !v);
          setStageIndex(0);
          packetProgressRef.current = 0;
        }}
        sourceApp={intervention.sourceApp}
        onChangeSourceApp={(app) => handleUpdateIntervention({ sourceApp: app })}
      />

      {/* Row 3: Dynamic Remaining-Space 3D Stage + Adaptive Inspector + Slim Rail */}
      <div className="relative flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        {/* 3D Earth Globe Viewport (Fixed height on mobile, flex-1 remaining space on desktop) */}
        <div className="relative h-[340px] w-full shrink-0 bg-[#F2F6FC] sm:h-[420px] lg:h-auto lg:min-w-0 lg:flex-1">
          {webglError ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-700">
              {webglError}
            </div>
          ) : (
            <div ref={mountRef} className="h-full w-full" />
          )}

          {/* Contextual Spatial Breadcrumb (Quiet frosted inline trail) */}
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
                <span className="font-medium text-slate-800">地球仪全景</span>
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
            ref={gizmoRef}
            onSnapAxis={handleGizmoSnapAxis}
            onOrbitDrag={handleGizmoOrbitDrag}
            onPanDrag={handleGizmoPanDrag}
            onZoomDrag={handleGizmoZoomDrag}
            onResetView={handleGizmoResetView}
          />

          {/* Live Always-Visible ISO/OSI Nested Packet Encapsulation Strip */}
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
                : '左键按住移动画面 · 中键按住旋转 · 滚轮缩放 · 点击建筑进入房间/楼道 · 点击下方 ISO 层查看封装'
            }
          />
        </div>

        {/* Mobile/Tablet Horizontal Workbench Tab Strip (4 Primary Categories) */}
        <div
          className="flex items-stretch overflow-x-auto border-t border-slate-200 bg-white lg:hidden"
          role="tablist"
          aria-label="移动端工具面板切换"
        >
          {PRIMARY_RAIL_ITEMS.map((group) => {
            const Icon = group.icon;
            const active = group.dockTabs.includes(dockTab);
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (!active) setDockTab(group.defaultDock);
                  setInspectorOpen(true);
                }}
                className={`relative flex h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-xs transition-colors ${
                  active ? 'font-semibold text-slate-950' : 'font-medium text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{group.shortLabel}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-slate-900"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Adaptive Inspector Drawer: Pinned Split-Pane OR Overlay on Desktop; Inline Below on Mobile */}
        <aside
          aria-label="网络实验室检查器"
          className={`flex flex-col border-slate-200/90 bg-white ${
            inspectorOpen
              ? inspectorPinned
                ? 'w-full border-t lg:h-full lg:w-[420px] lg:shrink-0 lg:border-l lg:border-t-0 xl:w-[452px]'
                : 'w-full border-t lg:absolute lg:bottom-0 lg:right-12 lg:top-0 lg:z-20 lg:w-[420px] lg:border-l lg:border-t-0 lg:shadow-[-10px_0_28px_rgba(15,23,42,0.08)] xl:w-[452px]'
              : 'w-full border-t lg:hidden'
          }`}
        >
          {/* Desktop Inspector Header */}
          <div className="hidden h-10 shrink-0 items-center justify-between border-b border-slate-100 px-4 lg:flex">
            <span className="text-xs font-semibold text-slate-900">{activePrimaryRail.label}</span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setInspectorPinned((p) => !p)}
                title={inspectorPinned ? '切换为悬浮覆盖（不挤压 3D 画面）' : '固定在右侧分屏'}
                aria-label={inspectorPinned ? '取消固定右侧面板' : '固定右侧面板'}
                className={`inline-flex h-7 w-7 items-center justify-center rounded transition-colors ${
                  inspectorPinned
                    ? 'text-sky-600 hover:bg-slate-100'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                }`}
              >
                {inspectorPinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setInspectorOpen(false)}
                title="收起检查器 (Esc)"
                aria-label="收起检查器"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800"
              >
                <PanelRightClose className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Contextual Sub-Tab Switcher for grouped categories (链路 & 实验) */}
          {activePrimaryRail.dockTabs.length > 1 && (
            <div className="shrink-0 border-b border-slate-100 bg-slate-50/70 px-4 py-2">
              <div
                role="tablist"
                aria-label={`${activePrimaryRail.label}子视图`}
                className="flex items-center gap-1 rounded-lg bg-slate-200/60 p-0.5"
              >
                {activePrimaryRail.dockTabs.map((subId) => {
                  const meta = WORKBENCH_TABS.find((t) => t.id === subId);
                  if (!meta) return null;
                  const active = dockTab === subId;
                  return (
                    <button
                      key={subId}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setDockTab(subId)}
                      className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs transition-colors ${
                        active
                          ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                          : 'font-medium text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Inspector Scroll Body */}
          <div className="flex-1 overflow-y-auto">
            {/* TAB 1: MULTI-HOP TIMELINE & 3D DEVICES */}
            {dockTab === 'overview' && (
              <OverviewInspectorPanel
                stages={plan.stages}
                clampedStageIndex={clampedStageIndex}
                currentStage={currentStage}
                allDevices={allDevices}
                deviceList={deviceList}
                activeSpaceId={activeSpaceId}
                activeSpace={activeSpace}
                activeSpaceDevices={activeSpaceDevices}
                currentPacketSpaceId={currentPacketSpaceId}
                focusedDeviceId={focusedDeviceId}
                onReplayFromStart={() => {
                  setStageIndex(0);
                  packetProgressRef.current = 0;
                  setIsPlaying(true);
                }}
                onStepToStage={stepToStage}
                onFlyToOverview={flyToOverview}
                onEnterSpace={enterSpace}
                onFocusDevice={(id) => {
                  flyIntoDevice(id);
                  setDockTab('device');
                }}
              />
            )}

            {/* TAB 2: ISO/OSI 7-LAYER LIVE PACKET ANATOMY */}
            {dockTab === 'iso' && (
              <IsoLayerInspectorPanel
                snapshot={isoSnapshot}
                allStages={plan.stages}
                hopStory={hopStory}
                selectedLayer={selectedIsoLayer}
                onSelectLayer={setSelectedIsoLayer}
                stageIndex={clampedStageIndex}
                totalStages={plan.stages.length}
                onStepToStage={stepToStage}
                onOpenBytesTab={() => setDockTab('bytes')}
              />
            )}

            {/* TAB 3: KERNEL <-> USER SPACE CROSSING CUTAWAY */}
            {dockTab === 'kernel' && (
              <KernelCrossingPanel
                options={kernelOptions}
                isSyncedTo3D={kernelManualOverrides === null}
                syncedStepIndex={syncedKernelStepIndex}
                isPacketInsideHost={
                  currentStage.deviceId === sourceDeviceId || currentStage.deviceId === 'pc-host'
                }
                onChangeOptions={handleUpdateKernelOptions}
                onResyncTo3D={() => {
                  setKernelManualOverrides(null);
                  setKernelAntiLoopEnabled(true);
                  setKernelHonorsSystemProxy(true);
                }}
              />
            )}

            {/* TAB 3: REAL PC DESKTOP + FAMOUS SITES + CLASH RULES + CLI TERMINAL */}
            {dockTab === 'pc-desktop' && (
              <PcDesktopPanel
                allDevices={allDevices}
                sourceDeviceId={sourceDeviceId}
                onChangeSourceDevice={(id) => {
                  setSourceDeviceId(id);
                  setStageIndex(0);
                  packetProgressRef.current = 0;
                }}
                sourceApp={intervention.sourceApp}
                onChangeSourceApp={(app) => handleUpdateIntervention({ sourceApp: app })}
                currentDomain={intervention.domain}
                tunEnabled={tunEnabled}
                onToggleTun={() => {
                  setTunEnabled((v) => !v);
                  setStageIndex(0);
                  packetProgressRef.current = 0;
                }}
                fakeIpEnabled={fakeIpEnabled}
                onToggleFakeIp={() => {
                  setFakeIpEnabled((v) => !v);
                  setStageIndex(0);
                  packetProgressRef.current = 0;
                }}
                cdnCacheHit={cdnCacheHit}
                onToggleCdnCacheHit={() => {
                  const next = !cdnCacheHit;
                  setCdnCacheHit(next);
                  handleUpdateDeviceConfig('cdn-edge', { cdnCacheHit: next });
                }}
                tailscaleEnabled={tailscaleEnabled}
                onToggleTailscale={() => {
                  setTailscaleEnabled((v) => !v);
                  setStageIndex(0);
                }}
                clashBypassOverlays={clashBypassOverlays}
                onToggleClashBypass={() => {
                  setClashBypassOverlays((v) => !v);
                  setStageIndex(0);
                }}
                clashRules={clashRules}
                onChangeRuleAction={handleChangeRuleAction}
                onAddClashRule={handleAddClashRule}
                onDeleteClashRule={handleDeleteClashRule}
                onVisitWebsite={handleVisitWebsite}
                terminalHistory={terminalHistory}
                onRunCommand={handleRunCommand}
                onFocusPcHardware={() => {
                  flyIntoDevice(sourceDeviceId);
                  setDockTab('device');
                }}
              />
            )}

            {/* TAB 4: CUSTOM TOPOLOGY BUILDER & WIRING */}
            {dockTab === 'topology' && (
              <TopologyBuilderPanel
                topology={topology}
                allDevices={allDevices}
                sourceDeviceId={sourceDeviceId}
                onChangeSourceDevice={(id) => {
                  setSourceDeviceId(id);
                  setStageIndex(0);
                  packetProgressRef.current = 0;
                }}
                onAddCustomDevice={handleAddCustomDevice}
                onRemoveCustomDevice={handleRemoveCustomDevice}
                onAddCable={handleAddCable}
                onRemoveCable={handleRemoveCable}
                onUpdateDeviceConfig={handleUpdateDeviceConfig}
                onResetTopology={handleResetTopology}
                onFocusDevice={(id) => {
                  flyIntoDevice(id);
                  setDockTab('device');
                }}
              />
            )}

            {/* TAB 5: DEVICE INTERNAL HARDWARE + OSI LAYER BOUNDARIES */}
            {dockTab === 'device' && (
              <DeviceHardwarePanel
                inspectedDevice={inspectedDevice}
                currentStage={currentStage}
                onOpenBytesTab={() => setDockTab('bytes')}
                onOpenKernelTab={() => setDockTab('kernel')}
              />
            )}

            {/* TAB 5: WIRE-LEVEL BYTE PROVENANCE DISSECTOR & INTERVENTION */}
            {dockTab === 'bytes' && (
              <ByteProvenanceDissectorPanel
                currentStage={currentStage}
                allStages={plan.stages}
                hopStory={hopStory}
                stageIndex={clampedStageIndex}
                totalStages={plan.stages.length}
                onStepToStage={stepToStage}
                byteProvenance={byteProvenance}
                selectedFieldId={selectedFieldId}
                onSelectField={setSelectedFieldId}
                intervention={intervention}
                intervened={plan.intervened}
                onUpdateIntervention={handleUpdateIntervention}
                onToggleTcpFlag={handleToggleTcpFlag}
                onResetIntervention={handleResetIntervention}
              />
            )}
          </div>
        </aside>

        {/* Desktop Right-Edge Slim Activity Rail (4 Clean Primary Categories) */}
        <div
          className="z-30 hidden w-12 shrink-0 flex-col items-center justify-between border-l border-slate-200/90 bg-white py-2.5 lg:flex"
          role="tablist"
          aria-label="桌面工作台工具栏"
        >
          <div className="flex flex-col items-center gap-1.5">
            {PRIMARY_RAIL_ITEMS.map((group) => {
              const Icon = group.icon;
              const active = inspectorOpen && group.dockTabs.includes(dockTab);
              return (
                <button
                  key={group.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={group.label}
                  onClick={() => handlePrimaryRailClick(group)}
                  className={`relative flex h-12 w-10 flex-col items-center justify-center gap-1 rounded-lg transition-colors ${
                    active
                      ? 'bg-slate-100 font-semibold text-slate-950'
                      : 'text-slate-400 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-2.5 left-0 top-2.5 w-[2px] rounded-r bg-slate-900"
                    />
                  )}
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span className="text-[10px] leading-none">{group.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-1 border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => setInspectorOpen((o) => !o)}
              title={inspectorOpen ? '收起检查器' : '展开检查器'}
              aria-label={inspectorOpen ? '收起检查器' : '展开检查器'}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800"
            >
              {inspectorOpen ? (
                <PanelRightClose className="h-4 w-4" />
              ) : (
                <PanelRightOpen className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
