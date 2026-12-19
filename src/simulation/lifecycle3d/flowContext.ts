import {
  evaluateMutatedPacket,
  isValidIpAddress,
  isValidIpv4,
  isValidIpv6,
  type PacketDraft,
} from '../packetEngine';
import { matchesRoute } from '../dualNicEngine';
import {
  createDefaultTopologyState,
  DEFAULT_PC_CLASH_RULES,
  findFamousWebsite,
  matchPcClashRule,
} from '../networkSandbox';
import type { ClashConfig, DualNicConfig } from '../types';
import type {
  Device3DId,
  Device3DSpec,
  Lifecycle3DPlan,
  LifecycleSandboxContext,
  LifecycleStage3D,
  PacketIntervention,
  Scenario3DId,
} from './types';
import { DEVICES_3D } from './devices';
import { SCENARIOS_3D, isInterventionModified } from './scenarios';

export function makeDraft(
  intervention: PacketIntervention,
  overrides: Partial<PacketDraft>
): PacketDraft {
  const defaultHasEth = overrides.hasEthernet ?? true;
  const resolvedHasEth =
    intervention.hasEthernetOverride === 'force_eth'
      ? true
      : intervention.hasEthernetOverride === 'force_raw_tun'
        ? false
        : defaultHasEth;

  return {
    hasEthernet: resolvedHasEth,
    srcMac: overrides.srcMac ?? 'a4:83:e7:11:22:33',
    dstMac: overrides.dstMac ?? 'c0:56:27:aa:bb:01',
    srcIp: overrides.srcIp ?? intervention.srcIp,
    dstIp: overrides.dstIp ?? intervention.dstIp,
    ttl: overrides.ttl ?? intervention.ttl,
    protocol: overrides.protocol ?? intervention.protocol,
    srcPort: overrides.srcPort ?? intervention.srcPort,
    dstPort: overrides.dstPort ?? intervention.dstPort,
    seqNum: overrides.seqNum ?? 42000,
    ackNum: overrides.ackNum ?? 1,
    tcpFlags: overrides.tcpFlags ?? intervention.tcpFlags,
    l7Type: overrides.l7Type ?? 'TLS_CLIENT_HELLO',
    domain: overrides.domain ?? intervention.domain,
    corruptChecksum: overrides.corruptChecksum ?? intervention.corruptChecksum,
    socketBoundToPhysNic: overrides.socketBoundToPhysNic ?? intervention.socketBoundToPhysNic,
    kernelNote: overrides.kernelNote,
  };
}

export function createFlowContext(
  scenarioId: Scenario3DId,
  intervention: PacketIntervention,
  dualConfig: DualNicConfig,
  clashConfig: ClashConfig,
  sandbox?: LifecycleSandboxContext
) {
  const scenario = SCENARIOS_3D[scenarioId];
  const intervened = isInterventionModified(scenarioId, intervention);
  const topology = sandbox?.topology ?? createDefaultTopologyState();
  const clashRules = sandbox?.clashRules ?? DEFAULT_PC_CLASH_RULES;
  const allDevices: Record<string, Device3DSpec> = { ...DEVICES_3D };
  for (const cd of topology.customDevices) {
    allDevices[cd.id] = cd;
  }

  const sourceDeviceId: Device3DId =
    sandbox?.sourceDeviceId && allDevices[sandbox.sourceDeviceId]
      ? sandbox.sourceDeviceId
      : 'pc-host';
  const sourceDev = allDevices[sourceDeviceId] ?? DEVICES_3D['pc-host'];
  const sourceLabel = sourceDev.shortLabel;
  const pcLanIp =
    topology.deviceConfigs[sourceDeviceId]?.ipAddress ||
    (sourceDeviceId === 'pc-host' ? '192.168.1.105' : intervention.srcIp);

  const tunEnabled = sandbox?.tunEnabled ?? clashConfig.inboundMode === 'tun';
  const fakeIpEnabled = sandbox?.fakeIpEnabled ?? clashConfig.dnsMode === 'fake_ip';
  const cdnCacheHit =
    sandbox?.cdnCacheHit ?? topology.deviceConfigs['cdn-edge']?.cdnCacheHit ?? true;

  const validDstV4 = isValidIpv4(intervention.dstIp);
  const validDstV6 = isValidIpv6(intervention.dstIp);
  const validDst = isValidIpAddress(intervention.dstIp);
  const site = findFamousWebsite(intervention.domain);
  const isLanNasDst =
    (validDstV4 && matchesRoute(intervention.dstIp, '192.168.50.0', 24)) || Boolean(site?.isLan);
  const isDnsDst = validDstV4 && (intervention.dstIp === '223.5.5.5' || intervention.dstPort === 53);
  const isFakeIpDst = validDstV4 && matchesRoute(intervention.dstIp, '198.18.0.0', 16);

  const ruleMatch = matchPcClashRule(intervention.domain || intervention.dstIp, clashRules);

  const l7Kind: PacketDraft['l7Type'] = intervention.tcpFlags.rst
    ? 'TCP_CONTROL_ONLY'
    : isDnsDst
      ? 'DNS_QUERY'
      : 'TLS_CLIENT_HELLO';

  const evalDraft = makeDraft(intervention, {
    hasEthernet: scenario.mode === 'dual-nic',
    ipVersion: validDstV6 || scenarioId === 'ipv6_direct_global' ? 6 : 4,
    l7Type: l7Kind,
  });
  const verdict = evaluateMutatedPacket(scenario.mode, evalDraft, dualConfig, clashConfig);

  const stages: LifecycleStage3D[] = [];
  const pushStage = (s: Omit<LifecycleStage3D, 'index'>) => {
    stages.push({ ...s, index: stages.length });
  };

  const tailscaleDerpFallback = sandbox?.tailscaleDerpFallback ?? false;
  const clashBypassOverlays = sandbox?.clashBypassOverlays ?? true;

  function finish(): Lifecycle3DPlan {
    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  return {
    scenarioId,
    intervention,
    sandbox,
    scenario,
    intervened,
    topology,
    allDevices,
    sourceDeviceId,
    sourceLabel,
    pcLanIp,
    tunEnabled,
    fakeIpEnabled,
    cdnCacheHit,
    validDstV6,
    validDst,
    site,
    isLanNasDst,
    isDnsDst,
    isFakeIpDst,
    ruleMatch,
    l7Kind,
    pushStage,
    tailscaleDerpFallback,
    clashBypassOverlays,
    finish,
  };
}

export type FlowContext = ReturnType<typeof createFlowContext>;

function buildLinksFromStages(
  stages: LifecycleStage3D[]
): Array<{ from: Device3DId; to: Device3DId; tone: LifecycleStage3D['tone'] }> {
  const links: Array<{ from: Device3DId; to: Device3DId; tone: LifecycleStage3D['tone'] }> = [];
  for (let i = 0; i < stages.length - 1; i++) {
    if (stages[i].deviceId === stages[i + 1].deviceId) continue;
    links.push({
      from: stages[i].deviceId,
      to: stages[i + 1].deviceId,
      tone: stages[i + 1].tone,
    });
  }
  return links;
}
