import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  ArrowLeft,
  Binary,
  Cable,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  Layers,
  Maximize2,
  Monitor,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { TcpFlagSet } from '../simulation/packetEngine';
import {
  build3DPacketLifecycle,
  DEVICES_3D,
  getByteProvenanceList,
  getDevicePortWorldPos,
  getStageWorldPos,
  PC_SOFTWARE_MODULES,
  SCENARIOS_3D,
  type Device3DId,
  type Device3DSpec,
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
import {
  buildExpandableDeviceRig,
  buildMatryoshkaPacket,
  createContactShadowTexture,
  createStudioFloorTexture,
  detectSoftwareWebGL,
  toneToHex,
  type ExpandableDeviceRig,
  type MatryoshkaPacketRig,
} from './three/sceneBuilders';
import {
  ByteProvenanceDissectorPanel,
  PcDesktopPanel,
  TopologyBuilderPanel,
  type TerminalEntry,
} from './three/SandboxDockPanels';

interface PacketLifecycle3DProps {
  dualConfig: DualNicConfig;
  clashConfig: ClashConfig;
  onOpen2DLabs?: () => void;
}

type DockTab = 'overview' | 'pc-desktop' | 'topology' | 'device' | 'bytes';

const OVERVIEW_CAM = {
  pos: [0.2, 14.8, 25.0] as [number, number, number],
  target: [0.2, 0.5, 0.3] as [number, number, number],
};

const MEDIUM_COLORS: Record<CableMedium, number> = {
  wifi: 0x06b6d4,
  ethernet: 0x64748b,
  fiber: 0x0284c7,
  submarine: 0x1d4ed8,
};

const PC_HARDWARE_COMPONENTS = [
  { name: 'ATX 多层主板 PCB', spec: 'PCIe 5.0 总线 + VRM 铝制散热片', accent: 'text-slate-700' },
  { name: '多核 CPU + 铜管散热器', spec: '执行内核路由 LPM 与 Clash 加密计算', accent: 'text-sky-700' },
  { name: '双通道 DDR5 内存条', spec: '存放路由表、ARP 缓存与 sk_buff 缓冲区', accent: 'text-cyan-700' },
  { name: 'PCIe 双风扇独立显卡 GPU', spec: '图形渲染与本地 AI 计算加速', accent: 'text-indigo-700' },
  { name: 'M.2 NVMe 固态硬盘', spec: '存放系统内核、Antigravity 与 Clash 配置', accent: 'text-amber-700' },
  { name: 'PCIe 千兆有线 + Wi-Fi 6E 双网卡', spec: '执行 L1/L2 物理调制解调与 MAC 封装', accent: 'text-emerald-700' },
];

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
  const [terminalHistory, setTerminalHistory] = useState<TerminalEntry[]>([
    {
      id: 1,
      command: 'help',
      output: [
        '欢迎进入东京电脑真实网络终端！输入 ping / traceroute / nslookup / curl -I / ipconfig / route print / arp -a，输出与 3D 实时接线、Clash 规则及 CDN 状态 100% 同步。',
      ],
    },
  ]);

  const [stageIndex, setStageIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1);
  const [focusedDeviceId, setFocusedDeviceId] = useState<Device3DId | null>(null);
  const [dockTab, setDockTab] = useState<DockTab>('overview');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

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
    ]
  );

  const clampedStageIndex = Math.min(stageIndex, Math.max(0, plan.stages.length - 1));
  const currentStage = plan.stages[clampedStageIndex] ?? plan.stages[0];

  const byteProvenance = useMemo(
    () => getByteProvenanceList(currentStage, intervention.sourceApp),
    [currentStage, intervention.sourceApp]
  );

  const inspectedDevice = allDevices[focusedDeviceId ?? currentStage.deviceId] ?? DEVICES_3D['pc-host'];

  // Refs synced to animation loop
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const devicesGroupRef = useRef<THREE.Group | null>(null);
  const cablesGroupRef = useRef<THREE.Group | null>(null);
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
  const focusedDeviceRef = useRef<Device3DId | null>(focusedDeviceId);
  focusedDeviceRef.current = focusedDeviceId;
  const hoveredDeviceRef = useRef<Device3DId | null>(null);
  const intervenedRef = useRef(plan.intervened);
  intervenedRef.current = plan.intervened;

  const cameraGoalPosRef = useRef<THREE.Vector3>(new THREE.Vector3(...OVERVIEW_CAM.pos));
  const cameraGoalTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(...OVERVIEW_CAM.target));
  const cameraTransitioningRef = useRef<boolean>(false);
  const packetProgressRef = useRef<number>(0);
  const packetRigRef = useRef<MatryoshkaPacketRig | null>(null);

  // --- Camera Fly Helpers ---
  const flyToOverview = useCallback(() => {
    setFocusedDeviceId(null);
    cameraGoalPosRef.current.set(...OVERVIEW_CAM.pos);
    cameraGoalTargetRef.current.set(...OVERVIEW_CAM.target);
    cameraTransitioningRef.current = true;
  }, []);

  const flyIntoDevice = useCallback(
    (devId: Device3DId) => {
      const spec = allDevicesRef.current[devId];
      if (!spec) return;
      setFocusedDeviceId(devId);
      cameraGoalPosRef.current.set(...spec.focusCamPos);
      cameraGoalTargetRef.current.set(...spec.focusCamTarget);
      cameraTransitioningRef.current = true;
    },
    []
  );

  // --- Scenario / Website / Intervention / Sandbox Handlers ---
  const handleSelectScenario = useCallback((nextId: Scenario3DId) => {
    setScenarioId(nextId);
    setIntervention({ ...SCENARIOS_3D[nextId].defaultIntervention });
    setStageIndex(0);
    packetProgressRef.current = 0;
    setIsPlaying(true);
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
      setIsPlaying(true);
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

      // Live 3D synchronization when running ping / traceroute / curl / nslookup!
      if (result.triggerDns && result.triggerDomain) {
        setScenarioId('dns_query_flow');
        setIntervention({
          ...SCENARIOS_3D.dns_query_flow.defaultIntervention,
          domain: result.triggerDomain,
        });
        setStageIndex(0);
        packetProgressRef.current = 0;
        setIsPlaying(true);
      } else if (result.triggerDomain) {
        const site = findFamousWebsite(result.triggerDomain);
        if (site) {
          handleVisitWebsite(site);
        } else {
          setIntervention((prev) => ({ ...prev, domain: result.triggerDomain! }));
          setStageIndex(0);
          packetProgressRef.current = 0;
          setIsPlaying(true);
        }
      }
    },
    [
      topology,
      sourceDeviceId,
      tunEnabled,
      fakeIpEnabled,
      cdnCacheHit,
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
      setWebglError('当前浏览器环境未启用 WebGL 3D 渲染，请切换到 2D 拓扑抓包台体验。');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftGl ? 1.5 : 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    maxAnisotropyRef.current = maxAnisotropy;

    // Bright Luminous Optical Lab Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf2f6fc);
    scene.fog = new THREE.FogExp2(0xf2f6fc, 0.0038);
    sceneRef.current = scene;

    // Studio Reflection Environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(
      38,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      140
    );
    camera.position.set(...OVERVIEW_CAM.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.target.set(...OVERVIEW_CAM.target);
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.minDistance = 4.5;
    controls.maxDistance = 44;

    const onControlStart = () => {
      cameraTransitioningRef.current = false;
    };
    controls.addEventListener('start', onControlStart);

    // Bright High-Key Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.38);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.65);
    keyLight.position.set(12, 24, 16);
    if (!isSoftGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.left = -20;
      keyLight.shadow.camera.right = 20;
      keyLight.shadow.camera.top = 15;
      keyLight.shadow.camera.bottom = -15;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.72);
    rimLight.position.set(-16, 12, -12);
    scene.add(rimLight);

    // Luminous Alabaster Optical Studio Floor
    const floorTex = createStudioFloorTexture(maxAnisotropy);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(88, 64),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.76,
        metalness: 0.06,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const shadowTex = createContactShadowTexture();
    shadowTexRef.current = shadowTex;

    const devicesGroup = new THREE.Group();
    devicesGroupRef.current = devicesGroup;
    scene.add(devicesGroup);

    const cablesGroup = new THREE.Group();
    cablesGroupRef.current = cablesGroup;
    scene.add(cablesGroup);

    // Build initial device rigs
    deviceRigsRef.current = {};
    expandAmountRef.current = {};
    for (const spec of Object.values(allDevicesRef.current)) {
      const rig = buildExpandableDeviceRig(spec, isSoftGl, maxAnisotropy, shadowTex);
      deviceRigsRef.current[spec.id] = rig;
      expandAmountRef.current[spec.id] = 0;
      devicesGroup.add(rig.group);
    }

    // Build Hero Matryoshka 3D Packet
    const packetRig = buildMatryoshkaPacket();
    packetRigRef.current = packetRig;
    scene.add(packetRig.group);

    // Raycasting for Click-into-Device & Hover Highlights
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const getHitProxyList = (): THREE.Object3D[] => {
      const list: THREE.Object3D[] = Object.values(deviceRigsRef.current).map((r) => r.hitProxy);
      if (packetRigRef.current) list.push(packetRigRef.current.hitProxy);
      return list;
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(getHitProxyList(), false);
      const first = hits[0]?.object;
      if (first?.userData?.deviceId) {
        hoveredDeviceRef.current = first.userData.deviceId as Device3DId;
        renderer.domElement.style.cursor = 'pointer';
      } else if (first?.userData?.isPacket) {
        hoveredDeviceRef.current = null;
        renderer.domElement.style.cursor = 'pointer';
      } else {
        hoveredDeviceRef.current = null;
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(getHitProxyList(), false);
      const first = hits[0]?.object;
      if (first?.userData?.isPacket) {
        setIsPlaying(false);
        setDockCollapsed(false);
        setDockTab('bytes');
      } else if (first?.userData?.deviceId) {
        const devId = first.userData.deviceId as Device3DId;
        flyIntoDevice(devId);
        setDockCollapsed(false);
        setDockTab(allDevicesRef.current[devId]?.category === 'host' ? 'device' : 'device');
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // High-Precision `performance.now()` Animation Loop (no THREE.Clock!)
    let rafId = 0;
    let prevTime = performance.now();
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    const tmpMid = new THREE.Vector3();
    const tmpPos = new THREE.Vector3();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const curPlan = planRef.current;
      const devMap = allDevicesRef.current;
      const curIdx = Math.min(stageIndexRef.current, Math.max(0, curPlan.stages.length - 1));
      const curStage = curPlan.stages[curIdx];
      const nextStage = curPlan.stages[Math.min(curIdx + 1, curPlan.stages.length - 1)];

      // Smoothly expand ONLY focused device OR active host when clicked
      for (const [id, rig] of Object.entries(deviceRigsRef.current)) {
        const targetExpand = focusedDeviceRef.current === id ? 1.0 : 0.0;
        const curr = expandAmountRef.current[id] ?? 0;
        const nextVal = THREE.MathUtils.lerp(curr, targetExpand, Math.min(1, dt * 6.5));
        expandAmountRef.current[id] = Math.abs(nextVal - targetExpand) < 0.003 ? targetExpand : nextVal;

        const isPacketHere = curStage?.deviceId === id;
        rig.updateVisualState(
          expandAmountRef.current[id],
          isPacketHere ? curStage.activeLayer : null,
          isPacketHere,
          focusedDeviceRef.current === id,
          hoveredDeviceRef.current === id,
          isPacketHere ? curStage.activeSoftware : undefined
        );
      }

      // Advance Packet Stage Animation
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
      }

      // Position & Style 3D Matryoshka Packet
      if (curStage && packetRigRef.current) {
        const pRig = packetRigRef.current;
        const expA = expandAmountRef.current[curStage.deviceId] ?? 0;
        const expB = expandAmountRef.current[nextStage.deviceId] ?? 0;
        const posA = getStageWorldPos(curStage, expA, devMap);
        const posB = getStageWorldPos(nextStage, expB, devMap);
        tmpA.set(...posA);
        tmpB.set(...posB);

        // Lift above closed chassis roof when not expanded
        if (expA < 0.15) tmpA.y = (devMap[curStage.deviceId]?.closedHeight ?? 1.5) + 0.52;
        if (expB < 0.15) tmpB.y = (devMap[nextStage.deviceId]?.closedHeight ?? 1.5) + 0.52;

        const t = curIdx < curPlan.stages.length - 1 ? THREE.MathUtils.smoothstep(packetProgressRef.current, 0.12, 0.92) : 0;
        if (curStage.deviceId !== nextStage.deviceId && t > 0) {
          tmpMid.addVectors(tmpA, tmpB).multiplyScalar(0.5);
          tmpMid.y += 1.65;
          const inv = 1 - t;
          tmpPos
            .copy(tmpA)
            .multiplyScalar(inv * inv)
            .addScaledVector(tmpMid, 2 * inv * t)
            .addScaledVector(tmpB, t * t);
        } else {
          tmpPos.lerpVectors(tmpA, tmpB, t);
        }

        const bob = Math.sin(now * 0.004) * 0.08;
        pRig.group.position.set(tmpPos.x, tmpPos.y + 0.24 + bob, tmpPos.z);

        pRig.coreL7.visible = curStage.shells.l7;
        pRig.shellL4.visible = curStage.shells.l4;
        pRig.shellL3.visible = curStage.shells.l3;
        pRig.shellL2.visible = curStage.shells.l2;
        pRig.interceptRing.visible = !isPlayingRef.current || intervenedRef.current || Boolean(curStage.dropped);

        const toneHex = toneToHex(curStage.tone);
        pRig.shellL3Mat.color.setHex(curStage.dropped ? 0xe11d48 : 0x0284c7);
        pRig.shellL3Mat.emissive.setHex(curStage.dropped ? 0xe11d48 : 0x0066ff);
        pRig.coreL7.rotation.y += dt * 1.4;
        pRig.shellL4.rotation.y -= dt * 0.9;
        pRig.shellL2.rotation.y += dt * 0.45;
        pRig.interceptRing.rotation.z += dt * 1.1;

        const hexStr = `#${toneHex.toString(16).padStart(6, '0')}`;
        pRig.updateCallout(curStage.whereNow, curStage.operator, curStage.nextDestination, hexStr);
      }

      // Smooth Camera Flight
      if (cameraTransitioningRef.current) {
        camera.position.lerp(cameraGoalPosRef.current, Math.min(1, dt * 5.2));
        controls.target.lerp(cameraGoalTargetRef.current, Math.min(1, dt * 5.2));
        if (
          camera.position.distanceTo(cameraGoalPosRef.current) < 0.08 &&
          controls.target.distanceTo(cameraGoalTargetRef.current) < 0.08
        ) {
          cameraTransitioningRef.current = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      floorTex.dispose();
      shadowTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [flyIntoDevice]);

  // --- RECONCILE CUSTOM 3D DEVICES DYNAMICALLY ---
  useEffect(() => {
    const devicesGroup = devicesGroupRef.current;
    const shadowTex = shadowTexRef.current;
    if (!devicesGroup || !shadowTex) return;

    const currentIds = new Set(Object.keys(allDevices));
    // Remove deleted custom devices
    for (const existingId of Object.keys(deviceRigsRef.current)) {
      if (!currentIds.has(existingId)) {
        const rig = deviceRigsRef.current[existingId];
        devicesGroup.remove(rig.group);
        disposeObject3D(rig.group);
        delete deviceRigsRef.current[existingId];
        delete expandAmountRef.current[existingId];
      }
    }
    // Mount newly added custom devices
    for (const [id, spec] of Object.entries(allDevices)) {
      if (!deviceRigsRef.current[id]) {
        const rig = buildExpandableDeviceRig(
          spec,
          isSoftGlRef.current,
          maxAnisotropyRef.current,
          shadowTex
        );
        deviceRigsRef.current[id] = rig;
        expandAmountRef.current[id] = 0;
        devicesGroup.add(rig.group);
      }
    }
  }, [allDevices]);

  // --- RECONCILE 3D PHYSICAL CABLES & ACTIVE PATH GLOW ---
  useEffect(() => {
    const cablesGroup = cablesGroupRef.current;
    if (!cablesGroup) return;

    // Clear previous cable meshes cleanly
    while (cablesGroup.children.length > 0) {
      const child = cablesGroup.children[0];
      cablesGroup.remove(child);
      disposeObject3D(child);
    }

    const activePairTone = new Map<string, number>();
    for (const link of plan.activeLinks) {
      const keyA = `${link.from}->${link.to}`;
      const keyB = `${link.to}->${link.from}`;
      const hex = toneToHex(link.tone);
      activePairTone.set(keyA, hex);
      activePairTone.set(keyB, hex);
    }

    for (const cable of topology.cables) {
      if (!allDevices[cable.from] || !allDevices[cable.to]) continue;
      const pA = getDevicePortWorldPos(cable.from, allDevices);
      const pB = getDevicePortWorldPos(cable.to, allDevices);
      const vA = new THREE.Vector3(...pA);
      const vB = new THREE.Vector3(...pB);
      const mid = new THREE.Vector3().addVectors(vA, vB).multiplyScalar(0.5);
      mid.y = cable.medium === 'wifi' ? 1.45 : cable.medium === 'submarine' ? 0.65 : 0.24;

      const curve = new THREE.QuadraticBezierCurve3(vA, mid, vB);
      const activeHex = activePairTone.get(`${cable.from}->${cable.to}`);
      const isActive = activeHex !== undefined;
      const baseColor = activeHex ?? MEDIUM_COLORS[cable.medium];
      const radius = isActive
        ? cable.medium === 'submarine'
          ? 0.08
          : 0.06
        : cable.medium === 'wifi'
          ? 0.025
          : 0.036;

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, radius, 8, false),
        new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: isActive ? 0.95 : 0.14,
          roughness: 0.25,
          metalness: 0.45,
          transparent: cable.medium === 'wifi' && !isActive,
          opacity: cable.medium === 'wifi' && !isActive ? 0.55 : 0.96,
        })
      );
      cablesGroup.add(tube);
    }
  }, [topology.cables, allDevices, plan.activeLinks]);

  const deviceList = useMemo(() => Object.values(allDevices), [allDevices]);

  return (
    <section className="relative overflow-hidden rounded-2xl border border-[#D6E2F0] bg-[#F2F6FC] shadow-sm">
      {/* Top Floating Bright Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6E2F0] bg-white/95 px-3 py-2.5">
        {/* Scenario Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(SCENARIOS_3D) as Scenario3DId[]).map((id) => {
            const meta = SCENARIOS_3D[id];
            const active = scenarioId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectScenario(id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-sky-500 bg-sky-600 text-white shadow-xs'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900'
                }`}
              >
                {meta.shortName}
              </button>
            );
          })}
        </div>

        {/* Playback + View Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                packetProgressRef.current = 0;
                setStageIndex((s) => Math.max(0, s - 1));
              }}
              aria-label="上一步"
              className="rounded-md p-1.5 text-slate-700 hover:bg-white hover:text-sky-700"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? '暂停' : '播放'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                packetProgressRef.current = 0;
                setStageIndex((s) => Math.min(plan.stages.length - 1, s + 1));
              }}
              aria-label="下一步"
              className="rounded-md p-1.5 text-slate-700 hover:bg-white hover:text-sky-700"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSpeed((s) => (s === 1 ? 1.8 : s === 1.8 ? 0.55 : 1))}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            {speed}x
          </button>

          {focusedDeviceId ? (
            <button
              type="button"
              onClick={flyToOverview}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回 3D 全景
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                flyIntoDevice(sourceDeviceId);
                setDockCollapsed(false);
                setDockTab('device');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              展开电脑内部
            </button>
          )}

          {onOpen2DLabs && (
            <button
              type="button"
              onClick={onOpen2DLabs}
              className="hidden rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 sm:inline-flex"
            >
              2D 抓包台
            </button>
          )}
        </div>
      </div>

      {/* Live 3-Part Real-Time Spatial & Operational Telemetry Strip */}
      <div className="grid grid-cols-1 gap-2 border-b border-[#D6E2F0] bg-[#F8FBFF] px-3 py-2 lg:grid-cols-12">
        <div className="flex items-start gap-2 rounded-lg border border-sky-200/80 bg-white px-2.5 py-1.5 lg:col-span-4">
          <span className="mt-0.5 shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
            现在在哪里
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-slate-900">{currentStage.whereNow}</div>
            <div className="truncate text-[10px] text-slate-500">
              步骤 {clampedStageIndex + 1}/{plan.stages.length} · {currentStage.encapsulationAction}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-indigo-200/80 bg-white px-2.5 py-1.5 lg:col-span-4">
          <span className="mt-0.5 shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
            由谁在操作
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-slate-900">{currentStage.operator}</div>
            <div className="truncate font-mono text-[10px] text-slate-500">
              {currentStage.frame.draft.srcIp} → {currentStage.frame.draft.dstIp} · TTL={currentStage.frame.draft.ttl}
            </div>
          </div>
        </div>

        <div
          className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 lg:col-span-4 ${
            currentStage.dropped
              ? 'border-rose-300 bg-rose-50'
              : 'border-emerald-200/80 bg-white'
          }`}
        >
          <span
            className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
              currentStage.dropped
                ? 'bg-rose-200 text-rose-900'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            准备去哪里
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-slate-900">
              {currentStage.nextDestination}
            </div>
            <div className="flex items-center gap-1 text-[10px] text-slate-600">
              {currentStage.dropped ? (
                <AlertTriangle className="h-3 w-3 shrink-0 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
              )}
              <span className="truncate">{currentStage.title}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3D WebGL Luminous Optical Hardware Canvas */}
      <div className="relative h-[430px] w-full sm:h-[490px] lg:h-[530px]">
        {webglError ? (
          <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-700">
            {webglError}
          </div>
        ) : (
          <div ref={mountRef} className="h-full w-full" />
        )}

        {/* Lightweight Top-Left Spatial Hint Badge */}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
          <div className="rounded-lg border border-[#D6E2F0] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm">
            点击任意 3D 设备展开真实 OSI 分层（电脑内含主板/CPU/内存/显卡与 Antigravity/Clash）
          </div>
          {focusedDeviceId && (
            <div className="rounded-lg border border-sky-300 bg-sky-50/95 px-2.5 py-1 text-[11px] font-bold text-sky-800 shadow-sm">
              正在透视：{inspectedDevice.shortLabel} ({inspectedDevice.layerCapabilityBadge})
            </div>
          )}
        </div>
      </div>

      {/* Bottom Luminous Pearl-White Multi-Tab Lab Dock */}
      <div className="border-t border-[#D6E2F0] bg-white">
        {/* Dock Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3 py-2">
          <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="3D 实验室功能切换">
            {(
              [
                { id: 'overview', label: '全景与多跳链路', icon: Layers },
                { id: 'pc-desktop', label: '我的电脑 (网站/Clash/终端)', icon: Monitor },
                { id: 'topology', label: '自定义组网与接线', icon: Cable },
                { id: 'device', label: '设备内部硬件与分层', icon: Cpu },
                { id: 'bytes', label: '字节级剖析 & 改包', icon: Binary },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = dockTab === id && !dockCollapsed;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setDockTab(id);
                    setDockCollapsed(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-600 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                展开控制台
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                收起控制台
              </>
            )}
          </button>
        </div>

        {/* Dock Body */}
        {!dockCollapsed && (
          <div className="p-3">
            {/* TAB 1: PANORAMIC MULTI-HOP STAGE TIMELINE & CLICKABLE DEVICES */}
            {dockTab === 'overview' && (
              <div className="space-y-3">
                {/* Multi-Hop Stage Stepper */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      当前全链路逐跳追踪（点击任意一跳立即定位数据包并剖析字节）
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStageIndex(0);
                        packetProgressRef.current = 0;
                        setIsPlaying(true);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      从头重播
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {plan.stages.map((st, idx) => {
                      const active = idx === clampedStageIndex;
                      const devName = allDevices[st.deviceId]?.shortLabel ?? st.deviceId;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            setStageIndex(idx);
                            packetProgressRef.current = 0;
                          }}
                          className={`rounded-lg border px-2 py-1 text-left text-[11px] transition-colors ${
                            st.dropped
                              ? active
                                ? 'border-rose-500 bg-rose-600 text-white'
                                : 'border-rose-300 bg-rose-50 text-rose-800'
                              : active
                                ? 'border-sky-500 bg-sky-600 text-white shadow-xs'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50'
                          }`}
                        >
                          <div className="font-mono text-[10px] font-bold">
                            #{idx + 1} {devName} · {st.activeLayer}
                          </div>
                          <div className={`max-w-[140px] truncate text-[10px] ${active ? 'text-sky-100' : 'text-slate-500'}`}>
                            {st.encapsulationAction}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* All 13+ 3D Devices Quick-Focus Grid */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      真实 3D 网络设备清单（共 {deviceList.length} 台 · 点击拉近展开内部真实分层）
                    </span>
                    <span className="text-[11px] text-slate-500">
                      纯二层 (AP/交换机/光猫) 不减 TTL · 三层路由器逐跳 TTL-1
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                    {deviceList.map((dev) => {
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
                          className={`rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                            isFocused
                              ? 'border-sky-500 bg-sky-50 ring-1 ring-sky-300'
                              : isHere
                                ? 'border-emerald-400 bg-emerald-50/70'
                                : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-bold text-slate-900">
                              {dev.shortLabel}
                            </span>
                            <span
                              className={`shrink-0 rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                                dev.maxLayer === 'L2'
                                  ? 'bg-cyan-100 text-cyan-800'
                                  : dev.maxLayer === 'L3'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              L1~{dev.maxLayer}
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
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                {/* Left: Device OSI Strict Stack */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{inspectedDevice.name}</h3>
                      <p className="font-mono text-[11px] text-slate-500">{inspectedDevice.ipLabel}</p>
                    </div>
                    <span className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-800">
                      {inspectedDevice.layerCapabilityBadge}
                    </span>
                  </div>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs leading-relaxed text-slate-700">
                    {inspectedDevice.unpackedBoundaryNote}
                  </p>
                  <div className="space-y-1.5">
                    {[...inspectedDevice.supportedLayers].reverse().map((layerSpec) => {
                      const activeHere =
                        currentStage.deviceId === inspectedDevice.id &&
                        currentStage.activeLayer === layerSpec.layer;
                      return (
                        <div
                          key={layerSpec.layer}
                          className={`rounded-lg border px-2.5 py-2 ${
                            activeHere
                              ? 'border-sky-500 bg-sky-50 ring-1 ring-sky-200'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-white"
                                style={{ backgroundColor: layerSpec.accentHex }}
                              >
                                {layerSpec.code}
                              </span>
                              <span className="text-xs font-bold text-slate-900">
                                {layerSpec.title}
                              </span>
                            </div>
                            <span className="font-mono text-[10px] font-semibold text-slate-600">
                              {layerSpec.packetAction}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600">{layerSpec.roleInDevice}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right: PC Physical Motherboard Hardware + Software Stack (for host) OR Live Stage Detail */}
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 lg:col-span-5">
                  {inspectedDevice.category === 'host' ? (
                    <>
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">
                          3D 电脑机箱内部物理硬件（底层 L1 甲板实景建模）
                        </h4>
                        <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {PC_HARDWARE_COMPONENTS.map((hw) => (
                            <div
                              key={hw.name}
                              className="rounded-lg border border-slate-200 bg-white p-2"
                            >
                              <div className={`text-[11px] font-bold ${hw.accent}`}>{hw.name}</div>
                              <div className="mt-0.5 text-[10px] text-slate-600">{hw.spec}</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <h4 className="text-xs font-bold text-slate-900">
                          电脑内部运行软件与虚拟网卡（L7 / L3 3D 模块高亮联动）
                        </h4>
                        <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                          {Object.values(PC_SOFTWARE_MODULES).map((sw) => {
                            const activeSw =
                              currentStage.deviceId === inspectedDevice.id &&
                              currentStage.activeSoftware === sw.id;
                            return (
                              <div
                                key={sw.id}
                                className={`rounded-lg border px-2 py-1.5 ${
                                  activeSw
                                    ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-200'
                                    : 'border-slate-200 bg-white'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-bold text-slate-900">
                                    {sw.label}
                                  </span>
                                  <span className="font-mono text-[9px] font-bold text-slate-500">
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
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-900">
                        当前帧经过此设备的实时状态
                      </h4>
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-700 leading-relaxed">
                        {currentStage.detail}
                      </div>
                      <button
                        type="button"
                        onClick={() => setDockTab('bytes')}
                        className="w-full rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700"
                      >
                        展开当前帧完整字节级 Hex 解剖 →
                      </button>
                    </div>
                  )}
                </div>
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
        )}
      </div>
    </section>
  );
}
