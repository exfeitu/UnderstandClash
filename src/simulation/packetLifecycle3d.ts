import {
  encodePacketFrame,
  evaluateMutatedPacket,
  isValidIpv4,
  type EncodedPacketFrame,
  type MutatedPacketVerdict,
  type PacketDraft,
  type TcpFlagSet,
} from './packetEngine';
import { matchesRoute } from './dualNicEngine';
import type { ClashConfig, DualNicConfig } from './types';

export type Scenario3DId =
  | 'jp_us_gemini_tun'
  | 'dual_nas_lan'
  | 'dual_baidu_wifi'
  | 'dns_query_flow'
  | 'clash_bili_direct';

export type Layer3DId = 'L7' | 'L4' | 'L3' | 'L2' | 'L1';

export type PcSoftwareId = 'antigravity' | 'chrome' | 'clash' | 'clash-tun' | 'os-kernel';

export interface PcSoftwareModuleSpec {
  id: PcSoftwareId;
  label: string;
  subtitle: string;
  layer: 'L7' | 'L3';
  localX: number;
  localZ: number;
  accentHex: string;
  accentNum: number;
}

/**
 * Visible 3D Software Processes running physically INSIDE the Workstation PC (`pc-host`):
 *  - L7 Deck: Antigravity (AI IDE), Chrome (Browser), Clash (Proxy Core)
 *  - L3 Deck: OS Routing Table, Clash TUN Virtual NIC (`utun`)
 */
export const PC_SOFTWARE_MODULES: Record<PcSoftwareId, PcSoftwareModuleSpec> = {
  antigravity: {
    id: 'antigravity',
    label: 'Antigravity',
    subtitle: 'AI 编程软件',
    layer: 'L7',
    localX: -0.92,
    localZ: 0.25,
    accentHex: '#10b981',
    accentNum: 0x10b981,
  },
  chrome: {
    id: 'chrome',
    label: 'Chrome',
    subtitle: '浏览器',
    layer: 'L7',
    localX: 0.0,
    localZ: -0.35,
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
  },
  clash: {
    id: 'clash',
    label: 'Clash',
    subtitle: '代理核心',
    layer: 'L7',
    localX: 0.92,
    localZ: 0.25,
    accentHex: '#a855f7',
    accentNum: 0xa855f7,
  },
  'os-kernel': {
    id: 'os-kernel',
    label: 'OS 路由表',
    subtitle: '内核 LPM',
    layer: 'L3',
    localX: -0.78,
    localZ: 0.05,
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
  },
  'clash-tun': {
    id: 'clash-tun',
    label: 'Clash TUN',
    subtitle: '虚拟网卡 utun',
    layer: 'L3',
    localX: 0.82,
    localZ: 0.1,
    accentHex: '#c084fc',
    accentNum: 0xc084fc,
  },
};

export type Device3DId =
  | 'pc-host'
  | 'lan-switch'
  | 'home-router'
  | 'isp-gateway'
  | 'dns-server'
  | 'proxy-server'
  | 'public-server'
  | 'lan-nas';

export interface DeviceLayerSpec {
  layer: Layer3DId;
  code: string;
  title: string;
  subtitle: string;
  roleInDevice: string;
  packetAction: string;
  accentHex: string;
  accentNum: number;
}

export interface Device3DSpec {
  id: Device3DId;
  name: string;
  shortLabel: string;
  category: 'host' | 'switch' | 'router' | 'gateway' | 'server' | 'nas';
  ipLabel: string;
  maxLayer: Layer3DId;
  layerCapabilityBadge: string;
  /** Exact TCP/IP layers physically implemented by this device, ordered bottom-to-top */
  supportedLayers: DeviceLayerSpec[];
  /** Explicit explanation of why higher layers are NOT unpacked on this device */
  unpackedBoundaryNote: string;
  /** World X/Z footprint center on the studio floor (y = 0) */
  x: number;
  z: number;
  /** Dimensions of the device enclosure */
  width: number;
  depth: number;
  closedHeight: number;
  accentHex: string;
  accentNum: number;
  /** Camera position + target when the user clicks INTO this device */
  focusCamPos: [number, number, number];
  focusCamTarget: [number, number, number];
}

export interface PacketShellVisibility {
  l7: boolean;
  l4: boolean;
  l3: boolean;
  l2: boolean;
}

export interface LifecycleStage3D {
  id: string;
  index: number;
  deviceId: Device3DId;
  /** Which layer inside `deviceId` is currently processing the packet */
  activeLayer: Layer3DId;
  /** Which concrete software/kernel module inside `pc-host` currently holds the packet */
  activeSoftware?: PcSoftwareId;
  phaseLabel: string;
  title: string;
  detail: string;
  /** Real-time 3-part spatial/operational telemetry shown simultaneously in 3D & layer hierarchy */
  whereNow: string;
  operator: string;
  nextDestination: string;
  encapsulationAction: string;
  shells: PacketShellVisibility;
  frame: EncodedPacketFrame;
  tone: 'emerald' | 'violet' | 'sky' | 'teal' | 'amber' | 'rose';
  dropped?: boolean;
  dropReason?: string;
}

export interface ByteProvenanceItem {
  id: string;
  layer: 'L2' | 'L3' | 'L4' | 'L7';
  name: string;
  valueDisplay: string;
  byteStart: number;
  byteLength: number;
  hexSnippet: string;
  /** Exact software / OS module / hardware device that created or last rewrote these bytes */
  stampedBy: string;
  stampBadge: string;
  stampTone: 'emerald' | 'violet' | 'sky' | 'teal' | 'amber' | 'rose';
  /** Clear explanation of what these bytes do in the network */
  purpose: string;
  /** True when this exact hop/stage just added or rewrote this byte range */
  changedAtThisHop: boolean;
}

export interface PacketIntervention {
  sourceApp: 'antigravity' | 'chrome';
  srcIp: string;
  dstIp: string;
  ttl: number;
  protocol: 'TCP' | 'UDP';
  srcPort: number;
  dstPort: number;
  tcpFlags: TcpFlagSet;
  domain: string;
  hasEthernetOverride: 'auto' | 'force_eth' | 'force_raw_tun';
  corruptChecksum: boolean;
  socketBoundToPhysNic: boolean;
}

export interface Scenario3DMeta {
  id: Scenario3DId;
  name: string;
  shortName: string;
  subtitle: string;
  mode: 'clash' | 'dual-nic';
  defaultIntervention: PacketIntervention;
}

export interface Lifecycle3DPlan {
  scenario: Scenario3DMeta;
  stages: LifecycleStage3D[];
  verdict: MutatedPacketVerdict;
  activeLinks: Array<{ from: Device3DId; to: Device3DId; tone: LifecycleStage3D['tone'] }>;
  intervened: boolean;
}

/**
 * Physical 3D Device Registry — every device implements ONLY its real OSI/TCP-IP layers:
 *  - Workstation PC (Tokyo User): L1, L2, L3, L4, L7 (All 5 layers)
 *  - L2 Gigabit Switch: L1, L2 ONLY (no L3/L4/L7!)
 *  - Home L3 Router (Tokyo Wi-Fi / NAT): L1, L2, L3 ONLY
 *  - ISP Edge Gateway (Japan NTT / Backbone): L1, L2, L3 ONLY
 *  - DNS Server / US-West Proxy Server / Target Server (Gemini/Public) / Home LAN NAS: L1..L7
 */
export const DEVICES_3D: Record<Device3DId, Device3DSpec> = {
  'pc-host': {
    id: 'pc-host',
    name: '日本用户电脑 (Tokyo Workstation PC)',
    shortLabel: '日本用户电脑',
    category: 'host',
    ipLabel: '东京 Wi-Fi 192.168.1.105 · Eth 192.168.50.100 · TUN 198.18.0.1',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层完整主机 (L1~L7)',
    unpackedBoundaryNote:
      '作为日本东京用户的通信发起端，本机电脑拥有完整的 L7→L4→L3→L2→L1 协议栈；开启 Clash TUN 后，原始请求在 L3 虚拟网卡被拦截并回送给 L7 Clash 核心加密发往美国出口。',
    x: -7.2,
    z: 0.2,
    width: 3.4,
    depth: 2.6,
    closedHeight: 3.6,
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
    focusCamPos: [-7.2, 6.2, 12.8],
    focusCamTarget: [-7.2, 2.2, 0.2],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层接口 (Wi-Fi 射频 / RJ45 网口)',
        subtitle: '比特流调制发送与接收',
        roleInDevice: '将以太网帧转为电信号（网线）或无线射频波发出主机机箱。',
        packetAction: 'Bits 电/射频信号输出',
        accentHex: '#f59e0b',
        accentNum: 0xf59e0b,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (Wi-Fi / 有线物理网卡)',
        subtitle: 'ARP 解析下一跳 MAC · 封装 14B Ethernet II',
        roleInDevice: '查 ARP 表填写东京家用路由器或 NAS 的 MAC 地址，贴上 14 字节以太网帧头。',
        packetAction: '封装 [ L2 Ethernet II ]',
        accentHex: '#14b8a6',
        accentNum: 0x14b8a6,
      },
      {
        layer: 'L3',
        code: 'L3',
        title: '网络层 (IPv4 路由表 LPM + Clash TUN)',
        subtitle: '32 位最长前缀匹配 · RFC 1071 校验和 · 0/1 劫持路由',
        roleInDevice: '封装 20 字节 IPv4 头部并查路由表；TUN 模式下通过 0.0.0.0/1 截获纯三层裸包 (0x45)。',
        packetAction: '封装 [ L3 IPv4 ] / TUN 劫持',
        accentHex: '#38bdf8',
        accentNum: 0x38bdf8,
      },
      {
        layer: 'L4',
        code: 'L4',
        title: '传输层 (OS TCP / UDP Socket 栈)',
        subtitle: '端口四元组 · Seq/Ack · SYN/ACK/PSH/RST',
        roleInDevice: '分配临时源端口，控制可靠传输状态机、滑动窗口与连接复用。',
        packetAction: '封装 [ L4 TCP / UDP ]',
        accentHex: '#8b5cf6',
        accentNum: 0x8b5cf6,
      },
      {
        layer: 'L7',
        code: 'L7',
        title: '应用层 (Antigravity / Chrome / Clash 核心)',
        subtitle: 'Antigravity 发起 Gemini 请求 · Clash 规则分流加密',
        roleInDevice:
          '电脑内运行的软件进程驻留在此层：Antigravity 与 Chrome 生成业务载荷，Clash 核心在此接管 TUN 流量并封装 AEAD 加密隧道。',
        packetAction: 'Antigravity 生成 / Clash 加密',
        accentHex: '#10b981',
        accentNum: 0x10b981,
      },
    ],
  },

  'lan-switch': {
    id: 'lan-switch',
    name: '家庭千兆交换机 (L2 Switch)',
    shortLabel: '千兆交换机',
    category: 'switch',
    ipLabel: '纯二层设备 · 无 IP 地址 · 仅维护 MAC 转发表',
    maxLayer: 'L2',
    layerCapabilityBadge: '仅支持 L1~L2（无 L3/L4/L7）',
    unpackedBoundaryNote:
      '交换机是纯二层设备！它根本看不懂 IPv4、TCP 或域名，只能展开到 L2 读取目的 MAC 并查 CAM 端口表转发，因此 TTL 永远保持不变，L3/L4/L7 全程密封透传。',
    x: -2.0,
    z: 3.1,
    width: 2.5,
    depth: 1.7,
    closedHeight: 0.72,
    accentHex: '#14b8a6',
    accentNum: 0x14b8a6,
    focusCamPos: [-2.0, 4.4, 9.6],
    focusCamTarget: [-2.0, 0.3, 3.1],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (8 口千兆 RJ45 交换背板)',
        subtitle: '接收电信号并整形再生发送至目标端口',
        roleInDevice: '从电脑网口（Port 1）接收比特流，查表后只从连接 NAS 的端口（Port 4）发出。',
        packetAction: '物理端口 Port 1 → Port 4',
        accentHex: '#f59e0b',
        accentNum: 0xf59e0b,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (MAC 地址学习与 CAM 转发表)',
        subtitle: '仅读取 Dst MAC 52:54:00:50:00:10 · 校验 FCS',
        roleInDevice: '只拆到 L2 帧头查看目的 MAC，不改写 MAC、不解析 IP、不减 TTL，直接二层透传！',
        packetAction: '仅查 L2 MAC 表 · L3~L7 原封不动',
        accentHex: '#14b8a6',
        accentNum: 0x14b8a6,
      },
    ],
  },

  'home-router': {
    id: 'home-router',
    name: '东京家用路由器 (L3 Router / NAT)',
    shortLabel: '家用路由器',
    category: 'router',
    ipLabel: 'LAN 192.168.1.1 · 东京宽带 WAN 126.158.42.19',
    maxLayer: 'L3',
    layerCapabilityBadge: '仅支持 L1~L3（无 L4/L7 业务层）',
    unpackedBoundaryNote:
      '路由器是三层网关设备！它只剥离旧的 L2 以太网帧头，在 L3 验证 RFC 1071 校验和、执行 SNAT（内网转东京公网 IP 126.158.42.19）、把 TTL 减 1 并重算校验和，再贴上新 WAN MAC 发出。L4/L7 应用载荷绝不拆封！',
    x: -2.0,
    z: -1.9,
    width: 2.5,
    depth: 1.8,
    closedHeight: 1.05,
    accentHex: '#f59e0b',
    accentNum: 0xf59e0b,
    focusCamPos: [-2.0, 4.9, 5.2],
    focusCamTarget: [-2.0, 0.9, -1.9],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (Wi-Fi 射频天线 / 千兆光纤 WAN 口)',
        subtitle: '家庭无线射频解调 → 光纤宽带上行',
        roleInDevice: '完成东京家庭 Wi-Fi 无线信号与宽带 WAN 口光纤信号的物理层介质转换。',
        packetAction: 'Wi-Fi 射频 → NTT WAN 光口',
        accentHex: '#f59e0b',
        accentNum: 0xf59e0b,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (剥离 LAN MAC · 重封 WAN MAC)',
        subtitle: '每一跳路由器都会彻底替换 L2 源/目的 MAC',
        roleInDevice: '拆除电脑发来的 LAN 以太网帧头，转发前重新封装指向日本运营商网关的 WAN MAC 帧头。',
        packetAction: '拆除旧 L2 → 重封下一跳 L2 MAC',
        accentHex: '#14b8a6',
        accentNum: 0x14b8a6,
      },
      {
        layer: 'L3',
        code: 'L3',
        title: '网络层 (IPv4 路由转发 · TTL-1 · 校验和重算 · SNAT)',
        subtitle: 'SNAT 192.168.1.105→126.158.42.19 · TTL 64→63',
        roleInDevice: '路由器最高只处理到 L3：验证校验和，TTL 减 1，把私网源 IP 换成东京宽带公网 IP，绝不窥探 L4/L7！',
        packetAction: 'SNAT · TTL-1 · 重算 Checksum',
        accentHex: '#38bdf8',
        accentNum: 0x38bdf8,
      },
    ],
  },

  'isp-gateway': {
    id: 'isp-gateway',
    name: '日本运营商边界网关 (NTT AS4713)',
    shortLabel: '日本运营商网关',
    category: 'gateway',
    ipLabel: '东京骨干路由 AS4713 · 跨太平洋海缆出口',
    maxLayer: 'L3',
    layerCapabilityBadge: '仅支持 L1~L3（国际骨干 BGP 路由）',
    unpackedBoundaryNote:
      '日本运营商 (NTT) 核心骨干路由器只工作在 L1~L3！它按 BGP 路由表决定走本地直连还是跨太平洋海底光缆发往美国节点 45.77.120.88，执行 TTL-1 与校验和重算，完全看不到代理隧道里加密的 gemini.google.com。',
    x: 2.6,
    z: -1.9,
    width: 2.4,
    depth: 1.9,
    closedHeight: 1.45,
    accentHex: '#ec4899',
    accentNum: 0xec4899,
    focusCamPos: [2.6, 5.1, 5.2],
    focusCamTarget: [2.6, 1.0, -1.9],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (东京城域网万兆光口 → 跨太平洋海底光缆)',
        subtitle: '单模光纤光脉冲跨洋传输',
        roleInDevice: '连接东京家庭宽带接入网与跨太平洋直达美国洛杉矶的国际海缆。',
        packetAction: '东京光口 → 跨洋海底光缆',
        accentHex: '#f59e0b',
        accentNum: 0xf59e0b,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (PPPoE / MPLS / 骨干以太网重封)',
        subtitle: '替换为国际海缆下一跳核心路由 MAC',
        roleInDevice: '剥离家用路由器发来的接入网 L2 帧，换上运营商国际骨干链路的 L2 帧头。',
        packetAction: '替换骨干下一跳 L2 帧头',
        accentHex: '#14b8a6',
        accentNum: 0x14b8a6,
      },
      {
        layer: 'L3',
        code: 'L3',
        title: '网络层 (BGP 国际选路 · TTL-1 · 仅见外层美国 IP)',
        subtitle: '只见外层目的 45.77.120.88 · TTL 63→62',
        roleInDevice: '按 BGP 路由表把数据包送往美国西海岸；因内层载荷被 TLS+AEAD 加密，运营商无法得知你在访问 Gemini。',
        packetAction: 'BGP 跨洋选路 · TTL-1 · 重算校验和',
        accentHex: '#38bdf8',
        accentNum: 0x38bdf8,
      },
    ],
  },

  'dns-server': {
    id: 'dns-server',
    name: '上游公共 DNS 服务器 (223.5.5.5)',
    shortLabel: 'DNS 服务器',
    category: 'server',
    ipLabel: '223.5.5.5 : UDP 53',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层终端服务器 (L1~L7)',
    unpackedBoundaryNote:
      'DNS 服务器是完整的五层终端：逐层拆封 L1→L2→L3→L4(UDP/53) 直到 L7 解析 QNAME 域名，再构造 DNS Answer A 记录沿五层原路封包返回。',
    x: 2.6,
    z: 1.5,
    width: 2.1,
    depth: 1.8,
    closedHeight: 2.2,
    accentHex: '#eab308',
    accentNum: 0xeab308,
    focusCamPos: [2.6, 5.8, 9.8],
    focusCamTarget: [2.6, 1.8, 1.5],
    supportedLayers: makeFiveLayerServerSpecs(
      'DNS 解析守护进程 (UDP/53)',
      '读取 L7 QNAME 域名 → 返回真实 IPv4 A 记录',
      'UDP 53 端口无连接收发',
      '223.5.5.5 IPv4 协议栈解封'
    ),
  },

  'proxy-server': {
    id: 'proxy-server',
    name: '美国洛杉矶代理出口节点 (US-West IP)',
    shortLabel: '美国代理节点',
    category: 'server',
    ipLabel: '美国出口 IP 45.77.120.88 : TCP 443',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层代理中转服务器 (L1~L7)',
    unpackedBoundaryNote:
      '美国代理节点拥有完整五层协议栈：先自底向上拆封至 L7 解密来自日本用户的 AEAD 隧道，还原出目标域名 gemini.google.com，再以自己合法的「美国公网 IP 45.77.120.88」重新发起全新五层封包发往 Google Gemini！',
    x: 7.4,
    z: -3.2,
    width: 2.2,
    depth: 1.8,
    closedHeight: 2.6,
    accentHex: '#a855f7',
    accentNum: 0xa855f7,
    focusCamPos: [7.4, 6.0, 5.4],
    focusCamTarget: [7.4, 1.9, -3.2],
    supportedLayers: makeFiveLayerServerSpecs(
      '美国代理服务端 (Trojan/VLESS · L7 解密再转发)',
      '解密日本密文隧道 → 解析 gemini.google.com → 以美国 IP 45.77.120.88 重建连接',
      'TCP 443 入站解密 + 分配新出站源端口发往 Google',
      '剥离日本来源 IP 126.158.42.19 → 改写源 IP 为美国 45.77.120.88'
    ),
  },

  'public-server': {
    id: 'public-server',
    name: 'Google Gemini / 公网目标服务器',
    shortLabel: 'Gemini / 目标服',
    category: 'server',
    ipLabel: 'Gemini 142.250.190.46:443 · 公网 HTTPS',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层目标服务器 (L1~L7)',
    unpackedBoundaryNote:
      'Google Gemini 目标服务器拥有完整五层协议栈：自底向上依次剥离 L1→L2→L3→L4，看到来访源 IP 是美国洛杉矶 45.77.120.88（通过美国地区策略校验），最终将 HTTPS 请求交付给 L7 Gemini 模型服务！',
    x: 7.4,
    z: -0.2,
    width: 2.2,
    depth: 1.8,
    closedHeight: 2.6,
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
    focusCamPos: [7.4, 6.0, 8.4],
    focusCamTarget: [7.4, 1.9, -0.2],
    supportedLayers: makeFiveLayerServerSpecs(
      'Google Frontend (GFE) / Gemini Web 服务 (L7)',
      '校验 TLS SNI (gemini.google.com) 与美国源 IP → 生成流式回答返回',
      'TCP 443 端口四元组匹配与流重组',
      '接收来源美国 IP 45.77.120.88 的 IPv4 包并验算校验和'
    ),
  },

  'lan-nas': {
    id: 'lan-nas',
    name: '家庭纯净内网 NAS (192.168.50.10)',
    shortLabel: '内网 NAS',
    category: 'nas',
    ipLabel: '192.168.50.10 : SMB 445',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层内网存储终端 (L1~L7)',
    unpackedBoundaryNote:
      '内网 NAS 是完整五层终端：经千兆交换机纯二层直达后，在本地完成 L1→L2→L3→L4→L7 全五层拆封，把文件读写请求交给 L7 SMB 存储服务。',
    x: 7.4,
    z: 3.1,
    width: 2.2,
    depth: 1.9,
    closedHeight: 2.2,
    accentHex: '#10b981',
    accentNum: 0x10b981,
    focusCamPos: [7.4, 5.8, 11.4],
    focusCamTarget: [7.4, 1.8, 3.1],
    supportedLayers: makeFiveLayerServerSpecs(
      'SMB / 文件存储服务 (:445 · L7)',
      '处理局域网高速文件读写请求（全程不出公网）',
      'TCP 445 端口会话管理',
      '192.168.50.10 IPv4 接收（TTL 仍为 64）'
    ),
  },
};

function makeFiveLayerServerSpecs(
  l7Title: string,
  l7Sub: string,
  l4Sub: string,
  l3Sub: string
): DeviceLayerSpec[] {
  return [
    {
      layer: 'L1',
      code: 'L1',
      title: '物理层 (数据中心光纤 / 千兆网口)',
      subtitle: '接收物理链路比特流',
      roleInDevice: '接收来自外部链路的光/电信号还原为原始数据帧。',
      packetAction: '物理信号解调接收',
      accentHex: '#f59e0b',
      accentNum: 0xf59e0b,
    },
    {
      layer: 'L2',
      code: 'L2',
      title: '数据链路层 (服务器网卡 MAC 校验)',
      subtitle: '比对本机 MAC · 剥离 14B Ethernet II 帧头',
      roleInDevice: '确认目的 MAC 为本机后剥掉 L2 外壳，将 IPv4 载荷递交 L3。',
      packetAction: '剥离 [ L2 Ethernet II ]',
      accentHex: '#14b8a6',
      accentNum: 0x14b8a6,
    },
    {
      layer: 'L3',
      code: 'L3',
      title: '网络层 (IPv4 校验与解封装)',
      subtitle: l3Sub,
      roleInDevice: '验证 RFC 1071 首部校验和与目的 IP，剥离 20B IPv4 头部递交 L4。',
      packetAction: '校验并剥离 [ L3 IPv4 ]',
      accentHex: '#38bdf8',
      accentNum: 0x38bdf8,
    },
    {
      layer: 'L4',
      code: 'L4',
      title: '传输层 (TCP / UDP 端口分派)',
      subtitle: l4Sub,
      roleInDevice: '按目的端口号定位监听进程，剥离传输层头部递交 L7。',
      packetAction: '剥离 [ L4 TCP / UDP ]',
      accentHex: '#8b5cf6',
      accentNum: 0x8b5cf6,
    },
    {
      layer: 'L7',
      code: 'L7',
      title: l7Title,
      subtitle: l7Sub,
      roleInDevice: '接收还原后的完整应用载荷，执行核心业务逻辑并返回响应。',
      packetAction: '交付 [ L7 应用载荷 ]',
      accentHex: '#10b981',
      accentNum: 0x10b981,
    },
  ];
}

export const SCENARIOS_3D: Record<Scenario3DId, Scenario3DMeta> = {
  jp_us_gemini_tun: {
    id: 'jp_us_gemini_tun',
    name: '日本用户 (Antigravity + Clash) → 美国代理 IP → 访问 Gemini',
    shortName: '日本→美IP→Gemini',
    subtitle:
      '东京电脑 Antigravity → Clash TUN + Clash 核心 → 东京路由器 (SNAT+TTL-1) → 日本 NTT → 美国节点 (45.77.120.88) → Google Gemini',
    mode: 'clash',
    defaultIntervention: {
      sourceApp: 'antigravity',
      srcIp: '198.18.0.1',
      dstIp: '198.18.0.11',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 54218,
      dstPort: 443,
      tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      domain: 'gemini.google.com',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
  dual_nas_lan: {
    id: 'dual_nas_lan',
    name: '电脑 → 交换机 → 内网 NAS (纯二层局域网)',
    shortName: '交换机→内网 NAS',
    subtitle: '电脑 (5层封装) → 千兆交换机 (仅展开 L1~L2 · TTL 不变) → 内网 NAS (5层拆封)',
    mode: 'dual-nic',
    defaultIntervention: {
      sourceApp: 'chrome',
      srcIp: '192.168.50.100',
      dstIp: '192.168.50.10',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 54102,
      dstPort: 445,
      tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      domain: 'nas.home.lan',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
  dual_baidu_wifi: {
    id: 'dual_baidu_wifi',
    name: '电脑 → 路由器 → 运营商 → 公网服务器 (直连五层)',
    shortName: '标准公网直连',
    subtitle: '电脑 (L7→L2) → 家用路由器 (仅 L1~L3 · TTL 64→63) → 运营商网关 (L3 · TTL 63→62) → 公网服务器 (L1→L7)',
    mode: 'dual-nic',
    defaultIntervention: {
      sourceApp: 'chrome',
      srcIp: '192.168.1.105',
      dstIp: '110.242.68.66',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 52341,
      dstPort: 443,
      tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      domain: 'baidu.com',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
  dns_query_flow: {
    id: 'dns_query_flow',
    name: '域名解析全过程 (UDP/53 → 上游 DNS 223.5.5.5)',
    shortName: 'DNS 域名解析',
    subtitle: '电脑 (L7 DNS 查询→UDP/53→IPv4→Eth) → 路由器 (L3 TTL-1) → 上游 DNS 服务器 (L1→L7 解析 A 记录)',
    mode: 'dual-nic',
    defaultIntervention: {
      sourceApp: 'antigravity',
      srcIp: '192.168.1.105',
      dstIp: '223.5.5.5',
      ttl: 64,
      protocol: 'UDP',
      srcPort: 53812,
      dstPort: 53,
      tcpFlags: { syn: false, ack: false, psh: false, fin: false, rst: false },
      domain: 'gemini.google.com',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
  clash_bili_direct: {
    id: 'clash_bili_direct',
    name: 'Clash 分流直连 (bilibili.com 绕开美国代理)',
    shortName: 'Clash 规则直连',
    subtitle: 'Clash TUN 识别 bilibili.com 命中 DIRECT → 绕开美国代理节点，经路由器与运营商直达目标服务器',
    mode: 'clash',
    defaultIntervention: {
      sourceApp: 'chrome',
      srcIp: '198.18.0.1',
      dstIp: '198.18.0.12',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 53104,
      dstPort: 443,
      tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      domain: 'bilibili.com',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
};

export function isInterventionModified(
  scenarioId: Scenario3DId,
  intervention: PacketIntervention
): boolean {
  const def = SCENARIOS_3D[scenarioId].defaultIntervention;
  return (
    intervention.sourceApp !== def.sourceApp ||
    intervention.srcIp !== def.srcIp ||
    intervention.dstIp !== def.dstIp ||
    intervention.ttl !== def.ttl ||
    intervention.protocol !== def.protocol ||
    intervention.srcPort !== def.srcPort ||
    intervention.dstPort !== def.dstPort ||
    intervention.domain !== def.domain ||
    intervention.hasEthernetOverride !== def.hasEthernetOverride ||
    intervention.corruptChecksum !== def.corruptChecksum ||
    intervention.socketBoundToPhysNic !== def.socketBoundToPhysNic ||
    intervention.tcpFlags.syn !== def.tcpFlags.syn ||
    intervention.tcpFlags.ack !== def.tcpFlags.ack ||
    intervention.tcpFlags.psh !== def.tcpFlags.psh ||
    intervention.tcpFlags.fin !== def.tcpFlags.fin ||
    intervention.tcpFlags.rst !== def.tcpFlags.rst
  );
}

/**
 * Returns the exact 3D world position of a specific protocol layer inside a device,
 * accounting for whether that specific device is currently expanded (clicked into)!
 */
export function getDeviceLayerWorldPos(
  deviceId: Device3DId,
  layer: Layer3DId,
  deviceExpandAmount: number
): [number, number, number] {
  const dev = DEVICES_3D[deviceId];
  const idx = dev.supportedLayers.findIndex((l) => l.layer === layer);
  const safeIdx = idx >= 0 ? idx : dev.supportedLayers.length - 1;
  const count = dev.supportedLayers.length;

  const closedStep = Math.max(0.28, (dev.closedHeight - 0.32) / Math.max(count, 1));
  const expandedStep = 1.08;
  const step = closedStep + (expandedStep - closedStep) * deviceExpandAmount;
  const baseY = 0.28 + safeIdx * step;
  return [dev.x, baseY, dev.z];
}

export function getDevicePortWorldPos(deviceId: Device3DId): [number, number, number] {
  const dev = DEVICES_3D[deviceId];
  return [dev.x, 0.42, dev.z];
}

/**
 * Returns the exact 3D world position for a stage — snapping directly onto the specific
 * running software module (Antigravity / Chrome / Clash / Clash TUN) when `pc-host` is expanded!
 */
export function getStageWorldPos(
  stage: Pick<LifecycleStage3D, 'deviceId' | 'activeLayer' | 'activeSoftware'>,
  deviceExpandAmount: number
): [number, number, number] {
  const [x, y, z] = getDeviceLayerWorldPos(stage.deviceId, stage.activeLayer, deviceExpandAmount);
  if (stage.deviceId === 'pc-host' && stage.activeSoftware && deviceExpandAmount > 0.15) {
    const mod = PC_SOFTWARE_MODULES[stage.activeSoftware];
    if (mod && mod.layer === stage.activeLayer) {
      return [x + mod.localX * deviceExpandAmount, y + 0.18 * deviceExpandAmount, z + mod.localZ * deviceExpandAmount];
    }
  }
  return [x, y, z];
}

function makeDraft(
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

/**
 * Builds the complete birth-to-destination 3D lifecycle across Tokyo PC, Switch,
 * Tokyo Router, Japan ISP (NTT), DNS Server, US-West Proxy (45.77.120.88),
 * Google Gemini Server (142.250.190.46), and Home NAS — with live spatial/operational
 * telemetry (`whereNow`, `operator`, `nextDestination`) on every single stage!
 */
export function build3DPacketLifecycle(
  scenarioId: Scenario3DId,
  intervention: PacketIntervention,
  dualConfig: DualNicConfig,
  clashConfig: ClashConfig
): Lifecycle3DPlan {
  const scenario = SCENARIOS_3D[scenarioId];
  const intervened = isInterventionModified(scenarioId, intervention);
  const validDst = isValidIpv4(intervention.dstIp);
  const isLanNasDst = validDst && matchesRoute(intervention.dstIp, '192.168.50.0', 24);
  const isDnsDst = validDst && (intervention.dstIp === '223.5.5.5' || intervention.dstPort === 53);
  const isFakeIpDst = validDst && matchesRoute(intervention.dstIp, '198.18.0.0', 16);

  const l7Kind: PacketDraft['l7Type'] = intervention.tcpFlags.rst
    ? 'TCP_CONTROL_ONLY'
    : isDnsDst
      ? 'DNS_QUERY'
      : 'TLS_CLIENT_HELLO';

  const evalDraft = makeDraft(intervention, {
    hasEthernet: scenario.mode === 'dual-nic',
    l7Type: l7Kind,
  });
  const verdict = evaluateMutatedPacket(scenario.mode, evalDraft, dualConfig, clashConfig);

  const stages: LifecycleStage3D[] = [];
  const pushStage = (s: Omit<LifecycleStage3D, 'index'>) => {
    stages.push({ ...s, index: stages.length });
  };

  // --- STAGE 1: PC L7 BIRTH (ANTIGRAVITY or CHROME) ---
  const isAntigravity = intervention.sourceApp === 'antigravity';
  const appDisplayName = isAntigravity ? 'Antigravity AI 软件' : 'Chrome 浏览器';
  const birthFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      l7Type: l7Kind,
      kernelNote: `${appDisplayName} 在应用层生成原始业务数据载荷（如访问 Gemini 的 TLS ClientHello），尚未加装下层协议壳。`,
    })
  );
  pushStage({
    id: 'pc-l7-birth',
    deviceId: 'pc-host',
    activeLayer: 'L7',
    activeSoftware: intervention.sourceApp,
    phaseLabel: `日本用户电脑 · L7 ${isAntigravity ? 'Antigravity' : 'Chrome'} 发起请求`,
    title: isDnsDst
      ? `${appDisplayName} 发起 DNS 域名解析查询 (${intervention.domain})`
      : `日本用户在 ${appDisplayName} 中发起 HTTPS 请求 (${intervention.domain || intervention.dstIp})`,
    detail: isFakeIpDst
      ? `东京电脑中的「${appDisplayName}」请求「${intervention.domain}」，Clash DNS 0ms 签发 Fake-IP ${intervention.dstIp}（因为桌面 IDE 常忽略系统代理，后续将由 Clash TUN 在 L3 接管）。`
      : `「${appDisplayName}」进程构造 L7 应用载荷并调用系统 Socket API 准备向下层递交封包。`,
    whereNow: `日本用户电脑 · L7 应用层 → ${isAntigravity ? 'Antigravity 软件进程' : 'Chrome 浏览器进程'}`,
    operator: isDnsDst
      ? `${appDisplayName} + 系统 DNS 解析器`
      : `${appDisplayName} (写入 TLS 1.3 SNI=${intervention.domain})`,
    nextDestination: `向下递交本机 L4 ${intervention.protocol} 传输层（封装端口 :${intervention.srcPort} → :${intervention.dstPort}）`,
    encapsulationAction: `${isAntigravity ? 'Antigravity' : 'Chrome'} 生成 [ L7 ]`,
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: birthFrame,
    tone: 'emerald',
  });

  // --- STAGE 2: PC L4 TRANSPORT ---
  const l4Frame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      l7Type: l7Kind,
      kernelNote: `传输层写入端口四元组 :${intervention.srcPort} → :${intervention.dstPort}。`,
    })
  );
  pushStage({
    id: 'pc-l4-encap',
    deviceId: 'pc-host',
    activeLayer: 'L4',
    phaseLabel: '日本用户电脑 · L4 传输层封装',
    title: `套上 ${intervention.protocol} 头部 (:${intervention.srcPort} → :${intervention.dstPort})`,
    detail:
      intervention.protocol === 'TCP' && intervention.tcpFlags.rst
        ? '你已手动置位 TCP RST (0x04) 标志位！该控制帧将立即强行复位连接。'
        : `操作系统内核在 L7 载荷外包裹 ${intervention.protocol === 'TCP' ? '20B TCP' : '8B UDP'} 外壳，写入端口号、序号与标志位。`,
    whereNow: `日本用户电脑 · L4 传输层 (${intervention.protocol} 协议栈)`,
    operator: `操作系统内核 ${intervention.protocol} Socket 协议栈`,
    nextDestination: `向下递交本机 L3 网络层（封装 IPv4 ${intervention.srcIp} → ${intervention.dstIp} 并查路由表）`,
    encapsulationAction: `封装 [ L4 ${intervention.protocol} | L7 ]`,
    shells: { l7: true, l4: true, l3: false, l2: false },
    frame: l4Frame,
    tone: intervention.protocol === 'TCP' && intervention.tcpFlags.rst ? 'amber' : 'violet',
  });

  // --- STAGE 3: PC L3 NETWORK & HARD DROP CHECKS ---
  const l3Frame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      l7Type: l7Kind,
      kernelNote: `封装 20B IPv4 头部：TTL=${intervention.ttl}，RFC 1071 校验和 ${birthFrame.ipv4ChecksumHex}。`,
    })
  );

  if (!validDst || !l3Frame.ipv4ChecksumValid || intervention.ttl <= 0) {
    const dropReason = !validDst
      ? `目的 IP「${intervention.dstIp}」格式非法，协议栈拒绝封包。`
      : !l3Frame.ipv4ChecksumValid
        ? `IPv4 RFC 1071 校验和损坏 (${l3Frame.ipv4ChecksumHex})，内核/网卡直接静默丢包！`
        : 'IPv4 TTL = 0，本机路由引擎拒绝转发并触发 ICMP Time Exceeded (Type 11)！';

    pushStage({
      id: 'pc-l3-drop',
      deviceId: 'pc-host',
      activeLayer: 'L3',
      phaseLabel: '日本用户电脑 · L3 网络层丢包',
      title: !l3Frame.ipv4ChecksumValid
        ? 'RFC 1071 校验和失败 · 静默丢弃'
        : intervention.ttl <= 0
          ? 'TTL = 0 · 超时丢包'
          : 'IPv4 地址非法 · 封包中止',
      detail: dropReason,
      whereNow: '日本用户电脑 · L3 网络层 (IPv4 校验与路由引擎)',
      operator: '操作系统内核 IPv4 校验与路由模块',
      nextDestination: '已原地丢弃 [ DROP ] — 不会进入任何物理链路',
      encapsulationAction: 'L3 校验失败 · 数据包中止 [ DROP ]',
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: l3Frame,
      tone: 'rose',
      dropped: true,
      dropReason,
    });
    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  const goesThroughClashTun =
    scenario.mode === 'clash' &&
    clashConfig.inboundMode === 'tun' &&
    !intervention.socketBoundToPhysNic &&
    !isDnsDst &&
    !isLanNasDst;

  pushStage({
    id: 'pc-l3-route',
    deviceId: 'pc-host',
    activeLayer: 'L3',
    activeSoftware: goesThroughClashTun ? 'clash-tun' : 'os-kernel',
    phaseLabel: goesThroughClashTun
      ? '日本用户电脑 · L3 Clash TUN 虚拟网卡劫持'
      : '日本用户电脑 · L3 网络层封装与查表',
    title: `封装 IPv4 (${intervention.srcIp} → ${intervention.dstIp}) 并执行 LPM 路由匹配`,
    detail: goesThroughClashTun
      ? `命中 Clash 注入的 0.0.0.0/1 劫持路由，操作系统把 ${appDisplayName} 发出的纯三层裸包 (0x45，无 L2 帧头) 拐入「Clash TUN 虚拟网卡」！`
      : `套上 20B IPv4 头部（TTL=${intervention.ttl}，校验和 ${l3Frame.ipv4ChecksumHex}），按 32 位最长前缀匹配确定出站物理网卡。`,
    whereNow: goesThroughClashTun
      ? '日本用户电脑 · L3 网络层 → Clash TUN 虚拟网卡 (utun)'
      : '日本用户电脑 · L3 网络层 → OS IPv4 路由表',
    operator: goesThroughClashTun
      ? 'OS 内核路由表 (0.0.0.0/1) + Clash TUN 虚拟网卡驱动'
      : 'OS 内核 IPv4 LPM 最长前缀匹配引擎',
    nextDestination: goesThroughClashTun
      ? '送回本机 L7「Clash 核心软件」（还原域名并加密走美国节点）'
      : isLanNasDst
        ? '向下递交本机 L2 有线物理网卡（封装 NAS 局域网 MAC）'
        : '向下递交本机 L2 Wi-Fi 物理网卡（封装东京路由器 MAC）',
    encapsulationAction: goesThroughClashTun
      ? 'Clash TUN 截获纯 L3 裸包 [ L3 | L4 | L7 ]'
      : '封装 [ L3 IPv4 | L4 | L7 ]',
    shells: { l7: true, l4: true, l3: true, l2: false },
    frame: l3Frame,
    tone: 'sky',
  });

  // --- BRANCH 1: LAN NAS VIA L2 SWITCH (PC -> Switch(L2 ONLY!) -> NAS(L1..L7)) ---
  if (isLanNasDst) {
    const ethFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: '00:e0:4c:50:10:00',
        dstMac: '52:54:00:50:00:10',
        srcIp: '192.168.50.100',
        l7Type: l7Kind,
      })
    );
    pushStage({
      id: 'pc-l2-eth',
      deviceId: 'pc-host',
      activeLayer: 'L2',
      phaseLabel: '日本用户电脑 · L2 有线网卡封装',
      title: '命中 192.168.50.0/24 直连路由 · 贴上 NAS 目的 MAC',
      detail: '有线物理网卡查 ARP 表直接填入 NAS 的硬件地址，封装 14 字节 Ethernet II 帧头送上网线。',
      whereNow: '日本用户电脑 · L2 数据链路层 (有线千兆网卡)',
      operator: '有线网卡驱动 + ARP 协议模块',
      nextDestination: '经超五类网线发往「家庭千兆交换机」Port 1',
      encapsulationAction: ethFrame.draft.hasEthernet
        ? '封装 [ L2 Eth | L3 | L4 | L7 ]'
        : '剥离 L2 裸包 [ L3 | L4 | L7 ]',
      shells: { l7: true, l4: true, l3: true, l2: ethFrame.draft.hasEthernet },
      frame: ethFrame,
      tone: 'teal',
    });

    pushStage({
      id: 'switch-l2-fwd',
      deviceId: 'lan-switch',
      activeLayer: 'L2',
      phaseLabel: '千兆交换机 · 仅 L2 查 MAC 表转发',
      title: `交换机只展开到 L2（无 L3~L7）· TTL 保持 ${intervention.ttl} 不变！`,
      detail: `点击场景中的「千兆交换机」查看：它只有 L1 和 L2 两层！它只看目的 MAC 决定转发端口，绝不拆开 IPv4，因此 TTL 维持 ${intervention.ttl} 不减 1。`,
      whereNow: '家庭千兆交换机 · L2 数据链路层 (仅支持 L1~L2)',
      operator: '交换机 ASIC 芯片 (MAC 地址学习与 CAM 转发表)',
      nextDestination: '直接从 Port 4 网线转发至「家庭纯净内网 NAS」(192.168.50.10:445)',
      encapsulationAction: '仅处理 L2 MAC · L3~L7 全密封透传',
      shells: { l7: true, l4: true, l3: true, l2: ethFrame.draft.hasEthernet },
      frame: ethFrame,
      tone: 'teal',
    });

    pushStage({
      id: 'nas-l7-deliver',
      deviceId: 'lan-nas',
      activeLayer: 'L7',
      phaseLabel: '内网 NAS · L1→L7 完整拆封交付',
      title: `抵达家庭纯净内网 NAS (${intervention.dstIp}:445)`,
      detail: '内网 NAS 拥有完整五层协议栈：自底向上剥离 L2→L3→L4，将文件读写数据交付给 L7 SMB 存储进程。',
      whereNow: '家庭纯净内网 NAS (192.168.50.10) · L7 应用层',
      operator: 'NAS SMB 文件共享服务进程 (:445)',
      nextDestination: '已完成局域网投递，准备构造 SMB 文件响应帧原路返回',
      encapsulationAction: '五层解封装交付 [ 抵达内网 NAS ]',
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: ethFrame,
      tone: 'emerald',
    });

    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  // --- BRANCH 2: CLASH TUN INTERCEPTION INSIDE PC BEFORE LEAVING TO ROUTER ---
  const isDirectPolicy =
    verdict.clashRuleOutcome?.policy === 'DIRECT' ||
    intervention.domain.toLowerCase().includes('bilibili') ||
    intervention.domain.toLowerCase().includes('baidu');

  let outboundDstIp = intervention.dstIp;
  let outboundL7: PacketDraft['l7Type'] = l7Kind;

  if (goesThroughClashTun) {
    outboundDstIp = isDirectPolicy
      ? intervention.domain.toLowerCase().includes('bilibili')
        ? '119.3.70.188'
        : '110.242.68.66'
      : '45.77.120.88';
    outboundL7 = isDirectPolicy ? 'TLS_CLIENT_HELLO' : 'PROXY_ENCRYPTED';

    const tunCoreFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: false,
        srcIp: '192.168.1.105',
        dstIp: outboundDstIp,
        l7Type: outboundL7,
        socketBoundToPhysNic: true,
      })
    );

    pushStage({
      id: 'pc-clash-tun-core',
      deviceId: 'pc-host',
      activeLayer: 'L7',
      activeSoftware: 'clash',
      phaseLabel: '日本用户电脑 · L7 Clash 核心软件加密重封',
      title: isDirectPolicy
        ? `Clash 识别「${intervention.domain}」命中 DIRECT → 防环路直连 ${outboundDstIp}`
        : `Clash 接管 ${appDisplayName} 请求 → 加密重封发往美国 IP 45.77.120.88`,
      detail: isDirectPolicy
        ? 'Clash 核心反查 Fake-IP 映射表还原真实域名，命中 DIRECT 直连规则，绑定物理 Wi-Fi 网卡避免再次回环进 TUN。'
        : `Clash 核心进程把 ${appDisplayName} 发往 Gemini 的原始请求裹入 TLS+AEAD 加密隧道，将外层目的 IP 改写为美国节点 45.77.120.88:443，并绑定物理 Wi-Fi 网卡防环路！`,
      whereNow: '日本用户电脑 · L7 应用层 → Clash 核心软件 (mihomo)',
      operator: 'Clash 代理核心软件 (Fake-IP 还原 + 规则分流 + AEAD 加密)',
      nextDestination: isDirectPolicy
        ? `向下经防环路 Socket 送往本机 L2 Wi-Fi 物理网卡（直连 ${outboundDstIp}）`
        : '向下经防环路 Socket 送往本机 L2 Wi-Fi 物理网卡（发往美国出口 45.77.120.88:443）',
      encapsulationAction: isDirectPolicy
        ? '剥离 Fake-IP → 防环路直连'
        : 'Clash 套上 AEAD 密文 · 目的改为美国 45.77.120.88',
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: tunCoreFrame,
      tone: isDirectPolicy ? 'emerald' : 'violet',
    });
  }

  // --- PC L2 PHYSICAL WI-FI NIC OUTBOUND ---
  const pcWifiFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: true,
      srcMac: 'a4:83:e7:11:22:33',
      dstMac: 'c0:56:27:aa:bb:01',
      srcIp: '192.168.1.105',
      dstIp: outboundDstIp,
      l7Type: outboundL7,
      socketBoundToPhysNic: goesThroughClashTun || intervention.socketBoundToPhysNic,
    })
  );
  pushStage({
    id: 'pc-l2-wifi',
    deviceId: 'pc-host',
    activeLayer: 'L2',
    phaseLabel: '日本用户电脑 · L2 Wi-Fi 物理网卡封装',
    title: '物理网卡补齐 14B Ethernet II 帧头 (Dst MAC = 东京家用路由器)',
    detail: '通过 ARP 获取默认网关 192.168.1.1 的 MAC 地址，为数据包套上完整的 L2 以太网金属外壳送出电脑机箱！',
    whereNow: '日本用户电脑 · L2 数据链路层 (Wi-Fi 物理网卡)',
    operator: 'Wi-Fi 物理网卡驱动 + ARP 下一跳解析',
    nextDestination: '经家庭 Wi-Fi 无线射频发往「东京家用路由器」(192.168.1.1)',
    encapsulationAction: pcWifiFrame.draft.hasEthernet
      ? '封装 [ L2 Eth | L3 | L4 | L7 ]'
      : '已手动剥离 L2 [ L3 | L4 | L7 ]',
    shells: { l7: true, l4: true, l3: true, l2: pcWifiFrame.draft.hasEthernet },
    frame: pcWifiFrame,
    tone: 'teal',
  });

  // --- HOME L3 ROUTER (ONLY L1~L3!) ---
  const routerTtl = Math.max(0, intervention.ttl - 1);
  const routerFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: true,
      srcMac: 'c0:56:27:aa:bb:01',
      dstMac: '00:90:fb:cc:dd:ee',
      srcIp: '126.158.42.19',
      dstIp: outboundDstIp,
      ttl: routerTtl,
      l7Type: outboundL7,
    })
  );

  if (routerTtl === 0) {
    pushStage({
      id: 'router-l3-drop',
      deviceId: 'home-router',
      activeLayer: 'L3',
      phaseLabel: '东京家用路由器 · L3 TTL 归零丢包',
      title: 'TTL 减 1 后归零 · 家用路由器丢弃并回发 ICMP Time Exceeded',
      detail: '点击「家用路由器」可看到它最高只展开到 L3：TTL 从 1 扣减至 0，路由器立即丢弃此包！',
      whereNow: '东京家用路由器 · L3 网络层 (仅支持 L1~L3)',
      operator: '家用路由器 L3 路由转发芯片',
      nextDestination: '已丢弃 [ DROP ] — 向日本用户电脑回发 ICMP Type 11 超时报文',
      encapsulationAction: 'TTL 1 → 0 · 路由丢包 [ ICMP Type 11 ]',
      shells: { l7: true, l4: true, l3: true, l2: routerFrame.draft.hasEthernet },
      frame: routerFrame,
      tone: 'rose',
      dropped: true,
      dropReason: '家用路由器将 TTL 减 1 后归零，回发 ICMP Time Exceeded。',
    });
    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  pushStage({
    id: 'router-l3-fwd',
    deviceId: 'home-router',
    activeLayer: 'L3',
    phaseLabel: '东京家用路由器 · 仅展开至 L3 (SNAT + TTL-1)',
    title: `路由器 SNAT 换为东京公网 IP (126.158.42.19) · TTL ${intervention.ttl}→${routerTtl}`,
    detail: `点击「家用路由器」展开观察：它只有 L1/L2/L3 三层！剥离旧 LAN MAC，完成 SNAT 与校验和重算 (${routerFrame.ipv4ChecksumHex})，绝不拆开 L4/L7！`,
    whereNow: '东京家用路由器 · L3 网络层 (仅支持 L1~L3，L4/L7 未拆封)',
    operator: '家用路由器路由转发芯片 + SNAT 地址转换模块',
    nextDestination: isDnsDst
      ? '经光纤 WAN 口发往「上游公共 DNS 服务器」(223.5.5.5:53)'
      : '重封 WAN MAC 后经光纤宽带发往「日本运营商网关 (NTT AS4713)」',
    encapsulationAction: `仅拆到 L3 · SNAT→126.158.42.19 · TTL ${intervention.ttl}→${routerTtl}`,
    shells: { l7: true, l4: true, l3: true, l2: routerFrame.draft.hasEthernet },
    frame: routerFrame,
    tone: 'amber',
  });

  // --- BRANCH 3: UPSTREAM DNS SERVER (Router -> DNS Server 223.5.5.5) ---
  if (isDnsDst) {
    const dnsReplyFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcIp: '126.158.42.19',
        dstIp: '223.5.5.5',
        ttl: routerTtl,
        protocol: 'UDP',
        dstPort: 53,
        l7Type: 'DNS_QUERY',
      })
    );
    pushStage({
      id: 'dns-l7-resolve',
      deviceId: 'dns-server',
      activeLayer: 'L7',
      phaseLabel: '上游 DNS 服务器 · L1→L7 完整拆封',
      title: `DNS 服务器 (223.5.5.5:53) 解封至 L7 读取「${intervention.domain}」`,
      detail: '点击「DNS 服务器」展开完整 5 层：逐层剥离 L2→L3→L4(UDP/53)，由 L7 DNS 进程查询并返回目标真实 IPv4 A 记录。',
      whereNow: '上游公共 DNS 服务器 (223.5.5.5) · L7 应用层',
      operator: 'DNS 递归解析守护进程 (UDP/53)',
      nextDestination: `构造「${intervention.domain}」的 DNS A 记录应答包返回东京路由器`,
      encapsulationAction: '五层拆封 · DNS A 记录解析完成',
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: dnsReplyFrame,
      tone: 'emerald',
    });
    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  // --- ISP EDGE GATEWAY (JAPAN NTT AS4713 · ONLY L1~L3!) ---
  const ispTtl = Math.max(0, routerTtl - 1);
  const ispFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: true,
      srcMac: '00:90:fb:cc:dd:ee',
      dstMac: '00:1b:21:ff:ee:01',
      srcIp: '126.158.42.19',
      dstIp: outboundDstIp,
      ttl: ispTtl,
      l7Type: outboundL7,
    })
  );

  if (ispTtl === 0) {
    pushStage({
      id: 'isp-l3-drop',
      deviceId: 'isp-gateway',
      activeLayer: 'L3',
      phaseLabel: '日本运营商网关 · L3 TTL 归零丢包',
      title: 'TTL=2 经过第二跳运营商网关扣减归零 · 丢包！',
      detail: '数据包撑过了家用路由器（TTL 2→1），但在运营商边界网关减 1 归零被丢弃（这正是 traceroute 第 2 跳探测原理）。',
      whereNow: '日本运营商边界网关 (NTT AS4713) · L3 网络层 (仅支持 L1~L3)',
      operator: 'NTT 骨干路由器 L3 转发引擎',
      nextDestination: '已丢弃 [ DROP ] — 回发 ICMP Time Exceeded 给东京家用路由器',
      encapsulationAction: 'TTL 1 → 0 · 第 2 跳丢包 [ DROP ]',
      shells: { l7: true, l4: true, l3: true, l2: ispFrame.draft.hasEthernet },
      frame: ispFrame,
      tone: 'rose',
      dropped: true,
      dropReason: '运营商边界网关将 TTL 扣减至 0，回发 ICMP Time Exceeded。',
    });
    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  const goingToUsProxy = outboundDstIp === '45.77.120.88';

  pushStage({
    id: 'isp-l3-route',
    deviceId: 'isp-gateway',
    activeLayer: 'L3',
    phaseLabel: '日本运营商网关 (NTT) · 仅展开至 L3 (跨洋 BGP)',
    title: goingToUsProxy
      ? `NTT 骨干网只见发往美国 IP 45.77.120.88 的加密包 · TTL ${routerTtl}→${ispTtl}`
      : `运营商网关按 BGP 骨干路由直发 ${outboundDstIp} · TTL ${routerTtl}→${ispTtl}`,
    detail: goingToUsProxy
      ? '日本 NTT 运营商网关最高只拆到 L3：执行跨太平洋海缆选路与 TTL-1，因为内层载荷已被 Clash 加密，运营商根本不知道里面是 Gemini 请求！'
      : '点击「日本运营商网关」展开 L1~L3：直连流量经骨干光纤直送目标服务器机房，无需绕道美国代理。',
    whereNow: '日本运营商网关 (NTT AS4713) · L3 网络层 (仅支持 L1~L3)',
    operator: 'NTT 骨干路由器 BGP 国际路由引擎',
    nextDestination: goingToUsProxy
      ? '经跨太平洋海底光缆发往「美国洛杉矶代理节点」(45.77.120.88:443)'
      : `经骨干光纤直发「公网目标服务器」(${outboundDstIp}:${intervention.dstPort})`,
    encapsulationAction: `BGP 选路 · TTL ${routerTtl}→${ispTtl} · 重算校验和`,
    shells: { l7: true, l4: true, l3: true, l2: ispFrame.draft.hasEthernet },
    frame: ispFrame,
    tone: goingToUsProxy ? 'violet' : 'sky',
  });

  // --- US-WEST PROXY SERVER -> GOOGLE GEMINI TWO-HOP DELIVERY! ---
  if (goingToUsProxy) {
    // Stage A: US-West Proxy Server unpacks L1->L7, decrypts Japan tunnel, swaps source IP to US IP 45.77.120.88!
    const usOutboundFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: '00:50:56:aa:45:77',
        dstMac: '42:01:0a:8e:fa:01',
        srcIp: '45.77.120.88',
        dstIp: '142.250.190.46',
        ttl: 64,
        dstPort: 443,
        l7Type: 'TLS_CLIENT_HELLO',
      })
    );

    pushStage({
      id: 'us-proxy-l7-relay',
      deviceId: 'proxy-server',
      activeLayer: 'L7',
      phaseLabel: '美国代理节点 (45.77.120.88) · L1→L7 解密并换 US IP',
      title: `美国节点拆封五层解密日本隧道 → 以美国 IP 45.77.120.88 转发「${intervention.domain}」`,
      detail:
        '点击「美国代理节点」展开完整 5 层：剥离来自日本 126.158.42.19 的外层包，在 L7 解密出 gemini.google.com，在当地解析为 142.250.190.46，并以美国源 IP 45.77.120.88 重新封装发出！',
      whereNow: '美国洛杉矶代理节点 (45.77.120.88) · L7 代理服务端',
      operator: '美国代理服务端 (Trojan/VLESS 解密 + 出站源 IP 替换)',
      nextDestination: `以美国公网 IP 45.77.120.88 发往「Google Gemini 服务器」(142.250.190.46:443)`,
      encapsulationAction: '解密日本隧道 → 换美国源 IP 45.77.120.88 再转发',
      shells: { l7: true, l4: true, l3: true, l2: usOutboundFrame.draft.hasEthernet },
      frame: usOutboundFrame,
      tone: 'violet',
    });

    // Stage B: Google Gemini Server (142.250.190.46) receives from US IP 45.77.120.88 and unpacks L1->L7!
    const geminiArrivalFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: '42:01:0a:8e:fa:01',
        dstMac: '00:1a:11:ge:mi:01',
        srcIp: '45.77.120.88',
        dstIp: '142.250.190.46',
        ttl: 62,
        dstPort: 443,
        l7Type: 'TLS_CLIENT_HELLO',
      })
    );

    pushStage({
      id: 'gemini-server-l7',
      deviceId: 'public-server',
      activeLayer: 'L7',
      phaseLabel: 'Google Gemini 服务器 · L1→L7 验美 IP 并交付',
      title: `Google Gemini (142.250.190.46:443) 收到美国 IP 45.77.120.88 请求 · 交付 L7`,
      detail:
        'Google 前端服务器逐层剥离 L1→L2→L3→L4，检查到来源 IP 为美国洛杉矶 45.77.120.88（完全看不到日本东京的真实 IP 126.158.42.19），成功交付给 L7 Gemini 模型服务！',
      whereNow: 'Google Gemini 服务器 (142.250.190.46) · L7 应用层',
      operator: 'Google Frontend (GFE) + Gemini 推理服务进程',
      nextDestination: '已成功送达 Gemini！准备生成回答并沿「美代理 → 日本 NTT → 东京路由器 → 电脑」原路返回',
      encapsulationAction: '五层拆封完成 · 源 IP=美国 45.77.120.88 校验通过',
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: geminiArrivalFrame,
      tone: 'emerald',
    });

    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  // --- DIRECT PUBLIC SERVER DELIVERY (L1..L7 FULL 5-LAYER UNPACK) ---
  pushStage({
    id: 'dest-server-l7',
    deviceId: 'public-server',
    activeLayer: 'L7',
    phaseLabel: '公网目标服务器 · L1→L7 完整拆封交付',
    title: `目标服务器 (${outboundDstIp}:${intervention.dstPort}) 完成五层解封装`,
    detail: '点击「Gemini / 目标服」展开完整 5 层：依次校验并剥离 L2→L3→L4，最终把应用数据交给 L7 Web 服务处理。',
    whereNow: `公网目标服务器 (${outboundDstIp}) · L7 应用层`,
    operator: 'Nginx / HTTPS Web 服务进程 (:443)',
    nextDestination: '已完成直连交付，准备封装 HTTP/TLS 响应原路返回东京电脑',
    encapsulationAction: '逐层剥离 L2→L3→L4 · 交付 [ L7 核心 ]',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: ispFrame,
    tone: 'emerald',
  });

  return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
}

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

/**
 * Generates wire-level byte-by-byte provenance for any 3D lifecycle stage:
 * explicitly explains WHO stamped/rewrote each byte range, its hex bytes,
 * whether it was mutated at THIS exact hop, and WHAT PURPOSE those bytes serve!
 */
export function getByteProvenanceList(
  stage: LifecycleStage3D,
  sourceApp: 'antigravity' | 'chrome' = 'antigravity'
): ByteProvenanceItem[] {
  const appName = sourceApp === 'antigravity' ? 'Antigravity 软件' : 'Chrome 浏览器';
  const { frame, id: stageId, deviceId } = stage;
  const bytes = frame.bytes;
  const isRouter = deviceId === 'home-router';
  const isIsp = deviceId === 'isp-gateway';
  const isSwitch = deviceId === 'lan-switch';
  const isUsProxy = deviceId === 'proxy-server';
  const isGeminiDest = deviceId === 'public-server' && frame.draft.srcIp === '45.77.120.88';
  const isClashStage = stageId === 'pc-clash-tun-core';
  const isProxyEncrypted = frame.draft.l7Type === 'PROXY_ENCRYPTED';

  return frame.fields.map((field) => {
    const slice = bytes.slice(field.byteStart, field.byteStart + field.byteLength);
    const hexSnippet = slice.map((b) => b.toString(16).padStart(2, '0')).join(' ');

    let stampedBy = 'OS 内核协议栈';
    let stampBadge = '内核封装';
    let stampTone: ByteProvenanceItem['stampTone'] = 'sky';
    let purpose = field.explanation;
    let changedAtThisHop = false;

    switch (field.id) {
      case 'l2.dstMac':
      case 'l2.srcMac':
      case 'l2.etherType': {
        if (isRouter) {
          stampedBy = '东京家用路由器 L2 网卡（剥离旧 LAN MAC → 重贴 WAN MAC）';
          stampBadge = '路由器重贴 L2';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isIsp) {
          stampedBy = '日本 NTT 骨干路由器 L2（替换为跨洋海缆下一跳 MAC）';
          stampBadge = 'NTT 改写 L2';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isUsProxy) {
          stampedBy = '美国代理节点物理网卡（重构发往 Google 机房的 L2 帧头）';
          stampBadge = '美代理重封 L2';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isSwitch) {
          stampedBy = '电脑有线网卡加装 · 交换机只读取 Dst MAC 查 CAM 端口表，绝不改写！';
          stampBadge = '交换机只读不改';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else {
          stampedBy = '本机物理网卡驱动 (Wi-Fi / Ethernet) + ARP 表';
          stampBadge = '本机网卡贴 L2';
          stampTone = 'teal';
          changedAtThisHop = stageId === 'pc-l2-wifi' || stageId === 'pc-l2-eth';
        }
        if (field.id === 'l2.dstMac') {
          purpose =
            '决定「当前这一跳」物理链路的直接接收设备 MAC（仅在相邻两台设备间有效，每经过一次路由器就会彻底重写）。';
        } else if (field.id === 'l2.srcMac') {
          purpose =
            '标明当前发出数据帧的物理网卡硬件地址；局域网交换机靠这 6 字节自动学习 MAC-端口映射表。';
        } else {
          purpose =
            '2 字节协议类型标识（0x0800 = IPv4），告诉接收方网卡：拆掉这 14 字节外壳后应交给 IPv4 引擎处理。';
        }
        break;
      }

      case 'l3.verIhl': {
        stampedBy = isUsProxy
          ? '美国代理服务器内核 IPv4 栈（发起新连接重封）'
          : isClashStage
            ? 'Clash 出站 Socket 经 OS 内核 IPv4 栈封装'
            : '日本用户电脑 OS 内核 IPv4 协议栈';
        stampBadge = frame.draft.hasEthernet ? 'OS 写 IPv4 头' : 'TUN 裸包起点 0x45';
        stampTone = 'sky';
        changedAtThisHop = stageId === 'pc-l3-route' || isClashStage || isUsProxy;
        purpose = frame.draft.hasEthernet
          ? '首字节 0x45 表示 IPv4 (4) 且首部固定 20 字节 (5×4B)，解析器据此确定 L4 头部从哪里开始。'
          : '在 Clash TUN 虚拟网卡中无 L2 帧头，0x45 直接位于第 0 字节！这是区分 TUN 三层裸包与普通以太网帧的铁证。';
        break;
      }

      case 'l3.totalLen': {
        stampedBy = isUsProxy
          ? '美国代理节点内核 IPv4 栈'
          : isClashStage
            ? 'Clash 核心封装加密载荷后由内核计算'
            : 'OS 内核 IPv4 协议栈';
        stampBadge = '内核算包长';
        stampTone = 'sky';
        changedAtThisHop = stageId === 'pc-l3-route' || isClashStage || isUsProxy;
        purpose = '标明整个 IPv4 数据报总字节数（首部 + L4 + L7），供接收端精确截取完整载荷边界。';
        break;
      }

      case 'l3.ttl': {
        if (isRouter) {
          stampedBy = '东京家用路由器 L3 路由芯片（本跳执行 TTL 减 1）';
          stampBadge = '路由器 TTL-1';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isIsp) {
          stampedBy = '日本 NTT 运营商网关 L3（本跳再次 TTL 减 1）';
          stampBadge = 'NTT TTL-1';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isSwitch) {
          stampedBy = '本机内核置初值 · 纯二层交换机看不懂 L3，TTL 纹丝不动！';
          stampBadge = '交换机不改 TTL';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else if (isUsProxy) {
          stampedBy = '美国代理服务器重建全新出站 IPv4 连接（重置 TTL=64）';
          stampBadge = '美代理重置 TTL';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else {
          stampedBy = 'OS 内核 IPv4 协议栈（写入初始跳数上限）';
          stampBadge = '内核置初始 TTL';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'pc-l3-route';
        }
        purpose =
          '路由防环路生命计数器：每经过一台 L3 路由器就减 1，归零立刻丢包并回发 ICMP Time Exceeded（traceroute 的底层原理）。';
        break;
      }

      case 'l3.protocol': {
        stampedBy = 'OS 内核 IPv4 协议栈';
        stampBadge = frame.draft.protocol === 'TCP' ? '标识 L4=TCP(0x06)' : '标识 L4=UDP(0x11)';
        stampTone = 'sky';
        changedAtThisHop = stageId === 'pc-l3-route';
        purpose =
          '1 字节上层协议号（0x06=TCP，0x11=UDP），告诉目标主机拆掉 IPv4 头部后把载荷交给 TCP 还是 UDP 引擎。';
        break;
      }

      case 'l3.checksum': {
        if (!frame.ipv4ChecksumValid) {
          stampedBy = '你手动破坏了这 2 字节校验和！';
          stampBadge = '已手动篡改损坏';
          stampTone = 'rose';
          changedAtThisHop = true;
        } else if (isRouter) {
          stampedBy = '东京家用路由器（因修改了 TTL 与 SNAT 源 IP，必须重算 RFC 1071）';
          stampBadge = '路由器重算校验';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isIsp) {
          stampedBy = '日本 NTT 运营商网关（因 TTL 减 1，本跳重新计算）';
          stampBadge = 'NTT 重算校验';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isUsProxy) {
          stampedBy = '美国代理节点内核（为新美国 IP 头部计算校验和）';
          stampBadge = '美代理新算校验';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else {
          stampedBy = 'OS 内核 IPv4 引擎（按 RFC 1071 对 20B 首部逐词反码求和）';
          stampBadge = 'RFC 1071 校验';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'pc-l3-route' || isClashStage;
        }
        purpose =
          '2 字节硬件级防篡改校验码：只要 IPv4 首部里任意 1 bit（包括 TTL/IP）发生变动都必须重算，否则下一跳直接静默丢包。';
        break;
      }

      case 'l3.srcIp': {
        if (isUsProxy || isGeminiDest) {
          stampedBy = '美国洛杉矶代理节点（彻底隐藏日本 IP，替换为美国出口 IP 45.77.120.88）';
          stampBadge = '美代理换 US IP';
          stampTone = 'violet';
          changedAtThisHop = isUsProxy;
        } else if (isRouter || isIsp) {
          stampedBy = '东京家用路由器 SNAT 模块（将内网 192.168.1.105 替换为东京公网 126.158.42.19）';
          stampBadge = '路由器 SNAT 改写';
          stampTone = 'amber';
          changedAtThisHop = isRouter;
        } else if (isClashStage || stageId === 'pc-l2-wifi') {
          stampedBy = 'Clash 防环路出站 Socket（绑定物理 Wi-Fi 网卡 IP 192.168.1.105）';
          stampBadge = 'Clash 绑定物理 IP';
          stampTone = 'violet';
          changedAtThisHop = isClashStage;
        } else {
          stampedBy = 'OS 内核依据出站网卡填写本机源 IP（TUN 阶段为 198.18.0.1）';
          stampBadge = '本机源 IP';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'pc-l3-route';
        }
        purpose =
          '4 字节发送方身份标识：决定回程数据包发给谁，也是 Google Gemini 判断你位于「美国」而非「日本」的关键依据！';
        break;
      }

      case 'l3.dstIp': {
        if (isUsProxy || isGeminiDest) {
          stampedBy = '美国代理节点本地无污染 DNS 解析（填入 Google Gemini 真实 IP 142.250.190.46）';
          stampBadge = '美代理填 Gemini IP';
          stampTone = 'emerald';
          changedAtThisHop = isUsProxy;
        } else if (isClashStage || (isProxyEncrypted && (stageId === 'pc-l2-wifi' || isRouter || isIsp))) {
          stampedBy = 'Clash 核心规则引擎（把 Fake-IP 改写为美国出口节点 45.77.120.88）';
          stampBadge = 'Clash 改写为美节点';
          stampTone = 'violet';
          changedAtThisHop = isClashStage;
        } else if (frame.draft.dstIp.startsWith('198.18.')) {
          stampedBy = 'Clash 内置 Fake-IP DNS（0ms 签发假地址 198.18.0.x 引流进 TUN）';
          stampBadge = 'Clash Fake-IP';
          stampTone = 'violet';
          changedAtThisHop = stageId === 'pc-l3-route';
        } else {
          stampedBy = `${appName} 解析目标后由 OS 内核写入目的 IP`;
          stampBadge = '目标服务器 IP';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'pc-l3-route';
        }
        purpose =
          '4 字节全网路由导航地址：每一台三层路由器都拿着这 4 字节做 32 位最长前缀匹配 (LPM)，决定下一跳把包送去哪。';
        break;
      }

      case 'l4.srcPort':
      case 'l4.dstPort':
      case 'l4.seqAck':
      case 'l4.flags':
      case 'l4.udpLen': {
        if (isRouter || isIsp || isSwitch) {
          stampedBy = '本机/代理 L4 写入 · 中间路由器与交换机绝不拆封 L4，原样密封透传！';
          stampBadge = '中间设备未动 L4';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else if (isUsProxy) {
          stampedBy = '美国代理服务器内核 TCP 栈（向 Google Gemini 建立全新外层 TCP 443 连接）';
          stampBadge = '美代理新建 TCP';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isClashStage) {
          stampedBy = 'Clash 核心代理出站 Socket（新建发往美国节点 :443 的加密隧道 TCP 连接）';
          stampBadge = 'Clash 外层 TCP';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else {
          stampedBy = `操作系统内核 ${frame.draft.protocol} 协议栈（为 ${appName} 分配端口会话）`;
          stampBadge = `OS ${frame.draft.protocol} 栈加装`;
          stampTone = 'violet';
          changedAtThisHop = stageId === 'pc-l4-encap';
        }
        if (field.id === 'l4.srcPort') {
          purpose = `2 字节临时源端口：用来区分你电脑上同时运行的 ${appName}、Chrome 等多个软件，让回包精准投递回原进程。`;
        } else if (field.id === 'l4.dstPort') {
          purpose =
            '2 字节服务端口号（443=HTTPS/代理，53=DNS，445=SMB），指定目标服务器上由哪个监听服务进程接收。';
        } else if (field.id === 'l4.flags') {
          purpose =
            '1 字节连接状态控制位（SYN 建连 / ACK 确认 / PSH 立即推送 / FIN 优雅关闭 / RST 强制中断）。';
        } else {
          purpose = field.explanation;
        }
        break;
      }

      default: {
        // L7 Application Payload bytes
        if (isRouter || isIsp || isSwitch) {
          stampedBy = isProxyEncrypted
            ? 'Clash AEAD 密文载荷 · 路由器/日本 NTT 运营商完全看不懂且不拆封！'
            : `${appName} 业务载荷 · 中间路由器/交换机不拆 L7，原样透传`;
          stampBadge = isProxyEncrypted ? 'AEAD 密文·运营商盲视' : 'L7 原样密封透传';
          stampTone = isProxyEncrypted ? 'violet' : 'emerald';
          changedAtThisHop = false;
        } else if (isClashStage && isProxyEncrypted) {
          stampedBy = 'Clash 核心代理引擎（把 Antigravity 的原始请求加密打包进 TLS+AEAD 隧道）';
          stampBadge = 'Clash 加密隧道载荷';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isUsProxy) {
          stampedBy = '美国代理服务端（解开日本密文，还原纯正 TLS ClientHello 发往 Gemini）';
          stampBadge = '美代理还原 L7 载荷';
          stampTone = 'emerald';
          changedAtThisHop = true;
        } else if (isGeminiDest) {
          stampedBy = `${appName} 构造的原始请求，由 Google Gemini L7 最终解封读取`;
          stampBadge = 'Gemini 读取 L7';
          stampTone = 'emerald';
          changedAtThisHop = true;
        } else {
          stampedBy = `${appName} 应用进程直接写入（包含目标域名 SNI / 请求业务数据）`;
          stampBadge = `${sourceApp === 'antigravity' ? 'Antigravity' : 'Chrome'} 写入 L7`;
          stampTone = 'emerald';
          changedAtThisHop = stageId === 'pc-l7-birth';
        }
        purpose =
          field.id === 'l7.domain'
            ? isProxyEncrypted
              ? '原本明文暴露的域名已被 Clash 锁入加密载荷，沿途运营商无法嗅探你的访问目标。'
              : 'TLS SNI 或 DNS 查询中的目标域名（如 gemini.google.com），决定服务器签发哪张 HTTPS 证书与路由到哪个应用。'
            : field.explanation;
        break;
      }
    }

    return {
      id: field.id,
      layer: field.layer,
      name: field.name,
      valueDisplay: field.valueDisplay,
      byteStart: field.byteStart,
      byteLength: field.byteLength,
      hexSnippet,
      stampedBy,
      stampBadge,
      stampTone,
      purpose,
      changedAtThisHop,
    };
  });
}

