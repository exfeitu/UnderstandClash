import { encodePacketFrame } from '../../packetEngine';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';

export function runFrp(ctx: FlowContext): Lifecycle3DPlan {
  const { intervention, pushStage, finish } = ctx;

  const nasIp = '192.168.50.10';
  const nasTunnelPort = 51800;
  const routerWanIp = '100.64.12.88';
  const routerWanPort = 41200;
  const ispPubIp = '126.158.42.19';
  const ispPubPort = 59210;
  const frpsIp = '45.77.120.88';
  const frpsPort = 7000;

  const mkFrp = (srcIp: string, dstIp: string, srcPort: number, dstPort: number, ttlVal: number, hasEth = true) =>
    encodePacketFrame(
      makeDraft(intervention, {
        ipVersion: 4,
        hasEthernet: hasEth,
        srcIp,
        dstIp,
        srcPort,
        dstPort,
        ttl: ttlVal,
        domain: 'frp.home-nas.dev',
        l7Type: 'PROXY_ENCRYPTED',
      })
    );

  // PHASE 1: Inside Home NAS (frpc) proactively initiates outbound TCP tunnel to Public VPS (frps)
  pushStage({
    id: 'frp-out-nas',
    deviceId: 'lan-nas',
    activeLayer: 'L7',
    phaseLabel: '阶段 1/2 内网主动建隧道 · 家庭 NAS 启动 frpc',
    title: `家里 NAS (${nasIp}:${nasTunnelPort}) 主动外连公网 frps (${frpsIp}:${frpsPort})`,
    detail: `内网穿透核心思想：因为家庭路由 + 运营商 CGNAT 会拦截一切外部主动入站连接，所以必须由家里 NAS 上的 frpc / Cloudflare cloudflared 主动发起一条「出站 TCP 长连接」去连公网中转 VPS (${frpsIp}:${frpsPort})！`,
    whereNow: '家庭 NAS (192.168.50.10) · L7 frpc 客户端',
    operator: 'frpc / Tunnel 客户端 (主动出站打通双层 NAT)',
    nextDestination: '经弱电箱交换机发往家庭主路由器（触发第一层 NAT 登记）',
    encapsulationAction: 'frpc 主动出站建隧道 [ :51800→:7000 ]',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkFrp(nasIp, frpsIp, nasTunnelPort, frpsPort, 64, false),
    tone: 'emerald',
  });

  pushStage({
    id: 'frp-out-switch',
    deviceId: 'lan-switch',
    activeLayer: 'L2',
    phaseLabel: '阶段 1/2 出站 · 弱电箱交换机二层转发',
    title: '交换机将 NAS 出站隧道帧送往家庭主路由 (TTL=64)',
    detail: '纯二层交换机按 MAC 表把 NAS 发出的 frpc 握手帧转发给家庭主路由器 LAN 口。',
    whereNow: '弱电箱交换机 · L2 数据链路层',
    operator: '千兆交换机 L2 CAM 表',
    nextDestination: '送往家庭主路由器（即将写入 NAT 状态表）',
    encapsulationAction: 'L2 转发 · 出站建连',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkFrp(nasIp, frpsIp, nasTunnelPort, frpsPort, 64),
    tone: 'teal',
  });

  pushStage({
    id: 'frp-out-router',
    deviceId: 'home-router',
    activeLayer: 'L3',
    phaseLabel: '阶段 1/2 出站 · 家庭路由登记 NAT 映射 #1',
    title: `家庭路由放行出站并记住隧道：[${nasIp}:${nasTunnelPort} ↔ ${routerWanIp}:${routerWanPort}]`,
    detail: `家庭主路由 NAT 放行所有内部主动发起的出站连接，并在 Conntrack 表中记下双向通道映射，之后只要有从 ${frpsIp}:7000 发回 ${routerWanIp}:${routerWanPort} 的包，防火墙就会合法放行！`,
    whereNow: '家庭主路由 · L3 NAT 状态表 #1',
    operator: 'OpenWrt Conntrack + SNAT/PAT',
    nextDestination: '经光猫送往 NTT 运营商 CGNAT 网关',
    encapsulationAction: `写映射 #1 → ${routerWanIp}:${routerWanPort} · TTL 64→63`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkFrp(routerWanIp, frpsIp, routerWanPort, frpsPort, 63),
    tone: 'amber',
  });

  pushStage({
    id: 'frp-out-isp',
    deviceId: 'isp-gateway',
    activeLayer: 'L3',
    phaseLabel: '阶段 1/2 出站 · 运营商 CGNAT 登记映射 #2',
    title: `NTT CGNAT 放行出站并记住隧道：[${routerWanIp}:${routerWanPort} ↔ ${ispPubIp}:${ispPubPort}]`,
    detail: `运营商 CGNAT 同样记下外网共享端口 ${ispPubIp}:${ispPubPort} 与你家路由的映射关系。至此，穿透两级 NAT 的双向合法通道已全部打通！`,
    whereNow: '东京 NTT 汇聚网关 (CGNAT) · L3 状态表 #2',
    operator: 'NTT 运营商 CGNAT 状态表',
    nextDestination: '经千叶海缆与洛杉矶 IXP 抵达公网中转 VPS (frps)',
    encapsulationAction: `写映射 #2 → ${ispPubIp}:${ispPubPort} · TTL 63→62`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkFrp(ispPubIp, frpsIp, ispPubPort, frpsPort, 62),
    tone: 'sky',
  });

  pushStage({
    id: 'frp-out-cable',
    deviceId: 'jp-ixp',
    activeLayer: 'L3',
    phaseLabel: '阶段 1/2 出站 · 跨太平洋海缆前往公网 VPS',
    title: `穿透隧道控制包经 FASTER 海缆飞往美国公网节点 (${frpsIp})`,
    detail: '数据包携带运营商公网 IP 126.158.42.19:59210 跨洋前往公网中转服务器 frps。',
    whereNow: '千叶海缆出口 · L3 骨干路由',
    operator: 'NTT Tier-1 海缆骨干网',
    nextDestination: '抵达美国公网中转服务器 (frps 45.77.120.88:7000)',
    encapsulationAction: '跨洋前往公网 frps · TTL 62→61',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkFrp(ispPubIp, frpsIp, ispPubPort, frpsPort, 61),
    tone: 'sky',
  });

  // PHASE 2: Public VPS (frps) receives external user's request and pushes it BACK through the established TCP tunnel!
  pushStage({
    id: 'frp-vps-bridge',
    deviceId: 'proxy-server',
    activeLayer: 'L7',
    phaseLabel: '阶段 2/2 反向穿透 · 公网 frps 接管外部请求并回推隧道',
    title: `外部用户访问公网 ${frpsIp}:8080 → frps 复用已建隧道回推至 ${ispPubIp}:${ispPubPort}！`,
    detail: `关键转折点！你在外面用手机访问公网中转站 ${frpsIp}:8080，frps 把该请求打包塞进刚才 NAS 主动建好的长连接里，以合法回包身份 (${frpsIp}:${frpsPort} → ${ispPubIp}:${ispPubPort}) 反向发回东京！（对比：若两级都是 Full-Cone NAT 也可通过 STUN 交换外网 IP:端口做 UDP P2P 打洞直连，无需中转带宽；若遇 Symmetric 对称 NAT 则必须像此处一样走 FRP/TURN/DERP 中转。）`,
    whereNow: '公网中转 VPS (45.77.120.88) · L7 frps 反向代理服务端',
    operator: 'frps 隧道多路复用引擎 (外网 :8080 → 隧道回推)',
    nextDestination: `沿回程海缆发往东京 NTT CGNAT (${ispPubIp}:${ispPubPort})`,
    encapsulationAction: 'frps 反向注入隧道 [ 45.77.120.88→126.158.42.19:59210 ]',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkFrp(frpsIp, ispPubIp, frpsPort, ispPubPort, 64),
    tone: 'violet',
  });

  pushStage({
    id: 'frp-in-ixp',
    deviceId: 'us-ixp',
    activeLayer: 'L3',
    phaseLabel: '阶段 2/2 回程穿透 · 美西 LA1 经海缆送回东京',
    title: `回程隧道包 (${frpsIp}:${frpsPort} → ${ispPubIp}:${ispPubPort}) 跨洋返回日本`,
    detail: '公网骨干路由器只需把包送回东京 NTT 运营商的公网 IP 126.158.42.19，根本不知道后面藏着两级 NAT。',
    whereNow: '洛杉矶交换中心 (LA1) · L3 骨干路由',
    operator: '美西 IXP 骨干路由器',
    nextDestination: '经跨太平洋海缆返回东京 NTT CGNAT 网关',
    encapsulationAction: '回程跨洋穿透 · TTL 64→63',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkFrp(frpsIp, ispPubIp, frpsPort, ispPubPort, 63),
    tone: 'violet',
  });

  pushStage({
    id: 'frp-in-isp-dnat',
    deviceId: 'isp-gateway',
    activeLayer: 'L3',
    phaseLabel: '阶段 2/2 反向穿透 · 命中 CGNAT 映射表 #2 执行 DNAT！',
    title: `NTT CGNAT 查表命中！目的 DNAT：${ispPubIp}:${ispPubPort} → ${routerWanIp}:${routerWanPort}`,
    detail: `因为刚才 NAS 主动出站建立了状态映射 #2，CGNAT 认为这是“合法回包”，直接放行并执行 DNAT（目的地址转换），将包送往你家路由 WAN 口 ${routerWanIp}:${routerWanPort}！`,
    whereNow: '东京 NTT 汇聚网关 · L3 CGNAT 反向 DNAT',
    operator: '运营商 CGNAT 反向状态表匹配 (DNAT #2)',
    nextDestination: `穿透第一道运营商墙，经光纤入户送往家庭主路由`,
    encapsulationAction: `CGNAT 反向 DNAT → ${routerWanIp}:${routerWanPort}`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkFrp(frpsIp, routerWanIp, frpsPort, routerWanPort, 62),
    tone: 'amber',
  });

  pushStage({
    id: 'frp-in-router-dnat',
    deviceId: 'home-router',
    activeLayer: 'L3',
    phaseLabel: '阶段 2/2 反向穿透 · 命中家庭 NAT 映射表 #1 执行 DNAT！',
    title: `家庭主路由查表命中！目的 DNAT：${routerWanIp}:${routerWanPort} → ${nasIp}:${nasTunnelPort}`,
    detail: `家庭路由器同样命中 Conntrack 状态表 #1，将目的地址改写回家庭内网 NAS (${nasIp}:${nasTunnelPort}) 并重算 IPv4 校验和，成功穿透第二道家庭防火墙！`,
    whereNow: '家庭主路由 (OpenWrt) · L3 反向 DNAT',
    operator: 'OpenWrt Conntrack 反向匹配 (DNAT #1)',
    nextDestination: '经弱电箱交换机交付给东京书房内的家庭 NAS',
    encapsulationAction: `家庭路由 DNAT → ${nasIp}:${nasTunnelPort}`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkFrp(frpsIp, nasIp, frpsPort, nasTunnelPort, 61),
    tone: 'amber',
  });

  pushStage({
    id: 'frp-in-nas-done',
    deviceId: 'lan-nas',
    activeLayer: 'L7',
    phaseLabel: '内网穿透成功 · NAS frpc 解封装交付本地服务',
    title: `穿透成功！家庭 NAS (${nasIp}) 收到外部请求并转交本机 Web/SMB 服务`,
    detail: `frpc 从长连接隧道解出外部用户的 HTTP/SMB 请求，转交本机 127.0.0.1:8080/445 处理，再把响应沿同一条隧道回传给公网用户！你无需公网 IPv4、无需改路由器端口转发，就完成了安全内网穿透。`,
    whereNow: '家庭 NAS (192.168.50.10) · L7 frpc → 本地服务',
    operator: 'frpc 解封装 + 本机 NAS 服务 (127.0.0.1:8080)',
    nextDestination: '响应沿同条反向隧道回传给公网访问者 · 双向贯通！',
    encapsulationAction: '内网穿透成功 · 交付 NAS 本地服务',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkFrp(frpsIp, nasIp, frpsPort, nasTunnelPort, 61, false),
    tone: 'emerald',
  });

  return finish();
}
