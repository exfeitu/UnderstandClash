import type {
  ByteProvenanceItem,
  Device3DSpec,
  LifecycleStage3D,
  PacketIntervention,
} from '../types';
import { getEncapsulatedByteSlice } from './byteProvenance';

export type HopMutationCategory =
  | 'origin_create'
  | 'layer_encap'
  | 'proxy_rebuild'
  | 'proxy_decrypt'
  | 'nat_rewrite'
  | 'l3_forward'
  | 'l2_passthrough'
  | 'firewall_inspect'
  | 'decap_deliver'
  | 'dropped';

export interface HopChangeItem {
  id: string;
  layer: 'TOTAL' | 'L2' | 'L3' | 'L4' | 'L7';
  label: string;
  before: string;
  after: string;
  fieldId?: string;
}

export interface HopActionStory {
  hopNumber: number;
  actor: string;
  actionBadge: string;
  category: HopMutationCategory;
  isMajorRewrite: boolean;
  whatHappened: string;
  changes: HopChangeItem[];
  unchangedNote?: string;
  asciiTip?: string;
}

function appDisplayName(sourceApp: PacketIntervention['sourceApp']): string {
  return sourceApp === 'antigravity' ? 'Antigravity 客户端进程' : 'Chrome 浏览器进程';
}

function describeL7Kind(stage: LifecycleStage3D, l7BytesLen: number): string {
  const { draft } = stage.frame;
  const id = stage.id;
  const isEncrypted = draft.l7Type === 'PROXY_ENCRYPTED';
  if (id.startsWith('ts-')) {
    return isEncrypted
      ? `WireGuard 密文 (${l7BytesLen}B)`
      : `Tailscale 业务明文 (${l7BytesLen}B)`;
  }
  if (id.startsWith('frp-')) {
    return isEncrypted
      ? `FRP 隧道密文 (${l7BytesLen}B)`
      : `FRP 业务载荷 (${l7BytesLen}B)`;
  }
  if (id.startsWith('ng-') || id.startsWith('ngrok-')) {
    return isEncrypted
      ? `ngrok TLS 密文 (${l7BytesLen}B)`
      : `HTTP 业务载荷 (${l7BytesLen}B)`;
  }
  if (draft.l7Type === 'HTTP_CONNECT') {
    return `HTTP CONNECT 明文 (${l7BytesLen}B)`;
  }
  if (draft.l7Type === 'PROXY_ENCRYPTED') {
    return `Clash AEAD 密文 (${l7BytesLen}B)`;
  }
  if (draft.l7Type === 'DNS_QUERY') {
    return `DNS 查询报文 (${l7BytesLen}B)`;
  }
  if (draft.l7Type === 'DNS_FAKEIP_REPLY' || draft.l7Type === 'DNS_REALIP_REPLY') {
    return `DNS 解析应答 (${l7BytesLen}B)`;
  }
  if (draft.l7Type === 'TLS_CLIENT_HELLO') {
    return `TLS ClientHello · SNI (${l7BytesLen}B)`;
  }
  return `应用载荷 (${l7BytesLen}B)`;
}

function findFieldId(
  provenance: ByteProvenanceItem[],
  candidates: string[],
  fallbackLayer?: 'L2' | 'L3' | 'L4' | 'L7'
): string | undefined {
  for (const id of candidates) {
    if (provenance.some((p) => p.id === id)) return id;
  }
  if (fallbackLayer) {
    return provenance.find((p) => p.layer === fallbackLayer)?.id;
  }
  return undefined;
}

function computeL7ByteLen(stage: LifecycleStage3D): number {
  const encap = getEncapsulatedByteSlice(stage);
  const f = stage.frame.fields.filter((x) => x.layer === 'L7');
  if (f.length > 0) {
    const start = Math.min(...f.map((x) => x.byteStart));
    const end = Math.max(...f.map((x) => x.byteStart + x.byteLength));
    return Math.max(0, end - start);
  }
  return encap.bytes.length;
}

export function buildHopActionStory(
  currentStage: LifecycleStage3D,
  previousStage: LifecycleStage3D | null,
  device: Device3DSpec | undefined,
  byteProvenance: ByteProvenanceItem[],
  sourceApp: PacketIntervention['sourceApp'] = 'chrome'
): HopActionStory {
  const hopNumber = currentStage.index + 1;
  const deviceName = device?.name ?? currentStage.deviceId;
  const currEncap = getEncapsulatedByteSlice(currentStage);
  const prevEncap = previousStage ? getEncapsulatedByteSlice(previousStage) : null;
  const currDraft = currentStage.frame.draft;
  const prevDraft = previousStage?.frame.draft ?? null;

  const currLen = currEncap.bytes.length;
  const prevLen = prevEncap?.bytes.length ?? 0;
  const currL7Len = computeL7ByteLen(currentStage);
  const prevL7Len = previousStage ? computeL7ByteLen(previousStage) : 0;

  const id = currentStage.id;
  const isTailscale = id.startsWith('ts-');
  const isFrp = id.startsWith('frp-');
  const isNgrok = id.startsWith('ng-') || id.startsWith('ngrok-');
  const isIpv6 = currDraft.ipVersion === 6 || currDraft.srcIp.includes(':');
  const isLoopback = currDraft.dstIp === '127.0.0.1' && currDraft.srcIp === '127.0.0.1';
  const currEncrypted = currDraft.l7Type === 'PROXY_ENCRYPTED';
  const prevEncrypted = prevDraft?.l7Type === 'PROXY_ENCRYPTED';
  const isPureL7 =
    !currEncap.presentLayers.L2 &&
    !currEncap.presentLayers.L3 &&
    !currEncap.presentLayers.L4;
  const isClashTunStage =
    currentStage.activeSoftware === 'clash-tun' ||
    (currEncap.presentLayers.L3 &&
      !currEncap.presentLayers.L2 &&
      !isLoopback &&
      !isTailscale &&
      currDraft.dstIp.startsWith('198.18.'));

  // Compute concrete hop-over-hop diffs
  const changes: HopChangeItem[] = [];
  if (previousStage && prevEncap && prevDraft) {
    if (currLen !== prevLen) {
      const delta = currLen - prevLen;
      const sign = delta > 0 ? `+${delta}` : `${delta}`;
      changes.push({
        id: 'total-len',
        layer: 'TOTAL',
        label: '数据包总长',
        before: `${prevLen} B`,
        after: `${currLen} B (${sign} B)`,
      });
    }

    // L2 changes
    if (!prevEncap.presentLayers.L2 && currEncap.presentLayers.L2) {
      changes.push({
        id: 'l2-added',
        layer: 'L2',
        label: 'L2 以太网帧头',
        before: '无 L2',
        after: `+14B (${currDraft.srcMac} → ${currDraft.dstMac})`,
        fieldId: findFieldId(byteProvenance, ['l2.dstMac', 'l2.srcMac'], 'L2'),
      });
    } else if (prevEncap.presentLayers.L2 && !currEncap.presentLayers.L2) {
      changes.push({
        id: 'l2-stripped',
        layer: 'L2',
        label: 'L2 以太网帧头',
        before: '14B MAC 帧头',
        after: '已剥离',
      });
    } else if (
      prevEncap.presentLayers.L2 &&
      currEncap.presentLayers.L2 &&
      (prevDraft.srcMac !== currDraft.srcMac || prevDraft.dstMac !== currDraft.dstMac)
    ) {
      changes.push({
        id: 'l2-mac-swap',
        layer: 'L2',
        label: 'L2 下一跳 MAC',
        before: prevDraft.dstMac,
        after: currDraft.dstMac,
        fieldId: findFieldId(byteProvenance, ['l2.dstMac', 'l2.srcMac'], 'L2'),
      });
    }

    // L3 changes
    if (!prevEncap.presentLayers.L3 && currEncap.presentLayers.L3) {
      const hdrSize = isIpv6 ? 40 : 20;
      changes.push({
        id: 'l3-added',
        layer: 'L3',
        label: isIpv6 ? 'L3 IPv6 首部' : 'L3 IPv4 首部',
        before: '无 L3',
        after: `+${hdrSize}B (${currDraft.srcIp} → ${currDraft.dstIp})`,
        fieldId: findFieldId(byteProvenance, ['l3.srcIp', 'l3.dstIp', 'l3.verIhl'], 'L3'),
      });
    } else if (prevEncap.presentLayers.L3 && !currEncap.presentLayers.L3) {
      changes.push({
        id: 'l3-stripped',
        layer: 'L3',
        label: 'L3 IP 首部',
        before: `${prevDraft.srcIp} → ${prevDraft.dstIp}`,
        after: '已剥离',
      });
    } else if (prevEncap.presentLayers.L3 && currEncap.presentLayers.L3) {
      if (prevDraft.srcIp !== currDraft.srcIp) {
        changes.push({
          id: 'l3-src-ip',
          layer: 'L3',
          label: 'L3 源 IP',
          before: prevDraft.srcIp,
          after: currDraft.srcIp,
          fieldId: findFieldId(byteProvenance, ['l3.srcIp'], 'L3'),
        });
      }
      if (prevDraft.dstIp !== currDraft.dstIp) {
        changes.push({
          id: 'l3-dst-ip',
          layer: 'L3',
          label: 'L3 目的 IP',
          before: prevDraft.dstIp,
          after: currDraft.dstIp,
          fieldId: findFieldId(byteProvenance, ['l3.dstIp'], 'L3'),
        });
      }
      if (prevDraft.ttl !== currDraft.ttl) {
        changes.push({
          id: 'l3-ttl',
          layer: 'L3',
          label: isIpv6 ? 'L3 跳数限制 (Hop Limit)' : 'L3 生存时间 (TTL)',
          before: `${prevDraft.ttl}`,
          after: `${currDraft.ttl}`,
          fieldId: findFieldId(byteProvenance, ['l3.ttl'], 'L3'),
        });
      }
    }

    // L4 changes
    if (!prevEncap.presentLayers.L4 && currEncap.presentLayers.L4) {
      const l4Size = currDraft.protocol === 'UDP' ? 8 : 20;
      changes.push({
        id: 'l4-added',
        layer: 'L4',
        label: `L4 ${currDraft.protocol} 首部`,
        before: '无 L4',
        after: `+${l4Size}B (:${currDraft.srcPort} → :${currDraft.dstPort})`,
        fieldId: findFieldId(byteProvenance, ['l4.srcPort', 'l4.dstPort'], 'L4'),
      });
    } else if (prevEncap.presentLayers.L4 && !currEncap.presentLayers.L4) {
      changes.push({
        id: 'l4-stripped',
        layer: 'L4',
        label: `L4 ${prevDraft.protocol} 首部`,
        before: `:${prevDraft.srcPort} → :${prevDraft.dstPort}`,
        after: '已剥离',
      });
    } else if (prevEncap.presentLayers.L4 && currEncap.presentLayers.L4) {
      if (prevDraft.srcPort !== currDraft.srcPort) {
        changes.push({
          id: 'l4-src-port',
          layer: 'L4',
          label: 'L4 源端口',
          before: `:${prevDraft.srcPort}`,
          after: `:${currDraft.srcPort}`,
          fieldId: findFieldId(byteProvenance, ['l4.srcPort'], 'L4'),
        });
      }
      if (prevDraft.dstPort !== currDraft.dstPort) {
        changes.push({
          id: 'l4-dst-port',
          layer: 'L4',
          label: 'L4 目的端口',
          before: `:${prevDraft.dstPort}`,
          after: `:${currDraft.dstPort}`,
          fieldId: findFieldId(byteProvenance, ['l4.dstPort'], 'L4'),
        });
      }
    }

    // L7 payload changes
    const prevL7Label = describeL7Kind(previousStage, prevL7Len);
    const currL7Label = describeL7Kind(currentStage, currL7Len);
    if (prevDraft.l7Type !== currDraft.l7Type || prevL7Len !== currL7Len) {
      changes.push({
        id: 'l7-payload',
        layer: 'L7',
        label: 'L7 应用载荷',
        before: prevL7Label,
        after: currL7Label,
        fieldId: findFieldId(
          byteProvenance,
          ['l7.httpConnect', 'l7.aead', 'l7.domain', 'l7.dns', 'l7.payload'],
          'L7'
        ),
      });
    }
  }

  const hasBinaryHeaders =
    currEncap.presentLayers.L2 || currEncap.presentLayers.L3 || currEncap.presentLayers.L4;
  const binaryAsciiTip = hasBinaryHeaders
    ? 'L2/L3/L4 首部存的是 MAC、IP、端口、序号等二进制数值，切到字符模式时非可见字节会显示为 ·，并非乱码。'
    : undefined;

  // 1. Dropped hop
  if (currentStage.dropped) {
    const isFirewall =
      currentStage.deviceId === 'home-firewall' ||
      currentStage.deviceId === 'cloud-firewall' ||
      device?.category === 'firewall';
    const actor = isFirewall
      ? `${deviceName} (安全策略拦截)`
      : currentStage.deviceId === 'pc-host' && currentStage.activeSoftware === 'clash'
        ? 'Clash 规则引擎 (REJECT 策略)'
        : deviceName;
    return {
      hopNumber,
      actor,
      actionBadge: '本跳拦截丢弃',
      category: 'dropped',
      isMajorRewrite: false,
      whatHappened: `${actor} 在本跳中止了转发：${currentStage.dropReason || currentStage.detail}。数据包在此被直接丢弃，不会继续传往下一跳。`,
      changes,
      asciiTip: binaryAsciiTip,
    };
  }

  // 2. Origin hop (Hop 1)
  if (!previousStage) {
    const originActor = isFrp
      ? '家庭 NAS · frpc 客户端'
      : isNgrok
        ? '本机 ngrok Agent 进程'
        : isTailscale
          ? `${appDisplayName(sourceApp)} (访问 Tailscale 节点)`
          : appDisplayName(sourceApp);
    const whatHappened = isPureL7
      ? `${originActor} 刚刚在应用层生成了 ${currLen} 字节的纯 L7 请求载荷（${describeL7Kind(currentStage, currL7Len)}）。此刻数据包还在应用内存里，尚未套上任何 L4 端口、L3 IP 或 L2 MAC 外壳；点击「下一步」可以看到协议栈依次往最前面追加各层首部。`
      : `${originActor} 发起本次网络请求并交由协议栈构造首跳数据包（当前 ${currLen} B），准备进入后续链路转发。`;
    return {
      hopNumber,
      actor: originActor,
      actionBadge: '生成 L7 初始载荷',
      category: 'origin_create',
      isMajorRewrite: false,
      whatHappened,
      changes: [],
      asciiTip: hasBinaryHeaders ? binaryAsciiTip : undefined,
    };
  }

  // 3a. Host-Internal Connection 1 Decapsulation UP toward Clash (Hop 3 -> Hop 4 -> Hop 5)
  if (id === 'pc-clash-inbound-l4' && prevDraft) {
    const cameFromLoopback = prevDraft.dstIp === '127.0.0.1';
    return {
      hopNumber,
      actor: cameFromLoopback
        ? 'OS 内核回环收包 (lo0 掉头向上 → L4)'
        : 'Clash TUN 内置协议栈 (向上拆包 → L4)',
      actionBadge: '连接 ① 向上 · 剥离 L3 IP',
      category: 'decap_deliver',
      isMajorRewrite: false,
      whatHappened: cameFromLoopback
        ? `为什么第 3 跳会从 L3 往上跳到这一跳？因为上一跳的目的 IP 是 127.0.0.1（就是这台电脑自己），操作系统不会往下发给物理网卡，而是在回环接口 lo0 原地掉头向上收包：先剥掉最前面的 20B L3 IP 头（${prevLen}B → ${currLen}B），露出紫色 L4 TCP 头看到目的端口是 :${currDraft.dstPort}，从而精准定位到监听 :${currDraft.dstPort} 的 Clash 软件！`
        : `为什么从 L3 往上跳？因为上一跳命中了 Clash TUN 虚拟网卡，数据包不走物理网卡，而是由 TUN 驱动调头向上交给内置协议栈拆封：先剥掉 20B Fake-IP (${prevDraft.dstIp}) 首部（${prevLen}B → ${currLen}B），露出 L4 TCP 报文段准备送交 Clash 核心！`,
      changes,
      asciiTip: binaryAsciiTip,
    };
  }

  if (id === 'pc-clash-inbound-l7' && prevDraft) {
    const cameFromLoopback = prevDraft.dstPort === 7890 || prevDraft.dstIp === '127.0.0.1';
    return {
      hopNumber,
      actor: cameFromLoopback
        ? 'OS 内核交付 → Clash :7890 入站收信'
        : 'Clash TUN 协议栈 → Clash 核心收信',
      actionBadge: '连接 ① 终点 · 剥离 L4 收信',
      category: 'decap_deliver',
      isMajorRewrite: false,
      whatHappened: cameFromLoopback
        ? `OS 内核继续剥掉 20B L4 TCP 首部（:${prevDraft.srcPort} → :7890，总长 ${prevLen}B → ${currLen}B），只把最里层 ${currLen}B 纯明文「CONNECT ${currDraft.domain}:443」递交给 Clash 软件！至此「连接 ①（${appDisplayName(sourceApp)} ↔ 本机 Clash）」已经彻底收信结束，下一步 Clash 会作为新客户端另开「连接 ②」。`
        : `协议栈继续剥掉 20B L4 TCP 首部（${prevLen}B → ${currLen}B），将纯 L7 载荷递交给 Clash 核心，并反查 Fake-IP 映射表还原真实目标域名「${currDraft.domain}」。至此「连接 ①」已交付结束，下一步 Clash 将新建「连接 ②」出站！`,
      changes,
    };
  }

  // 3b. Final Pure L7 Decapsulation Delivery (Remote Server / NAS / DNS / Peer)
  if (
    isPureL7 &&
    prevEncap &&
    (prevEncap.presentLayers.L2 || prevEncap.presentLayers.L3 || prevEncap.presentLayers.L4)
  ) {
    return {
      hopNumber,
      actor: `${deviceName} (网卡 + 内核逐层拆封 → 应用进程)`,
      actionBadge: '逐层拆封 · 交付应用',
      category: 'decap_deliver',
      isMajorRewrite: true,
      whatHappened: `为什么这一跳字节骤减（${prevLen}B → ${currLen}B）？数据包已抵达终点「${deviceName}」，接收端网卡校验并剥掉 L2 MAC 帧头，内核再逐层剥掉 L3 IP 和 L4 ${prevDraft?.protocol ?? 'TCP'} 首部，只把最里层还原好的 ${currLen}B 纯 L7 业务载荷交给目标应用处理。`,
      changes,
    };
  }

  // 4. Clash Proxy Core Connection 2 Start (L7 Encryption / Direct Outbound Socket)
  const isClashCoreStage =
    id === 'pc-clash-tun-core' ||
    id === 'multi-clash-hijack' ||
    (currentStage.deviceId === 'pc-host' && currentStage.activeSoftware === 'clash');
  if (isClashCoreStage && prevDraft) {
    const encryptedNow = currEncrypted && !prevEncrypted;
    if (isPureL7) {
      if (encryptedNow) {
        return {
          hopNumber,
          actor: 'Clash 代理核心 (L7 加密并新建连接 ②)',
          actionBadge: '连接 ② 起点 · AEAD 加密打包',
          category: 'proxy_rebuild',
          isMajorRewrite: true,
          whatHappened: `上一跳「连接 ①」已结束，现在 Clash 作为“转运站”发起全新的「连接 ②」准备发往美国节点 ${currDraft.dstIp}:${currDraft.dstPort}！它先在 L7 把原 ${prevL7Len}B 明文加密压缩为 ${currL7Len}B AEAD 密文（绿色字节前段可见伪装域名 proxy-edge.example，后段为随机加密密文）。注意：此刻仍在 L7 应用层，还没有任何新 TCP/IP 外壳，点击「下一步」看 OS 内核为连接 ② 重新逐层封包！`,
          changes,
          asciiTip:
            '绿色 L7 前段可见伪装域名 proxy-edge.example，紧接着的随机字符/点号正是加密后的 AEAD 密文载荷。',
        };
      }
      return {
        hopNumber,
        actor: 'Clash 代理核心 (L7 规则直连 · 新建连接 ②)',
        actionBadge: '连接 ② 起点 · 直连重发',
        category: 'proxy_rebuild',
        isMajorRewrite: true,
        whatHappened: `上一跳「连接 ①」已结束，Clash 命中 DIRECT 直连规则，现在新建发往真实目标 ${currDraft.dstIp}:${currDraft.dstPort} 的出站「连接 ②」（保留纯 L7 业务载荷 ${currL7Len}B），下一步将由操作系统内核为连接 ② 重新套上新的 L4 TCP 与 L3 IP 首部。`,
        changes,
      };
    }

    const cameFromLoopback = prevDraft.dstIp === '127.0.0.1';
    const cameFromFakeIp = prevDraft.dstIp.startsWith('198.18.');
    if (encryptedNow) {
      return {
        hopNumber,
        actor: cameFromLoopback
          ? 'Clash 代理核心 (:7890 系统代理入站)'
          : 'Clash 代理核心 (TUN 入站引擎)',
        actionBadge: '拆包加密 · 新建代理连接',
        category: 'proxy_rebuild',
        isMajorRewrite: true,
        whatHappened: `为什么这一跳变化这么大？Clash 收到上一跳${cameFromLoopback ? '经本机回环 127.0.0.1:7890 送来的' : cameFromFakeIp ? '命中 Fake-IP 198.18.x 的' : '截获的'}明文请求后，并不是微调几个字节，而是拆开读取目标域名（${currDraft.domain}）并命中 PROXY 规则：它把原 L7 明文用 AEAD 加密并伪装成外层 SNI（绿色载荷从 ${prevL7Len}B 变为 ${currL7Len}B 密文），同时新建发往代理节点 ${currDraft.dstIp}:${currDraft.dstPort} 的出站连接，把源/目的 IP 与目的端口全部重写（总长 ${prevLen}B → ${currLen}B）！`,
        changes,
        asciiTip:
          '绿色 L7 前段可见伪装域名 proxy-edge.example，紧接着的随机字符/点号正是加密后的 AEAD 密文载荷。',
      };
    }
    return {
      hopNumber,
      actor: 'Clash 代理核心 (规则分流)',
      actionBadge: '拆包重写 · 规则直连转发',
      category: 'proxy_rebuild',
      isMajorRewrite: true,
      whatHappened: `Clash 拆开上一跳请求并匹配分流规则，将目标重写为真实出口 ${currDraft.dstIp}:${currDraft.dstPort}（源 IP 改为本机物理网卡 IP ${currDraft.srcIp}），随后交还操作系统内核准备经物理网卡发出。`,
      changes,
      asciiTip: binaryAsciiTip,
    };
  }

  // 5. Remote Proxy Decrypt / Tunnel Bridge / Reverse Tunnel Edge
  if (
    id === 'proxy-relay' ||
    id === 'frp-vps-bridge' ||
    id === 'ng-edge-reverse' ||
    id === 'ngrok-edge-reverse' ||
    (currentStage.deviceId === 'proxy-server' &&
      prevDraft &&
      (prevEncrypted !== currEncrypted || prevDraft.dstIp !== currDraft.dstIp))
  ) {
    if (isFrp) {
      return {
        hopNumber,
        actor: `${deviceName} (frps 隧道服务端)`,
        actionBadge: '隧道桥接 · 反向注入',
        category: 'proxy_decrypt',
        isMajorRewrite: true,
        whatHappened: `公网访客请求抵达 VPS 后，frps 服务端将请求装入 NAS 事先打通的持久化 FRP 隧道反向送往家庭宽带出口（目的改为 ${currDraft.dstIp}:${currDraft.dstPort}），因此 L3 IP、L4 端口与隧道封装同步切换。`,
        changes,
        asciiTip: binaryAsciiTip,
      };
    }
    if (isNgrok) {
      return {
        hopNumber,
        actor: `${deviceName} (ngrok 云端 Edge)`,
        actionBadge: 'TLS 终结 · 反向隧道注入',
        category: 'proxy_decrypt',
        isMajorRewrite: true,
        whatHappened: `ngrok Edge 在云端终结外部访客的 HTTPS 连接，再通过本机 ngrok Agent 提前建立的出站 TLS 443 长连接把请求反向灌回东京电脑，因此源/目的 IP、端口和外层密文均发生切换。`,
        changes,
        asciiTip: binaryAsciiTip,
      };
    }
    return {
      hopNumber,
      actor: `${deviceName} (代理服务端解包转发)`,
      actionBadge: '解密还原 · 代理重发',
      category: 'proxy_decrypt',
      isMajorRewrite: true,
      whatHappened: `为什么这一跳变化很大？美西代理服务器用密钥解开了 Clash AEAD 外层密文，还原出真实的 ${currDraft.domain} 请求，再以代理节点自己的美国公网 IP（${currDraft.srcIp}）新建直连发往目标服务器 ${currDraft.dstIp}:${currDraft.dstPort}，因此源/目的 IP、端口与绿色 L7 载荷全部重新生成！`,
      changes,
      asciiTip: binaryAsciiTip,
    };
  }

  // 6. Host Stack Layer-by-Layer Encapsulation (L7 -> L4 -> L3 -> L2)
  if (
    prevEncap &&
    !prevEncap.presentLayers.L4 &&
    currEncap.presentLayers.L4 &&
    !currEncap.presentLayers.L3
  ) {
    const l4Size = currDraft.protocol === 'UDP' ? 8 : 20;
    const isConn2 = currentStage.connectionLeg === 2 || id === 'pc-clash-out-l4';
    return {
      hopNumber,
      actor: isConn2
        ? `OS 内核 ${currDraft.protocol} 传输层栈 (连接 ② 出站)`
        : `操作系统内核 ${currDraft.protocol} 传输层协议栈`,
      actionBadge: isConn2
        ? `连接 ② · 追加 ${l4Size}B L4 ${currDraft.protocol}`
        : `追加 ${l4Size}B L4 ${currDraft.protocol} 首部`,
      category: 'layer_encap',
      isMajorRewrite: false,
      whatHappened: isConn2
        ? `OS 内核为 Clash 新建的「连接 ②」分配全新临时源端口 :${currDraft.srcPort}，目的端口改为远程服务器的 :${currDraft.dstPort}（不再是本机的 :7890），在 ${prevLen}B 绿色 L7 载荷最前面追加 ${l4Size}B 紫色 ${currDraft.protocol} 首部（总长增至 ${currLen}B）。`
        : `内核在原有 ${prevLen}B L7 载荷最前面新加了 ${l4Size}B 紫色 ${currDraft.protocol} 首部（写入源端口 :${currDraft.srcPort} → 目的端口 :${currDraft.dstPort} 及序号/控制标志），总长增至 ${currLen}B；绿色 L7 文本原封不动，L3 IP 与 L2 MAC 头尚未封装。`,
      changes,
      asciiTip: `前面新增的 ${l4Size} 个紫色字节存的是端口、序号等二进制数字，切到字符模式显示为 · 属正常现象。`,
    };
  }

  if (
    prevEncap &&
    !prevEncap.presentLayers.L3 &&
    currEncap.presentLayers.L3 &&
    !currEncap.presentLayers.L2
  ) {
    const hdrSize = isIpv6 ? 40 : 20;
    const isConn2 = currentStage.connectionLeg === 2 || id === 'pc-clash-out-l3';
    if (isConn2) {
      return {
        hopNumber,
        actor: 'OS 内核 IPv4 路由引擎 (连接 ② 绑定物理网卡)',
        actionBadge: `连接 ② · 追加 ${hdrSize}B L3 IPv4`,
        category: 'layer_encap',
        isMajorRewrite: false,
        whatHappened: `OS 内核为 Clash 的「连接 ②」在最前面追加 ${hdrSize}B 蓝色 IPv4 首部（总长 ${prevLen}B → ${currLen}B）：源 IP 写入电脑真实局域网 IP ${currDraft.srcIp}，目的 IP 写入远程节点 ${currDraft.dstIp}（不再是 127.0.0.1），并绑定物理网卡防环路；下一跳将由物理网卡套上 14B L2 MAC 帧头真正离开电脑！`,
        changes,
        asciiTip: binaryAsciiTip,
      };
    }
    if (isLoopback) {
      return {
        hopNumber,
        actor: '操作系统内核 IP 路由引擎 (本机回环 lo0)',
        actionBadge: `追加 ${hdrSize}B L3 IP 头 · 命中回环折返`,
        category: 'layer_encap',
        isMajorRewrite: false,
        whatHappened: `内核在最前面再加了 ${hdrSize}B 蓝色 IPv4 首部（${currDraft.srcIp} → ${currDraft.dstIp}，TTL=${currDraft.ttl}），总长从 ${prevLen}B 增至 ${currLen}B。查路由表发现目的 IP 是 127.0.0.1（电脑自己），因此绝不往下送物理网卡、也不加 MAC 头，下一跳会在回环接口 lo0 原地调头向上拆包交给本机 Clash！`,
        changes,
        asciiTip: binaryAsciiTip,
      };
    }
    if (isTailscale) {
      return {
        hopNumber,
        actor: '操作系统路由表 → tailscale0 虚拟网卡 (TUN)',
        actionBadge: `追加 ${hdrSize}B L3 IP 头 · 进 tailscale0`,
        category: 'layer_encap',
        isMajorRewrite: false,
        whatHappened: `内核在最前面追加 ${hdrSize}B IPv4 首部（${currDraft.srcIp} → ${currDraft.dstIp}），路由表命中 100.64.0.0/10 指向 tailscale0 虚拟网卡。因为 TUN 是纯三层虚拟设备，此时不加 L2 MAC 帧头，下一步由 Tailscale 进行 WireGuard 加密封装。`,
        changes,
        asciiTip: binaryAsciiTip,
      };
    }
    if (isClashTunStage) {
      return {
        hopNumber,
        actor: '操作系统路由表 → Clash utun0 虚拟网卡 (TUN)',
        actionBadge: `追加 ${hdrSize}B L3 IP 头 · 截获进 TUN`,
        category: 'layer_encap',
        isMajorRewrite: false,
        whatHappened: `内核追加 ${hdrSize}B IPv4 首部（目的 IP ${currDraft.dstIp}），查路由表命中 0.0.0.0/1 指向 Clash utun0 虚拟网卡。TUN 网卡直接收发裸 L3 IP 包（首字节 0x45），不封装 L2 MAC 帧头，下一跳将折返向上拆包交给 Clash！`,
        changes,
        asciiTip: binaryAsciiTip,
      };
    }
    return {
      hopNumber,
      actor: `操作系统内核 ${isIpv6 ? 'IPv6' : 'IPv4'} 路由引擎`,
      actionBadge: `追加 ${hdrSize}B L3 IP 首部`,
      category: 'layer_encap',
      isMajorRewrite: false,
      whatHappened: `内核在最前面追加 ${hdrSize}B 蓝色 ${isIpv6 ? 'IPv6' : 'IPv4'} 首部（${currDraft.srcIp} → ${currDraft.dstIp}，TTL=${currDraft.ttl}），总长变为 ${currLen}B，并查路由表选定出口网卡；下一步将由物理网卡套上 14B L2 MAC 帧头。`,
      changes,
      asciiTip: binaryAsciiTip,
    };
  }

  if (prevEncap && !prevEncap.presentLayers.L2 && currEncap.presentLayers.L2) {
    const alsoRewroteTunnel =
      prevDraft &&
      (prevDraft.srcIp !== currDraft.srcIp ||
        prevDraft.dstIp !== currDraft.dstIp ||
        prevEncrypted !== currEncrypted);
    if (alsoRewroteTunnel && isTailscale) {
      return {
        hopNumber,
        actor: 'Tailscale WireGuard 核心 + 物理网卡驱动',
        actionBadge: 'WireGuard 加密 + 套 L2 帧头',
        category: 'proxy_rebuild',
        isMajorRewrite: true,
        whatHappened: `为什么这一跳变化很大？Tailscale 从 tailscale0 收到内网包（${prevDraft.srcIp} → ${prevDraft.dstIp}）后，用 WireGuard ChaCha20-Poly1305 把整包加密成外层 UDP :41641 报文，换上真实出站 IP（${currDraft.srcIp} → ${currDraft.dstIp}），再由物理网卡在最前面套上 14B L2 以太网帧头准备发出！`,
        changes,
        asciiTip: binaryAsciiTip,
      };
    }
    return {
      hopNumber,
      actor: `${deviceName} · 物理网卡驱动 (ARP + L2 封装)`,
      actionBadge: '追加 14B L2 以太网帧头',
      category: 'layer_encap',
      isMajorRewrite: false,
      whatHappened: `物理网卡通过 ARP 查到下一跳（${currDraft.dstMac}）的 MAC 地址，在数据包最前面套上 14B 青色以太网帧头（总长 ${prevLen}B → ${currLen}B），原来的 L3/L4/L7 字节顺延后移、内容不变，准备调制为物理信号离开本机。`,
      changes,
      asciiTip: binaryAsciiTip,
    };
  }

  // 7. Stateful Firewall Inspect (no drop)
  if (
    currentStage.deviceId === 'home-firewall' ||
    currentStage.deviceId === 'cloud-firewall' ||
    device?.category === 'firewall'
  ) {
    return {
      hopNumber,
      actor: `${deviceName} (L4 状态防火墙)`,
      actionBadge: '检视放行 · 字节未变',
      category: 'firewall_inspect',
      isMajorRewrite: false,
      whatHappened: `状态防火墙读取了 L3 源/目的 IP 与 L4 端口（:${currDraft.srcPort} → :${currDraft.dstPort}）核对五元组会话表，确认命中放行策略后原样放行。防火墙不递减 TTL 也不改写载荷。`,
      changes,
      unchangedNote:
        changes.length === 0 ? '全部字节与上一跳完全一致（仅做 L3/L4 状态检视并放行）' : undefined,
      asciiTip: binaryAsciiTip,
    };
  }

  // 8. L2 Switch / AP / Fiber ONT / OLT Passthrough
  if (device?.maxLayer === 'L2' || currentStage.activeLayer === 'L2') {
    const macChanged =
      prevDraft && (prevDraft.srcMac !== currDraft.srcMac || prevDraft.dstMac !== currDraft.dstMac);
    return {
      hopNumber,
      actor: `${deviceName} (L2 二层交换 / 介质设备)`,
      actionBadge: macChanged ? 'L2 链路转发' : 'L2 透传 · 字节未变',
      category: 'l2_passthrough',
      isMajorRewrite: false,
      whatHappened: `「${deviceName}」只工作在 L1~L2（数据链路层），仅查看最前面 14B 以太网帧头里的目的 MAC 进行转发或光/电/无线信号转换，绝不拆开 L3 IP、L4 端口或 L7 载荷，TTL 也不减 1。`,
      changes,
      unchangedNote:
        changes.length === 0 ? '全部字节与上一跳完全一致（L2 设备只透传，不改 IP/TTL/载荷）' : undefined,
      asciiTip: binaryAsciiTip,
    };
  }

  // 9. L3 Router / NAT / CGNAT / DNAT
  const natHappened =
    prevDraft &&
    (prevDraft.srcIp !== currDraft.srcIp ||
      prevDraft.dstIp !== currDraft.dstIp ||
      prevDraft.srcPort !== currDraft.srcPort ||
      prevDraft.dstPort !== currDraft.dstPort);

  if (natHappened && prevDraft) {
    const isSnat = prevDraft.srcIp !== currDraft.srcIp;
    const isDnat = prevDraft.dstIp !== currDraft.dstIp;
    const natLabel =
      isSnat && isDnat ? '双向 NAT' : isDnat ? 'DNAT 目的地址映射' : 'SNAT/PAT 源地址改写';
    return {
      hopNumber,
      actor: `${deviceName} (L3 路由 + ${natLabel})`,
      actionBadge: `${isDnat && !isSnat ? 'DNAT 改写' : 'NAT 改写'} + TTL-1`,
      category: 'nat_rewrite',
      isMajorRewrite: false,
      whatHappened: `「${deviceName}」拆掉旧 L2 MAC 帧头，执行 ${natLabel}（${isSnat ? `源地址 ${prevDraft.srcIp}:${prevDraft.srcPort} → ${currDraft.srcIp}:${currDraft.srcPort}` : ''}${isSnat && isDnat ? '，' : ''}${isDnat ? `目的地址 ${prevDraft.dstIp}:${prevDraft.dstPort} → ${currDraft.dstIp}:${currDraft.dstPort}` : ''}），同时将 TTL 减 1、重算 IP 校验和并换上下一跳的新 MAC；绿色 L7 载荷完全原样透传！`,
      changes,
      asciiTip: binaryAsciiTip,
    };
  }

  // 10. Standard L3 Routing Hop (TTL - 1, Checksum recalc, MAC rewrite)
  return {
    hopNumber,
    actor: `${deviceName} (L3 路由器转发)`,
    actionBadge: '路由转发 · TTL-1 & 换 MAC',
    category: 'l3_forward',
    isMajorRewrite: false,
    whatHappened: `「${deviceName}」只做三层路由转发：剥离上一跳的 14B MAC 帧头，按目的 IP（${currDraft.dstIp}）查路由表选出下一跳，将 ${isIpv6 ? 'Hop Limit' : 'TTL'} 从 ${prevDraft?.ttl ?? currDraft.ttl} 减至 ${currDraft.ttl}${isIpv6 ? '' : ' 并重算 IPv4 首部校验和'}，再套上发往下一跳的新 MAC 帧头；L4 端口和 L7 载荷一字未改。`,
    changes,
    unchangedNote:
      changes.length === 0 ? '数据包经本跳原样中继转发，未修改协议字段' : undefined,
    asciiTip: binaryAsciiTip,
  };
}
