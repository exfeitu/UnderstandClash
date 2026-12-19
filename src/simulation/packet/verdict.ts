import { buildClashRouteTable, buildClashRules } from '../clashEngine';
import { buildDualNicRouteTable, findBestRoute, ipToInt, matchesRoute } from '../dualNicEngine';
import type { ClashConfig, DualNicConfig, LabMode } from '../types';
import {
  type PacketDraft,
  type BitwiseRouteEvaluation,
  type MutatedPacketVerdict,
} from './types';
import { isValidIpv4, isValidIpv6, ipToBinaryDotted } from './primitives';
import { encodePacketFrame } from './frame';

/**
 * Interactive Packet Sandbox Evaluator:
 * Takes any learner-modified PacketDraft and runs live RFC 1071 checksum validation,
 * bitwise LPM route matching, and Clash Rule Waterfall evaluation!
 */
export function evaluateMutatedPacket(
  mode: LabMode,
  draft: PacketDraft,
  dualConfig: DualNicConfig,
  clashConfig: ClashConfig
): MutatedPacketVerdict {
  const frame = encodePacketFrame(draft);
  const routes = mode === 'dual-nic' ? buildDualNicRouteTable(dualConfig) : buildClashRouteTable(clashConfig);

  // If Clash anti-loop socket binding is enabled, exclude TUN injected routes during LPM!
  const effectiveRoutes =
    mode === 'clash' && draft.socketBoundToPhysNic
      ? routes.filter((r) => !r.isTunInjected)
      : routes;

  const isV6Dst = isValidIpv6(draft.dstIp);
  if (isV6Dst) {
    return {
      frame,
      severity: draft.ttl <= 0 ? 'danger' : 'ok',
      headline:
        draft.ttl <= 0
          ? 'IPv6 Hop Limit = 0 · 路由器丢弃并回发 ICMPv6 Time Exceeded'
          : `IPv6 全球单播直连 (${draft.srcIp} → ${draft.dstIp}) · 端到端零 NAT`,
      detail:
        draft.ttl <= 0
          ? 'Hop Limit 归零，三层 IPv6 路由器丢弃该包并回送 ICMPv6 Type 3 (Time Exceeded)。'
          : '采用 RFC 8200 定长 40 字节 IPv6 首部与 0x86DD 以太网类型：家庭路由与运营商直接按 128 位前缀纯路由转发，无需 SNAT/PAT 地址转换，也无需重算 L3 校验和！',
      routeEvaluations: [],
      winningRoute: null,
    };
  }

  const validDst = isValidIpv4(draft.dstIp);
  const { best } = validDst ? findBestRoute(draft.dstIp, effectiveRoutes) : { best: null };
  const dstBinary = validDst ? ipToBinaryDotted(draft.dstIp) : '无效 IPv4';

  const routeEvaluations: BitwiseRouteEvaluation[] = routes.map((route) => {
    const bypassedByAntiLoop = mode === 'clash' && Boolean(draft.socketBoundToPhysNic) && Boolean(route.isTunInjected);
    const matched = validDst && !bypassedByAntiLoop && matchesRoute(draft.dstIp, route.destination, route.prefixLength);
    const isWinner = Boolean(best && best.id === route.id);
    const routeBinary = ipToBinaryDotted(route.destination);

    let reason = '前导网络位不匹配';
    if (!validDst) {
      reason = '目的 IP 格式非法';
    } else if (bypassedByAntiLoop) {
      reason = '防环路 Socket 绑定物理网卡：内核强制跳过此 TUN 路由';
    } else if (matched) {
      const mask = route.prefixLength === 0 ? 0 : (0xffffffff << (32 - route.prefixLength)) >>> 0;
      const dstMasked = (ipToInt(draft.dstIp) & mask) >>> 0;
      const routeMasked = (ipToInt(route.destination) & mask) >>> 0;
      reason = isWinner
        ? `前 ${route.prefixLength} 位完全一致 (0x${dstMasked.toString(16)} == 0x${routeMasked.toString(16)})，前缀最长且 Metric=${route.metric} 胜出`
        : `前 ${route.prefixLength} 位匹配，但败给更长前缀或更低 Metric 的胜出路由`;
    }

    return { route, dstBinary, routeBinary, matched, isWinner, reason };
  });

  // Hard IPv4 / TCP wire-level failures first!
  if (!validDst) {
    return {
      frame,
      severity: 'danger',
      headline: 'IP 地址格式无效，协议栈拒绝封包',
      detail: `请输入合法的 IPv4（如 192.168.50.10、142.250.190.46）或 IPv6 地址（如 2404:6800:4005:81a::200e）。`,
      routeEvaluations,
      winningRoute: null,
    };
  }

  if (!frame.ipv4ChecksumValid) {
    return {
      frame,
      severity: 'danger',
      headline: `硬件/内核校验和失败 (${frame.ipv4ChecksumHex}) · 静默丢包`,
      detail:
        'IPv4 接收端按 RFC 1071 对 20 字节头部做 16 位反码求和，结果不等于 0xFFFF。网卡与内核会立刻静默丢弃该损坏包，根本不会进入路由转发或 Clash！',
      routeEvaluations,
      winningRoute: best,
    };
  }

  if (draft.ttl <= 0) {
    return {
      frame,
      severity: 'danger',
      headline: 'TTL = 0 · 路由器强制丢弃并回发 ICMP Time Exceeded (Type 11)',
      detail:
        '数据包生存时间已耗尽，任何三层路由器收到后都会立即丢弃并向源 IP 回送 ICMP 超时报文（这正是 traceroute 的底层原理）。',
      routeEvaluations,
      winningRoute: best,
    };
  }

  if (draft.protocol === 'TCP' && draft.tcpFlags.rst) {
    return {
      frame,
      severity: 'warn',
      headline: 'TCP RST (0x04) 标志位已置位 · 连接立即强制复位',
      detail:
        '携带 RST 的 TCP 报文会立刻撕毁对应四元组连接（例如 Allow LAN 关闭时，本机内核对 7890 端口的局域网 SYN 直接回发 RST+ACK）。',
      routeEvaluations,
      winningRoute: best,
    };
  }

  if (mode === 'dual-nic') {
    if (!best) {
      return {
        frame,
        severity: 'ok',
        headline: '无匹配路由 (ENETUNREACH) · 本机安全拦截',
        detail: `目的 IP ${draft.dstIp} 未命中任何路由表项，且当前不存在 0.0.0.0/0 默认路由，内核在发往物理网卡前直接拦截，纯净内网零泄漏。`,
        routeEvaluations,
        winningRoute: null,
      };
    }

    if (best.id === 'eth-default') {
      return {
        frame,
        severity: 'danger',
        headline: `⚠️ 流量泄漏：${draft.dstIp} 误中危险有线默认网关 (192.168.50.1)`,
        detail: `数据包将贴上内网源 IP 192.168.50.100 经 Ethernet 灌入家庭纯净内网！请将有线网卡默认网关留空。`,
        routeEvaluations,
        winningRoute: best,
      };
    }

    const ttlWarning =
      draft.ttl === 1 && best.gateway !== '在链路上'
        ? ' 注意：当前 TTL=1，到达下一跳网关减 1 后将归零并被网关丢弃！'
        : '';

    return {
      frame,
      severity: draft.ttl === 1 && best.gateway !== '在链路上' ? 'warn' : 'ok',
      headline: `命中路由 ${best.destination}/${best.prefixLength} → ${best.interfaceLabel} (${best.gateway})`,
      detail: `最长前缀匹配胜出：${best.source}（Metric ${best.metric}）。${ttlWarning}`,
      routeEvaluations,
      winningRoute: best,
    };
  }

  // Mode 2: Clash (Mihomo) live evaluation
  const isFakeIpDst = matchesRoute(draft.dstIp, '198.18.0.0', 16);
  const rules = buildClashRules(clashConfig);
  const domain = draft.domain.trim().toLowerCase();

  // Check if packet enters Clash (TUN route or loopback :7890 or LAN :7890)
  const entersClashViaTun = Boolean(best?.isTunInjected) && !draft.socketBoundToPhysNic;
  const entersClashViaProxyPort =
    draft.dstPort === 7890 && (draft.dstIp === '127.0.0.1' || (draft.dstIp === '192.168.50.100' && clashConfig.allowLan));

  if (draft.dstPort === 7890 && draft.dstIp === '192.168.50.100' && !clashConfig.allowLan) {
    return {
      frame,
      severity: 'danger',
      headline: 'Allow LAN 已关闭 · 拒绝局域网代理入站 (TCP RST)',
      detail: 'Clash 当前仅绑定 127.0.0.1:7890，发往局域网 IP 192.168.50.100:7890 的数据包会被内核直接回复 RST 拒绝。',
      routeEvaluations,
      winningRoute: best,
    };
  }

  if (!entersClashViaTun && !entersClashViaProxyPort) {
    return {
      frame,
      severity: draft.socketBoundToPhysNic ? 'ok' : 'warn',
      headline: draft.socketBoundToPhysNic
        ? `防环路出站生效：跳过 TUN 路由，经 ${best?.interfaceLabel ?? '物理网卡'} 直发`
        : `未进入 Clash 内核：直接命中 ${best ? `${best.destination}/${best.prefixLength} (${best.interfaceLabel})` : '无路由'}`,
      detail: draft.socketBoundToPhysNic
        ? 'Socket 已通过 SO_BINDTODEVICE / IP_UNICAST_IF 绑定物理网卡，成功绕开 0.0.0.0/1 虚拟路由防止死循环。'
        : '该数据包未命中 Clash-TUN 路由且未发往 :7890 入站端口，已绕过代理直接由物理网卡发出。',
      routeEvaluations,
      winningRoute: best,
    };
  }

  // Evaluate Clash Rule Waterfall live!
  const fakeIpRestoredDomain = isFakeIpDst ? domain || 'google.com' : undefined;
  const effectiveDomain = isFakeIpDst || entersClashViaProxyPort || draft.l7Type === 'TLS_CLIENT_HELLO' ? domain : '';
  const ruleSteps: Array<{ rule: string; status: 'matched' | 'skipped' | 'paused_dns'; note: string }> = [];
  let matchedRule = 'MATCH,PROXY';
  let policy = 'PROXY';
  let dnsLeakTriggered = false;

  for (const r of rules) {
    if (r.id === 'rule-geoip-cn') {
      if (effectiveDomain && !r.hasNoResolve) {
        dnsLeakTriggered = true;
        const isCnDomain = effectiveDomain.endsWith('bilibili.com') || effectiveDomain.endsWith('baidu.com');
        if (isCnDomain) {
          ruleSteps.push({
            rule: r.expression,
            status: 'matched',
            note: `暂停并向上游 DNS 解析 ${effectiveDomain}，归属 CN → 命中 DIRECT`,
          });
          matchedRule = r.expression;
          policy = 'DIRECT';
          break;
        }
        ruleSteps.push({
          rule: r.expression,
          status: 'paused_dns',
          note: `⚠️ 无 no-resolve！被迫暂停并向上游 223.5.5.5 解析 ${effectiveDomain}（DNS 泄露），非 CN 跳过`,
        });
        continue;
      }
      if (effectiveDomain && r.hasNoResolve) {
        ruleSteps.push({
          rule: r.expression,
          status: 'skipped',
          note: '带 no-resolve：目标含域名，直接跳过不触发本地 DNS',
        });
        continue;
      }
      if (draft.dstIp.startsWith('119.') || draft.dstIp.startsWith('110.')) {
        ruleSteps.push({ rule: r.expression, status: 'matched', note: `纯 IP ${draft.dstIp} 属 CN → DIRECT` });
        matchedRule = r.expression;
        policy = 'DIRECT';
        break;
      }
      ruleSteps.push({ rule: r.expression, status: 'skipped', note: `IP ${draft.dstIp} 非 CN，跳过` });
      continue;
    }

    if (r.id === 'rule-google') {
      if (effectiveDomain.endsWith('google.com')) {
        ruleSteps.push({ rule: r.expression, status: 'matched', note: `命中域名后缀 google.com → PROXY` });
        matchedRule = r.expression;
        policy = 'PROXY';
        break;
      }
      ruleSteps.push({ rule: r.expression, status: 'skipped', note: '域名不匹配 google.com' });
      continue;
    }

    if (r.id === 'rule-bilibili') {
      if (effectiveDomain.endsWith('bilibili.com')) {
        ruleSteps.push({ rule: r.expression, status: 'matched', note: `命中域名后缀 bilibili.com → DIRECT` });
        matchedRule = r.expression;
        policy = 'DIRECT';
        break;
      }
      ruleSteps.push({ rule: r.expression, status: 'skipped', note: '域名不匹配 bilibili.com' });
      continue;
    }

    if (r.id === 'rule-ip-8888') {
      if (draft.dstIp === '8.8.8.8') {
        ruleSteps.push({ rule: r.expression, status: 'matched', note: '命中纯 IP 8.8.8.8/32 → PROXY' });
        matchedRule = r.expression;
        policy = 'PROXY';
        break;
      }
      ruleSteps.push({ rule: r.expression, status: 'skipped', note: '目的 IP 非 8.8.8.8' });
      continue;
    }

    if (r.id === 'rule-match') {
      ruleSteps.push({ rule: r.expression, status: 'matched', note: '兜底规则命中 → PROXY' });
      matchedRule = r.expression;
      policy = 'PROXY';
      break;
    }
  }

  return {
    frame,
    severity: dnsLeakTriggered ? 'danger' : policy === 'PROXY' ? 'proxy' : 'ok',
    headline: dnsLeakTriggered
      ? `⚠️ Clash 已接管但触发 GEOIP DNS 泄露！最终命中 ${matchedRule}`
      : `Clash ${entersClashViaTun ? 'TUN' : 'Mixed :7890'} 接管成功 → 命中 ${matchedRule} (${policy})`,
    detail: isFakeIpDst
      ? `检测到 Fake-IP (${draft.dstIp})，内核立即反查内存映射还原域名「${fakeIpRestoredDomain}」，按规则瀑布流执行 ${policy}，出站时将通过防环路 Socket 绑定物理网卡发出。`
      : `数据包进入 Clash 核心完成分流判定（策略：${policy}），出站时将以物理网卡直连或代理加密隧道重新封包。`,
    routeEvaluations,
    winningRoute: best,
    clashRuleOutcome: {
      matchedRule,
      policy,
      dnsLeakTriggered,
      fakeIpRestoredDomain,
      steps: ruleSteps,
    },
  };
}
