import { encodePacketFrame } from '../../packetEngine';
import { findWiredDevicePath } from '../../networkSandbox';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';
import { resolveWiredRoute, type WiredTraversal } from './wiredTraversal';

export function deliverLan(ctx: FlowContext, wire: WiredTraversal): Lifecycle3DPlan {
  const {
    intervention,
    topology,
    allDevices,
    sourceDeviceId,
    sourceLabel,
    pcLanIp,
    l7Kind,
    pushStage,
    finish,
  } = ctx;
  const { traverseWiredHops, emitLinkCutDrop } = wire;

  const ethFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: true,
      srcMac: '00:e0:4c:50:10:00',
      dstMac: '52:54:00:50:00:10',
      srcIp: sourceDeviceId === 'pc-host' ? '192.168.50.100' : pcLanIp,
      dstIp: '192.168.50.10',
      l7Type: l7Kind,
    })
  );
  pushStage({
    id: 'pc-l2-eth',
    deviceId: sourceDeviceId,
    activeLayer: 'L2',
    phaseLabel: `${sourceLabel} · L2 有线网卡封装`,
    title: '命中 192.168.50.0/24 直连路由 · 贴上 NAS 目的 MAC',
    detail: '有线物理网卡查 ARP 表直接填入家庭 NAS 的硬件地址，封装 14 字节 Ethernet II 帧头送上网线。',
    whereNow: `${sourceLabel} · L2 数据链路层 (PCIe 千兆有线网卡)`,
    operator: '有线网卡驱动 + ARP 协议模块',
    nextDestination: '经超六类网线发往局域网交换机',
    encapsulationAction: ethFrame.draft.hasEthernet
      ? '封装 [ L2 Eth | L3 | L4 | L7 ]'
      : '剥离 L2 裸包 [ L3 | L4 | L7 ]',
    shells: { l7: true, l4: true, l3: true, l2: ethFrame.draft.hasEthernet },
    frame: ethFrame,
    tone: 'teal',
  });

  const nasExcl = new Set([
    'wifi-ap',
    'home-firewall',
    'home-router',
    'fiber-ont',
    'olt-switch',
    'isp-gateway',
    'jp-ixp',
    'us-ixp',
    'dc-tor-switch',
    'proxy-server',
    'cloud-firewall',
    'cdn-edge',
    'public-server',
  ]);
  const nasPath =
    resolveWiredRoute(topology.cables, sourceDeviceId, 'lan-nas', allDevices, nasExcl, false) ??
    findWiredDevicePath(topology.cables, sourceDeviceId, 'lan-nas', allDevices);

  if (!nasPath) {
    emitLinkCutDrop('家庭私有云 NAS', ethFrame);
    return finish();
  }

  const walk = traverseWiredHops(nasPath.slice(1, -1), ethFrame, {
    goingToUsProxy: false,
    finalTargetLabel: '家庭私有云 NAS',
  });
  const hopState = walk.lastFrame.draft;
  if (!walk.ok) {
    return finish();
  }

  pushStage({
    id: 'nas-l7-deliver',
    deviceId: 'lan-nas',
    activeLayer: 'L7',
    phaseLabel: '家庭 NAS · L1→L7 完整拆封交付',
    title: `抵达家庭私有云 NAS (192.168.50.10:445 · TTL=${hopState.ttl})`,
    detail: '内网 NAS 拥有完整五层协议栈：自底向上剥离 L2→L3→L4，将文件读写数据交付给 L7 SMB 存储进程。',
    whereNow: '家庭私有云 NAS (192.168.50.10) · L7 应用层',
    operator: 'NAS SMB 文件共享服务进程 (:445)',
    nextDestination: '已完成局域网投递，准备构造 SMB 文件响应帧原路返回',
    encapsulationAction: '五层解封装交付 [ 抵达内网 NAS ]',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: encodePacketFrame({ ...walk.lastFrame.draft, hasEthernet: false }),
    tone: 'emerald',
  });

  return finish();
}
