import type { PacketField, PacketLayerId } from '../../packetEngine';
import type { LifecycleStage3D } from '../types';
import { getEncapsulatedByteSlice } from './byteProvenance';

interface WireByte {
  layer: PacketLayerId;
  offset: number;
  value: number;
  field?: PacketField;
}

export interface HopByteDiff {
  kind: 'initial' | 'same' | 'added' | 'changed' | 'removed';
  before?: WireByte;
  after?: WireByte;
  reason: string;
}

// A newly prepended header moves the whole payload. Compare positions inside
// each visible layer, retaining the original wire offsets for the inspector.
function wire(stage: LifecycleStage3D) {
  const { bytes, sliceStart, presentLayers } = getEncapsulatedByteSlice(stage);
  const { layers, fields } = stage.frame;
  const positions = new Map<string, WireByte>();
  for (const layer of layers) {
    if (!presentLayers[layer.id]) continue;
    for (let i = 0; i < layer.byteLength; i++) {
      const pos = layer.byteStart + i;
      const offset = pos - sliceStart;
      const field = fields.find(f => f.layer === layer.id && pos >= f.byteStart && pos < f.byteStart + f.byteLength);
      positions.set(layer.id + ':' + i, { layer: layer.id, offset, value: bytes[offset], field });
    }
  }
  return positions;
}

function rewriteReason(previous: LifecycleStage3D, stage: LifecycleStage3D, byte: WireByte) {
  const old = previous.frame.draft;
  const now = stage.frame.draft;
  const key = byte.field?.id;
  if (byte.layer === 'L7') {
    if (now.l7Type === 'PROXY_ENCRYPTED') return '隧道重新封装应用数据，外层标识与加密载荷取代原来的内容。';
    if (old.l7Type === 'PROXY_ENCRYPTED') return '对端移除隧道封装，恢复要交给目标服务的应用数据。';
    if (old.l7Type === 'HTTP_CONNECT') return '本机代理已读取 CONNECT 目标，新连接改为发送业务握手数据。';
    return '应用按当前协议重新组织载荷，原位置上的数据随之变化。';
  }
  if (['ng-edge-reverse','frp-vps-bridge'].includes(stage.id) &&
      ['l3.srcIp','l3.dstIp','l4.srcPort','l4.dstPort'].includes(key ?? '')) {
    return '隧道开始反向传输，公网入口成为发送方，目的端指向先前登记的外部映射。';
  }
  switch (key) {
    case 'l2.dstMac':
      return '帧要交给下一段链路的接收方，目的 MAC 指向本段的链路层接收端。中途透传的交换机或光猫无需写进这个字段。';
    case 'l2.srcMac':
      return '新的发送接口重新封装链路层帧，源 MAC 改为该接口的地址。';
    case 'l3.ttl':
      if (old.ttl - now.ttl !== 1) return '当前是重新发出的报文，发送端为它设置新的跳数上限。';
      return '每次三层路由转发都将跳数限制减一，避免报文在环路里无限转发。';
    case 'l3.checksum': {
      const changed = [
        old.ttl !== now.ttl && 'TTL',
        old.srcIp !== now.srcIp && '源 IP',
        old.dstIp !== now.dstIp && '目的 IP',
        old.protocol !== now.protocol && '协议号',
      ].filter(Boolean);
      if (!stage.frame.ipv4ChecksumValid) return stage.dropReason || stage.detail;
      return (changed.length ? changed.join('、') : '首部内容') + ' 发生变化，IPv4 首部校验和需要重新计算。';
    }
    case 'l3.totalLen':
    case 'l4.udpLen':
      return '当前封装的数据长度改变，长度字段也要更新，接收方才能确定报文边界。';
    case 'l3.protocol':
      return '上层传输协议切换，IP 首部的协议号也要更新，接收方据此选择 TCP 或 UDP 处理。';
    case 'l3.srcIp':
    case 'l4.srcPort':
      if (stage.id === 'pc-l2-eth') return '直连路由选中有线网卡，发送端使用这个接口的局域网地址。';
      if (stage.id === 'us-proxy-l7-relay') return key === 'l4.srcPort'
        ? '代理节点新建出站套接字，使用自己分配的源端口。'
        : '代理节点以自己的地址连接目标，响应会先回到代理。';
      if (stage.id === 'ts-pc-l2') return '物理网卡向公网发出隧道外层报文，源端使用本地出口地址。';
      if (key === 'l4.srcPort' && old.srcIp !== now.srcIp && old.dstIp === now.dstIp)
        return '端口转换为这条连接分配外部端口，回包时据此查找内网套接字。';
      if (old.dstIp === now.dstIp && old.srcIp !== now.srcIp) {
        return '出口设备做源地址转换，记录内外地址与端口的映射，以便回包能找到内网发起方。';
      }
      break;
    case 'l3.dstIp':
    case 'l4.dstPort':
      if (stage.id === 'us-proxy-l7-relay') return '代理已终止外层连接，新报文改为发往目标服务。';
      if (stage.id === 'ts-pc-l2') return '外层目的端指向公网可达的隧道对端，内层地址供组网内部使用。';
      if (stage.id.endsWith('-dnat')) return '回包命中出站时建立的地址转换记录，设备据此还原内侧的目的地址和端口。';
      break;
  }
  return stage.detail;
}

export function diffHopBytes(stage: LifecycleStage3D, previous?: LifecycleStage3D | null) {
  const prior = previous ? wire(previous) : new Map<string, WireByte>();
  const current: HopByteDiff[] = [];
  const removed: HopByteDiff[] = [];
  const addedReason = {
    L2: '网卡添加链路层帧头，用于在当前链路上把帧送到接收方。',
    L3: '网络层添加 IP 首部，写入源地址、目的地址和转发所需的信息。',
    L4: `传输层添加 ${stage.frame.draft.protocol} 首部，标识发送和接收端口。`,
    L7: stage.detail,
  };
  for (const [key, after] of wire(stage)) {
    const before = prior.get(key);
    prior.delete(key);
    const kind = !previous ? 'initial' : !before ? 'added' : before.value === after.value ? 'same' : 'changed';
    const reason = !previous ? after.field?.explanation || stage.detail
      : !before ? after.field?.explanation || addedReason[after.layer]
      : kind === 'same' ? '与上一步同一协议层内相同位置的字节一致。'
      : rewriteReason(previous, stage, after);
    current[after.offset] = { kind, before, after, reason };
  }
  for (const before of prior.values()) {
    const reason = before.layer === 'L7' && stage.frame.draft.l7Type !== previous?.frame.draft.l7Type
      ? '本步重新生成了较短的应用层载荷，原来的这个位置不再存在。' + stage.detail
      : stage.detail;
    removed.push({ kind: 'removed', before, reason });
  }
  return { current, removed, initial: !previous };
}

export type HopByteComparison = ReturnType<typeof diffHopBytes>;
