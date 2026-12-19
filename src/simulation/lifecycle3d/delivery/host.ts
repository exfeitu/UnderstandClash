import { encodePacketFrame, type PacketDraft } from '../../packetEngine';
import { makeDraft, type FlowContext } from '../flowContext';
import { hasDirectCable } from './wiredTraversal';

export function startHostPacket(ctx: FlowContext) {
  const {
    scenarioId,
    intervention,
    sandbox,
    scenario,
    intervened,
    sourceDeviceId,
    sourceLabel,
    pcLanIp,
    tunEnabled,
    fakeIpEnabled,
    validDst,
    isLanNasDst,
    isDnsDst,
    isFakeIpDst,
    l7Kind,
    pushStage,
  } = ctx;

  // --- STAGE 1: PC L7 BIRTH (CHROME BROWSER or ANTIGRAVITY) ---
  const isAntigravity = intervention.sourceApp === 'antigravity';
  const appDisplayName = isAntigravity ? 'Antigravity AI 软件' : 'Chrome 浏览器';

  const tunInterceptForFlow =
    tunEnabled &&
    !intervention.socketBoundToPhysNic &&
    !isDnsDst &&
    !isLanNasDst &&
    (scenario.mode === 'clash' || Boolean(sandbox?.clashRules));

  // When TUN is OFF, Chrome browser honors OS System Proxy (127.0.0.1:7890) via HTTP CONNECT,
  // whereas non-browser desktop/CLI apps (Antigravity) ignore System Proxy unless TUN is enabled!
  const systemProxyActiveForFlow =
    !tunEnabled &&
    !isAntigravity &&
    !intervention.socketBoundToPhysNic &&
    !isDnsDst &&
    !isLanNasDst &&
    (scenario.mode === 'clash' || Boolean(sandbox?.clashRules));

  const clashActiveForFlow = tunInterceptForFlow || systemProxyActiveForFlow;

  const useFakeIpInTun =
    tunInterceptForFlow &&
    fakeIpEnabled &&
    (isFakeIpDst || (!intervened && scenarioId === 'jp_us_gemini_tun'));

  const initialSrcIp = systemProxyActiveForFlow
    ? '127.0.0.1'
    : useFakeIpInTun
      ? '198.18.0.1'
      : pcLanIp;
  const initialDstIp = systemProxyActiveForFlow
    ? '127.0.0.1'
    : useFakeIpInTun
      ? '198.18.0.11'
      : intervention.dstIp;
  const initialDstPort = systemProxyActiveForFlow ? 7890 : intervention.dstPort;
  const initialL7Type: PacketDraft['l7Type'] =
    systemProxyActiveForFlow && !intervention.tcpFlags.rst ? 'HTTP_CONNECT' : l7Kind;

  const birthFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      srcIp: initialSrcIp,
      dstIp: initialDstIp,
      dstPort: initialDstPort,
      l7Type: initialL7Type,
      kernelNote: systemProxyActiveForFlow
        ? `系统代理模式（未开 TUN）：${appDisplayName} 主动读取系统代理 127.0.0.1:7890，直接发送 HTTP CONNECT ${intervention.domain}:443，无需本地 DNS 解析也无需 Fake-IP。`
        : `${appDisplayName} 在应用层生成原始业务数据载荷（如访问 ${intervention.domain} 的 TLS ClientHello），尚未加装下层协议壳。`,
    })
  );
  pushStage({
    id: 'pc-l7-birth',
    deviceId: sourceDeviceId,
    activeLayer: 'L7',
    activeSoftware: intervention.sourceApp,
    connectionLeg: clashActiveForFlow ? 1 : undefined,
    hostRelaySide: clashActiveForFlow ? 'inbound_down' : undefined,
    phaseLabel: systemProxyActiveForFlow
      ? `${sourceLabel} · L7 Chrome 走系统代理 (:7890 · 未开 TUN)`
      : `${sourceLabel} · L7 ${isAntigravity ? 'Antigravity' : 'Chrome'} 发起请求`,
    title: isDnsDst
      ? `${appDisplayName} 发起 DNS 域名解析查询 (${intervention.domain})`
      : systemProxyActiveForFlow
        ? `${appDisplayName} 读取系统代理 127.0.0.1:7890，发送 CONNECT ${intervention.domain}:443`
        : `用户在「${sourceLabel}」的 ${appDisplayName} 中发起请求 (${intervention.domain || intervention.dstIp})`,
    detail: systemProxyActiveForFlow
      ? `当前未开启 Clash TUN 模式！${appDisplayName} 遵循操作系统代理设置 (ProxyServer=127.0.0.1:7890)，直接将原始域名「${intervention.domain}:443」封装进 HTTP CONNECT 报文发往本机 7890 端口，不改动系统路由表，也不需要 Fake-IP。`
      : useFakeIpInTun
        ? `「${sourceLabel}」中的「${appDisplayName}」请求「${intervention.domain}」，Clash DNS 0ms 签发 Fake-IP ${initialDstIp}（后续将由 Clash TUN 虚拟网卡在 L3 接管）。`
        : `「${appDisplayName}」进程构造 L7 应用载荷（目标 ${intervention.domain || intervention.dstIp}），调用系统 Socket API 准备向下层递交封包。`,
    whereNow: `${sourceLabel} · L7 应用层 → ${isAntigravity ? 'Antigravity 软件进程' : 'Chrome 浏览器进程'}`,
    operator: isDnsDst
      ? `${appDisplayName} + 系统 DNS 解析器`
      : systemProxyActiveForFlow
        ? `${appDisplayName} (HTTP CONNECT ${intervention.domain}:443 → 127.0.0.1:7890)`
        : `${appDisplayName} (写入 TLS 1.3 SNI=${intervention.domain})`,
    nextDestination: systemProxyActiveForFlow
      ? `向下递交本机 L4 TCP 传输层（连接 ①：:${intervention.srcPort} → :7890）`
      : `向下递交本机 L4 ${intervention.protocol} 传输层（封装端口 :${intervention.srcPort} → :${initialDstPort}）`,
    encapsulationAction: systemProxyActiveForFlow
      ? 'Chrome 生成 [ L7 HTTP CONNECT ]'
      : `${isAntigravity ? 'Antigravity' : 'Chrome'} 生成 [ L7 ]`,
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: birthFrame,
    tone: 'emerald',
  });

  // --- STAGE 2: PC L4 TRANSPORT ---
  const l4Frame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      srcIp: initialSrcIp,
      dstIp: initialDstIp,
      dstPort: initialDstPort,
      l7Type: initialL7Type,
      kernelNote: systemProxyActiveForFlow
        ? `传输层写入本地代理端口四元组 :${intervention.srcPort} → :7890（Clash 混合入站端口）。`
        : `传输层写入端口四元组 :${intervention.srcPort} → :${initialDstPort}。`,
    })
  );
  pushStage({
    id: 'pc-l4-encap',
    deviceId: sourceDeviceId,
    activeLayer: 'L4',
    connectionLeg: clashActiveForFlow ? 1 : undefined,
    hostRelaySide: clashActiveForFlow ? 'inbound_down' : undefined,
    phaseLabel: systemProxyActiveForFlow
      ? `${sourceLabel} · L4 TCP 封装 (连接 ① → :7890)`
      : `${sourceLabel} · L4 传输层封装`,
    title: systemProxyActiveForFlow
      ? `套上 TCP 头部 (:${intervention.srcPort} → :7890 本机 Clash 代理端口)`
      : `套上 ${intervention.protocol} 头部 (:${intervention.srcPort} → :${initialDstPort})`,
    detail:
      intervention.protocol === 'TCP' && intervention.tcpFlags.rst
        ? '你已手动置位 TCP RST (0x04) 标志位！该控制帧将立即强行复位连接。'
        : systemProxyActiveForFlow
          ? '操作系统内核在 HTTP CONNECT 载荷外包裹 20B TCP 首部，目的端口指向本机 Clash 监听的混合端口 :7890（而非目标服务器的 :443）。'
          : `操作系统内核在 L7 载荷外包裹 ${intervention.protocol === 'TCP' ? '20B TCP' : '8B UDP'} 外壳，写入端口号、序号与标志位。`,
    whereNow: `${sourceLabel} · L4 传输层 (${intervention.protocol} 协议栈)`,
    operator: `操作系统内核 ${intervention.protocol} Socket 协议栈`,
    nextDestination: systemProxyActiveForFlow
      ? '向下递交本机 L3 网络层（目的 IP=127.0.0.1，经本机回环 lo0 折返送达 Clash）'
      : `向下递交本机 L3 网络层（封装 IPv4 ${initialSrcIp} → ${initialDstIp} 并查路由表）`,
    encapsulationAction: systemProxyActiveForFlow
      ? '封装 [ L4 TCP :7890 | L7 ]'
      : `封装 [ L4 ${intervention.protocol} | L7 ]`,
    shells: { l7: true, l4: true, l3: false, l2: false },
    frame: l4Frame,
    tone: intervention.protocol === 'TCP' && intervention.tcpFlags.rst ? 'amber' : 'violet',
  });

  // --- STAGE 3: PC L3 NETWORK & HARD DROP CHECKS ---
  const l3Frame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: false,
      srcIp: initialSrcIp,
      dstIp: initialDstIp,
      dstPort: initialDstPort,
      l7Type: initialL7Type,
      kernelNote: systemProxyActiveForFlow
        ? `封装 20B IPv4 头部 (127.0.0.1 → 127.0.0.1)，命中回环路由 127.0.0.0/8 (lo0)，直接在本机内存递交给 Clash :7890。`
        : `封装 20B IPv4 头部：TTL=${intervention.ttl}，RFC 1071 校验和 ${birthFrame.ipv4ChecksumHex}。`,
    })
  );

  if (!validDst || !l3Frame.ipv4ChecksumValid || intervention.ttl <= 0) {
    const dropReason = !validDst
      ? `目的 IP「${intervention.dstIp}」格式非法，协议栈拒绝封包。`
      : !l3Frame.ipv4ChecksumValid
        ? `IPv4 RFC 1071 校验和损坏 (${l3Frame.ipv4ChecksumHex})，内核/网卡直接静默丢包！`
        : 'IPv4 TTL = 0，本机路由引擎拒绝转发并触发 ICMP Time Exceeded (Type 11)！';

    pushStage({
      id: 'pc-l3-drop',
      deviceId: sourceDeviceId,
      activeLayer: 'L3',
      phaseLabel: `${sourceLabel} · L3 网络层丢包`,
      title: !l3Frame.ipv4ChecksumValid
        ? 'RFC 1071 校验和失败 · 静默丢弃'
        : intervention.ttl <= 0
          ? 'TTL = 0 · 超时丢包'
          : 'IPv4 地址非法 · 封包中止',
      detail: dropReason,
      whereNow: `${sourceLabel} · L3 网络层 (IPv4 校验与路由引擎)`,
      operator: '操作系统内核 IPv4 校验与路由模块',
      nextDestination: '已原地丢弃 [ DROP ] — 不会进入任何物理链路',
      encapsulationAction: 'L3 校验失败 · 数据包中止 [ DROP ]',
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: l3Frame,
      tone: 'rose',
      dropped: true,
      dropReason,
    });
    return null;
  }

  pushStage({
    id: 'pc-l3-route',
    deviceId: sourceDeviceId,
    activeLayer: 'L3',
    activeSoftware: tunInterceptForFlow ? 'clash-tun' : 'os-kernel',
    connectionLeg: clashActiveForFlow ? 1 : undefined,
    hostRelaySide: clashActiveForFlow ? 'inbound_down' : undefined,
    phaseLabel: tunInterceptForFlow
      ? `${sourceLabel} · L3 Clash TUN 虚拟网卡劫持`
      : systemProxyActiveForFlow
        ? `${sourceLabel} · L3 本机回环接口 (lo0 · 折返向上)`
        : `${sourceLabel} · L3 网络层封装与查表`,
    title: systemProxyActiveForFlow
      ? '封装 IPv4 (127.0.0.1 → 127.0.0.1) · 命中本机回环 lo0 折返向上'
      : `封装 IPv4 (${initialSrcIp} → ${initialDstIp}) 并执行 LPM 路由匹配`,
    detail: tunInterceptForFlow
      ? `命中 Clash 注入的 0.0.0.0/1 劫持路由，操作系统把 ${appDisplayName} 发出的纯三层裸包 (0x45，无 L2 帧头) 拐入「Clash TUN 虚拟网卡」，不走物理网卡而是折返向上交给 Clash 协议栈拆封！`
      : systemProxyActiveForFlow
        ? '未开启 TUN 模式！内核查表发现目的 IP 是 127.0.0.1（电脑自己），因此绝不往下送物理网卡、也不加 L2 MAC 头，而是直接在回环接口 lo0 内存里掉头向上，准备逐层拆封交给监听 :7890 的 Clash 进程！'
        : `套上 20B IPv4 头部（TTL=${intervention.ttl}，校验和 ${l3Frame.ipv4ChecksumHex}），按 32 位最长前缀匹配确定出站物理网卡。`,
    whereNow: tunInterceptForFlow
      ? `${sourceLabel} · L3 网络层 → Clash TUN 虚拟网卡 (utun)`
      : systemProxyActiveForFlow
        ? `${sourceLabel} · L3 网络层 → 本机回环接口 (lo0 · 127.0.0.1)`
        : `${sourceLabel} · L3 网络层 → OS IPv4 路由表`,
    operator: tunInterceptForFlow
      ? 'OS 内核路由表 (0.0.0.0/1) + Clash TUN 虚拟网卡驱动'
      : systemProxyActiveForFlow
        ? 'OS 内核回环路由 (127.0.0.0/8 → lo0 掉头向上 · 无 TUN)'
        : 'OS 内核 IPv4 LPM 最长前缀匹配引擎',
    nextDestination: clashActiveForFlow
      ? systemProxyActiveForFlow
        ? '不走 L2 网卡！在 lo0 原地掉头向上 → L4 剥离 127.0.0.1 IP 头并按目的端口 :7890 找到 Clash'
        : '不走 L2 网卡！由 Clash TUN 虚拟网卡折返向上 → L4 剥离 Fake-IP 头重组 TCP 流'
      : isLanNasDst
        ? '向下递交本机 L2 有线物理网卡（封装 NAS 局域网 MAC）'
        : '向下递交本机 L2 物理网卡（经家庭局域网发往主路由器）',
    encapsulationAction: tunInterceptForFlow
      ? 'Clash TUN 截获裸包 · 折返向上 [ L3 | L4 | L7 ]'
      : systemProxyActiveForFlow
        ? 'lo0 命中本机 · 折返向上 [ L3 | L4 | L7 ]'
        : '封装 [ L3 IPv4 | L4 | L7 ]',
    shells: { l7: true, l4: true, l3: true, l2: false },
    frame: l3Frame,
    tone: 'sky',
  });

  return {
    appDisplayName,
    tunInterceptForFlow,
    systemProxyActiveForFlow,
    clashActiveForFlow,
    initialDstIp,
    birthFrame,
    l4Frame,
  };
}

type HostPacket = NonNullable<ReturnType<typeof startHostPacket>>;

export function sendHostPacket(ctx: FlowContext, host: HostPacket) {
  const {
    intervention,
    topology,
    sourceDeviceId,
    sourceLabel,
    pcLanIp,
    site,
    isDnsDst,
    isFakeIpDst,
    ruleMatch,
    l7Kind,
    pushStage,
  } = ctx;
  const {
    appDisplayName,
    tunInterceptForFlow,
    systemProxyActiveForFlow,
    clashActiveForFlow,
    initialDstIp,
    birthFrame,
    l4Frame,
  } = host;

  // --- BRANCH 2: CLASH INTERCEPTION & DUAL-CONNECTION RELAY INSIDE PC ---
  const isRejectPolicy = clashActiveForFlow && ruleMatch.action === 'REJECT';
  const isProxyPolicy = clashActiveForFlow && ruleMatch.action === 'PROXY';
  const isDirectPolicy = !isProxyPolicy && !isRejectPolicy;

  let outboundDstIp = intervention.dstIp;
  let outboundL7: PacketDraft['l7Type'] = l7Kind;
  const outboundSrcPort = clashActiveForFlow
    ? intervention.srcPort < 65000
      ? intervention.srcPort + 7
      : intervention.srcPort - 7
    : intervention.srcPort;

  if (clashActiveForFlow) {
    // STEP A (Connection 1 UP · L4): Kernel / TUN strips L3 IP header (127.0.0.1 or Fake-IP) and matches port :7890 / netstack
    pushStage({
      id: 'pc-clash-inbound-l4',
      deviceId: sourceDeviceId,
      activeLayer: 'L4',
      activeSoftware: tunInterceptForFlow ? 'clash-tun' : 'os-kernel',
      connectionLeg: 1,
      hostRelaySide: 'inbound_up',
      phaseLabel: systemProxyActiveForFlow
        ? `${sourceLabel} · L4 回环收包拆 L3 (查端口 :7890)`
        : `${sourceLabel} · L4 TUN 协议栈剥离 Fake-IP 头`,
      title: systemProxyActiveForFlow
        ? `剥离 L3 回环 IP 头 (127.0.0.1) · 按目的端口 :7890 找到 Clash 进程`
        : `TUN 驱动剥离 Fake-IP 头 (${initialDstIp}) · 重组 L4 TCP 会话`,
      detail: systemProxyActiveForFlow
        ? `因为上一跳目的 IP 是本机 127.0.0.1，操作系统在 lo0 上直接调头向上收包：先剥掉 20B IPv4 首部，露出 L4 TCP 头看到目的端口是 :7890，查 Socket 表命中正在监听 :7890 的 Clash 进程！`
        : `Clash TUN 虚拟网卡将裸 IP 包交给内置 gVisor/netstack 协议栈向上拆包：先剥掉 20B Fake-IPv4 首部（${initialDstIp}），识别 L4 TCP 连接准备把应用数据交给 Clash 核心！`,
      whereNow: systemProxyActiveForFlow
        ? `${sourceLabel} · L4 传输层 (lo0 入站收包 → 匹配 :7890)`
        : `${sourceLabel} · L4 传输层 (Clash TUN netstack 拆包)`,
      operator: systemProxyActiveForFlow
        ? 'OS 内核回环收包 + TCP 端口分发 (:7890 → Clash)'
        : 'Clash TUN 内置 TCP/IP 协议栈 (剥离 L3 Fake-IP)',
      nextDestination: systemProxyActiveForFlow
        ? '继续向上剥离 20B TCP 头 → 把纯 L7 明文载荷交付给 L7 Clash 进程（连接 ① 终点）'
        : '继续向上剥离 20B TCP 头 → 把纯 L7 业务载荷交付给 L7 Clash 核心（连接 ① 终点）',
      encapsulationAction: '向上拆封 L3 IP 头 · 露出 [ L4 | L7 ]',
      shells: { l7: true, l4: true, l3: false, l2: false },
      frame: l4Frame,
      tone: 'sky',
    });

    // STEP B (Connection 1 END · L7): Kernel strips L4 TCP header and delivers pure L7 payload to Clash process
    pushStage({
      id: 'pc-clash-inbound-l7',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: 'clash',
      connectionLeg: 1,
      hostRelaySide: 'inbound_up',
      phaseLabel: systemProxyActiveForFlow
        ? `${sourceLabel} · L7 Clash :7890 收到明文 (连接 ① 结束)`
        : `${sourceLabel} · L7 Clash 收到载荷并反查域名 (连接 ① 结束)`,
      title: systemProxyActiveForFlow
        ? `剥离 L4 TCP 头 · Clash :7890 收到纯 L7 明文「CONNECT ${intervention.domain}:443」`
        : `剥离 L4 TCP 头 · Clash 反查 Fake-IP 识别目标「${intervention.domain}」`,
      detail: systemProxyActiveForFlow
        ? `内核剥掉 20B TCP 首部 (:7890) 后，将最里层 67B 纯明文「CONNECT ${intervention.domain}:443」递交给 Clash 软件！至此「连接 ①（Chrome ↔ 本机 Clash）」的请求数据包已彻底交付结束。`
        : `协议栈剥掉 20B TCP 首部，将纯 L7 载荷递交给 Clash 核心，并反查 Fake-IP 映射表得知真实域名是「${intervention.domain}」。至此「连接 ①（${appDisplayName} ↔ Clash TUN）」已交付完毕。`,
      whereNow: systemProxyActiveForFlow
        ? `${sourceLabel} · L7 应用层 → Clash :7890 入站收信`
        : `${sourceLabel} · L7 应用层 → Clash 核心入站收信`,
      operator: systemProxyActiveForFlow
        ? 'OS 内核交付 Socket + Clash :7890 读明文域名'
        : 'Clash 核心读载荷 + Fake-IP 反查真实域名',
      nextDestination: isRejectPolicy
        ? `命中拦截规则 ${ruleMatch.matchedRule} → 立即在 L7 拒绝连接 [ REJECT ]`
        : isDirectPolicy
          ? `命中规则 ${ruleMatch.matchedRule} (DIRECT) → Clash 在 L7 新建直连出站 Socket（开启连接 ②）`
          : `命中规则 ${ruleMatch.matchedRule} (PROXY) → Clash 在 L7 加密打包并新建出站 Socket（开启连接 ②）`,
      encapsulationAction: '剥离 L4 · 连接 ① 交付纯 [ L7 ] 给 Clash',
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: birthFrame,
      tone: 'emerald',
    });

    if (isRejectPolicy) {
      const rejectFrame = encodePacketFrame(
        makeDraft(intervention, {
          hasEthernet: false,
          srcIp: pcLanIp,
          dstIp: intervention.dstIp,
          l7Type: l7Kind,
        })
      );
      pushStage({
        id: 'pc-clash-tun-core',
        deviceId: sourceDeviceId,
        activeLayer: 'L7',
        activeSoftware: 'clash',
        connectionLeg: 2,
        hostRelaySide: 'outbound_down',
        phaseLabel: `${sourceLabel} · L7 Clash 规则拦截 [ REJECT ]`,
        title: `Clash 命中拦截规则 (${ruleMatch.matchedRule}) · 主动拒绝访问「${intervention.domain}」`,
        detail: `你在电脑 Clash 规则中将「${intervention.domain}」设为了 REJECT！Clash 核心直接丢弃连接，不再创建出站连接，数据包不会离开你的电脑。`,
        whereNow: `${sourceLabel} · L7 应用层 → Clash 核心规则引擎`,
        operator: `Clash 规则分流引擎 (${ruleMatch.matchedRule})`,
        nextDestination: '已被 Clash 规则原地拦截 [ REJECT · DROP ]',
        encapsulationAction: 'Clash 规则 REJECT · 主动拦截 [ DROP ]',
        shells: { l7: true, l4: false, l3: false, l2: false },
        frame: rejectFrame,
        tone: 'rose',
        dropped: true,
        dropReason: `Clash 规则 ${ruleMatch.matchedRule} 拦截了此连接。`,
      });
      return null;
    }

    outboundDstIp = isDirectPolicy
      ? site?.tokyoEdgeIp ?? site?.originIp ?? (intervention.domain.toLowerCase().includes('bilibili') ? '119.3.70.188' : '110.242.68.66')
      : topology.deviceConfigs['proxy-server']?.ipAddress || '45.77.120.88';
    outboundL7 = isDirectPolicy ? 'TLS_CLIENT_HELLO' : 'PROXY_ENCRYPTED';

    const tunCoreFrame = encodePacketFrame(
      makeDraft(intervention, {
        hasEthernet: false,
        srcIp: pcLanIp,
        dstIp: outboundDstIp,
        srcPort: outboundSrcPort,
        dstPort: 443,
        l7Type: outboundL7,
        socketBoundToPhysNic: true,
      })
    );

    // STEP C (Connection 2 START · L7): Clash encrypts/transforms L7 payload ONLY & opens a brand-new outbound socket!
    pushStage({
      id: 'pc-clash-tun-core',
      deviceId: sourceDeviceId,
      activeLayer: 'L7',
      activeSoftware: 'clash',
      connectionLeg: 2,
      hostRelaySide: 'outbound_down',
      phaseLabel: isDirectPolicy
        ? `${sourceLabel} · L7 Clash 新建直连 Socket (连接 ② 起点)`
        : `${sourceLabel} · L7 Clash 加密打包 (连接 ② 起点)`,
      title: isDirectPolicy
        ? `连接 ② 启动：Clash 命中 ${ruleMatch.matchedRule} → 构造发往 ${outboundDstIp} 的直连 L7 载荷`
        : `连接 ② 启动：Clash 命中 ${ruleMatch.matchedRule} → 将明文加密为 47B AEAD 隧道密文`,
      detail: isDirectPolicy
        ? `Clash 结束连接 ① 后，作为新客户端发起「连接 ②」：保留 TLS 1.3 ClientHello 纯 L7 载荷，调用操作系统新建直连 ${outboundDstIp}:443 的出站 Socket（尚未套上新 TCP/IP 外壳）。`
        : `Clash 结束连接 ① 后，作为新客户端发起「连接 ②」：在 L7 把原明文请求加密为 47B AEAD 密文（前段附带伪装域名 proxy-edge.example 用来瞒过运营商），然后新建连往美国节点 ${outboundDstIp}:443 的全新 Socket——此刻仍在 L7，尚未封装新的 TCP/IP 头！`,
      whereNow: systemProxyActiveForFlow
        ? `${sourceLabel} · L7 应用层 → Clash 混合端口 (:7890 出站加密)`
        : `${sourceLabel} · L7 应用层 → Clash 核心软件 (mihomo 出站加密)`,
      operator: `Clash 代理核心 (${ruleMatch.matchedRule} · ${isDirectPolicy ? '新建直连 Socket' : 'AEAD 加密 + 新建代理 Socket'})`,
      nextDestination: `向下递交本机 L4 TCP 传输层（为连接 ② 封装全新端口 :${outboundSrcPort} → :443）`,
      encapsulationAction: isDirectPolicy
        ? `连接 ② 生成纯 [ L7 TLS ] · 准备直连 ${outboundDstIp}`
        : `连接 ② 生成纯 [ L7 AEAD 密文 ] · 准备发往 ${outboundDstIp}`,
      shells: { l7: true, l4: false, l3: false, l2: false },
      frame: tunCoreFrame,
      tone: isDirectPolicy ? 'emerald' : 'violet',
    });

    // STEP D (Connection 2 DOWN · L4): OS Kernel wraps brand-new L4 TCP header (:outboundSrcPort -> :443)
    pushStage({
      id: 'pc-clash-out-l4',
      deviceId: sourceDeviceId,
      activeLayer: 'L4',
      activeSoftware: 'os-kernel',
      connectionLeg: 2,
      hostRelaySide: 'outbound_down',
      phaseLabel: `${sourceLabel} · L4 为连接 ② 封装新 TCP 首部 (→ :443)`,
      title: `OS 内核为 Clash 新连接套上 20B TCP 首部 (:${outboundSrcPort} → :443)`,
      detail: `操作系统内核为 Clash 新建的「连接 ②」分配全新临时源端口 :${outboundSrcPort}，目的端口改为远程服务器的 :443（不再是本机的 :7890），在绿色 L7 载荷最前面追加 20B TCP 首部！`,
      whereNow: `${sourceLabel} · L4 传输层 (连接 ② 出站 TCP 栈)`,
      operator: `OS 内核 TCP 协议栈 (连接 ② :${outboundSrcPort} → :443)`,
      nextDestination: `向下递交本机 L3 网络层（为连接 ② 封装外网 IPv4 ${pcLanIp} → ${outboundDstIp}）`,
      encapsulationAction: `连接 ② 追加 20B [ L4 TCP :443 | L7 ]`,
      shells: { l7: true, l4: true, l3: false, l2: false },
      frame: tunCoreFrame,
      tone: 'violet',
    });

    // STEP E (Connection 2 DOWN · L3): OS Kernel wraps brand-new L3 IPv4 header (192.168.1.105 -> 45.77.120.88)
    pushStage({
      id: 'pc-clash-out-l3',
      deviceId: sourceDeviceId,
      activeLayer: 'L3',
      activeSoftware: 'os-kernel',
      connectionLeg: 2,
      hostRelaySide: 'outbound_down',
      phaseLabel: `${sourceLabel} · L3 为连接 ② 封装新 IP 首部 (→ ${outboundDstIp})`,
      title: `OS 内核为 Clash 新连接套上 20B IPv4 首部 (${pcLanIp} → ${outboundDstIp})`,
      detail: `操作系统内核为「连接 ②」在最前面追加 20B IPv4 首部：源 IP 填入本机真实内网 IP ${pcLanIp}，目的 IP 填入${isDirectPolicy ? '目标服务器' : '美国代理节点'} ${outboundDstIp}（不再是 127.0.0.1），并绑定物理网卡出站防环路！`,
      whereNow: `${sourceLabel} · L3 网络层 (连接 ② 出站路由表 → 物理网卡)`,
      operator: `OS 内核 IPv4 路由引擎 (绑定物理网卡 ${pcLanIp} → ${outboundDstIp})`,
      nextDestination: `向下递交本机 L2 物理网卡（补齐 14B MAC 帧头，真正离开电脑！）`,
      encapsulationAction: `连接 ② 追加 20B [ L3 IPv4 | L4 | L7 ]`,
      shells: { l7: true, l4: true, l3: true, l2: false },
      frame: tunCoreFrame,
      tone: 'sky',
    });
  } else if (!isDnsDst && isFakeIpDst) {
    // If user turned OFF Clash TUN on a Fake-IP scenario, resolve to real origin IP directly
    outboundDstIp = site?.tokyoEdgeIp ?? site?.originIp ?? '142.250.190.46';
  }

  // --- PC L2 PHYSICAL NIC OUTBOUND ---
  const viaWifiAp =
    sourceDeviceId === 'pc-host' && hasDirectCable(topology.cables, 'pc-host', 'wifi-ap');
  const pcWifiFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: true,
      srcMac: 'a4:83:e7:11:22:33',
      dstMac: 'c0:56:27:aa:bb:01',
      srcIp: pcLanIp,
      dstIp: outboundDstIp,
      srcPort: outboundSrcPort,
      dstPort: clashActiveForFlow ? 443 : intervention.dstPort,
      l7Type: outboundL7,
      socketBoundToPhysNic: clashActiveForFlow || intervention.socketBoundToPhysNic,
    })
  );
  pushStage({
    id: 'pc-l2-wifi',
    deviceId: sourceDeviceId,
    activeLayer: 'L2',
    connectionLeg: clashActiveForFlow ? 2 : undefined,
    hostRelaySide: clashActiveForFlow ? 'outbound_down' : undefined,
    phaseLabel: `${sourceLabel} · L2 ${viaWifiAp ? 'Wi-Fi 6E 无线' : '千兆有线'}网卡封装`,
    title: '物理网卡补齐 14B Ethernet / 802.11 帧头 (Dst MAC = 东京家庭主路由)',
    detail: `通过 ARP 获取默认网关 192.168.1.1 的 MAC 地址，为数据包套上完整的 L2 外壳从${viaWifiAp ? 'Wi-Fi 6E 天线' : '千兆 RJ45 网口'}发出！`,
    whereNow: `${sourceLabel} · L2 数据链路层 (${viaWifiAp ? 'Wi-Fi 6E 无线网卡' : 'PCIe 有线网卡'})`,
    operator: `${viaWifiAp ? 'Wi-Fi 6E' : '千兆有线'}网卡驱动 + ARP 下一跳解析`,
    nextDestination: viaWifiAp
      ? '经 5GHz Wi-Fi 6 射频发往「客厅 Wi-Fi 6 AP」'
      : '经超六类网线发往局域网交换机 / 路由器',
    encapsulationAction: pcWifiFrame.draft.hasEthernet
      ? '封装 [ L2 Eth | L3 | L4 | L7 ]'
      : '已手动剥离 L2 [ L3 | L4 | L7 ]',
    shells: { l7: true, l4: true, l3: true, l2: pcWifiFrame.draft.hasEthernet },
    frame: pcWifiFrame,
    tone: 'teal',
  });

  return {
    outboundDstIp,
    outboundL7,
    outboundSrcPort,
    isProxyPolicy,
    pcWifiFrame,
  };
}

export type OutboundPacket = NonNullable<ReturnType<typeof sendHostPacket>>;
