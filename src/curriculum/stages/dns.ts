import type { CurriculumNode } from '../types';

export const dnsNodes: CurriculumNode[] = [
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
];
