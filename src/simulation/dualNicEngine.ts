import type {
  DualNicConfig,
  DualNicHop,
  DualNicScenarioId,
  DualNicSimulationResult,
  RouteEntry,
} from './types';

export function ipToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    throw new Error(`Invalid IPv4 address: ${ip}`);
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

export function matchesRoute(targetIp: string, destination: string, prefixLength: number): boolean {
  if (prefixLength === 0) return true;
  const mask = (0xffffffff << (32 - prefixLength)) >>> 0;
  return (ipToInt(targetIp) & mask) === (ipToInt(destination) & mask);
}

export function buildDualNicRouteTable(config: DualNicConfig): RouteEntry[] {
  const routes: RouteEntry[] = [];

  if (config.wifiEnabled) {
    routes.push({
      id: 'wifi-default',
      destination: '0.0.0.0',
      netmask: '0.0.0.0',
      prefixLength: 0,
      gateway: '192.168.1.1',
      interfaceIp: '192.168.1.105',
      interfaceLabel: 'Wi-Fi (外网)',
      metric: 25,
      source: 'DHCP 自动获取',
    });
  }

  if (config.ethGatewayEnabled) {
    routes.push({
      id: 'eth-default',
      destination: '0.0.0.0',
      netmask: '0.0.0.0',
      prefixLength: 0,
      gateway: '192.168.50.1',
      interfaceIp: '192.168.50.100',
      interfaceLabel: 'Ethernet (内网)',
      metric: 35,
      source: '危险默认网关',
      isDangerous: true,
    });
  }

  if (config.staticRouteEnabled) {
    routes.push({
      id: 'static-subnet-10',
      destination: '10.0.0.0',
      netmask: '255.255.255.0',
      prefixLength: 24,
      gateway: '192.168.50.1',
      interfaceIp: '192.168.50.100',
      interfaceLabel: 'Ethernet (内网)',
      metric: 26,
      source: 'route -p 永久静态',
      isPersistent: true,
    });
  }

  routes.push({
    id: 'loopback',
    destination: '127.0.0.0',
    netmask: '255.0.0.0',
    prefixLength: 8,
    gateway: '在链路上',
    interfaceIp: '127.0.0.1',
    interfaceLabel: 'Loopback',
    metric: 331,
    source: '系统回环',
  });

  if (config.wifiEnabled) {
    routes.push({
      id: 'wifi-local',
      destination: '192.168.1.0',
      netmask: '255.255.255.0',
      prefixLength: 24,
      gateway: '在链路上',
      interfaceIp: '192.168.1.105',
      interfaceLabel: 'Wi-Fi (外网)',
      metric: 281,
      source: '直连网段',
    });
  }

  routes.push({
    id: 'eth-local',
    destination: '192.168.50.0',
    netmask: '255.255.255.0',
    prefixLength: 24,
    gateway: '在链路上',
    interfaceIp: '192.168.50.100',
    interfaceLabel: 'Ethernet (内网)',
    metric: 281,
    source: '直连网段',
  });

  return routes;
}

export function findBestRoute(
  targetIp: string,
  routes: RouteEntry[]
): { best: RouteEntry | null; candidates: RouteEntry[] } {
  const candidates = routes.filter((r) => matchesRoute(targetIp, r.destination, r.prefixLength));
  if (candidates.length === 0) {
    return { best: null, candidates: [] };
  }
  const sorted = [...candidates].sort((a, b) => {
    if (b.prefixLength !== a.prefixLength) {
      return b.prefixLength - a.prefixLength;
    }
    return a.metric - b.metric;
  });
  return { best: sorted[0], candidates: sorted };
}

export function simulateDualNicPacket(
  scenarioId: DualNicScenarioId,
  config: DualNicConfig
): DualNicSimulationResult {
  const routes = buildDualNicRouteTable(config);

  if (scenarioId === 'baidu') {
    const targetIp = '110.242.68.66';
    const { best, candidates } = findBestRoute(targetIp, routes);

    if (best && best.id === 'wifi-default') {
      const hasSecondDefault = candidates.length > 1;
      const lpm = hasSecondDefault
        ? `最长前缀匹配：两条默认路由 (0.0.0.0/0) 掩码长度相同 (/0)，按跃点数 Metric 优选：Wi-Fi (Metric 25) < 有线网卡 (Metric 35)，命中 Wi-Fi 出口。`
        : `最长前缀匹配：110.242.68.66 不属于任何 /24 内网直连段，唯一命中默认路由 0.0.0.0/0 -> Wi-Fi (192.168.1.1)。`;

      const hops: DualNicHop[] = [
        {
          stepIndex: 0,
          phase: '1. 发起请求',
          nodeId: 'app',
          tone: 'wan',
          packetLabel: 'GET baidu.com → 110.242.68.66',
          title: '浏览器发起公网 HTTP/TLS 请求',
          explanation: '应用程序将目标域名 baidu.com 解析为公网 IP 110.242.68.66，提交给 Windows TCP/IP 协议栈寻找出口。',
        },
        {
          stepIndex: 1,
          phase: '2. 路由查表',
          nodeId: 'route-engine',
          edgeFrom: 'app',
          edgeTo: 'route-engine',
          tone: 'wan',
          packetLabel: 'LPM 查表: 110.242.68.66',
          title: 'Windows 路由引擎执行最长前缀匹配',
          explanation: lpm,
          matchedRouteId: best.id,
          lpmDetail: lpm,
        },
        {
          stepIndex: 2,
          phase: '3. 网卡发送',
          nodeId: 'nic-wifi',
          edgeFrom: 'route-engine',
          edgeTo: 'nic-wifi',
          tone: 'wan',
          packetLabel: 'Wi-Fi 192.168.1.105 → GW 192.168.1.1',
          title: '经由无线网卡 (Wi-Fi) 发出',
          explanation: '数据包封装 Wi-Fi 网卡 MAC 与源 IP 192.168.1.105，下一跳发往外网路由器 192.168.1.1，全程不触碰家庭纯净内网。',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 3,
          phase: '4. 抵达公网',
          nodeId: 'internet',
          edgeFrom: 'nic-wifi',
          edgeTo: 'internet',
          tone: 'wan',
          packetLabel: '200 OK · 安全外网链路',
          title: '安全抵达互联网 (baidu.com)',
          explanation: '公网访问正常完成。若此时开启了有线默认网关，一旦 Wi-Fi 断开就会立刻触发流量泄漏风险！',
          matchedRouteId: best.id,
        },
      ];

      return {
        scenarioId,
        scenarioName: '浏览器访问 baidu.com (外网)',
        targetDisplay: 'baidu.com (110.242.68.66)',
        overallTone: 'wan',
        hops,
        matchedRouteId: best.id,
        lpmExplanation: lpm,
        alert: hasSecondDefault
          ? {
              severity: 'warn',
              title: '潜在隐患：存在双默认网关',
              message:
                '当前因 Wi-Fi 跃点数更低 (25 < 35) 才走外网；一旦 Wi-Fi 断开，外网流量会立即倒灌进纯净内网！建议关闭有线默认网关。',
            }
          : {
              severity: 'success',
              title: '安全隔离：外网流量精准走 Wi-Fi',
              message: '公网流量经无线网卡发出，家庭纯净内网零外网噪声。',
            },
        outcomeSummary: '经 Wi-Fi 安全访问互联网',
      };
    }

    if (best && best.id === 'eth-default') {
      const lpm =
        '最长前缀匹配：Wi-Fi 断开后其默认路由被内核移除，系统被迫命中残留在有线网卡上的 0.0.0.0/0 默认路由 (网关 192.168.50.1)，导致公网流量直接灌入家庭纯净内网！';

      const hops: DualNicHop[] = [
        {
          stepIndex: 0,
          phase: '1. 发起请求',
          nodeId: 'app',
          tone: 'danger',
          packetLabel: 'GET baidu.com → 110.242.68.66',
          title: '浏览器尝试访问外网 baidu.com',
          explanation: '此时 Wi-Fi 已断开，但应用程序仍不断产生外网连接请求（浏览器、后台遥测、系统更新等）。',
        },
        {
          stepIndex: 1,
          phase: '2. 路由故障转移',
          nodeId: 'route-engine',
          edgeFrom: 'app',
          edgeTo: 'route-engine',
          tone: 'danger',
          packetLabel: '命中危险默认路由 0.0.0.0/0 (Eth)',
          title: '路由引擎兜底命中了有线默认网关！',
          explanation: lpm,
          matchedRouteId: best.id,
          lpmDetail: lpm,
        },
        {
          stepIndex: 2,
          phase: '3. 流量泄漏',
          nodeId: 'nic-eth',
          edgeFrom: 'route-engine',
          edgeTo: 'nic-eth',
          tone: 'danger',
          packetLabel: '⚠️ 外网包泄漏至有线网卡',
          title: '公网数据包错误冲入有线网卡 (Ethernet)',
          explanation: '本应走外网的 110.242.68.66 数据包被贴上内网源 IP 192.168.50.100，强行发往纯净内网。',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 3,
          phase: '4. 污染内网交换机',
          nodeId: 'switch',
          edgeFrom: 'nic-eth',
          edgeTo: 'switch',
          tone: 'danger',
          packetLabel: '⚠️ 污染 192.168.50.0/24 交换机',
          title: '外网流量涌入家庭内网交换机',
          explanation: '原本隔离的家庭内网开始充斥公网连接与 DNS 探测包，破坏“纯净内网”边界。',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 4,
          phase: '5. 冲击内网网关',
          nodeId: 'router',
          edgeFrom: 'switch',
          edgeTo: 'router',
          tone: 'danger',
          packetLabel: '⚠️ 泄露至 192.168.50.1',
          title: '外网流量泄漏至内网路由器 (192.168.50.1)',
          explanation: '请立刻将有线网卡的默认网关留空！这样当 Wi-Fi 断开时，公网包会在本机直接阻断，绝不会泄露到内网。',
          matchedRouteId: best.id,
        },
      ];

      return {
        scenarioId,
        scenarioName: '浏览器访问 baidu.com (外网)',
        targetDisplay: 'baidu.com (110.242.68.66)',
        overallTone: 'danger',
        hops,
        matchedRouteId: best.id,
        lpmExplanation: lpm,
        alert: {
          severity: 'danger',
          title: '⚠️ 外网流量已泄漏并污染纯净内网！',
          message: 'Wi-Fi 已断开但有线网卡保留了默认网关 192.168.50.1，请将内网网卡默认网关留空以杜绝泄漏。',
        },
        outcomeSummary: '外网流量泄漏进家庭纯净内网',
      };
    }

    // Wi-Fi OFF and Eth Gateway OFF -> Clean block at route engine
    const lpm =
      '最长前缀匹配：110.242.68.66 未匹配 192.168.50.0/24、10.0.0.0/24 等内网路由，且当前不存在任何 0.0.0.0/0 默认路由 -> 内核直接返回“网络不可达 (ENETUNREACH)”，完美保护纯净内网！';

    const hops: DualNicHop[] = [
      {
        stepIndex: 0,
        phase: '1. 发起请求',
        nodeId: 'app',
        tone: 'warn',
        packetLabel: 'GET baidu.com → 110.242.68.66',
        title: '浏览器发起外网请求（Wi-Fi 已断开）',
        explanation: '外网断开期间，浏览器仍尝试访问 110.242.68.66。',
      },
      {
        stepIndex: 1,
        phase: '2. 路由拦截保护',
        nodeId: 'route-engine',
        edgeFrom: 'app',
        edgeTo: 'route-engine',
        tone: 'lan',
        packetLabel: '无 0.0.0.0/0 路由 · 本机拦截',
        title: '路由表无默认网关，外网包在系统内核安全拦截',
        explanation: lpm,
        lpmDetail: lpm,
      },
    ];

    return {
      scenarioId,
      scenarioName: '浏览器访问 baidu.com (外网)',
      targetDisplay: 'baidu.com (110.242.68.66)',
      overallTone: 'lan',
      hops,
      matchedRouteId: null,
      lpmExplanation: lpm,
      alert: {
        severity: 'success',
        title: '纯净内网零泄漏保护生效',
        message: '虽然 Wi-Fi 已断开导致外网无法访问，但因有线网卡默认网关已留空，外网流量在内核即被拦截，未向内网泄漏任何数据包。',
      },
      outcomeSummary: '本机安全丢弃，纯净内网零泄漏',
    };
  }

  if (scenarioId === 'nas') {
    const targetIp = '192.168.50.10';
    const { best } = findBestRoute(targetIp, routes);
    const lpm =
      '最长前缀匹配：192.168.50.10 同时匹配 192.168.50.0/24 (前缀长度 /24) 与默认路由 0.0.0.0/0 (前缀长度 /0)。依据 LPM 原则 /24 > /0，精准命中以太网直连路由，无需经过任何网关！';

    const hops: DualNicHop[] = [
      {
        stepIndex: 0,
        phase: '1. 发起访问',
        nodeId: 'app',
        tone: 'lan',
        packetLabel: 'SMB/HTTP → NAS 192.168.50.10',
        title: '文件管理器/浏览器访问家庭 NAS',
        explanation: '应用向同网段地址 192.168.50.10 发起高频内网传输请求。',
      },
      {
        stepIndex: 1,
        phase: '2. 路由查表',
        nodeId: 'route-engine',
        edgeFrom: 'app',
        edgeTo: 'route-engine',
        tone: 'lan',
        packetLabel: '命中 /24 直连路由 (On-link)',
        title: '最长前缀匹配命中 192.168.50.0/24',
        explanation: lpm,
        matchedRouteId: best?.id ?? 'eth-local',
        lpmDetail: lpm,
      },
      {
        stepIndex: 2,
        phase: '3. 有线网卡直出',
        nodeId: 'nic-eth',
        edgeFrom: 'route-engine',
        edgeTo: 'nic-eth',
        tone: 'lan',
        packetLabel: 'ARP 解析直连 · 192.168.50.100',
        title: '经由有线网卡 (Ethernet) 二层直发',
        explanation: '因为网关为“在链路上 (On-link)”，系统直接通过 ARP 获取 NAS 的 MAC 地址，不依赖默认网关也不受 Wi-Fi 断连影响。',
        matchedRouteId: best?.id ?? 'eth-local',
      },
      {
        stepIndex: 3,
        phase: '4. 交换机转发',
        nodeId: 'switch',
        edgeFrom: 'nic-eth',
        edgeTo: 'switch',
        tone: 'lan',
        packetLabel: '千兆/2.5G 局域网交换',
        title: '通过家庭内网交换机高速转发',
        explanation: '数据帧在纯内网交换机内基于 MAC 地址表线速转发。',
        matchedRouteId: best?.id ?? 'eth-local',
      },
      {
        stepIndex: 4,
        phase: '5. 抵达 NAS',
        nodeId: 'nas',
        edgeFrom: 'switch',
        edgeTo: 'nas',
        tone: 'lan',
        packetLabel: '连接成功 · 纯净内网直达',
        title: '成功直达家庭 NAS (192.168.50.10)',
        explanation: config.wifiEnabled
          ? '即使把有线网卡默认网关留空，访问同网段 NAS 依然满速畅通。'
          : '即使 Wi-Fi 已完全断开，访问家庭 NAS 依然 100% 正常工作！',
        matchedRouteId: best?.id ?? 'eth-local',
      },
    ];

    return {
      scenarioId,
      scenarioName: '访问家庭 NAS (192.168.50.10)',
      targetDisplay: 'NAS (192.168.50.10)',
      overallTone: 'lan',
      hops,
      matchedRouteId: best?.id ?? 'eth-local',
      lpmExplanation: lpm,
      alert: {
        severity: 'success',
        title: '纯净内网直连成功',
        message: '命中 192.168.50.0/24 在链路上路由，不依赖默认网关，Wi-Fi 断开也不受任何影响。',
      },
      outcomeSummary: '经有线网卡直达 NAS',
    };
  }

  if (scenarioId === 'subnet') {
    const targetIp = '10.0.0.5';
    const { best } = findBestRoute(targetIp, routes);

    if (best && best.id === 'static-subnet-10') {
      const lpm =
        '最长前缀匹配：10.0.0.5 命中用户手动添加的永久静态路由 10.0.0.0/24 (前缀 /24 > 默认路由 /0)，精准通过有线网卡交给内网路由器 192.168.50.1 跨网段转发！';

      const hops: DualNicHop[] = [
        {
          stepIndex: 0,
          phase: '1. 发起跨网段请求',
          nodeId: 'app',
          tone: 'lan',
          packetLabel: 'SSH/HTTP → 10.0.0.5',
          title: '访问内网后端子网服务器 10.0.0.5',
          explanation: '目标 10.0.0.5 位于内网路由器背后的独立实验室子网 (10.0.0.0/24)，不在 192.168.50.0/24 直连段内。',
        },
        {
          stepIndex: 1,
          phase: '2. 静态路由命中',
          nodeId: 'route-engine',
          edgeFrom: 'app',
          edgeTo: 'route-engine',
          tone: 'lan',
          packetLabel: '命中静态路由 10.0.0.0/24',
          title: '命中 route -p 永久静态路由 (/24)',
          explanation: lpm,
          matchedRouteId: best.id,
          lpmDetail: lpm,
        },
        {
          stepIndex: 2,
          phase: '3. 有线网卡出站',
          nodeId: 'nic-eth',
          edgeFrom: 'route-engine',
          edgeTo: 'nic-eth',
          tone: 'lan',
          packetLabel: 'Eth → 下一跳 192.168.50.1',
          title: '经由有线网卡发往下一跳 192.168.50.1',
          explanation: '即使有线网卡未设默认网关，静态路由明确指定了 10.0.0.0/24 的下一跳为 192.168.50.1。',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 3,
          phase: '4. 经交换机至路由器',
          nodeId: 'switch',
          edgeFrom: 'nic-eth',
          edgeTo: 'switch',
          tone: 'lan',
          packetLabel: '发往内网路由器 MAC',
          title: '交换机将数据帧转交内网路由器',
          explanation: '目的 IP 仍是 10.0.0.5，目的 MAC 为内网路由器 192.168.50.1。',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 4,
          phase: '5. 内网三层路由',
          nodeId: 'router',
          edgeFrom: 'switch',
          edgeTo: 'router',
          tone: 'lan',
          packetLabel: '内网路由器转发至 10.0.0.0/24',
          title: '内网路由器 (192.168.50.1) 跨网段转发',
          explanation: '内网路由器查询自身路由表，将数据包转发到直连的实验室子网 10.0.0.0/24。',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 5,
          phase: '6. 精准抵达',
          nodeId: 'subnet',
          edgeFrom: 'router',
          edgeTo: 'subnet',
          tone: 'lan',
          packetLabel: '连接成功 · 10.0.0.5',
          title: '成功连通实验室子网服务器 10.0.0.5',
          explanation: '“内网网卡留空默认网关 + 为跨网段内网添加永久静态路由”正是企业与家庭双网卡隔离的标准最佳实践！',
          matchedRouteId: best.id,
        },
      ];

      return {
        scenarioId,
        scenarioName: '访问子网服务器 (10.0.0.5)',
        targetDisplay: '实验室服务器 (10.0.0.5)',
        overallTone: 'lan',
        hops,
        matchedRouteId: best.id,
        lpmExplanation: lpm,
        alert: {
          severity: 'success',
          title: '静态路由精准转发成功',
          message: '无需给内网网卡设置默认网关，仅靠 route -p add 10.0.0.0/24 192.168.50.1 即可精准连通跨网段服务器。',
        },
        outcomeSummary: '命中静态路由，经有线网卡精准到达 10.0.0.5',
      };
    }

    if (best && best.id === 'wifi-default') {
      const lpm =
        '最长前缀匹配：未配置 10.0.0.0/24 静态路由，10.0.0.5 既不在 192.168.50.0/24 也不在 192.168.1.0/24，被迫兜底命中 Wi-Fi 默认路由 0.0.0.0/0 (Metric 25)，错误发往公网并被丢弃！';

      const hops: DualNicHop[] = [
        {
          stepIndex: 0,
          phase: '1. 发起请求',
          nodeId: 'app',
          tone: 'danger',
          packetLabel: 'SSH/HTTP → 10.0.0.5',
          title: '尝试访问实验室子网 10.0.0.5',
          explanation: '由于未添加 10.0.0.0/24 静态路由，操作系统不知道 10.0.0.5 在有线网卡后面。',
        },
        {
          stepIndex: 1,
          phase: '2. 错误兜底',
          nodeId: 'route-engine',
          edgeFrom: 'app',
          edgeTo: 'route-engine',
          tone: 'danger',
          packetLabel: '兜底命中 Wi-Fi 0.0.0.0/0',
          title: '路由表无 10.0.0.0/24 记录，误中 Wi-Fi 默认路由',
          explanation: lpm,
          matchedRouteId: best.id,
          lpmDetail: lpm,
        },
        {
          stepIndex: 2,
          phase: '3. 错发外网网卡',
          nodeId: 'nic-wifi',
          edgeFrom: 'route-engine',
          edgeTo: 'nic-wifi',
          tone: 'danger',
          packetLabel: '错误发往 Wi-Fi 外网出口',
          title: '内网地址数据包被送往无线网卡',
          explanation: '即使你开启了有线默认网关，由于 Wi-Fi 的跃点数更小 (25 < 35)，系统依然会把它错发给 Wi-Fi！',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 3,
          phase: '4. 公网丢弃失败',
          nodeId: 'internet',
          edgeFrom: 'nic-wifi',
          edgeTo: 'internet',
          tone: 'danger',
          packetLabel: '❌ 运营商丢弃私网 IP 10.0.0.5',
          title: '访问失败：私网 IP 无法在公网路由',
          explanation: 'RFC 1918 私网地址 10.0.0.5 在公网上不可达，请求超时失败。请开启左侧“添加永久静态路由”开关！',
          matchedRouteId: best.id,
        },
      ];

      return {
        scenarioId,
        scenarioName: '访问子网服务器 (10.0.0.5)',
        targetDisplay: '实验室服务器 (10.0.0.5)',
        overallTone: 'danger',
        hops,
        matchedRouteId: best.id,
        lpmExplanation: lpm,
        alert: {
          severity: 'danger',
          title: '跨网段访问失败：错走 Wi-Fi 外网',
          message: '未添加 10.0.0.0/24 静态路由，数据包落入 Wi-Fi 默认路由发往公网并被丢弃。请开启“添加永久静态路由”。',
        },
        outcomeSummary: '错走 Wi-Fi 导致连接超时失败',
      };
    }

    if (best && best.id === 'eth-default') {
      const lpm =
        '最长前缀匹配：未配置 10.0.0.0/24 静态路由，但因 Wi-Fi 已断开，数据包意外命中了有线网卡的危险默认网关 0.0.0.0/0 -> 192.168.50.1。';

      const hops: DualNicHop[] = [
        {
          stepIndex: 0,
          phase: '1. 发起请求',
          nodeId: 'app',
          tone: 'warn',
          packetLabel: 'SSH/HTTP → 10.0.0.5',
          title: '尝试访问实验室子网 10.0.0.5',
          explanation: '未设置静态路由，当前 Wi-Fi 已断开。',
        },
        {
          stepIndex: 1,
          phase: '2. 意外命中默认网关',
          nodeId: 'route-engine',
          edgeFrom: 'app',
          edgeTo: 'route-engine',
          tone: 'warn',
          packetLabel: '意外命中 0.0.0.0/0 (Eth)',
          title: '靠危险默认路由勉强转发',
          explanation: lpm,
          matchedRouteId: best.id,
          lpmDetail: lpm,
        },
        {
          stepIndex: 2,
          phase: '3. 经有线网卡发出',
          nodeId: 'nic-eth',
          edgeFrom: 'route-engine',
          edgeTo: 'nic-eth',
          tone: 'warn',
          packetLabel: 'Eth → 192.168.50.1',
          title: '经有线网卡送往内网网关',
          explanation: '这种方式极不安全：一旦重新连上 Wi-Fi 会立刻断连，且 Wi-Fi 断开时会把公网包也全灌进内网。',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 3,
          phase: '4. 经过交换机',
          nodeId: 'switch',
          edgeFrom: 'nic-eth',
          edgeTo: 'switch',
          tone: 'warn',
          packetLabel: '转交内网路由器',
          title: '经过家庭内网交换机',
          explanation: '发往 192.168.50.1。',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 4,
          phase: '5. 路由器转发',
          nodeId: 'router',
          edgeFrom: 'switch',
          edgeTo: 'router',
          tone: 'warn',
          packetLabel: '转发至 10.0.0.5',
          title: '内网路由器转发至子网',
          explanation: '正确做法是关闭有线默认网关，并添加 10.0.0.0/24 静态路由。',
          matchedRouteId: best.id,
        },
        {
          stepIndex: 5,
          phase: '6. 勉强抵达',
          nodeId: 'subnet',
          edgeFrom: 'router',
          edgeTo: 'subnet',
          tone: 'warn',
          packetLabel: '已达（存在配置隐患）',
          title: '抵达 10.0.0.5（强烈建议改用静态路由）',
          explanation: '当前仅因 Wi-Fi 恰好断开才碰巧连通。请留空有线默认网关并开启静态路由！',
          matchedRouteId: best.id,
        },
      ];

      return {
        scenarioId,
        scenarioName: '访问子网服务器 (10.0.0.5)',
        targetDisplay: '实验室服务器 (10.0.0.5)',
        overallTone: 'warn',
        hops,
        matchedRouteId: best.id,
        lpmExplanation: lpm,
        alert: {
          severity: 'warn',
          title: '隐患提示：依赖默认网关而非静态路由',
          message: '当前仅因 Wi-Fi 断开才靠危险的 0.0.0.0/0 碰巧连通；一旦 Wi-Fi 恢复会立刻失效，且会造成外网泄漏。请改用静态路由。',
        },
        outcomeSummary: '借危险默认网关勉强到达（存在隐患）',
      };
    }

    // No static route, no Wi-Fi, no Eth gateway -> unreachable
    const lpm =
      '最长前缀匹配：路由表中没有任何一条规则覆盖 10.0.0.5（既无 10.0.0.0/24 静态路由，也无 0.0.0.0/0 默认路由），内核直接返回“目标网络不可达”。';
    const hops: DualNicHop[] = [
      {
        stepIndex: 0,
        phase: '1. 发起请求',
        nodeId: 'app',
        tone: 'danger',
        packetLabel: 'SSH/HTTP → 10.0.0.5',
        title: '尝试访问子网服务器 10.0.0.5',
        explanation: '目标位于跨网段 10.0.0.0/24。',
      },
      {
        stepIndex: 1,
        phase: '2. 无路由丢弃',
        nodeId: 'route-engine',
        edgeFrom: 'app',
        edgeTo: 'route-engine',
        tone: 'danger',
        packetLabel: '❌ 无匹配路由 (ENETUNREACH)',
        title: '路由查表失败：无法抵达 10.0.0.5',
        explanation: '请开启左侧“添加永久静态路由 (10.0.0.0/24 -> 192.168.50.1)”开关即可精准连通。',
        lpmDetail: lpm,
      },
    ];

    return {
      scenarioId,
      scenarioName: '访问子网服务器 (10.0.0.5)',
      targetDisplay: '实验室服务器 (10.0.0.5)',
      overallTone: 'danger',
      hops,
      matchedRouteId: null,
      lpmExplanation: lpm,
      alert: {
        severity: 'danger',
        title: '目标子网不可达',
        message: '路由表缺少 10.0.0.0/24 静态路由，系统不知道应将其发给内网路由器 192.168.50.1。',
      },
      outcomeSummary: '缺少静态路由，本机丢弃',
    };
  }

  // Scenario 4: nas_to_internet (Reverse flow testing isolation vs ICS/Bridge)
  if (!config.icsEnabled) {
    const lpm =
      '主机安全策略：笔记本电脑默认关闭 IP 转发 (IPEnableRouter=0) 与网桥/ICS，仅作为终端主机而不是路由器。收到非本机目的 IP (110.242.68.66) 的内网包时直接丢弃！';

    const hops: DualNicHop[] = [
      {
        stepIndex: 0,
        phase: '1. NAS 尝试出网',
        nodeId: 'nas',
        tone: 'lan',
        packetLabel: 'NAS 192.168.50.10 → 110.242.68.66',
        title: '家庭 NAS 尝试借道笔记本访问公网',
        explanation: '假设内网设备（或中了木马的 NAS）将网关指向笔记本的 192.168.50.100，试图穿过双网卡偷连互联网。',
      },
      {
        stepIndex: 1,
        phase: '2. 经交换机送达',
        nodeId: 'switch',
        edgeFrom: 'nas',
        edgeTo: 'switch',
        tone: 'lan',
        packetLabel: '发往笔记本有线口 192.168.50.100',
        title: '交换机将数据帧送到笔记本有线网卡',
        explanation: '目的 IP 是公网 110.242.68.66，二层目标 MAC 是笔记本有线网卡。',
      },
      {
        stepIndex: 2,
        phase: '3. 有线网卡收包',
        nodeId: 'nic-eth',
        edgeFrom: 'switch',
        edgeTo: 'nic-eth',
        tone: 'warn',
        packetLabel: '入站检查：目标非本机 IP',
        title: '笔记本有线网卡收到跨网卡转发请求',
        explanation: '网卡将数据包递交给 Windows TCP/IP 内核，内核检查目的 IP 发现不是本机地址。',
      },
      {
        stepIndex: 3,
        phase: '4. 内核拦截阻断',
        nodeId: 'route-engine',
        edgeFrom: 'nic-eth',
        edgeTo: 'route-engine',
        tone: 'danger',
        packetLabel: '🛡️ IP 转发关闭 · 拦截丢弃',
        title: '双网卡默认隔离：笔记本直接拦截丢弃！',
        explanation: lpm,
        lpmDetail: lpm,
      },
    ];

    return {
      scenarioId,
      scenarioName: '从 NAS 尝试访问互联网',
      targetDisplay: 'NAS → 互联网 (110.242.68.66)',
      overallTone: 'lan',
      hops,
      matchedRouteId: null,
      lpmExplanation: lpm,
      alert: {
        severity: 'success',
        title: '双网卡默认天然隔离生效',
        message: 'Windows 默认关闭网桥与 ICS 转发，NAS 无法穿过笔记本访问外网，外网也无法直接触碰内网设备。',
      },
      outcomeSummary: '在笔记本内核拦截，内外网保持安全隔离',
    };
  }

  // ICS / Bridge Enabled
  if (!config.wifiEnabled) {
    const lpm =
      'ICS / 网桥已开启：笔记本允许转发内网流量，但由于 Wi-Fi 外网出口已断开，无 0.0.0.0/0 可用外网链路，转发在无线网卡侧失败。';

    const hops: DualNicHop[] = [
      {
        stepIndex: 0,
        phase: '1. NAS 发起出网',
        nodeId: 'nas',
        tone: 'warn',
        packetLabel: 'NAS 192.168.50.10 → 公网',
        title: 'NAS 发送出网数据包至笔记本',
        explanation: '笔记本已开启 ICS/网桥共享。',
      },
      {
        stepIndex: 1,
        phase: '2. 经过交换机',
        nodeId: 'switch',
        edgeFrom: 'nas',
        edgeTo: 'switch',
        tone: 'warn',
        packetLabel: '转发至 192.168.50.100',
        title: '经由内网交换机送达有线网卡',
        explanation: '流量进入笔记本有线接口。',
      },
      {
        stepIndex: 2,
        phase: '3. 有线网卡收包',
        nodeId: 'nic-eth',
        edgeFrom: 'switch',
        edgeTo: 'nic-eth',
        tone: 'warn',
        packetLabel: '进入 ICS/NAT 转发引擎',
        title: '有线网卡接收并转交 ICS 引擎',
        explanation: '由于开启了连接共享，内核不再阻断非本机目标包。',
      },
      {
        stepIndex: 3,
        phase: '4. Wi-Fi 断开受阻',
        nodeId: 'route-engine',
        edgeFrom: 'nic-eth',
        edgeTo: 'route-engine',
        tone: 'danger',
        packetLabel: '❌ Wi-Fi 已断开，无法转出',
        title: '外网出口断开，ICS 转发终止',
        explanation: lpm,
        lpmDetail: lpm,
      },
    ];

    return {
      scenarioId,
      scenarioName: '从 NAS 尝试访问互联网',
      targetDisplay: 'NAS → 互联网 (110.242.68.66)',
      overallTone: 'warn',
      hops,
      matchedRouteId: null,
      lpmExplanation: lpm,
      alert: {
        severity: 'warn',
        title: 'ICS 已打破隔离（当前仅因 Wi-Fi 断开未通）',
        message: '已开启网桥/ICS，一旦 Wi-Fi 恢复连接，家庭内网设备将直接穿透笔记本连通公网！',
      },
      outcomeSummary: '已开启转发但 Wi-Fi 断开，存在潜在风险',
    };
  }

  const wifiDefault = routes.find((r) => r.id === 'wifi-default');
  const lpm =
    '⚠️ ICS / 网桥转发已开启：笔记本变身软路由/NAT 网关，允许将有线网卡收到的 NAS 流量经 NAT 转换后，命中 Wi-Fi 默认路由 0.0.0.0/0 转发至公网！';

  const hops: DualNicHop[] = [
    {
      stepIndex: 0,
      phase: '1. NAS 发起出网',
      nodeId: 'nas',
      tone: 'danger',
      packetLabel: 'NAS 192.168.50.10 → 公网',
      title: '家庭 NAS 向外网发送请求',
      explanation: '隔离边界已被人为打开，NAS 数据包发往笔记本有线口。',
    },
    {
      stepIndex: 1,
      phase: '2. 经交换机转发',
      nodeId: 'switch',
      edgeFrom: 'nas',
      edgeTo: 'switch',
      tone: 'danger',
      packetLabel: '经交换机送往笔记本',
      title: '交换机送往笔记本有线网卡',
      explanation: '内网数据帧到达笔记本有线网卡。',
    },
    {
      stepIndex: 2,
      phase: '3. 有线口接收',
      nodeId: 'nic-eth',
      edgeFrom: 'switch',
      edgeTo: 'nic-eth',
      tone: 'danger',
      packetLabel: '允许跨网卡转发 (ICS ON)',
      title: '有线网卡接收并进入内核转发',
      explanation: '因开启了网桥 / ICS，系统不再丢弃该数据包。',
    },
    {
      stepIndex: 3,
      phase: '4. NAT 路由转发',
      nodeId: 'route-engine',
      edgeFrom: 'nic-eth',
      edgeTo: 'route-engine',
      tone: 'danger',
      packetLabel: 'ICS/NAT → 命中 Wi-Fi 0.0.0.0/0',
      title: '笔记本执行 NAT 桥接并转发至 Wi-Fi',
      explanation: lpm,
      matchedRouteId: wifiDefault?.id,
      lpmDetail: lpm,
    },
    {
      stepIndex: 4,
      phase: '5. 穿透至 Wi-Fi',
      nodeId: 'nic-wifi',
      edgeFrom: 'route-engine',
      edgeTo: 'nic-wifi',
      tone: 'danger',
      packetLabel: '源 IP 伪装为 192.168.1.105',
      title: '经无线网卡穿透出网',
      explanation: 'NAS 的数据包已通过笔记本的无线网卡成功跨越隔离区。',
      matchedRouteId: wifiDefault?.id,
    },
    {
      stepIndex: 5,
      phase: '6. 连通公网 (高风险)',
      nodeId: 'internet',
      edgeFrom: 'nic-wifi',
      edgeTo: 'internet',
      tone: 'danger',
      packetLabel: '⚠️ 内外网已打通 · 隔离失效',
      title: 'NAS 已成功连通互联网！（安全风险警告）',
      explanation: '纯净内网已不再隔离！若无明确需要，请立即关闭网桥 / Internet 连接共享 (ICS)。',
      matchedRouteId: wifiDefault?.id,
    },
  ];

  return {
    scenarioId,
    scenarioName: '从 NAS 尝试访问互联网',
    targetDisplay: 'NAS → 互联网 (110.242.68.66)',
    overallTone: 'danger',
    hops,
    matchedRouteId: wifiDefault?.id ?? null,
    lpmExplanation: lpm,
    alert: {
      severity: 'danger',
      title: '⚠️ 安全风险：内外网隔离已被网桥/ICS 打通！',
      message: 'NAS 流量正穿过笔记本直连互联网。纯净内网已暴露于外网风险之下，建议保持 ICS 关闭。',
    },
    outcomeSummary: '穿透笔记本连通外网（隔离已打破）',
  };
}
