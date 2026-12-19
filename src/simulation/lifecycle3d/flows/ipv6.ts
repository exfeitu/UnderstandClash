import { encodePacketFrame, isValidIpv6, type PacketDraft } from '../../packetEngine';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';
import { resolveWiredRoute } from '../delivery/wiredTraversal';

export function runIPv6(ctx: FlowContext): Lifecycle3DPlan {
  const {
    intervention,
    topology,
    allDevices,
    sourceDeviceId,
    sourceLabel,
    pushStage,
    finish,
  } = ctx;

  const srcV6 = isValidIpv6(intervention.srcIp) ? intervention.srcIp : '240b:10:8a40:100::105';
  const dstV6 = isValidIpv6(intervention.dstIp) ? intervention.dstIp : '2404:6800:4005:81a::200e';
  const domain = intervention.domain || 'ipv6.google.com';
  let hopLimit = intervention.ttl;

  const mkV6 = (overrides: Partial<PacketDraft>) =>
    encodePacketFrame(
      makeDraft(intervention, {
        ipVersion: 6,
        srcIp: srcV6,
        dstIp: dstV6,
        ttl: hopLimit,
        domain,
        l7Type: 'TLS_CLIENT_HELLO',
        ...overrides,
      })
    );

  pushStage({
    id: 'ipv6-pc-l7',
    deviceId: sourceDeviceId,
    activeLayer: 'L7',
    activeSoftware: intervention.sourceApp,
    phaseLabel: `${sourceLabel} · L7 发起 IPv6 请求 (AAAA 记录)`,
    title: `浏览器查询 AAAA 记录并向全球 IPv6 (${dstV6}) 发起 HTTPS 请求`,
    detail: `在双栈网络中，Happy Eyeballs (RFC 8305) 优先使用 DNS AAAA 记录返回的 128 位 IPv6 地址 ${dstV6}，无需经过任何 IPv4 NAT 转换。`,
    whereNow: `${sourceLabel} · L7 应用层 → Chrome 浏览器`,
    operator: 'Chrome 浏览器 (DNS AAAA + TLS 1.3 SNI)',
    nextDestination: `向下递交 L4 TCP 传输层 (:${intervention.srcPort} → :${intervention.dstPort})`,
    encapsulationAction: '生成 [ L7 TLS · 目标 AAAA ]',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkV6({ hasEthernet: false }),
    tone: 'emerald',
  });

  pushStage({
    id: 'ipv6-pc-l4',
    deviceId: sourceDeviceId,
    activeLayer: 'L4',
    phaseLabel: `${sourceLabel} · L4 TCP 传输层封装`,
    title: `封装 TCP 头部 (:${intervention.srcPort} → :${intervention.dstPort}) · 绑定 IPv6 伪首部校验`,
    detail: `在 IPv6 中 L3 取消了首部校验和，因此传输层 (TCP/UDP) 强制使用 128 位源/目的 IPv6 伪首部计算 L4 校验和，确保端到端完整性。`,
    whereNow: `${sourceLabel} · L4 传输层 (TCP 协议栈)`,
    operator: 'OS 内核 TCP/IPv6 Socket 栈',
    nextDestination: `向下递交 L3 IPv6 网络层（封装 40 字节定长首部）`,
    encapsulationAction: '封装 [ L4 TCP | L7 ]',
    shells: { l7: true, l4: true, l3: false, l2: false },
    frame: mkV6({ hasEthernet: false }),
    tone: 'violet',
  });

  if (hopLimit <= 0) {
    pushStage({
      id: 'ipv6-pc-drop',
      deviceId: sourceDeviceId,
      activeLayer: 'L3',
      phaseLabel: `${sourceLabel} · L3 IPv6 Hop Limit = 0 丢包`,
      title: 'IPv6 Hop Limit = 0 · 协议栈拒绝转发 [ ICMPv6 Time Exceeded ]',
      detail: '跳数限制 (Hop Limit) 为 0，数据包原地丢弃并触发 ICMPv6 Type 3 超时错误。',
      whereNow: `${sourceLabel} · L3 IPv6 协议栈`,
      operator: 'OS 内核 IPv6 路由引擎',
      nextDestination: '已原地丢弃 [ DROP ]',
      encapsulationAction: 'Hop Limit=0 · 丢包 [ DROP ]',
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: mkV6({ hasEthernet: false }),
      tone: 'rose',
      dropped: true,
      dropReason: 'IPv6 Hop Limit = 0，触发 ICMPv6 Type 3 丢包。',
    });
    return finish();
  }

  pushStage({
    id: 'ipv6-pc-l3',
    deviceId: sourceDeviceId,
    activeLayer: 'L3',
    activeSoftware: 'os-kernel',
    phaseLabel: `${sourceLabel} · L3 IPv6 定长 40B 首部 (2000::/3 全球公网地址)`,
    title: `封装 40 字节 IPv6 首部 (${srcV6} → ${dstV6}) · 无 L3 校验和`,
    detail: `家庭电脑已通过 SLAAC / DHCPv6-PD 直接获得运营商下发的 /64 全球单播公网 IPv6 (${srcV6})！IPv6 首部固定 40 字节（含 16B 源地址 + 16B 目的地址），彻底取消了 IPv4 的 L3 校验和与分片字段。`,
    whereNow: `${sourceLabel} · L3 网络层 → OS IPv6 路由表 (::/0)`,
    operator: 'OS 内核 IPv6 协议栈 (RFC 8200 · 128-bit LPM)',
    nextDestination: '经 ICMPv6 NDP 邻居发现解析网关 MAC，向下递交 L2 物理网卡',
    encapsulationAction: '封装 40B [ L3 IPv6 | L4 | L7 ]',
    shells: { l7: true, l4: true, l3: true, l2: false },
    frame: mkV6({ hasEthernet: false }),
    tone: 'sky',
  });

  pushStage({
    id: 'ipv6-pc-l2',
    deviceId: sourceDeviceId,
    activeLayer: 'L2',
    phaseLabel: `${sourceLabel} · L2 物理网卡封装 EtherType 0x86DD`,
    title: '套上以太网帧头 (EtherType = 0x86DD 标识 IPv6) 发出',
    detail: `IPv6 废除了 ARP 广播，改为使用 ICMPv6 组播 NDP (Neighbor Discovery) 查得主路由器 MAC (c0:56:27:aa:bb:01)，并把以太网帧类型字段写为 0x86DD（IPv4 是 0x0800）。`,
    whereNow: `${sourceLabel} · L2 物理网卡 (Wi-Fi 6E)`,
    operator: 'Wi-Fi 6E 网卡驱动 + ICMPv6 NDP 缓存表',
    nextDestination: '经家庭局域网链路发往客厅 Wi-Fi 6 AP / 弱电箱交换机',
    encapsulationAction: '贴 L2 帧头 [ EtherType=0x86DD ]',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkV6({ hasEthernet: true }),
    tone: 'teal',
  });

  const v6Path = resolveWiredRoute(
    topology.cables,
    sourceDeviceId,
    'public-server',
    allDevices,
    new Set(['proxy-server', 'dns-server', 'lan-nas']),
    true
  );

  if (!v6Path) {
    pushStage({
      id: 'ipv6-link-drop',
      deviceId: sourceDeviceId,
      activeLayer: 'L1',
      phaseLabel: `${sourceLabel} · L1 物理链路中断`,
      title: '物理链路已断开 · 无法送达 IPv6 公网目标 [ DROP ]',
      detail: '当前自定义接线拓扑中无通路到达公网服务器，请检查网线/光纤连接。',
      whereNow: `${sourceLabel} · L1 物理接口`,
      operator: '物理网卡链路检测芯片',
      nextDestination: '链路中断 [ DROP ]',
      encapsulationAction: 'NO CARRIER · 丢包',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkV6({ hasEthernet: true }),
      tone: 'rose',
      dropped: true,
      dropReason: '物理链路断开，无法抵达 IPv6 公网服务器。',
    });
    return finish();
  }

  const transitIds = v6Path.slice(1, -1);
  for (let i = 0; i < transitIds.length; i++) {
    const hopId = transitIds[i];
    const dev = allDevices[hopId];
    if (!dev) continue;
    const nextDev = allDevices[transitIds[i + 1] ?? 'public-server'];
    if (dev.category === 'firewall') {
      const fwDenied = topology.deviceConfigs[hopId]?.firewallAction === 'DENY';
      const f = mkV6({ hasEthernet: true });
      if (fwDenied) {
        pushStage({
          id: `ipv6-fw-drop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L4',
          phaseLabel: `${dev.shortLabel} · L4 安全策略拦截 [ DROP ]`,
          title: `${dev.shortLabel}拦截 IPv6 连接 (${srcV6}:${intervention.srcPort} → :${intervention.dstPort}) [ FIREWALL DROP ]`,
          detail: `当前防火墙策略已设为「拦截 (DENY)」！设备在 L4 查验五元组与端口后直接丢弃该 IPv6 数据包，阻止流量继续通行。`,
          whereNow: `${dev.shortLabel} · L4 状态检测防火墙 (L1~L4)`,
          operator: `${dev.shortLabel} L4 SPI ACL 规则引擎`,
          nextDestination: '已拦截丢弃 [ FIREWALL DROP ]',
          encapsulationAction: 'ACL DENY · 防火墙丢包',
          shells: { l7: true, l4: true, l3: true, l2: true },
          frame: f,
          tone: 'rose',
          dropped: true,
          dropReason: `${dev.shortLabel} 策略为 DENY，已在 L4 拦截该 IPv6 流量。`,
        });
        return finish();
      }
      pushStage({
        id: `ipv6-fw-${hopId}-${i}`,
        deviceId: hopId,
        activeLayer: 'L4',
        phaseLabel: `${dev.shortLabel} · L4 IPv6 状态检测放行 (ALLOW)`,
        title: `${dev.shortLabel}核验 IPv6 五元组与 TCP :${intervention.dstPort} 状态表 → 放行 (Hop=${hopLimit})`,
        detail: `透明串接防火墙展开至 L4 检视源/目的 IPv6 与端口号，确认符合安全策略后原样放行，且不扣减 Hop Limit (${hopLimit})、不解密 L7！`,
        whereNow: `${dev.shortLabel} · L4 状态检测层 (支持 L1~L4)`,
        operator: `${dev.shortLabel} IPv6 Conntrack 状态检测引擎`,
        nextDestination: `放行送往「${nextDev?.shortLabel ?? '下一跳'}」`,
        encapsulationAction: `L4 SPI ALLOW · Hop=${hopLimit}`,
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: f,
        tone: 'amber',
      });
    } else if (dev.maxLayer === 'L2') {
      pushStage({
        id: `ipv6-hop-${hopId}-${i}`,
        deviceId: hopId,
        activeLayer: 'L2',
        phaseLabel: `${dev.shortLabel} · 纯二层转发 (0x86DD 透传)`,
        title: `${dev.shortLabel}仅按 MAC 转发 · Hop Limit 保持 ${hopLimit}`,
        detail: `纯二层设备不解析 IPv6 首部，直接透传 0x86DD 帧，128 位 IPv6 地址与 Hop Limit (${hopLimit}) 丝毫未变。`,
        whereNow: `${dev.shortLabel} · L2 数据链路层`,
        operator: `${dev.shortLabel} L2 转发引擎`,
        nextDestination: `送往「${nextDev?.shortLabel ?? '下一跳'}」`,
        encapsulationAction: `L2 透传 0x86DD · Hop=${hopLimit}`,
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: mkV6({ hasEthernet: true }),
        tone: 'teal',
      });
    } else {
      const prevHop = hopLimit;
      hopLimit = Math.max(0, hopLimit - 1);
      const f = mkV6({ hasEthernet: true });
      if (hopLimit === 0) {
        pushStage({
          id: `ipv6-drop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: `${dev.shortLabel} · IPv6 Hop Limit 归零丢包`,
          title: `${dev.shortLabel}将 Hop Limit 减至 0 · 回发 ICMPv6 Time Exceeded`,
          detail: 'IPv6 跳数限制耗尽，路由器立即丢包并回发 ICMPv6 Type 3 (Time Exceeded)。',
          whereNow: `${dev.shortLabel} · L3 IPv6 路由引擎`,
          operator: `${dev.shortLabel} L3 芯片`,
          nextDestination: '已丢弃 [ DROP ]',
          encapsulationAction: 'Hop Limit 1→0 · 丢包',
          shells: { l7: true, l4: true, l3: true, l2: true },
          frame: f,
          tone: 'rose',
          dropped: true,
          dropReason: `${dev.shortLabel} 将 IPv6 Hop Limit 减至 0。`,
        });
        return finish();
      }
      const isHomeRouter = hopId === 'home-router';
      pushStage({
        id: `ipv6-hop-${hopId}-${i}`,
        deviceId: hopId,
        activeLayer: 'L3',
        phaseLabel: isHomeRouter
          ? '家庭主路由 · 纯 IPv6 路由 (零 NAT！无需改源 IP)'
          : `${dev.shortLabel} · IPv6 128位路由转发`,
        title: isHomeRouter
          ? `家庭主路由零 NAT 放行！源 IPv6 保持 ${srcV6} · Hop ${prevHop}→${hopLimit}`
          : `${dev.shortLabel}查 128 位 IPv6 路由表 · Hop Limit ${prevHop}→${hopLimit} (免重算校验和)`,
        detail: isHomeRouter
          ? `核心差异对比 IPv4：因为电脑已拥有全球唯一公网 IPv6 (${srcV6})，主路由器完全不做 SNAT/PAT 地址转换！仅替换 L2 MAC、将 Hop Limit 减 1 (${prevHop}→${hopLimit})，且因 IPv6 无 L3 校验和，无需重算 RFC 1071！`
          : `${dev.shortLabel}执行 128 位前缀匹配转发，仅将 Hop Limit 从 ${prevHop} 减为 ${hopLimit}（不改源/目的 IPv6，也无需计算 L3 首部校验和，极大提升骨干网线速性能）。`,
        whereNow: `${dev.shortLabel} · L3 IPv6 网络层`,
        operator: isHomeRouter
          ? 'OpenWrt IPv6 纯路由 + 防火墙状态检测 (零 NAT)'
          : `${dev.shortLabel} IPv6 骨干路由器`,
        nextDestination: `重贴下一跳 MAC 发往「${nextDev?.shortLabel ?? '公网服务器'}」`,
        encapsulationAction: isHomeRouter
          ? `零 NAT 保留源 IPv6 · Hop ${prevHop}→${hopLimit}`
          : `IPv6 LPM · Hop ${prevHop}→${hopLimit} (无 L3 校验)`,
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: f,
        tone: isHomeRouter ? 'emerald' : 'sky',
      });
    }
  }

  pushStage({
    id: 'ipv6-dest-arrive',
    deviceId: 'public-server',
    activeLayer: 'L7',
    phaseLabel: 'Google IPv6 服务器 · 端到端直达拆封完成',
    title: `服务器直见你家里电脑的真实公网 IPv6 (${srcV6})！`,
    detail: `全程零 NAT 改写！目标服务器看到的源地址正是东京书房电脑本机的 128 位公网 IPv6 (${srcV6})，端口 ${intervention.srcPort} 也原样保留。如果家庭路由器防火墙放行指定端口，公网设备同样可以直接访问家里 NAS，无需任何内网穿透！`,
    whereNow: 'Gemini / Google IPv6 服务器 · L7 应用层',
    operator: 'Google GFE IPv6 服务集群 (端到端直连)',
    nextDestination: `沿原 IPv6 路由直接回包至 ${srcV6}:${intervention.srcPort}`,
    encapsulationAction: 'IPv6 端到端拆封 · 源地址零改写',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkV6({ hasEthernet: false }),
    tone: 'emerald',
  });

  return finish();
}
