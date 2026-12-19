import type { CurriculumNode } from '../types';

export const kernelDevelopmentNodes: CurriculumNode[] = [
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
