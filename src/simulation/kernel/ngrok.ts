import type { KernelCrossingOptions, KernelCrossingPlan } from './types';
import { createTrace } from './trace';

export function buildNgrokPlan(options: KernelCrossingOptions): KernelCrossingPlan {
  const { plan, pushStep, finish } = createTrace(options.mode);
  plan.modeTitle = 'ngrok 内网穿透回流（从下往上的倒 U 型穿越）';
  plan.trajectoryShapeLabel = '倒 U 型（外部流量两次上穿用户态）';
  plan.summary =
    '外网访客请求藏在 ngrok 提前打通的出站 TLS 443 隧道里进入物理网卡，先上穿给用户态 ngrok 解包，再经 lo 环回第二次上穿给本机 :3000 服务。';
  plan.verdictTone = 'emerald';
  plan.verdictTitle = '无公网 IP 也能接收外网请求 · 倒 U 型接力';
  plan.verdictDetail =
    '家庭路由器 NAT 表只认出站连接；因为 ngrok 早就主动连上了云端边缘节点，外网回流包得以顺着既有 TLS 隧道穿透 NAT 抵达用户态，再经 127.0.0.1:3000 交给本机服务。';

  plan.routeTable = [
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

  return finish();
}
