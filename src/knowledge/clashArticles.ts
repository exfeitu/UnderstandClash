import type { KnowledgeArticle } from './types';

export const clashArticles = {
  // === MODE 2 NODES ===
  chrome: {
    id: 'chrome',
    title: 'Chrome 浏览器 (遵循系统代理的现代应用)',
    category: '模式二 · 流量来源',
    layerTag: '应用层客户端',
    analogyTitle: '会主动看公司公告栏的“乖巧员工”',
    analogy:
      'Chrome、Edge 等现代浏览器很听话：一旦你开了“系统代理 (:7890)”，它们就会主动把自己的请求打包贴上原始域名（如 google.com）直接交到 Clash 的 :7890 窗口；而在 TUN 模式下，它们按常规查 DNS 并交给操作系统，同样会被 TUN 无缝接管。',
    howItWorks: [
      '系统代理模式下：Chrome 直接向 127.0.0.1:7890 发送 HTTP CONNECT google.com:443，连本地 DNS 都省了。',
      'TUN 模式下：Chrome 先向 Clash DNS 询问 google.com 的 IP，拿到 Fake-IP (198.18.0.11) 后立刻发包，随后被系统路由表送入 Clash-TUN。',
    ],
    pitfalls: [
      {
        myth: '“为什么 Chrome 能打开 Google，我的终端 ping 或游戏却连不上？”',
        truth: '因为你只开了“系统代理”！只有听话的浏览器会读取系统代理，游戏和终端根本不看系统代理设置，必须开启 TUN 模式。',
      },
    ],
    relatedTopics: ['game', 'system-proxy-vs-tun', 'clash-inbound'],
    demoExperimentId: 'lab-clash-fakeip',
  },

  game: {
    id: 'game',
    title: 'Game.exe / 命令行终端 (不读系统代理的进程)',
    category: '模式二 · 流量来源',
    layerTag: '底层 Socket 应用',
    analogyTitle: '不看公司公告栏、直接冲向大门的“急性子”',
    analogy:
      '绝大多数网游、Steam 下载、SSH、Docker、curl 或 UWP 应用，写代码时根本没写“去读取 Windows 系统代理设置”的逻辑。它们直接拿着目标 IP (如 8.8.8.8) 交给操作系统路由表发包。',
    howItWorks: [
      '在“系统代理模式”下：系统路由表里只有物理网卡，Game.exe 直接绕过 Clash 裸奔出网，Clash 面板里连这条连接都看不到！',
      '切换到“TUN 虚拟网卡模式”后：Clash 用 0.0.0.0/1 劫持了整个操作系统的路由表，Game.exe 就算再不听话，只要包经过操作系统内核就必须被 Clash-TUN 乖乖拦截！',
    ],
    pitfalls: [
      {
        myth: '“开了代理软件的『全局模式 (Global)』，游戏就能被代理了。”',
        truth: '错！“全局模式”只是规则策略（所有进入 Clash 的流量都走代理），但如果没开 TUN 模式，游戏流量根本没进入 Clash，开十次全局也没用！',
      },
    ],
    relatedTopics: ['system-proxy-vs-tun', 'tun-nic', 'tun-split-route'],
    demoExperimentId: 'lab-clash-game-bypass',
  },

  'lan-device': {
    id: 'lan-device',
    title: '内网其他设备 (手机 / Switch / 平板)',
    category: '模式二 · 局域网客户端',
    layerTag: '局域网代理共享',
    analogyTitle: '想借邻居电脑“搭便车”上网的局域网设备',
    analogy:
      '游戏机（Switch/PS5）或没装代理软件的手机，只要在 Wi-Fi 设置里把代理服务器填成你电脑的局域网 IP (192.168.50.100) 和端口 7890，就能借道你的电脑科学分流上网——前提是你必须打开 Allow LAN 开关！',
    howItWorks: [
      '默认 Allow LAN 关闭时，Clash 只监听 127.0.0.1:7890（只认本机自己），外来的连接一律直接拒绝 (TCP RST)。',
      '开启 Allow LAN 后，Clash 改为监听 0.0.0.0:7890，接收来自局域网所有设备的代理请求并执行相同的规则分流。',
    ],
    pitfalls: [
      {
        myth: '“在咖啡馆、学校或公司公共 Wi-Fi 里也可以一直开着 Allow LAN。”',
        truth: '非常危险！同一局域网里的任何人都能扫描并使用你的代理端口，既偷跑你的流量也可能带来合规与隐私风险。公共网络务必关闭 Allow LAN。',
      },
    ],
    relatedTopics: ['allow-lan-principle', 'clash-inbound', 'ics-isolation'],
    demoExperimentId: 'lab-clash-allow-lan',
  },

  'os-stack': {
    id: 'os-stack',
    title: '操作系统路由表与协议栈 (TUN 劫持战场)',
    category: '模式二 · 操作系统内核',
    layerTag: '内核网络层 (L3)',
    analogyTitle: '和模式一里完全相同的《分拣总表》——但这次被 Clash 施了魔法！',
    analogy:
      '这就是为什么学完“物理双网卡”再看 Clash 会瞬间顿悟！Clash 开启 TUN 模式本质上就是给电脑插了一张“虚拟的第二张网卡”，并利用“最长前缀匹配 (/1 > /0)”把所有流量先拐进这张虚拟网卡！',
    howItWorks: [
      '系统代理模式下：这里保持原样，只有物理网卡的 0.0.0.0/0 默认路由。',
      'TUN 模式下：Clash 自动往路由表写入 0.0.0.0/1 和 128.0.0.0/1（合起来覆盖 0.0.0.0~255.255.255.255 全部 IPv4 地址），以及 198.18.0.0/16 假 IP 段，全部指向 Clash-TUN！',
      '依据最长前缀匹配原则：/1 永远击败物理网卡的 /0，于是全电脑流量瞬间被接管，而且甚至不用删掉物理网卡原本的默认路由，关掉 Clash 就能无痕恢复！',
    ],
    pitfalls: [
      {
        myth: '“TUN 模式是把物理网卡的默认网关删掉了。”',
        truth: '并没有！删掉默认网关会导致 Clash 自己也不知道物理出口在哪。用两条 /1 路由覆盖 /0 既能接管全局，又保留了物理路由给防环路出站使用。',
      },
    ],
    relatedTopics: ['tun-split-route', 'lpm-principle', 'tun-nic', 'anti-loop-principle'],
    demoExperimentId: 'lab-clash-game-bypass',
  },

  'tun-nic': {
    id: 'tun-nic',
    title: 'Clash-TUN 虚拟网卡 (198.18.0.1)',
    category: '模式二 · 虚拟硬件',
    layerTag: 'L3 虚拟网络接口 (WinTUN / utun)',
    analogyTitle: '用纯软件凭空造出来的“第二张虚拟网口”',
    analogy:
      '在 Windows 设备管理器里，开启 TUN 模式后真的会多出一张叫 Meta/Clash 的虚拟网卡。它没有实体网线插孔，它的“另一端”直接连着 Clash 核心程序！操作系统把包发给这张网卡，就等于亲手把包交给了 Clash。',
    howItWorks: [
      '操作系统查完路由表（命中 0.0.0.0/1 或 198.18.0.0/16），把原始三层 IP 数据包塞进 TUN 虚拟网卡。',
      'Clash 内核驱动（如 WinTUN）把这些原始字节流读取到用户态，用内置协议栈（gVisor / System）还原成 TCP/UDP 连接。',
      '如果目标是 Fake-IP (198.18.0.11)，立刻反查内存映射表还原出真实域名 google.com，再交给规则引擎。',
    ],
    codeLabel: 'Clash (Mihomo) 开启 TUN 的核心配置',
    codeSnippet: 'tun:\n  enable: true\n  stack: system\n  auto-route: true      # 自动注入 0/1 与 128/1 路由\n  auto-detect-interface: true  # 自动绑定物理网卡防环路',
    pitfalls: [
      {
        myth: '“TUN 模式很耗电，或者和系统代理冲突不能同时理解。”',
        truth: 'TUN 模式工作在系统层，覆盖面最广（游戏/终端/浏览器全支持），是现代 Clash 最省心的接管方式；同时它需要管理员权限来创建虚拟网卡与修改路由表。',
      },
    ],
    relatedTopics: ['tun-split-route', 'anti-loop-principle', 'fakeip-principle'],
    demoExperimentId: 'lab-clash-game-bypass',
  },

  'clash-inbound': {
    id: 'clash-inbound',
    title: 'Clash Inbound (入站接待大厅)',
    category: '模式二 · Clash 核心',
    layerTag: '流量入口调度器',
    analogyTitle: '代理分拣站的“多通道收件前台”',
    analogy:
      '不管包裹是从“系统代理窗口 (:7890)”送来的，还是从“TUN 虚拟网卡传送带”卷进来的，或是由“局域网其他设备 (Allow LAN)”寄来的，都会先在这里登记造册：是谁寄的（进程名）、寄去哪（域名/IP）、准备进入下一关！',
    howItWorks: [
      'Mixed Port (:7890) 同时兼容 HTTP 与 SOCKS5 代理协议。',
      'TUN Inbound 负责接收来自虚拟网卡的透明流量，并通过系统进程表识别源进程（如 chrome.exe、Game.exe）。',
      '所有入站流量都会被统一封装成标准的 Metadata（元信息对象），交给 DNS 与规则引擎处理。',
    ],
    pitfalls: [
      {
        myth: '“7890 端口就是 Clash 全部的工作方式。”',
        truth: '7890 只是代理端口入站之一，TUN 虚拟网卡是另一条更底层的透明入站通道。',
      },
    ],
    relatedTopics: ['system-proxy-vs-tun', 'allow-lan-principle', 'clash-dns'],
  },

  'clash-dns': {
    id: 'clash-dns',
    title: 'Clash DNS 引擎 (Fake-IP vs Real-IP)',
    category: '模式二 · Clash 核心',
    layerTag: '域名解析与映射大脑',
    analogyTitle: '给你发“临时号码牌”的极速前台小本本',
    analogy:
      '传统 Real-IP 像去银行排队：你问“谷歌在哪”，前台得先打电话给上级查真实地址，等半天还可能被坏人报假地址（DNS 污染）。而 Fake-IP 像火锅店叫号：前台 0 毫秒直接发你一张假号牌 198.18.0.11，同时在小本本记下“11 号 = google.com”，等你真要走代理出门时，直接把“google.com”发给海外服务器去查，又快又绝对无污染！',
    howItWorks: [
      'Fake-IP 使用 RFC 2544 保留网段 198.18.0.0/16（公网上永远不会用到这个段，绝不撞车）。',
      '浏览器查域名时，Clash 不发任何网络请求，0ms 从内存池里分一个假 IP 返回给浏览器，并写入“假 IP ⇄ 域名”映射表。',
      '若最终命中 PROXY：Clash 从小本本还原域名，把【域名】加密发给海外节点做远程解析，本地零 DNS 泄露。',
      '若最终命中 DIRECT（如 bilibili.com）：Clash 此时再向国内 DNS 查真实国内 CDN IP 直接连过去，完全不耽误看视频。',
    ],
    codeLabel: 'Clash 开启 Fake-IP 的核心配置',
    codeSnippet: 'dns:\n  enable: true\n  enhanced-mode: fake-ip\n  fake-ip-range: 198.18.0.1/16',
    pitfalls: [
      {
        myth: '“我 ping google.com 出来个 198.18.0.11，延迟 0ms，是不是出 Bug 了？”',
        truth: '不是 Bug，恭喜你！看到 198.18.0.x 正说明 Fake-IP 正在完美工作。0ms 响应的是你本机内存里的 Clash-TUN，并不是海外服务器的真实延迟。',
      },
    ],
    relatedTopics: ['fakeip-principle', 'geoip-no-resolve-trap', 'upstream-dns'],
    demoExperimentId: 'lab-clash-fakeip',
  },

  'clash-rules': {
    id: 'clash-rules',
    title: '规则瀑布流引擎 (Rule Waterfall)',
    category: '模式二 · Clash 核心',
    layerTag: '分流决策中心',
    analogyTitle: '像自上而下的“多层筛子”，掉进第一层符合的口子就立刻放行',
    analogy:
      '和 Windows 路由表的“最长前缀匹配”完全不同！Clash 的规则列表是严格【从第 1 行往下逐行比对】的，谁排在上面谁先说话，一旦命中就立刻停止，不再看后面的规则。',
    howItWorks: [
      '规则主要分两大派系：纯域名规则（DOMAIN / DOMAIN-SUFFIX / DOMAIN-KEYWORD）和 IP 规则（IP-CIDR / GEOIP）。',
      '域名规则只看名字，0 毫秒就能判断完，完全不用查 DNS。',
      'IP/GEOIP 规则必须知道“真实 IP”才能查归属地（比如是不是中国 CN）。所以【域名规则必须写在 GEOIP 之前】，或者给 GEOIP 加上 no-resolve 参数！',
      '最后一行永远是兜底规则 MATCH，用来收留前面所有没命中的漏网之鱼。',
    ],
    codeLabel: '推荐的规则瀑布流顺序 (域名在上，GEOIP 带 no-resolve 在下)',
    codeSnippet: 'rules:\n  - DOMAIN-SUFFIX,google.com,PROXY\n  - DOMAIN-SUFFIX,bilibili.com,DIRECT\n  - IP-CIDR,8.8.8.8/32,PROXY,no-resolve\n  - GEOIP,CN,DIRECT,no-resolve\n  - MATCH,PROXY',
    pitfalls: [
      {
        myth: '“我开了 Fake-IP，就绝对不会发生本地 DNS 泄露了。”',
        truth: '大错特错！只要你在域名规则前面写了一条不带 no-resolve 的 GEOIP 或 IP-CIDR 规则，Clash 就被迫当场暂停，跑去问本地 DNS 要真实 IP，Fake-IP 瞬间破功！',
      },
    ],
    relatedTopics: ['geoip-no-resolve-trap', 'fakeip-principle', 'upstream-dns'],
    demoExperimentId: 'lab-clash-geoip-trap',
  },

  'upstream-dns': {
    id: 'upstream-dns',
    title: '本地上游 DNS (223.5.5.5 · 运营商 / 公共 DNS)',
    category: '模式二 · 外部解析服务',
    layerTag: '外部 DNS 服务器',
    analogyTitle: '本地的“114 查号台”——能查国内号码，但查海外会被监听或报假号',
    analogy:
      '如果你在 Real-IP 模式下，或者踩了“GEOIP 未加 no-resolve”的坑，Clash 就会打电话问本地 223.5.5.5：“请问 google.com 的真实 IP 是多少？”——结果不仅要等一轮网络往返（卡顿），运营商还清清楚楚知道了你想访问什么网站（DNS 泄露），甚至可能给你返回一个假地址（DNS 污染）！',
    howItWorks: [
      '对于国内直连网站（如 bilibili.com），查本地上游 DNS 是好事：能拿到离你家最近的国内高速 CDN 节点。',
      '对于需要走代理的海外网站（如 google.com），应尽量避免在本地查询上游 DNS，直接让 Fake-IP 把域名原样交给海外节点去查。',
    ],
    pitfalls: [
      {
        myth: '“DNS 泄露只是隐私问题，不影响上网速度。”',
        truth: '严重影响速度！触发本地 DNS 解析会让网页首包白白多等几十到几百毫秒，如果遭遇 DNS 污染还会直接打不开或证书报错。',
      },
    ],
    relatedTopics: ['geoip-no-resolve-trap', 'clash-dns', 'fakeip-principle'],
    demoExperimentId: 'lab-clash-geoip-trap',
  },

  'phys-nic': {
    id: 'phys-nic',
    title: '物理网卡 (防死循环的真实出口)',
    category: '模式二 · 真实硬件',
    layerTag: '真实物理出口 (Wi-Fi / Ethernet)',
    analogyTitle: '真正把加密包裹送上真实互联网的“实体货车”',
    analogy:
      '虚拟网卡 TUN 只是软件里的传送带，它自己连不上外面的世界！不管 Clash 决定走 DIRECT 直连还是走 PROXY 加密隧道，数据包最终都必须经由你电脑上真实存在的物理网卡（Wi-Fi 或网线）发出去。',
    howItWorks: [
      '致命难题：在 TUN 模式下，系统路由表把全世界 (0/1 & 128/1) 都指向了 Clash-TUN。那 Clash 自己往物理网卡发包时，岂不是又会被路由表抓回 Clash-TUN 陷入无限死循环？',
      '破局绝招（防环路机制）：Clash 给自己发出的所有出站 Socket 贴上特殊通行证——直接绑定物理网卡接口（Windows Interface Index / Linux SO_MARK / macOS IP_BOUND_IF），强制绕过系统路由表的 TUN 规则，直达物理网卡！',
    ],
    pitfalls: [
      {
        myth: '“开了 TUN 虚拟网卡，物理网卡就停工了。”',
        truth: '物理网卡永远是干实活的！TUN 只是在软件层把流量先拦截进 Clash 处理一遍，处理完加密/分流后还是必须靠物理网卡真正发出去。',
      },
    ],
    relatedTopics: ['anti-loop-principle', 'tun-nic', 'proxy-server'],
    demoExperimentId: 'lab-clash-fakeip',
  },

  'proxy-server': {
    id: 'proxy-server',
    title: '海外代理服务器 (Proxy Node)',
    category: '模式二 · 加密隧道终点',
    layerTag: '远端代理节点',
    analogyTitle: '你在海外雇的“专属保密代收发室”',
    analogy:
      '你的电脑和海外代理服务器之间拉了一条加密专线（VMess / VLESS / Trojan / Shadowsocks 等）。发出的包裹外面只写着代理服务器的地址，里面加密装着“请帮我访问 google.com”。代理服务器拆包后在海外查无污染 DNS、取回网页再加密传给你。',
    howItWorks: [
      '在 Fake-IP 模式下，Clash 发给代理服务器的是还原后的【域名 google.com】，绝不是 198.18.0.11！',
      '海外代理节点收到域名后，在境外自由完成 DNS 解析与连接，彻底免疫本地 DNS 污染和 SNI 阻断。',
    ],
    pitfalls: [
      {
        myth: '“如果开了 Fake-IP，发给代理服务器的是假 IP 198.18.0.11，服务器怎么认得？”',
        truth: '它当然不认得假 IP！所以 Clash 在出站前一定会查“内存小本本”，把 198.18.0.11 换回原始域名 google.com 再放进加密隧道发出去。',
      },
    ],
    relatedTopics: ['fakeip-principle', 'anti-loop-principle', 'phys-nic'],
    demoExperimentId: 'lab-clash-fakeip',
  },

  'direct-target': {
    id: 'direct-target',
    title: '直连目标 (bilibili.com / 绕过流量)',
    category: '模式二 · 直连目的地',
    layerTag: '不经代理直达',
    analogyTitle: '家门口就能直接买到的东西，没必要绕道海外代购',
    analogy:
      '访问国内网站（如 B 站、淘宝、微信）如果绕道海外服务器，既慢又浪费代理流量。命中 DIRECT 规则后，Clash 直接从物理网卡直连国内服务器，既快又省流量。但如果是 Game.exe 在系统代理模式下意外直连 8.8.8.8，那就是没被代理接管的“漏网之鱼”！',
    howItWorks: [
      '命中 DIRECT 时：Clash 绑定物理网卡直接与目标服务器建立常规连接，不经过海外节点。',
      '在 Fake-IP 模式下遇到 DIRECT：Clash 会在出站这一刻才去查本地国内 DNS 拿到最近的国内 CDN 节点 IP，既保证直连极速，又不影响代理域名。',
    ],
    pitfalls: [
      {
        myth: '“走了 Clash 的 DIRECT 直连，速度会比不开 Clash 慢很多。”',
        truth: '几乎没有损耗！只是本机内存多过了一道毫秒级转发，不绕海外服务器也不走代理节点带宽。',
      },
    ],
    relatedTopics: ['clash-rules', 'game', 'phys-nic'],
  },

  // === MODE 2 MECHANISMS & SWITCHES ===
  'system-proxy-vs-tun': {
    id: 'system-proxy-vs-tun',
    title: '入站模式对比：系统代理 (:7890) vs TUN 虚拟网卡',
    category: '模式二 · 核心原理对比',
    layerTag: '应用层约定 vs 系统层接管',
    analogyTitle: '“贴告示请大家自觉排队” vs “直接装道闸全员必经”',
    analogy:
      '系统代理就像在门口贴告示：“请大家把信投到 7890 号信箱”——浏览器很自觉会投进去，但游戏和命令行根本不看告示直接溜走了。TUN 虚拟网卡则是直接在小区唯一出口装了一道智能闸机（0/1 路由），不管谁出门都必须经过分拣！',
    howItWorks: [
      '系统代理（L4/L7）：仅修改 Windows 注册表里的代理地址 (127.0.0.1:7890)，不改系统路由表、不需要管理员权限；缺点是只支持读取系统代理的软件，不支持 UDP 游戏和大多数 CLI 工具。',
      'TUN 虚拟网卡（L3）：创建虚拟网卡并写入 0.0.0.0/1 + 128.0.0.0/1 路由，在操作系统底层拦截所有 TCP/UDP 流量；缺点是需要管理员权限，且必须靠防环路机制防止死循环。',
    ],
    pitfalls: [
      {
        myth: '“TUN 模式和系统代理必须同时开才最稳。”',
        truth: '开启 TUN 模式后，其实连系统代理都可以关掉！因为浏览器不走系统代理时同样会被 TUN 虚拟网卡稳稳接管，还减少了部分软件代理环境变量冲突。',
      },
    ],
    relatedTopics: ['tun-nic', 'tun-split-route', 'game'],
    demoExperimentId: 'lab-clash-game-bypass',
  },

  'tun-split-route': {
    id: 'tun-split-route',
    title: 'TUN 路由黑魔法：为什么是 0.0.0.0/1 + 128.0.0.0/1？',
    category: '模式二 · 路由表精髓',
    layerTag: '最长前缀匹配巧用',
    analogyTitle: '把“全世界”拆成“东半球 + 西半球”，凭更精细的名义和平接管！',
    analogy:
      '物理网卡原本占着 0.0.0.0/0（代表全世界）。Clash 不粗暴删掉它，而是往表里塞进两条新路由：0.0.0.0/1（覆盖前半个世界 0.x~127.x）和 128.0.0.0/1（覆盖后半个世界 128.x~255.x）。两块拼起来还是全世界，但因为 /1 比 /0 更精确，操作系统永远优先选 Clash-TUN！',
    howItWorks: [
      'IPv4 地址的第一个二进制比特只有两种可能：要么是 0（十进制 0~127 开头），要么是 1（十进制 128~255 开头）。',
      '0.0.0.0/1（掩码 128.0.0.0）匹配所有第 1 位为 0 的 IP；128.0.0.0/1 匹配所有第 1 位为 1 的 IP。',
      '它们俩合体 = 100% 全部 IPv4，但前缀长度是 /1 > /0，依据最长前缀匹配铁律无条件压倒物理网卡的 0.0.0.0/0！',
      '好处：退出 Clash 时只需删掉这两条 /1 路由，物理网卡原本的 0.0.0.0/0 毫发无损，绝对不会把你电脑弄断网。',
    ],
    pitfalls: [
      {
        myth: '“路由表里出现 0.0.0.0/1 和 128.0.0.0/1 是中病毒或路由表错乱了。”',
        truth: '这是 OpenVPN、WireGuard、Tailscale、Clash TUN 等几乎所有现代 VPN/虚拟网卡软件的标准教科书级技巧！',
      },
    ],
    relatedTopics: ['lpm-principle', 'tun-nic', 'anti-loop-principle'],
    demoExperimentId: 'lab-clash-game-bypass',
  },

  'fakeip-principle': {
    id: 'fakeip-principle',
    title: 'DNS 原理：Fake-IP (198.18.0.0/16) 为何又快又防污染？',
    category: '模式二 · DNS 架构',
    layerTag: '内存映射黑科技',
    analogyTitle: '先发号牌秒进场，出门再按本子还原真名',
    analogy:
      '传统 Real-IP 每次打开网页都要先苦等本地 DNS 解析真实 IP，既慢又容易被塞假 IP。Fake-IP 直接把本地 DNS 查询时间压缩到 0 毫秒：先返回一个 198.18.0.x 假地址骗浏览器立刻发包，Clash 拦截后再翻开“内存小本本”把假 IP 换回真域名！',
    howItWorks: [
      '步骤 1：Chrome 问“google.com 的 IP 是啥？” → Clash 不发任何外网请求，0ms 回答“198.18.0.11”，同时在内存记下 198.18.0.11 ⇄ google.com。',
      '步骤 2：Chrome 立刻向 198.18.0.11 发包 → 命中 198.18.0.0/16 路由掉进 Clash-TUN。',
      '步骤 3：Clash 查小本本还原域名 google.com，命中 PROXY 规则，把【域名】直接加密发给海外代理服务器解析访问。',
    ],
    pitfalls: [
      {
        myth: '“Fake-IP 会把我的假 IP 泄露给目标网站或导致软件崩溃。”',
        truth: '假 IP 永远只存在于你电脑本机内存与虚拟网卡之间，绝不会发到公网上！极少数依赖真实 IP 做局域网验证的软件，可把它们的域名加入 fake-ip-filter 白名单排除。',
      },
    ],
    relatedTopics: ['clash-dns', 'geoip-no-resolve-trap', 'proxy-server'],
    demoExperimentId: 'lab-clash-fakeip',
  },

  'geoip-no-resolve-trap': {
    id: 'geoip-no-resolve-trap',
    title: '规则陷阱：GEOIP,CN 位置与 no-resolve 的秘密',
    category: '模式二 · 必懂避坑',
    layerTag: 'DNS 泄露与卡顿元凶',
    analogyTitle: '明明可以凭“姓名”直接放行，却硬要查“身份证号”导致当场卡住！',
    analogy:
      '谷歌来敲门时手里只拿着域名“google.com”。如果门口第一关摆着一条没加 no-resolve 的 GEOIP,CN（必须查真实 IP 归属地），门卫就会喊“停！你没带真实 IP 我没法判断你是不是中国人”，然后强行打电话问本地 223.5.5.5 查 google.com 的 IP——于是既卡顿又向国内 DNS 泄露了你在访问谷歌！',
    howItWorks: [
      '触发条件：请求目标是域名 + 遇到 IP 类规则（GEOIP / IP-CIDR）+ 该规则没有写 no-resolve。',
      '后果：规则匹配被迫暂停，哪怕开启了 Fake-IP 也会强行向上游 DNS 发起真实 IP 解析！',
      '正确写法 1：把所有 DOMAIN 域名规则放在前面，把 GEOIP,CN 放到靠近末尾（MATCH 之前）。',
      '正确写法 2：在不需要对域名触发解析的 IP/GEOIP 规则末尾加上 `,no-resolve`，告诉 Clash：“如果来的是域名，直接跳过这条，别去查 DNS！”',
    ],
    codeLabel: '错误写法 vs 正确写法对照',
    codeSnippet: '# ❌ 错误：GEOIP 放前面且无 no-resolve，疯狂泄露 DNS\n- GEOIP,CN,DIRECT\n- DOMAIN-SUFFIX,google.com,PROXY\n\n# ✅ 正确：域名规则在前，IP/GEOIP 加 no-resolve 或靠后\n- DOMAIN-SUFFIX,google.com,PROXY\n- GEOIP,CN,DIRECT,no-resolve\n- MATCH,PROXY',
    pitfalls: [
      {
        myth: '“给 GEOIP,CN 加上 no-resolve 会导致所有国内网站都无法直连！”',
        truth: '不会！因为主流国内网站早已靠前面的 DOMAIN 域名规则或国内域名列表命中了 DIRECT；no-resolve 只会跳过纯域名请求，遇到纯 IP 连接（如游戏/微信直连 IP）时 GEOIP 依然会正常生效。',
      },
    ],
    relatedTopics: ['clash-rules', 'upstream-dns', 'fakeip-principle'],
    demoExperimentId: 'lab-clash-geoip-trap',
  },

  'allow-lan-principle': {
    id: 'allow-lan-principle',
    title: '开关原理：Allow LAN (127.0.0.1 vs 0.0.0.0)',
    category: '模式二 · 局域网共享',
    layerTag: '端口监听范围',
    analogyTitle: '“只给自己人开的小窗” vs “向整栋楼开放的大窗”',
    analogy:
      '127.0.0.1 是电脑的“自言自语通道”，外面的设备敲门根本听不见；0.0.0.0 则是监听电脑上所有网卡接口（包括 Wi-Fi 和有线网口），允许同局域网的手机、平板、游戏机借用你电脑的代理服务。',
    howItWorks: [
      'Allow LAN = false：仅绑定 127.0.0.1:7890，局域网设备访问 192.168.50.100:7890 会立刻收到 TCP RST (Connection Refused)。',
      'Allow LAN = true：绑定 0.0.0.0:7890，你的笔记本相当于变成了局域网里的软路由/代理服务器。',
    ],
    codeLabel: 'Clash 配置文件对应参数',
    codeSnippet: 'allow-lan: true\nbind-address: "*"\nmixed-port: 7890',
    pitfalls: [
      {
        myth: '“开了 Allow LAN，我手机连着同一个 Wi-Fi 就会自动走电脑代理。”',
        truth: '不会自动走！还需要在手机 Wi-Fi 详情里手动把 HTTP 代理设为“电脑局域网 IP + 端口 7890”。',
      },
    ],
    relatedTopics: ['lan-device', 'clash-inbound', 'ics-isolation'],
    demoExperimentId: 'lab-clash-allow-lan',
  },

  'anti-loop-principle': {
    id: 'anti-loop-principle',
    title: '核心黑科技：Socket 绑定物理网卡 / 跳过 TUN 防死循环',
    category: '模式二 · 架构精髓',
    layerTag: '防路由环路 (Anti-Loop)',
    analogyTitle: '“邮局自己的运货车贴上 VIP 通行证，过道闸时直接放行不再二次安检！”',
    analogy:
      '想想看：TUN 虚拟网卡把电脑上【所有流量】都拦截进了 Clash。当 Clash 把流量加密好准备寄给海外代理服务器时，这个加密包也是电脑发出的流量——如果不做特殊处理，它一出门就会再次被 TUN 路由表拦截回 Clash，无限套娃把 CPU 跑死！',
    howItWorks: [
      '为了打破这个死循环，Clash 自己向外发包（无论是连海外代理服务器，还是 DIRECT 直连国内网站）时，都会动用操作系统底层权限。',
      'Windows 下使用 Socket 绑定物理网卡索引 (IP_UNICAST_IF) 或驱动级排除；Linux 下使用路由标记 (SO_MARK + ip rule 独立路由表)；macOS 下使用 IP_BOUND_IF。',
      '这样一来，普通软件的包走“系统路由表 → Clash-TUN → Clash 核心”，而 Clash 核心发出的出站包直接走虚线“跳过 TUN 路由 → 物理网卡 → 互联网”，形成完美的单向闭环！',
    ],
    pitfalls: [
      {
        myth: '“Clash 防死循环只是把代理服务器的 IP 加入路由表白名单而已。”',
        truth: '早期老 VPN 确实靠写静态白名单路由，但现代 Clash 面对几十上百个节点和 DIRECT 直连目标，靠绑定物理网卡接口 (auto-detect-interface: true) 才是彻底且优雅的通用方案！',
      },
    ],
    relatedTopics: ['tun-nic', 'phys-nic', 'tun-split-route'],
    demoExperimentId: 'lab-clash-fakeip',
  },
} satisfies Record<string, KnowledgeArticle>;
