import type { LabMode, RouteEntry } from '../simulation/types';
import type { KnowledgeArticle, KnowledgeTopicId } from './types';
import { dualNicArticles } from './dualNicArticles';
import { clashArticles } from './clashArticles';

export * from './types';
export * from './guidedLabs';

export const KNOWLEDGE_BASE: Record<KnowledgeTopicId, KnowledgeArticle> = {
  ...dualNicArticles,
  ...clashArticles,
};

export function explainRouteEntry(route: RouteEntry): KnowledgeArticle {
  if (route.isTunInjected && route.prefixLength === 1) {
    return KNOWLEDGE_BASE['tun-split-route'];
  }
  if (route.isTunInjected && route.prefixLength === 16) {
    return KNOWLEDGE_BASE['fakeip-principle'];
  }
  if (route.isDangerous) {
    return KNOWLEDGE_BASE['eth-gateway-danger'];
  }
  if (route.isPersistent) {
    return KNOWLEDGE_BASE['static-route-cmd'];
  }

  const isOnLink = route.gateway === '在链路上';
  const isDefault = route.prefixLength === 0;

  return {
    id: 'lpm-principle',
    title: `路由条目拆解：${route.destination}/${route.prefixLength}`,
    category: '路由表逐行精读',
    layerTag: `掩码 ${route.netmask} · 跃点数 ${route.metric}`,
    analogyTitle: isDefault
      ? '这是一条“兜底总路线”：凡是表里找不到更精确地址的包裹，全走这里！'
      : isOnLink
        ? '这是一条“同小区直达路线”：目标就在眼前同一网段，不用经过路由器！'
        : '这是一条“指定中转路线”：去这个号段的包裹，交给指定网关转发！',
    analogy: isDefault
      ? `前缀长度为 /0（0.0.0.0/0），代表匹配全互联网所有 IPv4 地址。它的优先级最低，只有当目标 IP 不匹配任何 /24、/16、/8、/1 路由时才会落到这里，经由 ${route.interfaceLabel} 发给网关 ${route.gateway}。`
      : isOnLink
        ? `“在链路上 (On-link)”的意思是：目标网段 ${route.destination}/${route.prefixLength} 就直接插在 ${route.interfaceLabel} (${route.interfaceIp}) 这张网卡对应的局域网上，系统直接用 ARP 喊一声就能点对点直发，完全不需要填写默认网关！`
        : `目标网段 ${route.destination}/${route.prefixLength} 需要通过下一跳网关 ${route.gateway} 转交，从 ${route.interfaceLabel} 发出。`,
    howItWorks: [
      `网络目标与前缀：${route.destination}/${route.prefixLength}（对应子网掩码 ${route.netmask}），前缀数字越大（/24 > /8 > /1 > /0），优先级越高。`,
      `下一跳网关：${route.gateway}${isOnLink ? '（表示同网段直连，无需路由器中转）' : '（数据包先交给这台设备继续转发）'}。`,
      `出站接口：${route.interfaceIp} (${route.interfaceLabel})，数据包将贴上这张网卡的源 IP 离开本机。`,
      `跃点数 (Metric = ${route.metric})：代表“路径开销/运费”，只有当两条路由前缀长度完全相同时，系统才会选 Metric 更小的那一条。`,
    ],
    pitfalls: [
      {
        myth: '“路由表里网关写着『在链路上』是不是代表网线没插好或者配置丢了？”',
        truth: '恰恰相反！“在链路上 (On-link)”说明目标就在你直连的局域网里，直接二层通信，速度最快、延迟最低！',
      },
    ],
    relatedTopics: ['lpm-principle', 'route-engine', 'nic-eth'],
  };
}

export function getPacketXRay(
  mode: LabMode,
  nodeId: string,
  packetLabel: string,
  targetDisplay: string
): { src: string; dst: string; actionSummary: string } {
  if (mode === 'dual-nic') {
    const isReverse = targetDisplay.startsWith('NAS →');
    return {
      src: isReverse ? 'NAS (192.168.50.10)' : '笔记本应用 (本机)',
      dst: isReverse ? '公网 baidu.com (110.242.68.66)' : targetDisplay,
      actionSummary: packetLabel,
    };
  }
  const srcMap: Record<string, string> = {
    'google.com:443': 'Chrome 浏览器 (chrome.exe)',
    'bilibili.com:443': 'Chrome 浏览器 (chrome.exe)',
    '8.8.8.8 (纯 IP 流量)': 'Game.exe (不支持系统代理)',
    '192.168.50.25 → :7890 → github.com': '内网设备 (192.168.50.25)',
  };
  return {
    src: srcMap[targetDisplay] ?? `节点 ${nodeId}`,
    dst: targetDisplay,
    actionSummary: packetLabel,
  };
}
