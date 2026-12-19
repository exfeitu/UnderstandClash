import { type EncodedPacketFrame, type PacketFieldDiff } from './types';

/**
 * Compares two consecutive hop packet frames to surface exact wire-level mutations.
 */
export function computePacketDiff(
  prev: EncodedPacketFrame | null,
  curr: EncodedPacketFrame
): PacketFieldDiff[] {
  if (!prev) return [];
  const diffs: PacketFieldDiff[] = [];

  if (prev.draft.hasEthernet !== curr.draft.hasEthernet) {
    diffs.push({
      fieldId: curr.draft.hasEthernet ? 'l2.dstMac' : 'l3.verIhl',
      fieldName: 'L2 以太网帧头封装状态',
      layer: curr.draft.hasEthernet ? 'L2' : 'L3',
      before: prev.draft.hasEthernet ? '已封装 14B Ethernet II' : '无 L2（纯三层 Raw IP）',
      after: curr.draft.hasEthernet ? '已封装 14B Ethernet II' : '无 L2（纯三层 Raw IP）',
      reason: curr.draft.hasEthernet
        ? '离开内核进入物理网卡时，驱动通过 ARP 补齐 14 字节以太网帧头。'
        : '进入 TUN 虚拟网卡或本地回环，不携带物理以太网 MAC 帧头。',
    });
  }

  const prevMap = new Map(prev.fields.map((f) => [f.id, f]));
  for (const field of curr.fields) {
    const oldField = prevMap.get(field.id);
    if (!oldField) continue;
    if (oldField.valueDisplay !== field.valueDisplay) {
      let reason = '数据包在当前网络节点发生协议字段改写。';
      if (field.id === 'l3.ttl') reason = '经过三层路由器转发，IPv4 TTL 必须减 1 防止死循环。';
      else if (field.id === 'l3.checksum') reason = '因 IPv4 头部字段变化，RFC 1071 首部校验和自动重新计算。';
      else if (field.id === 'l3.srcIp') reason = '出口网卡切换或 NAT/ICS 源地址转换改写了源 IP。';
      else if (field.id === 'l3.dstIp') reason = 'Clash 代理出站重新封包，将目标从 Fake-IP/原目标改为海外节点或直连真实 IP。';
      else if (field.id === 'l2.dstMac' || field.id === 'l2.srcMac') reason = '二层逐跳转发，路由器用下一跳 MAC 替换以太网帧头。';
      else if (field.id === 'l4.flags') reason = 'TCP 状态机推进或服务端返回 RST 拒绝连接。';

      diffs.push({
        fieldId: field.id,
        fieldName: field.name,
        layer: field.layer,
        before: oldField.valueDisplay,
        after: field.valueDisplay,
        reason,
      });
    }
  }

  return diffs;
}
