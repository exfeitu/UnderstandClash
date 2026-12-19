import type { KernelNodeId, KernelCrossingOptions, KernelCrossingPlan } from './types';
import { createTrace } from './trace';

export function buildDirectPlan(options: KernelCrossingOptions): KernelCrossingPlan {
  const { plan, pushStep, finish } = createTrace(options.mode);
  const isLan = Boolean(options.directLanTarget);
  const outNic: KernelNodeId = isLan ? 'nic_eth' : 'nic_wifi';
  const outIfName = isLan ? 'eth0' : 'wlan0';
  const dstLabel = isLan ? '192.168.50.10:445 (家庭 NAS)' : '110.242.68.66:443 (baidu.com)';
  const matchedPrefix = isLan ? '192.168.50.0/24' : '0.0.0.0/0';

  plan.modeTitle = isLan ? '普通直连（有线内网 NAS）' : '普通直连（Wi-Fi 公网）';
  plan.trajectoryShapeLabel = '单次下穿（直线出站）';
  plan.summary = isLan
    ? '应用发包仅穿越系统调用边界 1 次，内核通过 /24 直连路由直接走有线网卡出站，零代理开销。'
    : '应用发包仅穿越系统调用边界 1 次，内核经默认路由 0.0.0.0/0 直接交给 Wi-Fi 物理网卡发出。';
  plan.verdictTone = 'emerald';
  plan.verdictTitle = '单次跨态直出 · 最低拷贝开销';
  plan.verdictDetail = `仅发生 1 次用户态→内核态系统调用（send），内核直接查 ${matchedPrefix} 从 ${outIfName} 发出，无用户态二次回流。`;

  plan.routeTable = [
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

  return finish();
}
