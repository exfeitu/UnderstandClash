import { encodePacketFrame } from '../../packetEngine';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';

export function runNgrok(ctx: FlowContext, isAllOnContext: boolean): Lifecycle3DPlan {
  const {
    intervention,
    topology,
    sourceDeviceId,
    sourceLabel,
    pcLanIp,
    tunEnabled,
    pushStage,
    clashBypassOverlays,
    finish,
  } = ctx;

  const ngrokPort = 58320;
  const homeWanIp = '100.64.12.88';
  const homeWanPort = 42310;
  const ispPubIp = '126.158.42.19';
  const ispPubPort = 60422;
  const ngrokEdgeIp = topology.deviceConfigs['proxy-server']?.ipAddress || '45.77.120.88';
  const hijackedByClash = tunEnabled && !clashBypassOverlays;

  const mkNg = (srcIp: string, dstIp: string, srcPort: number, dstPort: number, ttlVal: number, hasEth = true) =>
    encodePacketFrame(
      makeDraft(intervention, {
        ipVersion: 4,
        hasEthernet: hasEth,
        srcIp,
        dstIp,
        protocol: 'TCP',
        srcPort,
        dstPort,
        ttl: ttlVal,
        domain: 'demo-app.ngrok-free.app',
        l7Type: 'PROXY_ENCRYPTED',
      })
    );

  pushStage({
    id: 'ng-pc-daemon',
    deviceId: sourceDeviceId,
    activeLayer: 'L7',
    activeSoftware: 'ngrok',
    phaseLabel: `阶段 1/2 主动建连 · ${sourceLabel} 运行 ngrok http 3000`,
    title: `本机 ngrok 进程主动发起持久化 TLS 443 隧道连向美西 ngrok Edge (${ngrokEdgeIp}:443)`,
    detail: isAllOnContext
      ? `【全开叠加栈】与 Tailscale/Clash 不同，ngrok 不装虚拟网卡、不改 OS 路由表！它只是一个 L7 进程：主动出站连向 ngrok 云边缘 (${ngrokEdgeIp}:443)，把你电脑本地的 localhost:3000 映射成公网 HTTPS 域名 demo-app.ngrok-free.app。`
      : `你在本地开发跑了 localhost:3000，但电脑藏在家庭 NAT + 运营商 CGNAT 后面。执行 \`ngrok http 3000\` 后，ngrok 客户端主动向公网边缘节点发起一条出站 TLS 443 长连接！`,
    whereNow: `${sourceLabel} · L7 应用层 → ngrok 守护进程`,
    operator: 'ngrok Agent (主动出站建立 TLS 443 反向控制隧道)',
    nextDestination: hijackedByClash
      ? '⚠️ 警告：Clash TUN 0/1 正在拦截 ngrok 的出站控制隧道！'
      : '经本机默认物理网卡出站，在两级 NAT 中登记合法 Conntrack 隧道',
    encapsulationAction: 'ngrok 主动建连 [ :58320 → Edge:443 ]',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkNg(pcLanIp, ngrokEdgeIp, ngrokPort, 443, 64, false),
    tone: 'amber',
  });

  if (hijackedByClash) {
    pushStage({
      id: 'ng-clash-hijack',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: 'clash',
      phaseLabel: '⚠️ 叠加冲突！Clash TUN 劫持了 ngrok 控制隧道',
      title: `ngrok 连往云边缘的 TLS 443 被 Clash 0/1 截获 → 套进代理再转一圈！`,
      detail: `因为 ngrok 的控制连接走标准 TCP 443 公网流量，若未在 Clash 规则中加 \`DOMAIN-SUFFIX,ngrok.com,DIRECT\`，它会被 Clash TUN 吞掉再走代理节点出去（不仅延迟变高，而且一旦你切换 Clash 节点，ngrok 隧道就会瞬间断线重连！）。`,
      whereNow: `${sourceLabel} · L7 Clash 核心 (⚠️ 误劫持 ngrok 隧道)`,
      operator: 'Clash TUN 0/1 劫持 ngrok TLS 443 → 二次代理封装',
      nextDestination: '套着 Clash 外壳经物理网卡发往主路由与美西边缘',
      encapsulationAction: '⚠️ Clash 误劫持 ngrok · 切节点会断连',
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: mkNg(pcLanIp, ngrokEdgeIp, 59102, 443, 64, false),
      tone: 'rose',
    });
  }

  pushStage({
    id: 'ng-out-router',
    deviceId: 'home-router',
    activeLayer: 'L3',
    phaseLabel: '阶段 1/2 出站 · 家庭路由登记 NAT 映射 #1',
    title: `主路由 SNAT：[${pcLanIp}:${ngrokPort} ↔ ${homeWanIp}:${homeWanPort}] (TTL 64→63)`,
    detail: '家庭路由放行 ngrok 主动发起的出站 TLS 443 连接，并在 Conntrack 状态表记下回程映射。',
    whereNow: '东京家庭主路由 · L3 NAT 状态表 #1',
    operator: 'OpenWrt Conntrack + SNAT/PAT',
    nextDestination: '经光猫送往 NTT 运营商 CGNAT',
    encapsulationAction: `NAT #1 建隧道映射 · TTL 64→63`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkNg(homeWanIp, ngrokEdgeIp, homeWanPort, 443, 63, true),
    tone: 'amber',
  });

  pushStage({
    id: 'ng-out-isp',
    deviceId: 'isp-gateway',
    activeLayer: 'L3',
    phaseLabel: '阶段 1/2 出站 · NTT CGNAT 登记映射 #2',
    title: `NTT CGNAT 放行出站：[${homeWanIp}:${homeWanPort} ↔ ${ispPubIp}:${ispPubPort}] (TTL 63→62)`,
    detail: '运营商 CGNAT 记下外网共享端口映射，此时穿透双层 NAT 的双向 TLS 443 长连接正式建立完成！',
    whereNow: '东京 NTT 汇聚网关 (CGNAT) · L3 状态表 #2',
    operator: '运营商 CGNAT 状态映射表 #2',
    nextDestination: '经千叶海缆抵达美西 ngrok Cloud Edge',
    encapsulationAction: `CGNAT #2 建隧道映射 · TTL 63→62`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkNg(ispPubIp, ngrokEdgeIp, ispPubPort, 443, 62, true),
    tone: 'sky',
  });

  pushStage({
    id: 'ng-edge-reverse',
    deviceId: 'proxy-server',
    activeLayer: 'L7',
    phaseLabel: '阶段 2/2 反向回流 · ngrok Cloud Edge 终结外部 HTTPS',
    title: `公网用户访问 https://demo-app.ngrok-free.app → ngrok Edge 终止 TLS 并沿隧道反向注入！`,
    detail: `公网上的同事或 Webhook 访问你的 ngrok 域名，ngrok 云边缘自动完成 HTTPS 证书握手，通过 Host 头匹配到你东京电脑刚才建好的 TLS 隧道，将 HTTP 请求作为“合法回包”反向推送回 ${ispPubIp}:${ispPubPort}！`,
    whereNow: `美西 ngrok Cloud Edge (${ngrokEdgeIp}:443) · L7 边缘路由`,
    operator: 'ngrok 边缘 TLS 终结 + 多路复用反向推送',
    nextDestination: `跨太平洋回流至东京 NTT CGNAT (${ispPubIp}:${ispPubPort})`,
    encapsulationAction: 'ngrok Edge 终结 HTTPS → 反向推入隧道',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkNg(ngrokEdgeIp, ispPubIp, 443, ispPubPort, 64, true),
    tone: 'violet',
  });

  pushStage({
    id: 'ng-in-isp-dnat',
    deviceId: 'isp-gateway',
    activeLayer: 'L3',
    phaseLabel: '阶段 2/2 反向穿透 · CGNAT 命中映射表 #2 执行 DNAT',
    title: `NTT CGNAT 查表放行！目的 DNAT：${ispPubIp}:${ispPubPort} → ${homeWanIp}:${homeWanPort}`,
    detail: 'CGNAT 识别这是刚才出站长连接的合法回包，直接执行 DNAT 放行入户！',
    whereNow: '东京 NTT 汇聚网关 · L3 反向 DNAT #2',
    operator: '运营商 CGNAT 反向状态表',
    nextDestination: '经入户光纤送回家庭主路由',
    encapsulationAction: `CGNAT 反向 DNAT → ${homeWanIp}:${homeWanPort}`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkNg(ngrokEdgeIp, homeWanIp, 443, homeWanPort, 62, true),
    tone: 'amber',
  });

  pushStage({
    id: 'ng-in-router-dnat',
    deviceId: 'home-router',
    activeLayer: 'L3',
    phaseLabel: '阶段 2/2 反向穿透 · 家庭主路由命中映射表 #1 执行 DNAT',
    title: `家庭路由查表放行！目的 DNAT：${homeWanIp}:${homeWanPort} → ${pcLanIp}:${ngrokPort}`,
    detail: '家庭路由同样命中 Conntrack 状态表，把外部请求送回书房电脑上的 ngrok 进程。',
    whereNow: '东京家庭主路由 · L3 反向 DNAT #1',
    operator: 'OpenWrt Conntrack 反向 DNAT',
    nextDestination: `经 Wi-Fi/交换机交付给「${sourceLabel}」的 ngrok 进程`,
    encapsulationAction: `家庭路由 DNAT → ${pcLanIp}:${ngrokPort}`,
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: mkNg(ngrokEdgeIp, pcLanIp, 443, ngrokPort, 61, true),
    tone: 'amber',
  });

  pushStage({
    id: 'ng-pc-localhost',
    deviceId: sourceDeviceId,
    activeLayer: 'L7',
    activeSoftware: 'ngrok',
    phaseLabel: `穿透抵达 · ngrok 转发至本机 127.0.0.1:3000`,
    title: `回流成功！ngrok 解开隧道把 HTTP 请求转给本机 localhost:3000 开发服务器！`,
    detail: `本机 ngrok 进程拆出外部 HTTP 请求，通过环回口 (127.0.0.1:3000) 交给你的本地 Web/API 服务处理，再把响应沿同一条 TLS 隧道回传给公网访问者。无需公网 IP、无需配路由器、连 HTTPS 证书都自动搞定！`,
    whereNow: `${sourceLabel} · L7 ngrok → 127.0.0.1:3000`,
    operator: 'ngrok 本地反代 + Loopback (127.0.0.1:3000)',
    nextDestination: hijackedByClash
      ? '已抵达 localhost:3000，但控制隧道被 Clash 误劫持（建议上方开启「Clash 放行叠加层」）'
      : '公网 HTTPS ⇄ 本地 localhost:3000 双向贯通！',
    encapsulationAction: 'ngrok 交付本机 127.0.0.1:3000',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: mkNg('127.0.0.1', '127.0.0.1', ngrokPort, 3000, 64, false),
    tone: hijackedByClash ? 'amber' : 'emerald',
  });

  return finish();
}
