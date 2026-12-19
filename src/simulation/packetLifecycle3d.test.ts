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
import {
  BUILTIN_DEVICE_GEO,
  getGlobeSurfaceFrame,
  GLOBE_RADIUS,
  isPointOnLand,
  sampleGlobeArcPoint,
} from './globeMath';
import {
  getDeviceInteriorPos,
  getDeviceSpaceId,
  getDevicesInSpace,
  getInterSpaceLinks,
  getSpaceGlobeWorldPos,
  GLOBE_SPACE_LIST,
} from './globeSpaces';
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

test('IPv6 overrides a selected NAT flow and a later IPv4 drop has no leftover links', () => {
  const nat = SCENARIOS_3D.nat_cgnat_pat;
  const v6 = build3DPacketLifecycle(
    nat.id,
    { ...nat.defaultIntervention, dstIp: '2001:db8::1' },
    DUAL_CFG,
    CLASH_CFG
  );
  assert.ok(v6.activeLinks.length > 0);
  for (const { frame } of v6.stages) {
    const ipOffset = frame.draft.hasEthernet ? 14 : 0;
    assert.equal(frame.bytes[ipOffset] >>> 4, 6);
    assert.equal(frame.draft.dstIp, '2001:db8::1');
  }

  const dns = SCENARIOS_3D.dns_query_flow;
  const dropped = build3DPacketLifecycle(
    dns.id,
    { ...dns.defaultIntervention, ttl: 0 },
    DUAL_CFG,
    CLASH_CFG
  );
  assert.deepEqual(dropped.stages.map((s) => s.id), ['pc-l7-birth', 'pc-l4-encap', 'pc-l3-drop']);
  assert.deepEqual(dropped.activeLinks, []);
  assert.ok(v6.activeLinks.length > 0);
});

test('18-device registry strictly enforces real OSI/TCP-IP layer boundaries (including L2 switches and L1~L4 firewalls)', () => {
  for (const l2Dev of [
    'wifi-ap',
    'desk-switch',
    'lan-switch',
    'fiber-ont',
    'olt-switch',
    'dc-tor-switch',
  ] as const) {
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

  for (const fwDev of ['home-firewall', 'cloud-firewall'] as const) {
    assert.deepEqual(
      DEVICES_3D[fwDev].supportedLayers.map((l) => l.layer),
      ['L1', 'L2', 'L3', 'L4']
    );
    assert.equal(DEVICES_3D[fwDev].maxLayer, 'L4');
    assert.equal(DEVICES_3D[fwDev].category, 'firewall');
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

test('Default Gemini scenario (Chrome + Clash System Proxy :7890, TUN OFF) -> Multi-Hop Tokyo FTTH -> US Proxy -> Gemini, and TUN ON uses clash-tun', () => {
  const base = SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention;
  assert.equal(base.sourceApp, 'chrome');

  // 1) Default launch: TUN OFF (System Proxy :7890) with Chrome browser
  const sysProxyCfg: ClashConfig = { ...CLASH_CFG, inboundMode: 'system_proxy' };
  const sysPlan = build3DPacketLifecycle('jp_us_gemini_tun', base, DUAL_CFG, sysProxyCfg);
  const sysDevices = sysPlan.stages.map((s) => s.deviceId);
  for (const expectedHop of [
    'pc-host',
    'wifi-ap',
    'lan-switch',
    'home-firewall',
    'home-router',
    'fiber-ont',
    'olt-switch',
    'isp-gateway',
    'jp-ixp',
    'us-ixp',
    'dc-tor-switch',
    'proxy-server',
    'cloud-firewall',
    'cdn-edge',
    'public-server',
  ]) {
    assert.ok(sysDevices.includes(expectedHop), `Expected multi-hop visit to ${expectedHop}`);
  }
  assert.equal(sysPlan.stages[0].activeSoftware, 'chrome');
  assert.equal(sysPlan.stages[0].frame.draft.l7Type, 'HTTP_CONNECT');
  assert.equal(sysPlan.stages[0].frame.draft.dstPort, 7890);
  assert.equal(sysPlan.stages[0].frame.draft.dstIp, '127.0.0.1');
  const sysL3 = sysPlan.stages.find((s) => s.id === 'pc-l3-route')!;
  assert.equal(sysL3.activeSoftware, 'os-kernel');
  const sysClash = sysPlan.stages.find((s) => s.id === 'pc-clash-tun-core')!;
  assert.equal(sysClash.activeSoftware, 'clash');
  assert.equal(sysClash.frame.draft.dstIp, '45.77.120.88');
  assert.equal(sysClash.frame.draft.l7Type, 'PROXY_ENCRYPTED');

  // 2) TUN ON mode: uses Clash TUN (utun99) + Fake-IP
  const plan = build3DPacketLifecycle('jp_us_gemini_tun', base, DUAL_CFG, CLASH_CFG);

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

  // Verify Chrome, Clash TUN, and Clash software processes appear inside pc-host when TUN is enabled
  const birthStage = plan.stages[0];
  assert.equal(birthStage.activeSoftware, 'chrome');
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
  const birthProv = getByteProvenanceList(birthStage, 'chrome');
  const l7Birth = birthProv.find((p) => p.layer === 'L7')!;
  assert.ok(l7Birth.stampedBy.includes('Chrome'));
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

test('LAN NAS scenario flows PC -> Desk Switch -> L2 Core Switch (TTL stays 64) -> Home NAS', () => {
  const base = SCENARIOS_3D.dual_nas_lan.defaultIntervention;
  const plan = build3DPacketLifecycle('dual_nas_lan', base, DUAL_CFG, CLASH_CFG);

  const deskSwitchStage = plan.stages.find((s) => s.deviceId === 'desk-switch')!;
  assert.ok(deskSwitchStage, 'Wired PC -> NAS traffic must traverse desk-switch');
  assert.equal(deskSwitchStage.activeLayer, 'L2');
  assert.equal(deskSwitchStage.frame.draft.ttl, 64);

  const switchStage = plan.stages.find((s) => s.deviceId === 'lan-switch')!;
  assert.equal(switchStage.activeLayer, 'L2');
  assert.equal(switchStage.frame.draft.ttl, 64);

  const nasStage = plan.stages[plan.stages.length - 1];
  assert.equal(nasStage.deviceId, 'lan-nas');
  assert.equal(nasStage.frame.draft.ttl, 64);
});

test('Stateful Firewalls (home-firewall, cloud-firewall, custom-firewall) inspect L4 without TTL decrement and enforce DENY drops', () => {
  // 1. Deny on home-firewall -> drops cleanly at home-firewall L4 before reaching home-router
  const topoHomeDeny = createDefaultTopologyState();
  topoHomeDeny.deviceConfigs['home-firewall'] = {
    ...topoHomeDeny.deviceConfigs['home-firewall'],
    firewallAction: 'DENY',
  };
  const homeDropPlan = build3DPacketLifecycle(
    'jp_us_gemini_tun',
    SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    DUAL_CFG,
    CLASH_CFG,
    { topology: topoHomeDeny }
  );
  const lastHome = homeDropPlan.stages[homeDropPlan.stages.length - 1];
  assert.equal(lastHome.deviceId, 'home-firewall');
  assert.equal(lastHome.activeLayer, 'L4');
  assert.equal(lastHome.dropped, true);
  assert.equal(lastHome.tone, 'rose');
  assert.equal(
    homeDropPlan.stages.some((s) => s.deviceId === 'home-router'),
    false,
    'Packet dropped at home-firewall must never reach home-router'
  );

  // Verify terminal ping/curl also reflects FIREWALL DROP
  const pingDrop = executePcTerminalCommand('ping gemini.google.com', {
    sourceDeviceId: 'pc-host',
    sourceIp: '192.168.1.105',
    tunEnabled: true,
    fakeIpEnabled: true,
    cdnCacheHit: true,
    clashRules: DEFAULT_PC_CLASH_RULES,
    topology: topoHomeDeny,
    allDevices: DEVICES_3D,
  });
  assert.ok(pingDrop.lines.some((l) => l.includes('FIREWALL DROP')));

  // 2. Deny on cloud-firewall -> passes proxy-server, drops cleanly at cloud-firewall L4 before cdn-edge
  const topoCloudDeny = createDefaultTopologyState();
  topoCloudDeny.deviceConfigs['cloud-firewall'] = {
    ...topoCloudDeny.deviceConfigs['cloud-firewall'],
    firewallAction: 'DENY',
  };
  const cloudDropPlan = build3DPacketLifecycle(
    'jp_us_gemini_tun',
    SCENARIOS_3D.jp_us_gemini_tun.defaultIntervention,
    DUAL_CFG,
    CLASH_CFG,
    { topology: topoCloudDeny }
  );
  assert.ok(cloudDropPlan.stages.some((s) => s.deviceId === 'proxy-server'));
  const lastCloud = cloudDropPlan.stages[cloudDropPlan.stages.length - 1];
  assert.equal(lastCloud.deviceId, 'cloud-firewall');
  assert.equal(lastCloud.activeLayer, 'L4');
  assert.equal(lastCloud.dropped, true);
  assert.equal(cloudDropPlan.stages.some((s) => s.deviceId === 'cdn-edge'), false);

  // 3. Custom firewall generator creates valid L1~L4 hardware mapped to Tokyo Apartment
  const { spec: customFw, defaultConfig } = createCustomDeviceSpec('firewall', DEVICES_3D);
  assert.equal(customFw.category, 'firewall');
  assert.equal(customFw.maxLayer, 'L4');
  assert.deepEqual(
    customFw.supportedLayers.map((l) => l.layer),
    ['L1', 'L2', 'L3', 'L4']
  );
  assert.equal(defaultConfig.firewallAction, 'ALLOW');
  assert.equal(getDeviceSpaceId(customFw.id), 'tokyo-apartment');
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

test('3D Earth Globe coordinates sit strictly on sphere with non-overlapping devices and elevated Pacific arc', () => {
  const entries = Object.entries(BUILTIN_DEVICE_GEO);
  assert.equal(entries.length, 18);

  const positions: Array<[string, [number, number, number]]> = [];
  for (const [id, geo] of entries) {
    const frame = getGlobeSurfaceFrame(geo.lat, geo.lon);
    const r = Math.hypot(...frame.position);
    assert.ok(Math.abs(r - GLOBE_RADIUS) < 1e-6, `${id} must sit on globe surface`);
    // Verify east · up == 0 and unit length
    const dotEU =
      frame.east[0] * frame.up[0] + frame.east[1] * frame.up[1] + frame.east[2] * frame.up[2];
    assert.ok(Math.abs(dotEU) < 1e-6, `${id} surface frame must be orthogonal`);
    positions.push([id, frame.position]);
  }

  // Ensure no two built-in devices collide on the globe
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      const [idA, pA] = positions[i];
      const [idB, pB] = positions[j];
      const d = Math.hypot(pA[0] - pB[0], pA[1] - pB[1], pA[2] - pB[2]);
      assert.ok(d >= 2.2, `Devices ${idA} and ${idB} too close on globe: ${d.toFixed(2)}`);
    }
  }

  // Verify trans-Pacific submarine arc rises cleanly ABOVE the Earth sphere surface
  const jpPos = getGlobeSurfaceFrame(BUILTIN_DEVICE_GEO['jp-ixp'].lat, BUILTIN_DEVICE_GEO['jp-ixp'].lon).position;
  const usPos = getGlobeSurfaceFrame(BUILTIN_DEVICE_GEO['us-ixp'].lat, BUILTIN_DEVICE_GEO['us-ixp'].lon).position;
  const mid = sampleGlobeArcPoint(jpPos, usPos, 0.5, 2.55);
  const midR = Math.hypot(...mid);
  assert.ok(midR > GLOBE_RADIUS + 2.4, `Pacific arc midpoint must float above globe (got ${midR.toFixed(2)})`);
});

test('Hierarchical Globe Spaces partition all 18 devices cleanly with non-overlapping buildings, interiors, and live inter-building links', () => {
  assert.equal(GLOBE_SPACE_LIST.length, 6);

  // Every built-in device belongs to exactly one room/building
  const covered = new Set<string>();
  for (const space of GLOBE_SPACE_LIST) {
    const devs = getDevicesInSpace(space.id, DEVICES_3D);
    assert.ok(devs.length >= 1, `Space ${space.id} must hold at least 1 device`);
    for (const d of devs) {
      assert.equal(covered.has(d.id), false, `Device ${d.id} must not be duplicated across spaces`);
      covered.add(d.id);
    }

    // Verify zero interior floor overlap among devices inside the same room
    for (let i = 0; i < devs.length; i++) {
      for (let j = i + 1; j < devs.length; j++) {
        const [xA, zA] = getDeviceInteriorPos(devs[i].id, DEVICES_3D);
        const [xB, zB] = getDeviceInteriorPos(devs[j].id, DEVICES_3D);
        const dist = Math.hypot(xA - xB, zA - zB);
        assert.ok(
          dist >= 2.6,
          `Interior devices ${devs[i].id} and ${devs[j].id} in ${space.id} too close: ${dist.toFixed(2)}`
        );
      }
    }
  }
  assert.equal(covered.size, Object.keys(DEVICES_3D).length);

  // Verify ALL 6 architectural buildings sit strictly ON LAND inside the rendered continent polygons!
  for (const s of GLOBE_SPACE_LIST) {
    assert.equal(
      isPointOnLand(s.geo.lat, s.geo.lon),
      true,
      `Building ${s.id} (${s.geo.lat}, ${s.geo.lon}) must sit strictly ON LAND, not in the ocean!`
    );
  }

  // Verify the 6 compactly scaled buildings on the Earth Globe do not collide (plinth diameter ~1.10)
  const buildingWorldPos = GLOBE_SPACE_LIST.map((s) => ({
    id: s.id,
    pos: getSpaceGlobeWorldPos(s.id, 0),
  }));
  for (let i = 0; i < buildingWorldPos.length; i++) {
    for (let j = i + 1; j < buildingWorldPos.length; j++) {
      const a = buildingWorldPos[i];
      const b = buildingWorldPos[j];
      const d = Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]);
      assert.ok(d >= 1.5, `Buildings ${a.id} and ${b.id} too close on globe: ${d.toFixed(2)}`);
    }
  }

  // Verify custom user-added devices automatically map to Tokyo Apartment room
  const { spec: customSwitch } = createCustomDeviceSpec('switch', DEVICES_3D);
  assert.equal(getDeviceSpaceId(customSwitch.id), 'tokyo-apartment');

  // Verify inter-building globe links reflect real physical cables (and vanish when unplugged!)
  const topo = createDefaultTopologyState();
  const linksBefore = getInterSpaceLinks(topo.cables, []);
  assert.ok(
    linksBefore.some(
      (l) =>
        (l.fromSpace === 'tokyo-apartment' && l.toSpace === 'tokyo-telecom-corridor') ||
        (l.toSpace === 'tokyo-apartment' && l.fromSpace === 'tokyo-telecom-corridor')
    )
  );
  assert.ok(
    linksBefore.some((l) => l.medium === 'submarine'),
    'Trans-Pacific submarine link must appear between Chiba Landing Station and LA IXP'
  );

  const unpluggedCables = topo.cables.filter((c) => c.id !== 'c-ont-isp');
  const linksAfter = getInterSpaceLinks(unpluggedCables, []);
  assert.equal(
    linksAfter.some(
      (l) =>
        (l.fromSpace === 'tokyo-apartment' && l.toSpace === 'tokyo-telecom-corridor') ||
        (l.toSpace === 'tokyo-apartment' && l.fromSpace === 'tokyo-telecom-corridor')
    ),
    false,
    'Unplugging fiber-ont <-> isp-gateway must remove the globe link between Tokyo Apartment and NTT Corridor'
  );
});

test('IPv6 Global Unicast scenario encodes real 0x86DD + 40-byte IPv6 header with zero NAT at Home Router', () => {
  const plan = build3DPacketLifecycle(
    'ipv6_direct_global',
    { ...SCENARIOS_3D.ipv6_direct_global.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG
  );

  const l2Stage = plan.stages.find((s) => s.id === 'ipv6-pc-l2');
  assert.ok(l2Stage, 'IPv6 L2 stage must exist');
  // EtherType bytes at offset 12..13 must be 0x86 0xDD
  assert.equal(l2Stage.frame.bytes[12], 0x86);
  assert.equal(l2Stage.frame.bytes[13], 0xdd);
  // L3 IPv6 fixed 40-byte header starting with Version=6 (0x60)
  const l3Layer = l2Stage.frame.layers.find((l) => l.id === 'L3');
  assert.equal(l3Layer?.byteLength, 40, 'IPv6 L3 header must be strictly 40 bytes');
  assert.equal(l2Stage.frame.bytes[14] >>> 4, 6, 'IPv6 version nibble must equal 6');

  // Home Router must decrement Hop Limit 64 -> 63 WITHOUT rewriting source IPv6 (zero NAT!)
  const routerHop = plan.stages.find((s) => s.deviceId === 'home-router');
  assert.ok(routerHop, 'Home router hop must exist');
  assert.equal(routerHop.frame.draft.srcIp, '240b:10:8a40:100::105', 'IPv6 must preserve global source IPv6 without SNAT');
  assert.equal(routerHop.frame.draft.ttl, 63, 'Home router must decrement IPv6 Hop Limit 64->63');

  const dest = plan.stages[plan.stages.length - 1];
  assert.equal(dest.deviceId, 'public-server');
  assert.equal(dest.frame.draft.srcIp, '240b:10:8a40:100::105');
});

test('Double NAT / CGNAT (NAT444) scenario rewrites LAN IP:Port -> 100.64.12.88:38412 -> 126.158.42.19:61042', () => {
  const plan = build3DPacketLifecycle(
    'nat_cgnat_pat',
    { ...SCENARIOS_3D.nat_cgnat_pat.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG
  );

  const routerHop = plan.stages.find((s) => s.deviceId === 'home-router');
  assert.ok(routerHop);
  assert.equal(routerHop.frame.draft.srcIp, '100.64.12.88', 'Home router WAN sits in RFC 6598 CGNAT space');
  assert.equal(routerHop.frame.draft.srcPort, 38412, 'Home router PAT rewrites source port');
  assert.equal(routerHop.frame.ipv4ChecksumValid, true);

  const ispHop = plan.stages.find((s) => s.deviceId === 'isp-gateway');
  assert.ok(ispHop);
  assert.equal(ispHop.frame.draft.srcIp, '126.158.42.19', 'ISP CGNAT rewrites 100.64.x.x -> shared public IPv4');
  assert.equal(ispHop.frame.draft.srcPort, 61042, 'ISP CGNAT assigns shared public port block');
  assert.equal(ispHop.frame.ipv4ChecksumValid, true);
});

test('FRP NAT Traversal scenario punches outbound tunnel from Home NAS to VPS then reverses via double DNAT', () => {
  const plan = build3DPacketLifecycle(
    'nat_traversal_frp',
    { ...SCENARIOS_3D.nat_traversal_frp.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG
  );

  assert.equal(plan.stages[0].deviceId, 'lan-nas');
  const vpsStage = plan.stages.find((s) => s.deviceId === 'proxy-server');
  assert.ok(vpsStage, 'Public VPS frps relay stage must exist');

  const ispDnat = plan.stages.find((s) => s.id === 'frp-in-isp-dnat');
  assert.ok(ispDnat);
  assert.equal(ispDnat.frame.draft.dstIp, '100.64.12.88');

  const routerDnat = plan.stages.find((s) => s.id === 'frp-in-router-dnat');
  assert.ok(routerDnat);
  assert.equal(routerDnat.frame.draft.dstIp, '192.168.50.10');

  const finalNas = plan.stages[plan.stages.length - 1];
  assert.equal(finalNas.deviceId, 'lan-nas');
  assert.equal(finalNas.activeLayer, 'L7');
});

test('Tailscale Mesh scenario supports both STUN P2P UDP 41641 direct and Symmetric NAT DERP 443 fallback', () => {
  const p2pPlan = build3DPacketLifecycle(
    'tailscale_mesh_p2p',
    { ...SCENARIOS_3D.tailscale_mesh_p2p.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG,
    { tailscaleDerpFallback: false, clashBypassOverlays: true }
  );
  const tsNicStage = p2pPlan.stages.find((s) => s.activeSoftware === 'tailscale-nic');
  assert.ok(tsNicStage, 'Tailscale tailscale0 virtual NIC stage must exist');
  assert.equal(
    p2pPlan.stages.some((s) => s.id === 'ts-us-ixp-direct'),
    true,
    'STUN P2P direct mode must bypass DERP/proxy relay'
  );
  assert.equal(
    p2pPlan.stages.some((s) => s.deviceId === 'proxy-server'),
    false,
    'STUN P2P direct mode must not route through proxy-server'
  );

  const derpPlan = build3DPacketLifecycle(
    'tailscale_mesh_p2p',
    { ...SCENARIOS_3D.tailscale_mesh_p2p.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG,
    { tailscaleDerpFallback: true, clashBypassOverlays: true }
  );
  const derpHop = derpPlan.stages.find((s) => s.deviceId === 'proxy-server');
  assert.ok(derpHop, 'Symmetric NAT DERP fallback must relay through proxy-server DERP node');
  assert.equal(derpHop.frame.draft.protocol, 'TCP');
  assert.equal(derpHop.frame.draft.dstPort, 443);
});

test('ngrok Reverse Tunnel establishes outbound TLS 443, reverses via double DNAT to localhost:3000, and warns on Clash hijack', () => {
  const cleanPlan = build3DPacketLifecycle(
    'ngrok_reverse_tunnel',
    { ...SCENARIOS_3D.ngrok_reverse_tunnel.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG,
    { tunEnabled: true, clashBypassOverlays: true }
  );
  assert.equal(cleanPlan.stages[0].activeSoftware, 'ngrok');
  assert.ok(cleanPlan.stages.some((s) => s.id === 'ng-edge-reverse'));
  assert.ok(cleanPlan.stages.some((s) => s.id === 'ng-in-isp-dnat'));
  assert.ok(cleanPlan.stages.some((s) => s.id === 'ng-in-router-dnat'));
  const lastClean = cleanPlan.stages[cleanPlan.stages.length - 1];
  assert.equal(lastClean.deviceId, 'pc-host');
  assert.equal(lastClean.frame.draft.dstPort, 3000);
  assert.equal(cleanPlan.stages.some((s) => s.id === 'ng-clash-hijack'), false);

  const conflictPlan = build3DPacketLifecycle(
    'ngrok_reverse_tunnel',
    { ...SCENARIOS_3D.ngrok_reverse_tunnel.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG,
    { tunEnabled: true, clashBypassOverlays: false }
  );
  assert.equal(
    conflictPlan.stages.some((s) => s.id === 'ng-clash-hijack' && s.activeSoftware === 'clash'),
    true,
    'Disabling Clash overlay bypass must trigger explicit ngrok hijack conflict stage'
  );
});

test('All-On Multi-Overlay Stack (Dual NIC + Clash TUN + Tailscale + ngrok) arbitrates /24 > /10 > /1 > /0 and detects Clash conflict', () => {
  const lanPlan = build3DPacketLifecycle(
    'multi_overlay_all_on',
    { ...SCENARIOS_3D.multi_overlay_all_on.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG,
    { multiOverlayTarget: 'lan-nas', tunEnabled: true, clashBypassOverlays: true }
  );
  assert.equal(lanPlan.stages[lanPlan.stages.length - 1].deviceId, 'lan-nas');

  const tsConflictPlan = build3DPacketLifecycle(
    'multi_overlay_all_on',
    { ...SCENARIOS_3D.multi_overlay_all_on.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG,
    { multiOverlayTarget: 'tailscale', tunEnabled: true, clashBypassOverlays: false }
  );
  assert.equal(
    tsConflictPlan.stages.some((s) => s.id === 'ts-clash-conflict' && s.activeSoftware === 'clash'),
    true,
    'All-On Tailscale with Clash bypass disabled must expose double-encapsulation conflict'
  );

  const geminiPlan = build3DPacketLifecycle(
    'multi_overlay_all_on',
    { ...SCENARIOS_3D.multi_overlay_all_on.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG,
    { multiOverlayTarget: 'public-gemini', tunEnabled: true, clashBypassOverlays: true }
  );
  assert.ok(geminiPlan.stages.some((s) => s.activeSoftware === 'clash-tun'));
  assert.equal(geminiPlan.stages[geminiPlan.stages.length - 1].deviceId, 'public-server');

  const ngrokPlan = build3DPacketLifecycle(
    'multi_overlay_all_on',
    { ...SCENARIOS_3D.multi_overlay_all_on.defaultIntervention },
    DUAL_CFG,
    CLASH_CFG,
    { multiOverlayTarget: 'ngrok', tunEnabled: true, clashBypassOverlays: true }
  );
  assert.equal(ngrokPlan.stages[0].activeSoftware, 'ngrok');

  // Verify PC CLI terminal reflects All-On routing table, Tailscale, and ngrok status
  const cliCtx = {
    sourceDeviceId: 'pc-host',
    sourceIp: '192.168.1.105',
    tunEnabled: true,
    fakeIpEnabled: true,
    cdnCacheHit: true,
    tailscaleEnabled: true,
    tailscaleDerpFallback: false,
    ngrokEnabled: true,
    clashBypassOverlays: false,
    clashRules: DEFAULT_PC_CLASH_RULES,
    topology: createDefaultTopologyState(),
    allDevices: DEVICES_3D,
  };
  const routeOut = executePcTerminalCommand('route print', cliCtx);
  assert.ok(routeOut.lines.some((l) => l.includes('100.64.0.0/10')));
  assert.ok(routeOut.lines.some((l) => l.includes('冲突预警')));
  const tsOut = executePcTerminalCommand('tailscale status', cliCtx);
  assert.ok(tsOut.lines.some((l) => l.includes('clash-hijacked')));
  const ngOut = executePcTerminalCommand('ngrok status', cliCtx);
  assert.ok(ngOut.lines.some((l) => l.includes('127.0.0.1:3000')));
});



