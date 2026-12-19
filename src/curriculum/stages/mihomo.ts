import type { CurriculumNode } from '../types';

export const mihomoNodes: CurriculumNode[] = [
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
];
