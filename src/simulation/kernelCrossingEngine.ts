import type { MultiOverlayTarget, Scenario3DId } from './lifecycle3d/types';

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

export const KERNEL_MODE_META: Array<{
  id: KernelCrossingModeId;
  label: string;
  shortLabel: string;
  shapeHint: string;
}> = [
  { id: 'direct', label: '普通直连', shortLabel: '直连', shapeHint: '单次下穿' },
  { id: 'system_proxy', label: '系统代理 :7890', shortLabel: '系统代理', shapeHint: 'lo 环回接力' },
  { id: 'clash_tun', label: 'Clash TUN 模式', shortLabel: 'Clash TUN', shapeHint: 'U 型二进宫' },
  { id: 'ngrok_reverse', label: 'ngrok 反向穿透', shortLabel: 'ngrok 穿透', shapeHint: '倒 U 两次上穿' },
  { id: 'all_on_conflict', label: '全开叠加冲突', shortLabel: '全开叠加', shapeHint: '多网卡路由仲裁' },
];

export const KERNEL_NODES: Record<KernelNodeId, KernelNodeSpec> = {
  // Stratum 1: User Space (y = 82)
  app: {
    id: 'app',
    stratum: 'user',
    title: 'Antigravity / 浏览器',
    subtitle: '业务应用进程',
    x: 168,
    y: 82,
    w: 146,
    h: 72,
  },
  clash: {
    id: 'clash',
    stratum: 'user',
    title: 'Clash (Mihomo)',
    subtitle: '规则引擎 · 用户态栈',
    x: 356,
    y: 82,
    w: 178,
    h: 72,
  },
  tailscale: {
    id: 'tailscale',
    stratum: 'user',
    title: 'Tailscale',
    subtitle: 'WireGuard 组网',
    x: 540,
    y: 82,
    w: 142,
    h: 72,
  },
  ngrok: {
    id: 'ngrok',
    stratum: 'user',
    title: 'ngrok Agent',
    subtitle: '反向隧道客户端',
    x: 698,
    y: 82,
    w: 132,
    h: 72,
  },
  local_srv: {
    id: 'local_srv',
    stratum: 'user',
    title: '本机服务 :3000',
    subtitle: 'localhost Web',
    x: 842,
    y: 82,
    w: 118,
    h: 72,
  },

  // Stratum 2: Kernel Space (Row A y = 246, Row B y = 338)
  k_socket: {
    id: 'k_socket',
    stratum: 'kernel',
    title: 'TCP/UDP 协议栈',
    subtitle: 'Socket 缓冲区',
    x: 168,
    y: 246,
    w: 146,
    h: 60,
  },
  k_route: {
    id: 'k_route',
    stratum: 'kernel',
    title: '内核路由表 (FIB / LPM)',
    subtitle: '策略路由 · fwmark 检查',
    x: 432,
    y: 246,
    w: 222,
    h: 60,
  },
  k_lo: {
    id: 'k_lo',
    stratum: 'kernel',
    title: '环回接口 lo',
    subtitle: '127.0.0.1 零出网',
    x: 770,
    y: 246,
    w: 166,
    h: 60,
  },
  k_utun: {
    id: 'k_utun',
    stratum: 'kernel',
    title: '虚拟网卡 utun99',
    subtitle: '0.0.0.0/1 + 128/1',
    x: 288,
    y: 338,
    w: 168,
    h: 56,
  },
  k_tailscale0: {
    id: 'k_tailscale0',
    stratum: 'kernel',
    title: '虚拟网卡 tailscale0',
    subtitle: '100.64.0.0/10',
    x: 496,
    y: 338,
    w: 168,
    h: 56,
  },
  k_arp: {
    id: 'k_arp',
    stratum: 'kernel',
    title: 'ARP 表与发包队列',
    subtitle: '封装 14B L2 以太网帧',
    x: 742,
    y: 338,
    w: 196,
    h: 56,
  },

  // Stratum 3: Hardware NICs (y = 448)
  nic_wifi: {
    id: 'nic_wifi',
    stratum: 'hardware',
    title: 'Wi-Fi 6E 物理网卡 (wlan0)',
    subtitle: '192.168.1.105 · 默认外网 /0',
    x: 316,
    y: 448,
    w: 246,
    h: 54,
  },
  nic_eth: {
    id: 'nic_eth',
    stratum: 'hardware',
    title: '千兆有线网卡 (eth0)',
    subtitle: '192.168.50.100 · 纯净内网 /24',
    x: 684,
    y: 448,
    w: 246,
    h: 54,
  },
};

export function createDefaultKernelOptions(): KernelCrossingOptions {
  return {
    mode: 'clash_tun',
    antiLoopEnabled: true,
    fakeIpEnabled: true,
    appHonorsSystemProxy: true,
    overlayTarget: 'tailscale',
    clashBypassOverlays: true,
    directLanTarget: false,
  };
}

/**
 * Pure simulation of OS Kernel Space <-> User Space packet crossings inside a single host.
 * Produces deterministic steps, crossing counts, sk_buff metadata, Fake-IP ledger state,
 * and route-table verdicts.
 */
export function buildKernelCrossingPlan(options: KernelCrossingOptions): KernelCrossingPlan {
  const steps: KernelCrossingStep[] = [];
  let dataCrossings = 0;
  let controlCrossings = 0;

  const pushStep = (
    step: Omit<KernelCrossingStep, 'skBuff'> & {
      skBuff: Omit<SkBuffMetadata, 'crossingsSoFar'>;
    }
  ) => {
    if (step.crossesBoundary) {
      if (step.plane === 'control') controlCrossings += 1;
      else dataCrossings += 1;
    }
    steps.push({
      ...step,
      skBuff: {
        ...step.skBuff,
        crossingsSoFar: step.plane === 'control' ? controlCrossings : dataCrossings,
      },
    });
  };

  let fakeIpLedger: FakeIpLedgerEntry | null = null;
  let hasRoutingLoop = false;
  let mtuWarning = false;
  let modeTitle = '';
  let trajectoryShapeLabel = '';
  let summary = '';
  let verdictTone: KernelCrossingPlan['verdictTone'] = 'sky';
  let verdictTitle = '';
  let verdictDetail = '';
  let routeTable: KernelRouteRow[] = [];

  if (options.mode === 'direct') {
    const isLan = Boolean(options.directLanTarget);
    const outNic: KernelNodeId = isLan ? 'nic_eth' : 'nic_wifi';
    const outIfName = isLan ? 'eth0' : 'wlan0';
    const dstLabel = isLan ? '192.168.50.10:445 (家庭 NAS)' : '110.242.68.66:443 (baidu.com)';
    const matchedPrefix = isLan ? '192.168.50.0/24' : '0.0.0.0/0';

    modeTitle = isLan ? '普通直连（有线内网 NAS）' : '普通直连（Wi-Fi 公网）';
    trajectoryShapeLabel = '单次下穿（直线出站）';
    summary = isLan
      ? '应用发包仅穿越系统调用边界 1 次，内核通过 /24 直连路由直接走有线网卡出站，零代理开销。'
      : '应用发包仅穿越系统调用边界 1 次，内核经默认路由 0.0.0.0/0 直接交给 Wi-Fi 物理网卡发出。';
    verdictTone = 'emerald';
    verdictTitle = '单次跨态直出 · 最低拷贝开销';
    verdictDetail = `仅发生 1 次用户态→内核态系统调用（send），内核直接查 ${matchedPrefix} 从 ${outIfName} 发出，无用户态二次回流。`;

    routeTable = [
      {
        prefix: '192.168.50.0/24',
        maskBits: 24,
        outIf: 'eth0',
        owner: '有线直连网段',
        status: isLan ? 'matched' : 'idle',
      },
      {
        prefix: '0.0.0.0/0',
        maskBits: 0,
        outIf: 'wlan0',
        owner: 'Wi-Fi 默认网关',
        status: isLan ? 'idle' : 'matched',
      },
    ];

    pushStep({
      id: 'dir-1',
      plane: 'data',
      from: 'app',
      to: 'k_socket',
      crossesBoundary: true,
      direction: 'down',
      gateLabel: 'send() 系统调用',
      title: '应用调用 Socket send() 下穿进入内核',
      detail: `进程将发往 ${dstLabel} 的明文/TLS 载荷写入内核 Socket 发送缓冲区。`,
      tone: 'sky',
      skBuff: {
        inIf: 'app-fd',
        outIf: 'pending',
        markLabel: '无标记 (0x0)',
        markSafe: true,
        payloadState: 'L7 业务载荷 + L4 TCP',
        packetBytes: 1280,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'dir-2',
      plane: 'data',
      from: 'k_socket',
      to: 'k_route',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: 'IP 路由表 LPM',
      title: `内核查路由表命中 ${matchedPrefix}`,
      detail: `最长前缀匹配选定出口 ${outIfName}，封装 20B IPv4 头部（TTL=64）。`,
      tone: 'sky',
      matchedRouteRule: matchedPrefix,
      skBuff: {
        inIf: 'local',
        outIf: outIfName,
        markLabel: '无标记 (0x0)',
        markSafe: true,
        payloadState: 'IPv4 + TCP + 载荷',
        packetBytes: 1300,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'dir-3',
      plane: 'data',
      from: 'k_route',
      to: 'k_arp',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: 'ARP 查 MAC',
      title: '内核封装 14B 以太网帧头并入队',
      detail: '查询邻居 ARP 表写入下一跳 MAC 地址，送入网卡驱动 Ring Buffer。',
      tone: 'teal',
      skBuff: {
        inIf: 'local',
        outIf: outIfName,
        markLabel: '无标记 (0x0)',
        markSafe: true,
        payloadState: '14B Eth + IPv4 + TCP',
        packetBytes: 1314,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'dir-4',
      plane: 'data',
      from: 'k_arp',
      to: outNic,
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: 'DMA 物理发送',
      title: `经 ${isLan ? '千兆有线网卡' : 'Wi-Fi 6E 物理网卡'} 发出电/射频信号`,
      detail: '全程只在内核内流转一次即出网，用户态↔内核态仅穿越 1 次。',
      tone: 'emerald',
      skBuff: {
        inIf: 'local',
        outIf: outIfName,
        markLabel: '无标记 (0x0)',
        markSafe: true,
        payloadState: '完整 L2 帧上物理介质',
        packetBytes: 1314,
        mtuLimit: 1500,
      },
    });
  } else if (options.mode === 'system_proxy') {
    if (options.appHonorsSystemProxy) {
      modeTitle = '系统代理模式（127.0.0.1:7890 · 浏览器遵守代理）';
      trajectoryShapeLabel = '环回 lo 接力（0 次 TUN）';
      summary =
        '系统路由表未被修改；浏览器主动连向 127.0.0.1:7890，经内核环回接口 lo 交给 Clash，再由 Clash 建新连接出站。';
      verdictTone = 'sky';
      verdictTitle = '纯应用层 Socket 接力 · 无需防环路标记';
      verdictDetail =
        '因为没有 0.0.0.0/1 虚拟网卡劫持路由表，Clash 新建外层连接时直接走默认路由 wlan0，不会出现 TUN 环路；但前提是应用愿意读代理设置。';

      routeTable = [
        {
          prefix: '127.0.0.0/8',
          maskBits: 8,
          outIf: 'lo',
          owner: '本机环回接口',
          status: 'matched',
        },
        {
          prefix: '0.0.0.0/0',
          maskBits: 0,
          outIf: 'wlan0',
          owner: 'Wi-Fi 默认网关',
          status: 'matched',
        },
      ];

      pushStep({
        id: 'sp-1',
        plane: 'data',
        from: 'app',
        to: 'k_socket',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: 'connect(127.0.0.1:7890)',
        title: '浏览器读取系统代理，连接本机 :7890',
        detail: '发送 HTTP CONNECT gemini.google.com:443，目标 IP 是 127.0.0.1 而非真实服务器。',
        tone: 'sky',
        skBuff: {
          inIf: 'app-fd',
          outIf: 'lo',
          markLabel: '无需免检标记',
          markSafe: true,
          payloadState: 'HTTP CONNECT 代理握手',
          packetBytes: 640,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'sp-2',
        plane: 'data',
        from: 'k_socket',
        to: 'k_lo',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '127.0.0.0/8 → lo',
        title: '内核识别本机环回地址，转入 lo 队列',
        detail: '流量不碰物理网卡，直接在内核内存中转交给监听 :7890 的 Socket。',
        tone: 'teal',
        matchedRouteRule: '127.0.0.0/8',
        skBuff: {
          inIf: 'lo',
          outIf: 'lo',
          markLabel: '无需免检标记',
          markSafe: true,
          payloadState: '本机环回 TCP 流',
          packetBytes: 640,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'sp-3',
        plane: 'data',
        from: 'k_lo',
        to: 'clash',
        crossesBoundary: true,
        direction: 'up',
        gateLabel: 'recv(:7890) 上穿',
        title: 'Clash 在用户态读取代理请求并分流加密',
        detail: '直接从 CONNECT 报文拿到域名 gemini.google.com，无需 Fake-IP 即可匹配 PROXY 并封装 AEAD。',
        tone: 'indigo',
        skBuff: {
          inIf: 'lo',
          outIf: 'clash-user',
          markLabel: '用户态规则分流',
          markSafe: true,
          payloadState: '明文域名 → AEAD 加密隧道',
          packetBytes: 712,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'sp-4',
        plane: 'data',
        from: 'clash',
        to: 'k_route',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: '外层 Socket send()',
        title: 'Clash 新建外层连接发往美西节点 45.77.120.88',
        detail: '系统路由表无 0/1 劫持规则，直接命中默认路由 0.0.0.0/0 → wlan0。',
        tone: 'indigo',
        matchedRouteRule: '0.0.0.0/0',
        skBuff: {
          inIf: 'clash-fd',
          outIf: 'wlan0',
          markLabel: '路由表干净 (无 TUN)',
          markSafe: true,
          payloadState: 'AEAD 密文 + 外层 TCP/IP',
          packetBytes: 752,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'sp-5',
        plane: 'data',
        from: 'k_route',
        to: 'k_arp',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: 'ARP + 14B Eth',
        title: '内核封装以太网帧准备发往家庭路由器',
        detail: '目的 IP 为美国代理节点，目的 MAC 为家庭路由器 LAN 口。',
        tone: 'teal',
        skBuff: {
          inIf: 'local',
          outIf: 'wlan0',
          markLabel: '路由表干净',
          markSafe: true,
          payloadState: '14B Eth + 外层 IP + AEAD',
          packetBytes: 766,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'sp-6',
        plane: 'data',
        from: 'k_arp',
        to: 'nic_wifi',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '物理出站',
        title: '经 Wi-Fi 6E 发出加密代理隧道包',
        detail: '共穿越用户态↔内核态 3 次，全程不经过 TUN 虚拟网卡。',
        tone: 'emerald',
        skBuff: {
          inIf: 'local',
          outIf: 'wlan0',
          markLabel: '安全出站',
          markSafe: true,
          payloadState: '14B Eth + 外层 IP + AEAD',
          packetBytes: 766,
          mtuLimit: 1500,
        },
      });
    } else {
      modeTitle = '系统代理模式（终端/游戏忽略代理 → 直接绕过泄露）';
      trajectoryShapeLabel = '绕开 Clash 直线漏出';
      summary =
        '系统代理只是“口头通知”：终端 CLI、游戏或 UWP 应用不读取代理环境变量，数据包直接绕过 Clash 掉进物理网卡！';
      verdictTone = 'amber';
      verdictTitle = '代理绕过警告 · 这就是必须开 TUN 的原因';
      verdictDetail =
        '由于内核路由表里没有 0.0.0.0/1 虚拟网卡强行拦截，不遵守系统代理的程序会直接直连公网，导致连不上或真实 IP 泄露。';

      routeTable = [
        {
          prefix: '127.0.0.0/8',
          maskBits: 8,
          outIf: 'lo',
          owner: '本机环回（未被访问）',
          status: 'idle',
        },
        {
          prefix: '0.0.0.0/0',
          maskBits: 0,
          outIf: 'wlan0',
          owner: 'Wi-Fi 默认网关（直连漏出）',
          status: 'matched',
        },
      ];

      pushStep({
        id: 'spb-1',
        plane: 'data',
        from: 'app',
        to: 'k_socket',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: '直连目标 IP (忽略 :7890)',
        title: '终端 / 游戏进程忽略系统代理直接发包',
        detail: '进程根本不读 HTTP_PROXY，直接对目标公网 IP 发起 connect/send。',
        tone: 'amber',
        skBuff: {
          inIf: 'cli-fd',
          outIf: 'pending',
          markLabel: '绕过代理',
          markSafe: false,
          payloadState: '直连明文目标 (未加密代理)',
          packetBytes: 1200,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'spb-2',
        plane: 'data',
        from: 'k_socket',
        to: 'k_route',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '命中 0.0.0.0/0',
        title: '内核路由表无 TUN 拦截，直接走默认路由',
        detail: 'Clash 虽在旁边监听 :7890，但这个包根本不路过 lo，Clash 对此一无所知。',
        tone: 'amber',
        matchedRouteRule: '0.0.0.0/0',
        skBuff: {
          inIf: 'local',
          outIf: 'wlan0',
          markLabel: 'Clash 完全未感知',
          markSafe: false,
          payloadState: '直连 IPv4 + TCP/UDP',
          packetBytes: 1220,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'spb-3',
        plane: 'data',
        from: 'k_route',
        to: 'k_arp',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '封装直连帧',
        title: '直接封装以太网帧送往物理网卡',
        detail: '若要强制接管所有进程流量，必须切换为 TUN 虚拟网卡模式。',
        tone: 'amber',
        skBuff: {
          inIf: 'local',
          outIf: 'wlan0',
          markLabel: '已绕过代理',
          markSafe: false,
          payloadState: '14B Eth + 直连 IPv4',
          packetBytes: 1234,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'spb-4',
        plane: 'data',
        from: 'k_arp',
        to: 'nic_wifi',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '直连漏出',
        title: '流量绕开 Clash 直接从 Wi-Fi 网卡流出',
        detail: '仅 1 次下穿；切换到「Clash TUN 模式」即可在内核层强制收口。',
        tone: 'amber',
        skBuff: {
          inIf: 'local',
          outIf: 'wlan0',
          markLabel: '直连泄露',
          markSafe: false,
          payloadState: '14B Eth + 直连 IPv4',
          packetBytes: 1234,
          mtuLimit: 1500,
        },
      });
    }
  } else if (options.mode === 'clash_tun') {
    const safeLoop = options.antiLoopEnabled;
    hasRoutingLoop = !safeLoop;
    mtuWarning = !safeLoop;
    fakeIpLedger = options.fakeIpEnabled
      ? {
          fakeIp: '198.18.0.11',
          domain: 'gemini.google.com',
          status: 'resolved',
        }
      : null;

    modeTitle = safeLoop
      ? 'Clash TUN 模式（U 型二进宫 · 防环路生效）'
      : 'Clash TUN 模式（已拔掉防环路开关 · 死循环爆发！）';
    trajectoryShapeLabel = safeLoop ? 'U 型二进宫（3 次数据面跨态）' : '闭合死循环漩涡（无限重进 TUN）';
    summary = safeLoop
      ? '原包下穿命中 0.0.0.0/1 经 utun99 拐弯上穿给 Clash；Clash 加密后贴上免检通行证再次下穿，跳过 utun99 直出物理网卡。'
      : '移除 SO_BINDTODEVICE / fwmark 后，Clash 发出的外层加密包再次命中 0.0.0.0/1 掉回 utun99，不断套壳膨胀超过 1500B MTU！';
    verdictTone = safeLoop ? 'emerald' : 'rose';
    verdictTitle = safeLoop
      ? '免检通行证放行 · U 型二进宫安全闭环'
      : '致命路由死循环！外层包被 utun99 反复吞噬';
    verdictDetail = safeLoop
      ? '第一遍走 utun99 上穿用户态（纯 L3 裸包）；第二遍带 fwmark / SO_BINDTODEVICE 绕过 0/1 路由直出 wlan0，彻底避免自我吞噬。'
      : '缺少免检标记时，Clash 自己发往 45.77.120.88 的包同样被 0.0.0.0/1 劫持回 utun99：包长 1340B → 1468B → 1596B (>1500B MTU) 导致 CPU 飙升与丢包。';

    routeTable = [
      {
        prefix: 'fwmark / bound_if=wlan0',
        maskBits: 32,
        outIf: 'wlan0',
        owner: '策略路由免检通行证',
        status: safeLoop ? 'bypassed' : 'idle',
      },
      {
        prefix: '0.0.0.0/1 + 128.0.0.0/1',
        maskBits: 1,
        outIf: 'utun99',
        owner: 'Clash TUN 全局接管',
        status: safeLoop ? 'matched' : 'loop_trap',
      },
      {
        prefix: '0.0.0.0/0',
        maskBits: 0,
        outIf: 'wlan0',
        owner: 'Wi-Fi 默认网关',
        status: safeLoop ? 'matched' : 'idle',
      },
    ];

    if (options.fakeIpEnabled) {
      pushStep({
        id: 'tun-c1',
        plane: 'control',
        from: 'app',
        to: 'k_socket',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: 'DNS 查询 UDP:53',
        title: '[控制面] 应用查询 gemini.google.com 的 IP',
        detail: '发包前先发 DNS 请求，下穿内核准备解析目标域名。',
        tone: 'teal',
        skBuff: {
          inIf: 'app-dns',
          outIf: 'clash-dns',
          markLabel: '控制面 DNS',
          markSafe: true,
          payloadState: 'UDP:53 明文域名查询',
          packetBytes: 74,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'tun-c2',
        plane: 'control',
        from: 'k_socket',
        to: 'clash',
        crossesBoundary: true,
        direction: 'up',
        gateLabel: '0ms 签发 Fake-IP',
        title: '[控制面] Clash DNS 截获并写账本 198.18.0.11',
        detail: '不发外网 DNS，0ms 写入内存账本 198.18.0.11 ↔ gemini.google.com 并立刻返回假 IP 给应用。',
        tone: 'teal',
        writesFakeIpLedger: true,
        skBuff: {
          inIf: 'dns-hijack',
          outIf: 'app-dns',
          markLabel: '写入 Fake-IP 账本',
          markSafe: true,
          payloadState: 'DNS 应答: 198.18.0.11',
          packetBytes: 90,
          mtuLimit: 1500,
        },
      });
    }

    pushStep({
      id: 'tun-d1',
      plane: 'data',
      from: 'app',
      to: 'k_socket',
      crossesBoundary: true,
      direction: 'down',
      gateLabel: '第 1 次下穿 send()',
      title: `应用向 ${options.fakeIpEnabled ? '198.18.0.11 (假IP)' : '142.250.190.46'} 发起 HTTPS`,
      detail: '应用进程调用 Socket send()，把 TLS ClientHello 写入操作系统内核协议栈。',
      tone: 'sky',
      skBuff: {
        inIf: 'app-fd',
        outIf: 'pending',
        markLabel: '无标记 (0x0)',
        markSafe: true,
        payloadState: 'TLS 1.3 + L4 TCP',
        packetBytes: 1240,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'tun-d2',
      plane: 'data',
      from: 'k_socket',
      to: 'k_route',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: 'LPM: /1 胜过 /0',
      title: '内核路由表命中 0.0.0.0/1（掩码 /1 胜过默认 /0）',
      detail: '因为没有免检通行证，最长前缀匹配把数据包指向虚拟网卡 utun99。',
      tone: 'indigo',
      matchedRouteRule: '0.0.0.0/1 + 128.0.0.0/1',
      skBuff: {
        inIf: 'local',
        outIf: 'utun99',
        markLabel: '无标记 → 进 TUN',
        markSafe: true,
        payloadState: '纯 L3 裸 IPv4 包（无以太网头）',
        packetBytes: 1260,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'tun-d3',
      plane: 'data',
      from: 'k_route',
      to: 'k_utun',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: '送入 utun99 队列',
      title: '数据包进入 L3 虚拟网卡 utun99（不封装 MAC）',
      detail: 'utun99 是纯三层点对点字符设备，直接以 0x45 (IPv4) 开头，没有 14 字节 L2 帧头。',
      tone: 'indigo',
      skBuff: {
        inIf: 'local',
        outIf: 'utun99',
        markLabel: '无标记 (0x0)',
        markSafe: true,
        payloadState: '纯 L3 裸 IP 包 (0x45...)',
        packetBytes: 1260,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'tun-d4',
      plane: 'data',
      from: 'k_utun',
      to: 'clash',
      crossesBoundary: true,
      direction: 'up',
      gateLabel: '第 2 次跨态 /dev/net/tun read',
      title: 'U 型拐弯上穿回用户态！Clash 接管并还原域名',
      detail: options.fakeIpEnabled
        ? 'Clash 从 /dev/net/tun 读出裸包，查 Fake-IP 账本将 198.18.0.11 秒速还原为 gemini.google.com，匹配 PROXY 并封装 AEAD 密文。'
        : 'Clash 从 /dev/net/tun 读出裸包，嗅探 TLS SNI 提取 gemini.google.com，匹配 PROXY 并封装 AEAD 密文。',
      tone: 'indigo',
      readsFakeIpLedger: options.fakeIpEnabled,
      skBuff: {
        inIf: 'utun99',
        outIf: 'clash-user',
        markLabel: safeLoop ? '准备贴上 fwmark 通行证' : '未贴任何防环路标记！',
        markSafe: safeLoop,
        payloadState: '用户态协议栈重组 → AEAD 加密',
        packetBytes: 1340,
        mtuLimit: 1500,
      },
    });

    if (safeLoop) {
      pushStep({
        id: 'tun-d5',
        plane: 'data',
        from: 'clash',
        to: 'k_route',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: '第 3 次跨态 (携带免检通行证)',
        title: '二进宫下穿内核：携带 SO_BINDTODEVICE / fwmark 跳过 utun99',
        detail: 'Clash 给外层发往 45.77.120.88:443 的 Socket 贴上免检标记，内核策略路由直接放行到 wlan0！',
        tone: 'emerald',
        matchedRouteRule: 'fwmark / bound_if=wlan0',
        skBuff: {
          inIf: 'clash-fd',
          outIf: 'wlan0',
          markLabel: 'BYPASS_TUN (bound=wlan0)',
          markSafe: true,
          payloadState: '外层 IP + AEAD 密文隧道',
          packetBytes: 1380,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'tun-d6',
        plane: 'data',
        from: 'k_route',
        to: 'k_arp',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: 'ARP 封装 L2 帧',
        title: '内核封装 14B 以太网帧送往物理网卡队列',
        detail: '目的 MAC 填家庭路由器，源 IP 为本机 192.168.1.105，包长 1394B 安全低于 1500B MTU。',
        tone: 'teal',
        skBuff: {
          inIf: 'local',
          outIf: 'wlan0',
          markLabel: 'BYPASS_TUN (bound=wlan0)',
          markSafe: true,
          payloadState: '14B Eth + 外层 IP + AEAD',
          packetBytes: 1394,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'tun-d7',
        plane: 'data',
        from: 'k_arp',
        to: 'nic_wifi',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '安全出站',
        title: 'Wi-Fi 6E 发出外层加密隧道，二进宫顺利出网',
        detail: '数据面共穿越内核↔用户态 3 次，既实现全进程强制接管，又杜绝了自身死循环。',
        tone: 'emerald',
        skBuff: {
          inIf: 'local',
          outIf: 'wlan0',
          markLabel: 'BYPASS_TUN (bound=wlan0)',
          markSafe: true,
          payloadState: '14B Eth + 外层 IP + AEAD',
          packetBytes: 1394,
          mtuLimit: 1500,
        },
      });
    } else {
      pushStep({
        id: 'tun-loop-1',
        plane: 'data',
        from: 'clash',
        to: 'k_route',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: '第 3 次跨态 (无免检标记!)',
        title: '致命失误：Clash 外层包未带 fwmark 再次落入 0.0.0.0/1！',
        detail: '内核认不出这是 Clash 自己发出的代理包，按最长前缀匹配又把它判给了 utun99！',
        tone: 'rose',
        isLoopHop: true,
        matchedRouteRule: '0.0.0.0/1 + 128.0.0.0/1',
        skBuff: {
          inIf: 'clash-fd',
          outIf: 'utun99 (误判!)',
          markLabel: '缺失！无防环路标记',
          markSafe: false,
          payloadState: '外层 IP + AEAD (正被回吸)',
          packetBytes: 1400,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'tun-loop-2',
        plane: 'data',
        from: 'k_route',
        to: 'k_utun',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '掉回 utun99 陷阱',
        title: '外层加密包被吸回 utun99 虚拟网卡',
        detail: '本应去往物理网卡的代理隧道包，原地拐回了 utun99。',
        tone: 'rose',
        isLoopHop: true,
        skBuff: {
          inIf: 'local',
          outIf: 'utun99 (环路第 2 圈)',
          markLabel: '缺失！死循环中',
          markSafe: false,
          payloadState: '1 层套壳 → 准备二次套壳',
          packetBytes: 1460,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'tun-loop-3',
        plane: 'data',
        from: 'k_utun',
        to: 'clash',
        crossesBoundary: true,
        direction: 'up',
        gateLabel: '第 4+ 次跨态 · 死循环爆发',
        title: '无限套娃！1400B → 1460B → 1548B 超过 MTU 丢弃 / CPU 100%',
        detail: 'Clash 收到自己刚发的包后再次加密发回内核，形成闭合漩涡直到超过 1500B MTU 或耗尽文件描述符！',
        tone: 'rose',
        isLoopHop: true,
        skBuff: {
          inIf: 'utun99',
          outIf: 'DROP (MTU 溢出 / 环路)',
          markLabel: 'LOOP_DETECTED · 已丢弃',
          markSafe: false,
          payloadState: '多层 AEAD 嵌套 (1548B > 1500B)',
          packetBytes: 1548,
          mtuLimit: 1500,
        },
      });
    }
  } else if (options.mode === 'ngrok_reverse') {
    modeTitle = 'ngrok 内网穿透回流（从下往上的倒 U 型穿越）';
    trajectoryShapeLabel = '倒 U 型（外部流量两次上穿用户态）';
    summary =
      '外网访客请求藏在 ngrok 提前打通的出站 TLS 443 隧道里进入物理网卡，先上穿给用户态 ngrok 解包，再经 lo 环回第二次上穿给本机 :3000 服务。';
    verdictTone = 'emerald';
    verdictTitle = '无公网 IP 也能接收外网请求 · 倒 U 型接力';
    verdictDetail =
      '家庭路由器 NAT 表只认出站连接；因为 ngrok 早就主动连上了云端边缘节点，外网回流包得以顺着既有 TLS 隧道穿透 NAT 抵达用户态，再经 127.0.0.1:3000 交给本机服务。';

    routeTable = [
      {
        prefix: 'NAT 已建立 TLS:443 隧道',
        maskBits: 32,
        outIf: 'wlan0 → ngrok',
        owner: '出站长连接回流',
        status: 'matched',
      },
      {
        prefix: '127.0.0.0/8',
        maskBits: 8,
        outIf: 'lo',
        owner: '环回转发至 localhost:3000',
        status: 'matched',
      },
    ];

    pushStep({
      id: 'ng-1',
      plane: 'data',
      from: 'nic_wifi',
      to: 'k_arp',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: '物理网卡收帧 (RX)',
      title: 'Wi-Fi 物理网卡收到 ngrok 云端发回的加密帧',
      detail: '家庭路由器查 NAT 表把隧道回包精准转给本机 192.168.1.105，网卡触发硬件中断交给内核。',
      tone: 'teal',
      skBuff: {
        inIf: 'wlan0',
        outIf: 'local',
        markLabel: '入站 RX 既有隧道',
        markSafe: true,
        payloadState: '14B Eth + TLS 443 隧道密文',
        packetBytes: 980,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ng-2',
      plane: 'data',
      from: 'k_arp',
      to: 'k_route',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: '剥离 L2 + 本机交付',
      title: '内核剥离以太网头，识别为本机既有 TLS Socket',
      detail: 'IP 层确认目的 IP 属于本机 wlan0，送往 TCP 协议栈匹配 ngrok 维持的长连接端口。',
      tone: 'sky',
      matchedRouteRule: 'NAT 已建立 TLS:443 隧道',
      skBuff: {
        inIf: 'wlan0',
        outIf: 'ngrok-fd',
        markLabel: 'LOCAL_IN 本机交付',
        markSafe: true,
        payloadState: 'TCP:443 + ngrok 隧道密文',
        packetBytes: 966,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ng-3',
      plane: 'data',
      from: 'k_route',
      to: 'ngrok',
      crossesBoundary: true,
      direction: 'up',
      gateLabel: '第 1 次上穿 recv()',
      title: '上穿进入用户态 ngrok Agent，解密还原外网 HTTP 请求',
      detail: 'ngrok 在用户态解开 TLS 隧道，读出真正的访客 HTTP 请求（GET /api/demo），准备转发给 localhost:3000。',
      tone: 'indigo',
      skBuff: {
        inIf: 'wlan0',
        outIf: 'ngrok-user',
        markLabel: '隧道解包还原',
        markSafe: true,
        payloadState: '明文 HTTP GET /api/demo',
        packetBytes: 512,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ng-4',
      plane: 'data',
      from: 'ngrok',
      to: 'k_lo',
      crossesBoundary: true,
      direction: 'down',
      gateLabel: '第 2 次跨态 send(127.0.0.1:3000)',
      title: 'ngrok 下穿写入内核环回接口 lo → 127.0.0.1:3000',
      detail: '流量再次下穿系统调用边界，进入内核环回接口，目标就是本机开发服务器。',
      tone: 'sky',
      matchedRouteRule: '127.0.0.0/8',
      skBuff: {
        inIf: 'ngrok-fd',
        outIf: 'lo',
        markLabel: '环回转发 localhost',
        markSafe: true,
        payloadState: '环回 TCP → :3000',
        packetBytes: 512,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ng-5',
      plane: 'data',
      from: 'k_lo',
      to: 'local_srv',
      crossesBoundary: true,
      direction: 'up',
      gateLabel: '第 3 次跨态 recv(:3000)',
      title: '第二次上穿交付本机服务 :3000！内网穿透完成',
      detail: '本机 Web 服务以为请求来自 127.0.0.1，却成功服务了千里之外的外网访客。',
      tone: 'emerald',
      skBuff: {
        inIf: 'lo',
        outIf: 'local-srv:3000',
        markLabel: '已送达本机服务',
        markSafe: true,
        payloadState: 'HTTP 请求已到达应用层',
        packetBytes: 512,
        mtuLimit: 1500,
      },
    });
  } else {
    // all_on_conflict: Dual NIC + Clash TUN + Tailscale + ngrok simultaneously
    const target = options.overlayTarget;
    if (target === 'lan-nas') {
      modeTitle = '全开叠加（双网卡 + Clash + Tailscale + ngrok · 访问内网 NAS）';
      trajectoryShapeLabel = '单次下穿（/24 掩码完胜所有虚拟网卡）';
      summary =
        '即便同时开了 Clash TUN (/1) 和 Tailscale (/10)，访问 192.168.50.10 时，有线网卡的 /24 路由掩码最长，内核直接放行走 eth0！';
      verdictTone = 'emerald';
      verdictTitle = 'LPM 铁律胜出：/24 > /10 > /1 > /0';
      verdictDetail =
        '内网 NAS 流量完全不会误入 utun99 或 tailscale0，仅穿越内核边界 1 次即经千兆有线网卡直达 NAS。';

      routeTable = [
        {
          prefix: '192.168.50.0/24',
          maskBits: 24,
          outIf: 'eth0',
          owner: '有线纯净内网（胜出）',
          status: 'matched',
        },
        {
          prefix: '100.64.0.0/10',
          maskBits: 10,
          outIf: 'tailscale0',
          owner: 'Tailscale 组网',
          status: 'idle',
        },
        {
          prefix: '0.0.0.0/1 + 128/1',
          maskBits: 1,
          outIf: 'utun99',
          owner: 'Clash TUN',
          status: 'idle',
        },
        {
          prefix: '0.0.0.0/0',
          maskBits: 0,
          outIf: 'wlan0',
          owner: 'Wi-Fi 默认路由',
          status: 'idle',
        },
      ];

      pushStep({
        id: 'ao-lan-1',
        plane: 'data',
        from: 'app',
        to: 'k_socket',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: 'send(192.168.50.10:445)',
        title: '应用访问家庭 NAS 192.168.50.10',
        detail: '下穿进入内核协议栈，准备接受四张网卡的路由表仲裁。',
        tone: 'sky',
        skBuff: {
          inIf: 'app-fd',
          outIf: 'pending',
          markLabel: '无标记',
          markSafe: true,
          payloadState: 'SMB 文件传输载荷',
          packetBytes: 1420,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-lan-2',
        plane: 'data',
        from: 'k_socket',
        to: 'k_route',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: 'LPM: /24 最长前缀胜出',
        title: '192.168.50.0/24 压倒 /10、/1、/0，直接绕开所有代理！',
        detail: '24 位前缀远长于 Tailscale 的 10 位和 Clash TUN 的 1 位，内核毫不犹豫选定 eth0。',
        tone: 'emerald',
        matchedRouteRule: '192.168.50.0/24',
        skBuff: {
          inIf: 'local',
          outIf: 'eth0',
          markLabel: 'LPM /24 绝对胜出',
          markSafe: true,
          payloadState: '内网直连 IPv4 + SMB',
          packetBytes: 1440,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-lan-3',
        plane: 'data',
        from: 'k_route',
        to: 'k_arp',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: 'ARP 查 NAS MAC',
        title: '封装 14B 以太网帧送往有线网卡',
        detail: '零虚拟网卡拷贝、零加密损耗，满速跑千兆局域网。',
        tone: 'teal',
        skBuff: {
          inIf: 'local',
          outIf: 'eth0',
          markLabel: 'LPM /24 直连',
          markSafe: true,
          payloadState: '14B Eth + IPv4 + SMB',
          packetBytes: 1454,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-lan-4',
        plane: 'data',
        from: 'k_arp',
        to: 'nic_eth',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '千兆有线直出',
        title: '从千兆有线网卡 eth0 高速直达家庭 NAS',
        detail: '共仅穿越用户态↔内核态 1 次，全开其他代理软件毫无干扰。',
        tone: 'emerald',
        skBuff: {
          inIf: 'local',
          outIf: 'eth0',
          markLabel: '纯净内网直出',
          markSafe: true,
          payloadState: '14B Eth + IPv4 + SMB',
          packetBytes: 1454,
          mtuLimit: 1500,
        },
      });
    } else if (target === 'public-gemini') {
      // Delegate to clash_tun logic but keep all-on route table context visible
      const tunPlan = buildKernelCrossingPlan({
        ...options,
        mode: 'clash_tun',
      });
      return {
        ...tunPlan,
        mode: 'all_on_conflict',
        modeTitle: options.antiLoopEnabled
          ? '全开叠加（访问公网 Gemini · /1 胜过 /0 走 Clash TUN）'
          : '全开叠加（已拔掉防环路开关 · TUN 死循环！）',
        routeTable: [
          {
            prefix: '192.168.50.0/24',
            maskBits: 24,
            outIf: 'eth0',
            owner: '有线内网（不匹配）',
            status: 'idle',
          },
          {
            prefix: '100.64.0.0/10',
            maskBits: 10,
            outIf: 'tailscale0',
            owner: 'Tailscale（不匹配）',
            status: 'idle',
          },
          ...tunPlan.routeTable,
        ],
      };
    } else {
      // tailscale_peer OR ngrok_inbound -> demonstrate Tailscale /10 vs Clash TUN /1 conflict!
      const bypassOk = options.clashBypassOverlays;
      const safeLoop = options.antiLoopEnabled;
      hasRoutingLoop = !bypassOk && !safeLoop;
      mtuWarning = !bypassOk;

      modeTitle = bypassOk
        ? '全开叠加（访问 Tailscale 100.64.88.20 · Clash 放行叠加层）'
        : safeLoop
          ? '全开叠加（冲突警告：Clash 误劫持 Tailscale 外层 UDP，五次跨态三进宫！）'
          : '全开叠加（双重灾难：Clash 误劫持 + 拔掉防环路 → 死循环崩溃！）';
      trajectoryShapeLabel = bypassOk
        ? '干净 U 型（/10 胜过 /1，3 次跨态）'
        : safeLoop
          ? '连环套娃“三进宫”（5 次跨态 + MTU 膨胀黑洞）'
          : '叠加死循环漩涡（MTU 溢出丢弃）';
      summary = bypassOk
        ? '访问 100.64.88.20 命中 /10 进 tailscale0；Tailscale 加密成 WireGuard UDP 后因 Clash 已放行叠加层，直接从物理网卡出站。'
        : '虽然第一跳 /10 进了 tailscale0，但 Tailscale 发出的外层 UDP 41641 未被 Clash 放行，又被 0.0.0.0/1 吸进 utun99 二次加密套壳，导致 MTU 爆表与延迟翻倍！';
      verdictTone = bypassOk ? 'emerald' : safeLoop ? 'amber' : 'rose';
      verdictTitle = bypassOk
        ? '叠加层和谐共存 · /10 与 /1 互不打架'
        : safeLoop
          ? '典型避坑场景：WireGuard 被 Clash 二次套娃！'
          : '叠加冲突 + 缺失防环路 · 触发无限死循环';
      verdictDetail = bypassOk
        ? '关键配置：Clash 的 tun.route-exclude-address 放行 100.64.0.0/10 且规则放行 tailscaled 进程，让 WireGuard UDP 直走物理网卡打洞。'
        : 'WireGuard 原本已经把包封装到 1440B，再被 Clash TUN 劫持套一层 AEAD 膨胀至 1528B (>1500B MTU)，极易引发大包黑洞与 P2P 打洞退化！';

      routeTable = [
        {
          prefix: '192.168.50.0/24',
          maskBits: 24,
          outIf: 'eth0',
          owner: '有线内网（不匹配）',
          status: 'idle',
        },
        {
          prefix: '100.64.0.0/10',
          maskBits: 10,
          outIf: 'tailscale0',
          owner: 'Tailscale 组网（/10 胜过 /1）',
          status: 'matched',
        },
        {
          prefix: '0.0.0.0/1 + 128/1',
          maskBits: 1,
          outIf: 'utun99',
          owner: bypassOk ? 'Clash TUN（已放行 Tailscale）' : 'Clash TUN（误吞 WireGuard 外层包！）',
          status: bypassOk ? 'bypassed' : 'loop_trap',
        },
        {
          prefix: '0.0.0.0/0',
          maskBits: 0,
          outIf: 'wlan0',
          owner: 'Wi-Fi 默认路由',
          status: safeLoop ? 'matched' : 'idle',
        },
      ];

      pushStep({
        id: 'ao-ts-1',
        plane: 'data',
        from: 'app',
        to: 'k_socket',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: '第 1 次下穿 send(100.64.88.20)',
        title: '应用访问 Tailscale 内网节点 100.64.88.20',
        detail: '通过 MagicDNS 解析出 100.64.88.20，下穿进入内核路由表仲裁。',
        tone: 'sky',
        skBuff: {
          inIf: 'app-fd',
          outIf: 'pending',
          markLabel: '无标记',
          markSafe: true,
          payloadState: 'SSH / HTTPS 业务载荷',
          packetBytes: 1360,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-ts-2',
        plane: 'data',
        from: 'k_socket',
        to: 'k_route',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: 'LPM: /10 胜过 /1',
        title: '内核命中 100.64.0.0/10，指向虚拟网卡 tailscale0',
        detail: '10 位前缀比 Clash TUN 的 1 位前缀更精确，内层原包进入 tailscale0。',
        tone: 'teal',
        matchedRouteRule: '100.64.0.0/10',
        skBuff: {
          inIf: 'local',
          outIf: 'tailscale0',
          markLabel: 'LPM /10 胜出',
          markSafe: true,
          payloadState: '纯 L3 裸包 → tailscale0',
          packetBytes: 1380,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-ts-3',
        plane: 'data',
        from: 'k_route',
        to: 'k_tailscale0',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '入队 tailscale0',
        title: '数据包进入 tailscale0 虚拟网卡队列',
        detail: '等待用户态 tailscaled 读取并进行 WireGuard 加密封装。',
        tone: 'teal',
        skBuff: {
          inIf: 'local',
          outIf: 'tailscale0',
          markLabel: 'LPM /10',
          markSafe: true,
          payloadState: '纯 L3 裸 IPv4 包',
          packetBytes: 1380,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-ts-4',
        plane: 'data',
        from: 'k_tailscale0',
        to: 'tailscale',
        crossesBoundary: true,
        direction: 'up',
        gateLabel: '第 2 次跨态 read(tailscale0)',
        title: '上穿给 Tailscale：封装 WireGuard UDP:41641 加密包',
        detail: '将内层 100.64.88.20 加密装进外层 UDP:41641，准备打洞直连对端公网 IP。',
        tone: 'teal',
        skBuff: {
          inIf: 'tailscale0',
          outIf: 'tailscaled',
          markLabel: bypassOk ? '已配置 Clash 放行' : '未配置 Clash 放行！',
          markSafe: bypassOk,
          payloadState: 'WireGuard UDP:41641 (1440B)',
          packetBytes: 1440,
          mtuLimit: 1500,
        },
      });

      if (bypassOk) {
        pushStep({
          id: 'ao-ts-5',
          plane: 'data',
          from: 'tailscale',
          to: 'k_route',
          crossesBoundary: true,
          direction: 'down',
          gateLabel: '第 3 次跨态 (放行跳过 utun99)',
          title: 'WireGuard 外层包携带放行策略跳过 utun99！',
          detail: '因为 Clash 放行了 tailscaled 进程/UDP:41641，内核直接把它交给 Wi-Fi 物理网卡打洞。',
          tone: 'emerald',
          matchedRouteRule: '0.0.0.0/0',
          skBuff: {
            inIf: 'tailscaled-fd',
            outIf: 'wlan0',
            markLabel: 'BYPASS_CLASH_TUN',
            markSafe: true,
            payloadState: '外层 UDP:41641 WireGuard',
            packetBytes: 1440,
            mtuLimit: 1500,
          },
        });
        pushStep({
          id: 'ao-ts-6',
          plane: 'data',
          from: 'k_route',
          to: 'k_arp',
          crossesBoundary: false,
          direction: 'internal',
          gateLabel: '封装以太网帧',
          title: '封装 14B 以太网帧，包长 1454B 安全过境',
          detail: '不经二次封装，稳定在 1500B MTU 以内，P2P STUN 直连零退化。',
          tone: 'teal',
          skBuff: {
            inIf: 'local',
            outIf: 'wlan0',
            markLabel: 'BYPASS_CLASH_TUN',
            markSafe: true,
            payloadState: '14B Eth + WireGuard UDP',
            packetBytes: 1454,
            mtuLimit: 1500,
          },
        });
        pushStep({
          id: 'ao-ts-7',
          plane: 'data',
          from: 'k_arp',
          to: 'nic_wifi',
          crossesBoundary: false,
          direction: 'internal',
          gateLabel: 'P2P 直连出站',
          title: 'Wi-Fi 6E 直发 WireGuard UDP，叠加层和谐共存',
          detail: '全程仅 3 次跨态穿越，无二次加密开销。',
          tone: 'emerald',
          skBuff: {
            inIf: 'local',
            outIf: 'wlan0',
            markLabel: '安全出站',
            markSafe: true,
            payloadState: '14B Eth + WireGuard UDP',
            packetBytes: 1454,
            mtuLimit: 1500,
          },
        });
      } else {
        // Clash hijacks Tailscale outer UDP -> 5 crossings + MTU bloat!
        pushStep({
          id: 'ao-conf-5',
          plane: 'data',
          from: 'tailscale',
          to: 'k_route',
          crossesBoundary: true,
          direction: 'down',
          gateLabel: '第 3 次跨态 (被 Clash 误拦!)',
          title: '冲突触发！WireGuard 外层包落入 0.0.0.0/1 → utun99',
          detail: '因为没配排除规则，Tailscale 发往对端公网 IP 的 UDP 包被 Clash TUN 半路截胡！',
          tone: 'amber',
          matchedRouteRule: '0.0.0.0/1 + 128/1',
          skBuff: {
            inIf: 'tailscaled-fd',
            outIf: 'utun99 (被劫持!)',
            markLabel: '未放行 → 掉入 utun99',
            markSafe: false,
            payloadState: 'WireGuard 1440B 被回吸',
            packetBytes: 1440,
            mtuLimit: 1500,
          },
        });
        pushStep({
          id: 'ao-conf-6',
          plane: 'data',
          from: 'k_route',
          to: 'k_utun',
          crossesBoundary: false,
          direction: 'internal',
          gateLabel: '误入 utun99',
          title: 'WireGuard 加密包再次进入第二张虚拟网卡 utun99',
          detail: '同一份数据已经穿过了 tailscale0，现在又要穿一次 utun99。',
          tone: 'amber',
          skBuff: {
            inIf: 'local',
            outIf: 'utun99',
            markLabel: '双重虚拟网卡冲突',
            markSafe: false,
            payloadState: 'WireGuard 裸包进 utun99',
            packetBytes: 1440,
            mtuLimit: 1500,
          },
        });
        pushStep({
          id: 'ao-conf-7',
          plane: 'data',
          from: 'k_utun',
          to: 'clash',
          crossesBoundary: true,
          direction: 'up',
          gateLabel: '第 4 次跨态 (二次套壳!)',
          title: '再次上穿给 Clash：AEAD 把 WireGuard 再包一层 → 1528B！',
          detail: '数据包被重复加密（WireGuard 外再套 Clash AEAD），字节膨胀到 1528B 超过 1500B MTU！',
          tone: 'rose',
          skBuff: {
            inIf: 'utun99',
            outIf: 'clash-user',
            markLabel: 'MTU 超限警告 (1528B)',
            markSafe: false,
            payloadState: 'AEAD( WireGuard( 原包 ) )',
            packetBytes: 1528,
            mtuLimit: 1500,
          },
        });

        if (safeLoop) {
          pushStep({
            id: 'ao-conf-8',
            plane: 'data',
            from: 'clash',
            to: 'k_route',
            crossesBoundary: true,
            direction: 'down',
            gateLabel: '第 5 次跨态 (三进宫出站)',
            title: 'Clash 带免检标记第三次下穿内核，被迫走代理绕远',
            detail: '一共穿越内核↔用户态 5 次！不仅 STUN 打洞失效、绕路代理节点，大包还会因超 MTU 分片/黑洞丢包。',
            tone: 'amber',
            matchedRouteRule: '0.0.0.0/0',
            skBuff: {
              inIf: 'clash-fd',
              outIf: 'wlan0',
              markLabel: 'BYPASS_TUN · 但已二次套娃',
              markSafe: false,
              payloadState: '超限分片风险 (1528B > 1500B)',
              packetBytes: 1528,
              mtuLimit: 1500,
            },
          });
          pushStep({
            id: 'ao-conf-9',
            plane: 'data',
            from: 'k_route',
            to: 'nic_wifi',
            crossesBoundary: false,
            direction: 'internal',
            gateLabel: '绕远出站 (高延迟)',
            title: '从 Wi-Fi 发出双层套娃包（打开“Clash 放行叠加层”即可修复）',
            detail: '对比发现：配置放行后跨态次数从 5 次降回 3 次，且包长回归 1454B 安全值。',
            tone: 'amber',
            skBuff: {
              inIf: 'local',
              outIf: 'wlan0',
              markLabel: '需开启放行规则修复',
              markSafe: false,
              payloadState: '双层套娃包 (1528B)',
              packetBytes: 1528,
              mtuLimit: 1500,
            },
          });
        } else {
          pushStep({
            id: 'ao-conf-loop',
            plane: 'data',
            from: 'clash',
            to: 'k_utun',
            crossesBoundary: true,
            direction: 'down',
            gateLabel: '第 5+ 次跨态 · 死循环丢弃',
            title: '双重灾难：既劫持 WireGuard 又无免检标记，彻底死循环！',
            detail: '外层包再次掉回 utun99 形成无限套娃漩涡，立即超过 1500B MTU 被内核丢弃。',
            tone: 'rose',
            isLoopHop: true,
            skBuff: {
              inIf: 'clash-fd',
              outIf: 'DROP (死循环)',
              markLabel: 'LOOP_DETECTED · 致命错误',
              markSafe: false,
              payloadState: '无限套壳 (1612B > 1500B)',
              packetBytes: 1612,
              mtuLimit: 1500,
            },
          });
        }
      }
    }
  }

  const activeNodeSet = new Set<KernelNodeId>();
  for (const s of steps) {
    activeNodeSet.add(s.from);
    activeNodeSet.add(s.to);
  }

  return {
    mode: options.mode,
    modeTitle,
    trajectoryShapeLabel,
    summary,
    verdictTone,
    verdictTitle,
    verdictDetail,
    hasRoutingLoop,
    mtuWarning,
    totalDataCrossings: dataCrossings,
    totalControlCrossings: controlCrossings,
    steps,
    fakeIpLedger,
    routeTable,
    activeNodes: Array.from(activeNodeSet),
  };
}

/**
 * Maps the active 3D Globe scenario and workbench switches to the matching
 * single-host Kernel <-> User Space configuration so both views stay synchronized.
 */
export function deriveKernelOptionsFrom3D(params: {
  scenarioId: Scenario3DId;
  tunEnabled: boolean;
  fakeIpEnabled: boolean;
  multiOverlayTarget: MultiOverlayTarget;
  clashBypassOverlays: boolean;
  antiLoopEnabled: boolean;
  appHonorsSystemProxy: boolean;
}): KernelCrossingOptions {
  const {
    scenarioId,
    tunEnabled,
    fakeIpEnabled,
    multiOverlayTarget,
    clashBypassOverlays,
    antiLoopEnabled,
    appHonorsSystemProxy,
  } = params;

  if (scenarioId === 'dual_nas_lan') {
    return {
      mode: 'direct',
      antiLoopEnabled,
      fakeIpEnabled: false,
      appHonorsSystemProxy,
      overlayTarget: multiOverlayTarget,
      clashBypassOverlays,
      directLanTarget: true,
    };
  }
  if (
    scenarioId === 'dual_baidu_wifi' ||
    scenarioId === 'dns_query_flow' ||
    scenarioId === 'nat_cgnat_pat' ||
    scenarioId === 'ipv6_direct_global' ||
    scenarioId === 'clash_bili_direct'
  ) {
    return {
      mode: 'direct',
      antiLoopEnabled,
      fakeIpEnabled: false,
      appHonorsSystemProxy,
      overlayTarget: multiOverlayTarget,
      clashBypassOverlays,
      directLanTarget: false,
    };
  }
  if (scenarioId === 'ngrok_reverse_tunnel' || scenarioId === 'nat_traversal_frp') {
    return {
      mode: 'ngrok_reverse',
      antiLoopEnabled,
      fakeIpEnabled: false,
      appHonorsSystemProxy,
      overlayTarget: multiOverlayTarget,
      clashBypassOverlays,
      directLanTarget: false,
    };
  }
  if (scenarioId === 'tailscale_mesh_p2p' || scenarioId === 'multi_overlay_all_on') {
    return {
      mode: 'all_on_conflict',
      antiLoopEnabled,
      fakeIpEnabled,
      appHonorsSystemProxy,
      overlayTarget: scenarioId === 'tailscale_mesh_p2p' ? 'tailscale' : multiOverlayTarget,
      clashBypassOverlays,
      directLanTarget: false,
    };
  }
  // Default: jp_us_gemini_tun (Clash proxy)
  return {
    mode: tunEnabled ? 'clash_tun' : 'system_proxy',
    antiLoopEnabled,
    fakeIpEnabled,
    appHonorsSystemProxy,
    overlayTarget: multiOverlayTarget,
    clashBypassOverlays,
    directLanTarget: false,
  };
}

/**
 * Maps the 3D stage index (when packet is inside pc-host) onto the corresponding step index
 * in the Kernel <-> User Space plan so the 3D timeline drives the cutaway highlight smoothly.
 */
export function map3DStageToKernelStepIndex(
  plan: KernelCrossingPlan,
  stageIndex3D: number,
  isPacketInsideHost: boolean
): number {
  if (plan.steps.length === 0) return 0;
  if (!isPacketInsideHost) {
    return plan.steps.length - 1;
  }
  const controlCount = plan.steps.filter((s) => s.plane === 'control').length;
  // Map 3D pc-host hops (typically 0..4) across the data-plane steps cleanly
  const dataStepsCount = Math.max(1, plan.steps.length - controlCount);
  const clampedHostStage = Math.max(0, Math.min(4, stageIndex3D));
  const scaledDataIdx = Math.min(
    dataStepsCount - 1,
    Math.round((clampedHostStage / 4) * (dataStepsCount - 1))
  );
  return Math.min(plan.steps.length - 1, controlCount + scaledDataIdx);
}
