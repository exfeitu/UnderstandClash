import type { RefObject } from 'react';
import { ClashControls } from './clash/ClashControls';
import { ClashInspector } from './clash/ClashInspector';
import { ClashTopology } from './clash/ClashTopology';
import { DualNicControls } from './dualNic/DualNicControls';
import { DualNicInspector } from './dualNic/DualNicInspector';
import { DualNicTopology } from './dualNic/DualNicTopology';
import { GuidedLabBar } from './GuidedLabBar';
import { PacketLabInspector, type PacketWorkbenchTab } from './packet/PacketLabInspector';
import { StepController } from './StepController';
import { SOURCE_CODE_DEEP_DIVES } from '../../knowledge/clashSourceCode';
import {
  CLASH_GUIDED_LABS,
  DUAL_NIC_GUIDED_LABS,
  KNOWLEDGE_BASE,
  getPacketXRay,
  type GuidedExperiment,
  type KnowledgeArticle,
  type KnowledgeTopicId,
} from '../../knowledge/networkKnowledge';
import type { EncodedPacketFrame } from '../../simulation/packetEngine';
import type {
  ClashConfig,
  ClashConnectionRecord,
  ClashRuleItem,
  ClashScenarioId,
  ClashSimulationResult,
  DualNicConfig,
  DualNicScenarioId,
  DualNicSimulationResult,
  FakeIpRecord,
  LabMode,
  RouteEntry,
} from '../../simulation/types';

export type ClashInspectorTab = 'connections' | 'dns' | 'rules' | 'routes';

export function computeLiveStatusNote(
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

interface Interactive2DLabViewProps {
  mode: LabMode;
  onModeChange: (nextMode: LabMode) => void;
  activeLabId: string | null;
  onRunGuidedLab: (lab: GuidedExperiment) => void;
  dualConfig: DualNicConfig;
  onDualConfigChange: (next: DualNicConfig) => void;
  dualSim: DualNicSimulationResult | null;
  dualStep: number;
  dualRoutes: RouteEntry[];
  onLaunchDualPacket: (scenarioId: DualNicScenarioId) => void;
  onSelectDualStep: (idx: number) => void;
  clashConfig: ClashConfig;
  onClashConfigChange: (next: ClashConfig) => void;
  clashSim: ClashSimulationResult | null;
  clashStep: number;
  clashRoutes: RouteEntry[];
  clashRules: ClashRuleItem[];
  connections: ClashConnectionRecord[];
  fakeIpRecords: FakeIpRecord[];
  clashInspectorTab: ClashInspectorTab;
  onClashInspectorTabChange: (tab: ClashInspectorTab) => void;
  onLaunchClashPacket: (scenarioId: ClashScenarioId) => void;
  onSelectClashStep: (idx: number) => void;
  onClearClashHistory: () => void;
  playbackMode: 'auto' | 'step';
  onPlaybackModeChange: (next: 'auto' | 'step') => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onStepDelta: (delta: number) => void;
  onReplay: () => void;
  drawerArticle: KnowledgeArticle | null;
  onInspectTopic: (topicId: KnowledgeTopicId, tab?: 'beginner' | 'code') => void;
  onInspectRoute: (route: RouteEntry) => void;
  packetWorkbenchTab: PacketWorkbenchTab;
  onPacketWorkbenchTabChange: (tab: PacketWorkbenchTab) => void;
  onOpenPacketWorkbench: (tab: PacketWorkbenchTab) => void;
  packetWorkbenchRef: RefObject<HTMLDivElement | null>;
  currentPacketFrame: EncodedPacketFrame | null;
  prevPacketFrame: EncodedPacketFrame | null;
}

export function Interactive2DLabView({
  mode,
  onModeChange,
  activeLabId,
  onRunGuidedLab,
  dualConfig,
  onDualConfigChange,
  dualSim,
  dualStep,
  dualRoutes,
  onLaunchDualPacket,
  onSelectDualStep,
  clashConfig,
  onClashConfigChange,
  clashSim,
  clashStep,
  clashRoutes,
  clashRules,
  connections,
  fakeIpRecords,
  clashInspectorTab,
  onClashInspectorTabChange,
  onLaunchClashPacket,
  onSelectClashStep,
  onClearClashHistory,
  playbackMode,
  onPlaybackModeChange,
  isPlaying,
  onTogglePlay,
  onStepDelta,
  onReplay,
  drawerArticle,
  onInspectTopic,
  onInspectRoute,
  packetWorkbenchTab,
  onPacketWorkbenchTabChange,
  onOpenPacketWorkbench,
  packetWorkbenchRef,
  currentPacketFrame,
  prevPacketFrame,
}: Interactive2DLabViewProps) {
  const activeTotalSteps =
    mode === 'dual-nic' ? (dualSim?.hops.length ?? 0) : (clashSim?.hops.length ?? 0);
  const activeStep = mode === 'dual-nic' ? dualStep : clashStep;
  const activeHop = mode === 'dual-nic' ? dualSim?.hops[dualStep] : clashSim?.hops[clashStep];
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

  return (
    <div className="space-y-4">
      {/* Lab Sub-Mode Switcher (Dual-NIC vs Clash Core) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            交互式网络底层与 Clash / Mihomo 原理实验室
          </h2>
          <p className="text-xs text-slate-500">
            配合九大知识阶段动手验证：点击拓扑节点或规则即可展开小白原理与 Go 核心源码剖析。
          </p>
        </div>
        <div
          role="tablist"
          aria-label="实验室模式切换"
          className="grid w-full grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-1 sm:flex sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'dual-nic'}
            onClick={() => onModeChange('dual-nic')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'dual-nic'
                ? 'bg-white text-sky-700 shadow-xs ring-1 ring-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            模式一：物理双网卡与纯净内网
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'clash'}
            onClick={() => onModeChange('clash')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'clash'
                ? 'bg-white text-violet-700 shadow-xs ring-1 ring-violet-200'
                : 'text-slate-600 hover:text-slate-900'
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
        onSelectLab={onRunGuidedLab}
        onOpenQuickGuide={onInspectTopic}
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4">
          {mode === 'dual-nic' ? (
            <DualNicControls
              config={dualConfig}
              onChangeConfig={onDualConfigChange}
              activeScenario={dualSim?.scenarioId ?? null}
              onLaunchPacket={onLaunchDualPacket}
              onInspectTopic={onInspectTopic}
            />
          ) : (
            <ClashControls
              config={clashConfig}
              onChangeConfig={onClashConfigChange}
              activeScenario={clashSim?.scenarioId ?? null}
              onLaunchPacket={onLaunchClashPacket}
              onInspectTopic={onInspectTopic}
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
              onInspectTopic={onInspectTopic}
            />
          ) : (
            <ClashTopology
              config={clashConfig}
              simulation={clashSim}
              currentStep={clashStep}
              selectedTopicId={drawerArticle?.id ?? null}
              onInspectTopic={onInspectTopic}
            />
          )}

          <StepController
            playbackMode={playbackMode}
            onPlaybackModeChange={onPlaybackModeChange}
            isPlaying={isPlaying}
            onTogglePlay={onTogglePlay}
            currentStep={activeStep}
            totalSteps={activeTotalSteps}
            onPrevStep={() => onStepDelta(-1)}
            onNextStep={() => onStepDelta(1)}
            onReplay={onReplay}
            activeHop={activeHop}
            scenarioName={activeScenarioName}
            packetXRay={packetXRay}
            currentNodeTitle={activeNodeArticle?.title.split(' (')[0]}
            hasSourceCode={Boolean(
              activeNodeTopicId && SOURCE_CODE_DEEP_DIVES[activeNodeTopicId]
            )}
            onInspectCurrentNode={
              activeNodeTopicId ? (tab) => onInspectTopic(activeNodeTopicId, tab) : undefined
            }
            onOpenPacketWorkbench={onOpenPacketWorkbench}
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
          onTabChange={onPacketWorkbenchTabChange}
          onLaunchDefaultPacket={() => {
            if (mode === 'dual-nic') {
              onLaunchDualPacket('baidu');
            } else {
              onLaunchClashPacket('chrome_google');
            }
          }}
        />
      </div>

      {mode === 'dual-nic' ? (
        <DualNicInspector
          routes={dualRoutes}
          simulation={dualSim}
          currentStep={dualStep}
          onSelectStep={onSelectDualStep}
          onInspectRoute={onInspectRoute}
          onInspectTopic={onInspectTopic}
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
          onSelectStep={onSelectClashStep}
          onClearHistory={onClearClashHistory}
          onInspectRoute={onInspectRoute}
          onInspectTopic={onInspectTopic}
          activeTab={clashInspectorTab}
          onTabChange={onClashInspectorTabChange}
        />
      )}
    </div>
  );
}
