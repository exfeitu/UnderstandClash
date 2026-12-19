import type { CurriculumNode } from '../types';

export const networkBasicsNodes: CurriculumNode[] = [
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
];
