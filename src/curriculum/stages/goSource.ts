import type { CurriculumNode } from '../types';

export const goSourceNodes: CurriculumNode[] = [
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
];
