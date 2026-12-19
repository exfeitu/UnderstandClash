import type { MultiOverlayTarget, Scenario3DId } from './lifecycle3d/types';
import type { KernelCrossingModeId, KernelCrossingOptions, KernelCrossingPlan } from './kernel/types';
import { buildDirectPlan } from './kernel/direct';
import { buildSystemProxyPlan } from './kernel/systemProxy';
import { buildTunPlan } from './kernel/tun';
import { buildNgrokPlan } from './kernel/ngrok';
import { buildOverlayPlan } from './kernel/overlay';

export * from './kernel/types';
export * from './kernel/registry';

const builders: Record<KernelCrossingModeId, (options: KernelCrossingOptions) => KernelCrossingPlan> = {
  direct: buildDirectPlan,
  system_proxy: buildSystemProxyPlan,
  clash_tun: buildTunPlan,
  ngrok_reverse: buildNgrokPlan,
  all_on_conflict: buildOverlayPlan,
};

export function createDefaultKernelOptions(): KernelCrossingOptions {
  return {
    mode: 'clash_tun',
    antiLoopEnabled: true,
    fakeIpEnabled: true,
    appHonorsSystemProxy: true,
    overlayTarget: 'tailscale',
    clashBypassOverlays: true,
    directLanTarget: false,
  };
}

/**
 * Pure simulation of OS Kernel Space <-> User Space packet crossings inside a single host.
 * Produces deterministic steps, crossing counts, sk_buff metadata, Fake-IP ledger state,
 * and route-table verdicts.
 */
export function buildKernelCrossingPlan(options: KernelCrossingOptions): KernelCrossingPlan {
  return builders[options.mode](options);
}

/**
 * Maps the active 3D Globe scenario and workbench switches to the matching
 * single-host Kernel <-> User Space configuration so both views stay synchronized.
 */
export function deriveKernelOptionsFrom3D(params: {
  scenarioId: Scenario3DId;
  tunEnabled: boolean;
  fakeIpEnabled: boolean;
  multiOverlayTarget: MultiOverlayTarget;
  clashBypassOverlays: boolean;
  antiLoopEnabled: boolean;
  appHonorsSystemProxy: boolean;
}): KernelCrossingOptions {
  const {
    scenarioId,
    tunEnabled,
    fakeIpEnabled,
    multiOverlayTarget,
    clashBypassOverlays,
    antiLoopEnabled,
    appHonorsSystemProxy,
  } = params;

  if (scenarioId === 'dual_nas_lan') {
    return {
      mode: 'direct',
      antiLoopEnabled,
      fakeIpEnabled: false,
      appHonorsSystemProxy,
      overlayTarget: multiOverlayTarget,
      clashBypassOverlays,
      directLanTarget: true,
    };
  }
  if (
    scenarioId === 'dual_baidu_wifi' ||
    scenarioId === 'dns_query_flow' ||
    scenarioId === 'nat_cgnat_pat' ||
    scenarioId === 'ipv6_direct_global' ||
    scenarioId === 'clash_bili_direct'
  ) {
    return {
      mode: 'direct',
      antiLoopEnabled,
      fakeIpEnabled: false,
      appHonorsSystemProxy,
      overlayTarget: multiOverlayTarget,
      clashBypassOverlays,
      directLanTarget: false,
    };
  }
  if (scenarioId === 'ngrok_reverse_tunnel' || scenarioId === 'nat_traversal_frp') {
    return {
      mode: 'ngrok_reverse',
      antiLoopEnabled,
      fakeIpEnabled: false,
      appHonorsSystemProxy,
      overlayTarget: multiOverlayTarget,
      clashBypassOverlays,
      directLanTarget: false,
    };
  }
  if (scenarioId === 'tailscale_mesh_p2p' || scenarioId === 'multi_overlay_all_on') {
    return {
      mode: 'all_on_conflict',
      antiLoopEnabled,
      fakeIpEnabled,
      appHonorsSystemProxy,
      overlayTarget: scenarioId === 'tailscale_mesh_p2p' ? 'tailscale' : multiOverlayTarget,
      clashBypassOverlays,
      directLanTarget: false,
    };
  }
  // Default: jp_us_gemini_tun (Clash proxy)
  return {
    mode: tunEnabled ? 'clash_tun' : 'system_proxy',
    antiLoopEnabled,
    fakeIpEnabled,
    appHonorsSystemProxy,
    overlayTarget: multiOverlayTarget,
    clashBypassOverlays,
    directLanTarget: false,
  };
}

/**
 * Maps the 3D stage index (when packet is inside pc-host) onto the corresponding step index
 * in the Kernel <-> User Space plan so the 3D timeline drives the cutaway highlight smoothly.
 */
export function map3DStageToKernelStepIndex(
  plan: KernelCrossingPlan,
  stageIndex3D: number,
  isPacketInsideHost: boolean
): number {
  if (plan.steps.length === 0) return 0;
  if (!isPacketInsideHost) {
    return plan.steps.length - 1;
  }
  const controlCount = plan.steps.filter((s) => s.plane === 'control').length;
  // Map 3D pc-host hops (typically 0..4) across the data-plane steps cleanly
  const dataStepsCount = Math.max(1, plan.steps.length - controlCount);
  const clampedHostStage = Math.max(0, Math.min(4, stageIndex3D));
  const scaledDataIdx = Math.min(
    dataStepsCount - 1,
    Math.round((clampedHostStage / 4) * (dataStepsCount - 1))
  );
  return Math.min(plan.steps.length - 1, controlCount + scaledDataIdx);
}
