import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ClashControls } from './components/ClashControls';
import { ClashInspector } from './components/ClashInspector';
import { ClashTopology } from './components/ClashTopology';
import { DependencyGraphView } from './components/DependencyGraphView';
import { DualNicControls } from './components/DualNicControls';
import { DualNicInspector } from './components/DualNicInspector';
import { DualNicTopology } from './components/DualNicTopology';
import { GuidedLabBar } from './components/GuidedLabBar';
import { KnowledgeDrawer } from './components/KnowledgeDrawer';
import { MasteryDashboard } from './components/MasteryDashboard';
import { NodeStudyWorkspace } from './components/NodeStudyWorkspace';
import { PacketLabInspector, type PacketWorkbenchTab } from './components/PacketLabInspector';
import { PacketLifecycle3D } from './components/PacketLifecycle3D';
import { StepController } from './components/StepController';
import { TopBar, type AppView } from './components/TopBar';
import {
  CURRICULUM_NODE_MAP,
  CURRICULUM_NODES,
  CURRICULUM_STAGES,
} from './curriculum/curriculumData';
import {
  applyActivityUpdate,
  applyAssessmentResult,
  computeDashboardSummary,
  evaluateGraduationReadiness,
  getNodeProgress,
  markNeedsReview,
} from './curriculum/masteryEngine';
import type { CurriculumNode, NodeProgressRecord, ProgressMap } from './curriculum/types';
import {
  auth,
  ensureUserProfile,
  loadUserMasteryMap,
  saveUserMasteryNode,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import { SOURCE_CODE_DEEP_DIVES } from './knowledge/clashSourceCode';
import {
  CLASH_GUIDED_LABS,
  DUAL_NIC_GUIDED_LABS,
  KNOWLEDGE_BASE,
  explainRouteEntry,
  getPacketXRay,
  type GuidedExperiment,
  type KnowledgeArticle,
  type KnowledgeTopicId,
} from './knowledge/networkKnowledge';
import {
  buildClashRouteTable,
  buildClashRules,
  simulateClashPacket,
} from './simulation/clashEngine';
import { buildDualNicRouteTable, simulateDualNicPacket } from './simulation/dualNicEngine';
import { buildClashHopPacket, buildDualNicHopPacket } from './simulation/packetEngine';
import type {
  ClashConfig,
  ClashConnectionRecord,
  ClashScenarioId,
  ClashSimulationResult,
  DualNicConfig,
  DualNicScenarioId,
  DualNicSimulationResult,
  FakeIpRecord,
  LabMode,
  RouteEntry,
} from './simulation/types';

const LOCAL_STORAGE_KEY = 'clash_mastery_progress_v1';

const INITIAL_DUAL_CONFIG: DualNicConfig = {
  wifiEnabled: true,
  ethGatewayEnabled: false,
  staticRouteEnabled: false,
  icsEnabled: false,
};

const INITIAL_CLASH_CONFIG: ClashConfig = {
  inboundMode: 'tun',
  dnsMode: 'fake_ip',
  geoipBeforeDomain: false,
  geoipNoResolve: true,
  allowLan: false,
};

type ClashInspectorTab = 'connections' | 'dns' | 'rules' | 'routes';

function loadLocalProgress(): ProgressMap {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ProgressMap;
    }
  } catch {
    // Ignore malformed local storage
  }
  return {};
}

function saveLocalProgress(map: ProgressMap): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors in private browsing
  }
}

function mergeProgressMaps(localMap: ProgressMap, cloudMap: ProgressMap): ProgressMap {
  const merged: ProgressMap = { ...localMap };
  for (const [nodeId, cloudRec] of Object.entries(cloudMap)) {
    const localRec = merged[nodeId];
    if (!localRec) {
      merged[nodeId] = cloudRec;
    } else if (
      cloudRec.verificationCount > localRec.verificationCount ||
      cloudRec.updatedAt > localRec.updatedAt
    ) {
      merged[nodeId] = {
        ...cloudRec,
        lastAssessment: cloudRec.lastAssessment ?? localRec.lastAssessment,
      };
    }
  }
  return merged;
}

function computeLiveStatusNote(
  topicId: KnowledgeTopicId,
  dualConfig: DualNicConfig,
  clashConfig: ClashConfig
): string | undefined {
  switch (topicId) {
    case 'nic-wifi':
    case 'wifi-failover':
      return dualConfig.wifiEnabled
        ? 'Wi-Fi 在线 (192.168.1.100 · 默认路由 0.0.0.0/0 正常生效)'
        : 'Wi-Fi 已断开 (0.0.0.0/0 外网默认路由已从内核移除)';
    case 'nic-eth':
    case 'eth-gateway-danger':
      return dualConfig.ethGatewayEnabled
        ? '危险：已误填内网默认网关 192.168.50.1 (新增 0.0.0.0/0 路由，断网时会泄漏外网包)'
        : '安全：默认网关留空，仅存在 192.168.50.0/24 直连路由，内网绝对纯净';
    case 'static-route-cmd':
    case 'subnet':
      return dualConfig.staticRouteEnabled
        ? '已添加永久静态路由 10.0.0.0/24 → 192.168.50.1 (前缀 /24 胜过 /0)'
        : '未添加 10.0.0.0/24 静态路由，发往 10.0.0.5 的包会落入 0.0.0.0/0 走错出口';
    case 'ics-isolation':
      return dualConfig.icsEnabled
        ? '已开启 ICS / 网桥转发 (IPEnableRouter=1)，内外网隔离墙已打通'
        : '默认关闭 IP 转发 (IPEnableRouter=0)，Windows 严格拦截来自内网的代转发外网包';
    case 'tun-nic':
    case 'tun-split-route':
    case 'system-proxy-vs-tun':
      return clashConfig.inboundMode === 'tun'
        ? '当前为 TUN 虚拟网卡模式：系统路由表已注入 0.0.0.0/1 + 128.0.0.0/1 全局接管'
        : '当前为系统代理模式 (:7890)：未修改系统路由表，游戏/终端等进程会直接绕过';
    case 'clash-dns':
    case 'fakeip-principle':
      return clashConfig.dnsMode === 'fake_ip'
        ? '当前为 Fake-IP 模式：0ms 签发 198.18.0.x 假 IP 并写入内存小本本'
        : '当前为传统 Real-IP 模式：需向上游 223.5.5.5 查询真实 IP，延迟更高';
    case 'clash-rules':
    case 'geoip-no-resolve-trap':
      return clashConfig.geoipBeforeDomain
        ? clashConfig.geoipNoResolve
          ? 'GEOIP,CN 已置顶，但已附加 no-resolve（跳过纯域名解析，无 DNS 泄露）'
          : '高危陷阱已触发：GEOIP,CN 置顶且未加 no-resolve，域名请求将被迫暂停查本地 DNS！'
        : `标准安全顺序：域名规则在前，GEOIP,CN 在后${clashConfig.geoipNoResolve ? '（带 no-resolve）' : ''}`;
    case 'lan-device':
    case 'allow-lan-principle':
      return clashConfig.allowLan
        ? 'Allow LAN 已开启：监听 0.0.0.0:7890，允许同局域网设备接入代理'
        : 'Allow LAN 已关闭：仅监听 127.0.0.1:7890，局域网设备连接会被 TCP RST 拒绝';
    default:
      return undefined;
  }
}

export default function App() {
  // Primary platform view (3D Packet Lifecycle Studio by default, all 5 views 1-click accessible)
  const [activeView, setActiveView] = useState<AppView>('packet-3d');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('tcp-ip');

  // Mastery progress state (localStorage immediately + Firestore cloud sync when signed in)
  const [progressMap, setProgressMap] = useState<ProgressMap>(() => loadLocalProgress());
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Interactive Lab state (Mode 1 Dual-NIC & Mode 2 Clash)
  const [mode, setMode] = useState<LabMode>('dual-nic');
  const [playbackMode, setPlaybackMode] = useState<'auto' | 'step'>('auto');
  const [isPlaying, setIsPlaying] = useState(false);

  // Beginner knowledge drawer & guided lab state
  const [drawerArticle, setDrawerArticle] = useState<KnowledgeArticle | null>(null);
  const [drawerInitialTab, setDrawerInitialTab] = useState<'beginner' | 'code'>('beginner');
  const [activeLabId, setActiveLabId] = useState<string | null>(null);

  // Mode 1 state
  const [dualConfig, setDualConfig] = useState<DualNicConfig>(INITIAL_DUAL_CONFIG);
  const [dualSim, setDualSim] = useState<DualNicSimulationResult | null>(() =>
    simulateDualNicPacket('baidu', INITIAL_DUAL_CONFIG)
  );
  const [dualStep, setDualStep] = useState<number>(() => {
    const initial = simulateDualNicPacket('baidu', INITIAL_DUAL_CONFIG);
    return initial.hops.length - 1;
  });

  // Mode 2 state
  const [clashConfig, setClashConfig] = useState<ClashConfig>(INITIAL_CLASH_CONFIG);
  const [clashSim, setClashSim] = useState<ClashSimulationResult | null>(null);
  const [clashStep, setClashStep] = useState<number>(0);
  const [clashInspectorTab, setClashInspectorTab] = useState<ClashInspectorTab>('connections');
  const [connections, setConnections] = useState<ClashConnectionRecord[]>([]);
  const [fakeIpRecords, setFakeIpRecords] = useState<FakeIpRecord[]>([]);
  const [packetWorkbenchTab, setPacketWorkbenchTab] = useState<PacketWorkbenchTab>('inspect');
  const packetWorkbenchRef = useRef<HTMLDivElement | null>(null);
  const seqRef = useRef(1);
  const loggedSimIdRef = useRef<string | null>(null);
  const appliedFakeStepRef = useRef<string>('');

  // Firebase Auth readiness gate & cloud sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (user && user.emailVerified) {
        try {
          await ensureUserProfile(user);
          const cloudMap = await loadUserMasteryMap(user.uid);
          setProgressMap((prev) => {
            const merged = mergeProgressMaps(prev, cloudMap);
            saveLocalProgress(merged);
            return merged;
          });
          setSyncNotice(null);
        } catch (err) {
          console.error('[CloudSync] Failed to load Firestore mastery records:', err);
          setSyncNotice('云端掌握记录读取受限，当前已自动切换为本地持久化模式。');
        }
      }
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const persistNodeChange = useCallback(
    (nextRecord: NodeProgressRecord, action: 'activity' | 'assessment' | 'review') => {
      setProgressMap((prev) => {
        const nextMap: ProgressMap = { ...prev, [nextRecord.nodeId]: nextRecord };
        saveLocalProgress(nextMap);
        return nextMap;
      });

      if (authUser && authUser.emailVerified) {
        void saveUserMasteryNode(authUser.uid, nextRecord, action).catch((err) => {
          console.error('[CloudSync] Failed to write Firestore mastery node:', err);
          setSyncNotice('本次云端同步未完成，进度已可靠保存在本地浏览器中。');
        });
      }
    },
    [authUser]
  );

  const handleSignIn = useCallback(async () => {
    setSyncNotice(null);
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google 登录取消或失败';
      setSyncNotice(`未完成 Google 登录：${msg}`);
      setAuthLoading(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setSyncNotice(null);
    await signOutUser();
  }, []);

  const dashboardSummary = useMemo(
    () => computeDashboardSummary(CURRICULUM_STAGES, CURRICULUM_NODES, progressMap),
    [progressMap]
  );

  const graduationReadiness = useMemo(
    () => evaluateGraduationReadiness(CURRICULUM_NODES, progressMap),
    [progressMap]
  );

  const selectedNode = CURRICULUM_NODE_MAP[selectedNodeId] ?? CURRICULUM_NODES[0];
  const selectedNodeProgress = getNodeProgress(progressMap, selectedNode.id);

  const handleOpenStudyNode = useCallback(
    (nodeId: string, step?: number) => {
      const targetNode = CURRICULUM_NODE_MAP[nodeId];
      if (!targetNode) return;
      setSelectedNodeId(nodeId);
      setActiveView('study');
      if (typeof step === 'number') {
        const current = getNodeProgress(progressMap, nodeId);
        if (current.activeStep !== step) {
          const updated = applyActivityUpdate(current, { activeStep: step });
          persistNodeChange(updated, 'activity');
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [progressMap, persistNodeChange]
  );

  const handleUpdateNodeActivity = useCallback(
    (
      nodeId: string,
      patch: Partial<
        Pick<
          NodeProgressRecord,
          'readingCompleted' | 'notesCompleted' | 'labCompleted' | 'studyNotes' | 'activeStep'
        >
      >
    ) => {
      const current = getNodeProgress(progressMap, nodeId);
      const updated = applyActivityUpdate(current, patch);
      persistNodeChange(updated, 'activity');
    },
    [progressMap, persistNodeChange]
  );

  const handleNodeAssessmentResult = useCallback(
    (nodeId: string, rawOutcome: Parameters<typeof applyAssessmentResult>[1]) => {
      const current = getNodeProgress(progressMap, nodeId);
      const updated = applyAssessmentResult(current, rawOutcome);
      persistNodeChange(updated, 'assessment');
    },
    [progressMap, persistNodeChange]
  );

  const handleMarkNodeNeedsReview = useCallback(
    (nodeId: string) => {
      const current = getNodeProgress(progressMap, nodeId);
      const updated = markNeedsReview(current);
      persistNodeChange(updated, 'review');
    },
    [progressMap, persistNodeChange]
  );

  const dualRoutes = useMemo(() => buildDualNicRouteTable(dualConfig), [dualConfig]);
  const clashRoutes = useMemo(() => buildClashRouteTable(clashConfig), [clashConfig]);
  const clashRules = useMemo(() => buildClashRules(clashConfig), [clashConfig]);

  const activeTotalSteps =
    mode === 'dual-nic' ? (dualSim?.hops.length ?? 0) : (clashSim?.hops.length ?? 0);
  const activeStep = mode === 'dual-nic' ? dualStep : clashStep;

  // Sync Fake-IP records & Connection logs as Mode 2 hops progress
  useEffect(() => {
    if (mode !== 'clash' || !clashSim) return;

    const currentHop = clashSim.hops[clashStep];
    if (currentHop?.fakeIpEntry) {
      const key = `${clashSim.connectionRecord.id}-${clashStep}`;
      if (appliedFakeStepRef.current !== key) {
        appliedFakeStepRef.current = key;
        const entry = currentHop.fakeIpEntry;
        setFakeIpRecords((prev) => {
          const filtered = prev.filter((item) => item.domain !== entry.domain);
          return [entry, ...filtered].slice(0, 10);
        });
      }
    }

    if (
      clashStep >= clashSim.hops.length - 1 &&
      loggedSimIdRef.current !== clashSim.connectionRecord.id
    ) {
      loggedSimIdRef.current = clashSim.connectionRecord.id;
      setConnections((prev) => [clashSim.connectionRecord, ...prev].slice(0, 12));
    }
  }, [mode, clashSim, clashStep]);

  // Auto-play timer
  useEffect(() => {
    if (!isPlaying || playbackMode !== 'auto') return;
    if (activeTotalSteps === 0 || activeStep >= activeTotalSteps - 1) {
      setIsPlaying(false);
      return;
    }

    const timer = window.setTimeout(() => {
      if (mode === 'dual-nic') {
        setDualStep((s) => Math.min(s + 1, activeTotalSteps - 1));
      } else {
        setClashStep((s) => Math.min(s + 1, activeTotalSteps - 1));
      }
    }, 950);

    return () => window.clearTimeout(timer);
  }, [isPlaying, playbackMode, activeStep, activeTotalSteps, mode]);

  const handleInspectTopic = useCallback(
    (topicId: KnowledgeTopicId, tab: 'beginner' | 'code' = 'beginner') => {
      const article = KNOWLEDGE_BASE[topicId];
      if (!article) return;
      setDrawerInitialTab(tab);
      setDrawerArticle(article);
    },
    []
  );

  const handleInspectRoute = useCallback((route: RouteEntry) => {
    const article = explainRouteEntry(route);
    setDrawerInitialTab('beginner');
    setDrawerArticle(article);
  }, []);

  const handleModeChange = useCallback(
    (nextMode: LabMode) => {
      setMode(nextMode);
      setIsPlaying(false);
      setActiveLabId(null);
      if (nextMode === 'clash' && !clashSim) {
        seqRef.current += 1;
        const initialClash = simulateClashPacket('chrome_google', clashConfig, seqRef.current);
        setClashSim(initialClash);
        setClashStep(initialClash.hops.length - 1);
      }
    },
    [clashSim, clashConfig]
  );

  const handleOpenPacketWorkbench = useCallback((tab: PacketWorkbenchTab) => {
    setPacketWorkbenchTab(tab);
    window.setTimeout(() => {
      packetWorkbenchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }, []);

  const handleDualConfigChange = useCallback((nextConfig: DualNicConfig) => {
    setDualConfig(nextConfig);
    setDualSim(null);
    setDualStep(0);
    setIsPlaying(false);
    setActiveLabId(null);
  }, []);

  const handleClashConfigChange = useCallback(
    (nextConfig: ClashConfig) => {
      const inboundChanged = nextConfig.inboundMode !== clashConfig.inboundMode;
      const dnsChanged = nextConfig.dnsMode !== clashConfig.dnsMode;
      const ruleChanged =
        nextConfig.geoipBeforeDomain !== clashConfig.geoipBeforeDomain ||
        nextConfig.geoipNoResolve !== clashConfig.geoipNoResolve;

      setClashConfig(nextConfig);
      setClashSim(null);
      setClashStep(0);
      setIsPlaying(false);
      setActiveLabId(null);

      if (inboundChanged) {
        setClashInspectorTab('routes');
      } else if (dnsChanged) {
        setClashInspectorTab('dns');
      } else if (ruleChanged) {
        setClashInspectorTab('rules');
      }
    },
    [clashConfig]
  );

  const handleLaunchDualPacket = useCallback(
    (scenarioId: DualNicScenarioId) => {
      const result = simulateDualNicPacket(scenarioId, dualConfig);
      setDualSim(result);
      setDualStep(0);
      setIsPlaying(playbackMode === 'auto');
    },
    [dualConfig, playbackMode]
  );

  const handleLaunchClashPacket = useCallback(
    (scenarioId: ClashScenarioId) => {
      seqRef.current += 1;
      const result = simulateClashPacket(scenarioId, clashConfig, seqRef.current);
      setClashSim(result);
      setClashStep(0);
      setIsPlaying(playbackMode === 'auto');

      if (
        scenarioId === 'chrome_google' &&
        clashConfig.geoipBeforeDomain &&
        !clashConfig.geoipNoResolve
      ) {
        setClashInspectorTab('rules');
      }
    },
    [clashConfig, playbackMode]
  );

  const handleRunGuidedLab = useCallback(
    (lab: GuidedExperiment) => {
      setActiveView('labs');
      setActiveLabId(lab.id);
      if (lab.mode === 'dual-nic' && lab.dualConfig && lab.dualScenario) {
        setMode('dual-nic');
        setDualConfig(lab.dualConfig);
        const result = simulateDualNicPacket(lab.dualScenario, lab.dualConfig);
        setDualSim(result);
        setDualStep(0);
        setIsPlaying(playbackMode === 'auto');
      } else if (lab.mode === 'clash' && lab.clashConfig && lab.clashScenario) {
        setMode('clash');
        setClashConfig(lab.clashConfig);
        seqRef.current += 1;
        appliedFakeStepRef.current = '';
        const result = simulateClashPacket(lab.clashScenario, lab.clashConfig, seqRef.current);
        setClashSim(result);
        setClashStep(0);
        setIsPlaying(playbackMode === 'auto');

        if (lab.id === 'lab-clash-geoip-trap') {
          setClashInspectorTab('rules');
        } else if (lab.id === 'lab-clash-fakeip') {
          setClashInspectorTab('dns');
        } else if (lab.id === 'lab-clash-game-bypass') {
          setClashInspectorTab('routes');
        } else {
          setClashInspectorTab('connections');
        }
      }
    },
    [playbackMode]
  );

  const handleOpenInteractiveLabFromNode = useCallback(
    (labLink: NonNullable<CurriculumNode['interactiveLab']>) => {
      setActiveView('labs');
      setMode(labLink.mode);
      const allLabs = [...DUAL_NIC_GUIDED_LABS, ...CLASH_GUIDED_LABS];
      const matchedLab = labLink.guidedLabId
        ? allLabs.find((l) => l.id === labLink.guidedLabId)
        : undefined;
      if (matchedLab) {
        handleRunGuidedLab(matchedLab);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [handleRunGuidedLab]
  );

  const handleStepDelta = useCallback(
    (delta: number) => {
      setIsPlaying(false);
      if (mode === 'dual-nic') {
        setDualStep((s) => Math.max(0, Math.min(s + delta, (dualSim?.hops.length ?? 1) - 1)));
      } else {
        setClashStep((s) => Math.max(0, Math.min(s + delta, (clashSim?.hops.length ?? 1) - 1)));
      }
    },
    [mode, dualSim, clashSim]
  );

  const handleReplay = useCallback(() => {
    if (mode === 'dual-nic' && dualSim) {
      setDualStep(0);
      setIsPlaying(playbackMode === 'auto');
    } else if (mode === 'clash' && clashSim) {
      appliedFakeStepRef.current = '';
      setClashStep(0);
      setIsPlaying(playbackMode === 'auto');
    }
  }, [mode, dualSim, clashSim, playbackMode]);

  const handlePlaybackModeChange = useCallback((nextPlayback: 'auto' | 'step') => {
    setPlaybackMode(nextPlayback);
    if (nextPlayback === 'step') {
      setIsPlaying(false);
    }
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (activeTotalSteps === 0) return;
    if (activeStep >= activeTotalSteps - 1) {
      handleReplay();
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  }, [activeStep, activeTotalSteps, handleReplay]);

  const handleResetLab = useCallback(() => {
    setIsPlaying(false);
    setPlaybackMode('auto');
    setActiveLabId(null);
    setDrawerArticle(null);
    if (mode === 'dual-nic') {
      setDualConfig(INITIAL_DUAL_CONFIG);
      const fresh = simulateDualNicPacket('baidu', INITIAL_DUAL_CONFIG);
      setDualSim(fresh);
      setDualStep(fresh.hops.length - 1);
    } else {
      setClashConfig(INITIAL_CLASH_CONFIG);
      setClashSim(null);
      setClashStep(0);
      setConnections([]);
      setFakeIpRecords([]);
      setClashInspectorTab('connections');
    }
  }, [mode]);

  const activeHop =
    mode === 'dual-nic' ? dualSim?.hops[dualStep] : clashSim?.hops[clashStep];
  const activeScenarioName =
    mode === 'dual-nic' ? dualSim?.scenarioName : clashSim?.scenarioName;
  const activeTargetDisplay =
    mode === 'dual-nic' ? dualSim?.targetDisplay : clashSim?.targetDisplay;

  const activeNodeTopicId = activeHop?.nodeId as KnowledgeTopicId | undefined;
  const activeNodeArticle = activeNodeTopicId ? KNOWLEDGE_BASE[activeNodeTopicId] : undefined;
  const packetXRay =
    activeHop && activeTargetDisplay
      ? getPacketXRay(mode, activeHop.nodeId, activeHop.packetLabel, activeTargetDisplay)
      : null;

  const liveStatusNote = drawerArticle
    ? computeLiveStatusNote(drawerArticle.id, dualConfig, clashConfig)
    : undefined;

  const currentPacketFrame = useMemo(() => {
    if (mode === 'dual-nic' && dualSim) {
      const hop = dualSim.hops[dualStep];
      return hop ? buildDualNicHopPacket(dualSim.scenarioId, hop, dualConfig) : null;
    }
    if (mode === 'clash' && clashSim) {
      const hop = clashSim.hops[clashStep];
      return hop ? buildClashHopPacket(clashSim.scenarioId, hop, clashConfig) : null;
    }
    return null;
  }, [mode, dualSim, dualStep, dualConfig, clashSim, clashStep, clashConfig]);

  const prevPacketFrame = useMemo(() => {
    if (mode === 'dual-nic' && dualSim && dualStep > 0) {
      const prevHop = dualSim.hops[dualStep - 1];
      return prevHop ? buildDualNicHopPacket(dualSim.scenarioId, prevHop, dualConfig) : null;
    }
    if (mode === 'clash' && clashSim && clashStep > 0) {
      const prevHop = clashSim.hops[clashStep - 1];
      return prevHop ? buildClashHopPacket(clashSim.scenarioId, prevHop, clashConfig) : null;
    }
    return null;
  }, [mode, dualSim, dualStep, dualConfig, clashSim, clashStep, clashConfig]);

  return (
    <div className="min-h-screen bg-[#F3F7FC] text-slate-900">
      <TopBar
        activeView={activeView}
        onViewChange={setActiveView}
        masteredCount={dashboardSummary.masteredNodes.length}
        totalNodes={dashboardSummary.totalNodes}
        userDisplayName={authUser ? authUser.displayName || '已登录学习者' : null}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onResetLab={handleResetLab}
      />

      <main className="mx-auto max-w-[1440px] space-y-4 px-3 py-3 sm:px-6 sm:py-4">
        {syncNotice && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            <span>{syncNotice}</span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="shrink-0 text-[11px] font-semibold text-amber-800 hover:underline"
            >
              知道了
            </button>
          </div>
        )}

        {activeView === 'packet-3d' && (
          <PacketLifecycle3D
            dualConfig={dualConfig}
            clashConfig={clashConfig}
            onOpen2DLabs={() => setActiveView('labs')}
          />
        )}

        {activeView === 'dashboard' && (
          <div className="rounded-2xl border border-slate-200 bg-[#080C14] p-4 text-slate-100 shadow-sm">
            <MasteryDashboard
              summary={dashboardSummary}
              graduation={graduationReadiness}
              progressMap={progressMap}
              onOpenNode={handleOpenStudyNode}
              onOpenGraph={() => setActiveView('graph')}
              onOpenLabs={() => setActiveView('labs')}
            />
          </div>
        )}

        {activeView === 'graph' && (
          <div className="rounded-2xl border border-slate-200 bg-[#080C14] p-4 text-slate-100 shadow-sm">
            <DependencyGraphView
              progressMap={progressMap}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
              onOpenStudyNode={handleOpenStudyNode}
            />
          </div>
        )}

        {activeView === 'study' && (
          <div className="rounded-2xl border border-slate-200 bg-[#080C14] p-4 text-slate-100 shadow-sm">
            <NodeStudyWorkspace
              node={selectedNode}
              progress={selectedNodeProgress}
              progressMap={progressMap}
              onSelectNode={handleOpenStudyNode}
              onUpdateActivity={handleUpdateNodeActivity}
              onAssessmentResult={handleNodeAssessmentResult}
              onMarkNeedsReview={handleMarkNodeNeedsReview}
              onOpenInteractiveLab={handleOpenInteractiveLabFromNode}
              onOpenKnowledgeTopic={handleInspectTopic}
              onBackToDashboard={() => setActiveView('dashboard')}
            />
          </div>
        )}

        {activeView === 'labs' && (
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-[#080C14] p-4 text-slate-100 shadow-sm">
            {/* Lab Sub-Mode Switcher (Dual-NIC vs Clash Core) */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0B111E] px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  交互式网络底层与 Clash / Mihomo 原理实验室
                </h2>
                <p className="text-xs text-slate-400">
                  配合九大知识阶段动手验证：点击拓扑节点或规则即可展开小白原理与 Go 核心源码剖析。
                </p>
              </div>
              <div
                role="tablist"
                aria-label="实验室模式切换"
                className="grid w-full grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-[#0F1624] p-1 sm:flex sm:w-auto"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'dual-nic'}
                  onClick={() => handleModeChange('dual-nic')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    mode === 'dual-nic'
                      ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  模式一：物理双网卡与纯净内网
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'clash'}
                  onClick={() => handleModeChange('clash')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    mode === 'clash'
                      ? 'bg-violet-500/20 text-violet-200 ring-1 ring-inset ring-violet-400/40'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  模式二：Clash 虚拟网卡与全链路透视
                </button>
              </div>
            </div>

            <GuidedLabBar
              mode={mode}
              labs={mode === 'dual-nic' ? DUAL_NIC_GUIDED_LABS : CLASH_GUIDED_LABS}
              activeLabId={activeLabId}
              onSelectLab={handleRunGuidedLab}
              onOpenQuickGuide={handleInspectTopic}
            />

            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
              <div className="lg:col-span-4">
                {mode === 'dual-nic' ? (
                  <DualNicControls
                    config={dualConfig}
                    onChangeConfig={handleDualConfigChange}
                    activeScenario={dualSim?.scenarioId ?? null}
                    onLaunchPacket={handleLaunchDualPacket}
                    onInspectTopic={handleInspectTopic}
                  />
                ) : (
                  <ClashControls
                    config={clashConfig}
                    onChangeConfig={handleClashConfigChange}
                    activeScenario={clashSim?.scenarioId ?? null}
                    onLaunchPacket={handleLaunchClashPacket}
                    onInspectTopic={handleInspectTopic}
                  />
                )}
              </div>

              <div className="space-y-4 lg:col-span-8">
                {mode === 'dual-nic' ? (
                  <DualNicTopology
                    config={dualConfig}
                    simulation={dualSim}
                    currentStep={dualStep}
                    selectedTopicId={drawerArticle?.id ?? null}
                    onInspectTopic={handleInspectTopic}
                  />
                ) : (
                  <ClashTopology
                    config={clashConfig}
                    simulation={clashSim}
                    currentStep={clashStep}
                    selectedTopicId={drawerArticle?.id ?? null}
                    onInspectTopic={handleInspectTopic}
                  />
                )}

                <StepController
                  playbackMode={playbackMode}
                  onPlaybackModeChange={handlePlaybackModeChange}
                  isPlaying={isPlaying}
                  onTogglePlay={handleTogglePlay}
                  currentStep={activeStep}
                  totalSteps={activeTotalSteps}
                  onPrevStep={() => handleStepDelta(-1)}
                  onNextStep={() => handleStepDelta(1)}
                  onReplay={handleReplay}
                  activeHop={activeHop}
                  scenarioName={activeScenarioName}
                  packetXRay={packetXRay}
                  currentNodeTitle={activeNodeArticle?.title.split(' (')[0]}
                  hasSourceCode={Boolean(
                    activeNodeTopicId && SOURCE_CODE_DEEP_DIVES[activeNodeTopicId]
                  )}
                  onInspectCurrentNode={
                    activeNodeTopicId
                      ? (tab) => handleInspectTopic(activeNodeTopicId, tab)
                      : undefined
                  }
                  onOpenPacketWorkbench={handleOpenPacketWorkbench}
                />
              </div>
            </div>

            {/* Wire-Level Interactive Packet Dissector & Mutation Sandbox */}
            <div ref={packetWorkbenchRef} className="scroll-mt-20">
              <PacketLabInspector
                mode={mode}
                currentFrame={currentPacketFrame}
                prevFrame={prevPacketFrame}
                dualConfig={dualConfig}
                clashConfig={clashConfig}
                activeTab={packetWorkbenchTab}
                onTabChange={setPacketWorkbenchTab}
                onLaunchDefaultPacket={() => {
                  if (mode === 'dual-nic') {
                    handleLaunchDualPacket('baidu');
                  } else {
                    handleLaunchClashPacket('chrome_google');
                  }
                }}
              />
            </div>

            {mode === 'dual-nic' ? (
              <DualNicInspector
                routes={dualRoutes}
                simulation={dualSim}
                currentStep={dualStep}
                onSelectStep={(idx) => {
                  setIsPlaying(false);
                  setDualStep(idx);
                }}
                onInspectRoute={handleInspectRoute}
                onInspectTopic={handleInspectTopic}
              />
            ) : (
              <ClashInspector
                config={clashConfig}
                routes={clashRoutes}
                rules={clashRules}
                connections={connections}
                fakeIpRecords={fakeIpRecords}
                simulation={clashSim}
                currentStep={clashStep}
                onSelectStep={(idx) => {
                  setIsPlaying(false);
                  setClashStep(idx);
                }}
                onClearHistory={() => {
                  setConnections([]);
                  setFakeIpRecords([]);
                }}
                onInspectRoute={handleInspectRoute}
                onInspectTopic={handleInspectTopic}
                activeTab={clashInspectorTab}
                onTabChange={setClashInspectorTab}
              />
            )}
          </div>
        )}
      </main>

      {/* Slide-over Beginner & Go Source-Code Knowledge Drawer */}
      <KnowledgeDrawer
        article={drawerArticle}
        liveStatusNote={liveStatusNote}
        initialTab={drawerInitialTab}
        onClose={() => setDrawerArticle(null)}
        onSelectTopic={(topicId) => handleInspectTopic(topicId, 'beginner')}
        onRunExperiment={handleRunGuidedLab}
      />
    </div>
  );
}
