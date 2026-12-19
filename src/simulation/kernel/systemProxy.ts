import type { KernelCrossingOptions, KernelCrossingPlan } from './types';
import { createTrace } from './trace';

export function buildSystemProxyPlan(options: KernelCrossingOptions): KernelCrossingPlan {
  const { plan, pushStep, finish } = createTrace(options.mode);
  if (options.appHonorsSystemProxy) {
    plan.modeTitle = '系统代理模式（127.0.0.1:7890 · 浏览器遵守代理）';
    plan.trajectoryShapeLabel = '环回 lo 接力（0 次 TUN）';
    plan.summary =
      '系统路由表未被修改；浏览器主动连向 127.0.0.1:7890，经内核环回接口 lo 交给 Clash，再由 Clash 建新连接出站。';
    plan.verdictTone = 'sky';
    plan.verdictTitle = '纯应用层 Socket 接力 · 无需防环路标记';
    plan.verdictDetail =
      '因为没有 0.0.0.0/1 虚拟网卡劫持路由表，Clash 新建外层连接时直接走默认路由 wlan0，不会出现 TUN 环路；但前提是应用愿意读代理设置。';

    plan.routeTable = [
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
    plan.modeTitle = '系统代理模式（终端/游戏忽略代理 → 直接绕过泄露）';
    plan.trajectoryShapeLabel = '绕开 Clash 直线漏出';
    plan.summary =
      '系统代理只是“口头通知”：终端 CLI、游戏或 UWP 应用不读取代理环境变量，数据包直接绕过 Clash 掉进物理网卡！';
    plan.verdictTone = 'amber';
    plan.verdictTitle = '代理绕过警告 · 这就是必须开 TUN 的原因';
    plan.verdictDetail =
      '由于内核路由表里没有 0.0.0.0/1 虚拟网卡强行拦截，不遵守系统代理的程序会直接直连公网，导致连不上或真实 IP 泄露。';

    plan.routeTable = [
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

  return finish();
}
