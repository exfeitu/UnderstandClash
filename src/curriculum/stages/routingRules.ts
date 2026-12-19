import type { CurriculumNode } from '../types';

export const routingRulesNodes: CurriculumNode[] = [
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
];
