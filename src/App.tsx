import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DependencyGraphView } from './components/learning/DependencyGraphView';
import {
  computeLiveStatusNote,
  Interactive2DLabView,
  type ClashInspectorTab,
} from './components/lab2d/Interactive2DLabView';
import { KnowledgeDrawer } from './components/shared/KnowledgeDrawer';
import { MasteryDashboard } from './components/learning/MasteryDashboard';
import { NodeStudyWorkspace } from './components/learning/NodeStudyWorkspace';
import type { PacketWorkbenchTab } from './components/lab2d/packet/PacketLabInspector';
import { PacketLifecycle3D } from './components/three/PacketLifecycle3D';
import { TopBar, type AppView } from './components/shared/TopBar';
import { CURRICULUM_NODE_MAP, CURRICULUM_NODES } from './curriculum/curriculumData';
import { getNodeProgress } from './curriculum/masteryEngine';
import type { CurriculumNode } from './curriculum/types';
import { useMasteryProgress } from './hooks/useMasteryProgress';
import {
  CLASH_GUIDED_LABS,
  DUAL_NIC_GUIDED_LABS,
  KNOWLEDGE_BASE,
  explainRouteEntry,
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

const INITIAL_DUAL_CONFIG: DualNicConfig = {
  wifiEnabled: true,
  ethGatewayEnabled: false,
  staticRouteEnabled: false,
  icsEnabled: false,
};

const INITIAL_CLASH_CONFIG: ClashConfig = {
  inboundMode: 'system_proxy',
  dnsMode: 'fake_ip',
  geoipBeforeDomain: false,
  geoipNoResolve: true,
  allowLan: false,
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('packet-3d');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('tcp-ip');

  const {
    progressMap,
    authUser,
    authLoading,
    syncNotice,
    setSyncNotice,
    dashboardSummary,
    graduationReadiness,
    handleSignIn,
    handleSignOut,
    updateNodeActivity,
    recordAssessmentResult,
    markNodeNeedsReview,
  } = useMasteryProgress();

  // Interactive 2D Lab state (Mode 1 Dual-NIC & Mode 2 Clash)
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
          updateNodeActivity(nodeId, { activeStep: step });
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [progressMap, updateNodeActivity]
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

  // Auto-play timer for 2D Lab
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
    <div className="min-h-screen bg-[#F5F7FA] text-slate-900">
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

      {syncNotice && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
            <span>{syncNotice}</span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="shrink-0 font-medium text-amber-800 hover:underline"
            >
              知道了
            </button>
          </div>
        </div>
      )}

      {activeView === 'packet-3d' ? (
        <main className="w-full">
          <PacketLifecycle3D
            dualConfig={dualConfig}
            clashConfig={clashConfig}
            onOpen2DLabs={() => setActiveView('labs')}
          />
        </main>
      ) : (
        <main className="mx-auto max-w-[1440px] space-y-4 px-3 py-4 sm:px-6">
          {activeView === 'dashboard' && (
            <MasteryDashboard
              summary={dashboardSummary}
              graduation={graduationReadiness}
              progressMap={progressMap}
              onOpenNode={handleOpenStudyNode}
              onOpenGraph={() => setActiveView('graph')}
              onOpenLabs={() => setActiveView('labs')}
            />
          )}

          {activeView === 'graph' && (
            <DependencyGraphView
              progressMap={progressMap}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
              onOpenStudyNode={handleOpenStudyNode}
            />
          )}

          {activeView === 'study' && (
            <NodeStudyWorkspace
              node={selectedNode}
              progress={selectedNodeProgress}
              progressMap={progressMap}
              onSelectNode={handleOpenStudyNode}
              onUpdateActivity={updateNodeActivity}
              onAssessmentResult={recordAssessmentResult}
              onMarkNeedsReview={markNodeNeedsReview}
              onOpenInteractiveLab={handleOpenInteractiveLabFromNode}
              onOpenKnowledgeTopic={handleInspectTopic}
              onBackToDashboard={() => setActiveView('dashboard')}
            />
          )}

          {activeView === 'labs' && (
            <Interactive2DLabView
              mode={mode}
              onModeChange={handleModeChange}
              activeLabId={activeLabId}
              onRunGuidedLab={handleRunGuidedLab}
              dualConfig={dualConfig}
              onDualConfigChange={handleDualConfigChange}
              dualSim={dualSim}
              dualStep={dualStep}
              dualRoutes={dualRoutes}
              onLaunchDualPacket={handleLaunchDualPacket}
              onSelectDualStep={(idx) => {
                setIsPlaying(false);
                setDualStep(idx);
              }}
              clashConfig={clashConfig}
              onClashConfigChange={handleClashConfigChange}
              clashSim={clashSim}
              clashStep={clashStep}
              clashRoutes={clashRoutes}
              clashRules={clashRules}
              connections={connections}
              fakeIpRecords={fakeIpRecords}
              clashInspectorTab={clashInspectorTab}
              onClashInspectorTabChange={setClashInspectorTab}
              onLaunchClashPacket={handleLaunchClashPacket}
              onSelectClashStep={(idx) => {
                setIsPlaying(false);
                setClashStep(idx);
              }}
              onClearClashHistory={() => {
                setConnections([]);
                setFakeIpRecords([]);
              }}
              playbackMode={playbackMode}
              onPlaybackModeChange={handlePlaybackModeChange}
              isPlaying={isPlaying}
              onTogglePlay={handleTogglePlay}
              onStepDelta={handleStepDelta}
              onReplay={handleReplay}
              drawerArticle={drawerArticle}
              onInspectTopic={handleInspectTopic}
              onInspectRoute={handleInspectRoute}
              packetWorkbenchTab={packetWorkbenchTab}
              onPacketWorkbenchTabChange={setPacketWorkbenchTab}
              onOpenPacketWorkbench={handleOpenPacketWorkbench}
              packetWorkbenchRef={packetWorkbenchRef}
              currentPacketFrame={currentPacketFrame}
              prevPacketFrame={prevPacketFrame}
            />
          )}
        </main>
      )}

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
