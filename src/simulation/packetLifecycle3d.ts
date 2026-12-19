import type { ClashConfig, DualNicConfig } from './types';
import type {
  Lifecycle3DPlan,
  LifecycleSandboxContext,
  PacketIntervention,
  Scenario3DId,
} from './lifecycle3d/types';
import { SCENARIOS_3D } from './lifecycle3d/scenarios';
import { createFlowContext } from './lifecycle3d/flowContext';
import { runIPv6 } from './lifecycle3d/flows/ipv6';
import { runDoubleNat } from './lifecycle3d/flows/cgnat';
import { runFrp } from './lifecycle3d/flows/frp';
import { runTailscale } from './lifecycle3d/flows/tailscale';
import { runNgrok } from './lifecycle3d/flows/ngrok';
import { runOverlayLan } from './lifecycle3d/flows/overlayLan';
import { startHostPacket, sendHostPacket } from './lifecycle3d/delivery/host';
import { createWiredTraversal } from './lifecycle3d/delivery/wiredTraversal';
import { deliverLan } from './lifecycle3d/delivery/localDelivery';
import { deliverDns } from './lifecycle3d/delivery/dnsDelivery';
import { deliverViaProxy } from './lifecycle3d/delivery/proxyDelivery';
import { deliverDirect } from './lifecycle3d/delivery/directDelivery';

export * from './lifecycle3d/types';
export { getByteProvenanceList, getEncapsulatedByteSlice } from './lifecycle3d/inspection/byteProvenance';
export { DEVICES_3D, PC_SOFTWARE_MODULES } from './lifecycle3d/devices';
export { SCENARIOS_3D, isInterventionModified } from './lifecycle3d/scenarios';
export * from './lifecycle3d/positions';

/**
 * Builds the complete birth-to-destination 3D lifecycle across the real-world multi-hop
 * Tokyo FTTH Home LAN (PC -> Wi-Fi 6 AP -> Core Switch -> OpenWrt Router -> NTT ONT),
 * Trans-Pacific Backbone (Tokyo NTT BNG -> Chiba FASTER Submarine Cable -> LA Equinix IXP),
 * US-West Proxy VPS (45.77.120.88), CDN / Anycast Edge PoP (HIT / MISS), Origin Server (Gemini),
 * Upstream DNS, Home NAS, AND any user-added custom PCs / Switches / Routers & custom wiring!
 */
export function build3DPacketLifecycle(
  scenarioId: Scenario3DId,
  intervention: PacketIntervention,
  dualConfig: DualNicConfig,
  clashConfig: ClashConfig,
  sandbox?: LifecycleSandboxContext
): Lifecycle3DPlan {
  const ctx = createFlowContext(scenarioId, intervention, dualConfig, clashConfig, sandbox);
  // An explicit IPv6 destination overrides the selected scenario.
  if (scenarioId === 'ipv6_direct_global' || ctx.validDstV6) return runIPv6(ctx);
  if (scenarioId === 'nat_cgnat_pat') return runDoubleNat(ctx);
  if (scenarioId === 'nat_traversal_frp') return runFrp(ctx);
  if (scenarioId === 'tailscale_mesh_p2p') return runTailscale(ctx, false);
  if (scenarioId === 'ngrok_reverse_tunnel') return runNgrok(ctx, false);

  if (scenarioId === 'multi_overlay_all_on') {
    const target = sandbox?.multiOverlayTarget ?? 'tailscale';
    if (target === 'tailscale') return runTailscale(ctx, true);
    if (target === 'ngrok') return runNgrok(ctx, true);
    if (target === 'lan-nas') return runOverlayLan(ctx);

    const { scenario, intervened, fakeIpEnabled } = ctx;
    // multiTarget === 'public-gemini': delegate cleanly to Gemini Clash TUN flow so LPM /1 vs /24 /10 /0 is crystal clear
    const gemPlan = build3DPacketLifecycle(
      'jp_us_gemini_tun',
      {
        ...SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
        sourceApp: intervention.sourceApp,
      },
      dualConfig,
      clashConfig,
      { ...sandbox, tunEnabled: true, fakeIpEnabled }
    );
    const l3Idx = gemPlan.stages.findIndex((s) => s.id === 'pc-l3-route');
    if (l3Idx >= 0) {
      gemPlan.stages[l3Idx] = {
        ...gemPlan.stages[l3Idx],
        phaseLabel: '全开叠加栈 · OS LPM (/24与/10均不匹配 → Clash /1 胜过默认 /0)',
        detail:
          '【全开叠加栈】系统路由表按最长前缀匹配排查：198.18.0.11 既不在 en1 (192.168.50/24)，也不在 tailscale0 (100.64/10)，因此精准命中 Clash TUN 的 128.0.0.0/1（/1 胜过 Wi-Fi 默认路由 /0），直接被 Clash 接管并经美西节点访问 Gemini！',
      };
    }
    return { ...gemPlan, scenario, intervened };
  }

  const host = startHostPacket(ctx);
  if (!host) return ctx.finish();

  const wire = createWiredTraversal(ctx);
  if (ctx.isLanNasDst) return deliverLan(ctx, wire);

  const outbound = sendHostPacket(ctx, host);
  if (!outbound) return ctx.finish();
  if (ctx.isDnsDst) return deliverDns(ctx, wire, outbound);

  const proxyIp = ctx.topology.deviceConfigs['proxy-server']?.ipAddress || '45.77.120.88';
  return outbound.outboundDstIp === proxyIp || outbound.isProxyPolicy
    ? deliverViaProxy(ctx, wire, outbound, proxyIp)
    : deliverDirect(ctx, wire, outbound);
}
