import type {
  ClashConfig,
  ClashNodeId,
  ClashScenarioId,
  DualNicConfig,
  DualNicNodeId,
  DualNicScenarioId,
  LabMode,
  RouteEntry,
} from '../simulation/types';

export type KnowledgeTopicId =
  | DualNicNodeId
  | ClashNodeId
  | 'lpm-principle'
  | 'eth-gateway-danger'
  | 'static-route-cmd'
  | 'ics-isolation'
  | 'wifi-failover'
  | 'system-proxy-vs-tun'
  | 'fakeip-principle'
  | 'geoip-no-resolve-trap'
  | 'allow-lan-principle'
  | 'anti-loop-principle'
  | 'tun-split-route';

export interface GuidedExperiment {
  id: string;
  mode: LabMode;
  shortTitle: string;
  question: string;
  summary: string;
  dualConfig?: DualNicConfig;
  dualScenario?: DualNicScenarioId;
  clashConfig?: ClashConfig;
  clashScenario?: ClashScenarioId;
  focusTopicId?: KnowledgeTopicId;
}

export interface KnowledgeArticle {
  id: KnowledgeTopicId;
  title: string;
  category: string;
  layerTag: string;
  analogyTitle: string;
  analogy: string;
  howItWorks: string[];
  codeLabel?: string;
  codeSnippet?: string;
  pitfalls: Array<{ myth: string; truth: string }>;
  relatedTopics: KnowledgeTopicId[];
  demoExperimentId?: string;
}

export const DUAL_NIC_GUIDED_LABS: GuidedExperiment[] = [
  {
    id: 'lab-dual-leak',
    mode: 'dual-nic',
    shortTitle: '实验 1：外网断连泄漏',
    question: '为什么 Wi-Fi 一断，外网流量会污染内网？',
    summary: '模拟“Wi-Fi 断开 + 有线网卡误填默认网关”，亲眼看到公网包倒灌进纯净内网。',
    dualConfig: {
      wifiEnabled: false,
      ethGatewayEnabled: true,
      staticRouteEnabled: false,
      icsEnabled: false,
    },
    dualScenario: 'baidu',
    focusTopicId: 'eth-gateway-danger',
  },
  {
    id: 'lab-dual-clean-block',
    mode: 'dual-nic',
    shortTitle: '实验 2：纯净内网防泄漏',
    question: '留空内网默认网关后，断网还会泄漏吗？',
    summary: '留空有线默认网关：Wi-Fi 断开后外网包在本机内核直接被拦下，内网零污染且 NAS 照常畅通。',
    dualConfig: {
      wifiEnabled: false,
      ethGatewayEnabled: false,
      staticRouteEnabled: false,
      icsEnabled: false,
    },
    dualScenario: 'baidu',
    focusTopicId: 'nic-eth',
  },
  {
    id: 'lab-dual-static',
    mode: 'dual-nic',
    shortTitle: '实验 3：静态路由救活跨网段',
    question: '不填内网网关，怎么访问 10.0.0.5？',
    summary: '用一条 route -p 永久静态路由精准指路，比 0.0.0.0/0 前缀更长 (/24 > /0)，安全连通子网。',
    dualConfig: {
      wifiEnabled: true,
      ethGatewayEnabled: false,
      staticRouteEnabled: true,
      icsEnabled: false,
    },
    dualScenario: 'subnet',
    focusTopicId: 'static-route-cmd',
  },
  {
    id: 'lab-dual-ics',
    mode: 'dual-nic',
    shortTitle: '实验 4：验证双网卡隔离与破防',
    question: '插了两张网卡，NAS 能蹭笔记本的 Wi-Fi 上网吗？',
    summary: '默认情况下 Windows 拒绝转发非本机包；但开启 ICS/网桥后会瞬间打通隔离墙！',
    dualConfig: {
      wifiEnabled: true,
      ethGatewayEnabled: false,
      staticRouteEnabled: false,
      icsEnabled: false,
    },
    dualScenario: 'nas_to_internet',
    focusTopicId: 'ics-isolation',
  },
];

export const CLASH_GUIDED_LABS: GuidedExperiment[] = [
  {
    id: 'lab-clash-fakeip',
    mode: 'clash',
    shortTitle: '实验 1：Fake-IP 秒回与防环路',
    question: 'Fake-IP 是怎么做到 0ms 响应又不死循环的？',
    summary: '观察 Clash 签发 198.18.0.11 假 IP、出站还原域名，并绑定物理网卡跳过 TUN 防死循环。',
    clashConfig: {
      inboundMode: 'tun',
      dnsMode: 'fake_ip',
      geoipBeforeDomain: false,
      geoipNoResolve: true,
      allowLan: false,
    },
    clashScenario: 'chrome_google',
    focusTopicId: 'fakeip-principle',
  },
  {
    id: 'lab-clash-game-bypass',
    mode: 'clash',
    shortTitle: '实验 2：为什么游戏不走代理？',
    question: '开了系统代理，为什么游戏和终端还是直连？',
    summary: '系统代理下 Game.exe 绕过 :7890 裸连；随后切到 TUN 模式看看 0.0.0.0/1 如何强行抓包。',
    clashConfig: {
      inboundMode: 'system_proxy',
      dnsMode: 'fake_ip',
      geoipBeforeDomain: false,
      geoipNoResolve: true,
      allowLan: false,
    },
    clashScenario: 'game_8888',
    focusTopicId: 'system-proxy-vs-tun',
  },
  {
    id: 'lab-clash-geoip-trap',
    mode: 'clash',
    shortTitle: '实验 3：GEOIP 没加 no-resolve 陷阱',
    question: '为什么规则顺序写错会导致卡顿和 DNS 泄露？',
    summary: '把 GEOIP,CN 放前面且不加 no-resolve，看看 Clash 如何被迫暂停并向国内 DNS 泄露域名！',
    clashConfig: {
      inboundMode: 'tun',
      dnsMode: 'fake_ip',
      geoipBeforeDomain: true,
      geoipNoResolve: false,
      allowLan: false,
    },
    clashScenario: 'chrome_google',
    focusTopicId: 'geoip-no-resolve-trap',
  },
  {
    id: 'lab-clash-allow-lan',
    mode: 'clash',
    shortTitle: '实验 4：局域网共享代理 (Allow LAN)',
    question: '手机/Switch 怎么借电脑的 Clash 上网？',
    summary: '观察 Allow LAN 开启后监听从 127.0.0.1 变为 0.0.0.0:7890，放行局域网设备代理请求。',
    clashConfig: {
      inboundMode: 'tun',
      dnsMode: 'fake_ip',
      geoipBeforeDomain: false,
      geoipNoResolve: true,
      allowLan: true,
    },
    clashScenario: 'lan_device',
    focusTopicId: 'allow-lan-principle',
  },
];

export const ALL_GUIDED_LABS: GuidedExperiment[] = [
  ...DUAL_NIC_GUIDED_LABS,
  ...CLASH_GUIDED_LABS,
];

export const KNOWLEDGE_BASE: Record<KnowledgeTopicId, KnowledgeArticle> = {
  // === MODE 1 NODES ===
  app: {
    id: 'app',
    title: '应用程序 (浏览器 / SSH / 文件共享)',
    category: '模式一 · 流量源头',
    layerTag: '应用层 (L7)',
    analogyTitle: '就像在办公室写好收件地址的“寄件人”',
    analogy:
      '浏览器、文件管理器或 SSH 终端只管填好“我要寄给谁（目标域名或 IP）”，它并不知道你的电脑插了几张网卡，也不决定走 Wi-Fi 还是走网线——那是操作系统快递分拣中心（路由表）的工作。',
    howItWorks: [
      '当你在浏览器输入 baidu.com 或在资源管理器输入 \\\\192.168.50.10 时，应用先通过系统接口（Socket API）向操作系统申请建立连接。',
      '如果是域名，应用会先请操作系统查 DNS 把域名翻译成数字 IP（例如 110.242.68.66）。',
      '随后应用把数据包交给 Windows 内核协议栈，自己安静等待回信，全程不需要手动挑选网卡。',
    ],
    pitfalls: [
      {
        myth: '“我可以在浏览器里设置让百度走 Wi-Fi、让 NAS 走网线。”',
        truth: '普通应用并不控制物理网卡选择，真正决定走哪张网卡的是操作系统的路由表 (route print)。',
      },
    ],
    relatedTopics: ['route-engine', 'lpm-principle', 'nic-wifi', 'nic-eth'],
    demoExperimentId: 'lab-dual-static',
  },

  'route-engine': {
    id: 'route-engine',
    title: 'Windows 路由表引擎 (LPM 最长前缀匹配)',
    category: '模式一 · 核心大脑',
    layerTag: '网络层 (L3 内核)',
    analogyTitle: '就像快递总站墙上的《分拣路线总表》',
    analogy:
      '每个数据包离开电脑前，都必须先经过这里查表。查表有一条铁律叫“谁写得越具体，就听谁的”——比如表里同时写着“发往全中国走 A 门 (0.0.0.0/0)”和“发往上海市浦东区走 B 门 (192.168.50.0/24)”，去浦东的包裹一定优先走 B 门！',
    howItWorks: [
      '第 1 步（筛选候选）：引擎拿目标 IP 和路由表里每一行的“网络目标 + 掩码”做按位与运算，挑出所有能涵盖该目标 IP 的条目。',
      '第 2 步（最长前缀优先）：在所有命中的条目里，掩码位数越长（如 /24 长于 /16，/16 长于 /0）说明地址范围越精确，优先级绝对最高！',
      '第 3 步（跃点数决胜）：如果两条路由前缀长度一模一样（比如两张网卡都有 0.0.0.0/0 默认路由），系统就选跃点数 (Metric) 更小的那一张网卡。',
      '第 4 步（找不到就丢弃）：如果一张表里没有任何条目匹配，系统直接报错“目标网络不可达”，包根本不会离开电脑——这正是保护纯净内网零泄漏的关键。',
    ],
    codeLabel: '在 Windows 命令行查看真实路由表',
    codeSnippet: 'route print -4',
    pitfalls: [
      {
        myth: '“路由表是从第一行往下匹配的，谁排在上面就走谁。”',
        truth: '错！Windows 路由表不是按上下顺序，而是严格按“最长前缀匹配 (LPM) → 最小跃点数 (Metric)”决策。',
      },
    ],
    relatedTopics: ['lpm-principle', 'eth-gateway-danger', 'static-route-cmd'],
    demoExperimentId: 'lab-dual-leak',
  },

  'nic-wifi': {
    id: 'nic-wifi',
    title: '无线网卡 Wi-Fi (外网唯一默认出口)',
    category: '模式一 · 物理网卡',
    layerTag: '数据链路层 + 网络层 (L2/L3)',
    analogyTitle: '通往外网世界的大门（带“全城通用兜底路线”）',
    analogy:
      '无线网卡连着家里能上互联网的宽带路由器。因为它是唯一允许填“默认网关 (192.168.1.1)”的网卡，所以所有没被内网规则认领的公网地址（百度、微信、GitHub），都会统一从这扇门寄出去。',
    howItWorks: [
      '连接 Wi-Fi 后，路由器通过 DHCP 自动发给笔记本三件套：本机 IP (192.168.1.105)、子网掩码 (255.255.255.0) 和默认网关 (192.168.1.1)。',
      '因为获得了默认网关，Windows 自动在路由表写入一条 0.0.0.0/0 指向 192.168.1.1（跃点数 Metric 25）。',
      '一旦 Wi-Fi 突然断开，Windows 会立即撤掉这条默认路由。此时如果有线网卡留空了网关，外网流量就会安全停在本机；如果误填了有线网关，外网流量就会立刻倒灌进内网！',
    ],
    pitfalls: [
      {
        myth: '“插了网线电脑就会自动优先走网线，Wi-Fi 就彻底没用了。”',
        truth: '只要有线网卡把默认网关留空，它就不会抢 0.0.0.0/0 的外网出口，Wi-Fi 照样稳稳负责全部外网流量，网线专心跑高速内网！',
      },
    ],
    relatedTopics: ['wifi-failover', 'nic-eth', 'eth-gateway-danger'],
    demoExperimentId: 'lab-dual-leak',
  },

  'nic-eth': {
    id: 'nic-eth',
    title: '有线网卡 Ethernet (纯净内网专用出口)',
    category: '模式一 · 物理网卡',
    layerTag: '数据链路层 + 网络层 (L2/L3)',
    analogyTitle: '只负责给小区内部送货的“专属内部通道”',
    analogy:
      '把有线网卡的 IP 设为 192.168.50.100、掩码 255.255.255.0，并且【故意把默认网关留空】，就等于给门卫立下规矩：只有寄往 192.168.50.x 本小区（或者我亲自签字放行的 10.0.0.x 实验室）的包裹才准走这扇门，其他外网包裹一律不收！',
    howItWorks: [
      '即使默认网关留空，只要配置了 IP (192.168.50.100) 和掩码 (255.255.255.0)，Windows 就会自动生成一条 192.168.50.0/24 “在链路上 (On-link)” 的直连路由。',
      '所以访问同网段 NAS (192.168.50.10) 根本不需要默认网关，直接通过 ARP 协议找到 NAS 的网卡 MAC 地址点对点传输，跑满千兆/2.5G 速率。',
      '正因为没有默认网关，它不会产生 0.0.0.0/0 路由，彻底杜绝 Wi-Fi 掉线时外网软件偷偷往内网发包污染环境。',
    ],
    codeLabel: '推荐的有线网卡 IPv4 纯净配置',
    codeSnippet: 'IP 地址: 192.168.50.100\n子网掩码: 255.255.255.0\n默认网关: (留空！切勿填写)\n首选 DNS: (留空)',
    pitfalls: [
      {
        myth: '“不填默认网关，我就连不上家庭 NAS 和同网段打印机了。”',
        truth: '完全不会！同一子网 (192.168.50.0/24) 内的设备通信不经过网关，直接靠二层交换机直达。只有跨网段（比如访问 10.0.0.5）才需要静态路由指明下一跳。',
      },
    ],
    relatedTopics: ['eth-gateway-danger', 'static-route-cmd', 'nas'],
    demoExperimentId: 'lab-dual-clean-block',
  },

  internet: {
    id: 'internet',
    title: '互联网 (公网目标 · baidu.com)',
    category: '模式一 · 外部网络',
    layerTag: '公网 IPv4 (WAN)',
    analogyTitle: '小区大门之外的整个真实世界',
    analogy:
      '公网 IP（如 110.242.68.66）在全球是唯一的，必须经过家里连宽带的 Wi-Fi 路由器和运营商骨干网才能送到。相反，像 10.0.0.5 或 192.168.50.10 这种“小区内部门牌号（私网 IP）”一旦被错发到公网上，运营商路由器看都不看直接丢进垃圾桶。',
    howItWorks: [
      '公网地址不在任何本地私网网段内，因此只能匹配 0.0.0.0/0 默认路由。',
      '如果在未配置静态路由的情况下访问 10.0.0.5，数据包会错误地沿着 Wi-Fi 默认路由冲进互联网，最终被运营商丢弃导致超时。',
    ],
    pitfalls: [
      {
        myth: '“只要能上网，访问 10.0.0.5 路由器总会帮我找到的。”',
        truth: '外网路由器根本不知道你家庭内网后端有个 10.0.0.5，必须用静态路由把 10.0.0.0/24 指向内网路由器 192.168.50.1。',
      },
    ],
    relatedTopics: ['nic-wifi', 'subnet', 'static-route-cmd'],
  },

  switch: {
    id: 'switch',
    title: '家庭内网交换机 (192.168.50.0/24)',
    category: '模式一 · 纯净内网',
    layerTag: '数据链路层 (L2 交换)',
    analogyTitle: '小区内部的“高速同城分拣转盘”',
    analogy:
      '交换机非常纯粹，它不看 IP 地址也不懂什么互联网，它只认每台设备网卡上刻死的 MAC 硬件地址。谁和谁插在同一个交换机网段里，就能直接高速互传文件，完全不用经过外部网络。',
    howItWorks: [
      '交换机维护一张“MAC 地址 ↔ 物理网口”的转发表，笔记本传文件给 NAS 时直接在对应网口间硬件级转发。',
      '因为本网段不接入宽带外网，因此被称为“纯净内网”（常见于科研实验室、工业内网、家庭影音/监控存储隔离网）。',
    ],
    pitfalls: [
      {
        myth: '“插在交换机上的设备，只要笔记本连了 Wi-Fi 就能一起上网。”',
        truth: '默认绝对不行！笔记本电脑不是路由器，不会自动把交换机的流量桥接到 Wi-Fi 上。',
      },
    ],
    relatedTopics: ['nas', 'router', 'ics-isolation'],
  },

  nas: {
    id: 'nas',
    title: '家庭 NAS (192.168.50.10)',
    category: '模式一 · 内网设备',
    layerTag: '同网段终端主机',
    analogyTitle: '放在纯净内网里的“私人保险箱/大硬盘”',
    analogy:
      'NAS 存放着家庭照片、代码备份或机密数据，刻意放在无外网的纯净内网中以防黑客扫描或勒索病毒。笔记本用有线直连它传数据飞快，而且哪怕拔掉外网 Wi-Fi，访问 NAS 也完全不受影响。',
    howItWorks: [
      'NAS 的 IP 是 192.168.50.10，与笔记本有线网卡 192.168.50.100 处于同一个 /24 子网。',
      '笔记本访问它时命中 192.168.50.0/24 “在链路上”直连路由，延迟通常 < 1ms。',
      '反过来，即使 NAS 遭到恶意配置试图把笔记本作为网关偷连互联网，Windows 默认关闭 IP 转发也会直接拦截。',
    ],
    pitfalls: [
      {
        myth: '“我电脑同时连着外网 Wi-Fi 和内网 NAS，NAS 会不会被外网黑客直接扫描到？”',
        truth: '只要不开网桥/ICS，外网黑客无法通过你的路由表直接路由到 NAS。双网卡默认是严格隔离的两条独立通道。',
      },
    ],
    relatedTopics: ['nic-eth', 'ics-isolation', 'switch'],
    demoExperimentId: 'lab-dual-ics',
  },

  router: {
    id: 'router',
    title: '内网路由器 (192.168.50.1)',
    category: '模式一 · 内网三层网关',
    layerTag: '网络层 (L3 转发)',
    analogyTitle: '负责连接“本小区”与“隔壁 10 号实验室”的摆渡车',
    analogy:
      '它自己并不连互联网，只是负责把 192.168.50.0/24 和它身后的 10.0.0.0/24 两个内网段连起来。你不能把它设为电脑的“默认网关”（否则外网流量会全扔给它），但可以用静态路由告诉电脑：“只有去 10.0.0.x 的包才交给这位摆渡车司机！”',
    howItWorks: [
      '内网路由器一只脚踩在 192.168.50.0/24（地址 192.168.50.1），另一只脚踩在 10.0.0.0/24。',
      '当你添加了 route -p add 10.0.0.0/24 192.168.50.1 后，笔记本发往 10.0.0.5 的包会先把二层目标 MAC 填成内网路由器，路由器收到后再转发进 10.0.0.0/24 网段。',
    ],
    pitfalls: [
      {
        myth: '“既然要通过 192.168.50.1 才能去 10.0.0.5，那我直接在网卡里把默认网关填 192.168.50.1 不就完了？”',
        truth: '大错特错！填默认网关会把 0.0.0.0/0（全世界）都指给它：Wi-Fi 在线时因 Metric 更高反而走错 Wi-Fi，Wi-Fi 断线时又会把所有外网包泄漏给它！正确做法是留空默认网关 + 加一条精准静态路由。',
      },
    ],
    relatedTopics: ['static-route-cmd', 'eth-gateway-danger', 'subnet'],
    demoExperimentId: 'lab-dual-static',
  },

  subnet: {
    id: 'subnet',
    title: '实验室子网服务器 (10.0.0.5)',
    category: '模式一 · 跨网段内网目标',
    layerTag: '内网子网 (10.0.0.0/24)',
    analogyTitle: '藏在内网路由器后面的“二期园区机房”',
    analogy:
      '它虽然也是你家/公司的内网设备，但它的网段 (10.0.0.x) 和你笔记本的有线口 (192.168.50.x) 不在同一个号段。笔记本天生只认识直连号段，必须靠你手动贴一张“指路牌”（永久静态路由）才能找到它。',
    howItWorks: [
      '没加静态路由时，系统查表发现 10.0.0.5 不在 192.168.50.0/24 里，只好兜底丢给 Wi-Fi 的 0.0.0.0/0 发往公网，结果连接超时。',
      '加上 10.0.0.0/24 → 192.168.50.1 静态路由后，/24 掩码稳稳胜过 Wi-Fi 的 /0 默认路由，瞬间精准连通！',
    ],
    codeLabel: '一键打通跨网段子网的永久静态路由命令',
    codeSnippet: 'route -p add 10.0.0.0 mask 255.255.255.0 192.168.50.1',
    pitfalls: [
      {
        myth: '“route add 加完重启电脑就失效了。”',
        truth: '记得带上 -p 参数（Persistent，永久），这样写入注册表后重启电脑依然自动生效。',
      },
    ],
    relatedTopics: ['static-route-cmd', 'router', 'lpm-principle'],
    demoExperimentId: 'lab-dual-static',
  },

  // === MODE 1 MECHANISMS & SWITCHES ===
  'lpm-principle': {
    id: 'lpm-principle',
    title: '核心原理：最长前缀匹配 (Longest Prefix Match)',
    category: '网络底层核心算法',
    layerTag: '路由表铁律',
    analogyTitle: '“地址写得越精确，优先级就绝对越高”',
    analogy:
      '假设有三条规则都能匹配“北京市海淀区中关村大街1号”：\n① 地球任意地址 (/0)\n② 中国北京市 (/16)\n③ 北京市海淀区中关村 (/24)\n路由引擎永远毫不犹豫选择最具体的 ③ (/24)，完全不管 ① 的运费（跃点数）有多便宜！',
    howItWorks: [
      'IPv4 地址一共有 32 个二进制位。斜杠后面的数字（如 /24、/1、/0）叫做“前缀长度”，代表前多少位必须完全一致。',
      '/32 精确到单台主机，/24 精确到一个小型局域网（256 个地址），/1 覆盖半个地球，/0 (0.0.0.0/0) 代表兜底全世界。',
      '匹配规则优先级：先比前缀长度（数字越大越优先）→ 前缀长度完全相同时，才比跃点数 Metric（数字越小越优先）。',
      '记住这个铁律，你不仅看懂了双网卡分流，也顺手看懂了 Clash TUN 模式用 /1 劫持 /0 的全部秘密！',
    ],
    pitfalls: [
      {
        myth: '“我把 Wi-Fi 的跃点数改小到 1，就能让它压过 192.168.50.0/24 的路由。”',
        truth: '不行！跃点数只在“前缀长度相同”时起作用。/24 永远无条件击败 /0，哪怕 /0 的跃点数是 1、/24 的跃点数是 999。',
      },
    ],
    relatedTopics: ['route-engine', 'tun-split-route', 'static-route-cmd'],
  },

  'wifi-failover': {
    id: 'wifi-failover',
    title: '开关原理：Wi-Fi 断连与默认路由故障转移',
    category: '模式一 · 开关解析',
    layerTag: '动态路由变化',
    analogyTitle: '“正门一关，系统会自动找备用大门——哪怕备用门通向机密内网”',
    analogy:
      '平时 Wi-Fi 在线，它负责所有外网请求。可一旦 Wi-Fi 掉线，系统立刻把 Wi-Fi 的 0.0.0.0/0 路由删掉。如果此时你的有线网卡还留着一条 0.0.0.0/0 默认路由，所有外网流量就会瞬间“溃坝”冲进纯净内网！',
    howItWorks: [
      '当 Wi-Fi 断开时，操作系统检测到链路 Down，自动清除所有绑定在 Wi-Fi 接口上的路由记录。',
      '后台不断重试的浏览器、微信、Windows Update 会继续发包，路由引擎重新查表。',
      '若内网网卡已留空默认网关：路由表无 0.0.0.0/0，所有外网包在内核安全拦截，内网丝毫不受打扰。',
    ],
    pitfalls: [
      {
        myth: '“我平时 Wi-Fi 一直开着，有线网卡填了默认网关也没事吧？”',
        truth: '极度危险！Wi-Fi 只要波动断线 1 秒，后台进程就会瞬间把敏感外网请求泄漏到内网网关，而且容易触发企业安全审计告警。',
      },
    ],
    relatedTopics: ['eth-gateway-danger', 'nic-wifi', 'nic-eth'],
    demoExperimentId: 'lab-dual-leak',
  },

  'eth-gateway-danger': {
    id: 'eth-gateway-danger',
    title: '开关原理：为什么内网网卡必须“留空默认网关”？',
    category: '模式一 · 避坑核心',
    layerTag: '双网卡最佳实践',
    analogyTitle: '不要给内部仓库保安发“全城通用收货单”',
    analogy:
      '“默认网关”的真实含义是“当我不知道这个包裹该寄去哪时，全扔给这个人”。家庭/公司纯净内网根本出不了外网，你却把内网路由器填进默认网关，就等于允许系统把所有未知外网包裹往内网乱扔！',
    howItWorks: [
      '填了有线默认网关 (192.168.50.1) = 强行向路由表注入一条 0.0.0.0/0 → 192.168.50.1。',
      '后果 1（双默认路由冲突）：系统同时出现两个 0.0.0.0/0，极易引发网页间歇性打不开或路由漂移。',
      '后果 2（断网流量泄漏）：Wi-Fi 一断开，公网流量直接倒灌进内网，污染纯净内网。',
      '正确做法：内网网卡只填 IP 和子网掩码，默认网关彻底留空；需要访问其他内网子网时用静态路由单独放行。',
    ],
    pitfalls: [
      {
        myth: '“Windows 弹窗提示默认网关为空，是不是配置错了？”',
        truth: '不是错误！双网卡隔离架构下，整台电脑只应保留【唯一一个】默认网关给连接互联网的网卡。',
      },
    ],
    relatedTopics: ['nic-eth', 'static-route-cmd', 'wifi-failover'],
    demoExperimentId: 'lab-dual-leak',
  },

  'static-route-cmd': {
    id: 'static-route-cmd',
    title: '开关原理：永久静态路由 (route -p add)',
    category: '模式一 · 精准分流',
    layerTag: '手动静态路由',
    analogyTitle: '在分拣总表上亲手贴一张“专属白名单指路条”',
    analogy:
      '既然不能把整个世界 (0.0.0.0/0) 都交给内网路由器，那我们就用最精准的办法：只把实验室子网 10.0.0.0/24 这一小块地盘指给 192.168.50.1。精准打击，零副作用！',
    howItWorks: [
      '命令拆解：route（路由命令） -p（重启不丢失） add（新增） 10.0.0.0（目标网段） mask 255.255.255.0（前缀 /24） 192.168.50.1（下一跳内网路由器）。',
      '写入后，路由表新增一条前缀为 /24 的条目。访问 10.0.0.5 时，/24 比 Wi-Fi 的 /0 更精确，稳稳走有线网卡。',
      '而访问 baidu.com (110.242.68.66) 时不匹配 10.0.0.0/24，继续安全走 Wi-Fi，互不干扰。',
    ],
    codeLabel: 'Windows 管理员命令行添加与删除静态路由',
    codeSnippet: '# 添加永久静态路由\nroute -p add 10.0.0.0 mask 255.255.255.0 192.168.50.1\n\n# 删除该路由\nroute delete 10.0.0.0',
    pitfalls: [
      {
        myth: '“添加了静态路由后，必须给有线网卡配默认网关才能生效。”',
        truth: '不需要！静态路由自己就已经写明了下一跳是 192.168.50.1，且系统通过 192.168.50.0/24 知道 192.168.50.1 在有线网卡上，直接就能发出去。',
      },
    ],
    relatedTopics: ['lpm-principle', 'router', 'subnet'],
    demoExperimentId: 'lab-dual-static',
  },

  'ics-isolation': {
    id: 'ics-isolation',
    title: '开关原理：双网卡隔离 vs 网桥 / ICS 连接共享',
    category: '模式一 · 安全边界',
    layerTag: '内核 IP 转发与 NAT',
    analogyTitle: '“保安室虽然有前后两扇门，但默认绝不让外人穿堂而过”',
    analogy:
      '很多人以为电脑同时插了外网和内网，就变成了一台路由器，内外网就互通了。其实默认状态下，电脑两张网卡之间有一堵厚厚的防火墙（关闭 IP 转发）。只有你主动开启网桥或 ICS（Internet 连接共享），才等于把这堵墙砸开！',
    howItWorks: [
      '默认隔离：Windows 内核 IPEnableRouter = 0。当有线网卡收到一个目标 IP 是百度（不是笔记本自己）的数据包时，内核立刻直接丢弃。',
      '开启 ICS / 网桥后：笔记本变成一台软路由/NAT 网关，把 NAS 发来的出网包做地址伪装 (SNAT)，再通过 Wi-Fi 发到互联网。',
      '安全警示：一旦打通，纯净内网的隔离防线就被打破，若内网设备感染木马即可向外回传数据，因此无必要切勿开启！',
    ],
    pitfalls: [
      {
        myth: '“插着两张网卡肯定会导致内网泄密，绝对不安全。”',
        truth: '只要做到三点：内网留空默认网关、不开网桥/ICS、不装来历不明的代理软件（如误开 Allow LAN），双网卡在系统层面是隔离的。',
      },
    ],
    relatedTopics: ['nas', 'allow-lan-principle', 'nic-eth'],
    demoExperimentId: 'lab-dual-ics',
  },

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
};

export function explainRouteEntry(route: RouteEntry): KnowledgeArticle {
  if (route.isTunInjected && route.prefixLength === 1) {
    return KNOWLEDGE_BASE['tun-split-route'];
  }
  if (route.isTunInjected && route.prefixLength === 16) {
    return KNOWLEDGE_BASE['fakeip-principle'];
  }
  if (route.isDangerous) {
    return KNOWLEDGE_BASE['eth-gateway-danger'];
  }
  if (route.isPersistent) {
    return KNOWLEDGE_BASE['static-route-cmd'];
  }

  const isOnLink = route.gateway === '在链路上';
  const isDefault = route.prefixLength === 0;

  return {
    id: 'lpm-principle',
    title: `路由条目拆解：${route.destination}/${route.prefixLength}`,
    category: '路由表逐行精读',
    layerTag: `掩码 ${route.netmask} · 跃点数 ${route.metric}`,
    analogyTitle: isDefault
      ? '这是一条“兜底总路线”：凡是表里找不到更精确地址的包裹，全走这里！'
      : isOnLink
        ? '这是一条“同小区直达路线”：目标就在眼前同一网段，不用经过路由器！'
        : '这是一条“指定中转路线”：去这个号段的包裹，交给指定网关转发！',
    analogy: isDefault
      ? `前缀长度为 /0（0.0.0.0/0），代表匹配全互联网所有 IPv4 地址。它的优先级最低，只有当目标 IP 不匹配任何 /24、/16、/8、/1 路由时才会落到这里，经由 ${route.interfaceLabel} 发给网关 ${route.gateway}。`
      : isOnLink
        ? `“在链路上 (On-link)”的意思是：目标网段 ${route.destination}/${route.prefixLength} 就直接插在 ${route.interfaceLabel} (${route.interfaceIp}) 这张网卡对应的局域网上，系统直接用 ARP 喊一声就能点对点直发，完全不需要填写默认网关！`
        : `目标网段 ${route.destination}/${route.prefixLength} 需要通过下一跳网关 ${route.gateway} 转交，从 ${route.interfaceLabel} 发出。`,
    howItWorks: [
      `网络目标与前缀：${route.destination}/${route.prefixLength}（对应子网掩码 ${route.netmask}），前缀数字越大（/24 > /8 > /1 > /0），优先级越高。`,
      `下一跳网关：${route.gateway}${isOnLink ? '（表示同网段直连，无需路由器中转）' : '（数据包先交给这台设备继续转发）'}。`,
      `出站接口：${route.interfaceIp} (${route.interfaceLabel})，数据包将贴上这张网卡的源 IP 离开本机。`,
      `跃点数 (Metric = ${route.metric})：代表“路径开销/运费”，只有当两条路由前缀长度完全相同时，系统才会选 Metric 更小的那一条。`,
    ],
    pitfalls: [
      {
        myth: '“路由表里网关写着『在链路上』是不是代表网线没插好或者配置丢了？”',
        truth: '恰恰相反！“在链路上 (On-link)”说明目标就在你直连的局域网里，直接二层通信，速度最快、延迟最低！',
      },
    ],
    relatedTopics: ['lpm-principle', 'route-engine', 'nic-eth'],
  };
}

export function getPacketXRay(
  mode: LabMode,
  nodeId: string,
  packetLabel: string,
  targetDisplay: string
): { src: string; dst: string; actionSummary: string } {
  if (mode === 'dual-nic') {
    const isReverse = targetDisplay.startsWith('NAS →');
    return {
      src: isReverse ? 'NAS (192.168.50.10)' : '笔记本应用 (本机)',
      dst: isReverse ? '公网 baidu.com (110.242.68.66)' : targetDisplay,
      actionSummary: packetLabel,
    };
  }
  const srcMap: Record<string, string> = {
    'google.com:443': 'Chrome 浏览器 (chrome.exe)',
    'bilibili.com:443': 'Chrome 浏览器 (chrome.exe)',
    '8.8.8.8 (纯 IP 流量)': 'Game.exe (不支持系统代理)',
    '192.168.50.25 → :7890 → github.com': '内网设备 (192.168.50.25)',
  };
  return {
    src: srcMap[targetDisplay] ?? `节点 ${nodeId}`,
    dst: targetDisplay,
    actionSummary: packetLabel,
  };
}
