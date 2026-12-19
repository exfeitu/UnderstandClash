import type { Device3DSpec, LifecycleStage3D } from '../types';
import { getEncapsulatedByteSlice } from './byteProvenance';

export const layerLabels = {
  L7: '应用层', L4: '传输层', L3: '网络层', L2: '数据链路层', L1: '物理层',
};

interface Lesson {
  headline: string;
  question: string;
  answer: string;
}

// Prefer the stage's own account for special tunnels and injected failures.
// A port or address in the draft need not be on the wire at this step.
export function explainHop(
  stage: LifecycleStage3D,
  previous: LifecycleStage3D | undefined,
  device: Device3DSpec | undefined
): Lesson {
  const { id, frame: { draft: d }, title } = stage;
  const before = previous?.frame.draft;
  const proxy = d.l7Type === 'HTTP_CONNECT';
  const ipv6 = d.srcIp.includes(':') || d.dstIp.includes(':');
  const limit = ipv6 ? 'Hop Limit' : 'TTL';
  const lesson = (headline: string, question: string, answer: string) => ({ headline, question, answer });

  if (stage.dropped) {
    return lesson(title, '为什么到这里就停了？', stage.dropReason || stage.detail);
  }
  if (id === 'ipv6-pc-l7') return lesson('应用选择 IPv6 站点地址', '目标地址从哪里来？',
    '本次模拟使用 DNS 的 AAAA 记录得到 ' + d.dstIp + '。应用创建握手数据，地址暂由系统保存，等到网络层再写入首部。');
  if (id === 'ipv6-pc-l3') return lesson('内核构造 IPv6 首部并查找出口', '为什么首部占 40 字节？',
    'IPv6 基本首部长度固定。其中源地址和目的地址各占 16 字节，其余字段记录载荷长度、下一首部类型和跳数限制等信息。内核按目的地址查表选择出口。');
  if (id === 'cgnat-pc-l7') return lesson('应用在内网发起请求', '谁会给这次请求换地址？',
    '此时应用只构造发给 ' + d.domain + ' 的握手数据。后续家庭网关和运营商网关会分别维护自己的转换记录，应用无需知道出口分配了什么端口。');
  if (id === 'cgnat-pc-l3') return lesson('内核依次封装 TCP 和 IPv4 首部', '为什么一次多出两层？',
    '这一步合并展示传输层和网络层。内核先用端口区分连接，再用 IP 地址确定如何投递。此时仍使用本机内网地址，网关还没有开始地址转换。');
  if (id === 'ts-pc-l7') return lesson('应用用 MagicDNS 找到组网对端', '为什么不直接使用对端的公网地址？',
    'MagicDNS 把设备名解析为组网地址。应用连接这个稳定的虚拟地址，Tailscale 负责在后续步骤中选择公网传输路径。');
  if (id === 'ts-proxy-or-derp') return lesson('中继节点转交组网数据', '中继能看到内层内容吗？',
    '中继根据外层连接把数据转交给对端。内层仍是 WireGuard 封装的数据，只有组网对端负责解封。这里换的是外层传输路径。');
  if (id === 'ng-out-router') return lesson('家庭路由器登记隧道的出站映射', '外部请求之后怎样回来？',
    '本机已经主动连接公网入口，路由器记录内侧连接与出口 ' + d.srcIp + ':' + d.srcPort +
    ' 的对应关系。模拟从这一步开始展示完整帧，网卡封装和第一次地址转换合并在一起显示。');
  if (id === 'ng-pc-localhost' || id === 'frp-in-nas-done') {
    const local = id === 'ng-pc-localhost' ? 'ngrok 客户端' : 'NAS 上的 frpc';
    return lesson(local + '把隧道请求交给本地服务', '公网请求怎样到达内网应用？',
      local + '从已建立的连接读出隧道数据，去掉外层封装，再把请求送给本地配置的服务。应用的响应由客户端沿隧道带回公网入口。');
  }
  if (id === 'pc-l7-birth' && proxy) {
    const app = stage.activeSoftware === 'antigravity' ? 'Antigravity' : '浏览器';
    return lesson(app + '先向本机 Clash 请求建立隧道', '为什么还没连到目标网站？',
      `${app}要访问 ${d.domain}，但系统代理指定的第一站是本机 Clash（${d.dstIp}:${d.dstPort}）。${app}用 HTTP CONNECT 告诉它要去哪里。此时目标域名写在请求内容里，IP 和端口还没有封装进包头。`);
  }
  if (id === 'pc-l7-birth' && d.l7Type === 'DNS_QUERY') {
    return lesson(`先查询 ${d.domain} 的 IP 地址`, '为什么先找 DNS 服务器？',
      '应用知道域名，路由器却要根据 IP 选路。这次请求把域名写进 DNS 问题区，目的地是解析服务器。等拿到应答后，应用才能用返回的地址发起后续连接。');
  }
  if (id === 'pc-l7-birth' && d.dstIp.startsWith('198.18.') && stage.detail.includes('Fake-IP')) {
    return lesson('应用拿到了一个临时地址', 'Fake-IP 怎样把域名交给 Clash？',
      `本次模拟中，Clash 记录了 ${d.domain} 与 ${d.dstIp} 的对应关系。应用照常使用这个地址，稍后 Clash 可以查表还原域名，再按域名匹配规则。`);
  }
  if (id === 'pc-l7-birth' && d.l7Type === 'TLS_CLIENT_HELLO') {
    return lesson('应用准备 TLS 握手请求', '服务器怎样知道你要访问哪个站点？',
      '应用为 ' + d.domain + ' 构造 ClientHello，在示例的 SNI 扩展里写入主机名。同一个 IP 可以承载多个站点，接收方能据此选择证书。');
  }
  if (id === 'pc-l4-encap' && d.tcpFlags.rst) {
    return lesson('TCP 发出了连接复位信号', 'RST 标志意味着什么？', stage.detail);
  }
  if (id === 'pc-l4-encap' || id === 'ipv6-pc-l4' || id === 'pc-clash-out-l4') {
    const outbound = id === 'pc-clash-out-l4';
    return lesson(outbound ? '内核为 Clash 的出站连接分配端口' : `${d.protocol} 给数据加上源端口和目的端口`,
      outbound ? '为什么源端口变了？' : '两个端口分别给谁用？',
      `${outbound ? 'Clash 单独建立了出站连接，所以可以使用另一组端口。' : ''}源端口 ${d.srcPort} 帮助本机把回包交还给发起请求的套接字。目的端口 ${d.dstPort} 指向${proxy ? '本机监听代理请求的 Clash' : '接收端的服务'}。${d.protocol === 'TCP' ? 'TCP 还用序列号标出这段数据在字节流中的位置。' : '本次使用 UDP，不需要先建立 TCP 连接。'}`);
  }
  if (id === 'pc-l3-route' && d.dstIp.startsWith('127.')) {
    return lesson('数据包在电脑里掉头，交给 Clash', '为什么不经过 Wi-Fi 和路由器？',
      `目的地址 ${d.dstIp} 属于本机回环网段 127.0.0.0/8。内核选中回环接口，把包送回自己的接收路径。整个过程留在内存里，无需查询网关 MAC，随后由传输层按端口 ${d.dstPort} 找到 Clash。`);
  }
  if (id === 'pc-l3-route' && stage.activeSoftware === 'clash-tun') {
    return lesson('内核把 IP 包送进 TUN 虚拟网卡', '为什么看不到以太网帧头？',
      `系统根据目的地址 ${d.dstIp} 查路由表，选中了 TUN。它在网络层收发 IP 包，Clash 可以直接从这里读取数据。真正走物理网卡的是后面另行建立的出站连接。`);
  }
  if (id === 'pc-clash-inbound-l4') {
    return lesson('接收端去掉 IP 首部', '为什么同一台电脑又开始拆包？',
      `应用发出的包已经进入${proxy ? '本机回环接口' : 'Clash 的虚拟协议栈'}。接收路径向上处理，外层 IP 首部完成了选路任务，留下的传输层首部用于识别这条流的端口 ${d.srcPort} → ${d.dstPort}。`);
  }
  if (id === 'pc-clash-inbound-l7') {
    return lesson('Clash 收到应用请求，准备匹配规则', '为什么还有第二条连接？',
      `应用侧的数据已经交给 Clash。${proxy ? '它可以从 CONNECT 请求读出目标域名。' : '它需要识别原始目标，才能选择出站方式。'}若规则允许，Clash 会另开一个套接字，直连目标或连接代理节点。若规则拒绝，请求到此为止。`);
  }
  if (id === 'pc-clash-tun-core') {
    return lesson(d.l7Type === 'PROXY_ENCRYPTED' ? 'Clash 把请求封装进代理隧道' : 'Clash 选择直接连接目标',
      '这条规则改变了什么？', d.l7Type === 'PROXY_ENCRYPTED'
        ? 'Clash 按目标域名命中代理规则，把请求交给代理协议重新封装。应用到 Clash 的连接在这里终止。出站连接将先到代理节点，原始目标由隧道传递。'
        : 'Clash 命中直连规则，把目标站点作为新连接的对端。应用侧的代理请求已处理完，出站时无需再给业务数据套一层代理隧道。');
  }
  if (id === 'pc-clash-out-l3') {
    return lesson('出站连接重新选择网络路径', '怎样避免把包再次交回 Clash？',
      `这条连接要从 ${d.srcIp} 发往 ${d.dstIp}。本次模拟让出站流量走物理接口，绕过入站接管。否则再次被 TUN 捕获时，代理自己的请求也可能被当作新的代理请求。`);
  }
  if (['pc-l2-wifi','pc-l2-eth','ipv6-pc-l2','cgnat-pc-l2'].includes(id) && d.hasEthernet) {
    return lesson('网卡为这一段链路加上帧头', '为什么包里既有 IP，又有 MAC？',
      `IP 指向这份报文的目的地址 ${d.dstIp}。链路层只负责当前一段，用目的 MAC ${d.dstMac} 标识本地接收方。跨过路由器后，新链路会使用自己的帧头。这里用以太网格式简化展示。`);
  }
  if (id === 'pc-l3-route') {
    return lesson('内核查路由表，选择出站接口', '有多条路由时，哪条优先？',
      `内核用目的地址 ${d.dstIp} 匹配路由表。先比较匹配的网络前缀长度，越具体的路由越优先。例如局域网的 /24 匹配时会优先于默认路由 /0。选出接口后，网卡才能准备这一段链路的帧头。`);
  }
  if (id === 'dns-l7-resolve') return lesson('DNS 服务器生成解析应答', '查询结果如何回到应用？', stage.detail);
  if (id === 'us-proxy-l7-relay') return lesson('代理节点解除隧道封装，转发请求', '源站看到的来源为什么变了？',
    '代理节点终止外层隧道，取出要转交的数据，再从自己的网络接口连接目标。源站看到的是代理的出站地址。解除代理封装也不代表代理能读出端到端 HTTPS 的明文。');
  if (id.includes('cdn-edge-') && !id.includes('hop-')) {
    return lesson(id.endsWith('hit') ? '边缘缓存命中，就近返回内容' : '缓存未命中，继续向源站请求', '还需要访问源站吗？', stage.detail);
  }
  if (id === 'ng-pc-daemon' || id === 'frp-out-nas') {
    return lesson(id === 'ng-pc-daemon' ? '本机先连接 ngrok 边缘节点' : 'NAS 主动连接公网 FRP 服务端',
      '为什么由内网主动发起连接？',
      '外部用户通常无法直接访问内网地址。内网程序先向公网服务端发起连接，沿途的地址转换设备会为它建立映射。之后，公网服务端就能利用已建立的通道把请求送回内网。');
  }
  if (id === 'ng-edge-reverse' || id === 'frp-vps-bridge') {
    return lesson('公网入口把访问请求送入隧道', '公网用户实际连到了谁？', stage.detail);
  }
  if (id.endsWith('-dnat')) {
    return lesson('按已有映射还原回包的目的地址', '为什么这次改的是目的端？',
      `出站时记录的源地址和端口，现在是回包要找的目的地。设备查到映射后，把 ${before?.dstIp}:${before?.dstPort} 还原为 ${d.dstIp}:${d.dstPort}，将包送回内侧。这只适用于匹配已有映射的流量。`);
  }
  if (id === 'ts-pc-l3-lpm' || id === 'multi-lan-l3-lpm') {
    return lesson(id.startsWith('ts-') ? '路由表选中 Tailscale 虚拟网卡' : '访问 NAS 时，内网直连路由优先',
      '为什么没有走 Clash？', stage.detail);
  }
  if (id === 'ts-pc-l2') return lesson('把组网流量封装进外层报文', '为什么出现了另一组地址？', stage.detail);
  if (id === 'ts-peer-deliver') return lesson('对端还原组网内的数据包', '隧道外层和内层各管什么？',
    '外层地址负责让加密数据穿过公网到达对端。对端验证并解密后，内层地址才用于组网内部的交付。即使公网路径改变，应用仍然可以使用组网地址通信。');
  if (id === 'nas-l7-deliver' || id === 'multi-lan-nas') {
    return lesson('NAS 把请求交给文件共享服务', '为什么到这里可以直接读取文件请求？',
      'NAS 的网络栈确认报文发给本机，按目的端口 ' + d.dstPort + ' 找到 SMB 服务。服务进程读取应用数据，并通过已有连接向局域网客户端返回结果。');
  }
  if (['gemini-server-l7', 'dest-server-l7', 'ipv6-dest-arrive', 'cgnat-dest'].includes(id)) {
    return lesson('服务器接收并处理应用数据', '服务器怎样找到接收请求的服务？',
      '接收端确认目的 IP 属于本机，再根据 ' + d.protocol + ' 和端口 ' + d.dstPort +
      ' 把数据交给对应服务。此段连接看到的来源是 ' + d.srcIp + '。' +
      (d.l7Type === 'TLS_CLIENT_HELLO' ? '此处交付的是 TLS 握手数据，服务端还需要完成握手才能处理加密的业务请求。' : '服务进程按应用协议读取载荷。'));
  }
  if (device?.category === 'firewall') {
    return lesson('防火墙核对会话，允许通过', '防火墙依据什么放行？',
      `这台防火墙检查协议和通信双方的地址、端口。本次为 ${d.protocol}，源端口 ${d.srcPort}，目的端口 ${d.dstPort}。它在这里按策略检查并放行，没有承担三层路由转发，因此不额外消耗 ${limit}。`);
  }
  if (stage.deviceId === 'wifi-ap') {
    return lesson('接入点把无线帧桥接到有线网络', '换了传输介质，为什么 IP 没变？',
      '接入点的无线模块接收 Wi-Fi 帧，二层网桥把其中的数据送到有线端口。它没有替发送方做 IP 路由，所以地址与 ' + limit + ' 保留原值。');
  }
  if (stage.deviceId === 'fiber-ont') {
    return lesson('光猫把以太网数据送入光纤', '光猫为什么不再改一次地址？',
      '光猫工作在桥接模式，接收路由器送来的以太网帧，把数据装进光接入网的传输单元。光模块负责光电转换，网络层选路已经由路由器完成。');
  }
  if (stage.deviceId === 'olt-switch') {
    return lesson('光汇聚设备把用户流量送往运营商上联', '多户共用光纤，流量怎样分开？',
      '汇聚设备识别接入线路，按二层转发表把数据送往上联端口。运营商可以用 VLAN 区分不同用户，这里的字节表只展示原始以太网帧。');
  }
  if (id === 'frp-out-switch') return lesson('交换机转发 NAS 发出的隧道连接', '交换机也会给数据加上 TCP 首部吗？',
    '这些首部由 NAS 的协议栈和网卡生成。模拟在交换机收到完整帧时才展示它们。交换机只根据二层目的地址选择通向网关的端口。');
  if (device?.maxLayer === 'L2') {
    return lesson('交换机按目的 MAC 选择出口', '交换机怎样决定往哪个端口发？',
      '交换芯片先用源 MAC 学习来路，再用目的 MAC ' + d.dstMac +
      ' 查询二层转发表。命中时从对应端口转发。这里只做链路内交换，不改写 IP，也不扣减 ' + limit + '。');
  }
  if (before && previous?.shells.l3 && stage.shells.l3 && before.ttl === d.ttl + 1 &&
      before.srcIp === d.srcIp && before.dstIp === d.dstIp) {
    const action = stage.deviceId === 'jp-ixp' ? '骨干路由器选择出口线路'
      : stage.deviceId === 'us-ixp' ? '美西路由器把报文转入目的网络'
      : '路由器查找通往目的网络的出口';
    return lesson(action, '路由器怎样决定往哪里发？',
      '转发模块用目的 IP ' + d.dstIp + ' 查转发表，选择匹配前缀最长的路由。' +
      '这一跳只负责选路和转发，两个端点的 IP 保持原值。' +
      (ipv6 ? '本次使用 IPv6，基本首部没有校验和字段。' : '转发会消耗一次跳数预算，避免报文在路由环路中无限循环。'));
  }
  if (before && previous?.shells.l3 && stage.shells.l3 && (device?.category === 'router' || device?.category === 'gateway')) {
    if (before.srcIp !== d.srcIp && before.dstIp === d.dstIp) {
      if (before.srcPort !== d.srcPort) {
        return lesson('出口设备同时改写源地址和端口（PAT）', '多台设备共用出口，回包怎么区分？',
          '地址转换模块把 ' + before.srcIp + ':' + before.srcPort + ' 映射到 ' + d.srcIp + ':' + d.srcPort +
          '。不同连接可以共享同一出口地址，映射后的端口帮助设备把响应还原到对应的内侧连接。');
      }
      return lesson('出口路由器改写源地址（SNAT）', '改了源地址，回包怎么找到原来的设备？',
        `出口设备把源地址从 ${before.srcIp} 换成 ${d.srcIp}，并记录地址和端口的映射。对端把响应发给转换后的地址，回包经过这里时再查表还原，才能送回原来的发送方。${before.ttl === d.ttl + 1 ? '同时，路由转发让 TTL 减一。' : ''}`);
    }
    if (before.dstIp !== d.dstIp) return lesson(title, '这次为什么改写目的地址？', stage.detail);
  }
  return lesson(title, '这一步解决了什么问题？', stage.detail);
}

export function compareHopBytes(stage: LifecycleStage3D, previous?: LifecycleStage3D) {
  const { bytes } = getEncapsulatedByteSlice(stage);
  const prior = previous && getEncapsulatedByteSlice(previous).bytes;
  return {
    size: bytes.length,
    delta: prior ? bytes.length - prior.length : bytes.length,
    unchanged: !!prior && prior.length === bytes.length && prior.every((byte, i) => byte === bytes[i]),
  };
}
