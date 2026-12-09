import type {
  ClashConfig,
  ClashConnectionRecord,
  ClashHop,
  ClashRuleItem,
  ClashRuleStepState,
  ClashScenarioId,
  ClashSimulationResult,
  FakeIpRecord,
  RouteEntry,
} from './types';

export function buildClashRouteTable(config: ClashConfig): RouteEntry[] {
  const routes: RouteEntry[] = [];

  if (config.inboundMode === 'tun') {
    routes.push(
      {
        id: 'tun-split-low',
        destination: '0.0.0.0',
        netmask: '128.0.0.0',
        prefixLength: 1,
        gateway: '198.18.0.1',
        interfaceIp: '198.18.0.1',
        interfaceLabel: 'Clash-TUN (虚拟网卡)',
        metric: 5,
        source: 'Clash TUN 动态劫持',
        isTunInjected: true,
      },
      {
        id: 'tun-split-high',
        destination: '128.0.0.0',
        netmask: '128.0.0.0',
        prefixLength: 1,
        gateway: '198.18.0.1',
        interfaceIp: '198.18.0.1',
        interfaceLabel: 'Clash-TUN (虚拟网卡)',
        metric: 5,
        source: 'Clash TUN 动态劫持',
        isTunInjected: true,
      },
      {
        id: 'tun-fakeip-range',
        destination: '198.18.0.0',
        netmask: '255.255.0.0',
        prefixLength: 16,
        gateway: '在链路上',
        interfaceIp: '198.18.0.1',
        interfaceLabel: 'Clash-TUN (虚拟网卡)',
        metric: 5,
        source: 'Fake-IP 保留网段',
        isTunInjected: true,
      }
    );
  }

  routes.push(
    {
      id: 'phys-default',
      destination: '0.0.0.0',
      netmask: '0.0.0.0',
      prefixLength: 0,
      gateway: '192.168.1.1',
      interfaceIp: '192.168.1.105',
      interfaceLabel: '物理网卡 (Wi-Fi)',
      metric: 25,
      source: '物理网卡默认网关',
    },
    {
      id: 'phys-lan',
      destination: '192.168.50.0',
      netmask: '255.255.255.0',
      prefixLength: 24,
      gateway: '在链路上',
      interfaceIp: '192.168.50.100',
      interfaceLabel: '物理网卡 (LAN)',
      metric: 281,
      source: '局域网直连',
    }
  );

  return routes;
}

export function buildClashRules(config: ClashConfig): ClashRuleItem[] {
  const geoipRule: ClashRuleItem = {
    id: 'rule-geoip-cn',
    expression: config.geoipNoResolve ? 'GEOIP,CN,DIRECT,no-resolve' : 'GEOIP,CN,DIRECT',
    policy: 'DIRECT',
    note: config.geoipNoResolve
      ? '带 no-resolve：遇域名直接跳过，不触发本地 DNS 解析'
      : '无 no-resolve：遇域名被迫暂停匹配并请求上游 DNS 解析真实 IP',
    isGeoip: true,
    hasNoResolve: config.geoipNoResolve,
  };

  const domainRules: ClashRuleItem[] = [
    {
      id: 'rule-google',
      expression: 'DOMAIN-SUFFIX,google.com,PROXY',
      policy: 'PROXY',
      note: '匹配 Google 系列域名，走海外代理节点',
    },
    {
      id: 'rule-bilibili',
      expression: 'DOMAIN-SUFFIX,bilibili.com,DIRECT',
      policy: 'DIRECT',
      note: '匹配国内视频站域名，走物理网卡直连',
    },
    {
      id: 'rule-ip-8888',
      expression: 'IP-CIDR,8.8.8.8/32,PROXY,no-resolve',
      policy: 'PROXY',
      note: '纯 IP 目标 8.8.8.8 命中代理规则',
    },
  ];

  const matchRule: ClashRuleItem = {
    id: 'rule-match',
    expression: 'MATCH,PROXY',
    policy: 'PROXY',
    note: '兜底规则：未命中以上规则的流量全部走代理',
  };

  if (config.geoipBeforeDomain) {
    return [geoipRule, ...domainRules, matchRule];
  }
  return [...domainRules, geoipRule, matchRule];
}

function makeTimestamp(): string {
  const now = new Date();
  return [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function makeRuleStates(
  rules: ClashRuleItem[],
  overrides: Record<string, { status: ClashRuleStepState['status']; detail: string }>
): ClashRuleStepState[] {
  return rules.map((r) => ({
    ruleId: r.id,
    status: overrides[r.id]?.status ?? 'pending',
    detail: overrides[r.id]?.detail ?? '等待匹配',
  }));
}

export function simulateClashPacket(
  scenarioId: ClashScenarioId,
  config: ClashConfig,
  sequenceCounter = 1
): ClashSimulationResult {
  const rules = buildClashRules(config);
  const ts = makeTimestamp();
  const connId = `conn-${scenarioId}-${sequenceCounter}`;

  // Scenario 1: Chrome -> google.com
  if (scenarioId === 'chrome_google') {
    const isTun = config.inboundMode === 'tun';
    const isFakeIp = config.dnsMode === 'fake_ip';
    const geoipTrap = config.geoipBeforeDomain && !config.geoipNoResolve;
    const fakeIp = '198.18.0.11';
    const realGoogleIp = '142.250.190.46';

    const matchedRouteId = isTun ? 'tun-split-high' : 'phys-default';
    const lpmExplanation = isTun
      ? `TUN 接管原理：Fake-IP (${fakeIp}) 或公网 IP (${realGoogleIp}) 命中 198.18.0.0/16 或 128.0.0.0/1 (/1 > /0)，优先级高于物理网卡默认路由 0.0.0.0/0，强制导向 Clash-TUN！`
      : `系统代理原理：Chrome 主动读取系统 HTTP/SOCKS5 代理配置，直接建立 TCP 连接到 127.0.0.1:7890，无需改动操作系统路由表。`;

    const hops: ClashHop[] = [];
    let step = 0;

    // Step 0: Chrome starts
    hops.push({
      stepIndex: step++,
      phase: '1. 应用发起请求',
      nodeId: 'chrome',
      tone: 'proxy',
      packetLabel: 'Chrome → https://google.com',
      title: 'Chrome 浏览器发起 google.com 访问请求',
      explanation: isTun
        ? '在 TUN 模式下，Chrome 按正常流程先发起 DNS 查询，再将目标连接交给操作系统协议栈。'
        : '在系统代理模式下，Chrome 读取系统设置，直接把域名 "google.com" 封装在 HTTP CONNECT 请求中发给本地 127.0.0.1:7890。',
    });

    // Step 1: DNS / Inbound path
    if (isTun) {
      if (isFakeIp) {
        const fakeEntry: FakeIpRecord = {
          fakeIp,
          domain: 'google.com',
          mode: 'Fake-IP',
          upstreamStatus: geoipTrap ? '稍后被 GEOIP 规则强行触发解析' : '零上游查询（秒回）',
          ttl: '1s (内存常驻)',
          updatedAt: ts,
        };
        hops.push({
          stepIndex: step++,
          phase: '2. Fake-IP 秒回',
          nodeId: 'clash-dns',
          edgeFrom: 'chrome',
          edgeTo: 'clash-dns',
          tone: 'proxy',
          packetLabel: `DNS 秒回 ${fakeIp} (0ms)`,
          title: 'Clash DNS 直接签发假 IP (198.18.0.11) 并记入内存小本本',
          explanation:
            'Fake-IP 模式下，Clash 完全不等待上游 DNS 解析！直接从 198.18.0.0/16 池中分配 198.18.0.11 秒回给 Chrome，并在内存映射表记录“198.18.0.11 ⇄ google.com”。',
          fakeIpEntry: fakeEntry,
        });
      } else {
        const realEntry: FakeIpRecord = {
          fakeIp: realGoogleIp,
          domain: 'google.com',
          mode: 'Real-IP',
          upstreamStatus: '已向上游 223.5.5.5 真实解析',
          realIp: realGoogleIp,
          ttl: '120s',
          updatedAt: ts,
        };
        hops.push({
          stepIndex: step++,
          phase: '2. Real-IP 上游查询',
          nodeId: 'upstream-dns',
          edgeFrom: 'chrome',
          edgeTo: 'upstream-dns',
          tone: 'warn',
          packetLabel: 'DNS 查询 223.5.5.5 → 142.250.190.46',
          title: 'Real-IP 模式：必须等待上游 DNS 返回真实 IP',
          explanation:
            '传统 Real-IP 模式下，Chrome 必须先向本地上游 DNS (223.5.5.5) 解析 google.com 的真实 IP，不仅增加一次 RTT 延迟，还容易遭遇 DNS 污染或泄漏。',
          fakeIpEntry: realEntry,
        });
      }

      // OS Stack -> TUN -> Inbound
      hops.push({
        stepIndex: step++,
        phase: '3. TUN 路由劫持',
        nodeId: 'os-stack',
        edgeFrom: 'chrome',
        edgeTo: 'os-stack',
        tone: 'proxy',
        packetLabel: isFakeIp
          ? `查路由表: ${fakeIp} → /16 Clash-TUN`
          : `查路由表: ${realGoogleIp} → /1 Clash-TUN`,
        title: '操作系统路由表命中 Clash-TUN 虚拟网卡',
        explanation: isFakeIp
          ? 'Chrome 向假 IP 198.18.0.11 发起 TCP SYN，系统查表命中 198.18.0.0/16 -> Clash-TUN。'
          : 'Chrome 向 142.250.190.46 发起 TCP SYN，系统查表命中 128.0.0.0/1 (/1 > /0) 击败物理网卡默认路由，流量被导向 Clash-TUN。',
        matchedRouteId: isFakeIp ? 'tun-fakeip-range' : 'tun-split-high',
        lpmDetail: lpmExplanation,
      });

      hops.push({
        stepIndex: step++,
        phase: '4. 虚拟网卡入站',
        nodeId: 'tun-nic',
        edgeFrom: 'os-stack',
        edgeTo: 'tun-nic',
        tone: 'proxy',
        packetLabel: isFakeIp ? `反查小本本: ${fakeIp} → google.com` : `TUN 截获 ${realGoogleIp}`,
        title: 'Clash-TUN 接管三层 IP 包并送入核心',
        explanation: isFakeIp
          ? 'Clash 核心收到目标为 198.18.0.11 的连接后，立刻反查“Fake-IP 内存小本本”，瞬间还原出真实目标域名 google.com！'
          : 'Clash-TUN 虚拟网卡将截获的 TCP/IP 包解包并递交给 Clash Inbound 模块。',
        matchedRouteId: isFakeIp ? 'tun-fakeip-range' : 'tun-split-high',
      });

      hops.push({
        stepIndex: step++,
        phase: '5. 核心入站',
        nodeId: 'clash-inbound',
        edgeFrom: 'tun-nic',
        edgeTo: 'clash-inbound',
        tone: 'proxy',
        packetLabel: 'Inbound (TUN) · Host: google.com',
        title: '进入 Clash 核心入站调度器',
        explanation: '连接元信息已组装完毕（进程：chrome.exe，目标域名：google.com），准备进入规则瀑布流引擎。',
      });
    } else {
      // System Proxy Mode
      hops.push({
        stepIndex: step++,
        phase: '2. 系统代理入站',
        nodeId: 'clash-inbound',
        edgeFrom: 'chrome',
        edgeTo: 'clash-inbound',
        tone: 'proxy',
        packetLabel: 'CONNECT google.com:443 → :7890',
        title: 'Chrome 直连 Clash 本地代理端口 (:7890)',
        explanation:
          'Chrome 支持系统代理，直接携带原始域名 google.com 连接到 Clash 的 Mixed Inbound (:7890)，此时甚至尚未触发本地 DNS。',
      });

      if (isFakeIp) {
        const fakeEntry: FakeIpRecord = {
          fakeIp,
          domain: 'google.com',
          mode: 'Fake-IP',
          upstreamStatus: geoipTrap ? '将被 GEOIP 规则强行打破' : '跳过本地解析（远程解析）',
          ttl: '1s (内存常驻)',
          updatedAt: ts,
        };
        hops.push({
          stepIndex: step++,
          phase: '3. DNS 引擎登记',
          nodeId: 'clash-dns',
          edgeFrom: 'clash-inbound',
          edgeTo: 'clash-dns',
          tone: 'proxy',
          packetLabel: `Fake-IP 映射 ${fakeIp} ⇄ google.com`,
          title: 'DNS 引擎登记域名映射，不触发上游解析',
          explanation:
            '系统代理已直接携带域名，配合 Fake-IP 策略无需在本地解析真实 IP，保持域名完整交给规则引擎和远程代理节点。',
          fakeIpEntry: fakeEntry,
        });
      } else {
        const realEntry: FakeIpRecord = {
          fakeIp: realGoogleIp,
          domain: 'google.com',
          mode: 'Real-IP',
          upstreamStatus: '已向本地上游 DNS 解析',
          realIp: realGoogleIp,
          ttl: '120s',
          updatedAt: ts,
        };
        hops.push({
          stepIndex: step++,
          phase: '3. Real-IP DNS',
          nodeId: 'clash-dns',
          edgeFrom: 'clash-inbound',
          edgeTo: 'clash-dns',
          tone: 'warn',
          packetLabel: `Real-IP 解析 → ${realGoogleIp}`,
          title: 'Real-IP 模式下 DNS 模块记录本地解析结果',
          explanation: '传统模式下本地 DNS 会参与解析，带来额外延迟并可能泄露查询记录。',
          fakeIpEntry: realEntry,
        });
      }
    }

    // Rules Waterfall (handle GEOIP trap!)
    if (geoipTrap) {
      hops.push({
        stepIndex: step++,
        phase: `${step}. 规则匹配受阻`,
        nodeId: 'clash-rules',
        edgeFrom: isTun ? 'clash-inbound' : 'clash-dns',
        edgeTo: 'clash-rules',
        tone: 'danger',
        packetLabel: '⏸️ 遇 GEOIP,CN (无 no-resolve) 暂停！',
        title: '规则陷阱触发：GEOIP,CN 排在域名规则前且未加 no-resolve！',
        explanation:
          '规则瀑布流从上往下第一条就遇到 GEOIP,CN,DIRECT，但此时手里只有域名 google.com 而没有真实 IP！Clash 被迫暂停匹配，强行向本地上游 DNS 发起一次真实 IP 查询！',
        ruleStates: makeRuleStates(rules, {
          'rule-geoip-cn': {
            status: 'paused_dns',
            detail: '⏸️ 暂停匹配！需要真实 IP 判断归属地，强制查上游 DNS',
          },
        }),
      });

      const leakEntry: FakeIpRecord = {
        fakeIp: isFakeIp ? fakeIp : realGoogleIp,
        domain: 'google.com',
        mode: isFakeIp ? 'Fake-IP' : 'Real-IP',
        upstreamStatus: '⚠️ 被 GEOIP 规则强行泄露至 223.5.5.5',
        realIp: realGoogleIp,
        ttl: '60s',
        updatedAt: ts,
      };

      hops.push({
        stepIndex: step++,
        phase: `${step}. 被迫 DNS 泄露`,
        nodeId: 'upstream-dns',
        edgeFrom: 'clash-rules',
        edgeTo: 'upstream-dns',
        isDnsLeakEdge: true,
        tone: 'danger',
        packetLabel: '⚠️ DNS 泄露查询: google.com → 223.5.5.5',
        title: 'Clash 被迫向本地上游 DNS 发起真实 IP 查询（卡顿 + DNS 泄露）',
        explanation:
          '哪怕你开了 Fake-IP，未加 no-resolve 的 GEOIP 规则也会把它彻底打回原形！本地 ISP 的 DNS 看到了你在查 google.com，且等待 DNS 回复造成明显卡顿。',
        fakeIpEntry: leakEntry,
        ruleStates: makeRuleStates(rules, {
          'rule-geoip-cn': {
            status: 'paused_dns',
            detail: `查得 IP ${realGoogleIp} (美国) ≠ CN，继续向下匹配`,
          },
        }),
      });

      hops.push({
        stepIndex: step++,
        phase: `${step}. 命中代理规则`,
        nodeId: 'clash-rules',
        edgeFrom: 'upstream-dns',
        edgeTo: 'clash-rules',
        tone: 'proxy',
        packetLabel: '✅ 命中 DOMAIN-SUFFIX,google.com,PROXY',
        title: '跳过 GEOIP,CN，命中 google.com → PROXY',
        explanation:
          '拿到真实 IP 发现不是中国 IP 后，才跳过 GEOIP,CN 并命中下一条 DOMAIN-SUFFIX,google.com,PROXY。解决办法：把 GEOIP 放末尾或加上 no-resolve！',
        ruleStates: makeRuleStates(rules, {
          'rule-geoip-cn': { status: 'skipped', detail: '已解析真实 IP (US)，不匹配 CN，跳过' },
          'rule-google': { status: 'matched', detail: '✅ 命中域名后缀 google.com → PROXY' },
        }),
      });
    } else if (config.geoipBeforeDomain && config.geoipNoResolve) {
      hops.push({
        stepIndex: step++,
        phase: `${step}. 规则瀑布流匹配`,
        nodeId: 'clash-rules',
        edgeFrom: isTun ? 'clash-inbound' : 'clash-dns',
        edgeTo: 'clash-rules',
        tone: 'proxy',
        packetLabel: '跳过 GEOIP(no-resolve) → 命中 PROXY',
        title: 'no-resolve 生效：跳过 GEOIP 不查 DNS，秒中 PROXY',
        explanation:
          '尽管 GEOIP,CN 排在前面，但因为添加了 no-resolve 参数，遇到域名请求时直接无视跳过，零额外 DNS 查询，瞬间命中 DOMAIN-SUFFIX,google.com,PROXY！',
        ruleStates: makeRuleStates(rules, {
          'rule-geoip-cn': { status: 'skipped', detail: '已带 no-resolve：跳过域名，不查 DNS' },
          'rule-google': { status: 'matched', detail: '✅ 命中域名后缀 google.com → PROXY' },
        }),
      });
    } else {
      hops.push({
        stepIndex: step++,
        phase: `${step}. 规则瀑布流匹配`,
        nodeId: 'clash-rules',
        edgeFrom: isTun ? 'clash-inbound' : 'clash-dns',
        edgeTo: 'clash-rules',
        tone: 'proxy',
        packetLabel: '✅ 命中 DOMAIN-SUFFIX,google.com,PROXY',
        title: '规则瀑布流第一条即命中 PROXY',
        explanation:
          '域名规则位于 GEOIP 之前，直接匹配 DOMAIN-SUFFIX,google.com,PROXY，全程零本地 DNS 泄露。',
        ruleStates: makeRuleStates(rules, {
          'rule-google': { status: 'matched', detail: '✅ 命中域名后缀 google.com → PROXY' },
        }),
      });
    }

    // Outbound anti-loop socket binding to physical NIC
    hops.push({
      stepIndex: step++,
      phase: `${step}. 防环路绑定物理网卡`,
      nodeId: 'phys-nic',
      edgeFrom: 'clash-rules',
      edgeTo: 'phys-nic',
      isAntiLoopEdge: true,
      tone: 'proxy',
      packetLabel: 'Socket 绑定物理网卡 · 跳过 TUN 防死循环',
      title: '关键防环路：Clash 出站 Socket 绑定物理网卡，绕过 TUN 路由',
      explanation: isFakeIp
        ? 'Clash 将加密后的请求（内部携带真实域名 "google.com" 而非假 IP 198.18.0.11！）通过 Socket 绑定物理网卡 / SO_MARK 绕过 TUN 路由直发，防止发往代理服务器的包再次被 TUN 劫持造成死循环！'
        : 'Clash 将加密隧道流量通过 Socket 绑定物理网卡（跳过 TUN 虚拟网卡路由），避免代理出站流量再次跌入 0.0.0.0/1 TUN 黑洞引发死循环。',
      showAntiLoopCallout: true,
      matchedRouteId: 'phys-default',
    });

    // Proxy server -> google.com
    hops.push({
      stepIndex: step++,
      phase: `${step}. 加密隧道出站`,
      nodeId: 'proxy-server',
      edgeFrom: 'phys-nic',
      edgeTo: 'proxy-server',
      tone: 'proxy',
      packetLabel: isFakeIp
        ? '加密隧道 (携带域名 google.com) → 海外节点'
        : '加密隧道 → 海外代理节点 → google.com',
      title: '经由加密代理隧道直达海外代理服务器，远程解析并访问 google.com',
      explanation: isFakeIp
        ? '出站发送的是还原后的“域名 google.com”而非 198.18.0.11 假 IP！海外代理服务器在远端完成无污染 DNS 解析并访问 google.com。'
        : '流量通过 TLS/AEAD 加密隧道抵达海外代理节点，由节点代为访问 google.com 并回传数据。',
      showAntiLoopCallout: true,
    });

    const conn: ClashConnectionRecord = {
      id: connId,
      timestamp: ts,
      process: 'chrome.exe',
      host: isFakeIp ? `google.com (${fakeIp})` : 'google.com:443',
      inbound: isTun ? 'TUN (198.18.0.1)' : 'Mixed (:7890)',
      rule: 'DOMAIN-SUFFIX,google.com',
      chain: 'PROXY → 海外节点',
      tone: geoipTrap ? 'danger' : 'proxy',
      status: '已建立',
    };

    return {
      scenarioId,
      scenarioName: 'Chrome 访问 google.com',
      targetDisplay: 'google.com:443',
      overallTone: geoipTrap ? 'danger' : 'proxy',
      hops,
      rules,
      matchedRouteId: isTun ? (isFakeIp ? 'tun-fakeip-range' : 'tun-split-high') : matchedRouteId,
      lpmExplanation,
      alert: geoipTrap
        ? {
            severity: 'danger',
            title: '⚠️ 触发 GEOIP 规则陷阱：发生本地 DNS 泄露与匹配暂停！',
            message:
              'GEOIP,CN 位于域名规则之前且未添加 no-resolve，导致 Clash 强行暂停并向 223.5.5.5 解析了 google.com 的真实 IP。请开启 no-resolve 或关闭“GEOIP 置顶”。',
          }
        : {
            severity: 'info',
            title: isFakeIp
              ? 'Fake-IP + 防环路隧道完美运行'
              : 'Real-IP 代理链路已建立（建议体验 Fake-IP 对比延迟）',
            message: isFakeIp
              ? '本地 0ms 返回假 IP，出站还原为域名发送给海外节点，并通过 Socket 绑定物理网卡跳过 TUN 防止死循环。'
              : '已通过防环路机制经物理网卡连向海外代理节点；切换到 Fake-IP 可彻底消除本地 DNS 等待。',
          },
      connectionRecord: conn,
      outcomeSummary: geoipTrap ? '经历 DNS 泄露暂停后走 PROXY 出站' : '经防环路加密隧道走 PROXY 出站',
    };
  }

  // Scenario 2: Chrome -> bilibili.com (DIRECT)
  if (scenarioId === 'chrome_bilibili') {
    const isTun = config.inboundMode === 'tun';
    const isFakeIp = config.dnsMode === 'fake_ip';
    const geoipTrap = config.geoipBeforeDomain && !config.geoipNoResolve;
    const fakeIp = '198.18.0.12';
    const realBiliIp = '119.3.70.188';

    const hops: ClashHop[] = [];
    let step = 0;

    hops.push({
      stepIndex: step++,
      phase: '1. 应用发起请求',
      nodeId: 'chrome',
      tone: 'lan',
      packetLabel: 'Chrome → https://bilibili.com',
      title: 'Chrome 访问国内网站 bilibili.com',
      explanation: '目标为国内直连站点，预期走 DIRECT 规则经物理网卡直接访问，不消耗代理流量且保持最低延迟。',
    });

    if (isTun) {
      if (isFakeIp) {
        hops.push({
          stepIndex: step++,
          phase: '2. Fake-IP 秒回',
          nodeId: 'clash-dns',
          edgeFrom: 'chrome',
          edgeTo: 'clash-dns',
          tone: 'lan',
          packetLabel: `DNS 秒回 ${fakeIp}`,
          title: 'Clash DNS 秒回 198.18.0.12 并写入映射表',
          explanation: '在规则判断完成前，Clash 先返回假 IP 198.18.0.12 让浏览器立刻发起连接，并在内存登记映射。',
          fakeIpEntry: {
            fakeIp,
            domain: 'bilibili.com',
            mode: 'Fake-IP',
            upstreamStatus: '直连出站时再查国内 DNS',
            ttl: '1s',
            updatedAt: ts,
          },
        });
      } else {
        hops.push({
          stepIndex: step++,
          phase: '2. 上游 DNS 解析',
          nodeId: 'upstream-dns',
          edgeFrom: 'chrome',
          edgeTo: 'upstream-dns',
          tone: 'lan',
          packetLabel: `223.5.5.5 → ${realBiliIp}`,
          title: '本地上游 DNS 返回国内 CDN 节点 IP',
          explanation: '获取国内最优 CDN IP 119.3.70.188。',
          fakeIpEntry: {
            fakeIp: realBiliIp,
            domain: 'bilibili.com',
            mode: 'Real-IP',
            upstreamStatus: '已返回国内 CDN IP',
            realIp: realBiliIp,
            ttl: '120s',
            updatedAt: ts,
          },
        });
      }

      hops.push({
        stepIndex: step++,
        phase: '3. TUN 路由接管',
        nodeId: 'os-stack',
        edgeFrom: 'chrome',
        edgeTo: 'os-stack',
        tone: 'lan',
        packetLabel: isFakeIp ? `${fakeIp} → Clash-TUN` : `${realBiliIp} → 0.0.0.0/1 TUN`,
        title: '系统路由表将流量导入 Clash-TUN',
        explanation: isFakeIp
          ? '命中 198.18.0.0/16 路由进入 Clash-TUN。'
          : '119.3.70.188 命中 0.0.0.0/1 (/1 > /0) 进入 Clash-TUN。',
        matchedRouteId: isFakeIp ? 'tun-fakeip-range' : 'tun-split-low',
      });

      hops.push({
        stepIndex: step++,
        phase: '4. 虚拟网卡入站',
        nodeId: 'tun-nic',
        edgeFrom: 'os-stack',
        edgeTo: 'tun-nic',
        tone: 'lan',
        packetLabel: isFakeIp ? `还原域名 bilibili.com` : `TUN 截获 ${realBiliIp}`,
        title: 'Clash-TUN 还原目标域名并送入核心',
        explanation: '进入 Clash Inbound 开始分流规则判定。',
      });

      hops.push({
        stepIndex: step++,
        phase: '5. 核心入站',
        nodeId: 'clash-inbound',
        edgeFrom: 'tun-nic',
        edgeTo: 'clash-inbound',
        tone: 'lan',
        packetLabel: 'Inbound (TUN) · bilibili.com',
        title: '进入 Clash 核心分流器',
        explanation: '准备进行规则瀑布流匹配。',
      });
    } else {
      hops.push({
        stepIndex: step++,
        phase: '2. 系统代理入站',
        nodeId: 'clash-inbound',
        edgeFrom: 'chrome',
        edgeTo: 'clash-inbound',
        tone: 'lan',
        packetLabel: 'CONNECT bilibili.com:443 → :7890',
        title: 'Chrome 将 bilibili.com 交给 Clash :7890',
        explanation: '系统代理模式下所有浏览器流量先汇总到 Clash 入站，再由规则决定直连还是代理。',
      });
    }

    if (geoipTrap) {
      hops.push({
        stepIndex: step++,
        phase: `${step}. 遇 GEOIP 暂停解析`,
        nodeId: 'clash-rules',
        edgeFrom: 'clash-inbound',
        edgeTo: 'clash-rules',
        tone: 'warn',
        packetLabel: '⏸️ GEOIP,CN 触发本地 DNS 查询',
        title: 'GEOIP,CN 排在前面且无 no-resolve，触发上游解析',
        explanation: '为判断 bilibili.com 是否属 CN，Clash 暂停匹配并向 223.5.5.5 解析出 119.3.70.188，命中 GEOIP,CN,DIRECT。',
        ruleStates: makeRuleStates(rules, {
          'rule-geoip-cn': { status: 'matched', detail: `解析得 ${realBiliIp} (CN) → ✅ 命中 DIRECT` },
        }),
      });
    } else {
      const skippedMap: Record<string, { status: ClashRuleStepState['status']; detail: string }> = {
        'rule-google': { status: 'skipped', detail: '域名不匹配 google.com，跳过' },
        'rule-bilibili': { status: 'matched', detail: '✅ 命中 DOMAIN-SUFFIX,bilibili.com → DIRECT' },
      };
      if (config.geoipBeforeDomain) {
        skippedMap['rule-geoip-cn'] = { status: 'skipped', detail: '带 no-resolve：跳过域名' };
      }
      hops.push({
        stepIndex: step++,
        phase: `${step}. 命中直连规则`,
        nodeId: 'clash-rules',
        edgeFrom: 'clash-inbound',
        edgeTo: 'clash-rules',
        tone: 'lan',
        packetLabel: '✅ 命中 bilibili.com → DIRECT',
        title: '规则瀑布流命中 DIRECT 直连策略',
        explanation: '命中 DOMAIN-SUFFIX,bilibili.com,DIRECT，决定不走海外代理节点，直接由本机物理网卡直连。',
        ruleStates: makeRuleStates(rules, skippedMap),
      });
    }

    hops.push({
      stepIndex: step++,
      phase: `${step}. 物理网卡防环路出站`,
      nodeId: 'phys-nic',
      edgeFrom: 'clash-rules',
      edgeTo: 'phys-nic',
      isAntiLoopEdge: true,
      tone: 'lan',
      packetLabel: 'DIRECT · Socket 绑定物理网卡直出',
      title: '经物理网卡直连出站（同样跳过 TUN 防止死循环）',
      explanation: isFakeIp
        ? `因为是 DIRECT 直连，Clash 此时向国内 DNS 解析出真实 IP ${realBiliIp}，并绑定物理网卡直接建立连接（绕过 TUN 路由防环路）。`
        : `Clash 绑定物理网卡直接连接 ${realBiliIp}，跳过 TUN 虚拟网卡，确保直连流量不回环。`,
      showAntiLoopCallout: true,
      matchedRouteId: 'phys-default',
      fakeIpEntry: isFakeIp
        ? {
            fakeIp,
            domain: 'bilibili.com',
            mode: 'Fake-IP',
            upstreamStatus: `DIRECT 出站已解析国内 IP ${realBiliIp}`,
            realIp: realBiliIp,
            ttl: '120s',
            updatedAt: ts,
          }
        : undefined,
    });

    hops.push({
      stepIndex: step++,
      phase: `${step}. 抵达国内目标`,
      nodeId: 'direct-target',
      edgeFrom: 'phys-nic',
      edgeTo: 'direct-target',
      tone: 'lan',
      packetLabel: '200 OK · 国内高速直连',
      title: '高速直连 bilibili.com 成功',
      explanation: '国内流量未绕路海外代理，实现分流零损耗。',
    });

    const conn: ClashConnectionRecord = {
      id: connId,
      timestamp: ts,
      process: 'chrome.exe',
      host: isFakeIp ? `bilibili.com (${fakeIp})` : 'bilibili.com:443',
      inbound: isTun ? 'TUN (198.18.0.1)' : 'Mixed (:7890)',
      rule: geoipTrap ? 'GEOIP,CN' : 'DOMAIN-SUFFIX,bilibili.com',
      chain: 'DIRECT (物理网卡直连)',
      tone: 'lan',
      status: '已直连',
    };

    return {
      scenarioId,
      scenarioName: 'Chrome 访问 bilibili.com',
      targetDisplay: 'bilibili.com:443',
      overallTone: 'lan',
      hops,
      rules,
      matchedRouteId: isTun ? (isFakeIp ? 'tun-fakeip-range' : 'tun-split-low') : 'phys-default',
      lpmExplanation: isTun
        ? '入站经 TUN 虚拟网卡截获，命中 DIRECT 规则后，Clash 通过 Socket 绑定物理网卡跳过 TUN 直连国内服务器。'
        : '经 :7890 系统代理入站，命中 DIRECT 规则后直接走物理网卡访问国内服务器。',
      alert: {
        severity: 'success',
        title: '国内流量精准 DIRECT 直连',
        message: '命中直连规则，流量经物理网卡直达国内服务器，不消耗海外节点流量。',
      },
      connectionRecord: conn,
      outcomeSummary: '命中 DIRECT，经物理网卡直连 bilibili.com',
    };
  }

  // Scenario 3: Game.exe (does not obey System Proxy) -> 8.8.8.8
  if (scenarioId === 'game_8888') {
    const isTun = config.inboundMode === 'tun';

    if (!isTun) {
      const lpm =
        '未代理原因：系统代理只是应用层约定（写入注册表/环境变量）。Game.exe 与大多数命令行工具根本不读取系统代理，直接查系统路由表命中物理网卡 0.0.0.0/0 裸奔出网！';

      const hops: ClashHop[] = [
        {
          stepIndex: 0,
          phase: '1. 游戏发包',
          nodeId: 'game',
          tone: 'danger',
          packetLabel: 'Game.exe UDP/TCP → 8.8.8.8',
          title: 'Game.exe 发起联机/DNS 请求至 8.8.8.8',
          explanation: '传统游戏客户端、终端程序不遵循 Windows 系统代理设置，完全无视本地 127.0.0.1:7890 端口。',
        },
        {
          stepIndex: 1,
          phase: '2. 绕过 Clash 查表',
          nodeId: 'os-stack',
          edgeFrom: 'game',
          edgeTo: 'os-stack',
          tone: 'danger',
          packetLabel: '直接命中物理默认路由 0.0.0.0/0',
          title: '系统路由表只有物理网卡默认路由',
          explanation: lpm,
          matchedRouteId: 'phys-default',
          lpmDetail: lpm,
        },
        {
          stepIndex: 2,
          phase: '3. 物理网卡裸奔出网',
          nodeId: 'phys-nic',
          edgeFrom: 'os-stack',
          edgeTo: 'phys-nic',
          tone: 'danger',
          packetLabel: '⚠️ 绕过 Clash · 未经过代理',
          title: '数据包直接从物理网卡发出（未代理）',
          explanation: 'Clash 连接列表完全看不到这条流量！请将左侧入站模式切换为“TUN 虚拟网卡模式”查看强制接管效果。',
          matchedRouteId: 'phys-default',
        },
        {
          stepIndex: 3,
          phase: '4. 直连外网受阻/高延迟',
          nodeId: 'direct-target',
          edgeFrom: 'phys-nic',
          edgeTo: 'direct-target',
          tone: 'danger',
          packetLabel: '⚠️ 未走代理（高丢包/超时）',
          title: '绕过 Clash 直连 8.8.8.8（未代理警告）',
          explanation: '这就是为什么只开系统代理时，游戏加速器和终端 curl/git 经常不生效的原因。',
        },
      ];

      const conn: ClashConnectionRecord = {
        id: connId,
        timestamp: ts,
        process: 'Game.exe',
        host: '8.8.8.8:443',
        inbound: '绕过 Clash (未接管)',
        rule: '未进入 Clash',
        chain: '物理网卡裸连 (未代理)',
        tone: 'danger',
        status: '已绕过',
      };

      return {
        scenarioId,
        scenarioName: 'Game.exe 访问 8.8.8.8',
        targetDisplay: '8.8.8.8 (纯 IP 流量)',
        overallTone: 'danger',
        hops,
        rules,
        matchedRouteId: 'phys-default',
        lpmExplanation: lpm,
        alert: {
          severity: 'danger',
          title: '⚠️ 流量绕过 Clash：Game.exe 未被代理！',
          message: '游戏/终端进程不读取系统代理 (:7890)，直接走了物理网卡。请切换至“TUN 虚拟网卡模式”实现操作系统级强制接管！',
        },
        connectionRecord: conn,
        outcomeSummary: '绕过系统代理，经物理网卡直出（未代理）',
      };
    }

    // TUN Mode captures Game.exe!
    const lpm =
      'TUN 强制接管原理：Clash 在路由表插入了 0.0.0.0/1 和 128.0.0.0/1 两条 /1 路由（合起来刚好覆盖整个 IPv4 空间）。因最长前缀匹配 /1 > /0，8.8.8.8 精准命中 0.0.0.0/1，无视应用是否支持代理，在三层强制吸入 Clash-TUN！';

    const ruleOverrides: Record<string, { status: ClashRuleStepState['status']; detail: string }> = {
      'rule-google': { status: 'skipped', detail: '目标为纯 IP，跳过域名规则' },
      'rule-bilibili': { status: 'skipped', detail: '目标为纯 IP，跳过域名规则' },
      'rule-ip-8888': { status: 'matched', detail: '✅ 命中 IP-CIDR,8.8.8.8/32 → PROXY' },
    };
    if (config.geoipBeforeDomain) {
      ruleOverrides['rule-geoip-cn'] = {
        status: 'skipped',
        detail: '8.8.8.8 属美国 IP (US) ≠ CN，直接跳过',
      };
    }

    const hops: ClashHop[] = [
      {
        stepIndex: 0,
        phase: '1. 游戏发包',
        nodeId: 'game',
        tone: 'proxy',
        packetLabel: 'Game.exe → 8.8.8.8 (纯 IP)',
        title: 'Game.exe 直接向 8.8.8.8 发起连接',
        explanation: 'Game.exe 依然不知道 Clash 的存在，它只是正常把 IP 包交给操作系统。',
      },
      {
        stepIndex: 1,
        phase: '2. /1 路由截胡',
        nodeId: 'os-stack',
        edgeFrom: 'game',
        edgeTo: 'os-stack',
        tone: 'proxy',
        packetLabel: '命中 0.0.0.0/1 (/1 > /0) → TUN',
        title: '系统路由表命中 Clash-TUN 的 0.0.0.0/1 路由！',
        explanation: lpm,
        matchedRouteId: 'tun-split-low',
        lpmDetail: lpm,
      },
      {
        stepIndex: 2,
        phase: '3. 虚拟网卡拦截',
        nodeId: 'tun-nic',
        edgeFrom: 'os-stack',
        edgeTo: 'tun-nic',
        tone: 'proxy',
        packetLabel: 'Clash-TUN 强制接管 Game.exe',
        title: 'Clash-TUN 虚拟网卡成功截获游戏流量',
        explanation: '因为发生在操作系统网络层 (Layer 3)，无论是游戏、SSH、Docker 还是终端工具都会被无感强制接管。',
        matchedRouteId: 'tun-split-low',
      },
      {
        stepIndex: 3,
        phase: '4. 进入 Clash 核心',
        nodeId: 'clash-inbound',
        edgeFrom: 'tun-nic',
        edgeTo: 'clash-inbound',
        tone: 'proxy',
        packetLabel: 'Inbound (TUN) · Game.exe → 8.8.8.8',
        title: '封装元信息送入规则引擎',
        explanation: '因为目标已经是纯 IP 8.8.8.8，无需经过 DNS 模块，直接进入规则瀑布流。',
      },
      {
        stepIndex: 4,
        phase: '5. 规则匹配',
        nodeId: 'clash-rules',
        edgeFrom: 'clash-inbound',
        edgeTo: 'clash-rules',
        tone: 'proxy',
        packetLabel: '✅ 命中 IP-CIDR,8.8.8.8/32 → PROXY',
        title: '规则瀑布流命中 PROXY 代理策略',
        explanation: '命中 IP-CIDR,8.8.8.8/32,PROXY，交由代理出站。',
        ruleStates: makeRuleStates(rules, ruleOverrides),
      },
      {
        stepIndex: 5,
        phase: '6. 防环路出站',
        nodeId: 'phys-nic',
        edgeFrom: 'clash-rules',
        edgeTo: 'phys-nic',
        isAntiLoopEdge: true,
        tone: 'proxy',
        packetLabel: 'Socket 绑定物理网卡 · 跳过 TUN',
        title: '防死循环出站：跳过 TUN 路由直走物理网卡',
        explanation: 'Clash 出站连接直接绑定物理网卡接口发送，避开 0.0.0.0/1 虚拟路由，避免数据包无限死循环！',
        showAntiLoopCallout: true,
        matchedRouteId: 'phys-default',
      },
      {
        stepIndex: 6,
        phase: '7. 加密代理抵达',
        nodeId: 'proxy-server',
        edgeFrom: 'phys-nic',
        edgeTo: 'proxy-server',
        tone: 'proxy',
        packetLabel: '加密隧道 → 海外节点 → 8.8.8.8',
        title: 'Game.exe 成功通过海外代理隧道连接 8.8.8.8',
        explanation: 'TUN 虚拟网卡成功解决了非代理软件的全局接管难题！',
        showAntiLoopCallout: true,
      },
    ];

    const conn: ClashConnectionRecord = {
      id: connId,
      timestamp: ts,
      process: 'Game.exe',
      host: '8.8.8.8:443',
      inbound: 'TUN (198.18.0.1)',
      rule: 'IP-CIDR,8.8.8.8/32',
      chain: 'PROXY → 海外节点',
      tone: 'proxy',
      status: '已建立',
    };

    return {
      scenarioId,
      scenarioName: 'Game.exe 访问 8.8.8.8',
      targetDisplay: '8.8.8.8 (纯 IP 流量)',
      overallTone: 'proxy',
      hops,
      rules,
      matchedRouteId: 'tun-split-low',
      lpmExplanation: lpm,
      alert: {
        severity: 'success',
        title: 'TUN 虚拟网卡成功接管 Game.exe！',
        message: '路由表中的 0.0.0.0/1 (/1 > /0) 在三层强制劫持了不支持代理的游戏进程，并通过防环路隧道加密转发。',
      },
      connectionRecord: conn,
      outcomeSummary: '经 Clash-TUN 强力接管并加密走 PROXY 出站',
    };
  }

  // Scenario 4: LAN Device -> Laptop :7890 -> Internet (Allow LAN toggle)
  if (!config.allowLan) {
    const lpm =
      '安全监听机制：当 Allow LAN 关闭时，Clash 仅在本地回环地址 127.0.0.1:7890 监听。来自局域网其他设备 (192.168.50.25) 发往本机局域网 IP 192.168.50.100:7890 的连接会被直接拒绝 (Connection Refused)！';

    const hops: ClashHop[] = [
      {
        stepIndex: 0,
        phase: '1. 内网设备发起请求',
        nodeId: 'lan-device',
        tone: 'warn',
        packetLabel: '内网手机 192.168.50.25 → :7890',
        title: '局域网其他设备尝试使用笔记本的 Clash 代理端口',
        explanation: '同局域网内的手机/平板/游戏机将 HTTP 代理指向笔记本的局域网 IP 192.168.50.100:7890。',
      },
      {
        stepIndex: 1,
        phase: '2. 抵达物理网卡',
        nodeId: 'phys-nic',
        edgeFrom: 'lan-device',
        edgeTo: 'phys-nic',
        tone: 'warn',
        packetLabel: '入站 192.168.50.100:7890',
        title: '连接请求抵达笔记本局域网网卡',
        explanation: '数据包经局域网到达笔记本的 192.168.50.100 接口。',
        matchedRouteId: 'phys-lan',
      },
      {
        stepIndex: 2,
        phase: '3. 端口拒绝连接',
        nodeId: 'clash-inbound',
        edgeFrom: 'phys-nic',
        edgeTo: 'clash-inbound',
        tone: 'danger',
        packetLabel: '❌ TCP RST · Allow LAN 已关闭',
        title: '连接被拒绝：Clash 仅监听 127.0.0.1:7890',
        explanation: lpm,
        lpmDetail: lpm,
      },
    ];

    const conn: ClashConnectionRecord = {
      id: connId,
      timestamp: ts,
      process: 'LAN 192.168.50.25',
      host: 'github.com:443',
      inbound: '192.168.50.100:7890',
      rule: 'Allow LAN = false',
      chain: 'REJECT (TCP RST)',
      tone: 'danger',
      status: '已拒绝',
    };

    return {
      scenarioId,
      scenarioName: '内网其他设备通过笔记本端口访问外网',
      targetDisplay: '192.168.50.25 → :7890 → github.com',
      overallTone: 'danger',
      hops,
      rules,
      matchedRouteId: 'phys-lan',
      lpmExplanation: lpm,
      alert: {
        severity: 'danger',
        title: '局域网代理请求被拒绝 (Allow LAN 关闭)',
        message: 'Clash 当前仅绑定 127.0.0.1 本地回环。开启左侧“Allow LAN (允许局域网连接)”开关可切换为监听 0.0.0.0:7890。',
      },
      connectionRecord: conn,
      outcomeSummary: '因 Allow LAN 关闭被拒绝',
    };
  }

  // Allow LAN ON
  const isFakeIp = config.dnsMode === 'fake_ip';
  const lpm =
    '局域网共享代理生效：开启 Allow LAN 后，Clash 将监听地址从 127.0.0.1:7890 扩展为 0.0.0.0:7890（或 * :7890），充当局域网软路由/代理网关为内网设备转发外网请求。';

  const ruleOverrides: Record<string, { status: ClashRuleStepState['status']; detail: string }> = {
    'rule-google': { status: 'skipped', detail: '不匹配 google.com' },
    'rule-bilibili': { status: 'skipped', detail: '不匹配 bilibili.com' },
    'rule-ip-8888': { status: 'skipped', detail: '不匹配 8.8.8.8/32' },
    'rule-geoip-cn': {
      status: 'skipped',
      detail: config.geoipNoResolve ? '带 no-resolve：跳过域名' : '非 CN IP，跳过',
    },
    'rule-match': { status: 'matched', detail: '✅ 命中兜底规则 MATCH → PROXY' },
  };

  const hops: ClashHop[] = [
    {
      stepIndex: 0,
      phase: '1. 内网设备发包',
      nodeId: 'lan-device',
      tone: 'proxy',
      packetLabel: 'LAN 192.168.50.25 → github.com',
      title: '内网设备通过笔记本 :7890 端口请求外网',
      explanation: '内网设备将代理设置为 192.168.50.100:7890，发起 github.com 访问。',
    },
    {
      stepIndex: 1,
      phase: '2. 网卡接收局域网包',
      nodeId: 'phys-nic',
      edgeFrom: 'lan-device',
      edgeTo: 'phys-nic',
      tone: 'proxy',
      packetLabel: 'LAN 192.168.50.0/24 入站',
      title: '笔记本物理网卡收到来自 192.168.50.25 的代理请求',
      explanation: '命中局域网直连网段 192.168.50.0/24，送交监听在 0.0.0.0:7890 的 Clash 服务。',
      matchedRouteId: 'phys-lan',
    },
    {
      stepIndex: 2,
      phase: '3. Allow LAN 放行入站',
      nodeId: 'clash-inbound',
      edgeFrom: 'phys-nic',
      edgeTo: 'clash-inbound',
      tone: 'proxy',
      packetLabel: '0.0.0.0:7890 放行局域网入站',
      title: 'Allow LAN 开启：Clash 接收局域网代理连接',
      explanation: lpm,
      lpmDetail: lpm,
    },
    {
      stepIndex: 3,
      phase: '4. 规则匹配',
      nodeId: 'clash-rules',
      edgeFrom: 'clash-inbound',
      edgeTo: 'clash-rules',
      tone: 'proxy',
      packetLabel: '✅ 命中 MATCH → PROXY',
      title: '规则瀑布流命中兜底规则 MATCH,PROXY',
      explanation: 'github.com 命中兜底代理策略，准备经由加密隧道转发。',
      ruleStates: makeRuleStates(rules, ruleOverrides),
      fakeIpEntry: isFakeIp
        ? {
            fakeIp: '198.18.0.13',
            domain: 'github.com',
            mode: 'Fake-IP',
            upstreamStatus: '局域网代理携带域名，远程解析',
            ttl: '1s',
            updatedAt: ts,
          }
        : undefined,
    },
    {
      stepIndex: 4,
      phase: '5. 物理网卡防环路出站',
      nodeId: 'phys-nic',
      edgeFrom: 'clash-rules',
      edgeTo: 'phys-nic',
      isAntiLoopEdge: true,
      tone: 'proxy',
      packetLabel: 'Socket 绑定物理网卡 · 跳过 TUN',
      title: '经物理网卡加密转发至海外节点',
      explanation: '笔记本此时同时扮演着局域网代理网关的角色。请注意在公共 Wi-Fi 环境下关闭 Allow LAN 以防被他人蹭网！',
      showAntiLoopCallout: true,
      matchedRouteId: 'phys-default',
    },
    {
      stepIndex: 5,
      phase: '6. 代理访问成功',
      nodeId: 'proxy-server',
      edgeFrom: 'phys-nic',
      edgeTo: 'proxy-server',
      tone: 'proxy',
      packetLabel: '加密隧道 → 海外节点 → github.com',
      title: '内网设备成功借道笔记本 Clash 访问外网',
      explanation: '全链路畅通，局域网设备无需安装客户端即可享受分流代理。',
      showAntiLoopCallout: true,
    },
  ];

  const conn: ClashConnectionRecord = {
    id: connId,
    timestamp: ts,
    process: 'LAN 192.168.50.25',
    host: 'github.com:443',
    inbound: '0.0.0.0:7890 (LAN)',
    rule: 'MATCH',
    chain: 'PROXY → 海外节点',
    tone: 'proxy',
    status: '已建立',
  };

  return {
    scenarioId,
    scenarioName: '内网其他设备通过笔记本端口访问外网',
    targetDisplay: '192.168.50.25 → :7890 → github.com',
    overallTone: 'proxy',
    hops,
    rules,
    matchedRouteId: 'phys-default',
    lpmExplanation: lpm,
    alert: {
      severity: 'success',
      title: 'Allow LAN 已放行：笔记本作为局域网代理网关工作',
      message: 'Clash 已监听 0.0.0.0:7890，成功为内网设备 192.168.50.25 代理访问 github.com。',
    },
    connectionRecord: conn,
    outcomeSummary: 'Allow LAN 放行，经代理隧道访问外网',
  };
}
