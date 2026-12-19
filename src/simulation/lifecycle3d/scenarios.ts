import type { PacketIntervention, Scenario3DId, Scenario3DMeta } from './types';

export const SCENARIOS_3D: Record<Scenario3DId, Scenario3DMeta> = {
  jp_us_gemini_tun: {
    id: 'jp_us_gemini_tun',
    name: '日本浏览器 (Chrome + Clash 系统代理) → 美国代理 IP → 访问 Gemini',
    shortName: '浏览器→代理→Gemini',
    subtitle:
      '东京电脑 Chrome 浏览器（未开 TUN · 走系统代理 127.0.0.1:7890）→ Clash 核心加密 → 东京路由 (SNAT+TTL-1) → 美国节点 (45.77.120.88) → Google Gemini',
    mode: 'clash',
    defaultIntervention: {
      sourceApp: 'chrome',
      srcIp: '192.168.1.105',
      dstIp: '142.250.190.46',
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
