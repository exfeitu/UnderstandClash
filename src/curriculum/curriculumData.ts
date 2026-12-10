import type { CurriculumNode, CurriculumStage } from './types';

export const CURRICULUM_STAGES: CurriculumStage[] = [
  {
    id: 1,
    title: '阶段 1 · 计算机网络基础',
    subtitle: 'TCP/IP 分层、TCP 连接状态、IP 路由与 NAT 隔离',
    graduationPillar: '网络请求生命周期地基',
  },
  {
    id: 2,
    title: '阶段 2 · 网络代理技术',
    subtitle: 'HTTP CONNECT、SOCKS5 协议与系统代理 vs TUN',
    graduationPillar: '代理流量入口机制',
  },
  {
    id: 3,
    title: '阶段 3 · 操作系统网络机制',
    subtitle: 'TUN 虚拟网卡、0/1 路由接管与防死循环 Socket 绑定',
    graduationPillar: '三层透明接管与防环路',
  },
  {
    id: 4,
    title: '阶段 4 · DNS 系统',
    subtitle: 'DNS 污染与泄露、Redir-Host vs Fake-IP 与域名恢复',
    graduationPillar: '零延迟无污染域名解析',
  },
  {
    id: 5,
    title: '阶段 5 · Mihomo 内核架构',
    subtitle: 'Mixed/TUN 入站、Tunnel 调度管道与 Proxy Adapter',
    graduationPillar: '内核数据面与控制面架构',
  },
  {
    id: 6,
    title: '阶段 6 · 规则引擎和策略组',
    subtitle: '瀑布流匹配、GEOIP no-resolve 陷阱与策略组调度',
    graduationPillar: '精准分流与高可用出站',
  },
  {
    id: 7,
    title: '阶段 7 · 代理协议和加密技术',
    subtitle: 'TLS/SNI、Shadowsocks/Trojan/VLESS 与 UDP/QUIC',
    graduationPillar: '安全传输与协议封装',
  },
  {
    id: 8,
    title: '阶段 8 · Go 语言与源码阅读',
    subtitle: 'Goroutine/Channel 并发与 Mihomo 核心 Go 源码走读',
    graduationPillar: '真实内核代码阅读与修改',
  },
  {
    id: 9,
    title: '阶段 9 · 内核开发',
    subtitle: '从零构建简化代理内核（Mixed + Router + Anti-Loop Dialer）',
    graduationPillar: '独立开发代理内核毕业实战',
  },
];

export const CURRICULUM_NODES: CurriculumNode[] = [
  // ===================== 阶段 1：计算机网络基础 =====================
  {
    id: 'tcp-ip',
    stageId: 1,
    title: 'TCP/IP 分层与数据包封装',
    shortTitle: 'TCP/IP',
    prerequisites: [],
    graphCol: 0,
    graphRow: 0,
    learningGoals: [
      '用自己的语言讲清 L2（MAC/帧）、L3（IP/包）、L4（TCP/UDP/段）、L7（HTTP/TLS）的分工边界',
      '解释一个 HTTP 请求离开网卡前逐层加头、在路由器只拆到 L3 改 MAC 不改源目 IP 的原因',
      '准确区分系统代理（L4/L7）与 TUN 虚拟网卡（L3）分别介入在哪一层',
    ],
    conceptSummary:
      '网络通信就像多层套娃快递：应用层写信（HTTP/TLS），传输层贴收发窗口号（TCP 端口），网络层贴全球邮编（IP 地址），链路层贴下一跳快递员车牌（MAC 地址）。每一跳路由器只换最外层 MAC，而源/目标 IP 贯穿全程（除非经过 NAT）。',
    analogy:
      '寄跨国快递时，信封里的收件人姓名和城市（目标 IP）一路不变，但从你家到小区网点、从机场到海外仓，每一段换乘的货车车牌（MAC 地址）都会重新更换。',
    mechanismSteps: [
      '应用进程写入字节流到 Socket 缓冲区，由内核 TCP/UDP 协议栈切分并加上源端口、目标端口。',
      'IP 层查询路由表确定出站网卡与下一跳网关，封装源 IP 与目标 IP。',
      '链路层通过 ARP 查询下一跳 IP 对应的 MAC 地址，封装以太网帧头由物理网卡发出。',
      '后续学习 Clash 时，系统代理截获的是 L4/L7 字节流，而 TUN 虚拟网卡截获的是 L3 原始 IP 包。',
    ],
    docs: [
      {
        title: 'RFC 1122: Requirements for Internet Hosts — Communication Layers',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc1122',
        whyRead: '确立 TCP/IP 四层模型边界的经典原始规范。',
      },
    ],
    caseTitle: '为什么抓包时目标 IP 是百度，但目标 MAC 却是家里路由器？',
    caseScenario:
      '你在 Wireshark 里抓取访问 baidu.com (110.242.68.66) 的流量，发现 IP 头部目标是 110.242.68.66，但以太网帧目标 MAC 却是 192.168.1.1。',
    caseResolution:
      '因为 110.242.68.66 与本机不在同一子网，L3 路由表决定下一跳网关为 192.168.1.1；L2 只能把帧送给同广播域的网关 MAC，由路由器接力转发。',
    probingQuestions: [
      '请不看资料解释：数据包经过 5 台路由器时，源/目 IP 和源/目 MAC 分别哪些会变、哪些不变？',
      '为什么说 SOCKS5 代理工作在会话/传输层之上，而 TUN 虚拟网卡工作在网络层 (L3)？这决定了它们能拦截哪些程序？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为“目标 MAC 地址就是远端百度服务器的网卡 MAC”。',
        correction: 'MAC 地址只在当前二层局域网广播域内有效，跨网段通信时目标 MAC 永远是下一跳网关的 MAC。',
      },
    ],
    assessmentTask:
      '请完整描述你在浏览器输入 https://example.com 后，数据包在本机 TCP/IP 协议栈中从 L7 到 L2 经历的封装过程，并说明为什么路由器只需要处理到 L3 就能完成转发。',
    diagramOrTracePrompt: '画出 [App L7] -> [TCP L4] -> [IP L3] -> [Ethernet L2] -> [Router] 的头部变化链。',
  },
  {
    id: 'tcp',
    stageId: 1,
    title: 'TCP 连接状态机、握手与可靠传输',
    shortTitle: 'TCP',
    prerequisites: ['tcp-ip'],
    graphCol: 0,
    graphRow: 1,
    learningGoals: [
      '掌握三次握手（SYN/SYN-ACK/ACK）与四次挥手（FIN/TIME_WAIT）的状态迁移',
      '解释为什么代理端口关闭 Allow LAN 时局域网客户端会收到 TCP RST 而非超时',
      '理解 TCP 是面向字节流（无消息边界）的协议，以及这对代理协议设计的影响',
    ],
    conceptSummary:
      'TCP 在不可靠的 IP 包之上通过序号、确认号、滑动窗口与重传机制构建可靠的双向字节流。代理内核的核心工作之一就是维护客户端与本地监听端口之间的左侧 TCP 流，以及内核与远端代理节点之间的右侧 TCP 流，并在两者间全双工转发。',
    analogy:
      '三次握手像打电话先确认双方都能听见彼此说话；TCP RST 则是对方直接挂断并回一句“此号未开通”，比一直没人接听（丢包超时）快得多。',
    mechanismSteps: [
      '客户端发送 SYN (Seq=x) 进入 SYN_SENT；服务端监听端口存在则回 SYN-ACK，否则内核直接回 RST。',
      '连接建立后，数据作为连续字节流传输，应用层必须自行定义帧边界（如 HTTP 换行、SOCKS5 长度字段）。',
      '代理内核做 TCP Relay 时，本质是把 `leftConn` 读出的字节流写入 `rightConn`，同时反向转发，并在一侧收到 FIN (EOF) 时半关闭或回收连接。',
    ],
    docs: [
      {
        title: 'RFC 9293: Transmission Control Protocol (TCP)',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc9293',
        whyRead: '取代 RFC 793 的现代 TCP 完整规范，涵盖状态机与 RST 处理。',
      },
    ],
    caseTitle: '局域网手机连笔记本 :7890 立刻报 Connection Refused',
    caseScenario:
      'Clash 未开启 Allow LAN，手机设置 HTTP 代理指向笔记本 192.168.50.100:7890，访问网页瞬间失败而不是转圈圈等待。',
    caseResolution:
      'Clash 仅监听 127.0.0.1:7890，未在 192.168.50.100 上绑定监听套接字。操作系统内核收到 SYN 后立刻回复 TCP RST，客户端马上报 Connection Refused。',
    interactiveLab: {
      mode: 'clash',
      guidedLabId: 'lab-clash-allow-lan',
      knowledgeTopicId: 'allow-lan-principle',
      label: '去实验：观察 Allow LAN 开关与 TCP RST',
    },
    probingQuestions: [
      '如果网络防火墙直接丢弃 SYN 包，和目标端口未监听回复 TCP RST，客户端的报错表现和耗时有什么区别？',
      '为什么说在代理转发场景里，TCP 粘包/拆包问题要求协议（如 SOCKS5/VLESS）在头部携带目标地址长度信息？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为代理服务器是“把客户端的原始 TCP 包原封不动透传到谷歌”。',
        correction: 'HTTP/SOCKS5/TUN 代理都是【终结左侧 TCP 连接、另起一条右侧 TCP 连接】的背靠背双连接模型！',
      },
    ],
    assessmentTask:
      '请独立解释：当浏览器通过本地代理访问网站时，实际上存在几条独立的 TCP 连接？如果远端服务器发送 FIN，代理内核应该如何处理两侧连接关闭避免 goroutine 泄漏？',
    diagramOrTracePrompt: '画出 Browser <---TCP #1---> Local Proxy <---TCP #2---> Remote Server 的握手与数据双向转发时序图。',
  },
  {
    id: 'ip-routing',
    stageId: 1,
    title: 'IP 路由表与最长前缀匹配 (LPM)',
    shortTitle: 'IP 路由',
    prerequisites: ['tcp-ip'],
    graphCol: 1,
    graphRow: 1,
    learningGoals: [
      '能够手工用二进制掩码计算目标 IP 命中路由表中的哪一条规则',
      '彻底掌握两级仲裁铁律：先比子网前缀长度（/24 > /1 > /0），前缀相同再比跃点数 Metric',
      '能够独立排查双网卡“断 Wi-Fi 后外网流量泄漏进内网”和“10.0.0.5 跨网段静态路由”问题',
    ],
    conceptSummary:
      '操作系统内核每次发包前都会查一张路由表（Windows `route print` / Linux `ip route`）。它不是按行号从上往下匹配，而是找出所有包含目标 IP 的条目，按“前缀长度最长优先、跃点数 Metric 最小次之”选出唯一出口网卡与下一跳网关。',
    analogy:
      '就像快递分拣优先看“具体到门牌号 (/24)”，找不到再看“半个中国 (/1)”，最后实在找不到才扔进“全国兜底总仓 (/0)”。门牌号永远赢过总仓，不管总仓运费多便宜！',
    mechanismSteps: [
      '计算 `(targetIP & netmask) === (route.dest & netmask)` 筛选出所有候选路由。',
      '按前缀长度 `prefixLength` 降序排列：`/32 > /24 > /16 > /1 > /0`。',
      '仅当多条候选路由前缀长度完全相同时，才比较跃点数 `Metric`（值越小优先级越高）。',
      '如果无任何路由匹配（例如 Wi-Fi 断开且内网有线网卡留空了默认网关），内核直接返回不可达，彻底杜绝外网流量泄漏到内网！',
    ],
    sourceCodeModule: 'Windows TCPIP.SYS · GetBestRoute2 / LPM 算法',
    sourceCodeSnippet: `// 最长前缀匹配两级排序核心逻辑
matched.sort((a, b) => {
  if (b.prefix !== a.prefix) return b.prefix - a.prefix; // 1. 前缀长度绝对优先
  return a.metric - b.metric;                            // 2. 前缀相等比 Metric
});`,
    docs: [
      {
        title: 'RFC 4632: Classless Inter-Domain Routing (CIDR)',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc4632',
        whyRead: '理解子网前缀长度与最长前缀匹配数学基础的权威标准。',
      },
      {
        title: 'Windows route command documentation',
        source: 'Microsoft Learn',
        url: 'https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/route_ws2008',
        whyRead: '查阅真实 `route print` 与 `route -p add` 永久静态路由参数。',
      },
    ],
    caseTitle: '双网卡电脑：为什么内网网卡绝对不能填默认网关？',
    caseScenario:
      '笔记本用 Wi-Fi 上公网，插网线连纯净家庭内网 NAS。一旦误填了有线网卡默认网关 192.168.50.1，当 Wi-Fi 突然断开时，访问百度的公网请求会发生什么？',
    caseResolution:
      '误填内网默认网关会生成第二条 0.0.0.0/0 路由。Wi-Fi 断开后这条危险兜底路由立刻接管全部公网流量，导致外网包倒灌进纯净内网。正确做法是留空默认网关，仅对跨网段子网（如 10.0.0.0/24）添加永久静态路由。',
    interactiveLab: {
      mode: 'dual-nic',
      guidedLabId: 'lab-dual-leak',
      knowledgeTopicId: 'lpm-principle',
      label: '去双网卡实验室实操：触发断网泄漏与 LPM 追踪',
    },
    probingQuestions: [
      '路由表里同时存在 `192.168.50.0/24 (Metric=281)` 和 `0.0.0.0/0 (Metric=25)`，发往 `192.168.50.10` 会走哪条？为什么 Metric 25 反而输了？',
      '如果不填内网默认网关，笔记本连 192.168.50.10（同网段 NAS）和 10.0.0.5（内网子网）分别会发生什么？怎么安全解决 10.0.0.5？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为路由表像防火墙或 Clash 规则一样“从第一行往下谁先匹配就用谁”，或者以为 Metric 小就一定赢。',
        correction: 'OS 路由表严格执行最长前缀匹配 (LPM)，前缀长度权重绝对高于跃点数 Metric！',
      },
    ],
    assessmentTask:
      '假设你同时拥有 Wi-Fi (192.168.1.105/24, GW 192.168.1.1, Metric 25) 和纯内网有线网卡 (192.168.50.100/24)。请设计一套既保证内网绝对纯净防泄漏、又能访问 192.168.50.10 和 10.0.0.5 的路由配置方案，并用最长前缀匹配逐一证明每个目标 IP 的走向。',
    diagramOrTracePrompt: '列出最终 `route print` 关键 4 条路由，并标出访问 baidu.com、192.168.50.10、10.0.0.5 各自命中的路由与原因。',
  },
  {
    id: 'nat-ics',
    stageId: 1,
    title: 'NAT、双网卡默认隔离与 IP 转发',
    shortTitle: 'NAT 与隔离',
    prerequisites: ['ip-routing'],
    graphCol: 1,
    graphRow: 2,
    learningGoals: [
      '理解终端主机 (Host) 与路由器 (Router) 在内核转发开关 (`IPEnableRouter` / `ip_forward`) 上的本质区别',
      '解释为什么插了两张网卡的 Windows 笔记本默认不会把内网 NAS 的流量转发到 Wi-Fi 外网',
      '理解开启 ICS (Internet 连接共享) 或网桥后发生了什么安全边界变化',
    ],
    conceptSummary:
      '收到目标 IP 不是本机的包时，普通操作系统默认直接丢弃（关闭 IP Forwarding），因此双网卡主机天然是一道隔离墙。只有开启 ICS（带 SNAT 的路由转发）或二层网桥，主机才会变成路由器/交换机打通内外网。',
    analogy:
      '你的电脑同时有前门（Wi-Fi）和后门（内网），但门卫规定“不是寄给本人的快递一律拒收”。除非你主动打开 ICS“代收代寄服务”，否则后门的邻居绝不可能借你的前门寄快递。',
    mechanismSteps: [
      '网卡收到数据帧解封装后检查 `dstIP` 是否属于本机任意接口。',
      '若非本机 IP，内核检查 `IPEnableRouter` (Windows) 或 `net.ipv4.ip_forward` (Linux)。',
      '默认为 0 → 直接丢弃包，内网设备无法借道外网。',
      '若开启 ICS → 内核执行源地址转换 (SNAT) 把 NAS 源 IP 改写为笔记本 Wi-Fi IP 并查表转发，内外网隔离墙被打破。',
    ],
    docs: [
      {
        title: 'Linux Kernel IP Sysctl: ip_forward',
        source: 'Linux Kernel Docs',
        url: 'https://docs.kernel.org/networking/ip-sysctl.html',
        whyRead: '了解内核级 IPv4 转发开关的官方语义。',
      },
    ],
    caseTitle: '家庭 NAS 把默认网关指向你的双网卡笔记本，它能蹭网上外网吗？',
    caseScenario:
      'NAS (192.168.50.10) 尝试 ping 110.242.68.66，下一跳指向双网卡笔记本 (192.168.50.100)。',
    caseResolution:
      '默认情况下笔记本直接丢弃该包，NAS 无法上网；只有开启 ICS 或网桥后数据包才会被转发出去。',
    interactiveLab: {
      mode: 'dual-nic',
      guidedLabId: 'lab-dual-ics',
      knowledgeTopicId: 'ics-isolation',
      label: '去双网卡实验室实操：测试 NAS 穿透与 ICS 开关',
    },
    probingQuestions: [
      '“电脑连了两张网”和“电脑变成了路由器”之间，内核里差了哪一个关键判断？',
      '如果开启了 ICS 让 NAS 借 Wi-Fi 上网，为什么笔记本还必须做 SNAT（改写源 IP）而不是原样把 `Src=192.168.50.10` 发给外网路由器？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为只要一台电脑同时连了 Wi-Fi 和内网网线，两张网就自动互通了。',
        correction: '操作系统默认关闭 IP 转发，两张网卡默认严格隔离，不会替别的设备转发流量。',
      },
    ],
    assessmentTask:
      '请完整解释当 NAS (192.168.50.10) 发往公网的数据包到达双网卡笔记本后，内核在“默认关闭转发”与“开启 ICS”两种状态下分别执行的处理步骤，并说明 SNAT 在回包路径上的必要性。',
    diagramOrTracePrompt: '画出 NAS -> Eth -> [Kernel Forwarding Gate + SNAT] -> Wi-Fi -> Router 的源/目 IP 改写过程。',
  },
  {
    id: 'ipv6-global-unicast',
    stageId: 1,
    title: 'IPv6 128 位地址、40 字节定长首部与去 NAT 端到端路由',
    shortTitle: 'IPv6 与去 NAT',
    prerequisites: ['tcp-ip'],
    graphCol: 1,
    graphRow: 0,
    learningGoals: [
      '掌握 IPv6 40 字节定长首部与 IPv4 20 字节首部的三大核心结构差异（0x86DD、Hop Limit、废除 L3 校验和）',
      '理解家庭设备如何通过 SLAAC / DHCPv6-PD 直接分得 2000::/3 全球唯一公网单播 IPv6 地址',
      '能讲清为什么 IPv6 经过家庭路由器时不需要 SNAT，且配合防火墙放行即可省去内网穿透',
    ],
    conceptSummary:
      'IPv6 将地址从 32 位扩展到 128 位（约 3.4×10³⁸ 个地址），让家里每台电脑和 NAS 都能直接拥有全球可路由的公网 IPv6。它用 40 字节定长首部取代 IPv4 可变首部、用 ICMPv6 NDP 取代 ARP 广播、并彻底取消 L3 首部校验和，使骨干路由器仅需将 Hop Limit 减 1 即可高速转发，实现真正的端到端零 NAT 通信。',
    analogy:
      'IPv4 地址紧缺，整栋小区只能共用一个大门口收发室（NAT）靠分机号转寄；IPv6 给地球上每一粒沙子都发了全球唯一门牌号，快递员直接按 128 位地址送到你书房电脑门口，不再需要收发室改写寄件人！',
    mechanismSteps: [
      '运营商通过 DHCPv6-PD 给家庭路由器下发一个 `/56` 或 `/60` 公网 IPv6 前缀，路由器再通过 RA/SLAAC 给书房电脑分配全球单播地址（如 `240b:10:8a40:100::105`）。',
      '电脑发送数据包时，L2 以太网帧的 EtherType 写入 `0x86DD`（IPv4 为 `0x0800`），并通过 ICMPv6 NDP 获取网关 MAC。',
      '家庭主路由查 128 位 IPv6 路由表，不做任何 SNAT/PAT 地址转换，仅把 Hop Limit 减 1（无需重算 L3 校验和！）后直发运营商。',
      '目标服务器直接看到你电脑的真实公网 IPv6；若在家庭路由防火墙放行对应入站端口，公网设备可直接访问家里 NAS。',
    ],
    docs: [
      {
        title: 'RFC 8200: Internet Protocol, Version 6 (IPv6) Specification',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc8200',
        whyRead: 'IPv6 定长 40 字节首部、Hop Limit 与取消 L3 校验和的权威标准规范。',
      },
    ],
    caseTitle: '为什么家里开启 IPv6 后，在 3D 实验室里过主路由器时源 IP 纹丝不动？',
    caseScenario:
      '书房电脑持有全球单播地址 `240b:10:8a40:100::105` 访问 `ipv6.google.com`。',
    caseResolution:
      '因为全球 IPv6 地址充足且全局唯一可路由，家庭主路由只做纯三层转发 + 状态防火墙检查，完全不需要做 SNAT 伪装。',
    probingQuestions: [
      '为什么 IPv6 敢把 IPv4 里的 L3 首部校验和（RFC 1071）彻底删掉？这给核心路由器带来了什么好处？',
      '家里电脑拿到公网 IPv6 后，是不是就等于完全暴露在公网没有安全防护了？（提示：区分 NAT 与有状态防火墙）',
    ],
    commonMisconceptions: [
      {
        misconception: '以为没有 NAT 的 IPv6 就一定不安全，或者以为 IPv6 还是靠 ARP 广播找网关 MAC。',
        correction: '保护内网安全的是路由器的「有状态防火墙（默认拦截外部主动入站）」而非 NAT；另外 IPv6 已彻底取消 ARP 广播，改用基于 ICMPv6 组播的 NDP 邻居发现协议。',
      },
    ],
    assessmentTask:
      '请对比 IPv4 (20B) 与 IPv6 (40B) 首部字节结构差异，解释 EtherType 0x86DD、Hop Limit、废除 L3 校验和以及去 NAT 对端到端通信与内网直连的意义。',
    diagramOrTracePrompt: '画出 IPv6 40 字节固定首部字段布局，并标注 PC -> Router (无 NAT) -> Server 的源/目地址变化。',
  },
  {
    id: 'nat-pat-cgnat',
    stageId: 1,
    title: 'NAT / PAT 端口地址转换、双层 CGNAT 与四种 NAT 类型',
    shortTitle: 'NAT 与 CGNAT',
    prerequisites: ['ip-routing', 'nat-ics'],
    graphCol: 2,
    graphRow: 0,
    learningGoals: [
      '分清 SNAT、DNAT、PAT (NAPT 端口复用) 与 Conntrack 五元组状态映射表的完整工作流程',
      '认出运营商级大内网 CGNAT 网段 (`100.64.0.0/10`, RFC 6598)，理解 NAT444 双层地址转换',
      '区分 Full-Cone、Restricted Cone、Port-Restricted Cone 与 Symmetric 对称型 NAT 对游戏联机与 P2P 的影响',
    ],
    conceptSummary:
      '为了延缓 IPv4 地址枯竭，家庭路由器使用 PAT（同时改写源 IP 与源端口）让多台内网设备共享 1 个 WAN IP；而运营商在局端又叠加了一层 CGNAT（给家庭路由下发 `100.64.x.x` 私有地址，再把几百户复用到同一个公网 IPv4），形成双层 NAT (NAT444)。只有内网先主动出站写下 Conntrack 映射，回包才能通过 DNAT 进来。',
    analogy:
      '家里路由像公司前台（把员工分机转成公司总机号码），运营商 CGNAT 像整栋写字楼的统一总机（把几十家公司再合成一个对外电话）；外人只打总机号不报登记过的回拨分机，前台根本不知道转给谁。',
    mechanismSteps: [
      '内网电脑 `192.168.1.105:54218` 发包出网，抵达家庭主路由。',
      '第一层 PAT：主路由将源地址改写为 WAN 口 CGNAT 地址 `100.64.12.88:38412`，登记 Conntrack 映射表 #1，TTL 减 1 并重算 RFC 1071 校验和。',
      '第二层 CGNAT：运营商 BNG 将 `100.64.12.88:38412` 再次改写为共享公网 `126.158.42.19:61042`，登记映射表 #2 并重算校验和。',
      '回包到达 `126.158.42.19:61042` 时，依次命中 CGNAT 与家庭路由的反向状态表执行 DNAT，精准还原回 `192.168.1.105:54218`；未经出站登记的陌生入站包会被直接丢弃！',
    ],
    docs: [
      {
        title: 'RFC 6598: IANA-Reserved IPv4 Prefix for Shared Address Space (100.64.0.0/10)',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc6598',
        whyRead: '认识运营商级 CGNAT 专用保留网段，学会一眼判断自家宽带是否为真公网 IP。',
      },
    ],
    caseTitle: '路由器后台显示 WAN IP 是 `100.64.12.88`，为什么配了端口转发外面还是连不上家里 NAS？',
    caseScenario:
      '你在家用 OpenWrt 上配好了 8080 端口转发给 NAS，但在外用手机访问却始终超时。',
    caseResolution:
      '`100.64.0.0/10` 是运营商 CGNAT 私有地址，你的宽带处于双层 NAT (NAT444) 之下！你在家里路由器开的端口转发只能穿过第一层家庭 NAT，外部流量在运营商第二层 CGNAT 就被直接拦截了。',
    probingQuestions: [
      '为什么说我们日常家庭路由器做的严格来说叫 PAT (NAPT) 而不是纯一对一 SNAT？如果只改 IP 不改源端口会发生什么冲突？',
      '为什么遇到 Symmetric（对称型）NAT 时，传统的 STUN P2P 打洞往往会失败？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为只要路由器 WAN 口不是 `192.168.x.x` 就一定是独立公网 IP。',
        correction: '`100.64.0.0/10` (RFC 6598) 与 `10.0.0.0/8` 同样是运营商大内网 CGNAT 地址，只有与公网测速网站查到的 IP 完全一致才是真公网 IPv4。',
      },
    ],
    assessmentTask:
      '请写出数据包从 `192.168.1.105:54218` 经过家庭主路由 PAT 与运营商 CGNAT 抵达公网服务器的两次五元组改写过程，并解释回程 DNAT 如何还原以及外部主动连接为何失败。',
    diagramOrTracePrompt: '画出 NAT444 双层转换表：LAN(192.168.1.105:54218) <-> CGNAT WAN(100.64.12.88:38412) <-> Public(126.158.42.19:61042)。',
  },
  {
    id: 'nat-traversal-frp-stun',
    stageId: 1,
    title: '内网穿透原理：FRP 反向隧道、STUN UDP 打洞与 IPv6 直连对比',
    shortTitle: '内网穿透原理',
    prerequisites: ['nat-pat-cgnat', 'ipv6-global-unicast'],
    graphCol: 2,
    graphRow: 1,
    learningGoals: [
      '吃透 FRP / Cloudflare Tunnel 反向代理穿透的“内网主动出站建长连接 + 公网复用隧道反向回推”机制',
      '理解 STUN + UDP Hole Punching (Tailscale / ZeroTier / WebRTC) 如何借助公网协调服务器实现 P2P 直连打洞',
      '能在工程实战中准确选型：有公网 IPv6 直连 vs P2P 打洞 (STUN/ICE) vs 中转隧道 (FRP/DERP/TURN)',
    ],
    conceptSummary:
      '内网穿透的本质不是“强行砸穿防火墙”，而是巧妙利用 NAT 允许内网主动出站的规则：要么由内网机器主动连向公网中转 VPS 建立持久反向隧道（FRP / Cloudflare Tunnel / Tailscale DERP，穿透率 100% 但吃中转带宽），要么双方先向公网 STUN 报备外网 IP:端口并同时互发 UDP 包在各自 NAT 打出合法状态洞（P2P 打洞，低延迟不走中转，但受限于对称型 NAT）。',
    analogy:
      '房子反锁了外人进不来（双层 NAT），但屋里的人可以随时往外打电话（出站连接）。FRP 就是屋里 NAS 主动打给公网接线员保持不断线，外面的人打给接线员就能通过这根已经接通的电话线和屋里 NAS 实时对话！',
    mechanismSteps: [
      '阶段 1（内网主动出站打通状态表）：家庭 NAS 运行 `frpc` 主动发起 TCP 长连接到公网 VPS `frps (45.77.120.88:7000)`，沿途在家庭 NAT 与运营商 CGNAT 留下合法的双向 Conntrack 映射。',
      '阶段 2（公网请求复用隧道回流）：外部用户访问公网 `45.77.120.88:8080`，`frps` 将数据封装进已建好的长连接反向发回东京。',
      '阶段 3（逐级反向 DNAT 入户）：回流包命中运营商 CGNAT 映射 #2 与家庭主路由映射 #1，被合法放行并 DNAT 还原送达内网 NAS (`192.168.50.10`)，`frpc` 解封装交给本地 Web/SMB 服务。',
      '对比方案：若两边 NAT 非对称型，Tailscale/WebRTC 会通过 STUN 交换公网端口后同时互发 UDP 探测包实现 P2P 直连打洞；若有公网 IPv6 + 防火墙放行端口，则连打洞和中转都不需要！',
    ],
    docs: [
      {
        title: 'Tailscale Blog: How NAT Traversal Works (STUN, Hole Punching & DERP)',
        source: 'Tailscale Engineering',
        url: 'https://tailscale.com/blog/how-nat-traversal-works',
        whyRead: '全网最透彻的 NAT 穿透工程指南，从防火墙状态表一路讲到打洞与中继。',
      },
    ],
    caseTitle: '没有公网 IPv4、宽带又在运营商 CGNAT 后面，怎么稳定远程访问家里 NAS？',
    caseScenario:
      '家里 NAS 位于 `192.168.50.10`，上游经过 OpenWrt + 运营商 CGNAT 两级 NAT，人在公司想高速访问家里服务。',
    caseResolution:
      '首选检查双端是否有公网 IPv6（放行防火墙后直连满速）；其次使用 Tailscale/ZeroTier 尝试 STUN UDP 打洞 P2P 直连（打不通时自动降级 DERP 中继）；若需暴露公开网页服务则部署 FRP 或 Cloudflare Tunnel 反向隧道穿透。',
    probingQuestions: [
      '在 FRP 内网穿透过程中，为什么家庭路由器和运营商 CGNAT 不会拦截 `frps` 发回来的外部用户请求？',
      'FRP 反向代理穿透、STUN UDP 打洞与 IPv6 直连这三种方案，各自在延迟、带宽成本和穿透成功率上有什么权衡？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为内网穿透是利用了路由器漏洞把防火墙攻破了。',
        correction: '所有正规内网穿透（FRP、Cloudflare Tunnel、Tailscale、WebRTC）都完全遵守 NAT 状态机规则——本质是“内网主动出站建立 Conntrack 映射，再复用该合法双向通道回传数据”。',
      },
    ],
    assessmentTask:
      '请分阶段写出 FRP 内网穿透穿越「家庭 NAT + 运营商 CGNAT」访问内网 NAS 的完整数据包路径（含两次 SNAT 建连与两次反向 DNAT 回流），并与 STUN UDP 打洞和 IPv6 直连做工程对比。',
    diagramOrTracePrompt: '画出 Phase 1 (NAS frpc -> NAT1 -> CGNAT -> VPS frps 建隧道) 与 Phase 2 (外部用户 -> frps -> 反向 DNAT -> NAS) 的双向时序图。',
  },

  // ===================== 阶段 2：网络代理技术 =====================
  {
    id: 'http-proxy',
    stageId: 2,
    title: 'HTTP 代理与 HTTPS CONNECT 隧道',
    shortTitle: 'HTTP 代理',
    prerequisites: ['tcp'],
    graphCol: 0,
    graphRow: 2,
    learningGoals: [
      '区分普通明文 HTTP 代理（改写绝对 URI）与 HTTPS 代理（`CONNECT host:443` 隧道）的本质区别',
      '解释为什么开启 HTTP 代理访问 HTTPS 网站时，代理服务器看不到你的加密网页内容却能看到目标域名',
      '知道 Clash Mixed Port 如何通过首字节识别 HTTP 代理请求',
    ],
    conceptSummary:
      '访问明文 HTTP 时，浏览器直接把完整 URL 发给代理；访问 HTTPS 时，浏览器先发一条 `CONNECT google.com:443 HTTP/1.1` 请求代理打通一条 TCP 隧道，代理回复 `200 Connection Established` 后，浏览器就在这条隧道里直接与目标服务器完成端到端 TLS 握手。',
    analogy:
      '普通 HTTP 代理像把明信片交给代办员念出来再去买；HTTPS CONNECT 则是让代办员帮你接通一根加密专线电话，接通后你直接和对方用暗语通话，代办员只知道你拨了谁的号码，听不懂通话内容。',
    mechanismSteps: [
      '浏览器连上 127.0.0.1:7890，发送 `CONNECT google.com:443 HTTP/1.1`。',
      '代理拿到目标域名 `google.com` 和端口 `443`，此时无需做本地 DNS 解析就能直接送入规则引擎！',
      '代理解析出站策略并打通到远端目标/节点的连接后，向浏览器回复 `HTTP/1.1 200 Connection Established`。',
      '此后代理彻底退化为透明 TCP 字节流转发器，不再解析里面的 TLS 密文。',
    ],
    docs: [
      {
        title: 'RFC 9110 Section 9.3.6: HTTP CONNECT Method',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc9110#section-9.3.6',
        whyRead: 'HTTPS 代理隧道建立的标准协议定义。',
      },
    ],
    caseTitle: '为什么系统代理模式下访问 google.com 居然天然自带域名？',
    caseScenario:
      '在系统代理模式下，浏览器甚至还没在本地查 google.com 的 IP，Clash 的日志里就已经显示出了 `Host: google.com:443`。',
    caseResolution:
      '因为浏览器在 HTTP CONNECT 请求行里直接把域名字符串发给了 Clash，把域名解析的责任委托给了代理服务器（远程解析），天然避免本地 DNS 污染！',
    probingQuestions: [
      'HTTP 代理能转发非 TCP 的 UDP 游戏流量吗？为什么？',
      '在 `CONNECT google.com:443` 收到 `200 Connection Established` 之后，TLS 握手是在“浏览器与本地 Clash 之间”还是“浏览器与谷歌服务器之间”进行的？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为开 HTTP 代理就会把 HTTPS 解密成明文，或者浏览器必须先自己解析 IP 才能发给代理。',
        correction: 'HTTP CONNECT 隧道不解密 TLS，而且浏览器直接发送域名字符串给代理，根本无需先在本地解析 IP。',
      },
    ],
    assessmentTask:
      '请写出浏览器通过本地 127.0.0.1:7890 访问 https://github.com 时的完整交互步骤（包括 CONNECT 报文、200 响应、TLS 握手位置及双向转发），并指出 HTTP 代理的协议局限性。',
    diagramOrTracePrompt: '写出 Browser <-> 127.0.0.1:7890 <-> Target 的报文交互时序（标出明文 CONNECT 与密文 TLS 的分界点）。',
  },
  {
    id: 'socks5',
    stageId: 2,
    title: 'SOCKS5 协议握手与 UDP Associate',
    shortTitle: 'SOCKS5',
    prerequisites: ['tcp'],
    graphCol: 0,
    graphRow: 3,
    learningGoals: [
      '记住 SOCKS5 首字节版本号 `0x05` 以及协商认证 -> 发送请求（ATYP=IPv4/Domain/IPv6）的二进制格式',
      '理解 SOCKS5 相比 HTTP 代理的优势：协议无关（可代理任意 TCP 协议）且支持 `UDP ASSOCIATE`',
      '解释 Clash Mixed Port 为什么只偷看 1 个字节就能无损区分 SOCKS5 和 HTTP',
    ],
    conceptSummary:
      'SOCKS5 是一种轻量级的二进制通用代理协议。它不关心里面跑的是 HTTP、SSH 还是数据库协议，只通过两次简短二进制握手把目标地址（支持域名 ATYP=0x03、IPv4 0x01、IPv6 0x04）告诉代理，之后立刻切换为原始字节流转发，并支持 UDP 转发。',
    analogy:
      'HTTP 代理只认“信件格式”，而 SOCKS5 是通用的“集装箱货运协议”：只问你箱子寄去哪（域名/IP+端口），不管箱子里装的是网页、SSH 终端还是游戏 UDP 数据包。',
    mechanismSteps: [
      '阶段 1（认证协商）：客户端发 `0x05 <NMETHODS> <METHODS...>`，服务端回 `0x05 0x00`（无需认证）。',
      '阶段 2（建立请求）：客户端发 `0x05 <CMD: 0x01 CONNECT / 0x03 UDP ASSOCIATE> 0x00 <ATYP> <DST.ADDR> <DST.PORT>`。',
      '其中 `ATYP = 0x03` 表示携带原始域名字符串（由代理端决定何时解析），类似于 `curl --socks5-hostname`。',
      '阶段 3（数据透传）：代理回成功响应后，连接直接进入纯字节流 Relay。',
    ],
    docs: [
      {
        title: 'RFC 1928: SOCKS Protocol Version 5',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc1928',
        whyRead: '总共只有几页纸，是必读的最精炼网络协议 RFC 之一。',
      },
    ],
    caseTitle: '`curl --socks5` 与 `curl --socks5-hostname` 的致命差异',
    caseScenario:
      '命令行执行 `curl --socks5 127.0.0.1:7890 https://google.com` 时竟然触发了本地 DNS 解析，而 `--socks5-hostname` 却没有。',
    caseResolution:
      '`--socks5` 会先在本地查 DNS 把 IP 放进 ATYP=0x01 发给代理（易受本地污染）；`--socks5-hostname` 直接把域名放进 ATYP=0x03 发给代理，交由远端解析！',
    probingQuestions: [
      'SOCKS5 请求头里 `ATYP=0x01` 和 `ATYP=0x03` 分别代表什么？在防 DNS 污染场景下为什么强烈希望客户端发 `0x03`？',
      'SOCKS5 的 `UDP ASSOCIATE` 是如何工作的？为什么它依然需要保持一条 TCP 控制连接不断开？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 SOCKS5 协议本身带高强度加密，可以直接在公网上裸奔翻墙。',
        correction: '标准 RFC 1928 SOCKS5 是完全明文协议！它只适合跑在本地 `127.0.0.1` 或可信内网，跨公网必须交给 Trojan/VLESS/SS 等加密协议。',
      },
    ],
    assessmentTask:
      '请不看资料写出 SOCKS5 CONNECT 请求的二进制握手流程（包括版本号、ATYP 字段差异），并解释为什么 SOCKS5 不能直接替代 Trojan/VLESS 用于公网传输。',
    diagramOrTracePrompt: '画出 SOCKS5 两次握手帧结构（0x05 开头）以及与 HTTP 代理首字节的分流判断图。',
  },
  {
    id: 'sys-proxy-vs-tun',
    stageId: 2,
    title: '系统代理 vs TUN 透明接管架构对比',
    shortTitle: '系统代理 vs TUN',
    prerequisites: ['http-proxy', 'socks5', 'ip-routing'],
    graphCol: 1,
    graphRow: 3,
    learningGoals: [
      '从分层、权限需求、路由表变更、协议支持（TCP/UDP）和进程覆盖范围五个维度对比系统代理与 TUN',
      '彻底理解为什么开启系统代理后浏览器能代理，而 Game.exe / git / curl 经常直接绕过',
      '明白两种入口在进入 Clash Tunnel 核心之后如何殊途同归',
    ],
    conceptSummary:
      '系统代理是应用层“君子协定”（只写注册表 `ProxyServer=127.0.0.1:7890`，不改路由表），不读注册表的游戏和 CLI 工具直接绕过；TUN 虚拟网卡是三层内核“强制闸机”（改系统路由表吸走全部 IP 包），覆盖所有进程和 UDP，但需要管理员权限与用户态协议栈开销。',
    analogy:
      '系统代理是在门口贴告示请大家把信投到 7890 信箱；TUN 则是直接把小区大门改造成安检通道，所有出门的包裹无论谁寄的都必须经过分拣。',
    mechanismSteps: [
      '系统代理：修改 OS 代理设置，仅支持读取系统代理的软件主动建立到 `:7890` 的 TCP 连接，原生保留域名。',
      'TUN 模式：创建虚拟三层网卡并注入路由，内核强行将所有进程发出的 L3 IP 包导入 Clash；因为 L3 包头里只有 IP 没有域名，所以必须配合 Fake-IP 或流量嗅探 (Sniffing) 还原域名！',
    ],
    docs: [
      {
        title: 'Mihomo Docs: Inbound & TUN Configuration',
        source: 'MetaCubeX Official Docs',
        url: 'https://wiki.metacubex.one/config/inbound/tun/',
        whyRead: '官方说明 TUN stack、auto-route 与 dns-hijack 的工作原理。',
      },
    ],
    caseTitle: '开启系统代理后，为什么 Game.exe 连 8.8.8.8 彻底绕过了 Clash？',
    caseScenario:
      '在模式二实验室把入站切到“系统代理”，点击发送 Game.exe (8.8.8.8)，数据包完全不经过 Clash。',
    caseResolution:
      '系统路由表未被修改，Game.exe 也不读 Windows 代理注册表，它的包直接走默认路由 0.0.0.0/0 经物理网卡裸连出去了。切到 TUN 模式后 0.0.0.0/1 立刻捕获它！',
    interactiveLab: {
      mode: 'clash',
      guidedLabId: 'lab-clash-game-bypass',
      knowledgeTopicId: 'system-proxy-vs-tun',
      label: '去 Clash 实验室对比：系统代理绕过 vs TUN 接管',
    },
    probingQuestions: [
      '为什么系统代理模式几乎不需要担心“丢失域名”，而 TUN 模式下如果不开 Fake-IP 往往只能看到目标 IP？',
      '在什么工程场景下，即便 TUN 覆盖面更广，开发者有时依然会优先选择系统代理或手动 SOCKS5？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为必须同时打开“系统代理”和“TUN 模式”才能让浏览器和游戏都正常代理。',
        correction: '打开 TUN 后所有流量已由 L3 路由表统一接管，关闭系统代理反而能避免部分软件双重代理或环境变量冲突。',
      },
    ],
    assessmentTask:
      '请从操作系统层次、是否修改路由表、域名获取方式、UDP 支持和性能开销五个角度，系统比较“系统代理 (:7890)”与“TUN 模式”，并解释为什么 TUN 必须依赖 DNS 劫持或 Sniffing。',
    diagramOrTracePrompt: '并排画出 Chrome 和 Game.exe 在“系统代理”与“TUN 模式”下两条截然不同的数据包路径图。',
  },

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

  // ===================== 阶段 4：DNS 系统 =====================
  {
    id: 'dns-basics',
    stageId: 4,
    title: 'DNS 递归解析、污染与 DNS 泄露',
    shortTitle: 'DNS',
    prerequisites: ['tcp-ip'],
    graphCol: 3,
    graphRow: 1,
    learningGoals: [
      '讲清本地 Stub Resolver -> 递归 DNS (223.5.5.5) -> 根/TLD/权威服务器的完整解析流程',
      '区分 DNS 劫持/污染（返回伪造 IP）与 DNS 泄露（本地运营商看到你查询的海外域名）',
      '理解为什么代理体系里“国内域名本地解析拿最近 CDN、海外域名远端解析防污染”是核心分流目标',
    ],
    conceptSummary:
      '浏览器在发任何 TCP/UDP 包之前，必须先把域名翻译成 IP。传统 UDP:53 查询是明文的，极易被中间设备抢答返回假 IP（DNS 污染），且会让本地 DNS 知道你的访问意图（DNS 泄露），同时多出一次完整的网络 RTT 延迟。',
    analogy:
      '打电话前查黄页：如果本地查号台被窃听（泄露）或者给你报了个假电话（污染），你就算手里有加密专线也拨不到正确的地方。',
    mechanismSteps: [
      '应用程序调用系统 `getaddrinfo("google.com")`，向系统配置的 DNS 服务器发送 UDP:53 查询。',
      '若使用传统明文 UDP 查询海外域名，中间链路可能抢先伪造 A 记录回包（DNS 污染）。',
      '国内直连域名（如 bilibili.com）如果误用海外 DNS 解析，会拿到海外 CDN 节点导致看视频绕路卡顿。',
      '因此现代代理内核内置 DNS 分流引擎，并引入 Fake-IP 彻底重构 DNS 解析时机。',
    ],
    docs: [
      {
        title: 'RFC 1035: Domain Names — Implementation and Specification',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc1035',
        whyRead: 'DNS 报文格式、A/AAAA 记录与 TTL 机制的权威定义。',
      },
      {
        title: 'RFC 8484: DNS Queries over HTTPS (DoH)',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc8484',
        whyRead: '加密 DNS 传输的标准规范。',
      },
    ],
    caseTitle: '明明开了代理，为什么访问国内视频网站却卡成 PPT？',
    caseScenario:
      '用户把所有 DNS 查询都一股脑转发给了海外 8.8.8.8，结果访问 bilibili.com 虽然命中了 DIRECT，速度却极慢。',
    caseResolution:
      '海外 8.8.8.8 不带国内 EDNS Client Subnet，返回了海外或跨运营商的 CDN 节点 IP，导致直连绕远路。正确做法是国内域名走本地可信 DNS，海外代理域名走 Fake-IP 交由远端节点解析。',
    probingQuestions: [
      '请区分“DNS 污染”和“DNS 泄露”分别造成了什么不同后果？',
      '为什么说在代理架构下，“不要让所有域名都走海外 DNS”和“不要让海外域名走本地 DNS”同样重要？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为只要配置了 DoH (HTTPS DNS)，就不再需要 Fake-IP 了。',
        correction: 'DoH 依然需要等待一次真实远程 RTT 解析，且无法解决 TUN 层只见 IP 不见域名导致无法按域名规则分流的问题。',
      },
    ],
    assessmentTask:
      '请独立解释：在一个同时访问国内网站和海外网站的代理环境中，DNS 解析为什么会成为延迟、CDN 绕路和隐私泄露的三大根源？',
    diagramOrTracePrompt: '画出明文 UDP:53 遭遇抢答污染的时序图，以及国内/海外域名分流解析策略图。',
  },
  {
    id: 'redir-host-vs-fakeip',
    stageId: 4,
    title: 'Redir-Host 与 Fake-IP 架构对比',
    shortTitle: 'Redir-Host vs Fake-IP',
    prerequisites: ['dns-basics', 'tun-device'],
    graphCol: 3,
    graphRow: 2,
    learningGoals: [
      '准确说出 Redir-Host（真实 IP 映射反查）的工作流程与三大固有缺陷',
      '解释 Fake-IP 为什么能实现本地 0ms DNS 响应且消除“多域名共用同一 CDN IP”的映射冲突',
      '知道在哪些特殊场景下需要借助 `fake-ip-filter` 回退到真实 IP 解析',
    ],
    conceptSummary:
      '在 TUN 透明代理下，内核收到的是 L3 目标 IP。Redir-Host 先向真实上游 DNS 查真 IP 并记录 `真IP -> 域名`，但面临首包等待、本地污染和 CDN 多域名共享同 IP 冲突；Fake-IP 直接发给本机一个独一无二的保留段假 IP（198.18.0.x），0ms 响应且一对一绝不冲突！',
    analogy:
      'Redir-Host 像查完真实地址再登记，但如果两家公司共用同一栋写字楼（CDN 同 IP），保安分不清包裹是寄给 A 公司还是 B 公司；Fake-IP 给每家公司发一个专属临时号牌，瞬间认人且不用先查真地址。',
    mechanismSteps: [
      'Redir-Host：App 查域名 -> Clash 必须先发网络请求查上游真 IP -> 缓存 `RealIP -> Host` -> 返回真 IP 给 App。',
      'Redir-Host 缺陷：(1) 首包多 1 次 DNS RTT；(2) 若多个域名解析到同一 Cloudflare CDN IP，反查会覆盖错乱；(3) 容易发生本地 DNS 泄露。',
      'Fake-IP：App 查域名 -> Clash 不发外网请求，0ms 分配唯一 `198.18.0.x` -> 写入双向内存映射 -> 绝无 CDN 撞 IP，且出站按需才查真 DNS。',
      '例外处理：NTP 时间同步、局域网设备发现、部分游戏反作弊校验真实 IP，通过 `fake-ip-filter` 放行真实解析。',
    ],
    docs: [
      {
        title: 'Mihomo Docs: DNS enhanced-mode (fake-ip vs redir-host)',
        source: 'MetaCubeX Official Docs',
        url: 'https://wiki.metacubex.one/config/dns/',
        whyRead: '官方详解 fake-ip-range、fake-ip-filter 与 redir-host 机制。',
      },
    ],
    caseTitle: 'Cloudflare 托管的两个网站解析出同一个 IP，Redir-Host 为何分流错乱？',
    caseScenario:
      'a.example.com（需直连）和 b.blocked.com（需代理）背后都指向 Cloudflare 节点 104.16.1.1。',
    caseResolution:
      'Redir-Host 的 `IP -> Host` 缓存里，104.16.1.1 只能对应最后解析的那个域名，导致另一个网站命中错误规则！而 Fake-IP 会分别分配 198.18.0.11 和 198.18.0.12，彻底隔离互不干扰。',
    probingQuestions: [
      '为什么 Redir-Host 模式下，当两个不同域名解析到同一个 CDN IP 时会导致规则匹配错误？Fake-IP 是如何根治这个问题的？',
      '既然 Fake-IP 这么好，为什么 Mihomo 配置里仍然保留了 `fake-ip-filter` 白名单？请举出 2 个真实需要过滤的场景。',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 Redir-Host 只是“旧版本名字”，和 Fake-IP 原理差不多。',
        correction: '两者在 DNS 解析时机（入站前查真 IP vs 出站按需远程查）和 IP 分配方式（共享公网 IP vs 独占保留假 IP）上有根本架构差异！',
      },
    ],
    assessmentTask:
      '请从 DNS 延迟、本地泄露风险、CDN 同 IP 冲突以及兼容性（fake-ip-filter）四个方面，系统对比 Redir-Host 与 Fake-IP，并用一个具体场景说明为什么现代 Mihomo 默认推荐 Fake-IP。',
    diagramOrTracePrompt: '画出同一 Cloudflare IP 下 Redir-Host 映射覆盖冲突 vs Fake-IP 独立分配 198.18.0.x 的对比图。',
  },
  {
    id: 'fake-ip',
    stageId: 4,
    title: 'Fake-IP (198.18.0.0/16) 双向 LRU 内存映射池',
    shortTitle: 'Fake-IP',
    prerequisites: ['redir-host-vs-fakeip'],
    graphCol: 3,
    graphRow: 3,
    learningGoals: [
      '完整回答关于 Fake-IP 的核心七连问：为什么需要、与 Redir-Host 区别、映射存在哪、如何恢复域名、映射失效怎么办、如何影响规则、如何用日志/抓包验证',
      '理解 RFC 2544 保留网段 `198.18.0.0/16` 与双向 LRU Cache (`component/fakeip/pool.go`) 的实现',
      '能够通过 `nslookup` / `ping` / Clash 日志与抓包验证 Fake-IP 是否真正生效',
    ],
    conceptSummary:
      'Fake-IP 在 Mihomo 内存中维护一个线程安全的双向 LRU 映射池（默认网段 RFC 2544 保留地址 `198.18.0.0/16`，也可持久化到 `cache.db`）。收到 DNS 查询时 0ms 分配假 IP 返回给应用；连接落入 TUN 后通过 `LookBack(ip)` O(1) 找回真实域名。',
    analogy:
      '像火锅店排号小本本：你问“谷歌在哪”，前台 0ms 递给你“198.18.0.11 号牌”，在小本本写下“11 号 = google.com”。等你拿着 11 号牌走到出口时，门卫翻开小本本立刻把你还原成 google.com！',
    mechanismSteps: [
      '为何选 198.18.0.0/16：RFC 2544 专为基准测试保留，公网绝不存在，且 /16 提供 65,534 个地址不撞车。',
      '映射保存在哪：运行时保存在 `fakeip.Pool` 的双向 LRU 内存缓存中，开启 `profile.store-fake-ip: true` 时同步持久化到 `cache.db` (bbolt) 防重启丢失。',
      'DNS 劫持与签发：客户端向 DNS 发查询 -> Mihomo 拦截 -> `pool.Lookup(host)` 加互斥锁分配假 IP（TTL 通常设极短如 1 秒防应用长期缓存失效映射）。',
      '映射失效后果：若重启 Clash（未持久化）或长时间后旧假 IP 被 LRU 淘汰，应用拿着过期 198.18.0.x 发起连接时，`LookBack` 返回 miss，Mihomo 只能拒绝/丢弃该连接，应用随后重新查 DNS 即可自愈。',
      '抓包/日志验证：`nslookup google.com` 返回 `198.18.0.x`；Wireshark 抓 TUN 网卡看到目标为 `198.18.0.x`，抓物理网卡看到的是连向海外代理节点 IP 的加密流量，绝不会在物理网卡上出现 `198.18.0.x`！',
    ],
    sourceCodeModule: 'component/fakeip/pool.go',
    sourceCodeSnippet: `type Pool struct {
    mux    sync.Mutex
    ipnet  netip.Prefix      // 198.18.0.0/16
    offset netip.Addr        // 递增分配游标
    cache  *cache.LruCache   // host <-> ip 双向映射表 (可选持久化 cache.db)
}
func (p *Pool) Lookup(host string) netip.Addr { ... }
func (p *Pool) LookBack(ip netip.Addr) (string, bool) { ... }`,
    docs: [
      {
        title: 'RFC 2544 / RFC 6890: 198.18.0.0/15 Benchmarking Reserved Range',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc6890',
        whyRead: '确认 198.18.0.0/16 为何是公网不可路由的保留地址段。',
      },
    ],
    caseTitle: '重启 Clash 后浏览器正在刷新的旧网页突然报错，几秒后又好了',
    caseScenario:
      '未开启 `store-fake-ip` 时重启 Mihomo，内存映射池清空，但浏览器 DNS 缓存里还记着 `198.18.0.11`。',
    caseResolution:
      '浏览器直接向 `198.18.0.11` 发包，TUN 收到后查 `LookBack` 找不到对应域名，返回 `fakeip mapping expired` 错误。因此 Fake-IP 响应 TTL 设得很短（1s），且生产环境建议开启 `store-fake-ip: true`。',
    interactiveLab: {
      mode: 'clash',
      guidedLabId: 'lab-clash-fakeip',
      knowledgeTopicId: 'fakeip-principle',
      label: '去 Clash 实验室观察 Fake-IP 内存映射表与 pool.go 源码',
    },
    probingQuestions: [
      '为什么需要 Fake-IP？它与 Redir-Host 的根本区别是什么？',
      'Fake-IP 的映射关系保存在哪里？如果因为重启或 LRU 淘汰导致映射关系失效，连接到达内核后会发生什么？',
      '一个目标为 `198.18.0.11` 的连接到达内核后，如何恢复原始域名？它又如何影响后续规则匹配？',
      '请你设计一套用命令行工具（nslookup/ping）和抓包工具（Wireshark/tcpdump）验证 Fake-IP 正常工作的实操方案。',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 `ping google.com` 看到 `198.18.0.11` 且延迟 `<1ms` 说明代理速度快到 1ms，或者以为 198.18.0.11 会被发到公网。',
        correction: '1ms 只是本机内存 TUN 协议栈的响应；198.18.0.x 永远只活在“本机应用 ↔ 本机 TUN”之间，物理网卡上绝不会出现它！',
      },
    ],
    assessmentTask:
      '请不看任何教材，完整回答 Fake-IP 深度七连问：(1) 为什么需要它？(2) 与 Redir-Host 区别？(3) 映射存在哪？(4) 连接到达内核后如何恢复域名？(5) 映射失效会发生什么？(6) 如何影响规则匹配？(7) 如何通过日志和抓包验证？',
    diagramOrTracePrompt: '画出 App -> DNS Pool (Lookup) -> TUN (198.18.0.x) -> preHandleMetadata (LookBack + 清空 DstIP) -> Outbound (发真实域名) 全链路图。',
  },
  {
    id: 'domain-recovery',
    stageId: 4,
    title: '入站域名恢复与 Metadata.DstIP 清空机制',
    shortTitle: '域名恢复',
    prerequisites: ['fake-ip', 'tun-inbound'],
    graphCol: 3,
    graphRow: 4,
    learningGoals: [
      '理解 `tunnel/tunnel.go` 中 `preHandleMetadata` 还原 `metadata.Host` 的精确代码路径',
      '彻底搞懂最关键的一行代码：`metadata.DstIP = netip.Addr{}`（为什么恢复域名后必须立刻抹掉假 IP！）',
      '了解除 Fake-IP 外的第二条域名恢复路径：TLS SNI / HTTP Host 流量嗅探 (Sniffing)',
    ],
    conceptSummary:
      '连接从 TUN 进入 Tunnel 核心前，会经过 `preHandleMetadata` 预处理。如果 `DstIP` 落在 Fake-IP 网段，就查池子把真实域名填进 `metadata.Host`，并立刻把 `metadata.DstIP` 清空！这一步既是防止假 IP 误传出站的保险丝，也是后续 GEOIP 规则触发 DNS 解析的代码源头。',
    analogy:
      '包裹带着“11 号牌”进了分拣站，工作人员查本子把收件人改成“google.com”，并立刻把“11 号牌”撕掉扔进垃圾桶，防止后面搬运工错把 11 号牌当成真地址去寄！',
    mechanismSteps: [
      'TUN 入站携带 `DstIP = 198.18.0.11, Host = ""` 进入 `preHandleMetadata(metadata)`。',
      '`resolver.IsFakeIP(metadata.DstIP)` 命中，调用 `FindHostByIP` 还原 `metadata.Host = "google.com"`。',
      '关键动作：执行 `metadata.DstIP = netip.Addr{}` 清空假 IP，标记 `metadata.DNSMode = C.DNSFakeIP`。',
      '若目标不是 Fake-IP（例如直连纯 IP 或被 filter 放行），则可通过 Sniffing 偷看 TLS ClientHello 的 SNI 字段补全 `metadata.Host`。',
    ],
    sourceCodeModule: 'tunnel/tunnel.go (preHandleMetadata)',
    sourceCodeSnippet: `if metadata.DstIP.IsValid() && resolver.IsFakeIP(metadata.DstIP) {
    host, exist := resolver.FindHostByIP(metadata.DstIP)
    if !exist { return errors.New("fakeip mapping expired") }
    metadata.Host = host            // 还原真实域名
    metadata.DstIP = netip.Addr{}   // 关键：必须抹掉假 IP！
}`,
    docs: [
      {
        title: 'Mihomo Docs: Sniffer (TLS/HTTP/QUIC 域名嗅探)',
        source: 'MetaCubeX Official Docs',
        url: 'https://wiki.metacubex.one/config/sniff/',
        whyRead: '了解 Fake-IP 之外如何通过 TLS SNI / HTTP Host 恢复域名。',
      },
    ],
    caseTitle: '如果 `preHandleMetadata` 忘了清空 `metadata.DstIP`，会发生什么灾难？',
    caseScenario:
      '假设还原 `metadata.Host = "bilibili.com"` 后仍保留 `metadata.DstIP = 198.18.0.12`，且该连接最终命中了 `DIRECT` 规则。',
    caseResolution:
      'DIRECT 出站若误用 `DstIP` 直接拨号，就会试图从物理网卡去连一个根本不存在于公网的 `198.18.0.12`；或者 GEOIP 规则拿 `198.18.0.12` 去查国家库永远查不到 CN！',
    probingQuestions: [
      '请解释 `metadata.DstIP = netip.Addr{}` 这行代码清空假 IP 后，当连接分别命中 `PROXY` 和 `DIRECT` 时，后续是谁、在什么时候去解析真实 IP 的？',
      'Fake-IP 恢复域名和 TLS SNI Sniffing 恢复域名，在发生时机和局限性上有什么区别？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 Fake-IP 还原域名后，`metadata` 里就同时装着真域名和真 IP 了。',
        correction: '还原后 `metadata.Host` 有值，但 `metadata.DstIP` 是空的！所以此时遇到未加 `no-resolve` 的 IP/GEOIP 规则才会立刻触发本地 DNS 解析！',
      },
    ],
    assessmentTask:
      '请逐行剖析 `preHandleMetadata` 的职责，说明清空 `metadata.DstIP` 对后续规则匹配（特别是 GEOIP）和出站拨号（PROXY vs DIRECT）产生的连锁影响。',
    diagramOrTracePrompt: '画出 Metadata 结构体字段 `{Host, DstIP, DNSMode}` 在 DNS 阶段、TUN 入站、preHandleMetadata、规则匹配、出站五个时刻的取值变化表。',
  },

  // ===================== 阶段 5：Mihomo 内核架构 =====================
  {
    id: 'mihomo-inbound',
    stageId: 5,
    title: 'Mihomo 入站架构与 Mixed 端口协议嗅探',
    shortTitle: 'Mihomo 入站',
    prerequisites: ['socks5', 'http-proxy'],
    graphCol: 0,
    graphRow: 4,
    learningGoals: [
      '解释 Mihomo 的 `mixed-port: 7890` 如何通过 `BufferedConn.Peek(1)` 在单端口同时兼容 HTTP 和 SOCKS5',
      '理解 `allow-lan` 在 `listener/listener.go` 中如何控制 `127.0.0.1` vs `0.0.0.0` 监听绑定',
      '掌握入站层如何把不同协议的连接归一化为统一的 `constant.ConnContext` 投递给 Tunnel',
    ],
    conceptSummary:
      'Mihomo 的入站层（Inbound）就像机场多通道安检口：HTTP、SOCKS5、Mixed、Redir、TProxy、TUN 各自负责把外部流量接进来，提取源地址、目标域名/端口、进程信息，统一包装成 `ConnContext` 塞进无锁/缓冲通道交给核心 Tunnel。',
    analogy:
      '不管包裹是从 HTTP 窗口、SOCKS5 窗口还是 TUN 传送带进来的，前台都先按统一快递单模板填好 `Metadata`，再丢上同一条主分拣传送带。',
    mechanismSteps: [
      '`listener.go` 根据 `allow-lan` 决定监听 `127.0.0.1:7890` 或 `0.0.0.0:7890`。',
      '`mixed.go` 接受 TCP 连接后用 `NewBufferedConn` 包装，调用 `Peek(1)` 偷看首字节而不消费它。',
      '首字节等于 `0x05` 路由到 `socks.HandleSocks5`，否则路由到 `http.HandleConn`。',
      '解析出目标地址后封装 `inbound.NewSocket(conn, metadata)` 发送到 `tunnel.TCPIn()`。',
    ],
    sourceCodeModule: 'listener/mixed/mixed.go · listener/listener.go',
    sourceCodeSnippet: `bufConn := N.NewBufferedConn(conn)
head, _ := bufConn.Peek(1) // 偷看 1 字节不消耗数据流
if head[0] == socks5.Version {
    socks.HandleSocks5(bufConn, in)
} else {
    http.HandleConn(bufConn, in)
}`,
    docs: [
      {
        title: 'Mihomo GitHub Repository (listener/mixed)',
        source: 'MetaCubeX / mihomo',
        url: 'https://github.com/MetaCubeX/mihomo',
        whyRead: '直接对照阅读 `listener/mixed/mixed.go` 与 `listener/listener.go` 源码。',
      },
    ],
    caseTitle: '为什么不能直接 `conn.Read(buf[:1])` 读取首字节判断协议？',
    caseScenario:
      '如果新手在手写 Mixed Port 时直接调用 `conn.Read` 读走了第 1 个字节再把 `conn` 交给 HTTP 解析器，HTTP 代理就会全部报错。',
    caseResolution:
      '直接 `Read` 会把 `"G"` (GET) 或 `"C"` (CONNECT) 吃掉，导致下游解析器收到残缺报文 `"ONNECT ..."`！因此必须用 `bufio.Reader` / `BufferedConn` 的 `Peek(1)` 实现非破坏性偷看。',
    interactiveLab: {
      mode: 'clash',
      guidedLabId: 'lab-clash-allow-lan',
      knowledgeTopicId: 'clash-inbound',
      label: '去 Clash 实验室查看 Inbound 节点与 mixed.go 源码',
    },
    probingQuestions: [
      '为什么 `Peek(1)` 不会误判 HTTP 请求和 SOCKS5 请求？HTTP 请求的第一个字节永远不可能是 `0x05` 吗？',
      '所有入站方式最终归一化成 `constant.Metadata` 对 Mihomo 的架构解耦有什么巨大好处？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 HTTP 代理和 SOCKS5 代理需要写两套完全独立的规则引擎和出站代码。',
        correction: '它们只在入站握手的前几十行代码不同；一旦封装成 `ConnContext` 进入 `Tunnel`，后面 95% 的代码完全共享！',
      },
    ],
    assessmentTask:
      '请描述 Mihomo Mixed Port 从 `net.Listen` 到投递 `ConnContext` 的完整代码执行路径，并解释为什么必须使用 `BufferedConn.Peek(1)` 而不能直接 `Read`。',
    diagramOrTracePrompt: '画出 Mixed Port -> Peek(1) -> [0x05 SOCKS5 / Default HTTP] -> Metadata -> tunnel.TCPIn() 的调用链图。',
  },
  {
    id: 'tun-inbound',
    stageId: 5,
    title: 'TUN 入站与用户态 TCP/IP 协议栈 (sing-tun)',
    shortTitle: 'TUN 入站',
    prerequisites: ['tun-device', 'mihomo-inbound'],
    graphCol: 2,
    graphRow: 5,
    learningGoals: [
      '理解 `sing-tun` 如何把从 WinTUN 读出的 L3 原始 IP 包重组为标准的 Go `net.Conn`',
      '对比 Mihomo TUN 三种协议栈：`system`、`gvisor`、`mixed` 的原理与性能权衡',
      '了解 TUN 入站如何通过 OS 进程表反查 `ProcessName` 以支持 `PROCESS-NAME` 规则',
    ],
    conceptSummary:
      'TUN 驱动吐出的是碎片化的 L3 原始 IP 包，而 Clash 核心 Tunnel 处理的是 L4 `net.Conn` 流和 UDP PacketConn。`sing-tun` 的核心使命就是充当翻译官：内置用户态 TCP/IP 协议栈（gVisor 或 System NAT 重定向），把原始 IP 包重组为标准连接，顺便查出源进程名，然后无缝接入 Tunnel！',
    analogy:
      'WinTUN 倒进来的是散装乐高积木（IP 包），`sing-tun` 的协议栈把它们按编号拼回完整的集装箱（TCP 流），再贴上寄件人名字（如 `Game.exe`），放上和 7890 端口一模一样的分拣线。',
    mechanismSteps: [
      '从 TUN 驱动读取原始 IPv4/IPv6 包，若目标端口是 53 且命中 `dns-hijack`，直接劫持交给内置 DNS 引擎。',
      '其余 TCP/UDP 包进入 `stack`（`gvisor` 全用户态纯 Go 实现，兼容性好；`system` 借助 OS 协议栈转发，高吞吐低 CPU；`mixed` 则是 TCP 走 system、UDP 走 gvisor）。',
      '协议栈完成本地 TCP 握手响应（向本机 App 回 SYN-ACK），产出一条标准的 `net.Conn`。',
      '查询 OS 套接字表（Windows `GetExtendedTcpTable` / Linux netlink）获取 `ProcessName`，封装 `Metadata{Type: C.TUN}` 送入 Tunnel！',
    ],
    sourceCodeModule: 'listener/sing_tun/server.go',
    sourceCodeSnippet: `func (l *Listener) NewConnection(ctx context.Context, conn net.Conn, meta M.Metadata) error {
    cMeta := &C.Metadata{NetWork: C.TCP, Type: C.TUN, DstIP: meta.Destination.Addr}
    l.tcpIn <- inbound.NewSocket(conn, cMeta) // 与 Mixed Port 汇合进同一条管道！
    return nil
}`,
    docs: [
      {
        title: 'Mihomo Docs: TUN Stack (system / gvisor / mixed)',
        source: 'MetaCubeX Official Docs',
        url: 'https://wiki.metacubex.one/config/inbound/tun/#stack',
        whyRead: '理解不同 TUN 协议栈在吞吐量、内存与兼容性上的官方对比。',
      },
    ],
    caseTitle: '开启 TUN 模式后，为何连海外服务器还没握手成功，本机 App 的 TCP 连接就已经显示 ESTABLISHED 了？',
    caseScenario:
      '用户在断网或海外节点高延迟时，发现本机应用对 `198.18.0.11:443` 的 TCP 握手居然 0ms 就完成了。',
    caseResolution:
      '因为本机 App 是和 `sing-tun` 用户态协议栈完成的本地三次握手！Mihomo 先接管了左侧 TCP 流，再去异步拨号右侧远端代理节点。',
    probingQuestions: [
      '在 TUN 模式下，为什么 `gvisor` 协议栈比 `system` 更省心、跨平台兼容性更好，但千兆高速下载时 CPU 占用往往高于 `system`？',
      'TUN 入站拿到一个来自 `192.168.50.100:54321 -> 8.8.8.8:443` 的包，它是如何知道这个包是 `Game.exe` 而不是 `chrome.exe` 发出的？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 TUN 模式是把原封不动的 IP 包直接加密发给 Shadowsocks/Trojan 节点。',
        correction: '绝大多数代理协议（SS/Trojan/VLESS）都是 L4 代理，所以 TUN 必须先终结 L3 包重组为 TCP/UDP，再由出站协议重新封装发往远端！',
      },
    ],
    assessmentTask:
      '请完整说明从 WinTUN 读出原始 IP 包到送入 `tunnel.TCPIn()` 中间经历了哪几个关键模块，并对比 `system`、`gvisor` 和 `mixed` 三种 TUN 协议栈的取舍。',
    diagramOrTracePrompt: '画出 WinTUN -> dns-hijack 分流 -> sing-tun Stack (本地三次握手) -> Process Lookup -> tunnel.TCPIn() 流程图。',
  },
  {
    id: 'tunnel-core',
    stageId: 5,
    title: 'Tunnel 核心调度管道与 ConnContext 生命周期',
    shortTitle: 'Tunnel',
    prerequisites: ['mihomo-inbound', 'tun-inbound'],
    graphCol: 1,
    graphRow: 5,
    learningGoals: [
      '完整背出并画出 Mihomo `tunnel/tunnel.go` 中一条 TCP 连接从入站到关闭的 6 步生命周期',
      '理解 `preHandleMetadata` -> `match` -> `proxy.DialContext` -> `tracker` -> `N.Relay` 的串联关系',
      '知道 Dashboard 的“实时连接 Connections”列表数据是从哪里统计和主动断开的',
    ],
    conceptSummary:
      '`tunnel/tunnel.go` 是整个 Mihomo 内核的心脏。它维护 `tcpQueue` 和 `udpQueue` 两个核心通道，每来一条连接就起一个 goroutine 执行统一流水线：预处理 Metadata（Fake-IP 还原/嗅探）→ 规则匹配选出站 → 拨号建立远端连接 → 挂上流量统计 Tracker → 全双工转发 Relay。',
    analogy:
      'Tunnel 就是快递总控中心：所有通道送来的包裹都在这里经历“查小本本还原姓名 → 查分流规则选航线 → 派车出站 → 实时计费监控 → 签收结单”。',
    mechanismSteps: [
      '主协程 `process()` 持续消费 `tcpQueue` / `udpQueue`，为每个连接派生独立 goroutine `handleTCPConn`。',
      '执行 `preHandleMetadata`：还原 Fake-IP 域名并清空假 IP，或按需执行 TLS/HTTP 嗅探。',
      '调用 `resolveMetadata` / `match(metadata)` 沿规则瀑布流找到命中的规则与目标 `Proxy` 适配器。',
      '调用 `proxy.DialContext(ctx, metadata)` 建立出站连接（内部经由防环路 dialer 走物理网卡）。',
      '用 `statistic.NewTCPTracker` 包装连接（WebUI 的 Connections 实时上传/下载字节数和一键断连全靠它！）。',
      '调用 `N.Relay(leftConn, rightConn)` 启动双向转发直至连接关闭并释放资源。',
    ],
    sourceCodeModule: 'tunnel/tunnel.go',
    sourceCodeSnippet: `func handleTCPConn(connCtx C.ConnContext) {
    metadata := connCtx.Metadata()
    if err := preHandleMetadata(metadata); err != nil { return }
    proxy, rule, err := resolveMetadata(connCtx, metadata)
    remoteConn, err := proxy.DialContext(ctx, metadata)
    remoteConn = statistic.NewTCPTracker(remoteConn, manager, metadata, rule)
    defer remoteConn.Close()
    N.Relay(connCtx.Conn(), remoteConn)
}`,
    docs: [
      {
        title: 'Mihomo Architecture Overview (tunnel/tunnel.go)',
        source: 'MetaCubeX / mihomo',
        url: 'https://github.com/MetaCubeX/mihomo/tree/Meta/tunnel',
        whyRead: '阅读 Mihomo 最核心的调度文件 `tunnel.go`。',
      },
    ],
    caseTitle: '在 Clash WebUI 点击“关闭连接”按钮时，内核底层做了什么？',
    caseScenario:
      '用户切换了代理节点后，点击 WebUI 的“断开所有旧连接”，视频流立刻重新走新节点。',
    caseResolution:
      '因为每条活跃连接都被 `statistic.NewTCPTracker` 注册在全局连接管理器里，点击断开就是遍历调用对应 `Tracker.Close()`，触发 `N.Relay` 退出并终止旧连接！',
    probingQuestions: [
      '如果在 `handleTCPConn` 里不加 `defer conn.Close()` 和 `defer remoteConn.Close()`，高并发运行几小时后会出现什么系统级故障？',
      '为什么说 `statistic.TCPTracker` 是用装饰器模式（实现 `net.Conn` 接口的 `Read`/`Write`）实现流量计数的？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为切换策略组节点时，已经建立的 TCP 长连接会自动“漂移”到新节点上。',
        correction: '已建立的 TCP 连接绑死在旧的 `remoteConn` 上，切换节点只影响新连接，除非主动通过 Tracker 关闭旧连接促使客户端重连。',
      },
    ],
    assessmentTask:
      '请不看代码，完整写出一条 TCP 连接进入 `tunnel.go` 后经历的 6 个核心阶段，并解释 `preHandleMetadata`、`match`、`Tracker` 和 `N.Relay` 各自的职责。',
    diagramOrTracePrompt: '画出 `tcpQueue -> go handleTCPConn -> preHandleMetadata -> match -> DialContext -> TCPTracker -> N.Relay` 完整流水线图。',
  },
  {
    id: 'proxy-adapter',
    stageId: 5,
    title: 'Proxy Adapter 抽象接口与 N.Relay 双向转发',
    shortTitle: 'Proxy Adapter',
    prerequisites: ['tunnel-core'],
    graphCol: 1,
    graphRow: 6,
    learningGoals: [
      '理解 Go 接口 `constant.ProxyAdapter` 如何用多态把 DIRECT、REJECT、Shadowsocks、Trojan、VLESS、策略组全部统一抽象',
      '掌握 `N.Relay` 使用双 goroutine + `io.CopyBuffer` 与 TCP 半关闭 (`CloseWrite`) 的精细实现',
      '理解策略组本身也实现 `Proxy` 接口，从而实现嵌套策略组与链式代理 (dialer-proxy)',
    ],
    conceptSummary:
      '在 Mihomo 里，无论是 `DIRECT`（直连）、`REJECT`（丢弃）、具体的加密协议节点（Trojan/VLESS），还是 `Selector/URLTest` 策略组，全部实现同一个 Go 接口 `Proxy`（核心方法 `DialContext` 和 `ListenPacketContext`）。Tunnel 根本不需要 `if/else` 判断协议类型！',
    analogy:
      '就像 USB-C 统一接口：不管插的是直连网线、加密专线还是多路选择器，主机只需要调用同一个 `DialContext()` 就能拿到一条通往目的地的管道。',
    mechanismSteps: [
      '定义核心接口 `ProxyAdapter`：`DialContext(ctx, metadata) (C.Conn, error)` 处理 TCP，`ListenPacketContext` 处理 UDP。',
      '`DIRECT` 适配器内部直接调用防环路 `dialer.DialContext` 连向目标真实 IP（若是 Fake-IP 还原的域名，在此刻才查本地 DNS！）。',
      '加密代理适配器（如 Trojan/VLESS）先连向海外节点，完成 TLS 与协议头握手（优先写入 `metadata.Host` 域名），返回包装后的加密流 `C.Conn`。',
      '`N.Relay(left, right)` 启动两个协程双向拷贝字节，并在一侧读到 EOF 时触发另一侧 `CloseWrite()` 避免连接卡死。',
    ],
    sourceCodeModule: 'constant/adapters.go · common/net/relay.go',
    sourceCodeSnippet: `type ProxyAdapter interface {
    Name() string
    Type() AdapterType
    DialContext(ctx context.Context, metadata *Metadata) (Conn, error)
    ListenPacketContext(ctx context.Context, metadata *Metadata) (PacketConn, error)
}`,
    docs: [
      {
        title: 'Go Effective Go: Interfaces and types',
        source: 'Go Official Docs',
        url: 'https://go.dev/doc/effective_go#interfaces',
        whyRead: '理解 Go 隐式接口如何支撑 Mihomo 极度优雅的插件化适配器体系。',
      },
    ],
    caseTitle: '为什么 `N.Relay` 需要处理 TCP 半关闭（Half-Close）？',
    caseScenario:
      '某些协议（如老式 HTTP/1.0 或 SSH 管道）客户端发完请求就先关闭写方向（发送 FIN），但还等着读服务端返回的数据。',
    caseResolution:
      '如果一侧收到 EOF 就粗暴 `Close()` 整条连接，服务端还在发的数据会被 RST 截断。正确的 Relay 会在一侧 EOF 时仅调用另一侧的 `CloseWrite()` 并设置短超时等待回包读完！',
    probingQuestions: [
      '当规则命中 `DIRECT` 且 `metadata.Host = "bilibili.com"`（Fake-IP 还原后 `DstIP` 为空）时，是谁在什么时候去查国内 DNS 拿真实 IP 的？',
      '策略组（如 `Selector`）为什么也实现 `Proxy` 接口？这让配置文件里的策略组嵌套是如何自然成立的？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 `N.Relay` 就是一个单线程循环先读完客户端请求再去读服务器响应。',
        correction: 'TCP 是全双工的！必须起两个并发方向（主协程 + 1 个子 goroutine）同时读写，才能支持 HTTP/2 多路复用、WebSocket 和全双工游戏流。',
      },
    ],
    assessmentTask:
      '请设计一个简化的 `Proxy` Go 接口，并写出 `DIRECT`、`REJECT` 和双向 `Relay` 的核心代码结构，同时说明为什么必须处理双向拷贝与资源关闭。',
    diagramOrTracePrompt: '画出 `Proxy` 接口多态树（DIRECT / REJECT / Trojan / Selector -> URLTest -> Node）及双协程 Relay 数据流图。',
  },

  // ===================== 阶段 6：规则引擎和策略组 =====================
  {
    id: 'rule-matching',
    stageId: 6,
    title: '规则瀑布流引擎与 Match 顺序匹配循环',
    shortTitle: '规则匹配',
    prerequisites: ['tunnel-core', 'domain-recovery'],
    graphCol: 3,
    graphRow: 5,
    learningGoals: [
      '区分 Clash 规则引擎（严格从上到下顺序瀑布流，命中即止）与 OS 路由表（最长前缀匹配）的根本区别',
      '掌握 `Rule` 接口中 `Match(metadata)`、`ShouldResolveIP()`、`Adapter()` 三个核心方法',
      '理解域名前缀树（Trie）与 CIDR 基数树如何把几万条规则的匹配耗时压缩到微秒级',
    ],
    conceptSummary:
      '与 OS 路由表的“最长前缀优先”完全不同，Mihomo 规则引擎严格执行 `for _, rule := range rules` 自上而下的瀑布流遍历，谁排在前面谁先判断，第一条返回 `true` 的规则立刻决定出站策略并终止匹配，最后由 `MATCH` 兜底。',
    analogy:
      '像竖着叠放的一排筛子，包裹从最顶层往下掉，掉进第一个符合尺寸的洞口就直接送去对应出站，后面的筛子看都不看。',
    mechanismSteps: [
      '遍历规则切片 `rules`，依次检查当前规则是否需要解析真实 IP。',
      '域名规则（`DOMAIN` / `DOMAIN-SUFFIX` / `RULE-SET` 域名集合）直接比对 `metadata.Host`，0ms 无网络开销。',
      'IP 规则（`IP-CIDR` / `GEOIP`）依赖 `metadata.DstIP`；若 `DstIP` 为空且规则未标 `no-resolve`，则触发阻塞式本地 DNS 解析。',
      '为了提速，现代 Mihomo 会把大量连续的 `DOMAIN-SUFFIX` 聚合进域名 Trie 树，把大量 `IP-CIDR` 聚合进前缀树 (Rule-Providers)。',
    ],
    sourceCodeModule: 'tunnel/tunnel.go (match)',
    sourceCodeSnippet: `for _, rule := range rules {
    if !resolved && !metadata.Resolved() && rule.ShouldResolveIP() {
        ip, _ := resolver.ResolveIP(ctx, metadata.Host)
        metadata.DstIP = ip
        resolved = true
    }
    if matched, adapter := rule.Match(metadata); matched {
        return proxies[adapter], rule, nil
    }
}`,
    docs: [
      {
        title: 'Mihomo Docs: Rules & Rule Providers',
        source: 'MetaCubeX Official Docs',
        url: 'https://wiki.metacubex.one/config/rules/',
        whyRead: '查阅全部内置规则类型、执行顺序与 Rule-Set 二进制 MRS 加速格式。',
      },
    ],
    caseTitle: '把 `MATCH,PROXY` 误写到了规则列表第一行会发生什么？',
    caseScenario:
      '用户编辑配置时不小心把兜底规则 `MATCH,PROXY` 贴在了最顶部，结果所有国内网站全走了海外代理。',
    caseResolution:
      '因为瀑布流命中即停，`MATCH` 永远返回 `true`，后面的 `DOMAIN-SUFFIX,bilibili.com,DIRECT` 和 `GEOIP,CN,DIRECT` 永远没有机会被执行！',
    interactiveLab: {
      mode: 'clash',
      guidedLabId: 'lab-clash-geoip-trap',
      knowledgeTopicId: 'clash-rules',
      label: '去 Clash 实验室查看规则瀑布流动画与 tunnel.go 源码',
    },
    probingQuestions: [
      '请对比 Windows 路由表的匹配原则和 Mihomo 规则列表的匹配原则：如果把两条规则互换上下位置，两者表现分别有什么不同？',
      '当配置文件里有 50,000 条域名规则时，如果逐条字符串遍历会很慢，Mihomo 是用什么数据结构（如 Domain Trie / MRS）把匹配降到微秒级的？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为把更具体的域名规则写在后面，Clash 也会自动像路由表一样优先选更精确的规则。',
        correction: '绝对不会！Clash 规则严格认【先后顺序】，具体规则和域名规则必须写在泛化规则与 GEOIP 规则之前！',
      },
    ],
    assessmentTask:
      '请结合 `tunnel/tunnel.go` 的 `match()` 循环源码，完整解释一条由 Fake-IP 恢复域名的请求在规则瀑布流中的执行过程，并说明域名规则、IP 规则与 MATCH 兜底的黄金排列顺序。',
    diagramOrTracePrompt: '画出 `match()` 函数处理一条 `Host=google.com, DstIP=empty` 请求的控制流决策图（含 ShouldResolveIP 分支）。',
  },
  {
    id: 'geoip-no-resolve',
    stageId: 6,
    title: 'GEOIP / IP-CIDR 与 ShouldResolveIP 泄露陷阱',
    shortTitle: 'GEOIP 与 no-resolve',
    prerequisites: ['rule-matching', 'dns-basics'],
    graphCol: 3,
    graphRow: 6,
    learningGoals: [
      '从源码 `rules/common/geoip.go` 彻底讲清 `no-resolve` 参数如何控制 `ShouldResolveIP()` 返回值',
      '能精准分析“明明开了 Fake-IP，为什么还是发生了本地 DNS 泄露与卡顿”的根本原因',
      '掌握 `no-resolve` 对“域名请求”与“纯 IP 请求（如游戏）”的不同影响',
    ],
    conceptSummary:
      '在 `rules/common/geoip.go` 中，`no-resolve` 对应一个布尔值 `noResolveIP`。不写它时 `ShouldResolveIP()` 返回 `true`：哪怕开了 Fake-IP，只要请求是域名且排在它前面没被域名规则拦住，Clash 就会当场暂停规则匹配，强行向本地上游 DNS 查真实 IP，瞬间破功！',
    analogy:
      '本来凭“姓名（域名）”就能直接放行去海外，但你在第一道关卡放了个“必须查身份证号归属地（GEOIP）”且没写免查令（no-resolve）的保安，于是保安当场扣住包裹打电话给本地查号台，既慢又暴露了你的隐私！',
    mechanismSteps: [
      'Fake-IP 还原出 `metadata.Host = "google.com"` 并清空了 `metadata.DstIP`，所以 `!metadata.Resolved()` 为 `true`。',
      '若 `GEOIP,CN,DIRECT`（无 `no-resolve`）排在域名规则前，`rule.ShouldResolveIP()` 返回 `true`！',
      '`match()` 阻塞调用 `resolver.ResolveIP("google.com")`，向本地上游 DNS 发出真实查询 → 延迟飙升 + DNS 泄露/污染。',
      '加上 `no-resolve` 后：`ShouldResolveIP()` 返回 `false`，`Match()` 看到 `!ip.IsValid()` 直接跳过；但遇到纯 IP 流量（如 Game.exe 连 8.8.8.8）时 `DstIP` 本身有效，GEOIP 依然正常查 Country.mmdb 生效！',
    ],
    sourceCodeModule: 'rules/common/geoip.go',
    sourceCodeSnippet: `func (g *GEOIP) ShouldResolveIP() bool {
    return !g.noResolveIP // 没写 no-resolve 就返回 true -> 强行触发本地 DNS 解析！
}
func (g *GEOIP) Match(metadata *C.Metadata) (bool, string) {
    if !metadata.DstIP.IsValid() { return false, "" } // 纯域名跳过
    return slices.Contains(mmdb.Lookup(metadata.DstIP), g.country), g.adapter
}`,
    docs: [
      {
        title: 'Mihomo Docs: no-resolve parameter explanation',
        source: 'MetaCubeX Official Docs',
        url: 'https://wiki.metacubex.one/config/rules/#no-resolve',
        whyRead: '官方关于 IP-CIDR 与 GEOIP 附加 no-resolve 行为的权威说明。',
      },
    ],
    caseTitle: '开启 Fake-IP 后抓包仍发现本机向 223.5.5.5 查了 google.com',
    caseScenario:
      '用户在规则顶部加了一条 `GEOIP,CN,DIRECT`（未加 `no-resolve`），误以为开了 Fake-IP 就高枕无忧。',
    caseResolution:
      '因为 `GEOIP` 触发了 `ShouldResolveIP() == true`，强行向 223.5.5.5 发起解析。把域名规则置顶并给 `GEOIP,CN` 加上 `no-resolve` 后彻底消除本地泄露！',
    interactiveLab: {
      mode: 'clash',
      guidedLabId: 'lab-clash-geoip-trap',
      knowledgeTopicId: 'geoip-no-resolve-trap',
      label: '去 Clash 实验室复现：GEOIP 置顶无 no-resolve DNS 泄露陷阱',
    },
    probingQuestions: [
      '有人说“如果给 `GEOIP,CN,DIRECT` 加上 `no-resolve`，那访问没写在域名列表里的冷门国内网站（按域名访问）会怎么样？”请分析利弊并给出真实工程中的最佳实践！',
      '为什么给 `GEOIP,CN,DIRECT,no-resolve` 加上 `no-resolve` 后，对纯 IP 连接（如 P2P/游戏/微信直连 IP）依然能准确识别中国 IP 直连？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为给 `GEOIP,CN` 加上 `no-resolve` 后，这条规则就完全失效了。',
        correction: '它只是不再替“没有 IP 的域名”强行触发本地 DNS 解析；对已经带有真实 IP 的连接，它照常查 mmdb 生效！而国内主流域名由前面的 `geosite:cn` 域名集负责。',
      },
    ],
    assessmentTask:
      '请结合 `preHandleMetadata`（清空 Fake-IP）与 `GEOIP.ShouldResolveIP()` 的代码联动，完整解释为什么“Fake-IP + 置顶无 no-resolve 的 GEOIP”必然导致 DNS 泄露，并讨论 `GEOIP,CN` 加与不加 `no-resolve` 在“漏网国内小众域名”上的架构权衡。',
    diagramOrTracePrompt: '画出 `Host=google.com` 遇到 `GEOIP,CN`（无 no-resolve vs 有 no-resolve）时的两条代码执行路径对比。',
  },
  {
    id: 'proxy-groups',
    stageId: 6,
    title: '策略组架构：Select / URL-Test / Fallback / Load-Balance',
    shortTitle: '策略组',
    prerequisites: ['proxy-adapter', 'rule-matching'],
    graphCol: 2,
    graphRow: 6,
    learningGoals: [
      '区分 Select（手动）、URL-Test（测速自动择优）、Fallback（按序故障转移）与 Load-Balance（一致性哈希/轮询）的适用场景',
      '理解为什么银行/登录类网站开启 Round-Robin 负载均衡会导致频繁掉线（出口 IP 跳变）以及 Consistent Hashing 如何缓解',
      '明白健康检查（HTTP 204 探测）如何以惰性/定时方式评估节点存活与 RTT',
    ],
    conceptSummary:
      '策略组是站在规则引擎与具体代理节点之间的“智能调度层”。它自身实现了 `Proxy` 接口，对规则来说就像一个普通出站，但内部可以根据延迟测速、存活探测或一致性哈希把流量动态路由到最佳可用节点。',
    analogy:
      '规则只决定“去日本”或“去美国”（选策略组），而策略组像航空调度员，实时盯着哪趟航班没晚点（URL-Test）、哪趟停飞立刻换备选（Fallback）。',
    mechanismSteps: [
      '规则命中策略组名（如 `PROXY`），`tunnel.go` 调用该策略组的 `DialContext`。',
      '`URLTest` 维护各节点最近一次 `HTTP 204` 探测延迟，带 `tolerance` 容差避免微小抖动导致频繁切节点。',
      '`Fallback` 严格按列表顺序选第一个健康检查通过的节点，稳定性优于纯测速。',
      '`LoadBalance (consistent-hashing)` 按目标 eTLD+1 域名做哈希，确保同一网站始终落在同一出口节点防止风控！',
    ],
    docs: [
      {
        title: 'Mihomo Docs: Proxy Groups',
        source: 'MetaCubeX Official Docs',
        url: 'https://wiki.metacubex.one/config/proxy-groups/',
        whyRead: '了解 tolerance、lazy 惰性探测与 consistent-hashing 的参数细节。',
      },
    ],
    caseTitle: '开了轮询负载均衡后，为什么访问带风控的网站频繁要求重新登录？',
    caseScenario:
      '用户将 Load-Balance 设为 `round-robin`，每次请求随机切到新加坡、日本、美国节点。',
    caseResolution:
      '同一会话的 Cookie 绑定了客户端出口 IP，轮询导致相邻请求出口 IP 跨国跳变触发风控。改用 `consistent-hashing` 按主域名固定出口节点即可解决。',
    probingQuestions: [
      '在 `URL-Test` 策略组里，`tolerance: 150`（容差 150ms）这个参数是用来防止什么工程问题的？',
      '`lazy: true`（惰性健康检查）为什么能显著降低后台无效测速流量？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 `URL-Test` 测出来的延迟是纯 ICMP Ping 延迟，或者越小就一定带宽越高。',
        correction: 'URL-Test 是通过代理节点真正发起一次 HTTP(S) 请求测得的首包往返时间（含握手开销），反映连通性和响应延迟，不直接等于下载吞吐量。',
      },
    ],
    assessmentTask:
      '请对比 URL-Test、Fallback 与 Load-Balance（round-robin vs consistent-hashing）的内部选路逻辑，并为你自己设计一套兼顾“AI 服务固定节点、日常自动择优、故障自动切换”的嵌套策略组架构。',
    diagramOrTracePrompt: '画出两层嵌套策略组（规则 -> 场景分组 -> URL-Test/Fallback -> 实体节点）的调度结构图。',
  },

  // ===================== 阶段 7：代理协议和加密技术 =====================
  {
    id: 'tls-reality',
    stageId: 7,
    title: 'TLS 握手、SNI、ALPN 与现代伪装加密层',
    shortTitle: 'TLS 与加密',
    prerequisites: ['tcp', 'dns-basics'],
    graphCol: 4,
    graphRow: 2,
    learningGoals: [
      '理解 TLS 1.3 握手过程（ClientHello / 密钥协商 / 证书校验 / 应用数据加密）',
      '知道 ClientHello 中哪些字段仍是明文（SNI、ALPN、TLS 指纹），以及这为何成为代理协议伪装与审查博弈的焦点',
      '理解 TLS-in-TLS（隧道套娃）特征以及 Reality / Vision 等现代机制试图解决什么问题',
    ],
    conceptSummary:
      '现代代理协议几乎都建立在 TLS 或 AEAD 加密之上。理解 TLS 1.3 握手、明文 SNI 字段、CA 证书链验证与 TLS 指纹（uTLS），是看懂 Trojan、VLESS+Reality 以及代理抗检测设计的前提。',
    analogy:
      'TLS 握手像两人在公开场合用数学魔术当场商量出一把只有彼此知道的密匙；但开场白里喊的“我要找哪位（SNI）”默认是喊出来的，所以现代协议都在研究如何把开场白伪装成最正常的 HTTPS 访客。',
    mechanismSteps: [
      'ClientHello 发送支持的加密套件、随机数、KeyShare 以及明文 SNI（Server Name Indication）域名。',
      'ServerHello 返回证书与 KeyShare，双方用 ECDHE 推导出对称会话密钥，后续数据全部由 AEAD（如 AES-GCM / ChaCha20-Poly1305）加密防篡改。',
      '主动探测防御：如果非法客户端连上 Trojan/Reality 端口，服务端把流量回落 (Fallback) 到真实 Web 站点，看起来与普通 HTTPS 网站毫无二致。',
    ],
    docs: [
      {
        title: 'RFC 8446: The Transport Layer Security (TLS) Protocol Version 1.3',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc8446',
        whyRead: '掌握 1-RTT 握手、加密扩展与 AEAD 记录层。',
      },
    ],
    caseTitle: '为什么代理客户端常提供 `client-fingerprint: chrome` (uTLS) 选项？',
    caseScenario:
      'Go 标准库 `crypto/tls` 发出的 ClientHello 扩展顺序与真实 Chrome 浏览器不同，容易被中间设备按 JA3/JA4 指纹识别为非浏览器程序。',
    caseResolution:
      '借助 `uTLS` 库模拟 Chrome/Firefox 的 ClientHello 字节特征，使代理外层 TLS 握手在指纹维度上与主流浏览器一致。',
    probingQuestions: [
      '在 TLS 1.3 连接中，中间防火墙虽然解不开加密内容，但依然能从握手阶段看到哪几个关键信息？',
      '什么是“TLS-in-TLS”特征？为什么在加密代理隧道里再跑 HTTPS 网页访问会产生独特的包长规律？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为只要套上 TLS，中间设备就什么特征都看不到了。',
        correction: '明文 SNI、证书信息、ClientHello 指纹（JA3/JA4）以及数据包大小与时间序列分布都是可观测特征。',
      },
    ],
    assessmentTask:
      '请简述 TLS 1.3 的 1-RTT 握手流程，指出握手阶段哪些信息可被中间人观测，并解释 uTLS 指纹模拟与服务端 Fallback 回落机制各自解决什么问题。',
    diagramOrTracePrompt: '画出 TLS 1.3 握手时序图，并用红框标出明文可见字段与加密开始的分界线。',
  },
  {
    id: 'ss-trojan-vless',
    stageId: 7,
    title: 'Shadowsocks / Trojan / VLESS 协议头与流封装',
    shortTitle: '代理协议封装',
    prerequisites: ['proxy-adapter', 'tls-reality'],
    graphCol: 4,
    graphRow: 4,
    learningGoals: [
      '对比 Shadowsocks（AEAD 纯密文流）、Trojan（标准 TLS + 密码头 + 回落）与 VLESS（无冗余加密轻协议头 + TLS/Reality）的设计演进',
      '看懂协议头里如何编码 `metadata.Host`（域名）或 `metadata.DstIP` 及目标端口',
      '理解为什么 VLESS 设计成“协议本身不加密”反而是架构进化（避免双重加密开销）',
    ],
    conceptSummary:
      '所有主流代理协议的本质都极其统一：在安全传输层（AEAD 或 TLS/Reality）之内，先发一小段协议头告诉远端节点“我是合法用户 + 请帮我连 `google.com:443`”，之后双方直接把应用字节流灌进通道双向透传！',
    analogy:
      'Shadowsocks 是把整箱货物装进无标志密码箱；Trojan 和 VLESS 则是把货物放进外观完全像正常 HTTPS 快递车（TLS）的车厢里，只在车厢最前面放一张小纸条写明密令和真正目的地。',
    mechanismSteps: [
      'Shadowsocks (AEAD-2022)：使用预共享密钥派生子密钥，把 `[ATYP + 目标地址 + 端口 + 载荷]` 分块做 AEAD 加密防重放。',
      'Trojan：外层标准 TLS 握手 -> 内部首包发 `hex(SHA224(password)) + CRLF + CMD + ATYP + Host + Port + CRLF + Payload`；鉴权失败则把原始流转给背后真实 Nginx！',
      'VLESS：外层交由 TLS/Reality 负责加密，内部去掉冗余二次加密，只发 `[Version + UUID + Addons + CMD + Port + ATYP + Addr]`，零额外加密开销。',
    ],
    docs: [
      {
        title: 'Mihomo Docs: Outbound Protocols (SS / Trojan / VLESS)',
        source: 'MetaCubeX Official Docs',
        url: 'https://wiki.metacubex.one/config/proxies/',
        whyRead: '对照查看各协议在 Mihomo 中的配置项与传输层选项。',
      },
    ],
    caseTitle: 'Trojan 服务器收到一个普通浏览器直接访问 HTTPS 的请求，为什么不会露馅？',
    caseScenario:
      '审查探测程序直接用 HTTPS 浏览器访问 Trojan 节点域名，试图确认它是不是代理服务器。',
    caseResolution:
      'TLS 握手成功后，Trojan 服务端检查首包前 56 字节不是合法密码哈希，便将整个 TCP 流原样转发给本地 80 端口的伪装网站，访客看到的就是一个货真价实的正常网页！',
    probingQuestions: [
      '既然外层已经有了 TLS 加密，为什么早期 VMess 在 TLS 内再做一层对称加密被视为性能浪费？VLESS 是如何改进的？',
      '如果 Fake-IP 模式下 `metadata.Host = "google.com"`，Trojan/VLESS 在序列化目标地址时会发域名还是 IP？这如何保证远程无污染解析？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为代理协议很神秘、需要自己发明全新密码学算法。',
        correction: '工程上严禁自造密码学！主流代理协议全部复用成熟的 AEAD / TLS 1.3，核心差异在于【传输伪装、认证回落、防重放与零冗余封装】。',
      },
    ],
    assessmentTask:
      '请对比 Shadowsocks、Trojan 与 VLESS 三种协议的报文头结构、加密层归属以及抗主动探测机制，并说明它们在 Mihomo 中是如何通过 `ProxyAdapter` 统一接入的。',
    diagramOrTracePrompt: '画出 Trojan 和 VLESS 的协议栈嵌套图（TCP -> TLS/Reality -> Protocol Header -> Target Payload）。',
  },
  {
    id: 'udp-mux-quic',
    stageId: 7,
    title: 'UDP 穿透、Full-Cone NAT 与 QUIC / Hysteria2',
    shortTitle: 'UDP 与 QUIC',
    prerequisites: ['socks5', 'ss-trojan-vless'],
    graphCol: 4,
    graphRow: 5,
    learningGoals: [
      '理解代理内核处理无连接 UDP（`PacketConn` / NAT 映射表）与面向连接 TCP 的根本不同',
      '解释为什么在丢包高延迟弱网下，TCP-over-TCP 会触发“TCP 熔断（Meltdown）”，以及 QUIC/Hysteria2 基于 UDP 如何破局',
      '了解游戏联机为何对 UDP Full-Cone NAT 如此敏感',
    ],
    conceptSummary:
      'TCP 是一对一字节流，而 UDP 是无状态数据包——同一个本地 UDP 端口可能同时给 10 个不同游戏服务器发包！因此代理内核必须维护 UDP 会话映射表，并采用 UDP over TCP 分帧或原生 QUIC Datagram 传输；在弱网下基于 UDP 的 QUIC/Hysteria2 可彻底避免 TCP-over-TCP 的双重重传雪崩。',
    analogy:
      'TCP-over-TCP 像两层快递员各自催单重发，路上稍微堵车就互相踩踏堵死；QUIC/Hysteria2 改用更灵活的 UDP 多路快艇，单条支流丢包不卡住其他支流。',
    mechanismSteps: [
      'UDP 代理必须给每个数据报附带目标地址头（因为每个 UDP 包目标可能不同），并设置空闲超时回收会话。',
      'TCP-over-TCP 问题：外层 TCP 丢包重传导致内层 TCP 也超时重传，指数级拥塞退避引发吞吐暴跌。',
      'QUIC / Hysteria2 直接运行在 UDP 之上，多流并发无队头阻塞，并支持可调拥塞控制（如 Brutal）和原生 UDP Datagram 透传。',
    ],
    docs: [
      {
        title: 'RFC 9000: QUIC: A UDP-Based Multiplexed and Secure Transport',
        source: 'IETF RFC',
        url: 'https://datatracker.ietf.org/doc/html/rfc9000',
        whyRead: '理解 QUIC 独立流、连接迁移与无队头阻塞设计。',
      },
    ],
    caseTitle: '弱网 5% 丢包环境下，传统 TCP 代理卡死，而 Hysteria2 依然流畅',
    caseScenario:
      '晚高峰国际链路出现 5% 丢包，基于 TCP 的节点吞吐跌至几百 KB/s，切换基于 QUIC 的 Hysteria2 后速度恢复。',
    caseResolution:
      '传统 TCP 拥塞控制（CUBIC）把丢包一律当作网络拥塞立刻腰斩发送窗口，且叠加 TCP-over-TCP 退避；基于 UDP/QUIC 的协议避免了双重重传并能更积极地恢复丢包。',
    probingQuestions: [
      '为什么说在代理内核里实现 `ListenPacketContext`（UDP）比实现 `DialContext`（TCP）更容易发生内存/端口映射表泄漏？需要靠什么机制清理？',
      '请解释“TCP-over-TCP 熔断”发生的因果链条。',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 UDP 代理只影响打游戏，平时看网页根本用不到 UDP。',
        correction: '现代 Chrome/YouTube 已大规模默认启用基于 UDP:443 的 HTTP/3 (QUIC) 和 DNS 查询，UDP 代理质量直接影响现代网页加载速度！',
      },
    ],
    assessmentTask:
      '请解释代理内核处理 UDP 会话映射的原理，分析 TCP-over-TCP 在高丢包链路下性能崩溃的原因，并说明基于 UDP/QUIC 的代理协议如何解决这一问题。',
    diagramOrTracePrompt: '画出 UDP PacketConn 多目标分帧映射图与 TCP-over-TCP 双重重传退避对比图。',
  },

  // ===================== 阶段 8：Go 语言与源码阅读 =====================
  {
    id: 'go-concurrency',
    stageId: 8,
    title: 'Go Goroutine、Channel、Context 与连接生命周期管理',
    shortTitle: 'Go 并发模型',
    prerequisites: ['tunnel-core'],
    graphCol: 4,
    graphRow: 6,
    learningGoals: [
      '理解 Mihomo 为何能用“每条连接两个 goroutine”轻松支撑上万并发而内存占用极低（2KB 初始动态栈 + GMP 调度器）',
      '掌握 `context.Context` 超时控制与取消信号如何贯穿入站、DNS 解析、规则匹配和出站拨号',
      '能够排查代理内核最常见的两类 Go 线上故障：goroutine 泄漏与 `sync.Map`/`RWMutex` 竞态条件',
    ],
    conceptSummary:
      'Mihomo 的高性能并非依赖晦涩的回调地狱，而是建立在 Go 语言的 CSP 并发模型之上：轻量级 goroutine 负责每条连接，带缓冲 Channel 解耦入站与 Tunnel，Context 统一管理超时取消，`sync.Pool` 复用 32KB 读写缓冲区以大幅减轻 GC 压力。',
    analogy:
      '传统线程像重型卡车（每辆占几 MB 内存），Go goroutine 像极轻的电动滑板车（起步只需 2KB），搭配 `sync.Pool` 共享周转箱，几万笔订单并发也能轻松周转。',
    mechanismSteps: [
      '入站 listener 接受连接后投递给 `tcpQueue` channel，`tunnel.process` 取出并 `go handleTCPConn`。',
      '拨号阶段通过 `context.WithTimeout` 绑定 5 秒超时，超时立刻取消底层 `net.Dialer` 防永久阻塞。',
      '`N.Relay` 使用 `pool.Get(32KB)` 复用内存缓冲区（`io.CopyBuffer`），避免每条连接频繁分配释放触发高 CPU GC。',
      '配置热重载（Reload Config）时用原子指针或读写锁无缝替换规则列表与代理映射表，做到不中断现有运行。',
    ],
    docs: [
      {
        title: 'Go Official Docs: Concurrency & Context Package',
        source: 'pkg.go.dev',
        url: 'https://pkg.go.dev/context',
        whyRead: '掌握 Go 并发取消传播与超时管理的官方范式。',
      },
    ],
    caseTitle: '为什么 `N.Relay` 里要用 `pool.Get()` 复用 buffer，而不是直接 `io.Copy()`？',
    caseScenario:
      '高并发吞吐下如果每条连接都让 `io.Copy` 临时 `make([]byte, 32*1024)`，每秒数千新建连接会制造巨量堆垃圾。',
    caseResolution:
      '使用 `sync.Pool` 复用固定大小的字节切片并配合 `io.CopyBuffer`，可显著降低堆分配次数与 Go 垃圾回收 (GC) 停顿。',
    probingQuestions: [
      '如果在 `N.Relay` 里启动的子 goroutine 向一个无缓冲 channel 发送结果，但主协程提前 return 没去读这个 channel，会发生什么？怎么用缓冲为 1 的 channel 根治？',
      '热重载 Clash 配置替换全局 `rules` 切片时，正在并发执行 `match()` 的成百上千个 goroutine 为什么不会读到一半崩掉？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为 Go 有垃圾回收 (GC)，所以开了 goroutine 忘记关闭连接或超时也没关系，GC 会帮着回收。',
        correction: '阻塞在 I/O 或 channel 上的 goroutine 永远不会被 GC 回收！忘记 `SetDeadline` 或 `Close` 会造成永久性内存泄漏和句柄耗尽。',
      },
    ],
    assessmentTask:
      '请结合代理转发场景，解释 `context.Context`、`sync.Pool` 和带缓冲 error channel 在高并发代理内核中的具体作用，并写出一个零 goroutine 泄漏的双向 `Relay(left, right net.Conn)` 函数。',
    diagramOrTracePrompt: '画出 `handleTCPConn` 中主协程、Relay 子协程、Context 超时树与 `sync.Pool` 缓冲复用的协作图。',
  },
  {
    id: 'mihomo-source-walk',
    stageId: 8,
    title: 'Mihomo 真实 Go 源码全链路走读',
    shortTitle: 'Mihomo 源码走读',
    prerequisites: ['go-concurrency', 'anti-loop', 'rule-matching'],
    graphCol: 3,
    graphRow: 7,
    learningGoals: [
      '熟知 Mihomo 核心目录职责：`listener/`、`component/fakeip/`、`component/dialer/`、`tunnel/`、`rules/`、`adapter/`',
      '能够独立追踪一个真实请求在源码中跨越的 6 个关键文件与函数名',
      '具备阅读并定位 Mihomo Issue、甚至动手修改一条规则或入站行为的源码改造能力',
    ],
    conceptSummary:
      '把前面 7 个阶段的所有原理彻底映射到 Mihomo 真实代码仓库里：看清 `main.go` 如何装配配置、`listener/` 如何产出 `ConnContext`、`tunnel/tunnel.go` 如何串起 Fake-IP 还原与规则匹配、`component/dialer` 如何防环路，以及 `adapter/` 如何完成协议封装。',
    analogy:
      '学完图纸和零件后，现在真正打开发动机盖，亲手摸一遍每一根油管和电路线在真实 Go 代码仓库里的准确位置。',
    mechanismSteps: [
      '入口：`hub/hub.go` 解析 YAML -> `hub/executor/executor.go` 热加载并启动 Listeners、DNS、TUN、Rules、Proxies。',
      '入站：`listener/mixed/mixed.go` & `listener/sing_tun/server.go` 构造 `constant.Metadata` 推入 `tunnel.TCPIn()`。',
      '预处理与解析：`tunnel/tunnel.go#preHandleMetadata` 调用 `component/fakeip/pool.go#LookBack` 还原域名并清空假 IP。',
      '规则匹配：`tunnel/tunnel.go#match` 遍历 `rules/common/*.go`（检查 `ShouldResolveIP()`）。',
      '防环路出站：`adapter/outbound/*.go` 调用 `component/dialer/bind_*.go` 绑定物理网卡 -> `N.Relay` 全双工转发。',
    ],
    sourceCodeModule: 'hub/executor → listener → tunnel → rules → adapter → component/dialer',
    sourceCodeSnippet: `// Mihomo 一条请求的真实源码地图
// 1. listener/mixed/mixed.go         -> Peek(1) -> HTTP/SOCKS5
// 2. listener/sing_tun/server.go     -> WinTUN -> gVisor/System Stack
// 3. component/fakeip/pool.go        -> Lookup() / LookBack()
// 4. tunnel/tunnel.go                -> preHandleMetadata() -> match()
// 5. rules/common/geoip.go           -> ShouldResolveIP() -> Match()
// 6. component/dialer/bind_windows.go-> Control(IP_UNICAST_IF) -> Relay()`,
    docs: [
      {
        title: 'MetaCubeX / mihomo Official GitHub Source',
        source: 'GitHub',
        url: 'https://github.com/MetaCubeX/mihomo',
        whyRead: '直接浏览上述 6 个核心目录的真实 Go 源码实现。',
      },
    ],
    caseTitle: '如果要给 Mihomo 新增一种自定义规则类型（如按星期几分流），你需要改哪几个文件？',
    caseScenario:
      '需求：新增规则 `CUSTOM-TAG,xxx,PROXY`，并确保它不会触发不必要的 DNS 解析。',
    caseResolution:
      '1) 在 `rules/common/` 下新建结构体实现 `constant.Rule` 接口（`ShouldResolveIP()` 返回 `false`）；2) 在 `rules/parser.go` 的 `ParseRule` switch 分支注册解析逻辑；3) 补充单元测试验证匹配与回退。',
    probingQuestions: [
      '如果在 Mihomo 源码里发现某条规则意外触发了本地 DNS 解析，你应该首先去检查哪个文件里的哪一个方法？',
      '请不看资料说出 Mihomo 里“配置解析 -> 入站监听 -> Fake-IP 还原 -> 规则匹配 -> 防环路拨号”分别对应的 5 个核心目录/模块。',
    ],
    commonMisconceptions: [
      {
        misconception: '觉得 Mihomo 代码量很大，必须从第一行 `main.go` 逐个文件读完才能看懂。',
        correction: '读开源内核的正确姿势是“按数据流主干切入”：顺着 `listener -> tunnel.go -> rules -> adapter -> dialer` 这 5 个文件，就能掌握整个内核 80% 的核心脉络！',
      },
    ],
    assessmentTask:
      '请追踪一次“Chrome 在 TUN + Fake-IP 模式下访问 google.com”的请求，按顺序写出它穿过 Mihomo 源码的 6 个关键模块、核心函数名、Metadata 变化，以及假设你想修改“某域名强制跳过 Sniffing”时应该从哪里下手。',
    diagramOrTracePrompt: '画出跨越 6 个 Mihomo Go 源码文件的函数调用链与数据结构流转图。',
  },

  // ===================== 阶段 9：内核开发（毕业实战） =====================
  {
    id: 'mini-proxy-core',
    stageId: 9,
    title: '毕业实战：手写简化代理内核架构设计与实现',
    shortTitle: '开发简化代理内核',
    prerequisites: ['mihomo-source-walk', 'ss-trojan-vless', 'proxy-groups'],
    graphCol: 2,
    graphRow: 8,
    learningGoals: [
      '能够从零设计一个包含 Mixed Inbound、Metadata、Rule Engine、Proxy Adapter、Anti-Loop Dialer 与 N.Relay 的简化代理内核',
      '能独立处理并发控制、超时取消、连接统计、防 DNS 泄露与优雅关闭',
      '达成最终毕业标准：彻底吃透网络请求全生命周期与 Mihomo 内核原理，具备独立内核开发与源码改造能力',
    ],
    conceptSummary:
      '检验是否真正掌握一门系统技术的终极标准，就是脱离轮子从零设计并写出它的最小可行内核（Mini-Mihomo）。只需约 300-500 行结构清晰的 Go 代码，就能完整跑通 Mixed 入站、域名/CIDR 瀑布流分流、DIRECT/PROXY 策略多态、防环路拨号与双协程 Relay！',
    analogy:
      '不仅能把瑞士手表拆开讲清每个齿轮的原理，还能自己用标准零件重新组装出一块走时精准的机械表。',
    mechanismSteps: [
      '核心抽象：定义 `Metadata`、`Rule` 接口（含 `ShouldResolveIP()`）、`Proxy` 接口（`DialContext`）。',
      '入站模块：实现 `BufferedConn.Peek(1)` 支持 HTTP CONNECT 与 SOCKS5 混合监听，并支持 `allow-lan` 开关。',
      '路由分流：实现 `DOMAIN-SUFFIX`、`IP-CIDR`（带 `no-resolve`）、`MATCH` 瀑布流匹配器。',
      '出站与转发：实现 `DirectProxy`、`RejectProxy`、`UpstreamProxy`（支持域名远端解析）和带 `sync.Pool`、半关闭与防泄漏的 `Relay`。',
      '工程验证：编写单元测试 + 用 `curl -x` / 浏览器实测验证直连与代理分流、日志追踪与 `go test -race` 零竞态！',
    ],
    sourceCodeModule: 'mini-proxy-core/ (毕业设计架构蓝图)',
    sourceCodeSnippet: `// 毕业内核最小核心骨架 (Go)
// 1. main.go      -> 加载配置，启动 MixedListener(:7890)
// 2. inbound.go   -> Peek(1) 分发 SOCKS5 / HTTP CONNECT -> Metadata
// 3. router.go    -> Rule 瀑布流 (ShouldResolveIP 严格守门)
// 4. outbound.go  -> Proxy 接口 (DIRECT / REJECT / RemoteDialer + Control 绑定)
// 5. relay.go     -> 双协程 io.CopyBuffer + sync.Pool + CloseWrite 零泄漏`,
    docs: [
      {
        title: 'Go Testing & Race Detector (-race)',
        source: 'Go Official Docs',
        url: 'https://go.dev/doc/articles/race_detector',
        whyRead: '验证你手写的代理内核在高并发下零数据竞争的必备工具。',
      },
    ],
    caseTitle: '如何向面试官或技术导师答辩你设计的简化代理内核？',
    caseScenario:
      '最终毕业答辩：导师会从全链路挑出最难的边界问题（如 DNS 泄露、防环路、goroutine 泄漏、热重载、Fake-IP 扩展）进行连环追问。',
    caseResolution:
      '能清晰画出整个内核的模块边界、数据流与并发模型，并针对每个边界条件给出代码级解决方案，即标志着完全毕业！',
    probingQuestions: [
      '请阐述你设计的 Mini-Mihomo 的 5 个核心模块和它们之间的 Go 接口定义。',
      '如果要给你的简化代理内核加上 TUN + Fake-IP 支持，你只需要新增哪两个模块？原来的 Rule Engine 和 Outbound 代码需要大改吗？为什么？',
      '你如何测试你的代理内核在高并发断连场景下没有 goroutine 泄漏和文件描述符泄漏？',
    ],
    commonMisconceptions: [
      {
        misconception: '以为写代理内核必须一开始就把 20 种协议和 TUN 驱动全写完。',
        correction: '优秀的内核架构是先把 `Inbound -> Metadata -> Rule -> Proxy -> Relay` 骨架搭得极其干净解耦，新协议和新入站只是不断插上去的适配器！',
      },
    ],
    assessmentTask:
      '【最终毕业综合答辩】请完整阐述：(1) 一个网络请求从应用发出到抵达目标的完整生命周期；(2) 你如何设计一个简化版 Mihomo 代理内核（模块划分、核心 Go 接口、并发与防泄漏设计）；(3) 如果未来扩展 TUN + Fake-IP + 防环路，各模块应如何无缝对接。',
    diagramOrTracePrompt: '画出你自己的 Mini-Mihomo 完整架构图（入站层、Metadata、DNS/Fake-IP 层、规则层、出站适配器层、防环路拨号层）。',
  },
];

export const CURRICULUM_NODE_MAP: Record<string, CurriculumNode> = Object.fromEntries(
  CURRICULUM_NODES.map((n) => [n.id, n])
);
