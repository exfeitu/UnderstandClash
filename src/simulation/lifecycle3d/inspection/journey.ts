import type { LifecycleStage3D } from '../types';
import type { HopByteComparison } from './hopByteDiff';
import { byteToHex } from '../../packetEngine';

function segment(s: LifecycleStage3D, source: string, overseas: boolean, proxy: boolean) {
  if (s.deviceId === source) {
    if (s.hostRelaySide === 'inbound_up' || s.connectionLeg === 2 || s.id.startsWith('pc-clash-')) return 'Clash 处理';
    return s.connectionLeg === 1 && s.frame.draft.l7Type === 'HTTP_CONNECT' ? '应用请求' : '本机处理';
  }
  switch (s.deviceId) {
    case 'fiber-ont': case 'olt-switch': case 'isp-gateway': return '运营商';
    case 'jp-ixp': case 'us-ixp': case 'dc-tor-switch': return overseas ? '跨洋链路' : '骨干网络';
    case 'proxy-server': return s.id === 'us-proxy-l7-relay' ? '美国代理' : '隧道节点';
    case 'cloud-firewall': return proxy ? '美国代理' : '云防火墙';
    case 'cdn-edge': case 'public-server': return '目标站点';
    case 'dns-server': return 'DNS 服务';
    case 'lan-nas': return '家庭 NAS';
    case 'pc-host': return '本机处理';
    default: return '家庭网络';
  }
}

// Only merge adjacent stages. Tunnel and return paths may revisit a device.
export function groupJourney(stages: LifecycleStage3D[], source: string) {
  const groups: { label: string; first: number; last: number }[] = [];
  const overseas = stages.some(s => s.deviceId === 'us-ixp');
  const proxy = stages.some(s => s.id === 'us-proxy-l7-relay');
  stages.forEach((s, i) => {
    const label = segment(s, source, overseas, proxy);
    const tail = groups[groups.length - 1];
    if (tail?.label === label) tail.last = i;
    else groups.push({ label, first: i, last: i });
  });
  return groups;
}

const labels: Record<string, string> = {
  'l3.srcIp': '源 IP', 'l3.dstIp': '目的 IP', 'l4.srcPort': '源端口', 'l4.dstPort': '目的端口',
  'l3.ttl': 'TTL', 'l3.checksum': 'IP 校验和', 'l3.totalLen': 'IP 长度',
  'l2.srcMac': '源 MAC', 'l2.dstMac': '目的 MAC',
};

export function changedFields(diff: HopByteComparison) {
  const rows = new Map<string, {id: string; label: string; before: string; after: string; reason: string}>();
  for (const { kind, before, after, reason } of diff.current) {
    if (kind !== 'changed' || !before || !after) continue;
    const field = after.field;
    const id = field?.id ?? 'offset-' + after.offset;
    if (rows.has(id)) continue;
    const format = (b: typeof before) => b.field?.valueDisplay.replace(/ hops$| \(RFC .*\)$/g, '') ?? '0x' + byteToHex(b.value);
    rows.set(id, {
      id, label: field?.name.includes('Hop Limit') ? 'Hop Limit' : labels[id] ?? field?.name ?? '偏移 0x' + byteToHex(after.offset),
      before: format(before), after: format(after), reason,
    });
  }
  const order = Object.keys(labels);
  const priority = (id: string) => id in labels ? order.indexOf(id) : order.length;
  return [...rows.values()].sort((a, b) => priority(a.id) - priority(b.id));
}
