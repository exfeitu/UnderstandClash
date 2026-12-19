import {
  type PacketField,
  type PacketLayerSummary,
  type PacketDraft,
  type EncodedPacketFrame,
} from './types';
import {
  parseIpv4Bytes,
  parseIpv6Bytes,
  parseMacBytes,
  ipToBinaryDotted,
  encodeTcpFlagsByte,
  formatTcpFlags,
  computeIpv4Checksum,
  verifyIpv4Checksum,
} from './primitives';
import { buildL7Payload } from './payload';

/**
 * Encodes a PacketDraft into real wire bytes + byte-accurate protocol dissector fields + real RFC 1071 IPv4 checksum.
 */
export function encodePacketFrame(draft: PacketDraft): EncodedPacketFrame {
  const bytes: number[] = [];
  const layers: PacketLayerSummary[] = [];
  const fields: PacketField[] = [];

  const l7 = buildL7Payload(draft);
  const l4Length = draft.protocol === 'TCP' ? 20 : 8;
  const isIpv6 =
    draft.ipVersion === 6 ||
    draft.srcIp.includes(':') ||
    draft.dstIp.includes(':');
  const ipTotalLength = (isIpv6 ? 40 : 20) + l4Length + l7.bytes.length;

  // --- Layer 2: Ethernet II (14 bytes) when NOT on raw L3 TUN interface ---
  if (draft.hasEthernet) {
    const l2Start = bytes.length;
    const dstMacBytes = parseMacBytes(draft.dstMac);
    const srcMacBytes = parseMacBytes(draft.srcMac);
    const etherTypeBytes = isIpv6 ? [0x86, 0xdd] : [0x08, 0x00];
    bytes.push(...dstMacBytes, ...srcMacBytes, ...etherTypeBytes);

    layers.push({
      id: 'L2',
      title: 'L2 以太网帧头 (Ethernet II)',
      subtitle: isIpv6
        ? '14 Bytes · EtherType=0x86DD 标识载荷为 IPv6'
        : '14 Bytes · 决定物理链路的下一跳 MAC',
      byteStart: l2Start,
      byteLength: 14,
    });

    fields.push(
      {
        id: 'l2.dstMac',
        layer: 'L2',
        name: '目的 MAC (Dst MAC)',
        valueDisplay: draft.dstMac,
        byteStart: l2Start,
        byteLength: 6,
        explanation: isIpv6
          ? 'IPv6 不再使用 ARP 广播，而是通过 ICMPv6 NDP 邻居发现解析下一跳网关 MAC（跨跳依然每跳替换）。'
          : '同网段直连填目标设备 MAC（如 NAS），跨网段则填下一跳网关 MAC（如路由器）；每经过一跳路由器都会改写。',
      },
      {
        id: 'l2.srcMac',
        layer: 'L2',
        name: '源 MAC (Src MAC)',
        valueDisplay: draft.srcMac,
        byteStart: l2Start + 6,
        byteLength: 6,
        explanation: '当前发出该数据帧的物理网卡硬件地址（Wi-Fi 或有线以太网卡）。',
      },
      {
        id: 'l2.etherType',
        layer: 'L2',
        name: '以太网类型 (EtherType)',
        valueDisplay: isIpv6 ? '0x86DD (IPv6)' : '0x0800 (IPv4)',
        byteStart: l2Start + 12,
        byteLength: 2,
        explanation: isIpv6
          ? '0x86DD 告知网卡驱动与交换机：载荷内封装的是 128 位地址的 IPv6 数据包（IPv4 为 0x0800，ARP 为 0x0806）。'
          : '告知网卡驱动载荷内封装的是 IPv4 网络层数据包（0x0806 为 ARP，0x86DD 为 IPv6）。',
      }
    );
  }

  // --- Layer 3: IPv6 Fixed 40-byte Header (RFC 8200) OR IPv4 20-byte Header ---
  const l3Start = bytes.length;
  const ttlClamped = Math.max(0, Math.min(255, Math.round(draft.ttl)));
  const protoNum = draft.protocol === 'TCP' ? 6 : 17;
  let checksumValid = true;
  let ipv4ChecksumHex = 'N/A (IPv6 无 L3 校验和)';

  if (isIpv6) {
    const payloadLen = l4Length + l7.bytes.length;
    const srcV6Bytes = parseIpv6Bytes(draft.srcIp);
    const dstV6Bytes = parseIpv6Bytes(draft.dstIp);
    const v6Header: number[] = [
      0x60, 0x01, 0x23, 0x45, // Version=6 (0110) | Traffic Class=0 | Flow Label=0x12345
      (payloadLen >>> 8) & 0xff,
      payloadLen & 0xff,
      protoNum, // Next Header (6=TCP, 17=UDP)
      ttlClamped, // Hop Limit (replaces IPv4 TTL)
      ...srcV6Bytes,
      ...dstV6Bytes,
    ];
    bytes.push(...v6Header);

    layers.push({
      id: 'L3',
      title: draft.hasEthernet
        ? 'L3 网络层 (IPv6 · 定长 40 字节 · 无 NAT)'
        : 'L3 网络层 (Raw IPv6 · TUN 无以太网帧头)',
      subtitle: `40 Bytes 固定首部 · 128 位全球单播地址 · 取消 L3 校验和`,
      byteStart: l3Start,
      byteLength: 40,
    });

    fields.push(
      {
        id: 'l3.verIhl',
        layer: 'L3',
        name: '版本 / 流量类别 / 流标签 (Ver=6 · Flow Label)',
        valueDisplay: 'IPv6 (6) · TC=0 · Flow=0x12345',
        byteStart: l3Start,
        byteLength: 4,
        bitDetail: '高4位 0110 (IPv6) | 8位 Traffic Class | 20位 Flow Label（支持核心网无状态流控）',
        explanation: 'IPv6 彻底去掉了可变首部长度 (IHL) 和分片选项，固定为 40 字节，让硬件路由器以极高线速转发。',
        editableKey: 'hasEthernet',
      },
      {
        id: 'l3.totalLen',
        layer: 'L3',
        name: '净荷长度 (Payload Length)',
        valueDisplay: `${payloadLen} Bytes (不含 40B 首部)`,
        byteStart: l3Start + 4,
        byteLength: 2,
        explanation: '仅统计 IPv6 40 字节首部之后的传输层 + 应用层净荷长度（IPv4 的 Total Length 含首部）。',
      },
      {
        id: 'l3.protocol',
        layer: 'L3',
        name: '下一个首部 (Next Header)',
        valueDisplay: draft.protocol === 'TCP' ? '6 (TCP)' : '17 (UDP)',
        byteStart: l3Start + 6,
        byteLength: 1,
        explanation: '等价于 IPv4 的 Protocol 字段（0x06=TCP，0x11=UDP，0x3A=ICMPv6），也可串联扩展首部。',
        editableKey: 'protocol',
      },
      {
        id: 'l3.ttl',
        layer: 'L3',
        name: '跳数限制 (Hop Limit · 无 L3 校验和)',
        valueDisplay: `${ttlClamped} hops (减 1 无需重算校验和)`,
        byteStart: l3Start + 7,
        byteLength: 1,
        bitDetail: `0b${ttlClamped.toString(2).padStart(8, '0')} (${ttlClamped}) · IPv6 已废除 L3 校验和`,
        explanation: '等价于 IPv4 的 TTL，每经过一台三层路由器减 1；因为 IPv6 删除了 L3 校验和，路由器改完 Hop Limit 直接转发，无需重算 RFC 1071！',
        editableKey: 'ttl',
      },
      {
        id: 'l3.srcIp',
        layer: 'L3',
        name: '源 IPv6 地址 (128-bit Global Unicast)',
        valueDisplay: draft.srcIp,
        byteStart: l3Start + 8,
        byteLength: 16,
        bitDetail: `16 Bytes · 2000::/3 全球唯一公网单播地址（端到端零 NAT！）`,
        explanation: 'IPv6 拥有 2^128 个地址，连家庭电脑和 NAS 都能直接分到全球可路由公网 IPv6（经 SLAAC / DHCPv6-PD），过主路由器无需 SNAT 改写！',
        editableKey: 'srcIp',
      },
      {
        id: 'l3.dstIp',
        layer: 'L3',
        name: '目的 IPv6 地址 (128-bit Dst IPv6)',
        valueDisplay: draft.dstIp,
        byteStart: l3Start + 24,
        byteLength: 16,
        bitDetail: `16 Bytes · 按 128 位最长前缀匹配 (/64 · /48 · /32)`,
        explanation: '全网 IPv6 核心路由器通过 128 位 LPM 查表转发；配合防火墙放行策略，公网设备可直接端到端访问家庭设备，无需内网穿透！',
        editableKey: 'dstIp',
      }
    );
  } else {
    const srcIpBytes = parseIpv4Bytes(draft.srcIp);
    const dstIpBytes = parseIpv4Bytes(draft.dstIp);

    const ipHeader: number[] = [
      0x45, // Version=4, IHL=5 (20 bytes)
      0x00, // DSCP / ECN
      (ipTotalLength >>> 8) & 0xff,
      ipTotalLength & 0xff,
      0x1a, 0x2b, // Identification
      0x40, 0x00, // Flags (DF=1) + Frag Offset
      ttlClamped,
      protoNum,
      0x00, 0x00, // Checksum placeholder
      ...srcIpBytes,
      ...dstIpBytes,
    ];

    const validChecksum = computeIpv4Checksum(ipHeader);
    const finalChecksum = draft.corruptChecksum ? (validChecksum ^ 0x00ff) & 0xffff : validChecksum;
    ipHeader[10] = (finalChecksum >>> 8) & 0xff;
    ipHeader[11] = finalChecksum & 0xff;
    checksumValid = verifyIpv4Checksum(ipHeader);
    ipv4ChecksumHex = `0x${finalChecksum.toString(16).toUpperCase().padStart(4, '0')}`;

    bytes.push(...ipHeader);

    const isLo0 = !draft.hasEthernet && (draft.srcIp === '127.0.0.1' || draft.dstIp === '127.0.0.1');
    const isTunLike =
      !draft.hasEthernet &&
      !isLo0 &&
      (draft.dstIp.startsWith('198.18.') ||
        draft.srcIp.startsWith('198.18.') ||
        draft.dstIp.startsWith('100.64.') ||
        draft.srcIp.startsWith('100.64.'));

    layers.push({
      id: 'L3',
      title: draft.hasEthernet
        ? 'L3 网络层 (IPv4)'
        : isLo0
          ? 'L3 网络层 (IPv4 · 回环接口 lo0 无以太网帧头)'
          : isTunLike
            ? 'L3 网络层 (Raw IPv4 · TUN 无以太网帧头)'
            : 'L3 网络层 (IPv4 · 尚未封装以太网 L2 帧头)',
      subtitle: `20 Bytes · 路由表 LPM 查表依据 · 总长 ${ipTotalLength}B`,
      byteStart: l3Start,
      byteLength: 20,
    });

    fields.push(
      {
        id: 'l3.verIhl',
        layer: 'L3',
        name: '版本与首部长度 (Ver / IHL)',
        valueDisplay: 'IPv4 (4) · IHL=5 (20 Bytes)',
        byteStart: l3Start,
        byteLength: 1,
        bitDetail: '高4位 0100 (IPv4) | 低4位 0101 (5 × 4 = 20B)',
        explanation: draft.hasEthernet
          ? '首字节 0x45 表示 IPv4 (4) 与 20 字节标准首部长度 (IHL=5)，位于 14 字节以太网帧头之后。'
          : isLo0
            ? '本机回环接口 lo0 (127.0.0.1) 不经过物理网卡，无需 14 字节以太网 MAC 帧头，直接从 IPv4 首字节 0x45 开始。'
            : isTunLike
              ? 'TUN 虚拟网卡是纯三层设备，内核直接从 0x45 开始读写原始 IPv4 包，不附带 14 字节以太网 MAC 头。'
              : '数据包尚在本机协议栈内，尚未交给物理网卡封装 14 字节以太网帧头，首字节 0x45 表示 IPv4 + 20B 首部。',
        editableKey: 'hasEthernet',
      },
      {
        id: 'l3.totalLen',
        layer: 'L3',
        name: 'IP 总长度 (Total Length)',
        valueDisplay: `${ipTotalLength} Bytes (0x${ipTotalLength.toString(16).toUpperCase().padStart(4, '0')})`,
        byteStart: l3Start + 2,
        byteLength: 2,
        explanation: '包含 IPv4 头部 (20B) + 传输层头部 + 应用层载荷的全部字节数。',
      },
      {
        id: 'l3.ttl',
        layer: 'L3',
        name: '生存时间 (TTL)',
        valueDisplay: `${ttlClamped} hops`,
        byteStart: l3Start + 8,
        byteLength: 1,
        bitDetail: `0b${ttlClamped.toString(2).padStart(8, '0')} (${ttlClamped})`,
        explanation: '每经过一个三层路由器必须减 1；减至 0 时路由器直接丢弃并回复 ICMP Time Exceeded，防止路由环路把包无限转发。',
        editableKey: 'ttl',
      },
      {
        id: 'l3.protocol',
        layer: 'L3',
        name: '上层协议号 (Protocol)',
        valueDisplay: draft.protocol === 'TCP' ? '6 (TCP)' : '17 (UDP)',
        byteStart: l3Start + 9,
        byteLength: 1,
        explanation: '告知操作系统协议栈或 Mihomo gVisor 网络栈：该把载荷交给 TCP (6) 还是 UDP (17) 处理。',
        editableKey: 'protocol',
      },
      {
        id: 'l3.checksum',
        layer: 'L3',
        name: 'IPv4 首部校验和 (Header Checksum)',
        valueDisplay: checksumValid ? `${ipv4ChecksumHex} (RFC 1071 校验通过)` : `${ipv4ChecksumHex} (校验错误!)`,
        byteStart: l3Start + 10,
        byteLength: 2,
        explanation: '基于 20 字节 IPv4 头部按 RFC 1071 反码求和实时计算；只要 TTL、源 IP 或目的 IP 被改写，路由器/NAT 必须重新计算校验和，否则接收端直接丢包。',
        editableKey: 'corruptChecksum',
      },
      {
        id: 'l3.srcIp',
        layer: 'L3',
        name: '源 IP 地址 (Src IP)',
        valueDisplay: draft.srcIp,
        byteStart: l3Start + 12,
        byteLength: 4,
        bitDetail: ipToBinaryDotted(draft.srcIp),
        explanation: '由操作系统根据出站网卡选定（Wi-Fi 为 192.168.1.105，有线为 192.168.50.100，TUN 为 198.18.0.1）；开启 ICS/NAT 转发时会被改写。',
        editableKey: 'srcIp',
      },
      {
        id: 'l3.dstIp',
        layer: 'L3',
        name: '目的 IP 地址 (Dst IP)',
        valueDisplay: draft.dstIp,
        byteStart: l3Start + 16,
        byteLength: 4,
        bitDetail: ipToBinaryDotted(draft.dstIp),
        explanation: '内核路由引擎执行最长前缀匹配 (LPM) 的唯一依据；Fake-IP 模式下此处是 198.18.0.x 假地址，出站前会被 Clash 替换为代理节点 IP。',
        editableKey: 'dstIp',
      }
    );
  }

  // --- Layer 4: TCP (20B) or UDP (8B) ---
  const l4Start = bytes.length;
  const srcPort = Math.max(1, Math.min(65535, Math.round(draft.srcPort)));
  const dstPort = Math.max(1, Math.min(65535, Math.round(draft.dstPort)));

  if (draft.protocol === 'TCP') {
    const flagsByte = encodeTcpFlagsByte(draft.tcpFlags);
    const seq = draft.seqNum >>> 0;
    const ack = draft.ackNum >>> 0;
    const tcpHeader: number[] = [
      (srcPort >>> 8) & 0xff, srcPort & 0xff,
      (dstPort >>> 8) & 0xff, dstPort & 0xff,
      (seq >>> 24) & 0xff, (seq >>> 16) & 0xff, (seq >>> 8) & 0xff, seq & 0xff,
      (ack >>> 24) & 0xff, (ack >>> 16) & 0xff, (ack >>> 8) & 0xff, ack & 0xff,
      0x50, // Data offset = 5 (20 bytes)
      flagsByte,
      0xfa, 0xf0, // Window = 64240
      0x7c, 0x31, // TCP checksum (symbolic)
      0x00, 0x00, // Urgent pointer
    ];
    bytes.push(...tcpHeader);

    layers.push({
      id: 'L4',
      title: 'L4 传输层 (TCP)',
      subtitle: `20 Bytes · :${srcPort} → :${dstPort} · ${formatTcpFlags(draft.tcpFlags)}`,
      byteStart: l4Start,
      byteLength: 20,
    });

    fields.push(
      {
        id: 'l4.srcPort',
        layer: 'L4',
        name: '源端口 (Src Port)',
        valueDisplay: String(srcPort),
        byteStart: l4Start,
        byteLength: 2,
        explanation: '操作系统分配的临时端口，用于区分本机上的不同进程与并发连接（四元组的一部分）。',
        editableKey: 'srcPort',
      },
      {
        id: 'l4.dstPort',
        layer: 'L4',
        name: '目的端口 (Dst Port)',
        valueDisplay: String(dstPort),
        byteStart: l4Start + 2,
        byteLength: 2,
        explanation: '标识目标服务（443=HTTPS/TLS，7890=Clash Mixed 入站，445=NAS SMB，22=SSH）。',
        editableKey: 'dstPort',
      },
      {
        id: 'l4.seqAck',
        layer: 'L4',
        name: '序列号 / 确认号 (Seq / Ack)',
        valueDisplay: `Seq=${seq} · Ack=${ack}`,
        byteStart: l4Start + 4,
        byteLength: 8,
        explanation: 'TCP 可靠传输与流重组的核心序号；Mihomo TUN 使用 gVisor 用户态 TCP 栈维护此状态机。',
      },
      {
        id: 'l4.flags',
        layer: 'L4',
        name: 'TCP 控制标志位 (Flags)',
        valueDisplay: formatTcpFlags(draft.tcpFlags),
        byteStart: l4Start + 13,
        byteLength: 1,
        bitDetail: `0b${flagsByte.toString(2).padStart(8, '0')} [CWR ECE URG ACK=${draft.tcpFlags.ack ? 1 : 0} PSH=${draft.tcpFlags.psh ? 1 : 0} RST=${draft.tcpFlags.rst ? 1 : 0} SYN=${draft.tcpFlags.syn ? 1 : 0} FIN=${draft.tcpFlags.fin ? 1 : 0}]`,
        explanation: 'SYN 发起三次握手，PSH+ACK 推送应用数据，RST 表示端口未监听或策略拒绝（例如 Allow LAN 关闭时拒绝局域网连接）。',
        editableKey: 'tcpFlags',
      }
    );
  } else {
    const udpLen = 8 + l7.bytes.length;
    const udpHeader: number[] = [
      (srcPort >>> 8) & 0xff, srcPort & 0xff,
      (dstPort >>> 8) & 0xff, dstPort & 0xff,
      (udpLen >>> 8) & 0xff, udpLen & 0xff,
      0x41, 0x9e,
    ];
    bytes.push(...udpHeader);

    layers.push({
      id: 'L4',
      title: 'L4 传输层 (UDP)',
      subtitle: `8 Bytes · :${srcPort} → :${dstPort} · 无连接报文`,
      byteStart: l4Start,
      byteLength: 8,
    });

    fields.push(
      {
        id: 'l4.srcPort',
        layer: 'L4',
        name: 'UDP 源端口 (Src Port)',
        valueDisplay: String(srcPort),
        byteStart: l4Start,
        byteLength: 2,
        explanation: '客户端 DNS 或游戏 UDP 套接字的本地监听端口。',
        editableKey: 'srcPort',
      },
      {
        id: 'l4.dstPort',
        layer: 'L4',
        name: 'UDP 目的端口 (Dst Port)',
        valueDisplay: String(dstPort),
        byteStart: l4Start + 2,
        byteLength: 2,
        explanation: '53 为标准 DNS 端口；Clash Fake-IP 会在本地 53 端口劫持 DNS UDP 查询并 0ms 签发假 IP。',
        editableKey: 'dstPort',
      },
      {
        id: 'l4.udpLen',
        layer: 'L4',
        name: 'UDP 报文长度 (Length)',
        valueDisplay: `${udpLen} Bytes`,
        byteStart: l4Start + 4,
        byteLength: 2,
        explanation: '8 字节 UDP 头部加上 DNS/游戏应用载荷长度。',
      }
    );
  }

  // --- Layer 7: Application Payload ---
  if (l7.bytes.length > 0) {
    const l7Start = bytes.length;
    bytes.push(...l7.bytes);
    layers.push({
      id: 'L7',
      title: l7.title,
      subtitle: `${l7.bytes.length} Bytes · 应用层协议载荷`,
      byteStart: l7Start,
      byteLength: l7.bytes.length,
    });
    for (const f of l7.fields) {
      fields.push({
        id: f.id,
        layer: f.layer,
        name: f.name,
        valueDisplay: f.valueDisplay,
        byteStart: l7Start + f.relStart,
        byteLength: f.byteLength,
        bitDetail: f.bitDetail,
        explanation: f.explanation,
        editableKey: f.editableKey,
      });
    }
  }

  const isV6 = draft.ipVersion === 6 || draft.srcIp.includes(':');
  const isLo0Summary = !draft.hasEthernet && (draft.srcIp === '127.0.0.1' || draft.dstIp === '127.0.0.1');
  const isTunSummary =
    !draft.hasEthernet &&
    !isLo0Summary &&
    (draft.dstIp.startsWith('198.18.') ||
      draft.srcIp.startsWith('198.18.') ||
      draft.dstIp.startsWith('100.64.') ||
      draft.srcIp.startsWith('100.64.'));
  const l2Tag = draft.hasEthernet
    ? isV6
      ? 'Eth+IPv6'
      : 'Eth+IPv4'
    : isLo0Summary
      ? 'Loopback lo0 IPv4'
      : isTunSummary
        ? isV6
          ? 'Raw TUN IPv6'
          : 'Raw TUN IPv4'
        : isV6
          ? 'Host IPv6 (No L2)'
          : 'Host IPv4 (No L2)';
  const summary = `${l2Tag} · ${draft.srcIp}:${srcPort} → ${draft.dstIp}:${dstPort} (${draft.protocol}, TTL=${ttlClamped}, ${bytes.length}B)`;

  return {
    draft,
    bytes,
    layers,
    fields,
    ipv4ChecksumHex,
    ipv4ChecksumValid: checksumValid,
    summary,
  };
}
