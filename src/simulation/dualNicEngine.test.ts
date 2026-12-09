import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDualNicRouteTable,
  findBestRoute,
  simulateDualNicPacket,
} from './dualNicEngine';
import type { DualNicConfig } from './types';

const cleanDefaultConfig: DualNicConfig = {
  wifiEnabled: true,
  ethGatewayEnabled: false,
  staticRouteEnabled: false,
  icsEnabled: false,
};

test('Mode 1: baidu.com routes safely via Wi-Fi when Wi-Fi is ON', () => {
  const result = simulateDualNicPacket('baidu', cleanDefaultConfig);
  assert.equal(result.overallTone, 'wan');
  assert.equal(result.matchedRouteId, 'wifi-default');
  assert.equal(result.hops.at(-1)?.nodeId, 'internet');
});

test('Mode 1: baidu.com leaks into home LAN with red warning when Wi-Fi OFF + Eth Gateway ON', () => {
  const result = simulateDualNicPacket('baidu', {
    wifiEnabled: false,
    ethGatewayEnabled: true,
    staticRouteEnabled: false,
    icsEnabled: false,
  });
  assert.equal(result.overallTone, 'danger');
  assert.equal(result.matchedRouteId, 'eth-default');
  assert.equal(result.hops.at(-1)?.nodeId, 'router');
  assert.equal(result.alert?.severity, 'danger');
  assert.match(result.alert?.title ?? '', /外网流量已泄漏/);
});

test('Mode 1: baidu.com is safely blocked with zero leakage when Wi-Fi OFF + Eth Gateway OFF', () => {
  const result = simulateDualNicPacket('baidu', {
    wifiEnabled: false,
    ethGatewayEnabled: false,
    staticRouteEnabled: false,
    icsEnabled: false,
  });
  assert.equal(result.matchedRouteId, null);
  assert.equal(result.hops.at(-1)?.nodeId, 'route-engine');
  assert.equal(result.alert?.severity, 'success');
});

test('Mode 1: NAS 192.168.50.10 always uses Ethernet /24 On-link even when Wi-Fi is OFF', () => {
  const result = simulateDualNicPacket('nas', {
    wifiEnabled: false,
    ethGatewayEnabled: false,
    staticRouteEnabled: false,
    icsEnabled: false,
  });
  assert.equal(result.overallTone, 'lan');
  assert.equal(result.matchedRouteId, 'eth-local');
  assert.equal(result.hops.at(-1)?.nodeId, 'nas');
});

test('Mode 1: 10.0.0.5 fails via Wi-Fi without static route, and succeeds via Ethernet with static route', () => {
  const failRes = simulateDualNicPacket('subnet', cleanDefaultConfig);
  assert.equal(failRes.overallTone, 'danger');
  assert.equal(failRes.matchedRouteId, 'wifi-default');
  assert.equal(failRes.hops.at(-1)?.nodeId, 'internet');

  const okRes = simulateDualNicPacket('subnet', {
    ...cleanDefaultConfig,
    staticRouteEnabled: true,
  });
  assert.equal(okRes.overallTone, 'lan');
  assert.equal(okRes.matchedRouteId, 'static-subnet-10');
  assert.equal(okRes.hops.at(-1)?.nodeId, 'subnet');
});

test('Mode 1: NAS to Internet is blocked by default and bridges through laptop when ICS is enabled', () => {
  const blocked = simulateDualNicPacket('nas_to_internet', cleanDefaultConfig);
  assert.equal(blocked.hops.at(-1)?.nodeId, 'route-engine');
  assert.equal(blocked.alert?.severity, 'success');

  const bridged = simulateDualNicPacket('nas_to_internet', {
    ...cleanDefaultConfig,
    icsEnabled: true,
  });
  assert.equal(bridged.overallTone, 'danger');
  assert.equal(bridged.hops.at(-1)?.nodeId, 'internet');
  assert.equal(bridged.alert?.severity, 'danger');
});

test('Mode 1: Longest Prefix Match prefers /24 over /0 and lower metric on tie', () => {
  const routes = buildDualNicRouteTable({
    wifiEnabled: true,
    ethGatewayEnabled: true,
    staticRouteEnabled: true,
    icsEnabled: false,
  });
  assert.equal(findBestRoute('10.0.0.5', routes).best?.id, 'static-subnet-10');
  assert.equal(findBestRoute('192.168.50.10', routes).best?.id, 'eth-local');
  assert.equal(findBestRoute('1.1.1.1', routes).best?.id, 'wifi-default');
});
