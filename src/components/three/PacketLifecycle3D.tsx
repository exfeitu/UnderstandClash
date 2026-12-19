import { diffHopBytes } from '../../simulation/lifecycle3d/inspection/hopByteDiff';
import { HopMenu, useHopMenu } from './panels/HopMenu';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { PanelRightOpen } from 'lucide-react';
import type { TcpFlagSet } from '../../simulation/packetEngine';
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
} from '../../simulation/packetLifecycle3d';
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
} from '../../simulation/networkSandbox';
import type { ClashConfig, DualNicConfig } from '../../simulation/types';
import { getDeviceSpaceId, getDevicesInSpace, GLOBE_SPACES, type GlobeSpaceId } from '../../simulation/globeSpaces';
import {
  ByteProvenanceDissectorPanel,
  PcDesktopPanel,
  TopologyBuilderPanel,
  type TerminalEntry,
} from './panels/SandboxDockPanels';
import {
  type WorkbenchMode,
  type LabTab,
  LAYOUT_PREFS_KEY,
  loadWorkbenchPrefs,
  type DockTab,
  type SavedWorkbenchPrefs,
} from './workbenchConfig';
import { WorkbenchCommandBar } from './WorkbenchCommandBar';
import { HopGuide } from './panels/HopGuide';
import { PacketBytes } from './panels/PacketBytes';
import { OverviewInspectorPanel } from './panels/OverviewInspectorPanel';
import { DeviceHardwarePanel } from './panels/DeviceHardwarePanel';
import { KernelCrossingPanel } from './panels/KernelCrossingPanel';
import { IsoLayerInspectorPanel } from './panels/IsoLayerInspectorPanel';
import { buildIsoPacketSnapshot, type IsoLayerCode } from '../../simulation/lifecycle3d/inspection/isoLayerView';
import { buildHopActionStory } from '../../simulation/lifecycle3d/inspection/hopActionStory';
import {
  buildKernelCrossingPlan,
  deriveKernelOptionsFrom3D,
  map3DStageToKernelStepIndex,
  type KernelCrossingOptions,
} from '../../simulation/kernelCrossingEngine';
import { useSceneRefs } from './scene/useSceneRefs';
import { useViewportNavigation } from './viewport/useViewportNavigation';

import { JourneyHeader } from './JourneyHeader';
import { WorkbenchInspector } from './WorkbenchInspector';
import { changedFields } from '../../simulation/lifecycle3d/inspection/journey';
import './workbench.css';

const ExploreViewport = lazy(() => import('./ExploreViewport'));

interface PacketLifecycle3DProps {
  dualConfig: DualNicConfig;
  clashConfig: ClashConfig;
  onOpen2DLabs?: () => void;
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
  const [mode, setMode] = useState<WorkbenchMode>('learn');
  const [visitedScene, setVisitedScene] = useState(false);
  const [labTab, setLabTab] = useState<LabTab>('bytes');
  const [hoverField, setHoverField] = useState<string | null>(null);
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

  const byteComparison = useMemo(
    () => diffHopBytes(currentStage, previousStage),
    [currentStage, previousStage]
  );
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

  const view = {
    plan,
    allDevices,
    clampedStageIndex,
    isPlaying: isPlaying && mode === 'explore' && !webglError,
    speed,
    activeSpaceId,
    focusedDeviceId,
    isoSnapshot,
    topology,
  };
  const actions = {
    setStageIndex,
    setIsPlaying,
    setDockTab,
    setInspectorOpen,
    setSelectedIsoLayer,
    setWebglError,
    setActiveSpaceId,
    setFocusedDeviceId,
    setSelectedFieldId,
  };
  const refs = useSceneRefs(view);
  const { packetProgressRef, manualGlideTRef, stageIndexRef, planRef } = refs;
  const navigation = useViewportNavigation(refs, actions);
  const {
    stepToStage,
    flyToOverview,
    enterSpace,
    unfocusDevice,
    flyIntoDevice,
  } = navigation;

  const hopMenu = useHopMenu();
  const openMode = (next: WorkbenchMode) => {
    if (mode === next) return;
    setHoverField(null);
    setMode(next);
    if (next === 'explore') {
      setVisitedScene(true);
      setInspectorOpen(true);
    }
  };
  const showDevice = (id: Device3DId) => {
    setIsPlaying(false);
    openMode('explore');
    setInspectorOpen(true);
    flyIntoDevice(id);
    setDockTab('device');
  };
  const openBytes = () => {
    setIsPlaying(false);
    setLabTab('bytes');
    openMode('lab');
  };

  useEffect(() => {
    setHoverField(null);
    if (isPlaying) setSelectedFieldId(null);
    if (stageIndex !== clampedStageIndex) setStageIndex(clampedStageIndex);
  }, [currentStage, stageIndex, clampedStageIndex, isPlaying]);

  // The scene advances its own animation. Text views use a reading-friendly clock.
  useEffect(() => {
    if (!isPlaying || (mode === 'explore' && !webglError)) return;
    const timer = window.setInterval(() => {
      setStageIndex(i => (i + 1) % plan.stages.length);
    }, 3500 / speed);
    return () => window.clearInterval(timer);
  }, [mode, isPlaying, speed, plan.stages.length, webglError]);


  const togglePlay = () => {
    if (!isPlaying && clampedStageIndex === plan.stages.length - 1) stepToStage(0);
    if (isPlaying) {
      packetProgressRef.current = 0;
      manualGlideTRef.current = 1;
    }
    setIsPlaying(!isPlaying);
  };

  // Rebuilding a plan must not keep advancing while the user edits it.
  useEffect(() => { setIsPlaying(false); }, [plan]);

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

      if (e.key === 'Escape' && mode === 'explore') {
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
  }, [mode, inspectorOpen, inspectorPinned, focusedDeviceId, activeSpaceId, unfocusDevice, flyToOverview, stepToStage]);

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
    setIsPlaying(false);
    packetProgressRef.current = 0;
  }, []);

  const handleToggleTcpFlag = useCallback((flag: keyof TcpFlagSet) => {
    setIntervention((prev) => ({
      ...prev,
      tcpFlags: { ...prev.tcpFlags, [flag]: !prev.tcpFlags[flag] },
    }));
    setIsPlaying(false);
    packetProgressRef.current = 0;
  }, []);

  const handleResetIntervention = useCallback(() => {
    setIntervention({ ...SCENARIOS_3D[scenarioId].defaultIntervention });
    setIsPlaying(false);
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



  const deviceList = useMemo(() => Object.values(allDevices), [allDevices]);
  const activeSpaceDevices = useMemo(
    () => (activeSpaceId ? getDevicesInSpace(activeSpaceId, allDevices) : []),
    [activeSpaceId, allDevices]
  );
  const activeTab = mode === 'lab' ? labTab : dockTab;
  const defaultField = useMemo(() => changedFields(byteComparison)[0]?.id, [byteComparison]);
  const selected = hoverField ?? selectedFieldId ?? defaultField ?? null;
  const lastStage = plan.stages[plan.stages.length - 1];
  const selectField = (id: string) => {
    setIsPlaying(false);
    setSelectedFieldId(id);
  };

  return (
    <section {...hopMenu.handlers} className="journey" data-mode={mode}>
      {hopMenu.point && (
        <HopMenu point={hopMenu.point} index={clampedStageIndex} total={plan.stages.length}
          playing={isPlaying} onStep={stepToStage} onToggle={togglePlay} close={hopMenu.close} />
      )}
      <WorkbenchCommandBar
        scenarioId={scenarioId}
        onSelectScenario={handleSelectScenario}
        mode={mode}
        onMode={openMode}
        location={currentPacketSpace.shortLabel}
        onLocation={() => { flyToOverview(); setDockTab('overview'); openMode('explore'); }}
        onEnter={() => enterSpace(currentPacketSpaceId)}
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

      <JourneyHeader index={clampedStageIndex} stages={plan.stages} source={sourceDeviceId} devices={allDevices}
        playing={isPlaying} speed={speed} onToggle={togglePlay} onStep={stepToStage}
        onSpeed={() => setSpeed(s => s === 1 ? 1.8 : s === 1.8 ? 0.15 : s === 0.15 ? 0.55 : 1)} />

      <div className="journey-body journey-width">
        {visitedScene && <div className={mode === 'explore' ? 'flex min-w-0 flex-1' : 'hidden'}>
          <Suspense fallback={<div className="m-auto">正在加载三维场景…</div>}>
            <ExploreViewport refs={refs} actions={actions} view={view} navigation={navigation} dockTab={dockTab}
              selectedIsoLayer={selectedIsoLayer} inspectorOpen={inspectorOpen} webglError={webglError}
              onLearn={() => openMode('learn')} onOpen2DLabs={onOpen2DLabs}/>
          </Suspense>
        </div>}
        {mode !== 'explore' && (
          <div className="journey-left">
            {mode === 'lab' && <button className="lab-result" data-drop={!!lastStage.dropped}
              onClick={() => stepToStage(plan.stages.length-1)}>
              <strong>{lastStage.dropped ? '已丢包' : '模拟结果'}</strong>
              <span>{lastStage.dropReason || lastStage.title}</span>
              <span className="ml-auto shrink-0">查看末步 →</span>
            </button>}
            <PacketBytes stage={currentStage} comparison={byteComparison} fields={byteProvenance}
              selectedId={selected} onSelect={selectField} onHover={setHoverField}/>
          </div>
        )}
        {mode === 'learn' && (
          <HopGuide key={currentStage.id} stages={plan.stages} index={clampedStageIndex} devices={allDevices} onStep={stepToStage}
            comparison={byteComparison} selected={selected} onHover={setHoverField} onSelect={selectField}
            onLocate={() => showDevice(currentStage.deviceId)} onExperiment={openBytes}/>
        )}
        {mode === 'explore' && !inspectorOpen && (
          <button onClick={() => setInspectorOpen(true)} className="absolute bottom-4 right-3 z-20 flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm shadow">
            <PanelRightOpen size={16}/>展开检查器
          </button>
        )}
        {(mode === 'lab' || (mode === 'explore' && inspectorOpen)) && (
          <WorkbenchInspector lab={mode === 'lab'} tab={activeTab} pinned={inspectorPinned}
            onTab={tab => mode === 'lab' ? setLabTab(tab as LabTab) : setDockTab(tab)}
            onClose={() => setInspectorOpen(false)} onPin={() => setInspectorPinned(v => !v)}>
            {/* TAB 1: MULTI-HOP TIMELINE & 3D DEVICES */}
            {activeTab === 'overview' && (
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
                onFocusDevice={showDevice}
              />
            )}

            {/* TAB 2: ISO/OSI 7-LAYER LIVE PACKET ANATOMY */}
            {activeTab === 'iso' && (
              <IsoLayerInspectorPanel
                snapshot={isoSnapshot}
                allStages={plan.stages}
                hopStory={hopStory}
                selectedLayer={selectedIsoLayer}
                onSelectLayer={setSelectedIsoLayer}
                stageIndex={clampedStageIndex}
                totalStages={plan.stages.length}
                onStepToStage={stepToStage}
                onOpenBytesTab={openBytes}
              />
            )}

            {/* TAB 3: KERNEL <-> USER SPACE CROSSING CUTAWAY */}
            {activeTab === 'kernel' && (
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
            {activeTab === 'pc-desktop' && (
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
                onFocusPcHardware={() => showDevice(sourceDeviceId)}
              />
            )}

            {/* TAB 4: CUSTOM TOPOLOGY BUILDER & WIRING */}
            {activeTab === 'topology' && (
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
                onFocusDevice={showDevice}
              />
            )}

            {/* TAB 5: DEVICE INTERNAL HARDWARE + OSI LAYER BOUNDARIES */}
            {activeTab === 'device' && (
              <DeviceHardwarePanel
                inspectedDevice={inspectedDevice}
                currentStage={currentStage}
                onOpenBytesTab={openBytes}
                onOpenKernelTab={() => setDockTab('kernel')}
              />
            )}

            {/* TAB 5: WIRE-LEVEL BYTE PROVENANCE DISSECTOR & INTERVENTION */}
            {activeTab === 'bytes' && (
              <ByteProvenanceDissectorPanel
                comparison={byteComparison}
                currentStage={currentStage}
                allStages={plan.stages}
                hopStory={hopStory}
                stageIndex={clampedStageIndex}
                totalStages={plan.stages.length}
                onStepToStage={stepToStage}
                byteProvenance={byteProvenance}
                selectedFieldId={selectedFieldId}
                onSelectField={selectField}
                intervention={intervention}
                intervened={plan.intervened}
                onUpdateIntervention={handleUpdateIntervention}
                onToggleTcpFlag={handleToggleTcpFlag}
                onResetIntervention={handleResetIntervention}
              />
            )}
          </WorkbenchInspector>
        )}
      </div>
      {mode === 'learn' && <div className="journey-width flex justify-between py-3 text-[13px] text-slate-500">
        <span>悬停查看字节变化，点击固定对照</span><span>右键打开菜单　·　←　→　切换步骤</span>
      </div>}
    </section>
  );
}
