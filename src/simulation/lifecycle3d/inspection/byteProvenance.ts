import type { ByteProvenanceItem, LifecycleStage3D } from '../types';

export type EncapLayerId = 'L2' | 'L3' | 'L4' | 'L7';

export interface EncapsulatedByteSlice {
  /** Only the bytes that actually exist on the packet at this exact hop */
  bytes: number[];
  /** Start offset in the full pre-encoded frame.bytes */
  sliceStart: number;
  /** Layers currently wrapped onto the packet at this hop */
  presentLayers: Record<EncapLayerId, boolean>;
  /** Outer layers not yet encapsulated at this hop (e.g. ['L2','L3','L4'] at L7 birth) */
  missingOuterLayers: Array<'L2' | 'L3' | 'L4'>;
}

/**
 * Computes the exact bytes that physically exist at a given lifecycle hop.
 * At L7 birth (Hop 1), only L7 application payload bytes exist — L4 TCP, L3 IP, and L2 MAC
 * headers have NOT been prepended yet! As the packet descends the stack (L7 -> L4 -> L3 -> L2),
 * each layer prepends its own header bytes to the front of the buffer.
 */
export function getEncapsulatedByteSlice(stage: LifecycleStage3D): EncapsulatedByteSlice {
  const { frame, shells } = stage;
  const presentLayers: Record<EncapLayerId, boolean> = {
    L2: Boolean(shells.l2 && frame.draft.hasEthernet),
    L3: Boolean(shells.l3),
    L4: Boolean(shells.l4),
    L7: Boolean(shells.l7),
  };

  const layerOrder: EncapLayerId[] = ['L2', 'L3', 'L4', 'L7'];
  let sliceStart = frame.bytes.length;
  for (const id of layerOrder) {
    if (!presentLayers[id]) continue;
    const summary = frame.layers.find((l) => l.id === id);
    if (summary && summary.byteLength > 0) {
      sliceStart = summary.byteStart;
      break;
    }
  }
  if (sliceStart > frame.bytes.length) sliceStart = 0;

  const missingOuterLayers: Array<'L2' | 'L3' | 'L4'> = [];
  if (!presentLayers.L2) missingOuterLayers.push('L2');
  if (!presentLayers.L3) missingOuterLayers.push('L3');
  if (!presentLayers.L4) missingOuterLayers.push('L4');

  return {
    bytes: frame.bytes.slice(sliceStart),
    sliceStart,
    presentLayers,
    missingOuterLayers,
  };
}

/**
 * Generates wire-level byte-by-byte provenance for ANY 3D lifecycle stage across all 13 built-in
 * devices AND user-added custom PCs/Switches/Routers: explicitly explains WHO stamped/rewrote
 * each byte range, its hex bytes, whether it was mutated at THIS exact hop, and WHAT PURPOSE it serves.
 * Only includes fields belonging to layers that have ALREADY been encapsulated at this hop.
 */
export function getByteProvenanceList(
  stage: LifecycleStage3D,
  sourceApp: 'antigravity' | 'chrome' = 'antigravity'
): ByteProvenanceItem[] {
  const appName = sourceApp === 'antigravity' ? 'Antigravity 软件' : 'Chrome 浏览器';
  const { frame, id: stageId, deviceId } = stage;
  const bytes = frame.bytes;
  const encap = getEncapsulatedByteSlice(stage);
  const isRouter = deviceId === 'home-router';
  const isCustomRouter = deviceId.startsWith('custom-router');
  const isIsp = deviceId === 'isp-gateway';
  const isJpIxp = deviceId === 'jp-ixp';
  const isUsIxp = deviceId === 'us-ixp';
  const isWifiAp = deviceId === 'wifi-ap';
  const isOnt = deviceId === 'fiber-ont';
  const isSwitch =
    deviceId === 'lan-switch' ||
    deviceId === 'desk-switch' ||
    deviceId === 'olt-switch' ||
    deviceId === 'dc-tor-switch' ||
    deviceId.startsWith('custom-switch');
  const isFirewall =
    deviceId === 'home-firewall' ||
    deviceId === 'cloud-firewall' ||
    deviceId.startsWith('custom-firewall');
  const isL2OnlyHop = isSwitch || isWifiAp || isOnt;
  const isL3TransitHop = isRouter || isCustomRouter || isIsp || isJpIxp || isUsIxp;
  const isTailscaleStage = stageId.startsWith('ts-');
  const isFrpStage = stageId.startsWith('frp-');
  const isNgrokStage = stageId.startsWith('ng-');
  const isUsProxy = deviceId === 'proxy-server' && !isFrpStage && !isNgrokStage;
  const isFrpVpsBridge = stageId === 'frp-vps-bridge';
  const isNgrokEdge = stageId === 'ng-edge-reverse';
  const isCdnEdge = deviceId === 'cdn-edge';
  const isGeminiDest = deviceId === 'public-server' && frame.draft.srcIp === '45.77.120.88';
  const isClashInboundL4 = stageId === 'pc-clash-inbound-l4';
  const isClashInboundL7 = stageId === 'pc-clash-inbound-l7';
  const isClashOutL4 = stageId === 'pc-clash-out-l4';
  const isClashOutL3 = stageId === 'pc-clash-out-l3';
  const isClashStage = stageId === 'pc-clash-tun-core';
  const isClashOutboundL3Stage = isClashStage || isClashOutL3;
  const isClashOutboundL4Stage = isClashStage || isClashOutL4;
  const isClashActiveOnPc =
    isClashStage ||
    isClashOutL4 ||
    isClashOutL3 ||
    (stageId === 'pc-l2-wifi' && Boolean(frame.draft.socketBoundToPhysNic));
  const isProxyEncrypted = frame.draft.l7Type === 'PROXY_ENCRYPTED';
  const isClashEncrypted = isProxyEncrypted && !isTailscaleStage && !isFrpStage && !isNgrokStage;
  const isLoopbackLo0 =
    !frame.draft.hasEthernet &&
    stage.shells.l3 &&
    (frame.draft.srcIp === '127.0.0.1' || frame.draft.dstIp === '127.0.0.1');
  const isTunRawL3 =
    !frame.draft.hasEthernet &&
    stage.shells.l3 &&
    !isLoopbackLo0 &&
    (stage.activeSoftware === 'clash-tun' ||
      stage.activeSoftware === 'tailscale-nic' ||
      frame.draft.dstIp.startsWith('198.18.') ||
      frame.draft.srcIp.startsWith('198.18.') ||
      frame.draft.dstIp.startsWith('100.64.') ||
      frame.draft.srcIp.startsWith('100.64.'));

  const visibleFields = frame.fields.filter((field) => {
    if (field.layer === 'L2') return encap.presentLayers.L2;
    if (field.layer === 'L3') return encap.presentLayers.L3;
    if (field.layer === 'L4') return encap.presentLayers.L4;
    return encap.presentLayers.L7;
  });

  return visibleFields.map((field) => {
    const slice = bytes.slice(field.byteStart, field.byteStart + field.byteLength);
    const hexSnippet = slice.map((b) => b.toString(16).padStart(2, '0')).join(' ');

    let stampedBy = 'OS 内核协议栈';
    let stampBadge = '内核封装';
    let stampTone: ByteProvenanceItem['stampTone'] = 'sky';
    let purpose = field.explanation;
    let changedAtThisHop = false;

    switch (field.id) {
      case 'l2.dstMac':
      case 'l2.srcMac':
      case 'l2.etherType': {
        if (isRouter) {
          stampedBy = '东京家庭主路由器 L2 网卡（剥离旧 LAN MAC → 重贴 WAN MAC）';
          stampBadge = '主路由重贴 L2';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isCustomRouter) {
          stampedBy = '自定义三层路由器 L2 接口（剥离下级 MAC → 重封下一跳 MAC）';
          stampBadge = '自定义路由重贴 L2';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isIsp) {
          stampedBy = '东京 NTT 汇聚网关 (AS4713) L2（替换为东京城域骨干 MAC）';
          stampBadge = 'NTT 改写 L2';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isJpIxp) {
          stampedBy = '日本千叶海缆出口 (AS2914) L2（封装跨太平洋海缆干线帧头）';
          stampBadge = '海缆出口改写 L2';
          stampTone = 'sky';
          changedAtThisHop = true;
        } else if (isUsIxp) {
          stampedBy = '洛杉矶 Equinix LA1 交换中心 L2（重封指向美国机房的 MAC）';
          stampBadge = 'LA1 改写 L2';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isFrpVpsBridge) {
          stampedBy = '公网 VPS frps 中转节点网卡（重封发往回程海缆网关的 L2 帧头）';
          stampBadge = 'frps 重封 L2';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isNgrokEdge) {
          stampedBy = 'ngrok Cloud Edge 边缘网关网卡（重封回程隧道 L2 帧头）';
          stampBadge = 'ngrok Edge 重封 L2';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isUsProxy) {
          stampedBy = '美国代理节点物理网卡（重构发往 CDN / 目标机房的 L2 帧头）';
          stampBadge = '美代理重封 L2';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isCdnEdge) {
          stampedBy = 'CDN 边缘节点网卡（解封入站 L2 或重封回源机房内网 MAC）';
          stampBadge = 'CDN 边缘 L2';
          stampTone = 'sky';
          changedAtThisHop = true;
        } else if (isWifiAp) {
          stampedBy = '客厅 Wi-Fi 6 AP（将 802.11ax 无线帧头桥接为 802.3 以太网帧头，保留源/目的 MAC）';
          stampBadge = 'AP 无线转有线';
          stampTone = 'teal';
          changedAtThisHop = true;
        } else if (isOnt) {
          stampedBy = 'NTT GE-PON 光猫（二层光电透传，以太网 MAC 字节保持原样不动）';
          stampBadge = '光猫光电透传';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else if (isSwitch) {
          stampedBy = '电脑物理网卡加装 · 交换机只读取 Dst MAC 查 CAM 端口表，绝不改写！';
          stampBadge = '交换机只读不改';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else if (isFirewall) {
          stampedBy = '透明串接状态防火墙（保留原 L2 MAC 帧头，仅深度检视 L3+L4 五元组）';
          stampBadge = '防火墙透明透传 L2';
          stampTone = 'amber';
          changedAtThisHop = false;
        } else {
          stampedBy = '本机物理网卡驱动 (Wi-Fi 6E / Ethernet) + ARP 表';
          stampBadge = '本机网卡贴 L2';
          stampTone = 'teal';
          changedAtThisHop = stageId === 'pc-l2-wifi' || stageId === 'pc-l2-eth';
        }
        if (field.id === 'l2.dstMac') {
          purpose =
            '决定「当前这一跳」物理链路的直接接收设备 MAC（仅在相邻两台三层节点间有效，每经过一次 L3 路由器都会彻底重写）。';
        } else if (field.id === 'l2.srcMac') {
          purpose =
            '标明当前发出数据帧的物理网卡硬件地址；局域网交换机靠这 6 字节自动学习 MAC-端口映射表。';
        } else {
          const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.srcIp.includes(':');
          purpose = isV6Frame
            ? '2 字节协议类型标识（0x86DD = IPv6），告诉接收方网卡：拆掉这 14 字节外壳后应交给 IPv6 引擎处理。'
            : '2 字节协议类型标识（0x0800 = IPv4），告诉接收方网卡：拆掉这 14 字节外壳后应交给 IPv4 引擎处理。';
        }
        break;
      }

      case 'l3.verIhl': {
        const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.srcIp.includes(':');
        if (isV6Frame) {
          stampedBy = '用户电脑 OS 内核 IPv6 协议栈 (RFC 8200)';
          stampBadge = 'IPv6 定长 40B 首部';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'ipv6-pc-l3';
          purpose =
            '前 4 字节包含 Version=6 (0x6) + 流量类别 + 20 位 Flow Label；IPv6 首部固定为 40 字节，极大简化了路由器硬件解析。';
          break;
        }
        stampedBy = isFrpVpsBridge
          ? '公网 VPS frps 服务端内核 IPv4 栈（沿反向隧道回推）'
          : isNgrokEdge
            ? 'ngrok Cloud Edge 边缘节点内核 IPv4 栈（反向隧道注入）'
            : isUsProxy
              ? '美国代理服务器内核 IPv4 栈（发起新连接重封）'
              : isClashOutboundL3Stage
                ? 'Clash 出站连接 ② 经 OS 内核 IPv4 栈封装'
                : isTailscaleStage && isTunRawL3
                  ? 'Tailscale 虚拟网卡 tailscale0（WireGuard 三层 TUN）'
                  : isLoopbackLo0
                    ? 'OS 内核回环接口 lo0（127.0.0.1 内存直交）'
                    : '用户电脑 OS 内核 IPv4 协议栈';
        stampBadge = frame.draft.hasEthernet
          ? 'OS 写 IPv4 头'
          : isTailscaleStage && isTunRawL3
            ? 'tailscale0 裸包 0x45'
            : isTunRawL3
              ? 'TUN 裸包起点 0x45'
              : isLoopbackLo0
                ? 'lo0 回环起点 0x45'
                : 'OS 写 IPv4 头 (待封 L2)';
        stampTone = 'sky';
        changedAtThisHop =
          stageId === 'pc-l3-route' ||
          stageId === 'cgnat-pc-l3' ||
          stageId === 'ts-pc-l3-lpm' ||
          isClashOutboundL3Stage ||
          isUsProxy ||
          isFrpVpsBridge ||
          isNgrokEdge;
        purpose = frame.draft.hasEthernet
          ? '首字节 0x45 表示 IPv4 (4) 且首部固定 20 字节 (5×4B)，解析器据此确定 L4 头部从哪里开始。'
          : isTailscaleStage && isTunRawL3
            ? '在 Tailscale 虚拟网卡 tailscale0 (WireGuard L3 TUN) 中无以太网 L2 帧头，0x45 直接位于第 0 字节！'
            : isTunRawL3
              ? '在 Clash TUN 虚拟网卡中无 L2 帧头，0x45 直接位于第 0 字节！这是区分 TUN 三层裸包与普通以太网帧的铁证。'
              : isLoopbackLo0
                ? '未开 TUN 时，Chrome 发往本机 127.0.0.1:7890 走回环接口 lo0，不需要物理网卡 MAC 帧头，直接从 IPv4 首字节 0x45 开始。'
                : isClashOutboundL3Stage
                  ? 'OS 内核刚为 Clash 的全新出站连接 ② 封装 20B IPv4 首部（首字节 0x45）；下一跳交给物理网卡时会在最前面补上 14B 以太网帧头。'
                  : 'OS 内核网络层刚封装 20B IPv4 首部（首字节 0x45 表示 IPv4 + 20B 首部），下一跳递交物理网卡时将在最前面补上 14B 以太网 L2 帧头。';
        break;
      }

      case 'l3.totalLen': {
        const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.srcIp.includes(':');
        if (isV6Frame) {
          stampedBy = 'OS 内核 IPv6 协议栈';
          stampBadge = 'IPv6 净荷长度';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'ipv6-pc-l3';
          purpose = '标明 IPv6 40 字节固定首部之后的 L4 + L7 净荷长度（不含 40B 首部自身）。';
          break;
        }
        stampedBy = isFrpVpsBridge
          ? '公网 VPS frps 内核 IPv4 栈'
          : isNgrokEdge
            ? 'ngrok Cloud Edge 内核 IPv4 栈'
            : isUsProxy
              ? '美国代理节点内核 IPv4 栈'
              : isClashOutboundL3Stage
                ? 'OS 内核为 Clash 连接 ② 计算 IP 总长'
                : 'OS 内核 IPv4 协议栈';
        stampBadge = '内核算包长';
        stampTone = 'sky';
        changedAtThisHop =
          stageId === 'pc-l3-route' ||
          stageId === 'cgnat-pc-l3' ||
          isClashOutboundL3Stage ||
          isUsProxy ||
          isFrpVpsBridge ||
          isNgrokEdge;
        purpose = '标明整个 IPv4 数据报总字节数（首部 + L4 + L7），供接收端精确截取完整载荷边界。';
        break;
      }

      case 'l3.ttl': {
        if (isRouter) {
          stampedBy = '东京家庭主路由器 L3 路由芯片（本跳执行 TTL 减 1）';
          stampBadge = '主路由 TTL-1';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isCustomRouter) {
          stampedBy = '自定义三层路由器 L3 引擎（本跳额外执行一次 TTL 减 1）';
          stampBadge = '自定义路由 TTL-1';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isIsp) {
          stampedBy = '东京 NTT 汇聚网关 (AS4713) L3（本跳执行 TTL 减 1）';
          stampBadge = 'NTT BNG TTL-1';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isJpIxp) {
          stampedBy = '千叶国际海缆出口 (AS2914) L3（跨洋前再执行 TTL 减 1）';
          stampBadge = '千叶海缆 TTL-1';
          stampTone = 'sky';
          changedAtThisHop = true;
        } else if (isUsIxp) {
          stampedBy = '洛杉矶 Equinix LA1 交换中心 L3（美西落地交接 TTL 减 1）';
          stampBadge = 'LA1 IXP TTL-1';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isL2OnlyHop) {
          stampedBy = '纯二层设备 (AP / 交换机 / 光猫) 看不懂 L3，TTL 纹丝不动！';
          stampBadge = 'L2 设备不改 TTL';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else if (isFirewall) {
          stampedBy = '透明状态防火墙（检视 IP 首部但不做 L3 路由转发，TTL 保持不变！）';
          stampBadge = '防火墙只检不减 TTL';
          stampTone = 'amber';
          changedAtThisHop = false;
        } else if (isFrpVpsBridge) {
          stampedBy = '公网 VPS frps 服务端沿反向隧道发包（重置 TTL=64）';
          stampBadge = 'frps 重置 TTL';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isNgrokEdge) {
          stampedBy = 'ngrok Cloud Edge 边缘网关沿反向隧道注入（重置 TTL=64）';
          stampBadge = 'ngrok 重置 TTL';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isUsProxy) {
          stampedBy = '美国代理服务器重建全新出站 IPv4 连接（重置 TTL=64）';
          stampBadge = '美代理重置 TTL';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isCdnEdge) {
          stampedBy = 'CDN 边缘节点接收或转发（TTL 减 1 / 终结连接）';
          stampBadge = 'CDN 边缘 TTL';
          stampTone = 'sky';
          changedAtThisHop = true;
        } else {
          stampedBy = 'OS 内核 IPv4 协议栈（写入初始跳数上限）';
          stampBadge = '内核置初始 TTL';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'pc-l3-route' || isClashOutboundL3Stage;
        }
        purpose =
          '路由防环路生命计数器：每经过一台 L3 路由器就减 1（L2 交换机/AP/光猫不减），归零立刻丢包并回发 ICMP Time Exceeded。';
        break;
      }

      case 'l3.protocol': {
        stampedBy = 'OS 内核 IPv4 协议栈';
        stampBadge = frame.draft.protocol === 'TCP' ? '标识 L4=TCP(0x06)' : '标识 L4=UDP(0x11)';
        stampTone = 'sky';
        changedAtThisHop = stageId === 'pc-l3-route' || isClashOutboundL3Stage;
        purpose =
          '1 字节上层协议号（0x06=TCP，0x11=UDP），告诉目标主机拆掉 IPv4 头部后把载荷交给 TCP 还是 UDP 引擎。';
        break;
      }

      case 'l3.checksum': {
        if (!frame.ipv4ChecksumValid) {
          stampedBy = '你手动破坏了这 2 字节校验和！';
          stampBadge = '已手动篡改损坏';
          stampTone = 'rose';
          changedAtThisHop = true;
        } else if (isRouter) {
          stampedBy = '东京家庭主路由器（因修改了 TTL 与 SNAT 源 IP，必须重算 RFC 1071）';
          stampBadge = '主路由重算校验';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isCustomRouter || isIsp || isJpIxp || isUsIxp) {
          stampedBy = `${stage.whereNow.split('·')[0].trim()}（因 TTL 减 1，本跳必须重算 RFC 1071）`;
          stampBadge = 'L3 重算校验';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isFrpVpsBridge) {
          stampedBy = '公网 VPS frps 内核（为反向隧道回程 IP 头部计算 RFC 1071 校验和）';
          stampBadge = 'frps 新算校验';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isNgrokEdge) {
          stampedBy = 'ngrok Cloud Edge 内核（为反向隧道回程 IP 头部计算 RFC 1071 校验和）';
          stampBadge = 'ngrok 新算校验';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isUsProxy) {
          stampedBy = '美国代理节点内核（为新美国 IP 头部计算校验和）';
          stampBadge = '美代理新算校验';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else {
          stampedBy = 'OS 内核 IPv4 引擎（按 RFC 1071 对 20B 首部逐词反码求和）';
          stampBadge = 'RFC 1071 校验';
          stampTone = 'sky';
          changedAtThisHop =
            stageId === 'pc-l3-route' || stageId === 'cgnat-pc-l3' || isClashOutboundL3Stage;
        }
        purpose =
          '2 字节硬件级防篡改校验码：只要 IPv4 首部里任意 1 bit（包括 TTL/IP）发生变动都必须重算，否则下一跳直接静默丢包。';
        break;
      }

      case 'l3.srcIp': {
        const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.srcIp.includes(':');
        if (isV6Frame) {
          stampedBy = `本机全球公网 IPv6 (${frame.draft.srcIp}) · 经家庭路由与运营商全程零 NAT 改写！`;
          stampBadge = 'IPv6 全球单播 · 零 NAT';
          stampTone = 'emerald';
          changedAtThisHop = stageId === 'ipv6-pc-l3';
          purpose =
            '16 字节 (128-bit) 全球唯一公网单播地址：家庭设备直接可路由，彻底摆脱 IPv4 双层 NAT/CGNAT 束缚！';
          break;
        }
        if (frame.draft.srcIp.startsWith('100.64.88.')) {
          stampedBy = `Tailscale 虚拟网卡 tailscale0（WireGuard 组网固定 IP ${frame.draft.srcIp}）`;
          stampBadge = 'Tailscale 组网 IP';
          stampTone = 'teal';
          changedAtThisHop = stageId === 'ts-pc-l3-lpm' || stageId === 'ts-peer-deliver';
        } else if (frame.draft.srcIp.startsWith('100.64.')) {
          stampedBy = `家庭主路由第一层 NAT/PAT（已改写为运营商 CGNAT 私有地址 ${frame.draft.srcIp}）`;
          stampBadge = '一层 PAT → 100.64.x.x';
          stampTone = 'amber';
          changedAtThisHop = isRouter;
        } else if (stageId.includes('cgnat-hop-isp') || stageId === 'frp-out-isp' || stageId === 'ts-isp-cgnat' || stageId === 'ng-out-isp') {
          stampedBy = `NTT 运营商第二层 CGNAT（已将 100.64 再次转换为共享公网 IP ${frame.draft.srcIp}）`;
          stampBadge = '二层 CGNAT 改写';
          stampTone = 'rose';
          changedAtThisHop = true;
        } else if (isFrpVpsBridge || (isFrpStage && frame.draft.srcIp === '45.77.120.88')) {
          stampedBy = `公网 VPS frps 中转服务端（公网源 IP ${frame.draft.srcIp}）`;
          stampBadge = 'frps 公网源 IP';
          stampTone = 'violet';
          changedAtThisHop = isFrpVpsBridge;
        } else if (isNgrokEdge || (isNgrokStage && stageId.startsWith('ng-in-'))) {
          stampedBy = `ngrok Cloud Edge 边缘网关（公网源 IP ${frame.draft.srcIp}）`;
          stampBadge = 'ngrok Edge 源 IP';
          stampTone = 'violet';
          changedAtThisHop = isNgrokEdge;
        } else if (isUsProxy || isGeminiDest || (isCdnEdge && frame.draft.srcIp === '45.77.120.88')) {
          stampedBy = '美国洛杉矶代理/中转节点（公网出口 IP 45.77.120.88）';
          stampBadge = '公网节点源 IP';
          stampTone = 'violet';
          changedAtThisHop = isUsProxy;
        } else if (isRouter || isIsp || isJpIxp || isUsIxp || isOnt) {
          stampedBy = `东京家庭主路由器 / 运营商 SNAT/NAT 模块（当前源 IP ${frame.draft.srcIp}）`;
          stampBadge = isRouter ? '主路由 SNAT 改写' : '携带出口公网 IP';
          stampTone = 'amber';
          changedAtThisHop = isRouter;
        } else if (isCustomRouter) {
          stampedBy = `自定义三层路由器（当前源 IP ${frame.draft.srcIp}）`;
          stampBadge = '自定义路由源 IP';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (isClashActiveOnPc) {
          stampedBy = `Clash 连接 ② 出站 Socket（绑定物理网卡 IP ${frame.draft.srcIp}）`;
          stampBadge = 'Clash 绑定物理 IP';
          stampTone = 'violet';
          changedAtThisHop = isClashOutboundL3Stage;
        } else if (stageId === 'pc-l2-wifi' || stageId === 'cgnat-pc-l2') {
          stampedBy = `本机物理网卡出站（携带 OS 写入的本机源 IP ${frame.draft.srcIp}）`;
          stampBadge = '本机物理网卡 IP';
          stampTone = 'sky';
          changedAtThisHop = false;
        } else {
          stampedBy = `OS 内核依据出站网卡填写本机源 IP（当前 ${frame.draft.srcIp}）`;
          stampBadge = '本机源 IP';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'pc-l3-route' || stageId === 'cgnat-pc-l3';
        }
        purpose =
          '4 字节发送方身份标识：决定回程数据包发给谁，也是目标服务端识别访问来源 IP 的关键字段。';
        break;
      }

      case 'l3.dstIp': {
        const isV6Frame = frame.draft.ipVersion === 6 || frame.draft.dstIp.includes(':');
        if (isV6Frame) {
          stampedBy = `DNS AAAA 记录解析出的 128 位目标公网 IPv6 (${frame.draft.dstIp})`;
          stampBadge = 'IPv6 目的地址';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'ipv6-pc-l3';
          purpose =
            '16 字节 (128-bit) IPv6 全网路由地址：沿途每台三层 IPv6 路由器按 128 位最长前缀匹配 (LPM) 查表直达目标！';
          break;
        }
        if (
          stageId === 'frp-in-isp-dnat' ||
          stageId === 'frp-in-router-dnat' ||
          stageId === 'ng-in-isp-dnat' ||
          stageId === 'ng-in-router-dnat'
        ) {
          stampedBy =
            stageId.includes('isp-dnat')
              ? `运营商 CGNAT 查反向状态表执行 DNAT（目的改为你家路由 WAN ${frame.draft.dstIp}）`
              : `家庭主路由查 Conntrack 状态表执行 DNAT（目的还原为内网主机 ${frame.draft.dstIp}）`;
          stampBadge = '反向穿透 DNAT 改写';
          stampTone = 'amber';
          changedAtThisHop = true;
        } else if (frame.draft.dstIp.startsWith('100.64.88.')) {
          stampedBy = `Tailscale MagicDNS 解析出的远端组网虚拟 IP (${frame.draft.dstIp} · 命中 /10 路由)`;
          stampBadge = 'Tailscale 目标 IP';
          stampTone = 'teal';
          changedAtThisHop = stageId === 'ts-pc-l3-lpm';
        } else if (isTailscaleStage) {
          stampedBy = `Tailscale 控制面协商出的外层隧道目标端点 IP (${frame.draft.dstIp} · STUN P2P / DERP 中继)`;
          stampBadge = 'Tailscale 端点 IP';
          stampTone = 'teal';
          changedAtThisHop = stageId === 'ts-pc-l2';
        } else if (isFrpVpsBridge) {
          stampedBy = `公网 VPS frps 查已建隧道映射表（反向回推至运营商公网 IP ${frame.draft.dstIp}）`;
          stampBadge = 'frps 反向目的 IP';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isFrpStage) {
          stampedBy = stageId.startsWith('frp-out-')
            ? `家庭 NAS frpc 客户端配置的目标公网 VPS 地址 (${frame.draft.dstIp})`
            : `公网 frps 回程隧道目的地址 (${frame.draft.dstIp})`;
          stampBadge = stageId.startsWith('frp-out-') ? 'frps 公网目标 IP' : 'FRP 回程目的 IP';
          stampTone = 'sky';
          changedAtThisHop = false;
        } else if (isNgrokEdge) {
          stampedBy = `ngrok Cloud Edge 查已建长连接隧道（反向注入至运营商公网 IP ${frame.draft.dstIp}）`;
          stampBadge = 'ngrok 反向目的 IP';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isNgrokStage) {
          stampedBy = stageId.startsWith('ng-out-')
            ? `ngrok Agent 主动外连的 ngrok Cloud Edge 公网入口 IP (${frame.draft.dstIp})`
            : `ngrok 反向隧道回程目的地址 (${frame.draft.dstIp})`;
          stampBadge = stageId.startsWith('ng-out-') ? 'ngrok Edge IP' : 'ngrok 回程目的 IP';
          stampTone = 'sky';
          changedAtThisHop = false;
        } else if (isUsProxy || isGeminiDest || (isCdnEdge && frame.draft.srcIp === '45.77.120.88')) {
          stampedBy = `美国代理节点本地无污染 DNS 解析（填入目标真实 IP ${frame.draft.dstIp}）`;
          stampBadge = '美代理填目标 IP';
          stampTone = 'emerald';
          changedAtThisHop = isUsProxy;
        } else if (isClashOutboundL3Stage || (isClashEncrypted && !stageId.startsWith('pc-l7'))) {
          stampedBy = `Clash 连接 ② 经 OS 内核写入外层目标 IP（指向美国出口节点 ${frame.draft.dstIp}）`;
          stampBadge = 'Clash 指向美节点';
          stampTone = 'violet';
          changedAtThisHop = isClashOutboundL3Stage;
        } else if (frame.draft.dstIp.startsWith('198.18.')) {
          stampedBy = 'Clash 内置 Fake-IP DNS（0ms 签发假地址 198.18.0.x 引流进 TUN）';
          stampBadge = 'Clash Fake-IP';
          stampTone = 'violet';
          changedAtThisHop = stageId === 'pc-l3-route';
        } else {
          stampedBy = `${appName} 解析目标后由 OS 内核写入目的 IP (${frame.draft.dstIp})`;
          stampBadge = '目标服务器 IP';
          stampTone = 'sky';
          changedAtThisHop = stageId === 'pc-l3-route' || stageId === 'cgnat-pc-l3';
        }
        purpose =
          '4 字节全网路由导航地址：每一台三层路由器都拿着这 4 字节做 32 位最长前缀匹配 (LPM)，决定下一跳把包送去哪。';
        break;
      }

      case 'l4.srcPort':
      case 'l4.dstPort':
      case 'l4.seqAck':
      case 'l4.flags':
      case 'l4.udpLen': {
        if (isFirewall) {
          stampedBy = stage.dropped
            ? '状态防火墙在 L4 深度查验五元组与端口后触发 ACL 策略拦截 [ DROP ]！'
            : '状态防火墙在 L4 深度查验源/目的端口与 TCP 标志位，确认符合状态表后原样放行！';
          stampBadge = stage.dropped ? '防火墙 L4 拦截 DROP' : '防火墙 L4 状态检视';
          stampTone = stage.dropped ? 'rose' : 'amber';
          changedAtThisHop = false;
        } else if (isL3TransitHop || isL2OnlyHop) {
          stampedBy = '本机/代理 L4 写入 · 中间 AP、交换机、光猫与各级路由器绝不拆封 L4，原样密封透传！';
          stampBadge = '沿途设备未动 L4';
          stampTone = 'teal';
          changedAtThisHop = false;
        } else if (isFrpVpsBridge) {
          stampedBy = '公网 VPS frps 隧道复用引擎（复用既有 TCP 7000 长连接回推外部请求）';
          stampBadge = 'frps 隧道端口';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isNgrokEdge) {
          stampedBy = 'ngrok Cloud Edge 边缘网关（复用既有 TLS 443 隧道反向注入请求）';
          stampBadge = 'ngrok 隧道端口';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isUsProxy) {
          stampedBy = '美国代理服务器内核 TCP 栈（向目标/CDN 建立全新外层 TCP 443 连接）';
          stampBadge = '美代理新建 TCP';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isCdnEdge) {
          stampedBy = 'CDN 边缘节点 TCP/TLS 终结与回源连接池';
          stampBadge = 'CDN 边缘 L4';
          stampTone = 'sky';
          changedAtThisHop = true;
        } else if (isClashInboundL4) {
          stampedBy = `OS 内核 / TUN 剥离 L3 IP 头后检视目的端口 :${frame.draft.dstPort}（命中 Clash 入站监听！）`;
          stampBadge = '拆 L3 查端口交付';
          stampTone = 'sky';
          changedAtThisHop = false;
        } else if (isClashOutboundL4Stage) {
          stampedBy = `OS 内核 TCP 协议栈（为 Clash 新建的连接 ② 分配端口 :${frame.draft.srcPort} → :${frame.draft.dstPort}）`;
          stampBadge = '连接 ② 新 TCP 头';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else {
          stampedBy = `操作系统内核 ${frame.draft.protocol} 协议栈（为当前进程分配端口会话）`;
          stampBadge = `OS ${frame.draft.protocol} 栈加装`;
          stampTone = 'violet';
          changedAtThisHop = stageId === 'pc-l4-encap' || stageId === 'ipv6-pc-l4';
        }
        if (field.id === 'l4.srcPort') {
          purpose = `2 字节临时源端口：用来区分本机同时运行的多个网络进程，让回包精准投递回原连接。`;
        } else if (field.id === 'l4.dstPort') {
          purpose =
            '2 字节服务端口号（443=HTTPS/TLS，53=DNS，445=SMB，7000=frps，41641=WireGuard），指定目标设备上由哪个监听进程接收。';
        } else if (field.id === 'l4.flags') {
          purpose =
            '1 字节连接状态控制位（SYN 建连 / ACK 确认 / PSH 立即推送 / FIN 优雅关闭 / RST 强制中断）。';
        } else {
          purpose = field.explanation;
        }
        break;
      }

      default: {
        // L7 Application Payload bytes
        if (isTailscaleStage) {
          if (stageId === 'ts-pc-l7') {
            stampedBy = '本机应用进程直接写入（访问远端 Tailscale 组网节点业务数据）';
            stampBadge = '应用写入 L7';
            stampTone = 'emerald';
            changedAtThisHop = true;
          } else if (stageId === 'ts-peer-deliver') {
            stampedBy = '远端 Tailscale 节点 WireGuard 解密后交付给目标应用进程';
            stampBadge = '远端解密交付';
            stampTone = 'emerald';
            changedAtThisHop = true;
          } else {
            stampedBy =
              'Tailscale WireGuard (ChaCha20-Poly1305) 端到端加密载荷 · 沿途路由器、运营商与跨洋海缆完全盲视！';
            stampBadge = 'WireGuard 端到端密文';
            stampTone = 'teal';
            changedAtThisHop = stageId === 'ts-pc-l3-lpm';
          }
          purpose =
            field.id === 'l7.domain' || field.id === 'l7.outerSni'
              ? '原始内层 IP/TCP 与应用数据已由 Tailscale WireGuard 端到端加密，沿途公网路由器只能看到外层加密 UDP/TLS 载荷。'
              : field.explanation;
          break;
        }
        if (isFrpStage) {
          if (stageId === 'frp-out-nas') {
            stampedBy = '家庭 NAS frpc 客户端进程（主动发起出站控制与数据隧道握手）';
            stampBadge = 'frpc 出站建链';
            stampTone = 'emerald';
            changedAtThisHop = true;
          } else if (isFrpVpsBridge) {
            stampedBy = '公网 VPS frps 服务端（接收外部访问请求并复用既有反向隧道回推至家庭 NAS）';
            stampBadge = 'frps 隧道桥接';
            stampTone = 'violet';
            changedAtThisHop = true;
          } else if (stageId === 'frp-in-nas-done') {
            stampedBy = '家庭 NAS frpc 客户端解封反向隧道，转交本机 Web / SMB 服务处理';
            stampBadge = 'NAS 本地交付';
            stampTone = 'emerald';
            changedAtThisHop = true;
          } else {
            stampedBy =
              'FRP 反向穿透加密隧道载荷（frpc ⇄ frps 长连接复用，沿途 NAT/运营商仅透传外层流量）';
            stampBadge = 'FRP 隧道密文';
            stampTone = 'violet';
            changedAtThisHop = false;
          }
          purpose =
            field.id === 'l7.domain' || field.id === 'l7.outerSni'
              ? '外部用户的业务请求被封装在 frpc ⇄ frps 长连接加密隧道内，沿途运营商与路由器只能按状态表透传。'
              : field.explanation;
          break;
        }
        if (isNgrokStage) {
          if (stageId === 'ng-pc-daemon') {
            stampedBy = '本机 ngrok Agent 守护进程（主动发起出站 TLS 443 隧道握手至 ngrok Cloud Edge）';
            stampBadge = 'ngrok Agent 建链';
            stampTone = 'emerald';
            changedAtThisHop = true;
          } else if (isNgrokEdge) {
            stampedBy = 'ngrok Cloud Edge 边缘网关（终止公网 HTTPS 并沿既有 TLS 隧道反向注入请求）';
            stampBadge = 'ngrok Edge 反向注入';
            stampTone = 'violet';
            changedAtThisHop = true;
          } else if (stageId === 'ng-pc-localhost') {
            stampedBy = '本机 ngrok Agent 解封反向隧道，转发给本机 localhost:3000 开发服务';
            stampBadge = '转交 localhost:3000';
            stampTone = 'emerald';
            changedAtThisHop = true;
          } else {
            stampedBy =
              'ngrok TLS 443 反向隧道密文载荷（沿途运营商与路由器按反向状态表透传，看不到内网 HTTP 明文）';
            stampBadge = 'ngrok TLS 密文';
            stampTone = 'violet';
            changedAtThisHop = false;
          }
          purpose =
            field.id === 'l7.domain' || field.id === 'l7.outerSni'
              ? '公网访问 demo-app.ngrok-free.app 的请求经 ngrok Edge 加密复用进既有 TLS 443 隧道，安全回流至内网电脑。'
              : field.explanation;
          break;
        }
        if (isFirewall) {
          stampedBy = isClashEncrypted
            ? '防火墙最高只检视至 L4 端口与状态表，绝不解密 L7 Clash AEAD / TLS 密文载荷！'
            : '防火墙最高只检视至 L4 端口与连接状态，L7 应用层 TLS 密文原样密封放行！';
          stampBadge = '防火墙不解密 L7';
          stampTone = 'amber';
          changedAtThisHop = false;
        } else if (isL3TransitHop || isL2OnlyHop) {
          stampedBy = isClashEncrypted
            ? 'Clash AEAD 密文载荷 · 沿途路由器、NTT、海缆与美西 IXP 均完全看不懂且不拆封！'
            : `${appName} 业务载荷 · 沿途二/三层设备绝不拆封 L7，原样透传`;
          stampBadge = isClashEncrypted ? 'AEAD 密文·沿途盲视' : 'L7 原样密封透传';
          stampTone = isClashEncrypted ? 'violet' : 'emerald';
          changedAtThisHop = false;
        } else if (isClashInboundL7) {
          stampedBy = `Clash 核心刚从连接 ① 拆封收到的原始 L7 请求（${appName} 明文载荷，准备匹配分流规则）`;
          stampBadge = 'Clash 收信读域名';
          stampTone = 'emerald';
          changedAtThisHop = false;
        } else if (isClashStage && isClashEncrypted) {
          stampedBy = `Clash 核心代理引擎（把 ${appName} 的原始请求加密打包进 AEAD 隧道，开启连接 ②）`;
          stampBadge = 'Clash 加密隧道载荷';
          stampTone = 'violet';
          changedAtThisHop = true;
        } else if (isClashOutL4 || isClashOutL3) {
          stampedBy = isClashEncrypted
            ? 'Clash 连接 ② 已加密的 AEAD 载荷（OS 正在逐层套上新 L4/L3 外壳，L7 字节不变）'
            : 'Clash 连接 ② 直连业务载荷（OS 正在逐层套上新 L4/L3 外壳，L7 字节不变）';
          stampBadge = isClashEncrypted ? '连接 ② AEAD 密文' : '连接 ② L7 载荷';
          stampTone = isClashEncrypted ? 'violet' : 'emerald';
          changedAtThisHop = false;
        } else if (isUsProxy) {
          stampedBy = '美国代理服务端（解开日本密文，还原纯正 TLS ClientHello 发往目标/CDN）';
          stampBadge = '美代理还原 L7 载荷';
          stampTone = 'emerald';
          changedAtThisHop = true;
        } else if (isCdnEdge) {
          stampedBy =
            stageId === 'cdn-edge-l7-hit'
              ? 'CDN 边缘节点直接拆封 L7 并命中本地缓存返回响应 (X-Cache: HIT)'
              : 'CDN 边缘节点检查缓存未命中 (MISS) / 动态请求，透传回源站';
          stampBadge = stageId === 'cdn-edge-l7-hit' ? 'CDN 缓存直接命中' : 'CDN 回源透传';
          stampTone = stageId === 'cdn-edge-l7-hit' ? 'emerald' : 'sky';
          changedAtThisHop = true;
        } else if (isGeminiDest) {
          stampedBy = `${appName} 构造的原始请求，由源站服务器 L7 最终解封读取`;
          stampBadge = '源站读取 L7';
          stampTone = 'emerald';
          changedAtThisHop = true;
        } else {
          stampedBy = `${appName} 应用进程直接写入（包含目标域名 SNI / 请求业务数据）`;
          stampBadge = `${sourceApp === 'antigravity' ? 'Antigravity' : 'Chrome'} 写入 L7`;
          stampTone = 'emerald';
          changedAtThisHop = stageId === 'pc-l7-birth';
        }
        purpose =
          field.id === 'l7.domain'
            ? isClashEncrypted
              ? '原本明文暴露的域名已被 Clash 锁入加密载荷，沿途运营商无法嗅探你的访问目标。'
              : 'TLS SNI 或 DNS 查询中的目标域名（如 gemini.google.com），决定服务器签发哪张 HTTPS 证书与路由到哪个应用。'
            : field.explanation;
        break;
      }
    }

    return {
      id: field.id,
      layer: field.layer,
      name: field.name,
      valueDisplay: field.valueDisplay,
      byteStart: Math.max(0, field.byteStart - encap.sliceStart),
      byteLength: field.byteLength,
      hexSnippet,
      stampedBy,
      stampBadge,
      stampTone,
      purpose,
      changedAtThisHop,
    };
  });
}
