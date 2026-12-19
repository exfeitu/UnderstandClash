import type { KernelCrossingOptions, KernelCrossingPlan } from './types';
import { createTrace } from './trace';

export function buildTunPlan(options: KernelCrossingOptions): KernelCrossingPlan {
  const { plan, pushStep, finish } = createTrace(options.mode);
  const safeLoop = options.antiLoopEnabled;
  plan.hasRoutingLoop = !safeLoop;
  plan.mtuWarning = !safeLoop;
  plan.fakeIpLedger = options.fakeIpEnabled
    ? {
        fakeIp: '198.18.0.11',
        domain: 'gemini.google.com',
        status: 'resolved',
      }
    : null;

  plan.modeTitle = safeLoop
    ? 'Clash TUN 模式（U 型二进宫 · 防环路生效）'
    : 'Clash TUN 模式（已拔掉防环路开关 · 死循环爆发！）';
  plan.trajectoryShapeLabel = safeLoop ? 'U 型二进宫（3 次数据面跨态）' : '闭合死循环漩涡（无限重进 TUN）';
  plan.summary = safeLoop
    ? '原包下穿命中 0.0.0.0/1 经 utun99 拐弯上穿给 Clash；Clash 加密后贴上免检通行证再次下穿，跳过 utun99 直出物理网卡。'
    : '移除 SO_BINDTODEVICE / fwmark 后，Clash 发出的外层加密包再次命中 0.0.0.0/1 掉回 utun99，不断套壳膨胀超过 1500B MTU！';
  plan.verdictTone = safeLoop ? 'emerald' : 'rose';
  plan.verdictTitle = safeLoop
    ? '免检通行证放行 · U 型二进宫安全闭环'
    : '致命路由死循环！外层包被 utun99 反复吞噬';
  plan.verdictDetail = safeLoop
    ? '第一遍走 utun99 上穿用户态（纯 L3 裸包）；第二遍带 fwmark / SO_BINDTODEVICE 绕过 0/1 路由直出 wlan0，彻底避免自我吞噬。'
    : '缺少免检标记时，Clash 自己发往 45.77.120.88 的包同样被 0.0.0.0/1 劫持回 utun99：包长 1340B → 1468B → 1596B (>1500B MTU) 导致 CPU 飙升与丢包。';

  plan.routeTable = [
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

  return finish();
}
