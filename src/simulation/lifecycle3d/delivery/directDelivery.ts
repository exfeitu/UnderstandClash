import { encodePacketFrame } from '../../packetEngine';
import { findWiredDevicePath } from '../../networkSandbox';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';
import { resolveWiredRoute, type WiredTraversal } from './wiredTraversal';
import type { OutboundPacket } from './host';

export function deliverDirect(ctx: FlowContext, wire: WiredTraversal, outbound: OutboundPacket): Lifecycle3DPlan {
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
  const { outboundDstIp, outboundL7, pcWifiFrame } = outbound;

  // --- BRANCH 5: DIRECT PUBLIC DELIVERY (Japan Local -> Optional Tokyo CDN Edge HIT/MISS -> Origin Server) ---
  const directTargetIp =
    site?.tokyoEdgeIp ?? site?.originIp ?? outboundDstIp;
  const directExclude = new Set(['proxy-server', 'us-ixp', 'dc-tor-switch', 'dns-server', 'lan-nas']);
  const preferCdnFirst = Boolean(
    findWiredDevicePath(
      topology.cables,
      'jp-ixp',
      'cdn-edge',
      allDevices,
      new Set(['proxy-server', 'us-ixp', 'dc-tor-switch', 'public-server', 'dns-server', 'lan-nas', 'isp-gateway'])
    )
  );
  const directTargetNode = preferCdnFirst ? 'cdn-edge' : 'public-server';

  const directPath =
    resolveWiredRoute(topology.cables, sourceDeviceId, directTargetNode, allDevices, directExclude, true) ??
    resolveWiredRoute(topology.cables, sourceDeviceId, 'public-server', allDevices, new Set(['dns-server', 'lan-nas']), true);

  if (!directPath) {
    emitLinkCutDrop(site?.name ?? '公网目标服务器', pcWifiFrame);
    return finish();
  }

  const walkDirect = traverseWiredHops(directPath.slice(1, -1), pcWifiFrame, {
    goingToUsProxy: false,
    finalTargetLabel:
      directPath[directPath.length - 1] === 'cdn-edge'
        ? `就近 CDN 边缘节点 (${site?.cdnProvider ?? 'Anycast Edge'})`
        : `${site?.name ?? '公网目标服务器'} (${directTargetIp})`,
  });
  const hopState = walkDirect.lastFrame.draft;
  if (!walkDirect.ok) {
    return finish();
  }

  const landedOnCdn = directPath[directPath.length - 1] === 'cdn-edge';
  const directCdnHit = Boolean(landedOnCdn && site?.usesCdn && site.cacheableByCdn && cdnCacheHit);

  if (landedOnCdn) {
    const cdnDirectFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: true,
        srcMac: hopState.srcMac,
        dstMac: '00:1a:11:cd:0e:01',
        srcIp: hopState.srcIp,
        dstIp: directTargetIp,
        ttl: hopState.ttl,
        l7Type: outboundL7,
      })
    );

    if (directCdnHit) {
      pushStage({
        id: 'cdn-edge-l7-hit',
        deviceId: 'cdn-edge',
        activeLayer: 'L7',
        phaseLabel: '东京就近 CDN 节点 · L7 缓存命中 [ X-Cache: HIT ]',
        title: `直连就近命中「${site?.cdnProvider ?? 'CDN 边缘缓存'}」(X-Cache: HIT · ~11ms)`,
        detail: `命中 DIRECT 规则未绕道美国代理！流量经日本本地直达就近 Anycast CDN 边缘节点并在 L7 直接命中缓存返回，无需跨越太平洋访问源站！`,
        whereNow: `就近 CDN 边缘节点 (${site?.cdnProvider ?? 'Tokyo Anycast PoP'}) · L7 缓存`,
        operator: 'CDN 边缘缓存服务器 (X-Cache: HIT · 东京机房)',
        nextDestination: `已就近命中缓存！极速原路返回「${sourceLabel}」`,
        encapsulationAction: '就近 CDN 命中 [ X-Cache: HIT · 极速返回 ]',
        shells: { l7: true, l4: false, l3: false, l2: false },
        frame: encodePacketFrame({ ...cdnDirectFrame.draft, hasEthernet: false }),
        tone: 'emerald',
      });
      return finish();
    }

    pushStage({
      id: 'cdn-edge-miss-pass',
      deviceId: 'cdn-edge',
      activeLayer: 'L3',
      phaseLabel: 'CDN 边缘节点 · 回源转发 [ X-Cache: MISS ]',
      title: `CDN 边缘节点未命中缓存 (MISS) · 转发回源站 ${directTargetIp}`,
      detail: `当前请求未能由边缘缓存直接响应，CDN 节点将其转发至后端源站服务器处理（注意：源站将看到你的日本东京公网 IP ${hopState.srcIp}）。`,
      whereNow: `CDN 边缘节点 (${site?.cdnProvider ?? 'Edge PoP'}) · L3/L7 回源转发`,
      operator: 'CDN 边缘回源网关',
      nextDestination: `转发至后端源站「${site?.name ?? '公网目标服务器'}」(${directTargetIp})`,
      encapsulationAction: 'X-Cache: MISS · 边缘回源',
      shells: { l7: true, l4: true, l3: true, l2: cdnDirectFrame.draft.hasEthernet },
      frame: cdnDirectFrame,
      tone: 'sky',
    });

    const originLink = findWiredDevicePath(topology.cables, 'cdn-edge', 'public-server', allDevices);
    if (!originLink) {
      emitLinkCutDrop('公网目标服务器', cdnDirectFrame);
      return finish();
    }
  }

  const geoLimited = Boolean(site?.geoChecksUsIp);
  pushStage({
    id: 'dest-server-l7',
    deviceId: 'public-server',
    activeLayer: 'L7',
    phaseLabel: geoLimited
      ? `${site?.name ?? '目标服务器'} · 检测到日本 IP (${hopState.srcIp})`
      : '公网目标服务器 · L1→L7 完整拆封交付',
    title: geoLimited
      ? `直连抵达 ${site?.name} · 检测到日本出口 IP ${hopState.srcIp}（未走美国代理）`
      : `目标服务器 (${directTargetIp}:${intervention.dstPort}) 完成五层解封装`,
    detail: geoLimited
      ? `因为你未走美国代理（DIRECT 或关闭了 Clash TUN），目标服务器 L3 收到的源 IP 是你的日本东京公网 IP ${hopState.srcIp}，可切换为 PROXY + TUN 对比变化！`
      : '目标服务器依次校验并剥离 L2→L3→L4，最终把应用数据交给 L7 Web 服务处理。',
    whereNow: `${site?.name ?? '公网目标服务器'} (${directTargetIp}) · L7 应用层`,
    operator: `${site?.name ?? 'Nginx / HTTPS'} Web 服务进程 (:${intervention.dstPort})`,
    nextDestination: `已完成直连交付，准备封装响应原路返回「${sourceLabel}」`,
    encapsulationAction: geoLimited
      ? `直连抵达 · 源 IP=${hopState.srcIp} (日本)`
      : '逐层剥离 L2→L3→L4 · 交付 [ L7 核心 ]',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: encodePacketFrame({ ...walkDirect.lastFrame.draft, hasEthernet: false }),
    tone: geoLimited ? 'amber' : 'emerald',
  });

  return finish();
}
