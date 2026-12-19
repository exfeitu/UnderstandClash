import type { CurriculumNode } from '../types';

export const osNetworkingNodes: CurriculumNode[] = [
  // ===================== 阶段 3：操作系统网络机制 =====================
  {
    id: 'tun-device',
    stageId: 3,
    title: 'TUN / WinTUN 虚拟网卡与三层包注入',
    shortTitle: 'TUN',
    prerequisites: ['ip-routing'],
    graphCol: 2,
    graphRow: 2,
    learningGoals: [
      '区分 TUN（三层 IP 包设备）与 TAP（二层以太网帧设备）的本质差异',
      '解释操作系统内核把 IP 包写入虚拟网卡后，数据是如何从内核态穿越到 Clash 用户态进程的',
      '理解为什么有了 TUN 网卡还不够，必须配合用户态 TCP/IP 协议栈才能把 IP 包变成 `net.Conn`',
    ],
    conceptSummary:
      '物理网卡一端接内核协议栈、另一端接网线发电磁波；TUN 虚拟网卡一端接内核协议栈，另一端不接网线，而是接在一个普通文件句柄/驱动环形缓冲区上，交给用户态程序（Mihomo）用 `Read()` / `Write()` 直接读写原始 IP 包！',
    analogy:
      'TUN 就像一块没有插网线的“软件假网卡”：系统以为把快递装上了货车，其实货车车厢背后直接连着 Clash 程序的传送带，把包裹原样倒进了 Clash 内存里。',
    mechanismSteps: [
      'Mihomo 启动时调用 WinTUN（Windows）或 `/dev/net/tun`（Linux）注册虚拟三层网络接口并分配私有 IP（如 198.18.0.1/16）。',
      '其他进程发出的 IP 包经路由表送进 TUN 接口的发送队列，内核把它塞进共享环形缓冲区。',
      'Mihomo 用户态循环 `ReadPacket()` 读出完整 IPv4/IPv6 原始包，送入用户态网络协议栈重组。',
      '当远端回包到来时，用户态协议栈封装成回程 IP 包 `WritePacket()` 写回 TUN，内核再交给源应用程序。',
    ],
    docs: [
      {
        title: 'WinTUN: Layer 3 TUN Driver for Windows',
        source: 'WireGuard / WinTUN',
        url: 'https://www.wintun.net/',
        whyRead: 'Mihomo 在 Windows 上实际使用的三层虚拟网卡驱动架构说明。',
      },
      {
        title: 'Linux Kernel Universal TUN/TAP device driver',
        source: 'Linux Kernel Docs',
        url: 'https://docs.kernel.org/networking/tuntap.html',
        whyRead: '深入理解 TUN (L3) 与 TAP (L2) 内核字符设备机制。',
      },
    ],
    caseTitle: '为什么代理内核选择 TUN 而不是 TAP？',
    caseScenario:
      '设计虚拟网卡代理时，工程师面临选择三层 TUN 还是二层 TAP 驱动。',
    caseResolution:
      '代理只需要路由三层 IP 包，不需要二层以太网帧头、ARP 广播与桥接开销；TUN 传输纯 IP 包更轻量、跨平台且性能更高。',
    interactiveLab: {
      mode: 'clash',
      guidedLabId: 'lab-clash-fakeip',
      knowledgeTopicId: 'tun-nic',
      label: '去 Clash 实验室查看 Clash-TUN 节点与源码原理',
    },
    probingQuestions: [
      '从内核视角看，数据包进入物理网卡和进入 TUN 虚拟网卡，在查完路由表之后的分叉点在哪里？',
      '如果 Mihomo 从 TUN 读到了一个原始 TCP SYN 的 IP 包，为什么不能直接把它丢给 `net.Dial` 转发，而必须先过一层用户态协议栈？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 TUN 虚拟网卡自己能直接联网把包发到公网上去。',
        correction: 'TUN 背后没有任何物理链路！它只负责把内核的包“吸进”用户态程序，最终出网依然必须由 Clash 通过真实物理网卡发送。',
      },
    ],
    assessmentTask:
      '请完整描述一个 IP 包从普通进程发出、被内核送入 TUN 驱动、被用户态程序读取并最终把响应写回原进程的往返路径，并说明 TUN 与 TAP 的区别。',
    diagramOrTracePrompt: '画出 App -> OS Kernel Stack -> WinTUN Ring Buffer -> Mihomo User Space -> Stack -> App 的往返图。',
  },
  {
    id: 'tun-auto-route',
    stageId: 3,
    title: 'TUN 路由接管：0.0.0.0/1 + 128.0.0.0/1 黑魔法',
    shortTitle: '0/1 路由接管',
    prerequisites: ['tun-device'],
    graphCol: 2,
    graphRow: 3,
    learningGoals: [
      '用二进制位运算证明为什么 `0.0.0.0/1` 和 `128.0.0.0/1` 拼起来正好覆盖 100% IPv4 地址',
      '结合最长前缀匹配解释为什么这两条路由无需删除物理网卡的 `0.0.0.0/0` 就能和平夺权',
      '理解为什么开启 `auto-route` 必须具备管理员权限/服务模式',
    ],
    conceptSummary:
      '为了接管全局流量又不破坏原本物理网卡的 `0.0.0.0/0` 默认路由，Mihomo（以及 OpenVPN/WireGuard）往系统路由表写入 `0.0.0.0/1`（0.x~127.x）和 `128.0.0.0/1`（128.x~255.x）。前缀长度 `/1 > /0`，根据 LPM 铁律无条件优先接管全网流量，退出时删掉即可零损伤恢复。',
    analogy:
      '不抢走原本写着“全世界”的总标牌，而是并排挂两块新牌子“东半球”和“西半球”——因为写得更精细，邮局永远优先按你的两块牌子走！',
    mechanismSteps: [
      'IPv4 最高二进制位非 0 即 1：`0.0.0.0/1` 掩码 `128.0.0.0` 覆盖前半段，`128.0.0.0/1` 覆盖后半段。',
      '物理网卡默认路由是 `/0`，TUN 两条路由是 `/1`，最长前缀匹配下 `/1` 永远压倒 `/0`。',
      '局域网同网段路由（如 `192.168.50.0/24`）前缀是 `/24 > /1`，因此局域网直连流量天然不受影响！',
      '程序崩溃或退出时，只需移除 `/1` 路由，原 `0.0.0.0/0` 立刻无缝接管，避免把系统弄断网。',
    ],
    sourceCodeModule: 'listener/sing_tun/auto_route.go',
    sourceCodeSnippet: `const mask1 uint32 = 0x80000000 // 128.0.0.0 (前缀 /1)
// (ip & mask1) == 0 -> 命中 0.0.0.0/1
// (ip & mask1) != 0 -> 命中 128.0.0.0/1
// 前缀 /1 > 物理默认路由 /0，且保留 /24 局域网直连路由！`,
    docs: [
      {
        title: 'Windows IP Helper API: CreateIpForwardEntry2',
        source: 'Microsoft Learn',
        url: 'https://learn.microsoft.com/en-us/windows/win32/api/netioapi/nf-netioapi-createipforwardentry2',
        whyRead: 'Windows 下 sing-tun 动态写入内核路由表调用的底层 API。',
      },
    ],
    caseTitle: '开启 TUN 后，为什么访问家里 192.168.50.10 的 NAS 不会被劫持走代理？',
    caseScenario:
      '系统路由表同时存在 `0.0.0.0/1 (TUN)`、`128.0.0.0/1 (TUN)` 和 `192.168.50.0/24 (Ethernet)`。',
    caseResolution:
      '根据最长前缀匹配，`/24 > /1 > /0`！所以同局域网设备依然直连物理网卡，只有非局域网的外网地址才会掉进 `/1` TUN 路由。',
    interactiveLab: {
      mode: 'clash',
      guidedLabId: 'lab-clash-game-bypass',
      knowledgeTopicId: 'tun-split-route',
      label: '去 Clash 实验室查看实时路由表 /1 注入与源码',
    },
    probingQuestions: [
      '如果直接粗暴地把物理网卡的 `0.0.0.0/0` 删掉改成指向 TUN，会带来哪两个严重的工程风险？',
      '假设目标 IP 是 `198.18.0.11`（Fake-IP），而路由表同时有 `198.18.0.0/16 -> TUN`、`128.0.0.0/1 -> TUN` 和 `0.0.0.0/0 -> Wi-Fi`，内核最终命中的是哪一条？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为开启 TUN 是靠把 TUN 网卡的 Metric 改得比 Wi-Fi 小来抢流量的。',
        correction: '即使不拼 Metric，`/1` 路由凭借更长的前缀长度也已经无条件战胜 `/0`；写两条 `/1` 才是核心架构设计。',
      },
    ],
    assessmentTask:
      '请用二进制掩码与 LPM 原则解释 `0.0.0.0/1 + 128.0.0.0/1` 接管全网流量的原理，并分析当电脑同时存在 `192.168.50.0/24` 局域网路由和 `10.0.0.0/24` 静态路由时，这些流量为何不会被 TUN 误伤。',
    diagramOrTracePrompt: '画出四条路由 `/24`、`/16`、`/1`、`/0` 的优先级金字塔并标出代表 IP 的落点。',
  },
  {
    id: 'anti-loop',
    stageId: 3,
    title: '防路由死循环机制 (IP_UNICAST_IF / SO_MARK)',
    shortTitle: '防路由环路',
    prerequisites: ['tun-auto-route'],
    graphCol: 2,
    graphRow: 4,
    learningGoals: [
      '讲清楚为什么 TUN 接管全局后，Clash 自己向外发包如果不做处理会瞬间陷入 100% CPU 死循环',
      '掌握 Windows (`IP_UNICAST_IF`)、Linux (`SO_MARK` + 策略路由)、macOS (`IP_BOUND_IF`) 三大平台的防环路原理',
      '理解 Mihomo 源码里 `net.Dialer.Control` 钩子在 `socket()` 与 `connect()` 之间介入的精准时机',
    ],
    conceptSummary:
      'TUN 路由把全网流量都拉进 Mihomo，但 Mihomo 自己连接海外代理节点或直连国内网站时，发的包也是本机流量！为了防止这些包被 `0/1` 再次吸回 TUN 无限套娃，Mihomo 通过 `net.Dialer.Control` 在 connect 之前调用 `setsockopt` 将出站 Socket 强行绑定到真实物理网卡或打上路由标记，绕过 TUN 路由表。',
    analogy:
      '小区道闸把所有出门的货车都拦进安检站，但安检站自己的加密专车贴了“物理网卡 VIP 通行证”，出大门时直接走专用车道上高速，绝不拐回安检站！',
    mechanismSteps: [
      '启动时 `auto-detect-interface: true` 扫描系统路由表找出真正连外网的默认物理网卡（排除 TUN 和 Loopback）。',
      'Mihomo 发起任何出站连接（无论是 PROXY 节点还是 DIRECT 直连）都走统一的 `component/dialer`。',
      '在 Go `net.Dialer.Control` 回调中，对尚未 connect 的文件描述符执行系统调用：Windows 用 `IP_UNICAST_IF` 钉死物理网卡索引，Linux 用 `SO_MARK` 配合 `ip rule` 查主路由表。',
      '数据包跳过 `0/1` TUN 路由，直接从真实物理网卡发出，形成无环路单向闭环。',
    ],
    sourceCodeModule: 'component/dialer/bind_windows.go · bind_linux.go',
    sourceCodeSnippet: `// Go net.Dialer.Control 在 connect() 前执行 setsockopt
windows.SetsockoptInt(
    windows.Handle(fd),
    windows.IPPROTO_IP,
    IP_UNICAST_IF, // 强制绑定真实物理网卡，直接绕过 TUN 0/1 路由
    ifaceIndexNetworkOrder,
)`,
    docs: [
      {
        title: 'Go Standard Library: net.Dialer.Control',
        source: 'pkg.go.dev',
        url: 'https://pkg.go.dev/net#Dialer',
        whyRead: '查看 Go 如何在 socket 创建后、connect 发起前注入底层 setsockopt。',
      },
      {
        title: 'Windows IPPROTO_IP socket options (IP_UNICAST_IF)',
        source: 'Microsoft Learn',
        url: 'https://learn.microsoft.com/en-us/windows/win32/winsock/ipproto-ip-socket-options',
        whyRead: '理解 Windows 单播出站接口绑定的官方参数与字节序要求。',
      },
    ],
    caseTitle: '双网卡电脑开启 Clash TUN 后突然全部断网或 CPU 飙升',
    caseScenario:
      '电脑同时插了无外网的内网有线网卡和有外网的 Wi-Fi，Clash 自动探测错把内网网卡当成了默认出站接口。',
    caseResolution:
      '因为 `DefaultInterface` 绑错了无外网的网卡，所有出站加密包都发去了内网。排查方法是在配置中显式指定 `interface-name: "WLAN"` 或检查默认路由 Metric。',
    interactiveLab: {
      mode: 'clash',
      guidedLabId: 'lab-clash-fakeip',
      knowledgeTopicId: 'anti-loop-principle',
      label: '去 Clash 实验室点击“防死循环”标注查看完整 Go 源码',
    },
    probingQuestions: [
      '为什么早期老 VPN 靠给“VPN 服务器 IP 写一条 /32 静态白名单路由”来防环路，但 Mihomo 面对 DIRECT 直连和上百个节点时为什么必须改用 Socket 绑定物理网卡？',
      '如果把 `setsockopt(IP_UNICAST_IF)` 放在 `connect()` 之后调用，会发生什么问题？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为防死循环只是“把海外代理服务器 IP 加进 DIRECT 规则列表”。',
        correction: '即使规则判成 DIRECT，包发出去如果不绕过系统路由表的 `0.0.0.0/1`，还是会被内核再次送回 TUN！必须靠 OS 层的接口绑定或 fwmark 才能破环。',
      },
    ],
    assessmentTask:
      '请完整推导：如果在 TUN 模式下去掉防环路机制，一个发往 google.com 的连接会在内核与 Mihomo 之间如何陷入死循环？并对比 Windows 与 Linux 在 Go 源码层是如何打破这个环路的。',
    diagramOrTracePrompt: '画出“有环路（无限套娃）”与“无环路（Control 钩子 -> 物理网卡）”两条路径对比图。',
  },
  {
    id: 'tailscale-wireguard-derp',
    stageId: 3,
    title: 'Tailscale 组网：tailscale0、WireGuard、STUN 打洞与 DERP 中继',
    shortTitle: 'Tailscale 与 DERP',
    prerequisites: ['nat-traversal-frp-stun', 'tun-device'],
    graphCol: 2,
    graphRow: 5,
    learningGoals: [
      '讲清 Tailscale 如何在本机创建 `tailscale0` 虚拟网卡并注入 `100.64.0.0/10` 路由实现全球虚拟局域网',
      '理解 WireGuard 端到端加密（UDP 41641）+ Control Plane + STUN UDP 打洞的协作过程',
      '解释为什么遇到 Symmetric 对称 NAT 时 Tailscale 会自动降级到 HTTPS/443 DERP 中继，且 DERP 服务器依然无法解密你的数据',
    ],
    conceptSummary:
      'Tailscale 结合了三层虚拟网卡 (`tailscale0`, `100.64.0.0/10`)、现代内核级 WireGuard 加密协议与自动 NAT 穿透协调面。通信时先查 MagicDNS 拿到对端 `100.64.x.x`，优先通过 STUN 打洞实现 UDP 41641 P2P 零中转直连；若任一端处于对称型 NAT 或严格防火墙下，自动降级为标准 HTTPS/443 DERP 中继盲转 WireGuard 密文。',
    analogy:
      'Tailscale 像给分散在东京、美国和家里的所有电脑发了一套内部短号（100.64.x.x）；拨号时先尝试两头直接拉一根加密直线（STUN P2P），万一大楼保安（对称 NAT）不让直连，就经由戴着眼罩的公共邮局（DERP 443）转寄封口加密信件。',
    mechanismSteps: [
      '启动后注册三层虚拟网卡 `tailscale0`（如 `100.64.88.10`），在系统路由表写入 `100.64.0.0/10 -> tailscale0`，同时用 MagicDNS (`100.100.100.100`) 解析 `*.ts.net`。',
      '发往 `100.64.88.20` 的包命中 `/10` 路由进入 `tailscale0`，WireGuard 用 ChaCha20-Poly1305 加密封装进外层 UDP `41641`。',
      '双方通过协调服务器交换 STUN 探测到的公网 IP:端口并同时互发 UDP 探测包，在各自 NAT 的 Conntrack 表打洞实现 P2P 直连。',
      '若运营商 CGNAT 属于对称型 NAT 导致打洞失败，流量无缝降级走 HTTPS/443 DERP 服务器中继，全程仍保持 WireGuard 端到端加密。',
    ],
    docs: [
      {
        title: 'Tailscale Architecture: WireGuard, MagicDNS & DERP',
        source: 'Tailscale Docs',
        url: 'https://tailscale.com/kb/1232/derp-servers',
        whyRead: '官方详解 DERP 中继为何跑在 HTTPS/443 且无法解密端到端 WireGuard 流量。',
      },
    ],
    caseTitle: '对比 ngrok 与 Tailscale：都是内网穿透，底层原理到底差在哪里？',
    caseScenario:
      '开发者既想把本地 `localhost:3000` 临时发给客户预览，又想在咖啡馆用笔记本 SSH 连回家里电脑和美国 GPU 服务器。',
    caseResolution:
      'ngrok 是纯应用层 (L7) 反向隧道：不创建虚拟网卡、不改 OS 路由表，主动连云边缘 TCP 443 把单个本地端口映射成公网 HTTPS 域名；Tailscale 是三层 (L3) 虚拟组网：创建 `tailscale0` 网卡并用 WireGuard 把私有设备连成一张加密大内网。',
    probingQuestions: [
      '为什么说 DERP 中继服务器虽然转发了你的所有数据包，却完全看不见你传输的 SSH 或网页内容？',
      'ngrok 和 Tailscale 分别工作在哪一层？为什么运行 ngrok 不会影响你系统的 `route print` 路由表，而 Tailscale 会新增一条 `/10` 路由？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为开了 Tailscale 之后，所有上百度、上 Google 的公网流量都会全部变成走 Tailscale。',
        correction: '默认未开启 Exit Node 时，Tailscale 只在路由表写入 `100.64.0.0/10`，只有访问组网内设备才进 `tailscale0`，普通公网流量完全不受影响！',
      },
    ],
    assessmentTask:
      '请对比 Tailscale（L3 WireGuard + STUN/DERP）与 ngrok（L7 反向 TLS 443 隧道）在系统网卡/路由影响、NAT 穿透路径与适用场景上的核心差异。',
    diagramOrTracePrompt: '画出访问 100.64.88.20 经 tailscale0 -> WireGuard UDP 41641 -> (P2P 直连 vs DERP 443) 的分支路径图。',
  },
  {
    id: 'multi-overlay-lpm-conflict',
    stageId: 3,
    title: '全开叠加栈实战：双网卡 + Clash TUN + Tailscale + ngrok 路由仲裁与避坑',
    shortTitle: '全开叠加与避坑',
    prerequisites: ['anti-loop', 'tailscale-wireguard-derp'],
    graphCol: 2,
    graphRow: 6,
    learningGoals: [
      '背出并证明全开状态下 OS 路由表四级 LPM 优先级金字塔：`/24 (局域网)` > `/10 (Tailscale)` > `/1 (Clash TUN)` > `/0 (物理默认网关)`',
      '排查并根治真实世界三大叠加冲突：Clash TUN 误劫持 Tailscale 外层 UDP/DERP、Clash Fake-IP 吞掉 `*.ts.net` MagicDNS、Clash 劫持 ngrok 导致切节点断连',
      '能独立给双网卡 + Clash + Tailscale + ngrok 写出一份零冲突共存配置清单',
    ],
    conceptSummary:
      '当一台电脑同时插着双网卡、开着 Clash TUN、跑着 Tailscale 又挂着 ngrok 时，数据包并不会“乱撞”——一切都严格服从操作系统内核的最长前缀匹配 (LPM)。真正的坑不在内层路由，而在【外层控制隧道被 Clash 的 0/1 和 Fake-IP 误劫持】导致双重加密与 P2P 失效！',
    analogy:
      '四个快递通道同时营业：小区直达（/24）最快，内部专线（/10 Tailscale）次之，海外总代理（/1 Clash）兜底剩余公网，而 ngrok 是门卫开的一扇临时对外窗口。只要记得在 Clash 安检门贴上“Tailscale 专线车和 ngrok 窗口专车免检直行”的告示，四套系统就能完美和平共处！',
    mechanismSteps: [
      '访问家庭 NAS (`192.168.50.10`)：命中 `/24` → 直接走有线网卡 `en1`，完全绕开 Clash 与 Tailscale。',
      '访问 Tailscale 节点 (`100.64.88.20`)：命中 `/10`（胜过 Clash `/1`）→ 进入 `tailscale0` 封装 WireGuard；随后外层 UDP 41641 必须在 Clash 中放行直连，否则会落入 `/1` 造成双重加密且 P2P 失效！',
      '访问公网 Gemini (`198.18.0.11`)：`/24` 和 `/10` 均不命中 → 精准落入 Clash TUN `/1`（胜过默认 `/0`）→ 经美国节点加密出网。',
      '运行 `ngrok http 3000`：无虚拟网卡干扰；需在 Clash 规则中将 `ngrok.com` / `ngrok-agent.com` 设为 `DIRECT`，避免切换代理节点时把本地隧道掐断。',
    ],
    sourceCodeModule: 'Clash Mihomo 零冲突共存配置清单 (tun + dns + rules)',
    sourceCodeSnippet: `tun:
  route-exclude-address:
    - 100.64.0.0/10   # 放行 Tailscale 虚拟网段，绝不与 tailscale0 抢路由
dns:
  fake-ip-filter:
    - "*.ts.net"      # 防止 Clash Fake-IP 劫持 Tailscale MagicDNS
    - "*.ngrok.com"
rules:
  - IP-CIDR,100.64.0.0/10,DIRECT,no-resolve
  - DOMAIN-SUFFIX,tailscale.com,DIRECT
  - DOMAIN-SUFFIX,ngrok.com,DIRECT`,
    docs: [
      {
        title: 'Mihomo Docs: TUN route-exclude-address & Fake-IP Filter',
        source: 'MetaCubeX Official Docs',
        url: 'https://wiki.metacubex.one/config/inbound/tun/',
        whyRead: '官方解决 Clash TUN 与 Tailscale / WireGuard / 企业 VPN 共存冲突的核心配置项。',
      },
    ],
    caseTitle: '同时开着 Clash TUN 和 Tailscale，为什么 `tailscale status` 永远显示 relay 且延迟 250ms？',
    caseScenario:
      '用户在电脑上同时开启了 Clash TUN 全局代理和 Tailscale，发现访问家里和美西节点全都退化成了极慢的中转，甚至 `*.ts.net` 域名解析出错。',
    caseResolution:
      '两大元凶：(1) Clash Fake-IP 劫持了 `*.ts.net` 域名查询返回了 `198.18.x.x`；(2) Tailscale 打包出的外层 UDP 41641 / STUN 探测包落入了 Clash `0.0.0.0/1` 被代理二次封装，导致 STUN 端口错乱无法打洞。配置 `route-exclude-address: [100.64.0.0/10]`、`fake-ip-filter` 与 Tailscale/ngrok `DIRECT` 规则后立刻恢复满速 P2P！',
    probingQuestions: [
      '既然 `100.64.0.0/10` 已经在前缀长度上战胜了 Clash 的 `0.0.0.0/1`，为什么不开 Clash 放行规则时，Tailscale 依然会被 Clash 误劫持？',
      '如果同时把双网卡有线口填了默认网关，又开了 Clash TUN 和 Tailscale，访问 `192.168.50.10`、`100.64.88.20` 和 `gemini.google.com` 分别会命中哪一条路由？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为一台电脑上绝对不能同时开 Clash、Tailscale 和 ngrok，必须关掉一个才能用另一个。',
        correction: '只要理解 LPM 优先级并把 Tailscale/ngrok 的外层隧道和 MagicDNS 加入 Clash 放行白名单，四套网络栈可以在同一台电脑上长期稳定共存！',
      },
    ],
    assessmentTask:
      '请针对一台同时运行「双网卡 + Clash TUN + Tailscale + ngrok」的电脑，画出四类目标流量（内网 NAS、Tailscale 节点、公网 Gemini、ngrok 外部回流）的精确路径，并写出避免 Clash 误劫持的三条核心配置。',
    diagramOrTracePrompt: '画出 /24 -> en1、/10 -> tailscale0、/1 -> Clash utun99、/0 -> en0 四级路由表及外层隧道放行绕过路径图。',
  },
];
