import { encodePacketFrame, type EncodedPacketFrame } from '../../packetEngine';
import { findWiredDevicePath, type CustomTopologyState } from '../../networkSandbox';
import type { Device3DSpec } from '../types';
import type { FlowContext } from '../flowContext';

export function hasDirectCable(cables: CustomTopologyState['cables'], a: string, b: string): boolean {
  return cables.some((c) => (c.from === a && c.to === b) || (c.from === b && c.to === a));
}

export function resolveWiredRoute(
  cables: CustomTopologyState['cables'],
  startId: string,
  targetId: string,
  allDevices: Record<string, Device3DSpec>,
  excludeIds: Set<string>,
  preferWifiAp: boolean
): string[] | null {
  if (
    preferWifiAp &&
    startId === 'pc-host' &&
    !excludeIds.has('wifi-ap') &&
    hasDirectCable(cables, 'pc-host', 'wifi-ap')
  ) {
    const subExcl = new Set(excludeIds);
    subExcl.add('pc-host');
    const fromAp = findWiredDevicePath(cables, 'wifi-ap', targetId, allDevices, subExcl);
    if (fromAp) return ['pc-host', ...fromAp];
  }
  return findWiredDevicePath(cables, startId, targetId, allDevices, excludeIds);
}

export function createWiredTraversal(ctx: FlowContext) {
  const {
    topology,
    allDevices,
    sourceDeviceId,
    sourceLabel,
    pushStage,
  } = ctx;

  // --- HELPER: WALK EVERY INTERMEDIATE WIRED HOP (L2 SWITCH/AP/ONT OR L3 ROUTER/ISP/IXP/CUSTOM) ---
  const traverseWiredHops = (
    hopIds: string[],
    input: EncodedPacketFrame,
    route: { goingToUsProxy: boolean; finalTargetLabel: string }
  ): { ok: boolean; lastFrame: EncodedPacketFrame } => {
    // Transparent hops forward the incoming bytes, including the previous router's MACs.
    let lastFrame = input;
    const state = { ...input.draft };

    for (let i = 0; i < hopIds.length; i++) {
      const hopId = hopIds[i];
      const dev = allDevices[hopId];
      if (!dev) continue;
      const nextHopId = hopIds[i + 1];
      const nextDevName = nextHopId ? (allDevices[nextHopId]?.shortLabel ?? nextHopId) : route.finalTargetLabel;
      const devCfg = topology.deviceConfigs[hopId];

      if (dev.maxLayer === 'L2') {
        // Pure L2 bridge / switch / ONT: TTL NEVER decrements!
        const hopFrame = lastFrame;

        if (hopId === 'wifi-ap') {
          pushStage({
            id: `hop-${hopId}-${i}`,
            deviceId: hopId,
            activeLayer: 'L2',
            phaseLabel: '客厅 Wi-Fi 6 AP · 仅 L1~L2 无线转有线网桥',
            title: `Wi-Fi 6 AP 将 5GHz 无线帧桥接为有线以太网帧 · TTL 保持 ${state.ttl} 不变`,
            detail: `真实家庭组网第一跳：客厅吸顶 AP 仅工作在 L1~L2，把 802.11ax 无线帧透明转为 802.3 以太网帧送入弱电箱网线，不拆 IPv4、不扣减 TTL！`,
            whereNow: '客厅 Wi-Fi 6 无线 AP · L2 数据链路层 (仅支持 L1~L2)',
            operator: '802.11ax 无线芯片 + 二层透明网桥引擎',
            nextDestination: `经墙内 Cat6 超六类网线送往「${nextDevName}」`,
            encapsulationAction: `802.11ax ⇄ 802.3 桥接 · TTL 保持 ${state.ttl}`,
            shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
            frame: hopFrame,
            tone: 'teal',
          });
        } else if (hopId === 'fiber-ont') {
          pushStage({
            id: `hop-${hopId}-${i}`,
            deviceId: hopId,
            activeLayer: 'L2',
            phaseLabel: '东京 NTT 光猫 (GE-PON ONU) · 仅 L1~L2 光电透传',
            title: `NTT 光猫将网线电脉冲调制为 1310nm 激光入纤 · TTL 保持 ${state.ttl} 不变`,
            detail: `日本 NTT FLET'S 光纤真实入户光猫（桥接模式）仅支持 L1~L2：将以太网帧封装进 PON 光帧送入入户单模光纤，不拆 IPv4、不扣减 TTL！`,
            whereNow: '东京 NTT 光纤光猫 (ONU) · L2 光电桥接层 (仅支持 L1~L2)',
            operator: 'GE-PON 光模块 (1310nm 激光发射器)',
            nextDestination: `沿单模入户光纤上行直达「${nextDevName}」`,
            encapsulationAction: `光电转换入纤 · TTL 保持 ${state.ttl}`,
            shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
            frame: hopFrame,
            tone: 'teal',
          });
        } else if (hopId === 'olt-switch') {
          const vlanNote = devCfg?.vlanId ? `QinQ S-VLAN ${devCfg.vlanId} · ` : 'QinQ 汇聚 · ';
          pushStage({
            id: `hop-${hopId}-${i}`,
            deviceId: hopId,
            activeLayer: 'L2',
            phaseLabel: '小区 10G OLT 光汇聚交换机 · 仅 L1~L2 光纤汇聚',
            title: `小区光汇聚交换机 (${vlanNote}仅 L1~L2) 汇聚多户光路上联 · TTL 保持 ${state.ttl}`,
            detail: `运营商楼道机房内的 10G OLT 二层汇聚交换机：汇集整栋楼所有光猫单模光纤并打上小区 VLAN 隔离，绝不拆解 L3 IPv4，因此 TTL 维持 ${state.ttl} 不变！`,
            whereNow: '小区 10G OLT 光汇聚交换机 · L2 数据链路层 (仅支持 L1~L2)',
            operator: `10G OLT 光汇聚交换芯片 (${vlanNote}MAC/VLAN 转发)`,
            nextDestination: `经 40G 汇聚光纤上联至「${nextDevName}」`,
            encapsulationAction: `OLT 二层光汇聚 · TTL 保持 ${state.ttl}`,
            shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
            frame: hopFrame,
            tone: 'teal',
          });
        } else if (hopId === 'dc-tor-switch') {
          const vlanNote = devCfg?.vlanId ? `VLAN ${devCfg.vlanId} · ` : '';
          pushStage({
            id: `hop-${hopId}-${i}`,
            deviceId: hopId,
            activeLayer: 'L2',
            phaseLabel: '美西机房 100G 架顶交换机 (ToR) · 仅 L1~L2 线速交换',
            title: `100G 架顶 Leaf 交换机 (${vlanNote}仅 L1~L2) 直通分发至机柜服务器 · TTL 保持 ${state.ttl}`,
            detail: `数据中心机柜顶部的 100G QSFP28 架顶交换机仅工作在 L1~L2：查硬件 MAC 转发表纳秒级直通送往目标机柜宿主网卡，不扣减 TTL！`,
            whereNow: '美西机房 100G 架顶交换机 (ToR) · L2 数据链路层 (仅支持 L1~L2)',
            operator: `100G ToR Cut-Through ASIC (${vlanNote}MAC CAM 表)`,
            nextDestination: `经 25G 机柜光纤下行直连「${nextDevName}」`,
            encapsulationAction: `100G ToR 二层线速交换 · TTL=${state.ttl}`,
            shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
            frame: hopFrame,
            tone: 'teal',
          });
        } else {
          const vlanNote = devCfg?.vlanId ? `VLAN ${devCfg.vlanId} · ` : '';
          pushStage({
            id: `hop-${hopId}-${i}`,
            deviceId: hopId,
            activeLayer: 'L2',
            phaseLabel: `${dev.shortLabel} · 仅 L2 查 MAC 表转发`,
            title: `${dev.shortLabel}仅展开到 L2（${vlanNote}无 L3~L7）· TTL 保持 ${state.ttl} 不变！`,
            detail: `点击「${dev.shortLabel}」可见它只有 L1 和 L2 两层：只读目的 MAC 查 CAM 转发表做硬件线速交换，绝不拆 IPv4，因此 TTL 维持 ${state.ttl} 不减 1。`,
            whereNow: `${dev.shortLabel} · L2 数据链路层 (仅支持 L1~L2)`,
            operator: `${dev.shortLabel} ASIC 交换芯片 (${vlanNote}MAC CAM 表)`,
            nextDestination: `从匹配目标 MAC 的端口网线转发至「${nextDevName}」`,
            encapsulationAction: `仅查 L2 MAC · L3~L7 全密封 · TTL=${state.ttl}`,
            shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
            frame: hopFrame,
            tone: 'teal',
          });
        }
        continue;
      }

      if (dev.category === 'firewall') {
        // Transparent Inline Stateful Firewall (L1~L4): inspects L3 IP + L4 Ports/Flags without decrementing TTL or decrypting L7!
        const hopFrame = lastFrame;

        const fwDenied = devCfg?.firewallAction === 'DENY';
        const isCloudFw = hopId === 'cloud-firewall';
        const protoPort = `${hopFrame.draft.protocol} :${hopFrame.draft.srcPort} → :${hopFrame.draft.dstPort}`;

        if (fwDenied) {
          pushStage({
            id: `hop-${hopId}-fw-drop-${i}`,
            deviceId: hopId,
            activeLayer: 'L4',
            phaseLabel: `${dev.shortLabel} · L4 防火墙策略拦截 [ FIREWALL DROP ]`,
            title: `${dev.shortLabel}在 L4 阻断连接 (${state.srcIp} → ${state.dstIp} · ${protoPort}) [ DROP ]`,
            detail: `安全策略生效！点击「${dev.shortLabel}」可见其展开至 L1~L4：硬件状态引擎核验五元组后命中「拦截 (DENY)」规则，当场静默丢弃数据包（可在「接线 → 设备参数配置」切回 ALLOW 放行）！`,
            whereNow: `${dev.shortLabel} · L4 状态检测与 ACL 规则层 (支持 L1~L4)`,
            operator: isCloudFw
              ? '云园区 NGFW 安全策略引擎 (ACL DENY · 丢包拦截)'
              : '硬件 SPI 防火墙状态检测引擎 (ACL DENY · 阻断)',
            nextDestination: `已拦截丢弃 [ FIREWALL DROP ] — 数据包无法继续前往「${nextDevName}」`,
            encapsulationAction: `L4 防火墙拦截 [ ACL DENY · DROP ]`,
            shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
            frame: hopFrame,
            tone: 'rose',
            dropped: true,
            dropReason: `${dev.shortLabel} 安全策略设为 DENY，已在 L4 拦截并丢弃该连接。`,
          });
          return { ok: false, lastFrame };
        }

        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L4',
          phaseLabel: isCloudFw
            ? '硅谷云园区防火墙 · L1~L4 DDoS 清洗与状态检测 (ALLOW)'
            : `${dev.shortLabel} · L1~L4 五元组状态检测放行 (ALLOW)`,
          title: isCloudFw
            ? `云园区防火墙校验美西流量 (${protoPort}) 通过 DDoS 清洗 → 放行 (TTL=${state.ttl})`
            : `${dev.shortLabel}展开至 L4 核验五元组 (${protoPort}) · 登记状态表放行 (TTL=${state.ttl})`,
          detail: isCloudFw
            ? `硅谷云园区边界 NGFW 展开至 L1~L4：在流量进入 CDN 前完成 IP 信誉检查、SYN Flood 清洗与 TCP/443 白名单校验，命中 ALLOW 放行且绝不解密终端 L7 TLS 密文，TTL 保持 ${state.ttl} 不变！`
            : `硬件状态防火墙串接在链路中（展开为 L1~L4 四层）：深度核验 L3 IP 与 L4 端口/SYN 状态并在 Conntrack 登记合法会话后放行；透明网桥模式不扣减 TTL (${state.ttl})，也绝不拆封 L7 密文！`,
          whereNow: `${dev.shortLabel} · L4 状态检测层 (支持 L1~L4 · 不拆 L7)`,
          operator: isCloudFw
            ? 'Enterprise NGFW 硬件清洗引擎 (L4 SPI · ALLOW)'
            : 'OPNsense / SPI 五元组状态防火墙引擎 (ALLOW)',
          nextDestination: `核验通过！原样透传至「${nextDevName}」`,
          encapsulationAction: `L4 状态检测放行 [ ALLOW ] · TTL 保持 ${state.ttl}`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'amber',
        });
        continue;
      }

      // L3 Routing Hop (home-router, isp-gateway, jp-ixp, us-ixp, or custom-router-*)
      const prevTtl = state.ttl;
      const nextTtl = Math.max(0, prevTtl - 1);
      state.ttl = nextTtl;

      let snatApplied = false;
      const prevSrcIp = state.srcIp;
      if (hopId === 'home-router' && devCfg?.snatEnabled !== false) {
        state.srcIp = devCfg?.wanIp || '126.158.42.19';
        snatApplied = true;
        state.srcMac = 'c0:56:27:aa:bb:01';
      } else if (hopId.startsWith('custom-router') && devCfg?.snatEnabled) {
        state.srcIp = devCfg.wanIp || '192.168.1.201';
        snatApplied = true;
        state.srcMac = '02:cc:00:00:01:01';
      } else if (hopId === 'isp-gateway') {
        state.srcMac = '00:90:fb:cc:dd:ee';
      } else if (hopId === 'jp-ixp') {
        state.srcMac = '00:1b:21:fa:57:01';
      } else if (hopId === 'us-ixp') {
        state.srcMac = '00:25:90:1a:e1:01';
      }

      const nextMac =
        hopId === 'home-router'
          ? '00:90:fb:cc:dd:ee'
          : hopId === 'isp-gateway'
            ? '00:1b:21:fa:57:01'
            : hopId === 'jp-ixp'
              ? '00:25:90:1a:e1:01'
              : '00:50:56:aa:45:77';

      const hopFrame = encodePacketFrame({ ...state, dstMac: nextMac });
      lastFrame = hopFrame;

      if (nextTtl === 0) {
        pushStage({
          id: `hop-${hopId}-drop`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: `${dev.shortLabel} · L3 TTL 归零丢包`,
          title: `TTL 在「${dev.shortLabel}」扣减为 0 · 丢包并回发 ICMP Time Exceeded`,
          detail: `数据包撑到了「${dev.shortLabel}」，但 L3 路由芯片把 TTL 从 1 扣减到 0 触发超时丢包（这正是真实 traceroute 逐跳探测原理）。`,
          whereNow: `${dev.shortLabel} · L3 网络层 (仅支持 L1~L3)`,
          operator: `${dev.shortLabel} L3 路由转发芯片`,
          nextDestination: `已丢弃 [ DROP ] — 回发 ICMP Type 11 超时报文给「${sourceLabel}」`,
          encapsulationAction: 'TTL 1 → 0 · 路由丢包 [ ICMP Type 11 ]',
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'rose',
          dropped: true,
          dropReason: `${dev.shortLabel} 将 TTL 扣减至 0，回发 ICMP Time Exceeded。`,
        });
        return { ok: false, lastFrame };
      }

      if (hopId === 'home-router') {
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: '东京家庭主路由 · 仅展开至 L3 (SNAT + TTL-1)',
          title: snatApplied
            ? `OpenWrt 主路由 SNAT (${prevSrcIp} → 东京公网 ${state.srcIp}) · TTL ${prevTtl}→${nextTtl}`
            : `OpenWrt 主路由纯三层转发（已关闭 SNAT）· TTL ${prevTtl}→${nextTtl}`,
          detail: `家庭出口第一台三层路由器（仅 L1~L3）：剥离旧 LAN MAC，执行 ${snatApplied ? 'SNAT 地址转换、' : ''}TTL 减 1 与 RFC 1071 校验和重算 (${hopFrame.ipv4ChecksumHex})，绝不拆封 L4/L7！`,
          whereNow: '东京家庭主路由器 (OpenWrt) · L3 网络层 (仅支持 L1~L3)',
          operator: snatApplied ? 'OpenWrt L3 路由芯片 + SNAT 地址转换模块' : 'OpenWrt L3 纯路由转发引擎',
          nextDestination: `重封 WAN MAC 后经千兆网线送往「${nextDevName}」`,
          encapsulationAction: `${snatApplied ? `SNAT→${state.srcIp} · ` : ''}TTL ${prevTtl}→${nextTtl} · 重算校验`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'amber',
        });
      } else if (hopId === 'isp-gateway') {
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: '东京 NTT 汇聚网关 (AS4713) · 仅展开至 L3',
          title: route.goingToUsProxy
            ? `NTT East BNG 仅见发往美国 IP ${state.dstIp} 的加密包 · TTL ${prevTtl}→${nextTtl}`
            : `NTT East BNG 城域 BGP 转发至 ${state.dstIp} · TTL ${prevTtl}→${nextTtl}`,
          detail: `日本运营商第一台三层核心路由器 (AS4713)：终结家庭宽带接入后按城域 BGP 选路，执行 TTL-1 (${prevTtl}→${nextTtl}) 与校验和重算，看不到加密隧道内容。`,
          whereNow: '东京 NTT 宽带汇聚网关 (AS4713) · L3 网络层',
          operator: 'NTT East BNG 城域汇聚 BGP 路由器',
          nextDestination: `经东京 100G 城域光纤送往「${nextDevName}」`,
          encapsulationAction: `AS4713 城域路由 · TTL ${prevTtl}→${nextTtl}`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'sky',
        });
      } else if (hopId === 'jp-ixp') {
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: '千叶国际海缆出口 (AS2914) · 仅展开至 L3',
          title: `NTT Tier-1 千叶登陆站注入 FASTER 跨太平洋海缆 · TTL ${prevTtl}→${nextTtl}`,
          detail: `真实国际出境跳点！数据包从千叶登陆站驶入 9,000km FASTER 跨太平洋海底光缆（光速跨洋约 95ms），执行 Tier-1 BGP 转发与 TTL ${prevTtl}→${nextTtl}。`,
          whereNow: '日本千叶海缆出口 (NTT Tier-1 AS2914) · L3 网络层',
          operator: 'NTT Global Tier-1 国际海缆骨干路由引擎',
          nextDestination:
            nextHopId === 'us-ixp'
              ? '沿 9,000km 跨太平洋海底光缆直奔「洛杉矶核心交换中心 (Equinix LA1)」'
              : `经国际高速光纤直发「${nextDevName}」`,
          encapsulationAction: `跨太平洋海缆注入 · TTL ${prevTtl}→${nextTtl}`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'sky',
        });
      } else if (hopId === 'us-ixp') {
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: '洛杉矶 Equinix LA1 交换中心 · 仅展开至 L3',
          title: `海缆落地美国洛杉矶 · BGP 对等互联交接 AS2914→AS20473 · TTL ${prevTtl}→${nextTtl}`,
          detail: `跨洋抵达美国西岸的真实第一跳 (One Wilshire / Equinix LA1)！完成跨运营商 BGP 互联交接并扣减 TTL ${prevTtl}→${nextTtl}，随后送入美国 VPS 机房。`,
          whereNow: '洛杉矶核心交换中心 (Equinix LA1) · L3 网络层',
          operator: '美西 IXP 骨干路由器 (AS2914 ⇄ AS20473)',
          nextDestination: `经洛杉矶数据中心光纤送入「${nextDevName}」`,
          encapsulationAction: `美西 BGP 交接 · TTL ${prevTtl}→${nextTtl}`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'violet',
        });
      } else {
        // Custom user-added L3 Router!
        pushStage({
          id: `hop-${hopId}-${i}`,
          deviceId: hopId,
          activeLayer: 'L3',
          phaseLabel: `${dev.shortLabel} (自定义 L3) · TTL-1`,
          title: `${dev.shortLabel}执行三层转发${snatApplied ? ` + 二级 SNAT (${state.srcIp})` : ''} · TTL ${prevTtl}→${nextTtl}`,
          detail: `你自定义新增的三层路由器生效！数据包经过它时重写了 L2 MAC、将 TTL 从 ${prevTtl} 减至 ${nextTtl} 并重算 RFC 1071 校验和 (${hopFrame.ipv4ChecksumHex})。`,
          whereNow: `${dev.shortLabel} · L3 网络层 (自定义三层路由器)`,
          operator: `${dev.shortLabel} L3 路由表${snatApplied ? ' + 二级 SNAT' : ''}`,
          nextDestination: `重封 L2 帧头转发至「${nextDevName}」`,
          encapsulationAction: `自定义路由 TTL ${prevTtl}→${nextTtl}${snatApplied ? ' + SNAT' : ''}`,
          shells: { l7: true, l4: true, l3: true, l2: hopFrame.draft.hasEthernet },
          frame: hopFrame,
          tone: 'amber',
        });
      }
    }

    return { ok: true, lastFrame };
  };

  // --- HELPER: PHYSICAL CABLE DISCONNECT DROP ---
  const emitLinkCutDrop = (targetDesc: string, frame: EncodedPacketFrame) => {
    const dropReason = `物理链路已断开！在当前 3D 接线拓扑中，「${sourceLabel}」无法通过网线/光纤连通到「${targetDesc}」，请在「自定义组网」重新接线。`;
    pushStage({
      id: 'physical-link-drop',
      deviceId: sourceDeviceId,
      activeLayer: 'L1',
      phaseLabel: `${sourceLabel} · L1 物理链路已断开`,
      title: `网线 / 光纤断开 · 无法送达「${targetDesc}」[ DROP ]`,
      detail: dropReason,
      whereNow: `${sourceLabel} · L1 物理网卡接口 (NO CARRIER)`,
      operator: '物理网卡链路检测芯片 (Link Down)',
      nextDestination: '物理链路中断 [ DROP ] — 请在「自定义组网与配置」补接对应线缆',
      encapsulationAction: '物理链路已断开 [ NO CARRIER · DROP ]',
      shells: { l7: true, l4: true, l3: true, l2: true },
      frame,
      tone: 'rose',
      dropped: true,
      dropReason,
    });
  };

  return { traverseWiredHops, emitLinkCutDrop };
}

export type WiredTraversal = ReturnType<typeof createWiredTraversal>;
