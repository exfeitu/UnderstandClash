import type { CurriculumNode } from '../types';

export const proxyProtocolsNodes: CurriculumNode[] = [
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
];
