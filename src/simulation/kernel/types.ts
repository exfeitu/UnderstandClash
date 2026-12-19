import type { MultiOverlayTarget } from '../lifecycle3d/types';

export type KernelCrossingModeId =
  | 'direct'
  | 'system_proxy'
  | 'clash_tun'
  | 'ngrok_reverse'
  | 'all_on_conflict';

export type KernelStratum = 'user' | 'kernel' | 'hardware';

export type KernelNodeId =
  | 'app'
  | 'clash'
  | 'tailscale'
  | 'ngrok'
  | 'local_srv'
  | 'k_socket'
  | 'k_route'
  | 'k_lo'
  | 'k_utun'
  | 'k_tailscale0'
  | 'k_arp'
  | 'nic_wifi'
  | 'nic_eth';

export type CrossingTone = 'sky' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'teal';

export type CrossingDirection = 'down' | 'up' | 'internal';

export interface KernelNodeSpec {
  id: KernelNodeId;
  stratum: KernelStratum;
  title: string;
  subtitle: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SkBuffMetadata {
  inIf: string;
  outIf: string;
  markLabel: string;
  markSafe: boolean;
  payloadState: string;
  packetBytes: number;
  mtuLimit: number;
  crossingsSoFar: number;
}

export interface KernelCrossingStep {
  id: string;
  plane: 'control' | 'data';
  from: KernelNodeId;
  to: KernelNodeId;
  crossesBoundary: boolean;
  direction: CrossingDirection;
  gateLabel: string;
  title: string;
  detail: string;
  tone: CrossingTone;
  isLoopHop?: boolean;
  writesFakeIpLedger?: boolean;
  readsFakeIpLedger?: boolean;
  matchedRouteRule?: string;
  skBuff: SkBuffMetadata;
}

export interface FakeIpLedgerEntry {
  fakeIp: string;
  domain: string;
  status: 'inactive' | 'written' | 'resolved';
}

export interface KernelRouteRow {
  prefix: string;
  maskBits: number;
  outIf: string;
  owner: string;
  status: 'idle' | 'matched' | 'bypassed' | 'loop_trap';
}

export interface KernelCrossingOptions {
  mode: KernelCrossingModeId;
  /** True = Clash/Tailscale outbound sockets carry fwmark / SO_BINDTODEVICE to skip TUN */
  antiLoopEnabled: boolean;
  /** True = include DNS Fake-IP control plane steps before data plane */
  fakeIpEnabled: boolean;
  /** For system_proxy mode: whether app reads HTTP_PROXY / system proxy settings */
  appHonorsSystemProxy: boolean;
  /** For all_on_conflict mode: destination target */
  overlayTarget: MultiOverlayTarget;
  /** For all_on_conflict mode: whether Clash rules/TUN exclude Tailscale & LAN */
  clashBypassOverlays: boolean;
  /** For direct mode: LAN NAS (eth0) vs public internet (wlan0) */
  directLanTarget?: boolean;
}

export interface KernelCrossingPlan {
  mode: KernelCrossingModeId;
  modeTitle: string;
  trajectoryShapeLabel: string;
  summary: string;
  verdictTone: 'emerald' | 'amber' | 'rose' | 'sky';
  verdictTitle: string;
  verdictDetail: string;
  hasRoutingLoop: boolean;
  mtuWarning: boolean;
  totalDataCrossings: number;
  totalControlCrossings: number;
  steps: KernelCrossingStep[];
  fakeIpLedger: FakeIpLedgerEntry | null;
  routeTable: KernelRouteRow[];
  activeNodes: KernelNodeId[];
}
