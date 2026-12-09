import test from 'node:test';
import assert from 'node:assert/strict';
import {
  build3DPacketLifecycle,
  DEVICES_3D,
  getByteProvenanceList,
  SCENARIOS_3D,
  type PacketIntervention,
} from './packetLifecycle3d';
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

test('Device registry strictly enforces real OSI/TCP-IP layer boundaries (Switch=L1-L2, Router/ISP=L1-L3, PC/Servers=L1-L7)', () => {
  assert.deepEqual(
    DEVICES_3D['lan-switch'].supportedLayers.map((l) => l.layer),
    ['L1', 'L2']
  );
  assert.equal(DEVICES_3D['lan-switch'].maxLayer, 'L2');

  assert.deepEqual(
    DEVICES_3D['home-router'].supportedLayers.map((l) => l.layer),
    ['L1', 'L2', 'L3']
  );
  assert.equal(DEVICES_3D['home-router'].maxLayer, 'L3');

  assert.deepEqual(
    DEVICES_3D['isp-gateway'].supportedLayers.map((l) => l.layer),
    ['L1', 'L2', 'L3']
  );

  for (const fullHost of ['pc-host', 'dns-server', 'proxy-server', 'public-server', 'lan-nas'] as const) {
    assert.deepEqual(
      DEVICES_3D[fullHost].supportedLayers.map((l) => l.layer),
      ['L1', 'L2', 'L3', 'L4', 'L7']
    );
  }
});

test('Japan (Antigravity + Clash) -> US IP -> Gemini scenario flows with software modules and byte-level provenance', () => {
  const base = SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention;
  const plan = build3DPacketLifecycle('jp_us_gemini_tun', base, DUAL_CFG, CLASH_CFG);

  const devicesVisited = plan.stages.map((s) => s.deviceId);
  assert.ok(devicesVisited.includes('pc-host'));
  assert.ok(devicesVisited.includes('home-router'));
  assert.ok(devicesVisited.includes('isp-gateway'));
  assert.ok(devicesVisited.includes('proxy-server'));
  assert.ok(devicesVisited.includes('public-server'));

  // Verify Antigravity, Clash TUN, and Clash software processes appear inside pc-host
  const birthStage = plan.stages[0];
  assert.equal(birthStage.activeSoftware, 'antigravity');
  const tunStage = plan.stages.find((s) => s.id === 'pc-l3-route')!;
  assert.equal(tunStage.activeSoftware, 'clash-tun');
  const clashStage = plan.stages.find((s) => s.id === 'pc-clash-tun-core')!;
  assert.equal(clashStage.activeSoftware, 'clash');

  // Every single stage must carry explicit whereNow, operator, and nextDestination
  for (const st of plan.stages) {
    assert.ok(st.whereNow.length > 4, `Missing whereNow on ${st.id}`);
    assert.ok(st.operator.length > 4, `Missing operator on ${st.id}`);
    assert.ok(st.nextDestination.length > 4, `Missing nextDestination on ${st.id}`);
  }

  // Verify byte-level provenance attribution accurately distinguishes who added/rewrote bytes
  const birthProv = getByteProvenanceList(birthStage, 'antigravity');
  const l7Birth = birthProv.find((p) => p.layer === 'L7')!;
  assert.ok(l7Birth.stampedBy.includes('Antigravity'));
  assert.equal(l7Birth.changedAtThisHop, true);

  const routerStage = plan.stages.find((s) => s.deviceId === 'home-router')!;
  const routerProv = getByteProvenanceList(routerStage, 'antigravity');
  const routerSrcIp = routerProv.find((p) => p.id === 'l3.srcIp')!;
  const routerL4 = routerProv.find((p) => p.layer === 'L4')!;
  assert.equal(routerSrcIp.changedAtThisHop, true);
  assert.ok(routerSrcIp.stampedBy.includes('SNAT'));
  assert.equal(routerL4.changedAtThisHop, false);

  const proxyStage = plan.stages.find((s) => s.deviceId === 'proxy-server')!;
  const proxyProv = getByteProvenanceList(proxyStage, 'antigravity');
  const proxySrcIp = proxyProv.find((p) => p.id === 'l3.srcIp')!;
  assert.equal(proxySrcIp.changedAtThisHop, true);
  assert.ok(proxySrcIp.stampedBy.includes('45.77.120.88'));

  const geminiStage = plan.stages[plan.stages.length - 1];
  assert.equal(geminiStage.deviceId, 'public-server');
  assert.equal(geminiStage.activeLayer, 'L7');
  assert.equal(geminiStage.frame.draft.srcIp, '45.77.120.88');
  assert.equal(geminiStage.frame.draft.dstIp, '142.250.190.46');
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

test('Mid-flight intervention: TTL=2 passes Router (TTL=1) and drops cleanly at ISP Gateway (TTL=0)', () => {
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

test('DNS query scenario routes PC -> Home Router -> Upstream DNS Server (223.5.5.5:53)', () => {
  const base = SCENARIOS_3D.dns_query_flow.defaultIntervention;
  const plan = build3DPacketLifecycle('dns_query_flow', base, DUAL_CFG, CLASH_CFG);
  const last = plan.stages[plan.stages.length - 1];
  assert.equal(last.deviceId, 'dns-server');
  assert.equal(last.activeLayer, 'L7');
  assert.equal(last.frame.draft.protocol, 'UDP');
  assert.equal(last.frame.draft.dstPort, 53);
});
