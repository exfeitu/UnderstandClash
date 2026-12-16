import { buildClashRouteTable, buildClashRules } from './clashEngine';
import { buildDualNicRouteTable, findBestRoute, ipToInt, matchesRoute } from './dualNicEngine';
import type {
  ClashConfig,
  ClashHop,
  ClashScenarioId,
  DualNicConfig,
  DualNicHop,
  DualNicScenarioId,
  LabMode,
  RouteEntry,
} from './types';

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

export function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => {
    if (!/^\d{1,3}$/.test(p)) return false;
    const n = Number(p);
    return n >= 0 && n <= 255;
  });
}

export function isValidIpv6(ip: string): boolean {
  const clean = ip.trim();
  if (!clean.includes(':')) return false;
  const doubleColons = clean.split('::');
  if (doubleColons.length > 2) return false;
  const left = doubleColons[0] ? doubleColons[0].split(':') : [];
  const right = doubleColons[1] ? doubleColons[1].split(':') : [];
  const allGroups = [...left, ...right];
  if (doubleColons.length === 1 && allGroups.length !== 8) return false;
  if (doubleColons.length === 2 && allGroups.length >= 8) return false;
  return allGroups.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g));
}

export function isValidIpAddress(ip: string): boolean {
  return isValidIpv4(ip) || isValidIpv6(ip);
}

export function parseIpv4Bytes(ip: string): [number, number, number, number] {
  if (!isValidIpv4(ip)) return [0, 0, 0, 0];
  const parts = ip.trim().split('.').map(Number);
  return [parts[0], parts[1], parts[2], parts[3]];
}

/**
 * Parses a standard RFC 4291 IPv6 address (supporting `::` zero compression) into 16 exact wire bytes.
 */
export function parseIpv6Bytes(ip: string): number[] {
  if (!isValidIpv6(ip)) return new Array(16).fill(0);
  const clean = ip.trim();
  const [leftStr, rightStr] = clean.split('::');
  const left = leftStr ? leftStr.split(':') : [];
  const right = rightStr !== undefined ? (rightStr ? rightStr.split(':') : []) : [];
  const missing = 8 - left.length - right.length;
  const fullGroups =
    rightStr !== undefined
      ? [...left, ...new Array(Math.max(0, missing)).fill('0'), ...right]
      : left;
  const out: number[] = [];
  for (let i = 0; i < 8; i++) {
    const val = Number.parseInt(fullGroups[i] || '0', 16) & 0xffff;
    out.push((val >>> 8) & 0xff, val & 0xff);
  }
  return out;
}

export function parseMacBytes(mac: string): number[] {
  const parts = mac.split(':').map((h) => Number.parseInt(h, 16));
  if (parts.length !== 6 || parts.some((n) => Number.isNaN(n))) {
    return [0x00, 0x11, 0x22, 0x33, 0x44, 0x55];
  }
  return parts.map((n) => n & 0xff);
}

export function ipToBinaryDotted(ip: string): string {
  const bytes = parseIpv4Bytes(ip);
  return bytes.map((b) => b.toString(2).padStart(8, '0')).join('.');
}

export function byteToHex(b: number): string {
  return (b & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

export function byteToAscii(b: number): string {
  return b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
}

export interface ByteCharToken {
  label: string;
  kind: 'printable' | 'space' | 'control' | 'binary';
  description: string;
}

export function formatByteAsCharToken(b: number): ByteCharToken {
  const v = b & 0xff;
  if (v === 0x20) {
    return { label: '␣', kind: 'space', description: '空格 (0x20)' };
  }
  if (v === 0x0d) {
    return { label: '\\r', kind: 'control', description: '回车 CR (0x0D)' };
  }
  if (v === 0x0a) {
    return { label: '\\n', kind: 'control', description: '换行 LF (0x0A)' };
  }
  if (v === 0x09) {
    return { label: '\\t', kind: 'control', description: '制表符 TAB (0x09)' };
  }
  if (v >= 0x21 && v <= 0x7e) {
    const ch = String.fromCharCode(v);
    return { label: ch, kind: 'printable', description: `ASCII '${ch}' (0x${byteToHex(v)})` };
  }
  return { label: '·', kind: 'binary', description: `非可见二进制字节 (0x${byteToHex(v)})` };
}

export function encodeTcpFlagsByte(flags: TcpFlagSet): number {
  let val = 0;
  if (flags.fin) val |= 0x01;
  if (flags.syn) val |= 0x02;
  if (flags.rst) val |= 0x04;
  if (flags.psh) val |= 0x08;
  if (flags.ack) val |= 0x10;
  return val;
}

export function formatTcpFlags(flags: TcpFlagSet): string {
  const active: string[] = [];
  if (flags.syn) active.push('SYN');
  if (flags.ack) active.push('ACK');
  if (flags.psh) active.push('PSH');
  if (flags.fin) active.push('FIN');
  if (flags.rst) active.push('RST');
  const hex = `0x${byteToHex(encodeTcpFlagsByte(flags))}`;
  return active.length > 0 ? `${active.join('+')} (${hex})` : `NONE (${hex})`;
}

/**
 * RFC 1071 standard 16-bit one's complement IPv4 header checksum.
 * Expects a 20-byte IPv4 header (checksum bytes at index 10..11 ignored during calculation).
 */
export function computeIpv4Checksum(header20: number[]): number {
  let sum = 0;
  for (let i = 0; i < 20; i += 2) {
    if (i === 10) continue; // skip checksum field itself
    const word = ((header20[i] & 0xff) << 8) | (header20[i + 1] & 0xff);
    sum += word;
    while (sum > 0xffff) {
      sum = (sum & 0xffff) + (sum >>> 16);
    }
  }
  return (~sum) & 0xffff;
}

export function verifyIpv4Checksum(header20: number[]): boolean {
  let sum = 0;
  for (let i = 0; i < 20; i += 2) {
    const word = ((header20[i] & 0xff) << 8) | (header20[i + 1] & 0xff);
    sum += word;
    while (sum > 0xffff) {
      sum = (sum & 0xffff) + (sum >>> 16);
    }
  }
  return (sum & 0xffff) === 0xffff;
}

function encodeAsciiBytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out.push(code <= 0x7f ? code : 0x3f);
  }
  return out;
}

function encodeDnsQname(domain: string): number[] {
  const clean = domain.trim().replace(/\.$/, '') || 'example.com';
  const out: number[] = [];
  for (const label of clean.split('.')) {
    const bytes = encodeAsciiBytes(label.slice(0, 63));
    out.push(bytes.length, ...bytes);
  }
  out.push(0x00);
  return out;
}

function buildL7Payload(draft: PacketDraft): {
  bytes: number[];
  title: string;
  fields: Array<Omit<PacketField, 'byteStart'> & { relStart: number }>;
} {
  const domain = draft.domain.trim() || 'google.com';

  if (draft.l7Type === 'TCP_CONTROL_ONLY') {
    return {
      bytes: [],
      title: '无应用层载荷（纯 TCP 控制报文）',
      fields: [],
    };
  }

  if (draft.l7Type === 'DNS_QUERY' || draft.l7Type === 'DNS_FAKEIP_REPLY' || draft.l7Type === 'DNS_REALIP_REPLY') {
    const isReply = draft.l7Type !== 'DNS_QUERY';
    const qname = encodeDnsQname(domain);
    const bytes: number[] = [
      0x4a, 0x1c, // Transaction ID
      isReply ? 0x81 : 0x01, isReply ? 0x80 : 0x00, // Flags
      0x00, 0x01, // QDCOUNT = 1
      0x00, isReply ? 0x01 : 0x00, // ANCOUNT
      0x00, 0x00, // NSCOUNT
      0x00, 0x00, // ARCOUNT
      ...qname,
      0x00, 0x01, // QTYPE = A
      0x00, 0x01, // QCLASS = IN
    ];

    const fields: Array<Omit<PacketField, 'byteStart'> & { relStart: number }> = [
      {
        id: 'l7.dnsHeader',
        layer: 'L7',
        name: 'DNS 头部 (ID & Flags)',
        valueDisplay: isReply ? 'ID 0x4A1C · QR=1 响应 (NOERROR)' : 'ID 0x4A1C · QR=0 标准递归查询',
        relStart: 0,
        byteLength: 12,
        bitDetail: isReply ? 'Flags=0x8180 (QR=1 Response, RD=1, RA=1)' : 'Flags=0x0100 (QR=0 Query, RD=1)',
        explanation: isReply
          ? 'DNS 响应头部标记 QR=1，ANCOUNT=1 表示携带 1 条 A 记录答案。'
          : '客户端发往 DNS 53 端口的标准明文查询报文；如果发往公网/ISP DNS，域名将以明文暴露。',
      },
      {
        id: 'l7.domain',
        layer: 'L7',
        name: 'DNS 查询域名 (QNAME)',
        valueDisplay: `${domain} (Type A / IN)`,
        relStart: 12,
        byteLength: qname.length + 4,
        explanation: 'DNS 协议用“长度前缀 + ASCII 字符”编码域名（如 06 google 03 com 00），路由器/ISP/防火墙可直接读取。',
        editableKey: 'domain',
      },
    ];

    if (isReply) {
      const answerIp = draft.dnsAnswerIp ?? (draft.l7Type === 'DNS_FAKEIP_REPLY' ? '198.18.0.11' : '142.250.190.46');
      const ttl = draft.dnsTtl ?? (draft.l7Type === 'DNS_FAKEIP_REPLY' ? 1 : 120);
      const ansStart = bytes.length;
      const ipBytes = parseIpv4Bytes(answerIp);
      bytes.push(
        0xc0, 0x0c, // Name pointer to offset 12
        0x00, 0x01, // Type A
        0x00, 0x01, // Class IN
        (ttl >>> 24) & 0xff, (ttl >>> 16) & 0xff, (ttl >>> 8) & 0xff, ttl & 0xff,
        0x00, 0x04, // RDLENGTH = 4
        ...ipBytes
      );
      fields.push({
        id: 'l7.dnsAnswer',
        layer: 'L7',
        name: draft.l7Type === 'DNS_FAKEIP_REPLY' ? 'DNS Answer (Fake-IP 假地址)' : 'DNS Answer (真实公网 IP)',
        valueDisplay: `A ${answerIp} (TTL=${ttl}s)`,
        relStart: ansStart,
        byteLength: 16,
        explanation:
          draft.l7Type === 'DNS_FAKEIP_REPLY'
            ? 'Clash 本地内存直接签发 198.18.0.x 假 IP（TTL=1s 防止系统长缓存），0ms 返回且绝不向上游泄露查询。'
            : '上游 DNS 返回的真实目标 IP 地址；在 Real-IP 模式下必须等待此次往返 (RTT) 完成才能建连。',
      });
    }

    return { bytes, title: isReply ? 'L7 DNS 响应报文 (UDP/53)' : 'L7 DNS 查询报文 (UDP/53)', fields };
  }

  if (draft.l7Type === 'HTTP_CONNECT') {
    const reqLine = `CONNECT ${domain}:${draft.dstPort === 7890 ? 443 : draft.dstPort} HTTP/1.1\r\n`;
    const hostLine = `Host: ${domain}\r\n\r\n`;
    const reqBytes = encodeAsciiBytes(reqLine);
    const hostBytes = encodeAsciiBytes(hostLine);
    return {
      bytes: [...reqBytes, ...hostBytes],
      title: 'L7 HTTP CONNECT 代理握手 (:7890)',
      fields: [
        {
          id: 'l7.httpMethod',
          layer: 'L7',
          name: 'HTTP CONNECT 请求行',
          valueDisplay: reqLine.trim(),
          relStart: 0,
          byteLength: reqBytes.length,
          explanation: '系统代理模式下，浏览器主动把真实目标域名明文写在 CONNECT 隧道请求中发给 Clash 本地端口 7890。',
          editableKey: 'domain',
        },
        {
          id: 'l7.domain',
          layer: 'L7',
          name: 'Host 头部',
          valueDisplay: hostLine.trim(),
          relStart: reqBytes.length,
          byteLength: hostBytes.length,
          explanation: 'Mihomo Mixed 入站嗅探首字节非 0x05 后走 HTTP 代理分支，直接提取此处域名进入规则匹配。',
          editableKey: 'domain',
        },
      ],
    };
  }

  if (draft.l7Type === 'PROXY_ENCRYPTED') {
    const sniBytes = encodeAsciiBytes('proxy-edge.example');
    const cipherPayload = [
      0x17, 0x03, 0x03, 0x00, 0x18,
      0x9f, 0x41, 0xc2, 0x7e, 0x18, 0xa4, 0x6d, 0x09,
      0x53, 0x8b, 0xe1, 0x2c, 0x77, 0xf0, 0x3a, 0x91,
      0x64, 0xbd, 0x08, 0x4c, 0xae, 0x15, 0x2f, 0x88,
    ];
    return {
      bytes: [...sniBytes, ...cipherPayload],
      title: 'L7 加密代理隧道 (TLS + AEAD 密文)',
      fields: [
        {
          id: 'l7.outerSni',
          layer: 'L7',
          name: '外层隧道伪装 SNI',
          valueDisplay: 'proxy-edge.example',
          relStart: 0,
          byteLength: sniBytes.length,
          explanation: '本地运营商与路由器只能看到连向海外代理节点 IP (203.0.113.88:443) 的外层 TLS 握手。',
        },
        {
          id: 'l7.domain',
          layer: 'L7',
          name: 'AEAD 密文载荷（内层携带真实域名）',
          valueDisplay: `加密封装 → 目标 ${domain}:443 (非 Fake-IP)`,
          relStart: sniBytes.length,
          byteLength: cipherPayload.length,
          explanation: `Clash 在出站前已从 Fake-IP 内存映射表还原出真实域名「${domain}」，加密后交给海外节点做远端无污染解析。`,
          editableKey: 'domain',
        },
      ],
    };
  }

  if (draft.l7Type === 'RAW_GAME_DATA') {
    const payload = [
      0x47, 0x41, 0x4d, 0x45, 0x01, 0x00, 0x00, 0x2a,
      0xde, 0xad, 0xbe, 0xef, 0x00, 0x10, 0x20, 0x30,
    ];
    return {
      bytes: payload,
      title: 'L7 游戏客户端原始二进制帧 (无域名)',
      fields: [
        {
          id: 'l7.gamePayload',
          layer: 'L7',
          name: '游戏二进制载荷',
          valueDisplay: 'MAGIC="GAME" · Seq=42 (16 bytes)',
          relStart: 0,
          byteLength: payload.length,
          explanation: '游戏客户端直接对纯 IP 8.8.8.8 通信，不携带 HTTP 代理头或 TLS SNI，在系统代理模式下会完全绕过 Clash。',
        },
      ],
    };
  }

  // Default: TLS ClientHello with real SNI extension bytes
  const sniAscii = encodeAsciiBytes(domain);
  const sniListLen = sniAscii.length + 3;
  const sniExtLen = sniListLen + 2;
  const headerBytes = [
    0x16, 0x03, 0x01, 0x00, (12 + sniExtLen) & 0xff, // TLS Record: Handshake, TLS 1.0 record ver
    0x01, 0x00, 0x00, (8 + sniExtLen) & 0xff, // Handshake: ClientHello
    0x03, 0x03, // Client Version: TLS 1.2/1.3 compat
  ];
  const extHeader = [
    0x00, 0x00, // Extension type: server_name (0)
    (sniExtLen >>> 8) & 0xff, sniExtLen & 0xff,
    (sniListLen >>> 8) & 0xff, sniListLen & 0xff,
    0x00, // Host name type = DNS hostname
    (sniAscii.length >>> 8) & 0xff, sniAscii.length & 0xff,
  ];
  return {
    bytes: [...headerBytes, ...extHeader, ...sniAscii],
    title: 'L7 TLS ClientHello (含明文 SNI 扩展)',
    fields: [
      {
        id: 'l7.tlsRecord',
        layer: 'L7',
        name: 'TLS Record & ClientHello 头部',
        valueDisplay: 'Handshake (0x16) · ClientHello (0x01)',
        relStart: 0,
        byteLength: headerBytes.length,
        bitDetail: 'ContentType=0x16 (Handshake), HandshakeType=0x01 (ClientHello)',
        explanation: 'HTTPS 建连的第一包明文握手，用于协商加密套件并携带 SNI 域名扩展。',
      },
      {
        id: 'l7.domain',
        layer: 'L7',
        name: 'TLS SNI 域名扩展 (server_name)',
        valueDisplay: domain,
        relStart: headerBytes.length,
        byteLength: extHeader.length + sniAscii.length,
        explanation: '即使 Fake-IP 映射丢失或走纯 IP，Mihomo 的 Sniffer 模块也能嗅探此处的明文 SNI 还原域名。',
        editableKey: 'domain',
      },
    ],
  };
}

/**
 * Encodes a PacketDraft into real wire bytes + byte-accurate protocol dissector fields + real RFC 1071 IPv4 checksum.
 */
export function encodePacketFrame(draft: PacketDraft): EncodedPacketFrame {
  const bytes: number[] = [];
  const layers: PacketLayerSummary[] = [];
  const fields: PacketField[] = [];

  const l7 = buildL7Payload(draft);
  const l4Length = draft.protocol === 'TCP' ? 20 : 8;
  const isIpv6 =
    draft.ipVersion === 6 ||
    draft.srcIp.includes(':') ||
    draft.dstIp.includes(':');
  const ipTotalLength = (isIpv6 ? 40 : 20) + l4Length + l7.bytes.length;

  // --- Layer 2: Ethernet II (14 bytes) when NOT on raw L3 TUN interface ---
  if (draft.hasEthernet) {
    const l2Start = bytes.length;
    const dstMacBytes = parseMacBytes(draft.dstMac);
    const srcMacBytes = parseMacBytes(draft.srcMac);
    const etherTypeBytes = isIpv6 ? [0x86, 0xdd] : [0x08, 0x00];
    bytes.push(...dstMacBytes, ...srcMacBytes, ...etherTypeBytes);

    layers.push({
      id: 'L2',
      title: 'L2 以太网帧头 (Ethernet II)',
      subtitle: isIpv6
        ? '14 Bytes · EtherType=0x86DD 标识载荷为 IPv6'
        : '14 Bytes · 决定物理链路的下一跳 MAC',
      byteStart: l2Start,
      byteLength: 14,
    });

    fields.push(
      {
        id: 'l2.dstMac',
        layer: 'L2',
        name: '目的 MAC (Dst MAC)',
        valueDisplay: draft.dstMac,
        byteStart: l2Start,
        byteLength: 6,
        explanation: isIpv6
          ? 'IPv6 不再使用 ARP 广播，而是通过 ICMPv6 NDP 邻居发现解析下一跳网关 MAC（跨跳依然每跳替换）。'
          : '同网段直连填目标设备 MAC（如 NAS），跨网段则填下一跳网关 MAC（如路由器）；每经过一跳路由器都会改写。',
      },
      {
        id: 'l2.srcMac',
        layer: 'L2',
        name: '源 MAC (Src MAC)',
        valueDisplay: draft.srcMac,
        byteStart: l2Start + 6,
        byteLength: 6,
        explanation: '当前发出该数据帧的物理网卡硬件地址（Wi-Fi 或有线以太网卡）。',
      },
      {
        id: 'l2.etherType',
        layer: 'L2',
        name: '以太网类型 (EtherType)',
        valueDisplay: isIpv6 ? '0x86DD (IPv6)' : '0x0800 (IPv4)',
        byteStart: l2Start + 12,
        byteLength: 2,
        explanation: isIpv6
          ? '0x86DD 告知网卡驱动与交换机：载荷内封装的是 128 位地址的 IPv6 数据包（IPv4 为 0x0800，ARP 为 0x0806）。'
          : '告知网卡驱动载荷内封装的是 IPv4 网络层数据包（0x0806 为 ARP，0x86DD 为 IPv6）。',
      }
    );
  }

  // --- Layer 3: IPv6 Fixed 40-byte Header (RFC 8200) OR IPv4 20-byte Header ---
  const l3Start = bytes.length;
  const ttlClamped = Math.max(0, Math.min(255, Math.round(draft.ttl)));
  const protoNum = draft.protocol === 'TCP' ? 6 : 17;
  let checksumValid = true;
  let ipv4ChecksumHex = 'N/A (IPv6 无 L3 校验和)';

  if (isIpv6) {
    const payloadLen = l4Length + l7.bytes.length;
    const srcV6Bytes = parseIpv6Bytes(draft.srcIp);
    const dstV6Bytes = parseIpv6Bytes(draft.dstIp);
    const v6Header: number[] = [
      0x60, 0x01, 0x23, 0x45, // Version=6 (0110) | Traffic Class=0 | Flow Label=0x12345
      (payloadLen >>> 8) & 0xff,
      payloadLen & 0xff,
      protoNum, // Next Header (6=TCP, 17=UDP)
      ttlClamped, // Hop Limit (replaces IPv4 TTL)
      ...srcV6Bytes,
      ...dstV6Bytes,
    ];
    bytes.push(...v6Header);

    layers.push({
      id: 'L3',
      title: draft.hasEthernet
        ? 'L3 网络层 (IPv6 · 定长 40 字节 · 无 NAT)'
        : 'L3 网络层 (Raw IPv6 · TUN 无以太网帧头)',
      subtitle: `40 Bytes 固定首部 · 128 位全球单播地址 · 取消 L3 校验和`,
      byteStart: l3Start,
      byteLength: 40,
    });

    fields.push(
      {
        id: 'l3.verIhl',
        layer: 'L3',
        name: '版本 / 流量类别 / 流标签 (Ver=6 · Flow Label)',
        valueDisplay: 'IPv6 (6) · TC=0 · Flow=0x12345',
        byteStart: l3Start,
        byteLength: 4,
        bitDetail: '高4位 0110 (IPv6) | 8位 Traffic Class | 20位 Flow Label（支持核心网无状态流控）',
        explanation: 'IPv6 彻底去掉了可变首部长度 (IHL) 和分片选项，固定为 40 字节，让硬件路由器以极高线速转发。',
        editableKey: 'hasEthernet',
      },
      {
        id: 'l3.totalLen',
        layer: 'L3',
        name: '净荷长度 (Payload Length)',
        valueDisplay: `${payloadLen} Bytes (不含 40B 首部)`,
        byteStart: l3Start + 4,
        byteLength: 2,
        explanation: '仅统计 IPv6 40 字节首部之后的传输层 + 应用层净荷长度（IPv4 的 Total Length 含首部）。',
      },
      {
        id: 'l3.protocol',
        layer: 'L3',
        name: '下一个首部 (Next Header)',
        valueDisplay: draft.protocol === 'TCP' ? '6 (TCP)' : '17 (UDP)',
        byteStart: l3Start + 6,
        byteLength: 1,
        explanation: '等价于 IPv4 的 Protocol 字段（0x06=TCP，0x11=UDP，0x3A=ICMPv6），也可串联扩展首部。',
        editableKey: 'protocol',
      },
      {
        id: 'l3.ttl',
        layer: 'L3',
        name: '跳数限制 (Hop Limit · 无 L3 校验和)',
        valueDisplay: `${ttlClamped} hops (减 1 无需重算校验和)`,
        byteStart: l3Start + 7,
        byteLength: 1,
        bitDetail: `0b${ttlClamped.toString(2).padStart(8, '0')} (${ttlClamped}) · IPv6 已废除 L3 校验和`,
        explanation: '等价于 IPv4 的 TTL，每经过一台三层路由器减 1；因为 IPv6 删除了 L3 校验和，路由器改完 Hop Limit 直接转发，无需重算 RFC 1071！',
        editableKey: 'ttl',
      },
      {
        id: 'l3.srcIp',
        layer: 'L3',
        name: '源 IPv6 地址 (128-bit Global Unicast)',
        valueDisplay: draft.srcIp,
        byteStart: l3Start + 8,
        byteLength: 16,
        bitDetail: `16 Bytes · 2000::/3 全球唯一公网单播地址（端到端零 NAT！）`,
        explanation: 'IPv6 拥有 2^128 个地址，连家庭电脑和 NAS 都能直接分到全球可路由公网 IPv6（经 SLAAC / DHCPv6-PD），过主路由器无需 SNAT 改写！',
        editableKey: 'srcIp',
      },
      {
        id: 'l3.dstIp',
        layer: 'L3',
        name: '目的 IPv6 地址 (128-bit Dst IPv6)',
        valueDisplay: draft.dstIp,
        byteStart: l3Start + 24,
        byteLength: 16,
        bitDetail: `16 Bytes · 按 128 位最长前缀匹配 (/64 · /48 · /32)`,
        explanation: '全网 IPv6 核心路由器通过 128 位 LPM 查表转发；配合防火墙放行策略，公网设备可直接端到端访问家庭设备，无需内网穿透！',
        editableKey: 'dstIp',
      }
    );
  } else {
    const srcIpBytes = parseIpv4Bytes(draft.srcIp);
    const dstIpBytes = parseIpv4Bytes(draft.dstIp);

    const ipHeader: number[] = [
      0x45, // Version=4, IHL=5 (20 bytes)
      0x00, // DSCP / ECN
      (ipTotalLength >>> 8) & 0xff,
      ipTotalLength & 0xff,
      0x1a, 0x2b, // Identification
      0x40, 0x00, // Flags (DF=1) + Frag Offset
      ttlClamped,
      protoNum,
      0x00, 0x00, // Checksum placeholder
      ...srcIpBytes,
      ...dstIpBytes,
    ];

    const validChecksum = computeIpv4Checksum(ipHeader);
    const finalChecksum = draft.corruptChecksum ? (validChecksum ^ 0x00ff) & 0xffff : validChecksum;
    ipHeader[10] = (finalChecksum >>> 8) & 0xff;
    ipHeader[11] = finalChecksum & 0xff;
    checksumValid = verifyIpv4Checksum(ipHeader);
    ipv4ChecksumHex = `0x${finalChecksum.toString(16).toUpperCase().padStart(4, '0')}`;

    bytes.push(...ipHeader);

    const isLo0 = !draft.hasEthernet && (draft.srcIp === '127.0.0.1' || draft.dstIp === '127.0.0.1');
    const isTunLike =
      !draft.hasEthernet &&
      !isLo0 &&
      (draft.dstIp.startsWith('198.18.') ||
        draft.srcIp.startsWith('198.18.') ||
        draft.dstIp.startsWith('100.64.') ||
        draft.srcIp.startsWith('100.64.'));

    layers.push({
      id: 'L3',
      title: draft.hasEthernet
        ? 'L3 网络层 (IPv4)'
        : isLo0
          ? 'L3 网络层 (IPv4 · 回环接口 lo0 无以太网帧头)'
          : isTunLike
            ? 'L3 网络层 (Raw IPv4 · TUN 无以太网帧头)'
            : 'L3 网络层 (IPv4 · 尚未封装以太网 L2 帧头)',
      subtitle: `20 Bytes · 路由表 LPM 查表依据 · 总长 ${ipTotalLength}B`,
      byteStart: l3Start,
      byteLength: 20,
    });

    fields.push(
      {
        id: 'l3.verIhl',
        layer: 'L3',
        name: '版本与首部长度 (Ver / IHL)',
        valueDisplay: 'IPv4 (4) · IHL=5 (20 Bytes)',
        byteStart: l3Start,
        byteLength: 1,
        bitDetail: '高4位 0100 (IPv4) | 低4位 0101 (5 × 4 = 20B)',
        explanation: draft.hasEthernet
          ? '首字节 0x45 表示 IPv4 (4) 与 20 字节标准首部长度 (IHL=5)，位于 14 字节以太网帧头之后。'
          : isLo0
            ? '本机回环接口 lo0 (127.0.0.1) 不经过物理网卡，无需 14 字节以太网 MAC 帧头，直接从 IPv4 首字节 0x45 开始。'
            : isTunLike
              ? 'TUN 虚拟网卡是纯三层设备，内核直接从 0x45 开始读写原始 IPv4 包，不附带 14 字节以太网 MAC 头。'
              : '数据包尚在本机协议栈内，尚未交给物理网卡封装 14 字节以太网帧头，首字节 0x45 表示 IPv4 + 20B 首部。',
        editableKey: 'hasEthernet',
      },
      {
        id: 'l3.totalLen',
        layer: 'L3',
        name: 'IP 总长度 (Total Length)',
        valueDisplay: `${ipTotalLength} Bytes (0x${ipTotalLength.toString(16).toUpperCase().padStart(4, '0')})`,
        byteStart: l3Start + 2,
        byteLength: 2,
        explanation: '包含 IPv4 头部 (20B) + 传输层头部 + 应用层载荷的全部字节数。',
      },
      {
        id: 'l3.ttl',
        layer: 'L3',
        name: '生存时间 (TTL)',
        valueDisplay: `${ttlClamped} hops`,
        byteStart: l3Start + 8,
        byteLength: 1,
        bitDetail: `0b${ttlClamped.toString(2).padStart(8, '0')} (${ttlClamped})`,
        explanation: '每经过一个三层路由器必须减 1；减至 0 时路由器直接丢弃并回复 ICMP Time Exceeded，防止路由环路把包无限转发。',
        editableKey: 'ttl',
      },
      {
        id: 'l3.protocol',
        layer: 'L3',
        name: '上层协议号 (Protocol)',
        valueDisplay: draft.protocol === 'TCP' ? '6 (TCP)' : '17 (UDP)',
        byteStart: l3Start + 9,
        byteLength: 1,
        explanation: '告知操作系统协议栈或 Mihomo gVisor 网络栈：该把载荷交给 TCP (6) 还是 UDP (17) 处理。',
        editableKey: 'protocol',
      },
      {
        id: 'l3.checksum',
        layer: 'L3',
        name: 'IPv4 首部校验和 (Header Checksum)',
        valueDisplay: checksumValid ? `${ipv4ChecksumHex} (RFC 1071 校验通过)` : `${ipv4ChecksumHex} (校验错误!)`,
        byteStart: l3Start + 10,
        byteLength: 2,
        explanation: '基于 20 字节 IPv4 头部按 RFC 1071 反码求和实时计算；只要 TTL、源 IP 或目的 IP 被改写，路由器/NAT 必须重新计算校验和，否则接收端直接丢包。',
        editableKey: 'corruptChecksum',
      },
      {
        id: 'l3.srcIp',
        layer: 'L3',
        name: '源 IP 地址 (Src IP)',
        valueDisplay: draft.srcIp,
        byteStart: l3Start + 12,
        byteLength: 4,
        bitDetail: ipToBinaryDotted(draft.srcIp),
        explanation: '由操作系统根据出站网卡选定（Wi-Fi 为 192.168.1.105，有线为 192.168.50.100，TUN 为 198.18.0.1）；开启 ICS/NAT 转发时会被改写。',
        editableKey: 'srcIp',
      },
      {
        id: 'l3.dstIp',
        layer: 'L3',
        name: '目的 IP 地址 (Dst IP)',
        valueDisplay: draft.dstIp,
        byteStart: l3Start + 16,
        byteLength: 4,
        bitDetail: ipToBinaryDotted(draft.dstIp),
        explanation: '内核路由引擎执行最长前缀匹配 (LPM) 的唯一依据；Fake-IP 模式下此处是 198.18.0.x 假地址，出站前会被 Clash 替换为代理节点 IP。',
        editableKey: 'dstIp',
      }
    );
  }

  // --- Layer 4: TCP (20B) or UDP (8B) ---
  const l4Start = bytes.length;
  const srcPort = Math.max(1, Math.min(65535, Math.round(draft.srcPort)));
  const dstPort = Math.max(1, Math.min(65535, Math.round(draft.dstPort)));

  if (draft.protocol === 'TCP') {
    const flagsByte = encodeTcpFlagsByte(draft.tcpFlags);
    const seq = draft.seqNum >>> 0;
    const ack = draft.ackNum >>> 0;
    const tcpHeader: number[] = [
      (srcPort >>> 8) & 0xff, srcPort & 0xff,
      (dstPort >>> 8) & 0xff, dstPort & 0xff,
      (seq >>> 24) & 0xff, (seq >>> 16) & 0xff, (seq >>> 8) & 0xff, seq & 0xff,
      (ack >>> 24) & 0xff, (ack >>> 16) & 0xff, (ack >>> 8) & 0xff, ack & 0xff,
      0x50, // Data offset = 5 (20 bytes)
      flagsByte,
      0xfa, 0xf0, // Window = 64240
      0x7c, 0x31, // TCP checksum (symbolic)
      0x00, 0x00, // Urgent pointer
    ];
    bytes.push(...tcpHeader);

    layers.push({
      id: 'L4',
      title: 'L4 传输层 (TCP)',
      subtitle: `20 Bytes · :${srcPort} → :${dstPort} · ${formatTcpFlags(draft.tcpFlags)}`,
      byteStart: l4Start,
      byteLength: 20,
    });

    fields.push(
      {
        id: 'l4.srcPort',
        layer: 'L4',
        name: '源端口 (Src Port)',
        valueDisplay: String(srcPort),
        byteStart: l4Start,
        byteLength: 2,
        explanation: '操作系统分配的临时端口，用于区分本机上的不同进程与并发连接（四元组的一部分）。',
        editableKey: 'srcPort',
      },
      {
        id: 'l4.dstPort',
        layer: 'L4',
        name: '目的端口 (Dst Port)',
        valueDisplay: String(dstPort),
        byteStart: l4Start + 2,
        byteLength: 2,
        explanation: '标识目标服务（443=HTTPS/TLS，7890=Clash Mixed 入站，445=NAS SMB，22=SSH）。',
        editableKey: 'dstPort',
      },
      {
        id: 'l4.seqAck',
        layer: 'L4',
        name: '序列号 / 确认号 (Seq / Ack)',
        valueDisplay: `Seq=${seq} · Ack=${ack}`,
        byteStart: l4Start + 4,
        byteLength: 8,
        explanation: 'TCP 可靠传输与流重组的核心序号；Mihomo TUN 使用 gVisor 用户态 TCP 栈维护此状态机。',
      },
      {
        id: 'l4.flags',
        layer: 'L4',
        name: 'TCP 控制标志位 (Flags)',
        valueDisplay: formatTcpFlags(draft.tcpFlags),
        byteStart: l4Start + 13,
        byteLength: 1,
        bitDetail: `0b${flagsByte.toString(2).padStart(8, '0')} [CWR ECE URG ACK=${draft.tcpFlags.ack ? 1 : 0} PSH=${draft.tcpFlags.psh ? 1 : 0} RST=${draft.tcpFlags.rst ? 1 : 0} SYN=${draft.tcpFlags.syn ? 1 : 0} FIN=${draft.tcpFlags.fin ? 1 : 0}]`,
        explanation: 'SYN 发起三次握手，PSH+ACK 推送应用数据，RST 表示端口未监听或策略拒绝（例如 Allow LAN 关闭时拒绝局域网连接）。',
        editableKey: 'tcpFlags',
      }
    );
  } else {
    const udpLen = 8 + l7.bytes.length;
    const udpHeader: number[] = [
      (srcPort >>> 8) & 0xff, srcPort & 0xff,
      (dstPort >>> 8) & 0xff, dstPort & 0xff,
      (udpLen >>> 8) & 0xff, udpLen & 0xff,
      0x41, 0x9e,
    ];
    bytes.push(...udpHeader);

    layers.push({
      id: 'L4',
      title: 'L4 传输层 (UDP)',
      subtitle: `8 Bytes · :${srcPort} → :${dstPort} · 无连接报文`,
      byteStart: l4Start,
      byteLength: 8,
    });

    fields.push(
      {
        id: 'l4.srcPort',
        layer: 'L4',
        name: 'UDP 源端口 (Src Port)',
        valueDisplay: String(srcPort),
        byteStart: l4Start,
        byteLength: 2,
        explanation: '客户端 DNS 或游戏 UDP 套接字的本地监听端口。',
        editableKey: 'srcPort',
      },
      {
        id: 'l4.dstPort',
        layer: 'L4',
        name: 'UDP 目的端口 (Dst Port)',
        valueDisplay: String(dstPort),
        byteStart: l4Start + 2,
        byteLength: 2,
        explanation: '53 为标准 DNS 端口；Clash Fake-IP 会在本地 53 端口劫持 DNS UDP 查询并 0ms 签发假 IP。',
        editableKey: 'dstPort',
      },
      {
        id: 'l4.udpLen',
        layer: 'L4',
        name: 'UDP 报文长度 (Length)',
        valueDisplay: `${udpLen} Bytes`,
        byteStart: l4Start + 4,
        byteLength: 2,
        explanation: '8 字节 UDP 头部加上 DNS/游戏应用载荷长度。',
      }
    );
  }

  // --- Layer 7: Application Payload ---
  if (l7.bytes.length > 0) {
    const l7Start = bytes.length;
    bytes.push(...l7.bytes);
    layers.push({
      id: 'L7',
      title: l7.title,
      subtitle: `${l7.bytes.length} Bytes · 应用层协议载荷`,
      byteStart: l7Start,
      byteLength: l7.bytes.length,
    });
    for (const f of l7.fields) {
      fields.push({
        id: f.id,
        layer: f.layer,
        name: f.name,
        valueDisplay: f.valueDisplay,
        byteStart: l7Start + f.relStart,
        byteLength: f.byteLength,
        bitDetail: f.bitDetail,
        explanation: f.explanation,
        editableKey: f.editableKey,
      });
    }
  }

  const isV6 = draft.ipVersion === 6 || draft.srcIp.includes(':');
  const isLo0Summary = !draft.hasEthernet && (draft.srcIp === '127.0.0.1' || draft.dstIp === '127.0.0.1');
  const isTunSummary =
    !draft.hasEthernet &&
    !isLo0Summary &&
    (draft.dstIp.startsWith('198.18.') ||
      draft.srcIp.startsWith('198.18.') ||
      draft.dstIp.startsWith('100.64.') ||
      draft.srcIp.startsWith('100.64.'));
  const l2Tag = draft.hasEthernet
    ? isV6
      ? 'Eth+IPv6'
      : 'Eth+IPv4'
    : isLo0Summary
      ? 'Loopback lo0 IPv4'
      : isTunSummary
        ? isV6
          ? 'Raw TUN IPv6'
          : 'Raw TUN IPv4'
        : isV6
          ? 'Host IPv6 (No L2)'
          : 'Host IPv4 (No L2)';
  const summary = `${l2Tag} · ${draft.srcIp}:${srcPort} → ${draft.dstIp}:${dstPort} (${draft.protocol}, TTL=${ttlClamped}, ${bytes.length}B)`;

  return {
    draft,
    bytes,
    layers,
    fields,
    ipv4ChecksumHex,
    ipv4ChecksumValid: checksumValid,
    summary,
  };
}

const MAC = {
  WIFI_LAPTOP: 'a4:83:e7:11:22:33',
  WIFI_ROUTER: 'c0:56:27:aa:bb:01',
  ETH_LAPTOP: '00:e0:4c:50:10:00',
  NAS_HOST: '52:54:00:50:00:10',
  LAN_ROUTER: '00:11:22:50:00:01',
  SUBNET_SRV: '52:54:00:0a:00:05',
  LAN_PHONE: 'b8:27:eb:50:00:25',
};

/**
 * Generates the exact wire-level packet frame for any Dual-NIC simulation hop.
 */
export function buildDualNicHopPacket(
  scenarioId: DualNicScenarioId,
  hop: DualNicHop,
  config: DualNicConfig
): EncodedPacketFrame {
  const baseFlags: TcpFlagSet = { syn: false, ack: true, psh: true, fin: false, rst: false };
  const synFlags: TcpFlagSet = { syn: true, ack: false, psh: false, fin: false, rst: false };

  if (scenarioId === 'baidu') {
    const leaked = hop.nodeId === 'nic-eth' || hop.nodeId === 'switch' || hop.nodeId === 'router';
    const hasL2 = hop.nodeId !== 'app' && hop.nodeId !== 'route-engine';
    return encodePacketFrame({
      hasEthernet: hasL2,
      srcMac: leaked ? MAC.ETH_LAPTOP : MAC.WIFI_LAPTOP,
      dstMac: leaked ? MAC.LAN_ROUTER : MAC.WIFI_ROUTER,
      srcIp: leaked ? '192.168.50.100' : config.wifiEnabled ? '192.168.1.105' : '0.0.0.0',
      dstIp: '110.242.68.66',
      ttl: hop.nodeId === 'internet' || hop.nodeId === 'router' ? 63 : 64,
      protocol: 'TCP',
      srcPort: 52341,
      dstPort: 443,
      seqNum: 100420,
      ackNum: hop.stepIndex === 0 ? 0 : 88210,
      tcpFlags: hop.stepIndex === 0 ? synFlags : baseFlags,
      l7Type: 'TLS_CLIENT_HELLO',
      domain: 'baidu.com',
      kernelNote: hop.lpmDetail,
    });
  }

  if (scenarioId === 'nas') {
    const hasL2 = hop.nodeId !== 'app' && hop.nodeId !== 'route-engine';
    return encodePacketFrame({
      hasEthernet: hasL2,
      srcMac: MAC.ETH_LAPTOP,
      dstMac: MAC.NAS_HOST,
      srcIp: '192.168.50.100',
      dstIp: '192.168.50.10',
      ttl: 64, // Same L2 broadcast domain (On-link): TTL does NOT decrement!
      protocol: 'TCP',
      srcPort: 54102,
      dstPort: 445,
      seqNum: 204800,
      ackNum: 1024,
      tcpFlags: baseFlags,
      l7Type: 'TLS_CLIENT_HELLO',
      domain: 'nas.home.lan',
      kernelNote: 'On-link 二层直连：不经过路由器，TTL 保持 64 不减 1，目的 MAC 直接为 NAS 网卡。',
    });
  }

  if (scenarioId === 'subnet') {
    const wentWifi = hop.nodeId === 'nic-wifi' || hop.nodeId === 'internet';
    const passedRouter = hop.nodeId === 'router' || hop.nodeId === 'subnet';
    const hasL2 = hop.nodeId !== 'app' && hop.nodeId !== 'route-engine';
    return encodePacketFrame({
      hasEthernet: hasL2,
      srcMac: wentWifi ? MAC.WIFI_LAPTOP : passedRouter ? MAC.LAN_ROUTER : MAC.ETH_LAPTOP,
      dstMac: wentWifi ? MAC.WIFI_ROUTER : passedRouter ? MAC.SUBNET_SRV : MAC.LAN_ROUTER,
      srcIp: wentWifi ? '192.168.1.105' : '192.168.50.100',
      dstIp: '10.0.0.5',
      ttl: passedRouter || hop.nodeId === 'internet' ? 63 : 64,
      protocol: 'TCP',
      srcPort: 55218,
      dstPort: 22,
      seqNum: 330100,
      ackNum: 0,
      tcpFlags: synFlags,
      l7Type: 'TLS_CLIENT_HELLO',
      domain: 'lab-srv.10net.internal',
    });
  }

  // Scenario 4: nas_to_internet (Reverse flow + NAT/ICS rewrite!)
  const afterNat = hop.nodeId === 'nic-wifi' || hop.nodeId === 'internet';
  const hasL2 = hop.nodeId !== 'route-engine';
  return encodePacketFrame({
    hasEthernet: hasL2,
    srcMac: afterNat ? MAC.WIFI_LAPTOP : MAC.NAS_HOST,
    dstMac: afterNat ? MAC.WIFI_ROUTER : MAC.ETH_LAPTOP,
    srcIp: afterNat ? '192.168.1.105' : '192.168.50.10',
    dstIp: '110.242.68.66',
    ttl: afterNat ? 63 : 64,
    protocol: 'TCP',
    srcPort: afterNat ? 41205 : 54321,
    dstPort: 443,
    seqNum: 774100,
    ackNum: 0,
    tcpFlags: synFlags,
    l7Type: 'TLS_CLIENT_HELLO',
    domain: 'baidu.com',
    kernelNote: afterNat
      ? 'ICS/NAT 已将源 IP 从 192.168.50.10 伪装为 Wi-Fi 出口 192.168.1.105，TTL 减 1 并重算 IPv4 校验和！'
      : undefined,
  });
}

/**
 * Generates the exact wire-level packet frame for any Clash (Mihomo) simulation hop.
 */
export function buildClashHopPacket(
  scenarioId: ClashScenarioId,
  hop: ClashHop,
  config: ClashConfig
): EncodedPacketFrame {
  const isTun = config.inboundMode === 'tun';
  const isFakeIp = config.dnsMode === 'fake_ip';
  const pshAck: TcpFlagSet = { syn: false, ack: true, psh: true, fin: false, rst: false };
  const rstAck: TcpFlagSet = { syn: false, ack: true, psh: false, fin: false, rst: true };

  // DNS Leak or Upstream DNS hop (UDP/53)
  if (hop.nodeId === 'upstream-dns') {
    const domain = scenarioId === 'chrome_bilibili' ? 'bilibili.com' : 'google.com';
    const isLeak = Boolean(hop.isDnsLeakEdge);
    return encodePacketFrame({
      hasEthernet: true,
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_ROUTER,
      srcIp: '192.168.1.105',
      dstIp: '223.5.5.5',
      ttl: 64,
      protocol: 'UDP',
      srcPort: 53812,
      dstPort: 53,
      seqNum: 0,
      ackNum: 0,
      tcpFlags: { syn: false, ack: false, psh: false, fin: false, rst: false },
      l7Type: isLeak ? 'DNS_QUERY' : 'DNS_REALIP_REPLY',
      domain,
      dnsAnswerIp: scenarioId === 'chrome_bilibili' ? '119.3.70.188' : '142.250.190.46',
      dnsTtl: 120,
    });
  }

  // Clash Local DNS (Fake-IP 0ms reply)
  if (hop.nodeId === 'clash-dns') {
    const domain = scenarioId === 'chrome_bilibili' ? 'bilibili.com' : 'google.com';
    const fakeIp = scenarioId === 'chrome_bilibili' ? '198.18.0.12' : '198.18.0.11';
    const realIp = scenarioId === 'chrome_bilibili' ? '119.3.70.188' : '142.250.190.46';
    return encodePacketFrame({
      hasEthernet: false,
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_ROUTER,
      srcIp: '198.18.0.2',
      dstIp: '198.18.0.1',
      ttl: 64,
      protocol: 'UDP',
      srcPort: 53,
      dstPort: 56102,
      seqNum: 0,
      ackNum: 0,
      tcpFlags: { syn: false, ack: false, psh: false, fin: false, rst: false },
      l7Type: isFakeIp ? 'DNS_FAKEIP_REPLY' : 'DNS_REALIP_REPLY',
      domain,
      dnsAnswerIp: isFakeIp ? fakeIp : realIp,
      dnsTtl: isFakeIp ? 1 : 120,
    });
  }

  // LAN device Allow LAN scenario
  if (scenarioId === 'lan_device') {
    if (hop.nodeId === 'clash-inbound' && !config.allowLan) {
      return encodePacketFrame({
        hasEthernet: true,
        srcMac: MAC.ETH_LAPTOP,
        dstMac: MAC.LAN_PHONE,
        srcIp: '192.168.50.100',
        dstIp: '192.168.50.25',
        ttl: 64,
        protocol: 'TCP',
        srcPort: 7890,
        dstPort: 51904,
        seqNum: 0,
        ackNum: 9001,
        tcpFlags: rstAck,
        l7Type: 'TCP_CONTROL_ONLY',
        domain: 'github.com',
      });
    }
    if (hop.nodeId === 'phys-nic' && hop.isAntiLoopEdge) {
      return encodePacketFrame({
        hasEthernet: true,
        srcMac: MAC.WIFI_LAPTOP,
        dstMac: MAC.WIFI_ROUTER,
        srcIp: '192.168.1.105',
        dstIp: '203.0.113.88',
        ttl: 64,
        protocol: 'TCP',
        srcPort: 48220,
        dstPort: 443,
        seqNum: 550200,
        ackNum: 1200,
        tcpFlags: pshAck,
        l7Type: 'PROXY_ENCRYPTED',
        domain: 'github.com',
        socketBoundToPhysNic: true,
      });
    }
    if (hop.nodeId === 'proxy-server') {
      return encodePacketFrame({
        hasEthernet: true,
        srcMac: MAC.WIFI_ROUTER,
        dstMac: '00:90:fb:cc:dd:ee',
        srcIp: '192.168.1.105',
        dstIp: '203.0.113.88',
        ttl: 63,
        protocol: 'TCP',
        srcPort: 48220,
        dstPort: 443,
        seqNum: 550200,
        ackNum: 1200,
        tcpFlags: pshAck,
        l7Type: 'PROXY_ENCRYPTED',
        domain: 'github.com',
        socketBoundToPhysNic: true,
      });
    }
    return encodePacketFrame({
      hasEthernet: true,
      srcMac: MAC.LAN_PHONE,
      dstMac: MAC.ETH_LAPTOP,
      srcIp: '192.168.50.25',
      dstIp: '192.168.50.100',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 51904,
      dstPort: 7890,
      seqNum: 9000,
      ackNum: 1,
      tcpFlags: pshAck,
      l7Type: 'HTTP_CONNECT',
      domain: 'github.com',
    });
  }

  // Game.exe -> 8.8.8.8
  if (scenarioId === 'game_8888') {
    if (hop.isAntiLoopEdge || hop.nodeId === 'proxy-server') {
      return encodePacketFrame({
        hasEthernet: true,
        srcMac: MAC.WIFI_LAPTOP,
        dstMac: MAC.WIFI_ROUTER,
        srcIp: '192.168.1.105',
        dstIp: '203.0.113.88',
        ttl: hop.nodeId === 'proxy-server' ? 63 : 64,
        protocol: 'TCP',
        srcPort: 49112,
        dstPort: 443,
        seqNum: 612000,
        ackNum: 4200,
        tcpFlags: pshAck,
        l7Type: 'PROXY_ENCRYPTED',
        domain: '8.8.8.8',
        socketBoundToPhysNic: true,
      });
    }
    const viaTun = isTun && (hop.nodeId === 'os-stack' || hop.nodeId === 'tun-nic' || hop.nodeId === 'clash-inbound' || hop.nodeId === 'clash-rules');
    return encodePacketFrame({
      hasEthernet: !viaTun && hop.nodeId !== 'game',
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_ROUTER,
      srcIp: viaTun ? '198.18.0.1' : '192.168.1.105',
      dstIp: '8.8.8.8',
      ttl: hop.nodeId === 'direct-target' ? 63 : 64,
      protocol: 'UDP',
      srcPort: 60120,
      dstPort: 443,
      seqNum: 0,
      ackNum: 0,
      tcpFlags: { syn: false, ack: false, psh: false, fin: false, rst: false },
      l7Type: 'RAW_GAME_DATA',
      domain: '8.8.8.8',
    });
  }

  // Chrome -> google.com / bilibili.com
  const isBili = scenarioId === 'chrome_bilibili';
  const domain = isBili ? 'bilibili.com' : 'google.com';
  const fakeIp = isBili ? '198.18.0.12' : '198.18.0.11';
  const realIp = isBili ? '119.3.70.188' : '142.250.190.46';

  // Anti-loop outbound or remote target
  if (hop.nodeId === 'phys-nic' || hop.nodeId === 'proxy-server' || hop.nodeId === 'direct-target') {
    const isDirect = isBili;
    return encodePacketFrame({
      hasEthernet: true,
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_ROUTER,
      srcIp: '192.168.1.105',
      dstIp: isDirect ? realIp : '203.0.113.88',
      ttl: hop.nodeId === 'proxy-server' || hop.nodeId === 'direct-target' ? 63 : 64,
      protocol: 'TCP',
      srcPort: 47890,
      dstPort: 443,
      seqNum: 801000,
      ackNum: 1200,
      tcpFlags: pshAck,
      l7Type: isDirect ? 'TLS_CLIENT_HELLO' : 'PROXY_ENCRYPTED',
      domain,
      socketBoundToPhysNic: true,
    });
  }

  // System Proxy HTTP CONNECT -> 127.0.0.1:7890 (including Chrome origin hop!)
  if (!isTun && (hop.nodeId === 'chrome' || hop.nodeId === 'clash-inbound' || hop.nodeId === 'clash-rules')) {
    return encodePacketFrame({
      hasEthernet: false,
      srcMac: MAC.WIFI_LAPTOP,
      dstMac: MAC.WIFI_LAPTOP,
      srcIp: '127.0.0.1',
      dstIp: '127.0.0.1',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 53018,
      dstPort: 7890,
      seqNum: 42000,
      ackNum: 1,
      tcpFlags: pshAck,
      l7Type: 'HTTP_CONNECT',
      domain,
    });
  }

  // TUN Mode Raw L3 IPv4 packet (No Ethernet header!)
  return encodePacketFrame({
    hasEthernet: false,
    srcMac: MAC.WIFI_LAPTOP,
    dstMac: MAC.WIFI_ROUTER,
    srcIp: isTun ? '198.18.0.1' : '192.168.1.105',
    dstIp: isFakeIp ? fakeIp : realIp,
    ttl: 64,
    protocol: 'TCP',
    srcPort: 53018,
    dstPort: 443,
    seqNum: 42000,
    ackNum: 1,
    tcpFlags: pshAck,
    l7Type: 'TLS_CLIENT_HELLO',
    domain,
  });
}

/**
 * Compares two consecutive hop packet frames to surface exact wire-level mutations.
 */
export function computePacketDiff(
  prev: EncodedPacketFrame | null,
  curr: EncodedPacketFrame
): PacketFieldDiff[] {
  if (!prev) return [];
  const diffs: PacketFieldDiff[] = [];

  if (prev.draft.hasEthernet !== curr.draft.hasEthernet) {
    diffs.push({
      fieldId: curr.draft.hasEthernet ? 'l2.dstMac' : 'l3.verIhl',
      fieldName: 'L2 以太网帧头封装状态',
      layer: curr.draft.hasEthernet ? 'L2' : 'L3',
      before: prev.draft.hasEthernet ? '已封装 14B Ethernet II' : '无 L2（纯三层 Raw IP）',
      after: curr.draft.hasEthernet ? '已封装 14B Ethernet II' : '无 L2（纯三层 Raw IP）',
      reason: curr.draft.hasEthernet
        ? '离开内核进入物理网卡时，驱动通过 ARP 补齐 14 字节以太网帧头。'
        : '进入 TUN 虚拟网卡或本地回环，不携带物理以太网 MAC 帧头。',
    });
  }

  const prevMap = new Map(prev.fields.map((f) => [f.id, f]));
  for (const field of curr.fields) {
    const oldField = prevMap.get(field.id);
    if (!oldField) continue;
    if (oldField.valueDisplay !== field.valueDisplay) {
      let reason = '数据包在当前网络节点发生协议字段改写。';
      if (field.id === 'l3.ttl') reason = '经过三层路由器转发，IPv4 TTL 必须减 1 防止死循环。';
      else if (field.id === 'l3.checksum') reason = '因 IPv4 头部字段变化，RFC 1071 首部校验和自动重新计算。';
      else if (field.id === 'l3.srcIp') reason = '出口网卡切换或 NAT/ICS 源地址转换改写了源 IP。';
      else if (field.id === 'l3.dstIp') reason = 'Clash 代理出站重新封包，将目标从 Fake-IP/原目标改为海外节点或直连真实 IP。';
      else if (field.id === 'l2.dstMac' || field.id === 'l2.srcMac') reason = '二层逐跳转发，路由器用下一跳 MAC 替换以太网帧头。';
      else if (field.id === 'l4.flags') reason = 'TCP 状态机推进或服务端返回 RST 拒绝连接。';

      diffs.push({
        fieldId: field.id,
        fieldName: field.name,
        layer: field.layer,
        before: oldField.valueDisplay,
        after: field.valueDisplay,
        reason,
      });
    }
  }

  return diffs;
}

/**
 * Interactive Packet Sandbox Evaluator:
 * Takes any learner-modified PacketDraft and runs live RFC 1071 checksum validation,
 * bitwise LPM route matching, and Clash Rule Waterfall evaluation!
 */
export function evaluateMutatedPacket(
  mode: LabMode,
  draft: PacketDraft,
  dualConfig: DualNicConfig,
  clashConfig: ClashConfig
): MutatedPacketVerdict {
  const frame = encodePacketFrame(draft);
  const routes = mode === 'dual-nic' ? buildDualNicRouteTable(dualConfig) : buildClashRouteTable(clashConfig);

  // If Clash anti-loop socket binding is enabled, exclude TUN injected routes during LPM!
  const effectiveRoutes =
    mode === 'clash' && draft.socketBoundToPhysNic
      ? routes.filter((r) => !r.isTunInjected)
      : routes;

  const isV6Dst = isValidIpv6(draft.dstIp);
  if (isV6Dst) {
    return {
      frame,
      severity: draft.ttl <= 0 ? 'danger' : 'ok',
      headline:
        draft.ttl <= 0
          ? 'IPv6 Hop Limit = 0 · 路由器丢弃并回发 ICMPv6 Time Exceeded'
          : `IPv6 全球单播直连 (${draft.srcIp} → ${draft.dstIp}) · 端到端零 NAT`,
      detail:
        draft.ttl <= 0
          ? 'Hop Limit 归零，三层 IPv6 路由器丢弃该包并回送 ICMPv6 Type 3 (Time Exceeded)。'
          : '采用 RFC 8200 定长 40 字节 IPv6 首部与 0x86DD 以太网类型：家庭路由与运营商直接按 128 位前缀纯路由转发，无需 SNAT/PAT 地址转换，也无需重算 L3 校验和！',
      routeEvaluations: [],
      winningRoute: null,
    };
  }

  const validDst = isValidIpv4(draft.dstIp);
  const { best } = validDst ? findBestRoute(draft.dstIp, effectiveRoutes) : { best: null };
  const dstBinary = validDst ? ipToBinaryDotted(draft.dstIp) : '无效 IPv4';

  const routeEvaluations: BitwiseRouteEvaluation[] = routes.map((route) => {
    const bypassedByAntiLoop = mode === 'clash' && Boolean(draft.socketBoundToPhysNic) && Boolean(route.isTunInjected);
    const matched = validDst && !bypassedByAntiLoop && matchesRoute(draft.dstIp, route.destination, route.prefixLength);
    const isWinner = Boolean(best && best.id === route.id);
    const routeBinary = ipToBinaryDotted(route.destination);

    let reason = '前导网络位不匹配';
    if (!validDst) {
      reason = '目的 IP 格式非法';
    } else if (bypassedByAntiLoop) {
      reason = '防环路 Socket 绑定物理网卡：内核强制跳过此 TUN 路由';
    } else if (matched) {
      const mask = route.prefixLength === 0 ? 0 : (0xffffffff << (32 - route.prefixLength)) >>> 0;
      const dstMasked = (ipToInt(draft.dstIp) & mask) >>> 0;
      const routeMasked = (ipToInt(route.destination) & mask) >>> 0;
      reason = isWinner
        ? `前 ${route.prefixLength} 位完全一致 (0x${dstMasked.toString(16)} == 0x${routeMasked.toString(16)})，前缀最长且 Metric=${route.metric} 胜出`
        : `前 ${route.prefixLength} 位匹配，但败给更长前缀或更低 Metric 的胜出路由`;
    }

    return { route, dstBinary, routeBinary, matched, isWinner, reason };
  });

  // Hard IPv4 / TCP wire-level failures first!
  if (!validDst) {
    return {
      frame,
      severity: 'danger',
      headline: 'IP 地址格式无效，协议栈拒绝封包',
      detail: `请输入合法的 IPv4（如 192.168.50.10、142.250.190.46）或 IPv6 地址（如 2404:6800:4005:81a::200e）。`,
      routeEvaluations,
      winningRoute: null,
    };
  }

  if (!frame.ipv4ChecksumValid) {
    return {
      frame,
      severity: 'danger',
      headline: `硬件/内核校验和失败 (${frame.ipv4ChecksumHex}) · 静默丢包`,
      detail:
        'IPv4 接收端按 RFC 1071 对 20 字节头部做 16 位反码求和，结果不等于 0xFFFF。网卡与内核会立刻静默丢弃该损坏包，根本不会进入路由转发或 Clash！',
      routeEvaluations,
      winningRoute: best,
    };
  }

  if (draft.ttl <= 0) {
    return {
      frame,
      severity: 'danger',
      headline: 'TTL = 0 · 路由器强制丢弃并回发 ICMP Time Exceeded (Type 11)',
      detail:
        '数据包生存时间已耗尽，任何三层路由器收到后都会立即丢弃并向源 IP 回送 ICMP 超时报文（这正是 traceroute 的底层原理）。',
      routeEvaluations,
      winningRoute: best,
    };
  }

  if (draft.protocol === 'TCP' && draft.tcpFlags.rst) {
    return {
      frame,
      severity: 'warn',
      headline: 'TCP RST (0x04) 标志位已置位 · 连接立即强制复位',
      detail:
        '携带 RST 的 TCP 报文会立刻撕毁对应四元组连接（例如 Allow LAN 关闭时，本机内核对 7890 端口的局域网 SYN 直接回发 RST+ACK）。',
      routeEvaluations,
      winningRoute: best,
    };
  }

  if (mode === 'dual-nic') {
    if (!best) {
      return {
        frame,
        severity: 'ok',
        headline: '无匹配路由 (ENETUNREACH) · 本机安全拦截',
        detail: `目的 IP ${draft.dstIp} 未命中任何路由表项，且当前不存在 0.0.0.0/0 默认路由，内核在发往物理网卡前直接拦截，纯净内网零泄漏。`,
        routeEvaluations,
        winningRoute: null,
      };
    }

    if (best.id === 'eth-default') {
      return {
        frame,
        severity: 'danger',
        headline: `⚠️ 流量泄漏：${draft.dstIp} 误中危险有线默认网关 (192.168.50.1)`,
        detail: `数据包将贴上内网源 IP 192.168.50.100 经 Ethernet 灌入家庭纯净内网！请将有线网卡默认网关留空。`,
        routeEvaluations,
        winningRoute: best,
      };
    }

    const ttlWarning =
      draft.ttl === 1 && best.gateway !== '在链路上'
        ? ' 注意：当前 TTL=1，到达下一跳网关减 1 后将归零并被网关丢弃！'
        : '';

    return {
      frame,
      severity: draft.ttl === 1 && best.gateway !== '在链路上' ? 'warn' : 'ok',
      headline: `命中路由 ${best.destination}/${best.prefixLength} → ${best.interfaceLabel} (${best.gateway})`,
      detail: `最长前缀匹配胜出：${best.source}（Metric ${best.metric}）。${ttlWarning}`,
      routeEvaluations,
      winningRoute: best,
    };
  }

  // Mode 2: Clash (Mihomo) live evaluation
  const isFakeIpDst = matchesRoute(draft.dstIp, '198.18.0.0', 16);
  const rules = buildClashRules(clashConfig);
  const domain = draft.domain.trim().toLowerCase();

  // Check if packet enters Clash (TUN route or loopback :7890 or LAN :7890)
  const entersClashViaTun = Boolean(best?.isTunInjected) && !draft.socketBoundToPhysNic;
  const entersClashViaProxyPort =
    draft.dstPort === 7890 && (draft.dstIp === '127.0.0.1' || (draft.dstIp === '192.168.50.100' && clashConfig.allowLan));

  if (draft.dstPort === 7890 && draft.dstIp === '192.168.50.100' && !clashConfig.allowLan) {
    return {
      frame,
      severity: 'danger',
      headline: 'Allow LAN 已关闭 · 拒绝局域网代理入站 (TCP RST)',
      detail: 'Clash 当前仅绑定 127.0.0.1:7890，发往局域网 IP 192.168.50.100:7890 的数据包会被内核直接回复 RST 拒绝。',
      routeEvaluations,
      winningRoute: best,
    };
  }

  if (!entersClashViaTun && !entersClashViaProxyPort) {
    return {
      frame,
      severity: draft.socketBoundToPhysNic ? 'ok' : 'warn',
      headline: draft.socketBoundToPhysNic
        ? `防环路出站生效：跳过 TUN 路由，经 ${best?.interfaceLabel ?? '物理网卡'} 直发`
        : `未进入 Clash 内核：直接命中 ${best ? `${best.destination}/${best.prefixLength} (${best.interfaceLabel})` : '无路由'}`,
      detail: draft.socketBoundToPhysNic
        ? 'Socket 已通过 SO_BINDTODEVICE / IP_UNICAST_IF 绑定物理网卡，成功绕开 0.0.0.0/1 虚拟路由防止死循环。'
        : '该数据包未命中 Clash-TUN 路由且未发往 :7890 入站端口，已绕过代理直接由物理网卡发出。',
      routeEvaluations,
      winningRoute: best,
    };
  }

  // Evaluate Clash Rule Waterfall live!
  const fakeIpRestoredDomain = isFakeIpDst ? domain || 'google.com' : undefined;
  const effectiveDomain = isFakeIpDst || entersClashViaProxyPort || draft.l7Type === 'TLS_CLIENT_HELLO' ? domain : '';
  const ruleSteps: Array<{ rule: string; status: 'matched' | 'skipped' | 'paused_dns'; note: string }> = [];
  let matchedRule = 'MATCH,PROXY';
  let policy = 'PROXY';
  let dnsLeakTriggered = false;

  for (const r of rules) {
    if (r.id === 'rule-geoip-cn') {
      if (effectiveDomain && !r.hasNoResolve) {
        dnsLeakTriggered = true;
        const isCnDomain = effectiveDomain.endsWith('bilibili.com') || effectiveDomain.endsWith('baidu.com');
        if (isCnDomain) {
          ruleSteps.push({
            rule: r.expression,
            status: 'matched',
            note: `暂停并向上游 DNS 解析 ${effectiveDomain}，归属 CN → 命中 DIRECT`,
          });
          matchedRule = r.expression;
          policy = 'DIRECT';
          break;
        }
        ruleSteps.push({
          rule: r.expression,
          status: 'paused_dns',
          note: `⚠️ 无 no-resolve！被迫暂停并向上游 223.5.5.5 解析 ${effectiveDomain}（DNS 泄露），非 CN 跳过`,
        });
        continue;
      }
      if (effectiveDomain && r.hasNoResolve) {
        ruleSteps.push({
          rule: r.expression,
          status: 'skipped',
          note: '带 no-resolve：目标含域名，直接跳过不触发本地 DNS',
        });
        continue;
      }
      if (draft.dstIp.startsWith('119.') || draft.dstIp.startsWith('110.')) {
        ruleSteps.push({ rule: r.expression, status: 'matched', note: `纯 IP ${draft.dstIp} 属 CN → DIRECT` });
        matchedRule = r.expression;
        policy = 'DIRECT';
        break;
      }
      ruleSteps.push({ rule: r.expression, status: 'skipped', note: `IP ${draft.dstIp} 非 CN，跳过` });
      continue;
    }

    if (r.id === 'rule-google') {
      if (effectiveDomain.endsWith('google.com')) {
        ruleSteps.push({ rule: r.expression, status: 'matched', note: `命中域名后缀 google.com → PROXY` });
        matchedRule = r.expression;
        policy = 'PROXY';
        break;
      }
      ruleSteps.push({ rule: r.expression, status: 'skipped', note: '域名不匹配 google.com' });
      continue;
    }

    if (r.id === 'rule-bilibili') {
      if (effectiveDomain.endsWith('bilibili.com')) {
        ruleSteps.push({ rule: r.expression, status: 'matched', note: `命中域名后缀 bilibili.com → DIRECT` });
        matchedRule = r.expression;
        policy = 'DIRECT';
        break;
      }
      ruleSteps.push({ rule: r.expression, status: 'skipped', note: '域名不匹配 bilibili.com' });
      continue;
    }

    if (r.id === 'rule-ip-8888') {
      if (draft.dstIp === '8.8.8.8') {
        ruleSteps.push({ rule: r.expression, status: 'matched', note: '命中纯 IP 8.8.8.8/32 → PROXY' });
        matchedRule = r.expression;
        policy = 'PROXY';
        break;
      }
      ruleSteps.push({ rule: r.expression, status: 'skipped', note: '目的 IP 非 8.8.8.8' });
      continue;
    }

    if (r.id === 'rule-match') {
      ruleSteps.push({ rule: r.expression, status: 'matched', note: '兜底规则命中 → PROXY' });
      matchedRule = r.expression;
      policy = 'PROXY';
      break;
    }
  }

  return {
    frame,
    severity: dnsLeakTriggered ? 'danger' : policy === 'PROXY' ? 'proxy' : 'ok',
    headline: dnsLeakTriggered
      ? `⚠️ Clash 已接管但触发 GEOIP DNS 泄露！最终命中 ${matchedRule}`
      : `Clash ${entersClashViaTun ? 'TUN' : 'Mixed :7890'} 接管成功 → 命中 ${matchedRule} (${policy})`,
    detail: isFakeIpDst
      ? `检测到 Fake-IP (${draft.dstIp})，内核立即反查内存映射还原域名「${fakeIpRestoredDomain}」，按规则瀑布流执行 ${policy}，出站时将通过防环路 Socket 绑定物理网卡发出。`
      : `数据包进入 Clash 核心完成分流判定（策略：${policy}），出站时将以物理网卡直连或代理加密隧道重新封包。`,
    routeEvaluations,
    winningRoute: best,
    clashRuleOutcome: {
      matchedRule,
      policy,
      dnsLeakTriggered,
      fakeIpRestoredDomain,
      steps: ruleSteps,
    },
  };
}
