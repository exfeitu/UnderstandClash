import type { KernelCrossingModeId, KernelNodeId, KernelNodeSpec } from './types';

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
