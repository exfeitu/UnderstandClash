export type LabMode = 'dual-nic' | 'clash';

export type TrafficTone = 'wan' | 'lan' | 'proxy' | 'danger' | 'warn';

export interface RouteEntry {
  id: string;
  destination: string;
  netmask: string;
  prefixLength: number;
  gateway: string;
  interfaceIp: string;
  interfaceLabel: string;
  metric: number;
  source: string;
  isDangerous?: boolean;
  isTunInjected?: boolean;
  isPersistent?: boolean;
}

export interface SimulationAlert {
  severity: 'danger' | 'warn' | 'success' | 'info';
  title: string;
  message: string;
}

export type DualNicNodeId =
  | 'app'
  | 'route-engine'
  | 'nic-wifi'
  | 'nic-eth'
  | 'internet'
  | 'switch'
  | 'nas'
  | 'router'
  | 'subnet';

export interface DualNicConfig {
  wifiEnabled: boolean;
  ethGatewayEnabled: boolean;
  staticRouteEnabled: boolean;
  icsEnabled: boolean;
}

export type DualNicScenarioId = 'baidu' | 'nas' | 'subnet' | 'nas_to_internet';

export interface DualNicHop {
  stepIndex: number;
  phase: string;
  nodeId: DualNicNodeId;
  edgeFrom?: DualNicNodeId;
  edgeTo?: DualNicNodeId;
  tone: TrafficTone;
  packetLabel: string;
  title: string;
  explanation: string;
  matchedRouteId?: string;
  lpmDetail?: string;
  statusTag?: string;
}

export interface DualNicSimulationResult {
  scenarioId: DualNicScenarioId;
  scenarioName: string;
  targetDisplay: string;
  overallTone: TrafficTone;
  hops: DualNicHop[];
  matchedRouteId: string | null;
  lpmExplanation: string;
  alert?: SimulationAlert;
  outcomeSummary: string;
}

// --- Mode 2: Clash (Mihomo) Types ---

export type ClashInboundMode = 'system_proxy' | 'tun';
export type ClashDnsMode = 'real_ip' | 'fake_ip';

export interface ClashConfig {
  inboundMode: ClashInboundMode;
  dnsMode: ClashDnsMode;
  geoipBeforeDomain: boolean;
  geoipNoResolve: boolean;
  allowLan: boolean;
}

export type ClashScenarioId = 'chrome_google' | 'chrome_bilibili' | 'game_8888' | 'lan_device';

export type ClashNodeId =
  | 'chrome'
  | 'game'
  | 'lan-device'
  | 'os-stack'
  | 'tun-nic'
  | 'clash-inbound'
  | 'clash-dns'
  | 'clash-rules'
  | 'upstream-dns'
  | 'phys-nic'
  | 'direct-target'
  | 'proxy-server';

export type RuleEvalStatus = 'pending' | 'checking' | 'paused_dns' | 'skipped' | 'matched';

export interface ClashRuleItem {
  id: string;
  expression: string;
  policy: 'PROXY' | 'DIRECT';
  note: string;
  isGeoip?: boolean;
  hasNoResolve?: boolean;
}

export interface ClashRuleStepState {
  ruleId: string;
  status: RuleEvalStatus;
  detail: string;
}

export interface FakeIpRecord {
  fakeIp: string;
  domain: string;
  mode: 'Fake-IP' | 'Real-IP';
  upstreamStatus: string;
  realIp?: string;
  ttl: string;
  updatedAt: string;
}

export interface ClashConnectionRecord {
  id: string;
  timestamp: string;
  process: string;
  host: string;
  inbound: string;
  rule: string;
  chain: string;
  tone: TrafficTone;
  status: '已建立' | '已直连' | '已绕过' | '已拒绝';
}

export interface ClashHop {
  stepIndex: number;
  phase: string;
  nodeId: ClashNodeId;
  edgeFrom?: ClashNodeId;
  edgeTo?: ClashNodeId;
  isAntiLoopEdge?: boolean;
  isDnsLeakEdge?: boolean;
  tone: TrafficTone;
  packetLabel: string;
  title: string;
  explanation: string;
  matchedRouteId?: string;
  lpmDetail?: string;
  ruleStates?: ClashRuleStepState[];
  fakeIpEntry?: FakeIpRecord;
  showAntiLoopCallout?: boolean;
}

export interface ClashSimulationResult {
  scenarioId: ClashScenarioId;
  scenarioName: string;
  targetDisplay: string;
  overallTone: TrafficTone;
  hops: ClashHop[];
  rules: ClashRuleItem[];
  matchedRouteId: string | null;
  lpmExplanation: string;
  alert?: SimulationAlert;
  connectionRecord: ClashConnectionRecord;
  outcomeSummary: string;
}
