import type { Device3DSpec } from './packetLifecycle3d';
import { CUSTOM_GLOBE_SLOTS, getDeviceGeoCoord } from './globeMath';

export type ClashRuleAction = 'PROXY' | 'DIRECT' | 'REJECT';

export interface FamousWebsiteSpec {
  id: string;
  name: string;
  domain: string;
  originIp: string;
  cdnIp: string;
  cdnProvider: string;
  tokyoEdgeIp: string;
  port: number;
  protocol: 'TCP' | 'UDP';
  usesCdn: boolean;
  cacheableByCdn: boolean;
  isLan?: boolean;
  geoChecksUsIp?: boolean;
  defaultRule: ClashRuleAction;
  description: string;
}

export const FAMOUS_WEBSITES: FamousWebsiteSpec[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    domain: 'gemini.google.com',
    originIp: '142.250.190.46',
    cdnIp: '142.250.190.46',
    cdnProvider: 'Google GFE 洛杉矶边缘 (AS15169)',
    tokyoEdgeIp: '142.250.207.78',
    port: 443,
    protocol: 'TCP',
    usesCdn: true,
    cacheableByCdn: false,
    geoChecksUsIp: true,
    defaultRule: 'PROXY',
    description: '动态 AI 推理请求（无法 CDN 缓存，必回源站，校验出口地区 IP）',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT / OpenAI',
    domain: 'chatgpt.com',
    originIp: '104.18.32.47',
    cdnIp: '104.18.32.47',
    cdnProvider: 'Cloudflare Anycast CDN (AS13335)',
    tokyoEdgeIp: '104.18.32.47',
    port: 443,
    protocol: 'TCP',
    usesCdn: true,
    cacheableByCdn: false,
    geoChecksUsIp: true,
    defaultRule: 'PROXY',
    description: '经 Cloudflare Anycast 边缘转发至 OpenAI 美国推理源站',
  },
  {
    id: 'youtube',
    name: 'YouTube 4K 视频',
    domain: 'youtube.com',
    originIp: '142.250.196.78',
    cdnIp: '142.250.196.78',
    cdnProvider: 'Google GGC 视频边缘缓存 CDN',
    tokyoEdgeIp: '142.250.196.78',
    port: 443,
    protocol: 'TCP',
    usesCdn: true,
    cacheableByCdn: true,
    defaultRule: 'PROXY',
    description: '视频分片可被 Google GGC CDN 边缘直接缓存命中（X-Cache: HIT）',
  },
  {
    id: 'github',
    name: 'GitHub 代码托管',
    domain: 'github.com',
    originIp: '140.82.114.4',
    cdnIp: '140.82.114.4',
    cdnProvider: 'Fastly / GitHub Edge CDN',
    tokyoEdgeIp: '20.27.177.113',
    port: 443,
    protocol: 'TCP',
    usesCdn: true,
    cacheableByCdn: true,
    defaultRule: 'PROXY',
    description: 'GitHub 静态资源与页面经边缘 CDN 加速，动态 Push 回源',
  },
  {
    id: 'bilibili',
    name: 'Bilibili 哔哩哔哩',
    domain: 'bilibili.com',
    originIp: '119.3.70.188',
    cdnIp: '119.3.70.188',
    cdnProvider: 'B站亚洲边缘 CDN 缓存节点',
    tokyoEdgeIp: '119.3.70.188',
    port: 443,
    protocol: 'TCP',
    usesCdn: true,
    cacheableByCdn: true,
    defaultRule: 'DIRECT',
    description: '默认命中 DIRECT 本地直连，走就近 CDN 边缘缓存直接响应',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Anycast',
    domain: 'cloudflare.com',
    originIp: '104.16.132.229',
    cdnIp: '104.16.132.229',
    cdnProvider: 'Cloudflare 东京 NRT Anycast PoP',
    tokyoEdgeIp: '104.16.132.229',
    port: 443,
    protocol: 'TCP',
    usesCdn: true,
    cacheableByCdn: true,
    defaultRule: 'DIRECT',
    description: '同一 Anycast IP (104.16.132.229) 在日本直连命中东京机房，走代理命中美国机房！',
  },
  {
    id: 'nas',
    name: '家庭私有云 NAS',
    domain: 'nas.home.lan',
    originIp: '192.168.50.10',
    cdnIp: '192.168.50.10',
    cdnProvider: '无 CDN（纯局域网二层直达）',
    tokyoEdgeIp: '192.168.50.10',
    port: 445,
    protocol: 'TCP',
    usesCdn: false,
    cacheableByCdn: false,
    isLan: true,
    defaultRule: 'DIRECT',
    description: '经弱电箱千兆交换机纯二层直达，全程不出路由器与公网',
  },
];

export function findFamousWebsite(domainOrHost: string): FamousWebsiteSpec | undefined {
  const clean = domainOrHost.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  return FAMOUS_WEBSITES.find(
    (w) => clean === w.domain || clean.endsWith(`.${w.domain}`) || clean === w.id || clean === w.originIp
  );
}

export interface PcClashRuleItem {
  id: string;
  domain: string;
  action: ClashRuleAction;
  note: string;
}

export const DEFAULT_PC_CLASH_RULES: PcClashRuleItem[] = [
  { id: 'r-gemini', domain: 'gemini.google.com', action: 'PROXY', note: 'Google Gemini → 美国出口节点' },
  { id: 'r-chatgpt', domain: 'chatgpt.com', action: 'PROXY', note: 'OpenAI ChatGPT → 美国出口节点' },
  { id: 'r-youtube', domain: 'youtube.com', action: 'PROXY', note: 'YouTube → 美西节点 + GGC CDN' },
  { id: 'r-github', domain: 'github.com', action: 'PROXY', note: 'GitHub → 代理加速' },
  { id: 'r-bilibili', domain: 'bilibili.com', action: 'DIRECT', note: 'B站 → 日本本地直连 + CDN' },
  { id: 'r-cloudflare', domain: 'cloudflare.com', action: 'DIRECT', note: 'Cloudflare → 东京 Anycast 就近命中' },
  { id: 'r-nas', domain: 'nas.home.lan', action: 'DIRECT', note: '家庭内网 NAS → 绕开代理直达' },
];

export function matchPcClashRule(
  domain: string,
  rules: PcClashRuleItem[]
): { action: ClashRuleAction; matchedRule: string } {
  const clean = domain.trim().toLowerCase();
  if (clean.endsWith('.lan') || clean.startsWith('192.168.') || clean.startsWith('10.')) {
    return { action: 'DIRECT', matchedRule: 'IP-CIDR,192.168.0.0/16,DIRECT' };
  }
  for (const r of rules) {
    const pattern = r.domain.trim().toLowerCase();
    if (!pattern) continue;
    if (clean === pattern || clean.endsWith(`.${pattern}`) || clean.includes(pattern)) {
      return { action: r.action, matchedRule: `DOMAIN-SUFFIX,${r.domain},${r.action}` };
    }
  }
  return { action: 'PROXY', matchedRule: 'MATCH,US-Proxy (兜底规则)' };
}

export type CableMedium = 'wifi' | 'ethernet' | 'fiber' | 'submarine';

export interface CableSpec {
  id: string;
  from: string;
  to: string;
  medium: CableMedium;
}

export interface DeviceRuntimeConfig {
  ipAddress: string;
  wanIp?: string;
  snatEnabled?: boolean;
  vlanId?: number;
  cdnCacheHit?: boolean;
  firewallAction?: 'ALLOW' | 'DENY';
}

export interface CustomTopologyState {
  customDevices: Device3DSpec[];
  cables: CableSpec[];
  deviceConfigs: Record<string, DeviceRuntimeConfig>;
}

export function createDefaultTopologyState(): CustomTopologyState {
  return {
    customDevices: [],
    cables: [
      { id: 'c-pc-ap', from: 'pc-host', to: 'wifi-ap', medium: 'wifi' },
      { id: 'c-ap-sw', from: 'wifi-ap', to: 'lan-switch', medium: 'ethernet' },
      { id: 'c-pc-dsw', from: 'pc-host', to: 'desk-switch', medium: 'ethernet' },
      { id: 'c-dsw-sw', from: 'desk-switch', to: 'lan-switch', medium: 'ethernet' },
      { id: 'c-sw-nas', from: 'lan-switch', to: 'lan-nas', medium: 'ethernet' },
      { id: 'c-sw-fw', from: 'lan-switch', to: 'home-firewall', medium: 'ethernet' },
      { id: 'c-fw-rtr', from: 'home-firewall', to: 'home-router', medium: 'ethernet' },
      { id: 'c-rtr-ont', from: 'home-router', to: 'fiber-ont', medium: 'ethernet' },
      { id: 'c-ont-isp', from: 'fiber-ont', to: 'olt-switch', medium: 'fiber' },
      { id: 'c-olt-isp', from: 'olt-switch', to: 'isp-gateway', medium: 'fiber' },
      { id: 'c-isp-dns', from: 'isp-gateway', to: 'dns-server', medium: 'fiber' },
      { id: 'c-isp-jpixp', from: 'isp-gateway', to: 'jp-ixp', medium: 'fiber' },
      { id: 'c-jpixp-usixp', from: 'jp-ixp', to: 'us-ixp', medium: 'submarine' },
      { id: 'c-usixp-tor', from: 'us-ixp', to: 'dc-tor-switch', medium: 'fiber' },
      { id: 'c-tor-proxy', from: 'dc-tor-switch', to: 'proxy-server', medium: 'fiber' },
      { id: 'c-proxy-cfw', from: 'proxy-server', to: 'cloud-firewall', medium: 'fiber' },
      { id: 'c-jpixp-cfw', from: 'jp-ixp', to: 'cloud-firewall', medium: 'fiber' },
      { id: 'c-cfw-cdn', from: 'cloud-firewall', to: 'cdn-edge', medium: 'fiber' },
      { id: 'c-cdn-origin', from: 'cdn-edge', to: 'public-server', medium: 'fiber' },
    ],
    deviceConfigs: {
      'pc-host': { ipAddress: '192.168.1.105' },
      'desk-switch': { ipAddress: 'L2 书房交换机', vlanId: 10 },
      'wifi-ap': { ipAddress: 'L2 网桥', vlanId: 10 },
      'lan-switch': { ipAddress: 'L2 核心交换机', vlanId: 10 },
      'lan-nas': { ipAddress: '192.168.50.10' },
      'home-firewall': { ipAddress: '透明 SPI (L1~L4)', firewallAction: 'ALLOW' },
      'home-router': { ipAddress: '192.168.1.1', wanIp: '126.158.42.19', snatEnabled: true },
      'fiber-ont': { ipAddress: 'L2 光猫 ONU' },
      'olt-switch': { ipAddress: 'L2 10G OLT 汇聚', vlanId: 100 },
      'isp-gateway': { ipAddress: '126.158.0.1' },
      'jp-ixp': { ipAddress: '129.250.4.18' },
      'us-ixp': { ipAddress: '129.250.3.210' },
      'dc-tor-switch': { ipAddress: 'L2 100G 架顶 Leaf', vlanId: 200 },
      'proxy-server': { ipAddress: '45.77.120.88', snatEnabled: true },
      'cloud-firewall': { ipAddress: '云园区 NGFW (L1~L4)', firewallAction: 'ALLOW' },
      'cdn-edge': { ipAddress: '104.16.132.229', cdnCacheHit: true },
      'public-server': { ipAddress: '142.250.190.46' },
      'dns-server': { ipAddress: '223.5.5.5' },
    },
  };
}

/**
 * BFS pathfinder over the user's ACTUAL physical cables in the 3D scene.
 * Avoids passing through intermediate end-hosts (`host`/`server`/`nas`) unless they are start/target!
 */
export function findWiredDevicePath(
  cables: CableSpec[],
  startId: string,
  targetId: string,
  allDevices: Record<string, Device3DSpec>,
  excludeIds: Set<string> = new Set()
): string[] | null {
  if (startId === targetId) return [startId];
  const adj = new Map<string, string[]>();
  for (const c of cables) {
    if (!adj.has(c.from)) adj.set(c.from, []);
    if (!adj.has(c.to)) adj.set(c.to, []);
    adj.get(c.from)!.push(c.to);
    adj.get(c.to)!.push(c.from);
  }

  const visited = new Set<string>([startId]);
  const queue: string[][] = [[startId]];

  while (queue.length > 0) {
    const path = queue.shift()!;
    const curr = path[path.length - 1];
    const neighbors = adj.get(curr) ?? [];

    for (const nxt of neighbors) {
      if (visited.has(nxt) || excludeIds.has(nxt)) continue;
      if (nxt === targetId) {
        return [...path, nxt];
      }
      const spec = allDevices[nxt];
      // Do not transit through unrelated end-host PCs/NAS/DNS servers
      if (spec && (spec.category === 'host' || spec.category === 'nas' || nxt === 'dns-server')) {
        continue;
      }
      visited.add(nxt);
      queue.push([...path, nxt]);
    }
  }
  return null;
}

const CUSTOM_SLOTS: Array<[number, number]> = [
  [-11.4, 4.4],
  [-4.4, 3.2],
  [-1.6, 2.4],
  [-4.4, -5.2],
  [-11.4, -3.6],
  [4.4, 2.4],
  [7.8, 2.4],
  [-1.6, -5.2],
];

/**
 * Dynamically creates a brand-new 3D Workstation PC, L2 Switch, L1~L4 Firewall, or L3 Router
 * with realistic OSI layer boundaries and non-overlapping studio floor coordinates.
 */
export function createCustomDeviceSpec(
  kind: 'host' | 'switch' | 'router' | 'firewall',
  existingDevices: Record<string, Device3DSpec>
): { spec: Device3DSpec; defaultConfig: DeviceRuntimeConfig; autoConnectTo: string } {
  const existingList = Object.values(existingDevices);
  const sameKindCount = existingList.filter((d) => d.id.startsWith(`custom-${kind}`)).length + 1;
  const id = `custom-${kind}-${sameKindCount}`;

  // Pick first slot not occupied by an existing device
  let [x, z] = CUSTOM_SLOTS[existingList.length % CUSTOM_SLOTS.length];
  for (const [sx, sz] of CUSTOM_SLOTS) {
    const taken = existingList.some((d) => Math.hypot(d.x - sx, d.z - sz) < 2.2);
    if (!taken) {
      x = sx;
      z = sz;
      break;
    }
  }

  // Pick first open globe geographic slot not occupied by an existing device
  let geo = CUSTOM_GLOBE_SLOTS[existingList.length % CUSTOM_GLOBE_SLOTS.length];
  for (const slot of CUSTOM_GLOBE_SLOTS) {
    const taken = existingList.some((d) => {
      const dg = getDeviceGeoCoord(d.id, d);
      return Math.hypot(dg.lat - slot.lat, dg.lon - slot.lon) < 9;
    });
    if (!taken) {
      geo = slot;
      break;
    }
  }

  if (kind === 'host') {
    const ip = `192.168.1.${110 + sameKindCount}`;
    return {
      autoConnectTo: 'lan-switch',
      defaultConfig: { ipAddress: ip },
      spec: {
        id,
        name: `自定义电脑 #${sameKindCount} (Custom PC)`,
        shortLabel: `自定义电脑 #${sameKindCount}`,
        category: 'host',
        ipLabel: `LAN ${ip} · 完整主板/CPU/内存/网卡`,
        maxLayer: 'L7',
        layerCapabilityBadge: '五层完整主机 (L1~L7)',
        unpackedBoundaryNote: `你自定义新增的第 ${sameKindCount} 台局域网电脑 (${ip})，内置真实 ATX 主板、CPU、DDR5 内存、GPU 与双网卡，可直接在「我的电脑」切换为流量发起端！`,
        x,
        z,
        lat: geo.lat,
        lon: geo.lon,
        width: 3.0,
        depth: 2.2,
        closedHeight: 3.2,
        accentHex: '#0284c7',
        accentNum: 0x0284c7,
        focusCamPos: [x, 6.0, z + 11.8],
        focusCamTarget: [x, 2.0, z],
        supportedLayers: [
          {
            layer: 'L1',
            code: 'L1',
            title: '物理层 (ATX 主板 / PCIe 网卡接口)',
            subtitle: '千兆电信号发送与接收',
            roleInDevice: '通过主板 PCIe 总线驱动物理网卡将比特流送入网线。',
            packetAction: 'Bits 物理电信号',
            accentHex: '#d97706',
            accentNum: 0xd97706,
          },
          {
            layer: 'L2',
            code: 'L2',
            title: '数据链路层 (本机千兆网卡 + ARP)',
            subtitle: '封装 14B Ethernet II 帧头',
            roleInDevice: '查 ARP 表填写默认网关 MAC 地址。',
            packetAction: '封装 [ L2 Eth ]',
            accentHex: '#0891b2',
            accentNum: 0x0891b2,
          },
          {
            layer: 'L3',
            code: 'L3',
            title: '网络层 (IPv4 协议栈 + Clash TUN)',
            subtitle: `本机 IP ${ip} · 最长前缀匹配`,
            roleInDevice: '封装 20B IPv4 头部并查路由表。',
            packetAction: '封装 [ L3 IPv4 ]',
            accentHex: '#0284c7',
            accentNum: 0x0284c7,
          },
          {
            layer: 'L4',
            code: 'L4',
            title: '传输层 (OS TCP / UDP Socket)',
            subtitle: '四元组端口复用与流控',
            roleInDevice: '封装 TCP/UDP 头部并维护连接状态。',
            packetAction: '封装 [ L4 TCP/UDP ]',
            accentHex: '#6366f1',
            accentNum: 0x6366f1,
          },
          {
            layer: 'L7',
            code: 'L7',
            title: '应用层 (Antigravity / Chrome / Clash)',
            subtitle: '用户软件进程与代理核心',
            roleInDevice: '构造业务请求载荷，或由 Clash 核心执行加密代理。',
            packetAction: '生成 / 加密 L7',
            accentHex: '#059669',
            accentNum: 0x059669,
          },
        ],
      },
    };
  }

  if (kind === 'switch') {
    const vlan = 10 + sameKindCount * 10;
    return {
      autoConnectTo: 'lan-switch',
      defaultConfig: { ipAddress: `L2 扩展交换机`, vlanId: vlan },
      spec: {
        id,
        name: `自定义交换机 #${sameKindCount} (L2 Switch)`,
        shortLabel: `扩展交换机 #${sameKindCount}`,
        category: 'switch',
        ipLabel: `纯二层设备 · VLAN ${vlan} · MAC 转发`,
        maxLayer: 'L2',
        layerCapabilityBadge: '仅支持 L1~L2（扩展交换机）',
        unpackedBoundaryNote: `你新增的二层扩展交换机 (VLAN ${vlan})：只解析 L2 MAC 地址做线速端口转发，绝不解析 IP，TTL 保持不变！`,
        x,
        z,
        lat: geo.lat,
        lon: geo.lon,
        width: 2.1,
        depth: 1.5,
        closedHeight: 0.7,
        accentHex: '#0891b2',
        accentNum: 0x0891b2,
        focusCamPos: [x, 4.4, z + 6.5],
        focusCamTarget: [x, 0.35, z],
        supportedLayers: [
          {
            layer: 'L1',
            code: 'L1',
            title: '物理层 (8 口千兆扩展交换背板)',
            subtitle: '电信号整形再生与端口直通',
            roleInDevice: '连接新增电脑或下级设备，无阻塞转发比特流。',
            packetAction: '物理端口线速透传',
            accentHex: '#d97706',
            accentNum: 0xd97706,
          },
          {
            layer: 'L2',
            code: 'L2',
            title: `数据链路层 (VLAN ${vlan} · MAC CAM 表)`,
            subtitle: '仅查目的 MAC · TTL 保持不变',
            roleInDevice: '纯二层查表转发，L3/L4/L7 全程密封不拆封。',
            packetAction: '二层 MAC 转发 · TTL 不变',
            accentHex: '#0891b2',
            accentNum: 0x0891b2,
          },
        ],
      },
    };
  }

  if (kind === 'firewall') {
    return {
      autoConnectTo: 'lan-switch',
      defaultConfig: { ipAddress: `透明 SPI #${sameKindCount}`, firewallAction: 'ALLOW' },
      spec: {
        id,
        name: `自定义状态防火墙 #${sameKindCount} (Stateful NGFW)`,
        shortLabel: `扩展防火墙 #${sameKindCount}`,
        category: 'firewall',
        ipLabel: `透明串接 · L1~L4 五元组状态检测 · ACL 策略`,
        maxLayer: 'L4',
        layerCapabilityBadge: '支持 L1~L4（状态检测防火墙）',
        unpackedBoundaryNote: `你新增的第 ${sameKindCount} 台硬件状态防火墙：串接在链路中可深度查验 L3 源/目的 IP 与 L4 TCP/UDP 端口及 SYN/ACK 标志位，支持一键切换放行 (ALLOW) 或拦截 (DENY)，且不扣减 TTL、不拆解 L7 TLS 密文！`,
        x,
        z,
        lat: geo.lat,
        lon: geo.lon,
        width: 2.2,
        depth: 1.6,
        closedHeight: 1.15,
        accentHex: '#e11d48',
        accentNum: 0xe11d48,
        focusCamPos: [x, 5.2, z + 7.4],
        focusCamTarget: [x, 1.2, z],
        supportedLayers: [
          {
            layer: 'L1',
            code: 'L1',
            title: '物理层 (Trust 内网口 ⇄ Untrust 外网口)',
            subtitle: '双电口/光口串接透明网桥 (Bump-in-the-wire)',
            roleInDevice: '以硬件旁路保护串接在线路中，实现线速入站/出站比特流转发。',
            packetAction: '串接安全口物理透传',
            accentHex: '#d97706',
            accentNum: 0xd97706,
          },
          {
            layer: 'L2',
            code: 'L2',
            title: '数据链路层 (透明桥接 · 保留 MAC)',
            subtitle: '不改写 MAC 地址 · 对路由器透明隐身',
            roleInDevice: '将入站帧送入安全引擎深度检查，放行后原样从出口转发。',
            packetAction: '透明网桥送检',
            accentHex: '#0891b2',
            accentNum: 0x0891b2,
          },
          {
            layer: 'L3',
            code: 'L3',
            title: '网络层 (IP 黑白名单 & 防欺骗检查)',
            subtitle: '核验源/目的 IP 与校验和 · TTL 保持不变',
            roleInDevice: '读取 20B IPv4 首部检查源/目的地址合法性，透明模式不扣减 TTL。',
            packetAction: '校验 IP 策略 · TTL 不变',
            accentHex: '#0284c7',
            accentNum: 0x0284c7,
          },
          {
            layer: 'L4',
            code: 'L4',
            title: '传输层 (五元组 Conntrack 状态表 & ACL 裁决)',
            subtitle: '校验 TCP/UDP 端口与 SYN/ACK · ALLOW / DENY',
            roleInDevice: '比对安全策略与连接状态表：放行 (ALLOW) 或立即静默丢包 (DROP)，绝不解密 L7 TLS！',
            packetAction: 'L4 状态检测 · ALLOW / DROP',
            accentHex: '#e11d48',
            accentNum: 0xe11d48,
          },
        ],
      },
    };
  }

  // Custom L3 Router
  const lanIp = `192.168.${10 + sameKindCount}.1`;
  const wanIp = `192.168.1.${200 + sameKindCount}`;
  return {
    autoConnectTo: 'home-router',
    defaultConfig: { ipAddress: lanIp, wanIp, snatEnabled: true },
    spec: {
      id,
      name: `自定义二级路由器 #${sameKindCount} (L3 Router)`,
      shortLabel: `二级路由 #${sameKindCount}`,
      category: 'router',
      ipLabel: `LAN ${lanIp} · WAN ${wanIp} · L3 NAT`,
      maxLayer: 'L3',
      layerCapabilityBadge: '仅支持 L1~L3（二级三层路由）',
      unpackedBoundaryNote: `你新增的三层二级/软路由器 (${lanIp})：数据包每经过它一次，都会剥离重贴 L2 MAC、执行 TTL 减 1、重算 RFC 1071 校验和，并可自由开关二级 NAT！`,
      x,
      z,
      lat: geo.lat,
      lon: geo.lon,
      width: 2.2,
      depth: 1.6,
      closedHeight: 0.96,
      accentHex: '#d97706',
      accentNum: 0xd97706,
      focusCamPos: [x, 4.8, z + 6.8],
      focusCamTarget: [x, 0.85, z],
      supportedLayers: [
        {
          layer: 'L1',
          code: 'L1',
          title: '物理层 (自定义路由 LAN / WAN 千兆口)',
          subtitle: '连接子网设备与上级主路由',
          roleInDevice: '完成下级子网与上级主路由间的物理电信号收发。',
          packetAction: '子网 LAN → 上级 WAN 口',
          accentHex: '#d97706',
          accentNum: 0xd97706,
        },
        {
          layer: 'L2',
          code: 'L2',
          title: '数据链路层 (替换 L2 MAC 帧头)',
          subtitle: '剥离下级 MAC → 重贴上级路由 MAC',
          roleInDevice: '每一次三层路由转发都会彻底重写 14 字节 L2 帧头。',
          packetAction: '重封下一跳 L2 MAC',
          accentHex: '#0891b2',
          accentNum: 0x0891b2,
        },
        {
          layer: 'L3',
          code: 'L3',
          title: `网络层 (子网 ${lanIp} · TTL-1 · 可配 SNAT)`,
          subtitle: `WAN ${wanIp} · 重算 RFC 1071 校验和`,
          roleInDevice: '执行三层路由转发、TTL 减 1、校验和重算及可选的二级 NAT 源地址转换。',
          packetAction: 'TTL-1 · 重算校验 · 可选 NAT',
          accentHex: '#0284c7',
          accentNum: 0x0284c7,
        },
      ],
    },
  };
}

export interface TerminalCommandContext {
  sourceDeviceId: string;
  sourceIp: string;
  tunEnabled: boolean;
  fakeIpEnabled: boolean;
  cdnCacheHit: boolean;
  tailscaleEnabled?: boolean;
  tailscaleDerpFallback?: boolean;
  ngrokEnabled?: boolean;
  clashBypassOverlays?: boolean;
  clashRules: PcClashRuleItem[];
  topology: CustomTopologyState;
  allDevices: Record<string, Device3DSpec>;
}

export interface TerminalCommandResult {
  lines: string[];
  clear?: boolean;
  triggerDomain?: string;
  triggerDns?: boolean;
}

/**
 * Executes real PC networking CLI commands (`ping`, `traceroute`/`tracert`, `nslookup`/`dig`,
 * `curl`, `ipconfig`/`ifconfig`, `route`/`ip route`, `arp`, `help`, `clear`)
 * directly against the live 3D wired topology, Clash TUN/Rules, and CDN cache state!
 */
export function executePcTerminalCommand(
  rawInput: string,
  ctx: TerminalCommandContext
): TerminalCommandResult {
  const trimmed = rawInput.trim();
  if (!trimmed) return { lines: [] };
  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();

  if (cmd === 'clear' || cmd === 'cls') {
    return { lines: [], clear: true };
  }

  if (cmd === 'help' || cmd === '?') {
    return {
      lines: [
        '可用基础网络命令（均与当前 3D 接线、Clash TUN、Tailscale、ngrok 与 CDN 状态实时联动）：',
        '  ping <域名或IP>          测试连通性与往返时延（如 ping gemini.google.com）',
        '  traceroute <域名或IP>    逐跳探测所有 L3 路由器（等价 tracert）',
        '  nslookup <域名>          查询 DNS 解析 / 观察 Clash Fake-IP（等价 dig）',
        '  curl -I <域名>           发起真实 HTTPS 请求并查看 CDN 缓存与出口 IP',
        '  ipconfig / ifconfig      查看物理双网卡、Clash TUN (utun99) 与 Tailscale (tailscale0)',
        '  route print / ip route   查看内核 LPM 路由表（/24 > /10 > /1 > /0 与叠加冲突告警）',
        '  tailscale status         查看 Tailscale 组网虚拟 IP、P2P 打洞 / DERP 中继状态',
        '  ngrok status             查看 ngrok 反向 TLS 443 隧道映射 (localhost:3000)',
        '  arp -a                   查看局域网 ARP 硬件 MAC 缓存表',
        '  clear                    清空终端屏幕',
      ],
    };
  }

  if (cmd === 'tailscale') {
    const tsOn = ctx.tailscaleEnabled !== false;
    if (!tsOn) {
      return { lines: ['Tailscale 服务未启动 (tailscale0 DOWN)。可在上方开启 Tailscale 开关。'] };
    }
    const hijacked = ctx.tunEnabled && ctx.clashBypassOverlays === false;
    const modeStr = hijacked
      ? 'relay "clash-hijacked" (⚠️ 外层 UDP 41641 被 Clash TUN 误劫持，P2P 失效 · ~218ms)'
      : ctx.tailscaleDerpFallback
        ? 'relay "sfo-derp" (对称 NAT 降级 DERP HTTPS/443 中继 · ~138ms · WireGuard e2e 加密)'
        : 'direct 142.250.190.46:41641 (STUN UDP P2P 打洞直连 · ~102ms · 零中转)';
    return {
      lines: [
        '100.64.88.10   tokyo-workstation   macOS/Win   active; tailscale0 UP (WireGuard UDP :41641)',
        `100.64.88.20   us-gpu-box          linux       active; ${modeStr}`,
        'MagicDNS: 100.100.100.100 (*.tail-net.ts.net)  ·  路由前缀: 100.64.0.0/10 (胜过 Clash /1)',
      ],
    };
  }

  if (cmd === 'ngrok') {
    const ngOn = ctx.ngrokEnabled !== false;
    if (!ngOn) {
      return { lines: ['ngrok Agent 未运行。执行 ngrok http 3000 可穿透双层 NAT 暴露本机服务。'] };
    }
    const hijacked = ctx.tunEnabled && ctx.clashBypassOverlays === false;
    return {
      lines: [
        'ngrok Session Status:  online (TLS 1.3 :443 持久化反向隧道 → US-West Edge 45.77.120.88)',
        'Forwarding:            https://demo-app.ngrok-free.app -> http://127.0.0.1:3000',
        'OS 路由表影响:         无虚拟网卡 (纯 L7 进程主动出站打通家庭 NAT + NTT CGNAT)',
        hijacked
          ? '⚠️ 叠加警告: 当前 Clash TUN 正在劫持 ngrok 控制连接！切换 Clash 节点将导致隧道闪断。'
          : '叠加共存状态:          已配置 Clash 直连放行 ngrok.com，与双网卡/Clash/Tailscale 零冲突。',
      ],
    };
  }

  if (cmd === 'ipconfig' || cmd === 'ifconfig') {
    const lines = [
      `主机名: ${ctx.allDevices[ctx.sourceDeviceId]?.shortLabel ?? 'Tokyo-Workstation-PC'}`,
      `en0 (Wi-Fi 6E 无线网卡):   inet ${ctx.sourceIp}  netmask 255.255.255.0  gateway 192.168.1.1  MAC a4:83:e7:11:22:33`,
      `en1 (PCIe 千兆有线网卡):   inet 192.168.50.100  netmask 255.255.255.0  gateway (空/纯净内网)  MAC 00:e0:4c:50:10:00`,
    ];
    if (ctx.tailscaleEnabled !== false) {
      lines.push(
        `tailscale0 (Tailscale WG): inet 100.64.88.10/32  MTU 1280  [UP, POINTOPOINT · 路由 100.64.0.0/10]`
      );
    }
    if (ctx.tunEnabled) {
      lines.push(
        `utun99 (Clash TUN 虚拟网卡): inet 198.18.0.1/16  MTU 1500  [UP, RUNNING, POINTOPOINT · 无 L2 MAC]`
      );
    } else {
      lines.push(`(Clash TUN 未开启 — 当前仅使用应用层系统代理 127.0.0.1:7890)`);
    }
    if (ctx.ngrokEnabled !== false) {
      lines.push(`ngrok (L7 守护进程 · 无网卡): https://demo-app.ngrok-free.app -> 127.0.0.1:3000`);
    }
    return { lines };
  }

  if (cmd === 'route' || (cmd === 'ip' && parts[1]?.toLowerCase() === 'route')) {
    const lines = [
      'Kernel IPv4 Routing Table (最长前缀匹配 LPM 生效顺序: /24 > /10 > /1 > /0):',
      'Destination        Gateway          Interface        Metric  说明',
      '192.168.50.0/24    On-link          en1 (有线网卡)   10      [1] 纯净内网 NAS 直连 (/24 最优先)',
      '192.168.1.0/24     On-link          en0 (Wi-Fi 6E)   20      [2] 东京家庭局域网 (/24)',
    ];
    if (ctx.tailscaleEnabled !== false) {
      lines.push(
        '100.64.0.0/10      100.64.88.10     tailscale0 (WG)  5       [3] ★ Tailscale 组网 (/10 胜过 Clash /1)'
      );
    }
    if (ctx.tunEnabled) {
      lines.push(
        '0.0.0.0/1          198.18.0.1       utun99 (Clash)   1       [4] ★ Clash TUN 前半公网 (/1 胜过 /0)',
        '128.0.0.0/1        198.18.0.1       utun99 (Clash)   1       [4] ★ Clash TUN 后半公网 (/1 胜过 /0)'
      );
    }
    lines.push('0.0.0.0/0          192.168.1.1      en0 (Wi-Fi 6E)   25      [5] 默认网关 (东京主路由)');
    if (ctx.tunEnabled && ctx.clashBypassOverlays === false) {
      lines.push(
        '⚠️ 冲突预警: Clash 未放行 Tailscale/ngrok 外层公网隧道！外层包会落入 0.0.0.0/1 被二次代理加密！'
      );
    }
    return { lines };
  }

  if (cmd === 'arp') {
    return {
      lines: [
        '局域网 ARP 邻居缓存表 (IPv4 → 48-bit MAC):',
        '  192.168.1.1      c0:56:27:aa:bb:01   dynamic   en0  (东京家庭主路由 LAN)',
        '  192.168.50.10    52:54:00:50:00:10   dynamic   en1  (家庭私有云 NAS)',
        '  192.168.1.255    ff:ff:ff:ff:ff:ff   static    en0  (局域网广播地址)',
      ],
    };
  }

  // Commands taking a target domain / IP
  const rawArg =
    cmd === 'curl'
      ? parts.find((p, idx) => idx > 0 && !p.startsWith('-')) ?? 'gemini.google.com'
      : parts[1] ?? 'gemini.google.com';
  const targetDomain = rawArg.replace(/^https?:\/\//, '').split('/')[0];
  const site = findFamousWebsite(targetDomain);
  const resolvedDomain = site?.domain ?? targetDomain;
  const ruleMatch = matchPcClashRule(resolvedDomain, ctx.clashRules);
  const isLan = site?.isLan || resolvedDomain.startsWith('192.168.50.');
  const useProxy = !isLan && ruleMatch.action === 'PROXY' && ctx.tunEnabled;

  // Check actual physical path in user's wired topology!
  const targetNodeId = isLan
    ? 'lan-nas'
    : useProxy
      ? 'proxy-server'
      : site?.usesCdn
        ? 'cdn-edge'
        : 'public-server';

  const pathExclude = isLan
    ? new Set(['wifi-ap', 'home-firewall', 'home-router', 'fiber-ont'])
    : useProxy
      ? new Set(['cloud-firewall', 'cdn-edge', 'public-server', 'dns-server', 'lan-nas'])
      : new Set(['proxy-server', 'us-ixp', 'dc-tor-switch', 'dns-server', 'lan-nas']);

  const wiredPath = findWiredDevicePath(
    ctx.topology.cables,
    ctx.sourceDeviceId,
    targetNodeId,
    ctx.allDevices,
    pathExclude
  );

  if (cmd === 'nslookup' || cmd === 'dig') {
    if (isLan) {
      return {
        lines: [
          `Server:  192.168.1.1 (家庭主路由本地 DNS)`,
          `Name:    ${resolvedDomain}`,
          `Address: 192.168.50.10  (局域网私有地址 · 0.4ms)`,
        ],
        triggerDomain: resolvedDomain,
      };
    }
    if (ctx.tunEnabled && ctx.fakeIpEnabled) {
      const fakeIdx = (resolvedDomain.length % 40) + 11;
      return {
        lines: [
          `Server:  198.18.0.2 (Clash 内置 Fake-IP DNS · 0.2ms 零延迟签发)`,
          `Name:    ${resolvedDomain}`,
          `Address: 198.18.0.${fakeIdx}  [Fake-IP 假地址 · 命中规则: ${ruleMatch.matchedRule}]`,
          `说明: Clash 暂不发真实 DNS，等流量进 TUN 后再由${useProxy ? '美国代理节点远程无污染解析' : '本地直连解析'}！`,
        ],
        triggerDomain: resolvedDomain,
        triggerDns: false,
      };
    }
    const realIp = site ? (useProxy ? site.originIp : site.tokyoEdgeIp) : '142.250.190.46';
    return {
      lines: [
        `Server:  223.5.5.5 (上游公共 DNS · UDP/53)`,
        `Non-authoritative answer:`,
        `Name:    ${resolvedDomain}`,
        `Address: ${realIp}  (Real-IP 真实解析 · TTL 120s)`,
      ],
      triggerDomain: resolvedDomain,
      triggerDns: true,
    };
  }

  if (cmd === 'ping') {
    if (!wiredPath) {
      return {
        lines: [
          `PING ${resolvedDomain} from ${ctx.sourceIp}:`,
          `Request timeout for icmp_seq 0 — 物理链路中断！`,
          `诊断: 当前 3D 拓扑中「${ctx.allDevices[ctx.sourceDeviceId]?.shortLabel}」无法经网线/光纤连通至目标，请在「自定义组网」补接线缆。`,
        ],
        triggerDomain: resolvedDomain,
      };
    }
    if (ruleMatch.action === 'REJECT' && ctx.tunEnabled) {
      return {
        lines: [
          `PING ${resolvedDomain}:`,
          `[Clash 拦截] 命中规则 ${ruleMatch.matchedRule} — 已在 L7 主动拒绝连接！`,
        ],
        triggerDomain: resolvedDomain,
      };
    }
    const blockedFwId = wiredPath.find(
      (id) => ctx.allDevices[id]?.category === 'firewall' && ctx.topology.deviceConfigs[id]?.firewallAction === 'DENY'
    );
    if (blockedFwId) {
      return {
        lines: [
          `PING ${resolvedDomain} from ${ctx.sourceIp}:`,
          `Request timeout — [FIREWALL DROP] 被「${ctx.allDevices[blockedFwId]?.shortLabel}」L4 安全策略拦截 (ACL DENY)！`,
          `提示: 可在「自定义组网 → 设备参数配置」将该防火墙策略切回 ALLOW 放行。`,
        ],
        triggerDomain: resolvedDomain,
      };
    }
    const targetIp = isLan
      ? '192.168.50.10'
      : ctx.tunEnabled && ctx.fakeIpEnabled
        ? '198.18.0.11'
        : site?.originIp ?? '142.250.190.46';
    const baseMs = isLan ? 0.8 : useProxy ? 112.4 : site?.usesCdn ? 11.2 : 34.6;
    const finalTtl = isLan ? 64 : useProxy ? 60 : 58;
    return {
      lines: [
        `PING ${resolvedDomain} (${targetIp}): 56 data bytes [已同步驱动 3D 数据包流动]`,
        `64 bytes from ${targetIp}: icmp_seq=1 ttl=${finalTtl} time=${baseMs.toFixed(1)} ms`,
        `64 bytes from ${targetIp}: icmp_seq=2 ttl=${finalTtl} time=${(baseMs + 1.3).toFixed(1)} ms`,
        `64 bytes from ${targetIp}: icmp_seq=3 ttl=${finalTtl} time=${(baseMs - 0.6).toFixed(1)} ms`,
        `--- 3 packets transmitted, 3 received, 0.0% packet loss · 路由策略: ${useProxy ? '美国代理 (45.77.120.88)' : isLan ? '局域网直达' : '东京直连'} ---`,
      ],
      triggerDomain: resolvedDomain,
    };
  }

  if (cmd === 'traceroute' || cmd === 'tracert') {
    const lines = [
      `traceroute to ${resolvedDomain} (${site?.originIp ?? '142.250.190.46'}), 30 hops max [仅显示消耗 TTL 的 L3 设备]:`,
    ];
    if (!wiredPath) {
      lines.push(
        ` 1  * * *  物理链路已断开，无法到达下一跳网关！`,
        `提示: 交换机/Wi-Fi AP/光猫/透明防火墙不扣减 TTL，不会出现在 traceroute 中；请检查「自定义组网」接线。`
      );
      return { lines, triggerDomain: resolvedDomain };
    }
    let hopNum = 1;
    let accMs = 1.2;
    const fullPath = [...wiredPath];
    if (useProxy && !fullPath.includes('cdn-edge')) fullPath.push('cdn-edge');
    if ((useProxy || !ctx.cdnCacheHit || !site?.cacheableByCdn) && !isLan && !fullPath.includes('public-server')) {
      fullPath.push('public-server');
    }
    for (let i = 1; i < fullPath.length; i++) {
      const dev = ctx.allDevices[fullPath[i]];
      if (!dev) continue;
      if (dev.category === 'firewall') {
        if (ctx.topology.deviceConfigs[dev.id]?.firewallAction === 'DENY') {
          lines.push(` ${String(hopNum).padStart(2, ' ')}  * * *   [FIREWALL DROP] 被「${dev.shortLabel}」L4 策略丢弃！`);
          return { lines, triggerDomain: resolvedDomain };
        }
        // Transparent inline SPI firewalls do not decrement TTL, so they remain invisible to traceroute!
        continue;
      }
      // Authentic networking physics: L2-only devices (AP / Switch / ONT) do NOT decrement TTL so they are invisible to traceroute!
      if (dev.maxLayer === 'L2') continue;
      const ip = ctx.topology.deviceConfigs[dev.id]?.ipAddress ?? dev.ipLabel.split(' ')[0];
      if (dev.id === 'us-ixp') accMs += 94.5;
      else if (dev.id === 'proxy-server') accMs += 4.2;
      else if (dev.id === 'cdn-edge') accMs += 2.6;
      else accMs += 3.1;
      lines.push(
        ` ${String(hopNum).padStart(2, ' ')}  ${ip.padEnd(16, ' ')}  ${accMs.toFixed(1).padStart(6, ' ')} ms   (${dev.shortLabel} · ${dev.maxLayer === 'L3' ? 'TTL-1' : '终点/代理'})`
      );
      hopNum += 1;
    }
    lines.push(`注: Wi-Fi AP / 各级交换机 / 光猫 / 透明防火墙不扣减 TTL，因此真实 traceroute 中它们是“隐身”的！`);
    return { lines, triggerDomain: resolvedDomain };
  }

  if (cmd === 'curl') {
    if (!wiredPath) {
      return {
        lines: [`curl: (6) Could not resolve/connect to ${resolvedDomain} — 物理网线/光纤已断开`],
        triggerDomain: resolvedDomain,
      };
    }
    if (ruleMatch.action === 'REJECT' && ctx.tunEnabled) {
      return {
        lines: [`curl: (7) Failed to connect — Clash 规则 ${ruleMatch.matchedRule} 已拦截`],
        triggerDomain: resolvedDomain,
      };
    }
    const blockedFwId = wiredPath.find(
      (id) => ctx.allDevices[id]?.category === 'firewall' && ctx.topology.deviceConfigs[id]?.firewallAction === 'DENY'
    );
    if (blockedFwId) {
      return {
        lines: [
          `curl: (28) Connection timed out — [FIREWALL DROP] 被「${ctx.allDevices[blockedFwId]?.shortLabel}」L4 ACL 策略拦截！`,
        ],
        triggerDomain: resolvedDomain,
      };
    }
    const exitIp = isLan
      ? ctx.sourceIp
      : useProxy
        ? '45.77.120.88 (美国洛杉矶 US)'
        : `${ctx.topology.deviceConfigs['home-router']?.wanIp ?? '126.158.42.19'} (日本东京 JP)`;
    const hitCdn = Boolean(site?.usesCdn && site.cacheableByCdn && ctx.cdnCacheHit);
    const blockedByGeo = Boolean(site?.geoChecksUsIp && !useProxy);
    return {
      lines: [
        `> GET / HTTP/2  Host: ${resolvedDomain}  [已触发 3D 链路演示]`,
        blockedByGeo ? `< HTTP/2 403 Forbidden (地区访问策略受限)` : `< HTTP/2 200 OK`,
        `< x-client-ip: ${exitIp}`,
        site?.usesCdn
          ? `< x-cdn-edge: ${site.cdnProvider} · x-cache: ${hitCdn ? 'HIT (边缘直接命中!)' : 'MISS (回源站处理)'}`
          : `< server: Home-LAN-NAS-SMB`,
        `< x-clash-policy: ${ctx.tunEnabled ? ruleMatch.matchedRule : '绕过 Clash (未开 TUN)'}`,
      ],
      triggerDomain: resolvedDomain,
    };
  }

  return {
    lines: [`bash: ${cmd}: 未知命令。输入 help 查看支持的真实网络命令（ping / traceroute / nslookup / curl / ipconfig / route / arp）。`],
  };
}
