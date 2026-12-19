import { encodePacketFrame } from '../../packetEngine';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';
import { resolveWiredRoute, type WiredTraversal } from './wiredTraversal';
import type { OutboundPacket } from './host';

export function deliverDns(ctx: FlowContext, wire: WiredTraversal, outbound: OutboundPacket): Lifecycle3DPlan {
  const {
    intervention,
    topology,
    allDevices,
    sourceDeviceId,
    pushStage,
    finish,
  } = ctx;
  const { traverseWiredHops, emitLinkCutDrop } = wire;
  const { pcWifiFrame } = outbound;

  const dnsPath = resolveWiredRoute(
    topology.cables,
    sourceDeviceId,
    'dns-server',
    allDevices,
    new Set(['proxy-server', 'public-server', 'cdn-edge']),
    true
  );
  if (!dnsPath) {
    emitLinkCutDrop('上游公共 DNS 服务器', pcWifiFrame);
    return finish();
  }
  const walk = traverseWiredHops(dnsPath.slice(1, -1), pcWifiFrame, {
    goingToUsProxy: false,
    finalTargetLabel: '上游公共 DNS 服务器 (223.5.5.5)',
  });
  const hopState = walk.lastFrame.draft;
  if (!walk.ok) {
    return finish();
  }
  const dnsReplyFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      srcIp: hopState.srcIp,
      dstIp: '223.5.5.5',
      ttl: hopState.ttl,
      protocol: 'UDP',
      dstPort: 53,
      l7Type: 'DNS_QUERY',
    })
  );
  pushStage({
    id: 'dns-l7-resolve',
    deviceId: 'dns-server',
    activeLayer: 'L7',
    phaseLabel: '上游 DNS 服务器 · L1→L7 完整拆封',
    title: `DNS 服务器 (223.5.5.5:53) 解封至 L7 读取「${intervention.domain}」`,
    detail: '点击「DNS 服务器」展开完整 5 层：逐层剥离 L2→L3→L4(UDP/53)，由 L7 DNS 进程查询并返回目标真实 IPv4 A 记录。',
    whereNow: '上游公共 DNS 服务器 (223.5.5.5) · L7 应用层',
    operator: 'DNS 递归解析守护进程 (UDP/53)',
    nextDestination: `构造「${intervention.domain}」的 DNS A 记录应答包返回东京家庭主路由`,
    encapsulationAction: '五层拆封 · DNS A 记录解析完成',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: dnsReplyFrame,
    tone: 'emerald',
  });
  return finish();
}
