import { describeLayers, handoff, unchangedReason } from './lifecycle3d/inspection/hopWalkthrough';
import { changedFields, groupJourney } from './lifecycle3d/inspection/journey';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build3DPacketLifecycle, getEncapsulatedByteSlice, DEVICES_3D, SCENARIOS_3D, type Device3DSpec } from './packetLifecycle3d';
import { diffHopBytes } from './lifecycle3d/inspection/hopByteDiff';
import { compareHopBytes, explainHop } from './lifecycle3d/inspection/hopLesson';
import type { ClashConfig, DualNicConfig } from './types';

const dual: DualNicConfig = {
  wifiEnabled: true, ethGatewayEnabled: false, staticRouteEnabled: false, icsEnabled: false,
};
const clash: ClashConfig = {
  inboundMode: 'system_proxy', dnsMode: 'fake_ip', geoipBeforeDomain: false,
  geoipNoResolve: true, allowLan: false,
};
const gemini = SCENARIOS_3D.jp_us_gemini_tun;
const devices: Record<string, Device3DSpec> = DEVICES_3D;

test('every built-in step has an explanation including tunnel variants', () => {
  for (const scenario of Object.values(SCENARIOS_3D)) {
    for (const multiOverlayTarget of ['ngrok', 'tailscale', 'public-gemini', 'lan-nas'] as const) {
      const { stages } = build3DPacketLifecycle(scenario.id, scenario.defaultIntervention, dual, clash, {
        multiOverlayTarget, tunEnabled: multiOverlayTarget === 'public-gemini',
        tailscaleDerpFallback: multiOverlayTarget === 'tailscale',
      });
      stages.forEach((stage, i) => {
        const lesson = explainHop(stage, stages[i - 1], devices[stage.deviceId]);
        for (const value of Object.values(lesson)) {
          assert.ok(value.trim().length > 0, stage.id);
          assert.doesNotMatch(value, /undefined|NaN/, stage.id);
        }
      });
    }
  }
});

test('the same stage shows different reasons for loopback and TUN routing', () => {
  for (const tunEnabled of [true, false]) {
    const { stages } = build3DPacketLifecycle(gemini.id, gemini.defaultIntervention, dual, clash, { tunEnabled });
    const i = stages.findIndex(s => s.id === 'pc-l3-route');
    const lesson = explainHop(stages[i], stages[i - 1], DEVICES_3D['pc-host']);
    assert.match(lesson.answer, tunEnabled ? /TUN/ : /127\.0\.0\.1/);
    assert.equal(compareHopBytes(stages[i], stages[i - 1]).delta, 20);
  }
});

test('equal lengths distinguish an unchanged switch frame from a NAT rewrite', () => {
  const { stages } = build3DPacketLifecycle(gemini.id, gemini.defaultIntervention, dual, clash);
  for (const id of ['lan-switch', 'home-router'] as const) {
    const i = stages.findIndex(s => s.deviceId === id);
    const diff = compareHopBytes(stages[i], stages[i - 1]);
    assert.equal(diff.delta, 0);
    assert.equal(diff.unchanged, id === 'lan-switch');
    const lesson = explainHop(stages[i], stages[i - 1], DEVICES_3D[id]);
    assert.match(lesson.answer, id === 'lan-switch' ? /二层/ : /映射/);
  }
});

test('a stopped flow explains the actual failure', () => {
  const { stages } = build3DPacketLifecycle(gemini.id, { ...gemini.defaultIntervention, ttl: 0 }, dual, clash);
  const end = stages[stages.length - 1];
  assert.ok(end.dropped && end.dropReason);
  assert.equal(explainHop(end, stages[stages.length - 2], DEVICES_3D['pc-host']).answer, end.dropReason);
});

test('adding and removing headers keeps the original payload aligned', () => {
  const { stages } = build3DPacketLifecycle(gemini.id, gemini.defaultIntervention, dual, clash, { tunEnabled: false });
  const diffAt = (i: number) => diffHopBytes(stages[i], stages[i - 1]);
  assert.ok(diffAt(0).current.every(b => b.kind === 'initial'));
  const tcp = diffAt(1);
  assert.equal(tcp.current.filter(b => b.kind === 'added').length, 20);
  assert.ok(tcp.current.slice(20).every(b => b.kind === 'same' && b.after!.offset === b.before!.offset + 20));
  const stripped = diffAt(stages.findIndex(s => s.id === 'pc-clash-inbound-l4'));
  assert.equal(stripped.removed.length, 20);
  assert.ok(stripped.removed.every(b => b.before?.layer === 'L3' && !b.after));
  assert.ok(stripped.current.every(b => b.kind === 'same'));
});

test('only actual changed bytes light up on routing, bridges and transparent firewalls preserve them', () => {
  const { stages } = build3DPacketLifecycle(gemini.id, gemini.defaultIntervention, dual, clash);
  const diffFor = (id: string) => {
    const i = stages.findIndex(s => s.deviceId === id);
    assert.ok(i > 0, id);
    return diffHopBytes(stages[i], stages[i - 1]).current;
  };
  for (const id of ['lan-switch', 'fiber-ont', 'olt-switch', 'dc-tor-switch', 'cloud-firewall']) {
    assert.ok(diffFor(id).every(b => b.kind === 'same'), id);
  }
  const nat = diffFor('home-router');
  assert.deepEqual([nat[22].before?.value, nat[22].after?.value], [64, 63]);
  assert.match(nat[22].reason, /减一/);
  assert.match(nat[24].reason, /校验和/);
  assert.match(nat[26].reason, /源地址转换/);
  const isp = diffFor('isp-gateway');
  assert.equal(isp[24].kind, 'changed');
  assert.equal(isp[25].kind, 'same');
});

test('IPv6 Hop Limit has the same per-byte comparison as TTL', () => {
  const v6 = SCENARIOS_3D.ipv6_direct_global;
  const { stages } = build3DPacketLifecycle(v6.id, v6.defaultIntervention, dual, clash);
  const i = stages.findIndex((s, n) => n > 0 && stages[n - 1].frame.draft.ttl === s.frame.draft.ttl + 1);
  assert.ok(i > 0);
  const diff = diffHopBytes(stages[i], stages[i - 1]);
  assert.ok(diff.current.some(b => b.after?.field?.id === 'l3.ttl' && b.kind === 'changed' && /减一/.test(b.reason)));
});

test('every visible byte in each scenario has one comparison and all removed positions are accounted for', () => {
  for (const scenario of Object.values(SCENARIOS_3D)) {
    const { stages } = build3DPacketLifecycle(scenario.id, scenario.defaultIntervention, dual, clash);
    stages.forEach((s, i) => {
      const { current, removed } = diffHopBytes(s, stages[i - 1]);
      const bytes = getEncapsulatedByteSlice(s).bytes;
      const prior = i ? getEncapsulatedByteSlice(stages[i - 1]).bytes : [];
      assert.deepEqual(current.map(b => b.after?.value), Array.from(bytes), s.id);
      assert.deepEqual([...current, ...removed].flatMap(b => b.before ? [b.before] : [])
        .sort((a, b) => a.offset - b.offset).map(b => b.value), Array.from(prior), s.id);
      for (const b of [...current, ...removed]) {
        assert.ok(b.reason?.trim(), s.id);
        if (b.before && b.after) assert.equal(b.kind === 'changed', b.before.value !== b.after.value);
      }
    });
  }
});

test('journey groups partition every scenario in path order, including repeated devices', () => {
  for (const scenario of Object.values(SCENARIOS_3D)) {
    const { stages } = build3DPacketLifecycle(scenario.id, scenario.defaultIntervention, dual, clash);
    const groups = groupJourney(stages, 'pc-host');
    assert.deepEqual(groups.flatMap(g => stages.slice(g.first, g.last + 1)), stages);
    for (const g of groups) assert.ok(g.first <= g.last && g.label.length);
  }
});

test('SNAT comparison rows link to the actual changed fields and transparent hops have no rows', () => {
  const { stages } = build3DPacketLifecycle(gemini.id, gemini.defaultIntervention, dual, clash, { tunEnabled: false });
  const router = stages.findIndex(s => s.deviceId === 'home-router');
  const diff = diffHopBytes(stages[router], stages[router - 1]);
  const rows = changedFields(diff);
  assert.deepEqual(rows.map(row => row.id), ['l3.srcIp', 'l3.ttl', 'l3.checksum', 'l2.srcMac', 'l2.dstMac']);
  assert.equal(rows[1].before, '64');
  assert.equal(rows[1].after, '63');
  assert.deepEqual(changedFields(diffHopBytes(stages[router+1], stages[router])), []);
  const group = groupJourney(stages, 'pc-host').find(g => g.label === '家庭网络');
  assert.equal(group?.last, router);
});

test('a direct path through a cloud firewall does not imply a proxy or ocean crossing', () => {
  const scenario = SCENARIOS_3D.clash_bili_direct;
  const { stages } = build3DPacketLifecycle(scenario.id, scenario.defaultIntervention, dual, clash);
  const labels = groupJourney(stages, 'pc-host').map(g => g.label);
  assert.ok(labels.includes('云防火墙'));
  assert.ok(!labels.includes('美国代理') && !labels.includes('跨洋链路'));
});

test('handoffs point to the actual next component, another device, or a terminal outcome', () => {
  const { stages } = build3DPacketLifecycle(gemini.id, gemini.defaultIntervention, dual, clash, { tunEnabled: false });
  const after = (i: number) => handoff(stages[i], stages[i + 1], devices[stages[i + 1]?.deviceId]);
  assert.match(after(0).title, /同一设备内.*TCP/);
  const i = stages.findIndex(s => s.deviceId === 'home-router');
  assert.match(after(i).title, /光猫/);
  assert.match(after(i).detail, /光纤/);
  assert.equal(after(stages.length - 1).kind, 'end');
  const dropped = build3DPacketLifecycle(gemini.id, { ...gemini.defaultIntervention, ttl: 0 }, dual, clash);
  assert.equal(handoff(dropped.stages[dropped.stages.length - 1]).kind, 'stop');
});

test('every changed field and added or removed layer explains the displayed bytes', () => {
  for (const scenario of Object.values(SCENARIOS_3D)) {
    const { stages } = build3DPacketLifecycle(scenario.id, scenario.defaultIntervention, dual, clash);
    stages.forEach((stage, i) => {
      const prev = stages[i-1];
      const next = stages[i+1];
      const diff = diffHopBytes(stage, prev);
      const notes = describeLayers(stage, prev, diff);
      const fields = changedFields(diff);
      const link = handoff(stage, next, next && devices[next.deviceId]);
      const reasons = [...notes, ...fields].map(item => item.reason);
      if (compareHopBytes(stage, prev).unchanged) reasons.push(unchangedReason(stage, devices[stage.deviceId]));
      assert.ok(reasons.length, stage.id);
      assert.equal(link.kind === 'next', Boolean(next), stage.id);
      for (const value of [link.title, link.detail, stage.operator, ...reasons]) {
        assert.ok(value.trim().length > 0, stage.id);
        assert.doesNotMatch(value, /undefined|NaN/, stage.id);
      }
    });
  }
});

test('the wired NAS interface chooses a source address without SNAT', () => {
  const scenario = SCENARIOS_3D.dual_nas_lan;
  const { stages } = build3DPacketLifecycle(scenario.id, scenario.defaultIntervention, dual, clash);
  const i = stages.findIndex(stage => stage.id === 'pc-l2-eth');
  const rows = changedFields(diffHopBytes(stages[i], stages[i-1]));
  assert.match(rows.find(row => row.id === 'l3.srcIp')!.reason, /有线网卡/);
});
