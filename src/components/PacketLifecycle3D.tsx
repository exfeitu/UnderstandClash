import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  ArrowLeft,
  Binary,
  Building2,
  Cable,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  DoorOpen,
  FlaskConical,
  Globe,
  Layers,
  Maximize2,
  Monitor,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Pin,
  PinOff,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { TcpFlagSet } from '../simulation/packetEngine';
import {
  build3DPacketLifecycle,
  DEVICES_3D,
  getByteProvenanceList,
  PC_SOFTWARE_MODULES,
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

interface PacketLifecycle3DProps {
  dualConfig: DualNicConfig;
  clashConfig: ClashConfig;
  onOpen2DLabs?: () => void;
}

type DockTab = 'overview' | 'pc-desktop' | 'topology' | 'device' | 'bytes';

const LAYOUT_PREFS_KEY = 'globe_workbench_ui_v1';

interface SavedWorkbenchPrefs {
  dockTab: DockTab;
  inspectorOpen: boolean;
  inspectorPinned: boolean;
}

function loadWorkbenchPrefs(): SavedWorkbenchPrefs {
  const wideViewport = typeof window !== 'undefined' ? window.innerWidth >= 1280 : true;
  const defaults: SavedWorkbenchPrefs = {
    dockTab: 'overview',
    inspectorOpen: wideViewport,
    inspectorPinned: wideViewport,
  };
  try {
    const raw = window.localStorage.getItem(LAYOUT_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SavedWorkbenchPrefs>;
    const validTabs: DockTab[] = ['overview', 'pc-desktop', 'topology', 'device', 'bytes'];
    return {
      dockTab: validTabs.includes(parsed.dockTab as DockTab) ? (parsed.dockTab as DockTab) : defaults.dockTab,
      inspectorOpen: typeof parsed.inspectorOpen === 'boolean' ? parsed.inspectorOpen : defaults.inspectorOpen,
      inspectorPinned: typeof parsed.inspectorPinned === 'boolean' ? parsed.inspectorPinned : defaults.inspectorPinned,
    };
  } catch {
    return defaults;
  }
}

const OVERVIEW_CAM = {
  pos: [-39.5, 24.5, 1.8] as [number, number, number],
  target: [0, 3.2, 0] as [number, number, number],
};

const MEDIUM_COLORS: Record<CableMedium, number> = {
  wifi: 0x06b6d4,
  ethernet: 0x64748b,
  fiber: 0x0284c7,
  submarine: 0x1d4ed8,
};

const PC_HARDWARE_COMPONENTS = [
  { name: 'ATX 多层主板 PCB', spec: 'PCIe 5.0 总线 · VRM 铝制散热片' },
  { name: '多核 CPU + 铜管散热器', spec: '内核路由 LPM 与 Clash 加密计算' },
  { name: '双通道 DDR5 内存条', spec: '路由表、ARP 缓存与 sk_buff 缓冲区' },
  { name: 'PCIe 双风扇独立显卡', spec: '图形渲染与本地 AI 计算加速' },
  { name: 'M.2 NVMe 固态硬盘', spec: '系统内核、Antigravity 与 Clash 配置' },
  { name: '有线 + Wi-Fi 6E 双网卡', spec: 'L1/L2 物理调制解调与 MAC 封装' },
];

const WORKBENCH_TABS: Array<{
  id: DockTab;
  label: string;
  shortLabel: string;
  icon: typeof Layers;
}> = [
  { id: 'overview', label: '链路与设备', shortLabel: '链路', icon: Layers },
  { id: 'pc-desktop', label: '电脑与终端', shortLabel: '电脑', icon: Monitor },
  { id: 'topology', label: '组网与接线', shortLabel: '接线', icon: Cable },
  { id: 'device', label: '硬件与分层', shortLabel: '硬件', icon: Cpu },
  { id: 'bytes', label: '字节与改包', shortLabel: '字节', icon: Binary },
];

interface GoldenScenarioGroup {
  id: string;
  label: string;
  defaultScenario: Scenario3DId;
  subScenarios?: Array<{
    id: Scenario3DId;
    label: string;
  }>;
}

const GOLDEN_SCENARIO_GROUPS: GoldenScenarioGroup[] = [
  {
    id: 'lan',
    label: '局域网直连',
    defaultScenario: 'dual_nas_lan',
  },
  {
    id: 'public',
    label: 'DNS 与公网',
    defaultScenario: 'dual_baidu_wifi',
    subScenarios: [
      { id: 'dual_baidu_wifi', label: '标准公网直连 (HTTPS)' },
      { id: 'dns_query_flow', label: 'DNS 域名解析 (UDP/53)' },
    ],
  },
  {
    id: 'nat-ipv6',
    label: 'NAT 与 IPv6',
    defaultScenario: 'nat_cgnat_pat',
    subScenarios: [
      { id: 'nat_cgnat_pat', label: '双层 NAT / CGNAT (NAT444)' },
      { id: 'ipv6_direct_global', label: 'IPv6 全球直连 (零 NAT)' },
    ],
  },
  {
    id: 'clash',
    label: 'Clash 代理分流',
    defaultScenario: 'jp_us_gemini_tun',
    subScenarios: [
      { id: 'jp_us_gemini_tun', label: '代理出境 PROXY (日本→美IP→Gemini)' },
      { id: 'clash_bili_direct', label: '规则直连 DIRECT (Bilibili 绕开代理)' },
    ],
  },
  {
    id: 'tunnel',
    label: '内网穿透',
    defaultScenario: 'ngrok_reverse_tunnel',
    subScenarios: [
      { id: 'ngrok_reverse_tunnel', label: 'ngrok 本机暴露 (localhost:3000)' },
      { id: 'nat_traversal_frp', label: 'FRP 家里 NAS 穿透 (VPS 7000)' },
    ],
  },
  {
    id: 'tailscale',
    label: 'Tailscale 组网',
    defaultScenario: 'tailscale_mesh_p2p',
  },
  {
    id: 'all-on',
    label: '全开冲突演示',
    defaultScenario: 'multi_overlay_all_on',
  },
];

function findScenarioGroup(id: Scenario3DId): GoldenScenarioGroup {
  return (
    GOLDEN_SCENARIO_GROUPS.find(
      (g) => g.defaultScenario === id || g.subScenarios?.some((sub) => sub.id === id)
    ) ?? GOLDEN_SCENARIO_GROUPS[3]
  );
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
  const [webglError, setWebglError] = useState<string | null>(null);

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

  const byteProvenance = useMemo(
    () => getByteProvenanceList(currentStage, intervention.sourceApp),
    [currentStage, intervention.sourceApp]
  );

  const inspectedDevice = allDevices[focusedDeviceId ?? currentStage.deviceId] ?? DEVICES_3D['pc-host'];
  const currentPacketSpaceId = getDeviceSpaceId(currentStage.deviceId);
  const currentPacketSpace = GLOBE_SPACES[currentPacketSpaceId];
  const activeSpace = activeSpaceId ? GLOBE_SPACES[activeSpaceId] : null;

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

  const handleAddCustomDevice = useCallback((kind: 'host' | 'switch' | 'router') => {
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
        setDockTab('bytes');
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
          const suppressLabel = Boolean(focusedDeviceRef.current && focusedDeviceRef.current !== id);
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
        // Top 3-column telemetry bar already displays Location / Action / Destination crisply without occluding 3D labels
        pRig.calloutSprite.visible = false;

        if (curSpaceId === null) {
          // LEVEL 1: Packet hovers over buildings & arcs across Earth Globe
          pRig.group.visible = true;
          pRig.group.scale.setScalar(0.54);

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
          pRig.coreL7.visible = curStage.shells.l7;
          pRig.shellL4.visible = curStage.shells.l4;
          pRig.shellL3.visible = curStage.shells.l3;
          pRig.shellL2.visible = curStage.shells.l2;
          pRig.interceptRing.visible =
            !isPlayingRef.current || intervenedRef.current || Boolean(curStage.dropped);

          const toneHex = toneToHex(curStage.tone);
          pRig.shellL3Mat.color.setHex(curStage.dropped ? 0xe11d48 : 0x0284c7);
          pRig.shellL3Mat.emissive.setHex(curStage.dropped ? 0xe11d48 : 0x0066ff);
          pRig.coreL7.rotation.y += dt * 1.1;
          pRig.shellL4.rotation.y -= dt * 0.7;
          pRig.shellL2.rotation.y += dt * 0.35;
          pRig.interceptRing.rotation.z += dt * 0.9;

          const hexStr = `#${toneHex.toString(16).padStart(6, '0')}`;
          const whereLabel =
            curSpaceId === null
              ? `${GLOBE_SPACES[packetSpaceId].shortLabel} · ${curStage.whereNow}`
              : curStage.whereNow;
          pRig.updateCallout(whereLabel, curStage.operator, curStage.nextDestination, hexStr);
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
  }, [activeSpaceId, allDevices, topology.cables, plan.activeLinks]);

  const deviceList = useMemo(() => Object.values(allDevices), [allDevices]);
  const activeSpaceDevices = useMemo(
    () => (activeSpaceId ? getDevicesInSpace(activeSpaceId, allDevices) : []),
    [activeSpaceId, allDevices]
  );
  const activeTabMeta = WORKBENCH_TABS.find((t) => t.id === dockTab) ?? WORKBENCH_TABS[0];

  const handleRailClick = (tabId: DockTab) => {
    if (inspectorOpen && dockTab === tabId) {
      setInspectorOpen(false);
    } else {
      setDockTab(tabId);
      setInspectorOpen(true);
    }
  };

  return (
    <section className="flex flex-col bg-[#F5F7FA] lg:h-[calc(100vh-49px)] lg:overflow-hidden">
      {/* Row 1: Compact Single-Line Workbench Command Strip (7 Progressive Core Scenarios) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 sm:px-5">
        {/* Scenario Presets (7 Progressive Learning Tracks — Fits Cleanly on 1 Row) */}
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
                    handleSelectScenario(group.defaultScenario);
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

        {/* Playback + Focus + Inspector Mode Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => stepToStage(Math.max(0, clampedStageIndex - 1))}
              aria-label="上一步"
              title="上一步 (←)"
              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-white hover:text-slate-950"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying((prev) => {
                  const next = !prev;
                  if (!next) {
                    packetProgressRef.current = 0;
                    manualGlideTRef.current = 1;
                  }
                  return next;
                });
              }}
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
              onClick={() => stepToStage(Math.min(plan.stages.length - 1, clampedStageIndex + 1))}
              aria-label="下一步"
              title="下一步 (→)"
              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-white hover:text-slate-950"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSpeed((s) => (s === 1 ? 1.8 : s === 1.8 ? 0.55 : 1))}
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
                  onClick={unfocusDevice}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>返回房间</span>
                </button>
              ) : activeSpaceId === getDeviceSpaceId(sourceDeviceId) ? (
                <button
                  type="button"
                  onClick={() => {
                    flyIntoDevice(sourceDeviceId);
                    setInspectorOpen(true);
                    setDockTab('device');
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                  <span>展开电脑</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={flyToOverview}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 text-xs font-medium text-sky-800 transition-colors hover:bg-sky-100"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>返回地球仪</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => enterSpace(currentPacketSpaceId)}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950"
            >
              <DoorOpen className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
              <span>进入{currentPacketSpace.shortLabel}</span>
            </button>
          )}
        </div>
      </div>

      {/* Contextual Sub-Scenario & Overlay Lab Strip */}
      {(() => {
        const activeGroup = findScenarioGroup(scenarioId);
        const hasSubs = Boolean(activeGroup.subScenarios && activeGroup.subScenarios.length > 1);
        const isOverlayLab =
          scenarioId === 'multi_overlay_all_on' ||
          scenarioId === 'tailscale_mesh_p2p' ||
          scenarioId === 'ngrok_reverse_tunnel';
        if (!hasSubs && !isOverlayLab) return null;

        return (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-1.5 text-xs sm:px-5">
            <div className="flex flex-wrap items-center gap-1.5">
              {hasSubs && activeGroup.subScenarios ? (
                <>
                  <span className="text-[11px] font-medium text-slate-500">对比切换:</span>
                  {activeGroup.subScenarios.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => handleSelectScenario(sub.id)}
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
                      onClick={() => {
                        setMultiOverlayTarget(item.id);
                        setStageIndex(0);
                        packetProgressRef.current = 0;
                      }}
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

            {isOverlayLab && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(scenarioId === 'tailscale_mesh_p2p' ||
                  (scenarioId === 'multi_overlay_all_on' && multiOverlayTarget === 'tailscale')) && (
                  <button
                    type="button"
                    onClick={() => {
                      setTailscaleDerpFallback((v) => !v);
                      setStageIndex(0);
                      packetProgressRef.current = 0;
                    }}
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
                  onClick={() => {
                    setClashBypassOverlays((v) => !v);
                    if (!tunEnabled) setTunEnabled(true);
                    setStageIndex(0);
                    packetProgressRef.current = 0;
                  }}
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
        );
      })()}

      {/* Row 2: Quiet 1-Line Live Spatial Telemetry Strip (Zero Cards, Zero Pills) */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 border-b border-slate-200 bg-[#FAFBFD] text-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="flex items-baseline gap-2 px-3 py-1 sm:gap-2.5 sm:px-5 sm:py-1.5">
          <span className="shrink-0 text-[11px] font-medium text-slate-500">位置</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className="truncate font-semibold text-slate-900">{currentStage.whereNow}</span>
              <span className="shrink-0 font-mono text-[11px] text-slate-500">
                {String(clampedStageIndex + 1).padStart(2, '0')}/{String(plan.stages.length).padStart(2, '0')}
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
              {currentStage.frame.draft.srcIp} → {currentStage.frame.draft.dstIp} · TTL=
              {currentStage.frame.draft.ttl}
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

          {/* Contextual Spatial Breadcrumb (Macro Globe -> Architectural Room/Corridor -> Device Hardware) */}
          <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-1.5">
            {activeSpace ? (
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-xs">
                <button
                  type="button"
                  onClick={flyToOverview}
                  className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline"
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>地球仪</span>
                </button>
                <span className="text-slate-300">/</span>
                {focusedDeviceId ? (
                  <>
                    <button
                      type="button"
                      onClick={unfocusDevice}
                      className="font-medium text-sky-700 hover:underline"
                    >
                      {activeSpace.shortLabel}
                    </button>
                    <span className="text-slate-300">/</span>
                    <span className="font-semibold text-slate-900">
                      {inspectedDevice.shortLabel}
                    </span>
                    <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
                      {inspectedDevice.layerCapabilityBadge}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-slate-900">{activeSpace.shortLabel}</span>
                    <span className="hidden text-[11px] text-slate-500 sm:inline">
                      · {activeSpace.spaceTypeLabel} ({activeSpaceDevices.length} 台设备)
                    </span>
                  </>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-xs">
                <Globe className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                <span className="font-semibold text-slate-900">地球仪全景</span>
                <span className="hidden text-[11px] text-slate-500 sm:inline">
                  · 点击建筑进入房间或楼道
                </span>
              </div>
            )}

            {activeSpaceId && activeSpaceId !== currentPacketSpaceId && (
              <button
                type="button"
                onClick={() => enterSpace(currentPacketSpaceId)}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/95 px-2.5 py-1.5 text-xs font-medium text-emerald-800 shadow-xs transition-colors hover:bg-emerald-100"
              >
                <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>数据包在「{currentPacketSpace.shortLabel}」· 前往</span>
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

          {/* Subtle Non-Obtrusive Spatial Hint in Bottom-Left */}
          <div className="pointer-events-none absolute bottom-2.5 left-3 hidden text-[11px] text-slate-500 sm:block">
            {activeSpaceId
              ? '左键按住移动画面 · 中键按住旋转 · 滚轮缩放 · 点击设备展开 · Esc 返回'
              : '左键按住移动画面 · 中键按住旋转 · 滚轮缩放 · 点击建筑进入房间/楼道'}
          </div>
        </div>

        {/* Mobile/Tablet Horizontal Workbench Tab Strip */}
        <div
          className="flex items-stretch overflow-x-auto border-t border-slate-200 bg-white lg:hidden"
          role="tablist"
          aria-label="移动端工具面板切换"
        >
          {WORKBENCH_TABS.map(({ id, shortLabel, icon: Icon }) => {
            const active = dockTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setDockTab(id);
                  setInspectorOpen(true);
                }}
                className={`relative flex h-11 min-w-[74px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-xs font-medium transition-colors ${
                  active ? 'text-slate-950 font-semibold' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{shortLabel}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-sky-600"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Adaptive Inspector Drawer: Pinned Split-Pane OR Non-Pushing Overlay on Desktop; Inline Below on Mobile */}
        <aside
          aria-label="网络实验室检查器"
          className={`flex flex-col border-slate-200 bg-white ${
            inspectorOpen
              ? inspectorPinned
                ? 'w-full border-t lg:h-full lg:w-[440px] lg:shrink-0 lg:border-l lg:border-t-0 xl:w-[472px]'
                : 'w-full border-t lg:absolute lg:bottom-0 lg:right-12 lg:top-0 lg:z-20 lg:w-[440px] lg:border-l lg:border-t-0 lg:shadow-[-10px_0_28px_rgba(15,23,42,0.08)] xl:w-[472px]'
              : 'w-full border-t lg:hidden'
          }`}
        >
          {/* Desktop Inspector Header */}
          <div className="hidden h-10 shrink-0 items-center justify-between border-b border-slate-200 px-3.5 lg:flex">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-900">{activeTabMeta.label}</span>
              <span className="text-[11px] text-slate-400">
                {inspectorPinned ? '固定分屏' : '悬浮覆盖'}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setInspectorPinned((p) => !p)}
                title={inspectorPinned ? '切换为悬浮覆盖（不挤压 3D 地球仪）' : '固定在右侧分屏'}
                aria-label={inspectorPinned ? '取消固定右侧面板' : '固定右侧面板'}
                className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
                  inspectorPinned
                    ? 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {inspectorPinned ? (
                  <Pin className="h-3.5 w-3.5 text-sky-600" />
                ) : (
                  <PinOff className="h-3.5 w-3.5" />
                )}
                <span>{inspectorPinned ? '已固定' : '固定'}</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorOpen(false)}
                title="收起检查器 (Esc)"
                aria-label="收起检查器"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <PanelRightClose className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Inspector Scroll Body */}
          <div className="flex-1 overflow-y-auto">
            {/* TAB 1: MULTI-HOP TIMELINE & 3D DEVICES */}
            {dockTab === 'overview' && (
              <div className="divide-y divide-slate-200">
                {/* Hop Timeline */}
                <div className="space-y-2.5 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      逐跳追踪 ({plan.stages.length} 跳)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStageIndex(0);
                        packetProgressRef.current = 0;
                        setIsPlaying(true);
                      }}
                      className="inline-flex items-center gap-1 text-xs text-slate-600 transition-colors hover:text-slate-950"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>从头演示</span>
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
                    {plan.stages.map((st, idx) => {
                      const active = idx === clampedStageIndex;
                      const devName = allDevices[st.deviceId]?.shortLabel ?? st.deviceId;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => stepToStage(idx)}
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
                              <div className="truncate text-xs font-medium">
                                {devName}
                              </div>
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
                        onClick={flyToOverview}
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
                          onClick={() => enterSpace(sp.id)}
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
                          onClick={() => {
                            flyIntoDevice(dev.id);
                            setDockTab('device');
                          }}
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
            )}

            {/* TAB 2: REAL PC DESKTOP + FAMOUS SITES + CLASH RULES + CLI TERMINAL */}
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

            {/* TAB 3: CUSTOM TOPOLOGY BUILDER & WIRING */}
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

            {/* TAB 4: DEVICE INTERNAL HARDWARE + OSI LAYER BOUNDARIES */}
            {dockTab === 'device' && (
              <div className="divide-y divide-slate-200">
                <div className="space-y-2.5 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {inspectedDevice.name}
                      </h3>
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
                              <span className="text-xs font-semibold text-slate-900">
                                {layerSpec.title}
                              </span>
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
                                <span className="text-xs font-medium text-slate-900">
                                  {sw.label}
                                </span>
                                <span className="font-mono text-[10px] text-slate-500">
                                  {sw.layer}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500">{sw.subtitle}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2.5 p-3.5">
                    <h4 className="text-xs font-semibold text-slate-900">当前跳详细说明</h4>
                    <p className="text-xs leading-relaxed text-slate-600">{currentStage.detail}</p>
                    <button
                      type="button"
                      onClick={() => setDockTab('bytes')}
                      className="w-full rounded-md bg-sky-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700"
                    >
                      查看当前帧完整字节剖析
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: WIRE-LEVEL BYTE PROVENANCE DISSECTOR & INTERVENTION */}
            {dockTab === 'bytes' && (
              <ByteProvenanceDissectorPanel
                currentStage={currentStage}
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

        {/* Desktop Right-Edge Slim Activity Rail (Always 1-click reachable, zero clutter) */}
        <div
          className="z-30 hidden w-12 shrink-0 flex-col items-center justify-between border-l border-slate-200 bg-white py-2 lg:flex"
          role="tablist"
          aria-label="桌面工作台工具栏"
        >
          <div className="flex flex-col items-center gap-1">
            {WORKBENCH_TABS.map(({ id, label, shortLabel, icon: Icon }) => {
              const active = inspectorOpen && dockTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={label}
                  onClick={() => handleRailClick(id)}
                  className={`relative flex h-12 w-10 flex-col items-center justify-center gap-0.5 rounded-md transition-colors ${
                    active
                      ? 'bg-sky-50 text-sky-700 font-semibold'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-2 left-0 top-2 w-[2px] rounded-r bg-sky-600"
                    />
                  )}
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span className="text-[10px] leading-none">{shortLabel}</span>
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
              className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              {inspectorOpen ? (
                <PanelRightClose className="h-4 w-4" />
              ) : (
                <PanelRightOpen className="h-4 w-4" />
              )}
            </button>
            {onOpen2DLabs && (
              <button
                type="button"
                onClick={onOpen2DLabs}
                title="切换到 2D 抓包台"
                aria-label="切换到 2D 抓包台"
                className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <FlaskConical className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
