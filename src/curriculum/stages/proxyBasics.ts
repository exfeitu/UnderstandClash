import type { CurriculumNode } from '../types';

export const proxyBasicsNodes: CurriculumNode[] = [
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
];
