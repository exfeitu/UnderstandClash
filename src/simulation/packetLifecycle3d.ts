import {
  encodePacketFrame,
  evaluateMutatedPacket,
  isValidIpAddress,
  isValidIpv4,
  isValidIpv6,
  type EncodedPacketFrame,
  type MutatedPacketVerdict,
  type PacketDraft,
  type TcpFlagSet,
} from './packetEngine';
import { matchesRoute } from './dualNicEngine';
import {
  createDefaultTopologyState,
  DEFAULT_PC_CLASH_RULES,
  findFamousWebsite,
  findWiredDevicePath,
  matchPcClashRule,
  type CustomTopologyState,
  type PcClashRuleItem,
} from './networkSandbox';
import {
  deviceLocalToGlobeWorld,
  getDeviceGeoCoord,
} from './globeMath';
import type { ClashConfig, DualNicConfig } from './types';

export type Scenario3DId =
  | 'jp_us_gemini_tun'
  | 'multi_overlay_all_on'
  | 'tailscale_mesh_p2p'
  | 'ngrok_reverse_tunnel'
  | 'ipv6_direct_global'
  | 'nat_cgnat_pat'
  | 'nat_traversal_frp'
  | 'dual_nas_lan'
  | 'dual_baidu_wifi'
  | 'dns_query_flow'
  | 'clash_bili_direct';

export type MultiOverlayTarget = 'lan-nas' | 'tailscale' | 'public-gemini' | 'ngrok';

export type Layer3DId = 'L7' | 'L4' | 'L3' | 'L2' | 'L1';

export type PcSoftwareId =
  | 'antigravity'
  | 'chrome'
  | 'clash'
  | 'ngrok'
  | 'clash-tun'
  | 'tailscale-nic'
  | 'os-kernel';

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
 *  - L7 Deck: Antigravity (AI IDE), Chrome (Browser), Clash (Proxy Core), ngrok (Reverse Tunnel Agent)
 *  - L3 Deck: OS Routing Table, Clash TUN Virtual NIC (`utun99`), Tailscale WireGuard NIC (`tailscale0`)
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
    localZ: -0.45,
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
  ngrok: {
    id: 'ngrok',
    label: 'ngrok',
    subtitle: '反向 TLS 隧道',
    layer: 'L7',
    localX: 0.0,
    localZ: 0.56,
    accentHex: '#f59e0b',
    accentNum: 0xf59e0b,
  },
  'os-kernel': {
    id: 'os-kernel',
    label: 'OS 路由表',
    subtitle: '内核 LPM',
    layer: 'L3',
    localX: -0.86,
    localZ: 0.14,
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
  },
  'clash-tun': {
    id: 'clash-tun',
    label: 'Clash TUN',
    subtitle: 'utun99 · 0/1',
    layer: 'L3',
    localX: 0.86,
    localZ: 0.14,
    accentHex: '#c084fc',
    accentNum: 0xc084fc,
  },
  'tailscale-nic': {
    id: 'tailscale-nic',
    label: 'Tailscale',
    subtitle: 'tailscale0 · WG',
    layer: 'L3',
    localX: 0.0,
    localZ: -0.5,
    accentHex: '#14b8a6',
    accentNum: 0x14b8a6,
  },
};

export type BuiltinDevice3DId =
  | 'pc-host'
  | 'wifi-ap'
  | 'lan-switch'
  | 'lan-nas'
  | 'home-router'
  | 'fiber-ont'
  | 'isp-gateway'
  | 'dns-server'
  | 'jp-ixp'
  | 'us-ixp'
  | 'proxy-server'
  | 'cdn-edge'
  | 'public-server';

export type Device3DId = BuiltinDevice3DId | (string & {});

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
  /** World X/Z legacy footprint coordinates */
  x: number;
  z: number;
  /** Optional explicit geographic latitude/longitude on the 3D Earth globe */
  lat?: number;
  lon?: number;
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

export interface LifecycleSandboxContext {
  topology?: CustomTopologyState;
  clashRules?: PcClashRuleItem[];
  sourceDeviceId?: Device3DId;
  cdnCacheHit?: boolean;
  tunEnabled?: boolean;
  fakeIpEnabled?: boolean;
  /** When true, Tailscale encounters Symmetric NAT and falls back to DERP HTTPS/443 relay instead of STUN P2P */
  tailscaleDerpFallback?: boolean;
  /** When true (recommended), Clash bypasses Tailscale 100.64.0.0/10 & ngrok control traffic; when false, demonstrates TUN double-encapsulation conflict */
  clashBypassOverlays?: boolean;
  /** Destination target selector for the All-On Multi-Overlay Conflict Lab */
  multiOverlayTarget?: MultiOverlayTarget;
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
 *  - Workstation PC (Tokyo User): L1..L7 (All 5 layers + real motherboard/CPU/RAM/GPU/NIC + Antigravity/Clash)
 *  - Wi-Fi 6 AP / L2 Gigabit Switch / NTT GE-PON ONT: L1, L2 ONLY (no L3/L4/L7, TTL unchanged!)
 *  - Home L3 Router / Tokyo NTT BNG / Chiba FASTER IXP / LA Equinix IXP: L1, L2, L3 ONLY (TTL-1!)
 *  - DNS Server / US-West Proxy VPS / CDN Anycast Edge / Target Origin Server / Home LAN NAS: L1..L7
 */
export const DEVICES_3D: Record<BuiltinDevice3DId, Device3DSpec> = {
  'pc-host': {
    id: 'pc-host',
    name: '日本用户电脑 (Tokyo Workstation PC)',
    shortLabel: '日本用户电脑',
    category: 'host',
    ipLabel: 'Wi-Fi6 192.168.1.105 · 有线 192.168.50.100 · TUN 198.18.0.1',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层完整主机 (L1~L7)',
    unpackedBoundaryNote:
      '作为日本东京家庭局域网内的终端电脑，运行着 Antigravity、Chrome 与 Clash 核心；开启 TUN 后在 L3 截获原始流量并由 Clash 核心加密发出。',
    x: -11.4,
    z: 0.2,
    width: 3.2,
    depth: 2.4,
    closedHeight: 3.4,
    accentHex: '#0284c7',
    accentNum: 0x0284c7,
    focusCamPos: [-11.4, 6.2, 12.8],
    focusCamTarget: [-11.4, 2.2, 0.2],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层接口 (Wi-Fi 6 射频 / 千兆 RJ45)',
        subtitle: '无线射频调制与有线电信号发送',
        roleInDevice: '将以太网帧转为 Wi-Fi 6 射频信号发向客厅 AP，或转为电信号经超六类网线发向交换机。',
        packetAction: 'Bits 射频 / 电信号输出',
        accentHex: '#d97706',
        accentNum: 0xd97706,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (Wi-Fi 6 / 有线网卡)',
        subtitle: 'ARP 查网关 MAC · 封装 14B 帧头',
        roleInDevice: '查 ARP 表填入东京家庭主路由或内网 NAS 的 MAC 地址，封装 14 字节数据链路层帧头。',
        packetAction: '封装 [ L2 Ethernet / 802.11 ]',
        accentHex: '#0891b2',
        accentNum: 0x0891b2,
      },
      {
        layer: 'L3',
        code: 'L3',
        title: '网络层 (IPv4 路由表 LPM + Clash TUN)',
        subtitle: '最长前缀匹配 · RFC 1071 校验 · 0/1 劫持',
        roleInDevice: '封装 20B IPv4 头部并查路由表；TUN 模式下通过 0.0.0.0/1 截获纯三层裸包 (0x45)。',
        packetAction: '封装 [ L3 IPv4 ] / TUN 劫持',
        accentHex: '#0284c7',
        accentNum: 0x0284c7,
      },
      {
        layer: 'L4',
        code: 'L4',
        title: '传输层 (OS TCP / UDP Socket 栈)',
        subtitle: '端口四元组 · Seq/Ack · 控制标志位',
        roleInDevice: '分配临时源端口，控制可靠传输状态机、滑动窗口与连接复用。',
        packetAction: '封装 [ L4 TCP / UDP ]',
        accentHex: '#6366f1',
        accentNum: 0x6366f1,
      },
      {
        layer: 'L7',
        code: 'L7',
        title: '应用层 (Antigravity / Chrome / Clash 核心)',
        subtitle: 'Antigravity 发起请求 · Clash 规则分流加密',
        roleInDevice:
          '电脑内软件进程驻留在此层：Antigravity 与 Chrome 生成业务载荷，Clash 核心接管 TUN 流量并封装 AEAD 加密隧道。',
        packetAction: 'Antigravity 生成 / Clash 加密',
        accentHex: '#059669',
        accentNum: 0x059669,
      },
    ],
  },

  'wifi-ap': {
    id: 'wifi-ap',
    name: '客厅 Wi-Fi 6 无线接入点 (802.11ax AP)',
    shortLabel: 'Wi-Fi 6 AP',
    category: 'switch',
    ipLabel: '纯二层无线网桥 · 802.11ax ⇄ 802.3 以太网',
    maxLayer: 'L2',
    layerCapabilityBadge: '仅支持 L1~L2（无线转有线网桥）',
    unpackedBoundaryNote:
      '真实家庭局域网中，吸顶/客厅 Wi-Fi 6 AP 工作在纯二层网桥模式！它只解调 5GHz 无线射频并把 802.11 帧转为有线 802.3 以太网帧发往弱电箱交换机，绝不看 IP、绝不减 TTL！',
    x: -8.0,
    z: -2.8,
    width: 1.9,
    depth: 1.5,
    closedHeight: 0.68,
    accentHex: '#0891b2',
    accentNum: 0x0891b2,
    focusCamPos: [-8.0, 4.4, 3.8],
    focusCamTarget: [-8.0, 0.4, -2.8],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (5GHz Wi-Fi 6 射频 ⇄ PoE 千兆网口)',
        subtitle: 'OFDMA 无线射频解调 → 有线网口电脉冲',
        roleInDevice: '接收日本用户电脑发来的 5GHz 无线电波，转换为有线以太网电信号沿墙内网线送入弱电箱交换机。',
        packetAction: 'Wi-Fi 6 射频 → Cat6 网线',
        accentHex: '#d97706',
        accentNum: 0xd97706,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (802.11ax ⇄ 802.3 帧头转换)',
        subtitle: '仅剥离无线 BSS 封装 · 不拆 IP · TTL 保持不变',
        roleInDevice: '将无线帧透明桥接为标准 14B Ethernet II 帧，不修改源/目的 IP，也不会扣减 TTL。',
        packetAction: '二层无线桥接 · TTL 保持不变',
        accentHex: '#0891b2',
        accentNum: 0x0891b2,
      },
    ],
  },

  'lan-switch': {
    id: 'lan-switch',
    name: '弱电箱千兆管理交换机 (L2 Core Switch)',
    shortLabel: '弱电箱交换机',
    category: 'switch',
    ipLabel: '纯二层汇聚 · 8 口千兆 · MAC CAM 转发表',
    maxLayer: 'L2',
    layerCapabilityBadge: '仅支持 L1~L2（无 L3/L4/L7）',
    unpackedBoundaryNote:
      '家庭弱电箱核心交换机汇总客厅 AP、书房电脑、内网 NAS 和主路由器！作为纯二层交换机，它只读取目的 MAC 查 CAM 端口表做线速转发，TTL 永远保持不变，L3/L4/L7 全程密封透传。',
    x: -7.6,
    z: 1.8,
    width: 2.3,
    depth: 1.6,
    closedHeight: 0.72,
    accentHex: '#0891b2',
    accentNum: 0x0891b2,
    focusCamPos: [-7.6, 4.4, 8.2],
    focusCamTarget: [-7.6, 0.35, 1.8],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (8 口千兆 RJ45 交换背板)',
        subtitle: '汇总书房网口 / 客厅 AP / NAS / 主路由',
        roleInDevice: '从入站网口接收电信号，经硬件交换背板仅从匹配目标 MAC 的端口精准送出。',
        packetAction: '线速硬件背板端口转发',
        accentHex: '#d97706',
        accentNum: 0xd97706,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (MAC 学习与 CAM 转发表)',
        subtitle: '仅读 Dst MAC · 校验 FCS · 绝不拆 IPv4',
        roleInDevice: '只查看 L2 目的 MAC（去外网发往主路由，去内网直发 NAS），不改 MAC、不减 TTL！',
        packetAction: '查 MAC 表转发 · TTL 保持不变',
        accentHex: '#0891b2',
        accentNum: 0x0891b2,
      },
    ],
  },

  'lan-nas': {
    id: 'lan-nas',
    name: '家庭私有云 NAS (192.168.50.10)',
    shortLabel: '家庭 NAS',
    category: 'nas',
    ipLabel: '192.168.50.10 : SMB 445',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层内网存储终端 (L1~L7)',
    unpackedBoundaryNote:
      '挂载在弱电箱交换机纯净内网口的 NAS：经千兆交换机纯二层直达后，在本地完成 L1→L7 全五层拆封，全程不经过路由器与公网。',
    x: -7.6,
    z: 5.2,
    width: 2.0,
    depth: 1.7,
    closedHeight: 2.0,
    accentHex: '#059669',
    accentNum: 0x059669,
    focusCamPos: [-7.6, 5.5, 12.6],
    focusCamTarget: [-7.6, 1.6, 5.2],
    supportedLayers: makeFiveLayerServerSpecs(
      'SMB / 文件存储服务 (:445 · L7)',
      '处理局域网高速文件读写请求（全程不出公网）',
      'TCP 445 端口会话管理',
      '192.168.50.10 IPv4 接收（TTL 仍为 64）'
    ),
  },

  'home-router': {
    id: 'home-router',
    name: '东京家庭主路由器 (OpenWrt L3 / NAT)',
    shortLabel: '家庭主路由',
    category: 'router',
    ipLabel: 'LAN 192.168.1.1 · 东京公网 WAN 126.158.42.19',
    maxLayer: 'L3',
    layerCapabilityBadge: '仅支持 L1~L3（SNAT + 路由转发）',
    unpackedBoundaryNote:
      '家庭局域网出口的第一台三层路由设备！它剥离旧 LAN MAC，执行 SNAT（内网 192.168.1.105 → 东京公网 126.158.42.19）、把 TTL 减 1 并重算 RFC 1071 校验和，再封装 WAN MAC 送往 NTT 光猫。L4/L7 绝不拆封！',
    x: -4.4,
    z: -1.6,
    width: 2.3,
    depth: 1.7,
    closedHeight: 1.0,
    accentHex: '#d97706',
    accentNum: 0xd97706,
    focusCamPos: [-4.4, 4.9, 5.4],
    focusCamTarget: [-4.4, 0.9, -1.6],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (千兆 LAN 口 → WAN 上行口)',
        subtitle: '接收交换机上行电信号 → 输出至光猫',
        roleInDevice: '将来自弱电箱交换机的局域网电信号经主路由 WAN 口发往 NTT 光纤光猫。',
        packetAction: 'LAN 口 → WAN 口输出',
        accentHex: '#d97706',
        accentNum: 0xd97706,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (剥离 LAN MAC · 重封 WAN MAC)',
        subtitle: '替换 L2 帧头指向 NTT 汇聚网关',
        roleInDevice: '拆除局域网旧 L2 帧头，重新贴上通往日本 NTT 宽带接入网关的 WAN L2 帧头。',
        packetAction: '拆除旧 L2 → 重贴 WAN MAC',
        accentHex: '#0891b2',
        accentNum: 0x0891b2,
      },
      {
        layer: 'L3',
        code: 'L3',
        title: '网络层 (IPv4 路由 · SNAT · TTL-1 · 重算校验)',
        subtitle: 'SNAT→126.158.42.19 · TTL 64→63',
        roleInDevice: '路由器最高只处理到 L3：校验通过后执行 SNAT、TTL-1 并重算校验和，绝不拆开 L4/L7 密文！',
        packetAction: 'SNAT · TTL-1 · 重算 Checksum',
        accentHex: '#0284c7',
        accentNum: 0x0284c7,
      },
    ],
  },

  'fiber-ont': {
    id: 'fiber-ont',
    name: '东京 NTT 光纤光猫 (GE-PON ONU)',
    shortLabel: 'NTT 光猫',
    category: 'switch',
    ipLabel: '纯光电桥接 (ONU) · 1310nm 上行激光入户光纤',
    maxLayer: 'L2',
    layerCapabilityBadge: '仅支持 L1~L2（光电转换透传）',
    unpackedBoundaryNote:
      '日本 NTT FLET\'S 光纤宽带的真实入户终端（GE-PON ONU 桥接模式）！只负责把主路由发来的电信号调制为 1310nm 单模激光脉冲送入小区光交箱，属于纯 L1~L2 透传设备，不减 TTL、不改 IP！',
    x: -1.6,
    z: -1.6,
    width: 1.8,
    depth: 1.4,
    closedHeight: 0.65,
    accentHex: '#0891b2',
    accentNum: 0x0891b2,
    focusCamPos: [-1.6, 4.4, 5.0],
    focusCamTarget: [-1.6, 0.35, -1.6],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (RJ45 电口 ⇄ SC/APC 单模入户光纤)',
        subtitle: '1310nm 激光脉冲上行 → NTT 东京局端 OLT',
        roleInDevice: '将千兆网线电信号转换为激光光脉冲，沿单模光纤直达东京 NTT 区域局端机房。',
        packetAction: '电信号 → 1310nm 光脉冲入纤',
        accentHex: '#d97706',
        accentNum: 0xd97706,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (GE-PON GEM 帧封装透传)',
        subtitle: '二层桥接透传 · IPv4 与 TTL 完全不动',
        roleInDevice: '将以太网帧封装进 PON 光链路帧上行发送，不拆解 IPv4 头部，TTL 保持 63 不变。',
        packetAction: 'PON 二层光路透传 · TTL 不变',
        accentHex: '#0891b2',
        accentNum: 0x0891b2,
      },
    ],
  },

  'isp-gateway': {
    id: 'isp-gateway',
    name: '东京 NTT 宽带汇聚网关 (BNG · AS4713)',
    shortLabel: '东京 NTT 汇聚',
    category: 'gateway',
    ipLabel: 'NTT East Tokyo BNG (AS4713) · 城域汇聚路由',
    maxLayer: 'L3',
    layerCapabilityBadge: '仅支持 L1~L3（东京城域汇聚 BGP）',
    unpackedBoundaryNote:
      '日本宽带入网后的第一台运营商三层路由器 (NTT East Tokyo BNG)！终结家庭宽带认证与 VLAN，按城域路由表把发往美国 IP 45.77.120.88 的包转发给国际海缆出口，执行 TTL-1 (63→62)。',
    x: 1.4,
    z: -1.6,
    width: 2.2,
    depth: 1.7,
    closedHeight: 1.35,
    accentHex: '#e11d48',
    accentNum: 0xe11d48,
    focusCamPos: [1.4, 5.0, 5.4],
    focusCamTarget: [1.4, 1.0, -1.6],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (东京城域 OLT 汇聚万兆光口)',
        subtitle: '单模光纤 100G 骨干波分复用',
        roleInDevice: '汇聚东京千家万户的光猫光纤，上联日本国际骨干传输网。',
        packetAction: '10G 入户光口 → 100G 骨干光口',
        accentHex: '#d97706',
        accentNum: 0xd97706,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (终结家庭接入 L2 · 重封骨干帧)',
        subtitle: '剥离接入 VLAN / PPPoE → 贴城域核心 MAC',
        roleInDevice: '拆掉来自光猫/主路由的接入 L2 帧，换上通往千叶海缆出口的骨干链路 L2 帧头。',
        packetAction: '替换东京城域骨干 L2 帧头',
        accentHex: '#0891b2',
        accentNum: 0x0891b2,
      },
      {
        layer: 'L3',
        code: 'L3',
        title: '网络层 (AS4713 城域路由 · TTL 63→62)',
        subtitle: '验证源 IP 126.158.42.19 · 选路国际海缆出口',
        roleInDevice: '只工作到 L3：TTL 减 1、重算校验和，看不到加密隧道里的 gemini.google.com。',
        packetAction: 'AS4713 汇聚转发 · TTL 63→62',
        accentHex: '#0284c7',
        accentNum: 0x0284c7,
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
      'DNS 服务器是完整的五层终端：逐层拆封 L1→L2→L3→L4(UDP/53) 直到 L7 解析 QNAME 域名，再构造 DNS Answer A 记录返回。',
    x: 1.4,
    z: 2.4,
    width: 2.0,
    depth: 1.7,
    closedHeight: 2.1,
    accentHex: '#d97706',
    accentNum: 0xd97706,
    focusCamPos: [1.4, 5.6, 9.8],
    focusCamTarget: [1.4, 1.7, 2.4],
    supportedLayers: makeFiveLayerServerSpecs(
      'DNS 解析守护进程 (UDP/53)',
      '读取 L7 QNAME 域名 → 返回真实 IPv4 A 记录',
      'UDP 53 端口无连接收发',
      '223.5.5.5 IPv4 协议栈解封'
    ),
  },

  'jp-ixp': {
    id: 'jp-ixp',
    name: '日本千叶国际海缆出口 (NTT Tier-1 AS2914)',
    shortLabel: '千叶海缆出口',
    category: 'gateway',
    ipLabel: 'Chiba / Shima 海缆登陆站 · FASTER 跨太平洋光缆',
    maxLayer: 'L3',
    layerCapabilityBadge: '仅支持 L1~L3（国际 Tier-1 跨洋海缆）',
    unpackedBoundaryNote:
      '真实案例中的日本国际出境核心节点！由日本 NTT Global Tier-1 (AS2914) 运营，在千叶/志摩登陆站将数据包注入 9,000 公里长的 FASTER 跨太平洋海底光缆直奔美国西海岸，执行 BGP 路由与 TTL-1 (62→61)。',
    x: 4.4,
    z: -1.6,
    width: 2.2,
    depth: 1.7,
    closedHeight: 1.55,
    accentHex: '#0066ff',
    accentNum: 0x0066ff,
    focusCamPos: [4.4, 5.1, 5.4],
    focusCamTarget: [4.4, 1.0, -1.6],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (FASTER 跨太平洋海底光缆 · 9,000km)',
        subtitle: '超长距海底掺铒光纤放大器 · 光速跨洋 ~95ms',
        roleInDevice: '将光脉冲注入跨太平洋海底光缆，跨越太平洋直达美国西海岸登陆站。',
        packetAction: '注入跨太平洋海底光缆 (9,000km)',
        accentHex: '#d97706',
        accentNum: 0xd97706,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (MPLS / 海缆干线以太网帧重封)',
        subtitle: '贴上跨洋海缆对端洛杉矶核心路由 MAC',
        roleInDevice: '剥离东京城域 L2 帧头，重封国际跨洋传输干线的 L2 链路标签。',
        packetAction: '封装跨洋海缆 MPLS/L2 帧',
        accentHex: '#0891b2',
        accentNum: 0x0891b2,
      },
      {
        layer: 'L3',
        code: 'L3',
        title: '网络层 (NTT Tier-1 AS2914 BGP · TTL 62→61)',
        subtitle: '国际路由查表发往洛杉矶 · 重算校验和',
        roleInDevice: '纯三层骨干路由：仅根据外层目的 IP 45.77.120.88 决定走跨洋海缆，TTL 62→61，绝不拆 L4/L7！',
        packetAction: 'Tier-1 跨洋 BGP · TTL 62→61',
        accentHex: '#0284c7',
        accentNum: 0x0284c7,
      },
    ],
  },

  'us-ixp': {
    id: 'us-ixp',
    name: '洛杉矶核心交换中心 (Equinix LA1 / One Wilshire)',
    shortLabel: '洛杉矶交换中心',
    category: 'gateway',
    ipLabel: 'US-West Peering Hub · AS2914 ⇄ AS20473',
    maxLayer: 'L3',
    layerCapabilityBadge: '仅支持 L1~L3（美国西岸 BGP 互联交接）',
    unpackedBoundaryNote:
      '跨越太平洋抵达美国后的真实第一站！位于洛杉矶市中心 One Wilshire / Equinix LA1，负责把日本 NTT Tier-1 (AS2914) 送来的流量通过 BGP 对等互联交接给美国 VPS 机房运营商 (AS20473)，执行 TTL-1 (61→60)。',
    x: 7.8,
    z: -2.4,
    width: 2.2,
    depth: 1.7,
    closedHeight: 1.55,
    accentHex: '#6366f1',
    accentNum: 0x6366f1,
    focusCamPos: [7.8, 5.1, 4.6],
    focusCamTarget: [7.8, 1.0, -2.4],
    supportedLayers: [
      {
        layer: 'L1',
        code: 'L1',
        title: '物理层 (美西海缆登陆终结 → 洛杉矶数据中心光纤)',
        subtitle: '100G 交叉互联配线架 (Cross-Connect)',
        roleInDevice: '在洛杉矶数据中心机房通过物理光纤跳线将跨洋干线与美国云主机机房互联。',
        packetAction: '海缆落地 → 洛杉矶机房光纤',
        accentHex: '#d97706',
        accentNum: 0xd97706,
      },
      {
        layer: 'L2',
        code: 'L2',
        title: '数据链路层 (IXP 交换矩阵 · 重封美西机房 MAC)',
        subtitle: '替换 L2 帧头指向美国代理服务器机柜',
        roleInDevice: '剥离跨洋海缆旧 L2 帧，换上美国本地机房核心接入的 L2 帧头。',
        packetAction: '重封洛杉矶机房 L2 MAC',
        accentHex: '#0891b2',
        accentNum: 0x0891b2,
      },
      {
        layer: 'L3',
        code: 'L3',
        title: '网络层 (AS2914→AS20473 BGP 交接 · TTL 61→60)',
        subtitle: '精准定位 45.77.120.88 所在机房网段',
        roleInDevice: '纯三层互联边界：执行 AS 自治系统交接、TTL 61→60 并重算校验和，依然看不到加密的 Gemini 载荷！',
        packetAction: '美西 BGP 交接 · TTL 61→60',
        accentHex: '#0284c7',
        accentNum: 0x0284c7,
      },
    ],
  },

  'proxy-server': {
    id: 'proxy-server',
    name: '美国洛杉矶代理出口节点 (US-West VPS)',
    shortLabel: '美国代理节点',
    category: 'server',
    ipLabel: '美国出口 IP 45.77.120.88 : TCP 443',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层代理中转服务器 (L1~L7)',
    unpackedBoundaryNote:
      '全程中第一台重新拆封到 L7 的远程主机！先剥离来自日本 126.158.42.19 的外层包并解密 Clash AEAD 隧道，还原出 gemini.google.com，再以自己合法的「美国公网 IP 45.77.120.88」建立全新五层连接 (新包 TTL=64) 发往 Google！',
    x: 11.2,
    z: -3.4,
    width: 2.2,
    depth: 1.7,
    closedHeight: 2.5,
    accentHex: '#6366f1',
    accentNum: 0x6366f1,
    focusCamPos: [11.2, 6.0, 4.8],
    focusCamTarget: [11.2, 1.9, -3.4],
    supportedLayers: makeFiveLayerServerSpecs(
      '美国代理服务端 (Trojan/VLESS · L7 解密再转发)',
      '解密日本密文隧道 → 解析 gemini.google.com → 以美国 IP 45.77.120.88 重建连接',
      'TCP 443 入站解密 + 分配全新出站源端口发往 Google',
      '彻底剥离日本 IP 126.158.42.19 → 换用美国源 IP 45.77.120.88 (新 TTL=64)'
    ),
  },

  'cdn-edge': {
    id: 'cdn-edge',
    name: 'CDN / Anycast 边缘节点 (Cloudflare / Google GFE)',
    shortLabel: 'CDN 边缘节点',
    category: 'server',
    ipLabel: 'Anycast PoP 104.16.132.229 · 边缘缓存 HIT / 回源 MISS',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层 CDN 边缘节点 (L1~L7)',
    unpackedBoundaryNote:
      '真实互联网的核心加速枢纽！CDN 边缘节点支持完整 L1~L7：访问 YouTube / Bilibili / Cloudflare 等可缓存内容且命中缓存 (X-Cache: HIT) 时，直接在边缘 L7 返回响应（无需回源）；访问 Gemini 等动态推理或缓存未命中 (MISS) 时，则继续转发回源站服务器！',
    x: 11.2,
    z: 0.4,
    width: 2.2,
    depth: 1.7,
    closedHeight: 2.15,
    accentHex: '#0284c7',
    accentNum: 0x0284c7,
    focusCamPos: [11.2, 5.6, 7.9],
    focusCamTarget: [11.2, 1.55, 0.4],
    supportedLayers: makeFiveLayerServerSpecs(
      'CDN 边缘反向代理与缓存引擎 (X-Cache: HIT / MISS)',
      '校验域名与缓存键：静态命中直接就近返回，动态推理透传回源站',
      '终结客户端 TLS 1.3 / HTTP/2 连接并复用回源连接池',
      'Anycast 就近路由接入 · 记录真实来访客户端 / 代理出口 IP'
    ),
  },

  'public-server': {
    id: 'public-server',
    name: 'Google Gemini / 公网目标服务器',
    shortLabel: 'Gemini 服务器',
    category: 'server',
    ipLabel: 'Gemini GFE 142.250.190.46 : 443',
    maxLayer: 'L7',
    layerCapabilityBadge: '五层目标服务器 (L1~L7)',
    unpackedBoundaryNote:
      '终点站 Google Gemini 服务器拥有完整五层协议栈：自底向上依次剥离 L1→L2→L3→L4，校验来源 IP 是美国 45.77.120.88（完全不知情日本用户真实 IP），最终将 HTTPS 请求交付给 L7 Gemini 模型推理服务！',
    x: 11.2,
    z: 4.0,
    width: 2.2,
    depth: 1.7,
    closedHeight: 2.5,
    accentHex: '#059669',
    accentNum: 0x059669,
    focusCamPos: [11.2, 6.0, 12.2],
    focusCamTarget: [11.2, 1.9, 4.0],
    supportedLayers: makeFiveLayerServerSpecs(
      'Google Frontend (GFE) / Gemini 推理服务 (L7)',
      '校验 TLS SNI (gemini.google.com) 与美国源 IP → 生成流式回答返回',
      'TCP 443 端口四元组匹配与 TLS 1.3 会话解包',
      '接收来自美国 45.77.120.88 的 IPv4 包（经 Google Edge TTL=63）'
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
  multi_overlay_all_on: {
    id: 'multi_overlay_all_on',
    name: '全开叠加栈：双网卡 + Clash TUN + Tailscale + ngrok 路由仲裁与冲突演示',
    shortName: '全开冲突演示',
    subtitle:
      '一台电脑同时开双网卡 + Clash TUN (/1) + Tailscale (/10) + ngrok，用内核 LPM (/24 > /10 > /1 > /0) 逐跳看清各自走向与 Clash 误劫持冲突',
    mode: 'clash',
    defaultIntervention: {
      sourceApp: 'antigravity',
      srcIp: '100.64.88.10',
      dstIp: '100.64.88.20',
      ttl: 64,
      protocol: 'UDP',
      srcPort: 41641,
      dstPort: 41641,
      tcpFlags: { syn: false, ack: false, psh: false, fin: false, rst: false },
      domain: 'us-gpu-box.tail-net.ts.net',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
  tailscale_mesh_p2p: {
    id: 'tailscale_mesh_p2p',
    name: 'Tailscale 组网 (tailscale0 · WireGuard UDP 41641 · STUN P2P / DERP 中继)',
    shortName: 'Tailscale 组网',
    subtitle:
      '虚拟网卡 tailscale0 (100.64.88.10 → 100.64.88.20) 优先于 Clash /1，WireGuard 加密封装 UDP 41641，支持切换 STUN 打洞直连 vs DERP 443 中继',
    mode: 'dual-nic',
    defaultIntervention: {
      sourceApp: 'antigravity',
      srcIp: '100.64.88.10',
      dstIp: '100.64.88.20',
      ttl: 64,
      protocol: 'UDP',
      srcPort: 41641,
      dstPort: 41641,
      tcpFlags: { syn: false, ack: false, psh: false, fin: false, rst: false },
      domain: 'us-gpu-box.tail-net.ts.net',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
  ngrok_reverse_tunnel: {
    id: 'ngrok_reverse_tunnel',
    name: 'ngrok 反向隧道 (本机 localhost:3000 暴露公网 HTTPS 域名)',
    shortName: 'ngrok 反向隧道',
    subtitle:
      '本机 ngrok 进程主动发起 TLS 443 长连接穿透双层 NAT 至美西边缘 → 外部请求 demo-app.ngrok-free.app 沿隧道反向 DNAT 回流至 localhost:3000',
    mode: 'dual-nic',
    defaultIntervention: {
      sourceApp: 'chrome',
      srcIp: '192.168.1.105',
      dstIp: '45.77.120.88',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 58320,
      dstPort: 443,
      tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      domain: 'demo-app.ngrok-free.app',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
  ipv6_direct_global: {
    id: 'ipv6_direct_global',
    name: 'IPv6 全球单播端到端直连 (0x86DD · 40B 定长首部 · 零 NAT)',
    shortName: 'IPv6 全球直连',
    subtitle:
      '电脑分得全球公网 IPv6 (240b:10:8a40:100::105) → 家庭主路由零 NAT 纯转发 (Hop Limit-1 无 L3 校验和) → 跨洋直达 Google IPv6',
    mode: 'dual-nic',
    defaultIntervention: {
      sourceApp: 'chrome',
      srcIp: '240b:10:8a40:100::105',
      dstIp: '2404:6800:4005:81a::200e',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 56210,
      dstPort: 443,
      tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      domain: 'ipv6.google.com',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
  nat_cgnat_pat: {
    id: 'nat_cgnat_pat',
    name: '双层 NAT / 运营商 CGNAT (NAT444 + PAT 端口映射表)',
    shortName: '双层 NAT/CGNAT',
    subtitle:
      '内网 192.168.1.105:54218 → 主路由一层 PAT (100.64.12.88:38412) → 运营商二层 CGNAT (126.158.42.19:61042) → 公网服务',
    mode: 'dual-nic',
    defaultIntervention: {
      sourceApp: 'chrome',
      srcIp: '192.168.1.105',
      dstIp: '142.250.190.46',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 54218,
      dstPort: 443,
      tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      domain: 'api.github.com',
      hasEthernetOverride: 'auto',
      corruptChecksum: false,
      socketBoundToPhysNic: false,
    },
  },
  nat_traversal_frp: {
    id: 'nat_traversal_frp',
    name: '内网穿透 (FRP 反向隧道穿透双层 NAT + CGNAT 访问家里 NAS)',
    shortName: '内网穿透 FRP',
    subtitle:
      '内网 NAS 主动出站连公网 frps (45.77.120.88:7000) 在两级 NAT 留下 Conntrack 映射 → 公网请求沿已建隧道反向 DNAT 穿透入户',
    mode: 'dual-nic',
    defaultIntervention: {
      sourceApp: 'chrome',
      srcIp: '192.168.50.10',
      dstIp: '45.77.120.88',
      ttl: 64,
      protocol: 'TCP',
      srcPort: 51800,
      dstPort: 7000,
      tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
      domain: 'frp.home-nas.dev',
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
 * Returns the device-local vertical Y height (in unscaled chassis units) of a specific protocol
 * layer inside a device, used by 3D device rigs when expanding internal OSI decks & PC motherboard.
 */
export function getDeviceLayerLocalY(
  deviceId: Device3DId,
  layer: Layer3DId,
  deviceExpandAmount: number,
  deviceMap?: Record<string, Device3DSpec>
): number {
  const dev = deviceMap?.[deviceId] ?? DEVICES_3D[deviceId as BuiltinDevice3DId];
  if (!dev) return 0.5;
  const idx = dev.supportedLayers.findIndex((l) => l.layer === layer);
  const safeIdx = idx >= 0 ? idx : dev.supportedLayers.length - 1;
  const count = dev.supportedLayers.length;

  const closedStep = Math.max(0.28, (dev.closedHeight - 0.32) / Math.max(count, 1));
  const expandedStep = 1.08;
  const step = closedStep + (expandedStep - closedStep) * deviceExpandAmount;
  return 0.28 + safeIdx * step;
}

/**
 * Returns the exact 3D world position on the Earth Globe surface of a specific protocol
 * layer inside a device, accounting for whether that specific device is currently expanded!
 */
export function getDeviceLayerWorldPos(
  deviceId: Device3DId,
  layer: Layer3DId,
  deviceExpandAmount: number,
  deviceMap?: Record<string, Device3DSpec>
): [number, number, number] {
  const dev = deviceMap?.[deviceId] ?? DEVICES_3D[deviceId as BuiltinDevice3DId];
  if (!dev) return [0, 0.5, 0];
  const baseY = getDeviceLayerLocalY(deviceId, layer, deviceExpandAmount, deviceMap);
  const geo = getDeviceGeoCoord(deviceId, dev);
  return deviceLocalToGlobeWorld(geo.lat, geo.lon, 0, baseY, 0);
}

export function getDevicePortWorldPos(
  deviceId: Device3DId,
  deviceMap?: Record<string, Device3DSpec>
): [number, number, number] {
  const dev = deviceMap?.[deviceId] ?? DEVICES_3D[deviceId as BuiltinDevice3DId];
  if (!dev) return [0, 0.42, 0];
  const geo = getDeviceGeoCoord(deviceId, dev);
  return deviceLocalToGlobeWorld(geo.lat, geo.lon, 0, 0.42, 0);
}

/**
 * Returns the exact 3D globe world position for a stage — snapping directly onto the specific
 * running software module (Antigravity / Chrome / Clash / Clash TUN) when any PC host is expanded,
 * or sitting cleanly right above the closed chassis roof when collapsed!
 */
export function getStageWorldPos(
  stage: Pick<LifecycleStage3D, 'deviceId' | 'activeLayer' | 'activeSoftware'>,
  deviceExpandAmount: number,
  deviceMap?: Record<string, Device3DSpec>
): [number, number, number] {
  const dev = deviceMap?.[stage.deviceId] ?? DEVICES_3D[stage.deviceId as BuiltinDevice3DId];
  if (!dev) return [0, 0.5, 0];
  const geo = getDeviceGeoCoord(stage.deviceId, dev);

  const idx = dev.supportedLayers.findIndex((l) => l.layer === stage.activeLayer);
  const safeIdx = idx >= 0 ? idx : dev.supportedLayers.length - 1;
  const count = dev.supportedLayers.length;
  const closedStep = Math.max(0.28, (dev.closedHeight - 0.32) / Math.max(count, 1));
  const expandedStep = 1.08;
  const step = closedStep + (expandedStep - closedStep) * deviceExpandAmount;

  let localX = 0;
  let localY = deviceExpandAmount < 0.15 ? dev.closedHeight + 0.62 : 0.28 + safeIdx * step;
  let localZ = 0;

  if (dev.category === 'host' && stage.activeSoftware && deviceExpandAmount > 0.15) {
    const mod = PC_SOFTWARE_MODULES[stage.activeSoftware];
    if (mod && mod.layer === stage.activeLayer) {
      localX = mod.localX * deviceExpandAmount;
      localY += 0.22 * deviceExpandAmount;
      localZ = mod.localZ * deviceExpandAmount;
    }
  }
  return deviceLocalToGlobeWorld(geo.lat, geo.lon, localX, localY, localZ);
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

function hasDirectCable(cables: CustomTopologyState['cables'], a: string, b: string): boolean {
  return cables.some((c) => (c.from === a && c.to === b) || (c.from === b && c.to === a));
}

function resolveWiredRoute(
  cables: CustomTopologyState['cables'],
  startId: string,
  targetId: string,
  allDevices: Record<string, Device3DSpec>,
  excludeIds: Set<string>,
  preferWifiAp: boolean
): string[] | null {
  if (
    preferWifiAp &&
    startId === 'pc-host' &&
    !excludeIds.has('wifi-ap') &&
    hasDirectCable(cables, 'pc-host', 'wifi-ap')
  ) {
    const subExcl = new Set(excludeIds);
    subExcl.add('pc-host');
    const fromAp = findWiredDevicePath(cables, 'wifi-ap', targetId, allDevices, subExcl);
    if (fromAp) return ['pc-host', ...fromAp];
  }
  return findWiredDevicePath(cables, startId, targetId, allDevices, excludeIds);
}

/**
 * Builds the complete birth-to-destination 3D lifecycle across the real-world multi-hop
 * Tokyo FTTH Home LAN (PC -> Wi-Fi 6 AP -> Core Switch -> OpenWrt Router -> NTT ONT),
 * Trans-Pacific Backbone (Tokyo NTT BNG -> Chiba FASTER Submarine Cable -> LA Equinix IXP),
 * US-West Proxy VPS (45.77.120.88), CDN / Anycast Edge PoP (HIT / MISS), Origin Server (Gemini),
 * Upstream DNS, Home NAS, AND any user-added custom PCs / Switches / Routers & custom wiring!
 */
export function build3DPacketLifecycle(
  scenarioId: Scenario3DId,
  intervention: PacketIntervention,
  dualConfig: DualNicConfig,
  clashConfig: ClashConfig,
  sandbox?: LifecycleSandboxContext
): Lifecycle3DPlan {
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

  // ============================================================================
  // SPECIALIZED SCENARIO A: IPv6 GLOBAL UNICAST END-TO-END (0x86DD · 40B · NO NAT)
  // ============================================================================
  if (scenarioId === 'ipv6_direct_global' || validDstV6) {
    const srcV6 = isValidIpv6(intervention.srcIp) ? intervention.srcIp : '240b:10:8a40:100::105';
    const dstV6 = isValidIpv6(intervention.dstIp) ? intervention.dstIp : '2404:6800:4005:81a::200e';
    const domain = intervention.domain || 'ipv6.google.com';
    let hopLimit = intervention.ttl;

    const mkV6 = (overrides: Partial<PacketDraft>) =>
      encodePacketFrame(
        makeDraft(intervention, {
          ipVersion: 6,
          srcIp: srcV6,
          dstIp: dstV6,
          ttl: hopLimit,
          domain,
          l7Type: 'TLS_CLIENT_HELLO',
          ...overrides,
        })
      );

    pushStage({
      id: 'ipv6-pc-l7',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: intervention.sourceApp,
      phaseLabel: `${sourceLabel} · L7 发起 IPv6 请求 (AAAA 记录)`,
      title: `浏览器查询 AAAA 记录并向全球 IPv6 (${dstV6}) 发起 HTTPS 请求`,
      detail: `在双栈网络中，Happy Eyeballs (RFC 8305) 优先使用 DNS AAAA 记录返回的 128 位 IPv6 地址 ${dstV6}，无需经过任何 IPv4 NAT 转换。`,
      whereNow: `${sourceLabel} · L7 应用层 → Chrome 浏览器`,
      operator: 'Chrome 浏览器 (DNS AAAA + TLS 1.3 SNI)',
      nextDestination: `向下递交 L4 TCP 传输层 (:${intervention.srcPort} → :${intervention.dstPort})`,
      encapsulationAction: '生成 [ L7 TLS · 目标 AAAA ]',
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: mkV6({ hasEthernet: false }),
      tone: 'emerald',
    });

    pushStage({
      id: 'ipv6-pc-l4',
      deviceId: sourceDeviceId,
      activeLayer: 'L4',
      phaseLabel: `${sourceLabel} · L4 TCP 传输层封装`,
      title: `封装 TCP 头部 (:${intervention.srcPort} → :${intervention.dstPort}) · 绑定 IPv6 伪首部校验`,
      detail: `在 IPv6 中 L3 取消了首部校验和，因此传输层 (TCP/UDP) 强制使用 128 位源/目的 IPv6 伪首部计算 L4 校验和，确保端到端完整性。`,
      whereNow: `${sourceLabel} · L4 传输层 (TCP 协议栈)`,
      operator: 'OS 内核 TCP/IPv6 Socket 栈',
      nextDestination: `向下递交 L3 IPv6 网络层（封装 40 字节定长首部）`,
      encapsulationAction: '封装 [ L4 TCP | L7 ]',
      shells: { l7: true, l4: true, l3: false, l2: false },
      frame: mkV6({ hasEthernet: false }),
      tone: 'violet',
    });

    if (hopLimit <= 0) {
      pushStage({
        id: 'ipv6-pc-drop',
        deviceId: sourceDeviceId,
        activeLayer: 'L3',
        phaseLabel: `${sourceLabel} · L3 IPv6 Hop Limit = 0 丢包`,
        title: 'IPv6 Hop Limit = 0 · 协议栈拒绝转发 [ ICMPv6 Time Exceeded ]',
        detail: '跳数限制 (Hop Limit) 为 0，数据包原地丢弃并触发 ICMPv6 Type 3 超时错误。',
        whereNow: `${sourceLabel} · L3 IPv6 协议栈`,
        operator: 'OS 内核 IPv6 路由引擎',
        nextDestination: '已原地丢弃 [ DROP ]',
        encapsulationAction: 'Hop Limit=0 · 丢包 [ DROP ]',
        shells: { l7: true, l4: true, l3: true, l2: false },
        frame: mkV6({ hasEthernet: false }),
        tone: 'rose',
        dropped: true,
        dropReason: 'IPv6 Hop Limit = 0，触发 ICMPv6 Type 3 丢包。',
      });
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    pushStage({
      id: 'ipv6-pc-l3',
      deviceId: sourceDeviceId,
      activeLayer: 'L3',
      activeSoftware: 'os-kernel',
      phaseLabel: `${sourceLabel} · L3 IPv6 定长 40B 首部 (2000::/3 全球公网地址)`,
      title: `封装 40 字节 IPv6 首部 (${srcV6} → ${dstV6}) · 无 L3 校验和`,
      detail: `家庭电脑已通过 SLAAC / DHCPv6-PD 直接获得运营商下发的 /64 全球单播公网 IPv6 (${srcV6})！IPv6 首部固定 40 字节（含 16B 源地址 + 16B 目的地址），彻底取消了 IPv4 的 L3 校验和与分片字段。`,
      whereNow: `${sourceLabel} · L3 网络层 → OS IPv6 路由表 (::/0)`,
      operator: 'OS 内核 IPv6 协议栈 (RFC 8200 · 128-bit LPM)',
      nextDestination: '经 ICMPv6 NDP 邻居发现解析网关 MAC，向下递交 L2 物理网卡',
      encapsulationAction: '封装 40B [ L3 IPv6 | L4 | L7 ]',
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: mkV6({ hasEthernet: false }),
      tone: 'sky',
    });

    pushStage({
      id: 'ipv6-pc-l2',
      deviceId: sourceDeviceId,
      activeLayer: 'L2',
      phaseLabel: `${sourceLabel} · L2 物理网卡封装 EtherType 0x86DD`,
      title: '套上以太网帧头 (EtherType = 0x86DD 标识 IPv6) 发出',
      detail: `IPv6 废除了 ARP 广播，改为使用 ICMPv6 组播 NDP (Neighbor Discovery) 查得主路由器 MAC (c0:56:27:aa:bb:01)，并把以太网帧类型字段写为 0x86DD（IPv4 是 0x0800）。`,
      whereNow: `${sourceLabel} · L2 物理网卡 (Wi-Fi 6E)`,
      operator: 'Wi-Fi 6E 网卡驱动 + ICMPv6 NDP 缓存表',
      nextDestination: '经家庭局域网链路发往客厅 Wi-Fi 6 AP / 弱电箱交换机',
      encapsulationAction: '贴 L2 帧头 [ EtherType=0x86DD ]',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkV6({ hasEthernet: true }),
      tone: 'teal',
    });

    const v6Path = resolveWiredRoute(
      topology.cables,
      sourceDeviceId,
      'public-server',
      allDevices,
      new Set(['proxy-server', 'dns-server', 'lan-nas']),
      true
    );

    if (!v6Path) {
      pushStage({
        id: 'ipv6-link-drop',
        deviceId: sourceDeviceId,
        activeLayer: 'L1',
        phaseLabel: `${sourceLabel} · L1 物理链路中断`,
        title: '物理链路已断开 · 无法送达 IPv6 公网目标 [ DROP ]',
        detail: '当前自定义接线拓扑中无通路到达公网服务器，请检查网线/光纤连接。',
        whereNow: `${sourceLabel} · L1 物理接口`,
        operator: '物理网卡链路检测芯片',
        nextDestination: '链路中断 [ DROP ]',
        encapsulationAction: 'NO CARRIER · 丢包',
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: mkV6({ hasEthernet: true }),
        tone: 'rose',
        dropped: true,
        dropReason: '物理链路断开，无法抵达 IPv6 公网服务器。',
      });
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    const transitIds = v6Path.slice(1, -1);
    for (let i = 0; i < transitIds.length; i++) {
      const hopId = transitIds[i];
      const dev = allDevices[hopId];
      if (!dev) continue;
      const nextDev = allDevices[transitIds[i + 1] ?? 'public-server'];
      if (dev.maxLayer === 'L2') {
        pushStage({
          id: `ipv6-hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L2',
          phaseLabel: `${dev.shortLabel} · 纯二层转发 (0x86DD 透传)`,
          title: `${dev.shortLabel}仅按 MAC 转发 · Hop Limit 保持 ${hopLimit}`,
          detail: `纯二层设备不解析 IPv6 首部，直接透传 0x86DD 帧，128 位 IPv6 地址与 Hop Limit (${hopLimit}) 丝毫未变。`,
          whereNow: `${dev.shortLabel} · L2 数据链路层`,
          operator: `${dev.shortLabel} L2 转发引擎`,
          nextDestination: `送往「${nextDev?.shortLabel ?? '下一跳'}」`,
          encapsulationAction: `L2 透传 0x86DD · Hop=${hopLimit}`,
          shells: { l7: true, l4: true, l3: true, l2: true },
          frame: mkV6({ hasEthernet: true }),
          tone: 'teal',
        });
      } else {
        const prevHop = hopLimit;
        hopLimit = Math.max(0, hopLimit - 1);
        const f = mkV6({ hasEthernet: true });
        if (hopLimit === 0) {
          pushStage({
            id: `ipv6-drop-${hopId}-${i}`,
            deviceId: hopId,
            activeLayer: 'L3',
            phaseLabel: `${dev.shortLabel} · IPv6 Hop Limit 归零丢包`,
            title: `${dev.shortLabel}将 Hop Limit 减至 0 · 回发 ICMPv6 Time Exceeded`,
            detail: 'IPv6 跳数限制耗尽，路由器立即丢包并回发 ICMPv6 Type 3 (Time Exceeded)。',
            whereNow: `${dev.shortLabel} · L3 IPv6 路由引擎`,
            operator: `${dev.shortLabel} L3 芯片`,
            nextDestination: '已丢弃 [ DROP ]',
            encapsulationAction: 'Hop Limit 1→0 · 丢包',
            shells: { l7: true, l4: true, l3: true, l2: true },
            frame: f,
            tone: 'rose',
            dropped: true,
            dropReason: `${dev.shortLabel} 将 IPv6 Hop Limit 减至 0。`,
          });
          return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
        }
        const isHomeRouter = hopId === 'home-router';
        pushStage({
          id: `ipv6-hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: isHomeRouter
            ? '家庭主路由 · 纯 IPv6 路由 (零 NAT！无需改源 IP)'
            : `${dev.shortLabel} · IPv6 128位路由转发`,
          title: isHomeRouter
            ? `家庭主路由零 NAT 放行！源 IPv6 保持 ${srcV6} · Hop ${prevHop}→${hopLimit}`
            : `${dev.shortLabel}查 128 位 IPv6 路由表 · Hop Limit ${prevHop}→${hopLimit} (免重算校验和)`,
          detail: isHomeRouter
            ? `核心差异对比 IPv4：因为电脑已拥有全球唯一公网 IPv6 (${srcV6})，主路由器完全不做 SNAT/PAT 地址转换！仅替换 L2 MAC、将 Hop Limit 减 1 (${prevHop}→${hopLimit})，且因 IPv6 无 L3 校验和，无需重算 RFC 1071！`
            : `${dev.shortLabel}执行 128 位前缀匹配转发，仅将 Hop Limit 从 ${prevHop} 减为 ${hopLimit}（不改源/目的 IPv6，也无需计算 L3 首部校验和，极大提升骨干网线速性能）。`,
          whereNow: `${dev.shortLabel} · L3 IPv6 网络层`,
          operator: isHomeRouter
            ? 'OpenWrt IPv6 纯路由 + 防火墙状态检测 (零 NAT)'
            : `${dev.shortLabel} IPv6 骨干路由器`,
          nextDestination: `重贴下一跳 MAC 发往「${nextDev?.shortLabel ?? '公网服务器'}」`,
          encapsulationAction: isHomeRouter
            ? `零 NAT 保留源 IPv6 · Hop ${prevHop}→${hopLimit}`
            : `IPv6 LPM · Hop ${prevHop}→${hopLimit} (无 L3 校验)`,
          shells: { l7: true, l4: true, l3: true, l2: true },
          frame: f,
          tone: isHomeRouter ? 'emerald' : 'sky',
        });
      }
    }

    pushStage({
      id: 'ipv6-dest-arrive',
      deviceId: 'public-server',
      activeLayer: 'L7',
      phaseLabel: 'Google IPv6 服务器 · 端到端直达拆封完成',
      title: `服务器直见你家里电脑的真实公网 IPv6 (${srcV6})！`,
      detail: `全程零 NAT 改写！目标服务器看到的源地址正是东京书房电脑本机的 128 位公网 IPv6 (${srcV6})，端口 ${intervention.srcPort} 也原样保留。如果家庭路由器防火墙放行指定端口，公网设备同样可以直接访问家里 NAS，无需任何内网穿透！`,
      whereNow: 'Gemini / Google IPv6 服务器 · L7 应用层',
      operator: 'Google GFE IPv6 服务集群 (端到端直连)',
      nextDestination: `沿原 IPv6 路由直接回包至 ${srcV6}:${intervention.srcPort}`,
      encapsulationAction: 'IPv6 端到端拆封 · 源地址零改写',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkV6({ hasEthernet: true }),
      tone: 'emerald',
    });

    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  // ============================================================================
  // SPECIALIZED SCENARIO B: DOUBLE NAT / ISP CGNAT (NAT444 + PAT TABLE)
  // ============================================================================
  if (scenarioId === 'nat_cgnat_pat') {
    const lanIp = isValidIpv4(intervention.srcIp) ? intervention.srcIp : '192.168.1.105';
    const lanPort = intervention.srcPort;
    const cgnatWanIp = '100.64.12.88'; // RFC 6598 Shared Carrier-Grade NAT Private Space
    const cgnatWanPort = 38412;
    const ispPublicIp = '126.158.42.19'; // Shared ISP Public IPv4
    const ispPublicPort = 61042;
    const dstIp = isValidIpv4(intervention.dstIp) ? intervention.dstIp : '142.250.190.46';
    let ttl = intervention.ttl;
    let curSrcIp = lanIp;
    let curSrcPort = lanPort;

    const mkNat = (overrides: Partial<PacketDraft>) =>
      encodePacketFrame(
        makeDraft(intervention, {
          ipVersion: 4,
          srcIp: curSrcIp,
          dstIp,
          srcPort: curSrcPort,
          ttl,
          l7Type: 'TLS_CLIENT_HELLO',
          ...overrides,
        })
      );

    pushStage({
      id: 'cgnat-pc-l7',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: intervention.sourceApp,
      phaseLabel: `${sourceLabel} · L7 发起公网 HTTPS 请求`,
      title: `内网电脑 (${lanIp}:${lanPort}) 发起访问 ${intervention.domain}`,
      detail: `家庭内网设备只有 RFC 1918 私有地址 ${lanIp}，公网路由器根本不认私有地址，必须依赖沿途 NAT/PAT 改写源 IP 与源端口。`,
      whereNow: `${sourceLabel} · L7 应用层 → Chrome`,
      operator: 'Chrome 浏览器 (HTTPS/TLS)',
      nextDestination: `递交本机 L4 TCP (源端口 :${lanPort} → :${intervention.dstPort})`,
      encapsulationAction: `内网发包 [ ${lanIp}:${lanPort} ]`,
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: mkNat({ hasEthernet: false }),
      tone: 'emerald',
    });

    pushStage({
      id: 'cgnat-pc-l3',
      deviceId: sourceDeviceId,
      activeLayer: 'L3',
      activeSoftware: 'os-kernel',
      phaseLabel: `${sourceLabel} · L4+L3 封装私有源地址 ${lanIp}:${lanPort}`,
      title: `封装 IPv4 + TCP (${lanIp}:${lanPort} → ${dstIp}:${intervention.dstPort})`,
      detail: `此时数据包携带私有内网源地址 ${lanIp}:${lanPort}；若不经 NAT 直接送上互联网，目标服务器无法回包。`,
      whereNow: `${sourceLabel} · L3 网络层 → 准备发往家庭主路由`,
      operator: 'OS 内核 TCP/IPv4 协议栈',
      nextDestination: '经 Wi-Fi 6 AP 与弱电箱交换机送往家庭主路由器',
      encapsulationAction: `私有五元组 ${lanIp}:${lanPort}`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkNat({ hasEthernet: true }),
      tone: 'sky',
    });

    const natPath = resolveWiredRoute(
      topology.cables,
      sourceDeviceId,
      'public-server',
      allDevices,
      new Set(['proxy-server', 'dns-server', 'lan-nas']),
      true
    );

    if (!natPath) {
      pushStage({
        id: 'cgnat-drop',
        deviceId: sourceDeviceId,
        activeLayer: 'L1',
        phaseLabel: `${sourceLabel} · 物理链路中断`,
        title: '物理网线/光纤断开 · 无法到达 NAT 网关 [ DROP ]',
        detail: '当前接线拓扑无法连通公网服务器，请检查接线。',
        whereNow: `${sourceLabel} · L1 物理接口`,
        operator: '网卡链路检测芯片',
        nextDestination: '已丢弃 [ DROP ]',
        encapsulationAction: 'NO CARRIER · DROP',
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: mkNat({ hasEthernet: true }),
        tone: 'rose',
        dropped: true,
        dropReason: '物理链路已断开。',
      });
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    const transitIds = natPath.slice(1, -1);
    for (let i = 0; i < transitIds.length; i++) {
      const hopId = transitIds[i];
      const dev = allDevices[hopId];
      if (!dev) continue;
      const nextDev = allDevices[transitIds[i + 1] ?? 'public-server'];

      if (dev.maxLayer === 'L2') {
        pushStage({
          id: `cgnat-hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L2',
          phaseLabel: `${dev.shortLabel} · 纯二层桥接`,
          title: `${dev.shortLabel}纯二层转发 · 源地址保持 ${curSrcIp}:${curSrcPort}`,
          detail: `纯二层设备不做 NAT，也不减 TTL (${ttl})。`,
          whereNow: `${dev.shortLabel} · L2 数据链路层`,
          operator: `${dev.shortLabel} L2 转发引擎`,
          nextDestination: `送往「${nextDev?.shortLabel ?? '下一跳'}」`,
          encapsulationAction: `L2 透传 · TTL=${ttl}`,
          shells: { l7: true, l4: true, l3: true, l2: true },
          frame: mkNat({ hasEthernet: true }),
          tone: 'teal',
        });
      } else if (hopId === 'home-router') {
        const prevTtl = ttl;
        ttl = Math.max(0, ttl - 1);
        const beforeTuple = `${curSrcIp}:${curSrcPort}`;
        curSrcIp = cgnatWanIp;
        curSrcPort = cgnatWanPort;
        const f = mkNat({ hasEthernet: true });
        pushStage({
          id: `cgnat-hop-home-router-${i}`,
          deviceId: 'home-router',
          activeLayer: 'L3',
          phaseLabel: '家庭主路由 · 第一层 NAT / PAT (SNAT + 端口映射表 #1)',
          title: `第一层家庭 PAT：${beforeTuple} → ${cgnatWanIp}:${cgnatWanPort} (100.64 运营商内网!)`,
          detail: `关键真相：家用宽带大多没有独立公网 IPv4，路由器 WAN 口分到的是 RFC 6598 运营商级私有地址 ${cgnatWanIp}！主路由在 Conntrack 状态表登记 [${beforeTuple} ↔ ${cgnatWanIp}:${cgnatWanPort}]，改写源 IP 与 TCP 源端口、TTL ${prevTtl}→${ttl} 并重算 RFC 1071 校验和 (${f.ipv4ChecksumHex})！`,
          whereNow: '家庭主路由 (OpenWrt) · L3 NAT/PAT 引擎',
          operator: 'Conntrack 状态表 + PAT 端口地址转换 (NAT #1)',
          nextDestination: `发往「${nextDev?.shortLabel ?? 'NTT 光猫'}」准备进入运营商第二层 CGNAT`,
          encapsulationAction: `一层 PAT → ${cgnatWanIp}:${cgnatWanPort} · TTL ${prevTtl}→${ttl}`,
          shells: { l7: true, l4: true, l3: true, l2: true },
          frame: f,
          tone: 'amber',
        });
      } else if (hopId === 'isp-gateway') {
        const prevTtl = ttl;
        ttl = Math.max(0, ttl - 1);
        const beforeTuple = `${curSrcIp}:${curSrcPort}`;
        curSrcIp = ispPublicIp;
        curSrcPort = ispPublicPort;
        const f = mkNat({ hasEthernet: true });
        pushStage({
          id: `cgnat-hop-isp-cgnat-${i}`,
          deviceId: 'isp-gateway',
          activeLayer: 'L3',
          phaseLabel: 'NTT 汇聚网关 · 第二层运营商 CGNAT (NAT444)',
          title: `第二层 CGNAT：${beforeTuple} → 共享公网 ${ispPublicIp}:${ispPublicPort}！`,
          detail: `由于全球 IPv4 早已耗尽，运营商 BNG 把几百户 100.64.x.x 家庭用户复用到同一个共享公网 IP ${ispPublicIp} 上（按端口块分配，映射为 :${ispPublicPort}），写下第二张 CGNAT 状态表并重算校验和 (${f.ipv4ChecksumHex})。这也是为什么公网用户无法直接访问你家 NAS（未经出站登记的入站包在 CGNAT 就会被直接丢弃，且若为 Symmetric 对称 NAT 连 P2P 打洞都会失败）！`,
          whereNow: '东京 NTT 汇聚网关 (BNG) · L3 CGNAT 模块',
          operator: '运营商级 CGNAT (NAT444 · 端口块复用)',
          nextDestination: `带着真正公网五元组 ${ispPublicIp}:${ispPublicPort} 送往「${nextDev?.shortLabel ?? '千叶海缆'}」`,
          encapsulationAction: `二层 CGNAT → ${ispPublicIp}:${ispPublicPort} · TTL ${prevTtl}→${ttl}`,
          shells: { l7: true, l4: true, l3: true, l2: true },
          frame: f,
          tone: 'rose',
        });
      } else {
        const prevTtl = ttl;
        ttl = Math.max(0, ttl - 1);
        const f = mkNat({ hasEthernet: true });
        pushStage({
          id: `cgnat-hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: `${dev.shortLabel} · 公网骨干转发`,
          title: `${dev.shortLabel}转发公网包 (${curSrcIp}:${curSrcPort} → ${dstIp}) · TTL ${prevTtl}→${ttl}`,
          detail: `此时数据包已携带运营商共享公网 IP ${curSrcIp}:${curSrcPort}，骨干路由器按公网 BGP 路由表高速转发。`,
          whereNow: `${dev.shortLabel} · L3 网络层`,
          operator: `${dev.shortLabel} BGP 路由器`,
          nextDestination: `送往「${nextDev?.shortLabel ?? '目标服务器'}」`,
          encapsulationAction: `公网路由 · TTL ${prevTtl}→${ttl}`,
          shells: { l7: true, l4: true, l3: true, l2: true },
          frame: f,
          tone: 'sky',
        });
      }
    }

    pushStage({
      id: 'cgnat-dest',
      deviceId: 'public-server',
      activeLayer: 'L7',
      phaseLabel: '公网服务器 · 仅见运营商共享公网 IP:端口',
      title: `服务器看到的来源是 ${ispPublicIp}:${ispPublicPort}（完全看不到 192.168.1.105）`,
      detail: `回程数据包只需发回 ${ispPublicIp}:${ispPublicPort}：运营商 CGNAT 查映射表 #2 还原为 ${cgnatWanIp}:${cgnatWanPort}，家庭主路由再查映射表 #1 还原为 ${lanIp}:${lanPort}。若外部想主动访问你家内网，就必须使用「内网穿透 (FRP/Cloudflare Tunnel/STUN 打洞)」或「IPv6 直连」！`,
      whereNow: '公网目标服务器 · L7 应用层',
      operator: '目标服务器 TLS/HTTP 引擎',
      nextDestination: `回包沿两级 NAT 反向映射还原至家庭电脑 ${lanIp}:${lanPort}`,
      encapsulationAction: `双层 NAT 抵达 · 源=${ispPublicIp}:${ispPublicPort}`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkNat({ hasEthernet: true }),
      tone: 'emerald',
    });

    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  // ============================================================================
  // SPECIALIZED SCENARIO C: NAT TRAVERSAL (FRP REVERSE TUNNEL THROUGH DOUBLE NAT)
  // ============================================================================
  if (scenarioId === 'nat_traversal_frp') {
    const nasIp = '192.168.50.10';
    const nasTunnelPort = 51800;
    const routerWanIp = '100.64.12.88';
    const routerWanPort = 41200;
    const ispPubIp = '126.158.42.19';
    const ispPubPort = 59210;
    const frpsIp = '45.77.120.88';
    const frpsPort = 7000;

    const mkFrp = (srcIp: string, dstIp: string, srcPort: number, dstPort: number, ttlVal: number, hasEth = true) =>
      encodePacketFrame(
        makeDraft(intervention, {
          ipVersion: 4,
          hasEthernet: hasEth,
          srcIp,
          dstIp,
          srcPort,
          dstPort,
          ttl: ttlVal,
          domain: 'frp.home-nas.dev',
          l7Type: 'PROXY_ENCRYPTED',
        })
      );

    // PHASE 1: Inside Home NAS (frpc) proactively initiates outbound TCP tunnel to Public VPS (frps)
    pushStage({
      id: 'frp-out-nas',
      deviceId: 'lan-nas',
      activeLayer: 'L7',
      phaseLabel: '阶段 1/2 内网主动建隧道 · 家庭 NAS 启动 frpc',
      title: `家里 NAS (${nasIp}:${nasTunnelPort}) 主动外连公网 frps (${frpsIp}:${frpsPort})`,
      detail: `内网穿透核心思想：因为家庭路由 + 运营商 CGNAT 会拦截一切外部主动入站连接，所以必须由家里 NAS 上的 frpc / Cloudflare cloudflared 主动发起一条「出站 TCP 长连接」去连公网中转 VPS (${frpsIp}:${frpsPort})！`,
      whereNow: '家庭 NAS (192.168.50.10) · L7 frpc 客户端',
      operator: 'frpc / Tunnel 客户端 (主动出站打通双层 NAT)',
      nextDestination: '经弱电箱交换机发往家庭主路由器（触发第一层 NAT 登记）',
      encapsulationAction: 'frpc 主动出站建隧道 [ :51800→:7000 ]',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(nasIp, frpsIp, nasTunnelPort, frpsPort, 64),
      tone: 'emerald',
    });

    pushStage({
      id: 'frp-out-switch',
      deviceId: 'lan-switch',
      activeLayer: 'L2',
      phaseLabel: '阶段 1/2 出站 · 弱电箱交换机二层转发',
      title: '交换机将 NAS 出站隧道帧送往家庭主路由 (TTL=64)',
      detail: '纯二层交换机按 MAC 表把 NAS 发出的 frpc 握手帧转发给家庭主路由器 LAN 口。',
      whereNow: '弱电箱交换机 · L2 数据链路层',
      operator: '千兆交换机 L2 CAM 表',
      nextDestination: '送往家庭主路由器（即将写入 NAT 状态表）',
      encapsulationAction: 'L2 转发 · 出站建连',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(nasIp, frpsIp, nasTunnelPort, frpsPort, 64),
      tone: 'teal',
    });

    pushStage({
      id: 'frp-out-router',
      deviceId: 'home-router',
      activeLayer: 'L3',
      phaseLabel: '阶段 1/2 出站 · 家庭路由登记 NAT 映射 #1',
      title: `家庭路由放行出站并记住隧道：[${nasIp}:${nasTunnelPort} ↔ ${routerWanIp}:${routerWanPort}]`,
      detail: `家庭主路由 NAT 放行所有内部主动发起的出站连接，并在 Conntrack 表中记下双向通道映射，之后只要有从 ${frpsIp}:7000 发回 ${routerWanIp}:${routerWanPort} 的包，防火墙就会合法放行！`,
      whereNow: '家庭主路由 · L3 NAT 状态表 #1',
      operator: 'OpenWrt Conntrack + SNAT/PAT',
      nextDestination: '经光猫送往 NTT 运营商 CGNAT 网关',
      encapsulationAction: `写映射 #1 → ${routerWanIp}:${routerWanPort} · TTL 64→63`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(routerWanIp, frpsIp, routerWanPort, frpsPort, 63),
      tone: 'amber',
    });

    pushStage({
      id: 'frp-out-isp',
      deviceId: 'isp-gateway',
      activeLayer: 'L3',
      phaseLabel: '阶段 1/2 出站 · 运营商 CGNAT 登记映射 #2',
      title: `NTT CGNAT 放行出站并记住隧道：[${routerWanIp}:${routerWanPort} ↔ ${ispPubIp}:${ispPubPort}]`,
      detail: `运营商 CGNAT 同样记下外网共享端口 ${ispPubIp}:${ispPubPort} 与你家路由的映射关系。至此，穿透两级 NAT 的双向合法通道已全部打通！`,
      whereNow: '东京 NTT 汇聚网关 (CGNAT) · L3 状态表 #2',
      operator: 'NTT 运营商 CGNAT 状态表',
      nextDestination: '经千叶海缆与洛杉矶 IXP 抵达公网中转 VPS (frps)',
      encapsulationAction: `写映射 #2 → ${ispPubIp}:${ispPubPort} · TTL 63→62`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(ispPubIp, frpsIp, ispPubPort, frpsPort, 62),
      tone: 'sky',
    });

    pushStage({
      id: 'frp-out-cable',
      deviceId: 'jp-ixp',
      activeLayer: 'L3',
      phaseLabel: '阶段 1/2 出站 · 跨太平洋海缆前往公网 VPS',
      title: `穿透隧道控制包经 FASTER 海缆飞往美国公网节点 (${frpsIp})`,
      detail: '数据包携带运营商公网 IP 126.158.42.19:59210 跨洋前往公网中转服务器 frps。',
      whereNow: '千叶海缆出口 · L3 骨干路由',
      operator: 'NTT Tier-1 海缆骨干网',
      nextDestination: '抵达美国公网中转服务器 (frps 45.77.120.88:7000)',
      encapsulationAction: '跨洋前往公网 frps · TTL 62→61',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(ispPubIp, frpsIp, ispPubPort, frpsPort, 61),
      tone: 'sky',
    });

    // PHASE 2: Public VPS (frps) receives external user's request and pushes it BACK through the established TCP tunnel!
    pushStage({
      id: 'frp-vps-bridge',
      deviceId: 'proxy-server',
      activeLayer: 'L7',
      phaseLabel: '阶段 2/2 反向穿透 · 公网 frps 接管外部请求并回推隧道',
      title: `外部用户访问公网 ${frpsIp}:8080 → frps 复用已建隧道回推至 ${ispPubIp}:${ispPubPort}！`,
      detail: `关键转折点！你在外面用手机访问公网中转站 ${frpsIp}:8080，frps 把该请求打包塞进刚才 NAS 主动建好的长连接里，以合法回包身份 (${frpsIp}:${frpsPort} → ${ispPubIp}:${ispPubPort}) 反向发回东京！（对比：若两级都是 Full-Cone NAT 也可通过 STUN 交换外网 IP:端口做 UDP P2P 打洞直连，无需中转带宽；若遇 Symmetric 对称 NAT 则必须像此处一样走 FRP/TURN/DERP 中转。）`,
      whereNow: '公网中转 VPS (45.77.120.88) · L7 frps 反向代理服务端',
      operator: 'frps 隧道多路复用引擎 (外网 :8080 → 隧道回推)',
      nextDestination: `沿回程海缆发往东京 NTT CGNAT (${ispPubIp}:${ispPubPort})`,
      encapsulationAction: 'frps 反向注入隧道 [ 45.77.120.88→126.158.42.19:59210 ]',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(frpsIp, ispPubIp, frpsPort, ispPubPort, 64),
      tone: 'violet',
    });

    pushStage({
      id: 'frp-in-ixp',
      deviceId: 'us-ixp',
      activeLayer: 'L3',
      phaseLabel: '阶段 2/2 回程穿透 · 美西 LA1 经海缆送回东京',
      title: `回程隧道包 (${frpsIp}:${frpsPort} → ${ispPubIp}:${ispPubPort}) 跨洋返回日本`,
      detail: '公网骨干路由器只需把包送回东京 NTT 运营商的公网 IP 126.158.42.19，根本不知道后面藏着两级 NAT。',
      whereNow: '洛杉矶交换中心 (LA1) · L3 骨干路由',
      operator: '美西 IXP 骨干路由器',
      nextDestination: '经跨太平洋海缆返回东京 NTT CGNAT 网关',
      encapsulationAction: '回程跨洋穿透 · TTL 64→63',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(frpsIp, ispPubIp, frpsPort, ispPubPort, 63),
      tone: 'violet',
    });

    pushStage({
      id: 'frp-in-isp-dnat',
      deviceId: 'isp-gateway',
      activeLayer: 'L3',
      phaseLabel: '阶段 2/2 反向穿透 · 命中 CGNAT 映射表 #2 执行 DNAT！',
      title: `NTT CGNAT 查表命中！目的 DNAT：${ispPubIp}:${ispPubPort} → ${routerWanIp}:${routerWanPort}`,
      detail: `因为刚才 NAS 主动出站建立了状态映射 #2，CGNAT 认为这是“合法回包”，直接放行并执行 DNAT（目的地址转换），将包送往你家路由 WAN 口 ${routerWanIp}:${routerWanPort}！`,
      whereNow: '东京 NTT 汇聚网关 · L3 CGNAT 反向 DNAT',
      operator: '运营商 CGNAT 反向状态表匹配 (DNAT #2)',
      nextDestination: `穿透第一道运营商墙，经光纤入户送往家庭主路由`,
      encapsulationAction: `CGNAT 反向 DNAT → ${routerWanIp}:${routerWanPort}`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(frpsIp, routerWanIp, frpsPort, routerWanPort, 62),
      tone: 'amber',
    });

    pushStage({
      id: 'frp-in-router-dnat',
      deviceId: 'home-router',
      activeLayer: 'L3',
      phaseLabel: '阶段 2/2 反向穿透 · 命中家庭 NAT 映射表 #1 执行 DNAT！',
      title: `家庭主路由查表命中！目的 DNAT：${routerWanIp}:${routerWanPort} → ${nasIp}:${nasTunnelPort}`,
      detail: `家庭路由器同样命中 Conntrack 状态表 #1，将目的地址改写回家庭内网 NAS (${nasIp}:${nasTunnelPort}) 并重算 IPv4 校验和，成功穿透第二道家庭防火墙！`,
      whereNow: '家庭主路由 (OpenWrt) · L3 反向 DNAT',
      operator: 'OpenWrt Conntrack 反向匹配 (DNAT #1)',
      nextDestination: '经弱电箱交换机交付给东京书房内的家庭 NAS',
      encapsulationAction: `家庭路由 DNAT → ${nasIp}:${nasTunnelPort}`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(frpsIp, nasIp, frpsPort, nasTunnelPort, 61),
      tone: 'amber',
    });

    pushStage({
      id: 'frp-in-nas-done',
      deviceId: 'lan-nas',
      activeLayer: 'L7',
      phaseLabel: '内网穿透成功 · NAS frpc 解封装交付本地服务',
      title: `穿透成功！家庭 NAS (${nasIp}) 收到外部请求并转交本机 Web/SMB 服务`,
      detail: `frpc 从长连接隧道解出外部用户的 HTTP/SMB 请求，转交本机 127.0.0.1:8080/445 处理，再把响应沿同一条隧道回传给公网用户！你无需公网 IPv4、无需改路由器端口转发，就完成了安全内网穿透。`,
      whereNow: '家庭 NAS (192.168.50.10) · L7 frpc → 本地服务',
      operator: 'frpc 解封装 + 本机 NAS 服务 (127.0.0.1:8080)',
      nextDestination: '响应沿同条反向隧道回传给公网访问者 · 双向贯通！',
      encapsulationAction: '内网穿透成功 · 交付 NAS 本地服务',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkFrp(frpsIp, nasIp, frpsPort, nasTunnelPort, 61),
      tone: 'emerald',
    });

    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  // ============================================================================
  // SPECIALIZED SCENARIOS D / E / F:
  //   - tailscale_mesh_p2p (Tailscale WireGuard tailscale0 · STUN P2P vs DERP)
  //   - ngrok_reverse_tunnel (ngrok Outbound TLS 443 + Reverse DNAT -> localhost:3000)
  //   - multi_overlay_all_on (Dual NIC + Clash TUN + Tailscale + ngrok ALL ON!)
  // ============================================================================
  const tailscaleDerpFallback = sandbox?.tailscaleDerpFallback ?? false;
  const clashBypassOverlays = sandbox?.clashBypassOverlays ?? true;
  const multiTarget: MultiOverlayTarget = sandbox?.multiOverlayTarget ?? 'tailscale';

  const runTailscaleFlow = (isAllOnContext: boolean): Lifecycle3DPlan => {
    const tsLocalIp = '100.64.88.10';
    const tsPeerIp = '100.64.88.20';
    const homeWanIp = '100.64.12.88';
    const ispPubIp = '126.158.42.19';
    const peerPubIp = '142.250.190.46';
    const derpOrProxyIp = topology.deviceConfigs['proxy-server']?.ipAddress || '45.77.120.88';
    const hijackedByClash = tunEnabled && !clashBypassOverlays;

    const mkTs = (
      srcIp: string,
      dstIp: string,
      protocol: 'TCP' | 'UDP',
      srcPort: number,
      dstPort: number,
      ttlVal: number,
      hasEth: boolean,
      l7Type: PacketDraft['l7Type'] = 'PROXY_ENCRYPTED'
    ) =>
      encodePacketFrame(
        makeDraft(intervention, {
          ipVersion: 4,
          hasEthernet: hasEth,
          srcIp,
          dstIp,
          protocol,
          srcPort,
          dstPort,
          ttl: ttlVal,
          domain: 'us-gpu-box.tail-net.ts.net',
          l7Type,
          socketBoundToPhysNic: clashBypassOverlays,
        })
      );

    pushStage({
      id: 'ts-pc-l7',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: intervention.sourceApp,
      phaseLabel: `${sourceLabel} · L7 访问 Tailscale 组网设备`,
      title: `应用访问 MagicDNS「us-gpu-box.tail-net.ts.net」→ 解析为内网组网 IP ${tsPeerIp}`,
      detail: isAllOnContext
        ? `【全开叠加栈】本机同时开启双网卡、Clash TUN (0/1)、Tailscale (100.64/10) 和 ngrok！应用通过 MagicDNS 拿到对端 Tailscale 虚拟地址 ${tsPeerIp}，即将交给 OS 路由表做最长前缀匹配 (LPM)。`
        : `Tailscale MagicDNS 为远端美西主机返回固定的虚拟组网地址 ${tsPeerIp}（属于 RFC 6598 100.64.0.0/10 网段），应用层只需像访问局域网机器一样直连它！`,
      whereNow: `${sourceLabel} · L7 应用层 → ${intervention.sourceApp === 'antigravity' ? 'Antigravity' : 'Chrome'}`,
      operator: 'Tailscale MagicDNS (100.100.100.100) + 应用进程',
      nextDestination: `交给本机 L3 OS 路由表仲裁（比对 /24、/10、/1、/0 前缀长度）`,
      encapsulationAction: `生成组网内层载荷 [ → ${tsPeerIp}:22/443 ]`,
      shells: { l7: true, l4: true, l3: false, l2: false },
      frame: mkTs(tsLocalIp, tsPeerIp, 'TCP', 54120, 443, 64, false, 'TLS_CLIENT_HELLO'),
      tone: 'emerald',
    });

    pushStage({
      id: 'ts-pc-l3-lpm',
      deviceId: sourceDeviceId,
      activeLayer: 'L3',
      activeSoftware: 'tailscale-nic',
      phaseLabel: `${sourceLabel} · L3 最长前缀仲裁 (/10 胜过 Clash /1) → tailscale0`,
      title: `OS 路由表 LPM：100.64.0.0/10 (tailscale0) 精准战胜 Clash 0.0.0.0/1！`,
      detail: `关键原理：即使同时开着 Clash TUN（注入了 0.0.0.0/1 与 128.0.0.0/1），但 ${tsPeerIp} 命中 Tailscale 写入的 100.64.0.0/10 路由，由于 /10 > /1 > /0，操作系统把内层裸包交给虚拟网卡 tailscale0，由 WireGuard 用 ChaCha20-Poly1305 端到端加密，并套上外层 ${tailscaleDerpFallback ? 'TLS/TCP 443 (DERP)' : 'UDP 41641 (STUN P2P)'}！`,
      whereNow: `${sourceLabel} · L3 网络层 → Tailscale 虚拟网卡 (tailscale0)`,
      operator: 'OS 路由表 LPM (/10 > /1) + WireGuard 加密封包',
      nextDestination: hijackedByClash
        ? '⚠️ 警告：Clash 未配置放行规则，外层 WireGuard 包即将被 Clash TUN 误劫持！'
        : tailscaleDerpFallback
          ? `外层套上 HTTPS/443 准备经 DERP 中继节点 (${derpOrProxyIp}) 转发`
          : `外层套上 UDP 41641 经 Wi-Fi 物理网卡直连对端公网打洞端口`,
      encapsulationAction: 'tailscale0 (/10 胜出) · WireGuard 外层加密',
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: mkTs(
        tsLocalIp,
        tsPeerIp,
        tailscaleDerpFallback ? 'TCP' : 'UDP',
        41641,
        tailscaleDerpFallback ? 443 : 41641,
        64,
        false
      ),
      tone: 'teal',
    });

    if (hijackedByClash) {
      pushStage({
        id: 'ts-clash-conflict',
        deviceId: sourceDeviceId,
        activeLayer: 'L7',
        activeSoftware: 'clash',
        phaseLabel: `⚠️ 叠加冲突！Clash TUN 误劫持 Tailscale 外层隧道`,
        title: `真实踩坑现场：Clash 0.0.0.0/1 吞掉了 Tailscale 外层包 → 双重加密 + P2P 打洞失效！`,
        detail: `为什么同时开 Clash 和 Tailscale 会变慢甚至连不上？虽然内层 100.64/10 进了 tailscale0，但 Tailscale 打包出的外层 UDP 41641 / 控制面流量目标是公网 IP，若未在 Clash 配置 route-exclude / IP-CIDR,100.64.0.0/10,DIRECT / fake-ip-filter: '*.ts.net'，外层包会落入 Clash TUN 0/1，被 Clash 二次加密塞进美国代理节点，导致 STUN 探测出的外网端口全乱、P2P 彻底失效、延迟翻倍！`,
        whereNow: `${sourceLabel} · L7 Clash 核心 (⚠️ 误劫持外层 WireGuard 隧道)`,
        operator: 'Clash TUN 0/1 抢占外层流 → 二次 AEAD 嵌套封装',
        nextDestination: `被迫绕道美国代理节点 (${derpOrProxyIp}:443) 转发（延迟飙升且丢掉 P2P）`,
        encapsulationAction: '⚠️ Clash 误劫持 · 双重隧道嵌套 (建议开启放行)',
        shells: { l7: true, l4: true, l3: true, l2: false },
        frame: mkTs(pcLanIp, derpOrProxyIp, 'TCP', 55910, 443, 64, false),
        tone: 'amber',
      });
    }

    const outerDstIp = hijackedByClash || tailscaleDerpFallback ? derpOrProxyIp : peerPubIp;
    const outerProto: 'TCP' | 'UDP' = hijackedByClash || tailscaleDerpFallback ? 'TCP' : 'UDP';
    const outerDstPort = hijackedByClash || tailscaleDerpFallback ? 443 : 41641;
    const outerSrcPort = hijackedByClash ? 55910 : 41641;

    pushStage({
      id: 'ts-pc-l2',
      deviceId: sourceDeviceId,
      activeLayer: 'L2',
      phaseLabel: `${sourceLabel} · L2 物理网卡发出外层加密包`,
      title: hijackedByClash
        ? `双重加密外层包经 Wi-Fi 发往代理节点 ${outerDstIp}:443`
        : tailscaleDerpFallback
          ? `对称 NAT 无法 P2P 打洞 → 降级发往 Tailscale DERP 中继 ${outerDstIp}:443`
          : `STUN 协调双方互发 UDP 41641 → 经 Wi-Fi 直连对端公网 ${outerDstIp}:41641`,
      detail: hijackedByClash
        ? 'Clash 防环路 Socket 把二次加密后的包经物理网卡发往主路由器，原本可直连的 WireGuard UDP 被迫走 TCP 代理绕路。'
        : '外层封装好真实源 IP 与以太网帧头，准备穿过家庭 NAT 与运营商 CGNAT。',
      whereNow: `${sourceLabel} · L2 Wi-Fi 6E 物理网卡`,
      operator: hijackedByClash ? 'Clash 防环路出站驱动' : 'Tailscale WireGuard 外层 Socket + 物理网卡',
      nextDestination: '经家庭主路由器（触发 NAT #1）与 NTT CGNAT（触发 NAT #2）出网',
      encapsulationAction: `封装外层 [ ${outerProto} :${outerSrcPort}→:${outerDstPort} ]`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkTs(pcLanIp, outerDstIp, outerProto, outerSrcPort, outerDstPort, 64, true),
      tone: hijackedByClash ? 'amber' : 'teal',
    });

    pushStage({
      id: 'ts-home-router',
      deviceId: 'home-router',
      activeLayer: 'L3',
      phaseLabel: '家庭主路由 · NAT #1 映射外层端口',
      title: `主路由 SNAT：${pcLanIp}:${outerSrcPort} → ${homeWanIp}:${outerSrcPort} (TTL 64→63)`,
      detail:
        !hijackedByClash && !tailscaleDerpFallback
          ? 'STUN P2P 打洞关键：主路由看到本机主动发出 UDP 41641，在 Conntrack 表中“打出一个洞”，允许对端回发到此端口的 WireGuard 密文直接穿透进屋！'
          : '家庭主路由执行常规 SNAT 与 TTL-1，并记录 Conntrack 出站状态。',
      whereNow: '东京家庭主路由 (OpenWrt) · L3 NAT/Conntrack',
      operator: !hijackedByClash && !tailscaleDerpFallback ? 'UDP Hole Punching 状态打洞 + SNAT' : 'OpenWrt L3 SNAT',
      nextDestination: '经光猫送往东京 NTT 运营商 CGNAT 网关',
      encapsulationAction: !hijackedByClash && !tailscaleDerpFallback ? 'NAT #1 打出 UDP 洞 · TTL 64→63' : 'NAT #1 SNAT · TTL 64→63',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkTs(homeWanIp, outerDstIp, outerProto, outerSrcPort, outerDstPort, 63, true),
      tone: 'amber',
    });

    pushStage({
      id: 'ts-isp-cgnat',
      deviceId: 'isp-gateway',
      activeLayer: 'L3',
      phaseLabel: '东京 NTT CGNAT · NAT #2 出口',
      title: tailscaleDerpFallback
        ? `检测到运营商 Symmetric 对称型 NAT（每次换随机端口）→ P2P 失败，已自动降级 DERP！`
        : `NTT CGNAT 转换至共享公网 ${ispPubIp}:${outerSrcPort} · 放行跨洋出站 (TTL 63→62)`,
      detail: tailscaleDerpFallback
        ? '对称型 NAT 会按不同目标 IP 分配完全不同的源端口，STUN 测出的端口对远端 Peer 无效！Tailscale 控制面立刻无缝切换到 HTTPS/443 DERP 中继，保证 100% 连通且全程仍是 WireGuard 端到端加密。'
        : '由于双方 NAT 端口映射可预测，Tailscale 协调服务器（Control Plane）已交换双方外网端口，两头同时发包完成 P2P 打洞！',
      whereNow: '东京 NTT 汇聚网关 (CGNAT) · L3',
      operator: tailscaleDerpFallback ? 'Symmetric NAT 阻断 P2P → 改走 DERP TCP/443' : 'CGNAT 出站打洞成功',
      nextDestination: '经千叶海缆与洛杉矶 IXP 跨越太平洋',
      encapsulationAction: tailscaleDerpFallback ? '对称 NAT · 降级 DERP 443' : `CGNAT → ${ispPubIp} · TTL 63→62`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkTs(ispPubIp, outerDstIp, outerProto, outerSrcPort, outerDstPort, 62, true),
      tone: tailscaleDerpFallback ? 'rose' : 'sky',
    });

    pushStage({
      id: 'ts-jp-cable',
      deviceId: 'jp-ixp',
      activeLayer: 'L3',
      phaseLabel: '千叶海缆登陆站 · 跨太平洋传输',
      title: `外层加密包经 FASTER 海缆跨洋飞往美西 (TTL 62→61)`,
      detail: '跨洋骨干只看到外层公网 IP 与密文载荷，完全看不到内层的 100.64.88.10 → 100.64.88.20 组网通信。',
      whereNow: '千叶海缆出口 · L3 骨干路由',
      operator: 'NTT Tier-1 跨太平洋海缆',
      nextDestination: '抵达洛杉矶交换中心 (LA1)',
      encapsulationAction: '跨洋海缆传输 · TTL 62→61',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkTs(ispPubIp, outerDstIp, outerProto, outerSrcPort, outerDstPort, 61, true),
      tone: 'sky',
    });

    if (hijackedByClash || tailscaleDerpFallback) {
      pushStage({
        id: 'ts-proxy-or-derp',
        deviceId: 'proxy-server',
        activeLayer: 'L7',
        phaseLabel: hijackedByClash
          ? '⚠️ 美西 Clash 代理节点 · 解开外层 Clash 嵌套再转交 WireGuard'
          : '美西 Tailscale DERP 中继节点 (:443) · 零知识盲转密文',
        title: hijackedByClash
          ? `Clash 代理拆掉多余的外层隧道，再把内层 WireGuard 密文转发给 ${peerPubIp}（白白绕路一圈！）`
          : `DERP 中继只读节点公钥索引，不掌握私钥无法解密，直接盲转 WireGuard 密文至 ${peerPubIp}！`,
        detail: hijackedByClash
          ? '这就是“Clash 误劫持 Tailscale”的真实代价：数据包被加密两次、穿过代理 VPS 后延迟暴涨。只需在 Clash 中把 `100.64.0.0/10`、`*.ts.net` 和 Tailscale UDP 端口加入直连放行，即可瞬间恢复 P2P 直连！'
          : 'Tailscale DERP（Designated Encrypted Relay for Packets）跑在标准 HTTPS 443 端口上，穿透企业防火墙率 100%，且因为内层仍是 WireGuard 端到端密文，连 DERP 服务器自己都看不见你的任何明文数据！',
        whereNow: hijackedByClash ? '美西代理 VPS (45.77.120.88) · Clash 误绕路' : '美西 DERP 中继节点 (45.77.120.88:443)',
        operator: hijackedByClash ? 'Clash 代理拆外层嵌套 → 二次转发' : 'Tailscale DERP HTTPS 中继引擎 (端到端零解密)',
        nextDestination: `送往远端 Tailscale Peer (${tsPeerIp} / ${peerPubIp})`,
        encapsulationAction: hijackedByClash ? '⚠️ Clash 绕路二次转发 (高延迟)' : 'DERP 中继盲转 WireGuard 密文',
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: mkTs(derpOrProxyIp, peerPubIp, outerProto, 443, outerDstPort, 64, true),
        tone: hijackedByClash ? 'amber' : 'violet',
      });
    } else {
      pushStage({
        id: 'ts-us-ixp-direct',
        deviceId: 'us-ixp',
        activeLayer: 'L3',
        phaseLabel: '洛杉矶交换中心 · P2P 直连无需中转！',
        title: `STUN P2P 打洞直连生效！彻底绕开代理/DERP 中转站，直奔目标主机 (TTL 61→60)`,
        detail: '对比 FRP 或 DERP 中转：STUN 打洞成功后，双方直接走最短公网路径互通 WireGuard UDP 41641，不花一分钱中转服务器带宽且延迟最低！',
        whereNow: '洛杉矶核心交换中心 (LA1) · L3 直连路径',
        operator: '美西 IXP 骨干路由 (零中转 P2P 直达)',
        nextDestination: `直达远端美西 Tailscale 节点 (${peerPubIp}:41641)`,
        encapsulationAction: 'P2P 直连绕开中转 · TTL 61→60',
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: mkTs(ispPubIp, peerPubIp, 'UDP', 41641, 41641, 60, true),
        tone: 'emerald',
      });
    }

    pushStage({
      id: 'ts-peer-deliver',
      deviceId: 'public-server',
      activeLayer: 'L7',
      phaseLabel: '远端 Tailscale 节点 · WireGuard 解密还原内层包',
      title: `对端剥离外层并解密 WireGuard → 还原出「${tsLocalIp} → ${tsPeerIp}」交付本机服务！`,
      detail: `远端主机的 tailscale0 网卡用私钥解开 WireGuard 密文，还原出干净的内层 IP 包（源 ${tsLocalIp} → 目 ${tsPeerIp}）交给 SSH/Web/AI 服务——无论中间经历了 P2P 直连还是 DERP 中继，应用层看到的永远是零延迟感的虚拟局域网！`,
      whereNow: `美西远端 Tailscale 主机 (${tsPeerIp}) · L7 服务`,
      operator: '远端 WireGuard 内核解密 + 业务服务',
      nextDestination: hijackedByClash
        ? '已抵达，但因 Clash 误劫持导致延迟翻倍（建议上方切回「Clash 放行叠加层」）'
        : '端到端 WireGuard 加密组网送达！',
      encapsulationAction: `WireGuard 解密交付 [ ${tsLocalIp} → ${tsPeerIp} ]`,
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: mkTs(tsLocalIp, tsPeerIp, 'TCP', 54120, 443, 64, false, 'TLS_CLIENT_HELLO'),
      tone: hijackedByClash ? 'amber' : 'emerald',
    });

    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  };

  const runNgrokFlow = (isAllOnContext: boolean): Lifecycle3DPlan => {
    const ngrokPort = 58320;
    const homeWanIp = '100.64.12.88';
    const homeWanPort = 42310;
    const ispPubIp = '126.158.42.19';
    const ispPubPort = 60422;
    const ngrokEdgeIp = topology.deviceConfigs['proxy-server']?.ipAddress || '45.77.120.88';
    const hijackedByClash = tunEnabled && !clashBypassOverlays;

    const mkNg = (srcIp: string, dstIp: string, srcPort: number, dstPort: number, ttlVal: number, hasEth = true) =>
      encodePacketFrame(
        makeDraft(intervention, {
          ipVersion: 4,
          hasEthernet: hasEth,
          srcIp,
          dstIp,
          protocol: 'TCP',
          srcPort,
          dstPort,
          ttl: ttlVal,
          domain: 'demo-app.ngrok-free.app',
          l7Type: 'PROXY_ENCRYPTED',
        })
      );

    pushStage({
      id: 'ng-pc-daemon',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: 'ngrok',
      phaseLabel: `阶段 1/2 主动建连 · ${sourceLabel} 运行 ngrok http 3000`,
      title: `本机 ngrok 进程主动发起持久化 TLS 443 隧道连向美西 ngrok Edge (${ngrokEdgeIp}:443)`,
      detail: isAllOnContext
        ? `【全开叠加栈】与 Tailscale/Clash 不同，ngrok 不装虚拟网卡、不改 OS 路由表！它只是一个 L7 进程：主动出站连向 ngrok 云边缘 (${ngrokEdgeIp}:443)，把你电脑本地的 localhost:3000 映射成公网 HTTPS 域名 demo-app.ngrok-free.app。`
        : `你在本地开发跑了 localhost:3000，但电脑藏在家庭 NAT + 运营商 CGNAT 后面。执行 \`ngrok http 3000\` 后，ngrok 客户端主动向公网边缘节点发起一条出站 TLS 443 长连接！`,
      whereNow: `${sourceLabel} · L7 应用层 → ngrok 守护进程`,
      operator: 'ngrok Agent (主动出站建立 TLS 443 反向控制隧道)',
      nextDestination: hijackedByClash
        ? '⚠️ 警告：Clash TUN 0/1 正在拦截 ngrok 的出站控制隧道！'
        : '经本机默认物理网卡出站，在两级 NAT 中登记合法 Conntrack 隧道',
      encapsulationAction: 'ngrok 主动建连 [ :58320 → Edge:443 ]',
      shells: { l7: true, l4: true, l3: true, l2: !hijackedByClash },
      frame: mkNg(pcLanIp, ngrokEdgeIp, ngrokPort, 443, 64, !hijackedByClash),
      tone: 'amber',
    });

    if (hijackedByClash) {
      pushStage({
        id: 'ng-clash-hijack',
        deviceId: sourceDeviceId,
        activeLayer: 'L7',
        activeSoftware: 'clash',
        phaseLabel: '⚠️ 叠加冲突！Clash TUN 劫持了 ngrok 控制隧道',
        title: `ngrok 连往云边缘的 TLS 443 被 Clash 0/1 截获 → 套进代理再转一圈！`,
        detail: `因为 ngrok 的控制连接走标准 TCP 443 公网流量，若未在 Clash 规则中加 \`DOMAIN-SUFFIX,ngrok.com,DIRECT\`，它会被 Clash TUN 吞掉再走代理节点出去（不仅延迟变高，而且一旦你切换 Clash 节点，ngrok 隧道就会瞬间断线重连！）。`,
        whereNow: `${sourceLabel} · L7 Clash 核心 (⚠️ 误劫持 ngrok 隧道)`,
        operator: 'Clash TUN 0/1 劫持 ngrok TLS 443 → 二次代理封装',
        nextDestination: '套着 Clash 外壳经物理网卡发往主路由与美西边缘',
        encapsulationAction: '⚠️ Clash 误劫持 ngrok · 切节点会断连',
        shells: { l7: true, l4: true, l3: true, l2: false },
        frame: mkNg(pcLanIp, ngrokEdgeIp, 59102, 443, 64, false),
        tone: 'rose',
      });
    }

    pushStage({
      id: 'ng-out-router',
      deviceId: 'home-router',
      activeLayer: 'L3',
      phaseLabel: '阶段 1/2 出站 · 家庭路由登记 NAT 映射 #1',
      title: `主路由 SNAT：[${pcLanIp}:${ngrokPort} ↔ ${homeWanIp}:${homeWanPort}] (TTL 64→63)`,
      detail: '家庭路由放行 ngrok 主动发起的出站 TLS 443 连接，并在 Conntrack 状态表记下回程映射。',
      whereNow: '东京家庭主路由 · L3 NAT 状态表 #1',
      operator: 'OpenWrt Conntrack + SNAT/PAT',
      nextDestination: '经光猫送往 NTT 运营商 CGNAT',
      encapsulationAction: `NAT #1 建隧道映射 · TTL 64→63`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkNg(homeWanIp, ngrokEdgeIp, homeWanPort, 443, 63, true),
      tone: 'amber',
    });

    pushStage({
      id: 'ng-out-isp',
      deviceId: 'isp-gateway',
      activeLayer: 'L3',
      phaseLabel: '阶段 1/2 出站 · NTT CGNAT 登记映射 #2',
      title: `NTT CGNAT 放行出站：[${homeWanIp}:${homeWanPort} ↔ ${ispPubIp}:${ispPubPort}] (TTL 63→62)`,
      detail: '运营商 CGNAT 记下外网共享端口映射，此时穿透双层 NAT 的双向 TLS 443 长连接正式建立完成！',
      whereNow: '东京 NTT 汇聚网关 (CGNAT) · L3 状态表 #2',
      operator: '运营商 CGNAT 状态映射表 #2',
      nextDestination: '经千叶海缆抵达美西 ngrok Cloud Edge',
      encapsulationAction: `CGNAT #2 建隧道映射 · TTL 63→62`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkNg(ispPubIp, ngrokEdgeIp, ispPubPort, 443, 62, true),
      tone: 'sky',
    });

    pushStage({
      id: 'ng-edge-reverse',
      deviceId: 'proxy-server',
      activeLayer: 'L7',
      phaseLabel: '阶段 2/2 反向回流 · ngrok Cloud Edge 终结外部 HTTPS',
      title: `公网用户访问 https://demo-app.ngrok-free.app → ngrok Edge 终止 TLS 并沿隧道反向注入！`,
      detail: `公网上的同事或 Webhook 访问你的 ngrok 域名，ngrok 云边缘自动完成 HTTPS 证书握手，通过 Host 头匹配到你东京电脑刚才建好的 TLS 隧道，将 HTTP 请求作为“合法回包”反向推送回 ${ispPubIp}:${ispPubPort}！`,
      whereNow: `美西 ngrok Cloud Edge (${ngrokEdgeIp}:443) · L7 边缘路由`,
      operator: 'ngrok 边缘 TLS 终结 + 多路复用反向推送',
      nextDestination: `跨太平洋回流至东京 NTT CGNAT (${ispPubIp}:${ispPubPort})`,
      encapsulationAction: 'ngrok Edge 终结 HTTPS → 反向推入隧道',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkNg(ngrokEdgeIp, ispPubIp, 443, ispPubPort, 64, true),
      tone: 'violet',
    });

    pushStage({
      id: 'ng-in-isp-dnat',
      deviceId: 'isp-gateway',
      activeLayer: 'L3',
      phaseLabel: '阶段 2/2 反向穿透 · CGNAT 命中映射表 #2 执行 DNAT',
      title: `NTT CGNAT 查表放行！目的 DNAT：${ispPubIp}:${ispPubPort} → ${homeWanIp}:${homeWanPort}`,
      detail: 'CGNAT 识别这是刚才出站长连接的合法回包，直接执行 DNAT 放行入户！',
      whereNow: '东京 NTT 汇聚网关 · L3 反向 DNAT #2',
      operator: '运营商 CGNAT 反向状态表',
      nextDestination: '经入户光纤送回家庭主路由',
      encapsulationAction: `CGNAT 反向 DNAT → ${homeWanIp}:${homeWanPort}`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkNg(ngrokEdgeIp, homeWanIp, 443, homeWanPort, 62, true),
      tone: 'amber',
    });

    pushStage({
      id: 'ng-in-router-dnat',
      deviceId: 'home-router',
      activeLayer: 'L3',
      phaseLabel: '阶段 2/2 反向穿透 · 家庭主路由命中映射表 #1 执行 DNAT',
      title: `家庭路由查表放行！目的 DNAT：${homeWanIp}:${homeWanPort} → ${pcLanIp}:${ngrokPort}`,
      detail: '家庭路由同样命中 Conntrack 状态表，把外部请求送回书房电脑上的 ngrok 进程。',
      whereNow: '东京家庭主路由 · L3 反向 DNAT #1',
      operator: 'OpenWrt Conntrack 反向 DNAT',
      nextDestination: `经 Wi-Fi/交换机交付给「${sourceLabel}」的 ngrok 进程`,
      encapsulationAction: `家庭路由 DNAT → ${pcLanIp}:${ngrokPort}`,
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkNg(ngrokEdgeIp, pcLanIp, 443, ngrokPort, 61, true),
      tone: 'amber',
    });

    pushStage({
      id: 'ng-pc-localhost',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: 'ngrok',
      phaseLabel: `穿透抵达 · ngrok 转发至本机 127.0.0.1:3000`,
      title: `回流成功！ngrok 解开隧道把 HTTP 请求转给本机 localhost:3000 开发服务器！`,
      detail: `本机 ngrok 进程拆出外部 HTTP 请求，通过环回口 (127.0.0.1:3000) 交给你的本地 Web/API 服务处理，再把响应沿同一条 TLS 隧道回传给公网访问者。无需公网 IP、无需配路由器、连 HTTPS 证书都自动搞定！`,
      whereNow: `${sourceLabel} · L7 ngrok → 127.0.0.1:3000`,
      operator: 'ngrok 本地反代 + Loopback (127.0.0.1:3000)',
      nextDestination: hijackedByClash
        ? '已抵达 localhost:3000，但控制隧道被 Clash 误劫持（建议上方开启「Clash 放行叠加层」）'
        : '公网 HTTPS ⇄ 本地 localhost:3000 双向贯通！',
      encapsulationAction: 'ngrok 交付本机 127.0.0.1:3000',
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: mkNg('127.0.0.1', '127.0.0.1', ngrokPort, 3000, 64, false),
      tone: hijackedByClash ? 'amber' : 'emerald',
    });

    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  };

  if (scenarioId === 'tailscale_mesh_p2p') {
    return runTailscaleFlow(false);
  }

  if (scenarioId === 'ngrok_reverse_tunnel') {
    return runNgrokFlow(false);
  }

  if (scenarioId === 'multi_overlay_all_on') {
    if (multiTarget === 'tailscale') {
      return runTailscaleFlow(true);
    }
    if (multiTarget === 'ngrok') {
      return runNgrokFlow(true);
    }
    if (multiTarget === 'lan-nas') {
      // Fall through with LAN NAS target so user sees /24 beating /10, /1, and /0!
      const lanFrame = encodePacketFrame(
        makeDraft(intervention, {
          hasEthernet: true,
          srcMac: '00:e0:4c:50:10:00',
          dstMac: '52:54:00:50:00:10',
          srcIp: '192.168.50.100',
          dstIp: '192.168.50.10',
          protocol: 'TCP',
          srcPort: 54102,
          dstPort: 445,
          domain: 'nas.home.lan',
          l7Type: 'TLS_CLIENT_HELLO',
        })
      );
      pushStage({
        id: 'multi-lan-l3-lpm',
        deviceId: sourceDeviceId,
        activeLayer: 'L3',
        activeSoftware: 'os-kernel',
        phaseLabel: '全开叠加栈 · OS 路由表四路 LPM 仲裁 (/24 绝对胜出!)',
        title: `同时开着双网卡 + Clash(/1) + Tailscale(/10) + ngrok：访问 NAS 命中 192.168.50.0/24！`,
        detail: `核心法则（最长前缀匹配 LPM）：系统路由表同时存在 en1(192.168.50.0/24)、tailscale0(100.64.0.0/10)、utun99 Clash(0.0.0.0/1 + 128.0.0.0/1) 和 en0 默认网关(0.0.0.0/0)。访问 192.168.50.10 时 /24 最精确，直接走有线网卡 en1，彻底绕开 Clash、Tailscale 与 ngrok！`,
        whereNow: `${sourceLabel} · L3 OS 路由表 (/24 > /10 > /1 > /0)`,
        operator: 'OS 内核 LPM 仲裁引擎 (命中 en1 /24)',
        nextDestination: '直发本机千兆有线网卡 en1 → 弱电箱交换机（不走任何虚拟网卡）',
        encapsulationAction: 'LPM 命中 /24 · 绕开 Clash/Tailscale',
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: lanFrame,
        tone: 'emerald',
      });
      pushStage({
        id: 'multi-lan-switch',
        deviceId: 'lan-switch',
        activeLayer: 'L2',
        phaseLabel: '弱电箱交换机 · 纯二层高速直达',
        title: '有线千兆交换机纯 L2 查 MAC 表转发 · TTL 保持 64 不变',
        detail: '纯净内网流量完全不经过 Wi-Fi、主路由、Clash TUN 或 Tailscale，实现千兆满速零延迟直达。',
        whereNow: '弱电箱交换机 · L2 MAC 转发',
        operator: '千兆交换机 CAM 表',
        nextDestination: '直达家庭私有云 NAS (192.168.50.10:445)',
        encapsulationAction: '纯内网二层直达 · TTL=64',
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: lanFrame,
        tone: 'teal',
      });
      pushStage({
        id: 'multi-lan-nas',
        deviceId: 'lan-nas',
        activeLayer: 'L7',
        phaseLabel: '家庭 NAS · 五层解封装交付',
        title: '内网 NAS 收到来自 en1 (192.168.50.100) 的直连请求，三大叠加工具零干扰！',
        detail: '只要双网卡内网口不填默认网关、OS 路由表保留 /24 直连路由，无论 Clash TUN、Tailscale 和 ngrok 全开与否，内网 NAS 访问永远稳如泰山。',
        whereNow: '家庭私有云 NAS (192.168.50.10) · L7 SMB',
        operator: 'NAS SMB 存储服务 (:445)',
        nextDestination: '内网满速响应回传 en1',
        encapsulationAction: '直达内网 NAS · 零代理干扰',
        shells: { l7: true, l4: false, l3: false, l2: false },
        frame: lanFrame,
        tone: 'emerald',
      });
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }
    // multiTarget === 'public-gemini': delegate cleanly to Gemini Clash TUN flow so LPM /1 vs /24 /10 /0 is crystal clear
    const gemPlan = build3DPacketLifecycle(
      'jp_us_gemini_tun',
      {
        ...SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
        sourceApp: intervention.sourceApp,
      },
      dualConfig,
      clashConfig,
      { ...sandbox, tunEnabled: true, fakeIpEnabled }
    );
    const l3Idx = gemPlan.stages.findIndex((s) => s.id === 'pc-l3-route');
    if (l3Idx >= 0) {
      gemPlan.stages[l3Idx] = {
        ...gemPlan.stages[l3Idx],
        phaseLabel: '全开叠加栈 · OS LPM (/24与/10均不匹配 → Clash /1 胜过默认 /0)',
        detail:
          '【全开叠加栈】系统路由表按最长前缀匹配排查：198.18.0.11 既不在 en1 (192.168.50/24)，也不在 tailscale0 (100.64/10)，因此精准命中 Clash TUN 的 128.0.0.0/1（/1 胜过 Wi-Fi 默认路由 /0），直接被 Clash 接管并经美西节点访问 Gemini！',
      };
    }
    return { ...gemPlan, scenario, intervened };
  }

  // --- STAGE 1: PC L7 BIRTH (ANTIGRAVITY or CHROME) ---
  const isAntigravity = intervention.sourceApp === 'antigravity';
  const appDisplayName = isAntigravity ? 'Antigravity AI 软件' : 'Chrome 浏览器';
  const initialSrcIp =
    tunEnabled && fakeIpEnabled && isFakeIpDst ? '198.18.0.1' : pcLanIp;
  const birthFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      srcIp: initialSrcIp,
      l7Type: l7Kind,
      kernelNote: `${appDisplayName} 在应用层生成原始业务数据载荷（如访问 ${intervention.domain} 的 TLS ClientHello），尚未加装下层协议壳。`,
    })
  );
  pushStage({
    id: 'pc-l7-birth',
    deviceId: sourceDeviceId,
    activeLayer: 'L7',
    activeSoftware: intervention.sourceApp,
    phaseLabel: `${sourceLabel} · L7 ${isAntigravity ? 'Antigravity' : 'Chrome'} 发起请求`,
    title: isDnsDst
      ? `${appDisplayName} 发起 DNS 域名解析查询 (${intervention.domain})`
      : `用户在「${sourceLabel}」的 ${appDisplayName} 中发起请求 (${intervention.domain || intervention.dstIp})`,
    detail: isFakeIpDst && tunEnabled && fakeIpEnabled
      ? `「${sourceLabel}」中的「${appDisplayName}」请求「${intervention.domain}」，Clash DNS 0ms 签发 Fake-IP ${intervention.dstIp}（桌面软件常忽略系统代理，后续将由 Clash TUN 在 L3 接管）。`
      : `「${appDisplayName}」进程构造 L7 应用载荷（目标 ${intervention.domain || intervention.dstIp}），调用系统 Socket API 准备向下层递交封包。`,
    whereNow: `${sourceLabel} · L7 应用层 → ${isAntigravity ? 'Antigravity 软件进程' : 'Chrome 浏览器进程'}`,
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
      srcIp: initialSrcIp,
      l7Type: l7Kind,
      kernelNote: `传输层写入端口四元组 :${intervention.srcPort} → :${intervention.dstPort}。`,
    })
  );
  pushStage({
    id: 'pc-l4-encap',
    deviceId: sourceDeviceId,
    activeLayer: 'L4',
    phaseLabel: `${sourceLabel} · L4 传输层封装`,
    title: `套上 ${intervention.protocol} 头部 (:${intervention.srcPort} → :${intervention.dstPort})`,
    detail:
      intervention.protocol === 'TCP' && intervention.tcpFlags.rst
        ? '你已手动置位 TCP RST (0x04) 标志位！该控制帧将立即强行复位连接。'
        : `操作系统内核在 L7 载荷外包裹 ${intervention.protocol === 'TCP' ? '20B TCP' : '8B UDP'} 外壳，写入端口号、序号与标志位。`,
    whereNow: `${sourceLabel} · L4 传输层 (${intervention.protocol} 协议栈)`,
    operator: `操作系统内核 ${intervention.protocol} Socket 协议栈`,
    nextDestination: `向下递交本机 L3 网络层（封装 IPv4 ${initialSrcIp} → ${intervention.dstIp} 并查路由表）`,
    encapsulationAction: `封装 [ L4 ${intervention.protocol} | L7 ]`,
    shells: { l7: true, l4: true, l3: false, l2: false },
    frame: l4Frame,
    tone: intervention.protocol === 'TCP' && intervention.tcpFlags.rst ? 'amber' : 'violet',
  });

  // --- STAGE 3: PC L3 NETWORK & HARD DROP CHECKS ---
  const l3Frame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      srcIp: initialSrcIp,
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
      deviceId: sourceDeviceId,
      activeLayer: 'L3',
      phaseLabel: `${sourceLabel} · L3 网络层丢包`,
      title: !l3Frame.ipv4ChecksumValid
        ? 'RFC 1071 校验和失败 · 静默丢弃'
        : intervention.ttl <= 0
          ? 'TTL = 0 · 超时丢包'
          : 'IPv4 地址非法 · 封包中止',
      detail: dropReason,
      whereNow: `${sourceLabel} · L3 网络层 (IPv4 校验与路由引擎)`,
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

  const clashActiveForFlow =
    tunEnabled &&
    !intervention.socketBoundToPhysNic &&
    !isDnsDst &&
    !isLanNasDst &&
    (scenario.mode === 'clash' || Boolean(sandbox?.clashRules));

  pushStage({
    id: 'pc-l3-route',
    deviceId: sourceDeviceId,
    activeLayer: 'L3',
    activeSoftware: clashActiveForFlow ? 'clash-tun' : 'os-kernel',
    phaseLabel: clashActiveForFlow
      ? `${sourceLabel} · L3 Clash TUN 虚拟网卡劫持`
      : `${sourceLabel} · L3 网络层封装与查表`,
    title: `封装 IPv4 (${initialSrcIp} → ${intervention.dstIp}) 并执行 LPM 路由匹配`,
    detail: clashActiveForFlow
      ? `命中 Clash 注入的 0.0.0.0/1 劫持路由，操作系统把 ${appDisplayName} 发出的纯三层裸包 (0x45，无 L2 帧头) 拐入「Clash TUN 虚拟网卡」！`
      : `套上 20B IPv4 头部（TTL=${intervention.ttl}，校验和 ${l3Frame.ipv4ChecksumHex}），按 32 位最长前缀匹配确定出站物理网卡。`,
    whereNow: clashActiveForFlow
      ? `${sourceLabel} · L3 网络层 → Clash TUN 虚拟网卡 (utun)`
      : `${sourceLabel} · L3 网络层 → OS IPv4 路由表`,
    operator: clashActiveForFlow
      ? 'OS 内核路由表 (0.0.0.0/1) + Clash TUN 虚拟网卡驱动'
      : 'OS 内核 IPv4 LPM 最长前缀匹配引擎',
    nextDestination: clashActiveForFlow
      ? `送回本机 L7「Clash 核心软件」（匹配规则 ${ruleMatch.matchedRule}）`
      : isLanNasDst
        ? '向下递交本机 L2 有线物理网卡（封装 NAS 局域网 MAC）'
        : '向下递交本机 L2 物理网卡（经家庭局域网发往主路由器）',
    encapsulationAction: clashActiveForFlow
      ? 'Clash TUN 截获纯 L3 裸包 [ L3 | L4 | L7 ]'
      : '封装 [ L3 IPv4 | L4 | L7 ]',
    shells: { l7: true, l4: true, l3: true, l2: false },
    frame: l3Frame,
    tone: 'sky',
  });

  // --- HELPER: WALK EVERY INTERMEDIATE WIRED HOP (L2 SWITCH/AP/ONT OR L3 ROUTER/ISP/IXP/CUSTOM) ---
  const traverseWiredHops = (
    hopIds: string[],
    state: {
      ttl: number;
      srcIp: string;
      dstIp: string;
      srcMac: string;
      l7Type: PacketDraft['l7Type'];
      goingToUsProxy: boolean;
      finalTargetLabel: string;
    }
  ): { ok: boolean; lastFrame: EncodedPacketFrame } => {
    let lastFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: state.srcMac,
        dstMac: 'c0:56:27:aa:bb:01',
        srcIp: state.srcIp,
        dstIp: state.dstIp,
        ttl: state.ttl,
        l7Type: state.l7Type,
      })
    );

    for (let i = 0; i < hopIds.length; i++) {
      const hopId = hopIds[i];
      const dev = allDevices[hopId];
      if (!dev) continue;
      const nextHopId = hopIds[i + 1];
      const nextDevName = nextHopId ? (allDevices[nextHopId]?.shortLabel ?? nextHopId) : state.finalTargetLabel;
      const devCfg = topology.deviceConfigs[hopId];

      if (dev.maxLayer === 'L2') {
        // Pure L2 bridge / switch / ONT: TTL NEVER decrements!
        const hopFrame = encodePacketFrame(
          makeDraft(intervention, {
            hasEthernet: true,
            srcMac: state.srcMac,
            dstMac: hopId === 'lan-switch' && isLanNasDst ? '52:54:00:50:00:10' : 'c0:56:27:aa:bb:01',
            srcIp: state.srcIp,
            dstIp: state.dstIp,
            ttl: state.ttl,
            l7Type: state.l7Type,
          })
        );
        lastFrame = hopFrame;

        if (hopId === 'wifi-ap') {
          pushStage({
            id: `hop-${hopId}-${i}`,
            deviceId: hopId,
            activeLayer: 'L2',
            phaseLabel: '客厅 Wi-Fi 6 AP · 仅 L1~L2 无线转有线网桥',
            title: `Wi-Fi 6 AP 将 5GHz 无线帧桥接为有线以太网帧 · TTL 保持 ${state.ttl} 不变`,
            detail: `真实家庭组网第一跳：客厅吸顶 AP 仅工作在 L1~L2，把 802.11ax 无线帧透明转为 802.3 以太网帧送入弱电箱网线，不拆 IPv4、不扣减 TTL！`,
            whereNow: '客厅 Wi-Fi 6 无线 AP · L2 数据链路层 (仅支持 L1~L2)',
            operator: '802.11ax 无线芯片 + 二层透明网桥引擎',
            nextDestination: `经墙内 Cat6 超六类网线送往「${nextDevName}」`,
            encapsulationAction: `802.11ax ⇄ 802.3 桥接 · TTL 保持 ${state.ttl}`,
            shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
            frame: hopFrame,
            tone: 'teal',
          });
        } else if (hopId === 'fiber-ont') {
          pushStage({
            id: `hop-${hopId}-${i}`,
            deviceId: hopId,
            activeLayer: 'L2',
            phaseLabel: '东京 NTT 光猫 (GE-PON ONU) · 仅 L1~L2 光电透传',
            title: `NTT 光猫将网线电脉冲调制为 1310nm 激光入纤 · TTL 保持 ${state.ttl} 不变`,
            detail: `日本 NTT FLET'S 光纤真实入户光猫（桥接模式）仅支持 L1~L2：将以太网帧封装进 PON 光帧送入入户单模光纤，不拆 IPv4、不扣减 TTL！`,
            whereNow: '东京 NTT 光纤光猫 (ONU) · L2 光电桥接层 (仅支持 L1~L2)',
            operator: 'GE-PON 光模块 (1310nm 激光发射器)',
            nextDestination: `沿单模入户光纤上行直达「${nextDevName}」`,
            encapsulationAction: `光电转换入纤 · TTL 保持 ${state.ttl}`,
            shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
            frame: hopFrame,
            tone: 'teal',
          });
        } else {
          const vlanNote = devCfg?.vlanId ? `VLAN ${devCfg.vlanId} · ` : '';
          pushStage({
            id: `hop-${hopId}-${i}`,
            deviceId: hopId,
            activeLayer: 'L2',
            phaseLabel: `${dev.shortLabel} · 仅 L2 查 MAC 表转发`,
            title: `${dev.shortLabel}仅展开到 L2（${vlanNote}无 L3~L7）· TTL 保持 ${state.ttl} 不变！`,
            detail: `点击「${dev.shortLabel}」可见它只有 L1 和 L2 两层：只读目的 MAC 查 CAM 转发表做硬件线速交换，绝不拆 IPv4，因此 TTL 维持 ${state.ttl} 不减 1。`,
            whereNow: `${dev.shortLabel} · L2 数据链路层 (仅支持 L1~L2)`,
            operator: `${dev.shortLabel} ASIC 交换芯片 (${vlanNote}MAC CAM 表)`,
            nextDestination: `从匹配目标 MAC 的端口网线转发至「${nextDevName}」`,
            encapsulationAction: `仅查 L2 MAC · L3~L7 全密封 · TTL=${state.ttl}`,
            shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
            frame: hopFrame,
            tone: 'teal',
          });
        }
        continue;
      }

      // L3 Routing Hop (home-router, isp-gateway, jp-ixp, us-ixp, or custom-router-*)
      const prevTtl = state.ttl;
      const nextTtl = Math.max(0, prevTtl - 1);
      state.ttl = nextTtl;

      let snatApplied = false;
      const prevSrcIp = state.srcIp;
      if (hopId === 'home-router' && devCfg?.snatEnabled !== false) {
        state.srcIp = devCfg?.wanIp || '126.158.42.19';
        snatApplied = true;
        state.srcMac = 'c0:56:27:aa:bb:01';
      } else if (hopId.startsWith('custom-router') && devCfg?.snatEnabled) {
        state.srcIp = devCfg.wanIp || '192.168.1.201';
        snatApplied = true;
        state.srcMac = '02:cc:00:00:01:01';
      } else if (hopId === 'isp-gateway') {
        state.srcMac = '00:90:fb:cc:dd:ee';
      } else if (hopId === 'jp-ixp') {
        state.srcMac = '00:1b:21:fa:57:01';
      } else if (hopId === 'us-ixp') {
        state.srcMac = '00:25:90:1a:e1:01';
      }

      const nextMac =
        hopId === 'home-router'
          ? '00:90:fb:cc:dd:ee'
          : hopId === 'isp-gateway'
            ? '00:1b:21:fa:57:01'
            : hopId === 'jp-ixp'
              ? '00:25:90:1a:e1:01'
              : '00:50:56:aa:45:77';

      const hopFrame = encodePacketFrame(
        makeDraft(intervention, {
          hasEthernet: true,
          srcMac: state.srcMac,
          dstMac: nextMac,
          srcIp: state.srcIp,
          dstIp: state.dstIp,
          ttl: nextTtl,
          l7Type: state.l7Type,
        })
      );
      lastFrame = hopFrame;

      if (nextTtl === 0) {
        pushStage({
          id: `hop-${hopId}-drop`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: `${dev.shortLabel} · L3 TTL 归零丢包`,
          title: `TTL 在「${dev.shortLabel}」扣减为 0 · 丢包并回发 ICMP Time Exceeded`,
          detail: `数据包撑到了「${dev.shortLabel}」，但 L3 路由芯片把 TTL 从 1 扣减到 0 触发超时丢包（这正是真实 traceroute 逐跳探测原理）。`,
          whereNow: `${dev.shortLabel} · L3 网络层 (仅支持 L1~L3)`,
          operator: `${dev.shortLabel} L3 路由转发芯片`,
          nextDestination: `已丢弃 [ DROP ] — 回发 ICMP Type 11 超时报文给「${sourceLabel}」`,
          encapsulationAction: 'TTL 1 → 0 · 路由丢包 [ ICMP Type 11 ]',
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'rose',
          dropped: true,
          dropReason: `${dev.shortLabel} 将 TTL 扣减至 0，回发 ICMP Time Exceeded。`,
        });
        return { ok: false, lastFrame };
      }

      if (hopId === 'home-router') {
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: '东京家庭主路由 · 仅展开至 L3 (SNAT + TTL-1)',
          title: snatApplied
            ? `OpenWrt 主路由 SNAT (${prevSrcIp} → 东京公网 ${state.srcIp}) · TTL ${prevTtl}→${nextTtl}`
            : `OpenWrt 主路由纯三层转发（已关闭 SNAT）· TTL ${prevTtl}→${nextTtl}`,
          detail: `家庭出口第一台三层路由器（仅 L1~L3）：剥离旧 LAN MAC，执行 ${snatApplied ? 'SNAT 地址转换、' : ''}TTL 减 1 与 RFC 1071 校验和重算 (${hopFrame.ipv4ChecksumHex})，绝不拆封 L4/L7！`,
          whereNow: '东京家庭主路由器 (OpenWrt) · L3 网络层 (仅支持 L1~L3)',
          operator: snatApplied ? 'OpenWrt L3 路由芯片 + SNAT 地址转换模块' : 'OpenWrt L3 纯路由转发引擎',
          nextDestination: `重封 WAN MAC 后经千兆网线送往「${nextDevName}」`,
          encapsulationAction: `${snatApplied ? `SNAT→${state.srcIp} · ` : ''}TTL ${prevTtl}→${nextTtl} · 重算校验`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'amber',
        });
      } else if (hopId === 'isp-gateway') {
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: '东京 NTT 汇聚网关 (AS4713) · 仅展开至 L3',
          title: state.goingToUsProxy
            ? `NTT East BNG 仅见发往美国 IP ${state.dstIp} 的加密包 · TTL ${prevTtl}→${nextTtl}`
            : `NTT East BNG 城域 BGP 转发至 ${state.dstIp} · TTL ${prevTtl}→${nextTtl}`,
          detail: `日本运营商第一台三层核心路由器 (AS4713)：终结家庭宽带接入后按城域 BGP 选路，执行 TTL-1 (${prevTtl}→${nextTtl}) 与校验和重算，看不到加密隧道内容。`,
          whereNow: '东京 NTT 宽带汇聚网关 (AS4713) · L3 网络层',
          operator: 'NTT East BNG 城域汇聚 BGP 路由器',
          nextDestination: `经东京 100G 城域光纤送往「${nextDevName}」`,
          encapsulationAction: `AS4713 城域路由 · TTL ${prevTtl}→${nextTtl}`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'sky',
        });
      } else if (hopId === 'jp-ixp') {
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: '千叶国际海缆出口 (AS2914) · 仅展开至 L3',
          title: `NTT Tier-1 千叶登陆站注入 FASTER 跨太平洋海缆 · TTL ${prevTtl}→${nextTtl}`,
          detail: `真实国际出境跳点！数据包从千叶登陆站驶入 9,000km FASTER 跨太平洋海底光缆（光速跨洋约 95ms），执行 Tier-1 BGP 转发与 TTL ${prevTtl}→${nextTtl}。`,
          whereNow: '日本千叶海缆出口 (NTT Tier-1 AS2914) · L3 网络层',
          operator: 'NTT Global Tier-1 国际海缆骨干路由引擎',
          nextDestination:
            nextHopId === 'us-ixp'
              ? '沿 9,000km 跨太平洋海底光缆直奔「洛杉矶核心交换中心 (Equinix LA1)」'
              : `经国际高速光纤直发「${nextDevName}」`,
          encapsulationAction: `跨太平洋海缆注入 · TTL ${prevTtl}→${nextTtl}`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'sky',
        });
      } else if (hopId === 'us-ixp') {
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: '洛杉矶 Equinix LA1 交换中心 · 仅展开至 L3',
          title: `海缆落地美国洛杉矶 · BGP 对等互联交接 AS2914→AS20473 · TTL ${prevTtl}→${nextTtl}`,
          detail: `跨洋抵达美国西岸的真实第一跳 (One Wilshire / Equinix LA1)！完成跨运营商 BGP 互联交接并扣减 TTL ${prevTtl}→${nextTtl}，随后送入美国 VPS 机房。`,
          whereNow: '洛杉矶核心交换中心 (Equinix LA1) · L3 网络层',
          operator: '美西 IXP 骨干路由器 (AS2914 ⇄ AS20473)',
          nextDestination: `经洛杉矶数据中心光纤送入「${nextDevName}」`,
          encapsulationAction: `美西 BGP 交接 · TTL ${prevTtl}→${nextTtl}`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'violet',
        });
      } else {
        // Custom user-added L3 Router!
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: `${dev.shortLabel} (自定义 L3) · TTL-1`,
          title: `${dev.shortLabel}执行三层转发${snatApplied ? ` + 二级 SNAT (${state.srcIp})` : ''} · TTL ${prevTtl}→${nextTtl}`,
          detail: `你自定义新增的三层路由器生效！数据包经过它时重写了 L2 MAC、将 TTL 从 ${prevTtl} 减至 ${nextTtl} 并重算 RFC 1071 校验和 (${hopFrame.ipv4ChecksumHex})。`,
          whereNow: `${dev.shortLabel} · L3 网络层 (自定义三层路由器)`,
          operator: `${dev.shortLabel} L3 路由表${snatApplied ? ' + 二级 SNAT' : ''}`,
          nextDestination: `重封 L2 帧头转发至「${nextDevName}」`,
          encapsulationAction: `自定义路由 TTL ${prevTtl}→${nextTtl}${snatApplied ? ' + SNAT' : ''}`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'amber',
        });
      }
    }

    return { ok: true, lastFrame };
  };

  // --- HELPER: PHYSICAL CABLE DISCONNECT DROP ---
  const emitLinkCutDrop = (targetDesc: string, frame: EncodedPacketFrame) => {
    const dropReason = `物理链路已断开！在当前 3D 接线拓扑中，「${sourceLabel}」无法通过网线/光纤连通到「${targetDesc}」，请在「自定义组网」重新接线。`;
    pushStage({
      id: 'physical-link-drop',
      deviceId: sourceDeviceId,
      activeLayer: 'L1',
      phaseLabel: `${sourceLabel} · L1 物理链路已断开`,
      title: `网线 / 光纤断开 · 无法送达「${targetDesc}」[ DROP ]`,
      detail: dropReason,
      whereNow: `${sourceLabel} · L1 物理网卡接口 (NO CARRIER)`,
      operator: '物理网卡链路检测芯片 (Link Down)',
      nextDestination: '物理链路中断 [ DROP ] — 请在「自定义组网与配置」补接对应线缆',
      encapsulationAction: '物理链路已断开 [ NO CARRIER · DROP ]',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame,
      tone: 'rose',
      dropped: true,
      dropReason,
    });
  };

  // --- BRANCH 1: LAN NAS VIA L2 SWITCH(ES) ---
  if (isLanNasDst) {
    const ethFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: '00:e0:4c:50:10:00',
        dstMac: '52:54:00:50:00:10',
        srcIp: sourceDeviceId === 'pc-host' ? '192.168.50.100' : pcLanIp,
        dstIp: '192.168.50.10',
        l7Type: l7Kind,
      })
    );
    pushStage({
      id: 'pc-l2-eth',
      deviceId: sourceDeviceId,
      activeLayer: 'L2',
      phaseLabel: `${sourceLabel} · L2 有线网卡封装`,
      title: '命中 192.168.50.0/24 直连路由 · 贴上 NAS 目的 MAC',
      detail: '有线物理网卡查 ARP 表直接填入家庭 NAS 的硬件地址，封装 14 字节 Ethernet II 帧头送上网线。',
      whereNow: `${sourceLabel} · L2 数据链路层 (PCIe 千兆有线网卡)`,
      operator: '有线网卡驱动 + ARP 协议模块',
      nextDestination: '经超六类网线发往局域网交换机',
      encapsulationAction: ethFrame.draft.hasEthernet
        ? '封装 [ L2 Eth | L3 | L4 | L7 ]'
        : '剥离 L2 裸包 [ L3 | L4 | L7 ]',
      shells: { l7: true, l4: true, l3: true, l2: ethFrame.draft.hasEthernet },
      frame: ethFrame,
      tone: 'teal',
    });

    const nasExcl = new Set([
      'home-router',
      'fiber-ont',
      'isp-gateway',
      'jp-ixp',
      'us-ixp',
      'proxy-server',
      'cdn-edge',
      'public-server',
    ]);
    const nasPath =
      resolveWiredRoute(topology.cables, sourceDeviceId, 'lan-nas', allDevices, nasExcl, false) ??
      findWiredDevicePath(topology.cables, sourceDeviceId, 'lan-nas', allDevices);

    if (!nasPath) {
      emitLinkCutDrop('家庭私有云 NAS', ethFrame);
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    const hopState = {
      ttl: intervention.ttl,
      srcIp: ethFrame.draft.srcIp,
      dstIp: '192.168.50.10',
      srcMac: '00:e0:4c:50:10:00',
      l7Type: l7Kind,
      goingToUsProxy: false,
      finalTargetLabel: '家庭私有云 NAS',
    };
    const walk = traverseWiredHops(nasPath.slice(1, -1), hopState);
    if (!walk.ok) {
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    pushStage({
      id: 'nas-l7-deliver',
      deviceId: 'lan-nas',
      activeLayer: 'L7',
      phaseLabel: '家庭 NAS · L1→L7 完整拆封交付',
      title: `抵达家庭私有云 NAS (192.168.50.10:445 · TTL=${hopState.ttl})`,
      detail: '内网 NAS 拥有完整五层协议栈：自底向上剥离 L2→L3→L4，将文件读写数据交付给 L7 SMB 存储进程。',
      whereNow: '家庭私有云 NAS (192.168.50.10) · L7 应用层',
      operator: 'NAS SMB 文件共享服务进程 (:445)',
      nextDestination: '已完成局域网投递，准备构造 SMB 文件响应帧原路返回',
      encapsulationAction: '五层解封装交付 [ 抵达内网 NAS ]',
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: walk.lastFrame,
      tone: 'emerald',
    });

    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  // --- BRANCH 2: CLASH TUN INTERCEPTION INSIDE PC BEFORE LEAVING TO LAN ---
  const isRejectPolicy = clashActiveForFlow && ruleMatch.action === 'REJECT';
  const isProxyPolicy = clashActiveForFlow && ruleMatch.action === 'PROXY';
  const isDirectPolicy = !isProxyPolicy && !isRejectPolicy;

  let outboundDstIp = intervention.dstIp;
  let outboundL7: PacketDraft['l7Type'] = l7Kind;

  if (clashActiveForFlow) {
    if (isRejectPolicy) {
      const rejectFrame = encodePacketFrame(
        makeDraft(intervention, {
          hasEthernet: false,
          srcIp: pcLanIp,
          dstIp: intervention.dstIp,
          l7Type: l7Kind,
        })
      );
      pushStage({
        id: 'pc-clash-tun-core',
        deviceId: sourceDeviceId,
        activeLayer: 'L7',
        activeSoftware: 'clash',
        phaseLabel: `${sourceLabel} · L7 Clash 规则拦截 [ REJECT ]`,
        title: `Clash 命中拦截规则 (${ruleMatch.matchedRule}) · 主动拒绝访问「${intervention.domain}」`,
        detail: `你在电脑 Clash 规则中将「${intervention.domain}」设为了 REJECT！Clash 核心直接丢弃连接，数据包不会离开你的电脑。`,
        whereNow: `${sourceLabel} · L7 应用层 → Clash 核心规则引擎`,
        operator: `Clash 规则分流引擎 (${ruleMatch.matchedRule})`,
        nextDestination: '已被 Clash 规则原地拦截 [ REJECT · DROP ]',
        encapsulationAction: 'Clash 规则 REJECT · 主动拦截 [ DROP ]',
        shells: { l7: true, l4: true, l3: true, l2: false },
        frame: rejectFrame,
        tone: 'rose',
        dropped: true,
        dropReason: `Clash 规则 ${ruleMatch.matchedRule} 拦截了此连接。`,
      });
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    outboundDstIp = isDirectPolicy
      ? site?.tokyoEdgeIp ?? site?.originIp ?? (intervention.domain.toLowerCase().includes('bilibili') ? '119.3.70.188' : '110.242.68.66')
      : topology.deviceConfigs['proxy-server']?.ipAddress || '45.77.120.88';
    outboundL7 = isDirectPolicy ? 'TLS_CLIENT_HELLO' : 'PROXY_ENCRYPTED';

    const tunCoreFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: false,
        srcIp: pcLanIp,
        dstIp: outboundDstIp,
        l7Type: outboundL7,
        socketBoundToPhysNic: true,
      })
    );

    pushStage({
      id: 'pc-clash-tun-core',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: 'clash',
      phaseLabel: `${sourceLabel} · L7 Clash 核心软件${isDirectPolicy ? '直连分流' : '加密重封'}`,
      title: isDirectPolicy
        ? `Clash 识别「${intervention.domain}」命中 ${ruleMatch.matchedRule} → 防环路直连 ${outboundDstIp}`
        : `Clash 命中 ${ruleMatch.matchedRule} → 加密重封发往美国代理 IP ${outboundDstIp}`,
      detail: isDirectPolicy
        ? 'Clash 核心反查 Fake-IP 映射表还原真实域名，命中 DIRECT 直连规则，绑定物理网卡避免再次回环进 TUN。'
        : `Clash 核心进程把 ${appDisplayName} 发往「${intervention.domain}」的原始请求裹入 TLS+AEAD 加密隧道，将外层目的 IP 改写为美国节点 ${outboundDstIp}:443，并绑定物理网卡防环路！`,
      whereNow: `${sourceLabel} · L7 应用层 → Clash 核心软件 (mihomo)`,
      operator: `Clash 代理核心 (${ruleMatch.matchedRule} + ${isDirectPolicy ? '直连防环路' : 'AEAD 加密'})`,
      nextDestination: isDirectPolicy
        ? `向下经防环路 Socket 送往本机 L2 物理网卡（直连 ${outboundDstIp}）`
        : `向下经防环路 Socket 送往本机 L2 物理网卡（发往美国出口 ${outboundDstIp}:443）`,
      encapsulationAction: isDirectPolicy
        ? `命中 DIRECT → 防环路直连 ${outboundDstIp}`
        : `Clash 套 AEAD 密文 · 目的改为 ${outboundDstIp}`,
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: tunCoreFrame,
      tone: isDirectPolicy ? 'emerald' : 'violet',
    });
  } else if (!isDnsDst && isFakeIpDst) {
    // If user turned OFF Clash TUN on a Fake-IP scenario, resolve to real origin IP directly
    outboundDstIp = site?.tokyoEdgeIp ?? site?.originIp ?? '142.250.190.46';
  }

  // --- PC L2 PHYSICAL NIC OUTBOUND ---
  const viaWifiAp =
    sourceDeviceId === 'pc-host' && hasDirectCable(topology.cables, 'pc-host', 'wifi-ap');
  const pcWifiFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: true,
      srcMac: 'a4:83:e7:11:22:33',
      dstMac: 'c0:56:27:aa:bb:01',
      srcIp: pcLanIp,
      dstIp: outboundDstIp,
      l7Type: outboundL7,
      socketBoundToPhysNic: clashActiveForFlow || intervention.socketBoundToPhysNic,
    })
  );
  pushStage({
    id: 'pc-l2-wifi',
    deviceId: sourceDeviceId,
    activeLayer: 'L2',
    phaseLabel: `${sourceLabel} · L2 ${viaWifiAp ? 'Wi-Fi 6E 无线' : '千兆有线'}网卡封装`,
    title: '物理网卡补齐 14B Ethernet / 802.11 帧头 (Dst MAC = 东京家庭主路由)',
    detail: `通过 ARP 获取默认网关 192.168.1.1 的 MAC 地址，为数据包套上完整的 L2 外壳从${viaWifiAp ? 'Wi-Fi 6E 天线' : '千兆 RJ45 网口'}发出！`,
    whereNow: `${sourceLabel} · L2 数据链路层 (${viaWifiAp ? 'Wi-Fi 6E 无线网卡' : 'PCIe 有线网卡'})`,
    operator: `${viaWifiAp ? 'Wi-Fi 6E' : '千兆有线'}网卡驱动 + ARP 下一跳解析`,
    nextDestination: viaWifiAp
      ? '经 5GHz Wi-Fi 6 射频发往「客厅 Wi-Fi 6 AP」'
      : '经超六类网线发往局域网交换机 / 路由器',
    encapsulationAction: pcWifiFrame.draft.hasEthernet
      ? '封装 [ L2 Eth | L3 | L4 | L7 ]'
      : '已手动剥离 L2 [ L3 | L4 | L7 ]',
    shells: { l7: true, l4: true, l3: true, l2: pcWifiFrame.draft.hasEthernet },
    frame: pcWifiFrame,
    tone: 'teal',
  });

  // --- BRANCH 3: UPSTREAM DNS SERVER (223.5.5.5:53) ---
  if (isDnsDst) {
    const dnsPath = resolveWiredRoute(
      topology.cables,
      sourceDeviceId,
      'dns-server',
      allDevices,
      new Set(['proxy-server', 'public-server', 'cdn-edge']),
      true
    );
    if (!dnsPath) {
      emitLinkCutDrop('上游公共 DNS 服务器', pcWifiFrame);
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }
    const hopState = {
      ttl: intervention.ttl,
      srcIp: pcLanIp,
      dstIp: '223.5.5.5',
      srcMac: 'a4:83:e7:11:22:33',
      l7Type: 'DNS_QUERY' as PacketDraft['l7Type'],
      goingToUsProxy: false,
      finalTargetLabel: '上游公共 DNS 服务器 (223.5.5.5)',
    };
    const walk = traverseWiredHops(dnsPath.slice(1, -1), hopState);
    if (!walk.ok) {
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }
    const dnsReplyFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcIp: hopState.srcIp,
        dstIp: '223.5.5.5',
        ttl: hopState.ttl,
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
      nextDestination: `构造「${intervention.domain}」的 DNS A 记录应答包返回东京家庭主路由`,
      encapsulationAction: '五层拆封 · DNS A 记录解析完成',
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: dnsReplyFrame,
      tone: 'emerald',
    });
    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  // --- BRANCH 4: US-WEST PROXY MULTI-HOP -> CDN EDGE (HIT or MISS) -> ORIGIN SERVER ---
  const proxyIp = topology.deviceConfigs['proxy-server']?.ipAddress || '45.77.120.88';
  const goingToUsProxy = outboundDstIp === proxyIp || isProxyPolicy;

  if (goingToUsProxy) {
    const leg1Path = resolveWiredRoute(
      topology.cables,
      sourceDeviceId,
      'proxy-server',
      allDevices,
      new Set(['cdn-edge', 'public-server', 'dns-server', 'lan-nas']),
      true
    );
    if (!leg1Path) {
      emitLinkCutDrop('美国代理节点 (US-West VPS)', pcWifiFrame);
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    const hopState = {
      ttl: intervention.ttl,
      srcIp: pcLanIp,
      dstIp: proxyIp,
      srcMac: 'a4:83:e7:11:22:33',
      l7Type: outboundL7,
      goingToUsProxy: true,
      finalTargetLabel: `美国洛杉矶代理节点 (${proxyIp})`,
    };
    const walk1 = traverseWiredHops(leg1Path.slice(1, -1), hopState);
    if (!walk1.ok) {
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    // Stage A: US-West Proxy Server unpacks L1->L7, decrypts Japan tunnel, swaps source IP to US IP!
    const originIp = site?.originIp ?? '142.250.190.46';
    const usOutboundFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: '00:50:56:aa:45:77',
        dstMac: '42:01:0a:8e:fa:01',
        srcIp: proxyIp,
        dstIp: originIp,
        ttl: 64,
        dstPort: 443,
        l7Type: 'TLS_CLIENT_HELLO',
      })
    );

    const hasProxyToCdn = hasDirectCable(topology.cables, 'proxy-server', 'cdn-edge');
    pushStage({
      id: 'us-proxy-l7-relay',
      deviceId: 'proxy-server',
      activeLayer: 'L7',
      phaseLabel: `美国代理节点 (${proxyIp}) · L1→L7 解密并换 US IP`,
      title: `美国节点拆封五层解密日本隧道 → 以美国 IP ${proxyIp} 转发「${intervention.domain}」`,
      detail: `全程第一台重新拆封到 L7 的远程主机：剥离来自日本 ${hopState.srcIp} 的外层包，在 L7 解密出「${intervention.domain}」，在当地解析为 ${originIp}，并以美国源 IP ${proxyIp} 重新封装发出 (新 TTL=64)！`,
      whereNow: `美国洛杉矶代理节点 (${proxyIp}) · L7 代理服务端`,
      operator: '美国代理服务端 (Trojan/VLESS 解密 + 换美国源 IP)',
      nextDestination: hasProxyToCdn
        ? `以美国 IP ${proxyIp} 发往「CDN 边缘节点」(${site?.cdnProvider ?? 'Google / Cloudflare Edge'})`
        : `以美国 IP ${proxyIp} 发往「目标源站服务器」(${originIp}:443)`,
      encapsulationAction: `解密日本隧道 → 换美国源 IP ${proxyIp}`,
      shells: { l7: true, l4: true, l3: true, l2: usOutboundFrame.draft.hasEthernet },
      frame: usOutboundFrame,
      tone: 'violet',
    });

    // Stage B: CDN / Anycast Edge PoP (Either X-Cache: HIT termination OR X-Cache: MISS pass-through to Origin!)
    const hitCdnHere = Boolean(site?.usesCdn && site.cacheableByCdn && cdnCacheHit);
    if (hasProxyToCdn) {
      const cdnFrame = encodePacketFrame(
        makeDraft(intervention, {
          hasEthernet: true,
          srcMac: '42:01:0a:8e:fa:01',
          dstMac: '00:1a:11:cd:0e:01',
          srcIp: proxyIp,
          dstIp: originIp,
          ttl: 63,
          dstPort: 443,
          l7Type: 'TLS_CLIENT_HELLO',
        })
      );

      if (hitCdnHere) {
        pushStage({
          id: 'cdn-edge-l7-hit',
          deviceId: 'cdn-edge',
          activeLayer: 'L7',
          phaseLabel: 'CDN 边缘节点 · L7 缓存命中 [ X-Cache: HIT ]',
          title: `${site?.cdnProvider ?? 'CDN 边缘节点'} 直接命中缓存！无需访问源站服务器`,
          detail: `CDN 边缘节点在美西机房完成 TLS 终结与缓存查找，命中静态/视频分片缓存 (X-Cache: HIT)，毫秒级直接返回响应给美国代理节点，大幅减轻源站压力！`,
          whereNow: `CDN 边缘节点 (${site?.cdnProvider ?? 'Anycast Edge'}) · L7 边缘缓存`,
          operator: 'CDN 边缘反向代理 + 内存/NVMe 缓存引擎 (X-Cache: HIT)',
          nextDestination: `已命中边缘缓存！直接沿「美国代理 → 跨洋海缆 → 东京主路由 → ${sourceLabel}」返回`,
          encapsulationAction: 'CDN 边缘命中 [ X-Cache: HIT · 无需回源 ]',
          shells: { l7: true, l4: false, l3: false, l2: false },
          frame: cdnFrame,
          tone: 'emerald',
        });
        return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
      }

      pushStage({
        id: 'cdn-edge-miss-pass',
        deviceId: 'cdn-edge',
        activeLayer: 'L3',
        phaseLabel: `CDN 边缘节点 · ${site?.cacheableByCdn ? '缓存未命中 (MISS) 回源' : '动态请求透传回源'}`,
        title: `${site?.cdnProvider ?? 'Google / CDN 边缘节点'} 检验美国 IP ${proxyIp} → 回源转发至 ${originIp}`,
        detail: site?.cacheableByCdn
          ? `你已关闭 CDN 缓存命中开关 (X-Cache: MISS)！边缘节点未命中本地缓存，继续向后端源站服务器发起回源拉取。`
          : `「${intervention.domain}」属于实时动态计算/AI 推理请求，无法静态缓存，CDN/GFE 边缘节点校验来源为美国 IP ${proxyIp} 后经骨干内网高速回源！`,
        whereNow: `CDN / Anycast 边缘节点 (${site?.cdnProvider ?? 'Google GFE Edge'})`,
        operator: 'CDN 边缘接入网关 (Anycast 选路 + 回源连接池)',
        nextDestination: `经数据中心 400G 光纤回源直送「${site?.name ?? '目标源站服务器'}」(${originIp}:443)`,
        encapsulationAction: `${site?.cacheableByCdn ? 'X-Cache: MISS' : '动态推理不可缓存'} · 回源转发`,
        shells: { l7: true, l4: true, l3: true, l2: cdnFrame.draft.hasEthernet },
        frame: cdnFrame,
        tone: 'sky',
      });
    }

    // Verify physical link to Origin Server (`public-server`)
    const leg2Start = hasProxyToCdn ? 'cdn-edge' : 'proxy-server';
    const leg2Path = findWiredDevicePath(
      topology.cables,
      leg2Start,
      'public-server',
      allDevices,
      new Set(['us-ixp', 'jp-ixp', 'isp-gateway'])
    );
    if (!leg2Path) {
      emitLinkCutDrop('目标源站服务器', usOutboundFrame);
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    // Stage C: Origin Server (Google Gemini / ChatGPT / etc.) receives from US IP and unpacks L1->L7!
    const originArrivalFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: '42:01:0a:8e:fa:01',
        dstMac: '00:1a:11:aa:bb:01',
        srcIp: proxyIp,
        dstIp: originIp,
        ttl: 62,
        dstPort: 443,
        l7Type: 'TLS_CLIENT_HELLO',
      })
    );

    pushStage({
      id: 'gemini-server-l7',
      deviceId: 'public-server',
      activeLayer: 'L7',
      phaseLabel: `${site?.name ?? 'Google Gemini'} 源站 · L1→L7 验美 IP 并交付`,
      title: `${site?.name ?? 'Google Gemini'} (${originIp}:443) 收到美国 IP ${proxyIp} 请求 · 交付 L7`,
      detail: `源站服务器逐层剥离 L1→L2→L3→L4，检查到来源 IP 为美国洛杉矶 ${proxyIp}（完全看不到日本东京真实 IP ${hopState.srcIp}），成功交付给 L7 应用服务！`,
      whereNow: `${site?.name ?? 'Google Gemini'} 源站 (${originIp}) · L7 应用层`,
      operator: `${site?.name ?? 'Google Gemini'} 核心后端服务进程 (:443)`,
      nextDestination: `已成功送达！准备生成响应并沿「CDN → 美国代理 → 跨洋海缆 → 日本 NTT → 家庭主路由 → ${sourceLabel}」返回`,
      encapsulationAction: `五层拆封完成 · 源 IP=美国 ${proxyIp} 校验通过`,
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: originArrivalFrame,
      tone: 'emerald',
    });

    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  // --- BRANCH 5: DIRECT PUBLIC DELIVERY (Japan Local -> Optional Tokyo CDN Edge HIT/MISS -> Origin Server) ---
  const directTargetIp =
    site?.tokyoEdgeIp ?? site?.originIp ?? outboundDstIp;
  const directExclude = new Set(['proxy-server', 'us-ixp', 'dns-server', 'lan-nas']);
  const preferCdnFirst = hasDirectCable(topology.cables, 'jp-ixp', 'cdn-edge');
  const directTargetNode = preferCdnFirst ? 'cdn-edge' : 'public-server';

  const directPath =
    resolveWiredRoute(topology.cables, sourceDeviceId, directTargetNode, allDevices, directExclude, true) ??
    resolveWiredRoute(topology.cables, sourceDeviceId, 'public-server', allDevices, new Set(['dns-server', 'lan-nas']), true);

  if (!directPath) {
    emitLinkCutDrop(site?.name ?? '公网目标服务器', pcWifiFrame);
    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  const hopState = {
    ttl: intervention.ttl,
    srcIp: pcLanIp,
    dstIp: directTargetIp,
    srcMac: 'a4:83:e7:11:22:33',
    l7Type: outboundL7,
    goingToUsProxy: false,
    finalTargetLabel:
      directPath[directPath.length - 1] === 'cdn-edge'
        ? `就近 CDN 边缘节点 (${site?.cdnProvider ?? 'Anycast Edge'})`
        : `${site?.name ?? '公网目标服务器'} (${directTargetIp})`,
  };
  const walkDirect = traverseWiredHops(directPath.slice(1, -1), hopState);
  if (!walkDirect.ok) {
    return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
  }

  const landedOnCdn = directPath[directPath.length - 1] === 'cdn-edge';
  const directCdnHit = Boolean(landedOnCdn && site?.usesCdn && site.cacheableByCdn && cdnCacheHit);

  if (landedOnCdn) {
    const cdnDirectFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: hopState.srcMac,
        dstMac: '00:1a:11:cd:0e:01',
        srcIp: hopState.srcIp,
        dstIp: directTargetIp,
        ttl: hopState.ttl,
        l7Type: outboundL7,
      })
    );

    if (directCdnHit) {
      pushStage({
        id: 'cdn-edge-l7-hit',
        deviceId: 'cdn-edge',
        activeLayer: 'L7',
        phaseLabel: '东京就近 CDN 节点 · L7 缓存命中 [ X-Cache: HIT ]',
        title: `直连就近命中「${site?.cdnProvider ?? 'CDN 边缘缓存'}」(X-Cache: HIT · ~11ms)`,
        detail: `命中 DIRECT 规则未绕道美国代理！流量经日本本地直达就近 Anycast CDN 边缘节点并在 L7 直接命中缓存返回，无需跨越太平洋访问源站！`,
        whereNow: `就近 CDN 边缘节点 (${site?.cdnProvider ?? 'Tokyo Anycast PoP'}) · L7 缓存`,
        operator: 'CDN 边缘缓存服务器 (X-Cache: HIT · 东京机房)',
        nextDestination: `已就近命中缓存！极速原路返回「${sourceLabel}」`,
        encapsulationAction: '就近 CDN 命中 [ X-Cache: HIT · 极速返回 ]',
        shells: { l7: true, l4: false, l3: false, l2: false },
        frame: cdnDirectFrame,
        tone: 'emerald',
      });
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }

    pushStage({
      id: 'cdn-edge-miss-pass',
      deviceId: 'cdn-edge',
      activeLayer: 'L3',
      phaseLabel: 'CDN 边缘节点 · 回源转发 [ X-Cache: MISS ]',
      title: `CDN 边缘节点未命中缓存 (MISS) · 转发回源站 ${directTargetIp}`,
      detail: `当前请求未能由边缘缓存直接响应，CDN 节点将其转发至后端源站服务器处理（注意：源站将看到你的日本东京公网 IP ${hopState.srcIp}）。`,
      whereNow: `CDN 边缘节点 (${site?.cdnProvider ?? 'Edge PoP'}) · L3/L7 回源转发`,
      operator: 'CDN 边缘回源网关',
      nextDestination: `转发至后端源站「${site?.name ?? '公网目标服务器'}」(${directTargetIp})`,
      encapsulationAction: 'X-Cache: MISS · 边缘回源',
      shells: { l7: true, l4: true, l3: true, l2: cdnDirectFrame.draft.hasEthernet },
      frame: cdnDirectFrame,
      tone: 'sky',
    });

    const originLink = findWiredDevicePath(topology.cables, 'cdn-edge', 'public-server', allDevices);
    if (!originLink) {
      emitLinkCutDrop('公网目标服务器', cdnDirectFrame);
      return { scenario, stages, verdict, activeLinks: buildLinksFromStages(stages), intervened };
    }
  }

  const geoLimited = Boolean(site?.geoChecksUsIp && !goingToUsProxy);
  pushStage({
    id: 'dest-server-l7',
    deviceId: 'public-server',
    activeLayer: 'L7',
    phaseLabel: geoLimited
      ? `${site?.name ?? '目标服务器'} · 检测到日本 IP (${hopState.srcIp})`
      : '公网目标服务器 · L1→L7 完整拆封交付',
    title: geoLimited
      ? `直连抵达 ${site?.name} · 检测到日本出口 IP ${hopState.srcIp}（未走美国代理）`
      : `目标服务器 (${directTargetIp}:${intervention.dstPort}) 完成五层解封装`,
    detail: geoLimited
      ? `因为你未走美国代理（DIRECT 或关闭了 Clash TUN），目标服务器 L3 收到的源 IP 是你的日本东京公网 IP ${hopState.srcIp}，可切换为 PROXY + TUN 对比变化！`
      : '目标服务器依次校验并剥离 L2→L3→L4，最终把应用数据交给 L7 Web 服务处理。',
    whereNow: `${site?.name ?? '公网目标服务器'} (${directTargetIp}) · L7 应用层`,
    operator: `${site?.name ?? 'Nginx / HTTPS'} Web 服务进程 (:${intervention.dstPort})`,
    nextDestination: `已完成直连交付，准备封装响应原路返回「${sourceLabel}」`,
    encapsulationAction: geoLimited
      ? `直连抵达 · 源 IP=${hopState.srcIp} (日本)`
      : '逐层剥离 L2→L3→L4 · 交付 [ L7 核心 ]',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: walkDirect.lastFrame,
    tone: geoLimited ? 'amber' : 'emerald',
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
 * Generates wire-level byte-by-byte provenance for ANY 3D lifecycle stage across all 13 built-in
 * devices AND user-added custom PCs/Switches/Routers: explicitly explains WHO stamped/rewrote
 * each byte range, its hex bytes, whether it was mutated at THIS exact hop, and WHAT PURPOSE it serves!
 */
export function getByteProvenanceList(
  stage: LifecycleStage3D,
  sourceApp: 'antigravity' | 'chrome' = 'antigravity'
): ByteProvenanceItem[] {
  const appName = sourceApp === 'antigravity' ? 'Antigravity 软件' : 'Chrome 浏览器';
  const { frame, id: stageId, deviceId } = stage;
  const bytes = frame.bytes;
  const isRouter = deviceId === 'home-router';
  const isCustomRouter = deviceId.startsWith('custom-router');
  const isIsp = deviceId === 'isp-gateway';
  const isJpIxp = deviceId === 'jp-ixp';
  const isUsIxp = deviceId === 'us-ixp';
  const isWifiAp = deviceId === 'wifi-ap';
  const isOnt = deviceId === 'fiber-ont';
  const isSwitch = deviceId === 'lan-switch' || deviceId.startsWith('custom-switch');
  const isL2OnlyHop = isSwitch || isWifiAp || isOnt;
  const isL3TransitHop = isRouter || isCustomRouter || isIsp || isJpIxp || isUsIxp;
  const isUsProxy = deviceId === 'proxy-server';
  const isCdnEdge = deviceId === 'cdn-edge';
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
          stampedBy = '东京家庭主路由器 L2 网卡（剥离旧 LAN MAC → 重贴 WAN MAC）';
          stampBadge = '主路由重贴 L2';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isCustomRouter) {
          stampedBy = '自定义三层路由器 L2 接口（剥离下级 MAC → 重封下一跳 MAC）';
          stampBadge = '自定义路由重贴 L2';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isIsp) {
          stampedBy = '东京 NTT 汇聚网关 (AS4713) L2（替换为东京城域骨干 MAC）';
          stampBadge = 'NTT 改写 L2';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isJpIxp) {
          stampedBy = '日本千叶海缆出口 (AS2914) L2（封装跨太平洋海缆干线帧头）';
          stampBadge = '海缆出口改写 L2';
          stampTone = 'sky';
          changedAtThisHop = true;
        } else if (isUsIxp) {
          stampedBy = '洛杉矶 Equinix LA1 交换中心 L2（重封指向美国机房的 MAC）';
          stampBadge = 'LA1 改写 L2';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isUsProxy) {
          stampedBy = '美国代理节点物理网卡（重构发往 CDN / 目标机房的 L2 帧头）';
          stampBadge = '美代理重封 L2';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isCdnEdge) {
          stampedBy = 'CDN 边缘节点网卡（解封入站 L2 或重封回源机房内网 MAC）';
          stampBadge = 'CDN 边缘 L2';
          stampTone = 'sky';
          changedAtThisHop = true;
        } else if (isWifiAp) {
          stampedBy = '客厅 Wi-Fi 6 AP（将 802.11ax 无线帧头桥接为 802.3 以太网帧头，保留源/目的 MAC）';
          stampBadge = 'AP 无线转有线';
          stampTone = 'teal';
          changedAtThisHop = true;
        } else if (isOnt) {
          stampedBy = 'NTT GE-PON 光猫（二层光电透传，以太网 MAC 字节保持原样不动）';
          stampBadge = '光猫光电透传';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else if (isSwitch) {
          stampedBy = '电脑物理网卡加装 · 交换机只读取 Dst MAC 查 CAM 端口表，绝不改写！';
          stampBadge = '交换机只读不改';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else {
          stampedBy = '本机物理网卡驱动 (Wi-Fi 6E / Ethernet) + ARP 表';
          stampBadge = '本机网卡贴 L2';
          stampTone = 'teal';
          changedAtThisHop = stageId === 'pc-l2-wifi' || stageId === 'pc-l2-eth';
        }
        if (field.id === 'l2.dstMac') {
          purpose =
            '决定「当前这一跳」物理链路的直接接收设备 MAC（仅在相邻两台三层节点间有效，每经过一次 L3 路由器都会彻底重写）。';
        } else if (field.id === 'l2.srcMac') {
          purpose =
            '标明当前发出数据帧的物理网卡硬件地址；局域网交换机靠这 6 字节自动学习 MAC-端口映射表。';
        } else {
          const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.srcIp.includes(':');
          purpose = isV6Frame
            ? '2 字节协议类型标识（0x86DD = IPv6），告诉接收方网卡：拆掉这 14 字节外壳后应交给 IPv6 引擎处理。'
            : '2 字节协议类型标识（0x0800 = IPv4），告诉接收方网卡：拆掉这 14 字节外壳后应交给 IPv4 引擎处理。';
        }
        break;
      }

      case 'l3.verIhl': {
        const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.srcIp.includes(':');
        if (isV6Frame) {
          stampedBy = '用户电脑 OS 内核 IPv6 协议栈 (RFC 8200)';
          stampBadge = 'IPv6 定长 40B 首部';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'ipv6-pc-l3';
          purpose =
            '前 4 字节包含 Version=6 (0x6) + 流量类别 + 20 位 Flow Label；IPv6 首部固定为 40 字节，极大简化了路由器硬件解析。';
          break;
        }
        stampedBy = isUsProxy
          ? '美国代理服务器内核 IPv4 栈（发起新连接重封）'
          : isClashStage
            ? 'Clash 出站 Socket 经 OS 内核 IPv4 栈封装'
            : '用户电脑 OS 内核 IPv4 协议栈';
        stampBadge = frame.draft.hasEthernet ? 'OS 写 IPv4 头' : 'TUN 裸包起点 0x45';
        stampTone = 'sky';
        changedAtThisHop = stageId === 'pc-l3-route' || isClashStage || isUsProxy;
        purpose = frame.draft.hasEthernet
          ? '首字节 0x45 表示 IPv4 (4) 且首部固定 20 字节 (5×4B)，解析器据此确定 L4 头部从哪里开始。'
          : '在 Clash TUN 虚拟网卡中无 L2 帧头，0x45 直接位于第 0 字节！这是区分 TUN 三层裸包与普通以太网帧的铁证。';
        break;
      }

      case 'l3.totalLen': {
        const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.srcIp.includes(':');
        if (isV6Frame) {
          stampedBy = 'OS 内核 IPv6 协议栈';
          stampBadge = 'IPv6 净荷长度';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'ipv6-pc-l3';
          purpose = '标明 IPv6 40 字节固定首部之后的 L4 + L7 净荷长度（不含 40B 首部自身）。';
          break;
        }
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
          stampedBy = '东京家庭主路由器 L3 路由芯片（本跳执行 TTL 减 1）';
          stampBadge = '主路由 TTL-1';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isCustomRouter) {
          stampedBy = '自定义三层路由器 L3 引擎（本跳额外执行一次 TTL 减 1）';
          stampBadge = '自定义路由 TTL-1';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isIsp) {
          stampedBy = '东京 NTT 汇聚网关 (AS4713) L3（本跳执行 TTL 减 1）';
          stampBadge = 'NTT BNG TTL-1';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isJpIxp) {
          stampedBy = '千叶国际海缆出口 (AS2914) L3（跨洋前再执行 TTL 减 1）';
          stampBadge = '千叶海缆 TTL-1';
          stampTone = 'sky';
          changedAtThisHop = true;
        } else if (isUsIxp) {
          stampedBy = '洛杉矶 Equinix LA1 交换中心 L3（美西落地交接 TTL 减 1）';
          stampBadge = 'LA1 IXP TTL-1';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isL2OnlyHop) {
          stampedBy = '纯二层设备 (AP / 交换机 / 光猫) 看不懂 L3，TTL 纹丝不动！';
          stampBadge = 'L2 设备不改 TTL';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else if (isUsProxy) {
          stampedBy = '美国代理服务器重建全新出站 IPv4 连接（重置 TTL=64）';
          stampBadge = '美代理重置 TTL';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isCdnEdge) {
          stampedBy = 'CDN 边缘节点接收或转发（TTL 减 1 / 终结连接）';
          stampBadge = 'CDN 边缘 TTL';
          stampTone = 'sky';
          changedAtThisHop = true;
        } else {
          stampedBy = 'OS 内核 IPv4 协议栈（写入初始跳数上限）';
          stampBadge = '内核置初始 TTL';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'pc-l3-route';
        }
        purpose =
          '路由防环路生命计数器：每经过一台 L3 路由器就减 1（L2 交换机/AP/光猫不减），归零立刻丢包并回发 ICMP Time Exceeded。';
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
          stampedBy = '东京家庭主路由器（因修改了 TTL 与 SNAT 源 IP，必须重算 RFC 1071）';
          stampBadge = '主路由重算校验';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isCustomRouter || isIsp || isJpIxp || isUsIxp) {
          stampedBy = `${stage.whereNow.split('·')[0].trim()}（因 TTL 减 1，本跳必须重算 RFC 1071）`;
          stampBadge = 'L3 重算校验';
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
        const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.srcIp.includes(':');
        if (isV6Frame) {
          stampedBy = `本机全球公网 IPv6 (${frame.draft.srcIp}) · 经家庭路由与运营商全程零 NAT 改写！`;
          stampBadge = 'IPv6 全球单播 · 零 NAT';
          stampTone = 'emerald';
          changedAtThisHop = stageId === 'ipv6-pc-l3';
          purpose =
            '16 字节 (128-bit) 全球唯一公网单播地址：家庭设备直接可路由，彻底摆脱 IPv4 双层 NAT/CGNAT 束缚！';
          break;
        }
        if (frame.draft.srcIp.startsWith('100.64.88.')) {
          stampedBy = `Tailscale 虚拟网卡 tailscale0（WireGuard 组网固定 IP ${frame.draft.srcIp}）`;
          stampBadge = 'Tailscale 组网 IP';
          stampTone = 'teal';
          changedAtThisHop = stageId === 'ts-pc-l3-lpm' || stageId === 'ts-peer-deliver';
        } else if (frame.draft.srcIp.startsWith('100.64.')) {
          stampedBy = `家庭主路由第一层 NAT/PAT（已改写为运营商 CGNAT 私有地址 ${frame.draft.srcIp}）`;
          stampBadge = '一层 PAT → 100.64.x.x';
          stampTone = 'amber';
          changedAtThisHop = isRouter;
        } else if (stageId.includes('cgnat-hop-isp') || stageId === 'frp-out-isp' || stageId === 'ts-isp-cgnat' || stageId === 'ng-out-isp') {
          stampedBy = `NTT 运营商第二层 CGNAT（已将 100.64 再次转换为共享公网 IP ${frame.draft.srcIp}）`;
          stampBadge = '二层 CGNAT 改写';
          stampTone = 'rose';
          changedAtThisHop = true;
        } else if (isUsProxy || isGeminiDest || (isCdnEdge && frame.draft.srcIp === '45.77.120.88')) {
          stampedBy = '美国洛杉矶代理/中转节点（公网出口 IP 45.77.120.88）';
          stampBadge = '公网节点源 IP';
          stampTone = 'violet';
          changedAtThisHop = isUsProxy;
        } else if (isRouter || isIsp || isJpIxp || isUsIxp || isOnt) {
          stampedBy = `东京家庭主路由器 / 运营商 SNAT/NAT 模块（当前源 IP ${frame.draft.srcIp}）`;
          stampBadge = isRouter ? '主路由 SNAT 改写' : '携带出口公网 IP';
          stampTone = 'amber';
          changedAtThisHop = isRouter;
        } else if (isCustomRouter) {
          stampedBy = `自定义三层路由器（当前源 IP ${frame.draft.srcIp}）`;
          stampBadge = '自定义路由源 IP';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isClashStage || stageId === 'pc-l2-wifi') {
          stampedBy = `Clash 防环路出站 Socket（绑定物理网卡 IP ${frame.draft.srcIp}）`;
          stampBadge = 'Clash 绑定物理 IP';
          stampTone = 'violet';
          changedAtThisHop = isClashStage;
        } else {
          stampedBy = `OS 内核依据出站网卡填写本机源 IP（当前 ${frame.draft.srcIp}）`;
          stampBadge = '本机源 IP';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'pc-l3-route';
        }
        purpose =
          '4 字节发送方身份标识：决定回程数据包发给谁，也是 CDN / Google Gemini 判断你位于「美国」还是「日本」的关键依据！';
        break;
      }

      case 'l3.dstIp': {
        const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.dstIp.includes(':');
        if (isV6Frame) {
          stampedBy = `DNS AAAA 记录解析出的 128 位目标公网 IPv6 (${frame.draft.dstIp})`;
          stampBadge = 'IPv6 目的地址';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'ipv6-pc-l3';
          purpose =
            '16 字节 (128-bit) IPv6 全网路由地址：沿途每台三层 IPv6 路由器按 128 位最长前缀匹配 (LPM) 查表直达目标！';
          break;
        }
        if (
          stageId === 'frp-in-isp-dnat' ||
          stageId === 'frp-in-router-dnat' ||
          stageId === 'ng-in-isp-dnat' ||
          stageId === 'ng-in-router-dnat'
        ) {
          stampedBy =
            stageId.includes('isp-dnat')
              ? `运营商 CGNAT 查反向状态表执行 DNAT（目的改为你家路由 WAN ${frame.draft.dstIp}）`
              : `家庭主路由查 Conntrack 状态表执行 DNAT（目的还原为内网主机 ${frame.draft.dstIp}）`;
          stampBadge = '反向穿透 DNAT 改写';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (frame.draft.dstIp.startsWith('100.64.88.')) {
          stampedBy = `Tailscale MagicDNS 解析出的远端组网虚拟 IP (${frame.draft.dstIp} · 命中 /10 路由)`;
          stampBadge = 'Tailscale 目标 IP';
          stampTone = 'teal';
          changedAtThisHop = stageId === 'ts-pc-l3-lpm';
        } else if (isUsProxy || isGeminiDest || (isCdnEdge && frame.draft.srcIp === '45.77.120.88')) {
          stampedBy = `美国代理节点本地无污染 DNS 解析（填入目标真实 IP ${frame.draft.dstIp}）`;
          stampBadge = '美代理填目标 IP';
          stampTone = 'emerald';
          changedAtThisHop = isUsProxy;
        } else if (isClashStage || (isProxyEncrypted && !stageId.startsWith('pc-l7') && !stageId.startsWith('frp-'))) {
          stampedBy = `Clash 核心规则引擎（把 Fake-IP 改写为美国出口节点 ${frame.draft.dstIp}）`;
          stampBadge = 'Clash 改写为美节点';
          stampTone = 'violet';
          changedAtThisHop = isClashStage;
        } else if (frame.draft.dstIp.startsWith('198.18.')) {
          stampedBy = 'Clash 内置 Fake-IP DNS（0ms 签发假地址 198.18.0.x 引流进 TUN）';
          stampBadge = 'Clash Fake-IP';
          stampTone = 'violet';
          changedAtThisHop = stageId === 'pc-l3-route';
        } else {
          stampedBy = `${appName} 解析目标后由 OS 内核写入目的 IP (${frame.draft.dstIp})`;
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
        if (isL3TransitHop || isL2OnlyHop) {
          stampedBy = '本机/代理 L4 写入 · 中间 AP、交换机、光猫与各级路由器绝不拆封 L4，原样密封透传！';
          stampBadge = '沿途设备未动 L4';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else if (isUsProxy) {
          stampedBy = '美国代理服务器内核 TCP 栈（向目标/CDN 建立全新外层 TCP 443 连接）';
          stampBadge = '美代理新建 TCP';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isCdnEdge) {
          stampedBy = 'CDN 边缘节点 TCP/TLS 终结与回源连接池';
          stampBadge = 'CDN 边缘 L4';
          stampTone = 'sky';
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
        if (isL3TransitHop || isL2OnlyHop) {
          stampedBy = isProxyEncrypted
            ? 'Clash AEAD 密文载荷 · 沿途路由器、NTT、海缆与美西 IXP 均完全看不懂且不拆封！'
            : `${appName} 业务载荷 · 沿途二/三层设备绝不拆封 L7，原样透传`;
          stampBadge = isProxyEncrypted ? 'AEAD 密文·沿途盲视' : 'L7 原样密封透传';
          stampTone = isProxyEncrypted ? 'violet' : 'emerald';
          changedAtThisHop = false;
        } else if (isClashStage && isProxyEncrypted) {
          stampedBy = `Clash 核心代理引擎（把 ${appName} 的原始请求加密打包进 TLS+AEAD 隧道）`;
          stampBadge = 'Clash 加密隧道载荷';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isUsProxy) {
          stampedBy = '美国代理服务端（解开日本密文，还原纯正 TLS ClientHello 发往目标/CDN）';
          stampBadge = '美代理还原 L7 载荷';
          stampTone = 'emerald';
          changedAtThisHop = true;
        } else if (isCdnEdge) {
          stampedBy =
            stageId === 'cdn-edge-l7-hit'
              ? 'CDN 边缘节点直接拆封 L7 并命中本地缓存返回响应 (X-Cache: HIT)'
              : 'CDN 边缘节点检查缓存未命中 (MISS) / 动态请求，透传回源站';
          stampBadge = stageId === 'cdn-edge-l7-hit' ? 'CDN 缓存直接命中' : 'CDN 回源透传';
          stampTone = stageId === 'cdn-edge-l7-hit' ? 'emerald' : 'sky';
          changedAtThisHop = true;
        } else if (isGeminiDest) {
          stampedBy = `${appName} 构造的原始请求，由源站服务器 L7 最终解封读取`;
          stampBadge = '源站读取 L7';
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


