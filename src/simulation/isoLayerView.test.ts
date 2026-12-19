import test from 'node:test';
import assert from 'node:assert/strict';
import {
  build3DPacketLifecycle,
  DEVICES_3D,
  getByteProvenanceList,
  getEncapsulatedByteSlice,
  SCENARIOS_3D,
  type Device3DSpec,
} from './packetLifecycle3d';
import { createDefaultTopologyState } from './networkSandbox';
import type { ClashConfig, DualNicConfig } from './types';
import { buildIsoPacketSnapshot } from './lifecycle3d/inspection/isoLayerView';
import { buildHopActionStory } from './lifecycle3d/inspection/hopActionStory';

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

const DEV_MAP: Record<string, Device3DSpec> = { ...DEVICES_3D };

const defaultPlan = build3DPacketLifecycle(
  'jp_us_gemini_tun',
  SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
  DUAL_CFG,
  CLASH_CFG,
  { topology: createDefaultTopologyState() }
);

test('ISO/OSI engine always produces all 7 layers ordered L7 -> L1 with valid wire byte/bit totals', () => {
  for (let i = 0; i < defaultPlan.stages.length; i++) {
    const stage = defaultPlan.stages[i];
    const prev = i > 0 ? defaultPlan.stages[i - 1] : null;
    const dev = DEV_MAP[stage.deviceId];
    const snap = buildIsoPacketSnapshot(stage, prev, dev, 'antigravity');

    assert.equal(snap.layers.length, 7);
    assert.deepEqual(
      snap.layers.map((l) => l.code),
      ['L7', 'L6', 'L5', 'L4', 'L3', 'L2', 'L1']
    );
    assert.ok(snap.totalWireBytes > 0);
    assert.equal(snap.totalWireBits, snap.totalWireBytes * 8);
  }
});

test('ISO/OSI engine marks L4/L3/L2 absent at PC birth and detects Clash TUN Raw L3 (no L2 header)', () => {
  const birthStage = defaultPlan.stages[0];
  const birthSnap = buildIsoPacketSnapshot(birthStage, null, DEV_MAP[birthStage.deviceId], 'antigravity');
  const byCode = (snap: ReturnType<typeof buildIsoPacketSnapshot>, code: string) =>
    snap.layers.find((l) => l.code === code)!;

  assert.equal(byCode(birthSnap, 'L7').present, true);
  assert.equal(byCode(birthSnap, 'L7').status, 'encapsulating');
  assert.equal(byCode(birthSnap, 'L4').present, false);
  assert.equal(byCode(birthSnap, 'L3').present, false);
  assert.equal(byCode(birthSnap, 'L2').present, false);

  const tunIdx = defaultPlan.stages.findIndex((s) => s.shells.l3 && !s.frame.draft.hasEthernet);
  assert.ok(tunIdx > 0, 'Expected a Clash TUN raw L3 stage');
  const tunStage = defaultPlan.stages[tunIdx];
  const tunSnap = buildIsoPacketSnapshot(
    tunStage,
    defaultPlan.stages[tunIdx - 1],
    DEV_MAP[tunStage.deviceId],
    'antigravity'
  );
  assert.equal(tunSnap.isTunRawL3, true);
  assert.equal(byCode(tunSnap, 'L2').present, false);
  assert.equal(byCode(tunSnap, 'L2').isTunRawL3Skip, true);
  assert.equal(byCode(tunSnap, 'L2').statusLabel, 'TUN 无 L2 帧头');
  assert.equal(byCode(tunSnap, 'L3').present, true);

  // Encapsulated byte count visibly grows as each ISO layer wraps the packet (L7 -> L4 -> L3 -> L2)
  const l4Stage = defaultPlan.stages[1];
  const l4Snap = buildIsoPacketSnapshot(l4Stage, birthStage, DEV_MAP[l4Stage.deviceId], 'antigravity');
  const l2Idx = defaultPlan.stages.findIndex((s) => s.shells.l2 && s.frame.draft.hasEthernet);
  assert.ok(l2Idx > tunIdx);
  const l2Snap = buildIsoPacketSnapshot(
    defaultPlan.stages[l2Idx],
    defaultPlan.stages[l2Idx - 1],
    DEV_MAP[defaultPlan.stages[l2Idx].deviceId],
    'antigravity'
  );
  assert.ok(birthSnap.totalWireBytes < l4Snap.totalWireBytes, 'L4 wrap adds transport header bytes');
  assert.ok(l4Snap.totalWireBytes < tunSnap.totalWireBytes, 'L3 wrap adds IP header bytes');
  assert.ok(tunSnap.totalWireBytes < l2Snap.totalWireBytes, 'L2 wrap adds Ethernet header bytes');
});

test('ISO/OSI engine seals L3~L7 on an L2 Switch while keeping L1~L2 open', () => {
  const swIdx = defaultPlan.stages.findIndex((s) => DEV_MAP[s.deviceId]?.maxLayer === 'L2');
  assert.ok(swIdx > 0, 'Expected an L2 switch stage in default plan');
  const swStage = defaultPlan.stages[swIdx];
  const swSnap = buildIsoPacketSnapshot(
    swStage,
    defaultPlan.stages[swIdx - 1],
    DEV_MAP[swStage.deviceId],
    'antigravity'
  );
  assert.equal(swSnap.deviceMaxIsoRank, 2);
  for (const row of swSnap.layers) {
    if (row.number >= 3 && row.present) {
      assert.equal(row.deviceCanOpen, false);
      assert.equal(row.status, 'sealed');
    } else if (row.number <= 2 && row.present) {
      assert.equal(row.deviceCanOpen, true);
      assert.notEqual(row.status, 'sealed');
    }
  }
});

test('ISO/OSI engine seals L5~L7 on L1~L4 Firewall and marks L4 dropped on DENY', () => {
  const fwIdx = defaultPlan.stages.findIndex((s) => s.deviceId === 'home-firewall');
  assert.ok(fwIdx > 0, 'Expected home-firewall stage in default plan');
  const fwSnap = buildIsoPacketSnapshot(
    defaultPlan.stages[fwIdx],
    defaultPlan.stages[fwIdx - 1],
    DEVICES_3D['home-firewall'],
    'antigravity'
  );
  assert.equal(fwSnap.deviceMaxIsoRank, 4);
  assert.equal(fwSnap.layers.find((l) => l.code === 'L4')?.deviceCanOpen, true);
  assert.equal(fwSnap.layers.find((l) => l.code === 'L5')?.status, 'sealed');
  assert.equal(fwSnap.layers.find((l) => l.code === 'L7')?.status, 'sealed');

  const denyTopo = createDefaultTopologyState();
  denyTopo.deviceConfigs['home-firewall'] = {
    ...denyTopo.deviceConfigs['home-firewall'],
    firewallAction: 'DENY',
  };
  const denyPlan = build3DPacketLifecycle(
    'jp_us_gemini_tun',
    SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    DUAL_CFG,
    CLASH_CFG,
    { topology: denyTopo }
  );
  const droppedStage = denyPlan.stages[denyPlan.stages.length - 1];
  assert.equal(droppedStage.deviceId, 'home-firewall');
  assert.equal(droppedStage.dropped, true);

  const dropSnap = buildIsoPacketSnapshot(
    droppedStage,
    denyPlan.stages[denyPlan.stages.length - 2],
    DEVICES_3D['home-firewall'],
    'antigravity'
  );
  assert.equal(dropSnap.isDropped, true);
  assert.equal(dropSnap.flowDirection, 'dropped');
  assert.equal(dropSnap.layers.find((l) => l.code === 'L4')?.status, 'dropped');
});

test('ISO/OSI engine detects L3 TTL decrement and Src IP SNAT diffs at Home Router while sealing L4~L7', () => {
  const routerIdx = defaultPlan.stages.findIndex(
    (s) => s.deviceId === 'home-router' && s.activeLayer === 'L3'
  );
  assert.ok(routerIdx > 0, 'Expected home-router L3 stage');
  const rSnap = buildIsoPacketSnapshot(
    defaultPlan.stages[routerIdx],
    defaultPlan.stages[routerIdx - 1],
    DEVICES_3D['home-router'],
    'antigravity'
  );
  assert.equal(rSnap.deviceMaxIsoRank, 3);
  const l3Row = rSnap.layers.find((l) => l.code === 'L3')!;
  assert.equal(l3Row.status, 'modified');
  assert.ok(rSnap.diffsFromPrev.some((d) => d.layer === 'L3' && d.fieldLabel === 'TTL'));
  assert.ok(rSnap.diffsFromPrev.some((d) => d.layer === 'L3' && d.fieldLabel === '源 IP'));
  assert.equal(rSnap.layers.find((l) => l.code === 'L4')?.status, 'sealed');
  assert.equal(rSnap.layers.find((l) => l.code === 'L7')?.status, 'sealed');
});

test('ISO/OSI engine exposes real L1 binary bit-stream preview matching encapsulated bytes', () => {
  const wireIdx = defaultPlan.stages.findIndex((s) => s.shells.l2 && s.frame.draft.hasEthernet);
  assert.ok(wireIdx > 0, 'Expected an on-wire L2 stage');
  const wireStage = defaultPlan.stages[wireIdx];
  const snap = buildIsoPacketSnapshot(
    wireStage,
    defaultPlan.stages[wireIdx - 1],
    DEV_MAP[wireStage.deviceId],
    'antigravity'
  );
  const l1 = snap.layers.find((l) => l.code === 'L1')!;
  assert.ok(l1.l1BitsPreview && l1.l1BitsPreview.split(' ').length >= 4);
  const firstByteBinary = wireStage.frame.bytes[0].toString(2).padStart(8, '0');
  assert.equal(l1.l1BitsPreview.split(' ')[0], firstByteBinary);

  // At Hop 1 L7 birth, L1 preview must match L7 first byte, NOT unencapsulated IPv4 0x45!
  const birthStage = defaultPlan.stages[0];
  const birthSnap = buildIsoPacketSnapshot(birthStage, null, DEV_MAP[birthStage.deviceId], 'chrome');
  const birthEncap = getEncapsulatedByteSlice(birthStage);
  const birthL1 = birthSnap.layers.find((l) => l.code === 'L1')!;
  assert.equal(
    birthL1.l1BitsPreview?.split(' ')[0],
    birthEncap.bytes[0].toString(2).padStart(8, '0')
  );
});

test('ISO/OSI engine distinguishes System Proxy lo0 loopback (TUN OFF) from Clash TUN Raw L3', () => {
  const sysPlan = build3DPacketLifecycle(
    'jp_us_gemini_tun',
    SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    DUAL_CFG,
    { ...CLASH_CFG, inboundMode: 'system_proxy' },
    { topology: createDefaultTopologyState(), tunEnabled: false }
  );
  const hop1Snap = buildIsoPacketSnapshot(
    sysPlan.stages[0],
    null,
    DEV_MAP[sysPlan.stages[0].deviceId],
    'chrome'
  );
  assert.ok(hop1Snap.layers.find((l) => l.code === 'L5')!.summary.includes('7890'));

  const loStage = sysPlan.stages.find((s) => s.id === 'pc-l3-route')!;
  const loSnap = buildIsoPacketSnapshot(
    loStage,
    sysPlan.stages[loStage.index - 1],
    DEV_MAP[loStage.deviceId],
    'chrome'
  );
  assert.equal(loSnap.isTunRawL3, false);
  const l2Row = loSnap.layers.find((l) => l.code === 'L2')!;
  assert.equal(l2Row.statusLabel, 'lo0 回环免 MAC');
  const l7Row = loSnap.layers.find((l) => l.code === 'L7')!;
  assert.ok(l7Row.summary.includes('HTTP CONNECT'));

  // Hop 4 (Clash Core :7890 outbound socket) must NOT be mislabeled as TUN Raw L3
  const clashStage = sysPlan.stages.find((s) => s.id === 'pc-clash-tun-core')!;
  const clashSnap = buildIsoPacketSnapshot(
    clashStage,
    sysPlan.stages[clashStage.index - 1],
    DEV_MAP[clashStage.deviceId],
    'chrome'
  );
  assert.equal(clashSnap.isTunRawL3, false);
  assert.equal(clashSnap.layers.find((l) => l.code === 'L2')!.statusLabel, '尚未封装');
  const l6Diff = clashSnap.diffsFromPrev.find((d) => d.layer === 'L6');
  assert.ok(l6Diff && l6Diff.before.includes('HTTP CONNECT') && l6Diff.after.includes('AEAD'));
});

test('Progressive byte encapsulation exposes ONLY L7 bytes at Hop 1, L4+L7 at Hop 2, L3+L4+L7 at Hop 3, and full L2 frame at Hop 5', () => {
  const sysPlan = build3DPacketLifecycle(
    'jp_us_gemini_tun',
    SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    DUAL_CFG,
    { ...CLASH_CFG, inboundMode: 'system_proxy' },
    { topology: createDefaultTopologyState(), tunEnabled: false }
  );

  // Hop 1: Chrome L7 birth — ONLY L7 bytes (67B), NO L4/L3/L2 headers yet!
  const hop1 = sysPlan.stages[0];
  const encap1 = getEncapsulatedByteSlice(hop1);
  const prov1 = getByteProvenanceList(hop1, 'chrome');
  assert.equal(encap1.presentLayers.L7, true);
  assert.equal(encap1.presentLayers.L4, false);
  assert.equal(encap1.presentLayers.L3, false);
  assert.equal(encap1.presentLayers.L2, false);
  assert.equal(encap1.bytes.length, 67);
  assert.equal(encap1.bytes[0], 0x43); // 'C' of CONNECT
  assert.ok(prov1.every((p) => p.layer === 'L7'), 'Hop 1 provenance must not contain L3/L4/L2 fields');
  assert.equal(prov1[0].byteStart, 0);

  // Hop 2: OS TCP stack — L4 (20B) + L7 (67B) = 87B, still NO L3 IPv4!
  const hop2 = sysPlan.stages[1];
  const encap2 = getEncapsulatedByteSlice(hop2);
  const prov2 = getByteProvenanceList(hop2, 'chrome');
  assert.equal(encap2.presentLayers.L4, true);
  assert.equal(encap2.presentLayers.L3, false);
  assert.equal(encap2.bytes.length, 87);
  assert.ok(prov2.some((p) => p.layer === 'L4'));
  assert.ok(prov2.every((p) => p.layer !== 'L3' && p.layer !== 'L2'));
  assert.equal(prov2[0].byteStart, 0);

  // Hop 3: OS IPv4 loopback lo0 — L3 (20B) + L4 (20B) + L7 (67B) = 107B, starts with 0x45, labeled lo0 (not TUN!)
  const hop3 = sysPlan.stages[2];
  const encap3 = getEncapsulatedByteSlice(hop3);
  const prov3 = getByteProvenanceList(hop3, 'chrome');
  assert.equal(encap3.presentLayers.L3, true);
  assert.equal(encap3.presentLayers.L2, false);
  assert.equal(encap3.bytes.length, 107);
  assert.equal(encap3.bytes[0], 0x45);
  const verIhl3 = prov3.find((p) => p.id === 'l3.verIhl')!;
  assert.ok(verIhl3.stampBadge.includes('lo0'));

  // Hop 5: Physical NIC — L2 (14B) + L3 (20B) + L4 (20B) + L7 AEAD (47B) = 101B
  const hop5 = sysPlan.stages.find((s) => s.id === 'pc-l2-wifi')!;
  const encap5 = getEncapsulatedByteSlice(hop5);
  assert.equal(encap5.presentLayers.L2, true);
  assert.equal(encap5.sliceStart, 0);
  assert.equal(encap5.bytes.length, hop5.frame.bytes.length);
});

test('All 11 scenarios maintain strict L7-only birth, decapsulated L7 delivery, and exact byte-length parity', () => {
  for (const [id, meta] of Object.entries(SCENARIOS_3D)) {
    const plan = build3DPacketLifecycle(
      id as keyof typeof SCENARIOS_3D,
      meta.defaultIntervention,
      DUAL_CFG,
      { ...CLASH_CFG, inboundMode: 'system_proxy' },
      { topology: createDefaultTopologyState(), tunEnabled: id === 'multi_overlay_all_on' }
    );
    const first = plan.stages[0];
    assert.equal(first.shells.l7, true, `${id} hop 1 must have L7`);
    assert.equal(first.shells.l4, false, `${id} hop 1 must NOT have premature L4`);
    assert.equal(first.shells.l3, false, `${id} hop 1 must NOT have premature L3`);
    assert.equal(first.shells.l2, false, `${id} hop 1 must NOT have premature L2`);

    const last = plan.stages[plan.stages.length - 1];
    if (last.activeLayer === 'L7' && !last.dropped) {
      assert.equal(last.shells.l4, false, `${id} final L7 must strip L4`);
      assert.equal(last.shells.l3, false, `${id} final L7 must strip L3`);
      assert.equal(last.shells.l2, false, `${id} final L7 must strip L2`);
      const lastSnap = buildIsoPacketSnapshot(
        last,
        plan.stages[plan.stages.length - 2],
        DEV_MAP[last.deviceId],
        meta.defaultIntervention.sourceApp
      );
      assert.equal(lastSnap.flowDirection, 'decapsulate', `${id} final L7 must be decapsulate`);
      assert.equal(lastSnap.layers.find((l) => l.code === 'L2')!.statusLabel, '已拆封剥离');
      assert.equal(lastSnap.layers.find((l) => l.code === 'L3')!.statusLabel, '已拆封剥离');
      assert.equal(lastSnap.layers.find((l) => l.code === 'L4')!.statusLabel, '已拆封剥离');
    }

    for (let i = 0; i < plan.stages.length; i++) {
      const s = plan.stages[i];
      const enc = getEncapsulatedByteSlice(s);
      const snap = buildIsoPacketSnapshot(
        s,
        i > 0 ? plan.stages[i - 1] : null,
        DEV_MAP[s.deviceId],
        meta.defaultIntervention.sourceApp
      );
      assert.equal(
        enc.bytes.length,
        snap.totalWireBytes,
        `${id} hop ${i + 1} (${s.id}) encapsulated bytes must equal ISO totalWireBytes`
      );
      assert.equal(
        s.shells.l2,
        s.frame.draft.hasEthernet,
        `${id} hop ${i + 1} (${s.id}) shells.l2 must match frame.draft.hasEthernet`
      );
      if (snap.flowDirection === 'decapsulate') {
        for (const row of snap.layers) {
          assert.ok(
            !row.statusLabel.includes('尚未封装'),
            `${id} hop ${i + 1} (${s.id}) decapsulate row ${row.code} must not say 尚未封装`
          );
        }
      }
    }
  }
});

test('Non-Clash scenarios (Tailscale, FRP, ngrok, Dual-NIC, DNS, CGNAT) never leak Clash/US-Proxy labels and populate real byte offsets', () => {
  const nonClashIds = [
    'tailscale_mesh_p2p',
    'nat_traversal_frp',
    'ngrok_reverse_tunnel',
    'dual_nas_lan',
    'dual_baidu_wifi',
    'dns_query_flow',
    'nat_cgnat_pat',
    'ipv6_direct_global',
  ] as const;

  for (const id of nonClashIds) {
    const meta = SCENARIOS_3D[id];
    const plan = build3DPacketLifecycle(
      id,
      meta.defaultIntervention,
      DUAL_CFG,
      { ...CLASH_CFG, inboundMode: 'system_proxy' },
      { topology: createDefaultTopologyState(), tunEnabled: false }
    );

    if (id === 'nat_cgnat_pat') {
      const l3Stage = plan.stages.find((s) => s.id === 'cgnat-pc-l3')!;
      const l2Stage = plan.stages.find((s) => s.id === 'cgnat-pc-l2')!;
      assert.equal(l3Stage.shells.l2, false, 'cgnat-pc-l3 must not prematurely carry L2');
      assert.equal(l2Stage.shells.l2, true, 'cgnat-pc-l2 must add L2 Ethernet header');
    }

    for (let i = 0; i < plan.stages.length; i++) {
      const s = plan.stages[i];
      const prov = getByteProvenanceList(s, meta.defaultIntervention.sourceApp);
      const snap = buildIsoPacketSnapshot(
        s,
        i > 0 ? plan.stages[i - 1] : null,
        DEV_MAP[s.deviceId],
        meta.defaultIntervention.sourceApp
      );

      for (const p of prov) {
        assert.ok(
          !p.stampedBy.includes('Clash') && !p.stampBadge.includes('Clash') && !p.purpose.includes('Clash'),
          `${id} hop ${i + 1} (${s.id}) provenance ${p.id} must not leak Clash text: ${p.stampBadge} / ${p.stampedBy}`
        );
        if (id === 'ngrok_reverse_tunnel' || id === 'nat_traversal_frp') {
          assert.ok(
            !p.stampBadge.includes('美代理') && !p.stampedBy.includes('美国代理'),
            `${id} hop ${i + 1} (${s.id}) provenance ${p.id} must not claim US proxy: ${p.stampBadge}`
          );
        }
      }

      // Check ISO layer L6/L7 do not leak Clash AEAD into non-Clash tunnels
      const l6 = snap.layers.find((l) => l.code === 'L6')!;
      const l7 = snap.layers.find((l) => l.code === 'L7')!;
      assert.ok(!l6.summary.includes('Clash'), `${id} ${s.id} L6 summary leaked Clash: ${l6.summary}`);
      assert.ok(
        !l7.fields.some((f) => f.value.includes('Clash')),
        `${id} ${s.id} L7 fields leaked Clash`
      );

      // Verify dot-notation field byteStart lookup is populated on present L3 layers
      const l3 = snap.layers.find((l) => l.code === 'L3')!;
      if (l3.present) {
        const srcField = l3.fields.find((f) => f.id === 'iso-l3-src-ip')!;
        const isV6 = s.frame.draft.ipVersion === 6 || s.frame.draft.srcIp.includes(':');
        assert.equal(typeof srcField.byteStart, 'number', `${id} ${s.id} L3 srcIp must have numeric byteStart`);
        assert.equal(srcField.byteLength, isV6 ? 16 : 4);
      }
    }
  }
});

test('buildHopActionStory produces clear actor, action, and diffs for every hop across all 11 scenarios', () => {
  // 1. Default Gemini System Proxy: verify Hop 1 -> Hop 2 -> Hop 3 -> Hop 4 (major rewrite) -> proxy-relay -> final decap
  const sysPlan = build3DPacketLifecycle(
    'jp_us_gemini_tun',
    SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    DUAL_CFG,
    { ...CLASH_CFG, inboundMode: 'system_proxy' },
    { topology: createDefaultTopologyState(), tunEnabled: false }
  );

  const stories = sysPlan.stages.map((s, i) =>
    buildHopActionStory(
      s,
      i > 0 ? sysPlan.stages[i - 1] : null,
      DEV_MAP[s.deviceId],
      getByteProvenanceList(s, 'chrome'),
      'chrome'
    )
  );

  // Hop 1: Chrome origin create
  assert.equal(stories[0].category, 'origin_create');
  assert.ok(stories[0].actor.includes('Chrome'));

  // Hop 2: OS TCP stack adds 20B L4
  assert.equal(stories[1].category, 'layer_encap');
  assert.ok(stories[1].changes.some((c) => c.id === 'l4-added'));
  assert.ok(stories[1].asciiTip && stories[1].asciiTip.includes('·'));

  // Hop 3: OS loopback adds 20B L3 IPv4 (127.0.0.1) and prepares U-turn upward
  assert.equal(stories[2].category, 'layer_encap');
  assert.ok(stories[2].actor.includes('lo0'));
  assert.ok(stories[2].changes.some((c) => c.id === 'l3-added'));
  assert.equal(sysPlan.stages[2].connectionLeg, 1);

  // Hop 4 (pc-clash-inbound-l4): Connection 1 turns UP -> L4, strips 20B L3 IP (107B -> 87B)
  assert.equal(sysPlan.stages[3].id, 'pc-clash-inbound-l4');
  assert.equal(sysPlan.stages[3].activeLayer, 'L4');
  assert.equal(getEncapsulatedByteSlice(sysPlan.stages[3]).bytes.length, 87);
  assert.equal(stories[3].category, 'decap_deliver');
  assert.ok(stories[3].whatHappened.includes('127.0.0.1'));
  assert.ok(stories[3].changes.some((c) => c.id === 'l3-stripped'));

  // Hop 5 (pc-clash-inbound-l7): Connection 1 ends at L7 Clash, strips 20B L4 TCP (87B -> 67B plaintext)
  assert.equal(sysPlan.stages[4].id, 'pc-clash-inbound-l7');
  assert.equal(sysPlan.stages[4].activeLayer, 'L7');
  assert.equal(getEncapsulatedByteSlice(sysPlan.stages[4]).bytes.length, 67);
  assert.equal(stories[4].category, 'decap_deliver');
  assert.ok(stories[4].changes.some((c) => c.id === 'l4-stripped'));

  // Hop 6 (pc-clash-tun-core): Connection 2 starts at L7 Clash, pure 47B AEAD ciphertext (NO premature L3/L4!)
  assert.equal(sysPlan.stages[5].id, 'pc-clash-tun-core');
  assert.equal(sysPlan.stages[5].activeLayer, 'L7');
  assert.equal(sysPlan.stages[5].connectionLeg, 2);
  assert.equal(getEncapsulatedByteSlice(sysPlan.stages[5]).bytes.length, 47);
  assert.equal(stories[5].category, 'proxy_rebuild');
  assert.equal(stories[5].isMajorRewrite, true);
  assert.ok(stories[5].whatHappened.includes('AEAD'));
  assert.ok(stories[5].changes.some((c) => c.id === 'l7-payload'));

  // Hop 7 (pc-clash-out-l4): Connection 2 adds brand-new 20B L4 TCP (:outbound -> :443, 47B -> 67B)
  assert.equal(sysPlan.stages[6].id, 'pc-clash-out-l4');
  assert.equal(sysPlan.stages[6].activeLayer, 'L4');
  assert.equal(getEncapsulatedByteSlice(sysPlan.stages[6]).bytes.length, 67);
  assert.equal(stories[6].category, 'layer_encap');
  assert.ok(stories[6].changes.some((c) => c.id === 'l4-added'));

  // Hop 8 (pc-clash-out-l3): Connection 2 adds brand-new 20B L3 IPv4 (192.168.1.105 -> 45.77.120.88, 67B -> 87B)
  assert.equal(sysPlan.stages[7].id, 'pc-clash-out-l3');
  assert.equal(sysPlan.stages[7].activeLayer, 'L3');
  assert.equal(getEncapsulatedByteSlice(sysPlan.stages[7]).bytes.length, 87);
  assert.equal(stories[7].category, 'layer_encap');
  assert.ok(stories[7].changes.some((c) => c.id === 'l3-added'));

  // Hop 9 (pc-l2-wifi): Physical NIC adds 14B L2 MAC (87B -> 101B)
  assert.equal(sysPlan.stages[8].id, 'pc-l2-wifi');
  assert.equal(getEncapsulatedByteSlice(sysPlan.stages[8]).bytes.length, 101);

  // Final hop: Pure L7 decapsulation delivery
  const finalStory = stories[stories.length - 1];
  assert.equal(finalStory.category, 'decap_deliver');
  assert.equal(finalStory.isMajorRewrite, true);

  // 2. Every hop across all 11 scenarios has non-empty actor/badge/whatHappened and zero Clash leaks in non-Clash scenarios
  const nonClashScenarios = new Set([
    'tailscale_mesh_p2p',
    'nat_traversal_frp',
    'ngrok_reverse_tunnel',
    'dual_nas_lan',
    'dual_baidu_wifi',
    'dns_query_flow',
    'nat_cgnat_pat',
    'ipv6_direct_global',
  ]);
  for (const spec of Object.values(SCENARIOS_3D)) {
    const plan = build3DPacketLifecycle(
      spec.id,
      spec.defaultIntervention,
      DUAL_CFG,
      CLASH_CFG,
      { topology: createDefaultTopologyState(), tunEnabled: false }
    );
    for (let i = 0; i < plan.stages.length; i++) {
      const s = plan.stages[i];
      const story = buildHopActionStory(
        s,
        i > 0 ? plan.stages[i - 1] : null,
        DEV_MAP[s.deviceId],
        getByteProvenanceList(s, spec.defaultIntervention.sourceApp),
        spec.defaultIntervention.sourceApp
      );
      assert.ok(story.actor.length > 0, `${spec.id} hop ${i + 1} missing actor`);
      assert.ok(story.actionBadge.length > 0, `${spec.id} hop ${i + 1} missing actionBadge`);
      assert.ok(story.whatHappened.length > 10, `${spec.id} hop ${i + 1} missing whatHappened`);
      if (nonClashScenarios.has(spec.id)) {
        assert.ok(
          !story.actor.includes('Clash') && !story.whatHappened.includes('Clash'),
          `${spec.id} hop ${i + 1} (${s.id}) leaked Clash in hopStory: ${story.actor} / ${story.whatHappened}`
        );
      }
    }
  }
});

