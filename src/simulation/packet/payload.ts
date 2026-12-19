import { type PacketField, type PacketDraft } from './types';
import { parseIpv4Bytes } from './primitives';

function encodeAsciiBytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out.push(code <= 0x7f ? code : 0x3f);
  }
  return out;
}

function encodeDnsQname(domain: string): number[] {
  const clean = domain.trim().replace(/\.$/, '') || 'example.com';
  const out: number[] = [];
  for (const label of clean.split('.')) {
    const bytes = encodeAsciiBytes(label.slice(0, 63));
    out.push(bytes.length, ...bytes);
  }
  out.push(0x00);
  return out;
}

export function buildL7Payload(draft: PacketDraft): {
  bytes: number[];
  title: string;
  fields: Array<Omit<PacketField, 'byteStart'> & { relStart: number }>;
} {
  const domain = draft.domain.trim() || 'google.com';

  if (draft.l7Type === 'TCP_CONTROL_ONLY') {
    return {
      bytes: [],
      title: '无应用层载荷（纯 TCP 控制报文）',
      fields: [],
    };
  }

  if (draft.l7Type === 'DNS_QUERY' || draft.l7Type === 'DNS_FAKEIP_REPLY' || draft.l7Type === 'DNS_REALIP_REPLY') {
    const isReply = draft.l7Type !== 'DNS_QUERY';
    const qname = encodeDnsQname(domain);
    const bytes: number[] = [
      0x4a, 0x1c, // Transaction ID
      isReply ? 0x81 : 0x01, isReply ? 0x80 : 0x00, // Flags
      0x00, 0x01, // QDCOUNT = 1
      0x00, isReply ? 0x01 : 0x00, // ANCOUNT
      0x00, 0x00, // NSCOUNT
      0x00, 0x00, // ARCOUNT
      ...qname,
      0x00, 0x01, // QTYPE = A
      0x00, 0x01, // QCLASS = IN
    ];

    const fields: Array<Omit<PacketField, 'byteStart'> & { relStart: number }> = [
      {
        id: 'l7.dnsHeader',
        layer: 'L7',
        name: 'DNS 头部 (ID & Flags)',
        valueDisplay: isReply ? 'ID 0x4A1C · QR=1 响应 (NOERROR)' : 'ID 0x4A1C · QR=0 标准递归查询',
        relStart: 0,
        byteLength: 12,
        bitDetail: isReply ? 'Flags=0x8180 (QR=1 Response, RD=1, RA=1)' : 'Flags=0x0100 (QR=0 Query, RD=1)',
        explanation: isReply
          ? 'DNS 响应头部标记 QR=1，ANCOUNT=1 表示携带 1 条 A 记录答案。'
          : '客户端发往 DNS 53 端口的标准明文查询报文；如果发往公网/ISP DNS，域名将以明文暴露。',
      },
      {
        id: 'l7.domain',
        layer: 'L7',
        name: 'DNS 查询域名 (QNAME)',
        valueDisplay: `${domain} (Type A / IN)`,
        relStart: 12,
        byteLength: qname.length + 4,
        explanation: 'DNS 协议用“长度前缀 + ASCII 字符”编码域名（如 06 google 03 com 00），路由器/ISP/防火墙可直接读取。',
        editableKey: 'domain',
      },
    ];

    if (isReply) {
      const answerIp = draft.dnsAnswerIp ?? (draft.l7Type === 'DNS_FAKEIP_REPLY' ? '198.18.0.11' : '142.250.190.46');
      const ttl = draft.dnsTtl ?? (draft.l7Type === 'DNS_FAKEIP_REPLY' ? 1 : 120);
      const ansStart = bytes.length;
      const ipBytes = parseIpv4Bytes(answerIp);
      bytes.push(
        0xc0, 0x0c, // Name pointer to offset 12
        0x00, 0x01, // Type A
        0x00, 0x01, // Class IN
        (ttl >>> 24) & 0xff, (ttl >>> 16) & 0xff, (ttl >>> 8) & 0xff, ttl & 0xff,
        0x00, 0x04, // RDLENGTH = 4
        ...ipBytes
      );
      fields.push({
        id: 'l7.dnsAnswer',
        layer: 'L7',
        name: draft.l7Type === 'DNS_FAKEIP_REPLY' ? 'DNS Answer (Fake-IP 假地址)' : 'DNS Answer (真实公网 IP)',
        valueDisplay: `A ${answerIp} (TTL=${ttl}s)`,
        relStart: ansStart,
        byteLength: 16,
        explanation:
          draft.l7Type === 'DNS_FAKEIP_REPLY'
            ? 'Clash 本地内存直接签发 198.18.0.x 假 IP（TTL=1s 防止系统长缓存），0ms 返回且绝不向上游泄露查询。'
            : '上游 DNS 返回的真实目标 IP 地址；在 Real-IP 模式下必须等待此次往返 (RTT) 完成才能建连。',
      });
    }

    return { bytes, title: isReply ? 'L7 DNS 响应报文 (UDP/53)' : 'L7 DNS 查询报文 (UDP/53)', fields };
  }

  if (draft.l7Type === 'HTTP_CONNECT') {
    const reqLine = `CONNECT ${domain}:${draft.dstPort === 7890 ? 443 : draft.dstPort} HTTP/1.1\r\n`;
    const hostLine = `Host: ${domain}\r\n\r\n`;
    const reqBytes = encodeAsciiBytes(reqLine);
    const hostBytes = encodeAsciiBytes(hostLine);
    return {
      bytes: [...reqBytes, ...hostBytes],
      title: 'L7 HTTP CONNECT 代理握手 (:7890)',
      fields: [
        {
          id: 'l7.httpMethod',
          layer: 'L7',
          name: 'HTTP CONNECT 请求行',
          valueDisplay: reqLine.trim(),
          relStart: 0,
          byteLength: reqBytes.length,
          explanation: '系统代理模式下，浏览器主动把真实目标域名明文写在 CONNECT 隧道请求中发给 Clash 本地端口 7890。',
          editableKey: 'domain',
        },
        {
          id: 'l7.domain',
          layer: 'L7',
          name: 'Host 头部',
          valueDisplay: hostLine.trim(),
          relStart: reqBytes.length,
          byteLength: hostBytes.length,
          explanation: 'Mihomo Mixed 入站嗅探首字节非 0x05 后走 HTTP 代理分支，直接提取此处域名进入规则匹配。',
          editableKey: 'domain',
        },
      ],
    };
  }

  if (draft.l7Type === 'PROXY_ENCRYPTED') {
    const sniBytes = encodeAsciiBytes('proxy-edge.example');
    const cipherPayload = [
      0x17, 0x03, 0x03, 0x00, 0x18,
      0x9f, 0x41, 0xc2, 0x7e, 0x18, 0xa4, 0x6d, 0x09,
      0x53, 0x8b, 0xe1, 0x2c, 0x77, 0xf0, 0x3a, 0x91,
      0x64, 0xbd, 0x08, 0x4c, 0xae, 0x15, 0x2f, 0x88,
    ];
    return {
      bytes: [...sniBytes, ...cipherPayload],
      title: 'L7 加密代理隧道 (TLS + AEAD 密文)',
      fields: [
        {
          id: 'l7.outerSni',
          layer: 'L7',
          name: '外层隧道伪装 SNI',
          valueDisplay: 'proxy-edge.example',
          relStart: 0,
          byteLength: sniBytes.length,
          explanation: '本地运营商与路由器只能看到连向海外代理节点 IP (203.0.113.88:443) 的外层 TLS 握手。',
        },
        {
          id: 'l7.domain',
          layer: 'L7',
          name: 'AEAD 密文载荷（内层携带真实域名）',
          valueDisplay: `加密封装 → 目标 ${domain}:443 (非 Fake-IP)`,
          relStart: sniBytes.length,
          byteLength: cipherPayload.length,
          explanation: `Clash 在出站前已从 Fake-IP 内存映射表还原出真实域名「${domain}」，加密后交给海外节点做远端无污染解析。`,
          editableKey: 'domain',
        },
      ],
    };
  }

  if (draft.l7Type === 'RAW_GAME_DATA') {
    const payload = [
      0x47, 0x41, 0x4d, 0x45, 0x01, 0x00, 0x00, 0x2a,
      0xde, 0xad, 0xbe, 0xef, 0x00, 0x10, 0x20, 0x30,
    ];
    return {
      bytes: payload,
      title: 'L7 游戏客户端原始二进制帧 (无域名)',
      fields: [
        {
          id: 'l7.gamePayload',
          layer: 'L7',
          name: '游戏二进制载荷',
          valueDisplay: 'MAGIC="GAME" · Seq=42 (16 bytes)',
          relStart: 0,
          byteLength: payload.length,
          explanation: '游戏客户端直接对纯 IP 8.8.8.8 通信，不携带 HTTP 代理头或 TLS SNI，在系统代理模式下会完全绕过 Clash。',
        },
      ],
    };
  }

  // Default: TLS ClientHello with real SNI extension bytes
  const sniAscii = encodeAsciiBytes(domain);
  const sniListLen = sniAscii.length + 3;
  const sniExtLen = sniListLen + 2;
  const headerBytes = [
    0x16, 0x03, 0x01, 0x00, (12 + sniExtLen) & 0xff, // TLS Record: Handshake, TLS 1.0 record ver
    0x01, 0x00, 0x00, (8 + sniExtLen) & 0xff, // Handshake: ClientHello
    0x03, 0x03, // Client Version: TLS 1.2/1.3 compat
  ];
  const extHeader = [
    0x00, 0x00, // Extension type: server_name (0)
    (sniExtLen >>> 8) & 0xff, sniExtLen & 0xff,
    (sniListLen >>> 8) & 0xff, sniListLen & 0xff,
    0x00, // Host name type = DNS hostname
    (sniAscii.length >>> 8) & 0xff, sniAscii.length & 0xff,
  ];
  return {
    bytes: [...headerBytes, ...extHeader, ...sniAscii],
    title: 'L7 TLS ClientHello (含明文 SNI 扩展)',
    fields: [
      {
        id: 'l7.tlsRecord',
        layer: 'L7',
        name: 'TLS Record & ClientHello 头部',
        valueDisplay: 'Handshake (0x16) · ClientHello (0x01)',
        relStart: 0,
        byteLength: headerBytes.length,
        bitDetail: 'ContentType=0x16 (Handshake), HandshakeType=0x01 (ClientHello)',
        explanation: 'HTTPS 建连的第一包明文握手，用于协商加密套件并携带 SNI 域名扩展。',
      },
      {
        id: 'l7.domain',
        layer: 'L7',
        name: 'TLS SNI 域名扩展 (server_name)',
        valueDisplay: domain,
        relStart: headerBytes.length,
        byteLength: extHeader.length + sniAscii.length,
        explanation: '即使 Fake-IP 映射丢失或走纯 IP，Mihomo 的 Sniffer 模块也能嗅探此处的明文 SNI 还原域名。',
        editableKey: 'domain',
      },
    ],
  };
}
