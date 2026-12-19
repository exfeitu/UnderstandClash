import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKernelCrossingPlan,
  createDefaultKernelOptions,
  KERNEL_MODE_META,
  deriveKernelOptionsFrom3D,
  map3DStageToKernelStepIndex,
} from './kernelCrossingEngine';

test('each kernel mode counts control and data crossings independently in visit order', () => {
  for (const { id: mode } of KERNEL_MODE_META) {
    for (const overlayTarget of ['tailscale', 'ngrok', 'public-gemini', 'lan-nas'] as const) {
      const plan = buildKernelCrossingPlan({ ...createDefaultKernelOptions(), mode, overlayTarget });
      assert.equal(plan.mode, mode);
      assert.ok(plan.steps.length > 0);
      const counts = { control: 0, data: 0 };
      for (const step of plan.steps) {
        if (step.crossesBoundary) counts[step.plane]++;
        assert.equal(step.skBuff.crossingsSoFar, counts[step.plane], mode);
      }
      assert.equal(plan.totalControlCrossings, counts.control);
      assert.equal(plan.totalDataCrossings, counts.data);
      const visited = plan.steps.flatMap(({ from, to }) => [from, to]);
      assert.deepEqual(plan.activeNodes, [...new Set(visited)]);
    }
  }
});

test('Direct mode crosses the User<->Kernel boundary exactly once and picks eth0 for LAN / wlan0 for WAN', () => {
  const wanPlan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'direct',
    directLanTarget: false,
  });
  assert.equal(wanPlan.totalDataCrossings, 1);
  assert.equal(wanPlan.hasRoutingLoop, false);
  assert.equal(wanPlan.steps[wanPlan.steps.length - 1].to, 'nic_wifi');

  const lanPlan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'direct',
    directLanTarget: true,
  });
  assert.equal(lanPlan.totalDataCrossings, 1);
  assert.equal(lanPlan.steps[lanPlan.steps.length - 1].to, 'nic_eth');
});

test('Clash TUN mode performs U-shaped double crossing with Fake-IP control plane when anti-loop is enabled', () => {
  const plan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'clash_tun',
    antiLoopEnabled: true,
    fakeIpEnabled: true,
  });
  assert.equal(plan.hasRoutingLoop, false);
  assert.equal(plan.mtuWarning, false);
  assert.equal(plan.totalControlCrossings, 2);
  assert.equal(plan.totalDataCrossings, 3);
  assert.equal(plan.fakeIpLedger?.fakeIp, '198.18.0.11');
  assert.ok(plan.steps.some((s) => s.writesFakeIpLedger));
  assert.ok(plan.steps.some((s) => s.readsFakeIpLedger));
  assert.equal(plan.steps[plan.steps.length - 1].to, 'nic_wifi');
});

test('Disabling anti-loop mark in Clash TUN triggers routing loop vortex and exceeds 1500B MTU', () => {
  const loopPlan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'clash_tun',
    antiLoopEnabled: false,
    fakeIpEnabled: true,
  });
  assert.equal(loopPlan.hasRoutingLoop, true);
  assert.equal(loopPlan.mtuWarning, true);
  assert.equal(loopPlan.verdictTone, 'rose');
  assert.ok(loopPlan.steps.some((s) => s.isLoopHop));
  const lastStep = loopPlan.steps[loopPlan.steps.length - 1];
  assert.ok(lastStep.skBuff.packetBytes > lastStep.skBuff.mtuLimit);
});

test('System proxy mode uses lo relay for proxy-aware browsers and leaks directly for CLI/games', () => {
  const proxyPlan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'system_proxy',
    appHonorsSystemProxy: true,
  });
  assert.equal(proxyPlan.totalDataCrossings, 3);
  assert.ok(proxyPlan.activeNodes.includes('k_lo'));
  assert.ok(!proxyPlan.activeNodes.includes('k_utun'));

  const bypassPlan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'system_proxy',
    appHonorsSystemProxy: false,
  });
  assert.equal(bypassPlan.totalDataCrossings, 1);
  assert.equal(bypassPlan.verdictTone, 'amber');
  assert.ok(!bypassPlan.activeNodes.includes('clash'));
});

test('ngrok reverse tunnel crosses upward twice from physical NIC -> ngrok -> lo -> local_srv', () => {
  const plan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'ngrok_reverse',
  });
  assert.equal(plan.totalDataCrossings, 3);
  assert.equal(plan.steps[0].from, 'nic_wifi');
  assert.equal(plan.steps[plan.steps.length - 1].to, 'local_srv');
  const upSteps = plan.steps.filter((s) => s.crossesBoundary && s.direction === 'up');
  assert.equal(upSteps.length, 2);
});

test('All-on overlay mode enforces /24 > /10 > /1 > /0 and detects Clash hijacking Tailscale UDP (5 crossings + MTU bloat)', () => {
  const lanPlan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'all_on_conflict',
    overlayTarget: 'lan-nas',
    clashBypassOverlays: true,
  });
  assert.equal(lanPlan.totalDataCrossings, 1);
  assert.equal(lanPlan.steps[lanPlan.steps.length - 1].to, 'nic_eth');

  const safeTsPlan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'all_on_conflict',
    overlayTarget: 'tailscale',
    clashBypassOverlays: true,
  });
  assert.equal(safeTsPlan.totalDataCrossings, 3);
  assert.equal(safeTsPlan.mtuWarning, false);

  const conflictTsPlan = buildKernelCrossingPlan({
    ...createDefaultKernelOptions(),
    mode: 'all_on_conflict',
    overlayTarget: 'tailscale',
    clashBypassOverlays: false,
    antiLoopEnabled: true,
  });
  assert.equal(conflictTsPlan.totalDataCrossings, 5);
  assert.equal(conflictTsPlan.mtuWarning, true);
  assert.ok(conflictTsPlan.steps.some((s) => s.skBuff.packetBytes > 1500));
});

test('3D scenario sync and stage-to-kernel-step mapping remain deterministic', () => {
  const fromNgrok = deriveKernelOptionsFrom3D({
    scenarioId: 'ngrok_reverse_tunnel',
    tunEnabled: true,
    fakeIpEnabled: true,
    multiOverlayTarget: 'tailscale',
    clashBypassOverlays: true,
    antiLoopEnabled: true,
    appHonorsSystemProxy: true,
  });
  assert.equal(fromNgrok.mode, 'ngrok_reverse');

  const fromClashSys = deriveKernelOptionsFrom3D({
    scenarioId: 'jp_us_gemini_tun',
    tunEnabled: false,
    fakeIpEnabled: true,
    multiOverlayTarget: 'tailscale',
    clashBypassOverlays: true,
    antiLoopEnabled: true,
    appHonorsSystemProxy: true,
  });
  assert.equal(fromClashSys.mode, 'system_proxy');

  const tunPlan = buildKernelCrossingPlan(createDefaultKernelOptions());
  const idx0 = map3DStageToKernelStepIndex(tunPlan, 0, true);
  const idxEnd = map3DStageToKernelStepIndex(tunPlan, 8, false);
  assert.ok(idx0 >= 0 && idx0 < tunPlan.steps.length);
  assert.equal(idxEnd, tunPlan.steps.length - 1);
});
