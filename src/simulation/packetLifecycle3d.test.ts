import test from 'node:test';
import assert from 'node:assert/strict';
import {
  build3DPacketLifecycle,
  DEVICES_3D,
  getByteProvenanceList,
  SCENARIOS_3D,
  type PacketIntervention,
} from './packetLifecycle3d';
import {
  createCustomDeviceSpec,
  createDefaultTopologyState,
  DEFAULT_PC_CLASH_RULES,
  executePcTerminalCommand,
} from './networkSandbox';
import type { ClashConfig, DualNicConfig } from './types';

const DUAL_CFG: DualNicConfig = {
  wifiEnabled: true,
  ethGatewayEnabled: false,
  staticRouteEnabled: false,
  icsEnabled: false,
};

const CLASH_CFG: ClashConfig = {
  inboundMode: 'tun',
  dnsMode: 'fake_ip',
  geoipBeforeDomain: false,
  geoipNoResolve: true,
  allowLan: false,
};

test('13-device registry strictly enforces real OSI/TCP-IP layer boundaries', () => {
  for (const l2Dev of ['wifi-ap', 'lan-switch', 'fiber-ont'] as const) {
    assert.deepEqual(
      DEVICES_3D[l2Dev].supportedLayers.map((l) => l.layer),
      ['L1', 'L2']
    );
    assert.equal(DEVICES_3D[l2Dev].maxLayer, 'L2');
  }

  for (const l3Dev of ['home-router', 'isp-gateway', 'jp-ixp', 'us-ixp'] as const) {
    assert.deepEqual(
      DEVICES_3D[l3Dev].supportedLayers.map((l) => l.layer),
      ['L1', 'L2', 'L3']
    );
    assert.equal(DEVICES_3D[l3Dev].maxLayer, 'L3');
  }

  for (const fullHost of [
    'pc-host',
    'dns-server',
    'proxy-server',
    'cdn-edge',
    'public-server',
    'lan-nas',
  ] as const) {
    assert.deepEqual(
      DEVICES_3D[fullHost].supportedLayers.map((l) => l.layer),
      ['L1', 'L2', 'L3', 'L4', 'L7']
    );
  }
});

test('Japan (Antigravity + Clash) -> Multi-Hop Tokyo FTTH -> Chiba FASTER -> LA1 -> US Proxy -> CDN -> Gemini', () => {
  const base = SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention;
  const plan = build3DPacketLifecycle('jp_us_gemini_tun', base, DUAL_CFG, CLASH_CFG);

  const devicesVisited = plan.stages.map((s) => s.deviceId);
  for (const expectedHop of [
    'pc-host',
    'wifi-ap',
    'lan-switch',
    'home-router',
    'fiber-ont',
    'isp-gateway',
    'jp-ixp',
    'us-ixp',
    'proxy-server',
    'cdn-edge',
    'public-server',
  ]) {
    assert.ok(devicesVisited.includes(expectedHop), `Expected multi-hop visit to ${expectedHop}`);
  }

  // Verify L2 hops preserve TTL while L3 hops decrement TTL by 1
  const apStage = plan.stages.find((s) => s.deviceId === 'wifi-ap')!;
  const routerStage = plan.stages.find((s) => s.deviceId === 'home-router')!;
  const ontStage = plan.stages.find((s) => s.deviceId === 'fiber-ont')!;
  const ispStage = plan.stages.find((s) => s.deviceId === 'isp-gateway')!;
  const jpIxpStage = plan.stages.find((s) => s.deviceId === 'jp-ixp')!;
  const usIxpStage = plan.stages.find((s) => s.deviceId === 'us-ixp')!;
  assert.equal(apStage.frame.draft.ttl, 64);
  assert.equal(routerStage.frame.draft.ttl, 63);
  assert.equal(ontStage.frame.draft.ttl, 63);
  assert.equal(ispStage.frame.draft.ttl, 62);
  assert.equal(jpIxpStage.frame.draft.ttl, 61);
  assert.equal(usIxpStage.frame.draft.ttl, 60);

  // Verify Antigravity, Clash TUN, and Clash software processes appear inside pc-host
  const birthStage = plan.stages[0];
  assert.equal(birthStage.activeSoftware, 'antigravity');
  const tunStage = plan.stages.find((s) => s.id === 'pc-l3-route')!;
  assert.equal(tunStage.activeSoftware, 'clash-tun');
  const clashStage = plan.stages.find((s) => s.id === 'pc-clash-tun-core')!;
  assert.equal(clashStage.activeSoftware, 'clash');

  // Every stage must carry explicit whereNow, operator, and nextDestination
  for (const st of plan.stages) {
    assert.ok(st.whereNow.length > 4, `Missing whereNow on ${st.id}`);
    assert.ok(st.operator.length > 4, `Missing operator on ${st.id}`);
    assert.ok(st.nextDestination.length > 4, `Missing nextDestination on ${st.id}`);
  }

  // Verify byte-level provenance attribution
  const birthProv = getByteProvenanceList(birthStage, 'antigravity');
  const l7Birth = birthProv.find((p) => p.layer === 'L7')!;
  assert.ok(l7Birth.stampedBy.includes('Antigravity'));
  assert.equal(l7Birth.changedAtThisHop, true);

  const routerProv = getByteProvenanceList(routerStage, 'antigravity');
  const routerSrcIp = routerProv.find((p) => p.id === 'l3.srcIp')!;
  const routerL4 = routerProv.find((p) => p.layer === 'L4')!;
  assert.equal(routerSrcIp.changedAtThisHop, true);
  assert.ok(routerSrcIp.stampedBy.includes('SNAT'));
  assert.equal(routerL4.changedAtThisHop, false);

  const geminiStage = plan.stages[plan.stages.length - 1];
  assert.equal(geminiStage.deviceId, 'public-server');
  assert.equal(geminiStage.activeLayer, 'L7');
  assert.equal(geminiStage.frame.draft.srcIp, '45.77.120.88');
  assert.equal(geminiStage.frame.draft.dstIp, '142.250.190.46');
});

test('CDN Edge Cache HIT terminates cleanly at cdn-edge L7 for YouTube / Cloudflare without hitting origin', () => {
  const ytIntervention: PacketIntervention = {
    ...SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    domain: 'youtube.com',
  };
  const hitPlan = build3DPacketLifecycle('jp_us_gemini_tun', ytIntervention, DUAL_CFG, CLASH_CFG, {
    cdnCacheHit: true,
    clashRules: DEFAULT_PC_CLASH_RULES,
    tunEnabled: true,
  });
  const hitLast = hitPlan.stages[hitPlan.stages.length - 1];
  assert.equal(hitLast.deviceId, 'cdn-edge');
  assert.equal(hitLast.activeLayer, 'L7');
  assert.equal(hitLast.id, 'cdn-edge-l7-hit');

  // Toggle CDN Cache MISS -> must fall through to origin public-server!
  const missPlan = build3DPacketLifecycle('jp_us_gemini_tun', ytIntervention, DUAL_CFG, CLASH_CFG, {
    cdnCacheHit: false,
    clashRules: DEFAULT_PC_CLASH_RULES,
    tunEnabled: true,
  });
  const missLast = missPlan.stages[missPlan.stages.length - 1];
  assert.equal(missLast.deviceId, 'public-server');
  assert.equal(missLast.activeLayer, 'L7');
});

test('Custom wiring disconnect drops packet with NO CARRIER; custom router decrements TTL', () => {
  const topo = createDefaultTopologyState();
  // Unplug fiber-ont <-> isp-gateway cable
  topo.cables = topo.cables.filter((c) => c.id !== 'c-ont-isp');
  const cutPlan = build3DPacketLifecycle(
    'jp_us_gemini_tun',
    SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    DUAL_CFG,
    CLASH_CFG,
    { topology: topo }
  );
  const lastCut = cutPlan.stages[cutPlan.stages.length - 1];
  assert.equal(lastCut.dropped, true);
  assert.equal(lastCut.id, 'physical-link-drop');

  // Now add a custom L3 router bridging fiber-ont -> custom-router-1 -> isp-gateway
  const { spec: customRouter, defaultConfig } = createCustomDeviceSpec('router', DEVICES_3D);
  topo.customDevices.push(customRouter);
  topo.deviceConfigs[customRouter.id] = defaultConfig;
  topo.cables.push(
    { id: 'c-ont-cr', from: 'fiber-ont', to: customRouter.id, medium: 'ethernet' },
    { id: 'c-cr-isp', from: customRouter.id, to: 'isp-gateway', medium: 'fiber' }
  );
  const customPlan = build3DPacketLifecycle(
    'jp_us_gemini_tun',
    SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    DUAL_CFG,
    CLASH_CFG,
    { topology: topo }
  );
  const customHop = customPlan.stages.find((s) => s.deviceId === customRouter.id);
  assert.ok(customHop, 'Custom L3 router must be traversed when wired into path');
  assert.equal(customHop!.frame.draft.ttl, 62); // home-router 64->63, custom-router 63->62!
});

test('Clash REJECT rule drops packet inside PC L7 Clash Core', () => {
  const rules = DEFAULT_PC_CLASH_RULES.map((r) =>
    r.domain === 'gemini.google.com' ? { ...r, action: 'REJECT' as const } : r
  );
  const plan = build3DPacketLifecycle(
    'jp_us_gemini_tun',
    SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    DUAL_CFG,
    CLASH_CFG,
    { clashRules: rules, tunEnabled: true }
  );
  const last = plan.stages[plan.stages.length - 1];
  assert.equal(last.dropped, true);
  assert.equal(last.activeSoftware, 'clash');
});

test('LAN NAS scenario flows PC -> L2 Switch (TTL stays 64) -> Home NAS', () => {
  const base = SCENARIOS_3D.dual_nas_lan.defaultIntervention;
  const plan = build3DPacketLifecycle('dual_nas_lan', base, DUAL_CFG, CLASH_CFG);

  const switchStage = plan.stages.find((s) => s.deviceId === 'lan-switch')!;
  assert.equal(switchStage.activeLayer, 'L2');
  assert.equal(switchStage.frame.draft.ttl, 64);

  const nasStage = plan.stages[plan.stages.length - 1];
  assert.equal(nasStage.deviceId, 'lan-nas');
  assert.equal(nasStage.frame.draft.ttl, 64);
});

test('Mid-flight intervention: TTL=2 passes Home Router (TTL=1) and drops cleanly at NTT ISP Gateway (TTL=0)', () => {
  const base: PacketIntervention = {
    ...SCENARIOS_3D.dual_baidu_wifi.defaultIntervention,
    ttl: 2,
  };
  const plan = build3DPacketLifecycle('dual_baidu_wifi', base, DUAL_CFG, CLASH_CFG);
  const last = plan.stages[plan.stages.length - 1];
  assert.equal(last.deviceId, 'isp-gateway');
  assert.equal(last.dropped, true);
  assert.equal(last.frame.draft.ttl, 0);
});

test('PC Network CLI commands (ping, traceroute, nslookup, curl, ipconfig, route, arp) reflect live wired topology', () => {
  const topo = createDefaultTopologyState();
  const ctx = {
    sourceDeviceId: 'pc-host',
    sourceIp: '192.168.1.105',
    tunEnabled: true,
    fakeIpEnabled: true,
    cdnCacheHit: true,
    clashRules: DEFAULT_PC_CLASH_RULES,
    topology: topo,
    allDevices: DEVICES_3D,
  };

  const trace = executePcTerminalCommand('traceroute gemini.google.com', ctx);
  assert.ok(trace.lines.some((l) => l.includes('家庭主路由')));
  assert.ok(trace.lines.some((l) => l.includes('洛杉矶交换中心')));
  assert.equal(
    trace.lines.some((l) => l.includes('弱电箱交换机')),
    false,
    'Pure L2 switches must not appear as TTL hops in traceroute'
  );

  const nslookup = executePcTerminalCommand('nslookup gemini.google.com', ctx);
  assert.ok(nslookup.lines.some((l) => l.includes('198.18.0.')));

  const curlYt = executePcTerminalCommand('curl -I youtube.com', ctx);
  assert.ok(curlYt.lines.some((l) => l.includes('x-cache: HIT')));

  const ipcfg = executePcTerminalCommand('ipconfig', ctx);
  assert.ok(ipcfg.lines.some((l) => l.includes('utun99')));

  const route = executePcTerminalCommand('route print', ctx);
  assert.ok(route.lines.some((l) => l.includes('0.0.0.0/1')));

  const arp = executePcTerminalCommand('arp -a', ctx);
  assert.ok(arp.lines.some((l) => l.includes('192.168.1.1')));
});
