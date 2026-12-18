import { ArrowUpDown, Binary, Cable, Cpu, Layers, Monitor, Package } from 'lucide-react';
import type { CableMedium } from '../../simulation/networkSandbox';
import type { Scenario3DId } from '../../simulation/packetLifecycle3d';

export type DockTab = 'overview' | 'iso' | 'kernel' | 'pc-desktop' | 'topology' | 'device' | 'bytes';

export const LAYOUT_PREFS_KEY = 'globe_workbench_ui_v2';

export interface SavedWorkbenchPrefs {
  dockTab: DockTab;
  inspectorOpen: boolean;
  inspectorPinned: boolean;
}

export function loadWorkbenchPrefs(): SavedWorkbenchPrefs {
  const wideViewport = typeof window !== 'undefined' ? window.innerWidth >= 1280 : true;
  const defaults: SavedWorkbenchPrefs = {
    dockTab: 'iso',
    inspectorOpen: wideViewport,
    inspectorPinned: wideViewport,
  };
  try {
    const raw = window.localStorage.getItem(LAYOUT_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SavedWorkbenchPrefs>;
    const validTabs: DockTab[] = ['overview', 'iso', 'kernel', 'pc-desktop', 'topology', 'device', 'bytes'];
    return {
      dockTab: validTabs.includes(parsed.dockTab as DockTab)
        ? (parsed.dockTab as DockTab)
        : defaults.dockTab,
      inspectorOpen:
        typeof parsed.inspectorOpen === 'boolean' ? parsed.inspectorOpen : defaults.inspectorOpen,
      inspectorPinned:
        typeof parsed.inspectorPinned === 'boolean'
          ? parsed.inspectorPinned
          : defaults.inspectorPinned,
    };
  } catch {
    return defaults;
  }
}

export const OVERVIEW_CAM = {
  pos: [-39.5, 24.5, 1.8] as [number, number, number],
  target: [0, 3.2, 0] as [number, number, number],
};

export const MEDIUM_COLORS: Record<CableMedium, number> = {
  wifi: 0x06b6d4,
  ethernet: 0x64748b,
  fiber: 0x0284c7,
  submarine: 0x1d4ed8,
};

export const PC_HARDWARE_COMPONENTS = [
  { name: 'ATX 多层主板 PCB', spec: 'PCIe 5.0 总线 · VRM 铝制散热片' },
  { name: '多核 CPU + 铜管散热器', spec: '内核路由 LPM 与 Clash 加密计算' },
  { name: '双通道 DDR5 内存条', spec: '路由表、ARP 缓存与 sk_buff 缓冲区' },
  { name: 'PCIe 双风扇独立显卡', spec: '图形渲染与本地 AI 计算加速' },
  { name: 'M.2 NVMe 固态硬盘', spec: '系统内核、Antigravity 与 Clash 配置' },
  { name: '有线 + Wi-Fi 6E 双网卡', spec: 'L1/L2 物理调制解调与 MAC 封装' },
];

export type PrimaryRailId = 'iso' | 'bytes' | 'route' | 'lab';

export interface PrimaryRailItem {
  id: PrimaryRailId;
  label: string;
  shortLabel: string;
  defaultDock: DockTab;
  dockTabs: DockTab[];
  icon: typeof Layers;
}

export const PRIMARY_RAIL_ITEMS: PrimaryRailItem[] = [
  {
    id: 'iso',
    label: 'ISO 七层数据包',
    shortLabel: 'ISO层',
    defaultDock: 'iso',
    dockTabs: ['iso'],
    icon: Package,
  },
  {
    id: 'bytes',
    label: '字节与改包',
    shortLabel: '字节',
    defaultDock: 'bytes',
    dockTabs: ['bytes'],
    icon: Binary,
  },
  {
    id: 'route',
    label: '链路与内核',
    shortLabel: '链路',
    defaultDock: 'overview',
    dockTabs: ['overview', 'kernel'],
    icon: Layers,
  },
  {
    id: 'lab',
    label: '实验与设备',
    shortLabel: '实验',
    defaultDock: 'pc-desktop',
    dockTabs: ['pc-desktop', 'topology', 'device'],
    icon: Monitor,
  },
];

export function getPrimaryRailForDock(tab: DockTab): PrimaryRailItem {
  return (
    PRIMARY_RAIL_ITEMS.find((item) => item.dockTabs.includes(tab)) ?? PRIMARY_RAIL_ITEMS[0]
  );
}

export const WORKBENCH_TABS: Array<{
  id: DockTab;
  label: string;
  shortLabel: string;
  icon: typeof Layers;
}> = [
  { id: 'iso', label: 'ISO 七层数据包', shortLabel: 'ISO层', icon: Package },
  { id: 'bytes', label: '字节与改包', shortLabel: '字节', icon: Binary },
  { id: 'overview', label: '全链路跳点', shortLabel: '链路', icon: Layers },
  { id: 'kernel', label: '内核↔用户态', shortLabel: '内核', icon: ArrowUpDown },
  { id: 'pc-desktop', label: '电脑与规则', shortLabel: '电脑', icon: Monitor },
  { id: 'topology', label: '拓扑接线', shortLabel: '接线', icon: Cable },
  { id: 'device', label: '设备硬件', shortLabel: '硬件', icon: Cpu },
];

export interface GoldenScenarioGroup {
  id: string;
  label: string;
  defaultScenario: Scenario3DId;
  subScenarios?: Array<{
    id: Scenario3DId;
    label: string;
  }>;
}

export const GOLDEN_SCENARIO_GROUPS: GoldenScenarioGroup[] = [
  {
    id: 'lan',
    label: '局域网直连',
    defaultScenario: 'dual_nas_lan',
  },
  {
    id: 'public',
    label: 'DNS 与公网',
    defaultScenario: 'dual_baidu_wifi',
    subScenarios: [
      { id: 'dual_baidu_wifi', label: '标准公网直连 (HTTPS)' },
      { id: 'dns_query_flow', label: 'DNS 域名解析 (UDP/53)' },
    ],
  },
  {
    id: 'nat-ipv6',
    label: 'NAT 与 IPv6',
    defaultScenario: 'nat_cgnat_pat',
    subScenarios: [
      { id: 'nat_cgnat_pat', label: '双层 NAT / CGNAT (NAT444)' },
      { id: 'ipv6_direct_global', label: 'IPv6 全球直连 (零 NAT)' },
    ],
  },
  {
    id: 'clash',
    label: 'Clash 代理分流',
    defaultScenario: 'jp_us_gemini_tun',
    subScenarios: [
      { id: 'jp_us_gemini_tun', label: '浏览器代理 PROXY (Chrome→美IP→Gemini)' },
      { id: 'clash_bili_direct', label: '规则直连 DIRECT (Bilibili 绕开代理)' },
    ],
  },
  {
    id: 'tunnel',
    label: '内网穿透',
    defaultScenario: 'ngrok_reverse_tunnel',
    subScenarios: [
      { id: 'ngrok_reverse_tunnel', label: 'ngrok 本机暴露 (localhost:3000)' },
      { id: 'nat_traversal_frp', label: 'FRP 家里 NAS 穿透 (VPS 7000)' },
    ],
  },
  {
    id: 'tailscale',
    label: 'Tailscale 组网',
    defaultScenario: 'tailscale_mesh_p2p',
  },
  {
    id: 'all-on',
    label: '全开冲突演示',
    defaultScenario: 'multi_overlay_all_on',
  },
];

export function findScenarioGroup(id: Scenario3DId): GoldenScenarioGroup {
  return (
    GOLDEN_SCENARIO_GROUPS.find(
      (g) => g.defaultScenario === id || g.subScenarios?.some((sub) => sub.id === id)
    ) ?? GOLDEN_SCENARIO_GROUPS[3]
  );
}
