import { encodePacketFrame, isValidIpv4, type PacketDraft } from '../../packetEngine';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';
import { resolveWiredRoute } from '../delivery/wiredTraversal';

export function runDoubleNat(ctx: FlowContext): Lifecycle3DPlan {
  const {
    intervention,
    topology,
    allDevices,
    sourceDeviceId,
    sourceLabel,
    pushStage,
    finish,
  } = ctx;

  const lanIp = isValidIpv4(intervention.srcIp) ? intervention.srcIp : '192.168.1.105';
  const lanPort = intervention.srcPort;
  const cgnatWanIp = '100.64.12.88'; // RFC 6598 Shared Carrier-Grade NAT Private Space
  const cgnatWanPort = 38412;
  const ispPublicIp = '126.158.42.19'; // Shared ISP Public IPv4
  const ispPublicPort = 61042;
  const dstIp = isValidIpv4(intervention.dstIp) ? intervention.dstIp : '142.250.190.46';
  let ttl = intervention.ttl;
  let curSrcIp = lanIp;
  let curSrcPort = lanPort;

  const mkNat = (overrides: Partial<PacketDraft>) =>
    encodePacketFrame(
      makeDraft(intervention, {
        ipVersion: 4,
        srcIp: curSrcIp,
        dstIp,
        srcPort: curSrcPort,
        ttl,
        l7Type: 'TLS_CLIENT_HELLO',
        ...overrides,
      })
    );

  pushStage({
    id: 'cgnat-pc-l7',
    deviceId: sourceDeviceId,
    activeLayer: 'L7',
    activeSoftware: intervention.sourceApp,
    phaseLabel: `${sourceLabel} · L7 发起公网 HTTPS 请求`,
    title: `内网电脑 (${lanIp}:${lanPort}) 发起访问 ${intervention.domain}`,
    detail: `家庭内网设备只有 RFC 1918 私有地址 ${lanIp}，公网路由器根本不认私有地址，必须依赖沿途 NAT/PAT 改写源 IP 与源端口。`,
    whereNow: `${sourceLabel} · L7 应用层 → Chrome`,
    operator: 'Chrome 浏览器 (HTTPS/TLS)',
    nextDestination: `递交本机 L4 TCP (源端口 :${lanPort} → :${intervention.dstPort})`,
    encapsulationAction: `内网发包 [ ${lanIp}:${lanPort} ]`,
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkNat({ hasEthernet: false }),
    tone: 'emerald',
  });

  pushStage({
    id: 'cgnat-pc-l3',
    deviceId: sourceDeviceId,
    activeLayer: 'L3',
    activeSoftware: 'os-kernel',
    phaseLabel: `${sourceLabel} · L4+L3 封装私有源地址 ${lanIp}:${lanPort}`,
    title: `封装 IPv4 + TCP (${lanIp}:${lanPort} → ${dstIp}:${intervention.dstPort})`,
    detail: `此时数据包在 OS 协议栈完成 L4 TCP 与 L3 IPv4 封装，携带私有内网源地址 ${lanIp}:${lanPort}（尚未加装物理网卡 MAC 头）；若不经 NAT 直接送上互联网，目标服务器无法回包。`,
    whereNow: `${sourceLabel} · L3 网络层 → 查默认路由交物理网卡`,
    operator: 'OS 内核 TCP/IPv4 协议栈',
    nextDestination: `递交本机 L2 物理网卡封装 14B 以太网帧头`,
    encapsulationAction: `私有五元组 ${lanIp}:${lanPort}`,
    shells: { l7: true, l4: true, l3: true, l2: false },
    frame: mkNat({ hasEthernet: false }),
    tone: 'sky',
  });

  pushStage({
    id: 'cgnat-pc-l2',
    deviceId: sourceDeviceId,
    activeLayer: 'L2',
    phaseLabel: `${sourceLabel} · L2 物理网卡封装以太网帧头`,
    title: `物理网卡补齐 14B Ethernet / 802.11 帧头 (Dst MAC = 家庭主路由)`,
    detail: `通过 ARP 解析默认网关 192.168.1.1 的硬件 MAC 地址，在 IPv4 数据报前追加 14 字节 L2 帧头后发送至无线/有线局域网。`,
    whereNow: `${sourceLabel} · L2 物理网卡`,
    operator: 'Wi-Fi / 以太网卡驱动 + ARP 协议',
    nextDestination: '经 Wi-Fi 6 AP 与弱电箱交换机送往家庭主路由器',
    encapsulationAction: '封装 [ L2 Eth | L3 | L4 | L7 ]',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkNat({ hasEthernet: true }),
    tone: 'teal',
  });

  const natPath = resolveWiredRoute(
    topology.cables,
    sourceDeviceId,
    'public-server',
    allDevices,
    new Set(['proxy-server', 'dns-server', 'lan-nas']),
    true
  );

  if (!natPath) {
    pushStage({
      id: 'cgnat-drop',
      deviceId: sourceDeviceId,
      activeLayer: 'L1',
      phaseLabel: `${sourceLabel} · 物理链路中断`,
      title: '物理网线/光纤断开 · 无法到达 NAT 网关 [ DROP ]',
      detail: '当前接线拓扑无法连通公网服务器，请检查接线。',
      whereNow: `${sourceLabel} · L1 物理接口`,
      operator: '网卡链路检测芯片',
      nextDestination: '已丢弃 [ DROP ]',
      encapsulationAction: 'NO CARRIER · DROP',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkNat({ hasEthernet: true }),
      tone: 'rose',
      dropped: true,
      dropReason: '物理链路已断开。',
    });
    return finish();
  }

  const transitIds = natPath.slice(1, -1);
  for (let i = 0; i < transitIds.length; i++) {
    const hopId = transitIds[i];
    const dev = allDevices[hopId];
    if (!dev) continue;
    const nextDev = allDevices[transitIds[i + 1] ?? 'public-server'];

    if (dev.category === 'firewall') {
      const fwDenied = topology.deviceConfigs[hopId]?.firewallAction === 'DENY';
      const f = mkNat({ hasEthernet: true });
      if (fwDenied) {
        pushStage({
          id: `cgnat-fw-drop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L4',
          phaseLabel: `${dev.shortLabel} · L4 策略拦截 [ DROP ]`,
          title: `${dev.shortLabel}拦截连接 ${curSrcIp}:${curSrcPort} → :${intervention.dstPort} [ FIREWALL DROP ]`,
          detail: `该防火墙安全策略已设为「拦截 (DENY)」，在 L4 状态检测层直接阻断并丢弃数据包！`,
          whereNow: `${dev.shortLabel} · L4 状态检测层 (支持 L1~L4)`,
          operator: `${dev.shortLabel} L4 ACL 安全策略引擎`,
          nextDestination: '已拦截丢弃 [ FIREWALL DROP ]',
          encapsulationAction: 'ACL DENY · 防火墙丢包',
          shells: { l7: true, l4: true, l3: true, l2: true },
          frame: f,
          tone: 'rose',
          dropped: true,
          dropReason: `${dev.shortLabel} 安全策略为 DENY，已在 L4 阻断。`,
        });
        return finish();
      }
      pushStage({
        id: `cgnat-fw-${hopId}-${i}`,
        deviceId: hopId,
        activeLayer: 'L4',
        phaseLabel: `${dev.shortLabel} · L4 状态检测放行 (ALLOW)`,
        title: `${dev.shortLabel}登记五元组 ${curSrcIp}:${curSrcPort} → ${dstIp}:${intervention.dstPort} · 放行 (TTL=${ttl})`,
        detail: `透明串接防火墙检查 L3 IP 与 L4 端口及 TCP 握手状态后放行，不改 NAT 地址、不扣减 TTL (${ttl})。`,
        whereNow: `${dev.shortLabel} · L4 状态检测层 (支持 L1~L4)`,
        operator: `${dev.shortLabel} SPI 状态表引擎`,
        nextDestination: `送往「${nextDev?.shortLabel ?? '下一跳'}」`,
        encapsulationAction: `L4 SPI ALLOW · TTL=${ttl}`,
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: f,
        tone: 'amber',
      });
    } else if (dev.maxLayer === 'L2') {
      pushStage({
        id: `cgnat-hop-${hopId}-${i}`,
        deviceId: hopId,
        activeLayer: 'L2',
        phaseLabel: `${dev.shortLabel} · 纯二层桥接`,
        title: `${dev.shortLabel}纯二层转发 · 源地址保持 ${curSrcIp}:${curSrcPort}`,
        detail: `纯二层设备不做 NAT，也不减 TTL (${ttl})。`,
        whereNow: `${dev.shortLabel} · L2 数据链路层`,
        operator: `${dev.shortLabel} L2 转发引擎`,
        nextDestination: `送往「${nextDev?.shortLabel ?? '下一跳'}」`,
        encapsulationAction: `L2 透传 · TTL=${ttl}`,
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: mkNat({ hasEthernet: true }),
        tone: 'teal',
      });
    } else if (hopId === 'home-router') {
      const prevTtl = ttl;
      ttl = Math.max(0, ttl - 1);
      const beforeTuple = `${curSrcIp}:${curSrcPort}`;
      curSrcIp = cgnatWanIp;
      curSrcPort = cgnatWanPort;
      const f = mkNat({ hasEthernet: true });
      pushStage({
        id: `cgnat-hop-home-router-${i}`,
        deviceId: 'home-router',
        activeLayer: 'L3',
        phaseLabel: '家庭主路由 · 第一层 NAT / PAT (SNAT + 端口映射表 #1)',
        title: `第一层家庭 PAT：${beforeTuple} → ${cgnatWanIp}:${cgnatWanPort} (100.64 运营商内网!)`,
        detail: `关键真相：家用宽带大多没有独立公网 IPv4，路由器 WAN 口分到的是 RFC 6598 运营商级私有地址 ${cgnatWanIp}！主路由在 Conntrack 状态表登记 [${beforeTuple} ↔ ${cgnatWanIp}:${cgnatWanPort}]，改写源 IP 与 TCP 源端口、TTL ${prevTtl}→${ttl} 并重算 RFC 1071 校验和 (${f.ipv4ChecksumHex})！`,
        whereNow: '家庭主路由 (OpenWrt) · L3 NAT/PAT 引擎',
        operator: 'Conntrack 状态表 + PAT 端口地址转换 (NAT #1)',
        nextDestination: `发往「${nextDev?.shortLabel ?? 'NTT 光猫'}」准备进入运营商第二层 CGNAT`,
        encapsulationAction: `一层 PAT → ${cgnatWanIp}:${cgnatWanPort} · TTL ${prevTtl}→${ttl}`,
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: f,
        tone: 'amber',
      });
    } else if (hopId === 'isp-gateway') {
      const prevTtl = ttl;
      ttl = Math.max(0, ttl - 1);
      const beforeTuple = `${curSrcIp}:${curSrcPort}`;
      curSrcIp = ispPublicIp;
      curSrcPort = ispPublicPort;
      const f = mkNat({ hasEthernet: true });
      pushStage({
        id: `cgnat-hop-isp-cgnat-${i}`,
        deviceId: 'isp-gateway',
        activeLayer: 'L3',
        phaseLabel: 'NTT 汇聚网关 · 第二层运营商 CGNAT (NAT444)',
        title: `第二层 CGNAT：${beforeTuple} → 共享公网 ${ispPublicIp}:${ispPublicPort}！`,
        detail: `由于全球 IPv4 早已耗尽，运营商 BNG 把几百户 100.64.x.x 家庭用户复用到同一个共享公网 IP ${ispPublicIp} 上（按端口块分配，映射为 :${ispPublicPort}），写下第二张 CGNAT 状态表并重算校验和 (${f.ipv4ChecksumHex})。这也是为什么公网用户无法直接访问你家 NAS（未经出站登记的入站包在 CGNAT 就会被直接丢弃，且若为 Symmetric 对称 NAT 连 P2P 打洞都会失败）！`,
        whereNow: '东京 NTT 汇聚网关 (BNG) · L3 CGNAT 模块',
        operator: '运营商级 CGNAT (NAT444 · 端口块复用)',
        nextDestination: `带着真正公网五元组 ${ispPublicIp}:${ispPublicPort} 送往「${nextDev?.shortLabel ?? '千叶海缆'}」`,
        encapsulationAction: `二层 CGNAT → ${ispPublicIp}:${ispPublicPort} · TTL ${prevTtl}→${ttl}`,
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: f,
        tone: 'rose',
      });
    } else {
      const prevTtl = ttl;
      ttl = Math.max(0, ttl - 1);
      const f = mkNat({ hasEthernet: true });
      pushStage({
        id: `cgnat-hop-${hopId}-${i}`,
        deviceId: hopId,
        activeLayer: 'L3',
        phaseLabel: `${dev.shortLabel} · 公网骨干转发`,
        title: `${dev.shortLabel}转发公网包 (${curSrcIp}:${curSrcPort} → ${dstIp}) · TTL ${prevTtl}→${ttl}`,
        detail: `此时数据包已携带运营商共享公网 IP ${curSrcIp}:${curSrcPort}，骨干路由器按公网 BGP 路由表高速转发。`,
        whereNow: `${dev.shortLabel} · L3 网络层`,
        operator: `${dev.shortLabel} BGP 路由器`,
        nextDestination: `送往「${nextDev?.shortLabel ?? '目标服务器'}」`,
        encapsulationAction: `公网路由 · TTL ${prevTtl}→${ttl}`,
        shells: { l7: true, l4: true, l3: true, l2: true },
        frame: f,
        tone: 'sky',
      });
    }
  }

  pushStage({
    id: 'cgnat-dest',
    deviceId: 'public-server',
    activeLayer: 'L7',
    phaseLabel: '公网服务器 · 仅见运营商共享公网 IP:端口',
    title: `服务器看到的来源是 ${ispPublicIp}:${ispPublicPort}（完全看不到 192.168.1.105）`,
    detail: `回程数据包只需发回 ${ispPublicIp}:${ispPublicPort}：运营商 CGNAT 查映射表 #2 还原为 ${cgnatWanIp}:${cgnatWanPort}，家庭主路由再查映射表 #1 还原为 ${lanIp}:${lanPort}。若外部想主动访问你家内网，就必须使用「内网穿透 (FRP/Cloudflare Tunnel/STUN 打洞)」或「IPv6 直连」！`,
    whereNow: '公网目标服务器 · L7 应用层',
    operator: '目标服务器 TLS/HTTP 引擎',
    nextDestination: `回包沿两级 NAT 反向映射还原至家庭电脑 ${lanIp}:${lanPort}`,
    encapsulationAction: `双层 NAT 抵达 · 源=${ispPublicIp}:${ispPublicPort}`,
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkNat({ hasEthernet: false }),
    tone: 'emerald',
  });

  return finish();
}
