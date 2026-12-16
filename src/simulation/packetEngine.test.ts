import assert from 'node:assert/strict';
import test from 'node:test';
import { simulateClashPacket } from './clashEngine';
import { simulateDualNicPacket } from './dualNicEngine';
import {
  buildClashHopPacket,
  buildDualNicHopPacket,
  computeIpv4Checksum,
  computePacketDiff,
  encodePacketFrame,
  evaluateMutatedPacket,
  formatByteAsCharToken,
  verifyIpv4Checksum,
  type PacketDraft,
} from './packetEngine';
import type { ClashConfig } from './types';

test('RFC 1071 IPv4 checksum calculation matches textbook vector and verifies to 0xFFFF', () => {
  // Standard RFC 1071 / Wikipedia IPv4 header example: expected checksum 0xB861
  const header = [
    0x45, 0x00, 0x00, 0x73,
    0x00, 0x00, 0x40, 0x00,
    0x40, 0x11, 0x00, 0x00,
    0xc0, 0xa8, 0x00, 0x01,
    0xc0, 0xa8, 0x00, 0xc7,
  ];
  const checksum = computeIpv4Checksum(header);
  assert.equal(checksum, 0xb861);
  header[10] = (checksum >>> 8) & 0xff;
  header[11] = checksum & 0xff;
  assert.equal(verifyIpv4Checksum(header), true);
});

test('TUN hop produces raw L3 IPv4 packet starting at 0x45 (no Ethernet L2), while outbound physical NIC includes 14B Ethernet header', () => {
  const cfg = {
    inboundMode: 'tun' as const,
    dnsMode: 'fake_ip' as const,
    geoipBeforeDomain: false,
    geoipNoResolve: true,
    allowLan: false,
  };
  const sim = simulateClashPacket('chrome_google', cfg, 1);
  const tunHop = sim.hops.find((h) => h.nodeId === 'tun-nic')!;
  const physHop = sim.hops.find((h) => h.nodeId === 'phys-nic')!;

  const tunFrame = buildClashHopPacket('chrome_google', tunHop, cfg);
  assert.equal(tunFrame.draft.hasEthernet, false);
  assert.equal(tunFrame.bytes[0], 0x45, 'TUN packet must begin directly with IPv4 0x45');
  assert.equal(tunFrame.ipv4ChecksumValid, true);
  assert.equal(tunFrame.draft.dstIp, '198.18.0.11');

  const physFrame = buildClashHopPacket('chrome_google', physHop, cfg);
  assert.equal(physFrame.draft.hasEthernet, true);
  assert.equal(physFrame.bytes[12], 0x08);
  assert.equal(physFrame.bytes[13], 0x00);
  assert.equal(physFrame.bytes[14], 0x45);
  assert.equal(physFrame.draft.dstIp, '203.0.113.88');

  const diffs = computePacketDiff(tunFrame, physFrame);
  assert.ok(diffs.some((d) => d.fieldId === 'l3.dstIp'), 'Diff must highlight Fake-IP -> Proxy Server Dst IP rewrite');
  assert.ok(diffs.some((d) => d.fieldName.includes('L2')), 'Diff must highlight Ethernet L2 encapsulation');
});

test('Dual-NIC ICS/NAT reverse hop rewrites SrcIP, TTL, and recalculates valid IPv4 checksum', () => {
  const cfg = {
    wifiEnabled: true,
    ethGatewayEnabled: false,
    staticRouteEnabled: false,
    icsEnabled: true,
  };
  const sim = simulateDualNicPacket('nas_to_internet', cfg);
  const ethHop = sim.hops.find((h) => h.nodeId === 'nic-eth')!;
  const wifiHop = sim.hops.find((h) => h.nodeId === 'nic-wifi')!;

  const beforeNat = buildDualNicHopPacket('nas_to_internet', ethHop, cfg);
  const afterNat = buildDualNicHopPacket('nas_to_internet', wifiHop, cfg);

  assert.equal(beforeNat.draft.srcIp, '192.168.50.10');
  assert.equal(afterNat.draft.srcIp, '192.168.1.105');
  assert.equal(afterNat.draft.ttl, 63);
  assert.equal(afterNat.ipv4ChecksumValid, true);
  assert.notEqual(beforeNat.ipv4ChecksumHex, afterNat.ipv4ChecksumHex);

  const diffs = computePacketDiff(beforeNat, afterNat);
  assert.ok(diffs.some((d) => d.fieldId === 'l3.srcIp'));
  assert.ok(diffs.some((d) => d.fieldId === 'l3.ttl'));
  assert.ok(diffs.some((d) => d.fieldId === 'l3.checksum'));
});

test('Interactive packet sandbox accurately evaluates corrupted checksum, TTL=0, Fake-IP, and anti-loop binding', () => {
  const dualCfg = { wifiEnabled: true, ethGatewayEnabled: false, staticRouteEnabled: true, icsEnabled: false };
  const clashCfg = {
    inboundMode: 'tun' as const,
    dnsMode: 'fake_ip' as const,
    geoipBeforeDomain: true,
    geoipNoResolve: false,
    allowLan: false,
  };

  const baseDraft: PacketDraft = {
    hasEthernet: false,
    srcMac: 'a4:83:e7:11:22:33',
    dstMac: 'c0:56:27:aa:bb:01',
    srcIp: '198.18.0.1',
    dstIp: '198.18.0.11',
    ttl: 64,
    protocol: 'TCP',
    srcPort: 53018,
    dstPort: 443,
    seqNum: 1000,
    ackNum: 1,
    tcpFlags: { syn: false, ack: true, psh: true, fin: false, rst: false },
    l7Type: 'TLS_CLIENT_HELLO',
    domain: 'google.com',
  };

  // 1. Corrupt checksum -> immediate silent drop
  const badCsum = evaluateMutatedPacket('clash', { ...baseDraft, corruptChecksum: true }, dualCfg, clashCfg);
  assert.equal(badCsum.frame.ipv4ChecksumValid, false);
  assert.equal(badCsum.severity, 'danger');
  assert.match(badCsum.headline, /校验和失败/);

  // 2. TTL=0 -> ICMP Time Exceeded
  const expired = evaluateMutatedPacket('dual-nic', { ...baseDraft, dstIp: '10.0.0.5', ttl: 0 }, dualCfg, clashCfg);
  assert.equal(expired.severity, 'danger');
  assert.match(expired.headline, /TTL = 0/);

  // 3. Fake-IP with GEOIP trap enabled -> triggers DNS leak warning
  const leak = evaluateMutatedPacket('clash', baseDraft, dualCfg, clashCfg);
  assert.equal(leak.clashRuleOutcome?.dnsLeakTriggered, true);
  assert.equal(leak.clashRuleOutcome?.fakeIpRestoredDomain, 'google.com');

  // 4. Anti-loop socket binding -> skips TUN routes and wins phys-default
  const antiLoop = evaluateMutatedPacket(
    'clash',
    { ...baseDraft, dstIp: '203.0.113.88', socketBoundToPhysNic: true },
    dualCfg,
    clashCfg
  );
  assert.equal(antiLoop.winningRoute?.id, 'phys-default');
  assert.match(antiLoop.headline, /防环路出站生效/);

  // 5. All fields lie strictly within encoded byte buffer bounds
  const frame = encodePacketFrame(baseDraft);
  for (const field of frame.fields) {
    assert.ok(field.byteStart >= 0 && field.byteStart + field.byteLength <= frame.bytes.length);
  }
});

test('2D Clash System Proxy Chrome origin hop uses 127.0.0.1:7890 HTTP CONNECT instead of TUN Fake-IP', () => {
  const sysCfg: ClashConfig = {
    inboundMode: 'system_proxy',
    dnsMode: 'fake_ip',
    geoipBeforeDomain: false,
    geoipNoResolve: true,
    allowLan: false,
  };
  const sim = simulateClashPacket('chrome_google', sysCfg, 1);
  const chromeHop = sim.hops.find((h) => h.nodeId === 'chrome');
  assert.ok(chromeHop, 'Expected chrome origin hop');
  const frame = buildClashHopPacket('chrome_google', chromeHop, sysCfg);
  assert.equal(frame.draft.dstIp, '127.0.0.1');
  assert.equal(frame.draft.dstPort, 7890);
  assert.equal(frame.draft.l7Type, 'HTTP_CONNECT');
  assert.ok(!frame.summary.includes('TUN'), `Loopback summary must not claim TUN: ${frame.summary}`);
});

test('formatByteAsCharToken formats printable ASCII, space, control chars, and binary bytes accurately', () => {
  const c = formatByteAsCharToken(0x43);
  assert.equal(c.label, 'C');
  assert.equal(c.kind, 'printable');

  const sp = formatByteAsCharToken(0x20);
  assert.equal(sp.label, '␣');
  assert.equal(sp.kind, 'space');

  const cr = formatByteAsCharToken(0x0d);
  assert.equal(cr.label, '\\r');
  assert.equal(cr.kind, 'control');

  const lf = formatByteAsCharToken(0x0a);
  assert.equal(lf.label, '\\n');
  assert.equal(lf.kind, 'control');

  const tab = formatByteAsCharToken(0x09);
  assert.equal(tab.label, '\\t');
  assert.equal(tab.kind, 'control');

  const zero = formatByteAsCharToken(0x00);
  assert.equal(zero.label, '·');
  assert.equal(zero.kind, 'binary');

  const high = formatByteAsCharToken(0xff);
  assert.equal(high.label, '·');
  assert.equal(high.kind, 'binary');
});

