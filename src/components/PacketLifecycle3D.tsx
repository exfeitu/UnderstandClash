import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  ArrowLeft,
  Binary,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  Layers,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {
  byteToHex,
  encodeTcpFlagsByte,
  isValidIpv4,
  type TcpFlagSet,
} from '../simulation/packetEngine';
import {
  build3DPacketLifecycle,
  DEVICES_3D,
  getByteProvenanceList,
  getDeviceLayerWorldPos,
  getDevicePortWorldPos,
  getStageWorldPos,
  PC_SOFTWARE_MODULES,
  SCENARIOS_3D,
  type ByteProvenanceItem,
  type Device3DId,
  type Layer3DId,
  type PacketIntervention,
  type PcSoftwareId,
  type Scenario3DId,
} from '../simulation/packetLifecycle3d';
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

interface PacketLifecycle3DProps {
  dualConfig: DualNicConfig;
  clashConfig: ClashConfig;
  onOpen2DLabs?: () => void;
}

type DockTab = 'overview' | 'device' | 'intervene' | 'bytes';

const OVERVIEW_CAM = {
  pos: [0.2, 12.2, 19.6] as [number, number, number],
  target: [0.2, 0.3, 1.3] as [number, number, number],
};

const ALL_DEVICE_IDS: Device3DId[] = [
  'pc-host',
  'lan-switch',
  'home-router',
  'isp-gateway',
  'dns-server',
  'proxy-server',
  'public-server',
  'lan-nas',
];

const ALL_FIVE_LAYERS_TOP_DOWN: Layer3DId[] = ['L7', 'L4', 'L3', 'L2', 'L1'];

const PHYSICAL_CABLES: Array<[Device3DId, Device3DId, number]> = [
  ['pc-host', 'home-router', 0x3b4d6b],
  ['pc-host', 'lan-switch', 0x165b56],
  ['lan-switch', 'lan-nas', 0x165b56],
  ['home-router', 'isp-gateway', 0x5c3c6b],
  ['home-router', 'dns-server', 0x6b5b26],
  ['isp-gateway', 'proxy-server', 0x4c3078],
  ['isp-gateway', 'public-server', 0x224c75],
  ['proxy-server', 'public-server', 0x7c3aed],
];

const LAYER_META_COLOR: Record<Layer3DId, string> = {
  L7: 'text-emerald-300',
  L4: 'text-violet-300',
  L3: 'text-sky-300',
  L2: 'text-teal-300',
  L1: 'text-amber-300',
};

const LAYER_BORDER_BG: Record<Layer3DId, string> = {
  L7: 'border-emerald-500/45 bg-emerald-500/12',
  L4: 'border-violet-500/45 bg-violet-500/12',
  L3: 'border-sky-500/45 bg-sky-500/12',
  L2: 'border-teal-500/45 bg-teal-500/12',
  L1: 'border-amber-500/45 bg-amber-500/12',
};

const STAMP_TONE_BADGE: Record<ByteProvenanceItem['stampTone'], string> = {
  emerald: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200',
  violet: 'border-violet-500/50 bg-violet-500/15 text-violet-200',
  sky: 'border-sky-500/50 bg-sky-500/15 text-sky-200',
  teal: 'border-teal-500/50 bg-teal-500/15 text-teal-200',
  amber: 'border-amber-500/50 bg-amber-500/15 text-amber-200',
  rose: 'border-rose-500/50 bg-rose-500/15 text-rose-200',
};

const PC_L7_SOFTWARES: PcSoftwareId[] = ['antigravity', 'chrome', 'clash'];
const PC_L3_SOFTWARES: PcSoftwareId[] = ['os-kernel', 'clash-tun'];

// Pre-allocated scratch math helpers (zero per-frame GC inside render loop)
const _pktTarget = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();

function cloneIntervention(src: PacketIntervention): PacketIntervention {
  return { ...src, tcpFlags: { ...src.tcpFlags } };
}

export function PacketLifecycle3D({
  dualConfig,
  clashConfig,
  onOpen2DLabs,
}: PacketLifecycle3DProps) {
  const [scenarioId, setScenarioId] = useState<Scenario3DId>('jp_us_gemini_tun');
  const [intervention, setIntervention] = useState<PacketIntervention>(() =>
    cloneIntervention(SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention)
  );
  const [stageIndex, setStageIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [focusedDeviceId, setFocusedDeviceId] = useState<Device3DId | null>(null);
  const [expandAllDevices, setExpandAllDevices] = useState<boolean>(false);
  const [dockTab, setDockTab] = useState<DockTab>('overview');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);

  const plan = useMemo(
    () => build3DPacketLifecycle(scenarioId, intervention, dualConfig, clashConfig),
    [scenarioId, intervention, dualConfig, clashConfig]
  );

  const safeStageIndex = Math.min(stageIndex, Math.max(0, plan.stages.length - 1));
  const activeStage = plan.stages[safeStageIndex] ?? plan.stages[0];

  const byteProvenance = useMemo(
    () => getByteProvenanceList(activeStage, intervention.sourceApp),
    [activeStage, intervention.sourceApp]
  );

  const selectedProvenance = useMemo<ByteProvenanceItem | null>(() => {
    if (byteProvenance.length === 0) return null;
    if (selectedFieldId) {
      const exact = byteProvenance.find((item) => item.id === selectedFieldId);
      if (exact) return exact;
    }
    return byteProvenance.find((item) => item.changedAtThisHop) ?? byteProvenance[0];
  }, [byteProvenance, selectedFieldId]);

  const byteIndexToProvenance = useMemo(() => {
    const map = new Map<number, ByteProvenanceItem>();
    for (const item of byteProvenance) {
      for (let i = item.byteStart; i < item.byteStart + item.byteLength; i++) {
        map.set(i, item);
      }
    }
    return map;
  }, [byteProvenance]);

  const layerByteSummary = useMemo(() => {
    const hasEth = activeStage.frame.draft.hasEthernet;
    const l2Len = hasEth ? 14 : 0;
    const l3Len = 20;
    const l4Len = activeStage.frame.draft.protocol === 'TCP' ? 20 : 8;
    const l7Len = Math.max(0, activeStage.frame.bytes.length - l2Len - l3Len - l4Len);
    const pickBadge = (layer: ByteProvenanceItem['layer']) =>
      byteProvenance.find((p) => p.layer === layer && p.changedAtThisHop)?.stampBadge ??
      byteProvenance.find((p) => p.layer === layer)?.stampBadge ??
      '';
    return [
      ...(l2Len > 0
        ? [{ layer: 'L2' as const, bytes: l2Len, badge: pickBadge('L2') }]
        : []),
      { layer: 'L3' as const, bytes: l3Len, badge: pickBadge('L3') },
      { layer: 'L4' as const, bytes: l4Len, badge: pickBadge('L4') },
      ...(l7Len > 0
        ? [{ layer: 'L7' as const, bytes: l7Len, badge: pickBadge('L7') }]
        : []),
    ];
  }, [activeStage, byteProvenance]);

  // Reset selected byte field whenever switching lifecycle stages so newly rewritten bytes auto-focus
  useEffect(() => {
    setSelectedFieldId(null);
  }, [activeStage.id, scenarioId]);

  useEffect(() => {
    if (stageIndex >= plan.stages.length) {
      setStageIndex(Math.max(0, plan.stages.length - 1));
    }
  }, [stageIndex, plan.stages.length]);

  // Auto-advance lifecycle stages while playing
  useEffect(() => {
    if (!isPlaying) return;
    if (safeStageIndex >= plan.stages.length - 1) {
      const resetTimer = window.setTimeout(() => {
        if (!activeStage?.dropped) {
          setStageIndex(0);
        } else {
          setIsPlaying(false);
        }
      }, 2400);
      return () => window.clearTimeout(resetTimer);
    }
    const timer = window.setTimeout(() => {
      setStageIndex((idx) => Math.min(idx + 1, plan.stages.length - 1));
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [isPlaying, safeStageIndex, plan.stages.length, activeStage?.dropped]);

  // Mutable ref bridge read by Three.js animation loop without rebuilding WebGL
  const sceneStateRef = useRef({
    plan,
    stageIndex: safeStageIndex,
    isPlaying,
    focusedDeviceId: null as Device3DId | null,
    expandAllDevices: false,
    cameraTransitionActive: false,
    intervened: plan.intervened,
    hoveredDeviceId: null as Device3DId | null,
  });

  useEffect(() => {
    sceneStateRef.current.plan = plan;
    sceneStateRef.current.stageIndex = safeStageIndex;
    sceneStateRef.current.isPlaying = isPlaying;
    sceneStateRef.current.focusedDeviceId = focusedDeviceId;
    sceneStateRef.current.expandAllDevices = expandAllDevices;
    sceneStateRef.current.intervened = plan.intervened;
  }, [plan, safeStageIndex, isPlaying, focusedDeviceId, expandAllDevices]);

  // Click INTO a device: zoom camera smoothly, expand ONLY its real protocol layers, open Device Detail tab
  const handleFocusDevice = useCallback(
    (deviceId: Device3DId) => {
      setFocusedDeviceId(deviceId);
      setDockTab('device');
      setDockCollapsed(false);
      sceneStateRef.current.focusedDeviceId = deviceId;
      sceneStateRef.current.cameraTransitionActive = true;

      // If this device participates in the current packet journey, pause & jump packet into it!
      const matchStageIdx = sceneStateRef.current.plan.stages.findIndex(
        (s) => s.deviceId === deviceId
      );
      if (matchStageIdx >= 0) {
        setIsPlaying(false);
        setStageIndex(matchStageIdx);
      }
    },
    []
  );

  // Return cleanly to Panoramic Overview
  const handleReturnOverview = useCallback(() => {
    setFocusedDeviceId(null);
    setDockTab((prev) => (prev === 'device' ? 'overview' : prev));
    sceneStateRef.current.focusedDeviceId = null;
    sceneStateRef.current.cameraTransitionActive = true;
  }, []);

  // Keyboard shortcuts: Esc (Return to Overview), Space (Play/Pause), H (Collapse Dock), Arrows (Step)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape' && sceneStateRef.current.focusedDeviceId) {
        handleReturnOverview();
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
      } else if (e.key === 'ArrowRight') {
        setIsPlaying(false);
        setStageIndex((idx) => Math.min(idx + 1, plan.stages.length - 1));
      } else if (e.key === 'ArrowLeft') {
        setIsPlaying(false);
        setStageIndex((idx) => Math.max(0, idx - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [plan.stages.length, handleReturnOverview]);

  const handleSelectScenario = useCallback((nextId: Scenario3DId) => {
    setScenarioId(nextId);
    setIntervention(cloneIntervention(SCENARIOS_3D[nextId].defaultIntervention));
    setStageIndex(0);
    setIsPlaying(true);
    setFocusedDeviceId(null);
    setDockTab('overview');
    sceneStateRef.current.focusedDeviceId = null;
    sceneStateRef.current.cameraTransitionActive = true;
  }, []);

  const updateIntervention = useCallback((patch: Partial<PacketIntervention>) => {
    setIntervention((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleTcpFlag = useCallback((key: keyof TcpFlagSet) => {
    setIntervention((prev) => ({
      ...prev,
      tcpFlags: { ...prev.tcpFlags, [key]: !prev.tcpFlags[key] },
    }));
  }, []);

  // Dedicated empty WebGL mount ref
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  // One-time WebGL Scene Mount & Animation Loop
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 480);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b14);
    scene.fog = new THREE.FogExp2(0x070b14, 0.017);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 130);
    camera.position.set(...OVERVIEW_CAM.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Studio PBR Environment on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // 3-Point Warm/Cool Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.92);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.9);
    keyLight.position.set(10, 18, 12);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(-12, 10, -11);
    scene.add(rimLight);

    // Studio Ground Floor
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const floorTex = createStudioFloorTexture(maxAniso);
    const shadowTex = createContactShadowTexture();

    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.82,
        metalness: 0.14,
      })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Build ALL 8 Articulated Expandable 3D Physical Hardware Devices
    const deviceRigs = new Map<Device3DId, ExpandableDeviceRig>();
    const expandAmounts = new Map<Device3DId, number>();
    const clickableMeshes: THREE.Object3D[] = [];

    for (const devId of ALL_DEVICE_IDS) {
      const rig = buildExpandableDeviceRig(DEVICES_3D[devId], isSoftwareGl, maxAniso, shadowTex);
      scene.add(rig.group);
      deviceRigs.set(devId, rig);
      expandAmounts.set(devId, 0);
      clickableMeshes.push(rig.hitProxy);
    }

    // Permanent Physical Desk Network Cables connecting all 8 devices
    const cablesGroup = new THREE.Group();
    for (const [fromId, toId, colorHex] of PHYSICAL_CABLES) {
      const a = new THREE.Vector3(...getDevicePortWorldPos(fromId));
      const b = new THREE.Vector3(...getDevicePortWorldPos(toId));
      const mid = a.clone().lerp(b, 0.5);
      mid.y = 0.14;
      const curve = new THREE.CatmullRomCurve3([a, mid, b]);
      const tubeGeo = new THREE.TubeGeometry(curve, 20, 0.045, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.5,
        metalness: 0.45,
      });
      cablesGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
    }
    scene.add(cablesGroup);

    // Dynamic Glowing Active Packet Trajectory Conduits
    const activePathGroup = new THREE.Group();
    scene.add(activePathGroup);

    // Hero Living Matryoshka 3D Packet
    const packetRig: MatryoshkaPacketRig = buildMatryoshkaPacket();
    const [ix, iy, iz] = getDeviceLayerWorldPos('pc-host', 'L7', 0);
    packetRig.group.position.set(ix, iy + 0.9, iz);
    scene.add(packetRig.group);
    clickableMeshes.push(packetRig.hitProxy);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...OVERVIEW_CAM.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.0;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.update();

    controls.addEventListener('start', () => {
      sceneStateRef.current.cameraTransitionActive = false;
    });

    // Throttled Raycasting on Layer 1 Hit Proxies
    _raycaster.layers.set(1);
    let lastMoveTs = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveTs < 45) return;
      lastMoveTs = now;
      updatePointer(e);
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        renderer.domElement.style.cursor = 'pointer';
        const data = hits[0].object.userData as { deviceId?: Device3DId };
        sceneStateRef.current.hoveredDeviceId = data.deviceId ?? null;
      } else {
        renderer.domElement.style.cursor = 'grab';
        sceneStateRef.current.hoveredDeviceId = null;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;

      updatePointer(e);
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length === 0) return;

      const data = hits[0].object.userData as { isPacket?: boolean; deviceId?: Device3DId };
      if (data.isPacket) {
        setIsPlaying(false);
        setDockCollapsed(false);
        setDockTab('intervene');
        return;
      }
      if (data.deviceId) {
        handleFocusDevice(data.deviceId);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 420);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let sL4 = 0.001;
    let sL3 = 0.001;
    let sL2 = 0.001;
    let lastPathKey = '';

    const rebuildActivePath = () => {
      while (activePathGroup.children.length > 0) {
        const child = activePathGroup.children.pop() as THREE.Mesh;
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }

      const stages = sceneStateRef.current.plan.stages;
      if (stages.length < 2) return;

      for (let i = 0; i < stages.length - 1; i++) {
        const sA = stages[i];
        const sB = stages[i + 1];
        const expA = expandAmounts.get(sA.deviceId) ?? 0;
        const expB = expandAmounts.get(sB.deviceId) ?? 0;

        // If same device and not expanded, skip tiny invisible internal segment
        if (sA.deviceId === sB.deviceId && expA < 0.08) continue;

        const posA =
          sA.deviceId === sB.deviceId
            ? getStageWorldPos(sA, expA)
            : getDevicePortWorldPos(sA.deviceId);
        const posB =
          sA.deviceId === sB.deviceId
            ? getStageWorldPos(sB, expB)
            : getDevicePortWorldPos(sB.deviceId);

        const a = new THREE.Vector3(posA[0], posA[1] + 0.35, posA[2]);
        const b = new THREE.Vector3(posB[0], posB[1] + 0.35, posB[2]);
        const mid = a.clone().lerp(b, 0.5);
        mid.y += sA.deviceId === sB.deviceId ? 0.14 : 0.95;

        const curve = new THREE.CatmullRomCurve3([a, mid, b]);
        const isReached = i < sceneStateRef.current.stageIndex;
        const tubeGeo = new THREE.TubeGeometry(curve, 18, isReached ? 0.065 : 0.036, 8, false);
        const colorHex = toneToHex(sB.tone);
        const tubeMat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: isReached ? 1.25 : 0.32,
          transparent: true,
          opacity: isReached ? 0.92 : 0.38,
          roughness: 0.2,
        });
        activePathGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
      }
    };

    let disposed = false;
    let frameId = 0;
    const startMs = performance.now();
    let prevMs = startMs;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const delta = Math.min((nowMs - prevMs) / 1000, 0.1);
      prevMs = nowMs;
      const elapsed = (nowMs - startMs) / 1000;
      const st = sceneStateRef.current;
      const currentStage = st.plan.stages[st.stageIndex] ?? st.plan.stages[0];

      // 1. Update every physical 3D device's smooth per-device expansion & layer highlights!
      let expandKeyPart = '';
      for (const devId of ALL_DEVICE_IDS) {
        const rig = deviceRigs.get(devId);
        if (!rig) continue;

        const targetExpand = st.expandAllDevices || st.focusedDeviceId === devId ? 1.0 : 0.0;
        const prevExp = expandAmounts.get(devId) ?? 0;
        const nextExp = THREE.MathUtils.damp(prevExp, targetExpand, 6.2, delta);
        expandAmounts.set(devId, nextExp);

        const isPacketHere = currentStage?.deviceId === devId;
        const isFocused = st.focusedDeviceId === devId;
        const isHovered = st.hoveredDeviceId === devId;

        rig.updateVisualState(
          nextExp,
          isPacketHere ? currentStage.activeLayer : null,
          isPacketHere,
          isFocused,
          isHovered,
          isPacketHere ? currentStage.activeSoftware : undefined
        );
        expandKeyPart += Math.round(nextExp * 10);
      }

      // 2. Rebuild Glowing Active Path Conduits cleanly when stage/scenario/expansion shifts
      const pathKey = `${st.plan.scenario.id}-${st.plan.stages.map((s) => `${s.id}:${s.activeSoftware ?? ''}`).join(',')}-${st.stageIndex}-${expandKeyPart}`;
      if (pathKey !== lastPathKey) {
        lastPathKey = pathKey;
        rebuildActivePath();
      }

      // 3. Smoothly glide the Living 3D Matryoshka Packet to the exact (deviceId, activeLayer, activeSoftware) coordinate!
      if (currentStage) {
        const devExp = expandAmounts.get(currentStage.deviceId) ?? 0;
        const devSpec = DEVICES_3D[currentStage.deviceId];
        if (devExp > 0.12) {
          // Device is expanded: float directly over its active protocol slab / PC software module!
          const [lx, ly, lz] = getStageWorldPos(currentStage, devExp);
          _pktTarget.set(lx, ly + 0.54 + Math.sin(elapsed * 2.5) * 0.05, lz);
        } else {
          // Device is closed in overview: hover crisply above the device's physical roof!
          _pktTarget.set(
            devSpec.x,
            devSpec.closedHeight + 0.72 + Math.sin(elapsed * 2.4) * 0.08,
            devSpec.z
          );
        }

        packetRig.group.position.x = THREE.MathUtils.damp(
          packetRig.group.position.x,
          _pktTarget.x,
          5.8,
          delta
        );
        packetRig.group.position.y = THREE.MathUtils.damp(
          packetRig.group.position.y,
          _pktTarget.y,
          5.8,
          delta
        );
        packetRig.group.position.z = THREE.MathUtils.damp(
          packetRig.group.position.z,
          _pktTarget.z,
          5.8,
          delta
        );

        packetRig.coreL7.rotation.y = elapsed * 1.4;
        packetRig.shellL4.rotation.y = -elapsed * 0.85;
        packetRig.shellL3.rotation.y = elapsed * 0.45;
        packetRig.shellL2.rotation.y = -elapsed * 0.35;

        sL4 = THREE.MathUtils.damp(sL4, currentStage.shells.l4 ? 1.0 : 0.001, 8.0, delta);
        sL3 = THREE.MathUtils.damp(sL3, currentStage.shells.l3 ? 1.0 : 0.001, 8.0, delta);
        sL2 = THREE.MathUtils.damp(sL2, currentStage.shells.l2 ? 1.0 : 0.001, 8.0, delta);

        packetRig.shellL4.visible = sL4 > 0.04;
        packetRig.shellL4.scale.setScalar(sL4);
        packetRig.shellL3.visible = sL3 > 0.04;
        packetRig.shellL3.scale.setScalar(sL3);
        packetRig.shellL2.visible = sL2 > 0.04;
        packetRig.shellL2.scale.setScalar(sL2);

        const isError = Boolean(currentStage.dropped || !currentStage.frame.ipv4ChecksumValid);
        packetRig.shellL3Mat.color.setHex(isError ? 0xf43f5e : 0x38bdf8);
        packetRig.shellL3Mat.emissive.setHex(isError ? 0xe11d48 : 0x0284c7);

        packetRig.interceptRing.visible = !st.isPlaying || st.intervened;
        packetRig.interceptRing.rotation.z = elapsed * 1.1;

        packetRig.calloutSprite.visible = !st.focusedDeviceId;
        const calloutHex = `#${toneToHex(currentStage.tone).toString(16).padStart(6, '0')}`;
        packetRig.updateCallout(
          currentStage.whereNow,
          currentStage.operator,
          currentStage.nextDestination,
          calloutHex
        );
      }

      // 4. Smooth Camera Fly-In to Clicked Device OR Back to Panoramic Overview
      if (st.cameraTransitionActive) {
        if (st.focusedDeviceId) {
          const spec = DEVICES_3D[st.focusedDeviceId];
          _camGoal.set(...spec.focusCamPos);
          _lookGoal.set(...spec.focusCamTarget);
        } else {
          _camGoal.set(...OVERVIEW_CAM.pos);
          _lookGoal.set(...OVERVIEW_CAM.target);
        }

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 5.4, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 5.4, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 5.4, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _lookGoal.x, 5.4, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _lookGoal.y, 5.4, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _lookGoal.z, 5.4, delta);

        if (
          camera.position.distanceTo(_camGoal) < 0.08 &&
          controls.target.distanceTo(_lookGoal) < 0.08
        ) {
          st.cameraTransitionActive = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      floorTex.dispose();
      shadowTex.dispose();
      envTex.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [handleFocusDevice]);

  const tcpFlagsByte = encodeTcpFlagsByte(intervention.tcpFlags);
  const activeDeviceSpec = DEVICES_3D[focusedDeviceId ?? activeStage.deviceId];
  const focusedSpec = focusedDeviceId ? DEVICES_3D[focusedDeviceId] : null;
  const supportedLayerSet = useMemo(
    () => new Set(activeDeviceSpec.supportedLayers.map((l) => l.layer)),
    [activeDeviceSpec]
  );

  return (
    <div className="relative h-[calc(100vh-84px)] min-h-[640px] w-full overflow-hidden rounded-xl border border-slate-800/90 bg-[#070B14]">
      {/* Dedicated Empty WebGL Canvas Mount (Zero React children inside!) */}
      <div ref={canvasMountRef} className="h-full w-full" />

      {/* Minimal Top-Left Live HUD — Always shows Where / Operator / Next Destination */}
      <div className="pointer-events-auto absolute top-3 left-3 z-10 max-w-[min(420px,calc(100vw-24px))] rounded-lg border border-slate-800 bg-[#090E1A]/95 px-3 py-2 shadow-lg">
        {focusedSpec ? (
          <>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono font-semibold text-sky-300">
                已点入设备内部 · {focusedSpec.layerCapabilityBadge}
              </span>
              <button
                type="button"
                onClick={handleReturnOverview}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#131C2F] px-2 py-0.5 text-[11px] text-slate-200 hover:border-sky-400 hover:text-sky-200"
              >
                <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                返回全景
              </button>
            </div>
            <h2 className="mt-1 text-sm font-semibold text-slate-100">{focusedSpec.name}</h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
              {focusedSpec.unpackedBoundaryNote}
            </p>
            <div className="mt-1.5 space-y-0.5 border-t border-slate-800/80 pt-1.5 text-[11px]">
              <div className="flex gap-1.5">
                <span className="shrink-0 font-semibold text-sky-300">数据所在：</span>
                <span className="text-slate-100">{activeStage.whereNow}</span>
              </div>
              <div className="flex gap-1.5">
                <span className="shrink-0 font-semibold text-violet-300">操作主体：</span>
                <span className="text-slate-200">{activeStage.operator}</span>
              </div>
              <div className="flex gap-1.5">
                <span className="shrink-0 font-semibold text-emerald-300">准备去往：</span>
                <span className="text-slate-200">{activeStage.nextDestination}</span>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
              <span className={`font-mono font-semibold ${LAYER_META_COLOR[activeStage.activeLayer]}`}>
                {activeStage.phaseLabel}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono text-slate-300 tabular-nums">
                步骤 {safeStageIndex + 1} / {plan.stages.length}
              </span>
              {plan.intervened && (
                <>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="font-semibold text-amber-300">已手动改包</span>
                </>
              )}
            </div>

            <h2 className="mt-1 text-sm font-semibold text-slate-100">{activeStage.title}</h2>

            {/* Simultaneous 3-part spatial & operational telemetry */}
            <div className="mt-1.5 space-y-0.5 rounded-md border border-slate-800/90 bg-[#0D1322] px-2.5 py-1.5 text-[11px]">
              <div className="flex gap-1.5">
                <span className="shrink-0 font-semibold text-sky-300">数据所在：</span>
                <span className="text-slate-100">{activeStage.whereNow}</span>
              </div>
              <div className="flex gap-1.5">
                <span className="shrink-0 font-semibold text-violet-300">操作主体：</span>
                <span className="text-slate-200">{activeStage.operator}</span>
              </div>
              <div className="flex gap-1.5">
                <span className="shrink-0 font-semibold text-emerald-300">准备去往：</span>
                <span className="text-slate-200">{activeStage.nextDestination}</span>
              </div>
            </div>

            {/* Russian-Doll Layer Encapsulation Strip */}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-800/80 pt-1.5 font-mono text-[11px] tabular-nums">
              <span
                className={
                  activeStage.shells.l2 ? 'font-semibold text-teal-300' : 'text-slate-600 line-through'
                }
              >
                L2 Eth
              </span>
              <span className="text-slate-600">|</span>
              <span
                className={
                  activeStage.shells.l3 ? 'font-semibold text-sky-300' : 'text-slate-600 line-through'
                }
              >
                L3 IPv4 ({activeStage.frame.draft.srcIp}→{activeStage.frame.draft.dstIp} · TTL={activeStage.frame.draft.ttl})
              </span>
              <span className="text-slate-600">|</span>
              <span
                className={
                  activeStage.shells.l4 ? 'font-semibold text-violet-300' : 'text-slate-600 line-through'
                }
              >
                L4 {activeStage.frame.draft.protocol}
              </span>
              <span className="text-slate-600">|</span>
              <span className="font-semibold text-emerald-300">L7</span>
            </div>
          </>
        )}
      </div>

      {/* Top-Right Compact Action Strip */}
      <div className="pointer-events-auto absolute top-3 right-3 z-10 hidden items-center gap-1.5 sm:flex">
        {focusedDeviceId && (
          <button
            type="button"
            onClick={handleReturnOverview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/60 bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-500/30"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            返回 8 设备全景 (Esc)
          </button>
        )}
        <button
          type="button"
          onClick={() => setExpandAllDevices((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
            expandAllDevices
              ? 'border-teal-400/60 bg-teal-500/20 text-teal-100'
              : 'border-slate-700 bg-[#090E1A]/95 text-slate-200 hover:bg-slate-800'
          }`}
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          {expandAllDevices ? '收起全部设备外壳' : '全部展开对比层级'}
        </button>
        <button
          type="button"
          onClick={() => {
            setIsPlaying(false);
            setDockCollapsed(false);
            setDockTab('intervene');
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-[#1B150B]/95 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
        >
          <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
          随时介入改包
        </button>
        {onOpen2DLabs && (
          <button
            type="button"
            onClick={onOpen2DLabs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090E1A]/95 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
          >
            <Binary className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            2D 拓扑抓包
          </button>
        )}
      </div>

      {/* Unified Collapsible Bottom Control Dock (Zero Center Occlusion!) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center px-2.5">
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="pointer-events-auto mb-1 inline-flex items-center gap-1.5 rounded-t-lg border border-slate-700/90 bg-[#0B111E]/95 px-3.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:text-sky-200"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              展开设备点选、分层细节与改包控制台 (H)
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              收起控制台 · 专注 3D 设备场景 (H)
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-[990px] rounded-xl border border-slate-700/90 bg-[#090E1A]/95 shadow-2xl">
            {/* Dock Navigation Tabs + Global Play/Step Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
              <div role="tablist" aria-label="3D 控制台切换" className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={dockTab === 'overview'}
                  onClick={() => setDockTab('overview')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    dockTab === 'overview'
                      ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  设备全景与全流程
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dockTab === 'device'}
                  onClick={() => setDockTab('device')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    dockTab === 'device'
                      ? 'bg-teal-500/20 text-teal-200 ring-1 ring-inset ring-teal-400/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                  设备内部细节 ({activeDeviceSpec.shortLabel})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dockTab === 'intervene'}
                  onClick={() => setDockTab('intervene')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    dockTab === 'intervene'
                      ? 'bg-amber-500/20 text-amber-200 ring-1 ring-inset ring-amber-400/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                  随时介入修改数据包
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dockTab === 'bytes'}
                  onClick={() => setDockTab('bytes')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    dockTab === 'bytes'
                      ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-inset ring-emerald-400/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Binary className="h-3.5 w-3.5" aria-hidden="true" />
                  字节级归属与作用剖析
                </button>
              </div>

              {/* Universal Playback Controls */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="上一阶段"
                  disabled={safeStageIndex <= 0}
                  onClick={() => {
                    setIsPlaying(false);
                    setStageIndex((i) => Math.max(0, i - 1));
                  }}
                  className="inline-flex h-7 items-center gap-0.5 rounded border border-slate-700 bg-[#131C2F] px-2 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  上一步
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isPlaying && safeStageIndex >= plan.stages.length - 1) {
                      setStageIndex(0);
                    }
                    setIsPlaying((p) => !p);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded border border-sky-500/45 bg-sky-500/20 px-2.5 text-xs font-medium text-sky-100 hover:bg-sky-500/30"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      暂停拦截
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      继续流动
                    </>
                  )}
                </button>
                <button
                  type="button"
                  aria-label="下一阶段"
                  disabled={safeStageIndex >= plan.stages.length - 1}
                  onClick={() => {
                    setIsPlaying(false);
                    setStageIndex((i) => Math.min(plan.stages.length - 1, i + 1));
                  }}
                  className="inline-flex h-7 items-center gap-0.5 rounded border border-slate-700 bg-[#131C2F] px-2 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                >
                  下一步
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="重播全过程"
                  onClick={() => {
                    setStageIndex(0);
                    setIsPlaying(true);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded border border-slate-700 bg-[#131C2F] px-2 text-xs text-slate-300 hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  重播
                </button>
              </div>
            </div>

            {/* TAB 1: OVERVIEW — 5 SCENARIOS, STAGE RAIL & CLICK-INTO-DEVICE BAR */}
            {dockTab === 'overview' && (
              <div className="space-y-2.5 px-3.5 py-2.5">
                {/* Clickable Lifecycle Stage Rail */}
                <div className="flex items-center gap-1 overflow-x-auto pb-1">
                  {plan.stages.map((st, idx) => {
                    const active = idx === safeStageIndex;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setStageIndex(idx);
                        }}
                        className={`shrink-0 rounded-md border px-2.5 py-1 text-left text-[11px] transition-colors ${
                          active
                            ? st.dropped
                              ? 'border-rose-400 bg-rose-500/25 text-rose-100'
                              : 'border-sky-400 bg-sky-500/20 text-sky-100'
                            : idx < safeStageIndex
                              ? 'border-slate-700 bg-[#111A2D] text-slate-200 hover:border-slate-500'
                              : 'border-slate-800 bg-[#0D1322] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        <span className={`mr-1 font-mono font-semibold ${LAYER_META_COLOR[st.activeLayer]}`}>
                          {idx + 1}.{st.activeLayer}
                        </span>
                        <span>{DEVICES_3D[st.deviceId].shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Click INTO any of the 8 3D Devices (Shows exact layer count per device!) */}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-slate-300">
                      点击任意设备“点进去”展开它真实支持的网络层（交换机仅 2 层 · 路由器/运营商仅 3 层 · 电脑/服务器 5 层）
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandAllDevices((v) => !v)}
                        className="rounded border border-slate-700 bg-[#131C2F] px-2 py-0.5 text-[11px] text-teal-300 hover:border-teal-400"
                      >
                        {expandAllDevices ? '收起全部展开' : '全部展开对比'}
                      </button>
                      {focusedDeviceId && (
                        <button
                          type="button"
                          onClick={handleReturnOverview}
                          className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-200"
                        >
                          返回全景
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-8">
                    {ALL_DEVICE_IDS.map((devId) => {
                      const dev = DEVICES_3D[devId];
                      const isSelected = focusedDeviceId === devId;
                      const isCurrentHop = activeStage.deviceId === devId;
                      const layerCount = dev.supportedLayers.length;
                      return (
                        <button
                          key={devId}
                          type="button"
                          onClick={() => handleFocusDevice(devId)}
                          className={`rounded-md border px-2 py-1.5 text-left transition-colors ${
                            isSelected
                              ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                              : isCurrentHop
                                ? 'border-teal-400/60 bg-teal-500/12 text-slate-100 hover:border-teal-300'
                                : 'border-slate-800 bg-[#0E1525] text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="truncate text-[11px] font-semibold">{dev.shortLabel}</div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {layerCount === 2
                              ? '仅 L1~L2'
                              : layerCount === 3
                                ? '仅 L1~L3'
                                : 'L1~L7 五层'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5 Network Flow Scenarios */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2">
                  <span className="text-[11px] font-medium text-slate-400">切换流量场景：</span>
                  {(Object.keys(SCENARIOS_3D) as Scenario3DId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectScenario(id)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        scenarioId === id
                          ? 'border-sky-400/60 bg-sky-500/18 text-sky-100'
                          : 'border-slate-800 bg-[#0E1525] text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {SCENARIOS_3D[id].shortName}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 2: CLICKED-INTO DEVICE INTERNAL LAYER BREAKDOWN + LIVE DATA WHERE/WHO/NEXT */}
            {dockTab === 'device' && (
              <div className="space-y-2 px-3.5 py-2.5">
                {/* Live 3-Column Real-Time Packet Location / Operator / Next Destination Strip right inside Layer View! */}
                <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/8 px-3 py-2 text-[11px] sm:grid-cols-3">
                  <div>
                    <div className="font-mono text-[10px] font-semibold text-sky-300">
                      数据此刻在哪里
                    </div>
                    <div className="mt-0.5 font-medium text-slate-100">{activeStage.whereNow}</div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] font-semibold text-violet-300">
                      当前由谁在操作
                    </div>
                    <div className="mt-0.5 font-medium text-slate-100">{activeStage.operator}</div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] font-semibold text-emerald-300">
                      准备去往哪里
                    </div>
                    <div className="mt-0.5 font-medium text-slate-100">
                      {activeStage.nextDestination}
                    </div>
                  </div>
                </div>

                {/* Device Header + Capability Comparison + Exit Button */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0D1322] px-3 py-1.5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <h3 className="text-xs font-semibold text-slate-100">{activeDeviceSpec.name}</h3>
                    <span className="font-mono text-[11px] font-semibold text-amber-300">
                      {activeDeviceSpec.layerCapabilityBadge}
                    </span>
                    <div className="flex items-center gap-1 font-mono">
                      {ALL_FIVE_LAYERS_TOP_DOWN.map((layerId) => {
                        const hasLayer = supportedLayerSet.has(layerId);
                        return (
                          <span
                            key={layerId}
                            className={`rounded border px-1.5 py-0.5 text-[10px] ${
                              hasLayer
                                ? `${LAYER_BORDER_BG[layerId]} ${LAYER_META_COLOR[layerId]} font-semibold`
                                : 'border-slate-800 bg-slate-900/80 text-slate-600 line-through'
                            }`}
                          >
                            {hasLayer ? layerId : `无${layerId}`}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!focusedDeviceId ? (
                      <button
                        type="button"
                        onClick={() => handleFocusDevice(activeDeviceSpec.id)}
                        className="rounded border border-teal-500/50 bg-teal-500/18 px-2.5 py-1 text-[11px] font-medium text-teal-100 hover:bg-teal-500/28"
                      >
                        镜头拉近并展开此设备
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleReturnOverview}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#131C2F] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-sky-400"
                      >
                        <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                        退出设备 · 返回全景 (Esc)
                      </button>
                    )}
                  </div>
                </div>

                {/* Strictly ONLY this device's physically supported layers (ordered top-to-bottom) */}
                <div
                  className={`grid grid-cols-1 gap-2 ${
                    activeDeviceSpec.supportedLayers.length === 2
                      ? 'sm:grid-cols-2'
                      : activeDeviceSpec.supportedLayers.length === 3
                        ? 'sm:grid-cols-3'
                        : 'sm:grid-cols-5'
                  }`}
                >
                  {[...activeDeviceSpec.supportedLayers].reverse().map((layerSpec) => {
                    const isActiveNow =
                      activeStage.deviceId === activeDeviceSpec.id &&
                      activeStage.activeLayer === layerSpec.layer;
                    return (
                      <div
                        key={layerSpec.layer}
                        className={`rounded-lg border p-2 transition-colors ${
                          isActiveNow
                            ? `${LAYER_BORDER_BG[layerSpec.layer]} ring-1 ring-sky-300/75`
                            : 'border-slate-800 bg-[#0D1322]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`font-mono text-xs font-bold ${LAYER_META_COLOR[layerSpec.layer]}`}>
                            {layerSpec.code}
                          </span>
                          {isActiveNow ? (
                            <span className="rounded bg-sky-500/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                              数据正停留此层
                            </span>
                          ) : (
                            <span className="truncate font-mono text-[10px] text-slate-400">
                              {layerSpec.packetAction}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-100">
                          {layerSpec.title}
                        </div>

                        {/* Inside PC: visibly surface Antigravity / Chrome / Clash (L7) and OS / Clash TUN (L3) */}
                        {activeDeviceSpec.id === 'pc-host' && layerSpec.layer === 'L7' && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {PC_L7_SOFTWARES.map((swId) => {
                              const sw = PC_SOFTWARE_MODULES[swId];
                              const isRunningPacket =
                                isActiveNow && activeStage.activeSoftware === swId;
                              const isSwitchableApp = swId === 'antigravity' || swId === 'chrome';
                              const isChosenApp = intervention.sourceApp === swId;
                              return (
                                <button
                                  key={swId}
                                  type="button"
                                  onClick={() => {
                                    if (isSwitchableApp) {
                                      updateIntervention({ sourceApp: swId });
                                    }
                                  }}
                                  title={
                                    isSwitchableApp
                                      ? `点击切换为由 ${sw.label} 发起请求`
                                      : 'Clash 代理核心软件'
                                  }
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                                    isRunningPacket
                                      ? 'border-emerald-300 bg-emerald-500/30 font-semibold text-white'
                                      : isChosenApp
                                        ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200'
                                        : 'border-slate-700 bg-[#0B101D] text-slate-300 hover:border-slate-500'
                                  }`}
                                >
                                  {sw.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {activeDeviceSpec.id === 'pc-host' && layerSpec.layer === 'L3' && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {PC_L3_SOFTWARES.map((swId) => {
                              const sw = PC_SOFTWARE_MODULES[swId];
                              const isRunningPacket =
                                isActiveNow && activeStage.activeSoftware === swId;
                              return (
                                <span
                                  key={swId}
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                                    isRunningPacket
                                      ? 'border-violet-300 bg-violet-500/30 font-semibold text-white'
                                      : 'border-slate-700 bg-[#0B101D] text-slate-300'
                                  }`}
                                >
                                  {sw.label}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {isActiveNow ? (
                          <div className="mt-1 space-y-0.5 border-t border-slate-700/70 pt-1 text-[10px] leading-snug">
                            <div className="text-violet-200">
                              <strong className="text-violet-300">操作：</strong>
                              {activeStage.operator}
                            </div>
                            <div className="text-emerald-200">
                              <strong className="text-emerald-300">去向：</strong>
                              {activeStage.nextDestination}
                            </div>
                          </div>
                        ) : (
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                            {layerSpec.roleInDevice}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Compact Proportional Byte Provenance Strip right inside Device Detail */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B101D] px-3 py-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] font-semibold text-slate-400">
                      当前帧 {activeStage.frame.bytes.length}B 归属构成：
                    </span>
                    {layerByteSummary.map((seg) => (
                      <span
                        key={seg.layer}
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] ${LAYER_BORDER_BG[seg.layer]}`}
                      >
                        <strong className={LAYER_META_COLOR[seg.layer]}>
                          {seg.layer} {seg.bytes}B
                        </strong>
                        <span className="text-slate-200">{seg.badge}</span>
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDockTab('bytes')}
                    className="shrink-0 rounded border border-emerald-500/50 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                  >
                    展开字节级归属与作用剖析 →
                  </button>
                </div>
              </div>
            )}

            {/* TAB 3: LIVE MID-FLIGHT PACKET INTERVENTION */}
            {dockTab === 'intervene' && (
              <div className="space-y-2.5 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0D1322] px-3 py-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    {activeStage.dropped ? (
                      <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                    ) : plan.verdict.severity === 'warn' ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                    ) : plan.verdict.severity === 'proxy' ? (
                      <ShieldCheck className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                    )}
                    <span
                      className={
                        activeStage.dropped ? 'font-semibold text-rose-300' : 'font-medium text-slate-100'
                      }
                    >
                      {activeStage.dropped ? activeStage.dropReason : plan.verdict.headline}
                    </span>
                  </div>

                  {/* 1-Click Live Mid-Flight Experiments */}
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateIntervention({ ttl: 1, corruptChecksum: false })}
                      className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-200 hover:bg-rose-500/25"
                    >
                      TTL=1 (路由器丢包)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateIntervention({
                          ttl: 2,
                          dstIp: '110.242.68.66',
                          domain: 'baidu.com',
                          corruptChecksum: false,
                        })
                      }
                      className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-200 hover:bg-amber-500/25"
                    >
                      TTL=2 (运营商丢包)
                    </button>
                    <button
                      type="button"
                      onClick={() => updateIntervention({ corruptChecksum: !intervention.corruptChecksum })}
                      className={`rounded border px-2 py-0.5 text-[11px] ${
                        intervention.corruptChecksum
                          ? 'border-rose-400 bg-rose-500/30 text-rose-100'
                          : 'border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                      }`}
                    >
                      {intervention.corruptChecksum ? '恢复校验和' : '破坏校验和'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateIntervention({
                          dstIp: '192.168.50.10',
                          dstPort: 445,
                          protocol: 'TCP',
                          domain: 'nas.home.lan',
                          ttl: 64,
                          corruptChecksum: false,
                        })
                      }
                      className="rounded border border-teal-500/40 bg-teal-500/15 px-2 py-0.5 text-[11px] text-teal-200 hover:bg-teal-500/25"
                    >
                      转内网 NAS (走交换机)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateIntervention({
                          dstIp: '223.5.5.5',
                          dstPort: 53,
                          protocol: 'UDP',
                          domain: 'bilibili.com',
                          ttl: 64,
                          corruptChecksum: false,
                        })
                      }
                      className="rounded border border-yellow-500/40 bg-yellow-500/15 px-2 py-0.5 text-[11px] text-yellow-200 hover:bg-yellow-500/25"
                    >
                      转 DNS 服务器
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIntervention(cloneIntervention(SCENARIOS_3D[scenarioId].defaultIntervention));
                        setStageIndex(0);
                      }}
                      className="rounded border border-slate-700 bg-[#131C2F] px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
                    >
                      重置默认
                    </button>
                  </div>
                </div>

                {/* Live Protocol Header Editors */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="pkt3d-dst-ip"
                      className="flex items-center justify-between text-[11px] text-sky-300"
                    >
                      <span>L3 目的 IPv4 地址</span>
                      {!isValidIpv4(intervention.dstIp) && (
                        <span className="text-rose-400">格式无效</span>
                      )}
                    </label>
                    <input
                      id="pkt3d-dst-ip"
                      type="text"
                      value={intervention.dstIp}
                      onChange={(e) => updateIntervention({ dstIp: e.target.value.trim() })}
                      className="w-full rounded border border-slate-700 bg-[#0D1322] px-2.5 py-1 font-mono text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="pkt3d-ttl" className="text-sky-300">
                        L3 生存时间 (TTL)
                      </label>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          intervention.ttl <= 2 ? 'text-rose-400' : 'text-sky-300'
                        }`}
                      >
                        {intervention.ttl}
                      </span>
                    </div>
                    <input
                      id="pkt3d-ttl"
                      type="range"
                      min={0}
                      max={64}
                      value={intervention.ttl}
                      onChange={(e) => updateIntervention({ ttl: Number(e.target.value) })}
                      className="h-1.5 w-full cursor-pointer accent-sky-400"
                    />
                    <div className="flex justify-between font-mono text-[10px] text-slate-500">
                      <span>0:本机丢</span>
                      <span>1:路由丢</span>
                      <span>2:ISP丢</span>
                      <span>64:正常</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="pkt3d-domain" className="text-[11px] text-emerald-300">
                      L7 域名 / TLS SNI / DNS QNAME
                    </label>
                    <input
                      id="pkt3d-domain"
                      type="text"
                      value={intervention.domain}
                      onChange={(e) => updateIntervention({ domain: e.target.value.trim() })}
                      className="w-full rounded border border-slate-700 bg-[#0D1322] px-2.5 py-1 font-mono text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="text-[11px] text-teal-300">L2 以太网外壳 / 虚拟 TUN 裸包</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['auto', '自动'],
                          ['force_eth', '强制L2'],
                          ['force_raw_tun', '剥离L2'],
                        ] as const
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => updateIntervention({ hasEthernetOverride: mode })}
                          className={`rounded border px-1.5 py-1 text-[11px] transition-colors ${
                            intervention.hasEthernetOverride === mode
                              ? 'border-teal-400 bg-teal-500/20 text-teal-100'
                              : 'border-slate-700 bg-[#0D1322] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* PC Source App + L4 TCP Flags + Anti-Loop Socket Binding */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-emerald-300">PC 发起软件:</span>
                      {(
                        [
                          ['antigravity', 'Antigravity'],
                          ['chrome', 'Chrome'],
                        ] as const
                      ).map(([appId, label]) => (
                        <button
                          key={appId}
                          type="button"
                          onClick={() => updateIntervention({ sourceApp: appId })}
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                            intervention.sourceApp === appId
                              ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                              : 'border-slate-800 bg-[#0D1322] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <span className="text-slate-700" aria-hidden="true">|</span>

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-mono text-[11px] text-violet-300">
                        L4 {intervention.protocol} (0x{byteToHex(tcpFlagsByte)}):
                      </span>
                      {(['syn', 'ack', 'psh', 'fin', 'rst'] as const).map((flag) => (
                        <button
                          key={flag}
                          type="button"
                          disabled={intervention.protocol !== 'TCP'}
                          onClick={() => toggleTcpFlag(flag)}
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] uppercase transition-colors disabled:opacity-40 ${
                            intervention.tcpFlags[flag]
                              ? flag === 'rst'
                                ? 'border-rose-400 bg-rose-500/25 text-rose-100'
                                : 'border-violet-400 bg-violet-500/25 text-violet-100'
                              : 'border-slate-800 bg-[#0D1322] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {flag}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      checked={intervention.socketBoundToPhysNic}
                      onChange={(e) =>
                        updateIntervention({ socketBoundToPhysNic: e.target.checked })
                      }
                      className="h-3.5 w-3.5 rounded border-slate-600 accent-amber-400"
                    />
                    防环路绑定物理网卡（跳过 Clash TUN）
                  </label>
                </div>
              </div>
            )}

            {/* TAB 4: INTERACTIVE BYTE-LEVEL PROVENANCE & PURPOSE DISSECTOR */}
            {dockTab === 'bytes' && (
              <div className="grid grid-cols-1 gap-3 px-3.5 py-2.5 md:grid-cols-12">
                {/* Left: Clickable Byte-Range Field List with Exact Stamp Owner Badges */}
                <div className="max-h-[212px] space-y-1 overflow-y-auto pr-1 md:col-span-6">
                  {byteProvenance.map((item) => {
                    const isSelected = selectedProvenance?.id === item.id;
                    const byteEnd = item.byteStart + item.byteLength - 1;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedFieldId(item.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded border px-2 py-1 text-left text-[11px] transition-colors ${
                          isSelected
                            ? 'border-amber-400/85 bg-amber-500/14 text-white'
                            : item.changedAtThisHop
                              ? 'border-sky-500/45 bg-[#101A2E] text-slate-100 hover:border-sky-400'
                              : 'border-slate-800/90 bg-[#0D1322] text-slate-200 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className={`shrink-0 font-mono text-[10px] font-bold ${LAYER_META_COLOR[item.layer]}`}>
                            {item.layer}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                            B{item.byteStart}
                            {byteEnd > item.byteStart ? `-${byteEnd}` : ''}
                          </span>
                          <span className="truncate font-medium text-slate-100">{item.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.changedAtThisHop && (
                            <span className="rounded bg-amber-500/25 px-1 py-0.5 font-mono text-[9px] font-semibold text-amber-200">
                              本跳改写
                            </span>
                          )}
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${STAMP_TONE_BADGE[item.stampTone]}`}
                          >
                            {item.stampBadge}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Right: Interactive Hex Bytes + Selected Byte-Range Provenance & Purpose Inspector */}
                <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B101D] p-2.5 md:col-span-6">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono font-semibold text-slate-200">
                        可点击 Wire 十六进制字节 ({activeStage.frame.bytes.length} B)
                      </span>
                      <span className="font-mono text-[10px] text-teal-300">
                        {activeStage.frame.draft.hasEthernet
                          ? 'L2 Ethernet II · 点击任意字节看归属'
                          : 'Raw L3 TUN (0x45) · 无 L2 头'}
                      </span>
                    </div>

                    <div className="mt-1.5 flex max-h-[82px] flex-wrap gap-0.5 overflow-y-auto font-mono text-[11px] leading-5">
                      {activeStage.frame.bytes.slice(0, 80).map((b, i) => {
                        const owner = byteIndexToProvenance.get(i);
                        const isHighlighted =
                          selectedProvenance !== null &&
                          i >= selectedProvenance.byteStart &&
                          i < selectedProvenance.byteStart + selectedProvenance.byteLength;
                        const inL2 = activeStage.frame.draft.hasEthernet && i < 14;
                        const ipStart = activeStage.frame.draft.hasEthernet ? 14 : 0;
                        const inL3 = i >= ipStart && i < ipStart + 20;
                        const inL4 =
                          i >= ipStart + 20 &&
                          i < ipStart + 20 + (activeStage.frame.draft.protocol === 'TCP' ? 20 : 8);
                        const colorClass = inL2
                          ? 'text-teal-300'
                          : inL3
                            ? 'text-sky-300'
                            : inL4
                              ? 'text-violet-300'
                              : 'text-emerald-300';

                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => {
                              if (owner) setSelectedFieldId(owner.id);
                            }}
                            title={
                              owner
                                ? `Byte ${i}: ${owner.name} (${owner.stampBadge})`
                                : `Byte ${i}`
                            }
                            className={`rounded px-1 py-px transition-colors ${
                              isHighlighted
                                ? 'bg-amber-400/30 font-bold text-white ring-1 ring-amber-300'
                                : owner?.changedAtThisHop
                                  ? `${colorClass} bg-sky-500/12 hover:bg-slate-700/80`
                                  : `${colorClass} hover:bg-slate-800`
                            }`}
                          >
                            {byteToHex(b)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Selected Byte-Range Deep Provenance & Purpose Explanation */}
                  {selectedProvenance && (
                    <div className="space-y-1 rounded-md border border-slate-700/90 bg-[#101829] px-2.5 py-2 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 pb-1">
                        <div className="flex items-center gap-1.5">
                          <span className={`font-mono font-bold ${LAYER_META_COLOR[selectedProvenance.layer]}`}>
                            {selectedProvenance.layer}
                          </span>
                          <span className="font-semibold text-slate-100">
                            {selectedProvenance.name}
                          </span>
                          <span className="font-mono text-[10px] text-amber-300 tabular-nums">
                            Byte {selectedProvenance.byteStart}..
                            {selectedProvenance.byteStart + selectedProvenance.byteLength - 1} (
                            {selectedProvenance.byteLength}B)
                          </span>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-sky-200 tabular-nums">
                          {selectedProvenance.valueDisplay}
                        </span>
                      </div>

                      <div className="leading-snug text-slate-200">
                        <strong className="text-amber-300">谁加上 / 改写了这部分：</strong>
                        {selectedProvenance.stampedBy}
                      </div>
                      <div className="leading-snug text-slate-300">
                        <strong className="text-emerald-300">这部分字节的作用：</strong>
                        {selectedProvenance.purpose}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
