import type { Device3DSpec, LifecycleStage3D } from '../types';
import type { HopByteComparison } from './hopByteDiff';
import { explainHop, layerLabels } from './hopLesson';

type Stage = LifecycleStage3D;

// A step can be a handoff between two software components on the same machine.
// Use the actual plan, including edited routes, not a guessed physical neighbor.
export function handoff(stage: Stage, next?: Stage, device?: Device3DSpec) {
  if (stage.dropped) {
    return { kind: 'stop', title: '到此丢弃', detail: '当前报文停止处理，不再交给下一个组件。' } as const;
  }
  if (!next) {
    return { kind: 'end', title: '本次路径结束', detail: stage.nextDestination } as const;
  }
  const name = device?.shortLabel ?? next.deviceId;
  const target = next.deviceId === stage.deviceId
    ? '同一设备内 · ' + next.operator.split(/[(（]/)[0].trim()
    : name;
  const action = explainHop(next, stage, device).headline;
  return {
    kind: 'next',
    title: target + ' · ' + next.activeLayer + ' ' + layerLabels[next.activeLayer],
    detail: action,
  } as const;
}

function payloadPurpose(stage: Stage) {
  const d = stage.frame.draft;
  switch (d.l7Type) {
    case 'HTTP_CONNECT': return '请求行把目标 ' + d.domain + ':443 写给本机代理。切换到 ASCII 可以直接读出 CONNECT。';
    case 'DNS_QUERY': return '查询区按标签编码域名 ' + d.domain + '，供解析器逐段读取。';
    case 'TLS_CLIENT_HELLO': return '这里展示 TLS 握手的起始数据，用于协商连接参数、指明要访问的站点。';
    case 'PROXY_ENCRYPTED': return '外层载荷承载封装后的请求，对端需要按隧道协议还原内层数据。';
    case 'DNS_FAKEIP_REPLY': case 'DNS_REALIP_REPLY': return '应答记录给出查询的地址结果，供发起方后续选路。';
    case 'TCP_CONTROL_ONLY': return '这一步只需要传输层的控制信息，没有应用数据要发送。';
    case 'RAW_GAME_DATA': return '应用把业务数据编码为字节，接收端按自己的协议读取。';
  }
}

function layerPurpose(stage: Stage, previous: Stage | undefined, layer: string, removed: boolean) {
  const d = stage.frame.draft;
  const old = previous?.frame.draft ?? d;
  if (layer === 'L7') {
    if (removed) return '应用层内容被重新编码，新载荷较短，原来尾部的位置已不存在。';
    return payloadPurpose(stage);
  }
  if (removed) {
    if (layer === 'L2') return '帧已到达本段接收接口，链路地址完成了本段投递任务。';
    if (layer === 'L3') return '协议栈已检查目的地址和上层协议，取出内部报文继续处理。';
    return '传输层已按端口 ' + old.dstPort + ' 找到接收套接字，向应用交付载荷。';
  }
  if (layer === 'L2') return '源 MAC 标识发送接口，目的 MAC ' + d.dstMac + ' 用于本地链路投递。';
  if (layer === 'L3') return '写入 ' + d.srcIp + ' → ' + d.dstIp + '，供网络层选路。' +
    (d.srcIp.includes(':') ? 'Hop Limit' : 'TTL') + ' 当前为 ' + d.ttl + '。';
  return d.protocol + ' 用端口 ' + d.srcPort + ' → ' + d.dstPort + ' 区分收发进程。' +
    (d.protocol === 'TCP' ? '序列号帮助接收端按顺序重组字节流。' : '长度字段告诉接收端这份数据报有多长。');
}

export function describeLayers(stage: Stage, previous: Stage | undefined, diff: HopByteComparison) {
  const notes: { label: string; reason: string; id?: string }[] = [];
  for (const removed of [false, true]) {
    const groups = new Map<string, { count: number; id?: string }>();
    for (const item of removed ? diff.removed : diff.current) {
      if (!removed && item.kind !== 'added' && item.kind !== 'initial') continue;
      const b = removed ? item.before! : item.after!;
      const entry = groups.get(b.layer) ?? { count: 0, id: removed ? undefined : b.field?.id ?? 'offset-' + b.offset };
      entry.count++;
      groups.set(b.layer, entry);
    }
    for (const [layer, {count, id}] of groups) {
      const verb = !previous ? '初始' : removed ? '移除' : '新增';
      const part = layer === 'L7' ? '载荷' : layer === 'L2' ? '帧头' : '首部';
      notes.push({ label: verb + ' ' + layer + ' ' + part + ' · ' + count + ' B', id,
        reason: layerPurpose(stage, previous, layer, removed) });
    }
  }
  return notes;
}

export function unchangedReason(stage: Stage, device?: Device3DSpec) {
  if (stage.dropped) return '这一步拒绝继续传递，保留被拦截时的报文供检查。';
  if (device?.category === 'firewall') return '检查结果记在防火墙的会话表中，模拟报文的地址、端口和载荷保持原值。';
  if (device?.maxLayer === 'L2') return '本步只在同一段链路内传递。这里对比的是模拟帧，未展示无线、光纤等介质各自的物理编码。';
  if (stage.id === 'pc-clash-tun-core') return '规则改变了出站选择。新的端口与 IP 要到后续封装时才会出现在报文里。';
  return '这一步的处理没有改变当前可见的首部或载荷。';
}
