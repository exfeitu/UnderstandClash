import { encodePacketFrame } from '../../packetEngine';
import type { Lifecycle3DPlan } from '../types';
import { makeDraft, type FlowContext } from '../flowContext';

export function runOverlayLan(ctx: FlowContext): Lifecycle3DPlan {
  const { intervention, sourceDeviceId, sourceLabel, pushStage, finish } = ctx;

  const lanFrame = encodePacketFrame(
    makeDraft(intervention, {
      hasEthernet: true,
      srcMac: '00:e0:4c:50:10:00',
      dstMac: '52:54:00:50:00:10',
      srcIp: '192.168.50.100',
      dstIp: '192.168.50.10',
      protocol: 'TCP',
      srcPort: 54102,
      dstPort: 445,
      domain: 'nas.home.lan',
      l7Type: 'TLS_CLIENT_HELLO',
    })
  );
  pushStage({
    id: 'multi-lan-l3-lpm',
    deviceId: sourceDeviceId,
    activeLayer: 'L3',
    activeSoftware: 'os-kernel',
    phaseLabel: '全开叠加栈 · OS 路由表四路 LPM 仲裁 (/24 绝对胜出!)',
    title: `同时开着双网卡 + Clash(/1) + Tailscale(/10) + ngrok：访问 NAS 命中 192.168.50.0/24！`,
    detail: `核心法则（最长前缀匹配 LPM）：系统路由表同时存在 en1(192.168.50.0/24)、tailscale0(100.64.0.0/10)、utun99 Clash(0.0.0.0/1 + 128.0.0.0/1) 和 en0 默认网关(0.0.0.0/0)。访问 192.168.50.10 时 /24 最精确，直接走有线网卡 en1，彻底绕开 Clash、Tailscale 与 ngrok！`,
    whereNow: `${sourceLabel} · L3 OS 路由表 (/24 > /10 > /1 > /0)`,
    operator: 'OS 内核 LPM 仲裁引擎 (命中 en1 /24)',
    nextDestination: '直发本机千兆有线网卡 en1 → 弱电箱交换机（不走任何虚拟网卡）',
    encapsulationAction: 'LPM 命中 /24 · 绕开 Clash/Tailscale',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: lanFrame,
    tone: 'emerald',
  });
  pushStage({
    id: 'multi-lan-switch',
    deviceId: 'lan-switch',
    activeLayer: 'L2',
    phaseLabel: '弱电箱交换机 · 纯二层高速直达',
    title: '有线千兆交换机纯 L2 查 MAC 表转发 · TTL 保持 64 不变',
    detail: '纯净内网流量完全不经过 Wi-Fi、主路由、Clash TUN 或 Tailscale，实现千兆满速零延迟直达。',
    whereNow: '弱电箱交换机 · L2 MAC 转发',
    operator: '千兆交换机 CAM 表',
    nextDestination: '直达家庭私有云 NAS (192.168.50.10:445)',
    encapsulationAction: '纯内网二层直达 · TTL=64',
    shells: { l7: true, l4: true, l3: true, l2: true },
    frame: lanFrame,
    tone: 'teal',
  });
  pushStage({
    id: 'multi-lan-nas',
    deviceId: 'lan-nas',
    activeLayer: 'L7',
    phaseLabel: '家庭 NAS · 五层解封装交付',
    title: '内网 NAS 收到来自 en1 (192.168.50.100) 的直连请求，三大叠加工具零干扰！',
    detail: '只要双网卡内网口不填默认网关、OS 路由表保留 /24 直连路由，无论 Clash TUN、Tailscale 和 ngrok 全开与否，内网 NAS 访问永远稳如泰山。',
    whereNow: '家庭私有云 NAS (192.168.50.10) · L7 SMB',
    operator: 'NAS SMB 存储服务 (:445)',
    nextDestination: '内网满速响应回传 en1',
    encapsulationAction: '直达内网 NAS · 零代理干扰',
    shells: { l7: true, l4: false, l3: false, l2: false },
    frame: lanFrame,
    tone: 'emerald',
  });
  return finish();
}
