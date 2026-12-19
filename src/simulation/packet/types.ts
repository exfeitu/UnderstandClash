import type { RouteEntry } from '../types';

export type PacketLayerId = 'L2' | 'L3' | 'L4' | 'L7';

export interface TcpFlagSet {
  syn: boolean;
  ack: boolean;
  psh: boolean;
  fin: boolean;
  rst: boolean;
}

export interface PacketField {
  id: string;
  layer: PacketLayerId;
  name: string;
  valueDisplay: string;
  byteStart: number;
  byteLength: number;
  bitDetail?: string;
  explanation: string;
  editableKey?:
    | 'hasEthernet'
    | 'srcIp'
    | 'dstIp'
    | 'ttl'
    | 'protocol'
    | 'srcPort'
    | 'dstPort'
    | 'tcpFlags'
    | 'domain'
    | 'corruptChecksum';
}

export interface PacketLayerSummary {
  id: PacketLayerId;
  title: string;
  subtitle: string;
  byteStart: number;
  byteLength: number;
}

export interface PacketDraft {
  hasEthernet: boolean;
  ipVersion?: 4 | 6;
  srcMac: string;
  dstMac: string;
  srcIp: string;
  dstIp: string;
  ttl: number;
  protocol: 'TCP' | 'UDP';
  srcPort: number;
  dstPort: number;
  seqNum: number;
  ackNum: number;
  tcpFlags: TcpFlagSet;
  l7Type:
    | 'TLS_CLIENT_HELLO'
    | 'HTTP_CONNECT'
    | 'DNS_QUERY'
    | 'DNS_FAKEIP_REPLY'
    | 'DNS_REALIP_REPLY'
    | 'PROXY_ENCRYPTED'
    | 'RAW_GAME_DATA'
    | 'TCP_CONTROL_ONLY';
  domain: string;
  dnsAnswerIp?: string;
  dnsTtl?: number;
  corruptChecksum?: boolean;
  socketBoundToPhysNic?: boolean;
  kernelNote?: string;
}

export interface EncodedPacketFrame {
  draft: PacketDraft;
  bytes: number[];
  layers: PacketLayerSummary[];
  fields: PacketField[];
  ipv4ChecksumHex: string;
  ipv4ChecksumValid: boolean;
  summary: string;
}

export interface PacketFieldDiff {
  fieldId: string;
  fieldName: string;
  layer: PacketLayerId;
  before: string;
  after: string;
  reason: string;
}

export interface BitwiseRouteEvaluation {
  route: RouteEntry;
  dstBinary: string;
  routeBinary: string;
  matched: boolean;
  isWinner: boolean;
  reason: string;
}

export interface MutatedPacketVerdict {
  frame: EncodedPacketFrame;
  severity: 'ok' | 'proxy' | 'warn' | 'danger';
  headline: string;
  detail: string;
  routeEvaluations: BitwiseRouteEvaluation[];
  winningRoute: RouteEntry | null;
  clashRuleOutcome?: {
    matchedRule: string;
    policy: string;
    dnsLeakTriggered: boolean;
    fakeIpRestoredDomain?: string;
    steps: Array<{ rule: string; status: 'matched' | 'skipped' | 'paused_dns'; note: string }>;
  };
}
