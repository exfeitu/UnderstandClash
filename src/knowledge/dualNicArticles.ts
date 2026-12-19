import type { KnowledgeArticle } from './types';

export const dualNicArticles = {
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
} satisfies Record<string, KnowledgeArticle>;
