import type { KernelCrossingOptions, KernelCrossingPlan } from './types';
import { createTrace } from './trace';
import { buildTunPlan } from './tun';

export function buildOverlayPlan(options: KernelCrossingOptions): KernelCrossingPlan {
  const { plan, pushStep, finish } = createTrace(options.mode);
  // all_on_conflict: Dual NIC + Clash TUN + Tailscale + ngrok simultaneously
  const target = options.overlayTarget;
  if (target === 'lan-nas') {
    plan.modeTitle = '全开叠加（双网卡 + Clash + Tailscale + ngrok · 访问内网 NAS）';
    plan.trajectoryShapeLabel = '单次下穿（/24 掩码完胜所有虚拟网卡）';
    plan.summary =
      '即便同时开了 Clash TUN (/1) 和 Tailscale (/10)，访问 192.168.50.10 时，有线网卡的 /24 路由掩码最长，内核直接放行走 eth0！';
    plan.verdictTone = 'emerald';
    plan.verdictTitle = 'LPM 铁律胜出：/24 > /10 > /1 > /0';
    plan.verdictDetail =
      '内网 NAS 流量完全不会误入 utun99 或 tailscale0，仅穿越内核边界 1 次即经千兆有线网卡直达 NAS。';

    plan.routeTable = [
      {
        prefix: '192.168.50.0/24',
        maskBits: 24,
        outIf: 'eth0',
        owner: '有线纯净内网（胜出）',
        status: 'matched',
      },
      {
        prefix: '100.64.0.0/10',
        maskBits: 10,
        outIf: 'tailscale0',
        owner: 'Tailscale 组网',
        status: 'idle',
      },
      {
        prefix: '0.0.0.0/1 + 128/1',
        maskBits: 1,
        outIf: 'utun99',
        owner: 'Clash TUN',
        status: 'idle',
      },
      {
        prefix: '0.0.0.0/0',
        maskBits: 0,
        outIf: 'wlan0',
        owner: 'Wi-Fi 默认路由',
        status: 'idle',
      },
    ];

    pushStep({
      id: 'ao-lan-1',
      plane: 'data',
      from: 'app',
      to: 'k_socket',
      crossesBoundary: true,
      direction: 'down',
      gateLabel: 'send(192.168.50.10:445)',
      title: '应用访问家庭 NAS 192.168.50.10',
      detail: '下穿进入内核协议栈，准备接受四张网卡的路由表仲裁。',
      tone: 'sky',
      skBuff: {
        inIf: 'app-fd',
        outIf: 'pending',
        markLabel: '无标记',
        markSafe: true,
        payloadState: 'SMB 文件传输载荷',
        packetBytes: 1420,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ao-lan-2',
      plane: 'data',
      from: 'k_socket',
      to: 'k_route',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: 'LPM: /24 最长前缀胜出',
      title: '192.168.50.0/24 压倒 /10、/1、/0，直接绕开所有代理！',
      detail: '24 位前缀远长于 Tailscale 的 10 位和 Clash TUN 的 1 位，内核毫不犹豫选定 eth0。',
      tone: 'emerald',
      matchedRouteRule: '192.168.50.0/24',
      skBuff: {
        inIf: 'local',
        outIf: 'eth0',
        markLabel: 'LPM /24 绝对胜出',
        markSafe: true,
        payloadState: '内网直连 IPv4 + SMB',
        packetBytes: 1440,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ao-lan-3',
      plane: 'data',
      from: 'k_route',
      to: 'k_arp',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: 'ARP 查 NAS MAC',
      title: '封装 14B 以太网帧送往有线网卡',
      detail: '零虚拟网卡拷贝、零加密损耗，满速跑千兆局域网。',
      tone: 'teal',
      skBuff: {
        inIf: 'local',
        outIf: 'eth0',
        markLabel: 'LPM /24 直连',
        markSafe: true,
        payloadState: '14B Eth + IPv4 + SMB',
        packetBytes: 1454,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ao-lan-4',
      plane: 'data',
      from: 'k_arp',
      to: 'nic_eth',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: '千兆有线直出',
      title: '从千兆有线网卡 eth0 高速直达家庭 NAS',
      detail: '共仅穿越用户态↔内核态 1 次，全开其他代理软件毫无干扰。',
      tone: 'emerald',
      skBuff: {
        inIf: 'local',
        outIf: 'eth0',
        markLabel: '纯净内网直出',
        markSafe: true,
        payloadState: '14B Eth + IPv4 + SMB',
        packetBytes: 1454,
        mtuLimit: 1500,
      },
    });
  } else if (target === 'public-gemini') {
    // Delegate to clash_tun logic but keep all-on route table context visible
    const tunPlan = buildTunPlan({
      ...options,
      mode: 'clash_tun',
    });
    return {
      ...tunPlan,
      mode: 'all_on_conflict',
      modeTitle: options.antiLoopEnabled
        ? '全开叠加（访问公网 Gemini · /1 胜过 /0 走 Clash TUN）'
        : '全开叠加（已拔掉防环路开关 · TUN 死循环！）',
      routeTable: [
        {
          prefix: '192.168.50.0/24',
          maskBits: 24,
          outIf: 'eth0',
          owner: '有线内网（不匹配）',
          status: 'idle',
        },
        {
          prefix: '100.64.0.0/10',
          maskBits: 10,
          outIf: 'tailscale0',
          owner: 'Tailscale（不匹配）',
          status: 'idle',
        },
        ...tunPlan.routeTable,
      ],
    };
  } else {
    // tailscale_peer OR ngrok_inbound -> demonstrate Tailscale /10 vs Clash TUN /1 conflict!
    const bypassOk = options.clashBypassOverlays;
    const safeLoop = options.antiLoopEnabled;
    plan.hasRoutingLoop = !bypassOk && !safeLoop;
    plan.mtuWarning = !bypassOk;

    plan.modeTitle = bypassOk
      ? '全开叠加（访问 Tailscale 100.64.88.20 · Clash 放行叠加层）'
      : safeLoop
        ? '全开叠加（冲突警告：Clash 误劫持 Tailscale 外层 UDP，五次跨态三进宫！）'
        : '全开叠加（双重灾难：Clash 误劫持 + 拔掉防环路 → 死循环崩溃！）';
    plan.trajectoryShapeLabel = bypassOk
      ? '干净 U 型（/10 胜过 /1，3 次跨态）'
      : safeLoop
        ? '连环套娃“三进宫”（5 次跨态 + MTU 膨胀黑洞）'
        : '叠加死循环漩涡（MTU 溢出丢弃）';
    plan.summary = bypassOk
      ? '访问 100.64.88.20 命中 /10 进 tailscale0；Tailscale 加密成 WireGuard UDP 后因 Clash 已放行叠加层，直接从物理网卡出站。'
      : '虽然第一跳 /10 进了 tailscale0，但 Tailscale 发出的外层 UDP 41641 未被 Clash 放行，又被 0.0.0.0/1 吸进 utun99 二次加密套壳，导致 MTU 爆表与延迟翻倍！';
    plan.verdictTone = bypassOk ? 'emerald' : safeLoop ? 'amber' : 'rose';
    plan.verdictTitle = bypassOk
      ? '叠加层和谐共存 · /10 与 /1 互不打架'
      : safeLoop
        ? '典型避坑场景：WireGuard 被 Clash 二次套娃！'
        : '叠加冲突 + 缺失防环路 · 触发无限死循环';
    plan.verdictDetail = bypassOk
      ? '关键配置：Clash 的 tun.route-exclude-address 放行 100.64.0.0/10 且规则放行 tailscaled 进程，让 WireGuard UDP 直走物理网卡打洞。'
      : 'WireGuard 原本已经把包封装到 1440B，再被 Clash TUN 劫持套一层 AEAD 膨胀至 1528B (>1500B MTU)，极易引发大包黑洞与 P2P 打洞退化！';

    plan.routeTable = [
      {
        prefix: '192.168.50.0/24',
        maskBits: 24,
        outIf: 'eth0',
        owner: '有线内网（不匹配）',
        status: 'idle',
      },
      {
        prefix: '100.64.0.0/10',
        maskBits: 10,
        outIf: 'tailscale0',
        owner: 'Tailscale 组网（/10 胜过 /1）',
        status: 'matched',
      },
      {
        prefix: '0.0.0.0/1 + 128/1',
        maskBits: 1,
        outIf: 'utun99',
        owner: bypassOk ? 'Clash TUN（已放行 Tailscale）' : 'Clash TUN（误吞 WireGuard 外层包！）',
        status: bypassOk ? 'bypassed' : 'loop_trap',
      },
      {
        prefix: '0.0.0.0/0',
        maskBits: 0,
        outIf: 'wlan0',
        owner: 'Wi-Fi 默认路由',
        status: safeLoop ? 'matched' : 'idle',
      },
    ];

    pushStep({
      id: 'ao-ts-1',
      plane: 'data',
      from: 'app',
      to: 'k_socket',
      crossesBoundary: true,
      direction: 'down',
      gateLabel: '第 1 次下穿 send(100.64.88.20)',
      title: '应用访问 Tailscale 内网节点 100.64.88.20',
      detail: '通过 MagicDNS 解析出 100.64.88.20，下穿进入内核路由表仲裁。',
      tone: 'sky',
      skBuff: {
        inIf: 'app-fd',
        outIf: 'pending',
        markLabel: '无标记',
        markSafe: true,
        payloadState: 'SSH / HTTPS 业务载荷',
        packetBytes: 1360,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ao-ts-2',
      plane: 'data',
      from: 'k_socket',
      to: 'k_route',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: 'LPM: /10 胜过 /1',
      title: '内核命中 100.64.0.0/10，指向虚拟网卡 tailscale0',
      detail: '10 位前缀比 Clash TUN 的 1 位前缀更精确，内层原包进入 tailscale0。',
      tone: 'teal',
      matchedRouteRule: '100.64.0.0/10',
      skBuff: {
        inIf: 'local',
        outIf: 'tailscale0',
        markLabel: 'LPM /10 胜出',
        markSafe: true,
        payloadState: '纯 L3 裸包 → tailscale0',
        packetBytes: 1380,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ao-ts-3',
      plane: 'data',
      from: 'k_route',
      to: 'k_tailscale0',
      crossesBoundary: false,
      direction: 'internal',
      gateLabel: '入队 tailscale0',
      title: '数据包进入 tailscale0 虚拟网卡队列',
      detail: '等待用户态 tailscaled 读取并进行 WireGuard 加密封装。',
      tone: 'teal',
      skBuff: {
        inIf: 'local',
        outIf: 'tailscale0',
        markLabel: 'LPM /10',
        markSafe: true,
        payloadState: '纯 L3 裸 IPv4 包',
        packetBytes: 1380,
        mtuLimit: 1500,
      },
    });
    pushStep({
      id: 'ao-ts-4',
      plane: 'data',
      from: 'k_tailscale0',
      to: 'tailscale',
      crossesBoundary: true,
      direction: 'up',
      gateLabel: '第 2 次跨态 read(tailscale0)',
      title: '上穿给 Tailscale：封装 WireGuard UDP:41641 加密包',
      detail: '将内层 100.64.88.20 加密装进外层 UDP:41641，准备打洞直连对端公网 IP。',
      tone: 'teal',
      skBuff: {
        inIf: 'tailscale0',
        outIf: 'tailscaled',
        markLabel: bypassOk ? '已配置 Clash 放行' : '未配置 Clash 放行！',
        markSafe: bypassOk,
        payloadState: 'WireGuard UDP:41641 (1440B)',
        packetBytes: 1440,
        mtuLimit: 1500,
      },
    });

    if (bypassOk) {
      pushStep({
        id: 'ao-ts-5',
        plane: 'data',
        from: 'tailscale',
        to: 'k_route',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: '第 3 次跨态 (放行跳过 utun99)',
        title: 'WireGuard 外层包携带放行策略跳过 utun99！',
        detail: '因为 Clash 放行了 tailscaled 进程/UDP:41641，内核直接把它交给 Wi-Fi 物理网卡打洞。',
        tone: 'emerald',
        matchedRouteRule: '0.0.0.0/0',
        skBuff: {
          inIf: 'tailscaled-fd',
          outIf: 'wlan0',
          markLabel: 'BYPASS_CLASH_TUN',
          markSafe: true,
          payloadState: '外层 UDP:41641 WireGuard',
          packetBytes: 1440,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-ts-6',
        plane: 'data',
        from: 'k_route',
        to: 'k_arp',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '封装以太网帧',
        title: '封装 14B 以太网帧，包长 1454B 安全过境',
        detail: '不经二次封装，稳定在 1500B MTU 以内，P2P STUN 直连零退化。',
        tone: 'teal',
        skBuff: {
          inIf: 'local',
          outIf: 'wlan0',
          markLabel: 'BYPASS_CLASH_TUN',
          markSafe: true,
          payloadState: '14B Eth + WireGuard UDP',
          packetBytes: 1454,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-ts-7',
        plane: 'data',
        from: 'k_arp',
        to: 'nic_wifi',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: 'P2P 直连出站',
        title: 'Wi-Fi 6E 直发 WireGuard UDP，叠加层和谐共存',
        detail: '全程仅 3 次跨态穿越，无二次加密开销。',
        tone: 'emerald',
        skBuff: {
          inIf: 'local',
          outIf: 'wlan0',
          markLabel: '安全出站',
          markSafe: true,
          payloadState: '14B Eth + WireGuard UDP',
          packetBytes: 1454,
          mtuLimit: 1500,
        },
      });
    } else {
      // Clash hijacks Tailscale outer UDP -> 5 crossings + MTU bloat!
      pushStep({
        id: 'ao-conf-5',
        plane: 'data',
        from: 'tailscale',
        to: 'k_route',
        crossesBoundary: true,
        direction: 'down',
        gateLabel: '第 3 次跨态 (被 Clash 误拦!)',
        title: '冲突触发！WireGuard 外层包落入 0.0.0.0/1 → utun99',
        detail: '因为没配排除规则，Tailscale 发往对端公网 IP 的 UDP 包被 Clash TUN 半路截胡！',
        tone: 'amber',
        matchedRouteRule: '0.0.0.0/1 + 128/1',
        skBuff: {
          inIf: 'tailscaled-fd',
          outIf: 'utun99 (被劫持!)',
          markLabel: '未放行 → 掉入 utun99',
          markSafe: false,
          payloadState: 'WireGuard 1440B 被回吸',
          packetBytes: 1440,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-conf-6',
        plane: 'data',
        from: 'k_route',
        to: 'k_utun',
        crossesBoundary: false,
        direction: 'internal',
        gateLabel: '误入 utun99',
        title: 'WireGuard 加密包再次进入第二张虚拟网卡 utun99',
        detail: '同一份数据已经穿过了 tailscale0，现在又要穿一次 utun99。',
        tone: 'amber',
        skBuff: {
          inIf: 'local',
          outIf: 'utun99',
          markLabel: '双重虚拟网卡冲突',
          markSafe: false,
          payloadState: 'WireGuard 裸包进 utun99',
          packetBytes: 1440,
          mtuLimit: 1500,
        },
      });
      pushStep({
        id: 'ao-conf-7',
        plane: 'data',
        from: 'k_utun',
        to: 'clash',
        crossesBoundary: true,
        direction: 'up',
        gateLabel: '第 4 次跨态 (二次套壳!)',
        title: '再次上穿给 Clash：AEAD 把 WireGuard 再包一层 → 1528B！',
        detail: '数据包被重复加密（WireGuard 外再套 Clash AEAD），字节膨胀到 1528B 超过 1500B MTU！',
        tone: 'rose',
        skBuff: {
          inIf: 'utun99',
          outIf: 'clash-user',
          markLabel: 'MTU 超限警告 (1528B)',
          markSafe: false,
          payloadState: 'AEAD( WireGuard( 原包 ) )',
          packetBytes: 1528,
          mtuLimit: 1500,
        },
      });

      if (safeLoop) {
        pushStep({
          id: 'ao-conf-8',
          plane: 'data',
          from: 'clash',
          to: 'k_route',
          crossesBoundary: true,
          direction: 'down',
          gateLabel: '第 5 次跨态 (三进宫出站)',
          title: 'Clash 带免检标记第三次下穿内核，被迫走代理绕远',
          detail: '一共穿越内核↔用户态 5 次！不仅 STUN 打洞失效、绕路代理节点，大包还会因超 MTU 分片/黑洞丢包。',
          tone: 'amber',
          matchedRouteRule: '0.0.0.0/0',
          skBuff: {
            inIf: 'clash-fd',
            outIf: 'wlan0',
            markLabel: 'BYPASS_TUN · 但已二次套娃',
            markSafe: false,
            payloadState: '超限分片风险 (1528B > 1500B)',
            packetBytes: 1528,
            mtuLimit: 1500,
          },
        });
        pushStep({
          id: 'ao-conf-9',
          plane: 'data',
          from: 'k_route',
          to: 'nic_wifi',
          crossesBoundary: false,
          direction: 'internal',
          gateLabel: '绕远出站 (高延迟)',
          title: '从 Wi-Fi 发出双层套娃包（打开“Clash 放行叠加层”即可修复）',
          detail: '对比发现：配置放行后跨态次数从 5 次降回 3 次，且包长回归 1454B 安全值。',
          tone: 'amber',
          skBuff: {
            inIf: 'local',
            outIf: 'wlan0',
            markLabel: '需开启放行规则修复',
            markSafe: false,
            payloadState: '双层套娃包 (1528B)',
            packetBytes: 1528,
            mtuLimit: 1500,
          },
        });
      } else {
        pushStep({
          id: 'ao-conf-loop',
          plane: 'data',
          from: 'clash',
          to: 'k_utun',
          crossesBoundary: true,
          direction: 'down',
          gateLabel: '第 5+ 次跨态 · 死循环丢弃',
          title: '双重灾难：既劫持 WireGuard 又无免检标记，彻底死循环！',
          detail: '外层包再次掉回 utun99 形成无限套娃漩涡，立即超过 1500B MTU 被内核丢弃。',
          tone: 'rose',
          isLoopHop: true,
          skBuff: {
            inIf: 'clash-fd',
            outIf: 'DROP (死循环)',
            markLabel: 'LOOP_DETECTED · 致命错误',
            markSafe: false,
            payloadState: '无限套壳 (1612B > 1500B)',
            packetBytes: 1612,
            mtuLimit: 1500,
          },
        });
      }
    }
  }

  return finish();
}
