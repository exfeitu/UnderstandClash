import type { PacketField } from '../../packetEngine';
import type { CableMedium } from '../../networkSandbox';
import { getByteProvenanceList, getEncapsulatedByteSlice } from './byteProvenance';
import type {
  ByteProvenanceItem,
  Device3DSpec,
  Layer3DId,
  LifecycleStage3D,
} from '../types';

export type IsoLayerNumber = 7 | 6 | 5 | 4 | 3 | 2 | 1;
export type IsoLayerCode = 'L7' | 'L6' | 'L5' | 'L4' | 'L3' | 'L2' | 'L1';

export type IsoLayerStatus =
  | 'encapsulating'
  | 'decapsulating'
  | 'modified'
  | 'inspected'
  | 'sealed'
  | 'absent'
  | 'dropped';

export interface IsoFieldItem {
  id: string;
  label: string;
  value: string;
  prevValue?: string;
  changed: boolean;
  byteStart?: number;
  byteLength?: number;
  hexSnippet?: string;
}

export interface IsoLayerRow {
  number: IsoLayerNumber;
  code: IsoLayerCode;
  nameZh: string;
  nameEn: string;
  tcpIpLayer: Layer3DId;
  pduName: string;
  pduEn: string;
  accentHex: string;
  /** Whether this layer is physically wrapped/present on the packet at this hop */
  present: boolean;
  /** True when the current device has hardware/software capability to open this layer */
  deviceCanOpen: boolean;
  /** True when this layer is the primary active layer being processed right now */
  isActiveNow: boolean;
  /** True specifically when L2 is intentionally skipped due to Clash TUN / Raw L3 */
  isTunRawL3Skip: boolean;
  status: IsoLayerStatus;
  statusLabel: string;
  byteStart: number;
  byteLength: number;
  summary: string;
  deviceActionNote: string;
  fields: IsoFieldItem[];
  provenanceItems: ByteProvenanceItem[];
  /** Preview hex bytes belonging to this layer */
  hexBytes: string[];
  /** Only populated on L1: real binary bit-stream prefix & physical medium */
  l1BitsPreview?: string;
  l1MediumLabel?: string;
}

export interface IsoWireSegment {
  id: 'L1' | 'L2' | 'L3' | 'L4' | 'L7' | 'FCS';
  label: string;
  shortLabel: string;
  pdu: string;
  byteLength: number;
  present: boolean;
  isActive: boolean;
  isNew: boolean;
  isChanged: boolean;
  isSealed: boolean;
  isDropped: boolean;
  isTunSkip: boolean;
  accentHex: string;
  headline: string;
  targetIsoCode: IsoLayerCode;
}

export interface IsoDiffSummaryItem {
  layer: IsoLayerCode;
  fieldLabel: string;
  before: string;
  after: string;
}

export interface IsoPacketSnapshot {
  stageId: string;
  stageIndex: number;
  deviceId: string;
  deviceName: string;
  deviceMaxLayer: Layer3DId;
  deviceMaxIsoRank: IsoLayerNumber;
  /** Flow direction of encapsulation at this hop */
  flowDirection: 'encapsulate' | 'transit' | 'decapsulate' | 'dropped';
  flowDirectionLabel: string;
  activeTcpIpLayer: Layer3DId;
  activeIsoCode: IsoLayerCode;
  totalWireBytes: number;
  totalWireBits: number;
  hasEthernet: boolean;
  isTunRawL3: boolean;
  isDropped: boolean;
  dropReason?: string;
  /** Ordered top-to-bottom: L7 -> L6 -> L5 -> L4 -> L3 -> L2 -> L1 */
  layers: IsoLayerRow[];
  /** Ordered outer-to-inner for the nested Russian-doll wire bar */
  wireSegments: IsoWireSegment[];
  /** Compact diff list vs previous stage for instant HUD badges */
  diffsFromPrev: IsoDiffSummaryItem[];
  /** Concise 1-line summary of the active PDU for 3D callout & viewport strip */
  activePduHeadline: string;
}

const ISO_META: Record<
  IsoLayerCode,
  {
    number: IsoLayerNumber;
    nameZh: string;
    nameEn: string;
    tcpIpLayer: Layer3DId;
    accentHex: string;
  }
> = {
  L7: { number: 7, nameZh: '应用层', nameEn: 'Application', tcpIpLayer: 'L7', accentHex: '#059669' },
  L6: { number: 6, nameZh: '表示层', nameEn: 'Presentation', tcpIpLayer: 'L7', accentHex: '#10b981' },
  L5: { number: 5, nameZh: '会话层', nameEn: 'Session', tcpIpLayer: 'L7', accentHex: '#14b8a6' },
  L4: { number: 4, nameZh: '传输层', nameEn: 'Transport', tcpIpLayer: 'L4', accentHex: '#6366f1' },
  L3: { number: 3, nameZh: '网络层', nameEn: 'Network', tcpIpLayer: 'L3', accentHex: '#0284c7' },
  L2: { number: 2, nameZh: '数据链路层', nameEn: 'Data Link', tcpIpLayer: 'L2', accentHex: '#0891b2' },
  L1: { number: 1, nameZh: '物理层', nameEn: 'Physical', tcpIpLayer: 'L1', accentHex: '#d97706' },
};

const LAYER_RANK_MAP: Record<Layer3DId, IsoLayerNumber> = {
  L1: 1,
  L2: 2,
  L3: 3,
  L4: 4,
  L7: 7,
};

function byteToHex(b: number): string {
  return b.toString(16).toUpperCase().padStart(2, '0');
}

function byteToBits(b: number): string {
  return b.toString(2).padStart(8, '0');
}

function formatTcpFlags(flags: LifecycleStage3D['frame']['draft']['tcpFlags']): string {
  const active: string[] = [];
  if (flags.syn) active.push('SYN');
  if (flags.ack) active.push('ACK');
  if (flags.psh) active.push('PSH');
  if (flags.fin) active.push('FIN');
  if (flags.rst) active.push('RST');
  return active.length > 0 ? active.join('+') : 'NONE';
}

function inferTunnelKind(stage: LifecycleStage3D): 'wireguard' | 'frp' | 'ngrok' | 'clash' {
  if (stage.id.startsWith('ts-')) return 'wireguard';
  if (stage.id.startsWith('frp-')) return 'frp';
  if (stage.id.startsWith('ng-')) return 'ngrok';
  return 'clash';
}

function inferL1MediumLabel(
  stage: LifecycleStage3D,
  device: Device3DSpec,
  linkMedium?: CableMedium,
  isPureL7Decap = false
): string {
  if (stage.dropped && stage.activeLayer === 'L1') {
    return '物理链路中断 (NO CARRIER · 无载波信号)';
  }
  if (isPureL7Decap) {
    return '已完成物理层解调 · 应用层内存缓冲区';
  }
  const combined = `${stage.whereNow} ${stage.operator} ${stage.nextDestination} ${stage.detail}`;
  if (linkMedium === 'submarine' || /海底光缆|FASTER|跨洋|太平洋/i.test(combined)) {
    return '跨洋海底光缆 · DWDM 1550nm 激光脉冲';
  }
  if (linkMedium === 'wifi' || device.id === 'wifi-ap' || /Wi-Fi|802\.11|5GHz|无线/i.test(combined)) {
    return '5GHz Wi-Fi 6E · OFDM 无线电波调制';
  }
  if (linkMedium === 'fiber' || device.id === 'fiber-ont' || device.id === 'olt-switch' || /光猫|光纤|PON|1310nm|1490nm/i.test(combined)) {
    return '单模光纤 · 1310nm/1490nm 激光脉冲';
  }
  if (stage.activeLayer === 'L1' || stage.activeLayer === 'L2' || stage.shells.l2) {
    return 'Cat6 双绞线 · 1000BASE-T 差分电信号';
  }
  if (device.category === 'host' && (stage.activeLayer === 'L7' || stage.activeLayer === 'L4' || stage.activeLayer === 'L3')) {
    return '操作系统内存 sk_buff (尚未出物理网卡)';
  }
  return '设备背板/总线高速电信号';
}

function inferL6Presentation(stage: LifecycleStage3D): {
  cipherLabel: string;
  encodingLabel: string;
  summary: string;
} {
  const { draft } = stage.frame;
  const tunnelKind = inferTunnelKind(stage);
  if (draft.l7Type === 'PROXY_ENCRYPTED') {
    if (tunnelKind === 'wireguard') {
      return {
        cipherLabel: 'Tailscale WireGuard 端到端密文 (ChaCha20-Poly1305)',
        encodingLabel: 'WireGuard 加密隧道数据帧',
        summary: '内层 IP 与业务数据已由 WireGuard 端到端加密，沿途路由器与运营商仅见外层密文',
      };
    }
    if (tunnelKind === 'frp') {
      return {
        cipherLabel: 'FRP 反向穿透加密隧道载荷 (TLS)',
        encodingLabel: 'frpc ⇄ frps 多路复用加密帧',
        summary: '外部请求与内网响应在既有出站长连接内加密复用，沿途 NAT 网关仅透传外层流量',
      };
    }
    if (tunnelKind === 'ngrok') {
      return {
        cipherLabel: 'ngrok 反向隧道 TLS 1.3 加密载荷',
        encodingLabel: 'ngrok Agent ⇄ Cloud Edge 复用帧',
        summary: '公网 HTTPS 请求在 ngrok Edge 终止后经既有 TLS 443 隧道加密回流至本地 Agent',
      };
    }
    return {
      cipherLabel: 'Clash AEAD 外层隧道密文 (AES-256-GCM)',
      encodingLabel: 'Shadowsocks / Trojan 加密帧',
      summary: '应用载荷已被二次加密为隧道密文，沿途路由器与防火墙仅见随机字节',
    };
  }
  if (draft.l7Type === 'TLS_CLIENT_HELLO') {
    return {
      cipherLabel: 'TLS 1.3 握手 + AEAD 密文协商',
      encodingLabel: 'ASN.1 / TLS Record (0x16 0x03 0x03)',
      summary: '表示层完成 TLS 加密套件协商与证书校验，保护应用数据机密性',
    };
  }
  if (draft.l7Type === 'DNS_QUERY' || draft.l7Type === 'DNS_FAKEIP_REPLY' || draft.l7Type === 'DNS_REALIP_REPLY') {
    return {
      cipherLabel: '明文 DNS 二进制报文 (RFC 1035)',
      encodingLabel: '长度前缀域名标签编码',
      summary: '将域名字符串编码为 DNS 二进制查询/应答格式（未加密）',
    };
  }
  if (draft.l7Type === 'HTTP_CONNECT') {
    return {
      cipherLabel: 'HTTP CONNECT 隧道握手 (ASCII)',
      encodingLabel: 'UTF-8 / HTTP 1.1 明文头部',
      summary: '以文本协议协商代理隧道，随后承载端到端 TLS 密文',
    };
  }
  if (draft.l7Type === 'RAW_GAME_DATA') {
    return {
      cipherLabel: 'WireGuard / 应用自定义二进制帧',
      encodingLabel: 'ChaCha20-Poly1305 / 紧凑二进制序列化',
      summary: '对内网/隧道数据载荷进行紧凑序列化与加密保护',
    };
  }
  return {
    cipherLabel: '仅控制报文 (无表示层数据)',
    encodingLabel: 'TCP 控制握手/挥手',
    summary: '当前仅携带传输层控制标志，尚未发送应用层加密载荷',
  };
}

function inferL5Session(stage: LifecycleStage3D): {
  sessionLabel: string;
  stateLabel: string;
  summary: string;
} {
  const { draft } = stage.frame;
  const combined = `${stage.whereNow} ${stage.operator} ${stage.detail}`;
  if (/Tailscale|WireGuard/i.test(combined)) {
    return {
      sessionLabel: 'Tailscale WireGuard 加密会话 (UDP/41641)',
      stateLabel: 'Keepalive 持久会话',
      summary: '维护跨 NAT 的点对点加密隧道会话与密钥轮换状态',
    };
  }
  if (/ngrok|FRP|内网穿透/i.test(combined)) {
    return {
      sessionLabel: '反向代理复用会话通道',
      stateLabel: '长连接多路复用',
      summary: '在已有出站长连接上复用公网访问请求与内网服务会话',
    };
  }
  if (draft.l7Type === 'HTTP_CONNECT') {
    return {
      sessionLabel: 'Chrome ↔ 本机 Clash :7890 系统代理隧道握手',
      stateLabel: 'HTTP CONNECT 建链中',
      summary: '浏览器通过系统代理向本机 127.0.0.1:7890 发起明文 CONNECT 隧道协商（无需 TUN 虚拟网卡）',
    };
  }
  if (draft.l7Type === 'PROXY_ENCRYPTED' || /Clash|TUN/i.test(combined)) {
    return {
      sessionLabel: 'Clash 代理核心 ↔ 境外节点加密会话',
      stateLabel: '代理隧道已建立',
      summary: '维持本地应用到代理出口节点之间的上下文映射与连接复用',
    };
  }
  if (draft.protocol === 'UDP' && draft.dstPort === 53) {
    return {
      sessionLabel: 'DNS 事务 ID 映射 (无状态单次请求)',
      stateLabel: '请求/响应匹配',
      summary: '通过 16-bit Transaction ID 匹配单次域名解析请求与返回结果',
    };
  }
  return {
    sessionLabel: `TLS 1.3 / ${draft.protocol} 会话 (${draft.srcPort} ↔ ${draft.dstPort})`,
    stateLabel: draft.tcpFlags.syn && !draft.tcpFlags.ack ? '握手建立中' : '会话传输中',
    summary: '管理端到端对话建立、TLS 会话票据与多路复用流状态',
  };
}

function statusToZhLabel(
  status: IsoLayerStatus,
  isTunRawL3Skip: boolean,
  isLoopbackLo0 = false,
  isDecapStripped = false
): string {
  switch (status) {
    case 'encapsulating':
      return '本跳新封装';
    case 'decapsulating':
      return '本跳拆封读取';
    case 'modified':
      return '本跳改写字段';
    case 'inspected':
      return '本跳检视核验';
    case 'sealed':
      return '设备密封透传';
    case 'dropped':
      return '本层拦截丢包';
    case 'absent':
      return isTunRawL3Skip
        ? 'TUN 无 L2 帧头'
        : isLoopbackLo0
          ? 'lo0 回环免 MAC'
          : isDecapStripped
            ? '已拆封剥离'
            : '尚未封装';
  }
}

function inferFlowDirection(
  stage: LifecycleStage3D,
  prevStage: LifecycleStage3D | null,
  device: Device3DSpec
): 'encapsulate' | 'transit' | 'decapsulate' | 'dropped' {
  if (stage.dropped) return 'dropped';
  if (device.category === 'host') {
    if (!prevStage) return 'encapsulate';
    if (stage.id === 'pc-clash-inbound-l4' || stage.id === 'pc-clash-inbound-l7') {
      return 'decapsulate';
    }
    // Clash core on PC opens Connection 2 and re-encapsulates downward (L7 -> L4 -> L3 -> L2)
    if (
      stage.id === 'pc-clash-tun-core' ||
      stage.id === 'pc-clash-out-l4' ||
      stage.id === 'pc-clash-out-l3'
    ) {
      return 'encapsulate';
    }
    const prevLayerRank = LAYER_RANK_MAP[prevStage.activeLayer];
    const curLayerRank = LAYER_RANK_MAP[stage.activeLayer];
    if (prevStage.deviceId === stage.deviceId && curLayerRank < prevLayerRank) {
      return 'encapsulate';
    }
    if (prevStage.deviceId === stage.deviceId && curLayerRank > prevLayerRank) {
      return 'decapsulate';
    }
    if (
      prevStage.deviceId !== stage.deviceId &&
      prevStage.shells.l2 &&
      !stage.shells.l2 &&
      !stage.shells.l3
    ) {
      return 'decapsulate';
    }
    if (/解封|接收|拆包|返回|交付|还原|送达/.test(`${stage.encapsulationAction} ${stage.title}`)) {
      return 'decapsulate';
    }
    return 'encapsulate';
  }
  if (device.category === 'server' || device.category === 'nas') {
    if (!prevStage) return 'encapsulate';
    if (prevStage.shells.l2 && !stage.shells.l2 && !stage.shells.l3) {
      return 'decapsulate';
    }
    if (/再封装|发往|主动出站/.test(`${stage.encapsulationAction} ${stage.title}`)) {
      return 'encapsulate';
    }
    return 'decapsulate';
  }
  return 'transit';
}

function getFieldValue(fields: PacketField[], id: string): PacketField | undefined {
  return fields.find((f) => f.id === id);
}

export function buildIsoPacketSnapshot(
  stage: LifecycleStage3D,
  prevStage: LifecycleStage3D | null,
  device: Device3DSpec,
  sourceApp: 'antigravity' | 'chrome',
  linkMedium?: CableMedium
): IsoPacketSnapshot {
  const { frame } = stage;
  const { draft } = frame;
  const prevDraft = prevStage?.frame.draft ?? null;
  const deviceMaxIsoRank = LAYER_RANK_MAP[device.maxLayer];
  const provenance = getByteProvenanceList(stage, sourceApp);
  const encapSlice = getEncapsulatedByteSlice(stage);
  const encapSliceStart = encapSlice.sliceStart;
  const toRelativeStart = (absStart?: number) =>
    absStart === undefined ? 0 : Math.max(0, absStart - encapSliceStart);
  const flowDirection = inferFlowDirection(stage, prevStage, device);
  const isDecapDelivery = flowDirection === 'decapsulate' && stage.index > 0;

  const l2LayerSummary = frame.layers.find((l) => l.id === 'L2');
  const l3LayerSummary = frame.layers.find((l) => l.id === 'L3');
  const l4LayerSummary = frame.layers.find((l) => l.id === 'L4');
  const l7LayerSummary = frame.layers.find((l) => l.id === 'L7');

  const isStageLoopbackLo0 = (s: LifecycleStage3D) =>
    !s.frame.draft.hasEthernet &&
    s.shells.l3 &&
    (s.frame.draft.dstIp === '127.0.0.1' || s.frame.draft.srcIp === '127.0.0.1');
  const isStageTunRawL3 = (s: LifecycleStage3D) => {
    if (s.frame.draft.hasEthernet || !s.shells.l3 || isStageLoopbackLo0(s)) return false;
    const d = s.frame.draft;
    return (
      s.activeSoftware === 'clash-tun' ||
      s.activeSoftware === 'tailscale-nic' ||
      d.dstIp.startsWith('198.18.') ||
      d.srcIp.startsWith('198.18.') ||
      d.dstIp.startsWith('100.64.') ||
      d.srcIp.startsWith('100.64.') ||
      /(?:^|[^无])TUN|utun|tailscale0|裸\s*IP/i.test(`${s.whereNow} ${s.operator} ${s.encapsulationAction}`)
    );
  };
  const isLoopbackLo0 = isStageLoopbackLo0(stage);
  const isTunRawL3 = isStageTunRawL3(stage);
  const isPureL7Decap = isDecapDelivery && !stage.shells.l2 && !stage.shells.l3 && !stage.shells.l4;
  const l1Present =
    !isPureL7Decap &&
    (stage.activeLayer === 'L1' ||
      stage.activeLayer === 'L2' ||
      stage.shells.l2 ||
      device.category !== 'host');

  // Detect real field-level diffs vs previous stage
  const diffsFromPrev: IsoDiffSummaryItem[] = [];

  const prevHasL2 = prevStage ? prevStage.shells.l2 && prevStage.frame.draft.hasEthernet : false;
  const curHasL2 = stage.shells.l2 && draft.hasEthernet;

  const l2DstMacChanged = Boolean(prevDraft && prevHasL2 && curHasL2 && prevDraft.dstMac !== draft.dstMac);
  const l2SrcMacChanged = Boolean(prevDraft && prevHasL2 && curHasL2 && prevDraft.srcMac !== draft.srcMac);
  const l2NewlyAdded = Boolean(prevStage && !prevHasL2 && curHasL2);

  if (l2NewlyAdded) {
    diffsFromPrev.push({
      layer: 'L2',
      fieldLabel: '以太网帧头',
      before: prevStage && isStageTunRawL3(prevStage) ? '无 L2 (TUN 裸 L3)' : '未封装',
      after: `已封装 14B (${draft.srcMac} → ${draft.dstMac})`,
    });
  } else {
    if (l2DstMacChanged && prevDraft) {
      diffsFromPrev.push({
        layer: 'L2',
        fieldLabel: '目的 MAC',
        before: prevDraft.dstMac,
        after: draft.dstMac,
      });
    }
    if (l2SrcMacChanged && prevDraft) {
      diffsFromPrev.push({
        layer: 'L2',
        fieldLabel: '源 MAC',
        before: prevDraft.srcMac,
        after: draft.srcMac,
      });
    }
  }

  const l3NewlyAdded = Boolean(prevStage && !prevStage.shells.l3 && stage.shells.l3);
  const l3SrcIpChanged = Boolean(prevDraft && prevStage?.shells.l3 && stage.shells.l3 && prevDraft.srcIp !== draft.srcIp);
  const l3DstIpChanged = Boolean(prevDraft && prevStage?.shells.l3 && stage.shells.l3 && prevDraft.dstIp !== draft.dstIp);
  const l3TtlChanged = Boolean(prevDraft && prevStage?.shells.l3 && stage.shells.l3 && prevDraft.ttl !== draft.ttl);

  if (l3SrcIpChanged && prevDraft) {
    diffsFromPrev.push({ layer: 'L3', fieldLabel: '源 IP', before: prevDraft.srcIp, after: draft.srcIp });
  }
  if (l3DstIpChanged && prevDraft) {
    diffsFromPrev.push({ layer: 'L3', fieldLabel: '目的 IP', before: prevDraft.dstIp, after: draft.dstIp });
  }
  if (l3TtlChanged && prevDraft) {
    diffsFromPrev.push({
      layer: 'L3',
      fieldLabel: draft.ipVersion === 6 ? 'Hop Limit' : 'TTL',
      before: String(prevDraft.ttl),
      after: String(draft.ttl),
    });
  }

  const l4NewlyAdded = Boolean(prevStage && !prevStage.shells.l4 && stage.shells.l4);
  const l4SrcPortChanged = Boolean(prevDraft && prevStage?.shells.l4 && stage.shells.l4 && prevDraft.srcPort !== draft.srcPort);
  const l4DstPortChanged = Boolean(prevDraft && prevStage?.shells.l4 && stage.shells.l4 && prevDraft.dstPort !== draft.dstPort);
  const l4ProtoChanged = Boolean(prevDraft && prevStage?.shells.l4 && stage.shells.l4 && prevDraft.protocol !== draft.protocol);

  if (l4SrcPortChanged && prevDraft) {
    diffsFromPrev.push({
      layer: 'L4',
      fieldLabel: '源端口',
      before: String(prevDraft.srcPort),
      after: String(draft.srcPort),
    });
  }
  if (l4DstPortChanged && prevDraft) {
    diffsFromPrev.push({
      layer: 'L4',
      fieldLabel: '目的端口',
      before: String(prevDraft.dstPort),
      after: String(draft.dstPort),
    });
  }
  if (l4ProtoChanged && prevDraft) {
    diffsFromPrev.push({
      layer: 'L4',
      fieldLabel: '传输协议',
      before: prevDraft.protocol,
      after: draft.protocol,
    });
  }

  const tunnelKind = inferTunnelKind(stage);
  const formatL6DiffLabel = (l7Type: typeof draft.l7Type): string => {
    switch (l7Type) {
      case 'PROXY_ENCRYPTED':
        return tunnelKind === 'wireguard'
          ? 'Tailscale WireGuard 密文'
          : tunnelKind === 'frp'
            ? 'FRP 反向隧道密文'
            : tunnelKind === 'ngrok'
              ? 'ngrok TLS 隧道密文'
              : 'Clash AEAD 外层密文';
      case 'HTTP_CONNECT':
        return 'HTTP CONNECT 明文隧道握手';
      case 'DNS_QUERY':
      case 'DNS_FAKEIP_REPLY':
      case 'DNS_REALIP_REPLY':
        return 'DNS 二进制报文';
      case 'RAW_GAME_DATA':
        return 'WireGuard / 自定义二进制载荷';
      default:
        return 'TLS 1.3 应用载荷';
    }
  };

  const l6Changed = Boolean(prevDraft && prevDraft.l7Type !== draft.l7Type);
  if (l6Changed && prevDraft) {
    diffsFromPrev.push({
      layer: 'L6',
      fieldLabel: '表示层加密形态',
      before: formatL6DiffLabel(prevDraft.l7Type),
      after: formatL6DiffLabel(draft.l7Type),
    });
  }

  const l7DomainChanged = Boolean(prevDraft && prevDraft.domain !== draft.domain);
  if (l7DomainChanged && prevDraft) {
    diffsFromPrev.push({
      layer: 'L7',
      fieldLabel: '目标域名/应用',
      before: prevDraft.domain,
      after: draft.domain,
    });
  }

  const getHexSlice = (start: number, length: number, maxCount = 24): string[] => {
    if (length <= 0) return [];
    const end = Math.min(frame.bytes.length, start + Math.min(length, maxCount));
    return frame.bytes.slice(start, end).map(byteToHex);
  };

  // Helper to resolve per-layer status cleanly
  const resolveStatus = (
    isoNum: IsoLayerNumber,
    present: boolean,
    isActiveLayer: boolean,
    isNewlyEncapsulated: boolean,
    hasFieldModification: boolean
  ): IsoLayerStatus => {
    const deviceCanOpen = deviceMaxIsoRank >= isoNum;
    if (stage.dropped && isActiveLayer) return 'dropped';
    if (!present) return 'absent';
    if (!deviceCanOpen) return 'sealed';
    if (hasFieldModification) return 'modified';
    if (isNewlyEncapsulated) return 'encapsulating';
    if (isActiveLayer) {
      if (flowDirection === 'encapsulate') return 'encapsulating';
      if (flowDirection === 'decapsulate') return 'decapsulating';
      return 'inspected';
    }
    if (flowDirection === 'decapsulate' && isoNum < LAYER_RANK_MAP[stage.activeLayer]) {
      return 'decapsulating';
    }
    return 'inspected';
  };

  // --- L7 Application ---
  const l7Present = stage.shells.l7;
  const l7Active = stage.activeLayer === 'L7';
  const l7Status = resolveStatus(7, l7Present, l7Active, !prevStage && l7Present, l7DomainChanged);
  const l7Field = getFieldValue(frame.fields, 'l7.domain') ?? getFieldValue(frame.fields, 'l7.httpConnect');
  const l7AppLabel =
    draft.l7Type === 'PROXY_ENCRYPTED'
      ? tunnelKind === 'wireguard'
        ? 'Tailscale WireGuard 加密隧道载荷'
        : tunnelKind === 'frp'
          ? 'FRP 内网穿透隧道载荷 (frpc ⇄ frps)'
          : tunnelKind === 'ngrok'
            ? 'ngrok 反向隧道载荷 (Agent ⇄ Edge)'
            : 'Clash AEAD 代理隧道载荷 (加密)'
      : draft.l7Type === 'HTTP_CONNECT'
        ? `${sourceApp === 'antigravity' ? 'Antigravity' : 'Google Chrome'} (系统代理 HTTP CONNECT)`
        : draft.l7Type === 'DNS_QUERY'
          ? 'DNS 域名解析查询'
          : sourceApp === 'antigravity'
            ? 'Antigravity AI Client (HTTPS)'
            : 'Google Chrome (HTTPS)';
  const l7Row: IsoLayerRow = {
    number: 7,
    code: 'L7',
    nameZh: ISO_META.L7.nameZh,
    nameEn: ISO_META.L7.nameEn,
    tcpIpLayer: 'L7',
    pduName: '应用数据',
    pduEn: 'Data',
    accentHex: ISO_META.L7.accentHex,
    present: l7Present,
    deviceCanOpen: deviceMaxIsoRank >= 7,
    isActiveNow: l7Active,
    isTunRawL3Skip: false,
    status: l7Status,
    statusLabel: statusToZhLabel(l7Status, false),
    byteStart: l7Present ? toRelativeStart(l7LayerSummary?.byteStart) : 0,
    byteLength: l7Present ? l7LayerSummary?.byteLength ?? 0 : 0,
    summary: !l7Present
      ? '无应用层载荷'
      : draft.l7Type === 'DNS_QUERY'
        ? `DNS 查询 ${draft.domain}`
        : draft.l7Type === 'HTTP_CONNECT'
          ? `HTTP CONNECT ${draft.domain}:443 → 本机 Clash :7890`
          : draft.l7Type === 'PROXY_ENCRYPTED'
            ? tunnelKind === 'wireguard'
              ? `WireGuard 端到端加密载荷 (${draft.domain})`
              : tunnelKind === 'frp'
                ? `FRP 反向穿透加密隧道 (${draft.domain})`
                : tunnelKind === 'ngrok'
                  ? `ngrok TLS 反向隧道 (${draft.domain})`
                  : `代理隧道密文内藏目标 ${draft.domain}`
            : `${sourceApp === 'antigravity' ? 'Antigravity' : 'Chrome'} → ${draft.domain}`,
    deviceActionNote:
      deviceMaxIsoRank < 7
        ? `${device.shortLabel} 仅工作在 ${device.maxLayer}，绝不拆开应用层内容`
        : l7Active
          ? stage.encapsulationAction
          : '主机/节点可识别应用层协议与目标域名',
    fields: l7Present
      ? [
          {
            id: 'iso-l7-domain',
            label: '目标域名 / SNI',
            value: draft.domain,
            prevValue: l7DomainChanged ? prevDraft?.domain : undefined,
            changed: l7DomainChanged,
            byteStart: l7Field ? toRelativeStart(l7Field.byteStart) : undefined,
            byteLength: l7Field?.byteLength,
          },
          {
            id: 'iso-l7-app',
            label: '发起进程 / 载荷类型',
            value: l7AppLabel,
            changed: false,
          },
        ]
      : [],
    provenanceItems: provenance.filter((p) => p.layer === 'L7'),
    hexBytes: l7Present && l7LayerSummary ? getHexSlice(l7LayerSummary.byteStart, l7LayerSummary.byteLength) : [],
  };

  // --- L6 Presentation ---
  const l6Info = inferL6Presentation(stage);
  const l6Present = stage.shells.l7;
  const l6Active = stage.activeLayer === 'L7' && l6Changed;
  const l6Status = resolveStatus(6, l6Present, l6Active, !prevStage && l6Present, l6Changed);
  const l6Row: IsoLayerRow = {
    number: 6,
    code: 'L6',
    nameZh: ISO_META.L6.nameZh,
    nameEn: ISO_META.L6.nameEn,
    tcpIpLayer: 'L7',
    pduName: '加密/编码数据',
    pduEn: 'Data (TLS)',
    accentHex: ISO_META.L6.accentHex,
    present: l6Present,
    deviceCanOpen: deviceMaxIsoRank >= 6,
    isActiveNow: l6Active,
    isTunRawL3Skip: false,
    status: l6Status,
    statusLabel: statusToZhLabel(l6Status, false),
    byteStart: l6Present ? toRelativeStart(l7LayerSummary?.byteStart) : 0,
    byteLength: l6Present ? l7LayerSummary?.byteLength ?? 0 : 0,
    summary: l6Present ? l6Info.cipherLabel : '尚未进入表示层编码',
    deviceActionNote:
      deviceMaxIsoRank < 6
        ? `${device.shortLabel} 无法解密上层加密密文，只能原样透传`
        : l6Info.summary,
    fields: l6Present
      ? [
          {
            id: 'iso-l6-cipher',
            label: '加密 / 表示形态',
            value: l6Info.cipherLabel,
            prevValue: l6Changed && prevDraft ? formatL6DiffLabel(prevDraft.l7Type) : undefined,
            changed: l6Changed,
          },
          {
            id: 'iso-l6-encoding',
            label: '序列化 / 帧格式',
            value: l6Info.encodingLabel,
            changed: false,
          },
        ]
      : [],
    provenanceItems: provenance.filter((p) => p.layer === 'L7'),
    hexBytes: l6Present && l7LayerSummary ? getHexSlice(l7LayerSummary.byteStart, l7LayerSummary.byteLength, 16) : [],
  };

  // --- L5 Session ---
  const l5Info = inferL5Session(stage);
  const l5Present = stage.shells.l7;
  const l5Active = false;
  const l5Status = resolveStatus(5, l5Present, l5Active, !prevStage && l5Present, false);
  const l5Row: IsoLayerRow = {
    number: 5,
    code: 'L5',
    nameZh: ISO_META.L5.nameZh,
    nameEn: ISO_META.L5.nameEn,
    tcpIpLayer: 'L7',
    pduName: '会话数据流',
    pduEn: 'Session',
    accentHex: ISO_META.L5.accentHex,
    present: l5Present,
    deviceCanOpen: deviceMaxIsoRank >= 5,
    isActiveNow: l5Active,
    isTunRawL3Skip: false,
    status: l5Status,
    statusLabel: statusToZhLabel(l5Status, false),
    byteStart: l5Present ? toRelativeStart(l7LayerSummary?.byteStart) : 0,
    byteLength: l5Present ? l7LayerSummary?.byteLength ?? 0 : 0,
    summary: l5Present ? l5Info.sessionLabel : '尚未建立会话上下文',
    deviceActionNote:
      deviceMaxIsoRank < 5
        ? `${device.shortLabel} 不维护应用会话状态（仅主机/代理端维护）`
        : l5Info.summary,
    fields: l5Present
      ? [
          {
            id: 'iso-l5-session',
            label: '会话通道',
            value: l5Info.sessionLabel,
            changed: false,
          },
          {
            id: 'iso-l5-state',
            label: '会话状态',
            value: l5Info.stateLabel,
            changed: false,
          },
        ]
      : [],
    provenanceItems: [],
    hexBytes: [],
  };

  // --- L4 Transport ---
  const l4Present = stage.shells.l4;
  const l4Active = stage.activeLayer === 'L4';
  const l4Modified = l4SrcPortChanged || l4DstPortChanged || l4ProtoChanged;
  const l4Status = resolveStatus(4, l4Present, l4Active, l4NewlyAdded, l4Modified);
  const l4PduName = draft.protocol === 'UDP' ? '用户数据报' : 'TCP 报文段';
  const l4PduEn = draft.protocol === 'UDP' ? 'Datagram' : 'Segment';
  const l4SrcField = getFieldValue(frame.fields, 'l4.srcPort');
  const l4DstField = getFieldValue(frame.fields, 'l4.dstPort');
  const l4FlagsField = getFieldValue(frame.fields, 'l4.flags');
  const l4StrippedNow = isDecapDelivery && !l4Present;
  const l4Row: IsoLayerRow = {
    number: 4,
    code: 'L4',
    nameZh: ISO_META.L4.nameZh,
    nameEn: ISO_META.L4.nameEn,
    tcpIpLayer: 'L4',
    pduName: l4PduName,
    pduEn: l4PduEn,
    accentHex: ISO_META.L4.accentHex,
    present: l4Present,
    deviceCanOpen: deviceMaxIsoRank >= 4,
    isActiveNow: l4Active,
    isTunRawL3Skip: false,
    status: l4Status,
    statusLabel: statusToZhLabel(l4Status, false, false, l4StrippedNow),
    byteStart: l4Present ? toRelativeStart(l4LayerSummary?.byteStart) : 0,
    byteLength: l4Present ? l4LayerSummary?.byteLength ?? (draft.protocol === 'UDP' ? 8 : 20) : 0,
    summary: !l4Present
      ? l4StrippedNow
        ? '接收端内核已校验端口并剥离 L4 传输层首部'
        : '尚未封装 L4 传输层头部'
      : `${draft.protocol} :${draft.srcPort} → :${draft.dstPort}${
          draft.protocol === 'TCP' ? ` [${formatTcpFlags(draft.tcpFlags)}]` : ''
        }`,
    deviceActionNote:
      stage.dropped && l4Active
        ? stage.dropReason ?? '防火墙 L4 状态检测规则拦截并丢弃此报文段'
        : deviceMaxIsoRank < 4
          ? `${device.shortLabel} 是 ${device.maxLayer} 设备，原则上不修改传输层报文段（NAT 端口映射除外）`
          : l4Active
            ? stage.encapsulationAction
            : `已封装 ${draft.protocol} 端口与可靠性控制头`,
    fields: l4Present
      ? [
          {
            id: 'iso-l4-proto',
            label: '传输协议',
            value: draft.protocol,
            prevValue: l4ProtoChanged ? prevDraft?.protocol : undefined,
            changed: l4ProtoChanged,
          },
          {
            id: 'iso-l4-src-port',
            label: '源端口 (Src Port)',
            value: String(draft.srcPort),
            prevValue: l4SrcPortChanged ? String(prevDraft?.srcPort) : undefined,
            changed: l4SrcPortChanged,
            byteStart: l4SrcField ? toRelativeStart(l4SrcField.byteStart) : undefined,
            byteLength: l4SrcField?.byteLength,
          },
          {
            id: 'iso-l4-dst-port',
            label: '目的端口 (Dst Port)',
            value: String(draft.dstPort),
            prevValue: l4DstPortChanged ? String(prevDraft?.dstPort) : undefined,
            changed: l4DstPortChanged,
            byteStart: l4DstField ? toRelativeStart(l4DstField.byteStart) : undefined,
            byteLength: l4DstField?.byteLength,
          },
          ...(draft.protocol === 'TCP'
            ? [
                {
                  id: 'iso-l4-flags',
                  label: 'TCP 标志位',
                  value: formatTcpFlags(draft.tcpFlags),
                  changed: false,
                  byteStart: l4FlagsField ? toRelativeStart(l4FlagsField.byteStart) : undefined,
                  byteLength: l4FlagsField?.byteLength,
                },
              ]
            : []),
        ]
      : [],
    provenanceItems: provenance.filter((p) => p.layer === 'L4'),
    hexBytes: l4Present && l4LayerSummary ? getHexSlice(l4LayerSummary.byteStart, l4LayerSummary.byteLength) : [],
  };

  // --- L3 Network ---
  const l3Present = stage.shells.l3;
  const l3Active = stage.activeLayer === 'L3';
  const l3Modified = l3SrcIpChanged || l3DstIpChanged || l3TtlChanged;
  const l3Status = resolveStatus(3, l3Present, l3Active, l3NewlyAdded, l3Modified);
  const isIpv6 = draft.ipVersion === 6 || draft.srcIp.includes(':');
  const l3SrcField = getFieldValue(frame.fields, 'l3.srcIp');
  const l3DstField = getFieldValue(frame.fields, 'l3.dstIp');
  const l3TtlField = getFieldValue(frame.fields, 'l3.ttl');
  const l3ChecksumField = getFieldValue(frame.fields, 'l3.checksum');
  const isFakeIp = draft.dstIp.startsWith('198.18.');

  const l3StrippedNow = isDecapDelivery && !l3Present;
  const l3Row: IsoLayerRow = {
    number: 3,
    code: 'L3',
    nameZh: ISO_META.L3.nameZh,
    nameEn: ISO_META.L3.nameEn,
    tcpIpLayer: 'L3',
    pduName: isIpv6 ? 'IPv6 数据包' : 'IPv4 数据包',
    pduEn: 'Packet',
    accentHex: ISO_META.L3.accentHex,
    present: l3Present,
    deviceCanOpen: deviceMaxIsoRank >= 3,
    isActiveNow: l3Active,
    isTunRawL3Skip: false,
    status: l3Status,
    statusLabel: statusToZhLabel(l3Status, false, false, l3StrippedNow),
    byteStart: l3Present ? toRelativeStart(l3LayerSummary?.byteStart) : 0,
    byteLength: l3Present ? l3LayerSummary?.byteLength ?? (isIpv6 ? 40 : 20) : 0,
    summary: !l3Present
      ? l3StrippedNow
        ? '接收端内核已核验目的 IP 与校验和，并剥离 IP 首部'
        : '尚未封装 IP 网络层首部'
      : `${draft.srcIp} → ${draft.dstIp} · TTL=${draft.ttl}${isFakeIp ? ' (Fake-IP)' : ''}`,
    deviceActionNote:
      stage.dropped && l3Active
        ? stage.dropReason ?? '网络层校验失败或 TTL 归零触发丢包'
        : deviceMaxIsoRank < 3
          ? `${device.shortLabel} 是二层设备，完全不查 IP 地址、不减 TTL，原样透传`
          : l3Modified
            ? '本跳执行路由查找并改写了 IP 首部（如 TTL-1 / NAT 地址转换 / 重算校验和）'
            : l3Active
              ? stage.encapsulationAction
              : '携带端到端逻辑 IP 地址，供沿途路由器做最长前缀匹配 (LPM)',
    fields: l3Present
      ? [
          {
            id: 'iso-l3-src-ip',
            label: '源 IP (Src IP)',
            value: draft.srcIp,
            prevValue: l3SrcIpChanged ? prevDraft?.srcIp : undefined,
            changed: l3SrcIpChanged,
            byteStart: l3SrcField ? toRelativeStart(l3SrcField.byteStart) : undefined,
            byteLength: l3SrcField?.byteLength,
          },
          {
            id: 'iso-l3-dst-ip',
            label: isFakeIp ? '目的 IP (Fake-IP)' : '目的 IP (Dst IP)',
            value: draft.dstIp,
            prevValue: l3DstIpChanged ? prevDraft?.dstIp : undefined,
            changed: l3DstIpChanged,
            byteStart: l3DstField ? toRelativeStart(l3DstField.byteStart) : undefined,
            byteLength: l3DstField?.byteLength,
          },
          {
            id: 'iso-l3-ttl',
            label: isIpv6 ? '跳数限制 (Hop Limit)' : '生存时间 (TTL)',
            value: String(draft.ttl),
            prevValue: l3TtlChanged ? String(prevDraft?.ttl) : undefined,
            changed: l3TtlChanged,
            byteStart: l3TtlField ? toRelativeStart(l3TtlField.byteStart) : undefined,
            byteLength: l3TtlField?.byteLength,
          },
          ...(!isIpv6
            ? [
                {
                  id: 'iso-l3-checksum',
                  label: '首部校验和 (Checksum)',
                  value: `${frame.ipv4ChecksumHex} (${frame.ipv4ChecksumValid ? '有效' : '损坏'})`,
                  changed: l3Modified || !frame.ipv4ChecksumValid,
                  byteStart: l3ChecksumField ? toRelativeStart(l3ChecksumField.byteStart) : undefined,
                  byteLength: l3ChecksumField?.byteLength,
                },
              ]
            : []),
        ]
      : [],
    provenanceItems: provenance.filter((p) => p.layer === 'L3'),
    hexBytes: l3Present && l3LayerSummary ? getHexSlice(l3LayerSummary.byteStart, l3LayerSummary.byteLength) : [],
  };

  // --- L2 Data Link ---
  const l2Present = curHasL2;
  const l2Active = stage.activeLayer === 'L2';
  const l2Modified = l2DstMacChanged || l2SrcMacChanged;
  const l2Status = resolveStatus(2, l2Present, l2Active, l2NewlyAdded, l2Modified);
  const l2DstField = getFieldValue(frame.fields, 'l2.dstMac');
  const l2SrcField = getFieldValue(frame.fields, 'l2.srcMac');
  const l2EtherType = isIpv6 ? '0x86DD (IPv6)' : '0x0800 (IPv4)';
  const firstByteHex = encapSlice.bytes.length > 0 ? `0x${byteToHex(encapSlice.bytes[0])}` : '0x45';

  const l2StrippedNow = isDecapDelivery && !l2Present;
  const l2Row: IsoLayerRow = {
    number: 2,
    code: 'L2',
    nameZh: ISO_META.L2.nameZh,
    nameEn: ISO_META.L2.nameEn,
    tcpIpLayer: 'L2',
    pduName: isTunRawL3
      ? '无 L2 帧头 (裸 IP)'
      : isLoopbackLo0
        ? '回环内存直交 (免 MAC)'
        : '以太网数据帧',
    pduEn: isTunRawL3
      ? tunnelKind === 'wireguard'
        ? 'Raw L3 (tailscale0)'
        : 'Raw L3 (TUN)'
      : isLoopbackLo0
        ? 'Loopback lo0'
        : 'Frame',
    accentHex: ISO_META.L2.accentHex,
    present: l2Present,
    deviceCanOpen: deviceMaxIsoRank >= 2,
    isActiveNow: l2Active,
    isTunRawL3Skip: isTunRawL3,
    status: l2Status,
    statusLabel: statusToZhLabel(l2Status, isTunRawL3, isLoopbackLo0, l2StrippedNow),
    byteStart: l2Present ? toRelativeStart(l2LayerSummary?.byteStart) : 0,
    byteLength: l2Present ? l2LayerSummary?.byteLength ?? 14 : 0,
    summary: isTunRawL3
      ? tunnelKind === 'wireguard'
        ? `Tailscale tailscale0 虚拟三层网卡不加 MAC 头 · 首字节直出 ${firstByteHex} (IP)`
        : `TUN 虚拟三层网卡不加 MAC 头 · 首字节直出 ${firstByteHex} (IP)`
      : isLoopbackLo0
        ? '本地回环接口 lo0 (127.0.0.1) 在内核内存递交，不经物理网卡 MAC'
        : !l2Present
          ? l2StrippedNow
            ? '本机回环/接收端拆封流程，无物理 L2 以太网帧头'
            : '尚未封装 L2 数据链路层 MAC 帧头'
          : `${draft.srcMac} → ${draft.dstMac} · ${l2EtherType}`,
    deviceActionNote: isTunRawL3
      ? tunnelKind === 'wireguard'
        ? '关键区别：Tailscale tailscale0 (WireGuard) 属于纯 L3 虚拟网卡，跳过 ARP 与以太网 14B 帧头，直接读写裸 IP 包'
        : '关键区别：Clash TUN 属于纯 L3 虚拟网卡，跳过 ARP 与以太网 14B 帧头，直接向内核读写裸 IP 包'
      : isLoopbackLo0
        ? '系统代理模式（未开 TUN）：浏览器连接本机 127.0.0.1:7890 时走操作系统回环接口 lo0，不需要 ARP 解析物理 MAC 地址。'
        : deviceMaxIsoRank < 2
          ? `${device.shortLabel} 仅处理物理层信号`
          : l2Modified
            ? '本跳已完成逐跳 MAC 换头：剥离旧以太网帧头，按下一跳 ARP 重写新 Src/Dst MAC'
            : l2Active
              ? stage.encapsulationAction
              : '携带当前广播域的逐跳物理 MAC 地址（每过一台路由器都会重写）',
    fields: l2Present
      ? [
          {
            id: 'iso-l2-dst-mac',
            label: '目的 MAC (下一跳硬件地址)',
            value: draft.dstMac,
            prevValue: l2DstMacChanged ? prevDraft?.dstMac : undefined,
            changed: l2DstMacChanged,
            byteStart: l2DstField ? toRelativeStart(l2DstField.byteStart) : undefined,
            byteLength: l2DstField?.byteLength,
          },
          {
            id: 'iso-l2-src-mac',
            label: '源 MAC (本跳发出网卡)',
            value: draft.srcMac,
            prevValue: l2SrcMacChanged ? prevDraft?.srcMac : undefined,
            changed: l2SrcMacChanged,
            byteStart: l2SrcField ? toRelativeStart(l2SrcField.byteStart) : undefined,
            byteLength: l2SrcField?.byteLength,
          },
          {
            id: 'iso-l2-ethertype',
            label: '上层协议类型 (EtherType)',
            value: l2EtherType,
            changed: false,
          },
        ]
      : isTunRawL3
        ? [
            {
              id: 'iso-l2-tun-skip',
              label: '封装特征',
              value: `无 14B 以太网帧头 · 帧首字节 = ${firstByteHex}`,
              changed: false,
            },
          ]
        : isLoopbackLo0
          ? [
              {
                id: 'iso-l2-lo0-skip',
                label: '封装特征',
                value: '本机回环 lo0 内存直投 · 无需物理 MAC 地址',
                changed: false,
              },
            ]
          : [],
    provenanceItems: provenance.filter((p) => p.layer === 'L2'),
    hexBytes: l2Present && l2LayerSummary ? getHexSlice(l2LayerSummary.byteStart, l2LayerSummary.byteLength) : [],
  };

  // --- L1 Physical ---
  const l1Active = stage.activeLayer === 'L1';
  const l1MediumLabel = inferL1MediumLabel(stage, device, linkMedium, isPureL7Decap);
  const l1BitsPreview = encapSlice.bytes.slice(0, 6).map(byteToBits).join(' ');
  const l1Status = resolveStatus(1, l1Present, l1Active, false, false);

  const l1Row: IsoLayerRow = {
    number: 1,
    code: 'L1',
    nameZh: ISO_META.L1.nameZh,
    nameEn: ISO_META.L1.nameEn,
    tcpIpLayer: 'L1',
    pduName: '物理比特流',
    pduEn: 'Bits',
    accentHex: ISO_META.L1.accentHex,
    present: l1Present,
    deviceCanOpen: true,
    isActiveNow: l1Active,
    isTunRawL3Skip: false,
    status: l1Status,
    statusLabel: l1Present
      ? statusToZhLabel(l1Status, false)
      : isPureL7Decap
        ? '已解调还原'
        : '主机内存内流转',
    byteStart: 0,
    byteLength: encapSlice.bytes.length,
    summary: l1Present
      ? `${l1MediumLabel} · 共 ${encapSlice.bytes.length * 8} bits`
      : isPureL7Decap
        ? '物理网卡已完成光电信号解调，数据已进入应用层内存缓冲区'
        : '数据包仍在主机协议栈内存缓冲区内，尚未调制为电/光信号',
    deviceActionNote:
      stage.dropped && l1Active
        ? stage.dropReason ?? '物理网线断开，网卡无法检测到载波信号 (NO CARRIER)'
        : l1Present
          ? '将完整的二进制 0/1 序列调制为网卡电平、Wi-Fi 射频波或光纤激光脉冲传输'
          : isPureL7Decap
            ? '接收端 PHY 芯片早已将物理信号还原为数字帧并逐层上交至应用进程'
            : '完成 L4/L3/L2 封装后将交由物理网卡 PHY 芯片发射',
    fields: [
      {
        id: 'iso-l1-medium',
        label: '物理传输介质',
        value: l1MediumLabel,
        changed: false,
      },
      {
        id: 'iso-l1-bits',
        label: '总传输比特数',
        value: `${encapSlice.bytes.length} Bytes = ${encapSlice.bytes.length * 8} bits`,
        changed: false,
      },
    ],
    provenanceItems: [],
    hexBytes: encapSlice.bytes.slice(0, 8).map(byteToHex),
    l1BitsPreview,
    l1MediumLabel,
  };

  // Sort diffs so L3 (IP/TTL) and L4 (Port/Proto) surface first in compact single-line telemetry, while L2 MAC diffs remain right below
  const diffPriority: Record<IsoLayerCode, number> = {
    L3: 1,
    L4: 2,
    L6: 3,
    L7: 4,
    L2: 5,
    L5: 6,
    L1: 7,
  };
  diffsFromPrev.sort((a, b) => diffPriority[a.layer] - diffPriority[b.layer]);

  // Compute exact encapsulated byte size from currently present layers so packet size visibly grows L7 -> L4 -> L3 -> L2
  const activeWrappedBytes =
    (l2Present ? l2Row.byteLength : 0) +
    (l3Present ? l3Row.byteLength : 0) +
    (l4Present ? l4Row.byteLength : 0) +
    (l7Present ? l7Row.byteLength : 0);
  const effectiveWireBytes = activeWrappedBytes > 0 ? activeWrappedBytes : frame.bytes.length;

  l1Row.byteLength = effectiveWireBytes;
  l1Row.summary = l1Present
    ? `${l1MediumLabel} · 共 ${effectiveWireBytes * 8} bits`
    : isPureL7Decap
      ? '物理网卡已完成光电信号解调，数据已进入应用层内存缓冲区'
      : '数据包仍在主机协议栈内存缓冲区内，尚未调制为电/光信号';
  l1Row.fields[1] = {
    id: 'iso-l1-bits',
    label: '当前封装总比特数',
    value: `${effectiveWireBytes} Bytes = ${effectiveWireBytes * 8} bits`,
    changed: false,
  };

  const layers: IsoLayerRow[] = [l7Row, l6Row, l5Row, l4Row, l3Row, l2Row, l1Row];
  const absentShortTag = isPureL7Decap ? '已拆' : '未封';

  // Outer-to-inner Russian-doll wire segments
  const wireSegments: IsoWireSegment[] = [
    {
      id: 'L1',
      label: 'L1 物理信号',
      shortLabel: 'L1 物理',
      pdu: 'Bits',
      byteLength: effectiveWireBytes,
      present: l1Present,
      isActive: l1Active,
      isNew: false,
      isChanged: false,
      isSealed: false,
      isDropped: Boolean(stage.dropped && l1Active),
      isTunSkip: false,
      accentHex: ISO_META.L1.accentHex,
      headline: l1Present ? `${effectiveWireBytes * 8}b` : isPureL7Decap ? '已解调' : '内存',
      targetIsoCode: 'L1',
    },
    {
      id: 'L2',
      label: isTunRawL3 ? 'L2 TUN无头' : 'L2 帧头',
      shortLabel: isTunRawL3 ? '无L2' : 'L2 帧',
      pdu: isTunRawL3 ? 'Raw L3' : 'Frame',
      byteLength: l2Row.byteLength,
      present: l2Present,
      isActive: l2Active,
      isNew: l2NewlyAdded,
      isChanged: l2Modified,
      isSealed: l2Status === 'sealed',
      isDropped: l2Status === 'dropped',
      isTunSkip: isTunRawL3,
      accentHex: ISO_META.L2.accentHex,
      headline: isTunRawL3
        ? 'TUN 0B'
        : l2Present
          ? `${l2Row.byteLength}B MAC`
          : l2StrippedNow
            ? '已拆'
            : absentShortTag,
      targetIsoCode: 'L2',
    },
    {
      id: 'L3',
      label: isIpv6 ? 'L3 IPv6' : 'L3 IPv4',
      shortLabel: isIpv6 ? 'L3 v6' : 'L3 IP',
      pdu: 'Packet',
      byteLength: l3Row.byteLength,
      present: l3Present,
      isActive: l3Active,
      isNew: l3NewlyAdded,
      isChanged: l3Modified,
      isSealed: l3Status === 'sealed',
      isDropped: l3Status === 'dropped',
      isTunSkip: false,
      accentHex: ISO_META.L3.accentHex,
      headline: l3Present ? `${l3Row.byteLength}B TTL=${draft.ttl}` : l3StrippedNow ? '已拆' : absentShortTag,
      targetIsoCode: 'L3',
    },
    {
      id: 'L4',
      label: `L4 ${draft.protocol}`,
      shortLabel: `L4 ${draft.protocol}`,
      pdu: l4PduEn,
      byteLength: l4Row.byteLength,
      present: l4Present,
      isActive: l4Active,
      isNew: l4NewlyAdded,
      isChanged: l4Modified,
      isSealed: l4Status === 'sealed',
      isDropped: l4Status === 'dropped',
      isTunSkip: false,
      accentHex: ISO_META.L4.accentHex,
      headline: l4Present ? `${l4Row.byteLength}B :${draft.dstPort}` : absentShortTag,
      targetIsoCode: 'L4',
    },
    {
      id: 'L7',
      label: 'L5-L7 载荷',
      shortLabel: 'L5-L7',
      pdu:
        draft.l7Type === 'PROXY_ENCRYPTED'
          ? tunnelKind === 'wireguard'
            ? 'WG'
            : tunnelKind === 'frp'
              ? 'FRP'
              : tunnelKind === 'ngrok'
                ? 'TLS'
                : 'AEAD'
          : 'Data',
      byteLength: l7Row.byteLength,
      present: l7Present,
      isActive: l7Active || l6Active,
      isNew: !prevStage && l7Present,
      isChanged: l6Changed || l7DomainChanged,
      isSealed: l7Status === 'sealed',
      isDropped: l7Status === 'dropped',
      isTunSkip: false,
      accentHex: ISO_META.L7.accentHex,
      headline: l7Present
        ? draft.l7Type === 'PROXY_ENCRYPTED'
          ? `${
              tunnelKind === 'wireguard'
                ? 'WG'
                : tunnelKind === 'frp'
                  ? 'FRP'
                  : tunnelKind === 'ngrok'
                    ? 'ngrok'
                    : 'AEAD'
            } ${l7Row.byteLength}B`
          : `${l7Row.byteLength}B`
        : '无',
      targetIsoCode: l6Changed ? 'L6' : 'L7',
    },
  ];

  if (l2Present) {
    wireSegments.push({
      id: 'FCS',
      label: 'FCS 帧尾',
      shortLabel: 'FCS',
      pdu: 'CRC32',
      byteLength: 4,
      present: true,
      isActive: l2Active,
      isNew: l2NewlyAdded,
      isChanged: l2Modified,
      isSealed: false,
      isDropped: false,
      isTunSkip: false,
      accentHex: '#64748b',
      headline: '4B 校验',
      targetIsoCode: 'L2',
    });
  }

  const activeIsoCode: IsoLayerCode = l6Active ? 'L6' : stage.activeLayer;
  const activeRow = layers.find((r) => r.code === activeIsoCode) ?? l3Row;

  const flowDirectionLabel =
    flowDirection === 'dropped'
      ? '拦截丢包'
      : flowDirection === 'encapsulate'
        ? '自上而下封装 (L7 → L1)'
        : flowDirection === 'decapsulate'
          ? '自下而上解封 (L1 → L7)'
          : `中继转发 (拆至 ${device.maxLayer} · 上层密封)`;

  const activePduHeadline = stage.dropped
    ? `${activeRow.code} 丢包 · ${activeRow.pduName}`
    : `${activeRow.code} ${activeRow.nameZh} · ${activeRow.pduName} (${activeRow.pduEn})`;

  return {
    stageId: stage.id,
    stageIndex: stage.index,
    deviceId: device.id,
    deviceName: device.shortLabel,
    deviceMaxLayer: device.maxLayer,
    deviceMaxIsoRank,
    flowDirection,
    flowDirectionLabel,
    activeTcpIpLayer: stage.activeLayer,
    activeIsoCode,
    totalWireBytes: effectiveWireBytes,
    totalWireBits: effectiveWireBytes * 8,
    hasEthernet: curHasL2,
    isTunRawL3,
    isDropped: Boolean(stage.dropped),
    dropReason: stage.dropReason,
    layers,
    wireSegments,
    diffsFromPrev,
    activePduHeadline,
  };
}
