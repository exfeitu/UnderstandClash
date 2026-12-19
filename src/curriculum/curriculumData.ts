import type { CurriculumNode, CurriculumStage } from './types';
import { networkBasicsNodes } from './stages/networkBasics';
import { proxyBasicsNodes } from './stages/proxyBasics';
import { osNetworkingNodes } from './stages/osNetworking';
import { dnsNodes } from './stages/dns';
import { mihomoNodes } from './stages/mihomo';
import { routingRulesNodes } from './stages/routingRules';
import { proxyProtocolsNodes } from './stages/proxyProtocols';
import { goSourceNodes } from './stages/goSource';
import { kernelDevelopmentNodes } from './stages/kernelDevelopment';

export const CURRICULUM_STAGES: CurriculumStage[] = [
  {
    id: 1,
    title: '阶段 1 · 计算机网络基础',
    subtitle: 'TCP/IP 分层、TCP 连接状态、IP 路由与 NAT 隔离',
    graduationPillar: '网络请求生命周期地基',
  },
  {
    id: 2,
    title: '阶段 2 · 网络代理技术',
    subtitle: 'HTTP CONNECT、SOCKS5 协议与系统代理 vs TUN',
    graduationPillar: '代理流量入口机制',
  },
  {
    id: 3,
    title: '阶段 3 · 操作系统网络机制',
    subtitle: 'TUN 虚拟网卡、0/1 路由接管与防死循环 Socket 绑定',
    graduationPillar: '三层透明接管与防环路',
  },
  {
    id: 4,
    title: '阶段 4 · DNS 系统',
    subtitle: 'DNS 污染与泄露、Redir-Host vs Fake-IP 与域名恢复',
    graduationPillar: '零延迟无污染域名解析',
  },
  {
    id: 5,
    title: '阶段 5 · Mihomo 内核架构',
    subtitle: 'Mixed/TUN 入站、Tunnel 调度管道与 Proxy Adapter',
    graduationPillar: '内核数据面与控制面架构',
  },
  {
    id: 6,
    title: '阶段 6 · 规则引擎和策略组',
    subtitle: '瀑布流匹配、GEOIP no-resolve 陷阱与策略组调度',
    graduationPillar: '精准分流与高可用出站',
  },
  {
    id: 7,
    title: '阶段 7 · 代理协议和加密技术',
    subtitle: 'TLS/SNI、Shadowsocks/Trojan/VLESS 与 UDP/QUIC',
    graduationPillar: '安全传输与协议封装',
  },
  {
    id: 8,
    title: '阶段 8 · Go 语言与源码阅读',
    subtitle: 'Goroutine/Channel 并发与 Mihomo 核心 Go 源码走读',
    graduationPillar: '真实内核代码阅读与修改',
  },
  {
    id: 9,
    title: '阶段 9 · 内核开发',
    subtitle: '从零构建简化代理内核（Mixed + Router + Anti-Loop Dialer）',
    graduationPillar: '独立开发代理内核毕业实战',
  },
];

export const CURRICULUM_NODES: CurriculumNode[] = [
  ...networkBasicsNodes,
  ...proxyBasicsNodes,
  ...osNetworkingNodes,
  ...dnsNodes,
  ...mihomoNodes,
  ...routingRulesNodes,
  ...proxyProtocolsNodes,
  ...goSourceNodes,
  ...kernelDevelopmentNodes,
];

export const CURRICULUM_NODE_MAP: Record<string, CurriculumNode> = Object.fromEntries(
  CURRICULUM_NODES.map((n) => [n.id, n])
);
