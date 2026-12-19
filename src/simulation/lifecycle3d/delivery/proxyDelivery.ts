import { encodePacketFrame } from '../../packetEngine';
import { findWiredDevicePath } from '../../networkSandbox';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';
import { resolveWiredRoute, type WiredTraversal } from './wiredTraversal';
import type { OutboundPacket } from './host';

export function deliverViaProxy(ctx: FlowContext, wire: WiredTraversal, outbound: OutboundPacket, proxyIp: string): Lifecycle3DPlan {
  const {
    intervention,
    topology,
    allDevices,
    sourceDeviceId,
    sourceLabel,
    cdnCacheHit,
    site,
    pushStage,
    finish,
  } = ctx;
  const { traverseWiredHops, emitLinkCutDrop } = wire;
  const { pcWifiFrame } = outbound;

  const leg1Path = resolveWiredRoute(
    topology.cables,
    sourceDeviceId,
    'proxy-server',
    allDevices,
    new Set(['cloud-firewall', 'cdn-edge', 'public-server', 'dns-server', 'lan-nas']),
    true
  );
  if (!leg1Path) {
    emitLinkCutDrop('美国代理节点 (US-West VPS)', pcWifiFrame);
    return finish();
  }

  const walk1 = traverseWiredHops(leg1Path.slice(1, -1), pcWifiFrame, {
    goingToUsProxy: true,
    finalTargetLabel: `美国洛杉矶代理节点 (${proxyIp})`,
  });
  const hopState = walk1.lastFrame.draft;
  if (!walk1.ok) {
    return finish();
  }

  // Stage A: US-West Proxy Server unpacks L1->L7, decrypts Japan tunnel, swaps source IP to US IP!
  const originIp = site?.originIp ?? '142.250.190.46';
  const usOutboundFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: true,
      srcMac: '00:50:56:aa:45:77',
      dstMac: '42:01:0a:8e:fa:01',
      srcIp: proxyIp,
      dstIp: originIp,
      ttl: 64,
      dstPort: 443,
      l7Type: 'TLS_CLIENT_HELLO',
    })
  );

  const proxyToCdnPath = findWiredDevicePath(
    topology.cables,
    'proxy-server',
    'cdn-edge',
    allDevices,
    new Set(['us-ixp', 'dc-tor-switch', 'jp-ixp', 'isp-gateway', 'public-server', 'dns-server', 'lan-nas'])
  );
  const hasProxyToCdn = Boolean(proxyToCdnPath);
  pushStage({
    id: 'us-proxy-l7-relay',
    deviceId: 'proxy-server',
    activeLayer: 'L7',
    phaseLabel: `美国代理节点 (${proxyIp}) · L1→L7 解密并换 US IP`,
    title: `美国节点拆封五层解密日本隧道 → 以美国 IP ${proxyIp} 转发「${intervention.domain}」`,
    detail: `全程第一台重新拆封到 L7 的远程主机：剥离来自日本 ${hopState.srcIp} 的外层包，在 L7 解密出「${intervention.domain}」，在当地解析为 ${originIp}，并以美国源 IP ${proxyIp} 重新封装发出 (新 TTL=64)！`,
    whereNow: `美国洛杉矶代理节点 (${proxyIp}) · L7 代理服务端`,
    operator: '美国代理服务端 (Trojan/VLESS 解密 + 换美国源 IP)',
    nextDestination: hasProxyToCdn
      ? `以美国 IP ${proxyIp} 经云园区防火墙发往「CDN 边缘节点」(${site?.cdnProvider ?? 'Google / Cloudflare Edge'})`
      : `以美国 IP ${proxyIp} 发往「目标源站服务器」(${originIp}:443)`,
    encapsulationAction: `解密日本隧道 → 换美国源 IP ${proxyIp}`,
    shells: { l7: true, l4: true, l3: true, l2: usOutboundFrame.draft.hasEthernet },
    frame: usOutboundFrame,
    tone: 'violet',
  });

  // Traverse intermediate hops between US Proxy and CDN Edge (e.g., cloud-firewall NGFW!)
  if (proxyToCdnPath && proxyToCdnPath.length > 2) {
    const walkCloudFw = traverseWiredHops(proxyToCdnPath.slice(1, -1), usOutboundFrame, {
      goingToUsProxy: false,
      finalTargetLabel: `CDN 边缘节点 (${site?.cdnProvider ?? 'Google / Cloudflare Edge'})`,
    });
    if (!walkCloudFw.ok) {
      return finish();
    }
  }

  // Stage B: CDN / Anycast Edge PoP (Either X-Cache: HIT termination OR X-Cache: MISS pass-through to Origin!)
  const hitCdnHere = Boolean(site?.usesCdn && site.cacheableByCdn && cdnCacheHit);
  if (hasProxyToCdn) {
    const cdnFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: '42:01:0a:8e:fa:01',
        dstMac: '00:1a:11:cd:0e:01',
        srcIp: proxyIp,
        dstIp: originIp,
        ttl: 63,
        dstPort: 443,
        l7Type: 'TLS_CLIENT_HELLO',
      })
    );

    if (hitCdnHere) {
      pushStage({
        id: 'cdn-edge-l7-hit',
        deviceId: 'cdn-edge',
        activeLayer: 'L7',
        phaseLabel: 'CDN 边缘节点 · L7 缓存命中 [ X-Cache: HIT ]',
        title: `${site?.cdnProvider ?? 'CDN 边缘节点'} 直接命中缓存！无需访问源站服务器`,
        detail: `CDN 边缘节点在美西机房完成 TLS 终结与缓存查找，命中静态/视频分片缓存 (X-Cache: HIT)，毫秒级直接返回响应给美国代理节点，大幅减轻源站压力！`,
        whereNow: `CDN 边缘节点 (${site?.cdnProvider ?? 'Anycast Edge'}) · L7 边缘缓存`,
        operator: 'CDN 边缘反向代理 + 内存/NVMe 缓存引擎 (X-Cache: HIT)',
        nextDestination: `已命中边缘缓存！直接沿「美国代理 → 跨洋海缆 → 东京主路由 → ${sourceLabel}」返回`,
        encapsulationAction: 'CDN 边缘命中 [ X-Cache: HIT · 无需回源 ]',
        shells: { l7: true, l4: false, l3: false, l2: false },
        frame: encodePacketFrame({ ...cdnFrame.draft, hasEthernet: false }),
        tone: 'emerald',
      });
      return finish();
    }

    pushStage({
      id: 'cdn-edge-miss-pass',
      deviceId: 'cdn-edge',
      activeLayer: 'L3',
      phaseLabel: `CDN 边缘节点 · ${site?.cacheableByCdn ? '缓存未命中 (MISS) 回源' : '动态请求透传回源'}`,
      title: `${site?.cdnProvider ?? 'Google / CDN 边缘节点'} 检验美国 IP ${proxyIp} → 回源转发至 ${originIp}`,
      detail: site?.cacheableByCdn
        ? `你已关闭 CDN 缓存命中开关 (X-Cache: MISS)！边缘节点未命中本地缓存，继续向后端源站服务器发起回源拉取。`
        : `「${intervention.domain}」属于实时动态计算/AI 推理请求，无法静态缓存，CDN/GFE 边缘节点校验来源为美国 IP ${proxyIp} 后经骨干内网高速回源！`,
      whereNow: `CDN / Anycast 边缘节点 (${site?.cdnProvider ?? 'Google GFE Edge'})`,
      operator: 'CDN 边缘接入网关 (Anycast 选路 + 回源连接池)',
      nextDestination: `经数据中心 400G 光纤回源直送「${site?.name ?? '目标源站服务器'}」(${originIp}:443)`,
      encapsulationAction: `${site?.cacheableByCdn ? 'X-Cache: MISS' : '动态推理不可缓存'} · 回源转发`,
      shells: { l7: true, l4: true, l3: true, l2: cdnFrame.draft.hasEthernet },
      frame: cdnFrame,
      tone: 'sky',
    });
  }

  // Verify physical link to Origin Server (`public-server`)
  const leg2Start = hasProxyToCdn ? 'cdn-edge' : 'proxy-server';
  const leg2Path = findWiredDevicePath(
    topology.cables,
    leg2Start,
    'public-server',
    allDevices,
    new Set(['us-ixp', 'jp-ixp', 'isp-gateway'])
  );
  if (!leg2Path) {
    emitLinkCutDrop('目标源站服务器', usOutboundFrame);
    return finish();
  }

  // Stage C: Origin Server (Google Gemini / ChatGPT / etc.) receives from US IP and unpacks L1->L7!
  const originArrivalFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      srcMac: '42:01:0a:8e:fa:01',
      dstMac: '00:1a:11:aa:bb:01',
      srcIp: proxyIp,
      dstIp: originIp,
      ttl: 62,
      dstPort: 443,
      l7Type: 'TLS_CLIENT_HELLO',
    })
  );

  pushStage({
    id: 'gemini-server-l7',
    deviceId: 'public-server',
    activeLayer: 'L7',
    phaseLabel: `${site?.name ?? 'Google Gemini'} 源站 · L1→L7 验美 IP 并交付`,
    title: `${site?.name ?? 'Google Gemini'} (${originIp}:443) 收到美国 IP ${proxyIp} 请求 · 交付 L7`,
    detail: `源站服务器逐层剥离 L1→L2→L3→L4，检查到来源 IP 为美国洛杉矶 ${proxyIp}（完全看不到日本东京真实 IP ${hopState.srcIp}），成功交付给 L7 应用服务！`,
    whereNow: `${site?.name ?? 'Google Gemini'} 源站 (${originIp}) · L7 应用层`,
    operator: `${site?.name ?? 'Google Gemini'} 核心后端服务进程 (:443)`,
    nextDestination: `已成功送达！准备生成响应并沿「CDN → 美国代理 → 跨洋海缆 → 日本 NTT → 家庭主路由 → ${sourceLabel}」返回`,
    encapsulationAction: `五层拆封完成 · 源 IP=美国 ${proxyIp} 校验通过`,
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: originArrivalFrame,
    tone: 'emerald',
  });

  return finish();
}
