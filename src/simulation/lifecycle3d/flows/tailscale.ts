import { encodePacketFrame, type PacketDraft } from '../../packetEngine';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';

export function runTailscale(ctx: FlowContext, isAllOnContext: boolean): Lifecycle3DPlan {
  const {
    intervention,
    topology,
    sourceDeviceId,
    sourceLabel,
    pcLanIp,
    tunEnabled,
    pushStage,
    tailscaleDerpFallback,
    clashBypassOverlays,
    finish,
  } = ctx;

  const tsLocalIp = '100.64.88.10';
  const tsPeerIp = '100.64.88.20';
  const homeWanIp = '100.64.12.88';
  const ispPubIp = '126.158.42.19';
  const peerPubIp = '142.250.190.46';
  const derpOrProxyIp = topology.deviceConfigs['proxy-server']?.ipAddress || '45.77.120.88';
  const hijackedByClash = tunEnabled && !clashBypassOverlays;

  const mkTs = (
    srcIp: string,
    dstIp: string,
    protocol: 'TCP' | 'UDP',
    srcPort: number,
    dstPort: number,
    ttlVal: number,
    hasEth: boolean,
    l7Type: PacketDraft['l7Type'] = 'PROXY_ENCRYPTED'
  ) =>
    encodePacketFrame(
      makeDraft(intervention, {
        ipVersion: 4,
        hasEthernet: hasEth,
        srcIp,
        dstIp,
        protocol,
        srcPort,
        dstPort,
        ttl: ttlVal,
        domain: 'us-gpu-box.tail-net.ts.net',
        l7Type,
        socketBoundToPhysNic: clashBypassOverlays,
      })
    );

  pushStage({
    id: 'ts-pc-l7',
    deviceId: sourceDeviceId,
    activeLayer: 'L7',
    activeSoftware: intervention.sourceApp,
    phaseLabel: `${sourceLabel} · L7 访问 Tailscale 组网设备`,
    title: `应用访问 MagicDNS「us-gpu-box.tail-net.ts.net」→ 解析为内网组网 IP ${tsPeerIp}`,
    detail: isAllOnContext
      ? `【全开叠加栈】本机同时开启双网卡、Clash TUN (0/1)、Tailscale (100.64/10) 和 ngrok！应用通过 MagicDNS 拿到对端 Tailscale 虚拟地址 ${tsPeerIp}，即将交给 OS 路由表做最长前缀匹配 (LPM)。`
      : `Tailscale MagicDNS 为远端美西主机返回固定的虚拟组网地址 ${tsPeerIp}（属于 RFC 6598 100.64.0.0/10 网段），应用层只需像访问局域网机器一样直连它！`,
    whereNow: `${sourceLabel} · L7 应用层 → ${intervention.sourceApp === 'antigravity' ? 'Antigravity' : 'Chrome'}`,
    operator: 'Tailscale MagicDNS (100.100.100.100) + 应用进程',
    nextDestination: `交给本机 L3 OS 路由表仲裁（比对 /24、/10、/1、/0 前缀长度）`,
    encapsulationAction: `生成组网内层载荷 [ → ${tsPeerIp}:22/443 ]`,
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkTs(tsLocalIp, tsPeerIp, 'TCP', 54120, 443, 64, false, 'TLS_CLIENT_HELLO'),
    tone: 'emerald',
  });

  pushStage({
    id: 'ts-pc-l3-lpm',
    deviceId: sourceDeviceId,
    activeLayer: 'L3',
    activeSoftware: 'tailscale-nic',
    phaseLabel: `${sourceLabel} · L3 最长前缀仲裁 (/10 胜过 Clash /1) → tailscale0`,
    title: `OS 路由表 LPM：100.64.0.0/10 (tailscale0) 精准战胜 Clash 0.0.0.0/1！`,
    detail: `关键原理：即使同时开着 Clash TUN（注入了 0.0.0.0/1 与 128.0.0.0/1），但 ${tsPeerIp} 命中 Tailscale 写入的 100.64.0.0/10 路由，由于 /10 > /1 > /0，操作系统把内层裸包交给虚拟网卡 tailscale0，由 WireGuard 用 ChaCha20-Poly1305 端到端加密，并套上外层 ${tailscaleDerpFallback ? 'TLS/TCP 443 (DERP)' : 'UDP 41641 (STUN P2P)'}！`,
    whereNow: `${sourceLabel} · L3 网络层 → Tailscale 虚拟网卡 (tailscale0)`,
    operator: 'OS 路由表 LPM (/10 > /1) + WireGuard 加密封包',
    nextDestination: hijackedByClash
      ? '⚠️ 警告：Clash 未配置放行规则，外层 WireGuard 包即将被 Clash TUN 误劫持！'
      : tailscaleDerpFallback
        ? `外层套上 HTTPS/443 准备经 DERP 中继节点 (${derpOrProxyIp}) 转发`
        : `外层套上 UDP 41641 经 Wi-Fi 物理网卡直连对端公网打洞端口`,
    encapsulationAction: 'tailscale0 (/10 胜出) · WireGuard 外层加密',
    shells: { l7: true, l4: true, l3: true, l2: false },
    frame: mkTs(
      tsLocalIp,
      tsPeerIp,
      tailscaleDerpFallback ? 'TCP' : 'UDP',
      41641,
      tailscaleDerpFallback ? 443 : 41641,
      64,
      false
    ),
    tone: 'teal',
  });

  if (hijackedByClash) {
    pushStage({
      id: 'ts-clash-conflict',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: 'clash',
      phaseLabel: `⚠️ 叠加冲突！Clash TUN 误劫持 Tailscale 外层隧道`,
      title: `真实踩坑现场：Clash 0.0.0.0/1 吞掉了 Tailscale 外层包 → 双重加密 + P2P 打洞失效！`,
      detail: `为什么同时开 Clash 和 Tailscale 会变慢甚至连不上？虽然内层 100.64/10 进了 tailscale0，但 Tailscale 打包出的外层 UDP 41641 / 控制面流量目标是公网 IP，若未在 Clash 配置 route-exclude / IP-CIDR,100.64.0.0/10,DIRECT / fake-ip-filter: '*.ts.net'，外层包会落入 Clash TUN 0/1，被 Clash 二次加密塞进美国代理节点，导致 STUN 探测出的外网端口全乱、P2P 彻底失效、延迟翻倍！`,
      whereNow: `${sourceLabel} · L7 Clash 核心 (⚠️ 误劫持外层 WireGuard 隧道)`,
      operator: 'Clash TUN 0/1 抢占外层流 → 二次 AEAD 嵌套封装',
      nextDestination: `被迫绕道美国代理节点 (${derpOrProxyIp}:443) 转发（延迟飙升且丢掉 P2P）`,
      encapsulationAction: '⚠️ Clash 误劫持 · 双重隧道嵌套 (建议开启放行)',
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: mkTs(pcLanIp, derpOrProxyIp, 'TCP', 55910, 443, 64, false),
      tone: 'amber',
    });
  }

  const outerDstIp = hijackedByClash || tailscaleDerpFallback ? derpOrProxyIp : peerPubIp;
  const outerProto: 'TCP' | 'UDP' = hijackedByClash || tailscaleDerpFallback ? 'TCP' : 'UDP';
  const outerDstPort = hijackedByClash || tailscaleDerpFallback ? 443 : 41641;
  const outerSrcPort = hijackedByClash ? 55910 : 41641;

  pushStage({
    id: 'ts-pc-l2',
    deviceId: sourceDeviceId,
    activeLayer: 'L2',
    phaseLabel: `${sourceLabel} · L2 物理网卡发出外层加密包`,
    title: hijackedByClash
      ? `双重加密外层包经 Wi-Fi 发往代理节点 ${outerDstIp}:443`
      : tailscaleDerpFallback
        ? `对称 NAT 无法 P2P 打洞 → 降级发往 Tailscale DERP 中继 ${outerDstIp}:443`
        : `STUN 协调双方互发 UDP 41641 → 经 Wi-Fi 直连对端公网 ${outerDstIp}:41641`,
    detail: hijackedByClash
      ? 'Clash 防环路 Socket 把二次加密后的包经物理网卡发往主路由器，原本可直连的 WireGuard UDP 被迫走 TCP 代理绕路。'
      : '外层封装好真实源 IP 与以太网帧头，准备穿过家庭 NAT 与运营商 CGNAT。',
    whereNow: `${sourceLabel} · L2 Wi-Fi 6E 物理网卡`,
    operator: hijackedByClash ? 'Clash 防环路出站驱动' : 'Tailscale WireGuard 外层 Socket + 物理网卡',
    nextDestination: '经家庭主路由器（触发 NAT #1）与 NTT CGNAT（触发 NAT #2）出网',
    encapsulationAction: `封装外层 [ ${outerProto} :${outerSrcPort}→:${outerDstPort} ]`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkTs(pcLanIp, outerDstIp, outerProto, outerSrcPort, outerDstPort, 64, true),
    tone: hijackedByClash ? 'amber' : 'teal',
  });

  pushStage({
    id: 'ts-home-router',
    deviceId: 'home-router',
    activeLayer: 'L3',
    phaseLabel: '家庭主路由 · NAT #1 映射外层端口',
    title: `主路由 SNAT：${pcLanIp}:${outerSrcPort} → ${homeWanIp}:${outerSrcPort} (TTL 64→63)`,
    detail:
      !hijackedByClash && !tailscaleDerpFallback
        ? 'STUN P2P 打洞关键：主路由看到本机主动发出 UDP 41641，在 Conntrack 表中“打出一个洞”，允许对端回发到此端口的 WireGuard 密文直接穿透进屋！'
        : '家庭主路由执行常规 SNAT 与 TTL-1，并记录 Conntrack 出站状态。',
    whereNow: '东京家庭主路由 (OpenWrt) · L3 NAT/Conntrack',
    operator: !hijackedByClash && !tailscaleDerpFallback ? 'UDP Hole Punching 状态打洞 + SNAT' : 'OpenWrt L3 SNAT',
    nextDestination: '经光猫送往东京 NTT 运营商 CGNAT 网关',
    encapsulationAction: !hijackedByClash && !tailscaleDerpFallback ? 'NAT #1 打出 UDP 洞 · TTL 64→63' : 'NAT #1 SNAT · TTL 64→63',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkTs(homeWanIp, outerDstIp, outerProto, outerSrcPort, outerDstPort, 63, true),
    tone: 'amber',
  });

  pushStage({
    id: 'ts-isp-cgnat',
    deviceId: 'isp-gateway',
    activeLayer: 'L3',
    phaseLabel: '东京 NTT CGNAT · NAT #2 出口',
    title: tailscaleDerpFallback
      ? `检测到运营商 Symmetric 对称型 NAT（每次换随机端口）→ P2P 失败，已自动降级 DERP！`
      : `NTT CGNAT 转换至共享公网 ${ispPubIp}:${outerSrcPort} · 放行跨洋出站 (TTL 63→62)`,
    detail: tailscaleDerpFallback
      ? '对称型 NAT 会按不同目标 IP 分配完全不同的源端口，STUN 测出的端口对远端 Peer 无效！Tailscale 控制面立刻无缝切换到 HTTPS/443 DERP 中继，保证 100% 连通且全程仍是 WireGuard 端到端加密。'
      : '由于双方 NAT 端口映射可预测，Tailscale 协调服务器（Control Plane）已交换双方外网端口，两头同时发包完成 P2P 打洞！',
    whereNow: '东京 NTT 汇聚网关 (CGNAT) · L3',
    operator: tailscaleDerpFallback ? 'Symmetric NAT 阻断 P2P → 改走 DERP TCP/443' : 'CGNAT 出站打洞成功',
    nextDestination: '经千叶海缆与洛杉矶 IXP 跨越太平洋',
    encapsulationAction: tailscaleDerpFallback ? '对称 NAT · 降级 DERP 443' : `CGNAT → ${ispPubIp} · TTL 63→62`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkTs(ispPubIp, outerDstIp, outerProto, outerSrcPort, outerDstPort, 62, true),
    tone: tailscaleDerpFallback ? 'rose' : 'sky',
  });

  pushStage({
    id: 'ts-jp-cable',
    deviceId: 'jp-ixp',
    activeLayer: 'L3',
    phaseLabel: '千叶海缆登陆站 · 跨太平洋传输',
    title: `外层加密包经 FASTER 海缆跨洋飞往美西 (TTL 62→61)`,
    detail: '跨洋骨干只看到外层公网 IP 与密文载荷，完全看不到内层的 100.64.88.10 → 100.64.88.20 组网通信。',
    whereNow: '千叶海缆出口 · L3 骨干路由',
    operator: 'NTT Tier-1 跨太平洋海缆',
    nextDestination: '抵达洛杉矶交换中心 (LA1)',
    encapsulationAction: '跨洋海缆传输 · TTL 62→61',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkTs(ispPubIp, outerDstIp, outerProto, outerSrcPort, outerDstPort, 61, true),
    tone: 'sky',
  });

  if (hijackedByClash || tailscaleDerpFallback) {
    pushStage({
      id: 'ts-proxy-or-derp',
      deviceId: 'proxy-server',
      activeLayer: 'L7',
      phaseLabel: hijackedByClash
        ? '⚠️ 美西 Clash 代理节点 · 解开外层 Clash 嵌套再转交 WireGuard'
        : '美西 Tailscale DERP 中继节点 (:443) · 零知识盲转密文',
      title: hijackedByClash
        ? `Clash 代理拆掉多余的外层隧道，再把内层 WireGuard 密文转发给 ${peerPubIp}（白白绕路一圈！）`
        : `DERP 中继只读节点公钥索引，不掌握私钥无法解密，直接盲转 WireGuard 密文至 ${peerPubIp}！`,
      detail: hijackedByClash
        ? '这就是“Clash 误劫持 Tailscale”的真实代价：数据包被加密两次、穿过代理 VPS 后延迟暴涨。只需在 Clash 中把 `100.64.0.0/10`、`*.ts.net` 和 Tailscale UDP 端口加入直连放行，即可瞬间恢复 P2P 直连！'
        : 'Tailscale DERP（Designated Encrypted Relay for Packets）跑在标准 HTTPS 443 端口上，穿透企业防火墙率 100%，且因为内层仍是 WireGuard 端到端密文，连 DERP 服务器自己都看不见你的任何明文数据！',
      whereNow: hijackedByClash ? '美西代理 VPS (45.77.120.88) · Clash 误绕路' : '美西 DERP 中继节点 (45.77.120.88:443)',
      operator: hijackedByClash ? 'Clash 代理拆外层嵌套 → 二次转发' : 'Tailscale DERP HTTPS 中继引擎 (端到端零解密)',
      nextDestination: `送往远端 Tailscale Peer (${tsPeerIp} / ${peerPubIp})`,
      encapsulationAction: hijackedByClash ? '⚠️ Clash 绕路二次转发 (高延迟)' : 'DERP 中继盲转 WireGuard 密文',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkTs(derpOrProxyIp, peerPubIp, outerProto, 443, outerDstPort, 64, true),
      tone: hijackedByClash ? 'amber' : 'violet',
    });
  } else {
    pushStage({
      id: 'ts-us-ixp-direct',
      deviceId: 'us-ixp',
      activeLayer: 'L3',
      phaseLabel: '洛杉矶交换中心 · P2P 直连无需中转！',
      title: `STUN P2P 打洞直连生效！彻底绕开代理/DERP 中转站，直奔目标主机 (TTL 61→60)`,
      detail: '对比 FRP 或 DERP 中转：STUN 打洞成功后，双方直接走最短公网路径互通 WireGuard UDP 41641，不花一分钱中转服务器带宽且延迟最低！',
      whereNow: '洛杉矶核心交换中心 (LA1) · L3 直连路径',
      operator: '美西 IXP 骨干路由 (零中转 P2P 直达)',
      nextDestination: `直达远端美西 Tailscale 节点 (${peerPubIp}:41641)`,
      encapsulationAction: 'P2P 直连绕开中转 · TTL 61→60',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame: mkTs(ispPubIp, peerPubIp, 'UDP', 41641, 41641, 60, true),
      tone: 'emerald',
    });
  }

  pushStage({
    id: 'ts-peer-deliver',
    deviceId: 'public-server',
    activeLayer: 'L7',
    phaseLabel: '远端 Tailscale 节点 · WireGuard 解密还原内层包',
    title: `对端剥离外层并解密 WireGuard → 还原出「${tsLocalIp} → ${tsPeerIp}」交付本机服务！`,
    detail: `远端主机的 tailscale0 网卡用私钥解开 WireGuard 密文，还原出干净的内层 IP 包（源 ${tsLocalIp} → 目 ${tsPeerIp}）交给 SSH/Web/AI 服务——无论中间经历了 P2P 直连还是 DERP 中继，应用层看到的永远是零延迟感的虚拟局域网！`,
    whereNow: `美西远端 Tailscale 主机 (${tsPeerIp}) · L7 服务`,
    operator: '远端 WireGuard 内核解密 + 业务服务',
    nextDestination: hijackedByClash
      ? '已抵达，但因 Clash 误劫持导致延迟翻倍（建议上方切回「Clash 放行叠加层」）'
      : '端到端 WireGuard 加密组网送达！',
    encapsulationAction: `WireGuard 解密交付 [ ${tsLocalIp} → ${tsPeerIp} ]`,
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkTs(tsLocalIp, tsPeerIp, 'TCP', 54120, 443, 64, false, 'TLS_CLIENT_HELLO'),
    tone: hijackedByClash ? 'amber' : 'emerald',
  });

  return finish();
}
