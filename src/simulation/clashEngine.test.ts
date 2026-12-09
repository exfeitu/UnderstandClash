import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClashRouteTable,
  buildClashRules,
  simulateClashPacket,
} from './clashEngine';
import type { ClashConfig } from './types';

const defaultClashConfig: ClashConfig = {
  inboundMode: 'tun',
  dnsMode: 'fake_ip',
  geoipBeforeDomain: false,
  geoipNoResolve: true,
  allowLan: false,
};

test('Mode 2: TUN mode dynamically injects 0.0.0.0/1 and 128.0.0.0/1 routes pointing to Clash-TUN', () => {
  const sysProxyRoutes = buildClashRouteTable({ ...defaultClashConfig, inboundMode: 'system_proxy' });
  assert.equal(sysProxyRoutes.some((r) => r.prefixLength === 1), false);

  const tunRoutes = buildClashRouteTable({ ...defaultClashConfig, inboundMode: 'tun' });
  const splitLow = tunRoutes.find((r) => r.destination === '0.0.0.0' && r.prefixLength === 1);
  const splitHigh = tunRoutes.find((r) => r.destination === '128.0.0.0' && r.prefixLength === 1);
  assert.ok(splitLow, '0.0.0.0/1 must exist in TUN mode');
  assert.ok(splitHigh, '128.0.0.0/1 must exist in TUN mode');
  assert.equal(splitLow.gateway, '198.18.0.1');
  assert.equal(splitHigh.gateway, '198.18.0.1');
});

test('Mode 2: Chrome google.com in Fake-IP mode allocates 198.18.0.x and includes anti-loop socket binding hop', () => {
  const res = simulateClashPacket('chrome_google', defaultClashConfig);
  assert.equal(res.overallTone, 'proxy');
  const fakeHop = res.hops.find((h) => h.fakeIpEntry?.fakeIp.startsWith('198.18.0.'));
  assert.ok(fakeHop, 'Should produce a Fake-IP mapping entry');
  assert.equal(fakeHop?.fakeIpEntry?.domain, 'google.com');

  const antiLoopHop = res.hops.find((h) => h.isAntiLoopEdge);
  assert.ok(antiLoopHop, 'Should include anti-loop socket binding hop');
  assert.equal(res.hops.at(-1)?.nodeId, 'proxy-server');
});

test('Mode 2: GEOIP,CN before domain rules without no-resolve triggers DNS leak pause trap', () => {
  const trapConfig: ClashConfig = {
    ...defaultClashConfig,
    geoipBeforeDomain: true,
    geoipNoResolve: false,
  };
  const rules = buildClashRules(trapConfig);
  assert.equal(rules[0].id, 'rule-geoip-cn');
  assert.equal(rules[0].expression, 'GEOIP,CN,DIRECT');

  const res = simulateClashPacket('chrome_google', trapConfig);
  assert.equal(res.overallTone, 'danger');
  assert.equal(res.alert?.severity, 'danger');
  const leakHop = res.hops.find((h) => h.isDnsLeakEdge);
  assert.ok(leakHop, 'Must have a DNS leak hop to upstream DNS');
  assert.equal(leakHop?.nodeId, 'upstream-dns');

  // Adding no-resolve removes the trap!
  const safeRes = simulateClashPacket('chrome_google', {
    ...trapConfig,
    geoipNoResolve: true,
  });
  assert.equal(safeRes.overallTone, 'proxy');
  assert.equal(safeRes.hops.some((h) => h.isDnsLeakEdge), false);
});

test('Mode 2: Game.exe bypasses Clash in System Proxy mode and is captured in TUN mode', () => {
  const bypassRes = simulateClashPacket('game_8888', {
    ...defaultClashConfig,
    inboundMode: 'system_proxy',
  });
  assert.equal(bypassRes.overallTone, 'danger');
  assert.equal(bypassRes.connectionRecord.status, '已绕过');
  assert.equal(bypassRes.hops.some((h) => h.nodeId === 'tun-nic'), false);

  const tunRes = simulateClashPacket('game_8888', {
    ...defaultClashConfig,
    inboundMode: 'tun',
  });
  assert.equal(tunRes.overallTone, 'proxy');
  assert.equal(tunRes.connectionRecord.status, '已建立');
  assert.equal(tunRes.hops.some((h) => h.nodeId === 'tun-nic'), true);
  assert.equal(tunRes.matchedRouteId, 'tun-split-low');
});

test('Mode 2: Allow LAN blocks LAN device when OFF and allows when ON', () => {
  const denied = simulateClashPacket('lan_device', {
    ...defaultClashConfig,
    allowLan: false,
  });
  assert.equal(denied.overallTone, 'danger');
  assert.equal(denied.connectionRecord.status, '已拒绝');

  const allowed = simulateClashPacket('lan_device', {
    ...defaultClashConfig,
    allowLan: true,
  });
  assert.equal(allowed.overallTone, 'proxy');
  assert.equal(allowed.connectionRecord.status, '已建立');
  assert.equal(allowed.hops.at(-1)?.nodeId, 'proxy-server');
});
